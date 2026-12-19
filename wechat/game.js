const drawAngler=require('./angler.js');
const {getNpcById}=require('./src/config/npcs.js');
const { GameStateManager } = require('./src/engine/state.js');
const { FishingSimulation, depthToY } = require('./src/engine/fishing.js');
const { getFishById } = require('./src/config/fish.js');

const { getFishByWater } = require('./src/config/fish.js');
const { BAITS, RODS, BOATS, BACKPACKS, STORAGE_BOXES } = require('./src/config/items.js');
const { getVariantMeta } = require('./src/config/variants.js');
const {POND_TIERS,POND_DECORATIONS}=require('./src/config/pond.js');
const {tuning}=require('./src/config/tuning.js');
const {getWaterById}=require('./src/config/waters.js');
const {getLuhuaBandByDepth,LUHUA_LEGEND_CONFIG}=require('./src/config/luhua.js');
const waters=['qingxi','luhua'];
const species=getFishByWater('qingxi');
let bookWater='qingxi';
const canvas = wx.createCanvas();
const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
const ratio = Math.min(2, info.pixelRatio || 1);
const width = info.windowWidth, height = info.windowHeight;
const menu = wx.getMenuButtonBoundingClientRect?.();
const top = Math.max(info.safeArea?.top || 0, Number(menu?.bottom) || 0);
const scale = Math.min(width / 720, ((info.safeArea?.bottom || height) - top) / 1280);
const left = (width - scale * 720) / 2;
const offset = top + ((info.safeArea?.bottom || height) - top - scale * 1280) / 2;
canvas.width = width * ratio;
canvas.height = height * ratio;
const ctx = canvas.getContext('2d');
ctx.scale(ratio, ratio);
ctx.fillStyle = '#092629';
ctx.fillRect(0, 0, width, height);
ctx.translate(left, offset);
ctx.scale(scale, scale);


const viewTop=-offset/scale, viewBottom=(height-offset)/scale;
const deep='#062023';
const paint=require('./paint.js')(ctx,text,plate);
const art = {};
const pictures=require('./images.js')(wx,art);
for (const [id, path] of Object.entries({
  sky:'waters/qingxi', river:'scenes/qingxi-depth', boat:'boats/wood_raft', skiff:'boats/wupeng',
  dawn:'scenes/jade-dawn',town:'scenes/qingxi-town',pond:'pond/qingxi-pond',
  ...Object.fromEntries(species.map(sp=>[sp.id+'-ink','fish/'+sp.id+'-ink'])),
  ...Object.fromEntries(species.map(sp=>[sp.id,'fish/'+sp.id])),
  ...Object.fromEntries(['ink','gold','moon','dragon'].map(v=>[v,'variants/koi-'+v]))
})) {
  pictures.load(id,'assets/'+path);
}
const audio=require('./sound.js')(wx);
let interacted=false;
function syncSound(){
  audio.scene(scene==='river'?state.currentWaterId:'qingxi',interacted&&!paused&&!state.muted);
}
const sm = new GameStateManager({persist:false});
const slot = 'jade-abyss:wechat-poc:v1';
let storageError = false;
try {
  const saved = wx.getStorageSync(slot);
  if (saved && !sm.importSaveJson(saved).ok) storageError = true;
} catch { storageError = true; }
const unreadable = storageError;
function save() {
  if (unreadable) return {ok:false};
  try { wx.setStorageSync(slot, sm.exportSaveJson()); storageError = false; }
  catch { storageError = true; }
  return {ok:!storageError};
}
// Route the shared engine's atomic pond operations through WeChat storage.
sm.saveToSlot = save;
sm.persist = true;
sm.getUnlockedWaterIds=()=>waters.filter(id=>sm.isWaterUnlocked(id));
if(!sm.getUnlockedWaterIds().includes(sm.state.currentWaterId)) sm.state.currentWaterId='qingxi';
// The shared inventory advances to the next bait immediately after using the last portion.
// The current hook must keep its original bait until the cast ends.
let onHook = null;
const selectedBait = sm.getCurrentBait.bind(sm);
const spendBait = sm.consumeBait.bind(sm);
sm.getCurrentBait = () => onHook || selectedBait();
sm.consumeBait = () => {
  const result = spendBait();
  onHook = BAITS.find(b=>b.id===result.usedId);
  return result;
};
const state = sm.state;
sm.ensureDailyQuests();
const sim = new FishingSimulation(sm,audio);
const gold = '#f3d598', paper = '#fff6da', ink = '#0a3033', jade = '#146d60';
let scene = 'cover', panel = '', page = 0, buttons = [], confirm = null;
let flight = 0, finger = null, paused = false, time = 0, elapsed = 0;
let message = '', until = 0;
const tip = str => { message = str; until = elapsed + 2; };
sim.onToast = str=>{
  if (!str.includes('流萤下') && !str.includes('萤火聚灵')) tip(str);
};
sim.onResult = r => {
  if(!r?.catchItem)sim.resultAutoDismiss=false;
  save();
};
// Keep shopping, moving fish and buying upgrades available even when artwork is offline.
const packs=require('./artPacks.js');
const marsh=require('./marsh.js')(ctx,art,paint,sim,fishArt,text);
const loading=new Set();
function loadScenery(name) {
  const assetId=key=>name==='shops'?'shop-'+key:key;
  const keys=packs[name].filter(key=>!art[assetId(key)]);
  if (!keys.length || loading.has(name) || typeof wx.loadSubpackage!=='function') return;
  loading.add(name);
  const fail=err=>{loading.delete(name);console.warn('Artwork unavailable',name,err);};
  try {
    wx.loadSubpackage({name,fail,success(){
      let remaining=keys.length;
      const done=()=>{ if(!--remaining) loading.delete(name); };
      for(const key of keys) {
        pictures.load(assetId(key),name+'/'+key,done);
      }
    }});
  } catch(err) { fail(err); }
}
const shopKeys={gear:'shop-tackle',boat:'shop-boat',bait:'shop-tea'};
const shopkeepers={bait:'linniang',gear:'laolu',boat:'amu'};
let conversation=null;
function chat(npc) {
  const {line,gain}=sm.chatWithNpc(npc.id);
  conversation={npc,line,gain};
}
function dialogue() {
  const {npc,line,gain}=conversation;
  const {affinity,current,next}=sm.getNpcAffinityInfo(npc.id);
  const discount=current.discount?' · 省 '+Math.round(current.discount*100)+'%':'';
  text(npc.name+'  ·  '+current.title+discount,360,499,34,gold);
  const goal=next?' / '+next.minAffinity+'  下一阶 · '+next.title:'  已达忘年交';
  text('好感 '+affinity+goal,360,556,25,'#afcfbb');
  plate(60,615,600,246,'#f5e8c8','#c4a56d',12);
  const lines=line.match(/.{1,17}[，。！？”]?/gu)||[];
  lines.forEach((row,i)=>text(row,360,737+(i-(lines.length-1)/2)*49,29,'#392d21',540));
  text(gain===null?'芦泽传闻':gain?'好感 +'+gain:'本趟已叙 · 仍可继续闲聊',360,917,27,gold);
  action('回店',60,991,158,92,()=>{conversation=null;});
  action('赠鱼',240,991,166,92,()=>{
    page=0;
    conversation.gifting=true;
    if(state.backpack.some(i=>getFishById(i.fishId).waterId==='luhua')) loadScenery('marshFish');
  });
  action('再聊几句',428,991,230,92,()=>chat(npc),true);
}
function startGifts(npc){
  page=0;
  conversation={npc,gifting:true};
  if(state.backpack.some(i=>getFishById(i.fishId).waterId==='luhua')) loadScenery('marshFish');
}
function gifts(){
  const npc=conversation.npc;
  text('赠鱼给'+npc.name,199,192,33,gold);
  action('返回',532,157,132,76,()=>{if(conversation.line)conversation.gifting=false;else open(panel);});
  inventory(false,npc);
}
function offer(item,npc){
  ask('将 '+item.weight+' 斤的'+nameOf(item)+'送给'+npc.name+'？',()=>{
    const index=state.backpack.findIndex(c=>c.instanceId===item.instanceId);
    const before=state.npcAffinity[npc.id];
    const result=sm.giftFishToNpc(npc.id,item.instanceId);
    if(!result.ok){tip(result.msg);return;}
    if(storageError){
      state.backpack.splice(index,0,item);
      state.npcAffinity[npc.id]=before;
      return;
    }
    conversation={npc,line:result.reply,gain:result.gain};
  });
}
function shopHeader(key) {
  const npc=getNpcById(shopkeepers[panel]);
  const {affinity,current,next}=sm.getNpcAffinityInfo(npc.id);
  ctx.save();
  ctx.beginPath();ctx.rect(20,18,680,1250);ctx.clip();
  const wash=ctx.createLinearGradient(20,0,700,0);
  for(const [at,c] of [[0,'#d2b786'],[.06,'#f3e3c1'],[.47,'#fff4d9'],[.94,'#f4e6c9'],[1,'#d5be91']]) wash.addColorStop(at,c);
  box(20,18,680,1250,wash);
  if(art[key]) ctx.drawImage(art[key],20,18,680,340);
  else if(art.town) ctx.drawImage(art.town,0,0,art.town.width,art.town.width/2,20,18,680,340);
  paint.fade(197,359,'rgba(250,235,201,0)','#faebc9');
  ctx.restore();
  ctx.strokeStyle='#b39059';ctx.lineWidth=2;ctx.strokeRect(29,27,662,1232);
  plate(60,49,64,235,'rgba(255,243,210,.9)','#ab8951',4);
  [...npc.shopName].forEach((ch,i)=>text(ch,92,166+(i-(npc.shopName.length-1)/2)*42,38,'#183938'));
  plate(135,186,36,78,'#a33c28','#8b3224',4);
  [...npc.name].forEach((ch,i)=>text(ch,153,209+32*i,24,paper));
  action('回镇',560,46,112,68,()=>open());
  box(31,291,658,50,'rgba(250,235,201,.78)');
  const greeting=panel==='boat'?(state.boatLevel?'“乌篷舟已备好，去芦泽听听夜里的水声吧。”':'“芦泽水深，换了乌篷舟，就能过那片芦苇荡了。”'):
    panel==='bait'?'“新磨的香麦饵，带几份？鲜鱼我也照市价收。”':npc.greeting;
  text(greeting,360,316,23,'#422e1a',605);
  const pct=Math.round(current.discount*100);
  text(npc.name+' · '+current.title+(pct?' · 省'+pct+'%':''),157,365,26,'#19443c',218);
  text('好感 '+affinity+(next?' / '+next.minAffinity:' · 满'),157,403,22,'#694a31');
  if(conversation){
    plate(40,452,640,777,'#153b3a','#b1915a',9);
    return;
  }
  action('赠鱼',288,350,156,72,()=>startGifts(npc));
  action(state.npcChattedThisTrip[npc.id]?'闲聊 · 已叙':'闲聊',460,350,202,72,()=>chat(npc),true);
  box(54,448,612,2,'#b69960');
  text({bait:'茶 楼 货 簿',boat:'船 坊 图 样',gear:'渔 具 货 簿'}[panel],156,488,29,'#503719');
  text(state.gold+' 文',566,488,27,'#804123',178);
  if(panel==='bait') teaLedger(current.discount);
  else workshop();
  for(const [i,name] of ['bait','gear','boat'].entries()){
    const x=52+208*i,active=name===panel;
    ledgerButton({bait:'林娘茶楼',gear:'老鲁渔具',boat:'阿木船坊'}[name],x,1150,198,76,()=>open(name),active);
  }
}
function ledgerButton(label,x,y,w,h,run,active=false){
  plate(x,y,w,h,active?'#165d52':'rgba(255,246,214,.39)',active?'#276858':'#b59a67',12);
  text(label,x+w/2,y+h/2,25,active?paper:run?'#254942':'#895336',w-16);
  if(run)buttons.push({x,y,w,h,run});
}
function priceButton(price,label,x,y,w,run){
  const short=price-state.gold;
  ledgerButton(short>0?'差 '+short+' 文':label,x,y,w,76,short>0?null:run,short<=0);
}
function teaLedger(discount){
  BAITS.slice(page*3,page*3+3).forEach((b,i)=>{
    const y=523+i*125,n=state.baits[b.id]||0, active=state.currentBaitId===b.id;
    const price=sm.getNpcPrice('linniang',b.price);
    paint.circle(73,y+30,12,b.color,'#885e35');
    text(b.name+' ×'+b.bundle+'份',214,y+29,26,'#263d32',238);
    text('现有 '+n+' · '+price+' 文',197,y+67,22,'#7b4429',271);
    text(b.sizeLabel+' · '+b.depthHint,207,y+99,20,'#646244',300);
    ledgerButton(active?'已选':'换饵',368,y+20,103,76,n&&!active?()=>tip(sm.selectBait(b.id).ok?'已换上'+b.name:'换饵失败'):null);
    priceButton(price,'买 '+price+' 文',483,y+20,180,()=>tip(sm.buyBait(b.id).msg));
    box(55,y+120,610,1,'#c7b183');
  });
  const items=state.backpack.filter(c=>!c.protected);
  const sum=items.reduce((total,c)=>total+Math.round(c.price*(1+discount*.75)),0);
  text('鲜鱼收购 · '+items.length+' 尾可售',215,946,26,'#283e32');
  text('仅收鱼护中未保护的鱼',215,983,21,'#805337');
  ledgerButton(items.length?'售得 '+sum+' 文':'暂无可售',410,920,250,76,items.length?()=>ask('出售鱼护中 '+items.length+' 尾鲜鱼，得 '+sum+' 文？',()=>sellCreel()):null,!!items.length);
  ledgerButton(page?'上一页 · 常用饵':'下一页 · 珍饵',59,1031,268,74,()=>{page=1-page;});
  if(sm.isWaterUnlocked('luhua'))ledgerButton('问芦泽',379,1031,276,74,()=>{
    const line=state.codex.ancient_shadow_catfish?LUHUA_LEGEND_CONFIG.linniangAfterCatch:LUHUA_LEGEND_CONFIG.linniangClue;
    conversation={npc:getNpcById('linniang'),line,gain:null};
  });
}
function sellCreel(){
  const before=state.backpack,goldBefore=state.gold;
  const r=sm.sellAllBackpack();
  if(storageError){state.backpack=before;state.gold=goldBefore;return;}
  tip(r.ok?'售得 '+r.earned+' 文':r.msg||'暂无可售鲜鱼');
}
function workshop(){
  const boat=panel==='boat';
  const rows=boat?[['boat',BOATS],['storage',STORAGE_BOXES]]:[['rod',RODS],['backpack',BACKPACKS]];
  rows.forEach(([kind,items],i)=>{
    const y=530+i*298,level=state[kind+'Level'],cur=items[level];
    const next=kind==='boat'&&level>=1?null:items[level+1];
    const label={boat:'舟船',rod:'钓竿',storage:'小院背箱',backpack:'随身鱼护'}[kind];
    box(54,y-7,610,1,'#b69865');
    text(label+' · '+cur.name+(next?' → '+next.name:''),360,y+34,30,'#173e36',600);
    if(kind==='boat'){
      if(art.skiff)ctx.drawImage(art.skiff,59,y+70,246,82);
      text('乌篷灵舟 · 芦花幽泽',480,y+87,24,'#694c32');
      text('探深 36 米 · 耐久 '+BOATS[1].maxDurability,480,y+127,23,'#694c32');
    } else {
      const stats=kind==='rod'?'竿力 '+cur.power+(next?' → '+next.power:'')+'   探深加成 '+(next||cur).maxDepthBonus+' 米':
        '容量 '+cur.capacity+' 尾'+(next?' → '+next.capacity+' 尾':'');
      text(stats,360,y+87,26,'#74421f');
      text((next||cur).desc,360,y+133,23,'#635338',592);
    }
    if(!next){
      if(kind==='boat') ledgerButton('打开山海舆图',180,y+177,360,76,()=>open('atlas'),true);
      else text('已达最高等级',360,y+211,25,'#805337');
      return;
    }
    const price=sm.getNpcPrice(shopkeepers[panel],next.price);
    text('需 '+price+' 文',181,y+215,27,'#774222');
    priceButton(price,'升级 '+label,308,y+177,329,()=>ask('花费 '+price+' 文换装'+next.name+'？',()=>tip(sm.buyUpgrade(kind).msg)));
  });
}
function atlas() {
  if (art.atlas) ctx.drawImage(art.atlas,32,250,656,787);
  else paint.fade(250,1037,'#5d8480','#2a5952');
  paint.fade(250,560,'rgba(9,47,47,.79)','rgba(9,47,47,0)');
  text('择 水 而 行',360,321,36);
  text('轻点水域出航，渡口可重返上次水域',360,384,25);
  for (const id of waters) {
    const water=getWaterById(id), unlocked=sm.isWaterUnlocked(id);
    const px=32+water.atlasPos.x*6.56, py=250+water.atlasPos.y*7.87;
    const x=Math.max(55,Math.min(411,px-127));
    paint.ripple(px,py,32+7*Math.sin(elapsed*2),.9);
    paint.circle(px,py,10,unlocked?'#c34724':'#65533c',paper,3);
    plate(x,py-148,254,120,unlocked?'rgba(9,54,53,.94)':'rgba(48,44,38,.93)',gold,10);
    text(water.name,x+127,py-113,32,gold);
    text(unlocked?water.maxDepth+' 米 · '+water.bossName:'需乌篷灵舟 · 去船坊',x+127,py-63,23);
    buttons.push({x,y:py-148,w:254,h:176,run:()=>{
      if(!unlocked) {open('boat');return;}
      const result=sm.selectWater(id);
      if(result.ok) depart(); else tip(result.msg);
    }});
  }
  text('当前渡口  ·  '+sm.getCurrentWater().name,360,1093,28,gold);
}
function open(name='') {
  if (scene==='town' && shopKeys[name]) loadScenery('shops');
  if(name==='atlas') loadScenery('atlas');
  if(name==='book') {
    bookWater=state.currentWaterId;
    if(bookWater==='luhua') loadScenery('marshFish');
  }
  if(name==='chest' || name==='deposit')loadScenery('marshFish');
  if(name==='bag' && state.backpack.some(item=>getFishById(item.fishId).waterId==='luhua')) loadScenery('marshFish');
  conversation=null;
  panel = name;
  page = 0;
  confirm = null;
  message = '';
  if (name === 'quests') sm.ensureDailyQuests();
}
function depart() {
  if (state.durability <= 0) sm.returnToTown();
  sim.dismissResult();
  scene='river';
  syncSound();
  open();
  if(state.currentWaterId==='luhua') {
    loadScenery('luhua'); loadScenery('marshFish');
  }
  sim.popups.length=0; sim.ripples.length=0; sim.particles.length=0;
  sim.inHotspotCast=false; sim.inFireflyCast=false; sim.weedTangled=false;
  sim.populateWater({rotateWeather:true});
}
function town() {
  if (scene === 'river') {
    sim.dismissResult();
    sim.fireflyEvent=null; sim.leviathanPass=null; sim.inFireflyCast=false;
    sm.returnToTown();
  }
  scene = 'town';
  syncSound();
  open();
}
function ask(label,run) { confirm = {label,run}; }
function text(str,x,y,size=30,color=paper,max=670,bold=false) {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = (bold?'bold ':'')+size+'px "Noto Serif CJK SC", serif';
  ctx.fillText(str,x,y,max);
}
function box(x,y,w,h,color) {
  ctx.fillStyle = color;
  ctx.fillRect(x,y,w,h);
}
function plate(x,y,w,h,color='rgba(6,40,43,.91)',edge='#a79466',r=18) {
  r = Math.min(r,w/2,h/2);
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);
  ctx.arcTo(x,y,x+w,y,r);
  ctx.closePath();
  ctx.fillStyle=color; ctx.fill();
  ctx.lineWidth=2; ctx.strokeStyle=edge; ctx.stroke();
}
function action(label,x,y,w,h,run,bright=false) {
  plate(x,y,w,h,bright?jade:undefined,bright?gold:undefined,bright?20:14);
  text(label,x+w/2,y+h/2,h>80?34:26,run?paper:'#91aaa5',w-18);
  if (run) buttons.push({x,y,w,h,run});
}
function fishArt(id,variant,x,y,w,dir=-1,phase=null,shadow=false) {
  const skin = ['qingxi_carp','crimson_koi'].includes(id) && art[variant];
  const image = shadow ? art[id+'-ink'] : skin || art[id];
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(-dir,1);
  if (image && phase!==null && image.width && image.height) {
    // Keep the head fixed at the strike point. Bend only the caudal end.
    const split=Math.round(image.width*.68);
    const body=w*split/image.width;
    const wave=Math.sin(phase)*(id==='ancient_shadow_catfish' ? .55 : 1);
    ctx.drawImage(image,0,0,split,image.height,-w/2,-w/4,body,w/2);
    ctx.translate(body-w/2,0);
    ctx.transform(1,.18*wave,0,1,0,0);
    ctx.drawImage(image,split,0,image.width-split,image.height,-.45,-w/4,w-body+.45,w/2);
  } else if (image) ctx.drawImage(image,-w/2,-w/4,w,w/2);
  else {
    ctx.save();ctx.scale(1,.35);
    paint.circle(0,0,w*.32,'#1a4444',gold);
    ctx.beginPath(); ctx.moveTo(w*.24,0);ctx.lineTo(w*.46,-w*.25);ctx.lineTo(w*.46,w*.25);
    ctx.closePath();ctx.fill();ctx.restore();
  }
  ctx.restore();
}
function nameOf(item) {
  return (item.variant && item.variant!=='normal' ? getVariantMeta(item.variant).name+'·':'')+getFishById(item.fishId).name;
}
function scenery(id,top,h) {
  if (art[id]) ctx.drawImage(art[id],0,top,720,h);
}
function cover() {
  // Preserve the eye on narrow displays. Extend the deep water under the controls.
  const margin=left/scale;
  const h=Math.max(1170-viewTop*.65,(720+2*margin)*1496/1051), w=h*1051/1496;
  const x=Math.min(-margin,Math.max(48-.187*w,(720-w)/2)), y=viewTop;
  if (art.dawn) {
    ctx.drawImage(art.dawn,x,y,w,h);
    const eye=x+w*.187, lantern=x+w*.61;
    const pulse=Math.sin(elapsed*1.9);
    paint.glow(eye,y+h*.555,24+6*pulse,'rgba(255,206,85,.8)');
    paint.glow(lantern,y+h*.345,43+7*pulse,'rgba(255,152,51,.7)');
    for (let i=0;i<3;i++) {
      const t=(elapsed*.23+i/3)%1;
      paint.ripple(lantern,y+h*.408+12*t,12+t*62,.52*(1-t));
    }
    paint.fade(y+h*.71,y+h,'rgba(6,32,35,0)',deep);
  }
  const titleY=Math.max(66,y+h*.145);
  if (art.dawn) {
    ctx.save();
    ctx.translate(360,titleY+62);
    ctx.scale(1,.35);
    const wash=ctx.createRadialGradient(0,0,10,0,0,340);
    wash.addColorStop(0,'rgba(255,234,198,.88)');
    wash.addColorStop(1,'rgba(255,234,198,0)');
    box(-340,-340,680,680,wash);
    ctx.restore();
  }
  text('沧 澜 垂 钓',346,titleY,83,art.dawn?ink:paper);
  plate(568,titleY-27,30,59,'#a63a25','#be5940',4);
  text('山',583,titleY-13,20); text('海',583,titleY+11,20);
  text('一 叶 轻 舟   ·   一 竿 山 海',360,titleY+94,26,art.dawn?ink:gold);
  action(state.currentWaterId==='luhua'?'再 赴 芦 泽':'泛 舟 青 溪',182,1010,356,96,depart,true);
  text('入  镇',360,1172,32,gold);
  text('v0.5.5',360,1244,20,'#97b4a8');
  for(const a of [212,430]) box(a,1172,78,1,'#ac905e');
  buttons.push({x:244,y:1128,w:232,h:90,run:town});
}
function village() {
  if (art.sky) ctx.drawImage(art.sky,-430,viewTop,1600,105-viewTop);
  paint.fade(viewTop,103,'rgba(6,32,35,.42)',deep);
  scenery('town',102,1023);
  paint.fade(102,214,deep,'rgba(6,32,35,0)');
  paint.fade(1010,1126,'rgba(6,32,35,0)',deep);
  action('山海舆图',522,25,171,76,()=>open('atlas'),true);
  text('青 溪 古 镇',174,65,40,gold);
  text(state.gold+' 文',415,67,27);
  for(const [label,x,y,run] of [
    ['茶楼',140,280,()=>open('bait')],['别院',573,305,()=>{scene='pond';loadScenery('garden');
      if(state.pond.fishes.some(item=>getFishById(item.fishId).waterId==='luhua')) loadScenery('marshFish');}],
    ['渔具铺',136,565,()=>open('gear')],['船坊',570,531,()=>open('boat')],
    ['悬赏',152,796,()=>open('quests')],['出航',507,942,depart]
  ]) {
    const sx=x+(x<360?-53:53);
    paint.plaque(label,sx,y,label==='出航');
    buttons.push({x:x-116,y:y-92,w:232,h:184,run});
  }
  action('山海鱼谱',32,1160,216,78,()=>open('book'));
  action('鱼护',268,1160,184,78,()=>open('bag'));
  action('声音设置',472,1160,216,78,()=>open('sound'));
}
function putInPond(id,source='backpack') {
  const result=sm.moveFishToPond(id,source);
  if (!result.ok) tip(result.msg||'放养失败');
  else if (result.autoExpandedToLv1) tip('古灯已亮 · 听雨荷塘免费扩至 6 尾');
  else if (result.newlyUnlockedDecors.includes('pond_lotus')) tip('初绽荷花 · 已放入别院第一尾鱼');
  else tip('已收入别院');
  return result.ok;
}
function pond() {
  const tier=sm.getPondSceneTierInfo(), p=state.pond;
  const bg='pond-lv'+tier.level;
  scenery(art[bg]?bg:'pond',0,1280);
  paint.fade(0,140,deep,'rgba(6,32,35,0)');
  paint.fade(1090,1280,'rgba(6,32,35,0)',deep);
  const show=id=>p.unlockedDecors[id] && p.activeDecors[id];
  if(show('river_grass') && art['river-grass']){
    ctx.save();
    ctx.globalAlpha=.46;
    ctx.drawImage(art['river-grass'],-50+5*Math.cos(elapsed),933,290,145);
    ctx.restore();
  }
  if(tier.ripple) paint.ripple(tier.ripple[0]*720,tier.ripple[1]*1280,22+elapsed*25%62,.6);
  const list=p.fishes;
  if (!list.length) {
    plate(105,605,510,76);
    text('在鱼护中选择「入池」放养鱼获',360,643,27);
  }
  list.forEach((item,i)=>{
    const sp=getFishById(item.fishId);
    const a=elapsed*(.17+sp.speed*.001+i*.005)+i*2.4;
    const rows=Math.ceil(list.length/2);
    const crowded=list.length>7;
    const y=crowded?470+525*(Math.floor(i/2)+.5)/rows+9*Math.sin(a*1.65):
      489+456*(i+.5)/list.length+28*Math.sin(a*1.65);
    const x=crowded?200+320*(i%2)+109*Math.sin(a):360+(tier.level?234:196)*Math.sin(a);
    const w=Math.min(crowded?102:158,60+sp.sizePx*1.5+Math.sqrt(item.weight)*5);
    const cos=Math.cos(a);
    const dir=Math.sign(cos)*Math.min(1,Math.abs(cos)*5);
    fishArt(item.fishId,item.variant,x,y,w,dir,elapsed*3+i);
    buttons.push({x:x-w/2,y:y-42,w,h:84,run:()=>tip(nameOf(item)+'  ·  '+item.weight+' 斤')});
  });
  if(show('pond_lotus') && art['pond-lotus']) ctx.drawImage(art['pond-lotus'],493,406+4*Math.sin(elapsed),182,91);
  if(show('pond_lamp') && art['pond-lamp']){
    ctx.drawImage(art['pond-lamp'],516,944,225,206);
    paint.glow(625,1018,57+6*Math.sin(elapsed*2),'rgba(255,181,66,.9)');
  }
  plate(26,56,336,74);
  text(tier.name+'  ·  '+list.length+'/'+sm.getPondCapacity()+' 尾',194,93);
  action('布置与扩建',456,52,236,82,()=>open('garden'),true);
  action('回镇',28,1144,184,82,town);
  action('鱼护放养',234,1144,252,82,()=>open('bag'),true);
  action('池鱼',508,1144,184,82,()=>open('pool'));
}
function garden() {
  const p=state.pond, check=sm.checkPondUpgradeStatus();
  const next=check.nextTier;
  text('庭院景致  ·  可容 '+sm.getPondCapacity()+' 尾',360,292,30,gold);
  POND_TIERS.forEach(({level,name},i)=>{
    const unlocked=level<=p.level;
    action(name,65+(i%3)*201,327+76*Math.floor(i/3),188,67,unlocked?()=>{
      const change=sm.setPondSceneLevel(level);
      if(change.ok) open(); else tip(change.msg||'切换失败');
    }:null,p.sceneLevel===level);
  });
  POND_DECORATIONS.forEach(({id,name},i)=>{
    const ready=p.unlockedDecors[id], active=ready&&p.activeDecors[id];
    const y=488+104*i;
    text(name,180,y+36,28);
    if (ready) action(active?'已显示 · 隐藏':'已隐藏 · 显示',385,y,245,72,()=>{
      const result=sm.togglePondDecor(id);
      if(!result.ok) tip(result.msg||'设置失败');
    },active);
    else text(id==='pond_lotus'?'首次放养解锁':'三种鱼同池解锁',490,y+36,25,gold);
  });
  box(84,816,552,1,'#8c8059');
  if (!next) {
    text('本章庭院已扩至上限',360,908,32,gold);
    text('蓬莱仙境 · 可放养 20 尾',360,989,26);
    return;
  }
  text('扩建为'+next.name+'  ·  '+next.capacity+' 尾',360,871,30,gold);
  if(next.requiresLampUnlocked) {
    text('三种鱼同池点灯，自动免费扩建',360,967,29);
    text('当前同池 '+check.distinctInPond+' / 3 种',360,1048,26,gold);
  } else {
    text('鱼谱 '+check.speciesHave+' / '+next.species+' 种   ·   需 '+next.cost+' 文',360,943,27);
    action(check.canUpgrade?'扩建庭院':check.speciesShort?'还差 '+check.speciesShort+' 种鱼':'还差 '+check.goldShort+' 文',
      193,1000,334,88,check.canUpgrade?()=>ask('花费 '+next.cost+' 文扩建至 '+next.capacity+' 尾？',()=>{
        const result=sm.upgradePond(next.level);
        if(result.ok) open();
        tip(result.ok?'扩建完成 · '+next.name:result.msg||'扩建失败');
      }):null,true);
  }
}
function inventory(pool,recipient=null) {
  const chest=panel==='chest',deposit=panel==='deposit';
  const list=pool?state.pond.fishes:chest?state.storage:state.backpack;
  const pages = Math.max(1,Math.ceil(list.length/6));
  page = Math.min(page,pages-1);
  if (!list.length) text(pool?'池中暂无游鱼':chest?'背箱空空，点上方存鱼':'鱼护空空，去渡口抛一竿吧',360,610,32,gold);
  list.slice(page*6,page*6+6).forEach((item,i)=>{
    const y = 262+i*128, id = item.instanceId;
    fishArt(item.fishId,item.variant,103,y+54,104);
    text(nameOf(item),265,y+34,25,paper,212);
    text(item.weight+' 斤 · '+item.price+' 文',265,y+77,23,gold,210);
    if(recipient){
      const label=item.protected?'受保护':recipient.favoriteFishIds.includes(item.fishId)?'偏爱 · 赠送':'赠送';
      action(label,410,y+14,230,76,item.protected?null:()=>offer(item,recipient));
      return;
    }
    if(chest||deposit){
      action(chest?'取回':'存入',398,y+14,120,76,()=>{
        const r=chest?sm.moveToBackpack(id):sm.moveToStorage(id);
        tip(r.ok?(chest?'已取回鱼护':'已存入背箱'):r.msg);
      });
      action('入池',529,y+14,122,76,()=>putInPond(id,chest?'storage':'backpack'));
      return;
    }
    if (pool) {
      action('移回鱼护',386,y+14,158,76,()=>tip(sm.moveFishFromPond(id,'backpack').msg||'已移回鱼护'));
      action('存箱',555,y+14,107,76,()=>tip(sm.moveFishFromPond(id,'storage').msg||'已存入背箱'));
      return;
    }
    action(item.protected?'解保':'保护',380,y+14,90,76,()=>tip(sm.toggleFishProtection(id).msg));
    action('入池',478,y+14,90,76,()=>putInPond(id));
    action('出售',576,y+14,90,76,item.protected?null:()=>ask('出售这尾'+nameOf(item)+'？',()=>{
      const r=sm.sellCatch(id);
      tip(r.ok?'售得 '+r.earned+' 文':r.msg);
    }));
  });
  if (pages>1) {
    action('上一页',60,1050,150,72,page>0?()=>page--:null);
    text((page+1)+' / '+pages,266,1086,24);
    action('下一页',322,1050,150,72,page+1<pages?()=>page++:null);
  }
  if(chest||deposit){
    text(list.length+' / '+(chest?sm.getStorageGear():sm.getBackpackGear()).capacity+' 尾',565,1085,25,gold);
    return;
  }
  const count = list.filter(item=>!item.protected).length;
  if (!recipient && !pool && count) action('批量出售',488,1050,174,72,()=>ask('出售鱼护中 '+count+' 尾未保护的鱼？',()=>{
    sellCreel();
  }));
}
function book() {
  const grades={common:'凡品',uncommon:'灵品',rare:'奇珍',boss:'领主',secret:'秘珍'};
  waters.forEach((id,i)=>action(getWaterById(id).name,72+294*i,252,275,68,()=>{
    bookWater=id;
    if(id==='luhua') loadScenery('marshFish');
  },bookWater===id));
  getFishByWater(bookWater).forEach((sp,i)=>{
    const record=state.codex[sp.id], y=378+108*i;
    plate(56,y-43,164,86,record?'#22504e':'#839f8d','#627c6e',13);
    fishArt(sp.id,'normal',138,y,148,-1,null,!record);
    text(record?sp.name:'尚未发现',334,y-20,28);
    text(grades[sp.rarity]+'  ·  '+sp.minDepth+'–'+sp.maxDepth+' 米',334,y+23,22,gold);
    text(record?'共 '+record.count+' 尾':'偏爱',562,y-20,23);
    text(record?'最大 '+record.maxWeight.toFixed(2)+' 斤':BAITS.find(b=>sp.preferredBaits?.includes(b.id))?.name||'香麦面饵',562,y+23,23,gold,190);
  });
}
function baitShop() {
  BAITS.forEach((b,i)=>{
    const y=266+142*i,n=state.baits[b.id]||0,current=b.id===state.currentBaitId;
    text(b.name+' ×'+n,192,y+28,28,current?gold:paper);
    text(b.sizeLabel+' · '+b.depthHint,185,y+76,22,'#9eccbf',256);
    action(current?'已选':'换饵',326,y+15,120,76,n&&!current?()=>{sm.selectBait(b.id);open();}:null,current);
    text(n?'可用':'镇上补给',552,y+55,24,gold);
  });
}
function quests() {
  state.dailyQuests.forEach((q,i)=>{
    const y=293+i*214,ready=sm.isDailyQuestReady(q);
    text(q.title+'  ·  '+q.reward.gold+' 文',360,y,30,gold);
    text(q.desc,360,y+46,24,paper,570);
    const claim=()=>tip(sm.claimDailyQuest(q.id).msg||'赏金已入账');
    action(q.claimed?'已领取':ready?'领取奖励':'进行中',233,y+82,254,72,!q.claimed&&ready?()=>{
      if(q.type==='deliver_fish'){
        const source=state.backpack.some(c=>c.fishId===q.fishId&&!c.protected)?'鱼护':'背箱';
        ask('从'+source+'交付一尾未保护的'+getFishById(q.fishId).name+'？',claim);
      }
      else claim();
    }:null);
  });
}
function soundSettings(){
  text('青溪 · 晨渡    /    芦泽 · 流萤',360,333,30,gold);
  for(const [i,kind] of ['music','effects'].entries()){
    const v=audio.levels()[kind],y=420+230*i;
    text((i?'钓鱼音效':'背景音乐')+'   '+Math.round(v*100)+'%',360,y,32);
    const values=i?[0,.4,.65,.82,1]:[0,.2,.42,.65,1];
    values.forEach((n,j)=>action(['关','轻','中','响','满'][j],75+j*115,y+56,106,84,()=>{
      if(state.muted && n){sm.toggleMute();syncSound();}
      audio.set(kind,n);
    },v===n));
  }
  action(state.muted?'恢复声音':'全部静音',196,915,328,88,()=>{sm.toggleMute();syncSound();},true);
  text('搏鱼时音乐自动减弱，调节音效可试听鱼讯',360,1081,24,gold);
}
function sheet() {
  buttons=[];
  box(0,viewTop,720,viewBottom-viewTop,'rgba(0,16,21,.55)');
  const shop=scene==='town' && !conversation?.gifting && shopKeys[panel];
  if(!shop)plate(24,120,672,1040,'#103536');
  const titles={chest:'小院背箱',deposit:'随身鱼护',sound:'声音设置',atlas:'山海舆图',garden:'布置与扩建',bag:'随身鱼护',pool:'池中游鱼',book:'山海鱼谱',bait:scene==='town'?'林娘茶楼':'随身鱼饵',gear:'老鲁渔具',boat:'阿木船坊',quests:'今日悬赏'};
  if(conversation?.gifting) gifts();
  else if(shop){
    shopHeader(shop);
    if(conversation)dialogue();
  } else {
    text(titles[panel],176,196,panel==='garden'?32:39,gold);
    if(panel==='bag'&&scene!=='river')action('背箱',343,157,156,76,()=>open('chest'));
    else if(panel==='chest'||panel==='deposit')action(panel==='chest'?'存鱼':'看背箱',343,157,156,76,()=>open(panel==='chest'?'deposit':'chest'));
    else text(panel==='book'?getFishByWater(bookWater).filter(f=>state.codex[f.id]).length+' / 7':state.gold+' 文',418,196,27);
    action('关闭',532,157,132,76,()=>open());
    if (['bag','pool','deposit','chest'].includes(panel)) inventory(panel==='pool');
    else if(panel==='book') book();
    else if(panel==='atlas') atlas();
    else if(panel==='sound') soundSettings();
    else if(panel==='bait') baitShop();
    else if(panel==='quests') quests();
    else if(panel==='garden') garden();

  }
  if(confirm){
    buttons=[];
    box(0,0,720,1280,'rgba(0,15,18,.7)');
    plate(66,495,588,290);
    text(confirm.label,360,582,30,paper,538);
    action('取消',119,656,210,80,()=>{confirm=null;});
    action('确定',391,656,210,80,()=>{const run=confirm.run;confirm=null;run();},true);
  }
}
function riverHeader(water,idle) {
  const glass='rgba(7,37,42,.78)',edge='rgba(222,192,135,.42)';
  const capacity=sm.getBackpackGear().capacity;
  plate(20,14,358,54,glass,edge,15);
  text(water.name,90,41,25,gold);
  text('·  '+state.gold+' 文  ·',203,41,22,paper,104);
  text('鱼护 '+state.backpack.length+'/'+capacity,311,41,22,'#b6dbcd',110);
  plate(20,76,404,51,glass,edge,15);
  const max=sm.getMaxDurability();
  text('耐久 '+state.durability+'/'+max,99,102,21,'#d0e1da',145);
  plate(179,97,128,10,'#0b3b40','transparent',5);
  if(state.durability) plate(179,97,128*state.durability/max,10,'#319681','transparent',5);
  plate(318,84,94,35,'rgba(113,99,59,.34)',edge,14);
  text(sim.weather.name,365,102,21,gold);
  if(!idle) return;
  buttons.push({x:20,y:8,w:358,h:62,run:()=>open('bag')});
  const goal=sm.getNoviceGuideTarget();
  if(goal){
    plate(20,152,234,48,glass,edge,16);
    text('目标 '+goal.step+'/3',78,176,21,gold);
    text(goal.title+' ›',191,176,21);
    buttons.push({x:20,y:138,w:234,h:74,run:()=>tip(goal.desc.replace('背箱','鱼护'))});
  }
  for(const [i,name] of ['sound','bag'].entries()){
    const y=166+i*80;
    plate(629,y-33,66,66,glass,edge,17);
    ctx.save();ctx.translate(662,y);
    ctx.strokeStyle=gold;ctx.lineWidth=2.5;ctx.lineJoin='round';ctx.lineCap='round';
    ctx.beginPath();
    if(!i){
      ctx.moveTo(-14,8);ctx.lineTo(-10,2);ctx.quadraticCurveTo(-10,-12,0,-12);
      ctx.quadraticCurveTo(10,-12,10,2);ctx.lineTo(14,8);ctx.closePath();
      ctx.moveTo(0,-15);ctx.lineTo(0,-12);ctx.moveTo(-3,13);ctx.lineTo(3,13);
      if(state.muted){ctx.moveTo(-15,-15);ctx.lineTo(15,15);}
    } else {
      ctx.strokeRect(-11,-13,22,26);
      ctx.moveTo(-5,-13);ctx.lineTo(-5,13);
      for(const d of [-6,0,6]){ctx.moveTo(0,d);ctx.lineTo(6,d);}
    }
    ctx.stroke();ctx.restore();
    buttons.push({x:621,y:y-39,w:82,h:78,run:()=>open(name)});
  }
}
function depthGuide(water,toY) {
  for(const band of water.layers){
    const y=toY(band.minM);
    if(band.minM) for(let x=14;x<720;x+=22) box(x,y,10,1.5,'rgba(217,244,221,.14)');
    plate(17,y+12,110,46,'rgba(5,34,39,.74)','rgba(203,209,163,.18)',10);
    text(band.name,72,y+26,20,'#e2dfc8');
    text(band.minM+'–'+band.maxM+' m',72,y+46,17,'#a9ccc4');
  }
}
function riverDock(reeds,cam){
  const guide=reeds?marsh.fireflies(elapsed):'';
  const spot=sim.hotspot.x-cam;
  const inView=spot>55 && spot<665;
  if(inView && !guide){
    const x=Math.min(648,Math.max(72,spot));
    paint.ripple(spot,342,48+8*Math.sin(elapsed*2),.54);
    const sy=Math.abs(spot-(sim.boatX-cam))<208? (x>545 || x<325?405:178):302;
    plate(x-63,sy-14,126,28,'rgba(5,33,37,.84)','#8b815b',14);
    text('灵泉鱼窝',x,sy,19,sim.isDropInHotspot()?gold:paper);
  }
  const hint=guide||(!state.totalCaught||inView?'按住江面左右滑动移舟 · 点底轮抛竿':spot<0?'← 向左移舟寻找鱼窝':'向右移舟寻找鱼窝 →');
  plate(175,355,370,34,'rgba(6,39,41,.56)','transparent',17);
  text(hint,360,372,20,'#eee7cb',355);
}
function dockControls(){
  const choices=BAITS.filter(b=>state.baits[b.id]>0);
  const list=choices.length>4?[selectedBait()]:choices;
  if(!list.length) action('鱼饵用尽 · 回镇补给',202,990,316,60,town);
  const step=148;
  list.forEach((b,i)=>{
    const x=360+(i-(list.length-1)/2)*step, active=b.id===state.currentBaitId;
    plate(x-69,997,138,49,active?'rgba(102,80,35,.6)':'rgba(9,39,45,.88)',active?gold:'#395456',15);
    ctx.save();ctx.translate(x-45,1021);
    if(b.id==='worm_bait'){
      ctx.beginPath();ctx.moveTo(-10,6);ctx.bezierCurveTo(-6,-18,3,14,10,-6);
      ctx.lineCap='round';ctx.strokeStyle=b.color;ctx.lineWidth=6;ctx.stroke();
    } else if(b.id==='shrimp_bait'){
      ctx.beginPath();ctx.arc(0,0,7,1,5.6);ctx.lineWidth=6;ctx.strokeStyle=b.color;ctx.stroke();
      paint.circle(5,-5,2,'#462616');
    } else {
      paint.circle(0,0,8,b.color,'#f4dfb3');
      paint.circle(-2,-2,2,'#fff3ce');
    }
    ctx.restore();
    text(b.name.slice(0,2)+' '+state.baits[b.id]+(choices.length>4?' ›':''),x+12,1022,23,paper,94);
    buttons.push({x:x-72,y:985,w:144,h:72,run:()=>{
      if(active || choices.length>4) open('bait'); else sm.selectBait(b.id);
    }});
  });
  for(const [x,label,run,from,to] of [[20,'山海鱼谱',()=>open('book'),'#15383e','#0b2029'],[475,'回青溪镇',town,'#553721','#27190f']]){
    const g=ctx.createLinearGradient(0,1100,0,1182);
    g.addColorStop(0,from);g.addColorStop(1,to);
    plate(x,1100,225,82,g,'#987e52',18);
    text(label,x+112,1141,29);
    buttons.push({x,y:1084,w:225,h:114,run});
  }
  const count=state.dailyQuests.filter(q=>sm.isDailyQuestReady(q)).length;
  if(count){paint.circle(689,1106,16,'#a43727',paper,2);text(String(count),689,1106,21);}
  ctx.save();ctx.translate(360,1130);ctx.scale(.87,.87);paint.reel(0,0,'抛竿入水');ctx.restore();
  buttons.push({x:250,y:1058,w:220,h:177,run:cast});
}
function catchResult(r) {
  paint.specimen(r,sim.resultElapsed,fishArt);
  const count=state.pond.fishes.length, cap=sm.getPondCapacity();
  const canPlace=r.storedInBackpack && count<cap;
  const label=!r.storedInBackpack?'已自动出售':(canPlace?'收入别院':'别院已满')+' ('+count+'/'+cap+')';
  action(label,105,721,239,68,canPlace?()=>{
    if(putInPond(r.catchItem.instanceId))sim.dismissResult();
    else sim.resultAutoDismiss=false;
  }:null,canPlace);
  action('再抛一竿',359,721,143,68,cast);
  action('收起',518,721,98,68,()=>sim.dismissResult());
  plate(144,805,432,49,'rgba(6,34,39,.87)','#93845f',24);
  plate(165,817,25,25,state.quickResultMode?'#237a67':'#f6f2e7','#d7cba9',6);
  if(state.quickResultMode){
    ctx.beginPath();ctx.moveTo(170,829);ctx.lineTo(176,835);ctx.lineTo(186,823);
    ctx.strokeStyle=paper;ctx.lineWidth=3;ctx.stroke();
  }
  text('快速模式（仅普通重复鱼自动收起）',375,830,21,paper,354);
  buttons.push({x:143,y:797,w:434,h:72,run:()=>{
    sm.setQuickResultMode(!state.quickResultMode);
    // Never close a card the player is interacting with.
    sim.resultAutoDismiss=false;
  }});
}
function river() {
  const water=sm.getCurrentWater(), reeds=water.id==='luhua';
  const toY=d=>depthToY(d,water.maxDepth);
  const boat=state.boatLevel?art.skiff:art.boat;
  const p = sim.phase, cam = sim.cameraX, dir = sim.boatDir;
  const bx = sim.boatX - cam, hx = sim.hookX - cam;
  const hy = toY(sim.hookDepth);
  if(reeds) marsh.background(viewTop,elapsed,water);
  else {
    if (art.sky) ctx.drawImage(art.sky,-cam,viewTop,1600,340-viewTop);
    if (art.river) ctx.drawImage(art.river,0,340,720,664);
  }
  if (sim.weather.id==='rain') {
    ctx.beginPath();
    for(let i=0;i<42;i++){
      const x=(i*139+elapsed*90)%740, y=(i*53+elapsed*470)%326;
      ctx.moveTo(x,y); ctx.lineTo(x+3,y+14);
    }
    ctx.strokeStyle='rgba(255,255,255,.56)'; ctx.lineWidth=1.5; ctx.stroke();
  }
  if (!reeds && sim.weather.tint) box(0,viewTop,720,1004-viewTop,sim.weather.tint);
  depthGuide(water,toY);
  ctx.save();
  for(let i=0;i<4;i++){
    ctx.beginPath();
    for(let x=0;x<=730;x+=10){
      const y=349+14*i+4*Math.sin(x*.025+elapsed+i)+3*Math.cos(x*.05-elapsed*.7);
      if(x===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.lineWidth=2;ctx.strokeStyle='rgba(237,247,194,'+(.14-i*.03)+')';ctx.stroke();
  }
  ctx.restore();
  for (const t of sim.treasures) {
    paint.treasure(t.kind,t.x-cam,toY(t.depth)+Math.sin(t.bobPhase)*6);
  }
  const bob=Math.sin(elapsed*1.9)*2;
  for(let i=0;i<3;i++){
    const t=(i/3+elapsed*.32)%1;
    paint.ripple(bx-dir*82,342+4*t,23+t*67,.65*(1-t));
  }
  if (!flight) for (const r of sim.ripples) paint.ripple(r.x-cam,r.y,r.r,r.alpha);
  ctx.save();
  ctx.translate(bx,310+bob);
  ctx.scale(dir,1);
  let hand={x:-10,y:1};
  if(boat && state.boatLevel){
    ctx.drawImage(boat,-150,-52,300,100);
    hand=drawAngler(ctx,19.5,16,elapsed,p,sim.fightTension);
    paint.glow(136,-16,21,'rgba(255,175,76,.54)');
  } else if (boat) ctx.drawImage(boat,-130,-48,260,87);
  else box(-100,10,200,20,'#be985b');
  ctx.restore();
  const load=p==='FIGHT'?sim.fightTension/100:0;
  const [rodX,ty]=paint.rod(bx+dir*hand.x,310+bob+hand.y,dir,load,state.boatLevel?126:161);
  for (let i=0;i<22;i++) {
    const x=(i*113+Math.sin(elapsed+i)*12+720)%720;
    const y=983-(i*97+elapsed*18)%621;
    ctx.beginPath(); ctx.arc(x,y,1+i%3,0,Math.PI*2);
    ctx.strokeStyle='rgba(200,250,237,.28)'; ctx.lineWidth=1.5; ctx.stroke();
  }
  for (const fish of sim.swimmers) {
    const hooked = fish === sim.activeSwimmer && (p === 'BITE' || p === 'FIGHT');
    const x = hooked ? hx : fish.x-cam;
    if (x < -70 || x > 790) continue;
    const w=fish.species.sizePx*2.65;
    const drift=hooked?0:Math.sin(fish.tailPhase*.28)*5*(1-fish.interest);
    const y=hooked?hy:toY(fish.depth)+drift;
    const sp=fish.species, cx=hooked?hx-fish.dir*w*.445:x;
    const hidden=!(hooked && p==='FIGHT') &&
      ((sp.rarity!=='common' && !state.codex[sp.id]) || !sm.hasVariantRecord(sp.id,fish.variant));
    const special=fish.variant && fish.variant!=='normal';
    ctx.save();
    if(special || sp.rarity==='secret') paint.glow(cx,y,w*.52,'rgba(242,193,83,.32)');
    if(hidden) {
      ctx.globalAlpha=.8;
      if(y>740) paint.glow(cx,y,w*.66,'rgba(87,180,155,.20)');
    }
    fishArt(sp.id,fish.variant,cx,y,w,fish.dir,fish.tailPhase,hidden);
    if(hidden && sp.rarity==='boss') paint.circle(cx+fish.dir*w*.32,y,2.6,'#d3a658');
    if(special) {ctx.translate(cx,y-6);ctx.rotate(Math.PI/4);box(-3,-3,6,6,gold);}
    ctx.restore();
  }
  if (p !== 'IDLE' && p !== 'RESULT') {
    const t = 1-flight/0.42, x = rodX+(hx-rodX)*t, y = ty+(hy-ty)*t-220*t*(1-t);
    ctx.strokeStyle = 'rgba(255,249,221,.88)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rodX,ty);
    ctx.quadraticCurveTo((rodX+x)/2+(p==='FIGHT'?0:sim.hookSway), (ty+y)/2, x,y);
    ctx.stroke();
    if (p!=='FIGHT' && p!=='BITE') {
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x,y+10);
      ctx.arc(x+6,y+10,6,Math.PI,0,true); ctx.stroke();
      paint.circle(x,y,5,sm.getCurrentBait().color,gold);
    }
  }
  paint.fade(893,1005,'rgba(6,32,35,0)',deep);
  paint.fade(1004,viewBottom,deep,'#051119');
  for(const pop of sim.popups) text(pop.text,Math.max(200,Math.min(520,pop.x-cam)),pop.y,25,pop.color,384);
  const caught=p==='RESULT' && sim.lastResult?.catchItem;
  riverHeader(water,p==='IDLE'||caught);
  if (p==='IDLE' || caught) {
    if(!caught)riverDock(reeds,cam);
    dockControls();
    if(caught){
      // Returning to the field via a dock action must not leave a stale transfer button.
      for(const button of buttons){
        const run=button.run;
        button.run=()=>{sim.dismissResult();run();};
      }
      catchResult(sim.lastResult);
    }
  } else if (p==='RESULT') {
    const snapped=sim.lastResult.type==='SNAPPED';
    plate(102,427,516,204,'#f5ebd5','#1c4240',19);
    text(snapped?'鱼线绷断了':'鱼儿逃走了',360,491,39,ink);
    text(snapped?'张力过高时松手，让鱼缓一缓':'留意鱼的动向，及时提竿收线',360,568,24,ink);
    action('关闭',36,1108,203,110,()=>sim.dismissResult());
    action('再试一竿',267,1108,417,110,cast,true);
  } else {
    const fighting=p==='FIGHT', bite=p==='BITE';
    if (fighting) {
      paint.battle(sim.fightTension,sim.fightProgress,sim.fishIntent==='SURGE');
      buttons.push({x:140,y:1014,w:440,h:238,run:()=>sim.pressAction()});
    } else {
      const band=reeds?getLuhuaBandByDepth(sim.hookDepth).name:
        !state.totalCaught && sim.hookDepth<8 ? (p==='SINKING'?'轻提悬停，等鱼靠近':'横滑靠近小鱼'):'横滑控钩';
      text(bite?'鱼咬钩了！':flight?'抛竿入水':sim.hookDepth.toFixed(1)+' 米   ·   '+(sim.weedTangled?'缠草 · 横移或轻抖':band),360,1048,32,gold);
      if(p==='HOVERING') {
        action('继续下沉',20,1110,202,110,()=>sim.resumeSink());
        action('轻抖诱鱼',240,1110,276,110,()=>sim.pressAction(),true);
        action('收竿',534,1110,166,110,()=>sim.cancelCast());
      } else {
        action('收竿',36,1110,206,110,()=>sim.cancelCast());
        action(bite?'立即提竿':sim.weedTangled?'轻抖脱草':'轻提悬停',266,1110,418,110,()=>sim.pressAction(),true);
      }
    }
  }
}
function cast() {
  if (state.durability<=0) { town(); tip('已回镇修好船只'); return; }
  if (state.backpack.length>=sm.getBackpackGear().capacity) {
    sim.dismissResult(); open('bag'); tip('鱼护已满，请先入池或出售'); return;
  }
  sim.pressAction();
  flight=.42;
}
function draw() {
  buttons=[];
  box(-left/scale,viewTop,width/scale,viewBottom-viewTop,deep);
  ctx.save();
  ctx.beginPath();
  const bleed=scene==='cover'?left/scale:0;
  ctx.rect(-bleed,viewTop,720+2*bleed,viewBottom-viewTop);
  ctx.clip();
  if (scene==='cover') cover();
  if (scene==='river') river();
  if (scene==='town') village();
  if (scene==='pond') pond();
  if (panel) sheet();
  if (!panel && pictures.failed.size && (scene!=='river'||sim.phase==='IDLE')) {
    const first=pictures.failed.keys().next().value;
    action('0.5.5 · '+pictures.failed.size+' 张未加载 · '+first+' · 点此重试',93,797,534,75,()=>pictures.retry());
  }
  ctx.restore();
  if (storageError || (message && until>elapsed)) {
    const y = scene==='town' && shopKeys[panel] && !conversation ? 263 : panel ? 1210 : scene==='river' && sim.phase==='RESULT' ? 220 : 742;
    plate(62,y-39,596,78);
    text(storageError?'存档读写失败，请检查本地存储':message,360,y,26,gold,556);
  }
}
const point = t => ({x:(t.clientX-left)/scale,y:(t.clientY-offset)/scale});
wx.onTouchStart(e => {
  if (finger || paused || flight || !e.changedTouches.length) return;
  interacted=true;
  const t=e.changedTouches[0], {x,y}=point(t);
  if (x<0 || x>720 || y<0 || y>1280) return;
  const hit=buttons.find(b=>x>=b.x && x<=b.x+b.w && y>=b.y && y<=b.y+b.h);
  finger={id:t.identifier,start:x,startY:y,last:x,phase:sim.phase,at:Date.now(),moved:false,drag:!hit && !panel && scene==='river' && y<1004};
  if (hit) {
    hit.run();
    if (sim.phase==='IDLE') onHook=null;
    draw();
  }
});
wx.onTouchMove(e => {
  if (!finger?.drag || flight) return;
  const t = e.changedTouches.find(v => v.identifier === finger.id);
  if (!t) return;
  const {x,y} = point(t);
  if(Math.hypot(x-finger.start,y-finger.startY)*scale>7) finger.moved=true;
  if (sim.phase === 'IDLE') sim.setBoatJoystick(Math.max(-1,Math.min(1,(x-finger.start)/100)));
  else if (sim.phase==='SINKING') sim.nudgeHookX(x-finger.last);
  else if (sim.phase==='HOVERING') {
    const range=tuning.hookSteerMaxOffsetPx;
    sim.hookX=Math.max(60,sim.hookCastX-range,Math.min(1540,sim.hookCastX+range,sim.hookX+x-finger.last));
  }
  finger.last = x;
});
function release() {
  finger = null;
  sim.setBoatJoystick(0);
  sim.releaseAction();
}
wx.onTouchEnd(e => {
  if(!finger) return;
  const t=e.changedTouches.find(v=>v.identifier===finger.id);
  if(!t) return;
  const {x,y}=point(t);
  const tap=finger.drag && !finger.moved && Date.now()-finger.at<360 &&
    Math.hypot(x-finger.start,y-finger.startY)*scale<=7;
  if(tap && sim.phase===finger.phase && ['SINKING','HOVERING'].includes(sim.phase)) {
    sim.pressAction();
    draw();
  }
  release();
});
wx.onTouchCancel(release);
wx.onHide(() => { paused = true; release(); save(); syncSound(); });
wx.onShow(() => { time = 0; paused = false; syncSound(); });
function frame() {
  if (!paused) {
    const now = Date.now();
    const dt = time ? Math.min(0.05,Math.max(0,(now-time)/1000)) : 0;
    time = now;
    elapsed += dt;
    if (scene === "river" && !panel) {
      if (flight) {
        flight = Math.max(0,flight-dt);
        if(!flight) audio.playSplash();
      } else sim.update(dt);
      if (sim.phase==="IDLE" || sim.phase==="RESULT") onHook=null;
    }
    audio.duck(scene==='river' && ['FIGHT','BITE'].includes(sim.phase));
    draw();
  }
  requestAnimationFrame(frame);
}
frame();
module.exports = { sim, sm };
