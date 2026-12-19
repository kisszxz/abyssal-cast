// Decorative elements share the 720-wide world space. No physics or hit testing here.
module.exports = function painter(ctx, text, plate) {
  const brass='#deb979', ivory='#fff0c9';
  function fade(y,end,from,to) {
    const g=ctx.createLinearGradient(0,y,0,end);
    g.addColorStop(0,from); g.addColorStop(1,to);
    ctx.fillStyle=g; ctx.fillRect(-720,y,2160,end-y);
  }
  function circle(x,y,r,fill,edge,line=1) {
    ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI);
    if(fill) { ctx.fillStyle=fill; ctx.fill(); }
    if(edge) { ctx.lineWidth=line; ctx.strokeStyle=edge; ctx.stroke(); }
  }
  function glow(x,y,r,color) {
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color); g.addColorStop(1,'rgba(255,176,61,0)');
    ctx.fillStyle=g; ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function ripple(x,y,r,alpha) {
    ctx.save(); ctx.translate(x,y); ctx.scale(1,.19); ctx.globalAlpha=alpha;
    circle(0,0,r,null,'#fff6c6',3); ctx.restore();
  }
  function plaque(label,x,y,active) {
    ctx.save(); ctx.translate(x,y);
    const h=label.length*32+30;
    plate(-27,-h/2,54,h,active?'#903d27':'#41291e',brass,6);
    ctx.lineWidth=1; ctx.strokeStyle='#b99059'; ctx.strokeRect(-22,-h/2+6,44,h-12);
    label.split('').forEach((ch,i)=>text(ch,0,(i-(label.length-1)/2)*32,27,ivory));
    circle(0,h/2+6,5,brass);
    ctx.fillStyle='#aa3923'; ctx.fillRect(-4,h/2+10,8,18);
    ctx.restore();
  }
  function treasure(kind,x,y) {
    ctx.save(); ctx.translate(x,y);
    circle(0,0,23,'rgba(4,38,43,.65)','rgba(217,199,135,.63)',1.5);
    if(kind==='coin') {
      circle(0,0,13,'#dfad55','#ffebaa',2);
      circle(0,0,10,null,'#98622b',1.4);
      ctx.fillStyle='#624326'; ctx.fillRect(-4,-4,8,8);
    } else if(kind==='chest') {
      plate(-14,-11,28,22,'#834124',brass,4);
      ctx.fillStyle=brass; ctx.fillRect(-14,-3,28,2);
      ctx.fillRect(-9,-10,2,20); ctx.fillRect(7,-10,2,20);
      ctx.fillStyle=ivory; ctx.fillRect(-3,-5,6,8);
    } else {
      ctx.rotate(.56);
      plate(-8,-12,16,24,'#55b9aa','#baf5d6',3);
      ctx.fillStyle=ivory;
      for(const dy of [-13,10]) ctx.fillRect(-11,dy,22,3);
      for(const dy of [-7,-2,3]) ctx.fillRect(-7,dy,14,1);
    }
    ctx.restore();
  }
  function rod(x,y,dir,load,reach) {
    const rise=99-load*72;
    ctx.save(); ctx.translate(x,y); ctx.scale(dir,1); ctx.lineCap='round';
    let prevX=0,prevY=0;
    for(let i=1;i<=20;i++){
      const t=i/20;
      const px=reach*t, py=-rise*t-(90+load*126)*t*(1-t);
      ctx.strokeStyle=i%5===0?'#b88c4a':i<5?'#58351e':'#392a20';
      ctx.lineWidth=4.7-3.45*t;
      ctx.beginPath(); ctx.moveTo(prevX,prevY); ctx.lineTo(px,py); ctx.stroke();
      prevX=px; prevY=py;
    }
    ctx.restore();
    return [x+dir*reach,y-rise];
  }
  function reel(x,y,label) {
    circle(x,y,99,'#072929','#927543',3);
    const enamel=ctx.createLinearGradient(x-40,y-90,x+44,y+90);
    enamel.addColorStop(0,'#449581'); enamel.addColorStop(.54,'#227365'); enamel.addColorStop(1,'#0f4845');
    circle(x,y,91,enamel,brass,4);
    circle(x,y,63,null,'rgba(244,205,133,.36)',1.5);
    circle(x,y,82,null,'#83b7a1',1);
    for(let i=0;i<40;i++){
      const a=i*Math.PI/20;
      circle(x+75*Math.cos(a),y+75*Math.sin(a),i%5===0?2.4:1,'#dabe84');
    }
    text(label.slice(0,2),x,y-20,33,ivory);
    text(label.slice(2),x,y+20,33,ivory);
  }
  function battle(tension,progress,surge) {
    const danger=tension>75;
    const shade=danger?'#ff8766':brass;
    const x=360,y=1132;
    reel(x,y,danger?'松手降压':surge?'冲刺松手':'按住收线');
    ctx.save();
    ctx.lineCap='round'; ctx.lineWidth=10;
    for(const [part,color] of [[1,'#385751'],[tension/100,shade]]) {
      ctx.beginPath(); ctx.arc(x,y,110,-Math.PI/2,Math.PI*(part*2-.5));
      ctx.strokeStyle=color; ctx.stroke();
    }
    ctx.restore();
    text('张力',124,1110,26,ivory);
    text(Math.round(tension)+'%',124,1157,35,shade);
    text('拉近',583,1110,26,ivory);
    text(Math.round(progress)+'%',583,1157,35,'#8ce6c8');
    plate(654,522,33,354,'rgba(3,38,41,.78)',brass,12);
    const h=332*progress/100;
    ctx.fillStyle='#66d4b9';ctx.fillRect(664,865-h,13,h);
    for(let i=0;i<=10;i++) {
      ctx.fillStyle=ivory;ctx.fillRect(656,864-i*33.2,i%5===0?18:10,2);
    }
    circle(670,865-h,6,ivory);
  }
  function scroll(r,age,drawFish,name) {
    const item=r.catchItem;
    const u=1-Math.pow(1-Math.min(1,age/.34),3);
    const top=586-282*u,bottom=586+282*u;
    ctx.save();
    ctx.beginPath();ctx.rect(74,top,572,bottom-top);ctx.clip();
    const g=ctx.createLinearGradient(74,0,646,0);
    for(const [at,color] of [[0,'#cbad71'],[.08,'#f2dfb5'],[.5,'#fff6db'],[.92,'#f2dfb5'],[1,'#cbad71']]) g.addColorStop(at,color);
    ctx.fillStyle=g; ctx.fillRect(74,300,572,580);
    ctx.strokeStyle='#ba9453'; ctx.lineWidth=2; ctx.strokeRect(95,330,530,511);
    const ink='#253e39';
    text('山 海 鱼 谱    ·    '+(r.waterName || (r.species?.waterId==='luhua'?'芦 花 幽 泽':'青 溪 古 渡')),344,388,24,'#86643a');
    if(item) {
      const seal=r.isNewVariant?'异珍':r.isNewSpecies?'初获':r.isRecordBreak?'破纪':'渔获';
      ctx.save();ctx.translate(559,422);ctx.rotate(.09);
      plate(-24,-42,48,84,'#a23825','#b85b39',4);
      text(seal[0],0,-17,30,ivory);text(seal[1],0,17,30,ivory);ctx.restore();
      if(r.isRareTier || r.isVariant) glow(360,531,210,'rgba(255,203,79,.5)');
      drawFish(item.fishId,item.variant,360,539,350);
      text(name,360,690,43,ink,465);
      text(item.weight+' 斤    ·    '+item.stars+' 星    ·    '+item.price+' 文',360,776,28,ink);
    } else {
      text(r.type==='SNAPPED'?'鱼线绷断了':'鱼儿逃走了',360,538,44,ink);
      text('收线时留意张力，适时松手',360,687,28,ink);
    }
    ctx.restore();
    for (const y of [top,bottom]) {
      plate(48,y-14,624,28,'#724429',brass,5);
      for(const x of [56,644])plate(x,y-17,20,34,'#bc8948',ivory,3);
    }
  }
  return {battle,scroll,fade,circle,glow,ripple,plaque,treasure,rod,reel};
};
