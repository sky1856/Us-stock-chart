// node --expose-gc qa/test_dark_salt_pilot_soak_v1.mjs [cycles] [minimum seconds]
import assert from 'node:assert/strict';
import {createDarkSaltPilot} from '../src/dungeon/dark_salt_engine_pilot_v1.mjs';
import {createDarkSaltEngine} from '../src/dungeon/dark_salt_engine_integration_v1.mjs';
const cycles=Number(process.argv[2]??1000),seconds=Number(process.argv[3]??0);
assert(Number.isSafeInteger(cycles)&&cycles>0&&Number.isFinite(seconds)&&seconds>=0);
const build='a'.repeat(40),ids=['astra_lifecycle_core_v49','astra_resource_core_v49','astra_frame_work_scheduler_v49'];
async function cycle(i){
 const faultId=ids[i%4]??null;
 const p=createDarkSaltPilot({build,requested:ids,faultId});
 const mod=p.manifest.modules[i%3];
 const t=p.host.begin({id:mod.id,version:mod.version,build,scope:'isolated'});
 assert(t.stage()&&t.rollback()&&!p.inspect().pending);
 const engine=createDarkSaltEngine(p.manifest,p.host);
 const a=await engine.run();
 for(const row of a.rows)assert.equal(row.status,row.id===faultId?'failed-rolled-back':'applied-isolated');
 const b=await engine.run();
 for(const row of b.rows)assert.equal(row.status,row.id===faultId?'hold':'already-applied');
 assert.equal(p.inspect().active,faultId?2:3);
 assert(p.close()&&p.close()&&!p.inspect().pending&&p.inspect().active===0);
}
const start=performance.now(),samples=[];
let count=0,next=0;
do{
 await cycle(count++);
 if(count%500===0){
  await new Promise(resolve=>setImmediate(resolve));
  if(global.gc&&performance.now()>=next){
   global.gc();
   samples.push(process.memoryUsage().heapUsed);
   next=performance.now()+5000;
  }
 }
}while(count<cycles||performance.now()-start<seconds*1000);
if(global.gc){global.gc();samples.push(process.memoryUsage().heapUsed);}
console.log(JSON.stringify({count,elapsedMs:Math.round(performance.now()-start),postGcHeapBytes:samples}));
