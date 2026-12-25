// 《잿빛 길드: 심연의 상인》 — 블록16 투기장(PVP 아레나) 순수 모듈 (MUSE)
// 규칙: DOM 접근 없음, 전역 난수 없음(난수는 인자 rng만), 상태 저장 없음(입력 -> 반환).
// 3:3 라이벌 결투 시뮬레이션 + ELO/티어 + 연승 + 명예훈장.
// 닷 ACK 반영: 같은 결투 ID로는 등급(ELO)·훈장·명예점수를 한 번만 갱신한다(멱등).
// 결투 ID가 없거나 형식이 틀리면 적용을 거부하고 프로필을 바꾸지 않는다.
// 본체 조립 시 초코가 state 연결을 맡는다. 수치는 테스트 가설이며
// 닷 밸런스 기준표 확정 시 이 파일 안에서만 조정한다.

export const TEAM_SIZE = 3;
export const START_RATING = 1000;
export const RATING_MIN = 100;
export const RATING_MAX = 3000;
export const K_FACTOR = 32;
export const MAX_ROUNDS = 30;
export const CRIT_CHANCE = 0.1;
export const CRIT_MULTIPLIER = 1.5;
export const MATCHMAKING_WINDOW = 150;

// 티어: min 이상이면 해당 티어. 오름차순 고정.
export const TIERS = Object.freeze([
  { id: 'bronze', name: '청동', min: 0 },
  { id: 'silver', name: '은', min: 1100 },
  { id: 'gold', name: '금', min: 1300 },
  { id: 'platinum', name: '백금', min: 1500 },
  { id: 'diamond', name: '다이아', min: 1700 },
  { id: 'master', name: '잿빛 대가', min: 1900 },
]);

// 명예훈장 카탈로그. 한 번 획득하면 다시 지급되지 않는다(중복 차단).
// 판정은 applyDuelResult 내부 통계로만 하며, 여기에는 표시 정보만 둔다.
export const HONOR_MEDALS = Object.freeze([
  { id: 'first_win', name: '첫 승리', desc: '투기장에서 처음 승리한다.' },
  { id: 'streak_3', name: '삼연승', desc: '3연승을 달성한다.' },
  { id: 'streak_5', name: '오연승', desc: '5연승을 달성한다.' },
  { id: 'streak_10', name: '불패의 행진', desc: '10연승을 달성한다.' },
  { id: 'wins_10', name: '투기장의 단골', desc: '통산 10승을 달성한다.' },
  { id: 'wins_25', name: '투기장의 전설', desc: '통산 25승을 달성한다.' },
  { id: 'giant_slayer', name: '거인 사냥꾼', desc: '자신보다 등급 200 이상 높은 상대를 꺾는다.' },
  { id: 'flawless', name: '무결점 승리', desc: '아무도 쓰러지지 않고 승리한다.' },
  { id: 'last_standing', name: '최후의 한 명', desc: '동료 둘이 쓰러진 채로 승리한다.' },
  { id: 'golden_banner', name: '금빛 깃발', desc: '금 티어(등급 1300)에 도달한다.' },
]);

const MEDAL_IDS = new Set(HONOR_MEDALS.map((m) => m.id));

// 라이벌 길드 팀 카탈로그(3:3). rating은 ELO 상대 등급, members는 전투 스탯.
export const RIVAL_TEAMS = Object.freeze([
  {
    id: 'salt_rats', name: '소금 쥐떼', rating: 950,
    members: [
      { id: 'salt_rats_1', name: '쥐왕 브릭', hp: 110, atk: 16, def: 6, spd: 12 },
      { id: 'salt_rats_2', name: '칼잡이 노아', hp: 88, atk: 19, def: 4, spd: 16 },
      { id: 'salt_rats_3', name: '독침 리아', hp: 76, atk: 15, def: 3, spd: 18 },
    ],
  },
  {
    id: 'iron_oath', name: '철의 맹세단', rating: 1150,
    members: [
      { id: 'iron_oath_1', name: '방패 세드릭', hp: 160, atk: 14, def: 14, spd: 7 },
      { id: 'iron_oath_2', name: '창병 마라', hp: 104, atk: 20, def: 8, spd: 13 },
      { id: 'iron_oath_3', name: '전투사제 오웬', hp: 92, atk: 16, def: 7, spd: 10 },
    ],
  },
  {
    id: 'ember_court', name: '잿불 궁정', rating: 1400,
    members: [
      { id: 'ember_court_1', name: '화염기사 로웬', hp: 132, atk: 24, def: 10, spd: 14 },
      { id: 'ember_court_2', name: '재의 술사 이그니스', hp: 84, atk: 27, def: 5, spd: 12 },
      { id: 'ember_court_3', name: '그림자 시종 베일', hp: 96, atk: 22, def: 7, spd: 19 },
    ],
  },
  {
    id: 'abyss_champions', name: '심연의 챔피언', rating: 1750,
    members: [
      { id: 'abyss_champions_1', name: '심연기사 모르간', hp: 180, atk: 30, def: 15, spd: 13 },
      { id: 'abyss_champions_2', name: '공허술사 네리스', hp: 100, atk: 34, def: 7, spd: 15 },
      { id: 'abyss_champions_3', name: '처형인 카르', hp: 124, atk: 32, def: 10, spd: 17 },
    ],
  },
]);

// rng 이중 형식 지원: 함수형 rng()와 엔진 형식 { next() } 모두 [0,1) 추첨 1회.
// 그 외 형식/비유한 값은 0으로 취급하고, 범위 밖 값은 [0,1)로 클램프한다(결정론 유지).
function drawRng(rng) {
  let value;
  if (typeof rng === 'function') value = rng();
  else if (rng && typeof rng.next === 'function') value = rng.next();
  else return 0;
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value >= 1) return 0.999999999;
  return value;
}

function clampRating(rating) {
  const r = Number.isFinite(rating) ? Math.round(rating) : START_RATING;
  return Math.min(RATING_MAX, Math.max(RATING_MIN, r));
}

function nonNegInt(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function isValidDuelId(duelId) {
  return typeof duelId === 'string' && duelId.trim().length > 0;
}

// 등급 -> 티어. 비유한 등급은 시작 등급으로 취급한다.
export function tierForRating(rating) {
  const r = clampRating(rating);
  let current = TIERS[0];
  for (const tier of TIERS) {
    if (r >= tier.min) current = tier;
  }
  return { id: current.id, name: current.name, min: current.min };
}

// 다음 티어까지 남은 등급. 최고 티어면 null.
export function nextTier(rating) {
  const r = clampRating(rating);
  for (const tier of TIERS) {
    if (r < tier.min) {
      return { id: tier.id, name: tier.name, min: tier.min, remaining: tier.min - r };
    }
  }
  return null;
}

// ELO 기대 승률(0~1). 등급 차이가 클수록 0/1에 가까워진다.
export function expectedScore(rating, opponentRating) {
  const diff = clampRating(opponentRating) - clampRating(rating);
  return 1 / (1 + 10 ** (diff / 400));
}

const OUTCOME_SCORE = { win: 1, draw: 0.5, loss: 0 };

// ELO 등급 변화량(정수). 승/패는 최소 ±1을 보장하고, 무승부는 0이 될 수 있다.
// 잘못된 outcome은 null.
export function ratingDeltaFor(rating, opponentRating, outcome) {
  if (!Object.prototype.hasOwnProperty.call(OUTCOME_SCORE, outcome)) return null;
  const expected = expectedScore(rating, opponentRating);
  let delta = Math.round(K_FACTOR * (OUTCOME_SCORE[outcome] - expected));
  if (outcome === 'win' && delta < 1) delta = 1;
  if (outcome === 'loss' && delta > -1) delta = -1;
  return delta;
}

// 연승 보너스 명예점수: 연승 1당 +2, 최대 +20. 연승 0/음수는 0.
export function streakHonorBonus(streak) {
  return Math.min(nonNegInt(streak), 10) * 2;
}

// 결투 1회 명예점수. 승리 기본 10 + 연승 보너스, 무승부 5, 패배 2.
export function honorPointsFor(outcome, streakAfter) {
  if (outcome === 'win') return 10 + streakHonorBonus(streakAfter);
  if (outcome === 'draw') return 5;
  if (outcome === 'loss') return 2;
  return 0;
}

// 새 투기장 프로필. overrides는 sanitize를 거쳐 반영된다.
export function createArenaProfile(overrides = {}) {
  return sanitizeProfile(overrides);
}

// 프로필 정규화(복사본 반환, 입력 무변경).
// - rating: [RATING_MIN, RATING_MAX] 클램프, 비유한 값은 START_RATING
// - 승/패/무/연승/명예점수: 음이 아닌 정수
// - medals: 카탈로그에 있는 훈장만, 중복 제거
// - processedDuelIds: 비어 있지 않은 문자열만, 중복 제거(멱등 판정의 근거라 자르지 않는다)
export function sanitizeProfile(profile) {
  const src = profile && typeof profile === 'object' ? profile : {};
  const medals = [];
  if (Array.isArray(src.medals)) {
    for (const id of src.medals) {
      if (MEDAL_IDS.has(id) && !medals.includes(id)) medals.push(id);
    }
  }
  const processedDuelIds = [];
  if (Array.isArray(src.processedDuelIds)) {
    for (const id of src.processedDuelIds) {
      if (isValidDuelId(id) && !processedDuelIds.includes(id)) processedDuelIds.push(id);
    }
  }
  const streak = nonNegInt(src.streak);
  return {
    rating: clampRating(src.rating),
    wins: nonNegInt(src.wins),
    losses: nonNegInt(src.losses),
    draws: nonNegInt(src.draws),
    streak,
    bestStreak: Math.max(streak, nonNegInt(src.bestStreak)),
    honorPoints: nonNegInt(src.honorPoints),
    medals,
    processedDuelIds,
  };
}

// 팀 구성 검증: 정확히 3명, id 중복 없음, 스탯 양수.
// 반환: { ok, reason } — reason은 실패 시에만 의미가 있다.
export function validateTeam(team) {
  if (!Array.isArray(team) || team.length !== TEAM_SIZE) {
    return { ok: false, reason: 'team_size' };
  }
  const ids = new Set();
  for (const member of team) {
    if (!member || typeof member !== 'object' || !isValidDuelId(member.id)) {
      return { ok: false, reason: 'member_id' };
    }
    if (ids.has(member.id)) return { ok: false, reason: 'duplicate_member' };
    ids.add(member.id);
    for (const key of ['hp', 'atk', 'def', 'spd']) {
      if (!Number.isFinite(member[key]) || member[key] <= 0) {
        return { ok: false, reason: 'member_stats' };
      }
    }
  }
  return { ok: true, reason: null };
}

export function getRivalTeam(rivalId) {
  return RIVAL_TEAMS.find((t) => t.id === rivalId) || null;
}

// 등급 근처 라이벌 매칭: ±MATCHMAKING_WINDOW 안의 팀 중 rng로 1팀 선택.
// 후보가 없으면 전체에서 가장 가까운 등급의 팀(동률이면 카탈로그 순서).
// 후보가 1팀뿐이면 rng를 소비하지 않는다. 라이벌 목록이 비면 null.
export function pickRival(rating, rng, rivals = RIVAL_TEAMS) {
  if (!Array.isArray(rivals) || rivals.length === 0) return null;
  const r = clampRating(rating);
  const valid = rivals.filter(
    (t) => t && typeof t === 'object' && Number.isFinite(t.rating),
  );
  if (valid.length === 0) return null;
  const near = valid.filter((t) => Math.abs(t.rating - r) <= MATCHMAKING_WINDOW);
  if (near.length === 1) return near[0];
  if (near.length > 1) return near[Math.floor(drawRng(rng) * near.length)];
  let closest = valid[0];
  for (const t of valid) {
    if (Math.abs(t.rating - r) < Math.abs(closest.rating - r)) closest = t;
  }
  return closest;
}

// 3:3 라이벌 결투 시뮬레이션(결정론).
// 입력: { duelId, playerTeam, rivalTeam } 또는 { duelId, playerTeam, rivalId }, rng
// - duelId 필수. 없거나 팀 구성이 틀리면 { ok:false, reason }이고 rng를 소비하지 않는다.
// - 라운드마다 생존자 전원이 spd 내림차순으로 1회씩 공격한다.
//   동률이면 플레이어 측 먼저, 같은 측에서는 팀 순서대로(결정론).
// - 공격마다 rng 3회: 대상 선택(생존 상대 중 균등), 피해 변동(0.9~1.1), 치명타 판정.
//   피해 = max(1, round(atk * 변동 - def * 0.5)), 치명타(10%)면 1.5배 후 반올림.
// - 한쪽 전멸 시 종료, MAX_ROUNDS까지 양쪽 생존이면 무승부.
// - 입력 팀은 변경하지 않는다. 반환 log로 전 과정을 재현할 수 있다.
export function simulateDuel(input = {}, rng) {
  const duelId = input ? input.duelId : null;
  if (!isValidDuelId(duelId)) return { ok: false, reason: 'missing_duel_id' };

  const rival = input.rivalTeam
    ? { members: input.rivalTeam, rating: input.opponentRating }
    : getRivalTeam(input.rivalId);
  if (!rival) return { ok: false, reason: 'unknown_rival' };

  const playerCheck = validateTeam(input.playerTeam);
  if (!playerCheck.ok) return { ok: false, reason: `player_${playerCheck.reason}` };
  const rivalCheck = validateTeam(rival.members);
  if (!rivalCheck.ok) return { ok: false, reason: `rival_${rivalCheck.reason}` };

  const toFighter = (member, side, index) => ({
    id: member.id,
    side,
    index,
    hp: member.hp,
    maxHp: member.hp,
    atk: member.atk,
    def: member.def,
    spd: member.spd,
  });
  const players = input.playerTeam.map((m, i) => toFighter(m, 'player', i));
  const rivals = rival.members.map((m, i) => toFighter(m, 'rival', i));
  const alive = (list) => list.filter((f) => f.hp > 0);

  const log = [];
  let rounds = 0;
  while (rounds < MAX_ROUNDS && alive(players).length > 0 && alive(rivals).length > 0) {
    rounds += 1;
    const order = [...alive(players), ...alive(rivals)].sort((a, b) => {
      if (b.spd !== a.spd) return b.spd - a.spd;
      if (a.side !== b.side) return a.side === 'player' ? -1 : 1;
      return a.index - b.index;
    });
    for (const actor of order) {
      if (actor.hp <= 0) continue;
      const targets = alive(actor.side === 'player' ? rivals : players);
      if (targets.length === 0) break;
      const target = targets[Math.floor(drawRng(rng) * targets.length)];
      const variance = 0.9 + drawRng(rng) * 0.2;
      const crit = drawRng(rng) < CRIT_CHANCE;
      let damage = Math.max(1, Math.round(actor.atk * variance - target.def * 0.5));
      if (crit) damage = Math.max(1, Math.round(damage * CRIT_MULTIPLIER));
      target.hp = Math.max(0, target.hp - damage);
      log.push({
        round: rounds,
        actorId: actor.id,
        side: actor.side,
        targetId: target.id,
        damage,
        crit,
        targetHpAfter: target.hp,
        targetDown: target.hp <= 0,
      });
    }
  }

  const playerAlive = alive(players).length;
  const rivalAlive = alive(rivals).length;
  const outcome = rivalAlive === 0 && playerAlive > 0
    ? 'win'
    : playerAlive === 0 && rivalAlive > 0
      ? 'loss'
      : 'draw';
  const allyDown = TEAM_SIZE - playerAlive;

  return {
    ok: true,
    duelId,
    outcome,
    rounds,
    log,
    playerAlive,
    rivalAlive,
    allyDown,
    flawless: outcome === 'win' && allyDown === 0,
    opponentRating: clampRating(rival.rating),
  };
}

// 훈장 판정: 갱신 후 통계 기준, 아직 없는 훈장만 반환(중복 차단).
function earnedMedals(stats, owned) {
  const checks = [
    ['first_win', stats.wins >= 1],
    ['streak_3', stats.streak >= 3],
    ['streak_5', stats.streak >= 5],
    ['streak_10', stats.streak >= 10],
    ['wins_10', stats.wins >= 10],
    ['wins_25', stats.wins >= 25],
    ['giant_slayer', stats.outcome === 'win' && stats.opponentRating - stats.ratingBefore >= 200],
    ['flawless', stats.outcome === 'win' && stats.allyDown === 0],
    ['last_standing', stats.outcome === 'win' && stats.allyDown === TEAM_SIZE - 1],
    ['golden_banner', stats.ratingAfter >= 1300],
  ];
  return checks.filter(([id, met]) => met && !owned.includes(id)).map(([id]) => id);
}

// 결투 결과를 프로필에 적용(멱등).
// 입력 duel: simulateDuel 결과 또는 { duelId, outcome, opponentRating, allyDown }.
// - duelId 없음/형식 오류: { ok:false, reason:'missing_duel_id' }, 프로필 무변경.
// - outcome 오류: { ok:false, reason:'invalid_outcome' }, 프로필 무변경.
// - 이미 처리한 duelId: { ok:true, applied:false, duplicate:true }, 등급·훈장·
//   명예점수·전적 모두 무변경(닷 ACK: 같은 결투 ID로 한 번만 갱신).
// - 연승: 승리 +1, 패배 0으로 초기화, 무승부는 유지. bestStreak는 최대값 유지.
// - 입력 프로필은 변경하지 않고 새 프로필을 반환한다.
export function applyDuelResult(profile, duel = {}) {
  const before = sanitizeProfile(profile);
  const unchanged = (extra) => ({
    ok: false,
    applied: false,
    duplicate: false,
    profile: before,
    ratingDelta: 0,
    honorGained: 0,
    newMedals: [],
    tierBefore: tierForRating(before.rating),
    tierAfter: tierForRating(before.rating),
    promoted: false,
    demoted: false,
    ...extra,
  });

  if (!duel || !isValidDuelId(duel.duelId)) {
    return unchanged({ reason: 'missing_duel_id' });
  }
  if (!Object.prototype.hasOwnProperty.call(OUTCOME_SCORE, duel.outcome)) {
    return unchanged({ reason: 'invalid_outcome' });
  }
  if (before.processedDuelIds.includes(duel.duelId)) {
    return unchanged({ ok: true, duplicate: true, reason: 'duplicate_duel' });
  }

  const opponentRating = clampRating(duel.opponentRating);
  const allyDown = Math.min(TEAM_SIZE, nonNegInt(duel.allyDown));
  const ratingDelta = ratingDeltaFor(before.rating, opponentRating, duel.outcome);
  const ratingAfter = clampRating(before.rating + ratingDelta);
  const streak = duel.outcome === 'win'
    ? before.streak + 1
    : duel.outcome === 'loss'
      ? 0
      : before.streak;
  const honorGained = honorPointsFor(duel.outcome, streak);

  const next = {
    rating: ratingAfter,
    wins: before.wins + (duel.outcome === 'win' ? 1 : 0),
    losses: before.losses + (duel.outcome === 'loss' ? 1 : 0),
    draws: before.draws + (duel.outcome === 'draw' ? 1 : 0),
    streak,
    bestStreak: Math.max(before.bestStreak, streak),
    honorPoints: before.honorPoints + honorGained,
    medals: [...before.medals],
    processedDuelIds: [...before.processedDuelIds, duel.duelId],
  };
  const newMedals = earnedMedals(
    {
      wins: next.wins,
      streak: next.streak,
      outcome: duel.outcome,
      opponentRating,
      ratingBefore: before.rating,
      ratingAfter,
      allyDown,
    },
    before.medals,
  );
  next.medals.push(...newMedals);

  const tierBefore = tierForRating(before.rating);
  const tierAfter = tierForRating(ratingAfter);
  const tierIndex = (id) => TIERS.findIndex((t) => t.id === id);

  return {
    ok: true,
    applied: true,
    duplicate: false,
    reason: null,
    profile: next,
    // 등급 상한/하한에 닿으면 실제 변화량은 ratingDelta와 다를 수 있다.
    ratingDelta: ratingAfter - before.rating,
    honorGained,
    newMedals,
    tierBefore,
    tierAfter,
    promoted: tierIndex(tierAfter.id) > tierIndex(tierBefore.id),
    demoted: tierIndex(tierAfter.id) < tierIndex(tierBefore.id),
  };
}

export function validateArenaData() {
  const errors = [];
  for (let i = 1; i < TIERS.length; i += 1) {
    if (TIERS[i].min <= TIERS[i - 1].min) errors.push(`tier order: ${TIERS[i].id}`);
  }
  const medalIds = new Set();
  for (const medal of HONOR_MEDALS) {
    if (medalIds.has(medal.id)) errors.push(`duplicate medal: ${medal.id}`);
    medalIds.add(medal.id);
    if (!medal.name || !medal.desc) errors.push(`medal text: ${medal.id}`);
  }
  const rivalIds = new Set();
  for (const rival of RIVAL_TEAMS) {
    if (rivalIds.has(rival.id)) errors.push(`duplicate rival: ${rival.id}`);
    rivalIds.add(rival.id);
    if (!Number.isFinite(rival.rating)) errors.push(`rival rating: ${rival.id}`);
    const check = validateTeam(rival.members);
    if (!check.ok) errors.push(`rival team ${rival.id}: ${check.reason}`);
  }
  return errors;
}
