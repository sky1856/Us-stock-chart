// Pure host-driven lifecycle; no timers, game actions, or hardware attestation.
export const MODULE_ID='astra_device_qa_scenario_runner_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=x=>Number.isSafeInteger(x)&&x>=0;
const str=x=>typeof x==='string'&&x.length>0&&x.length<=256;
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field');return d.value;}
export function createDeviceQaScenarioRunner(plan){
 if(!Array.isArray(plan))throw Error('plan');const n=own(plan,'length');if(!int(n)||n<1||n>128)throw Error('length');
 const ids=new Set(),steps=Array.from({length:n},(_,i)=>{const p=own(plan,String(i)),id=own(p,'id'),timeoutMs=own(p,'timeoutMs');if(!str(id)||ids.has(id)||!int(timeoutMs)||timeoutMs===0)throw Error('step');ids.add(id);return Object.freeze({id,timeoutMs});});
 let index=0,last=-1,active=null,state='ready';const rows=[];
 const valid=t=>int(t)&&t>=last;
 function begin(t){
  if(state!=='ready'||!valid(t))return null;
  const step=steps[index],token=Object.freeze({id:step.id,index});
  active={token,start:t};last=t;state='running';return token;
 }
 function settle(t,outcome,reference){
  const elapsed=t-active.start;rows.push(Object.freeze({id:steps[index].id,outcome,elapsedMs:elapsed,reference}));
  active=null;last=t;index++;
  state=outcome==='pass'?(index===steps.length?'completed':'ready'):'blocked';return true;
 }
 function finish(token,t,outcome,reference){
  if(state!=='running'||token!==active.token||!valid(t)||!['pass','fail','unknown'].includes(outcome)||!(outcome==='unknown'?reference===null||str(reference):str(reference)))return false;
  if(t-active.start>=steps[index].timeoutMs)return settle(t,'timeout',null);
  return settle(t,outcome,reference);
 }
 function tick(t){
  if(state!=='running'||!valid(t))return false;
  if(t-active.start>=steps[index].timeoutMs)return settle(t,'timeout',null);
  last=t;return false;
 }
 function cancel(t){
  if(!valid(t)||!['ready','running'].includes(state))return false;
  if(active){rows.push(Object.freeze({id:steps[index].id,outcome:'cancelled',elapsedMs:t-active.start,reference:null}));active=null;index++;}
  last=t;state='cancelled';return true;
 }
 function snapshot(){return Object.freeze({state,lastTimeMs:last,activeId:active?active.token.id:null,remaining:steps.length-index-(active?1:0),records:Object.freeze(rows.slice()),attested:false});}
 return Object.freeze({begin,finish,tick,cancel,snapshot});
}
