// HHH8: 1막 실플레이 전투 텔레메트리 세션 요약 (순수 로직)
// 배정: PR #1 댓글 7908226247. 신규 파일, 기존 index.html/dungeon3d.js/town_v45.js 무수정.
// DPS·피해량·회피율·클리어 타임을 이벤트 원본에서만 계산한다(카운터 이중 입력 없음).
// 숫자는 테스트 가설이며 본편 통합·실기기 검증 전에는 확정 밸런스가 아니다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'main-integration-unverified',
  device: 'real-device-unverified',
});

export const ACT1_CLASSES = Object.freeze([
  Object.freeze({ id: 'warrior', labelKo: '전사' }),
  Object.freeze({ id: 'mage', labelKo: '마법사' }),
  Object.freeze({ id: 'rogue', labelKo: '도적' }),
  Object.freeze({ id: 'ranger', labelKo: '궁수' }),
]);

// targetClearMs/targetDps는 등급 산정용 테스트 가설이다.
export const ACT1_ENCOUNTERS = Object.freeze([
  Object.freeze({ id: 'tutorial', labelKo: '성문 튜토리얼', targetClearMs: 180000, targetDps: 20, boss: false }),
  Object.freeze({ id: 'blood_wasteland', labelKo: '피의 황무지', targetClearMs: 600000, targetDps: 45, boss: false }),
  Object.freeze({ id: 'cursed_forest', labelKo: '저주받은 숲', targetClearMs: 720000, targetDps: 60, boss: false }),
  Object.freeze({ id: 'catacombs', labelKo: '카타콤', targetClearMs: 900000, targetDps: 80, boss: false }),
  Object.freeze({ id: 'blood_corridor', labelKo: '피의 회랑', targetClearMs: 900000, targetDps: 110, boss: false }),
  Object.freeze({ id: 'abyss_altar', labelKo: '심연 제단', targetClearMs: 720000, targetDps: 140, boss: false }),
  Object.freeze({ id: 'boss_blood_lord', labelKo: '아즈고라스', targetClearMs: 300000, targetDps: 180, boss: true }),
]);

export const TELEMETRY_LIMITS = Object.freeze({
  maxDurationMs: 14400000, // 4시간
  maxEventsPerSession: 10000,
  maxSessionsPerAggregate: 1000,
  maxAmountPerEvent: 10000000,
  burstWindowMs: 5000,
});

export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
const BOSS_ALIAS_RECORD = 'boss_defeat:azgorath';

const CLASS_IDS = new Set(ACT1_CLASSES.map((c) => c.id));
const ENCOUNTER_BY_ID = new Map(ACT1_ENCOUNTERS.map((e) => [e.id, e]));
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const RECORD_PATTERN = /^[a-z0-9][a-z0-9_:-]{0,95}$/;

// amount: 'required' | 'forbidden'
const EVENT_TYPES = Object.freeze({
  damage_dealt: Object.freeze({ amount: 'required', crit: true, source: 'required' }),
  damage_taken: Object.freeze({ amount: 'required', crit: false, source: 'optional' }),
  heal_received: Object.freeze({ amount: 'required', crit: false, source: 'optional' }),
  attack_miss: Object.freeze({ amount: 'forbidden', crit: false, source: 'optional' }),
  dodge_success: Object.freeze({ amount: 'forbidden', crit: false, source: 'optional' }),
  dodge_fail: Object.freeze({ amount: 'forbidden', crit: false, source: 'optional' }),
  kill: Object.freeze({ amount: 'forbidden', crit: false, source: 'optional' }),
  death: Object.freeze({ amount: 'forbidden', crit: false, source: 'forbidden' }),
  potion_used: Object.freeze({ amount: 'forbidden', crit: false, source: 'optional' }),
});
export const TELEMETRY_EVENT_TYPES = Object.freeze(Object.keys(EVENT_TYPES));

// --- descriptor 스냅샷: getter를 실행하지 않고 오염 입력을 fail-closed로 거부한다 ---
function snapObject(value, allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string' || !allowedKeys.has(key)) return null;
    const desc = descriptors[key];
    if (!('value' in desc) || desc.enumerable !== true) return null;
    out[key] = desc.value;
  }
  return out;
}

function snapArray(value, maxLength) {
  if (!Array.isArray(value)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !('value' in lengthDesc)) return null;
  const length = lengthDesc.value;
  if (!Number.isInteger(length) || length < 0 || length > maxLength) return null;
  const out = new Array(length);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string') return null;
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= length || String(index) !== key) return null;
    const desc = descriptors[key];
    if (!('value' in desc) || desc.enumerable !== true) return null;
    out[index] = desc.value;
  }
  for (let i = 0; i < length; i += 1) {
    if (!(i in out)) return null; // sparse/hole 거부
  }
  return out;
}

function isIntIn(value, min, max) {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

// 금액은 소수점 3자리까지만 허용하고 밀리 단위 정수로 바꿔 부동소수 오차를 없앤다.
function amountToMilli(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value <= 0 || value > TELEMETRY_LIMITS.maxAmountPerEvent) return null;
  const milli = value * 1000;
  const rounded = Math.round(milli);
  if (Math.abs(milli - rounded) > 1e-6 || rounded <= 0) return null;
  return rounded;
}

function roundTo(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

const SESSION_KEYS = new Set([
  'sessionId', 'classId', 'encounterId', 'startedAtMs', 'durationMs',
  'cleared', 'clearTimeMs', 'records', 'events',
]);
const EVENT_KEYS = new Set(['eventId', 'tMs', 'type', 'amount', 'crit', 'sourceId', 'targetId']);

function parseSession(input) {
  const fail = (reason) => ({ ok: false, reason });
  const session = snapObject(input, SESSION_KEYS);
  if (!session) return fail('session-shape');
  if (typeof session.sessionId !== 'string' || !ID_PATTERN.test(session.sessionId)) return fail('session-id');
  // archer/paladin 등 비정본 직업은 거부한다(정본: warrior/mage/rogue/ranger).
  if (!CLASS_IDS.has(session.classId)) return fail('class-unknown');
  const encounter = ENCOUNTER_BY_ID.get(session.encounterId);
  if (!encounter) return fail('encounter-unknown');
  if (session.startedAtMs !== undefined
    && !isIntIn(session.startedAtMs, 0, Number.MAX_SAFE_INTEGER)) return fail('started-at');
  if (!isIntIn(session.durationMs, 1, TELEMETRY_LIMITS.maxDurationMs)) return fail('duration');
  if (typeof session.cleared !== 'boolean') return fail('cleared-shape');
  let clearTimeMs = null;
  if (session.cleared) {
    if (!isIntIn(session.clearTimeMs, 1, session.durationMs)) return fail('clear-time');
    clearTimeMs = session.clearTimeMs;
  } else if (session.clearTimeMs !== undefined && session.clearTimeMs !== null) {
    return fail('clear-time-without-clear');
  }

  let records = [];
  if (session.records !== undefined) {
    const rawRecords = snapArray(session.records, 1000);
    if (!rawRecords) return fail('records-shape');
    const seen = new Set();
    for (const record of rawRecords) {
      if (typeof record !== 'string' || !RECORD_PATTERN.test(record)) return fail('record-shape');
      if (record === BOSS_ALIAS_RECORD) return fail('boss-record-alias');
      if (seen.has(record)) return fail('record-duplicate');
      seen.add(record);
    }
    records = rawRecords;
  }
  // 보스 클리어는 정본 격파 기록이 있을 때만 인정하고, 기록을 새로 만들지 않는다.
  if (encounter.boss && session.cleared && !records.includes(BOSS_DEFEAT_RECORD)) {
    return fail('boss-defeat-record-missing');
  }

  const rawEvents = snapArray(session.events, TELEMETRY_LIMITS.maxEventsPerSession);
  if (!rawEvents) return fail('events-shape');
  const activeMs = clearTimeMs ?? session.durationMs;
  const byEventId = new Map();
  const events = [];
  let duplicatesIgnored = 0;
  for (const rawEvent of rawEvents) {
    const event = snapObject(rawEvent, EVENT_KEYS);
    if (!event) return fail('event-shape');
    if (typeof event.eventId !== 'string' || !ID_PATTERN.test(event.eventId)) return fail('event-id');
    if (!isIntIn(event.tMs, 0, session.durationMs)) return fail('event-time');
    if (event.tMs > activeMs) return fail('event-after-clear');
    const spec = EVENT_TYPES[event.type];
    if (!spec) return fail('event-type-unknown');
    let amountMilli = 0;
    if (spec.amount === 'required') {
      amountMilli = amountToMilli(event.amount);
      if (amountMilli === null) return fail('event-amount');
    } else if (event.amount !== undefined) {
      return fail('event-amount-forbidden');
    }
    let crit = false;
    if (event.crit !== undefined) {
      if (!spec.crit || typeof event.crit !== 'boolean') return fail('event-crit');
      crit = event.crit;
    }
    let sourceId = null;
    if (event.sourceId !== undefined) {
      if (spec.source === 'forbidden'
        || typeof event.sourceId !== 'string' || !ID_PATTERN.test(event.sourceId)) {
        return fail('event-source');
      }
      sourceId = event.sourceId;
    } else if (spec.source === 'required') {
      return fail('event-source-required');
    }
    let targetId = null;
    if (event.targetId !== undefined) {
      if (typeof event.targetId !== 'string' || !ID_PATTERN.test(event.targetId)) return fail('event-target');
      targetId = event.targetId;
    }
    const normalized = {
      eventId: event.eventId, tMs: event.tMs, type: event.type,
      amountMilli, crit, sourceId, targetId,
    };
    const previous = byEventId.get(event.eventId);
    if (previous) {
      // 재전송된 동일 이벤트는 한 번만 세고, 내용이 다르면 위조로 거부한다.
      const same = previous.tMs === normalized.tMs && previous.type === normalized.type
        && previous.amountMilli === normalized.amountMilli && previous.crit === normalized.crit
        && previous.sourceId === normalized.sourceId && previous.targetId === normalized.targetId;
      if (!same) return fail('event-id-conflict');
      duplicatesIgnored += 1;
      continue;
    }
    byEventId.set(event.eventId, normalized);
    events.push(normalized);
  }
  events.sort((a, b) => (a.tMs - b.tMs) || (a.eventId < b.eventId ? -1 : 1));
  return {
    ok: true,
    session: {
      sessionId: session.sessionId,
      classId: session.classId,
      encounter,
      startedAtMs: session.startedAtMs ?? null,
      durationMs: session.durationMs,
      cleared: session.cleared,
      clearTimeMs,
      activeMs,
      records,
      events,
      duplicatesIgnored,
    },
  };
}

export function validateSession(input) {
  const parsed = parseSession(input);
  return parsed.ok
    ? { ok: true, errors: [] }
    : { ok: false, errors: [parsed.reason] };
}

export function listEncounters() {
  return ACT1_ENCOUNTERS.map((e) => ({ ...e }));
}

export function getEncounter(encounterId) {
  const encounter = ENCOUNTER_BY_ID.get(encounterId);
  return encounter ? { ...encounter } : null;
}

const ENCOUNTER_KEYS = new Set(['id', 'labelKo', 'targetClearMs', 'targetDps', 'boss']);
export function validateCatalog(catalog) {
  const rows = catalog === undefined ? ACT1_ENCOUNTERS : snapArray(catalog, 64);
  if (!rows || rows.length === 0) return { ok: false, errors: ['catalog-shape'] };
  const errors = [];
  const ids = new Set();
  let bossCount = 0;
  for (const raw of rows) {
    const row = snapObject(raw, ENCOUNTER_KEYS);
    if (!row || typeof row.id !== 'string' || !ID_PATTERN.test(row.id)
      || typeof row.labelKo !== 'string' || !/[가-힣]/.test(row.labelKo)
      || !isIntIn(row.targetClearMs, 1000, TELEMETRY_LIMITS.maxDurationMs)
      || typeof row.targetDps !== 'number' || !Number.isFinite(row.targetDps)
      || row.targetDps <= 0 || row.targetDps > 1000000
      || typeof row.boss !== 'boolean') {
      errors.push('encounter-shape');
      continue;
    }
    if (ids.has(row.id)) errors.push('encounter-duplicate');
    ids.add(row.id);
    if (row.boss) bossCount += 1;
  }
  if (bossCount !== 1) errors.push('boss-count');
  return { ok: errors.length === 0, errors };
}

function gradeFor(session, dps, deaths) {
  if (!session.cleared) return null;
  const { targetClearMs, targetDps } = session.encounter;
  if (session.clearTimeMs <= targetClearMs * 0.7 && deaths === 0 && dps >= targetDps) return 'S';
  if (session.clearTimeMs <= targetClearMs && deaths <= 1) return 'A';
  if (session.clearTimeMs <= targetClearMs * 1.5) return 'B';
  return 'C';
}

function summarizeParsed(session) {
  let dealtMilli = 0;
  let takenMilli = 0;
  let healMilli = 0;
  let hits = 0;
  let crits = 0;
  let misses = 0;
  let dodgeSuccess = 0;
  let dodgeFail = 0;
  let kills = 0;
  let deaths = 0;
  let potions = 0;
  const bySourceMilli = new Map();
  const dealtEvents = [];
  for (const event of session.events) {
    switch (event.type) {
      case 'damage_dealt':
        dealtMilli += event.amountMilli;
        hits += 1;
        if (event.crit) crits += 1;
        bySourceMilli.set(event.sourceId, (bySourceMilli.get(event.sourceId) ?? 0) + event.amountMilli);
        dealtEvents.push(event);
        break;
      case 'damage_taken': takenMilli += event.amountMilli; break;
      case 'heal_received': healMilli += event.amountMilli; break;
      case 'attack_miss': misses += 1; break;
      case 'dodge_success': dodgeSuccess += 1; break;
      case 'dodge_fail': dodgeFail += 1; break;
      case 'kill': kills += 1; break;
      case 'death': deaths += 1; break;
      case 'potion_used': potions += 1; break;
      default: break;
    }
  }
  const dpsRaw = dealtMilli / session.activeMs; // (milli/1000) / (ms/1000)
  const dodgeAttempts = dodgeSuccess + dodgeFail;
  const attacks = hits + misses;

  // 5초 슬라이딩 윈도우 최대 버스트(윈도우는 [t, t+5000) 반열린 구간).
  let burstMilli = 0;
  let windowMilli = 0;
  let left = 0;
  for (let right = 0; right < dealtEvents.length; right += 1) {
    windowMilli += dealtEvents[right].amountMilli;
    while (dealtEvents[right].tMs - dealtEvents[left].tMs >= TELEMETRY_LIMITS.burstWindowMs) {
      windowMilli -= dealtEvents[left].amountMilli;
      left += 1;
    }
    if (windowMilli > burstMilli) burstMilli = windowMilli;
  }
  const burstWindowSec = Math.min(TELEMETRY_LIMITS.burstWindowMs, session.activeMs) / 1000;

  const bucketMs = session.activeMs > 3600000 ? 60000 : 10000;
  const bucketCount = Math.max(1, Math.ceil(session.activeMs / bucketMs));
  const bucketMilli = new Array(bucketCount).fill(0);
  for (const event of dealtEvents) {
    const index = Math.min(bucketCount - 1, Math.floor(event.tMs / bucketMs));
    bucketMilli[index] += event.amountMilli;
  }

  const bySource = [...bySourceMilli.entries()]
    .map(([sourceId, milli]) => ({
      sourceId,
      damage: milli / 1000,
      share: dealtMilli === 0 ? 0 : roundTo(milli / dealtMilli, 4),
    }))
    .sort((a, b) => (b.damage - a.damage) || (a.sourceId < b.sourceId ? -1 : 1));

  return {
    ok: true,
    sessionId: session.sessionId,
    classId: session.classId,
    encounterId: session.encounter.id,
    encounterLabelKo: session.encounter.labelKo,
    cleared: session.cleared,
    durationMs: session.durationMs,
    activeMs: session.activeMs,
    clearTimeMs: session.clearTimeMs,
    clearTimeSec: session.clearTimeMs === null ? null : roundTo(session.clearTimeMs / 1000, 3),
    totalDamageDealt: dealtMilli / 1000,
    dps: roundTo(dpsRaw, 3),
    burstDamage: burstMilli / 1000,
    burstDps: roundTo(burstMilli / 1000 / burstWindowSec, 3),
    totalDamageTaken: takenMilli / 1000,
    damageTakenPerSec: roundTo(takenMilli / session.activeMs, 3),
    totalHealReceived: healMilli / 1000,
    netDamageTaken: (takenMilli - healMilli) / 1000,
    hits,
    crits,
    critRate: hits === 0 ? null : roundTo(crits / hits, 4),
    misses,
    accuracy: attacks === 0 ? null : roundTo(hits / attacks, 4),
    dodgeSuccess,
    dodgeFail,
    dodgeAttempts,
    dodgeRate: dodgeAttempts === 0 ? null : roundTo(dodgeSuccess / dodgeAttempts, 4),
    kills,
    deaths,
    potionsUsed: potions,
    grade: gradeFor(session, dpsRaw, deaths),
    bySource,
    buckets: bucketMilli.map((milli, i) => ({
      startMs: i * bucketMs,
      bucketMs,
      damage: milli / 1000,
      dps: roundTo(milli / bucketMs, 3),
    })),
    eventCount: session.events.length,
    duplicatesIgnored: session.duplicatesIgnored,
    grantsRecord: null,
    verification: VERIFICATION_LEVELS.module,
  };
}

export function summarizeSession(input) {
  const parsed = parseSession(input);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  return summarizeParsed(parsed.session);
}

export function aggregateSessions(inputs) {
  const rawSessions = snapArray(inputs, TELEMETRY_LIMITS.maxSessionsPerAggregate);
  if (!rawSessions || rawSessions.length === 0) return { ok: false, reason: 'sessions-shape' };
  const seenIds = new Set();
  const summaries = [];
  for (const input of rawSessions) {
    const parsed = parseSession(input);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };
    if (seenIds.has(parsed.session.sessionId)) return { ok: false, reason: 'session-duplicate' };
    seenIds.add(parsed.session.sessionId);
    summaries.push(summarizeParsed(parsed.session));
  }
  const sum = (key) => summaries.reduce((acc, s) => acc + s[key], 0);
  const totalActiveMs = sum('activeMs');
  const totalDamageMilli = Math.round(sum('totalDamageDealt') * 1000);
  const dodgeSuccess = sum('dodgeSuccess');
  const dodgeAttempts = sum('dodgeAttempts');
  const hits = sum('hits');
  const attacks = hits + sum('misses');
  const clearedSummaries = summaries.filter((s) => s.cleared);
  const clearTimes = clearedSummaries.map((s) => s.clearTimeMs).sort((a, b) => a - b);
  const medianClearTimeMs = clearTimes.length === 0 ? null
    : clearTimes.length % 2 === 1
      ? clearTimes[(clearTimes.length - 1) / 2]
      : (clearTimes[clearTimes.length / 2 - 1] + clearTimes[clearTimes.length / 2]) / 2;
  return {
    ok: true,
    sessionCount: summaries.length,
    clearedCount: clearedSummaries.length,
    clearRate: roundTo(clearedSummaries.length / summaries.length, 4),
    totalActiveMs,
    totalDamageDealt: totalDamageMilli / 1000,
    // 평균 DPS는 세션별 DPS의 단순 평균이 아니라 총피해/총활동시간으로 가중한다.
    weightedDps: roundTo(totalDamageMilli / totalActiveMs, 3),
    totalDamageTaken: roundTo(sum('totalDamageTaken'), 3),
    dodgeRate: dodgeAttempts === 0 ? null : roundTo(dodgeSuccess / dodgeAttempts, 4),
    accuracy: attacks === 0 ? null : roundTo(hits / attacks, 4),
    critRate: hits === 0 ? null : roundTo(sum('crits') / hits, 4),
    kills: sum('kills'),
    deaths: sum('deaths'),
    potionsUsed: sum('potionsUsed'),
    medianClearTimeMs,
    fastestClearTimeMs: clearTimes.length === 0 ? null : clearTimes[0],
    encounterIds: [...new Set(summaries.map((s) => s.encounterId))].sort(),
    classIds: [...new Set(summaries.map((s) => s.classId))].sort(),
    verification: VERIFICATION_LEVELS.module,
  };
}

export function compareSessions(baselineInput, candidateInput) {
  const baseline = summarizeSession(baselineInput);
  if (!baseline.ok) return baseline;
  const candidate = summarizeSession(candidateInput);
  if (!candidate.ok) return candidate;
  if (baseline.encounterId !== candidate.encounterId) {
    return { ok: false, reason: 'encounter-mismatch' };
  }
  const delta = (a, b) => roundTo(b - a, 3);
  const deltaPercent = (a, b) => (a === 0 ? null : roundTo(((b - a) / a) * 100, 2));
  return {
    ok: true,
    encounterId: baseline.encounterId,
    sameClass: baseline.classId === candidate.classId,
    baselineSessionId: baseline.sessionId,
    candidateSessionId: candidate.sessionId,
    dpsDelta: delta(baseline.dps, candidate.dps),
    dpsDeltaPercent: deltaPercent(baseline.dps, candidate.dps),
    damageTakenDelta: delta(baseline.totalDamageTaken, candidate.totalDamageTaken),
    dodgeRateDelta: baseline.dodgeRate === null || candidate.dodgeRate === null
      ? null : roundTo(candidate.dodgeRate - baseline.dodgeRate, 4),
    clearTimeDeltaMs: baseline.clearTimeMs === null || candidate.clearTimeMs === null
      ? null : candidate.clearTimeMs - baseline.clearTimeMs,
    deathsDelta: candidate.deaths - baseline.deaths,
    verification: VERIFICATION_LEVELS.module,
  };
}
