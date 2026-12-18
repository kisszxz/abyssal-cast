import { RODS, BOATS, BACKPACKS, STORAGE_BOXES, BAITS, getBaitById } from '../config/items.js';
import { NPCS, getAffinityTier, getDiscountedPrice, getNpcById } from '../config/npcs.js';
import { WATERS, getWaterById } from '../config/waters.js';
import { getFishById } from '../config/fish.js';
import { POND_TIERS, MAX_POND_LEVEL, getPondTier, getNextPondTier } from '../config/pond.js';
import { isSpecialVariant, normalizeVariant, getVariantCodexKey } from '../config/variants.js';
import { LUHUA_LEGEND_CONFIG } from '../config/luhua.js';
import {
  getAnglerRankInfo,
  getTodayDateStr,
  generateDailyCommissions,
  MILESTONE_TRIALS,
} from '../config/quests.js';

const ACTIVE_SLOT_KEY = 'abyssal_cast_active_slot_v1';
const LEGACY_SAVE_KEY = 'abyssal_cast_save_v1';
const SLOT_PREFIX = 'abyssal_cast_slot_';
export const SAVE_SLOTS = [1, 2, 3];

let nextCatchUid = 1;
let instanceSeq = 1;

export function createFishInstanceId() {
  const ts = Date.now().toString(36);
  const seq = (instanceSeq++).toString(36);
  const rand = Math.random().toString(36).slice(2, 6);
  return `fi_${ts}_${seq}_${rand}`;
}

export function createDefaultPondState() {
  return {
    level: 0,
    sceneLevel: 0,
    lampExpandNoticed: false,
    fishes: [],
    unlockedDecors: {
      river_grass: true,
      pond_lotus: false,
      pond_lamp: false,
    },
    activeDecors: {
      river_grass: true,
      pond_lotus: true,
      pond_lamp: true,
    },
    totalPlacedEver: 0,
  };
}

function normalizeCatchList(rawList, seenInstanceIds) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object' || !raw.fishId) continue;
    const sp = getFishById(raw.fishId);
    const uid = Number(raw.uid) > 0 ? Number(raw.uid) : nextCatchUid++;
    let instanceId =
      typeof raw.instanceId === 'string' && raw.instanceId.trim().length > 0
        ? raw.instanceId.trim()
        : `fi_leg_${uid}_${raw.fishId}_${Number(raw.caughtAt) || 0}`;
    // 严格保证跨三仓唯一性：若导入异常出现重复实例 ID，直接去重跳过
    if (seenInstanceIds.has(instanceId)) continue;
    seenInstanceIds.add(instanceId);

    const cleanVariant = normalizeVariant(raw.variant);
    const isProtected =
      typeof raw.protected === 'boolean' ? raw.protected : isSpecialVariant(cleanVariant);

    out.push({
      ...raw,
      uid,
      instanceId,
      fishId: raw.fishId,
      weight: Number((Number(raw.weight) || sp?.minWeight || 0.5).toFixed(2)),
      price: Math.max(1, Math.round(Number(raw.price) || sp?.basePrice || 10)),
      stars: Math.max(1, Math.min(3, Number(raw.stars) || 1)),
      caughtAt: Number(raw.caughtAt) || Date.now(),
      caughtWaterId: raw.caughtWaterId || sp?.waterId || 'qingxi',
      variant: cleanVariant,
      protected: isProtected,
      nickname: typeof raw.nickname === 'string' ? raw.nickname.trim().slice(0, 10) : '',
    });
  }
  return out;
}

export function createInitialState() {
  return {
    version: 4,
    gold: 60,
    rodLevel: 0,
    boatLevel: 0,
    equippedRodSkin: null,   // null = 跟随最高阶钓竿；0..rodLevel = 幻化指定已拥有钓竿外观
    equippedBoatSkin: null,  // null = 跟随最高阶船只；0..boatLevel = 幻化指定已拥有船只外观
    backpackLevel: 0,
    storageLevel: 0,
    currentWaterId: 'qingxi',
    currentBaitId: 'wheat_bait',
    baits: {
      wheat_bait: 12,
      worm_bait: 4,
      shrimp_bait: 0,
      spirit_bait: 1,
      dragon_incense: 0,
      mythic_elixir: 0,
    },
    backpack: [],
    storage: [],
    pond: createDefaultPondState(),
    codex: {},
    variantCodex: {}, // 永久山海异珍录：key = `${fishId}__${variant}`，出售/赠送/转仓不删除
    npcAffinity: {
      laolu: 0,
      linniang: 0,
      amu: 0,
    },
    npcChattedThisTrip: {
      laolu: false,
      linniang: false,
      amu: false,
    },
    npcChatIndex: {
      laolu: 0,
      linniang: 0,
      amu: 0,
    },
    // Quest & Angler Rank progression
    anglerXp: 0,
    dailyDate: '',
    dailyQuests: [],
    claimedTrials: {},
    caughtThisTrip: 0,
    effectiveTripsForRefresh: 0,
    durability: BOATS[0].maxDurability,
    tripCount: 1,
    totalCaught: 0,
    muted: false,
    quickResultMode: false, // 可选快速模式：仅允许普通重复鱼自动收起，首获/异变/破纪/领主/神兽永远等待主动关闭
    uiFlags: {
      panoramaTipDismissed: false,
      guideCollapsed: false,
    },
    lastSavedAt: Date.now(),
  };
}

function normalizeLoadedState(parsed) {
  const fallback = createInitialState();
  if (!parsed || typeof parsed !== 'object') return fallback;

  const rawPond = parsed.pond && typeof parsed.pond === 'object' ? parsed.pond : {};
  const defaultPond = createDefaultPondState();

  const seenInstanceIds = new Set();
  const backpack = normalizeCatchList(parsed.backpack, seenInstanceIds);
  const storage = normalizeCatchList(parsed.storage, seenInstanceIds);
  const pondFishes = normalizeCatchList(rawPond.fishes, seenInstanceIds);

  const distinctSpeciesInPond = new Set(pondFishes.map((f) => f.fishId)).size;
  const unlockedDecors = {
    ...defaultPond.unlockedDecors,
    ...(rawPond.unlockedDecors && typeof rawPond.unlockedDecors === 'object' ? rawPond.unlockedDecors : {}),
    river_grass: true,
  };
  if (pondFishes.length > 0 || (Number(rawPond.totalPlacedEver) || 0) > 0) {
    unlockedDecors.pond_lotus = true;
  }
  if (distinctSpeciesInPond >= 3) {
    unlockedDecors.pond_lamp = true;
  }

  const activeDecors = {
    ...defaultPond.activeDecors,
    ...(rawPond.activeDecors && typeof rawPond.activeDecors === 'object' ? rawPond.activeDecors : {}),
  };

  const rawLevel = Math.max(0, Math.min(MAX_POND_LEVEL, Math.floor(Number(rawPond.level) || 0)));
  // 青溪别院 2.0 旧档迁移补发：若古灯已解锁但等级仍在 0，免费永久补发至 Lv.1 听雨荷塘（6 尾）
  const backfilledLv1 = Boolean(unlockedDecors.pond_lamp && rawLevel < 1);
  const finalLevel = backfilledLv1 ? 1 : rawLevel;
  const hasExplicitScene = rawPond.sceneLevel !== undefined && rawPond.sceneLevel !== null && Number.isFinite(Number(rawPond.sceneLevel));
  const finalSceneLevel = hasExplicitScene
    ? Math.max(0, Math.min(finalLevel, Math.floor(Number(rawPond.sceneLevel))))
    : finalLevel;
  const lampExpandNoticed =
    typeof rawPond.lampExpandNoticed === 'boolean'
      ? rawPond.lampExpandNoticed
      : !backfilledLv1 && finalLevel >= 1;

  const pond = {
    level: finalLevel,
    sceneLevel: finalSceneLevel,
    lampExpandNoticed,
    fishes: pondFishes,
    unlockedDecors,
    activeDecors,
    totalPlacedEver: Math.max(pondFishes.length, Number(rawPond.totalPlacedEver) || 0),
  };

  const rawVariantCodex =
    parsed.variantCodex && typeof parsed.variantCodex === 'object' ? parsed.variantCodex : {};
  const variantCodex = {};
  for (const [k, rec] of Object.entries(rawVariantCodex)) {
    if (!rec || typeof rec !== 'object' || !rec.fishId || !isSpecialVariant(rec.variant)) continue;
    const key = getVariantCodexKey(rec.fishId, rec.variant);
    variantCodex[key] = {
      fishId: rec.fishId,
      variant: rec.variant,
      firstCaughtAt: Number(rec.firstCaughtAt) || Date.now(),
      firstWaterId: rec.firstWaterId || getFishById(rec.fishId)?.waterId || 'qingxi',
      count: Math.max(1, Number(rec.count) || 1),
      maxWeight: Number((Number(rec.maxWeight) || 0).toFixed(2)),
      bestStars: Math.max(1, Math.min(3, Number(rec.bestStars) || 1)),
    };
  }
  void rawVariantCodex;

  const merged = {
    ...fallback,
    ...parsed,
    version: 5,
    baits: { ...fallback.baits, ...(parsed.baits || {}) },
    npcAffinity: { ...fallback.npcAffinity, ...(parsed.npcAffinity || {}) },
    npcChattedThisTrip: { ...fallback.npcChattedThisTrip, ...(parsed.npcChattedThisTrip || {}) },
    npcChatIndex: { ...fallback.npcChatIndex, ...(parsed.npcChatIndex || {}) },
    codex: parsed.codex && typeof parsed.codex === 'object' ? parsed.codex : {},
    variantCodex,
    claimedTrials: parsed.claimedTrials && typeof parsed.claimedTrials === 'object' ? parsed.claimedTrials : {},
    dailyQuests: Array.isArray(parsed.dailyQuests) ? parsed.dailyQuests : [],
    backpack,
    storage,
    pond,
    quickResultMode: Boolean(parsed.quickResultMode),
    uiFlags: {
      ...fallback.uiFlags,
      ...(parsed.uiFlags && typeof parsed.uiFlags === 'object' ? parsed.uiFlags : {}),
    },
    lastSavedAt: parsed.lastSavedAt || Date.now(),
  };
  const allIds = [...merged.backpack, ...merged.storage, ...merged.pond.fishes].map((c) => Number(c.uid) || 0);
  nextCatchUid = Math.max(nextCatchUid, ...allIds) + 1;
  return merged;
}

export class GameStateManager {
  constructor({ persist = true } = {}) {
    this.persist = persist;
    this.activeSlot = persist ? this.readActiveSlot() : 1;
    this.state = persist ? this.loadFromSlot(this.activeSlot) : createInitialState();
    this.listeners = new Set();
    this.ensureDailyQuests({ silent: true });
  }

  readActiveSlot() {
    try {
      const raw = Number(localStorage.getItem(ACTIVE_SLOT_KEY));
      return SAVE_SLOTS.includes(raw) ? raw : 1;
    } catch {
      return 1;
    }
  }

  slotKey(slot) {
    return `${SLOT_PREFIX}${slot}`;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    if (this.persist) this.saveToSlot(this.activeSlot);
    for (const fn of this.listeners) {
      fn(this.state);
    }
  }

  loadFromSlot(slot) {
    try {
      let raw = localStorage.getItem(this.slotKey(slot));
      // Migrate v1 save seamlessly into Slot 1 if present
      if (!raw && slot === 1) {
        const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
        if (legacy) {
          localStorage.setItem(this.slotKey(1), legacy);
          raw = legacy;
        }
      }
      if (!raw) return createInitialState();
      return normalizeLoadedState(JSON.parse(raw));
    } catch {
      return createInitialState();
    }
  }

  saveToSlot(slot = this.activeSlot) {
    this.state.lastSavedAt = Date.now();
    if (!this.persist) return { ok: true, savedAt: this.state.lastSavedAt };
    try {
      localStorage.setItem(this.slotKey(slot), JSON.stringify(this.state));
      localStorage.setItem(ACTIVE_SLOT_KEY, String(this.activeSlot));
      return { ok: true, savedAt: this.state.lastSavedAt };
    } catch {
      return { ok: false, msg: '浏览器本地存储不可用或已满。' };
    }
  }

  switchSlot(slot) {
    if (!SAVE_SLOTS.includes(slot)) return { ok: false, msg: '无效存档槽位' };
    this.activeSlot = slot;
    if (this.persist) {
      try {
        localStorage.setItem(ACTIVE_SLOT_KEY, String(slot));
      } catch {
        // ignore
      }
    }
    this.state = this.loadFromSlot(slot);
    this.ensureDailyQuests({ silent: true });
    for (const fn of this.listeners) fn(this.state);
    return { ok: true, msg: `已读取存档槽 ${slot}` };
  }

  deleteSlot(slot) {
    if (!SAVE_SLOTS.includes(slot)) return { ok: false };
    try {
      localStorage.removeItem(this.slotKey(slot));
    } catch {
      // ignore
    }
    if (slot === this.activeSlot) {
      this.state = createInitialState();
      this.emit();
    }
    return { ok: true };
  }

  getSlotSummaries() {
    return SAVE_SLOTS.map((slot) => {
      try {
        const raw = localStorage.getItem(this.slotKey(slot));
        if (!raw) return { slot, empty: true, active: slot === this.activeSlot };
        const parsed = normalizeLoadedState(JSON.parse(raw));
        return {
          slot,
          empty: false,
          active: slot === this.activeSlot,
          waterName: getWaterById(parsed.currentWaterId).name,
          gold: parsed.gold,
          totalCaught: parsed.totalCaught,
          codexCount: Object.keys(parsed.codex).length,
          boatName: (BOATS[parsed.boatLevel] || BOATS[0]).name,
          lastSavedAt: parsed.lastSavedAt,
        };
      } catch {
        return { slot, empty: true, active: slot === this.activeSlot };
      }
    });
  }

  exportSaveJson() {
    this.state.lastSavedAt = Date.now();
    return JSON.stringify(
      {
        game: 'abyssal-cast',
        exportedAt: new Date().toISOString(),
        data: this.state,
      },
      null,
      2
    );
  }

  importSaveJson(text) {
    try {
      const parsed = JSON.parse(text);
      const rawData = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      if (typeof rawData?.gold !== 'number') {
        return { ok: false, msg: '存档格式无效，请确认导入的是本游戏导出的 JSON 文件。' };
      }
      this.state = normalizeLoadedState(rawData);
      this.emit();
      return { ok: true, msg: `存档导入成功！已写入当前槽位 ${this.activeSlot}。` };
    } catch {
      return { ok: false, msg: 'JSON 解析失败，请检查存档文件内容。' };
    }
  }

  resetSave() {
    this.state = createInitialState();
    this.ensureDailyQuests({ silent: true });
    this.emit();
  }

  // ---- Derived gear getters ----
  getRod() {
    return RODS[this.state.rodLevel] || RODS[0];
  }

  getDisplayRod() {
    const lv =
      typeof this.state.equippedRodSkin === 'number' && this.state.equippedRodSkin <= this.state.rodLevel
        ? this.state.equippedRodSkin
        : this.state.rodLevel;
    return RODS[lv] || RODS[0];
  }

  getBoat() {
    return BOATS[this.state.boatLevel] || BOATS[0];
  }

  getDisplayBoat() {
    const lv =
      typeof this.state.equippedBoatSkin === 'number' && this.state.equippedBoatSkin <= this.state.boatLevel
        ? this.state.equippedBoatSkin
        : this.state.boatLevel;
    return BOATS[lv] || BOATS[0];
  }

  equipSkin(kind, level) {
    if (kind === 'boat') {
      if (level < 0 || level > this.state.boatLevel) return { ok: false, msg: '尚未拥有该船只。' };
      this.state.equippedBoatSkin = level;
      this.emit();
      return { ok: true, msg: `已换乘【${BOATS[level].name}】外观（保留最高阶船只性能与海域权限）！` };
    }
    if (kind === 'rod') {
      if (level < 0 || level > this.state.rodLevel) return { ok: false, msg: '尚未拥有该钓竿。' };
      this.state.equippedRodSkin = level;
      this.emit();
      return { ok: true, msg: `已换装【${RODS[level].name}】外观（保留最高阶钓竿拉力）！` };
    }
    return { ok: false, msg: '未知外观类型' };
  }

  getBackpackGear() {
    return BACKPACKS[this.state.backpackLevel] || BACKPACKS[0];
  }

  getStorageGear() {
    return STORAGE_BOXES[this.state.storageLevel] || STORAGE_BOXES[0];
  }

  getCurrentWater() {
    return getWaterById(this.state.currentWaterId);
  }

  getCurrentBait() {
    return getBaitById(this.state.currentBaitId);
  }

  getMaxReachableDepth() {
    const water = this.getCurrentWater();
    const boat = this.getBoat();
    const rod = this.getRod();
    return Math.min(water.maxDepth, boat.maxDepth + rod.maxDepthBonus);
  }

  isWaterUnlocked(waterId) {
    const w = getWaterById(waterId);
    if (!w) return false;
    return this.state.boatLevel >= w.requiredBoatLevel;
  }

  selectWater(waterId) {
    if (!this.isWaterUnlocked(waterId)) return { ok: false, msg: '船只等级不足，请先去阿木船坊升级船只。' };
    this.state.currentWaterId = waterId;
    this.emit();
    return { ok: true };
  }

  selectBait(baitId) {
    if ((this.state.baits[baitId] || 0) <= 0) {
      return { ok: false, msg: '该鱼饵已用完，请回镇找林娘补充。' };
    }
    this.state.currentBaitId = baitId;
    this.emit();
    return { ok: true };
  }

  consumeBait() {
    const id = this.state.currentBaitId;
    if ((this.state.baits[id] || 0) <= 0) {
      const avail = BAITS.find((b) => (this.state.baits[b.id] || 0) > 0);
      if (avail) {
        this.state.currentBaitId = avail.id;
      } else {
        this.state.baits.wheat_bait = 3;
        this.state.currentBaitId = 'wheat_bait';
        this.emit();
        return { usedId: 'wheat_bait', emergencyRefill: true };
      }
    }
    const usedId = this.state.currentBaitId;
    this.state.baits[usedId] = Math.max(0, (this.state.baits[usedId] || 0) - 1);
    if (this.state.baits[usedId] === 0) {
      const nextAvail = BAITS.find((b) => (this.state.baits[b.id] || 0) > 0);
      if (nextAvail) this.state.currentBaitId = nextAvail.id;
    }
    this.emit();
    return { usedId, emergencyRefill: false };
  }

  getAnglerRank() {
    return getAnglerRankInfo(this.state.anglerXp || 0);
  }

  getMaxDurability() {
    const boat = this.getBoat();
    const { current } = this.getAnglerRank();
    return boat.maxDurability + current.durabilityBonus;
  }

  getUnlockedWaterIds() {
    return WATERS.filter((w) => this.state.boatLevel >= w.requiredBoatLevel).map((w) => w.id);
  }

  ensureDailyQuests({ silent = false } = {}) {
    const today = getTodayDateStr();
    if (this.state.dailyDate !== today || !Array.isArray(this.state.dailyQuests) || this.state.dailyQuests.length === 0) {
      this.state.dailyDate = today;
      this.state.dailyQuests = generateDailyCommissions(this.getUnlockedWaterIds());
      if (!silent) this.emit();
      else if (this.persist) this.saveToSlot(this.activeSlot);
    }
  }

  refreshDailyQuests() {
    if ((this.state.effectiveTripsForRefresh || 0) < 2) {
      return { ok: false, msg: `还需完成 ${2 - (this.state.effectiveTripsForRefresh || 0)} 趟有效出航（每趟至少钓起 1 尾鱼）才可免费刷新。` };
    }
    this.state.effectiveTripsForRefresh = 0;
    this.state.dailyDate = getTodayDateStr();
    this.state.dailyQuests = generateDailyCommissions(this.getUnlockedWaterIds());
    this.emit();
    return { ok: true, msg: '青溪悬赏榜已张贴新一轮居民委托！' };
  }

  grantQuestReward(reward) {
    const parts = [];
    if (reward.gold) {
      this.state.gold += reward.gold;
      parts.push(`+${reward.gold} 文`);
    }
    if (reward.baitId && reward.baitQty) {
      this.state.baits[reward.baitId] = (this.state.baits[reward.baitId] || 0) + reward.baitQty;
      parts.push(`${getBaitById(reward.baitId).name}×${reward.baitQty}`);
    }
    if (reward.affinityNpc && reward.affinity) {
      this.state.npcAffinity[reward.affinityNpc] = (this.state.npcAffinity[reward.affinityNpc] || 0) + reward.affinity;
      parts.push(`${getNpcById(reward.affinityNpc).name}好感+${reward.affinity}`);
    }
    if (reward.allAffinity) {
      for (const npc of NPCS) {
        this.state.npcAffinity[npc.id] = (this.state.npcAffinity[npc.id] || 0) + reward.allAffinity;
      }
      parts.push(`全镇好感+${reward.allAffinity}`);
    }
    let rankedUp = null;
    if (reward.xp) {
      const beforeLv = this.getAnglerRank().current.level;
      this.state.anglerXp = (this.state.anglerXp || 0) + reward.xp;
      const after = this.getAnglerRank().current;
      parts.push(`渔心印+${reward.xp}`);
      if (after.level > beforeLv) {
        rankedUp = after;
        // Top up durability bonus on rank up
        this.state.durability = Math.min(this.getMaxDurability(), this.state.durability + 8);
      }
    }
    return { summary: parts.join(' · '), rankedUp };
  }

  hasFishOwned(fishId) {
    // 交付委托自动跳过受保护的异变鱼，也绝不消耗鱼池中的鱼
    return (
      this.state.backpack.some((c) => c.fishId === fishId && !c.protected) ||
      this.state.storage.some((c) => c.fishId === fishId && !c.protected)
    );
  }

  isDailyQuestReady(q) {
    if (!q || q.claimed) return false;
    if (q.type === 'deliver_fish') return this.hasFishOwned(q.fishId);
    return (q.progress || 0) >= q.target;
  }

  claimDailyQuest(questId) {
    const q = (this.state.dailyQuests || []).find((item) => item.id === questId);
    if (!q || q.claimed) return { ok: false, msg: '该委托已领取或不存在。' };
    if (!this.isDailyQuestReady(q)) return { ok: false, msg: '委托条件尚未达成！' };

    if (q.type === 'deliver_fish') {
      // 优先消耗背包未受保护普通鱼，其次存储箱未受保护鱼；绝不误扣受保护异变鱼或池中鱼
      let idx = this.state.backpack.findIndex((c) => c.fishId === q.fishId && !c.protected);
      if (idx !== -1) {
        this.state.backpack.splice(idx, 1);
      } else {
        idx = this.state.storage.findIndex((c) => c.fishId === q.fishId && !c.protected);
        if (idx === -1) return { ok: false, msg: '背包与存储箱中未找到可交付的未保护鲜鱼（异变鱼默认受保护）。' };
        this.state.storage.splice(idx, 1);
      }
      q.progress = 1;
    }

    q.claimed = true;
    const grant = this.grantQuestReward(q.reward);
    this.emit();
    return { ok: true, ...grant };
  }

  claimMilestoneTrial(trialId) {
    if (this.state.claimedTrials[trialId]) return { ok: false, msg: '该试炼奖励已领取。' };
    const trial = MILESTONE_TRIALS.find((t) => t.id === trialId);
    if (!trial) return { ok: false, msg: '未知试炼项。' };
    const { cur, target } = trial.check(this.state);
    if (cur < target) return { ok: false, msg: '试炼尚未达成。' };

    this.state.claimedTrials[trialId] = true;
    const grant = this.grantQuestReward(trial.reward);
    this.emit();
    return { ok: true, ...grant };
  }

  getClaimableQuestCount() {
    this.ensureDailyQuests({ silent: true });
    let count = 0;
    for (const q of this.state.dailyQuests || []) {
      if (this.isDailyQuestReady(q)) count += 1;
    }
    for (const t of MILESTONE_TRIALS) {
      if (!this.state.claimedTrials[t.id]) {
        const { cur, target } = t.check(this.state);
        if (cur >= target) count += 1;
      }
    }
    return count;
  }

  // ---- 山海异珍录（永久记录，出售/赠送/转仓不删除） ----
  ensureVariantCodex() {
    if (!this.state.variantCodex || typeof this.state.variantCodex !== 'object') {
      this.state.variantCodex = {};
    }
    return this.state.variantCodex;
  }

  hasVariantRecord(fishId, variant) {
    if (!isSpecialVariant(variant)) return true;
    return Boolean(this.ensureVariantCodex()[getVariantCodexKey(fishId, variant)]);
  }

  getVariantRecord(fishId, variant) {
    if (!isSpecialVariant(variant)) return null;
    return this.ensureVariantCodex()[getVariantCodexKey(fishId, variant)] || null;
  }

  isVariantInPond(fishId, variant) {
    const v = normalizeVariant(variant);
    return this.ensurePondState().fishes.some((f) => f.fishId === fishId && normalizeVariant(f.variant) === v);
  }

  toggleFishProtection(idOrUid) {
    const loc = this.findFishLocation(idOrUid);
    if (!loc) return { ok: false, msg: '未找到该尾鱼。' };
    const prev = Boolean(loc.item.protected);
    loc.item.protected = !prev;
    const commit = this.commitOrRollback(() => {
      loc.item.protected = prev;
    });
    if (!commit.ok) return commit;
    return {
      ok: true,
      protected: loc.item.protected,
      msg: loc.item.protected ? '已开启保护（防误售、误赠、委托误扣）' : '已解除保护（可出售、赠予或交付）',
    };
  }

  // ---- Catching & Outing ----
  addCatch(fishSpecies, weight, catchDepthM = 0, variant = 'normal') {
    const cleanVariant = normalizeVariant(variant);
    const isVariant = isSpecialVariant(cleanVariant);
    const nowTs = Date.now();
    const caughtWaterId = this.state.currentWaterId || fishSpecies.waterId || 'qingxi';

    // 经济平衡：暂不改变原有售价公式
    const ratio = (weight - fishSpecies.minWeight) / Math.max(0.01, fishSpecies.maxWeight - fishSpecies.minWeight);
    const stars = ratio > 0.82 ? 3 : ratio > 0.42 ? 2 : 1;
    const starMul = stars === 3 ? 1.4 : stars === 2 ? 1.15 : 1.0;
    const price = Math.max(5, Math.round(fishSpecies.basePrice * (0.85 + ratio * 0.45) * starMul));

    const prev = this.state.codex[fishSpecies.id];
    const isNewSpecies = !prev;
    const previousMaxWeight = prev?.maxWeight || 0;
    const isRecordBreak = Boolean(prev && weight > prev.maxWeight);
    const isNewRecord = !prev || weight > prev.maxWeight;
    this.state.codex[fishSpecies.id] = {
      count: (prev?.count || 0) + 1,
      maxWeight: Math.max(prev?.maxWeight || 0, weight),
      bestStars: Math.max(prev?.bestStars || 0, stars),
    };

    // 永久山海异珍录（仅成功结算更新一次，转仓/出售绝不删除或重复累计）
    let isNewVariant = false;
    let isVariantRecordBreak = false;
    if (isVariant) {
      const vc = this.ensureVariantCodex();
      const vKey = getVariantCodexKey(fishSpecies.id, cleanVariant);
      const prevV = vc[vKey];
      isNewVariant = !prevV;
      isVariantRecordBreak = Boolean(prevV && weight > prevV.maxWeight);
      vc[vKey] = {
        fishId: fishSpecies.id,
        variant: cleanVariant,
        firstCaughtAt: prevV?.firstCaughtAt || nowTs,
        firstWaterId: prevV?.firstWaterId || caughtWaterId,
        count: (prevV?.count || 0) + 1,
        maxWeight: Number(Math.max(prevV?.maxWeight || 0, weight).toFixed(2)),
        bestStars: Math.max(prevV?.bestStars || 0, stars),
      };
    }

    this.state.totalCaught += 1;
    this.state.caughtThisTrip = (this.state.caughtThisTrip || 0) + 1;

    const catchItem = {
      uid: nextCatchUid++,
      instanceId: createFishInstanceId(),
      fishId: fishSpecies.id,
      weight: Number(weight.toFixed(2)),
      price,
      stars,
      caughtAt: nowTs,
      caughtWaterId,
      variant: cleanVariant,
      protected: isVariant, // 异变鱼默认受保护
      nickname: '',
    };

    const capacity = this.getBackpackGear().capacity;
    let storedInBackpack = false;
    if (this.state.backpack.length < capacity) {
      this.state.backpack.push(catchItem);
      storedInBackpack = true;
    } else {
      this.state.gold += Math.round(price * 0.4);
    }

    // Advance matching daily commissions automatically
    this.ensureDailyQuests({ silent: true });
    const curWaterId = this.state.currentWaterId;
    for (const q of this.state.dailyQuests || []) {
      if (q.claimed || (q.progress || 0) >= q.target) continue;
      if (q.type === 'catch_water' && curWaterId === q.waterId) {
        q.progress = Math.min(q.target, (q.progress || 0) + 1);
      } else if (q.type === 'catch_weight' && curWaterId === q.waterId && weight >= q.minWeight) {
        q.progress = Math.min(q.target, (q.progress || 0) + 1);
      } else if (q.type === 'catch_deep' && curWaterId === q.waterId && catchDepthM >= q.minDepth) {
        q.progress = Math.min(q.target, (q.progress || 0) + 1);
      } else if (q.type === 'catch_rarity' && q.minRarities?.includes(fishSpecies.rarity)) {
        q.progress = Math.min(q.target, (q.progress || 0) + 1);
      }
    }

    this.emit();
    return {
      catchItem,
      variant: cleanVariant,
      isVariant,
      isNewVariant,
      isVariantRecordBreak,
      isNewSpecies,
      isNewRecord,
      isRecordBreak,
      previousMaxWeight,
      storedInBackpack,
      autoSoldGold: storedInBackpack ? 0 : Math.round(price * 0.4),
    };
  }

  damageDurability(amount) {
    this.state.durability = Math.max(0, Math.round(this.state.durability - amount));
    this.emit();
    return this.state.durability;
  }

  returnToTown({ forcedBySnap = false } = {}) {
    let repairFee = 0;
    if (forcedBySnap) {
      repairFee = Math.min(this.state.gold, 15 + this.state.boatLevel * 12);
      this.state.gold -= repairFee;
    }
    this.state.durability = this.getMaxDurability();
    this.state.tripCount += 1;
    // Count effective outing toward free daily-quest refresh only if at least 1 fish was caught!
    if ((this.state.caughtThisTrip || 0) >= 1) {
      this.state.effectiveTripsForRefresh = Math.min(2, (this.state.effectiveTripsForRefresh || 0) + 1);
    }
    this.state.caughtThisTrip = 0;
    for (const npc of NPCS) {
      this.state.npcChattedThisTrip[npc.id] = false;
    }
    this.ensureDailyQuests({ silent: true });
    this.emit();
    return { repairFee };
  }

  // ---- Town Economy ----
  getNpcPrice(npcId, basePrice) {
    const aff = this.state.npcAffinity[npcId] || 0;
    return getDiscountedPrice(basePrice, aff);
  }

  getNpcAffinityInfo(npcId) {
    const aff = this.state.npcAffinity[npcId] || 0;
    const { current, next } = getAffinityTier(aff);
    return { affinity: aff, current, next };
  }

  chatWithNpc(npcId) {
    const npc = getNpcById(npcId);
    const idx = this.state.npcChatIndex[npcId] || 0;
    let line = npc.chats[idx % npc.chats.length];

    // V5 隐藏奇遇「老树下的传说」：林娘传闻联动（用既有鱼谱记录切换对白，无新货币或强制任务）
    if (npcId === 'linniang') {
      if (!this.state.uiFlags) this.state.uiFlags = {};
      const hasCaughtBoss = Boolean(this.state.codex?.[LUHUA_LEGEND_CONFIG.bossSpeciesId]);
      const luhuaUnlocked = this.state.boatLevel >= 1 || this.state.currentWaterId === 'luhua';
      if (hasCaughtBoss && !this.state.uiFlags.luhuaLegendAfterHeard) {
        line = LUHUA_LEGEND_CONFIG.linniangAfterCatch;
        this.state.uiFlags.luhuaLegendAfterHeard = true;
      } else if (luhuaUnlocked && !hasCaughtBoss && !this.state.uiFlags.luhuaLegendClueHeard) {
        line = LUHUA_LEGEND_CONFIG.linniangClue;
        this.state.uiFlags.luhuaLegendClueHeard = true;
      } else {
        this.state.npcChatIndex[npcId] = idx + 1;
      }
    } else {
      this.state.npcChatIndex[npcId] = idx + 1;
    }

    let gain = 0;
    if (!this.state.npcChattedThisTrip[npcId]) {
      gain = 12;
      this.state.npcAffinity[npcId] = (this.state.npcAffinity[npcId] || 0) + gain;
      this.state.npcChattedThisTrip[npcId] = true;
    }
    this.emit();
    return { line, gain, alreadyChatted: gain === 0 };
  }

  giftFishToNpc(npcId, catchUid, source = 'backpack') {
    const list = source === 'storage' ? this.state.storage : this.state.backpack;
    const index = list.findIndex((c) => this.matchFishItem(c, catchUid));
    if (index === -1) return { ok: false, msg: '未找到该尾鲜鱼。' };

    const item = list[index];
    if (item.protected) {
      return { ok: false, protectedBlocked: true, msg: '该异变鱼受保护，请先在小院背箱解除保护后再赠予。' };
    }
    const fish = getFishById(item.fishId);
    const npc = getNpcById(npcId);
    list.splice(index, 1);

    const loved = npc.favoriteFishIds.includes(item.fishId);
    const rarityGain =
      fish?.rarity === 'secret'
        ? 75
        : fish?.rarity === 'mythic'
          ? 65
          : fish?.rarity === 'boss'
            ? 42
            : fish?.rarity === 'rare'
              ? 26
              : fish?.rarity === 'uncommon'
                ? 18
                : 12;
    const gain = loved ? Math.round(rarityGain * 1.5) : rarityGain;

    this.state.npcAffinity[npcId] = (this.state.npcAffinity[npcId] || 0) + gain;
    this.emit();
    return {
      ok: true,
      loved,
      gain,
      reply: loved ? npc.giftThanks.loved : npc.giftThanks.normal,
      fishName: fish?.name || '鲜鱼',
    };
  }

  sellCatch(catchUid, source = 'backpack') {
    const list = source === 'storage' ? this.state.storage : this.state.backpack;
    const index = list.findIndex((c) => this.matchFishItem(c, catchUid));
    if (index === -1) return { ok: false, earned: 0, msg: '未找到该尾鲜鱼。' };
    if (list[index].protected) {
      return {
        ok: false,
        earned: 0,
        protectedBlocked: true,
        msg: '该异变鱼受保护，请先点「解保」后再售出。',
      };
    }
    const [item] = list.splice(index, 1);
    const linTier = getAffinityTier(this.state.npcAffinity.linniang || 0).current;
    const bonusMul = 1 + linTier.discount * 0.75;
    const earned = Math.round(item.price * bonusMul);
    this.state.gold += earned;
    this.emit();
    return { ok: true, earned };
  }

  sellAllBackpack() {
    if (this.state.backpack.length === 0) return { ok: false, count: 0, earned: 0, skippedProtected: 0 };
    const linTier = getAffinityTier(this.state.npcAffinity.linniang || 0).current;
    const bonusMul = 1 + linTier.discount * 0.75;

    const kept = [];
    let earned = 0;
    let count = 0;
    let skippedProtected = 0;
    for (const item of this.state.backpack) {
      if (item.protected) {
        kept.push(item);
        skippedProtected += 1;
      } else {
        earned += Math.round(item.price * bonusMul);
        count += 1;
      }
    }
    if (count === 0) {
      return {
        ok: false,
        count: 0,
        earned: 0,
        skippedProtected,
        msg: `鱼护中 ${skippedProtected} 尾均为受保护的异变鱼，已自动保留。`,
      };
    }
    this.state.backpack = kept;
    this.state.gold += earned;
    this.emit();
    return { ok: true, count, earned, skippedProtected };
  }

  // ---- 事务提交与失败回滚（确保三仓移动与同步保存强一致） ----
  commitOrRollback(rollbackFn) {
    if (this.persist) {
      const saveRes = this.saveToSlot(this.activeSlot);
      if (!saveRes.ok) {
        rollbackFn?.();
        return { ok: false, msg: saveRes.msg || '存档写入失败，已自动回滚本次移动。' };
      }
    }
    for (const fn of this.listeners) {
      fn(this.state);
    }
    return { ok: true };
  }

  ensurePondState() {
    if (!this.state.pond || typeof this.state.pond !== 'object') {
      this.state.pond = createDefaultPondState();
    }
    const pond = this.state.pond;
    if (!Array.isArray(pond.fishes)) {
      pond.fishes = [];
    }
    pond.level = Math.max(0, Math.min(MAX_POND_LEVEL, Math.floor(Number(pond.level) || 0)));
    if (pond.unlockedDecors?.pond_lamp && pond.level < 1) {
      pond.level = 1;
      if (pond.sceneLevel === undefined || pond.sceneLevel === null || pond.sceneLevel === 0) {
        pond.sceneLevel = 1;
      }
      if (typeof pond.lampExpandNoticed !== 'boolean') {
        pond.lampExpandNoticed = false;
      }
    }
    if (pond.sceneLevel === undefined || pond.sceneLevel === null || !Number.isFinite(Number(pond.sceneLevel))) {
      pond.sceneLevel = pond.level;
    } else {
      pond.sceneLevel = Math.max(0, Math.min(pond.level, Math.floor(Number(pond.sceneLevel))));
    }
    if (typeof pond.lampExpandNoticed !== 'boolean') {
      pond.lampExpandNoticed = pond.level >= 1;
    }
    return pond;
  }

  getPondState() {
    return this.ensurePondState();
  }

  getPondTierInfo() {
    return getPondTier(this.ensurePondState().level);
  }

  getNextPondTierInfo() {
    return getNextPondTier(this.ensurePondState().level);
  }

  getPondSceneLevel() {
    return this.ensurePondState().sceneLevel;
  }

  getPondSceneTierInfo() {
    return getPondTier(this.getPondSceneLevel());
  }

  getPondCapacity() {
    return this.getPondTierInfo().capacity;
  }

  getDiscoveredSpeciesCount() {
    return Object.keys(this.state.codex || {}).length;
  }

  /** 若旧档补发了点灯扩容且尚未弹出首次提示，消费一次提示标记 */
  consumePondLampExpandNotice() {
    const pond = this.ensurePondState();
    if (pond.level >= 1 && pond.unlockedDecors?.pond_lamp && !pond.lampExpandNoticed) {
      pond.lampExpandNoticed = true;
      if (this.persist) {
        this.saveToSlot(this.activeSlot);
      }
      return true;
    }
    return false;
  }

  /** 校验庭院下一级扩建条件（供预览弹窗与确认重验复用） */
  checkPondUpgradeStatus(expectedNextLevel = null) {
    const pond = this.ensurePondState();
    const curLevel = pond.level;
    const nextLevel = curLevel + 1;
    const nextTier = POND_TIERS[nextLevel] || null;
    const curTier = getPondTier(curLevel);
    const speciesHave = this.getDiscoveredSpeciesCount();
    const distinctInPond = new Set(pond.fishes.map((f) => f.fishId)).size;

    if (!nextTier) {
      return {
        canUpgrade: false,
        code: 'MAX_LEVEL',
        curTier,
        nextTier: null,
        speciesHave,
        speciesNeed: 0,
        speciesShort: 0,
        cost: 0,
        goldHave: this.state.gold,
        goldShort: 0,
        distinctInPond,
        msg: '青溪别院已达满级【蓬莱仙境】（20 尾）。',
      };
    }

    if (expectedNextLevel != null && Number(expectedNextLevel) !== nextLevel) {
      return {
        canUpgrade: false,
        code: 'LEVEL_MISMATCH',
        curTier,
        nextTier,
        speciesHave,
        speciesNeed: nextTier.species || 0,
        speciesShort: Math.max(0, (nextTier.species || 0) - speciesHave),
        cost: nextTier.cost || 0,
        goldHave: this.state.gold,
        goldShort: Math.max(0, (nextTier.cost || 0) - this.state.gold),
        distinctInPond,
        msg: '庭院等级状态已变更，请重新核对后再操作。',
      };
    }

    if (nextTier.requiresLampUnlocked) {
      return {
        canUpgrade: false,
        code: 'REQUIRES_LAMP',
        curTier,
        nextTier,
        speciesHave,
        speciesNeed: 0,
        speciesShort: 0,
        cost: 0,
        goldHave: this.state.gold,
        goldShort: 0,
        distinctInPond,
        msg: `需三种不同鱼类同池点亮苔石古灯后免费扩建至 ${nextTier.capacity} 尾（当前 ${distinctInPond}/3 种）。`,
      };
    }

    const speciesNeed = nextTier.species || 0;
    const speciesShort = Math.max(0, speciesNeed - speciesHave);
    const cost = nextTier.cost || 0;
    const goldShort = Math.max(0, cost - this.state.gold);

    if (speciesShort > 0) {
      return {
        canUpgrade: false,
        code: 'INSUFFICIENT_SPECIES',
        curTier,
        nextTier,
        speciesHave,
        speciesNeed,
        speciesShort,
        cost,
        goldHave: this.state.gold,
        goldShort,
        distinctInPond,
        msg: `鱼谱物种尚缺 ${speciesShort} 种（已收录 ${speciesHave}/${speciesNeed} 种）。`,
      };
    }
    if (goldShort > 0) {
      return {
        canUpgrade: false,
        code: 'INSUFFICIENT_GOLD',
        curTier,
        nextTier,
        speciesHave,
        speciesNeed,
        speciesShort,
        cost,
        goldHave: this.state.gold,
        goldShort,
        distinctInPond,
        msg: `铜钱不足，扩建【${nextTier.name}】需 ${cost} 文（尚缺 ${goldShort} 文）。`,
      };
    }

    return {
      canUpgrade: true,
      code: 'OK',
      curTier,
      nextTier,
      speciesHave,
      speciesNeed,
      speciesShort: 0,
      cost,
      goldHave: this.state.gold,
      goldShort: 0,
      distinctInPond,
      msg: '条件齐备，可立即扩建。',
    };
  }

  /**
   * 原子执行庭院扩建（Lv.1->Lv.2->Lv.3->Lv.4）：
   * - 防连点锁 + 预期等级重验 + 物种与余额重验；
   * - 扣款、等级永久扩容、默认切换至新景在同一笔原子存档中完成；
   * - 写入失败完整回滚。
   */
  upgradePond(expectedNextLevel = null) {
    if (this._pondUpgradeLock) {
      return { ok: false, code: 'BUSY', msg: '正在处理扩建，请稍候。' };
    }
    this._pondUpgradeLock = true;
    try {
      const check = this.checkPondUpgradeStatus(expectedNextLevel);
      if (!check.canUpgrade) {
        return { ok: false, code: check.code, msg: check.msg };
      }

      const pond = this.ensurePondState();
      const nextTier = check.nextTier;
      const prevGold = this.state.gold;
      const prevLevel = pond.level;
      const prevSceneLevel = pond.sceneLevel;
      const prevNoticed = pond.lampExpandNoticed;

      this.state.gold -= nextTier.cost;
      pond.level = nextTier.level;
      pond.sceneLevel = nextTier.level; // 升级默认展示新景
      pond.lampExpandNoticed = true;

      const commit = this.commitOrRollback(() => {
        this.state.gold = prevGold;
        pond.level = prevLevel;
        pond.sceneLevel = prevSceneLevel;
        pond.lampExpandNoticed = prevNoticed;
      });
      if (!commit.ok) return { ok: false, code: 'SAVE_FAILED', msg: commit.msg };

      return {
        ok: true,
        tier: nextTier,
        goldAfter: this.state.gold,
        msg: `别院已扩建为【${nextTier.name}】，容鱼上限永久升至 ${nextTier.capacity} 尾！`,
      };
    } finally {
      this._pondUpgradeLock = false;
    }
  }

  /**
   * 免费切换庭院外观（仅修改 sceneLevel，绝不改变等级与容鱼上限）
   */
  setPondSceneLevel(targetLevel) {
    const pond = this.ensurePondState();
    const lv = Math.floor(Number(targetLevel));
    if (!Number.isFinite(lv) || lv < 0 || lv > pond.level) {
      return { ok: false, code: 'LOCKED_SCENE', msg: '该庭院景致尚未解锁。' };
    }
    if (pond.sceneLevel === lv) {
      return { ok: true, sceneLevel: lv, tier: getPondTier(lv), unchanged: true };
    }
    const prevSceneLevel = pond.sceneLevel;
    pond.sceneLevel = lv;
    const commit = this.commitOrRollback(() => {
      pond.sceneLevel = prevSceneLevel;
    });
    if (!commit.ok) return { ok: false, code: 'SAVE_FAILED', msg: commit.msg };
    return {
      ok: true,
      sceneLevel: lv,
      tier: getPondTier(lv),
      msg: `已切换庭院景致为【${getPondTier(lv).name}】（容量仍为 ${this.getPondCapacity()} 尾）。`,
    };
  }

  matchFishItem(item, idOrUid) {
    if (!item) return false;
    if (typeof idOrUid === 'string') return item.instanceId === idOrUid || String(item.uid) === idOrUid;
    return item.uid === idOrUid;
  }

  findFishLocation(idOrUid) {
    const bpIdx = this.state.backpack.findIndex((c) => this.matchFishItem(c, idOrUid));
    if (bpIdx !== -1) return { source: 'backpack', index: bpIdx, item: this.state.backpack[bpIdx] };
    const stIdx = this.state.storage.findIndex((c) => this.matchFishItem(c, idOrUid));
    if (stIdx !== -1) return { source: 'storage', index: stIdx, item: this.state.storage[stIdx] };
    const pond = this.ensurePondState();
    const pIdx = pond.fishes.findIndex((c) => this.matchFishItem(c, idOrUid));
    if (pIdx !== -1) return { source: 'pond', index: pIdx, item: pond.fishes[pIdx] };
    return null;
  }

  /**
   * 原子将鱼从背包或存储箱移入青溪别院活水鱼池。
   * - 满池不自动替换，直接拒绝；
   * - 严格保持三仓唯一性，防止连点重复写入；
   * - 自动检测首次入池解锁荷花、三种不同鱼类同池解锁石灯；
   * - 同步保存失败自动回滚。
   */
  moveFishToPond(idOrUid, preferredSource = null) {
    const pond = this.ensurePondState();
    const cap = this.getPondCapacity();

    if (pond.fishes.some((c) => this.matchFishItem(c, idOrUid))) {
      return { ok: false, code: 'ALREADY_IN_POND', msg: '这尾鱼已在青溪别院鱼池中游弋。' };
    }
    if (pond.fishes.length >= cap) {
      return { ok: false, code: 'POND_FULL', msg: `别院鱼池已满（${pond.fishes.length}/${cap} 尾），请先移回一尾至背箱。` };
    }

    let source = null;
    let list = null;
    let idx = -1;
    if (preferredSource === 'backpack' || preferredSource === 'storage') {
      const candidate = preferredSource === 'storage' ? this.state.storage : this.state.backpack;
      const found = candidate.findIndex((c) => this.matchFishItem(c, idOrUid));
      if (found !== -1) {
        source = preferredSource;
        list = candidate;
        idx = found;
      }
    }
    if (idx === -1) {
      const loc = this.findFishLocation(idOrUid);
      if (!loc || loc.source === 'pond') {
        return { ok: false, code: 'NOT_FOUND', msg: '未在鱼护或背箱中找到该尾鱼。' };
      }
      source = loc.source;
      list = source === 'storage' ? this.state.storage : this.state.backpack;
      idx = loc.index;
    }

    // 快照以供失败回滚
    const prevSourceList = [...list];
    const prevPondFishes = [...pond.fishes];
    const prevUnlocked = { ...pond.unlockedDecors };
    const prevActive = { ...pond.activeDecors };
    const prevTotalPlaced = pond.totalPlacedEver || 0;
    const prevLevel = pond.level;
    const prevSceneLevel = pond.sceneLevel;
    const prevLampExpandNoticed = pond.lampExpandNoticed;

    const [item] = list.splice(idx, 1);
    // 再次校验实例 ID 唯一性
    if (pond.fishes.some((f) => f.instanceId === item.instanceId)) {
      list.splice(idx, 0, item);
      return { ok: false, code: 'DUPLICATE', msg: '该尾鱼已在池中。' };
    }

    pond.fishes.push(item);
    pond.totalPlacedEver = prevTotalPlaced + 1;

    const newlyUnlockedDecors = [];
    if (!pond.unlockedDecors.pond_lotus) {
      pond.unlockedDecors.pond_lotus = true;
      pond.activeDecors.pond_lotus = true;
      newlyUnlockedDecors.push('pond_lotus');
    }
    // 严格按 speciesId (fishId) 去重计种，同种异变不重复计种
    const distinctSpecies = new Set(pond.fishes.map((f) => f.fishId)).size;
    let autoExpandedToLv1 = false;
    if (distinctSpecies >= 3) {
      if (!pond.unlockedDecors.pond_lamp) {
        pond.unlockedDecors.pond_lamp = true;
        pond.activeDecors.pond_lamp = true;
        newlyUnlockedDecors.push('pond_lamp');
      }
      if (pond.level < 1) {
        pond.level = 1;
        pond.sceneLevel = 1;
        pond.lampExpandNoticed = true;
        autoExpandedToLv1 = true;
      }
    }

    const commit = this.commitOrRollback(() => {
      if (source === 'storage') this.state.storage = prevSourceList;
      else this.state.backpack = prevSourceList;
      pond.fishes = prevPondFishes;
      pond.unlockedDecors = prevUnlocked;
      pond.activeDecors = prevActive;
      pond.totalPlacedEver = prevTotalPlaced;
      pond.level = prevLevel;
      pond.sceneLevel = prevSceneLevel;
      pond.lampExpandNoticed = prevLampExpandNoticed;
    });
    if (!commit.ok) return commit;

    return {
      ok: true,
      item,
      fromSource: source,
      newlyUnlockedDecors,
      autoExpandedToLv1,
      pondLevel: pond.level,
      sceneLevel: pond.sceneLevel,
      pondCount: pond.fishes.length,
      pondCapacity: this.getPondCapacity(),
    };
  }

  /**
   * 原子将鱼从青溪别院鱼池移回背箱（默认 storage）或鱼护（backpack）。
   * 满箱拒绝，同步保存失败自动回滚。
   */
  moveFishFromPond(idOrUid, targetSource = 'storage') {
    const pond = this.ensurePondState();
    const idx = pond.fishes.findIndex((c) => this.matchFishItem(c, idOrUid));
    if (idx === -1) {
      return { ok: false, code: 'NOT_FOUND', msg: '鱼池中未找到该尾鱼。' };
    }

    const toStorage = targetSource !== 'backpack';
    const targetList = toStorage ? this.state.storage : this.state.backpack;
    const cap = toStorage ? this.getStorageGear().capacity : this.getBackpackGear().capacity;
    if (targetList.length >= cap) {
      return {
        ok: false,
        code: toStorage ? 'STORAGE_FULL' : 'BACKPACK_FULL',
        msg: toStorage
          ? '小院存储箱已满，请先清理或找阿木扩建存储箱。'
          : '随身鱼护已满，请先清理或找老鲁升级鱼护。',
      };
    }

    const prevPondFishes = [...pond.fishes];
    const prevTargetList = [...targetList];

    const [item] = pond.fishes.splice(idx, 1);
    if (targetList.some((c) => c.instanceId === item.instanceId)) {
      pond.fishes = prevPondFishes;
      return { ok: false, code: 'DUPLICATE', msg: '目标仓库已存在该尾鱼。' };
    }
    targetList.push(item);

    const commit = this.commitOrRollback(() => {
      pond.fishes = prevPondFishes;
      if (toStorage) this.state.storage = prevTargetList;
      else this.state.backpack = prevTargetList;
    });
    if (!commit.ok) return commit;

    return { ok: true, item, targetSource: toStorage ? 'storage' : 'backpack' };
  }

  renamePondFish(idOrUid, rawNickname) {
    const pond = this.ensurePondState();
    const item = pond.fishes.find((c) => this.matchFishItem(c, idOrUid));
    if (!item) return { ok: false, msg: '未找到池中该尾鱼。' };
    const clean = String(rawNickname || '')
      .replace(/[\r\n\t]/g, ' ')
      .trim()
      .slice(0, 10);
    const prev = item.nickname || '';
    item.nickname = clean;
    const commit = this.commitOrRollback(() => {
      item.nickname = prev;
    });
    if (!commit.ok) return commit;
    return { ok: true, nickname: clean, item };
  }

  togglePondDecor(decorId) {
    const pond = this.ensurePondState();
    if (!pond.unlockedDecors?.[decorId]) {
      return { ok: false, msg: '该庭院摆件尚未解锁。' };
    }
    const prev = Boolean(pond.activeDecors[decorId]);
    pond.activeDecors[decorId] = !prev;
    const commit = this.commitOrRollback(() => {
      pond.activeDecors[decorId] = prev;
    });
    if (!commit.ok) return commit;
    return { ok: true, active: pond.activeDecors[decorId] };
  }

  moveToStorage(catchUid) {
    if (this.state.storage.length >= this.getStorageGear().capacity) {
      return { ok: false, msg: '小院存储箱已满，可去阿木船坊扩建存储箱。' };
    }
    const idx = this.state.backpack.findIndex((c) => this.matchFishItem(c, catchUid));
    if (idx === -1) return { ok: false, msg: '随身鱼护中未找到该鱼。' };
    const prevBp = [...this.state.backpack];
    const prevSt = [...this.state.storage];
    const [item] = this.state.backpack.splice(idx, 1);
    if (this.state.storage.some((c) => c.instanceId === item.instanceId)) {
      this.state.backpack = prevBp;
      return { ok: false, msg: '存储箱中已存在该尾鱼。' };
    }
    this.state.storage.push(item);
    return this.commitOrRollback(() => {
      this.state.backpack = prevBp;
      this.state.storage = prevSt;
    });
  }

  moveToBackpack(catchUid) {
    if (this.state.backpack.length >= this.getBackpackGear().capacity) {
      return { ok: false, msg: '随身鱼护已满，请先清理或找老鲁升级鱼护。' };
    }
    const idx = this.state.storage.findIndex((c) => this.matchFishItem(c, catchUid));
    if (idx === -1) return { ok: false, msg: '存储箱中未找到该鱼。' };
    const prevBp = [...this.state.backpack];
    const prevSt = [...this.state.storage];
    const [item] = this.state.storage.splice(idx, 1);
    if (this.state.backpack.some((c) => c.instanceId === item.instanceId)) {
      this.state.storage = prevSt;
      return { ok: false, msg: '随身鱼护中已存在该尾鱼。' };
    }
    this.state.backpack.push(item);
    return this.commitOrRollback(() => {
      this.state.backpack = prevBp;
      this.state.storage = prevSt;
    });
  }

  buyBait(baitId) {
    const bait = getBaitById(baitId);
    const price = this.getNpcPrice('linniang', bait.price);
    if (this.state.gold < price) return { ok: false, msg: '铜钱不足！' };
    this.state.gold -= price;
    this.state.baits[bait.id] = (this.state.baits[bait.id] || 0) + bait.bundle;
    this.state.npcAffinity.linniang = (this.state.npcAffinity.linniang || 0) + 2;
    this.emit();
    return { ok: true, msg: `购入 ${bait.name} ×${bait.bundle}（林娘好感 +2）` };
  }

  buyUpgrade(kind) {
    const map = {
      rod: { list: RODS, key: 'rodLevel', npc: 'laolu' },
      backpack: { list: BACKPACKS, key: 'backpackLevel', npc: 'laolu' },
      boat: { list: BOATS, key: 'boatLevel', npc: 'amu' },
      storage: { list: STORAGE_BOXES, key: 'storageLevel', npc: 'amu' },
    };
    const cfg = map[kind];
    if (!cfg) return { ok: false, msg: '未知升级项' };
    const nextLevel = this.state[cfg.key] + 1;
    const nextItem = cfg.list[nextLevel];
    if (!nextItem) return { ok: false, msg: '已达最高神匠阶位！' };

    const price = this.getNpcPrice(cfg.npc, nextItem.price);
    if (this.state.gold < price) return { ok: false, msg: `铜钱不足，还差 ${price - this.state.gold} 文。` };

    this.state.gold -= price;
    this.state[cfg.key] = nextLevel;
    if (kind === 'boat') {
      this.state.equippedBoatSkin = null;
      this.state.durability = this.getMaxDurability();
    } else if (kind === 'rod') {
      this.state.equippedRodSkin = null;
    }
    this.state.npcAffinity[cfg.npc] = (this.state.npcAffinity[cfg.npc] || 0) + 8;
    this.emit();
    return { ok: true, item: nextItem, msg: `换装【${nextItem.name}】成功！（掌柜好感 +8）` };
  }

  toggleMute() {
    this.state.muted = !this.state.muted;
    this.emit();
    return this.state.muted;
  }

  setQuickResultMode(enabled) {
    this.state.quickResultMode = Boolean(enabled);
    this.emit();
    return this.state.quickResultMode;
  }

  dismissPanoramaTip() {
    if (!this.state.uiFlags) this.state.uiFlags = { panoramaTipDismissed: false, guideCollapsed: false };
    this.state.uiFlags.panoramaTipDismissed = true;
    this.emit();
  }

  toggleGuideCollapsed() {
    if (!this.state.uiFlags) this.state.uiFlags = { panoramaTipDismissed: false, guideCollapsed: false };
    this.state.uiFlags.guideCollapsed = !this.state.uiFlags.guideCollapsed;
    this.emit();
    return this.state.uiFlags.guideCollapsed;
  }

  /**
   * 单条可折叠新手目标（完全基于既有数据推导，零货币奖励；石灯已解锁视为全部完成，老档不强迫重做）
   */
  getNoviceGuideTarget() {
    const pond = this.ensurePondState();
    if (pond.unlockedDecors?.pond_lamp) return null;

    const totalCaught = Number(this.state.totalCaught) || Object.keys(this.state.codex || {}).length;
    if (totalCaught <= 0) {
      return {
        step: 1,
        title: '首竿试水',
        desc: '点底轮抛竿入水，钓起第一尾青溪游鱼。',
      };
    }

    if (!pond.unlockedDecors?.pond_lotus && pond.fishes.length === 0) {
      return {
        step: 2,
        title: '初辟别院',
        desc: '将一尾鱼收入青溪别院，解锁庭院初绽荷花。',
      };
    }

    const cap = this.getPondCapacity();
    const distinct = new Set(pond.fishes.map((f) => f.fishId)).size;
    if (pond.fishes.length >= cap && distinct < 3) {
      return {
        step: 3,
        title: '点亮古灯',
        desc: `鱼池已满且含同种鱼（${distinct}/3种），请先移回一尾至背箱，再换不同鱼类入池。`,
      };
    }
    return {
      step: 3,
      title: '点亮古灯',
      desc: `令三种不同鱼类同池游弋（当前 ${distinct}/3 种，同种不重复计）。`,
    };
  }
}
