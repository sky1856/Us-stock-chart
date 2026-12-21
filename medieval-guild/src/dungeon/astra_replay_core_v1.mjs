// ASTRA Replay Core v1: synchronous, isolated deterministic simulation.
export const VERSION = 1;
function canonical(v, seen = new Set()) {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number' && Number.isFinite(v)) return JSON.stringify(v);
  if (!v || typeof v !== 'object' || seen.has(v)) throw new TypeError('invalid JSON state');
  seen.add(v);
  let out;
  if (Array.isArray(v)) {
    if (Object.keys(v).length !== v.length) throw new TypeError('invalid array');
    out = '[' + Array.from(v, x => canonical(x, seen)).join(',') + ']';
  } else {
    if (![Object.prototype,null].includes(Object.getPrototypeOf(v))) throw new TypeError('invalid object');
    out = '{' + Object.keys(v).sort().map(k => JSON.stringify(k)+':'+canonical(v[k],seen)).join(',') + '}';
  }
  seen.delete(v); return out;
}
const clone = v => JSON.parse(canonical(v));
export function checksum(v) {
  const s = canonical(v); let h = 2166136261;
  for (let i=0;i<s.length;i++) h = Math.imul(h ^ s.charCodeAt(i),16777619);
  return (h>>>0).toString(16).padStart(8,'0');
}
function run({initialState,seed,stepMs,inputs}, step, expected) {
  if (!Number.isInteger(seed)||seed<0||seed>0xffffffff||!Number.isFinite(stepMs)||stepMs<=0||!Array.isArray(inputs)||typeof step!=='function') throw new TypeError('invalid replay configuration');
  let state=clone(initialState), rng=seed>>>0;
  const frames=[];
  const random=()=>{rng=(rng+0x6D2B79F5)>>>0;let t=rng;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  for(let tick=0;tick<inputs.length;tick++) {
    const input=clone(inputs[tick]); let active=true;
    try { state=clone(step(state,input,{tick,stepMs,random:()=>{if(!active)throw new Error('expired RNG');return random();}})); }
    catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      if (expected) return {ok:false,tick,reason,kind:'step-or-state-error'};
      throw Object.assign(new Error(`Replay tick ${tick}: ${reason}`, {cause}), {tick});
    } finally {active=false;}
    const hash=checksum({state,rng}); frames.push({tick,hash});
    if(expected && expected[tick].hash!==hash) return {ok:false,tick,expected:expected[tick].hash,actual:hash};
  }
  return {ok:true,frames,state};
}
export function recordReplay(config,step) {
  const data=clone({initialState:config.initialState,seed:config.seed,stepMs:config.stepMs,inputs:config.inputs});
  const result=run(data,step); return {version:VERSION,...data,frames:result.frames};
}
export function verifyReplay(tape,step) {
  const data=clone(tape);
  if(data.version!==VERSION||!Array.isArray(data.inputs)||!Array.isArray(data.frames)||data.frames.length!==data.inputs.length||data.frames.some((f,i)=>!f||f.tick!==i||typeof f.hash!=='string'||!/^[0-9a-f]{8}$/.test(f.hash))) throw new TypeError('invalid replay tape');
  return run(data,step,data.frames);
}
