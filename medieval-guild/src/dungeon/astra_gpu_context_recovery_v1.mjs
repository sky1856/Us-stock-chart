// Pure host-driven recovery gate. No device ownership or event subscription.
export const MODULE_ID='astra_gpu_context_recovery_v1';
export const MODULE_VERSION='1.1.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
export function createGpuContextRecovery({maxAttempts=3}={}){
  if(!Number.isSafeInteger(maxAttempts)||maxAttempts<1||maxAttempts>32)throw new RangeError('maxAttempts');
  let state='ready',generation=0,attempts=0,active=null;
  // Tag attempt-created resources at creation, never retroactively at submit.
  let committed=Object.freeze({generation:0,attempt:0});
  const snapshot=()=>Object.freeze({state,generation,attempts,canRender:state==='ready'});
  const result=(ok,reason)=>Object.freeze({ok,reason,...snapshot()});
  function lost(epoch){
    if(state==='closed'||state==='exhausted')return result(false,state);
    if(epoch!==generation)return result(false,'stale-generation');
    if(state==='lost')return result(true,'already-lost');
    if(state==='ready')attempts=0;
    active=null;committed=null;
    if(generation===Number.MAX_SAFE_INTEGER){state='exhausted';return result(false,'generation-limit');}
    generation++;
    state=attempts>=maxAttempts?'exhausted':'lost';
    return result(true,'invalidated');
  }
  function begin(){
    if(state!=='lost')return result(false,'not-recoverable');
    attempts++;
    active=Object.freeze({generation,attempt:attempts});
    state='restoring';
    return Object.freeze({...result(true,'started'),token:active});
  }
  function complete(token,success){
    if(state!=='restoring'||active!==token)return result(false,'stale-attempt');
    if(typeof success!=='boolean')return result(false,'invalid-success');
    committed=success?active:null;
    active=null;
    state=success?'ready':attempts>=maxAttempts?'exhausted':'lost';
    return result(true,success?'restored':'failed');
  }
  function canRender(epoch){return state==='ready'&&epoch===generation;}
  // Legacy canRender(epoch) checks the context only. Resource admission uses
  // exact identity of the successfully committed attempt (or initial token).
  function resourceToken(){return state==='ready'?committed:null;}
  function canUseResource(token){return state==='ready'&&committed!==null&&token===committed;}
  function close(){active=null;committed=null;state='closed';return snapshot();}
  return Object.freeze({lost,begin,complete,canRender,resourceToken,canUseResource,close,snapshot});
}
