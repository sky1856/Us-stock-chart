// dark_muse_upgrade_rollout_v1.js
// 다크뮤즈엔진 v4.8.0 — 단계별 어댑터 활성화 롤아웃 가드 (순수 로직, 로컬 전용)
//
// 목적: 현재 버전 -> 목표 버전으로 어댑터를 canary 단계(0->1->10->50->100)로
// 활성화하는 "결정"만 산출한다. 실제 적용/병합/검증은 호스트 몫이며,
// verified/applied/mergeAllowed 는 어떤 입력으로도 true 가 되지 않는다.
// 닷/아스트라 승인 플래그는 주장(claim)으로만 기록하고 증거로 취급하지 않는다.
//
// 정책 요약
// - semver: 다운그레이드/동일 버전 거부. 메이저 점프는 +1 이고 x.0.0 으로
//   리셋될 때만 허용, +2 이상 거부. 마이너/패치 전진 허용.
// - 매니페스트: id/version/deps/qaPassed/qaTotal/headSha 전부 필수,
//   qaPassed === qaTotal(>0), headSha 는 설정 headSha 와 정확히 일치,
//   의존 위상정렬(결정적 사전순 tie-break), 순환/누락 의존 거부.
//   정규화된 전체 매니페스트(id/version/deps/qa/headSha + 순서)의
//   manifestDigest 를 계획/guard/state/모든 결정에 바인딩한다.
//   (FNV digest 는 무결성 대조용이며 인증이 아니다.)
// - 단계: STAGES 의 다음 단계로만 단조 전진, 건너뛰기/역행/동일 거부.
//   초기 canary 진입(0->1)과 이후 승급을 분리한다. 승급(1->10->50->100)은
//   직전 단계의 실제 측정 receipt(stage/generation/sceneGeneration/기간/
//   샘플수/headSha/catalogDigest/manifestDigest + 측정값 일치)가 필수이며,
//   metrics 생략/미측정/바인딩 불일치는 HOLD 다. 버전/카탈로그 증거만으로
//   승급하지 않는다. metrics 를 제출하면 진입 단계에서도 receipt 가 필요하다.
// - 증거 바인딩: 매 결정마다 headSha/catalogDigest/sceneGeneration 이
//   바인딩 값과 정확히 일치해야 한다. evidence.manifestDigest 를 제출하면
//   설정 manifestDigest 와도 정확히 일치해야 한다.
// - 예산: errorRate/frameP95Ms 가 예산 "초과"하면(stage>0) rollback 결정,
//   stage=0 이면 hold(rollback 미소모). 예산과 같으면 통과.
//   위험(예산 초과) 보고는 receipt 가 없거나 틀려도 rollback 을 막지 않는다:
//   승급은 엄격히, 안전 방향(rollback)은 fail-safe 로 처리한다.
// - rollback: 원래 버전 + stage 0 으로만, 세대(generation)당 1회.
// - 재활성화: rollback 이후에만, 더 큰 generation + 더 큰 sceneGeneration 필요.
//   새 세대에서 rollback 1회가 다시 허용된다. headSha/catalogDigest 는 동일 바인딩 유지
//   (새 헤드면 새 가드를 만들어야 한다).
// - 멱등: 같은 decisionId + 같은 payload 는 상태 변화 없이 같은 결정을
//   idempotent:true 로 반환(digest 동일). 같은 id + 다른 payload 는 충돌 거부.
//   실패 결정도 등록되어 같은 규칙을 따른다(적대적 입력으로 스냅샷 자체가
//   실패한 경우는 decisionId 를 신뢰할 수 없어 등록하지 않는다).
// - 레지스트리 포화: 일반 결정은 maxDecisions 까지만 등록한다. 포화 상태에서도
//   실제 rollback 결정(위험 보고/수동 rollback)만은 예약 안전 경로로 실행되며,
//   세대당 1건만 안전 ledger 에 보관한다(재활성화 시 비운다. 옛 안전 결정의
//   재전송은 sceneGeneration 증거 불일치로 거부되므로 eviction 이 안전하다).
//   포화 시 일반 승급/계속 결정은 상태를 바꾸지 않고 decision_registry_full 로
//   거부하고, 실패 결정은 등록하지 않는다(같은 입력 재전송은 같은 실패를 낸다).
//   포화된 guard 는 rollback 전용 terminal 상태이며, 새 세대 롤아웃은 호스트가
//   새 generation/sceneGeneration 으로 새 guard 를 만들어 시작한다.
//   실제 rollback 적용/readback 은 호스트 몫이다.
// - 적대적 입력: own descriptor 스냅샷만 읽는다. getter 는 호출하지 않고 거부,
//   Proxy 트랩이 던지거나 두 번의 스냅샷이 다르면 거부, 희소 배열/NaN/Infinity/
//   __proto__/constructor/prototype 키, 밀반입된 verified/applied/mergeAllowed
//   필드(중첩 포함), 미지 필드, 심볼 키, 비평면 객체를 전부 fail-closed 거부.
//   완벽히 일관된 Proxy 는 스냅샷 값 자체로만 판단하므로 라이브 객체를 신뢰하지 않는다.
// - 재진입: 스냅샷 트랩 안에서 공개 API/가드 메서드를 다시 부르면 거부한다.

export const ENGINE_VERSION = '4.8.0';
export const MODULE_ID = 'dark_muse_upgrade_rollout_v1';
export const MODULE_VERSION = '1.1.0';
export const VERSION = MODULE_VERSION;
export const verified = false;
export const applied = false;
export const mergeAllowed = false;
export const STAGES = Object.freeze([0, 1, 10, 50, 100]);
export const LIMITS = Object.freeze({
  maxManifests: 256,
  maxDepsPerModule: 64,
  maxDecisions: 512,
  maxQaTotal: 100000,
  maxFrameP95Ms: 10000,
  maxGeneration: 2147483647,
  // 측정 receipt 정책: 직전 단계에서 최소 이만큼 측정해야 승급한다.
  minMetricSamples: 100,
  maxMetricSamples: 10000000,
  minMetricWindowMs: 60000,
  maxMetricWindowMs: 604800000, // 7일
  maxMetricTimestampMs: 4102444800000, // 2100-01-01
  // 레지스트리 포화 시 예약 안전 경로: 세대당 rollback 결정 1건만 보관.
  maxSafetyDecisionsPerGeneration: 1,
});

const ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
const DECISION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const HEAD_SHA_RE = /^[0-9a-f]{7,40}$/;
const CATALOG_DIGEST_RE = /^[0-9a-f]{16,64}$/;
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SMUGGLED_KEYS = new Set(['verified', 'applied', 'mergeAllowed']);

// ---------------------------------------------------------------------------
// 공통: 실패 객체 / digest / 동결
// ---------------------------------------------------------------------------

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function canonical(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  if (typeof value === 'number') return JSON.stringify(Object.is(value, -0) ? 0 : value);
  return JSON.stringify(value);
}

// FNV-1a 64-bit over UTF-8. 결정적이며 플랫폼 독립적이다(보안 해시 아님).
function digestOf(value) {
  const bytes = new TextEncoder().encode(canonical(value));
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

function baseFields() {
  return {
    engineVersion: ENGINE_VERSION,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    verified: false,
    applied: false,
    mergeAllowed: false,
  };
}

function makeFail(reason, extra) {
  const core = { ok: false, reason, ...(extra || {}), ...baseFields() };
  return deepFreeze({ ...core, digest: digestOf(core) });
}

function makeDecision(fields) {
  const core = { ok: true, ...fields, ...baseFields() };
  return deepFreeze({ ...core, idempotent: false, digest: digestOf(core) });
}

// ---------------------------------------------------------------------------
// 재진입 펜스: 스냅샷 트랩이 공개 진입점을 다시 부르는 것을 막는다.
// ---------------------------------------------------------------------------

let busy = false;
function withBusy(fn) {
  if (busy) return makeFail('reentrant_call');
  busy = true;
  try {
    return fn();
  } finally {
    busy = false;
  }
}

// ---------------------------------------------------------------------------
// 적대적 입력 스냅샷 (own descriptor 만, getter 미호출)
// ---------------------------------------------------------------------------

class Fail extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}
function fail(reason) {
  throw new Fail(reason);
}

function snapshotOnce(value, ctx, depth) {
  ctx.nodes += 1;
  if (ctx.nodes > 10000) fail('input_too_large');
  if (depth > 12) fail('input_too_deep');
  if (value === null) return null;
  const type = typeof value;
  if (type === 'string') {
    if (value.length > 4096) fail('string_too_long');
    return value;
  }
  if (type === 'boolean') return value;
  if (type === 'number') {
    if (!Number.isFinite(value)) fail('non_finite_number');
    return Object.is(value, -0) ? 0 : value;
  }
  if (type !== 'object') fail('unsupported_type');

  if (Array.isArray(value)) {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const ownKeys = Reflect.ownKeys(value);
    for (const key of ownKeys) {
      if (typeof key === 'symbol') fail('symbol_key');
    }
    const lengthDesc = descriptors.length;
    if (!lengthDesc || !('value' in lengthDesc)) fail('hostile_input');
    const length = lengthDesc.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > 1024) fail('invalid_array_length');
    if (ownKeys.length !== length + 1) {
      // 희소 배열이거나 인덱스 외 추가 키가 있다.
      fail(ownKeys.length < length + 1 ? 'sparse_array' : 'array_extra_keys');
    }
    const out = [];
    for (let i = 0; i < length; i += 1) {
      const desc = descriptors[String(i)];
      if (!desc) fail('sparse_array');
      if (!('value' in desc)) fail('getter_field');
      if (!desc.enumerable) fail('non_enumerable_field');
      out.push(snapshotOnce(desc.value, ctx, depth + 1));
    }
    return out;
  }

  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) fail('not_plain_object');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const ownKeys = Reflect.ownKeys(value);
  const out = {};
  for (const key of ownKeys) {
    if (typeof key === 'symbol') fail('symbol_key');
    if (FORBIDDEN_KEYS.has(key)) fail('forbidden_key');
    if (SMUGGLED_KEYS.has(key)) fail('smuggled_authority_field');
    const desc = descriptors[key];
    if (!desc) fail('hostile_input');
    if (!('value' in desc)) fail('getter_field');
    if (!desc.enumerable) fail('non_enumerable_field');
    out[key] = snapshotOnce(desc.value, ctx, depth + 1);
  }
  return out;
}

// 두 번 스냅샷해 다르면 일관성 없는 Proxy 로 보고 거부한다.
function snapshotInput(value) {
  try {
    const first = snapshotOnce(value, { nodes: 0 }, 0);
    const second = snapshotOnce(value, { nodes: 0 }, 0);
    if (canonical(first) !== canonical(second)) return { ok: false, reason: 'inconsistent_input' };
    return { ok: true, value: first };
  } catch (err) {
    if (err instanceof Fail) return { ok: false, reason: err.reason };
    return { ok: false, reason: 'hostile_input' };
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkKeys(obj, required, optional) {
  if (!isObject(obj)) return 'expected_object';
  const allowed = new Set([...required, ...(optional || [])]);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) return 'unknown_field';
  }
  for (const key of required) {
    if (!(key in obj)) return 'missing_field';
  }
  return null;
}

function isBoundedInt(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

// ---------------------------------------------------------------------------
// semver
// ---------------------------------------------------------------------------

function parseSemverInternal(value) {
  if (typeof value !== 'string') return null;
  const match = SEMVER_RE.exec(value);
  if (!match) return null;
  const parts = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (parts.some((p) => !Number.isSafeInteger(p) || p > 999999)) return null;
  return parts;
}

function compareParts(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

// {kind} 또는 {reason}
function transitionInternal(currentVersion, targetVersion) {
  const current = parseSemverInternal(currentVersion);
  const target = parseSemverInternal(targetVersion);
  if (!current || !target) return { reason: 'invalid_semver' };
  const cmp = compareParts(target, current);
  if (cmp === 0) return { reason: 'same_version' };
  if (cmp < 0) return { reason: 'downgrade_not_allowed' };
  if (target[0] > current[0]) {
    if (target[0] - current[0] > 1) return { reason: 'major_jump_too_large' };
    if (target[1] !== 0 || target[2] !== 0) return { reason: 'major_jump_must_reset_to_x_0_0' };
    return { kind: 'major' };
  }
  if (target[1] > current[1]) return { kind: 'minor' };
  return { kind: 'patch' };
}

export function parseSemver(value) {
  return withBusy(() => {
    const snap = snapshotInput(value);
    if (!snap.ok) return makeFail(snap.reason);
    const parts = parseSemverInternal(snap.value);
    if (!parts) return makeFail('invalid_semver');
    return makeDecision({
      decision: 'parse_semver',
      version: snap.value,
      major: parts[0],
      minor: parts[1],
      patch: parts[2],
    });
  });
}

export function compareSemver(a, b) {
  return withBusy(() => {
    const snap = snapshotInput([a, b]);
    if (!snap.ok) return makeFail(snap.reason);
    const left = parseSemverInternal(snap.value[0]);
    const right = parseSemverInternal(snap.value[1]);
    if (!left || !right) return makeFail('invalid_semver');
    return makeDecision({
      decision: 'compare_semver',
      left: snap.value[0],
      right: snap.value[1],
      cmp: compareParts(left, right),
    });
  });
}

export function validateVersionTransition(input) {
  return withBusy(() => {
    const snap = snapshotInput(input);
    if (!snap.ok) return makeFail(snap.reason);
    const keyError = checkKeys(snap.value, ['currentVersion', 'targetVersion']);
    if (keyError) return makeFail(keyError);
    const result = transitionInternal(snap.value.currentVersion, snap.value.targetVersion);
    if (result.reason) return makeFail(result.reason);
    return makeDecision({
      decision: 'version_transition',
      currentVersion: snap.value.currentVersion,
      targetVersion: snap.value.targetVersion,
      transitionKind: result.kind,
    });
  });
}

// ---------------------------------------------------------------------------
// 모듈 매니페스트 검증 + 위상정렬
// ---------------------------------------------------------------------------

// snapshot 된 배열을 받는다. {order, manifests} 또는 {reason}
function validateManifestsInternal(manifests) {
  if (!Array.isArray(manifests)) return { reason: 'expected_array' };
  if (manifests.length === 0) return { reason: 'empty_manifests' };
  if (manifests.length > LIMITS.maxManifests) return { reason: 'too_many_manifests' };

  const byId = new Map();
  for (const manifest of manifests) {
    const keyError = checkKeys(manifest, ['id', 'version', 'deps', 'qaPassed', 'qaTotal', 'headSha']);
    if (keyError) return { reason: keyError };
    if (typeof manifest.id !== 'string' || !ID_RE.test(manifest.id)) return { reason: 'invalid_module_id' };
    if (byId.has(manifest.id)) return { reason: 'duplicate_module_id' };
    if (!parseSemverInternal(manifest.version)) return { reason: 'invalid_semver' };
    if (!Array.isArray(manifest.deps)) return { reason: 'expected_array' };
    if (manifest.deps.length > LIMITS.maxDepsPerModule) return { reason: 'too_many_deps' };
    const depSet = new Set();
    for (const dep of manifest.deps) {
      if (typeof dep !== 'string' || !ID_RE.test(dep)) return { reason: 'invalid_dependency_id' };
      if (dep === manifest.id) return { reason: 'self_dependency' };
      if (depSet.has(dep)) return { reason: 'duplicate_dependency' };
      depSet.add(dep);
    }
    if (!isBoundedInt(manifest.qaTotal, 1, LIMITS.maxQaTotal)) return { reason: 'invalid_qa_total' };
    if (!isBoundedInt(manifest.qaPassed, 0, LIMITS.maxQaTotal)) return { reason: 'invalid_qa_passed' };
    if (manifest.qaPassed !== manifest.qaTotal) return { reason: 'qa_incomplete' };
    if (typeof manifest.headSha !== 'string' || !HEAD_SHA_RE.test(manifest.headSha)) {
      return { reason: 'invalid_head_sha' };
    }
    byId.set(manifest.id, {
      id: manifest.id,
      version: manifest.version,
      deps: [...manifest.deps].sort(),
      qaPassed: manifest.qaPassed,
      qaTotal: manifest.qaTotal,
      headSha: manifest.headSha,
    });
  }

  for (const manifest of byId.values()) {
    for (const dep of manifest.deps) {
      if (!byId.has(dep)) return { reason: 'missing_dependency' };
    }
  }

  // Kahn 위상정렬, 준비 집합에서 사전순 최소 선택으로 결정적 순서 보장.
  const indegree = new Map();
  const dependents = new Map();
  for (const id of byId.keys()) {
    indegree.set(id, 0);
    dependents.set(id, []);
  }
  for (const manifest of byId.values()) {
    indegree.set(manifest.id, manifest.deps.length);
    for (const dep of manifest.deps) dependents.get(dep).push(manifest.id);
  }
  const ready = [...byId.keys()].filter((id) => indegree.get(id) === 0).sort();
  const order = [];
  while (ready.length > 0) {
    const id = ready.shift();
    order.push(id);
    for (const next of dependents.get(id)) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) {
        ready.push(next);
        ready.sort();
      }
    }
  }
  if (order.length !== byId.size) return { reason: 'dependency_cycle' };

  const normalized = order.map((id) => byId.get(id));
  // 정규화된 전체 매니페스트 내용 바인딩: id/version/deps(정렬)/qaPassed/
  // qaTotal/headSha 전부와 위상 순서를 포함한다. 입력 배열 순서와 무관하다.
  // FNV digest 는 인증이 아니라 내용 변경 대조용이다.
  const manifestDigest = digestOf({ order, manifests: normalized });
  return { order, manifests: normalized, manifestDigest };
}

export function validateModuleManifests(manifests) {
  return withBusy(() => {
    const snap = snapshotInput(manifests);
    if (!snap.ok) return makeFail(snap.reason);
    const result = validateManifestsInternal(snap.value);
    if (result.reason) return makeFail(result.reason);
    return makeDecision({
      decision: 'validate_manifests',
      order: result.order,
      manifests: result.manifests,
      manifestDigest: result.manifestDigest,
    });
  });
}

// ---------------------------------------------------------------------------
// 설정 검증 / 계획
// ---------------------------------------------------------------------------

// snapshot 된 설정을 받는다. {config} 또는 {reason}
function validateConfigInternal(input) {
  const keyError = checkKeys(
    input,
    ['currentVersion', 'targetVersion', 'manifests', 'headSha', 'catalogDigest', 'sceneGeneration', 'budgets'],
    ['generation'],
  );
  if (keyError) return { reason: keyError };

  const transition = transitionInternal(input.currentVersion, input.targetVersion);
  if (transition.reason) return { reason: transition.reason };

  if (typeof input.headSha !== 'string' || !HEAD_SHA_RE.test(input.headSha)) {
    return { reason: 'invalid_head_sha' };
  }
  if (typeof input.catalogDigest !== 'string' || !CATALOG_DIGEST_RE.test(input.catalogDigest)) {
    return { reason: 'invalid_catalog_digest' };
  }
  if (!isBoundedInt(input.sceneGeneration, 1, LIMITS.maxGeneration)) {
    return { reason: 'invalid_scene_generation' };
  }
  const generation = 'generation' in input ? input.generation : 1;
  if (!isBoundedInt(generation, 1, LIMITS.maxGeneration)) return { reason: 'invalid_generation' };

  const budgetError = checkKeys(input.budgets, ['maxErrorRate', 'maxFrameP95Ms']);
  if (budgetError) return { reason: budgetError };
  const { maxErrorRate, maxFrameP95Ms } = input.budgets;
  if (typeof maxErrorRate !== 'number' || maxErrorRate <= 0 || maxErrorRate > 1) {
    return { reason: 'invalid_error_rate_budget' };
  }
  if (typeof maxFrameP95Ms !== 'number' || maxFrameP95Ms <= 0 || maxFrameP95Ms > LIMITS.maxFrameP95Ms) {
    return { reason: 'invalid_frame_p95_budget' };
  }

  const manifestResult = validateManifestsInternal(input.manifests);
  if (manifestResult.reason) return { reason: manifestResult.reason };
  for (const manifest of manifestResult.manifests) {
    if (manifest.headSha !== input.headSha) return { reason: 'manifest_head_sha_mismatch' };
  }

  return {
    config: {
      currentVersion: input.currentVersion,
      targetVersion: input.targetVersion,
      transitionKind: transition.kind,
      order: manifestResult.order,
      manifests: manifestResult.manifests,
      manifestDigest: manifestResult.manifestDigest,
      headSha: input.headSha,
      catalogDigest: input.catalogDigest,
      sceneGeneration: input.sceneGeneration,
      generation,
      budgets: { maxErrorRate, maxFrameP95Ms },
    },
  };
}

function planFields(config) {
  return {
    decision: 'plan',
    currentVersion: config.currentVersion,
    targetVersion: config.targetVersion,
    transitionKind: config.transitionKind,
    order: [...config.order],
    manifests: config.manifests.map((m) => ({ ...m, deps: [...m.deps] })),
    manifestDigest: config.manifestDigest,
    stages: [...STAGES],
    headSha: config.headSha,
    catalogDigest: config.catalogDigest,
    sceneGeneration: config.sceneGeneration,
    generation: config.generation,
    budgets: { ...config.budgets },
  };
}

export function planRollout(input) {
  return withBusy(() => {
    const snap = snapshotInput(input);
    if (!snap.ok) return makeFail(snap.reason);
    const result = validateConfigInternal(snap.value);
    if (result.reason) return makeFail(result.reason);
    return makeDecision(planFields(result.config));
  });
}

export function computeDigest(value) {
  return withBusy(() => {
    const snap = snapshotInput(value);
    if (!snap.ok) return makeFail(snap.reason);
    const core = { ok: true, decision: 'digest', valueDigest: digestOf(snap.value), ...baseFields() };
    return deepFreeze({ ...core, digest: digestOf(core) });
  });
}

// ---------------------------------------------------------------------------
// 롤아웃 가드 (상태ful 결정 기계)
// ---------------------------------------------------------------------------

export function createRolloutGuard(input) {
  return withBusy(() => {
    const snap = snapshotInput(input);
    if (!snap.ok) return makeFail(snap.reason);
    const result = validateConfigInternal(snap.value);
    if (result.reason) return makeFail(result.reason);
    const config = result.config;

    const state = {
      stageIndex: 0,
      stage: 0,
      activeVersion: config.currentVersion,
      generation: config.generation,
      sceneGeneration: config.sceneGeneration,
      rolledBack: false,
      rollbackUsed: false,
    };
    const decisions = new Map(); // decisionId -> {fingerprint, result} (일반, 상한 있음)
    // 예약 안전 ledger: 레지스트리 포화 시 실행된 rollback 결정만 세대당
    // 1건 보관한다. 재활성화(새 세대) 시 비운다.
    const safetyDecisions = new Map();

    function stateView() {
      const core = {
        ok: true,
        decision: 'state',
        currentVersion: config.currentVersion,
        targetVersion: config.targetVersion,
        activeVersion: state.activeVersion,
        stage: state.stage,
        stages: [...STAGES],
        order: [...config.order],
        manifestDigest: config.manifestDigest,
        generation: state.generation,
        sceneGeneration: state.sceneGeneration,
        headSha: config.headSha,
        catalogDigest: config.catalogDigest,
        rolledBack: state.rolledBack,
        rollbackUsed: state.rollbackUsed,
        decisionCount: decisions.size + safetyDecisions.size,
        normalDecisionCount: decisions.size,
        safetyDecisionCount: safetyDecisions.size,
        decisionRegistryCapacity: LIMITS.maxDecisions,
        ...baseFields(),
      };
      return deepFreeze({ ...core, digest: digestOf(core) });
    }

    // 증거 바인딩 검증. {claims} 또는 {reason}
    function validateEvidence(evidence, allowNewScene) {
      const keyError = checkKeys(
        evidence,
        ['headSha', 'catalogDigest', 'sceneGeneration'],
        ['dotApproved', 'astraApproved', 'manifestDigest'],
      );
      if (keyError) return { reason: keyError };
      if (typeof evidence.headSha !== 'string' || !HEAD_SHA_RE.test(evidence.headSha)) {
        return { reason: 'invalid_head_sha' };
      }
      if (evidence.headSha !== config.headSha) return { reason: 'evidence_head_sha_mismatch' };
      if (typeof evidence.catalogDigest !== 'string' || !CATALOG_DIGEST_RE.test(evidence.catalogDigest)) {
        return { reason: 'invalid_catalog_digest' };
      }
      if (evidence.catalogDigest !== config.catalogDigest) {
        return { reason: 'evidence_catalog_digest_mismatch' };
      }
      if (!isBoundedInt(evidence.sceneGeneration, 1, LIMITS.maxGeneration)) {
        return { reason: 'invalid_scene_generation' };
      }
      if (allowNewScene) {
        if (evidence.sceneGeneration <= state.sceneGeneration) {
          return { reason: 'scene_generation_not_new' };
        }
      } else if (evidence.sceneGeneration !== state.sceneGeneration) {
        return { reason: 'evidence_scene_generation_mismatch' };
      }
      if ('manifestDigest' in evidence && evidence.manifestDigest !== config.manifestDigest) {
        return { reason: 'evidence_manifest_digest_mismatch' };
      }
      for (const flag of ['dotApproved', 'astraApproved']) {
        if (flag in evidence && typeof evidence[flag] !== 'boolean') {
          return { reason: 'invalid_approval_claim' };
        }
      }
      return {
        claims: {
          dotApprovalClaim: evidence.dotApproved === true,
          astraApprovalClaim: evidence.astraApproved === true,
          approvalVerified: false,
        },
      };
    }

    // 측정 receipt 검증. 직전(현재) 단계에서 실제로 측정했다는 바인딩:
    // stage/generation/sceneGeneration/headSha/catalogDigest/manifestDigest
    // 정확 일치 + 측정 기간/샘플수 정책 + receipt 측정값이 metrics 와 일치.
    // receipt 오류 이유 문자열 또는 null 을 반환한다.
    function validateMetricsReceipt(receipt, metrics) {
      const keyError = checkKeys(receipt, [
        'stage',
        'generation',
        'sceneGeneration',
        'headSha',
        'catalogDigest',
        'manifestDigest',
        'windowStartMs',
        'windowEndMs',
        'sampleCount',
        'errorRate',
        'frameP95Ms',
      ]);
      if (keyError) return 'metrics_receipt_' + keyError;
      if (receipt.stage !== state.stage) return 'metrics_receipt_stage_mismatch';
      if (receipt.generation !== state.generation) return 'metrics_receipt_generation_mismatch';
      if (receipt.sceneGeneration !== state.sceneGeneration) {
        return 'metrics_receipt_scene_generation_mismatch';
      }
      if (receipt.headSha !== config.headSha) return 'metrics_receipt_head_sha_mismatch';
      if (receipt.catalogDigest !== config.catalogDigest) {
        return 'metrics_receipt_catalog_digest_mismatch';
      }
      if (receipt.manifestDigest !== config.manifestDigest) {
        return 'metrics_receipt_manifest_digest_mismatch';
      }
      if (
        !isBoundedInt(receipt.windowStartMs, 0, LIMITS.maxMetricTimestampMs) ||
        !isBoundedInt(receipt.windowEndMs, 0, LIMITS.maxMetricTimestampMs) ||
        receipt.windowEndMs <= receipt.windowStartMs
      ) {
        return 'metrics_receipt_window_invalid';
      }
      const windowMs = receipt.windowEndMs - receipt.windowStartMs;
      if (windowMs < LIMITS.minMetricWindowMs) return 'metrics_receipt_window_too_short';
      if (windowMs > LIMITS.maxMetricWindowMs) return 'metrics_receipt_window_too_long';
      if (!isBoundedInt(receipt.sampleCount, LIMITS.minMetricSamples, LIMITS.maxMetricSamples)) {
        return 'metrics_receipt_sample_count_invalid';
      }
      if (receipt.errorRate !== metrics.errorRate || receipt.frameP95Ms !== metrics.frameP95Ms) {
        return 'metrics_receipt_value_mismatch';
      }
      return null;
    }

    // {exceeded:[...], receiptError, receiptSummary} 또는 {reason}
    // 측정값 자체가 잘못된 경우만 reason(실패)이고, receipt 누락/불일치는
    // receiptError 로 분리한다: 승급/계속은 HOLD, 위험 rollback 은 막지 않는다.
    function validateMetrics(metrics) {
      const keyError = checkKeys(metrics, ['errorRate', 'frameP95Ms'], ['receipt']);
      if (keyError) return { reason: keyError };
      if (typeof metrics.errorRate !== 'number' || metrics.errorRate < 0 || metrics.errorRate > 1) {
        return { reason: 'invalid_error_rate' };
      }
      if (
        typeof metrics.frameP95Ms !== 'number' ||
        metrics.frameP95Ms < 0 ||
        metrics.frameP95Ms > LIMITS.maxFrameP95Ms
      ) {
        return { reason: 'invalid_frame_p95' };
      }
      const exceeded = [];
      if (metrics.errorRate > config.budgets.maxErrorRate) exceeded.push('error_rate');
      if (metrics.frameP95Ms > config.budgets.maxFrameP95Ms) exceeded.push('frame_p95');
      let receiptError = 'metrics_receipt_required';
      let receiptSummary = null;
      if ('receipt' in metrics) {
        receiptError = validateMetricsReceipt(metrics.receipt, metrics);
        if (!receiptError) {
          const r = metrics.receipt;
          receiptSummary = {
            stage: r.stage,
            generation: r.generation,
            sceneGeneration: r.sceneGeneration,
            headSha: r.headSha,
            catalogDigest: r.catalogDigest,
            manifestDigest: r.manifestDigest,
            windowStartMs: r.windowStartMs,
            windowEndMs: r.windowEndMs,
            sampleCount: r.sampleCount,
            errorRate: r.errorRate,
            frameP95Ms: r.frameP95Ms,
          };
        }
      }
      return { exceeded, receiptError, receiptSummary };
    }

    function metricsFields(metricsResult) {
      if (!metricsResult) return { metricsReceiptValid: false };
      return {
        metricsReceiptValid: !metricsResult.receiptError,
        ...(metricsResult.receiptSummary
          ? { metricsReceipt: metricsResult.receiptSummary }
          : {}),
      };
    }

    function boundFields(claims) {
      return {
        generation: state.generation,
        sceneGeneration: state.sceneGeneration,
        headSha: config.headSha,
        catalogDigest: config.catalogDigest,
        manifestDigest: config.manifestDigest,
        currentVersion: config.currentVersion,
        targetVersion: config.targetVersion,
        ...claims,
      };
    }

    // rollback 상태 전이. 호출 전에 모든 검증을 끝낸 상태여야 한다.
    function applyRollback(decisionId, claims, reason, exceeded, requestedStage, extra) {
      const fromStage = state.stage;
      state.stageIndex = 0;
      state.stage = 0;
      state.activeVersion = config.currentVersion;
      state.rolledBack = true;
      state.rollbackUsed = true;
      const fields = {
        decision: 'rollback',
        decisionId,
        reason,
        fromStage,
        toStage: 0,
        activeVersion: state.activeVersion,
        ...boundFields(claims),
      };
      if (exceeded) fields.exceeded = exceeded;
      if (requestedStage !== undefined) fields.requestedStage = requestedStage;
      if (extra) Object.assign(fields, extra);
      return makeDecision(fields);
    }

    // 모든 guard 결정(실패 포함)에 manifestDigest 를 바인딩한다.
    function ensureManifestDigest(result) {
      if (result.manifestDigest === config.manifestDigest) return result;
      const { digest, ...core } = result;
      const bound = { ...core, manifestDigest: config.manifestDigest };
      return deepFreeze({ ...bound, digest: digestOf(bound) });
    }

    // decisionId 멱등 래퍼. executor 는 검증 완료 후에만 상태를 바꾼다.
    // 레지스트리 포화 시에도 실제 rollback 결정만 예약 안전 경로로 실행하고
    // 세대당 1건 안전 ledger 에 보관한다. 그 외 성공 결정은 실행 결과를
    // 버리고 상태를 원상 복구한 뒤 decision_registry_full 로 거부하며,
    // 실패 결정은 등록하지 않고 그대로 반환한다(재전송 시 같은 실패).
    function runDecision(action, inputSnapshot, executor) {
      const decisionId = isObject(inputSnapshot) ? inputSnapshot.decisionId : undefined;
      if (typeof decisionId !== 'string' || !DECISION_ID_RE.test(decisionId)) {
        return ensureManifestDigest(makeFail('invalid_decision_id'));
      }
      const fingerprint = canonical({ action, input: inputSnapshot });
      const existing = decisions.get(decisionId) || safetyDecisions.get(decisionId);
      if (existing) {
        if (existing.fingerprint !== fingerprint) {
          return ensureManifestDigest(makeFail('decision_id_conflict', { decisionId }));
        }
        return deepFreeze({ ...existing.result, idempotent: true });
      }
      const registryFull = decisions.size >= LIMITS.maxDecisions;
      const stateBefore = registryFull ? { ...state } : null;
      const safetyBefore = registryFull ? [...safetyDecisions.entries()] : null;
      const result = ensureManifestDigest(executor(decisionId));
      if (!registryFull) {
        decisions.set(decisionId, { fingerprint, result });
        return result;
      }
      if (result.ok && result.decision === 'rollback') {
        // 안전 경로: 세대당 rollback 은 1회뿐이라 ledger 는 최대 1건이다.
        if (safetyDecisions.size >= LIMITS.maxSafetyDecisionsPerGeneration) {
          Object.assign(state, stateBefore);
          safetyDecisions.clear();
          for (const [k, v] of safetyBefore) safetyDecisions.set(k, v);
          return ensureManifestDigest(makeFail('decision_registry_full', { decisionId }));
        }
        safetyDecisions.set(decisionId, { fingerprint, result });
        return result;
      }
      Object.assign(state, stateBefore);
      safetyDecisions.clear();
      for (const [k, v] of safetyBefore) safetyDecisions.set(k, v);
      if (!result.ok) return result;
      return ensureManifestDigest(makeFail('decision_registry_full', { decisionId }));
    }

    function advanceInternal(inputSnapshot) {
      return runDecision('advance', inputSnapshot, (decisionId) => {
        const keyError = checkKeys(inputSnapshot, ['decisionId', 'toStage', 'evidence'], ['metrics']);
        if (keyError) return makeFail(keyError, { decisionId });
        if (!Number.isSafeInteger(inputSnapshot.toStage) || !STAGES.includes(inputSnapshot.toStage)) {
          return makeFail('invalid_stage', { decisionId });
        }
        const evidence = validateEvidence(inputSnapshot.evidence, false);
        if (evidence.reason) return makeFail(evidence.reason, { decisionId });
        let metricsResult = null;
        if ('metrics' in inputSnapshot) {
          metricsResult = validateMetrics(inputSnapshot.metrics);
          if (metricsResult.reason) return makeFail(metricsResult.reason, { decisionId });
        }
        const exceeded = metricsResult ? metricsResult.exceeded : [];
        // 위험 보고는 승급 요청 형태와 무관하게 rollback 을 우선한다.
        // receipt 누락/불일치가 안전 방향을 막지 않는다.
        if (exceeded.length > 0 && state.stage > 0 && !state.rolledBack) {
          return applyRollback(
            decisionId,
            evidence.claims,
            'budget_exceeded',
            exceeded,
            inputSnapshot.toStage,
            metricsFields(metricsResult),
          );
        }
        if (state.rolledBack) return makeFail('rolled_back_requires_new_generation', { decisionId });
        if (state.stage === 100) return makeFail('rollout_complete', { decisionId });
        if (inputSnapshot.toStage <= state.stage) {
          return makeFail('stage_not_monotonic', { decisionId });
        }
        const nextStage = STAGES[state.stageIndex + 1];
        if (inputSnapshot.toStage > nextStage) return makeFail('stage_skip', { decisionId });

        if (exceeded.length > 0) {
          // stage 0 에서 예산 초과: 진입 HOLD, rollback 미소모.
          return makeDecision({
            decision: 'hold',
            decisionId,
            reason: 'budget_exceeded',
            exceeded,
            stage: state.stage,
            requestedStage: inputSnapshot.toStage,
            activeVersion: state.activeVersion,
            ...metricsFields(metricsResult),
            ...boundFields(evidence.claims),
          });
        }

        // 승급(직전 단계 >0)은 직전 단계 측정 receipt 필수. metrics 생략이나
        // receipt 바인딩 불일치는 미측정 HOLD 이며 단계는 변하지 않는다.
        // 초기 canary 진입(0->1)은 metrics 없이 가능하지만, metrics 를
        // 제출했다면 그 receipt 도 바인딩이 맞아야 한다.
        const receiptError = metricsResult
          ? metricsResult.receiptError
          : state.stage > 0
            ? 'metrics_receipt_required'
            : null;
        if (receiptError) {
          return makeDecision({
            decision: 'hold',
            decisionId,
            reason: receiptError,
            stage: state.stage,
            requestedStage: inputSnapshot.toStage,
            activeVersion: state.activeVersion,
            ...metricsFields(metricsResult),
            ...boundFields(evidence.claims),
          });
        }

        const fromStage = state.stage;
        state.stageIndex += 1;
        state.stage = inputSnapshot.toStage;
        state.activeVersion = config.targetVersion;
        return makeDecision({
          decision: 'advance',
          decisionId,
          fromStage,
          toStage: state.stage,
          activeVersion: state.activeVersion,
          order: [...config.order],
          ...metricsFields(metricsResult),
          ...boundFields(evidence.claims),
        });
      });
    }

    function evaluateInternal(inputSnapshot) {
      return runDecision('evaluate', inputSnapshot, (decisionId) => {
        const keyError = checkKeys(inputSnapshot, ['decisionId', 'metrics', 'evidence']);
        if (keyError) return makeFail(keyError, { decisionId });
        const evidence = validateEvidence(inputSnapshot.evidence, false);
        if (evidence.reason) return makeFail(evidence.reason, { decisionId });
        const metrics = validateMetrics(inputSnapshot.metrics);
        if (metrics.reason) return makeFail(metrics.reason, { decisionId });
        if (state.rolledBack) return makeFail('rolled_back_requires_new_generation', { decisionId });

        if (metrics.exceeded.length > 0) {
          if (state.stage > 0) {
            // 위험 보고는 receipt 상태와 무관하게 rollback 한다.
            return applyRollback(
              decisionId,
              evidence.claims,
              'budget_exceeded',
              metrics.exceeded,
              undefined,
              metricsFields(metrics),
            );
          }
          return makeDecision({
            decision: 'hold',
            decisionId,
            reason: 'budget_exceeded',
            exceeded: metrics.exceeded,
            stage: state.stage,
            activeVersion: state.activeVersion,
            ...metricsFields(metrics),
            ...boundFields(evidence.claims),
          });
        }
        if (metrics.receiptError) {
          // 측정 바인딩 없는 "정상" 주장은 계속 판정으로 인정하지 않는다.
          return makeDecision({
            decision: 'hold',
            decisionId,
            reason: metrics.receiptError,
            stage: state.stage,
            activeVersion: state.activeVersion,
            ...metricsFields(metrics),
            ...boundFields(evidence.claims),
          });
        }
        return makeDecision({
          decision: 'continue',
          decisionId,
          stage: state.stage,
          activeVersion: state.activeVersion,
          ...metricsFields(metrics),
          ...boundFields(evidence.claims),
        });
      });
    }

    function rollbackInternal(inputSnapshot) {
      return runDecision('rollback', inputSnapshot, (decisionId) => {
        const keyError = checkKeys(
          inputSnapshot,
          ['decisionId', 'toVersion', 'toStage', 'evidence'],
          ['reason'],
        );
        if (keyError) return makeFail(keyError, { decisionId });
        if (
          'reason' in inputSnapshot &&
          (typeof inputSnapshot.reason !== 'string' ||
            inputSnapshot.reason.length === 0 ||
            inputSnapshot.reason.length > 200)
        ) {
          return makeFail('invalid_rollback_reason', { decisionId });
        }
        const evidence = validateEvidence(inputSnapshot.evidence, false);
        if (evidence.reason) return makeFail(evidence.reason, { decisionId });
        if (state.rollbackUsed) return makeFail('rollback_already_used', { decisionId });
        if (state.stage === 0) return makeFail('nothing_to_roll_back', { decisionId });
        if (inputSnapshot.toVersion !== config.currentVersion) {
          return makeFail('rollback_target_version_invalid', { decisionId });
        }
        if (inputSnapshot.toStage !== 0) {
          return makeFail('rollback_target_stage_invalid', { decisionId });
        }
        const decision = applyRollback(decisionId, evidence.claims, 'manual_rollback');
        if ('reason' in inputSnapshot) {
          // rollbackReason 은 주장으로만 기록한다. digest 는 재계산해 바인딩한다.
          const { digest, idempotent, ...core } = decision;
          const withReason = { ...core, rollbackReason: inputSnapshot.reason };
          return deepFreeze({ ...withReason, idempotent: false, digest: digestOf(withReason) });
        }
        return decision;
      });
    }

    function reactivateInternal(inputSnapshot) {
      return runDecision('reactivate', inputSnapshot, (decisionId) => {
        const keyError = checkKeys(inputSnapshot, ['decisionId', 'generation', 'evidence']);
        if (keyError) return makeFail(keyError, { decisionId });
        if (!state.rolledBack) return makeFail('not_rolled_back', { decisionId });
        if (!isBoundedInt(inputSnapshot.generation, 1, LIMITS.maxGeneration)) {
          return makeFail('invalid_generation', { decisionId });
        }
        if (inputSnapshot.generation <= state.generation) {
          return makeFail('generation_not_new', { decisionId });
        }
        const evidence = validateEvidence(inputSnapshot.evidence, true);
        if (evidence.reason) return makeFail(evidence.reason, { decisionId });

        const fromGeneration = state.generation;
        state.generation = inputSnapshot.generation;
        state.sceneGeneration = inputSnapshot.evidence.sceneGeneration;
        state.stageIndex = 0;
        state.stage = 0;
        state.activeVersion = config.currentVersion;
        state.rolledBack = false;
        state.rollbackUsed = false;
        // 새 세대: 이전 세대 안전 ledger 를 비운다. 옛 안전 결정 재전송은
        // sceneGeneration 증거 불일치로 거부된다.
        safetyDecisions.clear();
        return makeDecision({
          decision: 'reactivate',
          decisionId,
          fromGeneration,
          stage: state.stage,
          activeVersion: state.activeVersion,
          ...boundFields(evidence.claims),
        });
      });
    }

    function guardMethod(internal) {
      return (methodInput) =>
        withBusy(() => {
          const methodSnap = snapshotInput(methodInput);
          if (!methodSnap.ok) return ensureManifestDigest(makeFail(methodSnap.reason));
          return internal(methodSnap.value);
        });
    }

    const guard = Object.freeze({
      advance: guardMethod(advanceInternal),
      evaluate: guardMethod(evaluateInternal),
      rollback: guardMethod(rollbackInternal),
      reactivate: guardMethod(reactivateInternal),
      getState: () => withBusy(() => stateView()),
      plan: () =>
        withBusy(() =>
          makeDecision({
            ...planFields(config),
            generation: state.generation,
            sceneGeneration: state.sceneGeneration,
          }),
        ),
    });

    const core = { ok: true, decision: 'create_guard', ...planFields(config), ...baseFields() };
    return deepFreeze({ ...core, guard, digest: digestOf(core) });
  });
}
