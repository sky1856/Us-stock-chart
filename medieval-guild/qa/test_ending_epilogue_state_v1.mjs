import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const E = createRequire(import.meta.url)('../modules/ending_epilogue_state_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };
function play(upto = E.STAGES.length) {
  let s = E.createState().state;
  for (const stage of E.STAGES.slice(0, upto)) {
    const r = E.advanceStage(s, stage.id, `receipt-${stage.id}`);
    assert.equal(r.ok, true, stage.id);
    s = r.state;
  }
  return s;
}

test('카탈로그: 5막 6단계 순서(공성→시가전→정화→구출→임명→결혼식)', () => {
  assert.deepEqual(E.STAGES.map((s) => s.id), [
    'outer_siege', 'courtyard_street_battle', 'great_hall_father_purify',
    'rescue_king', 'appoint_lord', 'arden_princess_wedding',
  ]);
  assert.ok(E.STAGES[5].titleKo.includes('아르덴 공주님 결혼식'));
  assert.ok(E.STAGES[2].titleKo.includes('아버지 보스 정화'));
});
test('전체 진행: 단계별 플래그·해금 누적', () => {
  let s = play(2);
  let sum = E.getSummary(s);
  assert.equal(sum.fatherPurified, false); assert.equal(sum.nextStageId, 'great_hall_father_purify');
  s = E.advanceStage(s, 'great_hall_father_purify', 'receipt-great_hall_father_purify').state;
  sum = E.getSummary(s);
  assert.equal(sum.fatherPurified, true); assert.equal(sum.kingRescued, false);
  s = play(5);
  sum = E.getSummary(s);
  assert.deepEqual([sum.kingRescued, sum.lordAppointed, sum.marriedArden], [true, true, false]);
  assert.ok(sum.unlocks.includes('lord_title'));
});
test('결혼식 완료: epilogue_complete·자유 플레이 해금(아직 진입 전)', () => {
  const r = E.advanceStage(play(5), 'arden_princess_wedding', 'receipt-arden_princess_wedding');
  assert.equal(r.ok, true);
  assert.equal(r.info.epilogueComplete, true);
  assert.equal(r.info.freePlayUnlocked, true);
  assert.deepEqual(r.info.unlocks, ['married_arden', 'free_play_unlock']);
  const sum = E.getSummary(r.state);
  assert.equal(sum.mode, 'epilogue_complete');
  assert.equal(sum.inFreePlay, false);
  assert.equal(sum.progressBasisPoints, 10000);
  assert.equal(sum.nextStageId, null);
});
test('자유 플레이 전환: 활동 해금 1회, 이후 상태 유지', () => {
  const r = E.enterFreePlay(play());
  assert.equal(r.ok, true); assert.equal(r.info.changed, true);
  assert.deepEqual(r.info.activities, [...E.FREE_PLAY_ACTIVITIES]);
  const sum = E.getSummary(r.state);
  assert.equal(sum.mode, 'free_play'); assert.equal(sum.inFreePlay, true);
  assert.equal(sum.freePlayEntryCount, 1);
  assert.equal(sum.marriedArden, true); assert.equal(sum.lordAppointed, true);
  assert.ok(sum.unlocks.includes('free_play'));
});
test('자유 플레이 조기 진입 거부(남은 단계 안내)', () => {
  for (const upto of [0, 3, 5]) {
    const s = play(upto);
    const r = E.enterFreePlay(s);
    assert.equal(r.ok, false); assert.equal(r.reason, 'free-play-locked');
    assert.equal(r.state, s);
    assert.equal(r.info.remainingStageIds.length, 6 - upto);
  }
});
test('건너뛰기 거부: 왕 구출/결혼식 선행 불가', () => {
  const s = E.createState().state;
  const r = E.advanceStage(s, 'rescue_king', 'receipt-rescue_king');
  assert.equal(r.ok, false); assert.equal(r.reason, 'out-of-order');
  assert.equal(r.info.expectedStageId, 'outer_siege'); assert.equal(r.state, s);
  assert.equal(E.advanceStage(play(4), 'arden_princess_wedding', 'receipt-wedding').reason, 'out-of-order');
});
test('멱등: 완료 단계·자유 플레이 재전송 무변화·해금 재지급 없음', () => {
  const s = play(3);
  const again = E.advanceStage(s, 'outer_siege', 'receipt-outer_siege');
  assert.equal(again.ok, true); assert.equal(again.info.changed, false);
  assert.equal(again.state, s); assert.deepEqual(again.info.unlocks, []);
  const free = E.enterFreePlay(play()).state;
  const againFree = E.enterFreePlay(free);
  assert.equal(againFree.info.changed, false); assert.equal(againFree.state, free);
  assert.deepEqual(againFree.info.activities, []);
  // 자유 플레이 중 과거 단계 재전송도 역행 없이 무변화
  assert.equal(E.advanceStage(free, 'arden_princess_wedding', 'receipt-arden_princess_wedding').state, free);
  assert.equal(E.getSummary(free).mode, 'free_play');
});
test('역행/미지 이벤트 거부', () => {
  const s = play(2);
  for (const ev of [{ kind: 'revert' }, { kind: 'reset' }, { kind: 'return_to_story' },
    { kind: 'advance', stageId: 'nope' }, { kind: 'enter_free_play', extra: 1 }, null, {}]) {
    const r = E.applyEvent(s, ev);
    assert.equal(r.ok, false, JSON.stringify(ev));
    assert.equal(r.state, s);
  }
});
test('직렬화 복원: 중간/에필로그/자유 플레이 JSON 왕복', () => {
  for (const s of [play(2), play(), E.enterFreePlay(play()).state]) {
    const snap = E.snapshotState(s).snapshot;
    const restored = E.restoreState(JSON.parse(JSON.stringify(snap)));
    assert.equal(restored.ok, true);
    assert.deepEqual(restored.state, s);
  }
  const restored = E.restoreState(JSON.parse(JSON.stringify(E.snapshotState(play(2)).snapshot))).state;
  assert.equal(E.advanceStage(restored, 'great_hall_father_purify', 'receipt-great_hall_father_purify').ok, true);
});
test('복원 위조 거부: 모드/인덱스/진입횟수 모순', () => {
  const snap = E.snapshotState(play(2)).snapshot;
  const forge = (fn) => { const c = JSON.parse(JSON.stringify(snap)); fn(c); return E.restoreState(c).ok; };
  assert.equal(forge((c) => { c.mode = 'free_play'; c.freePlayEntryCount = 1; }), false);
  assert.equal(forge((c) => { c.stageIndex = 6; }), false); // story 모드와 모순
  assert.equal(forge((c) => { c.stageIndex = 7; }), false);
  assert.equal(forge((c) => { c.freePlayEntryCount = 2; }), false);
  assert.equal(forge((c) => { c.extra = 1; }), false);
  const freeSnap = JSON.parse(JSON.stringify(E.snapshotState(E.enterFreePlay(play()).state).snapshot));
  freeSnap.freePlayEntryCount = 0;
  assert.equal(E.restoreState(freeSnap).ok, false);
  assert.equal(E.restoreState(null).state, null);
});
test('fail-closed·입력 무변형·동결·결정론·순수성', () => {
  assert.equal(E.advanceStage(null, 'outer_siege', 'receipt-outer_siege').state, null);
  const evil = {}; Object.defineProperty(evil, 'kind', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(E.applyEvent(E.createState().state, evil).ok, false);
  const s = E.createState().state;
  const r = E.advanceStage(s, 'outer_siege', 'receipt-outer_siege');
  assert.equal(s.stageIndex, 0); assert.equal(Object.isFrozen(r.state), true);
  assert.deepEqual(play(), play());
  const src = readFileSync(new URL('../modules/ending_epilogue_state_v1.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|\bDate\b|document\.|window\./.test(src));
});

test('닷 반례: 완료 영수증 없이 단계 ID만으로는 진행/해금 불가', () => {
  const s = E.createState().state;
  for (const bad of [undefined, null, '', '  ', 123]) {
    const r = E.advanceStage(s, 'outer_siege', bad);
    assert.equal(r.ok, false); assert.equal(r.reason, 'completion-receipt-required');
    assert.equal(r.state, s);
  }
  assert.equal(E.applyEvent(s, { kind: 'advance', stageId: 'outer_siege' }).ok, false);
});
test('닷 반례: 영수증 없는 snapshot stageIndex 0→6/mode 위조 복원·자유 플레이 차단', () => {
  const snap = JSON.parse(JSON.stringify(E.snapshotState(E.createState().state).snapshot));
  snap.stageIndex = 6; snap.mode = 'epilogue_complete';
  assert.equal(E.restoreState(snap).ok, false); // completionReceipts=[]와 모순
  const noReceipts = JSON.parse(JSON.stringify(E.snapshotState(play()).snapshot));
  delete noReceipts.completionReceipts;
  assert.equal(E.restoreState(noReceipts).ok, false);
  const wrongOrder = JSON.parse(JSON.stringify(E.snapshotState(play()).snapshot));
  wrongOrder.completionReceipts.reverse();
  assert.equal(E.restoreState(wrongOrder).ok, false);
  const dup = JSON.parse(JSON.stringify(E.snapshotState(play()).snapshot));
  dup.completionReceipts[5].receiptId = dup.completionReceipts[0].receiptId;
  assert.equal(E.restoreState(dup).ok, false);
  // 위조 state를 직접 넣어도 guard에서 차단돼 자유 플레이 진입 불가
  const forged = { schema: E.MODULE_ID, version: E.VERSION, stageIndex: 6,
    mode: 'epilogue_complete', freePlayEntryCount: 0, completionReceipts: [] };
  const r = E.enterFreePlay(forged);
  assert.equal(r.ok, false); assert.equal(r.state, null);
});
test('완료 영수증 결합: 재사용/교체 차단, 요약·스냅샷에 영수증 보존', () => {
  const s1 = E.advanceStage(E.createState().state, 'outer_siege', 'receipt-A').state;
  assert.equal(E.advanceStage(s1, 'courtyard_street_battle', 'receipt-A').reason,
    'completion-receipt-reused');
  assert.equal(E.advanceStage(s1, 'outer_siege', 'receipt-B').reason,
    'completion-receipt-mismatch');
  assert.deepEqual(E.getSummary(play()).completionReceipts.map((x) => x.stageId),
    E.STAGES.map((x) => x.id));
  const restored = E.restoreState(JSON.parse(JSON.stringify(E.snapshotState(play()).snapshot)));
  assert.equal(restored.ok, true);
  assert.equal(E.enterFreePlay(restored.state).ok, true);
});
test('닷 반례: mutable 입력 state를 실패/멱등 반환이 동결하지 않음', () => {
  const snap = JSON.parse(JSON.stringify(E.snapshotState(play(2)).snapshot));
  delete snap.kind;
  assert.equal(Object.isFrozen(snap), false);
  const failR = E.advanceStage(snap, 'rescue_king', 'receipt-rescue_king');
  assert.equal(failR.ok, false); assert.equal(failR.state, snap);
  assert.equal(Object.isFrozen(snap), false);
  assert.equal(Object.isFrozen(snap.completionReceipts), false);
  const idemR = E.advanceStage(snap, 'outer_siege', 'receipt-outer_siege');
  assert.equal(idemR.ok, true); assert.equal(idemR.info.changed, false);
  assert.equal(Object.isFrozen(snap), false);
  snap.stageIndex = 99;
  assert.equal(snap.stageIndex, 99);
});

const failed = results.filter((r) => !r.pass);
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: E.MODULE_ID, results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ' :: ' + r.error : ''}`); console.log(`${results.length - failed.length}/${results.length} passed`); }
process.exit(failed.length ? 1 : 0);
