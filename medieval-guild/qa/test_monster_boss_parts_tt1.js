// TT1 QA — node medieval-guild/qa/test_monster_boss_parts_tt1.js
import {
  MONSTER_BOSS_PARTS_TT1, CREATURE_IDS, PART_KINDS, PART_LIMITS,
  validatePart, validateCatalog, getPart, listParts, planAttach, VERIFICATION_LEVELS,
} from '../src/dungeon/monster_boss_parts_tt1.js';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.error('FAIL', label); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const base = () => clone(MONSTER_BOSS_PARTS_TT1[0]);

ok(validateCatalog().ok, 'catalog valid');
ok(MONSTER_BOSS_PARTS_TT1.length === 12, '12 parts');
for (const c of CREATURE_IDS) {
  ok(listParts({ creatureId: c }).length === 4, `${c} 4 parts`);
  for (const k of PART_KINDS) ok(listParts({ creatureId: c, kind: k }).length === 1, `${c}:${k} 1`);
  const ids = listParts({ creatureId: c }).map((p) => p.id);
  const plan = planAttach({ creatureId: c, partIds: ids });
  ok(plan.ok && plan.plan.attachments.length === 4, `${c} plan ok`);
  ok(plan.plan.budget.mobileTris <= PART_LIMITS.planMobileTris, `${c} mobile budget`);
  ok(plan.plan.budget.mobileMeshes <= PART_LIMITS.planMobileMeshes, `${c} mobile meshes`);
}
ok(getPart('horn_blood_lord_crown')?.kind === 'horn', 'getPart');
ok(getPart('constructor') === null && getPart(123) === null, 'getPart invalid');
ok(listParts({ creatureId: 'paladin' }) === null, 'listParts unregistered creature');
ok(listParts({ kind: 'cape' }) === null, 'listParts unregistered kind');
ok(VERIFICATION_LEVELS.render.includes('not-verified'), 'verification levels');

// 반례: 오염 입력 fail-closed
const cases = [
  ['null part', null], ['array part', []], ['empty part', {}],
];
for (const [label, v] of cases) ok(!validatePart(v).ok, label);
let p = base(); p.creatureId = 'constructor'; ok(!validatePart(p).ok, 'prototype creature');
p = base(); p.kind = 'cape'; ok(!validatePart(p).ok, 'unregistered kind');
p = base(); p.name = 123; ok(!validatePart(p).ok, 'numeric name');
p = base(); p.anchor.socket = 'BackSocket'; ok(!validatePart(p).ok, 'socket kind mismatch');
p = base(); p.anchor.bone = 'hand_r'; ok(!validatePart(p).ok, 'bone kind mismatch');
p = base(); p.anchor.scale = 1e250; ok(!validatePart(p).ok, 'huge scale');
p = base(); p.anchor.offset = [0, Number.NaN, 0]; ok(!validatePart(p).ok, 'NaN offset');
p = base(); p.anchor.offset = [0, , 0]; ok(!validatePart(p).ok, 'sparse offset');
p = base(); p.physics.massKg = Number.MAX_VALUE; ok(!validatePart(p).ok, 'huge mass');
p = base(); p.physics.colliderShape = 'mesh_exact'; ok(!validatePart(p).ok, 'unregistered collider');
p = base(); p.physics.breakable = false; ok(!validatePart(p).ok, 'unbreakable with impulse');
p = base(); p.physics.detachImpulseNs = null; ok(!validatePart(p).ok, 'breakable without impulse');
p = base(); p.vfx.anchorTag = 'vfx_mantle_smoke'; ok(!validatePart(p).ok, 'vfx kind mismatch');
p = base(); p.vfx.auraTag = 'aura_blood_lord_mantle'; ok(!validatePart(p).ok, 'aura on horn');
p = base(); p.lod.mobile.meshes = 500; ok(!validatePart(p).ok, 'mobile meshes 500');
p = base(); p.lod.mobile.tris = p.lod.near.tris + 1; ok(!validatePart(p).ok, 'mobile over desktop');
p = base(); p.lod.mid.tris = p.lod.near.tris + 1; ok(!validatePart(p).ok, 'lod not monotonic');
p = base(); p.smoothingTag = 'smooth_unknown'; ok(!validatePart(p).ok, 'unregistered smoothing');
p = base(); p.extra = 1; ok(!validatePart(p).ok, 'extra key');
p = base(); delete p.name; ok(!validatePart(p).ok, 'missing key');
let getterRan = false;
p = base(); Object.defineProperty(p, 'name', { get() { getterRan = true; return 'x'; } });
ok(!validatePart(p).ok && !getterRan, 'throwing/accessor getter not executed');

// 카탈로그 반례
ok(!validateCatalog([]).ok, 'empty catalog');
ok(!validateCatalog([MONSTER_BOSS_PARTS_TT1[0]]).ok, 'missing creature kinds');
const dup = clone(MONSTER_BOSS_PARTS_TT1); dup[1].id = dup[0].id;
ok(!validateCatalog(dup).ok, 'duplicate id');
const sparse = clone(MONSTER_BOSS_PARTS_TT1); delete sparse[3];
ok(!validateCatalog(sparse).ok, 'sparse catalog');

// 계획 반례
const bossIds = listParts({ creatureId: 'blood_lord' }).map((x) => x.id);
ok(!planAttach({ creatureId: 'blood_lord', partIds: bossIds.slice(0, 3) }).ok, 'plan missing kind');
ok(!planAttach({ creatureId: 'blood_lord', partIds: [...bossIds.slice(0, 3), bossIds[0]] }).ok, 'plan duplicate');
ok(!planAttach({ creatureId: 'gore_brute', partIds: bossIds }).ok, 'plan creature mismatch');
ok(!planAttach({ creatureId: 'constructor', partIds: bossIds }).ok, 'plan prototype creature');
ok(!planAttach(null).ok, 'plan null');

console.log(`TT1 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
