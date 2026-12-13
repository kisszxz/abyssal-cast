import { tuning } from '../config/tuning.js';
import { getFishByWater } from '../config/fish.js';

export const STAGE_W = 720;
export const STAGE_H = 1280;
export const WATER_SURFACE_Y = 350;
export const WATER_BOTTOM_Y = 1040;
export const HOOK_X = STAGE_W * 0.56;

export function depthToY(depthM, maxDepthM) {
  const ratio = Math.max(0, Math.min(1, depthM / Math.max(1, maxDepthM)));
  return WATER_SURFACE_Y + 22 + ratio * (WATER_BOTTOM_Y - WATER_SURFACE_Y - 46);
}

export class FishingSimulation {
  constructor(stateManager, audio) {
    this.sm = stateManager;
    this.audio = audio;

    this.phase = 'IDLE'; // IDLE | SINKING | HOVERING | BITE | FIGHT | RESULT
    this.hookDepth = 0;
    this.hookX = HOOK_X;
    this.hookSway = 0;
    this.weedTangled = false;

    this.holdingInput = false;
    this.time = 0;

    this.swimmers = [];
    this.activeSwimmer = null;
    this.biteTimer = 0;

    // Fight state (light N1)
    this.fightFish = null;
    this.fightWeight = 1;
    this.fightStartDepth = 0;
    this.fightProgress = 34;
    this.fightTension = 18;
    this.fishIntent = 'CALM';
    this.intentTimer = 1.6;
    this.fightDuration = 0;
    this.reelClickCooldown = 0;

    this.lastResult = null;
    this.resultTimer = 0;

    this.particles = [];
    this.ripples = [];
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.hitStop = 0;

    this.onResult = null;
    this.onForcedReturn = null;
    this.onToast = null;

    this.populateWater();
  }

  populateWater() {
    const water = this.sm.getCurrentWater();
    const speciesList = getFishByWater(water.id);
    this.swimmers = [];
    const count = 10;
    for (let i = 0; i < count; i++) {
      this.swimmers.push(this.spawnSwimmer(speciesList, true));
    }
    this.ensureBossChance(speciesList);
  }

  ensureBossChance(speciesList) {
    const bosses = speciesList.filter((s) => s.rarity === 'boss' || s.rarity === 'mythic');
    if (bosses.length === 0) return;
    const hasBoss = this.swimmers.some((sw) => sw.species.rarity === 'boss' || sw.species.rarity === 'mythic');
    if (hasBoss) return;
    const bait = this.sm.getCurrentBait();
    const rareMul = 1 + (this.sm.getAnglerRank().current.rareBonus || 0);
    const chance = Math.min(0.9, 0.24 * bait.bossBonus * rareMul);
    if (Math.random() < chance) {
      const picked = bosses[Math.floor(Math.random() * bosses.length)];
      this.swimmers[this.swimmers.length - 1] = this.makeSwimmer(picked, true);
    }
  }

  spawnSwimmer(speciesList, randomX = false) {
    const bait = this.sm.getCurrentBait();
    const rareMul = 1 + (this.sm.getAnglerRank().current.rareBonus || 0);
    const weighted = [];
    for (const sp of speciesList) {
      let w =
        sp.rarity === 'common'
          ? 38
          : sp.rarity === 'uncommon'
            ? 24
            : sp.rarity === 'rare'
              ? 12
              : sp.rarity === 'boss'
                ? 4
                : 3;
      if (sp.rarity === 'rare') w *= bait.rarityBonus * rareMul;
      if (sp.rarity === 'boss' || sp.rarity === 'mythic') w *= bait.bossBonus * rareMul;
      weighted.push({ sp, w });
    }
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
    return this.makeSwimmer(picked, randomX);
  }

  makeSwimmer(species, randomX = false) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const depth = species.minDepth + Math.random() * (species.maxDepth - species.minDepth);
    const x = randomX ? 90 + Math.random() * (STAGE_W - 180) : dir === 1 ? -80 : STAGE_W + 80;
    return {
      id: Math.random().toString(36).slice(2),
      species,
      x,
      depth,
      dir,
      speed: species.speed * (0.85 + Math.random() * 0.3),
      tailPhase: Math.random() * Math.PI * 2,
      interest: 0,
      spooked: 0,
    };
  }

  // ---- Input Actions ----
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
      this.hookX += (HOOK_X - this.hookX) * 0.45; // Re-center against sea current
      this.spawnRipple(this.hookX, depthToY(this.hookDepth, water.maxDepth), '#bfeae0', 46);
      this.audio.playJig();
    } else if (this.phase === 'HOVERING') {
      this.hookDepth = Math.max(1.2, this.hookDepth - liftM);
      this.hookX += (HOOK_X - this.hookX) * 0.45;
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

  cancelCast() {
    if (this.phase === 'SINKING' || this.phase === 'HOVERING' || this.phase === 'BITE') {
      this.phase = 'IDLE';
      this.hookDepth = 0;
      this.hookX = HOOK_X;
      this.weedTangled = false;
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
    this.hookDepth = 0.5;
    this.hookX = HOOK_X;
    this.weedTangled = false;
    this.activeSwimmer = null;
    this.lastResult = null;

    const water = this.sm.getCurrentWater();
    this.ensureBossChance(getFishByWater(water.id));

    this.spawnSplash(this.hookX, WATER_SURFACE_Y, 12);
    this.spawnRipple(this.hookX, WATER_SURFACE_Y, '#eef5ee', 64);
    this.audio.playCast();
  }

  startFight() {
    if (!this.activeSwimmer) {
      this.phase = 'IDLE';
      return;
    }
    const sp = this.activeSwimmer.species;
    const weight = sp.minWeight + Math.random() * (sp.maxWeight - sp.minWeight);

    this.phase = 'FIGHT';
    this.fightFish = sp;
    this.fightWeight = Number(weight.toFixed(2));
    this.fightStartDepth = this.hookDepth;
    this.fightProgress = 34;
    this.fightTension = 18;
    this.fishIntent = 'CALM';
    this.intentTimer = 1.05 + Math.random() * 0.85;
    this.fightDuration = 0;
    this.hitStop = 0.06;
    this.triggerShake(6, 0.16);
    this.spawnSplash(this.hookX, depthToY(this.hookDepth, this.sm.getCurrentWater().maxDepth), 16);
    this.audio.playHookSet();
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

    this.updateParticles(dt);
    this.updateSwimmers(dt);

    const water = this.sm.getCurrentWater();
    const mech = water.mechanics || {};
    const maxReachable = this.sm.getMaxReachableDepth();
    const bait = this.sm.getCurrentBait();
    // Scale sink speed proportionally so 120m abyss takes ~5-7s, never tedious!
    const depthSpeedScale = 1 + (water.maxDepth - 24) * 0.022;

    if (this.phase === 'SINKING') {
      let sinkRate = tuning.sinkSpeedMps * depthSpeedScale * bait.sinkMul;

      if (mech.hasWeeds && mech.weedZone) {
        if (this.hookDepth >= mech.weedZone.minM && this.hookDepth <= mech.weedZone.maxM) {
          this.weedTangled = true;
          sinkRate *= 0.35;
        } else if (this.hookDepth > mech.weedZone.maxM) {
          this.weedTangled = false;
        }
      }

      // Volcanic thermal updraft resists light baits in deep layer
      if (mech.thermalUpdraft && this.hookDepth > water.maxDepth * 0.45) {
        sinkRate = Math.max(1.2, sinkRate - mech.thermalUpdraft * (1.35 / Math.max(0.8, bait.sinkMul)));
        if (Math.random() < 0.25) {
          this.spawnBubble(this.hookX, depthToY(this.hookDepth, water.maxDepth));
        }
      }

      // Sea current gently drifts hook horizontally
      if (mech.currentStrength && this.hookDepth > water.maxDepth * 0.2) {
        const drift = Math.sin(this.time * 0.85) * mech.currentStrength * dt;
        this.hookX = Math.max(130, Math.min(STAGE_W - 110, this.hookX + drift));
      }

      this.hookDepth += sinkRate * dt;
      this.hookSway = Math.sin(this.time * 3.2) * 8;

      if (this.hookDepth >= maxReachable) {
        this.hookDepth = maxReachable;
        this.phase = 'HOVERING';
      }
      this.checkAttractAndBite(dt);
    } else if (this.phase === 'HOVERING') {
      let driftM = tuning.hoverDriftMps * depthSpeedScale;
      if (mech.thermalUpdraft && this.hookDepth > water.maxDepth * 0.48) {
        driftM = -0.65; // Thermal vent buoys the hook gently upward!
      }
      if (mech.currentStrength) {
        const driftX = Math.sin(this.time * 0.85) * mech.currentStrength * 0.65 * dt;
        this.hookX = Math.max(130, Math.min(STAGE_W - 110, this.hookX + driftX));
      }
      this.hookDepth = Math.max(1.2, Math.min(maxReachable, this.hookDepth + driftM * dt));
      this.hookSway = Math.sin(this.time * 2.4) * 10;
      this.checkAttractAndBite(dt);
    } else if (this.phase === 'BITE') {
      this.biteTimer -= dt;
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
      this.resultTimer -= dt;
      if (this.resultTimer <= 0) {
        this.phase = 'IDLE';
      }
    }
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
        sw.x = this.hookX + Math.sin(this.time * (this.fishIntent === 'SURGE' ? 22 : 9)) * (this.fishIntent === 'SURGE' ? 30 : 12);
        sw.depth = this.hookDepth;
        sw.tailPhase += dt * (this.fishIntent === 'SURGE' ? 24 : 11);
        continue;
      }

      sw.tailPhase += dt * (4 + sw.speed * 0.08);
      if (sw.spooked > 0) sw.spooked = Math.max(0, sw.spooked - dt);

      if (hookActive && sw.spooked <= 0) {
        const dyM = Math.abs(sw.depth - this.hookDepth);
        const dxPx = Math.abs(sw.x - this.hookX);
        const preferred = sw.species.preferredBaits.includes(bait.id);
        const attractR = tuning.attractRadiusM * depthScale * (preferred ? 1.35 : 0.9);
        if (dyM < attractR && dxPx < 250) {
          sw.interest = Math.min(1, sw.interest + dt * (preferred ? 0.95 : 0.45));
        } else {
          sw.interest = Math.max(0, sw.interest - dt * 0.6);
        }
      } else {
        sw.interest = Math.max(0, sw.interest - dt * 1.2);
      }

      if (sw.interest > 0.25 && hookActive) {
        const dx = this.hookX - sw.x;
        const dd = this.hookDepth - sw.depth;
        sw.dir = dx >= 0 ? 1 : -1;
        sw.x += Math.sign(dx) * Math.min(Math.abs(dx), sw.speed * 1.38 * dt);
        sw.depth += Math.sign(dd) * Math.min(Math.abs(dd), 3.0 * depthScale * dt);
      } else {
        sw.x += sw.dir * sw.speed * dt;
        if (sw.x < -140 || sw.x > STAGE_W + 140) {
          this.swimmers[i] = this.spawnSwimmer(speciesList, false);
        }
      }
    }
  }

  checkAttractAndBite(dt) {
    if (this.weedTangled && Math.random() < 0.7) return;
    const water = this.sm.getCurrentWater();
    const depthScale = water.maxDepth / 24;
    const bait = this.sm.getCurrentBait();

    for (const sw of this.swimmers) {
      if (sw.spooked > 0) continue;
      const dyM = Math.abs(sw.depth - this.hookDepth);
      const dxPx = Math.abs(sw.x - this.hookX);
      if (dyM <= tuning.biteDistanceM * depthScale && dxPx <= 42) {
        const pref = sw.species.preferredBaits.includes(bait.id) ? 1.85 : 0.85;
        if (Math.random() < dt * 2.9 * pref) {
          this.activeSwimmer = sw;
          this.phase = 'BITE';
          this.biteTimer = tuning.biteWindowSec;
          const hookY = depthToY(this.hookDepth, water.maxDepth);
          this.spawnRipple(this.hookX, hookY, '#f2c15a', 76);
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

    this.intentTimer -= dt;
    if (this.intentTimer <= 0) {
      if (this.fishIntent === 'CALM') {
        const chillBoost = mech.iceChill ? 1.18 : 1.0;
        if (Math.random() < sp.surgeChance * 2.05 * chillBoost) {
          this.fishIntent = 'TELEGRAPH';
          this.intentTimer = tuning.telegraphSec;
          this.audio.playWarning();
        } else {
          this.intentTimer = 0.8 + Math.random() * 0.7;
        }
      } else if (this.fishIntent === 'TELEGRAPH') {
        this.fishIntent = 'SURGE';
        const [minD, maxD] = sp.surgeDuration;
        this.intentTimer = minD + Math.random() * (maxD - minD);
        this.triggerShake(5, 0.2);
        this.audio.playSurge();
      } else {
        this.fishIntent = 'CALM';
        this.intentTimer = 1.2 + Math.random() * 1.1;
      }
    }

    const strengthRatio = sp.strength / rod.power;
    const rankTensionMul = 1 + (this.sm.getAnglerRank().current.tensionBonus || 0);
    const controlDiv = rod.tensionControl * rankTensionMul;

    if (this.holdingInput) {
      const riseBase = this.fishIntent === 'SURGE' ? tuning.tensionSurgeRise : tuning.tensionCalmRise;
      const tensionDelta = (riseBase * Math.max(0.62, strengthRatio)) / Math.sqrt(controlDiv);
      this.fightTension += tensionDelta * dt;

      const progMul = this.fishIntent === 'SURGE' ? 0.35 : 1.0;
      const progGain = (tuning.reelProgressRate * progMul) / Math.max(0.58, strengthRatio * 0.92);
      this.fightProgress += progGain * dt;

      this.reelClickCooldown -= dt;
      if (this.reelClickCooldown <= 0) {
        this.audio.playReelTick(this.fightTension / 100);
        this.reelClickCooldown = this.fightTension > 70 ? 0.08 : 0.13;
      }

      if (Math.random() < 0.35) {
        this.spawnBubble(this.hookX, depthToY(this.hookDepth, water.maxDepth));
      }
    } else {
      this.fightTension -= tuning.tensionCoolFall * Math.sqrt(controlDiv) * dt;
      const pullback = this.fishIntent === 'SURGE' ? tuning.surgePullbackRate : tuning.calmPullbackRate;
      this.fightProgress -= pullback * Math.min(1.5, strengthRatio) * dt;
    }

    this.fightTension = Math.max(0, Math.min(100, this.fightTension));
    this.fightProgress = Math.max(0, Math.min(100, this.fightProgress));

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
    const sp = this.fightFish;
    const outcome = this.sm.addCatch(sp, this.fightWeight, this.fightStartDepth);
    const duraCost =
      sp.rarity === 'mythic'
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

    this.phase = 'RESULT';
    this.resultTimer = 3.2;
    this.holdingInput = false;
    this.hookDepth = 0;
    this.hookX = HOOK_X;
    this.activeSwimmer = null;
    this.spawnSplash(this.hookX, WATER_SURFACE_Y, 26);
    this.triggerShake(7, 0.24);
    this.audio.playCatchFanfare(sp.rarity === 'boss' || sp.rarity === 'mythic' || sp.rarity === 'rare');

    this.lastResult = {
      type: 'CAUGHT',
      species: sp,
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
    this.resultTimer = 2.0;
    this.holdingInput = false;
    this.hookDepth = 0;
    this.hookX = HOOK_X;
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

  handleFishEscaped() {
    const sp = this.fightFish;
    if (this.activeSwimmer) {
      this.activeSwimmer.spooked = 5;
      this.activeSwimmer.interest = 0;
    }
    this.phase = 'RESULT';
    this.resultTimer = 1.8;
    this.holdingInput = false;
    this.hookDepth = 0;
    this.hookX = HOOK_X;
    this.activeSwimmer = null;
    this.audio.playEscape();

    this.lastResult = {
      type: 'ESCAPED',
      species: sp,
    };
    this.onResult?.(this.lastResult);
  }

  triggerShake(mag, sec) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, sec);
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
  }
}
