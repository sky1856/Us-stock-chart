import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACQUIRE_VERIFIED, ALL_SLOTS, EQUIP_SLOTS, POTION_SLOTS, SHARED_EQUIP_SPEC,
  SHARED_EQUIP_CONTRACT_ID, SHARED_EQUIP_SPEC_VERSION, INITIAL_GRANT_DEFS,
  SLOT_SOCKETS, UNVERIFIED_REASON, VERSION,
  createEquipState, createInitialGrantEquipState, projectInitialGrant,
  evaluateInitialGrant, verifyInitialGrantSync,
  stepEquip, validateEquipState,
} from '../modules/ai_equip_auto_slot_v1.js';
import * as contract from '../../../../modules/shared_equip_contract_v1.js';

let serial = 0;
function item(overrides = {}) {
  return {
    uid: 'uid-1', id: 'iron_sword', kind: 'weapon', nameKo: '철검',
    atkBonus: 10, defBonus: 0, visualId: 'weapon_iron_sword', ...overrides,
  };
}
function acquire(state, it, receiptOverrides = {}) {
  serial += 1;
  return stepEquip(state, {
    action: 'acquire',
    item: it,
    hostReceipt: {
      id: `receipt-${serial}`, kind: 'item_acquire', serial,
      uid: it.uid, itemId: it.id, atkBonus: it.atkBonus, defBonus: it.defBonus,
      ...receiptOverrides,
    },
  });
}

test('v1.3.0 본편 12장비+2물약, 초기 상의·바지·신발 3장착, #749 공유 스펙', () => {
  assert.equal(VERSION, '1.3.0');
  // 사본 표가 아니라 공통 계약 객체를 그대로 재노출한다.
  assert.equal(SHARED_EQUIP_SPEC, contract.SHARED_EQUIP_SPEC);
  assert.equal(SLOT_SOCKETS, contract.SLOT_SOCKETS);
  assert.equal(SHARED_EQUIP_CONTRACT_ID, 'shared_equip_contract_v1');
  assert.equal(SHARED_EQUIP_SPEC_VERSION, '1.0.0');
  assert.deepEqual([...EQUIP_SLOTS], [
    'helm', 'cloak', 'armor', 'pants', 'gloves', 'boots',
    'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
  ]);
  assert.deepEqual([...POTION_SLOTS], ['potion_hp', 'potion_mp']);
  assert.equal(SHARED_EQUIP_SPEC.equipmentCount, 12);
  assert.equal(SHARED_EQUIP_SPEC.potionCount, 2);
  assert.deepEqual([...SHARED_EQUIP_SPEC.initialGrantSlots], ['armor', 'pants', 'boots']);
  const r = createEquipState();
  assert.equal(r.ok, true);
  assert.equal(r.verified, false);
  assert.equal(r.contractId, SHARED_EQUIP_CONTRACT_ID);
  assert.equal(r.meta.boundary, 'initial_grant_state');
  assert.equal(r.meta.equippedCount, 3);
  assert.equal(r.meta.grantsInitialItems, true);
  assert.equal(r.meta.templateUidsMustBeReplacedByHost, true);
  assert.deepEqual(createInitialGrantEquipState().state, r.state);
  const s = r.state;
  assert.deepEqual(Object.keys(s.equipped).sort(), [...ALL_SLOTS].sort());
  assert.equal(s.equipped.armor.id, 'cloth_tunic');
  assert.equal(s.equipped.pants.id, 'cloth_pants');
  assert.equal(s.equipped.boots.id, 'cloth_shoes');
  assert.equal(ALL_SLOTS.filter((slot) => s.equipped[slot]).length, 3);
  assert.equal(s.totalAtk, 0);
  assert.equal(s.totalDef, 4);
  assert.equal(s.bag.length, 0);
  assert.equal(validateEquipState(s).ok, true);
});

test('P1: 자칭 item_acquire receipt + made-up 아이템은 ok 불가 (unverified)', () => {
  serial = 0;
  const s = createEquipState().state;
  assert.equal(ACQUIRE_VERIFIED, false);
  const madeUp = item({ uid: 'uid-made', id: 'made_up_blade', atkBonus: 999 });
  const r = acquire(s, madeUp);
  assert.equal(r.ok, false);
  assert.equal(r.reason, UNVERIFIED_REASON);
  assert.equal(r.verified, false);
  assert.deepEqual([...r.unverified], [
    'item_catalog', 'host_issuance_ledger', 'host_consumption_ledger',
  ]);
  // 그럴듯한 정본풍 아이템·유품·물약도 카탈로그/원장 전에는 동일하게 차단.
  for (const it of [
    item({ uid: 'uid-a' }),
    item({ uid: 'uid-h', id: 'heirloom_rusty_sword', atkBonus: 18 }),
    item({
      uid: 'uid-p', id: 'red_potion', kind: 'potion_hp', atkBonus: 0,
      visualId: 'potion_red',
    }),
    item({
      uid: 'uid-r', id: 'copper_ring', kind: 'ring', atkBonus: 0,
      visualId: 'ring_copper',
    }),
  ]) {
    assert.equal(acquire(s, it).reason, UNVERIFIED_REASON);
  }
  // 차단된 acquire는 state를 바꾸지 않는다.
  assert.equal(validateEquipState(s).ok, true);
  assert.equal(s.consumedReceiptIds.length, 0);
  assert.equal(s.lastHostSerial, 0);
});

test('receipt 불일치/모호 종류/위조 스탯은 unverified 이전에 거부', () => {
  serial = 100;
  const s = createEquipState().state;
  assert.equal(acquire(s, item({ atkBonus: 99999999 })).reason, 'INVALID_ITEM_STATS');
  assert.equal(acquire(s, item({ kind: 'accessory' })).reason, 'AMBIGUOUS_ACCESSORY_KIND');
  assert.equal(acquire(s, item({ kind: 'potion' })).reason, 'AMBIGUOUS_POTION_KIND');
  assert.equal(stepEquip(s, { action: 'acquire', item: item() }).ok, false);
  serial += 1;
  assert.equal(stepEquip(s, {
    action: 'acquire', item: item(),
    hostReceipt: {
      id: 'receipt-x', kind: 'item_acquire', serial,
      uid: 'uid-1', itemId: 'iron_sword', atkBonus: 999, defBonus: 0,
    },
  }).reason, 'HOST_RECEIPT_MISMATCH');
  const dupInitial = item({
    uid: 'uid-cloth-2', id: 'cloth_pants', kind: 'pants', nameKo: '천 바지',
    atkBonus: 0, defBonus: 1, visualId: 'pants_cloth_pants',
  });
  assert.equal(acquire(s, dupInitial).reason, 'DUPLICATE_INITIAL_GRANT_ITEM');
});

test('초기 3종 unequip/swap만 동작, totals·visuals 동기', () => {
  const s = createEquipState().state;
  const r1 = stepEquip(s, { action: 'unequip', slot: 'pants' });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.equipped.pants, null);
  assert.equal(r1.state.bag[0].id, 'cloth_pants');
  assert.equal(r1.state.totalDef, 3);
  assert.equal(r1.state.visuals.pants, null);
  assert.ok(r1.events.includes('SYNC_STATS_AND_VISUALS'));
  const r2 = stepEquip(r1.state, { action: 'swap_from_bag', bagIndex: 0 });
  assert.equal(r2.state.equipped.pants.id, 'cloth_pants');
  assert.equal(r2.state.totalDef, 4);
  assert.equal(stepEquip(r2.state, { action: 'unequip', slot: 'weapon' }).reason,
    'SLOT_ALREADY_EMPTY');
  assert.equal(stepEquip(r2.state, { action: 'unequip', slot: 'cape' }).reason,
    'UNKNOWN_SLOT');
  assert.equal(stepEquip(r2.state, { action: 'unequip', slot: '__proto__' }).reason,
    'UNKNOWN_SLOT');
});

test('위조 state: 초기 3종 외 아이템/receipt 원장 위조/bag:null 거부', () => {
  const s = createEquipState().state;
  assert.equal(validateEquipState({ ...s, bag: null }).ok, false);
  assert.equal(validateEquipState({ ...s, totalAtk: 999999 }).ok, false);
  // made-up 아이템을 직접 심고 자칭 receipt 원장까지 맞춘 state도 거부.
  const forged = {
    ...s,
    equipped: { ...s.equipped, weapon: item({ uid: 'uid-made' }) },
    totalAtk: 10,
    visuals: { ...s.visuals, weapon: 'weapon_iron_sword' },
    consumedReceiptIds: ['receipt-forged'],
    lastHostSerial: 1,
  };
  assert.equal(validateEquipState(forged).ok, false);
  assert.equal(stepEquip(forged, { action: 'unequip', slot: 'armor' }).ok, false);
  // 초기 아이템 스탯 위조도 거부.
  assert.equal(validateEquipState({
    ...s,
    equipped: { ...s.equipped, boots: { ...s.equipped.boots, defBonus: 99 } },
    totalDef: 102,
  }).ok, false);
});

test('getter/던지는 Proxy/revoked Proxy fail-closed', () => {
  const s = createEquipState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepEquip(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepEquip(s, proxy).ok, false);
  assert.equal(stepEquip(proxy, { action: 'unequip', slot: 'armor' }).ok, false);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(stepEquip(revoked.proxy, { action: 'unequip', slot: 'armor' }).ok, false);
  assert.equal(stepEquip(s, revoked.proxy).ok, false);
  assert.equal(validateEquipState(revoked.proxy).ok, false);
});

const GRANT_ID = 'grant_hero1_001';
const GRANT_UIDS = {
  armor: 'uid_hero1_tunic', pants: 'uid_hero1_pants', boots: 'uid_hero1_shoes',
};
function ledgerEntries(overrides = {}) {
  return INITIAL_GRANT_DEFS.map((def) => ({
    grantId: GRANT_ID, characterId: 'hero_1', slot: def.slot, itemId: def.itemId,
    uid: GRANT_UIDS[def.slot], socketAnchor: def.socketAnchor, status: 'granted',
    ...overrides,
  }));
}
function grantInput(ledger, extra = {}) {
  return {
    contractId: SHARED_EQUIP_CONTRACT_ID, specVersion: SHARED_EQUIP_SPEC_VERSION,
    characterId: 'hero_1', grantId: GRANT_ID, ledgerEntries: ledger, ...extra,
  };
}
// 호스트가 템플릿 UID를 캐릭터별 UID로 교체한 실제 지급 상태.
function hostGrantedState() {
  const state = JSON.parse(JSON.stringify(createInitialGrantEquipState().state));
  for (const def of INITIAL_GRANT_DEFS) {
    state.equipped[def.slot].uid = GRANT_UIDS[def.slot];
  }
  assert.equal(validateEquipState(state).ok, true);
  return state;
}
function projection749() {
  return {
    source: 'equipped_state_11plus2_v1',
    entries: INITIAL_GRANT_DEFS.map((def) => ({
      slot: def.slot, itemId: null, uid: GRANT_UIDS[def.slot],
      socketAnchor: def.socketAnchor, socketItemId: GRANT_UIDS[def.slot],
      visualId: null, defense: def.defense,
    })),
  };
}

test('호스트 단일 원장 exactly-once: 계획→커밋→같은 grantId 재시도 no-op', () => {
  const plan = evaluateInitialGrant(grantInput([]));
  assert.equal(plan.ok, true);
  assert.equal(plan.action, 'grant');
  assert.equal(plan.verified, false);
  assert.deepEqual(plan.plan.map((p) => p.itemId),
    ['cloth_tunic', 'cloth_pants', 'cloth_shoes']);
  assert.ok(plan.plan.every((p) => p.uid === null));
  const retry = evaluateInitialGrant(grantInput(ledgerEntries()));
  assert.equal(retry.action, 'already_granted');
  assert.equal(retry.idempotent, true);
  assert.equal(retry.verified, false);
  // 다른 grantId 재지급, 부분 원장, grantId 타 캐릭터 사용은 거부.
  assert.equal(evaluateInitialGrant(
    grantInput(ledgerEntries(), { grantId: 'grant_hero1_002' }),
  ).reason, 'DUPLICATE_INITIAL_GRANT');
  assert.equal(evaluateInitialGrant(grantInput(ledgerEntries().slice(0, 1))).reason,
    'PARTIAL_INITIAL_GRANT_LEDGER');
  assert.equal(evaluateInitialGrant(grantInput(
    ledgerEntries({ characterId: 'hero_2' }),
  )).reason, 'DUPLICATE_GRANT_ID');
  const uidClash = [
    ...ledgerEntries(),
    { ...ledgerEntries()[1], grantId: 'grant_hero2_001', characterId: 'hero_2' },
  ];
  assert.equal(evaluateInitialGrant(grantInput(uidClash)).reason, 'DUPLICATE_UID');
  // 템플릿 UID를 그대로 지급으로 기록하면 거부.
  const template = ledgerEntries();
  template[1] = { ...template[1], uid: 'initial_cloth_pants' };
  assert.equal(evaluateInitialGrant(grantInput(template)).reason,
    'TEMPLATE_UID_NOT_HOST_ISSUED');
  assert.equal(evaluateInitialGrant(
    grantInput([], { contractId: 'forged_contract' }),
  ).reason, 'CONTRACT_PIN_MISMATCH');
});

test('자칭 receipt/projection 위조는 원장 없이 지급·동기 인정 불가', () => {
  const forged = evaluateInitialGrant(grantInput([], {
    claimedReceipt: { grantId: GRANT_ID, characterId: 'hero_1', status: 'granted' },
  }));
  assert.equal(forged.reason, 'UNVERIFIED_SELF_CLAIMED_RECEIPT');
  assert.equal(forged.verified, false);
  const proj790 = projectInitialGrant(hostGrantedState()).projection;
  const noLedger = verifyInitialGrantSync(
    grantInput([], { projections: [proj790, projection749()] }),
  );
  assert.equal(noLedger.reason, 'UNVERIFIED_PROJECTION_WITHOUT_LEDGER');
  // 템플릿 상태 projection은 원장 UID와 달라 동기 인정 불가.
  const templateProj = projectInitialGrant(createEquipState().state).projection;
  assert.equal(verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [templateProj, projection749()],
  })).reason, 'UID_MISMATCH');
  // 초기 3종을 벗어난 상태(바지 가방행)는 신규 지급 projection 아님.
  const moved = stepEquip(hostGrantedState(), { action: 'unequip', slot: 'pants' });
  assert.equal(moved.ok, true);
  assert.equal(projectInitialGrant(moved.state).reason, 'NOT_INITIAL_GRANT_STATE');
});

test('UID/소켓 동기 검증: 양쪽 projection 일치 시 consistent, 불일치 거부', () => {
  const proj790 = projectInitialGrant(hostGrantedState());
  assert.equal(proj790.ok, true);
  assert.equal(proj790.verified, false);
  assert.deepEqual(proj790.projection.entries.map((e) => e.uid),
    ['uid_hero1_tunic', 'uid_hero1_pants', 'uid_hero1_shoes']);
  assert.deepEqual(proj790.projection.entries.map((e) => e.visualId),
    ['armor_cloth_tunic', 'pants_cloth_pants', 'boots_cloth_shoes']);
  const ok = verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [proj790.projection, projection749()],
  }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.consistent, true);
  assert.equal(ok.verified, false);
  // 소켓 anchor / socket.itemId 불일치.
  const badSocket = projection749();
  badSocket.entries[0] = { ...badSocket.entries[0], socketAnchor: 'socket_legs' };
  assert.equal(verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [proj790.projection, badSocket],
  })).reason, 'SOCKET_MISMATCH');
  const badSocketItem = projection749();
  badSocketItem.entries[2] = { ...badSocketItem.entries[2], socketItemId: 'uid_other_1' };
  assert.equal(verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [proj790.projection, badSocketItem],
  })).reason, 'SOCKET_MISMATCH');
  // visual/방어 불일치, 원장 아이템 불일치.
  const badVisual = JSON.parse(JSON.stringify(proj790.projection));
  badVisual.entries[0].visualId = 'armor_forged';
  assert.equal(verifyInitialGrantSync(grantInput(ledgerEntries(), {
    projections: [badVisual, projection749()],
  })).reason, 'VISUAL_MISMATCH');
  const badLedger = ledgerEntries();
  badLedger[0] = { ...badLedger[0], itemId: 'cloth_pants' };
  assert.equal(evaluateInitialGrant(grantInput(badLedger)).reason,
    'LEDGER_ITEM_MISMATCH');
  // getter 입력 fail-closed.
  const evil = grantInput([]);
  Object.defineProperty(evil, 'ledgerEntries', { get() { throw new Error('boom'); } });
  assert.equal(evaluateInitialGrant(evil).ok, false);
});
