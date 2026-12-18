// 「山海行舟」芦花幽泽动态缠草层与岸边水草渲染模块（源自 assets/weed.js 并针对实战碰撞对齐与移动端性能增强）
// - 彻底移除旧版深色矩形色块与等距直线
// - 严格复用 fishing.js 真实 weedGaps / weedZone 碰撞范围，不改变任何手感与判定
// - 上下缘补充疏落金色叶尖、须根与碎叶提示，避免边缘看似空白却挂钩
// - 挂草瞬间仅命中鱼钩附近一丛叶尖泛金并带起细屑，脱草即刻复原
// - 视口裁剪 + 分帧离屏缓存（低性能/减少动态自动降频或静帧），保障 60fps 流畅度

import { perfProfile } from '../engine/perf.js';

const BAND_SEEDS = [91, 28, 157, 211, 63];
const bandOffscreenCache = new Map();
const bankOffscreenCache = new Map();

/** 根据真实 WORLD_W 与 sim.weedGaps 动态拆出精确连续缠草带（与 fishing.js 判定 1:1 对齐） */
export function computeWeedBands(worldW, weedGaps = [], gapHalfWidth = 88) {
  const gaps = [...weedGaps]
    .map((gx) => [Math.max(0, gx - gapHalfWidth), Math.min(worldW, gx + gapHalfWidth)])
    .sort((a, b) => a[0] - b[0]);

  const bands = [];
  let cursor = 0;
  let idx = 0;
  for (const [gStart, gEnd] of gaps) {
    if (gStart - cursor > 16) {
      bands.push({
        id: idx,
        x: cursor,
        w: gStart - cursor,
        seed: BAND_SEEDS[idx % BAND_SEEDS.length],
      });
      idx += 1;
    }
    cursor = Math.max(cursor, gEnd);
  }
  if (worldW - cursor > 16) {
    bands.push({
      id: idx,
      x: cursor,
      w: worldW - cursor,
      seed: BAND_SEEDS[idx % BAND_SEEDS.length],
    });
  }
  return bands;
}

/** 岸边稀疏水草装饰（Local units: 260 x 200, Anchor at (0,200)） */
export function pondweed(c, t, seed = 1, frondCount = 14) {
  let s = seed >>> 0;
  const r = () => ((s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296);
  const steps = perfProfile.lowPower ? 20 : 32;

  for (let i = 0; i < frondCount; i++) {
    const x0 = 5 + r() * 29;
    const y0 = 206;
    const h = 57 + 126 * r();
    const reach = 17 + r() * Math.min(180, h * 1.25);
    const phase = r() * 6.28;
    const w = 1.9 + r() * 4;
    const pos = (u) => [
      x0 + reach * u ** 1.36 + Math.sin(7 * u + phase + t) * u * 10 + Math.sin(t + phase) * u * u * 6,
      y0 - h * u + 5 * u * Math.sin(6 * u + phase + t),
    ];

    const g = c.createLinearGradient(x0, y0, x0 + reach, y0 - h);
    g.addColorStop(0, '#082f36');
    g.addColorStop(0.5, i % 2 ? '#24786b' : '#356958');
    g.addColorStop(0.86, i % 2 ? '#72a66e' : '#96b675');
    g.addColorStop(1, '#e3cf86');

    c.fillStyle = g;
    c.beginPath();
    for (let j = 0; j <= steps; j++) {
      const u = j / steps;
      const [px, py] = pos(u);
      c.lineTo(px + w * Math.sin(u * Math.PI) ** 0.65, py);
    }
    for (let j = steps; j >= 0; j--) {
      const u = j / steps;
      const [px, py] = pos(u);
      c.lineTo(px - w * Math.sin(u * Math.PI) ** 0.65, py);
    }
    c.fill();

    c.strokeStyle = '#f5e9a570';
    c.lineWidth = 0.65;
    c.beginPath();
    for (let j = 0; j <= 18; j++) {
      const [px, py] = pos(j / 18);
      if (j === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.stroke();

    if (i % 3 === 1) {
      for (let k = 3; k < 21; k += 2) {
        const [px, py] = pos(k / 22);
        const d = k % 2 ? 1 : -1;
        const l = (22 - k) * 0.92 + 3;
        c.beginPath();
        c.moveTo(px, py);
        c.quadraticCurveTo(px + l * d, py - l * 0.1, px + l * d * 1.35, py - l);
        c.quadraticCurveTo(px + l * d, py - l * 0.55, px, py);
        c.fill();
      }
    }
  }
}

/**
 * 绘制一片水下动态缠草带（严格落在实际碰撞框 [x, y, w, h] 内，边缘柔化不露矩形）
 * - active + hitLocalU (0..500): 仅命中鱼钩附近一丛叶尖泛金
 * - 上下缘补充疏落金色叶尖与悬垂须根，视觉与实际挂草上下判定对齐
 */
export function drawWeedBand(c, x, y, w, h, t = 0, seed = 91, active = false, hitLocalU = null) {
  if (!(w > 0 && h > 0)) return;
  c.save();
  c.translate(x, y);
  c.scale(w / 500, h / 145);

  let s = seed >>> 0;
  const r = () => ((s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296);

  // 主草蔓基线（柔波起伏，不形成直线硬边）
  const base = (u) => 104 + 8 * Math.sin(u * 0.026 + t * 0.46) + 4 * Math.sin(u * 0.055);

  // 1. 缠绕横蔓
  for (let k = 0; k < 3; k++) {
    c.beginPath();
    for (let u = 4; u <= 496; u += 8) {
      const py = base(u) + Math.sin(u * 0.05 + k) * 5;
      if (u === 4) c.moveTo(u, py);
      else c.lineTo(u, py);
    }
    c.lineWidth = 1 + k * 0.65;
    c.strokeStyle = ['#38786b', '#264950', '#436b52'][k];
    c.stroke();
  }

  // 2. 主水草丛与下缘须根
  const frondCount = perfProfile.lowPower ? 56 : 86;
  const segs = perfProfile.lowPower ? 10 : 14;
  const hasLocalizedHit = active && Number.isFinite(hitLocalU);

  for (let j = 0; j < frondCount; j++) {
    const u = 10 + r() * 480;
    const b = base(u);
    const a = r() * 6.28;
    const f = 0.5 + 0.5 * Math.sin(u * 0.048);
    // 若干较长叶片轻触上缘 (y≈4..16)，提示上边界挂草范围但不呈整齐直边
    const isTallEdgeTip = j % 7 === 0;
    const l = isTallEdgeTip ? 86 + r() * 20 : (0.48 + 0.52 * r()) * (56 + f * 50);
    const d = r() * 42 - 14;
    const m = 1.5 + r() * 4.2;

    // 边缘柔化：贴近左右缺口 28 单位内逐步轻柔淡出
    const edgeFade = Math.min(1, Math.min(u, 500 - u) / 28);
    const pos = (p) => [
      u + d * p + p * (Math.sin(t * 1.15 + a + 5 * p) * 7 + Math.sin(t * 0.85 + u * 0.01) * 7),
      b - p * l,
    ];

    // 仅命中一丛叶尖泛金（距鱼钩横坐标 ±56 本地单位内）
    const isHitClump = hasLocalizedHit ? Math.abs(u - hitLocalU) <= 56 : active;

    // 下缘悬垂须根（延至 y≈128..143，提示下边界）
    const rootLen = j % 4 === 0 ? 22 + r() * 17 : 8 + r() * 18;
    c.globalAlpha = (0.52 + 0.36 * r()) * edgeFade;
    c.beginPath();
    c.moveTo(u, b);
    c.quadraticCurveTo(u - 6, b + 8, u + Math.sin(t + a) * 8, Math.min(143, b + rootLen));
    c.strokeStyle = isHitClump ? '#e5c678' : '#a49e5f';
    c.lineWidth = isHitClump ? 0.95 : 0.7;
    c.stroke();

    const g = c.createLinearGradient(u, b, u, b - l);
    g.addColorStop(0, '#123d40');
    g.addColorStop(0.48, j % 2 ? '#357d68' : '#196057');
    g.addColorStop(1, isHitClump ? '#ffd887' : isTallEdgeTip ? '#d8cb7d' : j % 3 ? '#84ad6d' : '#c2bd70');

    c.fillStyle = g;
    c.beginPath();
    for (let q = 0; q <= segs; q++) {
      const p = q / segs;
      const [xx, yy] = pos(p);
      const offset = m * Math.sin(Math.PI * p) ** 0.7;
      if (q === 0) c.moveTo(xx + offset, yy);
      else c.lineTo(xx + offset, yy);
    }
    for (let q = segs; q >= 0; q--) {
      const p = q / segs;
      const [xx, yy] = pos(p);
      const offset = m * Math.sin(Math.PI * p) ** 0.7;
      c.lineTo(xx - offset, yy);
    }
    c.fill();

    c.strokeStyle = isHitClump ? 'rgba(255, 232, 160, 0.55)' : '#e4e2a34d';
    c.lineWidth = isHitClump ? 0.85 : 0.55;
    c.beginPath();
    for (let q = 0; q <= segs; q++) {
      const [xx, yy] = pos(q / segs);
      if (q === 0) c.moveTo(xx, yy);
      else c.lineTo(xx, yy);
    }
    c.stroke();

    if (j % 3 === 0) {
      for (let q = 2; q <= 10; q += 2) {
        const [xx, yy] = pos(q / 12);
        const z = q % 2 ? 1 : -1;
        const L = 4 + 7.5 * r();
        c.beginPath();
        c.moveTo(xx, yy);
        c.quadraticCurveTo(xx + L * z, yy, xx + L * z * 1.35, yy - L);
        c.quadraticCurveTo(xx + L * z * 0.6, yy - L * 0.2, xx, yy);
        c.fill();
      }
    }
  }

  // 3. 上下缘疏落飘浮碎叶与细须提示（轻灵自然，消除边缘盲区）
  const fleckCount = perfProfile.lowPower ? 8 : 16;
  for (let i = 0; i < fleckCount; i++) {
    const fu = 20 + r() * 460;
    const isTop = i % 2 === 0;
    const fy = isTop ? 5 + r() * 14 : 126 + r() * 15;
    const driftX = Math.sin(t * 0.9 + i * 1.7) * 5;
    const driftY = Math.cos(t * 1.1 + i * 2.1) * 2.5;
    const isNearHit = hasLocalizedHit && Math.abs(fu - hitLocalU) <= 64;
    c.globalAlpha = isNearHit ? 0.82 : 0.42;
    c.fillStyle = isNearHit ? '#ffe092' : isTop ? '#d4c97e' : '#8da36a';
    c.beginPath();
    c.ellipse(fu + driftX, fy + driftY, 3.6 + r() * 2.8, 1.3 + r() * 0.8, (r() - 0.5) * 1.1, 0, Math.PI * 2);
    c.fill();
  }

  // 4. 挂草局部金晕（仅照亮命中那一丛）
  if (hasLocalizedHit) {
    c.globalAlpha = 0.26;
    const glow = c.createRadialGradient(hitLocalU, 58, 4, hitLocalU, 58, 62);
    glow.addColorStop(0, '#ffe394');
    glow.addColorStop(1, 'rgba(255, 227, 148, 0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(hitLocalU, 58, 62, 0, Math.PI * 2);
    c.fill();
  }

  c.restore();
}

/**
 * 带离屏分帧缓存的缠草带绘制（正常设备 ~18fps 流畅摆动，低端机 ~6fps，减少动态静帧）
 * 挂草位置或状态变化时立即重绘以保证瞬间金色反馈！
 */
export function drawWeedBandCached(ctx, band, y, h, t, { active = false, hitLocalU = null } = {}) {
  const { id, x, w, seed } = band;
  if (!(w > 0 && h > 0)) return;
  if (typeof document === 'undefined') {
    drawWeedBand(ctx, x, y, w, h, t, seed, active, hitLocalU);
    return;
  }

  const padY = 12;
  const cw = Math.max(1, Math.ceil(w));
  const ch = Math.max(1, Math.ceil(h + padY * 2));
  const cacheKey = `${id}:${cw}x${ch}`;
  let entry = bandOffscreenCache.get(cacheKey);
  if (!entry) {
    const off = document.createElement('canvas');
    off.width = cw;
    off.height = ch;
    entry = {
      canvas: off,
      ctx: off.getContext('2d'),
      lastRenderT: -999,
      lastActive: false,
      lastHitBucket: null,
    };
    bandOffscreenCache.set(cacheKey, entry);
  }

  const hitBucket = active && Number.isFinite(hitLocalU) ? Math.round(hitLocalU / 12) : null;
  const refreshInterval = perfProfile.reducedMotion ? Infinity : perfProfile.lowPower ? 0.16 : 0.055;
  const stateChanged = entry.lastActive !== active || entry.lastHitBucket !== hitBucket;
  const timeDue = entry.lastRenderT < 0 || t - entry.lastRenderT >= refreshInterval;

  if (stateChanged || timeDue) {
    const octx = entry.ctx;
    if (octx) {
      octx.clearRect(0, 0, cw, ch);
      const drawT = perfProfile.reducedMotion ? 0 : t;
      drawWeedBand(octx, 0, padY, w, h, drawT, seed, active, hitLocalU);
      entry.lastRenderT = t;
      entry.lastActive = active;
      entry.lastHitBucket = hitBucket;
    }
  }

  ctx.drawImage(entry.canvas, x, y - padY, cw, ch);
}

/**
 * 岸边稀疏水草装饰（用于芦花幽泽左右岸远近景，低对比度，不参与挂草碰撞，且位于鱼群与钩线后方）
 */
export function drawBankPondweeds(ctx, stageW, surfaceY, waterH, t) {
  if (typeof document === 'undefined') return;
  const placements = perfProfile.lowPower
    ? [
        { key: 'l_far', x: 0, y: surfaceY + waterH * 0.44, scaleX: 0.72, alpha: 0.28, seed: 5 },
        { key: 'r_far', x: stageW, y: surfaceY + waterH * 0.48, scaleX: -0.72, alpha: 0.28, seed: 21 },
      ]
    : [
        { key: 'l_far', x: 0, y: surfaceY + waterH * 0.36, scaleX: 0.92, alpha: 0.2, seed: 3 },
        { key: 'r_far', x: stageW, y: surfaceY + waterH * 0.48, scaleX: -0.92, alpha: 0.2, seed: 7 },
        { key: 'l_near', x: 0, y: surfaceY + waterH * 0.96, scaleX: 0.85, alpha: 0.44, seed: 9 },
        { key: 'r_near', x: stageW, y: surfaceY + waterH * 0.97, scaleX: -0.96, alpha: 0.46, seed: 2 },
      ];

  const interval = perfProfile.reducedMotion ? Infinity : perfProfile.lowPower ? 0.25 : 0.09;

  for (const p of placements) {
    let entry = bankOffscreenCache.get(p.key);
    if (!entry) {
      const off = document.createElement('canvas');
      off.width = 260;
      off.height = 220;
      entry = { canvas: off, ctx: off.getContext('2d'), lastT: -999 };
      bankOffscreenCache.set(p.key, entry);
    }
    if (entry.lastT < 0 || t - entry.lastT >= interval) {
      const octx = entry.ctx;
      if (octx) {
        octx.clearRect(0, 0, 260, 220);
        pondweed(octx, perfProfile.reducedMotion ? 0 : t * 0.9, p.seed, perfProfile.lowPower ? 8 : 11);
        entry.lastT = t;
      }
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.scaleX, Math.abs(p.scaleX));
    ctx.globalAlpha = p.alpha;
    ctx.drawImage(entry.canvas, 0, -206);
    ctx.restore();
  }
}

/** 挂草瞬间在鱼钩周围扬起的金色细屑与水草碎丝（脱离即复原） */
export function drawWeedSnagDebris(ctx, hx, hy, t) {
  ctx.save();
  const count = perfProfile.lowPower ? 5 : 8;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + t * 1.15;
    const rad = 11 + ((i * 7 + t * 18) % 18);
    const px = hx + Math.cos(ang) * rad;
    const py = hy + Math.sin(ang) * rad * 0.65 - (t * 8 + i * 5) % 12;
    const alpha = Math.max(0.15, 0.78 - rad / 34);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = i % 2 === 0 ? '#ffd887' : '#a8c274';
    ctx.beginPath();
    ctx.ellipse(px, py, 3.2, 1.25, ang + 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
