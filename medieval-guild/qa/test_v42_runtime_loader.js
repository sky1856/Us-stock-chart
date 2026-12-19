// GG1 QA — v42_runtime_loader
// Run: node medieval-guild/qa/test_v42_runtime_loader.js
// 실제 GLB 로딩·WebGL 렌더는 검증하지 않는다(순수 브리지 변환만 검증).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EQUIP_DEFAULT,
  EQUIP_NONE,
  MAIN_SOCKETS,
  PREVIEW_SOCKETS,
  SOCKETS,
  TOTAL_MODEL_VARIANTS,
  BASE_GLB_ASSET_MANIFEST,
  MAIN_TO_VIEWER_EQUIP,
  V42_RIG_CONTRACT,
  VERIFICATION_LEVELS,
  VIEWER_EQUIP_CANDIDATES,
  VIEWER_ITEMS,
  buildSetEquipBulkSnapshot,
  createEquipGate,
  dispatchEquipGate,
  equipBulksEqual,
  isViewerEquipIdFormat,
  planEquipUpdate,
  resolveCharacterModel,
  resolveSavedEquipSnapshot,
  validateEquipInfoSnapshot,
} from '../src/v42_runtime_loader.js';

let pass = 0;
let failCount = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (err) {
    failCount += 1;
    console.error(`FAIL ${name}: ${err.message}`);
  }
}

const KNOWN = ['crown_helm', 'gold_pauldron', 'flame_sword', 'gold_kite_shield', 'hood_mask'];
const ALL_DEFAULT = {
  HelmetSocket: '', L_PauldronSocket: '', R_PauldronSocket: '',
  R_SwordSocket: '', L_ShieldSocket: '',
};
const ALL_NONE = {
  HelmetSocket: 'none', L_PauldronSocket: 'none', R_PauldronSocket: 'none',
  R_SwordSocket: 'none', L_ShieldSocket: 'none',
};
const EQUIPPED = {
  HelmetSocket: 'crown_helm', L_PauldronSocket: 'gold_pauldron',
  R_PauldronSocket: 'gold_pauldron', R_SwordSocket: 'flame_sword',
  L_ShieldSocket: 'gold_kite_shield',
};

// ------------------------------------------------ 직업 → GLB 1종 해석

check('male warrior candidate path is asset-missing fail-closed at base', () => {
  const r = resolveCharacterModel({ classId: 'warrior', gender: 'male', lod: 0 });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'asset_missing_at_base');
  assert.equal(r.engineClassId, 'warrior');
  assert.equal(r.modelId, 'warrior');
  assert.equal(r.candidatePath, 'medieval-guild/tools/darkchoco-v4/models/warrior_lod0.glb');
  assert.equal(r.glbPath, null);
  assert.equal(r.loadable, false);
  assert.equal(r.loadCount, 1);
  assert.equal(r.bulkLoad, false);
  assert.equal(r.totalVariants, 16);
  assert.equal(TOTAL_MODEL_VARIANTS, 16);
});

check('ranger->archer and rogue->assassin', () => {
  assert.equal(resolveCharacterModel({ classId: 'ranger', gender: 'male' }).modelId, 'archer');
  assert.equal(resolveCharacterModel({ classId: 'rogue', gender: 'male' }).modelId, 'assassin');
  assert.equal(resolveCharacterModel({ classId: 'mage', gender: 'male' }).modelId, 'mage');
});

check('female f-prefix for all four classes', () => {
  const expected = { warrior: 'fwarrior', mage: 'fmage', rogue: 'fassassin', ranger: 'farcher' };
  for (const [classId, modelId] of Object.entries(expected)) {
    const r = resolveCharacterModel({ classId, gender: 'female', lod: 1 });
    assert.equal(r.ok, false, classId);
    assert.equal(r.error, 'asset_missing_at_base');
    assert.equal(r.modelId, modelId);
    assert.ok(r.candidatePath.endsWith(`/${modelId}_lod1.glb`), r.candidatePath);
  }
});

check('gender aliases m/f accepted, lod default flagged', () => {
  const r = resolveCharacterModel({ classId: 'warrior', gender: 'f' });
  assert.equal(r.gender, 'female');
  assert.equal(r.lod, 0);
  assert.equal(r.lodDefaulted, true);
  assert.equal(resolveCharacterModel({ classId: 'warrior', gender: 'm', lod: 1 }).lodDefaulted, false);
});

check('unknown class rejected (incl engine id and f-prefixed id as classId)', () => {
  for (const classId of ['paladin', 'archer', 'assassin', 'fwarrior', 'Warrior', '', 3, null]) {
    const r = resolveCharacterModel({ classId, gender: 'male' });
    assert.equal(r.ok, false, String(classId));
    assert.equal(r.error, 'unknown_class');
  }
});

check('bulk load forbidden: array classId and classes key rejected', () => {
  assert.equal(
    resolveCharacterModel({ classId: ['warrior', 'mage'], gender: 'male' }).error,
    'bulk_load_forbidden',
  );
  assert.equal(
    resolveCharacterModel({ classes: ['warrior'], gender: 'male' }).ok, false,
  );
});

check('unknown or missing gender rejected (no default assumption)', () => {
  assert.equal(resolveCharacterModel({ classId: 'warrior', gender: 'other' }).error, 'unknown_gender');
  assert.equal(resolveCharacterModel({ classId: 'warrior' }).error, 'unknown_gender');
  assert.equal(resolveCharacterModel({ classId: 'warrior', gender: 'Female' }).error, 'unknown_gender');
});

check('unknown lod rejected', () => {
  for (const lod of [2, -1, 0.5, '0', null]) {
    assert.equal(resolveCharacterModel({ classId: 'warrior', gender: 'male', lod }).error, 'unknown_lod');
  }
});

check('basePath override validated (no traversal/absolute/url)', () => {
  const ok = resolveCharacterModel({ classId: 'mage', gender: 'female', basePath: 'assets/models/' });
  assert.equal(ok.candidatePath, 'assets/models/fmage_lod0.glb');
  assert.equal(ok.glbPath, null);
  for (const basePath of ['../etc', '/abs', 'https://x/y', 'a\\b', 'a//b', '']) {
    assert.equal(
      resolveCharacterModel({ classId: 'mage', gender: 'male', basePath }).error,
      'invalid_base_path', basePath,
    );
  }
});

check('unverified flags explicit on model result', () => {
  const r = resolveCharacterModel({ classId: 'warrior', gender: 'male' });
  assert.equal(r.unverified.glbLoading, false);
  assert.equal(r.unverified.webglRender, false);
  assert.equal(r.unverified.glbPathConvention, false);
});

// ------------------------------------------------ 5소켓 스냅샷 변환

check("'' is default and 'none' is explicit unequip (distinct)", () => {
  const d = buildSetEquipBulkSnapshot({ sockets: ALL_DEFAULT });
  const n = buildSetEquipBulkSnapshot({ sockets: ALL_NONE });
  assert.equal(d.ok, true);
  assert.equal(n.ok, true);
  assert.equal(d.bulk.HelmetSocket, EQUIP_DEFAULT);
  assert.equal(n.bulk.HelmetSocket, EQUIP_NONE);
  assert.equal(d.slots.HelmetSocket.state, 'default');
  assert.equal(n.slots.HelmetSocket.state, 'unequipped');
  assert.equal(d.counts.default, 5);
  assert.equal(n.counts.unequipped, 5);
  assert.equal(equipBulksEqual(d.bulk, n.bulk), false);
});

check('mixed snapshot keeps per-socket state and bulk values verbatim', () => {
  const r = buildSetEquipBulkSnapshot({
    sockets: { ...EQUIPPED, HelmetSocket: '', L_ShieldSocket: 'none' },
    knownViewerIds: KNOWN,
  });
  assert.equal(r.ok, true);
  assert.deepEqual({ ...r.bulk }, { ...EQUIPPED, HelmetSocket: '', L_ShieldSocket: 'none' });
  assert.equal(r.counts.default, 1);
  assert.equal(r.counts.unequipped, 1);
  assert.equal(r.counts.equipped, 3);
});

check('shield is preview, other four are main verified', () => {
  const r = buildSetEquipBulkSnapshot({ sockets: EQUIPPED, knownViewerIds: KNOWN });
  assert.equal(r.shieldPreview, true);
  assert.deepEqual([...r.previewSockets], ['L_ShieldSocket']);
  assert.deepEqual([...r.verifiedMainSockets], [...MAIN_SOCKETS]);
  assert.equal(r.slots.L_ShieldSocket.preview, true);
  assert.equal(r.slots.L_ShieldSocket.scope, 'engine_preview');
  for (const socket of MAIN_SOCKETS) assert.equal(r.slots[socket].preview, false);
  assert.deepEqual([...PREVIEW_SOCKETS], ['L_ShieldSocket']);
  assert.equal(SOCKETS.length, 5);
});

check('partial snapshot rejected (missing socket)', () => {
  const partial = { ...ALL_DEFAULT };
  delete partial.L_ShieldSocket;
  const r = buildSetEquipBulkSnapshot({ sockets: partial });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'partial_snapshot');
  assert.equal(buildSetEquipBulkSnapshot({ sockets: {} }).error, 'partial_snapshot');
  assert.equal(buildSetEquipBulkSnapshot({ sockets: { HelmetSocket: '' } }).error, 'partial_snapshot');
});

check('unknown socket rejected', () => {
  const r = buildSetEquipBulkSnapshot({ sockets: { ...ALL_DEFAULT, BootsSocket: '' } });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_socket');
});

check('unknown equip id rejected; real viewer id passes without caller registry', () => {
  assert.equal(
    buildSetEquipBulkSnapshot({ sockets: { ...ALL_DEFAULT, HelmetSocket: 'helm_unknown' }, knownViewerIds: KNOWN }).error,
    'unknown_equip_id',
  );
  assert.equal(
    buildSetEquipBulkSnapshot({ sockets: { ...ALL_DEFAULT, HelmetSocket: 'crown_helm' } }).ok,
    true,
  );
  assert.equal(
    buildSetEquipBulkSnapshot({ sockets: { ...ALL_DEFAULT, HelmetSocket: 'flame_sword' } }).error,
    'unknown_equip_id',
  );
  for (const bad of ['NONE', ' none', 'helm iron', '../helm', 7, null, true]) {
    const r = buildSetEquipBulkSnapshot({
      sockets: { ...ALL_DEFAULT, HelmetSocket: bad }, knownViewerIds: KNOWN,
    });
    assert.equal(r.ok, false, String(bad));
  }
});

check('viewer registry validation: duplicates and reserved values rejected', () => {
  assert.equal(buildSetEquipBulkSnapshot({
    sockets: ALL_DEFAULT, knownViewerIds: ['crown_helm', 'crown_helm'],
  }).error, 'invalid_viewer_registry');
  assert.equal(buildSetEquipBulkSnapshot({
    sockets: ALL_DEFAULT, knownViewerIds: ['none'],
  }).error, 'invalid_viewer_registry');
  assert.equal(buildSetEquipBulkSnapshot({
    sockets: ALL_DEFAULT, knownViewerIds: 'crown_helm',
  }).error, 'invalid_viewer_registry');
});

check('isViewerEquipIdFormat', () => {
  assert.equal(isViewerEquipIdFormat('crown_helm'), true);
  assert.equal(isViewerEquipIdFormat(''), false);
  assert.equal(isViewerEquipIdFormat('none'), false);
  assert.equal(isViewerEquipIdFormat('a b'), false);
});

// ------------------------------------------------ rig 보류 / 변경 시에만

check('rig not ready holds snapshot and emits no bulk', () => {
  const r = planEquipUpdate({ rigReady: false, previous: null, next: EQUIPPED, knownViewerIds: KNOWN });
  assert.equal(r.ok, false);
  assert.equal(r.action, 'hold');
  assert.equal(r.error, 'rig_not_ready');
  assert.equal(r.bulk, null);
});

check('rig flag must be exact boolean; invalid next rejected even when holding', () => {
  assert.equal(planEquipUpdate({ rigReady: 'yes', previous: null, next: ALL_DEFAULT }).error, 'invalid_rig_state');
  const partial = { HelmetSocket: '' };
  assert.equal(planEquipUpdate({ rigReady: false, previous: null, next: partial }).error, 'partial_snapshot');
});

check('first apply emits full 5-slot bulk', () => {
  const r = planEquipUpdate({ rigReady: true, previous: null, next: EQUIPPED, knownViewerIds: KNOWN });
  assert.equal(r.ok, true);
  assert.equal(r.action, 'apply');
  assert.deepEqual(Object.keys(r.bulk).sort(), [...SOCKETS].sort());
  assert.equal(r.changedSockets.length, 5);
});

check('unchanged snapshot is noop with no bulk', () => {
  const r = planEquipUpdate({ rigReady: true, previous: EQUIPPED, next: { ...EQUIPPED }, knownViewerIds: KNOWN });
  assert.equal(r.action, 'noop');
  assert.equal(r.bulk, null);
  assert.deepEqual([...r.changedSockets], []);
});

check('one change still emits full snapshot (no stale gear residue)', () => {
  // 투구만 명시 탈착: 나머지 4슬롯도 현재 값 그대로 전체 방출되어야 한다.
  const next = { ...EQUIPPED, HelmetSocket: 'none' };
  const r = planEquipUpdate({ rigReady: true, previous: EQUIPPED, next, knownViewerIds: KNOWN });
  assert.equal(r.action, 'apply');
  assert.deepEqual([...r.changedSockets], ['HelmetSocket']);
  assert.deepEqual({ ...r.bulk }, next);
  // 기본 장비로 되돌리는 ''도 'none'과 구분되어 그대로 방출된다.
  const back = planEquipUpdate({
    rigReady: true, previous: next, next: { ...next, HelmetSocket: '' }, knownViewerIds: KNOWN,
  });
  assert.equal(back.action, 'apply');
  assert.equal(back.bulk.HelmetSocket, '');
});

check('partial previous snapshot rejected', () => {
  const r = planEquipUpdate({
    rigReady: true, previous: { HelmetSocket: '' }, next: ALL_DEFAULT,
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'partial_snapshot');
});

// ------------------------------------------------ 게이트 리듀서

check('gate holds before rig, flushes latest only once on rig_ready', () => {
  let s = createEquipGate();
  let r = dispatchEquipGate(s, { type: 'equip_changed', sockets: ALL_DEFAULT });
  assert.equal(r.effect.type, 'hold');
  assert.equal(r.effect.bulk, null);
  s = r.state;
  // rig 준비 전 두 번째 변경: 최신 1건으로 교체된다.
  r = dispatchEquipGate(s, { type: 'equip_changed', sockets: EQUIPPED, knownViewerIds: KNOWN });
  assert.equal(r.effect.type, 'hold');
  s = r.state;
  r = dispatchEquipGate(s, { type: 'rig_ready' });
  assert.equal(r.effect.type, 'setEquipBulk');
  assert.deepEqual({ ...r.effect.bulk }, EQUIPPED);
  s = r.state;
  // 다시 rig_ready여도 재방출 없음.
  r = dispatchEquipGate(s, { type: 'rig_ready' });
  assert.equal(r.effect.type, 'noop');
});

check('gate noop on unchanged, full bulk on change after rig', () => {
  let s = dispatchEquipGate(createEquipGate(), { type: 'rig_ready' }).state;
  let r = dispatchEquipGate(s, { type: 'equip_changed', sockets: EQUIPPED, knownViewerIds: KNOWN });
  assert.equal(r.effect.type, 'setEquipBulk');
  s = r.state;
  r = dispatchEquipGate(s, { type: 'equip_changed', sockets: { ...EQUIPPED }, knownViewerIds: KNOWN });
  assert.equal(r.effect.type, 'noop');
  r = dispatchEquipGate(s, {
    type: 'equip_changed',
    sockets: { ...EQUIPPED, R_SwordSocket: 'none' },
    knownViewerIds: KNOWN,
  });
  assert.equal(r.effect.type, 'setEquipBulk');
  assert.deepEqual(Object.keys(r.effect.bulk).sort(), [...SOCKETS].sort());
  assert.equal(r.effect.bulk.R_SwordSocket, 'none');
  assert.equal(r.effect.bulk.HelmetSocket, 'crown_helm');
});

check('gate rejects invalid snapshot without changing state', () => {
  const s0 = createEquipGate();
  const r = dispatchEquipGate(s0, { type: 'equip_changed', sockets: { HelmetSocket: '' } });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'partial_snapshot');
  assert.deepEqual({ ...r.state }, { rigReady: false, applied: null, pending: null, revision: 0 });
});

check('gate rig_lost re-holds applied snapshot for re-apply', () => {
  let s = dispatchEquipGate(createEquipGate(), { type: 'rig_ready' }).state;
  s = dispatchEquipGate(s, { type: 'equip_changed', sockets: EQUIPPED, knownViewerIds: KNOWN }).state;
  let r = dispatchEquipGate(s, { type: 'rig_lost' });
  assert.equal(r.effect.type, 'hold');
  assert.equal(r.state.rigReady, false);
  assert.equal(r.state.applied, null);
  r = dispatchEquipGate(r.state, { type: 'rig_ready' });
  assert.equal(r.effect.type, 'setEquipBulk');
  assert.deepEqual({ ...r.effect.bulk }, EQUIPPED);
});

check('gate rejects unknown event and polluted state', () => {
  assert.equal(dispatchEquipGate(createEquipGate(), { type: 'explode' }).error, 'unknown_event');
  assert.equal(dispatchEquipGate({ rigReady: true }, { type: 'rig_ready' }).error, 'invalid_gate_state');
  assert.equal(dispatchEquipGate(createEquipGate(), null).ok, false);
});

// ------------------------------------------- UID → 인스턴스 → 템플릿 → 뷰어

const INVENTORY = [
  { uid: 'u-helm', itemId: 'tpl_helm_iron', lv: 3 },
  { uid: 'u-armor', templateId: 'tpl_armor_iron' },
  { uid: 'u-sword', itemId: 'tpl_sword_iron' },
  { uid: 'u-shield', itemId: 'tpl_shield_oak' },
];
const TEMPLATES = {
  tpl_helm_iron: { slot: 'helmet', viewerId: 'crown_helm' },
  tpl_armor_iron: { slot: 'armor', viewerId: 'gold_pauldron' },
  tpl_sword_iron: { slot: 'weapon', viewerId: 'flame_sword' },
  tpl_shield_oak: { slot: 'shield', viewerId: 'gold_kite_shield' },
};
const SAVED = { helmet: 'u-helm', armor: 'u-armor', weapon: 'u-sword', shield: 'u-shield' };

check('saved UID chain resolves to full snapshot, armor mirrored, shield preview', () => {
  const r = resolveSavedEquipSnapshot({
    equippedUids: SAVED, inventory: INVENTORY, templates: TEMPLATES, knownViewerIds: KNOWN,
  });
  assert.equal(r.ok, true);
  assert.deepEqual({ ...r.bulk }, EQUIPPED);
  assert.equal(r.bulk.L_PauldronSocket, r.bulk.R_PauldronSocket);
  assert.equal(r.shieldPreview, true);
  assert.equal(r.chain.length, 4);
  assert.equal(r.chain.find((c) => c.slot === 'shield').preview, true);
  assert.equal(r.viewerRegistryVerified, true);
});

check("saved '' vs 'none' per slot preserved through chain", () => {
  const r = resolveSavedEquipSnapshot({
    equippedUids: { helmet: '', armor: 'none', weapon: 'u-sword', shield: 'none' },
    inventory: INVENTORY, templates: TEMPLATES,
  });
  assert.equal(r.ok, true);
  assert.equal(r.bulk.HelmetSocket, '');
  assert.equal(r.bulk.L_PauldronSocket, 'none');
  assert.equal(r.bulk.R_PauldronSocket, 'none');
  assert.equal(r.bulk.R_SwordSocket, 'flame_sword');
  assert.equal(r.bulk.L_ShieldSocket, 'none');
  assert.equal(r.viewerRegistryVerified, true);
});

check('all default/none saved state needs no inventory or templates', () => {
  const r = resolveSavedEquipSnapshot({
    equippedUids: { helmet: '', armor: '', weapon: 'none', shield: 'none' },
  });
  assert.equal(r.ok, true);
  assert.equal(r.counts.default, 3);
  assert.equal(r.counts.unequipped, 2);
});

check('partial saved equipped rejected (missing slot)', () => {
  const r = resolveSavedEquipSnapshot({
    equippedUids: { helmet: '', armor: '', weapon: '' },
    inventory: INVENTORY, templates: TEMPLATES,
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'partial_snapshot');
});

check('unknown saved slot rejected; known no-socket slot recorded', () => {
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: { ...SAVED, cape: 'u-x' }, inventory: INVENTORY, templates: TEMPLATES,
  }).error, 'unknown_slot');
  const r = resolveSavedEquipSnapshot({
    equippedUids: { ...SAVED, gloves: 'u-gloves', ring: '' },
    inventory: INVENTORY, templates: TEMPLATES,
  });
  assert.equal(r.ok, true);
  assert.deepEqual([...r.knownNoSocket].sort(), ['gloves', 'ring']);
});

check('chain fail-closed: missing inventory / templates', () => {
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED, templates: TEMPLATES,
  }).error, 'missing_inventory');
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED, inventory: INVENTORY,
  }).error, 'missing_templates');
});

check('chain fail-closed: unresolved and duplicate UID', () => {
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: { ...SAVED, helmet: 'u-ghost' }, inventory: INVENTORY, templates: TEMPLATES,
  }).error, 'unresolved_uid');
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED,
    inventory: [...INVENTORY, { uid: 'u-helm', itemId: 'tpl_helm_iron' }],
    templates: TEMPLATES,
  }).error, 'duplicate_inventory_uid');
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: { ...SAVED, armor: 'u-helm' }, inventory: INVENTORY, templates: TEMPLATES,
  }).error, 'duplicate_equipped_uid');
});

check('chain fail-closed: missing template id / unknown template', () => {
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED,
    inventory: INVENTORY.map((i) => (i.uid === 'u-helm' ? { uid: 'u-helm', lv: 1 } : i)),
    templates: TEMPLATES,
  }).error, 'missing_template_id');
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED,
    inventory: INVENTORY.map((i) => (i.uid === 'u-helm' ? { uid: 'u-helm', itemId: 'tpl_ghost' } : i)),
    templates: TEMPLATES,
  }).error, 'unknown_template');
});

check('chain fail-closed: missing viewer id / unknown viewer id', () => {
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED, inventory: INVENTORY,
    templates: { ...TEMPLATES, tpl_helm_iron: { slot: 'helmet' } },
  }).error, 'missing_viewer_id');
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED, inventory: INVENTORY,
    templates: { ...TEMPLATES, tpl_helm_iron: { slot: 'helmet', viewerId: 'helm_ghost' } },
    knownViewerIds: KNOWN,
  }).error, 'unknown_equip_id');
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED, inventory: INVENTORY,
    templates: { ...TEMPLATES, tpl_helm_iron: { slot: 'helmet', viewerId: 'none' } },
  }).error, 'unknown_equip_id');
});

check('chain fail-closed: template slot missing or mismatched', () => {
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED, inventory: INVENTORY,
    templates: { ...TEMPLATES, tpl_helm_iron: { viewerId: 'crown_helm' } },
  }).error, 'missing_template_slot');
  assert.equal(resolveSavedEquipSnapshot({
    equippedUids: SAVED, inventory: INVENTORY,
    templates: { ...TEMPLATES, tpl_helm_iron: { slot: 'weapon', viewerId: 'crown_helm' } },
  }).error, 'template_slot_mismatch');
});

check('templates as array and helm alias accepted', () => {
  const r = resolveSavedEquipSnapshot({
    equippedUids: SAVED,
    inventory: INVENTORY,
    templates: [
      { id: 'tpl_helm_iron', slot: 'helm', viewerId: 'crown_helm' },
      { id: 'tpl_armor_iron', slot: 'armor', viewerId: 'gold_pauldron' },
      { id: 'tpl_sword_iron', slot: 'weapon', viewerId: 'flame_sword' },
      { id: 'tpl_shield_oak', slot: 'shield', viewerId: 'gold_kite_shield' },
    ],
  });
  assert.equal(r.ok, true);
  assert.deepEqual({ ...r.bulk }, EQUIPPED);
});

// ------------------------------------------------ 불변성 / 순수성

check('returns deeply frozen, inputs not mutated', () => {
  const input = { sockets: { ...EQUIPPED }, knownViewerIds: [...KNOWN] };
  const before = JSON.stringify(input);
  const r = buildSetEquipBulkSnapshot(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.bulk), true);
  assert.equal(Object.isFrozen(r.slots), true);
  assert.equal(Object.isFrozen(r.slots.HelmetSocket), true);
  assert.throws(() => { r.bulk.HelmetSocket = 'none'; }, TypeError);
  const m = resolveCharacterModel({ classId: 'ranger', gender: 'female' });
  assert.equal(Object.isFrozen(m), true);
  assert.equal(Object.isFrozen(m.unverified), true);
});

check('gate state frozen and prior state untouched by dispatch', () => {
  const s0 = createEquipGate();
  const r = dispatchEquipGate(s0, { type: 'equip_changed', sockets: ALL_NONE });
  assert.equal(Object.isFrozen(r.state), true);
  assert.equal(Object.isFrozen(r.state.pending), true);
  assert.equal(s0.pending, null);
  assert.equal(s0.revision, 0);
});

check('polluted inputs rejected without throwing', () => {
  const polluted = JSON.parse('{"sockets":{"HelmetSocket":"","L_PauldronSocket":"","R_PauldronSocket":"","R_SwordSocket":"","L_ShieldSocket":"","__proto__":{}}}');
  assert.equal(buildSetEquipBulkSnapshot(polluted).ok, false);
  const getter = { sockets: { ...ALL_DEFAULT } };
  Object.defineProperty(getter.sockets, 'HelmetSocket', { enumerable: true, get: () => '' });
  assert.equal(buildSetEquipBulkSnapshot(getter).ok, false);
  assert.equal(resolveCharacterModel(null).ok, false);
  assert.equal(resolveSavedEquipSnapshot(undefined).ok, false);
  assert.equal(planEquipUpdate('x').ok, false);
});

check('source purity: no DOM/random/timers/network/IO in module', () => {
  const raw = readFileSync(new URL('../src/v42_runtime_loader.js', import.meta.url), 'utf8');
  const src = raw.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
  for (const banned of ['Math.random', 'document.', 'window.', 'fetch(', 'setTimeout', 'setInterval', 'Date.now', 'localStorage', 'XMLHttpRequest']) {
    assert.equal(src.includes(banned), false, banned);
  }
});


check('DOT 7860921181: asset manifest proof makes candidate only, not load-verified', () => {
  const path = 'medieval-guild/tools/darkchoco-v4/models/warrior_lod0.glb';
  const r = resolveCharacterModel({
    classId: 'warrior', gender: 'male', lod: 0,
    assetManifest: [{ path, sha256: 'a'.repeat(64) }],
  });
  assert.equal(r.ok, true);
  assert.equal(r.glbPath, path);
  assert.equal(r.loadableCandidate, true);
  assert.equal(r.loadable, false);
  assert.equal(r.verification.loadVerified, false);
  assert.equal(BASE_GLB_ASSET_MANIFEST.length, 0);
  assert.equal(resolveCharacterModel({
    classId: 'warrior', gender: 'male',
    assetManifest: [{ path, sha256: 'not-a-hash' }],
  }).error, 'invalid_asset_manifest');
});

check('DOT 7860921181: viewer manifest, main mapping, rig contract', () => {
  assert.equal(VIEWER_ITEMS.length, 13);
  assert.deepEqual([...VIEWER_EQUIP_CANDIDATES.R_SwordSocket],
    ['flame_sword', 'frost_bow', 'rune_staff', 'shadow_daggers', 'storm_spear']);
  assert.equal(MAIN_TO_VIEWER_EQUIP.length, 20);
  assert.equal(MAIN_TO_VIEWER_EQUIP.find((m) => m.mainId === 'dg_l_crown').viewerId, 'crown_helm');
  assert.equal(MAIN_TO_VIEWER_EQUIP.find((m) => m.mainId === 'dg_r_axe').viewerId, null);
  assert.equal(V42_RIG_CONTRACT.joints.length, 23);
  assert.equal(V42_RIG_CONTRACT.socketParentJoints.R_SwordSocket, 'R_Hand');
  assert.deepEqual(V42_RIG_CONTRACT.animationClips.map((c) => c.name), ['Idle', 'Run', 'Attack']);
  assert.equal(VERIFICATION_LEVELS.dataDefinitionChecked, true);
  assert.equal(VERIFICATION_LEVELS.equipVerified, false);
  assert.equal(VERIFICATION_LEVELS.judgementVerified, false);
});

check('DOT 7860921181: saved main id resolves via mapping, unmapped fail-closed', () => {
  const ok = resolveSavedEquipSnapshot({
    equippedUids: { helmet: 'u1', armor: 'none', weapon: 'u2', shield: 'none' },
    inventory: [{ uid: 'u1', itemId: 'dg_l_crown' }, { uid: 'u2', itemId: 'dg_l_hellfire' }],
    templates: { dg_l_crown: { slot: 'helmet' }, dg_l_hellfire: { slot: 'weapon' } },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.bulk.HelmetSocket, 'crown_helm');
  assert.equal(ok.bulk.R_SwordSocket, 'flame_sword');
  const unmapped = resolveSavedEquipSnapshot({
    equippedUids: { helmet: 'none', armor: 'none', weapon: 'u3', shield: 'none' },
    inventory: [{ uid: 'u3', itemId: 'dg_r_axe' }],
    templates: { dg_r_axe: { slot: 'weapon', viewerId: 'flame_sword' } },
  });
  assert.equal(unmapped.ok, false);
  assert.equal(unmapped.error, 'viewer_unmapped');
});

check('DOT 7860921181: getEquipInfo snapshot candidates', () => {
  const info = {
    cls: 'warrior', lod: false,
    sockets: Object.fromEntries(SOCKETS.map((socket) => [socket, {
      choice: EQUIPPED[socket], visibleItem: EQUIPPED[socket],
    }])),
  };
  const r = validateEquipInfoSnapshot(info);
  assert.equal(r.ok, true);
  assert.equal(r.rows.R_SwordSocket.displayMatchesChoice, true);
  info.sockets.HelmetSocket.visibleItem = 'flame_sword';
  assert.equal(validateEquipInfoSnapshot(info).ok, false);
});

console.log(`v42_runtime_loader QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
