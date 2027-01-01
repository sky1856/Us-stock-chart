// fault_injection_recovery_v1 — B10 자동 장애주입 복구검증 (v1.0.0, 순수 로직)
// 결정적(seed) 장애주입 계획 · 안전 가드(essential/쿨다운/폭발반경/의존그룹) ·
// 복구 증거 검증(SLO/다이제스트/데이터손실/플래핑/관찰창) · 중단 판정 · 원장.
// 실제 주입·복구 실행은 호스트(초코) 몫, 검수는 닷. 이 모듈은 아무것도 실행하지 않는다.
// 원칙: 빈 계획·미주입·시뮬레이션·추정은 복구 성공이 아니다(vacuous pass 금지).
// verified/applied 는 실제 호스트 증거 전까지 항상 false.
export const MODULE_ID = 'fault_injection_recovery_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
  verified: false, applied: false,
});

// 장애 종류: digestPolicy exact=복구 후 상태가 baseline 과 동일해야 함,
// invariant=다이제스트는 달라도 불변식 검사가 전부 실측 통과해야 함.
// reversible=false 는 sandbox 컴포넌트에만 주입 가능(실데이터 파괴 방지).
export const FAULT_KINDS = Object.freeze({
  component_crash:    Object.freeze({ sloTicks: 300, digestPolicy: 'exact',     maxDataLossUnits: 0,   reversible: true,  severity: 3 }),
  dependency_outage:  Object.freeze({ sloTicks: 600, digestPolicy: 'invariant', maxDataLossUnits: 0,   reversible: true,  severity: 3 }),
  latency_spike:      Object.freeze({ sloTicks: 120, digestPolicy: 'invariant', maxDataLossUnits: 0,   reversible: true,  severity: 1 }),
  packet_loss:        Object.freeze({ sloTicks: 180, digestPolicy: 'invariant', maxDataLossUnits: 100, reversible: true,  severity: 2 }),
  resource_exhaustion:Object.freeze({ sloTicks: 300, digestPolicy: 'exact',     maxDataLossUnits: 0,   reversible: true,  severity: 2 }),
  stale_cache:        Object.freeze({ sloTicks: 240, digestPolicy: 'invariant', maxDataLossUnits: 0,   reversible: true,  severity: 1 }),
  clock_skew:         Object.freeze({ sloTicks: 180, digestPolicy: 'invariant', maxDataLossUnits: 0,   reversible: true,  severity: 2 }),
  partial_write:      Object.freeze({ sloTicks: 600, digestPolicy: 'exact',     maxDataLossUnits: 0,   reversible: false, severity: 3 }),
});
export const FAULT_KIND_NAMES = Object.freeze(Object.keys(FAULT_KINDS));
// 호출자 limits 는 이 상한보다 낮추기(엄격하게)만 가능. 느슨하게 하려는 값은 상한으로 clamp.
export const LIMIT_CAPS = Object.freeze({
  maxConcurrent: 3,          // 한 웨이브 동시 주입 상한
  blastRadiusMaxRatio: 0.34, // 한 웨이브가 건드리는 컴포넌트 비율 상한
  maxInjections: 64,         // 계획 전체 주입 상한
  minObservationTicks: 60,   // 복구 후 안정 관찰창 최소(호출자는 늘리기만 가능)
});
const MAX_COMPONENTS = 256;
const MAX_EVIDENCE = 64;
const MAX_TICK = Number.MAX_SAFE_INTEGER - 1;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const DIGEST_RE = /^[0-9a-f]{16}$/;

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
function snapPlain(input, allowedKeys) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw 0;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) throw 0;
  const out = {};
  for (const k of Reflect.ownKeys(input)) {
    if (typeof k !== 'string' || !allowedKeys.includes(k)) throw 0;
    const d = Object.getOwnPropertyDescriptor(input, k);
    if (!d || !('value' in d) || !d.enumerable) throw 0;
    out[k] = d.value;
  }
  return out;
}
function snapArray(a, max) {
  if (!Array.isArray(a)) throw 0;
  const lenD = Object.getOwnPropertyDescriptor(a, 'length');
  if (!lenD || !('value' in lenD)) throw 0;
  const len = lenD.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > max) throw 0;
  for (const k of Reflect.ownKeys(a)) {
    if (k === 'length') continue;
    if (typeof k !== 'string' || !/^(0|[1-9]\d*)$/.test(k) || +k >= len) throw 0;
    const d = Object.getOwnPropertyDescriptor(a, k);
    if (!d || !('value' in d) || !d.enumerable) throw 0;
  }
  const out = [];
  for (let i = 0; i < len; i++) {
    const d = Object.getOwnPropertyDescriptor(a, String(i));
    if (!d || !('value' in d)) throw 0;
    out.push(d.value);
  }
  return out;
}
const isTick = (v) => Number.isSafeInteger(v) && v >= 0 && v <= MAX_TICK;
const isId = (v) => typeof v === 'string' && ID_RE.test(v) && v !== '__proto__';
function digest(str) { // 두 레인 FNV-1a. 변조 탐지용일 뿐 호스트 권위 아님.
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
// 결정적 PRNG(mulberry32). Math.random 금지 — 같은 seed+입력은 항상 같은 계획.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function snapComponent(raw) {
  const c = snapPlain(raw, ['id', 'essential', 'replicas', 'healthyReplicas',
    'dependencyGroup', 'lastFaultTick', 'cooldownTicks', 'sandbox']);
  if (!isId(c.id)) throw 0;
  if (typeof c.essential !== 'boolean') throw 0;
  if (!Number.isSafeInteger(c.replicas) || c.replicas < 1 || c.replicas > 1024) throw 0;
  if (!Number.isSafeInteger(c.healthyReplicas) || c.healthyReplicas < 0 ||
      c.healthyReplicas > c.replicas) throw 0;
  if (c.dependencyGroup !== undefined && c.dependencyGroup !== null && !isId(c.dependencyGroup)) throw 0;
  c.dependencyGroup = c.dependencyGroup ?? null;
  if (c.lastFaultTick !== undefined && c.lastFaultTick !== null && !isTick(c.lastFaultTick)) throw 0;
  c.lastFaultTick = c.lastFaultTick ?? null;
  if (c.cooldownTicks === undefined) c.cooldownTicks = 0;
  if (!isTick(c.cooldownTicks)) throw 0;
  if (c.sandbox === undefined) c.sandbox = false;
  if (typeof c.sandbox !== 'boolean') throw 0;
  return c;
}
function effectiveLimits(raw) {
  const lim = {
    maxConcurrent: LIMIT_CAPS.maxConcurrent,
    blastRadiusMaxRatio: LIMIT_CAPS.blastRadiusMaxRatio,
    maxInjections: LIMIT_CAPS.maxInjections,
    minObservationTicks: LIMIT_CAPS.minObservationTicks,
  };
  if (raw === undefined) return lim;
  const l = snapPlain(raw, Object.keys(LIMIT_CAPS));
  if (l.maxConcurrent !== undefined) {
    if (!Number.isSafeInteger(l.maxConcurrent) || l.maxConcurrent < 1) throw 0;
    lim.maxConcurrent = Math.min(l.maxConcurrent, LIMIT_CAPS.maxConcurrent);
  }
  if (l.blastRadiusMaxRatio !== undefined) {
    if (typeof l.blastRadiusMaxRatio !== 'number' || !Number.isFinite(l.blastRadiusMaxRatio) ||
        l.blastRadiusMaxRatio <= 0 || l.blastRadiusMaxRatio > 1) throw 0;
    lim.blastRadiusMaxRatio = Math.min(l.blastRadiusMaxRatio, LIMIT_CAPS.blastRadiusMaxRatio);
  }
  if (l.maxInjections !== undefined) {
    if (!Number.isSafeInteger(l.maxInjections) || l.maxInjections < 1) throw 0;
    lim.maxInjections = Math.min(l.maxInjections, LIMIT_CAPS.maxInjections);
  }
  if (l.minObservationTicks !== undefined) { // 관찰창은 늘리기만 가능
    if (!isTick(l.minObservationTicks)) throw 0;
    lim.minObservationTicks = Math.max(l.minObservationTicks, LIMIT_CAPS.minObservationTicks);
  }
  return lim;
}
function planDigestOf(rows, seed, tick) {
  return digest(JSON.stringify([seed, tick,
    rows.map((r) => [r.injectionId, r.componentId, r.faultKind, r.wave, r.scheduledTick])]));
}

// --- 계획: seed 결정적 선택 + 안전 가드. 제외 사유를 전부 보고한다. ---
export function planFaultInjection(input) {
  try {
    const inp = snapPlain(input, ['components', 'faultKinds', 'seed', 'tick',
      'requestedCount', 'waveGapTicks', 'limits']);
    if (!Number.isSafeInteger(inp.seed) || inp.seed < 0 || inp.seed > 0xffffffff) return bad('bad_seed');
    if (!isTick(inp.tick)) return bad('bad_tick');
    const comps = snapArray(inp.components, MAX_COMPONENTS).map(snapComponent);
    if (comps.length === 0) return bad('no_components');
    const seen = new Set();
    for (const c of comps) { if (seen.has(c.id)) return bad('duplicate_component'); seen.add(c.id); }
    for (const c of comps) if (c.lastFaultTick !== null && c.lastFaultTick > inp.tick) return bad('future_last_fault');
    let kinds = FAULT_KIND_NAMES.filter((k) => FAULT_KINDS[k].reversible);
    if (inp.faultKinds !== undefined) {
      kinds = snapArray(inp.faultKinds, FAULT_KIND_NAMES.length);
      if (kinds.length === 0) return bad('no_fault_kinds');
      for (const k of kinds) if (!FAULT_KIND_NAMES.includes(k)) return bad('unknown_fault_kind');
      if (new Set(kinds).size !== kinds.length) return bad('duplicate_fault_kind');
    }
    const lim = effectiveLimits(inp.limits);
    const requested = inp.requestedCount === undefined ? lim.maxInjections : inp.requestedCount;
    if (!Number.isSafeInteger(requested) || requested < 1) return bad('bad_requested_count');
    const waveGap = inp.waveGapTicks === undefined ? 900 : inp.waveGapTicks;
    if (!isTick(waveGap) || waveGap < 1) return bad('bad_wave_gap');

    // 자격 판정: 사유 있는 제외는 계획에 넣지 않고 보고만 한다.
    const excluded = [];
    const eligible = [];
    for (const c of comps) {
      let reason = null;
      if (c.healthyReplicas === 0) reason = 'already_down'; // 죽은 곳 주입은 vacuous
      else if (c.essential && c.healthyReplicas < 2) reason = 'essential_no_redundancy';
      else if (c.lastFaultTick !== null && inp.tick - c.lastFaultTick < c.cooldownTicks) reason = 'cooldown';
      if (reason) excluded.push({ componentId: c.id, reason });
      else eligible.push(c);
    }
    // 결정적 셔플 후 탐욕 배치: 웨이브당 동시성/의존그룹/폭발반경 상한.
    const rand = rng(inp.seed);
    const order = [...eligible];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const target = Math.min(requested, lim.maxInjections);
    const perWaveCap = Math.max(1, Math.min(lim.maxConcurrent,
      Math.floor(comps.length * lim.blastRadiusMaxRatio)));
    const rows = [];
    const usedComp = new Set();
    let wave = 0;
    while (rows.length < target) {
      const waveGroups = new Set();
      let placedInWave = 0;
      for (const c of order) {
        if (rows.length >= target || placedInWave >= perWaveCap) break;
        if (usedComp.has(c.id)) continue; // 같은 컴포넌트 중복 주입 금지
        if (c.dependencyGroup !== null && waveGroups.has(c.dependencyGroup)) continue;
        // 장애 종류도 seed 결정적. 비가역은 sandbox 에서만.
        const allowed = kinds.filter((k) => FAULT_KINDS[k].reversible || c.sandbox);
        if (allowed.length === 0) continue;
        const faultKind = allowed[Math.floor(rand() * allowed.length)];
        const scheduledTick = inp.tick + wave * waveGap;
        if (scheduledTick > MAX_TICK) return bad('schedule_overflow');
        rows.push({
          injectionId: `inj-${rows.length + 1}`, componentId: c.id, faultKind,
          wave, scheduledTick, sloTicks: FAULT_KINDS[faultKind].sloTicks,
          severity: FAULT_KINDS[faultKind].severity,
        });
        usedComp.add(c.id);
        if (c.dependencyGroup !== null) waveGroups.add(c.dependencyGroup);
        placedInWave++;
      }
      if (placedInWave === 0) break; // 더 배치 불가
      wave++;
    }
    const verdict = rows.length === 0 ? 'hold_no_eligible'
      : rows.length < target ? 'planned_partial' : 'planned';
    return deepFreeze({
      ok: true, verdict, seed: inp.seed, tick: inp.tick,
      injections: rows, excluded,
      requestedCount: requested, plannedCount: rows.length,
      shortfall: Math.max(0, target - rows.length),
      waveCount: rows.length ? wave : 0, perWaveCap,
      // 소규모 fleet 에서는 perWaveCap 최소 1 때문에 실제 비율이 상한을 넘을 수 있다 — 숨기지 않고 명시.
      blastRatioPerWave: perWaveCap / comps.length,
      effectiveLimits: lim,
      planDigest: planDigestOf(rows, inp.seed, inp.tick),
      verified: false, applied: false,
    });
  } catch { return bad('invalid_input'); }
}

function snapPlan(raw) {
  const p = snapPlain(raw, ['ok', 'verdict', 'seed', 'tick', 'injections', 'excluded',
    'requestedCount', 'plannedCount', 'shortfall', 'waveCount', 'perWaveCap',
    'blastRatioPerWave', 'effectiveLimits', 'planDigest', 'verified', 'applied']);
  if (p.ok !== true) throw 0;
  if (!Number.isSafeInteger(p.seed) || p.seed < 0 || p.seed > 0xffffffff) throw 0;
  if (!isTick(p.tick)) throw 0;
  if (typeof p.planDigest !== 'string' || !DIGEST_RE.test(p.planDigest)) throw 0;
  const rows = snapArray(p.injections, LIMIT_CAPS.maxInjections).map((r) => {
    const row = snapPlain(r, ['injectionId', 'componentId', 'faultKind', 'wave',
      'scheduledTick', 'sloTicks', 'severity']);
    if (!isId(row.injectionId) || !isId(row.componentId)) throw 0;
    if (!FAULT_KIND_NAMES.includes(row.faultKind)) throw 0;
    if (!Number.isSafeInteger(row.wave) || row.wave < 0) throw 0;
    if (!isTick(row.scheduledTick) || row.scheduledTick < p.tick) throw 0;
    if (row.sloTicks !== FAULT_KINDS[row.faultKind].sloTicks) throw 0; // SLO 위조 거부
    if (row.severity !== FAULT_KINDS[row.faultKind].severity) throw 0;
    return row;
  });
  const ids = new Set(), comps = new Set();
  for (const r of rows) {
    if (ids.has(r.injectionId) || comps.has(r.componentId)) throw 0;
    ids.add(r.injectionId); comps.add(r.componentId);
  }
  if (planDigestOf(rows, p.seed, p.tick) !== p.planDigest) throw 0; // 위조/변조 계획 거부
  return { seed: p.seed, tick: p.tick, rows, planDigest: p.planDigest };
}

// --- 시뮬레이션: 프로파일 기반 합성 증거. 실측이 아니므로 복구 통과로 셀 수 없다. ---
export function simulateFaultRun(input) {
  try {
    const inp = snapPlain(input, ['plan', 'profiles']);
    const plan = snapPlan(inp.plan);
    if (plan.rows.length === 0) return bad('empty_plan');
    const profiles = snapArray(inp.profiles, MAX_COMPONENTS).map((raw) => {
      const pr = snapPlain(raw, ['componentId', 'recoverTicks', 'dataLossUnits', 'relapseCount']);
      if (!isId(pr.componentId)) throw 0;
      if (!isTick(pr.recoverTicks)) throw 0;
      if (pr.dataLossUnits === undefined) pr.dataLossUnits = 0;
      if (!Number.isSafeInteger(pr.dataLossUnits) || pr.dataLossUnits < 0) throw 0;
      if (pr.relapseCount === undefined) pr.relapseCount = 0;
      if (!Number.isSafeInteger(pr.relapseCount) || pr.relapseCount < 0) throw 0;
      return pr;
    });
    const byComp = new Map();
    for (const pr of profiles) {
      if (byComp.has(pr.componentId)) return bad('duplicate_profile');
      byComp.set(pr.componentId, pr);
    }
    const evidence = [];
    for (const row of plan.rows) {
      const pr = byComp.get(row.componentId);
      if (!pr) return bad('missing_profile');
      const observed = row.scheduledTick + 1;
      const recovered = observed + pr.recoverTicks;
      if (recovered > MAX_TICK) return bad('tick_overflow');
      const base = digest(`baseline:${row.componentId}:${plan.planDigest}`);
      evidence.push({
        injectionId: row.injectionId, componentId: row.componentId, faultKind: row.faultKind,
        source: 'simulated', baselineDigest: base,
        faultObservedTick: observed, recoveredTick: recovered,
        recoveredDigest: pr.dataLossUnits > 0 ? digest(`loss:${row.componentId}`) : base,
        dataLossUnits: pr.dataLossUnits, relapseCount: pr.relapseCount,
        observationTicks: LIMIT_CAPS.minObservationTicks,
        invariantChecks: [{ name: 'simulated_invariant', status: 'pass' }],
      });
    }
    return deepFreeze({
      ok: true, verdict: 'simulated_only', planDigest: plan.planDigest,
      evidence, verified: false, applied: false,
    });
  } catch { return bad('invalid_input'); }
}

function snapEvidence(raw) {
  const e = snapPlain(raw, ['injectionId', 'componentId', 'faultKind', 'source',
    'baselineDigest', 'faultObservedTick', 'recoveredTick', 'recoveredDigest',
    'dataLossUnits', 'relapseCount', 'observationTicks', 'invariantChecks']);
  if (!isId(e.injectionId) || !isId(e.componentId)) throw 0;
  if (!FAULT_KIND_NAMES.includes(e.faultKind)) throw 0;
  if (!['measured', 'simulated', 'estimated'].includes(e.source)) throw 0;
  for (const k of ['baselineDigest', 'recoveredDigest'])
    if (e[k] !== undefined && e[k] !== null && (typeof e[k] !== 'string' || !DIGEST_RE.test(e[k]))) throw 0;
  for (const k of ['faultObservedTick', 'recoveredTick'])
    if (e[k] !== undefined && e[k] !== null && !isTick(e[k])) throw 0;
  if (e.dataLossUnits === undefined) e.dataLossUnits = null; // 누락≠0
  if (e.dataLossUnits !== null && (!Number.isSafeInteger(e.dataLossUnits) || e.dataLossUnits < 0)) throw 0;
  if (e.relapseCount === undefined) e.relapseCount = null;
  if (e.relapseCount !== null && (!Number.isSafeInteger(e.relapseCount) || e.relapseCount < 0)) throw 0;
  if (e.observationTicks === undefined) e.observationTicks = null;
  if (e.observationTicks !== null && !isTick(e.observationTicks)) throw 0;
  e.invariantChecks = e.invariantChecks === undefined ? [] :
    snapArray(e.invariantChecks, 64).map((raw2) => {
      const ch = snapPlain(raw2, ['name', 'status']);
      if (!isId(ch.name)) throw 0;
      if (!['pass', 'fail', 'unknown', 'skipped'].includes(ch.status)) throw 0;
      return ch;
    });
  return e;
}

// --- 복구 검증: 계획과 증거를 정확히 대조. 하나라도 어긋나면 pass 아님. ---
export function verifyRecovery(input) {
  try {
    const inp = snapPlain(input, ['plan', 'evidence', 'asOfTick', 'limits']);
    const plan = snapPlan(inp.plan);
    if (!isTick(inp.asOfTick)) return bad('bad_as_of_tick');
    const lim = effectiveLimits(inp.limits);
    if (plan.rows.length === 0) {
      return deepFreeze({ ok: true, verdict: 'hold_no_evidence', results: [],
        recoveredCount: 0, totalCount: 0, planDigest: plan.planDigest,
        verified: false, applied: false }); // 빈 계획은 성공이 아니다
    }
    const evList = snapArray(inp.evidence, MAX_EVIDENCE).map(snapEvidence);
    const byId = new Map();
    for (const e of evList) {
      if (byId.has(e.injectionId)) return bad('duplicate_evidence');
      byId.set(e.injectionId, e);
    }
    const planIds = new Set(plan.rows.map((r) => r.injectionId));
    for (const id of byId.keys()) if (!planIds.has(id)) return bad('unknown_evidence');

    const results = [];
    for (const row of plan.rows) {
      const e = byId.get(row.injectionId);
      const spec = FAULT_KINDS[row.faultKind];
      let verdict;
      if (!e) verdict = 'hold_missing_evidence';
      else if (e.componentId !== row.componentId || e.faultKind !== row.faultKind) verdict = 'failed_evidence_mismatch';
      else if (e.source !== 'measured') verdict = 'hold_not_measured'; // 시뮬/추정≠복구
      else if (e.faultObservedTick === null || e.faultObservedTick === undefined) verdict = 'hold_not_injected';
      else if (e.faultObservedTick < row.scheduledTick) verdict = 'failed_order';
      else if (e.faultObservedTick > inp.asOfTick) verdict = 'failed_future_tick';
      else if (e.recoveredTick === null || e.recoveredTick === undefined) verdict = 'failed_not_recovered';
      else if (e.recoveredTick <= e.faultObservedTick) verdict = 'failed_order';
      else if (e.recoveredTick > inp.asOfTick) verdict = 'failed_future_tick';
      else if (e.recoveredTick - e.faultObservedTick > spec.sloTicks) verdict = 'failed_slo_timeout';
      else if (e.dataLossUnits === null) verdict = 'hold_no_evidence';
      else if (e.dataLossUnits > spec.maxDataLossUnits) verdict = 'failed_data_loss';
      else if (!e.baselineDigest || !e.recoveredDigest) verdict = 'hold_no_evidence';
      else if (spec.digestPolicy === 'exact' && e.baselineDigest !== e.recoveredDigest) verdict = 'failed_digest_mismatch';
      else if (spec.digestPolicy === 'invariant' &&
        (e.invariantChecks.length === 0 ||
         e.invariantChecks.some((ch) => ch.status !== 'pass'))) verdict = 'hold_invariant_unproven';
      else if (e.relapseCount === null || e.observationTicks === null) verdict = 'hold_no_evidence';
      else if (e.relapseCount > 0) verdict = 'failed_flapping';
      else if (e.observationTicks < lim.minObservationTicks) verdict = 'hold_insufficient_observation';
      else verdict = 'recovered';
      results.push({
        injectionId: row.injectionId, componentId: row.componentId,
        faultKind: row.faultKind, verdict,
        recoveryTicks: e && isTick(e.faultObservedTick) && isTick(e.recoveredTick)
          ? e.recoveredTick - e.faultObservedTick : null,
        sloTicks: spec.sloTicks,
      });
    }
    const recoveredCount = results.filter((r) => r.verdict === 'recovered').length;
    const anyFailed = results.some((r) => r.verdict.startsWith('failed_'));
    const verdict = recoveredCount === results.length ? 'recovered'
      : anyFailed ? 'failed' : 'hold';
    return deepFreeze({
      ok: true, verdict, results, recoveredCount, totalCount: results.length,
      planDigest: plan.planDigest, verified: false, applied: false,
    });
  } catch { return bad('invalid_input'); }
}

// --- 중단 판정: 진행 중 신호가 임계 넘으면 abort 권고(실행은 호스트). ---
export function evaluateAbort(input) {
  try {
    const inp = snapPlain(input, ['errorRate', 'baselineErrorRate', 'downComponents',
      'totalComponents', 'dataLossUnits']);
    for (const k of ['errorRate', 'baselineErrorRate']) {
      if (typeof inp[k] !== 'number' || !Number.isFinite(inp[k]) || inp[k] < 0 || inp[k] > 1) return bad('bad_rate');
    }
    if (!Number.isSafeInteger(inp.totalComponents) || inp.totalComponents < 1) return bad('bad_total');
    if (!Number.isSafeInteger(inp.downComponents) || inp.downComponents < 0 ||
        inp.downComponents > inp.totalComponents) return bad('bad_down');
    if (!Number.isSafeInteger(inp.dataLossUnits) || inp.dataLossUnits < 0) return bad('bad_data_loss');
    const reasons = [];
    if (inp.dataLossUnits > 0) reasons.push('data_loss_detected');
    if (inp.downComponents / inp.totalComponents > LIMIT_CAPS.blastRadiusMaxRatio) reasons.push('blast_radius_exceeded');
    if (inp.errorRate > Math.max(0.05, inp.baselineErrorRate * 3)) reasons.push('error_rate_spike');
    return deepFreeze({
      ok: true, verdict: reasons.length ? 'abort' : 'continue', reasons,
      verified: false, applied: false,
    });
  } catch { return bad('invalid_input'); }
}

// --- 원장: runId exactly-once, tick 단조, 상한. 재생(replay) 거부. ---
export function createFaultLedger() {
  const runs = [];
  const seen = new Set();
  let lastTick = -1;
  return Object.freeze({
    recordRun(input) {
      try {
        const inp = snapPlain(input, ['runId', 'tick', 'planDigest', 'verdict', 'recoveredCount', 'totalCount']);
        if (!isId(inp.runId)) return bad('bad_run_id');
        if (!isTick(inp.tick)) return bad('bad_tick');
        if (typeof inp.planDigest !== 'string' || !DIGEST_RE.test(inp.planDigest)) return bad('bad_digest');
        if (!['recovered', 'failed', 'hold', 'aborted'].includes(inp.verdict)) return bad('bad_verdict');
        if (!Number.isSafeInteger(inp.totalCount) || inp.totalCount < 1) return bad('bad_total'); // 빈 실행 기록 금지
        if (!Number.isSafeInteger(inp.recoveredCount) || inp.recoveredCount < 0 ||
            inp.recoveredCount > inp.totalCount) return bad('bad_recovered');
        if (inp.verdict === 'recovered' && inp.recoveredCount !== inp.totalCount) return bad('verdict_count_mismatch');
        if (seen.has(inp.runId)) return bad('duplicate_run');
        if (inp.tick < lastTick) return bad('non_monotonic_tick');
        if (runs.length >= 1024) return bad('ledger_full');
        seen.add(inp.runId);
        lastTick = inp.tick;
        runs.push(Object.freeze({ ...inp }));
        return deepFreeze({ ok: true, verdict: 'recorded', runCount: runs.length,
          verified: false, applied: false });
      } catch { return bad('invalid_input'); }
    },
    snapshot() {
      const byVerdict = { recovered: 0, failed: 0, hold: 0, aborted: 0 };
      for (const r of runs) byVerdict[r.verdict]++;
      return deepFreeze({
        ok: true, runCount: runs.length, byVerdict,
        recoveryRate: runs.length ? byVerdict.recovered / runs.length : null, // 0건≠100%
        runs: runs.map((r) => ({ ...r })),
        verified: false, applied: false,
      });
    },
  });
}
