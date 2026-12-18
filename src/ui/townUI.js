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
} from '../config/variants.js';
import { tuning, DEFAULT_TUNING, resetTuning } from '../config/tuning.js';
import { getFishIllustrationUrl } from '../render/fishArtist.js';
import {
  getFishSpriteUrl,
  getVariantFishThumbUrl,
  isFishThumbFacingLeft,
  preloadTownScene,
  preloadShopScenes,
  getTownBackdropEntry,
  getTownBackdropUrl,
  getShopSceneUrl,
  preloadPondAssets,
  scheduleIdle,
} from '../render/assetLoader.js';
import { perfProfile } from '../engine/perf.js';
import { ICONS } from './icons.js';

function formatTime(ts) {
  if (!ts) return '未保存';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getBaitLedgerIcon(baitId) {
  if (baitId === 'wheat_bait') return ICONS.kitWheat;
  if (baitId === 'worm_bait') return ICONS.kitWorm;
  if (baitId === 'shrimp_bait') return ICONS.kitFishSell;
  if (baitId === 'spirit_bait') return ICONS.kitDew;
  if (baitId === 'dragon_incense') return ICONS.kitLamp;
  return ICONS.kitDew;
}

const SHOP_SECTION_LABELS = {
  linniang: '今日饵料',
  laolu: '铺中器物',
  amu: '船坊图样',
};

const TAB_PAGE_TITLES = {
  shops: '青溪古镇',
  quests: '青溪悬赏榜',
  bags: '小院背箱',
  codex: '山海鱼谱',
  map: '山海舆图',
};

export class TownUIController {
  constructor(stateManager, audio, callbacks) {
    this.sm = stateManager;
    this.audio = audio;
    this.callbacks = callbacks || {};

    this.activeTab = 'scene'; // scene | shops | quests | bags | codex | map
    this.selectedNpcId = 'linniang';
    this.selectedMapWaterId = stateManager.state.currentWaterId || 'qingxi';
    this.codexMode = 'species'; // 'species' | 'variants'
    this.codexWaterFilter = 'all';
    this.variantFilter = 'all';
    this.devForcedVariant = null;
    this.npcSpeech = {};
    this.giftPickerNpcId = null;

    this.townZones = ART_ASSETS.scenes.town.qingxi.fallbackZones;
    this.townRequestToken = 0;
    this.townBgReady = false;
    this.townBgFailed = false;
    this.townUseSimpleMenu = false;
    this.savedSceneScroll = 0;

    this.elTown = document.getElementById('town-overlay');
    this.elTownBody = document.getElementById('town-body');
    this.elDebugPanel = document.getElementById('debug-panel');
    this.elSavePanel = document.getElementById('save-panel');
    this.elSaveBody = document.getElementById('save-body');
    this.enableDebug = Boolean(this.callbacks.enableDebug && this.elDebugPanel);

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
    const dbgClose = document.getElementById('btn-debug-close');
    if (dbgClose && this.elDebugPanel) {
      dbgClose.addEventListener('click', () => {
        this.elDebugPanel.classList.add('hidden');
      });
    }

    document.getElementById('btn-save-close')?.addEventListener('click', () => {
      this.elSavePanel.classList.add('hidden');
    });
  }

  /** Esc 逐级返回（由 main.js 统一调度调用） */
  handleEscapeKey() {
    if (!this.elSavePanel.classList.contains('hidden')) {
      this.elSavePanel.classList.add('hidden');
      return true;
    }
    if (this.elDebugPanel && !this.elDebugPanel.classList.contains('hidden')) {
      this.elDebugPanel.classList.add('hidden');
      return true;
    }
    if (!this.elTown.classList.contains('hidden')) {
      if (this.activeTab !== 'scene') {
        this.goBackToTownScene();
        return true;
      }
    }
    return false;
  }

  goBackToTownScene() {
    this.activeTab = 'scene';
    this.giftPickerNpcId = null;
    this.renderTown();
    if (this.elTownBody) {
      this.elTownBody.scrollTop = this.savedSceneScroll || 0;
    }
  }

  openTown(defaultTab = 'scene', npcId = null) {
    this.activeTab = defaultTab;
    if (npcId) this.selectedNpcId = npcId;
    this.giftPickerNpcId = null;
    this.townUseSimpleMenu = false;
    const token = ++this.townRequestToken;

    this.elTown.classList.remove('hidden');
    this.audio.setSceneMode?.('town');

    const bgEntry = getTownBackdropEntry();
    this.townBgReady = Boolean(bgEntry.ready && bgEntry.img && !bgEntry.failed);
    this.townBgFailed = Boolean(bgEntry.failed);

    this.renderTown();

    preloadTownScene({ priority: 'high' }).then(({ bgOk, zones }) => {
      if (token !== this.townRequestToken || this.elTown.classList.contains('hidden')) return;
      this.townZones = zones;
      this.townBgReady = Boolean(bgOk);
      this.townBgFailed = !bgOk;
      if (this.activeTab === 'scene') {
        this.renderTown();
      }
    });

    // 古镇空闲时预解码三家店铺 2:1 实景图与青溪别院素材
    scheduleIdle(() => {
      preloadShopScenes({ priority: 'low' });
      preloadPondAssets({ priority: 'low' });
    }, 900);
  }

  closeTown() {
    this.townRequestToken += 1;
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

  /** 生成古镇底部的动态真实线索（无有效线索时返回空字符串自动隐藏） */
  computeTownHint() {
    const s = this.sm.state;
    const claimable = this.sm.getClaimableQuestCount();
    if (claimable > 0) {
      return `「悬赏榜有 ${claimable} 项赏赐待领，不妨前去揭榜。」`;
    }
    const bagCap = this.sm.getBackpackGear().capacity;
    if (s.backpack.length >= bagCap) {
      return '「随身鱼护已满，可去茶楼售鱼，或收进小院背箱。」';
    }
    if ((s.boatLevel >= 1 || s.currentWaterId === 'luhua') && !s.codex?.ancient_shadow_catfish) {
      return '「芦花深处有流萤，去茶楼问问林娘。」';
    }
    const pond = this.sm.getPondState();
    if (!pond.unlockedDecors?.pond_lotus && (s.backpack.length > 0 || s.storage.length > 0)) {
      return '「小院活水初清，放一尾爱鱼入池可见荷花初绽。」';
    }
    if (pond.unlockedDecors?.pond_lotus && !pond.unlockedDecors?.pond_lamp) {
      const distinct = new Set(pond.fishes.map((f) => f.fishId)).size;
      return `「三种不同鱼类同游别院可点古灯（当前 ${distinct}/3 种）。」`;
    }
    return '';
  }

  renderSubPageHeader(centerTitle) {
    const gold = this.sm.state.gold;
    return `
      <header class="qx-sub-header">
        <button class="qx-back-btn" id="btn-qx-back" aria-label="返回青溪古镇">〈 古镇</button>
        <div class="qx-sub-title">${centerTitle}</div>
        <div class="qx-coin-display" aria-label="当前铜钱">${ICONS.kitCoin}<strong>${gold} 文</strong></div>
      </header>
    `;
  }

  bindSubHeader() {
    document.getElementById('btn-qx-back')?.addEventListener('click', () => {
      this.audio.playJig();
      this.goBackToTownScene();
    });
  }

  // ==================== 典籍存档卷册（3 槽位 + JSON 导入导出） ====================
  renderSavePanel() {
    const slots = this.sm.getSlotSummaries();
    const curSlot = this.sm.activeSlot;
    const savedTime = formatTime(this.sm.state.lastSavedAt);

    const slotCards = slots
      .map((info) => {
        if (info.empty) {
          return `
            <div class="qx-ledger-row save-slot-row ${info.active ? 'is-current' : ''}">
              <div class="qx-ledger-info">
                <div class="qx-ledger-name">卷 ${info.slot} ${info.active ? '<span class="qx-red-tag">当前</span>' : ''}</div>
                <div class="qx-ledger-desc">空白典籍槽</div>
              </div>
              <div class="qx-row-actions">
                <button class="qx-btn-jade sm" data-save-to="${info.slot}">存入此卷</button>
              </div>
            </div>
          `;
        }
        return `
          <div class="qx-ledger-row save-slot-row ${info.active ? 'is-current' : ''}">
            <div class="qx-ledger-info">
              <div class="qx-ledger-name">卷 ${info.slot} ${info.active ? '<span class="qx-red-tag">当前</span>' : ''} <span class="qx-meta-muted">${formatTime(info.lastSavedAt)}</span></div>
              <div class="qx-ledger-desc">${info.waterName} · ${info.boatName} · ${info.gold} 文 · 鱼谱 ${info.codexCount}/${FISH_SPECIES.length}</div>
            </div>
            <div class="qx-row-actions">
              <button class="qx-btn-jade sm" data-save-to="${info.slot}">覆盖</button>
              ${!info.active ? `<button class="qx-btn-outline sm" data-load-slot="${info.slot}">读取</button>` : ''}
              <button class="qx-btn-danger sm" data-del-slot="${info.slot}">清空</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.elSaveBody.innerHTML = `
      <div class="qx-save-banner">
        <div>
          <div class="qx-ledger-name">自动留档运行中（卷 ${curSlot}）</div>
          <div class="qx-ledger-desc">最近留档：${savedTime}</div>
        </div>
        <button class="qx-btn-jade sm" id="btn-quick-save">立即留档</button>
      </div>
      <div class="qx-ledger-list">${slotCards}</div>
      <div class="qx-save-io">
        <button class="qx-btn-outline inline-ico" id="btn-export-save">${ICONS.exportDoc}<span>导出备份 (.json)</span></button>
        <label class="qx-btn-outline inline-ico file-label">
          ${ICONS.importDoc}<span>导入典籍</span>
          <input type="file" id="inp-import-save" accept=".json,application/json" style="display:none;" />
        </label>
      </div>
    `;

    document.getElementById('btn-quick-save')?.addEventListener('click', () => {
      const res = this.sm.saveToSlot(this.sm.activeSlot);
      this.audio.playCoin();
      this.callbacks.onToast?.(res.ok ? `已手动保存至卷 ${this.sm.activeSlot}` : res.msg);
      this.renderSavePanel();
    });

    this.elSaveBody.querySelectorAll('[data-save-to]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.saveTo);
        this.sm.activeSlot = slot;
        const res = this.sm.saveToSlot(slot);
        this.audio.playCoin();
        this.callbacks.onToast?.(res.ok ? `已保存至卷 ${slot}` : res.msg);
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
          this.callbacks.onToast?.(`已读取卷 ${slot}（${this.sm.getCurrentWater().name}）`);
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
        this.callbacks.onToast?.(`已清空卷 ${slot}`);
        this.renderSavePanel();
        this.renderTown();
      });
    });

    document.getElementById('btn-export-save')?.addEventListener('click', () => {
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

    document.getElementById('inp-import-save')?.addEventListener('change', (e) => {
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

  // ==================== 路由分发 ====================
  renderTown() {
    if (this.elTown.classList.contains('hidden')) return;
    const isScene = this.activeTab === 'scene';
    this.elTownBody.classList.toggle('is-scene-mode', isScene);
    this.elTownBody.classList.toggle('is-shop-mode', this.activeTab === 'shops');

    if (this.activeTab === 'scene') this.renderTownScene();
    else if (this.activeTab === 'shops') this.renderShopsTab();
    else if (this.activeTab === 'quests') this.renderQuestsTab();
    else if (this.activeTab === 'bags') this.renderBagsTab();
    else if (this.activeTab === 'codex') this.renderCodexTab();
    else if (this.activeTab === 'map') this.renderMapTab();
  }

  // ==================== 主场景：青溪古镇 · 宣纸画卷 + 木质竖匾 ====================
  renderTownScene() {
    const s = this.sm.state;
    const townMeta = ART_ASSETS.scenes.town.qingxi;
    const plaques = townMeta.plaqueAnchors || {};
    const claimCount = this.sm.getClaimableQuestCount();
    const bpCap = this.sm.getBackpackGear().capacity;
    const stCap = this.sm.getStorageGear().capacity;
    const bagFull = s.backpack.length >= bpCap;
    const pond = this.sm.getPondState();
    const pondCap = this.sm.getPondCapacity();
    const weather = this.callbacks.getWeather?.() || { id: 'sunny', name: '晴昼', hint: '天朗气清，水色通透' };
    const hintLine = this.computeTownHint();

    const topBarHtml = `
      <header class="qx-town-top">
        <div class="qx-town-brand">
          <div class="qx-title-row">
            <h1 class="qx-town-title">青溪古镇</h1>
            <span class="qx-seal-v" aria-hidden="true">江<br />南</span>
          </div>
          <div class="qx-status-meta">
            <button class="qx-meta-link" id="btn-town-weather" title="查看当前天色">${weather.name}</button>
            <span class="qx-meta-dot">·</span>
            <button class="qx-meta-link" id="btn-town-open-bags" title="前往小院背箱">鱼护 ${s.backpack.length}/${bpCap}　背箱 ${s.storage.length}/${stCap}</button>
          </div>
        </div>
        <div class="qx-coin-display" aria-label="当前铜钱">${ICONS.kitCoin}<strong>${s.gold} 文</strong></div>
      </header>
    `;

    const bottomBarHtml = `
      <footer class="qx-town-footer">
        ${hintLine ? `<div class="qx-town-hint">${hintLine}</div>` : ''}
        <div class="qx-copper-rule"></div>
        <nav class="qx-bottom-nav" aria-label="古镇功能入口">
          <button class="qx-nav-item" data-quick-tab="codex">
            ${ICONS.kitCodex}
            <span>鱼谱</span>
          </button>
          <button class="qx-nav-item" data-quick-tab="map">
            ${ICONS.kitMap}
            <span>舆图</span>
          </button>
          <button class="qx-nav-item" id="btn-scene-save">
            ${ICONS.kitArchive}
            <span>典籍</span>
          </button>
          <button class="qx-depart-btn" id="btn-sail-out">
            <span class="qx-depart-inner">
              ${ICONS.kitBoat}
              <span>出 航</span>
            </span>
          </button>
        </nav>
      </footer>
    `;

    // 降级简洁菜单（底图加载失败或用户主动切换）
    if (this.townBgFailed || this.townUseSimpleMenu) {
      this.elTownBody.innerHTML = `
        <div class="qx-scene-page qx-anim-in">
          ${topBarHtml}
          <div class="qx-fallback-wrap">
            <div class="qx-fallback-note">${
              this.townBgFailed ? '古镇画卷未能加载，已切换至简洁名录，所有功能正常可用。' : '青溪古镇 · 坊市名录'
            }</div>
            <div class="qx-fallback-grid">
              <button class="qx-fb-item" data-town-zone="tea"><strong>林娘 · 茶楼</strong><span>灵饵补给 · 鲜鱼收购${bagFull ? '（可售）' : ''}</span></button>
              <button class="qx-fb-item" data-town-zone="home"><strong>青溪别院</strong><span>活水鱼池 (${pond.fishes.length}/${pondCap}) · 背箱</span></button>
              <button class="qx-fb-item" data-town-zone="tackle"><strong>老鲁 · 渔具铺</strong><span>钓竿升级 · 鱼护扩容</span></button>
              <button class="qx-fb-item" data-town-zone="boat"><strong>阿木 · 船坊</strong><span>船只造坊 · 存箱扩建</span></button>
              <button class="qx-fb-item" data-town-zone="quests"><strong>悬赏榜</strong><span>日常委托与试炼${claimCount > 0 ? `（${claimCount}可领）` : ''}</span></button>
              <button class="qx-fb-item is-red" data-town-zone="depart"><strong>渡口 · 出航</strong><span>解缆离港，再探山海</span></button>
            </div>
          </div>
          ${bottomBarHtml}
        </div>
      `;
      this.bindTownSceneActions(weather);
      return;
    }

    // 底图 decode 未就绪：宣纸过渡态（零悬空热区）
    if (!this.townBgReady) {
      this.elTownBody.innerHTML = `
        <div class="qx-scene-page qx-anim-in">
          ${topBarHtml}
          <div class="qx-map-viewport">
            <div class="qx-loading-paper">
              <div class="qx-loading-title">青溪画卷徐展…</div>
              <div class="qx-loading-sub">正在静候烟柳坊市就绪</div>
              <button class="qx-btn-outline sm" id="btn-town-simple-menu">进入简洁名录</button>
            </div>
          </div>
          ${bottomBarHtml}
        </div>
      `;
      document.getElementById('btn-town-simple-menu')?.addEventListener('click', () => {
        this.townUseSimpleMenu = true;
        this.renderTown();
      });
      this.bindTownSceneActions(weather);
      return;
    }

    // 正常实景：建筑整块热区（包含竖匾）+ 木质竖匾 + 宣纸上下柔雾羽化
    const zones = this.townZones || townMeta.fallbackZones;
    const zoneHtml = zones
      .map((z) => {
        const [left, top, width, height] = z.rect;
        const pa = plaques[z.id] || {
          u: left + width * 0.5,
          v: top + height * 0.18,
          shortLabel: z.label,
        };
        const chars = Array.from(pa.shortLabel || z.label)
          .map((ch) => `<span>${ch}</span>`)
          .join('');
        const isDepart = z.id === 'depart';
        const hasBadge = z.id === 'quests' && claimCount > 0;
        const styleHit = `left:${(left * 100).toFixed(2)}%;top:${(top * 100).toFixed(2)}%;width:${(width * 100).toFixed(2)}%;height:${(height * 100).toFixed(2)}%;`;
        const stylePlaque = `left:${(pa.u * 100).toFixed(2)}%;top:${(pa.v * 100).toFixed(2)}%;`;
        return `
          <button class="qx-hit-zone" data-town-zone="${z.id}" style="${styleHit}" aria-label="${z.label}"></button>
          <button class="qx-wood-plaque ${isDepart ? 'is-depart' : ''}" data-town-zone="${z.id}" style="${stylePlaque}" aria-label="${z.label}">
            <i class="qx-plaque-hook" aria-hidden="true"></i>
            <span class="qx-plaque-body">
              <span class="qx-plaque-inner">${chars}</span>
            </span>
            <i class="qx-plaque-tassel" aria-hidden="true"></i>
            ${hasBadge ? `<em class="qx-plaque-badge">${claimCount}</em>` : ''}
          </button>
        `;
      })
      .join('');

    const ambientFxHtml =
      perfProfile.lowPower || perfProfile.reducedMotion
        ? ''
        : `
          <div class="town-ambient-fx" aria-hidden="true">
            <span class="town-glow g-tea-2"></span>
            <span class="town-glow g-dock"></span>
            <span class="town-water-shimmer s-1"></span>
            <span class="town-water-shimmer s-2"></span>
          </div>
        `;

    this.elTownBody.innerHTML = `
      <div class="qx-scene-page qx-anim-in">
        ${topBarHtml}
        <div class="qx-map-viewport" id="town-scene-viewport">
          <div class="qx-map-frame" id="town-scene-frame">
            <img class="town-scene-img" src="${getTownBackdropUrl()}" alt="青溪古镇全景" decoding="async" />
            ${ambientFxHtml}
            <div class="qx-map-fog-top" aria-hidden="true"></div>
            <div class="qx-map-fog-bottom" aria-hidden="true"></div>
            ${zoneHtml}
          </div>
        </div>
        ${bottomBarHtml}
      </div>
    `;

    this.fitTownSceneFrame();
    this.bindTownSceneActions(weather);
  }

  bindTownSceneActions(weather) {
    document.getElementById('btn-town-weather')?.addEventListener('click', () => {
      this.callbacks.onToast?.(`当前【${weather.name}】：${weather.hint}`);
    });

    document.getElementById('btn-town-open-bags')?.addEventListener('click', () => {
      this.audio.playJig();
      this.savedSceneScroll = this.elTownBody?.scrollTop || 0;
      this.activeTab = 'bags';
      this.renderTown();
    });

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
        this.savedSceneScroll = this.elTownBody?.scrollTop || 0;
        this.activeTab = btn.dataset.quickTab;
        this.renderTown();
      });
    });

    document.getElementById('btn-scene-save')?.addEventListener('click', () => {
      this.audio.playJig();
      this.openSavePanel();
    });

    document.getElementById('btn-sail-out')?.addEventListener('click', () => {
      this.closeTown();
      this.callbacks.onSailOut?.();
    });
  }

  fitTownSceneFrame() {
    const vp = document.getElementById('town-scene-viewport');
    const frame = document.getElementById('town-scene-frame');
    if (!vp || !frame) return;
    const townMeta = ART_ASSETS.scenes.town.qingxi;
    const aspect = townMeta.naturalW / townMeta.naturalH;
    const availW = Math.max(120, vp.clientWidth);
    const availH = Math.max(160, vp.clientHeight);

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
    this.savedSceneScroll = this.elTownBody?.scrollTop || 0;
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

  // ==================== 三家店铺实景 + 古代货簿 ====================
  renderShopsTab() {
    const s = this.sm.state;
    const npc = NPCS.find((n) => n.id === this.selectedNpcId) || NPCS[0];
    const affInfo = this.sm.getNpcAffinityInfo(npc.id);
    const discPct = Math.round(affInfo.current.discount * 100);
    const chatted = s.npcChattedThisTrip[npc.id];
    const speech = this.npcSpeech[npc.id] || npc.greeting;
    const shopImgUrl = getShopSceneUrl(npc.id);
    const sectionTitle = SHOP_SECTION_LABELS[npc.id] || `${npc.shopName}货簿`;

    // 竖排店名与朱砂姓名印（动态文字）
    const verticalNameChars = Array.from(npc.shopName)
      .map((ch) => `<span>${ch}</span>`)
      .join('');
    const verticalSealChars = Array.from(npc.name).join('<br />');

    // 赠鱼列表（严格跳过受保护异变鱼与鱼池中的鱼）
    const giftCandidates = [
      ...s.backpack.filter((c) => !c.protected).map((c) => ({ ...c, source: 'backpack' })),
      ...s.storage.filter((c) => !c.protected).map((c) => ({ ...c, source: 'storage' })),
    ];
    const protectedCount =
      s.backpack.filter((c) => c.protected).length + s.storage.filter((c) => c.protected).length;

    let giftHtml = '';
    if (this.giftPickerNpcId === npc.id) {
      if (giftCandidates.length === 0) {
        giftHtml = `
          <div class="qx-gift-drawer">
            <div class="qx-ledger-desc">${
              protectedCount > 0
                ? `当前仅存 ${protectedCount} 尾受保护的异变鱼（为防误赠已自动跳过，可在小院背箱解除保护）。`
                : '鱼护和存储箱暂无可赠鲜鱼，先出海钓几尾吧。'
            }</div>
          </div>
        `;
      } else {
        giftHtml = `
          <div class="qx-gift-drawer">
            <div class="qx-gift-head">选一尾鲜鱼赠予${npc.name}（偏好鱼涨 1.5 倍好感${
              protectedCount > 0 ? ` · 已保护跳过 ${protectedCount} 尾异变鱼` : ''
            }）</div>
            <div class="qx-gift-chips">
              ${giftCandidates
                .slice(0, 14)
                .map((c) => {
                  const sp = getFishById(c.fishId);
                  const loved = npc.favoriteFishIds.includes(c.fishId);
                  const isVar = isSpecialVariant(c.variant);
                  return `
                    <button class="qx-gift-chip ${loved ? 'is-loved' : ''}" data-gift-uid="${c.uid}" data-gift-src="${c.source}">
                      ${isVar ? `[${getVariantMeta(c.variant).name}] ` : ''}${sp?.name || '鲜鱼'} ${c.weight}斤${loved ? ' · 偏爱' : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
      }
    }

    // 古代货簿商品行（全部读取真实配置、真实好感折扣与真实金币余量）
    let ledgerRowsHtml = '';
    if (npc.id === 'linniang') {
      const sellableCount = s.backpack.filter((c) => !c.protected).length;
      const protBpCount = s.backpack.filter((c) => c.protected).length;
      const linBonus = Math.round(getAffinityTier(s.npcAffinity.linniang || 0).current.discount * 75);
      const estGold = s.backpack
        .filter((c) => !c.protected)
        .reduce((acc, item) => acc + Math.round(item.price * (1 + affInfo.current.discount * 0.75)), 0);

      ledgerRowsHtml += `
        <div class="qx-ledger-row">
          <div class="qx-ledger-ico">${ICONS.kitFishSell}</div>
          <div class="qx-ledger-info">
            <div class="qx-ledger-name">鲜鱼收购</div>
            <div class="qx-ledger-desc">${
              sellableCount > 0
                ? `可售 ${sellableCount} 尾（约 ${estGold} 文${linBonus > 0 ? ` · 情分+${linBonus}%` : ''}）${
                    protBpCount > 0 ? ` · 保留${protBpCount}尾异变` : ''
                  }`
                : protBpCount > 0
                  ? `鱼护中 ${protBpCount} 尾均为受保护异变鱼`
                  : '随身鱼护暂无可售鲜鱼'
            }</div>
          </div>
          <button class="${sellableCount > 0 ? 'qx-btn-jade' : 'qx-btn-outline'}" id="btn-lin-sell-all" ${sellableCount === 0 ? 'disabled' : ''}>
            ${sellableCount > 0 ? '全部卖出' : '无可售'}
          </button>
        </div>
      `;

      for (const bait of BAITS) {
        const finalPrice = this.sm.getNpcPrice('linniang', bait.price);
        const hasDisc = finalPrice < bait.price;
        const owned = s.baits[bait.id] || 0;
        const canAfford = s.gold >= finalPrice;
        const shortage = finalPrice - s.gold;
        ledgerRowsHtml += `
          <div class="qx-ledger-row">
            <div class="qx-ledger-ico">${getBaitLedgerIcon(bait.id)}</div>
            <div class="qx-ledger-info">
              <div class="qx-ledger-name">${bait.name} <span class="qx-meta-muted">×${bait.bundle}份 · 现有 ${owned}</span></div>
              <div class="qx-ledger-desc">${bait.sizeLabel ? `${bait.sizeLabel} · ` : ''}${bait.depthHint} · ${bait.desc}</div>
            </div>
            <button class="${canAfford ? 'qx-btn-jade' : 'qx-btn-outline is-short'}" data-buy-bait="${bait.id}">
              <span>${hasDisc ? `<s class="qx-old-price">${bait.price}</s>` : ''}${finalPrice} 文</span>
              ${!canAfford ? `<small>尚缺 ${shortage} 文</small>` : ''}
            </button>
          </div>
        `;
      }
    } else if (npc.id === 'laolu') {
      ledgerRowsHtml += this.renderLedgerUpgradeRow('rod', RODS, s.rodLevel, 'laolu', ICONS.kitRod, (cur, next) =>
        `${cur.name}升阶 · 拉力 ${cur.power}→${next.power} · 控线 +${Math.round((next.tensionControl - cur.tensionControl) * 100)}%`
      );
      ledgerRowsHtml += this.renderLedgerUpgradeRow('backpack', BACKPACKS, s.backpackLevel, 'laolu', ICONS.kitBasket, (cur, next) =>
        `鱼护容量 ${cur.capacity}尾 → ${next.capacity}尾 · ${next.desc}`
      );
      ledgerRowsHtml += this.renderPaperSkinSwitcher('rod', '已拥有钓竿外观（幻化 · 保留满阶属性）', RODS, s.rodLevel, this.sm.getDisplayRod().level);
    } else if (npc.id === 'amu') {
      ledgerRowsHtml += this.renderLedgerUpgradeRow('boat', BOATS, s.boatLevel, 'amu', ICONS.kitBoat, (cur, next) =>
        `${next.unlockText ? `${next.unlockText} · ` : ''}探深 ${cur.maxDepth}m→${next.maxDepth}m · 耐久 ${cur.maxDurability}→${next.maxDurability}`
      );
      ledgerRowsHtml += this.renderLedgerUpgradeRow('storage', STORAGE_BOXES, s.storageLevel, 'amu', ICONS.kitBox, (cur, next) =>
        `小院存箱 ${cur.capacity}尾 → ${next.capacity}尾 · ${next.desc}`
      );
      ledgerRowsHtml += this.renderPaperSkinSwitcher('boat', '已拥有船只换乘（幻化 · 保留满阶性能）', BOATS, s.boatLevel, this.sm.getDisplayBoat().level);
    }

    // 底部三居民快捷换店栏（顺序对齐设计稿：林娘 · 老鲁 · 阿木）
    const shopOrder = ['linniang', 'laolu', 'amu'];
    const switchHtml = shopOrder
      .map((id) => {
        const item = getNpcById(id);
        const isCur = item.id === npc.id;
        return `
          <button class="qx-shop-switch-btn ${isCur ? 'active' : ''}" data-select-npc="${item.id}" aria-current="${isCur ? 'page' : 'false'}">
            <strong>${item.name}</strong>
            <span>${item.shopName}</span>
          </button>
        `;
      })
      .join('');

    this.elTownBody.innerHTML = `
      <div class="qx-shop-page qx-anim-in">
        ${this.renderSubPageHeader('青 溪 古 镇')}
        <div class="qx-shop-scroll">
          <div class="qx-shop-hero">
            ${
              shopImgUrl
                ? `<img class="qx-shop-hero-img" src="${shopImgUrl}" alt="${npc.shopName}" decoding="async" onerror="this.style.display='none'" />`
                : ''
            }
            <div class="qx-hero-wash-left" aria-hidden="true"></div>
            <div class="qx-hero-fog-top" aria-hidden="true"></div>
            <div class="qx-hero-fog-bottom" aria-hidden="true"></div>
            <div class="qx-hero-title-group">
              <div class="qx-shop-vtitle">${verticalNameChars}</div>
              <span class="qx-seal-v sm" aria-hidden="true">${verticalSealChars}</span>
            </div>
          </div>

          <section class="qx-npc-section">
            <div class="qx-npc-meta-row">
              <div class="qx-npc-name-wrap">
                <strong class="qx-npc-name">${npc.name}</strong>
                <span class="qx-npc-tier">${affInfo.current.title}${discPct > 0 ? ` · ${100 - discPct}折` : ''}</span>
              </div>
              <span class="qx-npc-aff">好感 ${affInfo.affinity}${affInfo.next ? ` / ${affInfo.next.minAffinity}` : ' MAX'}</span>
            </div>
            <p class="qx-npc-line">${speech}</p>
            <div class="qx-npc-btn-row">
              <button class="qx-btn-outline lg" id="btn-npc-chat">${chatted ? '闲聊（已叙）' : '闲聊'}</button>
              <button class="qx-btn-outline lg" id="btn-npc-gift">赠鱼${giftCandidates.length > 0 ? ` (${giftCandidates.length})` : ''}</button>
            </div>
            ${giftHtml}
          </section>

          <section class="qx-ledger-section">
            <div class="qx-section-heading">
              <h2>${sectionTitle}</h2>
              <span class="qx-heading-rule" aria-hidden="true"><i></i></span>
            </div>
            <div class="qx-ledger-list">${ledgerRowsHtml}</div>
          </section>
        </div>

        <nav class="qx-shop-switcher" aria-label="切换商铺">
          ${switchHtml}
        </nav>
      </div>
    `;

    this.bindSubHeader();

    this.elTownBody.querySelectorAll('[data-select-npc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.selectedNpcId === btn.dataset.selectNpc) return;
        this.audio.playJig();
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
      this.audio.playJig();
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

  renderLedgerUpgradeRow(kind, list, currentLevel, npcId, iconSvg, diffFormatter) {
    const cur = list[currentLevel];
    const next = list[currentLevel + 1];
    if (!next) {
      return `
        <div class="qx-ledger-row is-maxed">
          <div class="qx-ledger-ico">${iconSvg}</div>
          <div class="qx-ledger-info">
            <div class="qx-ledger-name">${cur.name} <span class="qx-jade-tag">满阶</span></div>
            <div class="qx-ledger-desc">${cur.desc}</div>
          </div>
          <span class="qx-max-stamp">已满阶</span>
        </div>
      `;
    }
    const finalPrice = this.sm.getNpcPrice(npcId, next.price);
    const hasDisc = finalPrice < next.price;
    const canAfford = this.sm.state.gold >= finalPrice;
    const shortage = finalPrice - this.sm.state.gold;
    const diffText = diffFormatter ? diffFormatter(cur, next) : next.desc;
    return `
      <div class="qx-ledger-row">
        <div class="qx-ledger-ico">${iconSvg}</div>
        <div class="qx-ledger-info">
          <div class="qx-ledger-name">${next.name} <span class="qx-meta-muted">Lv.${next.level}/${list.length - 1}</span></div>
          <div class="qx-ledger-desc">${diffText}</div>
        </div>
        <button class="${canAfford ? 'qx-btn-jade' : 'qx-btn-outline is-short'}" data-buy-upgrade="${kind}">
          <span>${hasDisc ? `<s class="qx-old-price">${next.price}</s>` : ''}${finalPrice} 文</span>
          ${!canAfford ? `<small>尚缺 ${shortage} 文</small>` : ''}
        </button>
      </div>
    `;
  }

  renderPaperSkinSwitcher(kind, title, list, ownedMaxLevel, activeDisplayLevel) {
    if (ownedMaxLevel <= 0) return '';
    const chips = list
      .slice(0, ownedMaxLevel + 1)
      .map((item) => {
        const isActive = item.level === activeDisplayLevel;
        return `
          <button class="qx-skin-chip ${isActive ? 'active' : ''}" data-equip-kind="${kind}" data-equip-lv="${item.level}">
            ${isActive ? '当前 · ' : ''}${item.name}
          </button>
        `;
      })
      .join('');
    return `
      <div class="qx-skin-strip">
        <div class="qx-skin-title">${title}</div>
        <div class="qx-skin-row">${chips}</div>
      </div>
    `;
  }

  // ==================== 悬赏纸榜（日常委托 + 渔夫段位 + 山海试炼） ====================
  renderRewardChips(r) {
    const chips = [];
    if (r.gold) chips.push(`<span class="qx-rew-tag">${r.gold}文</span>`);
    if (r.baitId && r.baitQty) chips.push(`<span class="qx-rew-tag">${getBaitById(r.baitId).name}×${r.baitQty}</span>`);
    if (r.affinityNpc && r.affinity) chips.push(`<span class="qx-rew-tag">${getNpcById(r.affinityNpc).name}好感+${r.affinity}</span>`);
    if (r.allAffinity) chips.push(`<span class="qx-rew-tag">全镇好感+${r.allAffinity}</span>`);
    if (r.xp) chips.push(`<span class="qx-rew-tag">渔心印+${r.xp}</span>`);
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

        let actionHtml = `<span class="qx-quest-prog">${curProg} / ${q.target}</span>`;
        if (q.claimed) actionHtml = `<span class="qx-max-stamp">已领赏</span>`;
        else if (ready) {
          actionHtml = `<button class="qx-btn-jade sm" data-claim-daily="${q.id}">${isDeliver ? '交鱼领赏' : '领赏'}</button>`;
        }

        return `
          <div class="qx-ledger-row qx-quest-row ${ready ? 'is-ready' : ''} ${q.claimed ? 'is-done' : ''}">
            <div class="qx-ledger-info">
              <div class="qx-ledger-name">${npc.name} · ${q.title}</div>
              <div class="qx-ledger-desc">${q.desc}</div>
              <div class="qx-rew-line">${this.renderRewardChips(q.reward)}</div>
            </div>
            <div class="qx-row-actions">${actionHtml}</div>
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
        let actionHtml = `<span class="qx-quest-prog">${cur} / ${target}</span>`;
        if (claimed) actionHtml = `<span class="qx-max-stamp">已达成</span>`;
        else if (ready) actionHtml = `<button class="qx-btn-jade sm" data-claim-trial="${t.id}">领试炼赏</button>`;

        return `
          <div class="qx-ledger-row qx-quest-row ${ready ? 'is-ready' : ''} ${claimed ? 'is-done' : ''}">
            <div class="qx-ledger-info">
              <div class="qx-ledger-name">${t.title}</div>
              <div class="qx-ledger-desc">${t.desc}</div>
              <div class="qx-rew-line">${this.renderRewardChips(t.reward)}</div>
            </div>
            <div class="qx-row-actions">${actionHtml}</div>
          </div>
        `;
      })
      .join('');

    this.elTownBody.innerHTML = `
      <div class="qx-sub-page qx-anim-in">
        ${this.renderSubPageHeader(TAB_PAGE_TITLES.quests)}
        <div class="qx-sub-scroll">
          <div class="qx-rank-box">
            <div class="qx-npc-meta-row">
              <div class="qx-npc-name-wrap">
                <strong class="qx-ledger-name">渔夫段位 Lv.${curRank.level}【${curRank.title}】</strong>
              </div>
              <span class="qx-npc-aff">渔心印 ${rankInfo.xp}${nextRank ? ` / ${nextRank.minXp}` : ' MAX'}</span>
            </div>
            <div class="qx-progress-bar"><div class="qx-progress-fill" style="width:${xpPct}%"></div></div>
            <div class="qx-rank-perks">
              <span>秘珍 +${Math.round((curRank.secretBonus || 0) * 100)}%</span>
              <span>杂鱼 -${Math.round((curRank.commonTrim || 0) * 100)}%</span>
              <span>控线 +${Math.round(curRank.tensionBonus * 100)}%</span>
              <span>耐久 +${curRank.durabilityBonus}</span>
            </div>
          </div>

          <div class="qx-section-heading">
            <h2>日常委托</h2>
            <span class="qx-heading-rule" aria-hidden="true"><i></i></span>
            <button class="${canRefresh ? 'qx-btn-jade sm' : 'qx-btn-outline sm'}" id="btn-refresh-quests">
              ${canRefresh ? '免费换榜' : `出航 ${effTrips}/2 可换`}
            </button>
          </div>
          <div class="qx-ledger-list">${dailyHtml}</div>

          <div class="qx-section-heading" style="margin-top:18px;">
            <h2>山海试炼</h2>
            <span class="qx-heading-rule" aria-hidden="true"><i></i></span>
          </div>
          <div class="qx-ledger-list">${trialsHtml}</div>
        </div>
      </div>
    `;

    this.bindSubHeader();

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

  // ==================== 小院背箱（宣纸账册 + 直达青溪别院） ====================
  renderBagsTab() {
    const s = this.sm.state;
    const bpCap = this.sm.getBackpackGear().capacity;
    const stCap = this.sm.getStorageGear().capacity;
    const pond = this.sm.getPondState();
    const pondCap = this.sm.getPondCapacity();
    const pondFull = pond.fishes.length >= pondCap;
    const sellableBp = s.backpack.filter((c) => !c.protected).length;

    const renderList = (items, source) => {
      if (items.length === 0) {
        return `<div class="qx-empty-note">${source === 'backpack' ? '随身鱼护空空如也，出海甩几竿吧。' : '小院存储箱暂无珍藏，可把稀有鱼或异变鱼存进此处。'}</div>`;
      }
      return items
        .map((c) => {
          const sp = getFishById(c.fishId);
          const meta = RARITY_META[sp?.rarity || 'common'];
          const isVar = isSpecialVariant(c.variant);
          const varMeta = isVar ? getVariantMeta(c.variant) : null;
          const flipThumb = isFishThumbFacingLeft(c.fishId, c.variant);
          const stars = '★'.repeat(c.stars);
          const thumb = sp ? getVariantFishThumbUrl(sp.id, c.variant) || getFishIllustrationUrl(sp, 92, 46) : '';
          return `
            <div class="qx-ledger-row qx-fish-item ${isVar ? 'is-variant-paper' : ''}">
              <div class="qx-fish-left">
                ${thumb ? `<img class="qx-fish-thumb ${flipThumb ? 'flip-x' : ''}" src="${thumb}" alt="${sp?.name || ''}" decoding="async" />` : ''}
                <div class="qx-ledger-info">
                  <div class="qx-ledger-name">
                    <span class="qx-rar-badge">${meta.label}</span>
                    ${isVar ? `<span class="qx-var-badge">${varMeta.name}</span>` : ''}
                    ${c.nickname ? `${c.nickname} <span class="qx-meta-muted">(${sp?.name || ''})</span>` : sp?.name || '未知鱼'}
                    <span class="qx-stars">${stars}</span>
                  </div>
                  <div class="qx-ledger-desc">${c.weight} 斤 · 估价 ${c.price} 文${c.protected ? ' · 已保护' : ''}</div>
                </div>
              </div>
              <div class="qx-row-actions">
                ${
                  isVar || c.protected
                    ? `<button class="qx-btn-outline sm ${c.protected ? 'is-prot' : ''}" data-toggle-prot="${c.instanceId}">${c.protected ? '已保' : '解保'}</button>`
                    : ''
                }
                <button class="qx-btn-outline sm" data-bag-to-pond="${c.instanceId}" data-bag-src="${source}" ${pondFull ? 'disabled' : ''}>${pondFull ? '池满' : '入池'}</button>
                ${
                  source === 'backpack'
                    ? `<button class="qx-btn-outline sm" data-move-store="${c.uid}">存箱</button>`
                    : `<button class="qx-btn-outline sm" data-move-pack="${c.uid}">取出</button>`
                }
                <button class="${c.protected ? 'qx-btn-outline sm' : 'qx-btn-jade sm'}" data-sell-uid="${c.uid}" data-sell-src="${source}">售</button>
              </div>
            </div>
          `;
        })
        .join('');
    };

    this.elTownBody.innerHTML = `
      <div class="qx-sub-page qx-anim-in">
        ${this.renderSubPageHeader(TAB_PAGE_TITLES.bags)}
        <div class="qx-sub-scroll">
          <div class="qx-pond-entry-bar">
            <div>
              <div class="qx-ledger-name">青溪别院 · ${this.sm.getPondTierInfo().name}（${pond.fishes.length} / ${pondCap} 尾）</div>
              <div class="qx-ledger-desc">${
                this.sm.getNextPondTierInfo()
                  ? `池中游鱼受保护，不参与售卖/赠鱼；入园可拓建至 ${this.sm.getNextPondTierInfo().capacity} 尾。`
                  : '已拓建至满阶【山海水府】，池中游鱼永久受保护。'
              }</div>
            </div>
            <button class="qx-btn-jade sm" id="btn-enter-pond-from-bags">入园观鱼</button>
          </div>

          <div class="qx-section-heading">
            <h2>随身鱼护 (${s.backpack.length}/${bpCap})</h2>
            <span class="qx-heading-rule" aria-hidden="true"><i></i></span>
            <button class="${sellableBp > 0 ? 'qx-btn-jade sm' : 'qx-btn-outline sm'}" id="btn-bag-sell-all" ${s.backpack.length === 0 ? 'disabled' : ''}>一键售出</button>
          </div>
          <div class="qx-ledger-list">${renderList(s.backpack, 'backpack')}</div>

          <div class="qx-section-heading" style="margin-top:18px;">
            <h2>小院存储箱 (${s.storage.length}/${stCap})</h2>
            <span class="qx-heading-rule" aria-hidden="true"><i></i></span>
          </div>
          <div class="qx-ledger-list">${renderList(s.storage, 'storage')}</div>
        </div>
      </div>
    `;

    this.bindSubHeader();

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

    this.elTownBody.querySelectorAll('[data-toggle-prot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sm.toggleFishProtection(btn.dataset.toggleProt);
        if (res.ok) this.audio.playJig();
        this.callbacks.onToast?.(res.msg);
        this.renderTown();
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

  // ==================== 山海鱼谱 & 山海异珍录（宣纸图文册页） ====================
  renderCodexTab() {
    const codex = this.sm.state.codex || {};
    const vCodex = this.sm.ensureVariantCodex();
    const foundCount = Object.keys(codex).length;
    const foundVariantCount = Object.keys(vCodex).length;
    const totalPossibleVariants = FISH_SPECIES.length * SPECIAL_VARIANT_IDS.length;

    const subTabsHtml = `
      <div class="qx-codex-tabs">
        <button class="qx-codex-tab ${this.codexMode === 'species' ? 'active' : ''}" data-codex-mode="species">
          山海鱼谱 <em>${foundCount}/${FISH_SPECIES.length}</em>
        </button>
        <button class="qx-codex-tab ${this.codexMode === 'variants' ? 'active' : ''}" data-codex-mode="variants">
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
          <button class="qx-filter-chip ${this.codexWaterFilter === f.id ? 'active' : ''}" data-codex-filter="${f.id}">
            ${f.label}
          </button>
        `
      )
      .join('');

    const visibleSpecies =
      this.codexWaterFilter === 'all'
        ? FISH_SPECIES
        : FISH_SPECIES.filter((f) => f.waterId === this.codexWaterFilter);

    const rows = visibleSpecies
      .map((sp) => {
        const rec = codex[sp.id];
        const meta = RARITY_META[sp.rarity] || RARITY_META.common;
        const waterName = WATERS.find((w) => w.id === sp.waterId)?.name || '';
        const thumb = getFishSpriteUrl(sp.id) || getFishIllustrationUrl(sp, 116, 56);
        const flipThumb = isFishThumbFacingLeft(sp.id, 'normal');
        const discoveredVars = SPECIAL_VARIANT_IDS.filter((v) => Boolean(vCodex[getVariantCodexKey(sp.id, v)]));

        if (!rec) {
          return `
            <div class="qx-codex-entry is-locked">
              <img class="qx-codex-thumb silhouette ${flipThumb ? 'flip-x' : ''}" src="${thumb}" alt="未解锁剪影" loading="lazy" decoding="async" />
              <div class="qx-ledger-info">
                <div class="qx-ledger-name"><span class="qx-rar-badge">${meta.label}</span> ？？？</div>
                <div class="qx-ledger-desc">出没：${waterName} · ${sp.minDepth.toFixed(0)}–${sp.maxDepth.toFixed(0)}m</div>
              </div>
            </div>
          `;
        }
        return `
          <div class="qx-codex-entry">
            <img class="qx-codex-thumb ${flipThumb ? 'flip-x' : ''}" src="${thumb}" alt="${sp.name}" loading="lazy" decoding="async" />
            <div class="qx-ledger-info">
              <div class="qx-ledger-name">
                <span class="qx-rar-badge">${meta.label}</span>
                <strong>${sp.name}</strong>
                <span class="qx-stars">${'★'.repeat(rec.bestStars)}</span>
              </div>
              <div class="qx-ledger-desc">${waterName} · 纪录 ${rec.maxWeight.toFixed(2)} 斤 · ${rec.count} 尾${
                discoveredVars.length > 0 ? ` · 异珍 ${discoveredVars.map((v) => getVariantMeta(v).name).join('/')}` : ''
              }</div>
              <div class="qx-codex-lore">${sp.lore}</div>
            </div>
          </div>
        `;
      })
      .join('');

    this.elTownBody.innerHTML = `
      <div class="qx-sub-page qx-anim-in">
        ${this.renderSubPageHeader(TAB_PAGE_TITLES.codex)}
        <div class="qx-sub-scroll">
          ${subTabsHtml}
          <div class="qx-filter-bar">${filterPills}</div>
          <div class="qx-ledger-list">${rows}</div>
        </div>
      </div>
    `;

    this.bindSubHeader();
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
          <button class="qx-filter-chip ${this.variantFilter === f.id ? 'active' : ''}" data-var-filter="${f.id}">
            ${f.label}
          </button>
        `
      )
      .join('');

    const entries = [];
    const pushedKeys = new Set();
    for (const rec of Object.values(vCodex)) {
      const sp = getFishById(rec.fishId);
      if (!sp) continue;
      const key = getVariantCodexKey(sp.id, rec.variant);
      pushedKeys.add(key);
      entries.push({ sp, variant: rec.variant, rec, isKoiExclusive: KOI_EXCLUSIVE_SPECIES.has(sp.id) });
    }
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
    filtered.sort((a, b) => {
      if (Boolean(a.rec) !== Boolean(b.rec)) return a.rec ? -1 : 1;
      return SPECIAL_VARIANT_IDS.indexOf(a.variant) - SPECIAL_VARIANT_IDS.indexOf(b.variant);
    });

    const rowsHtml =
      filtered.length === 0
        ? `<div class="qx-empty-note">尚未发现此形态的山海异珍，继续扬竿探索吧（发现记录永久保留）。</div>`
        : filtered
            .map(({ sp, variant, rec, isKoiExclusive }) => {
              const vm = getVariantMeta(variant);
              const meta = RARITY_META[sp.rarity] || RARITY_META.common;
              const inPond = this.sm.isVariantInPond(sp.id, variant);
              const flipThumb = isFishThumbFacingLeft(sp.id, variant);
              const thumb = getVariantFishThumbUrl(sp.id, variant) || getFishSpriteUrl(sp.id) || '';

              if (!rec) {
                return `
                  <div class="qx-codex-entry is-locked">
                    <img class="qx-codex-thumb silhouette ${flipThumb ? 'flip-x' : ''}" src="${thumb}" alt="未发现异珍" loading="lazy" decoding="async" />
                    <div class="qx-ledger-info">
                      <div class="qx-ledger-name"><span class="qx-var-badge">${vm.name}</span> ${sp.name} · ？？？</div>
                      <div class="qx-ledger-desc">出没：${getWaterById(sp.waterId).name}${isKoiExclusive ? ' · 四色鲤专属精绘' : ''}</div>
                    </div>
                  </div>
                `;
              }
              const firstWater = getWaterById(rec.firstWaterId || sp.waterId).name;
              return `
                <div class="qx-codex-entry">
                  <img class="qx-codex-thumb ${flipThumb ? 'flip-x' : ''}" src="${thumb}" alt="${vm.name}${sp.name}" loading="lazy" decoding="async" />
                  <div class="qx-ledger-info">
                    <div class="qx-ledger-name">
                      <span class="qx-var-badge">${vm.name}</span>
                      <span class="qx-rar-badge">${meta.label}</span>
                      <strong>${sp.name}</strong>
                      ${inPond ? '<span class="qx-jade-tag">庭院收藏中</span>' : ''}
                    </div>
                    <div class="qx-ledger-desc">最大 ${rec.maxWeight.toFixed(2)} 斤 · 累计 ${rec.count} 尾 · ${'★'.repeat(rec.bestStars)}</div>
                    <div class="qx-codex-lore">首获：${formatTime(rec.firstCaughtAt)} · ${firstWater}</div>
                  </div>
                </div>
              `;
            })
            .join('');

    this.elTownBody.innerHTML = `
      <div class="qx-sub-page qx-anim-in">
        ${this.renderSubPageHeader('山海异珍录')}
        <div class="qx-sub-scroll">
          ${subTabsHtml}
          <div class="qx-pond-entry-bar">
            <div>
              <div class="qx-ledger-name">万鱼异变 · 永久图鉴（已发现 ${foundVariantCount} / ${totalPossibleVariants}）</div>
              <div class="qx-ledger-desc">出售、赠送或转仓均永久保留发现记录；异变鱼默认受保护防误售。</div>
            </div>
          </div>
          <div class="qx-filter-bar">${filterBtns}</div>
          <div class="qx-ledger-list">${rowsHtml}</div>
        </div>
      </div>
    `;

    this.bindSubHeader();
    this.bindCodexSubtabs();
    this.elTownBody.querySelectorAll('[data-var-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.variantFilter = btn.dataset.varFilter;
        this.renderTown();
      });
    });
  }

  // ==================== 山海舆图（完整 7 大海域交互海图 · 宣纸装帧） ====================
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
            ${isCur ? `<circle cx="${x}" cy="${y}" r="24" fill="none" stroke="#C9A45C" stroke-width="1.8" stroke-dasharray="4 3" class="map-pulse-ring" />` : ''}
            ${isSel ? `<circle cx="${x}" cy="${y}" r="21" fill="none" stroke="#FAF2DF" stroke-width="2.2" />` : ''}
            <circle cx="${x}" cy="${y}" r="15" fill="${w.palette.waterTop || '#24665A'}" stroke="#C9A45C" stroke-width="2" />
            ${
              isCur
                ? `<path d="M ${x - 1} ${y - 7} L ${x + 7} ${y + 2} L ${x - 1} ${y + 2} Z M ${x - 7} ${y + 4} L ${x + 7} ${y + 4} L ${x + 4} ${y + 7} L ${x - 4} ${y + 7} Z" fill="#FAF2DF" />`
                : `<path d="M ${x - 8} ${y + 3} Q ${x - 2} ${y - 7} ${x + 2} ${y - 1} Q ${x + 5} ${y - 5} ${x + 9} ${y + 3} Z" fill="#173E3B" opacity="0.78" />`
            }
            <rect x="${x - 39}" y="${y + 18}" width="78" height="19" rx="9" fill="rgba(16, 43, 50, 0.9)" stroke="rgba(201,164,92,0.62)" stroke-width="1" />
            <text x="${x}" y="${y + 31}" text-anchor="middle" fill="#FAF2DF" font-size="11" font-weight="700">${w.name}</text>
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
          ${isSel ? `<circle cx="${x}" cy="${y}" r="22" fill="none" stroke="rgba(201,164,92,0.75)" stroke-width="1.8" stroke-dasharray="4 3" />` : ''}
          <circle cx="${x}" cy="${y}" r="14" fill="#102B32" stroke="rgba(138, 191, 190, 0.36)" stroke-width="1.5" />
          <text x="${x}" y="${y + 4}" text-anchor="middle" fill="rgba(250, 242, 223, 0.78)" font-size="11" font-family="Songti SC, serif">${isFinalBoss ? '渊' : '封'}</text>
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
      detailActionHtml = `<button class="qx-btn-red full" id="btn-map-sail-now">当前锚地 · 立即出航</button>`;
    } else if (insUnlocked) {
      detailActionHtml = `<button class="qx-btn-jade full" data-pick-water="${inspected.id}">起锚前往【${inspected.name}】</button>`;
    } else {
      detailActionHtml = `<button class="qx-btn-outline full" id="btn-go-amu">前往阿木船坊造【${reqBoat}】</button>`;
    }

    const unlockedCount = WATERS.filter((w) => this.sm.isWaterUnlocked(w.id)).length;

    this.elTownBody.innerHTML = `
      <div class="qx-sub-page qx-anim-in">
        ${this.renderSubPageHeader(`山海舆图 (${unlockedCount}/${WATERS.length})`)}
        <div class="qx-sub-scroll">
          <div class="sea-chart-frame qx-chart-frame">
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
              <rect x="0" y="0" width="360" height="432" rx="10" fill="url(#chart-sea-grad)" />
              <rect x="0" y="0" width="360" height="432" rx="10" fill="url(#wave-tex)" />
              <path d="M0 432 L0 330 Q48 345 64 388 Q96 410 148 432 Z" fill="rgba(78, 108, 96, 0.28)" />
              <path d="M360 432 L360 280 Q320 302 314 354 Q306 396 272 432 Z" fill="rgba(50, 74, 76, 0.24)" />
              <g transform="translate(318, 392)" opacity="0.65">
                <circle r="20" fill="rgba(16,43,50,0.55)" stroke="#C9A45C" stroke-width="1" />
                <path d="M0 -15 L3.5 -3.5 L15 0 L3.5 3.5 L0 15 L-3.5 3.5 L-15 0 L-3.5 -3.5 Z" fill="#C9A45C" opacity="0.72" />
                <text x="0" y="-23" text-anchor="middle" fill="#C9A45C" font-size="9">北溟</text>
              </g>
              <g transform="translate(26, 28)" opacity="0.88">
                <rect x="-12" y="-12" width="24" height="54" rx="4" fill="#A63726" stroke="#FAF2DF" stroke-width="1" />
                <text x="0" y="3" text-anchor="middle" fill="#FAF2DF" font-size="11" font-family="Songti SC, serif">山</text>
                <text x="0" y="17" text-anchor="middle" fill="#FAF2DF" font-size="11" font-family="Songti SC, serif">海</text>
                <text x="0" y="31" text-anchor="middle" fill="#FAF2DF" font-size="11" font-family="Songti SC, serif">图</text>
              </g>
              ${routeSegmentsSvg}
              ${nodesSvg}
            </svg>
          </div>

          <div class="qx-map-detail">
            <div class="qx-npc-meta-row">
              <div class="qx-npc-name-wrap">
                <strong class="qx-npc-name">${inspected.name}</strong>
                <span class="qx-meta-muted">${inspected.subtitle}</span>
              </div>
              <span class="${insIsCur ? 'qx-red-tag' : insUnlocked ? 'qx-jade-tag' : 'qx-rar-badge'}">
                ${insIsCur ? '当前锚地' : insUnlocked ? '已开辟' : '未解锁'}
              </span>
            </div>
            <div class="qx-ledger-desc" style="margin-top:6px;">水深 0–${inspected.maxDepth}m · 镇守：${
              insUnlocked ? inspected.bossName : `阴影笼罩（传闻：${inspected.bossName}）`
            }</div>
            <div class="qx-ledger-desc" style="margin-top:4px;">${inspected.description}</div>
            <div class="qx-ledger-desc" style="margin-top:4px;color:#24665A;">水文特性：${inspected.mechanicHint}</div>
            <div style="margin-top:12px;">${detailActionHtml}</div>
          </div>
        </div>
      </div>
    `;

    this.bindSubHeader();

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

  // ==================== 调试调参 HUD（仅本机 ?debug=1 挂载） ====================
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
      <div class="shop-item-desc" style="margin-top:10px;color:var(--gold);">V5 芦花幽泽测试（仅本机开发环境）：</div>
      <div class="dbg-actions" style="margin-top:5px;">
        <button class="btn-mini gold" id="dbg-goto-luhua">直达芦花幽泽</button>
        <button class="btn-mini" id="dbg-luhua-firefly">星夜+召流萤</button>
        <button class="btn-mini" id="dbg-luhua-legend">触老树玄鲶预兆</button>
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

    document.getElementById('dbg-goto-luhua')?.addEventListener('click', () => {
      this.callbacks.onDevGotoLuhua?.();
      this.elDebugPanel?.classList.add('hidden');
    });

    document.getElementById('dbg-luhua-firefly')?.addEventListener('click', () => {
      this.callbacks.onDevTriggerFirefly?.();
      this.elDebugPanel?.classList.add('hidden');
    });

    document.getElementById('dbg-luhua-legend')?.addEventListener('click', () => {
      this.callbacks.onDevTriggerLuhuaLegend?.();
      this.elDebugPanel?.classList.add('hidden');
    });
  }
}
