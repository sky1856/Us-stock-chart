// ZZ10 — 업적 30종 & 누적 보상(칭호/은화/보석) 순수 로직 팩
// 배정: PR #1 댓글 7891381858 (ZZ1~ZZ10 중 ZZ10)
// 순수 ES module: DOM 없음, Math.random 없음, 입력→반환만 수행.
// 숫자는 테스트 가설이며 본편 밸런스·통합·실기기 검증과 구분한다.
// 통합 조건(닷 기준): counters 는 본편 정본 기록(처치/클리어/획득 원장)에서만
// 공급해야 하고, 보상 지급과 claimedIds/claimedMilestoneIds/receiptId 는
// 한 번의 원자 저장으로 함께 기록해야 재접속·중복 클릭에도 1회만 지급된다.
// 이 모듈은 위조된 counters 자체를 판별할 수 없으므로 정본 대조는 통합 단계 몫이다.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE: 'module-only',
  INTEGRATION: 'main-integration-required',
  DEVICE: 'real-device-required',
});

export const CATEGORIES = Object.freeze([
  'combat', 'dungeon', 'quest', 'economy', 'crafting', 'exploration',
]);

// 지표 등록 목록. cap 은 비현실적·위조성 거대 수치를 거르는 상한(테스트 가설).
export const METRICS = Object.freeze({
  kills:          Object.freeze({ category: 'combat',      cap: 1000000 }),
  elite_kills:    Object.freeze({ category: 'combat',      cap: 100000 }),
  boss_kills:     Object.freeze({ category: 'combat',      cap: 10000 }),
  dungeon_clears: Object.freeze({ category: 'dungeon',     cap: 100000 }),
  flawless_clears:Object.freeze({ category: 'dungeon',     cap: 10000 }),
  quests_done:    Object.freeze({ category: 'quest',       cap: 100000 }),
  silver_earned:  Object.freeze({ category: 'economy',     cap: 100000000 }),
  items_sold:     Object.freeze({ category: 'economy',     cap: 1000000 }),
  items_crafted:  Object.freeze({ category: 'crafting',    cap: 1000000 }),
  items_enhanced: Object.freeze({ category: 'crafting',    cap: 100000 }),
  zones_visited:  Object.freeze({ category: 'exploration', cap: 10000 }),
  secrets_found:  Object.freeze({ category: 'exploration', cap: 10000 }),
});

// 등급별 보상 밴드: 은화/보석 상한, 업적 점수, 칭호 허용 여부.
export const TIERS = Object.freeze({
  bronze:   Object.freeze({ points: 10, silverMax: 100,  gemsMax: 0,  title: 'none' }),
  silver:   Object.freeze({ points: 20, silverMax: 300,  gemsMax: 2,  title: 'none' }),
  gold:     Object.freeze({ points: 40, silverMax: 800,  gemsMax: 5,  title: 'optional' }),
  platinum: Object.freeze({ points: 80, silverMax: 2000, gemsMax: 15, title: 'required' }),
});

const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
const HANGUL_RE = /[가-힣]/;

function ach(id, nameKo, descKo, category, metric, target, tier, silver, gems, titleId) {
  const reward = { silver, gems };
  if (titleId) reward.titleId = titleId;
  return Object.freeze({
    id, nameKo, descKo, category, metric, target, tier,
    points: TIERS[tier].points,
    reward: Object.freeze(reward),
  });
}

// 업적 30종 = 6개 카테고리 × 5종. 같은 지표 안에서는 목표가 단조 증가한다.
export const ACHIEVEMENTS = Object.freeze([
  // 전투
  ach('ach_kills_10',      '첫 피',        '몬스터를 10마리 처치한다',        'combat', 'kills', 10, 'bronze', 50, 0),
  ach('ach_kills_100',     '사냥꾼',       '몬스터를 100마리 처치한다',       'combat', 'kills', 100, 'silver', 200, 1),
  ach('ach_kills_1000',    '학살자',       '몬스터를 1000마리 처치한다',      'combat', 'kills', 1000, 'gold', 600, 3, 'title_slayer'),
  ach('ach_elite_50',      '정예 사냥꾼',  '정예 몬스터를 50마리 처치한다',   'combat', 'elite_kills', 50, 'gold', 700, 4, 'title_elite_hunter'),
  ach('ach_boss_10',       '보스 슬레이어','보스를 10마리 처치한다',          'combat', 'boss_kills', 10, 'platinum', 1800, 12, 'title_boss_slayer'),
  // 던전
  ach('ach_dungeon_1',     '첫 탐험',      '던전을 1회 클리어한다',           'dungeon', 'dungeon_clears', 1, 'bronze', 80, 0),
  ach('ach_dungeon_10',    '던전 탐험가',  '던전을 10회 클리어한다',          'dungeon', 'dungeon_clears', 10, 'silver', 250, 2),
  ach('ach_dungeon_50',    '심연의 길잡이','던전을 50회 클리어한다',          'dungeon', 'dungeon_clears', 50, 'gold', 800, 5, 'title_abyss_guide'),
  ach('ach_flawless_5',    '무결점',       '피격 없이 던전을 5회 클리어한다', 'dungeon', 'flawless_clears', 5, 'gold', 750, 4),
  ach('ach_flawless_25',   '완벽주의자',   '피격 없이 던전을 25회 클리어한다','dungeon', 'flawless_clears', 25, 'platinum', 2000, 15, 'title_perfectionist'),
  // 퀘스트
  ach('ach_quest_5',       '심부름꾼',     '퀘스트를 5개 완료한다',           'quest', 'quests_done', 5, 'bronze', 60, 0),
  ach('ach_quest_25',      '해결사',       '퀘스트를 25개 완료한다',          'quest', 'quests_done', 25, 'silver', 220, 1),
  ach('ach_quest_100',     '마을의 영웅',  '퀘스트를 100개 완료한다',         'quest', 'quests_done', 100, 'gold', 650, 3, 'title_town_hero'),
  ach('ach_quest_250',     '전설의 모험가','퀘스트를 250개 완료한다',         'quest', 'quests_done', 250, 'gold', 780, 5, 'title_legend_adventurer'),
  ach('ach_quest_500',     '길드의 기둥',  '퀘스트를 500개 완료한다',         'quest', 'quests_done', 500, 'platinum', 1600, 10, 'title_guild_pillar'),
  // 경제
  ach('ach_silver_1000',   '첫 수입',      '은화를 누적 1000 획득한다',       'economy', 'silver_earned', 1000, 'bronze', 50, 0),
  ach('ach_silver_10000',  '상인',         '은화를 누적 10000 획득한다',      'economy', 'silver_earned', 10000, 'silver', 200, 1),
  ach('ach_silver_100000', '거상',         '은화를 누적 100000 획득한다',     'economy', 'silver_earned', 100000, 'gold', 700, 4, 'title_merchant_lord'),
  ach('ach_sold_100',      '장사꾼',       '아이템을 100개 판매한다',         'economy', 'items_sold', 100, 'silver', 180, 1),
  ach('ach_sold_1000',     '시장의 지배자','아이템을 1000개 판매한다',        'economy', 'items_sold', 1000, 'gold', 600, 3, 'title_market_ruler'),
  // 제작
  ach('ach_craft_10',      '견습 장인',    '아이템을 10개 제작한다',          'crafting', 'items_crafted', 10, 'bronze', 70, 0),
  ach('ach_craft_100',     '숙련 장인',    '아이템을 100개 제작한다',         'crafting', 'items_crafted', 100, 'silver', 240, 2),
  ach('ach_craft_500',     '명장',         '아이템을 500개 제작한다',         'crafting', 'items_crafted', 500, 'gold', 800, 5, 'title_master_crafter'),
  ach('ach_enhance_25',    '강화 입문',    '장비를 25회 강화한다',            'crafting', 'items_enhanced', 25, 'silver', 260, 2),
  ach('ach_enhance_200',   '강화의 달인',  '장비를 200회 강화한다',           'crafting', 'items_enhanced', 200, 'platinum', 1700, 12, 'title_enhance_master'),
  // 탐험
  ach('ach_zone_5',        '여행자',       '구역을 5곳 방문한다',             'exploration', 'zones_visited', 5, 'bronze', 60, 0),
  ach('ach_zone_20',       '탐험가',       '구역을 20곳 방문한다',            'exploration', 'zones_visited', 20, 'silver', 230, 1),
  ach('ach_zone_50',       '세계의 방랑자','구역을 50곳 방문한다',            'exploration', 'zones_visited', 50, 'gold', 680, 4, 'title_world_wanderer'),
  ach('ach_secret_10',     '비밀 수집가',  '숨겨진 장소를 10곳 발견한다',     'exploration', 'secrets_found', 10, 'gold', 720, 4),
  ach('ach_secret_40',     '심연의 목격자','숨겨진 장소를 40곳 발견한다',     'exploration', 'secrets_found', 40, 'platinum', 1900, 14, 'title_abyss_witness'),
]);

// 누적 점수 마일스톤: 수령 완료 업적 점수 합이 문턱을 넘으면 추가 보상.
export const MILESTONES = Object.freeze([
  Object.freeze({ id: 'ms_points_100',  points: 100,  reward: Object.freeze({ silver: 300,  gems: 2 }) }),
  Object.freeze({ id: 'ms_points_250',  points: 250,  reward: Object.freeze({ silver: 700,  gems: 5 }) }),
  Object.freeze({ id: 'ms_points_450',  points: 450,  reward: Object.freeze({ silver: 1200, gems: 8,  titleId: 'title_achiever' }) }),
  Object.freeze({ id: 'ms_points_700',  points: 700,  reward: Object.freeze({ silver: 2000, gems: 12 }) }),
  Object.freeze({ id: 'ms_points_1000', points: 1000, reward: Object.freeze({ silver: 3500, gems: 20, titleId: 'title_grand_achiever' }) }),
]);

export const TOTAL_POINTS = ACHIEVEMENTS.reduce((s, a) => s + a.points, 0);

// --- descriptor 전용 스냅샷: getter 를 실행하지 않고 오염 입력을 거른다 ---
function snapObject(input, allowedKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (!desc || !('value' in desc)) return null; // accessor(getter) 거부, 호출 없음
    out[key] = desc.value;
  }
  return out;
}

function snapArray(input, maxLen) {
  if (!Array.isArray(input) || input.length > maxLen) return null;
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(input, String(i));
    if (!desc || !('value' in desc)) return null; // sparse hole / getter 거부
    out.push(desc.value);
  }
  // 배열에 붙은 추가 속성(인덱스·length 외) 거부
  for (const key of Reflect.ownKeys(input)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= input.length) return null;
  }
  return out;
}

function isSafeCount(v, cap) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= cap;
}

function validateReward(reward, tier) {
  const band = TIERS[tier];
  if (!band) return false;
  const r = snapObject(reward, ['silver', 'gems', 'titleId']);
  if (!r) return false;
  if (!isSafeCount(r.silver, band.silverMax) || r.silver <= 0) return false;
  if (!isSafeCount(r.gems, band.gemsMax)) return false;
  const hasTitle = 'titleId' in r;
  if (band.title === 'none' && hasTitle) return false;
  if (band.title === 'required' && !hasTitle) return false;
  if (hasTitle && (typeof r.titleId !== 'string' || !ID_RE.test(r.titleId))) return false;
  return true;
}

export function validateAchievement(input) {
  const a = snapObject(input,
    ['id', 'nameKo', 'descKo', 'category', 'metric', 'target', 'tier', 'points', 'reward']);
  if (!a) return { ok: false, reason: 'shape' };
  if (typeof a.id !== 'string' || !ID_RE.test(a.id)) return { ok: false, reason: 'id' };
  if (typeof a.nameKo !== 'string' || !HANGUL_RE.test(a.nameKo) || a.nameKo.length > 20) {
    return { ok: false, reason: 'nameKo' };
  }
  if (typeof a.descKo !== 'string' || !HANGUL_RE.test(a.descKo) || a.descKo.length > 60) {
    return { ok: false, reason: 'descKo' };
  }
  if (!CATEGORIES.includes(a.category)) return { ok: false, reason: 'category' };
  const metric = Object.prototype.hasOwnProperty.call(METRICS, a.metric) ? METRICS[a.metric] : null;
  if (!metric || metric.category !== a.category) return { ok: false, reason: 'metric' };
  if (!isSafeCount(a.target, metric.cap) || a.target <= 0) return { ok: false, reason: 'target' };
  if (!Object.prototype.hasOwnProperty.call(TIERS, a.tier)) return { ok: false, reason: 'tier' };
  if (a.points !== TIERS[a.tier].points) return { ok: false, reason: 'points' };
  if (!validateReward(a.reward, a.tier)) return { ok: false, reason: 'reward' };
  return { ok: true };
}

export function validateCatalog(list = ACHIEVEMENTS) {
  const arr = snapArray(list, 200);
  if (!arr || arr.length !== 30) return { ok: false, reason: 'count' };
  const ids = new Set(); const names = new Set(); const titles = new Set();
  const perCategory = new Map(); const lastTarget = new Map();
  for (const item of arr) {
    const v = validateAchievement(item);
    if (!v.ok) return v;
    if (ids.has(item.id)) return { ok: false, reason: 'duplicate-id' };
    if (names.has(item.nameKo)) return { ok: false, reason: 'duplicate-name' };
    ids.add(item.id); names.add(item.nameKo);
    if (item.reward.titleId) {
      if (titles.has(item.reward.titleId)) return { ok: false, reason: 'duplicate-title' };
      titles.add(item.reward.titleId);
    }
    perCategory.set(item.category, (perCategory.get(item.category) || 0) + 1);
    const prev = lastTarget.get(item.metric);
    if (prev !== undefined && item.target <= prev) return { ok: false, reason: 'target-not-monotonic' };
    lastTarget.set(item.metric, item.target);
  }
  for (const c of CATEGORIES) {
    if (perCategory.get(c) !== 5) return { ok: false, reason: 'category-count' };
  }
  // 마일스톤: 문턱 단조 증가, 최고 문턱은 총점으로 도달 가능해야 한다.
  let prevPoints = 0;
  const msIds = new Set();
  for (const ms of MILESTONES) {
    if (msIds.has(ms.id) || ms.points <= prevPoints) return { ok: false, reason: 'milestone-order' };
    msIds.add(ms.id); prevPoints = ms.points;
    if (!isSafeCount(ms.reward.silver, 10000) || !isSafeCount(ms.reward.gems, 50)) {
      return { ok: false, reason: 'milestone-reward' };
    }
    if (ms.reward.titleId && titles.has(ms.reward.titleId)) return { ok: false, reason: 'duplicate-title' };
    if (ms.reward.titleId) titles.add(ms.reward.titleId);
  }
  if (prevPoints > TOTAL_POINTS) return { ok: false, reason: 'milestone-unreachable' };
  return { ok: true, totalPoints: TOTAL_POINTS };
}

export function getAchievement(id) {
  if (typeof id !== 'string') return null;
  return ACHIEVEMENTS.find((a) => a.id === id) || null;
}

export function listAchievements(category) {
  if (category === undefined) return ACHIEVEMENTS.slice();
  if (!CATEGORIES.includes(category)) return null;
  return ACHIEVEMENTS.filter((a) => a.category === category);
}

// counters 스냅샷: 등록 지표 키만, 안전 정수, 지표별 상한 이내. 누락 지표는 0.
function snapCounters(input) {
  const c = snapObject(input, Object.keys(METRICS));
  if (!c) return null;
  const out = {};
  for (const key of Object.keys(METRICS)) {
    const v = key in c ? c[key] : 0;
    if (!isSafeCount(v, METRICS[key].cap)) return null;
    out[key] = v;
  }
  return out;
}

// claimedIds 스냅샷: 등록 업적 id 만, 중복 없음.
function snapClaimed(input, registry) {
  const arr = snapArray(input, 200);
  if (!arr) return null;
  const seen = new Set();
  for (const id of arr) {
    if (typeof id !== 'string' || !registry.has(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return seen;
}

const ACH_IDS = new Set(ACHIEVEMENTS.map((a) => a.id));
const MS_IDS = new Set(MILESTONES.map((m) => m.id));

function validReceiptId(v) {
  return typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9:_-]{2,127}$/.test(v);
}

const ZERO_REWARD = Object.freeze({ silver: 0, gems: 0, titleId: null });

function rewardOut(reward) {
  return { silver: reward.silver, gems: reward.gems, titleId: reward.titleId || null };
}

export function planProgress(input) {
  const o = snapObject(input, ['counters', 'claimedIds']);
  if (!o) return { ok: false, reason: 'shape' };
  const counters = snapCounters(o.counters);
  const claimed = snapClaimed(o.claimedIds ?? [], ACH_IDS);
  if (!counters || !claimed) return { ok: false, reason: 'input' };
  // 수령 기록이 있는데 지표가 목표 미달이면 위조/불일치로 보고 거부한다.
  for (const id of claimed) {
    const a = getAchievement(id);
    if (counters[a.metric] < a.target) return { ok: false, reason: 'claimed-not-unlocked' };
  }
  const entries = ACHIEVEMENTS.map((a) => {
    const current = Math.min(counters[a.metric], a.target);
    const unlocked = counters[a.metric] >= a.target;
    return {
      id: a.id, category: a.category, tier: a.tier, points: a.points,
      current, target: a.target,
      ratio: current / a.target,
      unlocked,
      claimed: claimed.has(a.id),
      claimable: unlocked && !claimed.has(a.id),
    };
  });
  const claimedPoints = entries.filter((e) => e.claimed).reduce((s, e) => s + e.points, 0);
  return {
    ok: true,
    entries,
    claimableIds: entries.filter((e) => e.claimable).map((e) => e.id),
    claimedPoints,
    totalPoints: TOTAL_POINTS,
  };
}

// 단일 업적 수령 계획. 이미 수령했으면 중복 지급 0, 미달성이면 거부.
export function planClaim(input) {
  const o = snapObject(input, ['achievementId', 'counters', 'claimedIds', 'receiptId']);
  if (!o) return { ok: false, reason: 'shape', reward: ZERO_REWARD };
  const a = getAchievement(o.achievementId);
  if (!a || !validReceiptId(o.receiptId)) return { ok: false, reason: 'input', reward: ZERO_REWARD };
  const counters = snapCounters(o.counters);
  const claimed = snapClaimed(o.claimedIds ?? [], ACH_IDS);
  if (!counters || !claimed) return { ok: false, reason: 'input', reward: ZERO_REWARD };
  if (claimed.has(a.id)) {
    return { ok: true, duplicate: true, achievementId: a.id, reward: ZERO_REWARD, points: 0 };
  }
  if (counters[a.metric] < a.target) {
    return {
      ok: false, reason: 'locked', achievementId: a.id, reward: ZERO_REWARD,
      current: counters[a.metric], target: a.target,
    };
  }
  return {
    ok: true, duplicate: false, achievementId: a.id,
    reward: rewardOut(a.reward), points: a.points,
    receiptId: o.receiptId,
    nextClaimedIds: [...claimed, a.id],
    atomicSave: ['reward', 'claimedIds', 'receiptId'],
  };
}

// 수령 가능한 업적 전부 + 도달한 누적 마일스톤을 한 영수증으로 일괄 수령.
// 마일스톤 점수는 이번 일괄 수령분까지 포함해 계산하되, 이미 수령한
// 마일스톤은 다시 지급하지 않는다.
export function planClaimAll(input) {
  const o = snapObject(input, ['counters', 'claimedIds', 'claimedMilestoneIds', 'receiptId']);
  if (!o) return { ok: false, reason: 'shape', reward: ZERO_REWARD };
  if (!validReceiptId(o.receiptId)) return { ok: false, reason: 'input', reward: ZERO_REWARD };
  const counters = snapCounters(o.counters);
  const claimed = snapClaimed(o.claimedIds ?? [], ACH_IDS);
  const claimedMs = snapClaimed(o.claimedMilestoneIds ?? [], MS_IDS);
  if (!counters || !claimed || !claimedMs) return { ok: false, reason: 'input', reward: ZERO_REWARD };
  for (const id of claimed) {
    const a = getAchievement(id);
    if (counters[a.metric] < a.target) {
      return { ok: false, reason: 'claimed-not-unlocked', reward: ZERO_REWARD };
    }
  }
  const fresh = ACHIEVEMENTS.filter(
    (a) => counters[a.metric] >= a.target && !claimed.has(a.id));
  const pointsBefore = ACHIEVEMENTS
    .filter((a) => claimed.has(a.id)).reduce((s, a) => s + a.points, 0);
  const pointsAfter = pointsBefore + fresh.reduce((s, a) => s + a.points, 0);
  // 이미 수령한 마일스톤은 수령 전 점수로도 도달했어야 한다(위조 기록 거부).
  for (const ms of MILESTONES) {
    if (claimedMs.has(ms.id) && pointsBefore < ms.points) {
      return { ok: false, reason: 'milestone-not-reached', reward: ZERO_REWARD };
    }
  }
  const freshMs = MILESTONES.filter(
    (ms) => pointsAfter >= ms.points && !claimedMs.has(ms.id));
  let silver = 0; let gems = 0; const titleIds = [];
  for (const a of fresh) {
    silver += a.reward.silver; gems += a.reward.gems;
    if (a.reward.titleId) titleIds.push(a.reward.titleId);
  }
  for (const ms of freshMs) {
    silver += ms.reward.silver; gems += ms.reward.gems;
    if (ms.reward.titleId) titleIds.push(ms.reward.titleId);
  }
  return {
    ok: true,
    duplicate: fresh.length === 0 && freshMs.length === 0,
    achievementIds: fresh.map((a) => a.id),
    milestoneIds: freshMs.map((m) => m.id),
    reward: { silver, gems, titleIds },
    pointsBefore, pointsAfter,
    receiptId: o.receiptId,
    nextClaimedIds: [...claimed, ...fresh.map((a) => a.id)],
    nextClaimedMilestoneIds: [...claimedMs, ...freshMs.map((m) => m.id)],
    atomicSave: ['reward', 'claimedIds', 'claimedMilestoneIds', 'receiptId'],
  };
}

// 누적 마일스톤 현황(수령 전 점수 기준).
export function planMilestones(input) {
  const o = snapObject(input, ['counters', 'claimedIds', 'claimedMilestoneIds']);
  if (!o) return { ok: false, reason: 'shape' };
  const counters = snapCounters(o.counters);
  const claimed = snapClaimed(o.claimedIds ?? [], ACH_IDS);
  const claimedMs = snapClaimed(o.claimedMilestoneIds ?? [], MS_IDS);
  if (!counters || !claimed || !claimedMs) return { ok: false, reason: 'input' };
  for (const id of claimed) {
    const a = getAchievement(id);
    if (counters[a.metric] < a.target) return { ok: false, reason: 'claimed-not-unlocked' };
  }
  const points = ACHIEVEMENTS
    .filter((a) => claimed.has(a.id)).reduce((s, a) => s + a.points, 0);
  for (const ms of MILESTONES) {
    if (claimedMs.has(ms.id) && points < ms.points) {
      return { ok: false, reason: 'milestone-not-reached' };
    }
  }
  return {
    ok: true,
    points,
    totalPoints: TOTAL_POINTS,
    milestones: MILESTONES.map((ms) => ({
      id: ms.id, points: ms.points,
      reached: points >= ms.points,
      claimed: claimedMs.has(ms.id),
      claimable: points >= ms.points && !claimedMs.has(ms.id),
      reward: rewardOut(ms.reward),
    })),
    nextMilestone: (() => {
      const next = MILESTONES.find((ms) => points < ms.points);
      return next ? { id: next.id, points: next.points, remaining: next.points - points } : null;
    })(),
  };
}
