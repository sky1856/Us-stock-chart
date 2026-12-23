// Synchronous circuit breaker for isolated engine operations.
// No retries of side effects, no save mutation, no implicit fallback.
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
      const then=value==null?undefined:value.then;
      if(typeof then==='function'){
        // Observe unsupported async results so their rejection does not escape
        // the breaker. Capture then once; this does not cancel async side effects.
        Promise.resolve({then:(resolve,reject)=>Reflect.apply(then,value,[resolve,reject])}).catch(()=>{});
        throw new TypeError('synchronous operation required');
      }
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
