// persistent_storage_v1 — B04 영구 저장 (v1.0.0, 순수 로직)
// 버전 호환(봉투 v1/v2 -> v3 마이그레이션, 미래 버전 hold) · 무결성(checksum/정규형)
// · 복구(주/백업/저널 후보 중 유효 최고 revision 선택, 빈 세이브 날조 금지)
// · 원자 쓰기 계획(비활성 슬롯 쓰기 -> readback 검증 -> 포인터 전환, CAS/멱등).
// 실제 localStorage/파일 I/O·호스트 배선 없음. 실행은 호스트(초코) 몫, 검수는 닷.
// 기존 재사용: memory_recovery_v1 의 descriptor 스냅샷·이중 FNV digest·deepFreeze 패턴,
// save_migrator_integrity 의 위험 키 차단, save_corrupt_recovery 의 백업 복구 개념.
// checksum 은 변조/손상 탐지용일 뿐 암호학적 권위가 아니다.
// verified/applied 는 실제 호스트 증거 전까지 항상 false.
export const MODULE_ID = 'persistent_storage_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
  verified: false, applied: false,
});
export const ENVELOPE_MAGIC = 'DSAVE';
export const ENVELOPE_VERSION_CURRENT = 3;
export const ENVELOPE_VERSION_MIN = 1;
export const SUPPORTED_ENVELOPE_VERSIONS = Object.freeze([1, 2, 3]);
export const SLOT_ROLES = Object.freeze(['primary', 'backup', 'journal']);
const MAX_TEXT_CHARS = 1024 * 1024; // 1Mi chars — 성공 결과가 자기 decode 를 통과하게
const MAX_PAYLOAD_NODES = 10000;
const MAX_PAYLOAD_DEPTH = 32;
const MAX_KEY_CHARS = 128;
const MAX_STRING_CHARS = 65536;
const MAX_REVISION = Number.MAX_SAFE_INTEGER - 1; // +1 해도 안전 정수 유지
const MAX_TICK = Number.MAX_SAFE_INTEGER - 1;
const SLOT_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const CHECKSUM_RE = /^[0-9a-f]{16}$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function bad(reason) {
  return Object.freeze({ ok: false, status: 'invalid', reason, verified: false, applied: false });
}
function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
// hostile 입력 스냅샷: getter/toString/then 을 호출하지 않고 own descriptor 만 읽는다.
// Proxy trap·revoked proxy·symbol 키·접근자·class instance·비열거 프로퍼티는 fail-closed.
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
    if (!d || !('value' in d)) throw 0; // sparse/접근자 거부
    out.push(d.value);
  }
  return out;
}
function digest(str) { // 두 레인 FNV-1a. 손상 탐지용일 뿐 호스트 권위 아님.
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
const cmpNum = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// payload 정규 스냅샷: 순수 JSON 데이터만. 순환·위험 키·비유한 수·깊이/노드 초과 거부.
// -0 은 0 으로 정규화해 encode/decode 왕복에서 checksum 이 흔들리지 않게 한다.
function snapPayload(value, depth, budget, seen) {
  if (depth > MAX_PAYLOAD_DEPTH) throw 0;
  if (--budget.left < 0) throw 0;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw 0;
    return value === 0 ? 0 : value;
  }
  if (typeof value === 'string') {
    if (value.length > MAX_STRING_CHARS) throw 0;
    return value;
  }
  if (typeof value !== 'object') throw 0; // undefined/function/symbol/bigint 거부
  if (seen.has(value)) throw 0; // 순환 거부
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return snapArray(value, MAX_PAYLOAD_NODES)
        .map((v) => snapPayload(v, depth + 1, budget, seen));
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw 0;
    const out = {};
    for (const k of Reflect.ownKeys(value)) {
      if (typeof k !== 'string' || k.length === 0 || k.length > MAX_KEY_CHARS) throw 0;
      if (DANGEROUS_KEYS.has(k)) throw 0;
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d) || !d.enumerable) throw 0;
      out[k] = snapPayload(d.value, depth + 1, budget, seen);
    }
    return out;
  } finally { seen.delete(value); }
}
function canonical(value) { // 키 정렬 정규 JSON — checksum/멱등 키의 단일 기준
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}
function snapPayloadRoot(payload) {
  // 루트는 객체여야 한다(빈 객체 허용 — 단, 복구에서 빈 세이브를 날조하지는 않는다).
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw 0;
  return snapPayload(payload, 0, { left: MAX_PAYLOAD_NODES }, new Set());
}
function isRevision(v) { return Number.isSafeInteger(v) && v >= 0 && v <= MAX_REVISION; }
function isTick(v) { return Number.isSafeInteger(v) && v >= 0 && v <= MAX_TICK; }
function isSlotId(v) { return typeof v === 'string' && SLOT_RE.test(v); }

// v3 봉투 본문(checksum 제외)의 정규형. checksum 은 이 문자열의 digest.
function envelopeCore(e) {
  return canonical({
    magic: ENVELOPE_MAGIC, envelopeVersion: 3, slotId: e.slotId,
    revision: e.revision, savedTick: e.savedTick, payload: e.payload,
  });
}
function buildEnvelope(slotId, revision, savedTick, payload) {
  const core = { slotId, revision, savedTick, payload };
  const envelope = {
    magic: ENVELOPE_MAGIC, envelopeVersion: 3, slotId, revision, savedTick,
    payload, checksum: digest(envelopeCore(core)),
  };
  const text = canonical(envelope);
  if (text.length > MAX_TEXT_CHARS) throw 0;
  return { envelope, text };
}

// --- encode: 현재 버전(v3) 봉투 생성. 입력 payload 는 복사·동결되어 원본과 분리된다.
export function encodeEnvelope(input) {
  try {
    const s = snapPlain(input, ['slotId', 'revision', 'savedTick', 'payload']);
    if (!isSlotId(s.slotId) || !isRevision(s.revision) || !isTick(s.savedTick)) {
      return bad('invalid_envelope_fields');
    }
    const payload = snapPayloadRoot(s.payload);
    const { envelope, text } = buildEnvelope(s.slotId, s.revision, s.savedTick, payload);
    return deepFreeze({
      ok: true, status: 'encoded', envelope, text, textChars: text.length,
      checksum: envelope.checksum, envelopeVersion: 3,
      verified: false, applied: false,
    });
  } catch { return bad('encode_rejected'); }
}

// 구버전 봉투를 v3 형태로 끌어올린다. payload 의미는 바꾸지 않는다(호스트 몫).
// v1: {version:1, data} — slotId/revision/tick 없음 -> 호출자 기본값 필수, revision 0.
// v2: {magic, envelopeVersion:2, slotId, revision, payload} — savedTick/checksum 없음.
function migrateToCurrent(raw, defaults) {
  const steps = [];
  let cur = raw;
  if (cur.envelopeVersion === undefined && cur.version === 1) {
    const v1 = snapPlain(cur, ['version', 'data']);
    if (!defaults || !isSlotId(defaults.slotId)) return { error: 'v1_requires_slot_default' };
    cur = {
      magic: ENVELOPE_MAGIC, envelopeVersion: 2, slotId: defaults.slotId,
      revision: 0, payload: v1.data,
    };
    steps.push('v1->v2');
  }
  if (cur.envelopeVersion === 2) {
    const v2 = snapPlain(cur, ['magic', 'envelopeVersion', 'slotId', 'revision', 'payload']);
    if (v2.magic !== ENVELOPE_MAGIC || !isSlotId(v2.slotId) || !isRevision(v2.revision)) {
      return { error: 'invalid_v2_envelope' };
    }
    const payload = snapPayloadRoot(v2.payload);
    const savedTick = defaults && isTick(defaults.savedTick) ? defaults.savedTick : 0;
    const { envelope, text } = buildEnvelope(v2.slotId, v2.revision, savedTick, payload);
    steps.push('v2->v3');
    return { envelope, text, steps, migratedFrom: steps[0] === 'v1->v2' ? 1 : 2 };
  }
  return { error: 'unsupported_envelope_shape' };
}

// --- decode: text 또는 envelope 객체를 검증·마이그레이션해 v3 로 반환.
// 미래 버전은 corrupt 가 아니라 hold(덮어쓰면 데이터 손실). 손상은 corrupt 로 분리.
export function decodeEnvelope(input) {
  try {
    const s = snapPlain(input, ['text', 'envelope', 'defaults']);
    const hasText = s.text !== undefined, hasEnv = s.envelope !== undefined;
    if (hasText === hasEnv) return bad('exactly_one_of_text_envelope');
    let raw;
    if (hasText) {
      if (typeof s.text !== 'string' || s.text.length === 0) return bad('empty_text');
      if (s.text.length > MAX_TEXT_CHARS) return bad('text_too_large');
      try { raw = JSON.parse(s.text); } catch {
        return deepFreeze({ ok: false, status: 'corrupt', reason: 'unparseable_text',
          verified: false, applied: false });
      }
    } else raw = s.envelope;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('envelope_not_object');
    const defaults = s.defaults === undefined ? null
      : snapPlain(s.defaults, ['slotId', 'savedTick']);
    // 버전 판정 먼저: 미래 버전은 필드 검증을 강행하지 않고 보존 hold.
    const peek = snapPlain(raw, Reflect.ownKeys(raw).filter((k) => typeof k === 'string'));
    const ver = peek.envelopeVersion !== undefined ? peek.envelopeVersion : peek.version;
    if (Number.isSafeInteger(ver) && ver > ENVELOPE_VERSION_CURRENT) {
      return deepFreeze({ ok: false, status: 'hold-future-version',
        reason: 'envelope_version_newer_than_supported', envelopeVersion: ver,
        preserve: true, verified: false, applied: false });
    }
    if (ver === 3) {
      const e = snapPlain(raw, ['magic', 'envelopeVersion', 'slotId', 'revision',
        'savedTick', 'payload', 'checksum']);
      if (e.magic !== ENVELOPE_MAGIC || !isSlotId(e.slotId) || !isRevision(e.revision)
        || !isTick(e.savedTick) || typeof e.checksum !== 'string'
        || !CHECKSUM_RE.test(e.checksum)) return bad('invalid_v3_envelope');
      const payload = snapPayloadRoot(e.payload);
      const expected = digest(envelopeCore(
        { slotId: e.slotId, revision: e.revision, savedTick: e.savedTick, payload }));
      if (expected !== e.checksum) {
        return deepFreeze({ ok: false, status: 'corrupt', reason: 'checksum_mismatch',
          slotId: e.slotId, revision: e.revision, verified: false, applied: false });
      }
      const envelope = { magic: ENVELOPE_MAGIC, envelopeVersion: 3, slotId: e.slotId,
        revision: e.revision, savedTick: e.savedTick, payload, checksum: e.checksum };
      return deepFreeze({ ok: true, status: 'decoded', envelope,
        text: canonical(envelope), migratedFrom: null, migrationSteps: [],
        verified: false, applied: false });
    }
    if (ver === 1 || ver === 2) {
      const m = migrateToCurrent(raw, defaults);
      if (m.error) return bad(m.error);
      return deepFreeze({ ok: true, status: 'decoded-migrated', envelope: m.envelope,
        text: m.text, migratedFrom: m.migratedFrom, migrationSteps: m.steps,
        verified: false, applied: false });
    }
    return bad('unknown_envelope_version');
  } catch { return bad('decode_rejected'); }
}

// --- verifyIntegrity: decode 결과의 무결성만 요약(복구 판단용 분류).
export function verifyIntegrity(input) {
  const r = decodeEnvelope(input);
  if (r.ok) {
    return deepFreeze({ ok: true, status: 'intact', slotId: r.envelope.slotId,
      revision: r.envelope.revision, envelopeVersion: 3,
      migratedFrom: r.migratedFrom, checksum: r.envelope.checksum,
      verified: false, applied: false });
  }
  return deepFreeze({ ok: false, status: r.status, reason: r.reason,
    preserve: r.preserve === true, verified: false, applied: false });
}

// --- assessCompatibility: 앱이 읽을 수 있는 봉투 버전 범위 판정(순수 표).
export function assessCompatibility(input) {
  try {
    const s = snapPlain(input, ['envelopeVersion']);
    const v = s.envelopeVersion;
    if (!Number.isSafeInteger(v) || v < 0) return bad('invalid_version');
    const verdict = v > ENVELOPE_VERSION_CURRENT ? 'future-preserve'
      : v >= ENVELOPE_VERSION_MIN ? (v === ENVELOPE_VERSION_CURRENT ? 'current' : 'migratable')
      : 'too-old';
    return deepFreeze({ ok: true, status: verdict, envelopeVersion: v,
      supported: SUPPORTED_ENVELOPE_VERSIONS, current: ENVELOPE_VERSION_CURRENT,
      verified: false, applied: false });
  } catch { return bad('compatibility_rejected'); }
}

// 후보 1건 분류: null/undefined=missing, 그 외 decode 결과로 intact/corrupt/future/invalid.
function classifyCandidate(role, candidate, defaults) {
  if (candidate === null || candidate === undefined) {
    return { role, state: 'missing', revision: null, envelope: null, text: null, reason: null };
  }
  const arg = typeof candidate === 'string' ? { text: candidate, defaults }
    : { envelope: candidate, defaults };
  const r = decodeEnvelope(arg);
  if (r.ok) {
    return { role, state: 'intact', revision: r.envelope.revision,
      envelope: r.envelope, text: r.text, reason: null, migratedFrom: r.migratedFrom };
  }
  const state = r.status === 'corrupt' ? 'corrupt'
    : r.status === 'hold-future-version' ? 'future' : 'invalid';
  return { role, state, revision: null, envelope: null, text: null, reason: r.reason };
}

// --- planRecovery: primary/backup/journal 후보에서 복구 계획만 세운다(적용은 호스트).
// 규칙: 미래 버전 후보가 있으면 다운그레이드 복구로 덮지 않고 hold.
// 유효 후보 중 최고 revision 선택(동률이면 primary>backup>journal).
// 유효 후보가 없으면 빈 세이브를 날조하지 않고 hold-no-valid-copy.
export function planRecovery(input) {
  try {
    const s = snapPlain(input, ['primary', 'backup', 'journal', 'defaults', 'expectedRevision']);
    const defaults = s.defaults === undefined ? undefined
      : snapPlain(s.defaults, ['slotId', 'savedTick']);
    if (s.expectedRevision !== undefined && !isRevision(s.expectedRevision)) {
      return bad('invalid_expected_revision');
    }
    const cands = SLOT_ROLES.map((role) => classifyCandidate(role, s[role], defaults));
    const summary = cands.map((c) => ({ role: c.role, state: c.state,
      revision: c.revision, reason: c.reason }));
    if (cands.every((c) => c.state === 'missing')) {
      return deepFreeze({ ok: false, status: 'hold-no-evidence', candidates: summary,
        chosen: null, verified: false, applied: false });
    }
    if (cands.some((c) => c.state === 'future')) {
      return deepFreeze({ ok: false, status: 'hold-future-version', candidates: summary,
        chosen: null, preserve: true, verified: false, applied: false });
    }
    const intact = cands.filter((c) => c.state === 'intact');
    if (intact.length === 0) {
      return deepFreeze({ ok: false, status: 'hold-no-valid-copy', candidates: summary,
        chosen: null, fabricateEmptySave: false, verified: false, applied: false });
    }
    intact.sort((a, b) => cmpNum(b.revision, a.revision)
      || cmpNum(SLOT_ROLES.indexOf(a.role), SLOT_ROLES.indexOf(b.role)));
    const chosen = intact[0];
    // 기대 revision 보다 낮으면 롤백 의심 — 선택은 하되 명시적으로 경고한다.
    const regressed = s.expectedRevision !== undefined
      && chosen.revision < s.expectedRevision;
    const status = chosen.role === 'primary' && !regressed ? 'use-primary'
      : regressed ? 'recover-regressed' : 'recover-from-' + chosen.role;
    return deepFreeze({ ok: true, status, candidates: summary,
      chosen: { role: chosen.role, revision: chosen.revision,
        envelope: chosen.envelope, text: chosen.text,
        migratedFrom: chosen.migratedFrom ?? null },
      regressed, requiresHostApply: chosen.role !== 'primary' || regressed,
      verified: false, applied: false });
  } catch { return bad('recovery_rejected'); }
}

// --- planWrite: 원자 쓰기 계획. 비활성 슬롯에 쓰고 readback 검증 후 포인터 전환.
// CAS: expectedRevision 과 현재 revision 이 다르면 conflict(덮어쓰기 금지).
// 멱등 키는 slot+revision+payload digest 로만 만든다(savedTick 같은 가변값 제외).
export function planWrite(input) {
  try {
    const s = snapPlain(input, ['slotId', 'activeRole', 'currentRevision',
      'expectedRevision', 'savedTick', 'payload']);
    if (!isSlotId(s.slotId) || !isTick(s.savedTick)) return bad('invalid_write_fields');
    if (s.activeRole !== 'primary' && s.activeRole !== 'backup') return bad('invalid_active_role');
    if (!isRevision(s.currentRevision) || !isRevision(s.expectedRevision)) {
      return bad('invalid_revision');
    }
    if (s.currentRevision !== s.expectedRevision) {
      return deepFreeze({ ok: false, status: 'conflict-revision', reason: 'cas_mismatch',
        currentRevision: s.currentRevision, expectedRevision: s.expectedRevision,
        verified: false, applied: false });
    }
    if (s.currentRevision >= MAX_REVISION) return bad('revision_exhausted');
    const payload = snapPayloadRoot(s.payload);
    const nextRevision = s.currentRevision + 1;
    const { envelope, text } = buildEnvelope(s.slotId, nextRevision, s.savedTick, payload);
    const targetRole = s.activeRole === 'primary' ? 'backup' : 'primary';
    const idempotencyKey = digest(canonical(
      { slotId: s.slotId, revision: nextRevision, payload }));
    return deepFreeze({
      ok: true, status: 'write-planned', slotId: s.slotId,
      fromRevision: s.currentRevision, toRevision: nextRevision,
      activeRole: s.activeRole, targetRole, envelope, text,
      checksum: envelope.checksum, idempotencyKey,
      steps: [
        { order: 1, action: 'write-inactive-slot', role: targetRole },
        { order: 2, action: 'readback-verify', role: targetRole },
        { order: 3, action: 'flip-pointer', from: s.activeRole, to: targetRole },
        { order: 4, action: 'retain-previous-as-backup', role: s.activeRole },
      ],
      requiresHostApply: true, verified: false, applied: false,
    });
  } catch { return bad('write_plan_rejected'); }
}

// --- verifyReadback: 쓰기 후 재읽은 text 가 계획과 정확히 같은지 검증.
// 같은 revision 인데 내용이 다르면 conflict, 구 revision 이면 stale 로 분리.
export function verifyReadback(input) {
  try {
    const s = snapPlain(input, ['plan', 'readbackText']);
    const plan = snapPlain(s.plan, ['ok', 'status', 'slotId', 'fromRevision',
      'toRevision', 'activeRole', 'targetRole', 'envelope', 'text', 'checksum',
      'idempotencyKey', 'steps', 'requiresHostApply', 'verified', 'applied']);
    if (plan.ok !== true || plan.status !== 'write-planned'
      || !isSlotId(plan.slotId) || !isRevision(plan.toRevision)
      || typeof plan.checksum !== 'string' || !CHECKSUM_RE.test(plan.checksum)) {
      return bad('invalid_plan');
    }
    if (typeof s.readbackText !== 'string' || s.readbackText.length === 0) {
      return deepFreeze({ ok: false, status: 'hold-no-readback',
        verified: false, applied: false });
    }
    const r = decodeEnvelope({ text: s.readbackText });
    if (!r.ok) {
      return deepFreeze({ ok: false, status: 'readback-' + r.status, reason: r.reason,
        verified: false, applied: false });
    }
    const e = r.envelope;
    if (e.slotId !== plan.slotId) {
      return deepFreeze({ ok: false, status: 'readback-conflict', reason: 'slot_mismatch',
        verified: false, applied: false });
    }
    if (e.revision < plan.toRevision) {
      return deepFreeze({ ok: false, status: 'readback-stale', revision: e.revision,
        expectedRevision: plan.toRevision, verified: false, applied: false });
    }
    if (e.revision > plan.toRevision || e.checksum !== plan.checksum) {
      return deepFreeze({ ok: false, status: 'readback-conflict',
        reason: 'revision_or_checksum_mismatch', revision: e.revision,
        verified: false, applied: false });
    }
    return deepFreeze({ ok: true, status: 'readback-exact', slotId: e.slotId,
      revision: e.revision, checksum: e.checksum,
      idempotencyKey: typeof plan.idempotencyKey === 'string' ? plan.idempotencyKey : null,
      verified: false, applied: false });
  } catch { return bad('readback_rejected'); }
}

export default {
  MODULE_ID, MODULE_VERSION, BLOCK_META, ENVELOPE_MAGIC,
  ENVELOPE_VERSION_CURRENT, SUPPORTED_ENVELOPE_VERSIONS, SLOT_ROLES,
  encodeEnvelope, decodeEnvelope, verifyIntegrity, assessCompatibility,
  planRecovery, planWrite, verifyReadback,
};
