// 包 C1 + V2.5「青溪别院」活水鱼池游动仿真器（纯逻辑层，与渲染解耦）
// 特点：小鱼最小展示宽度提升 ~30%、短弧平滑换向不压扁、点空白水域涟漪+轻撒鱼食（无消耗无饥饿无数值收益）、
// 差异化游速与停留习惯、尾部摆动、轻微避让、点击命中。

import { getFishById } from '../config/fish.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export class PondSimulation {
  constructor(pondConfig) {
    this.config = pondConfig || {
      fishCenter: [0.16, 0.32, 0.84, 0.81],
      maxFishWidth: 0.22,
      layers: [],
    };
    this.actors = new Map(); // instanceId -> actor
    this.ripples = []; // [{ x, y, r, maxR, alpha }]
    this.pellets = []; // [{ id, x, y, life, maxLife, r, wobble }]
    this.feedCooldown = 0;
    this.time = 0;
    this.selectedInstanceId = null;
  }

  setConfig(pondConfig) {
    if (pondConfig && Array.isArray(pondConfig.fishCenter) && pondConfig.fishCenter.length === 4) {
      this.config = pondConfig;
    }
  }

  syncFishes(pondFishes = []) {
    const [left, top, right, bottom] = this.config.fishCenter;
    const validIds = new Set();

    pondFishes.forEach((fishItem, idx) => {
      const id = fishItem.instanceId;
      validIds.add(id);
      const sp = getFishById(fishItem.fishId);
      const existing = this.actors.get(id);
      if (existing) {
        existing.item = fishItem;
        existing.species = sp;
        return;
      }

      const seed = hashSeed(id);
      const traits = this.computeTraits(fishItem, sp, seed);
      const laneRatio = (idx + 0.5) / Math.max(1, pondFishes.length);
      const startX = left + (right - left) * (0.22 + ((seed * 0.73 + idx * 0.29) % 0.58));
      const startY = clamp(
        top + (bottom - top) * (traits.preferDepth * 0.55 + laneRatio * 0.45),
        top + 0.03,
        bottom - 0.03
      );
      const dir = seed >= 0.5 ? 1 : -1;

      this.actors.set(id, {
        instanceId: id,
        item: fishItem,
        species: sp,
        x: startX,
        y: startY,
        vx: dir * traits.baseSpeed * 0.7,
        vy: (seed - 0.5) * 0.012,
        facingDir: dir, // +1 or -1
        turnAnim: 1, // 1 = 完成朝向, 0..1 = 短弧换向过渡（永不压成细条）
        pitch: 0, // 游动与短弧换向时的微倾角
        tailPhase: seed * Math.PI * 2,
        restTimer: 0,
        cruiseTimer: 2.2 + seed * 4.5,
        targetX: left + (right - left) * (0.2 + ((seed * 1.37) % 0.6)),
        targetY: top + (bottom - top) * clamp(traits.preferDepth + (seed - 0.5) * 0.25, 0.08, 0.92),
        rippleCooldown: 1.5 + seed * 3.0,
        scatterTimer: 0,
        traits,
      });
    });

    for (const id of this.actors.keys()) {
      if (!validIds.has(id)) {
        this.actors.delete(id);
        if (this.selectedInstanceId === id) {
          this.selectedInstanceId = null;
        }
      }
    }
  }

  computeTraits(fishItem, sp, seed) {
    const maxW = this.config.maxFishWidth || 0.22;
    const minW = sp?.minWeight || 0.5;
    const maxWt = sp?.maxWeight || 5;
    const weightNorm = clamp((fishItem.weight - minW) / Math.max(0.05, maxWt - minW), 0, 1);

    // V2.5 P1：小鱼最小显示宽度提升约 30%（0.105 -> 0.138），受 maxFishWidth 限制
    const sizeBase = sp ? clamp(0.11 + sp.sizePx / 420, 0.138, 0.195) : 0.148;
    const widthNorm = clamp(sizeBase + weightNorm * 0.032, 0.138, maxW);

    const bt = sp?.bodyType || 'fusiform';
    const isBottomDweller = bt === 'catfish' || bt === 'eel' || bt === 'ray' || bt === 'turtle_beast';
    const isGlider = bt === 'whale' || bt === 'swordfish' || sp?.rarity === 'boss' || sp?.rarity === 'mythic';

    const rawSpeed = sp ? clamp(sp.speed / 700, 0.034, 0.086) : 0.055;
    const baseSpeed = isGlider ? rawSpeed * 0.72 : isBottomDweller ? rawSpeed * 0.8 : rawSpeed * (0.9 + seed * 0.22);

    return {
      widthNorm,
      baseSpeed,
      preferDepth: isBottomDweller ? 0.72 : isGlider ? 0.48 : 0.36 + seed * 0.34,
      restChance: isBottomDweller ? 0.38 : isGlider ? 0.2 : 0.15,
      restDuration: isBottomDweller ? [1.8, 3.8] : [0.9, 2.2],
      turnResponsiveness: isGlider ? 1.55 : isBottomDweller ? 1.85 : 2.4,
    };
  }

  pickNewTarget(actor, awayFrom = null) {
    const [left, top, right, bottom] = this.config.fishCenter;
    const padX = Math.min(0.06, actor.traits.widthNorm * 0.28);
    const padY = 0.035;
    const xMin = left + padX;
    const xMax = Math.max(xMin + 0.05, right - padX);
    const yMin = top + padY;
    const yMax = Math.max(yMin + 0.05, bottom - padY);

    if (awayFrom) {
      const ang = Math.atan2(actor.y - awayFrom.y, actor.x - awayFrom.x) + (Math.random() - 0.5) * 1.1;
      actor.targetX = clamp(actor.x + Math.cos(ang) * 0.26, xMin, xMax);
      actor.targetY = clamp(actor.y + Math.sin(ang) * 0.18, yMin, yMax);
      actor.cruiseTimer = 2.0 + Math.random() * 2.2;
      return;
    }

    const goRight = actor.x < (xMin + xMax) * 0.5 ? Math.random() < 0.78 : Math.random() < 0.22;
    actor.targetX = goRight
      ? xMin + (xMax - xMin) * (0.55 + Math.random() * 0.42)
      : xMin + (xMax - xMin) * (0.03 + Math.random() * 0.42);
    const prefY = yMin + (yMax - yMin) * actor.traits.preferDepth;
    actor.targetY = clamp(prefY + (Math.random() - 0.5) * (yMax - yMin) * 0.56, yMin, yMax);
    actor.cruiseTimer = 2.8 + Math.random() * 4.4;
  }

  spawnRipple(nx, ny, maxR = 0.065) {
    if (this.ripples.length >= 22) this.ripples.shift();
    this.ripples.push({
      x: nx,
      y: ny,
      r: 0.008,
      maxR,
      alpha: 0.42,
    });
  }

  /**
   * 点空白池面轻撒少量鱼食（纯观赏互动：无消耗、无饥饿、无持久收益；带冷却与粒子上限）
   */
  dropFood(nx, ny, { lowPower = false } = {}) {
    const [left, top, right, bottom] = this.config.fishCenter;
    // 只在水域附近生效
    if (ny < top - 0.06 || ny > bottom + 0.08) return false;
    this.spawnRipple(nx, ny, 0.068);
    if (this.feedCooldown > 0) return false;

    const maxPellets = lowPower ? 5 : 12;
    const count = lowPower ? 2 : 3;
    this.feedCooldown = 0.45;

    for (let i = 0; i < count; i++) {
      if (this.pellets.length >= maxPellets) this.pellets.shift();
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.9;
      const spread = 0.012 + Math.random() * 0.022;
      this.pellets.push({
        id: Math.random().toString(36).slice(2),
        x: clamp(nx + Math.cos(ang) * spread, left + 0.02, right - 0.02),
        y: clamp(ny + Math.sin(ang) * spread * 0.65, top + 0.02, bottom - 0.02),
        life: 9.5 + Math.random() * 2.5,
        maxLife: 12,
        r: 2.4 + Math.random() * 1.1,
        wobble: Math.random() * Math.PI * 2,
      });
    }
    return true;
  }

  update(rawDt, weatherId = 'sunny') {
    const dt = clamp(rawDt, 0.001, 0.05);
    this.time += dt;
    if (this.feedCooldown > 0) this.feedCooldown = Math.max(0, this.feedCooldown - dt);

    const [left, top, right, bottom] = this.config.fishCenter;
    const actorList = Array.from(this.actors.values());

    // 更新漂浮鱼食
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const p = this.pellets[i];
      p.life -= dt;
      p.x = clamp(p.x + Math.sin(this.time * 1.4 + p.wobble) * 0.002 * dt, left + 0.01, right - 0.01);
      if (p.life <= 0) this.pellets.splice(i, 1);
    }

    const rainChance = weatherId === 'rain' ? 1.8 : 0.22;
    if (Math.random() < dt * rainChance) {
      this.spawnRipple(
        left + Math.random() * (right - left),
        top + Math.random() * (bottom - top),
        weatherId === 'rain' ? 0.048 : 0.062
      );
    }

    for (let i = 0; i < actorList.length; i++) {
      const a = actorList[i];
      const tr = a.traits;
      if (a.scatterTimer > 0) a.scatterTimer = Math.max(0, a.scatterTimer - dt);

      // 寻找附近可啄食的鱼食（散开期内暂不回头抢食）
      let nearestPellet = null;
      let nearestPelletIdx = -1;
      let nearestDist = 0.42;
      if (this.pellets.length > 0 && a.scatterTimer <= 0) {
        for (let pi = 0; pi < this.pellets.length; pi++) {
          const pl = this.pellets[pi];
          const d = Math.hypot(pl.x - a.x, (pl.y - a.y) * 1.35);
          if (d < nearestDist) {
            nearestDist = d;
            nearestPellet = pl;
            nearestPelletIdx = pi;
          }
        }
      }

      if (nearestPellet) {
        // 循柔弧靠近鱼食
        a.restTimer = 0;
        const dx = nearestPellet.x - a.x;
        const dy = nearestPellet.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.036) {
          // 啄食成功：荡开细微水纹，鱼舒展散开
          this.spawnRipple(nearestPellet.x, nearestPellet.y, 0.055);
          this.pellets.splice(nearestPelletIdx, 1);
          a.scatterTimer = 1.4 + Math.random() * 0.8;
          this.pickNewTarget(a, { x: nearestPellet.x, y: nearestPellet.y });
        } else {
          const nx = dx / Math.max(0.001, dist);
          const ny = dy / Math.max(0.001, dist);
          // 加上一点点切向弧度，避免直线僵硬扑食
          const arcSign = i % 2 === 0 ? 1 : -1;
          const desiredVx = (nx - ny * 0.14 * arcSign) * tr.baseSpeed * 1.18;
          const desiredVy = (ny + nx * 0.14 * arcSign) * tr.baseSpeed * 0.88;
          a.vx += (desiredVx - a.vx) * Math.min(1, dt * tr.turnResponsiveness * 1.25);
          a.vy += (desiredVy - a.vy) * Math.min(1, dt * tr.turnResponsiveness * 1.25);
        }
      } else if (a.restTimer > 0) {
        a.restTimer = Math.max(0, a.restTimer - dt);
        a.vx *= Math.max(0, 1 - dt * 2.4);
        a.vy *= Math.max(0, 1 - dt * 2.4);
        a.tailPhase += dt * 2.6;
        if (a.restTimer <= 0) {
          this.pickNewTarget(a);
        }
      } else {
        a.cruiseTimer -= dt;
        const dx = a.targetX - a.x;
        const dy = a.targetY - a.y;
        const dist = Math.hypot(dx, dy);

        if (dist < 0.045 || a.cruiseTimer <= 0) {
          if (Math.random() < tr.restChance) {
            const [rMin, rMax] = tr.restDuration;
            a.restTimer = rMin + Math.random() * (rMax - rMin);
          } else {
            this.pickNewTarget(a);
          }
        }

        const nx = dist > 0.001 ? dx / dist : 0;
        const ny = dist > 0.001 ? dy / dist : 0;
        const desiredVx = nx * tr.baseSpeed;
        const desiredVy = ny * tr.baseSpeed * 0.62;

        a.vx += (desiredVx - a.vx) * Math.min(1, dt * tr.turnResponsiveness);
        a.vy += (desiredVy - a.vy) * Math.min(1, dt * tr.turnResponsiveness);
      }

      // 鱼群轻微避让
      for (let j = 0; j < actorList.length; j++) {
        if (i === j) continue;
        const b = actorList[j];
        const rx = a.x - b.x;
        const ry = (a.y - b.y) * 1.45;
        const d = Math.hypot(rx, ry);
        const minSep = (a.traits.widthNorm + b.traits.widthNorm) * 0.56;
        if (d > 0.0005 && d < minSep) {
          const push = ((minSep - d) / minSep) * 0.055 * dt;
          a.vx += (rx / d) * push;
          a.vy += (ry / d) * push * 0.65;
        }
      }

      // 软边界回引（靠近边线前先沿短弧调头）
      const padX = Math.min(0.055, tr.widthNorm * 0.3);
      if (a.x < left + padX) a.vx += 0.085 * dt;
      else if (a.x > right - padX) a.vx -= 0.085 * dt;
      if (a.y < top + 0.025) a.vy += 0.065 * dt;
      else if (a.y > bottom - 0.025) a.vy -= 0.065 * dt;

      const spd = Math.hypot(a.vx, a.vy);
      const maxSpd = tr.baseSpeed * 1.38;
      if (spd > maxSpd) {
        a.vx = (a.vx / spd) * maxSpd;
        a.vy = (a.vy / spd) * maxSpd;
      }
      a.x = clamp(a.x + a.vx * dt, left, right);
      a.y = clamp(a.y + a.vy * dt, top, bottom);

      // 短弧换向（避免横向压扁成细条）：仅在水平速度明确反向时触发轻快短弧转身
      if (Math.abs(a.vx) > 0.006) {
        const nextDir = a.vx >= 0 ? 1 : -1;
        if (nextDir !== a.facingDir) {
          a.facingDir = nextDir;
          a.turnAnim = 0; // 开始短弧平滑回弹 (0.58 -> 1.0)
          // 转身瞬间略加一点点纵向柔弧
          a.vy += (a.y > (top + bottom) * 0.5 ? -1 : 1) * 0.008;
        }
      }
      if (a.turnAnim < 1) {
        a.turnAnim = Math.min(1, a.turnAnim + dt / 0.22);
      }

      // 自然游动俯仰角（随 vy/vx 柔和倾斜，最大 ±0.22 rad）
      const targetPitch = clamp((a.vy / Math.max(0.022, Math.abs(a.vx) + 0.015)) * a.facingDir * 0.22, -0.22, 0.22);
      a.pitch += (targetPitch - a.pitch) * Math.min(1, dt * 6);

      const tailRate = 3.2 + clamp(spd / Math.max(0.01, tr.baseSpeed), 0, 1.4) * 5.0;
      a.tailPhase += dt * tailRate;

      a.rippleCooldown -= dt;
      if (a.rippleCooldown <= 0 && spd > tr.baseSpeed * 0.45) {
        this.spawnRipple(a.x, a.y, 0.052);
        a.rippleCooldown = 2.6 + Math.random() * 3.4;
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 0.048;
      rp.alpha = Math.max(0, 0.42 * (1 - rp.r / rp.maxR));
      if (rp.r >= rp.maxR || rp.alpha <= 0.01) {
        this.ripples.splice(i, 1);
      }
    }
  }

  hitTest(nx, ny) {
    const sorted = Array.from(this.actors.values()).sort((a, b) => b.y - a.y);
    for (const a of sorted) {
      const rx = Math.max(0.085, a.traits.widthNorm * 0.62);
      const ry = Math.max(0.052, a.traits.widthNorm * 0.36);
      const dx = (nx - a.x) / rx;
      const dy = (ny - a.y) / ry;
      if (dx * dx + dy * dy <= 1.0) {
        return a;
      }
    }
    return null;
  }

  getActorsSortedByDepth() {
    return Array.from(this.actors.values()).sort((a, b) => a.y - b.y);
  }
}
