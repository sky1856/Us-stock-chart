// act3_boss_void_emperor_v49.js — MMM3: Act3 최종 보스 '공허 황제 말라코르'
// 순수 ES module. DOM/Math.random/import 없음. 결정론적 순수 함수만 제공한다.
// 본편(index.html/dungeon3d.js/town_v45.js) 통합은 이 모듈 범위 밖이다.
//
// 숫자 가설(밸런스 미검증, 모듈 QA로만 고정):
// - HP 경계 75%/50%/25% (단조 감소), 격노 600초(경고 540초), 보상 골드 50000.
// - 아레나 반경 100, 균열/장판/안전지대 기하는 아래 상수가 가설값이다.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE_QA: 'module_qa',
  INTEGRATION: 'integration_unverified',
  REAL_DEVICE: 'real_device_unverified',
});

// 표시 이름 ↔ 정본 id 매핑은 이 한 곳에서만 정의한다.
// 완료 판정은 정본 기록 boss_defeat:abyss_avatar 로만 하며,
// 별칭(말라코르/malakor/void_emperor) 기록은 완료를 대체할 수 없다.
export const BOSS_IDENTITY = Object.freeze({
  displayName: '공허 황제 말라코르',
  canonicalBossId: 'abyss_avatar',
  canonicalRecord: 'boss_defeat:abyss_avatar',
  aliasNames: Object.freeze(['말라코르', 'malakor', 'void_emperor']),
  aliasRecords: Object.freeze([
    'boss_defeat:말라코르',
    'boss_defeat:malakor',
    'boss_defeat:void_emperor',
  ]),
  aliasRecordSubstitutesCanonical: false,
});

export const ARENA_RADIUS = 100;
export const ENRAGE_SECONDS = 600;
export const ENRAGE_WARNING_SECONDS = 540;
export const LEDGER_LIMIT = 1000;
export const CLEAR_RECEIPT_ID = 'act3:void_emperor:abyss_avatar:clear:v49';
export const CLEAR_REWARD = Object.freeze({
  gold: 50000,
  itemIds: Object.freeze(['void_emperor_crown_shard', 'rift_sealed_core']),
});

// 4페이즈. hpAboveFraction: 이 비율을 "초과"하면 해당 페이즈 (경계값 자체는 다음 페이즈).
// 경계는 0.75 > 0.50 > 0.25 > 0 으로 단조 감소한다.
export const PHASES = Object.freeze([
  Object.freeze({
    phase: 1, id: 'phase1_throne', name: '옥좌의 응시', hpAboveFraction: 0.75,
    riftCycleTicks: 40, riftOpenTicks: 16, patternIds: Object.freeze(['void_slash', 'rift_pillars']),
  }),
  Object.freeze({
    phase: 2, id: 'phase2_rifts', name: '차원 균열 개방', hpAboveFraction: 0.5,
    riftCycleTicks: 32, riftOpenTicks: 16, patternIds: Object.freeze(['dimension_rifts', 'rift_pillars']),
  }),
  Object.freeze({
    phase: 3, id: 'phase3_collapse', name: '공허 붕괴', hpAboveFraction: 0.25,
    riftCycleTicks: 24, riftOpenTicks: 14, patternIds: Object.freeze(['collapsing_ring', 'dimension_rifts']),
  }),
  Object.freeze({
    phase: 4, id: 'phase4_emperor', name: '황제의 종언', hpAboveFraction: 0,
    riftCycleTicks: 16, riftOpenTicks: 10,
    patternIds: Object.freeze(['collapsing_ring', 'dimension_rifts', 'void_slash']),
  }),
]);

export const PATTERNS = Object.freeze([
  Object.freeze({ id: 'void_slash', name: '공허 베기', kind: 'cone', range: 60, halfAngleDeg: 35 }),
  Object.freeze({ id: 'rift_pillars', name: '균열 기둥', kind: 'circles', radius: 14, count: 4, orbitRadius: 55 }),
  Object.freeze({ id: 'dimension_rifts', name: '차원 균열', kind: 'rift_lines', halfWidth: 8, count: 2 }),
  Object.freeze({ id: 'collapsing_ring', name: '붕괴 고리', kind: 'annulus', innerRadius: 35, outerRadius: 80 }),
]);

// ---------- 오염 입력 fail-closed 스냅샷 ----------
// descriptor만 읽는다: getter/setter는 실행하지 않고 거부한다(비열거 포함).
function snapshotObject(input, allowedKeys, requiredKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const keys = Reflect.ownKeys(descriptors);
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const key of keys) {
    if (typeof key !== 'string') return null; // symbol 키 거부
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return null;
    if (!allowed.has(key)) return null; // 중복/미지 키(비열거 포함) 거부
    const d = descriptors[key];
    if (!('value' in d)) return null; // getter/setter: 실행 없이 거부
    if (!d.enumerable) return null; // 숨은 키 거부
    out[key] = d.value;
  }
  for (const req of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(out, req)) return null; // 누락 거부
  }
  return out;
}

function snapshotStringArray(input, maxLength) {
  if (!Array.isArray(input)) return null;
  if (Object.getPrototypeOf(input) !== Array.prototype) return null;
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const lenDesc = descriptors.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLength) return null;
  const out = [];
  const seen = new Set();
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string') return null;
    const idx = Number(key);
    if (!Number.isSafeInteger(idx) || String(idx) !== key || idx < 0 || idx >= len) return null;
    const d = descriptors[key];
    if (!('value' in d) || !d.enumerable) return null; // getter/숨은 원소 거부
    if (typeof d.value !== 'string' || d.value.length === 0 || d.value.length > 200) return null;
    if (seen.has(d.value)) return null; // 중복 거부
    seen.add(d.value);
    out[idx] = d.value;
  }
  for (let i = 0; i < len; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(out, i)) return null; // sparse 거부
  }
  return out;
}

function isBoundedInt(v, min, max) {
  return Number.isSafeInteger(v) && v >= min && v <= max;
}
function isBoundedNumber(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}
// 이름: 한글만 2~12자. 숫자/영어 이름 거부.
function isKoreanName(v) {
  return typeof v === 'string' && /^[가-힣]{2,12}$/.test(v);
}

const fail = (reason) => Object.freeze({ ok: false, reason });

// ---------- 조회 ----------
export function listPhases() {
  return PHASES;
}
export function listPatterns(phase) {
  const p = PHASES.find((x) => x.phase === phase);
  if (!p) return Object.freeze([]);
  return Object.freeze(PATTERNS.filter((x) => p.patternIds.includes(x.id)));
}
export function getBossIdentity() {
  return BOSS_IDENTITY;
}

// HP → 페이즈. hp=0 이면 defeated(phase 0). 오염/범위 밖이면 null.
export function getPhaseForHp(input) {
  const s = snapshotObject(input, ['currentHp', 'maxHp'], ['currentHp', 'maxHp']);
  if (!s) return null;
  if (!isBoundedInt(s.maxHp, 1, 1000000000)) return null;
  if (!isBoundedInt(s.currentHp, 0, s.maxHp)) return null;
  if (s.currentHp === 0) return Object.freeze({ phase: 0, id: 'defeated', defeated: true });
  const frac = s.currentHp / s.maxHp;
  for (const p of PHASES) {
    if (frac > p.hpAboveFraction) {
      return Object.freeze({ phase: p.phase, id: p.id, defeated: false });
    }
  }
  return Object.freeze({ phase: 4, id: PHASES[3].id, defeated: false });
}

export function validateHpInput(input) {
  const r = getPhaseForHp(input);
  return r
    ? Object.freeze({ ok: true, phase: r.phase, defeated: r.defeated })
    : Object.freeze({ ok: false, reason: 'invalid_hp_input' });
}

// 페이즈 전이 계획: 다중 경계를 한 번에 넘어도 경계마다 정확히 1회씩,
// 이미 발화한 페이즈(firedPhaseIds)는 재발화하지 않는다. 회복(HP 증가)은 전이 없음.
export function planPhaseTransitions(input) {
  const s = snapshotObject(
    input,
    ['previousHp', 'currentHp', 'maxHp', 'firedPhaseIds'],
    ['previousHp', 'currentHp', 'maxHp', 'firedPhaseIds'],
  );
  if (!s) return fail('invalid_input');
  if (!isBoundedInt(s.maxHp, 1, 1000000000)) return fail('invalid_max_hp');
  if (!isBoundedInt(s.previousHp, 0, s.maxHp)) return fail('invalid_previous_hp');
  if (!isBoundedInt(s.currentHp, 0, s.maxHp)) return fail('invalid_current_hp');
  if (!Array.isArray(s.firedPhaseIds)) return fail('invalid_fired');
  const firedRaw = snapshotStringArray(
    s.firedPhaseIds.map((v) => (typeof v === 'number' ? String(v) : v)),
    4,
  );
  // firedPhaseIds 원소는 숫자 페이즈여야 한다: 원본 descriptor로 다시 검증
  const firedDesc = Object.getOwnPropertyDescriptors(s.firedPhaseIds);
  const fired = [];
  for (let i = 0; i < s.firedPhaseIds.length; i += 1) {
    const d = firedDesc[String(i)];
    if (!d || !('value' in d) || !d.enumerable) return fail('invalid_fired');
    if (!isBoundedInt(d.value, 2, 4)) return fail('invalid_fired');
    if (fired.includes(d.value)) return fail('duplicate_fired');
    fired.push(d.value);
  }
  if (firedRaw === null && s.firedPhaseIds.length > 0) return fail('invalid_fired');
  if (Reflect.ownKeys(firedDesc).length !== s.firedPhaseIds.length + 1) return fail('invalid_fired');

  const before = getPhaseForHp({ currentHp: s.previousHp, maxHp: s.maxHp });
  const after = getPhaseForHp({ currentHp: s.currentHp, maxHp: s.maxHp });
  const transitions = [];
  if (after.phase > before.phase && before.phase >= 1) {
    for (let p = before.phase + 1; p <= after.phase; p += 1) {
      if (!fired.includes(p)) transitions.push(p);
    }
  } else if (before.phase === 0) {
    return fail('already_defeated');
  }
  return Object.freeze({
    ok: true,
    fromPhase: before.phase,
    toPhase: after.phase,
    defeated: after.defeated,
    transitions: Object.freeze(transitions),
    nextFiredPhaseIds: Object.freeze([...fired, ...transitions].sort((a, b) => a - b)),
  });
}

// ---------- 차원 균열 기믹 (결정론 기하) ----------
// 균열 개폐: phase별 cycle 중 open 구간에서만 균열 장판이 활성.
// 안전지대: tick 사분면으로 회전하는 반경 18 원. 안전지대 안이면 장판보다 우선해 안전.
export function getRiftState(input) {
  const s = snapshotObject(input, ['phase', 'tick'], ['phase', 'tick']);
  if (!s || !isBoundedInt(s.phase, 1, 4) || !isBoundedInt(s.tick, 0, 1000000000)) return null;
  const p = PHASES[s.phase - 1];
  const cyclePos = s.tick % p.riftCycleTicks;
  const open = cyclePos < p.riftOpenTicks;
  const quadrant = Math.floor(s.tick / p.riftCycleTicks) % 4;
  const safeCenters = [[60, 0], [0, 60], [-60, 0], [0, -60]];
  return Object.freeze({
    phase: s.phase,
    tick: s.tick,
    riftOpen: open,
    cyclePos,
    ticksUntilToggle: open ? p.riftOpenTicks - cyclePos : p.riftCycleTicks - cyclePos,
    safeZone: Object.freeze({ x: safeCenters[quadrant][0], y: safeCenters[quadrant][1], radius: 18 }),
  });
}

function dist(x1, y1, x2, y2) {
  return Math.hypot(x1 - x2, y1 - y2);
}

// 위치 판정: 장판(기둥 원/균열 선/붕괴 고리/베기 원뿔) vs 안전지대.
export function evaluatePosition(input) {
  const s = snapshotObject(input, ['phase', 'tick', 'x', 'y'], ['phase', 'tick', 'x', 'y']);
  if (!s) return fail('invalid_input');
  if (!isBoundedInt(s.phase, 1, 4) || !isBoundedInt(s.tick, 0, 1000000000)) return fail('invalid_phase_tick');
  if (!isBoundedNumber(s.x, -1000, 1000) || !isBoundedNumber(s.y, -1000, 1000)) return fail('invalid_position');
  const state = getRiftState({ phase: s.phase, tick: s.tick });
  const r = Math.hypot(s.x, s.y);
  if (r > ARENA_RADIUS) {
    return Object.freeze({ ok: true, inArena: false, safe: false, inHazard: false, hazards: Object.freeze([]), riftOpen: state.riftOpen });
  }
  const hazards = [];
  const ids = PHASES[s.phase - 1].patternIds;
  if (ids.includes('rift_pillars') && state.riftOpen) {
    for (let i = 0; i < 4; i += 1) {
      const a = (Math.PI / 2) * i + (s.tick % 4) * (Math.PI / 8);
      if (dist(s.x, s.y, 55 * Math.cos(a), 55 * Math.sin(a)) <= 14) hazards.push('rift_pillars');
    }
  }
  if (ids.includes('dimension_rifts') && state.riftOpen) {
    // 십자 균열선: |x|<=8 또는 |y|<=8 (tick 사분면마다 축 회전)
    const rot = Math.floor(s.tick / PHASES[s.phase - 1].riftCycleTicks) % 2;
    const u = rot === 0 ? s.x : (s.x + s.y) / Math.SQRT2;
    const v = rot === 0 ? s.y : (s.x - s.y) / Math.SQRT2;
    if (Math.abs(u) <= 8 || Math.abs(v) <= 8) hazards.push('dimension_rifts');
  }
  if (ids.includes('collapsing_ring')) {
    if (r >= 35 && r <= 80) hazards.push('collapsing_ring');
  }
  if (ids.includes('void_slash')) {
    // 보스는 원점, 베기는 +x 방향 원뿔(반각 35도, 사거리 60)
    if (r > 0 && r <= 60) {
      const angleDeg = Math.abs((Math.atan2(s.y, s.x) * 180) / Math.PI);
      if (angleDeg <= 35) hazards.push('void_slash');
    }
  }
  const inSafeZone = dist(s.x, s.y, state.safeZone.x, state.safeZone.y) <= state.safeZone.radius;
  const unique = [...new Set(hazards)];
  return Object.freeze({
    ok: true,
    inArena: true,
    riftOpen: state.riftOpen,
    inSafeZone,
    hazards: Object.freeze(unique),
    inHazard: unique.length > 0 && !inSafeZone,
    safe: inSafeZone || unique.length === 0,
  });
}

// ---------- 격노 ----------
export function planEnrage(input) {
  const s = snapshotObject(
    input, ['elapsedSeconds', 'currentHp', 'maxHp'], ['elapsedSeconds', 'currentHp', 'maxHp'],
  );
  if (!s) return fail('invalid_input');
  if (!isBoundedInt(s.elapsedSeconds, 0, 100000)) return fail('invalid_elapsed');
  const phase = getPhaseForHp({ currentHp: s.currentHp, maxHp: s.maxHp });
  if (!phase) return fail('invalid_hp');
  const enraged = !phase.defeated && s.elapsedSeconds >= ENRAGE_SECONDS;
  return Object.freeze({
    ok: true,
    enraged,
    warning: !phase.defeated && !enraged && s.elapsedSeconds >= ENRAGE_WARNING_SECONDS,
    defeated: phase.defeated,
    damageMultiplier: enraged ? 2 : 1,
    secondsUntilEnrage: Math.max(0, ENRAGE_SECONDS - s.elapsedSeconds),
    // 격노 전에 처치하면 격노 없이 격파 가능함을 명시
    defeatableWithoutEnrage: true,
  });
}

// ---------- 클리어 계획 ----------
// 정본 기록을 "요구"만 하고 생성하지 않는다(grantsRecord:null).
// 고정 영수증 멱등: 이미 장부에 있으면 중복 보상 0.
// 보상 전 장부 1000 상한·안전정수 선검사.
export function validateClearInput(input) {
  const s = snapshotObject(
    input,
    ['heroName', 'bossId', 'records', 'ledgerReceipts', 'walletGold'],
    ['heroName', 'bossId', 'records', 'ledgerReceipts', 'walletGold'],
  );
  if (!s) return Object.freeze({ ok: false, reason: 'invalid_input' });
  if (!isKoreanName(s.heroName)) return Object.freeze({ ok: false, reason: 'invalid_hero_name' });
  if (s.bossId !== BOSS_IDENTITY.canonicalBossId) {
    return Object.freeze({ ok: false, reason: 'non_canonical_boss_id' });
  }
  const records = snapshotStringArray(s.records, LEDGER_LIMIT);
  if (records === null) return Object.freeze({ ok: false, reason: 'invalid_records' });
  const ledger = snapshotStringArray(s.ledgerReceipts, LEDGER_LIMIT);
  if (ledger === null) return Object.freeze({ ok: false, reason: 'invalid_ledger' });
  if (!Number.isSafeInteger(s.walletGold) || s.walletGold < 0) {
    return Object.freeze({ ok: false, reason: 'invalid_wallet' });
  }
  if (!Number.isSafeInteger(s.walletGold + CLEAR_REWARD.gold)) {
    return Object.freeze({ ok: false, reason: 'reward_overflow' });
  }
  return Object.freeze({ ok: true, records, ledger, walletGold: s.walletGold, heroName: s.heroName });
}

export function planClear(input) {
  const v = validateClearInput(input);
  if (!v.ok) return fail(v.reason);
  const hasCanonical = v.records.includes(BOSS_IDENTITY.canonicalRecord);
  const aliasOnly = !hasCanonical
    && v.records.some((r) => BOSS_IDENTITY.aliasRecords.includes(r));
  const base = {
    canonicalBossId: BOSS_IDENTITY.canonicalBossId,
    displayName: BOSS_IDENTITY.displayName,
    requiresRecord: BOSS_IDENTITY.canonicalRecord,
    grantsRecord: null, // 기록 생성 안 함
    receiptId: CLEAR_RECEIPT_ID,
  };
  if (!hasCanonical) {
    return Object.freeze({
      ok: true, status: 'record_required', aliasOnly,
      rewardGold: 0, rewardItemIds: Object.freeze([]), ...base,
    });
  }
  if (v.ledger.includes(CLEAR_RECEIPT_ID)) {
    return Object.freeze({
      ok: true, status: 'already_claimed', aliasOnly: false,
      rewardGold: 0, rewardItemIds: Object.freeze([]), ...base,
    });
  }
  if (v.ledger.length >= LEDGER_LIMIT) {
    // 장부 1000 상한 선검사: 새 영수증을 넣을 수 없으면 보상 계획 거부
    return fail('ledger_full');
  }
  return Object.freeze({
    ok: true, status: 'claimable', aliasOnly: false,
    rewardGold: CLEAR_REWARD.gold,
    rewardItemIds: CLEAR_REWARD.itemIds,
    walletGoldAfter: v.walletGold + CLEAR_REWARD.gold,
    ...base,
  });
}
