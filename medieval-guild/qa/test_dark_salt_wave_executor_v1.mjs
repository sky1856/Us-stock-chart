import {createDarkSaltEngine} from '../src/dungeon/dark_salt_engine_integration_v1.mjs';
import {createIntegrationWaveExecutor} from '../src/dungeon/dark_salt_wave_executor_v1.mjs';
export async function runQA(){
 const build='1'.repeat(40);
 const m=(id,dependsOn=[])=>({id,version:'1.0.0',layer:1,dependsOn,conflicts:[],capabilities:[],hostApi:'host_api',apiVersion:'1.0.0',approved:true,defaultOff:false,requiresDevice:false});
 const manifest={build,id:'pilot_manifest',modules:[m('child',['base']),m('base'),m('peer')]};
 const partitions=['base','peer','child'].map(id=>({id,domain:'domain_'+id,locks:['lock_'+id]}));
 function fixture(o={}){
  const installed=new Map(),events=[];let active=0,peak=0,settled=0;
  const host={parallelIsolation:o.serial?undefined:'independent-staging-v1',inventory:()=>({build,scope:'isolated',installed:[...installed].map(([id,version])=>({id,version})),apis:[{id:'host_api',version:'1.0.0'}],capabilities:[],requested:o.requested??['base','peer','child']}),
   async begin(r){events.push('begin:'+r.id);if(o.beginFail===r.id)throw Error('begin fail');
    return {async stage(){events.push('stage:'+r.id);active++;peak=Math.max(peak,active);await Promise.resolve();active--;if(o.emptyError===r.id)throw '';if(o.stageFail===r.id)return false;return true;},
     async verify(){await Promise.resolve();events.push('verify:'+r.id);settled++;return {build,manifestId:r.id,records:[{id:'regression',build,target:'isolated',scenario:'module-regression',source:'host',status:o.verifyFail===r.id?'fail':'pass',reference:'probe:'+r.id}]}},
     async commit(){events.push('commit:'+r.id);installed.set(r.id,r.version);if(o.extra===r.id)installed.set('intruder','1.0.0');return o.commitFail!==r.id;},
     async rollback(){events.push('rollback:'+r.id);if(o.rollbackFail===r.id)return false;installed.delete(r.id);if(o.cleanExtra)installed.delete('intruder');return true;}};
   }};
  return {host,events,installed,peak:()=>peak,settled:()=>settled};
 }
 let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
 async function run(o={},parts=partitions){const f=fixture(o),e=createIntegrationWaveExecutor(manifest,f.host,{partitions:parts}),a=e.run();check('single flight',a===e.run());const r=await a;check('terminal cached',await e.run()===r);return {...f,r};}
 let f=await run();check('parallel preparations overlap',f.peak()===2);check('barrier all verified',f.events.indexOf('commit:base')>f.events.indexOf('verify:peer')&&f.events.indexOf('commit:base')>f.events.indexOf('verify:base'));check('dependency after commit',f.events.indexOf('begin:child')>f.events.indexOf('commit:base'));check('all committed',f.r.status==='applied-isolated'&&f.installed.size===3);check('no authorization',!f.r.hostIsolationVerified&&!f.r.authorized&&!f.r.productionApplied);
 f=await run({serial:true});check('default serial',f.peak()===1&&f.r.parallelMode==='serial');
 f=await run({},[{id:'base',domain:'domain_base',locks:['shared_lock']},{id:'peer',domain:'domain_peer',locks:['shared_lock']}]);check('shared lock serial',f.peak()===1);
 for(const o of [{stageFail:'base'},{verifyFail:'base'},{commitFail:'peer'},{extra:'base',cleanExtra:true}]){
  f=await run(o);check('failure wave rollback',f.r.status==='replan-required'&&f.installed.size===0);check('no child after failure',!f.events.includes('begin:child'));check('reverse cleanup',f.events.indexOf('rollback:peer')<f.events.indexOf('rollback:base'));check('all preparations settled before rollback',f.events.indexOf('rollback:peer')>f.events.indexOf('verify:peer'));
 }
 f=await run({emptyError:'base'});check('empty exception aborts before commit',f.r.status==='replan-required'&&!f.events.some(x=>x.startsWith('commit:')));
 f=await run({verifyFail:'base',rollbackFail:'peer'});check('rollback failure hold',f.r.status==='cleanup-hold'&&!f.events.includes('begin:child'));
 f=await run({beginFail:'base'});check('unknown begin cleanup hold',f.r.status==='cleanup-hold'&&!f.events.includes('begin:child'));
 f=await run({extra:'base'});check('extra inventory quarantined',f.r.status==='cleanup-hold'&&f.installed.has('intruder'));
 f=await run({requested:[]});check('empty no work',f.r.status==='no-work'&&!f.events.length);
 {const f=fixture();const bad={...manifest,modules:manifest.modules.map(x=>x.id==='base'?{...x,defaultOff:true}:x)};const r=await createIntegrationWaveExecutor(bad,f.host,{partitions}).run();check('default off not applied',!f.events.includes('begin:base')&&!f.events.includes('begin:child')&&r.status==='partial-or-held');}
 {const f=fixture();let calls=0;const read=f.host.inventory;f.host.inventory=()=>{const x=read();if(++calls===2)x.apis=[];return x};const r=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();check('policy drift stops before writes',r.status==='execution-hold'&&!f.events.length);}
 {const f=fixture();const copy={...manifest,modules:manifest.modules.map(x=>({...x,dependsOn:[...x.dependsOn]}))};const e=createIntegrationWaveExecutor(copy,f.host,{partitions});copy.modules[0].dependsOn.length=0;const r=await e.run();check('snapshot preserves dependency',r.status==='applied-isolated'&&f.events.indexOf('begin:child')>f.events.indexOf('commit:base'));}
 f=await run({commitFail:'peer'});check('commit offender',f.r.rows.find(x=>x.id==='peer').failure.stage==='commit');check('peer collateral',f.r.rows.find(x=>x.id==='base').failure.stage==='wave-aborted');
 f=await run({verifyFail:'base'});check('verify offender',f.r.rows.find(x=>x.id==='base').failure.stage==='verify');check('collateral clean',f.r.rows.find(x=>x.id==='peer').failure.rollbackOk===true);
 f=await run({extra:'base'});check('confirm offender',f.r.rows.find(x=>x.id==='base').failure.stage==='confirm');check('quarantine all',f.r.rows.filter(x=>x.failure).every(x=>x.failure.rollbackOk===false));
 f=await run({emptyError:'base'});check('empty error normalized',f.r.rows.find(x=>x.id==='base').failure.reason==='empty exception');
 {const f=fixture();let reads=0;const read=f.host.inventory;f.host.inventory=()=>{const x=read();if(++reads===3)x.capabilities=['changed'];return x};const r=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();check('shared inventory fault',r.rows.filter(x=>x.failure).every(x=>x.failure.stage==='wave-inventory')&&r.status==='replan-required');}
 {
  const f=fixture(),a=createIntegrationWaveExecutor(manifest,f.host,{partitions}),b=createIntegrationWaveExecutor(manifest,f.host,{partitions});
  const rs=await Promise.all([a.run(),b.run()]);
  check('one owner same host',rs.filter(r=>r.status==='applied-isolated').length===1&&rs.filter(r=>r.incident?.stage==='host-busy').length===1);
  check('exactly three commits',f.events.filter(x=>x.startsWith('commit:')).length===3);
  const again=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  check('completed host sequential no work',again.status==='no-work'&&f.events.filter(x=>x.startsWith('commit:')).length===3);
 }
 for(const opts of [{commitFail:'peer'},{commitFail:'peer',rollbackFail:'peer'}]){
  const f=fixture(opts),a=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  const before=f.events.length,b=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  check('failed wave new executor held',b.status==='execution-hold'&&b.incident.stage==='host-reconciliation'&&f.events.length===before);
  check('first result preserves rollback classification',a.status===(opts.rollbackFail?'cleanup-hold':'replan-required'));
 }
 {
  const f=await run({commitFail:'peer',rollbackFail:'peer'}),b=f.r.rows.find(r=>r.id==='base').failure,p=f.r.rows.find(r=>r.id==='peer').failure,w=f.r.waves[0];
  check('mixed ack retained',b.rollbackAck===true&&p.rollbackAck===false&&p.rollbackError==='rollback not acknowledged');
  check('whole wave still quarantined',b.rollbackOk===false&&p.rollbackOk===false&&w.inventoryRestored===false);
  check('receipt list immutable',Object.isFrozen(w.rollbackReceipts)&&w.rollbackReceipts.every(Object.isFrozen));
 }
 {
  const f=await run({verifyFail:'base',rollbackFail:'peer'}),w=f.r.waves[0];
  check('readback true does not override failed ack',w.inventoryRestored===true&&f.r.status==='cleanup-hold'&&w.rollbackReceipts.find(r=>r.id==='peer').rollbackAck===false);
 }
 {
  const f=await run({beginFail:'base'}),b=f.r.rows.find(r=>r.id==='base').failure;
  check('unknown tx ack distinct',b.rollbackAck===null&&b.rollbackError==='rollback unavailable'&&f.r.status==='cleanup-hold');
 }
 {
  const f=fixture();let calls=0;const read=f.host.inventory;f.host.inventory=()=>{const x=read();if(++calls===2)x.apis=[];return x};
  const r=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  check('host incident no module fabrication',r.incident.stage==='execution-hold'&&r.incident.scope==='host'&&!r.incident.repairEligible&&!r.rows.some(x=>x.failure)&&!f.events.length);
  check('host incident immutable',Object.isFrozen(r.incident));
  const again=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();check('host drift not silently retried',again.incident.stage==='host-reconciliation'&&!f.events.length);
 }
 {
  const f=fixture(),s=createDarkSaltEngine(manifest,f.host),w=createIntegrationWaveExecutor(manifest,f.host,{partitions});
  const [a,b]=await Promise.all([s.run(),w.run()]);
  check('serial first excludes wave',a.rows.every(r=>r.status==='applied-isolated')&&b.incident.stage==='host-busy');
  check('serial first exact commits and no orphan',f.events.filter(x=>x.startsWith('commit:')).length===3&&f.installed.size===3&&!f.events.some(x=>x.startsWith('rollback:')));
  check('serial then wave no work',(await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run()).status==='no-work');
 }
 {
  const f=fixture(),s=createDarkSaltEngine(manifest,f.host),w=createIntegrationWaveExecutor(manifest,f.host,{partitions}),pending=w.run();
  await Promise.resolve();
  const [a,b]=await Promise.allSettled([pending,s.run()]);
  check('wave first excludes serial',a.status==='fulfilled'&&a.value.status==='applied-isolated'&&b.status==='rejected');
  check('wave first exact commits and no orphan',f.events.filter(x=>x.startsWith('commit:')).length===3&&f.installed.size===3&&!f.events.some(x=>x.startsWith('rollback:')));
  check('wave then serial idempotent',(await s.run()).rows.every(r=>r.status==='already-applied'));
 }
 {
  const f=fixture({verifyFail:'base'}),s=createDarkSaltEngine(manifest,f.host),r=await s.run(),before=f.events.length;
  const w=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  check('serial failed module blocks wave',r.rows.find(x=>x.id==='base').status==='failed-rolled-back'&&w.incident.stage==='host-reconciliation'&&f.events.length===before);
 }
 for(const opts of [{commitFail:'peer'},{commitFail:'peer',rollbackFail:'peer'}]){
  const f=fixture(opts),w=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run(),before=f.events.length;
  const r=await createDarkSaltEngine(manifest,f.host).run();
  check('wave failure blocks serial',(w.status==='replan-required'||w.status==='cleanup-hold')&&r.rows.every(x=>x.status==='hold')&&f.events.length===before);
 }
 {
  const a=fixture(),b=fixture(),r=await Promise.all([createDarkSaltEngine(manifest,a.host).run(),createIntegrationWaveExecutor(manifest,b.host,{partitions}).run()]);
  check('distinct host objects independent',r[0].rows.every(x=>x.status==='applied-isolated')&&r[1].status==='applied-isolated');
 }
 return n;
}
console.log('Dark Salt wave executor QA: '+await runQA()+' PASS');
