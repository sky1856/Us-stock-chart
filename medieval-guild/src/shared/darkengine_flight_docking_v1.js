// Game docking guidance. Observations are in the target port's moving local frame:
// +Z points out of the port; distances m, velocities m/s, angles rad, time s.
// The host owns collision checks, attitude control and physical latch confirmation.
const defaults = Object.freeze({
  approachDistance: 8, corridorRadius: 0.4, captureDistance: 0.08,
  captureSpeed: 0.08, captureAngle: 0.035, captureAngularSpeed: 0.08,
  approachAngle: 0.15, maxSpeed: 2, maxClosingSpeed: 0.5,
  brakingAcceleration: 0.5, gain: 1, dwellSeconds: 0.3, maxSampleGap: 0.2
});
const finite = Number.isFinite;
const vector = v => Array.isArray(v) && v.length === 3 && finite(v[0]) && finite(v[1]) && finite(v[2]);
const norm = v => Math.hypot(...v);
const bound = (v, limit) => {
  const n = norm(v);
  return n > limit ? v.map(x => x / n * limit) : v;
};
function configOf(overrides) {
  const c = {...defaults, ...overrides};
  for (const k of Object.keys(defaults)) if (!finite(c[k]) || c[k] <= 0) throw new RangeError(k);
  if (c.captureDistance >= c.corridorRadius || c.corridorRadius >= c.approachDistance ||
      c.captureSpeed > c.maxClosingSpeed || c.maxClosingSpeed > c.maxSpeed ||
      c.captureAngle >= c.approachAngle || c.approachAngle > Math.PI)
    throw new RangeError('inconsistent docking limits');
  return Object.freeze(c);
}
function valid(o) {
  return o && vector(o.position) && vector(o.velocity) &&
    finite(o.attitudeError) && o.attitudeError >= 0 && o.attitudeError <= Math.PI &&
    finite(o.angularSpeed) && o.angularSpeed >= 0;
}
function evaluate(o, c) {
  if (!valid(o) || o.clearance !== true) return {phase:'hold', desiredVelocity:[0,0,0], eligible:false};
  const [x,y,z] = o.position;
  const lateral = Math.hypot(x,y);
  if (z < -c.captureDistance) return {phase:'abort', desiredVelocity:[0,0,0], eligible:false};
  const eligible = norm(o.position) <= c.captureDistance && norm(o.velocity) <= c.captureSpeed &&
    o.attitudeError <= c.captureAngle && o.angularSpeed <= c.captureAngularSpeed;
  if (eligible) return {phase:'capture', desiredVelocity:[0,0,0], eligible:true};
  const aligned = lateral <= c.corridorRadius && o.attitudeError <= c.approachAngle;
  const staging = !aligned;
  const goalZ = staging ? c.approachDistance : 0;
  const remaining = z-goalZ;
  const axialLimit = Math.min(c.maxClosingSpeed, Math.sqrt(2*c.brakingAcceleration*Math.abs(remaining)));
  // Never close the axial gap while outside the corridor below the staging plane.
  const vz = Math.sign(-remaining)*Math.min(c.gain*Math.abs(remaining),axialLimit);
  const axis = value => Math.sign(-value)*Math.min(c.maxSpeed,c.gain*Math.abs(value));
  const desiredVelocity = bound([axis(x),axis(y),vz],c.maxSpeed);
  return {phase:staging?'align':'approach',desiredVelocity,eligible:false};
}
export function dockingGuidance(observation, overrides={}) {
  return evaluate(observation,configOf(overrides));
}
export function createDockingSession({vehicleId,portId,limits={}}={}) {
  if (typeof vehicleId!=='string'||!vehicleId.trim()||typeof portId!=='string'||!portId.trim())
    throw new TypeError('docking identity');
  const c=configOf(limits);
  let state='approaching', lastTime=null, lastFrame=-1, readySince=null, pending=null;
  const hold=phase=>({state,phase,desiredVelocity:[0,0,0],request:null});
  function step(o) {
    if(state==='docked'||state==='aborted') return hold(state);
    if(!o||o.vehicleId!==vehicleId||o.portId!==portId||!Number.isSafeInteger(o.frame)||
       o.frame<0||!finite(o.time)||o.time<0||o.frame<=lastFrame||(lastTime!==null&&o.time<=lastTime))
      { readySince=null;pending=null;state='approaching';return hold('stale'); }
    const continuous=lastTime!==null && o.time-lastTime<=c.maxSampleGap && o.frame===lastFrame+1;
    lastFrame=o.frame; lastTime=o.time;
    const g=evaluate(o,c);
    if(g.phase==='abort'){state='aborted';pending=null;readySince=null;return hold('abort');}
    if(!g.eligible||!continuous){readySince=null;pending=null;state='approaching';}
    if(g.eligible){
      if(readySince===null)readySince=o.time;
      if(o.time-readySince>=c.dwellSeconds){
        if(!pending)pending=Object.freeze({vehicleId,portId,frame:o.frame});
        state='capture-requested';
      }
    }
    return {state,...g,request:pending};
  }
  function confirm(receipt) {
    if(state!=='capture-requested'||!pending||!receipt||receipt.latched!==true||
       receipt.vehicleId!==vehicleId||receipt.portId!==portId||receipt.frame!==pending.frame)
      return false;
    state='docked';pending=null;return true;
  }
  function abort(){if(state==='docked')return false;state='aborted';pending=null;readySince=null;return true;}
  return Object.freeze({step,confirm,abort,get state(){return state;}});
}
