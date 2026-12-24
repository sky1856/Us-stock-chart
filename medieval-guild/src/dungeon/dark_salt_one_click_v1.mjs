// One-click isolated rehearsal only. Never enables production features.
import {createDarkSaltEngine} from './dark_salt_engine_integration_v1.mjs';
import {createDarkSaltPilot} from './dark_salt_engine_pilot_v1.mjs';
export const MODULE_ID='dark_salt_one_click_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze(['dark_salt_engine_integration_v1','dark_salt_engine_pilot_v1'])});
function errorText(e){try{return String(e?.message??e).slice(0,180)}catch{return 'unprintable error'}}
// Copy only bounded own data elements; do not invoke caller methods or iterators.
function snapshotRequest(requested){
 if(!Array.isArray(requested))throw Error('pilot request');
 const n=Object.getOwnPropertyDescriptor(requested,'length')?.value;
 if(!Number.isSafeInteger(n)||n<0||n>3)throw Error('pilot request');
 const out=[];
 for(let i=0;i<n;i++){
  const d=Object.getOwnPropertyDescriptor(requested,String(i));
  if(!d||!Object.hasOwn(d,'value')||typeof d.value!=='string')throw Error('pilot request');
  out.push(d.value);
 }
 if(new Set(out).size!==out.length)throw Error('pilot request');
 return Object.freeze(out);
}
function checkSelection(report,manifest,selected,stage){
 if(report?.build!==manifest.build||report.manifestId!==manifest.id||report.scope!=='isolated'||!Array.isArray(report.rows)||report.rows.length!==manifest.modules.length)throw Error('selection report identity');
 const expected=new Map(manifest.modules.map(m=>[m.id,m.version])), seen=new Set(), wanted=new Set(selected);
 const valid=stage==='plan'?['candidate','already-applied','hold']:['applied-isolated','already-applied','hold','failed-rolled-back','failed-quarantined'];
 for(const row of report.rows){
  if(!expected.has(row.id)||expected.get(row.id)!==row.version||seen.has(row.id))throw Error('selection row identity');
  seen.add(row.id);
  if(wanted.has(row.id)?!valid.includes(row.status):row.status!=='not-requested')throw Error('selection status mismatch');
 }
 if(selected.some(id=>!seen.has(id)))throw Error('selection missing');
}
export function createDarkSaltOneClick({build,requested=[],faultId=null}={}){
 const selected=snapshotRequest(requested);
 const pilot=createDarkSaltPilot({build,requested:selected,faultId});
 const engine=createDarkSaltEngine(pilot.manifest,pilot.host);
 let phase='ready',promise=null,terminal=null;
 const history=[];
 function move(next){phase=next;history.push(next);}
 async function execute(){
  let plan=null,integration=null,cleanup=false,error=null;
  try{
   move('planning');plan=await engine.plan();checkSelection(plan,pilot.manifest,selected,'plan');
   move('applying');integration=await engine.run();checkSelection(integration,pilot.manifest,selected,'run');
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
