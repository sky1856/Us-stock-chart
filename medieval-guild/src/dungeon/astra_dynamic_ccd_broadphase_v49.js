// ASTRA Dynamic CCD Broadphase v1.0.1 — immutable per-substep actor snapshot.
// Conservative XZ swept AABB grid + full 3D AABB filter. Use #502 narrowphase
// for actual contact times. Oversized spans and exhausted index capacity fall
// back to explicit scanning; no target may be silently discarded.
export const MODULE_ID='astra_dynamic_ccd_broadphase_v49';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const MAX=1e6,MIN_RADIUS=1e-6;
const int=(x,k,min,max)=>{if(!Number.isSafeInteger(x)||x<min||x>max)throw new RangeError(k);return x;};
const num=(x,k,min,max)=>{if(!Number.isFinite(x)||x<min||x>max)throw new RangeError(k);return x;};
function vec(v,k){if(!Array.isArray(v)||v.length!==3||![0,1,2].every(i=>Number.isFinite(v[i])&&Math.abs(v[i])<=MAX))throw new TypeError(k);return Object.freeze(v.slice());}
function radius(r){return num(r,'radius',MIN_RADIUS,MAX);}
function padding(r,lo,hi){return 1e-8*Math.max(1,r)+64*Number.EPSILON*Math.max(1,Math.abs(lo),Math.abs(hi));}
function bounds(points,r){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const p of points)for(let j=0;j<3;j++){min[j]=Math.min(min[j],p[j]);max[j]=Math.max(max[j],p[j]);}
 for(let j=0;j<3;j++){const pad=padding(r,min[j],max[j]);min[j]-=r+pad;max[j]+=r+pad;}
 return {min,max};
}
function overlap(a,b){return a.min[0]<=b.max[0]&&a.max[0]>=b.min[0]&&a.min[1]<=b.max[1]&&a.max[1]>=b.min[1]&&a.min[2]<=b.max[2]&&a.max[2]>=b.min[2];}
function span(b,size){return {x0:Math.floor(b.min[0]/size),x1:Math.floor(b.max[0]/size),z0:Math.floor(b.min[2]/size),z1:Math.floor(b.max[2]/size)};}
function count(s){return (s.x1-s.x0+1)*(s.z1-s.z0+1);}
const key=(x,z)=>x+','+z;
const add=(a,b)=>a.map((x,i)=>x+b[i]);
export function createDynamicCcdSnapshot(targets,{cellSize=4,maxTargets=65536,maxCellsPerTarget=128,maxCellsPerQuery=4096,maxReferences=262144}={}){
 if(!Array.isArray(targets))throw new TypeError('targets');
 num(cellSize,'cellSize',.01,MAX);int(maxTargets,'maxTargets',1,65536);int(maxCellsPerTarget,'maxCellsPerTarget',1,65536);int(maxCellsPerQuery,'maxCellsPerQuery',1,65536);int(maxReferences,'maxReferences',0,1048576);
 if(targets.length>maxTargets)throw new RangeError('target capacity');
 const rows=[],slots=new Set(),grid=new Map(),overflow=[];let references=0;
 // Snapshot only #502 geometry/identity fields; metadata is resolved by live
 // slot+generation at damage commit. Caller changes require a new snapshot.
 for(const c of targets){
  if(!c||typeof c!=='object')throw new TypeError('target');
  const slot=int(c.slot,'slot',0,Number.MAX_SAFE_INTEGER),generation=int(c.generation,'generation',1,Number.MAX_SAFE_INTEGER);
  if(slots.has(slot))throw Error('duplicate live target slot');slots.add(slot);
  const a=vec(c.a,'a'),b=vec(c.b,'b'),delta=vec(c.delta??[0,0,0],'delta'),r=radius(c.radius);
  const target=Object.freeze({slot,generation,a,b,delta,radius:r});
  const box=bounds([a,b,add(a,delta),add(b,delta)],r),s=span(box,cellSize),n=count(s),i=rows.length;
  rows.push({target,box});
  if(n>maxCellsPerTarget||n>maxReferences-references){overflow.push(i);continue;}
  for(let x=s.x0;x<=s.x1;x++)for(let z=s.z0;z<=s.z1;z++){
   const k=key(x,z);let bucket=grid.get(k);if(!bucket){bucket=[];grid.set(k,bucket);}bucket.push(i);
  }
  references+=n;
 }
 const stats=Object.freeze({targets:rows.length,cells:grid.size,references,overflowTargets:overflow.length,cellSize});
 function query(p0,p1,projectileRadius){
  const a=vec(p0,'p0'),b=vec(p1,'p1'),r=radius(projectileRadius),box=bounds([a,b],r),s=span(box,cellSize);
  const fallback=count(s)>maxCellsPerQuery,result=[];let scanned;
  if(fallback){
   // Direct scan already follows snapshot order; no temporary index array.
   scanned=rows.length;
   for(const row of rows)if(overlap(box,row.box))result.push(row.target);
  }else{
   const found=new Set(overflow);
   for(let x=s.x0;x<=s.x1;x++)for(let z=s.z0;z<=s.z1;z++){const bucket=grid.get(key(x,z));if(bucket)for(const i of bucket)found.add(i);}
   scanned=found.size;
   // Preserve the same padded 3D overlap, but sort only surviving indices.
   const survivors=[];for(const i of found)if(overlap(box,rows[i].box))survivors.push(i);
   survivors.sort((a,b)=>a-b);
   for(const i of survivors)result.push(rows[i].target);
  }
  return Object.freeze({targets:Object.freeze(result),stats:Object.freeze({fallback,scanned,candidates:result.length,total:rows.length})});
 }
 return Object.freeze({query,stats});
}
