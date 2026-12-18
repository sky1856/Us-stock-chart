// mythic_aspects 순수 엔진 QA. 실행: node --test medieval-guild/qa/rpg_mythic_aspects_test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createMythicAspectState,
  parseMythicAspectState,
  extractAspect,
  imprintAspect,
  MYTHIC_ASPECT_DESCRIPTOR,
} from '../src/rpg/mythic_aspects.js';

function baseState(overrides = {}) {
  const created = createMythicAspectState({
    silver: '100.500',
    materials: [{ materialId: 'aspect-shard', quantity: 10 }],
    equipment: [
      {
        id: 'sword-1', name: '전설 검', slot: 'weapon', locked: false, equipped: false,
        aspect: { aspectId: 'storm', value: '37.5', min: '20.0', max: '50.0' },
      },
      { id: 'armor-1', name: '갑옷', slot: 'armor', aspect: null },
    ],
    ...overrides,
  });
  assert.equal(created.ok, true);
  return created.state;
}

function extractedState() {
  const result = extractAspect(baseState(), { requestId: 'ex-1', equipmentId: 'sword-1' });
  assert.equal(result.ok, true);
  return result.state;
}

test('descriptor가 연결 형태를 명시한다', () => {
  assert.equal(MYTHIC_ASPECT_DESCRIPTOR.module, 'mythic_aspects');
  assert.deepEqual([...MYTHIC_ASPECT_DESCRIPTOR.operations], ['extract', 'imprint']);
});

test('createMythicAspectState 기본값과 초기값', () => {
  const empty = createMythicAspectState();
  assert.equal(empty.ok, true);
  assert.deepEqual(empty.state, {
    version: 1, silver: '0', materials: [], equipment: [], codex: [], processedRequests: [],
  });
  const state = baseState();
  assert.equal(state.silver, '100.500');
  assert.equal(state.equipment[0].name, '전설 검'); // 호스트 필드 보존
});

test('추출 성공: 원본 소모 + 도감 저장 + 비용 차감이 한 번에, 소수 은화 보존', () => {
  const state = baseState();
  const before = structuredClone(state);
  const result = extractAspect(state, { requestId: 'ex-1', equipmentId: 'sword-1' });
  assert.equal(result.ok, true);
  assert.equal(result.duplicate, false);
  assert.deepEqual(state, before); // 입력 무변경
  assert.equal(result.state.equipment.some((e) => e.id === 'sword-1'), false);
  assert.equal(result.state.silver, '88.000'); // 100.500 - 12.50, scale 보존·반올림 없음
  assert.deepEqual(result.state.materials, [{ materialId: 'aspect-shard', quantity: 8 }]);
  assert.deepEqual(result.state.codex, [{
    aspectId: 'storm', min: '20.0', max: '50.0', bestValue: '37.5', storedValues: ['37.5'],
  }]);
  assert.equal(result.outcome.charges, 1);
  assert.equal(JSON.parse(JSON.stringify(result.state)).silver, '88.000'); // JSON 직렬화 가능
});

test('긴 소수 은화도 BigInt로 정확히 차감된다', () => {
  const state = baseState({ silver: '1.000000000000000001' });
  const result = extractAspect(state, {
    requestId: 'ex-dec', equipmentId: 'sword-1',
    cost: { silver: '0.000000000000000001', materials: [] },
  });
  assert.equal(result.ok, true);
  assert.equal(result.state.silver, '1.000000000000000000');
});

test('잠금 장비 추출 거부, 상태 그대로', () => {
  const state = baseState();
  state.equipment[0].locked = true;
  const result = extractAspect(state, { requestId: 'ex-lock', equipmentId: 'sword-1' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'EQUIPMENT_LOCKED');
  assert.equal(result.state, state);
});

test('장착 장비 추출 거부, 상태 그대로', () => {
  const state = baseState();
  state.equipment[0].equipped = true;
  const result = extractAspect(state, { requestId: 'ex-eq', equipmentId: 'sword-1' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'EQUIPMENT_EQUIPPED');
  assert.equal(result.state, state);
});

test('위상 없는 장비 / 없는 장비 추출 거부', () => {
  const state = baseState();
  assert.equal(extractAspect(state, { requestId: 'a', equipmentId: 'armor-1' }).code, 'NO_ASPECT');
  assert.equal(extractAspect(state, { requestId: 'b', equipmentId: 'ghost' }).code, 'EQUIPMENT_NOT_FOUND');
});

test('은화 부족 시 장비·은화·재료 모두 그대로 (원자 거부)', () => {
  const state = baseState({ silver: '12.49' });
  const before = structuredClone(state);
  const result = extractAspect(state, { requestId: 'ex-poor', equipmentId: 'sword-1' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'INSUFFICIENT_SILVER');
  assert.deepEqual(result.state, before);
});

test('재료 부족 시 원자 거부', () => {
  const state = baseState({ materials: [{ materialId: 'aspect-shard', quantity: 1 }] });
  const result = extractAspect(state, { requestId: 'ex-mat', equipmentId: 'sword-1' });
  assert.equal(result.code, 'INSUFFICIENT_MATERIAL');
  assert.equal(result.state, state);
});

test('같은 위상 재추출: 횟수 누적, bestValue는 최고 수치 유지', () => {
  let state = extractedState();
  const weaker = createMythicAspectState({
    ...state,
    equipment: [...state.equipment, {
      id: 'sword-2', aspect: { aspectId: 'storm', value: '25.0', min: '20.0', max: '50.0' },
    }],
  }).state;
  const result = extractAspect(weaker, { requestId: 'ex-2', equipmentId: 'sword-2' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.codex[0].storedValues, ['37.5', '25.0']);
  assert.equal(result.state.codex[0].bestValue, '37.5');
  state = result.state;
  assert.equal(state.codex[0].storedValues.length, 2);
});

test('도감 범위와 다른 범위 추출 거부 (범위 보존)', () => {
  const state = extractedState();
  const withOther = createMythicAspectState({
    ...state,
    equipment: [...state.equipment, {
      id: 'sword-3', aspect: { aspectId: 'storm', value: '60', min: '20', max: '80' },
    }],
  }).state;
  const result = extractAspect(withOther, { requestId: 'ex-range', equipmentId: 'sword-3' });
  assert.equal(result.code, 'ASPECT_RANGE_MISMATCH');
  assert.equal(result.state, withOther);
});

test('각인 성공(preserve): 저장 최고 수치 적용, 횟수 소모, 비용 차감', () => {
  const state = extractedState(); // silver 88.000, shard 8, charges ['37.5']
  const before = structuredClone(state);
  const result = imprintAspect(state, { requestId: 'im-1', equipmentId: 'armor-1', aspectId: 'storm' });
  assert.equal(result.ok, true);
  assert.deepEqual(state, before);
  const armor = result.state.equipment.find((e) => e.id === 'armor-1');
  assert.deepEqual(armor.aspect, { aspectId: 'storm', value: '37.5', min: '20.0', max: '50.0' });
  assert.equal(armor.name, '갑옷');
  assert.deepEqual(result.state.codex[0].storedValues, []); // 횟수 소모, 도감 기록은 남음
  assert.equal(result.state.codex[0].bestValue, '37.5');
  assert.equal(result.state.silver, '67.750'); // 88.000 - 20.25
  assert.deepEqual(result.state.materials, [{ materialId: 'aspect-shard', quantity: 5 }]);
});

test('횟수 소진 후 각인 거부, 도감에 없는 위상 거부', () => {
  const state = imprintAspect(extractedState(), {
    requestId: 'im-1', equipmentId: 'armor-1', aspectId: 'storm',
  }).state;
  assert.equal(
    imprintAspect(state, { requestId: 'im-2', equipmentId: 'armor-1', aspectId: 'storm', overwrite: true }).code,
    'NO_STORED_ASPECT',
  );
  assert.equal(
    imprintAspect(state, { requestId: 'im-3', equipmentId: 'armor-1', aspectId: 'frost', overwrite: true }).code,
    'ASPECT_NOT_IN_CODEX',
  );
});

test('기존 위상 덮어쓰기는 overwrite 확인 필요, 확인 시 교체되고 기존 위상 소멸', () => {
  let state = extractedState();
  state = createMythicAspectState({
    ...state,
    equipment: [...state.equipment, {
      id: 'helm-1', aspect: { aspectId: 'frost', value: '5', min: '1', max: '10' },
    }],
  }).state;
  const denied = imprintAspect(state, { requestId: 'im-ow', equipmentId: 'helm-1', aspectId: 'storm' });
  assert.equal(denied.code, 'OVERWRITE_NOT_CONFIRMED');
  assert.equal(denied.state, state);
  const done = imprintAspect(state, {
    requestId: 'im-ow2', equipmentId: 'helm-1', aspectId: 'storm', overwrite: true,
  });
  assert.equal(done.ok, true);
  assert.equal(done.outcome.overwrittenAspectId, 'frost');
  assert.equal(done.state.equipment.find((e) => e.id === 'helm-1').aspect.aspectId, 'storm');
  assert.equal(done.state.codex.some((c) => c.aspectId === 'frost'), false); // 반환되지 않음
});

test('잠금 장비 각인 거부 / 장착 장비 각인은 허용(추출만 금지)', () => {
  const state = extractedState();
  const locked = structuredClone(state);
  locked.equipment[0].locked = true;
  assert.equal(
    imprintAspect(locked, { requestId: 'im-lock', equipmentId: 'armor-1', aspectId: 'storm' }).code,
    'EQUIPMENT_LOCKED',
  );
  const equipped = structuredClone(state);
  equipped.equipment[0].equipped = true;
  assert.equal(
    imprintAspect(equipped, { requestId: 'im-eq', equipmentId: 'armor-1', aspectId: 'storm' }).ok,
    true,
  );
});

test('각인 비용 부족 시 횟수·장비·은화 그대로', () => {
  const state = extractedState();
  state.silver = '1';
  const before = structuredClone(state);
  const result = imprintAspect(state, { requestId: 'im-poor', equipmentId: 'armor-1', aspectId: 'storm' });
  assert.equal(result.code, 'INSUFFICIENT_SILVER');
  assert.deepEqual(result.state, before);
});

test('reroll: 주입 RNG 함수로 [min,max] 격자에서 뽑는다', () => {
  const state = extractedState();
  const result = imprintAspect(
    state,
    { requestId: 'im-roll', equipmentId: 'armor-1', aspectId: 'storm', valueMode: 'reroll' },
    () => 0.5,
  );
  assert.equal(result.ok, true);
  // 20.0..50.0, scale 1, 301칸, floor(0.5*301)=150 → 35.0
  assert.equal(result.outcome.appliedValue, '35.0');
});

test('reroll: { next() } 형태 RNG, 경계값 0과 1 직전', () => {
  const low = imprintAspect(
    extractedState(),
    { requestId: 'im-lo', equipmentId: 'armor-1', aspectId: 'storm', valueMode: 'reroll' },
    { next: () => 0 },
  );
  assert.equal(low.outcome.appliedValue, '20.0');
  const high = imprintAspect(
    extractedState(),
    { requestId: 'im-hi', equipmentId: 'armor-1', aspectId: 'storm', valueMode: 'reroll' },
    { next: () => 0.999999 },
  );
  assert.equal(high.outcome.appliedValue, '50.0');
});

test('reroll RNG 없음/무효 출력/예외는 원자 거부', () => {
  const state = extractedState();
  const req = { requestId: 'im-rng', equipmentId: 'armor-1', aspectId: 'storm', valueMode: 'reroll' };
  assert.equal(imprintAspect(state, req).code, 'RNG_REQUIRED');
  for (const bad of [() => 1, () => -0.1, () => NaN, () => Infinity, () => '0.5', () => { throw new Error('x'); }]) {
    const result = imprintAspect(state, req, bad);
    assert.equal(result.ok, false);
    assert.equal(result.code, 'INVALID_RNG');
    assert.equal(result.state, state); // 횟수·비용 소모 없음
  }
  assert.equal(imprintAspect(state, { ...req, valueMode: 'preserve' }, 42).code, 'INVALID_RNG');
  assert.equal(extractAspect(baseState(), { requestId: 'ex-rng', equipmentId: 'sword-1' }, {}).code, 'INVALID_RNG');
});

test('같은 requestId 같은 payload 재전송은 멱등 (이중 차감/이중 소모 없음)', () => {
  const first = extractAspect(baseState(), { requestId: 'ex-1', equipmentId: 'sword-1' });
  const again = extractAspect(first.state, { requestId: 'ex-1', equipmentId: 'sword-1' });
  assert.equal(again.ok, true);
  assert.equal(again.duplicate, true);
  assert.equal(again.state, first.state);
  assert.deepEqual(again.outcome, first.outcome);

  const imprinted = imprintAspect(first.state, { requestId: 'im-1', equipmentId: 'armor-1', aspectId: 'storm' });
  const imAgain = imprintAspect(imprinted.state, { requestId: 'im-1', equipmentId: 'armor-1', aspectId: 'storm' });
  assert.equal(imAgain.duplicate, true);
  assert.equal(imAgain.state.silver, imprinted.state.silver);
});

test('의미상 같은 payload(기본값 명시/비용 표기 차이)도 멱등으로 본다', () => {
  const first = imprintAspect(extractedState(), { requestId: 'im-1', equipmentId: 'armor-1', aspectId: 'storm' });
  const again = imprintAspect(first.state, {
    requestId: 'im-1', equipmentId: 'armor-1', aspectId: 'storm',
    overwrite: false, valueMode: 'preserve',
    cost: { silver: '20.250', materials: [{ materialId: 'aspect-shard', quantity: 3 }] },
  });
  assert.equal(again.duplicate, true);
});

test('같은 requestId 다른 payload는 충돌 거부', () => {
  const first = extractAspect(baseState(), { requestId: 'dup', equipmentId: 'sword-1' });
  const conflict = extractAspect(first.state, { requestId: 'dup', equipmentId: 'armor-1' });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'REQUEST_ID_CONFLICT');
  assert.equal(conflict.state, first.state);
  const crossOp = imprintAspect(first.state, { requestId: 'dup', equipmentId: 'armor-1', aspectId: 'storm' });
  assert.equal(crossOp.code, 'REQUEST_ID_CONFLICT');
});

test('JSON 재로드 후에도 멱등 유지, parseMythicAspectState 검증', () => {
  const first = extractAspect(baseState(), { requestId: 'ex-1', equipmentId: 'sword-1' });
  const reloaded = parseMythicAspectState(JSON.stringify(first.state));
  assert.equal(reloaded.ok, true);
  const again = extractAspect(reloaded.state, { requestId: 'ex-1', equipmentId: 'sword-1' });
  assert.equal(again.duplicate, true);
  assert.equal(parseMythicAspectState('{broken').ok, false);
  assert.equal(parseMythicAspectState('{"version":2}').ok, false);
  assert.equal(parseMythicAspectState(42).ok, false);
});

test('실패한 요청은 기록되지 않아 조건을 고쳐 재시도할 수 있다', () => {
  const poor = baseState({ silver: '1' });
  assert.equal(extractAspect(poor, { requestId: 'retry', equipmentId: 'sword-1' }).ok, false);
  const rich = baseState();
  assert.equal(extractAspect(rich, { requestId: 'retry', equipmentId: 'sword-1' }).ok, true);
});

test('__proto__ 등 ID 값은 안전하게 동작하고 오염이 없다', () => {
  const state = createMythicAspectState({
    silver: '100',
    materials: [{ materialId: '__proto__', quantity: 5 }],
    equipment: [
      { id: 'constructor', aspect: { aspectId: '__proto__', value: '3', min: '1', max: '9' } },
      { id: 'prototype', aspect: null },
    ],
  }).state;
  const extracted = extractAspect(state, {
    requestId: '__proto__', equipmentId: 'constructor',
    cost: { silver: '1.5', materials: [{ materialId: '__proto__', quantity: 2 }] },
  });
  assert.equal(extracted.ok, true);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  const imprinted = imprintAspect(extracted.state, {
    requestId: 'im-proto', equipmentId: 'prototype', aspectId: '__proto__',
    cost: { silver: '0', materials: [] },
  });
  assert.equal(imprinted.ok, true);
  assert.equal(imprinted.state.equipment[0].aspect.value, '3');
  assert.equal(JSON.parse(JSON.stringify(imprinted.state)).codex[0].aspectId, '__proto__');
});

test('오염 입력은 예외 없이 거부된다', () => {
  const cyclic = baseState();
  cyclic.equipment[0].self = cyclic.equipment[0];
  assert.equal(extractAspect(cyclic, { requestId: 'x', equipmentId: 'sword-1' }).code, 'INVALID_STATE');

  const withGetter = baseState();
  Object.defineProperty(withGetter, 'silver', { enumerable: true, get: () => '999' });
  assert.equal(extractAspect(withGetter, { requestId: 'x', equipmentId: 'sword-1' }).code, 'INVALID_STATE');

  const protoKey = JSON.parse(JSON.stringify(baseState()));
  protoKey.equipment[0] = JSON.parse('{"id":"sword-1","__proto__":{"polluted":1},"aspect":null}');
  assert.equal(extractAspect(protoKey, { requestId: 'x', equipmentId: 'sword-1' }).code, 'INVALID_STATE');
  assert.equal({}.polluted, undefined);

  const nanState = baseState();
  nanState.equipment[0].stats = { power: NaN };
  assert.equal(extractAspect(nanState, { requestId: 'x', equipmentId: 'sword-1' }).code, 'INVALID_STATE');

  class Fake { constructor() { this.id = 'sword-1'; } }
  const classState = baseState();
  classState.equipment[0] = new Fake();
  assert.equal(extractAspect(classState, { requestId: 'x', equipmentId: 'sword-1' }).code, 'INVALID_STATE');

  assert.equal(extractAspect(null, { requestId: 'x', equipmentId: 'y' }).code, 'INVALID_STATE');
  assert.equal(extractAspect(baseState(), null).code, 'INVALID_REQUEST');
  assert.equal(extractAspect(baseState(), { requestId: 'x', equipmentId: 'sword-1', extra: 1 }).code, 'INVALID_REQUEST');
  assert.equal(createMythicAspectState({ silver: '-5' }).ok, false);
  assert.equal(createMythicAspectState({ silver: 100 }).ok, false); // 은화는 십진 문자열만
});

test('스키마 위반 상태 거부: 중복 ID, 범위 밖 수치, 음수 재료', () => {
  assert.equal(createMythicAspectState({
    equipment: [{ id: 'a', aspect: null }, { id: 'a', aspect: null }],
  }).ok, false);
  assert.equal(createMythicAspectState({
    equipment: [{ id: 'a', aspect: { aspectId: 's', value: '99', min: '1', max: '10' } }],
  }).ok, false);
  assert.equal(createMythicAspectState({
    materials: [{ materialId: 'm', quantity: -1 }],
  }).ok, false);
  assert.equal(createMythicAspectState({
    materials: [{ materialId: 'm', quantity: 1.5 }],
  }).ok, false);
  assert.equal(createMythicAspectState({
    codex: [{ aspectId: 's', min: '1', max: '10', bestValue: '5', storedValues: ['7'] }],
  }).ok, false); // bestValue < 저장값
});

test('비용 0 / 재료 소진 시 항목 제거', () => {
  const state = baseState({ materials: [{ materialId: 'aspect-shard', quantity: 2 }] });
  const result = extractAspect(state, { requestId: 'ex-zero', equipmentId: 'sword-1' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.materials, []);
  const free = imprintAspect(result.state, {
    requestId: 'im-free', equipmentId: 'armor-1', aspectId: 'storm',
    cost: { silver: '0', materials: [] },
  });
  assert.equal(free.ok, true);
  assert.equal(free.state.silver, result.state.silver);
});

test('음수 범위 위상도 추출/각인/reroll 가능', () => {
  const state = createMythicAspectState({
    silver: '100',
    materials: [{ materialId: 'aspect-shard', quantity: 10 }],
    equipment: [
      { id: 'cursed', aspect: { aspectId: 'curse', value: '-2.5', min: '-5.0', max: '5.0' } },
      { id: 'target', aspect: null },
    ],
  }).state;
  const extracted = extractAspect(state, { requestId: 'ex-neg', equipmentId: 'cursed' });
  assert.equal(extracted.ok, true);
  const rolled = imprintAspect(
    extracted.state,
    { requestId: 'im-neg', equipmentId: 'target', aspectId: 'curse', valueMode: 'reroll' },
    () => 0,
  );
  assert.equal(rolled.outcome.appliedValue, '-5.0');
});

test('입력 깊은 무변경: 성공 경로에서도 원본 중첩 객체가 바뀌지 않는다', () => {
  const state = baseState();
  state.equipment[1].stats = { defense: 10, tags: ['heavy'] };
  const snapshot = JSON.stringify(state);
  const extracted = extractAspect(state, { requestId: 'ex-1', equipmentId: 'sword-1' });
  const imprinted = imprintAspect(extracted.state, {
    requestId: 'im-1', equipmentId: 'armor-1', aspectId: 'storm',
  });
  assert.equal(JSON.stringify(state), snapshot);
  imprinted.state.equipment[0].stats.tags.push('mutated');
  assert.deepEqual(state.equipment[1].stats.tags, ['heavy']);
});
