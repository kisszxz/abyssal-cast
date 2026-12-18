// 青溪别院 2.0 唯一数据源配置表（复用既有 POND_TIERS 与装饰、异变契约）
// 5 级庭院成长：Lv.0 青溪小池(3) -> Lv.1 听雨荷塘(6, 点灯免费扩) -> Lv.2 映月别院(10) -> Lv.3 云隐山庄(15) -> Lv.4 蓬莱仙境(20)
// 鱼种门槛校准：青溪古渡(7种) + 芦花幽泽(7种) 共 14 种已开放鱼类，5 / 8 / 12 均不依赖未开放水域。

export const POND_TIERS = [
  {
    level: 0,
    name: '青溪小池',
    capacity: 3,
    useExistingScene: true,
    species: 0,
    cost: 0,
    upgradePrice: 0,
    background: './assets/pond/qingxi-pond.webp',
    lantern: [0.438, 0.122],
    fishBounds: [0.16, 0.32, 0.84, 0.81],
    desc: '院中一泓活水浅池，可放养 3 尾珍爱鱼获。',
  },
  {
    level: 1,
    name: '听雨荷塘',
    capacity: 6,
    requiresLampUnlocked: true,
    species: 0,
    cost: 0,
    upgradePrice: 0,
    background: './assets/pond/pond-lv1.webp',
    lantern: [0.44, 0.119],
    ripple: [0.193, 0.358],
    fishBounds: [0.05, 0.29, 0.95, 0.88],
    // 左上角避让修竹引水竹筒与落水石区 (x < 24% 且 y < 39%)
    avoidZones: [{ xMin: 0, xMax: 0.24, yMin: 0, yMax: 0.39 }],
    desc: '古灯初明、活水入院，修竹引泉入池，可容 6 尾游鱼。',
  },
  {
    level: 2,
    name: '映月别院',
    capacity: 10,
    species: 5,
    cost: 300,
    upgradePrice: 300,
    background: './assets/pond/pond-lv2.webp',
    lantern: [0.382, 0.134],
    moon: [0.801, 0.143],
    fixedNightScene: true, // 固定月景：保留天气粒子与环境音，关闭重复日月与强增暗
    fishBounds: [0.05, 0.29, 0.95, 0.88],
    desc: '月满洞门、花影浮水，石桥清波可养 10 尾游鱼。',
  },
  {
    level: 3,
    name: '云隐山庄',
    capacity: 15,
    species: 8,
    cost: 900,
    upgradePrice: 900,
    background: './assets/pond/pond-lv3.webp',
    lantern: [0.387, 0.172],
    mist: [0.79, 0.2],
    fishBounds: [0.05, 0.29, 0.95, 0.88],
    desc: '飞瀑云崖、双鹤栖洲，重檐水榭可容 15 尾山海灵鱼。',
  },
  {
    level: 4,
    name: '蓬莱仙境',
    capacity: 20,
    species: 12,
    cost: 2000,
    upgradePrice: 2000,
    background: './assets/pond/pond-lv4.webp',
    ripple: [0.894, 0.226],
    hasBuiltInSun: true, // 画中已有日轮，关闭重复太阳叠加
    fishBounds: [0.05, 0.29, 0.95, 0.88],
    // 荷花层略微左移避开右上山泉落水点 (0.894, 0.226)
    layerPosOverrides: {
      pond_lotus: [0.74, 0.39, 0.22],
    },
    desc: '金阁浮岛、仙瀑入池，大境水府足以容纳 20 尾异变奇珍。',
  },
];

export const MAX_POND_LEVEL = POND_TIERS.length - 1;

export const POND_DECORATIONS = [
  {
    id: 'river_grass',
    name: '池底青草',
    layerKey: 'river_grass',
    unlockedByDefault: true,
    unlockRule: '庭院初始自带',
    desc: '柔绿水草随活水轻摆，衬托游鱼身姿。',
  },
  {
    id: 'pond_lotus',
    name: '初绽荷花',
    layerKey: 'pond_lotus',
    unlockedByDefault: false,
    unlockRule: '首次成功将鱼移入鱼池解锁',
    desc: '粉瓣碧叶随波轻浮，为青溪别院添一抹生机。',
  },
  {
    id: 'pond_lamp',
    name: '苔石古灯',
    layerKey: 'pond_lamp',
    unlockedByDefault: false,
    unlockRule: '三种不同鱼类同时入池解锁（同时免费扩至 6 尾）',
    desc: '青苔古石灯夜半暖辉微吐，映照一池游鱼。',
  },
];

export const FISH_VARIANTS = {
  normal: { id: 'normal', label: '凡色', badge: '', filter: null },
  ink: { id: 'ink', label: '墨染', badge: '墨染', filter: 'grayscale(0.92) contrast(1.28) brightness(0.86)' },
  gold: { id: 'gold', label: '金鳞', badge: '金鳞', filter: 'sepia(0.55) saturate(1.9) brightness(1.08)' },
  moon: { id: 'moon', label: '月华', badge: '月华', filter: 'hue-rotate(185deg) saturate(0.75) brightness(1.16)' },
  dragon: { id: 'dragon', label: '龙纹', badge: '龙纹', filter: 'saturate(1.55) contrast(1.14)' },
};

export const VALID_VARIANT_IDS = Object.keys(FISH_VARIANTS);

export function normalizeFishVariant(variant) {
  return VALID_VARIANT_IDS.includes(variant) ? variant : 'normal';
}

export function getPondTier(level = 0) {
  const idx = Math.max(0, Math.min(POND_TIERS.length - 1, Math.floor(Number(level) || 0)));
  return POND_TIERS[idx] || POND_TIERS[0];
}

export function getNextPondTier(level = 0) {
  const nextIdx = Math.max(0, Math.floor(Number(level) || 0)) + 1;
  return POND_TIERS[nextIdx] || null;
}
