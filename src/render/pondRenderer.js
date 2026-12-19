// 青溪别院 2.0 Canvas 渲染器
// - 支持 5 级景致按外观懒加载、解码完成后 600ms 平滑淡入切景、失败回退原青溪小池
// - 景致专属动态光效（lantern 暖光 / ripple 扩散细纹 / mist 瀑布薄雾 / 映月别院固定月景防强增暗 / 蓬莱保留内置日轮）
// - 20 尾高密度游动自适配切片数，保持移动端顺滑帧率与独立水草/荷花/古灯/鱼影图层

import { ART_PALETTE } from '../config/artAssets.js';
import { getPondTier } from '../config/pond.js';
import { isSpecialVariant } from '../config/variants.js';
import { perfProfile } from '../engine/perf.js';
import { drawRealisticFish } from './fishArtist.js';
import { drawVariantSwimEffects } from './variantFX.js';
import {
  getPondSceneBackdropAsset,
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
    this.dpr = 1;

    // 600ms 切景平滑淡入状态
    this.activeBgImg = null;
    this.prevBgImg = null;
    this.crossfadeStartMs = 0;
    this.crossfadeDurationMs = 600;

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

  /** 解码完成后触发约 600ms 平滑淡入切景（减少动态模式下直接切换） */
  transitionBackdrop(newImg) {
    if (!newImg || newImg === this.activeBgImg) return;
    if (this.activeBgImg && !perfProfile.reducedMotion) {
      this.prevBgImg = this.activeBgImg;
      this.crossfadeStartMs = performance.now();
    } else {
      this.prevBgImg = null;
      this.crossfadeStartMs = 0;
    }
    this.activeBgImg = newImg;
  }

  render({ pondState, weather, selectedId, bgReady = true, bgFailed = false, sceneLevel = 0 }) {
    const ctx = this.ctx;
    if (!ctx || !this.width || !this.height) return;

    const w = this.width;
    const h = this.height;
    const t = this.sim.time;
    const cfg = this.sim.config;
    const sceneTier = getPondTier(sceneLevel);
    const wthId = weather?.id || 'sunny';
    const unlocked = pondState?.unlockedDecors || {};
    const active = pondState?.activeDecors || {};

    ctx.save();
    ctx.setTransform(this.dpr || 1, 0, 0, this.dpr || 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const latestBg = getPondSceneBackdropAsset(sceneLevel);
    if (latestBg && latestBg !== this.activeBgImg) {
      this.transitionBackdrop(latestBg);
    }
    const bg = this.activeBgImg || latestBg;

    // 首次进入且底图尚未 decode 就绪时仅绘素雅青墨池色，不提前露出悬空灯光和水草
    if (!bgReady && !bgFailed && !bg) {
      const loadGrad = ctx.createLinearGradient(0, 0, 0, h);
      loadGrad.addColorStop(0, '#174046');
      loadGrad.addColorStop(1, ART_PALETTE.inkCyan);
      ctx.fillStyle = loadGrad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }

    // 1. 庭院底图（支持 600ms 交叉淡入 + 失败青绿水底回退）
    if (bg) {
      if (this.prevBgImg && this.crossfadeStartMs > 0) {
        const elapsed = performance.now() - this.crossfadeStartMs;
        const alpha = Math.max(0, Math.min(1, elapsed / this.crossfadeDurationMs));
        ctx.drawImage(this.prevBgImg, 0, 0, w, h);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(bg, 0, 0, w, h);
        ctx.restore();
        if (alpha >= 1) {
          this.prevBgImg = null;
          this.crossfadeStartMs = 0;
        }
      } else {
        ctx.drawImage(bg, 0, 0, w, h);
      }

      // 场景专属动态氛围点缀（均相对实际图像左上角归一化，排除留边）
      this.drawSceneDynamicFX(ctx, sceneTier, w, h, t, wthId);
    } else {
      const fb = ctx.createLinearGradient(0, 0, 0, h);
      fb.addColorStop(0, '#2a6c68');
      fb.addColorStop(1, ART_PALETTE.inkCyan);
      ctx.fillStyle = fb;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. 池底水草层（独立图层）
    const grassLayer = this.resolveDecorLayer(cfg, sceneTier, 'river_grass');
    if (grassLayer && active.river_grass !== false) {
      this.drawDecorLayer(ctx, grassLayer, w, h, {
        swayAngle: perfProfile.reducedMotion ? 0 : Math.sin(t * 1.15) * 0.028,
        floatY: 0,
      });
    }

    // 3 & 4. 鱼影与真实鱼精灵（按 y 深度排序，支持 20 尾顺滑绘制）
    const actors = this.sim.getActorsSortedByDepth();
    const actorCount = actors.length;
    for (const actor of actors) {
      this.drawPondFish(ctx, actor, w, h, t, actor.instanceId === selectedId, wthId, actorCount);
    }

    // 5. 水面涟漪与免费「撒饵」米粒
    this.drawWaterRipplesAndPellets(ctx, w, h, t, wthId, sceneTier);

    // 6. 荷花层（独立图层，自动错开落水点）
    const lotusLayer = this.resolveDecorLayer(cfg, sceneTier, 'pond_lotus');
    if (lotusLayer && unlocked.pond_lotus && active.pond_lotus !== false) {
      const floatY = perfProfile.reducedMotion ? 0 : Math.sin(t * 1.45) * 3.0;
      const sway = perfProfile.reducedMotion ? 0 : Math.sin(t * 0.95 + 0.8) * 0.018;
      this.drawDecorLayer(ctx, lotusLayer, w, h, { swayAngle: sway, floatY });
    }

    // 7. 苔石古灯层（独立图层）
    const lampLayer = this.resolveDecorLayer(cfg, sceneTier, 'pond_lamp');
    if (lampLayer && unlocked.pond_lamp && active.pond_lamp !== false) {
      this.drawDecorLayer(ctx, lampLayer, w, h, { swayAngle: 0, floatY: 0 });
      this.drawStoneLampGlow(ctx, lampLayer, w, h, t, wthId, sceneTier);
    }

    // 8. 天气与昼夜氛围层（映月别院固定月景关闭强增暗，蓬莱仙境保留内置日轮）
    this.drawWeatherAtmosphere(ctx, w, h, t, weather, sceneTier);

    ctx.restore();
  }

  resolveDecorLayer(cfg, sceneTier, id) {
    const base = cfg.layers?.find((l) => l.id === id);
    if (!base) return null;
    const overridePos = sceneTier?.layerPosOverrides?.[id];
    return overridePos ? { ...base, pos: overridePos } : base;
  }

  drawSceneDynamicFX(ctx, sceneTier, w, h, t, wthId) {
    // 1. lantern：微弱暖光呼吸
    if (Array.isArray(sceneTier.lantern) && sceneTier.lantern.length === 2) {
      const [lu, lv] = sceneTier.lantern;
      const lx = w * lu;
      const ly = h * lv;
      const isNightFeel = sceneTier.fixedNightScene || wthId === 'night';
      const boost = isNightFeel ? 1.12 : wthId === 'dusk' ? 1.0 : 0.65;
      const breath = perfProfile.reducedMotion ? 0.9 : 0.84 + 0.16 * Math.sin(t * 2.3);
      const r = w * 0.072 * breath;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, r);
      g.addColorStop(0, `rgba(255, 214, 138, ${0.34 * boost * breath})`);
      g.addColorStop(0.45, `rgba(218, 96, 56, ${0.16 * boost * breath})`);
      g.addColorStop(1, 'rgba(182, 61, 49, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. ripple：只在落水点补扩散细纹（Lv.1 竹筒、Lv.4 仙瀑落水点）
    if (Array.isArray(sceneTier.ripple) && sceneTier.ripple.length === 2 && perfProfile.enableWaterRipples) {
      const [ru, rv] = sceneTier.ripple;
      const rx = w * ru;
      const ry = h * rv;
      const rings = perfProfile.lowPower ? 2 : 3;
      ctx.save();
      ctx.lineWidth = 1.15;
      for (let i = 0; i < rings; i++) {
        const prog = perfProfile.reducedMotion ? (i + 0.5) / rings : ((t * 0.42 + i / rings) % 1);
        const radX = w * (0.014 + prog * 0.056);
        const radY = radX * 0.36;
        const alpha = (1 - prog) * 0.36;
        ctx.strokeStyle = `rgba(243, 236, 218, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(rx, ry, radX, radY, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. mist：瀑布底部流动薄雾（Lv.3 云隐山庄）
    if (Array.isArray(sceneTier.mist) && sceneTier.mist.length === 2) {
      const [mu, mv] = sceneTier.mist;
      const puffs = perfProfile.lowPower ? 2 : 3;
      ctx.save();
      for (let i = 0; i < puffs; i++) {
        const drift = perfProfile.reducedMotion ? 0 : Math.sin(t * 0.48 + i * 2.1) * w * 0.028;
        const lift = perfProfile.reducedMotion ? 0 : Math.cos(t * 0.36 + i * 1.7) * h * 0.008;
        const cx = w * mu + (i - 1) * w * 0.048 + drift;
        const cy = h * mv + lift;
        const rx = w * (0.11 + i * 0.022);
        const ry = rx * 0.42;
        const alpha = 0.16 + (perfProfile.reducedMotion ? 0.03 : 0.05 * Math.sin(t * 0.7 + i));
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
        grad.addColorStop(0, `rgba(248, 245, 236, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(232, 240, 236, ${(alpha * 0.48).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(232, 240, 236, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. moon：映月别院柔和月晕微息（绝不重复画新月亮）
    if (Array.isArray(sceneTier.moon) && sceneTier.moon.length === 2) {
      const [mou, mov] = sceneTier.moon;
      const mx = w * mou;
      const my = h * mov;
      const shimmer = perfProfile.reducedMotion ? 0.92 : 0.88 + 0.12 * Math.sin(t * 1.2);
      const mr = w * 0.11 * shimmer;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const mg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
      mg.addColorStop(0, `rgba(255, 236, 182, ${(0.22 * shimmer).toFixed(3)})`);
      mg.addColorStop(0.5, `rgba(230, 214, 168, ${(0.08 * shimmer).toFixed(3)})`);
      mg.addColorStop(1, 'rgba(230, 214, 168, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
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

  drawStoneLampGlow(ctx, lampLayer, w, h, t, wthId, sceneTier) {
    const [u, v, widthRatio] = lampLayer.pos;
    const img = getPondLayerAsset(lampLayer.id, lampLayer.src);
    const drawW = w * widthRatio;
    const drawH = img ? drawW * (img.naturalHeight / Math.max(1, img.naturalWidth)) : drawW * 0.91;
    const gx = u * w - drawW * 0.02;
    const gy = v * h - drawH * 0.62;
    const boost = sceneTier?.fixedNightScene || wthId === 'night' ? 1.25 : wthId === 'dusk' ? 1.1 : 0.8;
    const breath = perfProfile.reducedMotion ? 0.9 : 0.8 + 0.2 * Math.sin(t * 2.1 + 1.2);
    const r = drawW * 0.54 * breath;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const halo = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
    halo.addColorStop(0, `rgba(255, 234, 174, ${0.58 * boost * breath})`);
    halo.addColorStop(0.38, `rgba(201, 164, 92, ${0.28 * boost * breath})`);
    halo.addColorStop(1, 'rgba(201, 164, 92, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();

    if (!perfProfile.lowPower) {
      const refX = gx - drawW * 0.36;
      const refY = gy + drawH * 0.2;
      const refG = ctx.createRadialGradient(refX, refY, 2, refX, refY, drawW * 0.36);
      refG.addColorStop(0, `rgba(255, 214, 132, ${0.18 * boost * breath})`);
      refG.addColorStop(1, 'rgba(255, 214, 132, 0)');
      ctx.fillStyle = refG;
      ctx.beginPath();
      ctx.ellipse(refX, refY, drawW * 0.36, drawW * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawPondFish(ctx, actor, w, h, t, isSelected, weatherId = 'sunny', actorCount = 1) {
    const px = actor.x * w;
    const py = actor.y * h;
    const drawW = (actor.displayWidthNorm || actor.traits.widthNorm) * w;
    const turnEase = 0.62 + 0.38 * (1 - Math.pow(1 - (actor.turnAnim ?? 1), 2));
    const faceScale = (actor.facingDir || 1) * turnEase;
    const sp = actor.species;
    const variant = actor.item.variant || 'normal';
    const isVar = isSpecialVariant(variant);

    if (isSelected) {
      const pulse = 0.72 + 0.28 * Math.sin(t * 4.2);
      ctx.save();
      ctx.strokeStyle = `rgba(201, 164, 92, ${0.88 * pulse})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(px, py, drawW * 0.62, drawW * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const fishAsset = sp ? getVariantFishAsset(sp.id, variant) : null;
    if (fishAsset) {
      const { img, meta } = fishAsset;
      const natW = img.naturalWidth || img.width || 1;
      const natH = img.naturalHeight || img.height || 1;
      const drawH = drawW * (natH / natW);

      // 3. 独立柔和鱼影（按深度分层错落）
      const shadowOffset = Math.max(7, drawH * (actor.depthLayer === 0 ? 0.38 : actor.depthLayer === 2 ? 0.22 : 0.3));
      ctx.save();
      ctx.translate(px + 2, py + shadowOffset);
      ctx.rotate((actor.pitch || 0) * (actor.facingDir || 1));
      ctx.scale(faceScale, 0.7);
      ctx.fillStyle = actor.depthLayer === 2 ? 'rgba(7, 34, 42, 0.22)' : 'rgba(7, 34, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 0, drawW * 0.4, drawH * 0.23, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 4. 真实鱼精灵（20 尾高密度时自动降切片数保持移动端流畅）
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(faceScale, 1);
      if (actor.pitch) ctx.rotate(actor.pitch);
      if (isVar) {
        drawVariantSwimEffects(ctx, variant, drawW, drawH, t, {
          seed: actor.tailPhase * 0.2,
          weatherId,
          subtle: true,
        });
      }
      ctx.globalAlpha = actor.depthLayer === 2 ? 0.88 : 0.95;
      this.drawAnimatedSprite(
        ctx,
        img,
        drawW,
        drawH,
        actor.tailPhase,
        meta?.tailAnchor ?? 0.24,
        meta?.swimStyle || 'normal',
        actorCount
      );
      ctx.restore();
    } else if (sp) {
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(faceScale, 1);
      if (actor.pitch) ctx.rotate(actor.pitch);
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

  drawAnimatedSprite(ctx, img, drawW, drawH, tailPhase, tailAnchor = 0.24, swimStyle = 'normal', actorCount = 1) {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (perfProfile.reducedMotion) {
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      return;
    }

    // 翠翼鬼蝠鲼：胸鳍波动滑翔
    if (swimStyle === 'manta' || tailAnchor === null) {
      const slices = perfProfile.lowPower ? 5 : 8;
      const shSlice = srcH / slices;
      const xStart = -drawW * 0.5;
      const yStart = -drawH * 0.5;
      for (let i = 0; i < slices; i++) {
        const v = (i + 0.5) / slices;
        const wingDist = Math.abs(v - 0.5) * 2;
        const waveY = Math.sin(tailPhase * 0.7 - wingDist * 2.1) * wingDist * drawH * 0.1;
        const sy = Math.max(0, i * shSlice - (i > 0 ? 0.9 : 0));
        const sHeight = Math.min(srcH - sy, shSlice + (i > 0 ? 1.8 : 0.9));
        const dy = yStart + (sy / srcH) * drawH;
        const dHeight = (sHeight / srcH) * drawH;
        ctx.drawImage(img, 0, sy, srcW, sHeight, xStart, dy + waveY, drawW, dHeight);
      }
      return;
    }

    // 叶影海龙：轻柔起伏
    if (swimStyle === 'seadragon') {
      ctx.save();
      ctx.translate(0, Math.sin(tailPhase * 0.55) * drawH * 0.08);
      ctx.rotate(Math.sin(tailPhase * 0.42) * 0.05);
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();
      return;
    }

    // 20 尾同屏时将切片收敛为 6（低性能 5），帧开销减半同时保持柔顺摆尾
    const slices = perfProfile.lowPower ? 5 : actorCount >= 12 ? 6 : 10;
    const sw = srcW / slices;
    const sh = srcH;
    const xStart = -drawW * 0.5;
    const yStart = -drawH * 0.5;
    const flexSpan =
      swimStyle === 'eel'
        ? 0.86
        : swimStyle === 'heavy'
          ? 0.54
          : Math.max(0.55, Math.min(0.88, 0.48 + tailAnchor * 1.15));
    const waveFreq = swimStyle === 'eel' ? 5.2 : swimStyle === 'heavy' ? 2.4 : 3.1;
    const waveAmp = swimStyle === 'eel' ? 0.085 : swimStyle === 'heavy' ? 0.092 : 0.125;
    const phaseVal = swimStyle === 'heavy' ? tailPhase * 0.72 : tailPhase;

    for (let i = 0; i < slices; i++) {
      const u = (i + 0.5) / slices;
      const rawFlex = Math.max(0, 1 - u / flexSpan);
      const tailFactor = swimStyle === 'eel' ? Math.pow(rawFlex, 1.35) : rawFlex * rawFlex;
      const waveY = Math.sin(phaseVal - rawFlex * waveFreq) * tailFactor * drawH * waveAmp;
      const sx = Math.max(0, i * sw - (i > 0 ? 0.9 : 0));
      const sWidth = Math.min(srcW - sx, sw + (i > 0 ? 1.8 : 0.9));
      const dx = xStart + (sx / srcW) * drawW;
      const dWidth = (sWidth / srcW) * drawW;
      ctx.drawImage(img, sx, 0, sWidth, sh, dx, yStart + waveY, dWidth, drawH);
    }
  }

  drawWaterRipplesAndPellets(ctx, w, h, t, wthId, sceneTier) {
    ctx.save();
    // 1. 免费撒饵米粒（温润米白色椭粒 + 细浮波环）
    for (const p of this.sim.pellets) {
      const px = p.x * w;
      const py = p.y * h + Math.sin(t * 2.6 + p.wobble) * 1.0;
      const fade = Math.min(1, p.life / 1.0);
      ctx.strokeStyle = `rgba(243, 233, 210, ${(0.34 * fade).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(px, py + 1, p.r * 2.6, p.r * 1.05, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(250, 241, 216, ${(0.95 * fade).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, p.r * 1.25, p.r * 0.78, p.wobble * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!perfProfile.enableWaterRipples) {
      ctx.restore();
      return;
    }

    const nightTone = sceneTier?.fixedNightScene || wthId === 'night';
    for (const rp of this.sim.ripples) {
      ctx.strokeStyle = nightTone
        ? `rgba(210, 230, 236, ${rp.alpha})`
        : `rgba(243, 233, 210, ${rp.alpha})`;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.ellipse(rp.x * w, rp.y * h, rp.r * w, rp.r * w * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const lineCount = perfProfile.lowPower ? 3 : 5;
    for (let i = 0; i < lineCount; i++) {
      const v = 0.31 + i * 0.105;
      const u = 0.24 + ((i * 0.19 + Math.sin(t * 0.4 + i) * 0.05) % 0.54);
      const len = w * (0.075 + (i % 3) * 0.028);
      const a = (0.07 + 0.06 * Math.sin(t * 1.6 + i * 1.3)) * (nightTone ? 0.75 : 1);
      ctx.strokeStyle = `rgba(243, 233, 210, ${Math.max(0.02, a)})`;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(u * w - len * 0.5, v * h);
      ctx.quadraticCurveTo(u * w, v * h + Math.sin(t * 2 + i) * 2.0, u * w + len * 0.5, v * h);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawWeatherAtmosphere(ctx, w, h, t, weather, sceneTier) {
    const id = weather?.id || 'sunny';
    const isFixedNight = Boolean(sceneTier?.fixedNightScene);
    const hasBuiltInSun = Boolean(sceneTier?.hasBuiltInSun);

    ctx.save();
    if (id === 'rain') {
      // 映月别院保持月景通透，雨天仅加轻淡冷雾
      ctx.fillStyle = isFixedNight ? 'rgba(12, 30, 40, 0.09)' : 'rgba(16, 43, 50, 0.15)';
      ctx.fillRect(0, 0, w, h);
      const drops = perfProfile.lowPower ? 14 : 28;
      ctx.strokeStyle = 'rgba(220, 240, 244, 0.32)';
      ctx.lineWidth = 1.15;
      for (let i = 0; i < drops; i++) {
        const rx = ((i * 67 + t * 120) % (w + 60)) - 30;
        const ry = (i * 83 + t * 440) % h;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 5, ry + 16);
        ctx.stroke();
      }
    } else if (id === 'dusk') {
      // 映月别院（固定月景）与蓬莱仙境（内置金轮）避免过度暮色覆盖
      if (!isFixedNight) {
        const alphaMul = hasBuiltInSun ? 0.45 : 1;
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, `rgba(168, 86, 46, ${(0.18 * alphaMul).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(120, 58, 36, ${(0.09 * alphaMul).toFixed(3)})`);
        grad.addColorStop(1, `rgba(16, 43, 50, ${(0.14 * alphaMul).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
    } else if (id === 'night') {
      // 映月别院本身已是月夜画卷：关闭强增暗，仅保留萤火点缀；蓬莱仙境柔和夜色
      if (!isFixedNight) {
        const darkMul = hasBuiltInSun ? 0.58 : 1;
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, `rgba(10, 22, 42, ${(0.38 * darkMul).toFixed(3)})`);
        grad.addColorStop(1, `rgba(8, 20, 32, ${(0.3 * darkMul).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      const ffCount = Math.ceil(this.fireflies.length * perfProfile.particleScale);
      for (let i = 0; i < ffCount; i++) {
        const f = this.fireflies[i];
        const fx = f.u * w + Math.sin(t * 0.9 + f.phase) * 12;
        const fy = f.v * h + Math.cos(t * 0.7 + f.phase) * 9;
        const a = 0.25 + 0.52 * (0.5 + 0.5 * Math.sin(t * 2.4 + f.phase));
        ctx.fillStyle = `rgba(232, 248, 178, ${a})`;
        ctx.beginPath();
        ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
