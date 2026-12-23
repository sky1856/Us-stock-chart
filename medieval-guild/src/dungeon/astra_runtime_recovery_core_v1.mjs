// Synchronous circuit breaker for isolated engine operations.
// No retries of side effects, no save mutation, no implicit fallback.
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
export function createRecovery({threshold=3,cooldownMs=1000,clock=()=>performance.now()}={}){
  if(!Number.isSafeInteger(threshold)||threshold<1||!Number.isFinite(cooldownMs)||cooldownMs<0||typeof clock!=='function')throw new TypeError('invalid configuration');
  let failures=0,openedAt=null,busy=false,last=-Infinity;
  function now(){
    const t=clock();
    if(!Number.isFinite(t)||t<last)throw new Error('invalid monotonic clock');
    last=t;return t;
  }
  function run(fn){
    if(typeof fn!=='function')throw new TypeError('callback required');
    if(busy)return {ok:false,kind:'busy'};
    busy=true;
    try{
    let t;
    try{t=now();}catch(error){return {ok:false,kind:'clock',error};}
    if(openedAt!==null&&t-openedAt<cooldownMs)return {ok:false,kind:'open'};
    try{
      const value=fn();
      if(isAsyncResult(value))throw new TypeError('synchronous operation required');
      failures=0;openedAt=null;return {ok:true,value};
    }catch(error){
      failures=Math.min(threshold,failures+1);
      if(failures>=threshold){
        try{openedAt=now();}catch{openedAt=t;}
      }
      return {ok:false,kind:'operation',error};
    }
    }finally{busy=false;}
  }
  function snapshot(){return {failures,open:openedAt!==null,busy};}
  function reset(){if(busy)return false;failures=0;openedAt=null;return true;}
  return Object.freeze({run,snapshot,reset});
}
