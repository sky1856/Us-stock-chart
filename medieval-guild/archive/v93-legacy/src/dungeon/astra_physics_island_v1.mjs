// Host must supply ALL possible dynamic coupling edges for the current solve step.
// Only truly read-only anchors may be shared across independent islands.
// Pure connectivity planner; no collision detection, sleep policy or physics solver.
export const MODULE_ID='astra_physics_island_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const idOk=n=>Number.isSafeInteger(n)&&n>=0;
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
export function planPhysicsIslands({bodies,edges}={}){
 if(!Array.isArray(bodies)||bodies.length>65536||!Array.isArray(edges)||edges.length>262144)throw new RangeError('input limits');
 const kinds=new Map(),parent=new Map(),size=new Map(),edgeIds=new Set();
 for(let i=0;i<bodies.length;i++){
  if(!own(bodies,i))throw new RangeError('sparse bodies');
  const b=bodies[i];
  if(!b||!idOk(b.id)||kinds.has(b.id)||(b.kind!=='dynamic'&&b.kind!=='anchor'))throw new RangeError('invalid body');
  kinds.set(b.id,b.kind);
  if(b.kind==='dynamic'){parent.set(b.id,b.id);size.set(b.id,1);}
 }
 const root=x=>{while(parent.get(x)!==x){parent.set(x,parent.get(parent.get(x)));x=parent.get(x);}return x;};
 const join=(a,b)=>{a=root(a);b=root(b);if(a===b)return;
  if(size.get(a)<size.get(b)||(size.get(a)===size.get(b)&&a>b))[a,b]=[b,a];
  parent.set(b,a);size.set(a,size.get(a)+size.get(b));};
 const valid=[];
 for(let i=0;i<edges.length;i++){
  if(!own(edges,i))throw new RangeError('sparse edges');
  const e=edges[i];
  if(!e||!idOk(e.id)||edgeIds.has(e.id)||!kinds.has(e.a)||!kinds.has(e.b)||e.a===e.b)throw new RangeError('invalid edge');
  edgeIds.add(e.id);valid.push({id:e.id,a:e.a,b:e.b});
  if(parent.has(e.a)&&parent.has(e.b))join(e.a,e.b);
 }
 const groups=new Map();
 for(const id of parent.keys()){
  const r=root(id);if(!groups.has(r))groups.set(r,{dynamicIds:[],anchorIds:new Set(),edgeIds:[]});
  groups.get(r).dynamicIds.push(id);
 }
 const ignored=[];
 for(const e of valid){
  const a=parent.has(e.a),b=parent.has(e.b);
  if(!a&&!b){ignored.push(e.id);continue;}
  const g=groups.get(root(a?e.a:e.b));
  g.edgeIds.push(e.id);
  if(!a)g.anchorIds.add(e.a);
  if(!b)g.anchorIds.add(e.b);
 }
 const sorted=a=>Object.freeze([...a].sort((x,y)=>x-y));
 const islands=[...groups.values()].map(g=>{const dynamicIds=sorted(g.dynamicIds);
  return Object.freeze({id:dynamicIds[0],dynamicIds,anchorIds:sorted(g.anchorIds),edgeIds:sorted(g.edgeIds)});});
 islands.sort((a,b)=>a.id-b.id);
 return Object.freeze({islands:Object.freeze(islands),ignoredAnchorEdges:sorted(ignored)});
}
