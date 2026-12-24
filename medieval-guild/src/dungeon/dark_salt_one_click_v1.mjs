// One-click isolated rehearsal only. Never enables production features.
import {createDarkSaltEngine} from './dark_salt_engine_integration_v1.mjs';
import {createDarkSaltPilot} from './dark_salt_engine_pilot_v1.mjs';
export const MODULE_ID='dark_salt_one_click_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze(['dark_salt_engine_integration_v1','dark_salt_engine_pilot_v1'])});
function errorText(e){try{return String(e?.message??e).slice(0,180)}catch{return 'unprintable error'}}
export function createDarkSaltOneClick({build,requested=[],faultId=null}={}){
 // Pilot validates and snapshots the explicitly requested CPU-only modules.
 const pilot=createDarkSaltPilot({build,requested,faultId});
 const engine=createDarkSaltEngine(pilot.manifest,pilot.host);
 const selected=Object.freeze(requested.slice());
 let phase='ready',promise=null,terminal=null;
 const history=[];
 function move(next){phase=next;history.push(next);}
 async function execute(){
  let plan=null,integration=null,cleanup=false,error=null;
  try{
   move('planning');plan=await engine.plan();
   move('applying');integration=await engine.run();
  }catch(e){error=errorText(e);}
  finally{
   move('cleanup');
   try{cleanup=pilot.close()===true;}catch(e){error=error??errorText(e);}
  }
  const state=pilot.inspect();
  cleanup=cleanup&&state.closed===true&&state.active===0&&state.pending===false;
  const rows=integration?.rows??[];
  const chosen=rows.filter(r=>selected.includes(r.id));
  const counts=Object.freeze({requested:selected.length,applied:chosen.filter(r=>r.status==='applied-isolated'||r.status==='already-applied').length,failed:chosen.filter(r=>r.status.startsWith('failed-')).length,held:chosen.filter(r=>r.status==='hold').length});
  const status=!cleanup?'cleanup-hold':error!==null?'execution-error':selected.length===0?'no-work':counts.applied===selected.length?'rehearsal-pass':counts.applied>0?'partial':'blocked';
  move('finished');
  terminal=Object.freeze({schema:'darksalt.one-click.v1',build,scope:'isolated',status,plan,integration,counts,cleanup,state,error,history:Object.freeze(history.slice()),attested:false,authorized:false,productionApplied:false});
  return terminal;
 }
 function run(){
  // Set the promise before executing any host callback; duplicate UI clicks join it.
  if(!promise)promise=Promise.resolve().then(execute);
  return promise;
 }
 return Object.freeze({run,inspect:()=>Object.freeze({phase,terminal,authorized:false,productionApplied:false})});
}
