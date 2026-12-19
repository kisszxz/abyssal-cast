import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const out='wechat/dist/';
function config(file) {
  return fs.existsSync(out+file) ? JSON.parse(fs.readFileSync(out+file,'utf8')) : {};
}
const project=config('project.config.json');
// Only regenerate owned outputs. Keep local DevTools settings and private config.
for(const dir of ['src','assets','shops','garden']) fs.rmSync(out+dir,{recursive:true,force:true});
function write(name,data){
  fs.mkdirSync(path.dirname(out+name),{recursive:true});
  fs.writeFileSync(out+name,data);
}
// Only support the named, relative imports used by these two engine modules.
const visited=new Set();
function compile(file){
  if(visited.has(file)) return;
  visited.add(file);
  const names=[];
  const code=fs.readFileSync(file,'utf8')
    .replace(/^import\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"];?/gm,(_,fields,id)=>{
      compile(path.join(path.dirname(file),id));
      return 'const {'+fields.replace(/\s+as\s+/g,': ')+'} = require('+JSON.stringify(id)+');';
    })
    .replace(/^export (class|const|function) (\w+)/gm,(_,type,name)=>{
      names.push(name);
      return type+' '+name;
    });
  if(/^\s*(import|export)\b/m.test(code)) throw Error('Unsupported module syntax in '+file);
  write(file,code+'\nmodule.exports = {'+names.join(',')+'};\n');
}
compile('src/engine/state.js');
compile('src/engine/fishing.js');
const assets = [
  'boats/wood_raft','boats/wupeng','scenes/qingxi-depth','waters/qingxi',
  'scenes/jade-dawn','scenes/qingxi-town','pond/qingxi-pond',
  ...['ink','gold','moon','dragon'].map(v=>'variants/koi-'+v),
  ...['silver_minnow','qingxi_carp','mandarin_fish','crimson_koi','ink_catfish',
    'golden_dragon_carp','glass_koi'].map(id=>'fish/'+id)
];
for(const key of assets){
  const file='assets/'+key+'.webp';
  write(file,fs.readFileSync(file));
}
write('game.js',fs.readFileSync('wechat/game.js'));
write('paint.js',fs.readFileSync('wechat/paint.js'));
const packs = {
  shops:['tea','tackle','boat'].map(id=>'scenes/shops/'+id),
  garden:['pond-lv1','pond-lv2','pond-lamp','pond-lotus','river-grass'].map(id=>'pond/'+id)
};
const subpackages=Object.entries(packs).map(([name,keys])=>{
  write(name+'/game.js','// Artwork only.\n');
  for(const key of keys) write(name+'/'+path.basename(key)+'.webp',fs.readFileSync('assets/'+key+'.webp'));
  return {name,root:name+'/'};
});
write('game.json',JSON.stringify({deviceOrientation:'portrait',subpackages}));
write('project.config.json',JSON.stringify({
  projectname:'jade-abyss', ...project, compileType:'game',
  appid:process.env.WX_APPID || project.appid || 'touristappid',
  setting:{...project.setting,es6:true}
},null,2));
// Tiny mono PCM cues, without an audio encoder dependency.
const cues = {
  cast:[.32,360,860,.43], bite:[.31,880,1175,0], catch:[.62,523,784,0],
  reel:[.046,1450,560,.62], hook:[.15,340,630,.25], jig:[.1,680,930,.28],
  surge:[.36,176,90,.65], warning:[.18,320,307,0], snap:[.14,1200,212,.54],
  treasure:[.39,784,1047,0]
};
for(const [name,[seconds,low,high,noise]] of Object.entries(cues)){
  const n=Math.round(24000*seconds), data=Buffer.alloc(44+n*2);
  data.write('RIFF'); data.writeUInt32LE(data.length-8,4); data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16); data.writeUInt16LE(1,20); data.writeUInt16LE(1,22);
  data.writeUInt32LE(24000,24); data.writeUInt32LE(48000,28);
  data.writeUInt16LE(2,32); data.writeUInt16LE(16,34);
  data.write('data',36); data.writeUInt32LE(n*2,40);
  let seed=17,phase=0;
  for(let i=0;i<n;i++) {
    const u=i/n;
    seed=(seed*16807)%2147483647;
    const t=noise?u:(u<.38?0:1);
    phase+=Math.PI*(low+(high-low)*t)/12000;
    const tone=.75*Math.sin(phase)+.25*Math.sin(phase*2.004);
    const amp=(name==='reel'?2200:7400)*Math.min(1,i/80)*(1-u)**1.5;
    data.writeInt16LE(Math.round(amp*(tone*(1-noise)+noise*(seed/1073741824-1))),44+2*i);
  }
  write(name+'.wav',data);
}
