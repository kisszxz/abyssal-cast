// Adapted from the web renderer's drawIndependentAngler, in boat-local coordinates.
module.exports = function drawAngler(ctx, seatX, seatY, t, phase, fightTension = 0) {
    const isFighting = phase === 'FIGHT';
    const leanBack = isFighting ? -0.14 - (fightTension / 100) * 0.12 : phase === 'BITE' ? -0.1 : 0;
    const breath = Math.sin(t * 2.4) * 1.1;

    ctx.save();
    ctx.translate(seatX, seatY);

    // 坐垫与双腿下摆（贴合船板阴影）
    ctx.fillStyle = 'rgba(12, 24, 24, 0.34)';
    ctx.beginPath();
    ctx.save(); ctx.translate(2,2); ctx.scale(1,5/19); ctx.arc(0,0,19,0,Math.PI*2); ctx.restore();
    ctx.fill();

    ctx.fillStyle = '#1D3335';
    ctx.beginPath();
    ctx.moveTo(-14, 1);
    ctx.quadraticCurveTo(2, -7, 17, 1);
    ctx.lineTo(13, 5);
    ctx.lineTo(-12, 5);
    ctx.closePath();
    ctx.fill();

    // 上身与青布长衫（搏鱼时随拉力微微后仰）
    ctx.save();
    ctx.rotate(leanBack);

    ctx.fillStyle = '#1E3C3B';
    ctx.strokeStyle = '#0F2224';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.quadraticCurveTo(-13, -22, -4, -31 + breath);
    ctx.lineTo(8, -30 + breath);
    ctx.quadraticCurveTo(13, -18, 12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 素色蓑衣披肩（柔和棕黄竹丝质感，呼应原画风）
    const cloakGrad = ctx.createLinearGradient(-12, -32, 11, -10);
    cloakGrad.addColorStop(0, '#B5945B');
    cloakGrad.addColorStop(0.55, '#8A6B3E');
    cloakGrad.addColorStop(1, '#5D4426');
    ctx.fillStyle = cloakGrad;
    ctx.beginPath();
    ctx.moveTo(-14, -12 + breath);
    ctx.quadraticCurveTo(-11, -28 + breath, -2, -32 + breath);
    ctx.lineTo(8, -30 + breath);
    ctx.quadraticCurveTo(12, -21 + breath, 10, -13 + breath);
    ctx.quadraticCurveTo(-2, -10 + breath, -14, -12 + breath);
    ctx.closePath();
    ctx.fill();

    // 蓑衣细纹
    ctx.strokeStyle = 'rgba(245, 224, 176, 0.35)';
    ctx.lineWidth = 0.8;
    for (let s = -9; s <= 6; s += 4) {
      ctx.beginPath();
      ctx.moveTo(s, -28 + breath);
      ctx.lineTo(s - 2, -14 + breath);
      ctx.stroke();
    }

    // 侧颜与胡须剪影
    ctx.fillStyle = '#D7B28E';
    ctx.beginPath();
    ctx.arc(3.5, -34 + breath, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3B2D24';
    ctx.beginPath();
    ctx.arc(7.5, -31.5 + breath, 2.2, 0, Math.PI);
    ctx.fill();

    // 江南竹编斗笠
    const hatGrad = ctx.createLinearGradient(-22, -46, 22, -35);
    hatGrad.addColorStop(0, '#866639');
    hatGrad.addColorStop(0.48, '#C8A769');
    hatGrad.addColorStop(1, '#6B4F2B');
    ctx.fillStyle = hatGrad;
    ctx.strokeStyle = '#4B361D';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-22, -36 + breath);
    ctx.quadraticCurveTo(2, -52 + breath, 24, -36 + breath);
    ctx.quadraticCurveTo(2, -32 + breath, -22, -36 + breath);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 前伸握竿手臂与手腕
    const wristLocalX = 19;
    const wristLocalY = -19 + breath + (isFighting ? -3 : 0);
    ctx.strokeStyle = '#1E3C3B';
    ctx.lineWidth = 5.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(5, -23 + breath);
    ctx.quadraticCurveTo(13, -19 + breath, wristLocalX, wristLocalY);
    ctx.stroke();

    ctx.fillStyle = '#D7B28E';
    ctx.beginPath();
    ctx.arc(wristLocalX, wristLocalY, 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();

    // 将旋转后的局部手腕坐标换算回船体局部坐标系作为精确竿根
    const cosL = Math.cos(leanBack);
    const sinL = Math.sin(leanBack);
    const lx = 19;
    const ly = -19 + breath + (isFighting ? -3 : 0);
    return {
      x: seatX + lx * cosL - ly * sinL,
      y: seatY + lx * sinL + ly * cosL,
    };
};

