// test_endgame_paragon_board_v49.js — MMM6 QA (상대 import, node 실행)
import {
  VERIFICATION_LEVELS,
  PARAGON_CONSTANTS,
  PARAGON_JOBS,
  PARAGON_STAT_CAPS,
  PARAGON_NODES,
  PARAGON_START_NODE_ID,
  PARAGON_TOTAL_BOARD_COST,
  validateParagonState,
  createParagonState,
  getParagonNode,
  listParagonNodes,
  getParagonSummary,
  planEarnPoints,
  planAllocateNode,
  planResetBoard,
} from '../src/rpg/endgame_paragon_board_v49.js';

let passed = 0;
let failed = 0;
function check(label, condition) {
  if (condition) { passed += 1; } else { failed += 1; console.error(`FAIL: ${label}`); }
}
function expectFail(label, result) {
  check(label, result && result.ok === false && Array.isArray(result.errors) && result.errors.length > 0);
}

// ---- 보드 구조 --------------------------------------------------------------
check('노드 36개', PARAGON_NODES.length === 36);
check('상수 nodeCount 36', PARAGON_CONSTANTS.nodeCount === 36);
check('VERIFICATION_LEVELS 존재', VERIFICATION_LEVELS.includes('module-qa-only')
  && VERIFICATION_LEVELS.includes('not-integrated'));
check('시작 노드 core-01', PARAGON_START_NODE_ID === 'core-01');
check('시작 노드 1개', PARAGON_NODES.filter((n) => n.isStart).length === 1);
check('키스톤 4개', PARAGON_NODES.filter((n) => n.isKeystone).length === 4);
for (const branch of ['core', 'offense', 'defense', 'utility']) {
  const list = listParagonNodes({ branch });
  check(`가지 ${branch} 9노드`, list.ok && list.nodes.length === 9);
}
check('전체 목록 36', listParagonNodes().nodes.length === 36);
expectFail('없는 가지 거부', listParagonNodes({ branch: 'shadow' }));
expectFail('목록 필터 추가 키 거부', listParagonNodes({ branch: 'core', extra: 1 }));
check('노드 id 중복 없음', new Set(PARAGON_NODES.map((n) => n.id)).size === 36);
check('모든 선행이 실존 노드', PARAGON_NODES.every((n) => n.prerequisites
  .every((p) => PARAGON_NODES.some((m) => m.id === p))));
check('모든 연결이 실존 노드', PARAGON_NODES.every((n) => n.connections
  .every((p) => PARAGON_NODES.some((m) => m.id === p))));
check('연결 대칭', PARAGON_NODES.every((n) => n.connections.every((c) => {
  const other = PARAGON_NODES.find((m) => m.id === c);
  return other.connections.includes(n.id);
})));
check('보드 총비용 = 가지당12 x4 = 48', PARAGON_TOTAL_BOARD_COST === 48);
check('노드 비용 양의 정수', PARAGON_NODES.every((n) => Number.isSafeInteger(n.cost) && n.cost > 0));
check('노드 스탯 양수', PARAGON_NODES.every((n) => n.amount > 0 && n.stat in PARAGON_STAT_CAPS));
check('노드 이름 한글', PARAGON_NODES.every((n) => /^[가-힣 ]+$/.test(n.name)));
check('노드 동결', PARAGON_NODES.every((n) => Object.isFrozen(n)));
// 시작 노드에서 전체 그래프 도달 가능
{
  const seen = new Set([PARAGON_START_NODE_ID]);
  const queue = [PARAGON_START_NODE_ID];
  while (queue.length) {
    const curId = queue.pop();
    const cur = PARAGON_NODES.find((n) => n.id === curId);
    for (const next of cur.connections) if (!seen.has(next)) { seen.add(next); queue.push(next); }
  }
  check('시작 노드에서 36노드 전부 연결', seen.size === 36);
}
check('getParagonNode 정상', getParagonNode('off-09').ok
  && getParagonNode('off-09').node.isKeystone === true);
expectFail('getParagonNode 없는 id', getParagonNode('off-10'));
expectFail('getParagonNode 숫자 id', getParagonNode(9));
expectFail('getParagonNode null', getParagonNode(null));

// ---- 생성/직업/이름 ----------------------------------------------------------
for (const job of PARAGON_JOBS) {
  check(`직업 ${job} 생성`, createParagonState({ name: '지훈', job }).ok);
}
expectFail('archer 거부', createParagonState({ name: '지훈', job: 'archer' }));
expectFail('paladin 거부', createParagonState({ name: '지훈', job: 'paladin' }));
expectFail('숫자 이름 거부', createParagonState({ name: '1234', job: 'warrior' }));
expectFail('영어 이름 거부', createParagonState({ name: 'Jihoon', job: 'warrior' }));
expectFail('이름+숫자 거부', createParagonState({ name: '지훈1', job: 'warrior' }));
expectFail('한 글자 이름 거부', createParagonState({ name: '지', job: 'warrior' }));
expectFail('빈 이름 거부', createParagonState({ name: '', job: 'warrior' }));
expectFail('생성 추가 키 거부', createParagonState({ name: '지훈', job: 'warrior', level: 99 }));
expectFail('생성 누락 키 거부', createParagonState({ job: 'warrior' }));
expectFail('생성 null 거부', createParagonState(null));

const base = createParagonState({ name: '지훈', job: 'warrior' }).state;
check('초기 상태 포인트 0', base.totalPoints === 0 && base.paragonLevel === 0);
check('초기 요약', (() => {
  const s = getParagonSummary(base);
  return s.ok && s.availablePoints === 0 && s.allocatedCount === 0
    && s.unlockable.length === 1 && s.unlockable[0].id === 'core-01'
    && s.unlockable[0].affordable === false;
})());

// ---- 포인트 획득 -------------------------------------------------------------
expectFail('획득 0레벨 거부', planEarnPoints(base, { levels: 0 }));
expectFail('획득 음수 거부', planEarnPoints(base, { levels: -3 }));
expectFail('획득 소수 거부', planEarnPoints(base, { levels: 1.5 }));
expectFail('획득 1e250 거부', planEarnPoints(base, { levels: 1e250 }));
expectFail('획득 MAX_VALUE 거부', planEarnPoints(base, { levels: Number.MAX_VALUE }));
expectFail('획득 NaN 거부', planEarnPoints(base, { levels: NaN }));
expectFail('획득 문자열 거부', planEarnPoints(base, { levels: '5' }));
expectFail('획득 상한 초과 거부', planEarnPoints(base, { levels: 201 }));
expectFail('획득 외부 receiptId 거부', planEarnPoints(base, { levels: 5, receiptId: 'x' }));
const earned = planEarnPoints(base, { levels: 60 });
check('획득 정상', earned.ok && earned.pointsGained === 60 && earned.nextState.totalPoints === 60);
check('획득 영수증 파생', earned.receiptId === 'paragon:earn:warrior:0>60:0');
check('획득 후 장부 1건', earned.nextState.ledger.length === 1);
check('원본 상태 불변', base.totalPoints === 0 && base.ledger.length === 0);
const earned2 = planEarnPoints(earned.nextState, { levels: 140 });
check('획득 누적 상한 200', earned2.ok && earned2.nextState.paragonLevel === 200
  && earned2.nextState.totalPoints === 200);
expectFail('상한 도달 후 추가 획득 거부', planEarnPoints(earned2.nextState, { levels: 1 }));
check('결정론: 같은 입력 같은 영수증',
  planEarnPoints(base, { levels: 60 }).receiptId === earned.receiptId);

// ---- 분배: 선행/연결/포인트 --------------------------------------------------
const rich = earned.nextState; // 60포인트
expectFail('선행 없이 core-02 거부', planAllocateNode(rich, { nodeId: 'core-02' }));
expectFail('선행 없이 off-01 거부', planAllocateNode(rich, { nodeId: 'off-01' }));
expectFail('없는 노드 거부', planAllocateNode(rich, { nodeId: 'core-99' }));
expectFail('분배 외부 receiptId 거부', planAllocateNode(rich, { nodeId: 'core-01', receiptId: 'x' }));
expectFail('포인트 0에서 분배 거부', planAllocateNode(base, { nodeId: 'core-01' }));

let state = rich;
const order = ['core-01', 'core-02', 'core-03', 'core-04', 'off-01', 'off-02', 'def-01', 'util-01'];
for (const id of order) {
  const plan = planAllocateNode(state, { nodeId: id });
  check(`분배 ${id}`, plan.ok && plan.idempotent === false && plan.pointCost > 0);
  state = plan.nextState;
}
check('분배 후 사용 포인트', getParagonSummary(state).spentPoints === 8);
check('분배 후 가용 포인트', getParagonSummary(state).availablePoints === 52);
// 멱등 재시도: 이미 해금 + 장부 영수증 존재 -> 비용 0
const retry = planAllocateNode(state, { nodeId: 'core-01' });
check('분배 멱등 재시도', retry.ok && retry.idempotent === true && retry.pointCost === 0
  && retry.nextState.ledger.length === state.ledger.length);
// 장부 영수증 없는 해금 상태(마이그레이션 가정)는 중복 분배 거부
const migrated = { ...state, ledger: [] };
expectFail('영수증 없는 중복 분배 거부', planAllocateNode(migrated, { nodeId: 'core-01' }));

// 포인트 부족: 1포인트로 키스톤 경로 불가, 정확히 모자란 경우
{
  let s = planEarnPoints(base, { levels: 2 }).nextState;
  s = planAllocateNode(s, { nodeId: 'core-01' }).nextState;
  s = planAllocateNode(s, { nodeId: 'core-02' }).nextState;
  expectFail('포인트 소진 후 분배 거부', planAllocateNode(s, { nodeId: 'core-03' }));
}

// 전체 보드 분배 + 스탯 상한
{
  let s = planEarnPoints(base, { levels: 200 }).nextState;
  // 선행 순서대로 반복 해금
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const node of PARAGON_NODES) {
      if (s.allocatedNodeIds.includes(node.id)) continue;
      const plan = planAllocateNode(s, { nodeId: node.id });
      if (plan.ok) { s = plan.nextState; progressed = true; }
    }
  }
  const summary = getParagonSummary(s);
  check('전체 보드 36노드 해금', summary.allocatedCount === 36 && summary.boardComplete);
  check('전체 보드 사용 48포인트', summary.spentPoints === 48 && summary.availablePoints === 152);
  check('해금 가능 노드 없음', summary.unlockable.length === 0);
  for (const [stat, cap] of Object.entries(PARAGON_STAT_CAPS)) {
    check(`스탯 상한 ${stat} <= ${cap}`, summary.stats[stat] <= cap);
    check(`스탯 원본>=상한적용 ${stat}`, summary.rawStats[stat] >= summary.stats[stat]);
    check(`초과분 일치 ${stat}`, summary.cappedExcess[stat] === summary.rawStats[stat] - summary.stats[stat]);
  }
  check('상한 초과 발생(공격)', summary.cappedExcess.attack > 0);
  check('상한 초과 발생(체력)', summary.cappedExcess.hp > 0);
}

// ---- 초기화 ------------------------------------------------------------------
expectFail('빈 보드 초기화 거부', planResetBoard(rich, { gold: 100000 }));
expectFail('초기화 음수 골드 거부', planResetBoard(state, { gold: -1 }));
expectFail('초기화 1e250 골드 거부', planResetBoard(state, { gold: 1e250 }));
expectFail('초기화 외부 receiptId 거부', planResetBoard(state, { gold: 100000, receiptId: 'x' }));
{
  const spent = getParagonSummary(state).spentPoints; // 8
  const expectedCost = PARAGON_CONSTANTS.resetBaseCost + spent * PARAGON_CONSTANTS.resetCostPerPoint;
  expectFail('골드 부족 초기화 거부', planResetBoard(state, { gold: expectedCost - 1 }));
  const reset = planResetBoard(state, { gold: expectedCost + 100 });
  check('초기화 정상', reset.ok && reset.goldCost === expectedCost && reset.goldAfter === 100);
  check('초기화 포인트 반환', reset.refundedPoints === spent
    && reset.nextState.allocatedNodeIds.length === 0
    && getParagonSummary(reset.nextState).availablePoints === 60);
  check('초기화 영수증 파생', reset.receiptId.startsWith('paragon:reset:warrior:'));
  const resetRetry = planResetBoard(reset.nextState, { gold: 0 });
  check('초기화 멱등 재시도 비용 0', resetRetry.ok && resetRetry.idempotent === true
    && resetRetry.goldCost === 0 && resetRetry.receiptId === reset.receiptId);
  // 초기화 후 재배분 가능
  check('초기화 후 재배분', planAllocateNode(reset.nextState, { nodeId: 'core-01' }).ok);
}

// ---- 상태 검증 오염 ----------------------------------------------------------
function validState(overrides = {}) {
  return {
    name: '지훈', job: 'mage', paragonLevel: 10, totalPoints: 10,
    allocatedNodeIds: ['core-01'], ledger: [], ...overrides,
  };
}
check('정상 상태 검증', validateParagonState(validState()).ok);
expectFail('상태 추가 키 거부', validateParagonState(validState({ hp: 1 })));
expectFail('상태 누락 키 거부', (() => { const s = validState(); delete s.job; return validateParagonState(s); })());
expectFail('포인트-레벨 불일치 거부', validateParagonState(validState({ totalPoints: 11 })));
expectFail('음수 레벨 거부', validateParagonState(validState({ paragonLevel: -1, totalPoints: 0 })));
expectFail('1e250 레벨 거부', validateParagonState(validState({ paragonLevel: 1e250 })));
expectFail('MAX_VALUE 포인트 거부', validateParagonState(validState({ totalPoints: Number.MAX_VALUE })));
expectFail('소수 포인트 거부', validateParagonState(validState({ totalPoints: 10.5 })));
expectFail('중복 노드 거부', validateParagonState(validState({ allocatedNodeIds: ['core-01', 'core-01'] })));
expectFail('없는 노드 거부', validateParagonState(validState({ allocatedNodeIds: ['core-01', 'nope-01'] })));
expectFail('시작 노드 없는 해금 거부', validateParagonState(validState({ allocatedNodeIds: ['core-02'] })));
expectFail('선행 누락 해금 거부', validateParagonState(validState({ allocatedNodeIds: ['core-01', 'core-03'] })));
expectFail('사용 포인트 초과 거부', validateParagonState(validState({
  paragonLevel: 1, totalPoints: 1, allocatedNodeIds: ['core-01', 'core-02'],
})));
expectFail('archer 상태 거부', validateParagonState(validState({ job: 'archer' })));
expectFail('paladin 상태 거부', validateParagonState(validState({ job: 'paladin' })));
expectFail('숫자 이름 상태 거부', validateParagonState(validState({ name: '777' })));
expectFail('영어 이름 상태 거부', validateParagonState(validState({ name: 'Hero' })));
expectFail('장부 중복 거부', validateParagonState(validState({
  ledger: ['paragon:earn:mage:0>10:0', 'paragon:earn:mage:0>10:0'],
})));
expectFail('장부 형식 오염 거부', validateParagonState(validState({ ledger: ['free-points'] })));
expectFail('장부 숫자 항목 거부', validateParagonState(validState({ ledger: [42] })));
// 장부 1000 선검사
{
  const full = Array.from({ length: 1000 }, (_, i) => `paragon:earn:mage:0>1:${i}`);
  check('장부 1000건 상태 자체는 유효', validateParagonState(validState({ ledger: full })).ok);
  expectFail('장부 1000건에서 획득 거부(선검사)',
    planEarnPoints(validState({ ledger: full }), { levels: 1 }));
  expectFail('장부 1000건에서 분배 거부(선검사)',
    planAllocateNode(validState({ ledger: full, allocatedNodeIds: [] }), { nodeId: 'core-01' }));
  expectFail('장부 1001건 거부', validateParagonState(validState({
    ledger: [...full, 'paragon:earn:mage:0>1:1000'],
  })));
}
// getter 미실행 (열거/비열거)
{
  let getterRan = false;
  const evil = validState();
  Object.defineProperty(evil, 'job', {
    enumerable: true, get() { getterRan = true; return 'mage'; },
  });
  expectFail('getter 상태 거부', validateParagonState(evil));
  check('getter 미실행', getterRan === false);
}
{
  let getterRan = false;
  const evil = validState();
  Object.defineProperty(evil, 'secret', {
    enumerable: false, get() { getterRan = true; return 1; },
  });
  expectFail('비열거 getter 추가 키 거부', validateParagonState(evil));
  check('비열거 getter 미실행', getterRan === false);
}
{
  const evil = validState();
  Object.defineProperty(evil, 'hidden', { enumerable: false, value: 1 });
  expectFail('비열거 추가 키 거부', validateParagonState(evil));
}
{
  const evil = validState();
  Object.defineProperty(evil, 'job', { enumerable: false, value: 'mage' });
  expectFail('비열거 필수 키 거부', validateParagonState(evil));
}
// sparse 배열
{
  const sparse = validState();
  sparse.allocatedNodeIds = ['core-01', , 'core-02'];
  expectFail('sparse 해금 배열 거부', validateParagonState(sparse));
  const sparseLedger = validState();
  sparseLedger.ledger = [, 'paragon:earn:mage:0>1:0'];
  expectFail('sparse 장부 거부', validateParagonState(sparseLedger));
}
// constructor / __proto__ / symbol
{
  const evil = validState();
  Object.defineProperty(evil, 'constructor', { enumerable: true, value: {} });
  expectFail('constructor 키 거부', validateParagonState(evil));
  const evil2 = validState();
  Object.defineProperty(evil2, '__proto__', { enumerable: true, value: { polluted: true } });
  expectFail('__proto__ 키 거부', validateParagonState(evil2));
  check('프로토타입 오염 없음', ({}).polluted === undefined);
  const evil3 = validState();
  evil3[Symbol('x')] = 1;
  expectFail('symbol 키 거부', validateParagonState(evil3));
  const evilInput = { levels: 1 };
  Object.defineProperty(evilInput, '__proto__', { enumerable: true, value: {} });
  expectFail('입력 __proto__ 거부', planEarnPoints(base, evilInput));
}
// 배열 오염
{
  const evil = validState();
  evil.allocatedNodeIds = ['core-01'];
  evil.allocatedNodeIds.extra = 1;
  expectFail('배열 추가 키 거부', validateParagonState(evil));
  let getterRan = false;
  const evil2 = validState();
  evil2.ledger = ['paragon:earn:mage:0>1:0'];
  Object.defineProperty(evil2.ledger, '0', {
    enumerable: true, get() { getterRan = true; return 'paragon:earn:mage:0>1:0'; },
  });
  expectFail('배열 getter 거부', validateParagonState(evil2));
  check('배열 getter 미실행', getterRan === false);
}
// 입력 getter 미실행
{
  let getterRan = false;
  const evil = {};
  Object.defineProperty(evil, 'levels', {
    enumerable: true, get() { getterRan = true; return 5; },
  });
  expectFail('입력 getter 거부', planEarnPoints(base, evil));
  check('입력 getter 미실행', getterRan === false);
}
// 클래스 인스턴스/배열/null 상태
expectFail('배열 상태 거부', validateParagonState([]));
expectFail('null 상태 거부', validateParagonState(null));
expectFail('문자열 상태 거부', validateParagonState('state'));
{
  class Fake { constructor() { Object.assign(this, validState()); } }
  expectFail('클래스 인스턴스 거부', validateParagonState(new Fake()));
}
// 요약 오염 전파
expectFail('오염 상태 요약 거부', getParagonSummary(validState({ job: 'archer' })));
// 동결/불변
check('nextState 동결', Object.isFrozen(earned.nextState)
  && Object.isFrozen(earned.nextState.ledger)
  && Object.isFrozen(earned.nextState.allocatedNodeIds));
check('요약 동결', Object.isFrozen(getParagonSummary(state)));
// 직업별 추천 가지
check('전사 추천 가지', getParagonSummary(state).recommendedBranches.includes('defense'));
check('요약 verificationLevels', getParagonSummary(state).verificationLevels
  .includes('balance-hypothesis'));

console.log(`endgame_paragon_board_v49 QA: ${passed} passed / ${failed} failed`);
if (failed > 0) process.exit(1);
