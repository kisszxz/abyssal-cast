// 渐进式美术资源加载器（Progressive, Decode-Gated & Lazy Asset Loader）
// 所有资源路径来自 src/config/artAssets.js，统一附加缓存版本 ?v=v4.1。
// 支持：复用加载中 Promise + img.decode() 就绪门控、朝左图一次性离屏翻转为统一朝右标准、
// 整尾连续 Alpha 剪影（按水深变色，零竖缝）、专属 V3 异变图与离屏程序化异变缓存及失败回退。

import {
  ART_ASSETS,
  getFishSrc,
  getFishSpriteMeta,
  withAssetVersion,
} from '../config/artAssets.js';
import { isSpecialVariant, resolveExclusiveSkin } from '../config/variants.js';

const fishManifest = {};
for (const [id, scaleMul] of Object.entries(ART_ASSETS.fishScales)) {
  const sm = getFishSpriteMeta(id);
  fishManifest[id] = {
    src: getFishSrc(id),
    scaleMul,
    facingLeft: Boolean(sm.facingLeft),
    tailX: sm.tailX ?? 0.24,
    swimStyle: sm.swimStyle || 'normal',
  };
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
const flippedFishCache = new Map();
const silhouetteCache = new Map();
const variantCanvasCache = new Map();
const variantThumbCache = new Map();
let townZonesPromise = null;
let pondConfigPromise = null;

/** 加载并解码单张图像；重复调用相同 key 直接复用缓存与加载中的 Promise */
function loadOne(key, rawSrc, { priority = 'auto' } = {}) {
  if (!rawSrc) {
    return { img: null, ready: false, failed: true, promise: Promise.resolve(null), listeners: [] };
  }
  if (imageCache.has(key)) return imageCache.get(key);

  const src = withAssetVersion(rawSrc);
  let resolvePromise;
  const promise = new Promise((resolve) => {
    resolvePromise = resolve;
  });

  const entry = {
    key,
    src,
    img: null,
    ready: false,
    failed: false,
    listeners: [],
    promise,
  };
  imageCache.set(key, entry);

  if (typeof Image === 'undefined') {
    resolvePromise(null);
    return entry;
  }

  const img = new Image();
  img.decoding = 'async';
  if ('fetchPriority' in img && priority !== 'auto') {
    img.fetchPriority = priority;
  }

  const finishSuccess = () => {
    if (entry.ready || entry.failed) return;
    entry.img = img;
    entry.ready = true;
    const cbs = entry.listeners;
    entry.listeners = [];
    for (const cb of cbs) cb(img);
    resolvePromise(img);
  };

  const finishFail = () => {
    if (entry.ready || entry.failed) return;
    entry.failed = true;
    entry.listeners = [];
    resolvePromise(null);
  };

  img.onload = () => {
    if (typeof img.decode === 'function') {
      img.decode().then(finishSuccess).catch(finishSuccess);
    } else {
      finishSuccess();
    }
  };
  img.onerror = finishFail;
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

export function ensureImageDecoded(key, rawSrc, opts) {
  const entry = loadOne(key, rawSrc, opts);
  if (entry.ready && entry.img) return Promise.resolve(entry.img);
  if (entry.failed) return Promise.resolve(null);
  return entry.promise;
}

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

/** 将原始鱼精灵标准化为头朝右 Canvas/Image（缓存复用，零每帧开销） */
function getNormalizedFishImage(fishId, img, meta) {
  if (!meta?.facingLeft) return img;
  if (flippedFishCache.has(fishId)) return flippedFishCache.get(fishId);
  const flipped = flipImageToFacingRight(img);
  if (flipped) flippedFishCache.set(fishId, flipped);
  return flipped || img;
}

/**
 * 首屏最小化预加载：启动海报、当前水域与当前船只。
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

let activeWaterLoadToken = 0;

/**
 * 按水域懒加载：
 * 1. 优先解码当前水域的 surface + depth 两张底图；
 * 2. 底图就绪后校验 token（若已切换去其他水域则立刻取消过期回调）；
 * 3. 再按需低优先级加载该水域专属透明装饰层（如芦花 6 层）和该水域鱼精灵。
 */
export function prewarmWaterAssets(waterId, fishIds = []) {
  const token = ++activeWaterLoadToken;
  const waterMeta = ART_ASSETS.waters[waterId];
  const uw = ART_ASSETS.underwater[waterId];
  const sceneCfg = ART_ASSETS.scenes[waterId];

  const baseTasks = [];
  if (waterMeta?.src) baseTasks.push(ensureImageDecoded(`waters:${waterId}`, waterMeta.src, { priority: 'high' }));
  if (uw?.backdrop) baseTasks.push(ensureImageDecoded(`underwater:${waterId}`, uw.backdrop, { priority: 'high' }));

  const loadSecondaries = () => {
    if (token !== activeWaterLoadToken) return; // 切换地图后自动丢弃过期回调
    for (const group of ['mid', 'fore']) {
      for (const prop of uw?.props?.[group] || []) {
        if (prop?.src) loadOne(`prop:${prop.src}`, prop.src, { priority: 'low' });
      }
    }
    if (Array.isArray(sceneCfg?.layers)) {
      for (const layer of sceneCfg.layers) {
        if (layer?.src) loadOne(`waterScene:${waterId}:${layer.key}`, layer.src, { priority: 'low' });
      }
    }
    for (const fid of fishIds) {
      const meta = fishManifest[fid];
      if (meta?.src) loadOne(`fish:${fid}`, meta.src, { priority: 'low' });
    }
  };

  if (baseTasks.length > 0) {
    Promise.all(baseTasks).then(() => {
      if (token !== activeWaterLoadToken) return;
      scheduleIdle(loadSecondaries, 600);
    });
  } else {
    scheduleIdle(loadSecondaries, 900);
  }
  return token;
}

export function getWaterSceneConfig(waterId) {
  return ART_ASSETS.scenes?.[waterId] || null;
}

export function getWaterSceneLayerAsset(waterId, layerKey) {
  const cfg = ART_ASSETS.scenes?.[waterId];
  const layer = cfg?.layers?.find((l) => l.key === layerKey);
  if (!layer?.src) return null;
  const entry = loadOne(`waterScene:${waterId}:${layerKey}`, layer.src, { priority: 'low' });
  // 单个装饰失败时安全返回 null，由渲染层静默跳过
  return entry.ready && entry.img && !entry.failed ? entry.img : null;
}

export function scheduleIdle(fn, timeout = 1600) {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fn, { timeout });
  } else {
    setTimeout(fn, 280);
  }
}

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

/** 获取已标准化的头朝右基础鱼精灵，返回 { img, meta: { scaleMul, tailAnchor, mouthAnchor, facingLeft } } */
export function getFishAsset(fishId) {
  const meta = fishManifest[fishId];
  if (!meta) return null;
  const entry = loadOne(`fish:${fishId}`, meta.src);
  if (!entry.ready || !entry.img || entry.failed) return null;
  const normImg = getNormalizedFishImage(fishId, entry.img, meta);
  // 翻转后，头在右 (+X)，尾根在左 (0..1，越接近 0 越靠尾尖；tailX===null 表示胸鳍波浪游动如鬼蝠鲼)
  const tailAnchor =
    meta.tailX === null
      ? null
      : meta.facingLeft
        ? Math.max(0.12, Math.min(0.45, 1 - (meta.tailX ?? 0.78)))
        : meta.tailX ?? 0.24;
  // 鱼嘴坐标同步镜像修正（头朝右标准图内比例 0..1）
  const rawMouth = Array.isArray(meta.mouth) && meta.mouth.length === 2 ? meta.mouth : null;
  const mouthAnchor = rawMouth
    ? [meta.facingLeft ? 1 - rawMouth[0] : rawMouth[0], rawMouth[1]]
    : [0.94, 0.5];
  return {
    img: normImg,
    meta: { ...meta, tailAnchor, mouthAnchor },
  };
}

export function getFishSpriteUrl(fishId) {
  const raw = fishManifest[fishId]?.src;
  return raw ? withAssetVersion(raw) : null;
}

/** 判断 DOM <img> 缩略图是否需要水平镜像 (.flip-x) 以统一头朝右观感 */
export function isFishThumbFacingLeft(fishId, variant = 'normal') {
  if (isSpecialVariant(variant)) {
    const exSkin = resolveExclusiveSkin(fishId, variant);
    if (exSkin) {
      const entry = loadOne(`variant:koi:${variant}`, exSkin.src);
      if (!entry.failed) return Boolean(exSkin.facingLeft);
    }
    // 程序化异变 DataURL 来自已翻转为朝右的离屏 Canvas，不需要再翻转！
    return false;
  }
  return Boolean(fishManifest[fishId]?.facingLeft);
}

/**
 * 整尾连续 Alpha 水墨剪影缓存（已基于标准化头朝右精灵生成；按水深墨青分层缓存，零分片竖缝）
 */
export function getFishSilhouetteCanvas(fishId, tint = '#0b222a') {
  const cacheKey = `${fishId}:${tint}`;
  if (silhouetteCache.has(cacheKey)) return silhouetteCache.get(cacheKey);
  const asset = getFishAsset(fishId);
  if (!asset || typeof document === 'undefined') return null;

  const { img } = asset;
  const w = Math.max(1, img.naturalWidth || img.width);
  const h = Math.max(1, img.naturalHeight || img.height);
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

// ==================== 古镇场景预取与 decode 就绪门控 ====================

export function getTownBackdropEntry() {
  const town = ART_ASSETS.scenes.town.qingxi;
  return loadOne('scene:town:qingxi', town.src);
}

export function getTownBackdropUrl() {
  return withAssetVersion(ART_ASSETS.scenes.town.qingxi.src);
}

/** 古镇空闲时预解码三家店铺 2:1 实景横图（复用缓存与加载中 Promise） */
export function preloadShopScenes({ priority = 'low' } = {}) {
  const shops = ART_ASSETS.scenes.shops || {};
  return Promise.all(
    Object.entries(shops).map(([npcId, meta]) =>
      meta?.src ? ensureImageDecoded(`scene:shop:${npcId}`, meta.src, { priority }) : Promise.resolve(null)
    )
  );
}

export function getShopSceneUrl(npcId) {
  const src = ART_ASSETS.scenes.shops?.[npcId]?.src;
  return src ? withAssetVersion(src) : null;
}

export function getShopSceneEntry(npcId) {
  const src = ART_ASSETS.scenes.shops?.[npcId]?.src;
  return src ? loadOne(`scene:shop:${npcId}`, src) : null;
}

export function getAtlasSceneUrl() {
  const src = ART_ASSETS.scenes.atlas?.src;
  return src ? withAssetVersion(src) : null;
}

export function preloadAtlasScene({ priority = 'low' } = {}) {
  const src = ART_ASSETS.scenes.atlas?.src;
  return src ? ensureImageDecoded('scene:atlas:main', src, { priority }) : Promise.resolve(null);
}

export function getBoatPreviewUrl(boatId) {
  const src = ART_ASSETS.boats?.[boatId]?.src;
  return src ? withAssetVersion(src) : null;
}

export function preloadTownScene({ priority = 'auto' } = {}) {
  const town = ART_ASSETS.scenes.town.qingxi;
  const imgPromise = town?.src ? ensureImageDecoded('scene:town:qingxi', town.src, { priority }) : Promise.resolve(null);
  const zonesPromise = loadTownZones();
  return Promise.all([imgPromise, zonesPromise]).then(([img, zones]) => ({
    bgOk: Boolean(img),
    img,
    zones,
  }));
}

export function loadTownZones() {
  if (townZonesPromise) return townZonesPromise;
  const town = ART_ASSETS.scenes.town.qingxi;
  townZonesPromise = (async () => {
    try {
      const resp = await fetch(withAssetVersion(town.zonesUrl), { cache: 'default' });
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

// ==================== 青溪别院 2.0 按外观懒加载与 decode 就绪门控 ====================

function resolvePondSceneSrc(sceneLevel = 0) {
  const pond = ART_ASSETS.scenes.pond.qingxi;
  const lv = Math.max(0, Math.floor(Number(sceneLevel) || 0));
  return pond?.tierBackdrops?.[lv] || pond?.src || './assets/pond/qingxi-pond.webp';
}

export function getPondSceneBackdropUrl(sceneLevel = 0) {
  return withAssetVersion(resolvePondSceneSrc(sceneLevel));
}

export function getPondSceneBackdropEntry(sceneLevel = 0) {
  const lv = Math.max(0, Math.floor(Number(sceneLevel) || 0));
  const src = resolvePondSceneSrc(lv);
  const key = lv === 0 ? 'scene:pond:backdrop' : `scene:pond:backdrop:lv${lv}`;
  return loadOne(key, src);
}

export function getPondSceneBackdropAsset(sceneLevel = 0) {
  const entry = getPondSceneBackdropEntry(sceneLevel);
  if (entry.ready && entry.img && !entry.failed) return entry.img;
  // 高阶景致加载失败时回退原青溪小池底图，保留庭院容量与全部交互
  if (sceneLevel > 0 && entry.failed) {
    const fallback = getPondSceneBackdropEntry(0);
    if (fallback.ready && fallback.img && !fallback.failed) return fallback.img;
  }
  return null;
}

export function preloadPondSceneBackdrop(sceneLevel = 0, { priority = 'high' } = {}) {
  const lv = Math.max(0, Math.floor(Number(sceneLevel) || 0));
  const src = resolvePondSceneSrc(lv);
  const key = lv === 0 ? 'scene:pond:backdrop' : `scene:pond:backdrop:lv${lv}`;
  return ensureImageDecoded(key, src, { priority }).then(async (img) => {
    if (img) return { ok: true, img, fallbackUsed: false };
    if (lv > 0) {
      const fb = await ensureImageDecoded('scene:pond:backdrop', resolvePondSceneSrc(0), { priority: 'high' });
      return { ok: Boolean(fb), img: fb || null, fallbackUsed: true };
    }
    return { ok: false, img: null, fallbackUsed: false };
  });
}

export function preloadPondAssets({ priority = 'auto', sceneLevel = 0 } = {}) {
  const pond = ART_ASSETS.scenes.pond.qingxi;
  if (!pond) return Promise.resolve({ bgOk: false, config: null, fallbackUsed: false });

  const bgPromise = preloadPondSceneBackdrop(sceneLevel, { priority });
  const layerPromises = Object.entries(pond.layers || {}).map(([id, src]) =>
    ensureImageDecoded(`scene:pond:layer:${id}`, src, { priority: 'low' })
  );
  const cfgPromise = loadPondConfig();

  // 底图与配置就绪即可安全展景（装饰透明层并发加载不阻塞进院）
  Promise.all(layerPromises).catch(() => {});
  return Promise.all([bgPromise, cfgPromise]).then(([bgRes, config]) => ({
    bgOk: Boolean(bgRes.ok),
    img: bgRes.img,
    fallbackUsed: Boolean(bgRes.fallbackUsed),
    config,
  }));
}

export function getPondBackdropEntry(sceneLevel = 0) {
  return getPondSceneBackdropEntry(sceneLevel);
}

export function getPondBackdropAsset(sceneLevel = 0) {
  return getPondSceneBackdropAsset(sceneLevel);
}

export function getPondLayerAsset(layerId, srcOverride = null) {
  const pond = ART_ASSETS.scenes.pond.qingxi;
  const src = srcOverride || pond.layers?.[layerId];
  if (!src) return null;
  const entry = loadOne(`scene:pond:layer:${layerId}`, src);
  return entry.ready && entry.img && !entry.failed ? entry.img : null;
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
      const resp = await fetch(withAssetVersion(pond.configUrl), { cache: 'default' });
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

function lerpChannel(a, b, t) {
  return Math.round(a + (b - a) * t);
}

/** 一次性离屏色彩重映射与纹理叠绘缓存（输入为已标准化的朝右鱼精灵，绝不每帧像素计算） */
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
      let lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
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
      octx.save();
      octx.globalCompositeOperation = 'source-atop';
      const gloss = octx.createLinearGradient(0, h * 0.18, 0, h * 0.65);
      gloss.addColorStop(0, 'rgba(255, 248, 204, 0.34)');
      gloss.addColorStop(1, 'rgba(255, 210, 90, 0)');
      octx.fillStyle = gloss;
      octx.fillRect(0, 0, w, h);
      octx.restore();
    } else if (variant === 'moon') {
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
    // 跨域等异常场景回退原图
  }

  return off;
}

/**
 * 统一外观解析（水下、博物志、背箱、鱼谱、鱼池共用）：
 * 1. normal -> 标准化后的 V4.1 / 原鱼精灵；
 * 2. 仅 qingxi_carp / crimson_koi 命中 V3 四色专属 WebP -> 离屏翻转缓存返回；
 * 3. 其他 47 种鱼（含独立物种 golden_dragon_carp、glass_koi）或专属图失败 -> 基于本鱼种的一次性离屏程序化异变缓存。
 */
export function getVariantFishAsset(fishId, variant = 'normal') {
  const baseMeta = fishManifest[fishId];
  const scaleMul = baseMeta?.scaleMul || 2.35;

  if (!isSpecialVariant(variant)) {
    const base = getFishAsset(fishId);
    return base ? { img: base.img, meta: base.meta, isExclusive: false } : null;
  }

  // 1. 优先尝试 V3 专属四色鲤 WebP（严格只认 KOI_EXCLUSIVE_SPECIES）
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
        const tailAnchor = exSkin.facingLeft
          ? Math.max(0.12, Math.min(0.45, 1 - (exSkin.tailX ?? 0.78)))
          : exSkin.tailX ?? 0.24;
        return {
          img: canvas,
          meta: { scaleMul, tailAnchor },
          isExclusive: true,
        };
      }
    }
  }

  // 2. 基于本鱼种的程序化离屏异变缓存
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

export function getVariantFishThumbUrl(fishId, variant = 'normal') {
  if (!isSpecialVariant(variant)) {
    return getFishSpriteUrl(fishId);
  }
  const exSkin = resolveExclusiveSkin(fishId, variant);
  if (exSkin) {
    const entry = loadOne(`variant:koi:${variant}`, exSkin.src);
    if (!entry.failed) {
      return withAssetVersion(exSkin.src);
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

export function preloadVariantSkins() {
  for (const [v, meta] of Object.entries(ART_ASSETS.variants?.koiSkins || {})) {
    if (meta?.src) loadOne(`variant:koi:${v}`, meta.src, { priority: 'low' });
  }
}

/** 仅供自动化自测模拟单图或专属资源加载失败回退 */
export function _setVariantAssetFailedForTest(variant, failed) {
  const meta = ART_ASSETS.variants?.koiSkins?.[variant];
  if (!meta) return;
  const entry = loadOne(`variant:koi:${variant}`, meta.src);
  entry.failed = Boolean(failed);
  if (failed) variantCanvasCache.delete(`ex:${variant}`);
}

export function _setSceneAssetFailedForTest(sceneKey, failed) {
  if (sceneKey === 'town') {
    const entry = getTownBackdropEntry();
    entry.failed = Boolean(failed);
    if (failed) entry.ready = false;
  } else if (sceneKey === 'pond') {
    const entry = getPondBackdropEntry();
    entry.failed = Boolean(failed);
    if (failed) entry.ready = false;
  }
}
