// Advisory routing only; no mutation of gameplay, renderer or quality caps.
export const MODULE_ID='astra_bottleneck_action_routing_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const integer=x=>Number.isSafeInteger(x)&&x>=0;
function fields(o,keys){
 if(o===null||typeof o!=='object')throw Error('record');
 const out=Object.create(null);
 for(const k of keys){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field');out[k]=d.value;}
 return out;
}
const hold=reason=>Object.freeze({action:null,reason});
export function routeBottleneckAction(input){
 try{
  const {frame,epoch,diagnosis,overBudget,actions,maxAge,cooldown}=fields(input,['frame','epoch','diagnosis','overBudget','actions','maxAge','cooldown']);
  if(![frame,epoch,maxAge,cooldown].every(integer)||maxAge>10000||cooldown>100000||typeof overBudget!=='boolean'||!Array.isArray(actions))return hold('invalid');
  const count=fields(actions,['length']).length;
  if(!integer(count)||count>64)return hold('invalid');
  const d=fields(diagnosis,['epoch','lastFrame','status']);
  if(!integer(d.epoch)||!integer(d.lastFrame)||!['cpu','gpu','mixed','unknown','within-budget'].includes(d.status))return hold('invalid');
  if(d.epoch!==epoch||d.lastFrame>frame||frame-d.lastFrame>maxAge)return hold('stale');
  if(!overBudget)return hold('no-pressure');
  if(d.status==='unknown'||d.status==='within-budget')return hold('insufficient-evidence');
  const ids=new Set(),eligible=[];
  for(let i=0;i<count;i++){
   const a=fields(fields(actions,[String(i)])[i],['id','domain','optional','enabled','priority','lastAppliedFrame']);
   if(typeof a.id!=='string'||!a.id.length||a.id.length>128||ids.has(a.id)||!['cpu','gpu'].includes(a.domain)||typeof a.optional!=='boolean'||typeof a.enabled!=='boolean'||!integer(a.priority)||!(a.lastAppliedFrame===null||integer(a.lastAppliedFrame)&&a.lastAppliedFrame<=frame))return hold('invalid');
   ids.add(a.id);
   if(a.optional&&a.enabled&&(d.status==='mixed'||d.status===a.domain)&&(a.lastAppliedFrame===null||frame-a.lastAppliedFrame>=cooldown))eligible.push(a);
  }
  eligible.sort((a,b)=>b.priority-a.priority||(a.id<b.id?-1:a.id>b.id?1:0));
  return eligible.length?Object.freeze({action:eligible[0].id,reason:'optional-downshift'}):hold('no-eligible-action');
 }catch{return hold('invalid');}
}
