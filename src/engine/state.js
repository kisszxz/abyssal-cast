import { RODS, BOATS, BACKPACKS, STORAGE_BOXES, BAITS, getBaitById } from '../config/items.js';
import { NPCS, getAffinityTier, getDiscountedPrice, getNpcById } from '../config/npcs.js';
import { WATERS, getWaterById } from '../config/waters.js';
import { getFishById } from '../config/fish.js';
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

export function createInitialState() {
  return {
    version: 3,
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
    codex: {},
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
    lastSavedAt: Date.now(),
  };
}

function normalizeLoadedState(parsed) {
  const fallback = createInitialState();
  if (!parsed || typeof parsed !== 'object') return fallback;
  const merged = {
    ...fallback,
    ...parsed,
    version: 3,
    baits: { ...fallback.baits, ...(parsed.baits || {}) },
    npcAffinity: { ...fallback.npcAffinity, ...(parsed.npcAffinity || {}) },
    npcChattedThisTrip: { ...fallback.npcChattedThisTrip, ...(parsed.npcChattedThisTrip || {}) },
    npcChatIndex: { ...fallback.npcChatIndex, ...(parsed.npcChatIndex || {}) },
    codex: parsed.codex && typeof parsed.codex === 'object' ? parsed.codex : {},
    claimedTrials: parsed.claimedTrials && typeof parsed.claimedTrials === 'object' ? parsed.claimedTrials : {},
    dailyQuests: Array.isArray(parsed.dailyQuests) ? parsed.dailyQuests : [],
    backpack: Array.isArray(parsed.backpack) ? parsed.backpack : [],
    storage: Array.isArray(parsed.storage) ? parsed.storage : [],
    lastSavedAt: parsed.lastSavedAt || Date.now(),
  };
  const allIds = [...merged.backpack, ...merged.storage].map((c) => Number(c.uid) || 0);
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
    return (
      this.state.backpack.some((c) => c.fishId === fishId) ||
      this.state.storage.some((c) => c.fishId === fishId)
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
      // Prefer consuming from backpack first, then storage box
      let idx = this.state.backpack.findIndex((c) => c.fishId === q.fishId);
      if (idx !== -1) {
        this.state.backpack.splice(idx, 1);
      } else {
        idx = this.state.storage.findIndex((c) => c.fishId === q.fishId);
        if (idx === -1) return { ok: false, msg: '背包与存储箱中未找到指定鲜鱼。' };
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

  // ---- Catching & Outing ----
  addCatch(fishSpecies, weight, catchDepthM = 0) {
    const ratio = (weight - fishSpecies.minWeight) / Math.max(0.01, fishSpecies.maxWeight - fishSpecies.minWeight);
    const stars = ratio > 0.82 ? 3 : ratio > 0.42 ? 2 : 1;
    const starMul = stars === 3 ? 1.4 : stars === 2 ? 1.15 : 1.0;
    const price = Math.max(5, Math.round(fishSpecies.basePrice * (0.85 + ratio * 0.45) * starMul));

    const prev = this.state.codex[fishSpecies.id];
    const isNewSpecies = !prev;
    const isNewRecord = !prev || weight > prev.maxWeight;
    this.state.codex[fishSpecies.id] = {
      count: (prev?.count || 0) + 1,
      maxWeight: Math.max(prev?.maxWeight || 0, weight),
      bestStars: Math.max(prev?.bestStars || 0, stars),
    };
    this.state.totalCaught += 1;
    this.state.caughtThisTrip = (this.state.caughtThisTrip || 0) + 1;

    const catchItem = {
      uid: nextCatchUid++,
      fishId: fishSpecies.id,
      weight: Number(weight.toFixed(2)),
      price,
      stars,
      caughtAt: Date.now(),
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
      isNewSpecies,
      isNewRecord,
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
    const line = npc.chats[idx % npc.chats.length];
    this.state.npcChatIndex[npcId] = idx + 1;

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
    const index = list.findIndex((c) => c.uid === catchUid);
    if (index === -1) return { ok: false, msg: '未找到该尾鲜鱼。' };

    const item = list[index];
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
    const index = list.findIndex((c) => c.uid === catchUid);
    if (index === -1) return { ok: false, earned: 0 };
    const [item] = list.splice(index, 1);
    const linTier = getAffinityTier(this.state.npcAffinity.linniang || 0).current;
    const bonusMul = 1 + linTier.discount * 0.75;
    const earned = Math.round(item.price * bonusMul);
    this.state.gold += earned;
    this.emit();
    return { ok: true, earned };
  }

  sellAllBackpack() {
    if (this.state.backpack.length === 0) return { ok: false, count: 0, earned: 0 };
    const linTier = getAffinityTier(this.state.npcAffinity.linniang || 0).current;
    const bonusMul = 1 + linTier.discount * 0.75;
    let earned = 0;
    const count = this.state.backpack.length;
    for (const item of this.state.backpack) {
      earned += Math.round(item.price * bonusMul);
    }
    this.state.backpack = [];
    this.state.gold += earned;
    this.emit();
    return { ok: true, count, earned };
  }

  moveToStorage(catchUid) {
    if (this.state.storage.length >= this.getStorageGear().capacity) {
      return { ok: false, msg: '镇上存储箱已满，可去阿木船坊扩建存储箱。' };
    }
    const idx = this.state.backpack.findIndex((c) => c.uid === catchUid);
    if (idx === -1) return { ok: false, msg: '背包中未找到该鱼。' };
    const [item] = this.state.backpack.splice(idx, 1);
    this.state.storage.push(item);
    this.emit();
    return { ok: true };
  }

  moveToBackpack(catchUid) {
    if (this.state.backpack.length >= this.getBackpackGear().capacity) {
      return { ok: false, msg: '随身背包已满，请先清理或找老鲁升级背包。' };
    }
    const idx = this.state.storage.findIndex((c) => c.uid === catchUid);
    if (idx === -1) return { ok: false, msg: '存储箱中未找到该鱼。' };
    const [item] = this.state.storage.splice(idx, 1);
    this.state.backpack.push(item);
    this.emit();
    return { ok: true };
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
}
