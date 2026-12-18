// 集中美术资源配置中心（Centralized Art Asset Registry）
// 仅指向 WebP 线上资源；原始 PNG 不参与部署。后续替换美术或扩展独立水草/岩石素材仅需修改此文件。

export const ART_PALETTE = {
  inkCyan: '#102B32',
  jade: '#287C72',
  skyCyan: '#8ABFBE',
  xuanPaper: '#F3E9D2',
  bronzeGold: '#C9A45C',
  vermilion: '#B63D31',
  moonSilver: '#C8DDE5',
  abyssPurple: '#76649D',
};

export const TOWN_FALLBACK_ZONES = [
  { id: 'tea', label: '林娘 · 茶楼', rect: [0.04, 0.11, 0.35, 0.24] },
  { id: 'home', label: '小院 · 鱼池', rect: [0.58, 0.14, 0.39, 0.19] },
  { id: 'tackle', label: '老鲁 · 渔具铺', rect: [0.025, 0.41, 0.35, 0.18] },
  { id: 'boat', label: '阿木 · 船坊', rect: [0.6, 0.38, 0.38, 0.19] },
  { id: 'quests', label: '悬赏榜', rect: [0.08, 0.61, 0.26, 0.15] },
  { id: 'depart', label: '渡口 · 出航', rect: [0.46, 0.71, 0.47, 0.15] },
];

export const POND_FALLBACK_CONFIG = {
  background: './assets/pond/qingxi-pond.webp',
  fishCenter: [0.16, 0.32, 0.84, 0.81],
  maxFishWidth: 0.22,
  layers: [
    { id: 'river_grass', src: './assets/pond/river-grass.webp', pos: [0.12, 0.965, 0.36], opacity: 0.45 },
    { id: 'pond_lotus', src: './assets/pond/pond-lotus.webp', pos: [0.82, 0.37, 0.24], opacity: 1 },
    { id: 'pond_lamp', src: './assets/pond/pond-lamp.webp', pos: [0.92, 1.01, 0.37], opacity: 1 },
  ],
};

export const ART_ASSETS = {
  scenes: {
    startPoster: {
      src: './assets/scenes/jade-dawn.webp',
      naturalW: 1051,
      naturalH: 1496,
      // 坐标均以原图左上角为原点 (0..1)
      anchors: {
        title: { u: 0.5, v: 0.1 },
        action: { u: 0.5, v: 0.88 },
        lantern: { u: 0.61, v: 0.345 },
        kunEye: { u: 0.187, v: 0.555 },
        waterlineV: 0.4,
      },
    },
    town: {
      qingxi: {
        src: './assets/scenes/qingxi-town.webp',
        zonesUrl: './assets/scenes/town.json',
        naturalW: 1052,
        naturalH: 1494,
        fallbackZones: TOWN_FALLBACK_ZONES,
      },
    },
    pond: {
      qingxi: {
        src: './assets/pond/qingxi-pond.webp',
        configUrl: './assets/pond/pond.json',
        naturalW: 941,
        naturalH: 1672,
        layers: {
          river_grass: './assets/pond/river-grass.webp',
          pond_lotus: './assets/pond/pond-lotus.webp',
          pond_lamp: './assets/pond/pond-lamp.webp',
        },
        fallbackConfig: POND_FALLBACK_CONFIG,
      },
    },
  },

  // 包 C2 异变专属素材（V3 四色鲤 WebP，原图头朝左，加载后离屏翻转为统一朝右标准）
  variants: {
    koiSkins: {
      ink: { name: '墨染', src: './assets/variants/koi-ink.webp', tailX: 0.8, facingLeft: true },
      gold: { name: '金鳞', src: './assets/variants/koi-gold.webp', tailX: 0.77, facingLeft: true },
      moon: { name: '月华', src: './assets/variants/koi-moon.webp', tailX: 0.68, facingLeft: true },
      dragon: { name: '龙纹', src: './assets/variants/koi-dragon.webp', tailX: 0.81, facingLeft: true },
    },
  },

  // 各海域水下底图 & 独立透明前景/中景水草与岩石素材预留槽
  // 后续新增透明 WebP 素材时，直接往 props.mid / props.fore 中追加：
  // { src: './assets/underwater/weed_01.webp', x: 380, depthRatio: 0.82, width: 140, parallax: 0.9, sway: 0.04 }
  underwater: {
    qingxi: {
      backdrop: './assets/scenes/qingxi-depth.webp',
      preserveSeabedArt: true, // 保留左下古石灯与右下沉木，不覆盖黑色河床
      parallax: 0.22,
      props: {
        mid: [
          {
            src: './assets/pond/river-grass.webp',
            x: 150,
            depthRatio: 1.02,
            width: 190,
            parallax: 0.92,
            sway: 0.035,
            alpha: 0.42,
          },
        ],
        fore: [],
      },
    },
    luhua: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
    shanhu: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
    chenchuan: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
    bingyuan: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
    rongyan: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
    guixu: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
  },

  // 水面山水横卷
  waters: {
    qingxi: { src: './assets/waters/qingxi.webp' },
    luhua: { src: './assets/waters/luhua.webp' },
    shanhu: { src: './assets/waters/shanhu.webp' },
    chenchuan: { src: './assets/waters/chenchuan.webp' },
    bingyuan: { src: './assets/waters/bingyuan.webp' },
    rongyan: { src: './assets/waters/rongyan.webp' },
    guixu: { src: './assets/waters/guixu.webp' },
  },

  // NPC 立绘
  npcs: {
    laolu: './assets/npcs/laolu.webp',
    linniang: './assets/npcs/linniang.webp',
    amu: './assets/npcs/amu.webp',
  },

  // 7 阶船只素材与挂点元数据
  boats: {
    wood_raft: {
      src: './assets/boats/wood_raft.webp',
      drawW: 288,
      waterlineV: 0.84,
      rodMount: { u: 0.455, v: 0.54 },
      lantern: {
        center: { u: 0.814, v: 0.27 },
        hook: { u: 0.814, v: 0.1 },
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

  // 49 种鱼类 WebP 精灵比例表
  fishScales: {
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
  },
  fishBasePath: './assets/fish',
};

export function getFishSrc(fishId) {
  if (!ART_ASSETS.fishScales[fishId]) return null;
  return `${ART_ASSETS.fishBasePath}/${fishId}.webp`;
}
