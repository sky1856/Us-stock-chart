// M01/M02. Same terrain patch and geometry contract as A01/A05.
import {createArcaSurface} from '../src/shared/darkengine_arca_surface_v1.js';
const F=Number.isFinite,vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(F),check=(v,msg)=>{if(!v)throw Error(msg);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
export function buildRouteNetwork({siteId,patch,sites,waterY=-6,width=4,maxGrade=.25,maxBridgeCells=5}){
 const n=patch?.width,s=patch?.spacing;
 check(typeof siteId==='string'&&n<=257&&s>=width&&F(width)&&width>0&&F(maxGrade)&&maxGrade>0&&maxGrade<=1&&Number.isInteger(maxBridgeCells)&&maxBridgeCells>=0&&maxBridgeCells<=32&&Array.isArray(sites)&&sites.length<=128,'route config');
 const surface=createArcaSurface(patch,{waterY}),pts=patch.points,origin=[pts[0],pts[2]],rows=[...sites].sort((a,b)=>cmp(a.id,b.id));const ids=new Set();
 const nodes=new Map(),edges=new Map(),isolated=[],grid=new Map(),links=new Map();
 const cell=(i,j)=>j*n+i,xy=k=>[k%n,Math.floor(k/n)],p=k=>[pts[k*3],pts[k*3+1],pts[k*3+2]],land=k=>p(k)[1]>=waterY;
 const gridId=k=>'grid:'+k, node=(id,x,z)=>{nodes.set(id,{id,x,z});return id;};
 function add(a,b,kind,pa,pb){const id=[a,b].sort(cmp).join('|');if(!edges.has(id))edges.set(id,{id,from:a,to:b,kind,width,points:[pa,pb]});}
 function pass(a,b){const d=Math.hypot(b[0]-a[0],b[2]-a[2]);return d>0&&Math.abs(b[1]-a[1])/d<=maxGrade&&surface.trace([a[0],a[2]],[b[0],b[2]],{maxSlopeRad:Math.atan(maxGrade),maxStep:.01}).ok;}
 const flatFlags=Array.from({length:n*n},(_,k)=>land(k)&&surface.sample(p(k)[0],p(k)[2])?.slopeRad<=Math.atan(maxGrade));
 const flat=k=>flatFlags[k];
 for(let k=0;k<n*n;k++)if(flat(k)){const [i,j]=xy(k);let out=[];for(const [dx,dz] of [[-1,0],[0,-1],[0,1],[1,0]]){
  const a=p(k),intermediate=[];for(let step=1;step<=maxBridgeCells+1;step++){
   const x=i+dx*step,z=j+dz*step;if(x<0||z<0||x>=n||z>=n)break;const q=cell(x,z),b=p(q),distance=step*s;
   if(step===1&&flat(q)&&Math.abs(a[1]-b[1])/s<=maxGrade&&surface.sample((a[0]+b[0])/2,(a[2]+b[2])/2)?.slopeRad<=Math.atan(maxGrade)){out.push({q,kind:'road',cost:distance});break;}
   if(flat(q)&&intermediate.some(v=>v[1]<waterY)&&Math.abs(a[1]-b[1])/distance<=maxGrade&&Math.min(a[1],b[1])>=waterY+.25&&intermediate.every((v,j)=>v[1]<=a[1]+(b[1]-a[1])*(j+1)/step+1e-7)){
    out.push({q,kind:'bridge',cost:distance*2});break;
   }
   intermediate.push(b);
  }
 }grid.set(k,out);}
 for(const site of rows){check(typeof site.id==='string'&&site.id&&!site.id.startsWith('grid:')&&!site.id.includes('|')&&!ids.has(site.id)&&F(site.x)&&F(site.z),'site');ids.add(site.id);node(site.id,site.x,site.z);
  const h=surface.sample(site.x,site.z);if(!h||h.kind==='water'){isolated.push({id:site.id,reason:'invalid-land'});continue;}
  const i=Math.round((site.x-origin[0])/s),j=Math.round((site.z-origin[1])/s);const a=[site.x,h.y,site.z];
  const candidates=[];for(let z=Math.max(0,j-1);z<=Math.min(n-1,j+1);z++)for(let x=Math.max(0,i-1);x<=Math.min(n-1,i+1);x++){const k=cell(x,z),b=p(k),d=Math.hypot(a[0]-b[0],a[2]-b[2]);if(grid.has(k)&&(d<1e-7||pass(a,b)))candidates.push({k,d});}
  candidates.sort((a,b)=>a.d-b.d||a.k-b.k);if(!candidates.length){isolated.push({id:site.id,reason:'no-access'});continue;}links.set(site.id,{...candidates[0],a});
 }
 // Deterministic single-source shortest-path tree; separate components are explicit.
 const remaining=new Set(links.keys());
 while(remaining.size){const root=[...remaining][0],start=links.get(root).k,dist=new Map([[start,0]]),prev=new Map(),queue=[[0,start]],goal=new Map();
  // Binary heap, bounded by patch dimensions, deterministic ties.
  const less=(a,b)=>a[0]<b[0]||a[0]===b[0]&&a[1]<b[1];
  function push(v){let i=queue.push(v)-1;while(i){let p=(i-1)>>1;if(!less(v,queue[p]))break;queue[i]=queue[p];i=p;}queue[i]=v;}
  function pop(){const top=queue[0],v=queue.pop();if(queue.length){let i=0;while(i*2+1<queue.length){let c=i*2+1;if(c+1<queue.length&&less(queue[c+1],queue[c]))c++;if(!less(queue[c],v))break;queue[i]=queue[c];i=c;}queue[i]=v;}return top;}
  for(const id of remaining){let k=links.get(id).k;if(!goal.has(k))goal.set(k,[]);goal.get(k).push(id);}
  const reached=[];while(queue.length&&goal.size){const [d,k]=pop();if(d!==dist.get(k))continue;if(goal.has(k)){reached.push(...goal.get(k));goal.delete(k);}for(const e of grid.get(k)){const v=d+e.cost;if(v<(dist.get(e.q)??Infinity)){dist.set(e.q,v);prev.set(e.q,{k,kind:e.kind});push([v,e.q]);}}}
  if(reached.length===1)isolated.push({id:root,reason:'disconnected'});
  for(const id of reached){remaining.delete(id);const l=links.get(id);let k=l.k;
   const attach=key=>{const v=p(key),gid=gridId(key);node(gid,v[0],v[2]);return gid;};
   if(l.d>=1e-7)add(id,attach(k),'road',l.a,p(k));else{ // attach exact site to grid via alias after path construction
    node(gridId(k),l.a[0],l.a[2]);}
   while(k!==start){const e=prev.get(k);add(attach(k),attach(e.k),e.kind,p(k),p(e.k));k=e.k;}
  }
 }
 // Exact-coordinate aliases use the site's ID on every incident edge. Multiple
 // site labels at a point are reported, never represented as zero-length roads.
 const aliases=new Map();
 for(const [id,l] of links)if(l.d<1e-7){const k=gridId(l.k);if(!aliases.has(k))aliases.set(k,id);else isolated.push({id,reason:'coincident:'+aliases.get(k)});}
 for(const [k,id] of aliases){nodes.delete(k);for(const e of edges.values()){if(e.from===k)e.from=id;if(e.to===k)e.to=id;}}
 return {siteId,nodes:[...nodes.values()].sort((a,b)=>cmp(a.id,b.id)),edges:[...edges.values()].sort((a,b)=>cmp(a.id,b.id)),isolated:isolated.sort((a,b)=>cmp(a.id,b.id))};
}
// Static building AABB (conservative rounded-corner envelope) and moving sphere
// CCD (MUSE #1030 analytic solver). World coordinates, per-sweep displacement.
export function createArcaSweep({readColliders,sweptSphereTOI}){
 check(typeof readColliders==='function'&&typeof sweptSphereTOI==='function','sweep dependencies');
 return (from,to,radius,{dt=1,expectedTick}={})=>{
  check(vec(from,3)&&vec(to,3)&&F(radius)&&radius>0&&F(dt)&&dt>=0&&dt<=1,'sweep');let best=null;const d=to.map((x,i)=>x-from[i]),ids=new Set(),rows=readColliders({dt,expectedTick});
  check(dt!==0||d.every(x=>x===0),'occupancy sweep');
  check(Array.isArray(rows)&&rows.length<=10000,'colliders');
  for(const c of rows){check(typeof c.id==='string'&&!ids.has(c.id)&&vec(c.center,3),'collider');ids.add(c.id);let hit=null;const v=dt===0?[0,0,0]:(c.displacement??[0,0,0]);check(vec(v,3),'collider displacement');
   if(c.kind==='sphere'){check(F(c.radius)&&c.radius>0,'sphere');const r=sweptSphereTOI({position:from,velocity:d,radius,targetPosition:c.center,targetVelocity:v,targetRadius:c.radius,dt:1});check(r.ok,'TOI');if(r.hit)hit={t:r.toi,normal:r.normal,id:c.id};}
   else if(c.kind==='box'){check(vec(c.half,3)&&c.half.every(x=>x>0),'box');let lo=0,hi=1,normal=[0,0,0],valid=true;const h=c.half.map(x=>x+radius),relative=d.map((x,i)=>x-v[i]);
    for(let i=0;i<3;i++){const a=c.center[i]-h[i],b=c.center[i]+h[i];if(relative[i]===0){if(from[i]<a||from[i]>b)valid=false;continue;}let t1=(a-from[i])/relative[i],t2=(b-from[i])/relative[i];if(t1>t2)[t1,t2]=[t2,t1];if(t1>lo){lo=t1;normal=[0,0,0];normal[i]=-Math.sign(relative[i]);}hi=Math.min(hi,t2);if(lo>hi)valid=false;}
    if(valid&&hi>=0&&lo<=1){if(!normal.some(Boolean)){const k=h.map((v,i)=>v-Math.abs(from[i]-c.center[i])).reduce((a,v,i,arr)=>v<arr[a]?i:a,0);normal[k]=Math.sign(from[k]-c.center[k])||1;}hit={t:lo,normal,id:c.id};}
   }else throw Error('collider kind');
   if(hit&&(!best||hit.t<best.t||hit.t===best.t&&cmp(hit.id,best.id)<0))best=hit;
  }return best;
 };
}
// M02: actual rigid body host, using MUSE narrowphase+solver. State is
// internal; render only receives transform snapshots and CCD queries are read-only.
export function createRigidBodyHost({core,bodies,gravity=[0,-9.81,0]}){
 const initial=core.createWorld({bodies});check(initial.ok,'rigid world');let state=initial.state;
 const sweep=createArcaSweep({sweptSphereTOI:core.sweptSphereTOI,readColliders:({dt,expectedTick})=>{
  check(expectedTick===undefined||expectedTick===state.tick,'stale sweep tick');
  const boxes=core.bodyAABBs(state);check(boxes.ok,'aabbs');
  return boxes.aabbs.filter(a=>state.bodies.find(b=>b.id===a.id).shape.kind!=='plane').map(a=>{const b=state.bodies.find(b=>b.id===a.id),displacement=b.velocity.map(v=>v*dt);return b.shape.kind==='sphere'?{id:b.id,kind:'sphere',center:b.position,radius:b.shape.radius,displacement}:{id:b.id,kind:'box',center:a.min.map((v,i)=>(v+a.max[i])/2),half:a.min.map((v,i)=>(a.max[i]-v)/2),displacement};});
 }});
 return {step(dt){const r=core.stepWorld(state,{expectedTick:state.tick,dt,gravity,autoContacts:true});check(r.ok,'rigid step');state=r.state;return core.renderSnapshot(state);},snapshot:()=>core.renderSnapshot(state),sweep};
}
