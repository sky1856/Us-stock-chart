// CPU reference for front-to-back single-scattering compositing of piecewise
// homogeneous media. source is nonnegative linear RGB equilibrium radiance
// (in-scattered source / extinction), not emissivity. Zero extinction is vacuum.
// Host supplies ordered contiguous ray segments and opaque depth in ray units.
// No shadow sampling, multiple scattering, depth reconstruction or renderer ownership.
export const MODULE_ID='astra_volumetric_segment_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const bounded=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
const rgb=v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>bounded(v[i],1e6));
const equal=(a,b)=>a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2];
export function integrateVolumeSegments({segments,depth=Infinity,background=[0,0,0],tolerance=0}={}){
 if(!Array.isArray(segments)||segments.length>4096||!(depth===Infinity||bounded(depth,1e12))||!rgb(background)||!bounded(tolerance,1e6))throw new RangeError('invalid volume configuration');
 let remaining=depth,tau=0,clippedLength=0,clippedCells=0,maxSource=0;
 const runs=[];
 for(let i=0;i<segments.length;i++){
  const c=segments[i];
  if(!c||!bounded(c.length,1e6)||!bounded(c.extinction,1e3)||!rgb(c.source))throw new RangeError('invalid volume cell');
  const length=Math.min(remaining,c.length);
  remaining-=length;
  if(length===0)continue;
  clippedLength+=length;clippedCells++;
  if(c.extinction===0)continue;
  const optical=c.extinction*length;
  tau+=optical;
  maxSource=Math.max(maxSource,...c.source);
  const last=runs[runs.length-1];
  // Vacuum gaps do not alter transport; depth still accounts for them.
  if(last&&equal(last.source,c.source))last.tau+=optical;
  else runs.push({tau:optical,source:c.source});
 }
 const transmittance=Math.exp(-tau),scatter=[0,0,0];
 let T=1,evaluated=0,errorBound=0;
 for(const run of runs){
  if(tolerance>0&&T*maxSource<=tolerance){errorBound=T*maxSource;break;}
  const weight=T*(-Math.expm1(-run.tau));
  for(let j=0;j<3;j++)scatter[j]+=weight*run.source[j];
  T*=Math.exp(-run.tau);evaluated++;
 }
 const color=scatter.map((v,i)=>v+transmittance*background[i]);
 return Object.freeze({color:Object.freeze(color),scatter:Object.freeze(scatter),transmittance,opticalDepth:tau,
  clippedLength,clippedCells,mergedRuns:runs.length,evaluatedRuns:evaluated,
  earlyTerminated:evaluated<runs.length,errorBound});
}
// GLSL ES-compatible homogeneous step; host uses highp and supplies validated
// nonnegative optical depth and linear RGB. A small-tau series avoids cancellation.
// It is a reusable snippet, not a complete shader or a GPU benchmark.
export const VOLUME_STEP_GLSL=`
void astraVolumeStep(float tau, vec3 source, inout float T, inout vec3 scatter) {
  float a = tau < 0.001 ? tau * (1.0 - tau * (0.5 - tau / 6.0)) : 1.0 - exp(-tau);
  scatter += T * a * source;
  T *= exp(-tau);
}
`;
