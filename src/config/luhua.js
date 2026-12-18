// V5「芦花幽泽 · 一苇渡秋」集中配置中心
// 所有玩法概率、计时、容差与秋日四天气调色均在此集中管理，便于试玩调优与独立开关。

export const LUHUA_BANDS = Object.freeze([
  { id: 'shallow', name: '芦影浅滩', minM: 0, maxM: 12 },
  { id: 'mid', name: '琥珀幽潭', minM: 12, maxM: 24 },
  { id: 'deep', name: '玄泽深处', minM: 24, maxM: 36 },
]);

/** 按展示分层查询当前深度所属水层（边界归更深层，36m 属最深层） */
export function getLuhuaBandByDepth(depthM) {
  const d = Math.max(0, Number(depthM) || 0);
  if (d >= 24) return LUHUA_BANDS[2];
  if (d >= 12) return LUHUA_BANDS[1];
  return LUHUA_BANDS[0];
}

// 芦花幽泽独立秋日四天气/昼夜调色（仅作用于 luhua，不影响青溪及其他水域）
export const LUHUA_WEATHER_GRADES = Object.freeze({
  sunny: {
    label: '秋昼暖金',
    skyTint: 'rgba(242, 196, 118, 0.14)',
    waterTint: 'rgba(218, 174, 96, 0.08)',
    causticColor: 'rgba(255, 224, 152, 0.14)',
    surfaceRibbon: 'rgba(252, 236, 196, 0.72)',
    fishVisibilityLift: 0,
  },
  rain: {
    label: '秋雨素淡',
    skyTint: 'rgba(56, 78, 84, 0.34)',
    waterTint: 'rgba(32, 52, 58, 0.24)',
    causticColor: 'rgba(186, 212, 210, 0.06)',
    surfaceRibbon: 'rgba(212, 228, 226, 0.52)',
    fishVisibilityLift: 0.04,
  },
  dusk: {
    label: '秋霞古铜',
    skyTint: 'rgba(176, 86, 40, 0.30)',
    waterTint: 'rgba(136, 66, 36, 0.18)',
    causticColor: 'rgba(244, 168, 96, 0.11)',
    surfaceRibbon: 'rgba(248, 198, 146, 0.66)',
    fishVisibilityLift: 0.03,
  },
  night: {
    label: '星夜冷蓝',
    skyTint: 'rgba(14, 34, 76, 0.56)',
    waterTint: 'rgba(10, 26, 58, 0.34)',
    causticColor: 'rgba(164, 212, 250, 0.075)',
    surfaceRibbon: 'rgba(186, 216, 246, 0.60)',
    // 夜间适度提亮暗色鱼体背光轮廓，确保百年玄鲶等深色鱼与冷蓝水底清晰可辨
    fishVisibilityLift: 0.16,
  },
});

// 专属玩法「萤火聚灵」集中参数（支持独立开关 enabled）
export const LUHUA_FIREFLY_CONFIG = {
  enabled: true, // 加成可独立关闭
  candidateTtlSec: 45, // 候选点有效 45 秒
  chargeSec: 3.0, // 船停在流萤中心附近连续静止 3 秒激活
  zoneHalfWidthRatio: 0.06, // 允许停在中心左右各 6% 画宽内（约 ±43.2px，对船体位置友好）
  activeDurationSec: 30, // 激活后持续 30 秒或 1 次有效命中抛竿
  activeHitRadiusPx: 96, // 有效抛竿落点判定半径（不与普通鱼窝重叠）
  minDistFromHotspotPx: 260, // 与普通灵泉鱼窝保持距离，严禁重叠叠乘
  stillSpeedThresholdPx: 16, // 船速低于此值视为静止，忽略手指细小抖动
  // 权重加成（仅应用于激活后新生成的合法鱼，物种和异变各自抽取前归一化，绝不改写已有鱼或结算重抽）
  uncommonWeightMul: 1.5, // 灵品权重 ×1.5
  secretSpeciesId: 'firefly_silk_loach',
  secretSpeciesMul: 1.25, // 碧落萤纱鳅权重 ×1.25
  moonVariantMul: 2.0, // 月华异变权重 ×2
  prompts: {
    firstHint: '移舟至流萤下，停舟三息',
    activeSpot: '萤火聚灵 · 此处落钩',
    activeSpawnHint: '萤光已聚，留意新来的鱼',
  },
};

// 隐藏奇遇「老树下的传说」集中配置
export const LUHUA_LEGEND_CONFIG = {
  enabled: true,
  bossSpeciesId: 'ancient_shadow_catfish',
  triggerWeathers: ['dusk', 'night'], // 暮霞或星夜
  minHookDepthM: 24, // 鱼钩进入深层（玄泽深处 24–36m）时触发
  durationSec: 5.8,
  caveAnchorNorm: { u: 0.09, v: 0.89 }, // 左下暗洞口泥沙扬起基准坐标
  caption: '老树根下暗流回涌，似有长须巨物潜行。',
  linniangClue: '“暮色一落，老树根下的水就往回流。若看见芦花逆水走，先别急着收竿。”',
  linniangAfterCatch:
    '“真叫你从老树根下请出那尾百年玄鲶了！幽泽里百年的老话，这回算是眼见为实喽。”',
};
