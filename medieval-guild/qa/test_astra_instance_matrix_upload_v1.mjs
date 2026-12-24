// Real pinned THREE r147 CPU objects, no renderer/GL context.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createAfterimageTrail,createFootprintPool} from '../src/dungeon/darkchoco_gpu_particles_v48.js';
import {planInstanceUploads} from '../src/dungeon/astra_instance_upload_plan_v1.mjs';
const THREE=createRequire(import.meta.url)('../tools/darkchoco-v4/vendor/three.min.js');
assert.equal(THREE.REVISION,'147');
let pass=0,fail=0;
const check=(name,fn)=>{try{fn();pass++;}catch(e){fail++;console.error('FAIL',name,e.message);}};
const eq=(a,b)=>assert.equal(a,b);
for(const kind of ['afterimage','footprint']){
 const capacity=kind==='afterimage'?16:64;
 const pool=kind==='afterimage'?createAfterimageTrail(THREE,{capacity}):createFootprintPool(THREE,{capacity});
 const attr=pool.mesh.instanceMatrix;
 // Simulate renderer's version-gated full-buffer copy after initial upload.
 let uploadedVersion=attr.version,uploaded=attr.array.slice();
 for(let i=0;i<capacity*3;i++){
  const x=i+1,z=-i-2,before=attr.version;
  const slot=kind==='afterimage'?pool.push({x,y:1,z}):pool.stamp('mud',x,1,z);
  check(kind+' CPU slot '+i,()=>{eq(slot,i%capacity);eq(attr.array[slot*16+12],x);eq(attr.array[slot*16+14],z);});
  if(attr.version>uploadedVersion){uploaded=attr.array.slice();uploadedVersion=attr.version;}
  check(kind+' upload version '+i,()=>{assert.ok(attr.version>before);eq(uploaded[slot*16+12],x);eq(uploaded[slot*16+14],z);});
 }
 check(kind+' uniform update no matrix dirty',()=>{const v=attr.version;pool.update(.016);eq(attr.version,v);});
 check(kind+' invalid input no matrix dirty',()=>{const v=attr.version;const r=kind==='afterimage'?pool.push({x:NaN,y:0,z:0}):pool.stamp('mud',NaN,0,0);eq(r,-1);eq(attr.version,v);});
 check(kind+' clear no matrix rewrite',()=>{const v=attr.version;pool.clear();eq(attr.version,v);});
 check(kind+' single dirty slot plan',()=>{const r=planInstanceUploads({capacity,components:16,dirty:[3],singleRange:true});eq(r.componentsUploaded,16);eq(r.ranges[0].offset,48);});
 check(kind+' wrap range covers both ends',()=>{const r=planInstanceUploads({capacity,components:16,dirty:[capacity-1,0],singleRange:true});eq(r.componentsUploaded,capacity*16);});
 pool.dispose();
}
console.log('ASTRA instance matrix QA '+pass+' PASS / '+fail+' FAIL; real THREE r147 CPU attributes, no GL');
if(fail)throw Error('Instance matrix upload regression unresolved');
