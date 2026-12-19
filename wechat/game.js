const { GameStateManager } = require('./src/engine/state.js');
const { FishingSimulation, depthToY } = require('./src/engine/fishing.js');
const { getFishById } = require('./src/config/fish.js');

const { getFishByWater } = require('./src/config/fish.js');
const { BAITS, RODS, BOATS, BACKPACKS } = require('./src/config/items.js');
const { getVariantMeta } = require('./src/config/variants.js');
const species = getFishByWater('qingxi');
const canvas = wx.createCanvas();
const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
const ratio = Math.min(2, info.pixelRatio || 1);
const width = info.windowWidth, height = info.windowHeight;
const top = info.safeArea?.top || 0;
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


const art = {};
for (const [id, path] of Object.entries({
  sky:'waters/qingxi', river:'scenes/qingxi-depth', boat:'boats/wood_raft', skiff:'boats/wupeng',
  dawn:'scenes/jade-dawn',town:'scenes/qingxi-town',pond:'pond/qingxi-pond',
  ...Object.fromEntries(species.map(sp=>[sp.id,'fish/'+sp.id])),
  ...Object.fromEntries(['ink','gold','moon','dragon'].map(v=>[v,'variants/koi-'+v]))
})) {
  const image = wx.createImage();
  image.onload = () => { art[id] = image; };
  image.onerror = () => console.warn('Missing image', path);
  image.src = 'assets/' + path + '.webp';
}
const audio = {};
for (const key of ['unlock','playJig','playPerfectHook','playHookSet','playTreasure','playSurge',
  'playWarning','playExhaustedCue','playReelTick','playSnap','playEscape']) audio[key] = () => {};
for (const [key, file] of Object.entries({playCast:'cast', playBite:'bite', playCatchFanfare:'catch'})) {
  let sound;
  audio[key] = () => {
    try {
      if (sm.state.muted || paused) return;
      if (!sound) {
        sound = wx.createInnerAudioContext();
        sound.src = file + '.wav';
      }
      sound.stop();
      sound.play();
    } catch (error) { console.warn(error); }
  };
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
sm.getUnlockedWaterIds = () => ['qingxi'];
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
sim.onToast = tip;
sim.onResult = () => { sim.resultAutoDismiss = false; save(); };
function open(name='') {
  panel = name;
  page = 0;
  confirm = null;
  message = '';
  if (name === 'quests') sm.ensureDailyQuests();
}
function depart() {
  if (state.durability <= 0) sm.returnToTown();
  sim.dismissResult();
  sim.populateWater({rotateWeather:true});
  scene = 'river';
  open();
}
function town() {
  if (scene === 'river') {
    sim.dismissResult();
    sm.returnToTown();
  }
  scene = 'town';
  open();
}
function ask(label,run) { confirm = {label,run}; }
function text(str,x,y,size=30,color=paper,max=670) {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = size+'px "Noto Serif CJK SC", serif';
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
  plate(x,y,w,h,bright?jade:undefined,bright?gold:undefined,h/2);
  text(label,x+w/2,y+h/2,h>80?34:26,run?paper:'#91aaa5',w-18);
  if (run) buttons.push({x,y,w,h,run});
}
function fishArt(id,variant,x,y,w,dir=-1) {
  const skin = ['qingxi_carp','crimson_koi'].includes(id) && art[variant];
  const image = skin || art[id];
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(-dir,1);
  if (image) ctx.drawImage(image,-w/2,-w/4,w,w/2);
  else box(-w/4,-4,w/2,8,gold);
  ctx.restore();
}
function nameOf(item) {
  return (item.variant && item.variant!=='normal' ? getVariantMeta(item.variant).name+'·':'')+getFishById(item.fishId).name;
}
function scenery(id,top,h) {
  if (art[id]) ctx.drawImage(art[id],0,top,720,h);
}
function cover() {
  const h = 720*1496/1051;
  scenery('dawn',80,h);
  if (art.dawn) {
    ctx.save();
    ctx.globalAlpha=.4+.25*Math.sin(elapsed*2);
    ctx.fillStyle='#ffcb63';
    ctx.beginPath(); ctx.arc(135,80+h*.555,6,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  text('沧 澜 垂 钓',360,205,78,art.dawn?ink:paper);
  text('一 叶 轻 舟    ·    一 竿 山 海',360,291,26,art.dawn?ink:gold);
  action('泛 舟 青 溪',182,1010,356,96,depart,true);
  action('入 镇',244,1136,232,72,town);
}
function village() {
  scenery('town',112,1023);
  text('青 溪 古 镇     ·     '+state.gold+' 文',290,63,35,gold);
  for(const [label,x,y,run] of [
    ['林娘茶楼',140,280,()=>open('bait')],['青溪别院',573,305,()=>{scene='pond';}],
    ['老鲁渔具',136,565,()=>open('gear')],['阿木船坊',570,531,()=>open('boat')],
    ['悬赏榜',152,796,()=>open('quests')],['渡口出航',507,942,depart]
  ]) action(label,x-97,y-37,194,74,run,label==='渡口出航');
  action('山海鱼谱',32,1160,216,78,()=>open('book'));
  action('鱼护',268,1160,184,78,()=>open('bag'));
  action(state.muted?'开启声音':'关闭声音',472,1160,216,78,()=>sm.toggleMute());
}
function pond() {
  scenery('pond',0,1280);
  const list = state.pond.fishes;
  plate(26,56,336,74);
  text('青溪别院  ·  '+list.length+'/'+sm.getPondCapacity()+' 尾',194,93);
  if (!list.length) {
    plate(105,605,510,76);
    text('在鱼护中选择「入池」放养鱼获',360,643,27);
  }
  list.forEach((item,i)=>{
    const angle = elapsed*(.24+.025*i)+i*2.5;
    const x = 360+215*Math.sin(angle), y = 450+490*(i+.5)/list.length+44*Math.sin(angle*1.6);
    const w = 80+getFishById(item.fishId).sizePx*1.7;
    fishArt(item.fishId,item.variant,x,y,w,Math.cos(angle)>0?1:-1);
    buttons.push({x:x-w/2,y:y-50,w,h:100,run:()=>tip(nameOf(item)+'  ·  '+item.weight+' 斤')});
  });
  action('回镇',28,1144,184,82,town);
  action('鱼护放养',234,1144,252,82,()=>open('bag'),true);
  action('池鱼',508,1144,184,82,()=>open('pool'));
}
function inventory(pool) {
  const list = pool ? state.pond.fishes : state.backpack;
  const pages = Math.max(1,Math.ceil(list.length/6));
  page = Math.min(page,pages-1);
  if (!list.length) text(pool?'池中暂无游鱼':'鱼护空空，去渡口抛一竿吧',360,610,32,gold);
  list.slice(page*6,page*6+6).forEach((item,i)=>{
    const y = 262+i*128, id = item.instanceId;
    fishArt(item.fishId,item.variant,103,y+54,104);
    text(nameOf(item),265,y+34,25,paper,212);
    text(item.weight+' 斤 · '+item.price+' 文',265,y+77,23,gold,210);
    if (pool) {
      action('移回鱼护',414,y+14,214,76,()=>tip(sm.moveFishFromPond(id,'backpack').msg||'已移回鱼护'));
      return;
    }
    action(item.protected?'解保':'保护',380,y+14,90,76,()=>tip(sm.toggleFishProtection(id).msg));
    action('入池',478,y+14,90,76,()=>tip(sm.moveFishToPond(id,'backpack').msg||'已收入别院'));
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
  const count = list.filter(item=>!item.protected).length;
  if (!pool && count) action('批量出售',488,1050,174,72,()=>ask('出售鱼护中 '+count+' 尾未保护的鱼？',()=>{
    const r=sm.sellAllBackpack();
    tip('售得 '+r.earned+' 文');
  }));
}
function book() {
  const grades={common:'凡品',uncommon:'灵品',rare:'奇珍',boss:'领主',secret:'秘珍'};
  species.forEach((sp,i)=>{
    const record=state.codex[sp.id], y=318+118*i;
    if (record) fishArt(sp.id,'normal',136,y,148);
    else text('？',136,y,42,'#80aca1');
    text(record?sp.name:'尚未发现',334,y-20,28);
    text(grades[sp.rarity]+'  ·  '+sp.minDepth+'–'+sp.maxDepth+' 米',334,y+23,22,gold);
    text(record?'共 '+record.count+' 尾':'偏爱',562,y-20,23);
    text(record?'最大 '+record.maxWeight.toFixed(2)+' 斤':BAITS.find(b=>sp.preferredBaits?.includes(b.id))?.name||'香麦面饵',562,y+23,23,gold,190);
  });
}
function baitShop() {
  BAITS.forEach((b,i)=>{
    const y=266+142*i, n=state.baits[b.id]||0, current=b.id===state.currentBaitId;
    text(b.name+' ×'+n,192,y+28,28,current?gold:paper);
    text(b.sizeLabel+' · '+b.depthHint,192,y+76,22,'#9eccbf');
    action(current?'已选':'换饵',326,y+15,120,76,n&&!current?()=>{sm.selectBait(b.id);open();}:null,current);
    if (scene==='town') action(sm.getNpcPrice('linniang',b.price)+'文 / '+b.bundle+'份',456,y+15,204,76,()=>tip(sm.buyBait(b.id).msg));
    else text(n?'可用':'镇上补给',552,y+55,24,gold);
  });
}
function workshop() {
  const rows = panel==='boat' ? [['boat',BOATS,1]] : [['rod',RODS,RODS.length-1],['backpack',BACKPACKS,BACKPACKS.length-1]];
  rows.forEach(([kind,items,limit],i)=>{
    const level=state[kind+'Level'], next=items[level+1], y=342+i*324;
    text('现有  ·  '+items[level].name,360,y,32,gold);
    if (!next || level>=limit) return text('已达本章最高等级',360,y+99);
    const price=sm.getNpcPrice(kind==='boat'?'amu':'laolu',next.price);
    text(next.name+(next.capacity?'  ·  容量 '+next.capacity+' 尾':''),360,y+75);
    action('升级  ·  '+price+' 文',204,y+134,312,78,()=>ask('花费 '+price+' 文换装'+next.name+'？',()=>tip(sm.buyUpgrade(kind).msg)),true);
  });
}
function quests() {
  state.dailyQuests.forEach((q,i)=>{
    const y=293+i*214,ready=sm.isDailyQuestReady(q);
    text(q.title+'  ·  '+q.reward.gold+' 文',360,y,30,gold);
    text(q.desc,360,y+46,24,paper,570);
    const claim=()=>tip(sm.claimDailyQuest(q.id).msg||'赏金已入账');
    action(q.claimed?'已领取':ready?'领取奖励':'进行中',233,y+82,254,72,!q.claimed&&ready?()=>{
      if(q.type==='deliver_fish') ask('交付一尾未保护的'+getFishById(q.fishId).name+'？',claim);
      else claim();
    }:null);
  });
}
function sheet() {
  buttons=[];
  box(0,0,720,1280,'rgba(0,16,21,.55)');
  plate(24,120,672,1040,'#103536');
  const titles={bag:'随身鱼护',pool:'池中游鱼',book:'山海鱼谱',bait:scene==='town'?'林娘茶楼':'随身鱼饵',gear:'老鲁渔具',boat:'阿木船坊',quests:'今日悬赏'};
  text(titles[panel],176,196,39,gold);
  text(panel==='book'?species.filter(f=>state.codex[f.id]).length+' / 7':state.gold+' 文',418,196,27);
  action('关闭',532,157,132,76,()=>open());
  if (panel==='bag'||panel==='pool') inventory(panel==='pool');
  else if(panel==='book') book();
  else if(panel==='bait') baitShop();
  else if(panel==='quests') quests();
  else workshop();
  if(confirm){
    buttons=[];
    box(0,0,720,1280,'rgba(0,15,18,.7)');
    plate(66,495,588,290);
    text(confirm.label,360,582,30,paper,538);
    action('取消',119,656,210,80,()=>{confirm=null;});
    action('确定',391,656,210,80,()=>{const run=confirm.run;confirm=null;run();},true);
  }
}
function river() {
  const boat=state.boatLevel?art.skiff:art.boat;
  const p = sim.phase, cam = sim.cameraX, dir = sim.boatDir;
  const bx = sim.boatX - cam, hx = sim.hookX - cam;
  const hy = depthToY(sim.hookDepth,24);
  box(0,0,720,1280,'#0c3035');
  if (art.sky) ctx.drawImage(art.sky,-cam,0,1600,340);
  if (art.river) ctx.drawImage(art.river,0,340,720,664);
  if (sim.weather.id==='rain') {
    ctx.beginPath();
    for(let i=0;i<42;i++){
      const x=(i*139+elapsed*90)%740, y=(i*53+elapsed*470)%326;
      ctx.moveTo(x,y); ctx.lineTo(x+3,y+14);
    }
    ctx.strokeStyle='rgba(255,255,255,.56)'; ctx.lineWidth=1.5; ctx.stroke();
  }
  if (sim.weather.tint) box(0,0,720,1004,sim.weather.tint);
  for (const t of sim.treasures) {
    const x=t.x-cam, y=depthToY(t.depth,24);
    plate(x-21,y-21,42,42,undefined,gold,21);
    text({coin:'钱',chest:'匣',silk:'丝'}[t.kind],x,y,22,gold);
  }
  ctx.save();
  ctx.translate(bx,310);
  ctx.scale(dir,1);
  if (boat) ctx.drawImage(boat,-130,-48,260,87);
  else box(-100,10,200,20,'#be985b');
  ctx.restore();
  const rodX = bx + dir*135, ty = p === 'FIGHT' ? 200 + sim.fightTension : 200;
  ctx.strokeStyle = '#342a24';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(bx+dir*(state.boatLevel?65:-10),311);
  ctx.quadraticCurveTo(bx+dir*85,165,rodX,ty);
  ctx.stroke();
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
    const w=(fish.species.sizePx*2.65)*(1+.035*Math.sin(fish.tailPhase));
    fishArt(fish.species.id,fish.variant,hooked?hx+fish.dir*w*.38:x,hooked?hy:depthToY(fish.depth,24),w,fish.dir);
  }
  if (p !== 'IDLE' && p !== 'RESULT') {
    const t = 1-flight/0.42, x = rodX+(hx-rodX)*t, y = ty+(hy-ty)*t-220*t*(1-t);
    ctx.strokeStyle = '#fff4cd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rodX,ty);
    ctx.lineTo(x,y);
    ctx.stroke();
    ctx.fillStyle = '#fcb858';
    ctx.beginPath();
    ctx.arc(x,y,7,0,Math.PI*2);
    ctx.fill();
  }
  for(const pop of sim.popups) text(pop.text,Math.max(200,Math.min(520,pop.x-cam)),pop.y,25,pop.color,384);
  plate(18,24,406,64);
  text('青溪古渡   ·   鱼护 '+state.backpack.length+'/'+sm.getBackpackGear().capacity+'   ·   '+state.gold+' 文',221,56,26);
  plate(18,98,350,56);
  text(sim.weather.name+'   ·   耐久 '+state.durability+'/'+sm.getMaxDurability(),193,126,25,gold);
  if (p==='IDLE') {
    const bait=selectedBait();
    action(bait.name+' ×'+state.baits[bait.id]+'  ·  换饵',22,914,354,74,()=>open('bait'));
    action('山海鱼谱',495,914,202,74,()=>open('book'));
    text(!state.totalCaught?'左右滑动移舟，轻点抛竿':sim.isDropInHotspot()?'落点在鱼窝内':sim.hotspot.x>sim.getCastDropX()?'向右移舟寻找鱼窝 →':'← 向左移舟寻找鱼窝',360,1042,27,gold);
    action('鱼护',18,1108,180,110,()=>open('bag'));
    action('抛竿入水',218,1092,284,142,cast,true);
    action('回镇',522,1108,180,110,town);
  } else if (p==='RESULT') {
    const r=sim.lastResult, item=r.catchItem;
    plate(72,410,576,500,'#f3e6c7','#c5a975',24);
    if (item) {
      text(r.isNewSpecies?'初 获':r.isRecordBreak?'破 纪':'渔 获',360,485,32,'#a84229');
      fishArt(item.fishId,item.variant,360,605,310);
      text(nameOf(item),360,739,43,ink);
      text(item.weight+' 斤   ·   '+item.stars+' 星   ·   '+item.price+' 文',360,813,30,ink);
    } else {
      text(r.type==='SNAPPED'?'鱼线绷断了':'鱼儿逃走了',360,590,46,ink);
      text('收线时留意张力，适时松手',360,720,29,ink);
    }
    text(item?(r.storedInBackpack?'已收入鱼护':'鱼护已满，自动售得 '+r.autoSoldGold+' 文'):'稍歇片刻，再试一竿',360,1045,29,gold);
    if (r.storedInBackpack) {
      action('收入别院',239,924,242,78,()=>{
        const moved=sm.moveFishToPond(item.instanceId,'backpack');
        if (moved.ok) sim.dismissResult();
        tip(moved.msg || '已收入别院');
      },true);
    }
    action('关闭',36,1108,203,110,()=>sim.dismissResult());
    action('再试一竿',267,1108,417,110,cast,true);
  } else {
    const fighting=p==='FIGHT', bite=p==='BITE';
    if (fighting) {
      text('张力',94,1046,25); text('收线',94,1092,25);
      for(const [y,value,color] of [[1036,sim.fightTension,sim.fightTension>75?'#ef7056':gold],[1082,sim.fightProgress,'#65daca']]) {
        box(156,y,490,18,'#071b20'); box(156,y,4.9*value,18,color);
      }
      action(sim.fightTension>75?'松手降张力':sim.fishIntent==='SURGE'?'鱼在冲刺 · 松手':'按住收线',140,1132,440,106,()=>sim.pressAction(),true);
    } else {
      text(bite?'鱼咬钩了！':flight?'抛竿入水':sim.hookDepth.toFixed(1)+' 米   ·   横滑控钩',360,1048,32,gold);
      action('收竿',36,1110,206,110,()=>sim.cancelCast());
      action(bite?'立即提竿':p==='SINKING'?'轻提悬停':'继续下沉',266,1110,418,110,
        ()=>p==='HOVERING'?sim.resumeSink():sim.pressAction(),true);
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
  box(0,0,720,1280,ink);
  ctx.save();
  ctx.beginPath(); ctx.rect(0,0,720,1280); ctx.clip();
  if (scene==='cover') cover();
  if (scene==='river') river();
  if (scene==='town') village();
  if (scene==='pond') pond();
  if (panel) sheet();
  ctx.restore();
  if (storageError || (message && until>elapsed)) {
    const y = panel ? 1210 : scene==='river' && sim.phase==='RESULT' ? 330 : 742;
    plate(62,y-39,596,78);
    text(storageError?'存档读写失败，请检查本地存储':message,360,y,26,gold,556);
  }
}
const point = t => ({x:(t.clientX-left)/scale,y:(t.clientY-offset)/scale});
wx.onTouchStart(e => {
  if (finger || paused || flight || !e.changedTouches.length) return;
  const t=e.changedTouches[0], {x,y}=point(t);
  if (x<0 || x>720 || y<0 || y>1280) return;
  const hit=buttons.find(b=>x>=b.x && x<=b.x+b.w && y>=b.y && y<=b.y+b.h);
  finger={id:t.identifier,start:x,last:x,drag:!hit && !panel && scene==='river' && y<1004};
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
  const {x} = point(t);
  if (sim.phase === 'IDLE') sim.setBoatJoystick(Math.max(-1,Math.min(1,(x-finger.start)/100)));
  else if (['SINKING','HOVERING'].includes(sim.phase)) sim.nudgeHookX(x-finger.last);
  finger.last = x;
});
function release() {
  finger = null;
  sim.setBoatJoystick(0);
  sim.releaseAction();
}
wx.onTouchEnd(e => {
  if (finger && e.changedTouches.some(t => t.identifier === finger.id)) release();
});
wx.onTouchCancel(release);
wx.onHide(() => { paused = true; release(); save(); });
wx.onShow(() => { time = 0; paused = false; });
function frame() {
  if (!paused) {
    const now = Date.now();
    const dt = time ? Math.min(0.05,Math.max(0,(now-time)/1000)) : 0;
    time = now;
    elapsed += dt;
    if (scene === "river" && !panel) {
      if (flight) flight = Math.max(0,flight-dt);
      else sim.update(dt);
      if (sim.phase==="IDLE" || sim.phase==="RESULT") onHook=null;
    }
    draw();
  }
  requestAnimationFrame(frame);
}
frame();
module.exports = { sim, sm };
