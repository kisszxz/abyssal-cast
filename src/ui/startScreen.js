// 动态国风启动首页渲染器（基于 jade-dawn.webp）
// 精准按原图坐标换算灯笼呼吸光、巨鲲微光金眸、水面波纹与窄屏保鲲眼裁切，出航时通过水面光效自然过渡。

import { ART_ASSETS } from '../config/artAssets.js';
import { perfProfile } from '../engine/perf.js';
import { getStartPosterEntry, onAssetReady } from '../render/assetLoader.js';

export class StartScreenController {
  constructor({ overlayEl, canvasEl, titleWrapEl, actionWrapEl, onEnterGame }) {
    this.overlayEl = overlayEl;
    this.canvas = canvasEl;
    this.ctx = canvasEl?.getContext('2d') || null;
    this.titleWrapEl = titleWrapEl;
    this.actionWrapEl = actionWrapEl;
    this.onEnterGame = onEnterGame;

    this.meta = ART_ASSETS.scenes.startPoster;
    this.img = null;
    this.active = true;
    this.transitioning = false;
    this.transitionT = 0;
    this.transitionDur = 0.78;
    this.time = 0;
    this.lastTs = 0;
    this.rafId = null;

    // 预生成深水微尘
    this.sparks = Array.from({ length: 14 }, (_, i) => ({
      u: 0.08 + ((i * 0.067) % 0.84),
      v: 0.45 + ((i * 0.071) % 0.44),
      r: 1.1 + (i % 3) * 0.7,
      speed: 0.008 + (i % 4) * 0.004,
      phase: i * 1.3,
    }));

    const entry = getStartPosterEntry();
    onAssetReady(entry, (img) => {
      this.img = img;
      this.syncLayout();
      if (this.active) this.renderFrame(this.time);
    });

    this.handleResize = () => {
      this.syncLayout();
      if (this.active) this.renderFrame(this.time);
    };
    window.addEventListener('resize', this.handleResize);

    this.syncLayout();
    this.startLoop();
  }

  /** 计算 cover 裁切矩形，在极窄屏自动偏右以确保巨鲲之眼 (18.7%, 55.5%) 不被裁切 */
  computeCoverRect(viewW, viewH) {
    const natW = this.img?.naturalWidth || this.meta.naturalW;
    const natH = this.img?.naturalHeight || this.meta.naturalH;
    const scale = Math.max(viewW / natW, viewH / natH);
    const dw = natW * scale;
    const dh = natH * scale;
    let dx = (viewW - dw) * 0.5;
    const dy = (viewH - dh) * 0.5;

    // 检查鲲眼 X 是否太靠左被裁掉
    const kunU = this.meta.anchors.kunEye.u;
    const kunScreenX = dx + kunU * dw;
    const minSafeX = viewW * 0.11;
    if (kunScreenX < minSafeX) {
      const shift = Math.min(minSafeX - kunScreenX, -dx);
      dx += shift;
    }

    return { dx, dy, dw, dh };
  }

  syncLayout() {
    if (!this.overlayEl || !this.canvas) return;
    const rect = this.overlayEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, perfProfile.lowPower ? 1.5 : 2);

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.viewW = w;
    this.viewH = h;
    this.dpr = dpr;
    this.coverRect = this.computeCoverRect(w, h);

    // 将标题与出航按钮对齐原图推荐锚点 (50%, 10%) 与 (50%, 88%)
    const { dy, dh } = this.coverRect;
    if (this.titleWrapEl) {
      const titleY = Math.max(24, Math.min(h * 0.14, dy + this.meta.anchors.title.v * dh - 14));
      this.titleWrapEl.style.top = `${Math.round(titleY)}px`;
    }
    if (this.actionWrapEl) {
      const actionCenterY = dy + this.meta.anchors.action.v * dh;
      const bottomPx = Math.max(24, Math.min(h * 0.16, h - actionCenterY - 26));
      this.actionWrapEl.style.bottom = `${Math.round(bottomPx)}px`;
    }
  }

  startLoop() {
    if (this.rafId) return;
    this.lastTs = performance.now();
    const tick = (ts) => {
      if (!this.active) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.06, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.time += dt;

      if (this.transitioning) {
        this.transitionT += dt;
        const p = Math.min(1, this.transitionT / this.transitionDur);
        this.renderFrame(this.time, p);
        if (p >= 1) {
          this.finishClose();
          return;
        }
      } else {
        this.renderFrame(this.time, 0);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  triggerSailOut() {
    if (this.transitioning || !this.active) return;
    this.transitioning = true;
    this.transitionT = 0;
    this.overlayEl.classList.add('is-departing');
  }

  finishClose() {
    this.active = false;
    this.transitioning = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.overlayEl.classList.add('hidden');
    this.overlayEl.classList.remove('is-departing');
    this.onEnterGame?.();
  }

  renderFrame(t, transProgress = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.viewW || !this.viewH) return;

    const w = this.viewW;
    const h = this.viewH;
    const { dx, dy, dw, dh } = this.coverRect || this.computeCoverRect(w, h);
    const anchors = this.meta.anchors;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 整体淡出过渡：前 45% 水面光华绽放，后 55% 整体平滑溶入青溪古渡
    const overlayAlpha = transProgress > 0.38 ? Math.max(0, 1 - (transProgress - 0.38) / 0.62) : 1;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = overlayAlpha;

    // 1. 海报底图
    if (this.img) {
      ctx.drawImage(this.img, dx, dy, dw, dh);
    } else {
      const fallbackGrad = ctx.createLinearGradient(0, 0, 0, h);
      fallbackGrad.addColorStop(0, '#F3E9D2');
      fallbackGrad.addColorStop(0.4, '#8ABFBE');
      fallbackGrad.addColorStop(1, '#102B32');
      ctx.fillStyle = fallbackGrad;
      ctx.fillRect(0, 0, w, h);
    }

    const lanternX = dx + anchors.lantern.u * dw;
    const lanternY = dy + anchors.lantern.v * dh;
    const eyeX = dx + anchors.kunEye.u * dw;
    const eyeY = dy + anchors.kunEye.v * dh;
    const waterY = dy + anchors.waterlineV * dh;

    // 2. 水面动态波纹与浅水反光 (v ≈ 40%)
    if (perfProfile.enableWaterRipples) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const rippleRows = perfProfile.lowPower ? 3 : 6;
      for (let i = 0; i < rippleRows; i++) {
        const yOff = i * 5.2;
        const ry = waterY + 2 + yOff;
        const a = (0.24 - i * 0.032) * (0.7 + 0.3 * Math.sin(t * 2.1 + i * 1.1));
        if (a <= 0.01) continue;
        ctx.strokeStyle = i % 2 === 0 ? `rgba(243, 233, 210, ${a})` : `rgba(138, 191, 190, ${a})`;
        ctx.lineWidth = 1.4 - i * 0.14;
        ctx.beginPath();
        const segW = 36 + i * 12;
        const drift = Math.sin(t * (0.9 + i * 0.18) + i * 2) * 18;
        const cx = w * 0.5 + drift + (i % 2 === 0 ? -34 : 38);
        ctx.moveTo(cx - segW, ry);
        ctx.quadraticCurveTo(cx, ry + Math.sin(t * 2.6 + i) * 1.8, cx + segW, ry);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. 船头灯笼呼吸光 + 水面摇曳暖倒影 (61%, 34.5%)
    const lBreath = perfProfile.reducedMotion ? 0.9 : 0.78 + 0.22 * Math.sin(t * 2.6);
    const lFlicker = perfProfile.reducedMotion ? 0 : Math.sin(t * 6.4) * 0.05;
    const lIntensity = Math.max(0.5, lBreath + lFlicker);
    const lRadius = Math.max(36, dw * 0.085) * lIntensity;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const lHalo = ctx.createRadialGradient(lanternX, lanternY, 2, lanternX, lanternY, lRadius);
    lHalo.addColorStop(0, `rgba(255, 224, 152, ${0.72 * lIntensity})`);
    lHalo.addColorStop(0.35, `rgba(232, 114, 62, ${0.42 * lIntensity})`);
    lHalo.addColorStop(1, 'rgba(182, 61, 49, 0)');
    ctx.fillStyle = lHalo;
    ctx.beginPath();
    ctx.arc(lanternX, lanternY, lRadius, 0, Math.PI * 2);
    ctx.fill();

    // 灯笼在水面下的摇曳暖色倒影
    const refY = waterY + (waterY - lanternY) * 0.55;
    const refW = 11 + Math.sin(t * 3.1) * 3;
    const refH = 26;
    const refGrad = ctx.createRadialGradient(lanternX, refY, 1, lanternX, refY, refH);
    refGrad.addColorStop(0, `rgba(255, 198, 112, ${0.42 * lIntensity})`);
    refGrad.addColorStop(1, 'rgba(232, 114, 62, 0)');
    ctx.fillStyle = refGrad;
    ctx.beginPath();
    ctx.ellipse(lanternX + Math.sin(t * 2.4) * 2.5, refY, refW, refH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4. 巨鲲眼睛微光 (18.7%, 55.5%)
    const eBreath = perfProfile.reducedMotion ? 0.85 : 0.62 + 0.38 * Math.sin(t * 1.9 + 0.6);
    const eyeR = Math.max(18, dw * 0.036) * (0.88 + 0.16 * eBreath);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const eHalo = ctx.createRadialGradient(eyeX, eyeY, 0.8, eyeX, eyeY, eyeR);
    eHalo.addColorStop(0, `rgba(255, 245, 204, ${0.95 * eBreath})`);
    eHalo.addColorStop(0.28, `rgba(232, 186, 94, ${0.58 * eBreath})`);
    eHalo.addColorStop(1, 'rgba(201, 164, 92, 0)');
    ctx.fillStyle = eHalo;
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();

    // 细锐金色瞳芒
    if (!perfProfile.lowPower) {
      const starLen = eyeR * 0.72 * eBreath;
      ctx.strokeStyle = `rgba(255, 236, 174, ${0.65 * eBreath})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(eyeX - starLen, eyeY);
      ctx.lineTo(eyeX + starLen, eyeY);
      ctx.moveTo(eyeX, eyeY - starLen * 0.58);
      ctx.lineTo(eyeX, eyeY + starLen * 0.58);
      ctx.stroke();
    }

    // 深水中缓缓漂浮的金色灵尘
    const sparkLimit = Math.ceil(this.sparks.length * perfProfile.particleScale);
    for (let i = 0; i < sparkLimit; i++) {
      const s = this.sparks[i];
      const vv = 0.44 + ((s.v - 0.44 - t * s.speed + 10) % 0.46);
      const sx = dx + s.u * dw + Math.sin(t * 1.1 + s.phase) * 7;
      const sy = dy + vv * dh;
      const sa = 0.22 + 0.36 * (0.5 + 0.5 * Math.sin(t * 2.2 + s.phase));
      ctx.fillStyle = `rgba(243, 224, 168, ${sa})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. 上方极淡宣纸柔光衬托书法标题（不破坏落日构图）
    const topVignette = ctx.createLinearGradient(0, 0, 0, h * 0.22);
    topVignette.addColorStop(0, 'rgba(16, 43, 50, 0.26)');
    topVignette.addColorStop(1, 'rgba(16, 43, 50, 0)');
    ctx.fillStyle = topVignette;
    ctx.fillRect(0, 0, w, h * 0.22);

    // 6. 出航水面光效过渡：从水线 (v=40%) 绽放清澈的天青/宣纸水波华光
    if (transProgress > 0) {
      const flash = Math.sin(Math.min(1, transProgress * 1.15) * Math.PI);
      const waveExpand = transProgress * Math.max(w, h) * 1.15;

      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'screen';
      const bandGrad = ctx.createRadialGradient(w * 0.5, waterY, 10, w * 0.5, waterY, Math.max(40, waveExpand));
      bandGrad.addColorStop(0, `rgba(243, 233, 210, ${0.88 * flash})`);
      bandGrad.addColorStop(0.35, `rgba(138, 191, 190, ${0.58 * flash})`);
      bandGrad.addColorStop(0.75, `rgba(40, 124, 114, ${0.24 * flash})`);
      bandGrad.addColorStop(1, 'rgba(16, 43, 50, 0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(0, 0, w, h);

      // 三圈水平水波涟漪沿水线荡开
      for (let k = 0; k < 3; k++) {
        const rp = Math.max(0, transProgress - k * 0.09);
        if (rp <= 0) continue;
        const rx = rp * w * 0.95;
        const ry = rx * 0.14;
        ctx.strokeStyle = `rgba(243, 233, 210, ${Math.max(0, (1 - rp) * 0.85)})`;
        ctx.lineWidth = 2.2 - k * 0.5;
        ctx.beginPath();
        ctx.ellipse(w * 0.5, waterY, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }
}
