// 渐进式美术资源加载器（Progressive Asset Loader）
// 仅加载已放入 assets/ 的素材（零 404 报错），未提供图片的对象自动回退至程序化绘制

const READY_FISH_SCALES = {
  // 1. 青溪古渡 (7/7)
  silver_minnow: 2.35,
  qingxi_carp: 2.35,
  mandarin_fish: 2.35,
  crimson_koi: 2.35,
  ink_catfish: 2.4,
  golden_dragon_carp: 2.4,
  glass_koi: 2.35,
  // 2. 芦花幽泽 (7/7)
  reed_loach: 2.35,
  yellow_catfish: 2.35,
  firefly_bream: 2.35,
  amber_snakehead: 2.4,
  moon_eel: 2.45,
  ancient_shadow_catfish: 2.45,
  firefly_silk_loach: 2.45,
  // 3. 珊瑚蔚海 (7/7)
  reef_snapper: 2.35,
  striped_mackerel: 2.4,
  azure_grouper: 2.4,
  jade_manta: 2.45,
  golden_tuna: 2.45,
  blue_marlin_king: 2.55,
  leafy_seadragon: 2.4,
  // 4. 沉船迷雾湾 (7/7)
  fog_herring: 2.35,
  ghost_squid: 2.4,
  lantern_angler: 2.4,
  silver_ribbonfish: 2.5,
  abyssal_barracuda: 2.5,
  kraken_lord: 2.5,
  abyssal_chimaera: 2.45,
  // 5. 极寒冰渊 (7/7)
  ice_cod: 2.35,
  arctic_char: 2.4,
  frost_halibut: 2.4,
  crystal_sturgeon: 2.5,
  narwhal_spear: 2.55,
  frost_white_whale: 2.6,
  aurora_manta: 2.5,
  // 6. 熔岩海沟 (7/7)
  ember_perch: 2.35,
  obsidian_ray: 2.45,
  magma_moray: 2.5,
  crimson_coelacanth: 2.45,
  volcanic_oarfish: 2.45,
  crimson_mosasaur: 2.6,
  crimson_arowana: 2.45,
  // 7. 太古归墟 (7/7)
  starlight_dace: 2.35,
  void_nautilus: 2.35,
  celestial_sturgeon: 2.5,
  abyssal_leviathan_eel: 2.5,
  xuanwu_beast: 2.55,
  kunpeng_beast: 2.65,
  astral_kun_spirit: 2.6,
};

const fishManifest = {};
for (const [id, scaleMul] of Object.entries(READY_FISH_SCALES)) {
  fishManifest[id] = { src: `./assets/fish/${id}.webp`, scaleMul };
}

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
  fish: fishManifest,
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
  // Preload boats & waters immediately; fish sprites lazy-load smoothly on demand + background prewarm
  for (const category of ['boats', 'waters']) {
    for (const [id, meta] of Object.entries(ASSET_MANIFEST[category])) {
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
