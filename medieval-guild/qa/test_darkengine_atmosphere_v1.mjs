import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three/three.module.min.js';
import { createDarkEngineAtmosphere as create, ATMOSPHERE_PRESETS } from '../src/shared/darkengine_atmosphere_v1.js';

const make = (opts = {}) => create({THREE:T,scene:new T.Scene(),tier:'mobile',...opts});
const slots = a => a.group.children[0].material.uniforms;
const ranges = a => a.group.children[1].geometry;
const bytes = a => slots(a).uWeather.value.image.data;
const water = () => ({
  uSunDir:{value:new T.Vector3(0,1,0)}, uSkyHorizon:{value:new T.Color(1,0,1)},
  uSkyZenith:{value:new T.Color()}, uSunColor:{value:new T.Color()}, uTime:{value:15}
});

for (const tier of ['mobile','high']) {
  test(tier + ' has one indexed range mesh, a single sky and no per-frame resource churn', () => {
    const a = make({tier});
    const {layers,triangles,texelBytes,bufferBytes,textureSize} = a.stats;
    assert.equal(a.stats.drawCalls,2);
    assert.equal(layers, tier === 'mobile' ? 2 : 3);
    assert.ok(triangles < (tier === 'mobile' ? 4000 : 18000));
    assert.ok(texelBytes+bufferBytes <= (tier === 'mobile' ? 200000 : 820000));
    assert.equal(textureSize,tier === 'mobile' ? 128 : 256);
    const g = ranges(a), tex = slots(a).uWeather.value;
    assert.equal(tex.wrapS,T.RepeatWrapping);
    assert.equal(tex.wrapT,T.RepeatWrapping);
    assert.equal(tex.colorSpace,T.NoColorSpace);
    assert.ok(g.index.array.every(i => i < g.attributes.position.count));
    assert.ok(Object.values(g.attributes).every(x => x.array.every(Number.isFinite)));
    for (let i = 0; i < 300; i++) a.update(1/60);
    assert.equal(g,ranges(a));
    assert.equal(tex,slots(a).uWeather.value);
    assert.equal(a.setTier(tier),false);
    assert.equal(a.group.children[0].material.depthWrite,false);
    assert.deepEqual(new T.Raycaster().intersectObject(a.group,true),[]);
    a.dispose();
    console.log(tier,JSON.stringify(a.stats));
  });

  test(tier + ' closes every range without a color, position or normal seam', () => {
    const a = make({tier}), g = ranges(a), {aSlope,normal,position} = g.attributes;
    let first = 0, bands = 0;
    for (let i=1;i<=position.count;i++) {
      if (i < position.count && aSlope.getY(i) === aSlope.getY(first)) continue;
      let rows = 1;
      while (aSlope.getX(first + rows) > 0) ++rows;
      assert.ok(i-first > rows*128);
      for (let j=0;j<rows;j++) for (const attr of [normal,position,aSlope]) {
        const read = index => new T.Vector3().fromBufferAttribute(attr,index);
        assert.deepEqual(read(first+j),read(i-rows+j));
      }
      bands++; first=i;
    }
    assert.equal(bands,a.stats.layers);
    a.dispose();
  });
}

test('deterministic across independent worlds and variable by seed', () => {
  const a=make(), b=make(), c=make({seed:7});
  assert.deepEqual(bytes(a),bytes(b));
  assert.notDeepEqual(bytes(a),bytes(c));
  assert.deepEqual(ranges(a).attributes.position.array,ranges(b).attributes.position.array);
  assert.notDeepEqual(ranges(a).attributes.position.array,ranges(c).attributes.position.array);
  a.update(0.1);
  assert.notDeepEqual(slots(a).uWind.value,slots(b).uWind.value);
  for (const x of [a,b,c]) x.dispose();
});

test('sun and target are read in world coordinates, zero direction never poisons water', () => {
  const root = new T.Group(), light = new T.DirectionalLight();
  root.add(light); root.position.set(2,1,4);
  light.position.set(1,3,0);
  light.target.position.set(0,0,4);
  const a=make({light}), w=water();
  a.bindWater(w);
  assert.ok(w.uSunDir.value.distanceTo(new T.Vector3(0.6,0.8,0)) < 1e-6);
  light.target.position.set(3,4,4);
  a.update(0.01);
  assert.ok(w.uSunDir.value.distanceTo(new T.Vector3(0.6,0.8,0)) < 1e-6);
  assert.equal(w.uTime.value,15);
  assert.equal(a.setDirection({x:0,y:0,z:0}),false);
  assert.equal(a.setDirection({x:Infinity,y:0,z:0}),false);
  light.position.set(1,0,0);
  a.update(0);
  assert.deepEqual(w.uSunDir.value,new T.Vector3(0,-1,0));
  a.dispose();
});

test('weather follows bounded time, interrupted palette transitions and reduced motion', () => {
  const a=make({wind:-0.2}), w=water();
  a.bindWater(w);
  const start=w.uSkyZenith.value.clone();
  for (const v of [NaN,Infinity,-2,undefined]) assert.equal(a.update(v),false);
  a.setPreset('sunset',1);
  a.update(1e6);
  const partial=w.uSkyZenith.value.clone();
  assert.notDeepEqual(partial,start);
  a.setPreset('moonlit',0.5);
  assert.deepEqual(w.uSkyZenith.value,partial);
  a.setReducedMotion(true);
  const p = slots(a).uWind.value.clone();
  assert.ok(p.x > 0.97 && p.x < 1);
  assert.equal(slots(a).uNight.value,1);
  a.update(0.1);
  assert.deepEqual(slots(a).uWind.value,p);
  for (const preset of ATMOSPHERE_PRESETS) a.setPreset(preset,5);
  a.setPreset('clear',5);
  assert.ok(w.uSkyZenith.value.equals(start));
  assert.equal(a.setCoverage(3),true);
  assert.equal(a.setCoverage(NaN),false);
  assert.equal(slots(a).uClouds.value,1);
  a.dispose();
});

test('tier swaps keep bindings and release geometry, materials, textures exactly once', () => {
  const scene=new T.Scene(), a=make({scene}), w=water();
  const orig=w.uSunDir.value, counters=[];
  a.bindWater(w);
  for (let i=0;i<5;i++) {
    assert.equal(scene.children.length,1);
    const resources=[slots(a).uWeather.value, ...a.group.children.flatMap(m=>[m.geometry,m.material])];
    for (const r of resources) {
      const n = counters.length;
      counters.push(0);
      r.addEventListener('dispose',()=>counters[n]++);
    }
    assert.equal(w.uSunDir.value,slots(a).uSunDir.value);
    if (i<4) a.setTier(i%2?'mobile':'high');
  }
  assert.equal(a.dispose(),true);
  assert.equal(a.dispose(),false);
  assert.equal(a.update(0.1),false);
  assert.equal(a.setTier('high'),false);
  assert.ok(counters.length===25 && counters.every(n=>n===1));
  assert.equal(w.uSunDir.value,orig);
  assert.equal(scene.children.length,0);
});

test('multiple water clients restore only their own uniform slots', () => {
  const a=make(), b=make(), w1=water(), w2=water();
  const original = w1.uSunDir.value;
  const off = a.bindWater(w1);
  a.bindWater(w2);
  assert.throws(()=>b.bindWater(w1));
  const custom=new T.Color(0x123456);
  w1.uSunColor.value=custom;
  assert.equal(off(),true);
  assert.equal(off(),false);
  assert.equal(w1.uSunDir.value,original);
  assert.equal(w1.uSunColor.value,custom);
  b.bindWater(w1);
  a.dispose();
  assert.equal(w1.uSunDir.value,slots(b).uSunDir.value);
  b.dispose();
});

test('a failed water binding is atomic and aliased uniforms are rejected', () => {
  const a=make(), w=water();
  const original=w.uSunDir.value;
  assert.throws(()=>a.bindWater({...w,uSkyZenith:w.uSkyHorizon}));
  assert.throws(()=>a.bindWater({...w,uSunColor:{value:3}}));
  assert.equal(w.uSunDir.value,original);
  a.bindWater(w);
  a.dispose();
});

test('sky-only mode, explicit replacements and host lighting survive teardown', () => {
  const scene=new T.Scene(), x=new T.Object3D(), y=new T.Object3D();
  scene.add(x,y); y.visible=false;
  scene.fog=new T.FogExp2(0x556677,0.21);
  const fog=scene.fog;
  const a=make({scene,replace:[x,y,x],mountains:false});
  assert.equal(a.stats.drawCalls,1);
  assert.equal(a.stats.layers,0);
  assert.equal(x.visible,false);
  assert.throws(()=>make({scene}));
  a.dispose();
  assert.equal(x.visible,true);
  assert.equal(y.visible,false);
  assert.deepEqual(scene.children,[x,y]);
  assert.equal(scene.fog,fog);
  make({scene}).dispose();
});

test('invalid parameters leave scene untouched', () => {
  const scene=new T.Scene();
  for (const params of [{preset:'bad'}, {tier:'__proto__'}, {radius:NaN}, {direction:{x:0,y:0,z:0}},
    {seed:NaN}, {wind:NaN}, {coverage:5}, {replace:[new T.Mesh()]}, {light:new T.PointLight()}]) {
    assert.throws(()=>make({...params,scene}));
    assert.equal(scene.children.length,0);
  }
});
