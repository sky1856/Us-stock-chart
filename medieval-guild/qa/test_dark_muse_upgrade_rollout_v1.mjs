// QA: dark_muse_upgrade_rollout_v1 (로컬 전용, node 실행)
import {
  ENGINE_VERSION,
  MODULE_ID,
  MODULE_VERSION,
  STAGES,
  verified,
  applied,
  mergeAllowed,
  parseSemver,
  compareSemver,
  validateVersionTransition,
  validateModuleManifests,
  planRollout,
  createRolloutGuard,
  computeDigest,
} from '../modules/dark_muse_upgrade_rollout_v1.js';

let passed = 0;
let total = 0;
const failures = [];
function check(name, cond) {
  total += 1;
  if (cond) passed += 1;
  else failures.push(name);
}

const HEAD = 'a'.repeat(40);
const CATALOG = 'b'.repeat(64);

function manifests() {
  return [
    { id: 'ui_adapter', version: '1.2.0', deps: ['core_adapter', 'base'], qaPassed: 40, qaTotal: 40, headSha: HEAD },
    { id: 'base', version: '1.0.0', deps: [], qaPassed: 10, qaTotal: 10, headSha: HEAD },
    { id: 'core_adapter', version: '1.1.0', deps: ['base'], qaPassed: 25, qaTotal: 25, headSha: HEAD },
  ];
}
function config(overrides) {
  return {
    currentVersion: '4.7.0',
    targetVersion: '4.8.0',
    manifests: manifests(),
    headSha: HEAD,
    catalogDigest: CATALOG,
    sceneGeneration: 7,
    budgets: { maxErrorRate: 0.02, maxFrameP95Ms: 33 },
    ...(overrides || {}),
  };
}
function evidence(overrides) {
  return { headSha: HEAD, catalogDigest: CATALOG, sceneGeneration: 7, ...(overrides || {}) };
}
const MANIFEST_DIGEST = planRollout(config()).manifestDigest;
// 직전 단계 측정 receipt 를 바인딩한 metrics. 값 overrides 는 receipt 에도 동기화된다.
function metrics(stage, overrides, receiptOverrides) {
  const values = { errorRate: 0.001, frameP95Ms: 10, ...(overrides || {}) };
  return {
    ...values,
    receipt: {
      stage,
      generation: 1,
      sceneGeneration: 7,
      headSha: HEAD,
      catalogDigest: CATALOG,
      manifestDigest: MANIFEST_DIGEST,
      windowStartMs: 1700000000000,
      windowEndMs: 1700003600000,
      sampleCount: 1000,
      errorRate: values.errorRate,
      frameP95Ms: values.frameP95Ms,
      ...(receiptOverrides || {}),
    },
  };
}
function freshGuard(overrides) {
  const created = createRolloutGuard(config(overrides));
  if (!created.ok) throw new Error('guard create failed: ' + created.reason);
  return created.guard;
}
const flagsFalse = (r) => r.verified === false && r.applied === false && r.mergeAllowed === false;

// --- 버전 / 상수 ---
check('engine version 4.8.0', ENGINE_VERSION === '4.8.0');
check('module id/version', MODULE_ID === 'dark_muse_upgrade_rollout_v1' && MODULE_VERSION === '1.1.0');
check('exported flags false', verified === false && applied === false && mergeAllowed === false);
check('stages canary', JSON.stringify(STAGES) === '[0,1,10,50,100]');
check('parseSemver ok', parseSemver('4.8.0').ok === true && parseSemver('4.8.0').minor === 8);
check('parseSemver leading zero reject', parseSemver('04.8.0').reason === 'invalid_semver');
check('parseSemver prerelease reject', parseSemver('4.8.0-rc1').ok === false);
check('compareSemver lt', compareSemver('4.7.0', '4.8.0').cmp === -1);
check('compareSemver eq', compareSemver('4.8.0', '4.8.0').cmp === 0);
check('compareSemver gt', compareSemver('5.0.0', '4.8.9').cmp === 1);
check('transition minor', validateVersionTransition({ currentVersion: '4.7.0', targetVersion: '4.8.0' }).transitionKind === 'minor');
check('transition patch', validateVersionTransition({ currentVersion: '4.8.0', targetVersion: '4.8.1' }).transitionKind === 'patch');
check('transition major x.0.0', validateVersionTransition({ currentVersion: '4.8.0', targetVersion: '5.0.0' }).transitionKind === 'major');
check('transition downgrade reject', validateVersionTransition({ currentVersion: '4.8.0', targetVersion: '4.7.9' }).reason === 'downgrade_not_allowed');
check('transition same reject', validateVersionTransition({ currentVersion: '4.8.0', targetVersion: '4.8.0' }).reason === 'same_version');
check('transition major jump too large', validateVersionTransition({ currentVersion: '4.8.0', targetVersion: '6.0.0' }).reason === 'major_jump_too_large');
check('transition major must reset', validateVersionTransition({ currentVersion: '4.8.0', targetVersion: '5.1.0' }).reason === 'major_jump_must_reset_to_x_0_0');

// --- 매니페스트 ---
const topo = validateModuleManifests(manifests());
check('manifest topo order', topo.ok && JSON.stringify(topo.order) === '["base","core_adapter","ui_adapter"]');
const topoReversed = validateModuleManifests([...manifests()].reverse());
check('manifest order/digest input-order independent', topoReversed.digest === topo.digest);
check('manifest cycle reject', validateModuleManifests([
  { id: 'a_mod', version: '1.0.0', deps: ['b_mod'], qaPassed: 1, qaTotal: 1, headSha: HEAD },
  { id: 'b_mod', version: '1.0.0', deps: ['a_mod'], qaPassed: 1, qaTotal: 1, headSha: HEAD },
]).reason === 'dependency_cycle');
check('manifest missing dep reject', validateModuleManifests([
  { id: 'a_mod', version: '1.0.0', deps: ['ghost'], qaPassed: 1, qaTotal: 1, headSha: HEAD },
]).reason === 'missing_dependency');
check('manifest duplicate id reject', validateModuleManifests([
  { id: 'a_mod', version: '1.0.0', deps: [], qaPassed: 1, qaTotal: 1, headSha: HEAD },
  { id: 'a_mod', version: '1.0.1', deps: [], qaPassed: 1, qaTotal: 1, headSha: HEAD },
]).reason === 'duplicate_module_id');
check('manifest self dep reject', validateModuleManifests([
  { id: 'a_mod', version: '1.0.0', deps: ['a_mod'], qaPassed: 1, qaTotal: 1, headSha: HEAD },
]).reason === 'self_dependency');
check('manifest duplicate dep reject', validateModuleManifests([
  { id: 'a_mod', version: '1.0.0', deps: ['b_mod', 'b_mod'], qaPassed: 1, qaTotal: 1, headSha: HEAD },
  { id: 'b_mod', version: '1.0.0', deps: [], qaPassed: 1, qaTotal: 1, headSha: HEAD },
]).reason === 'duplicate_dependency');
check('manifest qa incomplete reject', validateModuleManifests([
  { id: 'a_mod', version: '1.0.0', deps: [], qaPassed: 9, qaTotal: 10, headSha: HEAD },
]).reason === 'qa_incomplete');
check('manifest qaTotal 0 reject', validateModuleManifests([
  { id: 'a_mod', version: '1.0.0', deps: [], qaPassed: 0, qaTotal: 0, headSha: HEAD },
]).reason === 'invalid_qa_total');
check('manifest bad headSha reject', validateModuleManifests([
  { id: 'a_mod', version: '1.0.0', deps: [], qaPassed: 1, qaTotal: 1, headSha: 'XYZ' },
]).reason === 'invalid_head_sha');
check('manifest empty reject', validateModuleManifests([]).reason === 'empty_manifests');

// --- 계획 / 생성 ---
const plan = planRollout(config());
check('plan ok stages/order/flags', plan.ok && plan.stages.length === 5 && plan.order[0] === 'base' && flagsFalse(plan));
check('plan deterministic digest', planRollout(config()).digest === plan.digest);
check('plan manifest head mismatch reject', planRollout(config({
  manifests: manifests().map((m) => ({ ...m, headSha: 'c'.repeat(40) })),
})).reason === 'manifest_head_sha_mismatch');
check('plan downgrade config reject', planRollout(config({ targetVersion: '4.6.0' })).reason === 'downgrade_not_allowed');
check('budget errorRate 0 reject', planRollout(config({ budgets: { maxErrorRate: 0, maxFrameP95Ms: 33 } })).reason === 'invalid_error_rate_budget');
check('budget errorRate >1 reject', planRollout(config({ budgets: { maxErrorRate: 1.5, maxFrameP95Ms: 33 } })).reason === 'invalid_error_rate_budget');

// --- 단계 전진 ---
{
  const guard = freshGuard();
  const initial = guard.getState();
  check('initial state stage0 origin', initial.stage === 0 && initial.activeVersion === '4.7.0' && flagsFalse(initial));
  check('stage skip 0->10 reject', guard.advance({ decisionId: 's1', toStage: 10, evidence: evidence() }).reason === 'stage_skip');
  check('state unchanged after skip reject', guard.getState().stage === 0);
  const adv1 = guard.advance({ decisionId: 's2', toStage: 1, evidence: evidence({ dotApproved: true, astraApproved: true }) });
  check('advance 0->1 ok', adv1.ok && adv1.decision === 'advance' && adv1.toStage === 1 && adv1.activeVersion === '4.8.0');
  check('approval claims only, mergeAllowed false', adv1.dotApprovalClaim === true && adv1.approvalVerified === false && flagsFalse(adv1));
  check('same stage reject', guard.advance({ decisionId: 's3', toStage: 1, evidence: evidence() }).reason === 'stage_not_monotonic');
  check('backward stage reject', guard.advance({ decisionId: 's4', toStage: 0, evidence: evidence() }).reason === 'stage_not_monotonic');
  check('invalid stage reject', guard.advance({ decisionId: 's5', toStage: 25, evidence: evidence() }).reason === 'invalid_stage');
  check('evidence head mismatch reject', guard.advance({ decisionId: 's6', toStage: 10, evidence: evidence({ headSha: 'c'.repeat(40) }) }).reason === 'evidence_head_sha_mismatch');
  check('evidence catalog mismatch reject', guard.advance({ decisionId: 's7', toStage: 10, evidence: evidence({ catalogDigest: 'd'.repeat(64) }) }).reason === 'evidence_catalog_digest_mismatch');
  check('evidence scene mismatch reject', guard.advance({ decisionId: 's8', toStage: 10, evidence: evidence({ sceneGeneration: 8 }) }).reason === 'evidence_scene_generation_mismatch');
  check('approval claim non-boolean reject', guard.advance({ decisionId: 's9', toStage: 10, evidence: evidence({ dotApproved: 'yes' }) }).reason === 'invalid_approval_claim');
  check('advance 1->10 ok', guard.advance({ decisionId: 's10', toStage: 10, evidence: evidence(), metrics: metrics(1) }).ok);
  check('advance 10->50 ok', guard.advance({ decisionId: 's11', toStage: 50, evidence: evidence(), metrics: metrics(10) }).ok);
  check('advance 50->100 ok', guard.advance({ decisionId: 's12', toStage: 100, evidence: evidence(), metrics: metrics(50) }).ok);
  check('advance after complete reject', guard.advance({ decisionId: 's13', toStage: 100, evidence: evidence() }).reason === 'rollout_complete');
  check('decision frozen', Object.isFrozen(adv1) && Object.isFrozen(adv1.order));
}

// --- 멱등 ---
{
  const guard = freshGuard();
  const first = guard.advance({ decisionId: 'i1', toStage: 1, evidence: evidence() });
  const replay = guard.advance({ decisionId: 'i1', toStage: 1, evidence: evidence() });
  check('idempotent replay same digest', replay.ok && replay.idempotent === true && replay.digest === first.digest);
  check('idempotent replay no state change', guard.getState().stage === 1 && guard.getState().decisionCount === 1);
  check('decisionId conflict reject', guard.advance({ decisionId: 'i1', toStage: 10, evidence: evidence() }).reason === 'decision_id_conflict');
  check('conflict no state change', guard.getState().stage === 1);
  const failed = guard.advance({ decisionId: 'i2', toStage: 50, evidence: evidence() });
  const failedReplay = guard.advance({ decisionId: 'i2', toStage: 50, evidence: evidence() });
  check('failed decision idempotent replay', failed.ok === false && failedReplay.idempotent === true && failedReplay.reason === 'stage_skip');
  check('invalid decisionId reject', guard.advance({ decisionId: 'bad id!', toStage: 10, evidence: evidence() }).reason === 'invalid_decision_id');
}

// --- 예산 / rollback / 재활성화 ---
{
  const guard = freshGuard();
  check('evaluate at budget boundary continue', guard.evaluate({
    decisionId: 'b1', metrics: metrics(0, { errorRate: 0.02, frameP95Ms: 33 }), evidence: evidence(),
  }).decision === 'continue');
  const hold = guard.evaluate({
    decisionId: 'b2', metrics: { errorRate: 0.5, frameP95Ms: 10 }, evidence: evidence(),
  });
  check('over budget at stage0 hold, rollback not consumed', hold.decision === 'hold' && guard.getState().rollbackUsed === false);
  check('advance after hold ok', guard.advance({ decisionId: 'b3', toStage: 1, evidence: evidence() }).ok);
  const rolled = guard.evaluate({
    decisionId: 'b4', metrics: { errorRate: 0.021, frameP95Ms: 10 }, evidence: evidence(),
  });
  check('error rate exceed rollback decision', rolled.decision === 'rollback' && rolled.reason === 'budget_exceeded' && rolled.exceeded.includes('error_rate'));
  const after = guard.getState();
  check('state after rollback origin/stage0', after.stage === 0 && after.activeVersion === '4.7.0' && after.rolledBack === true);
  check('advance while rolled back reject', guard.advance({ decisionId: 'b5', toStage: 1, evidence: evidence() }).reason === 'rolled_back_requires_new_generation');
  check('second rollback reject (1회)', guard.rollback({
    decisionId: 'b6', toVersion: '4.7.0', toStage: 0, evidence: evidence(),
  }).reason === 'rollback_already_used');
  check('reactivate same generation reject', guard.reactivate({
    decisionId: 'b7', generation: 1, evidence: evidence({ sceneGeneration: 8 }),
  }).reason === 'generation_not_new');
  check('reactivate same scene reject', guard.reactivate({
    decisionId: 'b8', generation: 2, evidence: evidence({ sceneGeneration: 7 }),
  }).reason === 'scene_generation_not_new');
  const reactivated = guard.reactivate({
    decisionId: 'b9', generation: 2, evidence: evidence({ sceneGeneration: 8 }),
  });
  check('reactivate new generation+scene ok', reactivated.ok && reactivated.decision === 'reactivate' && reactivated.generation === 2);
  check('advance after reactivate ok', guard.advance({
    decisionId: 'b10', toStage: 1, evidence: evidence({ sceneGeneration: 8 }),
  }).ok);
  check('old scene evidence now reject', guard.advance({
    decisionId: 'b11', toStage: 10, evidence: evidence({ sceneGeneration: 7 }),
  }).reason === 'evidence_scene_generation_mismatch');
  check('rollback allowed again in new generation', guard.rollback({
    decisionId: 'b12', toVersion: '4.7.0', toStage: 0, evidence: evidence({ sceneGeneration: 8 }),
  }).decision === 'rollback');
}
{
  const guard = freshGuard();
  check('reactivate when not rolled back reject', guard.reactivate({
    decisionId: 'r1', generation: 2, evidence: evidence({ sceneGeneration: 8 }),
  }).reason === 'not_rolled_back');
  check('rollback at stage0 reject', guard.rollback({
    decisionId: 'r2', toVersion: '4.7.0', toStage: 0, evidence: evidence(),
  }).reason === 'nothing_to_roll_back');
  const holdAdvance = guard.advance({
    decisionId: 'r3', toStage: 1, evidence: evidence(), metrics: { errorRate: 0.9, frameP95Ms: 10 },
  });
  check('advance over budget at stage0 hold no advance', holdAdvance.decision === 'hold' && guard.getState().stage === 0);
  guard.advance({ decisionId: 'r4', toStage: 1, evidence: evidence() });
  check('manual rollback wrong version reject', guard.rollback({
    decisionId: 'r5', toVersion: '4.8.0', toStage: 0, evidence: evidence(),
  }).reason === 'rollback_target_version_invalid');
  check('manual rollback wrong stage reject', guard.rollback({
    decisionId: 'r6', toVersion: '4.7.0', toStage: 1, evidence: evidence(),
  }).reason === 'rollback_target_stage_invalid');
  check('manual rollback ok', guard.rollback({
    decisionId: 'r7', toVersion: '4.7.0', toStage: 0, evidence: evidence(), reason: 'operator decision',
  }).decision === 'rollback');
}
{
  const guard = freshGuard();
  guard.advance({ decisionId: 'f1', toStage: 1, evidence: evidence() });
  const rolled = guard.advance({
    decisionId: 'f2', toStage: 10, evidence: evidence(), metrics: { errorRate: 0, frameP95Ms: 34 },
  });
  check('advance frame p95 exceed rollback', rolled.decision === 'rollback' && rolled.exceeded.includes('frame_p95') && guard.getState().stage === 0);
  check('metrics errorRate >1 reject', freshGuard().evaluate({
    decisionId: 'f3', metrics: { errorRate: 1.2, frameP95Ms: 10 }, evidence: evidence(),
  }).reason === 'invalid_error_rate');
}

// --- 적대적 입력 ---
{
  const guard = freshGuard();
  let getterCalled = false;
  const evil = { decisionId: 'h1', toStage: 1 };
  Object.defineProperty(evil, 'evidence', {
    enumerable: true,
    get() { getterCalled = true; return evidence(); },
  });
  check('getter field reject, getter not called', guard.advance(evil).reason === 'getter_field' && getterCalled === false);

  const throwingProxy = new Proxy(evidence(), {
    ownKeys() { throw new Error('trap'); },
  });
  check('proxy throwing trap reject', guard.advance({ decisionId: 'h2', toStage: 1, evidence: throwingProxy }).ok === false);

  let flip = false;
  const inconsistent = new Proxy({ sceneGeneration: 7 }, {
    ownKeys: () => ['sceneGeneration'],
    getOwnPropertyDescriptor: () => {
      flip = !flip;
      return { enumerable: true, configurable: true, value: flip ? 7 : 8 };
    },
  });
  check('proxy inconsistent snapshot reject', computeDigest(inconsistent).reason === 'inconsistent_input');

  const revoked = Proxy.revocable(evidence(), {});
  revoked.revoke();
  check('revoked proxy reject', guard.advance({ decisionId: 'h3', toStage: 1, evidence: revoked.proxy }).ok === false);

  // 재진입: descriptor 트랩이 가드 메서드를 다시 부르면 거부되고, 바깥 결정은 스냅샷으로 진행
  let nested = null;
  const reentrantEvidence = new Proxy(evidence(), {
    getOwnPropertyDescriptor(target, prop) {
      nested = guard.evaluate({ decisionId: 'nested', metrics: { errorRate: 0, frameP95Ms: 1 }, evidence: evidence() });
      return Object.getOwnPropertyDescriptor(target, prop);
    },
  });
  const outer = guard.advance({ decisionId: 'h4', toStage: 1, evidence: reentrantEvidence });
  check('reentrant nested call reject', nested !== null && nested.reason === 'reentrant_call');
  check('outer decision proceeds from snapshot', outer.ok === true && guard.getState().stage === 1);

  const sparseDeps = manifests();
  sparseDeps[1].deps = new Array(2); // 희소
  check('sparse array reject', validateModuleManifests(sparseDeps).reason === 'sparse_array');

  const extraKeyArray = ['base'];
  extraKeyArray.extra = 1;
  const extraManifests = manifests();
  extraManifests[2].deps = extraKeyArray;
  check('array extra keys reject', validateModuleManifests(extraManifests).reason === 'array_extra_keys');

  check('NaN metrics reject', freshGuard().evaluate({
    decisionId: 'h5', metrics: { errorRate: NaN, frameP95Ms: 10 }, evidence: evidence(),
  }).reason === 'non_finite_number');
  check('Infinity budget reject', planRollout(config({ budgets: { maxErrorRate: 0.02, maxFrameP95Ms: Infinity } })).reason === 'non_finite_number');

  const protoPayload = JSON.parse('{"decisionId":"h6","toStage":1,"evidence":{"headSha":"' + HEAD
    + '","catalogDigest":"' + CATALOG + '","sceneGeneration":7,"__proto__":{"polluted":true}}}');
  check('__proto__ key reject', freshGuard().advance(protoPayload).reason === 'forbidden_key');
  check('no prototype pollution', ({}).polluted === undefined);

  check('smuggled verified nested reject', freshGuard().advance({
    decisionId: 'h7', toStage: 1, evidence: { ...evidence(), verified: true },
  }).reason === 'smuggled_authority_field');
  check('smuggled mergeAllowed top reject', planRollout({ ...config(), mergeAllowed: true }).reason === 'smuggled_authority_field');
  check('smuggled applied false still reject', planRollout({ ...config(), applied: false }).reason === 'smuggled_authority_field');
  check('unknown field reject', freshGuard().advance({
    decisionId: 'h8', toStage: 1, evidence: evidence(), extra: 1,
  }).reason === 'unknown_field');
  check('missing field reject', freshGuard().advance({ decisionId: 'h9', toStage: 1 }).reason === 'missing_field');
  check('class instance reject', planRollout(new (class { constructor() { Object.assign(this, config()); } })()).reason === 'not_plain_object');
  const symbolKeyed = config();
  symbolKeyed[Symbol('x')] = 1;
  check('symbol key reject', planRollout(symbolKeyed).reason === 'symbol_key');

  const nullProto = Object.create(null);
  Object.assign(nullProto, config());
  check('null-proto plain object accepted', planRollout(nullProto).ok === true);
}

// --- digest / 레지스트리 상한 ---
check('digest key-order independent', computeDigest({ b: 1, a: [1, 2] }).valueDigest === computeDigest({ a: [1, 2], b: 1 }).valueDigest);
check('digest differs for different value', computeDigest({ a: 1 }).valueDigest !== computeDigest({ a: 2 }).valueDigest);
check('digest deterministic repeat', computeDigest({ x: 'dark' }).valueDigest === computeDigest({ x: 'dark' }).valueDigest);
{
  const guard = freshGuard();
  let last = null;
  for (let i = 0; i < 512; i += 1) {
    last = guard.evaluate({ decisionId: 'cap-' + i, metrics: metrics(0, { errorRate: 0, frameP95Ms: 1 }), evidence: evidence() });
  }
  check('decision registry accepts up to cap', last.ok === true && guard.getState().decisionCount === 512);
  check('decision registry cap fail-closed', guard.evaluate({
    decisionId: 'cap-overflow', metrics: metrics(0, { errorRate: 0, frameP95Ms: 1 }), evidence: evidence(),
  }).reason === 'decision_registry_full');
  check('idempotent replay still works at cap', guard.evaluate({
    decisionId: 'cap-0', metrics: metrics(0, { errorRate: 0, frameP95Ms: 1 }), evidence: evidence(),
  }).idempotent === true);
}

// --- 닷 HOLD 8281176782 회귀 ① metrics 없이 승급 금지 ---
{
  const guard = freshGuard();
  check('canary entry 0->1 without metrics ok', guard.advance({
    decisionId: 'm1', toStage: 1, evidence: evidence(),
  }).decision === 'advance');
  const noMetrics = guard.advance({ decisionId: 'm2', toStage: 10, evidence: evidence() });
  check('promotion without metrics HOLD, stage unchanged',
    noMetrics.decision === 'hold' && noMetrics.reason === 'metrics_receipt_required'
    && guard.getState().stage === 1 && flagsFalse(noMetrics));
  const noReceipt = guard.advance({
    decisionId: 'm3', toStage: 10, evidence: evidence(),
    metrics: { errorRate: 0.001, frameP95Ms: 10 },
  });
  check('promotion metrics without receipt HOLD',
    noReceipt.decision === 'hold' && noReceipt.reason === 'metrics_receipt_required'
    && guard.getState().stage === 1);
  check('promotion stale-stage receipt HOLD', guard.advance({
    decisionId: 'm4', toStage: 10, evidence: evidence(), metrics: metrics(0),
  }).reason === 'metrics_receipt_stage_mismatch');
  check('promotion wrong generation receipt HOLD', guard.advance({
    decisionId: 'm5', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { generation: 2 }),
  }).reason === 'metrics_receipt_generation_mismatch');
  check('promotion wrong scene receipt HOLD', guard.advance({
    decisionId: 'm6', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { sceneGeneration: 8 }),
  }).reason === 'metrics_receipt_scene_generation_mismatch');
  check('promotion wrong head receipt HOLD', guard.advance({
    decisionId: 'm7', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { headSha: 'c'.repeat(40) }),
  }).reason === 'metrics_receipt_head_sha_mismatch');
  check('promotion wrong catalog receipt HOLD', guard.advance({
    decisionId: 'm8', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { catalogDigest: 'd'.repeat(64) }),
  }).reason === 'metrics_receipt_catalog_digest_mismatch');
  check('promotion wrong manifest receipt HOLD', guard.advance({
    decisionId: 'm9', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { manifestDigest: 'e'.repeat(16) }),
  }).reason === 'metrics_receipt_manifest_digest_mismatch');
  check('promotion too few samples HOLD', guard.advance({
    decisionId: 'm10', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { sampleCount: 99 }),
  }).reason === 'metrics_receipt_sample_count_invalid');
  check('promotion window too short HOLD', guard.advance({
    decisionId: 'm11', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { windowEndMs: 1700000030000 }),
  }).reason === 'metrics_receipt_window_too_short');
  check('promotion window inverted HOLD', guard.advance({
    decisionId: 'm12', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { windowEndMs: 1699999999000 }),
  }).reason === 'metrics_receipt_window_invalid');
  check('promotion receipt value mismatch HOLD', guard.advance({
    decisionId: 'm13', toStage: 10, evidence: evidence(),
    metrics: metrics(1, {}, { errorRate: 0.002 }),
  }).reason === 'metrics_receipt_value_mismatch');
  check('stage still 1 after all HOLDs', guard.getState().stage === 1);
  const promoted = guard.advance({
    decisionId: 'm14', toStage: 10, evidence: evidence(), metrics: metrics(1),
  });
  check('promotion with bound receipt ok + receipt in decision',
    promoted.decision === 'advance' && promoted.metricsReceiptValid === true
    && promoted.metricsReceipt.stage === 1
    && promoted.metricsReceipt.manifestDigest === MANIFEST_DIGEST);
  check('promotion 10->50 without metrics HOLD', guard.advance({
    decisionId: 'm15', toStage: 50, evidence: evidence(),
  }).decision === 'hold');
  check('evaluate continue without receipt HOLD', guard.evaluate({
    decisionId: 'm16', metrics: { errorRate: 0.001, frameP95Ms: 10 }, evidence: evidence(),
  }).decision === 'hold');
  const dangerNoReceipt = guard.evaluate({
    decisionId: 'm17', metrics: { errorRate: 0.9, frameP95Ms: 100 }, evidence: evidence(),
  });
  check('danger report without receipt still rollbacks',
    dangerNoReceipt.decision === 'rollback' && dangerNoReceipt.metricsReceiptValid === false
    && guard.getState().stage === 0);
}

// --- 닷 HOLD 회귀 ② manifest 내용 digest 바인딩 ---
{
  const changedVersion = manifests();
  changedVersion[1] = { ...changedVersion[1], version: '2.0.0' };
  const changedQa = manifests();
  changedQa[1] = { ...changedQa[1], qaPassed: 99, qaTotal: 99 };
  check('manifest version change changes manifestDigest+plan digest',
    planRollout(config({ manifests: changedVersion })).manifestDigest !== MANIFEST_DIGEST
    && planRollout(config({ manifests: changedVersion })).digest !== plan.digest);
  check('manifest QA change changes manifestDigest+plan digest',
    planRollout(config({ manifests: changedQa })).manifestDigest !== MANIFEST_DIGEST
    && planRollout(config({ manifests: changedQa })).digest !== plan.digest);
  check('manifestDigest input-order independent',
    planRollout(config({ manifests: [...manifests()].reverse() })).manifestDigest === MANIFEST_DIGEST);
  check('validateModuleManifests binds manifestDigest',
    validateModuleManifests(manifests()).manifestDigest === MANIFEST_DIGEST);
  check('plan carries full manifests + manifestDigest',
    plan.manifestDigest === MANIFEST_DIGEST && plan.manifests.length === 3
    && plan.manifests[0].id === 'base' && plan.manifests[0].qaTotal === 10);
  const guard = freshGuard();
  check('state binds manifestDigest', guard.getState().manifestDigest === MANIFEST_DIGEST);
  check('guard plan binds manifestDigest', guard.plan().manifestDigest === MANIFEST_DIGEST);
  const adv = guard.advance({ decisionId: 'd1', toStage: 1, evidence: evidence() });
  check('advance decision binds manifestDigest', adv.manifestDigest === MANIFEST_DIGEST);
  const failed = guard.advance({ decisionId: 'd2', toStage: 50, evidence: evidence() });
  check('failed decision binds manifestDigest',
    failed.ok === false && failed.manifestDigest === MANIFEST_DIGEST);
  check('evidence manifestDigest mismatch reject', guard.advance({
    decisionId: 'd3', toStage: 10, evidence: evidence({ manifestDigest: 'e'.repeat(16) }),
    metrics: metrics(1),
  }).reason === 'evidence_manifest_digest_mismatch');
  check('evidence manifestDigest match ok', guard.advance({
    decisionId: 'd4', toStage: 10, evidence: evidence({ manifestDigest: MANIFEST_DIGEST }),
    metrics: metrics(1),
  }).decision === 'advance');
  const rolled = guard.rollback({
    decisionId: 'd5', toVersion: '4.7.0', toStage: 0, evidence: evidence(),
  });
  check('rollback decision binds manifestDigest', rolled.manifestDigest === MANIFEST_DIGEST);
  const reactivated = guard.reactivate({
    decisionId: 'd6', generation: 2, evidence: evidence({ sceneGeneration: 8 }),
  });
  check('reactivate decision binds manifestDigest', reactivated.manifestDigest === MANIFEST_DIGEST);
}

// --- 닷 HOLD 회귀 ③ registry 포화 시 위험 rollback 예약 경로 ---
{
  // 닷 재현 그대로: stage1 + 정상 evaluate 511건 = 512 포화 -> 위험 보고
  const guard = freshGuard();
  guard.advance({ decisionId: 'x0', toStage: 1, evidence: evidence() });
  for (let i = 0; i < 511; i += 1) {
    guard.evaluate({
      decisionId: 'x-e' + i, metrics: metrics(1, { errorRate: 0, frameP95Ms: 1 }), evidence: evidence(),
    });
  }
  check('registry saturated at 512', guard.getState().decisionCount === 512
    && guard.getState().normalDecisionCount === 512);
  check('normal decision blocked at saturation', guard.evaluate({
    decisionId: 'x-normal', metrics: metrics(1, { errorRate: 0, frameP95Ms: 1 }), evidence: evidence(),
  }).reason === 'decision_registry_full');
  const danger = guard.evaluate({
    decisionId: 'x-danger', metrics: { errorRate: 0.9, frameP95Ms: 100 }, evidence: evidence(),
  });
  check('danger rollback executes despite saturation',
    danger.decision === 'rollback' && guard.getState().stage === 0
    && guard.getState().activeVersion === '4.7.0' && flagsFalse(danger));
  check('safety ledger holds exactly the rollback',
    guard.getState().safetyDecisionCount === 1 && guard.getState().decisionCount === 513);
  const dangerReplay = guard.evaluate({
    decisionId: 'x-danger', metrics: { errorRate: 0.9, frameP95Ms: 100 }, evidence: evidence(),
  });
  check('safety rollback idempotent replay',
    dangerReplay.idempotent === true && dangerReplay.digest === danger.digest);
  check('safety decisionId conflict reject', guard.evaluate({
    decisionId: 'x-danger', metrics: { errorRate: 0.1, frameP95Ms: 10 }, evidence: evidence(),
  }).reason === 'decision_id_conflict');
  check('evaluate after safety rollback requires new generation', guard.evaluate({
    decisionId: 'x-after', metrics: metrics(0, { errorRate: 0, frameP95Ms: 1 }), evidence: evidence(),
  }).reason === 'rolled_back_requires_new_generation');
}
{
  // 포화 시 수동 rollback 도 예약 경로, 일반 승급은 상태 무변경 거부
  const guard = freshGuard();
  guard.advance({ decisionId: 'y0', toStage: 1, evidence: evidence() });
  for (let i = 0; i < 511; i += 1) {
    guard.evaluate({
      decisionId: 'y-e' + i, metrics: metrics(1, { errorRate: 0, frameP95Ms: 1 }), evidence: evidence(),
    });
  }
  const blockedAdvance = guard.advance({
    decisionId: 'y-adv', toStage: 10, evidence: evidence(), metrics: metrics(1),
  });
  check('promotion blocked at saturation, state unchanged',
    blockedAdvance.reason === 'decision_registry_full' && guard.getState().stage === 1);
  const manual = guard.rollback({
    decisionId: 'y-rb', toVersion: '4.7.0', toStage: 0, evidence: evidence(),
  });
  check('manual rollback executes despite saturation',
    manual.decision === 'rollback' && guard.getState().stage === 0);
  // 재활성화는 일반 결정이라 포화 시 거부되고 상태가 바뀌지 않는다(안전 상태 유지)
  const blockedReactivate = guard.reactivate({
    decisionId: 'y-re', generation: 2, evidence: evidence({ sceneGeneration: 8 }),
  });
  check('reactivate blocked at saturation, rolled-back state kept',
    blockedReactivate.reason === 'decision_registry_full'
    && guard.getState().rolledBack === true && guard.getState().generation === 1);
}
{
  // 포화 시 advance 위험 보고도 rollback, 실패한 rollback 시도는 등록되지 않음
  const guard = freshGuard();
  guard.advance({ decisionId: 'z0', toStage: 1, evidence: evidence() });
  for (let i = 0; i < 511; i += 1) {
    guard.evaluate({
      decisionId: 'z-e' + i, metrics: metrics(1, { errorRate: 0, frameP95Ms: 1 }), evidence: evidence(),
    });
  }
  check('invalid manual rollback at saturation fails unregistered', guard.rollback({
    decisionId: 'z-rb', toVersion: '4.8.0', toStage: 0, evidence: evidence(),
  }).reason === 'rollback_target_version_invalid');
  const dangerAdvance = guard.advance({
    decisionId: 'z-danger', toStage: 10, evidence: evidence(),
    metrics: { errorRate: 0.9, frameP95Ms: 100 },
  });
  check('danger advance rollbacks despite saturation',
    dangerAdvance.decision === 'rollback' && guard.getState().stage === 0);
  check('receipt extra field HOLD reason', freshGuard().advance({
    decisionId: 'z1', toStage: 1, evidence: evidence(),
    metrics: metrics(0, {}, { extra: 1 }),
  }).reason === 'metrics_receipt_unknown_field');
  check('receipt window too long HOLD reason', freshGuard().advance({
    decisionId: 'z2', toStage: 1, evidence: evidence(),
    metrics: metrics(0, {}, { windowEndMs: 1700000000000 + 604800001 }),
  }).reason === 'metrics_receipt_window_too_long');
}

console.log(`QA ${passed}/${total}` + (failures.length ? ' FAIL: ' + failures.join(', ') : ' PASS'));
if (failures.length) process.exit(1);
