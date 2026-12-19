import { tuning } from '../config/tuning.js';
import { getFishById, getFishByWater } from '../config/fish.js';
import { getBaitById } from '../config/items.js';
import { pickRandomWeather, WEATHERS } from '../config/weather.js';
import { pickVariant, isSpecialVariant, getVariantMeta, normalizeVariant } from '../config/variants.js';
import { LUHUA_FIREFLY_CONFIG, LUHUA_LEGEND_CONFIG } from '../config/luhua.js';
import { drift as shanhuCurrentDrift, SHANHU_CURRENT_CONFIG, SHANHU_SPECIAL_CONFIG } from '../config/shanhu.js';

export const STAGE_W = 720;
export const STAGE_H = 1280;
export const WORLD_W = 1600; // 2.22x wide panoramic Guofeng water scroll!
export const WATER_SURFACE_Y = 340;
export const WATER_BOTTOM_Y = 980;
export const HOOK_X = WORLD_W * 0.5;

export function depthToY(depthM, maxDepthM) {
  const ratio = Math.max(0, Math.min(1, depthM / Math.max(1, maxDepthM)));
  return WATER_SURFACE_Y + 22 + ratio * (WATER_BOTTOM_Y - WATER_SURFACE_Y - 46);
}

// Per-water treasure gold scale
const TREASURE_GOLD = {
  qingxi: [18, 36],
  luhua: [35, 68],
  shanhu: [68, 125],
  chenchuan: [110, 210],
  bingyuan: [180, 320],
  rongyan: [280, 480],
  guixu: [450, 780],
};

const TREASURE_BAIT = {
  qingxi: 'worm_bait',
  luhua: 'shrimp_bait',
  shanhu: 'spirit_bait',
  chenchuan: 'spirit_bait',
  bingyuan: 'dragon_incense',
  rongyan: 'dragon_incense',
  guixu: 'mythic_elixir',
};

export class FishingSimulation {
  constructor(stateManager, audio) {
    this.sm = stateManager;
    this.audio = audio;

    this.phase = 'IDLE'; // IDLE | SINKING | HOVERING | BITE | FIGHT | RESULT

    // Panoramic Boat & Camera
    this.boatX = WORLD_W * 0.5;
    this.boatVx = 0;
    this.boatDir = 1; // 1 = facing right, -1 = facing left
    this.boatThrottle = 0;   // -1..1 continuous analog mobile virtual joystick throttle
    this.joystickVisual = null; // { originX, originY, knobDx } in logical canvas space (720x1280)
    this.steerKeyDir = 0;    // -1 | 0 | 1 from keyboard A/D or arrows
    this.hasMovedBoatEver = false;
    this.cameraX = Math.max(0, Math.min(WORLD_W - STAGE_W, this.boatX - STAGE_W * 0.5));

    // Hook state (world coordinates)
    this.hookDepth = 0;
    this.hookCastX = this.getCastDropX();
    this.hookX = this.hookCastX;
    this.hookSway = 0;
    this.weedTangled = false;
    this.inHotspotCast = false;
    this.inFireflyCast = false;

    this.holdingInput = false;
    this.time = 0;
    this.castsThisSession = 0;
    this.weather = WEATHERS[0];

    // V5 芦花幽泽专属事件状态
    this.fireflyEvent = null; // { state: 'CANDIDATE'|'ACTIVE', x, ttl, charge, cycleKey, hitRadius, boostedSpawnsLeft }
    this.luhuaLegendTriggeredThisTrip = false;
    this.siltPlumeTimer = 0; // 左下暗洞口泥沙扬起持续时长

    // V6 珊瑚蔚海专属洋流与领主跃水演出状态
    this.shanhuCurrentDir = 1; // 每次出航固定 +1(向右) 或 -1(向左)
    this.shanhuDriftAccumPx = 0; // 单竿累积洋流漂移（限制在 ±10% 可玩宽，收回/断线/切图/下竿清零）
    this.marlinBreach = null; // { elapsed, duration, peakPx }
    this.marlinBreachTriggered = false;

    // Fish silhouettes, glowing Hotspot (灵泉鱼窝), & Underwater Treasures (沉水奇遇)
    this.swimmers = [];
    this.treasures = [];
    this.hotspot = { x: WORLD_W * 0.68, radius: 98, ttl: 45 };
    this.weedGaps = [520, 1090]; // Clear channels through weed belt in Luhua
    this.thermalVents = [340, 820, 1280]; // Localized thermal columns in Rongyan

    this.activeSwimmer = null;
    this.biteTimer = 0;
    this.biteElapsed = 0;

    // Fight state (light N1 + Perfect Hook + Exhausted Counter-Attack)
    this.fightFish = null;
    this.fightVariant = 'normal';
    this.fightWeight = 1;
    this.devForcedVariant = null; // 仅开发环境调试指定异变用，线上恒为 null
    this.fightStartDepth = 0;
    this.fightProgress = 34;
    this.fightTension = 18;
    this.fishIntent = 'CALM'; // CALM | TELEGRAPH | SURGE | EXHAUSTED
    this.intentTimer = 1.6;
    this.fightDuration = 0;
    this.fightTimeLimitSec = 24;
    this.looseHookWarned = false;
    this.didFeintThisCycle = false;
    this.reelClickCooldown = 0;
    this.lastStandTriggered = false;
    this.heartbeatCooldown = 0;

    this.lastResult = null;
    this.resultTimer = 0;
    this.resultElapsed = 0;
    this.resultAutoDismiss = false; // 鱼获默认等待玩家主动操作（仅断线/脱钩或快速模式下的普通重复鱼自动收起）

    // 巨物掠过与鱼群驱散演出（渊底巨影）
    this.leviathanPass = null; // { x, dir, depthRatio, speed, elapsed, duration, scale, speciesId }
    this.leviathanCooldown = 18 + Math.random() * 14;

    // Juice, Particles & Floating Callouts
    this.particles = [];
    this.ripples = [];
    this.popups = []; // [{ x, y, text, color, life, maxLife }]
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.hitStop = 0;

    this.onResult = null;
    this.onForcedReturn = null;
    this.onToast = null;

    this.populateWater();
  }

  getCastDropX() {
    return Math.max(55, Math.min(WORLD_W - 55, this.boatX + this.boatDir * 145));
  }

  isDropInHotspot(x = this.getCastDropX()) {
    return Math.abs(x - this.hotspot.x) <= this.hotspot.radius;
  }

  respawnHotspot(avoidX = null) {
    let x = 250 + Math.random() * (WORLD_W - 500);
    if (avoidX !== null) {
      for (let tries = 0; tries < 6 && Math.abs(x - avoidX) < 320; tries++) {
        x = 250 + Math.random() * (WORLD_W - 500);
      }
    }
    this.hotspot = { x, radius: 98, ttl: 44 + Math.random() * 16 };
  }

  getBaitAttraction(bait, sp) {
    const matrix = bait.attractByRarity || {};
    let base = matrix[sp.rarity] ?? 1.0;
    if (base <= 0) return 0; // Big/high-tier bait completely filters out tiny common fish!
    if (sp.preferredBaits?.includes(bait.id)) {
      base *= 1.3;
    }
    return base;
  }

  populateWater({ rotateWeather = false } = {}) {
    if (rotateWeather) {
      this.weather = pickRandomWeather(this.weather?.id);
    } else if (!this.weather) {
      this.weather = WEATHERS[0];
    }
    const water = this.sm.getCurrentWater();
    const speciesList = getFishByWater(water.id);
    this.swimmers = [];
    const count = 18;
    for (let i = 0; i < count; i++) {
      this.swimmers.push(this.spawnSwimmer(speciesList, true));
    }
    this.respawnHotspot();
    this.ensureBossChance(speciesList);
    this.populateTreasures();
    this.leviathanPass = null;
    this.fireflyEvent = null;
    this.inFireflyCast = false;
    this.luhuaLegendTriggeredThisTrip = false;
    this.siltPlumeTimer = 0;
    // V6 珊瑚蔚海：每次出航固定流向，切图与新出航清零累积漂移与跃水状态
    this.shanhuCurrentDir = Math.random() < 0.5 ? 1 : -1;
    this.shanhuDriftAccumPx = 0;
    this.marlinBreach = null;
    this.marlinBreachTriggered = false;
    if (water.id === 'shanhu') {
      if (!this.sm.state.uiFlags) this.sm.state.uiFlags = {};
      if (!this.sm.state.uiFlags.shanhuCurrentHintShown) {
        this.sm.state.uiFlags.shanhuCurrentHintShown = true;
        this.onToast?.(SHANHU_CURRENT_CONFIG.firstHint);
      }
    }
    this.leviathanCooldown =
      this.weather?.id === 'dusk' || this.weather?.id === 'night'
        ? 14 + Math.random() * 12
        : 22 + Math.random() * 16;
    this.audio.setWeatherAmbience?.(this.weather?.id || 'sunny');
    this.maybeSpawnFireflyCandidate();
  }

  populateTreasures() {
    const water = this.sm.getCurrentWater();
    this.treasures = [];
    const count = 4;
    for (let i = 0; i < count; i++) {
      this.treasures.push(this.makeTreasure(water, true));
    }
  }

  makeTreasure(water, spreadX = false) {
    const r = Math.random();
    const kind = r < 0.5 ? 'coin' : r < 0.78 ? 'silk' : 'chest';
    const minD = water.maxDepth * 0.24;
    const maxD = water.maxDepth * 0.86;
    return {
      id: Math.random().toString(36).slice(2),
      kind, // 'coin' (沉水钱袋) | 'silk' (浮水灵丝 +耐久) | 'chest' (沉水古匣 +高级饵/铜钱)
      x: spreadX ? 140 + Math.random() * (WORLD_W - 280) : Math.random() < 0.5 ? 120 : WORLD_W - 120,
      depth: minD + Math.random() * (maxD - minD),
      vx: (Math.random() < 0.5 ? 1 : -1) * (10 + Math.random() * 14),
      bobPhase: Math.random() * Math.PI * 2,
    };
  }

  ensureBossChance(speciesList) {
    const bait = this.sm.getCurrentBait();
    const rank = this.sm.getAnglerRank().current;
    const wth = this.weather || WEATHERS[0];
    const hotspotMul = this.inHotspotCast ? 1.45 : 1.0;

    // 1. Boss / Mythic presence check
    const bosses = speciesList.filter((s) => s.rarity === 'boss' || s.rarity === 'mythic');
    const hasBoss = this.swimmers.some((sw) => sw.species.rarity === 'boss' || sw.species.rarity === 'mythic');
    if (bosses.length > 0 && !hasBoss) {
      const chance = Math.min(0.9, 0.24 * bait.bossBonus * (1 + (rank.rareBonus || 0)) * wth.bossMul * hotspotMul);
      if (Math.random() < chance) {
        const picked = bosses[Math.floor(Math.random() * bosses.length)];
        const bossSw = this.makeSwimmer(picked, true);
        bossSw.x = Math.max(120, Math.min(WORLD_W - 120, this.hotspot.x + (Math.random() - 0.5) * 260));
        this.swimmers[this.swimmers.length - 1] = bossSw;
      }
    }

    // 2. Ultra-Rare「秘珍」(secret) check — strictly rarer than Boss, boosted by Angler Rank + Night weather + High Bait!
    const secrets = speciesList.filter((s) => s.rarity === 'secret');
    const hasSecret = this.swimmers.some((sw) => sw.species.rarity === 'secret');
    if (secrets.length > 0 && !hasSecret) {
      const secretChance = Math.min(
        0.42,
        0.055 * (bait.secretBonus || 0.5) * (1 + (rank.secretBonus || 0)) * wth.secretMul * hotspotMul
      );
      if (Math.random() < secretChance) {
        const secSp = secrets[0];
        const secSw = this.makeSwimmer(secSp, true);
        secSw.x = Math.max(120, Math.min(WORLD_W - 120, this.hotspot.x + (Math.random() - 0.5) * 320));
        this.swimmers[this.swimmers.length - 2] = secSw;
      }
    }
  }

  spawnSwimmer(speciesList, randomX = false, { useFireflyBoost = false } = {}) {
    const water = this.sm.getCurrentWater();
    const bait = this.sm.getCurrentBait();
    const rank = this.sm.getAnglerRank().current;
    const wth = this.weather || WEATHERS[0];
    const rareMul = (1 + (rank.rareBonus || 0)) * wth.rareMul;
    const bossMul = (1 + (rank.rareBonus || 0)) * wth.bossMul;
    const secretMul = (1 + (rank.secretBonus || 0)) * wth.secretMul;
    const commonKeep = Math.max(0.45, 1 - (rank.commonTrim || 0));

    // 萤火聚灵加成：仅对 luhua 生效，绝不与原鱼窝叠乘，且仅作用于激活后新生成的合法候选鱼！
    const ffCfg = LUHUA_FIREFLY_CONFIG;
    const applyFirefly =
      Boolean(useFireflyBoost) &&
      Boolean(ffCfg.enabled) &&
      water.id === 'luhua' &&
      !this.inHotspotCast;

    const hotspotMul = !applyFirefly && this.inHotspotCast ? 1.38 : 1.0;

    // 复用当前合法候选池（不越过水深、饵料、装备和地图条件）；无合格目标时回退正常池
    let pool = speciesList;
    if (applyFirefly) {
      const maxReachable = this.sm.getMaxReachableDepth();
      const legal = speciesList.filter(
        (sp) => sp.minDepth <= maxReachable && this.getBaitAttraction(bait, sp) > 0
      );
      if (legal.length > 0) {
        pool = legal;
      } else {
        // 空候选池回退正常规则，绝不强行越权生成
        return this.spawnSwimmer(speciesList, randomX, { useFireflyBoost: false });
      }
    }

    const weighted = [];
    for (const sp of pool) {
      let w = 10;
      if (sp.rarity === 'common') {
        w = 40 * commonKeep;
      } else if (sp.rarity === 'uncommon') {
        w = 24 * wth.rareMul * (applyFirefly ? ffCfg.uncommonWeightMul : 1.0);
      } else if (sp.rarity === 'rare') {
        w = 11 * bait.rarityBonus * rareMul * hotspotMul;
      } else if (sp.rarity === 'boss' || sp.rarity === 'mythic') {
        w = 3.8 * bait.bossBonus * bossMul * hotspotMul;
      } else if (sp.rarity === 'secret') {
        w = 1.05 * (bait.secretBonus || 0.5) * secretMul * hotspotMul;
      }
      if (applyFirefly && sp.id === ffCfg.secretSpeciesId) {
        w *= ffCfg.secretSpeciesMul;
      }
      weighted.push({ sp, w: Math.max(0.1, w) });
    }

    // 物种抽取前严格归一化
    const total = weighted.reduce((acc, item) => acc + item.w, 0);
    let r = Math.random() * total;
    let picked = weighted[0].sp;
    for (const item of weighted) {
      r -= item.w;
      if (r <= 0) {
        picked = item.sp;
        break;
      }
    }
    const extraVariantModifiers = applyFirefly
      ? { customMultipliers: { moon: ffCfg.moonVariantMul } }
      : null;
    return this.makeSwimmer(picked, randomX, null, extraVariantModifiers);
  }

  spawnApexShowcase() {
    const water = this.sm.getCurrentWater();
    const list = getFishByWater(water.id);
    const apexList = list.filter((f) => f.rarity === 'boss' || f.rarity === 'mythic' || f.rarity === 'secret');
    if (apexList.length === 0) return [];
    const spawnedNames = [];
    apexList.forEach((sp, idx) => {
      const sw = this.makeSwimmer(sp, true);
      // Place them right near the boat's drop point in clear view!
      sw.x = Math.max(120, Math.min(WORLD_W - 120, this.getCastDropX() + (idx - 0.5) * 140));
      sw.depth = sp.minDepth + (sp.maxDepth - sp.minDepth) * 0.45;
      sw.dir = idx % 2 === 0 ? 1 : -1;
      this.swimmers[this.swimmers.length - 1 - idx] = sw;
      spawnedNames.push(sp.name);
    });
    this.triggerLeviathanPass(apexList[0]?.id);
    return spawnedNames;
  }

  cycleWeather() {
    const idx = WEATHERS.findIndex((w) => w.id === this.weather?.id);
    this.weather = WEATHERS[(idx + 1) % WEATHERS.length];
    this.audio.setWeatherAmbience?.(this.weather.id);
    if (this.weather.id !== 'night') {
      // 天亮或切离星夜：立即清理萤火临时状态（已上钩的鱼继续原搏斗）
      this.fireflyEvent = null;
      this.inFireflyCast = false;
    } else {
      this.maybeSpawnFireflyCandidate();
    }
    return this.weather;
  }

  // ==================== V5 专属玩法「萤火聚灵」 ====================
  getFireflyNightCycleKey() {
    return `trip_${this.sm.state.tripCount || 1}_luhua_night`;
  }

  isDropInFirefly(x = this.getCastDropX()) {
    const ff = this.fireflyEvent;
    if (!ff || ff.state !== 'ACTIVE') return false;
    return Math.abs(x - ff.x) <= ff.hitRadius;
  }

  maybeSpawnFireflyCandidate({ force = false } = {}) {
    const cfg = LUHUA_FIREFLY_CONFIG;
    const water = this.sm.getCurrentWater();
    if (!cfg.enabled || water.id !== 'luhua' || this.weather?.id !== 'night') return false;
    if (!force && this.phase !== 'IDLE') return false;
    if (!force && this.fireflyEvent) return false;

    const cycleKey = this.getFireflyNightCycleKey();
    if (!this.sm.state.uiFlags) this.sm.state.uiFlags = {};
    if (!force && this.sm.state.uiFlags.lastFireflyNightCycleKey === cycleKey) {
      return false; // 同一昼夜周期仅试行一次，避免退出重进刷取
    }

    // 选位：船可达区间内，且与普通鱼窝严格保持 >= 260px 间距（绝不重叠叠乘）
    let x = Math.max(250, Math.min(WORLD_W - 250, this.boatX + (this.boatX < WORLD_W * 0.5 ? 240 : -240)));
    for (let tries = 0; tries < 10; tries++) {
      const cand = 250 + Math.random() * (WORLD_W - 500);
      if (Math.abs(cand - this.hotspot.x) >= cfg.minDistFromHotspotPx) {
        x = cand;
        break;
      }
    }
    if (Math.abs(x - this.hotspot.x) < cfg.minDistFromHotspotPx) {
      x = this.hotspot.x < WORLD_W * 0.5 ? WORLD_W - 280 : 280;
    }

    this.sm.state.uiFlags.lastFireflyNightCycleKey = cycleKey;
    if (this.sm.persist) this.sm.saveToSlot(this.sm.activeSlot);

    this.fireflyEvent = {
      state: 'CANDIDATE',
      x,
      ttl: cfg.candidateTtlSec,
      charge: 0,
      chargeTarget: cfg.chargeSec,
      cycleKey,
      hitRadius: cfg.activeHitRadiusPx,
      boostedSpawnsLeft: 0,
    };

    if (!this.sm.state.uiFlags.fireflyFirstHintShown) {
      this.sm.state.uiFlags.fireflyFirstHintShown = true;
      if (this.sm.persist) this.sm.saveToSlot(this.sm.activeSlot);
      this.onToast?.(cfg.prompts.firstHint);
    }
    return true;
  }

  updateFireflyEvent(dt) {
    const ff = this.fireflyEvent;
    if (!ff) return;

    const water = this.sm.getCurrentWater();
    // 离开芦花或天亮：立即清理萤火特效与临时状态（若在搏鱼中，已上钩鱼继续原搏斗！）
    if (water.id !== 'luhua' || this.weather?.id !== 'night') {
      this.fireflyEvent = null;
      this.inFireflyCast = false;
      return;
    }

    const cfg = LUHUA_FIREFLY_CONFIG;
    if (ff.state === 'CANDIDATE') {
      ff.ttl -= dt;
      if (ff.ttl <= 0) {
        this.fireflyEvent = null;
        return;
      }
      // 仅空闲未抛竿时允许停舟蓄力；提前抛竿或移开仅重置蓄力，保留候选点
      const halfZonePx = STAGE_W * cfg.zoneHalfWidthRatio;
      const inRange = Math.abs(this.boatX - ff.x) <= halfZonePx;
      const isStill =
        Math.abs(this.boatVx) <= cfg.stillSpeedThresholdPx &&
        this.steerKeyDir === 0 &&
        Math.abs(this.boatThrottle) < 0.08;

      if (this.phase === 'IDLE' && inRange && isStill) {
        ff.charge = Math.min(ff.chargeTarget, ff.charge + dt);
        if (ff.charge >= ff.chargeTarget) {
          this.activateFireflyGathering();
        }
      } else {
        ff.charge = 0;
      }
    } else if (ff.state === 'ACTIVE') {
      ff.ttl -= dt;
      if (ff.ttl <= 0 && this.phase !== 'FIGHT') {
        this.fireflyEvent = null;
        this.inFireflyCast = false;
      }
    }
  }

  activateFireflyGathering() {
    const ff = this.fireflyEvent;
    if (!ff) return;
    const cfg = LUHUA_FIREFLY_CONFIG;
    ff.state = 'ACTIVE';
    ff.ttl = cfg.activeDurationSec;
    ff.charge = ff.chargeTarget;
    ff.boostedSpawnsLeft = 3;

    this.audio.playPerfectHook?.();
    this.spawnRipple(ff.x, WATER_SURFACE_Y + 2, '#d8ff96', 84);
    this.spawnPopup(ff.x, WATER_SURFACE_Y - 46, cfg.prompts.activeSpawnHint, '#e2ff9e');
    this.onToast?.(`${cfg.prompts.activeSpot} · ${cfg.prompts.activeSpawnHint}`);

    // 仅对激活后新生成的合法鱼应用加成，绝不改写已有鱼实例！
    const speciesList = getFishByWater('luhua');
    for (let k = 0; k < 2; k++) {
      const fresh = this.spawnSwimmer(speciesList, false, { useFireflyBoost: true });
      fresh.dir = k === 0 ? 1 : -1;
      fresh.x = Math.max(90, Math.min(WORLD_W - 90, ff.x + (k === 0 ? -260 : 260)));
      // 替换离当前视野最远且未参战的一尾游鱼，避免影响玩家眼前已有鱼群
      let farIdx = -1;
      let farDist = -1;
      for (let i = 0; i < this.swimmers.length; i++) {
        const sw = this.swimmers[i];
        if (sw === this.activeSwimmer) continue;
        const d = Math.abs(sw.x - ff.x);
        if (d > farDist) {
          farDist = d;
          farIdx = i;
        }
      }
      if (farIdx !== -1) this.swimmers[farIdx] = fresh;
    }
  }

  // ==================== V5 隐藏奇遇「老树下的传说」 ====================
  canTriggerLuhuaLegendOmen() {
    const cfg = LUHUA_LEGEND_CONFIG;
    if (!cfg.enabled || this.luhuaLegendTriggeredThisTrip) return false;
    const water = this.sm.getCurrentWater();
    if (water.id !== 'luhua') return false;
    if (!cfg.triggerWeathers.includes(this.weather?.id)) return false;
    if (this.phase !== 'SINKING' && this.phase !== 'HOVERING') return false;
    if (this.hookDepth < cfg.minHookDepthM) return false;

    // 必须满足百年玄鲶原有合法可达与鱼饵吸引条件
    const bossSp = getFishById(cfg.bossSpeciesId);
    if (!bossSp) return false;
    const maxReachable = this.sm.getMaxReachableDepth();
    if (maxReachable < bossSp.minDepth) return false;
    const bait = this.sm.getCurrentBait();
    if (this.getBaitAttraction(bait, bossSp) <= 0) return false;
    return true;
  }

  triggerLuhuaLegendOmen({ force = false } = {}) {
    const cfg = LUHUA_LEGEND_CONFIG;
    if (!force && !this.canTriggerLuhuaLegendOmen()) return false;
    if (this.phase === 'FIGHT') return false;

    this.luhuaLegendTriggeredThisTrip = true;
    this.siltPlumeTimer = cfg.durationSec;

    // 驱散周围小鱼（不改动领主、不提前点亮图鉴、不保证捕获）
    for (const sw of this.swimmers) {
      if (sw === this.activeSwimmer) continue;
      if (sw.species.rarity === 'boss' || sw.species.rarity === 'mythic' || sw.species.rarity === 'secret') continue;
      sw.spooked = Math.max(sw.spooked, 3.6);
      sw.interest = 0;
      sw.fleeDir = 1; // 从左下洞口向右惊散
      sw.dir = 1;
    }

    // 自左下洞口向右缓缓游出长须玄鲶巨影
    this.leviathanPass = {
      x: this.cameraX - 180,
      dir: 1,
      depthRatio: 0.82,
      speed: (STAGE_W + 460) / cfg.durationSec,
      elapsed: 0,
      duration: cfg.durationSec,
      scale: 1.08,
      speciesId: cfg.bossSpeciesId,
      isLuhuaLegend: true,
      caption: cfg.caption,
    };
    this.audio.playLeviathanPass?.(cfg.durationSec);
    return true;
  }

  triggerLeviathanPass(speciesId = null) {
    if (this.leviathanPass) return;
    const water = this.sm.getCurrentWater();
    const dir = Math.random() < 0.5 ? 1 : -1;
    const startX = dir === 1 ? this.cameraX - 240 : this.cameraX + STAGE_W + 240;
    const duration = 6.2;
    const speed = (STAGE_W + 520) / duration;

    // 巨影现身前，中浅层小鱼率先向左右两边惊散逃逸！
    const midX = this.cameraX + STAGE_W * 0.5;
    for (const sw of this.swimmers) {
      if (sw === this.activeSwimmer) continue;
      if (sw.species.rarity === 'boss' || sw.species.rarity === 'mythic' || sw.species.rarity === 'secret') continue;
      sw.spooked = Math.max(sw.spooked, 3.4);
      sw.interest = 0;
      sw.fleeDir = sw.x >= midX ? 1 : -1;
      sw.dir = sw.fleeDir;
    }

    this.leviathanPass = {
      x: startX,
      dir,
      depthRatio: 0.64 + Math.random() * 0.16,
      speed,
      elapsed: 0,
      duration,
      scale: 1.0,
      speciesId: speciesId || water.bossFishId || 'golden_dragon_carp',
    };
    this.leviathanCooldown =
      this.weather?.id === 'dusk' || this.weather?.id === 'night'
        ? 30 + Math.random() * 18
        : 44 + Math.random() * 24;
    this.audio.playLeviathanPass?.(duration);
  }

  updateLeviathan(dt) {
    if (this.leviathanPass) {
      const lp = this.leviathanPass;
      lp.elapsed += dt;
      // 延迟 0.45 秒开始巨影入镜，让小鱼先逃散，制造压迫感
      if (lp.elapsed > 0.45) {
        lp.x += lp.dir * lp.speed * dt;
      }
      if (lp.elapsed >= lp.duration + 0.6) {
        this.leviathanPass = null;
      }
      return;
    }

    if (this.phase === 'FIGHT' || this.phase === 'RESULT') return;
    this.leviathanCooldown -= dt;
    if (this.leviathanCooldown <= 0) {
      const apex = this.swimmers.find(
        (sw) => sw.species.rarity === 'boss' || sw.species.rarity === 'mythic' || sw.species.rarity === 'secret'
      );
      if (apex || Math.random() < 0.65) {
        this.triggerLeviathanPass(apex?.species.id || null);
      } else {
        this.leviathanCooldown = 22 + Math.random() * 14;
      }
    }
  }

  /** 预留概率修正上下文（供后续 C3 天气、林娘茶签、特殊鱼饵接入；默认返回 null 维持初始分布） */
  getVariantModifiers() {
    if (this.devForcedVariant) {
      return { forcedVariant: this.devForcedVariant };
    }
    return null;
  }

  /** 仅开发环境调试用：指定下次新鱼异变，并在船下就近生成一尾供立即抛竿测试 */
  setDevForcedVariant(variant = null) {
    this.devForcedVariant = variant ? normalizeVariant(variant) : null;
    if (this.devForcedVariant && this.devForcedVariant !== 'normal') {
      const water = this.sm.getCurrentWater();
      const list = getFishByWater(water.id);
      // 青溪优先放一条青溪青鲤，直接展示 V3 专属四色鲤精绘
      const targetSp = list.find((f) => f.id === 'qingxi_carp') || list[0];
      if (targetSp) {
        const sw = this.makeSwimmer(targetSp, true, this.devForcedVariant);
        sw.x = Math.max(120, Math.min(WORLD_W - 120, this.getCastDropX() + 45));
        sw.depth = Math.max(2.5, targetSp.minDepth + 1.5);
        this.swimmers[0] = sw;
      }
    }
    return this.devForcedVariant;
  }

  makeSwimmer(species, randomX = false, variantOverride = null, extraVariantModifiers = null) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const depth = species.minDepth + Math.random() * (species.maxDepth - species.minDepth);
    let x = randomX ? 90 + Math.random() * (WORLD_W - 180) : dir === 1 ? -90 : WORLD_W + 90;
    // 叶影海龙满足原刷新条件时，偏爱在右侧海扇附近缓游
    if (species.id === 'leafy_seadragon' && randomX) {
      const [fxMin, fxMax] = SHANHU_SPECIAL_CONFIG.seadragonFanXRange;
      x = fxMin + Math.random() * (fxMax - fxMin);
    }
    // 铁律：每条新鱼仅在首次创建时抽取一次 variant 并永久绑定
    const baseMod = this.getVariantModifiers();
    const mergedMod = baseMod || extraVariantModifiers;
    const variant = variantOverride
      ? normalizeVariant(variantOverride)
      : pickVariant(Math.random(), mergedMod);
    return {
      id: Math.random().toString(36).slice(2),
      species,
      variant,
      x,
      depth,
      dir,
      speed: species.speed * (0.85 + Math.random() * 0.3),
      tailPhase: Math.random() * Math.PI * 2,
      interest: 0,
      spooked: 0,
      fleeDir: 0,
      glintSeed: Math.random() * 100,
    };
  }

  // ---- Boat & Hook Steering Inputs (Smooth Mobile Floating Joystick + 1:1 Hook Drag!) ----
  setSteerKey(dir) {
    this.steerKeyDir = dir; // -1, 0, 1
    if (dir !== 0 && (this.phase === 'IDLE' || this.phase === 'RESULT')) {
      this.hasMovedBoatEver = true;
    }
  }

  setBoatJoystick(throttle, visual = null) {
    this.boatThrottle = Math.max(-1, Math.min(1, throttle));
    this.joystickVisual = visual;
    if (Math.abs(this.boatThrottle) > 0.05) {
      this.hasMovedBoatEver = true;
    }
  }

  nudgeHookX(deltaPx) {
    if (this.phase !== 'SINKING') return;
    const minX = Math.max(60, this.hookCastX - tuning.hookSteerMaxOffsetPx);
    const maxX = Math.min(WORLD_W - 60, this.hookCastX + tuning.hookSteerMaxOffsetPx);
    this.hookX = Math.max(minX, Math.min(maxX, this.hookX + deltaPx));
  }

  clearPointerSteer() {
    this.boatThrottle = 0;
    this.joystickVisual = null;
  }

  // ---- Primary Action (Cast / Jig / Hook / Reel) ----
  pressAction() {
    this.audio.unlock();
    this.holdingInput = true;

    const water = this.sm.getCurrentWater();
    const liftM = tuning.jigLiftMeters * (water.maxDepth / 24);

    if (this.phase === 'IDLE' || this.phase === 'RESULT') {
      this.castLine();
    } else if (this.phase === 'SINKING') {
      this.phase = 'HOVERING';
      if (this.weedTangled) {
        this.weedTangled = false;
        this.onToast?.('轻抖脱草！鱼钩已挣脱缠草层');
      }
      this.hookDepth = Math.max(1.2, this.hookDepth - liftM);
      this.spawnRipple(this.hookX, depthToY(this.hookDepth, water.maxDepth), '#bfeae0', 46);
      this.audio.playJig();
    } else if (this.phase === 'HOVERING') {
      this.hookDepth = Math.max(1.2, this.hookDepth - liftM);
      this.spawnRipple(this.hookX, depthToY(this.hookDepth, water.maxDepth), '#d8f3dc', 54);
      this.audio.playJig();
    } else if (this.phase === 'BITE') {
      this.startFight();
    }
  }

  releaseAction() {
    this.holdingInput = false;
  }

  resumeSink() {
    if (this.phase === 'HOVERING') {
      this.phase = 'SINKING';
    }
  }

  dismissResult() {
    if (this.phase === 'RESULT') {
      this.phase = 'IDLE';
      this.lastResult = null;
      this.resultAutoDismiss = false;
      this.resultTimer = 0;
    }
  }

  cancelCast() {
    if (this.phase === 'SINKING' || this.phase === 'HOVERING' || this.phase === 'BITE') {
      this.phase = 'IDLE';
      this.hookDepth = 0;
      this.boatThrottle = 0;
      this.joystickVisual = null;
      this.weedTangled = false;
      this.shanhuDriftAccumPx = 0;
      this.marlinBreach = null;
      this.marlinBreachTriggered = false;
      this.activeSwimmer = null;
      this.holdingInput = false;
    }
  }

  castLine() {
    const baitResult = this.sm.consumeBait();
    if (baitResult.emergencyRefill) {
      this.onToast?.('鱼饵用尽，林娘顺手赊了 3 份香麦面饵！');
    }

    this.phase = 'SINKING';
    this.castsThisSession += 1;
    this.boatThrottle = 0;
    this.joystickVisual = null;
    this.boatVx = 0;
    this.hookDepth = 0.5;
    this.hookCastX = this.getCastDropX();
    this.hookX = this.hookCastX;
    this.weedTangled = false;
    this.shanhuDriftAccumPx = 0;
    this.marlinBreach = null;
    this.marlinBreachTriggered = false;
    this.activeSwimmer = null;
    this.lastResult = null;
    // 提前抛竿打断候选萤火蓄力（仅重置蓄力，不移除候选点）
    if (this.fireflyEvent?.state === 'CANDIDATE') {
      this.fireflyEvent.charge = 0;
    }

    // 判断是否有效命中已激活的萤火聚灵区（非命中不消耗；且不与普通鱼窝叠乘）
    this.inFireflyCast = this.isDropInFirefly(this.hookCastX);
    if (this.inFireflyCast) {
      this.inHotspotCast = false;
      this.fireflyEvent = null; // 消耗本次有效聚灵抛竿
    } else {
      this.inHotspotCast = this.isDropInHotspot(this.hookCastX);
    }

    const water = this.sm.getCurrentWater();
    this.ensureBossChance(getFishByWater(water.id));

    if (this.inFireflyCast) {
      this.spawnPopup(this.hookX, WATER_SURFACE_Y - 34, '落入萤火聚灵 · 静候灵鱼', '#e2ff9e');
    } else if (this.inHotspotCast) {
      this.spawnPopup(this.hookX, WATER_SURFACE_Y - 34, '落入灵泉鱼窝 · 稀有率+45%', '#ffe294');
    }

    this.spawnSplash(this.hookX, WATER_SURFACE_Y, 12);
    this.spawnRipple(
      this.hookX,
      WATER_SURFACE_Y,
      this.inFireflyCast ? '#d8ff96' : this.inHotspotCast ? '#f5d276' : '#eef5ee',
      66
    );
    this.audio.playCast();
  }

  startFight() {
    if (!this.activeSwimmer) {
      this.phase = 'IDLE';
      return;
    }
    const sp = this.activeSwimmer.species;
    const rar = sp.rarity;
    const weight = sp.minWeight + Math.random() * (sp.maxWeight - sp.minWeight);
    const isPerfect = this.biteElapsed <= tuning.perfectBiteSec;

    // Tiered start progress, perfect-hook bonus, & hidden escape time limit (never shown as raw seconds!)
    const tierCfg =
      rar === 'secret'
        ? { start: 15, perfect: 8, limit: 15 + Math.random() * 2.2 }
        : rar === 'mythic'
          ? { start: 16, perfect: 9, limit: 25 + Math.random() * 2.5 }
          : rar === 'boss'
            ? { start: 16, perfect: 9, limit: 22 + Math.random() * 2.5 }
            : rar === 'rare'
              ? { start: 21, perfect: 10, limit: 18 + Math.random() * 2.0 }
              : rar === 'uncommon'
                ? { start: 23, perfect: 10, limit: 19 + Math.random() * 2.0 }
                : { start: 28, perfect: tuning.perfectBiteBonus, limit: 26 };

    this.phase = 'FIGHT';
    this.fightFish = sp;
    this.fightVariant = normalizeVariant(this.activeSwimmer.variant);
    this.fightWeight = Number(weight.toFixed(2));
    this.fightStartDepth = this.hookDepth;
    this.fightProgress = isPerfect ? tierCfg.start + tierCfg.perfect : tierCfg.start;
    this.fightTension = 16;
    this.fishIntent = 'CALM';
    this.intentTimer = rar === 'common' ? 1.2 + Math.random() * 0.8 : 0.9 + Math.random() * 0.7;
    this.fightDuration = 0;
    this.fightTimeLimitSec = tierCfg.limit;
    this.looseHookWarned = false;
    this.didFeintThisCycle = false;
    this.lastStandTriggered = false;
    this.heartbeatCooldown = 0;

    const hookY = depthToY(this.hookDepth, this.sm.getCurrentWater().maxDepth);
    if (isPerfect) {
      this.hitStop = 0.095;
      this.triggerShake(9, 0.22);
      this.spawnPopup(this.hookX, hookY - 46, `神速刺鱼 · 进度 +${tierCfg.perfect}%`, '#ffe082');
      this.spawnRipple(this.hookX, hookY, '#ffe082', 95);
      this.audio.playPerfectHook();
    } else {
      this.hitStop = 0.055;
      this.triggerShake(6, 0.16);
      this.audio.playHookSet();
    }
    this.spawnSplash(this.hookX, hookY, 16);
  }

  update(rawDt) {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.time += dt;

    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      return;
    }
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }

    // Hotspot rotation timer
    this.hotspot.ttl -= dt;
    if (this.hotspot.ttl <= 0 && this.phase === 'IDLE') {
      this.respawnHotspot(this.hotspot.x);
    }

    this.updateBoat(dt);
    this.updateParticles(dt);
    this.updateTreasures(dt);
    this.updateFireflyEvent(dt);
    this.updateLeviathan(dt);
    this.updateSwimmers(dt);

    if (this.siltPlumeTimer > 0) {
      this.siltPlumeTimer = Math.max(0, this.siltPlumeTimer - dt);
      if (Math.random() < dt * 26) {
        // 左下暗洞口持续扬起水底泥沙粒子
        const caveX = this.cameraX + STAGE_W * LUHUA_LEGEND_CONFIG.caveAnchorNorm.u;
        const caveY = WATER_SURFACE_Y + (WATER_BOTTOM_Y - WATER_SURFACE_Y) * 0.94;
        this.particles.push({
          x: caveX + (Math.random() - 0.3) * 44,
          y: caveY + (Math.random() - 0.5) * 18,
          vx: 26 + Math.random() * 58,
          vy: -(18 + Math.random() * 44),
          life: 1.1 + Math.random() * 0.8,
          maxLife: 1.9,
          r: 2.4 + Math.random() * 4.2,
          color: Math.random() < 0.5 ? 'rgba(136, 114, 78, 0.58)' : 'rgba(72, 68, 54, 0.55)',
          gravity: -6,
        });
      }
    }

    const water = this.sm.getCurrentWater();
    const mech = water.mechanics || {};
    const maxReachable = this.sm.getMaxReachableDepth();
    const bait = this.sm.getCurrentBait();
    const depthSpeedScale = 1 + (water.maxDepth - 24) * 0.022;

    if (this.phase === 'SINKING') {
      let sinkRate = tuning.sinkSpeedMps * depthSpeedScale * bait.sinkMul;

      // Localized weed belt in Luhua: sail to a weedGap to drop straight through!
      if (mech.hasWeeds && mech.weedZone) {
        const inGap = this.weedGaps.some((gx) => Math.abs(this.hookX - gx) < 88);
        if (!inGap && this.hookDepth >= mech.weedZone.minM && this.hookDepth <= mech.weedZone.maxM) {
          this.weedTangled = true;
          sinkRate *= 0.35;
        } else if (this.hookDepth > mech.weedZone.maxM || inGap) {
          this.weedTangled = false;
        }
      }

      // Localized volcanic thermal columns in Rongyan
      if (mech.thermalUpdraft && this.hookDepth > water.maxDepth * 0.42) {
        const inVent = this.thermalVents.some((vx) => Math.abs(this.hookX - vx) < 84);
        if (inVent) {
          sinkRate = Math.max(1.0, sinkRate - mech.thermalUpdraft * (1.45 / Math.max(0.8, bait.sinkMul)));
          if (Math.random() < 0.35) {
            this.spawnBubble(this.hookX, depthToY(this.hookDepth, water.maxDepth));
          }
        }
      }

      // V6 第三章「珊瑚蔚海」专属洋流漂移（仅 shanhu 且自由下沉 SINKING 生效；固定子步、±10% 屏宽封顶、边界留钩宽）
      if (water.id === 'shanhu' && mech.shanhuCurrent) {
        const subStep = SHANHU_CURRENT_CONFIG.substepSec;
        const maxAccum = STAGE_W * SHANHU_CURRENT_CONFIG.maxAccumRatio;
        let rem = dt;
        let simDepth = this.hookDepth;
        while (rem > 1e-6) {
          const stepDt = Math.min(subStep, rem);
          const rawDx =
            shanhuCurrentDrift(simDepth, stepDt, STAGE_W, this.shanhuCurrentDir) * SHANHU_CURRENT_CONFIG.rateScale;
          if (rawDx !== 0) {
            const nextAccum = Math.max(-maxAccum, Math.min(maxAccum, this.shanhuDriftAccumPx + rawDx));
            const appliedDx = nextAccum - this.shanhuDriftAccumPx;
            this.shanhuDriftAccumPx = nextAccum;
            this.hookX += appliedDx;
          }
          simDepth += sinkRate * stepDt;
          rem -= stepDt;
        }
      }

      // Sea current drift (Chapters 5 & 7 generic oscillation; Chapters 1 & 2 have no current)
      if (mech.currentStrength && this.hookDepth > water.maxDepth * 0.2) {
        const drift = Math.sin(this.time * 0.85) * mech.currentStrength * dt;
        this.hookX += drift;
      }

      // Keyboard hook steering during SINKING (touch/mouse drag uses direct 1:1 nudgeHookX!)
      const steerSpeed = tuning.hookSteerSpeedPx;
      const edgePad = water.id === 'shanhu' ? SHANHU_CURRENT_CONFIG.edgeMarginPx : 0;
      const minX = Math.max(60 + edgePad, this.hookCastX - tuning.hookSteerMaxOffsetPx);
      const maxX = Math.min(WORLD_W - 60 - edgePad, this.hookCastX + tuning.hookSteerMaxOffsetPx);
      if (this.steerKeyDir !== 0) {
        this.hookX += this.steerKeyDir * steerSpeed * dt;
      }
      this.hookX = Math.max(minX, Math.min(maxX, this.hookX));

      this.hookDepth += sinkRate * dt;
      this.hookSway = Math.sin(this.time * 3.2) * 6;

      this.checkTreasurePickup();
      if (this.canTriggerLuhuaLegendOmen()) {
        this.triggerLuhuaLegendOmen();
      }

      if (this.hookDepth >= maxReachable) {
        this.hookDepth = maxReachable;
        this.phase = 'HOVERING';
      }
      this.checkAttractAndBite(dt);
    } else if (this.phase === 'HOVERING') {
      let driftM = tuning.hoverDriftMps * depthSpeedScale;
      if (mech.thermalUpdraft && this.hookDepth > water.maxDepth * 0.45) {
        const inVent = this.thermalVents.some((vx) => Math.abs(this.hookX - vx) < 84);
        if (inVent) driftM = -0.7;
      }
      if (mech.currentStrength) {
        const driftX = Math.sin(this.time * 0.85) * mech.currentStrength * 0.55 * dt;
        this.hookX = Math.max(60, Math.min(WORLD_W - 60, this.hookX + driftX));
      }
      this.hookDepth = Math.max(1.2, Math.min(maxReachable, this.hookDepth + driftM * dt));
      this.hookSway = Math.sin(this.time * 2.4) * 9;
      this.checkTreasurePickup();
      if (this.canTriggerLuhuaLegendOmen()) {
        this.triggerLuhuaLegendOmen();
      }
      this.checkAttractAndBite(dt);
    } else if (this.phase === 'BITE') {
      this.biteTimer -= dt;
      this.biteElapsed += dt;
      this.hookSway = Math.sin(this.time * 28) * 14;
      if (this.biteTimer <= 0) {
        if (this.activeSwimmer) {
          this.activeSwimmer.spooked = 4.5;
          this.activeSwimmer.interest = 0;
        }
        this.activeSwimmer = null;
        this.phase = 'HOVERING';
        this.onToast?.('稍慢一步，鱼儿松口游走了！');
      }
    } else if (this.phase === 'FIGHT') {
      this.updateFight(dt);
    } else if (this.phase === 'RESULT') {
      this.resultElapsed += dt;
      if (this.resultAutoDismiss) {
        this.resultTimer -= dt;
        if (this.resultTimer <= 0) {
          this.phase = 'IDLE';
        }
      }
    }

    // Smooth camera tracking across 2.22x panoramic water
    const focusX =
      this.phase === 'IDLE' || this.phase === 'RESULT'
        ? this.boatX + this.boatDir * 68
        : this.hookX;
    const targetCam = Math.max(0, Math.min(WORLD_W - STAGE_W, focusX - STAGE_W * 0.5));
    this.cameraX += (targetCam - this.cameraX) * Math.min(1, dt * 5.8);
  }

  updateBoat(dt) {
    if (this.phase !== 'IDLE' && this.phase !== 'RESULT') {
      this.boatVx *= Math.max(0, 1 - dt * 8);
      return;
    }

    const maxSpd = tuning.boatBaseSpeedPx + this.sm.state.boatLevel * 22;
    let desiredVx = 0;

    if (this.steerKeyDir !== 0) {
      desiredVx = this.steerKeyDir * maxSpd;
      this.boatDir = this.steerKeyDir;
    } else if (Math.abs(this.boatThrottle) > 0.02) {
      // Smooth continuous analog joystick velocity!
      desiredVx = this.boatThrottle * maxSpd * 1.15;
      if (Math.abs(this.boatThrottle) > 0.12) {
        this.boatDir = this.boatThrottle > 0 ? 1 : -1;
      }
    }

    // Silky water glide inertia: responsive acceleration when pushing, gentle coast when released
    const response = desiredVx !== 0 ? 9.5 : 5.2;
    this.boatVx += (desiredVx - this.boatVx) * Math.min(1, dt * response);
    if (Math.abs(this.boatVx) < 2 && desiredVx === 0) this.boatVx = 0;
    this.boatX = Math.max(140, Math.min(WORLD_W - 140, this.boatX + this.boatVx * dt));

    if (Math.abs(this.boatVx) > 35 && Math.random() < dt * 7) {
      this.spawnRipple(this.boatX - this.boatDir * 72, WATER_SURFACE_Y + 6, 'rgba(230,245,240,0.65)', 36);
    }
  }

  updateTreasures(dt) {
    const water = this.sm.getCurrentWater();
    for (const tr of this.treasures) {
      tr.x += tr.vx * dt;
      tr.bobPhase += dt * 2.2;
      if (tr.x < 90) {
        tr.x = 90;
        tr.vx = Math.abs(tr.vx);
      } else if (tr.x > WORLD_W - 90) {
        tr.x = WORLD_W - 90;
        tr.vx = -Math.abs(tr.vx);
      }
    }
    void water;
  }

  checkTreasurePickup() {
    const water = this.sm.getCurrentWater();
    const hy = depthToY(this.hookDepth, water.maxDepth);

    for (let i = 0; i < this.treasures.length; i++) {
      const tr = this.treasures[i];
      const ty = depthToY(tr.depth, water.maxDepth) + Math.sin(tr.bobPhase) * 6;
      const dist = Math.hypot(this.hookX - tr.x, hy - ty);
      if (dist <= 38) {
        this.collectTreasure(tr, i, ty);
        break;
      }
    }
  }

  collectTreasure(tr, index, ty) {
    const water = this.sm.getCurrentWater();
    const [minG, maxG] = TREASURE_GOLD[water.id] || [18, 36];

    if (tr.kind === 'coin') {
      const gain = Math.round(minG + Math.random() * (maxG - minG));
      this.sm.state.gold += gain;
      this.sm.emit();
      this.spawnPopup(tr.x, ty - 18, `沉水钱袋 +${gain} 文`, '#ffe082');
    } else if (tr.kind === 'silk') {
      const maxD = this.sm.getMaxDurability();
      const before = this.sm.state.durability;
      this.sm.state.durability = Math.min(maxD, before + 18);
      const actual = this.sm.state.durability - before;
      this.sm.emit();
      this.spawnPopup(tr.x, ty - 18, actual > 0 ? `浮水灵丝 · 耐久+${actual}` : `浮水灵丝 +${minG} 文`, '#8ef0dd');
      if (actual === 0) {
        this.sm.state.gold += minG;
        this.sm.emit();
      }
    } else {
      const baitId = TREASURE_BAIT[water.id] || 'spirit_bait';
      const bait = getBaitById(baitId);
      this.sm.state.baits[baitId] = (this.sm.state.baits[baitId] || 0) + 1;
      this.sm.emit();
      this.spawnPopup(tr.x, ty - 18, `古玉秘匣 · ${bait.name}×1`, '#f2c15a');
    }

    this.spawnRipple(tr.x, ty, '#ffe082', 64);
    this.audio.playTreasure();
    // Respawn a fresh treasure elsewhere
    this.treasures[index] = this.makeTreasure(water, true);
  }

  updateSwimmers(dt) {
    const water = this.sm.getCurrentWater();
    const speciesList = getFishByWater(water.id);
    const bait = this.sm.getCurrentBait();
    const hookActive = this.phase === 'SINKING' || this.phase === 'HOVERING';
    const depthScale = water.maxDepth / 24;

    for (let i = 0; i < this.swimmers.length; i++) {
      const sw = this.swimmers[i];
      if (this.phase === 'FIGHT' && sw === this.activeSwimmer) {
        const amp = this.fishIntent === 'SURGE' ? 30 : this.fishIntent === 'EXHAUSTED' ? 5 : 12;
        const freq = this.fishIntent === 'SURGE' ? 22 : this.fishIntent === 'EXHAUSTED' ? 4 : 9;
        sw.x = this.hookX + Math.sin(this.time * freq) * amp;
        sw.depth = this.hookDepth;
        sw.tailPhase += dt * (this.fishIntent === 'SURGE' ? 24 : this.fishIntent === 'EXHAUSTED' ? 5 : 11);
        continue;
      }

      sw.tailPhase += dt * (sw.spooked > 0 && sw.fleeDir ? 13 : 4 + sw.speed * 0.08);
      if (sw.spooked > 0) {
        sw.spooked = Math.max(0, sw.spooked - dt);
        if (sw.spooked <= 0) sw.fleeDir = 0;
      }

      if (hookActive && sw.spooked <= 0) {
        const baitAttr = this.getBaitAttraction(bait, sw.species);
        if (baitAttr <= 0.01) {
          // Big/high-tier bait: tiny common fish won't even chase it!
          sw.interest = Math.max(0, sw.interest - dt * 1.6);
        } else {
          const dyM = Math.abs(sw.depth - this.hookDepth);
          const dxPx = Math.abs(sw.x - this.hookX);
          const dodgeFactor = this.phase === 'SINKING' && sw.species.rarity === 'common' ? 0.65 : 1.0;
          const attrScale = Math.min(1.5, Math.max(0.35, Math.sqrt(baitAttr)));
          const attractR = tuning.attractRadiusM * depthScale * attrScale * dodgeFactor;
          const attractPx = 240 * attrScale * dodgeFactor;
          if (dyM < attractR && dxPx < attractPx) {
            sw.interest = Math.min(1, sw.interest + dt * 0.65 * baitAttr * dodgeFactor);
          } else {
            sw.interest = Math.max(0, sw.interest - dt * 0.65);
          }
        }
      } else {
        sw.interest = Math.max(0, sw.interest - dt * 1.2);
      }

      if (sw.interest > 0.28 && hookActive) {
        const dx = this.hookX - sw.x;
        const dd = this.hookDepth - sw.depth;
        sw.dir = dx >= 0 ? 1 : -1;
        sw.x += Math.sign(dx) * Math.min(Math.abs(dx), sw.speed * 1.38 * dt);
        sw.depth += Math.sign(dd) * Math.min(Math.abs(dd), 3.0 * depthScale * dt);
      } else if (sw.spooked > 0 && sw.fleeDir) {
        sw.dir = sw.fleeDir;
        sw.x += sw.fleeDir * sw.speed * 2.35 * dt;
        if (sw.x < -150 || sw.x > WORLD_W + 150) {
          this.swimmers[i] = this.spawnSwimmer(speciesList, false);
        }
      } else {
        sw.x += sw.dir * sw.speed * dt;
        if (sw.x < -150 || sw.x > WORLD_W + 150) {
          const useFf = Boolean(
            this.fireflyEvent?.state === 'ACTIVE' && this.fireflyEvent.boostedSpawnsLeft > 0
          );
          if (useFf) this.fireflyEvent.boostedSpawnsLeft -= 1;
          this.swimmers[i] = this.spawnSwimmer(speciesList, false, { useFireflyBoost: useFf });
        }
      }
    }
  }

  checkAttractAndBite(dt) {
    if (this.weedTangled && Math.random() < 0.7) return;
    const water = this.sm.getCurrentWater();
    const depthScale = water.maxDepth / 24;
    const bait = this.sm.getCurrentBait();
    const wth = this.weather || WEATHERS[0];

    for (const sw of this.swimmers) {
      if (sw.spooked > 0) continue;
      const baitAttr = this.getBaitAttraction(bait, sw.species);
      if (baitAttr <= 0) continue; // Completely uninterested in this bait size!

      const dyM = Math.abs(sw.depth - this.hookDepth);
      const dxPx = Math.abs(sw.x - this.hookX);
      const isDodgingSmall = this.phase === 'SINKING' && sw.species.rarity === 'common';
      const maxDx = isDodgingSmall ? 26 : 42;
      const maxDy = tuning.biteDistanceM * depthScale * (isDodgingSmall ? 0.78 : 1.0);
      if (dyM <= maxDy && dxPx <= maxDx) {
        const spotBoost = this.inHotspotCast && sw.species.rarity !== 'common' ? 1.45 : 1.0;
        if (Math.random() < dt * 2.5 * baitAttr * spotBoost * wth.biteMul) {
          this.activeSwimmer = sw;
          this.phase = 'BITE';
          // Tiered bite reaction windows (Ultra-Rare secret fish are sharpest!)
          const rar = sw.species.rarity;
          this.biteTimer =
            rar === 'secret'
              ? 1.45
              : rar === 'boss' || rar === 'mythic'
                ? 1.8
                : rar === 'rare' || rar === 'uncommon'
                  ? 2.1
                  : tuning.biteWindowSec;
          this.biteElapsed = 0;
          const hookY = depthToY(this.hookDepth, water.maxDepth);
          this.spawnRipple(this.hookX, hookY, rar === 'secret' ? '#d7a8ff' : '#f2c15a', 76);
          this.spawnSplash(this.hookX, WATER_SURFACE_Y, 10);
          this.triggerShake(4, 0.14);
          this.audio.playBite();
          return;
        }
      }
    }
  }

  updateFight(dt) {
    this.fightDuration += dt;
    const rod = this.sm.getRod();
    const water = this.sm.getCurrentWater();
    const mech = water.mechanics || {};
    const sp = this.fightFish;
    const rar = sp.rarity;
    const isApex = rar === 'boss' || rar === 'mythic' || rar === 'secret';
    const isElite = rar === 'uncommon' || rar === 'rare';

    // Hidden fight escape timer: warn naturally at 75%, slip off hook if dragged past 100%!
    if (!this.looseHookWarned && this.fightDuration >= this.fightTimeLimitSec * 0.75) {
      this.looseHookWarned = true;
      const hy = depthToY(this.hookDepth, water.maxDepth);
      this.spawnPopup(this.hookX, hy - 54, '鱼钩隐有松动，速速收线', '#ffcf78');
      this.triggerShake(4, 0.15);
    }
    if (this.fightDuration >= this.fightTimeLimitSec) {
      this.handleFishEscaped('TIMEOUT');
      return;
    }

    // V6 剑鱼领主「裂浪蓝鳍剑鱼」满足原有领主搏鱼条件时做一次短跃水演出（不断线、不改原张力与操作窗口）
    if (
      sp.id === 'blue_marlin_king' &&
      !this.marlinBreachTriggered &&
      this.fightProgress >= SHANHU_SPECIAL_CONFIG.marlinBreachProgress * 100
    ) {
      this.marlinBreachTriggered = true;
      this.marlinBreach = {
        elapsed: 0,
        duration: SHANHU_SPECIAL_CONFIG.marlinBreachDurationSec,
        peakPx: SHANHU_SPECIAL_CONFIG.marlinBreachPeakPx,
      };
      this.spawnSplash(this.hookX, WATER_SURFACE_Y, 22);
      this.spawnRipple(this.hookX, WATER_SURFACE_Y, '#b6f2ff', 92);
      this.spawnPopup(this.hookX, WATER_SURFACE_Y - 56, '裂浪跃水 · 稳握鱼竿', '#a8e6ff');
      this.triggerShake(6, 0.22);
      this.audio.playSurge();
    }
    if (this.marlinBreach) {
      this.marlinBreach.elapsed += dt;
      if (this.marlinBreach.elapsed >= this.marlinBreach.duration) {
        this.spawnSplash(this.hookX, WATER_SURFACE_Y, 16);
        this.spawnRipple(this.hookX, WATER_SURFACE_Y, '#bfefff', 76);
        this.marlinBreach = null;
      }
    }

    // Boss / Mythic / Secret: Last-Stand Surge at 72% progress (濒水绝命挣扎!)
    if (isApex && !this.lastStandTriggered && this.fightProgress >= 72 && this.fishIntent !== 'SURGE') {
      this.lastStandTriggered = true;
      this.didFeintThisCycle = true; // never chain feint after last-stand
      this.fishIntent = 'SURGE';
      this.intentTimer = 1.65;
      this.fightProgress = Math.max(54, this.fightProgress - 10);
      const hy = depthToY(this.hookDepth, water.maxDepth);
      this.spawnPopup(this.hookX, hy - 44, '濒水绝命反扑 · 立刻松手', '#ff7b7b');
      this.triggerShake(9, 0.28);
      this.audio.playSurge();
    }

    // Fish intent state machine: CALM -> TELEGRAPH -> SURGE -> (28% Apex Feint) -> EXHAUSTED -> CALM
    this.intentTimer -= dt;
    if (this.intentTimer <= 0) {
      if (this.fishIntent === 'CALM') {
        const chillBoost = mech.iceChill ? 1.18 : 1.0;
        if (Math.random() < sp.surgeChance * 2.1 * chillBoost) {
          this.fishIntent = 'TELEGRAPH';
          this.didFeintThisCycle = false;
          this.intentTimer = isApex ? Math.max(0.42, tuning.telegraphSec * 0.8) : tuning.telegraphSec;
          this.audio.playWarning();
        } else {
          this.intentTimer = 0.75 + Math.random() * 0.65;
        }
      } else if (this.fishIntent === 'TELEGRAPH') {
        this.fishIntent = 'SURGE';
        const [minD, maxD] = sp.surgeDuration;
        this.intentTimer = minD + Math.random() * (maxD - minD);
        this.triggerShake(5, 0.2);
        this.audio.playSurge();
      } else if (this.fishIntent === 'SURGE') {
        // Boss / Mythic / Secret: 28% chance of a quick double-surge feint ("回马枪二连冲")!
        if (isApex && !this.didFeintThisCycle && Math.random() < 0.28) {
          this.didFeintThisCycle = true;
          this.fishIntent = 'TELEGRAPH';
          this.intentTimer = 0.52;
          const hy = depthToY(this.hookDepth, water.maxDepth);
          this.spawnPopup(this.hookX, hy - 42, '回马枪 · 当心二连冲', '#ffd56b');
          this.audio.playWarning();
        } else {
          this.fishIntent = 'EXHAUSTED';
          this.intentTimer = tuning.exhaustedSec;
          const hy = depthToY(this.hookDepth, water.maxDepth);
          this.spawnPopup(this.hookX, hy - 38, '鱼已力竭 · 趁势猛收', '#8ef0dd');
          this.audio.playExhaustedCue();
        }
      } else {
        this.fishIntent = 'CALM';
        this.intentTimer = isApex ? 0.9 + Math.random() * 0.75 : 1.05 + Math.random() * 0.9;
      }
    }

    const strengthRatio = sp.strength / rod.power;
    const rankTensionMul = 1 + (this.sm.getAnglerRank().current.tensionBonus || 0);
    const controlDiv = rod.tensionControl * rankTensionMul;
    const surgeSeverity = isApex ? 1.42 : isElite ? 1.24 : 0.92;

    if (this.holdingInput) {
      if (this.fishIntent === 'EXHAUSTED') {
        this.fightTension -= tuning.tensionCoolFall * 0.32 * dt;
        const progGain = (tuning.reelProgressRate * (tuning.exhaustedReelMul || 1.75)) / Math.max(0.6, strengthRatio * 0.9);
        this.fightProgress += progGain * dt;
      } else {
        const riseBase =
          this.fishIntent === 'SURGE' ? tuning.tensionSurgeRise * surgeSeverity : tuning.tensionCalmRise;
        const tensionDelta = (riseBase * Math.max(0.64, strengthRatio)) / Math.sqrt(controlDiv);
        this.fightTension += tensionDelta * dt;

        const progMul = this.fishIntent === 'SURGE' ? 0.28 : 1.0;
        const progGain = (tuning.reelProgressRate * progMul) / Math.max(0.6, strengthRatio * 0.94);
        this.fightProgress += progGain * dt;
      }

      this.reelClickCooldown -= dt;
      if (this.reelClickCooldown <= 0) {
        this.audio.playReelTick(this.fightTension / 100);
        this.reelClickCooldown = this.fightIntent === 'EXHAUSTED' ? 0.075 : this.fightTension > 72 ? 0.075 : 0.13;
      }

      if (Math.random() < 0.38) {
        this.spawnBubble(this.hookX, depthToY(this.hookDepth, water.maxDepth));
      }
    } else {
      this.fightTension -= tuning.tensionCoolFall * Math.sqrt(controlDiv) * dt;
      // Secret fish are skittish & escape faster if you pause reeling too long during CALM!
      const secretEscapeMul = rar === 'secret' ? 1.45 : 1.0;
      const pullback =
        this.fishIntent === 'EXHAUSTED'
          ? 2
          : this.fishIntent === 'SURGE'
            ? tuning.surgePullbackRate
            : tuning.calmPullbackRate * secretEscapeMul;
      this.fightProgress -= pullback * Math.min(1.55, strengthRatio) * dt;
    }

    this.fightTension = Math.max(0, Math.min(100, this.fightTension));
    this.fightProgress = Math.max(0, Math.min(100, this.fightProgress));

    // High tension (>=84%) taut warning heartbeat sound
    if (this.fightTension >= 84) {
      this.heartbeatCooldown -= dt;
      if (this.heartbeatCooldown <= 0) {
        this.audio.playWarning();
        this.heartbeatCooldown = 0.42;
      }
    }

    const targetDepth = Math.max(0.8, (1 - this.fightProgress / 100) * Math.min(water.maxDepth, sp.maxDepth));
    this.hookDepth += (targetDepth - this.hookDepth) * Math.min(1, dt * 6);

    if (this.fightProgress >= 100) {
      this.completeCatch();
    } else if (this.fightTension >= 100) {
      this.handleLineSnap();
    } else if (this.fightProgress <= 0) {
      this.handleFishEscaped();
    }
  }

  completeCatch() {
    // 严格单次入账守卫：防止连点或边界帧竞争导致同一尾鱼重复结算
    if (this.phase !== 'FIGHT' || !this.fightFish) return;
    const sp = this.fightFish;
    const caughtVariant = normalizeVariant(this.fightVariant);
    this.fightFish = null;
    this.phase = 'RESULT';

    const outcome = this.sm.addCatch(sp, this.fightWeight, this.fightStartDepth, caughtVariant);
    const duraCost =
      sp.rarity === 'secret' || sp.rarity === 'mythic'
        ? tuning.bossDurabilityCost + 8
        : sp.rarity === 'boss'
          ? tuning.bossDurabilityCost
          : tuning.catchDurabilityBase;
    const remainingDura = this.sm.damageDurability(duraCost);

    if (this.activeSwimmer) {
      const idx = this.swimmers.indexOf(this.activeSwimmer);
      if (idx !== -1) {
        this.swimmers[idx] = this.spawnSwimmer(getFishByWater(this.sm.getCurrentWater().id), false);
      }
    }

    // Rotate hotspot after catching a rare/boss/mythic/secret inside it
    if (
      this.inHotspotCast &&
      (sp.rarity === 'rare' || sp.rarity === 'boss' || sp.rarity === 'mythic' || sp.rarity === 'secret')
    ) {
      this.respawnHotspot(this.hotspot.x);
    }

    const water = this.sm.getCurrentWater();
    const waterSpecies = getFishByWater(water.id);
    const waterCodexCaught = waterSpecies.filter((f) => Boolean(this.sm.state.codex[f.id])).length;
    const isRareTier =
      sp.rarity === 'secret' || sp.rarity === 'boss' || sp.rarity === 'mythic' || sp.rarity === 'rare';
    const isVar = isSpecialVariant(caughtVariant);

    // 默认等待主动操作；仅开启快速模式且为「普通重复鱼」（非首获、非异变、非破纪、非奇珍/领主/神兽/秘珍）允许自动收起
    const canAutoDismiss =
      Boolean(this.sm.state.quickResultMode) &&
      !outcome.isNewSpecies &&
      !isVar &&
      !outcome.isRecordBreak &&
      !isRareTier;

    this.resultElapsed = 0;
    this.resultAutoDismiss = canAutoDismiss;
    this.resultTimer = canAutoDismiss ? 1.6 : 0;
    this.holdingInput = false;
    this.hookDepth = 0;
    this.activeSwimmer = null;
    this.spawnSplash(this.hookX, WATER_SURFACE_Y, isVar || isRareTier ? 36 : 24);
    this.triggerShake(caughtVariant === 'dragon' ? 11 : isVar || isRareTier ? 9 : 6, isVar ? 0.34 : 0.22);

    if (isVar) {
      this.audio.playVariantFanfare?.(caughtVariant);
    } else {
      this.audio.playCatchFanfare(isRareTier);
    }
    if (outcome.isNewVariant || outcome.isNewSpecies || outcome.isRecordBreak) {
      setTimeout(() => this.audio.playSealStamp?.(), 280);
    }
    if (outcome.isNewVariant) {
      const vm = getVariantMeta(caughtVariant);
      this.onToast?.(`首获山海异珍：【${vm.name} · ${sp.name}】已录异珍录并自动开启保护`);
    }

    this.lastResult = {
      type: 'CAUGHT',
      species: sp,
      waterName: water.name,
      waterCodexCaught,
      waterCodexTotal: waterSpecies.length,
      isRareTier,
      ...outcome,
      remainingDura,
    };
    this.onResult?.(this.lastResult);

    if (remainingDura <= 0) {
      setTimeout(() => this.onForcedReturn?.(), 1600);
    }
  }

  handleLineSnap() {
    const sp = this.fightFish;
    const remainingDura = this.sm.damageDurability(tuning.snapDurabilityCost);
    if (this.activeSwimmer) {
      this.activeSwimmer.spooked = 6;
      this.activeSwimmer.interest = 0;
    }

    this.phase = 'RESULT';
    this.resultElapsed = 0;
    this.resultAutoDismiss = true;
    this.resultTimer = 2.0;
    this.holdingInput = false;
    this.hookDepth = 0;
    this.shanhuDriftAccumPx = 0;
    this.marlinBreach = null;
    this.marlinBreachTriggered = false;
    this.activeSwimmer = null;
    this.triggerShake(11, 0.3);
    this.audio.playSnap();

    this.lastResult = {
      type: 'SNAPPED',
      species: sp,
      remainingDura,
    };
    this.onResult?.(this.lastResult);

    if (remainingDura <= 0) {
      setTimeout(() => this.onForcedReturn?.(), 1300);
    }
  }

  handleFishEscaped(reason = 'PULLED_AWAY') {
    const sp = this.fightFish;
    if (this.activeSwimmer) {
      this.activeSwimmer.spooked = 5;
      this.activeSwimmer.interest = 0;
    }
    this.phase = 'RESULT';
    this.resultElapsed = 0;
    this.resultAutoDismiss = true;
    this.resultTimer = 2.0;
    this.holdingInput = false;
    this.hookDepth = 0;
    this.shanhuDriftAccumPx = 0;
    this.marlinBreach = null;
    this.marlinBreachTriggered = false;
    this.activeSwimmer = null;
    this.audio.playEscape();

    this.lastResult = {
      type: 'ESCAPED',
      reason,
      species: sp,
    };
    this.onResult?.(this.lastResult);
  }

  triggerShake(mag, sec) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, sec);
  }

  spawnPopup(x, y, text, color = '#ffe39e') {
    this.popups.push({ x, y, text, color, life: 1.45, maxLife: 1.45 });
  }

  spawnSplash(x, y, count = 12) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.15 + Math.random() * 0.7);
      const spd = 80 + Math.random() * 170;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        r: 2.5 + Math.random() * 3.5,
        color: '#eef6f3',
        gravity: 380,
      });
    }
  }

  spawnBubble(x, y) {
    this.particles.push({
      x: x + (Math.random() - 0.5) * 26,
      y,
      vx: (Math.random() - 0.5) * 18,
      vy: -45 - Math.random() * 45,
      life: 0.7 + Math.random() * 0.5,
      maxLife: 1.2,
      r: 2 + Math.random() * 3.5,
      color: 'rgba(218, 245, 240, 0.75)',
      gravity: -10,
    });
  }

  spawnRipple(x, y, color, maxRadius) {
    this.ripples.push({
      x,
      y,
      r: 6,
      maxR: maxRadius,
      color,
      alpha: 0.9,
    });
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 5.5) + 18 * dt;
      rp.alpha -= dt * 1.45;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        this.ripples.splice(i, 1);
      }
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y -= 34 * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }
  }
}
