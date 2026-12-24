// test_endgame_mythic_craft_v49.js — MMM5 신화 제련/재굴림/초월 모듈 QA
// 실행: node medieval-guild/qa/test_endgame_mythic_craft_v49.js
import {
  VERIFICATION_LEVELS,
  MYTHIC_CRAFT,
  validateName,
  validateClassId,
  listClasses,
  listMaterials,
  listOptionPool,
  validateOption,
  validateEquipment,
  validateWallet,
  getCraftRecipe,
  getRerollCost,
  getTranscendRule,
  listTranscendRules,
  receiptIdFor,
  planCraft,
  planReroll,
  planTranscend,
} from '../src/rpg/endgame_mythic_craft_v49.js';

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) {
    passed += 1;
  } else {
    failed += 1;
    console.error('FAIL:', name);
  }
}
function eq(name, a, b) {
  check(name + ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`, a === b);
}

// 결정론 rng: 값 배열을 순서대로 반환, 소진 시 예외.
function seqRng(values) {
  let i = 0;
  const fn = () => {
    if (i >= values.length) throw new Error('rng exhausted');
    const v = values[i];
    i += 1;
    return v;
  };
  fn.calls = () => i;
  return fn;
}

function legendaryEq(overrides = {}) {
  return {
    uid: 'sword_001',
    name: '잿빛 대검',
    classId: 'warrior',
    slot: 'weapon',
    grade: 'legendary',
    itemLevel: 80,
    options: [
      { optionId: 'attack', value: 100, locked: false },
      { optionId: 'crit_rate', value: 7, locked: true },
      { optionId: 'hp', value: 800, locked: false },
    ],
    transcendStage: 0,
    craftAttempts: 0,
    rerollCount: 0,
    transcendAttempts: 0,
    ...overrides,
  };
}
function mythicEq(overrides = {}) {
  return legendaryEq({
    grade: 'mythic',
    options: [
      { optionId: 'attack', value: 150, locked: true },
      { optionId: 'crit_rate', value: 10, locked: false },
      { optionId: 'hp', value: 1200, locked: false },
      { optionId: 'boss_damage', value: 20, locked: false },
    ],
    craftAttempts: 1,
    ...overrides,
  });
}
function richWallet(overrides = {}) {
  return {
    gold: 100000000,
    materials: {
      mythic_shard: 1000,
      star_core: 100,
      reroll_cube: 100,
      transcend_stone: 100,
      protection_charm: 10,
    },
    ...overrides,
  };
}

// ── 직업/이름 ──────────────────────────────────────────────────────────────
eq('classes count', listClasses().length, 4);
for (const c of ['warrior', 'mage', 'rogue', 'ranger']) {
  eq('class ok ' + c, validateClassId(c).ok, true);
}
for (const c of ['archer', 'paladin', 'WARRIOR', '', 123, null]) {
  eq('class rejected ' + String(c), validateClassId(c).ok, false);
}
eq('korean name ok', validateName('잿빛 대검').ok, true);
for (const n of ['123', 'Sword', '검123', '검 Sword', '', ' 검', '검 ']) {
  eq('name rejected ' + JSON.stringify(n), validateName(n).ok, false);
}
eq('materials count', listMaterials().length, 5);
check('mage pool has magic_power, no attack',
  listOptionPool('mage').some((o) => o.id === 'magic_power')
  && !listOptionPool('mage').some((o) => o.id === 'attack'));
eq('pool bad class rejected', listOptionPool('archer').ok, false);
check('all class pools >= 4 options',
  ['warrior', 'mage', 'rogue', 'ranger'].every((c) => listOptionPool(c).length >= 4));

// ── 장비/지갑 검증 ─────────────────────────────────────────────────────────
eq('legendary valid', validateEquipment(legendaryEq()).ok, true);
eq('mythic valid', validateEquipment(mythicEq()).ok, true);
eq('archer equipment rejected',
  validateEquipment(legendaryEq({ classId: 'archer' })).ok, false);
eq('paladin equipment rejected',
  validateEquipment(legendaryEq({ classId: 'paladin' })).ok, false);
eq('english equipment name rejected',
  validateEquipment(legendaryEq({ name: 'Ash Sword' })).ok, false);
eq('numeric equipment name rejected',
  validateEquipment(legendaryEq({ name: '12345' })).ok, false);
eq('duplicate option rejected', validateEquipment(legendaryEq({
  options: [
    { optionId: 'attack', value: 100, locked: false },
    { optionId: 'attack', value: 90, locked: false },
    { optionId: 'hp', value: 800, locked: false },
  ],
})).ok, false);
eq('option count mismatch rejected', validateEquipment(legendaryEq({
  options: [{ optionId: 'attack', value: 100, locked: false }],
})).ok, false);
eq('option value below grade range rejected', validateEquipment(legendaryEq({
  options: [
    { optionId: 'attack', value: 10, locked: false },
    { optionId: 'crit_rate', value: 7, locked: false },
    { optionId: 'hp', value: 800, locked: false },
  ],
})).ok, false);
eq('class-mismatched option rejected', validateEquipment(legendaryEq({
  options: [
    { optionId: 'magic_power', value: 100, locked: false },
    { optionId: 'crit_rate', value: 7, locked: false },
    { optionId: 'hp', value: 800, locked: false },
  ],
})).ok, false);
eq('non-mythic transcend rejected',
  validateEquipment(legendaryEq({ transcendStage: 1 })).ok, false);
eq('transcend over max rejected',
  validateEquipment(mythicEq({ transcendStage: 11 })).ok, false);
eq('wallet valid', validateWallet(richWallet()).ok, true);
eq('wallet missing material rejected', validateWallet({
  gold: 1, materials: { mythic_shard: 1 },
}).ok, false);
eq('option validate ok',
  validateOption({ optionId: 'attack', value: 150, locked: false }, 'mythic', 'warrior').ok,
  true);

// ── 비용 규칙 단조성 ───────────────────────────────────────────────────────
check('craft gold monotonic in level',
  getCraftRecipe('epic', 10).costGold < getCraftRecipe('epic', 50).costGold
  && getCraftRecipe('epic', 50).costGold < getCraftRecipe('epic', 100).costGold);
check('craft legendary cheaper+likelier than epic',
  getCraftRecipe('legendary', 80).costGold < getCraftRecipe('epic', 80).costGold
  && getCraftRecipe('legendary', 80).successPct > getCraftRecipe('epic', 80).successPct);
eq('craft mythic recipe rejected', getCraftRecipe('mythic', 80).ok, false);
let rerollMono = true;
for (let n = 0; n < 20; n += 1) {
  if (!(getRerollCost(80, n + 1, 1).costGold > getRerollCost(80, n, 1).costGold)) {
    rerollMono = false;
  }
  if (!(getRerollCost(80, n, 2).costGold > getRerollCost(80, n, 1).costGold)) {
    rerollMono = false;
  }
}
check('reroll cost strictly monotonic in count and locks', rerollMono);
const rules = listTranscendRules();
eq('transcend rules 0..10', rules.length, 11);
let transcendMono = true;
for (let s = 0; s < 10; s += 1) {
  if (s > 0 && !(rules[s].successPct < rules[s - 1].successPct)) transcendMono = false;
  if (s > 0 && !(rules[s].costGold > rules[s - 1].costGold)) transcendMono = false;
}
check('transcend success down, cost up', transcendMono);
eq('transcend at max', getTranscendRule(10).atMax, true);
eq('drop from stage5', getTranscendRule(5).dropOnFailure, true);
eq('no drop stage4', getTranscendRule(4).dropOnFailure, false);
eq('failure stage 5->4', getTranscendRule(5).failureStage, 4);

// ── 제련 성공/실패 ─────────────────────────────────────────────────────────
const craftOk = planCraft({
  equipment: legendaryEq(), wallet: richWallet(), ledger: [],
  rng: seqRng([0.1, 0.0, 0.5]), // 10% < 60% 성공
});
eq('craft ok', craftOk.ok, true);
eq('craft success', craftOk.success, true);
eq('craft grade mythic', craftOk.nextEquipment.grade, 'mythic');
eq('craft options 4', craftOk.nextEquipment.options.length, 4);
check('craft granted option distinct',
  !['attack', 'crit_rate', 'hp'].includes(craftOk.grantedOption.optionId));
check('craft existing options raised to mythic min',
  craftOk.nextEquipment.options[0].value >= 120
  && craftOk.nextEquipment.options[1].value >= 8
  && craftOk.nextEquipment.options[2].value >= 950);
eq('craft attempts incremented', craftOk.nextEquipment.craftAttempts, 1);
eq('craft receipt uid-fixed', craftOk.receiptId, 'mythiccraft:craft:sword_001:1');
check('craft cost deducted',
  craftOk.nextWallet.gold === 100000000 - craftOk.costGold
  && craftOk.nextWallet.materials.mythic_shard < 1000);
eq('atomic writes', JSON.stringify(craftOk.atomicSave.writes),
  JSON.stringify(['deduct-cost', 'replace-equipment', 'append-receipt']));
eq('atomic mode', craftOk.atomicSave.mode, 'all-or-nothing');
eq('next equipment revalidates', validateEquipment(craftOk.nextEquipment).ok, true);

const craftFail = planCraft({
  equipment: legendaryEq(), wallet: richWallet(), ledger: [],
  rng: seqRng([0.9]), // 90% >= 60% 실패
});
eq('craft fail attempt ok', craftFail.ok, true);
eq('craft fail success=false', craftFail.success, false);
eq('craft fail grade unchanged', craftFail.nextEquipment.grade, 'legendary');
eq('craft fail options unchanged',
  JSON.stringify(craftFail.nextEquipment.options),
  JSON.stringify(legendaryEq().options));
check('craft fail still costs', craftFail.costGold > 0);
eq('craft fail granted null', craftFail.grantedOption, null);

// 멱등: 같은 스냅샷 + 영수증 장부 재제출 → 비용 0, rng 미호출
const boomRng = () => { throw new Error('must not be called'); };
const craftDup = planCraft({
  equipment: legendaryEq(), wallet: richWallet(),
  ledger: [craftOk.receipt], rng: boomRng,
});
eq('craft duplicate ok', craftDup.ok, true);
eq('craft duplicate alreadyApplied', craftDup.alreadyApplied, true);
eq('craft duplicate cost 0', craftDup.costGold, 0);
eq('craft duplicate grant null', craftDup.grant, null);
eq('craft duplicate writes empty', craftDup.atomicSave.writes.length, 0);
// 갱신된 장비로 재제련 시도 → 거부, 비용 0
const craftAgain = planCraft({
  equipment: craftOk.nextEquipment, wallet: richWallet(),
  ledger: [craftOk.receipt], rng: seqRng([0.1]),
});
eq('craft already mythic rejected', craftAgain.ok, false);
eq('craft already mythic cost 0', craftAgain.costGold, 0);

// ── 재굴림: 잠금 유지/중복 없음/비용 ───────────────────────────────────────
const reroll = planReroll({
  equipment: mythicEq(), wallet: richWallet(), ledger: [],
  rng: seqRng([0.0, 0.5, 0.0, 0.5, 0.0, 0.5]),
});
eq('reroll ok', reroll.ok, true);
eq('reroll locked preserved',
  JSON.stringify(reroll.nextEquipment.options[0]),
  JSON.stringify({ optionId: 'attack', value: 150, locked: true }));
const rerollIds = reroll.nextEquipment.options.map((o) => o.optionId);
eq('reroll option ids unique', new Set(rerollIds).size, 4);
eq('reroll count incremented', reroll.nextEquipment.rerollCount, 1);
eq('reroll receipt', reroll.receiptId, 'mythiccraft:reroll:sword_001:1');
eq('reroll next revalidates', validateEquipment(reroll.nextEquipment).ok, true);
check('reroll cube deducted',
  reroll.nextWallet.materials.reroll_cube === 100 - 2); // 1 + 잠금 1

const rerollDup = planReroll({
  equipment: mythicEq(), wallet: richWallet(),
  ledger: [reroll.receipt], rng: boomRng,
});
eq('reroll duplicate alreadyApplied', rerollDup.alreadyApplied, true);
eq('reroll duplicate cost 0', rerollDup.costGold, 0);

eq('reroll non-mythic rejected', planReroll({
  equipment: legendaryEq(), wallet: richWallet(), ledger: [], rng: seqRng([0.1]),
}).ok, false);
const allLocked = mythicEq({
  options: mythicEq().options.map((o) => ({ ...o, locked: true })),
});
eq('reroll all locked rejected', planReroll({
  equipment: allLocked, wallet: richWallet(), ledger: [], rng: seqRng([0.1]),
}).ok, false);
// 결정론: 같은 rng 시퀀스 → 같은 결과
const reroll2 = planReroll({
  equipment: mythicEq(), wallet: richWallet(), ledger: [],
  rng: seqRng([0.0, 0.5, 0.0, 0.5, 0.0, 0.5]),
});
eq('reroll deterministic', JSON.stringify(reroll2), JSON.stringify(reroll));

// ── 초월: 성공/유지/하락/보호/상한 ─────────────────────────────────────────
const up = planTranscend({
  equipment: mythicEq(), wallet: richWallet(), ledger: [],
  rng: seqRng([0.1]), useProtection: false,
});
eq('transcend up ok', up.ok, true);
eq('transcend 0->1', up.toStage, 1);
eq('transcend attempts incremented', up.nextEquipment.transcendAttempts, 1);

const stayFail = planTranscend({
  equipment: mythicEq({ transcendStage: 4, transcendAttempts: 4 }),
  wallet: richWallet(), ledger: [], rng: seqRng([0.99]), useProtection: false,
});
eq('transcend fail stage4 stays', stayFail.toStage, 4);
eq('transcend fail stage4 no drop', stayFail.dropped, false);

const dropFail = planTranscend({
  equipment: mythicEq({ transcendStage: 5, transcendAttempts: 5 }),
  wallet: richWallet(), ledger: [], rng: seqRng([0.99]), useProtection: false,
});
eq('transcend fail stage5 drops to 4', dropFail.toStage, 4);
eq('transcend drop flagged', dropFail.dropped, true);

const protectedFail = planTranscend({
  equipment: mythicEq({ transcendStage: 5, transcendAttempts: 5 }),
  wallet: richWallet(), ledger: [], rng: seqRng([0.99]), useProtection: true,
});
eq('protected fail stays 5', protectedFail.toStage, 5);
eq('protection charm consumed',
  protectedFail.nextWallet.materials.protection_charm, 9);
check('protection in material cost',
  protectedFail.materialCost.some((m) => m.materialId === 'protection_charm'));

eq('protection not needed rejected', planTranscend({
  equipment: mythicEq({ transcendStage: 2, transcendAttempts: 2 }),
  wallet: richWallet(), ledger: [], rng: seqRng([0.1]), useProtection: true,
}).ok, false);
eq('transcend at max rejected', planTranscend({
  equipment: mythicEq({ transcendStage: 10, transcendAttempts: 10 }),
  wallet: richWallet(), ledger: [], rng: seqRng([0.1]), useProtection: false,
}).ok, false);
eq('transcend non-mythic rejected', planTranscend({
  equipment: legendaryEq(), wallet: richWallet(), ledger: [],
  rng: seqRng([0.1]), useProtection: false,
}).ok, false);
const transcendDup = planTranscend({
  equipment: mythicEq(), wallet: richWallet(),
  ledger: [up.receipt], rng: boomRng, useProtection: false,
});
eq('transcend duplicate alreadyApplied', transcendDup.alreadyApplied, true);
eq('transcend duplicate cost 0', transcendDup.costGold, 0);

// ── 잔액 부족 / 무효 rng: 비용·지급 0 ──────────────────────────────────────
const poor = planCraft({
  equipment: legendaryEq(),
  wallet: richWallet({ gold: 1 }),
  ledger: [], rng: boomRng, // 잔액 선검사라 rng 미호출이어야 한다
});
eq('insufficient gold rejected', poor.ok, false);
eq('insufficient cost 0', poor.costGold, 0);
eq('insufficient grant null', poor.grant, null);

for (const badRng of [
  null, 42, 'rng', () => NaN, () => 1, () => -0.1, () => Infinity,
  () => '0.5', () => { throw new Error('boom'); },
]) {
  const r = planCraft({
    equipment: legendaryEq(), wallet: richWallet(), ledger: [], rng: badRng,
  });
  eq('invalid rng rejected ' + String(badRng), r.ok, false);
  eq('invalid rng cost 0', r.costGold, 0);
  eq('invalid rng grant null', r.grant, null);
  eq('invalid rng receipt null', r.receipt, null);
}
// 중간에 무효해지는 rng (성공 판정 후 옵션 선택에서 NaN)
const midBad = planCraft({
  equipment: legendaryEq(), wallet: richWallet(), ledger: [],
  rng: seqRng([0.1, NaN]),
});
eq('mid invalid rng rejected', midBad.ok, false);
eq('mid invalid rng cost 0', midBad.costGold, 0);

// ── 외부 receiptId 거부 / 장부 변조 ────────────────────────────────────────
eq('external receiptId in input rejected', planCraft({
  equipment: legendaryEq(), wallet: richWallet(), ledger: [],
  rng: seqRng([0.1]), receiptId: 'mythiccraft:craft:sword_001:1',
}).ok, false);
const eqWithReceipt = legendaryEq();
eqWithReceipt.receiptId = 'x';
eq('external receiptId in equipment rejected', planCraft({
  equipment: eqWithReceipt, wallet: richWallet(), ledger: [], rng: seqRng([0.1]),
}).ok, false);
eq('tampered ledger receipt rejected', planCraft({
  equipment: legendaryEq(), wallet: richWallet(),
  ledger: [{ receiptId: 'mythiccraft:craft:sword_001:9', uid: 'sword_001', action: 'craft', seq: 1 }],
  rng: seqRng([0.1, 0, 0.5]),
}).ok, false);
eq('duplicate ledger receipt rejected', planCraft({
  equipment: legendaryEq(), wallet: richWallet(),
  ledger: [craftOk.receipt, craftOk.receipt], rng: seqRng([0.1]),
}).ok, false);
eq('other ledger entries ignored', planCraft({
  equipment: legendaryEq(), wallet: richWallet(),
  ledger: [{ receiptId: 'rift100f:floor:1:week:2026-W01', floor: 1 }],
  rng: seqRng([0.9]),
}).ok, true);
eq('receiptIdFor canonical', receiptIdFor('reroll', 'sword_001', 3).receiptId,
  'mythiccraft:reroll:sword_001:3');
eq('receiptIdFor bad action', receiptIdFor('sell', 'sword_001', 1).ok, false);

// 장부 1000 선검사: 1001개면 원소 getter 를 실행하지 않고 거부
let ledgerGetterCalls = 0;
const bigLedger = new Array(MYTHIC_CRAFT.LEDGER_MAX + 1).fill({ receiptId: 'other:1' });
Object.defineProperty(bigLedger, '0', {
  enumerable: true,
  get() { ledgerGetterCalls += 1; return { receiptId: 'other:1' }; },
});
eq('ledger over 1000 rejected', planCraft({
  equipment: legendaryEq(), wallet: richWallet(), ledger: bigLedger,
  rng: seqRng([0.1]),
}).ok, false);
eq('ledger precheck getter not executed', ledgerGetterCalls, 0);

// ── 오염 입력 fail-closed ──────────────────────────────────────────────────
// getter (열거/비열거) 미실행
for (const enumerable of [true, false]) {
  let calls = 0;
  const eqObj = legendaryEq();
  Object.defineProperty(eqObj, 'itemLevel', {
    enumerable,
    get() { calls += 1; return 80; },
  });
  eq('getter equipment rejected enumerable=' + enumerable,
    validateEquipment(eqObj).ok, false);
  eq('getter not executed enumerable=' + enumerable, calls, 0);
}
let extraGetterCalls = 0;
const eqExtra = legendaryEq();
Object.defineProperty(eqExtra, 'hidden', {
  enumerable: false,
  get() { extraGetterCalls += 1; return 1; },
});
eq('non-enumerable extra key rejected', validateEquipment(eqExtra).ok, false);
eq('non-enumerable getter not executed', extraGetterCalls, 0);

const eqSymbol = legendaryEq();
eqSymbol[Symbol('x')] = 1;
eq('symbol key rejected', validateEquipment(eqSymbol).ok, false);

const eqCtor = legendaryEq();
Object.defineProperty(eqCtor, 'constructor', { enumerable: true, value: {} });
eq('constructor own key rejected', validateEquipment(eqCtor).ok, false);
const eqProto = JSON.parse(JSON.stringify(legendaryEq()));
Object.defineProperty(eqProto, '__proto__', { enumerable: true, value: {} });
eq('__proto__ own key rejected', validateEquipment(eqProto).ok, false);

const sparseOptions = legendaryEq();
sparseOptions.options = [
  { optionId: 'attack', value: 100, locked: false },
  ,
  { optionId: 'hp', value: 800, locked: false },
];
eq('sparse options rejected', validateEquipment(sparseOptions).ok, false);
const sparseLedger = [];
sparseLedger.length = 2;
eq('sparse ledger rejected', planCraft({
  equipment: legendaryEq(), wallet: richWallet(), ledger: sparseLedger,
  rng: seqRng([0.1]),
}).ok, false);

const missing = legendaryEq();
delete missing.slot;
eq('missing key rejected', validateEquipment(missing).ok, false);
eq('extra key rejected',
  validateEquipment({ ...legendaryEq(), power: 999 }).ok, false);

for (const bad of [1e250, Number.MAX_VALUE, NaN, Infinity, 80.5, '80']) {
  eq('huge/bad itemLevel rejected ' + String(bad),
    validateEquipment(legendaryEq({ itemLevel: bad })).ok, false);
  eq('huge/bad gold rejected ' + String(bad),
    validateWallet(richWallet({ gold: bad })).ok, false);
  eq('huge/bad transcendStage rejected ' + String(bad),
    validateEquipment(mythicEq({ transcendStage: bad })).ok, false);
}
eq('array as equipment rejected', validateEquipment([]).ok, false);
eq('null equipment rejected', validateEquipment(null).ok, false);
eq('class instance equipment rejected',
  validateEquipment(Object.assign(new (class {})(), legendaryEq())).ok, false);

// ── 동결/검증 수준 ─────────────────────────────────────────────────────────
check('outputs frozen',
  Object.isFrozen(craftOk) && Object.isFrozen(craftOk.nextEquipment)
  && Object.isFrozen(craftOk.nextEquipment.options)
  && Object.isFrozen(craftOk.nextWallet) && Object.isFrozen(reroll)
  && Object.isFrozen(listClasses()) && Object.isFrozen(listOptionPool()));
check('VERIFICATION_LEVELS present',
  typeof VERIFICATION_LEVELS.MODULE_QA === 'string'
  && VERIFICATION_LEVELS.MAIN_INTEGRATION === 'not-integrated'
  && VERIFICATION_LEVELS.REAL_DEVICE === 'not-verified');

console.log(`endgame_mythic_craft_v49 QA: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
