// Advisory wave planning only; no transaction execution or parallel safety attestation.
export const MODULE_ID='dark_salt_parallel_plan_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{1,63}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const ver=x=>typeof x==='string'&&x.length<=32&&/^[0-9]+\.[0-9]+\.[0-9]+$/.test(x);
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field:'+k);return d.value;}
function list(a,max){if(!Array.isArray(a))throw Error('list');const n=own(a,'length');if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('size');return Array.from({length:n},(_,i)=>own(a,String(i)));}
function ids(a){const b=list(a,128);if(!b.every(id)||new Set(b).size!==b.length)throw Error('id list');return b;}
export function planIntegrationWaves(manifest,plan,partitions=[],maxWidth=4){
 if(!Number.isSafeInteger(maxWidth)||maxWidth<1||maxWidth>16)throw Error('width');
 const build=own(manifest,'build'),manifestId=own(manifest,'id');
 if(!sha(build)||!id(manifestId)||own(plan,'build')!==build||own(plan,'manifestId')!==manifestId||own(plan,'scope')!=='isolated'||own(plan,'authorized')!==false||own(plan,'productionApplied')!==false)throw Error('identity');
 const modules=new Map(),states=new Map(),ports=new Map();
 for(const m of list(own(manifest,'modules'),256)){
  const key=own(m,'id'),version=own(m,'version'),deps=ids(own(m,'dependsOn')),conflicts=ids(own(m,'conflicts'));
  if(!id(key)||!ver(version)||modules.has(key)||deps.includes(key)||conflicts.includes(key))throw Error('module');
  modules.set(key,{version,deps,conflicts,eligible:own(m,'approved')===true&&own(m,'defaultOff')===false&&own(m,'requiresDevice')===false});
 }
 if(!modules.size)throw Error('empty');
 for(const [key,m] of modules)if([...m.deps,...m.conflicts].some(d=>!modules.has(d)))throw Error('unknown edge:'+key);
 for(const r of list(own(plan,'rows'),256)){
  const key=own(r,'id'),m=modules.get(key),status=own(r,'status');
  if(!m||states.has(key)||own(r,'version')!==m.version||!['candidate','already-applied','not-requested','hold'].includes(status))throw Error('plan row');
  if(status==='candidate'&&!m.eligible)throw Error('ineligible candidate');
  states.set(key,status);
 }
 if(states.size!==modules.size)throw Error('missing row');
 for(const p of list(partitions,256)){
  const key=own(p,'id'),locks=ids(own(p,'locks')),domain=own(p,'domain');
  if(!modules.has(key)||ports.has(key)||!id(domain)||!locks.length)throw Error('partition');
  ports.set(key,{locks,domain});
 }
 // Independent dependency validation; all edges must be acyclic, including held modules.
 const marks=new Map();function visit(k){if(marks.get(k)===1)throw Error('cycle');if(marks.get(k)===2)return;marks.set(k,1);for(const d of modules.get(k).deps)visit(d);marks.set(k,2);}
 for(const k of modules.keys())visit(k);
 const pending=new Set([...states].filter(([,s])=>s==='candidate').map(([k])=>k));
 const done=new Set([...states].filter(([,s])=>s==='already-applied').map(([k])=>k));
 const selected=new Set([...pending,...done]);
 for(const k of selected){const m=modules.get(k);if(m.deps.some(d=>!selected.has(d))||[...selected].some(c=>c!==k&&(m.conflicts.includes(c)||modules.get(c).conflicts.includes(k))))throw Error('inconsistent selected set');}
 for(const k of done)if(modules.get(k).deps.some(d=>!done.has(d)))throw Error('installed dependency');
 const waves=[];
 while(pending.size){
  const ready=[...pending].filter(k=>modules.get(k).deps.every(d=>done.has(d))).sort();
  if(!ready.length)throw Error('no ready candidate');
  const first=ready[0],p=ports.get(first),wave=[first];
  if(p){
   const domains=new Set([p.domain]),locks=new Set(p.locks);
   for(const k of ready.slice(1)){
    if(wave.length>=maxWidth)break;
    const x=ports.get(k);if(!x||domains.has(x.domain)||x.locks.some(l=>locks.has(l)))continue;
    wave.push(k);domains.add(x.domain);for(const l of x.locks)locks.add(l);
   }
  }
  // These waves describe hypothetical success; runtime must replan after every failure.
  waves.push(Object.freeze({index:waves.length+1,mode:wave.length>1?'parallel-candidate':'serial',ids:Object.freeze(wave)}));
  for(const k of wave){pending.delete(k);done.add(k);}
 }
 return Object.freeze({schema:'darksalt.integration-waves.v1',build,manifestId,waves:Object.freeze(waves),execution:'advisory-only',requiresReplanOnFailure:true,hostIsolationVerified:false,authorized:false,productionApplied:false});
}
