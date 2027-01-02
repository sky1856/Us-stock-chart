// memory_recovery_v1 — 다크뮤즈엔진 개발계획 4번: 메모리 복구 순수 로직 계약
// 압박 단계 분류 · 자원 해제 순서 · 복구 체크포인트 · 누수 탐지.
// 렌더/호스트 실행 없음. 실제 해제·측정은 호스트(초코) 몫, 검수는 닷.
// verified/applied 는 실제 호스트 증거 전까지 항상 false.
export const MODULE_ID = 'memory_recovery_v1';
export const MODULE_VERSION = '1.2.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
  verified: false, applied: false,
});

// 압박 단계: used/budget 비율 경계 (낮은 쪽 포함). oom_risk 는 budget 초과.
export const PRESSURE_STAGES = Object.freeze([
  Object.freeze({ stage: 'normal',   maxRatio: 0.70, releaseFraction: 0 }),
  Object.freeze({ stage: 'elevated', maxRatio: 0.85, releaseFraction: 0.10 }),
  Object.freeze({ stage: 'high',     maxRatio: 0.95, releaseFraction: 0.30 }),
  Object.freeze({ stage: 'critical', maxRatio: 1.00, releaseFraction: 0.60 }),
  Object.freeze({ stage: 'oom_risk', maxRatio: Infinity, releaseFraction: 1.00 }),
]);
// 해제 순서: 먼저 버려도 되는 종류부터. essential/pinned 는 어떤 단계에서도 제외.
export const RELEASE_KIND_ORDER = Object.freeze([
  'cache', 'temp_buffer', 'audio_buffer', 'texture', 'geometry', 'shader_program', 'scene_graph',
]);
export const RESOURCE_KINDS = Object.freeze([...RELEASE_KIND_ORDER, 'essential']);
const KIND_RANK = new Map(RELEASE_KIND_ORDER.map((k, i) => [k, i]));
const MAX_RESOURCES = 1024;
const MAX_BYTES = 2 ** 40; // 1 TiB 상한 — 성공 결과가 직렬화/복원을 통과하게
const MAX_TICK = Number.MAX_SAFE_INTEGER - 1;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function bad(reason) {
  return Object.freeze({ ok: false, reason, verified: false, applied: false });
}
function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
// hostile 입력 스냅샷: getter/toString/then 을 호출하지 않고 own descriptor 만 읽는다.
// Proxy trap·revoked proxy·symbol 키·접근자 프로퍼티는 전부 fail-closed.
function snapPlain(input, allowedKeys) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw 0;
  const keys = Reflect.ownKeys(input);
  const out = {};
  for (const k of keys) {
    if (typeof k !== 'string' || !allowedKeys.includes(k)) throw 0;
    const d = Object.getOwnPropertyDescriptor(input, k);
    if (!d || !('value' in d)) throw 0;
    out[k] = d.value;
  }
  return out;
}
function snapArray(a, max) {
  if (!Array.isArray(a)) throw 0;
  const keys = Reflect.ownKeys(a);
  const lenD = Object.getOwnPropertyDescriptor(a, 'length');
  if (!lenD || !('value' in lenD)) throw 0;
  const len = lenD.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > max) throw 0;
  for (const k of keys) {
    if (k === 'length') continue;
    if (typeof k !== 'string' || !/^(0|[1-9]\d*)$/.test(k) || +k >= len) throw 0;
  }
  const out = [];
  for (let i = 0; i < len; i++) {
    const d = Object.getOwnPropertyDescriptor(a, String(i));
    if (!d || !('value' in d)) throw 0; // sparse/접근자 거부
    out.push(d.value);
  }
  return out;
}
function isBytes(v) { return Number.isSafeInteger(v) && v >= 0 && v <= MAX_BYTES; }
function isTick(v) { return Number.isSafeInteger(v) && v >= 0 && v <= MAX_TICK; }
function digest(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function resourcesDigestOf(resources){const sorted=[...resources].sort((a,b)=>(a.id<b.id?-1:1));return digest(sorted.map(r=>[r.id,r.kind,r.bytes,r.refCount,r.pinned?1:0,r.lastUsedTick,r.ownerAlive?1:0,r.generation].join(':')).join('\n'));}
function planDigestOf(attemptId,snapshotDigest,rows){return digest([attemptId,snapshotDigest,...rows.map(r=>[r.id,r.kind,r.bytes,r.order,r.generation].join(':'))].join('|'));}
function snapResource(raw) {
  const r = snapPlain(raw, ['id', 'kind', 'bytes', 'refCount', 'pinned', 'lastUsedTick', 'ownerAlive', 'generation']);
  if (typeof r.id !== 'string' || !ID_RE.test(r.id)) throw 0;
  if (!RESOURCE_KINDS.includes(r.kind)) throw 0;
  if (!isBytes(r.bytes)) throw 0;
  if (!Number.isSafeInteger(r.refCount) || r.refCount < 0 || r.refCount > 1e6) throw 0;
  if (typeof r.pinned !== 'boolean') throw 0;
  if (!isTick(r.lastUsedTick)) throw 0;
  if (typeof r.ownerAlive !== 'boolean') throw 0;
  if (r.generation === undefined) r.generation = 0;
  if (!Number.isSafeInteger(r.generation) || r.generation < 0 || r.generation > MAX_TICK) throw 0;
  return r;
}
function snapResources(raw) {
  const arr = snapArray(raw, MAX_RESOURCES).map(snapResource);
  const seen = new Set();
  for (const r of arr) { if (seen.has(r.id)) throw 0; seen.add(r.id); } // 중복 id = 이중 해제 위험
  return arr;
}
function snapSample(raw) {
  const s = snapPlain(raw, ['usedBytes', 'budgetBytes', 'tick']);
  if (!isBytes(s.usedBytes) || !isBytes(s.budgetBytes) || s.budgetBytes === 0) throw 0;
  if (!isTick(s.tick)) throw 0;
  return s;
}
function stageFor(usedBytes, budgetBytes) {
  const ratio = usedBytes / budgetBytes;
  for (const row of PRESSURE_STAGES) if (ratio <= row.maxRatio) return { ...row, ratio };
  return { ...PRESSURE_STAGES[PRESSURE_STAGES.length - 1], ratio };
}

// 1) 메모리 압박 단계 분류
export function classifyPressure(input) {
  try {
    const s = snapSample(input);
    const st = stageFor(s.usedBytes, s.budgetBytes);
    return deepFreeze({
      ok: true, stage: st.stage,
      ratio: Math.round(st.ratio * 1e6) / 1e6,
      headroomBytes: Math.max(0, s.budgetBytes - s.usedBytes),
      overBytes: Math.max(0, s.usedBytes - s.budgetBytes),
      releaseFraction: st.releaseFraction, tick: s.tick,
      verified: false, applied: false,
    });
  } catch { return bad('hostile_or_invalid_input'); }
}

// 해제 가능 판정: pinned/essential/참조 중(refCount>0) 자원은 절대 계획에 넣지 않는다.
function releasable(r) { return !r.pinned && r.kind !== 'essential' && r.refCount === 0; }

// 2) 자원 해제 순서 계획 (실행 아님 — 호스트가 순서대로 해제하고 readback 해야 함)
export function planRelease(input) {
  try {
    const o = snapPlain(input, ['sample', 'resources', 'attemptId', 'snapshotRevision']);
    const s = snapSample(o.sample);
    const resources = snapResources(o.resources);
    if (typeof o.attemptId !== 'string' || !ID_RE.test(o.attemptId)) return bad('attempt_id_required');
    if (!Number.isSafeInteger(o.snapshotRevision) || o.snapshotRevision < 0 || o.snapshotRevision > MAX_TICK) return bad('snapshot_revision_required');
    const snapshotDigest = digest([o.snapshotRevision,s.tick,s.usedBytes,s.budgetBytes,resourcesDigestOf(resources)].join('|'));
    const st = stageFor(s.usedBytes, s.budgetBytes);
    const targetBytes = Math.ceil(s.usedBytes * st.releaseFraction);
    const candidates = resources.filter(releasable).sort((a, b) =>
      (KIND_RANK.get(a.kind) - KIND_RANK.get(b.kind)) ||      // 종류 순서 우선
      (a.lastUsedTick - b.lastUsedTick) ||                     // 오래 안 쓴 것 먼저 (LRU)
      (b.bytes - a.bytes) ||                                   // 같은 조건이면 큰 것 먼저
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));               // 결정적 tie-break
    const plan = [];
    let plannedBytes = 0;
    for (const r of candidates) {
      if (plannedBytes >= targetBytes) break;
      plan.push({ id: r.id, kind: r.kind, bytes: r.bytes, order: plan.length, generation: r.generation });
      plannedBytes += r.bytes;
    }
    const held = resources.filter((r) => !releasable(r)).map((r) => ({
      id: r.id,
      reason: r.pinned ? 'pinned' : r.kind === 'essential' ? 'essential' : 'in_use',
    })).sort((a, b) => (a.id < b.id ? -1 : 1));
    return deepFreeze({
      ok: true, attemptId: o.attemptId, snapshotRevision: o.snapshotRevision, snapshotDigest,
      planDigest: planDigestOf(o.attemptId, snapshotDigest, plan),
      stage: st.stage, targetBytes, plannedBytes,
      sufficient: plannedBytes >= targetBytes,
      shortfallBytes: Math.max(0, targetBytes - plannedBytes),
      plan, held, verified: false, applied: false,
    });
  } catch { return bad('hostile_or_invalid_input'); }
}

// 3) 복구 체크포인트: 자원 집합 전체를 digest 로 묶는다. 변조·역행은 검증에서 거부.
function checkpointCore(cp) {
  return [cp.id, cp.tick, cp.revision, cp.stage, cp.resourceCount, cp.totalBytes, cp.resourcesDigest].join('|');
}
export function createCheckpoint(input) {
  try {
    const o = snapPlain(input, ['id', 'sample', 'resources', 'revision']);
    if (typeof o.id !== 'string' || !ID_RE.test(o.id)) return bad('checkpoint_id_invalid');
    if (!Number.isSafeInteger(o.revision) || o.revision < 0 || o.revision > MAX_TICK) return bad('revision_invalid');
    const s = snapSample(o.sample);
    const resources = snapResources(o.resources);
    const sorted = [...resources].sort((a, b) => (a.id < b.id ? -1 : 1));
    const totalBytes = sorted.reduce((sum, r) => sum + r.bytes, 0);
    if (!Number.isSafeInteger(totalBytes) || totalBytes > MAX_BYTES * 4) return bad('total_overflow');
    const resourcesDigest = digest(sorted.map((r) =>
      [r.id, r.kind, r.bytes, r.refCount, r.pinned ? 1 : 0, r.lastUsedTick, r.ownerAlive ? 1 : 0, r.generation].join(':')).join('\n'));
    const cp = {
      id: o.id, tick: s.tick, revision: o.revision,
      stage: stageFor(s.usedBytes, s.budgetBytes).stage,
      resourceCount: sorted.length, totalBytes, resourcesDigest,
    };
    return deepFreeze({ ok: true, checkpoint: { ...cp, digest: digest(checkpointCore(cp)) }, verified: false, applied: false });
  } catch { return bad('hostile_or_invalid_input'); }
}
export function validateCheckpoint(input) {
  try {
    const o = snapPlain(input, ['checkpoint', 'previousRevision']);
    const cp = snapPlain(o.checkpoint,
      ['id', 'tick', 'revision', 'stage', 'resourceCount', 'totalBytes', 'resourcesDigest', 'digest']);
    if (typeof cp.id !== 'string' || !ID_RE.test(cp.id)) return bad('checkpoint_id_invalid');
    if (!isTick(cp.tick) || !Number.isSafeInteger(cp.revision) || cp.revision < 0) return bad('checkpoint_invalid');
    if (!PRESSURE_STAGES.some((r) => r.stage === cp.stage)) return bad('checkpoint_stage_unknown');
    if (!Number.isSafeInteger(cp.resourceCount) || cp.resourceCount < 0 || cp.resourceCount > MAX_RESOURCES) return bad('checkpoint_invalid');
    if (!Number.isSafeInteger(cp.totalBytes) || cp.totalBytes < 0 || cp.totalBytes > MAX_BYTES * 4) return bad('checkpoint_invalid');
    if (typeof cp.resourcesDigest !== 'string' || !/^[0-9a-f]{8}$/.test(cp.resourcesDigest)) return bad('checkpoint_invalid');
    if (typeof cp.digest !== 'string' || cp.digest !== digest(checkpointCore(cp))) return bad('checkpoint_digest_mismatch');
    // revision 역행 = 오래된 체크포인트로 되감기 금지 (같은 revision 재검증은 허용)
    if (o.previousRevision !== undefined) {
      if (!Number.isSafeInteger(o.previousRevision) || o.previousRevision < 0) return bad('previous_revision_invalid');
      if (cp.revision < o.previousRevision) return bad('checkpoint_revision_regression');
    }
    return deepFreeze({ ok: true, id: cp.id, revision: cp.revision, stage: cp.stage, verified: false, applied: false });
  } catch { return bad('hostile_or_invalid_input'); }
}

// 4) 누수 탐지 계약: baseline 대비 신규/성장 자원이 grace 를 넘겨 살아 있으면 의심.
//    소유자 사망 + 참조 0 = orphan(즉시 해제 후보), 증거 부족(빈 baseline)은 pass 가 아니라 hold.
export function detectLeaks(input) {
  try {
    const o = snapPlain(input, ['baseline', 'current', 'tick', 'graceTicks']);
    if (!isTick(o.tick)) return bad('tick_invalid');
    if (!Number.isSafeInteger(o.graceTicks) || o.graceTicks < 0 || o.graceTicks > MAX_TICK) return bad('grace_invalid');
    const baseline = snapResources(o.baseline);
    const current = snapResources(o.current);
    if (baseline.length === 0 && current.length === 0) {
      return deepFreeze({ ok: true, verdict: 'hold_no_evidence', leaks: [], orphans: [], verified: false, applied: false });
    }
    const baseById = new Map(baseline.map((r) => [r.id, r]));
    const leaks = [], orphans = [];
    for (const r of current) {
      if (r.lastUsedTick > o.tick) return bad('resource_from_future');
      const age = o.tick - r.lastUsedTick;
      if (!r.ownerAlive && r.refCount === 0 && !r.pinned) {
        orphans.push({ id: r.id, kind: r.kind, bytes: r.bytes, ageTicks: age });
        continue;
      }
      const base = baseById.get(r.id);
      const isNew = !base;
      const grew = base && r.bytes > base.bytes;
      if ((isNew || grew) && age > o.graceTicks && r.refCount === 0 && !r.pinned) {
        leaks.push({
          id: r.id, kind: r.kind, bytes: r.bytes, ageTicks: age,
          reason: isNew ? 'new_beyond_grace' : 'grew_beyond_grace',
          growthBytes: grew ? r.bytes - base.bytes : r.bytes,
        });
      }
    }
    const byId = (a, b) => (a.id < b.id ? -1 : 1);
    leaks.sort(byId); orphans.sort(byId);
    const verdict = leaks.length ? 'leak_suspected' : orphans.length ? 'orphans_found' : 'clean';
    return deepFreeze({
      ok: true, verdict, leaks, orphans,
      leakBytes: leaks.reduce((s, r) => s + r.bytes, 0),
      orphanBytes: orphans.reduce((s, r) => s + r.bytes, 0),
      verified: false, applied: false,
    });
  } catch { return bad('hostile_or_invalid_input'); }
}

// 통합 평가: 단계 → 해제 계획 → 체크포인트 → 누수 → 복구 단계 순서까지 한 번에.
// 어느 하위 계약이라도 실패하면 전체 fail-closed (부분 성공으로 복구를 선언하지 않음).
export function evaluateMemoryRecovery(input) {
  try {
    const o = snapPlain(input, ['sample', 'resources', 'baseline', 'checkpointId', 'revision', 'graceTicks', 'attemptId']);
    const pressure = classifyPressure(o.sample);
    if (!pressure.ok) return pressure;
    const release = planRelease({ sample: o.sample, resources: o.resources, attemptId: o.attemptId, snapshotRevision: o.revision });
    if (!release.ok) return release;
    const cp = createCheckpoint({ id: o.checkpointId, sample: o.sample, resources: o.resources, revision: o.revision });
    if (!cp.ok) return cp;
    const s = snapSample(o.sample);
    const leak = detectLeaks({ baseline: o.baseline, current: o.resources, tick: s.tick, graceTicks: o.graceTicks });
    if (!leak.ok) return leak;
    const steps = [];
    if (pressure.stage !== 'normal') steps.push('snapshot_checkpoint');
    if (leak.orphans.length) steps.push('release_orphans_first');
    if (release.plan.length) steps.push('release_in_planned_order');
    if (!release.sufficient && pressure.stage !== 'normal') steps.push('escalate_host_budget_or_restart_scene');
    if (steps.length) steps.push('recheck_readback_after_release');
    const verdict = pressure.stage === 'oom_risk' ? 'recover_now'
      : pressure.stage === 'critical' || leak.verdict === 'leak_suspected' ? 'recover'
      : pressure.stage === 'normal' && leak.verdict === 'clean' ? 'stable' : 'watch';
    return deepFreeze({
      ok: true, verdict, pressure, release, checkpoint: cp.checkpoint, leak,
      recoverySteps: steps, verified: false, applied: false,
    });
  } catch { return bad('hostile_or_invalid_input'); }
}
export default evaluateMemoryRecovery;

// 5) 압박 히스테리시스: 단계 하락은 경계보다 hysteresisRatio 만큼 더 내려가야 인정 (플래핑 방지).
//    단계 상승은 즉시 인정한다 — 복구를 늦추는 쪽으로만 보수적.
export function classifyPressureWithHysteresis(input) {
  try {
    const o = snapPlain(input, ['sample', 'previousStage', 'hysteresisRatio']);
    const s = snapSample(o.sample);
    const prevIdx = PRESSURE_STAGES.findIndex((r) => r.stage === o.previousStage);
    if (prevIdx < 0) return bad('previous_stage_unknown');
    const h = o.hysteresisRatio === undefined ? 0.05 : o.hysteresisRatio;
    if (typeof h !== 'number' || !Number.isFinite(h) || h < 0 || h > 0.5) return bad('hysteresis_invalid');
    const raw = stageFor(s.usedBytes, s.budgetBytes);
    const rawIdx = PRESSURE_STAGES.findIndex((r) => r.stage === raw.stage);
    let stage = raw.stage, held = false;
    if (rawIdx < prevIdx) {
      // 하락 후보: 이전 단계 하한 경계에서 h 만큼 더 내려갔을 때만 하락 인정
      const prevLowerBound = prevIdx === 0 ? 0 : PRESSURE_STAGES[prevIdx - 1].maxRatio;
      if (raw.ratio > prevLowerBound - h) { stage = o.previousStage; held = true; }
    }
    return deepFreeze({
      ok: true, stage, rawStage: raw.stage, heldByHysteresis: held,
      ratio: Math.round(raw.ratio * 1e6) / 1e6, verified: false, applied: false,
    });
  } catch { return bad('hostile_or_invalid_input'); }
}

// 6) 해제 readback 검증: 계획대로 정확히 해제됐는지 호스트 사후 상태로 대조 (exactly-once).
//    계획 자원 잔존·계획 외 자원 소실·essential/pinned 소실은 전부 실패로 분류.
export function verifyReleaseReadback(input) {
  try {
    const o = snapPlain(input, ['plan', 'before', 'after', 'attemptId', 'snapshotRevision', 'snapshotDigest', 'planDigest', 'sample']);
    const planRows = snapArray(o.plan, MAX_RESOURCES).map((raw) => {
      const p = snapPlain(raw, ['id', 'kind', 'bytes', 'order', 'generation']);
      if (typeof p.id !== 'string' || !ID_RE.test(p.id)) throw 0;
      if (!RELEASE_KIND_ORDER.includes(p.kind)) throw 0;
      if (!isBytes(p.bytes)) throw 0;
      if (!Number.isSafeInteger(p.order) || p.order < 0) throw 0;
      if (!Number.isSafeInteger(p.generation) || p.generation < 0 || p.generation > MAX_TICK) throw 0;
      return p;
    });
    const planIds = new Set();
    for (const p of planRows) { if (planIds.has(p.id)) return bad('plan_duplicate_id'); planIds.add(p.id); }
    const orders = planRows.map((p) => p.order).sort((a, b) => a - b);
    for (let i = 0; i < orders.length; i++) if (orders[i] !== i) return bad('plan_order_not_contiguous');
    const before = snapResources(o.before);
    const after = snapResources(o.after);
    if (typeof o.attemptId !== 'string' || !ID_RE.test(o.attemptId)) return bad('attempt_id_required');
    if (!Number.isSafeInteger(o.snapshotRevision) || o.snapshotRevision < 0) return bad('snapshot_revision_required');
    const sample = snapSample(o.sample);
    const expectSnapshot = digest([o.snapshotRevision,sample.tick,sample.usedBytes,sample.budgetBytes,resourcesDigestOf(before)].join('|'));
    if (o.snapshotDigest !== expectSnapshot) return bad('snapshot_digest_mismatch');
    if (o.planDigest !== planDigestOf(o.attemptId, o.snapshotDigest, planRows)) return bad('plan_digest_mismatch');
    const beforeById = new Map(before.map((r) => [r.id, r]));
    const afterIds = new Set(after.map((r) => r.id));
    const afterByIdEarly = new Map(after.map((r) => [r.id, r]));
    for (const p of planRows) {
      const b = beforeById.get(p.id);
      if (!b) return bad('plan_id_not_in_before');
      if (b.kind !== p.kind || b.bytes !== p.bytes || b.generation !== p.generation) return bad('plan_mismatch_before');
      if (b.pinned || b.kind === 'essential' || b.refCount > 0) return bad('plan_targets_held_resource');
    }
    const stillPresent = planRows.filter((p) => afterIds.has(p.id)).map((p) => p.id).sort();
    const recreated = planRows.filter((p)=>{const a=afterByIdEarly.get(p.id);return a && a.generation!==p.generation;}).map(p=>p.id).sort();
    const unexpectedGone = before.filter((r) => !planIds.has(r.id) && !afterIds.has(r.id)).map((r) => r.id).sort();
    const appeared = after.filter((r) => !beforeById.has(r.id)).map((r) => r.id).sort();
    const afterById = new Map(after.map((r) => [r.id, r]));
    const changedSurvivors = [];
    for (const b of before) {
      if (planIds.has(b.id)) continue;
      const a = afterById.get(b.id);
      if (!a) continue;
      const fields = ['kind', 'bytes', 'refCount', 'pinned', 'lastUsedTick', 'ownerAlive', 'generation']
        .filter((f) => a[f] !== b[f]);
      if (fields.length) changedSurvivors.push({ id: b.id, fields });
    }
    changedSurvivors.sort((a, b) => (a.id < b.id ? -1 : 1));
    const freedBytes = planRows.filter((p) => !afterIds.has(p.id)).reduce((sum, p) => sum + p.bytes, 0);
    const ok = stillPresent.length === 0 && unexpectedGone.length === 0
      && appeared.length === 0 && changedSurvivors.length === 0;
    return deepFreeze({
      ok, reason: ok ? 'release_exact' : 'release_mismatch',
      freedBytes, stillPresent, recreated, unexpectedGone, appeared, changedSurvivors,
      verified: false, applied: false,
    });
  } catch { return bad('hostile_or_invalid_input'); }
}

// 7) 체크포인트 복원 대조: 현재 자원 집합이 체크포인트와 정확히 같은지 (복구 완료 판정).
//    digest 만 믿지 않고 개수·총량·digest 를 전부 재계산해 대조한다.
export function verifyCheckpointRestore(input) {
  try {
    const o = snapPlain(input, ['checkpoint', 'resources', 'previousRevision']);
    const v = validateCheckpoint({ checkpoint: o.checkpoint, previousRevision: o.previousRevision });
    if (!v.ok) return v;
    const cp = snapPlain(o.checkpoint,
      ['id', 'tick', 'revision', 'stage', 'resourceCount', 'totalBytes', 'resourcesDigest', 'digest']);
    const resources = snapResources(o.resources);
    const sorted = [...resources].sort((a, b) => (a.id < b.id ? -1 : 1));
    const totalBytes = sorted.reduce((sum, r) => sum + r.bytes, 0);
    const resourcesDigest = digest(sorted.map((r) =>
      [r.id, r.kind, r.bytes, r.refCount, r.pinned ? 1 : 0, r.lastUsedTick, r.ownerAlive ? 1 : 0, r.generation].join(':')).join('\n'));
    const match = sorted.length === cp.resourceCount && totalBytes === cp.totalBytes
      && resourcesDigest === cp.resourcesDigest;
    return deepFreeze({
      ok: match, reason: match ? 'restore_exact' : 'restore_mismatch',
      resourceCount: sorted.length, totalBytes, verified: false, applied: false,
    });
  } catch { return bad('hostile_or_invalid_input'); }
}

// 8) 압박 추세: 연속 샘플에서 단계 전이·상승 속도·예상 소진 tick 을 계산.
//    샘플 2개 미만·tick 역행은 증거 부족으로 hold (안정으로 오판 금지).
export function analyzePressureTrend(input) {
  try {
    const o = snapPlain(input, ['samples']);
    const samples = snapArray(o.samples, 512).map(snapSample);
    if (samples.length < 2) {
      return deepFreeze({ ok: true, verdict: 'hold_no_evidence', transitions: [], verified: false, applied: false });
    }
    for (let i = 1; i < samples.length; i++) {
      if (samples[i].tick <= samples[i - 1].tick) return bad('sample_tick_not_increasing');
      if (samples[i].budgetBytes !== samples[0].budgetBytes) return bad('budget_changed_mid_series');
    }
    const transitions = [];
    let prevStage = stageFor(samples[0].usedBytes, samples[0].budgetBytes).stage;
    for (let i = 1; i < samples.length; i++) {
      const st = stageFor(samples[i].usedBytes, samples[i].budgetBytes).stage;
      if (st !== prevStage) transitions.push({ tick: samples[i].tick, from: prevStage, to: st });
      prevStage = st;
    }
    const first = samples[0], last = samples[samples.length - 1];
    const bytesPerTick = (last.usedBytes - first.usedBytes) / (last.tick - first.tick);
    const headroom = last.budgetBytes - last.usedBytes;
    const ticksToExhaust = bytesPerTick > 0 && headroom > 0 ? Math.ceil(headroom / bytesPerTick)
      : headroom <= 0 ? 0 : null;
    const verdict = bytesPerTick > 0 && ticksToExhaust !== null && ticksToExhaust <= 600 ? 'rising_fast'
      : bytesPerTick > 0 ? 'rising' : bytesPerTick < 0 ? 'recovering' : 'flat';
    return deepFreeze({
      ok: true, verdict, transitions, finalStage: prevStage,
      bytesPerTick: Math.round(bytesPerTick * 1000) / 1000, ticksToExhaust,
      verified: false, applied: false,
    });
  } catch { return bad('hostile_or_invalid_input'); }
}
