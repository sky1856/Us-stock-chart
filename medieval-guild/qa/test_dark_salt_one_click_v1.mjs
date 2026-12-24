import {createDarkSaltOneClick} from '../src/dungeon/dark_salt_one_click_v1.mjs';
export async function runQA(){
 const build='57909962d542a47b153c69b72c8e4fb3d52ca991';
 const ids=['astra_lifecycle_core_v49','astra_resource_core_v49','astra_frame_work_scheduler_v49'];
 let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
 {
  const request=ids.slice(),c=createDarkSaltOneClick({build,requested:request});request.length=0;
  check('ready',c.inspect().phase==='ready'&&c.inspect().terminal===null);
  const a=c.run(),b=c.run();check('duplicate click same promise',a===b);
  const r=await a;check('actual core rehearsal',r.status==='rehearsal-pass'&&r.counts.applied===3);
  check('exact requested snapshot',r.counts.requested===3);
  check('plan before apply',r.plan.rows.every(x=>x.status==='candidate'));
  check('history',r.history.join(',')==='planning,applying,cleanup,finished');
  check('resources closed',r.cleanup&&r.state.active===0&&!r.state.pending&&r.state.closed);
  check('no release authority',!r.attested&&!r.authorized&&!r.productionApplied);
  check('repeat returns same terminal',await c.run()===r&&c.inspect().terminal===r);
  check('frozen output',Object.isFrozen(r)&&Object.isFrozen(r.counts)&&Object.isFrozen(r.history));
 }
 {
  const c=createDarkSaltOneClick({build,requested:ids,faultId:ids[1]});const r=await c.run();
  check('partial not pass',r.status==='partial'&&r.counts.applied===2&&r.counts.failed===1);
  check('fault rolled back',r.integration.rows.find(x=>x.id===ids[1]).status==='failed-rolled-back');
  check('cleanup after fault',r.cleanup&&r.state.active===0);
  check('no implicit retry',await c.run()===r);
 }
 {
  const r=await createDarkSaltOneClick({build,requested:[ids[0]],faultId:ids[0]}).run();
  check('all failed blocked',r.status==='blocked'&&r.counts.failed===1&&r.cleanup);
 }
 {
  const r=await createDarkSaltOneClick({build}).run();
  check('empty request no work',r.status==='no-work'&&r.counts.applied===0&&r.cleanup);
 }
 for(const options of [{build:'bad'},{build,requested:['unknown']},{build,requested:[ids[0],ids[0]]}]){
  let bad=false;try{createDarkSaltOneClick(options)}catch{bad=true}check('invalid input rejected',bad);
 }
 for(const inverse of [false,true]){
  const request=[ids[0]];let calls=0;
  request.slice=()=>++calls===1?(inverse?[]:[ids[0]]):(inverse?[ids[0]]:[]);
  const r=await createDarkSaltOneClick({build,requested:request}).run();
  check('caller slice never used',calls===0);
  check('same selection in pilot and report',r.status==='rehearsal-pass'&&r.counts.requested===1&&r.counts.applied===1&&r.integration.rows.find(x=>x.id===ids[0]).status==='applied-isolated');
 }
 {
  const request=[ids[0]];let calls=0;
  request[Symbol.iterator]=()=>{calls++;throw Error('caller iterator');};
  const r=await createDarkSaltOneClick({build,requested:request}).run();
  check('caller iterator never used',calls===0&&r.status==='rehearsal-pass');
 }
 {
  const request=[ids[0]];let calls=0;
  Object.defineProperty(request,'0',{get(){calls++;return ids[0];}});
  let rejected=false;try{createDarkSaltOneClick({build,requested:request})}catch{rejected=true}
  check('accessor rejected without getter',rejected&&calls===0);
 }
 for(const request of [new Array(1),[ids[0],ids[0]],new Array(4),[{}]]){
  let rejected=false;try{createDarkSaltOneClick({build,requested:request})}catch{rejected=true}
  check('invalid own data rejected',rejected);
 }
 return n;
}
console.log('Dark Salt one-click rehearsal QA: '+await runQA()+' PASS');
