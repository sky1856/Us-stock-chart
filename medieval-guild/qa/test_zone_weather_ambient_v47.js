// VV1 QA — 구역별 날씨·환경음 프리셋
import {
  ZONE_WEATHER_PRESETS, REQUIRED_ZONE_IDS, WEATHER_LIMITS, EXPECTED_ZONE_WEATHER,
  validatePreset, validateCatalog, getPreset, listPresets, planTransition,
} from '../src/dungeon/zone_weather_ambient_v47.js';

let pass = 0; let fail = 0;
const ok = (cond, name) => { if (cond) pass += 1; else { fail += 1; console.log('FAIL', name); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const base = () => clone(ZONE_WEATHER_PRESETS[1]); // blood_wastes

ok(validateCatalog().ok, 'catalog valid');
ok(ZONE_WEATHER_PRESETS.length === 5, '5 presets');
for (const z of REQUIRED_ZONE_IDS) {
  ok(getPreset(z)?.zoneId === z, `getPreset ${z}`);
  ok(validatePreset(clone(getPreset(z))).ok, `preset valid ${z}`);
}
ok(listPresets().length === 5 && listPresets(1).length === 4 && listPresets(2).length === 1, 'listPresets act');
ok(listPresets(3) === null && listPresets('1') === null, 'listPresets invalid act');
ok(getPreset('constructor') === null && getPreset('nowhere') === null && getPreset(42) === null, 'getPreset unregistered');

// 스펙 구성 고정
ok(getPreset('arden_town').ambient.some((a) => a.soundId === 'campfire_crackle'), 'village campfire');
ok(getPreset('blood_wastes').weather.precipitation === 'rain'
  && getPreset('blood_wastes').effects.includes('rain_ripple_decals'), 'blood rain ripple');
ok(getPreset('cursed_forest').weather.kind === 'swamp_fog'
  && getPreset('cursed_forest').ambient.some((a) => a.soundId === 'wind_gusts'), 'forest swamp fog wind');
ok(getPreset('catacombs').ambient.some((a) => a.soundId === 'water_droplets'), 'catacomb droplets');
ok(getPreset('act2_harbor').ambient.some((a) => a.soundId === 'harbor_waves'), 'harbor waves');

// 반례: 구역/종류 교체
let p = base(); p.zoneId = 'constructor'; ok(!validatePreset(p).ok, 'prototype zoneId');
p = base(); p.weather.kind = 'clear'; ok(!validatePreset(p).ok, 'weather kind swap');
p = base(); p.weather.precipitation = 'none'; ok(!validatePreset(p).ok, 'precipitation swap');
p = base(); p.particles.kind = 'spores'; ok(!validatePreset(p).ok, 'particle kind swap');
p = base(); p.ambient[0].soundId = 'campfire_crackle'; ok(!validatePreset(p).ok, 'sound swap');
p = base(); p.ambient[0].soundId = 'thunder'; ok(!validatePreset(p).ok, 'unregistered sound');
p = base(); p.effects = ['ground_fog_layer']; ok(!validatePreset(p).ok, 'effect swap');
p = base(); p.act = 2; ok(!validatePreset(p).ok, 'act mismatch');
p = base(); p.id = 'wx_arden_town'; ok(!validatePreset(p).ok, 'id mismatch');
p = base(); p.nameKo = 42; ok(!validatePreset(p).ok, 'numeric name');
p = base(); delete p.weather; ok(!validatePreset(p).ok, 'missing weather');
p = base(); p.extra = 1; ok(!validatePreset(p).ok, 'extra key');
p = base(); p.weather.extra = 1; ok(!validatePreset(p).ok, 'weather extra key');

// 반례: 수치 범위
for (const [path, val] of [
  ['fogDensity', 0.86], ['fogDensity', -0.1], ['fogDensity', NaN], ['fogDensity', Infinity],
  ['windMps', 19], ['windMps', 1e250], ['windDirDeg', 360], ['windDirDeg', -1],
  ['visibilityM', 7], ['visibilityM', 401], ['transitionSec', 0], ['transitionSec', 13],
]) {
  p = base(); p.weather[path] = val; ok(!validatePreset(p).ok, `weather ${path}=${val}`);
}
p = base(); p.weather.fogColor = 'red'; ok(!validatePreset(p).ok, 'fogColor name');
p = base(); p.weather.fogDensity = 0.8; p.weather.visibilityM = 300;
ok(!validatePreset(p).ok, 'fog-visibility inconsistent');
p = base(); p.ambient[0].volume = 0; ok(!validatePreset(p).ok, 'volume 0');
p = base(); p.ambient[0].volume = 0.81; ok(!validatePreset(p).ok, 'volume over cap');
p = base(); p.ambient[0].volume = 0.8; p.ambient[1].volume = 0.8;
ok(!validatePreset(p).ok, 'volume sum over cap');
p = base(); p.ambient[0].loop = false; ok(!validatePreset(p).ok, 'loop false');
p = base(); p.ambient.push(clone(p.ambient[0])); ok(!validatePreset(p).ok, 'duplicate sound');
p = base(); p.ambient = []; ok(!validatePreset(p).ok, 'empty ambient');
p = base(); p.effects = []; ok(!validatePreset(p).ok, 'empty effects');

// 반례: 파티클 예산
p = base(); p.particles.mobile = 5000; ok(!validatePreset(p).ok, 'mobile over cap');
p = base(); p.particles.desktop = 4001; ok(!validatePreset(p).ok, 'desktop over cap');
p = base(); p.particles.mobile = p.particles.desktop + 1; ok(!validatePreset(p).ok, 'mobile over desktop');
p = base(); p.particles.desktop = 100.5; ok(!validatePreset(p).ok, 'non-integer particles');
for (const pr of ZONE_WEATHER_PRESETS) {
  ok(pr.particles.mobile <= pr.particles.desktop, `mobile<=desktop ${pr.zoneId}`);
  ok(pr.particles.mobile <= WEATHER_LIMITS.particlesMobileMax, `mobile cap ${pr.zoneId}`);
}

// 반례: 오염 입력 (던지는 getter 미실행, sparse)
let getterRan = false;
p = base();
Object.defineProperty(p.weather, 'fogDensity', { get() { getterRan = true; throw new Error('x'); } });
ok(!validatePreset(p).ok && !getterRan, 'throwing getter not run');
p = base(); p.ambient = [p.ambient[0], , p.ambient[1]];
ok(!validatePreset(p).ok, 'sparse ambient');
ok(!validatePreset(null).ok && !validatePreset('x').ok && !validatePreset([]).ok, 'non-object preset');
ok(!validateCatalog([]).ok, 'empty catalog');
ok(!validateCatalog(clone(ZONE_WEATHER_PRESETS).slice(1)).ok, 'missing required zone');
const dup = clone(ZONE_WEATHER_PRESETS); dup[4] = clone(dup[0]);
ok(!validateCatalog(dup).ok, 'duplicate zone catalog');
const sparseCat = clone(ZONE_WEATHER_PRESETS); delete sparseCat[2];
ok(!validateCatalog(sparseCat).ok, 'sparse catalog');

// 전환 계획
const t0 = planTransition('arden_town', 'blood_wastes', 0);
ok(t0.fogDensity === getPreset('arden_town').weather.fogDensity, 'transition t0 fog');
ok(t0.ambientGains.every((g) => EXPECTED_ZONE_WEATHER.arden_town.sounds.includes(g.soundId)), 'transition t0 sounds');
const t1 = planTransition('arden_town', 'blood_wastes', 1);
ok(t1.fogDensity === getPreset('blood_wastes').weather.fogDensity, 'transition t1 fog');
ok(t1.ambientGains.every((g) => EXPECTED_ZONE_WEATHER.blood_wastes.sounds.includes(g.soundId)), 'transition t1 sounds');
const tm = planTransition('cursed_forest', 'act2_harbor', 0.5);
ok(tm.particlesMobile <= tm.particlesDesktop, 'transition mobile<=desktop');
ok(tm.ambientGains.length === 5, 'transition crossfade layers');
for (const bad of [-0.1, 1.1, NaN, Infinity, '0.5', null]) {
  ok(planTransition('arden_town', 'blood_wastes', bad) === null, `transition bad t ${bad}`);
}
ok(planTransition('nowhere', 'blood_wastes', 0.5) === null, 'transition bad from');
ok(planTransition('arden_town', 'constructor', 0.5) === null, 'transition bad to');

console.log(`VV1 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
