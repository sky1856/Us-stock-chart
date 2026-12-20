// AAA6 — 펫·탈것(군마·은빛 늑대·서리매 등) 수집 및 탑승 속도/스탯 보너스 로직
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 수집 지급은 영수증+보유 목록을 같은 저장 단위로 묶는 원자 저장 규격(atomicSaveRequired)을 따른다.
export const VERIFICATION_LEVELS = Object.freeze({ data: 'module-qa-only', integration: 'not-verified', device: 'not-verified' });
export const GRADES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
export const KINDS = Object.freeze(['mount', 'pet']);
export const STATS = Object.freeze(['attack', 'defense', 'maxHp', 'critChance', 'moveSpeed', 'goldFind']);
export const SOURCES = Object.freeze(['vendor', 'quest_reward', 'boss_drop', 'achievement', 'season_pass', 'crafting']);
export const ZONES = Object.freeze(['arden_town', 'blood_wasteland', 'cursed_forest', 'harbor_fortress', 'snow_highlands', 'catacombs', 'dungeon_interior']);
export const MOUNT_FORBIDDEN_ZONES = Object.freeze(['catacombs', 'dungeon_interior']);
export const CAPS = Object.freeze({
  level: 60, baseSpeed: 20, finalSpeed: 30,
  mountSpeedPctByGrade: Object.freeze({ common: 20, uncommon: 30, rare: 45, epic: 60, legendary: 80, mythic: 100 }),
  petBonusPctByGrade: Object.freeze({ common: 1, uncommon: 2, rare: 3, epic: 5, legendary: 7, mythic: 10 }),
  mountBonusPct: 3, priceSilver: 1000000, trisDesktop: 20000, trisMobile: 8000, meshes: 12,
});
const GRADE_SET = new Set(GRADES), KIND_SET = new Set(KINDS), STAT_SET = new Set(STATS),
  SOURCE_SET = new Set(SOURCES), ZONE_SET = new Set(ZONES), FORBIDDEN = new Set(MOUNT_FORBIDDEN_ZONES);
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/, KO_RE = /^[가-힣][가-힣 ]{0,19}$/;

// descriptor 전용 스냅샷: getter는 호출하지 않고 거부(fail-closed)
function snap(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const own = Object.getOwnPropertyNames(obj);
  if (own.length !== keys.length || !keys.every(k => own.includes(k))) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (!d || !('value' in d)) return null;
    out[k] = d.value;
  }
  return out;
}
function snapArray(arr, max) {
  if (!Array.isArray(arr) || arr.length > max) return null;
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const d = Object.getOwnPropertyDescriptor(arr, String(i));
    if (!d || !('value' in d)) return null; // sparse/accessor 거부
    out.push(d.value);
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

const M = (id, nameKo, grade, speedPct, stat, bonusPct, requiredLevel, source, priceSilver, td, tm, meshes) => Object.freeze({
  id, nameKo, kind: 'mount', grade, speedPct, bonus: Object.freeze({ stat, bonusPct }),
  requiredLevel, source, priceSilver, render: Object.freeze({ trisDesktop: td, trisMobile: tm, meshes }),
});
const P = (id, nameKo, grade, stat, bonusPct, requiredLevel, source, priceSilver, td, tm, meshes) => Object.freeze({
  id, nameKo, kind: 'pet', grade, speedPct: 0, bonus: Object.freeze({ stat, bonusPct }),
  requiredLevel, source, priceSilver, render: Object.freeze({ trisDesktop: td, trisMobile: tm, meshes }),
});
export const MOUNTS = Object.freeze([
  M('mount_pack_mule', '짐노새', 'common', 20, 'maxHp', 1, 1, 'vendor', 500, 6000, 2400, 4),
  M('mount_town_horse', '마을 말', 'common', 20, 'moveSpeed', 1, 5, 'vendor', 1200, 7000, 2800, 5),
  M('mount_salt_camel', '소금 낙타', 'uncommon', 30, 'goldFind', 2, 10, 'vendor', 3500, 8000, 3200, 5),
  M('mount_warhorse', '군마', 'rare', 45, 'attack', 3, 20, 'quest_reward', 0, 10000, 4000, 6),
  M('mount_silver_wolf', '은빛 늑대', 'rare', 45, 'critChance', 3, 22, 'boss_drop', 0, 9000, 3600, 5),
  M('mount_harbor_seahorse', '항구 해마', 'rare', 40, 'defense', 2, 24, 'achievement', 0, 8500, 3400, 6),
  M('mount_frost_stag', '서리 사슴', 'epic', 60, 'maxHp', 3, 32, 'quest_reward', 0, 12000, 4800, 7),
  M('mount_shadow_panther', '그림자 표범', 'epic', 60, 'critChance', 3, 34, 'boss_drop', 0, 11000, 4400, 6),
  M('mount_ember_boar', '잿불 멧돼지', 'epic', 55, 'attack', 3, 36, 'crafting', 0, 11500, 4600, 7),
  M('mount_frost_hawk', '서리매', 'legendary', 80, 'moveSpeed', 3, 42, 'season_pass', 0, 14000, 5600, 8),
  M('mount_storm_drake', '폭풍 비룡', 'legendary', 80, 'attack', 3, 45, 'boss_drop', 0, 16000, 6400, 9),
  M('mount_abyss_steed', '심연의 준마', 'mythic', 100, 'critChance', 3, 50, 'achievement', 0, 18000, 7200, 10),
]);
export const PETS = Object.freeze([
  P('pet_salt_mouse', '소금 쥐', 'common', 'goldFind', 1, 1, 'vendor', 300, 1500, 600, 3),
  P('pet_town_cat', '마을 고양이', 'common', 'critChance', 1, 3, 'vendor', 600, 1800, 700, 3),
  P('pet_lantern_firefly', '등불 반딧불이', 'uncommon', 'maxHp', 2, 8, 'crafting', 0, 900, 360, 2),
  P('pet_harbor_gull', '항구 갈매기', 'uncommon', 'moveSpeed', 2, 12, 'quest_reward', 0, 2000, 800, 3),
  P('pet_forest_fox', '숲 여우', 'rare', 'critChance', 3, 18, 'achievement', 0, 2600, 1000, 4),
  P('pet_snow_owl', '눈 올빼미', 'rare', 'attack', 3, 26, 'quest_reward', 0, 2400, 960, 4),
  P('pet_ember_sprite', '잿불 요정', 'epic', 'attack', 5, 30, 'boss_drop', 0, 3000, 1200, 5),
  P('pet_frost_sprite', '서리 요정', 'epic', 'defense', 5, 32, 'boss_drop', 0, 3000, 1200, 5),
  P('pet_golden_beetle', '황금 딱정벌레', 'epic', 'goldFind', 5, 35, 'season_pass', 0, 2200, 880, 4),
  P('pet_storm_whelp', '폭풍 새끼용', 'legendary', 'attack', 7, 42, 'season_pass', 0, 4500, 1800, 6),
  P('pet_holy_dove', '성광 비둘기', 'legendary', 'maxHp', 7, 44, 'achievement', 0, 3500, 1400, 5),
  P('pet_abyss_imp', '심연 임프', 'mythic', 'critChance', 10, 50, 'boss_drop', 0, 5000, 2000, 6),
]);
export const CATALOG = Object.freeze([...MOUNTS, ...PETS]);
const BY_ID = new Map(CATALOG.map(e => [e.id, e]));

export function validateEntry(entry) {
  const e = snap(entry, ['id', 'nameKo', 'kind', 'grade', 'speedPct', 'bonus', 'requiredLevel', 'source', 'priceSilver', 'render']);
  if (!e) return { ok: false, reason: 'shape' };
  if (typeof e.id !== 'string' || !ID_RE.test(e.id)) return { ok: false, reason: 'id' };
  if (typeof e.nameKo !== 'string' || !KO_RE.test(e.nameKo)) return { ok: false, reason: 'nameKo' };
  if (!KIND_SET.has(e.kind) || !GRADE_SET.has(e.grade) || !SOURCE_SET.has(e.source)) return { ok: false, reason: 'enum' };
  if (!isInt(e.requiredLevel, 1, CAPS.level) || !isInt(e.priceSilver, 0, CAPS.priceSilver)) return { ok: false, reason: 'numbers' };
  if (e.source === 'vendor' && e.priceSilver <= 0) return { ok: false, reason: 'vendor-price' };
  if (e.source !== 'vendor' && e.priceSilver !== 0) return { ok: false, reason: 'nonvendor-price' };
  const b = snap(e.bonus, ['stat', 'bonusPct']);
  if (!b || !STAT_SET.has(b.stat) || !isNum(b.bonusPct, 0, 100)) return { ok: false, reason: 'bonus' };
  const r = snap(e.render, ['trisDesktop', 'trisMobile', 'meshes']);
  if (!r || !isInt(r.trisDesktop, 0, CAPS.trisDesktop) || !isInt(r.trisMobile, 0, CAPS.trisMobile)
    || r.trisMobile > r.trisDesktop || !isInt(r.meshes, 1, CAPS.meshes)) return { ok: false, reason: 'render' };
  if (e.kind === 'mount') {
    if (!isNum(e.speedPct, 1, CAPS.mountSpeedPctByGrade[e.grade])) return { ok: false, reason: 'mount-speed' };
    if (b.bonusPct > CAPS.mountBonusPct) return { ok: false, reason: 'mount-bonus-cap' };
  } else {
    if (e.speedPct !== 0) return { ok: false, reason: 'pet-speed' };
    if (b.bonusPct > CAPS.petBonusPctByGrade[e.grade] || b.bonusPct <= 0) return { ok: false, reason: 'pet-bonus-cap' };
  }
  return { ok: true };
}
export function validateCatalog(list = CATALOG) {
  const arr = snapArray(list, 200);
  if (!arr || arr.length === 0) return { ok: false, reason: 'shape' };
  const ids = new Set(), names = new Set();
  for (const e of arr) {
    const v = validateEntry(e);
    if (!v.ok) return v;
    if (ids.has(e.id) || names.has(e.nameKo)) return { ok: false, reason: 'duplicate' };
    ids.add(e.id); names.add(e.nameKo);
  }
  return { ok: true, count: arr.length };
}
export function getEntry(id) { return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null; }
export function listEntries(kind) {
  if (kind === undefined) return CATALOG;
  return KIND_SET.has(kind) ? Object.freeze(CATALOG.filter(e => e.kind === kind)) : Object.freeze([]);
}
function ownedSet(ownedIds) {
  const arr = snapArray(ownedIds, 500);
  if (!arr) return null;
  const s = new Set();
  for (const id of arr) { if (!getEntry(id) || s.has(id)) return null; s.add(id); }
  return s;
}
// 수집 계획: 영수증 중복·이미 보유 시 지급 0. 실제 지급은 보유+영수증 원자 저장 전제.
export function planCollect(input) {
  const i = snap(input, ['entryId', 'level', 'ownedIds', 'receiptId', 'claimedReceiptIds']);
  if (!i) return { ok: false, reason: 'shape' };
  const e = getEntry(i.entryId);
  if (!e) return { ok: false, reason: 'unknown-entry' };
  if (!isInt(i.level, 1, CAPS.level)) return { ok: false, reason: 'level' };
  if (typeof i.receiptId !== 'string' || !ID_RE.test(i.receiptId)) return { ok: false, reason: 'receipt' };
  const owned = ownedSet(i.ownedIds);
  const claimed = snapArray(i.claimedReceiptIds, 10000);
  if (!owned || !claimed || claimed.some(c => typeof c !== 'string' || !ID_RE.test(c))) return { ok: false, reason: 'lists' };
  if (claimed.includes(i.receiptId)) return { ok: true, granted: false, reason: 'duplicate-receipt', entryId: e.id };
  if (owned.has(e.id)) return { ok: true, granted: false, reason: 'already-owned', entryId: e.id };
  if (i.level < e.requiredLevel) return { ok: false, reason: 'level-gate', requiredLevel: e.requiredLevel };
  return { ok: true, granted: true, entryId: e.id, kind: e.kind, receiptId: i.receiptId, atomicSaveRequired: true };
}
// 탑승 계획: 보유·구역·전투 상태 대조, 최종 속도 상한 클램프
export function planMount(input) {
  const i = snap(input, ['mountId', 'ownedIds', 'zoneId', 'inCombat', 'baseSpeed']);
  if (!i) return { ok: false, reason: 'shape' };
  const e = getEntry(i.mountId);
  if (!e || e.kind !== 'mount') return { ok: false, reason: 'unknown-mount' };
  const owned = ownedSet(i.ownedIds);
  if (!owned) return { ok: false, reason: 'owned' };
  if (!owned.has(e.id)) return { ok: false, reason: 'not-owned' };
  if (!ZONE_SET.has(i.zoneId)) return { ok: false, reason: 'zone' };
  if (FORBIDDEN.has(i.zoneId)) return { ok: false, reason: 'mount-forbidden-zone' };
  if (typeof i.inCombat !== 'boolean') return { ok: false, reason: 'combat-flag' };
  if (i.inCombat) return { ok: false, reason: 'in-combat' };
  if (!isNum(i.baseSpeed, 0.1, CAPS.baseSpeed)) return { ok: false, reason: 'base-speed' };
  const raw = i.baseSpeed * (1 + e.speedPct / 100);
  return { ok: true, mountId: e.id, speedPct: e.speedPct, finalSpeed: Math.min(raw, CAPS.finalSpeed), bonus: e.bonus };
}
// 펫 장착 계획: 보유 펫 1마리만 활성, 보너스 반환
export function planPetEquip(input) {
  const i = snap(input, ['petId', 'ownedIds', 'activePetId']);
  if (!i) return { ok: false, reason: 'shape' };
  const e = getEntry(i.petId);
  if (!e || e.kind !== 'pet') return { ok: false, reason: 'unknown-pet' };
  const owned = ownedSet(i.ownedIds);
  if (!owned) return { ok: false, reason: 'owned' };
  if (!owned.has(e.id)) return { ok: false, reason: 'not-owned' };
  if (i.activePetId !== null && (!getEntry(i.activePetId) || getEntry(i.activePetId).kind !== 'pet' || !owned.has(i.activePetId)))
    return { ok: false, reason: 'active-pet-forged' };
  return { ok: true, petId: e.id, replacedPetId: i.activePetId === e.id ? null : i.activePetId, bonus: e.bonus };
}
