// M1 核心手感调参表（可在游戏中左下角调参面板实时微调）
export const DEFAULT_TUNING = {
  // 抛竿与下沉
  sinkSpeedMps: 4.5,          // 鱼钩自然下沉速度（米/秒）
  jigLiftMeters: 1.2,         // 点按「轻抖/悬停」时上挑的米数
  hoverDriftMps: 0.35,        // 悬停状态下极其缓慢的自然微沉

  // 诱鱼与咬钩
  attractRadiusM: 4.8,        // 鱼影察觉鱼饵并游近的距离（米）
  biteDistanceM: 1.35,        // 鱼游到钩附近触发咬钩的判定半径（米）
  biteWindowSec: 2.8,         // 咬钩后可供提竿的反应窗口（秒）

  // 轻张力搏鱼（轻量 N1）
  tensionCalmRise: 26,        // 鱼平静时按住收线的张力上升速度（/秒）
  tensionSurgeRise: 74,       // 鱼红光冲刺时按住收线的张力飙升速度（/秒）
  tensionCoolFall: 46,        // 松手泄力时张力的回落速度（/秒）
  reelProgressRate: 28,       // 基础收线进度速度（%/秒）
  calmPullbackRate: 6,        // 平静松手时鱼游远的速度（%/秒）
  surgePullbackRate: 13,      // 冲刺松手时鱼游远的速度（%/秒）
  telegraphSec: 0.6,          // 红光冲刺前的黄光前摇预警时长（秒）

  // 出航风险与耐久
  catchDurabilityBase: 6,     // 普通鱼消耗鱼线耐久
  bossDurabilityCost: 15,     // 领主鱼消耗鱼线耐久
  snapDurabilityCost: 20,     // 断线额外损耗的鱼线耐久
};

export const tuning = { ...DEFAULT_TUNING };

export function resetTuning() {
  Object.assign(tuning, DEFAULT_TUNING);
}
