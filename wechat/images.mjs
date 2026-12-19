// Only the build machine decodes WebP. Ship opaque scenes as JPEG and sprites as PNG.
import {createRequire} from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url);
let graphics;
try { graphics=require('@napi-rs/canvas'); }
catch (error) { throw new Error('Run npm install --prefix wechat --include=dev before building.',{cause:error}); }
const opaque=new Set(['waters/qingxi','scenes/qingxi-depth','scenes/jade-dawn','scenes/qingxi-town',
  'pond/qingxi-pond','scenes/atlas','scenes/luhua/depth','scenes/luhua/surface']);
export async function compileImage(key) {
  const input=fs.readFileSync('assets/'+key+'.webp');
  const image=await graphics.loadImage(input);
  const jpg=opaque.has(key)||key.startsWith('scenes/shops/')||key.startsWith('pond/pond-lv');
  const limit=jpg?(key.startsWith('scenes/shops/')?840:1280):
    key.startsWith('boats/')?540:key.startsWith('scenes/')?340:320;
  const scale=Math.min(1,limit/Math.max(image.width,image.height));
  const w=Math.round(image.width*scale), h=Math.round(image.height*scale);
  if (!w || !h) throw Error('Invalid source dimensions: '+key);
  const canvas=graphics.createCanvas(w,h);
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,0,0,w,h);
  return {ext:jpg?'jpg':'png',bytes:jpg?canvas.toBuffer('image/jpeg',84):canvas.toBuffer('image/png')};
}
