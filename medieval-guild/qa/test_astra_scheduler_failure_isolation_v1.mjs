import {createFrameWorkScheduler} from '../src/dungeon/astra_frame_work_scheduler_v49.js';
let checks=0;const check=(n,v)=>{if(!v)throw Error(n);checks++;};
const tick=()=>new Promise(r=>setImmediate(r));
for(const mode of ['getter','conversion','self','accessor','async','native','override']){
 let calls=0,side=0,healthy=0;
 const s=createFrameWorkScheduler({now:()=>0});
 s.submit({id:'bad',priority:10,run(){side++;
  if(mode==='getter')throw {get message(){throw Error('diag')}};
  if(mode==='conversion')throw {message:{toString(){throw Error('diag')}}};
  if(mode==='self'){const x={then(resolve){calls++;resolve(calls<1000?x:0)}};return x;}
  if(mode==='accessor')return {get then(){calls++;throw Error('getter')}};
  if(mode==='async')return {async then(){calls++;throw Error('async')}};
  const p=Promise.reject(Error('native'));if(mode==='override')p.then=()=>{calls++;throw Error('override')};return p;
 }});
 s.submit({id:'child',deps:['bad'],run(){throw Error('unexpected child')}});
 s.submit({id:'good',run(){healthy++;return {done:true}}});
 const a=s.runFrame({budgetMs:5});const b=s.runFrame({budgetMs:5});const jobs=s.inspect().jobs;
 check('executed failure counted',a.ran===2&&a.clockError===null);
 check('failed not repeated',side===1&&b.ran===0);
 check('independent peer continues',healthy===1&&jobs[2].state==='done');
 check('failed terminal',jobs[0].state==='failed'&&jobs[0].slices===1);
 check('dependency blocked',jobs[1].state==='blocked');
 check('diagnostic',jobs[0].error===(mode==='getter'||mode==='conversion'?'unprintable scheduler error':'async slices unsupported'));
 await tick();check('no arbitrary then invocation',calls===0);
}
{
 let clockCalls=0,side=0;
 const s=createFrameWorkScheduler({now(){if(++clockCalls===3)throw {get message(){throw Error('diagnostic')}};return 0;}});
 s.submit({id:'bad',run(){side++;return {done:false}}});
 const a=s.runFrame({budgetMs:5});
 check('post slice clock failure captured',a.ran===1&&a.clockError==='unprintable scheduler error'&&a.elapsedMs===null);
 check('post slice quarantined',s.inspect().jobs[0].state==='failed');
 check('no retry',s.runFrame({budgetMs:5}).ran===0&&side===1);
}
{
 let first=true;const s=createFrameWorkScheduler({now(){if(first){first=false;throw Error('')}return 0;}});
 s.submit({id:'ok',run:()=>({done:true})});
 const a=s.runFrame({budgetMs:5});check('empty error diagnostic nonempty',a.clockError==='scheduler error'&&a.elapsedMs===null);
 check('guard released',s.runFrame({budgetMs:5}).ran===1);
}
console.log('ASTRA scheduler failure isolation QA '+checks+' PASS');
