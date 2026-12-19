// Keep one loop and at most five short effects alive. Ignore late package completions.
module.exports=function createAudio(host) {
  let theme='', active=false, loop, playing=false, duck=false;
  const loaded=new Set(), pending=new Set(), voices=new Map();
  const key='jade-abyss:sound:v1';
  let music=.42, effects=.82;
  try {
    const old=host.getStorageSync(key);
    if(old && [old.music,old.effects].every(v=>Number.isFinite(v)&&v>=0&&v<=1)){
      music=old.music;effects=old.effects;
    }
  } catch {}
  const attempt=run=>{try {run();} catch(err){console.warn('Audio unavailable',err);}};
  function play(file) {
    if(!active || !effects) return;
    attempt(()=>{
      let voice=voices.get(file);
      if(!voice){
        if(voices.size>=5){
          const [name,old]=voices.entries().next().value;
          voices.delete(name);old.destroy?.();
        }
        voice=host.createInnerAudioContext();
        voice.src=file+'.wav'; voices.set(file,voice);
      }
      voice.volume=effects;
      voice.stop();voice.play();
    });
  }
  function sync(){
    if(!active || !music){
      if(playing) loop.pause();
      playing=false;
      return;
    }
    const name=theme;
    if(!loaded.has(name)){
      if(pending.has(name)||!host.loadSubpackage) return;
      pending.add(name);
      try{
        host.loadSubpackage({name,success(){
          loaded.add(name); pending.delete(name);
          if(name===theme) attempt(sync);
        },fail(err){pending.delete(name);console.warn('Music unavailable',name,err);}});
      }catch(err){pending.delete(name);throw err;}
      return;
    }
    if(!loop){
      loop=host.createInnerAudioContext();
      const track=loop;
      loop.onError?.(err=>{
        if(track===loop){playing=false;loop=null;track.destroy?.();}
        console.warn('Music playback',err);
      });
      loop.loop=true;
      loop.src=name+'/theme.wav';
    }
    loop.volume=music*(duck ? .38 : 1);
    if(!playing){loop.play();playing=true;}
  }
  const api={
    unlock(){},
    scene(id,enabled){
      const next=id==='luhua'?'reedMusic':'qingMusic';
      if(next!==theme){
        const old=loop;
        loop=null;playing=false;theme=next;
        if(old) attempt(()=>{old.stop();old.destroy?.();});
      }
      active=enabled;
      if(!active) for(const voice of voices.values())attempt(()=>voice.stop());
      attempt(sync);
    },
    duck(value){if(duck!==value){duck=value;attempt(sync);}},
    levels:()=>({music,effects}),
    set(which,v){
      if(which==='music')music=v;
      else effects=v;
      attempt(()=>host.setStorageSync(key,{music,effects}));
      attempt(sync);
      if(which==='effects') {
        for(const voice of voices.values())attempt(()=>voice.stop());
        play('bite');
      }
    }
  };
  for(const [k,file] of Object.entries({
    Cast:'cast',Splash:'splash',Bite:'bite',CatchFanfare:'catch',Jig:'jig',HookSet:'hook',
    PerfectHook:'hook',ReelTick:'reel',Snap:'snap',Warning:'warning',Surge:'surge',
    LeviathanPass:'omen',Escape:'surge',Treasure:'treasure',ExhaustedCue:'jig'
  })) api['play'+k]=()=>play(file);
  return api;
};
