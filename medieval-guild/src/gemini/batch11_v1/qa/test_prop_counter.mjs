// detail_prop_interaction_v1 1.1.0 — 닷 반례 회귀 (revoked Proxy 전경계 / host 증거 필수 /
// 같은 rev 중복 후보 CAS 계약 / PR-01 256 사전검사 / sceneId 교차검증)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as mod from '../detail_prop_interaction_v1.js';

const { createPropLedgerState, getPropTooltip, interactWithProp } = mod;

function hostContext(state, over = {}) {
  return {
    accountId: 'acct-1',
    sceneInstanceId: state.sceneId,
    ownerId: 'owner-1',
    revision: state.revision,
    receiptId: 'receipt-1',
    ...over,
  };
}
function input(state, over = {}) {
  return {
    propId: 'wax_sealed_letter',
    txId: 'tx-1',
    actorAlive: true,
    distanceM: 1.2,
    hostContext: hostContext(state),
    ...over,
  };
}
function innState() {
  const r = createPropLedgerState('inn_oak_01');
  assert.equal(r.ok, true);
  return r.state;
}
function revoked(target) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}
function assertFailClosed(r) {
  assert.equal(r.ok, false);
  assert.equal(r.applied, false);
  assert.equal(r.verified, false);
  assert.equal(r.requiresHostCas, true);
  assert.equal('state' in r, false);
}

test('version 1.1.0, 구버전 state 거부, sceneId 형식', () => {
  assert.equal(mod.MODULE_VERSION, '1.1.0');
  assert.equal(mod.MAX_CONSUMED_PROPS, 256);
  assert.equal(mod.MAX_DISCOVERED_CLUES, 256);
  const s = innState();
  assert.equal(s.version, '1.1.0');
  assertFailClosed(interactWithProp({ ...s, version: '1.0.0' }, input(s)));
  assert.equal(createPropLedgerState('inn').ok, true);
  assert.equal(createPropLedgerState('dungeon:room-1').ok, true);
  assertFailClosed(createPropLedgerState('innocent_01'));
  assertFailClosed(createPropLedgerState('nowhere_01'));
  assertFailClosed(createPropLedgerState(' inn_oak_01'));
});

test('revoked Proxy 전경계: 모든 진입점/중첩 경계에서 throw 없이 fail-closed', () => {
  const s = innState();
  const cases = [
    () => createPropLedgerState(revoked({})),
    () => createPropLedgerState(revoked(() => {})),
    () => getPropTooltip(revoked({})),
    () => getPropTooltip(revoked(() => {})),
    () => interactWithProp(revoked({}), input(s)),
    () => interactWithProp(revoked([]), input(s)),
    () => interactWithProp(s, revoked({})),
    () => interactWithProp(s, revoked(() => {})),
    () => interactWithProp({ ...s, consumedPropIds: revoked([]) }, input(s)),
    () => interactWithProp({ ...s, discoveredClueIds: revoked([]) }, input(s)),
    () => interactWithProp({ ...s, consumedTxIds: revoked([]) }, input(s)),
    () => interactWithProp({ ...s, consumedPropIds: [revoked({})] }, input(s)),
    () => interactWithProp(s, input(s, { propId: revoked({}) })),
    () => interactWithProp(s, input(s, { txId: revoked({}) })),
    () => interactWithProp(s, input(s, { actorAlive: revoked({}) })),
    () => interactWithProp(s, input(s, { distanceM: revoked({}) })),
    () => interactWithProp(s, input(s, { hostContext: revoked({}) })),
    () => interactWithProp(s, input(s, { hostContext: hostContext(s, { accountId: revoked({}) }) })),
    () => interactWithProp(s, input(s, { hostContext: hostContext(s, { receiptId: revoked({}) }) })),
    () => interactWithProp(s, input(s, { hostContext: hostContext(s, { revision: revoked({}) }) })),
    // 알 수 없는 필드의 값(revoked)을 읽지 않고 거부
    () => interactWithProp(s, { ...input(s), extra: revoked({}) }),
    () => interactWithProp({ ...s, extra: revoked({}) }, input(s)),
    () => interactWithProp(s, input(s, { hostContext: { ...hostContext(s), extra: revoked({}) } })),
  ];
  const extraArr = [];
  extraArr.extra = revoked({});
  cases.push(() => interactWithProp({ ...s, consumedTxIds: extraArr }, input(s)));

  for (const run of cases) {
    let r;
    assert.doesNotThrow(() => { r = run(); });
    assertFailClosed(r);
  }
});

test('throwing Proxy trap / getter 0호출 전경계', () => {
  const s = innState();
  const trap = (name) => new Proxy({}, { [name]() { throw new Error('trap'); } });
  for (const name of ['getPrototypeOf', 'getOwnPropertyDescriptor', 'ownKeys']) {
    let r1; let r2; let r3;
    assert.doesNotThrow(() => { r1 = interactWithProp(trap(name), input(s)); });
    assert.doesNotThrow(() => { r2 = interactWithProp(s, trap(name)); });
    assert.doesNotThrow(() => { r3 = interactWithProp(s, input(s, { hostContext: trap(name) })); });
    assertFailClosed(r1); assertFailClosed(r2); assertFailClosed(r3);
  }
  let hits = 0;
  const evilInput = input(s);
  Object.defineProperty(evilInput, 'actorAlive', { get() { hits++; return true; } });
  assertFailClosed(interactWithProp(s, evilInput));
  const evilCtx = hostContext(s);
  Object.defineProperty(evilCtx, 'receiptId', { get() { hits++; return 'r'; } });
  assertFailClosed(interactWithProp(s, input(s, { hostContext: evilCtx })));
  assert.equal(hits, 0);
});

test('actorAlive/distanceM 생략 기본값 금지 — 필수 host 증거', () => {
  const s = innState();
  const noAlive = input(s); delete noAlive.actorAlive;
  const noDist = input(s); delete noDist.distanceM;
  const neither = input(s); delete neither.actorAlive; delete neither.distanceM;
  assert.equal(interactWithProp(s, noAlive).error, 'MISSING_HOST_EVIDENCE_actorAlive');
  assert.equal(interactWithProp(s, noDist).error, 'MISSING_HOST_EVIDENCE_distanceM');
  assertFailClosed(interactWithProp(s, neither));
  // 상속된 증거도 own 증거가 아님
  const inherited = Object.create({ actorAlive: true, distanceM: 0 });
  Object.assign(inherited, { propId: 'beer_mug', txId: 'tx-inh', hostContext: hostContext(s) });
  assertFailClosed(interactWithProp(s, inherited));
  // 타입 강제변환/위조 값 거부
  for (const bad of ['true', 1, null, undefined]) {
    assertFailClosed(interactWithProp(s, input(s, { actorAlive: bad })));
  }
  for (const bad of ['1.0', NaN, Infinity, -Infinity, -0.1, null, undefined]) {
    assertFailClosed(interactWithProp(s, input(s, { distanceM: bad })));
  }
  assert.equal(interactWithProp(s, input(s, { actorAlive: false })).error, 'ACTOR_DEAD');
  assert.equal(interactWithProp(s, input(s, { distanceM: 3.5 })).ok, true);
  assert.equal(interactWithProp(s, input(s, { distanceM: 3.500001 })).error, 'OUT_OF_INTERACT_RANGE');
  assert.equal(interactWithProp(s, input(s, { distanceM: 0 })).ok, true);
});

test('hostContext 필수 결속 + 자칭 증거 unverified', () => {
  const s = innState();
  const noCtx = input(s); delete noCtx.hostContext;
  assert.equal(interactWithProp(s, noCtx).error, 'MISSING_HOST_CONTEXT');
  for (const k of ['accountId', 'sceneInstanceId', 'ownerId', 'revision', 'receiptId']) {
    const ctx = hostContext(s); delete ctx[k];
    assertFailClosed(interactWithProp(s, input(s, { hostContext: ctx })));
  }
  for (const over of [
    { accountId: '' }, { accountId: ' acct' }, { ownerId: 7 }, { receiptId: null },
    { receiptId: 'x'.repeat(129) }, { revision: '0' }, { revision: 0.5 }, { revision: -1 },
  ]) {
    assertFailClosed(interactWithProp(s, input(s, { hostContext: hostContext(s, over) })));
  }
  assert.equal(
    interactWithProp(s, input(s, { hostContext: hostContext(s, { revision: s.revision + 1 }) })).error,
    'HOST_CONTEXT_REVISION_MISMATCH',
  );
  assert.equal(
    interactWithProp(s, input(s, { hostContext: hostContext(s, { sceneInstanceId: 'inn_other_02' }) })).error,
    'HOST_CONTEXT_SCENE_MISMATCH',
  );
  // 자칭 verified 플래그는 미지 필드로 거부, 정상 후보도 증거는 unverified
  assertFailClosed(interactWithProp(s, { ...input(s), verified: true }));
  assertFailClosed(interactWithProp(s, input(s, { hostContext: { ...hostContext(s), verified: true } })));
  const r = interactWithProp(s, input(s));
  assert.equal(r.ok, true);
  assert.equal(r.applied, false);
  assert.equal(r.verified, false);
  assert.equal(r.evidenceVerified, false);
  assert.equal(r.hostContextVerified, false);
  assert.equal(r.evidenceTrust, 'unverified_self_claimed');
  assert.equal(r.requiresHostCas, true);
});

test('서로 다른 tx 같은 rev 중복 후보: 둘 다 applied=false, CAS 결속으로 host가 하나만 수락', () => {
  const s = innState();
  const a = interactWithProp(s, input(s, {
    txId: 'tx-a', hostContext: hostContext(s, { receiptId: 'receipt-a' }),
  }));
  const b = interactWithProp(s, input(s, {
    propId: 'beer_mug', txId: 'tx-b', hostContext: hostContext(s, { receiptId: 'receipt-b' }),
  }));
  for (const r of [a, b]) {
    assert.equal(r.ok, true);
    assert.equal(r.applied, false);
    assert.equal(r.verified, false);
    assert.equal(r.casCandidate.expectedRevision, s.revision);
    assert.equal(r.casCandidate.nextRevision, s.revision + 1);
    assert.equal(r.casCandidate.accountId, 'acct-1');
    assert.equal(r.casCandidate.sceneInstanceId, s.sceneId);
    assert.equal(r.casCandidate.ownerId, 'owner-1');
    assert.equal(r.casCandidate.applied, false);
    assert.equal(r.casCandidate.verified, false);
    assert.equal(r.casCandidate.requiresHostCas, true);
    assert.ok(Object.isFrozen(r.casCandidate));
  }
  assert.notEqual(a.casCandidate.txId, b.casCandidate.txId);
  assert.notEqual(a.casCandidate.receiptId, b.casCandidate.receiptId);

  // host CAS 계약 시뮬레이션: revision 일치 + receipt/tx 미소비일 때만 원자 수락
  const host = { revision: s.revision, receipts: new Set(), txs: new Set() };
  const hostCas = (cand) => {
    if (cand.expectedRevision !== host.revision) return false;
    if (host.receipts.has(cand.receiptId) || host.txs.has(cand.txId)) return false;
    host.receipts.add(cand.receiptId); host.txs.add(cand.txId);
    host.revision = cand.nextRevision;
    return true;
  };
  assert.equal(hostCas(a.casCandidate), true);
  assert.equal(hostCas(b.casCandidate), false); // 같은 rev 후보 중복 -> stale 거부
  assert.equal(hostCas(a.casCandidate), false); // replay 거부

  // 같은 receipt를 다른 tx로 재사용한 후보도 host가 거부할 수 있게 receipt 결속
  const c = interactWithProp(s, input(s, {
    propId: 'beer_mug', txId: 'tx-c', hostContext: hostContext(s, { receiptId: 'receipt-a' }),
  }));
  assert.equal(c.casCandidate.receiptId, 'receipt-a');
  assert.equal(hostCas(c.casCandidate), false);
});

test('PR-01: consumedPropIds/discoveredClueIds 256 상한 사전검사 (257 state 생성 금지)', () => {
  const s = innState();
  const fill = (n, p) => Array.from({ length: n }, (_, i) => `${p}-${i}`);

  const fullProps = { ...s, consumedPropIds: fill(256, 'prop') };
  const r1 = interactWithProp(fullProps, input(fullProps));
  assert.equal(r1.error, 'CONSUMED_PROP_LEDGER_FULL');
  assertFailClosed(r1);
  assert.equal(fullProps.consumedPropIds.length, 256);

  const almostProps = { ...s, consumedPropIds: fill(255, 'prop') };
  const r2 = interactWithProp(almostProps, input(almostProps));
  assert.equal(r2.ok, true);
  assert.equal(r2.state.consumedPropIds.length, 256);
  // 256 찬 후보 state도 자기 검증 통과 (반복 소품은 push 없어 허용)
  const r2b = interactWithProp(r2.state, input(r2.state, {
    propId: 'tallow_candle', txId: 'tx-repeat',
    hostContext: hostContext(r2.state, { receiptId: 'receipt-repeat' }),
  }));
  assert.equal(r2b.ok, true);
  assert.equal(r2b.state.consumedPropIds.length, 256);

  const fullClues = { ...s, discoveredClueIds: fill(256, 'clue') };
  const r3 = interactWithProp(fullClues, input(fullClues));
  assert.equal(r3.error, 'DISCOVERED_CLUE_LEDGER_FULL');
  assertFailClosed(r3);
  assert.equal(fullClues.consumedPropIds.length, 0); // 원자성: prop도 소비 안 됨
  // 실패한 tx 미소비: 같은 tx로 비단서 소품 재시도 가능
  const r3b = interactWithProp(fullClues, input(fullClues, { propId: 'beer_mug' }));
  assert.equal(r3b.ok, true);
  assert.equal(r3b.state.discoveredClueIds.length, 256);

  const almostClues = { ...s, discoveredClueIds: fill(255, 'clue') };
  const r4 = interactWithProp(almostClues, input(almostClues));
  assert.equal(r4.ok, true);
  assert.equal(r4.state.discoveredClueIds.length, 256);

  // 257개 위조 state는 입력 검증에서 거부
  assertFailClosed(interactWithProp({ ...s, consumedPropIds: fill(257, 'prop') }, input(s)));
  assertFailClosed(interactWithProp({ ...s, discoveredClueIds: fill(257, 'clue') }, input(s)));
});

test('sceneId 교차검증: 다른 장면 소품 차단, 같은 장면 인스턴스 허용', () => {
  const inn = innState();
  const r = interactWithProp(inn, input(inn, { propId: 'ancient_key' }));
  assert.equal(r.error, 'SCENE_MISMATCH');
  assertFailClosed(r);
  assert.equal(interactWithProp(inn, input(inn, { propId: 'brass_compass' })).error, 'SCENE_MISMATCH');

  const cabin = createPropLedgerState('cabin_pine_01').state;
  assert.equal(interactWithProp(cabin, input(cabin, { propId: 'brass_compass' })).ok, true);
  const dungeon = createPropLedgerState('dungeon').state;
  assert.equal(interactWithProp(dungeon, input(dungeon, { propId: 'ancient_key' })).ok, true);
  // 위조 state sceneId도 검증
  assertFailClosed(interactWithProp({ ...inn, sceneId: 'innocent_01' }, input(inn)));
});

test('정상 경로 회귀: 1회성/단서/반복/tx 중복/원본 불변', () => {
  const s = innState();
  const before = JSON.stringify(s);
  const r1 = interactWithProp(s, input(s));
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.state.discoveredClueIds, ['clue_crow_seal']);
  assert.equal(r1.state.revision, 1);
  assert.equal(JSON.stringify(s), before);

  const again = interactWithProp(r1.state, input(r1.state, {
    txId: 'tx-2', hostContext: hostContext(r1.state, { receiptId: 'receipt-2' }),
  }));
  assert.equal(again.error, 'PROP_ALREADY_CONSUMED');

  const dupTx = interactWithProp(r1.state, input(r1.state, {
    propId: 'beer_mug', hostContext: hostContext(r1.state, { receiptId: 'receipt-3' }),
  }));
  assert.equal(dupTx.error, 'DUPLICATE_TX_ID');

  const tip = getPropTooltip('wax_sealed_letter');
  assert.equal(tip.ok, true);
  assert.equal(tip.interactionType, 'clue');
  assertFailClosed(getPropTooltip('__proto__'));
  assertFailClosed(interactWithProp(s, input(s, { propId: '__proto__' })));
});
