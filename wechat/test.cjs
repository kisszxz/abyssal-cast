const assert = require('node:assert/strict');
const events = {}, saves = {};
let next, clock = 1, seed = 42;
Date.now = () => clock;
Math.random = () => (seed = (seed*16807)%2147483647)/2147483647;
global.requestAnimationFrame = fn => { next = fn; };
global.wx = {
  createCanvas:()=>({getContext:()=>new Proxy({}, {get:(_,key)=>String(key).includes('Gradient')?()=>({addColorStop(){}}):()=>{}})}),
  getWindowInfo:()=>({windowWidth:720,windowHeight:1280}),
  createImage:()=>({}), createInnerAudioContext:()=>({stop(){},play(){}}),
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
for(const fish of getFishByWater('qingxi')) assert.ok(require('node:fs').existsSync(__dirname+'/dist/assets/fish/'+fish.id+'.webp'));
tap(360,1170); // cover -> town
tap(140,280);
const initial=s.baits.wheat_bait;
tap(562,500);
assert.equal(s.baits.wheat_bait,initial+5);
tap(381,610);
assert.equal(s.currentBaitId,'worm_bait');
tap(341,1190);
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
tap(140,570); tap(360,665); tap(470,690);
assert.equal(s.rodLevel,1);
tap(590,186);
tap(570,530); tap(360,665); tap(470,690);
assert.equal(s.boatLevel,1);
tap(590,186);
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
wx.createImage=()=>({width:640,height:320,set src(path){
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
tap(360,1172); tap(140,280); tap(590,186); tap(575,305);
assert.deepEqual(requested,['shops','garden']);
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
  tap(562,500);
  assert.equal(offline.state.baits.wheat_bait,before+5);
  tap(590,186);tap(140,280);tap(590,186);tap(573,305);
  assert.equal(attempts,3);
  tap(560,88);tap(140,390);
  assert.equal(offline.getPondCapacity(),10);
} finally { console.warn=warn; }
console.log('OK: subpackage failure, fallback shop and retry');
