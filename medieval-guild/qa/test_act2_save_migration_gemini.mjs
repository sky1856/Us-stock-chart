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
  validateVoyageReceipt,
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

const without = (obj, key) => {
  const copy = { ...obj };
  delete copy[key];
  return copy;
};

test('v1 -> v2 migration fills missing fields and advances cleared player to Act 2 with explicit voyage receipt', () => {
  const v1 = {
    schemaVersion: 1,
    playerId: 'hero_01',
    level: 14,
    silver: 520,
    xp: 3200,
    records: ['boss_defeat:blood_lord', 'npc_talk:captain_sella', 'boss_defeat:blood_lord'],
    voyageReceipt: arrivedReceipt(),
  };
  const res = migrateSaveV1ToV2(v1);
  assert.equal(res.ok, true);
  assert.equal(res.migrated, true);
  assert.equal(res.save.schemaVersion, CURRENT_SAVE_VERSION);
  assert.equal(res.save.act, 2);
  assert.equal(res.save.bridgeState, 'arrived');
  assert.deepEqual(res.save.records, ['boss_defeat:blood_lord', 'npc_talk:captain_sella']);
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

// --- DOT #573 2차 반례 회귀 테스트 (QQ3 state별 receipt 계약·기록 교차검증·원장) ---

test('regression: QQ3 boarded contract accepts receipt with arrivedSeq:null but rejects boarded without receipt', () => {
  const base = {
    schemaVersion: 1,
    playerId: 'hero_boarded',
    level: 12,
    silver: 10,
    xp: 20,
    records: ['boss_defeat:blood_lord', 'npc_talk:captain_sella'],
    bridgeState: 'boarded',
    voyageReceipt: arrivedReceipt({ arrivedSeq: null }),
  };
  const res = migrateSaveV1ToV2(base);
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.save.act, 1);
  assert.equal(res.save.bridgeState, 'boarded');
  assert.equal(res.save.voyageReceipt.arrivedSeq, null);
  assert.equal(validateSaveSchema(res.save).ok, true);
  const again = migrateSaveV1ToV2(res.save);
  assert.equal(again.ok, true);
  assert.equal(again.migrated, false);
  assert.equal(again.save.bridgeState, 'boarded');

  assert.equal(migrateSaveV1ToV2(without(base, 'voyageReceipt')).ok, false); // boarded without receipt
  assert.equal(migrateSaveV1ToV2({ ...base, records: ['npc_talk:captain_sella'] }).ok, false); // boss missing
  assert.equal(migrateSaveV1ToV2({ ...base, records: ['boss_defeat:blood_lord'] }).ok, false); // captain missing
  assert.equal(migrateSaveV1ToV2({ ...base, level: 11 }).ok, false); // below min level
  assert.equal(migrateSaveV1ToV2({ ...base, bridgeState: 'ready' }).ok, false); // receipt before boarding
  assert.equal(migrateSaveV1ToV2({ ...base, bridgeState: 'arrived' }).ok, false); // arrived without arrivedSeq
  assert.equal(migrateSaveV1ToV2({ ...base, voyageReceipt: arrivedReceipt() }).ok, false); // arrivedSeq on boarded state

  // records 대신 talkCount.captain_sella 증거도 허용되어 preserved에 보존된다
  const viaTalkCount = migrateSaveV1ToV2({ ...base, records: ['boss_defeat:blood_lord'], talkCount: { captain_sella: 1 } });
  assert.equal(viaTalkCount.ok, true);
  assert.deepEqual(viaTalkCount.save.preserved.talkCount, { captain_sella: 1 });
});

test('regression: QQ3 arrived/completed requires arrivedSeq>boardedSeq + boss/captain records + level>=12', () => {
  const valid = {
    schemaVersion: 1,
    playerId: 'hero_arrived',
    level: 12,
    silver: 10,
    xp: 20,
    records: ['boss_defeat:blood_lord', 'npc_talk:captain_sella'],
    voyageReceipt: arrivedReceipt(),
  };
  const res = migrateSaveV1ToV2(valid);
  assert.equal(res.ok, true);
  assert.equal(res.save.act, 2);
  assert.equal(res.save.bridgeState, 'arrived');
  assert.equal(validateSaveSchema(res.save).ok, true);

  assert.equal(migrateSaveV1ToV2({ ...valid, records: [] }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...valid, records: ['boss_defeat:blood_lord'] }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...valid, records: ['npc_talk:captain_sella'] }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...valid, level: 11 }).ok, false);
  // arrivedSeq:null receipt는 도착 증거가 아니다: 명시적 arrived는 거부되고, 상태 미지정이면 boarded로만 인정
  assert.equal(migrateSaveV1ToV2({ ...valid, bridgeState: 'arrived', voyageReceipt: arrivedReceipt({ arrivedSeq: null }) }).ok, false);
  const boardedOnly = migrateSaveV1ToV2({ ...valid, voyageReceipt: arrivedReceipt({ arrivedSeq: null }) });
  assert.equal(boardedOnly.ok, true);
  assert.equal(boardedOnly.save.act, 1);
  assert.equal(boardedOnly.save.bridgeState, 'boarded');
  assert.equal(migrateSaveV1ToV2({ ...valid, bridgeState: 'completed' }).ok, true);

  // v2 직접 위조: checksum을 재계산해도 records:[] / boss-only / level 11은 거부
  const forged = { ...res.save, records: [] };
  delete forged.checksum;
  forged.checksum = computeFnv1aChecksum(forged);
  const forgedRes = validateSaveSchema(forged);
  assert.equal(forgedRes.ok, false);
  assert.ok(forgedRes.errors.some((e) => e.includes('records:missing-boss-defeat')));
  assert.ok(forgedRes.errors.some((e) => e.includes('records:missing-captain-talk')));

  const bossOnlyV2 = { ...res.save, records: ['boss_defeat:blood_lord'] };
  delete bossOnlyV2.checksum;
  bossOnlyV2.checksum = computeFnv1aChecksum(bossOnlyV2);
  assert.equal(validateSaveSchema(bossOnlyV2).ok, false);

  const lowLevelV2 = { ...res.save, level: 11 };
  delete lowLevelV2.checksum;
  lowLevelV2.checksum = computeFnv1aChecksum(lowLevelV2);
  assert.equal(validateSaveSchema(lowLevelV2).ok, false);
});

test('regression: reward claim ledger is validated, preserved and claimed-before-arrival is rejected', () => {
  const valid = {
    schemaVersion: 1,
    playerId: 'hero_claim',
    level: 12,
    silver: 10,
    xp: 20,
    records: ['boss_defeat:blood_lord', 'npc_talk:captain_sella'],
    voyageReceipt: arrivedReceipt(),
    claimedReceiptIds: ['receipt_act1_to_act2_departure', 'act1_quest:q_main_01'],
  };
  const res = migrateSaveV1ToV2(valid);
  assert.equal(res.ok, true);
  assert.deepEqual(res.save.preserved.claimedReceiptIds, valid.claimedReceiptIds);
  assert.equal(validateSaveSchema(res.save).ok, true);

  // boarded/사전 상태에서 보상 receipt 청구는 claimed-before-arrival로 거부
  const boarded = { ...valid, bridgeState: 'boarded', voyageReceipt: arrivedReceipt({ arrivedSeq: null }) };
  assert.equal(migrateSaveV1ToV2(boarded).ok, false);
  assert.equal(migrateSaveV1ToV2(without(valid, 'voyageReceipt')).ok, false);
  // 원장 형식·중복 위반 fail-closed
  assert.equal(migrateSaveV1ToV2({ ...valid, claimedReceiptIds: ['dup', 'dup'] }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...valid, claimedReceiptIds: [42] }).ok, false);
  assert.equal(migrateSaveV1ToV2({ ...valid, claimedReceiptIds: 'not-array' }).ok, false);

  // v2 preserved 원장에 도착 전 reward 청구가 들어가면 checksum 재계산에도 거부
  const v2Boarded = migrateSaveV1ToV2({ ...valid, bridgeState: 'boarded', voyageReceipt: arrivedReceipt({ arrivedSeq: null }), claimedReceiptIds: [] });
  assert.equal(v2Boarded.ok, true);
  const forged = { ...v2Boarded.save, preserved: { ...v2Boarded.save.preserved, claimedReceiptIds: ['receipt_act1_to_act2_departure'] } };
  delete forged.checksum;
  forged.checksum = computeFnv1aChecksum(forged);
  const forgedRes = validateSaveSchema(forged);
  assert.equal(forgedRes.ok, false);
  assert.ok(forgedRes.errors.some((e) => e.includes('claimed-before-arrival')));
});

test('regression: validateVoyageReceipt uses descriptor snapshot and never executes getters', () => {
  const good = arrivedReceipt();
  assert.equal(validateVoyageReceipt(good).ok, true);
  assert.equal(validateVoyageReceipt(arrivedReceipt({ arrivedSeq: null }), 'boarded').ok, true);
  assert.equal(validateVoyageReceipt(arrivedReceipt({ arrivedSeq: null })).ok, false);
  assert.equal(validateVoyageReceipt(arrivedReceipt({ arrivedSeq: 3 }), 'boarded').ok, false);

  let ran = 0;
  const evil = { ...good };
  Object.defineProperty(evil, 'boardedSeq', {
    enumerable: true,
    get() {
      ran += 1;
      throw new Error('boom');
    },
  });
  const res = validateVoyageReceipt(evil);
  assert.equal(res.ok, false);
  assert.equal(ran, 0);

  const evil2 = {};
  Object.defineProperty(evil2, 'id', { enumerable: true, get() { ran += 1; return 'voyage_act1_to_act2_001'; } });
  assert.equal(validateVoyageReceipt(evil2).ok, false);
  assert.equal(ran, 0);
});

console.log(`\nALL PASSED: ${passed}/${total}`);
