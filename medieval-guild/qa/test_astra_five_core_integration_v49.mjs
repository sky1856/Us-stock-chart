// Cross-PR integration rehearsal. Requires ASTRA #501/#502 sources in same tree.
// Not a GPU/pixel test or live DarkChoco integration.
import {createRequire} from 'node:module';
import {createShaderPatchRegistry} from '../src/dungeon/astra_shader_patch_registry_v49.js';
import {createLifecycleCore} from '../src/dungeon/astra_lifecycle_core_v49.js';
import {traceProjectile,createTargetGenerations,createProjectileLedger} from '../src/dungeon/astra_physics_ccd_v49.js';
import {createResourceCore,estimateTextureBytes} from '../src/dungeon/astra_resource_core_v49.js';
import {createAdaptiveQuality,createFixedStepPlanner} from '../src/dungeon/astra_performance_core_v49.js';
const require=createRequire(import.meta.url);
const THREE=require('../tools/darkchoco-v4/vendor/three.min.js');
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
for(const failFrame of [-1,12]){
 const resources=createResourceCore({gpuBudget:64,cpuBudget:64}),registry=createShaderPatchRegistry(THREE);
 const quality=createAdaptiveQuality({window:8,downWindows:1,cooldownFrames:0});
 const fixed=createFixedStepPlanner(),life=createLifecycleCore(),events=[];
 const tex=new THREE.DataTexture(new Uint8Array(16),2,2),mat=new THREE.MeshStandardMaterial();
 let textureDisposals=0,materialDisposals=0,lease,patch,hitCount=0,renderCount=0,physicsCount=0,independentCount=0;
 tex.addEventListener('dispose',()=>textureDisposals++);mat.addEventListener('dispose',()=>materialDisposals++);
 const generations=createTargetGenerations(1),generation=generations.allocate(0),ledger=createProjectileLedger();
 const original=mat.onBeforeCompile;
 life.register({id:'render',deps:['assets','physics'],init(){
   events.push('init:render');lease=resources.acquire('texture');mat.map=lease.resource;
   patch=registry.register(mat,{id:'demo',programKey:'demo-v1',apply(s){s.uniforms.demo={value:1};}});
 },update(){renderCount++;quality.sample(22);},dispose(){
   events.push('dispose:render');patch.release();mat.map=null;mat.dispose();lease.release();
 }});
 life.register({id:'physics',deps:['assets'],init(){events.push('init:physics');},update(dt){
   physicsCount++;if(physicsCount===failFrame)throw Error('injected physics failure');
   for(let i=0;i<fixed.advance(dt).steps;i++){
     const r=traceProjectile({p0:[-2,1,0],p1:[2,1,0],radius:.1,targets:[{slot:0,generation,a:[0,0,-2],b:[0,2,-2],delta:[0,0,4],radius:.25}],ledger});
     for(const h of r.hits)if(generations.isCurrent(h.slot,h.generation)&&ledger.record(h.slot,h.generation))hitCount++;
   }
 },dispose(){events.push('dispose:physics');ledger.clear();}});
 life.register({id:'assets',init(){
   events.push('init:assets');const a=resources.admit({id:'texture',resource:tex,gpuBytes:estimateTextureBytes({width:2,height:2}),cpuBytes:16,dispose:t=>t.dispose()});
   if(!a.ok)throw Error(a.reason);a.lease.release();
 },update(){},dispose(){events.push('dispose:assets');if(!resources.close().complete)throw Error('outstanding lease');}});
 life.register({id:'independent',init(){},update(){independentCount++;},dispose(){}});
 life.start();
 check('init order',events.join()==='init:assets,init:physics,init:render');
 check('actual material holds lease',mat.map===tex&&resources.inspect().entries[0].refs===1);
 check('live texture cannot evict',!resources.evict('texture'));
 const shader={uniforms:{}};mat.onBeforeCompile(shader);check('patch applied',shader.uniforms.demo.value===1);
 for(let i=0;i<24;i++)life.update(1/60);
 check('single damage per generation',hitCount===1);
 check('independent module continues',independentCount===24);
 check('dependency failure gates render',renderCount===(failFrame<0?24:failFrame-1));
 check('quality decision',quality.inspect().level>0);
 const result=life.stop();
 check('reverse release',events.slice(-3).join()==='dispose:render,dispose:physics,dispose:assets');
 check('texture detached first',mat.map===null&&textureDisposals===1&&materialDisposals===1);
 check('hooks restored',mat.onBeforeCompile===original&&registry.stats().patches===0);
 check('accounting empty',resources.inspect().gpuBytes===0&&resources.inspect().cpuBytes===0);
 check('shutdown idempotent',life.stop()===result&&textureDisposals===1);
}
console.log('ASTRA five-core integration QA '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('integration QA failed');
