// 包 C1「青溪别院」纯数据配置表
// 预留鱼池等级扩容、庭院装饰解锁、鱼类异变枚举（供后续 C2/C3 无痛扩展）

export const POND_TIERS = [
  {
    level: 0,
    name: '青溪小池',
    capacity: 3,
    upgradePrice: 0,
    desc: '院中一泓活水浅池，可放养 3 尾珍爱鱼获。',
  },
  {
    level: 1,
    name: '荷风石池',
    capacity: 5,
    upgradePrice: 680,
    reserved: true, // 后续 C2/C3 开放扩容
    desc: '引山泉入池、砌青石护岸，可容 5 尾游鱼。',
  },
  {
    level: 2,
    name: '澄心玉池',
    capacity: 8,
    upgradePrice: 1980,
    reserved: true,
    desc: '清波映亭、宽阔深邃，可放养 8 尾山海灵鱼。',
  },
  {
    level: 3,
    name: '山海水府',
    capacity: 12,
    upgradePrice: 5200,
    reserved: true,
    desc: '传说级庭院水府，足以容纳 12 尾巨兽与异变奇珍。',
  },
];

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
    unlockRule: '三种不同鱼类同时入池解锁',
    desc: '青苔古石灯夜半暖辉微吐，映照一池游鱼。',
  },
];

// 预留鱼类异变字段配置（包 C1 默认 'normal'，为包 C2 变异系统预留标准契约）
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
  const idx = Math.max(0, Math.min(POND_TIERS.length - 1, Number(level) || 0));
  return POND_TIERS[idx] || POND_TIERS[0];
}
