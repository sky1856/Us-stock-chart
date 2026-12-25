// unique_items_8pack_v1 QA — node qa/test_unique_items_8pack_v1.mjs [--json]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../unique_items_8pack_v1.js');
const results = [];
const test = (name, fn) => {
  try { fn(); results.push({ name, pass: true }); }
  catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); }
};
const roll = (rarity, slot, itemLevel, seed) => M.rollItem({ rarity, slot, itemLevel, seed });

test('메타: 희귀도6·전설속성4·유니크8 명시, 원장 미소유', () => {
  assert.equal(M.BLOCK_META.rarityTiers, 6);
  assert.equal(M.BLOCK_META.legendaryAffixCount, 4);
  assert.equal(M.BLOCK_META.uniqueCount, 8);
  assert.equal(M.BLOCK_META.ownsResourceLedger, false);
  assert.equal(M.BLOCK_META.deterministic, true);
  assert.equal(M.BLOCK_META.failClosed, true);
});

test('희귀도 6단계: 순서·속성수 0/1/2/3/4/4·가중치 합10000·단조 감소', () => {
  const r = M.listRarities();
  assert.deepEqual(r.map((x) => x.id),
    ['common', 'magic', 'rare', 'epic', 'legendary', 'unique']);
  assert.deepEqual(r.map((x) => x.affixCount), [0, 1, 2, 3, 4, 4]);
  assert.deepEqual(r.map((x) => x.tier), [0, 1, 2, 3, 4, 5]);
  assert.equal(r.reduce((s, x) => s + x.dropWeightBp, 0), 10000);
  for (let i = 1; i < r.length; i++) assert.ok(r[i].dropWeightBp < r[i - 1].dropWeightBp);
  assert.equal(M.getRarity('legendary').labelKo, '전설');
  assert.equal(M.getRarity('nope'), null);
});

test('희귀도 비교/다음 단계 경계', () => {
  assert.equal(M.compareRarity('unique', 'legendary'), 1);
  assert.equal(M.compareRarity('common', 'magic'), -1);
  assert.equal(M.compareRarity('rare', 'rare'), 0);
  assert.equal(M.compareRarity('rare', 'nope'), null);
  assert.equal(M.nextRarity('epic').id, 'legendary');
  assert.equal(M.nextRarity('unique'), null);
  assert.equal(M.nextRarity('nope'), null);
});

test('전설 속성 정확히 4개: 전 부위·다수 seed, 중복 속성 없음, 부위 풀 내', () => {
  for (const slot of M.SLOTS) {
    const poolIds = new Set(M.listAffixes().filter((a) => a.slots.includes(slot)).map((a) => a.id));
    assert.ok(poolIds.size >= 4, `${slot} 풀 4+`);
    for (let seed = 0; seed < 40; seed++) {
      const r = roll('legendary', slot, 20, seed * 7919 + 13);
      assert.equal(r.ok, true);
      assert.equal(r.item.affixes.length, 4);
      assert.equal(new Set(r.item.affixes.map((x) => x.affixId)).size, 4);
      for (const x of r.item.affixes) assert.ok(poolIds.has(x.affixId), `${slot}:${x.affixId}`);
    }
  }
});

test('단계별 속성 수: 일반0·마법1·희귀2·영웅3, 일반은 효과/유니크 없음', () => {
  assert.equal(roll('common', 'weapon', 1, 1).item.affixes.length, 0);
  assert.equal(roll('magic', 'weapon', 1, 1).item.affixes.length, 1);
  assert.equal(roll('rare', 'weapon', 1, 1).item.affixes.length, 2);
  assert.equal(roll('epic', 'weapon', 1, 1).item.affixes.length, 3);
  const c = roll('common', 'armor', 5, 42).item;
  assert.equal(c.effect, null); assert.equal(c.uniqueId, null);
});

test('결정론: 같은 seed 같은 결과, 다른 seed는 (대체로) 다른 굴림', () => {
  const a = roll('legendary', 'ring', 30, 123456).item;
  const b = roll('legendary', 'ring', 30, 123456).item;
  assert.deepEqual(a, b);
  const variants = new Set();
  for (let seed = 0; seed < 30; seed++) {
    variants.add(JSON.stringify(roll('legendary', 'ring', 30, seed).item.affixes));
  }
  assert.ok(variants.size > 20, `seed 다양성 ${variants.size}`);
});

test('속성 수치 범위: 레벨 성장 하한/상한 내, 고레벨 하한이 저레벨 이상', () => {
  const byId = new Map(M.listAffixes().map((a) => [a.id, a]));
  for (const lv of [1, 10, 60]) {
    for (let seed = 0; seed < 30; seed++) {
      for (const x of roll('legendary', 'amulet', lv, seed * 31 + lv).item.affixes) {
        const a = byId.get(x.affixId);
        const lo = a.min + Math.floor(((lv - 1) * a.min) / 10);
        const hi = a.max + Math.floor(((lv - 1) * a.max) / 10);
        assert.ok(x.value >= lo && x.value <= hi, `${x.affixId} lv${lv} ${x.value} in [${lo},${hi}]`);
      }
    }
  }
});

test('유니크 8종: id 유일·고정속성4·고유효과1·부위 유효·무기2종 포함 전 부위 커버', () => {
  const u = M.listUniques();
  assert.equal(u.length, 8);
  assert.equal(new Set(u.map((x) => x.id)).size, 8);
  for (const x of u) {
    assert.equal(x.rarity, 'unique');
    assert.equal(x.affixes.length, 4, x.id);
    assert.equal(new Set(x.affixes.map((a) => a.stat)).size, 4, x.id);
    assert.ok(x.effect && x.effect.kind, x.id);
    assert.ok(M.SLOTS.includes(x.slot), x.id);
    assert.ok(x.levelReq >= 1 && x.levelReq <= M.MAX_ITEM_LEVEL, x.id);
  }
  assert.deepEqual([...new Set(u.map((x) => x.slot))].sort(), [...M.SLOTS].sort());
  assert.equal(M.getUnique('nope'), null);
});

test('유니크 인스턴스: 고정 수치 그대로, seed null, 검증 통과', () => {
  for (const u of M.listUniques()) {
    const r = M.instantiateUnique({ uniqueId: u.id });
    assert.equal(r.ok, true);
    assert.equal(r.item.rarity, 'unique');
    assert.equal(r.item.seed, null);
    assert.deepEqual(r.item.affixes, u.affixes);
    assert.deepEqual(r.item.effect, u.effect);
    assert.equal(M.validateItem(r.item), true, u.id);
  }
  assert.equal(M.instantiateUnique({ uniqueId: 'nope' }).reason, 'unknown-unique');
  assert.equal(M.instantiateUnique({}).reason, 'invalid-input');
  assert.equal(M.instantiateUnique({ uniqueId: 'uq8_blood_ring', gold: 1 }).reason,
    'resource-ledger-forbidden');
});

test('굴림 거부: 유니크 굴림·미지 희귀도/부위·레벨/seed 경계·원장 키·여분 키', () => {
  assert.equal(roll('unique', 'weapon', 20, 1).reason, 'unique-not-rollable');
  assert.equal(roll('mythic', 'weapon', 20, 1).reason, 'unknown-rarity');
  assert.equal(roll('rare', 'shield', 20, 1).reason, 'unknown-slot');
  assert.equal(roll('rare', 'weapon', 0, 1).reason, 'invalid-item-level');
  assert.equal(roll('rare', 'weapon', 61, 1).reason, 'invalid-item-level');
  assert.equal(roll('rare', 'weapon', 1.5, 1).reason, 'invalid-item-level');
  assert.equal(roll('rare', 'weapon', 20, -1).reason, 'invalid-seed');
  assert.equal(roll('rare', 'weapon', 20, 0x100000000).reason, 'invalid-seed');
  assert.equal(roll('rare', 'weapon', 20, 1.5).reason, 'invalid-seed');
  assert.equal(M.rollItem({ rarity: 'rare', slot: 'weapon', itemLevel: 20, seed: 1, gold: 5 }).reason,
    'resource-ledger-forbidden');
  assert.equal(M.rollItem({ rarity: 'rare', slot: 'weapon', itemLevel: 20 }).reason, 'invalid-input');
  assert.equal(M.rollItem(null).reason, 'invalid-input');
  assert.equal(roll('rare', 'weapon', 60, 0xFFFFFFFF).ok, true);
  assert.equal(roll('rare', 'weapon', 1, 0).ok, true);
});

test('위조 탐지: 수치 변조·속성 교체·유니크 수치 변조·효과 위조 거부', () => {
  const item = roll('legendary', 'weapon', 20, 999).item;
  assert.equal(M.validateItem(item), true);
  const tampered = JSON.parse(JSON.stringify(item));
  tampered.affixes[0].value += 1;
  assert.equal(M.validateItem(tampered), false);
  const swapped = JSON.parse(JSON.stringify(item));
  swapped.affixes[0] = { affixId: 'aff_gold_find', stat: 'goldFindBp', value: 500 };
  assert.equal(M.validateItem(swapped), false);
  const uq = M.instantiateUnique({ uniqueId: 'uq8_abyss_plate' }).item;
  const uqBad = JSON.parse(JSON.stringify(uq));
  uqBad.affixes[0].value = 999;
  assert.equal(M.validateItem(uqBad), false);
  const uqFx = JSON.parse(JSON.stringify(uq));
  uqFx.effect = { kind: 'thorns', valueBp: 9900, descKo: '위조' };
  assert.equal(M.validateItem(uqFx), false);
  assert.equal(M.validateItem(null), false);
  assert.equal(M.validateItem({}), false);
  assert.equal(M.validateItem('x'), false);
});

test('장착 합산: 유니크+전설 스탯/효과, 중복 부위·같은 유니크 무증가', () => {
  const blade = M.instantiateUnique({ uniqueId: 'uq8_saltfang_blade' }).item;
  const plate = M.instantiateUnique({ uniqueId: 'uq8_abyss_plate' }).item;
  const r = M.computeEquippedStats([blade, plate, blade,
    M.instantiateUnique({ uniqueId: 'uq8_tidecaller_staff' }).item]);
  assert.equal(r.ok, true);
  assert.equal(r.accepted.length, 2);
  assert.equal(r.stats.atk, 24);
  assert.equal(r.stats.def, 26);
  assert.equal(r.stats.hp, 130);
  assert.deepEqual(r.rejected.map((x) => x.reason), ['duplicate_unique', 'duplicate_slot']);
  assert.deepEqual(r.effects.map((x) => x.kind), ['bleed_on_crit', 'thorns']);
});

test('캡: 치명타7500·쿨감4000·흡혈2500 초과분 절삭, rawStats 보존', () => {
  const items = M.listUniques().map((u) => M.instantiateUnique({ uniqueId: u.id }).item);
  // 무기 2종 중 먼저 온 것만 인정되므로 7부위 착용
  const r = M.computeEquippedStats(items);
  assert.equal(r.accepted.length, 7);
  assert.ok(r.stats.critBp <= 7500 && r.stats.cooldownBp <= 4000
    && r.stats.lifestealBp <= 2500 && r.stats.resistBp <= 7500);
  // 캡 절삭 실증: lv60 전설 무기+반지에서 흡혈 고굴림을 seed 탐색으로 확보
  const findLifesteal = (slot) => {
    for (let seed = 0; seed < 5000; seed++) {
      const item = roll('legendary', slot, 60, seed).item;
      const ls = item.affixes.find((x) => x.stat === 'lifestealBp');
      if (ls && ls.value >= 1300) return item;
    }
    throw new Error(`${slot} 흡혈 고굴림 seed 없음`);
  };
  const capped = M.computeEquippedStats([findLifesteal('weapon'), findLifesteal('ring')]);
  assert.ok(capped.rawStats.lifestealBp > 2500, `raw 흡혈 ${capped.rawStats.lifestealBp}`);
  assert.equal(capped.stats.lifestealBp, 2500);
  assert.deepEqual(M.STAT_CAPS_BP,
    { critBp: 7500, cooldownBp: 4000, lifestealBp: 2500, resistBp: 7500 });
});

test('합산 무효 입력: 비배열 거부, 무효 아이템 제외 후 정상분만 합산', () => {
  assert.equal(M.computeEquippedStats(null).ok, false);
  assert.equal(M.computeEquippedStats('x').reason, 'invalid-input');
  const good = roll('epic', 'boots', 10, 7).item;
  const r = M.computeEquippedStats([null, 42, { bogus: 1 }, good]);
  assert.equal(r.accepted.length, 1);
  assert.equal(r.rejected.length, 3);
  assert.ok(r.rejected.every((x) => x.reason === 'invalid_item'));
  assert.deepEqual(M.computeEquippedStats([]).stats, {});
});

test('입력 무변형·반환 동결·getter/오염 입력 거부', () => {
  const input = { rarity: 'legendary', slot: 'helm', itemLevel: 20, seed: 5 };
  const snapshot = JSON.stringify(input);
  const r = M.rollItem(input);
  assert.equal(JSON.stringify(input), snapshot);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.item) && Object.isFrozen(r.item.affixes));
  assert.ok(Object.isFrozen(M.listUniques()) && Object.isFrozen(M.listRarities()));
  const evil = {};
  Object.defineProperty(evil, 'rarity', { get() { throw new Error('boom'); } });
  assert.equal(M.rollItem(evil).ok, false);
  const polluted = JSON.parse('{"__proto__":{"polluted":1},"rarity":"rare","slot":"ring","itemLevel":5,"seed":1}');
  assert.equal(M.rollItem(polluted).ok, false);
  assert.equal({}.polluted, undefined);
});

test('카탈로그 무결성 자체 점검 통과', () => {
  const v = M.validateCatalog();
  assert.equal(v.ok, true, v.errors.join(','));
  assert.equal(v.rarityCount, 6);
  assert.equal(v.legendaryAffixCount, 4);
  assert.equal(v.uniqueCount, 8);
  assert.equal(v.dropWeightBpSum, 10000);
});

const passed = results.filter((r) => r.pass).length;
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ module: 'unique_items_8pack_v1', results }));
} else {
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ` — ${r.error}` : ''}`);
  console.log(`unique_items_8pack_v1: ${passed}/${results.length}`);
}
process.exit(passed === results.length ? 0 : 1);
