// Browser execution bindings. No assets are embedded; the game provides
// authorized decoded meshes/media, and owns renderer/input/camera policy.
export function createResourceRegistry(){
 const map=new Map(),busy=new Set();
 function register(meta,dispose){
  if(!meta||typeof meta.id!=='string'||!Number.isSafeInteger(meta.generation)||typeof dispose!=='function'||map.has(meta.id)||busy.has(meta.id))throw Error('resource registration');
  map.set(meta.id,{meta:structuredClone(meta),dispose});
 }
 function reference(id,delta){
  const r=map.get(id);if(!r||busy.has(id)||!Number.isSafeInteger(delta)||r.meta.refCount+delta<0)return false;r.meta.refCount+=delta;return true;
 }
 async function releaseIfUnused(id,generation){
  const r=map.get(id);if(!r||busy.has(id)||r.meta.generation!==generation||r.meta.refCount!==0||r.meta.pinned||r.meta.kind==='essential')return false;
  busy.add(id);try{await r.dispose();map.delete(id);return true;}finally{busy.delete(id);}
 }
 return {register,reference,releaseIfUnused,readResources:()=>[...map.values()].map(x=>structuredClone(x.meta))};
}
// HTMLMediaElement-backed video adapter. Audio gain is host mixer gain, not
// video volume; existing game music/sound is not fetched or generated here.
export function createMediaBindings({element,mixer,resolveAsset,bindTrack,lockInput,lockCamera,showPoster,clock=()=>performance.now(),wait}){
 if(!element?.addEventListener||typeof mixer?.getGain!=='function'||typeof mixer?.setGain!=='function'||![resolveAsset,bindTrack,lockInput,lockCamera,showPoster].every(x=>typeof x==='function'))throw Error('media setup');
 const delay=wait??((ms,signal)=>new Promise((resolve,reject)=>{if(signal.aborted)return reject(Error('abort'));const id=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);function abort(){clearTimeout(id);reject(Error('abort'));}signal.addEventListener('abort',abort,{once:true});}));
 return {
  now:clock,lockInput,lockCamera,bindSubtitles:bindTrack,poster:showPoster,
  async duckAudio(){const prior=mixer.getGain();if(!Number.isFinite(prior)||prior<0||prior>1)throw Error('gain');try{await mixer.setGain(Math.min(prior,.25));if(mixer.getGain()>Math.min(prior,.25))throw Error('duck readback');}catch(e){await mixer.setGain(prior);throw e;}return async()=>{await mixer.setGain(prior);if(mixer.getGain()!==prior)throw Error('gain restore');};},
  async playback(plan,signal){
   const url=await resolveAsset(plan.assetId,plan.sha256,signal);if(signal.aborted)throw Error('abort');
   if(typeof url!=='string'||!url)throw Error('asset URL');element.src=url;
   return new Promise((resolve,reject)=>{
    let settled=false;
    const finish=e=>{if(settled)return;settled=true;element.removeEventListener('ended',ended);element.removeEventListener('error',error);signal.removeEventListener('abort',abort);e?reject(e):resolve();};
    const ended=()=>finish(null),error=()=>finish(Error('media error')),abort=()=>{element.pause();finish(Error('abort'));};
    element.addEventListener('ended',ended);element.addEventListener('error',error);signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)return abort();try{Promise.resolve(element.play()).catch(finish);}catch(e){finish(e);}
   });
  },
  async linger(plan,signal){await delay(plan.holdMs,signal);const old=element.style.opacity;try{element.style.opacity='0';await delay(plan.fadeMs,signal);}finally{element.style.opacity=old;}},
  async stopPlayback(){element.pause();element.removeAttribute('src');element.load();}
 };
}
