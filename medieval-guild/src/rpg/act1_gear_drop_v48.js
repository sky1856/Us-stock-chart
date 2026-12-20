// BBB6 — 1막 전용 장비 30종(일반~전설) 이름·한글 설명·드롭 테이블 팩
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 드롭 추첨은 주입된 rng(함수 또는 {next()})만 사용하고, 잘못된 rng 출력에서는 대체 지급하지 않는다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});
export const GRADES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
export const GRADE_COUNTS = Object.freeze({ common: 8, uncommon: 7, rare: 6, epic: 5, legendary: 4 });
export const SLOTS = Object.freeze(['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'belt', 'amulet', 'ring']);
export const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const STATS = Object.freeze(['attack', 'defense', 'hp', 'critPct', 'movePct', 'attackSpeedPct', 'resistPct']);
export const ZONES = Object.freeze(['blood_wasteland', 'cursed_forest', 'catacombs', 'abyss_altar']);
// 드롭 출처 유형 → 허용 출처 등록 목록 (미등록 유형/출처 거부). 1막 보스 단일 ID는 blood_lord.
export const DROP_SOURCES = Object.freeze({
  normal: Object.freeze(['wasteland_raider', 'cursed_wolf', 'catacomb_skeleton', 'altar_acolyte']),
  elite: Object.freeze(['blood_captain', 'forest_witch', 'catacomb_warden']),
  boss: Object.freeze(['blood_lord']),
  chest: Object.freeze(['wasteland_cache', 'forest_shrine_chest', 'catacomb_vault', 'altar_offering']),
});
export const SOURCE_TYPES = Object.freeze(Object.keys(DROP_SOURCES));
// 출처별 '드롭 없음' 가중치 (장비 가중치와 합쳐 정규화)
export const NO_DROP_WEIGHT = Object.freeze({ normal: 600, elite: 250, boss: 0, chest: 100 });
export const CAPS = Object.freeze({
  levelReq: 20,
  statByGrade: Object.freeze({ common: 12, uncommon: 20, rare: 32, epic: 56, legendary: 72 }),
  totalStatByGrade: Object.freeze({ common: 20, uncommon: 36, rare: 58, epic: 100, legendary: 140 }),
  chancePctByGrade: Object.freeze({ common: 40, uncommon: 25, rare: 12, epic: 5, legendary: 1.5 }),
  weight: 1000,
  luckPct: 100,
});
const GRADE_SET = new Set(GRADES), SLOT_SET = new Set(SLOTS),
  CLASS_SET = new Set(CLASSES), STAT_SET = new Set(STATS), ZONE_SET = new Set(ZONES);

// G(id, 이름, 설명, 등급, 슬롯, 직업목록, 요구레벨, 스탯, 드롭[출처유형, 출처, 구역, 가중치, 확률%])
const G = (id, nameKo, descKo, grade, slot, classes, levelReq, stats, drop) => Object.freeze({
  id, nameKo, descKo, grade, slot, levelReq,
  classes: Object.freeze(classes.slice()),
  stats: Object.freeze({ ...stats }),
  drop: Object.freeze({ sourceType: drop[0], sourceId: drop[1], zoneId: drop[2], weight: drop[3], chancePct: drop[4] }),
});
const ALL = ['warrior', 'mage', 'rogue', 'ranger'];
export const GEAR = Object.freeze([
  // 일반 8
  G('gear_rusty_sword', '녹슨 검', '아르덴 경비병이 쓰던 낡은 검이다.', 'common', 'weapon', ['warrior'], 1, { attack: 6 }, ['normal', 'wasteland_raider', 'blood_wasteland', 120, 30]),
  G('gear_wooden_bow', '나무 활', '황야 사냥꾼의 투박한 활이다.', 'common', 'weapon', ['ranger'], 1, { attack: 5, critPct: 2 }, ['normal', 'wasteland_raider', 'blood_wasteland', 110, 28]),
  G('gear_apprentice_staff', '견습 지팡이', '연금술사가 빌려준 초보 지팡이다.', 'common', 'weapon', ['mage'], 1, { attack: 5 }, ['normal', 'altar_acolyte', 'abyss_altar', 100, 25]),
  G('gear_short_dagger', '짧은 단검', '손에 익으면 제법 날카롭다.', 'common', 'weapon', ['rogue'], 1, { attack: 4, attackSpeedPct: 4 }, ['normal', 'cursed_wolf', 'cursed_forest', 110, 28]),
  G('gear_padded_vest', '누비 조끼', '소금 포대를 뜯어 만든 조끼다.', 'common', 'chest', ALL, 2, { defense: 4, hp: 8 }, ['normal', 'wasteland_raider', 'blood_wasteland', 100, 26]),
  G('gear_leather_cap', '가죽 모자', '비바람을 막아주는 모자다.', 'common', 'helm', ALL, 2, { defense: 3, hp: 5 }, ['normal', 'cursed_wolf', 'cursed_forest', 95, 24]),
  G('gear_worn_boots', '닳은 장화', '황야를 건너온 흔적이 남아 있다.', 'common', 'boots', ALL, 3, { defense: 2, movePct: 3 }, ['chest', 'wasteland_cache', 'blood_wasteland', 90, 22]),
  G('gear_copper_ring', '구리 반지', '마을 대장장이의 연습작이다.', 'common', 'ring', ALL, 3, { hp: 10 }, ['chest', 'wasteland_cache', 'blood_wasteland', 85, 20]),
  // 고급 7
  G('gear_salt_steel_sword', '소금강철 검', '소금 결정으로 담금질한 검이다.', 'uncommon', 'weapon', ['warrior'], 5, { attack: 12, critPct: 3 }, ['normal', 'catacomb_skeleton', 'catacombs', 80, 18]),
  G('gear_thorn_bow', '가시 활', '저주받은 숲의 가시나무로 만들었다.', 'uncommon', 'weapon', ['ranger'], 5, { attack: 11, critPct: 5 }, ['normal', 'cursed_wolf', 'cursed_forest', 78, 17]),
  G('gear_ember_wand', '잿불 완드', '끝에서 잿불이 깜빡인다.', 'uncommon', 'weapon', ['mage'], 6, { attack: 12, attackSpeedPct: 3 }, ['elite', 'forest_witch', 'cursed_forest', 60, 12]),
  G('gear_wolf_fang_dagger', '늑대송곳니 단검', '저주받은 늑대의 송곳니를 갈았다.', 'uncommon', 'weapon', ['rogue'], 6, { attack: 10, critPct: 6 }, ['elite', 'forest_witch', 'cursed_forest', 58, 11]),
  G('gear_chain_mail', '사슬 갑옷', '카타콤에서 건진 사슬 갑옷이다.', 'uncommon', 'chest', ['warrior', 'ranger'], 7, { defense: 10, hp: 18 }, ['normal', 'catacomb_skeleton', 'catacombs', 70, 15]),
  G('gear_scout_gloves', '정찰병 장갑', '활시위를 당기기 좋게 길들였다.', 'uncommon', 'gloves', ['ranger', 'rogue'], 7, { attack: 4, attackSpeedPct: 6 }, ['chest', 'forest_shrine_chest', 'cursed_forest', 66, 14]),
  G('gear_salt_amulet', '소금 부적', '소금 결정이 악의를 밀어낸다.', 'uncommon', 'amulet', ALL, 8, { resistPct: 8, hp: 12 }, ['chest', 'forest_shrine_chest', 'cursed_forest', 62, 13]),
  // 희귀 6
  G('gear_blood_captain_blade', '혈대장 검', '피의 대장이 휘두르던 검이다.', 'rare', 'weapon', ['warrior'], 10, { attack: 24, critPct: 6 }, ['elite', 'blood_captain', 'blood_wasteland', 40, 8]),
  G('gear_moonwood_bow', '달빛나무 활', '달빛을 머금은 나무로 깎았다.', 'rare', 'weapon', ['ranger'], 10, { attack: 22, critPct: 9 }, ['elite', 'forest_witch', 'cursed_forest', 38, 7.5]),
  G('gear_grave_lantern_staff', '묘지등 지팡이', '죽은 자의 등불이 길을 밝힌다.', 'rare', 'weapon', ['mage'], 11, { attack: 25, resistPct: 5 }, ['elite', 'catacomb_warden', 'catacombs', 36, 7]),
  G('gear_shadow_step_boots', '그림자걸음 장화', '발소리가 그림자에 묻힌다.', 'rare', 'boots', ['rogue', 'ranger'], 11, { defense: 8, movePct: 10, critPct: 4 }, ['chest', 'catacomb_vault', 'catacombs', 44, 9]),
  G('gear_warden_shield', '파수꾼 방패', '카타콤 파수꾼의 문장이 새겨졌다.', 'rare', 'offhand', ['warrior'], 12, { defense: 20, hp: 30 }, ['elite', 'catacomb_warden', 'catacombs', 34, 6.5]),
  G('gear_ashen_belt', '잿빛 허리띠', '잿빛 성문 수비대의 허리띠다.', 'rare', 'belt', ALL, 12, { defense: 9, hp: 26, resistPct: 6 }, ['chest', 'catacomb_vault', 'catacombs', 42, 8.5]),
  // 영웅 5
  G('gear_catacomb_king_helm', '카타콤 왕의 투구', '봉인된 왕의 투구에서 한기가 샌다.', 'epic', 'helm', ['warrior', 'mage'], 14, { defense: 26, hp: 44, resistPct: 10 }, ['elite', 'catacomb_warden', 'catacombs', 16, 3]),
  G('gear_witch_heart_amulet', '마녀심장 목걸이', '숲 마녀의 심장이 아직 뛴다.', 'epic', 'amulet', ['mage', 'rogue'], 14, { attack: 20, critPct: 10, hp: 30 }, ['elite', 'forest_witch', 'cursed_forest', 15, 2.8]),
  G('gear_blood_oath_gloves', '피의 맹세 장갑', '피로 맺은 맹세가 손끝에 남았다.', 'epic', 'gloves', ['warrior', 'rogue'], 15, { attack: 18, attackSpeedPct: 12, critPct: 8 }, ['elite', 'blood_captain', 'blood_wasteland', 15, 2.8]),
  G('gear_abyss_touched_chest', '심연에 닿은 흉갑', '심연의 냉기가 갑옷을 감싼다.', 'epic', 'chest', ALL, 16, { defense: 34, hp: 52, resistPct: 12 }, ['chest', 'altar_offering', 'abyss_altar', 18, 3.5]),
  G('gear_seal_breaker_ring', '봉인파쇄 반지', '카타콤 봉인을 건드린 반지다.', 'epic', 'ring', ALL, 16, { attack: 16, critPct: 12, movePct: 6 }, ['chest', 'altar_offering', 'abyss_altar', 17, 3.2]),
  // 전설 4
  G('gear_azgorath_fang_blade', '아즈고라스 송곳니검', '피의 군주의 송곳니로 벼린 검이다.', 'legendary', 'weapon', ['warrior', 'rogue'], 18, { attack: 58, critPct: 14, attackSpeedPct: 10 }, ['boss', 'blood_lord', 'abyss_altar', 30, 1.2]),
  G('gear_azgorath_heart_bow', '아즈고라스 심장활', '심장의 박동이 화살을 이끈다.', 'legendary', 'weapon', ['ranger'], 18, { attack: 54, critPct: 18, movePct: 8 }, ['boss', 'blood_lord', 'abyss_altar', 24, 1]),
  G('gear_abyss_oracle_staff', '심연 신탁 지팡이', '심연의 속삭임이 주문을 완성한다.', 'legendary', 'weapon', ['mage'], 19, { attack: 60, resistPct: 16, hp: 40 }, ['boss', 'blood_lord', 'abyss_altar', 24, 1]),
  G('gear_dark_salt_crown', '다크 솔트 왕관', '검은 소금 결정으로 만든 왕관이다.', 'legendary', 'helm', ALL, 20, { defense: 40, hp: 70, critPct: 10, resistPct: 14 }, ['boss', 'blood_lord', 'abyss_altar', 18, 0.8]),
]);
export const GEAR_IDS = Object.freeze(GEAR.map(g => g.id));
const GEAR_SET = new Set(GEAR_IDS);

// ---- fail-closed descriptor snapshot (getter 미실행, 비열거 접근자·심볼 키 포함 거부) ----
function isPlain(o) { if (!o || typeof o !== 'object' || Array.isArray(o)) return false; const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; }
function snap(v, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return { ok: true, value: v };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false };
  if (Array.isArray(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    if (Object.getOwnPropertySymbols(v).length) return { ok: false };
    const names = Object.getOwnPropertyNames(v);
    if (names.length !== v.length + 1) return { ok: false }; // 인덱스 + length 외 속성 거부(sparse 포함)
    const out = [];
    for (let i = 0; i < v.length; i++) { const d = Object.getOwnPropertyDescriptor(v, i); if (!d || !('value' in d)) return { ok: false }; const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out.push(s.value); }
    seen.delete(v); return { ok: true, value: out };
  }
  if (isPlain(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    if (Object.getOwnPropertySymbols(v).length) return { ok: false };
    const out = {};
    for (const k of Object.getOwnPropertyNames(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return { ok: false };
      const d = Object.getOwnPropertyDescriptor(v, k); if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out[k] = s.value;
    }
    seen.delete(v); return { ok: true, value: out };
  }
  return { ok: false };
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const exactKeys = (o, keys) => { const ks = Object.keys(o); return ks.length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(o, k)); };
const KO_NAME = /^[가-힣]+(?: [가-힣]+)*$/;
const KO_DESC = /^[가-힣0-9 ,.·'"]+$/;
const ID_RE = /^gear_[a-z0-9_]+$/;
const fail = reason => ({ ok: false, reason });

function validateGearSnap(g) {
  if (!isPlain(g) || !exactKeys(g, ['id', 'nameKo', 'descKo', 'grade', 'slot', 'classes', 'levelReq', 'stats', 'drop'])) return fail('gear_shape');
  if (typeof g.id !== 'string' || !ID_RE.test(g.id)) return fail('id');
  if (typeof g.nameKo !== 'string' || g.nameKo.length < 2 || g.nameKo.length > 20 || !KO_NAME.test(g.nameKo)) return fail('nameKo');
  if (typeof g.descKo !== 'string' || g.descKo.length < 5 || g.descKo.length > 80 || !KO_DESC.test(g.descKo) || !/[가-힣]/.test(g.descKo)) return fail('descKo');
  if (!GRADE_SET.has(g.grade)) return fail('grade');
  if (!SLOT_SET.has(g.slot)) return fail('slot');
  if (!Array.isArray(g.classes) || g.classes.length < 1 || g.classes.length > CLASSES.length) return fail('classes');
  if (new Set(g.classes).size !== g.classes.length || !g.classes.every(c => CLASS_SET.has(c))) return fail('classes');
  if (!isInt(g.levelReq, 1, CAPS.levelReq)) return fail('levelReq');
  if (!isPlain(g.stats)) return fail('stats');
  const statKeys = Object.keys(g.stats);
  if (statKeys.length < 1 || statKeys.length > STATS.length) return fail('stats');
  let total = 0;
  for (const k of statKeys) {
    if (!STAT_SET.has(k)) return fail('stat_key');
    if (!isNum(g.stats[k], 1, CAPS.statByGrade[g.grade])) return fail('stat_value');
    total += g.stats[k];
  }
  if (total > CAPS.totalStatByGrade[g.grade]) return fail('stat_total');
  const d = g.drop;
  if (!isPlain(d) || !exactKeys(d, ['sourceType', 'sourceId', 'zoneId', 'weight', 'chancePct'])) return fail('drop_shape');
  if (!Object.prototype.hasOwnProperty.call(DROP_SOURCES, d.sourceType)) return fail('sourceType');
  if (!DROP_SOURCES[d.sourceType].includes(d.sourceId)) return fail('sourceId');
  if (!ZONE_SET.has(d.zoneId)) return fail('zoneId');
  if (!isInt(d.weight, 1, CAPS.weight)) return fail('weight');
  if (!isNum(d.chancePct, 0.01, CAPS.chancePctByGrade[g.grade])) return fail('chancePct');
  // 전설은 보스 전용, 일반은 보스에서 나오지 않는다
  if (g.grade === 'legendary' && d.sourceType !== 'boss') return fail('legendary_source');
  if (g.grade === 'common' && d.sourceType === 'boss') return fail('common_source');
  return { ok: true };
}
export function validateGear(gear) {
  const s = snap(gear); if (!s.ok) return fail('snapshot');
  return validateGearSnap(s.value);
}
export function validateCatalog(catalog = GEAR) {
  const s = snap(catalog); if (!s.ok || !Array.isArray(s.value)) return fail('snapshot');
  const list = s.value;
  if (list.length !== 30) return fail('count');
  const ids = new Set(), names = new Set(), gradeCount = {}, slots = new Set(), classes = new Set(), zones = new Set();
  for (const g of list) {
    const v = validateGearSnap(g); if (!v.ok) return v;
    if (ids.has(g.id) || names.has(g.nameKo)) return fail('duplicate');
    ids.add(g.id); names.add(g.nameKo);
    gradeCount[g.grade] = (gradeCount[g.grade] || 0) + 1;
    slots.add(g.slot); g.classes.forEach(c => classes.add(c)); zones.add(g.drop.zoneId);
  }
  for (const grade of GRADES) if (gradeCount[grade] !== GRADE_COUNTS[grade]) return fail('grade_count');
  if (slots.size !== SLOTS.length) return fail('slot_coverage');
  if (classes.size !== CLASSES.length) return fail('class_coverage');
  if (zones.size !== ZONES.length) return fail('zone_coverage');
  return { ok: true, count: 30, gradeCount };
}
export function getGear(id) {
  if (typeof id !== 'string' || !GEAR_SET.has(id)) return null;
  return GEAR.find(g => g.id === id) || null;
}
export function listGear(filter = {}) {
  const s = snap(filter); if (!s.ok || !isPlain(s.value)) return null;
  const f = s.value;
  if (!Object.keys(f).every(k => ['grade', 'slot', 'classId', 'zoneId', 'sourceType'].includes(k))) return null;
  if ('grade' in f && !GRADE_SET.has(f.grade)) return null;
  if ('slot' in f && !SLOT_SET.has(f.slot)) return null;
  if ('classId' in f && !CLASS_SET.has(f.classId)) return null;
  if ('zoneId' in f && !ZONE_SET.has(f.zoneId)) return null;
  if ('sourceType' in f && !Object.prototype.hasOwnProperty.call(DROP_SOURCES, f.sourceType)) return null;
  return GEAR.filter(g =>
    (!('grade' in f) || g.grade === f.grade) &&
    (!('slot' in f) || g.slot === f.slot) &&
    (!('classId' in f) || g.classes.includes(f.classId)) &&
    (!('zoneId' in f) || g.drop.zoneId === f.zoneId) &&
    (!('sourceType' in f) || g.drop.sourceType === f.sourceType));
}
function validateSourceQuery(q) {
  if (!isPlain(q) || !exactKeys(q, ['sourceType', 'sourceId', 'zoneId', 'playerLevel'])) return fail('query_shape');
  if (!Object.prototype.hasOwnProperty.call(DROP_SOURCES, q.sourceType)) return fail('sourceType');
  if (!DROP_SOURCES[q.sourceType].includes(q.sourceId)) return fail('sourceId');
  if (!ZONE_SET.has(q.zoneId)) return fail('zoneId');
  if (!isInt(q.playerLevel, 1, 60)) return fail('playerLevel');
  return { ok: true };
}
function eligibleEntries(q) {
  return GEAR.filter(g => g.drop.sourceType === q.sourceType && g.drop.sourceId === q.sourceId &&
    g.drop.zoneId === q.zoneId && g.levelReq <= q.playerLevel);
}
// 출처 드롭 테이블: 장비 가중치 + 드롭 없음 가중치를 정규화한 확률(%) 목록
export function planDropTable(query) {
  const s = snap(query); if (!s.ok) return fail('snapshot');
  const v = validateSourceQuery(s.value); if (!v.ok) return v;
  const entries = eligibleEntries(s.value);
  const noDrop = NO_DROP_WEIGHT[s.value.sourceType];
  const totalWeight = noDrop + entries.reduce((a, g) => a + g.drop.weight, 0);
  if (totalWeight <= 0) return fail('no_eligible');
  return {
    ok: true, totalWeight,
    noDropPct: Math.round((noDrop / totalWeight) * 10000) / 100,
    entries: entries.map(g => ({ gearId: g.id, grade: g.grade, weight: g.drop.weight, pct: Math.round((g.drop.weight / totalWeight) * 10000) / 100 })),
  };
}
// rng는 함수 또는 {next()} — descriptor로만 취득해 getter를 실행하지 않는다
function extractRng(input) {
  if (typeof input === 'function') return input;
  if (!isPlain(input)) return null;
  if (Object.getOwnPropertySymbols(input).length) return null;
  for (const k of Object.getOwnPropertyNames(input)) {
    const d = Object.getOwnPropertyDescriptor(input, k);
    if (!d || !('value' in d)) return null;
  }
  const d = Object.getOwnPropertyDescriptor(input, 'next');
  if (!d || !('value' in d) || typeof d.value !== 'function') return null;
  return () => d.value.call(input);
}
function rollDrop(q, rngFn) {
  const entries = eligibleEntries(q);
  const noDrop = NO_DROP_WEIGHT[q.sourceType];
  const totalWeight = noDrop + entries.reduce((a, g) => a + g.drop.weight, 0);
  if (totalWeight <= 0 || entries.length === 0) return fail('no_eligible');
  let r;
  try { r = rngFn(); } catch { return fail('rng_threw'); }
  if (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r >= 1) return fail('rng_output');
  let cursor = r * totalWeight;
  if (cursor < noDrop) return { ok: true, dropped: false, gearId: null };
  cursor -= noDrop;
  for (const g of entries) {
    if (cursor < g.drop.weight) return { ok: true, dropped: true, gearId: g.id, grade: g.grade };
    cursor -= g.drop.weight;
  }
  return fail('rng_output'); // 도달 불가(부동소수 경계) — 대체 지급 없음
}
// 순수 추첨 계획. 실제 지급·저장은 본편이 영수증과 원자 저장해야 한다.
export function planDrop(input) {
  if (!isPlain(input)) return fail('shape');
  const rngDesc = Object.getOwnPropertyDescriptor(input, 'rng');
  if (!rngDesc || !('value' in rngDesc)) return fail('rng');
  const rngFn = extractRng(rngDesc.value); if (!rngFn) return fail('rng');
  const rest = {};
  for (const k of Object.getOwnPropertyNames(input)) {
    if (k === 'rng') continue;
    const d = Object.getOwnPropertyDescriptor(input, k);
    if (!d || !('value' in d)) return fail('snapshot');
    rest[k] = d.value;
  }
  const s = snap(rest); if (!s.ok) return fail('snapshot');
  const v = validateSourceQuery(s.value); if (!v.ok) return v;
  return rollDrop(s.value, rngFn);
}
// 영수증 멱등 지급 계획: 중복 영수증이면 rng를 호출하지 않고 지급 0. 보상+영수증 원자 저장 규격 포함.
export function planDropClaim(input) {
  if (!isPlain(input)) return fail('shape');
  const rngDesc = Object.getOwnPropertyDescriptor(input, 'rng');
  if (!rngDesc || !('value' in rngDesc)) return fail('rng');
  const rngFn = extractRng(rngDesc.value); if (!rngFn) return fail('rng');
  const rest = {};
  for (const k of Object.getOwnPropertyNames(input)) {
    if (k === 'rng') continue;
    const d = Object.getOwnPropertyDescriptor(input, k);
    if (!d || !('value' in d)) return fail('snapshot');
    rest[k] = d.value;
  }
  const s = snap(rest); if (!s.ok || !isPlain(s.value)) return fail('snapshot');
  const q = s.value;
  if (!exactKeys(q, ['sourceType', 'sourceId', 'zoneId', 'playerLevel', 'receiptId', 'claimedReceiptIds'])) return fail('query_shape');
  if (typeof q.receiptId !== 'string' || q.receiptId.length < 1 || q.receiptId.length > 128) return fail('receiptId');
  if (!Array.isArray(q.claimedReceiptIds) || q.claimedReceiptIds.length > 10000) return fail('claimedReceiptIds');
  if (!q.claimedReceiptIds.every(x => typeof x === 'string' && x.length >= 1 && x.length <= 128)) return fail('claimedReceiptIds');
  if (new Set(q.claimedReceiptIds).size !== q.claimedReceiptIds.length) return fail('claimedReceiptIds');
  const v = validateSourceQuery({ sourceType: q.sourceType, sourceId: q.sourceId, zoneId: q.zoneId, playerLevel: q.playerLevel });
  if (!v.ok) return v;
  if (q.claimedReceiptIds.includes(q.receiptId)) {
    return { ok: true, duplicate: true, dropped: false, gearId: null, receiptId: q.receiptId };
  }
  const rolled = rollDrop(q, rngFn);
  if (!rolled.ok) return rolled;
  return {
    ...rolled, duplicate: false, receiptId: q.receiptId,
    saveAtomically: Object.freeze(['receiptId', 'gearId']),
  };
}
