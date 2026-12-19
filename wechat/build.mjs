import {createRequire} from 'node:module';
import {compileImage,silhouette,weedStrip} from './images.mjs';
import {score,effects} from "./score.mjs";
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
for(const dir of ['src','assets','shops','garden','atlas','luhua','marshFish','qingMusic','reedMusic']) fs.rmSync(out+dir,{recursive:true,force:true});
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
compile('src/render/luhuaWeed.js');
const {drawWeedBand,computeWeedBands}=createRequire(import.meta.url)('./dist/src/render/luhuaWeed.js');
write('angler.js',fs.readFileSync('wechat/angler.js'));
const assets = [
  'boats/wood_raft','boats/wupeng','scenes/qingxi-depth','waters/qingxi',
  'scenes/jade-dawn','scenes/qingxi-town','pond/qingxi-pond',
  ...['ink','gold','moon','dragon'].map(v=>'variants/koi-'+v),
  ...['silver_minnow','qingxi_carp','mandarin_fish','crimson_koi','ink_catfish',
    'golden_dragon_carp','glass_koi'].map(id=>'fish/'+id)
];
const paths={};
async function picture(key,stem){
  const {ext,bytes}=await compileImage(key);
  paths[stem]=stem+'.'+ext;
  write(paths[stem],bytes);
  if(key.startsWith('fish/')){
    paths[stem+'-ink']=stem+'-ink.png';
    write(paths[stem+'-ink'],await silhouette(bytes));
  }
}
for(const key of assets) await picture(key,'assets/'+key);
write('game.js',fs.readFileSync('wechat/game.js'));
write('pond.js',fs.readFileSync('wechat/pond.js'));
write('codex.js',fs.readFileSync('wechat/codex.js'));
write('paint.js',fs.readFileSync('wechat/paint.js'));
write('marsh.js',fs.readFileSync('wechat/marsh.js'));
const packs = {
  atlas:['scenes/atlas'],
  luhua:['surface','depth','roots','driftwood','egret','lotus','reeds-left','reeds-right'].map(id=>'scenes/luhua/'+id),
  marshFish:['reed_loach','yellow_catfish','firefly_bream','amber_snakehead','moon_eel',
    'ancient_shadow_catfish','firefly_silk_loach'].map(id=>'fish/'+id),
  shops:['tea','tackle','boat'].map(id=>'scenes/shops/'+id),
  garden:['pond-lv3','pond-lv4','pond-lv1','pond-lv2','pond-lamp','pond-lotus','river-grass'].map(id=>'pond/'+id)
};
const manifest=Object.fromEntries(Object.entries(packs).map(([name,keys])=>[name,keys.map(key=>path.basename(key))]));
manifest.marshFish.push(...manifest.marshFish.map(id=>id+'-ink'));
for(const {seed} of computeWeedBands(1600,[520,1090],88)){
  const id='weed-'+seed;
  paths['luhua/'+id]='luhua/'+id+'.png';
  write(paths['luhua/'+id],weedStrip(drawWeedBand,seed));
  manifest.luhua.push(id);
}
write('artPacks.js','module.exports = '+JSON.stringify(manifest)+';\n');
const subpackages=[];
for(const [name,keys] of Object.entries(packs)){
  write(name+'/game.js','// Artwork only.\n');
  for(const key of keys) await picture(key,name+'/'+path.basename(key));
  subpackages.push({name,root:name+'/'});
}
write('imagePaths.js','module.exports = '+JSON.stringify(paths,null,2)+';\n');
write('images.js',fs.readFileSync('wechat/images.js'));
for(const name of ['qingMusic','reedMusic']) {
  write(name+'/game.js','// Local soundtrack.\n');
  write(name+'/theme.wav',score(name==='reedMusic'));
  subpackages.push({name,root:name+'/'});
}
write('sound.js',fs.readFileSync('wechat/sound.js'));
write('game.json',JSON.stringify({deviceOrientation:'portrait',subpackages}));
write('project.config.json',JSON.stringify({
  projectname:'jade-abyss', ...project, compileType:'game',
  appid:process.env.WX_APPID || project.appid || 'touristappid',
  setting:{...project.setting,es6:true,ignoreDevUnusedFiles:false,ignoreUploadUnusedFiles:false}
},null,2));
effects(write);
