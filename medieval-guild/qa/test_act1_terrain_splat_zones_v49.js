import assert from 'node:assert/strict';
import { SPLAT_CHANNELS, TERRAIN_SPLAT_ZONES, validateWeights, validateZone, validateCatalog, getZone, listZones, sampleSplat, dominantChannel, planSplatGrid } from '../src/rpg/act1_terrain_splat_zones_v49.js';
let pass = 0;
const check = (name, fn) => { fn(); pass++; console.log('ok -', name); };
const clone = (v) => JSON.parse(JSON.stringify(v));
const sum = (w) => SPLAT_CHANNELS.reduce((a, c) => a + w[c], 0);
check('카탈로그 8구역 유효', () => {
  assert.equal(validateCatalog().ok, true);
  assert.equal(TERRAIN_SPLAT_ZONES.length, 8);
  assert.equal(listZones('castle').length, 2);
  assert.equal(listZones('field').length, 4);
  assert.equal(listZones('catacombs').length, 2);
  assert.deepEqual(listZones('constructor'), []);
  assert.equal(getZone('riverbank').nameKo, '강가 물가');
  assert.equal(getZone('__proto__'), null);
  assert.equal(getZone(42), null);
});
check('전 구역 가중치 합 1·채널 4종', () => {
  for (const z of TERRAIN_SPLAT_ZONES) {
    assert.equal(validateWeights(z.weights).ok, true, z.id);
    assert.ok(Math.abs(sum(z.weights) - 1) < 1e-9, z.id);
  }
});
check('구역 중심 샘플 우세 채널', () => {
  assert.equal(sampleSplat({ x: 0, z: 0 }).dominant, 'stone');
  assert.equal(sampleSplat({ x: 0, z: 126 }).dominant, 'shore');
  assert.equal(sampleSplat({ x: -28, z: 88 }).dominant, 'grass');
  assert.equal(sampleSplat({ x: 28, z: 106 }).dominant, 'mud');
  for (const p of [{ x: 0, z: 0 }, { x: 0, z: 126 }]) assert.ok(Math.abs(sum(sampleSplat(p).weights) - 1) < 1e-9);
});
check('경계 블렌딩 정규화·결정론', () => {
  const a = sampleSplat({ x: 0, z: 17 }); const b = sampleSplat({ x: 0, z: 17 });
  assert.deepEqual(a.weights, b.weights);
  assert.ok(Math.abs(sum(a.weights) - 1) < 1e-9);
  for (const c of SPLAT_CHANNELS) assert.ok(a.weights[c] >= 0 && a.weights[c] <= 1);
});
check('커버리지 밖 잔디 폴백', () => {
  const s = sampleSplat({ x: 500, z: 500 });
  assert.equal(s.covered, false);
  assert.deepEqual(s.weights, { stone: 0, grass: 1, mud: 0, shore: 0 });
});
check('가중치 변조 거부', () => {
  assert.equal(validateWeights({ stone: 0.5, grass: 0.5, mud: 0 }).ok, false);
  assert.equal(validateWeights({ stone: 0.5, grass: 0.5, mud: 0, shore: 0.5 }).ok, false);
  assert.equal(validateWeights({ stone: -0.1, grass: 1.1, mud: 0, shore: 0 }).ok, false);
  assert.equal(validateWeights({ stone: NaN, grass: 1, mud: 0, shore: 0 }).ok, false);
  assert.equal(validateWeights({ stone: 1e250, grass: 0, mud: 0, shore: 0 }).ok, false);
  assert.equal(dominantChannel({ stone: 2, grass: 0, mud: 0, shore: 0 }), null);
});
check('구역 변조 거부', () => {
  const base = clone(getZone('arden_castle_court'));
  assert.equal(validateZone({ ...base, id: 'unknown' }).ok, false);
  assert.equal(validateZone({ ...base, nameKo: 'Castle' }).ok, false);
  assert.equal(validateZone({ ...base, nameKo: 123 }).ok, false);
  assert.equal(validateZone({ ...base, radius: Number.MAX_VALUE }).ok, false);
  assert.equal(validateZone({ ...base, center: { x: 1e250, z: 0 } }).ok, false);
  assert.equal(validateZone({ ...base, weights: { stone: 0.2, grass: 0.8, mud: 0, shore: 0 } }).ok, false);
  const meadow = clone(getZone('blood_meadow'));
  assert.equal(validateZone({ ...meadow, weights: { stone: 0, grass: 0.5, mud: 0, shore: 0.5 } }).ok, false);
});
check('카탈로그 중복/누락/sparse 거부', () => {
  const dup = clone(TERRAIN_SPLAT_ZONES); dup[1] = clone(dup[0]);
  assert.equal(validateCatalog(dup).ok, false);
  assert.equal(validateCatalog(clone(TERRAIN_SPLAT_ZONES).slice(0, 7)).ok, false);
  const sparse = clone(TERRAIN_SPLAT_ZONES); delete sparse[3];
  assert.equal(validateCatalog(sparse).ok, false);
});
check('던지는 getter 미실행', () => {
  let calls = 0; const evil = {};
  Object.defineProperty(evil, 'x', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  evil.z = 0;
  assert.equal(sampleSplat(evil).ok, false);
  const evilZone = clone(getZone('riverbank'));
  Object.defineProperty(evilZone, 'radius', { enumerable: false, get() { calls++; throw new Error('boom'); } });
  assert.equal(validateZone(evilZone).ok, false);
  assert.equal(calls, 0);
});
check('좌표 반례 거부', () => {
  assert.equal(sampleSplat({ x: NaN, z: 0 }).ok, false);
  assert.equal(sampleSplat({ x: 0 }).ok, false);
  assert.equal(sampleSplat({ x: 1e250, z: 0 }).ok, false);
  assert.equal(sampleSplat(null).ok, false);
  assert.equal(sampleSplat([0, 0]).ok, false);
});
check('격자 계획·용량 상한', () => {
  const g = planSplatGrid({ minX: -40, maxX: 40, minZ: -10, maxZ: 190, cols: 9, rows: 21 });
  assert.equal(g.ok, true); assert.equal(g.cells.length, 189);
  for (const cell of g.cells) assert.ok(Math.abs(sum(cell.weights) - 1) < 1e-9);
  assert.equal(planSplatGrid({ minX: 0, maxX: 10, minZ: 0, maxZ: 10, cols: 512, rows: 512 }).ok, false);
  assert.equal(planSplatGrid({ minX: 10, maxX: 0, minZ: 0, maxZ: 10, cols: 2, rows: 2 }).ok, false);
  assert.equal(planSplatGrid({ minX: 0, maxX: 10, minZ: 0, maxZ: 10, cols: 2.5, rows: 2 }).ok, false);
});
console.log(`\n${pass} pass, 0 fail`);
