// Host texture ledger regression; explicit logical payload only, no VRAM claim.
// Actual bridge rescan function, adapter and footprint core; mock scene/texture descriptors.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAstraGpuFootprintAndBackendAdapter} from '../src/dungeon/darkchoco_astra_adaptive_gfx_adapter_v49.js';
import * as F from '../src/dungeon/astra_gpu_texture_footprint_v1.mjs';
import * as W from '../src/dungeon/astra_webgpu_negotiation_v1.mjs';
const bridge=readFileSync(new URL('../src/dungeon/darkchoco_v49_bridge.js',import.meta.url),'utf8');
const start=bridge.indexOf('function rescanFootprint()');
const end=bridge.indexOf('let negotiateStarted',start);
assert.ok(start>=0&&end>start);
const THREE={HalfFloatType:1016,FloatType:1015,UnsignedByteType:1009,NearestFilter:1003,LinearFilter:1006,LinearMipmapLinearFilter:1008};
const createScan=new Function('astra','wire','THREE','getScene','mark','FOOTPRINT_SAMPLE_LIMIT',bridge.slice(start,end)+'\nreturn rescanFootprint;');
let pass=0,fail=0;
const check=(name,fn)=>{try{fn();pass++;}catch(e){fail++;console.error('FAIL',name,e.message);}};
const eq=(a,b)=>assert.equal(a,b);
const tex=(uuid,w=128,h=w,opts={})=>({uuid,isTexture:true,image:{width:w,height:h},type:THREE.UnsignedByteType,generateMipmaps:false,minFilter:THREE.LinearFilter,...opts});
function harness(mobile){
 const ledger=createAstraGpuFootprintAndBackendAdapter(F,W,{budgetMB:mobile?150:512,maxTextures:256});
 const wire={footprint:{scans:0,withinBudget:null}};
 let objects=[];
 const scan=createScan({gpuFootprint:ledger},wire,THREE,()=>({traverse:fn=>objects.forEach(fn)}),()=>{},64);
 return {ledger,wire,run:textures=>{objects=textures.map(t=>({material:{map:t,normalMap:t}}));return scan();}};
}
for(const mobile of [true,false]){
 const h=harness(mobile);
 for(let i=0;i<20;i++)check('full UUID identity '+mobile+' '+i,()=>{
  const a=tex('deadbeef-0000-4000-8000-'+String(i).padStart(12,'0'));
  const b=tex('deadbeef-0001-4000-8000-'+String(i).padStart(12,'0'));
  const r=h.run([a,b,a]);eq(r.candidates,2);eq(r.admitted,2);eq(r.rejected,0);eq(h.ledger.budget().usedBytes,2*128*128*4);
 });
 for(const size of [32,64,128,256,512,1024])check('generated mip estimate '+mobile+' '+size,()=>{
  const t=tex('mipmap-'+size,size,size,{generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
  const r=h.run([t]);eq(r.admitted,1);
  eq(h.ledger.budget().usedBytes,F.textureFootprint({width:size,height:size,format:'rgba8',mips:1+Math.floor(Math.log2(size))}).bytes);
 });
 check('non-mip filter remains base level '+mobile,()=>{
  h.run([tex('linear',128,128,{generateMipmaps:true})]);eq(h.ledger.budget().usedBytes,128*128*4);
 });
 check('same texture dedup '+mobile,()=>{const t=tex('same-uuid');const r=h.run([t,t,t]);eq(r.candidates,1);eq(r.admitted,1);});
 check('partial sample '+mobile,()=>{const r=h.run(Array.from({length:70},(_,i)=>tex(String(i).padStart(8,'0')+'-0000-4000-8000-000000000000',16)));eq(r.candidates,70);eq(r.scanned,64);eq(r.partialSample,true);eq(r.admitted,64);});
 check('budget rejection '+mobile,()=>{const r=h.run([tex('oversized',16384)]);eq(r.rejected,1);eq(r.sampleWithinBudget,false);eq(r.admittedWithinBudget,true);eq(h.ledger.budget().usedBytes,0);});
 check('rescan clears previous ledger '+mobile,()=>{h.run([tex('first')]);const r=h.run([]);eq(r.scanned,0);eq(h.ledger.budget().count,0);});
 h.ledger.dispose();
}
console.log('ASTRA texture host QA '+pass+' PASS / '+fail+' FAIL');
if(fail)throw Error('Texture host regression unresolved');
