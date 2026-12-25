import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODULE_ID, VERSION, OPENING_STEPS, CINEMA_ASSET_ID,
  CINEMA_APPROVED_DURATION_SEC, CINEMA_RECEIPT_CONTRACT,
  createCabinOpeningState, advanceCabinOpening, validateCabinCinemaReceipt,
} from '../modules/ai_cabin_opening_sequence_v1.js';

// #759 재생 FSM + #776 호스트 배선 증빙 canonical 형태의 시네마 receipt:
// attempt 원장 1:1 바인딩 + 승인 마스터 duration + 실제 진행 구간 포함.
const attemptEntry = (attemptId = 'attempt-cabin-0001', over = {}) => ({
  attemptId, triggerCount: 1, settleCount: 1, finalState: 'disposed',
  seenPersisted: true, inputRestored: true, cleanupDone: true, ...over,
});
const endedReceipt = (over = {}) => ({
  kind: 'cinema-playback', templateId: 'father_flashback',
  assetId: 'father-flashback.mp4', hostHook: 'act1_cottage_chest_flashback',
  event: 'ended', from: 'playing', to: 'ended',
  attemptId: 'attempt-cabin-0001', attemptLedger: [attemptEntry()],
  triggerCount: 1, settleCount: 1,
  seenPersisted: true, inputRestored: true, cleanupDone: true,
  ended: true, durationSec: 20.02, currentTimeSec: 20.02,
  playbackConfirmed: true, startPositionMs: 0, lastPositionMs: 20020,
  playedSpanMs: 20020, ...over,
});
const skipReceipt = (over = {}) => ({
  kind: 'cinema-playback', templateId: 'father_flashback',
  assetId: 'father-flashback.mp4', hostHook: 'act1_cottage_chest_flashback',
  event: 'skip', from: 'playing', to: 'skipped',
  attemptId: 'attempt-cabin-0001', attemptLedger: [attemptEntry()],
  triggerCount: 1, settleCount: 1,
  seenPersisted: true, inputRestored: true, cleanupDone: true,
  holdToSkipMs: 600, marksSeenOnSkip: true, ...over,
});
const claimReceipt = (over = {}) => ({
  kind: 'heirloom-claim', heirloomLevel: 1, chestOpened: true,
  granted: true, settleCount: 1, ...over,
});
const tooltipReceipt = (over = {}) => ({
  kind: 'heirloom-tooltip', heirloomLevel: 1, tooltipShown: true,
  settleCount: 1, ...over,
});
const exitReceipt = (over = {}) => ({
  kind: 'cabin-exit', destination: 'village', exited: true,
  settleCount: 1, ...over,
});

function toCinema() {
  let s = createCabinOpeningState().state;
  s = advanceCabinOpening(s, { action: 'next' }).state;
  return advanceCabinOpening(s, { action: 'next' }).state;
}
function toChest(receipt = endedReceipt(), action = 'cinema_ended') {
  return advanceCabinOpening(toCinema(), { action, receipt }).state;
}
function toClaimed() {
  return advanceCabinOpening(toChest(), { action: 'claim_heirloom', receipt: claimReceipt() }).state;
}
function toTooltip() {
  return advanceCabinOpening(toClaimed(), { action: 'show_heirloom_tooltip', receipt: tooltipReceipt() }).state;
}
const clone = (v) => JSON.parse(JSON.stringify(v));

test('v1.2.0: ended receipt -> claim -> tooltip -> exit 순차 완료, seq 1..4', () => {
  assert.equal(MODULE_ID, 'ai_cabin_opening_sequence_v1');
  assert.equal(VERSION, '1.2.0');
  assert.deepEqual([...OPENING_STEPS], [
    'bed_wakeup_closeup', 'look_at_chest', 'chest_closeup_cinema',
    'open_chest_heirloom', 'exit_to_village',
  ]);
  const cin = toCinema();
  assert.equal(cin.step, 'chest_closeup_cinema');
  assert.equal(cin.cinemaAssetId, CINEMA_ASSET_ID);
  // receipt 없는 next 로 시네마 통과 불가
  assert.equal(advanceCabinOpening(cin, { action: 'next' }).reason, 'CINEMA_RECEIPT_REQUIRED');
  assert.equal(advanceCabinOpening(cin, { action: 'cinema_ended' }).reason, 'CINEMA_RECEIPT_REQUIRED');
  const chest = advanceCabinOpening(cin, { action: 'cinema_ended', receipt: endedReceipt() });
  assert.equal(chest.ok, true);
  assert.deepEqual([...chest.events], ['CINEMA_COMPLETED', 'STEP:open_chest_heirloom']);
  assert.equal(chest.state.cinemaSkipped, false);
  assert.equal(chest.state.receipts.cinema.seq, 1);
  // 수령 전 설명/이탈 불가, 수령 receipt 없으면 불가
  assert.equal(advanceCabinOpening(chest.state, { action: 'show_heirloom_tooltip', receipt: tooltipReceipt() }).reason, 'HEIRLOOM_NOT_CLAIMED');
  assert.equal(advanceCabinOpening(chest.state, { action: 'exit_to_village', receipt: exitReceipt() }).reason, 'HEIRLOOM_NOT_CLAIMED');
  assert.equal(advanceCabinOpening(chest.state, { action: 'claim_heirloom' }).ok, false);
  const claimed = advanceCabinOpening(chest.state, { action: 'claim_heirloom', receipt: claimReceipt() });
  assert.equal(claimed.state.heirloomGranted, true);
  assert.equal(claimed.state.heirloomTooltipShown, false); // 설명은 별도 단계
  assert.equal(claimed.state.receipts.heirloomClaim.seq, 2);
  assert.equal(advanceCabinOpening(claimed.state, { action: 'claim_heirloom', receipt: claimReceipt() }).reason, 'HEIRLOOM_ALREADY_CLAIMED');
  // 설명 전 이탈 불가 (receipt 있어도, next 로도)
  assert.equal(advanceCabinOpening(claimed.state, { action: 'exit_to_village', receipt: exitReceipt() }).reason, 'HEIRLOOM_TOOLTIP_NOT_SHOWN');
  assert.equal(advanceCabinOpening(claimed.state, { action: 'next' }).reason, 'EXIT_RECEIPT_REQUIRED');
  const tip = advanceCabinOpening(claimed.state, { action: 'show_heirloom_tooltip', receipt: tooltipReceipt() });
  assert.equal(tip.state.heirloomTooltipShown, true);
  assert.equal(tip.state.receipts.heirloomTooltip.seq, 3);
  assert.equal(advanceCabinOpening(tip.state, { action: 'show_heirloom_tooltip', receipt: tooltipReceipt() }).reason, 'TOOLTIP_ALREADY_SHOWN');
  assert.equal(advanceCabinOpening(tip.state, { action: 'exit_to_village' }).reason, 'EXIT_RECEIPT_REQUIRED');
  const done = advanceCabinOpening(tip.state, { action: 'exit_to_village', receipt: exitReceipt() });
  assert.equal(done.ok, true);
  assert.equal(done.state.completed, true);
  assert.equal(done.state.step, 'exit_to_village');
  assert.equal(done.state.receipts.cabinExit.seq, 4);
  assert.equal(advanceCabinOpening(done.state, { action: 'next' }).reason, 'SEQUENCE_ALREADY_COMPLETED');
  assert.equal(Object.isFrozen(done.state), true);
  assert.equal(Object.isFrozen(done.state.receipts.cinema), true);
});

test('skip receipt 경로: cinemaSkipped 와 receipt event 일치', () => {
  const skipped = advanceCabinOpening(toCinema(), { action: 'skip_cinema', receipt: skipReceipt() });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.state.cinemaSkipped, true);
  assert.equal(skipped.state.receipts.cinema.event, 'skip');
  assert.deepEqual([...skipped.events], ['CINEMA_SKIPPED', 'STEP:open_chest_heirloom']);
  // loading/paused 에서의 skip 도 FSM 허용
  for (const from of ['loading', 'paused']) {
    assert.equal(advanceCabinOpening(toCinema(), { action: 'skip_cinema', receipt: skipReceipt({ from }) }).ok, true, from);
  }
  // action 과 receipt event 불일치 거부
  assert.equal(advanceCabinOpening(toCinema(), { action: 'skip_cinema', receipt: endedReceipt() }).ok, false);
  assert.equal(advanceCabinOpening(toCinema(), { action: 'cinema_ended', receipt: skipReceipt() }).ok, false);
});

test('닷 반례: stepIndex3/heirloomGranted 조작 state 완료 차단', () => {
  const chest = toChest();
  // 플래그만 켠 조작 (receipt 없음)
  const forged1 = clone(chest);
  forged1.heirloomGranted = true;
  forged1.heirloomTooltipShown = true;
  assert.equal(advanceCabinOpening(forged1, { action: 'exit_to_village', receipt: exitReceipt() }).reason, 'INVALID_STATE');
  assert.equal(advanceCabinOpening(forged1, { action: 'next' }).reason, 'INVALID_STATE');
  // 처음부터 stepIndex3 + granted 로 점프
  const forged2 = clone(createCabinOpeningState().state);
  forged2.stepIndex = 3;
  forged2.step = 'open_chest_heirloom';
  forged2.cinemaAssetId = CINEMA_ASSET_ID;
  forged2.heirloomGranted = true;
  forged2.heirloomTooltipShown = true;
  assert.equal(advanceCabinOpening(forged2, { action: 'exit_to_village', receipt: exitReceipt() }).reason, 'INVALID_STATE');
  // 완료 상태 위조 (step4/completed, receipt 없음)
  const forged3 = clone(forged2);
  forged3.stepIndex = 4;
  forged3.step = 'exit_to_village';
  forged3.completed = true;
  assert.equal(advanceCabinOpening(forged3, { action: 'next' }).reason, 'INVALID_STATE');
  // 구버전(v1.0) state: receipts 필드 없음
  const legacy = {
    stepIndex: 3, step: 'open_chest_heirloom', cinemaAssetId: CINEMA_ASSET_ID,
    cinemaSkipped: false, heirloomGranted: true, heirloomTooltipShown: true, completed: false,
  };
  assert.equal(advanceCabinOpening(legacy, { action: 'next' }).reason, 'INVALID_STATE');
  // receipt 순서/seq 변조: 설명 receipt만 있고 수령 receipt 없음
  const forged4 = clone(toTooltip());
  forged4.receipts.heirloomClaim = null;
  forged4.heirloomGranted = false;
  assert.equal(advanceCabinOpening(forged4, { action: 'exit_to_village', receipt: exitReceipt() }).reason, 'INVALID_STATE');
  const forged5 = clone(toClaimed());
  forged5.receipts.heirloomClaim.seq = 3;
  assert.equal(advanceCabinOpening(forged5, { action: 'show_heirloom_tooltip', receipt: tooltipReceipt() }).reason, 'INVALID_STATE');
  // cinemaSkipped 플래그와 receipt event 불일치
  const forged6 = clone(toChest(skipReceipt(), 'skip_cinema'));
  forged6.cinemaSkipped = false;
  assert.equal(advanceCabinOpening(forged6, { action: 'claim_heirloom', receipt: claimReceipt() }).reason, 'INVALID_STATE');
  // step 문자열/stepIndex 불일치, extra 키, 타입 강제변환 금지
  const forged7 = clone(toChest());
  forged7.step = 'exit_to_village';
  assert.equal(advanceCabinOpening(forged7, { action: 'claim_heirloom', receipt: claimReceipt() }).reason, 'INVALID_STATE');
  const forged8 = clone(toChest());
  forged8.extra = 1;
  assert.equal(advanceCabinOpening(forged8, { action: 'claim_heirloom', receipt: claimReceipt() }).reason, 'INVALID_STATE');
  const forged9 = clone(toChest());
  forged9.heirloomGranted = 'true';
  assert.equal(advanceCabinOpening(forged9, { action: 'claim_heirloom', receipt: claimReceipt() }).reason, 'INVALID_STATE');
});

test('닷 반례: 시네마 receipt 위조/미달 차단 (#759/#776 형태)', () => {
  const cin = toCinema();
  const bad = [
    endedReceipt({ from: 'loading' }), // FSM: loading->ended 불가
    endedReceipt({ from: 'paused' }),
    endedReceipt({ to: 'skipped' }),
    endedReceipt({ ended: false }),
    endedReceipt({ currentTimeSec: 3 }), // 끝까지 재생 안 됨
    endedReceipt({ currentTimeSec: 19.7, lastPositionMs: 19700, playedSpanMs: 19700 }), // duration-0.25 미만
    endedReceipt({ currentTimeSec: 25 }),
    endedReceipt({ durationSec: 0 }),
    endedReceipt({ durationSec: NaN }),
    endedReceipt({ currentTimeSec: '20' }),
    endedReceipt({ assetId: 'other.mp4' }),
    endedReceipt({ templateId: 'goddess_descent' }),
    endedReceipt({ hostHook: 'wrong' }),
    endedReceipt({ settleCount: 0 }),
    endedReceipt({ settleCount: 2 }), // settle-once 위반
    endedReceipt({ triggerCount: 0 }),
    endedReceipt({ seenPersisted: false }),
    endedReceipt({ inputRestored: false }),
    endedReceipt({ cleanupDone: false }),
    endedReceipt({ seq: 1 }), // 입력 receipt에 seq 금지
    endedReceipt({ extra: 1 }),
    skipReceipt({ holdToSkipMs: 599 }),
    skipReceipt({ holdToSkipMs: '600' }),
    skipReceipt({ marksSeenOnSkip: false }),
    skipReceipt({ from: 'idle' }),
    skipReceipt({ from: 'ended' }),
    null, 'ended', 42, [],
  ];
  for (const receipt of bad) {
    const action = receipt && receipt.event === 'skip' ? 'skip_cinema' : 'cinema_ended';
    assert.equal(advanceCabinOpening(cin, { action, receipt }).ok, false, JSON.stringify(receipt));
  }
  const missing = endedReceipt();
  delete missing.cleanupDone;
  assert.equal(advanceCabinOpening(cin, { action: 'cinema_ended', receipt: missing }).ok, false);
  // 경계: 종료 0.25초 이내, 홀드 정확히 600ms 허용
  assert.equal(advanceCabinOpening(cin, { action: 'cinema_ended', receipt: endedReceipt({ currentTimeSec: 19.77, lastPositionMs: 19770, playedSpanMs: 19770 }) }).ok, true);
  assert.equal(advanceCabinOpening(cin, { action: 'skip_cinema', receipt: skipReceipt({ holdToSkipMs: 600 }) }).ok, true);
});

test('닷 반례: 수령/설명/이탈 receipt 위조 차단', () => {
  const chest = toChest();
  for (const receipt of [
    claimReceipt({ heirloomLevel: 12 }), claimReceipt({ chestOpened: false }),
    claimReceipt({ granted: false }), claimReceipt({ settleCount: 2 }),
    claimReceipt({ seq: 2 }), claimReceipt({ extra: 1 }), tooltipReceipt(), null,
  ]) {
    assert.equal(advanceCabinOpening(chest, { action: 'claim_heirloom', receipt }).ok, false, JSON.stringify(receipt));
  }
  const claimed = toClaimed();
  for (const receipt of [
    tooltipReceipt({ tooltipShown: false }), tooltipReceipt({ heirloomLevel: 0 }),
    claimReceipt(), null,
  ]) {
    assert.equal(advanceCabinOpening(claimed, { action: 'show_heirloom_tooltip', receipt }).ok, false, JSON.stringify(receipt));
  }
  const tip = toTooltip();
  for (const receipt of [
    exitReceipt({ destination: 'dungeon' }), exitReceipt({ exited: false }),
    exitReceipt({ settleCount: 0 }), tooltipReceipt(), null,
  ]) {
    assert.equal(advanceCabinOpening(tip, { action: 'exit_to_village', receipt }).ok, false, JSON.stringify(receipt));
  }
  // receipt를 next에 붙여 우회 시도
  assert.equal(advanceCabinOpening(tip, { action: 'next', receipt: exitReceipt() }).ok, false);
});

test('닷 반례: state/input/receipt Proxy 스냅샷 일관성 (get trap 미호출·TOCTOU 차단)', () => {
  // get trap이 매번 다른 값을 줘도 스냅샷(descriptor) 값만으로 판정
  const real = clone(toChest());
  let getCalls = 0;
  const proxyState = new Proxy(real, {
    get() { getCalls += 1; return 4; },
  });
  const r1 = advanceCabinOpening(proxyState, { action: 'claim_heirloom', receipt: claimReceipt() });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.stepIndex, 3);
  assert.equal(getCalls, 0);
  // descriptor가 조작 값(step3+granted, receipt 없음)이면 get이 정상이어도 차단
  const forged = clone(real);
  forged.heirloomGranted = true;
  const proxyForged = new Proxy(forged, { get: (t, k) => t[k] });
  assert.equal(advanceCabinOpening(proxyForged, { action: 'exit_to_village', receipt: exitReceipt() }).reason, 'INVALID_STATE');
  // state getter는 실행하지 않고 거부
  let getterCalls = 0;
  const getterState = clone(real);
  Object.defineProperty(getterState, 'heirloomGranted', {
    enumerable: true, get() { getterCalls += 1; return true; },
  });
  assert.equal(advanceCabinOpening(getterState, { action: 'claim_heirloom', receipt: claimReceipt() }).reason, 'INVALID_STATE');
  assert.equal(getterCalls, 0);
  // 던지는 Proxy / revoked Proxy state·input·receipt 모두 throw 없이 fail-closed
  const throwing = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(advanceCabinOpening(throwing, { action: 'next' }).ok, false);
  assert.equal(advanceCabinOpening(real, throwing).ok, false);
  assert.equal(advanceCabinOpening(toCinema(), { action: 'cinema_ended', receipt: throwing }).ok, false);
  const revoked = Proxy.revocable(clone(real), {});
  revoked.revoke();
  assert.equal(advanceCabinOpening(revoked.proxy, { action: 'next' }).ok, false);
  // receipt Proxy: get trap이 던져도 descriptor 스냅샷으로만 판정
  let receiptGetCalls = 0;
  const proxyReceipt = new Proxy(endedReceipt(), {
    get() { receiptGetCalls += 1; throw new Error('get'); },
  });
  assert.equal(advanceCabinOpening(toCinema(), { action: 'cinema_ended', receipt: proxyReceipt }).ok, true);
  assert.equal(receiptGetCalls, 0);
  // event 사전조회와 스냅샷이 다른 Proxy receipt 거부
  let eventReads = 0;
  const flipReceipt = new Proxy(endedReceipt(), {
    getOwnPropertyDescriptor(target, key) {
      const desc = Object.getOwnPropertyDescriptor(target, key);
      if (key === 'event') {
        eventReads += 1;
        if (eventReads > 1) return { ...desc, value: 'skip' };
      }
      return desc;
    },
  });
  assert.equal(advanceCabinOpening(toCinema(), { action: 'cinema_ended', receipt: flipReceipt }).ok, false);
  // 상속 속성으로 state 채우기 금지, symbol 키 금지
  const inherited = Object.create(clone(real));
  assert.equal(advanceCabinOpening(inherited, { action: 'claim_heirloom', receipt: claimReceipt() }).ok, false);
  const symbolState = clone(real);
  symbolState[Symbol('x')] = 1;
  assert.equal(advanceCabinOpening(symbolState, { action: 'claim_heirloom', receipt: claimReceipt() }).ok, false);
});

test('입력 불변·receipt 복사본 보관·잘못된 단계 action', () => {
  const cin = toCinema();
  const receipt = endedReceipt();
  const before = JSON.stringify(receipt);
  const out = advanceCabinOpening(cin, { action: 'cinema_ended', receipt });
  assert.equal(JSON.stringify(receipt), before);
  assert.equal(Object.isFrozen(receipt), false); // 호스트 객체를 동결하지 않음
  assert.notEqual(out.state.receipts.cinema, receipt);
  receipt.event = 'skip'; // 이후 호스트 변조가 저장된 receipt에 영향 없음
  assert.equal(out.state.receipts.cinema.event, 'ended');
  const s0 = createCabinOpeningState().state;
  assert.equal(advanceCabinOpening(s0, { action: 'skip_cinema', receipt: skipReceipt() }).reason, 'NOT_IN_CINEMA');
  assert.equal(advanceCabinOpening(s0, { action: 'claim_heirloom', receipt: claimReceipt() }).reason, 'NOT_AT_CHEST_OPEN_STEP');
  assert.equal(advanceCabinOpening(s0, { action: 'bogus' }).ok, false);
  assert.equal(advanceCabinOpening(s0, null).ok, false);
  assert.equal(advanceCabinOpening(null, { action: 'next' }).ok, false);
  const badInput = {};
  Object.defineProperty(badInput, 'action', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(advanceCabinOpening(s0, badInput).ok, false);
});

test('닷 HOLD 8070749446: canonical receipt 반례 (999/1·1ms 종료·attempt 바인딩)', () => {
  const cin = toCinema();
  assert.equal(CINEMA_APPROVED_DURATION_SEC, 20.02);
  assert.equal(CINEMA_RECEIPT_CONTRACT.verified, false);
  assert.equal(CINEMA_RECEIPT_CONTRACT.applied, false);
  // 닷 반례 원문: triggerCount=999, settleCount=1, durationSec=.001,
  // currentTimeSec=0, ended=true — 통과하면 안 된다.
  const dot = endedReceipt({
    triggerCount: 999, settleCount: 1, durationSec: 0.001,
    currentTimeSec: 0, ended: true,
    lastPositionMs: 0, playedSpanMs: 0,
  });
  assert.equal(advanceCabinOpening(cin, { action: 'cinema_ended', receipt: dot }).ok, false);
  assert.equal(validateCabinCinemaReceipt(dot).ok, false);
  const bad = [
    endedReceipt({ triggerCount: 999 }), // 원장 합과 불일치 (999/1)
    endedReceipt({ triggerCount: 2, settleCount: 2 }), // 원장 1건인데 합계 2/2
    endedReceipt({ // attemptId가 원장에 없음 (바인딩 실패)
      attemptId: 'attempt-cabin-9999',
    }),
    endedReceipt({ // 원장 항목 자체가 1:1 위반
      attemptLedger: [attemptEntry('attempt-cabin-0001', { triggerCount: 999 })],
    }),
    endedReceipt({ // 중복 attempt 원장
      triggerCount: 2, settleCount: 2,
      attemptLedger: [attemptEntry(), attemptEntry()],
    }),
    endedReceipt({ attemptLedger: [] }),
    endedReceipt({ attemptId: 'x' }), // attemptId 형식 위반
    endedReceipt({ durationSec: 0.001, currentTimeSec: 0, lastPositionMs: 0, playedSpanMs: 0 }),
    endedReceipt({ durationSec: 19, currentTimeSec: 19, lastPositionMs: 19000, playedSpanMs: 19000 }),
    endedReceipt({ durationSec: 21, currentTimeSec: 21, lastPositionMs: 21000, playedSpanMs: 21000 }),
    endedReceipt({ currentTimeSec: 0, lastPositionMs: 0, playedSpanMs: 0 }), // 진행 없음
    endedReceipt({ // 끝 근처에서 시작해 잠깐만 재생 (restore receipt 없음)
      startPositionMs: 19950, lastPositionMs: 20020, playedSpanMs: 70,
    }),
    endedReceipt({ playedSpanMs: 100 }), // span != last-start
    endedReceipt({ playbackConfirmed: false }),
    endedReceipt({ lastPositionMs: 10000, playedSpanMs: 10000 }), // currentTime과 불일치
    skipReceipt({ triggerCount: 999 }), // skip도 1:1 바인딩 적용
    skipReceipt({ attemptId: 'attempt-cabin-9999' }),
  ];
  for (const receipt of bad) {
    const action = receipt.event === 'skip' ? 'skip_cinema' : 'cinema_ended';
    assert.equal(advanceCabinOpening(cin, { action, receipt }).ok, false, JSON.stringify(receipt));
    assert.equal(validateCabinCinemaReceipt(receipt).ok, false, JSON.stringify(receipt));
  }
  // canonical 정상: attempt 2건 각각 1:1이면 합계 2/2 허용 (#759 규칙)
  const twoAttempts = endedReceipt({
    attemptId: 'attempt-cabin-0002', triggerCount: 2, settleCount: 2,
    attemptLedger: [attemptEntry('attempt-cabin-0001'), attemptEntry('attempt-cabin-0002')],
  });
  assert.equal(advanceCabinOpening(cin, { action: 'cinema_ended', receipt: twoAttempts }).ok, true);
  // 자체 검증 함수: 통과해도 verified/applied=false 유지
  const checked = validateCabinCinemaReceipt(endedReceipt());
  assert.equal(checked.ok, true);
  assert.equal(checked.verified, false);
  assert.equal(checked.applied, false);
  const out = advanceCabinOpening(cin, { action: 'cinema_ended', receipt: endedReceipt() });
  assert.equal(out.verified, false);
  assert.equal(out.applied, false);
  // 저장된 receipt 변조(999/1로 편집)된 state도 재검증에서 탈락
  const tampered = clone(out.state);
  tampered.receipts.cinema.triggerCount = 999;
  assert.equal(
    advanceCabinOpening(tampered, { action: 'claim_heirloom', receipt: claimReceipt() }).reason,
    'INVALID_STATE',
  );
});
