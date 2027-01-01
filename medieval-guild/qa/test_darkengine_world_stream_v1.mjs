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
