// EEE5: 1막 동료 3인(코르반·리아·아셀) 전투 전술 프리셋 순수 로직 팩.
// 신규 파일 전용. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 미검증.
// 통합 조건: 정본 동료/적 ID·체력·거리·스킬 쿨다운을 본편 전투에서 공급하고,
// 전술 배정과 전환 시각은 저장 데이터와 원자 저장한다. 이 모듈은 행동 계획만 반환한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'pure-logic-tested',
  integration: 'unverified',
  device: 'unverified',
});

export const COMPANIONS = Object.freeze([
  Object.freeze({ id: 'korban', nameKo: '코르반', job: 'warrior', supportAction: 'shield_ally' }),
  Object.freeze({ id: 'ria', nameKo: '리아', job: 'ranger', supportAction: 'cover_ally' }),
  Object.freeze({ id: 'asel', nameKo: '아셀', job: 'mage', supportAction: 'heal_ally' }),
]);
export const STANCES = Object.freeze(['offense', 'defense', 'support']);
export const TARGET_PRIORITIES = Object.freeze([
  'lowest_hp', 'casting_first', 'highest_threat', 'nearest', 'boss_first',
]);
export const PROTECT_MODES = Object.freeze(['player', 'self', 'lowest_ally', 'none']);
export const MOVEMENT_MODES = Object.freeze(['advance', 'hold', 'kite', 'follow']);
export const SKILL_TRIGGERS = Object.freeze(['on_cooldown', 'elite_or_boss', 'ally_low', 'self_low']);
export const STANCE_SWITCH_COOLDOWN_SEC = 5;
export const MAX_TARGET_CANDIDATES = 32;

const COMPANION_BY_ID = new Map(COMPANIONS.map((c) => [c.id, c]));
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KO_RE = /^[가-힣][가-힣\s·,.'!?…-]*$/;

// 태세별 허용 규격: 공격은 적극·저체력 추격, 수비는 보호, 지원은 아군 체력 반응을 강제한다.
const STANCE_RULES = Object.freeze({
  offense: Object.freeze({
    targetPriorities: Object.freeze(['lowest_hp', 'casting_first']),
    protectModes: Object.freeze(['none', 'self']),
    movementModes: Object.freeze(['advance', 'kite']),
    skillTriggers: Object.freeze(['on_cooldown', 'elite_or_boss']),
    aggression: Object.freeze([70, 100]),
    retreatHp: Object.freeze([5, 25]),
    supportBelow: Object.freeze([0, 30]),
  }),
  defense: Object.freeze({
    targetPriorities: Object.freeze(['highest_threat', 'nearest']),
    protectModes: Object.freeze(['player', 'self']),
    movementModes: Object.freeze(['hold', 'follow']),
    skillTriggers: Object.freeze(['self_low', 'elite_or_boss']),
    aggression: Object.freeze([10, 45]),
    retreatHp: Object.freeze([25, 50]),
    supportBelow: Object.freeze([30, 60]),
  }),
  support: Object.freeze({
    targetPriorities: Object.freeze(['casting_first', 'boss_first']),
    protectModes: Object.freeze(['lowest_ally', 'player']),
    movementModes: Object.freeze(['follow', 'kite']),
    skillTriggers: Object.freeze(['ally_low']),
    aggression: Object.freeze([10, 55]),
    retreatHp: Object.freeze([25, 50]),
    supportBelow: Object.freeze([50, 80]),
  }),
});

// 직업별 선호 거리: 전사는 근접, 궁수·마법사는 원거리 유지가 깨지면 거부한다.
const RANGE_RULES = Object.freeze({
  warrior: Object.freeze([1, 3]),
  ranger: Object.freeze([8, 14]),
  mage: Object.freeze([7, 13]),
});

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

// descriptor 전용 스냅샷: getter를 실행하지 않고 접근자/심볼/미등록 키는 거부한다.
function snapObject(value, allowedKeys) {
  if (!isPlainObject(value)) return null;
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return null;
    out[key] = d.value;
  }
  return out;
}

function snapArray(value, maxLen) {
  if (!Array.isArray(value) || value.length > maxLen) return null;
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') continue;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return null;
    if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length) return null;
  }
  const out = new Array(value.length);
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !('value' in d)) return null; // hole/accessor
    out[i] = d.value;
  }
  return out;
}

function isIntIn(v, lo, hi) {
  return Number.isSafeInteger(v) && v >= lo && v <= hi;
}
function isKoText(v, maxLen) {
  return typeof v === 'string' && v.length >= 2 && v.length <= maxLen && KO_RE.test(v) && !/\d/.test(v);
}

const PRESET_KEYS = ['id', 'companionId', 'nameKo', 'stance', 'targetPriority',
  'preferredRangeM', 'leashRangeM', 'aggressionPct', 'retreatHpPct', 'supportBelowPct',
  'protectMode', 'movementMode', 'skillTrigger', 'dialogueKo'];

export function validatePreset(raw) {
  const p = snapObject(raw, PRESET_KEYS);
  if (!p) return { ok: false, reason: 'shape' };
  if (typeof p.id !== 'string' || !ID_RE.test(p.id)) return { ok: false, reason: 'id' };
  const companion = typeof p.companionId === 'string' ? COMPANION_BY_ID.get(p.companionId) : undefined;
  if (!companion) return { ok: false, reason: 'companion' };
  if (p.id !== `${p.companionId}_${p.stance}`) return { ok: false, reason: 'id-stance' };
  if (!isKoText(p.nameKo, 20)) return { ok: false, reason: 'nameKo' };
  if (!STANCES.includes(p.stance)) return { ok: false, reason: 'stance' };
  const rule = STANCE_RULES[p.stance];
  if (!rule.targetPriorities.includes(p.targetPriority)) return { ok: false, reason: 'targetPriority' };
  const [rangeLo, rangeHi] = RANGE_RULES[companion.job];
  if (!isIntIn(p.preferredRangeM, rangeLo, rangeHi)) return { ok: false, reason: 'preferredRangeM' };
  if (!isIntIn(p.leashRangeM, p.preferredRangeM + 2, 30)) return { ok: false, reason: 'leashRangeM' };
  if (!isIntIn(p.aggressionPct, rule.aggression[0], rule.aggression[1])) return { ok: false, reason: 'aggressionPct' };
  if (!isIntIn(p.retreatHpPct, rule.retreatHp[0], rule.retreatHp[1])) return { ok: false, reason: 'retreatHpPct' };
  if (!isIntIn(p.supportBelowPct, rule.supportBelow[0], rule.supportBelow[1])) return { ok: false, reason: 'supportBelowPct' };
  if (!rule.protectModes.includes(p.protectMode)) return { ok: false, reason: 'protectMode' };
  if (!rule.movementModes.includes(p.movementMode)) return { ok: false, reason: 'movementMode' };
  if (!rule.skillTriggers.includes(p.skillTrigger)) return { ok: false, reason: 'skillTrigger' };
  if (!isKoText(p.dialogueKo, 90)) return { ok: false, reason: 'dialogueKo' };
  return {
    ok: true,
    preset: Object.freeze({
      id: p.id, companionId: p.companionId, nameKo: p.nameKo, stance: p.stance,
      job: companion.job, supportAction: companion.supportAction,
      targetPriority: p.targetPriority, preferredRangeM: p.preferredRangeM,
      leashRangeM: p.leashRangeM, aggressionPct: p.aggressionPct,
      retreatHpPct: p.retreatHpPct, supportBelowPct: p.supportBelowPct,
      protectMode: p.protectMode, movementMode: p.movementMode,
      skillTrigger: p.skillTrigger, dialogueKo: p.dialogueKo,
    }),
  };
}

export const TACTIC_PRESETS = Object.freeze([
  { id: 'korban_offense', companionId: 'korban', nameKo: '코르반 돌격 명령', stance: 'offense', targetPriority: 'lowest_hp', preferredRangeM: 2, leashRangeM: 14, aggressionPct: 90, retreatHpPct: 15, supportBelowPct: 20, protectMode: 'self', movementMode: 'advance', skillTrigger: 'on_cooldown', dialogueKo: '약한 놈부터 끊는다, 내 뒤를 따라와라.' },
  { id: 'korban_defense', companionId: 'korban', nameKo: '코르반 방벽 명령', stance: 'defense', targetPriority: 'highest_threat', preferredRangeM: 2, leashRangeM: 8, aggressionPct: 35, retreatHpPct: 35, supportBelowPct: 50, protectMode: 'player', movementMode: 'hold', skillTrigger: 'self_low', dialogueKo: '내 방패 뒤에 서라, 한 발도 물러서지 않는다.' },
  { id: 'korban_support', companionId: 'korban', nameKo: '코르반 엄호 명령', stance: 'support', targetPriority: 'casting_first', preferredRangeM: 2, leashRangeM: 10, aggressionPct: 45, retreatHpPct: 35, supportBelowPct: 60, protectMode: 'lowest_ally', movementMode: 'follow', skillTrigger: 'ally_low', dialogueKo: '다친 동료 곁은 내가 지킨다, 걱정 마라.' },
  { id: 'ria_offense', companionId: 'ria', nameKo: '리아 저격 명령', stance: 'offense', targetPriority: 'casting_first', preferredRangeM: 11, leashRangeM: 18, aggressionPct: 85, retreatHpPct: 20, supportBelowPct: 25, protectMode: 'none', movementMode: 'kite', skillTrigger: 'elite_or_boss', dialogueKo: '주문을 외우는 놈부터, 화살은 이미 떠났어.' },
  { id: 'ria_defense', companionId: 'ria', nameKo: '리아 경계 명령', stance: 'defense', targetPriority: 'nearest', preferredRangeM: 10, leashRangeM: 14, aggressionPct: 40, retreatHpPct: 40, supportBelowPct: 45, protectMode: 'player', movementMode: 'follow', skillTrigger: 'elite_or_boss', dialogueKo: '가까이 오는 놈은 내가 먼저 떨어뜨릴게.' },
  { id: 'ria_support', companionId: 'ria', nameKo: '리아 엄호 사격', stance: 'support', targetPriority: 'boss_first', preferredRangeM: 11, leashRangeM: 16, aggressionPct: 50, retreatHpPct: 40, supportBelowPct: 65, protectMode: 'lowest_ally', movementMode: 'kite', skillTrigger: 'ally_low', dialogueKo: '다친 쪽으로 화살을 몰아줄게, 버텨.' },
  { id: 'asel_offense', companionId: 'asel', nameKo: '아셀 폭격 명령', stance: 'offense', targetPriority: 'lowest_hp', preferredRangeM: 10, leashRangeM: 16, aggressionPct: 88, retreatHpPct: 20, supportBelowPct: 20, protectMode: 'self', movementMode: 'kite', skillTrigger: 'on_cooldown', dialogueKo: '불꽃이 약한 곳부터 삼킬 거야, 비켜 서.' },
  { id: 'asel_defense', companionId: 'asel', nameKo: '아셀 결계 명령', stance: 'defense', targetPriority: 'highest_threat', preferredRangeM: 9, leashRangeM: 13, aggressionPct: 35, retreatHpPct: 40, supportBelowPct: 55, protectMode: 'player', movementMode: 'hold', skillTrigger: 'self_low', dialogueKo: '결계 안에 머물러, 위험한 놈은 내가 묶을게.' },
  { id: 'asel_support', companionId: 'asel', nameKo: '아셀 치유 명령', stance: 'support', targetPriority: 'casting_first', preferredRangeM: 10, leashRangeM: 15, aggressionPct: 40, retreatHpPct: 40, supportBelowPct: 70, protectMode: 'lowest_ally', movementMode: 'follow', skillTrigger: 'ally_low', dialogueKo: '상처부터 보자, 아직 쓰러지면 안 돼.' },
].map((p) => Object.freeze({ ...p })));

export function validateCatalog(rawList = TACTIC_PRESETS) {
  const list = snapArray(rawList, 64);
  if (!list || list.length !== 9) return { ok: false, reason: 'count' };
  const ids = new Set(); const names = new Set(); const dialogues = new Set();
  const pairs = new Set();
  const clean = [];
  for (const raw of list) {
    const r = validatePreset(raw);
    if (!r.ok) return r;
    const p = r.preset;
    const pair = `${p.companionId}:${p.stance}`;
    if (ids.has(p.id) || names.has(p.nameKo) || dialogues.has(p.dialogueKo) || pairs.has(pair)) {
      return { ok: false, reason: 'duplicate' };
    }
    ids.add(p.id); names.add(p.nameKo); dialogues.add(p.dialogueKo); pairs.add(pair);
    clean.push(p);
  }
  for (const c of COMPANIONS) {
    for (const s of STANCES) if (!pairs.has(`${c.id}:${s}`)) return { ok: false, reason: 'coverage' };
  }
  return { ok: true, presets: Object.freeze(clean) };
}

const CATALOG = validateCatalog();
if (!CATALOG.ok) throw new Error(`party ai tactics catalog invalid: ${CATALOG.reason}`);
const BY_ID = new Map(CATALOG.presets.map((p) => [p.id, p]));
const BY_PAIR = new Map(CATALOG.presets.map((p) => [`${p.companionId}:${p.stance}`, p]));

export function getPreset(companionId, stance) {
  if (typeof companionId !== 'string' || typeof stance !== 'string') return null;
  return BY_PAIR.get(`${companionId}:${stance}`) ?? null;
}

export function listPresets(filter = {}) {
  const f = snapObject(filter, ['companionId', 'stance']);
  if (!f) return Object.freeze([]);
  if (f.companionId !== undefined && !COMPANION_BY_ID.has(f.companionId)) return Object.freeze([]);
  if (f.stance !== undefined && !STANCES.includes(f.stance)) return Object.freeze([]);
  return Object.freeze(CATALOG.presets.filter((p) =>
    (f.companionId === undefined || p.companionId === f.companionId) &&
    (f.stance === undefined || p.stance === f.stance)));
}

const ASSIGNMENT_KEYS = ['companionId', 'stance'];

// 파티 전술 배정: 동료 중복·미등록 태세는 전체 거부, 편중은 경고 코드로만 알린다.
export function planTacticsAssignment(rawInput) {
  const input = snapObject(rawInput, ['assignments']);
  if (!input) return { ok: false, reason: 'shape' };
  const rawList = snapArray(input.assignments, 3);
  if (!rawList || rawList.length < 1) return { ok: false, reason: 'assignments' };
  const seen = new Set();
  const presets = [];
  const counts = { offense: 0, defense: 0, support: 0 };
  for (const raw of rawList) {
    const a = snapObject(raw, ASSIGNMENT_KEYS);
    if (!a) return { ok: false, reason: 'assignment-shape' };
    const preset = getPreset(a.companionId, a.stance);
    if (!preset) return { ok: false, reason: 'unknown-assignment' };
    if (seen.has(a.companionId)) return { ok: false, reason: 'duplicate-companion' };
    seen.add(a.companionId);
    counts[preset.stance] += 1;
    presets.push(preset);
  }
  const warnings = [];
  if (presets.length === 3 && counts.support === 0) warnings.push('no-support');
  if (presets.length === 3 && counts.defense === 0) warnings.push('no-defense');
  if (counts.offense === 0) warnings.push('low-damage');
  return {
    ok: true,
    presets: Object.freeze(presets),
    stanceCounts: Object.freeze(counts),
    warnings: Object.freeze(warnings),
    atomicSave: Object.freeze(['partyTactics']),
  };
}

const ACTION_KEYS = ['companionId', 'stance', 'selfHpPct', 'playerHpPct', 'lowestAllyHpPct',
  'enemyCount', 'bossPresent', 'elitePresent', 'distanceToTargetM', 'skillReady'];

// 동료 행동 계획: 후퇴 > 지원 > 보호 > 스킬 > 거리 조정 > 공격 순서로 결정론 판정한다.
export function planCompanionAction(rawInput) {
  const input = snapObject(rawInput, ACTION_KEYS);
  if (!input) return { ok: false, reason: 'shape', action: null };
  const preset = getPreset(input.companionId, input.stance);
  if (!preset) return { ok: false, reason: 'unknown-preset', action: null };
  for (const key of ['selfHpPct', 'playerHpPct', 'lowestAllyHpPct']) {
    if (!isIntIn(input[key], 0, 100)) return { ok: false, reason: key, action: null };
  }
  if (!isIntIn(input.enemyCount, 0, 100)) return { ok: false, reason: 'enemyCount', action: null };
  if (!isIntIn(input.distanceToTargetM, 0, 200)) return { ok: false, reason: 'distanceToTargetM', action: null };
  for (const key of ['bossPresent', 'elitePresent', 'skillReady']) {
    if (typeof input[key] !== 'boolean') return { ok: false, reason: key, action: null };
  }
  const base = { ok: true, presetId: preset.id, companionId: preset.companionId, stance: preset.stance };
  if (input.selfHpPct <= 0) return { ...base, action: 'down', reason: 'self-down' };
  if (input.enemyCount === 0) return { ...base, action: 'follow_player', reason: 'no-enemy' };
  if (input.selfHpPct <= preset.retreatHpPct) {
    return { ...base, action: 'retreat', reason: 'retreat-threshold', targetRangeM: preset.leashRangeM };
  }
  // 지원 태세는 아군 체력이 임계 아래면 공격보다 지원 행동을 먼저 한다.
  if (preset.stance === 'support' && input.lowestAllyHpPct <= preset.supportBelowPct) {
    return { ...base, action: preset.supportAction, reason: 'ally-low' };
  }
  // 수비 태세는 플레이어가 위험하면 보호 행동을 먼저 한다.
  if (preset.stance === 'defense' && preset.protectMode === 'player' &&
      input.playerHpPct <= preset.supportBelowPct) {
    return { ...base, action: preset.supportAction, reason: 'protect-player' };
  }
  if (input.skillReady) {
    const triggerMet =
      preset.skillTrigger === 'on_cooldown' ||
      (preset.skillTrigger === 'elite_or_boss' && (input.elitePresent || input.bossPresent)) ||
      (preset.skillTrigger === 'ally_low' && input.lowestAllyHpPct <= preset.supportBelowPct) ||
      (preset.skillTrigger === 'self_low' && input.selfHpPct <= preset.retreatHpPct + 20);
    if (triggerMet) return { ...base, action: 'use_skill', reason: `skill-${preset.skillTrigger}` };
  }
  if (input.distanceToTargetM > preset.leashRangeM) {
    return { ...base, action: 'return_to_party', reason: 'leash-exceeded', targetRangeM: preset.preferredRangeM };
  }
  if (input.distanceToTargetM > preset.preferredRangeM + 1) {
    return { ...base, action: 'move_to_range', reason: 'too-far', targetRangeM: preset.preferredRangeM };
  }
  if (preset.job !== 'warrior' && input.distanceToTargetM < preset.preferredRangeM - 2) {
    return { ...base, action: 'kite_back', reason: 'too-close', targetRangeM: preset.preferredRangeM };
  }
  return { ...base, action: 'attack', reason: 'in-range', targetPriority: preset.targetPriority };
}

const CANDIDATE_KEYS = ['id', 'hpPct', 'distanceM', 'threat', 'isBoss', 'isElite', 'casting'];

// 표적 선택: 태세 우선순위를 점수화하고 동점은 id 오름차순으로 결정론 처리한다.
export function planTargetSelection(rawInput) {
  const input = snapObject(rawInput, ['companionId', 'stance', 'candidates']);
  if (!input) return { ok: false, reason: 'shape', targetId: null };
  const preset = getPreset(input.companionId, input.stance);
  if (!preset) return { ok: false, reason: 'unknown-preset', targetId: null };
  const rawList = snapArray(input.candidates, MAX_TARGET_CANDIDATES);
  if (!rawList) return { ok: false, reason: 'candidates', targetId: null };
  const seen = new Set();
  const scored = [];
  for (const raw of rawList) {
    const c = snapObject(raw, CANDIDATE_KEYS);
    if (!c || typeof c.id !== 'string' || !ID_RE.test(c.id)) return { ok: false, reason: 'candidate-id', targetId: null };
    if (seen.has(c.id)) return { ok: false, reason: 'duplicate-candidate', targetId: null };
    seen.add(c.id);
    if (!isIntIn(c.hpPct, 0, 100) || !isIntIn(c.distanceM, 0, 200) || !isIntIn(c.threat, 0, 100)) {
      return { ok: false, reason: 'candidate-stats', targetId: null };
    }
    for (const key of ['isBoss', 'isElite', 'casting']) {
      if (typeof c[key] !== 'boolean') return { ok: false, reason: key, targetId: null };
    }
    if (c.hpPct === 0) continue; // 쓰러진 적은 표적에서 제외
    let score = 0;
    if (preset.targetPriority === 'lowest_hp') score = (100 - c.hpPct) * 10 - c.distanceM;
    else if (preset.targetPriority === 'casting_first') score = (c.casting ? 10000 : 0) + (100 - c.hpPct) * 10 - c.distanceM;
    else if (preset.targetPriority === 'highest_threat') score = c.threat * 100 - c.distanceM;
    else if (preset.targetPriority === 'nearest') score = -c.distanceM * 100 + c.threat;
    else if (preset.targetPriority === 'boss_first') score = (c.isBoss ? 10000 : 0) + (c.isElite ? 1000 : 0) + c.threat * 10 - c.distanceM;
    scored.push({ id: c.id, score });
  }
  scored.sort((a, b) => (b.score - a.score) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    ok: true,
    presetId: preset.id,
    targetPriority: preset.targetPriority,
    targetId: scored.length > 0 ? scored[0].id : null,
    rankedIds: Object.freeze(scored.map((s) => s.id)),
  };
}

const SWITCH_KEYS = ['companionId', 'currentStance', 'requestedStance', 'nowSec', 'lastSwitchSec', 'inCombat'];

// 태세 전환: 전투 중에는 쿨다운을 강제하고, 같은 태세 재요청은 무변경으로 처리한다.
export function planStanceSwitch(rawInput) {
  const input = snapObject(rawInput, SWITCH_KEYS);
  if (!input) return { ok: false, reason: 'shape' };
  const current = getPreset(input.companionId, input.currentStance);
  const requested = getPreset(input.companionId, input.requestedStance);
  if (!current || !requested) return { ok: false, reason: 'unknown-stance' };
  if (!isIntIn(input.nowSec, 0, Number.MAX_SAFE_INTEGER - 1000) ||
      !isIntIn(input.lastSwitchSec, 0, Number.MAX_SAFE_INTEGER - 1000) ||
      input.lastSwitchSec > input.nowSec) return { ok: false, reason: 'time' };
  if (typeof input.inCombat !== 'boolean') return { ok: false, reason: 'inCombat' };
  if (input.currentStance === input.requestedStance) {
    return { ok: true, changed: false, preset: current, reason: 'same-stance' };
  }
  if (input.inCombat) {
    const elapsed = input.nowSec - input.lastSwitchSec;
    if (elapsed < STANCE_SWITCH_COOLDOWN_SEC) {
      return { ok: false, reason: 'switch-cooldown', retryAfterSec: STANCE_SWITCH_COOLDOWN_SEC - elapsed };
    }
  }
  return {
    ok: true,
    changed: true,
    preset: requested,
    switchedAtSec: input.nowSec,
    atomicSave: Object.freeze(['partyTactics', 'stanceSwitchAt']),
  };
}
