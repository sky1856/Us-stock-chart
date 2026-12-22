// QQ2 QA — node medieval-guild/qa/test_weapons_pack4_v44.js
import {
  WEAPONS_PACK4, JOB_IDS, WEAPON_TYPES, SOCKETS, VERIFICATION_LEVELS, LIMITS,
  validateWeapon, validatePack, getWeapon, listWeapons, planEquip,
} from '../src/rpg/weapons_pack4_v44.js';

let pass = 0; let fail = 0;
const ok = (c, n) => { if (c) pass += 1; else { fail += 1; console.error('FAIL', n); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const byType = (t) => clone(WEAPONS_PACK4.find((w) => w.type === t));

ok(WEAPONS_PACK4.length === 8, 'pack 8');
ok(validatePack(WEAPONS_PACK4).ok, 'pack validates');
for (const t of ['saber', 'trident', 'staff', 'wand', 'twin_daggers', 'dagger', 'longbow', 'crossbow']) {
  ok(WEAPONS_PACK4.some((w) => w.type === t), `type ${t}`);
}
for (const j of JOB_IDS) ok(listWeapons(j).length === 2, `job ${j} has 2`);
ok(WEAPONS_PACK4.filter((w) => w.grade === 'mythic').length === 4, 'mythic 4');
ok(WEAPONS_PACK4.filter((w) => w.grade === 'legendary').length === 4, 'legendary 4');
ok(getWeapon('pirate_captain_saber').nameKo === '해적선장 사브르', 'saber name');
ok(getWeapon('storm_trident') !== null, 'trident exists');
ok(getWeapon('abyss_staff') !== null, 'abyss staff exists');
ok(getWeapon('sea_hunting_longbow').socket === 'L_ShieldSocket', 'longbow left socket');
ok(VERIFICATION_LEVELS.render === 'unverified', 'render unverified');
for (const w of WEAPONS_PACK4) {
  ok(validateWeapon(w).ok, `${w.id} validates`);
  ok(SOCKETS.includes(w.socket), `${w.id} socket known`);
  ok(w.socketPreset.socket === w.socket, `${w.id} preset socket`);
  ok(w.lod.mobileTris <= w.lod.desktopTris && w.lod.mobileVerts <= w.lod.desktopVerts
    && w.lod.mobileMeshes <= w.lod.desktopMeshes, `${w.id} mobile<=desktop all axes`);
  ok(w.parts.reduce((a, p) => a + p.tris, 0) === w.lod.desktopTris, `${w.id} tris sum`);
  const plan = planEquip(w.id, w.jobs[0]);
  ok(plan && plan.weaponId === w.id && plan.blocksShield === (w.hands === 2), `${w.id} plan`);
}
ok(planEquip('coral_twin_daggers', 'rogue').sockets.length === 2, 'twin two sockets');

// 직업 매핑 반례: 별칭/타직업 거부
for (const alias of ['archer', 'assassin', 'paladin', 'constructor', 42, null]) {
  ok(listWeapons(alias).length === 0, `listWeapons alias ${String(alias)} empty`);
  ok(planEquip('sea_hunting_longbow', alias) === null, `planEquip alias ${String(alias)} null`);
}
ok(planEquip('storm_trident', 'mage') === null, 'wrong job null');
const j1 = byType('longbow'); j1.jobs = ['archer'];
ok(!validateWeapon(j1).ok, 'archer job rejected');
const j2 = byType('twin_daggers'); j2.jobs = ['assassin'];
ok(!validateWeapon(j2).ok, 'assassin job rejected');
const j3 = byType('saber'); j3.jobs = ['warrior', 'warrior'];
ok(!validateWeapon(j3).ok, 'duplicate job rejected');
const j4 = byType('saber'); j4.jobs = [];
ok(!validateWeapon(j4).ok, 'empty jobs rejected');

// 타입/손/소켓/프리셋 반례
const t1 = byType('wand'); t1.type = 'laser_gun';
ok(!validateWeapon(t1).ok, 'unregistered type rejected');
const t2 = byType('wand'); t2.secondarySocket = 'L_ShieldSocket';
ok(!validateWeapon(t2).ok, 'one-hand secondary rejected');
const t3 = byType('twin_daggers'); t3.secondarySocket = null; t3.secondarySocketPreset = null;
ok(!validateWeapon(t3).ok, 'twin missing secondary rejected');
const t4 = byType('longbow'); t4.socket = 'R_SwordSocket';
ok(!validateWeapon(t4).ok, 'longbow socket mismatch rejected');
const t5 = byType('saber'); t5.hands = 2;
ok(!validateWeapon(t5).ok, 'saber hands mismatch rejected');
const t6 = byType('saber'); t6.socketPreset.socket = 'HelmetSocket';
ok(!validateWeapon(t6).ok, 'preset socket mismatch rejected');
const t7 = byType('saber'); t7.secondarySocketPreset = clone(t7.socketPreset);
ok(!validateWeapon(t7).ok, 'one-hand secondary preset rejected');
for (const bad of [NaN, Infinity, 1e250, 0, -1, '1']) {
  const w = byType('saber'); w.socketPreset.scale = bad;
  ok(!validateWeapon(w).ok, `preset scale ${String(bad)} rejected`);
  const w2 = byType('saber'); w2.socketPreset.offset.x = (bad === 0 || bad === -1) ? 2 : bad;
  ok(!validateWeapon(w2).ok, `preset offset ${String(bad)} rejected`);
}

// 수치 상한/LOD 반례
for (const bad of [NaN, Infinity, -Infinity, Number.MAX_VALUE, 1e250, 0, -5, '100']) {
  const w = byType('trident'); w.stats.dps = bad;
  ok(!validateWeapon(w).ok, `dps ${String(bad)} rejected`);
}
const l1 = byType('saber'); l1.lod.mobileMeshes = 500;
ok(!validateWeapon(l1).ok, 'mobile meshes 500 rejected');
const l2 = byType('saber'); l2.lod.mobileVerts = l2.lod.desktopVerts + 1;
ok(!validateWeapon(l2).ok, 'mobile verts>desktop rejected');
const l3 = byType('saber'); l3.lod.mobileTris = LIMITS.mobileTris + 1;
ok(!validateWeapon(l3).ok, 'mobile tris over cap rejected');
const l4 = byType('saber'); l4.parts[0].tris += 1;
ok(!validateWeapon(l4).ok, 'tris sum mismatch rejected');
const l5 = byType('saber'); l5.stats.critPct = 99;
ok(!validateWeapon(l5).ok, 'crit over cap rejected');

// 오염 입력: null/sparse/접근자/프로토타입/숫자 이름/미등록 태그·코드
ok(!validatePack(null).ok && !validatePack([]).ok && !validatePack([null]).ok, 'pack null/empty/[null] rejected');
const sparsePack = []; sparsePack[2] = clone(WEAPONS_PACK4[0]);
ok(!validatePack(sparsePack).ok, 'sparse pack rejected');
ok(!validateWeapon(null).ok && !validateWeapon([]).ok && !validateWeapon('x').ok, 'weapon non-object rejected');
const c1 = byType('saber'); c1.parts = [null];
ok(!validateWeapon(c1).ok, 'parts [null] rejected');
const c2 = byType('saber'); const sp = []; sp[1] = c2.parts[0]; c2.parts = sp;
ok(!validateWeapon(c2).ok, 'parts sparse rejected');
const c3 = byType('saber'); c3.nameKo = 123;
ok(!validateWeapon(c3).ok, 'numeric name rejected');
const c4 = byType('saber'); c4.parts[0].smoothTag = 'unknownTag';
ok(!validateWeapon(c4).ok, 'unregistered smoothTag rejected');
const c5 = byType('saber'); c5.parts[0].stdCode = 'PLASTIC';
ok(!validateWeapon(c5).ok, 'unknown stdCode rejected');
const c6 = byType('saber'); c6.grade = 'rare';
ok(!validateWeapon(c6).ok, 'rare grade rejected in pack4');
const c7 = byType('saber'); c7.theme = 'desert';
ok(!validateWeapon(c7).ok, 'unregistered theme rejected');
const c8 = byType('saber'); c8.extra = 1;
ok(!validateWeapon(c8).ok, 'unknown top key rejected');
let getterRan = false;
const evil = byType('saber');
Object.defineProperty(evil, 'id', { get() { getterRan = true; throw new Error('boom'); } });
ok(!validateWeapon(evil).ok && !getterRan, 'throwing getter rejected without running');
const evil2 = byType('saber');
Object.defineProperty(evil2.stats, 'dps', { get() { getterRan = true; return 1; } });
ok(!validateWeapon(evil2).ok && !getterRan, 'nested getter rejected without running');
for (const key of ['__proto__', 'constructor', 'prototype']) {
  ok(getWeapon(key) === null && planEquip(key) === null, `proto key ${key} null`);
  const w = byType('saber'); w.id = key;
  ok(!validateWeapon(w).ok, `id ${key} rejected`);
}
const dup = clone(WEAPONS_PACK4); dup[1] = clone(dup[0]);
ok(!validatePack(dup).ok, 'duplicate pack rejected');
const missing = clone(WEAPONS_PACK4).slice(0, 7);
ok(!validatePack(missing).ok, 'missing required rejected');
ok(WEAPON_TYPES.length === 8, 'types 8');

console.log(`QQ2 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
