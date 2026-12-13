// 动态天气与时辰配置（每次出航轮转，影响国风氛围与生态概率）

export const WEATHERS = [
  {
    id: 'sunny',
    name: '晴昼',
    icon: '☀️',
    hint: '天朗气清，水色通透',
    rareMul: 1.0,
    bossMul: 1.0,
    secretMul: 1.0,
    biteMul: 1.0,
    tint: null,
  },
  {
    id: 'rain',
    name: '烟雨',
    icon: '🌧️',
    hint: '细雨打波，灵品与奇珍更活跃 (+25%)',
    rareMul: 1.25,
    bossMul: 1.08,
    secretMul: 1.15,
    biteMul: 1.15,
    tint: 'rgba(28, 48, 58, 0.22)',
  },
  {
    id: 'dusk',
    name: '暮霞',
    icon: '🌅',
    hint: '晚霞映水，领主与古兽现身率 (+25%)',
    rareMul: 1.12,
    bossMul: 1.25,
    secretMul: 1.15,
    biteMul: 1.05,
    tint: 'rgba(130, 58, 36, 0.18)',
  },
  {
    id: 'night',
    name: '星夜',
    icon: '🌌',
    hint: '星河入水，【秘珍】现身概率大增 (+40%)',
    rareMul: 1.2,
    bossMul: 1.12,
    secretMul: 1.4,
    biteMul: 1.0,
    tint: 'rgba(10, 16, 36, 0.34)',
  },
];

export function pickRandomWeather(prevId = null) {
  const pool = prevId ? WEATHERS.filter((w) => w.id !== prevId) : WEATHERS;
  // Slightly favor sunny/rain/dusk/night balanced rotation
  return pool[Math.floor(Math.random() * pool.length)] || WEATHERS[0];
}
