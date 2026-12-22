// test_common_module_core_v49.js — 공용 모듈 코어 독립 Node QA
import assert from 'node:assert/strict';
import {
  ACT_BOSS_IDS,
  BLOCK_BUDGET,
  BLOCK_META,
  CLASS_IDS,
  COMMIT_CONTRACT,
  LEDGER_CAP,
  MODULE_ID,
  MODULE_VERSION,
  REPEATED_PATTERN_MAP,
  SAVE_MAX_CHARS,
  SILVER_MAX_TEXT,
  SILVER_MAX_UNITS,
  VERIFICATION_LEVELS,
  atomicSaveSpec,
  bossDefeatRecord,
  canonicalBossId,
  canonicalClassId,
  centsToSilver,
  clampInt,
  clampNumber,
  createLifecycleBlock,
  deepFreezeData,
  defineBlockMeta,
  drawRng,
  fail,
  hasCanonicalBossDefeat,
  hasExternalReceiptId,
  hashString32,
  isFiniteNumber,
  isId,
  isInt,
  isKoreanLabel,
  isOneOf,
  isPlainObject,
  isValidIsoWeekKey,
  isoWeeksInYear,
  kstIsoWeekKey,
  parseReceiptLedger,
  parseSilverBalance,
  pickBySeed,
  planLedgerAppend,
  planSilverDelta,
  planSilverLedgerCommit,
  receiptKey,
  rotationIndex,
  silverDisplay,
  silverNumberIsExact,
  silverTextToUnits,
  silverToCents,
  silverToUnits,
  unitsToSilver,
  unitsToSilverText,
  snapshotData,
  snapshotOrUndefined,
  validateMobileWithinDesktop,
  validateSaveCapacity,
  validateUniqueCatalog,
} from '../src/rpg/common_module_core_v49.js';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

check('공용 상수와 반복 패턴 지도가 고정돼 있다', () => {
  assert.equal(LEDGER_CAP, 1000);
  assert.equal(SAVE_MAX_CHARS, 100000);
  assert.deepEqual(CLASS_IDS, ['warrior', 'mage', 'rogue', 'ranger']);
  assert.equal(ACT_BOSS_IDS.act1, 'blood_lord');
  assert.equal(VERIFICATION_LEVELS.integration, 'not-verified');
  assert.ok(REPEATED_PATTERN_MAP.length >= 10);
});

check('snapshotData는 plain data를 복사하고 원본 변경과 분리한다', () => {
  const raw = { a: [1, { b: '값' }], c: null };
  const snap = snapshotData(raw);
  assert.equal(snap.ok, true);
  raw.a[1].b = '변경';
  assert.equal(snap.value.a[1].b, '값');
});

check('던지는 getter는 열거·비열거 모두 실행하지 않고 거부한다', () => {
  let calls = 0;
  const enumerable = {};
  Object.defineProperty(enumerable, 'x', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  const hidden = {};
  Object.defineProperty(hidden, 'x', { enumerable: false, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(snapshotData(enumerable).ok, false);
  assert.equal(snapshotData(hidden).ok, false);
  assert.equal(calls, 0);
});

check('sparse·순환·클래스·비유한 수·함수는 거부한다', () => {
  const sparse = [1, , 3];
  const cycle = {};
  cycle.self = cycle;
  class Box { constructor() { this.x = 1; } }
  assert.equal(snapshotData(sparse).ok, false);
  assert.equal(snapshotData(cycle).ok, false);
  assert.equal(snapshotData(new Box()).ok, false);
  assert.equal(snapshotData({ x: Number.NaN }).ok, false);
  assert.equal(snapshotData({ x: () => 1 }).ok, false);
  assert.equal(snapshotOrUndefined({ x: Infinity }), undefined);
});

check('__proto__ 키를 오염 없이 own data로 보존한다', () => {
  const raw = JSON.parse('{"__proto__":{"polluted":true},"safe":1}');
  const snap = snapshotData(raw);
  assert.equal(snap.ok, true);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.getOwnPropertyDescriptor(snap.value, '__proto__').value.polluted, true);
});

check('깊이·배열·키 상한을 지킨다', () => {
  assert.equal(snapshotData({ a: { b: { c: 1 } } }, { maxDepth: 1 }).ok, false);
  assert.equal(snapshotData([1, 2], { maxArrayLength: 1 }).ok, false);
  assert.equal(snapshotData({ a: 1, b: 2 }, { maxKeys: 1 }).ok, false);
});

check('deepFreezeData는 복사본을 깊게 동결한다', () => {
  const frozen = deepFreezeData({ nested: { value: 1 } });
  assert.equal(frozen.ok, true);
  assert.equal(Object.isFrozen(frozen.value), true);
  assert.equal(Object.isFrozen(frozen.value.nested), true);
});

check('기본 검증 helper가 경계와 프로토타입 키를 구분한다', () => {
  assert.equal(isPlainObject({}), true);
  assert.equal(isPlainObject([]), false);
  assert.equal(isInt(3, 1, 3), true);
  assert.equal(isInt(3.5), false);
  assert.equal(isFiniteNumber(1e250), true);
  assert.equal(isFiniteNumber(Infinity), false);
  assert.equal(isId('blood_lord'), true);
  assert.equal(isId('constructor'), false);
  assert.equal(isId('__proto__'), false);
  assert.equal(isKoreanLabel('잿빛 성문'), true);
  assert.equal(isKoreanLabel('123'), false);
  assert.equal(isOneOf('rogue', CLASS_IDS), true);
});

check('clamp는 잘못된 범위를 null로 거부한다', () => {
  assert.equal(clampNumber(12.5, 0, 10), 10);
  assert.equal(clampInt(-2, 0, 10), 0);
  assert.equal(clampNumber(1, 10, 0), null);
  assert.equal(clampInt(1.5, 0, 10), null);
});

check('fail extra도 descriptor 스냅샷을 거친다', () => {
  let calls = 0;
  const extra = {};
  Object.defineProperty(extra, 'x', { enumerable: true, get() { calls += 1; return 1; } });
  assert.deepEqual(fail('reason', extra), { ok: false, reason: 'fail-extra-shape' });
  assert.equal(calls, 0);
  assert.match(atomicSaveSpec(['nextSilver', 'receiptId']), /원자 반영/);
  assert.equal(atomicSaveSpec(['bad-field']), null);
});

check('소수 은화는 센트 정밀도를 보존하고 화면만 정수다', () => {
  assert.equal(silverToCents(100.25), 10025);
  assert.equal(centsToSilver(10025), 100.25);
  assert.equal(silverDisplay(100.99), 100);
  assert.equal(silverToCents(0.001), null);
  assert.equal(silverToCents(-1), null);
  const plan = planSilverDelta({ silver: 0.1, deltaSilver: 1200 });
  assert.equal(plan.ok, true);
  assert.equal(plan.nextSilver, 1200.1);
  assert.equal(plan.nextSilverDisplay, 1200);
});

check('기존 소수 5자리 잔액은 장부 정밀도 보존·화면만 정수다 (DOT 반례)', () => {
  // 기존 저장 287.20896: 센트 변환은 null이어도 표시·장부는 살아 있어야 한다.
  assert.equal(silverToCents(287.20896), null);
  assert.equal(silverDisplay(287.20896), 287);
  assert.equal(unitsToSilver(silverToUnits(287.20896)), 287.20896);
  // 보상 → 차감 → 저장 직렬화 → 재접속 복원을 거쳐도 잔액이 보존된다.
  const rewarded = planSilverDelta({ silver: 287.20896, deltaSilver: 10 });
  assert.equal(rewarded.ok, true);
  assert.equal(rewarded.nextSilver, 297.20896);
  assert.equal(rewarded.nextSilverDisplay, 297);
  const deducted = planSilverDelta({ silver: rewarded.nextSilver, deltaSilver: -0.25 });
  assert.equal(deducted.nextSilver, 296.95896);
  const restored = JSON.parse(JSON.stringify({ silver: deducted.nextSilver })).silver;
  assert.equal(restored, 296.95896);
  const again = planSilverDelta({ silver: restored, deltaSilver: 0 });
  assert.equal(again.nextSilver, 296.95896);
  assert.equal(silverDisplay(restored), 296);
  assert.equal(silverDisplay(-0.5), null);
  assert.equal(silverToUnits(0.000000001), null); // 소수 9자리는 장부 초과
});

check('은화 차감 부족·센트 미만·거대 잔액을 구분한다', () => {
  assert.equal(planSilverDelta({ silver: 10.25, deltaSilver: -10.26 }).reason, 'insufficient-silver');
  assert.equal(planSilverDelta({ silver: 10, deltaSilver: 0.001 }).reason, 'wallet-shape');
  assert.equal(planSilverDelta({ silver: Number.MAX_VALUE, deltaSilver: 1 }).reason, 'save-capacity');
});

check('영수증 키는 내부 segment만 허용한다', () => {
  assert.equal(receiptKey('act1_ending:', 'blood_lord'), 'act1_ending:blood_lord');
  assert.equal(receiptKey('vendor_buy:', 'evt_1', 'merchant', 'potion_hp'), 'vendor_buy:evt_1:merchant:potion_hp');
  assert.equal(receiptKey('bad', 'x'), null);
  assert.equal(receiptKey('ok:', 'x:y'), null);
  assert.equal(hasExternalReceiptId({ receiptId: 'forged' }), true);
  assert.equal(hasExternalReceiptId({ eventId: 'evt_1' }), false);
});

check('공유 장부는 타 시스템 영수증을 무시한다', () => {
  const parsed = parseReceiptLedger(
    ['other_system:abc', 'waypoint_discovery:arden_gate'],
    { prefix: 'waypoint_discovery:', validSuffixes: ['arden_gate'] },
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.foreignCount, 1);
  assert.deepEqual(parsed.ownReceipts, ['waypoint_discovery:arden_gate']);
});

check('자기 네임스페이스 위조·중복·형식 오류는 fail-closed다', () => {
  assert.equal(parseReceiptLedger(['waypoint_discovery:unknown'], {
    prefix: 'waypoint_discovery:', validSuffixes: ['arden_gate'],
  }).reason, 'receipt-forged');
  assert.equal(parseReceiptLedger(['x:a', 'x:a'], { prefix: 'x:' }).reason, 'duplicate-receipt');
  assert.equal(parseReceiptLedger(['x:'], { prefix: 'x:' }).reason, 'receipt-forged');
  assert.equal(parseReceiptLedger([123], { prefix: 'x:' }).reason, 'ledger-shape');
});

check('장부 추가는 중복을 용량보다 먼저 판정한다', () => {
  const full = Array.from({ length: LEDGER_CAP }, (_, i) => `other:${i}`);
  full[0] = 'reward:boss';
  const duplicate = planLedgerAppend({ receiptIds: full, receiptId: 'reward:boss', prefix: 'reward:' });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.duplicate, true);
  const overflow = planLedgerAppend({ receiptIds: full, receiptId: 'reward:new', prefix: 'reward:' });
  assert.equal(overflow.ok, false);
  assert.equal(overflow.reason, 'save-capacity');
});

check('장부 추가 성공은 원본을 바꾸지 않는다', () => {
  const before = ['other:a'];
  const plan = planLedgerAppend({ receiptIds: before, receiptId: 'reward:boss', prefix: 'reward:' });
  assert.equal(plan.ok, true);
  assert.deepEqual(before, ['other:a']);
  assert.deepEqual(plan.nextReceiptIds, ['other:a', 'reward:boss']);
});

check('카탈로그 중복·미등록·누락을 구분한다', () => {
  const expectedIds = ['alpha', 'beta'];
  assert.equal(validateUniqueCatalog([{ id: 'alpha' }, { id: 'beta' }], { expectedIds, exact: true }).ok, true);
  assert.equal(validateUniqueCatalog([{ id: 'alpha' }, { id: 'alpha' }], { expectedIds }).reason, 'duplicate-id');
  assert.equal(validateUniqueCatalog([{ id: 'gamma' }], { expectedIds }).reason, 'unknown-id');
  assert.equal(validateUniqueCatalog([{ id: 'alpha' }], { expectedIds, exact: true }).reason, 'missing-id');
});

check('RNG 함수와 next 객체를 모두 지원한다', () => {
  assert.deepEqual(drawRng(() => 0.25), { ok: true, value: 0.25 });
  assert.deepEqual(drawRng({ next: () => 0.75 }), { ok: true, value: 0.75 });
});

check('RNG getter·throw·범위 밖 값은 지급 대체값 없이 거부한다', () => {
  let calls = 0;
  const evil = {};
  Object.defineProperty(evil, 'next', { enumerable: true, get() { calls += 1; return () => 0.5; } });
  assert.equal(drawRng(evil).ok, false);
  assert.equal(calls, 0);
  assert.equal(drawRng(() => { throw new Error('boom'); }).reason, 'rng-threw');
  assert.equal(drawRng(() => 1).reason, 'rng-range');
  assert.equal(drawRng(() => Number.NaN).reason, 'rng-range');
});

check('결정론 해시·선택·회전은 같은 입력에 같은 결과다', () => {
  assert.equal(hashString32('dark-salt'), hashString32('dark-salt'));
  assert.equal(pickBySeed(['a', 'b', 'c'], 'seed'), pickBySeed(['a', 'b', 'c'], 'seed'));
  assert.equal(rotationIndex(8, 7, 0), 1);
  assert.equal(rotationIndex(0, 7, -1), 6);
  assert.equal(pickBySeed([], 'seed'), null);
});

check('ISO 주차는 존재하지 않는 2025-W53을 거부한다', () => {
  assert.equal(isoWeeksInYear(2025), 52);
  assert.equal(isValidIsoWeekKey('2025-W52'), true);
  assert.equal(isValidIsoWeekKey('2025-W53'), false);
  assert.equal(isValidIsoWeekKey('2026-W01'), true);
});

check('KST ISO 주차 키를 서버 epoch에서 만든다', () => {
  // 2026-01-01 00:00 KST = 2025-12-31 15:00 UTC, ISO 2026-W01.
  assert.equal(kstIsoWeekKey(Date.UTC(2025, 11, 31, 15, 0, 0)), '2026-W01');
  assert.equal(kstIsoWeekKey(-1), null);
});

check('직업 정본은 archer를 명시 alias일 때만 바꾼다', () => {
  assert.equal(canonicalClassId('rogue'), 'rogue');
  assert.equal(canonicalClassId('archer'), null);
  assert.equal(canonicalClassId('archer', { allowArcherAlias: true }), 'ranger');
  assert.equal(canonicalClassId('paladin', { allowArcherAlias: true }), null);
});

check('보스 alias는 정본 격파 기록으로만 연결된다', () => {
  assert.equal(canonicalBossId('azgorath'), 'blood_lord');
  assert.equal(bossDefeatRecord('act1'), 'boss_defeat:blood_lord');
  assert.equal(bossDefeatRecord('azgorath'), 'boss_defeat:blood_lord');
  assert.equal(hasCanonicalBossDefeat(['boss_defeat:azgorath'], 'act1'), false);
  assert.equal(hasCanonicalBossDefeat(['boss_defeat:blood_lord'], 'act1'), true);
});

check('모바일 예산은 모든 축에서 데스크톱 이하여야 한다', () => {
  assert.equal(validateMobileWithinDesktop(
    { meshes: 3, verts: 1000 },
    { meshes: 10, verts: 5000 },
    ['meshes', 'verts'],
  ).ok, true);
  const bad = validateMobileWithinDesktop(
    { meshes: 3, verts: 6000 },
    { meshes: 10, verts: 5000 },
    ['meshes', 'verts'],
  );
  assert.equal(bad.reason, 'mobile-exceeds-desktop');
  assert.equal(bad.field, 'verts');
});

check('저장 용량은 직렬화 길이와 장부 상한을 함께 본다', () => {
  assert.equal(validateSaveCapacity({ serialized: 'x'.repeat(SAVE_MAX_CHARS), receiptIds: [] }).ok, true);
  assert.equal(validateSaveCapacity({ serialized: 'x'.repeat(SAVE_MAX_CHARS + 1) }).reason, 'save-capacity');
  assert.equal(validateSaveCapacity({
    receiptIds: Array.from({ length: LEDGER_CAP + 1 }, (_, i) => `x:${i}`),
  }).reason, 'save-capacity');
});

check('CHOCO 규격: BLOCK_META freeze·예산 계약', () => {
  assert.equal(MODULE_ID, 'common_module_core');
  assert.equal(MODULE_VERSION, 49);
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(Object.isFrozen(BLOCK_META.deps), true);
  assert.equal(BLOCK_META.kind, 'pure');
  assert.equal(BLOCK_BUDGET.disposeLeak, 0);
  assert.equal(BLOCK_BUDGET.mobileWithinDesktop, true);
  assert.equal(defineBlockMeta({ id: 'x_block', version: 49, deps: ['common_module_core'], kind: 'pure' }).ok, true);
  assert.equal(defineBlockMeta({ id: 'x_block', deps: ['x_block'] }).ok, false);
  assert.equal(defineBlockMeta({ id: 'x_block', kind: 'weird' }).ok, false);
});

check('생명주기 init/update/dispose 멱등·dispose 누수 0', () => {
  let released = 0;
  const made = createLifecycleBlock(
    { id: 'life_block', version: 49, deps: ['common_module_core'], kind: 'lifecycle' },
    {
      init(ctx) { ctx.onDispose(() => { released += 1; }); ctx.onDispose(() => { released += 1; }); return { ok: true }; },
      update(input) { return { ok: true, echo: input }; },
    },
  );
  assert.equal(made.ok, true);
  const block = made.block;
  assert.equal(block.update(1).ok, false); // init 전 update 거부
  assert.equal(block.init({}).ok, true);
  assert.equal(block.init({}).already, true); // 멱등
  assert.equal(block.resourceCount(), 2);
  assert.equal(block.update(7).echo, 7);
  assert.equal(block.dispose().ok, true);
  assert.equal(block.resourceCount(), 0);
  assert.equal(released, 2);
  assert.equal(block.dispose().already, true); // 멱등
  assert.equal(block.update(1).ok, false); // dispose 후 거부
  assert.equal(createLifecycleBlock({ id: 'pure_block', kind: 'pure' }, {}).ok, false);
});

check('장부 정본 왕복: 정수 단위·십진 문자열은 상한까지 정확하다', () => {
  assert.equal(silverTextToUnits('287.20896'), 28720896000);
  assert.equal(unitsToSilverText(28720896000), '287.20896');
  assert.equal(silverTextToUnits(SILVER_MAX_TEXT), SILVER_MAX_UNITS);
  assert.equal(unitsToSilverText(SILVER_MAX_UNITS), SILVER_MAX_TEXT);
  assert.equal(unitsToSilverText(SILVER_MAX_UNITS - 1), '90071992.5474099');
  const restored = JSON.parse(JSON.stringify({ silverText: SILVER_MAX_TEXT, silverUnits: SILVER_MAX_UNITS }));
  assert.equal(parseSilverBalance(restored).silverUnits, SILVER_MAX_UNITS);
  assert.equal(silverDisplay(SILVER_MAX_TEXT), 90071992);
});

check('DOT 반례: Number 왕복 불가 구간은 fail-closed다', () => {
  // 9007199254740991을 Number 은화로 넣으면 ...990으로 깨지는 구간이라 거부.
  assert.equal(silverToUnits(9007199254740991), null);
  assert.equal(planSilverDelta({ silver: 9007199254740991, deltaSilver: 0 }).ok, false);
  // 90071992.5474099(Number)는 ±1 단위를 구분 못 해 레거시 입력 거부.
  assert.equal(silverToUnits(90071992.5474099), null);
  assert.equal(silverNumberIsExact(SILVER_MAX_UNITS), false);
  assert.equal(silverNumberIsExact(28720896000), true);
  // 정본 입력으로는 +1단위(10^-8)가 정확히 반영되고, 상한 초과는
  // 성공인데 잔액 불변이 아니라 잔액 불변 실패로 끝난다.
  const plusOne = planSilverDelta({ silverText: '90071992.5474099', deltaUnits: 1 });
  assert.equal(plusOne.ok, true);
  assert.equal(plusOne.nextSilverUnits, SILVER_MAX_UNITS);
  assert.equal(plusOne.nextSilverText, SILVER_MAX_TEXT);
  const over = planSilverDelta({ silverUnits: SILVER_MAX_UNITS, deltaUnits: 1 });
  assert.equal(over.ok, false);
  assert.equal(over.reason, 'save-capacity');
  assert.equal(over.silverUnits, SILVER_MAX_UNITS);
  // 센트 미만 레거시 증감(0.00000001)은 성공+무변화가 아니라 거부다.
  assert.equal(planSilverDelta({ silver: 90071992.5474099, deltaSilver: 0.00000001 }).ok, false);
  assert.equal(planSilverDelta({ silver: 10, deltaSilver: 0.00000001 }).reason, 'wallet-shape');
  const tiny = planSilverDelta({ silverText: '10', deltaUnits: 1 });
  assert.equal(tiny.nextSilverText, '10.00000001');
});

check('원자 커밋: 거래ID 필수·중복 지급 0·저장 실패 재시도 동일 계약', () => {
  assert.equal(COMMIT_CONTRACT.transactionIdRequired, true);
  const base = { silverText: '287.20896', deltaSilver: 10, receiptIds: [] };
  assert.equal(planSilverLedgerCommit(base).reason, 'transaction-id-required');
  assert.equal(planSilverLedgerCommit({ ...base, receiptId: 'x:y' }).reason, 'external-receipt-id');
  const planned = planSilverLedgerCommit({
    ...base, receipt: { prefix: 'block_reward:', parts: ['evt_1'] },
  });
  assert.equal(planned.ok, true);
  assert.equal(planned.paid, 10);
  assert.equal(planned.commit.silverText, '297.20896');
  assert.deepEqual([...planned.commit.receiptIds], ['block_reward:evt_1']);
  // 저장 실패 -> 옛 상태가 정본 -> 재접속 -> 같은 거래ID 재시도 = 같은 커밋.
  let saved = { silverText: '287.20896', receiptIds: [] };
  const retry = planSilverLedgerCommit({
    silverText: saved.silverText, deltaSilver: 10, receiptIds: saved.receiptIds,
    receipt: { prefix: 'block_reward:', parts: ['evt_1'] },
  });
  assert.deepEqual(retry.commit, planned.commit);
  // 저장 성공 -> 재접속 복원 -> 재시도는 중복 지급 0, 잔액·장부 불변.
  saved = JSON.parse(JSON.stringify({
    silverText: planned.commit.silverText, receiptIds: planned.commit.receiptIds,
  }));
  const again = planSilverLedgerCommit({
    silverText: saved.silverText, deltaSilver: 10, receiptIds: saved.receiptIds,
    receipt: { prefix: 'block_reward:', parts: ['evt_1'] },
  });
  assert.equal(again.duplicate, true);
  assert.equal(again.paid, 0);
  assert.equal(again.paidUnits, 0);
  assert.equal(again.commit.silverText, '297.20896');
  assert.deepEqual([...again.commit.receiptIds], ['block_reward:evt_1']);
});

check('결정론: 같은 커밋 입력은 같은 결과다', () => {
  const input = {
    silver: 287.20896, deltaSilver: 10, receiptIds: ['other_system:evt_9'],
    receipt: { prefix: 'block_reward:', parts: ['evt_1'] },
  };
  assert.deepEqual(planSilverLedgerCommit(input), planSilverLedgerCommit(input));
});

console.log(`\n${passed} pass, 0 fail`);
