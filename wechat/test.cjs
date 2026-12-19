const assert = require('node:assert/strict');
const events = {}, saves = {};
let next, clock = 1, seed = 42;
Date.now = () => clock;
Math.random = () => (seed = (seed*16807)%2147483647)/2147483647;
global.requestAnimationFrame = fn => { next = fn; };
global.wx = {
  createCanvas:()=>({getContext:()=>new Proxy({}, {get:()=>()=>{}})}),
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
function tap(x){ touch('Start',x); touch('End',x); }
const {sim,sm}=require('./dist/game.js');
touch('Start',360,500); touch('Move',210,500); tick(20); touch('End');
assert.equal(sim.boatDir,-1);
tap(); tick(15);
assert.equal(sim.hookDepth,0.5);
assert.equal(sim.phase,'SINKING');
events.Hide(); tick(50); events.Show(); tick(20);
assert.ok(sim.hookDepth>0.5);
function bite() {
  sim.hookDepth=5;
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
tap(120);
assert.equal(reloaded.sm.state.backpack.length,0);
console.log('OK: turn, cast, suspend, sink, bite, fight, catch, retry, snap, close, reload, sell');
