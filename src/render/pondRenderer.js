// 包 C1「青溪别院」Canvas 渲染器
// 严格遵循 art_v2/pond/README.md 推荐层级顺序：
// 底图 -> 水草 -> 鱼影 -> 真实鱼精灵 -> 水面涟漪 -> 荷花(解锁后) -> 石灯(解锁后) -> 天气与昼夜光效

import { ART_PALETTE } from '../config/artAssets.js';
import { isSpecialVariant } from '../config/variants.js';
import { perfProfile } from '../engine/perf.js';
import { drawRealisticFish } from './fishArtist.js';
import { drawVariantSwimEffects } from './variantFX.js';
import {
  getPondBackdropAsset,
  getPondLayerAsset,
  getVariantFishAsset,
} from './assetLoader.js';

export class PondRenderer {
  constructor(canvas, pondSim) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sim = pondSim;
    this.width = 941;
    this.height = 1672;

    // 星夜/暮霞庭院微萤
    this.fireflies = Array.from({ length: 14 }, (_, i) => ({
      u: 0.08 + ((i * 0.071) % 0.84),
      v: 0.14 + ((i * 0.067) % 0.72),
      r: 1.5 + (i % 3) * 0.9,
      phase: i * 1.17,
    }));
  }

  resize(cssWidth, cssHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, perfProfile.lowPower ? 1.5 : 2);
    const pw = Math.max(1, Math.round(cssWidth * dpr));
    const ph = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.width = cssWidth;
    this.height = cssHeight;
    this.dpr = dpr;
  }

  render({ pondState, weather, selectedId }) {
    const ctx = this.ctx;
    if (!ctx || !this.width || !this.height) return;

    const w = this.width;
    const h = this.height;
    const t = this.sim.time;
    const cfg = this.sim.config;
    const wthId = weather?.id || 'sunny';
    const unlocked = pondState?.unlockedDecors || {};
    const active = pondState?.activeDecors || {};

    ctx.save();
    ctx.setTransform(this.dpr || 1, 0, 0, this.dpr || 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 1. 底图 qingxi-pond.webp（完整等比铺满定位框，外溢自动裁切）
    const bg = getPondBackdropAsset();
    if (bg) {
      ctx.drawImage(bg, 0, 0, w, h);
    } else {
      const fb = ctx.createLinearGradient(0, 0, 0, h);
      fb.addColorStop(0, '#2a6c68');
      fb.addColorStop(1, ART_PALETTE.inkCyan);
      ctx.fillStyle = fb;
      ctx.fillRect(0, 0, w, h);
    }

    // 亭檐红灯笼柔和呼吸暖光（与原图左上水榭灯笼位置贴合）
    this.drawPavilionLanternGlow(ctx, w, h, t, wthId);

    // 2. 池底水草层（低透明度随活水轻摆）
    const grassLayer = cfg.layers?.find((l) => l.id === 'river_grass');
    if (grassLayer && active.river_grass !== false) {
      this.drawDecorLayer(ctx, grassLayer, w, h, {
        swayAngle: perfProfile.reducedMotion ? 0 : Math.sin(t * 1.15) * 0.028,
        floatY: 0,
      });
    }

    // 3 & 4. 鱼影与真实鱼精灵（按深度 y 由远及近排序）
    const actors = this.sim.getActorsSortedByDepth();
    for (const actor of actors) {
      this.drawPondFish(ctx, actor, w, h, t, actor.instanceId === selectedId, wthId);
    }

    // 5. 水面涟漪与柔和微光波纹
    this.drawWaterRipples(ctx, w, h, t, wthId);

    // 6. 荷花层（首次入池解锁后绽放，随水轻微漂浮）
    const lotusLayer = cfg.layers?.find((l) => l.id === 'pond_lotus');
    if (lotusLayer && unlocked.pond_lotus && active.pond_lotus !== false) {
      const floatY = perfProfile.reducedMotion ? 0 : Math.sin(t * 1.45) * 3.2;
      const sway = perfProfile.reducedMotion ? 0 : Math.sin(t * 0.95 + 0.8) * 0.018;
      this.drawDecorLayer(ctx, lotusLayer, w, h, { swayAngle: sway, floatY });
    }

    // 7. 苔石古灯层（三种不同鱼类同池解锁后点亮，带暖金呼吸光）
    const lampLayer = cfg.layers?.find((l) => l.id === 'pond_lamp');
    if (lampLayer && unlocked.pond_lamp && active.pond_lamp !== false) {
      this.drawDecorLayer(ctx, lampLayer, w, h, { swayAngle: 0, floatY: 0 });
      this.drawStoneLampGlow(ctx, lampLayer, w, h, t, wthId);
    }

    // 8. 天气与昼夜氛围层（沿用游戏现有天气系统）
    this.drawWeatherAtmosphere(ctx, w, h, t, weather);

    ctx.restore();
  }

  drawDecorLayer(ctx, layer, w, h, { swayAngle = 0, floatY = 0 } = {}) {
    const img = getPondLayerAsset(layer.id, layer.src);
    if (!img) return;
    const [u, v, widthRatio] = layer.pos;
    const drawW = w * widthRatio;
    const drawH = drawW * (img.naturalHeight / Math.max(1, img.naturalWidth));
    const anchorX = u * w;
    const anchorY = v * h + floatY;

    ctx.save();
    ctx.globalAlpha = layer.opacity ?? 1;
    ctx.translate(anchorX, anchorY);
    if (swayAngle) ctx.rotate(swayAngle);
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
    ctx.restore();
  }

  drawPavilionLanternGlow(ctx, w, h, t, wthId) {
    const lx = w * 0.438;
    const ly = h * 0.122;
    const boost = wthId === 'night' ? 1.35 : wthId === 'dusk' ? 1.15 : 0.72;
    const breath = perfProfile.reducedMotion ? 0.9 : 0.8 + 0.2 * Math.sin(t * 2.5);
    const r = w * 0.085 * breath;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, r);
    g.addColorStop(0, `rgba(255, 212, 134, ${0.42 * boost * breath})`);
    g.addColorStop(0.45, `rgba(218, 92, 54, ${0.22 * boost * breath})`);
    g.addColorStop(1, 'rgba(182, 61, 49, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawStoneLampGlow(ctx, lampLayer, w, h, t, wthId) {
    const [u, v, widthRatio] = lampLayer.pos;
    const img = getPondLayerAsset(lampLayer.id, lampLayer.src);
    const drawW = w * widthRatio;
    const drawH = img ? drawW * (img.naturalHeight / Math.max(1, img.naturalWidth)) : drawW * 0.91;
    // 石灯灯窗大致在底边中心偏上 62% 处
    const gx = u * w - drawW * 0.02;
    const gy = v * h - drawH * 0.62;
    const boost = wthId === 'night' ? 1.45 : wthId === 'dusk' ? 1.2 : 0.85;
    const breath = perfProfile.reducedMotion ? 0.9 : 0.78 + 0.22 * Math.sin(t * 2.1 + 1.2);
    const r = drawW * 0.56 * breath;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const halo = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
    halo.addColorStop(0, `rgba(255, 234, 174, ${0.65 * boost * breath})`);
    halo.addColorStop(0.38, `rgba(201, 164, 92, ${0.32 * boost * breath})`);
    halo.addColorStop(1, 'rgba(201, 164, 92, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();

    // 映在池角水面的暖色微光
    if (!perfProfile.lowPower) {
      const refX = gx - drawW * 0.36;
      const refY = gy + drawH * 0.2;
      const refG = ctx.createRadialGradient(refX, refY, 2, refX, refY, drawW * 0.38);
      refG.addColorStop(0, `rgba(255, 214, 132, ${0.2 * boost * breath})`);
      refG.addColorStop(1, 'rgba(255, 214, 132, 0)');
      ctx.fillStyle = refG;
      ctx.beginPath();
      ctx.ellipse(refX, refY, drawW * 0.38, drawW * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawPondFish(ctx, actor, w, h, t, isSelected, weatherId = 'sunny') {
    const px = actor.x * w;
    const py = actor.y * h;
    const drawW = actor.traits.widthNorm * w;
    const faceScale = Math.abs(actor.facing) < 0.08 ? (actor.facing >= 0 ? 0.08 : -0.08) : actor.facing;
    const sp = actor.species;
    const variant = actor.item.variant || 'normal';
    const isVar = isSpecialVariant(variant);

    // 选中鱼的古铜金柔和涟漪圈
    if (isSelected) {
      const pulse = 0.72 + 0.28 * Math.sin(t * 4.2);
      ctx.save();
      ctx.strokeStyle = `rgba(201, 164, 92, ${0.82 * pulse})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(px, py, drawW * 0.62, drawW * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const fishAsset = sp ? getVariantFishAsset(sp.id, variant) : null;
    if (fishAsset) {
      const { img } = fishAsset;
      const natW = img.naturalWidth || img.width || 1;
      const natH = img.naturalHeight || img.height || 1;
      const drawH = drawW * (natH / natW);

      // 3. 水下柔和鱼影（营造清池通透水深感）
      ctx.save();
      ctx.translate(px + 2, py + Math.max(9, drawH * 0.32));
      ctx.scale(faceScale, 0.72);
      ctx.fillStyle = 'rgba(7, 34, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 0, drawW * 0.42, drawH * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 4. 真实鱼精灵（零每帧像素处理：直接画离屏缓存的专属/程序化异变图 + 适量柔和环境特效）
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(faceScale, 1);
      if (isVar) {
        drawVariantSwimEffects(ctx, variant, drawW, drawH, t, {
          seed: actor.tailPhase * 0.2,
          weatherId,
          subtle: true,
        });
      }
      ctx.globalAlpha = 0.94;
      this.drawAnimatedSprite(ctx, img, drawW, drawH, actor.tailPhase);
      ctx.restore();
    } else if (sp) {
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(faceScale, 1);
      const fitScale = Math.min(1.5, drawW / Math.max(40, sp.sizePx * 2.2));
      drawRealisticFish(ctx, sp, {
        scale: fitScale,
        tailPhase: actor.tailPhase,
        time: t,
        detail: 'underwater',
        depthDim: 0.08,
      });
      ctx.restore();
    }
  }

  drawAnimatedSprite(ctx, img, drawW, drawH, tailPhase) {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const slices = perfProfile.lowPower ? 5 : 9;
    const sw = srcW / slices;
    const sh = srcH;
    const dw = drawW / slices;
    const xStart = -drawW * 0.5;
    const yStart = -drawH * 0.5;

    for (let i = 0; i < slices; i++) {
      const tailFactor = 1 - i / (slices - 1);
      const waveY = Math.sin(tailPhase - tailFactor * 3.1) * (tailFactor * tailFactor) * drawH * 0.13;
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
  }

  drawWaterRipples(ctx, w, h, t, wthId) {
    if (!perfProfile.enableWaterRipples) return;
    ctx.save();
    // 池中动态扩散涟漪
    for (const rp of this.sim.ripples) {
      ctx.strokeStyle =
        wthId === 'night'
          ? `rgba(200, 221, 229, ${rp.alpha})`
          : `rgba(243, 233, 210, ${rp.alpha})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(rp.x * w, rp.y * h, rp.r * w, rp.r * w * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 池面柔和水平微光丝
    const lineCount = perfProfile.lowPower ? 3 : 6;
    for (let i = 0; i < lineCount; i++) {
      const v = 0.27 + i * 0.095;
      const u = 0.22 + ((i * 0.19 + Math.sin(t * 0.4 + i) * 0.05) % 0.56);
      const len = w * (0.08 + (i % 3) * 0.03);
      const a = (0.08 + 0.08 * Math.sin(t * 1.6 + i * 1.3)) * (wthId === 'night' ? 0.8 : 1);
      ctx.strokeStyle = `rgba(243, 233, 210, ${Math.max(0.02, a)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(u * w - len * 0.5, v * h);
      ctx.quadraticCurveTo(u * w, v * h + Math.sin(t * 2 + i) * 2.2, u * w + len * 0.5, v * h);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawWeatherAtmosphere(ctx, w, h, t, weather) {
    const id = weather?.id || 'sunny';
    if (id === 'sunny') return;

    ctx.save();
    if (id === 'rain') {
      ctx.fillStyle = 'rgba(16, 43, 50, 0.16)';
      ctx.fillRect(0, 0, w, h);
      const drops = perfProfile.lowPower ? 16 : 30;
      ctx.strokeStyle = 'rgba(220, 240, 244, 0.34)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < drops; i++) {
        const rx = ((i * 67 + t * 120) % (w + 60)) - 30;
        const ry = (i * 83 + t * 440) % h;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 5, ry + 16);
        ctx.stroke();
      }
    } else if (id === 'dusk') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(168, 86, 46, 0.20)');
      grad.addColorStop(0.5, 'rgba(120, 58, 36, 0.10)');
      grad.addColorStop(1, 'rgba(16, 43, 50, 0.16)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (id === 'night') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(10, 22, 42, 0.42)');
      grad.addColorStop(1, 'rgba(8, 20, 32, 0.34)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const ffCount = Math.ceil(this.fireflies.length * perfProfile.particleScale);
      for (let i = 0; i < ffCount; i++) {
        const f = this.fireflies[i];
        const fx = f.u * w + Math.sin(t * 0.9 + f.phase) * 12;
        const fy = f.v * h + Math.cos(t * 0.7 + f.phase) * 9;
        const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.4 + f.phase));
        ctx.fillStyle = `rgba(232, 248, 178, ${a})`;
        ctx.beginPath();
        ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
