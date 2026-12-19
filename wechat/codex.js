const {getFishByWater,RARITY_META}=require('./src/config/fish.js');
const {getWaterById}=require('./src/config/waters.js');
const {BAITS}=require('./src/config/items.js');
const {SPECIAL_VARIANT_IDS:forms,KOI_EXCLUSIVE_SPECIES:koi,getVariantMeta}=require('./src/config/variants.js');

// The simulation is paused inside a sheet. Snapshot only the two playable waters on open.
module.exports=function codex({ctx,sm,waters,fishArt,text,plate,hit,close,loadMarsh}){
  const ink='#153f3e',jade='#176459',brass='#86572b',red='#9c3c28',ivory='#fff4d9';
  const species=waters.flatMap(id=>getFishByWater(id));
  const perPage=7;
  let fish,rare,rows,mode,filter,page,selected;
  function entry(sp,v){
    const record=v?sm.getVariantRecord(sp.id,v):sm.state.codex[sp.id];
    const pets=sm.state.pond.fishes.filter(item=>item.fishId===sp.id&&(!v||item.variant===v));
    return {sp,v,record,pets};
  }
  function discovered(items){return items.filter(e=>e.record).length;}
  function choose(tab,id){
    mode=tab;filter=id;page=0;selected=null;
    rows=mode==='fish'?fish.filter(e=>id==='all'||e.sp.waterId===id):
      rare.filter(e=>id==='all'||(id==='koi'?koi.has(e.sp.id):e.v===id));
    if(rows.some(e=>e.sp.waterId==='luhua'))loadMarsh();
  }
  function start(id){
    fish=species.map(sp=>entry(sp,null));
    rare=species.flatMap(sp=>forms.map(v=>entry(sp,v)));
    rare.sort((a,b)=>Number(!!b.record)-Number(!!a.record));
    choose('fish',waters.includes(id)?id:'all');
  }
  function button(label,x,y,w,h,run,active=false,size=24){
    plate(x,y,w,h,active?jade:'rgba(255,251,230,.45)',active?jade:'#b49863',13);
    text(label,x+w/2,y+h/2,size,active?ivory:run?ink:'#977f61',w-12,active);
    if(run)hit(x,y,w,h,run);
  }
  function rule(y){
    ctx.fillStyle='rgba(112,80,41,.29)';ctx.fillRect(61,y,598,1.6);
  }
  function info(sp){
    return RARITY_META[sp.rarity].label+' · '+getWaterById(sp.waterId).name+' · '+sp.minDepth+'–'+sp.maxDepth+' 米';
  }
  function baits(sp){
    return sp.preferredBaits.map(id=>BAITS.find(b=>b.id===id)?.name).filter(Boolean).join('、');
  }
  function date(ts){
    const d=new Date(ts),pad=n=>String(n).padStart(2,'0');
    return Number.isFinite(+d)?d.getFullYear()+'.'+pad(d.getMonth()+1)+'.'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes()):'时间未记';
  }
  function weight(rec){return Number(rec.maxWeight||0).toFixed(2)+' 斤';}
  function image(e,x,y,w,t){
    const tint=e.record?(e.v?getVariantMeta(e.v).glowColor:'rgba(63,143,120,.22)'):'rgba(61,105,94,.19)';
    const g=ctx.createRadialGradient(x,y,0,x,y,w*.59);
    g.addColorStop(0,tint);g.addColorStop(1,'rgba(157,160,122,0)');
    ctx.fillStyle=g;ctx.fillRect(x-w*.6,y-w*.32,w*1.2,w*.64);
    ctx.save();
    if(!e.record)ctx.globalAlpha=.82;
    fishArt(e.sp.id,e.v||'normal',x,y,w,1,t,!e.record);
    ctx.restore();
  }
  function name(e){
    return (e.v?getVariantMeta(e.v).name+' · ':'')+(e.record||sm.state.codex[e.sp.id]?e.sp.name:'尚未发现');
  }
  function row(e,i){
    const {sp,v,record,pets}=e,y=327+i*111;
    image(e,141,y+54,158,null);
    text(name(e),370,y+29,26,record?ink:'#53665e',282,true);
    text(info(sp),370,y+62,20,brass,278);
    const detail=record?(v?'首获 '+date(record.firstCaughtAt):'异珍 '+forms.filter(id=>sm.hasVariantRecord(sp.id,id)).length+' / 4'):
      '偏爱 '+baits(sp).split('、')[0];
    text(detail,370,y+89,20,'#4b645c',272);
    if(record){
      text(weight(record),577,y+30,23,brass,128,true);
      text(record.count+' 尾',577,y+61,20,ink,118);
      if(pets.length)text('别院收藏中',577,y+88,20,red,124,true);
    }else text('查线索',577,y+54,22,jade);
    text('›',656,y+55,28,brass);
    rule(y+110);
    hit(49,y,623,110,()=>{selected=e;});
  }
  function detail(t){
    const {sp,v,record,pets}=selected;
    const meta=getVariantMeta(v);
    button('返回列表',58,147,159,70,()=>{selected=null;});
    text(v?'山海异珍录':'山海鱼谱',369,182,31,ink,250,true);
    text(info(sp),360,265,25,jade);
    rule(297);
    image(selected,360,427,398,3*t);
    if(v&&record){
      plate(564,339,48,90,meta.sealColor,meta.sealColor,5);
      [...meta.sealText].forEach((c,i)=>text(c,588,366+36*i,28,ivory));
    }
    text(name(selected),360,565,39,ink,554,true);
    if(record){
      const lore=sp.lore.replace(/^【[^】]+】/,'');
      text(v?meta.loreHint:lore,360,620,22,'#514335',555);
      text('最大 '+weight(record)+'   ·   累计 '+record.count+' 尾   ·   最高 '+(record.bestStars||1)+' 星',360,680,25,brass,558,true);
      if(v)text('首获于 '+getWaterById(record.firstWaterId||sp.waterId).name+'  ·  '+date(record.firstCaughtAt),360,733,22,ink,540);
      else text('已发现 '+forms.filter(id=>sm.hasVariantRecord(sp.id,id)).length+' 种异变',360,733,23,ink);
      const nick=pets.find(item=>item.nickname)?.nickname;
      text(pets.length?'别院收藏中 · '+pets.length+' 尾'+(nick?'  「'+nick+'」':''):'别院暂未放养',360,781,23,pets.length?red:ink,536);
    }else{
      text(v?'此形态尚未收录':'此鱼尚未收入鱼谱',360,640,26,brass);
      text('前往'+getWaterById(sp.waterId).name+'，在 '+sp.minDepth+'–'+sp.maxDepth+' 米处试钓',360,711,24,ink,548);
      text('初获后点亮彩绘与纪录',360,772,22,jade);
    }
    rule(823);
    text('偏爱鱼饵',360,863,23,brass,520,true);
    text(baits(sp),360,909,25,ink,555);
    rule(951);
    text('本种图鉴  ·  点选形态查看',360,997,22,jade);
    [null,...forms].forEach((id,i)=>{
      const next=entry(sp,id);
      button(id?getVariantMeta(id).name:'原种',59+i*122,1034,113,74,()=>{selected=next;},id===v);
      text(next.record?'已收录':'未发现',116+i*122,1137,20,next.record?jade:'#7e715c');
    });
    text('出售、赠送和转仓均保留发现纪录',360,1190,22,'#775b39');
  }
  function draw(t){
    const paper=ctx.createLinearGradient(25,0,695,0);
    for(const [k,c] of [[0,'#ceaf79'],[.06,'#f6e8c7'],[.52,'#fff6df'],[.94,'#f4e5c5'],[1,'#d5b987']])paper.addColorStop(k,c);
    plate(24,44,672,1192,paper,'#17433c',21);
    plate(36,56,648,1168,'transparent','#b59460',14);
    text('青 溪   ·   山 海 博 物 志',360,99,28,ink,485,true);
    rule(128);
    button('关闭',535,147,124,70,close);
    if(selected){detail(t);return;}
    const plain=mode==='fish';
    button('鱼谱 '+discovered(fish)+'/'+fish.length,58,147,213,70,()=>choose('fish',sm.state.currentWaterId),plain);
    button('异珍录 '+discovered(rare)+'/'+rare.length,282,147,240,70,()=>choose('rare','all'),!plain);
    const ids=plain?['all',...waters]:['all','koi',...forms];
    const step=612/ids.length;
    ids.forEach((id,i)=>{
      const label=id==='all'?'全部':plain?getWaterById(id).name:id==='koi'?'四色鲤':getVariantMeta(id).name;
      button(label,58+i*step,238,step-8,66,()=>choose(mode,id),filter===id,plain?24:22);
    });
    rule(325);
    rows.slice(page*perPage,(page+1)*perPage).forEach(row);
    const total=Math.ceil(rows.length/perPage);
    if(total>1){
      button('上一页',60,1127,154,72,page?()=>page--:null);
      text((page+1)+' / '+total+' 页',360,1148,23,ink);
      button('下一页',506,1127,154,72,page+1<total?()=>page++:null);
    }
    text('已收录 '+discovered(rows)+' / '+rows.length+'  ·  点鱼看详情',360,total>1?1184:1159,21,jade,total>1?269:520);
  }
  return {start,draw};
};
