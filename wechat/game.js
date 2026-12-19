const { GameStateManager } = require('./src/engine/state.js');
const { FishingSimulation, depthToY } = require('./src/engine/fishing.js');
const { getFishById } = require('./src/config/fish.js');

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
ctx.beginPath();
ctx.rect(0, 0, 720, 1280);
ctx.clip();

const art = {};
for (const [id, path] of Object.entries({
  sky:'waters/qingxi', river:'scenes/qingxi-depth', boat:'boats/wood_raft', fish:'fish/silver_minnow'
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
function save() {
  if (storageError) return;
  try { wx.setStorageSync(slot, sm.exportSaveJson()); }
  catch { storageError = true; }
}
sm.subscribe(save);
class QingxiDemo extends FishingSimulation {
  spawnSwimmer(list, randomX) {
    return this.makeSwimmer(getFishById('silver_minnow'), randomX, 'normal');
  }
  ensureBossChance() {}
  populateTreasures() { this.treasures = []; }
  updateTreasures() {}
  updateLeviathan() {}
}
const sim = new QingxiDemo(sm, audio);
sim.onResult = () => { sim.resultAutoDismiss = false; save(); };
sim.onForcedReturn = () => { if (sm.state.durability <= 0) sm.returnToTown(); };
if (sm.state.durability <= 0) sm.returnToTown();

let flight = 0, finger = null, paused = false, time = 0;
const labels = {
  IDLE:['左右滑动移舟，轻点抛竿','抛竿入水','出售鱼获'],
  SINKING:['银丝白鲦常在 1.5 至 7.5 米处出没','轻提悬停','收竿'],
  HOVERING:['左右滑动鱼钩，静候鱼讯','继续下沉','收竿'],
  BITE:['鱼咬钩了！','提竿！','收竿'],
  FIGHT:['按住收线，张力过高时松手','按住收线',''],
  RESULT:['','再试一竿','关闭']
};
function text(str,x,y,size=30,color='#fff5d9') {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = size + 'px "Noto Serif CJK SC", sans-serif';
  ctx.fillText(str,x,y);
}
function box(x,y,w,h,color) {
  ctx.fillStyle = color;
  ctx.fillRect(x,y,w,h);
}
function draw() {
  const p = sim.phase, cam = sim.cameraX, dir = sim.boatDir;
  const bx = sim.boatX - cam, hx = sim.hookX - cam;
  const hy = depthToY(sim.hookDepth,24);
  box(0,0,720,1280,'#0c3035');
  if (art.sky) ctx.drawImage(art.sky,-cam,0,1600,340);
  if (art.river) ctx.drawImage(art.river,0,340,720,664);
  ctx.save();
  ctx.translate(bx,310);
  ctx.scale(dir,1);
  if (art.boat) ctx.drawImage(art.boat,-130,-48,260,87);
  else box(-100,10,200,20,'#be985b');
  ctx.restore();
  const tip = bx + dir*135, ty = p === 'FIGHT' ? 200 + sim.fightTension : 200;
  ctx.strokeStyle = '#342a24';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(bx-dir*10,311);
  ctx.quadraticCurveTo(bx+dir*85,165,tip,ty);
  ctx.stroke();
  for (const fish of sim.swimmers) {
    const hooked = fish === sim.activeSwimmer && (p === 'BITE' || p === 'FIGHT');
    const x = hooked ? hx : fish.x-cam;
    if (x < -70 || x > 790) continue;
    ctx.save();
    ctx.translate(x,hooked ? hy : depthToY(fish.depth,24));
    ctx.scale(-fish.dir,1);
    if (art.fish) ctx.drawImage(art.fish,-43,-21,86,43);
    else box(-20,-4,40,8,'#c5e4db');
    ctx.restore();
  }
  if (p !== 'IDLE' && p !== 'RESULT') {
    const t = 1-flight/0.42, x = tip+(hx-tip)*t, y = ty+(hy-ty)*t-220*t*(1-t);
    ctx.strokeStyle = '#fff4cd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tip,ty);
    ctx.lineTo(x,y);
    ctx.stroke();
    ctx.fillStyle = '#fcb858';
    ctx.beginPath();
    ctx.arc(x,y,7,0,Math.PI*2);
    ctx.fill();
  }
  box(18,26,400,58,'rgba(5,35,38,.85)');
  text('青溪古渡   ·   鱼护 '+sm.state.backpack.length+'/'+sm.getBackpackGear().capacity+'   ·   '+sm.state.gold+' 文',218,55,25);
  if (storageError) text('存档不可用，本局进度不会保存',360,952,28,'#ffc990');
  if (p === 'FIGHT') {
    text('张力',90,842); text('收线',90,902);
    for (const [y,value,color] of [[832,sim.fightTension,sim.fightTension>75?'#f17651':'#f3c376'],[892,sim.fightProgress,'#60cfad']]) {
      box(158,y,490,20,'#0a252a');
      box(158,y,value*4.9,20,color);
    }
  } else if (p === 'SINKING' || p === 'HOVERING') text(sim.hookDepth.toFixed(1)+' 米',360,874);
  const [hint,action,other] = labels[p];
  const result = sim.lastResult;
  const outcome = result?.type === 'CAUGHT' ? '钓获银丝白鲦 · '+(result.storedInBackpack?'已入鱼护':'鱼护已满，已出售')
    : result?.type === 'SNAPPED' ? '鱼线绷断了' : '鱼儿逃走了';
  text(p === 'RESULT' ? outcome : hint,360,1052,30,'#eed49a');
  if (other) {
    box(34,1110,238,112,'#18444a');
    text(other,153,1166);
  }
  box(304,1110,382,112,p === 'BITE'?'#a54b30':'#187464');
  text(flight ? '抛竿中' : action,495,1166,36);
}

const point = t => ({x:(t.clientX-left)/scale,y:(t.clientY-offset)/scale});
wx.onTouchStart(e => {
  if (finger || paused || flight || !e.changedTouches.length) return;
  const t = e.changedTouches[0], {x,y} = point(t);
  if (x<0 || x>720 || y<0 || y>1280) return;
  finger = {id:t.identifier, start:x, last:x, drag:y<1004};
  const phase = sim.phase;
  if (y<1110 || y>1222) return;
  if (x>=304 && x<=686) {
    if (phase === 'HOVERING') sim.resumeSink();
    else {
      sim.pressAction();
      if (phase === 'IDLE' || phase === 'RESULT') flight = 0.42;
    }
  } else if (x>=34 && x<=272) {
    if (phase === 'RESULT') sim.dismissResult();
    else if (phase === 'IDLE') sm.sellAllBackpack();
    else sim.cancelCast();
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
    if (flight) flight = Math.max(0,flight-dt);
    else sim.update(dt);
    draw();
  }
  requestAnimationFrame(frame);
}
frame();
module.exports = { sim, sm };
