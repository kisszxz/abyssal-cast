const {computeWeedBands}=require('./src/render/luhuaWeed.js');
const {LUHUA_WEATHER_GRADES, LUHUA_FIREFLY_CONFIG}=require('./src/config/luhua.js');
const {ART_ASSETS}=require('./src/config/artAssets.js');
const {depthToY, STAGE_W, WATER_SURFACE_Y}=require('./src/engine/fishing.js');
const layers=ART_ASSETS.scenes.luhua.layers;

// All cues use the same world coordinates as FishingSimulation. Only scenery drifts.
module.exports=function marsh(ctx,art,paint,sim,fishArt,text) {
  function layer(id,x,y,w,ax,ay,turn=0) {
    const image=art[id];
    if (!image?.width) return;
    const h=w*image.height/image.width;
    ctx.save(); ctx.translate(x,y); ctx.rotate(turn);
    ctx.drawImage(image,-w*ax,-h*ay,w,h); ctx.restore();
  }
  function background(top,t,water) {
    const grade=LUHUA_WEATHER_GRADES[sim.weather.id];
    const skyH=WATER_SURFACE_Y-top;
    if(art.surface) ctx.drawImage(art.surface,0,top,720,skyH);
    else paint.fade(top,340,'#ffdca6','#888465');
    if(art.depth) ctx.drawImage(art.depth,0,340,720,665);
    else paint.fade(340,1005,'#658760','#082433');
    for(const {key,box:[u,v,w],anchor:[ax,ay],opacity,zGroup,swayPivotBottom} of layers) {
      ctx.save(); ctx.globalAlpha=opacity;
      if(zGroup==='underwater_back') {
        ctx.beginPath();ctx.rect(0,340,720,665);ctx.clip();
      }
      const y=v<.323?340+(v-.323)*1000:340+(v-.323)*982;
      if(key==='egret') layer(key,800-(t*22+355)%890,151+Math.sin(t*.6)*12,90,ax,ay);
      else layer(key,u*720,y+(key==='lotus'?Math.sin(t*2)*3:0),w*720,ax,ay,swayPivotBottom?Math.sin(t*.88+u)*.04:0);
      ctx.restore();
    }
    ctx.fillStyle=grade.skyTint;ctx.fillRect(0,top,720,skyH);
    ctx.fillStyle=grade.waterTint;ctx.fillRect(0,340,720,665);
    ctx.fillStyle=grade.surfaceRibbon;ctx.fillRect(0,339,720,2);
    const {minM,maxM}=water.mechanics.weedZone;
    const bed=depthToY(maxM,water.maxDepth);
    const high=depthToY(minM,water.maxDepth);
    for(const band of computeWeedBands(1600,sim.weedGaps,88)){
      const x=band.x-sim.cameraX, image=art['weed-'+band.seed];
      if(x>720 || x+band.w<0) continue;
      const h=(bed-high)/145;
      if(image){
        ctx.save();
        ctx.translate(x,bed);
        ctx.transform(1,0,.024*Math.sin(t*1.2+band.seed),1,0,0);
        ctx.drawImage(image,0,-157*h,band.w,169*h);
        ctx.restore();
      } else text('缠草带',x+band.w/2,bed-25,21,'#ddce97');
      if(sim.weedTangled && sim.hookX>=band.x && sim.hookX<=band.x+band.w){
        paint.glow(sim.hookX-sim.cameraX,depthToY(sim.hookDepth,water.maxDepth),44,'rgba(255,209,88,.55)');
      }
    }
    if(['SINKING','HOVERING'].includes(sim.phase)) {
      for(const gap of sim.weedGaps) {
        const x=gap-sim.cameraX;
        if(x<49||x>671) continue;
        text('草隙',x,high-14,21,'#d9e9b0');
      }
    }
    const pass=sim.leviathanPass;
    if(pass?.isLuhuaLegend && sim.phase!=='FIGHT') {
      ctx.save();
      ctx.globalAlpha=.55;
      fishArt(pass.speciesId,'normal',pass.x-sim.cameraX,834,436,1,t*2,true);
      ctx.restore();
      if(sim.siltPlumeTimer>0) {
        for(let i=0;i<25;i++) {
          const f=(i*.37+t*.55)%1;
          paint.circle(65+f*(98+42*Math.sin(i)),911-f*(56+46*Math.cos(i)),2+i%5,'rgba(207,177,112,.4)');
        }
      }
      text(pass.caption,360,418,24,'#ffe9b3');
    }
  }
  function fireflies(t) {
    const ff=sim.fireflyEvent;
    if(!ff || sim.phase!=='IDLE') return '';
    const x=ff.x-sim.cameraX, active=ff.state==='ACTIVE';
    const inZone=Math.abs(ff.x-sim.boatX)<=LUHUA_FIREFLY_CONFIG.zoneHalfWidthRatio*STAGE_W;
    for(let i=0;i<17;i++) {
      const u=x+57*Math.sin(i*4.3+t*.63), v=229+49*Math.cos(i*2.7+t*.8);
      paint.circle(u,v,8+4*Math.sin(t+i),'rgba(205,241,86,.17)');
      paint.circle(u,v,2.5+.9*Math.cos(t*3+i),'#efff8d');
    }
    if(!active) {
      paint.circle(x,218,32,'rgba(4,47,41,.8)','#d9ef7b');
      ctx.beginPath();ctx.arc(x,218,32,-Math.PI/2,-Math.PI/2+2*Math.PI*ff.charge/ff.chargeTarget);
      ctx.lineWidth=6;ctx.strokeStyle='#eeff86';ctx.stroke();
      text(String(Math.ceil(ff.chargeTarget-ff.charge)),x,218,26);
      return inZone?'停舟三息，静候萤光':x>sim.boatX-sim.cameraX?'流萤在右，向右移舟 →':'← 流萤在左，向左移舟';
    }
    paint.ripple(x,349,ff.hitRadius,.88);
    const drop=sim.getCastDropX();
    paint.circle(drop-sim.cameraX,349,8,sim.isDropInFirefly()?'#e3ff72':'#ffb163','#fff');
    const hint=sim.isDropInFirefly()?'已对准 · 抛竿聚灵':drop<ff.x?'落点需右移 →':'← 落点需左移';
    return hint+'   '+Math.ceil(ff.ttl)+' 秒';
  }
  return {background,fireflies};
};
