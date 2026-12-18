// 动态天气与时辰配置（每次出航轮转，影响国风氛围、动态环境音与生态概率）
// 不再使用 Emoji，图标统一由 src/ui/icons.js 线性国风 SVG 渲染

export const WEATHERS = [
  {
    id: 'sunny',
    name: '晴昼',
    iconKey: 'weather_sunny',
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
    iconKey: 'weather_rain',
    hint: '细雨打波，灵品与奇珍更活跃 (+25%)',
    rareMul: 1.25,
    bossMul: 1.08,
    secretMul: 1.15,
    biteMul: 1.15,
    tint: 'rgba(16, 43, 50, 0.20)',
  },
  {
    id: 'dusk',
    name: '暮霞',
    iconKey: 'weather_dusk',
    hint: '晚霞映水，领主与古兽现身率 (+25%)',
    rareMul: 1.12,
    bossMul: 1.25,
    secretMul: 1.15,
    biteMul: 1.05,
    tint: 'rgba(128, 56, 36, 0.17)',
  },
  {
    id: 'night',
    name: '星夜',
    iconKey: 'weather_night',
    hint: '星河入水，秘珍现身概率大增 (+40%)',
    rareMul: 1.2,
    bossMul: 1.12,
    secretMul: 1.4,
    biteMul: 1.0,
    tint: 'rgba(10, 20, 38, 0.30)',
  },
];

export function pickRandomWeather(prevId = null) {
  const pool = prevId ? WEATHERS.filter((w) => w.id !== prevId) : WEATHERS;
  return pool[Math.floor(Math.random() * pool.length)] || WEATHERS[0];
}
