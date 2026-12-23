// Pure terrain tile LOD planner. Uniform equal-sized square tiles, dyadic grids.
// Level 0 finest, larger levels coarser. errors[level] is host-certified world
// geometric error, distance is conservative positive view-depth lower bound.
// Refines only to balance; no hard triangle budget or mesh generation.
// Fine edge odd vertices must be removed/stiched by host (not just displaced).
export const MODULE_ID='astra_terrain_lod_edge_plan_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const finite=Number.isFinite,int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
function own(a,i){const d=Object.getOwnPropertyDescriptor(a,String(i));if(!d||!Object.prototype.hasOwnProperty.call(d,'value'))throw new RangeError('missing data slot');return d.value;}
const edges=[[0,-1,'north'],[1,0,'east'],[0,1,'south'],[-1,0,'west']];
const key=(x,y)=>x+','+y;
export function planTerrainLOD({tiles,baseSegments=64,viewportHeight=1080,fovY=Math.PI/3,targetPixels=2,hysteresis=.15}={}){
 if(!Array.isArray(tiles)||tiles.length>16384||!int(baseSegments,2,1024)||(baseSegments&(baseSegments-1))!==0||!finite(viewportHeight)||viewportHeight<=0||viewportHeight>16384||!finite(fovY)||fovY<.01||fovY>Math.PI-.01||!finite(targetPixels)||targetPixels<=0||targetPixels>1e6||!finite(hysteresis)||hysteresis<0||hysteresis>=.5)throw new RangeError('invalid LOD settings');
 const maxLevel=Math.log2(baseSegments),scale=viewportHeight/(2*Math.tan(fovY/2)),map=new Map(),ordered=[];
 for(let i=0;i<tiles.length;i++){
  const raw=own(tiles,i);
  if(!raw||typeof raw!=='object')throw new RangeError('invalid tile');
  const t={x:own(raw,'x'),y:own(raw,'y'),distance:own(raw,'distance'),errors:own(raw,'errors')};
  if('previousLevel' in raw)t.previousLevel=own(raw,'previousLevel');
  if(!t||!int(t.x,-1e6,1e6)||!int(t.y,-1e6,1e6)||!finite(t.distance)||t.distance<1e-9||t.distance>1e12||!Array.isArray(t.errors)||t.errors.length<1||t.errors.length>maxLevel+1)throw new RangeError('invalid tile');
  const id=key(t.x,t.y);if(map.has(id))throw new RangeError('duplicate tile');
  const error=[];
  for(let j=0;j<t.errors.length;j++){
   const e=own(t.errors,j);if(!finite(e)||e<0||e>1e9||(j&&e<error[j-1]))throw new RangeError('invalid geometric error');
   error.push(e);
  }
  if(error[0]!==0)throw new RangeError('finest must be reference');
  const prev=t.previousLevel;
  if(prev!==undefined&&!int(prev,0,error.length-1))throw new RangeError('invalid previous level');
  const px=error.map(e=>e*scale/t.distance);
  if(!px.every(finite))throw new RangeError('nonfinite projected error');
  let level=0;
  // Strict upper target: only coarsening is delayed by hysteresis.
  for(let j=1;j<px.length;j++)if(px[j]<=targetPixels*(prev!==undefined&&j>prev?1-hysteresis:1))level=j;
  const item={x:t.x,y:t.y,desired:level,level,px};
  map.set(id,item);ordered.push(item);
 }
 // Monotone refinement until every present cardinal neighbor differs by <=1.
 // Each tile can refine at most maxLevel times. Queue stores references only.
 const queue=ordered.slice();
 for(let cursor=0;cursor<queue.length;cursor++){
  const a=queue[cursor];
  for(const [dx,dy] of edges){
   const b=map.get(key(a.x+dx,a.y+dy));if(!b)continue;
   if(a.level>b.level+1){a.level=b.level+1;queue.push(a);}
   if(b.level>a.level+1){b.level=a.level+1;queue.push(b);}
  }
 }
 let triangles=0,uniformTriangles=0;
 const result=ordered.map(a=>{
  const segments=baseSegments/(2**a.level),stitch=[],missing=[];
  for(const [dx,dy,name] of edges){
   const b=map.get(key(a.x+dx,a.y+dy));
   if(!b)missing.push(name);else if(b.level===a.level+1)stitch.push(name);
  }
  triangles+=2*segments*segments;uniformTriangles+=2*baseSegments*baseSegments;
  return Object.freeze({x:a.x,y:a.y,level:a.level,desiredLevel:a.desired,segments,errorPixels:a.px[a.level],stitch:Object.freeze(stitch),missing:Object.freeze(missing)});
 });
 return Object.freeze({tiles:Object.freeze(result),triangles,uniformTriangles});
}
// Boundary index contract: fine indices that coincide with coarse edge samples.
// Host uses shared corner/edge heights and a topology stitch template; no T-junction guarantee here.
export function terrainEdgeSamples(segments,stitch=false){
 if(!int(segments,1,1024)||(segments&(segments-1))!==0||typeof stitch!=='boolean'||(stitch&&segments<2))throw new RangeError('invalid edge');
 const indices=[];for(let i=0;i<=segments;i+=stitch?2:1)indices.push(i);
 return Object.freeze(indices);
}
