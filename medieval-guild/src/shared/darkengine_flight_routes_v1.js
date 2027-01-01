// Deterministic game travel network; supplied times/fuel are simulation costs, not orbital mechanics.
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const cost=v=>Number.isFinite(v)&&v>=0&&v<=1e12;
export function createPlanetaryRoutes({nodes,edges}={}){
 if(!Array.isArray(nodes)||!Array.isArray(edges)||nodes.length>10000||edges.length>100000)throw new RangeError('network');
 const graph=new Map(),ids=new Set();
 for(const n of nodes){if(!validId(n?.id)||graph.has(n.id))throw new RangeError('node');graph.set(n.id,[]);}
 for(const e of edges){
  if(!validId(e?.id)||ids.has(e.id)||!graph.has(e.from)||!graph.has(e.to)||!cost(e.seconds)||!cost(e.fuel))throw new RangeError('edge');
  ids.add(e.id);const row=Object.freeze({id:e.id,from:e.from,to:e.to,seconds:e.seconds,fuel:e.fuel,blocked:e.blocked===true});
  graph.get(e.from).push(row);
 }
 for(const rows of graph.values())rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 // Fuel budget constrained shortest path using bounded Pareto labels (no false 'unreachable' on exhaustion).
 function plan(from,to,{fuelBudget=Infinity,maxLabels=20000}={}){
  if(!graph.has(from)||!graph.has(to)||!(fuelBudget===Infinity||cost(fuelBudget))||!Number.isSafeInteger(maxLabels)||maxLabels<1||maxLabels>100000)throw new RangeError('request');
  const labels=new Map([...graph.keys()].map(id=>[id,[]]));
  const start={node:from,time:0,fuel:0,parent:null,edge:null,active:true,serial:0};
  labels.get(from).push(start);const heap=[];let count=1,serial=1;
  const less=(a,b)=>a.time<b.time||(a.time===b.time&&(a.fuel<b.fuel||(a.fuel===b.fuel&&a.serial<b.serial)));
  function push(v){heap.push(v);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(!less(heap[i],heap[p]))break;[heap[i],heap[p]]=[heap[p],heap[i]];i=p;}}
  function pop(){const v=heap[0],tail=heap.pop();if(heap.length){heap[0]=tail;let i=0;for(;;){let b=i,l=i*2+1,r=l+1;if(l<heap.length&&less(heap[l],heap[b]))b=l;if(r<heap.length&&less(heap[r],heap[b]))b=r;if(b===i)break;[heap[i],heap[b]]=[heap[b],heap[i]];i=b;}}return v;}
  push(start);
  while(heap.length){
   const curr=pop();if(!curr.active)continue;
   if(curr.node===to){const legs=[];for(let p=curr;p.edge;p=p.parent)legs.push(p.edge);return Object.freeze({ok:true,seconds:curr.time,fuel:curr.fuel,legs:Object.freeze(legs.reverse())});}
   for(const e of graph.get(curr.node)){
    if(e.blocked)continue;const time=curr.time+e.seconds,fuel=curr.fuel+e.fuel;if(fuel>fuelBudget)continue;
    const rows=labels.get(e.to);
    if(rows.some(x=>x.active&&x.time<=time&&x.fuel<=fuel))continue;
    if(count>=maxLabels)return Object.freeze({ok:false,reason:'search-limit'});
    for(const x of rows)if(x.active&&time<=x.time&&fuel<=x.fuel)x.active=false;
    const next={node:e.to,time,fuel,parent:curr,edge:e,active:true,serial:serial++};
    rows.push(next);count++;push(next);
   }
  }
  return Object.freeze({ok:false,reason:'unreachable'});
 }
 return Object.freeze({plan});
}
