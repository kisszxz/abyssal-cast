#!/usr/bin/env python3
"""
《沧澜垂钓 · Jade Abyss》本地美术资源一键处理脚本
- npcs/   : 去右下角水印 + 智能聚焦胸像 1:1 裁切 + 输出 384x384 高清 WebP (~25-40KB)
- boats/  : 去右下角水印 + 自适应背景泛洪抠透明 + 紧凑裁边 + 输出 560px 宽 WebP
- fish/   : 去右下角水印 + 自适应背景泛洪抠透明 + 可选水平翻转 + 紧凑裁边 + 输出 512px 宽 WebP
- waters/ : 去底部水印条 + 输出 1600x400 超宽长卷背景 WebP

用法：把生图原图放入 assets_raw/<类别>/<id>.png，然后运行：
    python3 scripts/process_art.py
"""

from pathlib import Path
from collections import deque
import subprocess
import tempfile
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "assets_raw"
OUT_DIR = ROOT / "assets"

NPC_CROP_OVERRIDES = {
    "laolu": (0.16, 0.02, 0.94, 0.80),
    "linniang": (0.11, 0.02, 0.89, 0.80),
    "amu": (0.14, 0.04, 0.92, 0.82),
}

# 针对单张鱼图的微调（例如原图朝左则自动水平翻转为朝右，或加大阴影清理容差）
FISH_OVERRIDES = {
    "crimson_koi": {"use_vision": True},
    "silver_minnow": {"use_vision": True},
    "glass_koi": {"use_vision": True},
    "reed_loach": {"use_vision": True},
}

BOAT_OVERRIDES = {
    "canopy_skiff": {"clear_inner_white": 244},
    "wave_breaker": {"clear_inner_white": 244},
    "mist_vessel": {"clear_inner_white": 244},
    "ice_breaker": {
        "erase_rects": [(0.0, 0.0, 0.31, 0.27)],  # 清除左上角漂浮的雪树枝
        "clear_inner_white": 246,
    },
    "flame_ark": {"clear_inner_white": 244},
    "astral_starship": {"clear_inner_white": 244},
}


def sample_corner_bg(px, w, h):
    """采样四角像素中位数作为背景参考色（兼容纯白 #ffffff 与暖宣纸米白底）。"""
    samples = []
    for x in (4, w - 5):
        for y in (4, int(h * 0.5), h - 20):
            r, g, b, _ = px[x, y]
            if min(r, g, b) > 200:
                samples.append((r, g, b))
    if not samples:
        return (250, 250, 250)
    rs = sorted(c[0] for c in samples)
    gs = sorted(c[1] for c in samples)
    bs = sorted(c[2] for c in samples)
    m = len(samples) // 2
    return (rs[m], gs[m], bs[m])


def remove_bg_floodfill(
    img: Image.Image,
    dist_thresh: int = 28,
    feather: int = 22,
    shadow_clean: bool = False,
    clear_inner_white: int = 0,
    erase_rects=None,
) -> Image.Image:
    """从四边向内泛洪去除纯白/浅米纸背景，并可选清理桅杆缆绳间的封闭纯白孔洞。"""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    bg_r, bg_g, bg_b = sample_corner_bg(px, w, h)

    # 先清理指定的干扰角落区域（例如 ice_breaker 左上角无关雪枝）
    if erase_rects:
        for (rx0, ry0, rx1, ry1) in erase_rects:
            for y in range(int(h * ry0), int(h * ry1)):
                for x in range(int(w * rx0), int(w * rx1)):
                    px[x, y] = (bg_r, bg_g, bg_b, 255)

    # 清理右下角浅灰水印文字
    wm_x0, wm_y0 = int(w * 0.78), int(h * 0.91)
    for y in range(wm_y0, h):
        for x in range(wm_x0, w):
            r, g, b, _ = px[x, y]
            if min(r, g, b) > 150 and (max(r, g, b) - min(r, g, b)) < 30:
                px[x, y] = (bg_r, bg_g, bg_b, 255)

    visited = bytearray(w * h)
    q = deque()

    def is_bg_like(r, g, b):
        dr = abs(r - bg_r)
        dg = abs(g - bg_g)
        db = abs(b - bg_b)
        max_d = max(dr, dg, db)
        sat = max(r, g, b) - min(r, g, b)
        if max_d <= dist_thresh and sat < 28:
            return True
        if shadow_clean and min(r, g, b) > 176 and sat < 18 and max_d < 78:
            return True
        return False

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg_like(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = px[x, y]
            if is_bg_like(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (255, 255, 255, 0)
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    r, g, b, _ = px[nx, ny]
                    if is_bg_like(r, g, b):
                        visited[idx] = 1
                        q.append((nx, ny))

    # 清理桅杆缆绳、船栏杆之间封闭的纯白背景大洞（仅清除面积 >= 90px 的连通纯白块，完美保护灯笼亮芯高光！）
    if clear_inner_white > 0:
        inner_vis = bytearray(w * h)
        for y in range(h):
            for x in range(w):
                idx = y * w + x
                if inner_vis[idx]:
                    continue
                r, g, b, a = px[x, y]
                if a > 0 and min(r, g, b) >= clear_inner_white and (max(r, g, b) - min(r, g, b)) <= 14:
                    comp = []
                    cq = deque([(x, y)])
                    inner_vis[idx] = 1
                    while cq:
                        cx, cy = cq.popleft()
                        comp.append((cx, cy))
                        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                            if 0 <= nx < w and 0 <= ny < h:
                                nidx = ny * w + nx
                                if not inner_vis[nidx]:
                                    nr, ng, nb, na = px[nx, ny]
                                    if na > 0 and min(nr, ng, nb) >= clear_inner_white and (max(nr, ng, nb) - min(nr, ng, nb)) <= 14:
                                        inner_vis[nidx] = 1
                                        cq.append((nx, ny))
                    if len(comp) >= 90:
                        for (cx, cy) in comp:
                            px[cx, cy] = (255, 255, 255, 0)

    # Soft 1-px edge feathering
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            max_d = max(abs(r - bg_r), abs(g - bg_g), abs(b - bg_b))
            sat = max(r, g, b) - min(r, g, b)
            if max_d < dist_thresh + feather and sat < 26:
                if (
                    px[x - 1, y][3] == 0
                    or px[x + 1, y][3] == 0
                    or px[x, y - 1][3] == 0
                    or px[x, y + 1][3] == 0
                ):
                    new_a = max(0, min(255, int((max_d - dist_thresh * 0.6) / max(1, feather) * 255)))
                    px[x, y] = (r, g, b, new_a)

    bbox = rgba.getbbox()
    if bbox:
        pad = 6
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(w, bbox[2] + pad)
        y1 = min(h, bbox[3] + pad)
        rgba = rgba.crop((x0, y0, x1, y1))
    return rgba


def process_npcs():
    src_dir = RAW_DIR / "npcs"
    dst_dir = OUT_DIR / "npcs"
    if not src_dir.exists():
        return
    dst_dir.mkdir(parents=True, exist_ok=True)
    for src in sorted(src_dir.iterdir()):
        if src.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            continue
        stem = src.stem
        im = Image.open(src).convert("RGB")
        w, h = im.size
        box_norm = NPC_CROP_OVERRIDES.get(stem, (0.08, 0.02, 0.88, 0.82))
        crop_box = (
            int(w * box_norm[0]),
            int(h * box_norm[1]),
            int(w * box_norm[2]),
            int(h * box_norm[3]),
        )
        cropped = im.crop(crop_box).resize((384, 384), Image.Resampling.LANCZOS)
        out_path = dst_dir / f"{stem}.webp"
        cropped.save(out_path, "WEBP", quality=88, method=6)
        print(f"[NPC] {src.name} ({src.stat().st_size // 1024}KB) -> {out_path.name} ({out_path.stat().st_size // 1024}KB)")


def process_cutouts(kind: str, max_w: int):
    src_dir = RAW_DIR / kind
    dst_dir = OUT_DIR / kind
    if not src_dir.exists():
        return
    dst_dir.mkdir(parents=True, exist_ok=True)
    for src in sorted(src_dir.iterdir()):
        if src.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            continue
        stem = src.stem
        ov = FISH_OVERRIDES.get(stem, {}) if kind == "fish" else BOAT_OVERRIDES.get(stem, {}) if kind == "boats" else {}
        if ov.get("use_vision") and (ROOT / "scripts" / "macos_cutout.swift").exists():
            with tempfile.NamedTemporaryFile(suffix=".png", delete=True) as tf:
                subprocess.run(
                    ["swift", str(ROOT / "scripts" / "macos_cutout.swift"), str(src), tf.name],
                    check=True,
                )
                cut = Image.open(tf.name).convert("RGBA")
            bbox = cut.getbbox()
            if bbox:
                cut = cut.crop((max(0, bbox[0] - 6), max(0, bbox[1] - 6), min(cut.width, bbox[2] + 6), min(cut.height, bbox[3] + 6)))
        else:
            im = Image.open(src)
            cut = remove_bg_floodfill(
                im,
                dist_thresh=ov.get("dist_thresh", 28),
                feather=ov.get("feather", 22),
                shadow_clean=ov.get("shadow_clean", False),
                clear_inner_white=ov.get("clear_inner_white", 0),
                erase_rects=ov.get("erase_rects"),
            )
        if ov.get("flip_x"):
            cut = cut.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        # Preserve wood_raft lantern hook interior clean-up
        if kind == "boats" and stem == "wood_raft":
            px = cut.load()
            cw, ch = cut.size
            for y in range(int(ch * 0.05), int(ch * 0.18)):
                for x in range(int(cw * 0.78), int(cw * 0.85)):
                    r, g, b, a = px[x, y]
                    if a > 0 and r > 220 and g > 220 and b > 220 and max(r, g, b) - min(r, g, b) < 22:
                        px[x, y] = (255, 255, 255, 0)
        if cut.width > max_w:
            nh = max(1, int(cut.height * (max_w / cut.width)))
            cut = cut.resize((max_w, nh), Image.Resampling.LANCZOS)
        out_path = dst_dir / f"{stem}.webp"
        cut.save(out_path, "WEBP", quality=88, method=6)
        print(f"[{kind.upper()}] {src.name} -> {out_path.name} ({cut.width}x{cut.height}, {out_path.stat().st_size // 1024}KB)")


def process_waters():
    src_dir = RAW_DIR / "waters"
    dst_dir = OUT_DIR / "waters"
    if not src_dir.exists():
        return
    dst_dir.mkdir(parents=True, exist_ok=True)
    for src in sorted(src_dir.iterdir()):
        if src.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            continue
        im = Image.open(src).convert("RGB")
        w, h = im.size
        # Trim bottom 6.5% to cleanly eliminate bottom-right watermark while preserving riverbank willows
        cropped = im.crop((0, 0, w, int(h * 0.935)))
        target_w, target_h = 1600, 400
        resized = cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)
        out_path = dst_dir / f"{src.stem}.webp"
        resized.save(out_path, "WEBP", quality=85, method=6)
        print(f"[WATER] {src.name} ({src.stat().st_size // 1024}KB) -> {out_path.name} ({out_path.stat().st_size // 1024}KB)")


if __name__ == "__main__":
    process_npcs()
    process_cutouts("boats", 560)
    process_cutouts("fish", 512)
    process_waters()
