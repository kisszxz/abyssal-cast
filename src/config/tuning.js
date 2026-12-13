// 核心手感调参表（可在 ?debug=1 调试面板中实时微调）
export const DEFAULT_TUNING = {
  // 抛竿、移船与下沉微操
  sinkSpeedMps: 4.5,          // 鱼钩自然下沉速度（米/秒）
  jigLiftMeters: 1.2,         // 点按「轻抖/悬停」时上挑的米数
  hoverDriftMps: 0.35,        // 悬停状态下极其缓慢的自然微沉
  boatBaseSpeedPx: 250,       // 小舟基础左右滑行速度（像素/秒）
  hookSteerSpeedPx: 270,      // 下沉时微操摆动鱼钩速度（像素/秒）
  hookSteerMaxOffsetPx: 210,  // 下沉时相对落点最大左右偏摆（像素）

  // 诱鱼与咬钩
  attractRadiusM: 4.6,        // 鱼影察觉鱼饵并游近的距离（米）
  biteDistanceM: 1.3,         // 鱼游到钩附近触发咬钩的判定半径（米）
  biteWindowSec: 2.6,         // 凡品默认提竿反应窗口（秒，高阶鱼更短）
  perfectBiteSec: 0.62,       // 完美「神速刺鱼」判定窗口（秒）
  perfectBiteBonus: 12,       // 神速刺鱼基础额外进度（%，高阶鱼递减）

  // 轻张力搏鱼（轻量 N1 + 力竭反击 + 隐藏挣脱时长）
  tensionCalmRise: 27,        // 鱼平静时按住收线的张力上升速度（/秒）
  tensionSurgeRise: 76,       // 鱼红光冲刺时按住收线的张力飙升速度（/秒）
  tensionCoolFall: 45,        // 松手泄力时张力的回落速度（/秒）
  reelProgressRate: 26,       // 基础收线进度速度（%/秒）
  exhaustedSec: 1.15,         // 红光冲刺结束后「力竭喘息」反击时长（秒）
  exhaustedReelMul: 1.75,     // 力竭期收线倍率
  calmPullbackRate: 6.5,      // 平静松手时鱼游远的速度（%/秒）
  surgePullbackRate: 14,      // 冲刺松手时鱼游远的速度（%/秒）
  telegraphSec: 0.58,         // 红光冲刺前的黄光前摇预警时长（秒）

  // 出航风险与耐久
  catchDurabilityBase: 6,     // 普通鱼消耗鱼线耐久
  bossDurabilityCost: 15,     // 领主鱼消耗鱼线耐久
  snapDurabilityCost: 20,     // 断线额外损耗的鱼线耐久
};

export const tuning = { ...DEFAULT_TUNING };

export function resetTuning() {
  Object.assign(tuning, DEFAULT_TUNING);
}
