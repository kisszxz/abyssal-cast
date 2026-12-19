const assert = require('node:assert/strict');
const events = {}, saves = {};
let next, clock = 1, seed = 42;
Date.now = () => clock;
Math.random = () => (seed = (seed*16807)%2147483647)/2147483647;
global.requestAnimationFrame = fn => { next = fn; };
global.wx = {
  createCanvas:()=>({getContext:()=>new Proxy({}, {get:(_,key)=>String(key).includes('Gradient')?()=>({addColorStop(){}}):()=>{}})}),
  getWindowInfo:()=>({windowWidth:720,windowHeight:1280}),
  createImage:()=>({width:100,height:100,set src(v){this.onload();}}), createInnerAudioContext:()=>({stop(){},play(){}}),
  getStorageSync:key=>saves[key], setStorageSync:(key,value)=>{ saves[key]=value; }
};
for(const name of ['TouchStart','TouchMove','TouchEnd','TouchCancel','Hide','Show']) {
  wx['on'+name] = fn => { events[name] = fn; };
}
function tick(count=1) {
  while(count--){ clock+=20; next(); }
}
function touch(name,x=500,y=1150) {
  events['Touch'+name]({changedTouches:[{identifier:1,clientX:x,clientY:y}]});
}
function tap(x=400,y=1150){ touch('Start',x,y); touch('End',x,y); }
const {sim,sm}=require('./dist/game.js');
tap(360,1060); tick();
assert.ok(new Set(sim.swimmers.map(s=>s.species.id)).size>1);
touch('Start',360,500); touch('Move',210,500); tick(20); touch('End');
assert.equal(sim.boatDir,-1);
tap(); tick(15);
assert.equal(sim.hookDepth,0.5);
assert.equal(sim.phase,'SINKING');
events.Hide(); tick(50); events.Show(); tick(20);
assert.ok(sim.hookDepth>0.5);
function bite() {
  sim.hookDepth=5;
  sim.swimmers=[sim.makeSwimmer(require('./dist/src/config/fish').getFishById('silver_minnow'),true,'normal')];
  tap();
  assert.equal(sim.phase,'HOVERING');
  for(let i=0;i<300 && sim.phase!=='BITE';i++){
    Object.assign(sim.swimmers[0], {x:sim.hookX,depth:sim.hookDepth,spooked:0});
    tick();
  }
  assert.equal(sim.phase,'BITE');
  touch('Start');
  assert.equal(sim.phase,'FIGHT');
}
bite();
for(let i=0;i<1200 && sim.phase==='FIGHT';i++){
  if(sim.fightTension>65) touch('End');
  if(sim.fightTension<25 && !sim.holdingInput) touch('Start');
  tick();
}
touch('End');
assert.equal(sim.lastResult?.type,'CAUGHT');
assert.equal(sm.state.backpack.length,1);
tap(); tick(25); bite();
sim.handleLineSnap(); touch('End'); tick();
assert.equal(sim.lastResult.type,'SNAPPED');
tap(120);
assert.equal(sim.phase,'IDLE');
events.Hide();
delete require.cache[require.resolve('./dist/game.js')];
const reloaded=require('./dist/game.js');
assert.equal(reloaded.sm.state.backpack.length,1);
const store=reloaded.sm, s=store.state;
const {getFishById,getFishByWater}=require('./dist/src/config/fish');
assert.equal(getFishByWater('qingxi').length,7);
for(const fish of getFishByWater('qingxi')) assert.ok(require('node:fs').existsSync(__dirname+'/dist/assets/fish/'+fish.id+'.png'));
tap(360,1170); // cover -> town
tap(140,280);
const initial=s.baits.wheat_bait;
tap(562,566);
assert.equal(s.baits.wheat_bait,initial+5);
tap(410,699);
assert.equal(s.currentBaitId,'worm_bait');
tap(610,83);tap(341,1190);
const first=s.backpack[0].instanceId;
const write=wx.setStorageSync;
wx.setStorageSync=()=>{throw Error('full');};
tap(522,320);
assert.equal(s.backpack.length,1);
assert.equal(s.pond.fishes.length,0);
wx.setStorageSync=write;
tap(522,320);
assert.equal(s.pond.fishes[0].instanceId,first);
assert.equal(s.backpack.length,0);
const special=store.addCatch(getFishById('crimson_koi'),3,10,'moon').catchItem;
store.addCatch(getFishById('qingxi_carp'),2);
tick();
tap(550,1080); tap(210,690); // cancel
assert.equal(s.backpack.length,2);
tap(550,1080); tap(470,690);
assert.equal(s.backpack.length,1);
assert.equal(s.backpack[0].instanceId,special.instanceId);
assert.equal(s.pond.fishes.length,1);
tap(590,186);
tap(570,305); tap(589,1180); tap(510,320);
assert.equal(s.pond.fishes.length,0);
assert.equal(s.backpack[1].instanceId,first);
tap(590,186); tap(111,1180);
tap(134,1198); tick(); tap(590,186);
s.gold=2000;
tap(140,570); tap(420,743); tap(470,690);
assert.equal(s.rodLevel,1);
tap(610,83);
tap(570,530); tap(420,743); tap(470,690);
assert.equal(s.boatLevel,1);
tap(610,83);
const q=s.dailyQuests.find(q=>q.type==='deliver_fish');
q.fishId='crimson_koi';
assert.equal(store.claimDailyQuest(q.id).ok,false);
assert.ok(s.backpack.includes(special));
const normal=store.addCatch(getFishById('crimson_koi'),3).catchItem;
tap(152,796);
tap(360,408+214*s.dailyQuests.indexOf(q)); tap(470,690);
assert.ok(q.claimed);
assert.ok(s.backpack.includes(special) && !s.backpack.includes(normal));
tap(590,186); tap(505,942);
s.baits.worm_bait=1;
tap(); tick(30);
assert.equal(store.getCurrentBait().id,'worm_bait');
tap(100); tick();
assert.equal(store.getCurrentBait().id,'wheat_bait');
console.log('OK: cast, fight, snap, reload, shop, pond rollback, protection, sale, gear, quests and bait');

// Repeat navigation and casting with a notch and the WeChat menu above the stage.
for(const [w,h,menu,bottom] of [[390,844,87,34],[375,667,60,0],[360,800,64,24]]) {
  wx.getWindowInfo=()=>({windowWidth:w,windowHeight:h,safeArea:{top:20,bottom:h-bottom}});
  wx.getMenuButtonBoundingClientRect=()=>({bottom:menu});
  delete require.cache[require.resolve('./dist/game.js')];
  const {sim:game}=require('./dist/game.js');
  const scale=Math.min(w/720,(h-bottom-menu)/1280);
  const press=(x,y)=>tap(w/2+(x-360)*scale,(h-bottom+menu)/2+(y-640)*scale);
  press(360,1172);
  press(560,942);
  press(360,1154);
  assert.equal(game.phase,'SINKING');
  tick(25);
  press(120,1160);
  assert.equal(game.phase,'IDLE');
}
console.log('OK: three viewport and menu layouts');

// A new slot, with the art packages loaded through the same paths as DevTools.
const fs=require('node:fs');
const packages=require('./dist/game.json').subpackages;
const requested=[];
const slot='jade-abyss:wechat-poc:v1';
delete saves[slot];
wx.getWindowInfo=()=>({windowWidth:720,windowHeight:1280});
wx.getMenuButtonBoundingClientRect=()=>({bottom:0});
const loadedImages=new Set();
wx.createImage=()=>({width:640,height:320,set src(path){
  loadedImages.add(path);
  assert.ok(fs.existsSync(__dirname+'/dist/'+path),path);
  this.onload();
}});
wx.loadSubpackage=({name,success})=>{
  const pack=packages.find(p=>p.name===name);
  assert.ok(fs.existsSync(__dirname+'/dist/'+pack.root+'game.js'));
  requested.push(name);
  success();
};
function restart(){
  delete require.cache[require.resolve('./dist/game.js')];
  return require('./dist/game.js').sm;
}
const owner=restart();
assert.deepEqual(requested,[]);
tap(360,1172); tap(140,280); tap(610,83); tap(575,305);
assert.deepEqual(requested,['qingMusic','shops','garden']);
assert.ok(loadedImages.has('shops/boat.jpg') && loadedImages.has('assets/boats/wood_raft.png'));
const pond=owner.state.pond;
const stock=(id,variant='normal')=>{
  const fish=owner.addCatch(getFishById(id),2,5,variant).catchItem;
  return owner.moveFishToPond(fish.instanceId);
};
assert.ok(stock('qingxi_carp').ok);
assert.ok(pond.unlockedDecors.pond_lotus);
assert.ok(stock('qingxi_carp','moon').ok);
assert.ok(stock('silver_minnow').ok);
assert.equal(pond.level,0);
assert.equal(stock('mandarin_fish').code,'POND_FULL');
assert.equal(owner.state.backpack.length,1);
assert.ok(owner.moveFishFromPond(pond.fishes[1].instanceId,'backpack').ok);
assert.ok(owner.moveFishToPond(owner.state.backpack[0].instanceId).autoExpandedToLv1);
assert.ok(pond.unlockedDecors.pond_lamp);
assert.equal(owner.getPondCapacity(),6);
assert.equal(owner.upgradePond(2).code,'INSUFFICIENT_SPECIES');
stock('ink_catfish'); stock('crimson_koi');
assert.equal(owner.upgradePond(2).code,'INSUFFICIENT_GOLD');
owner.state.gold=600;
tap(560,88);
tap(490,620);
assert.equal(pond.activeDecors.pond_lotus,false);
tap(355,1046); tap(210,697);
assert.equal(owner.state.gold,600);
wx.setStorageSync=()=>{throw Error('quota');};
tap(355,1046); tap(470,690);
assert.equal(owner.state.gold,600);
assert.equal(pond.level,1);
assert.equal(pond.sceneLevel,1);
wx.setStorageSync=write;
tap(355,1046); tap(470,690); tap(470,690);
assert.equal(owner.state.gold,300);
assert.equal(owner.getPondCapacity(),10);
assert.equal(pond.sceneLevel,2);
assert.equal(owner.upgradePond(2).ok,false);
tap(560,88);tap(140,390);
const restored=restart();
assert.equal(restored.getPondSceneLevel(),0);
assert.equal(restored.getPondCapacity(),10);
assert.equal(restored.state.pond.fishes.length,5);
assert.equal(restored.state.pond.activeDecors.pond_lotus,false);
assert.equal(restored.state.gold,300);
console.log('OK: lazy scenery, pond decor, distinct species, full pool, expansion, rollback and scene reload');
let attempts=0;
wx.loadSubpackage=({fail})=>{ attempts++; fail('offline'); };
const warn=console.warn;
try {
  console.warn=()=>{};
  const offline=restart();
  tap(360,1172);tap(140,280);
  const before=offline.state.baits.wheat_bait;
  tap(562,566);
  assert.equal(offline.state.baits.wheat_bait,before+5);
  tap(610,83);tap(140,280);tap(610,83);tap(573,305);
  assert.equal(attempts,4);
  tap(560,88);tap(140,390);
  assert.equal(offline.getPondCapacity(),10);
} finally { console.warn=warn; }
console.log('OK: subpackage failure, fallback shop and retry');

// V0.5 first visit, including a V0.4-style save without the new chapter.
const played=[];
wx.createInnerAudioContext=()=>({
  play(){played.push(this.src);this.active=true;},stop(){this.active=false;},
  pause(){this.active=false;},destroy(){this.active=false;}
});
wx.loadSubpackage=({name,success})=>{
  assert.ok(packages.some(pack=>pack.name===name),name);
  success();
};
delete saves[slot];
const captain=restart(), trip=require('./dist/game.js').sim;
tap(360,1172);tap(618,64);tap(525,720);
assert.equal(captain.state.currentWaterId,'qingxi');
assert.equal(captain.state.boatLevel,0);
captain.state.gold=3800;tick();
tap(420,743);tap(470,690);tap(610,83);
assert.equal(captain.state.boatLevel,1);
tap(617,70);tap(528,722);tick();
assert.equal(captain.state.currentWaterId,'luhua');
assert.equal(captain.getMaxReachableDepth(),36);
assert.ok(trip.swimmers.every(f=>f.species.waterId==='luhua'));
assert.deepEqual(captain.getUnlockedWaterIds(),['qingxi','luhua']);
assert.ok(played.includes('reedMusic/theme.wav'));
const {WEATHERS}=require('./dist/src/config/weather');
trip.weather=WEATHERS.find(w=>w.id==='night');
assert.ok(trip.maybeSpawnFireflyCandidate({force:true}));
trip.fireflyEvent.x=trip.boatX;
tick(60);
const charge=trip.fireflyEvent.charge;
events.Hide();tick(80);assert.equal(trip.fireflyEvent.charge,charge);
events.Show();tick(1);
trip.boatX-=60;tick();assert.equal(trip.fireflyEvent.charge,0);
trip.boatX+=60;tick(155);assert.equal(trip.fireflyEvent.state,'ACTIVE');
trip.boatX-=145;
assert.ok(trip.isDropInFirefly());
tap();tick(24);
assert.equal(trip.inFireflyCast,true);
assert.equal(trip.fireflyEvent,null);
assert.ok(played.includes('splash.wav'));
trip.swimmers=[];
trip.hookDepth=13;tick();
assert.equal(trip.weedTangled,true);
tap();tick();assert.equal(trip.phase,'HOVERING');assert.equal(trip.weedTangled,false);
const oldX=trip.hookX;
touch('Start',350,514);touch('Move',309,515);touch('End');
assert.equal(trip.hookX,oldX-41);
trip.hookDepth=25;tick();
assert.ok(trip.leviathanPass?.isLuhuaLegend);
assert.equal(trip.canTriggerLuhuaLegendOmen(),false);
assert.equal(captain.state.codex.ancient_shadow_catfish,undefined);
const other=getFishByWater('luhua');
assert.equal(other.length,7);
for(const sp of other)assert.ok(fs.existsSync(__dirname+'/dist/marshFish/'+sp.id+'.png'));
trip.activeSwimmer=trip.swimmers[0]=trip.makeSwimmer(other[1],true,'normal');
trip.startFight();trip.completeCatch();tick(22);
assert.equal(trip.lastResult.waterName,'芦花幽泽');
assert.equal(trip.lastResult.catchItem.caughtWaterId,'luhua');
tap(225,752);tick();assert.equal(captain.state.pond.fishes.length,1);
tap(617,1161);tap(615,70);tap(207,875);tick();
assert.equal(captain.state.currentWaterId,'qingxi');
assert.equal(trip.leviathanPass,null);
assert.ok(trip.swimmers.every(f=>f.species.waterId==='qingxi'));
tap(612,1160);tap(576,307);
const fishIds=[...getFishByWater('qingxi'),...other].filter(f=>f!==other[1]);
for(const f of fishIds){
  const c=captain.addCatch(f,f.minWeight,3).catchItem;
  if(captain.checkPondUpgradeStatus().canUpgrade) {
    tap(560,88);tap(355,1046);tap(470,690);
  }
  assert.ok(captain.moveFishToPond(c.instanceId).ok);
}
assert.equal(captain.getPondCapacity(),20);
assert.equal(captain.state.pond.fishes.length,14);
const checked=restart();
assert.equal(checked.getPondCapacity(),20);
assert.equal(checked.state.pond.fishes.length,14);
console.log('OK: atlas unlock, night charge, pause, cast, weeds, legend, return, 14 fish and 20 pond slots');

const callbacks={}, tracks=[];
const mixer=require('./dist/sound.js')({
  loadSubpackage({name,success}){callbacks[name]=success;},
  getStorageSync(){},setStorageSync(){},
  createInnerAudioContext(){
    const v=wx.createInnerAudioContext();
    tracks.push(v);return v;
  }
});
mixer.scene('qingxi',true);
mixer.scene('luhua',true);
callbacks.qingMusic();assert.equal(tracks.length,0);
callbacks.reedMusic();assert.equal(tracks[0].src,'reedMusic/theme.wav');
const normalVolume=tracks[0].volume;
mixer.duck(true);assert.ok(tracks[0].volume<normalVolume);
mixer.scene('luhua',false);assert.equal(tracks[0].active,false);
mixer.scene('luhua',true);assert.equal(tracks[0].active,true);
mixer.set('music',0);assert.equal(tracks[0].active,false);
mixer.set('effects',0);mixer.playBite();assert.equal(tracks.length,1);
console.log('OK: stale music callbacks, ducking, mute and resume');

const imagePaths=require('./dist/imagePaths.js');
const {loadImage}=require('@napi-rs/canvas');
async function validatePictures(){
  const pending=[],art={};
  const loader=require('./dist/images.js')({createImage:()=>({
    width:20,height:10,set src(url){pending.push({url,image:this});}
  })},art);
  for(const key of Object.keys(imagePaths)) loader.load(key,key);
  assert.equal(pending.length,4);
  const first=pending.shift();
  first.image.onerror({errMsg:'simulated missing image'});
  const retry=pending.pop();
  assert.equal(retry.url,'./'+first.url);
  const warn=console.warn;
  try {console.warn=()=>{};retry.image.onerror({});} finally {console.warn=warn;}
  assert.equal(loader.failed.size,1);
  loader.retry();
  while(pending.length) pending.shift().image.onload();
  assert.equal(Object.keys(art).length,Object.keys(imagePaths).length);
  assert.equal(loader.failed.size,0);
  for(const file of Object.values(imagePaths)){
    const bytes=fs.readFileSync(__dirname+'/dist/'+file);
    assert.ok(file.endsWith('.png')||file.endsWith('.jpg'),file);
    assert.equal(bytes.readUInt16BE(0),file.endsWith('.png')?0x8950:0xffd8,file);
    const img=await loadImage(bytes);
    assert.ok(img.width>0 && img.height>0,file);
  }
  console.log('OK: '+Object.keys(imagePaths).length+' packaged JPEG/PNG images decoded, queue and retry verified');
}
validatePictures().catch(e=>{console.error(e);process.exitCode=1;});

// Both a water tap and the central button should lift, while a swipe or cancel must not.
delete saves[slot];
const social=restart(), fishing=require('./dist/game.js').sim;
tap(360,1060);tap();tick(25);
fishing.swimmers=[];fishing.hookDepth=8;
tap(310,548);
assert.equal(fishing.phase,'HOVERING');
assert.equal(fishing.hookDepth,6.8);
tap(310,548);tap(360,1150);
assert.ok(Math.abs(fishing.hookDepth-4.4)<.001);
const depth=fishing.hookDepth;
touch('Start',250,500);touch('Move',313,510);touch('Move',250,500);touch('End',250,500);
assert.equal(fishing.hookDepth,depth);
touch('Start',240,510);events.TouchCancel();
assert.equal(fishing.hookDepth,depth);
tap(110,1150);assert.equal(fishing.phase,'SINKING');
tap(330,530);tap(600,1150);assert.equal(fishing.phase,'IDLE');
tap(610,1160);
for(const [npc,x,y] of [['amu',570,530],['laolu',140,570],['linniang',140,280]]){
  tap(x,y);tap(556,392);
  assert.equal(social.state.npcAffinity[npc],12);
  tap(533,1030);
  assert.equal(social.state.npcAffinity[npc],12);
  assert.equal(social.state.npcChatIndex[npc],2);
  tap(610,83);
}
const locked=social.addCatch(getFishById('crimson_koi'),2,4,'moon').catchItem;
const gift=social.addCatch(getFishById('crimson_koi'),2,4).catchItem;
tap(140,280);tap(556,392);tap(315,1030);
tap(530,310);tap(460,699);
assert.equal(social.state.backpack.length,2);
tap(530,440);tap(209,699);
assert.equal(social.state.backpack.length,2);
wx.setStorageSync=()=>{throw Error('quota');};
tap(530,440);tap(460,699);
assert.equal(social.state.backpack[1].instanceId,gift.instanceId);
assert.equal(social.state.npcAffinity.linniang,12);
wx.setStorageSync=write;
tap(530,440);tap(460,699);
assert.equal(social.state.backpack.length,1);
assert.equal(social.state.backpack[0].instanceId,locked.instanceId);
assert.equal(social.state.npcAffinity.linniang,51);
assert.equal(social.getNpcPrice('linniang',100),95);
const again=restart();
assert.equal(again.state.npcAffinity.linniang,51);
tap(360,1170);tap(140,280);tap(556,392);
assert.equal(again.state.npcAffinity.linniang,51);
tap(610,83);tap(505,942);tap(610,1160);
tap(140,280);tap(556,392);
assert.equal(again.state.npcAffinity.linniang,63);
console.log('OK: repeat jig, drag, NPC chats, protected gifts, cancel, rollback, discount and reload');

// Observe actual drawImage calls. A normal sprite must never leak through a missing mask.
delete saves[slot];
const drawn=[],labels=[];
wx.createCanvas=()=>({getContext:()=>new Proxy({
  drawImage(img){drawn.push(img.path);},fillText(t){labels.push(t);}
},{get:(o,k)=>o[k] || (String(k).includes('Gradient')?()=>({addColorStop(){}}):()=>{})})});
wx.createImage=()=>({width:320,height:160,set src(path){this.path=path;this.onload();}});
const ui=restart(), lake=require('./dist/game.js').sim;
ui.state.boatLevel=1;
ui.selectWater('luhua');
tap(360,1060);
const swimmer=lake.makeSwimmer(getFishById('moon_eel'),true,'normal');
const plain=lake.makeSwimmer(getFishById('reed_loach'),true,'normal');
lake.swimmers=[swimmer,plain];
lake.update=()=>{}; // Hold the snapshot at each phase without running the physics clock.
function renderPhase(phase){
  lake.phase=phase;lake.activeSwimmer=swimmer;
  for(const f of lake.swimmers) f.x=lake.cameraX+340;
  drawn.length=labels.length=0;
  events.Show();tick();
}
renderPhase('IDLE');
assert.ok(drawn.includes('marshFish/moon_eel-ink.png') && !drawn.includes('marshFish/moon_eel.png'));
assert.ok(drawn.includes('marshFish/reed_loach.png'));
assert.ok(drawn.some(path=>path.startsWith('luhua/weed-')));
assert.ok(['芦影浅滩','琥珀幽潭','玄泽深处'].every(t=>labels.includes(t)));
tap(120,1141);assert.ok(drawn.includes('marshFish/reed_loach-ink.png'));
tap(590,186);tap(665,246);assert.ok(labels.includes('随身鱼护'));tap(590,186);
ui.state.baits={wheat_bait:3,worm_bait:2};tick();tap(435,1020);
assert.equal(ui.state.currentBaitId,'worm_bait');
renderPhase('BITE');assert.ok(drawn.includes('marshFish/moon_eel-ink.png'));
renderPhase('FIGHT');assert.ok(drawn.includes('marshFish/moon_eel.png'));
ui.state.codex.moon_eel={count:1,maxWeight:3};
renderPhase('IDLE');assert.ok(drawn.includes('marshFish/moon_eel.png'));
swimmer.variant='gold';
renderPhase('IDLE');assert.ok(drawn.includes('marshFish/moon_eel-ink.png'));
console.log('OK: ink masks, reveal, variant mystery, web weed bands, depths, bag and bait controls');

delete saves[slot];
const market=restart(), ms=market.state;
ms.gold=500;ms.npcAffinity.linniang=75;
const keep=market.addCatch(getFishById('crimson_koi'),3,4,'moon').catchItem;
const trade=market.addCatch(getFishById('qingxi_carp'),2,3).catchItem;
tap(360,1170);tap(140,280);
assert.ok(drawn.includes('shops/tea.jpg'));
const proceeds=Math.round(trade.price*1.09),money=ms.gold;
assert.ok(labels.includes('售得 '+proceeds+' 文'));
tap(545,966);tap(200,696);assert.equal(ms.gold,money);
const writer=wx.setStorageSync;
wx.setStorageSync=()=>{throw Error('no space');};
tap(545,966);tap(469,696);
assert.equal(ms.backpack.length,2);assert.equal(ms.gold,money);
wx.setStorageSync=writer;
tap(545,966);tap(469,696);
assert.deepEqual(ms.backpack,[keep]);assert.equal(ms.gold,money+proceeds);
tap(170,1070);
const spiritStock=ms.baits.spirit_bait||0;
tap(542,568);assert.equal(ms.baits.spirit_bait,spiritStock+5);
tap(358,1188);assert.ok(drawn.includes('shops/tackle.jpg'));
tap(567,1188);assert.ok(drawn.includes('shops/boat.jpg'));
tap(455,1042);tap(470,690);assert.equal(ms.storageLevel,1);
tap(610,83);tap(350,1190);tap(418,190);tap(418,190);
wx.setStorageSync=()=>{throw Error('no space');};
tap(455,318);assert.deepEqual(ms.backpack,[keep]);assert.equal(ms.storage.length,0);
wx.setStorageSync=writer;
const gear=market.getStorageGear.bind(market);
market.getStorageGear=()=>({capacity:0});
tap(455,318);assert.equal(ms.backpack.length,1);
market.getStorageGear=gear;
tap(455,318);assert.deepEqual(ms.storage,[keep]);assert.equal(ms.backpack.length,0);
tap(418,190);tap(455,318);assert.deepEqual(ms.backpack,[keep]);
tap(418,190);tap(455,318);tap(418,190);tap(575,318);
assert.equal(ms.pond.fishes[0].instanceId,keep.instanceId);assert.equal(ms.storage.length,0);
tap(610,185);tap(575,305);tap(582,1175);tap(602,318);
assert.equal(ms.pond.fishes.length,0);assert.equal(ms.storage[0].instanceId,keep.instanceId);
const savedBox=restart().state;
assert.ok(savedBox.storage[0].protected && savedBox.storageLevel===1);
assert.equal(savedBox.backpack.length+savedBox.pond.fishes.length,0);
console.log('OK: shop art, ledger switches, tea sales, protected fish, storage upgrade, capacity, rollback and 3-way transfers');

// Drive the shared catch settlement rather than mocking its record and quick-mode flags.
delete saves[slot];
const album=restart(), castSim=require('./dist/game.js').sim;
tap(360,1060);
function land(id,weight,variant='normal'){
  labels.length=0;
  Object.assign(castSim,{phase:'FIGHT',fightFish:getFishById(id),fightVariant:variant,fightWeight:weight,fightStartDepth:9});
  castSim.completeCatch();tick();
  return castSim.lastResult;
}
const firstCard=land('mandarin_fish',4.45);
assert.ok(labels.includes('山海博物志 · 灵品 · 青溪古渡'));
assert.ok(labels.includes('估价 78 文') && labels.includes('初入图鉴  ｜  青溪古渡鱼谱 1/7'));
assert.ok(labels.includes('初') && labels.includes('获'));
tap(240,832);tick(90);
assert.equal(album.state.quickResultMode,true);
assert.equal(castSim.phase,'RESULT');
tap(206,754);assert.equal(album.state.pond.fishes[0].instanceId,firstCard.catchItem.instanceId);
assert.equal(castSim.phase,'IDLE');
land('mandarin_fish',3.8);tick(40);assert.equal(castSim.phase,'RESULT');
tick(50);assert.equal(castSim.phase,'IDLE');
land('mandarin_fish',4.9);tick(90);
assert.ok(labels.includes('破') && labels.includes('纪'));
assert.equal(castSim.phase,'RESULT');
tap(564,753);assert.equal(castSim.phase,'IDLE');
for(const [id,weight,variant] of [['qingxi_carp',3,'normal'],['qingxi_carp',2,'moon'],['crimson_koi',4,'normal'],['crimson_koi',3,'normal']]){
  land(id,weight,variant);tick(90);
  assert.equal(castSim.phase,'RESULT');
  if(variant==='moon')assert.ok(labels.includes('已收入随身鱼护 · 已保护'));
  if(id==='qingxi_carp')tap(200,754);else tap(560,755);
}
assert.equal(album.state.pond.fishes.length,3);
land('silver_minnow',.35);tick(90);
assert.ok(labels.includes('别院已满 (3/3)'));
const inCreel=album.state.backpack.length;
tap(202,755);assert.equal(album.state.backpack.length,inCreel);
assert.equal(castSim.phase,'RESULT');
tap(430,750);assert.equal(castSim.phase,'SINKING');
assert.equal(restart().state.quickResultMode,true);
console.log('OK: specimen card, quick repeats, manual close, records, variants, full pond, recast and saved setting');

delete saves[slot];
let keyboard,input,confirmName;
wx.showKeyboard=opts=>{keyboard=opts;};
wx.onKeyboardInput=fn=>{input=fn;};
wx.onKeyboardConfirm=fn=>{confirmName=fn;};
const home=restart(), angling=require('./dist/game.js').sim;
tap(360,1060);
function specimen(variant,weight){
  labels.length=0;
  Object.assign(angling,{phase:'FIGHT',fightFish:getFishById('mandarin_fish'),fightVariant:variant,fightWeight:weight,fightStartDepth:9});
  angling.completeCatch();tick();
  return angling.lastResult.catchItem;
}
const pet=specimen('ink',4.45);
assert.ok(labels.includes('山海异珍 · 墨染 · 灵品 · 青溪古渡'));
assert.ok(labels.includes('墨染 · 桃花鳜鱼')&&labels.includes('首')&&labels.includes('珍')&&labels.includes('墨'));
assert.ok(labels.includes('通体泼墨玄黑，似宣纸飞白游弋水中。'));
tap(200,750);
specimen('ink',5);
assert.ok(labels.includes('破')&&labels.includes('纪')&&labels.some(l=>l.includes('超越旧纪 +0.55 斤')));
tap(560,752);
for(const [v,title] of [['gold','金鳞'],['moon','月华'],['dragon','龙纹']]){
  specimen(v,3);
  assert.ok(labels.includes(title+' · 桃花鳜鱼'));
  tap(560,752);
}
tap(580,1130);tap(572,305);
labels.length=0;
tap(360,720);
assert.ok(labels.includes('青 溪 别 院   ·   游 鱼 签'));
assert.ok(labels.includes('灵品  ·  已保护'));
tap(170,822);assert.equal(keyboard.maxLength,10);
input({value:'小墨'});tap(220,476);
assert.equal(pet.nickname,'');
tap(170,822);confirmName({value:'小墨'});tick();
assert.equal(pet.nickname,'小墨');
const normalWriter=wx.setStorageSync;
wx.setStorageSync=()=>{throw Error('full');};
tap(170,822);input({value:'不应保存'});tap(440,476);
assert.equal(pet.nickname,'小墨');
wx.setStorageSync=normalWriter;
tap(170,822);confirmName({value:''});tick();assert.equal(pet.nickname,'');
tap(170,822);input({value:'一二三四五六七八九十多'});tap(440,476);
assert.equal(pet.nickname,'一二三四五六七八九十');
tap(530,823);
const baitBefore={...home.state.baits},goldBefore=home.state.gold;
tap(615,205);tap(248,720);tick(25);
assert.deepEqual(home.state.baits,baitBefore);assert.equal(home.state.gold,goldBefore);
assert.ok(labels.includes('轻点池面撒米 · 不消耗鱼饵'));
labels.length=0;tap(85,201);tick(3);assert.equal(labels.length,0);
tap(356,688);assert.ok(labels.includes('静观'));
tap(600,1180);tap(115,310);tap(364,825);
assert.equal(home.state.pond.fishes.length,0);
const recovered=restart().state.storage.find(i=>i.instanceId===pet.instanceId);
assert.ok(recovered.protected&&recovered.nickname===pet.nickname);
console.log('OK: four forms and seals, record delta, tap fish, rename and rollback, quiet view, free feeding, storage reload');

// Codex navigation observes the saved records; no row may award, sell or transfer a fish.
delete saves[slot];
const journal=restart();
function pick(x,y){
  labels.length=0;drawn.length=0;tap(x,y);
}
function sees(label){assert.ok(labels.includes(label),label+' missing: '+labels.join(' / '));}
pick(360,1170);pick(130,1190);
sees('鱼谱 0/14');sees('异珍录 0/56');
assert.ok(drawn.includes('assets/fish/mandarin_fish-ink.png'));
assert.ok(!labels.includes('桃花鳜鱼'));
pick(140,590);sees('尚未发现');sees('赤蚯沉饵、灵露玉饵');
pick(130,181);pick(110,263);sees('1 / 2 页');
pick(580,1160);sees('2 / 2 页');assert.ok(drawn.includes('marshFish/reed_loach-ink.png'));
pick(370,182);sees('1 / 8 页');
for(let i=2;i<=8;i++){pick(580,1160);sees(i+' / 8 页');}
pick(580,1160);tick();sees('8 / 8 页');
pick(133,1160);sees('7 / 8 页');
pick(209,267);sees('已收录 0 / 8  ·  点鱼看详情');
pick(577,1160);pick(162,363);pick(133,181);sees('2 / 2 页');
for(const x of [310,410,510,610]){
  pick(x,268);sees('已收录 0 / 14  ·  点鱼看详情');
}
pick(590,185);
const addForm=(v,w)=>journal.addCatch(getFishById('mandarin_fish'),w,10,v).catchItem;
const inkPet=addForm('ink',4.45);
journal.moveFishToPond(inkPet.instanceId,'backpack');
journal.renamePondFish(inkPet.instanceId,'小墨');
const extra=addForm('ink',5),lunar=addForm('moon',4);
journal.toggleFishProtection(extra.instanceId);
assert.ok(journal.sellCatch(extra.instanceId).ok);
journal.toggleFishProtection(lunar.instanceId);
assert.ok(journal.giftFishToNpc('laolu',lunar.instanceId).ok);
const reopened=restart();
pick(360,1170);
const beforeBook=JSON.stringify(reopened.state);
pick(134,1190);sees('鱼谱 1/14');sees('异珍录 2/56');
pick(382,185);pick(308,262);sees('别院收藏中');
pick(120,370);sees('墨染 · 桃花鳜鱼');sees('别院收藏中 · 1 尾  「小墨」');
assert.ok(labels.some(l=>l.startsWith('最大 5.00 斤   ·   累计 2 尾')));
assert.ok(labels.some(l=>l.startsWith('首获于 青溪古渡')));
pick(478,1074);sees('月华 · 桃花鳜鱼');sees('别院暂未放养');
pick(351,1074);sees('此形态尚未收录');assert.ok(drawn.includes('assets/fish/mandarin_fish-ink.png'));
pick(116,1074);sees('已发现 2 种异变');
pick(119,181);sees('已收录 1 / 14  ·  点鱼看详情');
pick(595,182);assert.equal(JSON.stringify(reopened.state),beforeBook);
assert.ok(reopened.moveFishFromPond(inkPet.instanceId,'storage').ok);
pick(132,1185);pick(370,182);pick(130,360);sees('别院暂未放养');
const oldJournal=JSON.parse(saves[slot]);delete oldJournal.data.variantCodex;
saves[slot]=JSON.stringify(oldJournal);restart();pick(360,1170);pick(122,1190);
sees('鱼谱 1/14');sees('异珍录 0/56');
console.log('OK: two-water codex, filters, locked art, records after sale and gift, exact pond form, legacy slot');
