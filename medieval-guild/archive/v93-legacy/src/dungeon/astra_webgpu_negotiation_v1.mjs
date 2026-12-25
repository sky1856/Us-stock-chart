// Injected browser capability negotiation. Host owns canvas, renderer and device lifetime.
export async function negotiateBackend({gpu,webgl,requiredFeatures=[],requiredLimits={},preferWebGPU=true}){
 if(typeof webgl!=='function'||typeof preferWebGPU!=='boolean'||!Array.isArray(requiredFeatures)||!Array.from(requiredFeatures).every(f=>typeof f==='string'&&f.length>0)||!requiredLimits||typeof requiredLimits!=='object'||Array.isArray(requiredLimits)||!Object.entries(requiredLimits).every(([k,v])=>k.length>0&&Number.isSafeInteger(v)&&v>=0))throw TypeError('invalid backend contract');
 const features=[...new Set(requiredFeatures)],limits=Object.fromEntries(Object.entries(requiredLimits));
 let reason=preferWebGPU?'unavailable':'disabled';
 if(preferWebGPU&&gpu){
  try{
   const adapter=await gpu.requestAdapter();
   if(!adapter)reason='no-adapter';
   else if(!features.every(f=>adapter.features.has(f)))reason='missing-feature';
   else if(!Object.entries(limits).every(([k,v])=>Number.isFinite(adapter.limits[k])&&(k==='minUniformBufferOffsetAlignment'||k==='minStorageBufferOffsetAlignment'?adapter.limits[k]<=v:adapter.limits[k]>=v)))reason='missing-limit';
   else{
    const device=await adapter.requestDevice({requiredFeatures:features,requiredLimits:limits});
    if(device)return {kind:'webgpu',device};
    reason='no-device';
   }
  }catch{reason='webgpu-init-failed';}
 }
 try{
  const context=await webgl();
  return context?{kind:'webgl',context,reason}:{kind:'unavailable',reason};
 }catch{return {kind:'unavailable',reason,fallbackError:'webgl-init-failed'};}
}
