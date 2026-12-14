import {
  STAGE_W,
  STAGE_H,
  WORLD_W,
  WATER_SURFACE_Y,
  WATER_BOTTOM_Y,
  depthToY,
} from '../engine/fishing.js';
import { RARITY_META } from '../config/fish.js';
import { drawRealisticFish } from './fishArtist.js';
import { preloadAllAssets, getBoatAsset, getWaterAsset, getFishAsset } from './assetLoader.js';

export class CanvasRenderer {
  constructor(canvas, stateManager, sim) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sm = stateManager;
    this.sim = sim;

    preloadAllAssets();

    this.canvas.width = STAGE_W;
    this.canvas.height = STAGE_H;

    this.motes = Array.from({ length: 42 }, (_, i) => ({
      x: (i * 113) % WORLD_W,
      y: 62 + ((i * 53) % (WATER_SURFACE_Y - 88)),
      r: 1.2 + (i % 3) * 0.85,
      phase: i * 0.7,
    }));
  }

  render() {
    const ctx = this.ctx;
    const water = this.sm.getCurrentWater();
    const pal = water.palette;
    const t = this.sim.time;
    const camX = this.sim.cameraX;

    ctx.save();
    if (this.sim.shakeTime > 0) {
      const mag = this.sim.shakeMag * Math.min(1, this.sim.shakeTime * 5);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    this.drawSkyAndMountains(ctx, water, pal, t, camX);
    this.drawWaterBackdrop(ctx, water, pal, t, camX);

    // ---- WORLD SPACE LAYER (translated by -camX) ----
    ctx.save();
    ctx.translate(-camX, 0);
    this.drawWorldLandmarksAndHazards(ctx, water, t);
    this.drawHotspot(ctx, water, t);
    this.drawTreasures(ctx, water, t);
    this.drawBoatAndAngler(ctx, t);
    this.drawSwimmers(ctx, water, t);
    this.drawLineAndHook(ctx, water, t);
    this.drawParticlesRipplesAndPopups(ctx);
    ctx.restore();

    // ---- SCREEN SPACE FIXED OVERLAYS ----
    this.drawFogOverlayIfNeeded(ctx, water, camX);
    this.drawWeatherEffects(ctx, t);
    this.drawDangerVignette(ctx, t);
    this.drawDepthLabels(ctx, water);
    this.drawPanoramaBar(ctx, water);
    this.drawJoystickOverlay(ctx);
    this.drawPhaseHint(ctx, t);
    this.drawFightOverlay(ctx, t);
    this.drawResultBanner(ctx, t);

    ctx.restore();
  }

  drawSkyAndMountains(ctx, water, pal, t, camX) {
    const waterAsset = getWaterAsset(water.id);
    if (waterAsset) {
      const { img } = waterAsset;
      // Render panoramic watercolor landscape scroll with smooth 0.36x parallax across the 2.22x world!
      const drawH = WATER_SURFACE_Y + 12;
      const drawW = Math.max(STAGE_W + 340, drawH * (img.naturalWidth / Math.max(1, img.naturalHeight)));
      const maxScroll = Math.max(0, drawW - STAGE_W);
      const camRatio = camX / Math.max(1, WORLD_W - STAGE_W);
      const sx = -camRatio * maxScroll;

      ctx.save();
      ctx.drawImage(img, sx, 0, drawW, drawH);

      // Gentle shoreline blend matching each biome's own water surface tone (bright mist for day, deep blend for night/lava/abyss!)
      ctx.save();
      const mist = ctx.createLinearGradient(0, WATER_SURFACE_Y - 34, 0, WATER_SURFACE_Y + 8);
      mist.addColorStop(0, 'rgba(0, 0, 0, 0)');
      mist.addColorStop(1, pal.waterTop);
      ctx.globalAlpha = 0.52;
      ctx.fillStyle = mist;
      ctx.fillRect(0, WATER_SURFACE_Y - 34, STAGE_W, 42);
      ctx.restore();

      // Keep subtle floating ambient motes (fireflies / snow / embers / stardust) over the scroll!
      for (const m of this.motes) {
        const mx = m.x - camX * 0.7;
        if (mx < -20 || mx > STAGE_W + 20) continue;
        const a = 0.2 + 0.42 * (0.5 + 0.5 * Math.sin(t * 2 + m.phase));
        let col = `rgba(255, 248, 225, ${a * 0.7})`;
        if (water.id === 'luhua') col = `rgba(232, 255, 166, ${a})`;
        else if (water.id === 'rongyan') col = `rgba(255, 152, 86, ${a * 0.9})`;
        else if (water.id === 'bingyuan') col = `rgba(235, 250, 255, ${a * 0.85})`;
        else if (water.id === 'guixu') col = `rgba(247, 214, 116, ${a * 0.85})`;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(mx + Math.sin(t + m.phase) * 8, m.y + Math.cos(t * 0.8 + m.phase) * 5, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    const skyGrad = ctx.createLinearGradient(0, 0, 0, WATER_SURFACE_Y);
    skyGrad.addColorStop(0, pal.skyTop);
    skyGrad.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, STAGE_W, WATER_SURFACE_Y + 6);

    if (water.id === 'bingyuan') {
      ctx.save();
      const aur = ctx.createLinearGradient(0, 40, STAGE_W, 200);
      aur.addColorStop(0, 'rgba(92, 238, 198, 0.05)');
      aur.addColorStop(0.5, 'rgba(116, 232, 224, 0.25)');
      aur.addColorStop(1, 'rgba(130, 178, 255, 0.08)');
      ctx.fillStyle = aur;
      ctx.beginPath();
      ctx.moveTo(0, 165);
      for (let x = 0; x <= STAGE_W; x += 36) {
        ctx.lineTo(x, 125 + Math.sin((x + camX * 0.2) * 0.015 + t * 0.9) * 26);
      }
      ctx.lineTo(STAGE_W, 210);
      ctx.lineTo(0, 210);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (water.id === 'guixu') {
      ctx.save();
      for (let i = 0; i < 46; i++) {
        const sx = ((i * 137 - camX * 0.1) % STAGE_W + STAGE_W) % STAGE_W;
        const sy = 24 + ((i * 71) % 210);
        const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.5 + i));
        ctx.fillStyle = `rgba(255, 240, 196, ${tw * 0.75})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1 + (i % 2) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Sun / Moon with subtle parallax
    const sunX = STAGE_W * 0.78 - camX * 0.08;
    const sunY = 166;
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

    // Far panoramic ink mountains (0.28x parallax across 2.2x scroll)
    ctx.save();
    ctx.translate(-camX * 0.28, 0);
    ctx.fillStyle = pal.mountainFar;
    ctx.beginPath();
    ctx.moveTo(-40, WATER_SURFACE_Y);
    ctx.quadraticCurveTo(140, 200, 290, 272);
    ctx.quadraticCurveTo(450, 168, 620, 260);
    ctx.quadraticCurveTo(790, 185, 960, 268);
    ctx.quadraticCurveTo(1140, 175, 1320, 262);
    ctx.lineTo(1320, WATER_SURFACE_Y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Near ink ridge (0.52x parallax)
    ctx.save();
    ctx.translate(-camX * 0.52, 0);
    ctx.fillStyle = pal.mountainNear;
    ctx.beginPath();
    ctx.moveTo(-40, WATER_SURFACE_Y);
    ctx.quadraticCurveTo(110, 262, 240, 308);
    ctx.quadraticCurveTo(410, 250, 560, 314);
    ctx.quadraticCurveTo(720, 256, 890, 306);
    ctx.quadraticCurveTo(1060, 248, 1240, 304);
    ctx.quadraticCurveTo(1380, 272, 1520, 308);
    ctx.lineTo(1520, WATER_SURFACE_Y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Drifting clouds
    ctx.fillStyle = water.id === 'rongyan' ? 'rgba(255, 160, 110, 0.14)' : 'rgba(255, 250, 240, 0.2)';
    for (let i = 0; i < 4; i++) {
      const cx = (((t * (7 + i * 2.5) + i * 230 - camX * 0.18) % (STAGE_W + 240)) + STAGE_W + 240) % (STAGE_W + 240) - 120;
      const cy = 122 + (i % 3) * 42;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 82 + i * 14, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating ambient motes
    for (const m of this.motes) {
      const sx = m.x - camX * 0.7;
      if (sx < -20 || sx > STAGE_W + 20) continue;
      const a = 0.22 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + m.phase));
      let col = `rgba(255, 248, 225, ${a * 0.5})`;
      if (water.id === 'luhua') col = `rgba(225, 255, 160, ${a})`;
      else if (water.id === 'rongyan') col = `rgba(255, 148, 86, ${a * 0.85})`;
      else if (water.id === 'bingyuan') col = `rgba(235, 250, 255, ${a * 0.8})`;
      else if (water.id === 'guixu') col = `rgba(247, 214, 116, ${a * 0.78})`;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(sx + Math.sin(t + m.phase) * 8, m.y + Math.cos(t * 0.8 + m.phase) * 5, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawWaterBackdrop(ctx, water, pal, t, camX) {
    const wGrad = ctx.createLinearGradient(0, WATER_SURFACE_Y, 0, STAGE_H);
    wGrad.addColorStop(0, pal.waterTop);
    wGrad.addColorStop(0.35, pal.waterMid);
    wGrad.addColorStop(0.75, pal.waterDeep);
    wGrad.addColorStop(1, pal.waterAbyss);
    ctx.fillStyle = wGrad;
    ctx.fillRect(0, WATER_SURFACE_Y, STAGE_W, STAGE_H - WATER_SURFACE_Y);

    // Tyndall light rays scrolling subtly
    ctx.save();
    const rayAlpha = water.id === 'chenchuan' ? 0.06 : 0.12;
    for (let i = 0; i < 6; i++) {
      const rx = ((i * 220 - camX * 0.6) % (STAGE_W + 260) + STAGE_W + 260) % (STAGE_W + 260) - 80 + Math.sin(t * 0.5 + i) * 14;
      const rayGrad = ctx.createLinearGradient(rx, WATER_SURFACE_Y, rx - 60, WATER_SURFACE_Y + 380);
      rayGrad.addColorStop(0, `rgba(245, 248, 232, ${rayAlpha})`);
      rayGrad.addColorStop(1, 'rgba(245, 248, 232, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(rx - 26, WATER_SURFACE_Y);
      ctx.lineTo(rx + 26, WATER_SURFACE_Y);
      ctx.lineTo(rx - 30, WATER_SURFACE_Y + 380);
      ctx.lineTo(rx - 100, WATER_SURFACE_Y + 380);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Animated water surface ribbon
    ctx.strokeStyle = 'rgba(240, 248, 244, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= STAGE_W; x += 18) {
      const y = WATER_SURFACE_Y + Math.sin((x + camX) * 0.025 + t * 2.4) * 3.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  drawWorldLandmarksAndHazards(ctx, water, t) {
    const mech = water.mechanics || {};
    const maxD = water.maxDepth;

    // Localized weed belt with natural open channels (Show, don't tell — zero text labels!)
    if (mech.hasWeeds && mech.weedZone) {
      const wy1 = depthToY(mech.weedZone.minM, maxD);
      const wy2 = depthToY(mech.weedZone.maxM, maxD);
      ctx.save();
      for (let wx = 32; wx < WORLD_W - 20; wx += 44) {
        const inGap = this.sim.weedGaps.some((gx) => Math.abs(wx - gx) < 88);
        if (inGap) continue;
        ctx.fillStyle = 'rgba(20, 52, 38, 0.3)';
        ctx.fillRect(wx - 22, wy1, 44, wy2 - wy1);
        ctx.strokeStyle = 'rgba(98, 172, 122, 0.62)';
        ctx.lineWidth = 4.4;
        ctx.beginPath();
        ctx.moveTo(wx, wy2 + 12);
        const sway = Math.sin(t * 1.8 + wx * 0.04) * 16;
        ctx.quadraticCurveTo(wx + sway, (wy1 + wy2) / 2, wx - sway * 0.5, wy1 - 8);
        ctx.stroke();
        // Secondary thinner frond for richer organic contrast against open gaps
        ctx.strokeStyle = 'rgba(130, 200, 148, 0.38)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(wx + 10, wy2 + 10);
        ctx.quadraticCurveTo(wx + 10 - sway * 0.7, (wy1 + wy2) / 2 + 8, wx + 14 + sway * 0.4, wy1 + 4);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Sea current ribbons across 1600px width
    if (mech.currentStrength) {
      ctx.save();
      ctx.strokeStyle = 'rgba(165, 228, 240, 0.16)';
      ctx.lineWidth = 2;
      const dir = Math.sin(t * 0.85) >= 0 ? 1 : -1;
      for (let i = 0; i < 8; i++) {
        const cy = WATER_SURFACE_Y + 150 + (i % 4) * 115;
        const cx = (((t * 58 * dir + i * 210) % WORLD_W) + WORLD_W) % WORLD_W;
        ctx.beginPath();
        ctx.moveTo(cx - 58, cy);
        ctx.quadraticCurveTo(cx, cy - 10, cx + 58, cy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Floating ice floes in Bingyuan
    if (water.id === 'bingyuan') {
      ctx.fillStyle = 'rgba(220, 242, 252, 0.72)';
      for (const ix of [260, 660, 1080, 1410]) {
        const iy = WATER_SURFACE_Y + Math.sin(t * 1.6 + ix) * 3;
        ctx.beginPath();
        ctx.moveTo(ix - 38, iy + 2);
        ctx.lineTo(ix - 22, iy - 11);
        ctx.lineTo(ix + 26, iy - 9);
        ctx.lineTo(ix + 42, iy + 4);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Localized volcanic thermal columns in Rongyan
    if (mech.thermalUpdraft) {
      ctx.save();
      for (let i = 0; i < this.sim.thermalVents.length; i++) {
        const vx = this.sim.thermalVents[i];
        const vGrad = ctx.createLinearGradient(vx, WATER_BOTTOM_Y, vx, WATER_BOTTOM_Y - 350);
        vGrad.addColorStop(0, 'rgba(255, 112, 62, 0.34)');
        vGrad.addColorStop(1, 'rgba(255, 112, 62, 0)');
        ctx.fillStyle = vGrad;
        ctx.beginPath();
        ctx.moveTo(vx - 52, WATER_BOTTOM_Y + 10);
        ctx.quadraticCurveTo(vx + Math.sin(t * 2 + i) * 22, WATER_BOTTOM_Y - 175, vx - 20, WATER_BOTTOM_Y - 350);
        ctx.lineTo(vx + 24, WATER_BOTTOM_Y - 350);
        ctx.quadraticCurveTo(vx + 30 + Math.sin(t * 2 + i) * 22, WATER_BOTTOM_Y - 175, vx + 52, WATER_BOTTOM_Y + 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Mythic star-ring in Taigu Guixu
    if (mech.abyssalVortex) {
      ctx.save();
      ctx.translate(WORLD_W * 0.5, WATER_BOTTOM_Y - 125);
      ctx.rotate(t * 0.14);
      ctx.strokeStyle = 'rgba(242, 199, 102, 0.2)';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, 148, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 96, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Panoramic underwater seabed silhouette + scenic stone/reef landmarks across 1600px
    ctx.fillStyle = 'rgba(6, 12, 18, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, STAGE_H);
    ctx.lineTo(0, WATER_BOTTOM_Y + 14);
    ctx.quadraticCurveTo(220, WATER_BOTTOM_Y - 26, 440, WATER_BOTTOM_Y + 12);
    ctx.quadraticCurveTo(680, WATER_BOTTOM_Y + 32, 920, WATER_BOTTOM_Y - 18);
    ctx.quadraticCurveTo(1180, WATER_BOTTOM_Y + 26, 1400, WATER_BOTTOM_Y - 22);
    ctx.lineTo(WORLD_W, WATER_BOTTOM_Y + 10);
    ctx.lineTo(WORLD_W, STAGE_H);
    ctx.closePath();
    ctx.fill();

    // Subtle sunken ancient stone pillars / swaying seabed kelp for sense of horizontal motion!
    ctx.save();
    ctx.strokeStyle = 'rgba(84, 134, 124, 0.24)';
    ctx.lineWidth = 4;
    for (const kx of [190, 420, 740, 1030, 1360]) {
      ctx.beginPath();
      ctx.moveTo(kx, WATER_BOTTOM_Y + 10);
      ctx.quadraticCurveTo(kx + Math.sin(t * 1.4 + kx) * 14, WATER_BOTTOM_Y - 45, kx - 6, WATER_BOTTOM_Y - 82);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawHotspot(ctx, water, t) {
    const hs = this.sim.hotspot;
    const pulse = 0.65 + 0.35 * Math.sin(t * 3.4);

    ctx.save();
    // Vertical ethereal jade-gold spirit column
    const colGrad = ctx.createLinearGradient(hs.x, WATER_SURFACE_Y, hs.x, WATER_BOTTOM_Y);
    colGrad.addColorStop(0, `rgba(245, 210, 118, ${0.2 * pulse})`);
    colGrad.addColorStop(0.5, `rgba(116, 224, 200, ${0.1 * pulse})`);
    colGrad.addColorStop(1, 'rgba(116, 224, 200, 0)');
    ctx.fillStyle = colGrad;
    ctx.fillRect(hs.x - hs.radius * 0.72, WATER_SURFACE_Y, hs.radius * 1.44, WATER_BOTTOM_Y - WATER_SURFACE_Y);

    // Shimmering water surface rings
    ctx.strokeStyle = `rgba(255, 224, 130, ${0.75 * pulse})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(hs.x, WATER_SURFACE_Y + 2, 54 + Math.sin(t * 3) * 8, 10, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(148, 240, 218, ${0.5 * pulse})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(hs.x, WATER_SURFACE_Y + 2, 86, 15, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Rising spirit motes inside hotspot
    ctx.fillStyle = 'rgba(255, 232, 158, 0.75)';
    for (let i = 0; i < 6; i++) {
      const py = WATER_BOTTOM_Y - (((t * 48 + i * 95) % (WATER_BOTTOM_Y - WATER_SURFACE_Y)));
      const px = hs.x + Math.sin(t * 2 + i * 1.7) * 44;
      ctx.beginPath();
      ctx.arc(px, py, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating hotspot tag
    ctx.fillStyle = 'rgba(18, 28, 34, 0.8)';
    ctx.beginPath();
    ctx.roundRect(hs.x - 56, WATER_SURFACE_Y - 34, 112, 24, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 210, 118, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#ffe6a3';
    ctx.font = '700 14px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✨ 灵泉鱼窝', hs.x, WATER_SURFACE_Y - 17);
    ctx.restore();
    void water;
  }

  drawTreasures(ctx, water, t) {
    const maxD = water.maxDepth;
    for (const tr of this.sim.treasures) {
      const y = depthToY(tr.depth, maxD) + Math.sin(tr.bobPhase) * 6;
      const pulse = 0.7 + 0.3 * Math.sin(t * 4 + tr.bobPhase);

      ctx.save();
      ctx.translate(tr.x, y);
      const glowCol =
        tr.kind === 'coin'
          ? `rgba(255, 214, 102, ${0.42 * pulse})`
          : tr.kind === 'silk'
            ? `rgba(126, 236, 214, ${0.42 * pulse})`
            : `rgba(245, 162, 98, ${0.46 * pulse})`;
      const g = ctx.createRadialGradient(0, 0, 3, 0, 0, 26);
      g.addColorStop(0, glowCol);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();

      // Drawn icon container
      ctx.fillStyle = 'rgba(16, 28, 36, 0.78)';
      ctx.strokeStyle = tr.kind === 'silk' ? '#7ce8d4' : '#f2c766';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tr.kind === 'coin' ? '🪙' : tr.kind === 'silk' ? '🧵' : '🎁', 0, 1);
      ctx.restore();
    }
  }

  drawBoatAndAngler(ctx, t) {
    const boat = this.sm.getDisplayBoat();
    const boatLevel = boat.level;
    const displayRod = this.sm.getDisplayRod();
    const bobY = Math.sin(t * 2.1) * 4;
    const boatX = this.sim.boatX;
    const boatY = WATER_SURFACE_Y + 2 + bobY;
    const dir = this.sim.boatDir;
    const tilt = Math.sin(t * 1.5) * 0.022 + (this.sim.boatVx / 320) * 0.032;

    ctx.save();
    ctx.translate(boatX, boatY);
    ctx.rotate(tilt);
    ctx.scale(dir, 1);

    let rodBaseX = 46;
    let rodBaseY = -30;

    const boatAsset = getBoatAsset(boat.id);
    if (boatAsset) {
      const { img, meta } = boatAsset;
      const drawW = meta.drawW || 280;
      const drawH = drawW * (img.naturalHeight / Math.max(1, img.naturalWidth));
      const x0 = -drawW * 0.48;
      const y0 = -drawH * (meta.waterlineV ?? 0.84);

      // Soft breathing warm lantern halo behind/around the bow lantern
      if (meta.lantern) {
        const lx = x0 + meta.lantern.center.u * drawW;
        const ly = y0 + meta.lantern.center.v * drawH;
        const pulse = 0.82 + 0.18 * Math.sin(t * 3.8);
        const halo = ctx.createRadialGradient(lx, ly, 3, lx, ly, 46 * pulse);
        halo.addColorStop(0, meta.lantern.glowColor || 'rgba(255, 196, 108, 0.72)');
        halo.addColorStop(1, 'rgba(255, 160, 70, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(lx, ly, 46 * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Draw curved dark-bamboo lantern bracket seamlessly connecting floating lantern to raft bow!
        if (meta.lantern.drawPole && meta.lantern.poleBase && meta.lantern.hook) {
          const px0 = x0 + meta.lantern.poleBase.u * drawW;
          const py0 = y0 + meta.lantern.poleBase.v * drawH;
          const hx = x0 + meta.lantern.hook.u * drawW;
          const hy = y0 + meta.lantern.hook.v * drawH;
          ctx.strokeStyle = '#534330';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px0, py0);
          ctx.quadraticCurveTo(px0 - 6, hy - 14, hx, hy - 5);
          ctx.lineTo(hx, hy + 2);
          ctx.stroke();
          // Tiny bamboo joint highlight
          ctx.strokeStyle = 'rgba(204, 186, 146, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px0 - 2, (py0 + hy) * 0.5);
          ctx.lineTo(px0 + 2, (py0 + hy) * 0.5);
          ctx.stroke();
        }
      }

      // Draw crisp watercolor boat + angler sprite!
      ctx.drawImage(img, x0, y0, drawW, drawH);

      // Subtle translucent water kiss across the bottom waterline so raft blends organically into the water
      const kissGrad = ctx.createLinearGradient(0, -2, 0, 14);
      kissGrad.addColorStop(0, 'rgba(235, 248, 244, 0.34)');
      kissGrad.addColorStop(1, 'rgba(40, 88, 92, 0.25)');
      ctx.fillStyle = kissGrad;
      ctx.beginPath();
      ctx.ellipse(6, 4, drawW * 0.44, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      rodBaseX = x0 + (meta.rodMount?.u ?? 0.46) * drawW;
      rodBaseY = y0 + (meta.rodMount?.v ?? 0.54) * drawH;
    } else {
      if (boatLevel === 0) {
        ctx.fillStyle = '#5c4632';
        ctx.beginPath();
        ctx.roundRect(-84, -8, 168, 18, 8);
        ctx.fill();
        ctx.strokeStyle = '#8b6d4c';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (boatLevel === 1) {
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

      // Hanging lantern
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

      // Straw-hat angler (蓑笠翁)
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
    }

    // Dynamic curved fishing rod (always real-time flexible!)
    const bend =
      this.sim.phase === 'FIGHT'
        ? 24 + (this.sim.fightTension / 100) * 58
        : this.sim.phase === 'BITE'
          ? 30
          : 6;

    const rodTipLocalX = Math.max(148, rodBaseX + 104) - bend * 0.4;
    const rodTipLocalY = Math.min(-104, rodBaseY - 76) + bend * 1.15;

    ctx.strokeStyle = displayRod.level >= 5 ? '#f2c766' : displayRod.level >= 2 ? '#d9a452' : '#4a3520';
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rodBaseX, rodBaseY);
    ctx.quadraticCurveTo((rodBaseX + rodTipLocalX) * 0.56, rodTipLocalY - 8, rodTipLocalX, rodTipLocalY);
    ctx.stroke();

    this.rodTipWorldX = boatX + dir * rodTipLocalX;
    this.rodTipWorldY = boatY + rodTipLocalY;
    ctx.restore();

    // Subtle vertical drop-point aim line when IDLE (turns bright gold when aimed inside 灵泉鱼窝!)
    if (this.sim.phase === 'IDLE') {
      const dropX = this.sim.getCastDropX();
      const inSpot = this.sim.isDropInHotspot(dropX);
      ctx.save();
      ctx.strokeStyle = inSpot ? 'rgba(255, 224, 130, 0.72)' : 'rgba(235, 245, 240, 0.34)';
      ctx.lineWidth = inSpot ? 2.2 : 1.5;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      ctx.moveTo(this.rodTipWorldX, this.rodTipWorldY);
      ctx.lineTo(dropX, WATER_SURFACE_Y + 60);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target water ring
      ctx.strokeStyle = inSpot ? '#ffe082' : 'rgba(235, 245, 240, 0.5)';
      ctx.lineWidth = inSpot ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.ellipse(dropX, WATER_SURFACE_Y + 2, inSpot ? 22 : 15, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawSwimmers(ctx, water, t) {
    const maxD = water.maxDepth;
    const camX = this.sim.cameraX;
    for (const sw of this.sim.swimmers) {
      // Frustum cull outside visible viewport for silky 60fps
      if (sw.x < camX - 140 || sw.x > camX + STAGE_W + 140) continue;

      const y = depthToY(sw.depth, maxD);
      const sp = sw.species;
      const isSecret = sp.rarity === 'secret';
      const isMythic = sp.rarity === 'mythic';
      const isBoss = sp.rarity === 'boss' || isMythic;
      const isRare = sp.rarity === 'rare';
      const isActiveFight = this.sim.phase === 'FIGHT' && sw === this.sim.activeSwimmer;
      const depthRatio = Math.max(0, Math.min(1, sw.depth / maxD));

      ctx.save();
      ctx.translate(sw.x, y);
      ctx.scale(sw.dir, 1);

      if (isSecret || isBoss || isRare || (isActiveFight && this.sim.fishIntent === 'EXHAUSTED')) {
        const pulse = 0.65 + 0.35 * Math.sin(t * (isSecret ? 5.2 : isMythic ? 4.5 : 3.2));
        const auraR = sp.sizePx * (isSecret ? 1.55 : isMythic ? 1.55 : 1.3);
        const aura = ctx.createRadialGradient(0, 0, sp.sizePx * 0.15, 0, 0, auraR);
        const col =
          isActiveFight && this.sim.fishIntent === 'EXHAUSTED'
            ? `rgba(126, 240, 214, ${0.46 * pulse})`
            : isSecret
              ? `rgba(214, 168, 255, ${0.46 * pulse})`
              : isMythic
                ? `rgba(247, 214, 116, ${0.42 * pulse})`
                : isBoss
                  ? `rgba(242, 193, 90, ${0.32 * pulse})`
                  : `rgba(110, 224, 210, ${0.2 * pulse})`;
        aura.addColorStop(0, col);
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();

        // Delicate pearlescent orbiting sparkles for Ultra-Rare【秘珍】!
        if (isSecret) {
          ctx.fillStyle = `rgba(245, 228, 255, ${0.75 * pulse})`;
          for (let k = 0; k < 3; k++) {
            const ang = t * 2.4 + (k * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * sp.sizePx * 0.85, Math.sin(ang) * sp.sizePx * 0.42, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      const fishAsset = getFishAsset(sp.id);
      if (fishAsset) {
        const { img, meta } = fishAsset;
        const drawW = sp.sizePx * (meta.scaleMul || 2.3);
        const drawH = drawW * (img.naturalHeight / Math.max(1, img.naturalWidth));
        this.drawAnimatedFishSprite(ctx, img, drawW, drawH, sw.tailPhase, {
          depthDim: isActiveFight ? 0 : depthRatio * 0.36,
          intentTint:
            isActiveFight && (this.sim.fishIntent === 'SURGE' || this.sim.fishIntent === 'TELEGRAPH')
              ? this.sim.fishIntent
              : null,
        });
      } else {
        drawRealisticFish(ctx, sp, {
          scale: 1,
          tailPhase: sw.tailPhase,
          time: t,
          detail: isActiveFight ? 'closeup' : 'underwater',
          intentTint:
            isActiveFight && (this.sim.fishIntent === 'SURGE' || this.sim.fishIntent === 'TELEGRAPH')
              ? this.sim.fishIntent
              : null,
          depthDim: isActiveFight ? 0 : depthRatio * 0.42,
        });
      }

      ctx.restore();
    }
  }

  /**
   * Renders a painted fish sprite with live 10-slice sinusoidal swimming tail-undulation!
   * Head (+X right side) stays steady while the rear body & tail (-X left side) gracefully wag!
   */
  drawAnimatedFishSprite(ctx, img, drawW, drawH, tailPhase, { depthDim = 0, intentTint = null } = {}) {
    const slices = 10;
    const sw = img.naturalWidth / slices;
    const sh = img.naturalHeight;
    const dw = drawW / slices;
    const xStart = -drawW * 0.5;
    const yStart = -drawH * 0.5;

    ctx.save();
    if (intentTint === 'SURGE') {
      ctx.shadowColor = 'rgba(255, 68, 68, 0.92)';
      ctx.shadowBlur = 18;
    } else if (intentTint === 'TELEGRAPH') {
      ctx.shadowColor = 'rgba(245, 198, 66, 0.88)';
      ctx.shadowBlur = 14;
    }

    // Slight underwater depth atmospheric blending (keeps sprite crisp while naturally submerged)
    if (depthDim > 0) {
      ctx.globalAlpha = Math.max(0.76, 1 - depthDim * 0.45);
    }

    for (let i = 0; i < slices; i++) {
      // i = 0 is tail tip (-X), i = slices-1 is snout (+X)
      const tailFactor = 1 - i / (slices - 1); // 1 at tail, 0 at head
      const waveY = Math.sin(tailPhase - tailFactor * 3.4) * (tailFactor * tailFactor) * drawH * 0.14;
      ctx.drawImage(
        img,
        i * sw,
        0,
        sw + 0.8, // tiny 0.8px overlap eliminates subpixel seam lines!
        sh,
        xStart + i * dw,
        yStart + waveY,
        dw + 0.6,
        drawH
      );
    }
    ctx.restore();
  }

  drawLineAndHook(ctx, water, t) {
    if (this.sim.phase === 'IDLE' || this.sim.phase === 'RESULT') return;

    const maxD = water.maxDepth;
    const hx = this.sim.hookX + this.sim.hookSway;
    const hy = depthToY(this.sim.hookDepth, maxD);
    const tipX = this.rodTipWorldX ?? this.sim.boatX + 120;
    const tipY = this.rodTipWorldY ?? WATER_SURFACE_Y - 95;

    let lineColor = 'rgba(235, 245, 240, 0.78)';
    let lineW = 2;
    if (this.sim.phase === 'FIGHT') {
      if (this.sim.fishIntent === 'EXHAUSTED') {
        lineColor = '#7cf2dc';
        lineW = 2.8;
      } else if (this.sim.fightTension > 76) {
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
      ctx.quadraticCurveTo((tipX + hx) * 0.5, WATER_SURFACE_Y, hx, hy);
    }
    ctx.stroke();

    // Floating bobber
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
    ctx.fillStyle = 'rgba(10, 22, 30, 0.78)';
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
      const inPerfect = this.sim.biteElapsed <= 0.65;
      ctx.save();
      ctx.translate(hx, hy - 58);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = inPerfect ? '#e09a26' : '#d9483b';
      ctx.beginPath();
      ctx.roundRect(-98, -24, 196, 46, 23);
      ctx.fill();
      ctx.strokeStyle = '#fff0b3';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#fff9eb';
      ctx.font = '700 21px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(inPerfect ? '⚡ 咬钩！速提暴击' : '咬钩！快提竿！', 0, 7);
      ctx.restore();
    }

    ctx.restore();
  }

  drawParticlesRipplesAndPopups(ctx) {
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
    ctx.font = '700 20px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    for (const pop of this.sim.popups) {
      ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / pop.maxLife * 1.4));
      ctx.fillStyle = 'rgba(10, 18, 24, 0.78)';
      ctx.fillText(pop.text, pop.x + 2, pop.y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  drawFogOverlayIfNeeded(ctx, water, camX) {
    if (!water.mechanics?.fogAbyss) return;
    const hxScreen =
      this.sim.phase === 'IDLE'
        ? this.sim.getCastDropX() - camX
        : this.sim.hookX + this.sim.hookSway - camX;
    const hy =
      this.sim.phase === 'IDLE'
        ? WATER_SURFACE_Y + 120
        : depthToY(this.sim.hookDepth, water.maxDepth);

    ctx.save();
    const fogGrad = ctx.createRadialGradient(hxScreen, hy, 80, hxScreen, hy, 315);
    fogGrad.addColorStop(0, 'rgba(5, 10, 18, 0)');
    fogGrad.addColorStop(0.75, 'rgba(5, 10, 18, 0.36)');
    fogGrad.addColorStop(1, 'rgba(4, 8, 14, 0.58)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, WATER_SURFACE_Y + 50, STAGE_W, WATER_BOTTOM_Y - WATER_SURFACE_Y);
    ctx.restore();
  }

  drawDepthLabels(ctx, water) {
    const maxD = water.maxDepth;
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
        ctx.moveTo(24, yTop);
        ctx.lineTo(STAGE_W - 24, yTop);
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
  }

  // Sleek Panorama Bar showing boat & glowing 灵泉鱼窝 across the 2.22x wide water!
  drawPanoramaBar(ctx, water) {
    const barW = 240;
    const barH = 14;
    const bx = 24;
    const by = 132;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 20, 28, 0.68)';
    ctx.strokeStyle = 'rgba(231, 190, 99, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 7);
    ctx.fill();
    ctx.stroke();

    // Visible camera viewport slice
    const viewX = bx + (this.sim.cameraX / WORLD_W) * barW;
    const viewW = (STAGE_W / WORLD_W) * barW;
    ctx.fillStyle = 'rgba(116, 204, 192, 0.22)';
    ctx.beginPath();
    ctx.roundRect(viewX, by + 2, viewW, barH - 4, 5);
    ctx.fill();

    // Hotspot golden beacon dot
    const hsX = bx + (this.sim.hotspot.x / WORLD_W) * barW;
    ctx.fillStyle = '#ffe082';
    ctx.beginPath();
    ctx.arc(hsX, by + barH / 2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Boat marker dot
    const bPos = bx + (this.sim.boatX / WORLD_W) * barW;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bPos, by + barH / 2, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Directional compass arrow if hotspot is off-screen!
    const hsScreenX = this.sim.hotspot.x - this.sim.cameraX;
    if (this.sim.phase === 'IDLE' && (hsScreenX < 30 || hsScreenX > STAGE_W - 30)) {
      const goRight = hsScreenX > STAGE_W - 30;
      const ax = goRight ? STAGE_W - 92 : 92;
      const ay = WATER_SURFACE_Y - 22;
      ctx.fillStyle = 'rgba(18, 28, 34, 0.8)';
      ctx.strokeStyle = 'rgba(245, 210, 118, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(ax - 70, ay - 15, 140, 30, 15);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffe6a3';
      ctx.font = '700 15px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(goRight ? '✨ 鱼窝在右侧 ›' : '‹ 鱼窝在左侧 ✨', ax, ay + 5);
    }

    ctx.restore();
    void water;
  }

  drawWeatherEffects(ctx, t) {
    const w = this.sim.weather;
    if (!w || w.id === 'sunny') return;

    ctx.save();
    if (w.tint) {
      ctx.fillStyle = w.tint;
      ctx.fillRect(0, 0, STAGE_W, WATER_SURFACE_Y + 4);
      // Very soft tint below surface
      ctx.globalAlpha = 0.45;
      ctx.fillRect(0, WATER_SURFACE_Y + 4, STAGE_W, WATER_BOTTOM_Y - WATER_SURFACE_Y);
      ctx.globalAlpha = 1;
    }

    if (w.id === 'rain') {
      // Poetic slanted Chinese ink-rain streaks + tiny surface splash rings
      ctx.strokeStyle = 'rgba(220, 240, 244, 0.38)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 36; i++) {
        const rx = ((i * 73 + t * 140) % (STAGE_W + 80)) - 40;
        const ry = ((i * 59 + t * 520) % (WATER_SURFACE_Y + 12));
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 6, ry + 18);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(225, 245, 244, 0.35)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 5; i++) {
        const phase = (t * 1.8 + i * 0.43) % 1;
        const sx = 60 + ((i * 157 + Math.floor(t + i) * 89) % (STAGE_W - 120));
        ctx.globalAlpha = 1 - phase;
        ctx.beginPath();
        ctx.ellipse(sx, WATER_SURFACE_Y + 2, 4 + phase * 18, 2 + phase * 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (w.id === 'night') {
      // Twinkling stars in sky for all waters during Starlight Night
      for (let i = 0; i < 32; i++) {
        const sx = (i * 119 + 30) % STAGE_W;
        const sy = 22 + ((i * 67) % 185);
        const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 2.8 + i * 1.3));
        ctx.fillStyle = `rgba(248, 242, 224, ${tw * 0.72})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1 + (i % 2) * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawDangerVignette(ctx, t) {
    if (this.sim.phase !== 'FIGHT' || this.sim.fightTension < 80) return;
    const severity = Math.min(1, (this.sim.fightTension - 80) / 20);
    const pulse = 0.65 + 0.35 * Math.sin(t * 18);
    const alpha = severity * pulse * 0.45;

    ctx.save();
    const grad = ctx.createRadialGradient(
      STAGE_W / 2,
      STAGE_H / 2,
      STAGE_W * 0.28,
      STAGE_W / 2,
      STAGE_H / 2,
      STAGE_H * 0.62
    );
    grad.addColorStop(0, 'rgba(217, 54, 48, 0)');
    grad.addColorStop(1, `rgba(217, 48, 42, ${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.restore();
  }

  drawJoystickOverlay(ctx) {
    const j = this.sim.joystickVisual;
    if (!j || (this.sim.phase !== 'IDLE' && this.sim.phase !== 'RESULT')) return;
    const trackHalf = 86;
    const ox = Math.max(trackHalf + 24, Math.min(STAGE_W - trackHalf - 24, j.originX));
    const oy = Math.max(WATER_SURFACE_Y + 60, Math.min(WATER_BOTTOM_Y - 30, j.originY));
    const kx = ox + Math.max(-trackHalf, Math.min(trackHalf, j.knobDx));

    ctx.save();
    // Subtle Guofeng ink-gold horizontal rail
    ctx.fillStyle = 'rgba(10, 20, 28, 0.54)';
    ctx.strokeStyle = 'rgba(231, 190, 99, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ox - trackHalf - 16, oy - 20, (trackHalf + 16) * 2, 40, 20);
    ctx.fill();
    ctx.stroke();

    // Center tick + directional chevrons
    ctx.fillStyle = 'rgba(245, 224, 168, 0.55)';
    ctx.font = '700 18px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('‹', ox - trackHalf + 4, oy);
    ctx.fillText('›', ox + trackHalf - 4, oy);

    ctx.strokeStyle = 'rgba(231, 190, 99, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox, oy - 8);
    ctx.lineTo(ox, oy + 8);
    ctx.stroke();

    // Active drag trail
    if (Math.abs(kx - ox) > 4) {
      ctx.strokeStyle = 'rgba(245, 210, 118, 0.72)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(kx, oy);
      ctx.stroke();
    }

    // Floating thumb knob
    ctx.fillStyle = '#f2cc72';
    ctx.strokeStyle = '#fff9e6';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(kx, oy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawPhaseHint(ctx, t) {
    // Minimal poetic breathing hints — vanish cleanly once the player has sailed & cast once!
    const a = 0.52 + 0.28 * Math.sin(t * 3);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '600 16px "PingFang SC", sans-serif';
    if (this.sim.phase === 'IDLE' && !this.sim.hasMovedBoatEver) {
      ctx.fillStyle = `rgba(255, 244, 214, ${a})`;
      ctx.fillText('‹ 按住屏幕左右滑动移舟 · 点底部抛竿 ›', STAGE_W / 2, WATER_SURFACE_Y + 40);
    } else if (this.sim.phase === 'SINKING' && this.sim.castsThisSession <= 1) {
      ctx.fillStyle = `rgba(216, 245, 236, ${a * 0.8})`;
      ctx.fillText('‹ 按住左右滑微操鱼钩 · 躲小鱼 / 捞宝匣 ›', STAGE_W / 2, WATER_SURFACE_Y + 34);
    }
    ctx.restore();
  }

  drawFightOverlay(ctx, t) {
    if (this.sim.phase !== 'FIGHT' || !this.sim.fightFish) return;

    const intent = this.sim.fishIntent;
    const cx = STAGE_W / 2;
    const panelY = 172;

    ctx.save();
    ctx.fillStyle = 'rgba(13, 24, 32, 0.88)';
    ctx.beginPath();
    ctx.roundRect(56, panelY, STAGE_W - 112, 148, 20);
    ctx.fill();
    ctx.strokeStyle =
      intent === 'SURGE'
        ? '#ff5c5c'
        : intent === 'EXHAUSTED'
          ? '#6ee8cf'
          : intent === 'TELEGRAPH'
            ? '#f5c242'
            : 'rgba(170, 214, 198, 0.45)';
    ctx.lineWidth = intent === 'SURGE' || intent === 'EXHAUSTED' ? 3.5 : 2;
    ctx.stroke();

    let label = '平静游弋 · 按住猛收！';
    let pillBg = '#2c7d6c';
    if (intent === 'TELEGRAPH') {
      label = '⚡ 鱼身蓄力 · 准备松手！';
      pillBg = '#c78a22';
    } else if (intent === 'SURGE') {
      label = '🔥 红光狂飙 · 松手泄力！';
      pillBg = '#c93838';
    } else if (intent === 'EXHAUSTED') {
      label = '✨ 鱼已力竭 · 按住双倍猛收！';
      pillBg = '#1d8f7e';
    }

    const shakeX = intent === 'TELEGRAPH' ? Math.sin(t * 50) * 4 : 0;
    ctx.fillStyle = pillBg;
    ctx.beginPath();
    ctx.roundRect(cx - 178 + shakeX, panelY + 14, 356, 38, 19);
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
    ctx.fillStyle = intent === 'EXHAUSTED' ? '#7ef7de' : '#58c9b9';
    ctx.beginPath();
    ctx.roundRect(barX, panelY + 86, Math.max(8, (barW * this.sim.fightProgress) / 100), 14, 7);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = this.sim.fightTension > 75 ? '#ff7b7b' : '#ebd7ad';
    ctx.fillText(intent === 'EXHAUSTED' ? '鱼线张力（力竭期零上涨！）' : '鱼线张力（满则断线）', barX, panelY + 121);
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

      const glow = ctx.createRadialGradient(cx, y + 112, 12, cx, y + 112, 115);
      glow.addColorStop(0, 'rgba(231, 190, 99, 0.24)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, y + 112, 115, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx + 4, y + 112);
      const caughtAsset = getFishAsset(res.species.id);
      if (caughtAsset) {
        const { img } = caughtAsset;
        const maxW = 290;
        const maxH = 135;
        const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
        let dw = maxW;
        let dh = dw / ratio;
        if (dh > maxH) {
          dh = maxH;
          dw = dh * ratio;
        }
        this.drawAnimatedFishSprite(ctx, img, dw, dh, t * 4.2, { depthDim: 0 });
      } else {
        const fitScale = Math.min(2.2, 112 / Math.max(28, res.species.sizePx));
        drawRealisticFish(ctx, res.species, {
          scale: fitScale,
          tailPhase: t * 5.2,
          time: t,
          detail: 'closeup',
        });
      }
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
        res.storedInBackpack ? '已收入随身背包（自动已存档 · 点抛竿继续）' : `背包已满，就地放生换得 ${res.autoSoldGold} 文`,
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
      ctx.font = '700 26px "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        res.reason === 'TIMEOUT' ? '搏斗过久 · 鱼儿磨松鱼钩潜逃！' : '鱼儿脱钩游远了',
        cx,
        y + 148
      );
      ctx.fillStyle = '#a7c2bc';
      ctx.font = '500 18px "PingFang SC", sans-serif';
      ctx.fillText(
        res.reason === 'TIMEOUT'
          ? '切莫一味久拖，抓住平静与力竭期果断猛收！'
          : '红光后抓住「力竭喘息」趁势猛收！',
        cx,
        y + 194
      );
    }
    ctx.restore();
  }
}
