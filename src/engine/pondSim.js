// 包 C1「青溪别院」活水鱼池游动仿真器（纯逻辑层，与渲染解耦）
// 特点：差异化游速与停留习惯、自然弧线转向、尾部摆动、轻微避让、点击命中、零饥饿零死亡。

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
    this.ripples = []; // [{ x, y, r, maxR, alpha }] in normalized 0..1 space
    this.time = 0;
    this.selectedInstanceId = null;
  }

  setConfig(pondConfig) {
    if (pondConfig && Array.isArray(pondConfig.fishCenter) && pondConfig.fishCenter.length === 4) {
      this.config = pondConfig;
    }
  }

  /** 将状态池中的真实鱼列表同步到仿真体，保留已有鱼的位置与朝向避免跳变 */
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
        vy: (seed - 0.5) * 0.014,
        facing: dir, // smooth -1..1 for natural flip
        tailPhase: seed * Math.PI * 2,
        restTimer: 0,
        cruiseTimer: 2.2 + seed * 4.5,
        targetX: left + (right - left) * (0.2 + ((seed * 1.37) % 0.6)),
        targetY: top + (bottom - top) * clamp(traits.preferDepth + (seed - 0.5) * 0.25, 0.08, 0.92),
        rippleCooldown: 1.5 + seed * 3.0,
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

    // 体型宽度比例（相对画宽，上限严格遵循 pond.json 的 maxFishWidth）
    const sizeBase = sp ? clamp(sp.sizePx / 300, 0.105, 0.185) : 0.135;
    const widthNorm = clamp(sizeBase + weightNorm * 0.036, 0.105, maxW);

    // 不同鱼种具有不同游速与停留习惯
    const bt = sp?.bodyType || 'fusiform';
    const isBottomDweller = bt === 'catfish' || bt === 'eel' || bt === 'ray' || bt === 'turtle_beast';
    const isGlider = bt === 'whale' || bt === 'swordfish' || sp?.rarity === 'boss' || sp?.rarity === 'mythic';

    const rawSpeed = sp ? clamp(sp.speed / 700, 0.032, 0.088) : 0.055;
    const baseSpeed = isGlider ? rawSpeed * 0.72 : isBottomDweller ? rawSpeed * 0.8 : rawSpeed * (0.9 + seed * 0.22);

    return {
      widthNorm,
      baseSpeed,
      preferDepth: isBottomDweller ? 0.72 : isGlider ? 0.48 : 0.36 + seed * 0.34,
      restChance: isBottomDweller ? 0.42 : isGlider ? 0.22 : 0.16,
      restDuration: isBottomDweller ? [2.0, 4.2] : [1.0, 2.4],
      turnResponsiveness: isGlider ? 1.45 : isBottomDweller ? 1.8 : 2.3,
    };
  }

  pickNewTarget(actor) {
    const [left, top, right, bottom] = this.config.fishCenter;
    const padX = Math.min(0.06, actor.traits.widthNorm * 0.28);
    const padY = 0.035;
    const xMin = left + padX;
    const xMax = Math.max(xMin + 0.05, right - padX);
    const yMin = top + padY;
    const yMax = Math.max(yMin + 0.05, bottom - padY);

    // 倾向游向另一侧，呈现舒展的大弧度巡游
    const goRight = actor.x < (xMin + xMax) * 0.5 ? Math.random() < 0.78 : Math.random() < 0.22;
    actor.targetX = goRight
      ? xMin + (xMax - xMin) * (0.55 + Math.random() * 0.42)
      : xMin + (xMax - xMin) * (0.03 + Math.random() * 0.42);
    const prefY = yMin + (yMax - yMin) * actor.traits.preferDepth;
    actor.targetY = clamp(prefY + (Math.random() - 0.5) * (yMax - yMin) * 0.56, yMin, yMax);
    actor.cruiseTimer = 2.8 + Math.random() * 4.4;
  }

  spawnRipple(nx, ny, maxR = 0.065) {
    if (this.ripples.length > 22) this.ripples.shift();
    this.ripples.push({
      x: nx,
      y: ny,
      r: 0.008,
      maxR,
      alpha: 0.42,
    });
  }

  update(rawDt, weatherId = 'sunny') {
    const dt = clamp(rawDt, 0.001, 0.05);
    this.time += dt;
    const [left, top, right, bottom] = this.config.fishCenter;
    const actorList = Array.from(this.actors.values());

    // 偶发自然涟漪（烟雨天气频率更高）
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

      // 停留习惯：到达目标附近或计时结束，概率短暂停留悬停片刻再优雅转身
      if (a.restTimer > 0) {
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

      // 鱼群轻微避让（软排斥力，避免叠成一团）
      for (let j = 0; j < actorList.length; j++) {
        if (i === j) continue;
        const b = actorList[j];
        const rx = a.x - b.x;
        const ry = (a.y - b.y) * 1.45; // 竖屏比例修正
        const d = Math.hypot(rx, ry);
        const minSep = (a.traits.widthNorm + b.traits.widthNorm) * 0.56;
        if (d > 0.0005 && d < minSep) {
          const push = ((minSep - d) / minSep) * 0.055 * dt;
          a.vx += (rx / d) * push;
          a.vy += (ry / d) * push * 0.65;
        }
      }

      // 软边界回引（遵循 pond.json 的 fishCenter）
      const padX = Math.min(0.05, tr.widthNorm * 0.25);
      if (a.x < left + padX) a.vx += 0.08 * dt;
      else if (a.x > right - padX) a.vx -= 0.08 * dt;
      if (a.y < top + 0.02) a.vy += 0.06 * dt;
      else if (a.y > bottom - 0.02) a.vy -= 0.06 * dt;

      // 限速并积分位置
      const spd = Math.hypot(a.vx, a.vy);
      const maxSpd = tr.baseSpeed * 1.35;
      if (spd > maxSpd) {
        a.vx = (a.vx / spd) * maxSpd;
        a.vy = (a.vy / spd) * maxSpd;
      }
      a.x = clamp(a.x + a.vx * dt, left, right);
      a.y = clamp(a.y + a.vy * dt, top, bottom);

      // 自然平滑转身（接近 0 时快速过渡避免拉扁太久）
      if (Math.abs(a.vx) > 0.004) {
        const targetFace = a.vx >= 0 ? 1 : -1;
        a.facing += (targetFace - a.facing) * Math.min(1, dt * 6.5);
      }

      // 尾巴摆动速度随游速自适应
      const tailRate = 3.2 + clamp(spd / Math.max(0.01, tr.baseSpeed), 0, 1.4) * 5.0;
      a.tailPhase += dt * tailRate;

      // 偶发游动水纹
      a.rippleCooldown -= dt;
      if (a.rippleCooldown <= 0 && spd > tr.baseSpeed * 0.45) {
        this.spawnRipple(a.x, a.y, 0.052);
        a.rippleCooldown = 2.6 + Math.random() * 3.4;
      }
    }

    // 更新涟漪
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 0.048;
      rp.alpha = Math.max(0, 0.42 * (1 - rp.r / rp.maxR));
      if (rp.r >= rp.maxR || rp.alpha <= 0.01) {
        this.ripples.splice(i, 1);
      }
    }
  }

  /** 按归一化坐标 (0..1, 0..1) 查找被点击的鱼，优先返回视觉上最前景（y 较大）的鱼 */
  hitTest(nx, ny) {
    const sorted = Array.from(this.actors.values()).sort((a, b) => b.y - a.y);
    for (const a of sorted) {
      const rx = Math.max(0.075, a.traits.widthNorm * 0.6);
      const ry = Math.max(0.048, a.traits.widthNorm * 0.34);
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
