// equipment_shield_slot.js — 방패(shield/offhand) 슬롯 정규화·호환 정책 (MUSE, 블록 DD3)
// 배정: PR #1 댓글 7859691147 (CHOCO), DOT 리뷰 7859552489 반영.
//
// 배경 (DOT 지적):
//  본편 src/dungeon/schema.js 의 DUNGEON_SLOTS 는
//  ['weapon','helmet','armor','gloves','ring','boots'] 6슬롯이라
//  normalizeDungeon() 이 equipped.shield 를 버리고, 3D 캐릭터의
//  L_ShieldSocket 은 항상 null 이 된다. 방패가 본편 장착 대상이
//  아닌 동안 검증 범위는 기존 소켓까지이고, 5번째(L_ShieldSocket)는
//  엔진 프리뷰로 구분해야 한다. 본편 방패 장착·저장·3D 렌더는
//  아직 미검증이다.
//
// 이 모듈의 역할 (본편 파일 수정 금지 → 어댑터/제안 형태):
//  1. shield 를 7번째 장착 슬롯으로 정규화하는 순수 정책.
//     'offhand' 는 입력 별칭으로 받아 canonical 'shield' 로 통일한다
//     (item_compare_score.js 의 offhand 표기와는 어댑터에서 변환).
//  2. 양손 무기 장착 시 방패 억제/해제, 한손 무기+방패 허용.
//  3. 구세이브 마이그레이션: shield 키가 없으면 shield:null 을
//     채우고 기존 6슬롯은 그대로 보존한다(방패 없음 상태 보존).
//  4. 중복 UID / 슬롯 불일치 / 별칭 충돌은 임의로 한쪽을 고르지
//     않고 fail-closed(해당 슬롯 null + issues 보고)로 처리한다.
//  5. 등급 해석 경계: 인스턴스는 {uid,itemId,lv} 만 저장되므로
//     등급은 카탈로그(itemId→template)에서 해석한다. 카탈로그에
//     없거나 등급이 잘못됐으면 'common(일반)'으로 가정하지 않고
//     grade:null + gradeSource 로 명시한다.
//  6. L_ShieldSocket 바인딩 계획: 방패 장착+한손 무기일 때만
//     bound:true. 빈 방패 슬롯에서 소켓이 null 인 것은 오류가
//     아니라 정상 상태(empty)다. 단, 본편 통합 전까지 이 바인딩은
//     engine_preview_only 범위이며 mainVerified:false 를 유지한다.
//
// 입력 형태:
//  dungeon: { equipped:{슬롯→uid|null}, inventory:[{uid,itemId,lv?,...}] }
//           또는 equipped 맵만 직접 전달 가능.
//  options: { catalog, inventory? }
//    catalog: itemId→template 맵 / Map / template 배열 / (itemId)=>template
//             template: { id?, slot, grade?|rarity?, hands?|twoHanded?, ... }
//    inventory 를 options 로 따로 줄 수도 있다. inventory 배열이
//    주어지면 엄격 검증(미존재 uid·슬롯 불일치 등 fail-closed),
//    없으면 슬롯 모양만 정규화하고 resolution 은 unverified 로 남긴다.
//
// 순수 ES 모듈: DOM·무작위·외부 상태 접근 없음. 입력 무변경.
// 오염 입력(null/NaN/문자열 숫자/__proto__ 키/던지는 getter 등)은
// 예외 없이 거부하거나 안전한 기본값으로 정규화한다.

/* ── 상수 ─────────────────────────────────────────────────────── */

// 본편 schema.js DUNGEON_SLOTS 사본. 본편이 바뀌면 함께 갱신.
export const MAIN_EQUIP_SLOTS = Object.freeze([
  'weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots',
]);
export const SHIELD_SLOT = 'shield';
// 통합 제안 슬롯 순서: 기존 6슬롯 뒤에 shield (기존 순서 불변).
export const EXTENDED_EQUIP_SLOTS = Object.freeze([...MAIN_EQUIP_SLOTS, SHIELD_SLOT]);
export const SLOT_ALIASES = Object.freeze({ offhand: 'shield', helm: 'helmet' });
export const SLOT_LABEL_KO = Object.freeze({
  weapon: '무기', helmet: '투구', armor: '갑옷', gloves: '장갑',
  ring: '반지', boots: '부츠', shield: '방패',
});

// 3D 캐릭터 소켓 이름. 본편 장착·저장·렌더 검증 전까지 프리뷰 범위.
export const SHIELD_SOCKET = 'L_ShieldSocket';
export const SHIELD_SOCKET_SCOPE = 'engine_preview_only';

// 본편 DUNGEON_GEAR 등급 어휘 (rules.js).
export const EQUIP_GRADES = Object.freeze(['common', 'rare', 'legendary']);
export const GRADE_LABEL_KO = Object.freeze({
  common: '일반', rare: '희귀', legendary: '전설',
});
// 뮤즈 items_legendary rarity → 본편 grade (rules.js MUSE_RARITY_TO_GRADE 사본).
export const RARITY_TO_GRADE = Object.freeze({
  common: 'common', magic: 'common', rare: 'rare', epic: 'rare', legendary: 'legendary',
});
export const MAX_ENHANCE_LV = 10;

export const SHIELD_SLOT_REASONS = Object.freeze({
  INVALID_DUNGEON: 'invalid_dungeon',
  INVALID_UID: 'invalid_uid',
  UNKNOWN_SLOT_KEY: 'unknown_slot_key',
  CONFLICTING_SLOT_ALIAS: 'conflicting_slot_alias',
  DUPLICATE_UID: 'duplicate_uid',
  DUPLICATE_INVENTORY_UID: 'duplicate_inventory_uid',
  EQUIPPED_UID_NOT_FOUND: 'equipped_uid_not_found',
  INVALID_INSTANCE: 'invalid_instance',
  SLOT_MISMATCH: 'slot_mismatch',
  UNKNOWN_ITEM_SLOT: 'unknown_item_slot',
  GRADE_UNKNOWN: 'grade_unknown',
  SHIELD_SUPPRESSED_TWO_HANDED: 'shield_suppressed_two_handed',
  HANDS_UNKNOWN_ASSUMED_ONE_HANDED: 'hands_unknown_assumed_one_handed',
  INVENTORY_NOT_PROVIDED: 'inventory_not_provided',
  INVENTORY_REQUIRED: 'inventory_required',
  CANDIDATE_NOT_FOUND: 'candidate_not_found',
  NOT_SHIELD_ITEM: 'not_shield_item',
  TWO_HANDED_WEAPON_EQUIPPED: 'two_handed_weapon_equipped',
  ALREADY_EQUIPPED: 'already_equipped',
  ALREADY_EQUIPPED_OTHER_SLOT: 'already_equipped_other_slot',
  UNKNOWN_SLOT: 'unknown_slot',
});

// 본편 통합 제안 (이 모듈은 본편을 수정하지 않는다).
// 주의: DUNGEON_SLOTS 에 shield 를 넣기 전에 equipped 를 저장하면
// normalizeDungeon() 이 shield uid 를 버린다(아이템 자체는 inventory 에 남음).
export const INTEGRATION_PROPOSAL = Object.freeze({
  steps: Object.freeze([
    "schema.js: DUNGEON_SLOTS 에 'shield' 추가, SLOT_LABEL.shield='방패', createDungeonState().equipped.shield=null",
    'schema.js: normalizeDungeon() 의 슬롯 루프 뒤에 normalizeShieldEquipment() 결과를 적용해 중복 UID·슬롯 불일치·양손 억제를 fail-closed 처리',
    'rules.js: DUNGEON_GEAR(또는 통합 카탈로그)에 slot:\'shield\' 항목과 무기 hands/twoHanded 표기 추가, equippedGearStats 루프가 shield 를 포함하는지 확인',
    'rules.js: gearOfInstance() 의 슬롯 매핑(LEGEND_SLOT_TO_BODY)에 shield/offhand 경로 추가',
    'UI: 방패 장착/해제(planEquipShield/planUnequip 계획 적용), 양손 무기 장착 시 방패 해제 안내',
    '3D: shieldSocketBinding() 결과로 L_ShieldSocket 바인딩, 빈 슬롯은 소켓 null 유지',
    '검증: 본편 장착→저장→재로드→3D 렌더까지 실기기 확인 후에만 mainVerified 로 승격',
  ]),
  unverifiedUntilIntegration: Object.freeze([
    'main_shield_equip', 'shield_save_roundtrip', 'shield_3d_render',
  ]),
});

/* ── 안전 읽기 유틸 ───────────────────────────────────────────── */

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function safeGet(obj, key) {
  try { return isObj(obj) || Array.isArray(obj) ? obj[key] : undefined; } catch { return undefined; }
}
function safeKeys(obj) {
  try { return isObj(obj) ? Object.keys(obj) : []; } catch { return []; }
}
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const safeId = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 256
  && !PROTO_KEYS.has(v) ? v : null);
const clampLv = (v) => (typeof v === 'number' && Number.isFinite(v)
  ? Math.min(MAX_ENHANCE_LV, Math.max(0, Math.floor(v))) : 0);

/* ── 슬롯 정규화 ──────────────────────────────────────────────── */

export function normalizeEquipSlot(slot) {
  const s = safeId(slot);
  if (!s) return null;
  if (EXTENDED_EQUIP_SLOTS.includes(s)) return s;
  return Object.prototype.hasOwnProperty.call(SLOT_ALIASES, s) ? SLOT_ALIASES[s] : null;
}
export function isMainEquipSlot(slot) {
  return MAIN_EQUIP_SLOTS.includes(normalizeEquipSlot(slot));
}
export function isShieldSlot(slot) {
  return normalizeEquipSlot(slot) === SHIELD_SLOT;
}
// item_compare_score.js 표기(offhand canonical)와의 변환 경계.
export function toCompareSlot(slot) {
  const s = normalizeEquipSlot(slot);
  return s === SHIELD_SLOT ? 'offhand' : s;
}
export function fromCompareSlot(slot) {
  return normalizeEquipSlot(slot);
}

/* ── 카탈로그/등급 해석 ───────────────────────────────────────── */

// catalog: 맵 / Map / 배열 / 함수 중 무엇이든 itemId→template 로 해석.
// 찾지 못하면 null. 던지는 getter/함수도 예외 없이 null.
export function resolveCatalogTemplate(itemId, catalog) {
  const id = safeId(itemId);
  if (!id || catalog == null) return null;
  try {
    if (typeof catalog === 'function') {
      const t = catalog(id);
      return isObj(t) ? t : null;
    }
    if (catalog instanceof Map) {
      const t = catalog.get(id);
      return isObj(t) ? t : null;
    }
    if (Array.isArray(catalog)) {
      for (const t of catalog.slice(0, 4096)) {
        if (isObj(t) && (safeId(safeGet(t, 'id')) === id
          || safeId(safeGet(t, 'itemId')) === id)) return t;
      }
      return null;
    }
    if (isObj(catalog) && Object.prototype.hasOwnProperty.call(catalog, id)) {
      const t = safeGet(catalog, id);
      return isObj(t) ? t : null;
    }
  } catch { return null; }
  return null;
}

function catalogOf(options) {
  if (!isObj(options)) return null;
  return safeGet(options, 'catalog') ?? safeGet(options, 'templates')
    ?? safeGet(options, 'itemTemplates') ?? null;
}

const validGrade = (v) => (typeof v === 'string' && EQUIP_GRADES.includes(v) ? v : null);
const gradeFromRarity = (v) => (typeof v === 'string'
  && Object.prototype.hasOwnProperty.call(RARITY_TO_GRADE, v) ? RARITY_TO_GRADE[v] : null);

// 등급 해석 경계: 카탈로그 등급이 기준. 뮤즈 전설 인스턴스
// (rarity+base 보유)는 rarity 매핑이 기준. 어느 쪽도 없으면
// 'common' 으로 가정하지 않고 grade:null 로 명시한다.
function resolveGrade(instance, template) {
  const warnings = [];
  const instGrade = validGrade(safeGet(instance, 'grade'));
  const instRarityGrade = gradeFromRarity(safeGet(instance, 'rarity'));
  const isMuseInstance = typeof safeGet(instance, 'rarity') === 'string'
    && isObj(safeGet(instance, 'base'));
  const tplGradeRaw = template ? safeGet(template, 'grade') : undefined;
  const tplGrade = validGrade(tplGradeRaw);
  const tplRarityGrade = template ? gradeFromRarity(safeGet(template, 'rarity')) : null;

  if (isMuseInstance && instRarityGrade) {
    if (tplGrade && tplGrade !== instRarityGrade) warnings.push('grade_conflict_rarity_wins');
    return { grade: instRarityGrade, gradeSource: 'instance_rarity', warnings };
  }
  if (template) {
    if (tplGrade) {
      if (instGrade && instGrade !== tplGrade) warnings.push('grade_conflict_catalog_wins');
      return { grade: tplGrade, gradeSource: 'catalog', warnings };
    }
    if (tplGradeRaw !== undefined && tplGradeRaw !== null) {
      // 카탈로그 등급 표기가 깨졌으면 일반 등급으로 가정하지 않는다.
      return { grade: null, gradeSource: 'invalid_catalog_grade', warnings };
    }
    if (tplRarityGrade) {
      return { grade: tplRarityGrade, gradeSource: 'catalog_rarity', warnings };
    }
    return { grade: null, gradeSource: 'catalog_grade_missing', warnings };
  }
  if (instRarityGrade) {
    return { grade: instRarityGrade, gradeSource: 'instance_rarity', warnings };
  }
  if (instGrade) return { grade: instGrade, gradeSource: 'instance_grade', warnings };
  return { grade: null, gradeSource: 'unknown', warnings };
}

// 공개 API: 인스턴스 1개의 등급 해석. catalog 직접 또는 {catalog} 옵션.
export function resolveItemGrade(instance, catalogOrOptions) {
  const catalog = isObj(catalogOrOptions)
    && (safeGet(catalogOrOptions, 'catalog') !== undefined
      || safeGet(catalogOrOptions, 'templates') !== undefined)
    ? catalogOf(catalogOrOptions) : catalogOrOptions;
  const itemId = safeId(safeGet(instance, 'itemId')) || safeId(safeGet(instance, 'id'));
  const template = resolveCatalogTemplate(itemId, catalog);
  const { grade, gradeSource, warnings } = resolveGrade(
    isObj(instance) ? instance : {}, template,
  );
  return {
    ok: grade !== null, grade, gradeSource,
    gradeLabel: grade ? GRADE_LABEL_KO[grade] : null, warnings,
  };
}

/* ── 양손 판정 ────────────────────────────────────────────────── */

const TWO_HANDED_VALUES = new Set([2, '2', 'two', 'two-handed', 'two_handed']);
const ONE_HANDED_VALUES = new Set([1, '1', 'one', 'one-handed', 'one_handed']);

function handsInfoOf(source) {
  // 반환: { twoHanded:boolean, known:boolean, conflict:boolean }
  if (!isObj(source)) return { twoHanded: false, known: false, conflict: false };
  const flag = safeGet(source, 'twoHanded');
  const hands = safeGet(source, 'hands') ?? safeGet(source, 'hand');
  const flagTwo = flag === true;
  const flagOne = flag === false;
  const handsTwo = TWO_HANDED_VALUES.has(hands);
  const handsOne = ONE_HANDED_VALUES.has(hands);
  const twoHanded = flagTwo || handsTwo; // 충돌 시 방패 억제 쪽(fail-safe)
  const known = flagTwo || flagOne || handsTwo || handsOne;
  const conflict = (flagTwo && handsOne) || (flagOne && handsTwo);
  return { twoHanded, known, conflict };
}

// 무기 template/인스턴스 기준 방패 동시 장착 허용 여부.
// hands 표기가 없으면 본편 현행 무기처럼 한손으로 보되 known:false 로 남긴다.
export function shieldAllowedWithWeapon(weapon, options) {
  if (weapon == null) {
    return { allowed: true, twoHanded: false, handsKnown: true, reason: 'no_weapon' };
  }
  let info = handsInfoOf(weapon);
  if (!info.known && isObj(weapon)) {
    const itemId = safeId(safeGet(weapon, 'itemId')) || safeId(safeGet(weapon, 'id'));
    const template = resolveCatalogTemplate(itemId, catalogOf(options));
    if (template) info = handsInfoOf(template);
  }
  return {
    allowed: !info.twoHanded,
    twoHanded: info.twoHanded,
    handsKnown: info.known,
    reason: info.twoHanded
      ? SHIELD_SLOT_REASONS.TWO_HANDED_WEAPON_EQUIPPED
      : (info.known ? 'one_handed_weapon' : 'hands_unknown_assumed_one_handed'),
  };
}

/* ── 핵심 정규화 ──────────────────────────────────────────────── */

function verificationScope() {
  return {
    mainEquipSlots: [...MAIN_EQUIP_SLOTS],
    shieldSlot: SHIELD_SLOT,
    shieldSocket: SHIELD_SOCKET,
    shieldSocketScope: SHIELD_SOCKET_SCOPE,
    mainShieldEquipVerified: false,
    shieldSaveVerified: false,
    shieldRender3dVerified: false,
  };
}

function parseInput(input, options) {
  // dungeon 형태({equipped,inventory})와 equipped 맵 직접 전달 모두 허용.
  let equippedRaw = null;
  let inventoryRaw = safeGet(options, 'inventory');
  if (isObj(input) && (isObj(safeGet(input, 'equipped'))
    || Array.isArray(safeGet(input, 'inventory')))) {
    equippedRaw = safeGet(input, 'equipped');
    if (inventoryRaw === undefined) inventoryRaw = safeGet(input, 'inventory');
  } else if (isObj(input)) {
    equippedRaw = input;
  }
  return { equippedRaw: isObj(equippedRaw) ? equippedRaw : null, inventoryRaw };
}

function buildInventory(inventoryRaw) {
  const byUid = new Map();
  const duplicateUids = new Set();
  let invalidEntries = 0;
  if (Array.isArray(inventoryRaw)) {
    for (const inst of inventoryRaw.slice(0, 4096)) {
      const uid = safeId(safeGet(inst, 'uid'));
      if (!uid || !safeId(safeGet(inst, 'itemId'))) { invalidEntries += 1; continue; }
      if (byUid.has(uid)) duplicateUids.add(uid);
      else byUid.set(uid, inst);
    }
  }
  return { byUid, duplicateUids, invalidEntries };
}

// dungeon/equipped → shield 포함 7슬롯 정규화 결과. 입력 무변경.
// ok:false 여도 equipped 는 안전한 상태(fail-closed 적용 후)다.
export function normalizeShieldEquipment(input, options = {}) {
  const catalog = catalogOf(options);
  const { equippedRaw, inventoryRaw } = parseInput(input, options);
  const inventoryProvided = Array.isArray(inventoryRaw);
  const inventory = buildInventory(inventoryRaw);
  const issues = [];
  const displaced = [];
  const issue = (code, severity, extra = {}) => issues.push({ code, severity, ...extra });

  if (!equippedRaw) {
    issue(SHIELD_SLOT_REASONS.INVALID_DUNGEON, 'error');
  }
  if (inventory.invalidEntries > 0) {
    issue(SHIELD_SLOT_REASONS.INVALID_INSTANCE, 'warning',
      { count: inventory.invalidEntries });
  }

  // 원본 키 → canonical 슬롯 수집. shield/offhand 동시 존재를 여기서 잡는다.
  const rawBySlot = new Map(); // slot -> [{rawKey, uidRaw}]
  let shieldKeyPresent = false;
  for (const rawKey of safeKeys(equippedRaw).slice(0, 64)) {
    if (PROTO_KEYS.has(rawKey)) {
      issue(SHIELD_SLOT_REASONS.UNKNOWN_SLOT_KEY, 'warning', { slot: rawKey });
      continue;
    }
    const slot = normalizeEquipSlot(rawKey);
    if (!slot) {
      issue(SHIELD_SLOT_REASONS.UNKNOWN_SLOT_KEY, 'warning', { slot: rawKey });
      continue;
    }
    if (slot === SHIELD_SLOT) shieldKeyPresent = true;
    if (!rawBySlot.has(slot)) rawBySlot.set(slot, []);
    rawBySlot.get(slot).push({ rawKey, uidRaw: safeGet(equippedRaw, rawKey) });
  }

  // 슬롯별 대표 uid 확정 (별칭 충돌 fail-closed).
  const candidateUidBySlot = new Map(); // slot -> uid|null
  const conflictSlots = new Set();
  for (const slot of EXTENDED_EQUIP_SLOTS) {
    const entries = rawBySlot.get(slot) || [];
    const present = entries.filter((e) => e.uidRaw !== null && e.uidRaw !== undefined);
    if (present.length === 0) { candidateUidBySlot.set(slot, null); continue; }
    const uids = present.map((e) => safeId(e.uidRaw));
    if (uids.some((u) => u === null)) {
      issue(SHIELD_SLOT_REASONS.INVALID_UID, 'error', { slot });
      candidateUidBySlot.set(slot, null);
      conflictSlots.add(slot);
      continue;
    }
    if (new Set(uids).size > 1) {
      // shield 와 offhand 에 서로 다른 uid — 임의 선택 금지.
      issue(SHIELD_SLOT_REASONS.CONFLICTING_SLOT_ALIAS, 'error',
        { slot, uids: [...new Set(uids)] });
      for (const uid of new Set(uids)) {
        displaced.push({ slot, uid, reason: SHIELD_SLOT_REASONS.CONFLICTING_SLOT_ALIAS });
      }
      candidateUidBySlot.set(slot, null);
      conflictSlots.add(slot);
      continue;
    }
    candidateUidBySlot.set(slot, uids[0]);
  }

  // 중복 UID: 같은 uid 가 두 슬롯 이상이면 전부 fail-closed.
  const uidSlotCount = new Map();
  for (const uid of candidateUidBySlot.values()) {
    if (uid) uidSlotCount.set(uid, (uidSlotCount.get(uid) || 0) + 1);
  }
  for (const slot of EXTENDED_EQUIP_SLOTS) {
    const uid = candidateUidBySlot.get(slot);
    if (uid && uidSlotCount.get(uid) > 1) {
      issue(SHIELD_SLOT_REASONS.DUPLICATE_UID, 'error', { slot, uid });
      displaced.push({ slot, uid, reason: SHIELD_SLOT_REASONS.DUPLICATE_UID });
      candidateUidBySlot.set(slot, null);
      conflictSlots.add(slot);
    }
  }

  // 인벤토리 대조: 존재/중복/슬롯 일치/등급 해석.
  const equipped = {};
  const slots = {};
  for (const slot of EXTENDED_EQUIP_SLOTS) {
    const uid = candidateUidBySlot.get(slot);
    const info = {
      slot, uid: null, itemId: null, grade: null, gradeSource: 'unknown',
      lv: 0, status: uid ? 'invalid' : (conflictSlots.has(slot) ? 'conflict' : 'empty'),
      twoHanded: false, handsKnown: false,
    };
    slots[slot] = info;
    equipped[slot] = null;
    if (!uid) continue;

    if (!inventoryProvided) {
      // 슬롯 모양만 정규화한 상태 — 실재/슬롯/등급은 미검증으로 명시.
      info.uid = uid;
      info.status = 'unverified';
      info.gradeSource = 'unverified_no_inventory';
      equipped[slot] = uid;
      continue;
    }
    if (inventory.duplicateUids.has(uid)) {
      issue(SHIELD_SLOT_REASONS.DUPLICATE_INVENTORY_UID, 'error', { slot, uid });
      displaced.push({ slot, uid, reason: SHIELD_SLOT_REASONS.DUPLICATE_INVENTORY_UID });
      continue;
    }
    const inst = inventory.byUid.get(uid);
    if (!inst) {
      issue(SHIELD_SLOT_REASONS.EQUIPPED_UID_NOT_FOUND, 'error', { slot, uid });
      displaced.push({ slot, uid, reason: SHIELD_SLOT_REASONS.EQUIPPED_UID_NOT_FOUND });
      continue;
    }
    const itemId = safeId(safeGet(inst, 'itemId'));
    const template = resolveCatalogTemplate(itemId, catalog);
    const templateSlot = template ? normalizeEquipSlot(safeGet(template, 'slot')) : null;
    const instanceSlot = normalizeEquipSlot(safeGet(inst, 'slot'));
    info.itemId = itemId;
    info.lv = clampLv(safeGet(inst, 'lv'));

    if (templateSlot && instanceSlot && templateSlot !== instanceSlot) {
      issue(SHIELD_SLOT_REASONS.SLOT_MISMATCH, 'error',
        { slot, uid, itemId, templateSlot, instanceSlot });
      displaced.push({ slot, uid, reason: SHIELD_SLOT_REASONS.SLOT_MISMATCH });
      continue;
    }
    const itemSlot = templateSlot || instanceSlot;
    if (itemSlot && itemSlot !== slot) {
      issue(SHIELD_SLOT_REASONS.SLOT_MISMATCH, 'error',
        { slot, uid, itemId, itemSlot });
      displaced.push({ slot, uid, reason: SHIELD_SLOT_REASONS.SLOT_MISMATCH });
      continue;
    }
    if (!itemSlot) {
      if (slot === SHIELD_SLOT) {
        // 신규 슬롯은 방패임이 확인되지 않으면 장착을 인정하지 않는다.
        issue(SHIELD_SLOT_REASONS.UNKNOWN_ITEM_SLOT, 'error', { slot, uid, itemId });
        displaced.push({ slot, uid, reason: SHIELD_SLOT_REASONS.UNKNOWN_ITEM_SLOT });
        continue;
      }
      // 기존 6슬롯은 구세이브 보존을 위해 유지하되 미검증으로 보고.
      issue(SHIELD_SLOT_REASONS.UNKNOWN_ITEM_SLOT, 'warning', { slot, uid, itemId });
    }

    const { grade, gradeSource, warnings } = resolveGrade(inst, template);
    info.grade = grade;
    info.gradeSource = gradeSource;
    for (const w of warnings) issue(w, 'warning', { slot, uid, itemId });
    if (grade === null) {
      issue(SHIELD_SLOT_REASONS.GRADE_UNKNOWN, 'warning',
        { slot, uid, itemId, gradeSource });
    }
    const hands = handsInfoOf(template).known ? handsInfoOf(template) : handsInfoOf(inst);
    info.twoHanded = slot === 'weapon' && hands.twoHanded;
    info.handsKnown = hands.known;
    if (hands.conflict) issue('hands_conflict_two_handed_wins', 'warning', { slot, uid });
    info.uid = uid;
    info.status = 'equipped';
    equipped[slot] = uid;
  }

  if (!inventoryProvided && EXTENDED_EQUIP_SLOTS.some((s) => equipped[s])) {
    issue(SHIELD_SLOT_REASONS.INVENTORY_NOT_PROVIDED, 'warning');
  }

  // 양손 무기 + 방패: 방패 억제/해제 (아이템은 inventory 에 그대로 남는다).
  const weapon = slots.weapon;
  const shield = slots[SHIELD_SLOT];
  if (equipped.weapon && equipped[SHIELD_SLOT]) {
    if (weapon.twoHanded) {
      displaced.push({
        slot: SHIELD_SLOT, uid: equipped[SHIELD_SLOT],
        reason: SHIELD_SLOT_REASONS.SHIELD_SUPPRESSED_TWO_HANDED,
      });
      issue(SHIELD_SLOT_REASONS.SHIELD_SUPPRESSED_TWO_HANDED, 'warning',
        { slot: SHIELD_SLOT, uid: equipped[SHIELD_SLOT], weaponUid: equipped.weapon });
      equipped[SHIELD_SLOT] = null;
      shield.uid = null;
      shield.status = 'suppressed_two_handed';
    } else if (!weapon.handsKnown && inventoryProvided) {
      issue(SHIELD_SLOT_REASONS.HANDS_UNKNOWN_ASSUMED_ONE_HANDED, 'warning',
        { slot: 'weapon', uid: equipped.weapon });
    }
  }

  const shieldBound = !!equipped[SHIELD_SLOT]
    && !(equipped.weapon && weapon.twoHanded);
  const legacyEquipped = {};
  for (const slot of MAIN_EQUIP_SLOTS) legacyEquipped[slot] = equipped[slot];

  return {
    ok: !issues.some((i) => i.severity === 'error'),
    equipped,
    legacyEquipped,
    // 현행 normalizeDungeon() 에 legacyEquipped 를 저장하면 이 uid 가 버려진다.
    droppedForLegacy: equipped[SHIELD_SLOT],
    slots,
    weapon: { ...weapon },
    shield: {
      ...shield,
      socket: SHIELD_SOCKET,
      socketBound: shieldBound,
      socketScope: SHIELD_SOCKET_SCOPE,
    },
    displaced,
    issues,
    migrated: !shieldKeyPresent,
    inventoryProvided,
    verificationScope: verificationScope(),
  };
}

/* ── 마이그레이션/레거시 어댑터 ───────────────────────────────── */

// 구세이브(shield 키 없음) → shield:null 채운 새 dungeon 사본.
// 입력 무변경(얕은 복사, inventory 참조 공유). 기존 6슬롯 보존.
export function migrateLegacyDungeon(dungeon, options = {}) {
  if (!isObj(dungeon)) {
    return {
      ok: false, reason: SHIELD_SLOT_REASONS.INVALID_DUNGEON,
      dungeon: null, report: null, migrated: false,
    };
  }
  const report = normalizeShieldEquipment(dungeon, options);
  return {
    ok: report.ok,
    reason: report.ok ? null : 'normalization_issues',
    dungeon: { ...dungeon, equipped: { ...report.equipped } },
    report,
    migrated: report.migrated,
  };
}

// 현행 본편 6슬롯 형태로 내보내기. 방패 uid 가 있으면 droppedShieldUid
// 로 명시해, 저장 시 조용히 사라지지 않게 한다.
export function toLegacyEquipped(equippedOrNormalized) {
  const src = isObj(equippedOrNormalized) && isObj(safeGet(equippedOrNormalized, 'equipped'))
    ? safeGet(equippedOrNormalized, 'equipped') : equippedOrNormalized;
  const equipped = {};
  for (const slot of MAIN_EQUIP_SLOTS) {
    equipped[slot] = safeId(safeGet(src, slot));
  }
  const droppedShieldUid = safeId(safeGet(src, SHIELD_SLOT))
    || safeId(safeGet(src, 'offhand'));
  return {
    equipped,
    droppedShieldUid,
    warning: droppedShieldUid ? 'shield_uid_dropped_by_legacy_slots' : null,
  };
}

/* ── L_ShieldSocket 바인딩 계획 ───────────────────────────────── */

// 정규화 결과 또는 dungeon 입력 → 소켓 바인딩 계획.
// 빈 방패 슬롯의 bound:false/status:'empty' 는 정상(null 소켓)이다.
export function shieldSocketBinding(input, options = {}) {
  const normalized = isObj(input) && isObj(safeGet(input, 'shield'))
    && isObj(safeGet(input, 'equipped'))
    ? input : normalizeShieldEquipment(input, options);
  const shield = normalized.shield;
  return {
    socket: SHIELD_SOCKET,
    bound: shield.socketBound === true,
    status: shield.status,
    uid: shield.socketBound ? shield.uid : null,
    itemId: shield.socketBound ? shield.itemId : null,
    grade: shield.socketBound ? shield.grade : null,
    gradeSource: shield.gradeSource,
    scope: SHIELD_SOCKET_SCOPE,
    mainVerified: false,
    issues: normalized.issues || [],
  };
}

/* ── 장착/해제 계획 (실행하지 않음, 입력 무변경) ─────────────── */

function planEquipInternal(dungeon, candidateUid, options, shieldOnly) {
  const catalog = catalogOf(options);
  const { inventoryRaw } = parseInput(dungeon, options);
  const base = normalizeShieldEquipment(dungeon, options);
  const fail = (reason, extra = {}) => ({
    ok: false, reason, noop: false, slot: null,
    uid: safeId(candidateUid), itemId: null, grade: null, gradeSource: 'unknown',
    twoHanded: false, equipped: null, displaced: [],
    shieldSocketBound: false, baseIssues: base.issues,
    verificationScope: verificationScope(), ...extra,
  });

  const uid = safeId(candidateUid);
  if (!uid) return fail(SHIELD_SLOT_REASONS.INVALID_UID);
  if (!Array.isArray(inventoryRaw)) {
    return fail(SHIELD_SLOT_REASONS.INVENTORY_REQUIRED);
  }
  const inventory = buildInventory(inventoryRaw);
  if (inventory.duplicateUids.has(uid)) {
    return fail(SHIELD_SLOT_REASONS.DUPLICATE_INVENTORY_UID);
  }
  const inst = inventory.byUid.get(uid);
  if (!inst) return fail(SHIELD_SLOT_REASONS.CANDIDATE_NOT_FOUND);
  const itemId = safeId(safeGet(inst, 'itemId'));
  const template = resolveCatalogTemplate(itemId, catalog);
  const templateSlot = template ? normalizeEquipSlot(safeGet(template, 'slot')) : null;
  const instanceSlot = normalizeEquipSlot(safeGet(inst, 'slot'));
  if (templateSlot && instanceSlot && templateSlot !== instanceSlot) {
    return fail(SHIELD_SLOT_REASONS.SLOT_MISMATCH, { itemId });
  }
  const slot = templateSlot || instanceSlot;
  if (!slot) return fail(SHIELD_SLOT_REASONS.UNKNOWN_ITEM_SLOT, { itemId });
  if (shieldOnly && slot !== SHIELD_SLOT) {
    return fail(SHIELD_SLOT_REASONS.NOT_SHIELD_ITEM, { itemId, slot });
  }
  const { grade, gradeSource, warnings } = resolveGrade(inst, template);
  const hands = handsInfoOf(template).known ? handsInfoOf(template) : handsInfoOf(inst);
  const twoHanded = slot === 'weapon' && hands.twoHanded;
  const common = {
    slot, uid, itemId, grade, gradeSource, twoHanded,
    warnings: grade === null
      ? [...warnings, SHIELD_SLOT_REASONS.GRADE_UNKNOWN] : warnings,
    baseIssues: base.issues,
    verificationScope: verificationScope(),
  };

  if (base.equipped[slot] === uid) {
    return {
      ok: true, reason: SHIELD_SLOT_REASONS.ALREADY_EQUIPPED, noop: true,
      ...common, equipped: { ...base.equipped }, displaced: [],
      shieldSocketBound: base.shield.socketBound,
    };
  }
  const otherSlot = EXTENDED_EQUIP_SLOTS.find(
    (s) => s !== slot && base.equipped[s] === uid,
  );
  if (otherSlot) {
    return fail(SHIELD_SLOT_REASONS.ALREADY_EQUIPPED_OTHER_SLOT,
      { ...common, otherSlot });
  }

  // 방패 장착 vs 양손 무기: 기본은 거부(무기를 임의로 빼지 않는다).
  if (slot === SHIELD_SLOT && base.equipped.weapon && base.weapon.twoHanded) {
    if (safeGet(options, 'onTwoHandedConflict') !== 'displace_weapon') {
      return fail(SHIELD_SLOT_REASONS.TWO_HANDED_WEAPON_EQUIPPED, {
        ...common,
        wouldDisplace: [{ slot: 'weapon', uid: base.equipped.weapon }],
      });
    }
  }

  const equipped = { ...base.equipped };
  const displaced = [];
  if (equipped[slot] && equipped[slot] !== uid) {
    displaced.push({ slot, uid: equipped[slot], reason: 'replaced' });
  }
  equipped[slot] = uid;
  if (slot === SHIELD_SLOT && equipped.weapon && base.weapon.twoHanded) {
    displaced.push({
      slot: 'weapon', uid: equipped.weapon,
      reason: 'displaced_by_shield_equip',
    });
    equipped.weapon = null;
  }
  if (slot === 'weapon' && twoHanded && equipped[SHIELD_SLOT]) {
    displaced.push({
      slot: SHIELD_SLOT, uid: equipped[SHIELD_SLOT],
      reason: SHIELD_SLOT_REASONS.SHIELD_SUPPRESSED_TWO_HANDED,
    });
    equipped[SHIELD_SLOT] = null;
  }
  return {
    ok: true, reason: null, noop: false, ...common,
    equipped, displaced,
    shieldSocketBound: !!equipped[SHIELD_SLOT]
      && !(equipped.weapon && (slot === 'weapon' ? twoHanded : base.weapon.twoHanded)),
  };
}

// 임의 슬롯 장착 계획. 양손 무기 장착 시 방패는 displaced 로 해제된다.
export function planEquip(dungeon, candidateUid, options = {}) {
  return planEquipInternal(dungeon, candidateUid, options, false);
}
// 방패 전용 장착 계획. 양손 무기 장착 중이면 기본 거부,
// options.onTwoHandedConflict:'displace_weapon' 일 때만 무기 해제 포함.
export function planEquipShield(dungeon, candidateUid, options = {}) {
  return planEquipInternal(dungeon, candidateUid, options, true);
}

// 슬롯 해제 계획. 빈 슬롯 해제는 noop 성공.
export function planUnequip(dungeon, slotRaw, options = {}) {
  const slot = normalizeEquipSlot(slotRaw);
  const base = normalizeShieldEquipment(dungeon, options);
  if (!slot) {
    return {
      ok: false, reason: SHIELD_SLOT_REASONS.UNKNOWN_SLOT, noop: false,
      slot: null, equipped: null, displaced: [], shieldSocketBound: false,
      baseIssues: base.issues, verificationScope: verificationScope(),
    };
  }
  const equipped = { ...base.equipped };
  const prev = equipped[slot];
  equipped[slot] = null;
  return {
    ok: true, reason: null, noop: !prev, slot, equipped,
    displaced: prev ? [{ slot, uid: prev, reason: 'unequipped' }] : [],
    shieldSocketBound: slot === SHIELD_SLOT ? false : base.shield.socketBound,
    baseIssues: base.issues, verificationScope: verificationScope(),
  };
}
