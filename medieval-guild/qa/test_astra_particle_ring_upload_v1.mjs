import assert from 'node:assert/strict';
import {createGpuParticlePool} from '../src/dungeon/darkchoco_gpu_particles_v48.js';
import {attachParticleRingUploads} from '../src/dungeon/astra_particle_ring_upload_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
// CPU contract doubles, actual #350 particle pool.
class Attr{constructor(array,itemSize){this.array=array;this.itemSize=itemSize;this.version=0;this.updateRange={offset:0,count:-1};}set needsUpdate(v){if(v)this.version++;}setUsage(){return this;}}
class Geo{constructor(){this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}dispose(){}}
class Mat{constructor(o){Object.assign(this,o);}dispose(){}}
class Mesh{constructor(g,m,n){this.geometry=g;this.material=m;this.count=n;}}
const T={InstancedMesh:Mesh,PlaneGeometry:Geo,MeshBasicMaterial:Mat,InstancedBufferAttribute:Attr,DynamicDrawUsage:35048,DoubleSide:2};
const make=()=>createGpuParticlePool(T,{capacity:512,seed:123,autoThrottle:false});
const raw=make(),p=attachParticleRingUploads(raw,{revision:'147'}),ref=make();
const keys=Object.keys(raw.attributes),gpu=Object.fromEntries(keys.map(k=>[k,new Float32Array(raw.attributes[k].array.length)]));
function checkBuffers(){for(const k of keys){const a=raw.attributes[k].array,b=ref.attributes[k].array;ok(a.every((v,i)=>v===b[i]),'CPU equivalence '+k);}}
function upload(plan){if(!plan.token)return;for(const k of keys){const a=raw.attributes[k],r=a.updateRange;const start=r.count<0?0:r.offset,end=r.count<0?a.array.length:start+r.count;gpu[k].set(a.array.subarray(start,end),start);r.count=-1;}ok(p.confirmUploaded(plan.token));for(const k of keys)ok(gpu[k].every((v,i)=>v===raw.attributes[k].array[i]),'no missed upload '+k);}
let plan=p.prepareUpload();ok(plan.mode==='full'&&plan.bytes===49152);upload(plan);ok(p.prepareUpload().mode==='none');
function emit(n){ok(p.emit('swordSparks',1,2,3,{count:n})===ref.emit('swordSparks',1,2,3,{count:n}));}
emit(1);plan=p.prepareUpload();ok(plan.mode==='partial'&&plan.bytes===96);upload(plan);checkBuffers();
emit(3);const stale=p.prepareUpload();emit(4);ok(!p.confirmUploaded(stale.token));ok(keys.every(k=>raw.attributes[k].updateRange.count===-1));plan=p.prepareUpload();ok(plan.slots===7);upload(plan);
let seed=42,bytes=0,baseline=0;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(let frame=0;frame<2000;frame++){
 if(frame%97===0){p.reset();ref.reset();}
 if(frame%151===0)p.invalidateUploads();
 if(frame%11===0){const scale=[1,.5,.25][frame%3];p.setBudgetScale(scale);ref.setBudgetScale(scale);}
 for(let j=0;j<1+Math.floor(rand()*3);j++)emit(1+Math.floor(rand()*16));
 p.update(.016);ref.update(.016);
 const plan=p.prepareUpload();
 if(frame%7!==0){if(plan.token){bytes+=plan.bytes;baseline+=plan.fullBytes;}upload(plan);}
 checkBuffers();
}
upload(p.prepareUpload());
p.setBudgetScale(1);ok(raw.emit('swordSparks',0,0,0,{count:64})===64);plan=p.prepareUpload();ok(plan.mode==='full','untracked version fallback');upload(plan);
const alt=attachParticleRingUploads(make(),{revision:'160'});ok(alt.prepareUpload().mode==='fallback');ok(!alt.confirmUploaded({}));
ok(p.dispose()===p.dispose());ok(p.prepareUpload().mode==='disposed');
ok(bytes<baseline,'synthetic transfer reduction');
console.log('PASS '+checks+' checks; modeled bytes '+bytes+' vs full '+baseline+'; savings '+(100*(1-bytes/baseline)).toFixed(2)+'%');

 // DOT #7972063323: renderer only uploads on changed attribute version.
 const raw2=make(),p2=attachParticleRingUploads(raw2,{revision:'147'});
 const gpu2=Object.fromEntries(keys.map(k=>[k,new Float32Array(raw2.attributes[k].array.length)]));
 const last=Object.fromEntries(keys.map(k=>[k,-1]));
 function render2(){for(const k of keys){const a=raw2.attributes[k];if(last[k]===a.version)continue;const r=a.updateRange,start=r.count<0?0:r.offset,end=r.count<0?a.array.length:start+r.count;gpu2[k].set(a.array.subarray(start,end),start);r.count=-1;last[k]=a.version;}}
 const mismatch=()=>keys.reduce((n,k)=>n+gpu2[k].reduce((s,v,i)=>s+(v!==raw2.attributes[k].array[i]?1:0),0),0);
 let ticket=p2.prepareUpload();render2();ok(p2.confirmUploaded(ticket.token));
 p2.emit('swordSparks',1,2,3,{count:1});ticket=p2.prepareUpload();ok(ticket.mode==='partial');
 raw2.emit('swordSparks',4,5,6,{count:1});render2();ok(mismatch()>0,'reproduce stale GPU data');ok(!p2.confirmUploaded(ticket.token));
 ticket=p2.prepareUpload();ok(ticket.mode==='full');render2();ok(p2.confirmUploaded(ticket.token));ok(mismatch()===0,'full retry must advance versions');
 for(let i=0;i<500;i++){
  p2.emit('footDust',1,2,3,{count:1});ticket=p2.prepareUpload();
  raw2.emit('footDust',4,5,6,{count:1});render2();ok(!p2.confirmUploaded(ticket.token));
  ticket=p2.prepareUpload();render2();ok(p2.confirmUploaded(ticket.token));ok(mismatch()===0,'version aware retry');
 }
 console.log('Version-aware retries: PASS; total '+checks+' checks; remaining mismatches '+mismatch());
