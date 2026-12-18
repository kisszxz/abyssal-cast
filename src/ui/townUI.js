import { RODS, BOATS, BACKPACKS, STORAGE_BOXES, BAITS, getBaitById } from '../config/items.js';
import { NPCS, getAffinityTier, getNpcById } from '../config/npcs.js';
import { WATERS, getWaterById } from '../config/waters.js';
import { FISH_SPECIES, RARITY_META, getFishById } from '../config/fish.js';
import { MILESTONE_TRIALS } from '../config/quests.js';
import { ART_ASSETS } from '../config/artAssets.js';
import {
  SPECIAL_VARIANT_IDS,
  KOI_EXCLUSIVE_SPECIES,
  isSpecialVariant,
  getVariantMeta,
  getVariantCodexKey,
  resolveExclusiveSkin,
} from '../config/variants.js';
import { tuning, DEFAULT_TUNING, resetTuning } from '../config/tuning.js';
import { getFishIllustrationUrl } from '../render/fishArtist.js';
import {
  getFishSpriteUrl,
  getVariantFishThumbUrl,
  preloadTownScene,
  loadTownZones,
} from '../render/assetLoader.js';
import { ICONS, baitGlyphSvg } from './icons.js';

function formatTime(ts) {
  if (!ts) return '未保存';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export class TownUIController {
  constructor(stateManager, audio, callbacks) {
    this.sm = stateManager;
    this.audio = audio;
    this.callbacks = callbacks;

    // 'scene' 为青溪古镇全景实景视图；其余复用原有面板
    this.activeTab = 'scene'; // scene | shops | quests | bags | codex | map
    this.selectedNpcId = 'laolu';
    this.selectedMapWaterId = stateManager.state.currentWaterId || 'qingxi';
    this.codexMode = 'species'; // 'species' | 'variants'
    this.codexWaterFilter = 'all';
    this.variantFilter = 'all'; // 'all' | 'koi' | 'ink' | 'gold' | 'moon' | 'dragon'
    this.devForcedVariant = null;
    this.npcSpeech = {};
    this.giftPickerNpcId = null;
    this.townZones = ART_ASSETS.scenes.town.qingxi.fallbackZones;

    this.elTown = document.getElementById('town-overlay');
    this.elTownBody = document.getElementById('town-body');
    this.elTownTabs = document.getElementById('town-tabs');
    this.elTownGold = document.getElementById('town-gold');
    this.elTownSummary = document.getElementById('town-summary');
    this.elTownBack = document.getElementById('btn-town-back');
    this.elDebugPanel = document.getElementById('debug-panel');
    this.elSavePanel = document.getElementById('save-panel');
    this.elSaveBody = document.getElementById('save-body');
    this.enableDebug = Boolean(callbacks.enableDebug && this.elDebugPanel);

    this.bindStaticControls();
    if (this.enableDebug) {
      this.renderDebugPanel();
    }

    window.addEventListener('resize', () => {
      if (!this.elTown.classList.contains('hidden') && this.activeTab === 'scene') {
        this.fitTownSceneFrame();
      }
    });
  }

  bindStaticControls() {
    document.querySelectorAll('[data-town-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.townTab;
        this.giftPickerNpcId = null;
        this.renderTown();
      });
    });

    if (this.elTownBack) {
      this.elTownBack.addEventListener('click', () => {
        this.activeTab = 'scene';
        this.giftPickerNpcId = null;
        this.renderTown();
      });
    }

    document.getElementById('btn-sail-out').addEventListener('click', () => {
      this.closeTown();
      this.callbacks.onSailOut?.();
    });

    document.getElementById('btn-town-save').addEventListener('click', () => {
      this.openSavePanel();
    });

    const dbgClose = document.getElementById('btn-debug-close');
    if (dbgClose && this.elDebugPanel) {
      dbgClose.addEventListener('click', () => {
        this.elDebugPanel.classList.add('hidden');
      });
    }

    document.getElementById('btn-save-close').addEventListener('click', () => {
      this.elSavePanel.classList.add('hidden');
    });
  }

  openTown(defaultTab = 'scene', npcId = null) {
    this.activeTab = defaultTab;
    if (npcId) this.selectedNpcId = npcId;
    this.giftPickerNpcId = null;
    this.elTown.classList.remove('hidden');
    this.audio.setSceneMode?.('town');

    // 懒加载古镇实景与热区 JSON
    preloadTownScene();
    loadTownZones().then((zones) => {
      this.townZones = zones;
      if (!this.elTown.classList.contains('hidden') && this.activeTab === 'scene') {
        this.renderTown();
      }
    });

    this.renderTown();
  }

  closeTown() {
    this.elTown.classList.add('hidden');
    this.audio.setSceneMode?.('water');
  }

  isOpen() {
    return !this.elTown.classList.contains('hidden') || !this.elSavePanel.classList.contains('hidden');
  }

  toggleDebug() {
    if (!this.enableDebug || !this.elDebugPanel) return;
    this.elSavePanel.classList.add('hidden');
    this.elDebugPanel.classList.toggle('hidden');
    if (!this.elDebugPanel.classList.contains('hidden')) {
      this.renderDebugPanel();
    }
  }

  openSavePanel() {
    if (this.elDebugPanel) this.elDebugPanel.classList.add('hidden');
    this.elSavePanel.classList.remove('hidden');
    this.renderSavePanel();
  }

  // ========== 存档管理面板（3 槽位手动保存/读档 + JSON 文件导出/导入） ==========
  renderSavePanel() {
    const slots = this.sm.getSlotSummaries();
    const curSlot = this.sm.activeSlot;
    const savedTime = formatTime(this.sm.state.lastSavedAt);

    const slotCards = slots
      .map((info) => {
        if (info.empty) {
          return `
            <div class="save-slot ${info.active ? 'active' : ''}">
              <div class="save-slot-top">
                <strong>典籍槽 ${info.slot} ${info.active ? '(当前)' : ''}</strong>
                <span class="sub-tag">空槽位</span>
              </div>
              <div class="save-slot-btns">
                <button class="btn-mini gold" data-save-to="${info.slot}">存到此处</button>
              </div>
            </div>
          `;
        }
        return `
          <div class="save-slot ${info.active ? 'active' : ''}">
            <div class="save-slot-top">
              <strong>典籍槽 ${info.slot} ${info.active ? '· 当前使用' : ''}</strong>
              <span class="save-time">${formatTime(info.lastSavedAt)}</span>
            </div>
            <div class="save-slot-meta">
              ${info.waterName} · ${info.boatName} · ${info.gold} 文 · 鱼谱 ${info.codexCount}/${FISH_SPECIES.length}
            </div>
            <div class="save-slot-btns">
              <button class="btn-mini gold" data-save-to="${info.slot}">覆盖保存</button>
              ${!info.active ? `<button class="btn-mini" data-load-slot="${info.slot}">读取此档</button>` : ''}
              <button class="btn-mini danger" data-del-slot="${info.slot}">清空</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.elSaveBody.innerHTML = `
      <div class="save-status-banner">
        <div>
          <div class="shop-item-name inline-ico">${ICONS.check}<span>自动存档运行中（槽位 ${curSlot}）</span></div>
          <div class="shop-item-desc">最近保存：${savedTime}</div>
        </div>
        <button class="btn-gold small" id="btn-quick-save">立即保存</button>
      </div>
      <div class="save-slot-list">${slotCards}</div>
      <div class="save-io-row">
        <button class="btn-soft inline-ico" id="btn-export-save">${ICONS.exportDoc}<span>导出备份 (.json)</span></button>
        <label class="btn-soft file-label inline-ico">
          ${ICONS.importDoc}<span>导入存档</span>
          <input type="file" id="inp-import-save" accept=".json,application/json" style="display:none;" />
        </label>
      </div>
    `;

    document.getElementById('btn-quick-save').addEventListener('click', () => {
      const res = this.sm.saveToSlot(this.sm.activeSlot);
      this.audio.playCoin();
      this.callbacks.onToast?.(res.ok ? `已手动保存至典籍槽 ${this.sm.activeSlot}` : res.msg);
      this.renderSavePanel();
    });

    this.elSaveBody.querySelectorAll('[data-save-to]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.saveTo);
        this.sm.activeSlot = slot;
        const res = this.sm.saveToSlot(slot);
        this.audio.playCoin();
        this.callbacks.onToast?.(res.ok ? `已保存至典籍槽 ${slot}` : res.msg);
        this.renderSavePanel();
      });
    });

    this.elSaveBody.querySelectorAll('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.loadSlot);
        const res = this.sm.switchSlot(slot);
        if (res.ok) {
          this.audio.playJig();
          this.callbacks.onSelectWater?.(this.sm.state.currentWaterId);
          this.callbacks.onToast?.(`已读取典籍槽 ${slot}（${this.sm.getCurrentWater().name}）`);
          this.renderSavePanel();
          this.renderTown();
        }
      });
    });

    this.elSaveBody.querySelectorAll('[data-del-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.delSlot);
        this.sm.deleteSlot(slot);
        this.callbacks.onSelectWater?.(this.sm.state.currentWaterId);
        this.callbacks.onToast?.(`已清空典籍槽 ${slot}`);
        this.renderSavePanel();
        this.renderTown();
      });
    });

    document.getElementById('btn-export-save').addEventListener('click', () => {
      const json = this.sm.exportSaveJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `canglan-save-slot${this.sm.activeSlot}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.callbacks.onToast?.('存档备份已导出下载');
    });

    document.getElementById('inp-import-save').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = this.sm.importSaveJson(String(reader.result || ''));
        if (res.ok) {
          this.audio.playCatchFanfare(false);
          this.callbacks.onSelectWater?.(this.sm.state.currentWaterId);
          this.renderSavePanel();
          this.renderTown();
        }
        this.callbacks.onToast?.(res.msg);
      };
      reader.readAsText(file);
    });
  }

  renderTown() {
    if (this.elTown.classList.contains('hidden')) return;
    const s = this.sm.state;
    this.elTownGold.textContent = `${s.gold} 文`;
    this.elTownSummary.textContent = `鱼护 ${s.backpack.length}/${this.sm.getBackpackGear().capacity} · 存箱 ${s.storage.length}/${this.sm.getStorageGear().capacity}`;

    const isScene = this.activeTab === 'scene';
    this.elTownBody.classList.toggle('is-scene-mode', isScene);
    if (this.elTownTabs) {
      this.elTownTabs.classList.toggle('hidden', isScene);
    }
    if (this.elTownBack) {
      this.elTownBack.classList.toggle('hidden', isScene);
    }

    document.querySelectorAll('[data-town-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.townTab === this.activeTab);
    });

    const claimCount = this.sm.getClaimableQuestCount();
    const questBadge = document.getElementById('tab-quest-badge');
    if (questBadge) {
      questBadge.textContent = claimCount > 0 ? String(claimCount) : '';
      questBadge.classList.toggle('hidden', claimCount <= 0);
    }

    if (this.activeTab === 'scene') this.renderTownScene();
    else if (this.activeTab === 'shops') this.renderShopsTab();
    else if (this.activeTab === 'quests') this.renderQuestsTab();
    else if (this.activeTab === 'bags') this.renderBagsTab();
    else if (this.activeTab === 'codex') this.renderCodexTab();
    else if (this.activeTab === 'map') this.renderMapTab();
  }

  /**
   * 青溪古镇可点击实景场景：
   * 严格遵循 art/README.md C 节 —— qingxi-town.webp 保持原比例居中完整显示、不裁切，
   * 空白处由墨青 #102B32 自然延展，热区按钮与图像共享同一紧贴定位容器，确保多屏零漂移。
   */
  renderTownScene() {
    const s = this.sm.state;
    const townMeta = ART_ASSETS.scenes.town.qingxi;
    const claimCount = this.sm.getClaimableQuestCount();
    const bagFull = s.backpack.length >= this.sm.getBackpackGear().capacity;
    const foundCount = Object.keys(s.codex || {}).length;
    const unlockedWaters = WATERS.filter((w) => this.sm.isWaterUnlocked(w.id)).length;

    const zoneButtons = (this.townZones || townMeta.fallbackZones)
      .map((z) => {
        const [left, top, width, height] = z.rect;
        const pond = this.sm.getPondState();
        const pondCap = this.sm.getPondCapacity();
        let badge = '';
        if (z.id === 'quests' && claimCount > 0) {
          badge = `<span class="zone-badge">${claimCount}</span>`;
        } else if (z.id === 'tea' && bagFull) {
          badge = `<span class="zone-hint">可售鱼</span>`;
        } else if (z.id === 'home') {
          badge = `<span class="zone-hint">${pond.fishes.length}/${pondCap}</span>`;
        }
        const style = `left:${(left * 100).toFixed(2)}%;top:${(top * 100).toFixed(2)}%;width:${(width * 100).toFixed(2)}%;height:${(height * 100).toFixed(2)}%;`;
        return `
          <button class="town-hotspot ${z.id === 'depart' ? 'is-depart' : ''}" data-town-zone="${z.id}" style="${style}" aria-label="${z.label}">
            <span class="town-plaque">
              <span class="plaque-label">${z.label}</span>
              ${badge}
            </span>
          </button>
        `;
      })
      .join('');

    this.elTownBody.innerHTML = `
      <div class="town-scene-wrap">
        <div class="town-scene-viewport" id="town-scene-viewport">
          <div class="town-scene-frame" id="town-scene-frame">
            <img class="town-scene-img" src="${townMeta.src}" alt="青溪古镇全景" decoding="async" />
            ${zoneButtons}
          </div>
        </div>
        <div class="town-scene-dock">
          <button class="town-dock-btn" data-quick-tab="codex">
            ${ICONS.scroll}
            <span>山海鱼谱</span>
            <em>${foundCount}/${FISH_SPECIES.length}</em>
          </button>
          <button class="town-dock-btn" data-quick-tab="map">
            ${ICONS.sail}
            <span>山海舆图</span>
            <em>${unlockedWaters}/${WATERS.length}域</em>
          </button>
          <button class="town-dock-btn" id="btn-scene-save">
            ${ICONS.scrollBook}
            <span>存档典籍</span>
            <em>槽${this.sm.activeSlot}</em>
          </button>
        </div>
      </div>
    `;

    this.fitTownSceneFrame();

    this.elTownBody.querySelectorAll('[data-town-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.townZone;
        this.audio.playJig();
        this.handleTownZoneClick(id);
      });
    });

    this.elTownBody.querySelectorAll('[data-quick-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playJig();
        this.activeTab = btn.dataset.quickTab;
        this.renderTown();
      });
    });

    document.getElementById('btn-scene-save')?.addEventListener('click', () => {
      this.openSavePanel();
    });
  }

  /** 按 qingxi-town.webp 真实宽高比计算完整居中显示框，保证绝不裁切且热区与图像 100% 锁死 */
  fitTownSceneFrame() {
    const vp = document.getElementById('town-scene-viewport');
    const frame = document.getElementById('town-scene-frame');
    if (!vp || !frame) return;
    const townMeta = ART_ASSETS.scenes.town.qingxi;
    const aspect = townMeta.naturalW / townMeta.naturalH;
    const availW = Math.max(120, vp.clientWidth - 8);
    const availH = Math.max(160, vp.clientHeight - 8);

    let fw = availW;
    let fh = fw / aspect;
    if (fh > availH) {
      fh = availH;
      fw = fh * aspect;
    }
    frame.style.width = `${Math.floor(fw)}px`;
    frame.style.height = `${Math.floor(fh)}px`;
  }

  handleTownZoneClick(zoneId) {
    if (zoneId === 'tea') {
      this.selectedNpcId = 'linniang';
      this.activeTab = 'shops';
      this.renderTown();
    } else if (zoneId === 'tackle') {
      this.selectedNpcId = 'laolu';
      this.activeTab = 'shops';
      this.renderTown();
    } else if (zoneId === 'boat') {
      this.selectedNpcId = 'amu';
      this.activeTab = 'shops';
      this.renderTown();
    } else if (zoneId === 'quests') {
      this.activeTab = 'quests';
      this.renderTown();
    } else if (zoneId === 'home') {
      if (this.callbacks.onOpenPond) {
        this.closeTown();
        this.callbacks.onOpenPond();
      } else {
        this.activeTab = 'bags';
        this.renderTown();
      }
    } else if (zoneId === 'depart') {
      this.closeTown();
      this.callbacks.onSailOut?.();
    }
  }

  renderNpcAvatar(npc, sizeClass = 'sm') {
    if (npc.portrait) {
      return `<img class="npc-portrait ${sizeClass}" src="${npc.portrait}" alt="${npc.name}" decoding="async" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'" /><span class="npc-ava-fallback" style="display:none">${npc.avatar}</span>`;
    }
    return `<span class="npc-ava-fallback">${npc.avatar}</span>`;
  }

  // ========== 悬赏委托 & 渔夫段位 & 山海试炼 ==========
  renderRewardChips(r) {
    const chips = [];
    if (r.gold) chips.push(`<span class="rew-chip gold">${ICONS.coin}${r.gold}文</span>`);
    if (r.baitId && r.baitQty) chips.push(`<span class="rew-chip bait">${ICONS.bait}${getBaitById(r.baitId).name}×${r.baitQty}</span>`);
    if (r.affinityNpc && r.affinity) chips.push(`<span class="rew-chip aff">${ICONS.heart}${getNpcById(r.affinityNpc).name}+${r.affinity}</span>`);
    if (r.allAffinity) chips.push(`<span class="rew-chip aff">${ICONS.heart}全镇+${r.allAffinity}</span>`);
    if (r.xp) chips.push(`<span class="rew-chip xp">${ICONS.sealRank}渔心印+${r.xp}</span>`);
    return chips.join('');
  }

  renderQuestsTab() {
    this.sm.ensureDailyQuests({ silent: true });
    const s = this.sm.state;
    const rankInfo = this.sm.getAnglerRank();
    const curRank = rankInfo.current;
    const nextRank = rankInfo.next;
    const xpPct = nextRank
      ? Math.min(100, Math.round(((rankInfo.xp - curRank.minXp) / Math.max(1, nextRank.minXp - curRank.minXp)) * 100))
      : 100;

    const effTrips = s.effectiveTripsForRefresh || 0;
    const canRefresh = effTrips >= 2;

    const dailyHtml = (s.dailyQuests || [])
      .map((q) => {
        const npc = getNpcById(q.npcId);
        const ready = this.sm.isDailyQuestReady(q);
        const isDeliver = q.type === 'deliver_fish';
        const curProg = isDeliver ? (q.claimed || this.sm.hasFishOwned(q.fishId) ? 1 : 0) : Math.min(q.target, q.progress || 0);
        const pct = Math.round((curProg / Math.max(1, q.target)) * 100);

        let btnHtml = '';
        if (q.claimed) {
          btnHtml = `<span class="quest-done-tag">已领奖</span>`;
        } else if (ready) {
          btnHtml = `<button class="btn-gold small" data-claim-daily="${q.id}">${isDeliver ? '交付鲜鱼领奖' : '领取赏赐'}</button>`;
        } else {
          btnHtml = `<span class="quest-prog-tag">${curProg}/${q.target}</span>`;
        }

        return `
          <div class="quest-card ${ready ? 'ready' : ''} ${q.claimed ? 'done' : ''}">
            <div class="quest-top">
              <div class="quest-title-wrap">
                <span class="quest-ava">${this.renderNpcAvatar(npc, 'sm')}</span>
                <div>
                  <div class="shop-item-name">${q.title} <span class="sub-tag">· ${npc.name}</span></div>
                  <div class="shop-item-desc">${q.desc}</div>
                </div>
              </div>
              ${btnHtml}
            </div>
            <div class="quest-bar"><div class="quest-bar-fill" style="width:${pct}%"></div></div>
            <div class="quest-rewards">${this.renderRewardChips(q.reward)}</div>
          </div>
        `;
      })
      .join('');

    const sortedTrials = [...MILESTONE_TRIALS].sort((a, b) => {
      const aClaimed = Boolean(s.claimedTrials[a.id]);
      const bClaimed = Boolean(s.claimedTrials[b.id]);
      const aReady = !aClaimed && a.check(s).cur >= a.check(s).target;
      const bReady = !bClaimed && b.check(s).cur >= b.check(s).target;
      const score = (c, r) => (r ? 0 : c ? 2 : 1);
      return score(aClaimed, aReady) - score(bClaimed, bReady);
    });

    const trialsHtml = sortedTrials
      .map((t) => {
        const claimed = Boolean(s.claimedTrials[t.id]);
        const { cur, target } = t.check(s);
        const ready = !claimed && cur >= target;
        const pct = Math.min(100, Math.round((cur / Math.max(1, target)) * 100));

        let btnHtml = '';
        if (claimed) btnHtml = `<span class="quest-done-tag">已达成</span>`;
        else if (ready) btnHtml = `<button class="btn-gold small" data-claim-trial="${t.id}">领取试炼奖</button>`;
        else btnHtml = `<span class="quest-prog-tag">${cur}/${target}</span>`;

        return `
          <div class="quest-card ${ready ? 'ready' : ''} ${claimed ? 'done' : ''}">
            <div class="quest-top">
              <div>
                <div class="shop-item-name inline-ico">${ICONS.scroll}<span>${t.title}</span></div>
                <div class="shop-item-desc">${t.desc}</div>
              </div>
              ${btnHtml}
            </div>
            <div class="quest-bar"><div class="quest-bar-fill" style="width:${pct}%"></div></div>
            <div class="quest-rewards">${this.renderRewardChips(t.reward)}</div>
          </div>
        `;
      })
      .join('');

    this.elTownBody.innerHTML = `
      <div class="rank-card">
        <div class="rank-head">
          <div>
            <div class="rank-title inline-ico">${ICONS.sealRank}<span>渔夫段位 Lv.${curRank.level}【${curRank.title}】</span></div>
            <div class="rank-sub">完成居民委托与山海试炼可积攒渔心印，稳步强化垂钓技艺</div>
          </div>
          <span class="rank-xp">${rankInfo.xp}${nextRank ? `/${nextRank.minXp}` : ' MAX'}</span>
        </div>
        <div class="aff-bar"><div class="aff-fill" style="width:${xpPct}%"></div></div>
        <div class="rank-perks">
          <span>秘珍遇率 <strong>+${Math.round((curRank.secretBonus || 0) * 100)}%</strong></span>
          <span>杂鱼缩减 <strong>-${Math.round((curRank.commonTrim || 0) * 100)}%</strong></span>
          <span>张力容错 <strong>+${Math.round(curRank.tensionBonus * 100)}%</strong></span>
          <span>耐久 <strong>+${curRank.durabilityBonus}</strong></span>
        </div>
      </div>

      <div class="bag-header-row">
        <div class="shop-section-title inline-ico" style="margin:0;">${ICONS.board}<span>居民日常委托（每日刷新）</span></div>
        <button class="btn-mini inline-ico ${canRefresh ? 'gold' : ''}" id="btn-refresh-quests">
          ${canRefresh ? `${ICONS.refresh}<span>免费刷新</span>` : `出航钓获 ${effTrips}/2 趟可刷新`}
        </button>
      </div>
      <div class="shop-list">${dailyHtml}</div>

      <div class="shop-section-title inline-ico" style="margin-top:14px;">${ICONS.mountain}<span>山海试炼（长期晋升里程碑）</span></div>
      <div class="shop-list">${trialsHtml}</div>
    `;

    document.getElementById('btn-refresh-quests')?.addEventListener('click', () => {
      const res = this.sm.refreshDailyQuests();
      if (res.ok) this.audio.playJig();
      this.callbacks.onToast?.(res.msg);
      this.renderTown();
    });

    this.elTownBody.querySelectorAll('[data-claim-daily]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.claimDailyQuest(btn.dataset.claimDaily);
        if (res.ok) {
          this.audio.playCatchFanfare(Boolean(res.rankedUp));
          const rankMsg = res.rankedUp ? ` · 晋升【${res.rankedUp.title}】` : '';
          this.callbacks.onToast?.(`委托完成：${res.summary}${rankMsg}`);
          this.renderTown();
        } else {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });

    this.elTownBody.querySelectorAll('[data-claim-trial]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.claimMilestoneTrial(btn.dataset.claimTrial);
        if (res.ok) {
          this.audio.playCatchFanfare(true);
          const rankMsg = res.rankedUp ? ` · 晋升【${res.rankedUp.title}】` : '';
          this.callbacks.onToast?.(`试炼达成：${res.summary}${rankMsg}`);
          this.renderTown();
        } else {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });
  }

  // ========== 青溪古镇商铺 + 居民好感度折扣 ==========
  renderShopsTab() {
    const s = this.sm.state;
    const npcButtons = NPCS.map((npc) => {
      const info = this.sm.getNpcAffinityInfo(npc.id);
      const discText = info.current.discount > 0 ? `${Math.round((1 - info.current.discount) * 100)}折` : '原价';
      const active = npc.id === this.selectedNpcId ? 'active' : '';
      return `
        <button class="npc-pill ${active}" data-select-npc="${npc.id}">
          ${this.renderNpcAvatar(npc, 'pill')}
          <span class="npc-pill-name">${npc.name}</span>
          <span class="npc-pill-tag">${info.current.title}·${discText}</span>
        </button>
      `;
    }).join('');

    const npc = NPCS.find((n) => n.id === this.selectedNpcId) || NPCS[0];
    const affInfo = this.sm.getNpcAffinityInfo(npc.id);
    const nextNeed = affInfo.next ? affInfo.next.minAffinity : affInfo.current.minAffinity;
    const prevBase = affInfo.current.minAffinity;
    const pct = affInfo.next
      ? Math.min(100, Math.round(((affInfo.affinity - prevBase) / Math.max(1, nextNeed - prevBase)) * 100))
      : 100;
    const discPct = Math.round(affInfo.current.discount * 100);
    const chatted = s.npcChattedThisTrip[npc.id];
    const speech = this.npcSpeech[npc.id] || npc.greeting;
    const allGiftable = [
      ...s.backpack.filter((c) => !c.protected).map((c) => ({ ...c, source: 'backpack' })),
      ...s.storage.filter((c) => !c.protected).map((c) => ({ ...c, source: 'storage' })),
    ];
    const protectedCount =
      s.backpack.filter((c) => c.protected).length + s.storage.filter((c) => c.protected).length;
    const totalGiftable = allGiftable.length;

    let giftHtml = '';
    if (this.giftPickerNpcId === npc.id) {
      if (allGiftable.length === 0) {
        giftHtml = `<div class="gift-box muted">${
          protectedCount > 0
            ? `当前仅存 ${protectedCount} 尾受保护的异变鱼（为防误赠已跳过，可在小院背箱解除保护）。`
            : '鱼护和存储箱里暂时没有鲜鱼可赠，先出海钓几尾吧。'
        }</div>`;
      } else {
        giftHtml = `
          <div class="gift-box">
            <div class="gift-title">选一尾鲜鱼赠予${npc.name}（偏好鱼涨 1.5 倍好感${protectedCount > 0 ? ` · 已自动跳过 ${protectedCount} 尾受保护异变鱼` : ''}）：</div>
            <div class="gift-list">
              ${allGiftable
                .slice(0, 14)
                .map((c) => {
                  const sp = getFishById(c.fishId);
                  const loved = npc.favoriteFishIds.includes(c.fishId);
                  const isVar = isSpecialVariant(c.variant);
                  return `
                    <button class="gift-chip ${loved ? 'loved' : ''}" data-gift-uid="${c.uid}" data-gift-src="${c.source}">
                      ${isVar ? `[${getVariantMeta(c.variant).name}] ` : ''}${sp?.name || '鲜鱼'} ${c.weight}斤 ${loved ? '· 偏爱' : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
      }
    }

    let shopItemsHtml = '';
    if (npc.id === 'laolu') {
      shopItemsHtml += this.renderUpgradeCard('rod', '钓竿升级', RODS, s.rodLevel, 'laolu');
      shopItemsHtml += this.renderSkinSwitcher('rod', '已拥有钓竿外观（幻化 · 保留满阶属性）', RODS, s.rodLevel, this.sm.getDisplayRod().level);
      shopItemsHtml += this.renderUpgradeCard('backpack', '随身鱼护（背包）', BACKPACKS, s.backpackLevel, 'laolu');
    } else if (npc.id === 'amu') {
      shopItemsHtml += this.renderUpgradeCard('boat', '船只造坊', BOATS, s.boatLevel, 'amu');
      shopItemsHtml += this.renderSkinSwitcher('boat', '已拥有船只换乘（幻化 · 保留满阶性能与海域权限）', BOATS, s.boatLevel, this.sm.getDisplayBoat().level);
      shopItemsHtml += this.renderUpgradeCard('storage', '镇上存储箱', STORAGE_BOXES, s.storageLevel, 'amu');
    } else if (npc.id === 'linniang') {
      const sellCount = s.backpack.length;
      const linBonus = Math.round(getAffinityTier(s.npcAffinity.linniang || 0).current.discount * 75);
      shopItemsHtml += `
        <div class="shop-card highlight-card">
          <div class="shop-card-top">
            <div>
              <div class="shop-item-name">鲜鱼收购柜台</div>
              <div class="shop-item-desc">一键售卖随身鱼护中的 ${sellCount} 尾鲜鱼${linBonus > 0 ? `（林娘情分额外 +${linBonus}% 收价）` : ''}</div>
            </div>
            <button class="btn-gold" id="btn-lin-sell-all" ${sellCount === 0 ? 'disabled' : ''}>全部卖出</button>
          </div>
        </div>
      `;
      for (const bait of BAITS) {
        const finalPrice = this.sm.getNpcPrice('linniang', bait.price);
        const hasDisc = finalPrice < bait.price;
        const owned = s.baits[bait.id] || 0;
        shopItemsHtml += `
          <div class="shop-card">
            <div class="shop-card-top">
              <div>
                <div class="shop-item-name inline-ico">
                  ${baitGlyphSvg(bait.id, bait.color)}
                  <span>${bait.name}</span>
                  <span class="sub-tag">×${bait.bundle}份</span>
                  <span class="owned-tag">现有 ${owned}</span>
                </div>
                <div class="shop-item-desc">${bait.sizeLabel ? `<strong>${bait.sizeLabel}</strong> · ` : ''}适用：${bait.depthHint} · ${bait.desc}</div>
              </div>
              <button class="btn-buy" data-buy-bait="${bait.id}">
                ${hasDisc ? `<span class="old-price">${bait.price}</span>` : ''}${finalPrice} 文
              </button>
            </div>
          </div>
        `;
      }
    }

    this.elTownBody.innerHTML = `
      <div class="npc-selector">${npcButtons}</div>
      <div class="npc-card">
        <div class="npc-header">
          <div class="npc-avatar-lg">${this.renderNpcAvatar(npc, 'lg')}</div>
          <div class="npc-meta">
            <div class="npc-title-row">
              <strong>${npc.name}</strong>
              <span class="shop-badge">${npc.shopName}</span>
            </div>
            <div class="npc-role">${npc.role}</div>
            <div class="aff-row">
              <span>好感 Lv.${affInfo.current.level}【${affInfo.current.title}】${discPct > 0 ? `· 全店 -${discPct}%` : '· 满30好感享95折'}</span>
              <span>${affInfo.affinity}${affInfo.next ? `/${affInfo.next.minAffinity}` : ' MAX'}</span>
            </div>
            <div class="aff-bar"><div class="aff-fill" style="width:${pct}%"></div></div>
          </div>
        </div>
        <div class="npc-speech">${speech}</div>
        <div class="npc-actions">
          <button class="btn-soft inline-ico" id="btn-npc-chat">${ICONS.teaChat}<span>${chatted ? '再叙几句（已涨好感）' : '闲聊茶叙（好感 +12）'}</span></button>
          <button class="btn-soft inline-ico" id="btn-npc-gift">${ICONS.fishGift}<span>赠鱼示好 (${totalGiftable})</span></button>
        </div>
        ${giftHtml}
      </div>
      <div class="shop-section-title">${npc.shopName}货架</div>
      <div class="shop-list">${shopItemsHtml}</div>
    `;

    this.elTownBody.querySelectorAll('[data-select-npc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedNpcId = btn.dataset.selectNpc;
        this.giftPickerNpcId = null;
        this.renderTown();
      });
    });

    document.getElementById('btn-npc-chat')?.addEventListener('click', () => {
      const res = this.sm.chatWithNpc(npc.id);
      this.npcSpeech[npc.id] = res.line;
      if (res.gain > 0) {
        this.audio.playJig();
        this.callbacks.onToast?.(`与${npc.name}相谈甚欢，好感度 +${res.gain}`);
      }
      this.renderTown();
    });

    document.getElementById('btn-npc-gift')?.addEventListener('click', () => {
      this.giftPickerNpcId = this.giftPickerNpcId === npc.id ? null : npc.id;
      this.renderTown();
    });

    this.elTownBody.querySelectorAll('[data-gift-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = Number(btn.dataset.giftUid);
        const src = btn.dataset.giftSrc;
        const res = this.sm.giftFishToNpc(npc.id, uid, src);
        if (res.ok) {
          this.npcSpeech[npc.id] = res.reply;
          this.giftPickerNpcId = null;
          this.audio.playCoin();
          this.callbacks.onToast?.(
            `赠予${npc.name}【${res.fishName}】，好感 +${res.gain}${res.loved ? '（正中喜好）' : ''}`
          );
          this.renderTown();
        } else if (res.msg) {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });

    document.getElementById('btn-lin-sell-all')?.addEventListener('click', () => {
      const res = this.sm.sellAllBackpack();
      if (res.ok) {
        this.audio.playCoin();
        const skipTxt = res.skippedProtected > 0 ? `（已自动保留 ${res.skippedProtected} 尾异变鱼）` : '';
        this.callbacks.onToast?.(`售出 ${res.count} 尾鲜鱼，进账 ${res.earned} 文${skipTxt}`);
        this.renderTown();
      } else if (res.msg) {
        this.callbacks.onToast?.(res.msg);
      }
    });

    this.elTownBody.querySelectorAll('[data-buy-bait]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.buyBait(btn.dataset.buyBait);
        if (res.ok) this.audio.playCoin();
        this.callbacks.onToast?.(res.msg);
        this.renderTown();
      });
    });

    this.elTownBody.querySelectorAll('[data-buy-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.buyUpgrade(btn.dataset.buyUpgrade);
        if (res.ok) this.audio.playCatchFanfare(false);
        this.callbacks.onToast?.(res.msg);
        this.renderTown();
      });
    });

    this.elTownBody.querySelectorAll('[data-equip-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.equipSkin(btn.dataset.equipKind, Number(btn.dataset.equipLv));
        if (res.ok) this.audio.playJig();
        this.callbacks.onToast?.(res.msg);
        this.renderTown();
      });
    });
  }

  renderSkinSwitcher(kind, title, list, ownedMaxLevel, activeDisplayLevel) {
    if (ownedMaxLevel <= 0) return '';
    const chips = list
      .slice(0, ownedMaxLevel + 1)
      .map((item) => {
        const isActive = item.level === activeDisplayLevel;
        return `
          <button class="skin-chip ${isActive ? 'active' : ''}" data-equip-kind="${kind}" data-equip-lv="${item.level}">
            ${isActive ? '当前 · ' : ''}${item.name}
          </button>
        `;
      })
      .join('');
    return `
      <div class="shop-card skin-card">
        <div class="shop-item-desc" style="margin-top:0;margin-bottom:6px;color:var(--gold);">${title}</div>
        <div class="skin-chip-row">${chips}</div>
      </div>
    `;
  }

  renderUpgradeCard(kind, title, list, currentLevel, npcId) {
    const cur = list[currentLevel];
    const next = list[currentLevel + 1];
    if (!next) {
      return `
        <div class="shop-card maxed">
          <div class="shop-item-name">${title}：${cur.name} <span class="owned-tag">已满阶</span></div>
          <div class="shop-item-desc">${cur.desc}</div>
        </div>
      `;
    }
    const finalPrice = this.sm.getNpcPrice(npcId, next.price);
    const hasDisc = finalPrice < next.price;
    return `
      <div class="shop-card">
        <div class="shop-card-top">
          <div>
            <div class="shop-item-name">${title} → <strong>${next.name}</strong> <span class="sub-tag">Lv.${next.level}/${list.length - 1}</span></div>
            <div class="shop-item-desc">当前：${cur.name}${next.unlockText ? ` · <strong>${next.unlockText}</strong>` : ''}</div>
            <div class="shop-item-desc">${next.desc}</div>
          </div>
          <button class="btn-buy" data-buy-upgrade="${kind}">
            ${hasDisc ? `<span class="old-price">${next.price}</span>` : ''}${finalPrice} 文
          </button>
        </div>
      </div>
    `;
  }

  // ========== 自家小院：青溪别院快捷入口 + 随身鱼护 ↔ 小院存储箱 ==========
  renderBagsTab() {
    const s = this.sm.state;
    const bpCap = this.sm.getBackpackGear().capacity;
    const stCap = this.sm.getStorageGear().capacity;
    const pond = this.sm.getPondState();
    const pondCap = this.sm.getPondCapacity();
    const pondFull = pond.fishes.length >= pondCap;

    const renderList = (items, source) => {
      if (items.length === 0) {
        return `<div class="empty-tip">${source === 'backpack' ? '随身鱼护空空如也，出海甩几竿吧。' : '存储箱暂无珍藏，可把稀有鱼或赠礼存进此处。'}</div>`;
      }
      return items
        .map((c) => {
          const sp = getFishById(c.fishId);
          const meta = RARITY_META[sp?.rarity || 'common'];
          const isVar = isSpecialVariant(c.variant);
          const varMeta = isVar ? getVariantMeta(c.variant) : null;
          const exSkin = isVar ? resolveExclusiveSkin(c.fishId, c.variant) : null;
          const stars = '★'.repeat(c.stars);
          const thumb = sp ? getVariantFishThumbUrl(sp.id, c.variant) || getFishIllustrationUrl(sp, 92, 46) : '';
          return `
            <div class="fish-row ${isVar ? 'is-variant-row' : ''}">
              <div class="fish-row-left">
                ${thumb ? `<img class="fish-thumb ${exSkin?.facingLeft ? 'flip-x' : ''}" src="${thumb}" alt="${sp.name}" decoding="async" />` : ''}
                <div>
                  <div class="fish-row-name">
                    <span class="rarity-tag" style="color:${meta.color};background:${meta.badgeBg}">${meta.label}</span>
                    ${isVar ? `<span class="variant-tag v-${c.variant}" style="color:${varMeta.color};background:${varMeta.badgeBg}">${varMeta.name}</span>` : ''}
                    ${c.nickname ? `${c.nickname} <span class="sub-tag">(${sp?.name || ''})</span>` : sp?.name || '未知鱼'} <span class="star-txt">${stars}</span>
                  </div>
                  <div class="fish-row-sub">${c.weight} 斤 · 估价 ${c.price} 文${c.protected ? ' · 已保护' : ''}</div>
                </div>
              </div>
              <div class="fish-row-btns">
                ${
                  isVar || c.protected
                    ? `<button class="btn-mini ${c.protected ? 'prot-on' : ''}" data-toggle-prot="${c.instanceId}" title="切换防误售保护">${c.protected ? '已保' : '解保'}</button>`
                    : ''
                }
                <button class="btn-mini" data-bag-to-pond="${c.instanceId}" data-bag-src="${source}" ${pondFull ? 'disabled' : ''}>${pondFull ? '池满' : '入池'}</button>
                ${
                  source === 'backpack'
                    ? `<button class="btn-mini" data-move-store="${c.uid}">存箱</button>`
                    : `<button class="btn-mini" data-move-pack="${c.uid}">取出</button>`
                }
                <button class="btn-mini gold" data-sell-uid="${c.uid}" data-sell-src="${source}" ${c.protected ? 'title="受保护异变鱼，先点已保解除保护"' : ''}>售</button>
              </div>
            </div>
          `;
        })
        .join('');
    };

    this.elTownBody.innerHTML = `
      <div class="pond-preview-banner">
        <div>
          <div class="shop-item-name inline-ico">${ICONS.lotus}<span>青溪别院 · 活水鱼池（${pond.fishes.length}/${pondCap} 尾）</span></div>
          <div class="shop-item-desc">观赏池中游鱼、题写昵称，池中之鱼受保护不参与一键售卖与悬赏扣除。</div>
        </div>
        <button class="btn-gold small" id="btn-enter-pond-from-bags">入园观鱼</button>
      </div>

      <div class="bag-header-row">
        <div class="shop-section-title inline-ico">${ICONS.basket}<span>随身鱼护（${this.sm.getBackpackGear().name} ${s.backpack.length}/${bpCap}）</span></div>
        <button class="btn-gold small" id="btn-bag-sell-all" ${s.backpack.length === 0 ? 'disabled' : ''}>一键售出鱼护</button>
      </div>
      <div class="fish-list">${renderList(s.backpack, 'backpack')}</div>

      <div class="bag-header-row" style="margin-top:14px;">
        <div class="shop-section-title inline-ico">${ICONS.chest}<span>小院存储箱（${this.sm.getStorageGear().name} ${s.storage.length}/${stCap}）</span></div>
      </div>
      <div class="fish-list">${renderList(s.storage, 'storage')}</div>
    `;

    document.getElementById('btn-enter-pond-from-bags')?.addEventListener('click', () => {
      this.audio.playJig();
      this.closeTown();
      this.callbacks.onOpenPond?.();
    });

    this.elTownBody.querySelectorAll('[data-bag-to-pond]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.moveFishToPond(btn.dataset.bagToPond, btn.dataset.bagSrc);
        if (res.ok) {
          this.callbacks.onPondPutSuccess?.(res);
          this.renderTown();
        } else {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });

    document.getElementById('btn-bag-sell-all')?.addEventListener('click', () => {
      const res = this.sm.sellAllBackpack();
      if (res.ok) {
        this.audio.playCoin();
        const skipTxt = res.skippedProtected > 0 ? `（已保留 ${res.skippedProtected} 尾受保护异变鱼）` : '';
        this.callbacks.onToast?.(`售出 ${res.count} 尾鲜鱼，进账 ${res.earned} 文${skipTxt}`);
        this.renderTown();
      } else if (res.msg) {
        this.callbacks.onToast?.(res.msg);
      }
    });

    this.elTownBody.querySelectorAll('[data-toggle-prot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.toggleFishProtection(btn.dataset.toggleProt);
        if (res.ok) this.audio.playJig();
        this.callbacks.onToast?.(res.msg);
        this.renderTown();
      });
    });

    this.elTownBody.querySelectorAll('[data-move-store]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.moveToStorage(Number(btn.dataset.moveStore));
        if (!res.ok) this.callbacks.onToast?.(res.msg);
        this.renderTown();
      });
    });

    this.elTownBody.querySelectorAll('[data-move-pack]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.moveToBackpack(Number(btn.dataset.movePack));
        if (!res.ok) this.callbacks.onToast?.(res.msg);
        this.renderTown();
      });
    });

    this.elTownBody.querySelectorAll('[data-sell-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.sellCatch(Number(btn.dataset.sellUid), btn.dataset.sellSrc);
        if (res.ok) {
          this.audio.playCoin();
          this.callbacks.onToast?.(`售出获得 ${res.earned} 文`);
          this.renderTown();
        } else if (res.msg) {
          this.callbacks.onToast?.(res.msg);
        }
      });
    });
  }

  // ========== 山海鱼谱 & 山海异珍录（双分页） ==========
  renderCodexTab() {
    const codex = this.sm.state.codex || {};
    const vCodex = this.sm.ensureVariantCodex();
    const foundCount = Object.keys(codex).length;
    const foundVariantCount = Object.keys(vCodex).length;
    const totalPossibleVariants = FISH_SPECIES.length * SPECIAL_VARIANT_IDS.length;

    const subTabsHtml = `
      <div class="codex-subtabs">
        <button class="codex-subtab ${this.codexMode === 'species' ? 'active' : ''}" data-codex-mode="species">
          山海鱼谱 <em>${foundCount}/${FISH_SPECIES.length}</em>
        </button>
        <button class="codex-subtab ${this.codexMode === 'variants' ? 'active' : ''}" data-codex-mode="variants">
          山海异珍录 <em>${foundVariantCount}</em>
        </button>
      </div>
    `;

    if (this.codexMode === 'variants') {
      this.renderVariantCodexView(subTabsHtml, vCodex, foundVariantCount, totalPossibleVariants);
      return;
    }

    const filterPills = [
      { id: 'all', label: '全部海域' },
      ...WATERS.map((w) => ({ id: w.id, label: w.name.slice(0, 2) })),
    ]
      .map(
        (f) => `
          <button class="codex-filter ${this.codexWaterFilter === f.id ? 'active' : ''}" data-codex-filter="${f.id}">
            ${f.label}
          </button>
        `
      )
      .join('');

    const visibleSpecies =
      this.codexWaterFilter === 'all'
        ? FISH_SPECIES
        : FISH_SPECIES.filter((f) => f.waterId === this.codexWaterFilter);

    const cards = visibleSpecies
      .map((sp) => {
        const rec = codex[sp.id];
        const meta = RARITY_META[sp.rarity] || RARITY_META.common;
        const waterName = WATERS.find((w) => w.id === sp.waterId)?.name || '';
        const thumb = getFishSpriteUrl(sp.id) || getFishIllustrationUrl(sp, 116, 56);
        const discoveredVars = SPECIAL_VARIANT_IDS.filter((v) => Boolean(vCodex[getVariantCodexKey(sp.id, v)]));

        if (!rec) {
          return `
            <div class="codex-card locked">
              <div class="codex-row">
                <img class="codex-img silhouette" src="${thumb}" alt="未解锁剪影" loading="lazy" decoding="async" />
                <div class="codex-info">
                  <div class="codex-top">
                    <span class="rarity-tag" style="color:${meta.color};background:${meta.badgeBg}">${meta.label}</span>
                    <strong>？？？</strong>
                  </div>
                  <div class="codex-sub">出没：${waterName} · ${sp.minDepth.toFixed(0)}-${sp.maxDepth.toFixed(0)}m</div>
                </div>
              </div>
            </div>
          `;
        }
        return `
          <div class="codex-card">
            <div class="codex-row">
              <img class="codex-img" src="${thumb}" alt="${sp.name}" loading="lazy" decoding="async" />
              <div class="codex-info">
                <div class="codex-top">
                  <span class="rarity-tag" style="color:${meta.color};background:${meta.badgeBg}">${meta.label}</span>
                  <strong>${sp.name}</strong>
                  <span class="star-txt">${'★'.repeat(rec.bestStars)}</span>
                </div>
                <div class="codex-sub">${waterName} · 纪录 ${rec.maxWeight.toFixed(2)} 斤 · ${rec.count} 尾${
                  discoveredVars.length > 0
                    ? ` · 异珍 ${discoveredVars.map((v) => getVariantMeta(v).name).join('/')}`
                    : ''
                }</div>
              </div>
            </div>
            <div class="codex-lore">${sp.lore}</div>
          </div>
        `;
      })
      .join('');

    this.elTownBody.innerHTML = `
      ${subTabsHtml}
      <div class="codex-filter-bar">${filterPills}</div>
      <div class="codex-grid">${cards}</div>
    `;

    this.bindCodexSubtabs();
    this.elTownBody.querySelectorAll('[data-codex-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.codexWaterFilter = btn.dataset.codexFilter;
        this.renderTown();
      });
    });
  }

  bindCodexSubtabs() {
    this.elTownBody.querySelectorAll('[data-codex-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.codexMode = btn.dataset.codexMode;
        this.renderTown();
      });
    });
  }

  renderVariantCodexView(subTabsHtml, vCodex, foundVariantCount, totalPossibleVariants) {
    const countsByVar = { ink: 0, gold: 0, moon: 0, dragon: 0 };
    for (const rec of Object.values(vCodex)) {
      if (countsByVar[rec.variant] !== undefined) countsByVar[rec.variant] += 1;
    }

    const filterBtns = [
      { id: 'all', label: '全部异珍' },
      { id: 'koi', label: '四色鲤精绘' },
      { id: 'ink', label: `墨染 (${countsByVar.ink})` },
      { id: 'gold', label: `金鳞 (${countsByVar.gold})` },
      { id: 'moon', label: `月华 (${countsByVar.moon})` },
      { id: 'dragon', label: `龙纹 (${countsByVar.dragon})` },
    ]
      .map(
        (f) => `
          <button class="codex-filter ${this.variantFilter === f.id ? 'active' : ''}" data-var-filter="${f.id}">
            ${f.label}
          </button>
        `
      )
      .join('');

    // 展示列表：优先展示专属四色鲤全 8 格（清晰指引玩家探索）+ 所有已发现的其他万鱼异变记录
    const entries = [];
    const pushedKeys = new Set();

    // 1. 已发现的全部异变记录（按最近/鱼种排）
    for (const rec of Object.values(vCodex)) {
      const sp = getFishById(rec.fishId);
      if (!sp) continue;
      const key = getVariantCodexKey(sp.id, rec.variant);
      pushedKeys.add(key);
      entries.push({ sp, variant: rec.variant, rec, isKoiExclusive: KOI_EXCLUSIVE_SPECIES.has(sp.id) });
    }

    // 2. 补齐尚未发现的四色鲤精绘格（展示探索目标与剪影悬念）
    for (const koiId of KOI_EXCLUSIVE_SPECIES) {
      const sp = getFishById(koiId);
      if (!sp) continue;
      for (const v of SPECIAL_VARIANT_IDS) {
        const key = getVariantCodexKey(sp.id, v);
        if (pushedKeys.has(key)) continue;
        pushedKeys.add(key);
        entries.push({ sp, variant: v, rec: null, isKoiExclusive: true });
      }
    }

    const filtered = entries.filter((e) => {
      if (this.variantFilter === 'koi') return e.isKoiExclusive;
      if (SPECIAL_VARIANT_IDS.includes(this.variantFilter)) return e.variant === this.variantFilter;
      return true;
    });

    // 已发现排前，其次按形态顺序
    filtered.sort((a, b) => {
      if (Boolean(a.rec) !== Boolean(b.rec)) return a.rec ? -1 : 1;
      return SPECIAL_VARIANT_IDS.indexOf(a.variant) - SPECIAL_VARIANT_IDS.indexOf(b.variant);
    });

    const cardsHtml =
      filtered.length === 0
        ? `<div class="empty-tip">尚未发现此形态的山海异珍，继续扬竿探索各片海域吧（异变记录永久保留）。</div>`
        : filtered
            .map(({ sp, variant, rec, isKoiExclusive }) => {
              const vm = getVariantMeta(variant);
              const meta = RARITY_META[sp.rarity] || RARITY_META.common;
              const inPond = this.sm.isVariantInPond(sp.id, variant);
              const exSkin = resolveExclusiveSkin(sp.id, variant);
              const thumb = getVariantFishThumbUrl(sp.id, variant) || getFishSpriteUrl(sp.id) || '';

              if (!rec) {
                return `
                  <div class="codex-card locked">
                    <div class="codex-row">
                      <img class="codex-img silhouette ${exSkin?.facingLeft ? 'flip-x' : ''}" src="${thumb}" alt="未发现异珍" loading="lazy" decoding="async" />
                      <div class="codex-info">
                        <div class="codex-top">
                          <span class="variant-tag v-${variant}" style="color:${vm.color};background:${vm.badgeBg}">${vm.name}</span>
                          <strong>${sp.name} · ？？？</strong>
                        </div>
                        <div class="codex-sub">出没：${getWaterById(sp.waterId).name}${isKoiExclusive ? ' · 四色鲤专属精绘' : ''}</div>
                      </div>
                    </div>
                  </div>
                `;
              }

              const firstWater = getWaterById(rec.firstWaterId || sp.waterId).name;
              return `
                <div class="codex-card variant-card">
                  <div class="codex-row">
                    <img class="codex-img ${exSkin?.facingLeft ? 'flip-x' : ''}" src="${thumb}" alt="${vm.name}${sp.name}" loading="lazy" decoding="async" />
                    <div class="codex-info">
                      <div class="codex-top">
                        <span class="variant-tag v-${variant}" style="color:${vm.color};background:${vm.badgeBg}">${vm.name}</span>
                        <span class="rarity-tag" style="color:${meta.color};background:${meta.badgeBg}">${meta.label}</span>
                        <strong>${sp.name}</strong>
                        ${inPond ? `<span class="pond-coll-tag">庭院收藏中</span>` : ''}
                      </div>
                      <div class="codex-sub">最大 ${rec.maxWeight.toFixed(2)} 斤 · 累计 ${rec.count} 尾 · ${'★'.repeat(rec.bestStars)}</div>
                      <div class="codex-lore">首获：${formatTime(rec.firstCaughtAt)} · ${firstWater}</div>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');

    this.elTownBody.innerHTML = `
      ${subTabsHtml}
      <div class="variant-summary-bar">
        <div>
          <div class="shop-item-name">万鱼异变 · 永久图鉴（已发现 ${foundVariantCount} / ${totalPossibleVariants}）</div>
          <div class="shop-item-desc">出售、赠送或转仓均永久保留发现记录；异变鱼默认受保护防误售。</div>
        </div>
      </div>
      <div class="codex-filter-bar">${filterBtns}</div>
      <div class="codex-grid">${cardsHtml}</div>
    `;

    this.bindCodexSubtabs();
    this.elTownBody.querySelectorAll('[data-var-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.variantFilter = btn.dataset.varFilter;
        this.renderTown();
      });
    });
  }

  // ========== 山海舆图（无 Emoji SVG 节点） ==========
  renderMapTab() {
    const curId = this.sm.state.currentWaterId;
    if (!WATERS.some((w) => w.id === this.selectedMapWaterId)) {
      this.selectedMapWaterId = curId;
    }
    const inspected = WATERS.find((w) => w.id === this.selectedMapWaterId) || WATERS[0];

    let routeSegmentsSvg = '';
    for (let i = 0; i < WATERS.length - 1; i++) {
      const a = WATERS[i];
      const b = WATERS[i + 1];
      const segUnlocked = this.sm.isWaterUnlocked(a.id) && this.sm.isWaterUnlocked(b.id);
      const mx = (a.mapPos.x + b.mapPos.x) / 2 + (i % 2 === 0 ? 18 : -18);
      const my = (a.mapPos.y + b.mapPos.y) / 2;
      routeSegmentsSvg += `
        <path
          d="M ${a.mapPos.x} ${a.mapPos.y} Q ${mx} ${my} ${b.mapPos.x} ${b.mapPos.y}"
          fill="none"
          stroke="${segUnlocked ? '#C9A45C' : 'rgba(138, 191, 190, 0.24)'}"
          stroke-width="${segUnlocked ? '2.6' : '2'}"
          stroke-dasharray="${segUnlocked ? '6 4' : '4 7'}"
          stroke-linecap="round"
        />
      `;
    }

    const nodesSvg = WATERS.map((w, idx) => {
      const unlocked = this.sm.isWaterUnlocked(w.id);
      const isCur = w.id === curId;
      const isSel = w.id === inspected.id;
      const { x, y } = w.mapPos;
      const isFinalBoss = w.id === 'guixu';

      if (unlocked) {
        return `
          <g class="map-node unlocked ${isSel ? 'selected' : ''}" data-inspect-water="${w.id}" style="cursor:pointer;">
            <circle cx="${x}" cy="${y}" r="${isCur ? 30 : 25}" fill="${w.palette.accent}" opacity="0.2" />
            ${
              isCur
                ? `<circle cx="${x}" cy="${y}" r="24" fill="none" stroke="#C9A45C" stroke-width="1.8" stroke-dasharray="4 3" class="map-pulse-ring" />`
                : ''
            }
            ${
              isSel
                ? `<circle cx="${x}" cy="${y}" r="21" fill="none" stroke="#F3E9D2" stroke-width="2.2" />`
                : ''
            }
            <circle cx="${x}" cy="${y}" r="15" fill="${w.palette.waterTop || '#287C72'}" stroke="#C9A45C" stroke-width="2" />
            ${
              isCur
                ? `<path d="M ${x - 1} ${y - 7} L ${x + 7} ${y + 2} L ${x - 1} ${y + 2} Z M ${x - 7} ${y + 4} L ${x + 7} ${y + 4} L ${x + 4} ${y + 7} L ${x - 4} ${y + 7} Z" fill="#F3E9D2" />`
                : `<path d="M ${x - 8} ${y + 3} Q ${x - 2} ${y - 7} ${x + 2} ${y - 1} Q ${x + 5} ${y - 5} ${x + 9} ${y + 3} Z" fill="#102B32" opacity="0.78" />`
            }
            <rect x="${x - 39}" y="${y + 18}" width="78" height="19" rx="9" fill="rgba(16, 43, 50, 0.9)" stroke="rgba(201,164,92,0.62)" stroke-width="1" />
            <text x="${x}" y="${y + 31}" text-anchor="middle" fill="#F3E9D2" font-size="11" font-weight="700">${w.name}</text>
          </g>
        `;
      }

      const cloudR = isFinalBoss ? 52 : 40;
      const labelText = idx >= 2 ? `迷雾 · ${w.name.slice(0, 4)}` : `阴影 · ${w.name}`;
      return `
        <g class="map-node locked ${isSel ? 'selected' : ''}" data-inspect-water="${w.id}" style="cursor:pointer;">
          <g filter="url(#ink-shadow-blur)" opacity="0.96">
            <ellipse cx="${x}" cy="${y + 2}" rx="${cloudR + 18}" ry="${cloudR * 0.78}" fill="#050e12" />
            <circle cx="${x - 26}" cy="${y - 4}" r="${cloudR * 0.6}" fill="#07141a" />
            <circle cx="${x + 26}" cy="${y - 3}" r="${cloudR * 0.56}" fill="#061217" />
          </g>
          ${
            isSel
              ? `<circle cx="${x}" cy="${y}" r="22" fill="none" stroke="rgba(201,164,92,0.75)" stroke-width="1.8" stroke-dasharray="4 3" />`
              : ''
          }
          <circle cx="${x}" cy="${y}" r="14" fill="#102B32" stroke="rgba(138, 191, 190, 0.36)" stroke-width="1.5" />
          <text x="${x}" y="${y + 4}" text-anchor="middle" fill="rgba(243, 233, 210, 0.75)" font-size="11" font-family="Songti SC, serif">${isFinalBoss ? '渊' : '封'}</text>
          <rect x="${x - 46}" y="${y + 18}" width="92" height="19" rx="9" fill="rgba(8, 19, 24, 0.88)" stroke="rgba(255,255,255,0.14)" stroke-width="1" />
          <text x="${x}" y="${y + 31}" text-anchor="middle" fill="rgba(200, 221, 229, 0.72)" font-size="10.5" font-weight="600">${labelText}</text>
        </g>
      `;
    }).join('');

    const insUnlocked = this.sm.isWaterUnlocked(inspected.id);
    const insIsCur = inspected.id === curId;
    const reqBoat = BOATS[inspected.requiredBoatLevel]?.name || '高阶船只';

    let detailActionHtml = '';
    if (insIsCur) {
      detailActionHtml = `<button class="btn-gold inline-ico center" id="btn-map-sail-now">${ICONS.sail}<span>当前锚地 · 立即出航</span></button>`;
    } else if (insUnlocked) {
      detailActionHtml = `<button class="btn-gold inline-ico center" data-pick-water="${inspected.id}">${ICONS.sail}<span>起锚前往【${inspected.name}】</span></button>`;
    } else {
      detailActionHtml = `<button class="btn-soft inline-ico center" id="btn-go-amu">${ICONS.sail}<span>前往阿木船坊造【${reqBoat}】</span></button>`;
    }

    const unlockedCount = WATERS.filter((w) => this.sm.isWaterUnlocked(w.id)).length;

    this.elTownBody.innerHTML = `
      <div class="map-top-bar">
        <div class="shop-section-title inline-ico" style="margin:0;">${ICONS.sail}<span>山海垂钓舆图（已辟 ${unlockedCount}/${WATERS.length} 域）</span></div>
        <div class="map-legend">
          <span><i class="leg-dot open"></i>已解锁</span>
          <span><i class="leg-dot fog"></i>未解锁</span>
        </div>
      </div>

      <div class="sea-chart-frame">
        <svg viewBox="0 0 360 432" class="sea-chart-svg" role="img" aria-label="山海垂钓舆图">
          <defs>
            <linearGradient id="chart-sea-grad" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stop-color="#19343b" />
              <stop offset="45%" stop-color="#102B32" />
              <stop offset="82%" stop-color="#0d1926" />
              <stop offset="100%" stop-color="#080e17" />
            </linearGradient>
            <filter id="ink-shadow-blur" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="8" />
            </filter>
            <pattern id="wave-tex" width="44" height="22" patternUnits="userSpaceOnUse">
              <path d="M0 11 Q11 5 22 11 T44 11" fill="none" stroke="rgba(210, 232, 226, 0.055)" stroke-width="1" />
            </pattern>
          </defs>

          <rect x="0" y="0" width="360" height="432" rx="14" fill="url(#chart-sea-grad)" />
          <rect x="0" y="0" width="360" height="432" rx="14" fill="url(#wave-tex)" />

          <path d="M0 432 L0 330 Q48 345 64 388 Q96 410 148 432 Z" fill="rgba(78, 108, 96, 0.28)" />
          <path d="M360 432 L360 280 Q320 302 314 354 Q306 396 272 432 Z" fill="rgba(50, 74, 76, 0.24)" />

          <g transform="translate(318, 392)" opacity="0.6">
            <circle r="20" fill="rgba(16,43,50,0.55)" stroke="#C9A45C" stroke-width="1" />
            <path d="M0 -15 L3.5 -3.5 L15 0 L3.5 3.5 L0 15 L-3.5 3.5 L-15 0 L-3.5 -3.5 Z" fill="#C9A45C" opacity="0.72" />
            <text x="0" y="-23" text-anchor="middle" fill="#C9A45C" font-size="9">北溟</text>
          </g>

          <g transform="translate(26, 28)" opacity="0.82">
            <rect x="-12" y="-12" width="24" height="54" rx="4" fill="#B63D31" stroke="#F3E9D2" stroke-width="1" />
            <text x="0" y="3" text-anchor="middle" fill="#F3E9D2" font-size="11" font-family="Songti SC, serif">山</text>
            <text x="0" y="17" text-anchor="middle" fill="#F3E9D2" font-size="11" font-family="Songti SC, serif">海</text>
            <text x="0" y="31" text-anchor="middle" fill="#F3E9D2" font-size="11" font-family="Songti SC, serif">图</text>
          </g>

          ${routeSegmentsSvg}
          ${nodesSvg}
        </svg>
      </div>

      <div class="map-detail-card ${insUnlocked ? 'open' : 'shadowed'}">
        <div class="map-detail-head">
          <div>
            <div class="shop-item-name inline-ico">
              ${insUnlocked ? ICONS.sail : ICONS.cloudLock}
              <span>${inspected.name}</span>
              <span class="sub-tag">${inspected.subtitle}</span>
            </div>
            <div class="map-detail-meta">
              <span>水深 0~${inspected.maxDepth}m</span>
              <span>·</span>
              <span>镇守：${insUnlocked ? inspected.bossName : '阴影笼罩（传闻：' + inspected.bossName + '）'}</span>
            </div>
          </div>
          <span class="map-status ${insIsCur ? 'current' : insUnlocked ? 'current' : 'locked'}">
            ${insIsCur ? '当前锚地' : insUnlocked ? '已开辟' : '未解锁'}
          </span>
        </div>
        <div class="shop-item-desc" style="margin-top:6px;">${inspected.description}</div>
        <div class="shop-item-desc" style="color:var(--sky-cyan);">水文特性：${inspected.mechanicHint}</div>
        <div class="map-detail-action">${detailActionHtml}</div>
      </div>
    `;

    this.elTownBody.querySelectorAll('[data-inspect-water]').forEach((node) => {
      node.addEventListener('click', () => {
        this.selectedMapWaterId = node.dataset.inspectWater;
        this.renderTown();
      });
    });

    this.elTownBody.querySelectorAll('[data-pick-water]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pickWater;
        const res = this.sm.selectWater(id);
        if (res.ok) {
          this.callbacks.onSelectWater?.(id);
          this.callbacks.onToast?.(`已起锚前往【${getWaterById(id).name}】`);
          this.closeTown();
          this.callbacks.onSailOut?.();
        }
      });
    });

    document.getElementById('btn-map-sail-now')?.addEventListener('click', () => {
      this.closeTown();
      this.callbacks.onSailOut?.();
    });

    document.getElementById('btn-go-amu')?.addEventListener('click', () => {
      this.activeTab = 'shops';
      this.selectedNpcId = 'amu';
      this.renderTown();
    });
  }

  // ========== 调试调参 HUD（仅本机 ?debug=1 挂载） ==========
  renderDebugPanel() {
    const body = document.getElementById('debug-body');
    const fields = [
      { key: 'sinkSpeedMps', label: '鱼钩下沉速度 (m/s)', min: 2, max: 10, step: 0.5 },
      { key: 'biteWindowSec', label: '咬钩提竿窗口 (秒)', min: 1.2, max: 5, step: 0.2 },
      { key: 'tensionCalmRise', label: '平静收线张力增幅', min: 10, max: 50, step: 2 },
      { key: 'tensionSurgeRise', label: '红光冲刺张力增幅', min: 35, max: 120, step: 5 },
      { key: 'tensionCoolFall', label: '松手泄力降温速度', min: 20, max: 90, step: 4 },
      { key: 'reelProgressRate', label: '基础收线拉近速度', min: 14, max: 50, step: 2 },
    ];

    body.innerHTML = `
      ${fields
        .map(
          (f) => `
          <label class="dbg-row">
            <span>${f.label}: <strong id="val-${f.key}">${tuning[f.key]}</strong></span>
            <input type="range" data-tune="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${tuning[f.key]}" />
          </label>
        `
        )
        .join('')}
      <div class="dbg-actions">
        <button class="btn-mini gold" id="dbg-add-gold">+1000文</button>
        <button class="btn-mini gold" id="dbg-max-all">全图神装测试</button>
        <button class="btn-mini" id="dbg-spawn-boss">召领主与巨影</button>
        <button class="btn-mini" id="dbg-weather">切天气</button>
        <button class="btn-mini" id="dbg-reset-tune">恢复默认</button>
        <button class="btn-mini danger" id="dbg-reset-save">清档重开</button>
      </div>
      <div class="shop-item-desc" style="margin-top:10px;color:var(--gold);">包 C2 异变测试（仅本机开发环境）：</div>
      <div class="dbg-actions" style="margin-top:5px;">
        <button class="btn-mini ${!this.devForcedVariant ? 'gold' : ''}" data-dbg-var="">随机</button>
        <button class="btn-mini ${this.devForcedVariant === 'ink' ? 'gold' : ''}" data-dbg-var="ink">必出墨染</button>
        <button class="btn-mini ${this.devForcedVariant === 'gold' ? 'gold' : ''}" data-dbg-var="gold">必出金鳞</button>
        <button class="btn-mini ${this.devForcedVariant === 'moon' ? 'gold' : ''}" data-dbg-var="moon">必出月华</button>
        <button class="btn-mini ${this.devForcedVariant === 'dragon' ? 'gold' : ''}" data-dbg-var="dragon">必出龙纹</button>
        <button class="btn-mini gold" id="dbg-grant-four-koi">赠四色青鲤</button>
      </div>
    `;

    body.querySelectorAll('[data-tune]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.tune;
        tuning[key] = Number(inp.value);
        document.getElementById(`val-${key}`).textContent = String(tuning[key]);
      });
    });

    document.getElementById('dbg-add-gold')?.addEventListener('click', () => {
      this.sm.state.gold += 1000;
      this.sm.emit();
      this.renderTown();
    });

    document.getElementById('dbg-max-all')?.addEventListener('click', () => {
      this.sm.state.gold += 50000;
      this.sm.state.rodLevel = RODS.length - 1;
      this.sm.state.boatLevel = BOATS.length - 1;
      this.sm.state.backpackLevel = BACKPACKS.length - 1;
      this.sm.state.storageLevel = STORAGE_BOXES.length - 1;
      for (const b of BAITS) {
        this.sm.state.baits[b.id] = (this.sm.state.baits[b.id] || 0) + 20;
      }
      this.sm.state.durability = this.sm.getMaxDurability();
      this.sm.emit();
      this.callbacks.onToast?.('已解锁全部 7 大海域与神装');
      this.renderTown();
    });

    document.getElementById('dbg-spawn-boss')?.addEventListener('click', () => {
      const names = this.callbacks.onSpawnBoss?.() || [];
      this.callbacks.onToast?.(names.length ? `已召唤：${names.join('、')}` : '当前水域无领主');
    });

    document.getElementById('dbg-weather')?.addEventListener('click', () => {
      const w = this.callbacks.onCycleWeather?.();
      if (w) this.callbacks.onToast?.(`已切换天色：【${w.name}】`);
    });

    document.getElementById('dbg-reset-tune')?.addEventListener('click', () => {
      resetTuning();
      for (const f of fields) {
        const inp = body.querySelector(`[data-tune="${f.key}"]`);
        if (inp) inp.value = String(DEFAULT_TUNING[f.key]);
        const val = document.getElementById(`val-${f.key}`);
        if (val) val.textContent = String(DEFAULT_TUNING[f.key]);
      }
    });

    document.getElementById('dbg-reset-save')?.addEventListener('click', () => {
      this.sm.resetSave();
      this.callbacks.onSelectWater?.(this.sm.state.currentWaterId);
      this.callbacks.onToast?.('当前存档槽已清空重开');
      this.renderTown();
    });

    body.querySelectorAll('[data-dbg-var]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.dbgVar || null;
        this.devForcedVariant = this.callbacks.onSetForcedVariant?.(v) || null;
        this.callbacks.onToast?.(
          this.devForcedVariant
            ? `开发模式：下次必出【${getVariantMeta(this.devForcedVariant).name}】`
            : '开发模式：已恢复自然随机异变概率'
        );
        this.renderDebugPanel();
      });
    });

    document.getElementById('dbg-grant-four-koi')?.addEventListener('click', () => {
      this.callbacks.onGrantFourKoi?.();
      this.renderTown();
    });
  }
}
