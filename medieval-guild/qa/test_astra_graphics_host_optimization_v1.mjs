// Graphics host integration rehearsal, explicit synthetic AABB/matrix fixtures.
// No real mesh, GPU, or game loop. RED baseline: host advisory cap zero.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAstraVisibilityAdapter} from '../src/dungeon/darkchoco_astra_adaptive_gfx_adapter_v49.js';
import * as Vis from '../src/dungeon/astra_visibility_reference_v1.mjs';
import * as Post from '../src/dungeon/astra_postfx_budget_plan_v1.mjs';
const bridge=readFileSync(new URL('../src/dungeon/darkchoco_v49_bridge.js',import.meta.url),'utf8');
let pass=0,fail=0;
const check=(name,fn)=>{try{fn();pass++;}catch(e){fail++;console.error('FAIL',name,e.message);}};
const eq=(a,b)=>assert.equal(a,b);
const deep=(a,b)=>assert.deepEqual(a,b);
const fakeThree={Box3:class Box3{constructor(){throw Error('mesh path not covered');}}};
const I=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
let preparations=0,queries=0,legacyCalls=0,lastPlanes=null,prepared=null,epoch=0;
const legacy={...Vis,outsideFrustum:(box,planes)=>{legacyCalls++;return Vis.outsideFrustum(box,planes);}};
const optimized={...Vis,outsideFrustum:(box,planes)=>{
 // Test-only delegation; actual adapter makes a fresh frozen array per frame.
 if(planes!==lastPlanes){lastPlanes=planes;prepared=Vis.prepareFrustumCuller(planes,++epoch);preparations++;}
 queries++;return prepared.outside(box,epoch);
}};
const old=createAstraVisibilityAdapter(fakeThree,legacy,{maxTargets:512,occlusionEnabled:false});
const fast=createAstraVisibilityAdapter(fakeThree,optimized,{maxTargets:512,occlusionEnabled:false});
for(let i=0;i<256;i++){
 const x=(i%16-8)/3,y=(Math.floor(i/16)-8)/3,z=(i%7-3)/3;
 const bounds={min:[x,y,z],max:[x+0.25,y+0.25,z+0.25]};
 old.registerTarget('t'+i,{bounds,active:i%11!==0});fast.registerTarget('t'+i,{bounds,active:i%11!==0});
}
for(let frame=0;frame<100;frame++){
 const view=I(),projection=I();view[12]=(frame%17-8)/4;view[13]=(frame%11-5)/4;
 if(frame%13===0)projection.fill(0);
 const camera={projectionMatrix:projection,matrixWorldInverse:view};
 const a=old.evaluate(camera,{occlusion:false}),b=fast.evaluate(camera,{occlusion:false});
 check('visibility frame '+frame,()=>deep(b,a));
 if(frame%13===0)check('invalid planes '+frame,()=>eq(b.culledIds.length,0));
}
check('one preparation per fresh frame',()=>{eq(preparations,100);eq(queries,legacyCalls);eq(queries,23200);});
old.dispose();fast.dispose();
// Focused host regression using the actual bridge builder source fragment.
const start=bridge.indexOf('const V87_POSTFX_TEMPLATE =');
const end=bridge.indexOf('function runV87PostFxPlan()',start);
assert.ok(start>=0&&end>start,'host builder source boundaries');
const makeInput=new Function('wire','H','num','clamp',bridge.slice(start,end)+'\nreturn buildV87PostFxInput();');
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:0;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
for(const isMobile of [true,false]){
 const cache=Post.createPostFXPlanCache();
 for(const cap of [0,1,25,50,75,100]){
  const input=makeInput({cap:{effectiveCap:cap},v87:{lastPostfx:null}},{isMobile},num,clamp);
  check('host cap '+cap+' mobile='+isMobile,()=>{eq(input.cap,cap);const r=Post.planPostFX(input);eq(r.ok,true);if(cap===0)eq(r.selection.every(x=>x.off),true);});
  check('cache parity '+cap+' mobile='+isMobile,()=>{
   const r=cache.plan(input);deep(r,Post.planPostFX(input));eq(cache.plan(JSON.parse(JSON.stringify(input))),r);
   const changed=JSON.parse(JSON.stringify(input));changed.budgetUs=0;
   deep(cache.plan(changed),Post.planPostFX(changed));
   cache.clear();const restored=cache.plan(input);deep(restored,r);assert.notEqual(restored,r);
  });
 }
}
console.log('ASTRA graphics host QA '+pass+' PASS / '+fail+' FAIL; '+queries+' visibility queries, '+preparations+' preparations');
if(fail)throw Error('Graphics host policy regression unresolved');
