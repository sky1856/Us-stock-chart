import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERSION, RARITIES, JOBS, EQUIPMENT_SLOTS, AFFIXES, WEAPON_TYPE_JOBS,
  getRarity, normalizeSeed, rollAffixes, canEquip, aggregateAffixStats, affixPoolFor,
} from '../modules/item_affix_generator_v1.js';

test('희귀도 4단: 일반0/고급1/희귀2/전설3 옵션, 배율', () => {
  assert.equal(VERSION, 1);
  assert.deepEqual(RARITIES.map((r) => [r.id, r.nameKo, r.affixCount, r.multiplierPct]), [
    ['common', '일반', 0, 100],
    ['fine', '고급', 1, 120],
    ['rare', '희귀', 2, 150],
    ['legendary', '전설', 3, 200],
  ]);
  assert.equal(getRarity('rare').nameKo, '희귀');
  assert.equal(getRarity('mythic'), null);
  assert.deepEqual(JOBS, ['warrior', 'mage', 'rogue', 'ranger']);
  assert.equal(EQUIPMENT_SLOTS.length, 11);
  for (const rarity of RARITIES) {
    const r = rollAffixes({ seed: 42, rarity: rarity.id, slot: 'weapon', level: 20 });
    assert.equal(r.ok, true, rarity.id);
    assert.equal(r.affixes.length, rarity.affixCount);
    assert.equal(new Set(r.affixes.map((a) => a.id)).size, r.affixes.length, '중복 옵션 없음');
  }
});

test('결정론: 같은 시드 동일 결과, 문자열 시드, 다른 시드는 분산', () => {
  const req = { seed: 12345, rarity: 'legendary', slot: 'armor', level: 35, job: 'warrior' };
  const a = rollAffixes(req);
  const b = rollAffixes({ ...req });
  assert.deepEqual(a, b);
  assert.deepEqual(rollAffixes({ ...req, seed: 'dark-salt' }), rollAffixes({ ...req, seed: 'dark-salt' }));
  assert.equal(normalizeSeed('dark-salt').seed, normalizeSeed('dark-salt').seed);
  assert.equal(normalizeSeed(0).seed, 0);
  assert.equal(normalizeSeed(0xffffffff).seed, 0xffffffff);

  const seen = new Set();
  for (let seed = 0; seed < 40; seed += 1) {
    const r = rollAffixes({ seed, rarity: 'legendary', slot: 'weapon', level: 20 });
    seen.add(JSON.stringify(r.affixes));
  }
  assert.ok(seen.size >= 20, `시드 분산 부족: ${seen.size}`);
});

test('전 슬롯×전 직업×전 희귀도 롤 성공, 직업 전용 옵션 필터', () => {
  let count = 0;
  for (const slot of EQUIPMENT_SLOTS) {
    for (const job of JOBS) {
      for (const rarity of RARITIES) {
        const r = rollAffixes({ seed: 777, rarity: rarity.id, slot, level: 50, job });
        assert.equal(r.ok, true, `${slot}/${job}/${rarity.id}`);
        count += 1;
        for (const affix of r.affixes) {
          const def = AFFIXES.find((d) => d.id === affix.id);
          assert.ok(def.slots.includes(slot), `${affix.id} not for ${slot}`);
          if (def.jobs) assert.ok(def.jobs.includes(job), `${affix.id} not for ${job}`);
          assert.ok(Number.isInteger(affix.value) && affix.value >= 1);
        }
      }
    }
  }
  assert.equal(count, 11 * 4 * 4);
  // 마법사 무기에는 완력(mighty)이, 전사 무기에는 지혜(wise)가 절대 안 붙음
  for (let seed = 0; seed < 60; seed += 1) {
    const mage = rollAffixes({ seed, rarity: 'legendary', slot: 'weapon', level: 30, job: 'mage' });
    assert.ok(!mage.affixes.some((a) => a.id === 'mighty' || a.id === 'nimble'));
    const warrior = rollAffixes({ seed, rarity: 'legendary', slot: 'weapon', level: 30, job: 'warrior' });
    assert.ok(!warrior.affixes.some((a) => a.id === 'wise' || a.id === 'nimble'));
  }
});

test('레벨/희귀도 스케일: 같은 옵션 값 범위 검증, 합산 일치', () => {
  for (let seed = 0; seed < 30; seed += 1) {
    const r = rollAffixes({ seed, rarity: 'legendary', slot: 'weapon', level: 50 });
    const agg = aggregateAffixStats(r.affixes);
    assert.equal(agg.ok, true);
    assert.deepEqual(agg.stats, r.stats);
    for (const affix of r.affixes) {
      const def = AFFIXES.find((d) => d.id === affix.id);
      const maxValue = Math.floor(((def.max * 10 + 50 * def.levelTenths) * 200) / 1000);
      assert.ok(affix.value <= maxValue, `${affix.id} ${affix.value} > ${maxValue}`);
    }
  }
  // 레벨 1 일반은 옵션 없음, 스탯 빈 객체
  const plain = rollAffixes({ seed: 1, rarity: 'common', slot: 'helm', level: 1 });
  assert.deepEqual(plain.affixes, []);
  assert.deepEqual(plain.stats, {});
});

test('거부: 등불/물약/미지 슬롯·희귀도·직업, 레벨 범위, 시드', () => {
  const base = { seed: 1, rarity: 'rare', slot: 'weapon', level: 10 };
  assert.equal(rollAffixes({ ...base, slot: 'lantern' }).reason, 'LANTERN_NOT_EQUIPMENT');
  assert.equal(rollAffixes({ ...base, slot: 'potion_hp' }).reason, 'POTION_NO_AFFIX');
  assert.equal(rollAffixes({ ...base, slot: 'hat' }).reason, 'UNKNOWN_SLOT');
  assert.equal(rollAffixes({ ...base, rarity: 'mythic' }).reason, 'INVALID_RARITY');
  assert.equal(rollAffixes({ ...base, job: 'paladin' }).reason, 'UNKNOWN_JOB');
  assert.equal(rollAffixes({ ...base, level: 0 }).reason, 'INVALID_LEVEL');
  assert.equal(rollAffixes({ ...base, level: 51 }).reason, 'INVALID_LEVEL');
  assert.equal(rollAffixes({ ...base, level: 10.5 }).reason, 'INVALID_LEVEL');
  assert.equal(rollAffixes({ ...base, seed: -1 }).reason, 'INVALID_SEED');
  assert.equal(rollAffixes({ ...base, seed: 1.5 }).reason, 'INVALID_SEED');
  assert.equal(rollAffixes({ ...base, seed: '' }).reason, 'INVALID_SEED');
  assert.equal(rollAffixes({ ...base, cheat: 1 }).reason, 'INVALID_REQUEST');
  assert.equal(rollAffixes(null).reason, 'INVALID_REQUEST');
});

test('4직업 착용 제한: classes + weaponType + 레벨', () => {
  assert.equal(canEquip({ slot: 'weapon', weaponType: 'staff' }, 'mage').ok, true);
  assert.equal(canEquip({ slot: 'weapon', weaponType: 'staff' }, 'warrior').reason, 'CLASS_RESTRICTED');
  assert.equal(canEquip({ slot: 'weapon', weaponType: 'bow' }, 'ranger').ok, true);
  assert.equal(canEquip({ slot: 'weapon', weaponType: 'dagger' }, 'rogue').ok, true);
  assert.equal(canEquip({ slot: 'weapon', weaponType: 'axe' }, 'rogue').reason, 'CLASS_RESTRICTED');
  assert.equal(canEquip({ slot: 'offhand', weaponType: 'shield' }, 'warrior').ok, true);
  assert.equal(canEquip({ slot: 'offhand', weaponType: 'orb' }, 'mage').ok, true);
  // classes와 weaponType 둘 다 통과해야 함
  assert.equal(canEquip({ slot: 'weapon', weaponType: 'sword', classes: ['warrior'] }, 'rogue').reason, 'CLASS_RESTRICTED');
  assert.equal(canEquip({ slot: 'armor', classes: ['warrior', 'ranger'] }, 'mage').reason, 'CLASS_RESTRICTED');
  assert.equal(canEquip({ slot: 'armor' }, 'mage').ok, true, '제한 없으면 전 직업');
  assert.equal(canEquip({ slot: 'ring' }, 'rogue').ok, true);
  assert.equal(canEquip({ slot: 'weapon', level: 30 }, 'warrior', 29).reason, 'LEVEL_TOO_LOW');
  assert.equal(canEquip({ slot: 'weapon', level: 30 }, 'warrior', 30).ok, true);
  assert.equal(canEquip({ slot: 'weapon' }, 'paladin').reason, 'UNKNOWN_JOB');
  assert.equal(canEquip({ slot: 'weapon', weaponType: 'gun' }, 'warrior').reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(canEquip({ slot: 'helm', weaponType: 'sword' }, 'warrior').reason, 'WEAPON_TYPE_SLOT_MISMATCH');
  assert.equal(canEquip({ slot: 'lantern' }, 'warrior').reason, 'LANTERN_NOT_EQUIPMENT');
  assert.deepEqual(Object.keys(WEAPON_TYPE_JOBS).length, 11);
});

test('aggregateAffixStats 거부 케이스와 풀 조회', () => {
  assert.equal(aggregateAffixStats([{ id: 'sharp', stat: 'attack', value: 5 }]).stats.attack, 5);
  assert.equal(aggregateAffixStats([{ id: 'nope', stat: 'attack', value: 5 }]).reason, 'UNKNOWN_AFFIX');
  assert.equal(aggregateAffixStats([
    { id: 'sharp', stat: 'attack', value: 5 }, { id: 'sharp', stat: 'attack', value: 3 },
  ]).reason, 'DUPLICATE_AFFIX');
  assert.equal(aggregateAffixStats([{ id: 'sharp', stat: 'hp', value: 5 }]).reason, 'AFFIX_STAT_MISMATCH');
  assert.equal(aggregateAffixStats([{ id: 'sharp', stat: 'attack', value: -1 }]).reason, 'INVALID_AFFIX_VALUE');
  assert.equal(aggregateAffixStats('x').reason, 'INVALID_AFFIXES');

  const pool = affixPoolFor('armor', 'mage');
  assert.equal(pool.ok, true);
  assert.ok(pool.pool.length >= 3);
  assert.ok(!pool.pool.includes('mighty'));
  assert.equal(affixPoolFor('lantern').reason, 'UNKNOWN_SLOT');
});

test('불변성/동결/순수성', () => {
  const req = { seed: 9, rarity: 'rare', slot: 'boots', level: 15, job: 'ranger' };
  const snapshot = JSON.stringify(req);
  const r = rollAffixes(req);
  assert.equal(JSON.stringify(req), snapshot);
  assert.equal(Object.isFrozen(req), false);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.affixes) && Object.isFrozen(r.stats));
  if (r.affixes.length > 0) assert.ok(Object.isFrozen(r.affixes[0]));
  assert.ok(Object.isFrozen(RARITIES) && Object.isFrozen(AFFIXES));
  const src = readFileSync(new URL('../modules/item_affix_generator_v1.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.|new Date|document\.|window\.|localStorage|fetch\(/.test(src));
});
