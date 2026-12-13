// 写实博物志 / 国风工笔水墨写实鱼类解剖绘制引擎
// 支持 8 种真实生物体型（梭形/鲶形/剑鱼/鳗形/头足/鳐形/巨鲸古兽/玄武神兽）
// 同时用于水下实时渲染、起鱼特写图鉴与《山海鱼谱》缩略插画

const thumbCache = new Map();

function mixHex(hex, targetHex, t) {
  const parse = (h) => {
    const clean = (h || '#4a6b6e').replace('#', '');
    const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const a = parse(hex);
  const b = parse(targetHex);
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

/**
 * Draw a naturalistic fish centered at (0, 0), facing right (+X).
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} sp - Fish species config
 * @param {object} opts - { scale, tailPhase, time, detail: 'underwater'|'closeup', intentTint, depthDim }
 */
export function drawRealisticFish(ctx, sp, opts = {}) {
  const {
    scale = 1,
    tailPhase = 0,
    time = 0,
    detail = 'underwater',
    intentTint = null, // null | 'TELEGRAPH' | 'SURGE'
    depthDim = 0,      // 0..0.55 subtle water scatter blending when deep
  } = opts;

  const isCloseup = detail === 'closeup';
  const L = sp.sizePx * scale;
  const wag = Math.sin(tailPhase);

  // Compute realistic counter-shading colors (dorsal darker, belly specular pale)
  let dorsal = sp.color || '#4a6b6e';
  let belly = sp.bellyColor || '#d8e4e0';
  let fin = sp.finColor || mixHex(dorsal, belly, 0.4);
  const accent = sp.accent || '#f2e8cf';

  if (intentTint === 'SURGE') {
    dorsal = mixHex(dorsal, '#d93636', 0.65);
    fin = mixHex(fin, '#ff6b57', 0.65);
  } else if (intentTint === 'TELEGRAPH') {
    dorsal = mixHex(dorsal, '#e8ae38', 0.52);
    fin = mixHex(fin, '#ffd56b', 0.52);
  } else if (!isCloseup && depthDim > 0) {
    dorsal = mixHex(dorsal, '#0e222e', depthDim * 0.72);
    belly = mixHex(belly, '#1d3c4a', depthDim * 0.68);
    fin = mixHex(fin, '#142c38', depthDim * 0.7);
  }

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const bt = sp.bodyType || 'fusiform';
  if (bt === 'catfish') {
    drawCatfish(ctx, sp, L, wag, time, dorsal, belly, fin, accent, isCloseup);
  } else if (bt === 'swordfish') {
    drawSwordfish(ctx, sp, L, wag, dorsal, belly, fin, accent, isCloseup);
  } else if (bt === 'eel') {
    drawEel(ctx, sp, L, tailPhase, dorsal, belly, fin, accent, isCloseup);
  } else if (bt === 'cephalopod') {
    drawCephalopod(ctx, sp, L, tailPhase, dorsal, belly, fin, accent, isCloseup);
  } else if (bt === 'ray') {
    drawRay(ctx, sp, L, wag, dorsal, belly, fin, accent, isCloseup);
  } else if (bt === 'whale') {
    drawWhaleOrDragon(ctx, sp, L, wag, time, dorsal, belly, fin, accent, isCloseup);
  } else if (bt === 'turtle_beast') {
    drawTurtleBeast(ctx, sp, L, wag, time, dorsal, belly, fin, accent, isCloseup);
  } else {
    drawFusiform(ctx, sp, L, wag, time, dorsal, belly, fin, accent, isCloseup);
  }

  ctx.restore();
}

// Helper: Realistic layered anatomical eye
function drawEye(ctx, x, y, r, accent) {
  ctx.save();
  ctx.fillStyle = '#14191c';
  ctx.beginPath();
  ctx.arc(x, y, r * 1.15, 0, Math.PI * 2);
  ctx.fill();

  const irisGrad = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
  irisGrad.addColorStop(0, '#c8b892');
  irisGrad.addColorStop(0.7, accent || '#98a69d');
  irisGrad.addColorStop(1, '#263033');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#090c0e';
  ctx.beginPath();
  ctx.arc(x + r * 0.08, y, r * 0.56, 0, Math.PI * 2);
  ctx.fill();

  // Pinpoint naturalistic specular glint
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.28, Math.max(0.7, r * 0.24), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Helper: Translucent fin with fine skeletal rays
function drawFinRays(ctx, x0, y0, points, rayColor) {
  ctx.save();
  ctx.strokeStyle = rayColor;
  ctx.lineWidth = 0.7;
  ctx.globalAlpha *= 0.55;
  for (const [px, py] of points) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
  ctx.restore();
}

// Helper: Realistic surface pattern clipped inside the fish body
function drawBodyPattern(ctx, sp, L, H, dorsal, accent, isCloseup) {
  const pat = sp.pattern || 'scales';
  ctx.save();
  if (pat === 'stripes') {
    ctx.fillStyle = 'rgba(12, 20, 26, 0.34)';
    for (let i = -3; i <= 3; i++) {
      const sx = i * L * 0.14;
      ctx.beginPath();
      ctx.moveTo(sx, -H * 0.95);
      ctx.quadraticCurveTo(sx + L * 0.04, -H * 0.15, sx - L * 0.02, H * 0.25);
      ctx.lineTo(sx - L * 0.07, H * 0.12);
      ctx.quadraticCurveTo(sx - L * 0.02, -H * 0.25, sx - L * 0.05, -H * 0.95);
      ctx.closePath();
      ctx.fill();
    }
  } else if (pat === 'spots') {
    ctx.fillStyle = 'rgba(16, 22, 20, 0.35)';
    const spots = [
      [0.22, -0.25, 0.08], [0.05, -0.35, 0.1], [-0.12, -0.22, 0.09],
      [-0.28, -0.18, 0.07], [0.14, 0.05, 0.06], [-0.04, 0.08, 0.08],
      [-0.22, 0.12, 0.07], [0.3, -0.05, 0.06], [-0.38, -0.05, 0.06],
    ];
    for (const [rx, ry, rr] of spots) {
      ctx.beginPath();
      ctx.ellipse(rx * L, ry * H, rr * L, rr * H * 1.15, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pat === 'koi') {
    // Painterly vermilion & sumi-ink calico patches over ivory white
    ctx.fillStyle = '#f5efe2';
    ctx.fillRect(-L, -H, L * 2, H * 2);
    ctx.fillStyle = dorsal;
    ctx.beginPath();
    ctx.ellipse(L * 0.28, -H * 0.12, L * 0.24, H * 0.55, -0.15, 0, Math.PI * 2);
    ctx.ellipse(-L * 0.12, -H * 0.22, L * 0.26, H * 0.48, 0.25, 0, Math.PI * 2);
    ctx.ellipse(-L * 0.44, H * 0.05, L * 0.14, H * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(22, 24, 28, 0.72)';
    ctx.beginPath();
    ctx.ellipse(L * 0.05, -H * 0.28, L * 0.09, H * 0.22, 0.3, 0, Math.PI * 2);
    ctx.ellipse(-L * 0.3, -H * 0.08, L * 0.07, H * 0.18, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (pat === 'armor') {
    // Ancient bony scutes along dorsal & lateral ridge
    ctx.fillStyle = 'rgba(255, 248, 224, 0.26)';
    ctx.strokeStyle = 'rgba(12, 18, 22, 0.42)';
    ctx.lineWidth = 1;
    for (let i = -4; i <= 3; i++) {
      const sx = i * L * 0.12;
      ctx.beginPath();
      ctx.moveTo(sx + L * 0.06, -H * 0.1);
      ctx.lineTo(sx, -H * 0.32);
      ctx.lineTo(sx - L * 0.05, -H * 0.1);
      ctx.lineTo(sx, H * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (pat === 'glow') {
    // Deep-sea bioluminescent lateral photophores
    ctx.fillStyle = accent;
    for (let i = -4; i <= 3; i++) {
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(i * L * 0.11, -H * 0.04 + Math.sin(i) * H * 0.1, Math.max(1.1, L * 0.025), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle realistic scale crescents (stronger on closeup)
  if (isCloseup || pat === 'scales') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = isCloseup ? 0.9 : 0.65;
    const stepX = L * 0.11;
    const stepY = H * 0.34;
    for (let row = -2; row <= 1; row++) {
      for (let col = -4; col <= 2; col++) {
        const sx = col * stepX + (row % 2 === 0 ? stepX * 0.5 : 0);
        const sy = row * stepY;
        ctx.beginPath();
        ctx.arc(sx, sy, stepX * 0.46, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
      }
    }
  }

  // Natural lateral line
  ctx.strokeStyle = 'rgba(255, 252, 240, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(L * 0.35, -H * 0.08);
  ctx.quadraticCurveTo(0, -H * 0.2, -L * 0.62, 0);
  ctx.stroke();

  ctx.restore();
}

// ==================== 1. FUSIFORM (写实梭形骨鱼：鲤/鳜/锦鲤/鲷/石斑/金枪鱼/鲟) ====================
function drawFusiform(ctx, sp, L, wag, time, dorsal, belly, fin, accent, isCloseup) {
  const H = L * 0.34;
  const tailY = wag * L * 0.13;

  // Back fins (dorsal, anal, pelvic) — translucent with skeletal rays
  ctx.save();
  ctx.globalAlpha = isCloseup ? 0.85 : 0.72;
  ctx.fillStyle = fin;

  // Dorsal fin
  ctx.beginPath();
  ctx.moveTo(L * 0.18, -H * 0.78);
  ctx.quadraticCurveTo(-L * 0.06, -H * 1.62, -L * 0.34, -H * 1.15);
  ctx.quadraticCurveTo(-L * 0.4, -H * 0.65, -L * 0.36, -H * 0.46);
  ctx.closePath();
  ctx.fill();
  drawFinRays(ctx, -L * 0.08, -H * 0.62, [
    [L * 0.08, -H * 1.25], [-L * 0.06, -H * 1.44], [-L * 0.22, -H * 1.26], [-L * 0.33, -H * 1.04],
  ], accent);

  // Anal fin
  ctx.beginPath();
  ctx.moveTo(-L * 0.14, H * 0.65);
  ctx.quadraticCurveTo(-L * 0.32, H * 1.25, -L * 0.48, H * 0.65);
  ctx.lineTo(-L * 0.38, H * 0.35);
  ctx.closePath();
  ctx.fill();

  // Pelvic fin
  ctx.beginPath();
  ctx.moveTo(L * 0.18, H * 0.66);
  ctx.quadraticCurveTo(L * 0.02, H * 1.22, -L * 0.08, H * 0.82);
  ctx.closePath();
  ctx.fill();

  // Forked Caudal Tail Fin (写实叉形尾鳍)
  ctx.beginPath();
  ctx.moveTo(-L * 0.62, -H * 0.18);
  ctx.quadraticCurveTo(-L * 0.92, -H * 0.92 + tailY, -L * 1.18, -H * 1.05 + tailY);
  ctx.quadraticCurveTo(-L * 0.94, tailY * 0.45, -L * 0.9, tailY * 0.5);
  ctx.quadraticCurveTo(-L * 0.94, tailY * 0.55, -L * 1.16, H * 1.02 + tailY);
  ctx.quadraticCurveTo(-L * 0.92, H * 0.88 + tailY, -L * 0.62, H * 0.18);
  ctx.closePath();
  ctx.fill();
  drawFinRays(ctx, -L * 0.68, 0, [
    [-L * 1.08, -H * 0.82 + tailY], [-L * 0.96, -H * 0.38 + tailY * 0.7],
    [-L * 0.96, H * 0.38 + tailY * 0.7], [-L * 1.06, H * 0.8 + tailY],
  ], accent);
  ctx.restore();

  // Main Sculpted Body Path
  const buildBodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(L * 0.78, H * 0.04); // tapered snout
    ctx.bezierCurveTo(L * 0.64, -H * 0.56, L * 0.22, -H * 0.96, -L * 0.16, -H * 0.72);
    ctx.bezierCurveTo(-L * 0.44, -H * 0.54, -L * 0.58, -H * 0.24, -L * 0.72, -H * 0.16);
    ctx.lineTo(-L * 0.72, H * 0.16);
    ctx.bezierCurveTo(-L * 0.58, H * 0.26, -L * 0.42, H * 0.62, -L * 0.12, H * 0.76);
    ctx.bezierCurveTo(L * 0.24, H * 0.94, L * 0.62, H * 0.54, L * 0.78, H * 0.04);
    ctx.closePath();
  };

  // Counter-shaded realistic gradient
  const grad = ctx.createLinearGradient(0, -H, 0, H);
  grad.addColorStop(0, mixHex(dorsal, '#091114', 0.28));
  grad.addColorStop(0.45, dorsal);
  grad.addColorStop(0.76, mixHex(dorsal, belly, 0.65));
  grad.addColorStop(1, belly);

  buildBodyPath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Clip & render naturalistic patterns/scales
  ctx.save();
  buildBodyPath();
  ctx.clip();
  drawBodyPattern(ctx, sp, L, H, dorsal, accent, isCloseup);

  // Subtle dorsal rim highlight
  const rim = ctx.createLinearGradient(0, -H, 0, -H * 0.2);
  rim.addColorStop(0, 'rgba(255,255,255,0.28)');
  rim.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rim;
  ctx.fillRect(-L, -H, L * 2, H * 0.8);
  ctx.restore();

  // Subtle crisp ink-wash contour
  buildBodyPath();
  ctx.strokeStyle = 'rgba(10, 18, 22, 0.45)';
  ctx.lineWidth = isCloseup ? 1.4 : 0.9;
  ctx.stroke();

  // Operculum (Gill plate curve) & Mouth crease
  ctx.strokeStyle = 'rgba(12, 20, 24, 0.52)';
  ctx.lineWidth = isCloseup ? 1.5 : 1.05;
  ctx.beginPath();
  ctx.arc(L * 0.46, 0, H * 0.62, Math.PI * 0.62, Math.PI * 1.38);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(L * 0.77, H * 0.08);
  ctx.quadraticCurveTo(L * 0.64, H * 0.16, L * 0.56, H * 0.12);
  ctx.stroke();

  // Foreground translucent Pectoral Fin (胸鳍)
  ctx.save();
  ctx.globalAlpha = 0.72;
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(L * 0.34, H * 0.24);
  ctx.quadraticCurveTo(L * 0.12, H * 0.72, L * 0.02, H * 0.56);
  ctx.quadraticCurveTo(L * 0.14, H * 0.24, L * 0.34, H * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Carp / Dragon Carp barbels (须)
  if (sp.rarity === 'boss' || sp.id === 'qingxi_carp' || sp.id === 'crimson_koi') {
    const whiskerLen = sp.rarity === 'boss' ? L * 0.42 : L * 0.16;
    ctx.strokeStyle = accent;
    ctx.lineWidth = sp.rarity === 'boss' ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(L * 0.68, H * 0.12);
    ctx.quadraticCurveTo(L * 0.86, H * 0.48 + Math.sin(time * 5) * 4, L * 0.7 + whiskerLen * 0.35, H * 0.85);
    ctx.stroke();
  }

  drawEye(ctx, L * 0.54, -H * 0.18, Math.max(2.3, L * 0.072), accent);
}

// ==================== 2. CATFISH / ANGLER (鲶形宽吻长须 / 鮟鱇) ====================
function drawCatfish(ctx, sp, L, wag, time, dorsal, belly, fin, accent, isCloseup) {
  const H = L * 0.32;
  const tailY = wag * L * 0.14;

  // Elongated low anal fin + rounded paddle caudal fin
  ctx.save();
  ctx.fillStyle = fin;
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.moveTo(L * 0.06, H * 0.55);
  ctx.quadraticCurveTo(-L * 0.48, H * 1.05 + tailY * 0.5, -L * 0.92, H * 0.42 + tailY);
  ctx.lineTo(-L * 0.82, -H * 0.1 + tailY * 0.8);
  ctx.closePath();
  ctx.fill();

  // Rounded paddle tail
  ctx.beginPath();
  ctx.moveTo(-L * 0.64, -H * 0.24);
  ctx.quadraticCurveTo(-L * 1.16, -H * 0.62 + tailY, -L * 1.12, tailY);
  ctx.quadraticCurveTo(-L * 1.16, H * 0.62 + tailY, -L * 0.64, H * 0.24);
  ctx.closePath();
  ctx.fill();

  // Small dorsal fin
  ctx.beginPath();
  ctx.moveTo(L * 0.24, -H * 0.68);
  ctx.quadraticCurveTo(L * 0.06, -H * 1.32, -L * 0.08, -H * 0.68);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Broad flattened head tapering to muscular tail
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(L * 0.76, H * 0.06);
    ctx.bezierCurveTo(L * 0.7, -H * 0.68, L * 0.22, -H * 0.88, -L * 0.22, -H * 0.52);
    ctx.bezierCurveTo(-L * 0.54, -H * 0.34, -L * 0.76, -H * 0.24, -L * 0.86, -H * 0.14 + tailY * 0.4);
    ctx.lineTo(-L * 0.86, H * 0.18 + tailY * 0.4);
    ctx.bezierCurveTo(-L * 0.54, H * 0.5, -L * 0.1, H * 0.84, L * 0.34, H * 0.76);
    ctx.bezierCurveTo(L * 0.64, H * 0.66, L * 0.78, H * 0.34, L * 0.76, H * 0.06);
    ctx.closePath();
  };

  const grad = ctx.createLinearGradient(0, -H, 0, H);
  grad.addColorStop(0, mixHex(dorsal, '#060a0d', 0.3));
  grad.addColorStop(0.55, dorsal);
  grad.addColorStop(1, belly);
  path();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  path();
  ctx.clip();
  drawBodyPattern(ctx, sp, L, H, dorsal, accent, isCloseup);
  ctx.restore();

  path();
  ctx.strokeStyle = 'rgba(8, 14, 18, 0.48)';
  ctx.lineWidth = isCloseup ? 1.3 : 0.9;
  ctx.stroke();

  // Realistic sweeping catfish barbels (长鱼须)
  ctx.strokeStyle = accent;
  ctx.lineWidth = isCloseup ? 1.8 : 1.35;
  ctx.beginPath();
  ctx.moveTo(L * 0.68, H * 0.16);
  ctx.bezierCurveTo(L * 1.02, H * 0.42 + Math.sin(time * 4) * 5, L * 0.88, H * 0.95, L * 0.46, H * 1.12);
  ctx.moveTo(L * 0.66, -H * 0.02);
  ctx.quadraticCurveTo(L * 0.95, -H * 0.22 + Math.cos(time * 4) * 3, L * 1.04, H * 0.22);
  ctx.stroke();

  // Bioluminescent head lure for Lantern Anglerfish!
  if (sp.id === 'lantern_angler') {
    ctx.strokeStyle = '#92b3ac';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(L * 0.44, -H * 0.56);
    ctx.quadraticCurveTo(L * 0.86, -H * 1.15, L * 0.98, -H * 0.38);
    ctx.stroke();
    const glow = ctx.createRadialGradient(L * 0.98, -H * 0.36, 1, L * 0.98, -H * 0.36, L * 0.24);
    glow.addColorStop(0, '#c8fff0');
    glow.addColorStop(1, 'rgba(120,255,220,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(L * 0.98, -H * 0.36, L * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }

  drawEye(ctx, L * 0.52, -H * 0.22, Math.max(2.1, L * 0.062), accent);
}

// ==================== 3. SWORDFISH / MARLIN / NARWHAL (长剑吻流线猎手) ====================
function drawSwordfish(ctx, sp, L, wag, dorsal, belly, fin, accent, isCloseup) {
  const H = L * 0.25;
  const tailY = wag * L * 0.12;

  // High sweeping sail/scythe dorsal fin + crisp crescent lunate tail
  ctx.save();
  ctx.fillStyle = fin;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(L * 0.24, -H * 0.72);
  ctx.quadraticCurveTo(L * 0.06, -H * 2.25, -L * 0.18, -H * 1.2);
  ctx.quadraticCurveTo(-L * 0.44, -H * 0.72, -L * 0.52, -H * 0.34);
  ctx.closePath();
  ctx.fill();

  // Sharp crescent lunate tail (新月尾)
  ctx.beginPath();
  ctx.moveTo(-L * 0.68, -H * 0.12);
  ctx.quadraticCurveTo(-L * 0.98, -H * 1.38 + tailY, -L * 1.18, -H * 1.52 + tailY);
  ctx.quadraticCurveTo(-L * 0.94, tailY * 0.45, -L * 0.86, tailY * 0.5);
  ctx.quadraticCurveTo(-L * 0.94, tailY * 0.55, -L * 1.16, H * 1.48 + tailY);
  ctx.quadraticCurveTo(-L * 0.96, H * 1.32 + tailY, -L * 0.68, H * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Razor-sharp sword bill / narwhal horn
  ctx.fillStyle = mixHex(dorsal, '#e8f4fa', 0.45);
  ctx.beginPath();
  ctx.moveTo(L * 0.62, -H * 0.22);
  ctx.lineTo(L * 1.26, -H * 0.06);
  ctx.lineTo(L * 0.62, H * 0.1);
  ctx.closePath();
  ctx.fill();

  // Sleek torpedo body
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(L * 0.72, 0);
    ctx.bezierCurveTo(L * 0.44, -H * 0.96, -L * 0.1, -H * 0.86, -L * 0.74, -H * 0.14);
    ctx.lineTo(-L * 0.74, H * 0.14);
    ctx.bezierCurveTo(-L * 0.1, H * 0.86, L * 0.44, H * 0.88, L * 0.72, 0);
    ctx.closePath();
  };

  const grad = ctx.createLinearGradient(0, -H, 0, H);
  grad.addColorStop(0, mixHex(dorsal, '#061221', 0.35));
  grad.addColorStop(0.5, dorsal);
  grad.addColorStop(1, belly);
  path();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  path();
  ctx.clip();
  drawBodyPattern(ctx, sp, L, H, dorsal, accent, isCloseup);
  ctx.restore();

  // Long swept pectoral fin
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(L * 0.26, H * 0.36);
  ctx.quadraticCurveTo(L * 0.02, H * 1.35, -L * 0.14, H * 0.85);
  ctx.closePath();
  ctx.fill();

  drawEye(ctx, L * 0.46, -H * 0.16, Math.max(2.2, L * 0.056), accent);
}

// ==================== 4. EEL / OARFISH / DRAGON EEL (多节正弦蛇形写实游动) ====================
function drawEel(ctx, sp, L, tailPhase, dorsal, belly, fin, accent, isCloseup) {
  const segs = 14;
  const span = L * 1.65;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; // 0 = head, 1 = tail tip
    const x = L * 0.72 - t * span;
    const amp = (0.04 + t * 0.22) * L;
    const y = Math.sin(tailPhase - t * 4.4) * amp;
    const halfH = Math.max(1.6, L * 0.155 * (1 - t * 0.78) * (0.8 + 0.25 * Math.sin(t * Math.PI)));
    pts.push({ x, y, halfH });
  }

  // Continuous translucent dorsal crest membrane
  ctx.save();
  ctx.fillStyle = fin;
  ctx.globalAlpha = 0.74;
  ctx.beginPath();
  ctx.moveTo(pts[1].x, pts[1].y - pts[1].halfH);
  for (let i = 2; i <= segs; i++) {
    ctx.lineTo(pts[i].x, pts[i].y - pts[i].halfH * 1.85);
  }
  for (let i = segs; i >= 1; i--) {
    ctx.lineTo(pts[i].x, pts[i].y - pts[i].halfH * 0.4);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Ribbon body polygon
  ctx.beginPath();
  ctx.moveTo(pts[0].x + L * 0.14, pts[0].y);
  for (let i = 0; i <= segs; i++) {
    ctx.lineTo(pts[i].x, pts[i].y - pts[i].halfH);
  }
  for (let i = segs; i >= 0; i--) {
    ctx.lineTo(pts[i].x, pts[i].y + pts[i].halfH);
  }
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, -L * 0.22, 0, L * 0.22);
  grad.addColorStop(0, mixHex(dorsal, '#090e14', 0.25));
  grad.addColorStop(0.55, dorsal);
  grad.addColorStop(1, belly);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(8, 12, 18, 0.45)';
  ctx.lineWidth = isCloseup ? 1.2 : 0.85;
  ctx.stroke();

  // Subtle spine shimmer
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    if (i === 0) ctx.moveTo(pts[i].x, pts[i].y - pts[i].halfH * 0.25);
    else ctx.lineTo(pts[i].x, pts[i].y - pts[i].halfH * 0.25);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  drawEye(ctx, pts[0].x - L * 0.02, pts[0].y - pts[0].halfH * 0.28, Math.max(2.0, L * 0.05), accent);
}

// ==================== 5. CEPHALOPOD (写实头足巨章 / 磷光鱿 / 鹦鹉螺) ====================
function drawCephalopod(ctx, sp, L, tailPhase, dorsal, belly, fin, accent, isCloseup) {
  const H = L * 0.38;

  // 6 sinuous undulating tentacles trailing behind (-X)
  for (let tIdx = 0; tIdx < 6; tIdx++) {
    const spread = (tIdx - 2.5) * 0.22;
    ctx.strokeStyle = tIdx % 2 === 0 ? dorsal : fin;
    ctx.lineWidth = Math.max(1.8, L * (0.075 - Math.abs(spread) * 0.04));
    ctx.beginPath();
    const sx = -L * 0.1;
    const sy = spread * H * 1.4;
    ctx.moveTo(sx, sy);
    const wave1 = Math.sin(tailPhase + tIdx * 0.9) * H * 0.42;
    const wave2 = Math.cos(tailPhase * 0.8 + tIdx * 1.1) * H * 0.55;
    ctx.bezierCurveTo(
      -L * 0.48, sy + wave1,
      -L * 0.84, sy * 1.35 - wave1 * 0.7,
      -L * 1.22, sy * 1.25 + wave2
    );
    ctx.stroke();
  }

  // Sculpted Mantle Dome
  const grad = ctx.createRadialGradient(L * 0.35, -H * 0.25, H * 0.1, L * 0.2, 0, L * 0.72);
  grad.addColorStop(0, mixHex(dorsal, belly, 0.48));
  grad.addColorStop(0.7, dorsal);
  grad.addColorStop(1, mixHex(dorsal, '#06080c', 0.4));

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(L * 0.82, 0);
  ctx.bezierCurveTo(L * 0.75, -H * 0.88, L * 0.04, -H * 0.92, -L * 0.18, -H * 0.42);
  ctx.lineTo(-L * 0.18, H * 0.42);
  ctx.bezierCurveTo(L * 0.04, H * 0.92, L * 0.75, H * 0.88, L * 0.82, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,10,16,0.45)';
  ctx.lineWidth = isCloseup ? 1.3 : 0.9;
  ctx.stroke();

  // Bioluminescent mantle flecks
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(L * (0.12 + i * 0.15), -H * 0.22 + (i % 2) * H * 0.34, L * 0.03, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawEye(ctx, -L * 0.04, -H * 0.26, Math.max(2.6, L * 0.075), accent);
}

// ==================== 6. RAY / MANTA / HALIBUT (翼状蝠鲼/炎鳐/巨鲆) ====================
function drawRay(ctx, sp, L, wag, dorsal, belly, fin, accent, isCloseup) {
  const wingFlap = wag * L * 0.18;
  const H = L * 0.58;

  // Slender whip tail
  ctx.strokeStyle = dorsal;
  ctx.lineWidth = Math.max(1.8, L * 0.055);
  ctx.beginPath();
  ctx.moveTo(-L * 0.4, 0);
  ctx.quadraticCurveTo(-L * 0.82, wingFlap * 0.35, -L * 1.24, -wingFlap * 0.25);
  ctx.stroke();

  // Diamond pectoral wings
  const grad = ctx.createLinearGradient(0, -H, 0, H);
  grad.addColorStop(0, mixHex(dorsal, '#060c12', 0.25));
  grad.addColorStop(0.5, dorsal);
  grad.addColorStop(1, belly);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(L * 0.7, 0);
  ctx.bezierCurveTo(L * 0.35, -H * 0.42, L * 0.04, -H * 1.05 + wingFlap, -L * 0.16, -H * 0.96 + wingFlap);
  ctx.bezierCurveTo(-L * 0.32, -H * 0.42, -L * 0.45, -H * 0.2, -L * 0.54, 0);
  ctx.bezierCurveTo(-L * 0.45, H * 0.2, -L * 0.32, H * 0.42, -L * 0.16, H * 0.96 - wingFlap * 0.6);
  ctx.bezierCurveTo(L * 0.04, H * 1.05 - wingFlap * 0.6, L * 0.35, H * 0.42, L * 0.7, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(8, 14, 20, 0.45)';
  ctx.lineWidth = isCloseup ? 1.3 : 0.9;
  ctx.stroke();

  // Wing margin accent line
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(L * 0.56, -H * 0.12);
  ctx.quadraticCurveTo(L * 0.02, -H * 0.76 + wingFlap * 0.8, -L * 0.16, -H * 0.84 + wingFlap);
  ctx.stroke();
  ctx.globalAlpha = 1;

  drawEye(ctx, L * 0.42, -H * 0.18, Math.max(2.1, L * 0.052), accent);
}

// ==================== 7. WHALE / MOSASAUR / KUNPENG (古兽巨鲸 / 沧龙 / 鲲鹏) ====================
function drawWhaleOrDragon(ctx, sp, L, wag, time, dorsal, belly, fin, accent, isCloseup) {
  const H = L * 0.34;
  const flukeY = wag * L * 0.14;
  const isKunpeng = sp.id === 'kunpeng_beast';

  // Massive caudal flukes (巨尾鳍)
  ctx.save();
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(-L * 0.68, -H * 0.16);
  ctx.bezierCurveTo(-L * 0.98, -H * 0.8 + flukeY, -L * 1.24, -H * 1.18 + flukeY, -L * 1.28, -H * 0.95 + flukeY);
  ctx.quadraticCurveTo(-L * 1.04, flukeY * 0.5, -L * 0.98, flukeY * 0.55);
  ctx.quadraticCurveTo(-L * 1.04, flukeY * 0.6, -L * 1.26, H * 0.95 + flukeY);
  ctx.bezierCurveTo(-L * 1.2, H * 1.15 + flukeY, -L * 0.96, H * 0.78 + flukeY, -L * 0.68, H * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Massive sculpted body
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(L * 0.82, H * 0.06);
    ctx.bezierCurveTo(L * 0.74, -H * 0.78, L * 0.2, -H * 0.98, -L * 0.24, -H * 0.64);
    ctx.bezierCurveTo(-L * 0.54, -H * 0.42, -L * 0.68, -H * 0.22, -L * 0.82, -H * 0.14);
    ctx.lineTo(-L * 0.82, H * 0.16);
    ctx.bezierCurveTo(-L * 0.52, H * 0.44, -L * 0.1, H * 0.86, L * 0.34, H * 0.76);
    ctx.bezierCurveTo(L * 0.68, H * 0.68, L * 0.84, H * 0.36, L * 0.82, H * 0.06);
    ctx.closePath();
  };

  const grad = ctx.createLinearGradient(0, -H, 0, H);
  grad.addColorStop(0, mixHex(dorsal, '#060812', 0.25));
  grad.addColorStop(0.55, dorsal);
  grad.addColorStop(1, belly);
  path();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  path();
  ctx.clip();
  drawBodyPattern(ctx, sp, L, H, dorsal, accent, isCloseup);
  ctx.restore();

  path();
  ctx.strokeStyle = 'rgba(8, 12, 20, 0.5)';
  ctx.lineWidth = isCloseup ? 1.5 : 1;
  ctx.stroke();

  // Powerful pectoral flipper (for Kunpeng: sweeping golden wing-fin!)
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(L * 0.28, H * 0.32);
  if (isKunpeng) {
    const wingY = Math.sin(time * 3.5) * H * 0.2;
    ctx.bezierCurveTo(L * 0.04, H * 1.55 + wingY, -L * 0.42, H * 1.48 + wingY, -L * 0.52, H * 0.75);
  } else {
    ctx.bezierCurveTo(L * 0.08, H * 1.18, -L * 0.16, H * 1.04, -L * 0.2, H * 0.48);
  }
  ctx.closePath();
  ctx.fill();

  // Jaw line
  ctx.strokeStyle = 'rgba(10, 14, 18, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(L * 0.8, H * 0.24);
  ctx.quadraticCurveTo(L * 0.55, H * 0.32, L * 0.38, H * 0.2);
  ctx.stroke();

  drawEye(ctx, L * 0.5, -H * 0.14, Math.max(2.4, L * 0.052), accent);
}

// ==================== 8. TURTLE BEAST (远古神兽 · 沧溟玄武) ====================
function drawTurtleBeast(ctx, sp, L, wag, time, dorsal, belly, fin, accent, isCloseup) {
  const H = L * 0.42;

  // Sinuous serpent tail (-X)
  ctx.strokeStyle = fin;
  ctx.lineWidth = Math.max(3, L * 0.09);
  ctx.beginPath();
  ctx.moveTo(-L * 0.45, H * 0.08);
  ctx.bezierCurveTo(
    -L * 0.78, -H * 0.45 + wag * 12,
    -L * 1.05, H * 0.55 - wag * 10,
    -L * 1.24, -H * 0.18 + Math.sin(time * 4) * 6
  );
  ctx.stroke();

  // Powerful webbed sea flippers
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(L * 0.26, H * 0.34);
  ctx.quadraticCurveTo(L * 0.06, H * 1.15, -L * 0.12, H * 0.86);
  ctx.quadraticCurveTo(L * 0.02, H * 0.46, L * 0.26, H * 0.34);
  ctx.moveTo(-L * 0.22, H * 0.34);
  ctx.quadraticCurveTo(-L * 0.42, H * 0.96, -L * 0.56, H * 0.74);
  ctx.closePath();
  ctx.fill();

  // Armored Head
  ctx.fillStyle = mixHex(dorsal, belly, 0.3);
  ctx.beginPath();
  ctx.moveTo(L * 0.45, -H * 0.12);
  ctx.quadraticCurveTo(L * 0.84, -H * 0.32, L * 0.88, H * 0.04);
  ctx.quadraticCurveTo(L * 0.74, H * 0.32, L * 0.42, H * 0.24);
  ctx.closePath();
  ctx.fill();

  // Mountainous Hexagonal Carapace (玄甲龟背)
  const shellGrad = ctx.createLinearGradient(0, -H, 0, H * 0.45);
  shellGrad.addColorStop(0, mixHex(dorsal, accent, 0.25));
  shellGrad.addColorStop(0.55, dorsal);
  shellGrad.addColorStop(1, '#102124');
  ctx.fillStyle = shellGrad;
  ctx.beginPath();
  ctx.moveTo(-L * 0.56, H * 0.22);
  ctx.bezierCurveTo(-L * 0.5, -H * 0.98, L * 0.42, -H * 0.98, L * 0.5, H * 0.22);
  ctx.quadraticCurveTo(0, H * 0.42, -L * 0.56, H * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = isCloseup ? 1.8 : 1.2;
  ctx.stroke();

  // Carapace ridge lines
  ctx.strokeStyle = 'rgba(245, 210, 118, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-L * 0.32, -H * 0.36);
  ctx.lineTo(0, -H * 0.62);
  ctx.lineTo(L * 0.28, -H * 0.34);
  ctx.moveTo(0, -H * 0.62);
  ctx.lineTo(0, H * 0.28);
  ctx.stroke();

  drawEye(ctx, L * 0.68, -H * 0.04, Math.max(2.3, L * 0.056), accent);
}

/**
 * Generates a cached crisp data-URL naturalistic illustration for Codex cards!
 */
export function getFishIllustrationUrl(sp, width = 128, height = 64) {
  const key = `${sp.id}_${width}x${height}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  if (typeof document === 'undefined') return '';

  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  // Subtle parchment-ink backdrop wash
  const bg = ctx.createRadialGradient(width * 0.5, height * 0.5, 4, width * 0.5, height * 0.5, width * 0.55);
  bg.addColorStop(0, 'rgba(231, 190, 99, 0.14)');
  bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width * 0.52, height * 0.52);
  const fitScale = Math.min(1.05, (width * 0.34) / Math.max(24, sp.sizePx));
  drawRealisticFish(ctx, sp, { scale: fitScale, tailPhase: 0.4, time: 0.5, detail: 'closeup' });
  ctx.restore();

  const url = c.toDataURL('image/png');
  thumbCache.set(key, url);
  return url;
}
