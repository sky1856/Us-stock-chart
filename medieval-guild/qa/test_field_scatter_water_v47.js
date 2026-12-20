// VV3 QA — field scatter + water v4.7. Run: node medieval-guild/qa/test_field_scatter_water_v47.js
import {
  VERIFICATION_LEVELS, ZONE_IDS, WATER_PRESET_IDS, WATER_PRESETS,
  SCATTER_CAPS, ZONE_FIELD_SPECS, patchTris,
  validateCatalog, getZoneSpec, getWaterPreset, listZones, planZoneScatter,
} from '../src/dungeon/field_scatter_water_v47.js';

let pass = 0; let fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log('FAIL', label); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const bad = (specs, presets, label) => ok(validateCatalog(specs, presets).ok === false, label);

// catalog sanity
ok(validateCatalog().ok, 'default catalog valid');
ok(ZONE_IDS.length === 5, 'five zones');
ok(JSON.stringify(WATER_PRESET_IDS) === JSON.stringify(['puddle', 'stream', 'harbor']), 'water ids');
ok(VERIFICATION_LEVELS.render === 'unverified' && VERIFICATION_LEVELS.device === 'unverified', 'verification levels');
for (const spec of ZONE_FIELD_SPECS) {
  ok(spec.grass.per100Mobile <= spec.grass.per100Desktop, `${spec.zoneId} grass mobile<=desktop`);
  ok(spec.scatter.pebblePer100Mobile <= spec.scatter.pebblePer100Desktop, `${spec.zoneId} pebble mobile<=desktop`);
  ok(spec.scatter.rockPer100Mobile <= spec.scatter.rockPer100Desktop, `${spec.zoneId} rock mobile<=desktop`);
  ok(patchTris(spec, 'mobile') <= SCATTER_CAPS.patchTrisMobileMax, `${spec.zoneId} mobile patch tris cap`);
  ok(patchTris(spec, 'mobile') <= patchTris(spec, 'desktop'), `${spec.zoneId} patch tris mobile<=desktop`);
  ok(spec.scatter.rockCollisionRadiusM <= spec.scatter.rockDiameterMaxM / 2, `${spec.zoneId} collision<=half diameter`);
  ok(spec.grass.swayAmpM < spec.grass.bladeHeightMaxM, `${spec.zoneId} sway<blade`);
}
ok(getZoneSpec('act2_harbor').waterPreset === 'harbor', 'harbor maps harbor');
ok(getZoneSpec('cursed_forest').waterPreset === 'stream', 'forest maps stream');
ok(getZoneSpec('arden_village').waterPreset === 'puddle', 'village maps puddle');
ok(WATER_PRESETS.stream.flowSpeedMps > WATER_PRESETS.puddle.flowSpeedMps, 'stream flows faster');
ok(WATER_PRESETS.harbor.waveAmpM > WATER_PRESETS.stream.waveAmpM, 'harbor waves most');
ok(getZoneSpec('constructor') === null, 'prototype zone null');
ok(getWaterPreset('constructor') === null, 'prototype water null');
ok(getWaterPreset('lava') === null, 'unregistered water null');
ok(listZones().length === 5, 'list all');
ok(listZones({ waterPreset: 'puddle' }).length === 3, 'list puddle zones');
ok(listZones({ waterPreset: 'harbor' })[0].zoneId === 'act2_harbor', 'list harbor zone');
ok(listZones({ waterPreset: 'lava' }) === null, 'list bad filter null');
ok(listZones({}) === null, 'list empty filter null');

// plan
const plan = planZoneScatter({ zoneId: 'cursed_forest', areaM2: 100, platform: 'desktop' });
ok(plan.ok && plan.grassTufts === 780 && plan.pebbles === 90 && plan.rocks === 8, 'plan counts 100m2');
ok(plan.waterPreset === 'stream' && plan.water.id === 'stream', 'plan water');
const planM = planZoneScatter({ zoneId: 'cursed_forest', areaM2: 100, platform: 'mobile' });
ok(planM.ok && planM.tris < plan.tris, 'mobile tris lower');
const planHalf = planZoneScatter({ zoneId: 'arden_village', areaM2: 50, platform: 'desktop' });
ok(planHalf.ok && planHalf.grassTufts === 260, 'plan floors by area');
ok(planZoneScatter({ zoneId: 'nope', areaM2: 100, platform: 'desktop' }).ok === false, 'plan bad zone');
ok(planZoneScatter({ zoneId: 'arden_village', areaM2: 0, platform: 'desktop' }).ok === false, 'plan zero area');
ok(planZoneScatter({ zoneId: 'arden_village', areaM2: 1e250, platform: 'desktop' }).ok === false, 'plan huge area');
ok(planZoneScatter({ zoneId: 'arden_village', areaM2: NaN, platform: 'desktop' }).ok === false, 'plan NaN area');
ok(planZoneScatter({ zoneId: 'arden_village', areaM2: 100, platform: 'tablet' }).ok === false, 'plan bad platform');
ok(planZoneScatter(null).ok === false, 'plan null');
ok(planZoneScatter({ zoneId: 'arden_village', areaM2: 100 }).ok === false, 'plan missing key');
ok(planZoneScatter({ zoneId: 'arden_village', areaM2: 100, platform: 'desktop', extra: 1 }).ok === false, 'plan extra key');

// counterexamples: catalog mutations must fail closed
let c = clone(ZONE_FIELD_SPECS); c[0].grass.per100Mobile = c[0].grass.per100Desktop + 1; bad(c, undefined, 'grass mobile>desktop');
c = clone(ZONE_FIELD_SPECS); c[0].grass.per100Mobile = 5000; bad(c, undefined, 'grass mobile over cap');
c = clone(ZONE_FIELD_SPECS); c[1].scatter.rockPer100Mobile = 99; bad(c, undefined, 'rock mobile over cap');
c = clone(ZONE_FIELD_SPECS); c[1].scatter.pebblePer100Desktop = 1e250; bad(c, undefined, 'huge density');
c = clone(ZONE_FIELD_SPECS); c[2].grass.swayAmpM = c[2].grass.bladeHeightMaxM; bad(c, undefined, 'sway equals blade');
c = clone(ZONE_FIELD_SPECS); c[2].grass.bladeHeightMinM = 0.9; bad(c, undefined, 'blade range inverted');
c = clone(ZONE_FIELD_SPECS); c[0].scatter.rockCollisionRadiusM = c[0].scatter.rockDiameterMaxM; bad(c, undefined, 'collision full diameter');
c = clone(ZONE_FIELD_SPECS); c[0].scatter.minSpacingM = 0.5; bad(c, undefined, 'spacing below rock diameter');
c = clone(ZONE_FIELD_SPECS); c[3].scatter.pebbleDiameterMaxM = 0.5; bad(c, undefined, 'pebble over cap / not smaller');
c = clone(ZONE_FIELD_SPECS); c[0].waterPreset = 'harbor'; bad(c, undefined, 'harbor water in village');
c = clone(ZONE_FIELD_SPECS); c[4].waterPreset = 'puddle'; bad(c, undefined, 'harbor zone puddle');
c = clone(ZONE_FIELD_SPECS); c[2].waterPreset = 'lava'; bad(c, undefined, 'unregistered water');
c = clone(ZONE_FIELD_SPECS); c[2].waterPreset = 'constructor'; bad(c, undefined, 'prototype water in spec');
c = clone(ZONE_FIELD_SPECS); c[0].zoneId = 'constructor'; bad(c, undefined, 'prototype zone in spec');
c = clone(ZONE_FIELD_SPECS); c[1].zoneId = c[0].zoneId; bad(c, undefined, 'duplicate zone');
c = clone(ZONE_FIELD_SPECS); c.pop(); bad(c, undefined, 'missing zone');
bad([], undefined, 'empty catalog');
bad(null, undefined, 'null catalog');
c = clone(ZONE_FIELD_SPECS); c[0].name = 42; bad(c, undefined, 'numeric name');
c = clone(ZONE_FIELD_SPECS); c[0].grass.colorTag = 'neon'; bad(c, undefined, 'unregistered color tag');
c = clone(ZONE_FIELD_SPECS); delete c[0].grass.swayFreqHz; bad(c, undefined, 'missing grass key');
c = clone(ZONE_FIELD_SPECS); c[0].extra = 1; bad(c, undefined, 'extra spec key');

// water preset mutations
let w = clone(WATER_PRESETS); w.stream.flowSpeedMps = 0; bad(undefined, w, 'stream not flowing');
w = clone(WATER_PRESETS); w.harbor.waveAmpM = 0; bad(undefined, w, 'harbor no waves');
w = clone(WATER_PRESETS); w.puddle.opacity = 2; bad(undefined, w, 'opacity over 1');
w = clone(WATER_PRESETS); delete w.stream; bad(undefined, w, 'missing preset');
w = clone(WATER_PRESETS); w.lava = clone(w.puddle); bad(undefined, w, 'extra preset');
w = clone(WATER_PRESETS); w.puddle.id = 'stream'; bad(undefined, w, 'preset id mismatch');

// polluted input: sparse, throwing getter, accessor
c = clone(ZONE_FIELD_SPECS); c.length = 6; bad(c, undefined, 'sparse catalog');
const evil = clone(ZONE_FIELD_SPECS);
Object.defineProperty(evil[0].grass, 'per100Desktop', { get() { throw new Error('boom'); } });
bad(evil, undefined, 'throwing getter not invoked');
const evilPlan = { zoneId: 'arden_village', areaM2: 100 };
Object.defineProperty(evilPlan, 'platform', { get() { throw new Error('boom'); } });
ok(planZoneScatter(evilPlan).ok === false, 'plan throwing getter');

console.log(`VV3 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
