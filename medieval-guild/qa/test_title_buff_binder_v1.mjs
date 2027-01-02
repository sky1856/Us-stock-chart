import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODULE_ID,
  MODULE_VERSION,
  BLOCK_META,
  TITLE_PASSIVES,
  bindTitlePassive,
  applyTitlePassive,
  settleTitleCost,
  verifyTitleTableSnapshot,
  TITLE_PASSIVES_SNAPSHOT,
  TITLE_PASSIVES_SNAPSHOT_HASH,
  TITLE_COST_SETTLEMENT_RULE,
} from '../modules/title_buff_binder_v1.js';

const EXPECTED = [
  { id: 'dog_hunter', nameKo: '들개 사냥꾼', stat: 'damage_vs_beasts', value: 0.05, unit: 'pct' },
  { id: 'lantern_lighter', nameKo: '등불을 밝힌 자', stat: 'lantern_vision', value: 0.10, unit: 'pct' },
  { id: 'ash_inn_regular', nameKo: '잿빛 여관의 단골', stat: 'inn_cost', value: -0.10, unit: 'pct' },
  { id: 'in_fathers_name', nameKo: '아버지의 이름으로', stat: 'heirloom_attack', value: 0.03, unit: 'pct' },
  { id: 'wall_guardian', nameKo: '성벽의 수호자', stat: 'wall_durability', value: 0.05, unit: 'pct' },
  { id: 'dawn_knight', nameKo: '여명의 기사', stat: 'holy_damage', value: 0.05, unit: 'pct' },
  { id: 'campfire_friend', nameKo: '모닥불의 벗', stat: 'dog_treasure_range', value: 0.15, unit: 'pct' },
  { id: 'chain_breaker', nameKo: '사슬을 끊은 자', stat: 'all_damage', value: 0.02, unit: 'pct' },
];

function bind(id) {
  return bindTitlePassive({ equippedTitleId: id, unlockedTitleIds: [id] });
}

function apply(id, targetStat, baseValue = 100, context) {
  const input = { equippedTitleId: id, unlockedTitleIds: [id], targetStat, baseValue };
  if (context !== undefined) input.context = context;
  return applyTitlePassive(input);
}

test('메타와 정본 8종 표가 규격대로 얼어 있다', () => {
  assert.equal(MODULE_ID, 'title_buff_binder_v1');
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.deepEqual(BLOCK_META, {
    id: 'title_buff_binder_v1',
    version: '1.1.0',
    kind: 'pure',
    deps: ['act1_rank_titles'],
  });
  assert.deepEqual(TITLE_PASSIVES, EXPECTED);
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(Object.isFrozen(BLOCK_META.deps), true);
  assert.equal(Object.isFrozen(TITLE_PASSIVES), true);
  for (const entry of TITLE_PASSIVES) assert.equal(Object.isFrozen(entry), true);
});

test('8종 전수 bind: passive 투영과 multiplier, applied/verified false', () => {
  for (const expected of EXPECTED) {
    const result = bind(expected.id);
    assert.equal(result.ok, true, expected.id);
    assert.equal(result.equippedTitleId, expected.id);
    assert.deepEqual(result.passive, {
      stat: expected.stat,
      value: expected.value,
      unit: 'pct',
    });
    assert.equal(result.multiplier, 1 + expected.value);
    assert.equal(result.applied, false);
    assert.equal(result.verified, false);
    assert.equal(result.source, 'act1_rank_titles');
  }
  assert.equal(bind('ash_inn_regular').multiplier, 0.9);
  assert.equal(bind('campfire_friend').multiplier, 1.15);
});

test('장착 없음(null)은 passive null, multiplier 1 로 허용', () => {
  const result = bindTitlePassive({ equippedTitleId: null, unlockedTitleIds: [] });
  assert.deepEqual(result, {
    ok: true,
    equippedTitleId: null,
    passive: null,
    multiplier: 1,
    applied: false,
    verified: false,
    source: 'act1_rank_titles',
  });
  const applied = applyTitlePassive({
    equippedTitleId: null,
    unlockedTitleIds: ['dog_hunter'],
    targetStat: 'damage',
    baseValue: 42.5,
    context: { targetKind: 'beast' },
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.applicable, false);
  assert.equal(applied.multiplier, 1);
  assert.equal(applied.computedValue, 42.5);
});

test('미해금 장착과 미등록 칭호는 fail-closed', () => {
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: 'dawn_knight', unlockedTitleIds: ['dog_hunter'] }),
    { ok: false, reason: 'title-not-unlocked' },
  );
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: 'dawn_knight', unlockedTitleIds: [] }),
    { ok: false, reason: 'title-not-unlocked' },
  );
  assert.deepEqual(bind('no_such_title'), { ok: false, reason: 'unknown-title' });
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: null, unlockedTitleIds: ['no_such_title'] }),
    { ok: false, reason: 'unknown-title' },
  );
  assert.deepEqual(
    applyTitlePassive({
      equippedTitleId: 'chain_breaker',
      unlockedTitleIds: [],
      targetStat: 'damage',
      baseValue: 10,
    }),
    { ok: false, reason: 'title-not-unlocked' },
  );
});

test('중복 unlocked, sparse 배열, 추가/누락 키 거부', () => {
  assert.deepEqual(
    bindTitlePassive({
      equippedTitleId: 'dog_hunter',
      unlockedTitleIds: ['dog_hunter', 'dog_hunter'],
    }),
    { ok: false, reason: 'duplicate-unlocked-title' },
  );
  const sparse = new Array(2);
  sparse[0] = 'dog_hunter';
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: 'dog_hunter', unlockedTitleIds: sparse }),
    { ok: false, reason: 'invalid-input' },
  );
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: null, unlockedTitleIds: [], extra: 1 }),
    { ok: false, reason: 'invalid-input' },
  );
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: null }),
    { ok: false, reason: 'invalid-input' },
  );
  assert.deepEqual(bindTitlePassive(null), { ok: false, reason: 'invalid-input' });
  assert.deepEqual(bindTitlePassive([]), { ok: false, reason: 'invalid-input' });
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: 7, unlockedTitleIds: [] }),
    { ok: false, reason: 'invalid-input' },
  );
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: '', unlockedTitleIds: [] }),
    { ok: false, reason: 'invalid-input' },
  );
  const withSymbol = { equippedTitleId: null, unlockedTitleIds: [] };
  withSymbol[Symbol('x')] = 1;
  assert.deepEqual(bindTitlePassive(withSymbol), { ok: false, reason: 'invalid-input' });
});

test('getter 는 실행하지 않고 거부한다 (호출 0회)', () => {
  let calls = 0;
  const input = { unlockedTitleIds: ['dog_hunter'] };
  Object.defineProperty(input, 'equippedTitleId', {
    enumerable: true,
    get() {
      calls += 1;
      throw new Error('getter must not run');
    },
  });
  assert.deepEqual(bindTitlePassive(input), { ok: false, reason: 'invalid-input' });
  assert.equal(calls, 0);

  let elementCalls = 0;
  const unlocked = [];
  Object.defineProperty(unlocked, '0', {
    enumerable: true,
    get() {
      elementCalls += 1;
      throw new Error('element getter must not run');
    },
  });
  unlocked.length = 1;
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: null, unlockedTitleIds: unlocked }),
    { ok: false, reason: 'invalid-input' },
  );
  assert.equal(elementCalls, 0);

  let contextCalls = 0;
  const context = {};
  Object.defineProperty(context, 'targetKind', {
    enumerable: true,
    get() {
      contextCalls += 1;
      throw new Error('context getter must not run');
    },
  });
  assert.deepEqual(
    apply('dog_hunter', 'damage', 100, context),
    { ok: false, reason: 'invalid-context' },
  );
  assert.equal(contextCalls, 0);
});

test('Proxy 트랩이 던져도 fail-closed 로 거부한다', () => {
  const throwingObject = new Proxy({}, {
    getPrototypeOf() {
      throw new Error('trap');
    },
  });
  assert.deepEqual(bindTitlePassive(throwingObject), { ok: false, reason: 'invalid-input' });

  const throwingArray = new Proxy(['dog_hunter'], {
    getPrototypeOf() {
      throw new Error('trap');
    },
  });
  assert.deepEqual(
    bindTitlePassive({ equippedTitleId: 'dog_hunter', unlockedTitleIds: throwingArray }),
    { ok: false, reason: 'invalid-input' },
  );

  const throwingContext = new Proxy({}, {
    getPrototypeOf() {
      throw new Error('trap');
    },
  });
  assert.deepEqual(
    apply('dog_hunter', 'damage', 100, throwingContext),
    { ok: false, reason: 'invalid-context' },
  );
});

test('damage_vs_beasts: 야수 대상 damage 에만 적용', () => {
  const beast = apply('dog_hunter', 'damage', 200, { targetKind: 'beast' });
  assert.equal(beast.applicable, true);
  assert.equal(beast.multiplier, 1.05);
  assert.equal(beast.computedValue, 210);

  for (const context of [{ targetKind: 'humanoid' }, { targetKind: 'undead' }, {}, undefined]) {
    const result = apply('dog_hunter', 'damage', 200, context);
    assert.equal(result.ok, true);
    assert.equal(result.applicable, false);
    assert.equal(result.multiplier, 1);
    assert.equal(result.computedValue, 200);
  }
  const wrongStat = apply('dog_hunter', 'attack', 200, { targetKind: 'beast' });
  assert.equal(wrongStat.applicable, false);
  assert.equal(wrongStat.computedValue, 200);
});

test('lantern_vision / wall_durability / holy_damage / dog_treasure_range: 같은 이름 스탯만', () => {
  assert.equal(apply('lantern_lighter', 'lantern_vision', 10).computedValue, 11);
  assert.equal(apply('lantern_lighter', 'vision', 10).applicable, false);
  assert.equal(apply('wall_guardian', 'wall_durability', 100).computedValue, 105);
  assert.equal(apply('wall_guardian', 'damage', 100).applicable, false);
  assert.equal(apply('dawn_knight', 'holy_damage', 100).computedValue, 105);
  assert.equal(apply('dawn_knight', 'damage', 100).applicable, false);
  assert.equal(apply('campfire_friend', 'dog_treasure_range', 20).computedValue, 23);
  assert.equal(apply('campfire_friend', 'treasure_range', 20).applicable, false);
});

test('inn_cost: 여관 휴식·소문 비용에 -10%, 소수 은화 보존(반올림 금지)', () => {
  const rest = apply('ash_inn_regular', 'inn_cost', 100);
  assert.equal(rest.applicable, true);
  assert.equal(rest.multiplier, 0.9);
  assert.equal(rest.computedValue, 90);
  assert.equal(apply('ash_inn_regular', 'rumor_cost', 50).computedValue, 45);
  assert.equal(apply('ash_inn_regular', 'shop_cost', 50).applicable, false);

  const base = 319.1210666666667;
  const decimal = apply('ash_inn_regular', 'inn_cost', base);
  assert.equal(decimal.computedValue, base * 0.9);
  assert.ok(Math.abs(decimal.computedValue - 287.20896) < 1e-9);
  assert.equal(Number.isInteger(decimal.computedValue), false);
});

test('heirloom_attack: 직접 스탯 또는 가보 무기 attack 에만', () => {
  assert.equal(apply('in_fathers_name', 'heirloom_attack', 100).computedValue, 103);
  const heirloomWeapon = apply('in_fathers_name', 'attack', 100, { weaponKind: 'heirloom' });
  assert.equal(heirloomWeapon.applicable, true);
  assert.equal(heirloomWeapon.computedValue, 103);
  for (const context of [{ weaponKind: 'sword' }, {}, undefined]) {
    const result = apply('in_fathers_name', 'attack', 100, context);
    assert.equal(result.applicable, false);
    assert.equal(result.computedValue, 100);
  }
});

test('all_damage: damage 와 holy_damage 에 +2%, 그 외 미적용', () => {
  assert.equal(apply('chain_breaker', 'damage', 100).computedValue, 102);
  assert.equal(apply('chain_breaker', 'holy_damage', 100).computedValue, 102);
  for (const stat of ['attack', 'lantern_vision', 'inn_cost', 'unknown_stat']) {
    const result = apply('chain_breaker', stat, 100);
    assert.equal(result.ok, true, stat);
    assert.equal(result.applicable, false, stat);
    assert.equal(result.multiplier, 1);
    assert.equal(result.computedValue, 100);
    assert.equal(result.applied, false);
    assert.equal(result.verified, false);
  }
});

test('baseValue 경계: 0 과 1e9 허용, 음수/NaN/무한/상한 초과/문자열 거부', () => {
  assert.equal(apply('chain_breaker', 'damage', 0).computedValue, 0);
  const max = apply('chain_breaker', 'damage', 1e9);
  assert.equal(max.ok, true);
  assert.equal(max.computedValue, 1e9 * 1.02);
  for (const bad of [-1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, 1e9 + 1, '100', null]) {
    assert.deepEqual(
      apply('chain_breaker', 'damage', bad),
      { ok: false, reason: 'invalid-base-value' },
      String(bad),
    );
  }
});

test('context enum 밖 값과 추가 키는 거부, context 생략/null 허용', () => {
  assert.deepEqual(
    apply('dog_hunter', 'damage', 100, { targetKind: 'dragon' }),
    { ok: false, reason: 'invalid-context' },
  );
  assert.deepEqual(
    apply('in_fathers_name', 'attack', 100, { weaponKind: 'gun' }),
    { ok: false, reason: 'invalid-context' },
  );
  assert.deepEqual(
    apply('dog_hunter', 'damage', 100, { targetKind: 'beast', extra: true }),
    { ok: false, reason: 'invalid-context' },
  );
  assert.deepEqual(
    apply('dog_hunter', 'damage', 100, 'beast'),
    { ok: false, reason: 'invalid-context' },
  );
  assert.equal(apply('lantern_lighter', 'lantern_vision', 10, null).ok, true);
  assert.equal(apply('lantern_lighter', 'lantern_vision', 10).ok, true);
});

test('targetStat 형태 검증', () => {
  for (const bad of ['', 'Damage', 'damage!', 42, null]) {
    assert.deepEqual(
      apply('chain_breaker', bad, 100),
      { ok: false, reason: 'invalid-input' },
      String(bad),
    );
  }
});

test('입력 무변형, 반환 deep-freeze', () => {
  const unlockedTitleIds = ['dog_hunter', 'dawn_knight'];
  const context = { targetKind: 'beast' };
  const input = {
    equippedTitleId: 'dog_hunter',
    unlockedTitleIds,
    targetStat: 'damage',
    baseValue: 200,
    context,
  };
  const before = JSON.stringify(input);
  const result = applyTitlePassive(input);
  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(unlockedTitleIds, ['dog_hunter', 'dawn_knight']);
  assert.equal(Object.isFrozen(input), false);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.passive), true);
  assert.throws(() => {
    result.multiplier = 99;
  }, TypeError);
  assert.throws(() => {
    result.passive.value = 99;
  }, TypeError);

  const bound = bind('dawn_knight');
  assert.equal(Object.isFrozen(bound), true);
  assert.equal(Object.isFrozen(bound.passive), true);
  const failure = bind('no_such_title');
  assert.equal(Object.isFrozen(failure), true);
});

test('정수 정산: 여관 base 1 -> 투영 0.9 -> ceil 정산 1 (최소 비용)', () => {
  assert.deepEqual(TITLE_COST_SETTLEMENT_RULE, {
    rounding: 'ceil',
    currencyUnit: 'silver',
    minimumCost: 1,
    zeroBaseCost: 0,
    targetStats: ['inn_cost', 'rumor_cost'],
    baseKind: 'canonical-pre-title',
    compounding: 'forbidden',
    idempotency: 'settlementId-receipt',
    example: { canonicalBaseValue: 1, computedValue: 0.9, settledValue: 1 },
  });
  const settle = (canonicalBaseValue, settlementId = `inn:${canonicalBaseValue}`) =>
    settleTitleCost({
      equippedTitleId: 'ash_inn_regular',
      unlockedTitleIds: ['ash_inn_regular'],
      targetStat: 'inn_cost',
      canonicalBaseStat: 'inn_cost',
      canonicalBaseValue,
      settlementId,
    });
  const one = settle(1);
  assert.equal(one.ok, true);
  assert.equal(one.computedValue, 0.9);
  assert.equal(one.settledValue, 1); // floor/반올림 무료 방지, 할인 소멸 명시
  assert.equal(one.discountValue, 0);
  assert.equal(one.rounding, 'ceil');
  assert.equal(one.minimumCost, 1);
  assert.equal(one.applied, false);
  assert.equal(one.verified, false);
  assert.equal(settle(0).settledValue, 0);
  assert.equal(settle(10).settledValue, 9);
  assert.equal(settle(11).settledValue, 10); // ceil(9.9)
  assert.equal(settle(100).settledValue, 90); // 부동소수 오차로 91 아님
  // apply 투영에도 정산 미리보기, 비비용 스탯은 null
  assert.deepEqual(apply('ash_inn_regular', 'inn_cost', 1).costSettlement, {
    rounding: 'ceil', minimumCost: 1, settledValue: 1,
  });
  assert.equal(apply('chain_breaker', 'damage', 100).costSettlement, null);
});

test('정산 영수증: 동일 해금·장착 재진입은 duplicate, 복리/변조 거부', () => {
  const input = {
    equippedTitleId: 'ash_inn_regular',
    unlockedTitleIds: ['ash_inn_regular', 'dog_hunter'],
    targetStat: 'rumor_cost',
    canonicalBaseStat: 'rumor_cost',
    canonicalBaseValue: 50,
    settlementId: 'rumor:day8:1',
  };
  const first = settleTitleCost(input);
  assert.equal(first.ok, true);
  assert.equal(first.settledValue, 45);
  assert.equal(first.duplicate, false);
  assert.equal(first.compoundingPrevented, true);
  assert.deepEqual(first.receipt.unlockedTitleIds, ['ash_inn_regular', 'dog_hunter']);
  assert.equal(Object.isFrozen(first.receipt), true);

  // 저장한 영수증으로 재진입: 다시 곱하지 않고 같은 값 (45*0.9 아님)
  const reentry = settleTitleCost({ ...input, priorReceipt: first.receipt });
  assert.equal(reentry.ok, true);
  assert.equal(reentry.duplicate, true);
  assert.equal(reentry.settledValue, 45);
  assert.deepEqual(reentry.receipt, first.receipt);

  // 다른 settlementId 의 priorReceipt = 이미 정산된 건 재사용 거부
  assert.deepEqual(
    settleTitleCost({ ...input, settlementId: 'rumor:day8:2', priorReceipt: first.receipt }),
    { ok: false, reason: 'already-settled' },
  );
  // 같은 id 인데 base/장착/정산값이 다르면 conflict
  assert.deepEqual(
    settleTitleCost({ ...input, canonicalBaseValue: 45, priorReceipt: first.receipt }),
    { ok: false, reason: 'receipt-conflict' },
  );
  assert.deepEqual(
    settleTitleCost({
      ...input,
      equippedTitleId: 'dog_hunter',
      priorReceipt: first.receipt,
    }),
    { ok: false, reason: 'receipt-conflict' },
  );
  assert.deepEqual(
    settleTitleCost({
      ...input,
      priorReceipt: { ...first.receipt, settledValue: 40 },
    }),
    { ok: false, reason: 'receipt-conflict' },
  );
});

test('정산 입력 검증: canonical 연결/정수 base/비용 스탯만', () => {
  const base = {
    equippedTitleId: 'ash_inn_regular',
    unlockedTitleIds: ['ash_inn_regular'],
    targetStat: 'inn_cost',
    canonicalBaseStat: 'inn_cost',
    canonicalBaseValue: 10,
    settlementId: 'inn:x',
  };
  assert.deepEqual(
    settleTitleCost({ ...base, canonicalBaseStat: 'rumor_cost' }),
    { ok: false, reason: 'canonical-base-stat-mismatch' },
  );
  assert.deepEqual(
    settleTitleCost({ ...base, targetStat: 'damage', canonicalBaseStat: 'damage' }),
    { ok: false, reason: 'settlement-target-not-cost' },
  );
  for (const bad of [0.9, -1, Number.NaN, '10', 1e9 + 1]) {
    assert.deepEqual(
      settleTitleCost({ ...base, canonicalBaseValue: bad }),
      { ok: false, reason: 'invalid-canonical-base-value' },
      String(bad),
    );
  }
  assert.deepEqual(
    settleTitleCost({ ...base, settlementId: '' }),
    { ok: false, reason: 'invalid-settlement-id' },
  );
  assert.deepEqual(
    settleTitleCost({ ...base, equippedTitleId: 'dawn_knight' }),
    { ok: false, reason: 'title-not-unlocked' },
  );
});

test('#770 표 스냅샷/해시 고정 (외부 파일 자동 대조 아님)', () => {
  assert.equal(TITLE_PASSIVES_SNAPSHOT, JSON.stringify(EXPECTED));
  assert.equal(TITLE_PASSIVES_SNAPSHOT_HASH, 'fnv1a32:d95db96b');
  const result = verifyTitleTableSnapshot();
  assert.equal(result.ok, true);
  assert.equal(result.hash, 'fnv1a32:d95db96b');
  assert.equal(result.snapshotMatches, true);
  assert.equal(result.entryCount, 8);
  assert.equal(result.source.externalFileChecked, false);
  assert.equal(result.applied, false);
  assert.equal(result.verified, false);
});
