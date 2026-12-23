import {createLifecycleCore} from '../src/dungeon/astra_lifecycle_core_v49.js';
let checks=0;
const check=(name,ok)=>{if(!ok)throw Error(name);checks++;};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const tick=()=>new Promise(r=>setImmediate(r));
const invalid=()=>({get message(){throw Error('unprintable');}});
for(const stage of ['init','update','dispose']){
 for(const mode of ['getter','conversion','self','async','accessor','native','override']){
  const c=createLifecycleCore(),events=[];let invoked=0;
  function fail(){
   if(mode==='getter')throw invalid();
   if(mode==='conversion')throw {message:{toString(){throw Error('conversion');}}};
   if(mode==='self'){const x={then(resolve){invoked++;resolve(invoked<1000?x:0);}};return x;}
   if(mode==='async')return {async then(){invoked++;throw Error('not called');}};
   if(mode==='accessor')return {get then(){invoked++;throw Error('not called');}};
   const p=Promise.reject(Error('native'));
   if(mode==='override')p.then=()=>{invoked++;throw Error('override');};
   return p;
  }
  for(const [id,deps] of [['parent',[]],['child',['parent']],['peer',[]]]){
   const hook=s=>()=>{events.push(s+':'+id);if(id==='parent'&&s===stage)return fail();return undefined;};
   c.register({id,deps,init:hook('init'),update:hook('update'),dispose:hook('dispose')});
  }
  const start=c.start();
  check('peer initialized',events.includes('init:peer'));
  if(stage==='init')check('dependent init blocked',!events.includes('init:child')&&start.errors.length===1);
  const frame=c.update(.016);
  check('peer runs',frame.ran.includes('peer'));
  if(stage!=='dispose')check('failed subtree blocked',eq(frame.ran,['peer']));
  const report=c.stop();
  check('cleanup order',eq(report.shutdown,stage==='init'?['peer','parent']:['peer','child','parent']));
  check('one error',report.errors.length===1&&report.errors[0].stage===stage&&report.errors[0].id==='parent');
  check('diagnostic',report.errors[0].message===(mode==='getter'||mode==='conversion'?'unprintable lifecycle error':'asynchronous lifecycle hook unsupported'));
  check('stop idempotent',c.stop()===report);
  await tick();check('no arbitrary then calls',invoked===0);
 }
}
// Disposal failure first in reverse order must not stop a later healthy peer.
const c=createLifecycleCore();let cleaned=0;
c.register({id:'good',init(){},update(){},dispose(){cleaned++;}});
c.register({id:'bad',init(){},update(){},dispose(){throw invalid();}});
c.start();const out=c.stop();check('later cleanup continues',cleaned===1&&out.errors.length===1);
console.log('ASTRA lifecycle isolation QA '+checks+' PASS');
