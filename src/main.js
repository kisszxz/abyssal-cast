import { BAITS } from './config/items.js';
import { getFishById, getFishByWater } from './config/fish.js';
import { GameStateManager } from './engine/state.js';
import { SafeAudioEngine } from './engine/audio.js';
import { FishingSimulation, STAGE_W, STAGE_H } from './engine/fishing.js';
import { CanvasRenderer } from './render/canvasRenderer.js';
import { TownUIController } from './ui/townUI.js';

const sm = new GameStateManager();
const audio = new SafeAudioEngine(sm);
const sim = new FishingSimulation(sm, audio);

const canvas = document.getElementById('game-canvas');
const renderer = new CanvasRenderer(canvas, sm, sim);

// HUD elements
const elWaterName = document.getElementById('hud-water');
const elGold = document.getElementById('hud-gold');
const elBag = document.getElementById('hud-bag');
const elDuraFill = document.getElementById('hud-dura-fill');
const elDuraText = document.getElementById('hud-dura-text');
const elBaitStrip = document.getElementById('bait-strip');
const btnPrimary = document.getElementById('btn-primary');
const btnSubLeft = document.getElementById('btn-sub-left');
const btnTown = document.getElementById('btn-town');
const btnMute = document.getElementById('btn-mute');
const btnSave = document.getElementById('btn-save');
const btnDebug = document.getElementById('btn-debug');
const elTownBadge = document.getElementById('btn-town-badge');
const elToast = document.getElementById('toast-banner');

// Netlify public-ready guard: hide debug tuning & test-gold button unless URL contains ?debug=1
const IS_DEBUG_MODE = new URLSearchParams(window.location.search).get('debug') === '1';
if (!IS_DEBUG_MODE && btnDebug) {
  btnDebug.classList.add('hidden');
}
const startOverlay = document.getElementById('start-overlay');
const btnStart = document.getElementById('start');

let toastTimer = null;
function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elToast.classList.remove('show');
  }, 2400);
}

const townUI = new TownUIController(sm, audio, {
  onSailOut: () => {
    sim.cancelCast();
    sim.populateWater();
    updateHud();
  },
  onSelectWater: () => {
    sim.cancelCast();
    sim.populateWater();
    updateHud();
  },
  onToast: showToast,
});

sim.onToast = showToast;
sim.onForcedReturn = () => {
  const { repairFee } = sm.returnToTown({ forcedBySnap: true });
  showToast(
    repairFee > 0
      ? `鱼线耐久耗尽，顺流返港修整（扣修船费 ${repairFee} 文，渔获全数保住！）`
      : '鱼线耐久耗尽，平安返港修整！'
  );
  townUI.openTown('shops');
  updateHud();
};

function updateHud() {
  const s = sm.state;
  const water = sm.getCurrentWater();
  const maxDura = sm.getMaxDurability();
  const bagCap = sm.getBackpackGear().capacity;

  elWaterName.textContent = water.name;
  elGold.textContent = `${s.gold} 文`;
  elBag.textContent = `${s.backpack.length}/${bagCap}`;
  elBag.classList.toggle('full', s.backpack.length >= bagCap);

  const duraPct = Math.max(0, Math.min(100, (s.durability / maxDura) * 100));
  elDuraFill.style.width = `${duraPct}%`;
  elDuraFill.style.background = duraPct < 28 ? '#e05a4f' : duraPct < 55 ? '#f2bd4e' : '#65cbb9';
  elDuraText.textContent = `线 ${s.durability}/${maxDura}`;

  const claimable = sm.getClaimableQuestCount();
  if (elTownBadge) {
    elTownBadge.textContent = claimable > 0 ? String(claimable) : '';
    elTownBadge.classList.toggle('hidden', claimable <= 0);
  }

  btnMute.textContent = s.muted ? '🔇' : '🔊';

  // Render quick bait chips
  elBaitStrip.innerHTML = BAITS.map((b) => {
    const cnt = s.baits[b.id] || 0;
    const active = s.currentBaitId === b.id ? 'active' : '';
    const empty = cnt <= 0 ? 'empty' : '';
    return `
      <button class="bait-chip ${active} ${empty}" data-pick-bait="${b.id}">
        <span class="bait-dot" style="background:${b.color}"></span>
        <span>${b.name.slice(0, 2)}</span>
        <strong>${cnt}</strong>
      </button>
    `;
  }).join('');

  elBaitStrip.querySelectorAll('[data-pick-bait]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (sim.phase !== 'IDLE' && sim.phase !== 'RESULT') {
        showToast('收竿后再换鱼饵！');
        return;
      }
      const res = sm.selectBait(btn.dataset.pickBait);
      if (!res.ok) showToast(res.msg);
      else sim.ensureBossChance(getFishByWater(sm.getCurrentWater().id));
    });
  });
}

function updateActionButtons() {
  const ph = sim.phase;
  btnPrimary.classList.remove('phase-bite', 'phase-surge', 'phase-calm');

  if (ph === 'IDLE' || ph === 'RESULT') {
    btnPrimary.textContent = '抛竿入水';
    btnSubLeft.textContent = '山海鱼谱';
    btnSubLeft.dataset.mode = 'codex';
  } else if (ph === 'SINKING') {
    btnPrimary.textContent = sim.weedTangled ? '🌿 轻点抖竿脱草' : '点按 · 悬停诱鱼';
    btnSubLeft.textContent = '收竿重抛';
    btnSubLeft.dataset.mode = 'cancel';
  } else if (ph === 'HOVERING') {
    btnPrimary.textContent = '轻抖诱鱼';
    btnSubLeft.textContent = '继续下沉';
    btnSubLeft.dataset.mode = 'sink';
  } else if (ph === 'BITE') {
    btnPrimary.textContent = '快！按住提竿！';
    btnPrimary.classList.add('phase-bite');
    btnSubLeft.textContent = '—';
    btnSubLeft.dataset.mode = 'none';
  } else if (ph === 'FIGHT') {
    if (sim.fishIntent === 'SURGE') {
      btnPrimary.textContent = '松手泄力！！';
      btnPrimary.classList.add('phase-surge');
    } else if (sim.fishIntent === 'TELEGRAPH') {
      btnPrimary.textContent = '准备松手…';
      btnPrimary.classList.add('phase-bite');
    } else {
      btnPrimary.textContent = sim.holdingInput ? '收线拉近中…' : '按住收线！';
      btnPrimary.classList.add('phase-calm');
    }
    btnSubLeft.textContent = '搏鱼中';
    btnSubLeft.dataset.mode = 'none';
  }
}

// ---- Unified Pointer / Touch / Keyboard Input ----
function onPrimaryDown(e) {
  if (e) e.preventDefault();
  if (townUI.isOpen() || !startOverlay.classList.contains('hidden')) return;
  sim.pressAction();
}
function onPrimaryUp(e) {
  if (e) e.preventDefault();
  sim.releaseAction();
}

btnPrimary.addEventListener('pointerdown', onPrimaryDown);
window.addEventListener('pointerup', onPrimaryUp);
window.addEventListener('pointercancel', onPrimaryUp);

// Also allow tapping/holding directly on the water canvas for ultra-natural 1-hand play!
canvas.addEventListener('pointerdown', (e) => {
  if (townUI.isOpen() || !startOverlay.classList.contains('hidden')) return;
  onPrimaryDown(e);
});

// Keyboard Spacebar fallback for desktop playtesting
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat) {
    if (!startOverlay.classList.contains('hidden')) {
      startOverlay.classList.add('hidden');
      audio.unlock();
      return;
    }
    if (!townUI.isOpen()) {
      e.preventDefault();
      sim.pressAction();
    }
  }
});
window.addEventListener('keyup', (e) => {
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
    showToast('正与大鱼角力，先分出胜负再回镇！');
    return;
  }
  sim.cancelCast();
  sm.returnToTown({ forcedBySnap: false });
  showToast('已平安返抵青溪古镇，耐久已修整，居民闲聊已刷新！');
  townUI.openTown('shops');
});

btnMute.addEventListener('click', () => {
  audio.unlock();
  sm.toggleMute();
  updateHud();
});

btnSave.addEventListener('click', () => {
  townUI.openSavePanel();
});

btnDebug.addEventListener('click', () => {
  townUI.toggleDebug();
});

btnStart.addEventListener('click', () => {
  audio.unlock();
  startOverlay.classList.add('hidden');
  audio.playJig();
});

sm.subscribe(() => {
  updateHud();
});

// ---- Main Loop ----
let lastTs = performance.now();
function loop(ts) {
  const dt = (ts - lastTs) / 1000;
  lastTs = ts;

  if (!townUI.isOpen()) {
    sim.update(dt);
  }
  renderer.render();
  updateActionButtons();
  requestAnimationFrame(loop);
}

updateHud();
requestAnimationFrame(loop);

// ---- Deterministic Self-Test Hook (opengame-v2-game standard) ----
window.__omGame = {
  getState: () => ({ phase: sim.phase, depth: sim.hookDepth, state: sm.state }),
  runSelfTests: () => {
    const checks = {};

    checks.canvasDimensions = {
      pass: canvas.width === STAGE_W && canvas.height === STAGE_H,
      detail: `${canvas.width}x${canvas.height}`,
    };

    // Test isolated state manager logic (no mutation of player's active run or localStorage)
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
    const caught = testSm.addCatch(sampleFish, 2.5);
    const moveRes = testSm.moveToStorage(caught.catchItem.uid);
    const backRes = testSm.moveToBackpack(caught.catchItem.uid);
    const sellRes = testSm.sellCatch(caught.catchItem.uid, 'backpack');
    checks.backpackAndStorageFlow = {
      pass: Boolean(caught.storedInBackpack && moveRes.ok && backRes.ok && sellRes.ok && sellRes.earned > 0),
      detail: `earned=${sellRes.earned}`,
    };

    // Test isolated fishing state machine transition without mutating live player run
    const testSim = new FishingSimulation(testSm, {
      unlock() {},
      playCast() {},
      playJig() {},
      playBite() {},
      playHookSet() {},
      playReelTick() {},
      playWarning() {},
      playSurge() {},
      playCatchFanfare() {},
      playSnap() {},
      playEscape() {},
      playCoin() {},
    });
    const prevPhase = testSim.phase;
    testSim.castLine();
    testSim.update(0.2);
    const sankOk = testSim.phase === 'SINKING' && Number.isFinite(testSim.hookDepth) && testSim.hookDepth > 0;
    testSim.pressAction(); // hover
    const hoverOk = testSim.phase === 'HOVERING';
    testSim.cancelCast();
    checks.fishingLoopTransitions = {
      pass: sankOk && hoverOk && testSim.phase === 'IDLE',
      detail: `prev=${prevPhase}, sank=${sankOk}, hover=${hoverOk}`,
    };

    checks.noNaNPhysics = {
      pass:
        Number.isFinite(sim.hookDepth) &&
        Number.isFinite(sim.fightProgress) &&
        Number.isFinite(sim.fightTension),
      detail: `depth=${sim.hookDepth}, prog=${sim.fightProgress}, tens=${sim.fightTension}`,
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
        // Complete first 5-catch milestone trial in isolated state
        testSm.state.totalCaught = 5;
        const claim = testSm.claimMilestoneTrial('trial_first_5');
        return Boolean(has3 && claim.ok && testSm.state.anglerXp >= 15);
      })(),
      detail: `daily=${testSm.state.dailyQuests.length}, xp=${testSm.state.anglerXp}`,
    };

    return checks;
  },
};
