// 青溪悬赏委托、山海试炼里程碑与渔夫段位被动成长配置
// 核心平衡原则：少发通胀死金币，主发【限量高阶鱼饵 + 居民好感 + 温和上限的渔心印段位被动】

import { getWaterById } from './waters.js';
import { getFishByWater } from './fish.js';

export const ANGLER_RANKS = [
  { level: 0, title: '初钓学徒', minXp: 0, tensionBonus: 0, rareBonus: 0, secretBonus: 0, commonTrim: 0, durabilityBonus: 0 },
  { level: 1, title: '溪湾钓手', minXp: 25, tensionBonus: 0.03, rareBonus: 0.06, secretBonus: 0.2, commonTrim: 0.08, durabilityBonus: 8 },
  { level: 2, title: '泽畔良工', minXp: 65, tensionBonus: 0.06, rareBonus: 0.12, secretBonus: 0.45, commonTrim: 0.15, durabilityBonus: 16 },
  { level: 3, title: '沧澜老手', minXp: 130, tensionBonus: 0.09, rareBonus: 0.18, secretBonus: 0.75, commonTrim: 0.22, durabilityBonus: 24 },
  { level: 4, title: '逐浪宗师', minXp: 230, tensionBonus: 0.12, rareBonus: 0.25, secretBonus: 1.1, commonTrim: 0.3, durabilityBonus: 32 },
  { level: 5, title: '山海钓圣', minXp: 380, tensionBonus: 0.15, rareBonus: 0.32, secretBonus: 1.5, commonTrim: 0.38, durabilityBonus: 40 },
];

export function getAnglerRankInfo(xp = 0) {
  let current = ANGLER_RANKS[0];
  for (const r of ANGLER_RANKS) {
    if (xp >= r.minXp) current = r;
  }
  const next = ANGLER_RANKS.find((r) => r.level === current.level + 1) || null;
  return { xp, current, next };
}

export function getTodayDateStr() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Per-water controlled reward anchors (~10-18% of next boat tier, never inflationary)
const WATER_REWARD_SCALE = {
  qingxi: { gold: 32, baitId: 'worm_bait', baitQty: 2, rareBaitId: 'spirit_bait', rareBaitQty: 1 },
  luhua: { gold: 78, baitId: 'shrimp_bait', baitQty: 2, rareBaitId: 'spirit_bait', rareBaitQty: 2 },
  shanhu: { gold: 165, baitId: 'shrimp_bait', baitQty: 3, rareBaitId: 'dragon_incense', rareBaitQty: 1 },
  chenchuan: { gold: 320, baitId: 'spirit_bait', baitQty: 3, rareBaitId: 'dragon_incense', rareBaitQty: 2 },
  bingyuan: { gold: 560, baitId: 'dragon_incense', baitQty: 2, rareBaitId: 'mythic_elixir', rareBaitQty: 1 },
  rongyan: { gold: 920, baitId: 'dragon_incense', baitQty: 2, rareBaitId: 'mythic_elixir', rareBaitQty: 1 },
  guixu: { gold: 1450, baitId: 'mythic_elixir', baitQty: 2, rareBaitId: 'mythic_elixir', rareBaitQty: 2 },
};

function pickOne(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Generates 3 balanced rotating commissions (1 per town NPC) anchored to player's highest unlocked waters.
 */
export function generateDailyCommissions(unlockedWaterIds) {
  const poolIds = unlockedWaterIds.length > 0 ? unlockedWaterIds : ['qingxi'];
  // Focus on top 2 unlocked waters so commissions feel fresh & rewarding without out-of-reach targets
  const topIds = poolIds.slice(-2);
  const highestWaterId = poolIds[poolIds.length - 1];
  const scale = WATER_REWARD_SCALE[highestWaterId] || WATER_REWARD_SCALE.qingxi;

  const targetWater1 = getWaterById(pickOne(topIds));
  const fish1 = getFishByWater(targetWater1.id);
  const deepLayer = targetWater1.layers[targetWater1.layers.length - 1] || { minM: 12 };

  // 1. 老鲁（渔具铺）：重量/深水试竿委托
  const midFish = fish1.filter((f) => f.rarity === 'uncommon' || f.rarity === 'rare');
  const weightGoal = Math.max(
    1.5,
    Number((((midFish[0]?.minWeight || 2) + (midFish[0]?.maxWeight || 5)) * 0.45).toFixed(1))
  );
  const qLaolu =
    Math.random() < 0.5
      ? {
          id: `dq_laolu_${Date.now()}_1`,
          npcId: 'laolu',
          title: '老鲁试竿委托',
          desc: `在【${targetWater1.name}】钓起 1 尾重达 ${weightGoal} 斤以上的鱼`,
          type: 'catch_weight',
          waterId: targetWater1.id,
          minWeight: weightGoal,
          target: 1,
          progress: 0,
          claimed: false,
          reward: {
            gold: Math.round(scale.gold * 0.9),
            baitId: scale.baitId,
            baitQty: scale.baitQty,
            affinityNpc: 'laolu',
            affinity: 12,
            xp: 10,
          },
        }
      : {
          id: `dq_laolu_${Date.now()}_2`,
          npcId: 'laolu',
          title: '深渊探钩委托',
          desc: `在【${targetWater1.name}】${deepLayer.minM}m 以下深层钓获 2 尾鱼`,
          type: 'catch_deep',
          waterId: targetWater1.id,
          minDepth: deepLayer.minM,
          target: 2,
          progress: 0,
          claimed: false,
          reward: {
            gold: Math.round(scale.gold * 1.05),
            baitId: scale.baitId,
            baitQty: scale.baitQty,
            affinityNpc: 'laolu',
            affinity: 14,
            xp: 12,
          },
        };

  // 2. 林娘（灵饵茶铺）：鲜鱼交付委托（盘活背包与存储箱！）
  const targetWater2 = getWaterById(pickOne(topIds));
  const deliverablePool = getFishByWater(targetWater2.id).filter(
    (f) => f.rarity === 'common' || f.rarity === 'uncommon' || f.rarity === 'rare'
  );
  const wantedFish = pickOne(deliverablePool);
  const qLinniang = {
    id: `dq_lin_${Date.now()}_3`,
    npcId: 'linniang',
    title: '茶铺鲜鱼急单',
    desc: `从背包或存储箱上交 1 尾【${wantedFish.name}】（出没：${targetWater2.name}）`,
    type: 'deliver_fish',
    fishId: wantedFish.id,
    waterId: targetWater2.id,
    target: 1,
    progress: 0,
    claimed: false,
    reward: {
      gold: Math.round(wantedFish.basePrice * 1.45 + scale.gold * 0.45),
      baitId: scale.rareBaitId,
      baitQty: scale.rareBaitQty,
      affinityNpc: 'linniang',
      affinity: 16,
      xp: 14,
    },
  };

  // 3. 阿木（沧澜船坊）：海域生态采风委托
  const targetWater3 = getWaterById(highestWaterId);
  const qAmu =
    Math.random() < 0.55
      ? {
          id: `dq_amu_${Date.now()}_4`,
          npcId: 'amu',
          title: '船坊水文采风',
          desc: `在【${targetWater3.name}】累计钓起 3 尾任意鱼类`,
          type: 'catch_water',
          waterId: targetWater3.id,
          target: 3,
          progress: 0,
          claimed: false,
          reward: {
            gold: Math.round(scale.gold * 0.95),
            baitId: scale.baitId,
            baitQty: scale.baitQty,
            affinityNpc: 'amu',
            affinity: 12,
            xp: 10,
          },
        }
      : {
          id: `dq_amu_${Date.now()}_5`,
          npcId: 'amu',
          title: '奇珍灵鱼拓样',
          desc: `在任意海域钓起 2 尾灵品或以上稀有度的鱼`,
          type: 'catch_rarity',
          minRarities: ['uncommon', 'rare', 'boss', 'mythic', 'secret'],
          target: 2,
          progress: 0,
          claimed: false,
          reward: {
            gold: Math.round(scale.gold * 1.1),
            baitId: scale.rareBaitId,
            baitQty: scale.rareBaitQty,
            affinityNpc: 'amu',
            affinity: 14,
            xp: 13,
          },
        };

  return [qLaolu, qLinniang, qAmu];
}

// 10 项一次性「山海试炼」主线里程碑（贯穿 7 大海域直指远古神兽）
export const MILESTONE_TRIALS = [
  {
    id: 'trial_first_5',
    title: '初出茅庐',
    desc: '累计钓起 5 尾鲜鱼，熟悉抛竿控深与按放搏鱼',
    check: (s) => ({ cur: Math.min(5, s.totalCaught), target: 5 }),
    reward: { gold: 45, baitId: 'spirit_bait', baitQty: 2, xp: 15, allAffinity: 5 },
  },
  {
    id: 'trial_qingxi_boss',
    title: '青溪斩龙',
    desc: '征服青溪古渡领主【金鳞龙鲤】并收录鱼谱',
    check: (s) => ({ cur: s.codex.golden_dragon_carp ? 1 : 0, target: 1 }),
    reward: { gold: 95, baitId: 'spirit_bait', baitQty: 2, affinityNpc: 'laolu', affinity: 22, xp: 25 },
  },
  {
    id: 'trial_luhua_unlock',
    title: '破苇入泽',
    desc: '在阿木船坊换装【乌篷灵舟】，辟开第 2 海域芦花幽泽',
    check: (s) => ({ cur: s.boatLevel >= 1 ? 1 : 0, target: 1 }),
    reward: { gold: 80, baitId: 'shrimp_bait', baitQty: 3, affinityNpc: 'amu', affinity: 18, xp: 20 },
  },
  {
    id: 'trial_luhua_boss',
    title: '幽泽伏鲶',
    desc: '征服芦花幽泽领主【百年玄鲶】',
    check: (s) => ({ cur: s.codex.ancient_shadow_catfish ? 1 : 0, target: 1 }),
    reward: { gold: 180, baitId: 'spirit_bait', baitQty: 3, affinityNpc: 'linniang', affinity: 22, xp: 30 },
  },
  {
    id: 'trial_shanhu_boss',
    title: '蔚海逐剑',
    desc: '远航珊瑚蔚海，征服领主【裂浪蓝鳍剑鱼】',
    check: (s) => ({ cur: s.codex.blue_marlin_king ? 1 : 0, target: 1 }),
    reward: { gold: 340, baitId: 'dragon_incense', baitQty: 2, affinityNpc: 'laolu', affinity: 24, xp: 38 },
  },
  {
    id: 'trial_codex_18',
    title: '山海博物',
    desc: '点亮 18 种《山海鱼谱》图鉴',
    check: (s) => ({ cur: Math.min(18, Object.keys(s.codex).length), target: 18 }),
    reward: { gold: 420, baitId: 'dragon_incense', baitQty: 2, allAffinity: 18, xp: 45 },
  },
  {
    id: 'trial_chenchuan_boss',
    title: '破雾镇章',
    desc: '深入沉船迷雾湾，征服领主【幽灵船巨章】',
    check: (s) => ({ cur: s.codex.kraken_lord ? 1 : 0, target: 1 }),
    reward: { gold: 520, baitId: 'dragon_incense', baitQty: 3, affinityNpc: 'amu', affinity: 25, xp: 45 },
  },
  {
    id: 'trial_bingyuan_boss',
    title: '北溟降鲸',
    desc: '踏破极寒冰渊，钓起北溟古兽【霜骨白鲸】',
    check: (s) => ({ cur: s.codex.frost_white_whale ? 1 : 0, target: 1 }),
    reward: { gold: 780, baitId: 'mythic_elixir', baitQty: 2, affinityNpc: 'laolu', affinity: 28, xp: 55 },
  },
  {
    id: 'trial_rongyan_boss',
    title: '熔渊镇龙',
    desc: '压制地热上升流，钓起炎渊古兽【赤炎沧龙】',
    check: (s) => ({ cur: s.codex.crimson_mosasaur ? 1 : 0, target: 1 }),
    reward: { gold: 1150, baitId: 'mythic_elixir', baitQty: 2, allAffinity: 20, xp: 65 },
  },
  {
    id: 'trial_first_secret',
    title: '秘境寻珍',
    desc: '钓起任意 1 种比领主更罕见的【秘珍】超稀有鱼（星夜与高段位更易现身）',
    check: (s) => {
      const secretIds = [
        'glass_koi',
        'firefly_silk_loach',
        'leafy_seadragon',
        'abyssal_chimaera',
        'aurora_manta',
        'crimson_arowana',
        'astral_kun_spirit',
      ];
      return { cur: secretIds.some((id) => Boolean(s.codex[id])) ? 1 : 0, target: 1 };
    },
    reward: { gold: 320, baitId: 'dragon_incense', baitQty: 2, allAffinity: 15, xp: 45 },
  },
  {
    id: 'trial_mythic_god',
    title: '山海封神',
    desc: '于太古归墟钓起远古神兽【沧溟玄武】或【太古鲲鹏】',
    check: (s) => ({ cur: s.codex.xuanwu_beast || s.codex.kunpeng_beast ? 1 : 0, target: 1 }),
    reward: { gold: 3000, baitId: 'mythic_elixir', baitQty: 3, allAffinity: 40, xp: 120 },
  },
];
