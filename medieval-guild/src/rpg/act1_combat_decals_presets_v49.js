// act1_combat_decals_presets_v49.js
// III6: Act I 전투 데칼(혈흔·화염 그을림·얼음 서리) 트리거 프리셋 + 순수 계획 함수.
//
// 범위: 데이터 프리셋과 순수 계산(검증/조회/생성 계획/만료 계획)만 제공한다.
// DOM, 렌더러, Math.random, 타이머, 전역 상태에 의존하지 않는다.
// 본편 통합·실제 데칼 렌더·실기기 동작은 이 모듈의 검증 범위가 아니다
// (VERIFICATION_LEVELS 참조). 모든 수치는 튜닝 전 가설값이다.

export const VERIFICATION_LEVELS = Object.freeze([
  Object.freeze({ level: 'module-qa', status: 'verified-by-node-tests' }),
  Object.freeze({ level: 'main-integration', status: 'unverified' }),
  Object.freeze({ level: 'decal-render', status: 'unverified' }),
  Object.freeze({ level: 'real-device', status: 'unverified' }),
]);

export const DECAL_KINDS = Object.freeze(['blood', 'fire_scorch', 'ice_frost']);
export const DECAL_TRIGGERS = Object.freeze(['hit', 'skill', 'kill']);
export const DECAL_DEVICES = Object.freeze(['desktop', 'mobile']);

// 숫자 가설: 상한·공식은 밸런스/성능 튜닝으로 바뀔 수 있는 초기값이다.
// - 크기: sizeMin + (sizeMax - sizeMin) * min(damage / damageReference, 1)
// - 슬롯: 종류(kind)별 풀. 같은 종류 프리셋은 슬롯 상한을 공유한다.
// - 교체: 풀이 가득 차면 우선순위가 가장 낮고(동률이면 가장 오래된) 데칼을 교체한다.
//   활성 데칼 전부가 신규보다 우선순위가 높으면 생성하지 않는다(skip).
export const NUMERIC_HYPOTHESES = Object.freeze({
  sizeFormula: 'sizeMin + (sizeMax - sizeMin) * min(damage / damageReference, 1)',
  slotPool: 'per-kind',
  eviction: 'lowest-priority-then-oldest',
  skipWhenAllHigherPriority: true,
  expiredSlotsFreeFirst: true,
});

export const LIMITS = Object.freeze({
  maxPresets: 64,
  maxActiveDecals: 512,
  maxDamage: 1000000,
  maxDamageReference: 1000000,
  minSize: 0.05,
  maxSize: 5,
  minLifetimeMs: 100,
  maxLifetimeMs: 60000,
  minOpacity: 0.05,
  maxOpacity: 1,
  minSlots: 1,
  maxSlots: 256,
  minPriority: 0,
  maxPriority: 100,
  maxTimestampMs: Number.MAX_SAFE_INTEGER,
});

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const PRESET_FIELDS = Object.freeze([
  'id', 'nameKo', 'kind', 'triggers', 'sizeMin', 'sizeMax',
  'lifetimeMs', 'fadeMs', 'opacity', 'colorHex',
  'maxSlotsDesktop', 'maxSlotsMobile', 'priority', 'damageReference',
]);
const EVENT_FIELDS = Object.freeze(['kind', 'trigger', 'damage', 'nowMs', 'device']);
const ACTIVE_FIELDS = Object.freeze(['slotId', 'presetId', 'spawnedAtMs']);
const FILTER_FIELDS = Object.freeze(['kind', 'trigger']);

const ID_PATTERN = /^[a-z][a-z0-9_]{2,63}$/;
const SLOT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const COLOR_PATTERN = /^#[0-9A-F]{6}$/;
// 한글 이름: 완성형 한글 음절과 공백만 허용한다. 숫자·영어 이름은 거부한다.
const NAME_KO_PATTERN = /^[가-힣]+(?: [가-힣]+)*$/;

function freezePreset(p) {
  return Object.freeze({ ...p, triggers: Object.freeze([...p.triggers]) });
}

// 종류별 슬롯 풀 상한(가설): 혈흔 48/24, 그을림·서리 32/16 (desktop/mobile).
export const DECAL_PRESETS = Object.freeze([
  freezePreset({
    id: 'blood_hit', nameKo: '혈흔 타격', kind: 'blood', triggers: ['hit'],
    sizeMin: 0.3, sizeMax: 0.9, lifetimeMs: 8000, fadeMs: 2000,
    opacity: 0.75, colorHex: '#7A1014', maxSlotsDesktop: 48, maxSlotsMobile: 24,
    priority: 30, damageReference: 100,
  }),
  freezePreset({
    id: 'blood_skill', nameKo: '혈흔 스킬', kind: 'blood', triggers: ['skill'],
    sizeMin: 0.6, sizeMax: 1.6, lifetimeMs: 12000, fadeMs: 3000,
    opacity: 0.85, colorHex: '#8C141A', maxSlotsDesktop: 48, maxSlotsMobile: 24,
    priority: 60, damageReference: 300,
  }),
  freezePreset({
    id: 'blood_kill', nameKo: '혈흔 처치', kind: 'blood', triggers: ['kill'],
    sizeMin: 1.0, sizeMax: 2.4, lifetimeMs: 20000, fadeMs: 5000,
    opacity: 0.9, colorHex: '#5E0B0F', maxSlotsDesktop: 48, maxSlotsMobile: 24,
    priority: 90, damageReference: 500,
  }),
  freezePreset({
    id: 'fire_scorch_hit', nameKo: '화염 그을림 타격', kind: 'fire_scorch', triggers: ['hit'],
    sizeMin: 0.25, sizeMax: 0.8, lifetimeMs: 6000, fadeMs: 1500,
    opacity: 0.65, colorHex: '#2B1A12', maxSlotsDesktop: 32, maxSlotsMobile: 16,
    priority: 30, damageReference: 100,
  }),
  freezePreset({
    id: 'fire_scorch_skill', nameKo: '화염 그을림 스킬', kind: 'fire_scorch', triggers: ['skill'],
    sizeMin: 0.7, sizeMax: 1.8, lifetimeMs: 10000, fadeMs: 2500,
    opacity: 0.8, colorHex: '#1F120C', maxSlotsDesktop: 32, maxSlotsMobile: 16,
    priority: 60, damageReference: 300,
  }),
  freezePreset({
    id: 'fire_scorch_kill', nameKo: '화염 그을림 처치', kind: 'fire_scorch', triggers: ['kill'],
    sizeMin: 1.1, sizeMax: 2.6, lifetimeMs: 16000, fadeMs: 4000,
    opacity: 0.85, colorHex: '#140B07', maxSlotsDesktop: 32, maxSlotsMobile: 16,
    priority: 90, damageReference: 500,
  }),
  freezePreset({
    id: 'ice_frost_hit', nameKo: '얼음 서리 타격', kind: 'ice_frost', triggers: ['hit'],
    sizeMin: 0.3, sizeMax: 0.9, lifetimeMs: 5000, fadeMs: 1500,
    opacity: 0.55, colorHex: '#BFE3F2', maxSlotsDesktop: 32, maxSlotsMobile: 16,
    priority: 30, damageReference: 100,
  }),
  freezePreset({
    id: 'ice_frost_skill', nameKo: '얼음 서리 스킬', kind: 'ice_frost', triggers: ['skill'],
    sizeMin: 0.7, sizeMax: 1.9, lifetimeMs: 9000, fadeMs: 2500,
    opacity: 0.7, colorHex: '#D8F1FA', maxSlotsDesktop: 32, maxSlotsMobile: 16,
    priority: 60, damageReference: 300,
  }),
  freezePreset({
    id: 'ice_frost_kill', nameKo: '얼음 서리 처치', kind: 'ice_frost', triggers: ['kill'],
    sizeMin: 1.0, sizeMax: 2.5, lifetimeMs: 14000, fadeMs: 4000,
    opacity: 0.75, colorHex: '#EAF7FC', maxSlotsDesktop: 32, maxSlotsMobile: 16,
    priority: 90, damageReference: 500,
  }),
]);

const PRESET_BY_ID = new Map(DECAL_PRESETS.map((p) => [p.id, p]));
const PRESET_BY_KIND_TRIGGER = new Map(
  DECAL_PRESETS.map((p) => [`${p.kind}:${p.triggers[0]}`, p]),
);

// --- descriptor 스냅샷 (fail-closed) -------------------------------------
// getter를 실행하지 않고 own property descriptor만 읽어 깊은 복사본을 만든다.
// accessor(getter/setter), sparse 배열, 추가 속성, 금지 키, 비plain 객체,
// 프록시 예외 등은 전부 거부한다. 원본 객체는 건드리지 않는다.

class SnapshotError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function snapshot(value, depth) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean'
      || typeof value === 'number') {
    return value;
  }
  if (typeof value !== 'object' || depth > 8) {
    throw new SnapshotError('unsupported-value');
  }
  let proto;
  let descriptors;
  try {
    proto = Object.getPrototypeOf(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    throw new SnapshotError('descriptor-access-failed');
  }
  const keys = Reflect.ownKeys(descriptors);
  for (const key of keys) {
    if (typeof key === 'symbol') throw new SnapshotError('symbol-key');
    if (FORBIDDEN_KEYS.has(key)) throw new SnapshotError('forbidden-key');
  }
  if (Array.isArray(value)) {
    if (proto !== Array.prototype) throw new SnapshotError('non-plain-array');
    const lengthDesc = descriptors.length;
    if (!lengthDesc || !('value' in lengthDesc)
        || !Number.isSafeInteger(lengthDesc.value) || lengthDesc.value < 0
        || lengthDesc.value > LIMITS.maxActiveDecals) {
      throw new SnapshotError('array-length-out-of-range');
    }
    const length = lengthDesc.value;
    // sparse(구멍)나 인덱스 외 추가 속성이 있으면 거부한다.
    if (keys.length !== length + 1) throw new SnapshotError('sparse-or-extra-array');
    const copy = new Array(length);
    for (let i = 0; i < length; i += 1) {
      const desc = descriptors[String(i)];
      if (!desc || !('value' in desc) || desc.enumerable !== true) {
        throw new SnapshotError('accessor-or-hidden-element');
      }
      copy[i] = snapshot(desc.value, depth + 1);
    }
    return copy;
  }
  if (proto !== Object.prototype && proto !== null) {
    throw new SnapshotError('non-plain-object');
  }
  const copy = {};
  for (const key of keys) {
    const desc = descriptors[key];
    if (!('value' in desc) || desc.enumerable !== true) {
      throw new SnapshotError('accessor-or-hidden-field');
    }
    copy[key] = snapshot(desc.value, depth + 1);
  }
  return copy;
}

function trySnapshot(value) {
  try {
    return { ok: true, value: snapshot(value, 0) };
  } catch (err) {
    if (err instanceof SnapshotError) return { ok: false, errors: [err.code] };
    return { ok: false, errors: ['snapshot-failed'] };
  }
}

function exactKeys(obj, fields, errors) {
  const keys = Object.keys(obj);
  for (const field of fields) {
    if (!Object.prototype.hasOwnProperty.call(obj, field)) errors.push(`missing:${field}`);
  }
  for (const key of keys) {
    if (!fields.includes(key)) errors.push(`extra:${key}`);
  }
}

function isFiniteInRange(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isIntInRange(v, min, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

// --- 검증 -----------------------------------------------------------------

function validatePresetSnapshot(p) {
  const errors = [];
  if (p === null || typeof p !== 'object' || Array.isArray(p)) {
    return ['preset-not-object'];
  }
  exactKeys(p, PRESET_FIELDS, errors);
  if (errors.length > 0) return errors;

  if (typeof p.id !== 'string' || !ID_PATTERN.test(p.id) || FORBIDDEN_KEYS.has(p.id)) {
    errors.push('invalid:id');
  }
  if (typeof p.nameKo !== 'string' || p.nameKo.length < 2 || p.nameKo.length > 24
      || !NAME_KO_PATTERN.test(p.nameKo)) {
    errors.push('invalid:nameKo');
  }
  const kindOk = DECAL_KINDS.includes(p.kind);
  if (!kindOk) errors.push('invalid:kind');
  if (kindOk && typeof p.id === 'string' && !p.id.startsWith(`${p.kind}_`)) {
    errors.push('id-kind-mismatch');
  }
  if (!Array.isArray(p.triggers) || p.triggers.length < 1
      || p.triggers.length > DECAL_TRIGGERS.length) {
    errors.push('invalid:triggers');
  } else {
    const seen = new Set();
    for (const t of p.triggers) {
      if (!DECAL_TRIGGERS.includes(t)) errors.push('invalid:trigger-value');
      if (seen.has(t)) errors.push('duplicate:trigger');
      seen.add(t);
    }
  }
  const sizeMinOk = isFiniteInRange(p.sizeMin, LIMITS.minSize, LIMITS.maxSize);
  const sizeMaxOk = isFiniteInRange(p.sizeMax, LIMITS.minSize, LIMITS.maxSize);
  if (!sizeMinOk) errors.push('invalid:sizeMin');
  if (!sizeMaxOk) errors.push('invalid:sizeMax');
  if (sizeMinOk && sizeMaxOk && p.sizeMin > p.sizeMax) errors.push('size-inverted');

  const lifetimeOk = isIntInRange(p.lifetimeMs, LIMITS.minLifetimeMs, LIMITS.maxLifetimeMs);
  const fadeOk = isIntInRange(p.fadeMs, 0, LIMITS.maxLifetimeMs);
  if (!lifetimeOk) errors.push('invalid:lifetimeMs');
  if (!fadeOk) errors.push('invalid:fadeMs');
  if (lifetimeOk && fadeOk && p.fadeMs > p.lifetimeMs) errors.push('fade-exceeds-lifetime');

  if (!isFiniteInRange(p.opacity, LIMITS.minOpacity, LIMITS.maxOpacity)) {
    errors.push('invalid:opacity');
  }
  if (typeof p.colorHex !== 'string' || !COLOR_PATTERN.test(p.colorHex)) {
    errors.push('invalid:colorHex');
  }
  const desktopOk = isIntInRange(p.maxSlotsDesktop, LIMITS.minSlots, LIMITS.maxSlots);
  const mobileOk = isIntInRange(p.maxSlotsMobile, LIMITS.minSlots, LIMITS.maxSlots);
  if (!desktopOk) errors.push('invalid:maxSlotsDesktop');
  if (!mobileOk) errors.push('invalid:maxSlotsMobile');
  if (desktopOk && mobileOk && p.maxSlotsMobile > p.maxSlotsDesktop) {
    errors.push('mobile-slots-exceed-desktop');
  }
  if (!isIntInRange(p.priority, LIMITS.minPriority, LIMITS.maxPriority)) {
    errors.push('invalid:priority');
  }
  if (!isFiniteInRange(p.damageReference, 1, LIMITS.maxDamageReference)) {
    errors.push('invalid:damageReference');
  }
  return errors;
}

export function validateDecalPreset(input) {
  const snapped = trySnapshot(input);
  if (!snapped.ok) return Object.freeze({ ok: false, errors: Object.freeze(snapped.errors) });
  const errors = validatePresetSnapshot(snapped.value);
  if (errors.length > 0) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  return Object.freeze({ ok: true, value: freezePreset(snapped.value) });
}

// 목록 검증: 중복 id, 중복 (종류,트리거), 종류별 슬롯 상한 불일치,
// 3종류 x 3트리거 커버리지 누락을 거부한다.
export function validateDecalPresetList(input) {
  const snapped = trySnapshot(input);
  if (!snapped.ok) return Object.freeze({ ok: false, errors: Object.freeze(snapped.errors) });
  const list = snapped.value;
  if (!Array.isArray(list) || list.length < 1 || list.length > LIMITS.maxPresets) {
    return Object.freeze({ ok: false, errors: Object.freeze(['invalid:preset-list']) });
  }
  const errors = [];
  const ids = new Set();
  const combos = new Set();
  const slotsByKind = new Map();
  for (const preset of list) {
    const presetErrors = validatePresetSnapshot(preset);
    errors.push(...presetErrors);
    if (presetErrors.length > 0) continue;
    if (ids.has(preset.id)) errors.push(`duplicate:id:${preset.id}`);
    ids.add(preset.id);
    for (const trigger of preset.triggers) {
      const combo = `${preset.kind}:${trigger}`;
      if (combos.has(combo)) errors.push(`duplicate:combo:${combo}`);
      combos.add(combo);
    }
    const slots = `${preset.maxSlotsDesktop}/${preset.maxSlotsMobile}`;
    if (slotsByKind.has(preset.kind) && slotsByKind.get(preset.kind) !== slots) {
      errors.push(`slot-pool-mismatch:${preset.kind}`);
    }
    slotsByKind.set(preset.kind, slots);
  }
  for (const kind of DECAL_KINDS) {
    for (const trigger of DECAL_TRIGGERS) {
      if (!combos.has(`${kind}:${trigger}`)) errors.push(`missing-combo:${kind}:${trigger}`);
    }
  }
  if (errors.length > 0) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  return Object.freeze({ ok: true, value: Object.freeze(list.map(freezePreset)) });
}

// --- 조회 -----------------------------------------------------------------

export function getDecalPreset(id) {
  if (typeof id !== 'string' || FORBIDDEN_KEYS.has(id)) return null;
  return PRESET_BY_ID.get(id) ?? null;
}

export function listDecalPresets(filter) {
  if (filter === undefined) return DECAL_PRESETS;
  const snapped = trySnapshot(filter);
  if (!snapped.ok) throw new TypeError(snapped.errors[0]);
  const f = snapped.value;
  if (f === null || typeof f !== 'object' || Array.isArray(f)) {
    throw new TypeError('filter-not-object');
  }
  const errors = [];
  for (const key of Object.keys(f)) {
    if (!FILTER_FIELDS.includes(key)) errors.push(`extra:${key}`);
  }
  if ('kind' in f && !DECAL_KINDS.includes(f.kind)) errors.push('invalid:kind');
  if ('trigger' in f && !DECAL_TRIGGERS.includes(f.trigger)) errors.push('invalid:trigger');
  if (errors.length > 0) throw new TypeError(errors[0]);
  return Object.freeze(DECAL_PRESETS.filter((p) => (
    (f.kind === undefined || p.kind === f.kind)
    && (f.trigger === undefined || p.triggers.includes(f.trigger))
  )));
}

// --- 활성 데칼 입력 검증 ---------------------------------------------------

function validateActiveSnapshot(active, nowMs) {
  if (!Array.isArray(active) || active.length > LIMITS.maxActiveDecals) {
    throw new TypeError('invalid:active-list');
  }
  const slotIds = new Set();
  const entries = [];
  for (const entry of active) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new TypeError('active-not-object');
    }
    const errors = [];
    exactKeys(entry, ACTIVE_FIELDS, errors);
    if (errors.length > 0) throw new TypeError(errors[0]);
    if (typeof entry.slotId !== 'string' || !SLOT_ID_PATTERN.test(entry.slotId)
        || FORBIDDEN_KEYS.has(entry.slotId)) {
      throw new TypeError('invalid:slotId');
    }
    if (slotIds.has(entry.slotId)) throw new TypeError(`duplicate:slotId:${entry.slotId}`);
    slotIds.add(entry.slotId);
    const preset = getDecalPreset(entry.presetId);
    if (!preset) throw new TypeError('unknown:presetId');
    if (!isIntInRange(entry.spawnedAtMs, 0, LIMITS.maxTimestampMs)) {
      throw new TypeError('invalid:spawnedAtMs');
    }
    if (nowMs !== undefined && entry.spawnedAtMs > nowMs) {
      throw new TypeError('spawned-in-future');
    }
    const expiresAtMs = entry.spawnedAtMs + preset.lifetimeMs;
    if (!Number.isSafeInteger(expiresAtMs)) throw new TypeError('expiry-overflow');
    entries.push(Object.freeze({
      slotId: entry.slotId,
      presetId: entry.presetId,
      spawnedAtMs: entry.spawnedAtMs,
      expiresAtMs,
      fadeStartMs: expiresAtMs - preset.fadeMs,
      preset,
    }));
  }
  return entries;
}

function snapshotOrThrow(value) {
  const snapped = trySnapshot(value);
  if (!snapped.ok) throw new TypeError(snapped.errors[0]);
  return snapped.value;
}

function validateNowMs(nowMs) {
  if (!isIntInRange(nowMs, 0, LIMITS.maxTimestampMs)) throw new TypeError('invalid:nowMs');
  return nowMs;
}

// --- 생성 계획 --------------------------------------------------------------
// event: { kind, trigger, damage, nowMs, device }
// activeDecals: [{ slotId, presetId, spawnedAtMs }] (우선순위는 프리셋에서 파생,
// 입력으로 위조할 수 없다). 반환 계획은 동결된 순수 데이터다.
export function planDecalSpawn(event, activeDecals) {
  const ev = snapshotOrThrow(event);
  if (ev === null || typeof ev !== 'object' || Array.isArray(ev)) {
    throw new TypeError('event-not-object');
  }
  const errors = [];
  exactKeys(ev, EVENT_FIELDS, errors);
  if (errors.length > 0) throw new TypeError(errors[0]);
  if (!DECAL_KINDS.includes(ev.kind)) throw new TypeError('invalid:kind');
  if (!DECAL_TRIGGERS.includes(ev.trigger)) throw new TypeError('invalid:trigger');
  if (!DECAL_DEVICES.includes(ev.device)) throw new TypeError('invalid:device');
  if (!isFiniteInRange(ev.damage, 0, LIMITS.maxDamage)) throw new TypeError('invalid:damage');
  validateNowMs(ev.nowMs);

  const preset = PRESET_BY_KIND_TRIGGER.get(`${ev.kind}:${ev.trigger}`);
  if (!preset) throw new TypeError('missing-preset');
  const expiresAtMs = ev.nowMs + preset.lifetimeMs;
  if (!Number.isSafeInteger(expiresAtMs)) throw new TypeError('expiry-overflow');

  const active = validateActiveSnapshot(snapshotOrThrow(activeDecals), ev.nowMs);
  const expired = active.filter((a) => a.expiresAtMs <= ev.nowMs);
  const live = active.filter((a) => a.expiresAtMs > ev.nowMs);
  const pool = live.filter((a) => a.preset.kind === preset.kind);
  const capacity = ev.device === 'mobile' ? preset.maxSlotsMobile : preset.maxSlotsDesktop;

  const ratio = Math.min(ev.damage / preset.damageReference, 1);
  const size = round4(preset.sizeMin + (preset.sizeMax - preset.sizeMin) * ratio);

  const base = {
    presetId: preset.id,
    kind: preset.kind,
    trigger: ev.trigger,
    size,
    opacity: preset.opacity,
    colorHex: preset.colorHex,
    priority: preset.priority,
    spawnedAtMs: ev.nowMs,
    fadeStartMs: expiresAtMs - preset.fadeMs,
    expiresAtMs,
    capacity,
    poolCount: pool.length,
    expiredSlotIds: Object.freeze(expired.map((a) => a.slotId).sort()),
  };

  if (pool.length < capacity) {
    return Object.freeze({ action: 'spawn', evictSlotId: null, ...base });
  }
  // 가득 참: 신규보다 우선순위가 높지 않은 후보 중 최저 우선순위·최고령을 교체.
  const candidates = pool
    .filter((a) => a.preset.priority <= preset.priority)
    .sort((a, b) => (a.preset.priority - b.preset.priority)
      || (a.spawnedAtMs - b.spawnedAtMs)
      || (a.slotId < b.slotId ? -1 : a.slotId > b.slotId ? 1 : 0));
  if (candidates.length === 0) {
    return Object.freeze({ action: 'skip', reason: 'slot-full-higher-priority', evictSlotId: null, ...base });
  }
  return Object.freeze({ action: 'spawn', evictSlotId: candidates[0].slotId, ...base });
}

// --- 만료/페이드 계획 ---------------------------------------------------------
export function planDecalExpiry(activeDecals, nowMs) {
  validateNowMs(nowMs);
  const active = validateActiveSnapshot(snapshotOrThrow(activeDecals), undefined);
  const expired = [];
  const fading = [];
  let liveCount = 0;
  for (const entry of active) {
    if (entry.expiresAtMs <= nowMs) {
      expired.push(Object.freeze({
        slotId: entry.slotId, presetId: entry.presetId, expiresAtMs: entry.expiresAtMs,
      }));
    } else {
      liveCount += 1;
      if (entry.preset.fadeMs > 0 && nowMs >= entry.fadeStartMs) {
        const progress = round4((nowMs - entry.fadeStartMs) / entry.preset.fadeMs);
        fading.push(Object.freeze({
          slotId: entry.slotId,
          presetId: entry.presetId,
          fadeProgress: progress,
          opacity: round4(entry.preset.opacity * (1 - progress)),
          expiresAtMs: entry.expiresAtMs,
        }));
      }
    }
  }
  const byExpiryThenSlot = (a, b) => (a.expiresAtMs - b.expiresAtMs)
    || (a.slotId < b.slotId ? -1 : a.slotId > b.slotId ? 1 : 0);
  expired.sort(byExpiryThenSlot);
  fading.sort(byExpiryThenSlot);
  return Object.freeze({
    nowMs,
    expired: Object.freeze(expired),
    fading: Object.freeze(fading),
    expiredCount: expired.length,
    liveCount,
  });
}
