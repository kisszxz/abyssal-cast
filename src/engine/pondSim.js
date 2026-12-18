// 青溪别院 2.0 活水鱼池游动仿真器（纯逻辑层，与渲染解耦）
// 特点：
// - 支持 1..20 尾鱼按密度渐缩 + 3 层水深分层避让（同层强避让、异层轻错位，不拥挤不抽搐）
// - 新景 (Lv.1~4) 鱼体全轮廓严格约束在 x 5%~95%、y 29%~88%，Lv.1 左上避让竹筒 (x < 24% 且 y < 39%)
// - 独立免费「撒饵」模式：点水面落少量米粒，仅附近 3~5 尾鱼柔弧聚拢，约 4 秒后自然散开；带触发冷却，无消耗无饥饿
// - 短弧换向不压扁、差异化游速与停留习惯、保留精准点选（点鱼优先）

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
    this.sceneTier = null;
    this.bounds = [...this.config.fishCenter];
    this.avoidZones = [];

    this.actors = new Map(); // instanceId -> actor
    this.ripples = []; // [{ x, y, r, maxR, alpha }]
    this.pellets = []; // [{ id, clusterId, x, y, life, maxLife, r, wobble }]
    this.feedCooldown = 0;
    this.clusterSeq = 1;
    this.time = 0;
    this.selectedInstanceId = null;
  }

  setConfig(pondConfig) {
    if (pondConfig && Array.isArray(pondConfig.fishCenter) && pondConfig.fishCenter.length === 4) {
      this.config = pondConfig;
      this.refreshBounds();
    }
  }

  setSceneTier(sceneTier) {
    this.sceneTier = sceneTier || null;
    this.refreshBounds();
    // 切换景致时平滑把现有鱼约束进新边界并避开障碍区
    for (const a of this.actors.values()) {
      this.clampActorInsideBounds(a);
    }
  }

  refreshBounds() {
    if (this.sceneTier && Array.isArray(this.sceneTier.fishBounds) && this.sceneTier.fishBounds.length === 4) {
      this.bounds = [...this.sceneTier.fishBounds];
    } else if (this.config && Array.isArray(this.config.fishCenter) && this.config.fishCenter.length === 4) {
      this.bounds = [...this.config.fishCenter];
    } else {
      this.bounds = [0.05, 0.29, 0.95, 0.88];
    }
    this.avoidZones = Array.isArray(this.sceneTier?.avoidZones) ? this.sceneTier.avoidZones : [];
  }

  /** 根据池中鱼数渐进缩放尺寸（3尾=1.0，6尾≈0.91，10尾≈0.82，15尾≈0.72，20尾≈0.65） */
  computeDensityScale(count) {
    if (count <= 3) return 1;
    return clamp(1 - (count - 3) * 0.0205, 0.65, 1);
  }

  updateActorDisplayWidths() {
    const count = this.actors.size;
    const densityScale = this.computeDensityScale(count);
    const layerScales = [0.94, 1.0, 1.04];
    for (const a of this.actors.values()) {
      const layerMul = layerScales[a.depthLayer] || 1;
      a.displayWidthNorm = clamp(a.traits.widthNorm * densityScale * layerMul, 0.095, this.config.maxFishWidth || 0.22);
    }
  }

  getActorSafeRect(actor) {
    const [left, top, right, bottom] = this.bounds;
    const wNorm = actor.displayWidthNorm || actor.traits.widthNorm || 0.14;
    // 为整尾轮廓（含尾摆与俯仰）预留严格内边距，保证新景全轮廓不出 x 5%~95%、y 29%~88%
    const halfW = wNorm * 0.52;
    const halfH = wNorm * 0.26;
    const xMin = Math.min((left + right) * 0.5, left + halfW);
    const xMax = Math.max(xMin + 0.02, right - halfW);
    const yMin = Math.min((top + bottom) * 0.5, top + halfH);
    const yMax = Math.max(yMin + 0.02, bottom - halfH);
    return { xMin, xMax, yMin, yMax, halfW, halfH };
  }

  isInAvoidZone(x, y, halfW = 0.04, halfH = 0.025) {
    for (const z of this.avoidZones) {
      if (x - halfW < z.xMax && x + halfW > z.xMin && y - halfH < z.yMax && y + halfH > z.yMin) {
        return z;
      }
    }
    return null;
  }

  clampActorInsideBounds(actor) {
    const { xMin, xMax, yMin, yMax, halfW, halfH } = this.getActorSafeRect(actor);
    actor.x = clamp(actor.x, xMin, xMax);
    actor.y = clamp(actor.y, yMin, yMax);
    const hitZone = this.isInAvoidZone(actor.x, actor.y, halfW, halfH);
    if (hitZone) {
      const pushRight = hitZone.xMax + halfW + 0.015;
      const pushDown = hitZone.yMax + halfH + 0.015;
      if (pushRight - actor.x < pushDown - actor.y && pushRight <= xMax) {
        actor.x = pushRight;
      } else {
        actor.y = clamp(pushDown, yMin, yMax);
      }
    }
  }

  syncFishes(pondFishes = []) {
    const [left, top, right, bottom] = this.bounds;
    const validIds = new Set();
    const total = Math.max(1, pondFishes.length);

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
      // 3 层水深分层（上/中/深），结合索引打散防止 20 尾扎堆
      const depthLayer = traits.preferDepth > 0.64 ? 2 : traits.preferDepth < 0.42 ? 0 : idx % 3;
      const laneRatio = (idx + 0.5) / total;
      const colRatio = ((idx * 0.37 + seed * 0.63) % 0.82) + 0.09;
      const startX = left + (right - left) * colRatio;
      const startY = top + (bottom - top) * clamp(traits.preferDepth * 0.42 + laneRatio * 0.58, 0.08, 0.92);
      const dir = (idx + (seed >= 0.5 ? 1 : 0)) % 2 === 0 ? 1 : -1;

      const actor = {
        instanceId: id,
        item: fishItem,
        species: sp,
        depthLayer,
        displayWidthNorm: traits.widthNorm,
        x: startX,
        y: startY,
        vx: dir * traits.baseSpeed * 0.72,
        vy: (seed - 0.5) * 0.012,
        facingDir: dir,
        turnAnim: 1,
        pitch: 0,
        tailPhase: seed * Math.PI * 2,
        restTimer: 0,
        cruiseTimer: 2.2 + seed * 4.5,
        targetX: left + (right - left) * (0.16 + ((seed * 1.37 + idx * 0.19) % 0.68)),
        targetY: top + (bottom - top) * clamp(traits.preferDepth + (seed - 0.5) * 0.28, 0.1, 0.9),
        rippleCooldown: 2.0 + seed * 3.5,
        scatterTimer: 0,
        baitClusterId: null,
        baitGatherTimer: 0,
        traits,
      };
      this.actors.set(id, actor);
    });

    for (const id of this.actors.keys()) {
      if (!validIds.has(id)) {
        this.actors.delete(id);
        if (this.selectedInstanceId === id) {
          this.selectedInstanceId = null;
        }
      }
    }

    this.updateActorDisplayWidths();
    for (const a of this.actors.values()) {
      this.clampActorInsideBounds(a);
    }
  }

  computeTraits(fishItem, sp, seed) {
    const maxW = this.config.maxFishWidth || 0.22;
    const minW = sp?.minWeight || 0.5;
    const maxWt = sp?.maxWeight || 5;
    const weightNorm = clamp((fishItem.weight - minW) / Math.max(0.05, maxWt - minW), 0, 1);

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
      preferDepth: isBottomDweller ? 0.74 : isGlider ? 0.48 : 0.22 + seed * 0.58,
      restChance: isBottomDweller ? 0.34 : isGlider ? 0.18 : 0.14,
      restDuration: isBottomDweller ? [1.6, 3.4] : [0.8, 2.0],
      turnResponsiveness: isGlider ? 1.55 : isBottomDweller ? 1.85 : 2.35,
    };
  }

  pickNewTarget(actor, awayFrom = null) {
    const { xMin, xMax, yMin, yMax, halfW, halfH } = this.getActorSafeRect(actor);
    const layerCenter = actor.depthLayer === 0 ? 0.24 : actor.depthLayer === 1 ? 0.52 : 0.78;

    for (let attempt = 0; attempt < 6; attempt++) {
      let tx;
      let ty;
      if (awayFrom && attempt === 0) {
        const ang = Math.atan2(actor.y - awayFrom.y, actor.x - awayFrom.x) + (Math.random() - 0.5) * 1.15;
        tx = clamp(actor.x + Math.cos(ang) * 0.26, xMin, xMax);
        ty = clamp(actor.y + Math.sin(ang) * 0.18, yMin, yMax);
      } else {
        const goRight = actor.x < (xMin + xMax) * 0.5 ? Math.random() < 0.76 : Math.random() < 0.24;
        tx = goRight
          ? xMin + (xMax - xMin) * (0.52 + Math.random() * 0.46)
          : xMin + (xMax - xMin) * (0.02 + Math.random() * 0.46);
        const prefY = yMin + (yMax - yMin) * (layerCenter * 0.65 + actor.traits.preferDepth * 0.35);
        ty = clamp(prefY + (Math.random() - 0.5) * (yMax - yMin) * 0.46, yMin, yMax);
      }

      if (!this.isInAvoidZone(tx, ty, halfW, halfH) || attempt === 5) {
        actor.targetX = tx;
        actor.targetY = ty;
        actor.cruiseTimer = awayFrom ? 2.0 + Math.random() * 2.0 : 2.8 + Math.random() * 4.2;
        return;
      }
    }
  }

  spawnRipple(nx, ny, maxR = 0.065, lowPower = false) {
    const cap = lowPower ? 10 : 18;
    if (this.ripples.length >= cap) this.ripples.shift();
    this.ripples.push({
      x: nx,
      y: ny,
      r: 0.008,
      maxR,
      alpha: 0.4,
    });
  }

  /**
   * 独立免费「撒饵」模式触发：
   * - 点水面出现少量米粒（3~4 粒），限制连续触发（0.75s 冷却）
   * - 仅召唤附近 3~5 尾鱼柔弧聚拢，约 4 秒后自然散开（防止 20 尾扎堆）
   * - 无饥饿、无消耗、无数值收益
   */
  dropBaitCluster(nx, ny, { lowPower = false } = {}) {
    const [left, top, right, bottom] = this.bounds;
    if (ny < top - 0.04 || ny > bottom + 0.06) return { dropped: false, reason: 'OUT_OF_WATER' };
    this.spawnRipple(nx, ny, 0.066, lowPower);
    if (this.feedCooldown > 0) return { dropped: false, reason: 'COOLDOWN' };

    const safeX = clamp(nx, left + 0.04, right - 0.04);
    const safeY = clamp(ny, top + 0.04, bottom - 0.04);
    const avoid = this.isInAvoidZone(safeX, safeY, 0.02, 0.02);
    const dropX = avoid ? Math.min(right - 0.05, avoid.xMax + 0.04) : safeX;
    const dropY = avoid ? Math.min(bottom - 0.05, avoid.yMax + 0.04) : safeY;

    const maxPellets = lowPower ? 6 : 12;
    const count = lowPower ? 3 : 4;
    const clusterId = this.clusterSeq++;
    this.feedCooldown = 0.75;

    for (let i = 0; i < count; i++) {
      if (this.pellets.length >= maxPellets) this.pellets.shift();
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.85;
      const spread = 0.012 + Math.random() * 0.024;
      this.pellets.push({
        id: `${clusterId}_${i}`,
        clusterId,
        x: clamp(dropX + Math.cos(ang) * spread, left + 0.03, right - 0.03),
        y: clamp(dropY + Math.sin(ang) * spread * 0.65, top + 0.03, bottom - 0.03),
        life: 4.1 + Math.random() * 0.4,
        maxLife: 4.5,
        r: 2.0 + Math.random() * 0.9,
        wobble: Math.random() * Math.PI * 2,
      });
    }

    // 只选距离落点最近的 3~5 尾鱼弧线靠近，4 秒后自动散开
    const maxGatherers = lowPower ? 3 : 5;
    const candidates = Array.from(this.actors.values())
      .filter((a) => a.scatterTimer <= 0)
      .map((a) => ({ a, dist: Math.hypot(a.x - dropX, (a.y - dropY) * 1.35) }))
      .filter((c) => c.dist < 0.56)
      .sort((p, q) => p.dist - q.dist)
      .slice(0, maxGatherers);

    for (const { a } of candidates) {
      a.baitClusterId = clusterId;
      a.baitGatherTimer = 3.8 + Math.random() * 0.5; // 约 4 秒后散开
      a.restTimer = 0;
    }

    return { dropped: true, clusterId, attractedCount: candidates.length };
  }

  /** 兼容旧调用别名 */
  dropFood(nx, ny, opts) {
    return this.dropBaitCluster(nx, ny, opts).dropped;
  }

  update(rawDt, weatherId = 'sunny', { lowPower = false } = {}) {
    const dt = clamp(rawDt, 0.001, 0.05);
    this.time += dt;
    if (this.feedCooldown > 0) this.feedCooldown = Math.max(0, this.feedCooldown - dt);

    const [left, top, right, bottom] = this.bounds;
    const actorList = Array.from(this.actors.values());
    const nActors = actorList.length;

    // 更新米粒（约 4 秒后自然消散）
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const p = this.pellets[i];
      p.life -= dt;
      p.x = clamp(p.x + Math.sin(this.time * 1.6 + p.wobble) * 0.002 * dt, left + 0.02, right - 0.02);
      if (p.life <= 0) this.pellets.splice(i, 1);
    }

    const rainChance = weatherId === 'rain' ? (lowPower ? 0.9 : 1.6) : lowPower ? 0.12 : 0.2;
    if (Math.random() < dt * rainChance) {
      this.spawnRipple(
        left + Math.random() * (right - left),
        top + Math.random() * (bottom - top),
        weatherId === 'rain' ? 0.045 : 0.058,
        lowPower
      );
    }

    for (let i = 0; i < nActors; i++) {
      const a = actorList[i];
      const tr = a.traits;
      const safe = this.getActorSafeRect(a);
      if (a.scatterTimer > 0) a.scatterTimer = Math.max(0, a.scatterTimer - dt);

      // 撒饵聚拢状态（约 4 秒后自动散开）
      let targetPellet = null;
      let targetPelletIdx = -1;
      if (a.baitGatherTimer > 0) {
        a.baitGatherTimer -= dt;
        if (a.baitGatherTimer <= 0) {
          a.baitClusterId = null;
          a.scatterTimer = 1.6 + Math.random() * 0.9;
          this.pickNewTarget(a, { x: a.x, y: a.y });
        } else if (this.pellets.length > 0) {
          let bestDist = 0.6;
          for (let pi = 0; pi < this.pellets.length; pi++) {
            const pl = this.pellets[pi];
            if (a.baitClusterId && pl.clusterId !== a.baitClusterId) continue;
            const d = Math.hypot(pl.x - a.x, (pl.y - a.y) * 1.35);
            if (d < bestDist) {
              bestDist = d;
              targetPellet = pl;
              targetPelletIdx = pi;
            }
          }
          if (!targetPellet) {
            a.baitClusterId = null;
            a.baitGatherTimer = 0;
            a.scatterTimer = 1.4 + Math.random() * 0.7;
            this.pickNewTarget(a);
          }
        } else {
          a.baitClusterId = null;
          a.baitGatherTimer = 0;
          a.scatterTimer = 1.4 + Math.random() * 0.7;
          this.pickNewTarget(a);
        }
      }

      if (targetPellet) {
        a.restTimer = 0;
        const dx = targetPellet.x - a.x;
        const dy = targetPellet.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.032) {
          this.spawnRipple(targetPellet.x, targetPellet.y, 0.052, lowPower);
          this.pellets.splice(targetPelletIdx, 1);
          a.baitClusterId = null;
          a.baitGatherTimer = 0;
          a.scatterTimer = 1.8 + Math.random() * 0.9;
          this.pickNewTarget(a, { x: targetPellet.x, y: targetPellet.y });
        } else {
          const nx = dx / Math.max(0.001, dist);
          const ny = dy / Math.max(0.001, dist);
          const arcSign = i % 2 === 0 ? 1 : -1;
          const desiredVx = (nx - ny * 0.16 * arcSign) * tr.baseSpeed * 1.15;
          const desiredVy = (ny + nx * 0.16 * arcSign) * tr.baseSpeed * 0.85;
          a.vx += (desiredVx - a.vx) * Math.min(1, dt * tr.turnResponsiveness * 1.25);
          a.vy += (desiredVy - a.vy) * Math.min(1, dt * tr.turnResponsiveness * 1.25);
        }
      } else if (a.restTimer > 0) {
        a.restTimer = Math.max(0, a.restTimer - dt);
        a.vx *= Math.max(0, 1 - dt * 2.4);
        a.vy *= Math.max(0, 1 - dt * 2.4);
        a.tailPhase += dt * 2.5;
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

      // 分层自然避让（同层强避让防叠影，异层轻错位保证 20 尾流动舒展）
      const wA = a.displayWidthNorm || tr.widthNorm;
      for (let j = 0; j < nActors; j++) {
        if (i === j) continue;
        const b = actorList[j];
        const rx = a.x - b.x;
        const ry = (a.y - b.y) * 1.48;
        const dSq = rx * rx + ry * ry;
        const wB = b.displayWidthNorm || b.traits.widthNorm;
        const minSep = (wA + wB) * (nActors >= 12 ? 0.56 : 0.6);
        if (dSq > 0.000001 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const layerDiff = Math.abs((a.depthLayer ?? 1) - (b.depthLayer ?? 1));
          const layerFactor = layerDiff === 0 ? 1.0 : layerDiff === 1 ? 0.45 : 0.18;
          const push = ((minSep - d) / minSep) * 0.072 * layerFactor * dt;
          a.vx += (rx / d) * push;
          a.vy += (ry / d) * push * 0.72;
        }
      }

      // Lv.1 左上竹筒区域柔和避让
      for (const z of this.avoidZones) {
        const marginX = z.xMax + safe.halfW + 0.03;
        const marginY = z.yMax + safe.halfH + 0.025;
        if (a.x < marginX && a.y < marginY) {
          a.vx += 0.09 * dt;
          a.vy += 0.065 * dt;
        }
      }

      // 软边界回引（确保全轮廓留在安全水域内）
      if (a.x < safe.xMin + 0.025) a.vx += 0.09 * dt;
      else if (a.x > safe.xMax - 0.025) a.vx -= 0.09 * dt;
      if (a.y < safe.yMin + 0.02) a.vy += 0.07 * dt;
      else if (a.y > safe.yMax - 0.02) a.vy -= 0.07 * dt;

      const spd = Math.hypot(a.vx, a.vy);
      const maxSpd = tr.baseSpeed * 1.35;
      if (spd > maxSpd) {
        a.vx = (a.vx / spd) * maxSpd;
        a.vy = (a.vy / spd) * maxSpd;
      }

      a.x = clamp(a.x + a.vx * dt, safe.xMin, safe.xMax);
      a.y = clamp(a.y + a.vy * dt, safe.yMin, safe.yMax);

      // 硬兜底避让竹筒
      if (this.avoidZones.length > 0) {
        const inZone = this.isInAvoidZone(a.x, a.y, safe.halfW, safe.halfH);
        if (inZone) {
          const exitX = inZone.xMax + safe.halfW + 0.008;
          const exitY = inZone.yMax + safe.halfH + 0.008;
          if (exitX - a.x < exitY - a.y && exitX <= safe.xMax) {
            a.x = exitX;
            a.vx = Math.abs(a.vx);
          } else {
            a.y = clamp(exitY, safe.yMin, safe.yMax);
            a.vy = Math.abs(a.vy);
          }
        }
      }

      // 短弧换向（横向缩放不压扁）
      if (Math.abs(a.vx) > 0.006) {
        const nextDir = a.vx >= 0 ? 1 : -1;
        if (nextDir !== a.facingDir) {
          a.facingDir = nextDir;
          a.turnAnim = 0;
          a.vy += (a.y > (top + bottom) * 0.5 ? -1 : 1) * 0.007;
        }
      }
      if (a.turnAnim < 1) {
        a.turnAnim = Math.min(1, a.turnAnim + dt / 0.22);
      }

      const targetPitch = clamp((a.vy / Math.max(0.022, Math.abs(a.vx) + 0.015)) * a.facingDir * 0.22, -0.22, 0.22);
      a.pitch += (targetPitch - a.pitch) * Math.min(1, dt * 6);

      const tailRate = 3.2 + clamp(spd / Math.max(0.01, tr.baseSpeed), 0, 1.4) * 5.0;
      a.tailPhase += dt * tailRate;

      a.rippleCooldown -= dt;
      // 鱼多时降低单鱼自发涟漪频率，保证水面清雅与移动端性能
      const rippleBaseWait = nActors >= 12 ? 4.8 : 2.8;
      if (a.rippleCooldown <= 0 && spd > tr.baseSpeed * 0.45) {
        this.spawnRipple(a.x, a.y, 0.048, lowPower);
        a.rippleCooldown = rippleBaseWait + Math.random() * 4.0;
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 0.046;
      rp.alpha = Math.max(0, 0.4 * (1 - rp.r / rp.maxR));
      if (rp.r >= rp.maxR || rp.alpha <= 0.01) {
        this.ripples.splice(i, 1);
      }
    }
  }

  hitTest(nx, ny) {
    // 优先命中前景（y 更大）且最靠近点击中心的鱼
    const sorted = Array.from(this.actors.values()).sort((a, b) => b.y - a.y);
    let best = null;
    let bestScore = Infinity;
    for (const a of sorted) {
      const wNorm = a.displayWidthNorm || a.traits.widthNorm;
      const rx = Math.max(0.068, wNorm * 0.58);
      const ry = Math.max(0.044, wNorm * 0.34);
      const dx = (nx - a.x) / rx;
      const dy = (ny - a.y) / ry;
      const d2 = dx * dx + dy * dy;
      if (d2 <= 1.0 && d2 < bestScore) {
        bestScore = d2;
        best = a;
      }
    }
    return best;
  }

  getActorsSortedByDepth() {
    return Array.from(this.actors.values()).sort((a, b) => a.y - b.y);
  }
}
