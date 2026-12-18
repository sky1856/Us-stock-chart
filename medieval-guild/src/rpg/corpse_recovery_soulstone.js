// 《잿빛 길드: 심연의 상인》 디아블로 블록 X — 시체 회수(Corpse Run) / 영혼석 (MUSE)
// 배정 7844057553, DOT 조건 7844069448.
//
// 규칙: DOM 없음, Math.random 없음, 순수 함수(입력 무변경).
//   - 성공 시 새 상태를 반환하고, 거부 시 { ok:false, reason, state: 원본 그대로 }를 반환한다.
//   - 오염된 상태/입력은 예외 없이 거부하고 원본을 보존한다(create만 잘못된 초기값에 throw).
//
// 원자성(DOT 조건):
//   1) 사망 패널티 차감 + 시체 생성은 applyDeath 한 번의 전이로만 일어난다.
//      검증이 하나라도 실패하면 패널티도 시체도 생기지 않는다(부분 저장 없음).
//   2) 시체 회수 표시 + 경험치/은화/장비 보상 지급은 recoverCorpse 한 번의 전이로만 일어난다.
//   3) 영혼석 정화 표시 + 보상 지급은 purifySoulstone 한 번의 전이로만 일어난다.
//   호출자는 반환된 상태를 통째로 저장해야 하며, 패널티/보상 기록을 별도 원장에 복제하면 안 된다.
//   이 모듈의 player(exp/silverCents/silverRemainder)가 사망·회수·정화에 관한 단일 기록이다.
//
// 멱등/재지급 금지:
//   - 같은 deathId/recoveryId/purifyId/이벤트 ID의 동일 페이로드 재전송(재접속·재로드 포함)은
//     duplicate:true로 성공하되 상태를 바꾸지 않는다. 같은 ID에 다른 페이로드는 *_conflict로 거부한다.
//   - 이미 회수한 시체에 새 recoveryId, 이미 정화한 영혼석에 새 purifyId는 거부하고 재지급하지 않는다.
//   - 액트당 영혼석은 1개만 봉인할 수 있어 같은 액트 보스 재처치로 보상을 복제할 수 없다.
//
// 경험치 음수/복제 차단:
//   - 패널티는 현재 레벨 구간 진행도(exp - levelFloorExp)의 비율만 차감하므로
//     exp는 levelFloorExp 아래로 내려가지 않고 음수가 될 수 없다(레벨 하락 없음).
//   - 회수량은 사망 시점에 시체에 기록된 expRecoverable(<= expLost)만 지급하며 한 번만 지급한다.
//   - 미회수 시체에 든 장비는 다른 시체에 다시 떨어뜨릴 수 없다(장비 복제 차단).
//
// 소수 은화(DOT 보완 7845274622):
//   - 실제 장부 잔액은 센트 미만 소수(예: 287.2089609)를 가질 수 있다. 초기화에서 거부하지 않는다.
//   - 잔액은 BigInt 십진 파싱으로 정수 센트(silverCents, 1은화=100센트)와
//     센트 미만 나머지(silverRemainder, 정규 십진 문자열)로 나눠 보존한다.
//   - 사망 패널티·회수·정화 보상은 센트 단위로만 계산해 silverCents에 정확히 반영하고,
//     silverRemainder는 어떤 전이에서도 건드리지 않는다(소수 정밀도 그대로 유지).
//   - 음수/NaN/비유한/형식이 틀린 잔액, 센트가 안전정수 범위를 넘는 잔액은 거부한다.
//
// 패널티·보상 수치는 확정 밸런스가 아닌 별도 밸런스 가설(DEATH_PENALTY_BALANCE,
// SOULSTONE_REWARDS)로 분리했다(DOT 조건). applyDeath의 balance 옵션으로 교체할 수 있다.
//
// 상태 형태:
//   { version:1, lastTurn,
//     player:{ level, exp, levelFloorExp, silverCents, silverRemainder },
//     alive, location:{ kind:'town'|'field', act, zoneId|null },
//     corpses:{ [corpseId]:{ corpseId, deathId, act, zoneId, x, y, equipmentIds[],
//                             expLost, expRecoverable, silverLostCents, silverRecoverableCents,
//                             status:'unrecovered'|'recovered', createdTurn,
//                             recoveredTurn|null, recoveryId|null } },
//     deathIds:{ [deathId]: corpseId }, recoveryIds:{ [recoveryId]: corpseId },
//     soulstones:{ [soulstoneId]:{ soulstoneId, act, bossId, bossKillId,
//                                   status:'sealed'|'purified', reward:{exp,silverCents},
//                                   sealedTurn, purifiedTurn|null, purifyId|null } },
//     bossKillIds:{ [bossKillId]: soulstoneId }, purifyIds:{ [purifyId]: soulstoneId },
//     enterIds:{ [eventId]: fingerprint }, returnIds:{...}, respawnIds:{...} }

export const SILVER_CENTS_PER_SILVER = 100;
export const ACTS = Object.freeze([1, 2, 3, 4]);

// 밸런스 가설(미확정): 진행도 10%·소지 은화 10% 상실, 시체 회수 시 상실분의 75% 복구.
export const DEATH_PENALTY_BALANCE = Object.freeze({
  expLossRate: 0.10,
  silverLossRate: 0.10,
  expRecoveryRate: 0.75,
  silverRecoveryRate: 0.75,
});

// 밸런스 가설(미확정): 액트 보스 영혼석 정화 보상. silver는 소수 은화 표기.
export const SOULSTONE_REWARDS = Object.freeze({
  1: Object.freeze({ exp: 500, silver: 100 }),
  2: Object.freeze({ exp: 1200, silver: 250 }),
  3: Object.freeze({ exp: 2500, silver: 500 }),
  4: Object.freeze({ exp: 5000, silver: 1000 }),
});

// ---------- 내부 유틸 ----------

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}
function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
function isNonNegInt(v) {
  return Number.isSafeInteger(v) && v >= 0;
}
function isPosInt(v) {
  return Number.isSafeInteger(v) && v > 0;
}
function isAct(v) {
  return ACTS.includes(v);
}
function hasExactKeys(obj, keys) {
  const own = Object.keys(obj);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
}
function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}
function reject(state, reason, extra = {}) {
  return { ok: false, reason, state, ...extra };
}

// 소수 은화 -> 정수 센트. 소수점 2자리 초과/음수/비유한/안전정수 범위 초과는 null.
export function silverToCents(silver) {
  if (!isFiniteNumber(silver) || silver < 0) return null;
  const cents = Math.round(silver * SILVER_CENTS_PER_SILVER);
  if (!Number.isSafeInteger(cents)) return null;
  if (Math.abs(silver * SILVER_CENTS_PER_SILVER - cents) > 1e-6) return null;
  return cents;
}
export function centsToSilver(cents) {
  if (!isNonNegInt(cents)) return null;
  return cents / SILVER_CENTS_PER_SILVER;
}

// 센트 미만 나머지(silverRemainder)의 정규형: '0' 또는 0.00…꼴(끝자리 0 아님, 0.01 미만).
function isValidSilverRemainder(v) {
  return v === '0' || (typeof v === 'string' && /^0\.00\d*[1-9]$/.test(v));
}

// 숫자 입력의 지수 표기(1e-7 등)를 십진 문자열로 펼친다. String(number)는 최단 왕복 표기라
// 장부에 적힌 십진값(287.2089609)을 그대로 되돌려준다.
function expandExponential(text) {
  const m = /^(-?\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(text);
  if (!m) return text;
  const sign = m[1].startsWith('-') ? '-' : '';
  const digits = m[1].replace('-', '') + (m[2] || '');
  const point = m[1].replace('-', '').length + Number(m[3]);
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return sign + digits + '0'.repeat(point - digits.length);
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

// 실제 장부 잔액(숫자 또는 십진 문자열)을 BigInt 십진 연산으로 센트+나머지로 나눈다.
// 부동소수점 곱셈을 거치지 않으므로 소수 나머지가 정확히 보존된다. 잘못된 입력은 null.
export function parseSilverLedger(silver) {
  let text;
  if (typeof silver === 'number') {
    if (!Number.isFinite(silver) || silver < 0) return null;
    text = expandExponential(String(silver));
  } else if (typeof silver === 'string') {
    text = silver;
  } else return null;
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) return null;
  const frac = m[2] || '';
  const scaled = BigInt(m[1] + frac); // 잔액 * 10^frac.length
  let cents;
  let silverRemainder = '0';
  if (frac.length <= 2) {
    cents = scaled * 10n ** BigInt(2 - frac.length);
  } else {
    const subCentScale = 10n ** BigInt(frac.length - 2);
    cents = scaled / subCentScale;
    const rest = scaled % subCentScale;
    if (rest !== 0n) {
      const restDigits = rest.toString().padStart(frac.length - 2, '0');
      silverRemainder = `0.00${restDigits}`.replace(/0+$/, '');
    }
  }
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return { silverCents: Number(cents), silverRemainder };
}

// 센트+나머지를 정규 십진 문자열로 되돌린다(예: 28720, '0.0089609' -> '287.2089609').
export function formatSilverLedger(silverCents, silverRemainder) {
  if (!isNonNegInt(silverCents) || !isValidSilverRemainder(silverRemainder)) return null;
  const whole = (BigInt(silverCents) / 100n).toString();
  const centPart = (BigInt(silverCents) % 100n).toString().padStart(2, '0');
  if (silverRemainder === '0') {
    const trimmed = centPart.replace(/0+$/, '');
    return trimmed ? `${whole}.${trimmed}` : whole;
  }
  return `${whole}.${centPart}${silverRemainder.slice(4)}`;
}

// 비율(소수점 4자리까지)을 베이시스포인트 정수로 바꿔 정수 연산만으로 절삭한다.
function rateToBp(rate) {
  if (!isFiniteNumber(rate) || rate < 0 || rate > 1) return null;
  const bp = Math.round(rate * 10000);
  if (Math.abs(rate * 10000 - bp) > 1e-6) return null;
  return bp;
}
function applyRateFloor(amount, bp) {
  // amount*bp가 안전정수를 넘지 않도록 호출 전에 amount 상한을 검증한다.
  return Math.floor((amount * bp) / 10000);
}
const MAX_RATE_AMOUNT = Math.floor(Number.MAX_SAFE_INTEGER / 10000);

function parseBalance(balance) {
  const src = balance === undefined ? DEATH_PENALTY_BALANCE : balance;
  if (!isPlainObject(src)) return null;
  const keys = ['expLossRate', 'silverLossRate', 'expRecoveryRate', 'silverRecoveryRate'];
  if (!hasExactKeys(src, keys)) return null;
  const bp = {};
  for (const k of keys) {
    bp[k] = rateToBp(src[k]);
    if (bp[k] === null) return null;
  }
  return bp;
}

// ---------- 상태 생성/검증 ----------

export function createCorpseRecoveryState(options = {}) {
  if (!isPlainObject(options)) throw new TypeError('invalid options');
  const {
    level = 1, exp = 0, levelFloorExp = 0, silver = 0,
    locationKind = 'town', act = 1, zoneId = null,
  } = options;
  const ledger = parseSilverLedger(silver);
  const valid = isPosInt(level) && isNonNegInt(exp) && isNonNegInt(levelFloorExp)
    && levelFloorExp <= exp && ledger !== null && isAct(act)
    && ((locationKind === 'town' && zoneId === null)
      || (locationKind === 'field' && isNonEmptyString(zoneId)));
  if (!valid) throw new RangeError('invalid initial corpse recovery state');
  return {
    version: 1,
    lastTurn: 0,
    player: { level, exp, levelFloorExp, ...ledger },
    alive: true,
    location: { kind: locationKind, act, zoneId },
    corpses: {},
    deathIds: {},
    recoveryIds: {},
    soulstones: {},
    bossKillIds: {},
    purifyIds: {},
    enterIds: {},
    returnIds: {},
    respawnIds: {},
  };
}

const STATE_KEYS = ['version', 'lastTurn', 'player', 'alive', 'location', 'corpses',
  'deathIds', 'recoveryIds', 'soulstones', 'bossKillIds', 'purifyIds',
  'enterIds', 'returnIds', 'respawnIds'];
const CORPSE_KEYS = ['corpseId', 'deathId', 'act', 'zoneId', 'x', 'y', 'equipmentIds',
  'expLost', 'expRecoverable', 'silverLostCents', 'silverRecoverableCents',
  'status', 'createdTurn', 'recoveredTurn', 'recoveryId'];
const SOULSTONE_KEYS = ['soulstoneId', 'act', 'bossId', 'bossKillId', 'status',
  'reward', 'sealedTurn', 'purifiedTurn', 'purifyId'];

function corrupt(detail) {
  return { ok: false, reason: 'corrupt_state', detail };
}

export function validateCorpseRecoveryState(state) {
  if (!isPlainObject(state) || !hasExactKeys(state, STATE_KEYS)) return corrupt('shape');
  if (state.version !== 1 || !isNonNegInt(state.lastTurn)) return corrupt('version');
  const p = state.player;
  if (!isPlainObject(p)
    || !hasExactKeys(p, ['level', 'exp', 'levelFloorExp', 'silverCents', 'silverRemainder'])) {
    return corrupt('player');
  }
  if (!isPosInt(p.level) || !isNonNegInt(p.exp) || !isNonNegInt(p.levelFloorExp)
    || p.levelFloorExp > p.exp || !isNonNegInt(p.silverCents)
    || !isValidSilverRemainder(p.silverRemainder)) return corrupt('player_values');
  if (typeof state.alive !== 'boolean') return corrupt('alive');
  const loc = state.location;
  if (!isPlainObject(loc) || !hasExactKeys(loc, ['kind', 'act', 'zoneId']) || !isAct(loc.act)) {
    return corrupt('location');
  }
  if (loc.kind === 'town') {
    if (loc.zoneId !== null) return corrupt('location_town');
  } else if (loc.kind === 'field') {
    if (!isNonEmptyString(loc.zoneId)) return corrupt('location_field');
  } else return corrupt('location_kind');
  if (!state.alive && loc.kind !== 'field') return corrupt('dead_not_in_field');

  for (const k of ['corpses', 'deathIds', 'recoveryIds', 'soulstones',
    'bossKillIds', 'purifyIds', 'enterIds', 'returnIds', 'respawnIds']) {
    if (!isPlainObject(state[k])) return corrupt(k);
  }
  for (const k of ['enterIds', 'returnIds', 'respawnIds']) {
    for (const [id, fp] of Object.entries(state[k])) {
      if (!isNonEmptyString(id) || !isNonEmptyString(fp)) return corrupt(`${k}_entry`);
    }
  }

  // 시체 원장: 사망/회수 ID와 1:1로 맞고, 회수량은 상실량을 넘을 수 없다.
  const unrecoveredEquipment = new Set();
  const corpseEntries = Object.entries(state.corpses);
  if (Object.keys(state.deathIds).length !== corpseEntries.length) return corrupt('death_count');
  for (const [corpseId, c] of corpseEntries) {
    if (!isPlainObject(c) || !hasExactKeys(c, CORPSE_KEYS)) return corrupt('corpse_shape');
    if (c.corpseId !== corpseId || !isNonEmptyString(c.deathId)
      || corpseId !== `corpse:${c.deathId}`) return corrupt('corpse_id');
    if (state.deathIds[c.deathId] !== corpseId) return corrupt('death_ledger');
    if (!isAct(c.act) || !isNonEmptyString(c.zoneId)
      || !isFiniteNumber(c.x) || !isFiniteNumber(c.y)) return corrupt('corpse_place');
    if (!Array.isArray(c.equipmentIds)
      || !c.equipmentIds.every(isNonEmptyString)
      || new Set(c.equipmentIds).size !== c.equipmentIds.length) return corrupt('corpse_equipment');
    if (!isNonNegInt(c.expLost) || !isNonNegInt(c.expRecoverable)
      || c.expRecoverable > c.expLost) return corrupt('corpse_exp');
    if (!isNonNegInt(c.silverLostCents) || !isNonNegInt(c.silverRecoverableCents)
      || c.silverRecoverableCents > c.silverLostCents) return corrupt('corpse_silver');
    if (!isNonNegInt(c.createdTurn) || c.createdTurn > state.lastTurn) return corrupt('corpse_turn');
    if (c.status === 'unrecovered') {
      if (c.recoveredTurn !== null || c.recoveryId !== null) return corrupt('corpse_unrecovered');
      for (const eq of c.equipmentIds) {
        if (unrecoveredEquipment.has(eq)) return corrupt('equipment_duplicated');
        unrecoveredEquipment.add(eq);
      }
    } else if (c.status === 'recovered') {
      if (!isNonNegInt(c.recoveredTurn) || c.recoveredTurn < c.createdTurn
        || c.recoveredTurn > state.lastTurn || !isNonEmptyString(c.recoveryId)) {
        return corrupt('corpse_recovered');
      }
      if (state.recoveryIds[c.recoveryId] !== corpseId) return corrupt('recovery_ledger');
    } else return corrupt('corpse_status');
  }
  for (const [recoveryId, corpseId] of Object.entries(state.recoveryIds)) {
    const c = state.corpses[corpseId];
    if (!c || c.status !== 'recovered' || c.recoveryId !== recoveryId) {
      return corrupt('recovery_ledger_reverse');
    }
  }

  // 영혼석 원장: 액트당 1개, 보상은 가설 표와 정확히 일치해야 한다(오염된 보상 차단).
  const seenActs = new Set();
  const stoneEntries = Object.entries(state.soulstones);
  if (Object.keys(state.bossKillIds).length !== stoneEntries.length) return corrupt('boss_kill_count');
  for (const [soulstoneId, s] of stoneEntries) {
    if (!isPlainObject(s) || !hasExactKeys(s, SOULSTONE_KEYS)) return corrupt('soulstone_shape');
    if (s.soulstoneId !== soulstoneId || !isNonEmptyString(soulstoneId)
      || !isAct(s.act) || seenActs.has(s.act)) return corrupt('soulstone_act');
    seenActs.add(s.act);
    if (!isNonEmptyString(s.bossId) || !isNonEmptyString(s.bossKillId)
      || state.bossKillIds[s.bossKillId] !== soulstoneId) return corrupt('soulstone_boss');
    const table = SOULSTONE_REWARDS[s.act];
    if (!isPlainObject(s.reward) || !hasExactKeys(s.reward, ['exp', 'silverCents'])
      || s.reward.exp !== table.exp
      || s.reward.silverCents !== silverToCents(table.silver)) return corrupt('soulstone_reward');
    if (!isNonNegInt(s.sealedTurn) || s.sealedTurn > state.lastTurn) return corrupt('soulstone_turn');
    if (s.status === 'sealed') {
      if (s.purifiedTurn !== null || s.purifyId !== null) return corrupt('soulstone_sealed');
    } else if (s.status === 'purified') {
      if (!isNonNegInt(s.purifiedTurn) || s.purifiedTurn < s.sealedTurn
        || s.purifiedTurn > state.lastTurn || !isNonEmptyString(s.purifyId)) {
        return corrupt('soulstone_purified');
      }
      if (state.purifyIds[s.purifyId] !== soulstoneId) return corrupt('purify_ledger');
    } else return corrupt('soulstone_status');
  }
  for (const [purifyId, soulstoneId] of Object.entries(state.purifyIds)) {
    const s = state.soulstones[soulstoneId];
    if (!s || s.status !== 'purified' || s.purifyId !== purifyId) {
      return corrupt('purify_ledger_reverse');
    }
  }
  return { ok: true };
}

function guardState(state) {
  return validateCorpseRecoveryState(state).ok;
}

// 새 이벤트의 turn은 단조 증가해야 한다(재접속 시 오래된 이벤트 재전송 차단).
// 동일 ID 동일 페이로드의 멱등 재전송은 이 검사 전에 처리한다.
function checkTurn(state, turn) {
  if (!isNonNegInt(turn)) return 'invalid_input';
  if (turn < state.lastTurn) return 'stale_turn';
  return null;
}

// ---------- 이동: 필드 진입 / 귀환 / 부활 ----------
// 귀환·부활은 시체를 지우거나 보상을 지급하지 않는다. 시체는 회수할 때까지 그 자리에 남는다.

function moveEvent(state, input, ledgerKey, apply) {
  if (!guardState(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input) || !isNonEmptyString(input.eventId)) {
    return reject(state, 'invalid_input');
  }
  const fingerprint = JSON.stringify(input.fingerprint);
  const seen = state[ledgerKey][input.eventId];
  if (seen !== undefined) {
    if (seen === fingerprint) return { ok: true, duplicate: true, state };
    return reject(state, 'event_id_conflict');
  }
  const turnError = checkTurn(state, input.turn);
  if (turnError) return reject(state, turnError);
  const pre = apply(null); // 사전 조건 검사: reason 문자열 또는 null
  if (pre) return reject(state, pre);
  const next = cloneState(state);
  apply(next);
  next[ledgerKey][input.eventId] = fingerprint;
  next.lastTurn = input.turn;
  if (!guardState(next)) return reject(state, 'corrupt_state');
  return { ok: true, duplicate: false, state: next };
}

export function enterField(state, input) {
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { eventId, act, zoneId, turn } = input;
  if (!isAct(act) || !isNonEmptyString(zoneId)) return reject(state, 'invalid_input');
  return moveEvent(state, { eventId, turn, fingerprint: { act, zoneId, turn } }, 'enterIds',
    (next) => {
      if (!next) return state.alive ? null : 'dead';
      next.location = { kind: 'field', act, zoneId };
      return null;
    });
}

export function returnToTown(state, input) {
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { eventId, turn } = input;
  return moveEvent(state, { eventId, turn, fingerprint: { turn } }, 'returnIds',
    (next) => {
      if (!next) {
        if (!state.alive) return 'dead';
        if (state.location.kind === 'town') return 'already_in_town';
        return null;
      }
      next.location = { kind: 'town', act: state.location.act, zoneId: null };
      return null;
    });
}

export function respawnInTown(state, input) {
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { eventId, turn } = input;
  return moveEvent(state, { eventId, turn, fingerprint: { turn } }, 'respawnIds',
    (next) => {
      if (!next) return state.alive ? 'not_dead' : null;
      next.alive = true;
      next.location = { kind: 'town', act: state.location.act, zoneId: null };
      return null;
    });
}

// 레벨업 동기화: level/levelFloorExp는 단조 증가만 허용한다(바닥을 낮춰 패널티 기준을 부풀리기 차단).
export function syncLevel(state, input) {
  if (!guardState(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { level, levelFloorExp } = input;
  if (!isPosInt(level) || !isNonNegInt(levelFloorExp)) return reject(state, 'invalid_input');
  if (level < state.player.level || levelFloorExp < state.player.levelFloorExp) {
    return reject(state, 'level_regression');
  }
  if (levelFloorExp > state.player.exp) return reject(state, 'floor_above_exp');
  const next = cloneState(state);
  next.player.level = level;
  next.player.levelFloorExp = levelFloorExp;
  if (!guardState(next)) return reject(state, 'corrupt_state');
  return { ok: true, state: next };
}

// ---------- 사망: 패널티 + 시체 생성 (원자) ----------

export function applyDeath(state, input, balance) {
  if (!guardState(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { deathId, act, zoneId, x, y, turn } = input;
  const equipmentIds = input.equipmentIds === undefined ? [] : input.equipmentIds;
  if (!isNonEmptyString(deathId) || !isAct(act) || !isNonEmptyString(zoneId)
    || !isFiniteNumber(x) || !isFiniteNumber(y)
    || !Array.isArray(equipmentIds) || !equipmentIds.every(isNonEmptyString)
    || new Set(equipmentIds).size !== equipmentIds.length) {
    return reject(state, 'invalid_input');
  }
  const sortedEquipment = [...equipmentIds].sort();

  // 멱등 재전송: 같은 deathId + 같은 페이로드면 패널티를 다시 차감하지 않는다.
  const existingCorpseId = state.deathIds[deathId];
  if (existingCorpseId !== undefined) {
    const c = state.corpses[existingCorpseId];
    const same = c.act === act && c.zoneId === zoneId && c.x === x && c.y === y
      && c.createdTurn === turn
      && JSON.stringify(c.equipmentIds) === JSON.stringify(sortedEquipment);
    if (same) return { ok: true, duplicate: true, state, corpse: { ...c } };
    return reject(state, 'death_id_conflict');
  }

  const bp = parseBalance(balance);
  if (bp === null) return reject(state, 'invalid_balance');
  const turnError = checkTurn(state, turn);
  if (turnError) return reject(state, turnError);
  if (!state.alive) return reject(state, 'already_dead');
  if (state.location.kind !== 'field'
    || state.location.act !== act || state.location.zoneId !== zoneId) {
    return reject(state, 'location_mismatch');
  }
  // 미회수 시체에 든 장비는 다시 떨어뜨릴 수 없다(복제 차단). 재사망해도 옛 시체는 그대로 남는다.
  const heldByCorpse = new Set();
  for (const c of Object.values(state.corpses)) {
    if (c.status === 'unrecovered') for (const eq of c.equipmentIds) heldByCorpse.add(eq);
  }
  if (sortedEquipment.some((eq) => heldByCorpse.has(eq))) {
    return reject(state, 'equipment_already_on_corpse');
  }

  const progress = state.player.exp - state.player.levelFloorExp;
  if (progress > MAX_RATE_AMOUNT || state.player.silverCents > MAX_RATE_AMOUNT) {
    return reject(state, 'amount_too_large');
  }
  const expLost = applyRateFloor(progress, bp.expLossRate);
  // 패널티는 센트 부분에만 계산한다. 센트 미만 나머지(silverRemainder)는 차감 대상이 아니다.
  const silverLostCents = applyRateFloor(state.player.silverCents, bp.silverLossRate);
  const expRecoverable = applyRateFloor(expLost, bp.expRecoveryRate);
  const silverRecoverableCents = applyRateFloor(silverLostCents, bp.silverRecoveryRate);

  // 여기서부터 한 번에 전이: 패널티 차감 + 시체 생성 + 사망 표시.
  const corpseId = `corpse:${deathId}`;
  const corpse = {
    corpseId, deathId, act, zoneId, x, y,
    equipmentIds: sortedEquipment,
    expLost, expRecoverable, silverLostCents, silverRecoverableCents,
    status: 'unrecovered', createdTurn: turn, recoveredTurn: null, recoveryId: null,
  };
  const next = cloneState(state);
  next.player.exp -= expLost; // progress 비율만 차감하므로 levelFloorExp 이상, 음수 불가
  next.player.silverCents -= silverLostCents; // 차감액(센트)만 반영, 나머지는 그대로
  next.alive = false;
  next.corpses[corpseId] = corpse;
  next.deathIds[deathId] = corpseId;
  next.lastTurn = turn;
  if (!guardState(next)) return reject(state, 'corrupt_state');
  return {
    ok: true, duplicate: false, state: next, corpse: { ...corpse },
    penalty: {
      expLost, expRecoverable,
      silverLost: centsToSilver(silverLostCents),
      silverRecoverable: centsToSilver(silverRecoverableCents),
    },
  };
}

// ---------- 시체 회수: 회수 표시 + 보상 (원자) ----------

export function recoverCorpse(state, input) {
  if (!guardState(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { corpseId, recoveryId, turn } = input;
  if (!isNonEmptyString(corpseId) || !isNonEmptyString(recoveryId)) {
    return reject(state, 'invalid_input');
  }

  // 멱등 재전송: 같은 recoveryId + 같은 시체 + 같은 turn이면 재지급하지 않는다.
  const seenCorpseId = state.recoveryIds[recoveryId];
  if (seenCorpseId !== undefined) {
    const c = state.corpses[seenCorpseId];
    if (seenCorpseId === corpseId && c.recoveredTurn === turn) {
      return { ok: true, duplicate: true, state, corpse: { ...c } };
    }
    return reject(state, 'recovery_id_conflict');
  }

  const turnError = checkTurn(state, turn);
  if (turnError) return reject(state, turnError);
  const corpse = state.corpses[corpseId];
  if (!corpse) return reject(state, 'corpse_not_found');
  if (corpse.status === 'recovered') return reject(state, 'already_recovered');
  if (!state.alive) return reject(state, 'dead');
  if (state.location.kind !== 'field'
    || state.location.act !== corpse.act || state.location.zoneId !== corpse.zoneId) {
    return reject(state, 'corpse_not_here');
  }
  if (state.player.exp + corpse.expRecoverable > Number.MAX_SAFE_INTEGER
    || state.player.silverCents + corpse.silverRecoverableCents > Number.MAX_SAFE_INTEGER) {
    return reject(state, 'amount_too_large');
  }

  // 한 번에 전이: 보상 지급 + 장비 반환 + 회수 표시 + 원장 기록.
  const next = cloneState(state);
  const target = next.corpses[corpseId];
  next.player.exp += target.expRecoverable;
  next.player.silverCents += target.silverRecoverableCents; // 회수액(센트)만 반영, 나머지는 그대로
  target.status = 'recovered';
  target.recoveredTurn = turn;
  target.recoveryId = recoveryId;
  next.recoveryIds[recoveryId] = corpseId;
  next.lastTurn = turn;
  if (!guardState(next)) return reject(state, 'corrupt_state');
  return {
    ok: true, duplicate: false, state: next, corpse: { ...target },
    reward: {
      exp: target.expRecoverable,
      silver: centsToSilver(target.silverRecoverableCents),
      equipmentIds: [...target.equipmentIds],
    },
  };
}

// ---------- 영혼석: 봉인 / 정화 보상 (원자) ----------

export function sealSoulstone(state, input) {
  if (!guardState(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { soulstoneId, act, bossId, bossKillId, turn } = input;
  if (!isNonEmptyString(soulstoneId) || !isAct(act)
    || !isNonEmptyString(bossId) || !isNonEmptyString(bossKillId)) {
    return reject(state, 'invalid_input');
  }

  const existing = state.soulstones[soulstoneId];
  if (existing) {
    const same = existing.act === act && existing.bossId === bossId
      && existing.bossKillId === bossKillId && existing.sealedTurn === turn;
    if (same) return { ok: true, duplicate: true, state, soulstone: { ...existing } };
    return reject(state, 'soulstone_id_conflict');
  }
  if (state.bossKillIds[bossKillId] !== undefined) return reject(state, 'boss_kill_conflict');

  const turnError = checkTurn(state, turn);
  if (turnError) return reject(state, turnError);
  if (!state.alive) return reject(state, 'dead');
  if (state.location.kind !== 'field' || state.location.act !== act) {
    return reject(state, 'location_mismatch');
  }
  // 액트당 1개: 같은 액트 보스를 다시 잡아도 두 번째 영혼석/보상은 만들 수 없다.
  if (Object.values(state.soulstones).some((s) => s.act === act)) {
    return reject(state, 'act_already_sealed');
  }

  const table = SOULSTONE_REWARDS[act];
  const soulstone = {
    soulstoneId, act, bossId, bossKillId, status: 'sealed',
    reward: { exp: table.exp, silverCents: silverToCents(table.silver) },
    sealedTurn: turn, purifiedTurn: null, purifyId: null,
  };
  const next = cloneState(state);
  next.soulstones[soulstoneId] = soulstone;
  next.bossKillIds[bossKillId] = soulstoneId;
  next.lastTurn = turn;
  if (!guardState(next)) return reject(state, 'corrupt_state');
  return { ok: true, duplicate: false, state: next, soulstone: { ...soulstone } };
}

export function purifySoulstone(state, input) {
  if (!guardState(state)) return reject(state, 'corrupt_state');
  if (!isPlainObject(input)) return reject(state, 'invalid_input');
  const { soulstoneId, purifyId, turn } = input;
  if (!isNonEmptyString(soulstoneId) || !isNonEmptyString(purifyId)) {
    return reject(state, 'invalid_input');
  }

  const seenStoneId = state.purifyIds[purifyId];
  if (seenStoneId !== undefined) {
    const s = state.soulstones[seenStoneId];
    if (seenStoneId === soulstoneId && s.purifiedTurn === turn) {
      return { ok: true, duplicate: true, state, soulstone: { ...s } };
    }
    return reject(state, 'purify_id_conflict');
  }

  const turnError = checkTurn(state, turn);
  if (turnError) return reject(state, turnError);
  const stone = state.soulstones[soulstoneId];
  if (!stone) return reject(state, 'soulstone_not_found');
  if (stone.status === 'purified') return reject(state, 'already_purified');
  if (!state.alive) return reject(state, 'dead');
  if (state.location.kind !== 'town') return reject(state, 'not_in_town');
  if (state.player.exp + stone.reward.exp > Number.MAX_SAFE_INTEGER
    || state.player.silverCents + stone.reward.silverCents > Number.MAX_SAFE_INTEGER) {
    return reject(state, 'amount_too_large');
  }

  // 한 번에 전이: 정화 표시 + 보상 지급 + 원장 기록.
  const next = cloneState(state);
  const target = next.soulstones[soulstoneId];
  next.player.exp += target.reward.exp;
  next.player.silverCents += target.reward.silverCents; // 보상(센트)만 반영, 나머지는 그대로
  target.status = 'purified';
  target.purifiedTurn = turn;
  target.purifyId = purifyId;
  next.purifyIds[purifyId] = soulstoneId;
  next.lastTurn = turn;
  if (!guardState(next)) return reject(state, 'corrupt_state');
  return {
    ok: true, duplicate: false, state: next, soulstone: { ...target },
    reward: { exp: target.reward.exp, silver: centsToSilver(target.reward.silverCents) },
  };
}

// ---------- 조회 / 재접속(직렬화) ----------
// 조회와 재접속(불러오기)만으로는 진행도나 보상이 지급되지 않는다.

export function getCorpseRecoverySummary(state) {
  if (!guardState(state)) return { ok: false, reason: 'corrupt_state' };
  const unrecovered = Object.values(state.corpses)
    .filter((c) => c.status === 'unrecovered')
    .map((c) => ({
      corpseId: c.corpseId, act: c.act, zoneId: c.zoneId, x: c.x, y: c.y,
      equipmentIds: [...c.equipmentIds],
      expRecoverable: c.expRecoverable,
      silverRecoverable: centsToSilver(c.silverRecoverableCents),
    }));
  return {
    ok: true,
    alive: state.alive,
    location: { ...state.location },
    player: {
      level: state.player.level,
      exp: state.player.exp,
      levelFloorExp: state.player.levelFloorExp,
      // silver는 기존 숫자 표기, silverExact는 소수 나머지를 뭉개지 않는 정규 십진 문자열.
      silver: Number(formatSilverLedger(state.player.silverCents, state.player.silverRemainder)),
      silverExact: formatSilverLedger(state.player.silverCents, state.player.silverRemainder),
      silverCents: state.player.silverCents,
      silverRemainder: state.player.silverRemainder,
    },
    unrecoveredCorpses: unrecovered,
    soulstones: Object.values(state.soulstones).map((s) => ({
      soulstoneId: s.soulstoneId, act: s.act, status: s.status,
    })),
  };
}

export function exportCorpseRecoveryState(state) {
  if (!guardState(state)) return { ok: false, reason: 'corrupt_state', json: null };
  return { ok: true, json: JSON.stringify(state) };
}

export function importCorpseRecoveryState(json) {
  let parsed = json;
  if (typeof json === 'string') {
    try { parsed = JSON.parse(json); } catch { return { ok: false, reason: 'corrupt_state', state: null }; }
  }
  if (!guardState(parsed)) return { ok: false, reason: 'corrupt_state', state: null };
  // 원본 객체와 분리된 복사본을 돌려준다(불러온 뒤 외부 변형이 원장에 닿지 않게).
  return { ok: true, state: cloneState(parsed) };
}

export default {
  SILVER_CENTS_PER_SILVER, ACTS, DEATH_PENALTY_BALANCE, SOULSTONE_REWARDS,
  silverToCents, centsToSilver, parseSilverLedger, formatSilverLedger,
  createCorpseRecoveryState, validateCorpseRecoveryState,
  enterField, returnToTown, respawnInTown, syncLevel,
  applyDeath, recoverCorpse, sealSoulstone, purifySoulstone,
  getCorpseRecoverySummary, exportCorpseRecoveryState, importCorpseRecoveryState,
};
