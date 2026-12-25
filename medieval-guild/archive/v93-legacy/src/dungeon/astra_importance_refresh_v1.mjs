// Advisory refresh selection only. No gameplay, AI, physics or scheduler mutation.
// Host must classify regenerable visual cache work as optional; all other work is required.
export const MODULE_ID='astra_importance_refresh_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function planImportanceRefresh({frame,budget,items}={}){
 if(!int(frame,0,Number.MAX_SAFE_INTEGER)||!int(budget,0,1e9)||!Array.isArray(items)||items.length>16384)throw new RangeError('configuration');
 const ids=new Set(),required=[],optional=[];
 for(const x of items){
  if(!x||!int(x.id,0,Number.MAX_SAFE_INTEGER)||ids.has(x.id)||!int(x.cost,1,1e9))throw new RangeError('invalid item');
  ids.add(x.id);
  if(x.kind==='required'){required.push({id:x.id,cost:x.cost,reason:'required'});continue;}
  if(x.kind!=='visual-cache'||!int(x.importance,0,100)||!int(x.lastRefresh,0,frame)||!int(x.maxAge,1,1e9))throw new RangeError('invalid optional');
  const age=frame-x.lastRefresh;
  if(age>=x.maxAge)required.push({id:x.id,cost:x.cost,reason:'deadline'});
  else optional.push({id:x.id,cost:x.cost,importance:x.importance,age,reason:'optional'});
 }
 required.sort((a,b)=>a.id-b.id);
 optional.sort((a,b)=>b.importance-a.importance||b.age-a.age||a.id-b.id);
 const selected=required.slice(),deferred=[];
 let spent=required.reduce((s,x)=>s+x.cost,0);
 for(const x of optional){if(x.cost<=budget-spent){selected.push({id:x.id,cost:x.cost,reason:x.reason});spent+=x.cost;}else deferred.push(x.id);}
 return Object.freeze({selected:Object.freeze(selected.map(x=>Object.freeze(x))),deferred:Object.freeze(deferred),spent,overBudget:Math.max(0,spent-budget)});
}
