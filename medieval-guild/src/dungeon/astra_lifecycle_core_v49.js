// ASTRA lifecycle core v1.0.0 — synchronous reference executor for bridge integration.
// Register graph before start; required dependencies only. Failed blocks are quarantined
// until a new executor is created. Disabled healthy blocks may resume. No async hooks.
export const MODULE_ID = 'astra_lifecycle_core_v49';
export const MODULE_VERSION = '1.0.1';
export const BLOCK_META = Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
// Only observe same-realm native promises with the ordinary species path.
// No user then/accessor invocation; unsupported subclasses/cross-realm promises
// require caller-owned rejection handling. Proxies and modified intrinsics are
// outside the trusted synchronous callback contract. No async cancellation.
const nativeThen=Promise.prototype.then;
const nativeSpecies=Object.getOwnPropertyDescriptor(Promise,Symbol.species)?.get;
function isAsyncResult(value){
 if(value===null||(typeof value!=='object'&&typeof value!=='function'))return false;
 const proto=Object.getPrototypeOf(value);
 if(proto===Promise.prototype){
  const ctor=Object.getOwnPropertyDescriptor(value,'constructor')??Object.getOwnPropertyDescriptor(proto,'constructor');
  const species=Object.getOwnPropertyDescriptor(Promise,Symbol.species);
  if(ctor&&ctor.value===Promise&&species?.get===nativeSpecies&&nativeSpecies){
   try{Reflect.apply(nativeThen,value,[()=>undefined,()=>undefined]);}catch{/* spoofed brand or unsupported promise */}
  }
  return true;
 }
 // Bounded descriptor walk: never assimilate or invoke arbitrary thenables.
 let p=value,thenFound=false,thenAsync=false;
 for(let i=0;p!==null&&i<32;i++,p=Object.getPrototypeOf(p)){
  if(p===Promise.prototype)return true;
  if(!thenFound){const d=Object.getOwnPropertyDescriptor(p,'then');
   if(d){thenFound=true;thenAsync=!Object.hasOwn(d,'value')||typeof d.value==='function';}}
 }
 return p!==null||thenAsync;
}
function describeHookError(e){
  try{return String(e?.message??e).slice(0,240);}
  catch{return 'unprintable lifecycle error';}
}
export function createLifecycleCore() {
  const blocks = new Map(), errors = [], attempted = [];
  let order = [], phase = 'register', busy = false, report = null;
  function guard() { if (busy) throw new Error('reentrant lifecycle mutation'); }
  function error(r, stage, e) {
    r.failed = true;
    errors.push(Object.freeze({id:r.id,stage,message:describeHookError(e)}));
  }
  function invoke(r, stage, ...args) {
    const out = r[stage](...args);
    if (isAsyncResult(out)) {
      throw new TypeError('asynchronous lifecycle hook unsupported');
    }
    return out;
  }
  function register(spec) {
    guard(); if (phase!=='register') throw new Error('registration closed');
    if (!spec || typeof spec.id!=='string' || !spec.id.trim() || blocks.has(spec.id) ||
        !Array.isArray(spec.deps??[]) || typeof spec.init!=='function' ||
        typeof spec.update!=='function' || typeof spec.dispose!=='function') throw new TypeError('invalid or duplicate block');
    const deps = [...(spec.deps??[])];
    if (deps.some(d=>typeof d!=='string'||!d.trim()||d===spec.id)||new Set(deps).size!==deps.length)
      throw new TypeError('invalid dependencies');
    blocks.set(spec.id,{id:spec.id,deps,init:spec.init,update:spec.update,dispose:spec.dispose,
      enabled:true,ready:false,failed:false,state:undefined,disposed:false});
  }
  function topo() {
    const out=[], marks=new Map();
    function visit(id) {
      if (!blocks.has(id)) throw new Error('missing dependency: '+id);
      if (marks.get(id)===1) throw new Error('dependency cycle: '+id);
      if (marks.get(id)===2) return;
      marks.set(id,1); for(const d of blocks.get(id).deps) visit(d);
      marks.set(id,2); out.push(id);
    }
    for(const id of blocks.keys()) visit(id); return out;
  }
  function locallyReady(r) { return r.ready&&!r.failed&&r.enabled&&!r.disposed; }
  // Topological memoization: one pass even for wide/diamond dependency graphs.
  function availability() {
    const active=new Map();
    for(const id of order) {
      const r=blocks.get(id);
      active.set(id,locallyReady(r)&&r.deps.every(d=>active.get(d)===true));
    }
    return active;
  }
  function summary() {
    const active=availability();
    return Object.freeze({phase,order:Object.freeze(order.slice()),errors:Object.freeze(errors.slice()),
      blocks:Object.freeze([...blocks.values()].map(r=>Object.freeze({id:r.id,ready:r.ready,enabled:r.enabled,
        failed:r.failed,disposed:r.disposed,active:active.get(r.id)===true})))});
  }
  function start(ctx) {
    guard(); if(phase!=='register') throw new Error('already started or stopped');
    order=topo(); phase='running'; busy=true;
    try {
      const active=new Map();
      for(const id of order) {
        const r=blocks.get(id);
        if (!r.deps.every(d=>active.get(d)===true)) {active.set(id,false);continue;}
        attempted.push(id);
        try {r.state=invoke(r,'init',ctx);r.ready=true;}catch(e){error(r,'init',e);}
        active.set(id,locallyReady(r));
      }
    } finally {busy=false;}
    return summary();
  }
  function update(dt,ctx) {
    guard(); if(phase!=='running') throw new Error('not running');
    if(!Number.isFinite(dt)||dt<0) throw new TypeError('invalid dt');
    const ran=[];busy=true;
    try {
      // Topological traversal: a failure blocks descendants in the same frame.
      const active=new Map();
      for(const id of order) {
        const r=blocks.get(id);
        if(!locallyReady(r)||!r.deps.every(d=>active.get(d)===true)){active.set(id,false);continue;}
        try {const next=invoke(r,'update',dt,r.state,ctx);if(next!==undefined)r.state=next;ran.push(id);}
        catch(e){error(r,'update',e);}
        active.set(id,locallyReady(r));
      }
    } finally {busy=false;}
    return Object.freeze({ran:Object.freeze(ran),...summary()});
  }
  function setEnabled(id,enabled) {
    guard();if(phase!=='running'||typeof enabled!=='boolean'||!blocks.has(id))return false;
    blocks.get(id).enabled=enabled;return true;
  }
  function stop() {
    guard();if(report)return report;
    busy=true;phase='stopped';const shutdown=[];
    try {
      // Include attempted-but-failed init for partial allocation cleanup.
      for(let i=attempted.length-1;i>=0;i--) {
        const r=blocks.get(attempted[i]);if(r.disposed)continue;
        r.disposed=true;shutdown.push(r.id);
        try{invoke(r,'dispose',r.state);}catch(e){error(r,'dispose',e);}
        r.state=undefined;
      }
    } finally{busy=false;}
    report=Object.freeze({...summary(),shutdown:Object.freeze(shutdown)});return report;
  }
  return Object.freeze({register,start,update,setEnabled,stop,inspect:summary});
}
