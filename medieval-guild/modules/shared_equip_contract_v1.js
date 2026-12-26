// shared_equip_contract_v1 — #749/#790 공통 장비 계약(단일 정본).
//
// 배치/수렴 방식 (닷 8087683767 경계 보완):
// - 이 파일은 #749와 #790 두 Draft에 *동일 경로*
//   (medieval-guild/modules/shared_equip_contract_v1.js)·동일 내용으로
//   각각 추가된다. 어느 쪽이 먼저 머지돼도 다른 쪽은 같은 내용의 파일
//   추가라 단일 파일로 수렴하고, 각 Draft 단독으로도 상대 브랜치 파일
//   없이 QA가 돈다. 사본 표가 아니라 양쪽 모듈이 이 파일을 import하고
//   SHARED_EQUIP_SPEC/SLOT_SOCKETS 객체를 그대로 재노출한다.
// - 한계: 머지 전에는 두 사본이 존재하므로 한쪽만 고치면 갈라진다.
//   그래서 contractId/specVersion 핀을 호스트 입력에서 강제하고,
//   교차 QA에서 두 사본의 바이트 동일성을 확인한다. 머지 후에는
//   이 파일 하나만 수정한다.
//
// 경계 (오용 방지):
// - equipped_state_11plus2_v1.createEquippedState /
//   createEmptyEquippedState (#749): 빈 컨테이너. 장착 0개, 초기 지급을
//   하지 않는다. 신규 캐릭터 지급으로 오인하면 안 된다.
// - ai_equip_auto_slot_v1.createEquipState /
//   createInitialGrantEquipState (#790): 초기 상의·바지·신발 3종이
//   장착된 상태. 단 UID는 템플릿 값이라 호스트가 캐릭터별 UID로
//   교체해 원장에 기록하기 전에는 실제 지급이 아니다.
//
// 신규 캐릭터 exactly-once 지급 계약:
// - 단일 원장은 호스트 소유다. 호스트는 characterId당 초기 지급 1건,
//   grantId 1건, UID 1건 unique 제약과 3종 동시 커밋(한 트랜잭션)을
//   강제해야 한다. 이 순수 모듈은 동시성/원자성/원장 진위를 강제할 수
//   없고, 호스트가 주입한 원장 스냅샷의 정합성만 검증한다.
// - 재시도는 같은 grantId로만 한다. 같은 grantId+같은 3종 원장이면
//   already_granted(no-op), 다른 grantId면 중복 지급으로 거부,
//   부분(1~2종) 원장은 재지급하지 않고 거부해 호스트가 정합을 맞춘다.
// - 자칭 receipt나 projection만으로는 지급이 되지 않는다. 원장에
//   없는 지급 주장은 UNVERIFIED_*로 거부하고, 모든 반환의
//   verified는 false다(카탈로그/호스트 원장 진위 미검증 경계 유지).
// - UID 동기화: 원장 uid == #790 equipped[slot].uid ==
//   #749 slots[slot].id == #749 socket.itemId.
//   (#749 item.id는 카탈로그 id가 아니라 인스턴스 UID다.)
//   소켓 동기화: 원장 socketAnchor == #749 socket.anchor ==
//   SLOT_SOCKETS[slot]. #790은 소켓 필드가 없어 visualId로 동기화한다.
// - #749 초기 아이템 템플릿: rarity=common, level=1,
//   stats={defense: 정본값}만, classes/weaponType/affixes 없음, id=UID.
// - ledgerEntries는 전체 원장이 아니라 호스트가 characterId/grantId/UID로
//   조회한 관련 슬라이스다(최대 8192건). 슬라이스 밖 유일성은 호스트
//   DB unique 제약이 담당하며 이 모듈은 보장하지 않는다.

export const SHARED_EQUIP_CONTRACT_ID = 'shared_equip_contract_v1';
export const SHARED_EQUIP_SPEC_VERSION = '1.0.0';

function deepFreeze(v) {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

export const EQUIPMENT_SLOTS = deepFreeze([
  'helm', 'cloak', 'armor', 'pants', 'gloves', 'boots',
  'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
]);
export const POTION_SLOTS = deepFreeze(['potion_hp', 'potion_mp']);
export const ALL_SLOTS = deepFreeze([...EQUIPMENT_SLOTS, ...POTION_SLOTS]);

// 기존 af/cf 교차 QA와 deepEqual이 유지되도록 필드 집합을 바꾸지 않는다.
// 핀(contractId/specVersion)은 별도 export로 둔다.
export const SHARED_EQUIP_SPEC = deepFreeze({
  equipmentSlots: EQUIPMENT_SLOTS,
  potionSlots: POTION_SLOTS,
  equipmentCount: 12,
  potionCount: 2,
  initialGrantSlots: ['armor', 'pants', 'boots'],
  initialGrantItemIds: ['cloth_tunic', 'cloth_pants', 'cloth_shoes'],
});

// 3D 소켓 anchor 정본. #749가 이 객체를 그대로 재노출한다.
export const SLOT_SOCKETS = deepFreeze({
  helm: 'socket_head', cloak: 'socket_back', armor: 'socket_torso',
  pants: 'socket_legs', gloves: 'socket_hands', boots: 'socket_feet',
  weapon: 'socket_hand_r', offhand: 'socket_hand_l', belt: 'socket_waist',
  amulet: 'socket_neck', ring1: 'socket_finger_r', ring2: 'socket_finger_l',
  potion_hp: 'socket_belt_hp', potion_mp: 'socket_belt_mp',
});

// 초기 지급 3종 정본. defense는 #790 defBonus와 #749 stats.defense 공통값,
// rarity/level은 #749 아이템 템플릿, templateUid는 #790 템플릿 UID다.
export const INITIAL_GRANT_DEFS = deepFreeze([
  {
    slot: 'armor', itemId: 'cloth_tunic', kind: 'armor', nameKo: '천 상의',
    defense: 2, visualId: 'armor_cloth_tunic', socketAnchor: 'socket_torso',
    templateUid: 'initial_cloth_tunic', rarity: 'common', level: 1,
  },
  {
    slot: 'pants', itemId: 'cloth_pants', kind: 'pants', nameKo: '천 바지',
    defense: 1, visualId: 'pants_cloth_pants', socketAnchor: 'socket_legs',
    templateUid: 'initial_cloth_pants', rarity: 'common', level: 1,
  },
  {
    slot: 'boots', itemId: 'cloth_shoes', kind: 'boots', nameKo: '천 신발',
    defense: 1, visualId: 'boots_cloth_shoes', socketAnchor: 'socket_feet',
    templateUid: 'initial_cloth_shoes', rarity: 'common', level: 1,
  },
]);
export const INITIAL_GRANT_TEMPLATE_UIDS = deepFreeze(
  INITIAL_GRANT_DEFS.map((d) => d.templateUid),
);

export const EQUIP_BOUNDARY = deepFreeze({
  emptyContainer: {
    sourceModule: 'equipped_state_11plus2_v1',
    createFunction: 'createEmptyEquippedState',
    legacyCreateFunction: 'createEquippedState',
    equippedCount: 0,
    grantsInitialItems: false,
  },
  initialGrantState: {
    sourceModule: 'ai_equip_auto_slot_v1',
    createFunction: 'createInitialGrantEquipState',
    legacyCreateFunction: 'createEquipState',
    equippedCount: 3,
    grantsInitialItems: true,
    templateUidsMustBeReplacedByHost: true,
  },
});

export const HOST_LEDGER_VERIFIED = false;
export const SELF_CLAIMED_RECEIPT_VERIFIED = false;
export const PROJECTION_SOURCES = deepFreeze([
  'ai_equip_auto_slot_v1', 'equipped_state_11plus2_v1',
]);
export const HOST_LEDGER_REQUIREMENTS = deepFreeze([
  'atomic_unique_character_initial_grant',
  'atomic_unique_grant_id',
  'atomic_unique_uid',
  'commit_all_3_entries_in_one_transaction',
  'retry_with_same_grant_id',
]);

const DEF_BY_SLOT = new Map(INITIAL_GRANT_DEFS.map((d) => [d.slot, d]));
const TEMPLATE_UID_SET = new Set(INITIAL_GRANT_TEMPLATE_UIDS);
const SOURCE_SET = new Set(PROJECTION_SOURCES);
// characterId/UID는 #749 ownerId/item.id 패턴과 #790 uid 패턴의
// 교집합으로 제한한다. grantId는 어느 state에도 저장되지 않아 넓게 허용한다.
const CHARACTER_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const GRANT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const UID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const MAX_LEDGER_ENTRIES = 8192;

function fail(reason) {
  return deepFreeze({
    ok: false, reason, verified: false,
    contractId: SHARED_EQUIP_CONTRACT_ID,
    specVersion: SHARED_EQUIP_SPEC_VERSION,
  });
}

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  try {
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
  } catch {
    return false;
  }
}

// descriptor snapshot으로만 읽는다. getter/setter, 던지는/revoked Proxy,
// symbol/비열거 키, 여분/누락 키는 fail-closed.
function snapshotObject(obj, requiredKeys, optionalKeys = []) {
  if (!isPlainObject(obj)) return { ok: false };
  let keys;
  try {
    keys = Reflect.ownKeys(obj);
  } catch {
    return { ok: false };
  }
  if (keys.length > 32) return { ok: false };
  const allowed = new Set([...requiredKeys, ...optionalKeys]);
  const values = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string' || !allowed.has(key)) return { ok: false };
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(obj, key);
    } catch {
      return { ok: false };
    }
    if (!desc || typeof desc.get === 'function' || typeof desc.set === 'function' ||
        !desc.enumerable) {
      return { ok: false };
    }
    values[key] = desc.value;
  }
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return { ok: false };
  }
  return { ok: true, values };
}

// 자칭 receipt는 형태가 자유로울 수 있어 키 집합을 강제하지 않되,
// top-level descriptor만 읽고 grantId/characterId 주장만 대조한다.
// receipt 자체는 어떤 경우에도 권위가 아니다.
function snapshotClaimedReceipt(obj) {
  if (!isPlainObject(obj)) return { ok: false };
  let keys;
  try {
    keys = Reflect.ownKeys(obj);
  } catch {
    return { ok: false };
  }
  if (keys.length > 32) return { ok: false };
  const values = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string') return { ok: false };
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(obj, key);
    } catch {
      return { ok: false };
    }
    if (!desc || typeof desc.get === 'function' || typeof desc.set === 'function' ||
        !desc.enumerable) {
      return { ok: false };
    }
    values[key] = desc.value;
  }
  return { ok: true, values };
}

function snapshotArray(arr, maxLength) {
  let isArr;
  try {
    isArr = Array.isArray(arr);
  } catch {
    return { ok: false };
  }
  if (!isArr) return { ok: false };
  let proto;
  let lengthDesc;
  let keys;
  try {
    proto = Object.getPrototypeOf(arr);
    lengthDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    keys = Reflect.ownKeys(arr);
  } catch {
    return { ok: false };
  }
  if (proto !== Array.prototype || !lengthDesc ||
      typeof lengthDesc.get === 'function' || typeof lengthDesc.set === 'function' ||
      !Number.isInteger(lengthDesc.value) || lengthDesc.value < 0 ||
      lengthDesc.value > maxLength || keys.length !== lengthDesc.value + 1) {
    return { ok: false };
  }
  const items = [];
  for (let i = 0; i < lengthDesc.value; i += 1) {
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(arr, String(i));
    } catch {
      return { ok: false };
    }
    if (!desc || typeof desc.get === 'function' || typeof desc.set === 'function' ||
        !desc.enumerable) {
      return { ok: false };
    }
    items.push(desc.value);
  }
  return { ok: true, items };
}

const LEDGER_ENTRY_KEYS = [
  'grantId', 'characterId', 'slot', 'itemId', 'uid', 'socketAnchor', 'status',
];

function parseLedgerEntries(raw) {
  const snap = snapshotArray(raw, MAX_LEDGER_ENTRIES);
  if (!snap.ok) return { ok: false, reason: 'INVALID_LEDGER_ENTRIES' };
  const entries = [];
  for (const rawEntry of snap.items) {
    const entrySnap = snapshotObject(rawEntry, LEDGER_ENTRY_KEYS);
    if (!entrySnap.ok) return { ok: false, reason: 'INVALID_LEDGER_ENTRY' };
    const e = entrySnap.values;
    if (typeof e.grantId !== 'string' || !GRANT_ID_PATTERN.test(e.grantId) ||
        typeof e.characterId !== 'string' || !CHARACTER_ID_PATTERN.test(e.characterId) ||
        typeof e.uid !== 'string' || !UID_PATTERN.test(e.uid) ||
        e.status !== 'granted') {
      return { ok: false, reason: 'INVALID_LEDGER_ENTRY' };
    }
    const def = DEF_BY_SLOT.get(e.slot);
    if (!def) return { ok: false, reason: 'INVALID_LEDGER_ENTRY' };
    if (e.itemId !== def.itemId) return { ok: false, reason: 'LEDGER_ITEM_MISMATCH' };
    if (e.socketAnchor !== def.socketAnchor) {
      return { ok: false, reason: 'SOCKET_MISMATCH' };
    }
    entries.push({
      grantId: e.grantId, characterId: e.characterId, slot: e.slot,
      itemId: e.itemId, uid: e.uid, socketAnchor: e.socketAnchor,
      status: e.status,
    });
  }
  return { ok: true, entries };
}

function parseCommonInput(input, withProjections) {
  const required = ['contractId', 'specVersion', 'characterId', 'grantId', 'ledgerEntries'];
  if (withProjections) required.push('projections');
  const snap = snapshotObject(input, required, ['claimedReceipt']);
  if (!snap.ok) return { ok: false, reason: 'INVALID_INPUT' };
  const v = snap.values;
  if (v.contractId !== SHARED_EQUIP_CONTRACT_ID ||
      v.specVersion !== SHARED_EQUIP_SPEC_VERSION) {
    return { ok: false, reason: 'CONTRACT_PIN_MISMATCH' };
  }
  if (typeof v.characterId !== 'string' || !CHARACTER_ID_PATTERN.test(v.characterId)) {
    return { ok: false, reason: 'INVALID_CHARACTER_ID' };
  }
  if (typeof v.grantId !== 'string' || !GRANT_ID_PATTERN.test(v.grantId)) {
    return { ok: false, reason: 'INVALID_GRANT_ID' };
  }
  let claimedReceipt = null;
  if (Object.prototype.hasOwnProperty.call(v, 'claimedReceipt') &&
      v.claimedReceipt !== undefined && v.claimedReceipt !== null) {
    const receiptSnap = snapshotClaimedReceipt(v.claimedReceipt);
    if (!receiptSnap.ok) return { ok: false, reason: 'INVALID_CLAIMED_RECEIPT' };
    claimedReceipt = receiptSnap.values;
    if ((claimedReceipt.grantId !== undefined &&
         claimedReceipt.grantId !== v.grantId) ||
        (claimedReceipt.characterId !== undefined &&
         claimedReceipt.characterId !== v.characterId)) {
      return { ok: false, reason: 'RECEIPT_MISMATCH' };
    }
  }
  const ledger = parseLedgerEntries(v.ledgerEntries);
  if (!ledger.ok) return ledger;
  return {
    ok: true,
    characterId: v.characterId,
    grantId: v.grantId,
    claimedReceipt,
    entries: ledger.entries,
    projectionsRaw: withProjections ? v.projections : null,
  };
}

// 원장 스냅샷 기준 지급 판정. grant는 "호스트가 원자적으로 커밋하라"는
// 계획일 뿐, 이 함수가 지급을 실행하거나 진위를 보증하지 않는다.
function decide(parsed) {
  const { characterId, grantId, claimedReceipt, entries } = parsed;
  const mine = entries.filter((e) => e.characterId === characterId);
  const others = entries.filter((e) => e.characterId !== characterId);
  if (others.some((e) => e.grantId === grantId)) {
    return fail('DUPLICATE_GRANT_ID');
  }
  if (mine.length === 0) {
    if (claimedReceipt) return fail('UNVERIFIED_SELF_CLAIMED_RECEIPT');
    return deepFreeze({
      ok: true, action: 'grant', idempotent: false, verified: false,
      authority: 'host_ledger_snapshot_unverified',
      contractId: SHARED_EQUIP_CONTRACT_ID,
      specVersion: SHARED_EQUIP_SPEC_VERSION,
      characterId, grantId,
      plan: INITIAL_GRANT_DEFS.map((d) => ({
        slot: d.slot, itemId: d.itemId, socketAnchor: d.socketAnchor,
        visualId: d.visualId, defense: d.defense, uid: null,
        uidRequirement: 'host_issued_unique_not_template',
      })),
      hostRequirements: [...HOST_LEDGER_REQUIREMENTS],
    });
  }
  if (mine.length < INITIAL_GRANT_DEFS.length) {
    return fail('PARTIAL_INITIAL_GRANT_LEDGER');
  }
  if (mine.length > INITIAL_GRANT_DEFS.length) {
    return fail('EXCESS_INITIAL_GRANT_LEDGER');
  }
  const grantIds = new Set(mine.map((e) => e.grantId));
  if (grantIds.size !== 1) return fail('MIXED_GRANT_ID');
  if (!grantIds.has(grantId)) return fail('DUPLICATE_INITIAL_GRANT');
  const slots = new Set(mine.map((e) => e.slot));
  if (slots.size !== INITIAL_GRANT_DEFS.length) {
    return fail('DUPLICATE_INITIAL_GRANT_SLOT');
  }
  const uids = new Set();
  for (const e of mine) {
    if (TEMPLATE_UID_SET.has(e.uid)) return fail('TEMPLATE_UID_NOT_HOST_ISSUED');
    if (uids.has(e.uid)) return fail('DUPLICATE_UID');
    uids.add(e.uid);
  }
  if (others.some((e) => uids.has(e.uid))) return fail('DUPLICATE_UID');
  const ordered = INITIAL_GRANT_DEFS.map(
    (d) => mine.find((e) => e.slot === d.slot),
  );
  return deepFreeze({
    ok: true, action: 'already_granted', idempotent: true, verified: false,
    authority: 'host_ledger_snapshot_unverified',
    contractId: SHARED_EQUIP_CONTRACT_ID,
    specVersion: SHARED_EQUIP_SPEC_VERSION,
    characterId, grantId,
    entries: ordered.map((e) => ({ ...e })),
    hostRequirements: [...HOST_LEDGER_REQUIREMENTS],
  });
}

export function evaluateInitialGrant(input) {
  try {
    const parsed = parseCommonInput(input, false);
    if (!parsed.ok) return fail(parsed.reason);
    return decide(parsed);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

const PROJECTION_ENTRY_KEYS = [
  'slot', 'itemId', 'uid', 'socketAnchor', 'socketItemId', 'visualId', 'defense',
];

function parseProjections(raw) {
  const snap = snapshotArray(raw, PROJECTION_SOURCES.length);
  if (!snap.ok) return { ok: false, reason: 'INVALID_PROJECTIONS' };
  const projections = [];
  const seenSources = new Set();
  for (const rawProjection of snap.items) {
    const projSnap = snapshotObject(rawProjection, ['source', 'entries']);
    if (!projSnap.ok) return { ok: false, reason: 'INVALID_PROJECTION' };
    const source = projSnap.values.source;
    if (!SOURCE_SET.has(source)) {
      return { ok: false, reason: 'INVALID_PROJECTION_SOURCE' };
    }
    if (seenSources.has(source)) {
      return { ok: false, reason: 'DUPLICATE_PROJECTION_SOURCE' };
    }
    seenSources.add(source);
    const entriesSnap = snapshotArray(
      projSnap.values.entries, INITIAL_GRANT_DEFS.length,
    );
    if (!entriesSnap.ok) return { ok: false, reason: 'INVALID_PROJECTION' };
    const entries = [];
    const seenSlots = new Set();
    for (const rawEntry of entriesSnap.items) {
      const entrySnap = snapshotObject(rawEntry, PROJECTION_ENTRY_KEYS);
      if (!entrySnap.ok) return { ok: false, reason: 'INVALID_PROJECTION_ENTRY' };
      const e = entrySnap.values;
      const def = DEF_BY_SLOT.get(e.slot);
      if (!def) return { ok: false, reason: 'INVALID_PROJECTION_ENTRY' };
      if (seenSlots.has(e.slot)) {
        return { ok: false, reason: 'DUPLICATE_PROJECTION_SLOT' };
      }
      seenSlots.add(e.slot);
      for (const key of ['itemId', 'socketAnchor', 'socketItemId', 'visualId']) {
        if (e[key] !== null && typeof e[key] !== 'string') {
          return { ok: false, reason: 'INVALID_PROJECTION_ENTRY' };
        }
      }
      if (typeof e.uid !== 'string' || !UID_PATTERN.test(e.uid) ||
          !Number.isInteger(e.defense)) {
        return { ok: false, reason: 'INVALID_PROJECTION_ENTRY' };
      }
      // 소스별로 실제 관측 가능한 필드는 필수다. 관측 불가 필드는 null이며,
      // null이 아닌 값은 아래에서 정본/원장과 대조한다(지어낸 값 차단).
      if (source === 'ai_equip_auto_slot_v1' &&
          (e.itemId === null || e.visualId === null)) {
        return { ok: false, reason: 'INVALID_PROJECTION_ENTRY' };
      }
      if (source === 'equipped_state_11plus2_v1' &&
          (e.socketAnchor === null || e.socketItemId === null)) {
        return { ok: false, reason: 'INVALID_PROJECTION_ENTRY' };
      }
      entries.push({
        slot: e.slot, itemId: e.itemId, uid: e.uid,
        socketAnchor: e.socketAnchor, socketItemId: e.socketItemId,
        visualId: e.visualId, defense: e.defense,
      });
    }
    projections.push({ source, entries });
  }
  if (seenSources.size !== PROJECTION_SOURCES.length) {
    return { ok: false, reason: 'MISSING_PROJECTION_SOURCE' };
  }
  return { ok: true, projections };
}

// 원장 3종과 #790/#749 양쪽 projection의 UID/소켓/카탈로그 동기 검증.
// projection만 있고 원장이 없으면 위조 주장으로 거부한다.
export function verifyInitialGrantSync(input) {
  try {
    const parsed = parseCommonInput(input, true);
    if (!parsed.ok) return fail(parsed.reason);
    const proj = parseProjections(parsed.projectionsRaw);
    if (!proj.ok) return fail(proj.reason);
    const decision = decide(parsed);
    if (!decision.ok) return decision;
    if (decision.action === 'grant') {
      const claimed = proj.projections.some((p) => p.entries.length > 0);
      return fail(claimed
        ? 'UNVERIFIED_PROJECTION_WITHOUT_LEDGER'
        : 'INITIAL_GRANT_NOT_IN_LEDGER');
    }
    const ledgerBySlot = new Map(decision.entries.map((e) => [e.slot, e]));
    for (const projection of proj.projections) {
      if (projection.entries.length !== INITIAL_GRANT_DEFS.length) {
        return fail('MISSING_PROJECTION_SLOT');
      }
      for (const e of projection.entries) {
        const def = DEF_BY_SLOT.get(e.slot);
        const ledger = ledgerBySlot.get(e.slot);
        if (e.uid !== ledger.uid) return fail('UID_MISMATCH');
        if (e.itemId !== null && e.itemId !== def.itemId) {
          return fail('ITEM_MISMATCH');
        }
        if (e.socketAnchor !== null && e.socketAnchor !== ledger.socketAnchor) {
          return fail('SOCKET_MISMATCH');
        }
        if (e.socketItemId !== null && e.socketItemId !== ledger.uid) {
          return fail('SOCKET_MISMATCH');
        }
        if (e.visualId !== null && e.visualId !== def.visualId) {
          return fail('VISUAL_MISMATCH');
        }
        if (e.defense !== def.defense) return fail('DEFENSE_MISMATCH');
      }
    }
    return deepFreeze({
      ok: true, action: 'already_granted', idempotent: true,
      consistent: true, verified: false,
      authority: 'host_ledger_snapshot_unverified',
      contractId: SHARED_EQUIP_CONTRACT_ID,
      specVersion: SHARED_EQUIP_SPEC_VERSION,
      characterId: parsed.characterId, grantId: parsed.grantId,
      entries: decision.entries.map((e) => ({ ...e })),
    });
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
