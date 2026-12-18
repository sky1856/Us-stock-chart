// AA1 — PvP Arena Shadow Duel (independent module for 《다크 솔트》)
//
// 명예의 전당 · AI 유저 스냅샷 상대 1:1 비동기 그림자 결투의 결정론 시뮬레이션,
// 시즌 레이팅(Elo/티어) · 연승 보너스 · 주간 명예 보상 멱등 관리를 담당하는
// 순수 엔진이다. 기존 본편 결투장 규칙을 복제하지 않은 독립 모듈이며,
// 호스트 연결 방식은 아래 descriptor 에 명시한다.
//
// 공통 규칙:
// - 순수 ES module. DOM 이나 브라우저 전역을 참조하지 않는다.
// - 내장 난수를 쓰지 않는다. RNG 는 함수 또는 { next() } 로 주입받으며,
//   무효 RNG(누락/예외/범위 밖 반환)는 원자적으로 거부하고 대체 지급·대체
//   난수를 만들지 않는다.
// - 입력은 변경하지 않는다. 오염 입력(프로토타입 오염 키, 순환 참조,
//   getter 예외, 비유한 수치 등)은 예외 없이 { ok:false } 로 거부한다.
// - 상태는 JSON 직렬화 가능하다. 재전송/JSON 재로드 후에도 멱등하다.
// - 같은 ID 에 다른 payload 가 오면 충돌로 거부한다.
// - "__proto__" 같은 ID 값도 안전하다(내부 저장은 배열 기반, 객체 키로
//   사용자 ID 를 쓰지 않는다).
// - 소수 은화는 완전 보존한다(반올림 금지). 정수 표시는 표시 헬퍼만 한다.
// - 아래 모든 수치는 테스트 가설(hypothesis)이며 밸런스 확정값이 아니다.

export const PVP_ARENA_DUEL_DESCRIPTOR = Object.freeze({
  moduleId: 'aa1-pvp-arena-duel',
  version: 1,
  standalone: true,
  // 호스트(본편)와의 연결 계약. 본편 결투장 규칙을 복제·호출하지 않는다.
  connection: Object.freeze({
    hostProvides: Object.freeze([
      'seasonId string chosen by host season calendar',
      'registered challenger combat stats (registerPlayer)',
      'AI user snapshots captured by host (registerSnapshot)',
      'injected RNG: function () => [0,1) or { next() => [0,1) }',
      'persistence of the JSON-serializable state returned by this module',
    ]),
    hostReceives: Object.freeze([
      'deterministic duel result + round log (submitDuel / simulateShadowDuel)',
      'updated season rating, streak and honor silver inside returned state',
      'hall-of-fame ranking entries (getHallOfFame)',
      'weekly honor reward claim records (claimWeeklyHonorReward)',
    ]),
    hostMustNot: Object.freeze([
      'apply rating/streak/reward deltas itself (this module already applied them once)',
      'mutate the returned state in place before persisting it',
      'treat a duplicate:true response as a new payout',
    ]),
    shadowSemantics:
      'The defender is a frozen AI user snapshot. Only the challenger season ' +
      'rating, streak and honor silver change; the snapshot and its owner are untouched.',
  }),
  numbersAreTestHypotheses: true,
});

export const PVP_ARENA_DUEL_HYPOTHESIS = Object.freeze({
  initialRating: 1000,
  eloK: 32,
  eloScale: 400,
  maxRounds: 30,
  defenseMitigation: 0.5, // damage = max(1, attack - defense * 0.5) * variance
  varianceMin: 0.9,
  varianceSpan: 0.2, // variance = 0.9 + 0.2 * rng()
  critMultiplier: 1.5,
  minDamage: 1,
  honorSilver: Object.freeze({ win: 10, draw: 3, loss: 1 }),
  // 연승 보너스: 승리로 streak 가 s(>=2) 가 되면 min(s-1, cap) * perStep 은화.
  streakBonusPerStep: 2.5,
  streakBonusCapSteps: 5,
  tiers: Object.freeze([
    Object.freeze({ tier: 'master', minRating: 1900, weeklyHonorSilver: 120.75 }),
    Object.freeze({ tier: 'diamond', minRating: 1700, weeklyHonorSilver: 80.25 }),
    Object.freeze({ tier: 'platinum', minRating: 1500, weeklyHonorSilver: 55.5 }),
    Object.freeze({ tier: 'gold', minRating: 1300, weeklyHonorSilver: 35.75 }),
    Object.freeze({ tier: 'silver', minRating: 1100, weeklyHonorSilver: 20.5 }),
    Object.freeze({ tier: 'bronze', minRating: -Infinity, weeklyHonorSilver: 10.25 }),
  ]),
});

const H = PVP_ARENA_DUEL_HYPOTHESIS;
const STATE_VERSION = 1;
const MAX_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 128;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// ---------------------------------------------------------------------------
// 내부 유틸 (전부 예외를 밖으로 내보내지 않는다)
// ---------------------------------------------------------------------------

function fail(code, message, extra) {
  return { ok: false, error: { code, message }, ...(extra || {}) };
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// 오염 검사: 프로토타입 오염 키, 순환 참조, 접근 시 예외를 던지는 getter,
// 함수/심볼/BigInt 등 JSON 으로 옮길 수 없는 값을 거부한다.
// 단, "__proto__" 가 ID *값* 인 경우는 허용한다(키가 아니므로 안전).
function scanClean(value, seen) {
  const type = typeof value;
  if (value === null || type === 'string' || type === 'boolean') return true;
  if (type === 'number') return Number.isFinite(value);
  if (type !== 'object') return false; // undefined/function/symbol/bigint
  if (seen.has(value)) return false; // 순환 참조
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        if (!scanClean(value[i], seen)) return false;
      }
      return true;
    }
    if (!isPlainRecord(value)) return false;
    for (const key of Object.keys(value)) {
      if (POLLUTED_KEYS.has(key)) return false;
      if (!scanClean(value[key], seen)) return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    seen.delete(value);
  }
}

function isClean(value) {
  try {
    return scanClean(value, new Set());
  } catch {
    return false;
  }
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function isValidId(value) {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= MAX_ID_LENGTH &&
    value.trim() === value &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

function isValidName(value) {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= MAX_NAME_LENGTH &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

function isFiniteIn(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isNonNegativeInt(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

// 전투 스탯 검증. 반환: 정규화된 스탯 객체 또는 null.
function readCombatStats(input) {
  if (!isPlainRecord(input)) return null;
  const { attack, defense, hp, speed, critChance } = input;
  if (!isFiniteIn(attack, 0, 1e9)) return null;
  if (!isFiniteIn(defense, 0, 1e9)) return null;
  if (!isFiniteIn(hp, Number.MIN_VALUE, 1e12) || hp <= 0) return null;
  if (!isFiniteIn(speed, 0, 1e9)) return null;
  const crit = critChance === undefined ? 0 : critChance;
  if (!isFiniteIn(crit, 0, 1)) return null;
  return { attack, defense, hp, speed, critChance: crit };
}

function readPlayerInput(input) {
  if (!isClean(input) || !isPlainRecord(input)) return null;
  if (!isValidId(input.playerId) || !isValidName(input.displayName)) return null;
  const stats = readCombatStats(input);
  if (!stats) return null;
  const rating = input.rating === undefined ? H.initialRating : input.rating;
  if (!isFiniteIn(rating, -1e6, 1e6)) return null;
  return {
    playerId: input.playerId,
    displayName: input.displayName,
    rating,
    ...stats,
  };
}

function readSnapshotInput(input) {
  if (!isClean(input) || !isPlainRecord(input)) return null;
  if (!isValidId(input.snapshotId) || !isValidId(input.ownerId)) return null;
  if (!isValidName(input.displayName)) return null;
  if (input.source !== undefined && input.source !== 'ai-snapshot') return null;
  if (input.capturedAt !== undefined && input.capturedAt !== null && !isValidName(input.capturedAt)) return null;
  const stats = readCombatStats(input);
  if (!stats) return null;
  const rating = input.rating === undefined ? H.initialRating : input.rating;
  if (!isFiniteIn(rating, -1e6, 1e6)) return null;
  return {
    snapshotId: input.snapshotId,
    ownerId: input.ownerId,
    displayName: input.displayName,
    source: 'ai-snapshot',
    capturedAt: input.capturedAt === undefined || input.capturedAt === null ? null : input.capturedAt,
    rating,
    ...stats,
  };
}

// 상태 검증. JSON 재로드된 상태도 동일 기준으로 검증한다.
function readState(state) {
  if (!isClean(state) || !isPlainRecord(state)) return null;
  if (state.version !== STATE_VERSION) return null;
  if (!isValidId(state.seasonId)) return null;
  if (!Array.isArray(state.players)) return null;
  if (!Array.isArray(state.snapshots)) return null;
  if (!Array.isArray(state.duels)) return null;
  if (!Array.isArray(state.weeklyClaims)) return null;

  const playerIds = new Set();
  for (const p of state.players) {
    if (!isPlainRecord(p) || !isValidId(p.playerId) || !isValidName(p.displayName)) return null;
    if (playerIds.has(p.playerId)) return null;
    playerIds.add(p.playerId);
    if (!readCombatStats(p)) return null;
    if (!isFiniteIn(p.rating, -1e6, 1e6)) return null;
    if (!isNonNegativeInt(p.wins) || !isNonNegativeInt(p.losses) || !isNonNegativeInt(p.draws)) return null;
    if (!isNonNegativeInt(p.streak) || !isNonNegativeInt(p.bestStreak)) return null;
    if (p.bestStreak < p.streak) return null;
    if (!isFiniteIn(p.honorSilver, 0, 1e15)) return null;
  }

  const snapshotIds = new Set();
  for (const s of state.snapshots) {
    const snap = readSnapshotInput(s);
    if (!snap || snapshotIds.has(s.snapshotId)) return null;
    snapshotIds.add(s.snapshotId);
  }

  const duelIds = new Set();
  for (const d of state.duels) {
    if (!isPlainRecord(d) || !isValidId(d.duelId)) return null;
    if (duelIds.has(d.duelId)) return null;
    duelIds.add(d.duelId);
    if (typeof d.fingerprint !== 'string' || d.fingerprint.length === 0) return null;
    if (!isValidId(d.challengerId) || !isValidId(d.snapshotId) || !isValidId(d.seasonId)) return null;
    if (!['win', 'loss', 'draw'].includes(d.outcome)) return null;
    if (!isFiniteIn(d.ratingDelta, -1e6, 1e6)) return null;
    if (!isFiniteIn(d.honorSilver, 0, 1e15)) return null;
    if (!isNonNegativeInt(d.streakAfter)) return null;
    if (!Array.isArray(d.log)) return null;
  }

  const claimKeys = new Set();
  const claimIds = new Set();
  for (const c of state.weeklyClaims) {
    if (!isPlainRecord(c)) return null;
    if (!isValidId(c.seasonId) || !isValidId(c.playerId)) return null;
    if (typeof c.weekId !== 'string' || c.weekId.length === 0 || c.weekId.length > MAX_ID_LENGTH) return null;
    if (c.claimId !== null && !isValidId(c.claimId)) return null;
    if (typeof c.fingerprint !== 'string' || c.fingerprint.length === 0) return null;
    if (!isFiniteIn(c.amountSilver, 0, 1e15)) return null;
    if (typeof c.tier !== 'string' || c.tier.length === 0) return null;
    const key = JSON.stringify([c.seasonId, c.weekId, c.playerId]);
    if (claimKeys.has(key)) return null;
    claimKeys.add(key);
    if (c.claimId !== null) {
      if (claimIds.has(c.claimId)) return null;
      claimIds.add(c.claimId);
    }
  }

  return cloneJson(state);
}

// 변경 계열 함수의 공통 진입: 유효한 상태면 복제본을, 아니면 null.
function openState(state) {
  try {
    return readState(state);
  } catch {
    return null;
  }
}

function fingerprintOf(payload) {
  // payload 는 고정 순서로 구성한 평면 객체이므로 JSON 문자열이 정규형이다.
  return JSON.stringify(payload);
}

// RNG 주입 검증. 유효하면 () => number 래퍼, 아니면 null.
// 반환값 범위 검사는 호출 시점에 하며, 무효하면 시뮬레이션 전체를 거부한다.
function readRng(rng) {
  try {
    if (typeof rng === 'function') {
      return () => rng();
    }
    if (rng !== null && typeof rng === 'object' && typeof rng.next === 'function') {
      return () => rng.next();
    }
    return null;
  } catch {
    return null;
  }
}

function drawRng(draw) {
  let value;
  try {
    value = draw();
  } catch {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
    return null;
  }
  return value;
}

// ---------------------------------------------------------------------------
// 공개 API
// ---------------------------------------------------------------------------

export function createPvpArenaState(input) {
  try {
    if (!isClean(input) || !isPlainRecord(input) || !isValidId(input.seasonId)) {
      return fail('invalid-input', 'seasonId must be a non-empty string id');
    }
    return {
      ok: true,
      state: {
        version: STATE_VERSION,
        seasonId: input.seasonId,
        players: [],
        snapshots: [],
        duels: [],
        weeklyClaims: [],
      },
    };
  } catch {
    return fail('invalid-input', 'could not create state');
  }
}

export function serializePvpArenaState(state) {
  const clean = openState(state);
  if (!clean) return fail('invalid-state', 'state failed validation');
  return { ok: true, json: JSON.stringify(clean) };
}

export function parsePvpArenaState(json) {
  try {
    if (typeof json !== 'string' || json.length === 0) {
      return fail('invalid-input', 'json must be a non-empty string');
    }
    const parsed = JSON.parse(json);
    const clean = openState(parsed);
    if (!clean) return fail('invalid-state', 'parsed state failed validation');
    return { ok: true, state: clean };
  } catch {
    return fail('invalid-input', 'json could not be parsed');
  }
}

// 티어 판정. 무효 입력은 예외 없이 null.
export function getTier(rating) {
  try {
    if (typeof rating !== 'number' || !Number.isFinite(rating)) return null;
    for (const row of H.tiers) {
      if (rating >= row.minRating) {
        return { tier: row.tier, minRating: row.minRating, weeklyHonorSilver: row.weeklyHonorSilver };
      }
    }
    return null;
  } catch {
    return null;
  }
}

// Elo 기대 승률. 무효 입력은 null.
export function expectedScore(ratingA, ratingB) {
  try {
    if (!isFiniteIn(ratingA, -1e6, 1e6) || !isFiniteIn(ratingB, -1e6, 1e6)) return null;
    return 1 / (1 + 10 ** ((ratingB - ratingA) / H.eloScale));
  } catch {
    return null;
  }
}

// 표시 전용 정수 헬퍼. 내부 소수 은화는 건드리지 않는다.
export function formatSilverDisplay(amountSilver) {
  try {
    if (typeof amountSilver !== 'number' || !Number.isFinite(amountSilver) || amountSilver < 0) {
      return null;
    }
    return Math.floor(amountSilver);
  } catch {
    return null;
  }
}

export function registerPlayer(state, input) {
  const next = openState(state);
  if (!next) return fail('invalid-state', 'state failed validation', { state: null });
  try {
    const player = readPlayerInput(input);
    if (!player) return fail('invalid-input', 'player payload is invalid', { state: next });

    const existing = next.players.find((p) => p.playerId === player.playerId);
    if (existing) {
      // 등록 payload 지문과 비교: 같은 payload 재전송은 멱등, 다르면 충돌.
      const same =
        existing.registrationFingerprint === fingerprintOf(player);
      if (!same) {
        return fail('id-conflict', 'playerId already registered with a different payload', { state: next });
      }
      return { ok: true, duplicate: true, state: next, player: cloneJson(existing) };
    }

    const record = {
      ...player,
      wins: 0,
      losses: 0,
      draws: 0,
      streak: 0,
      bestStreak: 0,
      honorSilver: 0,
      registrationFingerprint: fingerprintOf(player),
    };
    next.players.push(record);
    return { ok: true, duplicate: false, state: next, player: cloneJson(record) };
  } catch {
    return fail('invalid-input', 'player registration rejected', { state: next });
  }
}

export function registerSnapshot(state, input) {
  const next = openState(state);
  if (!next) return fail('invalid-state', 'state failed validation', { state: null });
  try {
    const snapshot = readSnapshotInput(input);
    if (!snapshot) return fail('invalid-input', 'snapshot payload is invalid', { state: next });

    const existing = next.snapshots.find((s) => s.snapshotId === snapshot.snapshotId);
    if (existing) {
      if (existing.registrationFingerprint !== fingerprintOf(snapshot)) {
        return fail('id-conflict', 'snapshotId already registered with a different payload', { state: next });
      }
      return { ok: true, duplicate: true, state: next, snapshot: cloneJson(existing) };
    }

    const record = { ...snapshot, registrationFingerprint: fingerprintOf(snapshot) };
    next.snapshots.push(record);
    return { ok: true, duplicate: false, state: next, snapshot: cloneJson(record) };
  } catch {
    return fail('invalid-input', 'snapshot registration rejected', { state: next });
  }
}

// 결정론 그림자 결투 시뮬레이션(상태 없음).
// challenger: { id, attack, defense, hp, speed, critChance? }
// defenderSnapshot: { id 또는 snapshotId, attack, defense, hp, speed, critChance? }
// 선공: speed 높은 쪽, 동률이면 id 사전순으로 앞선 쪽.
// 공격마다 RNG 를 정확히 2회 소비한다(분산, 치명타 순서 고정).
export function simulateShadowDuel(input) {
  try {
    if (!isPlainRecord(input)) return fail('invalid-input', 'input must be an object');
    const challengerIn = input.challenger;
    const defenderIn = input.defenderSnapshot;
    if (!isClean(challengerIn) || !isClean(defenderIn)) {
      return fail('invalid-input', 'combatant payload is polluted or invalid');
    }
    if (!isPlainRecord(challengerIn) || !isPlainRecord(defenderIn)) {
      return fail('invalid-input', 'combatants must be objects');
    }
    const challengerId = challengerIn.id !== undefined ? challengerIn.id : challengerIn.playerId;
    const defenderId =
      defenderIn.id !== undefined
        ? defenderIn.id
        : defenderIn.snapshotId !== undefined
          ? defenderIn.snapshotId
          : defenderIn.ownerId;
    if (!isValidId(challengerId) || !isValidId(defenderId)) {
      return fail('invalid-input', 'combatant ids are invalid');
    }
    const cStats = readCombatStats(challengerIn);
    const dStats = readCombatStats(defenderIn);
    if (!cStats || !dStats) return fail('invalid-input', 'combatant stats are invalid');

    const maxRounds = input.maxRounds === undefined ? H.maxRounds : input.maxRounds;
    if (!Number.isSafeInteger(maxRounds) || maxRounds < 1 || maxRounds > 1000) {
      return fail('invalid-input', 'maxRounds must be an integer in [1, 1000]');
    }

    const draw = readRng(input.rng);
    if (!draw) return fail('invalid-rng', 'rng must be a function or { next() }');

    const sides = {
      challenger: { id: challengerId, ...cStats, hpLeft: cStats.hp, damageDealt: 0 },
      defender: { id: defenderId, ...dStats, hpLeft: dStats.hp, damageDealt: 0 },
    };
    let first = 'challenger';
    if (dStats.speed > cStats.speed) first = 'defender';
    else if (dStats.speed === cStats.speed && defenderId < challengerId) first = 'defender';
    const order = first === 'challenger' ? ['challenger', 'defender'] : ['defender', 'challenger'];

    const log = [];
    let outcome = null;
    for (let round = 1; round <= maxRounds && outcome === null; round += 1) {
      for (const sideName of order) {
        const attacker = sides[sideName];
        const target = sides[sideName === 'challenger' ? 'defender' : 'challenger'];
        const varianceDraw = drawRng(draw);
        if (varianceDraw === null) return fail('invalid-rng', 'rng returned an invalid value');
        const critDraw = drawRng(draw);
        if (critDraw === null) return fail('invalid-rng', 'rng returned an invalid value');

        const variance = H.varianceMin + H.varianceSpan * varianceDraw;
        const crit = critDraw < attacker.critChance;
        const base = Math.max(H.minDamage, attacker.attack - target.defense * H.defenseMitigation);
        const damage = base * variance * (crit ? H.critMultiplier : 1);
        target.hpLeft -= damage;
        attacker.damageDealt += damage;
        log.push({
          round,
          attacker: sideName,
          attackerId: attacker.id,
          targetId: target.id,
          damage,
          crit,
          targetHpLeft: target.hpLeft,
        });
        if (target.hpLeft <= 0) {
          outcome = sideName === 'challenger' ? 'win' : 'loss';
          break;
        }
      }
    }
    if (outcome === null) {
      const cFrac = sides.challenger.hpLeft / cStats.hp;
      const dFrac = sides.defender.hpLeft / dStats.hp;
      outcome = cFrac > dFrac ? 'win' : cFrac < dFrac ? 'loss' : 'draw';
    }

    return {
      ok: true,
      outcome, // challenger 기준
      winnerId: outcome === 'win' ? challengerId : outcome === 'loss' ? defenderId : null,
      rounds: log.length === 0 ? 0 : log[log.length - 1].round,
      challengerHpLeft: sides.challenger.hpLeft,
      defenderHpLeft: sides.defender.hpLeft,
      challengerDamageDealt: sides.challenger.damageDealt,
      defenderDamageDealt: sides.defender.damageDealt,
      log,
    };
  } catch {
    return fail('invalid-input', 'simulation rejected');
  }
}

// 결투 제출: 시뮬레이션 + 레이팅/연승/명예 은화를 정확히 1회만 적용.
// 같은 duelId + 같은 payload 재제출은 저장된 결과를 duplicate 로 반환하고
// 레이팅·연승을 다시 바꾸지 않는다(RNG 도 소비하지 않는다).
// 같은 duelId + 다른 payload 는 충돌로 거부한다.
export function submitDuel(state, input) {
  const next = openState(state);
  if (!next) return fail('invalid-state', 'state failed validation', { state: null });
  try {
    if (!isPlainRecord(input)) return fail('invalid-input', 'input must be an object', { state: next });
    const { duelId, seasonId, challengerId, snapshotId } = input;
    if (!isValidId(duelId) || !isValidId(seasonId) || !isValidId(challengerId) || !isValidId(snapshotId)) {
      return fail('invalid-input', 'duel ids are invalid', { state: next });
    }
    const fingerprint = fingerprintOf({ duelId, seasonId, challengerId, snapshotId });

    const existing = next.duels.find((d) => d.duelId === duelId);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        return fail('id-conflict', 'duelId already submitted with a different payload', { state: next });
      }
      return { ok: true, duplicate: true, state: next, duel: cloneJson(existing) };
    }

    if (seasonId !== next.seasonId) {
      return fail('season-mismatch', 'duel season does not match state season', { state: next });
    }
    const challenger = next.players.find((p) => p.playerId === challengerId);
    if (!challenger) return fail('not-found', 'challenger is not registered', { state: next });
    const snapshot = next.snapshots.find((s) => s.snapshotId === snapshotId);
    if (!snapshot) return fail('not-found', 'snapshot is not registered', { state: next });
    if (snapshot.ownerId === challengerId) {
      return fail('invalid-input', 'challenger cannot duel their own snapshot', { state: next });
    }

    // RNG 검증·시뮬레이션을 상태 변경 전에 끝낸다(원자 거부).
    const sim = simulateShadowDuel({
      challenger: { id: challenger.playerId, ...readCombatStats(challenger) },
      defenderSnapshot: { id: snapshot.snapshotId, ...readCombatStats(snapshot) },
      rng: input.rng,
    });
    if (!sim.ok) return { ...sim, state: next };

    const score = sim.outcome === 'win' ? 1 : sim.outcome === 'draw' ? 0.5 : 0;
    const expected = expectedScore(challenger.rating, snapshot.rating);
    const ratingDelta = H.eloK * (score - expected);
    const ratingBefore = challenger.rating;
    const streakBefore = challenger.streak;
    const streakAfter = sim.outcome === 'win' ? streakBefore + 1 : 0;
    const streakBonusSilver =
      sim.outcome === 'win'
        ? Math.min(Math.max(streakAfter - 1, 0), H.streakBonusCapSteps) * H.streakBonusPerStep
        : 0;
    const baseHonorSilver = H.honorSilver[sim.outcome];
    const honorSilver = baseHonorSilver + streakBonusSilver;

    challenger.rating = ratingBefore + ratingDelta;
    challenger.streak = streakAfter;
    challenger.bestStreak = Math.max(challenger.bestStreak, streakAfter);
    if (sim.outcome === 'win') challenger.wins += 1;
    else if (sim.outcome === 'loss') challenger.losses += 1;
    else challenger.draws += 1;
    challenger.honorSilver += honorSilver;

    const record = {
      duelId,
      seasonId,
      challengerId,
      snapshotId,
      fingerprint,
      outcome: sim.outcome,
      winnerId: sim.winnerId,
      rounds: sim.rounds,
      ratingBefore,
      ratingAfter: challenger.rating,
      ratingDelta,
      expectedScore: expected,
      streakBefore,
      streakAfter,
      baseHonorSilver,
      streakBonusSilver,
      honorSilver,
      challengerHpLeft: sim.challengerHpLeft,
      defenderHpLeft: sim.defenderHpLeft,
      log: sim.log,
    };
    next.duels.push(record);
    return { ok: true, duplicate: false, state: next, duel: cloneJson(record) };
  } catch {
    return fail('invalid-input', 'duel submission rejected', { state: next });
  }
}

// 명예의 전당: 레이팅 내림차순, 동률이면 승리 수 내림차순, 그다음 playerId 오름차순.
export function getHallOfFame(state, input) {
  const clean = openState(state);
  if (!clean) return fail('invalid-state', 'state failed validation');
  try {
    let limit = clean.players.length;
    if (input !== undefined) {
      if (!isClean(input) || !isPlainRecord(input)) return fail('invalid-input', 'input must be an object');
      if (input.limit !== undefined) {
        if (!Number.isSafeInteger(input.limit) || input.limit < 0) {
          return fail('invalid-input', 'limit must be a non-negative integer');
        }
        limit = input.limit;
      }
    }
    const sorted = [...clean.players].sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0;
    });
    const entries = sorted.slice(0, limit).map((p, index) => ({
      rank: index + 1,
      playerId: p.playerId,
      displayName: p.displayName,
      rating: p.rating,
      tier: getTier(p.rating).tier,
      wins: p.wins,
      losses: p.losses,
      draws: p.draws,
      streak: p.streak,
      bestStreak: p.bestStreak,
      honorSilver: p.honorSilver,
    }));
    return { ok: true, seasonId: clean.seasonId, entries };
  } catch {
    return fail('invalid-input', 'hall of fame rejected');
  }
}

// 상대 스냅샷 추천: 자기 스냅샷 제외, 레이팅 차이가 가장 작은 순,
// 동률이면 snapshotId 오름차순(결정론, RNG 불필요).
export function pickSnapshotOpponent(state, input) {
  const clean = openState(state);
  if (!clean) return fail('invalid-state', 'state failed validation');
  try {
    if (!isClean(input) || !isPlainRecord(input) || !isValidId(input.playerId)) {
      return fail('invalid-input', 'playerId is invalid');
    }
    const player = clean.players.find((p) => p.playerId === input.playerId);
    if (!player) return fail('not-found', 'player is not registered');
    const candidates = clean.snapshots
      .filter((s) => s.ownerId !== input.playerId)
      .sort((a, b) => {
        const da = Math.abs(a.rating - player.rating);
        const db = Math.abs(b.rating - player.rating);
        if (da !== db) return da - db;
        return a.snapshotId < b.snapshotId ? -1 : a.snapshotId > b.snapshotId ? 1 : 0;
      });
    if (candidates.length === 0) return { ok: true, opponent: null };
    const { registrationFingerprint, ...opponent } = candidates[0];
    return { ok: true, opponent: cloneJson(opponent) };
  } catch {
    return fail('invalid-input', 'opponent pick rejected');
  }
}

export function getWeeklyHonorRewardPreview(state, input) {
  const clean = openState(state);
  if (!clean) return fail('invalid-state', 'state failed validation');
  try {
    if (!isClean(input) || !isPlainRecord(input) || !isValidId(input.playerId)) {
      return fail('invalid-input', 'playerId is invalid');
    }
    const player = clean.players.find((p) => p.playerId === input.playerId);
    if (!player) return fail('not-found', 'player is not registered');
    const tier = getTier(player.rating);
    return {
      ok: true,
      playerId: player.playerId,
      rating: player.rating,
      tier: tier.tier,
      amountSilver: tier.weeklyHonorSilver,
    };
  } catch {
    return fail('invalid-input', 'reward preview rejected');
  }
}

// 주간 명예 보상 청구: (seasonId, weekId, playerId) 당 정확히 1회만 지급.
// 같은 시즌 주차 재청구는 티어가 바뀌었어도 저장된 금액을 duplicate 로
// 반환하고 다시 지급하지 않는다. claimId 를 주면 같은 claimId 의 다른
// payload 는 충돌로 거부한다.
export function claimWeeklyHonorReward(state, input) {
  const next = openState(state);
  if (!next) return fail('invalid-state', 'state failed validation', { state: null });
  try {
    if (!isPlainRecord(input)) return fail('invalid-input', 'input must be an object', { state: next });
    const { seasonId, playerId } = input;
    if (!isValidId(seasonId) || !isValidId(playerId)) {
      return fail('invalid-input', 'claim ids are invalid', { state: next });
    }
    let weekId = null;
    if (typeof input.weekId === 'string' && isValidId(input.weekId)) weekId = input.weekId;
    else if (Number.isSafeInteger(input.weekId) && input.weekId >= 1) weekId = String(input.weekId);
    else return fail('invalid-input', 'weekId must be a string id or positive integer', { state: next });

    let claimId = null;
    if (input.claimId !== undefined) {
      if (!isValidId(input.claimId)) return fail('invalid-input', 'claimId is invalid', { state: next });
      claimId = input.claimId;
    }
    const fingerprint = fingerprintOf({ seasonId, weekId, playerId });

    if (claimId !== null) {
      const byClaimId = next.weeklyClaims.find((c) => c.claimId === claimId);
      if (byClaimId) {
        if (byClaimId.fingerprint !== fingerprint) {
          return fail('id-conflict', 'claimId already used with a different payload', { state: next });
        }
        return { ok: true, duplicate: true, state: next, claim: cloneJson(byClaimId) };
      }
    }
    const existing = next.weeklyClaims.find(
      (c) => c.seasonId === seasonId && c.weekId === weekId && c.playerId === playerId,
    );
    if (existing) {
      return { ok: true, duplicate: true, state: next, claim: cloneJson(existing) };
    }

    if (seasonId !== next.seasonId) {
      return fail('season-mismatch', 'claim season does not match state season', { state: next });
    }
    const player = next.players.find((p) => p.playerId === playerId);
    if (!player) return fail('not-found', 'player is not registered', { state: next });

    const tier = getTier(player.rating);
    const amountSilver = tier.weeklyHonorSilver;
    player.honorSilver += amountSilver;

    const record = {
      claimId,
      seasonId,
      weekId,
      playerId,
      fingerprint,
      tier: tier.tier,
      ratingAtClaim: player.rating,
      amountSilver,
      honorSilverAfter: player.honorSilver,
    };
    next.weeklyClaims.push(record);
    return { ok: true, duplicate: false, state: next, claim: cloneJson(record) };
  } catch {
    return fail('invalid-input', 'weekly reward claim rejected', { state: next });
  }
}
