// 包 C2「万鱼异变 · 山海异珍录」集中配置与概率引擎
// 仅在符合条件的新鱼首次创建时抽取一次 variant；支持天气/茶签/鱼饵概率修正接口预留。

import { ART_ASSETS } from './artAssets.js';

export const VARIANT_IDS = Object.freeze(['normal', 'ink', 'gold', 'moon', 'dragon']);
export const SPECIAL_VARIANT_IDS = Object.freeze(['ink', 'gold', 'moon', 'dragon']);

// 初始可配置概率（总和 1.000；万分位精确对应 9300 / 400 / 200 / 80 / 20）
export const VARIANT_BASE_WEIGHTS = Object.freeze({
  normal: 0.93,
  ink: 0.04,
  gold: 0.02,
  moon: 0.008,
  dragon: 0.002,
});

// V3 四色鲤专属 WebP 映射的实际鲤鱼 speciesId（核对自 src/config/fish.js）
// qingxi_carp（青溪青鲤）与 crimson_koi（丹霞锦鲤）采用四张精绘专属图；其余鱼种保留自身轮廓走离屏程序化异变。
export const KOI_EXCLUSIVE_SPECIES = Object.freeze(new Set(['qingxi_carp', 'crimson_koi']));

export const VARIANT_META = Object.freeze({
  normal: {
    id: 'normal',
    name: '凡色',
    sealText: '',
    color: '#8ABFBE',
    badgeBg: 'rgba(40, 124, 114, 0.22)',
    glowColor: null,
    loreHint: '自然本色',
  },
  ink: {
    id: 'ink',
    name: '墨染',
    sealText: '墨染',
    color: '#D8E3E2',
    badgeBg: 'rgba(24, 34, 38, 0.88)',
    sealColor: '#1E2A2E',
    glowColor: 'rgba(28, 42, 46, 0.45)',
    auraAccent: '#DDE8E6',
    loreHint: '通体泼墨玄黑，似宣纸飞白游弋水中。',
  },
  gold: {
    id: 'gold',
    name: '金鳞',
    sealText: '金鳞',
    color: '#F6CA64',
    badgeBg: 'rgba(166, 114, 24, 0.34)',
    sealColor: '#A86E14',
    glowColor: 'rgba(246, 202, 100, 0.48)',
    auraAccent: '#FFF2B2',
    loreHint: '鳞甲鎏金如熔阳，日光所照处霞彩流转。',
  },
  moon: {
    id: 'moon',
    name: '月华',
    sealText: '月华',
    color: '#C8E4F8',
    badgeBg: 'rgba(72, 118, 166, 0.36)',
    sealColor: '#3B6696',
    glowColor: 'rgba(176, 218, 250, 0.48)',
    auraAccent: '#EBF7FF',
    loreHint: '冰鳞银蓝、清冷如月，星夜之下微光自生。',
  },
  dragon: {
    id: 'dragon',
    name: '龙纹',
    sealText: '龙纹',
    color: '#F48A6A',
    badgeBg: 'rgba(182, 61, 49, 0.38)',
    sealColor: '#B63D31',
    glowColor: 'rgba(220, 88, 58, 0.52)',
    auraAccent: '#F6CA64',
    loreHint: '朱红赤甲生金纹，传闻得太古龙脉一缕灵气所化。',
  },
});

export function isSpecialVariant(variant) {
  return SPECIAL_VARIANT_IDS.includes(variant);
}

export function normalizeVariant(variant) {
  return VARIANT_IDS.includes(variant) ? variant : 'normal';
}

export function getVariantMeta(variant) {
  return VARIANT_META[normalizeVariant(variant)] || VARIANT_META.normal;
}

export function getVariantCodexKey(fishId, variant) {
  return `${fishId}__${normalizeVariant(variant)}`;
}

/**
 * 预留概率修正接口（供后续 C3 天气、茶签、鱼饵加成接入；当前默认保持 93/4/2/0.8/0.2 原始平衡）
 * @param {object} [context] { weatherId, baitId, teaHint, customMultipliers }
 */
export function resolveVariantWeights(context = null) {
  const base = VARIANT_BASE_WEIGHTS;
  if (!context || (!context.customMultipliers && !context.variantRateMul)) {
    return base;
  }
  const muls = context.customMultipliers || {};
  const globalSpecialMul = Number.isFinite(context.variantRateMul) ? Math.max(0, context.variantRateMul) : 1;

  const ink = Math.max(0, base.ink * (muls.ink ?? 1) * globalSpecialMul);
  const gold = Math.max(0, base.gold * (muls.gold ?? 1) * globalSpecialMul);
  const moon = Math.max(0, base.moon * (muls.moon ?? 1) * globalSpecialMul);
  const dragon = Math.max(0, base.dragon * (muls.dragon ?? 1) * globalSpecialMul);
  const specialSum = ink + gold + moon + dragon;

  if (specialSum >= 0.999) {
    const scale = 1 / specialSum;
    return {
      normal: 0,
      ink: ink * scale,
      gold: gold * scale,
      moon: moon * scale,
      dragon: dragon * scale,
    };
  }
  return {
    normal: 1 - specialSum,
    ink,
    gold,
    moon,
    dragon,
  };
}

/**
 * 仅在符合条件的新鱼首次创建时调用一次！
 * @param {number} [u] 0 <= u < 1 随机值（可注入确定性值用于单测，如 0.94 / 0.98 / 0.995 / 0.999）
 * @param {object} [modifiers] 可选修正上下文（预留天气/茶签/鱼饵修正）
 */
export function pickVariant(u = Math.random(), modifiers = null) {
  if (!Number.isFinite(u) || u < 0 || u >= 1) {
    throw new RangeError('Expected 0 <= u < 1');
  }
  if (modifiers?.forcedVariant && VARIANT_IDS.includes(modifiers.forcedVariant)) {
    return modifiers.forcedVariant;
  }
  // 无修正时走万分位精确阈值，零浮点误差
  if (!modifiers || (!modifiers.customMultipliers && !modifiers.variantRateMul)) {
    return u < 0.93 ? 'normal' : u < 0.97 ? 'ink' : u < 0.99 ? 'gold' : u < 0.998 ? 'moon' : 'dragon';
  }
  const w = resolveVariantWeights(modifiers);
  let acc = w.normal;
  if (u < acc) return 'normal';
  acc += w.ink;
  if (u < acc) return 'ink';
  acc += w.gold;
  if (u < acc) return 'gold';
  acc += w.moon;
  if (u < acc) return 'moon';
  return 'dragon';
}

/**
 * 解析专属异变皮肤配置（未命中适用鲤鱼或非异变形态时严格返回 null，由渲染层回退至离屏程序化异变）
 */
export function resolveExclusiveSkin(speciesId, variant, eligibleIds = KOI_EXCLUSIVE_SPECIES) {
  if (!speciesId || !eligibleIds?.has(speciesId)) return null;
  if (!Object.prototype.hasOwnProperty.call(ART_ASSETS.variants.koiSkins, variant)) return null;
  return ART_ASSETS.variants.koiSkins[variant];
}
