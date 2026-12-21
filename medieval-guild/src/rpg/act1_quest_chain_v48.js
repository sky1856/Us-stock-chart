// DDD6: 1막 메인·서브 퀘스트 15종 선행조건 및 완료 검증 순수 로직
// 신규 모듈. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.
// 보상+영수증+완료 기록은 호출자가 한 트랜잭션으로 원자 저장해야 한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const ACT1_BOSS_ID = 'blood_lord';
export const ACT1_BOSS_ALIASES = Object.freeze({ azgorath: ACT1_BOSS_ID, blood_lord: ACT1_BOSS_ID });
export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const RECEIPT_PREFIX = 'act1_quest:';
export const MAX_LEDGER_ENTRIES = 1000;
export const MAX_ACTIVE_QUESTS = 5;
export const MAX_LEVEL = 60;

export const QUEST_ZONES = Object.freeze([
  'arden_castle', 'goddess_shrine', 'blood_wasteland', 'cursed_forest',
  'catacombs', 'blood_corridor', 'abyss_altar',
]);

// 목표 유형별 등록 대상. 유형-대상 불일치(예: talk+몬스터)는 거부한다.
export const OBJECTIVE_TARGETS = Object.freeze({
  talk: Object.freeze(['gate_captain', 'innkeeper', 'guild_clerk', 'shrine_priest']),
  reach: Object.freeze(['blood_wasteland', 'cursed_forest', 'catacombs', 'abyss_altar']),
  defeat: Object.freeze(['blood_wolf', 'bandit', 'catacombs_warden', 'blood_lord']),
  collect: Object.freeze(['moon_herb', 'rusty_key', 'iron_ore']),
  deliver: Object.freeze(['iron_ore', 'prayer_candle', 'moon_herb']),
  interact: Object.freeze(['goddess_shrine', 'tainted_altar', 'catacombs_seal']),
});
export const OBJECTIVE_TYPES = Object.freeze(Object.keys(OBJECTIVE_TARGETS));

const q = (id, kind, titleKo, descKo, zone, minLevel, objectiveType, targetId, quantity, prereqIds, silver, xp, finale = false) =>
  Object.freeze({
    id, kind, titleKo, descKo, zone, minLevel,
    objective: Object.freeze({ type: objectiveType, targetId, quantity }),
    prereqIds: Object.freeze([...prereqIds]), silver, xp, finale,
  });

export const ACT1_QUESTS = Object.freeze([
  q('main_01_ashen_gate', 'main', '잿빛 성문 도착', '아르덴 성문에서 경비대장을 만나 보고하라.', 'arden_castle', 1, 'talk', 'gate_captain', 1, [], 50, 100),
  q('main_02_goddess_prayer', 'main', '여신 성소 기도', '초코 여신 성소에서 축복 기도를 올려라.', 'goddess_shrine', 1, 'interact', 'goddess_shrine', 1, ['main_01_ashen_gate'], 50, 100),
  q('main_03_wasteland_scout', 'main', '피의 황무지 정찰', '피의 황무지 입구까지 나아가 흔적을 확인하라.', 'blood_wasteland', 2, 'reach', 'blood_wasteland', 1, ['main_02_goddess_prayer'], 80, 150),
  q('main_04_blood_wolves', 'main', '오염된 늑대 처치', '피의 황무지를 배회하는 오염된 늑대를 처치하라.', 'blood_wasteland', 2, 'defeat', 'blood_wolf', 5, ['main_03_wasteland_scout'], 120, 200),
  q('main_05_cursed_forest', 'main', '저주받은 숲 진입', '저주받은 숲 깊숙이 들어가 오염의 근원을 찾아라.', 'cursed_forest', 3, 'reach', 'cursed_forest', 1, ['main_04_blood_wolves'], 120, 200),
  q('main_06_tainted_altar', 'main', '오염된 제단 정화', '숲 속 오염된 제단을 정화해 봉인의 실마리를 얻어라.', 'cursed_forest', 3, 'interact', 'tainted_altar', 1, ['main_05_cursed_forest'], 180, 300),
  q('main_07_catacombs_seal', 'main', '카타콤 봉인 해제', '카타콤 입구의 봉인을 해제하고 지하로 내려가라.', 'catacombs', 4, 'interact', 'catacombs_seal', 1, ['main_06_tainted_altar'], 200, 350),
  q('main_08_corridor_warden', 'main', '피의 회랑 파수꾼', '피의 회랑을 지키는 카타콤 파수꾼을 쓰러뜨려라.', 'blood_corridor', 4, 'defeat', 'catacombs_warden', 1, ['main_07_catacombs_seal'], 300, 450),
  q('main_09_blood_lord', 'main', '아즈고라스 격파', '심연 제단에서 피의 군주 아즈고라스를 격파하라.', 'abyss_altar', 5, 'defeat', 'blood_lord', 1, ['main_08_corridor_warden'], 1000, 800, true),
  q('side_01_smith_errand', 'side', '대장간 심부름', '대장장이에게 철광석을 모아 전달하라.', 'arden_castle', 1, 'deliver', 'iron_ore', 3, ['main_01_ashen_gate'], 60, 80),
  q('side_02_inn_rumor', 'side', '여관 소문 수집', '여관 주인에게 마을에 도는 소문을 들어라.', 'arden_castle', 1, 'talk', 'innkeeper', 1, ['main_02_goddess_prayer'], 40, 60),
  q('side_03_moon_herbs', 'side', '달빛 약초 수집', '피의 황무지에서 달빛 약초를 모아라.', 'blood_wasteland', 2, 'collect', 'moon_herb', 5, ['main_03_wasteland_scout'], 90, 120),
  q('side_04_bandit_escort', 'side', '상단 호위', '상단을 노리는 산적을 물리쳐 길을 열어라.', 'blood_wasteland', 2, 'defeat', 'bandit', 4, ['main_03_wasteland_scout'], 110, 150),
  q('side_05_rusty_key', 'side', '녹슨 열쇠 찾기', '저주받은 숲 어딘가의 녹슨 열쇠를 찾아라.', 'cursed_forest', 3, 'collect', 'rusty_key', 1, ['main_05_cursed_forest'], 130, 180),
  q('side_06_shrine_pilgrimage', 'side', '성소 순례 촛불', '기도 촛불을 여신 성소에 바쳐 순례를 마치라.', 'goddess_shrine', 3, 'deliver', 'prayer_candle', 1, ['side_02_inn_rumor', 'main_05_cursed_forest'], 150, 200),
]);

const QUEST_BY_ID = new Map(ACT1_QUESTS.map((x) => [x.id, x]));
const ZONE_SET = new Set(QUEST_ZONES);
const HANGUL_RE = /[가-힣]/;
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;

function fail(reason, extra = {}) {
  return { ok: false, reason, silver: 0, xp: 0, duplicate: false, ...extra };
}

// descriptor 전용 스냅샷: getter를 실행하지 않고 sparse/accessor/비평면 객체를 거부한다.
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

function exactKeys(obj, allowed) {
  return Object.keys(obj).every((k) => allowed.includes(k));
}

export function receiptIdFor(questId) {
  return typeof questId === 'string' && QUEST_BY_ID.has(questId) ? `${RECEIPT_PREFIX}${questId}` : null;
}

export function getQuest(questId) {
  return typeof questId === 'string' ? (QUEST_BY_ID.get(questId) ?? null) : null;
}

export function listQuests(kind) {
  if (kind === undefined) return [...ACT1_QUESTS];
  if (kind !== 'main' && kind !== 'side') return [];
  return ACT1_QUESTS.filter((x) => x.kind === kind);
}

function validateQuestShape(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return fail('quest-shape');
  if (!exactKeys(x, ['id', 'kind', 'titleKo', 'descKo', 'zone', 'minLevel', 'objective', 'prereqIds', 'silver', 'xp', 'finale'])) return fail('quest-keys');
  if (typeof x.id !== 'string' || !ID_RE.test(x.id)) return fail('quest-id');
  if (x.kind !== 'main' && x.kind !== 'side') return fail('quest-kind');
  if (typeof x.titleKo !== 'string' || !HANGUL_RE.test(x.titleKo) || x.titleKo.length > 30) return fail('quest-title');
  if (typeof x.descKo !== 'string' || !HANGUL_RE.test(x.descKo) || x.descKo.length > 90) return fail('quest-desc');
  if (!ZONE_SET.has(x.zone)) return fail('quest-zone');
  if (!Number.isSafeInteger(x.minLevel) || x.minLevel < 1 || x.minLevel > 10) return fail('quest-level');
  const o = x.objective;
  if (!o || typeof o !== 'object' || Array.isArray(o) || !exactKeys(o, ['type', 'targetId', 'quantity'])) return fail('objective-shape');
  if (!Object.prototype.hasOwnProperty.call(OBJECTIVE_TARGETS, o.type)) return fail('objective-type');
  if (!OBJECTIVE_TARGETS[o.type].includes(o.targetId)) return fail('objective-target-mismatch');
  if (!Number.isSafeInteger(o.quantity) || o.quantity < 1 || o.quantity > 20) return fail('objective-quantity');
  if (!Array.isArray(x.prereqIds) || x.prereqIds.length > 4) return fail('quest-prereq-shape');
  if (new Set(x.prereqIds).size !== x.prereqIds.length) return fail('quest-prereq-duplicate');
  for (const p of x.prereqIds) {
    if (typeof p !== 'string' || !QUEST_BY_ID.has(p) || p === x.id) return fail('quest-prereq-unregistered');
  }
  const silverCap = x.kind === 'main' ? 1000 : 300;
  const xpCap = x.kind === 'main' ? 800 : 300;
  if (!Number.isSafeInteger(x.silver) || x.silver < 0 || x.silver > silverCap) return fail('quest-silver-cap');
  if (!Number.isSafeInteger(x.xp) || x.xp < 0 || x.xp > xpCap) return fail('quest-xp-cap');
  if (typeof x.finale !== 'boolean') return fail('quest-finale-type');
  if (x.finale !== (x.id === 'main_09_blood_lord')) return fail('quest-finale-spec');
  if ((o.targetId === ACT1_BOSS_ID) !== x.finale) return fail('quest-boss-target-spec');
  return { ok: true };
}

export function validateQuest(raw) {
  const s = snapshot(raw);
  if (!s.ok) return fail('quest-snapshot');
  const shape = validateQuestShape(s.value);
  if (!shape.ok) return shape;
  const known = QUEST_BY_ID.get(s.value.id);
  if (!known) return fail('quest-unregistered');
  if (JSON.stringify(s.value) !== JSON.stringify(known)) return fail('quest-spec-mismatch');
  return { ok: true, quest: known };
}

export function validateCatalog(quests = ACT1_QUESTS) {
  const s = snapshot(quests);
  if (!s.ok || !Array.isArray(s.value) || s.value.length !== ACT1_QUESTS.length) return fail('catalog-shape');
  const seen = new Set();
  let main = 0;
  let side = 0;
  for (let i = 0; i < s.value.length; i += 1) {
    const x = s.value[i];
    const v = validateQuest(x);
    if (!v.ok) return v;
    if (x.id !== ACT1_QUESTS[i].id) return fail('catalog-order');
    if (seen.has(x.id)) return fail('catalog-duplicate');
    // 선행 퀘스트는 카탈로그에서 먼저 등장해야 한다(순환 차단).
    for (const p of x.prereqIds) {
      if (!seen.has(p)) return fail('catalog-prereq-order');
      if (QUEST_BY_ID.get(p).minLevel > x.minLevel) return fail('catalog-prereq-level');
    }
    seen.add(x.id);
    if (x.kind === 'main') main += 1; else side += 1;
  }
  if (main !== 9 || side !== 6) return fail('catalog-kind-count');
  return { ok: true, count: ACT1_QUESTS.length, main, side };
}

// 완료 목록: 등록 ID·중복 없음·선행조건 폐쇄(위조 완료 거부)
function parseCompleted(value) {
  if (value === undefined) return { ok: true, ids: [], set: new Set() };
  if (!Array.isArray(value) || value.length > ACT1_QUESTS.length) return { ok: false, reason: 'completed-shape' };
  const set = new Set();
  for (const id of value) {
    if (typeof id !== 'string' || !QUEST_BY_ID.has(id)) return { ok: false, reason: 'completed-unregistered' };
    if (set.has(id)) return { ok: false, reason: 'completed-duplicate' };
    set.add(id);
  }
  for (const id of set) {
    for (const p of QUEST_BY_ID.get(id).prereqIds) {
      if (!set.has(p)) return { ok: false, reason: 'completed-prereq-forged' };
    }
  }
  return { ok: true, ids: [...value], set };
}

function parseActive(value, completedSet) {
  if (value === undefined) return { ok: true, ids: [], set: new Set() };
  if (!Array.isArray(value) || value.length > MAX_ACTIVE_QUESTS) return { ok: false, reason: 'active-shape' };
  const set = new Set();
  for (const id of value) {
    if (typeof id !== 'string' || !QUEST_BY_ID.has(id)) return { ok: false, reason: 'active-unregistered' };
    if (set.has(id)) return { ok: false, reason: 'active-duplicate' };
    if (completedSet.has(id)) return { ok: false, reason: 'active-already-completed' };
    set.add(id);
  }
  return { ok: true, ids: [...value], set };
}

// 공통 장부: 타 시스템 영수증은 무시하고, 자체 영수증만 형식·중복을 검증한다.
function parseClaimed(value) {
  if (value === undefined) return { ok: true, own: new Set(), total: 0 };
  if (!Array.isArray(value) || value.length > MAX_LEDGER_ENTRIES) return { ok: false, reason: 'claimed-shape' };
  const own = new Set();
  for (const r of value) {
    if (typeof r !== 'string' || r.length === 0 || r.length > 128) return { ok: false, reason: 'claimed-entry' };
    if (r.startsWith(RECEIPT_PREFIX)) {
      const questId = r.slice(RECEIPT_PREFIX.length);
      if (!QUEST_BY_ID.has(questId)) return { ok: false, reason: 'claimed-forged' };
      if (own.has(r)) return { ok: false, reason: 'claimed-duplicate' };
      own.add(r);
    }
  }
  return { ok: true, own, total: value.length };
}

function parseRecords(value) {
  if (value === undefined) return { ok: true, set: new Set() };
  if (!Array.isArray(value) || value.length > MAX_LEDGER_ENTRIES) return { ok: false, reason: 'records-shape' };
  const set = new Set();
  for (const r of value) {
    if (typeof r !== 'string' || r.length === 0 || r.length > 128) return { ok: false, reason: 'records-entry' };
    if (set.has(r)) return { ok: false, reason: 'records-duplicate' };
    set.add(r);
  }
  return { ok: true, set };
}

function parseLevel(value) {
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_LEVEL;
}

export function planAvailable(raw) {
  const s = snapshot(raw);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return fail('input-snapshot');
  const input = s.value;
  if (!exactKeys(input, ['level', 'completedQuestIds', 'activeQuestIds'])) return fail('input-keys');
  if (!parseLevel(input.level)) return fail('level-invalid');
  const completed = parseCompleted(input.completedQuestIds);
  if (!completed.ok) return fail(completed.reason);
  const active = parseActive(input.activeQuestIds, completed.set);
  if (!active.ok) return fail(active.reason);
  const available = [];
  const locked = [];
  for (const quest of ACT1_QUESTS) {
    if (completed.set.has(quest.id) || active.set.has(quest.id)) continue;
    const missing = quest.prereqIds.filter((p) => !completed.set.has(p));
    if (missing.length > 0) locked.push({ id: quest.id, reason: 'prereq-missing', missing });
    else if (input.level < quest.minLevel) locked.push({ id: quest.id, reason: 'level-insufficient', minLevel: quest.minLevel });
    else available.push(quest.id);
  }
  return {
    ok: true, available, locked,
    activeSlotsFree: MAX_ACTIVE_QUESTS - active.ids.length,
    completedCount: completed.ids.length, totalCount: ACT1_QUESTS.length,
  };
}

export function planAccept(raw) {
  const s = snapshot(raw);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return fail('input-snapshot');
  const input = s.value;
  if (!exactKeys(input, ['questId', 'level', 'completedQuestIds', 'activeQuestIds'])) return fail('input-keys');
  const quest = getQuest(input.questId);
  if (!quest) return fail('quest-unregistered');
  if (!parseLevel(input.level)) return fail('level-invalid');
  const completed = parseCompleted(input.completedQuestIds);
  if (!completed.ok) return fail(completed.reason);
  const active = parseActive(input.activeQuestIds, completed.set);
  if (!active.ok) return fail(active.reason);
  if (completed.set.has(quest.id)) return fail('already-completed');
  if (active.set.has(quest.id)) return fail('already-active');
  const missing = quest.prereqIds.filter((p) => !completed.set.has(p));
  if (missing.length > 0) return fail('prereq-missing', { missing });
  if (input.level < quest.minLevel) return fail('level-insufficient', { minLevel: quest.minLevel });
  if (active.ids.length >= MAX_ACTIVE_QUESTS) return fail('active-cap');
  return {
    ok: true, questId: quest.id, duplicate: false,
    nextActiveQuestIds: [...active.ids, quest.id],
    saveAtomically: ['activeQuestIds'],
  };
}

export function planComplete(raw) {
  const s = snapshot(raw);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return fail('input-snapshot');
  const input = s.value;
  // 외부 receiptId 주입으로 중복 검사를 우회할 수 없다. 영수증 키는 내부 고정 생성.
  if (!exactKeys(input, ['questId', 'level', 'completedQuestIds', 'claimedReceiptIds', 'records', 'objectiveCount'])) return fail('input-keys');
  const quest = getQuest(input.questId);
  if (!quest) return fail('quest-unregistered');
  if (!parseLevel(input.level)) return fail('level-invalid');
  if (!Number.isSafeInteger(input.objectiveCount) || input.objectiveCount < 0 || input.objectiveCount > 10000) return fail('objective-count-invalid');
  const completed = parseCompleted(input.completedQuestIds);
  if (!completed.ok) return fail(completed.reason);
  const claimed = parseClaimed(input.claimedReceiptIds);
  if (!claimed.ok) return fail(claimed.reason);
  const records = parseRecords(input.records);
  if (!records.ok) return fail(records.reason);

  const receiptId = receiptIdFor(quest.id);
  // 완료 기록이나 영수증 중 하나라도 있으면 재지급하지 않는다(부분 상태 포함).
  if (completed.set.has(quest.id) || claimed.own.has(receiptId)) {
    return {
      ok: true, questId: quest.id, duplicate: true, silver: 0, xp: 0, receiptId,
      partialState: completed.set.has(quest.id) !== claimed.own.has(receiptId),
    };
  }
  const missing = quest.prereqIds.filter((p) => !completed.set.has(p));
  if (missing.length > 0) return fail('prereq-missing', { missing });
  if (input.level < quest.minLevel) return fail('level-insufficient', { minLevel: quest.minLevel });
  if (input.objectiveCount < quest.objective.quantity) {
    return fail('objective-incomplete', { remaining: quest.objective.quantity - input.objectiveCount });
  }
  // 피날레는 실제 전투가 남긴 정본 처치 기록이 있을 때만 완료된다. 기록을 새로 만들지 않는다.
  if (quest.finale && !records.set.has(BOSS_DEFEAT_RECORD)) {
    return fail('boss-record-missing', { requiresRecord: BOSS_DEFEAT_RECORD, grantsRecord: null });
  }
  // 성공 반환 전에 저장 가능 여부를 검사한다(ok인데 저장 불가인 상태 금지).
  if (claimed.total >= MAX_LEDGER_ENTRIES) return fail('save-capacity');
  return {
    ok: true, questId: quest.id, duplicate: false,
    silver: quest.silver, xp: quest.xp, receiptId,
    grantsRecord: null,
    requiresRecord: quest.finale ? BOSS_DEFEAT_RECORD : null,
    nextCompletedQuestIds: [...completed.ids, quest.id],
    saveAtomically: ['completedQuestIds', 'claimedReceiptIds', 'silver', 'xp'],
  };
}
