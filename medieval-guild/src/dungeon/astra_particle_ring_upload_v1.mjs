// Opt-in adapter for #350, Three.js r147 single updateRange.
// Route mutations through wrapper, prepare before render, confirm ONLY after
// actual upload of all seven attributes on one renderer. No ack on skipped
// or failed render; invalidate on context recovery. No raw writes between
// prepare and render; detected version changes force a fresh full upload.
// Unversioned writes are not detectable. Bytes are estimates.
export const MODULE_ID='astra_particle_ring_upload_v1';
export const MODULE_VERSION='1.1.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'adapter',deps:Object.freeze(['darkchoco_gpu_particles_v48'])});
const names=['aOrigin','aVelocity','aLife','aSize','aColorA','aColorB','aMeta'],sizes=[3,3,4,4,3,3,4];
export function attachParticleRingUploads(pool,{revision}={}){
 if(!pool||!Number.isSafeInteger(pool.capacity)||pool.capacity<1||!['emit','burst','reset','stats','dispose','isDisposed'].every(k=>typeof pool[k]==='function'))throw new TypeError('invalid particle pool');
 const cap=pool.capacity,attrs=names.map(k=>pool.attributes?.[k]),fullBytes=cap*96;
 let enabled=String(revision)==='147'&&attrs.every((a,i)=>a&&a.array instanceof Float32Array&&a.itemSize===sizes[i]&&a.array.length===cap*sizes[i]&&Number.isSafeInteger(a.version)&&a.updateRange&&typeof a.updateRange.count==='number');
 const arrays=attrs.map(a=>a?.array),ranges=attrs.map(a=>a?.updateRange),versions=attrs.map(a=>a?.version);
 let head=pool.stats().head,lo=0,hi=cap,token=null,disposed=pool.isDisposed();
 function clearRanges(){for(const a of attrs){if(a?.updateRange){a.updateRange.offset=0;a.updateRange.count=-1;}}}
 function remember(){for(let i=0;i<7;i++)versions[i]=attrs[i]?.version;}
 function invalidate(){token=null;lo=0;hi=cap;if(enabled){clearRanges();for(const a of attrs)a.needsUpdate=true;}remember();head=pool.stats().head;}
 function sync(){
  if(!enabled)return;
  if(attrs.some((a,i)=>pool.attributes?.[names[i]]!==a||a.array!==arrays[i]||a.updateRange!==ranges[i]||pool.geometry?.attributes?.[names[i]]!==a)){
   clearRanges();for(const k of names){const a=pool.geometry?.attributes?.[k];if(a?.updateRange){a.updateRange.offset=0;a.updateRange.count=-1;a.needsUpdate=true;}}enabled=false;token=null;return;
  }
  if(attrs.some((a,i)=>a.version!==versions[i]))invalidate();
 }
 function invoke(method,args){
  sync();const start=head,n=pool[method](...args);
  if(!enabled||disposed)return n;
  if(n>0){
   token=null;
   if(n>=cap||start+n>cap){lo=0;hi=cap;}
   else if(lo===hi){lo=start;hi=start+n;}
   else {lo=Math.min(lo,start);hi=Math.max(hi,start+n);}
   head=(start+n)%cap;clearRanges();remember();
  }
  return n;
 }
 function prepareUpload(){
  sync();
  if(disposed||pool.isDisposed())return Object.freeze({mode:'disposed',bytes:0,token:null});
  if(!enabled)return Object.freeze({mode:'fallback',bytes:null,token:null});
  if(pool.stats().head!==head)invalidate();
  if(lo===hi)return Object.freeze({mode:'none',bytes:0,token:null});
  const count=hi-lo,full=count===cap;
  for(let i=0;i<7;i++){attrs[i].updateRange.offset=full?0:lo*sizes[i];attrs[i].updateRange.count=full?-1:count*sizes[i];}
  token=Object.freeze({});
  return Object.freeze({mode:full?'full':'partial',offset:lo,slots:count,bytes:count*96,fullBytes,token});
 }
 function confirmUploaded(ticket){
  sync();
  if(disposed||pool.isDisposed()||!enabled||!token||ticket!==token)return false;
  token=null;lo=hi=0;clearRanges();return true;
 }
 return Object.freeze({...pool,emit:(...args)=>invoke('emit',args),burst:(...args)=>invoke('burst',args),
  reset:()=>{const r=pool.reset();if(!disposed&&enabled)invalidate();return r;},
  dispose:()=>{if(enabled)clearRanges();token=null;disposed=true;return pool.dispose();},
  prepareUpload,confirmUploaded,invalidateUploads:()=>{if(!disposed&&enabled){sync();if(enabled)invalidate();}}
 });
}
