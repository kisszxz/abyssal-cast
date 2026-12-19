// Offline score and foley. All synthesis happens in Node, not on the phone.
const sr=22050, tau=2*Math.PI;
const hz=n=>440*2**((n-69)/12);
function pcm(samples,peak){
  const b=Buffer.alloc(44+samples.length*2);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*2,28);b.writeUInt16LE(2,32);
  b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
  let max=.00001;
  for(const s of samples) max=Math.max(max,Math.abs(s));
  samples.forEach((s,i)=>b.writeInt16LE(Math.round(s*peak*32767/max),44+i*2));
  return b;
}
function mix(seconds) {
  const a=new Float32Array(Math.round(seconds*sr));
  let seed=317;
  const rand=()=>((seed=seed*16807%2147483647)/1073741824-1);
  function voice(at,len,sample) {
    let i=Math.round(at*sr);
    const n=Math.floor(sr*len);
    for(let j=0;j<n;j++,i++){
      const fade=Math.min(1,j/34,(n-1-j)/Math.min(1100,n*.18));
      a[i%a.length]+=sample(j/sr,j/n)*fade;
    }
  }
  function string(at,note,v,len=3){
    const f=hz(note)*tau;
    voice(at,len,t=>{
      const p=f*t+.032*Math.sin(t*29);
      return v*(1-Math.exp(-t*300))*Math.exp(-t*4/len)*
        (Math.sin(p)+.27*Math.sin(p*2.002)+.2*Math.exp(-3*t)*Math.sin(p*3.006)+.09*rand()*Math.exp(-80*t));
    });
  }
  function flute(at,note,v,len){
    const f=hz(note)*tau;
    voice(at,len,(t,u)=>{
      const p=f*t+.09*Math.sin(t*30)+.33*Math.exp(-25*t);
      return v*Math.sin(Math.PI*u)**.8*(Math.sin(p)+.105*Math.sin(2*p)+.026*rand());
    });
  }
  function water(at,len,gain) {
    let bass=0,soft=0;
    voice(at,len,(t,u)=>{
      const r=rand();
      bass+=.048*(r-bass); soft+=.32*(r-soft);
      return gain*(soft-bass)*Math.sin(Math.PI*u)**1.4;
    });
  }
  function drop(at,f,v,len=.1){
    voice(at,len,(t,u)=>v*Math.sin(tau*f*t*(1+.55*u))*Math.exp(-6*u));
  }
  return {a,rand,voice,string,flute,water,drop};
}
export function score(marsh){
  const {a,string,flute,water,rand,drop}=mix(40);
  // Twelve 4/4 measures at 72 bpm. Notes crossing the end wrap to the first bar.
  const b=40/48;
  const bass=marsh?[47,43,50,45,47,43,40,45,43,50,45,47]:[50,45,47,43,50,47,43,45,47,43,45,50];
  const melody=marsh?[
    [0,71],[1.5,69],[2,66],[4,64],[6.5,62],[8,66],[9,69],[10.5,71],[13,69],[14,64],
    [16,59],[17,62],[18.5,66],[20,64],[21.5,62],[25,59],[26,64],[27.5,66],[29,69],
    [32,67],[33,71],[34,74],[36.5,71],[38,69],[40,66],[41.5,64],[42,62],[44,59],[46.5,66]
  ]:[
    [0,62],[1,66],[1.5,69],[3,71],[4,69],[6,64],[7,66],[8.5,71],[10,74],[11,71],[12,69],[14,66],
    [16,74],[17,76],[18.5,78],[20,76],[21,74],[23,71],[24,69],[25.5,66],[26,64],[28,69],[31,64],
    [32,66],[33,69],[34.5,71],[36,74],[38,71],[40,69],[41,66],[42,64],[43.5,66],[44,62]
  ];
  bass.forEach((n,i)=>{
    const t=i*4*b;
    string(t,n,.37,4.8); string(t+.54*b,n+7,.16);
    flute(t,n,.12,4.4);
    if(i%3!==2) string(t+2.5*b,n+12,.15,2.8);
    water(t,5.8,.031);
    if(i%3===1)drop(t+2,610+i*55,.026,.19);
  });
  melody.forEach(([beat,n],i)=>{
    const t=beat*b+.017*rand();
    string(Math.max(0,t),n,.36+.06*rand(),3.4);
    if(i%4===2) string(t+.016,n+12,.076,1.75);
  });
  const wind=marsh?[[3,66,3],[8,69,2],[10,71,3],[18,66,4],[27,64,2],[29,69,3],[34,74,3],[38,69,2],[43,59,4]]:
    [[4,69,2],[6,66,2],[9,71,3],[16,74,2],[18,78,2],[20,76,3],[26,64,4],[35,71,3],[39,69,2],[42,64,2],[44,62,3]];
  wind.forEach(([beat,n,d])=>flute(beat*b,n,.22,d*b));
  const dry=a.slice();
  for(const [sec,v] of [[.067,.12],[.155,.08],[.31,.12],[.625,.13],[.79,.062],[1.25,.05]]) {
    const d=Math.round(sr*sec);
    for(let i=0;i<a.length;i++) a[(i+d)%a.length]+=v*dry[i];
  }
  return pcm(a,.71);
}
export function effects(write){
  const durations={cast:.4,splash:.58,bite:.46,catch:1.35,reel:.055,hook:.23,jig:.21,surge:.65,warning:.33,snap:.36,treasure:.68,omen:1.4};
  for(const [id,len] of Object.entries(durations)){
    const {a,water,drop,voice,string,rand}=mix(len);
    switch(id) {
      case 'cast':water(0,.38,.8); voice(0,.32,(t,u)=>.15*Math.sin(tau*t*(410-213*u))*Math.sin(Math.PI*u));break;
      case 'splash':case 'surge':case 'jig':
        water(0,len,.8);
        for(let i=0;i<13;i++)drop(len*(i/21),190+360*(1+rand()),.18,len*.35);
        break;
      case 'bite':drop(0,675,.6);string(.035,88,.65,.4);string(.164,93,.6,.29);break;
      case 'catch': [62,69,74,78].forEach((n,i)=>string(i*.12,n,.65,1.3-i*.12));break;
      case 'treasure':string(0,86,.47,.62);string(.1,93,.34,.54);break;
      case 'reel':voice(0,.05,t=>Math.exp(-130*t)*(.52*rand()+Math.sin(8650*t)));break;
      case 'hook':case 'snap':voice(0,len,(t,u)=>Math.exp(-6*u)*(.33*rand()+Math.sin(tau*t*(id==='snap'?1200-550*u:420+340*u))));break;
      case 'warning':string(0,52,.5,.25);string(.15,52,.4,.18);break;
      case 'omen':water(0,len,.3);fluteLow();break;
    }
    function fluteLow(){voice(0,len,(t,u)=>Math.sin(Math.PI*u)*Math.sin(tau*t*(115-29*u)));}
    write(id+'.wav',pcm(a,id==='reel' ? .14 : id==='bite' ? .76 : .54));
  }
}
