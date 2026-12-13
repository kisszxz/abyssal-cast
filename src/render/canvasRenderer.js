import { STAGE_W, STAGE_H, WATER_SURFACE_Y, WATER_BOTTOM_Y, depthToY } from '../engine/fishing.js';
import { RARITY_META } from '../config/fish.js';
import { drawRealisticFish } from './fishArtist.js';

export class CanvasRenderer {
  constructor(canvas, stateManager, sim) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sm = stateManager;
    this.sim = sim;

    this.canvas.width = STAGE_W;
    this.canvas.height = STAGE_H;

    this.motes = Array.from({ length: 30 }, (_, i) => ({
      x: (i * 97) % STAGE_W,
      y: 64 + ((i * 53) % (WATER_SURFACE_Y - 90)),
      r: 1.2 + (i % 3) * 0.85,
      phase: i * 0.7,
    }));
  }

  render() {
    const ctx = this.ctx;
    const water = this.sm.getCurrentWater();
    const pal = water.palette;
    const t = this.sim.time;

    ctx.save();
    if (this.sim.shakeTime > 0) {
      const mag = this.sim.shakeMag * Math.min(1, this.sim.shakeTime * 5);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    this.drawSkyAndMountains(ctx, water, pal, t);
    this.drawWaterColumn(ctx, water, pal, t);
    this.drawBoatAndAngler(ctx, water, t);
    this.drawSwimmers(ctx, water, t);
    this.drawFogOverlayIfNeeded(ctx, water);
    this.drawLineAndHook(ctx, water, t);
    this.drawParticlesAndRipples(ctx);
    this.drawFightOverlay(ctx, t);
    this.drawResultBanner(ctx, t);

    ctx.restore();
  }

  drawSkyAndMountains(ctx, water, pal, t) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, WATER_SURFACE_Y);
    skyGrad.addColorStop(0, pal.skyTop);
    skyGrad.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, STAGE_W, WATER_SURFACE_Y + 6);

    // Special sky atmospheres per biome
    if (water.id === 'bingyuan') {
      // Polar aurora ribbons
      ctx.save();
      const aur = ctx.createLinearGradient(0, 40, STAGE_W, 200);
      aur.addColorStop(0, 'rgba(92, 238, 198, 0.05)');
      aur.addColorStop(0.5, 'rgba(116, 232, 224, 0.25)');
      aur.addColorStop(1, 'rgba(130, 178, 255, 0.08)');
      ctx.fillStyle = aur;
      ctx.beginPath();
      ctx.moveTo(0, 165);
      for (let x = 0; x <= STAGE_W; x += 36) {
        ctx.lineTo(x, 125 + Math.sin(x * 0.015 + t * 0.9) * 26);
      }
      ctx.lineTo(STAGE_W, 210);
      ctx.lineTo(0, 210);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (water.id === 'guixu') {
      // Starry mythic sea-eye sky
      ctx.save();
      for (let i = 0; i < 42; i++) {
        const sx = (i * 137) % STAGE_W;
        const sy = 24 + ((i * 71) % 210);
        const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.5 + i));
        ctx.fillStyle = `rgba(255, 240, 196, ${tw * 0.75})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1 + (i % 2) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Sun / Moon halo
    const sunX = STAGE_W * 0.74;
    const sunY = 172;
    const halo = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 125);
    halo.addColorStop(0, pal.sunGlow);
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 125, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle =
      water.id === 'rongyan'
        ? '#f59f71'
        : water.id === 'guixu'
          ? '#f7dca1'
          : water.id === 'luhua'
            ? '#f6d7b0'
            : '#fbf2db';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 32, 0, Math.PI * 2);
    ctx.fill();

    // Far misty ink mountains
    ctx.fillStyle = pal.mountainFar;
    ctx.beginPath();
    ctx.moveTo(0, WATER_SURFACE_Y);
    ctx.quadraticCurveTo(130, 210, 270, 275);
    ctx.quadraticCurveTo(420, 175, 560, 265);
    ctx.quadraticCurveTo(655, 220, STAGE_W, 255);
    ctx.lineTo(STAGE_W, WATER_SURFACE_Y);
    ctx.closePath();
    ctx.fill();

    // Near ink ridge
    ctx.fillStyle = pal.mountainNear;
    ctx.beginPath();
    ctx.moveTo(0, WATER_SURFACE_Y);
    ctx.quadraticCurveTo(95, 270, 210, 312);
    ctx.quadraticCurveTo(360, 260, 490, 320);
    ctx.quadraticCurveTo(620, 278, STAGE_W, 305);
    ctx.lineTo(STAGE_W, WATER_SURFACE_Y);
    ctx.closePath();
    ctx.fill();

    // Drifting mist clouds
    ctx.fillStyle = water.id === 'rongyan' ? 'rgba(255, 160, 110, 0.14)' : 'rgba(255, 250, 240, 0.2)';
    for (let i = 0; i < 3; i++) {
      const cx = ((t * (7 + i * 3) + i * 260) % (STAGE_W + 240)) - 120;
      const cy = 128 + i * 44;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 85 + i * 18, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating ambient motes / snow / embers / fireflies
    for (const m of this.motes) {
      const a = 0.22 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + m.phase));
      let col = `rgba(255, 248, 225, ${a * 0.5})`;
      if (water.id === 'luhua') col = `rgba(225, 255, 160, ${a})`;
      else if (water.id === 'rongyan') col = `rgba(255, 148, 86, ${a * 0.85})`;
      else if (water.id === 'bingyuan') col = `rgba(235, 250, 255, ${a * 0.8})`;
      else if (water.id === 'guixu') col = `rgba(247, 214, 116, ${a * 0.78})`;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(m.x + Math.sin(t + m.phase) * 8, m.y + Math.cos(t * 0.8 + m.phase) * 5, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawWaterColumn(ctx, water, pal, t) {
    const wGrad = ctx.createLinearGradient(0, WATER_SURFACE_Y, 0, STAGE_H);
    wGrad.addColorStop(0, pal.waterTop);
    wGrad.addColorStop(0.35, pal.waterMid);
    wGrad.addColorStop(0.75, pal.waterDeep);
    wGrad.addColorStop(1, pal.waterAbyss);
    ctx.fillStyle = wGrad;
    ctx.fillRect(0, WATER_SURFACE_Y, STAGE_W, STAGE_H - WATER_SURFACE_Y);

    // Subtle Tyndall light rays
    ctx.save();
    const rayAlpha = water.id === 'chenchuan' ? 0.06 : 0.13;
    for (let i = 0; i < 4; i++) {
      const rx = 120 + i * 165 + Math.sin(t * 0.5 + i) * 18;
      const rayGrad = ctx.createLinearGradient(rx, WATER_SURFACE_Y, rx - 60, WATER_SURFACE_Y + 390);
      rayGrad.addColorStop(0, `rgba(245, 248, 232, ${rayAlpha})`);
      rayGrad.addColorStop(1, 'rgba(245, 248, 232, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(rx - 28, WATER_SURFACE_Y);
      ctx.lineTo(rx + 28, WATER_SURFACE_Y);
      ctx.lineTo(rx - 30, WATER_SURFACE_Y + 390);
      ctx.lineTo(rx - 105, WATER_SURFACE_Y + 390);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Animated water surface wave ribbon
    ctx.strokeStyle = 'rgba(240, 248, 244, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= STAGE_W; x += 18) {
      const y = WATER_SURFACE_Y + Math.sin(x * 0.025 + t * 2.4) * 3.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Floating ice floes in Bingyuan
    if (water.id === 'bingyuan') {
      ctx.fillStyle = 'rgba(220, 242, 252, 0.72)';
      for (const ix of [490, 610]) {
        const iy = WATER_SURFACE_Y + Math.sin(t * 1.6 + ix) * 3;
        ctx.beginPath();
        ctx.moveTo(ix - 34, iy + 2);
        ctx.lineTo(ix - 20, iy - 10);
        ctx.lineTo(ix + 24, iy - 8);
        ctx.lineTo(ix + 38, iy + 4);
        ctx.closePath();
        ctx.fill();
      }
    }

    const mech = water.mechanics || {};
    const maxD = water.maxDepth;

    // Biome underwater specials
    if (mech.hasWeeds && mech.weedZone) {
      const wy1 = depthToY(mech.weedZone.minM, maxD);
      const wy2 = depthToY(mech.weedZone.maxM, maxD);
      ctx.save();
      ctx.fillStyle = 'rgba(26, 62, 48, 0.28)';
      ctx.fillRect(0, wy1, STAGE_W, wy2 - wy1);
      ctx.strokeStyle = 'rgba(104, 168, 126, 0.48)';
      ctx.lineWidth = 4;
      for (let wx = 40; wx < STAGE_W; wx += 62) {
        ctx.beginPath();
        ctx.moveTo(wx, wy2 + 12);
        const sway = Math.sin(t * 1.8 + wx * 0.05) * 18;
        ctx.quadraticCurveTo(wx + sway, (wy1 + wy2) / 2, wx - sway * 0.5, wy1 - 6);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(170, 224, 186, 0.7)';
      ctx.font = '500 17px "PingFang SC", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('🌿 缠草带（轻点抖竿可脱草）', STAGE_W - 24, wy1 + 24);
      ctx.restore();
    }

    if (mech.currentStrength) {
      // Flowing horizontal sea current ribbons
      ctx.save();
      ctx.strokeStyle = 'rgba(165, 228, 240, 0.16)';
      ctx.lineWidth = 2;
      const dir = Math.sin(t * 0.85) >= 0 ? 1 : -1;
      for (let i = 0; i < 4; i++) {
        const cy = WATER_SURFACE_Y + 170 + i * 125;
        const cx = ((t * 55 * dir + i * 210) % (STAGE_W + 200) + STAGE_W + 200) % (STAGE_W + 200) - 100;
        ctx.beginPath();
        ctx.moveTo(cx - 55, cy);
        ctx.quadraticCurveTo(cx, cy - 10, cx + 55, cy);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (mech.thermalUpdraft) {
      // Glowing volcanic thermal plumes rising from seabed
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const vx = 180 + i * 185;
        const vGrad = ctx.createLinearGradient(vx, WATER_BOTTOM_Y, vx, WATER_BOTTOM_Y - 340);
        vGrad.addColorStop(0, 'rgba(255, 112, 62, 0.28)');
        vGrad.addColorStop(1, 'rgba(255, 112, 62, 0)');
        ctx.fillStyle = vGrad;
        ctx.beginPath();
        ctx.moveTo(vx - 38, WATER_BOTTOM_Y + 10);
        ctx.quadraticCurveTo(vx + Math.sin(t * 2 + i) * 24, WATER_BOTTOM_Y - 170, vx - 14, WATER_BOTTOM_Y - 340);
        ctx.lineTo(vx + 22, WATER_BOTTOM_Y - 340);
        ctx.quadraticCurveTo(vx + 28 + Math.sin(t * 2 + i) * 24, WATER_BOTTOM_Y - 170, vx + 38, WATER_BOTTOM_Y + 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    if (mech.abyssalVortex) {
      // Rotating faint mythic star-ring in Taigu Guixu abyss
      ctx.save();
      ctx.translate(STAGE_W * 0.5, WATER_BOTTOM_Y - 125);
      ctx.rotate(t * 0.14);
      ctx.strokeStyle = 'rgba(242, 199, 102, 0.18)';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, 140, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Depth layer dashed markers & labels
    ctx.save();
    ctx.font = '600 20px "PingFang SC", "Songti SC", serif';
    for (let i = 0; i < water.layers.length; i++) {
      const layer = water.layers[i];
      const yTop = depthToY(layer.minM, maxD);
      if (i > 0) {
        ctx.strokeStyle = 'rgba(235, 242, 236, 0.16)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 10]);
        ctx.beginPath();
        ctx.moveTo(26, yTop);
        ctx.lineTo(STAGE_W - 26, yTop);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = 'rgba(235, 245, 240, 0.44)';
      ctx.textAlign = 'left';
      ctx.fillText(layer.name, 24, yTop + 30);
      ctx.font = '500 16px "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(235, 245, 240, 0.28)';
      ctx.fillText(`${layer.minM}-${layer.maxM}m`, 24, yTop + 52);
      ctx.font = '600 20px "PingFang SC", "Songti SC", serif';
    }
    ctx.restore();

    // Riverbed / Seabed silhouette
    ctx.fillStyle = 'rgba(6, 12, 18, 0.88)';
    ctx.beginPath();
    ctx.moveTo(0, STAGE_H);
    ctx.lineTo(0, WATER_BOTTOM_Y + 20);
    ctx.quadraticCurveTo(180, WATER_BOTTOM_Y - 12, 360, WATER_BOTTOM_Y + 14);
    ctx.quadraticCurveTo(560, WATER_BOTTOM_Y + 34, STAGE_W, WATER_BOTTOM_Y - 6);
    ctx.lineTo(STAGE_W, STAGE_H);
    ctx.closePath();
    ctx.fill();
  }

  drawBoatAndAngler(ctx, water, t) {
    const boatLevel = this.sm.state.boatLevel;
    const bobY = Math.sin(t * 2.1) * 4;
    const boatX = STAGE_W * 0.31;
    const boatY = WATER_SURFACE_Y + 2 + bobY;

    ctx.save();
    ctx.translate(boatX, boatY);
    ctx.rotate(Math.sin(t * 1.5) * 0.025);

    if (boatLevel === 0) {
      // 古渡竹筏
      ctx.fillStyle = '#5c4632';
      ctx.beginPath();
      ctx.roundRect(-84, -8, 168, 18, 8);
      ctx.fill();
      ctx.strokeStyle = '#8b6d4c';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (boatLevel === 1) {
      // 乌篷灵舟
      ctx.fillStyle = '#2d2420';
      ctx.beginPath();
      ctx.moveTo(-105, -10);
      ctx.quadraticCurveTo(0, 26, 108, -14);
      ctx.lineTo(90, 8);
      ctx.quadraticCurveTo(0, 28, -88, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#3b3330';
      ctx.beginPath();
      ctx.arc(-26, -10, 42, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#c89b54';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (boatLevel <= 4) {
      // 破浪楼船 / 镇雾宝船 / 破冰玄舰
      const hullCol = boatLevel === 4 ? '#2c3d4d' : boatLevel === 3 ? '#262b38' : '#3a221d';
      const trimCol = boatLevel === 4 ? '#9ee8ff' : '#e5bd67';
      ctx.fillStyle = hullCol;
      ctx.beginPath();
      ctx.moveTo(-118, -14);
      ctx.quadraticCurveTo(0, 30, 126, -18);
      ctx.lineTo(100, 12);
      ctx.quadraticCurveTo(0, 32, -98, 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = boatLevel === 4 ? '#3d556b' : '#573228';
      ctx.fillRect(-76, -48, 84, 38);
      ctx.strokeStyle = trimCol;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-76, -48, 84, 38);
    } else {
      // 赤阳火舟 / 沧溟星槎 (Mythic Vessel!)
      const isStar = boatLevel >= 6;
      ctx.fillStyle = isStar ? '#1e2047' : '#4a1b18';
      ctx.beginPath();
      ctx.moveTo(-124, -18);
      ctx.quadraticCurveTo(0, 34, 132, -22);
      ctx.lineTo(106, 12);
      ctx.quadraticCurveTo(0, 34, -102, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = isStar ? '#f5d276' : '#ff985c';
      ctx.lineWidth = 2.8;
      ctx.stroke();
      ctx.fillStyle = isStar ? '#2c3068' : '#6e2820';
      ctx.beginPath();
      ctx.roundRect(-84, -52, 92, 40, 8);
      ctx.fill();
      ctx.stroke();
    }

    // Hanging bow lantern (渔火)
    const lx = boatLevel === 0 ? 74 : 98;
    const ly = -26;
    ctx.strokeStyle = '#473628';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(lx - 12, -8);
    ctx.lineTo(lx, -36);
    ctx.lineTo(lx, ly);
    ctx.stroke();

    const lanternGlow = ctx.createRadialGradient(lx, ly + 8, 2, lx, ly + 8, 40);
    lanternGlow.addColorStop(0, boatLevel >= 6 ? 'rgba(248, 224, 140, 0.92)' : 'rgba(255, 198, 108, 0.85)');
    lanternGlow.addColorStop(1, 'rgba(255, 160, 70, 0)');
    ctx.fillStyle = lanternGlow;
    ctx.beginPath();
    ctx.arc(lx, ly + 8, 40, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = boatLevel >= 6 ? '#f5c75d' : '#e0623f';
    ctx.beginPath();
    ctx.ellipse(lx, ly + 7, 7, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Angler silhouette (蓑笠翁)
    ctx.fillStyle = '#1f2529';
    ctx.beginPath();
    ctx.moveTo(10, -8);
    ctx.lineTo(24, -44);
    ctx.lineTo(44, -44);
    ctx.lineTo(54, -8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c4a46b';
    ctx.beginPath();
    ctx.moveTo(8, -46);
    ctx.lineTo(35, -66);
    ctx.lineTo(62, -46);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#755c35';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Dynamic curved fishing rod
    const bend =
      this.sim.phase === 'FIGHT'
        ? 24 + (this.sim.fightTension / 100) * 58
        : this.sim.phase === 'BITE'
          ? 30
          : 6;

    const rodBaseX = 46;
    const rodBaseY = -30;
    const rodTipX = 165 - bend * 0.45;
    const rodTipY = -108 + bend * 1.15;

    ctx.strokeStyle = this.sm.state.rodLevel >= 5 ? '#f2c766' : this.sm.state.rodLevel >= 2 ? '#d9a452' : '#4a3520';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rodBaseX, rodBaseY);
    ctx.quadraticCurveTo(118, -94, rodTipX, rodTipY);
    ctx.stroke();

    this.rodTipWorldX = boatX + rodTipX;
    this.rodTipWorldY = boatY + rodTipY;
    void water;
    ctx.restore();
  }

  drawSwimmers(ctx, water, t) {
    const maxD = water.maxDepth;
    for (const sw of this.sim.swimmers) {
      const y = depthToY(sw.depth, maxD);
      const sp = sw.species;
      const isMythic = sp.rarity === 'mythic';
      const isBoss = sp.rarity === 'boss' || isMythic;
      const isRare = sp.rarity === 'rare';
      const isActiveFight = this.sim.phase === 'FIGHT' && sw === this.sim.activeSwimmer;
      const depthRatio = Math.max(0, Math.min(1, sw.depth / maxD));

      ctx.save();
      ctx.translate(sw.x, y);
      ctx.scale(sw.dir, 1);

      // Subtle atmospheric aura for rare / boss / mythic creatures
      if (isBoss || isRare) {
        const pulse = 0.65 + 0.35 * Math.sin(t * (isMythic ? 4.5 : 3.2));
        const auraR = sp.sizePx * (isMythic ? 1.55 : 1.3);
        const aura = ctx.createRadialGradient(0, 0, sp.sizePx * 0.15, 0, 0, auraR);
        aura.addColorStop(
          0,
          isMythic
            ? `rgba(247, 214, 116, ${0.42 * pulse})`
            : isBoss
              ? `rgba(242, 193, 90, ${0.32 * pulse})`
              : `rgba(110, 224, 210, ${0.2 * pulse})`
        );
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw naturalistic anatomical fish!
      drawRealisticFish(ctx, sp, {
        scale: 1,
        tailPhase: sw.tailPhase,
        time: t,
        detail: isActiveFight ? 'closeup' : 'underwater',
        intentTint: isActiveFight && this.sim.fishIntent !== 'CALM' ? this.sim.fishIntent : null,
        depthDim: isActiveFight ? 0 : depthRatio * 0.42,
      });

      ctx.restore();
    }
  }

  drawFogOverlayIfNeeded(ctx, water) {
    if (!water.mechanics?.fogAbyss) return;
    // Foggy shipwreck bay: gentle darkness veil with clear spotlight around hook!
    const hx = this.sim.phase === 'IDLE' ? STAGE_W * 0.56 : this.sim.hookX + this.sim.hookSway;
    const hy =
      this.sim.phase === 'IDLE'
        ? WATER_SURFACE_Y + 120
        : depthToY(this.sim.hookDepth, water.maxDepth);

    ctx.save();
    const fogGrad = ctx.createRadialGradient(hx, hy, 75, hx, hy, 310);
    fogGrad.addColorStop(0, 'rgba(5, 10, 18, 0)');
    fogGrad.addColorStop(0.75, 'rgba(5, 10, 18, 0.36)');
    fogGrad.addColorStop(1, 'rgba(4, 8, 14, 0.58)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, WATER_SURFACE_Y + 60, STAGE_W, WATER_BOTTOM_Y - WATER_SURFACE_Y);
    ctx.restore();
  }

  drawLineAndHook(ctx, water, t) {
    if (this.sim.phase === 'IDLE' || this.sim.phase === 'RESULT') return;

    const maxD = water.maxDepth;
    const hx = this.sim.hookX + this.sim.hookSway;
    const hy = depthToY(this.sim.hookDepth, maxD);
    const tipX = this.rodTipWorldX ?? STAGE_W * 0.52;
    const tipY = this.rodTipWorldY ?? WATER_SURFACE_Y - 95;

    let lineColor = 'rgba(235, 245, 240, 0.78)';
    let lineW = 2;
    if (this.sim.phase === 'FIGHT') {
      if (this.sim.fightTension > 76) {
        lineColor = '#ff5252';
        lineW = 3.2;
      } else if (this.sim.fightTension > 48) {
        lineColor = '#f5c242';
        lineW = 2.6;
      } else {
        lineColor = '#8ce6d4';
        lineW = 2.4;
      }
    }

    ctx.save();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    if (this.sim.phase === 'FIGHT') {
      ctx.lineTo(hx, hy);
    } else {
      ctx.quadraticCurveTo((tipX + hx) * 0.5 + 10, WATER_SURFACE_Y, hx, hy);
    }
    ctx.stroke();

    // Floating bobber at water surface
    const bobX = tipX + (hx - tipX) * ((WATER_SURFACE_Y - tipY) / Math.max(10, hy - tipY));
    const bobDip = this.sim.phase === 'BITE' ? 10 + Math.sin(t * 32) * 5 : Math.sin(t * 4) * 2;
    ctx.fillStyle = '#e0523c';
    ctx.beginPath();
    ctx.ellipse(bobX, WATER_SURFACE_Y + bobDip, 6, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#faf3e3';
    ctx.beginPath();
    ctx.arc(bobX, WATER_SURFACE_Y + bobDip - 4, 4, 0, Math.PI * 2);
    ctx.fill();

    // Bait glow underwater
    const bait = this.sm.getCurrentBait();
    const glow = ctx.createRadialGradient(hx, hy, 2, hx, hy, 28);
    glow.addColorStop(0, bait.color);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(hx, hy, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = bait.color;
    ctx.beginPath();
    ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Depth pill
    ctx.fillStyle = 'rgba(10, 22, 30, 0.75)';
    ctx.beginPath();
    ctx.roundRect(hx + 16, hy - 14, 78, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#e8f5ee';
    ctx.font = '600 15px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${this.sim.hookDepth.toFixed(1)}m`, hx + 55, hy + 4);

    if (this.sim.weedTangled) {
      ctx.fillStyle = 'rgba(232, 168, 66, 0.94)';
      ctx.beginPath();
      ctx.roundRect(hx - 68, hy - 48, 136, 28, 12);
      ctx.fill();
      ctx.fillStyle = '#1b1a14';
      ctx.font = '700 15px "PingFang SC", sans-serif';
      ctx.fillText('🌿 缠草！点按抖落', hx, hy - 29);
    }

    if (this.sim.phase === 'BITE') {
      const pulse = 1 + Math.sin(t * 24) * 0.1;
      ctx.save();
      ctx.translate(hx, hy - 58);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#d9483b';
      ctx.beginPath();
      ctx.roundRect(-78, -24, 156, 46, 23);
      ctx.fill();
      ctx.strokeStyle = '#ffe39e';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#fff9eb';
      ctx.font = '700 22px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('咬钩！快提竿！', 0, 7);
      ctx.restore();
    }

    ctx.restore();
  }

  drawParticlesAndRipples(ctx) {
    ctx.save();
    for (const rp of this.sim.ripples) {
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = Math.max(0, rp.alpha);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of this.sim.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawFightOverlay(ctx, t) {
    if (this.sim.phase !== 'FIGHT' || !this.sim.fightFish) return;

    const intent = this.sim.fishIntent;
    const cx = STAGE_W / 2;
    const panelY = 175;

    ctx.save();
    ctx.fillStyle = 'rgba(13, 24, 32, 0.86)';
    ctx.beginPath();
    ctx.roundRect(56, panelY, STAGE_W - 112, 148, 20);
    ctx.fill();
    ctx.strokeStyle =
      intent === 'SURGE' ? '#ff5c5c' : intent === 'TELEGRAPH' ? '#f5c242' : 'rgba(170, 214, 198, 0.45)';
    ctx.lineWidth = intent === 'SURGE' ? 3.5 : 2;
    ctx.stroke();

    let label = '平静游弋 · 按住猛收！';
    let pillBg = '#2c7d6c';
    if (intent === 'TELEGRAPH') {
      label = '⚡ 鱼身蓄力 · 准备松手！';
      pillBg = '#c78a22';
    } else if (intent === 'SURGE') {
      label = '🔥 红光狂飙 · 松手泄力！';
      pillBg = '#c93838';
    }

    const shakeX = intent === 'TELEGRAPH' ? Math.sin(t * 50) * 4 : 0;
    ctx.fillStyle = pillBg;
    ctx.beginPath();
    ctx.roundRect(cx - 170 + shakeX, panelY + 14, 340, 38, 19);
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.font = '700 20px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx + shakeX, panelY + 40);

    const barX = 92;
    const barW = STAGE_W - 184;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c8ded6';
    ctx.font = '600 16px "PingFang SC", sans-serif';
    ctx.fillText('拉近进度', barX, panelY + 78);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(this.sim.fightProgress)}%`, barX + barW, panelY + 78);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(barX, panelY + 86, barW, 14, 7);
    ctx.fill();
    ctx.fillStyle = '#58c9b9';
    ctx.beginPath();
    ctx.roundRect(barX, panelY + 86, Math.max(8, (barW * this.sim.fightProgress) / 100), 14, 7);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = this.sim.fightTension > 75 ? '#ff7b7b' : '#ebd7ad';
    ctx.fillText('鱼线张力（满则断线）', barX, panelY + 121);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(this.sim.fightTension)}%`, barX + barW, panelY + 121);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(barX, panelY + 128, barW, 14, 7);
    ctx.fill();
    const tColor = this.sim.fightTension > 76 ? '#ff4d4f' : this.sim.fightTension > 48 ? '#f2bd4e' : '#7dd6a6';
    ctx.fillStyle = tColor;
    ctx.beginPath();
    ctx.roundRect(barX, panelY + 128, Math.max(6, (barW * this.sim.fightTension) / 100), 14, 7);
    ctx.fill();

    ctx.restore();
  }

  drawResultBanner(ctx, t) {
    if (this.sim.phase !== 'RESULT' || !this.sim.lastResult) return;
    const res = this.sim.lastResult;
    const cx = STAGE_W / 2;
    const y = 340;

    ctx.save();
    if (res.type === 'CAUGHT') {
      const meta = RARITY_META[res.species.rarity] || RARITY_META.common;
      ctx.fillStyle = 'rgba(15, 24, 31, 0.94)';
      ctx.beginPath();
      ctx.roundRect(62, y, STAGE_W - 124, 310, 26);
      ctx.fill();
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Naturalistic Closeup Fish Trophy Showcase!
      const glow = ctx.createRadialGradient(cx, y + 112, 12, cx, y + 112, 115);
      glow.addColorStop(0, 'rgba(231, 190, 99, 0.24)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, y + 112, 115, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx + 8, y + 112);
      const fitScale = Math.min(2.2, 112 / Math.max(28, res.species.sizePx));
      drawRealisticFish(ctx, res.species, {
        scale: fitScale,
        tailPhase: t * 5.2,
        time: t,
        detail: 'closeup',
      });
      ctx.restore();

      ctx.fillStyle = meta.color;
      ctx.font = '700 19px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      const tag = `${meta.label}${res.isNewSpecies ? ' · 点亮新图鉴！' : res.isNewRecord ? ' · 刷新斤两纪录！' : ''}`;
      ctx.fillText(tag, cx, y + 36);

      ctx.fillStyle = '#fff9ec';
      ctx.font = '700 34px "PingFang SC", "Songti SC", serif';
      ctx.fillText(res.species.name, cx, y + 206);

      const stars = '★'.repeat(res.catchItem.stars) + '☆'.repeat(3 - res.catchItem.stars);
      ctx.fillStyle = '#f2c15a';
      ctx.font = '600 22px "PingFang SC", sans-serif';
      ctx.fillText(`${res.catchItem.weight} 斤  ${stars}  估价 ${res.catchItem.price} 文`, cx, y + 244);

      ctx.fillStyle = res.storedInBackpack ? '#9cd4c4' : '#f2bd6b';
      ctx.font = '500 17px "PingFang SC", sans-serif';
      ctx.fillText(
        res.storedInBackpack ? '已收入随身背包（自动已存档 · 点按继续抛竿）' : `背包已满，就地放生换得 ${res.autoSoldGold} 文`,
        cx,
        y + 282
      );
    } else if (res.type === 'SNAPPED') {
      ctx.fillStyle = 'rgba(18, 28, 34, 0.92)';
      ctx.beginPath();
      ctx.roundRect(74, y + 60, STAGE_W - 148, 200, 24);
      ctx.fill();
      ctx.strokeStyle = '#e05a4f';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#ff7b73';
      ctx.font = '700 30px "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText('张力过载 · 鱼线绷断！', cx, y + 136);
      ctx.fillStyle = '#d7e2de';
      ctx.font = '500 19px "PingFang SC", sans-serif';
      ctx.fillText(`${res.species.name}挣脱潜回深水（红光时记得松手泄力）`, cx, y + 184);
      ctx.fillStyle = '#f2bd6b';
      ctx.fillText(`当前鱼线耐久：${res.remainingDura}`, cx, y + 222);
    } else {
      ctx.fillStyle = 'rgba(18, 28, 34, 0.92)';
      ctx.beginPath();
      ctx.roundRect(74, y + 60, STAGE_W - 148, 200, 24);
      ctx.fill();
      ctx.strokeStyle = '#8aa8a2';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#e8f1ee';
      ctx.font = '700 28px "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText('鱼儿脱钩游远了', cx, y + 148);
      ctx.fillStyle = '#a7c2bc';
      ctx.font = '500 18px "PingFang SC", sans-serif';
      ctx.fillText('鱼平静时可按住持续拉近，再来一竿！', cx, y + 194);
    }
    ctx.restore();
  }
}
