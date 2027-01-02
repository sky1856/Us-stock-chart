import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const H = createRequire(import.meta.url)('../modules/hometown_block_build_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };
const OWNER = 'owner_1';
let iseq = 0; let rseq = 0; let lastIntent = null;
const issued = new Map();
const planPlace = (st, inp) => { lastIntent = `intent_${++iseq}`; return H.planPlace(st, { intentId: lastIntent, ...inp }); };
const planUpgrade = (st, inp) => { lastIntent = `intent_${++iseq}`; return H.planUpgrade(st, { intentId: lastIntent, ...inp }); };
const planRemove = (st, inp) => { lastIntent = `intent_${++iseq}`; return H.planRemove(st, { intentId: lastIntent, ...inp }); };
const receipt = (id, kind, plotId, blockType, extra = {}) => {
  const tiers = { place: [0, 1], upgrade: [1, 2], remove: [1, 0] }[kind];
  const r = { receiptId: id, intentId: extra.intentId ?? lastIntent, ownerId: extra.ownerId ?? OWNER, adapterId: 'wall_defense_build_v1', adapterVersion: extra.adapterVersion ?? '1.0.0', externalRevision: extra.externalRevision ?? ++rseq, kind, plotId, blockType, fromTier: extra.fromTier ?? tiers[0], toTier: extra.toTier ?? tiers[1], rotation: extra.rotation ?? 0, confirmed: true };
  issued.set(id, r);
  return { receipt: r };
};
const mk = () => H.createState({ ownerId: OWNER }).state;

test('메타: #732 확장·중복원장 금지 명시', () => {
  assert.equal(H.BLOCK_META.extends, 'wall_defense_build_v1 (#732)');
  assert.equal(H.BLOCK_META.ownsResourceLedger, false);
  assert.equal(H.BLOCK_META.ownsBuildingLedger, false);
  assert.equal(H.BLOCK_META.duplicateLedgerForbidden, true);
  assert.equal(H.BLOCK_META.emitsIntentsOnly, true);
});
test('표: 부지12·블록8·비용 필드 없음(원장 중복 방지)', () => {
  assert.equal(H.listPlots().length, 12);
  assert.equal(H.listBlockTypes().length, 8);
  for (const b of H.listBlockTypes()) assert.equal('cost' in b, false);
});
test('생성: 빈 상태, 원장 키 입력 거부', () => {
  const s = mk();
  assert.deepEqual(s.placements, []);
  assert.equal(H.createState({ resources: { wood: 9 } }).reason, 'duplicate-ledger-forbidden');
  assert.equal(H.createState({ gold: 1 }).reason, 'duplicate-ledger-forbidden');
  assert.equal(H.createState({ foo: 1 }).reason, 'invalid-input');
  assert.equal(H.createState({}).reason, 'invalid-input'); // ownerId 필수
  assert.equal(H.createState({ ownerId: 'Bad Owner' }).reason, 'invalid-owner-id');
  assert.equal(s.ownerId, OWNER);
});
test('계획→영수증 확정: 민가 배치, 의도만으로는 미반영', () => {
  const s0 = mk();
  const p = planPlace(s0, { plotId: 'plot_01', blockType: 'house', rotation: 90 });
  assert.equal(p.ok, true); assert.equal(p.state.placements.length, 0);
  assert.equal(p.info.intent.requiresExternalConfirm, true);
  assert.equal(p.info.intent.ledgerOwner, 'wall_defense_build_v1');
  const c = H.confirmIntent(p.state, receipt('rcpt_1', 'place', 'plot_01', 'house', { rotation: 90 }));
  assert.equal(c.ok, true);
  assert.deepEqual(c.state.placements, [{ plotId: 'plot_01', blockType: 'house', tier: 1, rotation: 90 }]);
  assert.deepEqual(s0.placements, []); // 입력 무변형
});
test('확정: 영수증 없음/불일치/미확인/타원장 거부, pending 유지', () => {
  const p = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  assert.equal(H.confirmIntent(p, {}).ok, false);
  assert.equal(H.confirmIntent(p, receipt('r2', 'place', 'plot_02', 'house')).reason, 'receipt-mismatch');
  const bad = receipt('r3', 'place', 'plot_01', 'house'); bad.receipt.confirmed = false;
  assert.equal(H.confirmIntent(p, bad).reason, 'invalid-receipt');
  const bad2 = receipt('r4', 'place', 'plot_01', 'house'); bad2.receipt.adapterId = 'hometown';
  assert.equal(H.confirmIntent(p, bad2).reason, 'receipt-adapter-mismatch');
  assert.equal(H.confirmIntent(p, { receipt: { ...receipt('r5', 'place', 'plot_01', 'house').receipt, gold: 3 } }).reason, 'duplicate-ledger-forbidden');
});
test('확정: 동일 receiptId 재사용 거부(중복 확정 방지)', () => {
  let s = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  s = H.confirmIntent(s, receipt('rcpt_1', 'place', 'plot_01', 'house')).state;
  s = planPlace(s, { plotId: 'plot_02', blockType: 'house' }).state;
  const dup = H.confirmIntent(s, receipt('rcpt_1', 'place', 'plot_02', 'house'));
  assert.equal(dup.reason, 'duplicate-receipt'); assert.equal(dup.state, s);
});
test('계획 거부: 구역 불일치/점유/미지 부지·블록/회전', () => {
  const s = mk();
  assert.equal(planPlace(s, { plotId: 'plot_03', blockType: 'house' }).reason, 'district-mismatch');
  assert.equal(planPlace(s, { plotId: 'nope', blockType: 'house' }).reason, 'unknown-plot');
  assert.equal(planPlace(s, { plotId: 'plot_01', blockType: 'castle' }).reason, 'unknown-block-type');
  assert.equal(planPlace(s, { plotId: 'plot_01', blockType: 'house', rotation: 45 }).reason, 'invalid-rotation');
  let s2 = planPlace(s, { plotId: 'plot_01', blockType: 'house' }).state;
  s2 = H.confirmIntent(s2, receipt('a1', 'place', 'plot_01', 'house')).state;
  assert.equal(planPlace(s2, { plotId: 'plot_01', blockType: 'house' }).reason, 'plot-occupied');
});
test('외부 단계 투영: 선행단계 없으면 거부, 접두사만 허용', () => {
  const s = mk();
  assert.equal(planPlace(s, { plotId: 'plot_03', blockType: 'market_stall' }).reason, 'external-stage-incomplete');
  assert.equal(planPlace(s, { plotId: 'plot_03', blockType: 'market_stall', completedStageIds: ['palisade'] }).reason, 'invalid-stage-projection');
  assert.equal(planPlace(s, { plotId: 'plot_03', blockType: 'market_stall', completedStageIds: ['cabin', 'cabin'] }).reason, 'invalid-stage-projection');
  assert.equal(planPlace(s, { plotId: 'plot_03', blockType: 'market_stall', completedStageIds: ['cabin'] }).ok, true);
  assert.equal(planPlace(s, { plotId: 'plot_08', blockType: 'smithy', completedStageIds: ['cabin', 'palisade'] }).reason, 'external-stage-incomplete');
});
test('pending 중복 계획 거부 + 취소 후 재계획 가능', () => {
  const p = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  assert.equal(planPlace(p, { plotId: 'plot_02', blockType: 'house' }).reason, 'pending-intent-exists');
  const c = H.cancelIntent(p);
  assert.equal(c.ok, true); assert.equal(c.state.pendingIntent, null);
  assert.equal(H.cancelIntent(c.state).reason, 'no-pending-intent');
});
test('업그레이드: 1→2→3, 최고등급 거부, 단계 건너뛰기 불가(의도 검증)', () => {
  let s = planPlace(mk(), { plotId: 'plot_06', blockType: 'well' }).state;
  s = H.confirmIntent(s, receipt('u0', 'place', 'plot_06', 'well')).state;
  for (const [id, tier] of [['u1', 2], ['u2', 3]]) {
    s = planUpgrade(s, { plotId: 'plot_06' }).state;
    assert.equal(s.pendingIntent.toTier, tier);
    s = H.confirmIntent(s, receipt(id, 'upgrade', 'plot_06', 'well', { fromTier: tier - 1, toTier: tier })).state;
  }
  assert.equal(planUpgrade(s, { plotId: 'plot_06' }).reason, 'max-tier');
  assert.equal(planUpgrade(s, { plotId: 'plot_01' }).reason, 'plot-empty');
});
test('철거: 영수증 확정 시 제거, 환급 계산 없음', () => {
  let s = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  s = H.confirmIntent(s, receipt('d0', 'place', 'plot_01', 'house')).state;
  const p = planRemove(s, { plotId: 'plot_01' });
  assert.equal('refund' in p.info.intent, false);
  s = H.confirmIntent(p.state, receipt('d1', 'remove', 'plot_01', 'house')).state;
  assert.deepEqual(s.placements, []);
});
test('요약: 인접 시너지 결정론(민가-우물=3)', () => {
  let s = mk();
  s = H.confirmIntent(planPlace(s, { plotId: 'plot_05', blockType: 'house' }).state, receipt('s1', 'place', 'plot_05', 'house')).state;
  s = H.confirmIntent(planPlace(s, { plotId: 'plot_06', blockType: 'well' }).state, receipt('s2', 'place', 'plot_06', 'well')).state;
  const sum = H.getSummary(s);
  assert.equal(sum.placed, 2); assert.equal(sum.synergyScore, 3); assert.equal(sum.ownsResourceLedger, false);
});
test('스냅샷 복원 + 위조 거부(원장키/구역위반/중복영수증/정렬)', () => {
  let s = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  s = H.confirmIntent(s, receipt('k1', 'place', 'plot_01', 'house')).state;
  const snap = H.snapshotState(s).snapshot;
  assert.deepEqual(H.restoreState(JSON.parse(JSON.stringify(snap))).state, s);
  const forged = JSON.parse(JSON.stringify(snap)); forged.resources = { wood: 1 };
  assert.equal(H.restoreState(forged).reason, 'duplicate-ledger-forbidden');
  const f2 = JSON.parse(JSON.stringify(snap)); f2.placements[0].blockType = 'smithy';
  assert.equal(H.restoreState(f2).ok, false);
  const f3 = JSON.parse(JSON.stringify(snap)); f3.appliedReceiptIds = ['k1', 'k1'];
  assert.equal(H.restoreState(f3).ok, false);
  const f4 = JSON.parse(JSON.stringify(snap)); f4.placements[0].tier = 9;
  assert.equal(H.restoreState(f4).ok, false);
});
test('fail-closed: 손상 state/getter/NaN 입력 throw 없음', () => {
  assert.equal(planPlace(null, { plotId: 'plot_01', blockType: 'house' }).state, null);
  assert.equal(planPlace({ schema: 'x' }, {}).reason, 'invalid-state');
  const evil = {}; Object.defineProperty(evil, 'plotId', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(H.planPlace(mk(), evil).ok, false);
  assert.equal(planPlace(mk(), { plotId: 'plot_01', blockType: 'house', rotation: NaN }).reason, 'invalid-rotation');
});
test('결정론: 동일 입력 동일 출력 + 반환 동결', () => {
  const s = mk();
  const a = H.planPlace(s, { intentId: 'intent_det', plotId: 'plot_01', blockType: 'house' });
  const b = H.planPlace(s, { intentId: 'intent_det', plotId: 'plot_01', blockType: 'house' });
  assert.deepEqual(a, b); assert.equal(Object.isFrozen(a.state), true);
  assert.equal(Object.isFrozen(a.state.pendingIntent), true);
});

test('영수증 전문 대조: rotation/toTier 불일치·필드 누락 거부, pending 유지', () => {
  const p = planPlace(mk(), { plotId: 'plot_01', blockType: 'house', rotation: 90 }).state;
  assert.equal(H.confirmIntent(p, receipt('x1', 'place', 'plot_01', 'house')).reason, 'receipt-mismatch'); // rotation 0 != 90
  assert.equal(H.confirmIntent(p, receipt('x2', 'place', 'plot_01', 'house', { rotation: 90, toTier: 3 })).reason, 'receipt-mismatch');
  const missing = receipt('x3', 'place', 'plot_01', 'house', { rotation: 90 }); delete missing.receipt.fromTier;
  assert.equal(H.confirmIntent(p, missing).reason, 'invalid-receipt');
  assert.equal(H.confirmIntent(p, receipt('x4', 'place', 'plot_01', 'house', { rotation: 90 })).ok, true);
});
test('appliedReceiptIds 대조: 영수증 없는 배치/로그 불일치/리플레이 불일치 위조 거부', () => {
  let s = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  s = H.confirmIntent(s, receipt('k1', 'place', 'plot_01', 'house')).state;
  const snap = () => JSON.parse(JSON.stringify(H.snapshotState(s).snapshot));
  const f1 = snap(); f1.appliedReceiptIds = []; f1.receiptLog = []; // 배치만 위조
  assert.equal(H.restoreState(f1).ok, false);
  const f2 = snap(); f2.appliedReceiptIds = ['zz']; // 로그 id와 불일치
  assert.equal(H.restoreState(f2).ok, false);
  const f3 = snap(); f3.placements[0].tier = 2; // 리플레이 결과(tier1)와 불일치
  assert.equal(H.restoreState(f3).ok, false);
  const f4 = snap(); f4.receiptLog[0].rotation = 90; // 리플레이 회전 불일치
  assert.equal(H.restoreState(f4).ok, false);
  const f5 = snap(); f5.placements = []; // 영수증만 남고 배치 삭제
  assert.equal(H.restoreState(f5).ok, false);
  assert.equal(H.restoreState(snap()).ok, true);
});
test('외부 영수증 전문 대조: reconcileReceipts 일치/누락/미지/중복/필드불일치, ID목록 거부', () => {
  let s = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  s = H.confirmIntent(s, receipt('k1', 'place', 'plot_01', 'house')).state;
  const ok = H.reconcileReceipts(s, { externalReceipts: [issued.get('k1')] });
  assert.equal(ok.ok, true); assert.equal(ok.state, s); assert.equal(ok.info.matched, 1);
  const fake = { ...issued.get('k1'), receiptId: 'k2', intentId: 'intent_fake', externalRevision: 9999 };
  const miss = H.reconcileReceipts(s, { externalReceipts: [issued.get('k1'), fake] });
  assert.equal(miss.reason, 'receipt-reconciliation-mismatch');
  assert.deepEqual(miss.info.missingLocally, ['k2']); assert.equal(miss.state, s);
  const unk = H.reconcileReceipts(s, { externalReceipts: [] });
  assert.deepEqual(unk.info.unknownExternally, ['k1']);
  assert.equal(H.reconcileReceipts(s, { externalReceipts: [issued.get('k1'), issued.get('k1')] }).reason, 'invalid-external-receipts');
  const tampered = { ...issued.get('k1'), rotation: 90 };
  const mm = H.reconcileReceipts(s, { externalReceipts: [tampered] });
  assert.equal(mm.reason, 'receipt-reconciliation-mismatch'); assert.deepEqual(mm.info.mismatched, ['k1']);
  assert.equal(H.reconcileReceipts(s, { externalReceiptIds: ['k1'] }).reason, 'external-receipt-list-forbidden');
  assert.equal(H.getSummary(s).appliedReceiptCount, 1);
  assert.equal(H.getSummary(s).ownerId, OWNER);
});
test('확정: externalReceiptIds 선택인자 제거(DOT 반례) — ID 목록만으로 확정 불가', () => {
  const p = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  const r = receipt('n1', 'place', 'plot_01', 'house');
  assert.equal(H.confirmIntent(p, { ...r, externalReceiptIds: ['n1'] }).reason, 'external-receipt-list-forbidden');
  assert.equal(H.confirmIntent(p, { externalReceiptIds: ['n1'] }).reason, 'external-receipt-list-forbidden');
  assert.equal(H.confirmIntent(p, {}).reason, 'invalid-input');
  const ok = H.confirmIntent(p, r);
  assert.equal(ok.ok, true); assert.deepEqual(ok.state.appliedReceiptIds, ['n1']);
  assert.equal(ok.state.receiptLog.length, 1);
  assert.equal(ok.state.receiptLog[0].ownerId, OWNER);
  assert.equal(ok.state.receiptLog[0].adapterVersion, '1.0.0');
});
test('영수증 결합: 타 owner/타 intent/타 버전/역행 revision 거부, pending·무변경 유지', () => {
  let s = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  s = H.confirmIntent(s, receipt('b1', 'place', 'plot_01', 'house')).state;
  const lastRev = s.receiptLog[0].externalRevision;
  const p = planPlace(s, { plotId: 'plot_02', blockType: 'house' }).state;
  assert.equal(H.confirmIntent(p, receipt('b2', 'place', 'plot_02', 'house', { ownerId: 'owner_2' })).reason, 'receipt-owner-mismatch');
  assert.equal(H.confirmIntent(p, receipt('b3', 'place', 'plot_02', 'house', { intentId: 'intent_other' })).reason, 'receipt-intent-mismatch');
  assert.equal(H.confirmIntent(p, receipt('b4', 'place', 'plot_02', 'house', { adapterVersion: '9.9.9' })).reason, 'receipt-adapter-mismatch');
  const stale = H.confirmIntent(p, receipt('b5', 'place', 'plot_02', 'house', { externalRevision: lastRev }));
  assert.equal(stale.reason, 'receipt-revision-stale'); assert.equal(stale.state, p);
  assert.equal(H.confirmIntent(p, receipt('b6', 'place', 'plot_02', 'house', { externalRevision: lastRev + 1 })).ok, true);
  // 확정된 intentId 재사용 계획 거부
  const done = H.confirmIntent(p, receipt('b7', 'place', 'plot_02', 'house')).state;
  assert.equal(H.planPlace(done, { intentId: p.pendingIntent.intentId, plotId: 'plot_05', blockType: 'house' }).reason, 'duplicate-intent');
  assert.equal(H.planPlace(done, { plotId: 'plot_05', blockType: 'house' }).reason, 'invalid-intent-id');
});
test('스냅샷 결합 위조 거부: owner/adapter/revision/intent 변조', () => {
  let s = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  s = H.confirmIntent(s, receipt('w1', 'place', 'plot_01', 'house')).state;
  const snap = () => JSON.parse(JSON.stringify(H.snapshotState(s).snapshot));
  const f1 = snap(); f1.ownerId = 'owner_2';
  assert.equal(H.restoreState(f1).ok, false);
  const f2 = snap(); f2.receiptLog[0].adapterVersion = '2.0.0';
  assert.equal(H.restoreState(f2).ok, false);
  const f3 = snap(); f3.receiptLog[0].externalRevision = 0;
  assert.equal(H.restoreState(f3).ok, false);
  const f4 = snap(); f4.receiptLog[0].ownerId = 'owner_2';
  assert.equal(H.restoreState(f4).ok, false);
  assert.equal(H.restoreState(snap()).ok, true);
  assert.equal(H.RECEIPT_CONTRACT.idListAloneForbidden, true);
  assert.equal(H.ADAPTER_ID, 'wall_defense_build_v1'); assert.equal(H.ADAPTER_VERSION, '1.0.0');
});
test('철거 후 재배치: receiptLog 리플레이 정합 유지', () => {
  let s = planPlace(mk(), { plotId: 'plot_01', blockType: 'house' }).state;
  s = H.confirmIntent(s, receipt('a1', 'place', 'plot_01', 'house')).state;
  s = H.confirmIntent(planRemove(s, { plotId: 'plot_01' }).state, receipt('a2', 'remove', 'plot_01', 'house')).state;
  s = H.confirmIntent(planPlace(s, { plotId: 'plot_01', blockType: 'well' }).state, receipt('a3', 'place', 'plot_01', 'well')).state;
  assert.deepEqual(s.placements, [{ plotId: 'plot_01', blockType: 'well', tier: 1, rotation: 0 }]);
  assert.deepEqual(s.appliedReceiptIds, ['a1', 'a2', 'a3']);
  assert.equal(H.restoreState(JSON.parse(JSON.stringify(H.snapshotState(s).snapshot))).ok, true);
});
const failed = results.filter((r) => !r.pass);
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: H.MODULE_ID, results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ' :: ' + r.error : ''}`); console.log(`${results.length - failed.length}/${results.length} passed`); }
process.exit(failed.length ? 1 : 0);
