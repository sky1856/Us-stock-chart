// EEE8: 1막 업적 15종·칭호 버프·해금 조건 순수 로직
// 신규 모듈. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.
// 보상·칭호 해금은 고정 영수증 키로 1회만 계획하고, 보상+영수증+칭호 소유는 원자 저장 규격으로 묶는다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const ACT1_BOSS_ID = 'blood_lord';
export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const MAX_LEDGER_ENTRIES = 1000;

export const ACHIEVEMENT_CATEGORIES = Object.freeze({
  combat: '전투', explore: '탐험', dungeon: '던전', economy: '경제', story: '이야기',
});

// 정본 카운터 등록 목록과 상한. 상한 초과 카운터는 위조로 보고 거부한다.
export const ACHIEVEMENT_METRICS = Object.freeze({
  kills: Object.freeze({ labelKo: '처치', cap: 100000 }),
  elite_kills: Object.freeze({ labelKo: '정예 처치', cap: 10000 }),
  zones_discovered: Object.freeze({ labelKo: '구역 발견', cap: 6 }),
  collectibles_found: Object.freeze({ labelKo: '수집품 발견', cap: 15 }),
  hidden_keys_found: Object.freeze({ labelKo: '숨겨진 열쇠', cap: 5 }),
  dungeon_floors_cleared: Object.freeze({ labelKo: '던전 층 클리어', cap: 5 }),
  chests_opened: Object.freeze({ labelKo: '상자 개봉', cap: 1000 }),
  traps_disarmed: Object.freeze({ labelKo: '함정 해제', cap: 1000 }),
  silver_earned: Object.freeze({ labelKo: '은화 획득', cap: 10000000 }),
  items_crafted: Object.freeze({ labelKo: '아이템 제작', cap: 10000 }),
  trades_completed: Object.freeze({ labelKo: '거래 완료', cap: 10000 }),
  quests_completed: Object.freeze({ labelKo: '퀘스트 완료', cap: 15 }),
  npcs_met: Object.freeze({ labelKo: 'NPC 만남', cap: 12 }),
  blessings_received: Object.freeze({ labelKo: '축복 수령', cap: 1000 }),
  boss_defeats: Object.freeze({ labelKo: '보스 격파', cap: 1 }),
});

export const TITLE_BUFF_STATS = Object.freeze({
  atk_pct: '공격력', def_pct: '방어력', hp_pct: '체력', crit_pct: '치명타',
  move_pct: '이동 속도', drop_pct: '드롭률', xp_pct: '경험치', silver_pct: '은화 획득',
});

// 등급별 칭호 버프·보상 상한
export const GRADE_CAPS = Object.freeze({
  bronze: Object.freeze({ buffPct: 2, silver: 100, points: 15 }),
  silver: Object.freeze({ buffPct: 3, silver: 300, points: 30 }),
  gold: Object.freeze({ buffPct: 4, silver: 700, points: 50 }),
  platinum: Object.freeze({ buffPct: 5, silver: 1500, points: 100 }),
});

function ach(id, nameKo, descKo, category, metric, target, grade, points, silver, title) {
  return Object.freeze({
    id, nameKo, descKo, category, metric, target, grade, points, silver,
    requiresRecord: id === 'azgorath_slayer' ? BOSS_DEFEAT_RECORD : null,
    title: Object.freeze(title),
  });
}

export const ACT1_ACHIEVEMENTS = Object.freeze([
  ach('first_blood', '첫 피', '적을 처음 처치한다', 'combat', 'kills', 1, 'bronze', 10, 50,
    { id: 'title_novice_hunter', nameKo: '새내기 사냥꾼', stat: 'atk_pct', pct: 1 }),
  ach('wasteland_hunter', '황무지 사냥꾼', '적을 백 마리 처치한다', 'combat', 'kills', 100, 'silver', 20, 150,
    { id: 'title_wasteland_hunter', nameKo: '황무지의 사냥꾼', stat: 'atk_pct', pct: 2 }),
  ach('elite_slayer', '정예 사냥꾼', '정예를 열 마리 처치한다', 'combat', 'elite_kills', 10, 'gold', 40, 400,
    { id: 'title_elite_slayer', nameKo: '정예를 베는 자', stat: 'crit_pct', pct: 3 }),
  ach('gate_walker', '성문을 나선 자', '구역 세 곳을 발견한다', 'explore', 'zones_discovered', 3, 'bronze', 10, 50,
    { id: 'title_gate_walker', nameKo: '성문을 나선 자', stat: 'move_pct', pct: 1 }),
  ach('act1_pathfinder', '잿빛 길잡이', '1막 구역 여섯 곳을 모두 발견한다', 'explore', 'zones_discovered', 6, 'silver', 25, 200,
    { id: 'title_ash_pathfinder', nameKo: '잿빛 길잡이', stat: 'move_pct', pct: 2 }),
  ach('key_keeper', '열쇠지기', '숨겨진 열쇠를 세 개 찾는다', 'explore', 'hidden_keys_found', 3, 'gold', 40, 400,
    { id: 'title_key_keeper', nameKo: '비밀의 열쇠지기', stat: 'drop_pct', pct: 3 }),
  ach('catacomb_entry', '카타콤 입문자', '던전 한 층을 클리어한다', 'dungeon', 'dungeon_floors_cleared', 1, 'bronze', 10, 80,
    { id: 'title_catacomb_entry', nameKo: '카타콤 입문자', stat: 'def_pct', pct: 1 }),
  ach('abyss_altar_reached', '심연 제단 도달', '던전 다섯 층을 모두 클리어한다', 'dungeon', 'dungeon_floors_cleared', 5, 'gold', 50, 600,
    { id: 'title_abyss_walker', nameKo: '심연을 걷는 자', stat: 'hp_pct', pct: 4 }),
  ach('trap_breaker', '함정 파괴자', '함정을 열 개 해제한다', 'dungeon', 'traps_disarmed', 10, 'silver', 20, 200,
    { id: 'title_trap_breaker', nameKo: '함정을 깨는 자', stat: 'def_pct', pct: 2 }),
  ach('first_coin', '첫 은화', '은화를 천 닢 모은다', 'economy', 'silver_earned', 1000, 'bronze', 10, 50,
    { id: 'title_first_coin', nameKo: '첫 은화의 주인', stat: 'silver_pct', pct: 1 }),
  ach('smith_friend', '대장장이의 친구', '아이템을 열 개 제작한다', 'economy', 'items_crafted', 10, 'silver', 20, 200,
    { id: 'title_smith_friend', nameKo: '대장장이의 친구', stat: 'atk_pct', pct: 2 }),
  ach('arden_merchant', '아르덴 상인', '거래를 스무 번 마친다', 'economy', 'trades_completed', 20, 'gold', 40, 500,
    { id: 'title_arden_merchant', nameKo: '아르덴의 상인', stat: 'silver_pct', pct: 3 }),
  ach('town_face', '마을의 얼굴', '아르덴 성 주민 열두 명을 모두 만난다', 'story', 'npcs_met', 12, 'silver', 25, 200,
    { id: 'title_town_face', nameKo: '마을의 얼굴', stat: 'xp_pct', pct: 2 }),
  ach('goddess_blessed', '여신의 축복', '여신 성소에서 축복을 다섯 번 받는다', 'story', 'blessings_received', 5, 'silver', 20, 150,
    { id: 'title_goddess_blessed', nameKo: '여신에게 축복받은 자', stat: 'hp_pct', pct: 2 }),
  ach('azgorath_slayer', '아즈고라스 처단자', '피의 군주 아즈고라스를 격파한다', 'story', 'boss_defeats', 1, 'platinum', 100, 1500,
    { id: 'title_azgorath_slayer', nameKo: '아즈고라스 처단자', stat: 'atk_pct', pct: 5 }),
]);

const ACH_BY_ID = new Map(ACT1_ACHIEVEMENTS.map((a) => [a.id, a]));
const TITLE_TO_ACH = new Map(ACT1_ACHIEVEMENTS.map((a) => [a.title.id, a]));
const ID_RE = /^[a-z][a-z0-9_:-]{0,63}$/;
const HANGUL_RE = /[가-힣]/;

function fail(reason) { return { ok: false, reason, silver: 0, points: 0, duplicate: false }; }
function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }

// descriptor 전용 스냅샷: getter를 실행하지 않고 sparse/accessor/과대 깊이를 거부한다.
function snapshot(value, depth = 0) {
  if (depth > 8) return { ok: false };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  if (Array.isArray(value)) {
    if (value.length > MAX_LEDGER_ENTRIES) return { ok: false };
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false };
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return { ok: false };
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    return { ok: true, value: out };
  }
  return { ok: false };
}

function exactKeys(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const own = Object.keys(obj);
  return own.length === keys.length && keys.every((k) => has(obj, k));
}

export function receiptIdFor(achievementId) {
  return typeof achievementId === 'string' && ACH_BY_ID.has(achievementId)
    ? `act1_achievement:${achievementId}` : null;
}

export function validateAchievement(raw) {
  const s = snapshot(raw);
  if (!s.ok) return fail('achievement-snapshot');
  const a = s.value;
  if (!exactKeys(a, ['id', 'nameKo', 'descKo', 'category', 'metric', 'target', 'grade', 'points', 'silver', 'requiresRecord', 'title'])) {
    return fail('achievement-shape');
  }
  if (typeof a.id !== 'string' || !ACH_BY_ID.has(a.id)) return fail('achievement-unregistered');
  if (typeof a.nameKo !== 'string' || !HANGUL_RE.test(a.nameKo)) return fail('achievement-name');
  if (typeof a.descKo !== 'string' || !HANGUL_RE.test(a.descKo)) return fail('achievement-desc');
  if (!has(ACHIEVEMENT_CATEGORIES, a.category)) return fail('achievement-category');
  if (!has(ACHIEVEMENT_METRICS, a.metric)) return fail('achievement-metric');
  if (!has(GRADE_CAPS, a.grade)) return fail('achievement-grade');
  const cap = GRADE_CAPS[a.grade];
  if (!Number.isSafeInteger(a.target) || a.target < 1 || a.target > ACHIEVEMENT_METRICS[a.metric].cap) return fail('achievement-target');
  if (!Number.isSafeInteger(a.points) || a.points < 1 || a.points > cap.points) return fail('achievement-points');
  if (!Number.isSafeInteger(a.silver) || a.silver < 0 || a.silver > cap.silver) return fail('achievement-silver');
  if (a.requiresRecord !== null && a.requiresRecord !== BOSS_DEFEAT_RECORD) return fail('achievement-record');
  if (!exactKeys(a.title, ['id', 'nameKo', 'stat', 'pct'])) return fail('title-shape');
  if (typeof a.title.id !== 'string' || !TITLE_TO_ACH.has(a.title.id)) return fail('title-unregistered');
  if (typeof a.title.nameKo !== 'string' || !HANGUL_RE.test(a.title.nameKo)) return fail('title-name');
  if (!has(TITLE_BUFF_STATS, a.title.stat)) return fail('title-stat');
  if (!Number.isSafeInteger(a.title.pct) || a.title.pct < 1 || a.title.pct > cap.buffPct) return fail('title-buff-cap');
  // 정본 스펙과 정확히 일치해야 한다 (변조 카탈로그 거부)
  const known = ACH_BY_ID.get(a.id);
  if (JSON.stringify(a) !== JSON.stringify(known)) return fail('achievement-spec');
  return { ok: true, achievement: known };
}

export function validateCatalog(raw = ACT1_ACHIEVEMENTS) {
  const s = snapshot(raw);
  if (!s.ok || !Array.isArray(s.value) || s.value.length !== ACT1_ACHIEVEMENTS.length) return fail('catalog-shape');
  const perCategory = {};
  const titleIds = new Set();
  const names = new Set();
  for (let i = 0; i < ACT1_ACHIEVEMENTS.length; i += 1) {
    if (!s.value[i] || s.value[i].id !== ACT1_ACHIEVEMENTS[i].id) return fail('catalog-order');
    const v = validateAchievement(s.value[i]);
    if (!v.ok) return v;
    perCategory[v.achievement.category] = (perCategory[v.achievement.category] || 0) + 1;
    if (titleIds.has(v.achievement.title.id) || names.has(v.achievement.nameKo)) return fail('catalog-duplicate');
    titleIds.add(v.achievement.title.id);
    names.add(v.achievement.nameKo);
  }
  for (const cat of Object.keys(ACHIEVEMENT_CATEGORIES)) {
    if (perCategory[cat] !== 3) return fail('catalog-category-count');
  }
  return { ok: true, count: ACT1_ACHIEVEMENTS.length, titles: titleIds.size };
}

export function getAchievement(achievementId) {
  return typeof achievementId === 'string' ? ACH_BY_ID.get(achievementId) || null : null;
}

export function listAchievements(category) {
  if (category === undefined) return [...ACT1_ACHIEVEMENTS];
  if (!has(ACHIEVEMENT_CATEGORIES, category)) return [];
  return ACT1_ACHIEVEMENTS.filter((a) => a.category === category);
}

export function createInitialState() {
  return { version: 1, claimedIds: [], receipts: [], silver: 0, points: 0, equippedTitleId: null };
}

export function validateState(raw) {
  const s = snapshot(raw);
  if (!s.ok) return fail('state-snapshot');
  const st = s.value;
  if (!exactKeys(st, ['version', 'claimedIds', 'receipts', 'silver', 'points', 'equippedTitleId'])) return fail('state-shape');
  if (st.version !== 1) return fail('state-version');
  if (!Array.isArray(st.claimedIds) || !Array.isArray(st.receipts)) return fail('state-shape');
  if (st.receipts.length > MAX_LEDGER_ENTRIES) return fail('state-ledger-cap');
  if (!Number.isSafeInteger(st.silver) || st.silver < 0) return fail('state-silver');
  if (!Number.isSafeInteger(st.points) || st.points < 0) return fail('state-points');
  const claimed = new Set();
  for (const id of st.claimedIds) {
    if (typeof id !== 'string' || !ACH_BY_ID.has(id) || claimed.has(id)) return fail('state-claimed');
    claimed.add(id);
  }
  const seenReceipts = new Set();
  for (const entry of st.receipts) {
    if (typeof entry !== 'string' || !ID_RE.test(entry) || seenReceipts.has(entry)) return fail('state-receipt-entry');
    seenReceipts.add(entry);
  }
  // 자체 영수증은 수령 업적과 정확히 대응해야 한다. 타 시스템 장부 항목은 무시한다.
  for (const a of ACT1_ACHIEVEMENTS) {
    if (claimed.has(a.id) !== seenReceipts.has(receiptIdFor(a.id))) return fail('state-receipt-mismatch');
  }
  // 보상 합계보다 적으면 부분 저장으로 본다 (타 수입으로 더 많은 것은 허용)
  let earnedSilver = 0; let earnedPoints = 0;
  for (const id of claimed) { earnedSilver += ACH_BY_ID.get(id).silver; earnedPoints += ACH_BY_ID.get(id).points; }
  if (st.silver < earnedSilver || st.points < earnedPoints) return fail('state-reward-shortfall');
  if (st.equippedTitleId !== null) {
    const owner = typeof st.equippedTitleId === 'string' ? TITLE_TO_ACH.get(st.equippedTitleId) : null;
    if (!owner || !claimed.has(owner.id)) return fail('state-equipped-not-owned');
  }
  return { ok: true, state: st };
}

// 정본 증거 검증: 카운터는 등록 지표·상한 이내, 기록은 문자열 목록.
// 보스 업적은 카운터만으로 해금되지 않고 정본 격파 기록이 있어야 한다.
export function validateEvidence(raw) {
  const s = snapshot(raw);
  if (!s.ok) return fail('evidence-snapshot');
  const ev = s.value;
  if (!exactKeys(ev, ['counters', 'records'])) return fail('evidence-shape');
  if (!ev.counters || typeof ev.counters !== 'object' || Array.isArray(ev.counters)) return fail('evidence-counters');
  for (const key of Object.keys(ev.counters)) {
    if (!has(ACHIEVEMENT_METRICS, key)) return fail('evidence-metric-unregistered');
    const v = ev.counters[key];
    if (!Number.isSafeInteger(v) || v < 0 || v > ACHIEVEMENT_METRICS[key].cap) return fail('evidence-counter-cap');
  }
  if (!Array.isArray(ev.records) || ev.records.length > MAX_LEDGER_ENTRIES) return fail('evidence-records');
  const seen = new Set();
  for (const entry of ev.records) {
    if (typeof entry !== 'string' || !ID_RE.test(entry) || seen.has(entry)) return fail('evidence-record-entry');
    seen.add(entry);
  }
  return { ok: true, evidence: ev };
}

function isUnlocked(a, evidence) {
  const current = evidence.counters[a.metric] || 0;
  if (current < a.target) return false;
  if (a.requiresRecord && !evidence.records.includes(a.requiresRecord)) return false;
  return true;
}

export function planProgress(rawState, rawEvidence) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  const e = validateEvidence(rawEvidence);
  if (!e.ok) return e;
  const claimed = new Set(v.state.claimedIds);
  const rows = ACT1_ACHIEVEMENTS.map((a) => {
    const current = Math.min(e.evidence.counters[a.metric] || 0, a.target);
    const unlocked = isUnlocked(a, e.evidence);
    return {
      achievementId: a.id, nameKo: a.nameKo, category: a.category,
      current, target: a.target, ratio: current / a.target,
      unlocked, claimed: claimed.has(a.id),
      claimable: unlocked && !claimed.has(a.id),
      titleId: a.title.id,
    };
  });
  return {
    ok: true, rows,
    claimableCount: rows.filter((r) => r.claimable).length,
    claimedCount: claimed.size,
    totalPoints: ACT1_ACHIEVEMENTS.reduce((sum, a) => sum + a.points, 0),
  };
}

// 업적 보상·칭호 해금 계획. 외부 receiptId 주입은 거부하고 고정 키만 쓴다.
export function planClaim(rawState, rawRequest, rawEvidence) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  const r = snapshot(rawRequest);
  if (!r.ok || !exactKeys(r.value, ['achievementId'])) return fail('request-shape');
  const a = getAchievement(r.value.achievementId);
  if (!a) return fail('achievement-unregistered');
  const e = validateEvidence(rawEvidence);
  if (!e.ok) return e;
  const state = v.state;
  if (state.claimedIds.includes(a.id)) {
    return { ok: true, duplicate: true, achievementId: a.id, silver: 0, points: 0, titleId: a.title.id, state, atomicSave: null };
  }
  if (!isUnlocked(a, e.evidence)) {
    const current = e.evidence.counters[a.metric] || 0;
    return fail(current < a.target ? 'achievement-locked' : 'achievement-record-missing');
  }
  // 성공 반환 전 저장 가능성 선검사: 장부 용량·안전 정수 오버플로 (#310/#323 교훈)
  if (state.receipts.length + 1 > MAX_LEDGER_ENTRIES) return fail('ledger-full');
  if (state.silver + a.silver > Number.MAX_SAFE_INTEGER) return fail('silver-overflow');
  if (state.points + a.points > Number.MAX_SAFE_INTEGER) return fail('points-overflow');
  const receiptId = receiptIdFor(a.id);
  const next = {
    version: 1,
    claimedIds: [...state.claimedIds, a.id],
    receipts: [...state.receipts, receiptId],
    silver: state.silver + a.silver,
    points: state.points + a.points,
    equippedTitleId: state.equippedTitleId,
  };
  return {
    ok: true, duplicate: false, achievementId: a.id, silver: a.silver, points: a.points,
    titleId: a.title.id, receiptId, state: next,
    atomicSave: { keys: ['claimedIds', 'receipts', 'silver', 'points'], receiptId },
  };
}

// 해금된 미수령 업적을 한 번에 수령. 중간 실패 시 원본 상태를 바꾸지 않는다.
export function planClaimAll(rawState, rawEvidence) {
  const p = planProgress(rawState, rawEvidence);
  if (!p.ok) return p;
  let state = validateState(rawState).state;
  const claimedNow = [];
  let silver = 0; let points = 0;
  for (const row of p.rows) {
    if (!row.claimable) continue;
    const step = planClaim(state, { achievementId: row.achievementId }, rawEvidence);
    if (!step.ok) return { ...fail(step.reason), state: validateState(rawState).state, claimedNow };
    claimedNow.push(row.achievementId);
    silver += step.silver; points += step.points;
    state = step.state;
  }
  return { ok: true, claimedNow, silver, points, state };
}

// 칭호 장착: 수령한 업적의 칭호만 장착할 수 있고 버프는 단일 활성이다.
export function planEquipTitle(rawState, rawRequest) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  const r = snapshot(rawRequest);
  if (!r.ok || !exactKeys(r.value, ['titleId'])) return fail('request-shape');
  const state = v.state;
  if (r.value.titleId === null) {
    return { ok: true, titleId: null, buff: null, state: { ...state, equippedTitleId: null }, atomicSave: { keys: ['equippedTitleId'] } };
  }
  const owner = typeof r.value.titleId === 'string' ? TITLE_TO_ACH.get(r.value.titleId) : null;
  if (!owner) return fail('title-unregistered');
  if (!state.claimedIds.includes(owner.id)) return fail('title-not-owned');
  return {
    ok: true, titleId: owner.title.id,
    buff: { stat: owner.title.stat, labelKo: TITLE_BUFF_STATS[owner.title.stat], pct: owner.title.pct },
    state: { ...state, equippedTitleId: owner.title.id },
    atomicSave: { keys: ['equippedTitleId'] },
  };
}

export function activeTitleBuff(rawState) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  if (!v.state.equippedTitleId) return { ok: true, titleId: null, buff: null };
  const owner = TITLE_TO_ACH.get(v.state.equippedTitleId);
  return {
    ok: true, titleId: owner.title.id, nameKo: owner.title.nameKo,
    buff: { stat: owner.title.stat, labelKo: TITLE_BUFF_STATS[owner.title.stat], pct: owner.title.pct },
  };
}
