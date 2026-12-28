import {createDarkSaltEngine,acquireIntegrationWaveLease} from '../src/dungeon/dark_salt_engine_integration_v1.mjs';
export async function runQA(){
const build='1726e28156336dd65506a0f94a3666cbdef9724b';
const row=(id,extra={})=>({id,version:'1.0.0',layer:1,dependsOn:[],conflicts:[],capabilities:[],hostApi:'host_api',apiVersion:'1.0.0',approved:true,defaultOff:false,requiresDevice:false,...extra});
const manifest=modules=>({build,id:'dark_salt_manifest',modules});
let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
const evidence=(id,status='pass',b=build)=>({build:b,manifestId:id,records:[{id:'regression',build:b,target:'isolated',scenario:'module-regression',source:'host',status,reference:'test:'+id}]});
function fixture(requested,opts={}){
 const installed=new Map(opts.installed??[]),events=[];
 const host={inventory:async()=>({build:opts.build??build,scope:opts.scope??'isolated',installed:[...installed].map(([id,version])=>({id,version})),apis:opts.apis??[{id:'host_api',version:'1.0.0'}],capabilities:opts.caps??[],requested}),
 async begin(r){events.push('begin:'+r.id);if(opts.beginFail===r.id)throw Error('begin failed');
 return {stage:async()=>{events.push('stage:'+r.id);return opts.stageFail!==r.id},
 verify:async()=>{events.push('verify:'+r.id);return evidence(r.id,opts.fail===r.id?'fail':'pass',opts.wrongBuild===r.id?'0'.repeat(40):build)},
 commit:async()=>{events.push('commit:'+r.id);installed.set(r.id,r.version);return opts.commitFail!==r.id},
 rollback:async()=>{events.push('rollback:'+r.id);if(opts.rollbackFail===r.id)return false;installed.delete(r.id);return true}}}};
 return {host,events,installed};
}
const mods=[row('child',{dependsOn:['base']}),row('base'),row('peer')];
{const f=fixture(['child','base','peer']),e=createDarkSaltEngine(manifest(mods),f.host);const p=await e.plan();check('registry dependency order',p.rows.findIndex(x=>x.id==='base')<p.rows.findIndex(x=>x.id==='child'));check('plan no mutation',f.events.length===0);
const r=await e.run();check('all isolated',r.rows.every(x=>x.status==='applied-isolated'));check('order actual',f.events.indexOf('commit:base')<f.events.indexOf('begin:child'));check('no production authority',r.authorized===false&&r.productionApplied===false);
const q=await e.run();check('idempotent',q.rows.every(x=>x.status==='already-applied')&&f.events.length===12);}
{const f=fixture(['child','base','peer'],{fail:'base'}),e=createDarkSaltEngine(manifest(mods),f.host),r=await e.run();const by=id=>r.rows.find(x=>x.id===id);check('failed rollback',by('base').status==='failed-rolled-back'&&!f.installed.has('base'));check('dependent held',by('child').reason==='dependency-failed'&&!f.events.includes('begin:child'));check('independent continues',by('peer').status==='applied-isolated');const before=f.events.length;await e.run();check('no repeated failure',f.events.length===before&&e.diagnostics().failures.length===1);}
{const f=fixture(['child','base','peer'],{fail:'base',rollbackFail:'base'}),e=createDarkSaltEngine(manifest(mods),f.host),r=await e.run();check('fatal rollback',e.diagnostics().fatal&&r.rows.find(x=>x.id==='base').status==='failed-quarantined');check('no later application',!f.events.includes('begin:peer'));}
for(const [name,extra,opts,reason] of [['unapproved',{approved:false},{},'unapproved'],['off',{defaultOff:true},{},'default-off'],['device',{requiresDevice:true},{},'device-evidence-required'],['api',{},{apis:[]},'host-api'],['cap',{capabilities:['webgl2']},{},'capability']]){
 const f=fixture(['base'],opts),e=createDarkSaltEngine(manifest([row('base',extra)]),f.host),r=await e.run();check(name,r.rows[0].reason===reason&&f.events.length===0);}
{const f=fixture(['base','peer']),e=createDarkSaltEngine(manifest([row('base',{conflicts:['peer']}),row('peer')]),f.host),r=await e.run();check('symmetric conflict',r.rows.every(x=>x.reason==='conflict')&&!f.events.length);}
for(const [name,opts] of [['wrong build',{wrongBuild:'base'}],['stage',{stageFail:'base'}],['commit',{commitFail:'base'}]]){const f=fixture(['base'],opts),e=createDarkSaltEngine(manifest([row('base')]),f.host),r=await e.run();check(name,r.rows[0].status==='failed-rolled-back'&&!f.installed.has('base'));}
for(const [name,m] of [['cycle',[row('base',{dependsOn:['peer']}),row('peer',{dependsOn:['base']})]],['missing',[row('base',{dependsOn:['peer']})]],['duplicate',[row('base'),row('base')]],['conflict unknown',[row('base',{conflicts:['peer']})]]]){let bad=false;try{createDarkSaltEngine(manifest(m),fixture([]).host)}catch{bad=true}check(name,bad);}
for(const [name,opts] of [['live scope',{scope:'live'}],['wrong inventory build',{build:'0'.repeat(40)}],['installed version',{installed:[['base','2.0.0']]}]]){let bad=false;const f=fixture(['base'],opts),e=createDarkSaltEngine(manifest([row('base')]),f.host);try{await e.run()}catch{bad=true}check(name,bad&&!f.events.length);}
{const f=fixture(['child'],{installed:[['child','1.0.0']]}),e=createDarkSaltEngine(manifest(mods),f.host),r=await e.run();check('inconsistent installed',r.rows.find(x=>x.id==='child').reason==='installed-inconsistent'&&!f.events.length);}

// A host may report success while touching an unrequested or wrong-version module.
// Confirmation and rollback must check the entire installed set, not a subset.
for(const [name,extraId,extraVersion,clean] of [
 ['unrequested extra persists','intruder','1.0.0',false],
 ['known unrequested extra persists','peer','1.0.0',false],
 ['extra cleaned by rollback','intruder','1.0.0',true]
]){
 const f=fixture(['base']);const begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r),commit=tx.commit,rollback=tx.rollback;tx.commit=async()=>{await commit();f.installed.set(extraId,extraVersion);return true;};tx.rollback=async()=>{await rollback();if(clean)f.installed.delete(extraId);return true;};return tx;};
 const e=createDarkSaltEngine(manifest(mods),f.host),r=await e.run(),b=r.rows.find(x=>x.id==='base');
 check(name,b.status===(clean?'failed-rolled-back':'failed-quarantined')&&e.diagnostics().fatal===!clean);
}
{
 const f=fixture(['base','child']);const begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r);if(r.id==='base'){tx.stage=async()=>false;tx.rollback=async()=>{f.installed.set('peer','1.0.0');return true;};}return tx;};
 const e=createDarkSaltEngine(manifest(mods),f.host),r=await e.run();
 check('rollback extra quarantined',e.diagnostics().fatal&&r.rows.find(x=>x.id==='base').status==='failed-quarantined');
 check('descendant not begun',!f.events.includes('begin:child'));
}


{
 const f=fixture(['base','child']),m=manifest(mods);
 const a=createDarkSaltEngine(m,f.host),b=createDarkSaltEngine(m,f.host);
 const rs=await Promise.allSettled([a.run(),b.run()]);
 check('shared host concurrent run rejected',rs.filter(x=>x.status==='fulfilled').length===1&&rs.filter(x=>x.status==='rejected').length===1);
 check('exactly one commit per requested module',f.events.filter(x=>x.startsWith('commit:')).length===2);
 const again=await b.run();check('sequential same host idempotent',again.rows.filter(x=>x.id!=='peer').every(x=>x.status==='already-applied')&&f.events.filter(x=>x.startsWith('commit:')).length===2);
}
for(const mode of ['capability','api','request']){
 const opts={caps:['webgl2'],apis:[{id:'host_api',version:'1.0.0'}]},requested=['base','child'];
 const f=fixture(requested,opts),m=manifest([row('base'),row('child',{dependsOn:['base'],capabilities:['webgl2']})]),begin=f.host.begin;
 f.host.begin=async r=>{const tx=await begin(r),commit=tx.commit;tx.commit=async()=>{const v=await commit();if(r.id==='base'){if(mode==='capability')opts.caps.length=0;if(mode==='api')opts.apis.length=0;if(mode==='request')requested.pop();}return v;};return tx;};
 const e=createDarkSaltEngine(m,f.host),r=await e.run();
 check(mode+' drift not successful',r.rows.find(x=>x.id==='base').status==='failed-quarantined'&&e.diagnostics().fatal);
 check(mode+' blocks descendant',!f.events.includes('begin:child'));
 const n=f.events.length;await createDarkSaltEngine(m,f.host).run();check(mode+' quarantine shared',f.events.length===n);
}
{
 const f=fixture(['base'],{caps:['webgl2']}),m=manifest([row('base')]),begin=f.host.begin;let drift=false;
 const read=f.host.inventory;f.host.inventory=async()=>{const v=await read();if(drift)v.capabilities=[];return v;};
 f.host.begin=async r=>{const tx=await begin(r),verify=tx.verify;tx.verify=async()=>{const v=await verify();drift=true;return v;};return tx;};
 const r=await createDarkSaltEngine(m,f.host).run();
 check('precommit drift refuses commit',!f.events.includes('commit:base')&&r.rows[0].failure.stage==='precommit');
}
{
 const f=fixture(['base'],{fail:'base',rollbackFail:'base'}),m=manifest([row('base')]);
 await createDarkSaltEngine(m,f.host).run();const before=f.events.length;
 const e=createDarkSaltEngine(m,f.host),r=await e.run();check('failed cleanup not bypassed by new instance',r.rows[0].status==='hold'&&e.diagnostics().fatal&&f.events.length===before);
}
{
 const f=fixture(['base']),m=manifest([row('base')]),read=f.host.inventory;let reads=0;
 f.host.inventory=async()=>{const v=await read();if(++reads===2)v.requested=[];return v;};
 const e=createDarkSaltEngine(m,f.host),r=await e.run();check('preflight drift no begin',!f.events.length&&r.rows[0].reason==='inventory-drift'&&e.diagnostics().fatal);
}


{
 const f=fixture(['base','child','peer'],{fail:'base'}),m=manifest(mods);
 const first=await createDarkSaltEngine(m,f.host).run(),before=f.events.length;
 check('clean rollback baseline',first.rows.find(x=>x.id==='base').status==='failed-rolled-back'&&first.rows.find(x=>x.id==='peer').status==='applied-isolated');
 const e=createDarkSaltEngine(m,f.host),plan=await e.plan(),next=await e.run();
 check('new instance same host blocked',plan.rows.find(x=>x.id==='base').reason==='quarantined'&&next.rows.find(x=>x.id==='base').status==='hold'&&f.events.length===before);
 check('dependent stays blocked',next.rows.find(x=>x.id==='child').status==='hold');
 check('independent installed retained',next.rows.find(x=>x.id==='peer').status==='already-applied');
 check('shared failed module diagnostics',e.diagnostics().hostFailedModules.includes('base')&&Object.isFrozen(e.diagnostics().hostFailedModules));
 const changed={...m,id:'other_manifest',modules:m.modules.map(x=>x.id==='base'?{...x,version:'2.0.0'}:x)};
 check('version or manifest cannot bypass', (await createDarkSaltEngine(changed,f.host).run()).rows.find(x=>x.id==='base').reason==='quarantined'&&f.events.length===before);
 const independent=fixture(['base']);check('different host unaffected',(await createDarkSaltEngine(manifest([row('base')]),independent.host).run()).rows[0].status==='applied-isolated');
}
for(const [name,extra,opts,reason] of [['approval',{approved:false},{},'unapproved'],['defaultOff',{defaultOff:true},{},'default-off'],['device',{requiresDevice:true},{},'device-evidence-required'],['api',{},{apis:[]},'host-api'],['capability',{capabilities:['webgl2']},{},'capability']]){
 const f=fixture(['child'],{...opts,installed:[['base','1.0.0']]});
 const e=createDarkSaltEngine(manifest([row('base',extra),row('child',{dependsOn:['base']})]),f.host),r=await e.run();
 check('installed '+name+' not eligible',r.rows.find(x=>x.id==='base').status==='hold'&&r.rows.find(x=>x.id==='base').reason===reason);
 check('installed '+name+' dependent blocked',r.rows.find(x=>x.id==='child').status==='hold'&&!f.events.length&&f.installed.size===1);
}
{
 const f=fixture(['base','peer'],{installed:[['base','1.0.0']]});
 const r=await createDarkSaltEngine(manifest([row('base',{conflicts:['peer']}),row('peer')]),f.host).run();
 check('installed conflict holds',r.rows.every(x=>x.status==='hold')&&!f.events.length);
}
{
 const f=fixture(['base'],{fail:'base'}),m=manifest([row('base')]);
 await createDarkSaltEngine(m,f.host).run();f.installed.set('base','1.0.0');
 const r=await createDarkSaltEngine(m,f.host).run();check('external installed fact cannot lift prior hold',r.rows[0].status==='hold'&&r.rows[0].reason==='quarantined');
}

{
 const f=fixture(['base']),m=manifest([row('base')]),e=createDarkSaltEngine(m,f.host);
 const a=acquireIntegrationWaveLease(f.host);
 check('wave lease acquired',a.ok&&acquireIntegrationWaveLease(f.host).reason==='host-busy');
 const blocked=await Promise.allSettled([e.run(),e.plan()]);
 check('lease excludes serial read and write',blocked.every(x=>x.status==='rejected')&&!f.events.length);
 check('lease release one shot',a.release()&&!a.release()&&!a.hold());
 const b=acquireIntegrationWaveLease(f.host);
 check('stale lease cannot release current',b.ok&&!a.release()&&acquireIntegrationWaveLease(f.host).reason==='host-busy');
 check('wave hold sticky',b.hold()&&b.release()&&acquireIntegrationWaveLease(f.host).reason==='host-reconciliation');
 check('serial respects wave hold',(await e.run()).rows[0].status==='hold'&&!f.events.length);
}
return n;}
console.log('Dark Salt Engine integration QA: '+await runQA()+' PASS');
