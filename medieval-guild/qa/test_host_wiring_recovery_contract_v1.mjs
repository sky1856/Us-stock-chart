import assert from 'node:assert';
import {BLOCK_META,createContract,createState,applyEvent,recoveryPlan,disposePlan,wiringReport,serialize,restore} from '../modules/host_wiring_recovery_contract_v1.js';
let n=0; const t=(name,fn)=>{fn();n++;};
const mods=[
 {id:'core',version:'1.0.0',kind:'pure',required:true,timeoutMs:1000,deps:[]},
 {id:'render-adapter',version:'1.0.0',kind:'lifecycle',required:true,timeoutMs:2000,deps:['core']},
 {id:'audio',version:'1.0.0',kind:'lifecycle',required:false,timeoutMs:500,deps:['core']},
 {id:'game',version:'1.0.0',kind:'lifecycle',required:true,timeoutMs:2000,deps:['render-adapter','audio']},
];
const mk=()=>{const c=createContract({headSha:'ea527ae',catalogDigest:'cat:1',modules:mods});assert.equal(c.ok,true);return c;};
const begin=(st,c,g=1)=>applyEvent(st,{eventId:'begin'+g,type:'begin_wiring',generation:g,headSha:c.headSha,catalogDigest:c.catalogDigest,contractDigest:c.contractDigest});
const res=(st,id,ok,extra={})=>applyEvent(st,{eventId:'r-'+id+'-'+st.revision,type:'module_result',generation:st.generation,moduleId:id,ok,durationMs:10,...(ok?{}:{reason:'boom'}),...extra});

t('meta unverified',()=>{assert.equal(BLOCK_META.verified,false);assert.equal(BLOCK_META.applied,false);});
t('contract topo order',()=>{const c=mk();assert.ok(c.order.indexOf('core')<c.order.indexOf('game'));});
t('cycle rejected',()=>{assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:[{id:'a',version:'1',kind:'pure',required:true,timeoutMs:1,deps:['b']},{id:'b',version:'1',kind:'pure',required:true,timeoutMs:1,deps:['a']}]}).ok,false);});
t('duplicate/missing dep rejected',()=>{assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:[mods[0],mods[0]]}).ok,false);
 assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:[{...mods[0],deps:['nope']}]}).ok,false);});
t('happy path ready + checkpoint + report',()=>{const c=mk();let st=createState(c);st=begin(st,c).state;
 for(const id of c.order) st=res(st,id,true).state;
 assert.equal(st.phase,'ready');
 const cp=applyEvent(st,{eventId:'cp1',type:'checkpoint',generation:1,digest:'d1',readbackDigest:'d1'});assert.equal(cp.ok,true);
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
 const rec=applyEvent(st,{eventId:'rec1',type:'request_recovery',maxAttempts:2});assert.equal(rec.ok,true);
 st=rec.state;assert.equal(st.phase,'recovering');
 st=res(st,'render-adapter',true).state;st=res(st,'audio',true).state;st=res(st,'game',true).state;
 assert.equal(st.phase,'ready');});
t('recovery attempts exhausted',()=>{const c=mk();let st=begin(createState(c),c).state;st=res(st,'core',false).state;
 st=applyEvent(st,{eventId:'rec1',type:'request_recovery',maxAttempts:1}).state;
 st=res(st,'core',false).state;assert.equal(st.phase,'failed');
 assert.equal(applyEvent(st,{eventId:'rec2',type:'request_recovery',maxAttempts:1}).ok,false);});
t('exactly once: replay duplicate, variant conflict',()=>{const c=mk();const st=createState(c);
 const ev={eventId:'b1',type:'begin_wiring',generation:1,headSha:c.headSha,catalogDigest:c.catalogDigest,contractDigest:c.contractDigest};
 const a=applyEvent(st,ev);const b=applyEvent(a.state,ev);assert.equal(b.duplicate,true);assert.equal(b.state.revision,a.state.revision);
 assert.equal(applyEvent(a.state,{...ev,generation:2}).ok,false);});
t('stale generation + timeout claim rejected',()=>{const c=mk();let st=begin(createState(c),c).state;
 assert.equal(applyEvent(st,{eventId:'x1',type:'module_result',generation:9,moduleId:'core',ok:true,durationMs:1}).ok,false);
 assert.equal(res(st,'core',true,{durationMs:99999}).ok,false);});
t('checkpoint readback mismatch rejected',()=>{const c=mk();let st=begin(createState(c),c).state;
 for(const id of c.order) st=res(st,id,true).state;
 assert.equal(applyEvent(st,{eventId:'cp',type:'checkpoint',generation:1,digest:'a',readbackDigest:'b'}).ok,false);});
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
 const st=createState(c);assert.equal(applyEvent({...st,phase:'ready'}, {eventId:'e1',type:'dispose'}).ok,true); // phase alone not authority, dispose still safe
 assert.equal(wiringReport({...st,modules:{core:'inited'}}).ok,false);});
t('serialize/restore + rollback + tamper rejected',()=>{const c=mk();let st=begin(createState(c),c).state;st=res(st,'core',true).state;
 const s=serialize(st);assert.equal(s.ok,true);
 const r=restore(s.text,{contractDigest:c.contractDigest,minRevision:st.revision});assert.equal(r.ok,true);assert.equal(r.state.revision,st.revision);
 assert.equal(restore(s.text,{contractDigest:c.contractDigest,minRevision:st.revision+1}).ok,false);
 assert.equal(restore(s.text.replace('wiring','ready'),{contractDigest:c.contractDigest,minRevision:0}).ok,false);
 assert.equal(restore(s.text,{contractDigest:'other',minRevision:0}).ok,false);});
t('caps: module count',()=>{const many=Array.from({length:65},(_,i)=>({id:'m'+i,version:'1',kind:'pure',required:true,timeoutMs:1,deps:[]}));
 assert.equal(createContract({headSha:'ea527ae',catalogDigest:'x',modules:many}).ok,false);});
console.log(`QA ${n}/${n} PASS`);
