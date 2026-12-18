// 手绘国风线性 SVG 图标库（全面取代 Emoji，保持墨青/宣纸白/古铜金/翡翠视觉统一）

const SVG_BASE = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';

export const ICONS = {
  // 铜铃（音效开 / 静）
  bellOn: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M12 3v2"/><path d="M7.5 10a4.5 4.5 0 0 1 9 0c0 4 1.5 5.5 2.5 6.5H5c1-1 2.5-2.5 2.5-6.5Z"/><path d="M10 19a2 2 0 0 0 4 0"/><path d="M18.8 6.8a6 6 0 0 1 1.4 3.2"/><path d="M5.2 6.8a6 6 0 0 0-1.4 3.2"/></svg>`,
  bellOff: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M12 3v2"/><path d="M7.5 10a4.5 4.5 0 0 1 9 0c0 4 1.5 5.5 2.5 6.5H5c1-1 2.5-2.5 2.5-6.5Z"/><path d="M10 19a2 2 0 0 0 4 0"/><path d="M4 4l16 16" stroke="#B63D31"/></svg>`,

  // 线装典籍小册子（存档）
  scrollBook: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M6 4h11a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z"/><path d="M8.5 4v16"/><path d="M5 8h3.5M5 12h3.5M5 16h3.5"/><path d="M12 8.5h4.2M12 12h4.2"/></svg>`,

  // 调参鲁班尺/齿轮
  tune: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2"/></svg>`,

  // 天气：晴昼 / 烟雨 / 暮霞 / 星夜
  weather_sunny: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><circle cx="12" cy="12" r="4"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/></svg>`,
  weather_rain: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M6.5 13.5h10.8a3.2 3.2 0 0 0 .4-6.35A4.8 4.8 0 0 0 8.3 6.2 3.6 3.6 0 0 0 6.5 13.5Z"/><path d="M8.5 16.5l-1 3M12.5 16.5l-1 3M16.5 16.5l-1 3"/></svg>`,
  weather_dusk: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M3 16h18"/><path d="M6 19.5h12"/><path d="M7.5 16a4.5 4.5 0 0 1 9 0"/><path d="M12 6.5V9M6 9.5l1.6 1.6M18 9.5l-1.6 1.6"/></svg>`,
  weather_night: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M16.5 15.8A6.5 6.5 0 0 1 8.2 7.5a6.5 6.5 0 1 0 8.3 8.3Z"/><path d="M16.5 5v3M15 6.5h3"/><circle cx="19.2" cy="10.5" r="0.8" fill="currentColor" stroke="none"/></svg>`,

  // 灯笼（古镇）
  lantern: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M12 2.5v2.5M9.5 5h5"/><ellipse cx="12" cy="11.5" rx="5.5" ry="6.2"/><path d="M12 5.3v12.4M9.5 18h5M12 18v3.5"/></svg>`,

  // 铜钱
  coin: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><circle cx="12" cy="12" r="8"/><rect x="9.5" y="9.5" width="5" height="5"/></svg>`,

  // 对话茶盏 / 闲聊
  teaChat: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M5 11h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5v-4Z"/><path d="M16 12h2a2 2 0 0 1 0 4h-2"/><path d="M8.5 7.5c0-1.2 1-1.5 1-2.5M12.5 7.5c0-1.2 1-1.5 1-2.5"/></svg>`,

  // 赠鱼
  fishGift: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M4 12c2.5-4 7-5.5 11.5-3.5L20 6v12l-4.5-2.5C11 17.5 6.5 16 4 12Z"/><circle cx="8.5" cy="11.2" r="0.9" fill="currentColor" stroke="none"/></svg>`,

  // 竹篓/背箱
  basket: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M7 9l2-4h6l2 4"/><path d="M5 9h14l-1.5 10.5a1.5 1.5 0 0 1-1.5 1.3H8a1.5 1.5 0 0 1-1.5-1.3L5 9Z"/><path d="M9.5 13v4M14.5 13v4"/></svg>`,

  // 木箱
  chest: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><rect x="3.5" y="6.5" width="17" height="12" rx="2"/><path d="M3.5 11.5h17"/><path d="M10.5 11.5v2.8h3v-2.8"/></svg>`,

  // 卷轴/图鉴/试炼
  scroll: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7"/><path d="M7 5a2 2 0 1 0 0 14 2 2 0 0 0 0-14Z"/><path d="M11 9.5h5M11 13h4"/></svg>`,

  // 悬赏榜
  board: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M4 6h16v10H4z"/><path d="M7 16v4M17 16v4M8 10h8M8 13h5"/></svg>`,

  // 舆图/舟帆
  sail: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M11 4v12"/><path d="M11 5l7 8.5H11"/><path d="M4 17.5h16l-2 2.5H6l-2-2.5Z"/></svg>`,

  // 渔心印/段位
  sealRank: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 8.5h6M12 8.5v7M9 15.5h6"/></svg>`,

  // 刷新
  refresh: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M19 8a7 7 0 0 0-12-2L5 8"/><path d="M5 4v4h4"/><path d="M5 16a7 7 0 0 0 12 2l2-2"/><path d="M19 20v-4h-4"/></svg>`,

  // 导出 / 导入
  exportDoc: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/></svg>`,
  importDoc: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M12 4v11M8 11l4 4 4-4"/><path d="M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/></svg>`,

  // 返回古镇全景
  backTown: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M15 6l-6 6 6 6"/></svg>`,

  // 勾选
  check: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,

  // 灵饵通用图标
  bait: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M15 4v8.5a3.5 3.5 0 1 1-7 0v-1"/><circle cx="15" cy="4" r="1.2"/><path d="M8 11.5l-1.5 1.5"/></svg>`,

  // 好感心印
  heart: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M12 19.5s-6.5-4.3-6.5-9A3.8 3.8 0 0 1 12 7.8a3.8 3.8 0 0 1 6.5 2.7c0 4.7-6.5 9-6.5 9Z"/></svg>`,

  // 山海峰峦
  mountain: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M3 18l6-10 4 6 3-4 5 8H3Z"/></svg>`,

  // 云锁
  cloudLock: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M6.5 16h11a3.5 3.5 0 0 0 .5-6.95A5 5 0 0 0 8.5 8 3.8 3.8 0 0 0 6.5 16Z"/></svg>`,

  // 静观眼眸
  eye: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M2.5 12s3.8-6 9.5-6 9.5 6 9.5 6-3.8 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>`,

  // 荷花/池景
  lotus: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M12 5c2.2 3.2 2.8 6.5 0 10-2.8-3.5-2.2-6.8 0-10Z"/><path d="M12 15c-3.8-.5-6.5-2.8-7.2-6.2 3.2.5 5.4 2.2 7.2 6.2Z"/><path d="M12 15c3.8-.5 6.5-2.8 7.2-6.2-3.2.5-5.4 2.2-7.2 6.2Z"/><path d="M4.5 18.2c2.5.8 5 1.2 7.5 1.2s5-.4 7.5-1.2"/></svg>`,

  // 笔墨改名
  pen: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M15.5 5.5l3 3L8 19H5v-3L15.5 5.5Z"/><path d="M13 8l3 3"/></svg>`,

  // 收入别院
  pondIn: `<svg class="gf-ico" viewBox="0 0 24 24" ${SVG_BASE}><path d="M12 4v10M8.5 10.5L12 14l3.5-3.5"/><path d="M4 16.5c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 4 0"/><path d="M5 19.5c2 1 4 1 6 0s4-1 6 0 3 1 3 0"/></svg>`,

  // ==================== 青溪古镇「烟火人间」32×32 单色器物与典籍线绘（源自 views.js） ====================
  kitCodex: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 7Q9 3 16 8Q23 3 31 7V27Q23 23 16 28Q9 23 1 27ZM16 8V28M5 12L12 13M5 17L12 18M20 13L27 12M20 18L27 17"/></svg>`,
  kitMap: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7L11 3L21 7L30 3V25L21 29L11 25L2 29ZM11 3V25M21 7V29M4 20L10 12L15 18L19 13L26 21"/></svg>`,
  kitArchive: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 5H25Q30 5 27 10H8M8 6V24M25 10V28H5Q1 26 5 23H21Q24 24 21 28M13 14H21M13 18H18"/></svg>`,
  kitCoin: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 2A14 14 0 1 0 16 30A14 14 0 1 0 16 2M11 11H21V21H11Z"/></svg>`,
  kitBoat: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 20Q16 23 31 18L26 25H6ZM7 20Q7 8 13 8H21Q27 9 26 19M13 8Q18 9 17 20M2 29Q7 27 12 29T22 29T30 29"/></svg>`,
  kitWheat: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 30L25 3M12 21Q4 20 6 11Q13 14 12 21ZM12 22Q20 17 24 22Q17 29 12 22ZM17 14Q10 12 14 5Q20 8 17 14ZM18 15Q24 8 29 14Q25 19 18 15ZM21 9Q20 3 27 1Q29 7 21 9Z"/></svg>`,
  kitWorm: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 26C-1 10 16 31 19 19S3 23 6 10S26 1 28 7M5 28C1 15 19 34 22 20S6 21 9 11S25 6 26 9L28 7"/></svg>`,
  kitDew: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 2C14 9 5 14 6 21C8 34 26 32 26 20Q26 15 16 2ZM11 19Q10 24 15 25"/></svg>`,
  kitRod: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 30Q9 6 29 3Q11 10 6 30ZM29 3V20Q29 26 25 23L24 20M7 17L10 18"/></svg>`,
  kitBasket: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 8Q16 -3 24 8M5 8H27L24 12Q33 22 26 28H6Q-1 22 8 12ZM8 12H24M5 18H27M5 23H27M10 12V27M16 12V27M22 12V27"/></svg>`,
  kitLine: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M26 12A11 11 0 1 1 14 3A8 8 0 1 1 7 14A5 5 0 1 1 13 17L26 21V28Q23 32 21 26"/></svg>`,
  kitOar: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 29L5 20L12 15L14 16L27 2L30 5L16 18L17 20L11 27Z"/></svg>`,
  kitLamp: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5H21M16 1V5M10 8Q0 16 10 23H22Q31 16 22 8ZM16 8V23M11 26H21M16 26V31"/></svg>`,
  kitBox: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="24" height="18" rx="3"/><path d="M4 15H28M13 15V20H19V15"/></svg>`,
  kitFishSell: `<svg class="gf-ico kit-ico" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16Q11 8 22 12L29 8V24L22 20Q11 24 4 16Z"/><circle cx="11" cy="15" r="1.4" fill="currentColor" stroke="none"/></svg>`,
};

export function weatherIcon(weatherId) {
  return ICONS[`weather_${weatherId}`] || ICONS.weather_sunny;
}

// 定制国风鱼饵小插画（取代彩色小圆点）
export function baitGlyphSvg(baitId, color = '#C9A45C') {
  switch (baitId) {
    case 'wheat_bait':
      return `<svg class="bait-svg" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="11" r="5.2" fill="${color}" stroke="#F3E9D2" stroke-width="1.2"/><path d="M7.5 8.5c1.5-2 3.5-2 5 0" stroke="#102B32" stroke-width="1.1" stroke-linecap="round"/><circle cx="8.8" cy="11.5" r="0.9" fill="#FFF7E2"/></svg>`;
    case 'worm_bait':
      return `<svg class="bait-svg" viewBox="0 0 20 20" fill="none"><path d="M5 14c1.5-4.5 3.5-7 5.5-5s2.5 4.5 4.5 1" stroke="${color}" stroke-width="3.2" stroke-linecap="round"/><path d="M5 14c1.5-4.5 3.5-7 5.5-5s2.5 4.5 4.5 1" stroke="#F3E9D2" stroke-width="0.9" stroke-linecap="round" stroke-dasharray="2 2"/></svg>`;
    case 'shrimp_bait':
      return `<svg class="bait-svg" viewBox="0 0 20 20" fill="none"><path d="M14 6.5c-4-1.5-7.5 1-8 5 .5 2.5 3 3.5 5.5 2.5 1.5-.6 2.5-2 2.5-3.5" stroke="${color}" stroke-width="2.8" stroke-linecap="round"/><path d="M14 6.5l2.5-1.5M14 7.8l2.5.4" stroke="#F3E9D2" stroke-width="1" stroke-linecap="round"/></svg>`;
    case 'spirit_bait':
      return `<svg class="bait-svg" viewBox="0 0 20 20" fill="none"><path d="M10 3.5C13 8 15 10.2 15 12.6a5 5 0 0 1-10 0C5 10.2 7 8 10 3.5Z" fill="${color}" fill-opacity="0.88" stroke="#F3E9D2" stroke-width="1.1"/><circle cx="8.8" cy="12" r="1.4" fill="#FFFDF6"/></svg>`;
    case 'dragon_incense':
      return `<svg class="bait-svg" viewBox="0 0 20 20" fill="none"><rect x="6" y="7" width="8" height="9" rx="2" fill="${color}" stroke="#F3E9D2" stroke-width="1.1"/><path d="M10 7V3.5M8 5.2c1-1 3-1 4 0" stroke="#F3E9D2" stroke-width="1.1" stroke-linecap="round"/><path d="M8.5 11.5h3" stroke="#102B32" stroke-width="1.2"/></svg>`;
    default:
      return `<svg class="bait-svg" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="5.5" fill="${color}" fill-opacity="0.88" stroke="#F3E9D2" stroke-width="1.2"/><path d="M10 4.5l1.3 3.2 3.2 1.3-3.2 1.3L10 13.5l-1.3-3.2L5.5 9l3.2-1.3L10 4.5Z" fill="#FFF8E2"/></svg>`;
  }
}
