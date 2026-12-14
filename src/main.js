import { BAITS } from './config/items.js';
import { getFishById, getFishByWater } from './config/fish.js';
import { GameStateManager } from './engine/state.js';
import { SafeAudioEngine } from './engine/audio.js';
import { FishingSimulation, STAGE_W, STAGE_H, WORLD_W } from './engine/fishing.js';
import { CanvasRenderer } from './render/canvasRenderer.js';
import { TownUIController } from './ui/townUI.js';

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
const elBaitStrip = document.getElementById('bait-strip');
const btnPrimary = document.getElementById('btn-primary');
const btnSubLeft = document.getElementById('btn-sub-left');
const btnTown = document.getElementById('btn-town');
const btnMute = document.getElementById('btn-mute');
const btnSave = document.getElementById('btn-save');
const btnDebug = document.getElementById('btn-debug');
const elTownBadge = document.getElementById('btn-town-badge');
const elToast = document.getElementById('toast-banner');
const startOverlay = document.getElementById('start-overlay');
const btnStart = document.getElementById('start');

// Strict Localhost-Only Debug Guard:
// Production deployments (e.g. jade-abyss.netlify.app) NEVER mount debug cheats/full-map tools even with ?debug=1!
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

const townUI = new TownUIController(sm, audio, {
  enableDebug: IS_DEBUG_MODE,
  onSailOut: () => {
    sim.cancelCast();
    sim.populateWater({ rotateWeather: true });
    updateHud();
    if (sim.weather) {
      showToast(`${sim.weather.icon} 今日天色【${sim.weather.name}】：${sim.weather.hint}`);
    }
  },
  onSelectWater: () => {
    sim.cancelCast();
    sim.populateWater({ rotateWeather: true });
    updateHud();
  },
  onSpawnBoss: () => sim.spawnApexShowcase(),
  onCycleWeather: () => {
    const w = sim.cycleWeather();
    updateHud();
    return w;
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
  if (elWeather && sim.weather) {
    elWeather.textContent = `${sim.weather.icon}${sim.weather.name}`;
  }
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
    btnPrimary.textContent = sim.isDropInHotspot() ? '✨ 鱼窝抛竿！' : '抛竿入水';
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
    } else if (sim.fishIntent === 'EXHAUSTED') {
      btnPrimary.textContent = '✨ 按住双倍猛收！';
      btnPrimary.classList.add('phase-calm');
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

// ---- Zero-Conflict Mobile 3C Input: Floating Horizontal Virtual Joystick + 1:1 Hook Drag + Button Cast ----
function clientToCanvasPos(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / Math.max(1, rect.width)) * STAGE_W,
    y: ((clientY - rect.top) / Math.max(1, rect.height)) * STAGE_H,
    scaleX: STAGE_W / Math.max(1, rect.width),
  };
}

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

// Canvas gesture router:
// - IDLE / RESULT: Press & hold anywhere + slide left/right = buttery smooth analog virtual joystick sailing!
//                  Release = smooth water glide stop; casting stays cleanly on bottom button (zero wasted baits!).
// - SINKING: Drag left/right = direct 1:1 responsive hook steering to dodge small fish & scoop treasures;
//            short tap (<10px) stops & jigs!
// - HOVERING / BITE / FIGHT: Direct press/hold acts as 1-thumb jig / hook-set / reel!
let canvasPointerActive = false;
let pointerDownPhase = null;
let pointerStartX = 0;
let pointerLastX = 0;
let pointerOriginCanvas = { x: 360, y: 640 };
let pointerDragged = false;

canvas.addEventListener('pointerdown', (e) => {
  if (townUI.isOpen() || !startOverlay.classList.contains('hidden')) return;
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
    // Ready for 1:1 relative horizontal drag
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
    // Analog floating horizontal joystick: 8px deadzone, 68px CSS drag = full speed!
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
    // Direct 1:1 responsive hook dodge steering!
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

// Keyboard support: Space = Cast/Jig/Reel, A/D or Left/Right = Sail Boat (IDLE) or Steer Hook (SINKING)
const keysDown = new Set();
function syncSteerKeys() {
  const left = keysDown.has('ArrowLeft') || keysDown.has('KeyA');
  const right = keysDown.has('ArrowRight') || keysDown.has('KeyD');
  sim.setSteerKey(left && !right ? -1 : right && !left ? 1 : 0);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD') {
    if (!townUI.isOpen() && startOverlay.classList.contains('hidden')) {
      keysDown.add(e.code);
      syncSteerKeys();
    }
  } else if (e.code === 'Space' && !e.repeat) {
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

if (IS_DEBUG_MODE && btnDebug) {
  btnDebug.addEventListener('click', () => {
    townUI.toggleDebug();
  });
}

if (elWeather) {
  elWeather.addEventListener('click', () => {
    if (sim.weather) {
      showToast(`${sim.weather.icon} 当前【${sim.weather.name}】：${sim.weather.hint}`);
    }
  });
}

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

// ---- Deterministic Self-Test Hook ----
window.__omGame = {
  getState: () => ({
    phase: sim.phase,
    depth: sim.hookDepth,
    boatX: sim.boatX,
    cameraX: sim.cameraX,
    hotspotX: sim.hotspot.x,
    state: sm.state,
  }),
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
    const moveRes = testSm.moveToStorage(caught.catchItem.uid);
    const backRes = testSm.moveToBackpack(caught.catchItem.uid);
    const sellRes = testSm.sellCatch(caught.catchItem.uid, 'backpack');
    checks.backpackAndStorageFlow = {
      pass: Boolean(caught.storedInBackpack && moveRes.ok && backRes.ok && sellRes.ok && sellRes.earned > 0),
      detail: `earned=${sellRes.earned}`,
    };

    const noopAudio = {
      unlock() {},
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

    testSim.swimmers = []; // Keep deterministic steering test isolated from random bites
    testSim.castLine();
    const castX = testSim.hookX;
    testSim.setSteerKey(-1);
    for (let i = 0; i < 6; i++) testSim.update(0.05);
    const steeredHookOk = testSim.phase === 'SINKING' && testSim.hookX < castX - 20;
    testSim.setSteerKey(0);

    testSim.pressAction(); // hover
    const hoverOk = testSim.phase === 'HOVERING';
    testSim.cancelCast();

    checks.panoramicBoatAndHookSteer = {
      pass: movedBoatOk && steeredHookOk && hoverOk && testSim.phase === 'IDLE',
      detail: `boatMoved=${movedBoatOk}, hookSteered=${steeredHookOk}, hover=${hoverOk}`,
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

    return checks;
  },
};
