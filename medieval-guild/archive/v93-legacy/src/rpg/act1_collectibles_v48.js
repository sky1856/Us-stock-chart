// BBB9: 1막 도감·수집품·숨겨진 열쇠 15종 보상 데이터 (신규 독립 모듈)
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·밸런스 미검증.
// 오염 입력은 descriptor 스냅샷으로 fail-closed 처리한다(getter 미실행).

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const CATEGORIES = Object.freeze(['codex', 'relic', 'hidden_key']);
export const ZONES = Object.freeze([
  'arden_town', 'blood_wasteland', 'cursed_forest',
  'catacomb', 'blood_corridor', 'abyss_altar',
]);
export const GRADES = Object.freeze(['common', 'rare', 'epic', 'legendary']);
// 등급별 보상 밴드(은화/도감 점수). 밴드 밖 수치는 위조로 거부한다.
export const GRADE_BANDS = Object.freeze({
  common: Object.freeze({ silverMin: 20, silverMax: 60, pointsMin: 5, pointsMax: 10 }),
  rare: Object.freeze({ silverMin: 80, silverMax: 200, pointsMin: 12, pointsMax: 20 }),
  epic: Object.freeze({ silverMin: 250, silverMax: 600, pointsMin: 24, pointsMax: 36 }),
  legendary: Object.freeze({ silverMin: 800, silverMax: 1500, pointsMin: 40, pointsMax: 50 }),
});
// 획득 조건 유형별 허용 대상 등록 목록. 유형-대상 불일치는 거부한다.
export const CONDITION_TARGETS = Object.freeze({
  explore_zone: ZONES,
  defeat_enemy: Object.freeze(['blood_wolf', 'cursed_treant', 'catacomb_skeleton', 'blood_cultist', 'abyss_acolyte']),
  talk_npc: Object.freeze(['gate_captain', 'alchemist', 'merchant', 'innkeeper', 'town_guard']),
  open_chest: Object.freeze(['town_well_chest', 'wasteland_wagon_chest', 'forest_shrine_chest', 'catacomb_vault_chest', 'corridor_blood_chest']),
  solve_gimmick: Object.freeze(['catacomb_rune_door', 'corridor_blood_seal', 'altar_abyss_rune']),
  defeat_boss: Object.freeze(['blood_lord']),
});
// 숨겨진 열쇠가 여는 문 등록 목록. 열쇠 1개당 문 1개, 중복 금지.
export const DOORS = Object.freeze([
  'town_sewer_door', 'wasteland_ruin_door', 'forest_root_door',
  'catacomb_vault_door', 'corridor_secret_door',
]);
// 수집 마일스톤(누적 개수) 보상. 영수증 1회 지급·중복 0·원자 저장 규격.
export const MILESTONES = Object.freeze([
  Object.freeze({ id: 'collect_5', requiredCount: 5, silver: 300, codexPoints: 20 }),
  Object.freeze({ id: 'collect_10', requiredCount: 10, silver: 800, codexPoints: 40 }),
  Object.freeze({ id: 'collect_15', requiredCount: 15, silver: 2000, codexPoints: 80 }),
]);

const ENTRY_KEYS = ['id', 'nameKo', 'descKo', 'hintKo', 'category', 'zone', 'grade', 'condition', 'doorId', 'silver', 'codexPoints'];
const CONDITION_KEYS = ['type', 'targetId'];
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const RECEIPT_RE = /^[A-Za-z0-9][A-Za-z0-9_:-]{3,79}$/;
// 한글 이름/설명만 허용(영문·숫자 이름 거부). 설명은 문장부호 허용.
const NAME_RE = /^[가-힣]+(?: [가-힣]+)*$/;
const TEXT_RE = /^[가-힣]+(?:[ 가-힣·,.']*[가-힣.])?$/;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// descriptor 전용 스냅샷: accessor(getter/setter)는 호출 없이 거부, 허용 키 밖 키도 거부.
function snapshotObject(value, allowedKeys) {
  if (!isPlainObject(value)) return null;
  let descriptors;
  try { descriptors = Object.getOwnPropertyDescriptors(value); } catch { return null; }
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const desc = descriptors[key];
    if (!('value' in desc)) return null; // getter 미실행
    out[key] = desc.value;
  }
  return out;
}

// 배열 스냅샷: sparse(구멍)·accessor 원소·과대 길이는 거부.
function snapshotArray(value, maxLen) {
  if (!Array.isArray(value)) return null;
  let descriptors;
  try { descriptors = Object.getOwnPropertyDescriptors(value); } catch { return null; }
  const lenDesc = descriptors.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return null;
  const out = [];
  for (let i = 0; i < len; i++) {
    const desc = descriptors[String(i)];
    if (!desc || !('value' in desc)) return null; // 구멍/accessor 거부
    out.push(desc.value);
  }
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= len) return null;
  }
  return out;
}

function isIntIn(v, min, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}
function inList(list, v) {
  return typeof v === 'string' && list.includes(v);
}

export function validateCollectible(rawEntry) {
  const e = snapshotObject(rawEntry, ENTRY_KEYS);
  if (!e) return { ok: false, reason: 'invalid_entry' };
  if (typeof e.id !== 'string' || !ID_RE.test(e.id)) return { ok: false, reason: 'invalid_id' };
  if (typeof e.nameKo !== 'string' || e.nameKo.length > 24 || !NAME_RE.test(e.nameKo)) return { ok: false, reason: 'invalid_name' };
  if (typeof e.descKo !== 'string' || e.descKo.length < 8 || e.descKo.length > 90 || !TEXT_RE.test(e.descKo)) return { ok: false, reason: 'invalid_desc' };
  if (typeof e.hintKo !== 'string' || e.hintKo.length < 6 || e.hintKo.length > 60 || !TEXT_RE.test(e.hintKo)) return { ok: false, reason: 'invalid_hint' };
  if (!inList(CATEGORIES, e.category)) return { ok: false, reason: 'invalid_category' };
  if (!inList(ZONES, e.zone)) return { ok: false, reason: 'invalid_zone' };
  if (!inList(GRADES, e.grade)) return { ok: false, reason: 'invalid_grade' };
  const cond = snapshotObject(e.condition, CONDITION_KEYS);
  if (!cond || !Object.prototype.hasOwnProperty.call(CONDITION_TARGETS, cond.type)) {
    return { ok: false, reason: 'invalid_condition_type' };
  }
  if (!inList(CONDITION_TARGETS[cond.type], cond.targetId)) return { ok: false, reason: 'condition_target_mismatch' };
  // 숨겨진 열쇠만 문을 열고, 열쇠는 반드시 등록된 문을 연다.
  if (e.category === 'hidden_key') {
    if (!inList(DOORS, e.doorId)) return { ok: false, reason: 'invalid_door' };
  } else if (e.doorId !== null) {
    return { ok: false, reason: 'door_only_for_hidden_key' };
  }
  const band = GRADE_BANDS[e.grade];
  if (!isIntIn(e.silver, band.silverMin, band.silverMax)) return { ok: false, reason: 'silver_out_of_band' };
  if (!isIntIn(e.codexPoints, band.pointsMin, band.pointsMax)) return { ok: false, reason: 'points_out_of_band' };
  return { ok: true, entry: Object.freeze({ ...e, condition: Object.freeze({ ...cond }) }) };
}

function entry(id, nameKo, descKo, hintKo, category, zone, grade, type, targetId, doorId, silver, codexPoints) {
  return Object.freeze({
    id, nameKo, descKo, hintKo, category, zone, grade,
    condition: Object.freeze({ type, targetId }), doorId, silver, codexPoints,
  });
}

// 도감 5 · 수집품 5 · 숨겨진 열쇠 5 = 15종. 1막 전 구역 커버.
export const COLLECTIBLES = Object.freeze([
  // 도감(codex)
  entry('codex_arden_gate', '아르덴 성문 도감', '잿빛 성문의 문양과 수호 기사단의 기록을 모은 도감이다.', '성문지기에게 성의 역사를 물어보자.', 'codex', 'arden_town', 'common', 'talk_npc', 'gate_captain', null, 40, 8),
  entry('codex_blood_wolf', '피의 늑대 도감', '황무지를 떠도는 피의 늑대의 습성과 약점을 적었다.', '황무지에서 늑대 무리를 처치하자.', 'codex', 'blood_wasteland', 'common', 'defeat_enemy', 'blood_wolf', null, 50, 10),
  entry('codex_cursed_treant', '저주받은 나무 도감', '오염된 숲의 거목이 품은 저주의 근원을 기록했다.', '숲 깊은 곳의 거목을 쓰러뜨리자.', 'codex', 'cursed_forest', 'rare', 'defeat_enemy', 'cursed_treant', null, 140, 16),
  entry('codex_catacomb_rites', '카타콤 장례 도감', '지하묘지의 장례 의식과 봉인 문양을 정리한 도감이다.', '카타콤 제단의 룬을 풀어보자.', 'codex', 'catacomb', 'rare', 'solve_gimmick', 'catacomb_rune_door', null, 180, 18),
  entry('codex_blood_lord', '피의 군주 도감', '심연 제단에서 깨어난 피의 군주의 진명을 새긴 도감이다.', '피의 군주를 처치한 자만이 읽을 수 있다.', 'codex', 'abyss_altar', 'legendary', 'defeat_boss', 'blood_lord', null, 1200, 48),
  // 수집품(relic)
  entry('relic_ash_coin', '잿빛 주화', '초코 여신이 강림한 날 떨어졌다는 잿빛 주화다.', '마을 우물 아래 상자를 열어보자.', 'relic', 'arden_town', 'common', 'open_chest', 'town_well_chest', null, 60, 10),
  entry('relic_wagon_bell', '상단 마차 방울', '황무지에서 사라진 상단 마차에 달려 있던 방울이다.', '부서진 마차 잔해를 뒤져보자.', 'relic', 'blood_wasteland', 'rare', 'open_chest', 'wasteland_wagon_chest', null, 160, 16),
  entry('relic_forest_amulet', '숲의 부적', '오염된 제단에 바쳐졌던 이끼 낀 부적이다.', '숲속 제단의 상자를 열어보자.', 'relic', 'cursed_forest', 'rare', 'open_chest', 'forest_shrine_chest', null, 200, 20),
  entry('relic_corridor_chalice', '피의 성배', '피의 회랑 제단에서 쓰이던 검붉은 성배다.', '회랑의 피 묻은 상자를 열어보자.', 'relic', 'blood_corridor', 'epic', 'open_chest', 'corridor_blood_chest', null, 500, 32),
  entry('relic_abyss_shard', '심연의 파편', '심연 제단의 봉인이 깨지며 떨어진 검은 파편이다.', '제단의 심연 룬을 해제하자.', 'relic', 'abyss_altar', 'epic', 'solve_gimmick', 'altar_abyss_rune', null, 600, 36),
  // 숨겨진 열쇠(hidden_key)
  entry('key_town_sewer', '하수도 열쇠', '아르덴 성 아래 하수도로 통하는 녹슨 열쇠다.', '여관 주인이 잃어버린 물건을 찾아주자.', 'hidden_key', 'arden_town', 'common', 'talk_npc', 'innkeeper', 'town_sewer_door', 30, 6),
  entry('key_wasteland_ruin', '폐허 열쇠', '황무지 폐허의 잠긴 문을 여는 돌 열쇠다.', '폐허 주변의 광신도를 처치하자.', 'hidden_key', 'blood_wasteland', 'rare', 'defeat_enemy', 'blood_cultist', 'wasteland_ruin_door', 120, 14),
  entry('key_forest_root', '뿌리 열쇠', '거목 뿌리가 얽힌 문을 여는 나무 열쇠다.', '저주받은 숲을 끝까지 탐험하자.', 'hidden_key', 'cursed_forest', 'rare', 'explore_zone', 'cursed_forest', 'forest_root_door', 150, 16),
  entry('key_catacomb_vault', '묘지 금고 열쇠', '카타콤 금고실의 봉인을 여는 은 열쇠다.', '금고실 상자에서 열쇠를 찾자.', 'hidden_key', 'catacomb', 'epic', 'open_chest', 'catacomb_vault_chest', 'catacomb_vault_door', 350, 28),
  entry('key_corridor_secret', '회랑 비밀 열쇠', '피의 회랑 비밀방으로 통하는 검은 열쇠다.', '회랑의 피의 봉인을 해제하자.', 'hidden_key', 'blood_corridor', 'epic', 'solve_gimmick', 'corridor_blood_seal', 'corridor_secret_door', 450, 30),
]);

export function validateCatalog(rawList) {
  const list = snapshotArray(rawList, 64);
  if (!list) return { ok: false, reason: 'invalid_catalog' };
  if (list.length !== 15) return { ok: false, reason: 'catalog_must_be_15' };
  const ids = new Set(); const names = new Set(); const doors = new Set();
  const byCategory = { codex: 0, relic: 0, hidden_key: 0 };
  const zonesSeen = new Set();
  for (const raw of list) {
    const r = validateCollectible(raw);
    if (!r.ok) return r;
    const e = r.entry;
    if (ids.has(e.id)) return { ok: false, reason: 'duplicate_id' };
    if (names.has(e.nameKo)) return { ok: false, reason: 'duplicate_name' };
    ids.add(e.id); names.add(e.nameKo);
    byCategory[e.category] += 1;
    zonesSeen.add(e.zone);
    if (e.doorId !== null) {
      if (doors.has(e.doorId)) return { ok: false, reason: 'duplicate_door' };
      doors.add(e.doorId);
    }
  }
  if (byCategory.codex !== 5 || byCategory.relic !== 5 || byCategory.hidden_key !== 5) {
    return { ok: false, reason: 'category_must_be_5_each' };
  }
  if (doors.size !== DOORS.length) return { ok: false, reason: 'all_doors_must_have_key' };
  for (const zone of ZONES) {
    if (!zonesSeen.has(zone)) return { ok: false, reason: 'zone_not_covered' };
  }
  return { ok: true, count: list.length, byCategory };
}

const BY_ID = new Map(COLLECTIBLES.map((e) => [e.id, e]));

export function getCollectible(id) {
  if (typeof id !== 'string') return null;
  return BY_ID.get(id) ?? null;
}

export function listCollectibles(rawFilter) {
  if (rawFilter === undefined) return [...COLLECTIBLES];
  const f = snapshotObject(rawFilter, ['category', 'zone', 'grade']);
  if (!f) return null;
  if (f.category !== undefined && !inList(CATEGORIES, f.category)) return null;
  if (f.zone !== undefined && !inList(ZONES, f.zone)) return null;
  if (f.grade !== undefined && !inList(GRADES, f.grade)) return null;
  return COLLECTIBLES.filter((e) =>
    (f.category === undefined || e.category === f.category) &&
    (f.zone === undefined || e.zone === f.zone) &&
    (f.grade === undefined || e.grade === f.grade));
}

// 보유 목록 스냅샷: 등록 ID만, 중복 금지.
function snapshotOwned(rawOwnedIds) {
  const arr = snapshotArray(rawOwnedIds, 15);
  if (!arr) return null;
  const set = new Set();
  for (const id of arr) {
    if (typeof id !== 'string' || !BY_ID.has(id) || set.has(id)) return null;
    set.add(id);
  }
  return set;
}

function snapshotReceiptIds(rawIds) {
  const arr = snapshotArray(rawIds, 512);
  if (!arr) return null;
  const set = new Set();
  for (const id of arr) {
    if (typeof id !== 'string' || !RECEIPT_RE.test(id) || set.has(id)) return null;
    set.add(id);
  }
  return set;
}

export function collectionProgress(rawOwnedIds) {
  const owned = snapshotOwned(rawOwnedIds);
  if (!owned) return { ok: false, reason: 'invalid_owned' };
  const byCategory = { codex: 0, relic: 0, hidden_key: 0 };
  const byZone = {};
  for (const zone of ZONES) byZone[zone] = 0;
  for (const id of owned) {
    const e = BY_ID.get(id);
    byCategory[e.category] += 1;
    byZone[e.zone] += 1;
  }
  return {
    ok: true,
    ownedCount: owned.size,
    totalCount: COLLECTIBLES.length,
    percent: Math.floor((owned.size * 100) / COLLECTIBLES.length),
    byCategory,
    byZone,
    complete: owned.size === COLLECTIBLES.length,
  };
}

// 수집 계획: 조건 증거 대조 + 영수증 멱등. 보상과 영수증은 원자 저장해야 한다.
export function planCollect(rawInput) {
  const input = snapshotObject(rawInput, ['collectibleId', 'ownedIds', 'claimedReceiptIds', 'receiptId', 'evidence']);
  if (!input) return { ok: false, reason: 'invalid_input' };
  const target = getCollectible(input.collectibleId);
  if (!target) return { ok: false, reason: 'unknown_collectible' };
  const owned = snapshotOwned(input.ownedIds);
  if (!owned) return { ok: false, reason: 'invalid_owned' };
  const claimed = snapshotReceiptIds(input.claimedReceiptIds);
  if (!claimed) return { ok: false, reason: 'invalid_claimed_receipts' };
  if (typeof input.receiptId !== 'string' || !RECEIPT_RE.test(input.receiptId)) {
    return { ok: false, reason: 'invalid_receipt' };
  }
  if (claimed.has(input.receiptId)) {
    return { ok: true, status: 'duplicate_receipt', silver: 0, codexPoints: 0, ownedIds: [...owned] };
  }
  if (owned.has(target.id)) {
    return { ok: true, status: 'already_owned', silver: 0, codexPoints: 0, ownedIds: [...owned] };
  }
  const evidence = snapshotObject(input.evidence, ['type', 'targetId', 'recordId']);
  if (!evidence || evidence.type !== target.condition.type || evidence.targetId !== target.condition.targetId) {
    return { ok: false, reason: 'evidence_mismatch' };
  }
  if (typeof evidence.recordId !== 'string' || !RECEIPT_RE.test(evidence.recordId)) {
    return { ok: false, reason: 'invalid_evidence_record' };
  }
  return {
    ok: true,
    status: 'collect',
    collectibleId: target.id,
    silver: target.silver,
    codexPoints: target.codexPoints,
    doorId: target.doorId,
    ownedIds: [...owned, target.id],
    receiptId: input.receiptId,
    // 통합 조건: 보상 지급·보유 추가·영수증 기록을 한 번에 저장해야 중복 지급이 없다.
    atomicSave: Object.freeze(['silver', 'codexPoints', 'ownedIds', 'claimedReceiptIds']),
  };
}

// 마일스톤 보상 계획: 도달한 미수령 마일스톤 중 가장 낮은 단계부터 1회씩 지급.
export function planMilestone(rawInput) {
  const input = snapshotObject(rawInput, ['ownedIds', 'claimedMilestoneIds', 'claimedReceiptIds', 'receiptId']);
  if (!input) return { ok: false, reason: 'invalid_input' };
  const owned = snapshotOwned(input.ownedIds);
  if (!owned) return { ok: false, reason: 'invalid_owned' };
  const claimedMilestones = snapshotArray(input.claimedMilestoneIds, MILESTONES.length);
  if (!claimedMilestones) return { ok: false, reason: 'invalid_claimed_milestones' };
  const milestoneIds = new Set(MILESTONES.map((m) => m.id));
  const claimedSet = new Set();
  for (const id of claimedMilestones) {
    if (typeof id !== 'string' || !milestoneIds.has(id) || claimedSet.has(id)) {
      return { ok: false, reason: 'invalid_claimed_milestones' };
    }
    claimedSet.add(id);
  }
  // 위조 방지: 수령했다고 주장하는 마일스톤은 실제 보유 개수로 도달 가능해야 한다.
  for (const m of MILESTONES) {
    if (claimedSet.has(m.id) && owned.size < m.requiredCount) {
      return { ok: false, reason: 'forged_milestone_claim' };
    }
  }
  const claimed = snapshotReceiptIds(input.claimedReceiptIds);
  if (!claimed) return { ok: false, reason: 'invalid_claimed_receipts' };
  if (typeof input.receiptId !== 'string' || !RECEIPT_RE.test(input.receiptId)) {
    return { ok: false, reason: 'invalid_receipt' };
  }
  if (claimed.has(input.receiptId)) {
    return { ok: true, status: 'duplicate_receipt', silver: 0, codexPoints: 0 };
  }
  const next = MILESTONES.find((m) => owned.size >= m.requiredCount && !claimedSet.has(m.id));
  if (!next) return { ok: true, status: 'none', silver: 0, codexPoints: 0, ownedCount: owned.size };
  return {
    ok: true,
    status: 'claim',
    milestoneId: next.id,
    requiredCount: next.requiredCount,
    silver: next.silver,
    codexPoints: next.codexPoints,
    claimedMilestoneIds: [...claimedSet, next.id],
    receiptId: input.receiptId,
    atomicSave: Object.freeze(['silver', 'codexPoints', 'claimedMilestoneIds', 'claimedReceiptIds']),
  };
}
