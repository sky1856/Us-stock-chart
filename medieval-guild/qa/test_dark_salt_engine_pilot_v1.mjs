import {createDarkSaltPilot} from '../src/dungeon/dark_salt_engine_pilot_v1.mjs';
import {createDarkSaltEngine} from '../src/dungeon/dark_salt_engine_integration_v1.mjs';
export async function runQA(){
const build='d5e23fb099ab3d87d43c2e97b222b470095c0247',ids=['astra_lifecycle_core_v49','astra_resource_core_v49','astra_frame_work_scheduler_v49'];
let n=0;const check=(k,v)=>{if(!v)throw Error(k);n++};
{const p=createDarkSaltPilot({build,requested:ids});const e=createDarkSaltEngine(p.manifest,p.host);
check('actual versions',p.manifest.modules.map(x=>x.version).join(',')==='1.0.1,1.0.3,1.0.3');
check('all selectable',(await e.plan()).rows.every(x=>x.status==='candidate'));check('plan no mutation',p.inspect().active===0);
let r=await e.run();check('all real probes passed',r.rows.every(x=>x.status==='applied-isolated'));check('active handles',p.inspect().active===3);
r=await e.run();check('idempotent',r.rows.every(x=>x.status==='already-applied')&&p.inspect().active===3);check('no authorization',!r.authorized&&!r.productionApplied);
check('close actual handles',p.close()&&p.inspect().active===0);check('close repeat',p.close());}
{const p=createDarkSaltPilot({build,requested:ids,faultId:ids[1]}),e=createDarkSaltEngine(p.manifest,p.host);const r=await e.run();check('fault rolled back',r.rows.find(x=>x.id===ids[1]).status==='failed-rolled-back');check('independent applied',r.rows.filter(x=>x.status==='applied-isolated').length===2&&p.inspect().active===2);check('no pending',!p.inspect().pending);check('quarantine retry',(await e.run()).rows.find(x=>x.id===ids[1]).reason==='quarantined');check('close remaining',p.close());}
{const p=createDarkSaltPilot({build,requested:[ids[0]]}),e=createDarkSaltEngine(p.manifest,p.host);check('explicit selection',(await e.run()).rows.filter(x=>x.status==='applied-isolated').length===1);check('only selected',p.inspect().active===1);p.close();}
{const p=createDarkSaltPilot({build,requested:[ids[0]]});const t=p.host.begin({id:ids[0],build,version:p.manifest.modules[0].version,scope:'isolated'});check('commit before verify blocked',!t.commit());check('pending close blocked',!p.close());check('rollback before stage',t.rollback()&&!p.inspect().pending);check('close clean',p.close());}
for(const opts of [{build:'bad',requested:[]},{build,requested:[ids[0],ids[0]]},{build,requested:['unknown']}]){let rejected=false;try{createDarkSaltPilot(opts)}catch{rejected=true}check('invalid request',rejected);}
for(const id of ids){
 const p=createDarkSaltPilot({build,requested:[id]});
 const spec={id,version:p.manifest.modules.find(m=>m.id===id).version,build,scope:'isolated'};
 const t=p.host.begin(spec);
 check('stage '+id,t.stage());
 let refused=false;try{p.host.begin(spec);}catch{refused=true;}
 check('exclusive pending '+id,refused&&!p.close());
 check('abort staged '+id,t.rollback()&&t.rollback());
 check('retired token '+id,!t.stage()&&!t.commit()&&!p.inspect().pending);
 const retry=p.host.begin(spec);
 check('old rollback cannot clear new token '+id,t.rollback()&&p.inspect().pending);
 check('retry '+id,retry.stage()&&retry.verify().records[0].status==='pass'&&retry.commit());
 check('clean shutdown '+id,p.close()&&p.inspect().active===0&&!p.inspect().pending);
}
return n;}
console.log('Dark Salt Engine actual isolated pilot: '+await runQA()+' PASS');
