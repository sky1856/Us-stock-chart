import test from 'node:test';
import assert from 'node:assert/strict';
import sample from '../preview/arca-stellar-world.json' with {type:'json'};
import {createStellarWorld as create, AU_PER_LY} from '../src/shared/darkengine_stellar_world_v1.js';

const copy=()=>structuredClone(sample);
const make=fn=>{const d=copy();fn(d);return create(d);};
const trip=(w,day)=>w.plan('vesper','dawn',day,'arcadia');
const change=(day,...changes)=>({day,title:'test',changes});
const close=(blocked,lane='gate')=>({type:'passage',lane,blocked});
const pact=relation=>({type:'treaty',a:'arcadia',b:'republic',relation});
const swap=(rig,together)=>({type:'crew',rig,pilot:together?'kairos':null,
  partner:together?'serena':null,sync:together?93:0});
const world=create(sample);

test('author data and runtime snapshots have independent ownership',()=>{
  const input=copy(), w=create(input);
  input.systems.length=0; input.events[1].changes[0].blocked=false;
  assert.equal(w.definition.systems.length,7);
  assert.equal(w.at(120).lanes[0].blocked,true);
  assert.throws(()=>{w.at(0).systems[0].pos[0]=900});
  assert.throws(()=>{trip(w,0).legs[0].leave=77});
  assert.throws(()=>{w.definition.rigs.push({})});
  assert.deepEqual(w.at(900),create(JSON.parse(JSON.stringify(w.definition))).at(900));
});

test('independent eras, no future headlines, exact backwards seek',()=>{
  const before=world.at(359);
  assert.equal(before.events.length,2);
  assert.deepEqual([before.year,before.dayOfYear],[1,360]);
  assert.equal(before.systems[2].owner,'free');
  const attacked=world.at(360);
  assert.deepEqual([attacked.year,attacked.dayOfYear],[2,1]);
  assert.equal(attacked.systems[2].owner,'republic');
  assert.equal(world.at(1080).systems[2].owner,'free');
  assert.deepEqual(world.at(359),before);
  assert.equal(world.at(0).events.length,1);
});

test('symmetric diplomacy, war, ceasefire and alliance',()=>{
  for (const [day,status] of [[0,'neutral'],[360,'war'],[720,'neutral'],[1440,'allied']]) {
    assert.equal(world.relation('republic','arcadia',day),status);
    assert.equal(world.relation('arcadia','republic',day),status);
  }
  assert.equal(world.relation('free','free',360),'self');
  assert.equal(world.at(360,'arcadia').lanes[6].status,'war');
  assert.equal(world.at(360).lanes[6].status,'open');
});

test('personal link, damage, repair and missing crew stay separate',()=>{
  const facts=t=>{const {ready,power,repairCost}=world.at(t).rigs[0];return [ready,power,repairCost]};
  assert.deepEqual(facts(0),[true,960,0]);
  assert.deepEqual(facts(120),[true,643,1485]);
  assert.deepEqual(facts(360),[false,0,1485]);
  assert.deepEqual(facts(720),[true,792,450]);
  assert.deepEqual(facts(1080),[true,1000,0]);
  assert.equal(world.at(0).rigs[1].ready,false);
  const w=make(d=>d.events=[change(3,{type:'hull',rig:'gold',hull:0},
    {type:'transfer',rig:'gold',owner:'free'})]);
  assert.equal(w.at(3).rigs[0].owner,'free');
  assert.equal(w.at(3).rigs[0].ready,false);
  assert.equal(w.at(2).rigs[0].owner,'arcadia');
});

test('atomic simultaneous seat swap regardless of ordering',()=>{
  const w=make(d=>d.events=[change(8,swap('silver',true),swap('gold',false))]);
  assert.deepEqual(w.at(7).rigs.map(r=>r.ready),[true,false]);
  assert.deepEqual(w.at(8).rigs.map(r=>r.ready),[false,true]);
  assert.throws(()=>make(d=>d.events=[change(8,swap('silver',true))]),/double assignment/);
  assert.throws(()=>make(d=>d.rigs[1].partner='serena'),/double assignment/);
  assert.throws(()=>make(d=>d.rigs[0].pilot='serena'),/expected pilot/);
  assert.throws(()=>make(d=>d.rigs[1].sync=1),/both seats/);
});

test('billion-day circular orbits preserve radius and exact period',()=>{
  for (const p of sample.planets) {
    const v=world.relativeAU(p.id,p.system,1000000000);
    assert.ok(Math.abs(Math.hypot(...v)-p.au)<1e-12);
    assert.deepEqual(world.relativeAU(p.id,p.system,1000000000%p.period),v);
    assert.deepEqual(world.relativeAU(p.id,p.id,21),[0,0,0]);
  }
});
test('rebasing preserves tiny local offsets at a distant anchor',()=>{
  const w=make(d=>{d.systems[0].pos=[9000000,8000000,7000000];d.planets[0].au=0.00001;});
  assert.ok(Math.abs(Math.hypot(...w.relativeAU('planet0','vesper',9))-1e-5)<1e-16);
  assert.equal(world.relativeAU('iris','vesper',0)[0],4.45*AU_PER_LY);
  const vec=world.relativeAU('planet1','planet0',6);
  assert.ok(vec.every((x,i)=>x===-world.relativeAU('planet0','planet1',6)[i]));
});

test('network chooses earliest route and waits for gate instead of counting hops',()=>{
  assert.equal(trip(world,0).days,9);
  assert.equal(trip(world,120).days,15);
  assert.equal(trip(world,1080).days,9);
  assert.equal(trip(world,58).wait,2);
  assert.equal(trip(world,58).days,11);
  assert.equal(trip(world,360).arrive,725);
  assert.equal(trip(world,360).wait,347);
  assert.deepEqual(world.plan('iris','iris',128).legs,[]);
  assert.equal(world.plan('dawn','vesper',0).days,15);
});

test('cyclic window wraps across the period boundary',()=>{
  const w=make(d=>{d.events=[]; Object.assign(d.lanes[0],{period:10,offset:8,window:4})});
  assert.deepEqual([0,1,2,7,8,9,10,11,12].map(t=>w.transit('gate',t)),[0,1,8,8,8,9,10,11,18]);
});
test('closure exactly at arrival invalidates the trip, following day does not',()=>{
  for(const day of [2,3,4]){
    const w=make(d=>{d.lanes=d.lanes.slice(0,1);d.events=[change(day,close(true))];});
    assert.equal(w.transit('gate',0),day<=3?null:0);
    assert.equal(w.at(0).lanes[0].status,day<=3?'unsafe':'open');
    assert.equal(w.plan('vesper','dawn',0),null);
  }
});
test('waiting skips multiple impassable eras and event-at-zero',()=>{
  const w=make(d=>d.events=[change(0,close(true)),change(100,close(false)),
    change(121,close(true)),change(900000001,close(false))]);
  assert.equal(w.at(0).lanes[0].blocked,true);
  assert.equal(w.transit('gate',0),900000001);
  assert.equal(w.transit('gate',999999999),null);
});

test('changing ownership during a journey is evaluated at each transition',()=>{
  const w=make(d=>d.events=[change(1,pact('war')),change(2,{type:'control',system:'iris',owner:'republic'}),
    change(3,pact('neutral'))]);
  assert.equal(w.transit('gate',0,'arcadia'),3);
  assert.equal(w.transit('gate',0,null),0);
  assert.equal(w.at(0,'arcadia').lanes[0].status,'unsafe');
});

test('a docked vessel may wait through a hostile takeover, but cannot depart during it',()=>{
  const w=make(d=>{
    d.lanes=[{...d.lanes[0],blocked:true,period:1,window:1}];
    d.events=[
      change(1,pact('war'),{type:'control',system:'vesper',owner:'republic'}),
      change(2,close(false)),
      change(6,{type:'control',system:'vesper',owner:'arcadia'})
    ];
  });
  const route=w.plan('vesper','iris',0,'arcadia');
  assert.equal(route.wait,6);
  assert.equal(route.legs[0].leave,6);
  assert.equal(route.arrive,9);
  assert.equal(w.transit('gate',2,'arcadia'),6);
  assert.equal(w.transit('gate',2,null),2);
});

test('independent day-by-day oracle matches the event solver on generated networks',()=>{
  let n=8037, checked=0;
  const rand=max=>((n=(Math.imul(n,1664525)+1013904223)>>>0)%max);
  for(let i=0;i<25;++i){
    const d=copy();
    for(const l of d.lanes) {
      l.period=rand(8)+1; l.window=rand(l.period)+1; l.offset=rand(l.period);
      l.days=rand(5)+1; l.blocked=rand(8)===0;
    }
    d.events=Array.from({length:12},(_,j)=>change(j*3,
      close(rand(3)===0,d.lanes[rand(d.lanes.length)].id),
      pact(rand(3)===1?'war':'neutral'),
      {type:'control',system:'iris',owner:rand(2)?'republic':'free'}));
    const w=create(d), safe=[];
    for(let t=0;t<=54;t++){
      const latest=d.events.filter(e=>e.day<=t).flatMap(e=>e.changes).reverse();
      const war=latest.find(c=>c.type==='treaty').relation==='war';
      const owner=id=>latest.find(c=>c.system===id)?.owner??d.systems.find(s=>s.id===id).owner;
      safe[t]=new Set(d.lanes.filter(l=>!(latest.find(c=>c.lane===l.id)?.blocked??l.blocked)
        && !(war && [l.a,l.b].some(s=>owner(s)==='republic'))).map(l=>l.id));
    }
    for (const start of [0,5,14,22]) {
      const seen=new Map([['vesper',start]]);
      for(let t=start;t<=54;t++) for(const l of d.lanes) {
        if (t+l.days>54 || (t-l.offset+l.period)%l.period>=l.window) continue;
        if (!safe.slice(t,t+l.days+1).every(s=>s.has(l.id))) continue;
        for(const [a,b] of [[l.a,l.b],[l.b,l.a]]) if(seen.get(a)<=t && (seen.get(b)??Infinity)>t+l.days)
          seen.set(b,t+l.days);
      }
      for(const id of d.systems.map(s=>s.id)) {
        const trip=w.plan('vesper',id,start,'arcadia');
        assert.equal(trip && trip.arrive<=54?trip.arrive:undefined,seen.get(id));checked++;
      }
    }
  }
  assert.equal(checked,700);
});

test('invalid data cannot mutate a previous world',()=>{
  const before=world.at(360);
  for(const edit of [
    d=>d.systems[1].id='vesper',d=>d.systems[0].pos[2]=Infinity,
    d=>d.lanes[0].days=0,d=>d.lanes[0].offset=60,d=>d.lanes[0].window=61,
    d=>d.lanes[0].blocked=0,d=>d.lanes[0].a='iris',d=>d.planets[0].system='missing',
    d=>d.rigs[0].hull=-1,d=>d.factions[0].color='red',d=>d.events.reverse(),
    d=>d.events[0].changes=[pact('war'),pact('neutral')],d=>d.events[0].changes=[{type:'bad'}],
    d=>d.events[0].changes=[{type:'crew',rig:'gold',pilot:null,partner:null,sync:101}],
    d=>d.events[0].changes=[{type:'passage',lane:'gate',blocked:true,typo:true}]
  ]) assert.throws(()=>make(edit),TypeError);
  assert.deepEqual(world.at(360),before);
});
test('invalid requests fail closed',()=>{
  for(const t of [-1,0.4,'0',NaN,Infinity,1e9+1]) assert.throws(()=>world.at(t));
  assert.throws(()=>world.at(0,'missing'));
  assert.throws(()=>world.plan('planet1','iris',99));
  assert.throws(()=>world.transit('missing',0));
  assert.throws(()=>world.relativeAU('x','y',1));
});
test('definition can represent a single unrelated system without pilots or lore',()=>{
  const w=create({schema:1,name:'B',daysPerYear:2,factions:[{id:'f',name:'F',color:'#bbbbbb'}],
    systems:[{id:'s',name:'S',pos:[0,0,0],owner:'f'}],lanes:[],people:[],rigs:[],planets:[],events:[]});
  assert.equal(w.at(2).year,2);
  assert.equal(w.plan('s','s',2).days,0);
});

test('adding a system atomically binds its own orbits and connections',()=>{
  const system={id:'nova',name:'N',owner:'free',pos:[3,5,8]};
  const planet={...sample.planets[0],id:'nova1',system:'nova'};
  const lane={...sample.lanes[1],id:'novo',b:'nova'};
  const revised=world.withSystem(system,{planets:[planet],lanes:[lane]});
  assert.equal(revised.plan('vesper','nova',0).days,lane.days);
  assert.equal(revised.at(100).planets.at(-1).system,'nova');
  assert.throws(()=>world.withSystem(system,{lanes:[sample.lanes[0]]}),/linkage/);
  assert.throws(()=>world.withSystem(system,{planets:[sample.planets[0]]}),/linkage/);
  assert.equal(world.definition.systems.length,7);
  assert.equal(world.at(0).planets.length,12);
});
test('editing history validates future conflicts and keeps the original usable',()=>{
  const next=world.withEvent(change(2,close(true)));
  assert.equal(trip(next,2).days,15);
  assert.equal(trip(next,1).days,15); // even the prior launch would hit the blockade
  assert.equal(trip(world,1).days,9);
  assert.throws(()=>world.withEvent(change(120,close(false))),/occupied/);
  assert.throws(()=>world.withEvent(change(500,swap('gold',false),swap('silver',true))),/day 720/);
  assert.equal(world.at(720).rigs[0].ready,true);
  assert.deepEqual(next.definition.events.map(e=>e.day),[0,2,120,360,720,1080,1440]);
});
