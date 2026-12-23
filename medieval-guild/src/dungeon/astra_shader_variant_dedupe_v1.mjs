// Pure prewarm grouping planner, not a renderer cache or material lifecycle.
// Only share jobs with host-certified identical actual renderer program keys,
// final vertex/fragment sources, compile context, backend, and context epoch.
// A material needing its own compile/bind callback MUST set shareable=false.
// Grouping avoids duplicate advisory compile work, never skips material setup.
// No source rewriting, hashing, GL calls, or claim of actual cache residency.
export const MODULE_ID='astra_shader_variant_dedupe_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const integer=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
function own(o,k){
 if(!o||typeof o!=='object')throw new RangeError('invalid record');
 const d=Object.getOwnPropertyDescriptor(o,String(k));
 if(!d||!Object.prototype.hasOwnProperty.call(d,'value'))throw new RangeError('missing or accessor field');
 return d.value;
}
function str(v,max){if(typeof v!=='string'||v.length===0||v.length>max)throw new RangeError('invalid key/source');return v;}
function cmp(a,b){return a<b?-1:a>b?1:0;}
export function planShaderPrewarm(input){
 const jobs=own(input,'jobs');
 if(!Array.isArray(jobs)||jobs.length>512)throw new RangeError('invalid jobs');
 const ids=new Set(),groups=new Map();let chars=0,unshared=0;
 for(let i=0;i<jobs.length;i++){
  const j=own(jobs,i),id=str(own(j,'id'),128),priority=own(j,'priority'),shareable=own(j,'shareable');
  if(ids.has(id)||!integer(priority,-1000000,1000000)||typeof shareable!=='boolean')throw new RangeError('invalid job');
  ids.add(id);
  // Non-shareable jobs deliberately do not need a descriptor.
  let key;
  if(shareable){
   const backend=str(own(j,'backend'),64),epoch=own(j,'epoch'),context=str(own(j,'context'),2048);
   const programKey=str(own(j,'programKey'),8192),vertex=str(own(j,'vertex'),131072),fragment=str(own(j,'fragment'),131072);
   if(!integer(epoch,0,Number.MAX_SAFE_INTEGER))throw new RangeError('invalid epoch');
   chars+=backend.length+context.length+programKey.length+vertex.length+fragment.length;
   if(chars>8388608)throw new RangeError('source snapshot budget exceeded');
   // JSON array is an exact unambiguous string key. No hash collision or
   // semantic equivalence inference; whitespace differences stay separate.
   key=JSON.stringify([1,backend,epoch,context,programKey,vertex,fragment]);
  }else{key=JSON.stringify([0,id]);unshared++;}
  let g=groups.get(key);
  if(!g){g={representative:id,priority,members:[]};groups.set(key,g);}
  g.members.push(id);
  if(priority>g.priority||(priority===g.priority&&cmp(id,g.representative)<0)){g.priority=priority;g.representative=id;}
 }
 const planned=[...groups.values()].sort((a,b)=>b.priority-a.priority||cmp(a.representative,b.representative)).map(g=>Object.freeze({representative:g.representative,priority:g.priority,members:Object.freeze(g.members.sort(cmp))}));
 return Object.freeze({groups:Object.freeze(planned),requested:jobs.length,planned:planned.length,avoided:jobs.length-planned.length,unshared,sourceChars:chars});
}
