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

test('v1 -> v2 migration fills missing fields and advances cleared player to Act 2', () => {
  const v1 = {
    schemaVersion: 1,
    playerId: 'hero_01',
    level: 14,
    silver: 520,
    xp: 3200,
    records: ['boss_defeat:blood_lord', 'boss_defeat:blood_lord'],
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

console.log(`\nALL PASSED: ${passed}/${total}`);
