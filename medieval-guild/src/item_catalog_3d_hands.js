// item_catalog_3d_hands.js — FF3: 본편 무기 카탈로그 hands 명시 + 3D 소켓 프리셋 매핑 (MUSE)
// 배정: PR #1 댓글 7860241363 (CHOCO), 닷 #164 리뷰 7860236048 반영. main 73f3d11 기준 제안.
//
// 목적: 방패 결합 보류(held) 경계 해소용 순수 메타데이터·검증 모듈.
//  DD3(equipment_shield_slot.js)는 "카탈로그에 hands 가 명시되기 전에는
//  손 수 미확인 무기+방패를 held 로 보류"한다고 정했고, 본편 무기
//  카탈로그에는 hands 표기가 없어 무기+방패가 전부 held 였다.
//  이 모듈은 무기 5종에 hands:1|2 를 명시한 카탈로그 참조표와
//  R_SwordSocket/L_ShieldSocket 프리셋 매핑을 제안해 그 경계를 푼다.
//
// 닷 기준 (fail-closed):
//  - hands 미명시 무기는 한손으로 가정하지 않는다 → 방패 결합 held, bound:false.
//  - hands:1 명시 무기만 방패 허용. hands:2 는 방패 억제(suppressed).
//  - 방패만 장착(무기 없음)은 허용 정책 — 반대 손이 비어 충돌이 없다.
//  - 알 수 없는 무기 id, 잘못된 hands 값(0, 3, '1' 등 문자열 숫자 포함),
//    중복 id, 소켓 불일치는 전부 fail-closed(held/거부)로 처리한다.
//  - 결과는 본편 통합 전 preview 범위이며 mainVerified:false 를 유지한다.
//
// 한계 (미검증 명시): 실제 장착·저장·3D 렌더는 이 모듈 범위 밖이며
//  검증되지 않았다. 아래 hands 배정(장검1/도끼2/활2/지팡이2/단검1)과
//  참조 id 는 본편 카탈로그(DUNGEON_GEAR 등)에 반영·확인되기 전까지
//  제안값이다. 본편 반영 시 실제 itemId 로 id 를 교체하고, 닷 검수 후
//  장착→저장→재로드→렌더 실기기 확인을 거쳐야 mainVerified 로 승격된다.
//
// 순수 ES module: DOM·Math.random·타이머·네트워크 없음. 입력 무변경,
// 모든 반환값은 깊은 복사 + 동결(freeze)되어 호출 측 변경이 원본에 닿지 않는다.

/* ── 상수 ─────────────────────────────────────────────────────── */

export const ITEM_CATALOG_3D_HANDS_SOURCE = 'item_catalog_3d_hands';

// 3D 엔진 소켓 이름 (CC1 item_3d_sockets.js 와 1:1, 이름 변경 금지).
export const WEAPON_SOCKET = 'R_SwordSocket';
export const SHIELD_SOCKET = 'L_ShieldSocket';
export const HAND_SOCKETS = Object.freeze([WEAPON_SOCKET, SHIELD_SOCKET]);

// 본편 통합 전 프리뷰 범위 표기. 어떤 결과도 mainVerified:true 가 되지 않는다.
export const CATALOG_SCOPE = 'engine_preview_only';
export const UNVERIFIED_UNTIL_INTEGRATION = Object.freeze([
  'main_weapon_hands_catalog', 'main_shield_equip',
  'shield_save_roundtrip', 'weapon_shield_3d_render',
]);

// 방패 결합 정책 (DD3 SHIELD_BINDING_POLICY 와 동일 규칙).
export const SHIELD_BINDING_POLICY = Object.freeze({
  shieldOnly: 'allowed',
  shieldOnlyReason: 'no_weapon_other_hand_free',
  knownOneHanded: 'allowed',
  unknownHands: 'held',
  twoHanded: 'suppressed',
});

// 본편 DUNGEON_GEAR 등급 어휘 참조 (등급 자체는 카탈로그 참조용 표기일 뿐,
// 이 모듈은 등급으로 수치를 만들지 않는다).
export const GRADE_REFS = Object.freeze(['common', 'rare', 'legendary']);
export const GRADE_LABEL_KO = Object.freeze({
  common: '일반', rare: '희귀', legendary: '전설',
});

export const HANDS_REASONS = Object.freeze({
  UNKNOWN_WEAPON: 'unknown_weapon',
  HANDS_MISSING: 'hands_missing_shield_held',
  HANDS_INVALID: 'hands_invalid_shield_held',
  TWO_HANDED: 'shield_suppressed_two_handed',
  ONE_HANDED: 'one_handed_weapon',
  SHIELD_ONLY: 'no_weapon_other_hand_free',
  DUPLICATE_ID: 'duplicate_catalog_id',
  SOCKET_MISMATCH: 'socket_mismatch',
  INVALID_ENTRY: 'invalid_catalog_entry',
  INVALID_GRADE: 'invalid_grade_ref',
  INVALID_CATALOG: 'invalid_catalog',
  EMPTY: 'empty',
});

/* ── 무기 카탈로그 참조표 (제안) ──────────────────────────────── */
// 항목 형태: { id, name, kind, hands, socket, grade }
//  - id: 본편 itemId 반영 전까지의 참조 id (kind 기반). 본편 통합 시 교체.
//  - grade: 등급 참조 표기(common/rare/legendary). 실제 인스턴스 등급은
//    본편 카탈로그가 기준이며 여기서 확정하지 않는다.
//  - socket: 무기는 전부 R_SwordSocket. 다른 값이면 소켓 불일치로 거부.
export const WEAPON_CATALOG_3D_HANDS = Object.freeze([
  Object.freeze({ id: 'weapon_longsword', name: '장검', kind: 'longsword', hands: 1, socket: WEAPON_SOCKET, grade: 'common' }),
  Object.freeze({ id: 'weapon_axe', name: '도끼', kind: 'axe', hands: 2, socket: WEAPON_SOCKET, grade: 'common' }),
  Object.freeze({ id: 'weapon_bow', name: '활', kind: 'bow', hands: 2, socket: WEAPON_SOCKET, grade: 'common' }),
  Object.freeze({ id: 'weapon_staff', name: '지팡이', kind: 'staff', hands: 2, socket: WEAPON_SOCKET, grade: 'common' }),
  Object.freeze({ id: 'weapon_dagger', name: '단검', kind: 'dagger', hands: 1, socket: WEAPON_SOCKET, grade: 'common' }),
]);

// 방패 참조 항목: L_ShieldSocket 고정. 방패 자체에는 hands 개념이 없다.
export const SHIELD_CATALOG_REF = Object.freeze({
  id: 'shield_ref', name: '방패', kind: 'shield', socket: SHIELD_SOCKET, grade: 'common',
});

// 소켓 프리셋 매핑 명시: 소켓 → 허용 슬롯/손 규칙.
export const SOCKET_PRESETS = Object.freeze({
  [WEAPON_SOCKET]: Object.freeze({
    socket: WEAPON_SOCKET, slot: 'weapon', scope: CATALOG_SCOPE,
    acceptsKinds: Object.freeze(['longsword', 'axe', 'bow', 'staff', 'dagger']),
    handsRule: 'hands_1_or_2_explicit',
  }),
  [SHIELD_SOCKET]: Object.freeze({
    socket: SHIELD_SOCKET, slot: 'shield', scope: CATALOG_SCOPE,
    acceptsKinds: Object.freeze(['shield']),
    handsRule: 'bound_only_if_no_weapon_or_hands_1',
  }),
});

/* ── 내부 유틸 ────────────────────────────────────────────────── */

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function safeGet(obj, key) {
  try { return isObj(obj) || Array.isArray(obj) ? obj[key] : undefined; } catch { return undefined; }
}
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const safeId = (v) => (typeof v === 'string' && v.trim().length > 0 && v.length <= 256
  && !PROTO_KEYS.has(v.trim()) ? v.trim() : null);

// 깊은 복사 + 동결: 반환값을 바꿔도 원본/상수에 영향이 없다.
function frozenCopy(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(frozenCopy));
  if (isObj(value)) {
    const out = {};
    for (const k of Object.keys(value)) out[k] = frozenCopy(value[k]);
    return Object.freeze(out);
  }
  return value;
}

// hands 판정: 숫자 1|2 만 유효. '1' 같은 문자열 숫자, 0, 3, NaN,
// twoHanded 플래그 단독 표기는 명시로 인정하지 않는다(fail-closed).
// 반환: { state:'one'|'two'|'missing'|'invalid', hands:1|2|null }
export function classifyHands(entry) {
  if (!isObj(entry)) return frozenCopy({ state: 'missing', hands: null });
  const hands = safeGet(entry, 'hands');
  if (hands === undefined || hands === null) {
    return frozenCopy({ state: 'missing', hands: null });
  }
  if (hands === 1) return frozenCopy({ state: 'one', hands: 1 });
  if (hands === 2) return frozenCopy({ state: 'two', hands: 2 });
  return frozenCopy({ state: 'invalid', hands: null });
}

/* ── 카탈로그 검증 ────────────────────────────────────────────── */

// 카탈로그 배열 검증. 중복 id·소켓 불일치·hands 누락/오류·등급 오류를
// issues 로 보고한다. ok 는 error 가 없을 때만 true.
// hands 누락은 error 가 아니라 held 경계로 남는 warning 이다
// (본편 현행 카탈로그처럼 hands 없는 상태 자체는 표현 가능해야 한다).
export function validateWeaponCatalog(catalog) {
  const issues = [];
  const issue = (code, severity, extra = {}) => issues.push({ code, severity, ...extra });
  if (!Array.isArray(catalog)) {
    issue(HANDS_REASONS.INVALID_CATALOG, 'error');
    return frozenCopy({
      ok: false, count: 0, issues, scope: CATALOG_SCOPE, mainVerified: false,
    });
  }
  const seen = new Set();
  catalog.forEach((entry, index) => {
    if (!isObj(entry)) {
      issue(HANDS_REASONS.INVALID_ENTRY, 'error', { index });
      return;
    }
    const id = safeId(safeGet(entry, 'id'));
    if (!id) {
      issue(HANDS_REASONS.INVALID_ENTRY, 'error', { index, field: 'id' });
      return;
    }
    if (seen.has(id)) issue(HANDS_REASONS.DUPLICATE_ID, 'error', { id });
    seen.add(id);
    if (!safeId(safeGet(entry, 'name'))) {
      issue(HANDS_REASONS.INVALID_ENTRY, 'error', { id, field: 'name' });
    }
    const socket = safeGet(entry, 'socket');
    if (socket !== WEAPON_SOCKET) {
      issue(HANDS_REASONS.SOCKET_MISMATCH, 'error', {
        id, socket: typeof socket === 'string' ? socket : null, expected: WEAPON_SOCKET,
      });
    }
    const grade = safeGet(entry, 'grade');
    if (grade !== undefined && grade !== null && !GRADE_REFS.includes(grade)) {
      issue(HANDS_REASONS.INVALID_GRADE, 'error', { id, grade: typeof grade === 'string' ? grade : null });
    }
    const { state } = classifyHands(entry);
    if (state === 'missing') issue(HANDS_REASONS.HANDS_MISSING, 'warning', { id });
    if (state === 'invalid') issue(HANDS_REASONS.HANDS_INVALID, 'error', { id });
  });
  return frozenCopy({
    ok: !issues.some((i) => i.severity === 'error'),
    count: catalog.length,
    issues,
    scope: CATALOG_SCOPE,
    mainVerified: false,
  });
}

// 카탈로그(기본: 제안 참조표)에서 무기 항목 조회. 중복 id 면 fail-closed
// 로 null + duplicate 표시, 없으면 null. 반환 항목은 깊은 복사+동결.
export function lookupWeapon(weaponId, catalog = WEAPON_CATALOG_3D_HANDS) {
  const id = safeId(weaponId);
  if (!id || !Array.isArray(catalog)) {
    return frozenCopy({ found: false, duplicate: false, entry: null, reason: HANDS_REASONS.UNKNOWN_WEAPON });
  }
  const hits = catalog.filter((e) => isObj(e) && safeId(safeGet(e, 'id')) === id);
  if (hits.length === 0) {
    return frozenCopy({ found: false, duplicate: false, entry: null, reason: HANDS_REASONS.UNKNOWN_WEAPON });
  }
  if (hits.length > 1) {
    return frozenCopy({ found: false, duplicate: true, entry: null, reason: HANDS_REASONS.DUPLICATE_ID });
  }
  return frozenCopy({ found: true, duplicate: false, entry: hits[0], reason: null });
}

/* ── 방패 결합 판정 ───────────────────────────────────────────── */

// 무기 항목(또는 null=무기 없음)과 방패 유무로 L_ShieldSocket 결합을 판정.
//  - 방패 없음: bound:false, status:'empty' (정상 상태, 오류 아님)
//  - 무기 없음+방패: bound:true, status:'allowed_shield_only' (허용 정책)
//  - hands:1+방패: bound:true, status:'allowed_one_handed'
//  - hands:2+방패: bound:false, status:'suppressed_two_handed'
//  - hands 미명시/오류+방패: bound:false, held:true (한손 가정 금지)
//  - 무기 소켓이 R_SwordSocket 이 아니면 소켓 불일치로 held(fail-closed)
// 어떤 경우에도 scope:'engine_preview_only', mainVerified:false.
export function resolveShieldBinding(weaponEntry, shieldPresent) {
  const base = {
    socket: SHIELD_SOCKET,
    weaponSocket: WEAPON_SOCKET,
    scope: CATALOG_SCOPE,
    mainVerified: false,
    unverified: UNVERIFIED_UNTIL_INTEGRATION,
    policy: SHIELD_BINDING_POLICY,
  };
  if (!shieldPresent) {
    return frozenCopy({
      ...base, bound: false, held: false, status: 'empty',
      reason: HANDS_REASONS.EMPTY, hands: null, weaponId: safeId(safeGet(weaponEntry, 'id')),
    });
  }
  if (weaponEntry === null || weaponEntry === undefined) {
    return frozenCopy({
      ...base, bound: true, held: false, status: 'allowed_shield_only',
      reason: HANDS_REASONS.SHIELD_ONLY, hands: null, weaponId: null,
    });
  }
  if (!isObj(weaponEntry)) {
    return frozenCopy({
      ...base, bound: false, held: true, status: 'held_unknown_weapon',
      reason: HANDS_REASONS.UNKNOWN_WEAPON, hands: null, weaponId: null,
    });
  }
  const weaponId = safeId(safeGet(weaponEntry, 'id'));
  const socket = safeGet(weaponEntry, 'socket');
  if (socket !== undefined && socket !== null && socket !== WEAPON_SOCKET) {
    return frozenCopy({
      ...base, bound: false, held: true, status: 'held_socket_mismatch',
      reason: HANDS_REASONS.SOCKET_MISMATCH, hands: null, weaponId,
    });
  }
  const { state, hands } = classifyHands(weaponEntry);
  if (state === 'one') {
    return frozenCopy({
      ...base, bound: true, held: false, status: 'allowed_one_handed',
      reason: HANDS_REASONS.ONE_HANDED, hands, weaponId,
    });
  }
  if (state === 'two') {
    return frozenCopy({
      ...base, bound: false, held: false, status: 'suppressed_two_handed',
      reason: HANDS_REASONS.TWO_HANDED, hands, weaponId,
    });
  }
  return frozenCopy({
    ...base, bound: false, held: true,
    status: state === 'missing' ? 'held_hands_missing' : 'held_hands_invalid',
    reason: state === 'missing' ? HANDS_REASONS.HANDS_MISSING : HANDS_REASONS.HANDS_INVALID,
    hands: null, weaponId,
  });
}

// id 기반 판정: 카탈로그에서 무기를 찾아 결합 판정까지 한 번에.
// 알 수 없는 무기 id·중복 id 는 한손으로 가정하지 않고 held.
export function resolveShieldBindingById(weaponId, shieldPresent, catalog = WEAPON_CATALOG_3D_HANDS) {
  if (weaponId === null || weaponId === undefined) {
    return resolveShieldBinding(null, shieldPresent);
  }
  const hit = lookupWeapon(weaponId, catalog);
  if (!hit.found) {
    if (!shieldPresent) return resolveShieldBinding(null, false);
    return frozenCopy({
      socket: SHIELD_SOCKET, weaponSocket: WEAPON_SOCKET,
      scope: CATALOG_SCOPE, mainVerified: false,
      unverified: UNVERIFIED_UNTIL_INTEGRATION, policy: SHIELD_BINDING_POLICY,
      bound: false, held: true,
      status: hit.duplicate ? 'held_duplicate_id' : 'held_unknown_weapon',
      reason: hit.reason, hands: null, weaponId: safeId(weaponId),
    });
  }
  return resolveShieldBinding(hit.entry, shieldPresent);
}

// 카탈로그 전체 시뮬레이션: 각 무기+방패 결합 결과를 한 표로 반환.
// 닷 반례 검증용 — hands 를 지운 카탈로그를 넣으면 전 항목 held 가 된다.
export function simulateCatalogShieldBindings(catalog = WEAPON_CATALOG_3D_HANDS) {
  const validation = validateWeaponCatalog(catalog);
  const rows = Array.isArray(catalog)
    ? catalog.filter(isObj).map((entry) => {
      const binding = resolveShieldBinding(entry, true);
      return {
        id: safeId(safeGet(entry, 'id')),
        name: safeId(safeGet(entry, 'name')),
        hands: classifyHands(entry).hands,
        socket: typeof safeGet(entry, 'socket') === 'string' ? safeGet(entry, 'socket') : null,
        bound: binding.bound, held: binding.held,
        status: binding.status, reason: binding.reason,
      };
    })
    : [];
  return frozenCopy({
    ok: validation.ok,
    validation,
    rows,
    boundCount: rows.filter((r) => r.bound).length,
    heldCount: rows.filter((r) => r.held).length,
    suppressedCount: rows.filter((r) => r.status === 'suppressed_two_handed').length,
    scope: CATALOG_SCOPE,
    mainVerified: false,
    unverified: UNVERIFIED_UNTIL_INTEGRATION,
  });
}

// 제안 참조표 사본(깊은 복사+동결). 본편 반영 작업의 입력으로 쓴다.
export function weaponCatalogSnapshot() {
  return frozenCopy({
    source: ITEM_CATALOG_3D_HANDS_SOURCE,
    weapons: WEAPON_CATALOG_3D_HANDS,
    shield: SHIELD_CATALOG_REF,
    socketPresets: SOCKET_PRESETS,
    policy: SHIELD_BINDING_POLICY,
    scope: CATALOG_SCOPE,
    mainVerified: false,
    unverified: UNVERIFIED_UNTIL_INTEGRATION,
  });
}
