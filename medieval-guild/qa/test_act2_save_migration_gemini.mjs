// GEMINI 8번 일감 QA: 1막→2막 세이브 스키마 검증·마이그레이션·체크섬 테스트 (Node v18 단독 실행).
// 실행: node medieval-guild/qa/test_act2_save_migration_gemini.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODULE_PATH = path.resolve(__dirname, '../src/rpg/act2_save_migration_gemini.js');
const SOURCE = fs.readFileSync(MODULE_PATH, 'utf8');
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(SOURCE, 'utf8').toString('base64')}`
);

const {
  MODULE_ID,
  MODULE_VERSION,
  BLOCK_META,
  CURRENT_SAVE_VERSION,
  computeFnv1aChecksum,
  validateSaveSchema,
  migrateSaveV1ToV2,
  verifySaveChecksum,
} = mod;

let passed = 0;
let total = 0;
function test(name, fn) {
  total += 1;
  fn();
  passed += 1;
  console.log(`PASS [${total}] ${name}`);
}

test('metadata alignment and purity (no import, no DOM, no Math.random)', () => {
  assert.equal(MODULE_ID, 'act2_save_migration_gemini');
  assert.equal(BLOCK_META.id, MODULE_ID);
  assert.equal(BLOCK_META.version, MODULE_VERSION);
  assert.equal(BLOCK_META.kind, 'pure');
  assert.deepEqual(BLOCK_META.deps, []);
  assert.equal(/^\s*import\s+/m.test(SOURCE), false);
  assert.equal(/\bMath\.random\s*\(/.test(SOURCE), false);
  assert.equal(/\b(window|document|localStorage)\b/.test(SOURCE), false);
});

function arrivedReceipt(overrides = {}) {
  return {
    id: 'voyage_act1_to_act2_001',
    bridgeId: 'act1_to_act2_departure',
    fromZoneId: 'arden_castle_town',
    toZoneId: 'act2_harbor',
    rewardReceiptId: 'receipt_act1_to_act2_departure',
    boardedSeq: 2,
    arrivedSeq: 3,
    ...overrides,
  };
}

test('v1 -> v2 migration fills missing fields and advances cleared player to Act 2 with explicit voyage receipt', () => {
  const v1 = {
    schemaVersion: 1,
    playerId: 'hero_01',
    level: 14,
    silver: 520,
    xp: 3200,
    records: ['boss_defeat:blood_lord', 'boss_defeat:blood_lord'],
    voyageReceipt: arrivedReceipt(),
  };
  const res = migrateSaveV1ToV2(v1);
  assert.equal(res.ok, true);
  assert.equal(res.migrated, true);
  assert.equal(res.save.schemaVersion, CURRENT_SAVE_VERSION);
  assert.equal(res.save.act, 2);
  assert.equal(res.save.bridgeState, 'arrived');
  assert.deepEqual(res.save.records, ['boss_defeat:blood_lord']);
  assert.deepEqual(res.save.inventory, []);
  assert.deepEqual(res.save.questState, { claimedRewards: {}, active: [], completed: [] });
  assert.equal(/^[0-9a-f]{8}$/.test(res.save.checksum), true);
  assert.equal(validateSaveSchema(res.save).ok, true);
});

test('migration is strictly idempotent (running twice yields identical result)', () => {
  const v1 = {
    schemaVersion: 1,
    playerId: 'hero_02',
    level: 8,
    silver: 100,
    xp: 450,
  };
  const first = migrateSaveV1ToV2(v1);
  assert.equal(first.ok, true);
  assert.equal(first.save.act, 1);
  assert.equal(first.save.bridgeState, 'not_started');

  const second = migrateSaveV1ToV2(first.save);
  assert.equal(second.ok, true);
  assert.equal(second.migrated, false);
  assert.deepEqual(second.save, first.save);
});

test('FNV-1a checksum detects tampering of silver/level/records', () => {
  const v1 = {
    schemaVersion: 1,
    playerId: 'hero_03',
    level: 15,
    silver: 1000,
    xp: 5000,
    records: ['boss_defeat:blood_lord'],
  };
  const res = migrateSaveV1ToV2(v1);
  assert.equal(verifySaveChecksum(res.save).valid, true);

  const tampered = { ...res.save, silver: 999999 };
  assert.equal(verifySaveChecksum(tampered).valid, false);
  assert.equal(validateSaveSchema(tampered).ok, false);
  assert.equal(migrateSaveV1ToV2(tampered).ok, false);
});

test('canonical checksum is key-order independent', () => {
  const a = computeFnv1aChecksum({ x: 1, y: 2 });
  const b = computeFnv1aChecksum({ y: 2, x: 1 });
  assert.equal(a, b);
});

test('blocks prototype pollution (__proto__, constructor, prototype), throwing getters, bad versions', () => {
  const proto1 = JSON.parse('{"__proto__":{"admin":true},"schemaVersion":1,"playerId":"p","level":1,"silver":0,"xp":0}');
  assert.equal(migrateSaveV1ToV2(proto1).ok, false);
  assert.equal(validateSaveSchema(proto1).ok, false);

  const proto2 = JSON.parse('{"constructor":{"polluted":true},"schemaVersion":1,"playerId":"p","level":1,"silver":0,"xp":0}');
  assert.equal(migrateSaveV1ToV2(proto2).ok, false);

  const badVer = { schemaVersion: 99, playerId: 'p', level: 1, silver: 0, xp: 0 };
  assert.equal(migrateSaveV1ToV2(badVer).ok, false);

  let ran = false;
  const evil = { schemaVersion: 1, playerId: 'p', level: 1, xp: 0 };
  Object.defineProperty(evil, 'silver', {
    enumerable: true,
    get() {
      ran = true;
      throw new Error('boom');
    },
  });
  assert.equal(migrateSaveV1ToV2(evil).ok, false);
  assert.equal(ran, false);
});

// --- DOT #573 실반례 회귀 테스트 ---

test('regression: boss record + level 12 alone does NOT fabricate act2/arrived (arrival evidence required)', () => {
  const v1 = {
    schemaVersion: 1,
    playerId: 'hero_no_receipt',
    level: 12,
    silver: 10,
    xp: 20,
    records: ['boss_defeat:blood_lord'],
  };
  const res = migrateSaveV1ToV2(v1);
  assert.equal(res.ok, true);
  assert.equal(res.save.act, 1);
  assert.equal(res.save.bridgeState, 'not_started');

  // 입항 증거 없는 명시적 arrived / act:2 / 잘못된 영수증은 fail-closed
  assert.equal(migrateSaveV1ToV2({ ...v1, bridgeState: 'arrived' }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...v1, act: 2 }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...v1, voyageReceipt: arrivedReceipt({ arrivedSeq: 2 }) }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...v1, voyageReceipt: arrivedReceipt({ bridgeId: 'wrong_bridge' }) }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...v1, level: 11, voyageReceipt: arrivedReceipt() }).ok, false);
});

test('regression: recursive array/object shape and checksum roundtrip are preserved for v2 saves', () => {
  const body = {
    schemaVersion: 2,
    playerId: 'hero_matrix',
    level: 18,
    silver: 777,
    xp: 12345,
    act: 1,
    bridgeState: 'not_started',
    records: [],
    inventory: [],
    questState: {
      matrix: [[1, 2], [3, [4, 5]]],
      nested: { list: [{ a: 1 }, { b: [[6]] }] },
    },
  };
  const v2 = { ...body, checksum: computeFnv1aChecksum(body) };
  assert.equal(validateSaveSchema(v2).ok, true);
  assert.equal(verifySaveChecksum(v2).valid, true);

  const res = migrateSaveV1ToV2(v2);
  assert.equal(res.ok, true);
  assert.equal(res.migrated, false);
  assert.equal(Array.isArray(res.save.questState.matrix), true);
  assert.deepEqual(res.save.questState.matrix, [[1, 2], [3, [4, 5]]]);
  assert.deepEqual(res.save.questState.nested, { list: [{ a: 1 }, { b: [[6]] }] });
  assert.equal(res.save.checksum, v2.checksum);
  assert.equal(verifySaveChecksum(res.save).valid, true);

  const again = migrateSaveV1ToV2(res.save);
  assert.equal(again.ok, true);
  assert.equal(again.migrated, false);
  assert.deepEqual(again.save, res.save);
});

test('regression: nested arrays from v1 questState survive migration with idempotent checksum roundtrip', () => {
  const v1 = {
    schemaVersion: 1,
    playerId: 'hero_v1_matrix',
    level: 9,
    silver: 0,
    xp: 10,
    questState: { matrix: [[1, 2]], deep: { arr: [{ x: [3, 4] }] } },
  };
  const res = migrateSaveV1ToV2(v1);
  assert.equal(res.ok, true);
  assert.equal(Array.isArray(res.save.questState.matrix), true);
  assert.deepEqual(res.save.questState.matrix, [[1, 2]]);
  assert.deepEqual(res.save.questState.deep, { arr: [{ x: [3, 4] }] });
  assert.equal(verifySaveChecksum(res.save).valid, true);
  assert.equal(validateSaveSchema(res.save).ok, true);

  const again = migrateSaveV1ToV2(res.save);
  assert.equal(again.ok, true);
  assert.equal(again.migrated, false);
  assert.deepEqual(again.save, res.save);
  assert.equal(again.save.checksum, res.save.checksum);
});

test('regression: v1 structured inventory and unknown fields (equipment etc.) are preserved losslessly, not dropped', () => {
  const v1 = {
    schemaVersion: 1,
    playerId: 'hero_lossless',
    level: 10,
    silver: 55,
    xp: 66,
    inventory: [{ uid: 'item1', id: 'sword' }, 'brine_tonic'],
    equipment: { helm: 'iron_helm', chest: null, offhand: 'old_shield' },
    quests: [{ id: 'act1_q1', state: 'completed' }],
    claimedReceiptIds: ['receipt_01'],
    customKey: { arr: [[7, 8]] },
  };
  const res = migrateSaveV1ToV2(v1);
  assert.equal(res.ok, true);
  assert.deepEqual(res.save.inventory, [{ uid: 'item1', id: 'sword' }, 'brine_tonic']);
  assert.deepEqual(res.save.preserved.equipment, { helm: 'iron_helm', chest: null, offhand: 'old_shield' });
  assert.deepEqual(res.save.preserved.quests, [{ id: 'act1_q1', state: 'completed' }]);
  assert.deepEqual(res.save.preserved.claimedReceiptIds, ['receipt_01']);
  assert.deepEqual(res.save.preserved.customKey.arr, [[7, 8]]);
  assert.equal(verifySaveChecksum(res.save).valid, true);
  assert.equal(validateSaveSchema(res.save).ok, true);

  const again = migrateSaveV1ToV2(res.save);
  assert.equal(again.ok, true);
  assert.equal(again.migrated, false);
  assert.deepEqual(again.save, res.save);

  // 미지원 inventory 항목은 조용히 []로 만들지 않고 fail-closed 거부
  assert.equal(migrateSaveV1ToV2({ ...v1, inventory: [42] }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...v1, inventory: [{ foo: 'bar' }] }).ok, false);
});

console.log(`\nALL PASSED: ${passed}/${total}`);
