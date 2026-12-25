// ASTRA Scene State Ownership v1.0 — exclusive shared-object write leases.
// Single registry per scene/application. Cooperative writers only.
// Claim atomically before mutation; release only after synchronous successful restore.
// No shader or atmosphere implementation, no hidden scene changes.
export const MODULE_ID='astra_scene_state_ownership_v49';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const object=x=>x!==null&&typeof x==='object';
export function atmosphereTargets({fog=null,sky=null,keyLight=null}={}){
 const out=new Set();
 for(const [name,target,withColor] of [['fog',fog,true],['sky',sky,false],['keyLight',keyLight,true]]){
  if(target===null)continue;
  if(!object(target))throw new TypeError(name+' must be object');
  out.add(target);
  if(withColor){if(!object(target.color))throw new TypeError(name+' missing color object');out.add(target.color);}
 }
 return [...out];
}
export function createSceneStateOwnership(){
 const owners=new WeakMap(),active=new Set();let busy=false,closed=false;
 const guard=()=>{if(busy)throw Error('reentrant state ownership mutation');};
 function claim(ownerId,targets){
  guard();if(closed)return {ok:false,reason:'closed'};
  if(typeof ownerId!=='string'||!ownerId.trim()||!Array.isArray(targets)||!targets.length)throw new TypeError('invalid claim');
  const unique=[...new Set(targets)];
  if(unique.some(t=>!object(t)))throw new TypeError('invalid target');
  for(const target of unique){const r=owners.get(target);if(r)return {ok:false,reason:'busy',ownerId:r.ownerId};}
  const r={ownerId,targets:unique,state:'active',error:null};
  for(const target of unique)owners.set(target,r);
  active.add(r);
  const handle=Object.freeze({ownerId,
   owns(target){return owners.get(target)===r&&r.state!=='released';},
   release(restore){
    guard();if(r.state==='released')return {ok:true,alreadyReleased:true};
    if(typeof restore!=='function')throw new TypeError('explicit restore callback required');
    busy=true;
    try{
     const result=restore();
     if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw Error('async restore unsupported');}
     // Require explicit acknowledgement: undefined or false is not enough.
     if(result!==true)throw Error('restore not confirmed');
    }catch(e){r.state='restore-failed';r.error=String(e?.message??e).slice(0,240);return {ok:false,reason:'restore-failed'};}
    finally{busy=false;}
    for(const target of r.targets)if(owners.get(target)===r)owners.delete(target);
    active.delete(r);r.targets=[];r.state='released';r.error=null;return {ok:true,alreadyReleased:false};
   }
  });
  return {ok:true,handle};
 }
 function inspect(){return Object.freeze({closed,active:active.size,claims:Object.freeze([...active].map(r=>Object.freeze({ownerId:r.ownerId,targets:r.targets.length,state:r.state,error:r.error})))})}
 // Never perform surprise restore; host must release in dependency order.
 function close(){guard();closed=true;return Object.freeze({complete:active.size===0,...inspect()});}
 function ownerOf(target){return owners.get(target)?.ownerId??null;}
 return Object.freeze({claim,inspect,close,ownerOf});
}
