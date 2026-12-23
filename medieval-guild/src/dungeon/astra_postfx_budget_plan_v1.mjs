// Pure advisory visual-only post-FX combination planner. No frame controller.
// Costs are host-estimated additive microseconds and reserved bytes, including
// dependencies, shared targets, transition peak and all mandatory composition.
// Host must supply mutually compatible independent alternatives and enforce
// actual device capabilities. Never disable gameplay/UI feedback via this planner.
export const MODULE_ID='astra_postfx_budget_plan_v1';
export const MODULE_VERSION='1.1.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
function own(o,k,optional=false){
 if(!o||typeof o!=='object')throw new RangeError('invalid data object');
 const d=Object.getOwnPropertyDescriptor(o,String(k));
 if(!d){if(optional&&!(k in o))return undefined;throw new RangeError('missing data');}
 if(!Object.prototype.hasOwnProperty.call(d,'value'))throw new RangeError('accessor not supported');
 return d.value;
}
function array(a,max){if(!Array.isArray(a)||a.length>max)throw new RangeError('invalid list');const out=[];for(let i=0;i<a.length;i++)out.push(own(a,i));return out;}
const name=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
function prepare(input){
 const cap=own(input,'cap'),time=own(input,'budgetUs'),memory=own(input,'budgetBytes');
 const penalty=own(input,'switchPenalty',true)??0;
 if(!int(cap,0,100)||!int(time,0,1e9)||!int(memory,0,1e12)||!int(penalty,0,1e6))throw new RangeError('invalid budget');
 const ids=new Set();
 const passes=array(own(input,'passes'),8).map(raw=>{
  const id=own(raw,'id'),required=own(raw,'required'),previous=own(raw,'previous',true);
  if(!name(id)||ids.has(id)||typeof required!=='boolean'||(previous!==undefined&&!name(previous)))throw new RangeError('invalid pass');
  ids.add(id);
  const seen=new Set();
  const levels=array(own(raw,'levels'),4).map(v=>{
   const id=own(v,'id'),quality=own(v,'quality'),us=own(v,'us'),bytes=own(v,'bytes'),utility=own(v,'utility'),supported=own(v,'supported'),off=own(v,'off');
   if(!name(id)||seen.has(id)||!int(quality,0,100)||!int(us,0,1e9)||!int(bytes,0,1e12)||!int(utility,0,1e6)||typeof supported!=='boolean'||typeof off!=='boolean'||(off&&(quality!==0||us!==0||bytes!==0||utility!==0)))throw new RangeError('invalid level');
   seen.add(id);return {id,quality,us,bytes,utility,supported,off};
  });
  if(!levels.length||(!required&&!levels.some(l=>l.off&&l.supported))||(previous!==undefined&&!seen.has(previous)))throw new RangeError('invalid pass alternatives');
  // Required effects are not subject to optional quality cap, but remain subject to device and budget.
  return {id,previous,levels:levels.filter(l=>l.supported&&(required?!l.off:l.quality<=cap)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)};
 }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 return {cap,time,memory,penalty,passes};
}
function solve({time,memory,penalty,passes}){
 let best=null,visited=0;const path=[];
 function walk(i,us,bytes,utility,switches){
  if(us>time||bytes>memory)return;
  if(i===passes.length){
   visited++;const score=utility-penalty*switches;
   // Deterministic ties: fewer changes, lower time, lower bytes, then lexical path (DFS order).
   if(!best||score>best.score||(score===best.score&&(switches<best.switches||(switches===best.switches&&(us<best.us||(us===best.us&&bytes<best.bytes)))))){
    best={score,utility,switches,us,bytes,selection:path.map((v,j)=>Object.freeze({id:passes[j].id,level:v.id,off:v.off}))};
   }return;
  }
  const p=passes[i];
  for(const l of p.levels){path.push(l);walk(i+1,us+l.us,bytes+l.bytes,utility+l.utility,switches+(p.previous!==undefined&&p.previous!==l.id?1:0));path.pop();}
 }
 walk(0,0,0,0,0);
 // Never emit an actionable partial plan on infeasibility. Host keeps a verified safe baseline.
 if(!best)return Object.freeze({ok:false,reason:'no-feasible-combination',selection:Object.freeze([]),visited});
 return Object.freeze({ok:true,...best,selection:Object.freeze(best.selection),visited});
}

export function planPostFX(input){return solve(prepare(input));}

// Optional per-host, one-entry cache. Validation is never skipped; the
// normalized, sorted eligible alternatives contain only validated primitives.
// No input object identity, caller-supplied key or unbounded history is retained.
// Results (including infeasible plans) are immutable; visited is the logical
// feasible-combination count of the original calculation, not work on a hit.
// Host clears at lifecycle boundaries and still certifies all costs/capabilities.
export function createPostFXPlanCache(){
 let lastKey=null,lastResult=null;
 return Object.freeze({
  plan(input){
   const prepared=prepare(input);
   const key=JSON.stringify(prepared);
   if(key===lastKey)return lastResult;
   const result=solve(prepared);
   lastKey=key;lastResult=result;
   return result;
  },
  clear(){lastKey=null;lastResult=null;}
 });
}
