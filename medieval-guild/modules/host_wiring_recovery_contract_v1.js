// Dark Muse Engine — host wiring & failure recovery contract v1.1.0
// Pure logic/metadata only. No DOM, no imports, no Math.random().
// This module never proves host wiring: verified/applied stay false until a
// real host supplies readback evidence outside this contract. Digests here are
// tamper-evident fingerprints (FNV-1a), NOT authentication.
// v1.1.0 (DOT HOLD 8282980779): every wiring/recovery attempt is bound to a
// host-issued attempt token, so a late result from a previous attempt (same
// generation, new eventId) is rejected as stale_attempt; phase/module
// invariants are validated on every entry point, so a forged phase alone
// (e.g. idle+pending relabelled ready) never passes; dispose has a reserved
// ledger slot and recovery compacts the event ledger into tombstone digests,
// so a saturated ledger can always dispose or recover. The token binds an
// attempt, it does not authenticate the host.
export const BLOCK_META = Object.freeze({
  id: 'host_wiring_recovery_contract_v1', version: '1.1.0', kind: 'pure',
  verified: false, applied: false, mergeAllowed: false,
});
const MAX_MODULES = 64, MAX_DEPS = 16, MAX_EVENTS = 256, MAX_FAILURES = 128;
// Reserved ledger capacity: dispose may use one slot past MAX_EVENTS, and
// recovery compacts the ledger, so saturation never blocks a safe exit.
const MAX_EVENTS_RESERVED = MAX_EVENTS + 1;
const MAX_RECOVERY_ATTEMPTS = 8, MAX_TOMBSTONES = 4096;
const MAX_ID = 64, MAX_STR = 128, MAX_TIMEOUT = 60000, MAX_DURATION = 3600000;
const KINDS = new Set(['pure', 'lifecycle']);
const PHASES = new Set(['idle','wiring','ready','degraded','failed','recovering','disposed']);
const MSTATUS = new Set(['pending','inited','failed','skipped','disposed']);
const fail = (reason, extra={}) => Object.freeze({ ok:false, reason, verified:false, applied:false, ...extra });
const isPlain = v => { if(!v||typeof v!=='object'||Array.isArray(v)) return false; const p=Object.getPrototypeOf(v); return p===Object.prototype||p===null; };
// Snapshot plain data through own descriptors; never invoke getters/toString.
function snap(v, depth=0){
  if(depth>8) throw new Error('too_deep');
  if(v===null||typeof v==='number'||typeof v==='boolean') return v;
  if(typeof v==='string'){ if(v.length>4096) throw new Error('string_too_long'); return v; }
  if(Array.isArray(v)){
    const keys=Reflect.ownKeys(v);
    for(const k of keys){ if(k==='length') continue; if(typeof k!=='string'||!/^(0|[1-9]\d*)$/.test(k)) throw new Error('array_extra_key'); }
    if(v.length>1024) throw new Error('array_too_long');
    const out=[];
    for(let i=0;i<v.length;i++){ const d=Object.getOwnPropertyDescriptor(v,String(i)); if(!d||!('value' in d)) throw new Error('array_hole_or_getter'); out.push(snap(d.value,depth+1)); }
    return out;
  }
  if(isPlain(v)){
    const out={};
    for(const k of Reflect.ownKeys(v)){
      if(typeof k!=='string') throw new Error('symbol_key');
      if(k==='__proto__'||k==='constructor'||k==='prototype') throw new Error('proto_key');
      const d=Object.getOwnPropertyDescriptor(v,k);
      if(!d||!('value' in d)) throw new Error('getter');
      out[k]=snap(d.value,depth+1);
    }
    return out;
  }
  throw new Error('not_plain');
}
function trySnap(v){ try{ return {ok:true,value:snap(v)}; }catch(e){ return {ok:false,reason:'hostile_input:'+e.message}; } }
const validId = s => typeof s==='string' && s.length>=1 && s.length<=MAX_ID && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s);
const validStr = (s,max=MAX_STR) => typeof s==='string' && s.length>=1 && s.length<=max;
const validInt = (n,min,max) => Number.isSafeInteger(n)&&n>=min&&n<=max;
const validToken = t => typeof t==='string' && t.length>=8 && t.length<=128 && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(t);
const validDigest = d => typeof d==='string' && /^fnv1a:[0-9a-f]{8}:\d{1,7}$/.test(d);
// Two independent FNV variants + length: tombstone key for compacted eventIds.
function strongDigest(str){
  let a=0x811c9dc5, b=0x811c9dc5;
  for(let i=0;i<str.length;i++){ const ch=str.charCodeAt(i);
    a^=ch; a=Math.imul(a,0x01000193)>>>0;
    b=(Math.imul(b,0x01000193)^ch)>>>0; }
  return 'fnv2:'+a.toString(16).padStart(8,'0')+b.toString(16).padStart(8,'0')+':'+str.length;
}
const validTombstone = d => typeof d==='string' && /^fnv2:[0-9a-f]{16}:\d{1,3}$/.test(d);
function canonical(v){
  if(v===null||typeof v!=='object') return JSON.stringify(v);
  if(Array.isArray(v)) return '['+v.map(canonical).join(',')+']';
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
export function digestOf(v){
  const s=canonical(v); let h=0x811c9dc5;
  for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,0x01000193)>>>0; }
  return 'fnv1a:'+h.toString(16).padStart(8,'0')+':'+s.length;
}
function deepFreeze(v){ if(v&&typeof v==='object'){ for(const k of Object.keys(v)) deepFreeze(v[k]); Object.freeze(v);} return v; }

// ---- Contract creation: module DAG + host evidence binding ----
export function createContract(input){
  const s=trySnap(input); if(!s.ok) return fail(s.reason);
  const c=s.value;
  if(!isPlain(c)||!Array.isArray(c.modules)) return fail('modules_required');
  if(c.modules.length<1||c.modules.length>MAX_MODULES) return fail('module_count_out_of_range');
  if(!validStr(c.headSha,64)||!/^[0-9a-f]{7,64}$/.test(c.headSha)) return fail('head_sha_invalid');
  if(!validStr(c.catalogDigest)) return fail('catalog_digest_required');
  const byId=new Map();
  for(const m of c.modules){
    if(!isPlain(m)||!validId(m.id)) return fail('module_id_invalid');
    if(byId.has(m.id)) return fail('duplicate_module:'+m.id);
    if(!validStr(m.version,32)) return fail('module_version_invalid:'+m.id);
    if(!KINDS.has(m.kind)) return fail('module_kind_invalid:'+m.id);
    if(typeof m.required!=='boolean') return fail('module_required_invalid:'+m.id);
    if(!validInt(m.timeoutMs,1,MAX_TIMEOUT)) return fail('module_timeout_invalid:'+m.id);
    if(!Array.isArray(m.deps)||m.deps.length>MAX_DEPS) return fail('module_deps_invalid:'+m.id);
    if(new Set(m.deps).size!==m.deps.length) return fail('duplicate_dep:'+m.id);
    for(const d of m.deps){ if(!validId(d)||d===m.id) return fail('dep_invalid:'+m.id); }
    byId.set(m.id,Object.freeze({id:m.id,version:m.version,kind:m.kind,required:m.required,timeoutMs:m.timeoutMs,deps:Object.freeze([...m.deps].sort())}));
  }
  for(const m of byId.values()) for(const d of m.deps) if(!byId.has(d)) return fail('dep_missing:'+d);
  // Topological order (deps first), deterministic; cycle = fail closed.
  const order=[], mark=new Map();
  const visit=id=>{ const st=mark.get(id); if(st==='done')return true; if(st==='open')return false; mark.set(id,'open');
    for(const d of byId.get(id).deps) if(!visit(d)) return false;
    mark.set(id,'done'); order.push(id); return true; };
  for(const id of [...byId.keys()].sort()) if(!visit(id)) return fail('dependency_cycle');
  const modules=order.map(id=>byId.get(id));
  const contractDigest=digestOf({headSha:c.headSha,catalogDigest:c.catalogDigest,modules});
  return deepFreeze({ok:true,verified:false,applied:false,headSha:c.headSha,catalogDigest:c.catalogDigest,
    modules,order:Object.freeze(order),contractDigest});
}
function dependentsOf(contract,id){
  const out=new Set(); let grew=true;
  while(grew){ grew=false; for(const m of contract.modules){ if(m.id!==id&&!out.has(m.id)&&m.deps.some(d=>d===id||out.has(d))){out.add(m.id);grew=true;} } }
  return contract.order.filter(x=>out.has(x));
}

// ---- State ----
export function createState(contractInput){
  const s=trySnap(contractInput); if(!s.ok) return fail(s.reason);
  const c=s.value;
  if(!c||c.ok!==true||!Array.isArray(c.modules)||!validStr(c.contractDigest)) return fail('contract_invalid');
  // Re-derive contract to reject forged/tampered contract objects.
  const re=createContract({headSha:c.headSha,catalogDigest:c.catalogDigest,modules:c.modules});
  if(!re.ok||re.contractDigest!==c.contractDigest) return fail('contract_digest_mismatch');
  const modules={}; for(const m of re.modules) modules[m.id]='pending';
  return deepFreeze({ok:true,verified:false,applied:false,contract:re,phase:'idle',generation:0,revision:0,
    modules,failures:[],events:{},checkpoint:null,recoveryAttempts:0,
    attemptSeq:0,attemptToken:null,attemptTokenHistory:[],
    ledgerEpoch:0,ledgerEpochDigest:null,compactedEventIds:[]});
}
function validateState(st){
  if(!isPlain(st)||st.ok!==true||!PHASES.has(st.phase)) return 'state_invalid';
  if(!validInt(st.generation,0,1e9)||!validInt(st.revision,0,1e9)) return 'state_counter_invalid';
  if(!validInt(st.recoveryAttempts,0,MAX_RECOVERY_ATTEMPTS)) return 'state_counter_invalid';
  if(!isPlain(st.modules)||!Array.isArray(st.failures)||st.failures.length>MAX_FAILURES) return 'state_shape_invalid';
  if(!isPlain(st.events)||Object.keys(st.events).length>MAX_EVENTS_RESERVED) return 'state_events_invalid';
  for(const [k,v] of Object.entries(st.events)) if(!validId(k)||!validDigest(v)) return 'state_event_entry_invalid';
  // The reserved slot past MAX_EVENTS exists only for the terminal dispose.
  if(Object.keys(st.events).length>MAX_EVENTS&&st.phase!=='disposed') return 'state_events_reserved_misuse';
  if(!Array.isArray(st.compactedEventIds)||st.compactedEventIds.length>MAX_TOMBSTONES) return 'state_tombstones_invalid';
  if(new Set(st.compactedEventIds).size!==st.compactedEventIds.length) return 'state_tombstones_duplicate';
  for(const d of st.compactedEventIds) if(!validTombstone(d)) return 'state_tombstone_invalid';
  if(!validInt(st.ledgerEpoch,0,MAX_RECOVERY_ATTEMPTS)) return 'state_epoch_invalid';
  if((st.ledgerEpoch===0)!==(st.ledgerEpochDigest===null)) return 'state_epoch_digest_mismatch';
  if(st.ledgerEpochDigest!==null&&!validDigest(st.ledgerEpochDigest)) return 'state_epoch_digest_invalid';
  const re=createContract({headSha:st.contract?.headSha,catalogDigest:st.contract?.catalogDigest,modules:st.contract?.modules});
  if(!re.ok||re.contractDigest!==st.contract.contractDigest) return 'state_contract_mismatch';
  for(const m of re.modules) if(!MSTATUS.has(st.modules[m.id])) return 'state_module_status_invalid';
  if(Object.keys(st.modules).length!==re.modules.length) return 'state_module_count_mismatch';
  // Attempt binding: one host-issued token per attempt, never reused.
  if(!validInt(st.attemptSeq,0,MAX_RECOVERY_ATTEMPTS+1)) return 'state_attempt_invalid';
  if(!Array.isArray(st.attemptTokenHistory)||st.attemptTokenHistory.length!==st.attemptSeq) return 'state_attempt_history_invalid';
  if(new Set(st.attemptTokenHistory).size!==st.attemptTokenHistory.length) return 'state_attempt_token_reused';
  for(const t of st.attemptTokenHistory) if(!validToken(t)) return 'state_attempt_token_invalid';
  if(st.attemptSeq===0){ if(st.attemptToken!==null) return 'state_attempt_token_unexpected'; }
  else if(st.attemptToken!==st.attemptTokenHistory[st.attemptSeq-1]) return 'state_attempt_token_mismatch';
  if(st.attemptSeq>0&&st.recoveryAttempts!==st.attemptSeq-1) return 'state_attempt_recovery_mismatch';
  if(st.attemptSeq===0&&st.recoveryAttempts!==0) return 'state_attempt_recovery_mismatch';
  if((st.attemptSeq===0)!==(st.generation===0)) return 'state_generation_attempt_mismatch';
  if(st.ledgerEpoch>st.recoveryAttempts) return 'state_epoch_recovery_mismatch';
  // Failure records must describe this contract's modules.
  const byId=new Map(re.modules.map(m=>[m.id,m]));
  for(const f of st.failures){
    if(!isPlain(f)||!byId.has(f.moduleId)||!validStr(f.reason)) return 'state_failure_invalid';
    if(f.required!==byId.get(f.moduleId).required) return 'state_failure_required_mismatch';
    if(!validInt(f.generation,1,1e9)||f.generation>st.generation) return 'state_failure_generation_invalid';
    if(!validInt(f.attemptSeq,1,Math.max(1,st.attemptSeq))) return 'state_failure_attempt_invalid';
  }
  // Checkpoint only ever records the current attempt of a settled state.
  if(st.checkpoint!==null){
    const cp=st.checkpoint;
    if(!isPlain(cp)||cp.generation!==st.generation||cp.contractDigest!==re.contractDigest) return 'state_checkpoint_invalid';
    if(cp.attemptToken!==st.attemptToken||!validStr(cp.digest)) return 'state_checkpoint_attempt_mismatch';
    if(!validInt(cp.revision,0,1e9)||cp.revision>st.revision) return 'state_checkpoint_revision_invalid';
    if(st.phase!=='ready'&&st.phase!=='degraded'&&st.phase!=='disposed') return 'state_checkpoint_phase_mismatch';
  }
  // Phase/module invariants: a relabelled phase never passes on its own.
  const counts={pending:0,inited:0,failed:0,skipped:0,disposed:0};
  for(const m of re.modules) counts[st.modules[m.id]]++;
  const requiredFailed=re.modules.filter(m=>m.required&&st.modules[m.id]==='failed');
  const failedAncestor=new Set();
  for(const m of requiredFailed) for(const d of dependentsOf(re,m.id)) failedAncestor.add(d);
  for(const m of re.modules){
    const status=st.modules[m.id];
    if(status==='inited'||status==='failed'){
      // A result was accepted only with deps ready; deps never regress.
      for(const d of m.deps){ const ds=st.modules[d];
        if(ds!=='inited'&&!(ds==='skipped'&&!byId.get(d).required)) return 'state_dep_invariant:'+m.id; }
    }
    if(status==='failed'&&!m.required) return 'state_failed_optional:'+m.id;
    if(status==='skipped'&&m.required&&!failedAncestor.has(m.id)) return 'state_skipped_required_without_failure:'+m.id;
    if(status==='pending'&&failedAncestor.has(m.id)) return 'state_pending_dependent_of_failure:'+m.id;
    if(status==='skipped'&&!m.required&&!failedAncestor.has(m.id)){
      for(const d of m.deps){ const ds=st.modules[d];
        if(ds!=='inited'&&!(ds==='skipped'&&!byId.get(d).required)) return 'state_dep_invariant:'+m.id; }
    }
  }
  switch(st.phase){
    case 'idle':
      if(counts.pending!==re.modules.length||st.revision!==0||st.attemptSeq!==0) return 'state_phase_invariant:idle';
      if(Object.keys(st.events).length||st.failures.length||st.checkpoint!==null) return 'state_phase_invariant:idle';
      break;
    case 'wiring':
      if(st.attemptSeq!==1||counts.pending<1||counts.failed||counts.disposed) return 'state_phase_invariant:wiring';
      break;
    case 'recovering':
      if(st.recoveryAttempts<1||counts.pending<1||counts.failed||counts.disposed) return 'state_phase_invariant:recovering';
      break;
    case 'ready':
      if(counts.inited!==re.modules.length) return 'state_phase_invariant:ready';
      break;
    case 'degraded':
      if(counts.pending||counts.failed||counts.disposed||counts.skipped<1) return 'state_phase_invariant:degraded';
      if(re.modules.some(m=>m.required&&st.modules[m.id]!=='inited')) return 'state_phase_invariant:degraded';
      break;
    case 'failed':
      if(requiredFailed.length<1||counts.disposed) return 'state_phase_invariant:failed';
      break;
    case 'disposed':
      if(counts.disposed!==re.modules.length) return 'state_phase_invariant:disposed';
      break;
  }
  return null;
}
function nextState(st,patch,eventId,eventDigest){
  const {events:baseEvents,...rest}=patch;
  const events={...(baseEvents??st.events),[eventId]:eventDigest};
  return deepFreeze({...st,...rest,revision:st.revision+1,events,verified:false,applied:false});
}

// ---- Event application (exactly once per eventId) ----
export function applyEvent(stateInput,eventInput){
  const ss=trySnap(stateInput); if(!ss.ok) return fail(ss.reason);
  const es=trySnap(eventInput); if(!es.ok) return fail(es.reason);
  const st=ss.value, ev=es.value;
  const bad=validateState(st); if(bad) return fail(bad);
  if(!isPlain(ev)||!validId(ev.eventId)||!validStr(ev.type,32)) return fail('event_invalid');
  const evDigest=digestOf(ev);
  if(Object.prototype.hasOwnProperty.call(st.events,ev.eventId)){
    return st.events[ev.eventId]===evDigest
      ? deepFreeze({ok:true,duplicate:true,state:st,verified:false,applied:false})
      : fail('event_id_conflict');
  }
  // Compacted eventIds stay exactly-once via tombstones: exact replays and
  // variants of a pre-compaction event are both rejected, never re-applied.
  if(st.compactedEventIds.includes(strongDigest(ev.eventId))) return fail('event_id_compacted_replay');
  // Reserved path: a saturated ledger never blocks dispose or recovery.
  if(Object.keys(st.events).length>=MAX_EVENTS&&ev.type!=='dispose'&&ev.type!=='request_recovery')
    return fail('event_ledger_full');
  if(st.phase==='disposed'&&ev.type!=='dispose') return fail('disposed_terminal');
  const contract=st.contract;
  const done=(patch,extra={})=>deepFreeze({ok:true,duplicate:false,state:nextState(st,patch,ev.eventId,evDigest),verified:false,applied:false,...extra});

  switch(ev.type){
    case 'begin_wiring':{
      if(st.phase!=='idle') return fail('begin_wiring_requires_idle');
      if(!validInt(ev.generation,1,1e9)) return fail('generation_invalid');
      // Evidence must bind to this exact contract; self-claimed verified is ignored/rejected.
      if(ev.headSha!==contract.headSha||ev.catalogDigest!==contract.catalogDigest||ev.contractDigest!==contract.contractDigest)
        return fail('evidence_binding_mismatch');
      if(ev.verified===true||ev.applied===true) return fail('self_claimed_verified_rejected');
      if(!validToken(ev.attemptToken)) return fail('attempt_token_invalid');
      return done({phase:'wiring',generation:ev.generation,attemptSeq:1,
        attemptToken:ev.attemptToken,attemptTokenHistory:[ev.attemptToken]});
    }
    case 'module_result':{
      if(st.phase!=='wiring'&&st.phase!=='recovering') return fail('module_result_wrong_phase');
      if(ev.generation!==st.generation) return fail('stale_generation');
      // Late results from a previous attempt carry its token, not this one.
      if(ev.attemptToken!==st.attemptToken) return fail('stale_attempt');
      const m=contract.modules.find(x=>x.id===ev.moduleId); if(!m) return fail('module_unknown');
      // Terminal within an attempt: only pending modules accept a result.
      if(st.modules[m.id]!=='pending') return fail('module_result_not_pending');
      if(typeof ev.ok!=='boolean'||!validInt(ev.durationMs,0,MAX_DURATION)) return fail('module_result_invalid');
      if(ev.durationMs>m.timeoutMs&&ev.ok) return fail('module_timeout_exceeded_claimed_ok');
      // Deps must be inited (or skipped optional) before a dependent inits.
      for(const d of m.deps){ const ds=st.modules[d]; if(ds!=='inited'&&ds!=='skipped') return fail('dep_not_ready:'+d); }
      const modules={...st.modules};
      let failures=st.failures;
      if(ev.ok){ modules[m.id]='inited'; }
      else{
        if(!validStr(ev.reason)) return fail('failure_reason_required');
        modules[m.id]=m.required?'failed':'skipped';
        failures=[...st.failures,{moduleId:m.id,reason:ev.reason,generation:st.generation,attemptSeq:st.attemptSeq,required:m.required}].slice(-MAX_FAILURES);
        // Dependents of a failed required module cannot proceed.
        if(m.required) for(const dep of dependentsOf(contract,m.id)) if(modules[dep]==='pending') modules[dep]='skipped';
      }
      const requiredFailed=contract.modules.some(x=>x.required&&modules[x.id]==='failed');
      const pending=contract.modules.some(x=>modules[x.id]==='pending');
      const optionalSkipped=contract.modules.some(x=>!x.required&&modules[x.id]==='skipped');
      const phase=requiredFailed?'failed':pending?st.phase:(optionalSkipped?'degraded':'ready');
      return done({modules,failures,phase});
    }
    case 'checkpoint':{
      if(st.phase!=='ready'&&st.phase!=='degraded') return fail('checkpoint_requires_ready');
      if(ev.generation!==st.generation) return fail('stale_generation');
      if(ev.attemptToken!==st.attemptToken) return fail('stale_attempt');
      if(st.checkpoint!==null) return fail('checkpoint_already_recorded');
      if(!validStr(ev.digest)||ev.digest!==ev.readbackDigest) return fail('checkpoint_readback_mismatch');
      return done({checkpoint:{generation:st.generation,revision:st.revision,digest:ev.digest,
        contractDigest:contract.contractDigest,attemptToken:st.attemptToken}});
    }
    case 'request_recovery':{
      if(st.phase!=='failed') return fail('recovery_requires_failed');
      if(!validInt(ev.maxAttempts,1,10)) return fail('max_attempts_invalid');
      if(st.recoveryAttempts>=ev.maxAttempts||st.recoveryAttempts>=MAX_RECOVERY_ATTEMPTS)
        return fail('recovery_attempts_exhausted');
      if(!validToken(ev.attemptToken)) return fail('attempt_token_invalid');
      if(st.attemptTokenHistory.includes(ev.attemptToken)) return fail('attempt_token_reused');
      const plan=recoveryPlan(st);
      if(!plan.ok) return plan;
      const modules={...st.modules};
      for(const id of plan.reinit) modules[id]='pending';
      // Compact the ledger into tombstones so recovery always has room for
      // the new attempt's results, however saturated the old ledger was.
      const tombstones=[...st.compactedEventIds,
        ...Object.keys(st.events).map(strongDigest)];
      if(tombstones.length>MAX_TOMBSTONES) return fail('event_tombstones_full');
      return done({phase:'recovering',modules,recoveryAttempts:st.recoveryAttempts+1,
        attemptSeq:st.attemptSeq+1,attemptToken:ev.attemptToken,
        attemptTokenHistory:[...st.attemptTokenHistory,ev.attemptToken],
        events:{},compactedEventIds:tombstones,
        ledgerEpoch:st.ledgerEpoch+1,ledgerEpochDigest:digestOf(st.events)},{plan});
    }
    case 'dispose':{
      if(st.phase==='disposed') return deepFreeze({ok:true,duplicate:true,state:st,verified:false,applied:false});
      const modules={}; for(const m of contract.modules) modules[m.id]='disposed';
      const plan=disposePlan(st);
      return done({phase:'disposed',modules},{plan});
    }
    default: return fail('event_type_unknown');
  }
}
// Recovery: dispose failed+dependents in reverse topo, reinit in topo order.
export function recoveryPlan(stateInput){
  const ss=trySnap(stateInput); if(!ss.ok) return fail(ss.reason);
  const st=ss.value; const bad=validateState(st); if(bad) return fail(bad);
  const failed=st.contract.order.filter(id=>st.modules[id]==='failed');
  const affected=new Set(failed);
  for(const id of failed) for(const d of dependentsOf(st.contract,id)) affected.add(d);
  const reinit=st.contract.order.filter(id=>affected.has(id));
  return deepFreeze({ok:true,verified:false,applied:false,
    disposeOrder:Object.freeze([...reinit].reverse()),reinit:Object.freeze(reinit),
    checkpoint:st.checkpoint,requiresCheckpoint:st.checkpoint===null});
}
export function disposePlan(stateInput){
  const ss=trySnap(stateInput); if(!ss.ok) return fail(ss.reason);
  const st=ss.value; const bad=validateState(st); if(bad) return fail(bad);
  const live=st.contract.order.filter(id=>st.modules[id]==='inited');
  return deepFreeze({ok:true,verified:false,applied:false,disposeOrder:Object.freeze([...live].reverse())});
}
// Wiring readiness report: distinguishes ready/degraded/failed; never verified.
export function wiringReport(stateInput){
  const ss=trySnap(stateInput); if(!ss.ok) return fail(ss.reason);
  const st=ss.value; const bad=validateState(st); if(bad) return fail(bad);
  const counts={pending:0,inited:0,failed:0,skipped:0,disposed:0};
  for(const id of st.contract.order) counts[st.modules[id]]++;
  return deepFreeze({ok:true,verified:false,applied:false,phase:st.phase,generation:st.generation,
    attemptSeq:st.attemptSeq,recoveryAttempts:st.recoveryAttempts,
    revision:st.revision,counts,hasCheckpoint:st.checkpoint!==null,
    hostReadbackRequired:true,deviceVerification:'excluded_not_performed'});
}
export function serialize(stateInput){
  const ss=trySnap(stateInput); if(!ss.ok) return fail(ss.reason);
  const st=ss.value; const bad=validateState(st); if(bad) return fail(bad);
  const body={contract:st.contract,phase:st.phase,generation:st.generation,revision:st.revision,
    modules:st.modules,failures:st.failures,events:st.events,checkpoint:st.checkpoint,recoveryAttempts:st.recoveryAttempts,
    attemptSeq:st.attemptSeq,attemptToken:st.attemptToken,attemptTokenHistory:st.attemptTokenHistory,
    ledgerEpoch:st.ledgerEpoch,ledgerEpochDigest:st.ledgerEpochDigest,compactedEventIds:st.compactedEventIds};
  const text=JSON.stringify({body,digest:digestOf(body)});
  if(text.length>100000) return fail('serialize_too_large');
  return deepFreeze({ok:true,text,verified:false,applied:false});
}
export function restore(text,expected){
  if(typeof text!=='string'||text.length>100000) return fail('restore_input_invalid');
  let parsed; try{ parsed=JSON.parse(text); }catch{ return fail('restore_parse_failed'); }
  const s=trySnap(parsed); if(!s.ok) return fail(s.reason);
  const {body,digest}=s.value;
  if(!isPlain(body)||digestOf(body)!==digest) return fail('restore_digest_mismatch');
  const es=trySnap(expected); if(!es.ok) return fail(es.reason);
  // Authority expectation required: contract + minimum revision, no rollback.
  if(!isPlain(es.value)||es.value.contractDigest!==body.contract?.contractDigest) return fail('restore_contract_expectation_mismatch');
  if(!validInt(es.value.minRevision,0,1e9)||body.revision<es.value.minRevision) return fail('restore_revision_rollback');
  const st=deepFreeze({ok:true,verified:false,applied:false,...body});
  const bad=validateState(st); if(bad) return fail(bad);
  return deepFreeze({ok:true,state:st,verified:false,applied:false});
}
