import { BAITS } from './config/items.js';
import { getFishById, getFishByWater } from './config/fish.js';
import { ART_ASSETS, ART_PALETTE } from './config/artAssets.js';
import { WEATHERS } from './config/weather.js';
import {
  LUHUA_FIREFLY_CONFIG,
  LUHUA_LEGEND_CONFIG,
  getLuhuaBandByDepth,
} from './config/luhua.js';
import { drift as shanhuDrift, SHANHU_CURRENT_CONFIG } from './config/shanhu.js';
import {
  SPECIAL_VARIANT_IDS,
  pickVariant,
  resolveExclusiveSkin,
  resolveVariantWeights,
  getVariantCodexKey,
} from './config/variants.js';
import { GameStateManager } from './engine/state.js';
import { SafeAudioEngine } from './engine/audio.js';
import { perfProfile } from './engine/perf.js';
import { FishingSimulation, STAGE_W, STAGE_H, WORLD_W } from './engine/fishing.js';
import { CanvasRenderer } from './render/canvasRenderer.js';
import {
  prewarmWaterAssets,
  preloadVariantSkins,
  preloadTownScene,
  scheduleIdle,
  getVariantFishAsset,
  _setVariantAssetFailedForTest,
} from './render/assetLoader.js';
import { TownUIController } from './ui/townUI.js';
import { PondUIController } from './ui/pondUI.js';
import { StartScreenController } from './ui/startScreen.js';
import { ICONS, weatherIcon, baitGlyphSvg } from './ui/icons.js';

const sm = new GameStateManager();
const audio = new SafeAudioEngine(sm);
const sim = new FishingSimulation(sm, audio);

const canvas = document.getElementById('game-canvas');
const renderer = new CanvasRenderer(canvas, sm, sim);

// HUD elements
const elWaterName = document.getElementById('hud-water');
const elWeather = document.getElementById('hud-weather');
const elGold = document.getElementById('hud-gold');
const elBag = document.getElementById('hud-bag');
const elDuraFill = document.getElementById('hud-dura-fill');
const elDuraText = document.getElementById('hud-dura-text');
const elBottomDock = document.getElementById('bottom-dock');
const elBaitStrip = document.getElementById('bait-strip');
const btnPrimary = document.getElementById('btn-primary');
const elPrimaryText = document.getElementById('btn-primary-text');
const elReelWrap = document.getElementById('reel-btn-wrap');
const elTensionRingFill = document.getElementById('tension-ring-fill');
const elTensionRingLabel = document.getElementById('tension-ring-label');
const btnSubLeft = document.getElementById('btn-sub-left');
const btnTown = document.getElementById('btn-town');
const btnMute = document.getElementById('btn-mute');
const btnSave = document.getElementById('btn-save');
const btnDebug = document.getElementById('btn-debug');
const elTownBadge = document.getElementById('btn-town-badge');
const elToast = document.getElementById('toast-banner');
const elPanoTip = document.getElementById('panorama-legend-tip');
const btnPanoTipClose = document.getElementById('btn-pano-tip-close');
const elNoviceGuide = document.getElementById('novice-guide');
const elCatchBackdrop = document.getElementById('catch-result-backdrop');
const elCatchActions = document.getElementById('catch-result-actions');
const btnCatchToPond = document.getElementById('btn-catch-to-pond');
const btnCatchSkip = document.getElementById('btn-catch-skip');
const btnCatchClose = document.getElementById('btn-catch-close');
const chkQuickResult = document.getElementById('chk-quick-result');
const startOverlay = document.getElementById('start-overlay');
const btnStart = document.getElementById('start');
const btnStartCodex = document.getElementById('btn-start-codex');
const btnStartSave = document.getElementById('btn-start-save');

// 静态国风 SVG 图标初始化（零 Emoji）
btnSave.innerHTML = ICONS.scrollBook;
if (btnDebug) btnDebug.innerHTML = ICONS.tune;
const elTownSave = document.getElementById('btn-town-save');
if (elTownSave) elTownSave.innerHTML = ICONS.scrollBook;
const elTownBack = document.getElementById('btn-town-back');
if (elTownBack) elTownBack.innerHTML = `${ICONS.backTown}<span>古镇</span>`;
const elTownTitle = document.getElementById('town-header-title');
if (elTownTitle) elTownTitle.innerHTML = `${ICONS.lantern}<span>青溪古镇</span>`;
const elSaveTitle = document.getElementById('save-modal-title');
if (elSaveTitle) elSaveTitle.innerHTML = `${ICONS.scrollBook}<span>典籍存档与备份（3 槽位）</span>`;
const elDbgTitle = document.getElementById('debug-modal-title');
if (elDbgTitle) elDbgTitle.innerHTML = `${ICONS.tune}<span>核心手感调参（实时生效）</span>`;
const elPondBack = document.getElementById('btn-pond-back');
if (elPondBack) elPondBack.innerHTML = `${ICONS.backTown}<span>古镇</span>`;
const elPondManage = document.getElementById('btn-pond-manage');
if (elPondManage) elPondManage.innerHTML = `${ICONS.lotus}<span>放养</span>`;
const elPondFeed = document.getElementById('btn-pond-feed');
if (elPondFeed) elPondFeed.innerHTML = `${ICONS.kitWheat}<span>撒饵</span>`;
const elPondBags = document.getElementById('btn-pond-bags');
if (elPondBags) elPondBags.innerHTML = `${ICONS.chest}<span>背箱</span>`;
const elPondZen = document.getElementById('btn-pond-zen');
if (elPondZen) elPondZen.innerHTML = `${ICONS.eye}<span>静观</span>`;
const elPondDrawerTitle = document.getElementById('pond-drawer-title');
if (elPondDrawerTitle) elPondDrawerTitle.innerHTML = `${ICONS.lotus}<span>青溪别院 · 放养与景致</span>`;

// 根据存档进度调整启动按钮文案（含 v1 迁移存档）
if (
  sm.state.totalCaught > 0 ||
  sm.state.tripCount > 1 ||
  Object.keys(sm.state.codex || {}).length > 0
) {
  btnStart.textContent = '继续江湖';
}

// Strict Localhost-Only Debug Guard
const IS_LOCALHOST =
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1' ||
  window.location.hostname === '[::1]';
const IS_DEBUG_MODE = IS_LOCALHOST && new URLSearchParams(window.location.search).get('debug') === '1';
if (!IS_DEBUG_MODE) {
  btnDebug?.remove();
  document.getElementById('debug-panel')?.remove();
}

let toastTimer = null;
function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elToast.classList.remove('show');
  }, 2400);
}

function prewarmCurrentWater() {
  const wid = sm.state.currentWaterId;
  const fids = getFishByWater(wid).map((f) => f.id);
  prewarmWaterAssets(wid, fids);
  preloadVariantSkins();
  scheduleIdle(() => preloadTownScene({ priority: 'low' }), 1500);
}

// 首页可交互后空闲预取青溪古镇底图与热区，避免首次进镇闪现空按钮
scheduleIdle(() => preloadTownScene({ priority: 'low' }), 1800);

let pondInZenMode = false;
const pondUI = new PondUIController(sm, audio, {
  getWeather: () => sim.weather,
  onReturnTown: () => {
    townUI.openTown('scene');
  },
  onOpenBags: () => {
    townUI.openTown('bags');
  },
  onZenChange: (zen) => {
    pondInZenMode = Boolean(zen);
    syncNoviceGuideAndTips();
  },
  onToast: showToast,
});

function announcePondPutResult(res) {
  pondUI.handlePutSuccess(res);
}

const townUI = new TownUIController(sm, audio, {
  enableDebug: IS_DEBUG_MODE,
  getWeather: () => sim.weather,
  onOpenPond: () => {
    pondUI.open();
  },
  onPondPutSuccess: announcePondPutResult,
  onSailOut: () => {
    sim.cancelCast();
    sim.populateWater({ rotateWeather: true });
    prewarmCurrentWater();
    updateHud();
    if (sim.weather) {
      showToast(`今日天色【${sim.weather.name}】：${sim.weather.hint}`);
    }
  },
  onSelectWater: () => {
    sim.cancelCast();
    sim.populateWater({ rotateWeather: true });
    prewarmCurrentWater();
    updateHud();
  },
  onSpawnBoss: () => sim.spawnApexShowcase(),
  onCycleWeather: () => {
    const w = sim.cycleWeather();
    updateHud();
    return w;
  },
  onSetForcedVariant: IS_DEBUG_MODE ? (v) => sim.setDevForcedVariant(v) : null,
  onGrantFourKoi: IS_DEBUG_MODE
    ? () => {
        const sp = getFishById('qingxi_carp');
        if (!sp) return;
        let added = 0;
        for (const v of SPECIAL_VARIANT_IDS) {
          const out = sm.addCatch(sp, Number((2.2 + added * 0.45).toFixed(2)), 6, v);
          if (out.storedInBackpack) {
            // 尽量移入存储箱避免占满背包，便于直接进别院与背箱检验
            sm.moveToStorage(out.catchItem.instanceId);
          }
          added += 1;
        }
        showToast(`开发测试：已生成墨染/金鳞/月华/龙纹青鲤共 ${added} 尾（已录入异珍录并受保护）`);
      }
    : null,
  onDevGotoLuhua: IS_DEBUG_MODE
    ? () => {
        if (sm.state.boatLevel < 1) sm.state.boatLevel = 1;
        sm.state.currentWaterId = 'luhua';
        sm.state.durability = sm.getMaxDurability();
        sm.emit();
        townUI.closeTown();
        sim.cancelCast();
        sim.populateWater({ rotateWeather: false });
        prewarmCurrentWater();
        updateHud();
        showToast('开发测试：已直达【芦花幽泽】');
      }
    : null,
  onDevTriggerFirefly: IS_DEBUG_MODE
    ? () => {
        if (sm.state.boatLevel < 1) sm.state.boatLevel = 1;
        if (sm.state.currentWaterId !== 'luhua') {
          sm.state.currentWaterId = 'luhua';
          sm.emit();
          sim.cancelCast();
          sim.populateWater({ rotateWeather: false });
          prewarmCurrentWater();
        }
        sim.weather = WEATHERS.find((w) => w.id === 'night') || WEATHERS[3];
        audio.setWeatherAmbience?.('night');
        sim.maybeSpawnFireflyCandidate({ force: true });
        if (sim.fireflyEvent) {
          // 优先放到船右侧或左侧较近且不与普通鱼窝重叠的位置，便于本机开发立刻移舟 3 秒体验
          const rightCand = Math.min(WORLD_W - 240, sim.boatX + 140);
          const leftCand = Math.max(240, sim.boatX - 140);
          const minDist = LUHUA_FIREFLY_CONFIG.minDistFromHotspotPx;
          if (Math.abs(rightCand - sim.hotspot.x) >= minDist) {
            sim.fireflyEvent.x = rightCand;
          } else if (Math.abs(leftCand - sim.hotspot.x) >= minDist) {
            sim.fireflyEvent.x = leftCand;
          }
        }
        updateHud();
        showToast('开发测试：芦花星夜已召出流萤，移舟停三息即可聚灵');
      }
    : null,
  onDevTriggerLuhuaLegend: IS_DEBUG_MODE
    ? () => {
        if (sm.state.boatLevel < 1) sm.state.boatLevel = 1;
        if (sm.state.currentWaterId !== 'luhua') {
          sm.state.currentWaterId = 'luhua';
          sm.emit();
          sim.cancelCast();
          sim.populateWater({ rotateWeather: false });
          prewarmCurrentWater();
        }
        sim.weather = WEATHERS.find((w) => w.id === 'dusk') || WEATHERS[2];
        audio.setWeatherAmbience?.('dusk');
        sim.triggerLuhuaLegendOmen({ force: true });
        updateHud();
        showToast('开发测试：已触发【老树下的传说】泥沙与百年玄鲶巨影预兆');
      }
    : null,
  onToast: showToast,
});

// 动态启动首页控制器（jade-dawn.webp）
const startScreen = new StartScreenController({
  overlayEl: startOverlay,
  canvasEl: document.getElementById('start-canvas'),
  titleWrapEl: document.getElementById('start-title-wrap'),
  actionWrapEl: document.getElementById('start-action-wrap'),
  onEnterGame: () => {
    prewarmCurrentWater();
    audio.setWeatherAmbience(sim.weather?.id || 'sunny');
    audio.setSceneMode('water');
  },
});

sim.onToast = showToast;
sim.onForcedReturn = () => {
  const { repairFee } = sm.returnToTown({ forcedBySnap: true });
  showToast(
    repairFee > 0
      ? `鱼线耐久耗尽，顺流返港修整（扣修船费 ${repairFee} 文，渔获全数保住）`
      : '鱼线耐久耗尽，平安返港修整'
  );
  townUI.openTown('scene');
  updateHud();
};

function getVisibleBaits(s) {
  // 隐藏数量为 0 且尚未到解锁阶段的高阶鱼饵，保持界面清爽
  return BAITS.filter((b, idx) => {
    const cnt = s.baits[b.id] || 0;
    if (cnt > 0 || s.currentBaitId === b.id || b.id === 'wheat_bait') return true;
    // 随船只阶数逐步展示对应水层鱼饵，便于玩家知晓可补货
    return idx <= s.boatLevel + 1;
  });
}

function updateHud() {
  const s = sm.state;
  const water = sm.getCurrentWater();
  const maxDura = sm.getMaxDurability();
  const bagCap = sm.getBackpackGear().capacity;

  elWaterName.textContent = water.name;
  if (elWeather && sim.weather) {
    elWeather.innerHTML = `${weatherIcon(sim.weather.id)}<span>${sim.weather.name}</span>`;
  }
  elGold.textContent = `${s.gold} 文`;
  elBag.textContent = `鱼护 ${s.backpack.length}/${bagCap}`;
  elBag.classList.toggle('full', s.backpack.length >= bagCap);

  const duraPct = Math.max(0, Math.min(100, (s.durability / maxDura) * 100));
  elDuraFill.style.width = `${duraPct}%`;
  elDuraFill.style.background =
    duraPct < 28 ? ART_PALETTE.vermilion : duraPct < 55 ? ART_PALETTE.bronzeGold : ART_PALETTE.jade;
  elDuraText.textContent = `耐久 ${s.durability}/${maxDura}`;

  const claimable = sm.getClaimableQuestCount();
  if (elTownBadge) {
    elTownBadge.textContent = claimable > 0 ? String(claimable) : '';
    elTownBadge.classList.toggle('hidden', claimable <= 0);
  }

  btnMute.innerHTML = s.muted ? ICONS.bellOff : ICONS.bellOn;

  const visibleBaits = getVisibleBaits(s);
  elBaitStrip.innerHTML = visibleBaits
    .map((b) => {
      const cnt = s.baits[b.id] || 0;
      const active = s.currentBaitId === b.id ? 'active' : '';
      const empty = cnt <= 0 ? 'empty' : '';
      return `
        <button class="bait-chip ${active} ${empty}" data-pick-bait="${b.id}">
          ${baitGlyphSvg(b.id, b.color)}
          <span>${b.name.slice(0, 2)}</span>
          <strong>${cnt}</strong>
        </button>
      `;
    })
    .join('');

  elBaitStrip.querySelectorAll('[data-pick-bait]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (sim.phase !== 'IDLE' && sim.phase !== 'RESULT') {
        showToast('收竿后再换鱼饵');
        return;
      }
      const res = sm.selectBait(btn.dataset.pickBait);
      if (!res.ok) showToast(res.msg);
      else sim.ensureBossChance(getFishByWater(sm.getCurrentWater().id));
    });
  });
}

const RING_CIRCUMFERENCE = 2 * Math.PI * 50; // r = 50 -> 314.16

function updateActionButtons() {
  const ph = sim.phase;
  btnPrimary.classList.remove('phase-bite', 'phase-surge', 'phase-calm', 'is-reeling');

  const inFight = ph === 'FIGHT';
  elReelWrap.classList.toggle('in-fight', inFight);
  elBottomDock?.classList.toggle('in-fight', inFight);
  syncCatchResultActions();
  syncNoviceGuideAndTips();

  if (inFight) {
    const tPct = Math.max(0, Math.min(100, sim.fightTension));
    const offset = RING_CIRCUMFERENCE * (1 - tPct / 100);
    elTensionRingFill.style.strokeDashoffset = offset.toFixed(2);

    let ringColor = ART_PALETTE.jade;
    if (sim.fishIntent === 'EXHAUSTED') ringColor = ART_PALETTE.skyCyan;
    else if (tPct > 76) ringColor = ART_PALETTE.vermilion;
    else if (tPct > 48) ringColor = ART_PALETTE.bronzeGold;

    elTensionRingFill.style.stroke = ringColor;
    elReelWrap.classList.toggle('is-danger', tPct > 76);
    elTensionRingLabel.textContent =
      sim.fishIntent === 'EXHAUSTED' ? '力竭 · 零涨' : `张力 ${Math.round(tPct)}%`;
  } else {
    elTensionRingFill.style.strokeDashoffset = RING_CIRCUMFERENCE.toFixed(2);
    elReelWrap.classList.remove('is-danger');
  }

  if (ph === 'IDLE' || ph === 'RESULT') {
    elPrimaryText.innerHTML = sim.isDropInFirefly()
      ? '萤火<br />落钩'
      : sim.isDropInHotspot()
        ? '鱼窝<br />抛竿'
        : '抛竿<br />入水';
    btnSubLeft.textContent = '山海鱼谱';
    btnSubLeft.dataset.mode = 'codex';
  } else if (ph === 'SINKING') {
    elPrimaryText.innerHTML = sim.weedTangled ? '轻点<br />脱草' : '点按<br />悬停';
    btnSubLeft.textContent = '收竿重抛';
    btnSubLeft.dataset.mode = 'cancel';
  } else if (ph === 'HOVERING') {
    elPrimaryText.innerHTML = '轻抖<br />诱鱼';
    btnSubLeft.textContent = '继续下沉';
    btnSubLeft.dataset.mode = 'sink';
  } else if (ph === 'BITE') {
    elPrimaryText.innerHTML = '速提<br />起竿';
    btnPrimary.classList.add('phase-bite');
    btnSubLeft.textContent = '—';
    btnSubLeft.dataset.mode = 'none';
  } else if (ph === 'FIGHT') {
    if (sim.holdingInput) btnPrimary.classList.add('is-reeling');
    if (sim.fishIntent === 'SURGE') {
      elPrimaryText.innerHTML = '松手<br />泄力';
      btnPrimary.classList.add('phase-surge');
    } else if (sim.fishIntent === 'EXHAUSTED') {
      elPrimaryText.innerHTML = '双倍<br />猛收';
      btnPrimary.classList.add('phase-calm');
    } else if (sim.fishIntent === 'TELEGRAPH') {
      elPrimaryText.innerHTML = '准备<br />松手';
      btnPrimary.classList.add('phase-bite');
    } else {
      elPrimaryText.innerHTML = sim.holdingInput ? '收线<br />拉近' : '按住<br />收线';
      btnPrimary.classList.add('phase-calm');
    }
    btnSubLeft.textContent = '搏鱼中';
    btnSubLeft.dataset.mode = 'none';
  }
}

// ---- Zero-Conflict Mobile 3C Input ----
function clientToCanvasPos(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / Math.max(1, rect.width)) * STAGE_W,
    y: ((clientY - rect.top) / Math.max(1, rect.height)) * STAGE_H,
    scaleX: STAGE_W / Math.max(1, rect.width),
  };
}

function isAnyModalOpen() {
  return townUI.isOpen() || pondUI.isOpen() || !startOverlay.classList.contains('hidden');
}

let lastGuideRenderKey = '';
function syncNoviceGuideAndTips() {
  const modalOpen = isAnyModalOpen();
  const inFight = sim.phase === 'FIGHT';
  const inResult = sim.phase === 'RESULT';

  // 1. 全景位置条首次色标说明
  if (elPanoTip) {
    const dismissed = Boolean(sm.state.uiFlags?.panoramaTipDismissed);
    const showTip = !dismissed && !modalOpen && !inFight && !inResult;
    elPanoTip.classList.toggle('hidden', !showTip);
  }

  // 2. 单条可折叠新手目标（搏鱼、静观、启动页、或石灯已解锁时自动隐藏；无任何货币奖励）
  if (!elNoviceGuide) return;
  const target = sm.getNoviceGuideTarget();
  const startHidden = startOverlay.classList.contains('hidden');
  const shouldShow = Boolean(target && startHidden && !inFight && !inResult && !pondInZenMode && !townUI.isOpen());
  elNoviceGuide.classList.toggle('hidden', !shouldShow);
  if (!shouldShow) {
    lastGuideRenderKey = '';
    return;
  }

  const collapsed = Boolean(sm.state.uiFlags?.guideCollapsed);
  const topPx = elPanoTip && !elPanoTip.classList.contains('hidden') ? 132 : 104;
  const key = `${target.step}:${target.desc}:${collapsed}:${topPx}`;
  if (key === lastGuideRenderKey) return;
  lastGuideRenderKey = key;

  elNoviceGuide.style.top = `${topPx}px`;
  if (collapsed) {
    elNoviceGuide.innerHTML = `
      <button class="guide-pill collapsed" id="btn-toggle-guide" title="展开当前目标">
        <span class="guide-badge">目标 ${target.step}/3</span>
        <span>${target.title} ▸</span>
      </button>
    `;
  } else {
    elNoviceGuide.innerHTML = `
      <button class="guide-pill" id="btn-toggle-guide" title="点击收起目标">
        <div class="guide-body">
          <div class="guide-title">
            <span><i class="guide-badge">目标 ${target.step}/3</i> ${target.title}</span>
            <span style="font-size:10px;color:var(--muted);">收起 ▾</span>
          </div>
          <div class="guide-desc">${target.desc}</div>
        </div>
      </button>
    `;
  }
  document.getElementById('btn-toggle-guide')?.addEventListener('click', () => {
    sm.toggleGuideCollapsed();
    syncNoviceGuideAndTips();
  });
}

btnPanoTipClose?.addEventListener('click', () => {
  sm.dismissPanoramaTip();
  syncNoviceGuideAndTips();
});

let lastCatchActionKey = '';
let catchPondMoving = false;
function syncCatchResultActions() {
  if (!elCatchActions) return;
  const res = sim.phase === 'RESULT' ? sim.lastResult : null;
  const isCaughtResult = Boolean(res && res.type === 'CAUGHT' && !isAnyModalOpen());
  elCatchBackdrop?.classList.toggle('hidden', !isCaughtResult);
  elCatchActions.classList.toggle('hidden', !isCaughtResult);

  if (!isCaughtResult) {
    lastCatchActionKey = '';
    catchPondMoving = false;
    return;
  }

  if (chkQuickResult) {
    chkQuickResult.checked = Boolean(sm.state.quickResultMode);
  }

  const iid = res.catchItem?.instanceId || '';
  const pond = sm.getPondState();
  const cap = sm.getPondCapacity();
  const alreadyInPond = Boolean(iid && pond.fishes.some((f) => f.instanceId === iid));
  const stillInBackpack = Boolean(iid && res.storedInBackpack && sm.state.backpack.some((f) => f.instanceId === iid));
  const pondFull = pond.fishes.length >= cap;
  const key = `${iid}:${alreadyInPond}:${stillInBackpack}:${pond.fishes.length}/${cap}:${sm.state.quickResultMode}`;
  if (key === lastCatchActionKey) return;
  lastCatchActionKey = key;

  if (!res.storedInBackpack) {
    btnCatchToPond.disabled = true;
    btnCatchToPond.innerHTML = `${ICONS.pondIn}<span>鱼护已满</span>`;
  } else if (alreadyInPond) {
    btnCatchToPond.disabled = true;
    btnCatchToPond.innerHTML = `${ICONS.check}<span>已入别院</span>`;
  } else if (!stillInBackpack) {
    btnCatchToPond.disabled = true;
    btnCatchToPond.innerHTML = `${ICONS.pondIn}<span>已移出</span>`;
  } else if (pondFull) {
    btnCatchToPond.disabled = true;
    btnCatchToPond.innerHTML = `${ICONS.lotus}<span>别院已满 (${pond.fishes.length}/${cap})</span>`;
  } else {
    btnCatchToPond.disabled = false;
    btnCatchToPond.innerHTML = `${ICONS.pondIn}<span>收入别院 (${pond.fishes.length}/${cap})</span>`;
  }
}

// 透明遮罩拦截点穿，防止欣赏鱼获卷轴时误触抛竿或移舟
elCatchBackdrop?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
});

btnCatchToPond?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (catchPondMoving || btnCatchToPond.disabled) return;
  const res = sim.lastResult;
  if (sim.phase !== 'RESULT' || res?.type !== 'CAUGHT' || !res.catchItem?.instanceId) return;
  catchPondMoving = true;
  btnCatchToPond.disabled = true;
  try {
    const moveRes = sm.moveFishToPond(res.catchItem.instanceId, 'backpack');
    if (moveRes.ok) {
      announcePondPutResult(moveRes);
    } else {
      showToast(moveRes.msg);
    }
  } finally {
    catchPondMoving = false;
    lastCatchActionKey = '';
    syncCatchResultActions();
  }
});

btnCatchSkip?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (sim.phase === 'RESULT') {
    sim.castLine();
    syncCatchResultActions();
  }
});

btnCatchClose?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (sim.phase === 'RESULT') {
    sim.dismissResult();
    syncCatchResultActions();
  }
});

chkQuickResult?.addEventListener('change', () => {
  const on = sm.setQuickResultMode(chkQuickResult.checked);
  showToast(on ? '已开启快速模式：仅普通重复鱼自动收起，珍稀/首获/异变仍需手动关闭' : '已切回默认模式：所有鱼获均等待主动操作');
});

function onPrimaryDown(e) {
  if (e) e.preventDefault();
  if (isAnyModalOpen()) return;
  sim.pressAction();
}
function onPrimaryUp(e) {
  if (e) e.preventDefault();
  sim.releaseAction();
}

btnPrimary.addEventListener('pointerdown', onPrimaryDown);

let canvasPointerActive = false;
let pointerDownPhase = null;
let pointerStartX = 0;
let pointerLastX = 0;
let pointerOriginCanvas = { x: 360, y: 640 };
let pointerDragged = false;

canvas.addEventListener('pointerdown', (e) => {
  if (isAnyModalOpen()) return;
  e.preventDefault();
  audio.unlock();
  canvasPointerActive = true;
  pointerDownPhase = sim.phase;
  pointerStartX = e.clientX;
  pointerLastX = e.clientX;
  pointerDragged = false;

  const pos = clientToCanvasPos(e.clientX, e.clientY);
  pointerOriginCanvas = { x: pos.x, y: pos.y };

  if (sim.phase === 'IDLE' || sim.phase === 'RESULT') {
    sim.setBoatJoystick(0, { originX: pos.x, originY: pos.y, knobDx: 0 });
  } else if (sim.phase === 'SINKING') {
    // 1:1 relative horizontal drag
  } else {
    sim.pressAction();
  }
});

window.addEventListener('pointermove', (e) => {
  if (!canvasPointerActive) return;
  const totalDx = e.clientX - pointerStartX;
  const stepDx = e.clientX - pointerLastX;
  pointerLastX = e.clientX;
  if (Math.abs(totalDx) > 8) {
    pointerDragged = true;
  }

  const { scaleX } = clientToCanvasPos(e.clientX, e.clientY);

  if (sim.phase === 'IDLE' || sim.phase === 'RESULT') {
    const dead = 7;
    const maxCss = 68;
    const absDx = Math.abs(totalDx);
    let throttle = 0;
    if (absDx > dead) {
      throttle = Math.sign(totalDx) * Math.min(1, (absDx - dead) / (maxCss - dead));
    }
    sim.setBoatJoystick(throttle, {
      originX: pointerOriginCanvas.x,
      originY: pointerOriginCanvas.y,
      knobDx: Math.max(-86, Math.min(86, totalDx * scaleX)),
    });
  } else if (sim.phase === 'SINKING') {
    sim.nudgeHookX(stepDx * scaleX * 1.35);
  }
});

window.addEventListener('pointerup', (e) => {
  if (canvasPointerActive) {
    if (pointerDownPhase === 'SINKING' && sim.phase === 'SINKING' && !pointerDragged) {
      sim.pressAction();
    }
    canvasPointerActive = false;
    pointerDownPhase = null;
    sim.clearPointerSteer();
  }
  onPrimaryUp(e);
});

window.addEventListener('pointercancel', (e) => {
  canvasPointerActive = false;
  pointerDownPhase = null;
  sim.clearPointerSteer();
  onPrimaryUp(e);
});

// Keyboard support
const keysDown = new Set();
function syncSteerKeys() {
  const left = keysDown.has('ArrowLeft') || keysDown.has('KeyA');
  const right = keysDown.has('ArrowRight') || keysDown.has('KeyD');
  sim.setSteerKey(left && !right ? -1 : right && !left ? 1 : 0);
}

function triggerStartSail() {
  audio.unlock();
  audio.playSailTransition();
  startScreen.triggerSailOut();
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (townUI.handleEscapeKey()) {
      e.preventDefault();
      return;
    }
  }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD') {
    if (!isAnyModalOpen()) {
      keysDown.add(e.code);
      syncSteerKeys();
    }
  } else if (e.code === 'Space' && !e.repeat) {
    if (!startOverlay.classList.contains('hidden')) {
      e.preventDefault();
      triggerStartSail();
      return;
    }
    if (!townUI.isOpen() && !pondUI.isOpen()) {
      e.preventDefault();
      sim.pressAction();
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (keysDown.has(e.code)) {
    keysDown.delete(e.code);
    syncSteerKeys();
  }
  if (e.code === 'Space') {
    sim.releaseAction();
  }
});

btnSubLeft.addEventListener('click', () => {
  const mode = btnSubLeft.dataset.mode;
  if (mode === 'codex') {
    townUI.openTown('codex');
  } else if (mode === 'cancel') {
    sim.cancelCast();
  } else if (mode === 'sink') {
    sim.resumeSink();
  }
});

btnTown.addEventListener('click', () => {
  if (sim.phase === 'FIGHT') {
    showToast('正与大鱼角力，先分出胜负再回镇');
    return;
  }
  sim.cancelCast();
  sm.returnToTown({ forcedBySnap: false });
  showToast('已平安返抵青溪古镇，鱼线耐久已修整');
  townUI.openTown('scene');
});

btnMute.addEventListener('click', () => {
  audio.unlock();
  sm.toggleMute();
  audio.syncMuteState();
  updateHud();
});

btnSave.addEventListener('click', () => {
  townUI.openSavePanel();
});

if (IS_DEBUG_MODE && btnDebug) {
  btnDebug.addEventListener('click', () => {
    townUI.toggleDebug();
  });
}

if (elWeather) {
  elWeather.addEventListener('click', () => {
    if (sim.weather) {
      showToast(`当前【${sim.weather.name}】：${sim.weather.hint}`);
    }
  });
}

btnStart.addEventListener('click', () => {
  triggerStartSail();
});

btnStartCodex?.addEventListener('click', () => {
  audio.unlock();
  startScreen.finishClose();
  townUI.openTown('codex');
});

btnStartSave?.addEventListener('click', () => {
  audio.unlock();
  townUI.openSavePanel();
});

sm.subscribe(() => {
  updateHud();
  if (pondUI.isOpen()) {
    pondUI.syncFromState();
  }
});

// ---- Main Loop ----
let lastTs = performance.now();
document.addEventListener('visibilitychange', () => {
  // 后台切回时清零帧时间差，防止洋流漂移或物理步长跳变
  if (!document.hidden) {
    lastTs = performance.now();
  }
});
function loop(ts) {
  const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;
  perfProfile.sampleFrame(dt);

  if (!townUI.isOpen() && !pondUI.isOpen() && startOverlay.classList.contains('hidden')) {
    sim.update(dt);
  }
  if (!pondUI.isOpen()) {
    renderer.render();
  }
  updateActionButtons();
  requestAnimationFrame(loop);
}

updateHud();
requestAnimationFrame(loop);

// ---- Deterministic Self-Test Hook ----
window.__omGame = {
  getState: () => ({
    phase: sim.phase,
    depth: sim.hookDepth,
    boatX: sim.boatX,
    cameraX: sim.cameraX,
    hotspotX: sim.hotspot.x,
    weather: sim.weather?.id,
    leviathanActive: Boolean(sim.leviathanPass),
    perfTier: perfProfile.tier,
    state: sm.state,
  }),
  triggerLeviathan: () => sim.triggerLeviathanPass(),
  openTownScene: () => townUI.openTown('scene'),
  openPond: () => {
    townUI.closeTown();
    pondUI.open();
  },
  getPondMetrics: () => {
    const actors = Array.from(pondUI.sim.actors.values());
    return {
      level: sm.state.pond.level,
      sceneLevel: sm.getPondSceneLevel(),
      capacity: sm.getPondCapacity(),
      fishCount: actors.length,
      feedMode: pondUI.feedMode,
      pelletsCount: pondUI.sim.pellets.length,
      ripplesCount: pondUI.sim.ripples.length,
      bounds: pondUI.sim.bounds,
      actors: actors.map((a) => ({
        id: a.instanceId,
        x: Number(a.x.toFixed(4)),
        y: Number(a.y.toFixed(4)),
        w: Number((a.displayWidthNorm || a.traits.widthNorm).toFixed(4)),
        layer: a.depthLayer,
        gathering: a.baitGatherTimer > 0,
      })),
    };
  },
  runSelfTests: () => {
    const checks = {};

    checks.canvasDimensions = {
      pass: canvas.width === STAGE_W && canvas.height === STAGE_H,
      detail: `${canvas.width}x${canvas.height}, worldW=${WORLD_W}`,
    };

    const testSm = new GameStateManager({ persist: false });
    testSm.state = {
      ...testSm.state,
      gold: 500,
      npcAffinity: { laolu: 80, linniang: 35, amu: 150 },
      backpack: [],
      storage: [],
    };
    const discLaolu = testSm.getNpcPrice('laolu', 100);
    const discAmu = testSm.getNpcPrice('amu', 100);
    checks.npcAffinityDiscount = {
      pass: discLaolu === 88 && discAmu === 80,
      detail: `laolu(80)->${discLaolu}, amu(150)->${discAmu}`,
    };

    const sampleFish = getFishById('qingxi_carp');
    const caught = testSm.addCatch(sampleFish, 2.5, 9);
    const caughtRecord = testSm.addCatch(sampleFish, 3.8, 9);
    const moveRes = testSm.moveToStorage(caught.catchItem.uid);
    const backRes = testSm.moveToBackpack(caught.catchItem.uid);
    const sellRes = testSm.sellCatch(caught.catchItem.uid, 'backpack');
    checks.backpackAndStorageFlow = {
      pass: Boolean(
        caught.isNewSpecies &&
          caughtRecord.isRecordBreak &&
          caught.storedInBackpack &&
          moveRes.ok &&
          backRes.ok &&
          sellRes.ok &&
          sellRes.earned > 0
      ),
      detail: `earned=${sellRes.earned}, newSp=${caught.isNewSpecies}, recBreak=${caughtRecord.isRecordBreak}`,
    };

    const noopAudio = {
      unlock() {},
      syncMuteState() {},
      setWeatherAmbience() {},
      setSceneMode() {},
      playLeviathanPass() {},
      playSailTransition() {},
      playSealStamp() {},
      playCast() {},
      playJig() {},
      playBite() {},
      playHookSet() {},
      playPerfectHook() {},
      playExhaustedCue() {},
      playTreasure() {},
      playReelTick() {},
      playWarning() {},
      playSurge() {},
      playCatchFanfare() {},
      playSnap() {},
      playEscape() {},
      playCoin() {},
    };
    const testSim = new FishingSimulation(testSm, noopAudio);
    const startBoatX = testSim.boatX;
    testSim.setSteerKey(1);
    for (let i = 0; i < 10; i++) testSim.update(0.05);
    const movedBoatOk = testSim.boatX > startBoatX + 40;
    testSim.setSteerKey(0);

    testSim.swimmers = [];
    testSim.castLine();
    const castX = testSim.hookX;
    testSim.setSteerKey(-1);
    for (let i = 0; i < 6; i++) testSim.update(0.05);
    const steeredHookOk = testSim.phase === 'SINKING' && testSim.hookX < castX - 20;
    testSim.setSteerKey(0);

    testSim.pressAction();
    const hoverOk = testSim.phase === 'HOVERING';
    testSim.cancelCast();

    checks.panoramicBoatAndHookSteer = {
      pass: movedBoatOk && steeredHookOk && hoverOk && testSim.phase === 'IDLE',
      detail: `boatMoved=${movedBoatOk}, hookSteered=${steeredHookOk}, hover=${hoverOk}`,
    };

    // 巨物掠过与小鱼惊散验证
    testSim.populateWater();
    testSim.triggerLeviathanPass();
    const spookedCount = testSim.swimmers.filter((sw) => sw.spooked > 0 && sw.fleeDir !== 0).length;
    checks.leviathanAndScatter = {
      pass: Boolean(testSim.leviathanPass && spookedCount > 0),
      detail: `spooked=${spookedCount}`,
    };

    checks.noNaNPhysics = {
      pass:
        Number.isFinite(sim.hookDepth) &&
        Number.isFinite(sim.boatX) &&
        Number.isFinite(sim.cameraX) &&
        Number.isFinite(sim.fightProgress) &&
        Number.isFinite(sim.fightTension),
      detail: `boatX=${sim.boatX.toFixed(0)}, camX=${sim.cameraX.toFixed(0)}`,
    };

    checks.saveExportImport = {
      pass: (() => {
        const json = testSm.exportSaveJson();
        const imp = testSm.importSaveJson(json);
        return Boolean(imp.ok && testSm.state.gold >= 0);
      })(),
      detail: 'json-roundtrip',
    };

    checks.questSystemFlow = {
      pass: (() => {
        testSm.ensureDailyQuests({ silent: true });
        const has3 = testSm.state.dailyQuests.length === 3;
        testSm.state.totalCaught = 5;
        const claim = testSm.claimMilestoneTrial('trial_first_5');
        return Boolean(has3 && claim.ok && testSm.state.anglerXp >= 15);
      })(),
      detail: `daily=${testSm.state.dailyQuests.length}, xp=${testSm.state.anglerXp}`,
    };

    checks.baitFilterAndSecretEcology = {
      pass: (() => {
        const minnow = getFishById('silver_minnow');
        const glassKoi = getFishById('glass_koi');
        const dragonBait = BAITS.find((b) => b.id === 'dragon_incense');
        const wheatBait = BAITS.find((b) => b.id === 'wheat_bait');
        const smallIgnoresBig = testSim.getBaitAttraction(dragonBait, minnow) === 0;
        const secretPickiness =
          testSim.getBaitAttraction(wheatBait, glassKoi) < 0.05 &&
          testSim.getBaitAttraction(dragonBait, glassKoi) > 1.5;
        return Boolean(glassKoi && smallIgnoresBig && secretPickiness);
      })(),
      detail: 'big-bait-filters-small & secret-picky',
    };

    checks.hiddenEscapeTimer = {
      pass: (() => {
        testSim.activeSwimmer = testSim.makeSwimmer(getFishById('glass_koi'), true);
        testSim.biteElapsed = 1.0;
        testSim.startFight();
        const limit = testSim.fightTimeLimitSec;
        testSim.fightDuration = limit + 0.1;
        testSim.updateFight(0.05);
        const escapedByTimeout = testSim.phase === 'RESULT' && testSim.lastResult?.reason === 'TIMEOUT';
        testSim.phase = 'IDLE';
        return Boolean(limit > 14 && limit < 18 && escapedByTimeout);
      })(),
      detail: 'secret-hidden-timeout-escape',
    };

    checks.pondDataSafetyAndUnlocks = {
      pass: (() => {
        const psm = new GameStateManager({ persist: false });
        // 1. 捕获 5 尾鱼（含同种普通与异变：2 尾白鲦 + 1 尾普通青鲤 + 1 尾墨染青鲤 + 1 尾鳜鱼）
        const f1 = psm.addCatch(getFishById('silver_minnow'), 0.35, 3).catchItem;
        const f2 = psm.addCatch(getFishById('silver_minnow'), 0.78, 4).catchItem;
        const f3 = psm.addCatch(getFishById('qingxi_carp'), 2.8, 8).catchItem;
        const f3Var = psm.addCatch(getFishById('qingxi_carp'), 3.0, 9, { forcedVariant: 'ink' }).catchItem;
        const f4 = psm.addCatch(getFishById('mandarin_fish'), 3.6, 12).catchItem;
        const uniqueIds = new Set([f1.instanceId, f2.instanceId, f3.instanceId, f3Var.instanceId, f4.instanceId]).size === 5;

        // 2. 首次入池解锁荷花 + 连续点击同一条鱼防重
        const put1 = psm.moveFishToPond(f1.instanceId, 'backpack');
        const doubleClick = psm.moveFishToPond(f1.instanceId, 'backpack');
        const lotusUnlocked = put1.ok && put1.newlyUnlockedDecors.includes('pond_lotus') && !doubleClick.ok;

        // 3. 放入普通青鲤 + 墨染青鲤（仅 2 种不同物种，同种异变不重复计种！）-> 满 3 尾且未点灯，第 4 尾被 POND_FULL 拒绝
        const put3 = psm.moveFishToPond(f3.instanceId, 'backpack');
        const put3Var = psm.moveFishToPond(f3Var.instanceId, 'backpack');
        const variantNotDoubleCounted =
          put3.ok && put3Var.ok && !psm.state.pond.unlockedDecors.pond_lamp && psm.getPondCapacity() === 3;
        const put4Blocked = psm.moveFishToPond(f4.instanceId, 'backpack');
        const fullRejected = !put4Blocked.ok && put4Blocked.code === 'POND_FULL' && psm.state.pond.fishes.length === 3;

        // 移走重复种墨染青鲤，放入第 3 种不同物种鳜鱼 -> 点亮古灯并免费自动扩至 Lv.1 (6 尾)
        const moveVarOut = psm.moveFishFromPond(f3Var.instanceId, 'storage');
        const putThirdSpecies = psm.moveFishToPond(f4.instanceId, 'backpack');
        const lampUnlocked =
          moveVarOut.ok &&
          putThirdSpecies.ok &&
          putThirdSpecies.newlyUnlockedDecors.includes('pond_lamp') &&
          putThirdSpecies.autoExpandedToLv1 &&
          psm.state.pond.level === 1 &&
          psm.getPondCapacity() === 6;

        // 隐藏古灯或移走鱼绝不降级
        const hideLamp = psm.togglePondDecor('pond_lamp');
        const noDowngradeOnHide = hideLamp.ok && psm.state.pond.level === 1 && psm.getPondCapacity() === 6;

        // 4. 改昵称 + 保护隔离：一键售出背包与交付任务绝不影响鱼池中的鱼
        const ren = psm.renamePondFish(f1.instanceId, '小白');
        const sellAll = psm.sellAllBackpack();
        const pondIntactAfterSell =
          sellAll.ok && psm.state.pond.fishes.length === 3 && psm.state.pond.fishes[0].nickname === '小白';
        const questIgnoresPond = !psm.hasFishOwned('mandarin_fish'); // mandarin_fish 仅在鱼池中，不在背包/背箱

        // 5. 满箱拒绝移回
        const stCap = psm.getStorageGear().capacity;
        for (let i = 0; i < stCap; i++) {
          psm.state.storage.push({
            uid: 9000 + i,
            instanceId: `dummy_st_${i}`,
            fishId: 'silver_minnow',
            weight: 0.4,
            price: 10,
            stars: 1,
            caughtAt: Date.now(),
            caughtWaterId: 'qingxi',
            variant: 'normal',
            nickname: '',
          });
        }
        const fullBack = psm.moveFishFromPond(f1.instanceId, 'storage');
        const storageFullBlocked = !fullBack.ok && fullBack.code === 'STORAGE_FULL';
        psm.state.storage = [];
        const moveBackOk =
          psm.moveFishFromPond(f1.instanceId, 'storage').ok &&
          psm.state.pond.fishes.length === 2 &&
          psm.state.pond.level === 1;

        // 6. 旧档迁移初始化空池 + 导出导入含重复 instanceId 自动去重
        const exported = psm.exportSaveJson();
        const parsed = JSON.parse(exported);
        parsed.data.backpack.push({ ...parsed.data.pond.fishes[0] });
        const imp = psm.importSaveJson(JSON.stringify(parsed));
        const allIids = [
          ...psm.state.backpack,
          ...psm.state.storage,
          ...psm.state.pond.fishes,
        ].map((x) => x.instanceId);
        const dedupedOk = imp.ok && allIids.length === new Set(allIids).size;

        const legacyImp = psm.importSaveJson(
          JSON.stringify({ gold: 120, backpack: [{ uid: 1, fishId: 'qingxi_carp', weight: 2.1, price: 30, stars: 2 }] })
        );
        const legacyMigratedOk =
          legacyImp.ok &&
          Array.isArray(psm.state.pond.fishes) &&
          psm.state.pond.fishes.length === 0 &&
          psm.state.pond.level === 0 &&
          psm.state.pond.sceneLevel === 0 &&
          Boolean(psm.state.backpack[0]?.instanceId) &&
          psm.state.backpack[0]?.variant === 'normal';

        return Boolean(
          uniqueIds &&
            lotusUnlocked &&
            variantNotDoubleCounted &&
            fullRejected &&
            lampUnlocked &&
            noDowngradeOnHide &&
            ren.ok &&
            pondIntactAfterSell &&
            questIgnoresPond &&
            storageFullBlocked &&
            moveBackOk &&
            dedupedOk &&
            legacyMigratedOk
        );
      })(),
      detail: 'uniqueId + variantDedup + lampAutoExpand + noDowngrade + sell/questIsolation + legacyMigration',
    };

    checks.garden2ProgressionAndSafety = {
      pass: (() => {
        const gsm = new GameStateManager({ persist: false });
        // 1. 旧档古灯已解锁自动补发 Lv.1 (6 尾) + 仅首次触发提示
        const oldLampSave = gsm.importSaveJson(
          JSON.stringify({
            gold: 100,
            pond: {
              level: 0,
              fishes: [],
              unlockedDecors: { river_grass: true, pond_lotus: true, pond_lamp: true },
              activeDecors: { river_grass: true, pond_lotus: true, pond_lamp: true },
            },
          })
        );
        const backfillOk =
          oldLampSave.ok &&
          gsm.state.pond.level === 1 &&
          gsm.state.pond.sceneLevel === 1 &&
          gsm.getPondCapacity() === 6 &&
          gsm.consumePondLampExpandNotice() === true &&
          gsm.consumePondLampExpandNotice() === false;

        // 2. 异常超容旧档保留所有鱼并禁止继续入池
        const overSave = gsm.importSaveJson(
          JSON.stringify({
            gold: 5000,
            backpack: [{ uid: 99, instanceId: 'fi_extra', fishId: 'silver_minnow', weight: 0.4, price: 10, stars: 1 }],
            pond: {
              level: 0,
              fishes: [
                { uid: 1, instanceId: 'ov_1', fishId: 'silver_minnow', weight: 0.4, price: 10, stars: 1 },
                { uid: 2, instanceId: 'ov_2', fishId: 'silver_minnow', weight: 0.4, price: 10, stars: 1 },
                { uid: 3, instanceId: 'ov_3', fishId: 'silver_minnow', weight: 0.4, price: 10, stars: 1 },
                { uid: 4, instanceId: 'ov_4', fishId: 'silver_minnow', weight: 0.4, price: 10, stars: 1 },
              ],
              unlockedDecors: { river_grass: true, pond_lotus: true, pond_lamp: false },
            },
          })
        );
        const overCapPut = gsm.moveFishToPond('fi_extra', 'backpack');
        const overCapSafe =
          overSave.ok && gsm.state.pond.fishes.length === 4 && !overCapPut.ok && overCapPut.code === 'POND_FULL';

        // 3. 逐级扩建 + 物种/余额/预期等级校验 + 满池第 7/11/16/21 尾拦截 + 保存失败完整回滚 + 换景不降容 + 导出导入保持
        gsm.importSaveJson(
          JSON.stringify({
            gold: 200,
            codex: {
              silver_minnow: { count: 1, maxWeight: 0.4, bestStars: 1 },
              qingxi_carp: { count: 1, maxWeight: 2, bestStars: 1 },
              mandarin_fish: { count: 1, maxWeight: 2, bestStars: 1 },
            },
            pond: {
              level: 1,
              sceneLevel: 1,
              lampExpandNoticed: true,
              fishes: [],
              unlockedDecors: { river_grass: true, pond_lotus: true, pond_lamp: true },
            },
          })
        );
        const needSpeciesFail = gsm.upgradePond(2);
        const speciesIds = [
          'silver_minnow',
          'qingxi_carp',
          'mandarin_fish',
          'yellow_catfish',
          'crimson_koi',
          'golden_dragon_carp',
          'glass_koi',
          'reed_loach',
          'firefly_bream',
          'amber_snakehead',
          'ink_catfish',
          'moon_eel',
        ];
        for (const sid of speciesIds) gsm.state.codex[sid] = { count: 1, maxWeight: 1, bestStars: 1 };
        const lowGoldFail = gsm.upgradePond(2);
        gsm.state.gold = 3500;
        const mismatchFail = gsm.upgradePond(3);

        // 模拟保存失败原子回滚
        const origPersist = gsm.persist;
        const origSave = gsm.saveToSlot.bind(gsm);
        gsm.persist = true;
        gsm.saveToSlot = () => ({ ok: false, msg: 'QUOTA_EXCEEDED' });
        const failSaveRes = gsm.upgradePond(2);
        const rollbackOk =
          !failSaveRes.ok && gsm.state.pond.level === 1 && gsm.state.pond.sceneLevel === 1 && gsm.state.gold === 3500;
        gsm.saveToSlot = origSave;
        gsm.persist = origPersist;

        // 逐级扩建 Lv.1 -> Lv.2 (10) -> Lv.3 (15) -> Lv.4 (20) 并验证满池拒绝第 7 / 11 / 16 / 21 尾
        const fillAndCheckReject = (cap) => {
          gsm.state.pond.fishes = [];
          gsm.state.storage = [];
          for (let i = 0; i < cap + 1; i++) {
            gsm.state.storage.push({
              uid: 5000 + cap * 100 + i,
              instanceId: `cap_${cap}_${i}`,
              fishId: 'silver_minnow',
              weight: 0.4,
              price: 10,
              stars: 1,
              caughtAt: Date.now(),
              caughtWaterId: 'qingxi',
              variant: 'normal',
              protected: false,
              nickname: '',
            });
          }
          for (let i = 0; i < cap; i++) {
            if (!gsm.moveFishToPond(`cap_${cap}_${i}`, 'storage').ok) return false;
          }
          const extra = gsm.moveFishToPond(`cap_${cap}_${cap}`, 'storage');
          return !extra.ok && extra.code === 'POND_FULL' && gsm.state.pond.fishes.length === cap;
        };

        const reject7 = fillAndCheckReject(6);
        const up2 = gsm.upgradePond(2);
        const reject11 = up2.ok && gsm.getPondCapacity() === 10 && fillAndCheckReject(10);
        const up3 = gsm.upgradePond(3);
        const reject16 = up3.ok && gsm.getPondCapacity() === 15 && fillAndCheckReject(15);
        const up4 = gsm.upgradePond(4);
        const reject21 = up4.ok && gsm.getPondCapacity() === 20 && fillAndCheckReject(20);
        const goldExact = gsm.state.gold === 3500 - 300 - 900 - 2000;

        // 20 尾换回 Lv.0 青溪小池不降容 + 导入导出保持外观与容量
        const switchTo0 = gsm.setPondSceneLevel(0);
        const sceneKeepCap =
          switchTo0.ok &&
          gsm.state.pond.sceneLevel === 0 &&
          gsm.getPondCapacity() === 20 &&
          gsm.state.pond.fishes.length === 20;
        const roundtrip = gsm.importSaveJson(gsm.exportSaveJson());
        const roundtripOk =
          roundtrip.ok &&
          gsm.state.pond.level === 4 &&
          gsm.state.pond.sceneLevel === 0 &&
          gsm.getPondCapacity() === 20 &&
          gsm.state.pond.fishes.length === 20;

        return Boolean(
          backfillOk &&
            overCapSafe &&
            !needSpeciesFail.ok &&
            needSpeciesFail.code === 'INSUFFICIENT_SPECIES' &&
            !lowGoldFail.ok &&
            lowGoldFail.code === 'INSUFFICIENT_GOLD' &&
            !mismatchFail.ok &&
            mismatchFail.code === 'LEVEL_MISMATCH' &&
            rollbackOk &&
            reject7 &&
            reject11 &&
            reject16 &&
            reject21 &&
            goldExact &&
            sceneKeepCap &&
            roundtripOk
        );
      })(),
      detail: 'backfill + overcap + 5-tier-caps(4/7/11/16/21) + rollback + scene-switch + import/export',
    };

    checks.variantSystemAndProtection = {
      pass: (() => {
        // 1. 万分位概率分布精确校验 (9300 / 400 / 200 / 80 / 20)
        const dist = {};
        for (let n = 0; n < 10000; n++) {
          const k = pickVariant(n / 10000);
          dist[k] = (dist[k] || 0) + 1;
        }
        const distExact =
          dist.normal === 9300 &&
          dist.ink === 400 &&
          dist.gold === 200 &&
          dist.moon === 80 &&
          dist.dragon === 20;

        // 2. 确定性注入 0.94 / 0.98 / 0.995 / 0.999 覆盖四种异变 + 修正器接口预留校验
        const picksExact =
          pickVariant(0.5) === 'normal' &&
          pickVariant(0.94) === 'ink' &&
          pickVariant(0.98) === 'gold' &&
          pickVariant(0.995) === 'moon' &&
          pickVariant(0.999) === 'dragon';
        const modWeights = resolveVariantWeights({ customMultipliers: { moon: 2 } });
        const modifierWorks = Math.abs(modWeights.moon - 0.016) < 1e-6;

        // 3. 专属鲤鱼皮肤解析 & 非鲤鱼/异常键严格返回 null
        const koiHit = Boolean(resolveExclusiveSkin('qingxi_carp', 'ink') && resolveExclusiveSkin('crimson_koi', 'dragon'));
        const nonKoiNull =
          resolveExclusiveSkin('silver_minnow', 'ink') === null &&
          resolveExclusiveSkin('qingxi_carp', 'normal') === null &&
          resolveExclusiveSkin('qingxi_carp', 'constructor') === null;

        // 4. 仅创建时抽取一次，搏鱼/结算/转仓/重载/导入导出绝不重抽
        const vsm = new GameStateManager({ persist: false });
        const vsim = new FishingSimulation(vsm, noopAudio);
        const carpSp = getFishById('qingxi_carp');
        const sw = vsim.makeSwimmer(carpSp, true, 'dragon');
        vsim.activeSwimmer = sw;
        vsim.biteElapsed = 0.3;
        vsim.startFight();
        const keptInFight = vsim.fightVariant === 'dragon';
        vsim.completeCatch();
        const caughtItem = vsm.state.backpack[0];
        const keptAfterCatch = caughtItem?.variant === 'dragon' && caughtItem?.protected === true;

        // 5. 异珍录首次记录 + 异变自动保护（跳过一键出售、拒绝单卖、拒绝悬赏扣除、拒绝误赠）
        const vKey = getVariantCodexKey('qingxi_carp', 'dragon');
        const recAfterCatch = vsm.state.variantCodex[vKey];
        const recordedOnce = Boolean(recAfterCatch && recAfterCatch.count === 1);

        // 再捕一条普通青鲤对比售价不变（经济平衡）
        const normalOut = vsm.addCatch(carpSp, caughtItem.weight, 5, 'normal');
        const samePriceBalance = normalOut.catchItem.price === caughtItem.price;

        // 一键售出鱼护：应卖出普通青鲤，自动保留受保护的龙纹青鲤
        const sellAllRes = vsm.sellAllBackpack();
        const autoProtectedOnSellAll =
          sellAllRes.ok &&
          sellAllRes.count === 1 &&
          sellAllRes.skippedProtected === 1 &&
          vsm.state.backpack.length === 1 &&
          vsm.state.backpack[0].instanceId === caughtItem.instanceId;

        // 单卖、赠鱼、悬赏均阻止受保护异变鱼
        const blockSingleSell = !vsm.sellCatch(caughtItem.uid, 'backpack').ok;
        const blockGift = !vsm.giftFishToNpc('laolu', caughtItem.uid, 'backpack').ok;
        const blockQuest = !vsm.hasFishOwned('qingxi_carp');

        // 转仓到背箱与鱼池：variant 保持不变，且异珍录不重复累计
        const toPond = vsm.moveFishToPond(caughtItem.instanceId, 'backpack');
        const notRecountedOnMove = vsm.state.variantCodex[vKey]?.count === 1 && vsm.isVariantInPond('qingxi_carp', 'dragon');

        // 6. 石灯解锁：同一鱼种不同异变（3 条不同色青鲤）绝不重复计数解锁石灯！
        const inkCarp = vsm.addCatch(carpSp, 2.2, 5, 'ink').catchItem;
        const goldCarp = vsm.addCatch(carpSp, 2.5, 5, 'gold').catchItem;
        vsm.moveFishToPond(inkCarp.instanceId, 'backpack');
        vsm.moveFishToPond(goldCarp.instanceId, 'backpack');
        const lampNotUnlockedBySameSpecies =
          vsm.state.pond.fishes.length === 3 && !vsm.state.pond.unlockedDecors.pond_lamp;

        // 7. 解除保护后可售出，且售出后异珍录永久保留
        const moonCarp = vsm.addCatch(carpSp, 2.6, 5, 'moon').catchItem;
        const moonKey = getVariantCodexKey('qingxi_carp', 'moon');
        const unprot = vsm.toggleFishProtection(moonCarp.instanceId);
        const soldAfterUnprot = vsm.sellCatch(moonCarp.uid, 'backpack').ok;
        const codexKeptAfterSell = Boolean(vsm.state.variantCodex[moonKey]?.count === 1);

        // 8. 导出导入保留 variant 与 variantCodex，且专属素材失败时优雅回退程序化缓存
        const roundtrip = vsm.importSaveJson(vsm.exportSaveJson());
        const roundtripOk =
          roundtrip.ok &&
          vsm.state.pond.fishes.every((f) => ['dragon', 'ink', 'gold'].includes(f.variant)) &&
          Boolean(vsm.state.variantCodex[moonKey]);

        _setVariantAssetFailedForTest('ink', true);
        const fallbackCheck = (() => {
          const asset = getVariantFishAsset('qingxi_carp', 'ink');
          return !asset || asset.isExclusive === false;
        })();
        _setVariantAssetFailedForTest('ink', false);

        return Boolean(
          distExact &&
            picksExact &&
            modifierWorks &&
            koiHit &&
            nonKoiNull &&
            keptInFight &&
            keptAfterCatch &&
            recordedOnce &&
            samePriceBalance &&
            autoProtectedOnSellAll &&
            blockSingleSell &&
            blockGift &&
            blockQuest &&
            toPond.ok &&
            notRecountedOnMove &&
            lampNotUnlockedBySameSpecies &&
            unprot.ok &&
            soldAfterUnprot &&
            codexKeptAfterSell &&
            roundtripOk &&
            fallbackCheck
        );
      })(),
      detail: '10k-dist + 4-variants + exclusive/fallback + autoProtect + permanentCodex + lampSameSpeciesGuard',
    };

    checks.v25AndV41Regression = {
      pass: (() => {
        // 1. 0.36斤与0.24斤同种白鲦独立转仓 + 鱼谱最高纪录不回退
        const rsm = new GameStateManager({ persist: false });
        const minnow = getFishById('silver_minnow');
        const m36 = rsm.addCatch(minnow, 0.36, 3, 'normal').catchItem;
        const m24 = rsm.addCatch(minnow, 0.24, 4, 'normal').catchItem;
        const codexNotRegressed =
          m36.instanceId !== m24.instanceId &&
          rsm.state.codex.silver_minnow.maxWeight === 0.36 &&
          rsm.state.codex.silver_minnow.count === 2;
        const move36 = rsm.moveFishToPond(m36.instanceId, 'backpack');
        const move24 = rsm.moveToStorage(m24.instanceId);
        const independentMovesOk =
          move36.ok &&
          move24.ok &&
          rsm.state.pond.fishes.length === 1 &&
          rsm.state.pond.fishes[0].weight === 0.36 &&
          rsm.state.storage.length === 1 &&
          rsm.state.storage[0].weight === 0.24;

        // 2. 独立鱼种 golden_dragon_carp 与 glass_koi 绝不误用 V3 专图
        const bossAndSecretIndependent =
          resolveExclusiveSkin('golden_dragon_carp', 'gold') === null &&
          resolveExclusiveSkin('golden_dragon_carp', 'dragon') === null &&
          resolveExclusiveSkin('glass_koi', 'moon') === null &&
          resolveExclusiveSkin('glass_koi', 'ink') === null;

        // 3. 结算防重入（重复调用 completeCatch 仅入账一次）+ 默认等待主动关闭 + 快速模式仅普鱼重复自动收起
        const rsim = new FishingSimulation(rsm, noopAudio);
        const beforeTotal = rsm.state.totalCaught;
        rsim.activeSwimmer = rsim.makeSwimmer(minnow, true, 'normal');
        rsim.biteElapsed = 0.5;
        rsim.startFight();
        rsim.completeCatch();
        rsim.completeCatch(); // 第二次应被严格拦截
        const singleLedgerOk = rsm.state.totalCaught === beforeTotal + 1 && rsim.resultAutoDismiss === false;

        // 开启快速模式：普通重复白鲦允许自动收起，但异变鱼必须等待主动关闭
        rsm.setQuickResultMode(true);
        rsim.activeSwimmer = rsim.makeSwimmer(minnow, true, 'normal');
        rsim.startFight();
        rsim.fightWeight = 0.25; // 非破纪录的普通重复鱼
        rsim.completeCatch();
        const quickCommonAuto = rsim.resultAutoDismiss === true;

        rsim.activeSwimmer = rsim.makeSwimmer(minnow, true, 'ink');
        rsim.startFight();
        rsim.completeCatch();
        const quickVariantManual = rsim.resultAutoDismiss === false;

        // 4. 存储写入失败时原子回滚校验（使用完全隔离的内存实例，绝不触碰真实 localStorage）
        const failSm = new GameStateManager({ persist: false });
        const c1 = failSm.addCatch(minnow, 0.4, 3, 'normal').catchItem;
        failSm.saveToSlot = () => ({ ok: false, msg: '模拟存储失败' });
        failSm.persist = true;
        const failedPut = failSm.moveFishToPond(c1.instanceId, 'backpack');
        failSm.persist = false;
        const rollbackOk =
          !failedPut.ok &&
          failSm.state.pond.fishes.length === 0 &&
          failSm.state.backpack.some((x) => x.instanceId === c1.instanceId);

        // 5. 新手单目标引导按数据推进并在石灯解锁后自动完成隐藏
        const gsm = new GameStateManager({ persist: false });
        const g1 = gsm.getNoviceGuideTarget()?.step === 1;
        const gf1 = gsm.addCatch(minnow, 0.36, 3, 'normal').catchItem;
        const g2 = gsm.getNoviceGuideTarget()?.step === 2;
        gsm.moveFishToPond(gf1.instanceId, 'backpack');
        const g3 = gsm.getNoviceGuideTarget()?.step === 3;
        const gf2 = gsm.addCatch(getFishById('qingxi_carp'), 2.1, 6, 'normal').catchItem;
        const gf3 = gsm.addCatch(getFishById('mandarin_fish'), 3.1, 10, 'normal').catchItem;
        gsm.moveFishToPond(gf2.instanceId, 'backpack');
        gsm.moveFishToPond(gf3.instanceId, 'backpack');
        const gDone = gsm.getNoviceGuideTarget() === null;

        return Boolean(
          codexNotRegressed &&
            independentMovesOk &&
            bossAndSecretIndependent &&
            singleLedgerOk &&
            quickCommonAuto &&
            quickVariantManual &&
            rollbackOk &&
            g1 &&
            g2 &&
            g3 &&
            gDone
        );
      })(),
      detail: '0.36/0.24-minnow + independent-boss/secret + single-ledger + quick-mode-guard + storage-rollback + novice-guide',
    };

    checks.luhuaV5Mechanics = {
      pass: (() => {
        // 1. 展示分层边界归属（0-12 芦影浅滩 / 12-24 琥珀幽潭 / 24-36 玄泽深处，边界归更深层）
        const bandsOk =
          getLuhuaBandByDepth(0).name === '芦影浅滩' &&
          getLuhuaBandByDepth(11.9).name === '芦影浅滩' &&
          getLuhuaBandByDepth(12).name === '琥珀幽潭' &&
          getLuhuaBandByDepth(24).name === '玄泽深处' &&
          getLuhuaBandByDepth(36).name === '玄泽深处';

        // 2. 芦花 7 种鱼绝不套用青溪 V3 专图
        const luhuaFish = getFishByWater('luhua');
        const noQingxiOverride =
          luhuaFish.length === 7 &&
          luhuaFish.every((f) => SPECIAL_VARIANT_IDS.every((v) => resolveExclusiveSkin(f.id, v) === null));

        // 3. 萤火聚灵：同昼夜防刷取 + 与普通鱼窝不重叠 + 移开/抛竿重置蓄力 + 3秒激活 + 非命中不消耗 + 命中消耗 + 夜转昼清理不重抽搏鱼
        const lsm = new GameStateManager({ persist: false });
        lsm.state.boatLevel = 1;
        lsm.state.currentWaterId = 'luhua';
        const lsim = new FishingSimulation(lsm, noopAudio);
        lsim.weather = WEATHERS.find((w) => w.id === 'night');
        lsim.populateWater({ rotateWeather: false });

        const spawnedFirst = Boolean(lsim.fireflyEvent && lsim.fireflyEvent.state === 'CANDIDATE');
        const noHotspotOverlap =
          spawnedFirst && Math.abs(lsim.fireflyEvent.x - lsim.hotspot.x) >= LUHUA_FIREFLY_CONFIG.minDistFromHotspotPx;

        // 同夜重新进图不得重复刷取
        lsim.fireflyEvent = null;
        const blockedSameNight = !lsim.maybeSpawnFireflyCandidate();

        // 强制唤出测试蓄力中断与 3 秒激活
        lsim.maybeSpawnFireflyCandidate({ force: true });
        lsim.boatX = lsim.fireflyEvent.x;
        lsim.boatVx = 0;
        for (let i = 0; i < 30; i++) lsim.update(0.05); // 1.5s
        const halfCharged = lsim.fireflyEvent.charge > 1.0 && lsim.fireflyEvent.state === 'CANDIDATE';
        // 移开船应仅重置蓄力，保留候选点
        lsim.boatX = Math.max(200, lsim.fireflyEvent.x - 140);
        lsim.update(0.05);
        const resetOnMove = lsim.fireflyEvent && lsim.fireflyEvent.charge === 0 && lsim.fireflyEvent.state === 'CANDIDATE';

        // 停回中心静候满 3 秒激活
        lsim.boatX = lsim.fireflyEvent.x;
        for (let i = 0; i < 65; i++) lsim.update(0.05); // 3.25s
        const activated = lsim.fireflyEvent && lsim.fireflyEvent.state === 'ACTIVE';

        // 非命中抛竿不消耗 ACTIVE
        lsim.boatX = lsim.fireflyEvent.x > 800 ? 220 : 1380;
        lsim.castLine();
        const keptOnMiss = Boolean(lsim.fireflyEvent && lsim.fireflyEvent.state === 'ACTIVE' && !lsim.inFireflyCast);
        lsim.cancelCast();

        // 命中有效落点则消耗且不与鱼窝叠乘
        lsim.boatDir = 1;
        lsim.boatX = lsim.fireflyEvent.x - 145;
        lsim.castLine();
        const consumedOnHit = Boolean(lsim.inFireflyCast && !lsim.inHotspotCast && lsim.fireflyEvent === null);
        lsim.cancelCast();

        // 夜转昼清理特效，且已上钩鱼继续原搏斗不重抽
        lsim.maybeSpawnFireflyCandidate({ force: true });
        const hookedSw = lsim.makeSwimmer(getFishById('moon_eel'), true, 'moon');
        lsim.activeSwimmer = hookedSw;
        lsim.startFight();
        lsim.cycleWeather(); // night -> sunny
        const fightPreservedOnDawn =
          lsim.fireflyEvent === null && lsim.phase === 'FIGHT' && lsim.fightVariant === 'moon';
        lsim.phase = 'IDLE';

        // 空候选池回退 & 独立关闭开关
        lsm.state.currentBaitId = 'mythic_elixir';
        const fallbackSw = lsim.spawnSwimmer([getFishById('reed_loach')], true, { useFireflyBoost: true });
        const emptyPoolFallbackOk = Boolean(fallbackSw && fallbackSw.species.id === 'reed_loach');

        // 4. 老树下的传说：林娘线索 -> 捕获玄鲶后自动切换对白；条件满足时仅触发 1 次且不点亮图鉴
        const clueChat = lsm.chatWithNpc('linniang');
        const clueOk = clueChat.line === LUHUA_LEGEND_CONFIG.linniangClue;

        lsm.state.currentBaitId = 'spirit_bait';
        lsm.state.baits.spirit_bait = 5;
        lsim.weather = WEATHERS.find((w) => w.id === 'dusk');
        lsim.phase = 'HOVERING';
        lsim.hookDepth = 25;
        const omenTriggered = lsim.triggerLuhuaLegendOmen();
        const omenOnceOnly = !lsim.triggerLuhuaLegendOmen();
        const notAutoCodex = !lsm.state.codex.ancient_shadow_catfish;

        lsm.addCatch(getFishById('ancient_shadow_catfish'), 55, 30, 'normal');
        const afterChat = lsm.chatWithNpc('linniang');
        const afterChatSwitched = afterChat.line === LUHUA_LEGEND_CONFIG.linniangAfterCatch;

        return Boolean(
          bandsOk &&
            noQingxiOverride &&
            spawnedFirst &&
            noHotspotOverlap &&
            blockedSameNight &&
            halfCharged &&
            resetOnMove &&
            activated &&
            keptOnMiss &&
            consumedOnHit &&
            fightPreservedOnDawn &&
            emptyPoolFallbackOk &&
            clueOk &&
            omenTriggered &&
            omenOnceOnly &&
            notAutoCodex &&
            afterChatSwitched
        );
      })(),
      detail: 'luhua-bands + no-qingxi-override + firefly-charge/hit/miss/dawn/no-farm + old-tree-legend&linniang',
    };

    checks.shanhuV6CurrentAndSpecials = {
      pass: (() => {
        // 1. current.mjs 精确边界与 7m/s 8.4% 验证
        const zeroOutOfBand = [0, 14, 15, 32, 40, 50].every((z) => shanhuDrift(z, 0.016, 800, 1) === 0);
        let acc = 0;
        for (let n = 0; n < 7 * 60; n++) acc += shanhuDrift((n * 7) / 60, 1 / 60, 800, 1);
        const exact84 = Math.abs(acc / 800 - 0.084) < 0.0005;

        // 2. 第三章 shanhu 自由下沉触发定向漂移、严格封顶 ±10% 屏宽、悬停停止、收回/断线清零；前两章零漂移
        const ssm = new GameStateManager({ persist: false });
        ssm.state.boatLevel = 2;
        ssm.state.rodLevel = 3;
        ssm.state.baits.shrimp_bait = 10;
        ssm.state.currentBaitId = 'shrimp_bait';
        ssm.selectWater('shanhu');
        const ssim = new FishingSimulation(ssm, noopAudio);
        ssim.shanhuCurrentDir = 1;
        ssim.swimmers = [];
        ssim.castLine();
        const startX = ssim.hookX;
        for (let i = 0; i < 240; i++) {
          if (ssim.phase !== 'SINKING') break;
          ssim.update(1 / 30);
        }
        const driftedRight = ssim.hookX > startX + 36 && ssim.hookX <= startX + STAGE_W * SHANHU_CURRENT_CONFIG.maxAccumRatio + 1;
        const hoverXBefore = ssim.hookX;
        ssim.phase = 'HOVERING';
        for (let i = 0; i < 20; i++) ssim.update(1 / 30);
        const hoverStopsDrift = Math.abs(ssim.hookX - hoverXBefore) < 0.001;
        ssim.cancelCast();
        const resetOnCancel = ssim.shanhuDriftAccumPx === 0;

        // 第一、二章零洋流验证
        ssm.selectWater('qingxi');
        const qsim = new FishingSimulation(ssm, noopAudio);
        qsim.swimmers = [];
        qsim.castLine();
        const qStart = qsim.hookX;
        for (let i = 0; i < 90; i++) qsim.update(1 / 30);
        const qingxiZeroDrift = Math.abs(qsim.hookX - qStart) < 0.001;

        ssm.selectWater('luhua');
        const lsim2 = new FishingSimulation(ssm, noopAudio);
        lsim2.swimmers = [];
        lsim2.boatX = 520;
        lsim2.castLine();
        const lStart = lsim2.hookX;
        for (let i = 0; i < 90; i++) lsim2.update(1 / 30);
        const luhuaZeroDrift = Math.abs(lsim2.hookX - lStart) < 0.001;

        // 3. 剑鱼领主跃水演出（不断线、不改时限）与 7 种鱼 V6 元数据完备性
        ssm.selectWater('shanhu');
        ssim.populateWater();
        const marlinSp = getFishById('blue_marlin_king');
        ssim.activeSwimmer = ssim.makeSwimmer(marlinSp, true);
        ssim.biteElapsed = 0.5;
        ssim.startFight();
        const origLimit = ssim.fightTimeLimitSec;
        ssim.fightProgress = 45;
        ssim.updateFight(0.05);
        const marlinBreached = Boolean(ssim.marlinBreach && ssim.phase === 'FIGHT' && ssim.fightTimeLimitSec === origLimit);

        const shanhuFishIds = [
          'reef_snapper',
          'striped_mackerel',
          'azure_grouper',
          'jade_manta',
          'golden_tuna',
          'blue_marlin_king',
          'leafy_seadragon',
        ];
        const all7MetaOk = shanhuFishIds.every((id) => {
          const m = ART_ASSETS.fishSpriteMeta?.[id];
          return Boolean(m && m.packVersion === 'v6.0' && m.facingLeft && Array.isArray(m.mouth));
        });

        return Boolean(
          zeroOutOfBand &&
            exact84 &&
            driftedRight &&
            hoverStopsDrift &&
            resetOnCancel &&
            qingxiZeroDrift &&
            luhuaZeroDrift &&
            marlinBreached &&
            all7MetaOk
        );
      })(),
      detail: 'current-drift + 10%-cap + ch1/2-zero-drift + marlin-breach + 7-v6-fish-meta',
    };

    return checks;
  },
};
