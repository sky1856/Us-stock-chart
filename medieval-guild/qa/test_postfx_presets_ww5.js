import assert from 'node:assert/strict';
import {
  POSTFX_PRESETS, PRESET_IDS, REGION_IDS, VERIFICATION_LEVELS,
  validatePreset, validateCatalog, getPreset, listPresets, planPostFx, planTransition,
} from '../src/dungeon/postfx_presets_ww5.js';
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };
const clone = (o) => JSON.parse(JSON.stringify(o));

ok(validateCatalog().ok, 'catalog valid');
ok(POSTFX_PRESETS.length === 8, '8 presets');
for (const p of POSTFX_PRESETS) ok(validatePreset(p).ok, `valid ${p.id}`);
for (const r of REGION_IDS) ok(POSTFX_PRESETS.some(p => p.regionId === r && p.kind === 'region'), `region ${r}`);
ok(listPresets('boss').length === 1 && listPresets('crisis').length === 1, 'kind lists');
ok(listPresets('constructor') === null, 'proto kind rejected');
ok(getPreset('constructor') === null && getPreset(123) === null, 'bad id');
ok(VERIFICATION_LEVELS.render === 'unverified', 'levels');

// counterexamples
const bad = (mut, m) => { const p = clone(POSTFX_PRESETS[0]); mut(p); ok(!validatePreset(p).ok, m); };
bad(p => { p.id = 'constructor'; }, 'proto id');
bad(p => { p.regionId = 'nowhere'; }, 'unregistered region');
bad(p => { p.kind = 'boss'; }, 'identity mismatch kind');
bad(p => { p.labelKo = 'Town Day'; }, 'english label');
bad(p => { p.labelKo = 123; }, 'numeric label');
bad(p => { p.godRays.intensity = 1e250; }, 'huge intensity');
bad(p => { p.godRays.intensity = NaN; }, 'NaN (json null)');
bad(p => { p.godRays.samplesMobile = 500; }, 'mobile samples 500');
bad(p => { p.godRays.samplesMobile = p.godRays.samplesDesktop + 1; }, 'mobile>desktop');
bad(p => { p.godRays.enabled = false; }, 'disabled nonzero');
bad(p => { p.vignette.pulseHz = 1; }, 'region pulse');
bad(p => { p.vignette.strength = 0.99; }, 'vignette cap');
bad(p => { p.camera.fovDeg = 120; }, 'fov cap');
bad(p => { p.camera.zoomScale = 0; }, 'zoom floor');
bad(p => { p.camera.easing = 'bounce'; }, 'easing allowlist');
bad(p => { p.extra = 1; }, 'extra key');
bad(p => { delete p.bloom; }, 'missing key');
const boss = clone(getPreset('boss_arena_focus')); boss.camera.zoomScale = 0.9;
ok(!validatePreset(boss).ok, 'boss must zoom in');
const crisis = clone(getPreset('crisis_low_hp')); crisis.vignette.pulseHz = 0;
ok(!validatePreset(crisis).ok, 'crisis must pulse');
// throwing getter not executed
let ran = false; const evil = clone(POSTFX_PRESETS[0]);
Object.defineProperty(evil, 'bloom', { get() { ran = true; throw new Error('x'); } });
ok(!validatePreset(evil).ok && !ran, 'getter rejected unexecuted');
const sparse = clone(POSTFX_PRESETS); delete sparse[1];
ok(!validateCatalog(sparse).ok, 'sparse catalog');
ok(!validateCatalog([]).ok, 'empty catalog');
const dup = clone(POSTFX_PRESETS); dup[1] = clone(dup[0]);
ok(!validateCatalog(dup).ok, 'dup catalog');

// planPostFx priority
ok(planPostFx({ regionId: 'cursed_forest', hpRatio: 0.9, inBossFight: false, device: 'mobile' }).presetId === 'cursed_forest_canopy', 'region plan');
ok(planPostFx({ regionId: 'cursed_forest', hpRatio: 0.9, inBossFight: true, device: 'desktop' }).presetId === 'boss_arena_focus', 'boss plan');
ok(planPostFx({ regionId: 'cursed_forest', hpRatio: 0.1, inBossFight: true, device: 'desktop' }).presetId === 'crisis_low_hp', 'crisis overrides boss');
ok(planPostFx({ regionId: 'cursed_forest', hpRatio: 0.25, inBossFight: false, device: 'desktop' }).kind === 'region', 'hp boundary 0.25 not crisis');
const mob = planPostFx({ regionId: 'cursed_forest', hpRatio: 1, inBossFight: false, device: 'mobile' });
const desk = planPostFx({ regionId: 'cursed_forest', hpRatio: 1, inBossFight: false, device: 'desktop' });
ok(mob.godRaySamples <= desk.godRaySamples, 'mobile samples <= desktop');
ok(planPostFx({ regionId: 'constructor', hpRatio: 1, inBossFight: false, device: 'desktop' }) === null, 'proto region');
ok(planPostFx({ regionId: 'arden_town', hpRatio: 2, inBossFight: false, device: 'desktop' }) === null, 'hp range');
ok(planPostFx({ regionId: 'arden_town', hpRatio: 1, inBossFight: 'yes', device: 'desktop' }) === null, 'boss bool');
ok(planPostFx(null) === null, 'null plan');

// transition
const tr0 = planTransition('arden_town_day', 'boss_arena_focus', 0);
const tr1 = planTransition('arden_town_day', 'boss_arena_focus', 1);
const trM = planTransition('arden_town_day', 'boss_arena_focus', 0.5);
ok(tr0.vignetteStrength === getPreset('arden_town_day').vignette.strength, 't0');
ok(tr1.vignetteStrength === getPreset('boss_arena_focus').vignette.strength, 't1');
ok(trM.vignetteStrength > tr0.vignetteStrength && trM.vignetteStrength < tr1.vignetteStrength, 'mid');
ok(planTransition('arden_town_day', 'boss_arena_focus', 1.5) === null, 't range');
ok(planTransition('nope', 'boss_arena_focus', 0.5) === null, 'bad from');
console.log(`WW5 postfx: ${pass} pass, 0 fail`);
