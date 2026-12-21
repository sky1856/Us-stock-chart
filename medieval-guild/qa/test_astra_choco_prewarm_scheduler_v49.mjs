// Requires CHOCO #476 source in same tree. Renderer.compile is a mock, not WebGL.
import {createRequire} from 'node:module';
import {createFrameWorkScheduler} from '../src/dungeon/astra_frame_work_scheduler_v49.js';
import {createShaderPrewarm} from '../src/dungeon/darkchoco_weather_aura_prewarm_v49.js';
const require=createRequire(import.meta.url);
const THREE=require('../tools/darkchoco-v4/vendor/three.min.js');
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
for(const failCompile of [false,true]){
 let t=0,compiles=0,chunk=0,ready=0;
 const s=createFrameWorkScheduler({now:()=>t,maxSliceMs:1,maxSlices:4});
 const pre=createShaderPrewarm(THREE,{compile(){t+=.6;compiles++;if(failCompile&&compiles===2)throw Error('mock compile error');}},{now:()=>t,maxJobsPerFrame:1});
 const materials=Array.from({length:3},()=>new THREE.MeshStandardMaterial());
 for(let i=0;i<3;i++)pre.enqueueMaterial('m'+i,materials[i],{costMs:.6});
 s.submit({id:'prewarm',estimateMs:.6,run(){
  const report=pre.tickFrame();
  if(pre.getStats().errors>0)throw Error('prewarm failed');
  return {done:report.complete,nextEstimateMs:.6};
 }});
 s.submit({id:'chunk',estimateMs:.5,run(){t+=.5;chunk++;return {done:chunk===3,nextEstimateMs:.5};}});
 s.submit({id:'ready',deps:['prewarm','chunk'],estimateMs:.1,run(){ready++;return {done:true};}});
 for(let i=0;i<5;i++){const r=s.runFrame({budgetMs:1.2});check('shared synthetic budget '+i,r.elapsedMs<=1.2+1e-9&&!r.clockError);}
 const j=id=>s.inspect().jobs.find(r=>r.id===id);
 check('independent chunks finished',chunk===3&&j('chunk').state==='done');
 check('compile count',compiles===(failCompile?2:3));
 check('dependent ready gate',ready===(failCompile?0:1)&&j('ready').state===(failCompile?'blocked':'done'));
 check('compile failure propagated',j('prewarm').state===(failCompile?'failed':'done'));
 check('prewarm queue disposition',pre.pending()===(failCompile?1:0));
 pre.dispose();for(const mat of materials)mat.dispose();s.close();
}
console.log('ASTRA CHOCO prewarm orchestration QA '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('QA failed');
