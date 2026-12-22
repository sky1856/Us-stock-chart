import assert from 'node:assert/strict';
import {planPhysicsIslands} from '../src/dungeon/astra_physics_island_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const deep=(a,b)=>{assert.deepEqual(a,b);checks++};const throws=f=>{assert.throws(f);checks++};
const body=(id,kind='dynamic')=>({id,kind});const edge=(id,a,b)=>({id,a,b});
const p=(bodies,edges)=>planPhysicsIslands({bodies,edges});
deep(p([],[]),{islands:[],ignoredAnchorEdges:[]});
const b=[body(3),body(1),body(2),body(4),body(8,'anchor'),body(9,'anchor')];
const e=[edge(5,1,2),edge(8,2,8),edge(9,3,8),edge(10,8,9)];
const expected={islands:[{id:1,dynamicIds:[1,2],anchorIds:[8],edgeIds:[5,8]},{id:3,dynamicIds:[3],anchorIds:[8],edgeIds:[9]},{id:4,dynamicIds:[4],anchorIds:[],edgeIds:[]}],ignoredAnchorEdges:[10]};
deep(p(b,e),expected);deep(p([...b].reverse(),[...e].reverse()),expected);
eq(p(b,[...e,edge(11,2,3)]).islands.length,2);
for(const bodies of [[body(1),body(1)],[body(-1)],[body(1,'unknown')],Array(1),null])throws(()=>p(bodies,[]));
for(const edges of [[edge(1,1,1)],[edge(1,1,999)],[edge(1,1,2),edge(1,2,3)],Array(1),[edge(-1,1,2)],null])throws(()=>p(b,edges));
for(let seed=0;seed<100;seed++){
 const bodies=Array.from({length:40},(_,i)=>body(i,i>=35?'anchor':'dynamic'));
 const edges=[];let v=seed+1;const rand=()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v};
 for(let i=0;i<60;i++){const a=rand()%40,c=rand()%40;if(a!==c)edges.push(edge(i,a,c));}
 const r=p(bodies,edges),owner=new Map();
 for(const g of r.islands)for(const x of g.dynamicIds){eq(owner.has(x),false);owner.set(x,g.id);}
 eq(owner.size,35);
 // Independent BFS connectivity reference, ignoring read-only anchors.
 const adj=Array.from({length:35},()=>[]);
 for(const x of edges)if(x.a<35&&x.b<35){adj[x.a].push(x.b);adj[x.b].push(x.a);}
 for(let i=0;i<35;i++){
  const seen=new Set([i]),queue=[i];
  for(let j=0;j<queue.length;j++)for(const k of adj[queue[j]])if(!seen.has(k)){seen.add(k);queue.push(k);}
  for(let j=0;j<35;j++)eq(owner.get(i)===owner.get(j),seen.has(j));
 }
 const allEdges=r.islands.flatMap(g=>g.edgeIds).concat(r.ignoredAnchorEdges).sort((a,b)=>a-b);
 deep(allEdges,edges.map(x=>x.id).sort((a,b)=>a-b));
 for(const g of r.islands)for(const eid of g.edgeIds){const x=edges.find(y=>y.id===eid);eq(x.a>=35?g.anchorIds.includes(x.a):g.dynamicIds.includes(x.a),true);eq(x.b>=35?g.anchorIds.includes(x.b):g.dynamicIds.includes(x.b),true);}
 deep(p([...bodies].reverse(),[...edges].reverse()),r);
}
const chain=Array.from({length:10000},(_,i)=>body(i));const links=chain.slice(1).map((x,i)=>edge(i,i,i+1));
const large=p(chain,links);eq(large.islands.length,1);eq(large.islands[0].dynamicIds.length,10000);eq(large.islands[0].edgeIds.length,9999);
console.log('ASTRA physics island checks: '+checks);
