// Cross-PR #504 real source / Three.js r147 object contract regression.
// Requires CHOCO #504 source in the same tree. Not WebGL pixel QA.
import {createRequire} from 'node:module';
import {createSceneStateOwnership,atmosphereTargets} from '../src/dungeon/astra_scene_state_ownership_v49.js';
import {createPhaseAtmosphere} from '../src/dungeon/darkchoco_shafts_ripples_phasesky_v49.js';
const require=createRequire(import.meta.url);
const THREE=require('../tools/darkchoco-v4/vendor/three.min.js');
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
for(const order of [['A','B'],['B','A']]){
 const fog=new THREE.FogExp2(0x334455,.015),sky=new THREE.Color(0x123456),light=new THREE.DirectionalLight(0xffeedd,1.2);
 const snapshot=()=>[fog.color.r,fog.color.g,fog.color.b,fog.density,sky.r,sky.g,sky.b,light.color.r,light.color.g,light.color.b,light.intensity];
 const original=snapshot(),same=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<1e-12);
 const reg=createSceneStateOwnership(),targets=atmosphereTargets({fog,sky,keyLight:light});
 const A=createPhaseAtmosphere(THREE),B=createPhaseAtmosphere(THREE);
 const managers={A,B};
 const first=reg.claim(order[0],targets);check('first claim',first.ok);
 managers[order[0]].attach({fog,sky,keyLight:light});managers[order[0]].snap('enrage');
 const active=snapshot();check('effect changed',!same(active,original));
 const second=reg.claim(order[1],targets);check('second blocked',!second.ok&&same(active,snapshot()));
 check('release first with real detach',first.handle.release(()=>managers[order[0]].detach()===true).ok);
 check('exact original restoration',same(snapshot(),original));
 const handoff=reg.claim(order[1],targets);check('handoff succeeds',handoff.ok);
 managers[order[1]].attach({fog,sky,keyLight:light});managers[order[1]].snap('phase2');
 const active2=snapshot();
 check('old handle cannot restore over new',first.handle.release(()=>{managers[order[0]].restore();return true;}).alreadyReleased&&same(active2,snapshot()));
 check('release second',handoff.handle.release(()=>managers[order[1]].detach()===true).ok&&same(snapshot(),original));
 A.dispose();B.dispose();check('no resurrection on dispose',same(snapshot(),original)&&reg.close().complete);
}
console.log('ASTRA CHOCO #504 state regression '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('QA failed');
