// Keep image handles alive during native decoding and limit concurrent work on phones.
const paths=require('./imagePaths.js');
module.exports=function createLoader(host,art) {
  const queue=[], pending=new Map(), failed=new Map();
  let active=0;
  function pump(){
    while(active<4 && queue.length){
      const job=queue.shift();
      active++;
      decode(job,0);
    }
  }
  function decode(job,attempt){
    const path=paths[job.stem];
    let image,timer,settled=false;
    function finish(error){
      if(settled) return;
      settled=true;
      clearTimeout(timer);
      if(image) image.onload=image.onerror=null;
      if(error && path && !attempt) {
        decode(job,1);
        return;
      }
      pending.delete(job.id);
      active--;
      if(error){
        failed.set(job.id,job.stem);
        console.warn('[沧澜 0.5.2] 图片加载失败',path||job.stem,error);
      } else {
        failed.delete(job.id);
        art[job.id]=image;
      }
      for(const callback of job.callbacks) callback();
      pump();
    }
    if (!path) return finish('资源清单缺少路径');
    try {
      image=host.createImage();
      job.handle=image;
      image.onload=()=>finish(image.width>0 && image.height>0 ? null:'图片尺寸无效');
      image.onerror=e=>finish(e?.errMsg||e?.message||'解码失败');
      timer=setTimeout(()=>finish('加载超时'),8000);
      timer?.unref?.();
      image.src=attempt?'./'+path:path;
    } catch(err){finish(err);}
  }
  function load(id,stem,done=()=>{}){
    if(art[id]) return done();
    if(pending.has(id)){pending.get(id).callbacks.push(done);return;}
    const job={id,stem,callbacks:[done]};
    pending.set(id,job);
    queue.push(job);
    pump();
  }
  function retry(){
    const tasks=Array.from(failed);
    failed.clear();
    for(const [id,stem] of tasks) load(id,stem);
  }
  return {load,retry,failed};
};
