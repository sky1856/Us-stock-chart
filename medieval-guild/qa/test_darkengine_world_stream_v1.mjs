import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {WORLD_LAYERS,createWorldStream,surfaceFrame} from '../src/shared/darkengine_world_stream_v1.js';

const dep=(pr,path)=>pathToFileURL(resolve(process.env.WORLD_DEPS||'inputs',pr,'medieval-guild',path));
const {createStreamCoordinator}=await import(dep('stream','src/dungeon/astra_stream_coordination_v1.mjs'));
const {createStellarWorld}=await import(dep('stellar','src/shared/darkengine_stellar_world_v1.js'));
const raw=JSON.parse(await readFile(dep('stellar','preview/arca-stellar-world.json')));
const world=createStellarWorld(raw),revision='ci/1';
const sites=[{id:'rose',planet:'planet0',latitude:17,longitude:32,radius:6380000},
  {id:'gate',planet:'planet4',latitude:-24,longitude:-116,radius:5912000}];
const setup=(load=({state})=>state.layer,options={})=>
  createWorldStream({world,revision,sites,createStreamCoordinator,load,...options});
const flush=()=>new Promise(r=>setImmediate(r));
function delay(){
  let done,fail;
  const blocked=new Promise((a,b)=>{done=a;fail=b;});
  return {blocked,done,fail};
}

test('body-fixed metre round trip at 2,701 locations including poles, GPU precision after subtraction',()=>{
  let max=0,count=0;
  for(let latitude=-90;latitude<=90;latitude+=5)for(let longitude=-180;longitude<=180;longitude+=5){
    const frame=surfaceFrame({latitude,longitude,radius:6380000});
    const p=[12.345,.001,789.012],q=frame.fromBody(frame.toBody(p));
    max=Math.max(max,...q.map((v,i)=>Math.abs(v-p[i])));count++;
    const delta=frame.relative([99999.002,0,-99999],[99999,0,-99999]);
    assert.ok(Math.abs(Math.fround(delta[0])-.002)<1e-9);
  }
  console.log('anchor round trip',{max,count});
  assert.ok(max<5e-9);
});
test('invalid coordinates and ambiguous planet bindings are rejected',()=>{
  for(const input of [{latitude:91},{radius:Infinity},{longitude:-181}])
    assert.throws(()=>surfaceFrame({...sites[0],...input}));
  assert.throws(()=>setup(undefined,{sites:[sites[0],sites[0]]}));
  assert.throws(()=>setup(undefined,{sites:[{...sites[0],planet:'void'}]}));
});
test('five layers keep independent views, location, calendar and crew through reload and return',async()=>{
  const nav=setup(({state,site,sky})=>({layer:state.layer,system:site.system,power:sky.rigs[0].power}));
  for(const [i,layer] of WORLD_LAYERS.entries()){
    assert.ok(await nav.go({layer,day:120,quality:'high'}));
    assert.equal(nav.current.power,643);
    assert.equal(nav.current.system,'vesper');
    nav.setView([i/5,.1,.95],[.001,1.123,83.126]);
  }
  const copy=JSON.parse(JSON.stringify(nav.save()));
  nav.dispose();
  const b=setup();
  assert.ok(await b.restore(copy));copy.position[0]=12;
  for(const layer of [...WORLD_LAYERS].reverse()){
    await b.go({layer});
    assert.equal(b.current,layer);
    assert.equal(b.state.day,120);assert.equal(b.state.quality,'high');
    assert.deepEqual(b.state.cameras[layer],[WORLD_LAYERS.indexOf(layer)/5,.1,.95]);
    assert.deepEqual(b.state.position,[.001,1.123,83.126]);
  }
  b.dispose();
});
test('site and time resolve a changed owner from the real atlas without moving another landing point',async()=>{
  const nav=setup(({sky,site})=>sky.systems.find(x=>x.id===site.system).owner);
  await nav.go();nav.setView([.1,.2,2],[3,0,4]);
  await nav.go({site:'gate'});assert.equal(nav.current,'free');
  assert.deepEqual(nav.state.position,[0,0,0]);
  await nav.go({day:360});assert.equal(nav.current,'republic');
  await nav.go({day:1080});assert.equal(nav.current,'free');nav.dispose();
});
test('slow stale scene resolves after successor, including allocations after cancellation',async()=>{
  const gate=delay(),released=[];
  const nav=setup(async({state,signal,own})=>{
    const name=state.layer;
    own(()=>released.push(name));
    if(name==='city'){
      await gate.blocked;
      assert.equal(signal.aborted,true);
      own(()=>released.push('late'));
    }
    return name;
  });
  await nav.go();
  const slow=nav.go({layer:'city'});await flush();
  assert.equal(nav.current,'cluster');assert.equal(nav.target.layer,'city');
  assert.equal(nav.setView([0,0,1]),false);
  assert.equal(nav.save().layer,'cluster');
  assert.equal(await nav.go({layer:'ground'}),true);
  assert.equal(await slow,false);
  gate.done();await flush();
  assert.equal(nav.current,'ground');
  assert.deepEqual(released,['city','cluster','late']);
  nav.dispose();assert.equal(nav.stats.pending,0);
  assert.equal(released.at(-1),'ground');
});
test('error during preparation retains last successful state and rolls back in reverse order',async()=>{
  const order=[],nav=setup(({state,own})=>{
    if(state.day===7){
      own(()=>order.push(1));own(()=>order.push(2));throw Error('bad geometry');
    }
    if(state.day===8)return null;
    return {state};
  });
  await nav.go();
  const current=nav.current;
  await assert.rejects(nav.go({day:7}),/bad geometry/);
  await assert.rejects(nav.go({day:8}),/empty scene/);
  assert.equal(nav.current,current);assert.equal(nav.state.day,0);
  assert.deepEqual(order,[2,1]);assert.equal(nav.stats.pending,0);
  assert.ok(await nav.go({day:9}));nav.dispose();
});
test('bad saves cannot revoke a valid pending destination',async()=>{
  const gate=delay(),nav=setup(async({state})=>{if(state.day===6)await gate.blocked;return state;});
  await nav.go();
  const prev=nav.save(),next=nav.go({day:6});
  for(const patch of [{site:'bad'},{layer:'ocean'},{position:[1,NaN,3]},{quality:'unknown'},
    {day:1.23},{source:'other map'},{version:0},{cameras:{...prev.cameras,city:[1,0,-1]}}]){
    await assert.rejects(nav.restore({...prev,...patch}));assert.equal(nav.target.day,6);
  }
  gate.done();assert.ok(await next);assert.equal(nav.state.day,6);nav.dispose();
});
test('explicit cancellation and repeated disposal survive a late rejected loader',async()=>{
  const g=delay();let drops=0;
  const nav=setup(async({own})=>{own(()=>drops++);await g.blocked;return {};});
  const first=nav.go();await flush();assert.ok(nav.cancel());assert.equal(await first,false);
  assert.equal(nav.current,null);assert.equal(nav.cancel(),false);
  const next=nav.go();await flush();assert.ok(nav.dispose());assert.equal(await next,false);
  assert.equal(nav.dispose(),false);g.fail(Error('late failure'));await flush();
  assert.equal(drops,2);assert.equal(nav.stats.pending,0);assert.equal(nav.stats.active,0);
  await assert.rejects(nav.go(),/disposed/);
});
test('rapid replacement bounds outstanding work and retries identical destinations',async()=>{
  let active=0,peak=0,owned=0;
  const nav=setup(async({state,own})=>{
    active++;owned++;peak=Math.max(active,peak);
    own(()=>owned--);await flush();active--;return state.day;
  });
  const pending=[];
  for(let i=0;i<200;i++){pending.push(nav.go({day:i}));await Promise.resolve();}
  const results=await Promise.all(pending);await flush();
  assert.equal(results.filter(Boolean).length,1);assert.equal(nav.current,199);
  assert.equal(owned,1);assert.equal(nav.stats.pending,0);assert.ok(peak<=2);
  nav.dispose();assert.equal(owned,0);
});
test('cleanup exception is isolated and reported, other resources are still reclaimed',async()=>{
  let warnings=0,cleaned=0;
  const nav=setup(({own})=>{
    own(()=>cleaned++);own(()=>{throw Error('bad disposer');});return {};
  },{onReleaseError:()=>warnings++});
  await nav.go();await nav.go({layer:'city'});nav.dispose();
  assert.deepEqual([warnings,cleaned,nav.stats.releaseErrors],[2,2,2]);
});

import {buildLandingPatch,createRelief,planDistricts,stitchGrid,createTileMeshPlan,
  createDistrictLOD,WATER_Y} from '../src/shared/darkengine_surface_v1.js';
const {planTerrainLOD,terrainEdgeSamples}=await import(dep('terrain','src/dungeon/astra_terrain_lod_edge_plan_v1.mjs'));
const {selectLodLevel}=await import(dep('lod','src/dungeon/darkchoco_world_lod_v47.js'));
const seeds=[121,192,63,218,486,532,693];

// Pair the directed edges in the actual index stream, including tile borders.
// An unpaired inner edge detects either a crack, a T junction or reversed winding.
function checkTopology(index,width){
  const unmatched=new Set(),used=new Set();
  let area=0;
  const factor=width*width;
  function edge(a,b){
    const key=a*factor+b,reverse=b*factor+a;
    if(used.has(key))throw Error('duplicate oriented edge '+key);
    used.add(key);
    if(!unmatched.delete(reverse))unmatched.add(key);
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    if(Math.max(a,b,c)>=factor)throw Error('invalid vertex');
    const d=(c%width-a%width)*(Math.floor(b/width)-Math.floor(a/width))-
      (b%width-a%width)*(Math.floor(c/width)-Math.floor(a/width));
    if(d<=0)throw Error('fold or degenerate face');
    area+=d;
    edge(a,b);edge(b,c);edge(c,a);
  }
  assert.equal(area,2*(width-1)**2);
  const sides={north:new Set(),south:new Set(),east:new Set(),west:new Set()};
  for(const k of unmatched){
    const a=Math.floor(k/factor),b=k%factor;
    const x=a%width,z=Math.floor(a/width),xx=b%width,zz=Math.floor(b/width);
    if(z===zz&&(z===0||z===width-1))sides[z?'south':'north'].add(x).add(xx);
    else if(x===xx&&(x===0||x===width-1))sides[x?'east':'west'].add(z).add(zz);
    else throw Error('open interior edge '+[x,z,xx,zz].join(','));
  }
  return sides;
}
test('all 64 boundary masks share exactly the coarse samples from #563',()=>{
  for(const n of [2,4,8,16])for(let mask=0;mask<16;mask++){
    const names=['north','east','south','west'],edges=names.filter((a,i)=>mask&(1<<i));
    const outer=checkTopology(stitchGrid(n,edges),n+1);
    for(const key of names)assert.deepEqual([...outer[key]].sort((a,b)=>a-b),terrainEdgeSamples(n,edges.includes(key)));
  }
});

test('actual mixed-detail meshes have no open internal edges across 100 tiles at each of 7 ports',()=>{
  for(const seed of seeds){
    const patch=buildLandingPatch(seed),m=createTileMeshPlan(patch,planTerrainLOD);
    const measure=t=>t.x<4?125:5200+t.y*50;
    const a=m.update(measure,900,.68,17);
    assert.ok(a.changed&&a.triangles<a.full&&a.tiles.some(t=>t.stitch.length));
    checkTopology(m.indices.subarray(0,a.count),patch.width);
    const b=m.update(measure,900,.68,17);
    assert.ok(!b.changed);assert.equal(a.rewrites,b.rewrites);
    const c=m.update(()=>null,900,.68,17);assert.equal(c.count,0);
    const d=m.update(()=>100,900,.68,17);
    assert.ok(d.changed&&d.count>c.count);
    checkTopology(m.indices.subarray(0,d.count),patch.width);
  }
});

test('all landing sites preserve the harbour and reproducible building coordinates on dry land',()=>{
  let count=0;
  const unique=new Set();
  for(const seed of seeds){
    const patch=buildLandingPatch(seed),nation=planDistricts(patch);
    const same=buildLandingPatch(seed);
    assert.deepEqual(patch.points,same.points);
    assert.deepEqual(nation,planDistricts(same));
    assert.equal(nation.wards.length,14);assert.ok(nation.buildings.length>1000);
    count+=nation.buildings.length;
    unique.add(patch.ground(560,-130));
    for(const {x,z,radius} of nation.wards){
      for(const [dx,dz] of [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]])
        assert.ok(patch.ground(x+dx,z+dz)<WATER_Y);
    }
    for(const b of nation.buildings){
      if(b.type!=='house')continue;
      const corners=[-b.r,b.r].flatMap(x=>[-b.r,b.r].map(z=>patch.ground(b.x+x,b.z+z)));
      assert.ok(Math.min(...corners)>=WATER_Y+.49);
      assert.ok(Math.max(...corners)-Math.min(...corners)<=4.20001);
      assert.equal(patch.ground(b.x,b.z),b.y);
    }
  }
  assert.equal(unique.size,7);
  console.log('Landing zones',seeds.length,'buildings',count);
});

test('city LOD uses #237 hysteresis without replacing layout or writing unchanged transforms',()=>{
  const district=planDistricts(buildLandingPatch(121));
  const plan=createDistrictLOD(district,selectLodLevel),n=district.buildings.length;
  const first=plan.update(()=>32);assert.deepEqual(first.counts,[n,0,0]);
  const held=plan.update(()=>35);assert.deepEqual(held.counts,[n,0,0]);assert.equal(held.writes,first.writes);
  assert.deepEqual(plan.update(()=>38).counts,[0,n,0]);
  assert.deepEqual(plan.update(()=>80).counts,[0,0,n]);
  const half=plan.update(b=>b.id%2?null:38,true);
  assert.equal(half.visible,Math.ceil(n/2));
  const again=plan.update(()=>32,true);
  assert.deepEqual(again.counts,[0,n,0]);
  assert.equal(again.total,n);assert.equal(plan.update(()=>1).visible,n);
});

test('invalid patch queries and unsupported edge constraints fail closed',()=>{
  for(const seed of [-1,1.5,NaN,4294967296])assert.throws(()=>createRelief(seed));
  for(const k of [0,1,3,129])assert.throws(()=>stitchGrid(k));
  assert.throws(()=>stitchGrid(8,['unknown']));
  const p=buildLandingPatch(121);
  assert.throws(()=>p.ground(NaN,0));assert.throws(()=>p.ground(1601,0));
  assert.ok(Number.isFinite(p.ground(1600,1488)));
  assert.throws(()=>createTileMeshPlan(p,null));
});

// Index emitted triangles by cell, then intersect a vertical line in the XZ plane.
function renderedHeight(patch,index){
  const cells=new Map(),span=patch.width-1;
  for(let k=0;k<index.length;k+=3){
    const a=index[k],b=index[k+1],c=index[k+2];
    const ax=a%patch.width,az=Math.floor(a/patch.width),bx=b%patch.width,bz=Math.floor(b/patch.width),
      cx=c%patch.width,cz=Math.floor(c/patch.width);
    const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
    for(let j=Math.min(az,bz,cz);j<Math.max(az,bz,cz);j++){
      for(let i=Math.min(ax,bx,cx);i<Math.max(ax,bx,cx);i++){
        const key=j*span+i;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push({a,b,c,ax,az,bx,bz,cx,cz,det});
      }
    }
  }
  const height=id=>patch.points[3*id+1];
  return (x,z)=>{
    x=(x-patch.points[0])/patch.spacing;
    z=(z-patch.points[2])/patch.spacing;
    for(const {a,b,c,ax,az,bx,bz,cx,cz,det} of cells.get(Math.floor(z)*span+Math.floor(x))||[]){
      const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/det;
      const v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/det;
      if(Math.min(u,v,1-u-v)>-1e-8)return u*height(a)+v*height(b)+(1-u-v)*height(c);
    }
    throw Error('missing lot triangle');
  };
}

test('even coarse views retain the actual footing meshes at every outer-town centre and corner',()=>{
  let samples=0;
  for(const seed of seeds){
    const patch=buildLandingPatch(seed),layout=planDistricts(patch);
    const m=createTileMeshPlan(patch,planTerrainLOD,layout);
    // Drive unprotected tiles to the coarsest level, including stitches at town edges.
    const far=m.update(()=>1e6,844,.68,28);
    assert.ok(far.triangles<far.full&&far.tiles.some(t=>t.level===3));
    const index=m.indices.subarray(0,far.count);
    checkTopology(index,patch.width);
    const actual=renderedHeight(patch,index);
    for(const b of layout.buildings){
      if(b.type!=='house')continue;
      const r=b.r;
      for(const [dx,dz] of [[0,0],[-r,-r],[-r,r],[r,-r],[r,r]]){
        const x=b.x+dx,z=b.z+dz,y=actual(x,z);
        assert.ok(Math.abs(y-patch.ground(x,z))<1e-6);
        assert.ok(y>WATER_Y);
        samples++;
      }
    }
  }
  console.log('Foundation samples',samples);
});
