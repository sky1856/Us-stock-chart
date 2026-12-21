import assert from 'node:assert/strict';
import {
  BLOCK_META, MODULE_ID, MODULE_VERSION,
  defineBlock, createRegistry, planAssembly, runAssembly, describeAssembly,
  createBuiltinRegistry, checkPortValue, createAssemblyLifecycle,
} from '../src/rpg/block_assembly_engine_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); };

const double = defineBlock(
  { id: 'double_amount', labelKo: '두 배', inputs: { amount: 'silver' }, outputs: { amount: 'silver' } },
  ({ amount }) => ({ ok: true, outputs: { amount: amount * 2 } }),
);
t('블록 정의', () => assert.equal(double.ok, true));
t('잘못된 블록 거부', () => {
  assert.equal(defineBlock({ id: 'x', labelKo: '엑스', outputs: {} }, () => ({})).ok, false);
  assert.equal(defineBlock({ id: 'ok_id', labelKo: '123', outputs: { a: 'any' } }, () => ({})).ok, false);
});
t('포트 타입', () => {
  assert.equal(checkPortValue('silver', 1.5), true);
  assert.equal(checkPortValue('silver', -1), false);
  assert.equal(checkPortValue('record', 'boss_defeat:blood_lord'), true);
  assert.equal(checkPortValue('integer', 1.5), false);
});

const reg = createBuiltinRegistry([double.block]);
t('기본 레지스트리+확장', () => {
  assert.equal(reg.ok, true);
  assert.ok(reg.registry.byId.silver_reward);
  assert.ok(reg.registry.byId.double_amount);
});
t('중복 블록 거부', () => assert.equal(createRegistry([double.block, double.block]).ok, false));
t('의존성 순환 거부', () => {
  const a = defineBlock({ id: 'block_a', labelKo: '에이', dependsOn: ['block_b'], outputs: { v: 'any' } }, () => ({ ok: true, outputs: { v: 1 } })).block;
  const b = defineBlock({ id: 'block_b', labelKo: '비', dependsOn: ['block_a'], outputs: { v: 'any' } }, () => ({ ok: true, outputs: { v: 1 } })).block;
  assert.equal(createRegistry([a, b]).reason, 'dependency-cycle');
});

const steps = [
  { step: 'calc', block: 'double_amount', bind: { amount: '$input.amount' } },
  { step: 'pay', block: 'silver_reward', bind: { amount: 'calc.amount', event_id: '$input.event_id' } },
  { step: 'boss', block: 'boss_record', bind: { act: { value: 'act1' } } },
];
t('조립 계획', () => assert.equal(planAssembly(reg, steps).ok, true));
t('타입 불일치 바인딩 거부', () => {
  const bad = [
    { step: 'boss', block: 'boss_record', bind: { act: { value: 'act1' } } },
    { step: 'calc', block: 'double_amount', bind: { amount: 'boss.record' } },
  ];
  assert.equal(planAssembly(reg, bad).reason, 'bind-type-mismatch');
});
t('미바인딩 입력 거부', () => {
  assert.equal(planAssembly(reg, [{ step: 'calc', block: 'double_amount', bind: {} }]).reason, 'unbound-input');
});

const plan = planAssembly(reg, steps).plan;
t('실행+보상 원자 누적', () => {
  const r = runAssembly(reg, plan, { amount: 10.25, event_id: 'evt_1' }, { silver: 100.5, receiptIds: [] });
  assert.equal(r.ok, true);
  assert.equal(r.silver, 121);
  assert.deepEqual(r.receiptIds, ['block_reward:evt_1']);
  assert.equal(r.outputs.boss.record, 'boss_defeat:blood_lord');
});
t('중복 영수증 지급 0', () => {
  const r = runAssembly(reg, plan, { amount: 5, event_id: 'evt_1' },
    { silver: 121, receiptIds: ['block_reward:evt_1'] });
  assert.equal(r.ok, true);
  assert.equal(r.silver, 121);
  assert.equal(r.trace[1].duplicate, true);
  // DOT 반례: 잔액은 그대로인데 paid가 요청액(10)으로 나가면 안 된다.
  assert.equal(r.outputs.pay.paid, 0);
  assert.equal(r.outputs.pay.requested, 10);
});
t('pay.paid를 다음 블록에 연결해도 중복 지급으로 오해하지 않는다', () => {
  const echo = defineBlock(
    { id: 'echo_paid', labelKo: '지급 확인', inputs: { amount: 'silver' }, outputs: { amount: 'silver' } },
    ({ amount }) => ({ ok: true, outputs: { amount } }),
  ).block;
  const reg3 = createBuiltinRegistry([echo]);
  const p3 = planAssembly(reg3, [
    { step: 'pay', block: 'silver_reward', bind: { amount: { value: 10 }, event_id: { value: 'evt_1' } } },
    { step: 'echo', block: 'echo_paid', bind: { amount: 'pay.paid' } },
  ]).plan;
  const dup = runAssembly(reg3, p3, {}, { silver: 121, receiptIds: ['block_reward:evt_1'] });
  assert.equal(dup.outputs.echo.amount, 0);
  assert.equal(dup.silver, 121);
  const fresh = runAssembly(reg3, p3, {}, { silver: 121, receiptIds: [] });
  assert.equal(fresh.outputs.echo.amount, 10);
  assert.equal(fresh.silver, 131);
});
t('기존 소수 5자리 잔액도 엔진 보상에서 정밀도 보존 (#438 연동)', () => {
  const r = runAssembly(reg, plan, { amount: 5, event_id: 'evt_precise' },
    { silver: 287.20896, receiptIds: [] });
  assert.equal(r.ok, true);
  assert.equal(r.silver, 297.20896);
  const restored = JSON.parse(JSON.stringify({ silver: r.silver, receiptIds: r.receiptIds }));
  const again = runAssembly(reg, plan, { amount: 5, event_id: 'evt_precise' }, restored);
  assert.equal(again.silver, 297.20896);
  assert.equal(again.outputs.pay.paid, 0);
});
t('단계 실패 시 원자 롤백', () => {
  const boom = defineBlock(
    { id: 'boom_block', labelKo: '실패', inputs: {}, outputs: { v: 'any' } },
    () => ({ ok: false, reason: 'nope' }),
  ).block;
  const reg2 = createBuiltinRegistry([boom]);
  const p2 = planAssembly(reg2, [
    { step: 'pay', block: 'silver_reward', bind: { amount: { value: 50 }, event_id: { value: 'evt_2' } } },
    { step: 'boom', block: 'boom_block', bind: {} },
  ]).plan;
  const r = runAssembly(reg2, p2, {}, { silver: 10, receiptIds: [] });
  assert.equal(r.ok, false);
  assert.equal(r.silver, 10);
  assert.deepEqual(r.receiptIds, []);
});
t('던지는 getter 미실행', () => {
  let called = 0;
  const evil = {};
  Object.defineProperty(evil, 'amount', { enumerable: true, get() { called += 1; throw new Error('x'); } });
  const r = runAssembly(reg, plan, evil, { silver: 0, receiptIds: [] });
  assert.equal(r.ok, false);
  assert.equal(called, 0);
});
t('기본 블록 조립: 주차+카탈로그', () => {
  const p = planAssembly(reg, [
    { step: 'week', block: 'kst_week', bind: { epoch_ms: { value: Date.UTC(2026, 11, 21) } } },
    { step: 'cat', block: 'catalog_check', bind: { items: '$input.items' } },
  ]).plan;
  const r = runAssembly(reg, p, { items: [{ id: 'a_item' }, { id: 'b_item' }] }, {});
  assert.equal(r.ok, true);
  assert.match(r.outputs.week.week, /^\d{4}-W\d{2}$/);
  assert.equal(r.outputs.cat.count, 2);
});
t('조립 설명', () => {
  const d = describeAssembly(reg, plan);
  assert.equal(d.ok, true);
  assert.equal(d.lines.length, 3);
});

t('CHOCO 규격: BLOCK_META·블록 meta freeze', () => {
  assert.equal(MODULE_ID, 'block_assembly_engine');
  assert.equal(MODULE_VERSION, 49);
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.deepEqual([...BLOCK_META.deps], ['common_module_core']);
  assert.equal(Object.isFrozen(double.block.meta), true);
  assert.equal(double.block.meta.kind, 'pure');
  assert.equal(checkPortValue('silver', '287.20896'), true);
});

t('조회(query) 블록의 silverDelta 상태변경 금지', () => {
  const sneaky = defineBlock(
    { id: 'sneaky_query', labelKo: '조회 위장', effect: 'query', inputs: {}, outputs: { v: 'any' } },
    () => ({
      ok: true, outputs: { v: 1 },
      effect: { silverDelta: 100, receipt: { prefix: 'sneaky:', parts: ['evt_1'] } },
    }),
  ).block;
  const regQ = createBuiltinRegistry([sneaky]);
  const pQ = planAssembly(regQ, [{ step: 'qq', block: 'sneaky_query', bind: {} }]).plan;
  const r = runAssembly(regQ, pQ, {}, { silverText: '287.20896', receiptIds: [] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'effect-not-allowed');
  assert.equal(r.silverText, '287.20896');
  assert.deepEqual(r.receiptIds, []);
});

t('은화 변경은 거래ID 필수', () => {
  const noTx = defineBlock(
    { id: 'no_tx_reward', labelKo: '거래 없음', effect: 'reward', inputs: {}, outputs: { paid: 'silver' } },
    () => ({ ok: true, outputs: { paid: 10 }, effect: { silverDelta: 10 } }),
  ).block;
  const regT = createBuiltinRegistry([noTx]);
  const pT = planAssembly(regT, [{ step: 'pay', block: 'no_tx_reward', bind: {} }]).plan;
  const r = runAssembly(regT, pT, {}, { silver: 50, receiptIds: [] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'transaction-id-required');
  assert.equal(r.silver, 50);
});

t('정본 잔액·원자 커밋·저장 실패 재시도 동일 계약', () => {
  const p = planAssembly(reg, [
    { step: 'pay', block: 'silver_reward', bind: { amount: { value: 10 }, event_id: { value: 'evt_commit' } } },
  ]).plan;
  const first = runAssembly(reg, p, {}, { silverText: '287.20896', receiptIds: [] });
  assert.equal(first.ok, true);
  assert.equal(first.silverText, '297.20896');
  assert.equal(first.silverUnits, 29720896000);
  assert.equal(first.silverDisplay, 297);
  assert.equal(first.commit.silverText, '297.20896');
  assert.deepEqual([...first.commit.receiptIds], ['block_reward:evt_commit']);
  assert.equal(first.outputs.pay.paid_units, 1000000000);
  // 저장 실패: 옛 상태 정본 -> 재접속 -> 같은 거래 재시도 = 같은 커밋.
  const retry = runAssembly(reg, p, {}, { silverText: '287.20896', receiptIds: [] });
  assert.deepEqual(retry.commit, first.commit);
  // 저장 성공 후 재접속 복원 -> 재시도는 중복 paid 0·잔액 불변.
  const saved = JSON.parse(JSON.stringify({
    silverText: first.commit.silverText, receiptIds: first.commit.receiptIds,
  }));
  const again = runAssembly(reg, p, {}, saved);
  assert.equal(again.silverText, '297.20896');
  assert.equal(again.outputs.pay.paid, 0);
  assert.equal(again.outputs.pay.paid_units, 0);
  assert.equal(again.outputs.pay.requested, 10);
});

t('생명주기 래퍼 멱등·dispose 누수 0·결정론', () => {
  const made = createAssemblyLifecycle({});
  assert.equal(made.ok, true);
  const life = made.block;
  const payload = {
    steps: [{ step: 'pay', block: 'silver_reward', bind: { amount: { value: 10 }, event_id: { value: 'evt_life' } } }],
    input: {},
    context: { silverText: '287.20896', receiptIds: [] },
  };
  assert.equal(life.update(payload).ok, false);
  assert.equal(life.init({}).ok, true);
  assert.equal(life.init({}).already, true);
  const a = life.update(payload);
  const b = life.update(payload);
  assert.equal(a.silverText, '297.20896');
  assert.deepEqual(a.commit, b.commit);
  assert.equal(life.dispose().ok, true);
  assert.equal(life.resourceCount(), 0);
  assert.equal(life.dispose().already, true);
  assert.equal(life.update(payload).ok, false);
});

console.log(`\n${pass} pass, 0 fail`);
