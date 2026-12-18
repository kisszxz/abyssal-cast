// 青溪古镇居民、商铺职能、好感度折扣阶梯与对话池

export const AFFINITY_TIERS = [
  { level: 0, title: '初识', minAffinity: 0, discount: 0 },
  { level: 1, title: '熟客', minAffinity: 30, discount: 0.05 },
  { level: 2, title: '挚友', minAffinity: 75, discount: 0.12 },
  { level: 3, title: '忘年交', minAffinity: 140, discount: 0.20 },
];

export function getAffinityTier(affinity) {
  let current = AFFINITY_TIERS[0];
  for (const tier of AFFINITY_TIERS) {
    if (affinity >= tier.minAffinity) current = tier;
  }
  const next = AFFINITY_TIERS.find((t) => t.level === current.level + 1) || null;
  return { current, next };
}

export function getDiscountedPrice(basePrice, affinity) {
  const { current } = getAffinityTier(affinity);
  return Math.max(1, Math.round(basePrice * (1 - current.discount)));
}

import { ART_ASSETS } from './artAssets.js';

export const NPCS = [
  {
    id: 'laolu',
    name: '老鲁',
    shopName: '鲁氏渔具铺',
    role: '钓竿 · 随身背包',
    avatar: '鲁',
    portrait: ART_ASSETS.npcs.laolu,
    accent: '#c88a4b',
    favoriteFishIds: [
      'ink_catfish',
      'golden_dragon_carp',
      'amber_snakehead',
      'ancient_shadow_catfish',
      'blue_marlin_king',
      'frost_white_whale',
      'crimson_mosasaur',
      'xuanwu_beast',
      'crimson_arowana',
      'abyssal_chimaera',
    ],
    greeting: '“鱼线如弦，紧则断，松则脱。挑根称手的竿子再去深渊吧。”',
    chats: [
      '“瞧见大鱼发红光冲刺了么？那会儿千万别硬拽，松开拇指泄一口气，等它力竭再拉！”',
      '“年轻时我在极寒冰渊遥见过一头霜骨白鲸……等你换上北溟霜骨竿，定能把它请出冰海！”',
      '“熔岩海沟的热泉会把轻饵托起来，记得换沉饵或者引龙香往下压。”',
      '“若真有一天你手握太古定海神竿钓上鲲鹏，我老鲁这辈子也算没白打铁！”',
    ],
    giftThanks: {
      loved: '“好家伙！这劲道十足的硬货，正合我老鲁心意！以后铺里钓竿背包给你多让几分利！”',
      normal: '“有心了小友，晚上正好炖锅鲜鱼汤。往后买竿我记着你的情分！”',
    },
  },
  {
    id: 'linniang',
    name: '林娘',
    shopName: '灵饵茶铺',
    role: '鱼饵 · 鲜鱼收购',
    avatar: '林',
    portrait: ART_ASSETS.npcs.linniang,
    accent: '#59b5a6',
    favoriteFishIds: [
      'crimson_koi',
      'mandarin_fish',
      'firefly_bream',
      'moon_eel',
      'jade_manta',
      'silver_ribbonfish',
      'arctic_char',
      'starlight_dace',
      'kunpeng_beast',
      'glass_koi',
      'firefly_silk_loach',
      'leafy_seadragon',
    ],
    greeting: '“香麦饵、海灵鲜虾到太古星辰圣饵都在这儿，鲜鱼也照市价全收哦。”',
    chats: [
      '“出了芦花幽泽再往珊瑚蔚海走，记得多带些海灵鲜虾饵，外海大鱼最认这口鲜味。”',
      '“沉船迷雾湾光线暗，鱼影离钩近了才看得清，用发光灵露饵最容易引来奇珍。”',
      '“好鱼别急着全卖完，家里存储箱里留几尾稀罕货，送给镇上各位掌柜最涨情分啦。”',
      '“和你聊着天倒解乏，等你成了茶铺忘年交，连太古星辰圣饵我都按八折匀你！”',
    ],
    giftThanks: {
      loved: '“呀！这尾鱼色泽真像流霞星辉，我正想养在茶铺水缸里呢！以后买饵算你最优惠！”',
      normal: '“谢谢你的鲜鱼呀，镇上大家都夸你手艺越来越稳了！”',
    },
  },
  {
    id: 'amu',
    name: '阿木',
    shopName: '沧澜船坊',
    role: '船只 · 镇上存储箱',
    avatar: '木',
    portrait: ART_ASSETS.npcs.amu,
    accent: '#7a8fc7',
    favoriteFishIds: [
      'golden_dragon_carp',
      'moon_eel',
      'ancient_shadow_catfish',
      'golden_tuna',
      'kraken_lord',
      'crystal_sturgeon',
      'crimson_coelacanth',
      'kunpeng_beast',
      'xuanwu_beast',
      'aurora_manta',
      'astral_kun_spirit',
    ],
    greeting: '“七片山海已全画在舆图上！造更强的船就能逐一驱散迷雾，一路开进太古归墟！”',
    chats: [
      '“每升一阶船，舆图上就有一片迷雾海域散开阴影！乌篷灵舟去幽泽，破浪楼船闯蔚海！”',
      '“破冰玄舰能劈开极寒冰渊，赤阳火舟能抗住熔岩海沟的高温。”',
      '“家里木冰箱不够放稀世鱼王？来我这儿扩建成水晶馆、万鱼鉴堂，保鲜又气派。”',
      '“只要你攒够铜钱，我就为你铸造【沧溟星槎】，直航山海终章太古归墟！”',
    ],
    giftThanks: {
      loved: '“乖乖，这么罕见的深海奇珍你都钓上来了！船坊以后给你打折绝不含糊！”',
      normal: '“正好干活饿了，多谢带鱼来！造船扩箱随时找我。”',
    },
  },
];

export function getNpcById(id) {
  return NPCS.find((n) => n.id === id) || NPCS[0];
}
