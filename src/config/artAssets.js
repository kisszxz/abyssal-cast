// 集中美术资源配置中心（Centralized Art Asset Registry）
// 仅指向 WebP 线上资源；原始 PNG 不参与部署。后续替换美术或扩展独立水草/岩石素材仅需修改此文件。

// 资源缓存版本号：升级美术包后递增，确保旧客户端刷新立即获取新图
export const ASSET_CACHE_VERSION = 'v6.0';

export function withAssetVersion(src) {
  if (!src || src.startsWith('data:')) return src;
  return src.includes('?') ? `${src}&v=${ASSET_CACHE_VERSION}` : `${src}?v=${ASSET_CACHE_VERSION}`;
}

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
        // 木质竖匾相对地图的牌心横坐标与顶边纵坐标 (0..1)
        plaqueAnchors: {
          tea: { u: 0.197, v: 0.146, shortLabel: '茶楼' },
          home: { u: 0.808, v: 0.159, shortLabel: '别院' },
          tackle: { u: 0.169, v: 0.437, shortLabel: '渔具铺' },
          boat: { u: 0.808, v: 0.408, shortLabel: '船坊' },
          quests: { u: 0.205, v: 0.652, shortLabel: '悬赏' },
          depart: { u: 0.708, v: 0.776, shortLabel: '渡口' },
        },
      },
    },
    // 青溪古镇三家店铺 2:1 实景横图（人像在右，左侧柔白洗淡承接竖排店名与姓名印）
    shops: {
      linniang: { key: 'tea', src: './assets/scenes/shops/tea.webp' },
      laolu: { key: 'tackle', src: './assets/scenes/shops/tackle.webp' },
      amu: { key: 'boat', src: './assets/scenes/shops/boat.webp' },
    },
    // 「山海行舟」山海舆图青绿山水长卷 (1145×1374, 5:6)
    atlas: {
      src: './assets/scenes/atlas.webp',
      naturalW: 1145,
      naturalH: 1374,
    },
    pond: {
      qingxi: {
        src: './assets/pond/qingxi-pond.webp',
        configUrl: './assets/pond/pond.json',
        naturalW: 941,
        naturalH: 1672,
        // 青溪别院 2.0 五级景致底图（按当前外观懒加载）
        tierBackdrops: {
          0: './assets/pond/qingxi-pond.webp',
          1: './assets/pond/pond-lv1.webp',
          2: './assets/pond/pond-lv2.webp',
          3: './assets/pond/pond-lv3.webp',
          4: './assets/pond/pond-lv4.webp',
        },
        layers: {
          river_grass: './assets/pond/river-grass.webp',
          pond_lotus: './assets/pond/pond-lotus.webp',
          pond_lamp: './assets/pond/pond-lamp.webp',
        },
        fallbackConfig: POND_FALLBACK_CONFIG,
      },
    },
    // V5「芦花幽泽 · 一苇渡秋」独立双底图与六层透明装饰配置（源自 manifest.json）
    luhua: {
      referenceFrame: [1000, 1476],
      waterline: 0.323,
      surface: './assets/scenes/luhua/surface.webp',
      depth: './assets/scenes/luhua/depth.webp',
      layers: [
        { key: 'egret', src: './assets/scenes/luhua/egret.webp', box: [0.58, 0.127, 0.11], anchor: [0.5, 0.5], opacity: 1, zGroup: 'sky' },
        { key: 'roots', src: './assets/scenes/luhua/roots.webp', box: [0.08, 0.324, 0.18], anchor: [0.5, 0.2], opacity: 0.57, zGroup: 'underwater_back', clipUnderwater: true },
        { key: 'driftwood', src: './assets/scenes/luhua/driftwood.webp', box: [0.86, 0.987, 0.39], anchor: [0.5, 1], opacity: 0.78, zGroup: 'underwater_back' },
        { key: 'reeds-left', src: './assets/scenes/luhua/reeds-left.webp', box: [0.042, 0.328, 0.17], anchor: [0.5, 1], opacity: 1, zGroup: 'surface_mid', swayPivotBottom: true },
        { key: 'reeds-right', src: './assets/scenes/luhua/reeds-right.webp', box: [0.958, 0.332, 0.27], anchor: [0.5, 1], opacity: 1, zGroup: 'surface_mid', swayPivotBottom: true },
        { key: 'lotus', src: './assets/scenes/luhua/lotus.webp', box: [0.73, 0.3, 0.087], anchor: [0.5, 0.5], opacity: 0.94, zGroup: 'surface_mid', floatSurface: true },
      ],
    },
    // V6 第三章「珊瑚蔚海」独立双底图与五层透明海底装饰配置（源自 manifest.json，严格按渲染顺序排列）
    shanhu: {
      referenceFrame: [800, 1240],
      waterline: 0.3225806451612903,
      surface: './assets/scenes/shanhu/surface.webp',
      depth: './assets/scenes/shanhu/depth.webp',
      hasBuiltInSun: true, // 海面自带太阳和白帆，夜间避免双日月并以夜云压暗原太阳
      layers: [
        { key: 'ruins', src: './assets/scenes/shanhu/ruins.webp', box: [0.21, 0.998, 0.57], anchor: [0.5, 1], opacity: 0.71, zGroup: 'underwater_back' },
        { key: 'fan', src: './assets/scenes/shanhu/fan.webp', box: [0.924, 0.68, 0.305], anchor: [0.5, 1], opacity: 0.79, zGroup: 'underwater_back' },
        { key: 'reef-left', src: './assets/scenes/shanhu/reef-left.webp', box: [0.044, 0.68, 0.43], anchor: [0.5, 1], opacity: 0.93, zGroup: 'underwater_back' },
        { key: 'reef-right', src: './assets/scenes/shanhu/reef-right.webp', box: [0.973, 0.735, 0.414], anchor: [0.5, 1], opacity: 0.93, zGroup: 'underwater_back' },
        { key: 'anemone', src: './assets/scenes/shanhu/anemone.webp', box: [0.065, 0.638, 0.131], anchor: [0.5, 1], opacity: 0.95, zGroup: 'underwater_back', currentSway: true },
      ],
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
    luhua: {
      backdrop: './assets/scenes/luhua/depth.webp',
      preserveSeabedArt: true, // 保留左下暗洞口与河床泥沙，不被旧黑块覆盖
      parallax: 0.18,
      props: { mid: [], fore: [] },
    },
    shanhu: {
      backdrop: './assets/scenes/shanhu/depth.webp',
      preserveSeabedArt: true,
      parallax: 0.18,
      props: { mid: [], fore: [] },
    },
    chenchuan: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
    bingyuan: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
    rongyan: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
    guixu: { backdrop: null, preserveSeabedArt: false, props: { mid: [], fore: [] } },
  },

  // 水面山水横卷
  waters: {
    qingxi: { src: './assets/waters/qingxi.webp' },
    luhua: { src: './assets/scenes/luhua/surface.webp' },
    shanhu: { src: './assets/scenes/shanhu/surface.webp' },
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
      src: './assets/boats/wupeng.webp',
      drawW: 300,
      waterlineV: 0.82,
      needsIndependentAngler: true,
      seatAnchor: { u: 0.565, v: 0.68 },
      rodMount: { u: 0.64, v: 0.48 },
      cabinGlow: { u: 0.382, v: 0.45 },
      lantern: {
        center: { u: 0.954, v: 0.36 },
        glowColor: 'rgba(255, 174, 88, 0.84)',
        builtIn: true,
      },
    },
    wave_breaker: {
      // 美术名「碧海轻舟」，注册在项目第三章实际船 ID「wave_breaker」（展示名：破浪楼船）
      src: './assets/scenes/shanhu/boat.webp',
      drawW: 312,
      waterlineV: 0.98,
      needsIndependentAngler: true,
      seatAnchor: { u: 0.56, v: 0.80 },
      rodMount: { u: 0.64, v: 0.56 },
      lantern: {
        center: { u: 0.93, v: 0.63 },
        glowColor: 'rgba(255, 178, 92, 0.84)',
        builtIn: true,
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

  // 49 种鱼类 WebP 精灵比例表（白鲦细长留白略多，适度补足比例）
  fishScales: {
    // 1. 青溪古渡 (7/7 · V4.1 正式版精绘，768×384 朝左)
    silver_minnow: 2.75,
    qingxi_carp: 2.42,
    mandarin_fish: 2.42,
    crimson_koi: 2.42,
    ink_catfish: 2.48,
    golden_dragon_carp: 2.52,
    glass_koi: 2.52,
    // 2. 芦花幽泽 (7/7 · V5 正式版精绘，768×384 朝左)
    reed_loach: 2.65,
    yellow_catfish: 2.48,
    firefly_bream: 2.42,
    amber_snakehead: 2.52,
    moon_eel: 2.72,
    ancient_shadow_catfish: 2.62,
    firefly_silk_loach: 2.68,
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
  // V4.1 & V5 朝左新绘鱼种元数据（facingLeft: true + manifest.json 的 tailX + 专属摆动风格）
  // 其余 35 种鱼维持原有朝右标准精灵，无需改动。
  fishSpriteMeta: {
    // 青溪古渡 (V4.1)
    silver_minnow: { facingLeft: true, tailX: 0.82, packVersion: 'v4.1' },
    qingxi_carp: { facingLeft: true, tailX: 0.79, packVersion: 'v4.1' },
    mandarin_fish: { facingLeft: true, tailX: 0.77, packVersion: 'v4.1' },
    crimson_koi: { facingLeft: true, tailX: 0.78, packVersion: 'v4.1' },
    ink_catfish: { facingLeft: true, tailX: 0.81, packVersion: 'v4.1' },
    golden_dragon_carp: { facingLeft: true, tailX: 0.78, packVersion: 'v4.1' },
    glass_koi: { facingLeft: true, tailX: 0.7, packVersion: 'v4.1' },
    // 芦花幽泽 (V5)
    reed_loach: { facingLeft: true, tailX: 0.87, packVersion: 'v5.0' },
    yellow_catfish: { facingLeft: true, tailX: 0.78, packVersion: 'v5.0' },
    firefly_bream: { facingLeft: true, tailX: 0.71, packVersion: 'v5.0' },
    amber_snakehead: { facingLeft: true, tailX: 0.84, packVersion: 'v5.0' },
    moon_eel: { facingLeft: true, tailX: 0.42, swimStyle: 'eel', packVersion: 'v5.0' },
    ancient_shadow_catfish: { facingLeft: true, tailX: 0.86, swimStyle: 'heavy', packVersion: 'v5.0' },
    firefly_silk_loach: { facingLeft: true, tailX: 0.65, swimStyle: 'ribbon', packVersion: 'v5.0' },
    // 珊瑚蔚海 (V6) —— 均 768×384 朝左，附带精准鱼嘴锚点与专属游动方式
    reef_snapper: { facingLeft: true, tailX: 0.74, mouth: [0.022, 0.58], swimStyle: 'normal', packVersion: 'v6.0' },
    striped_mackerel: { facingLeft: true, tailX: 0.81, mouth: [0.018, 0.56], swimStyle: 'normal', packVersion: 'v6.0' },
    azure_grouper: { facingLeft: true, tailX: 0.76, mouth: [0.014, 0.6], swimStyle: 'heavy', packVersion: 'v6.0' },
    jade_manta: { facingLeft: true, tailX: null, mouth: [0.105, 0.56], swimStyle: 'manta', packVersion: 'v6.0' },
    golden_tuna: { facingLeft: true, tailX: 0.8, mouth: [0.012, 0.55], swimStyle: 'normal', packVersion: 'v6.0' },
    blue_marlin_king: { facingLeft: true, tailX: 0.84, mouth: [0.205, 0.5], swimStyle: 'normal', packVersion: 'v6.0' },
    leafy_seadragon: { facingLeft: true, tailX: 0.55, mouth: [0.007, 0.5], swimStyle: 'seadragon', packVersion: 'v6.0' },
  },
  fishBasePath: './assets/fish',
};

export function getFishSrc(fishId) {
  if (!ART_ASSETS.fishScales[fishId]) return null;
  return `${ART_ASSETS.fishBasePath}/${fishId}.webp`;
}

export function getFishVersionedSrc(fishId) {
  const raw = getFishSrc(fishId);
  return raw ? withAssetVersion(raw) : null;
}

export function getFishSpriteMeta(fishId) {
  return ART_ASSETS.fishSpriteMeta?.[fishId] || { facingLeft: false, tailX: 0.24 };
}
