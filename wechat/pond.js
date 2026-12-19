const {getFishById,RARITY_META}=require('./src/config/fish.js');
const {getWaterById}=require('./src/config/waters.js');
const {getVariantMeta}=require('./src/config/variants.js');

module.exports=function courtyard({ctx,sm,art,paint,fishArt,text,plate,action,hit,open,tip,town,deep,gold,paper}){
  const pool=()=>sm.state.pond;
  let quiet=false,feeding=false,selected=null,edit=null,food=null;
  const rings=[],swim=new Map();
  function stopEditing(){
    if(!edit)return;
    edit=null;
    wx.hideKeyboard?.({});
  }
  function reset(){
    stopEditing();
    quiet=feeding=false;selected=food=null;rings.length=0;swim.clear();
  }
  function inspect(id){
    selected=id;
    feeding=false;
    open();
  }
  function saveName(){
    if(!edit)return;
    const {id,value}=edit;
    stopEditing();
    if(!pool().fishes.some(f=>f.instanceId===id))return;
    const result=sm.renamePondFish(id,value.replace(/[\uD800-\uDBFF]$/,''));
    tip(result.ok?(result.nickname?'已题名 · '+result.nickname:'已恢复本名'):result.msg);
  }
  wx.onKeyboardInput?.(({value})=>{if(edit)edit.value=String(value||'').slice(0,10);});
  wx.onKeyboardConfirm?.(({value})=>{
    if(!edit)return;
    if(typeof value==='string')edit.value=value.slice(0,10);
    saveName();
  });
  function rename(item){
    if(!wx.showKeyboard||!wx.onKeyboardInput){tip('当前环境无法打开键盘');return;}
    const pending=edit={id:item.instanceId,value:item.nickname||''};
    const fail=()=>{if(edit===pending){edit=null;tip('未能打开键盘，请重试');}};
    try{
      wx.showKeyboard({defaultValue:pending.value,maxLength:10,multiple:false,confirmHold:false,confirmType:'done',fail});
    }catch{fail();}
  }
  function card(item,t){
    const sp=getFishById(item.fishId),meta=getVariantMeta(item.variant);
    const special=!!meta.sealText,ink='#153f3e',tint=meta.sealColor||'#206d63';
    const name=(special?meta.name+' · ':'')+sp.name;
    const date=new Date(item.caughtAt);
    const pad=n=>String(n).padStart(2,'0');
    const when=item.caughtAt && Number.isFinite(+date)?
      date.getFullYear()+'.'+pad(date.getMonth()+1)+'.'+pad(date.getDate())+'  '+pad(date.getHours())+':'+pad(date.getMinutes()):'日期未记';
    const record=sm.state.codex[sp.id];
    ctx.fillStyle='rgba(2,22,25,.33)';ctx.fillRect(0,0,720,1280);
    const y=edit?42:280;
    const g=ctx.createLinearGradient(0,y,0,y+625);
    g.addColorStop(0,'#fff7e6');g.addColorStop(1,'#e8d6af');
    plate(66,y,588,622,g,'#244543',18);
    plate(77,y+11,566,600,'transparent','#c7b186',12);
    text('青 溪 别 院   ·   游 鱼 签',360,y+49,25,ink,480,true);
    if(edit){
      text(name,360,y+124,32,ink);
      text('题名至多十字，留空恢复本名',360,y+183,25,'#735133');
      plate(116,y+235,488,94,'#fff8e8','#b69960',12);
      text(edit.value||'未题名',360,y+282,34,edit.value?ink:'#988569',459);
      action('取消',119,y+397,218,82,stopEditing);
      action('保存',376,y+397,218,82,saveName,true);
      return;
    }
    paint.glow(360,y+155,122,meta.glowColor||'rgba(128,177,150,.25)');
    fishArt(sp.id,item.variant,360,y+148,292,1,t*2.7);
    text(item.nickname||name,360,y+248,36,ink,511,true);
    const identity=[item.nickname?name:'',RARITY_META[sp.rarity].label,item.protected?'已保护':''].filter(Boolean);
    text(identity.join('  ·  '),360,y+293,24,tint,512,true);
    text(item.weight.toFixed(2)+' 斤   ·   '+item.stars+' 星   ·   鱼谱最高 '+(record?record.maxWeight.toFixed(2):'—')+' 斤',360,y+347,24,'#754521',508);
    text(getWaterById(item.caughtWaterId||sp.waterId).name+'   '+when,360,y+394,23,ink,508);
    text(special?meta.loreHint:sp.lore.replace(/^【[^】]+】/,''),360,y+447,21,'#644d36',500);
    action('改昵称',106,y+507,150,78,()=>rename(item));
    action('移回背箱',270,y+507,180,78,()=>{
      const r=sm.moveFishFromPond(item.instanceId,'storage');
      if(r.ok)selected=null;
      tip(r.ok?'已移回背箱':r.msg);
    });
    action('收起',464,y+507,150,78,()=>{selected=null;},true);
  }
  function draw(t){
    const tier=sm.getPondSceneTierInfo(),p=pool(),list=p.fishes;
    const bg=art['pond-lv'+tier.level]||art.pond;
    if(bg)ctx.drawImage(bg,0,0,720,1280);
    const [lu,lv]=tier.lantern||[];
    if(tier.lantern)paint.glow(lu*720,lv*1280,48+5*Math.sin(t*2),'rgba(255,177,47,.44)');
    const show=id=>p.unlockedDecors[id] && p.activeDecors[id];
    if(show('river_grass')&&art['river-grass']){
      ctx.save();ctx.globalAlpha=.46;
      ctx.drawImage(art['river-grass'],-50+5*Math.cos(t),933,290,145);ctx.restore();
    }
    if(tier.ripple)paint.ripple(tier.ripple[0]*720,tier.ripple[1]*1280,22+t*25%62,.6);
    const [l,top,r,bottom]=tier.fishBounds;
    const minX=l*720,maxX=r*720,minY=top*1280,maxY=bottom*1280;
    const bound=(v,min,max)=>Math.max(min,Math.min(max,v));
    const visible=[];
    if(food && t-food.at>4)food=null;
    list.forEach((item,i)=>{
      const id=item.instanceId,sp=getFishById(item.fishId);
      const rate=(.19+sp.speed*.001+i*.003)/(1+Math.sqrt(item.weight)*.06);
      const a=t*rate+i*2.4;
      const crowded=list.length>7,cols=crowded?2:1;
      const w=Math.min(crowded?108:169,70+sp.sizePx*1.45+Math.sqrt(item.weight)*6);
      const span=(maxX-minX)/cols;
      let x=minX+span*(i%cols+.5)+(span*.5-w*.46)*Math.sin(a);
      let y=minY+71+(maxY-minY-140)*(Math.floor(i/cols)+.5)/Math.ceil(list.length/cols)+25*Math.sin(a*1.77);
      const prev=swim.get(id);
      if(food?.near.has(id)){
        const radius=48+Math.sqrt(i)*22;
        x=food.x+Math.cos(i*2.4+t*.75)*radius;
        y=food.y+Math.sin(i*2.4+t*.75)*radius*.62;
      }
      x=bound(x,minX+w*.35,maxX-w*.35);
      y=bound(y,minY+25,maxY-37);
      if(tier.avoidZones && x<185)y=Math.max(515,y);
      if(show('pond_lamp')&&x>505)y=Math.min(y,935);
      const dt=prev?Math.min(.1,t-prev.t):0;
      let dir=prev?.dir||Math.sign(Math.cos(a))||1;
      if(prev){
        const dx=x-prev.x,dy=y-prev.y;
        const mix=Math.min(1,dt*(food?3:2),dt*(food?240:154)/Math.max(.1,Math.hypot(dx,dy)));
        x=prev.x+dx*mix;y=prev.y+dy*mix;
        if(Math.abs(dx)>4)dir+=(Math.sign(dx)-dir)*Math.min(1,dt*8);
      }
      const pos={x,y,w,id,dir,t};
      swim.set(id,pos);visible.push(pos);
      const phase=t*(food?.near.has(id)?5:2.9)+i;
      ctx.save();ctx.globalAlpha=.22;
      fishArt(sp.id,item.variant,x+6,y+13,w,dir,phase,true);ctx.restore();
      const glow=getVariantMeta(item.variant).glowColor;
      if(glow)paint.glow(x,y,w*.58,glow);
      fishArt(sp.id,item.variant,x,y,w,dir,phase);
    });
    for(const id of swim.keys())if(!list.some(f=>f.instanceId===id))swim.delete(id);
    if(food){
      const age=t-food.at;
      ctx.save();ctx.globalAlpha=Math.min(1,4-age);
      for(let i=0;i<13;i++){
        const rad=(10+i*2.4)*Math.min(1,age*4);
        paint.circle(food.x+rad*Math.sin(4*i),food.y+rad*.55*Math.cos(4*i)+age*4,2.6,'#ffe6a6','#ac7133');
      }
      ctx.restore();
    }
    while(rings.length&&t-rings[0].at>1.65)rings.shift();
    for(const v of rings)for(const lag of [0,.3]){
      const age=t-v.at-lag;
      if(age>=0&&age<1.35)paint.ripple(v.x,v.y,11+age*88,.85*(1-age/1.35));
    }
    if(show('pond_lotus')&&art['pond-lotus']){
      const [u,v,w]=tier.layerPosOverrides?.pond_lotus||[.81,.35,.25];
      ctx.drawImage(art['pond-lotus'],u*720-w*360,v*1280-w*180+4*Math.sin(t),w*720,w*360);
    }
    if(show('pond_lamp')&&art['pond-lamp']){
      ctx.drawImage(art['pond-lamp'],516,944,225,206);
      paint.glow(625,1018,57+6*Math.sin(t*2),'rgba(255,181,66,.9)');
    }
    if(quiet){hit(0,0,720,1280,()=>{quiet=false;});return;}
    const item=list.find(f=>f.instanceId===selected);
    if(item){card(item,t);return;}
    paint.fade(0,135,deep,'rgba(6,32,35,0)');
    paint.fade(1080,1280,'rgba(6,32,35,0)',deep);
    plate(26,56,336,74);
    text(tier.name+'  ·  '+list.length+'/'+sm.getPondCapacity()+' 尾',194,93,27);
    action('布置与扩建',456,52,236,82,()=>open('garden'),true);
    action('静观',30,170,131,72,()=>{quiet=true;feeding=false;});
    action(feeding?'停撒饵':'撒饵',555,170,135,72,()=>{feeding=!feeding;},feeding);
    if(feeding||!list.length){
      plate(106,272,508,56,'rgba(7,39,39,.76)','#a39872');
      text(!list.length?'在鱼护中选择「入池」放养鱼获':'轻点池面撒米 · 不消耗鱼饵',360,300,24,paper);
    }
    action('回镇',28,1144,184,82,()=>{reset();town();});
    action('鱼护放养',234,1144,252,82,()=>open('bag'),true);
    action('池鱼',508,1144,184,82,()=>open('pool'));
    hit(minX-38,minY-14,maxX-minX+76,maxY-minY+28,({x,y})=>{
      let nearest=null,best=1;
      for(const f of visible){
        const distance=((x-f.x)/(f.w/2+9))**2+((y-f.y)/43)**2;
        if(distance<best){nearest=f.id;best=distance;}
      }
      if(!feeding&&nearest!=null){inspect(nearest);return;}
      if(x<minX||x>maxX||y<minY||y>maxY)return;
      if(tier.avoidZones&&x<173&&y<500)return;
      rings.push({x,y,at:t});if(rings.length>5)rings.shift();
      if(feeding){
        const near=visible.filter(f=>Math.hypot(f.x-x,f.y-y)<355);
        food={x,y,at:t,near:new Set(near.map(f=>f.id))};
      }
    });
  }
  return {draw,reset,inspect,stopEditing,hidden:()=>quiet};
};
