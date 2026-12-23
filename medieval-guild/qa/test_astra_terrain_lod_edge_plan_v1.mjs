import assert from 'node:assert/strict';
import {planTerrainLOD as plan,terrainEdgeSamples as edge} from '../src/dungeon/astra_terrain_lod_edge_plan_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const errors=[0,.05,.2,.8,3.2,12.8,51.2];
const opts={baseSegments:64,viewportHeight:1080,fovY:Math.PI/3,targetPixels:2,hysteresis:.15};
const fixture=[{x:0,y:0,distance:1,errors},{x:1,y:0,distance:1e5,errors},{x:2,y:0,distance:1e5,errors}];
const first=plan({...opts,tiles:fixture});
ok(first.tiles.map(t=>t.level).join(',')==='0,1,2');ok(first.tiles[0].stitch.includes('east'));ok(first.tiles[1].stitch.includes('east'));
let seed=711;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(let run=0;run<600;run++){
 const w=1+Math.floor(rand()*8),h=1+Math.floor(rand()*8),tiles=[];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(rand()>.15)tiles.push({x,y,distance:10**(rand()*5-1),errors,previousLevel:Math.floor(rand()*7)});
 const a=plan({...opts,tiles}),b=plan({...opts,tiles:tiles.slice().reverse()});
 const by=new Map(a.tiles.map(t=>[t.x+','+t.y,t])),rev=new Map(b.tiles.map(t=>[t.x+','+t.y,t]));
 let expected=0;
 for(const t of a.tiles){
  ok(t.level<=t.desiredLevel&&t.errorPixels<=opts.targetPixels+1e-12);
  ok(t.level===rev.get(t.x+','+t.y).level,'order independent');
  // Independent Manhattan relaxation on present-grid paths via BFS.
  let best=t.desiredLevel,queue=[[t.x,t.y,0]],seen=new Set([t.x+','+t.y]);
  for(let i=0;i<queue.length;i++){
   const [x,y,d]=queue[i],v=by.get(x+','+y);best=Math.min(best,v.desiredLevel+d);
   for(const [dx,dy] of [[0,-1],[1,0],[0,1],[-1,0]]){const k=(x+dx)+','+(y+dy);if(by.has(k)&&!seen.has(k)){seen.add(k);queue.push([x+dx,y+dy,d+1]);}}
  }
  ok(t.level===best,'maximal balanced coarseness');
  for(const [dx,dy,name] of [[0,-1,'north'],[1,0,'east'],[0,1,'south'],[-1,0,'west']]){
   const n=by.get((t.x+dx)+','+(t.y+dy));
   if(!n){ok(t.missing.includes(name));continue;}
   ok(Math.abs(t.level-n.level)<=1);ok(t.stitch.includes(name)===(n.level===t.level+1));
   if(n.level===t.level+1){const fine=edge(t.segments,true),coarse=edge(n.segments);ok(fine.length===coarse.length&&fine.every((v,i)=>v/t.segments===coarse[i]/n.segments));}
  }
  expected+=2*t.segments*t.segments;
 }
 ok(a.triangles===expected&&a.triangles<=a.uniformTriangles);
}
const focal=1080/(2*Math.tan(Math.PI/6)),distance=.05*focal/1.9;
ok(plan({...opts,tiles:[{x:0,y:0,distance,errors,previousLevel:0}]}).tiles[0].level===0);
ok(plan({...opts,tiles:[{x:0,y:0,distance,errors,previousLevel:1}]}).tiles[0].level===1);
for(const t of [{x:0,y:0,distance:0,errors},{x:0,y:0,distance:1,errors:[0,2,1]},{x:0,y:0,distance:1,errors:[1]},{x:0,y:0,distance:1,errors:[0,,2]}]){assert.throws(()=>plan({...opts,tiles:[t]}),RangeError);checks++;}
assert.throws(()=>plan({...opts,tiles:[fixture[0],fixture[0]]}),RangeError);checks++;
assert.throws(()=>edge(1,true),RangeError);checks++;
const grid=[];for(let y=0;y<16;y++)for(let x=0;x<16;x++)grid.push({x,y,distance:1+Math.hypot(x,y)*25,errors});
const r=plan({...opts,tiles:grid});
console.log('PASS '+checks+' checks; 600 randomized grids; modeled triangles '+r.triangles+' / '+r.uniformTriangles+' ('+(100*(1-r.triangles/r.uniformTriangles)).toFixed(2)+'% reduction)');

let reads=0;const unstable={x:0,y:0,get distance(){return ++reads<=3?1:NaN},errors:[0,.1,1]};
assert.throws(()=>plan({...opts,tiles:[unstable]}),RangeError);checks++;ok(reads===0);
for(const k of ['x','y','errors','previousLevel']){
 let called=0;const tile={x:0,y:0,distance:1,errors:[0,.1],previousLevel:0};
 Object.defineProperty(tile,k,{get(){called++;return k==='errors'?[0,.1]:0;}});
 assert.throws(()=>plan({...opts,tiles:[tile]}),RangeError);checks++;ok(called===0);
}
assert.throws(()=>plan({...opts,tiles:[Object.create(fixture[0])]}),RangeError);checks++;
assert.throws(()=>plan({...opts,tiles:[Object.assign(Object.create({previousLevel:1}),fixture[0])]}),RangeError);checks++;
ok(Number.isFinite(plan({...opts,tiles:[fixture[0]]}).tiles[0].errorPixels));
console.log('Tile own-data snapshot PASS; total '+checks);
