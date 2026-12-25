// Shared synchronous callback boundary; opt-in migration from independently reviewed cores.
// This is a rejection policy, not an async executor, cancellation mechanism or sandbox.
export const MODULE_ID='astra_sync_boundary_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
// Only observe same-realm native promises with the ordinary species path.
// No user then/accessor invocation; unsupported subclasses/cross-realm promises
// require caller-owned rejection handling. Proxies and modified intrinsics are
// outside the trusted synchronous callback contract. No async cancellation.
const nativeThen=Promise.prototype.then;
const nativeSpecies=Object.getOwnPropertyDescriptor(Promise,Symbol.species)?.get;
export function isAsyncResult(value){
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

// The caller retains its existing error classification and fallback string.
// Formatting invokes user conversion under the trusted callback contract.
export function describeSyncError(error,fallback='unprintable error',emptyFallback=null){
 if(typeof fallback!=='string'||!fallback||fallback.length>240||!(emptyFallback===null||typeof emptyFallback==='string'&&emptyFallback.length>0&&emptyFallback.length<=240))throw new TypeError('invalid diagnostic fallback');
 try{const message=String(error?.message??error).slice(0,240);return message===''&&emptyFallback!==null?emptyFallback:message;}
 catch{return fallback;}
}
