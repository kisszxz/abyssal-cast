// 渐进式美术资源加载器（Progressive & Lazy Asset Loader）
// 所有资源路径来自 src/config/artAssets.js；仅加载 WebP 线上资源，支持移动端懒加载与 Alpha 剪影缓存。

import { ART_ASSETS, getFishSrc } from '../config/artAssets.js';
import { isSpecialVariant, resolveExclusiveSkin } from '../config/variants.js';

const fishManifest = {};
for (const [id, scaleMul] of Object.entries(ART_ASSETS.fishScales)) {
  fishManifest[id] = { src: getFishSrc(id), scaleMul };
}

export const ASSET_MANIFEST = {
  scenes: ART_ASSETS.scenes,
  underwater: ART_ASSETS.underwater,
  variants: ART_ASSETS.variants,
  boats: ART_ASSETS.boats,
  waters: ART_ASSETS.waters,
  fish: fishManifest,
};

const imageCache = new Map();
const silhouetteCache = new Map();
const variantCanvasCache = new Map();
const variantThumbCache = new Map();
let townZonesPromise = null;
let pondConfigPromise = null;

function loadOne(key, src, { priority = 'auto' } = {}) {
  if (!src) return { img: null, ready: false, failed: true };
  if (imageCache.has(key)) return imageCache.get(key);
  const entry = { img: null, ready: false, failed: false, listeners: [] };
  imageCache.set(key, entry);
  if (typeof Image === 'undefined') return entry;

  const img = new Image();
  img.decoding = 'async';
  if ('fetchPriority' in img && priority !== 'auto') {
    img.fetchPriority = priority;
  }
  img.onload = () => {
    entry.img = img;
    entry.ready = true;
    const cbs = entry.listeners;
    entry.listeners = [];
    for (const cb of cbs) cb(img);
  };
  img.onerror = () => {
    entry.failed = true;
    entry.listeners = [];
  };
  img.src = src;
  return entry;
}

export function onAssetReady(entry, cb) {
  if (entry.ready && entry.img) {
    cb(entry.img);
  } else if (!entry.failed) {
    entry.listeners.push(cb);
  }
}

/**
 * 首屏最小化预加载：仅加载启动海报、当前水域（水面 + 水下底图）与当前船只。
 * 其余海域、鱼精灵、古镇场景全部按需懒加载，显著减轻移动端首屏流量与解码压力。
 */
export function preloadEssentialAssets({ waterId = 'qingxi', boatId = 'wood_raft' } = {}) {
  const poster = ART_ASSETS.scenes.startPoster;
  if (poster?.src) loadOne('scene:startPoster', poster.src, { priority: 'high' });

  const waterMeta = ART_ASSETS.waters[waterId];
  if (waterMeta?.src) loadOne(`waters:${waterId}`, waterMeta.src);

  const uwMeta = ART_ASSETS.underwater[waterId];
  if (uwMeta?.backdrop) loadOne(`underwater:${waterId}`, uwMeta.backdrop);

  const boatMeta = ART_ASSETS.boats[boatId];
  if (boatMeta?.src) loadOne(`boats:${boatId}`, boatMeta.src);
}

/** 空闲时温和预热当前水域的鱼精灵与透明装饰素材 */
export function prewarmWaterAssets(waterId, fishIds = []) {
  const run = () => {
    const uw = ART_ASSETS.underwater[waterId];
    if (uw?.backdrop) loadOne(`underwater:${waterId}`, uw.backdrop);
    for (const group of ['mid', 'fore']) {
      for (const prop of uw?.props?.[group] || []) {
        if (prop?.src) loadOne(`prop:${prop.src}`, prop.src, { priority: 'low' });
      }
    }
    for (const fid of fishIds) {
      const meta = fishManifest[fid];
      if (meta?.src) loadOne(`fish:${fid}`, meta.src, { priority: 'low' });
    }
  };
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 1800 });
  } else {
    setTimeout(run, 320);
  }
}

// 保持旧函数名兼容
export function preloadAllAssets() {
  preloadEssentialAssets();
}

export function getStartPosterAsset() {
  const meta = ART_ASSETS.scenes.startPoster;
  if (!meta?.src) return null;
  const entry = loadOne('scene:startPoster', meta.src, { priority: 'high' });
  return entry.ready && entry.img ? { img: entry.img, meta } : null;
}

export function getStartPosterEntry() {
  const meta = ART_ASSETS.scenes.startPoster;
  return loadOne('scene:startPoster', meta.src, { priority: 'high' });
}

export function getUnderwaterBackdropAsset(waterId) {
  const meta = ART_ASSETS.underwater[waterId];
  if (!meta?.backdrop) return null;
  const entry = loadOne(`underwater:${waterId}`, meta.backdrop);
  return entry.ready && entry.img ? { img: entry.img, meta } : null;
}

export function getUnderwaterConfig(waterId) {
  return ART_ASSETS.underwater[waterId] || { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } };
}

export function getUnderwaterPropAsset(src) {
  if (!src) return null;
  const entry = loadOne(`prop:${src}`, src, { priority: 'low' });
  return entry.ready && entry.img ? entry.img : null;
}

export function getBoatAsset(boatId) {
  const meta = ART_ASSETS.boats[boatId];
  if (!meta) return null;
  const entry = loadOne(`boats:${boatId}`, meta.src);
  return entry.ready && entry.img ? { img: entry.img, meta } : null;
}

export function getWaterAsset(waterId) {
  const meta = ART_ASSETS.waters[waterId];
  if (!meta) return null;
  const entry = loadOne(`waters:${waterId}`, meta.src);
  return entry.ready && entry.img ? { img: entry.img, meta } : null;
}

export function getFishAsset(fishId) {
  const meta = fishManifest[fishId];
  if (!meta) return null;
  const entry = loadOne(`fish:${fishId}`, meta.src);
  return entry.ready && entry.img ? { img: entry.img, meta } : null;
}

export function getFishSpriteUrl(fishId) {
  return fishManifest[fishId]?.src || null;
}

/**
 * 利用已加载鱼精灵的 Alpha 通道在离屏 Canvas 上生成并缓存墨青水墨剪影。
 * 遵循 art/README.md B 节：零额外图片，供未发现稀有/领主/神兽/秘珍鱼种使用。
 */
export function getFishSilhouetteCanvas(fishId, tint = '#0b222a') {
  const cacheKey = `${fishId}:${tint}`;
  if (silhouetteCache.has(cacheKey)) return silhouetteCache.get(cacheKey);
  const asset = getFishAsset(fishId);
  if (!asset || typeof document === 'undefined') return null;

  const { img } = asset;
  const w = Math.max(1, img.naturalWidth);
  const h = Math.max(1, img.naturalHeight);
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  if (!octx) return null;

  octx.clearRect(0, 0, w, h);
  octx.drawImage(img, 0, 0, w, h);
  octx.globalCompositeOperation = 'source-in';
  octx.fillStyle = tint;
  octx.fillRect(0, 0, w, h);
  octx.globalCompositeOperation = 'source-over';

  silhouetteCache.set(cacheKey, off);
  return off;
}

/** 懒加载青溪古镇场景底图与热区 JSON（带容错回退） */
export function preloadTownScene() {
  const town = ART_ASSETS.scenes.town.qingxi;
  if (town?.src) loadOne('scene:town:qingxi', town.src);
  return loadTownZones();
}

export function loadTownZones() {
  if (townZonesPromise) return townZonesPromise;
  const town = ART_ASSETS.scenes.town.qingxi;
  townZonesPromise = (async () => {
    try {
      const resp = await fetch(town.zonesUrl, { cache: 'default' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) return data;
    } catch {
      // file:// 或离线环境优雅回退
    }
    return town.fallbackZones;
  })();
  return townZonesPromise;
}

/** 按需懒加载青溪别院庭院背景、透明图层与 pond.json（首次进入小院触发，失败自动降级） */
export function preloadPondAssets() {
  const pond = ART_ASSETS.scenes.pond.qingxi;
  if (!pond) return Promise.resolve(null);
  if (pond.src) loadOne('scene:pond:backdrop', pond.src);
  for (const [id, src] of Object.entries(pond.layers || {})) {
    if (src) loadOne(`scene:pond:layer:${id}`, src);
  }
  return loadPondConfig();
}

export function getPondBackdropEntry() {
  const pond = ART_ASSETS.scenes.pond.qingxi;
  return loadOne('scene:pond:backdrop', pond.src);
}

export function getPondBackdropAsset() {
  const entry = getPondBackdropEntry();
  return entry.ready && entry.img ? entry.img : null;
}

export function getPondLayerAsset(layerId, srcOverride = null) {
  const pond = ART_ASSETS.scenes.pond.qingxi;
  const src = srcOverride || pond.layers?.[layerId];
  if (!src) return null;
  const entry = loadOne(`scene:pond:layer:${layerId}`, src);
  return entry.ready && entry.img ? entry.img : null;
}

function normalizePondSrc(rawSrc, fallbackSrc) {
  if (!rawSrc) return fallbackSrc;
  if (rawSrc.startsWith('./assets/') || rawSrc.startsWith('/assets/')) return rawSrc;
  if (rawSrc.startsWith('web/')) return `./assets/pond/${rawSrc.slice(4)}`;
  return rawSrc;
}

export function loadPondConfig() {
  if (pondConfigPromise) return pondConfigPromise;
  const pond = ART_ASSETS.scenes.pond.qingxi;
  pondConfigPromise = (async () => {
    try {
      const resp = await fetch(pond.configUrl, { cache: 'default' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (data && Array.isArray(data.fishCenter) && data.fishCenter.length === 4) {
        const layers = (Array.isArray(data.layers) ? data.layers : pond.fallbackConfig.layers).map((l, idx) => {
          const fb = pond.fallbackConfig.layers[idx] || {};
          const inferredId =
            l.id ||
            (l.src?.includes('lotus')
              ? 'pond_lotus'
              : l.src?.includes('lamp')
                ? 'pond_lamp'
                : 'river_grass');
          return {
            id: inferredId,
            src: normalizePondSrc(l.src, fb.src),
            pos: Array.isArray(l.pos) && l.pos.length === 3 ? l.pos : fb.pos,
            opacity: typeof l.opacity === 'number' ? l.opacity : fb.opacity ?? 1,
          };
        });
        return {
          background: normalizePondSrc(data.background, pond.src),
          fishCenter: data.fishCenter,
          maxFishWidth: typeof data.maxFishWidth === 'number' ? data.maxFishWidth : 0.22,
          layers,
        };
      }
    } catch {
      // file:// 或离线环境优雅回退
    }
    return pond.fallbackConfig;
  })();
  return pondConfigPromise;
}

// ==================== 包 C2 异变专属素材 + 离屏程序化重映射缓存 ====================

/** 水平翻转朝左原图至项目统一的朝右标准（+X 头部，-X 尾部） */
function flipImageToFacingRight(img) {
  if (typeof document === 'undefined') return null;
  const w = Math.max(1, img.naturalWidth || img.width);
  const h = Math.max(1, img.naturalHeight || img.height);
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  if (!octx) return null;
  octx.translate(w, 0);
  octx.scale(-1, 1);
  octx.drawImage(img, 0, 0, w, h);
  return off;
}

function lerpChannel(a, b, t) {
  return Math.round(a + (b - a) * t);
}

/**
 * 一次性离屏像素级色彩重映射 + 纹理叠绘（每个 speciesId + variant 仅计算一次并常驻缓存，绝不每帧运行！）
 * 保留原鱼完整透明轮廓与明暗层次。
 */
function buildProceduralVariantCanvas(img, variant) {
  if (typeof document === 'undefined') return null;
  const w = Math.max(1, img.naturalWidth || img.width);
  const h = Math.max(1, img.naturalHeight || img.height);
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d', { willReadFrequently: true });
  if (!octx) return null;

  octx.drawImage(img, 0, 0, w, h);

  // 梯度三色表：暗部 -> 中调 -> 高光
  const gradients = {
    ink: [
      [14, 22, 26],
      [44, 56, 62],
      [234, 226, 208],
    ],
    gold: [
      [136, 70, 14],
      [232, 168, 48],
      [255, 245, 190],
    ],
    moon: [
      [48, 82, 124],
      [158, 198, 232],
      [242, 250, 255],
    ],
    dragon: [
      [108, 20, 18],
      [204, 50, 38],
      [248, 206, 102],
    ],
  };

  const stops = gradients[variant];
  if (!stops) return off;

  try {
    const imgData = octx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const [c0, c1, c2] = stops;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 8) continue;
      // 感知亮度
      let lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      // 墨染增强宣纸飞白对比度
      if (variant === 'ink') {
        lum = Math.max(0, Math.min(1, (lum - 0.5) * 1.48 + 0.46));
      } else if (variant === 'dragon') {
        lum = Math.max(0, Math.min(1, Math.pow(lum, 0.92)));
      }

      let r;
      let g;
      let b;
      if (lum < 0.55) {
        const t = lum / 0.55;
        r = lerpChannel(c0[0], c1[0], t);
        g = lerpChannel(c0[1], c1[1], t);
        b = lerpChannel(c0[2], c1[2], t);
      } else {
        const t = (lum - 0.55) / 0.45;
        r = lerpChannel(c1[0], c2[0], t);
        g = lerpChannel(c1[1], c2[1], t);
        b = lerpChannel(c1[2], c2[2], t);
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
    octx.putImageData(imgData, 0, 0);

    // 龙纹叠加精致描金云龙波纹（裁剪在鱼体 Alpha 内，零外溢）
    if (variant === 'dragon') {
      octx.save();
      octx.globalCompositeOperation = 'source-atop';
      octx.strokeStyle = 'rgba(248, 206, 102, 0.52)';
      octx.lineWidth = Math.max(2, h * 0.024);
      octx.lineCap = 'round';
      for (let row = 0; row < 2; row++) {
        octx.beginPath();
        const baseY = h * (0.4 + row * 0.17);
        octx.moveTo(w * 0.22, baseY);
        octx.bezierCurveTo(w * 0.36, baseY - h * 0.12, w * 0.52, baseY + h * 0.12, w * 0.72, baseY - h * 0.04);
        octx.stroke();
      }
      octx.restore();
    } else if (variant === 'gold') {
      // 金鳞叠加柔和高光带
      octx.save();
      octx.globalCompositeOperation = 'source-atop';
      const gloss = octx.createLinearGradient(0, h * 0.18, 0, h * 0.65);
      gloss.addColorStop(0, 'rgba(255, 248, 204, 0.34)');
      gloss.addColorStop(1, 'rgba(255, 210, 90, 0)');
      octx.fillStyle = gloss;
      octx.fillRect(0, 0, w, h);
      octx.restore();
    } else if (variant === 'moon') {
      // 月华背部淡月白柔辉
      octx.save();
      octx.globalCompositeOperation = 'source-atop';
      const sheen = octx.createLinearGradient(0, h * 0.1, 0, h * 0.75);
      sheen.addColorStop(0, 'rgba(242, 250, 255, 0.36)');
      sheen.addColorStop(1, 'rgba(120, 172, 224, 0)');
      octx.fillStyle = sheen;
      octx.fillRect(0, 0, w, h);
      octx.restore();
    }
  } catch {
    // 跨域或极少数受限 Canvas 环境下优雅回退为原图，避免抛出异常
  }

  return off;
}

/**
 * 解析并获取鱼类的最终渲染精灵（已统一为头朝右）：
 * 1. normal -> 原鱼精灵；
 * 2. 适用鲤鱼且专属 V3 WebP 就绪 -> 翻转后离屏缓存的专属图；
 * 3. 其他 47 种鱼，或专属 WebP 尚未加载/加载失败 -> 一次性离屏程序化异变缓存！
 */
export function getVariantFishAsset(fishId, variant = 'normal') {
  const baseMeta = fishManifest[fishId];
  const scaleMul = baseMeta?.scaleMul || 2.35;

  if (!isSpecialVariant(variant)) {
    const base = getFishAsset(fishId);
    return base ? { img: base.img, meta: base.meta, isExclusive: false } : null;
  }

  // 1. 优先尝试专属鲤鱼 WebP
  const exSkin = resolveExclusiveSkin(fishId, variant);
  if (exSkin) {
    const key = `variant:koi:${variant}`;
    const entry = loadOne(key, exSkin.src);
    if (entry.ready && entry.img && !entry.failed) {
      const cacheKey = `ex:${variant}`;
      let canvas = variantCanvasCache.get(cacheKey);
      if (!canvas) {
        canvas = exSkin.facingLeft ? flipImageToFacingRight(entry.img) : entry.img;
        if (canvas) variantCanvasCache.set(cacheKey, canvas);
      }
      if (canvas) {
        return {
          img: canvas,
          meta: { scaleMul, tailX: exSkin.facingLeft ? 1 - exSkin.tailX : exSkin.tailX },
          isExclusive: true,
        };
      }
    }
    // 若专属图仍在加载或加载失败，自动继续往下回退至离屏程序化异变！
  }

  // 2. 程序化离屏异变缓存
  const base = getFishAsset(fishId);
  if (!base) return null;
  const procKey = `proc:${fishId}:${variant}`;
  let procCanvas = variantCanvasCache.get(procKey);
  if (!procCanvas) {
    procCanvas = buildProceduralVariantCanvas(base.img, variant);
    if (procCanvas) variantCanvasCache.set(procKey, procCanvas);
  }
  return {
    img: procCanvas || base.img,
    meta: base.meta,
    isExclusive: false,
  };
}

/**
 * 为 DOM 列表（背箱、鱼池详情、山海异珍录）返回异变缩略图 URL（优先专属 WebP，次选缓存的离屏 DataURL）
 */
export function getVariantFishThumbUrl(fishId, variant = 'normal') {
  if (!isSpecialVariant(variant)) {
    return getFishSpriteUrl(fishId);
  }
  const exSkin = resolveExclusiveSkin(fishId, variant);
  if (exSkin) {
    const entry = loadOne(`variant:koi:${variant}`, exSkin.src);
    if (!entry.failed) {
      return exSkin.src;
    }
  }
  const thumbKey = `${fishId}:${variant}`;
  if (variantThumbCache.has(thumbKey)) return variantThumbCache.get(thumbKey);

  const asset = getVariantFishAsset(fishId, variant);
  if (asset && asset.img && typeof asset.img.toDataURL === 'function') {
    try {
      const url = asset.img.toDataURL('image/png');
      variantThumbCache.set(thumbKey, url);
      return url;
    } catch {
      // ignore
    }
  }
  return getFishSpriteUrl(fishId);
}

/** 预热四色鲤专属素材（按需空闲加载） */
export function preloadVariantSkins() {
  for (const [v, meta] of Object.entries(ART_ASSETS.variants?.koiSkins || {})) {
    if (meta?.src) loadOne(`variant:koi:${v}`, meta.src, { priority: 'low' });
  }
}

/** 仅供自动化自测模拟专属资源加载失败回退 */
export function _setVariantAssetFailedForTest(variant, failed) {
  const meta = ART_ASSETS.variants?.koiSkins?.[variant];
  if (!meta) return;
  const entry = loadOne(`variant:koi:${variant}`, meta.src);
  entry.failed = Boolean(failed);
  if (failed) variantCanvasCache.delete(`ex:${variant}`);
}
