import * as integration from '../src/dungeon/dark_salt_engine_integration_v1.mjs';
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
 {
 const f=fixture(),e=createIntegrationWaveExecutor(manifest,f.host,{partitions});
 check('cancel before run no action',e.cancel()===false&&e.drain()===null);
 const pending=e.run();check('queued cancel accepted',e.cancel()===true&&!e.cancel());
 const r=await pending;await e.drain();
 check('queued cancel no host writes',r.stopKind==='cancel'&&!r.drainRequired&&f.events.length===0&&e.inspect().phase==='settled');
 check('queued cancel does not quarantine untouched host',(await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run()).status==='applied-isolated');
 }
 function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
 {
 const f=fixture(),started=deferred(),gate=deferred(),begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r);if(r.id==='base'){const stage=tx.stage;tx.stage=async()=>{started.resolve();await gate.promise;return stage();};}return tx;};
 const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:10}),p=e.run();await started.promise;
 const r=await p;
 check('deadline returns hold before late stage',r.status==='execution-hold'&&r.stopKind==='timeout'&&r.completionUnknown&&r.drainRequired&&!r.authorized);
 check('pending lease retained',e.inspect().phase==='draining'&&!f.events.some(x=>x.startsWith('commit:')||x.startsWith('rollback:')));
 check('concurrent wave still blocked',(await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run()).incident.stage==='host-busy');
 const other=await Promise.allSettled([createDarkSaltEngine(manifest,f.host).run()]);check('concurrent serial still blocked',other[0].status==='rejected');
 gate.resolve();const late=await e.drain();
 check('late stage no verify or commit',!f.events.includes('verify:base')&&!f.events.some(x=>x.startsWith('commit:')));
 check('drain reports actual rollback',late.status==='replan-required'&&f.installed.size===0&&f.events.includes('rollback:base'));
 check('late drain cannot change public result',await e.run()===r&&Object.isFrozen(r)&&e.inspect().phase==='settled');
 check('after drain host remains hold',(await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run()).incident.stage==='host-reconciliation');
 }
 {
 const f=fixture(),started=deferred(),gate=deferred(),begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r);if(r.id==='base'){const commit=tx.commit;tx.commit=async()=>{started.resolve();await gate.promise;return commit();};}return tx;};
 const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:null}),p=e.run();await started.promise;check('inflight cancel accepted',e.cancel());const r=await p;
 check('cancel does not rollback pending commit',r.stopKind==='cancel'&&!f.events.some(x=>x.startsWith('rollback:')));
 gate.resolve();const late=await e.drain();
 check('late commit compensated before release',f.events.includes('commit:base')&&f.events.includes('rollback:base')&&f.installed.size===0&&late.status==='replan-required');
 check('no subsequent commit after cancel',!f.events.includes('commit:peer')&&!f.events.includes('begin:child'));
 check('late result not success',await e.run()===r&&!e.cancel());
 }
 {
 const f=fixture(),started=deferred(),gate=deferred(),begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r);if(r.id==='base')tx.verify=async()=>{started.resolve();return gate.promise;};return tx;};
 const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:null}),p=e.run();await started.promise;e.cancel();await p;gate.reject(Error('late rejection'));const r=await e.drain();
 check('late rejection observed and rollback follows',r.status==='replan-required'&&f.events.includes('rollback:base')&&!f.events.some(x=>x.startsWith('commit:')));
 }
 for(const timeoutMs of [0,-1,1.5,Infinity,3600001]){let rejected=false;try{createIntegrationWaveExecutor(manifest,fixture().host,{partitions,timeoutMs})}catch{rejected=true}check('invalid timeout rejected',rejected);}
 {
 const f=fixture(),e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:30000});
 const r=await e.run();check('normal run terminal unchanged',r.status==='applied-isolated'&&e.inspect().phase==='settled'&&!e.cancel()&&await e.drain()===r);
 }
 {
 const f=fixture(),begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r);if(r.id==='base')tx.stage=()=>{const until=Date.now()+30;while(Date.now()<until){}return true;};return tx;};
 const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:5}),r=await e.run(),drain=await e.drain();
 check('sync blocked deadline detected',r.stopKind==='timeout'&&r.status==='execution-hold');
 check('sync blocked no subsequent commit',!f.events.some(x=>x.startsWith('commit:'))&&f.installed.size===0);
 check('sync drain correlation',r.attemptId===drain.attemptId&&r.attemptId===e.inspect().attemptId);
 }
 {
 let tick=0;const f=fixture(),begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r);if(r.id==='base')tx.stage=async()=>{for(let i=0;i<20;i++){await Promise.resolve();tick++;}return true;};return tx;};
 const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:5,now:()=>tick}),r=await e.run();await e.drain();
 check('microtask starvation deadline',r.stopKind==='timeout'&&!f.events.some(x=>x.startsWith('commit:')));
 }
 {
 let tick=0;const f=fixture(),read=f.host.inventory;
 f.host.inventory=()=>{const v=read();if(f.installed.has('base'))tick=20;return v;};
 const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:5,now:()=>tick}),r=await e.run(),drain=await e.drain();
 check('confirm boundary timeout',r.stopKind==='timeout'&&drain.status==='replan-required'&&f.installed.size===0);
 check('confirm timeout no subsequent commit',!f.events.includes('commit:peer')&&!f.events.includes('begin:child'));
 }
 {
 let tick=0;const f=fixture(),e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:5,now:()=>tick});
 const p=e.run();tick=10;const r=await p;await e.drain();
 check('untouched timeout nonsticky',r.status==='stopped-before-start'&&!r.hostTouched&&r.incident===null&&!f.events.length);
 const e2=createIntegrationWaveExecutor(manifest,f.host,{partitions});const r2=await e2.run();
 check('new host attempt eligible and distinct',r2.status==='applied-isolated'&&r2.attemptId!==r.attemptId);
 }
 {
 const f=fixture(),e=createIntegrationWaveExecutor(manifest,f.host,{partitions});
 const p=e.run();e.cancel();const r=await p,drain=await e.drain();
 check('untouched cancel nonsticky',r.status==='stopped-before-start'&&!r.hostTouched&&r.incident===null&&!r.drainRequired&&r.attemptId===drain.attemptId);
 }
 {
 let tick=10;const f=fixture(),begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r);tick=9;return tx;};
 const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,timeoutMs:5,now:()=>tick}),r=await e.run();await e.drain();
 check('clock regression fail closed',r.stopKind==='timeout'&&r.error==='execution clock invalid'&&!f.events.some(x=>x.startsWith('commit:')));
 }
 {
 const f=fixture(),e=createIntegrationWaveExecutor(manifest,f.host,{partitions,now:()=>NaN});
 const r=await e.run();await e.drain();check('invalid clock before host blocked',r.status==='stopped-before-start'&&!r.hostTouched&&!f.events.length);
 }
 {
  const f=fixture();let nested,first=true;
  const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,now(){
   if(first){first=false;nested=e.run();}
   return 0;
  }});
  const outer=e.run();
  check('initial clock reentry shares promise',outer===nested);
  const r=await outer;
  check('initial clock one execution',r.status==='applied-isolated'&&f.events.filter(x=>x.startsWith('commit:')).length===3);
  check('initial clock one drain',r===await e.drain());
 }
 {
  const f=fixture();let accepted;
  const e=createIntegrationWaveExecutor(manifest,f.host,{partitions,now(){
   if(accepted===undefined)accepted=e.cancel();
   return 0;
  }});
  const r=await e.run();
  check('cancel inside initial clock',accepted&&r.status==='stopped-before-start'&&!r.hostTouched);
  check('initial clock cancellation clean',r===await e.drain()&&!f.events.length);
 }
 const bind=integration.registerIntegrationHostAlias;
 {
  const f=fixture(),a={...f.host},b={...f.host},other=fixture();
  check('register host alias',bind(f.host,a)===a&&bind(a,b)===b);
  check('registration is idempotent',bind(f.host,b)===b);
  const started=deferred(),gate=deferred(),read=a.inventory;
  a.inventory=async()=>{started.resolve();await gate.promise;return read();};
  const e=createIntegrationWaveExecutor(manifest,a,{partitions,timeoutMs:null});
  const pending=e.run();await started.promise;
  const blocked=async host=>(await createIntegrationWaveExecutor(manifest,host,{partitions}).run()).incident?.stage;
  check('alias blocks original',await blocked(f.host)==='host-busy');
  check('alias blocks sibling',await blocked(b)==='host-busy');
  const serial=createDarkSaltEngine(manifest,b);
  const busy=await Promise.allSettled([serial.plan(),serial.run()]);
  check('serial plan and run excluded',busy.every(x=>x.status==='rejected'&&x.reason.message==='integration busy'));
  check('independent workspace proceeds',(await createIntegrationWaveExecutor(manifest,other.host,{partitions}).run()).status==='applied-isolated');
  check('active alias cancellation accepted',e.cancel()&&(await pending).drainRequired);
  const late=bind(b,{...f.host});
  check('new alias during drain excluded',await blocked(late)==='host-busy');
  gate.resolve();await e.drain();
  check('drained owner held',await blocked(f.host)==='host-reconciliation');
  check('late alias inherits hold',await blocked(late)==='host-reconciliation'&&serial.diagnostics().fatal);
  let refused=false;
  try{bind(other.host,b);}catch{refused=true;}
  check('cannot rebind quarantined alias',refused&&await blocked(b)==='host-reconciliation');
  check('no writes during cancellation',!f.events.length);
 }
 {
  const f=fixture(),alias=bind(f.host,{...f.host});
  const serial=createDarkSaltEngine(manifest,alias).run();
  const wave=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  check('serial alias blocks original wave',wave.incident?.stage==='host-busy');
  await serial;
  check('clean release across wrappers',(await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run()).status==='no-work');
  let refused=false;
  try{bind(fixture().host,alias);}catch{refused=true;}
  check('retained serial guard cannot split',refused);
 }
 {
  const f=fixture({stageFail:'base'});
  await createDarkSaltEngine(manifest,f.host).run();
  const late=bind(f.host,{...f.host});
  const r=await createIntegrationWaveExecutor(manifest,late,{partitions}).run();
  check('serial failed module inherited by new alias',r.incident?.stage==='host-reconciliation');
  for(const bad of [null,42,{}, {inventory(){}}]){
   let rejected=false;try{bind(f.host,bad);}catch{rejected=true;}
   check('reject invalid alias',rejected);
  }
 }
 // A transaction accessor can cancel after contract validation, before dispatch.
 for(const method of ['stage','verify','commit']){
  for(const mode of ['cancel','timeout']){
   const f=fixture(),begin=f.host.begin;
   let tick=0,receiver=null,triggered=false;
   const options={partitions,timeoutMs:30000,now:()=>tick};
   f.host.begin=async request=>{
    const tx=await begin(request);
    if(request.id==='base'){
     const fn=tx[method];let reads=0;
     Object.defineProperty(tx,method,{get(){
      if(++reads===2){
       triggered=true;
       if(mode==='cancel')executor.cancel();else tick=30000;
      }
      return fn;
     }});
     const rollback=tx.rollback;
     tx.rollback=function(){receiver=this;return rollback.call(this);};
    }
    return tx;
   };
   const executor=createIntegrationWaveExecutor(manifest,f.host,options);
   const result=await executor.run(),drained=await executor.drain();
   check(method+' '+mode+' observed',triggered&&result.stopKind===mode);
   check(method+' '+mode+' skips dispatch',!f.events.includes(method+':base'));
   check('no later commits',!f.events.some(x=>x.startsWith('commit:')));
   check('both transactions cleaned',receiver?.rollback&&drained.status==='replan-required'&&
     f.events.filter(x=>x.startsWith('rollback:')).join(',')==='rollback:peer,rollback:base');
   check('no dependent work',!f.events.includes('begin:child')&&!f.installed.size);
  }
 }
 for(const mode of ['cancel','timeout']){
  for(const fail of [false,true]){
   const f=fixture({rollbackFail:fail?'base':null}),begin=f.host.begin;
   let tick=0;
   let executor;
   f.host.begin=request=>{
    const tx=begin(request);
    if(mode==='cancel')executor.cancel();else tick=30000;
    return tx;
   };
   executor=createIntegrationWaveExecutor(manifest,f.host,{partitions,now:()=>tick});
   const result=await executor.run(),drained=await executor.drain();
   check('stop during begin',result.stopKind===mode&&result.drainRequired);
   check('only first transaction opened and cleaned',f.events.join(',')==='begin:base,rollback:base');
   check('unstarted peer does not mask cleanup',drained.status===(fail?'cleanup-hold':'replan-required'));
   const [base,peer]=drained.waves[0].rollbackReceipts;
   check('first acknowledgement preserved',base.beginAttempted===true&&base.rollbackAck===!fail);
   check('peer requires no rollback',peer.beginAttempted===false&&peer.rollbackAck===null&&peer.rollbackError===null);
   const row=drained.rows.find(x=>x.id==='peer');
   check('peer remains held',row.status==='hold'&&row.reason==='not-started'&&!row.failure);
   const retry=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
   check('stop retains reconciliation hold',retry.incident?.stage==='host-reconciliation');
  }
 }
 {
  const f=fixture({verifyFail:'peer'}),begin=f.host.begin;
  f.host.begin=async request=>{
   const tx=await begin(request),rollback=tx.rollback;
   let reads=0;
   Object.defineProperty(tx,'rollback',{get(){
    if(++reads>2)throw Error('duplicate rollback lookup');
    return function(){return this===tx&&rollback.call(this);};
   }});
   return tx;
  };
  const r=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  check('rollback lookup once per cleanup with receiver',r.status==='replan-required'&&
    f.events.slice(-2).join(',')==='rollback:peer,rollback:base');
 }
 // The first wave commits. A later cleanup can invalidate that snapshot.
 for(const mode of ['clean','missing','unreadable','policy']){
  const f=fixture(),begin=f.host.begin,read=f.host.inventory;
  let executor,restoring=false;
  f.host.inventory=()=>{
   if(restoring&&mode==='unreadable')throw Error('readback unavailable');
   const state=read();
   if(restoring&&mode==='policy')state.capabilities=['changed'];
   return state;
  };
  f.host.begin=async request=>{
   const tx=await begin(request);
   if(request.id==='child'){
    const commit=tx.commit,rollback=tx.rollback;
    tx.commit=async()=>{await commit();executor.cancel();return true;};
    tx.rollback=async()=>{
     await rollback();restoring=true;
     if(mode==='missing')f.installed.delete('base');
     return true;
    };
   }
   return tx;
  };
  executor=createIntegrationWaveExecutor(manifest,f.host,{partitions});
  const stopped=await executor.run(),result=await executor.drain();
  const prior=result.rows.filter(r=>r.id!=='child');
  check('partial cancellation needs drain',stopped.stopKind==='cancel'&&stopped.drainRequired);
  check('historical commit retained',result.waves[0].status==='committed-isolated');
  check('rollback limited to child',f.events.filter(x=>x.startsWith('rollback:')).join()==='rollback:child');
  if(mode==='clean'){
   check('confirmed previous wave remains applied',prior.every(r=>r.status==='applied-isolated')&&result.status==='replan-required');
  }else{
   check('invalidated snapshot cannot claim applied',prior.every(r=>r.status==='hold'&&r.reason==='inventory-unconfirmed'&&!r.failure));
   check('cleanup incident retained',result.status==='cleanup-hold'&&result.incident?.stage==='rollback-inventory');
   check('cancellation and readback errors distinct',result.error==='execution cancelled'&&
    result.incident.reason===(mode==='unreadable'?'readback unavailable':'inventory or policy drift'));
   check('ack is not proof of restoration',result.waves[1].rollbackReceipts[0].rollbackAck&&
    result.waves[1].inventoryRestored===false);
  }
 }
 {
  const f=fixture(),read=f.host.inventory;
  let confirmed=false;
  f.host.inventory=()=>{
   if(confirmed)throw Error('between waves');
   if(f.installed.size===2)confirmed=true;
   return read();
  };
  const result=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  check('between waves invalidation',result.rows.every(r=>r.status==='hold')&&!f.events.includes('begin:child'));
  check('between waves history retained',result.waves.length===1&&result.incident.reason==='between waves');
 }
 {
  const f=fixture({verifyFail:'child'}),begin=f.host.begin;
  f.installed.set('base','1.0.0');
  f.host.begin=async request=>{
   const tx=await begin(request);
   if(request.id==='child'){
    const rollback=tx.rollback;
    tx.rollback=()=>{f.installed.delete('base');return rollback();};
   }
   return tx;
  };
  const result=await createIntegrationWaveExecutor(manifest,f.host,{partitions}).run();
  check('pre-existing module not opened',!f.events.includes('begin:base'));
  check('pre-existing state also unconfirmed',result.rows.find(r=>r.id==='base').reason==='inventory-unconfirmed');
  check('original verification error retained',result.error==='regression not passed'&&result.incident?.stage==='rollback-inventory');
 }
 return n;
}
console.log('Dark Salt wave executor QA: '+await runQA()+' PASS');
