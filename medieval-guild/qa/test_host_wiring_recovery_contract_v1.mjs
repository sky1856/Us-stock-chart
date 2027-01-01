import assert from 'node:assert';
import {BLOCK_META,createContract,createState,applyEvent,recoveryPlan,disposePlan,wiringReport,serialize,restore,digestOf} from '../modules/host_wiring_recovery_contract_v1.js';
let n=0; const t=(name,fn)=>{fn();n++;};
const mods=[
 {id:'core',version:'1.0.0',kind:'pure',required:true,timeoutMs:1000,deps:[]},
 {id:'render-adapter',version:'1.0.0',kind:'lifecycle',required:true,timeoutMs:2000,deps:['core']},
 {id:'audio',version:'1.0.0',kind:'lifecycle',required:false,timeoutMs:500,deps:['core']},
 {id:'game',version:'1.0.0',kind:'lifecycle',required:true,timeoutMs:2000,deps:['render-adapter','audio']},
];
const mk=()=>{const c=createContract({headSha:'ea527ae',catalogDigest:'cat:1',modules:mods});assert.equal(c.ok,true);return c;};
const begin=(st,c,g=1)=>applyEvent(st,{eventId:'begin'+g,type:'begin_wiring',generation:g,attemptToken:'attempt-token-'+g,headSha:c.headSha,catalogDigest:c.catalogDigest,contractDigest:c.contractDigest});
const res=(st,id,ok,extra={})=>applyEvent(st,{eventId:'r-'+id+'-'+st.revision,type:'module_result',generation:st.generation,attemptToken:st.attemptToken,moduleId:id,ok,durationMs:10,...(ok?{}:{reason:'boom'}),...extra});
const recover=(st,id,maxAttempts=2)=>applyEvent(st,{eventId:id,type:'request_recovery',maxAttempts,attemptToken:'attempt-token-rec-'+id});
const fillEvents=n=>Object.fromEntries(Array.from({length:n},(_,i)=>['fill'+i,'fnv1a:00000000:1']));

t('meta unverified',()=>{assert.equal(BLOCK_META.version,'1.1.0');assert.equal(BLOCK_META.verified,false);assert.equal(BLOCK_META.applied,false);assert.equal(BLOCK_META.mergeAllowed,false);});
t('contract topo order',()=>{const c=mk();assert.ok(c.order.indexOf('core')<c.order.indexOf('game'));});
t('cycle rejected',()=>{assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:[{id:'a',version:'1',kind:'pure',required:true,timeoutMs:1,deps:['b']},{id:'b',version:'1',kind:'pure',required:true,timeoutMs:1,deps:['a']}]}).ok,false);});
t('duplicate/missing dep rejected',()=>{assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:[mods[0],mods[0]]}).ok,false);
 assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:[{...mods[0],deps:['nope']}]}).ok,false);});
t('happy path ready + checkpoint + report',()=>{const c=mk();let st=createState(c);st=begin(st,c).state;
 for(const id of c.order) st=res(st,id,true).state;
 assert.equal(st.phase,'ready');
 const cp=applyEvent(st,{eventId:'cp1',type:'checkpoint',generation:1,attemptToken:st.attemptToken,digest:'d1',readbackDigest:'d1'});assert.equal(cp.ok,true);
 const rep=wiringReport(cp.state);assert.equal(rep.hasCheckpoint,true);assert.equal(rep.verified,false);assert.equal(rep.hostReadbackRequired,true);});
t('evidence mismatch + self-claimed verified rejected',()=>{const c=mk();const st=createState(c);
 assert.equal(applyEvent(st,{eventId:'b1',type:'begin_wiring',generation:1,headSha:'abc1234',catalogDigest:c.catalogDigest,contractDigest:c.contractDigest}).ok,false);
 assert.equal(applyEvent(st,{eventId:'b2',type:'begin_wiring',generation:1,headSha:c.headSha,catalogDigest:c.catalogDigest,contractDigest:c.contractDigest,verified:true}).ok,false);});
t('dep not ready rejected',()=>{const c=mk();let st=begin(createState(c),c).state;assert.equal(res(st,'game',true).ok,false);});
t('optional failure degrades, required failure fails + dependents skipped',()=>{const c=mk();let st=begin(createState(c),c).state;
 st=res(st,'core',true).state;st=res(st,'audio',false).state;st=res(st,'render-adapter',true).state;st=res(st,'game',true).state;
 assert.equal(st.phase,'degraded');
 let st2=begin(createState(c),c).state;st2=res(st2,'core',false).state;
 assert.equal(st2.phase,'failed');assert.equal(st2.modules.game,'skipped');});
t('recovery plan reverse dispose + reinit topo, then recover to ready',()=>{const c=mk();let st=begin(createState(c),c).state;
 st=res(st,'core',true).state;st=res(st,'render-adapter',false).state;assert.equal(st.phase,'failed');
 const plan=recoveryPlan(st);assert.deepEqual(plan.reinit,['render-adapter','game']);
 assert.deepEqual(plan.disposeOrder,['game','render-adapter']);
 const rec=recover(st,'rec1',2);assert.equal(rec.ok,true);
 st=rec.state;assert.equal(st.phase,'recovering');
 st=res(st,'render-adapter',true).state;st=res(st,'audio',true).state;st=res(st,'game',true).state;
 assert.equal(st.phase,'ready');});
t('recovery attempts exhausted',()=>{const c=mk();let st=begin(createState(c),c).state;st=res(st,'core',false).state;
 st=recover(st,'rec1',1).state;
 st=res(st,'core',false).state;assert.equal(st.phase,'failed');
 assert.equal(recover(st,'rec2',1).ok,false);});
t('exactly once: replay duplicate, variant conflict',()=>{const c=mk();const st=createState(c);
 const ev={eventId:'b1',type:'begin_wiring',generation:1,attemptToken:'attempt-token-b1',headSha:c.headSha,catalogDigest:c.catalogDigest,contractDigest:c.contractDigest};
 const a=applyEvent(st,ev);const b=applyEvent(a.state,ev);assert.equal(b.duplicate,true);assert.equal(b.state.revision,a.state.revision);
 assert.equal(applyEvent(a.state,{...ev,generation:2}).ok,false);});
t('stale generation + timeout claim rejected',()=>{const c=mk();let st=begin(createState(c),c).state;
 assert.equal(applyEvent(st,{eventId:'x1',type:'module_result',generation:9,attemptToken:st.attemptToken,moduleId:'core',ok:true,durationMs:1}).ok,false);
 assert.equal(res(st,'core',true,{durationMs:99999}).ok,false);});
t('checkpoint readback mismatch rejected',()=>{const c=mk();let st=begin(createState(c),c).state;
 for(const id of c.order) st=res(st,id,true).state;
 assert.equal(applyEvent(st,{eventId:'cp',type:'checkpoint',generation:1,attemptToken:st.attemptToken,digest:'a',readbackDigest:'b'}).ok,false);});
t('dispose plan reverse + terminal + idempotent',()=>{const c=mk();let st=begin(createState(c),c).state;
 for(const id of c.order) st=res(st,id,true).state;
 const plan=disposePlan(st);assert.equal(plan.disposeOrder[0],'game');
 const d=applyEvent(st,{eventId:'d1',type:'dispose'});assert.equal(d.state.phase,'disposed');
 assert.equal(applyEvent(d.state,{eventId:'d2',type:'dispose'}).duplicate,true);
 assert.equal(applyEvent(d.state,{eventId:'d3',type:'begin_wiring',generation:2,headSha:c.headSha,catalogDigest:c.catalogDigest,contractDigest:c.contractDigest}).ok,false);});
t('hostile getter/proxy/sparse/proto rejected without invoking',()=>{let called=false;
 const evil={};Object.defineProperty(evil,'modules',{get(){called=true;return[];}});
 assert.equal(createContract(evil).ok,false);assert.equal(called,false);
 assert.equal(createContract(new Proxy({},{ownKeys(){throw new Error('x');}})).ok,false);
 const sparse=[];sparse.length=2;assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:sparse}).ok,false);
 assert.equal(createContract(JSON.parse('{"headSha":"ea527ae","catalogDigest":"x","modules":[{"id":"a","version":"1","kind":"pure","required":true,"timeoutMs":1,"deps":[],"__proto__":{}}]}')).ok,false);});
t('forged contract/state rejected',()=>{const c=mk();assert.equal(createState({...c,contractDigest:'fnv1a:deadbeef:1'}).ok,false);
 const st=createState(c);
 // DOT counterexample: idle+pending relabelled ready must never be accepted.
 assert.equal(wiringReport({...st,phase:'ready'}).ok,false);
 assert.equal(applyEvent({...st,phase:'ready'},{eventId:'e1',type:'dispose'}).ok,false);
 assert.equal(wiringReport({...st,modules:{core:'inited'}}).ok,false);});
t('serialize/restore + rollback + tamper rejected',()=>{const c=mk();let st=begin(createState(c),c).state;st=res(st,'core',true).state;
 const s=serialize(st);assert.equal(s.ok,true);
 const r=restore(s.text,{contractDigest:c.contractDigest,minRevision:st.revision});assert.equal(r.ok,true);assert.equal(r.state.revision,st.revision);
 assert.equal(restore(s.text,{contractDigest:c.contractDigest,minRevision:st.revision+1}).ok,false);
 assert.equal(restore(s.text.replace('wiring','ready'),{contractDigest:c.contractDigest,minRevision:0}).ok,false);
 assert.equal(restore(s.text,{contractDigest:'other',minRevision:0}).ok,false);});
t('caps: module count',()=>{const many=Array.from({length:65},(_,i)=>({id:'m'+i,version:'1',kind:'pure',required:true,timeoutMs:1,deps:[]}));
 assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:many}).ok,false);});

t('DOT#1 late previous-attempt success rejected by attempt token',()=>{const c=mk();let st=begin(createState(c),c).state;
 const oldToken=st.attemptToken;
 st=res(st,'core',true).state;st=res(st,'audio',true).state;st=res(st,'render-adapter',false).state;
 assert.equal(st.phase,'failed');
 st=recover(st,'rec-late',2).state;assert.equal(st.phase,'recovering');assert.equal(st.attemptSeq,2);
 assert.notEqual(st.attemptToken,oldToken);
 // Same generation, brand-new eventId, previous attempt's token: stale.
 const late=applyEvent(st,{eventId:'late-success',type:'module_result',generation:st.generation,attemptToken:oldToken,moduleId:'render-adapter',ok:true,durationMs:10});
 assert.equal(late.ok,false);assert.equal(late.reason,'stale_attempt');
 assert.equal(applyEvent(st,{eventId:'no-token',type:'module_result',generation:st.generation,moduleId:'render-adapter',ok:true,durationMs:10}).reason,'stale_attempt');
 assert.equal(st.modules['render-adapter'],'pending');assert.equal(st.phase,'recovering');
 // Current attempt token completes recovery legitimately.
 st=res(st,'render-adapter',true).state;st=res(st,'game',true).state;assert.equal(st.phase,'ready');});
t('attempt token reuse and invalid token rejected',()=>{const c=mk();let st=begin(createState(c),c).state;
 st=res(st,'core',false).state;assert.equal(st.phase,'failed');
 assert.equal(applyEvent(st,{eventId:'rec-reuse',type:'request_recovery',maxAttempts:2,attemptToken:st.attemptToken}).reason,'attempt_token_reused');
 assert.equal(applyEvent(st,{eventId:'rec-short',type:'request_recovery',maxAttempts:2,attemptToken:'short'}).reason,'attempt_token_invalid');
 assert.equal(applyEvent(createState(c),{eventId:'b-notoken',type:'begin_wiring',generation:1,headSha:c.headSha,catalogDigest:c.catalogDigest,contractDigest:c.contractDigest}).reason,'attempt_token_invalid');});
t('terminal module result within attempt rejected',()=>{const c=mk();let st=begin(createState(c),c).state;
 st=res(st,'core',true).state;
 assert.equal(res(st,'core',true).reason,'module_result_not_pending');
 st=res(st,'audio',false).state;assert.equal(st.modules.audio,'skipped');
 assert.equal(res(st,'audio',true).reason,'module_result_not_pending');});
t('DOT#2 saturated ledger: reserved dispose, checkpoint spam bounded',()=>{const c=mk();let st=begin(createState(c),c).state;
 for(const id of c.order) st=res(st,id,true).state;assert.equal(st.phase,'ready');
 const cp=applyEvent(st,{eventId:'cp-a',type:'checkpoint',generation:1,attemptToken:st.attemptToken,digest:'d',readbackDigest:'d'});
 assert.equal(cp.ok,true);st=cp.state;
 assert.equal(applyEvent(st,{eventId:'cp-b',type:'checkpoint',generation:1,attemptToken:st.attemptToken,digest:'d',readbackDigest:'d'}).reason,'checkpoint_already_recorded');
 const full={...st,events:fillEvents(256)};
 assert.equal(wiringReport(full).ok,true);
 const d=applyEvent(full,{eventId:'disp-final',type:'dispose'});
 assert.equal(d.ok,true);assert.equal(d.state.phase,'disposed');
 assert.equal(Object.keys(d.state.events).length,257); // reserved slot
 assert.equal(applyEvent(d.state,{eventId:'disp-again',type:'dispose'}).duplicate,true);});
t('DOT#2 saturated ledger: recovery compacts and completes, tombstone replay rejected',()=>{const c=mk();let st=begin(createState(c),c).state;
 st=res(st,'core',true).state;st=res(st,'audio',true).state;st=res(st,'render-adapter',false).state;
 assert.equal(st.phase,'failed');
 const full={...st,events:fillEvents(256)};
 const rec=recover(full,'rec-full',2);
 assert.equal(rec.ok,true);st=rec.state;
 assert.equal(st.phase,'recovering');assert.equal(st.ledgerEpoch,1);
 assert.equal(Object.keys(st.events).length,1);assert.equal(st.compactedEventIds.length,256);
 // Pre-compaction eventIds stay exactly-once: variant and replay rejected.
 assert.equal(applyEvent(st,{eventId:'fill0',type:'module_result',generation:1,attemptToken:st.attemptToken,moduleId:'render-adapter',ok:true,durationMs:1}).reason,'event_id_compacted_replay');
 st=res(st,'render-adapter',true).state;st=res(st,'game',true).state;
 assert.equal(st.phase,'ready');});
t('DOT#3 phase/module invariant forged variants rejected everywhere',()=>{const c=mk();const idle=createState(c);
 for(const phase of ['wiring','ready','degraded','failed','recovering','disposed'])
   assert.equal(wiringReport({...idle,phase}).ok,false,phase);
 let st=begin(createState(c),c).state;
 assert.equal(wiringReport({...st,phase:'ready'}).ok,false);
 assert.equal(recoveryPlan({...st,phase:'failed'}).ok,false);
 for(const id of c.order) st=res(st,id,true).state;assert.equal(st.phase,'ready');
 for(const phase of ['idle','wiring','degraded','failed','recovering','disposed'])
   assert.equal(wiringReport({...st,phase}).ok,false,phase);
 // Degraded relabelled ready, and ready with one module flipped pending.
 let dg=begin(createState(c),c).state;
 dg=res(dg,'core',true).state;dg=res(dg,'audio',false).state;dg=res(dg,'render-adapter',true).state;dg=res(dg,'game',true).state;
 assert.equal(dg.phase,'degraded');assert.equal(wiringReport({...dg,phase:'ready'}).ok,false);
 assert.equal(wiringReport({...st,modules:{...st.modules,game:'pending'}}).ok,false);
 assert.equal(wiringReport({...st,modules:{...st.modules,audio:'skipped'}}).ok,false);
 // Restore with recomputed digest still rejects a forged ready phase.
 const ser=serialize(idle);const parsed=JSON.parse(ser.text);parsed.body.phase='ready';
 const forged=JSON.stringify({body:parsed.body,digest:digestOf(parsed.body)});
 assert.equal(restore(forged,{contractDigest:c.contractDigest,minRevision:0}).ok,false);});
t('recovery total attempt cap',()=>{const c=mk();let st=begin(createState(c),c).state;
 for(let i=1;i<=8;i++){ st=res(st,'core',false).state;assert.equal(st.phase,'failed');
   const r=recover(st,'rec-cap-'+i,10);assert.equal(r.ok,true,'recovery '+i);st=r.state; }
 st=res(st,'core',false).state;assert.equal(st.phase,'failed');
 assert.equal(recover(st,'rec-cap-9',10).reason,'recovery_attempts_exhausted');});
t('serialize/restore preserves attempt binding and tombstones',()=>{const c=mk();let st=begin(createState(c),c).state;
 const oldToken=st.attemptToken;
 st=res(st,'core',false).state;st=recover(st,'rec-ser',2).state;
 const ser=serialize(st);assert.equal(ser.ok,true);
 const r=restore(ser.text,{contractDigest:c.contractDigest,minRevision:st.revision});
 assert.equal(r.ok,true);assert.equal(r.state.attemptToken,st.attemptToken);
 assert.equal(r.state.compactedEventIds.length,st.compactedEventIds.length);
 assert.equal(applyEvent(r.state,{eventId:'late-after-restore',type:'module_result',generation:1,attemptToken:oldToken,moduleId:'core',ok:true,durationMs:1}).reason,'stale_attempt');
 const okRes=res(r.state,'core',true);assert.equal(okRes.ok,true);});
console.log(`QA ${n}/${n} PASS`);
