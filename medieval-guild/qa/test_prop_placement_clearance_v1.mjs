import assert from 'node:assert/strict';
import {validatePlacementManifest as V,MODULE_ID,MODULE_VERSION} from '../modules/prop_placement_clearance_v1.js';
let n=0;const t=(name,fn)=>{fn();n++;console.log('ok',name);};
const base=()=>({sceneId:'arden-river',generation:1,
  bounds:{minX:-50,maxX:50,minZ:-50,maxZ:50},
  props:[
    {id:'reeds1',assetId:'b37-arden-river-reeds-clump',kind:'decor',x:-10,z:5,radius:0.8,height:1.2},
    {id:'bollard1',assetId:'b37-arden-weathered-mooring-bollard',kind:'solid',x:0,z:8,radius:0.35,height:0.9,slopeDeg:4},
    {id:'log1',assetId:'b37-arden-fallen-mossy-log',kind:'solid',x:6,z:8,radius:1.4,height:0.7,slopeDeg:10},
  ],
  keepouts:[
    {id:'spawn1',kind:'spawn',x:0,z:-20,radius:1.5},
    {id:'path1',kind:'path',x:0,z:0,radius:2},
    {id:'door1',kind:'door',x:20,z:-20,radius:1},
  ]});
const codes=r=>(r.violations||[]).map(v=>v.code);

t('meta',()=>{assert.equal(MODULE_ID,'prop_placement_clearance_v1');assert.equal(MODULE_VERSION,'1.0.0');});
t('valid passes unverified',()=>{const r=V(base());assert.equal(r.ok,true,r.reason);assert.equal(r.verified,false);assert.equal(r.applied,false);assert.equal(r.propCount,3);});
t('solid overlap',()=>{const m=base();m.props[2].x=0.5;const r=V(m);assert.equal(r.ok,false);assert.ok(codes(r).includes('solid_overlap'));});
t('tangent plus gap passes',()=>{const m=base();m.props[2].x=0.35+1.4+0.02;assert.equal(V(m).ok,true);});
t('stack exemption both stackable same group',()=>{const m=base();m.props[1].stackable=true;m.props[1].stackGroup='firewood';m.props[2].stackable=true;m.props[2].stackGroup='firewood';m.props[2].x=0.5;assert.equal(V(m).ok,true);});
t('stack abuse one side only',()=>{const m=base();m.props[1].stackable=true;m.props[1].stackGroup='firewood';m.props[2].x=0.5;assert.ok(codes(V(m)).includes('solid_overlap'));});
t('stack group without stackable',()=>{const m=base();m.props[1].stackGroup='x';assert.ok(codes(V(m)).includes('stack_group_without_stackable'));});
t('duplicate id',()=>{const m=base();m.props[2].id='bollard1';assert.ok(codes(V(m)).includes('duplicate_id'));});
t('prop id collides keepout id',()=>{const m=base();m.props[0].id='spawn1';assert.ok(codes(V(m)).includes('duplicate_id'));});
t('duplicate placement decor',()=>{const m=base();m.props.push({id:'reeds2',assetId:'b37-arden-river-reeds-clump',kind:'decor',x:-10,z:5,radius:0.8,height:1});assert.ok(codes(V(m)).includes('duplicate_placement'));});
t('out of bounds circle',()=>{const m=base();m.props[2].x=49.5;assert.ok(codes(V(m)).includes('out_of_bounds'));});
t('path clearance',()=>{const m=base();m.props[1].x=0;m.props[1].z=2.5;assert.ok(codes(V(m)).includes('keepout_clearance'));});
t('clearance exact boundary passes',()=>{const m=base();m.props[1].z=2+0.35+0.35;assert.equal(V(m).ok,true);});
t('clearance below floor rejected',()=>{const m=base();m.clearance={path:0};const r=V(m);assert.equal(r.ok,false);assert.equal(r.reason,'clearance_below_floor');});
t('raised clearance enforced',()=>{const m=base();m.clearance={path:6};assert.ok(codes(V(m)).includes('keepout_clearance'));});
t('spawn keepout missing',()=>{const m=base();m.keepouts=m.keepouts.filter(k=>k.kind!=='spawn');assert.ok(codes(V(m)).includes('spawn_keepout_missing'));});
t('keepouts unmeasured rejected',()=>{const m=base();m.keepouts=[];assert.equal(V(m).reason,'keepouts_unmeasured');});
t('empty props not a pass',()=>{const m=base();m.props=[];assert.equal(V(m).reason,'empty_props_not_a_pass');});
t('slope unknown solid',()=>{const m=base();delete m.props[1].slopeDeg;assert.ok(codes(V(m)).includes('slope_unknown'));});
t('slope too steep',()=>{const m=base();m.props[1].slopeDeg=31;assert.ok(codes(V(m)).includes('slope_too_steep'));});
t('trigger buried',()=>{const m=base();m.props.push({id:'poi1',assetId:'poi',kind:'trigger',x:6,z:8,radius:1});assert.ok(codes(V(m)).includes('trigger_buried_in_solid'));});
t('trigger overlap',()=>{const m=base();m.props.push({id:'t1',assetId:'poi',kind:'trigger',x:-20,z:-20,radius:2},{id:'t2',assetId:'poi',kind:'trigger',x:-19,z:-20,radius:2});assert.ok(codes(V(m)).includes('trigger_overlap'));});
t('tall decor blocks door',()=>{const m=base();m.props[0].x=20;m.props[0].z=-19;assert.ok(codes(V(m)).includes('decor_blocks_keepout'));});
t('low decor at door passes',()=>{const m=base();m.props[0].x=20;m.props[0].z=-19;m.props[0].height=0.2;assert.equal(V(m).ok,true);});
t('decor height unknown blocks',()=>{const m=base();m.props[0].x=20;m.props[0].z=-19;delete m.props[0].height;assert.ok(codes(V(m)).includes('decor_blocks_keepout'));});
t('NaN coordinate rejected',()=>{const m=base();m.props[0].x=NaN;assert.equal(V(m).ok,false);});
t('Infinity radius rejected',()=>{const m=base();m.props[0].radius=Infinity;assert.equal(V(m).ok,false);});
t('radius zero rejected',()=>{const m=base();m.props[0].radius=0;assert.equal(V(m).reason,'prop_invalid');});
t('unknown kind rejected',()=>{const m=base();m.props[0].kind='wall';assert.equal(V(m).ok,false);});
t('smuggled verified field rejected',()=>{const m=base();m.verified=true;assert.equal(V(m).ok,false);});
t('getter not invoked',()=>{const m=base();let called=false;Object.defineProperty(m.props[0],'x',{get(){called=true;return 0;}});const r=V(m);assert.equal(r.ok,false);assert.equal(called,false);});
t('proto key rejected',()=>{const m=JSON.parse(JSON.stringify(base()));m.props[0]=JSON.parse('{"__proto__":{"polluted":1},"id":"a","assetId":"b","kind":"decor","x":0,"z":30,"radius":1}');assert.equal(V(m).ok,false);assert.equal({}.polluted,undefined);});
t('sparse props rejected',()=>{const m=base();m.props=new Array(3);m.props[0]=base().props[0];assert.equal(V(m).ok,false);});
t('too many props',()=>{const m=base();m.props=Array.from({length:513},(_,i)=>({id:'p'+i,assetId:'a',kind:'decor',x:-49+(i%90),z:40,radius:0.1,height:0.1}));assert.equal(V(m).reason,'too_many_props');});
t('generation negative',()=>{const m=base();m.generation=-1;assert.equal(V(m).ok,false);});
t('bounds inverted',()=>{const m=base();m.bounds.maxX=-60;assert.equal(V(m).ok,false);});
t('deterministic violation order',()=>{const m=base();m.props[2].x=0.5;m.props[1].slopeDeg=40;const a=V(m),b2=V(m);assert.deepEqual(a.violations,b2.violations);assert.equal(a.digest,b2.digest);});
t('digest changes on move',()=>{const m=base();const d1=V(m).digest;m.props[0].x+=1;assert.notEqual(V(m).digest,d1);});
t('input mutation after call does not change result',()=>{const m=base();const r=V(m);m.props[1].x=999;assert.equal(r.ok,true);assert.equal(Object.isFrozen(r),true);});
t('argumentless call rejected',()=>{assert.equal(V().ok,false);assert.equal(V(null).ok,false);});
console.log(`PASS ${n}/${n}`);
