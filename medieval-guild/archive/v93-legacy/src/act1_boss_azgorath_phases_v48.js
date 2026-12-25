// GGG5 — 1막 최종 보스 아즈고라스(혈군주) 3페이즈 패턴·대사·균열 아레나 트리거 데이터.
// 순수 ES module: DOM 없음, Math.random 없음. 숫자는 본편 통합 전 테스트 가설이다.
// 정본 보스 ID는 blood_lord이며 azgorath는 표시/별칭 매핑에만 쓴다.
// 격파 기록은 이 모듈이 만들지 않는다(grantsRecord: null). 정본 기록
// boss_defeat:blood_lord가 실제로 있을 때만 격파 연출을 계획한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-tested',
  integration: 'not-integrated',
  device: 'unverified',
});

export const BOSS_ID = 'blood_lord';
export const BOSS_ALIAS = 'azgorath';
export const BOSS_NAME_KO = '아즈고라스';
export const BOSS_TITLE_KO = '혈군주';
export const DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const DEFEAT_TRIGGER_ID = 'arena_seal_collapses';

// 페이즈 경계(배정 규격): 1페이즈 100%→60%, 2페이즈 60%→25%, 3페이즈 25%→0%.
// 정확히 60%면 2페이즈, 정확히 25%면 3페이즈로 진입한다.
export const PHASE_ENTRY_HP_PCT = Object.freeze([100, 60, 25]);

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const AZGORATH_PHASES = deepFreeze([
  {
    id: 'phase_1',
    index: 1,
    nameKo: '피의 서막',
    entryHpPct: 100,
    exitHpPct: 60,
    damageScale: 1.0,
    speedScale: 1.0,
    patterns: [
      { id: 'blood_cleave', nameKo: '피의 횡베기', kind: 'melee', telegraphMs: 900, cooldownMs: 6000, damageScale: 1.0, minRangeM: 0, maxRangeM: 4.5, radiusM: 4.5 },
      { id: 'crimson_spikes', nameKo: '진홍 가시', kind: 'aoe', telegraphMs: 1100, cooldownMs: 9000, damageScale: 1.1, minRangeM: 0, maxRangeM: 9, radiusM: 3.5 },
      { id: 'blood_dash', nameKo: '혈흔 돌진', kind: 'movement', telegraphMs: 800, cooldownMs: 12000, damageScale: 0.9, minRangeM: 5, maxRangeM: 16, radiusM: 2 },
      { id: 'summon_thralls', nameKo: '피의 종복 소환', kind: 'summon', telegraphMs: 1500, cooldownMs: 30000, damageScale: 0, minRangeM: 0, maxRangeM: 30, radiusM: 0 },
    ],
    entryDialogue: [
      '잿빛 성문을 넘어 여기까지 왔느냐, 작은 영웅아.',
      '너의 피가 이 제단의 첫 제물이 되리라.',
    ],
    arena: { triggerId: 'arena_seal_closes', crackStage: 0, fissureCount: 0, lavaGlow: 0.1, shakeScale: 0.2, labelKo: '봉인된 제단' },
  },
  {
    id: 'phase_2',
    index: 2,
    nameKo: '갈라지는 제단',
    entryHpPct: 60,
    exitHpPct: 25,
    damageScale: 1.2,
    speedScale: 1.1,
    patterns: [
      { id: 'ruptured_vein', nameKo: '파열된 혈관', kind: 'ranged', telegraphMs: 1000, cooldownMs: 7000, damageScale: 1.15, minRangeM: 4, maxRangeM: 18, radiusM: 1.5 },
      { id: 'blood_rain', nameKo: '피의 비', kind: 'aoe', telegraphMs: 1300, cooldownMs: 14000, damageScale: 1.25, minRangeM: 0, maxRangeM: 14, radiusM: 5 },
      { id: 'crimson_prison', nameKo: '진홍 감옥', kind: 'aoe', telegraphMs: 1200, cooldownMs: 16000, damageScale: 1.1, minRangeM: 0, maxRangeM: 10, radiusM: 4 },
      { id: 'thrall_command', nameKo: '종복 명령', kind: 'summon', telegraphMs: 1400, cooldownMs: 26000, damageScale: 0, minRangeM: 0, maxRangeM: 30, radiusM: 0 },
    ],
    entryDialogue: [
      '감히 내 피를 흘리게 하다니…!',
      '제단이 갈라지고, 심연이 너를 삼키리라.',
    ],
    arena: { triggerId: 'arena_cracks_spread', crackStage: 1, fissureCount: 6, lavaGlow: 0.45, shakeScale: 0.6, labelKo: '균열이 번지는 제단' },
  },
  {
    id: 'phase_3',
    index: 3,
    nameKo: '심연의 심장',
    entryHpPct: 25,
    exitHpPct: 0,
    damageScale: 1.45,
    speedScale: 1.25,
    patterns: [
      { id: 'abyss_cleave', nameKo: '심연 횡베기', kind: 'melee', telegraphMs: 750, cooldownMs: 5000, damageScale: 1.4, minRangeM: 0, maxRangeM: 5, radiusM: 5 },
      { id: 'heart_rupture', nameKo: '심장 파열', kind: 'aoe', telegraphMs: 1100, cooldownMs: 12000, damageScale: 1.55, minRangeM: 0, maxRangeM: 8, radiusM: 6 },
      { id: 'blood_meteor', nameKo: '피의 운석', kind: 'ranged', telegraphMs: 1400, cooldownMs: 15000, damageScale: 1.5, minRangeM: 6, maxRangeM: 22, radiusM: 4.5 },
      { id: 'final_thralls', nameKo: '최후의 종복', kind: 'summon', telegraphMs: 1300, cooldownMs: 24000, damageScale: 0, minRangeM: 0, maxRangeM: 30, radiusM: 0 },
    ],
    entryDialogue: [
      '내 심장이… 심연과 함께 뛴다!',
      '함께 무너지자, 잿빛 영웅이여!',
    ],
    arena: { triggerId: 'arena_floor_shatters', crackStage: 2, fissureCount: 12, lavaGlow: 0.9, shakeScale: 1.0, labelKo: '산산조각 난 제단' },
  },
]);

export const DEFEAT_DIALOGUE = Object.freeze([
  '피의 군주가… 쓰러지는구나.',
  '잿빛 새벽이, 너희에게 돌아가리라.',
]);

export const DEFEAT_ARENA = deepFreeze({
  triggerId: DEFEAT_TRIGGER_ID, crackStage: 3, fissureCount: 12,
  lavaGlow: 0.3, shakeScale: 1.2, labelKo: '봉인이 무너진 제단',
});

// 트리거는 이 순서의 접두사로만 인정한다(중간을 건너뛴 seen은 위조로 거부).
export const TRIGGER_SEQUENCE = Object.freeze([
  'arena_seal_closes', 'arena_cracks_spread', 'arena_floor_shatters', DEFEAT_TRIGGER_ID,
]);

const PHASE_IDS = ['phase_1', 'phase_2', 'phase_3'];
const PATTERN_KINDS = new Set(['melee', 'ranged', 'aoe', 'movement', 'summon']);
const HANGUL = /[가-힣]/;
const ID_PATTERN = /^[a-z][a-z0-9_]*$/;

// --- descriptor 스냅샷: getter를 실행하지 않고 오염 입력을 fail-closed로 거른다 ---
function snapshotObject(value, allowedKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') return null;
    if (allowedKeys && !allowedKeys.includes(key)) return null;
    const desc = descriptors[key];
    if (!('value' in desc)) return null; // 접근자(getter)는 실행하지 않고 거부
    out[key] = desc.value;
  }
  return out;
}

function snapshotArray(value) {
  if (!Array.isArray(value)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !('value' in lengthDesc)) return null;
  const length = lengthDesc.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > 1000) return null;
  const out = new Array(length);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key)) return null;
    const idx = Number(key);
    if (idx >= length) return null;
    const desc = descriptors[key];
    if (!('value' in desc)) return null;
    out[idx] = desc.value;
  }
  for (let i = 0; i < length; i += 1) {
    if (!(i in out)) return null; // sparse 배열 거부
  }
  return out;
}

function isBoundedNumber(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isKoreanLabel(value) {
  return typeof value === 'string' && value.length >= 2 && value.length <= 60 && HANGUL.test(value);
}

function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

export function resolveBossId(id) {
  if (id === BOSS_ID || id === BOSS_ALIAS) return BOSS_ID;
  return null;
}

function validatePattern(raw) {
  const p = snapshotObject(raw, ['id', 'nameKo', 'kind', 'telegraphMs', 'cooldownMs', 'damageScale', 'minRangeM', 'maxRangeM', 'radiusM']);
  if (!p) return false;
  if (typeof p.id !== 'string' || !ID_PATTERN.test(p.id)) return false;
  if (!isKoreanLabel(p.nameKo)) return false;
  if (!PATTERN_KINDS.has(p.kind)) return false;
  if (!isBoundedNumber(p.telegraphMs, 500, 3000)) return false;
  if (!isBoundedNumber(p.cooldownMs, p.telegraphMs, 60000)) return false;
  if (!isBoundedNumber(p.damageScale, 0, 3)) return false;
  if (p.kind === 'summon' && p.damageScale !== 0) return false;
  if (p.kind !== 'summon' && p.damageScale <= 0) return false;
  if (!isBoundedNumber(p.minRangeM, 0, 30)) return false;
  if (!isBoundedNumber(p.maxRangeM, 0, 30) || p.maxRangeM <= p.minRangeM) return false;
  if (!isBoundedNumber(p.radiusM, 0, 12)) return false;
  if (p.kind === 'summon' && p.radiusM !== 0) return false;
  return true;
}

function validateArena(raw, expectedStage) {
  const a = snapshotObject(raw, ['triggerId', 'crackStage', 'fissureCount', 'lavaGlow', 'shakeScale', 'labelKo']);
  if (!a) return false;
  if (typeof a.triggerId !== 'string' || !ID_PATTERN.test(a.triggerId)) return false;
  if (a.crackStage !== expectedStage) return false;
  if (!Number.isSafeInteger(a.fissureCount) || a.fissureCount < 0 || a.fissureCount > 24) return false;
  if (expectedStage === 0 && a.fissureCount !== 0) return false;
  if (expectedStage > 0 && a.fissureCount === 0) return false;
  if (!isBoundedNumber(a.lavaGlow, 0, 1)) return false;
  if (!isBoundedNumber(a.shakeScale, 0, 2)) return false;
  if (!isKoreanLabel(a.labelKo)) return false;
  return true;
}

export function validatePhase(raw, expectedIndex) {
  const phase = snapshotObject(raw, ['id', 'index', 'nameKo', 'entryHpPct', 'exitHpPct', 'damageScale', 'speedScale', 'patterns', 'entryDialogue', 'arena']);
  if (!phase) return false;
  const index = expectedIndex === undefined ? phase.index : expectedIndex;
  if (!Number.isSafeInteger(index) || index < 1 || index > 3) return false;
  if (phase.index !== index || phase.id !== PHASE_IDS[index - 1]) return false;
  if (!isKoreanLabel(phase.nameKo)) return false;
  if (phase.entryHpPct !== PHASE_ENTRY_HP_PCT[index - 1]) return false;
  const expectedExit = index < 3 ? PHASE_ENTRY_HP_PCT[index] : 0;
  if (phase.exitHpPct !== expectedExit) return false;
  if (!isBoundedNumber(phase.damageScale, 0.5, 3)) return false;
  if (!isBoundedNumber(phase.speedScale, 0.5, 2)) return false;
  const patterns = snapshotArray(phase.patterns);
  if (!patterns || patterns.length < 3 || patterns.length > 8) return false;
  const patternIds = new Set();
  for (const pattern of patterns) {
    if (!validatePattern(pattern)) return false;
    if (patternIds.has(pattern.id)) return false;
    patternIds.add(pattern.id);
  }
  const dialogue = snapshotArray(phase.entryDialogue);
  if (!dialogue || dialogue.length < 1 || dialogue.length > 6) return false;
  for (const line of dialogue) if (!isKoreanLabel(line)) return false;
  if (!validateArena(phase.arena, index - 1)) return false;
  if (phase.arena.triggerId !== TRIGGER_SEQUENCE[index - 1]) return false;
  return true;
}

export function validateCatalog(rawCatalog) {
  const catalog = rawCatalog === undefined ? AZGORATH_PHASES : snapshotArray(rawCatalog);
  if (!catalog || catalog.length !== 3) return false;
  const patternIds = new Set();
  let prevDamage = 0;
  let prevSpeed = 0;
  let prevFissures = -1;
  for (let i = 0; i < 3; i += 1) {
    if (!validatePhase(catalog[i], i + 1)) return false;
    const phase = catalog[i];
    if (phase.damageScale < prevDamage || phase.speedScale < prevSpeed) return false;
    if (phase.arena.fissureCount < prevFissures) return false;
    prevDamage = phase.damageScale;
    prevSpeed = phase.speedScale;
    prevFissures = phase.arena.fissureCount;
    for (const pattern of phase.patterns) {
      if (patternIds.has(pattern.id)) return false;
      patternIds.add(pattern.id);
    }
  }
  return true;
}

export function getPhase(phaseId) {
  const idx = PHASE_IDS.indexOf(phaseId);
  if (idx < 0) return null;
  return copy(AZGORATH_PHASES[idx]);
}

export function listPhases() {
  return copy(AZGORATH_PHASES);
}

export function arenaStateForPhase(phaseId) {
  const phase = getPhase(phaseId);
  return phase ? phase.arena : null;
}

export function phaseForHpPct(hpPct) {
  if (!isBoundedNumber(hpPct, 0, 100)) return { ok: false, reason: 'invalid-hp-pct', phaseId: null, defeated: false };
  if (hpPct === 0) return { ok: true, phaseId: 'phase_3', defeated: true, hpPct };
  if (hpPct <= 25) return { ok: true, phaseId: 'phase_3', defeated: false, hpPct };
  if (hpPct <= 60) return { ok: true, phaseId: 'phase_2', defeated: false, hpPct };
  return { ok: true, phaseId: 'phase_1', defeated: false, hpPct };
}

function parseHp(input) {
  if (!isBoundedNumber(input.maxHp, 0, 1e12) || input.maxHp <= 0) return null;
  if (!isBoundedNumber(input.hp, 0, 1e12) || input.hp > input.maxHp) return null;
  return (input.hp / input.maxHp) * 100;
}

// 페이즈 전이 계획: 한 프레임에 경계 둘을 넘어도(100%→20%) 전이를 순서대로
// 한 번씩만 낸다. seenTriggerIds 접두사로 재접속 중복 발동을 막고, 회복해도
// 페이즈는 되돌아가지 않는다. 격파 연출은 정본 기록이 있을 때만 낸다.
export function planPhaseTransition(rawInput) {
  const fail = (reason) => ({ ok: false, reason, transitions: [], grantsRecord: null });
  const input = snapshotObject(rawInput, ['prevPhaseId', 'hp', 'maxHp', 'seenTriggerIds', 'records']);
  if (!input) return fail('invalid-input');
  const prevIdx = PHASE_IDS.indexOf(input.prevPhaseId);
  if (prevIdx < 0) return fail('unknown-phase');
  const hpPct = parseHp(input);
  if (hpPct === null) return fail('invalid-hp');

  const seen = input.seenTriggerIds === undefined ? [] : snapshotArray(input.seenTriggerIds);
  if (!seen || seen.length > TRIGGER_SEQUENCE.length) return fail('invalid-seen');
  for (let i = 0; i < seen.length; i += 1) {
    if (seen[i] !== TRIGGER_SEQUENCE[i]) return fail('seen-not-prefix');
  }
  const records = input.records === undefined ? [] : snapshotArray(input.records);
  if (!records) return fail('invalid-records');
  for (const record of records) {
    if (typeof record !== 'string' || record.length > 120) return fail('invalid-records');
  }
  const hasDefeatRecord = records.includes(DEFEAT_RECORD);
  const hpZero = input.hp === 0;
  if (hasDefeatRecord && !hpZero) return fail('defeat-record-without-defeat');
  if (seen.includes(DEFEAT_TRIGGER_ID) && !hasDefeatRecord) return fail('seen-defeat-without-record');

  const target = phaseForHpPct(hpPct);
  const targetIdx = PHASE_IDS.indexOf(target.phaseId);
  const effectiveIdx = Math.max(prevIdx, targetIdx); // 단조: 회복해도 후퇴 없음
  // 도달한 페이즈보다 앞선 트리거가 이미 본 것으로 돼 있으면 위조 상태다.
  // (트리거는 발동됐는데 prevPhaseId 저장이 늦은 재접속은 허용한다.)
  const maxSeen = effectiveIdx + 1 + (hasDefeatRecord ? 1 : 0);
  if (seen.length > maxSeen) return fail('seen-ahead-of-phase');

  const transitions = [];
  const nextSeen = [...seen];
  for (let idx = 0; idx <= effectiveIdx; idx += 1) {
    const phase = AZGORATH_PHASES[idx];
    if (nextSeen.includes(phase.arena.triggerId)) continue;
    // 이전 페이즈 진입 트리거 누락분도 순서대로 복구 발동한다(재접속 정합화).
    transitions.push({
      phaseId: phase.id,
      triggerId: phase.arena.triggerId,
      dialogue: [...phase.entryDialogue],
      arena: copy(phase.arena),
    });
    nextSeen.push(phase.arena.triggerId);
  }

  let defeated = false;
  let defeatPending = false;
  if (hpZero) {
    if (hasDefeatRecord) {
      defeated = true;
      if (!nextSeen.includes(DEFEAT_TRIGGER_ID)) {
        transitions.push({
          phaseId: 'phase_3',
          triggerId: DEFEAT_TRIGGER_ID,
          dialogue: [...DEFEAT_DIALOGUE],
          arena: copy(DEFEAT_ARENA),
        });
        nextSeen.push(DEFEAT_TRIGGER_ID);
      }
    } else {
      defeatPending = true; // 기록 없이는 격파 연출을 열지 않는다
    }
  }

  return {
    ok: true,
    bossId: BOSS_ID,
    prevPhaseId: input.prevPhaseId,
    nextPhaseId: PHASE_IDS[effectiveIdx],
    hpPct,
    transitions,
    nextSeenTriggerIds: nextSeen,
    defeated,
    defeatPending,
    grantsRecord: null,
    requiresRecord: defeatPending ? DEFEAT_RECORD : null,
  };
}

// 결정론 패턴 회전: 마지막 패턴 다음부터 순서대로, 준비됐고 사거리 안에 드는
// 첫 패턴을 고른다. 무작위 없음 — 본편이 쿨다운 준비 목록을 공급한다.
export function planNextPattern(rawInput) {
  const fail = (reason) => ({ ok: false, reason, pattern: null });
  const input = snapshotObject(rawInput, ['phaseId', 'lastPatternId', 'distanceM', 'readyPatternIds']);
  if (!input) return fail('invalid-input');
  const phaseIdx = PHASE_IDS.indexOf(input.phaseId);
  if (phaseIdx < 0) return fail('unknown-phase');
  if (!isBoundedNumber(input.distanceM, 0, 100)) return fail('invalid-distance');
  const phase = AZGORATH_PHASES[phaseIdx];
  const ids = phase.patterns.map((p) => p.id);

  let startAt = 0;
  if (input.lastPatternId !== undefined && input.lastPatternId !== null) {
    const lastIdx = ids.indexOf(input.lastPatternId);
    if (lastIdx < 0) return fail('unknown-last-pattern');
    startAt = lastIdx + 1;
  }

  let ready = null;
  if (input.readyPatternIds !== undefined) {
    const readyList = snapshotArray(input.readyPatternIds);
    if (!readyList) return fail('invalid-ready');
    ready = new Set();
    for (const id of readyList) {
      if (!ids.includes(id) || ready.has(id)) return fail('invalid-ready');
      ready.add(id);
    }
  }

  for (let step = 0; step < phase.patterns.length; step += 1) {
    const pattern = phase.patterns[(startAt + step) % phase.patterns.length];
    if (ready && !ready.has(pattern.id)) continue;
    if (input.distanceM < pattern.minRangeM || input.distanceM > pattern.maxRangeM) continue;
    return { ok: true, phaseId: phase.id, pattern: copy(pattern) };
  }
  return fail('no-pattern-available');
}
