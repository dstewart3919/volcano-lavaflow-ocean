/* The page round the engine: one "effect" (the Predator Engine), its settings panel, pointer, main loop and frame stepping.
   Taken from fx-lab's page (REGISTRY + STATE, UI, MAIN LOOP) without the effect list, categories, embed and credits. Loaded last: main.js has made and wired every system. */
const EFFECTS=[GameEngine];
const APP=window.PE_APP||{id:'engine',title:'Predator Engine'};
const KEY='predator.'+APP.id+'.v1';
function normDef(d){
  if(Array.isArray(d)) return {type:'range',v:d[0],min:d[1],max:d[2],step:d[3],label:d[4],title:d[5]};
  if(typeof d==='string') return {type:'color',v:d};
  if(typeof d==='boolean') return {type:'bool',v:d};
  if(typeof d.v==='boolean') return {type:'bool',...d};
  if(d.options) return {type:'select',...d};
  return {type:'range',...d};
}
function prep(schema){ const defs={},folders=[]; for(const f in schema){ const keys=[]; let note=''; for(const k in schema[f]){ if(k==='_note'){ note=schema[f][k]; continue; } defs[k]=normDef(schema[f][k]); keys.push(k);} folders.push([f,keys,note]); } return {defs,folders}; }
const POST=prep(POST_SCHEMA);
EFFECTS.forEach(fx=>Object.assign(fx,prep(fx.schema)));
const defaultsOf=defs=>Object.fromEntries(Object.entries(defs).map(([k,d])=>[k,d.v]));
const freshState=fx=>({fx:defaultsOf(fx.defs),post:{...defaultsOf(POST.defs),...(fx.postDefaults||{})}});
function merge(dst,src,defs){ if(src) for(const k in src) if(k in defs) dst[k]=src[k]; }
/* an app states its own starting values (window.PE_APP.fx / .post); a visitor's changes are kept over them */
const freshApp=fx=>{ const s=freshState(fx); merge(s.fx,APP.fx,fx.defs); merge(s.post,APP.post,POST.defs); return s; };
const state={}; EFFECTS.forEach(fx=>state[fx.id]=freshApp(fx));
try{ const saved=JSON.parse(localStorage.getItem(KEY)||'null'); if(saved) EFFECTS.forEach(fx=>{ if(saved[fx.id]){ merge(state[fx.id].fx,saved[fx.id].fx,fx.defs); merge(state[fx.id].post,saved[fx.id].post,POST.defs);} }); }catch(e){}
let saveT=0; function save(){ if(typeof EMBED!=='undefined'&&EMBED) return; clearTimeout(saveT); saveT=setTimeout(()=>{ try{ localStorage.setItem(KEY,JSON.stringify(state)); }catch(e){} },400); }

let PE_API='gl';   /* the WebGL engine; the WebGPU one stays in fx-lab */
function PE_loadGpu(){}
let cur=GameEngine;
// dev: ?set=key:value,key:value overrides the current effect's params (handy for testing)
try{ const st=new URLSearchParams(location.search).get('set'); if(st) st.split(',').forEach(kv=>{ const [k,v]=kv.split(':'); if(k in cur.defs) state[cur.id].fx[k]=isNaN(+v)?v:+v; }); }catch(e){}
const EMBED=false;
let paused=false;

const panel=$('#panel'), ctrls={};
function el(tag,cls,html){ const e=document.createElement(tag); if(cls)e.className=cls; if(html!=null)e.innerHTML=html; return e; }
function control(ns,k,def,obj){
  const row=el('div','row'), lab=el('label'); lab.textContent=def.label||k; lab.title=def.title||def.label||k; if(def.title) row.title=def.title; row.append(lab);
  const val=el('span','v'); let input;
  if(def.type==='range'){
    input=el('input'); input.type='range'; input.min=def.min; input.max=def.max; input.step=def.step;
    const dec=Math.max(0,Math.min(4,Math.ceil(-Math.log10(def.step)-1e-9)));
    const show=()=>{ val.textContent=(+obj[k]).toFixed(dec); };
    input.value=obj[k]; show();
    input.oninput=()=>{ obj[k]=+input.value; show(); changed(k,def); };
    ctrls[ns+k]=()=>{ input.value=obj[k]; show(); };
  } else if(def.type==='color'){
    input=el('input'); input.type='color'; input.value=obj[k];
    input.oninput=()=>{ obj[k]=input.value; changed(k,def); };
    ctrls[ns+k]=()=>{ input.value=obj[k]; };
  } else if(def.type==='select'){
    input=el('select'); def.options.forEach(o=>input.append(new Option(o,o))); input.value=obj[k];
    input.onchange=()=>{ obj[k]=input.value; changed(k,def); };
    ctrls[ns+k]=()=>{ input.value=obj[k]; };
  } else {
    input=el('input'); input.type='checkbox'; input.checked=!!obj[k];
    input.onchange=()=>{ obj[k]=input.checked; changed(k,def); };
    ctrls[ns+k]=()=>{ input.checked=!!obj[k]; };
  }
  row.append(input,val); return row;
}
let rebuildT=0;
function changed(k,def){
  save();
  if(def.rebuild){ clearTimeout(rebuildT); rebuildT=setTimeout(()=>{ k==='renderScale'?resizeTargets():cur.build(state[cur.id].fx); },150); }
}
function refresh(keys,ns='fx.'){ keys.forEach(k=>ctrls[ns+k]&&ctrls[ns+k]()); }
/* effect buttons may have labels computed from the current params */
function relabelFxButtons(){ panel.querySelectorAll('.fxbtns .btn').forEach(b=>{ if(typeof b._lab==='function') b.textContent=b._lab(); }); }
function buildPanel(){
  const fx=cur,S=state[fx.id]; panel.innerHTML=''; for(const k in ctrls) delete ctrls[k];
  panel.append(el('div','tag',fx.tag), el('h2',null,fx.name), el('p','blurb',fx.blurb));
  const pr=el('select'); pr.append(new Option('Presets…',''));
  Object.keys(fx.presets).forEach(n=>pr.append(new Option(n,n)));
  pr.onchange=()=>{ if(pr.value){ applyPreset(fx.presets[pr.value]); } };
  panel.append(pr);
  if(fx.buttons&&fx.buttons.length){ const fb=el('div','btns fxbtns'); fx.buttons.forEach(([t,f,c])=>{ const b=el('button','btn'+(c?' '+c:''),typeof t==='function'?t():t); b._lab=t; b.onclick=f; fb.append(b); }); panel.append(fb); }
  const btns=el('div','btns util');
  const mk=(t,f)=>{ const b=el('button','btn',t); b.onclick=f; btns.append(b); return b; };
  mk('Reset',()=>applyPreset({}));
  mk('Randomize',randomize);
  mk('Preset JSON',openModal);
  const pb=mk(paused?'Play':'Pause',()=>{ paused=!paused; pb.textContent=paused?'Play':'Pause'; pb.classList.toggle('on',paused); });
  mk('Restart',()=>cur.build(state[cur.id].fx));
  panel.append(btns);
  fx.folders.forEach(([f,keys,note],i)=>{ const d=el('details'); d.open=i<2; d.append(el('summary',null,f)); keys.forEach(k=>d.append(control('fx.',k,fx.defs[k],S.fx))); if(note) d.append(el('p','note',note)); panel.append(d); });
  POST.folders.forEach(([f,keys])=>{ const d=el('details'); d.append(el('summary',null,f)); keys.forEach(k=>d.append(control('post.',k,POST.defs[k],S.post))); panel.append(d); });
  panel.append(el('div','foot','Predator Engine '+(APP.engine||'')+', from fx-lab. Settings are kept in this browser.'));
}
function applyPreset(pr){
  const {post,...fxv}=pr, S=state[cur.id], s=freshApp(cur);
  for(const k in cur.defs) if(cur.defs[k].keep&&!(k in fxv)) s.fx[k]=S.fx[k];   /* sticky params (e.g. a model choice) survive presets and Reset */
  merge(s.fx,fxv,cur.defs); merge(s.post,post,POST.defs); s.post.renderScale=S.post.renderScale;
  state[cur.id]=s; cur.build(s.fx); buildPanel(); save();
}
function randomize(){
  const S=state[cur.id];
  for(const k in cur.defs){ const d=cur.defs[k]; if(d.type!=='range'||d.rebuild||d.norand) continue;
    if(/^(cam|orbit|light|emit)/.test(k)) continue;
    const span=d.max-d.min, v=clamp(d.v+(Math.random()*2-1)*span*.3,d.min,d.max);
    S.fx[k]=Math.round(v/d.step)*d.step; }
  refresh(Object.keys(cur.defs)); save();
}
/* JSON modal */
const modal=$('#modal'), ta=$('#json'), msg=$('#mMsg');
function openModal(){ const S=state[cur.id]; ta.value=JSON.stringify({effect:cur.id,source:cur.tag,fx:S.fx,post:S.post},null,2); msg.textContent=''; modal.hidden=false; }
$('#mClose').onclick=()=>modal.hidden=true;
modal.onclick=e=>{ if(e.target===modal) modal.hidden=true; };
$('#mCopy').onclick=async()=>{ try{ await navigator.clipboard.writeText(ta.value); msg.textContent='Copied.'; }catch(e){ ta.select(); msg.textContent='Select-all is on — copy with your keyboard or long-press.'; } };
$('#mApply').onclick=()=>{
  try{ const j=JSON.parse(ta.value);     const S=state[cur.id]; merge(S.fx,j.fx,cur.defs); merge(S.post,j.post,POST.defs);
    cur.build(S.fx); buildPanel(); save(); modal.hidden=true;
  }catch(e){ msg.textContent='Invalid JSON: '+e.message; }
};

/* panel toggle */
const tog=$('#toggle');
function setPanel(open){ panel.classList.toggle('closed',!open); document.body.classList.toggle('open',open); tog.textContent=open?'Hide':'Tweak'; if(scene) resizeTargets(); }
tog.onclick=()=>setPanel(panel.classList.contains('closed'));
setPanel(!!APP.panelOpen);

/* pointer */
let ptr=null;
const uvOf=e=>{ const r=canvas.getBoundingClientRect(); return {x:(e.clientX-r.left)/r.width,y:1-(e.clientY-r.top)/r.height}; };
/* zoom: mouse wheel or two-finger pinch. Uses an effect's zoom(f,P) hook if it has one, otherwise scales its
   camDist / zoom / dist slider within the slider's range. f>1 = farther out. */
function zoomBy(f){ const P=state[cur.id].fx; let keys=null;
  if(typeof cur.zoom==='function') keys=cur.zoom(f,P);
  else { const k=['camDist','zoom','dist'].find(k=>cur.defs[k]&&cur.defs[k].type==='range'); if(k){ const d=cur.defs[k]; P[k]=Math.min(d.max,Math.max(d.min,P[k]*f)); keys=[k]; } }
  if(keys){ refresh(keys); save(); } }
canvas.addEventListener('wheel',e=>{ e.preventDefault(); zoomBy(Math.exp(Math.max(-200,Math.min(200,e.deltaY))*.0015)); },{passive:false});
const touches=new Map(); let pinchD=0;
const pinchDist=()=>{ const [a,b]=[...touches.values()]; return Math.hypot(a.x-b.x,a.y-b.y); };
canvas.addEventListener('pointerdown',e=>{
  canvas.setPointerCapture(e.pointerId); touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(touches.size===2){ pinchD=pinchDist(); ptr=null; return; } if(touches.size>2) return;
  ptr=uvOf(e);
  const keys=cur.pointer&&cur.pointer({...ptr,dx:0,dy:0,first:true},state[cur.id].fx); if(keys){ refresh(keys); save(); }
});
canvas.addEventListener('pointermove',e=>{
  if(touches.has(e.pointerId)) touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(touches.size===2&&pinchD>0){ const d=pinchDist(); if(d>0){ zoomBy(pinchD/d); pinchD=d; } return; }
  if(!ptr) return; const n=uvOf(e), ev={...n,dx:n.x-ptr.x,dy:n.y-ptr.y}; ptr=n;
  const keys=cur.pointer&&cur.pointer(ev,state[cur.id].fx); if(keys){ refresh(keys); save(); }
});
['pointerup','pointercancel'].forEach(t=>canvas.addEventListener(t,e=>{ const was=touches.size; touches.delete(e.pointerId); if(touches.size<2) pinchD=0;
  if(ptr&&was===1&&t==='pointerup'&&cur.pointerUp) cur.pointerUp({...ptr},state[cur.id].fx); ptr=null; }));
let rsT=0; window.addEventListener('resize',()=>{ clearTimeout(rsT); rsT=setTimeout(resizeTargets,120); });

/* =====================================================================
   MAIN LOOP
   ===================================================================== */
try{ initPost(); }catch(e){ showErr(e.message); throw e; }
cur.init(); cur._ready=true; resizeTargets(); buildPanel();
if(APP.ready) APP.ready();
let last=performance.now(), simT=0, fAcc=0, fN=0, hold=false;
let warm=+(new URLSearchParams(location.search).get('warm')||0); // dev: pre-simulate N steps (headless testing)
const hud=$('#hud');
{ const cb=$('#dbg'); if(cb){ cb.checked=typeof PE_DEBUG!=='undefined'&&PE_DEBUG; cb.onchange=()=>{ if(typeof GameEngine!=='undefined'&&GameEngine.setDebug) GameEngine.setDebug(cb.checked); else window.PE_DEBUG=cb.checked; }; } }   /* the debug switch, top left */
/* one frame: step the effect by dt (when asked), draw it, run the post chain */
function drawFrame(dt,step){
  const S=state[cur.id];
  if(step){ simT+=dt; cur.update&&cur.update(dt,simT,S.fx); }
  const q=S.fx.quality;
  if(q&&q<1){ const w=Math.max(8,Math.round(rw*q)),h=Math.max(8,Math.round(rh*q));
    if(!lowF||lowF.w!==w||lowF.h!==h){ lowF&&lowF.dispose(); lowF=fbo(w,h); }
    cur.render(lowF,S.fx,simT); pass(PP.blit,{uSrc:lowF},scene);
  } else cur.render(scene,S.fx,simT);
  if(cur.ownPost) cur.ownPost(scene,S.post,simT,cur.light&&cur.light(S.fx));   /* an effect with its own post chain (the game engine) finishes its own frame */
  else runPost(S.post,simT,cur.light&&cur.light(S.fx));
}
function frame(now){
  const dt=Math.max(0,Math.min(.05,(now-last)/1000)); last=now; // a rAF stamp can precede the setup clock: never step backwards
  if(hold){ requestAnimationFrame(frame); return; }   /* frames are being stepped by hand (FXHost.step): the loop only keeps its clock */
  fAcc+=dt; fN++; if(fAcc>.5){ hud.textContent=`${Math.round(fN/fAcc)} fps · ${rw}×${rh}`+(cur.hud&&(typeof PE_DEBUG==='undefined'||PE_DEBUG)?'\n'+cur.hud():'');   /* the effect's read-out only with Debug on */ fAcc=0; fN=0; }
  try{
    for(;warm>0;warm--){ simT+=1/60; cur.update&&cur.update(1/60,simT,state[cur.id].fx); }
    drawFrame(dt,!paused);
  }catch(e){ showErr(e.message,e); return; }
  requestAnimationFrame(frame);
}
/* Stepping frames by hand, for repeatable pictures (the engine's bookmarks and render farm use it): hold(true) stops the loop drawing, step(dt) draws one frame
   with exactly that time step, clock(t) reads or sets the effect clock, grab() returns the finished frame's pixels (call it straight after step, in the same task). */
const FXHost={ hold(on){ hold=!!on; last=performance.now(); return hold; }, held(){ return hold; }, step(dt){ drawFrame(dt,true); }, clock(t){ if(t!=null) simT=+t; return simT; }, size(){ return [rw,rh]; },
  grab(){ const px=new Uint8Array(rw*rh*4); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(0,0,rw,rh,gl.RGBA,gl.UNSIGNED_BYTE,px); return px; } };
window.FXHost=FXHost;
requestAnimationFrame(frame);