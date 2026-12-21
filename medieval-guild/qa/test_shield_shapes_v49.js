import assert from 'node:assert/strict';
import {
  VERIFICATION_LEVELS, SHIELD_SOCKET, SHIELD_SHAPES, SHIELD_MATERIALS, SHIELD_EMBLEMS,
  validateShieldCatalog, getShieldShape, listShieldShapes, planShieldShape,
} from '../src/rpg/shield_shapes_v49.js';
let n = 0; const t = (name, f) => { f(); n++; };
const clone = () => JSON.parse(JSON.stringify(SHIELD_SHAPES));
const EXPECTED = [
  ['round_wooden', '원형 나무방패'], ['iron_rim_buckler', '철테 버클러'],
  ['infantry_tower', '보병 타워실드'], ['sanctuary_kite', '성소 카이트 실드'],
  ['spiked_rune', '가시 룬 방패'], ['immortal_aegis', '불멸의 아이기스'],
];

t('verification levels + socket', () => {
  assert.deepEqual([...VERIFICATION_LEVELS], ['module-qa', 'main-integration', 'real-device']);
  assert.equal(SHIELD_SOCKET, 'offhand');
});
t('catalog: 6 shields, Korean labels, order, offhand', () => {
  assert.equal(SHIELD_SHAPES.length, 6);
  assert.deepEqual(SHIELD_SHAPES.map(s => [s.id, s.labelKo]), EXPECTED);
  assert.deepEqual(SHIELD_SHAPES.map(s => s.order), [1, 2, 3, 4, 5, 6]);
  assert.ok(SHIELD_SHAPES.every(s => s.socket === 'offhand'));
  assert.equal(new Set(SHIELD_SHAPES.map(s => s.id)).size, 6);
  assert.equal(new Set(SHIELD_SHAPES.map(s => s.labelKo)).size, 6);
});
t('catalog validates; frozen deep', () => {
  assert.deepEqual(validateShieldCatalog(), { ok: true, count: 6, socket: 'offhand' });
  assert.ok(Object.isFrozen(SHIELD_SHAPES) && SHIELD_SHAPES.every(s => Object.isFrozen(s) && Object.isFrozen(s.attachOffsetM)));
});
t('mobile <= desktop verts for all', () => {
  for (const s of SHIELD_SHAPES) assert.ok(s.mobileVerts <= s.desktopVerts, s.id);
});
t('dimensions/thickness/material/emblem sanity', () => {
  for (const s of SHIELD_SHAPES) {
    assert.ok(s.widthM >= 0.25 && s.widthM <= 0.9 && s.heightM >= 0.25 && s.heightM <= 1.4, s.id);
    assert.ok(s.thicknessM >= 0.01 && s.thicknessM <= 0.08, s.id);
    assert.ok(SHIELD_MATERIALS[s.primaryMaterial] && SHIELD_MATERIALS[s.rimMaterial], s.id);
    assert.ok(SHIELD_EMBLEMS[s.emblem], s.id);
  }
  assert.equal(getShieldShape('round_wooden').primaryMaterial, 'oak_wood');
  assert.equal(getShieldShape('iron_rim_buckler').rimMaterial, 'iron');
  assert.equal(getShieldShape('immortal_aegis').primaryMaterial, 'mythril');
  assert.equal(getShieldShape('spiked_rune').spikeCount, 8);
  assert.ok(SHIELD_SHAPES.filter(s => s.id !== 'spiked_rune').every(s => s.spikeCount === 0));
});
t('silhouette: buckler smallest, tower tallest, round is round', () => {
  const area = s => s.widthM * s.heightM;
  assert.equal(Math.min(...SHIELD_SHAPES.map(area)), area(getShieldShape('iron_rim_buckler')));
  assert.equal(Math.max(...SHIELD_SHAPES.map(s => s.heightM)), getShieldShape('infantry_tower').heightM);
  const r = getShieldShape('round_wooden'); assert.equal(r.widthM, r.heightM);
});
t('get/list', () => {
  assert.equal(getShieldShape('sanctuary_kite').labelKo, '성소 카이트 실드');
  assert.equal(getShieldShape('nope'), null);
  assert.equal(getShieldShape('__proto__'), null);
  assert.equal(getShieldShape('constructor'), null);
  assert.equal(getShieldShape(42), null);
  const list = listShieldShapes();
  assert.equal(list.length, 6);
  assert.deepEqual(list.map(x => x.id), EXPECTED.map(e => e[0]));
  assert.equal(list[5].gradeLabelKo, '전설');
});
t('plan desktop/mobile verts + descriptor fields', () => {
  const d = planShieldShape({ shieldId: 'immortal_aegis' });
  assert.equal(d.ok, true); assert.equal(d.quality, 'desktop'); assert.equal(d.socket, 'offhand');
  assert.equal(d.verts, 8400); assert.equal(d.emblemLabelKo, '아이기스 태양');
  assert.equal(d.materials.primaryLabelKo, '미스릴'); assert.equal(d.verification, 'module-qa');
  const m = planShieldShape({ shieldId: 'immortal_aegis', quality: 'mobile', socket: 'offhand' });
  assert.equal(m.verts, 4200); assert.ok(m.verts <= d.verts);
  for (const [id] of EXPECTED) {
    const a = planShieldShape({ shieldId: id }), b = planShieldShape({ shieldId: id, quality: 'mobile' });
    assert.ok(a.ok && b.ok && b.verts <= a.verts, id);
  }
});
t('plan scale bounded, dims scale uniformly, verts unchanged', () => {
  const p = planShieldShape({ shieldId: 'infantry_tower', scale: 1.25 });
  assert.equal(p.ok, true);
  assert.equal(p.dimensionsM.width, 0.725); assert.equal(p.dimensionsM.height, 1.475);
  assert.equal(p.verts, 3600);
  assert.equal(planShieldShape({ shieldId: 'infantry_tower', scale: 0.8 }).ok, true);
  for (const bad of [0.79, 1.26, 0, -1, 1e9, NaN, Infinity, '1.1']) {
    assert.equal(planShieldShape({ shieldId: 'infantry_tower', scale: bad }).ok, false, String(bad));
  }
});
t('plan rejects unknown/socket/quality/extra keys', () => {
  assert.equal(planShieldShape({ shieldId: 'dragon_shield' }).reason, 'unknown-shield');
  assert.equal(planShieldShape({ shieldId: 'round_wooden', socket: 'mainhand' }).reason, 'invalid-socket');
  assert.equal(planShieldShape({ shieldId: 'round_wooden', quality: 'ultra' }).reason, 'invalid-quality');
  assert.equal(planShieldShape({ shieldId: 'round_wooden', hack: 1 }).ok, false);
  assert.equal(planShieldShape({}).ok, false);
  assert.equal(planShieldShape(null).ok, false);
  assert.equal(planShieldShape([]).ok, false);
  assert.equal(planShieldShape('round_wooden').ok, false);
});
t('catalog tamper: identity fields', () => {
  for (const [i, k, v] of [
    [0, 'labelKo', '가짜 방패'], [1, 'shape', 'tower'], [2, 'socket', 'mainhand'],
    [3, 'emblem', 'rune_circle'], [4, 'primaryMaterial', 'gold'], [5, 'grade', 'common'],
    [0, 'grip', 'forearm_strap'], [4, 'spikeCount', 0], [0, 'order', 2], [1, 'id', 'round_wooden'],
  ]) {
    const c = clone(); c[i][k] = v;
    assert.equal(validateShieldCatalog(c).ok, false, `${i}.${k}`);
  }
});
t('catalog tamper: dimensions/verts/aspect huge numbers', () => {
  const cases = [
    c => { c[0].widthM = 1e9; }, c => { c[0].heightM = -1; }, c => { c[0].thicknessM = 5; },
    c => { c[0].thicknessM = 0; }, c => { c[2].heightM = 0.6; }, // 타워 종횡비 파괴
    c => { c[0].heightM = 0.9; }, // 원형 종횡비 파괴(범위 안이어도)
    c => { c[0].curvature = 99; }, c => { c[0].emblemScale = 2; },
    c => { c[0].desktopVerts = 1e12; }, c => { c[0].mobileVerts = c[0].desktopVerts + 1; },
    c => { c[0].desktopVerts = 2400.5; }, c => { c[0].attachOffsetM.x = 100; },
    c => { c[0].attachRotationDeg.y = 9999; }, c => { c[0].widthM = NaN; },
    c => { c[0].widthM = Infinity; },
  ];
  for (const mutate of cases) { const c = clone(); mutate(c); assert.equal(validateShieldCatalog(c).ok, false); }
  assert.equal(validateShieldCatalog(clone()).ok, true); // 무변조 복제는 통과
});
t('catalog shape: count/duplicate/extra/missing keys', () => {
  assert.equal(validateShieldCatalog(clone().slice(0, 5)).ok, false);
  const dup = clone(); dup[1] = { ...dup[0], order: 2 };
  assert.equal(validateShieldCatalog(dup).ok, false);
  const extra = clone(); extra[0].bonus = 1;
  assert.equal(validateShieldCatalog(extra).ok, false);
  const missing = clone(); delete missing[0].emblem;
  assert.equal(validateShieldCatalog(missing).ok, false);
  assert.equal(validateShieldCatalog('nope').ok, false);
  assert.equal(validateShieldCatalog(null).ok, false);
});
t('getter not executed / sparse / proto keys / class / cycle', () => {
  let calls = 0;
  const evil = { shieldId: 'round_wooden' };
  Object.defineProperty(evil, 'quality', { enumerable: true, get() { calls++; throw 0; } });
  assert.equal(planShieldShape(evil).ok, false); assert.equal(calls, 0);
  const sparse = clone(); delete sparse[2];
  assert.equal(validateShieldCatalog(sparse).ok, false);
  const protoKey = JSON.parse('{"shieldId":"round_wooden","__proto__":{"polluted":true}}');
  assert.equal(planShieldShape(protoKey).ok, false);
  assert.equal({}.polluted, undefined);
  const ctorKey = clone(); ctorKey[0] = { ...ctorKey[0], constructor: 1 };
  assert.equal(validateShieldCatalog(ctorKey).ok, false);
  class Evil {} assert.equal(planShieldShape(new Evil()).ok, false);
  const cyc = { shieldId: 'round_wooden' }; cyc.self = cyc;
  assert.equal(planShieldShape(cyc).ok, false);
  const sym = { shieldId: 'round_wooden', [Symbol('x')]: 1 };
  assert.equal(planShieldShape(sym).ok, false);
});
t('plan does not mutate input; output frozen', () => {
  const inputObj = { shieldId: 'spiked_rune', quality: 'mobile', scale: 1.1 };
  const before = JSON.stringify(inputObj);
  const p = planShieldShape(inputObj);
  assert.equal(JSON.stringify(inputObj), before);
  assert.ok(Object.isFrozen(p) && Object.isFrozen(p.dimensionsM) && Object.isFrozen(p.materials));
  assert.equal(p.spikeCount, 8); assert.equal(p.emblemLabelKo, '룬 원진');
});
console.log(`QQQ3 QA ${n} pass, 0 fail`);
