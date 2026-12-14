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
    canopy_skiff: {
      src: './assets/boats/canopy_skiff.webp',
      drawW: 312,
      waterlineV: 0.83,
      rodMount: { u: 0.745, v: 0.56 },
      lantern: {
        center: { u: 0.81, v: 0.47 },
        glowColor: 'rgba(255, 162, 88, 0.74)',
      },
    },
    wave_breaker: {
      src: './assets/boats/wave_breaker.webp',
      drawW: 344,
      waterlineV: 0.84,
      rodMount: { u: 0.742, v: 0.52 },
      lantern: {
        center: { u: 0.822, v: 0.44 },
        glowColor: 'rgba(255, 212, 118, 0.78)',
      },
    },
    mist_vessel: {
      src: './assets/boats/mist_vessel.webp',
      drawW: 326,
      waterlineV: 0.84,
      rodMount: { u: 0.772, v: 0.49 },
      lantern: {
        center: { u: 0.922, v: 0.22 },
        glowColor: 'rgba(116, 245, 214, 0.84)',
      },
    },
    ice_breaker: {
      src: './assets/boats/ice_breaker.webp',
      drawW: 356,
      waterlineV: 0.83,
      rodMount: { u: 0.652, v: 0.43 },
      lantern: {
        center: { u: 0.688, v: 0.58 },
        glowColor: 'rgba(255, 212, 130, 0.76)',
      },
    },
    flame_ark: {
      src: './assets/boats/flame_ark.webp',
      drawW: 342,
      waterlineV: 0.84,
      rodMount: { u: 0.722, v: 0.47 },
      lantern: {
        center: { u: 0.778, v: 0.23 },
        glowColor: 'rgba(255, 136, 70, 0.84)',
      },
    },
    astral_starship: {
      src: './assets/boats/astral_starship.webp',
      drawW: 368,
      waterlineV: 0.84,
      rodMount: { u: 0.732, v: 0.48 },
      lantern: {
        center: { u: 0.952, v: 0.65 },
        glowColor: 'rgba(252, 224, 136, 0.88)',
      },
    },
  },
  waters: {
    qingxi: { src: './assets/waters/qingxi.webp' },
    luhua: { src: './assets/waters/luhua.webp' },
    shanhu: { src: './assets/waters/shanhu.webp' },
    chenchuan: { src: './assets/waters/chenchuan.webp' },
    bingyuan: { src: './assets/waters/bingyuan.webp' },
    rongyan: { src: './assets/waters/rongyan.webp' },
    guixu: { src: './assets/waters/guixu.webp' },
  },
  fish: {
    silver_minnow: {
      src: './assets/fish/silver_minnow.webp',
      scaleMul: 2.35,
    },
    qingxi_carp: {
      src: './assets/fish/qingxi_carp.webp',
      scaleMul: 2.35,
    },
    mandarin_fish: {
      src: './assets/fish/mandarin_fish.webp',
      scaleMul: 2.35,
    },
    crimson_koi: {
      src: './assets/fish/crimson_koi.webp',
      scaleMul: 2.35,
    },
    ink_catfish: {
      src: './assets/fish/ink_catfish.webp',
      scaleMul: 2.4,
    },
    golden_dragon_carp: {
      src: './assets/fish/golden_dragon_carp.webp',
      scaleMul: 2.4,
    },
    glass_koi: {
      src: './assets/fish/glass_koi.webp',
      scaleMul: 2.35,
    },
    reed_loach: {
      src: './assets/fish/reed_loach.webp',
      scaleMul: 2.35,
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
