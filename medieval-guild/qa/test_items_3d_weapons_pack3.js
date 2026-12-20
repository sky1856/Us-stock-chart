// MM1 QA — node medieval-guild/qa/test_items_3d_weapons_pack3.js
import {
  WEAPONS_PACK3, STD_CODES, SOCKETS, VERIFICATION_LEVELS,
  validateWeapon, validatePack, getWeapon, planEquip,
} from '../src/rpg/items_3d_weapons_pack3.js';

let pass = 0; let fail = 0;
const ok = (cond, name) => { if (cond) pass += 1; else { fail += 1; console.error('FAIL', name); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

// 기본 팩
ok(WEAPONS_PACK3.length === 8, 'pack has 8 weapons');
ok(validatePack(WEAPONS_PACK3).ok, 'pack validates');
const types = WEAPONS_PACK3.map((w) => w.type);
for (const t of ['greatsword', 'halberd', 'longbow', 'crossbow', 'staff', 'twin_daggers', 'warhammer', 'wand']) {
  ok(types.includes(t), `type ${t} present`);
}
ok(new Set(WEAPONS_PACK3.map((w) => w.id)).size === 8, 'ids unique');
for (const w of WEAPONS_PACK3) {
  ok(['rare', 'legendary'].includes(w.grade), `${w.id} grade`);
  ok(SOCKETS.includes(w.socket), `${w.id} socket known`);
  ok(w.lod.mobileTris <= w.lod.desktopTris, `${w.id} mobile<=desktop`);
  ok(w.parts.reduce((a, p) => a + p.tris, 0) === w.lod.desktopTris, `${w.id} tris sum`);
  ok(w.parts.every((p) => STD_CODES.includes(p.stdCode)), `${w.id} std codes`);
  ok(w.grip.originY === 0, `${w.id} originY 0`);
  const plan = planEquip(w.id);
  ok(plan && plan.weaponId === w.id, `${w.id} planEquip`);
  ok(plan.blocksShield === (w.hands === 2), `${w.id} blocksShield`);
}
ok(planEquip('twin_daggers_umbra').sockets.length === 2, 'twin daggers two sockets');
ok(VERIFICATION_LEVELS.render === 'unverified', 'render unverified labelled');

// 반례: null/비객체/sparse/비배열
ok(!validatePack(null).ok, 'pack null rejected');
ok(!validatePack('x').ok, 'pack non-array rejected');
ok(!validatePack([null]).ok, 'pack [null] rejected');
const sparse = []; sparse[2] = clone(WEAPONS_PACK3[0]);
ok(!validatePack(sparse).ok, 'pack sparse rejected');
ok(!validateWeapon(null).ok, 'weapon null rejected');
ok(!validateWeapon([]).ok, 'weapon array rejected');
const w1 = clone(WEAPONS_PACK3[0]); w1.parts = [null];
ok(!validateWeapon(w1).ok, 'parts [null] rejected no throw');
const w2 = clone(WEAPONS_PACK3[0]); const sp = []; sp[1] = w2.parts[0]; w2.parts = sp;
ok(!validateWeapon(w2).ok, 'parts sparse rejected');
const w3 = clone(WEAPONS_PACK3[0]); w3.parts = 'blade';
ok(!validateWeapon(w3).ok, 'parts non-array rejected');
const w4 = clone(WEAPONS_PACK3[0]); w4.parts[0].smoothTag = 1;
ok(!validateWeapon(w4).ok, 'smoothTag non-string rejected');

// 반례: 비유한/극단 수치
for (const bad of [NaN, Infinity, -Infinity, Number.MAX_VALUE, 0, -5, '100']) {
  const w = clone(WEAPONS_PACK3[0]); w.stats.dps = bad;
  ok(!validateWeapon(w).ok, `dps ${String(bad)} rejected`);
  const w5 = clone(WEAPONS_PACK3[0]); w5.lod.desktopTris = bad;
  ok(!validateWeapon(w5).ok, `desktopTris ${String(bad)} rejected`);
}

// 반례: 프로토타입 키
for (const key of ['__proto__', 'constructor', 'prototype']) {
  ok(getWeapon(key) === null, `getWeapon ${key} null`);
  ok(planEquip(key) === null, `planEquip ${key} null`);
  const w = clone(WEAPONS_PACK3[0]); w.id = key;
  ok(!validateWeapon(w).ok, `id ${key} rejected`);
}
ok(getWeapon(null) === null && getWeapon(42) === null && getWeapon('nope') === null, 'getWeapon bad ids null');
ok(planEquip(undefined) === null, 'planEquip undefined null');

// 반례: mobile>desktop, 중복, 미지 소켓/코드/등급
const w6 = clone(WEAPONS_PACK3[0]); w6.lod.mobileTris = w6.lod.desktopTris + 1;
ok(!validateWeapon(w6).ok, 'mobile>desktop rejected');
const dup = [clone(WEAPONS_PACK3[0]), clone(WEAPONS_PACK3[0])];
ok(!validatePack(dup).ok, 'duplicate id rejected');
const w7 = clone(WEAPONS_PACK3[0]); w7.socket = 'BackSocket';
ok(!validateWeapon(w7).ok, 'unknown socket rejected');
const w8 = clone(WEAPONS_PACK3[0]); w8.parts[0].stdCode = 'PLASTIC';
ok(!validateWeapon(w8).ok, 'unknown stdCode rejected');
const w9 = clone(WEAPONS_PACK3[0]); w9.grade = 'common';
ok(!validateWeapon(w9).ok, 'common grade rejected in pack3');
const w10 = clone(WEAPONS_PACK3[0]); w10.secondarySocket = w10.socket;
ok(!validateWeapon(w10).ok, 'duplicate secondary socket rejected');
const w11 = clone(WEAPONS_PACK3[0]); w11.parts[0].tris += 1;
ok(!validateWeapon(w11).ok, 'tris sum mismatch rejected');

console.log(`MM1 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
