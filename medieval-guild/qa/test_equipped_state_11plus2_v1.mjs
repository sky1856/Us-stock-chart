import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERSION, STATE_VERSION, MODULE_VERSION, LEFT_SLOTS, RIGHT_SLOTS, EQUIPMENT_SLOTS, POTION_SLOTS, ALL_SLOTS, BAG_LAYOUT, SLOT_SOCKETS,
  SHARED_EQUIP_SPEC, SHARED_EQUIP_CONTRACT_ID, SHARED_EQUIP_SPEC_VERSION, INITIAL_GRANT_DEFS,
  createEquippedState, createEmptyEquippedState, isEmptyEquippedState, projectInitialGrant,
  evaluateInitialGrant, verifyInitialGrantSync,
  validateState, validateItem, equip, unequip, getEquipped,
  listEquipped, projectSlots, totalStats, canSell, canDismantle, releaseForSell, releaseForDismantle,
  verifyBagCharacterMirror, isEquipmentSlot, summarize,
} from '../modules/equipped_state_11plus2_v1.js';
import * as contract from '../modules/shared_equip_contract_v1.js';

const OWNER = 'hero_1';
const OPTS = { ownerId: OWNER, job: 'warrior', level: 50 };
const sword = { id: 'sword_1', slot: 'weapon', weaponType: 'sword', rarity: 'rare', level: 10, classes: ['warrior', 'rogue'], stats: { attack: 20, critBp: 100 } };
const helm = { id: 'helm_1', slot: 'helm', rarity: 'common', level: 5, stats: { defense: 5, hp: 30 } };
const empty = () => createEquippedState(OWNER).state;

test('슬롯 구성: 좌6+우6=장비12, 물약2, 등불 제외, 소켓 anchor', () => {
  assert.equal(VERSION, 1);
  assert.equal(STATE_VERSION, 1);
  assert.equal(MODULE_VERSION, '1.1.0');
  // 사본 표가 아니라 공통 계약 객체를 그대로 재노출한다.
  assert.equal(SHARED_EQUIP_SPEC, contract.SHARED_EQUIP_SPEC);
  assert.equal(SLOT_SOCKETS, contract.SLOT_SOCKETS);
  assert.equal(SHARED_EQUIP_CONTRACT_ID, 'shared_equip_contract_v1');
  assert.equal(SHARED_EQUIP_SPEC_VERSION, '1.0.0');
  assert.deepEqual(LEFT_SLOTS, ['helm', 'cloak', 'armor', 'pants', 'gloves', 'boots']);
  assert.deepEqual(RIGHT_SLOTS, ['weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2']);
  assert.equal(EQUIPMENT_SLOTS.length, 12);
  assert.deepEqual(POTION_SLOTS, ['potion_hp', 'potion_mp']);
  assert.equal(ALL_SLOTS.length, 14);
  assert.ok(!ALL_SLOTS.includes('lantern'));
  assert.equal(BAG_LAYOUT.equipmentCount, 12);
  assert.equal(SLOT_SOCKETS.weapon, 'socket_hand_r');
  assert.equal(isEquipmentSlot('potion_hp'), false);
});

test('owner 필수 상태, 착용·교체·해제, projection에 소켓 포함', () => {
  assert.equal(createEquippedState().reason, 'INVALID_OWNER_ID');
  assert.equal(createEquippedState('constructor').ok, true); // id 패턴 허용, 조회는 Map/Set
  const s0 = empty();
  assert.equal(validateState(s0).ok, true);
  const r1 = equip(s0, 'weapon', sword, OPTS);
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(r1.equipped.socket.anchor, 'socket_hand_r');
  assert.equal(r1.equipped.socket.itemId, 'sword_1');
  assert.equal(s0.slots.weapon, null, '입력 불변');
  const r2 = equip(r1.state, 'weapon', { ...sword, id: 'sword_2', stats: { attack: 30 } }, OPTS);
  assert.equal(r2.previous.id, 'sword_1');
  assert.equal(unequip(r2.state, 'weapon').removed.id, 'sword_2');
  assert.equal(getEquipped(r2.state, 'weapon').item.id, 'sword_2');
  assert.equal(projectSlots(r2.state).slots.weapon.socket.slot, 'weapon');
});

test('DOT 반례: options 생략/owner·job·level 누락 시 제한 아이템 착용 불가', () => {
  const s0 = empty();
  const staff = { id: 'staff_1', slot: 'weapon', weaponType: 'staff', rarity: 'legendary', level: 50, classes: ['mage'], stats: { intelligence: 40 } };
  assert.equal(equip(s0, 'weapon', staff).reason, 'OPTIONS_REQUIRED');
  assert.equal(equip(s0, 'weapon', staff, {}).reason, 'OPTIONS_REQUIRED');
  assert.equal(equip(s0, 'weapon', staff, { ownerId: OWNER, job: 'mage' }).reason, 'OPTIONS_REQUIRED');
  assert.equal(equip(s0, 'weapon', staff, { ownerId: 'other_1', job: 'mage', level: 50 }).reason, 'OWNER_MISMATCH');
  assert.equal(equip(s0, 'weapon', staff, { ownerId: OWNER, job: 'warrior', level: 50 }).reason, 'CLASS_RESTRICTED');
  assert.equal(equip(s0, 'weapon', staff, { ownerId: OWNER, job: 'mage', level: 49 }).reason, 'LEVEL_TOO_LOW');
  assert.equal(equip(s0, 'weapon', staff, { ownerId: OWNER, job: 'mage', level: 50 }).ok, true);
  assert.equal(equip(s0, 'weapon', staff, { ownerId: OWNER, job: 'constructor', level: 50 }).reason, 'UNKNOWN_JOB');
});

test('DOT 반례: shield→weapon 차단, staff 정본 item 허용, constructor 방어', () => {
  const s0 = empty();
  const shield = { id: 'shield_1', slot: 'offhand', weaponType: 'shield', rarity: 'rare', level: 10, classes: ['warrior'], stats: { defense: 12 } };
  assert.equal(equip(s0, 'offhand', shield, OPTS).ok, true);
  assert.equal(equip(s0, 'weapon', { ...shield, slot: 'weapon' }, OPTS).reason, 'WEAPON_TYPE_SLOT_MISMATCH');
  assert.equal(validateItem({ ...sword, weaponType: 'constructor' }).reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(validateItem({ ...sword, weaponType: '__proto__' }).reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(validateItem({ id: 'w_1', slot: 'weapon', rarity: 'rare', level: 10, stats: {} }).reason, 'WEAPON_TYPE_REQUIRED');
  assert.equal(validateItem({ ...sword, rarity: 'constructor' }).reason, 'INVALID_RARITY');
  assert.equal(validateItem({ ...sword, stats: { attack: 10000 } }).reason, 'STAT_OUT_OF_RANGE');
  assert.equal(validateItem({ ...sword, level: undefined }).reason, 'INVALID_ITEM_LEVEL');
});

test('거부: 등불/미지 슬롯/슬롯 불일치/중복, 실패 state는 clone(입력 동결 금지)', () => {
  const s0 = empty();
  assert.equal(equip(s0, 'lantern', { id: 'lamp_1', slot: 'lantern' }, OPTS).reason, 'LANTERN_NOT_EQUIPMENT');
  assert.equal(equip(s0, 'hat', helm, OPTS).reason, 'UNKNOWN_SLOT');
  assert.equal(equip(s0, 'armor', helm, OPTS).reason, 'SLOT_MISMATCH');
  const s1 = equip(s0, 'weapon', sword, OPTS).state;
  assert.equal(equip(s1, 'weapon', sword, OPTS).reason, 'ALREADY_EQUIPPED');
  assert.equal(equip(s1, 'offhand', { id: 'sword_1', slot: 'offhand', weaponType: 'shield', rarity: 'rare', level: 10, stats: {} }, OPTS).reason, 'DUPLICATE_ITEM');
  // mutable 외부 state: 실패해도 동결되지 않고, 반환 state는 clone이라 이후 변조와 무관
  const mutable = JSON.parse(JSON.stringify(s1));
  const failed = equip(mutable, 'armor', helm, OPTS);
  assert.equal(failed.ok, false);
  assert.equal(Object.isFrozen(mutable), false);
  assert.equal(Object.isFrozen(mutable.slots.weapon), false);
  assert.notEqual(failed.state, mutable);
  mutable.slots.weapon.stats.attack = 999;
  assert.equal(failed.state.slots.weapon.stats.attack, 20);
  assert.ok(Object.isFrozen(failed.state));
});

test('반지/물약/전 슬롯 합산', () => {
  let state = empty();
  const ring = { id: 'ring_a', slot: 'ring', rarity: 'fine', level: 10, stats: { attack: 3 } };
  state = equip(state, 'ring1', ring, OPTS).state;
  assert.equal(state.slots.ring1.socket.anchor, 'socket_finger_r');
  assert.equal(equip(empty(), 'amulet', ring, OPTS).reason, 'SLOT_MISMATCH');
  const potion = { id: 'hp_pot', slot: 'potion_hp', amount: 5 };
  state = equip(state, 'potion_hp', potion, OPTS).state;
  assert.equal(totalStats(state).potionCount, 1);
  assert.equal(validateItem({ ...potion, stats: { hp: 999 } }).reason, 'INVALID_POTION_STATS');
  let full = empty();
  for (const slot of EQUIPMENT_SLOTS) {
    const item = { id: `it_${slot}`, slot, rarity: 'common', level: 50, stats: { attack: 1, defense: 2, hp: 10 } };
    if (slot === 'weapon') item.weaponType = 'sword';
    if (slot === 'offhand') item.weaponType = 'shield';
    const r = equip(full, slot, item, OPTS);
    assert.equal(r.ok, true, slot);
    full = r.state;
  }
  assert.equal(totalStats(full).equippedCount, 12);
  assert.equal(listEquipped(full).entries.length, 14);
  assert.equal(summarize(full).ownerId, OWNER);
});

test('옵션 검증: 중복/값 범위/개수/직업', () => {
  const sharp = { id: 'sharp', nameKo: '예리한', stat: 'attack', value: 14 };
  const item = { ...sword, affixes: [sharp] };
  assert.equal(validateItem(item, 'weapon').ok, true, JSON.stringify(validateItem(item, 'weapon')));
  assert.equal(validateItem({ ...sword, affixes: [sharp, sharp] }).reason, 'DUPLICATE_AFFIX');
  assert.equal(validateItem({ ...sword, affixes: [{ ...sharp, value: 10000 }] }).reason, 'INVALID_AFFIX_VALUE');
  assert.equal(validateItem({ ...sword, rarity: 'common', affixes: [{ ...sharp, value: 10 }] }).reason, 'AFFIX_COUNT_EXCEEDS_RARITY');
  assert.equal(validateItem({ ...sword, affixes: [{ id: 'constructor', nameKo: 'x', stat: 'attack', value: 1 }] }).reason, 'UNKNOWN_AFFIX');
});

test('유품 판매/분해 거부', () => {
  const heirloom = { id: 'heir_1', slot: 'amulet', rarity: 'legendary', level: 50, isHeirloom: true, stats: { hp: 50 } };
  assert.equal(canSell(heirloom).reason, 'HEIRLOOM_PROTECTED');
  assert.equal(canDismantle(heirloom).reason, 'HEIRLOOM_PROTECTED');
  assert.equal(canSell(sword).ok, true);
  const s1 = equip(empty(), 'amulet', heirloom, OPTS).state;
  assert.equal(releaseForSell(s1, 'amulet').ok, false);
  assert.equal(releaseForDismantle(s1, 'amulet').reason, 'HEIRLOOM_PROTECTED');
  assert.equal(unequip(s1, 'amulet').ok, true);
  assert.equal(summarize(s1).heirloomCount, 1);
});

test('DOT 반례: mirror는 id만이 아니라 전체 item·소켓 projection 비교', () => {
  let state = empty();
  state = equip(state, 'weapon', sword, OPTS).state;
  state = equip(state, 'helm', helm, OPTS).state;
  assert.equal(verifyBagCharacterMirror(state, state).ok, true);
  // 같은 id, 다른 stats → 기존 mirror PASS 반례 차단
  const bag = projectSlots(state).slots;
  const diverged = JSON.parse(JSON.stringify(bag));
  diverged.weapon.stats.attack = 9999 % 33; // 범위 내 다른 값
  const bad = verifyBagCharacterMirror({ ownerId: OWNER, slots: bag }, { ownerId: OWNER, slots: diverged });
  assert.equal(bad.reason, 'MIRROR_MISMATCH');
  assert.ok(bad.details.mismatches[0].fields.includes('stats'));
  // 소켓만 변조
  const sock = JSON.parse(JSON.stringify(bag));
  sock.weapon.socket.anchor = 'socket_hand_l';
  assert.equal(verifyBagCharacterMirror({ ownerId: OWNER, slots: bag }, { ownerId: OWNER, slots: sock }).ok, false);
  // owner 불일치 / owner 없음
  assert.equal(verifyBagCharacterMirror(state, { ...state, ownerId: 'other_1' }).reason, 'OWNER_MISMATCH');
  assert.equal(verifyBagCharacterMirror(bag, bag).reason, 'OWNER_REQUIRED');
  assert.equal(verifyBagCharacterMirror(bag, bag, OWNER).ok, true);
  const missing = { ...bag }; delete missing.ring2;
  assert.equal(verifyBagCharacterMirror({ ownerId: OWNER, slots: missing }, state).reason, 'MIRROR_SLOT_MISSING');
});

test('불변성/순수성', () => {
  const item = { ...helm };
  const snapshot = JSON.stringify(item);
  const r = equip(empty(), 'helm', item, OPTS);
  assert.equal(JSON.stringify(item), snapshot);
  assert.equal(Object.isFrozen(item), false);
  assert.ok(Object.isFrozen(r.state.slots.helm.stats));
  assert.equal(validateState(null).ok, false);
  const src = readFileSync(new URL('../modules/equipped_state_11plus2_v1.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.|new Date|document\.|window\.|localStorage|fetch\(/.test(src));
});

test('DOT 반례2: 물약 affixes 비배열 거부(throw 금지), 실패 state도 projection 정본', () => {
  assert.equal(validateItem({ id: 'p_1', slot: 'potion_hp', amount: 1, affixes: 123 }).reason, 'INVALID_POTION_ITEM');
  assert.equal(validateItem({ id: 'p_1', slot: 'potion_hp', amount: 1, affixes: {} }).reason, 'INVALID_POTION_ITEM');
  // 소켓 없고 classes/affixes 순서가 비정본인 mutable state에서 실패해도
  // 반환 state는 전체 item·소켓 projection 정본이고 입력은 동결/변경되지 않는다.
  const raw = JSON.parse(JSON.stringify(equip(empty(), 'weapon', {
    ...sword, classes: ['rogue', 'warrior'],
    affixes: [
      { id: 'vital', nameKo: '생명력의', stat: 'hp', value: 60 },
      { id: 'sharp', nameKo: '예리한', stat: 'attack', value: 14 },
    ],
  }, OPTS).state));
  delete raw.slots.weapon.socket;
  raw.slots.weapon.classes.reverse();
  raw.slots.weapon.affixes.reverse();
  const snapshot = JSON.stringify(raw);
  const failed = equip(raw, 'armor', helm, OPTS);
  assert.equal(failed.reason, 'SLOT_MISMATCH');
  assert.equal(failed.state.slots.weapon.socket.anchor, 'socket_hand_r');
  assert.deepEqual(failed.state.slots.weapon.classes, ['rogue', 'warrior']);
  assert.deepEqual(failed.state.slots.weapon.affixes.map((a) => a.id), ['sharp', 'vital']);
  assert.equal(JSON.stringify(raw), snapshot);
  assert.equal(Object.isFrozen(raw), false);
  assert.ok(Object.isFrozen(failed.state.slots.weapon.socket));
});

test('mirror: classes/affixes 순서 차이는 동일, name 차이는 mismatch', () => {
  const state = equip(empty(), 'weapon', { ...sword, name: '검' }, OPTS).state;
  const bag = projectSlots(state).slots;
  const reordered = JSON.parse(JSON.stringify(bag));
  reordered.weapon.classes.reverse();
  assert.equal(verifyBagCharacterMirror({ ownerId: OWNER, slots: bag }, { ownerId: OWNER, slots: reordered }).ok, true);
  const renamed = JSON.parse(JSON.stringify(bag));
  renamed.weapon.name = '다른검';
  const bad = verifyBagCharacterMirror({ ownerId: OWNER, slots: bag }, { ownerId: OWNER, slots: renamed });
  assert.equal(bad.reason, 'MIRROR_MISMATCH');
  assert.ok(bad.details.mismatches[0].fields.includes('name'));
});

const GRANT_ID = 'grant_hero1_001';
const GRANT_UIDS = {
  armor: 'uid_hero1_tunic', pants: 'uid_hero1_pants', boots: 'uid_hero1_shoes',
};
function ledgerEntries(overrides = {}) {
  return INITIAL_GRANT_DEFS.map((def) => ({
    grantId: GRANT_ID, characterId: OWNER, slot: def.slot, itemId: def.itemId,
    uid: GRANT_UIDS[def.slot], socketAnchor: def.socketAnchor, status: 'granted',
    ...overrides,
  }));
}
function grantInput(ledger, extra = {}) {
  return {
    contractId: SHARED_EQUIP_CONTRACT_ID, specVersion: SHARED_EQUIP_SPEC_VERSION,
    characterId: OWNER, grantId: GRANT_ID, ledgerEntries: ledger, ...extra,
  };
}
function initialGrantState749() {
  let state = createEmptyEquippedState(OWNER).state;
  for (const def of INITIAL_GRANT_DEFS) {
    const r = equip(state, def.slot, {
      id: GRANT_UIDS[def.slot], slot: def.slot, rarity: def.rarity,
      level: def.level, stats: { defense: def.defense },
    }, { ownerId: OWNER, job: 'warrior', level: 1 });
    assert.equal(r.ok, true, JSON.stringify(r));
    state = r.state;
  }
  return state;
}
function projection790() {
  return {
    source: 'ai_equip_auto_slot_v1',
    entries: INITIAL_GRANT_DEFS.map((def) => ({
      slot: def.slot, itemId: def.itemId, uid: GRANT_UIDS[def.slot],
      socketAnchor: null, socketItemId: null, visualId: def.visualId,
      defense: def.defense,
    })),
  };
}

test('닷 경계: createEquippedState는 빈 컨테이너 0장착, 지급 아님', () => {
  const legacy = createEquippedState(OWNER);
  const explicit = createEmptyEquippedState(OWNER);
  assert.deepEqual(legacy.state, explicit.state);
  assert.equal(legacy.meta.boundary, 'empty_container');
  assert.equal(legacy.meta.equippedCount, 0);
  assert.equal(legacy.meta.grantsInitialItems, false);
  assert.equal(legacy.meta.contractId, SHARED_EQUIP_CONTRACT_ID);
  assert.equal(ALL_SLOTS.filter((slot) => legacy.state.slots[slot]).length, 0);
  assert.equal(isEmptyEquippedState(legacy.state), true);
  assert.equal(isEmptyEquippedState(initialGrantState749()), false);
  assert.equal(isEmptyEquippedState(null), false);
  // 빈 컨테이너는 초기 지급 projection이 아니다.
  assert.equal(projectInitialGrant(legacy.state).reason, 'NOT_INITIAL_GRANT_STATE');
});

test('호스트 단일 원장 exactly-once: 지급 계획→커밋→같은 grantId 재시도 no-op', () => {
  const plan = evaluateInitialGrant(grantInput([]));
  assert.equal(plan.ok, true);
  assert.equal(plan.action, 'grant');
  assert.equal(plan.verified, false);
  assert.deepEqual(plan.plan.map((p) => p.slot), ['armor', 'pants', 'boots']);
  assert.ok(plan.plan.every((p) => p.uid === null));
  assert.ok(plan.hostRequirements.includes('commit_all_3_entries_in_one_transaction'));
  // 호스트가 3종을 원자 커밋한 뒤 같은 grantId 재시도는 already_granted.
  const retry = evaluateInitialGrant(grantInput(ledgerEntries()));
  assert.equal(retry.ok, true);
  assert.equal(retry.action, 'already_granted');
  assert.equal(retry.idempotent, true);
  assert.equal(retry.verified, false);
  assert.deepEqual(retry.entries.map((e) => e.uid),
    ['uid_hero1_tunic', 'uid_hero1_pants', 'uid_hero1_shoes']);
  // 다른 grantId로 다시 지급 시도 = 중복 지급 거부.
  assert.equal(evaluateInitialGrant(
    grantInput(ledgerEntries(), { grantId: 'grant_hero1_002' }),
  ).reason, 'DUPLICATE_INITIAL_GRANT');
  // 부분 커밋(1~2종)은 재지급하지 않고 거부, 초과/혼합 grantId도 거부.
  assert.equal(evaluateInitialGrant(grantInput(ledgerEntries().slice(0, 2))).reason,
    'PARTIAL_INITIAL_GRANT_LEDGER');
  assert.equal(evaluateInitialGrant(
    grantInput([...ledgerEntries(), { ...ledgerEntries()[0], uid: 'uid_extra_1' }]),
  ).reason, 'EXCESS_INITIAL_GRANT_LEDGER');
  const mixed = ledgerEntries();
  mixed[2] = { ...mixed[2], grantId: 'grant_other_001' };
  assert.equal(evaluateInitialGrant(grantInput(mixed)).reason, 'MIXED_GRANT_ID');
  // grantId를 다른 캐릭터가 이미 쓴 경우, UID를 다른 캐릭터가 쓴 경우 거부.
  assert.equal(evaluateInitialGrant(grantInput(
    ledgerEntries({ characterId: 'hero_2' }),
  )).reason, 'DUPLICATE_GRANT_ID');
  const uidClash = [
    ...ledgerEntries(),
    { ...ledgerEntries()[0], grantId: 'grant_hero2_001', characterId: 'hero_2' },
  ];
  assert.equal(evaluateInitialGrant(grantInput(uidClash)).reason, 'DUPLICATE_UID');
  // 템플릿 UID 그대로 원장에 기록하면 거부(캐릭터 간 복제 방지).
  const template = ledgerEntries();
  template[0] = { ...template[0], uid: 'initial_cloth_tunic' };
  assert.equal(evaluateInitialGrant(grantInput(template)).reason,
    'TEMPLATE_UID_NOT_HOST_ISSUED');
  // 핀 불일치 거부.
  assert.equal(evaluateInitialGrant(
    grantInput([], { specVersion: '9.9.9' }),
  ).reason, 'CONTRACT_PIN_MISMATCH');
});

test('자칭 receipt/projection 위조는 원장 없이 지급·동기 인정 불가', () => {
  const forgedReceipt = evaluateInitialGrant(grantInput([], {
    claimedReceipt: { grantId: GRANT_ID, characterId: OWNER, status: 'granted' },
  }));
  assert.equal(forgedReceipt.ok, false);
  assert.equal(forgedReceipt.reason, 'UNVERIFIED_SELF_CLAIMED_RECEIPT');
  assert.equal(forgedReceipt.verified, false);
  const proj749 = projectInitialGrant(initialGrantState749()).projection;
  const noLedger = verifyInitialGrantSync(
    grantInput([], { projections: [projection790(), proj749] }),
  );
  assert.equal(noLedger.reason, 'UNVERIFIED_PROJECTION_WITHOUT_LEDGER');
  assert.equal(noLedger.verified, false);
  // receipt 주장이 원장과 다르면 거부, 같아도 권위는 원장뿐(verified=false).
  assert.equal(evaluateInitialGrant(grantInput(ledgerEntries(), {
    claimedReceipt: { grantId: 'grant_forged_1', characterId: OWNER },
  })).reason, 'RECEIPT_MISMATCH');
  assert.equal(evaluateInitialGrant(grantInput(ledgerEntries(), {
    claimedReceipt: { grantId: GRANT_ID, characterId: OWNER },
  })).verified, false);
});

test('UID/소켓 동기 검증: 양쪽 projection 일치 시 consistent, 불일치 거부', () => {
  const proj749 = projectInitialGrant(initialGrantState749());
  assert.equal(proj749.ok, true);
  assert.equal(proj749.ownerId, OWNER);
  assert.deepEqual(proj749.projection.entries.map((e) => e.uid),
    ['uid_hero1_tunic', 'uid_hero1_pants', 'uid_hero1_shoes']);
  assert.deepEqual(proj749.projection.entries.map((e) => e.socketAnchor),
    ['socket_torso', 'socket_legs', 'socket_feet']);
  const ok = verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [projection790(), proj749.projection],
  }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.consistent, true);
  assert.equal(ok.verified, false);
  // UID 불일치.
  const badUid = projection790();
  badUid.entries[0] = { ...badUid.entries[0], uid: 'uid_forged_1' };
  assert.equal(verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [badUid, proj749.projection],
  })).reason, 'UID_MISMATCH');
  // 소켓 anchor 불일치 / socket.itemId 불일치.
  const badSocket = JSON.parse(JSON.stringify(proj749.projection));
  badSocket.entries[1].socketAnchor = 'socket_feet';
  assert.equal(verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [projection790(), badSocket],
  })).reason, 'SOCKET_MISMATCH');
  const badSocketItem = JSON.parse(JSON.stringify(proj749.projection));
  badSocketItem.entries[0].socketItemId = 'uid_someone_else';
  assert.equal(verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [projection790(), badSocketItem],
  })).reason, 'SOCKET_MISMATCH');
  // 원장 소켓 자체가 정본과 다르면 거부.
  const badLedger = ledgerEntries();
  badLedger[2] = { ...badLedger[2], socketAnchor: 'socket_legs' };
  assert.equal(evaluateInitialGrant(grantInput(badLedger)).reason, 'SOCKET_MISMATCH');
  // 한쪽 projection 누락 거부.
  assert.equal(verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [proj749.projection],
  })).reason, 'MISSING_PROJECTION_SOURCE');
  // getter 입력 fail-closed.
  const evil = grantInput([]);
  Object.defineProperty(evil, 'ledgerEntries', { get() { throw new Error('boom'); } });
  assert.equal(evaluateInitialGrant(evil).ok, false);
});
