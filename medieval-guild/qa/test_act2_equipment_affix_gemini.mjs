// GEMINI 6번 일감 QA: 2막 장비 어픽스·세트 보너스·분해 가치 계산 테스트 (Node v18 단독 실행).
// 실행: node medieval-guild/qa/test_act2_equipment_affix_gemini.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODULE_PATH = path.resolve(__dirname, '../src/rpg/act2_equipment_affix_gemini.js');
const SOURCE = fs.readFileSync(MODULE_PATH, 'utf8');
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(SOURCE, 'utf8').toString('base64')}`
);

const {
  MODULE_ID,
  MODULE_VERSION,
  BLOCK_META,
  RARITY_RULES,
  rollEquipmentAffixes,
  calculateSetBonuses,
  calculateSalvageValue,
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
  assert.equal(MODULE_ID, 'act2_equipment_affix_gemini');
  assert.equal(BLOCK_META.id, MODULE_ID);
  assert.equal(BLOCK_META.version, MODULE_VERSION);
  assert.equal(BLOCK_META.kind, 'pure');
  assert.deepEqual(BLOCK_META.deps, []);
  assert.equal(/^\s*import\s+/m.test(SOURCE), false);
  assert.equal(/\bMath\.random\s*\(/.test(SOURCE), false);
  assert.equal(/\b(window|document|localStorage)\b/.test(SOURCE), false);
});

test('rarity affix counts stay within min/max bounds with zero duplicate ids or stats', () => {
  for (const rarity of Object.keys(RARITY_RULES)) {
    const rule = RARITY_RULES[rarity];
    for (let seed = 1; seed <= 100; seed += 1) {
      const res = rollEquipmentAffixes({ rarity, itemLevel: 18, seed });
      assert.equal(res.ok, true);
      assert.equal(res.affixCount >= rule.minAffixes && res.affixCount <= rule.maxAffixes, true);
      const ids = new Set(res.affixes.map((a) => a.id));
      const stats = new Set(res.affixes.map((a) => a.stat));
      assert.equal(ids.size, res.affixes.length);
      assert.equal(stats.size, res.affixes.length);
    }
  }
});

test('seeded PRNG determinism', () => {
  const a = rollEquipmentAffixes({ rarity: 'legendary', itemLevel: 20, seed: 424242 });
  const b = rollEquipmentAffixes({ rarity: 'legendary', itemLevel: 20, seed: 424242 });
  assert.deepEqual(a, b);
});

test('set bonus thresholds accumulate 2-piece and 4-piece bonuses properly', () => {
  const res1 = calculateSetBonuses([{ setId: 'harbor_warden', uid: 'u1', slot: 'chest' }]);
  assert.equal(res1.ok, true);
  assert.equal(res1.activeSets.length, 0);

  const res2 = calculateSetBonuses([
    { setId: 'harbor_warden', uid: 'u1', slot: 'chest' },
    { setId: 'harbor_warden', uid: 'u2', slot: 'helm' },
    { setId: 'salt_reaver', uid: 'u3', slot: 'weaponR' },
    { setId: 'salt_reaver', uid: 'u4', slot: 'offhandL' },
  ]);
  assert.equal(res2.ok, true);
  assert.equal(res2.activeSets.length, 2);
  assert.equal(res2.totalBonus.defense, 18);
  assert.equal(res2.totalBonus.attack, 16);

  const res4 = calculateSetBonuses([
    { setId: 'harbor_warden', uid: 'u1', slot: 'chest' },
    { setId: 'harbor_warden', uid: 'u2', slot: 'helm' },
    { setId: 'harbor_warden', uid: 'u3', slot: 'gauntletL' },
    { setId: 'harbor_warden', uid: 'u4', slot: 'greaveL' },
  ]);
  assert.equal(res4.ok, true);
  assert.deepEqual(res4.activeSets[0].activeTiers, [2, 4]);
  assert.equal(res4.totalBonus.defense, 58); // 18 + 40
  assert.equal(res4.totalBonus.coldRes, 15);
});

test('regression: duplicate uid or slot equipment cannot stack set bonuses', () => {
  // DOT #573 반례: 동일 uid 4개로 harbor_warden 2/4 세트 보너스 중복 수령 차단
  const dupUid = calculateSetBonuses([
    { setId: 'harbor_warden', uid: 'same_uid' },
    { setId: 'harbor_warden', uid: 'same_uid' },
    { setId: 'harbor_warden', uid: 'same_uid' },
    { setId: 'harbor_warden', uid: 'same_uid' },
  ]);
  assert.equal(dupUid.ok, false);
  assert.match(dupUid.error, /uid:duplicate/);

  // 같은 slot에 다른 uid를 끼워 넣는 중복 장착도 차단
  const dupSlot = calculateSetBonuses([
    { setId: 'harbor_warden', uid: 'u1', slot: 'chest' },
    { setId: 'harbor_warden', uid: 'u2', slot: 'chest' },
  ]);
  assert.equal(dupSlot.ok, false);
  assert.match(dupSlot.error, /slot:duplicate/);

  // 식별자 없는 장착 아이템도 fail-closed
  assert.equal(calculateSetBonuses([{ setId: 'harbor_warden' }]).ok, false);
  assert.equal(calculateSetBonuses([{ setId: 'harbor_warden', uid: '   ' }]).ok, false);
  assert.equal(calculateSetBonuses([{ setId: 'harbor_warden', uid: 'u1' }, { setId: 'harbor_warden', uid: 'u2' }]).ok, true);
});

test('salvage value scales with rarity, affixes, enhanceLevel, and itemLevel', () => {
  const base = calculateSalvageValue({ rarity: 'common', itemLevel: 12 });
  const epic = calculateSalvageValue({
    rarity: 'epic',
    itemLevel: 20,
    enhanceLevel: 5,
    affixes: [
      { id: 'atk_flat', value: 10 },
      { id: 'crit_pct', value: 5 },
    ],
  });
  assert.equal(base.ok, true);
  assert.equal(epic.ok, true);
  assert.equal(epic.expectedSilver > base.expectedSilver, true);
  assert.equal(epic.materialId, 'tide_crystal');
  assert.equal(epic.expectedMaterialCount, 2.5);
});

test('fail-closed on invalid rarity, duplicate affix, unknown setId, NaN, throwing getter', () => {
  assert.equal(rollEquipmentAffixes({ rarity: 'mythic', seed: 1 }).ok, false);
  assert.equal(rollEquipmentAffixes({ rarity: 'rare', seed: -1 }).ok, false);
  assert.equal(rollEquipmentAffixes({ rarity: 'rare', itemLevel: 0, seed: 1 }).ok, false);
  assert.equal(calculateSetBonuses([{ setId: 'unknown_set', uid: 'u9', slot: 'chest' }]).ok, false);
  assert.equal(
    calculateSalvageValue({
      rarity: 'rare',
      affixes: [{ id: 'atk_flat', value: 5 }, { id: 'atk_flat', value: 6 }],
    }).ok,
    false
  );
  assert.equal(calculateSalvageValue({ rarity: 'rare', enhanceLevel: NaN }).ok, false);

  let ran = false;
  const evil = { rarity: 'rare', seed: 1 };
  Object.defineProperty(evil, 'itemLevel', {
    enumerable: true,
    get() {
      ran = true;
      throw new Error('boom');
    },
  });
  assert.equal(rollEquipmentAffixes(evil).ok, false);
  assert.equal(ran, false);
});

test('fail-closed on prototype pollution key and sparse array', () => {
  const protoObj = JSON.parse('{"__proto__":{"x":1},"rarity":"rare","seed":1}');
  assert.equal(rollEquipmentAffixes(protoObj).ok, false);
  // eslint-disable-next-line no-sparse-arrays
  const sparse = [{ setId: 'harbor_warden' }, , { setId: 'harbor_warden' }];
  assert.equal(calculateSetBonuses(sparse).ok, false);
});

console.log(`\nALL PASSED: ${passed}/${total}`);
