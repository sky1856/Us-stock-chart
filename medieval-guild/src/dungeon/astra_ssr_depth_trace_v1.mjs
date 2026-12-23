// CPU reference, not a GPU SSR pass. Screen coordinates in pixel units;
// z is positive linear view depth, AFFINE in supplied segment parameter t.
// Host must perspective-correct/split projected rays, supply current opaque depth,
// exclude self via minT, and use analytic fallback for misses/invalid inputs.
// Zero depth = no surface. Closed pixel cells; equal t ties by row-major index.
// Overlap with [surfaceDepth, surfaceDepth+thickness] is a candidate, not visibility proof.
export const MODULE_ID='astra_ssr_depth_trace_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const finite=Number.isFinite;
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
export function buildSSRDepthHierarchy({width,height,depth}={}){
 if(!int(width,1,1024)||!int(height,1,1024)||width*height>262144||!(Array.isArray(depth)||ArrayBuffer.isView(depth))||depth.length!==width*height)throw new RangeError('invalid depth dimensions');
 const values=new Float64Array(width*height);
 // Fixed indexed snapshot: do not invoke iterator, inherited indices or getters.
 for(let i=0;i<values.length;i++){
  const entry=Object.getOwnPropertyDescriptor(depth,String(i));
  if(!entry||!Object.prototype.hasOwnProperty.call(entry,'value')||!finite(entry.value)||entry.value<0||entry.value>1e9)throw new RangeError('invalid linear depth');
  values[i]=entry.value;
 }
 // Immutable snapshot; no caller-owned depth references.
 function build(x0,y0,x1,y1){
  let min=Infinity,max=-Infinity,children=[];
  if(x1-x0===1&&y1-y0===1){const z=values[y0*width+x0];if(z>0)min=max=z;}
  else{
   const xm=x0+Math.ceil((x1-x0)/2),ym=y0+Math.ceil((y1-y0)/2);
   for(const [a,b,c,d] of [[x0,y0,xm,ym],[xm,y0,x1,ym],[x0,ym,xm,y1],[xm,ym,x1,y1]])if(c>a&&d>b){
    const n=build(a,b,c,d);children.push(n);min=Math.min(min,n.min);max=Math.max(max,n.max);
   }
  }
  return Object.freeze({x0,y0,x1,y1,min,max,children:Object.freeze(children)});
 }
 return Object.freeze({width,height,root:build(0,0,width,height)});
}
function intersect(a,b,lo,hi,t0,t1){
 const d=b-a;if(d===0)return a>=lo&&a<=hi?[t0,t1]:null;
 let u=(lo-a)/d,v=(hi-a)/d;if(u>v)[u,v]=[v,u];
 const l=Math.max(t0,u),h=Math.min(t1,v);return l<=h?[l,h]:null;
}
export function traceSSRDepth(hierarchy,{from,to,thickness=0.02,minT=0,maxT=1}={}){
 if(!hierarchy?.root||!int(hierarchy.width,1,1024)||!int(hierarchy.height,1,1024)||![from,to].every(p=>Array.isArray(p)&&p.length===3&&[0,1,2].every(i=>finite(p[i])&&Math.abs(p[i])<=1e9)&&p[2]>=0)||!finite(thickness)||thickness<0||thickness>1e9||!finite(minT)||!finite(maxT)||minT<0||maxT>1||minT>maxT)throw new RangeError('invalid trace');
 let best=null,nodes=0,leaves=0;
 function interval(n,lo,hi){
  if(n.min===Infinity)return null;
  let t=intersect(from[0],to[0],n.x0,n.x1,lo,hi);if(!t)return null;
  t=intersect(from[1],to[1],n.y0,n.y1,...t);if(!t)return null;
  return intersect(from[2],to[2],n.min,n.max+thickness,...t);
 }
 function visit(n,t){
  if(best&&t[0]>best.t)return;
  nodes++;
  if(n.children.length===0){
   leaves++;const index=n.y0*hierarchy.width+n.x0;
   if(!best||t[0]<best.t||(t[0]===best.t&&index<best.index))best={x:n.x0,y:n.y0,index,t:t[0],depth:n.min};
   return;
  }
  const candidates=[];
  for(const c of n.children){const q=interval(c,t[0],t[1]);if(q)candidates.push({c,q});}
  candidates.sort((a,b)=>a.q[0]-b.q[0]||a.c.y0-b.c.y0||a.c.x0-b.c.x0);
  for(const {c,q} of candidates)visit(c,q);
 }
 const t=interval(hierarchy.root,minT,maxT);if(t)visit(hierarchy.root,t);
 return Object.freeze({hit:best!==null,candidate:best?Object.freeze(best):null,nodesVisited:nodes,leavesTested:leaves});
}
