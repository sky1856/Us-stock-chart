import assert from 'node:assert/strict';
import {
  HERO_MOTION_CLIPS, CLASS_IDS, REQUIRED_KINDS_BY_CLASS, VERIFICATION_LEVELS,
  validateClip, validateCatalog, getClip, listClips, planClip, sampleClip,
} from '../src/rpg/hero_motion_clips_ww1.js';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const clone = (c) => JSON.parse(JSON.stringify(c));

// Catalog coverage: 4 classes, required kinds, no extras.
const cat = validateCatalog();
ok(cat.ok, `catalog valid: ${cat.errors.join(',')}`);
ok(cat.count === 27, '27 clips total');
for (const classId of CLASS_IDS) {
  ok(listClips(classId).length === REQUIRED_KINDS_BY_CLASS[classId].length, `${classId} count`);
  for (const kind of REQUIRED_KINDS_BY_CLASS[classId]) ok(getClip(classId, kind), `${classId}_${kind} exists`);
}
ok(getClip('warrior', 'shield_block').nameKo === '방패 막기', 'shield block');
ok(getClip('ranger', 'bow_draw').loop === true, 'bow draw loops/holds');
ok(getClip('mage', 'spell_cast'), 'spell cast');
for (const c of CLASS_IDS) ok(getClip(c, 'dodge_roll').iFrameWindowSec, `${c} dodge iframes`);
ok(VERIFICATION_LEVELS.render === 'not-verified', 'render unverified labelled');

// Aliases / prototype keys rejected.
for (const bad of ['archer', 'assassin', 'paladin', 'constructor', '__proto__', 42, null]) {
  ok(getClip(bad, 'combo_1') === null, `bad class ${String(bad)}`);
  ok(listClips(bad) === null, `bad list ${String(bad)}`);
}
ok(getClip('rogue', 'shield_block') === null, 'rogue has no shield block');
ok(getClip('warrior', 'fly') === null, 'unregistered kind');

// Timing plan: scaled once, judgement authority noted.
const plan = planClip('warrior', 'combo_3', 2);
ok(plan.durationSec === 0.46 && plan.hitWindowSec[0] === 0.24, 'speed scaling');
ok(plan.timingScaledOnce === true && plan.judgementAuthority === 'existing-combat-clock', 'single scale');
ok(planClip('warrior', 'combo_1', 0) === null, 'speed 0 rejected');
ok(planClip('warrior', 'combo_1', 1e250) === null, 'huge speed rejected');
ok(planClip('warrior', 'combo_1', NaN) === null, 'NaN speed rejected');

// Sampling: half-open hit window.
const clip = getClip('warrior', 'combo_1');
ok(sampleClip('warrior', 'combo_1', clip.hitWindowSec[0]).inHitWindow === true, 'hit start inclusive');
ok(sampleClip('warrior', 'combo_1', clip.hitWindowSec[1]).inHitWindow === false, 'hit end exclusive');
ok(sampleClip('warrior', 'combo_1', -0.1) === null, 'negative t rejected');
ok(sampleClip('warrior', 'combo_1', 99) === null, 'overflow t rejected');
ok(sampleClip('rogue', 'dodge_roll', 0.2).inIFrames === true, 'dodge iframes sampled');

// Counterexamples fail closed.
const base = getClip('warrior', 'combo_1');
const mutations = [
  (c) => { c.classId = 'constructor'; c.id = 'constructor_combo_1'; },
  (c) => { c.kind = 'fly'; c.id = 'warrior_fly'; },
  (c) => { c.id = 'warrior_combo_2'; },
  (c) => { c.nameKo = 'Warrior Strike'; },
  (c) => { c.nameKo = 42; },
  (c) => { c.durationSec = 1e250; },
  (c) => { c.durationSec = Infinity; },
  (c) => { c.loop = true; },
  (c) => { c.blendInSec = 0.5; },
  (c) => { c.hitWindowSec = [0.4, 0.28]; },
  (c) => { c.hitWindowSec = null; },
  (c) => { c.iFrameWindowSec = [0.1, 0.2]; },
  (c) => { c.keyframes[1].tSec = 0; },
  (c) => { c.keyframes[1].phase = 'constructor'; },
  (c) => { c.keyframes.pop(); },
  (c) => { c.events.push({ tSec: 0.5, type: 'hit' }); },
  (c) => { c.events[0].type = 'explode'; },
  (c) => { c.rootMotionM.forward = 99; },
  (c) => { c.extra = 1; },
  (c) => { delete c.nameKo; },
];
for (const [i, mutate] of mutations.entries()) {
  const c = clone(base); mutate(c);
  ok(!validateClip(c).ok, `mutation ${i} rejected`);
}
// Sparse array, throwing getter (must not execute), null parts.
const sparse = clone(base); sparse.keyframes = new Array(3);
ok(!validateClip(sparse).ok, 'sparse keyframes rejected');
let getterRan = false;
const evil = clone(base);
Object.defineProperty(evil, 'durationSec', { get() { getterRan = true; throw new Error('boom'); } });
ok(!validateClip(evil).ok && getterRan === false, 'throwing getter not executed');
ok(!validateClip(null).ok && !validateClip([null]).ok && !validateCatalog([]).ok, 'null/empty rejected');
ok(!validateCatalog([null]).ok, 'null catalog entry rejected');
const dup = [...HERO_MOTION_CLIPS, HERO_MOTION_CLIPS[0]];
ok(!validateCatalog(dup).ok, 'duplicate rejected');
const missing = HERO_MOTION_CLIPS.filter((c) => c.id !== 'mage_spell_cast');
ok(!validateCatalog(missing).ok, 'missing required rejected');

console.log(`hero_motion_clips_ww1 QA: ${pass} pass, 0 fail`);
