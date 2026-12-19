const {RARITY_META}=require('./src/config/fish.js');
const {getVariantMeta}=require('./src/config/variants.js');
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
  // Use the same 720-unit drawing space as the river and leave the reel visible.
  function specimen(r,age,drawFish) {
    const sp=r.species,item=r.catchItem;
    const variant=r.isVariant?getVariantMeta(item.variant):null;
    const tint=variant?variant.sealColor:sp.rarity==='secret'?'#604577':r.isRareTier?'#88571d':'#18685e';
    ctx.save();
    ctx.translate(0,14*Math.pow(1-Math.min(1,age/.24),3));
    plate(55,295,612,405,'rgba(4,24,27,.22)','transparent',18);
    const sheet=ctx.createLinearGradient(0,288,0,692);
    sheet.addColorStop(0,'#fbf4e5');sheet.addColorStop(1,'#ecdec0');
    plate(54,288,612,404,sheet,'#12393a',17);
    plate(64,298,592,384,'transparent','rgba(117,95,56,.28)',12);
    const header=r.isVariant?'山海异珍 · '+getVariantMeta(item.variant).name:'山海博物志';
    text(header+' · '+RARITY_META[sp.rarity].label+' · '+r.waterName,360,324,20,tint,506,true);
    ctx.fillStyle='rgba(89,75,46,.22)';ctx.fillRect(102,342,516,1.5);
    const wash=ctx.createRadialGradient(360,420,0,360,420,144);
    wash.addColorStop(0,variant?variant.glowColor:r.isRareTier?'rgba(201,148,56,.27)':'rgba(42,125,110,.19)');
    wash.addColorStop(1,'rgba(42,125,110,0)');
    ctx.fillStyle=wash;ctx.fillRect(211,345,298,161);
    drawFish(item.fishId,item.variant,360,417,276,1,age*3);
    function stamp(label,x,color='#a63927'){
      ctx.save();ctx.translate(x,409);ctx.rotate(x>360?.07:-.07);
      plate(-21,-37,42,74,color,color,5);
      ctx.strokeStyle='#edbc8d';ctx.lineWidth=1;ctx.strokeRect(-17,-33,34,66);
      text(label[0],0,-15,24,ivory);text(label[1],0,15,24,ivory);ctx.restore();
    }
    if(variant)stamp(variant.sealText,589,variant.sealColor);
    if(r.isNewVariant)stamp('首珍',131);
    else if(r.isNewSpecies)stamp('初获',variant?131:589);
    else if(r.isRecordBreak||r.isVariantRecordBreak)stamp('破纪',variant?131:589);
    ctx.fillStyle='#112f33';ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.font='bold 35px "Kaiti SC","STKaiti","Noto Serif CJK SC",serif';
    ctx.fillText(variant?variant.name+' · '+sp.name:sp.name,360,501,504);
    const lore=sp.lore.replace(/^【[^】]+】/,'');
    const lines=variant?[variant.loreHint,lore]:[lore];
    if(!variant && lore.length>28){
      let split=Math.ceil(lore.length/2);
      const pause=lore.indexOf('，',split-5);
      if(pause>=0 && pause<=split+5)split=pause+1;
      lines.splice(0,1,lore.slice(0,split),lore.slice(split));
    }
    lines.slice(0,2).forEach((line,i)=>text(line,360,lines.length>1?536+i*24:540,20,'#3a4238',548));
    text(item.weight.toFixed(2)+' 斤',249,596,24,'#774714',152,true);
    for(let i=0;i<3;i++){
      ctx.beginPath();
      for(let j=0;j<10;j++){
        const a=j*Math.PI/5-Math.PI/2,radius=j%2?5:12;
        const x=360+(i-1)*26+radius*Math.cos(a),y=596+radius*Math.sin(a);
        if(j)ctx.lineTo(x,y);else ctx.moveTo(x,y);
      }
      ctx.closePath();ctx.strokeStyle='#88521c';ctx.lineWidth=1.5;ctx.stroke();
      if(i<item.stars){ctx.fillStyle='#995f1e';ctx.fill();}
    }
    text('估价 '+item.price+' 文',484,596,24,'#774714',156,true);
    const notes=[];
    if(r.isNewVariant)notes.push('首获山海异珍');
    if(r.isNewSpecies)notes.push('初入图鉴');
    if(r.isRecordBreak)notes.push('超越旧纪 +'+(item.weight-r.previousMaxWeight).toFixed(2)+' 斤');
    else if(r.isVariantRecordBreak)notes.push('异珍新纪录');
    notes.push(r.waterName+'鱼谱 '+r.waterCodexCaught+'/'+r.waterCodexTotal);
    text(notes.join('  ｜  '),360,630,19,tint,536,true);
    const status=r.storedInBackpack?'已收入随身鱼护'+(item.protected?' · 已保护':' · 请于下方选择操作'):
      '鱼护已满 · 已自动售得 '+r.autoSoldGold+' 文';
    text(status,360,660,19,'#435249',534);
    ctx.restore();
  }
  return {battle,specimen,fade,circle,glow,ripple,plaque,treasure,rod,reel};
};
