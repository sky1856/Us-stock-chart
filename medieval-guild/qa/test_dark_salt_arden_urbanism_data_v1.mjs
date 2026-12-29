import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MODULE_ID,
  MODULE_VERSION,
  BLOCK_META,
  ARDEN_URBANISM_DATA,
  KEY_LANDMARKS,
  findPath,
  getLotCorners,
  createSeededRng,
} from '../src/shared/dark_salt_arden_urbanism_data_v1.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODULE_PATH = path.resolve(__dirname, '../src/shared/dark_salt_arden_urbanism_data_v1.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

function radiusOf(pos) {
  return Math.hypot(pos[0], pos[1]);
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1];
}

/** Separating Axis Theorem (SAT) for two rotated 2D rectangles (OBB). */
function obbOverlap(cornersA, cornersB, margin = 0) {
  const axes = [];
  for (const corners of [cornersA, cornersB]) {
    for (let i = 0; i < 2; i++) {
      const p1 = corners[i];
      const p2 = corners[i + 1];
      const ex = p2[0] - p1[0];
      const ey = p2[1] - p1[1];
      const len = Math.hypot(ex, ey);
      if (len > 0) axes.push([-ey / len, ex / len]);
    }
  }
  for (const axis of axes) {
    let minA = Infinity;
    let maxA = -Infinity;
    for (const p of cornersA) {
      const proj = dot(p, axis);
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }
    let minB = Infinity;
    let maxB = -Infinity;
    for (const p of cornersB) {
      const proj = dot(p, axis);
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }
    if (maxA + margin <= minB || maxB + margin <= minA) {
      return false;
    }
  }
  return true;
}

// 1. 격리 및 순수성 검증
test('module has 0 imports, 0 require, 0 Math.random and is deeply frozen', () => {
  const raw = fs.readFileSync(MODULE_PATH, 'utf8');
  const codeOnly = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  assert.equal(/\bimport\s+/.test(codeOnly), false);
  assert.equal(/\brequire\s*\(/.test(codeOnly), false);
  assert.equal(/\bMath\.random\b/.test(codeOnly), false);
  assert.equal(MODULE_ID, 'dark_salt_arden_urbanism_data_v1');
  assert.equal(MODULE_VERSION, '1.0.0');
  assert.equal(BLOCK_META.applied, false);
  assert.equal(BLOCK_META.verified, false);
  assert.equal(Object.isFrozen(ARDEN_URBANISM_DATA), true);
  assert.equal(Object.isFrozen(ARDEN_URBANISM_DATA.burgageLots), true);
  assert.equal(Object.isFrozen(ARDEN_URBANISM_DATA.burgageLots[0].pos), true);
  assert.throws(() => { ARDEN_URBANISM_DATA.burgageLots[0].pos.push(1); }, TypeError);
});

// 2. 이중 성벽·츠빙거·해자 반경 및 탑 밀도 검증
test('double wall radii, heights, tower spacing density, and zwinger width are consistent', () => {
  const { outerWall, innerWall, zwinger, moat } = ARDEN_URBANISM_DATA;
  assert.equal(outerWall.radiusM, 68.0);
  assert.ok(innerWall.radiusM < outerWall.radiusM);
  assert.ok(innerWall.heightM > outerWall.heightM);
  assert.ok(innerWall.towerSpacingArcM < outerWall.towerSpacingArcM);
  assert.ok(zwinger.widthM > 10);
  assert.ok(moat.innerRadiusM > outerWall.radiusM);
  assert.ok(moat.outerRadiusM > moat.innerRadiusM);
  assert.equal(moat.drawbridges.length, 2);
  assert.equal(moat.barbican.twinTowers.length, 2);
  assert.ok(radiusOf(moat.barbican.pos) > moat.outerRadiusM);
});

// 3. 부르가주 필지 개수 및 상호 OBB 중첩 0 검증
test('burgageLots count is 24..36 and pairwise rotated OBB overlap is 0', () => {
  const lots = ARDEN_URBANISM_DATA.burgageLots;
  assert.ok(lots.length >= 24 && lots.length <= 36, `count=${lots.length}`);
  const courtyardIds = new Set(ARDEN_URBANISM_DATA.innerCourtyards.map((c) => c.id));
  const seenIds = new Set();

  for (const lot of lots) {
    assert.equal(seenIds.has(lot.id), false);
    seenIds.add(lot.id);
    assert.equal(courtyardIds.has(lot.innerCourtyardId), true);
    assert.equal(lot.zone, 'inner_city');
  }

  for (let i = 0; i < lots.length; i++) {
    const ci = getLotCorners(lots[i]);
    for (let j = i + 1; j < lots.length; j++) {
      const cj = getLotCorners(lots[j]);
      assert.equal(
        obbOverlap(ci, cj, 0),
        false,
        `OBB overlap between ${lots[i].id} and ${lots[j].id}`
      );
    }
  }
});

// 4. 해자 수면 비침범 및 outerWall 내/외부 소속 일관성
test('no lot or building overlaps moat water and inner/outer zone membership is strict', () => {
  const { outerWall, innerWall, moat, citadel, marketSquare, burgageLots, faubourg } = ARDEN_URBANISM_DATA;
  const moatIn = moat.innerRadiusM;
  const moatOut = moat.outerRadiusM;

  function assertNotInMoat(label, pos) {
    const r = radiusOf(pos);
    assert.equal(r >= moatIn && r <= moatOut, false, `${label} r=${r.toFixed(2)} falls in moat [${moatIn}, ${moatOut}]`);
  }

  // 내부 도시
  for (const lot of burgageLots) {
    const r = radiusOf(lot.pos);
    assert.ok(r < innerWall.radiusM, `${lot.id} must be inside innerWall`);
    assertNotInMoat(lot.id, lot.pos);
    // citadel 벽체(중심 0,-34, r=15)와 겹치지 않음
    const distCit = Math.hypot(lot.pos[0] - citadel.center[0], lot.pos[1] - citadel.center[1]);
    assert.ok(distCit > citadel.wallRadiusM + 2.0, `${lot.id} too close to citadel: ${distCit.toFixed(2)}`);
  }

  assert.ok(radiusOf(marketSquare.center) < innerWall.radiusM);
  assert.ok(radiusOf(marketSquare.cathedral.pos) < innerWall.radiusM);
  assert.ok(radiusOf(marketSquare.guildhall.pos) < innerWall.radiusM);
  for (const s of marketSquare.stallSlots) assertNotInMoat(s.id, s.pos);
  assertNotInMoat('citadel_center', citadel.center);

  // 외부 포부르
  const outerEntities = [
    faubourg.dock,
    faubourg.jettyCrane,
    faubourg.warehouse,
    faubourg.stable,
    ...faubourg.windmills,
    ...faubourg.wheatFields,
    ...faubourg.cottages,
  ];
  assert.equal(faubourg.windmills.length, 2);
  assert.equal(faubourg.wheatFields.length, 3);
  for (const ent of outerEntities) {
    const r = radiusOf(ent.pos);
    assert.ok(r > moatOut, `${ent.id} must be outside moat outerRadius (${r.toFixed(2)} <= ${moatOut})`);
    assert.ok(r > outerWall.radiusM, `${ent.id} must be outside outerWall`);
    assertNotInMoat(ent.id, ent.pos);
  }
});

// 5. 주요 랜드마크 경로 탐색 100% 도달 & 전체 그래프 단절 0 검증
test('findPath reaches all key landmarks and full street graph has 0 disconnects', () => {
  const expectedSequence = [
    'barbicanMain',
    'marketSquare',
    'citadelGate',
    'faubourgDock',
    'faubourgWindmill',
  ];
  assert.deepEqual(KEY_LANDMARKS, expectedSequence);

  for (let i = 0; i < expectedSequence.length - 1; i++) {
    const res = findPath(expectedSequence[i], expectedSequence[i + 1]);
    assert.equal(res.ok, true, `${expectedSequence[i]} -> ${expectedSequence[i + 1]} failed`);
    assert.equal(res.path[0], expectedSequence[i]);
    assert.equal(res.path[res.path.length - 1], expectedSequence[i + 1]);
    assert.ok(res.totalDistanceM > 0);
  }

  // 모든 노드에서 marketSquare 도달 검증 (단절 0)
  for (const node of ARDEN_URBANISM_DATA.streetGraph.nodes) {
    const res = findPath(node.id, 'marketSquare');
    assert.equal(res.ok, true, `disconnected node: ${node.id}`);
  }
});

// 6. 결정론적 tie-break 및 잘못된/프로토타입 오염 ID fail-closed 검증
test('findPath is deterministic and rejects invalid or prototype-polluted IDs', () => {
  const r1 = findPath('barbicanMain', 'faubourgDock');
  const r2 = findPath('barbicanMain', 'faubourgDock');
  assert.deepEqual(r1, r2);
  assert.equal(findPath('marketSquare', 'marketSquare').totalDistanceM, 0);

  for (const bad of ['', null, undefined, 123, '__proto__', 'constructor', 'toString', 'unknownNode']) {
    assert.equal(findPath(bad, 'marketSquare').ok, false);
    assert.equal(findPath('marketSquare', bad).ok, false);
  }
});

// 7. 시드 기반 PRNG 결정론 검증
test('seeded RNG produces identical deterministic sequence', () => {
  const a = createSeededRng(42);
  const b = createSeededRng(42);
  for (let i = 0; i < 20; i++) assert.equal(a(), b());
});

console.log(`ALL PASS: ${passed}/${passed} tests (${MODULE_ID} v${MODULE_VERSION})`);
