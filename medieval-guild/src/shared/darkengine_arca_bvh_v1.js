// B06: deterministic scene BVH (distinct from #1046 dynamic collision grid).
// Batch publication is atomic; queries work against a stable generation.
const F=Number.isFinite,check=(v,m)=>{if(!v)throw RangeError(m);};
const vec=a=>Array.isArray(a)&&a.length===3&&Array.from(a).every(x=>F(x)&&Math.abs(x)<=1e9);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const box=b=>{check(vec(b?.min)&&vec(b?.max)&&b.min.every((v,i)=>v<=b.max[i]),'bounds');return {min:[...b.min],max:[...b.max]};};
const union=(a,b)=>({min:a.min.map((v,i)=>Math.min(v,b.min[i])),max:a.max.map((v,i)=>Math.max(v,b.max[i]))});
const intersects=(a,b)=>a.min.every((v,i)=>v<=b.max[i]&&a.max[i]>=b.min[i]);
const distance2=(p,b)=>p.reduce((s,v,i)=>s+Math.max(0,b.min[i]-v,v-b.max[i])**2,0);
function row(raw){check(typeof raw?.id==='string'&&raw.id.length>0&&raw.id.length<=128,'id');return Object.freeze({id:raw.id,...box(raw)});}
function tree(rows){
 if(!rows.length)return null;const b=rows.reduce((a,r)=>a?union(a,r):r,null);
 if(rows.length<=8)return {...b,rows:[...rows].sort((a,b)=>cmp(a.id,b.id))};
 const extent=b.max.map((v,i)=>v-b.min[i]),axis=extent.indexOf(Math.max(...extent));
 const sorted=[...rows].sort((a,b)=>(a.min[axis]+a.max[axis])-(b.min[axis]+b.max[axis])||cmp(a.id,b.id)),mid=sorted.length>>1;
 return {...b,left:tree(sorted.slice(0,mid)),right:tree(sorted.slice(mid))};
}
export function createSceneSpatialIndex(initial=[],{maxObjects=100000}={}){
 check(Number.isSafeInteger(maxObjects)&&maxObjects>0&&maxObjects<=200000&&Array.isArray(initial)&&initial.length<=maxObjects,'index cap');
 let data=new Map(),generation=0;for(const x of initial){const r=row(x);check(!data.has(r.id),'duplicate');data.set(r.id,r);}let root=tree([...data.values()]);
 function publish({expectedGeneration,upsert=[],remove=[]}={}){
  if(expectedGeneration!==generation)return {ok:false,reason:'stale-generation'};
  try{check(Array.isArray(upsert)&&Array.isArray(remove)&&upsert.length+remove.length<=maxObjects,'batch');const next=new Map(data),seen=new Set();
   for(const id of remove){check(typeof id==='string'&&!seen.has(id)&&next.has(id),'remove');seen.add(id);next.delete(id);}
   for(const x of upsert){const r=row(x);check(!seen.has(r.id),'duplicate operation');seen.add(r.id);next.set(r.id,r);}
   check(next.size<=maxObjects,'capacity');const newRoot=tree([...next.values()]);data=next;root=newRoot;generation++;return {ok:true,generation,size:data.size};
  }catch(e){return {ok:false,reason:e.message};}
 }
 function query(predicate,{expectedGeneration=generation,limit=100000}={}){
  if(expectedGeneration!==generation)return {ok:false,reason:'stale-generation'};check(Number.isSafeInteger(limit)&&limit>=0&&limit<=200000,'limit');
  const ids=[],stack=root?[root]:[];let visited=0;
  while(stack.length){const n=stack.pop();visited++;if(!predicate(n))continue;if(n.rows){for(const r of n.rows)if(predicate(r))ids.push(r.id);}else stack.push(n.right,n.left);}
  ids.sort(cmp);return {ok:true,generation,ids:ids.slice(0,limit),total:ids.length,truncated:ids.length>limit,visited};
 }
 return Object.freeze({publish,queryBox:(b,o)=>{const target=box(b);return query(n=>intersects(n,target),o);},queryRadius:(p,r,o)=>{check(vec(p)&&F(r)&&r>=0&&r<=1e9,'radius');return query(n=>distance2(p,n)<=r*r,o);},state:()=>({generation,size:data.size})});
}
