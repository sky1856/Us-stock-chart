import {createDarkSaltEngine} from '../src/dungeon/dark_salt_engine_integration_v1.mjs';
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
for(const existing of [false,true]){
 for(const mode of ['missing','policy','unreadable','refused','throw','clean','preflight']){
  const f=fixture(['base','child'],{installed:existing?[['base','1.0.0']]:[],fail:'child'});
  const {begin,inventory}=f.host;
  let cleanup=false,confirmed=existing,seen=false;
  f.host.inventory=async()=>{
   if(mode==='preflight'&&confirmed&&(!existing||seen))throw Error('preflight unavailable');
   seen=true;
   if(cleanup&&mode==='unreadable')throw Error('offline');
   const state=await inventory();
   if(f.installed.has('base'))confirmed=true;
   if(cleanup&&mode==='policy')state.capabilities=['updated'];
   return state;
  };
  f.host.begin=async request=>{
   const tx=await begin(request);
   if(request.id==='child'){
    const rollback=tx.rollback;
    let reads=0;
    Object.defineProperty(tx,'rollback',{get(){
     if(++reads>2&&mode==='clean')throw Error('duplicate lookup');
     return async function(){
      if(this!==tx)throw Error('receiver');
      cleanup=true;
      if(mode==='throw')throw Error('rollback exception');
      if(mode==='refused')return false;
      if(mode==='missing')f.installed.delete('base');
      return rollback();
     };
    }});
   }
   return tx;
  };
  const engine=createDarkSaltEngine(manifest(mods.slice(0,2)),f.host);
  const result=await engine.run(),[base,child]=result.rows;
  check('prior state '+mode,mode==='clean'?base.status===(existing?'already-applied':'applied-isolated'):
   base.status==='hold'&&base.reason==='inventory-unconfirmed'&&!base.failure);
  check('quarantine '+mode,engine.diagnostics().fatal===(mode!=='clean'));
  const failure=child.failure;
  check('immutable original failure',Object.isFrozen(failure)&&failure.stage===(mode==='preflight'?'preflight':'verify'));
  if(mode==='preflight'){
   check('no child transaction',!f.events.includes('begin:child')&&!cleanup);
  }else{
   check('ack distinct from state',failure.rollbackAck===!['throw','refused'].includes(mode));
   check('restoration confirmed only on clean rollback',failure.inventoryRestored===(mode==='clean'));
   check('primary error retained',failure.reason==='regression not passed');
   check('cleanup detail',failure.rollbackError===({throw:'rollback exception',refused:'rollback not acknowledged',
    missing:'inventory or policy drift',policy:'inventory or policy drift',unreadable:'offline',clean:null})[mode]);
  }
  const count=f.events.length;
  f.host.inventory=inventory;
  await engine.run();
  check('no repeated writes',count===f.events.length);
 }
}
return n;}
console.log('Dark Salt Engine integration QA: '+await runQA()+' PASS');
