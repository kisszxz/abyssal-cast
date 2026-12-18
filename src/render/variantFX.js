// 包 C2 异变实时氛围特效与四种专属出水演出
// 严格遵循低性能降级：perfProfile.lowPower / reducedMotion 时自动关闭粒子与光晕，仅保留离屏异变外观。

import { perfProfile } from '../engine/perf.js';
import { isSpecialVariant } from '../config/variants.js';

function drawStarSpark(ctx, x, y, r, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.35, y - r * 0.35);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + r * 0.35, y + r * 0.35);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.35, y + r * 0.35);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - r * 0.35, y - r * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * 在游鱼局部坐标系（中心 0,0，头朝 +X，尾朝 -X）绘制轻量异变氛围光效与尾迹。
 * 供江面水下、搏鱼、青溪别院（含静观模式）统一复用。
 */
export function drawVariantSwimEffects(
  ctx,
  variant,
  drawW,
  drawH,
  t,
  { seed = 0, weatherId = 'sunny', subtle = false } = {}
) {
  if (!isSpecialVariant(variant)) return;
  if (perfProfile.lowPower || perfProfile.reducedMotion) return;

  const scale = subtle ? 0.68 : 1.0;

  ctx.save();
  if (variant === 'ink') {
    // 墨染：淡墨烟晕尾迹（沿 -X 尾部缓缓散开）
    const count = subtle ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const p = ((t * 0.7 + i * 0.33 + seed) % 1);
      const ix = -drawW * (0.34 + p * 0.42);
      const iy = Math.sin(t * 2.2 + i * 2 + seed) * drawH * 0.14;
      const ir = drawH * (0.16 + p * 0.24) * scale;
      const a = (1 - p) * 0.26 * scale;
      const g = ctx.createRadialGradient(ix, iy, 1, ix, iy, ir);
      g.addColorStop(0, `rgba(12, 20, 24, ${a})`);
      g.addColorStop(1, 'rgba(12, 20, 24, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ix, iy, ir, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (variant === 'gold') {
    // 金鳞：温润鎏金微晕 + 偶发鳞片星芒闪光
    const pulse = 0.65 + 0.35 * Math.sin(t * 3.1 + seed);
    const auraR = drawW * 0.62;
    const g = ctx.createRadialGradient(0, 0, drawW * 0.1, 0, 0, auraR);
    g.addColorStop(0, `rgba(246, 202, 100, ${0.22 * pulse * scale})`);
    g.addColorStop(1, 'rgba(246, 202, 100, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    const sparks = subtle ? 2 : 3;
    for (let i = 0; i < sparks; i++) {
      const s = Math.sin(t * 3.6 + i * 2.3 + seed);
      if (s > 0.45) {
        const sa = ((s - 0.45) / 0.55) * 0.9 * scale;
        const sx = drawW * (-0.22 + i * 0.22);
        const sy = Math.sin(i * 3.1 + seed) * drawH * 0.2;
        drawStarSpark(ctx, sx, sy, (4.2 + (i % 2) * 1.8) * scale, '#FFF5C4', sa);
      }
    }
  } else if (variant === 'moon') {
    // 月华：清冷银蓝微光（星夜与暮霞下自然加亮）
    const nightBoost = weatherId === 'night' ? 1.45 : weatherId === 'dusk' ? 1.2 : 0.95;
    const pulse = 0.68 + 0.32 * Math.sin(t * 2.4 + seed);
    const auraR = drawW * 0.68;
    const g = ctx.createRadialGradient(0, 0, drawW * 0.08, 0, 0, auraR);
    g.addColorStop(0, `rgba(186, 224, 255, ${0.24 * pulse * nightBoost * scale})`);
    g.addColorStop(0.55, `rgba(136, 186, 232, ${0.1 * pulse * nightBoost * scale})`);
    g.addColorStop(1, 'rgba(136, 186, 232, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    const orbCount = subtle ? 2 : 3;
    for (let i = 0; i < orbCount; i++) {
      const ang = t * 1.4 + i * ((Math.PI * 2) / orbCount) + seed;
      const ox = Math.cos(ang) * drawW * 0.44;
      const oy = Math.sin(ang) * drawH * 0.34;
      ctx.fillStyle = `rgba(235, 247, 255, ${0.58 * pulse * scale})`;
      ctx.beginPath();
      ctx.arc(ox, oy, 1.8 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (variant === 'dragon') {
    // 龙纹：朱红与鎏金双色灵气 + 缓缓流转龙火星点
    const pulse = 0.7 + 0.3 * Math.sin(t * 3.8 + seed);
    const auraR = drawW * 0.72;
    const g = ctx.createRadialGradient(0, 0, drawW * 0.1, 0, 0, auraR);
    g.addColorStop(0, `rgba(246, 202, 100, ${0.26 * pulse * scale})`);
    g.addColorStop(0.5, `rgba(182, 61, 49, ${0.18 * pulse * scale})`);
    g.addColorStop(1, 'rgba(182, 61, 49, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    const embers = subtle ? 2 : 4;
    for (let i = 0; i < embers; i++) {
      const p = (t * 0.9 + i * 0.25 + seed) % 1;
      const ex = drawW * (0.28 - p * 0.72);
      const ey = Math.sin(p * Math.PI * 2 + i + seed) * drawH * 0.3;
      const ea = Math.sin(p * Math.PI) * 0.85 * scale;
      drawStarSpark(ctx, ex, ey, 4.4 * scale, i % 2 === 0 ? '#F6CA64' : '#FF8A65', ea);
    }
  }
  ctx.restore();
}

/**
 * 四种异变专属出水演出（在博物志卡片后方铺展，约 0.0s ~ 1.1s，支持低配降级与快速跳过）
 */
export function drawVariantRevealStage(ctx, variant, cx, cy, stageW, stageH, elapsed) {
  if (!isSpecialVariant(variant)) return;
  const p = Math.min(1, Math.max(0, elapsed / 0.95));
  const env = Math.sin(Math.min(1, elapsed / 1.35) * Math.PI);

  ctx.save();
  // 背景柔和主题氛围层
  if (variant === 'ink') {
    ctx.fillStyle = `rgba(10, 18, 22, ${0.48 * Math.min(1, elapsed / 0.25)})`;
    ctx.fillRect(0, 0, stageW, stageH);

    // 水墨晕染扩散环
    const r1 = 80 + p * 270;
    const inkRing = ctx.createRadialGradient(cx, cy, r1 * 0.35, cx, cy, r1);
    inkRing.addColorStop(0, 'rgba(14, 24, 28, 0)');
    inkRing.addColorStop(0.65, `rgba(14, 24, 28, ${0.38 * (1 - p * 0.55)})`);
    inkRing.addColorStop(1, 'rgba(14, 24, 28, 0)');
    ctx.fillStyle = inkRing;
    ctx.beginPath();
    ctx.arc(cx, cy, r1, 0, Math.PI * 2);
    ctx.fill();

    if (!perfProfile.lowPower) {
      ctx.strokeStyle = `rgba(243, 233, 210, ${0.48 * (1 - p * 0.6)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 110 + p * 180, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (variant === 'gold') {
    ctx.fillStyle = `rgba(24, 22, 12, ${0.45 * Math.min(1, elapsed / 0.25)})`;
    ctx.fillRect(0, 0, stageW, stageH);

    // 鎏金霞光光柱 + 金箔星芒
    const beam = ctx.createRadialGradient(cx, cy, 24, cx, cy, 340);
    beam.addColorStop(0, `rgba(255, 232, 146, ${0.46 * Math.max(0.45, env)})`);
    beam.addColorStop(0.55, `rgba(201, 164, 92, ${0.22 * Math.max(0.4, env)})`);
    beam.addColorStop(1, 'rgba(201, 164, 92, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, cy - 340, stageW, 680);

    if (!perfProfile.lowPower) {
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + elapsed * 0.35;
        const dist = 135 + p * 145 + (i % 3) * 18;
        drawStarSpark(
          ctx,
          cx + Math.cos(ang) * dist,
          cy + Math.sin(ang) * dist * 0.78,
          6 + (i % 2) * 3,
          '#FFF2B2',
          Math.max(0.15, (1 - p * 0.65) * 0.9)
        );
      }
    }
  } else if (variant === 'moon') {
    ctx.fillStyle = `rgba(8, 18, 34, ${0.52 * Math.min(1, elapsed / 0.25)})`;
    ctx.fillRect(0, 0, stageW, stageH);

    // 月华银蓝水幕光环
    const moonGlow = ctx.createRadialGradient(cx, cy - 20, 20, cx, cy - 20, 350);
    moonGlow.addColorStop(0, `rgba(216, 238, 255, ${0.44 * Math.max(0.48, env)})`);
    moonGlow.addColorStop(0.5, `rgba(118, 168, 224, ${0.2 * Math.max(0.4, env)})`);
    moonGlow.addColorStop(1, 'rgba(72, 118, 166, 0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, cy - 360, stageW, 720);

    if (!perfProfile.lowPower) {
      ctx.strokeStyle = `rgba(200, 228, 248, ${0.55 * (1 - p * 0.55)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 120 + p * 165, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 - elapsed * 0.4;
        const dist = 165 + (i % 2) * 42;
        drawStarSpark(ctx, cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist * 0.8, 5, '#EBF7FF', 0.72);
      }
    }
  } else if (variant === 'dragon') {
    ctx.fillStyle = `rgba(28, 10, 12, ${0.54 * Math.min(1, elapsed / 0.25)})`;
    ctx.fillRect(0, 0, stageW, stageH);

    // 朱红鎏金双环龙气升腾
    const dGlow = ctx.createRadialGradient(cx, cy, 24, cx, cy, 370);
    dGlow.addColorStop(0, `rgba(246, 202, 100, ${0.48 * Math.max(0.5, env)})`);
    dGlow.addColorStop(0.45, `rgba(182, 61, 49, ${0.32 * Math.max(0.45, env)})`);
    dGlow.addColorStop(1, 'rgba(182, 61, 49, 0)');
    ctx.fillStyle = dGlow;
    ctx.fillRect(0, cy - 370, stageW, 740);

    if (!perfProfile.lowPower) {
      ctx.strokeStyle = `rgba(246, 202, 100, ${0.68 * (1 - p * 0.45)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 105 + p * 195, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(224, 92, 66, ${0.58 * (1 - p * 0.5)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 140 + p * 150, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + elapsed * 0.55;
        const dist = 140 + p * 150 + (i % 2) * 24;
        drawStarSpark(
          ctx,
          cx + Math.cos(ang) * dist,
          cy + Math.sin(ang) * dist * 0.82,
          6.5,
          i % 2 === 0 ? '#F6CA64' : '#FF7F62',
          0.85
        );
      }
    }
  }
  ctx.restore();
}
