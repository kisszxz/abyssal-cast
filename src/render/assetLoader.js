// 渐进式美术资源加载器（Progressive Asset Loader）
// 仅加载已放入 assets/ 的素材（零 404 报错），未提供图片的对象自动回退至程序化绘制

export const ASSET_MANIFEST = {
  boats: {
    wood_raft: {
      src: './assets/boats/wood_raft.webp',
      drawW: 288,
      waterlineV: 0.84,
      rodMount: { u: 0.455, v: 0.54 },
      lantern: {
        center: { u: 0.814, v: 0.27 },
        hook: { u: 0.814, v: 0.10 },
        poleBase: { u: 0.772, v: 0.56 },
        drawPole: true,
        glowColor: 'rgba(255, 196, 108, 0.72)',
      },
    },
  },
  waters: {
    qingxi: {
      src: './assets/waters/qingxi.webp',
    },
  },
  fish: {
    golden_dragon_carp: {
      src: './assets/fish/golden_dragon_carp.webp',
      scaleMul: 2.35, // 相对 sp.sizePx 的水下绘制宽度倍率
    },
    crimson_koi: {
      src: './assets/fish/crimson_koi.webp',
      scaleMul: 2.3,
    },
  },
};

const imageCache = new Map();

function loadOne(key, src) {
  if (imageCache.has(key)) return imageCache.get(key);
  const entry = { img: null, ready: false, failed: false };
  imageCache.set(key, entry);
  if (typeof Image === 'undefined') return entry;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    entry.img = img;
    entry.ready = true;
  };
  img.onerror = () => {
    entry.failed = true;
  };
  img.src = src;
  return entry;
}

export function preloadAllAssets() {
  for (const [category, entries] of Object.entries(ASSET_MANIFEST)) {
    for (const [id, meta] of Object.entries(entries)) {
      if (meta?.src) loadOne(`${category}:${id}`, meta.src);
    }
  }
}

export function getBoatAsset(boatId) {
  const meta = ASSET_MANIFEST.boats[boatId];
  if (!meta) return null;
  const entry = loadOne(`boats:${boatId}`, meta.src);
  return entry.ready && entry.img ? { img: entry.img, meta } : null;
}

export function getWaterAsset(waterId) {
  const meta = ASSET_MANIFEST.waters[waterId];
  if (!meta) return null;
  const entry = loadOne(`waters:${waterId}`, meta.src);
  return entry.ready && entry.img ? { img: entry.img, meta } : null;
}

export function getFishAsset(fishId) {
  const meta = ASSET_MANIFEST.fish[fishId];
  if (!meta) return null;
  const entry = loadOne(`fish:${fishId}`, meta.src);
  return entry.ready && entry.img ? { img: entry.img, meta } : null;
}

export function getFishSpriteUrl(fishId) {
  return ASSET_MANIFEST.fish[fishId]?.src || null;
}
