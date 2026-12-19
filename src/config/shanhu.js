// V6 第三章「珊瑚蔚海」集中配置与洋流漂移模块（严格复用 current.mjs 数学公式）

// dt seconds, width in logical pixels. direction +1 right or -1 left.
export function drift(depth, dt, width, direction = 1) {
  const p = Math.max(0, Math.min(1, (depth - 15) / 3, (32 - depth) / 3));
  return 0.042 * width * Math.sign(direction) * p * p * (3 - 2 * p) * Math.min(0.05, Math.max(dt, 0));
}

export const SHANHU_BANDS = Object.freeze([
  { id: 'shallow', name: '琉光层', minM: 0, maxM: 15 },
  { id: 'mid', name: '珊瑚层', minM: 15, maxM: 32 },
  { id: 'deep', name: '沧蓝层', minM: 32, maxM: 50 },
]);

export const SHANHU_CURRENT_CONFIG = Object.freeze({
  minDepthM: 15,
  maxDepthM: 32,
  // 累积偏移严格限制在 ±10% 可玩视口宽度内（720px -> ±72px）
  maxAccumRatio: 0.1,
  // 按项目实际沉速 (~5.4 m/s) 校准至约 8.0–8.6% 屏宽（对齐 6–9% 目标区间，上线前可微调）
  rateScale: 0.78,
  // 固定子步 1/60s 防止卡顿跳变
  substepSec: 1 / 60,
  edgeMarginPx: 22,
  firstHint: '看浮光往哪儿走，朝来处移半个船身再下钩。',
});

// 剑鱼领主跃水演出与叶影海龙伪装参数
export const SHANHU_SPECIAL_CONFIG = Object.freeze({
  marlinBreachProgress: 0.42, // 搏鱼进度跨过 42% 触发一次短跃水演出（不断线、不改张力与窗口）
  marlinBreachDurationSec: 1.15,
  marlinBreachPeakPx: 92,
  seadragonFanXRange: [1080, 1460], // 叶影海龙优先在右侧海扇附近缓游
});
