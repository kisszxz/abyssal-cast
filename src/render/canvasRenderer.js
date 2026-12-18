import {
  STAGE_W,
  STAGE_H,
  WORLD_W,
  WATER_SURFACE_Y,
  WATER_BOTTOM_Y,
  depthToY,
} from '../engine/fishing.js';
import { RARITY_META } from '../config/fish.js';
import { ART_PALETTE } from '../config/artAssets.js';
import { isSpecialVariant, getVariantMeta } from '../config/variants.js';
import { perfProfile } from '../engine/perf.js';
import { drawRealisticFish } from './fishArtist.js';
import { drawVariantSwimEffects, drawVariantRevealStage } from './variantFX.js';
import {
  preloadEssentialAssets,
  getBoatAsset,
  getWaterAsset,
  getUnderwaterBackdropAsset,
  getUnderwaterConfig,
  getUnderwaterPropAsset,
  getFishAsset,
  getVariantFishAsset,
  getFishSilhouetteCanvas,
} from './assetLoader.js';

export class CanvasRenderer {
  constructor(canvas, stateManager, sim) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sm = stateManager;
    this.sim = sim;

    preloadEssentialAssets({
      waterId: stateManager.state.currentWaterId,
      boatId: stateManager.getDisplayBoat().id,
    });

    this.canvas.width = STAGE_W;
    this.canvas.height = STAGE_H;

    // 空中环境微粒（萤火/雪花/星尘）
    this.motes = Array.from({ length: 36 }, (_, i) => ({
      x: (i * 113) % WORLD_W,
      y: 62 + ((i * 53) % (WATER_SURFACE_Y - 88)),
      r: 1.2 + (i % 3) * 0.85,
      phase: i * 0.7,
    }));

    // 水下悬浮颗粒（远/中两层景深）
    this.waterDust = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 149) % WORLD_W,
      y: WATER_SURFACE_Y + 34 + ((i * 97) % (STAGE_H - WATER_SURFACE_Y - 120)),
      r: 1.1 + (i % 3) * 0.9,
      layer: i % 2 === 0 ? 0.45 : 0.82, // 视差系数
      drift: 6 + (i % 4) * 3,
      phase: i * 1.13,
    }));

    // 近景上升气泡
    this.foreBubbles = Array.from({ length: 16 }, (_, i) => ({
      x: (i * 211 + 60) % WORLD_W,
      speed: 24 + (i % 5) * 9,
      r: 2.2 + (i % 3) * 1.5,
      offset: (i * 79) % 620,
      wobble: 5 + (i % 3) * 3,
      phase: i * 0.9,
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

    // 1. 水面以上：天空、远山、云气
    this.drawSkyAndMountains(ctx, water, pal, t, camX);

    // 2. 水下底图（青溪使用 qingxi-depth.webp，其余水域保留渐变）
    this.drawWaterBackdrop(ctx, water, pal, t, camX);

    // 3. 浅水动态焦散（随深度衰减）
    this.drawUnderwaterCaustics(ctx, water, t, camX);

    // 4. 远/中景水下悬浮颗粒
    this.drawUnderwaterDust(ctx, water, t, camX);

    // ---- WORLD SPACE LAYER (translated by -camX) ----
    ctx.save();
    ctx.translate(-camX, 0);
    // 5. 远处巨影（巨物掠过演出）
    this.drawLeviathanPass(ctx, water, t);
    // 6. 中景预留透明水草/岩石素材层
    this.drawUnderwaterProps(ctx, water, 'mid', t, camX);
    // 7. 水域地标、障碍、灵泉鱼窝、沉水宝物
    this.drawWorldLandmarksAndHazards(ctx, water, t);
    this.drawHotspot(ctx, water, t);
    this.drawTreasures(ctx, water, t);
    // 8. 船只、渔翁、实时弯竿
    this.drawBoatAndAngler(ctx, t);
    // 9. 鱼群（含未发现鱼种墨青剪影）
    this.drawSwimmers(ctx, water, t);
    // 10. 鱼线、浮漂、鱼钩
    this.drawLineAndHook(ctx, water, t);
    // 11. 水花、涟漪、飘字
    this.drawParticlesRipplesAndPopups(ctx);
    // 12. 前景预留透明水草/岩石素材 + 近景气泡
    this.drawUnderwaterProps(ctx, water, 'fore', t, camX);
    this.drawForegroundBubbles(ctx, water, t, camX);
    ctx.restore();

    // ---- SCREEN SPACE FIXED OVERLAYS ----
    // 13. 迷雾与天气氛围（夜晚只调环境色，不压暗后方提示与 UI）
    this.drawFogOverlayIfNeeded(ctx, water, camX);
    this.drawWeatherEffects(ctx, t);
    this.drawLeviathanCaption(ctx);
    this.drawDangerVignette(ctx, t);

    // 14. 清晰可读的水深标尺、全景条、摇杆与无遮挡搏鱼玉尺
    this.drawDepthLabels(ctx, water);
    this.drawPanoramaBar(ctx, water);
    this.drawJoystickOverlay(ctx);
    this.drawPhaseHint(ctx, t);
    this.drawFightHudNonBlocking(ctx, water, t);
    this.drawResultBanner(ctx, t);

    ctx.restore();
  }

  drawSkyAndMountains(ctx, water, pal, t, camX) {
    const waterAsset = getWaterAsset(water.id);
    if (waterAsset) {
      const { img } = waterAsset;
      const drawH = WATER_SURFACE_Y + 12;
      const drawW = Math.max(STAGE_W + 340, drawH * (img.naturalWidth / Math.max(1, img.naturalHeight)));
      const maxScroll = Math.max(0, drawW - STAGE_W);
      const camRatio = camX / Math.max(1, WORLD_W - STAGE_W);
      const sx = -camRatio * maxScroll;

      ctx.save();
      ctx.drawImage(img, sx, 0, drawW, drawH);

      // 与水线自然柔化衔接
      const mist = ctx.createLinearGradient(0, WATER_SURFACE_Y - 34, 0, WATER_SURFACE_Y + 8);
      mist.addColorStop(0, 'rgba(0, 0, 0, 0)');
      mist.addColorStop(1, pal.waterTop);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = mist;
      ctx.fillRect(0, WATER_SURFACE_Y - 34, STAGE_W, 42);
      ctx.restore();

      const moteLimit = Math.ceil(this.motes.length * perfProfile.particleScale);
      for (let i = 0; i < moteLimit; i++) {
        const m = this.motes[i];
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
      for (let i = 0; i < 42; i++) {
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
  }

  /**
   * 水下背景：青溪古渡使用 qingxi-depth.webp 铺满动态水线与河床之间，
   * 完整保留左下角石灯与右下角沉木，并随移舟呈现微妙景深视差。
   */
  drawWaterBackdrop(ctx, water, pal, t, camX) {
    const uwAsset = getUnderwaterBackdropAsset(water.id);
    const uwH = STAGE_H - WATER_SURFACE_Y;

    if (uwAsset) {
      const { img, meta } = uwAsset;
      // 目标：水线 (WATER_SURFACE_Y) 至 底部操作栏上方河床 (约 y=1110) 完整露出石灯与沉木，底部延续深渊墨青
      const artBottomY = WATER_BOTTOM_Y + 132;
      const artH = artBottomY - WATER_SURFACE_Y;
      const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
      // 给横向移舟预留轻微视差余量（约 90px），同时确保石灯与沉木始终留在画面可视区
      const drawW = Math.max(STAGE_W + 76, artH * ratio);
      const maxShift = Math.max(0, drawW - STAGE_W);
      const camRatio = camX / Math.max(1, WORLD_W - STAGE_W);
      const dx = -camRatio * maxShift;

      ctx.save();
      // 先垫底墨青色，承接底部 dock 背后延伸区域
      ctx.fillStyle = ART_PALETTE.inkCyan;
      ctx.fillRect(0, WATER_SURFACE_Y, STAGE_W, uwH);

      // 绘制青溪古渡青绿山水海底图
      ctx.drawImage(img, dx, WATER_SURFACE_Y, drawW, artH);

      // 底部向 dock 的极柔和墨青过渡（绝不遮盖石灯与沉木，仅在 y > 1070 之后溶入底栏）
      const bottomBlend = ctx.createLinearGradient(0, artBottomY - 46, 0, STAGE_H);
      bottomBlend.addColorStop(0, 'rgba(10, 26, 32, 0)');
      bottomBlend.addColorStop(0.55, 'rgba(10, 26, 32, 0.72)');
      bottomBlend.addColorStop(1, '#08151a');
      ctx.fillStyle = bottomBlend;
      ctx.fillRect(0, artBottomY - 46, STAGE_W, STAGE_H - (artBottomY - 46));

      // 顶部水线处极轻微的水面倒影融合光带
      const topBlend = ctx.createLinearGradient(0, WATER_SURFACE_Y, 0, WATER_SURFACE_Y + 46);
      topBlend.addColorStop(0, 'rgba(138, 191, 190, 0.34)');
      topBlend.addColorStop(1, 'rgba(138, 191, 190, 0)');
      ctx.fillStyle = topBlend;
      ctx.fillRect(0, WATER_SURFACE_Y, STAGE_W, 46);
      ctx.restore();
      void meta;
    } else {
      const wGrad = ctx.createLinearGradient(0, WATER_SURFACE_Y, 0, STAGE_H);
      wGrad.addColorStop(0, pal.waterTop);
      wGrad.addColorStop(0.35, pal.waterMid);
      wGrad.addColorStop(0.75, pal.waterDeep);
      wGrad.addColorStop(1, pal.waterAbyss);
      ctx.fillStyle = wGrad;
      ctx.fillRect(0, WATER_SURFACE_Y, STAGE_W, uwH);
    }

    // 巨物掠过时水下光线微妙转暗（增强深渊压迫感）
    if (this.sim.leviathanPass) {
      const lp = this.sim.leviathanPass;
      const env = Math.sin(Math.min(1, lp.elapsed / (lp.duration + 0.4)) * Math.PI);
      if (env > 0.01) {
        ctx.save();
        ctx.fillStyle = `rgba(6, 16, 22, ${0.26 * env})`;
        ctx.fillRect(0, WATER_SURFACE_Y, STAGE_W, uwH);
        ctx.restore();
      }
    }

    // 柔和丁达尔水下光束（星夜减弱，晴昼/暮霞温润）
    const wthId = this.sim.weather?.id || 'sunny';
    const rayBase =
      water.id === 'chenchuan' ? 0.045 : wthId === 'night' ? 0.04 : wthId === 'rain' ? 0.06 : 0.11;
    const rayCount = perfProfile.lowPower ? 3 : 5;
    ctx.save();
    for (let i = 0; i < rayCount; i++) {
      const rx =
        (((i * 230 - camX * 0.55) % (STAGE_W + 260)) + STAGE_W + 260) % (STAGE_W + 260) -
        80 +
        Math.sin(t * 0.48 + i) * 14;
      const rayGrad = ctx.createLinearGradient(rx, WATER_SURFACE_Y, rx - 60, WATER_SURFACE_Y + 390);
      rayGrad.addColorStop(0, `rgba(243, 233, 210, ${rayBase})`);
      rayGrad.addColorStop(0.55, `rgba(138, 191, 190, ${rayBase * 0.42})`);
      rayGrad.addColorStop(1, 'rgba(138, 191, 190, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(rx - 24, WATER_SURFACE_Y);
      ctx.lineTo(rx + 28, WATER_SURFACE_Y);
      ctx.lineTo(rx - 28, WATER_SURFACE_Y + 390);
      ctx.lineTo(rx - 102, WATER_SURFACE_Y + 390);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 动态水面波纹银线
    ctx.save();
    ctx.strokeStyle = wthId === 'night' ? 'rgba(200, 221, 229, 0.58)' : 'rgba(243, 233, 210, 0.68)';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    for (let x = 0; x <= STAGE_W; x += 18) {
      const y = WATER_SURFACE_Y + Math.sin((x + camX) * 0.025 + t * 2.4) * 3.4;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 次层水面倒影浅波纹
    if (perfProfile.enableWaterRipples) {
      ctx.strokeStyle = 'rgba(243, 233, 210, 0.22)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = 0; x <= STAGE_W; x += 24) {
        const y = WATER_SURFACE_Y + 12 + Math.sin((x + camX * 0.9) * 0.032 - t * 1.9) * 2.2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * 浅水动态焦散（Caustics）：低透明度叠加，随深度自然衰减；低性能设备自动降为单层
   */
  drawUnderwaterCaustics(ctx, water, t, camX) {
    if (!perfProfile.causticsEnabled) return;
    const wthId = this.sim.weather?.id || 'sunny';
    const intensity = wthId === 'night' ? 0.05 : wthId === 'rain' ? 0.065 : wthId === 'dusk' ? 0.1 : 0.135;
    const layers = perfProfile.causticsLayers;
    const maxCausticH = 260;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let l = 0; l < layers; l++) {
      const rows = l === 0 ? 5 : 4;
      for (let r = 0; r < rows; r++) {
        const depthNorm = (r + 0.35 + l * 0.25) / (rows + 0.6);
        const y = WATER_SURFACE_Y + 18 + depthNorm * maxCausticH;
        const fade = Math.pow(1 - depthNorm, 1.55);
        const alpha = intensity * fade;
        if (alpha < 0.01) continue;

        ctx.strokeStyle =
          wthId === 'dusk'
            ? `rgba(242, 200, 134, ${alpha})`
            : wthId === 'night'
              ? `rgba(200, 221, 229, ${alpha})`
              : `rgba(222, 248, 240, ${alpha})`;
        ctx.lineWidth = 1.6 + (1 - depthNorm) * 1.6;
        ctx.beginPath();
        const phase = t * (1.2 + l * 0.45) + r * 1.4;
        const step = 36;
        for (let x = -step; x <= STAGE_W + step; x += step) {
          const wx = x + camX * (0.45 + l * 0.2);
          const wave =
            Math.sin(wx * 0.022 + phase) * 9 * (1 - depthNorm * 0.5) +
            Math.cos(wx * 0.041 - phase * 0.8) * 5;
          if (x === -step) ctx.moveTo(x, y + wave);
          else ctx.lineTo(x, y + wave);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
    void water;
  }

  /** 水下远/中景缓慢悬浮颗粒，增强深水空间感与景深 */
  drawUnderwaterDust(ctx, water, t, camX) {
    const count = Math.ceil(this.waterDust.length * perfProfile.particleScale);
    const wthId = this.sim.weather?.id || 'sunny';
    ctx.save();
    for (let i = 0; i < count; i++) {
      const d = this.waterDust[i];
      const sx = (((d.x - camX * d.layer + Math.sin(t * 0.45 + d.phase) * 16) % STAGE_W) + STAGE_W) % STAGE_W;
      const sy = d.y + Math.cos(t * 0.38 + d.phase) * 10;
      const depthNorm = Math.max(0, Math.min(1, (sy - WATER_SURFACE_Y) / (STAGE_H - WATER_SURFACE_Y)));
      const a = (0.14 + 0.22 * (0.5 + 0.5 * Math.sin(t * 1.4 + d.phase))) * (1 - depthNorm * 0.35);
      ctx.fillStyle =
        water.id === 'rongyan'
          ? `rgba(255, 168, 108, ${a})`
          : wthId === 'night' || water.id === 'guixu'
            ? `rgba(200, 221, 229, ${a})`
            : `rgba(220, 244, 236, ${a})`;
      ctx.beginPath();
      ctx.arc(sx, sy, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 近景上升微透气泡 */
  drawForegroundBubbles(ctx, water, t, camX) {
    const count = Math.ceil(this.foreBubbles.length * perfProfile.particleScale);
    const span = WATER_BOTTOM_Y - WATER_SURFACE_Y - 18;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const b = this.foreBubbles[i];
      const bx = b.x + Math.sin(t * 1.6 + b.phase) * b.wobble;
      if (bx < camX - 30 || bx > camX + STAGE_W + 30) continue;
      const travel = (t * b.speed + b.offset) % span;
      const by = WATER_BOTTOM_Y - 10 - travel;
      const fadeTop = Math.min(1, (by - WATER_SURFACE_Y) / 60);
      const alpha = 0.26 * fadeTop;
      ctx.strokeStyle = `rgba(228, 248, 244, ${alpha})`;
      ctx.fillStyle = `rgba(228, 248, 244, ${alpha * 0.28})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(bx, by, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    void water;
  }

  /**
   * 预留接口：渲染后续配置的独立透明水草与岩石素材（mid 中景 / fore 前景）
   * 只需在 src/config/artAssets.js 的 underwater[waterId].props.mid/fore 中加入素材即可自动生效。
   */
  drawUnderwaterProps(ctx, water, layerKey, t, camX) {
    const cfg = getUnderwaterConfig(water.id);
    const list = cfg?.props?.[layerKey];
    if (!Array.isArray(list) || list.length === 0) return;

    const uwSpan = WATER_BOTTOM_Y - WATER_SURFACE_Y;
    ctx.save();
    for (const prop of list) {
      const img = getUnderwaterPropAsset(prop.src);
      if (!img) continue;
      const par = prop.parallax ?? (layerKey === 'fore' ? 1.12 : 0.92);
      // 在 world space 内按视差微调 X 位置
      const px = (prop.x ?? 400) + (camX - (WORLD_W - STAGE_W) * 0.5) * (1 - par);
      if (px < camX - 240 || px > camX + STAGE_W + 240) continue;
      const py = WATER_SURFACE_Y + (prop.depthRatio ?? 0.92) * uwSpan;
      const drawW = prop.width || 160;
      const drawH = drawW * (img.naturalHeight / Math.max(1, img.naturalWidth));
      const sway = prop.sway && !perfProfile.reducedMotion ? Math.sin(t * 1.4 + px * 0.02) * prop.sway : 0;

      ctx.save();
      ctx.translate(px, py);
      if (sway) ctx.rotate(sway);
      ctx.globalAlpha = prop.alpha ?? (layerKey === 'fore' ? 0.85 : 0.92);
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * 远处巨影掠过演出：深渊层缓缓游过的庞然剪影 + 神秘微光金眸
   */
  drawLeviathanPass(ctx, water, t) {
    const lp = this.sim.leviathanPass;
    if (!lp || lp.elapsed < 0.45) return;

    const norm = Math.max(0, Math.min(1, (lp.elapsed - 0.45) / lp.duration));
    const fade = Math.sin(norm * Math.PI);
    const y = WATER_SURFACE_Y + lp.depthRatio * (WATER_BOTTOM_Y - WATER_SURFACE_Y);

    ctx.save();
    ctx.translate(lp.x, y + Math.sin(t * 1.1) * 10);
    ctx.scale(lp.dir, 1);
    ctx.globalAlpha = 0.48 * fade;

    const sil = getFishSilhouetteCanvas(lp.speciesId, '#071920');
    if (sil) {
      const drawW = 460;
      const drawH = drawW * (sil.height / Math.max(1, sil.width));
      if (perfProfile.lowPower) {
        ctx.drawImage(sil, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      } else {
        this.drawAnimatedFishSprite(ctx, sil, drawW, drawH, t * 2.1, { depthDim: 0 });
      }
      // 神秘金色微眸
      const eyeX = drawW * 0.34;
      const eyeY = -drawH * 0.06;
      const eyePulse = 0.65 + 0.35 * Math.sin(t * 4.2);
      ctx.globalAlpha = 0.78 * fade * eyePulse;
      const eg = ctx.createRadialGradient(eyeX, eyeY, 1, eyeX, eyeY, 16);
      eg.addColorStop(0, 'rgba(255, 224, 130, 0.95)');
      eg.addColorStop(0.45, 'rgba(201, 164, 92, 0.42)');
      eg.addColorStop(1, 'rgba(201, 164, 92, 0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 16, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 优雅的程序化巨鲲剪影兜底
      ctx.fillStyle = '#071920';
      ctx.beginPath();
      ctx.moveTo(210, 0);
      ctx.quadraticCurveTo(95, -58, -45, -36);
      ctx.quadraticCurveTo(-150, -18, -230, -56);
      ctx.quadraticCurveTo(-185, 0, -230, 56);
      ctx.quadraticCurveTo(-140, 22, -45, 38);
      ctx.quadraticCurveTo(95, 58, 210, 0);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = 0.85 * fade;
      ctx.fillStyle = '#f2cc72';
      ctx.beginPath();
      ctx.arc(145, -10, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    void water;
  }

  /** 巨物掠过时的水墨氛围字幕 */
  drawLeviathanCaption(ctx) {
    const lp = this.sim.leviathanPass;
    if (!lp) return;
    const p = lp.elapsed / (lp.duration + 0.4);
    const alpha = Math.sin(Math.min(1, p) * Math.PI);
    if (alpha <= 0.04) return;

    ctx.save();
    ctx.globalAlpha = Math.min(0.92, alpha * 1.25);
    const cx = STAGE_W * 0.5;
    const cy = WATER_SURFACE_Y + 96;
    ctx.fillStyle = 'rgba(16, 43, 50, 0.72)';
    ctx.strokeStyle = 'rgba(201, 164, 92, 0.48)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - 178, cy - 22, 356, 42, 21);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ART_PALETTE.xuanPaper;
    ctx.font = '600 18px "Songti SC", "STSong", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('「似有庞然大物，潜于渊底。」', cx, cy);
    ctx.restore();
  }

  drawWorldLandmarksAndHazards(ctx, water, t) {
    const mech = water.mechanics || {};
    const maxD = water.maxDepth;
    const uwCfg = getUnderwaterConfig(water.id);

    // 芦花幽泽：缠草带与自然缺口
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
        ctx.strokeStyle = 'rgba(130, 200, 148, 0.38)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(wx + 10, wy2 + 10);
        ctx.quadraticCurveTo(wx + 10 - sway * 0.7, (wy1 + wy2) / 2 + 8, wx + 14 + sway * 0.4, wy1 + 4);
        ctx.stroke();
      }
      ctx.restore();
    }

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

    if (mech.abyssalVortex) {
      ctx.save();
      ctx.translate(WORLD_W * 0.5, WATER_BOTTOM_Y - 125);
      ctx.rotate(t * 0.14);
      ctx.strokeStyle = 'rgba(201, 164, 92, 0.24)';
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

    // 关键：若水域已配备精细水下底图（如青溪古渡 qingxi-depth.webp），保留底图中的石灯与沉木，不再绘制黑块河床覆盖！
    if (!uwCfg.preserveSeabedArt) {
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
  }

  drawHotspot(ctx, water, t) {
    const hs = this.sim.hotspot;
    const pulse = 0.65 + 0.35 * Math.sin(t * 3.4);

    ctx.save();
    const colGrad = ctx.createLinearGradient(hs.x, WATER_SURFACE_Y, hs.x, WATER_BOTTOM_Y);
    colGrad.addColorStop(0, `rgba(201, 164, 92, ${0.22 * pulse})`);
    colGrad.addColorStop(0.5, `rgba(138, 191, 190, ${0.1 * pulse})`);
    colGrad.addColorStop(1, 'rgba(138, 191, 190, 0)');
    ctx.fillStyle = colGrad;
    ctx.fillRect(hs.x - hs.radius * 0.72, WATER_SURFACE_Y, hs.radius * 1.44, WATER_BOTTOM_Y - WATER_SURFACE_Y);

    ctx.strokeStyle = `rgba(201, 164, 92, ${0.8 * pulse})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(hs.x, WATER_SURFACE_Y + 2, 54 + Math.sin(t * 3) * 8, 10, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(138, 191, 190, ${0.52 * pulse})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(hs.x, WATER_SURFACE_Y + 2, 86, 15, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(243, 233, 210, 0.78)';
    const sparkCount = perfProfile.lowPower ? 3 : 6;
    for (let i = 0; i < sparkCount; i++) {
      const py = WATER_BOTTOM_Y - ((t * 48 + i * 95) % (WATER_BOTTOM_Y - WATER_SURFACE_Y));
      const px = hs.x + Math.sin(t * 2 + i * 1.7) * 44;
      ctx.beginPath();
      ctx.arc(px, py, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 国风墨青描金牌匾（零 Emoji）
    ctx.fillStyle = 'rgba(16, 43, 50, 0.86)';
    ctx.beginPath();
    ctx.roundRect(hs.x - 58, WATER_SURFACE_Y - 35, 116, 25, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 164, 92, 0.78)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // 菱形小星徽
    this.drawDiamondStar(ctx, hs.x - 40, WATER_SURFACE_Y - 22.5, 5, ART_PALETTE.bronzeGold);

    ctx.fillStyle = ART_PALETTE.xuanPaper;
    ctx.font = '700 14px "Songti SC", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('灵泉鱼窝', hs.x + 6, WATER_SURFACE_Y - 22);
    ctx.restore();
    void water;
  }

  drawDiamondStar(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.42, cy - r * 0.42);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx + r * 0.42, cy + r * 0.42);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.42, cy + r * 0.42);
    ctx.lineTo(cx - r, cy);
    ctx.lineTo(cx - r * 0.42, cy - r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** Canvas 精绘沉水宝物：方孔铜钱 / 盘绕灵丝卷 / 古铜描金宝匣（彻底移除 Emoji） */
  drawTreasures(ctx, water, t) {
    const maxD = water.maxDepth;
    for (const tr of this.sim.treasures) {
      const y = depthToY(tr.depth, maxD) + Math.sin(tr.bobPhase) * 6;
      const pulse = 0.72 + 0.28 * Math.sin(t * 3.8 + tr.bobPhase);

      ctx.save();
      ctx.translate(tr.x, y);
      const glowCol =
        tr.kind === 'coin'
          ? `rgba(201, 164, 92, ${0.44 * pulse})`
          : tr.kind === 'silk'
            ? `rgba(138, 191, 190, ${0.44 * pulse})`
            : `rgba(198, 134, 82, ${0.46 * pulse})`;
      const g = ctx.createRadialGradient(0, 0, 3, 0, 0, 28);
      g.addColorStop(0, glowCol);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();

      // 墨青玉底托
      ctx.fillStyle = 'rgba(16, 43, 50, 0.86)';
      ctx.strokeStyle = tr.kind === 'silk' ? ART_PALETTE.skyCyan : ART_PALETTE.bronzeGold;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (tr.kind === 'coin') {
        // 古方孔铜钱
        ctx.fillStyle = '#C9A45C';
        ctx.beginPath();
        ctx.arc(0, 0, 8.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#F3E9D2';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#102B32';
        ctx.fillRect(-3.1, -3.1, 6.2, 6.2);
      } else if (tr.kind === 'silk') {
        // 翡翠灵丝卷
        ctx.strokeStyle = '#8ABFBE';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.8, 5.2, -0.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#F3E9D2';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.2, 7.6, 0.45, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // 沉水古玉宝匣
        ctx.fillStyle = '#6B3E2A';
        ctx.strokeStyle = '#C9A45C';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-8.5, -6.5, 17, 13, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-8.5, -1);
        ctx.lineTo(8.5, -1);
        ctx.stroke();
        ctx.fillStyle = '#F3E9D2';
        ctx.fillRect(-2, -3, 4, 4.5);
      }
      ctx.restore();
    }
  }

  drawBoatAndAngler(ctx, t) {
    const boat = this.sm.getDisplayBoat();
    const boatLevel = boat.level;
    const displayRod = this.sm.getDisplayRod();
    const levFactor = this.sim.leviathanPass ? 1.85 : 1.0;
    const bobY = Math.sin(t * 2.1 * levFactor) * (this.sim.leviathanPass ? 5.5 : 4);
    const boatX = this.sim.boatX;
    const boatY = WATER_SURFACE_Y + 2 + bobY;
    const dir = this.sim.boatDir;
    const tilt =
      Math.sin(t * 1.5 * levFactor) * (this.sim.leviathanPass ? 0.036 : 0.022) + (this.sim.boatVx / 320) * 0.032;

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

      if (meta.lantern) {
        const lx = x0 + meta.lantern.center.u * drawW;
        const ly = y0 + meta.lantern.center.v * drawH;
        const pulse = 0.82 + 0.18 * Math.sin(t * (this.sim.leviathanPass ? 7.5 : 3.8));
        const halo = ctx.createRadialGradient(lx, ly, 3, lx, ly, 46 * pulse);
        halo.addColorStop(0, meta.lantern.glowColor || 'rgba(255, 196, 108, 0.72)');
        halo.addColorStop(1, 'rgba(255, 160, 70, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(lx, ly, 46 * pulse, 0, Math.PI * 2);
        ctx.fill();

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
        }
      }

      ctx.drawImage(img, x0, y0, drawW, drawH);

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
      ctx.fillStyle = boatLevel === 0 ? '#5c4632' : '#2d2420';
      ctx.beginPath();
      ctx.roundRect(-86, -8, 172, 18, 8);
      ctx.fill();
      ctx.strokeStyle = '#8b6d4c';
      ctx.lineWidth = 2;
      ctx.stroke();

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
    }

    // 实时动态弯曲鱼竿（搏鱼 UI 已彻底移开，全程无遮挡展示弯竿张力！）
    const bend =
      this.sim.phase === 'FIGHT'
        ? 24 + (this.sim.fightTension / 100) * 62
        : this.sim.phase === 'BITE'
          ? 30
          : 6;

    const rodTipLocalX = Math.max(148, rodBaseX + 104) - bend * 0.42;
    const rodTipLocalY = Math.min(-104, rodBaseY - 76) + bend * 1.18;

    ctx.strokeStyle = displayRod.level >= 5 ? '#f2c766' : displayRod.level >= 2 ? '#d9a452' : '#4a3520';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rodBaseX, rodBaseY);
    ctx.quadraticCurveTo((rodBaseX + rodTipLocalX) * 0.56, rodTipLocalY - 8, rodTipLocalX, rodTipLocalY);
    ctx.stroke();

    this.rodTipWorldX = boatX + dir * rodTipLocalX;
    this.rodTipWorldY = boatY + rodTipLocalY;
    ctx.restore();

    if (this.sim.phase === 'IDLE') {
      const dropX = this.sim.getCastDropX();
      const inSpot = this.sim.isDropInHotspot(dropX);
      ctx.save();
      ctx.strokeStyle = inSpot ? 'rgba(201, 164, 92, 0.78)' : 'rgba(243, 233, 210, 0.34)';
      ctx.lineWidth = inSpot ? 2.2 : 1.5;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      ctx.moveTo(this.rodTipWorldX, this.rodTipWorldY);
      ctx.lineTo(dropX, WATER_SURFACE_Y + 60);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = inSpot ? ART_PALETTE.bronzeGold : 'rgba(243, 233, 210, 0.5)';
      ctx.lineWidth = inSpot ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.ellipse(dropX, WATER_SURFACE_Y + 2, inSpot ? 22 : 15, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * 鱼群绘制：
   * - 凡品始终清晰可见；
   * - 尚未收入山海鱼谱的灵品/奇珍/领主/神兽/秘珍，在水下呈现墨青 Alpha 剪影 + 偶发鳞光/金眸；
   * - 搏鱼中或已点亮图鉴的鱼清晰展现精绘细节。
   */
  drawSwimmers(ctx, water, t) {
    const maxD = water.maxDepth;
    const camX = this.sim.cameraX;
    const codex = this.sm.state.codex || {};

    for (const sw of this.sim.swimmers) {
      if (sw.x < camX - 150 || sw.x > camX + STAGE_W + 150) continue;

      const y = depthToY(sw.depth, maxD);
      const sp = sw.species;
      const variant = sw.variant || 'normal';
      const isVar = isSpecialVariant(variant);
      const varMeta = isVar ? getVariantMeta(variant) : null;
      const isSecret = sp.rarity === 'secret';
      const isMythic = sp.rarity === 'mythic';
      const isBoss = sp.rarity === 'boss' || isMythic;
      const isRare = sp.rarity === 'rare';
      const isActiveFight = this.sim.phase === 'FIGHT' && sw === this.sim.activeSwimmer;
      const depthRatio = Math.max(0, Math.min(1, sw.depth / maxD));
      const isUndiscoveredSpecies = sp.rarity !== 'common' && !codex[sp.id] && !isActiveFight;
      // 未发现的异变也保留水下剪影悬念，仅透出一缕克制的异变灵韵，首次捕获后才在水下展露真容
      const isUndiscoveredVariant = isVar && !this.sm.hasVariantRecord(sp.id, variant) && !isActiveFight;
      const isUndiscoveredMystery = isUndiscoveredSpecies || isUndiscoveredVariant;

      ctx.save();
      ctx.translate(sw.x, y);
      ctx.scale(sw.dir, 1);

      // 灵气光晕（未发现异变/稀有鱼透出克制征兆，保留悬念）
      if (isVar || isSecret || isBoss || isRare || (isActiveFight && this.sim.fishIntent === 'EXHAUSTED')) {
        const pulse = 0.65 + 0.35 * Math.sin(t * (isSecret ? 5.0 : isVar ? 4.0 : isMythic ? 4.4 : 3.2));
        const auraR = sp.sizePx * (isSecret || isMythic || variant === 'dragon' ? 1.55 : 1.32);
        const aura = ctx.createRadialGradient(0, 0, sp.sizePx * 0.15, 0, 0, auraR);
        const dimMul = isUndiscoveredMystery ? 0.62 : 1.0;
        const col =
          isActiveFight && this.sim.fishIntent === 'EXHAUSTED'
            ? `rgba(138, 191, 190, ${0.46 * pulse})`
            : isVar && varMeta?.glowColor
              ? varMeta.glowColor
              : isSecret
                ? `rgba(180, 148, 224, ${0.44 * pulse * dimMul})`
                : isMythic
                  ? `rgba(201, 164, 92, ${0.44 * pulse * dimMul})`
                  : isBoss
                    ? `rgba(201, 164, 92, ${0.32 * pulse * dimMul})`
                    : `rgba(138, 191, 190, ${0.22 * pulse * dimMul})`;
        aura.addColorStop(0, col);
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();

        if (isSecret && !perfProfile.lowPower) {
          ctx.fillStyle = `rgba(232, 214, 255, ${0.72 * pulse})`;
          for (let k = 0; k < 3; k++) {
            const ang = t * 2.4 + (k * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * sp.sizePx * 0.85, Math.sin(ang) * sp.sizePx * 0.42, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      const fishAsset = isVar ? getVariantFishAsset(sp.id, variant) : getFishAsset(sp.id);
      if (fishAsset) {
        const { img, meta } = fishAsset;
        const natW = img.naturalWidth || img.width || 1;
        const natH = img.naturalHeight || img.height || 1;
        const drawW = sp.sizePx * (meta.scaleMul || 2.35);
        const drawH = drawW * (natH / natW);

        if (isUndiscoveredMystery) {
          const silTint =
            variant === 'dragon'
              ? '#2a1214'
              : variant === 'moon'
                ? '#10243b'
                : variant === 'ink'
                  ? '#090e11'
                  : isSecret
                    ? '#18142b'
                    : '#0b222a';
          const silCanvas = getFishSilhouetteCanvas(sp.id, silTint);
          if (silCanvas) {
            ctx.save();
            ctx.globalAlpha = Math.max(0.68, 0.88 - depthRatio * 0.18);
            this.drawAnimatedFishSprite(ctx, silCanvas, drawW, drawH, sw.tailPhase, { depthDim: 0 });

            // 未发现鱼种/异变：偶发一闪而过的异彩鳞光，制造悬念
            const glint = Math.sin(t * 2.5 + (sw.glintSeed || 0));
            if (glint > (isVar ? 0.52 : 0.78)) {
              const ga = (glint - (isVar ? 0.52 : 0.78)) / (isVar ? 0.48 : 0.22);
              this.drawDiamondStar(
                ctx,
                drawW * 0.08,
                -drawH * 0.08,
                (isVar ? 6.4 : 5.5) * ga,
                isVar ? varMeta.auraAccent : isSecret ? '#C8DDE5' : ART_PALETTE.bronzeGold
              );
            }
            if (isBoss || isSecret || variant === 'dragon' || variant === 'moon') {
              const eyeAlpha = 0.58 + 0.4 * Math.sin(t * 3.6 + (sw.glintSeed || 0));
              ctx.fillStyle =
                variant === 'moon'
                  ? `rgba(196, 232, 255, ${eyeAlpha})`
                  : isSecret
                    ? `rgba(216, 188, 255, ${eyeAlpha})`
                    : `rgba(245, 206, 118, ${eyeAlpha})`;
              ctx.beginPath();
              ctx.arc(drawW * 0.31, -drawH * 0.06, 2.8, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          } else {
            this.drawAnimatedFishSprite(ctx, img, drawW, drawH, sw.tailPhase, {
              depthDim: depthRatio * 0.36,
            });
          }
        } else {
          if (isVar) {
            drawVariantSwimEffects(ctx, variant, drawW, drawH, t, {
              seed: sw.glintSeed || 0,
              weatherId: this.sim.weather?.id || 'sunny',
              subtle: false,
            });
          }
          this.drawAnimatedFishSprite(ctx, img, drawW, drawH, sw.tailPhase, {
            depthDim: isActiveFight ? 0 : depthRatio * 0.34,
            intentTint:
              isActiveFight && (this.sim.fishIntent === 'SURGE' || this.sim.fishIntent === 'TELEGRAPH')
                ? this.sim.fishIntent
                : null,
          });
        }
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
          depthDim: isActiveFight ? 0 : isUndiscoveredMystery ? 0.85 : depthRatio * 0.4,
        });
      }

      ctx.restore();
    }
  }

  drawAnimatedFishSprite(ctx, img, drawW, drawH, tailPhase, { depthDim = 0, intentTint = null } = {}) {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const slices = perfProfile.lowPower ? 6 : 10;
    const sw = srcW / slices;
    const sh = srcH;
    const dw = drawW / slices;
    const xStart = -drawW * 0.5;
    const yStart = -drawH * 0.5;

    ctx.save();
    if (perfProfile.enableGlowBlur) {
      if (intentTint === 'SURGE') {
        ctx.shadowColor = 'rgba(182, 61, 49, 0.95)';
        ctx.shadowBlur = 18;
      } else if (intentTint === 'TELEGRAPH') {
        ctx.shadowColor = 'rgba(201, 164, 92, 0.92)';
        ctx.shadowBlur = 14;
      }
    }

    if (depthDim > 0) {
      ctx.globalAlpha = Math.max(0.76, 1 - depthDim * 0.42);
    }

    for (let i = 0; i < slices; i++) {
      const tailFactor = 1 - i / (slices - 1);
      const waveY = Math.sin(tailPhase - tailFactor * 3.4) * (tailFactor * tailFactor) * drawH * 0.14;
      ctx.drawImage(
        img,
        i * sw,
        0,
        sw + 0.8,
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

    let lineColor = 'rgba(243, 233, 210, 0.82)';
    let lineW = 2;
    if (this.sim.phase === 'FIGHT') {
      if (this.sim.fishIntent === 'EXHAUSTED') {
        lineColor = '#8ABFBE';
        lineW = 2.8;
      } else if (this.sim.fightTension > 76) {
        lineColor = '#D9483B';
        lineW = 3.4;
      } else if (this.sim.fightTension > 48) {
        lineColor = '#C9A45C';
        lineW = 2.6;
      } else {
        lineColor = '#58C9B9';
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

    // 国风朱砂浮漂
    const bobX = tipX + (hx - tipX) * ((WATER_SURFACE_Y - tipY) / Math.max(10, hy - tipY));
    const bobDip = this.sim.phase === 'BITE' ? 10 + Math.sin(t * 32) * 5 : Math.sin(t * 4) * 2;
    ctx.fillStyle = ART_PALETTE.vermilion;
    ctx.beginPath();
    ctx.ellipse(bobX, WATER_SURFACE_Y + bobDip, 6, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ART_PALETTE.xuanPaper;
    ctx.beginPath();
    ctx.arc(bobX, WATER_SURFACE_Y + bobDip - 4, 4, 0, Math.PI * 2);
    ctx.fill();

    // 水下鱼饵光晕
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

    // 水深胶囊（墨青底保障高对比）
    ctx.fillStyle = 'rgba(16, 43, 50, 0.86)';
    ctx.strokeStyle = 'rgba(201, 164, 92, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(hx + 16, hy - 14, 78, 26, 13);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ART_PALETTE.xuanPaper;
    ctx.font = '600 15px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${this.sim.hookDepth.toFixed(1)}m`, hx + 55, hy + 4);

    if (this.sim.weedTangled) {
      ctx.fillStyle = 'rgba(201, 164, 92, 0.94)';
      ctx.beginPath();
      ctx.roundRect(hx - 68, hy - 48, 136, 28, 12);
      ctx.fill();
      ctx.fillStyle = '#102B32';
      ctx.font = '700 15px "PingFang SC", sans-serif';
      ctx.fillText('水草缠绕 · 点按抖落', hx, hy - 29);
    }

    if (this.sim.phase === 'BITE') {
      const pulse = 1 + Math.sin(t * 24) * 0.08;
      const inPerfect = this.sim.biteElapsed <= 0.65;
      ctx.save();
      ctx.translate(hx, hy - 58);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = inPerfect ? '#C9902E' : ART_PALETTE.vermilion;
      ctx.beginPath();
      ctx.roundRect(-96, -23, 192, 44, 22);
      ctx.fill();
      ctx.strokeStyle = ART_PALETTE.xuanPaper;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = '#FFF9EB';
      ctx.font = '700 20px "Songti SC", "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText(inPerfect ? '咬钩 · 速提暴击' : '咬钩 · 快提竿', 0, 7);
      ctx.restore();
    }

    ctx.restore();
  }

  drawParticlesRipplesAndPopups(ctx) {
    ctx.save();
    for (const rp of this.sim.ripples) {
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = Math.max(0, rp.alpha);
      ctx.lineWidth = 2.4;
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
    ctx.font = '700 19px "Songti SC", "PingFang SC", serif';
    ctx.textAlign = 'center';
    for (const pop of this.sim.popups) {
      ctx.globalAlpha = Math.max(0, Math.min(1, (pop.life / pop.maxLife) * 1.4));
      ctx.fillStyle = 'rgba(10, 22, 28, 0.85)';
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
      this.sim.phase === 'IDLE' ? WATER_SURFACE_Y + 120 : depthToY(this.sim.hookDepth, water.maxDepth);

    ctx.save();
    const fogGrad = ctx.createRadialGradient(hxScreen, hy, 80, hxScreen, hy, 315);
    fogGrad.addColorStop(0, 'rgba(5, 10, 18, 0)');
    fogGrad.addColorStop(0.75, 'rgba(5, 10, 18, 0.36)');
    fogGrad.addColorStop(1, 'rgba(4, 8, 14, 0.58)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, WATER_SURFACE_Y + 50, STAGE_W, WATER_BOTTOM_Y - WATER_SURFACE_Y);
    ctx.restore();
  }

  /**
   * 水深标尺：遵循 art/README.md —— 浅层水深文字加半透明墨青底 (#102B32)，
   * 保证在青绿浅波与动态焦散上始终清晰易辨。
   */
  drawDepthLabels(ctx, water) {
    const maxD = water.maxDepth;
    ctx.save();
    for (let i = 0; i < water.layers.length; i++) {
      const layer = water.layers[i];
      const yTop = depthToY(layer.minM, maxD);
      if (i > 0) {
        ctx.strokeStyle = 'rgba(243, 233, 210, 0.16)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([8, 10]);
        ctx.beginPath();
        ctx.moveTo(22, yTop);
        ctx.lineTo(STAGE_W - 22, yTop);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 墨青半透明圆角胶囊底
      ctx.fillStyle = i === 0 ? 'rgba(16, 43, 50, 0.72)' : 'rgba(16, 43, 50, 0.56)';
      ctx.strokeStyle = 'rgba(201, 164, 92, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(18, yTop + 10, 108, 44, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 18px "Songti SC", "PingFang SC", serif';
      ctx.fillStyle = 'rgba(243, 233, 210, 0.92)';
      ctx.textAlign = 'left';
      ctx.fillText(layer.name, 28, yTop + 31);
      ctx.font = '500 13px "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(138, 191, 190, 0.88)';
      ctx.fillText(`${layer.minM}-${layer.maxM}m`, 28, yTop + 48);
    }
    ctx.restore();
  }

  drawPanoramaBar(ctx, water) {
    const barW = 240;
    const barH = 14;
    const bx = 24;
    const by = 132;

    ctx.save();
    ctx.fillStyle = 'rgba(16, 43, 50, 0.76)';
    ctx.strokeStyle = 'rgba(201, 164, 92, 0.44)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 7);
    ctx.fill();
    ctx.stroke();

    const viewX = bx + (this.sim.cameraX / WORLD_W) * barW;
    const viewW = (STAGE_W / WORLD_W) * barW;
    ctx.fillStyle = 'rgba(138, 191, 190, 0.26)';
    ctx.beginPath();
    ctx.roundRect(viewX, by + 2, viewW, barH - 4, 5);
    ctx.fill();

    const hsX = bx + (this.sim.hotspot.x / WORLD_W) * barW;
    ctx.fillStyle = ART_PALETTE.bronzeGold;
    ctx.beginPath();
    ctx.arc(hsX, by + barH / 2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    const bPos = bx + (this.sim.boatX / WORLD_W) * barW;
    ctx.fillStyle = ART_PALETTE.xuanPaper;
    ctx.beginPath();
    ctx.arc(bPos, by + barH / 2, 3.8, 0, Math.PI * 2);
    ctx.fill();

    const hsScreenX = this.sim.hotspot.x - this.sim.cameraX;
    if (this.sim.phase === 'IDLE' && (hsScreenX < 30 || hsScreenX > STAGE_W - 30)) {
      const goRight = hsScreenX > STAGE_W - 30;
      const ax = goRight ? STAGE_W - 92 : 92;
      const ay = WATER_SURFACE_Y - 22;
      ctx.fillStyle = 'rgba(16, 43, 50, 0.86)';
      ctx.strokeStyle = 'rgba(201, 164, 92, 0.78)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(ax - 70, ay - 15, 140, 30, 15);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ART_PALETTE.xuanPaper;
      ctx.font = '700 15px "Songti SC", "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText(goRight ? '鱼窝在右侧 ›' : '‹ 鱼窝在左侧', ax, ay + 5);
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
      // 夜晚仅柔和调色，不压暗下方水深提示与操作信息
      ctx.globalAlpha = 0.36;
      ctx.fillRect(0, WATER_SURFACE_Y + 4, STAGE_W, WATER_BOTTOM_Y - WATER_SURFACE_Y);
      ctx.globalAlpha = 1;
    }

    if (w.id === 'rain') {
      const dropCount = perfProfile.lowPower ? 18 : 34;
      ctx.strokeStyle = 'rgba(220, 240, 244, 0.36)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < dropCount; i++) {
        const rx = ((i * 73 + t * 140) % (STAGE_W + 80)) - 40;
        const ry = (i * 59 + t * 520) % (WATER_SURFACE_Y + 12);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 6, ry + 18);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(225, 245, 244, 0.34)';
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
      const starCount = perfProfile.lowPower ? 16 : 30;
      for (let i = 0; i < starCount; i++) {
        const sx = (i * 119 + 30) % STAGE_W;
        const sy = 22 + ((i * 67) % 185);
        const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 2.8 + i * 1.3));
        ctx.fillStyle = `rgba(243, 233, 210, ${tw * 0.72})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1 + (i % 2) * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawDangerVignette(ctx, t) {
    if (this.sim.phase !== 'FIGHT' || this.sim.fightTension < 78) return;
    const severity = Math.min(1, (this.sim.fightTension - 78) / 22);
    const pulse = 0.65 + 0.35 * Math.sin(t * 18);
    const alpha = severity * pulse * 0.44;

    ctx.save();
    const grad = ctx.createRadialGradient(
      STAGE_W / 2,
      STAGE_H / 2,
      STAGE_W * 0.28,
      STAGE_W / 2,
      STAGE_H / 2,
      STAGE_H * 0.62
    );
    grad.addColorStop(0, 'rgba(182, 61, 49, 0)');
    grad.addColorStop(1, `rgba(182, 61, 49, ${alpha})`);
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
    ctx.fillStyle = 'rgba(16, 43, 50, 0.66)';
    ctx.strokeStyle = 'rgba(201, 164, 92, 0.62)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ox - trackHalf - 16, oy - 20, (trackHalf + 16) * 2, 40, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(243, 233, 210, 0.65)';
    ctx.font = '700 18px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('‹', ox - trackHalf + 4, oy);
    ctx.fillText('›', ox + trackHalf - 4, oy);

    if (Math.abs(kx - ox) > 4) {
      ctx.strokeStyle = 'rgba(201, 164, 92, 0.78)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(kx, oy);
      ctx.stroke();
    }

    ctx.fillStyle = ART_PALETTE.bronzeGold;
    ctx.strokeStyle = ART_PALETTE.xuanPaper;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(kx, oy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawPhaseHint(ctx, t) {
    const a = 0.56 + 0.28 * Math.sin(t * 3);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '600 16px "Songti SC", "PingFang SC", serif';
    if (this.sim.phase === 'IDLE' && !this.sim.hasMovedBoatEver) {
      ctx.fillStyle = `rgba(16, 43, 50, ${a * 0.78})`;
      ctx.beginPath();
      ctx.roundRect(STAGE_W / 2 - 178, WATER_SURFACE_Y + 20, 356, 30, 15);
      ctx.fill();
      ctx.fillStyle = `rgba(243, 233, 210, ${Math.min(1, a + 0.15)})`;
      ctx.fillText('‹ 按住江面左右滑动移舟 · 点底轮抛竿 ›', STAGE_W / 2, WATER_SURFACE_Y + 41);
    } else if (this.sim.phase === 'SINKING' && this.sim.castsThisSession <= 1) {
      ctx.fillStyle = `rgba(16, 43, 50, ${a * 0.78})`;
      ctx.beginPath();
      ctx.roundRect(STAGE_W / 2 - 176, WATER_SURFACE_Y + 18, 352, 30, 15);
      ctx.fill();
      ctx.fillStyle = `rgba(243, 233, 210, ${Math.min(1, a + 0.15)})`;
      ctx.fillText('‹ 左右轻滑微操鱼钩 · 避杂鱼 / 捞宝匣 ›', STAGE_W / 2, WATER_SURFACE_Y + 39);
    }
    ctx.restore();
  }

  /**
   * 零遮挡搏鱼 HUD：
   * - 渔翁、竹筏与弯曲鱼竿全程 100% 露出；
   * - 拉近进度移至屏幕右侧竖向玉尺刻度；
   * - 鱼的状态短提示轻浮于鱼/鱼钩上方；
   * - 鱼线张力由底部圆形收线轮外围 SVG 圆环实时展示。
   */
  drawFightHudNonBlocking(ctx, water, t) {
    if (this.sim.phase !== 'FIGHT' || !this.sim.fightFish) return;

    const intent = this.sim.fishIntent;
    const progress = Math.max(0, Math.min(100, this.sim.fightProgress));

    // 1. 右侧竖向玉尺：拉近进度（水面在上，渊底在下）
    const rx = STAGE_W - 36;
    const topY = WATER_SURFACE_Y + 56;
    const barH = 380;
    const barW = 14;
    const fillH = Math.max(8, (barH * progress) / 100);
    const markerY = topY + barH - fillH;

    ctx.save();
    // 玉尺外框
    ctx.fillStyle = 'rgba(16, 43, 50, 0.84)';
    ctx.strokeStyle =
      intent === 'SURGE'
        ? '#D9483B'
        : intent === 'EXHAUSTED'
          ? '#8ABFBE'
          : 'rgba(201, 164, 92, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(rx - barW / 2 - 4, topY - 12, barW + 8, barH + 24, 12);
    ctx.fill();
    ctx.stroke();

    // 刻度轨
    ctx.fillStyle = 'rgba(243, 233, 210, 0.14)';
    ctx.beginPath();
    ctx.roundRect(rx - barW / 2, topY, barW, barH, 7);
    ctx.fill();

    // 进度填充（自下而上，仿佛把鱼拉向水面）
    const pGrad = ctx.createLinearGradient(rx, topY + barH, rx, topY);
    pGrad.addColorStop(0, ART_PALETTE.jade);
    pGrad.addColorStop(1, intent === 'EXHAUSTED' ? '#A6F2E4' : ART_PALETTE.bronzeGold);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.roundRect(rx - barW / 2, markerY, barW, fillH, 7);
    ctx.fill();

    // 玉尺细刻度
    ctx.strokeStyle = 'rgba(16, 43, 50, 0.55)';
    ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) {
      const ty = topY + (barH * k) / 4;
      ctx.beginPath();
      ctx.moveTo(rx - barW / 2, ty);
      ctx.lineTo(rx + barW / 2, ty);
      ctx.stroke();
    }

    // 随进度上浮的小鱼玉标
    ctx.fillStyle = ART_PALETTE.xuanPaper;
    ctx.strokeStyle = ART_PALETTE.bronzeGold;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(rx, markerY, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 顶部“水面”微标签与百分比
    ctx.fillStyle = 'rgba(16, 43, 50, 0.86)';
    ctx.strokeStyle = 'rgba(201, 164, 92, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(rx - 28, topY - 46, 56, 26, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ART_PALETTE.xuanPaper;
    ctx.font = '700 14px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(progress)}%`, rx, topY - 33);

    // 2. 鱼上方轻量状态短提示（始终位于水面下方，绝不遮挡船与弯竿）
    const fishScreenX = Math.max(138, Math.min(STAGE_W - 148, this.sim.hookX - this.sim.cameraX));
    const fishScreenY = Math.max(
      WATER_SURFACE_Y + 46,
      Math.min(WATER_BOTTOM_Y - 60, depthToY(this.sim.hookDepth, water.maxDepth) - 62)
    );

    let shortTip = '平静 · 按住收线';
    let pillFill = 'rgba(16, 43, 50, 0.86)';
    let pillBorder = ART_PALETTE.jade;
    if (intent === 'TELEGRAPH') {
      shortTip = '蓄力将冲 · 准备松手';
      pillFill = 'rgba(148, 102, 32, 0.92)';
      pillBorder = '#F3E9D2';
    } else if (intent === 'SURGE') {
      shortTip = '红光狂飙 · 松手泄力';
      pillFill = 'rgba(182, 61, 49, 0.94)';
      pillBorder = '#F3E9D2';
    } else if (intent === 'EXHAUSTED') {
      shortTip = '力竭喘息 · 双倍猛收';
      pillFill = 'rgba(40, 124, 114, 0.94)';
      pillBorder = '#C9A45C';
    }

    const shakeX = intent === 'TELEGRAPH' || intent === 'SURGE' ? Math.sin(t * 42) * 3.5 : 0;
    ctx.fillStyle = pillFill;
    ctx.strokeStyle = pillBorder;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(fishScreenX - 102 + shakeX, fishScreenY - 19, 204, 36, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFF9EB';
    ctx.font = '700 17px "Songti SC", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortTip, fishScreenX + shakeX, fishScreenY - 1);

    ctx.restore();
  }

  /**
   * 古代博物志风格鱼获展示：
   * 清晰区分普通捕获、首次捕获（「初获」朱砂印）、稀有捕获（流光水墨）与纪录突破（「破纪」印）。
   */
  drawResultBanner(ctx, t) {
    if (this.sim.phase !== 'RESULT' || !this.sim.lastResult) return;
    const res = this.sim.lastResult;
    const cx = STAGE_W / 2;
    const elapsed = this.sim.resultElapsed || 0;
    const enter = Math.min(1, elapsed / 0.24);
    const ease = 1 - Math.pow(1 - enter, 3);

    ctx.save();
    if (res.type === 'CAUGHT') {
      const sp = res.species;
      const meta = RARITY_META[sp.rarity] || RARITY_META.common;
      const variant = res.variant || res.catchItem?.variant || 'normal';
      const isVar = isSpecialVariant(variant);
      const varMeta = isVar ? getVariantMeta(variant) : null;
      const isRare = Boolean(res.isRareTier);
      const isSecret = sp.rarity === 'secret';
      const isMythic = sp.rarity === 'mythic' || sp.rarity === 'boss';
      const cardW = STAGE_W - 108;
      const cardH = 424;
      const x = (STAGE_W - cardW) / 2;
      const y = 304 + (1 - ease) * 26;

      // 异变专属出水演出优先，其次稀有/首次流光
      if (isVar) {
        drawVariantRevealStage(ctx, variant, cx, y + 165, STAGE_W, STAGE_H, elapsed);
      } else if (isRare || res.isNewSpecies) {
        ctx.fillStyle = `rgba(10, 24, 30, ${0.42 * ease})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);

        const haloColor = isSecret
          ? 'rgba(118, 100, 157, 0.34)'
          : isMythic
            ? 'rgba(201, 164, 92, 0.36)'
            : 'rgba(40, 124, 114, 0.28)';
        const bgHalo = ctx.createRadialGradient(cx, y + 165, 24, cx, y + 165, 310);
        bgHalo.addColorStop(0, haloColor);
        bgHalo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bgHalo;
        ctx.fillRect(0, y - 90, STAGE_W, cardH + 180);
      }

      ctx.globalAlpha = ease;

      // 宣纸卷轴底色
      const paperGrad = ctx.createLinearGradient(x, y, x, y + cardH);
      paperGrad.addColorStop(0, '#F7EFE0');
      paperGrad.addColorStop(0.5, '#F3E9D2');
      paperGrad.addColorStop(1, '#E7D9BC');
      ctx.fillStyle = paperGrad;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 16);
      ctx.fill();

      // 外框与内描金古籍双线框
      ctx.strokeStyle = isVar
        ? varMeta.sealColor || ART_PALETTE.bronzeGold
        : isSecret
          ? ART_PALETTE.abyssPurple
          : isRare
            ? ART_PALETTE.bronzeGold
            : ART_PALETTE.inkCyan;
      ctx.lineWidth = isVar || isRare ? 3.5 : 2.5;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(16, 43, 50, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x + 11, y + 11, cardW - 22, cardH - 22, 10);
      ctx.stroke();

      // 顶部栏：异变形态、品质与捕获水域（博物志眉题）
      ctx.fillStyle = isVar
        ? varMeta.sealColor || '#9A6D22'
        : isSecret
          ? ART_PALETTE.abyssPurple
          : isRare
            ? '#9A6D22'
            : ART_PALETTE.jade;
      ctx.font = '700 17px "Songti SC", "STSong", serif';
      ctx.textAlign = 'center';
      const headerLabel = isVar
        ? `山海异珍 · ${varMeta.name} · ${meta.label} · ${res.waterName || ''}`
        : `山海博物志 · ${meta.label} · ${res.waterName || ''}`;
      ctx.fillText(headerLabel, cx, y + 42);

      // 细墨分隔线
      ctx.strokeStyle = 'rgba(16, 43, 50, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 48, y + 56);
      ctx.lineTo(x + cardW - 48, y + 56);
      ctx.stroke();

      // 中央鱼图衬底（淡青绿/异变主题水墨晕染圆）
      const inkDisc = ctx.createRadialGradient(cx, y + 136, 12, cx, y + 136, 120);
      inkDisc.addColorStop(
        0,
        isVar
          ? varMeta.glowColor || 'rgba(201, 164, 92, 0.28)'
          : isSecret
            ? 'rgba(118, 100, 157, 0.22)'
            : isRare
              ? 'rgba(201, 164, 92, 0.26)'
              : 'rgba(40, 124, 114, 0.16)'
      );
      inkDisc.addColorStop(1, 'rgba(40, 124, 114, 0)');
      ctx.fillStyle = inkDisc;
      ctx.beginPath();
      ctx.arc(cx, y + 136, 120, 0, Math.PI * 2);
      ctx.fill();

      // 绘制鱼类精绘（优先 V3 专属四色鲤，无则离屏程序化异变）
      ctx.save();
      ctx.translate(cx, y + 136);
      const caughtAsset = isVar ? getVariantFishAsset(sp.id, variant) : getFishAsset(sp.id);
      if (caughtAsset) {
        const { img } = caughtAsset;
        const maxW = 290;
        const maxH = 132;
        const natW = img.naturalWidth || img.width || 1;
        const natH = img.naturalHeight || img.height || 1;
        const ratio = natW / natH;
        let dw = maxW;
        let dh = dw / ratio;
        if (dh > maxH) {
          dh = maxH;
          dw = dh * ratio;
        }
        if (isVar) {
          drawVariantSwimEffects(ctx, variant, dw, dh, t, {
            seed: 1.7,
            weatherId: this.sim.weather?.id || 'sunny',
            subtle: true,
          });
        }
        this.drawAnimatedFishSprite(ctx, img, dw, dh, t * 4.0, { depthDim: 0 });
      } else {
        const fitScale = Math.min(2.1, 110 / Math.max(28, sp.sizePx));
        drawRealisticFish(ctx, sp, { scale: fitScale, tailPhase: t * 5.0, time: t, detail: 'closeup' });
      }
      ctx.restore();

      // 专属印章：异变鱼盖专属形态篆印（墨染/金鳞/月华/龙纹）；若同时首获异珍则左上附朱砂「首获」小印
      if (isVar) {
        this.drawVermilionSeal(
          ctx,
          x + cardW - 62,
          y + 88,
          varMeta.sealText,
          elapsed,
          0.2,
          varMeta.sealColor || ART_PALETTE.vermilion
        );
        if (res.isNewVariant) {
          this.drawVermilionSeal(ctx, x + 62, y + 88, '首珍', elapsed, 0.32, ART_PALETTE.vermilion);
        }
      } else if (res.isNewSpecies) {
        this.drawVermilionSeal(ctx, x + cardW - 62, y + 86, '初获', elapsed, 0.22, ART_PALETTE.vermilion);
      } else if (res.isRecordBreak) {
        this.drawVermilionSeal(ctx, x + cardW - 62, y + 86, '破纪', elapsed, 0.22, '#9E3828');
      }

      // 鱼名（异变时前缀形态名）
      ctx.fillStyle = ART_PALETTE.inkCyan;
      ctx.font = '700 34px "Ma Shan Zheng", "Kaiti SC", "Songti SC", "STSong", serif';
      ctx.textAlign = 'center';
      ctx.fillText(isVar ? `${varMeta.name} · ${sp.name}` : sp.name, cx, y + 236);

      // 古韵小传
      ctx.fillStyle = 'rgba(16, 43, 50, 0.78)';
      ctx.font = '500 16px "Songti SC", "STSong", "PingFang SC", serif';
      this.drawWrappedText(ctx, isVar ? `${varMeta.loreHint}${sp.lore || ''}` : sp.lore || '', cx, y + 266, cardW - 84, 23, 2);

      // 斤两 · 星级 · 估价
      const stars = '★'.repeat(res.catchItem.stars) + '☆'.repeat(3 - res.catchItem.stars);
      ctx.fillStyle = '#8F5B16';
      ctx.font = '700 22px "Songti SC", "PingFang SC", serif';
      ctx.fillText(`${res.catchItem.weight} 斤   ${stars}   估价 ${res.catchItem.price} 文`, cx, y + 332);

      // 纪录突破 / 异珍录 / 鱼谱进度小行
      ctx.font = '600 15px "PingFang SC", sans-serif';
      let subLine = `${res.waterName || ''}鱼谱 ${res.waterCodexCaught || 1}/${res.waterCodexTotal || 7}`;
      if (res.isNewVariant) {
        subLine = `首获山海异珍（已自动开启保护）  ｜  ${subLine}`;
        ctx.fillStyle = ART_PALETTE.vermilion;
      } else if (isVar) {
        subLine = `山海异珍 · 已自动受保护  ｜  ${subLine}`;
        ctx.fillStyle = varMeta.sealColor || '#9A6D22';
      } else if (res.isNewSpecies) {
        subLine = `初入图鉴  ｜  ${subLine}`;
        ctx.fillStyle = ART_PALETTE.vermilion;
      } else if (res.isRecordBreak && res.previousMaxWeight > 0) {
        const diff = (res.catchItem.weight - res.previousMaxWeight).toFixed(2);
        subLine = `超越旧纪 +${diff} 斤  ｜  ${subLine}`;
        ctx.fillStyle = '#9A6D22';
      } else {
        ctx.fillStyle = ART_PALETTE.jade;
      }
      ctx.fillText(subLine, cx, y + 364);

      // 底部入袋状态与快捷提示
      ctx.fillStyle = 'rgba(16, 43, 50, 0.68)';
      ctx.font = '500 15px "PingFang SC", sans-serif';
      ctx.fillText(
        res.storedInBackpack
          ? isVar
            ? '已受保护存入鱼护 · 可收入青溪别院观赏'
            : '已收入随身鱼护 · 轻点抛竿即刻再钓'
          : `鱼护已满 · 就地放归换得 ${res.autoSoldGold} 文`,
        cx,
        y + 396
      );
    } else if (res.type === 'SNAPPED') {
      const y = 396;
      ctx.fillStyle = 'rgba(16, 43, 50, 0.94)';
      ctx.beginPath();
      ctx.roundRect(74, y, STAGE_W - 148, 204, 20);
      ctx.fill();
      ctx.strokeStyle = ART_PALETTE.vermilion;
      ctx.lineWidth = 2.8;
      ctx.stroke();
      ctx.fillStyle = '#E87366';
      ctx.font = '700 29px "Songti SC", "STSong", serif';
      ctx.textAlign = 'center';
      ctx.fillText('张力过载 · 鱼线绷断', cx, y + 68);
      ctx.fillStyle = ART_PALETTE.xuanPaper;
      ctx.font = '500 18px "PingFang SC", sans-serif';
      ctx.fillText(`${res.species.name}挣脱潜回深渊（红光时松手泄力）`, cx, y + 118);
      ctx.fillStyle = ART_PALETTE.bronzeGold;
      ctx.fillText(`剩余鱼线耐久：${res.remainingDura}`, cx, y + 160);
    } else {
      const y = 396;
      ctx.fillStyle = 'rgba(16, 43, 50, 0.94)';
      ctx.beginPath();
      ctx.roundRect(74, y, STAGE_W - 148, 204, 20);
      ctx.fill();
      ctx.strokeStyle = ART_PALETTE.skyCyan;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = ART_PALETTE.xuanPaper;
      ctx.font = '700 26px "Songti SC", "STSong", serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        res.reason === 'TIMEOUT' ? '搏斗过久 · 鱼儿磨松鱼钩潜逃' : '鱼儿脱钩游远了',
        cx,
        y + 78
      );
      ctx.fillStyle = ART_PALETTE.skyCyan;
      ctx.font = '500 18px "PingFang SC", sans-serif';
      ctx.fillText(
        res.reason === 'TIMEOUT'
          ? '切莫一味久拖，抓住平静与力竭期果断猛收'
          : '红光后抓住「力竭喘息」趁势猛收',
        cx,
        y + 132
      );
    }
    ctx.restore();
  }

  /** 朱砂篆印落印动画 */
  drawVermilionSeal(ctx, x, y, text, elapsed, delaySec, color) {
    const p = Math.max(0, Math.min(1, (elapsed - delaySec) / 0.18));
    if (p <= 0) return;
    const scale = 1.65 - 0.65 * (1 - Math.pow(1 - p, 3));

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.14);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(0.92, p * 1.15);

    ctx.fillStyle = 'rgba(182, 61, 49, 0.12)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-24, -24, 48, 48, 6);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(-19, -19, 38, 38);

    ctx.fillStyle = color;
    ctx.font = '700 18px "Songti SC", "STSong", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text[0] || '', 0, -8);
    ctx.fillText(text[1] || '', 0, 10);
    ctx.restore();
  }

  drawWrappedText(ctx, text, cx, startY, maxWidth, lineHeight, maxLines = 2) {
    if (!text) return;
    const chars = Array.from(text);
    const lines = [];
    let cur = '';
    for (const ch of chars) {
      const test = cur + ch;
      if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
        lines.push(cur);
        cur = ch;
        if (lines.length >= maxLines) break;
      } else {
        cur = test;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    lines.forEach((line, idx) => {
      ctx.fillText(line, cx, startY + idx * lineHeight);
    });
  }
}
