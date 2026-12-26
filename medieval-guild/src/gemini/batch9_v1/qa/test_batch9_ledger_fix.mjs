import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODULE_VERSION,
  MODULE_META,
  MAX_SAFE_AMOUNT,
  CARGO_ITEMS,
  MAIN_MATERIAL_IDS,
  CARGO_TO_MAIN_MATERIAL_MAP,
  computeCraftingCandidateDigest,
  createCraftingLedgerState,
  recordCargoDelta,
  craftTool,
  serializeLedger,
  deserializeLedger,
} from '../ai_act2_crafting_ledger_v1.js';

const base = () => createCraftingLedgerState({ gold: 500, cargo: { wood: 10, iron_ingot: 10 } });

test('version/meta: v1.1.0, verified/applied false', () => {
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.equal(MODULE_META.verified, false);
  assert.equal(MODULE_META.applied, false);
  assert.equal(base().version, '1.1.0');
});

test('overflow: pickaxe at cap + ample gold/materials fails, no unserializable success', () => {
  const s = createCraftingLedgerState({
    gold: MAX_SAFE_AMOUNT,
    cargo: { wood: MAX_SAFE_AMOUNT, iron_ingot: MAX_SAFE_AMOUNT },
    tools: { pickaxe: MAX_SAFE_AMOUNT },
  });
  const r = craftTool(s, { txId: 'tx_cap', toolId: 'pickaxe' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'OVERFLOW_LIMIT');
  assert.equal(r.applied, false);
  assert.equal(r.state.tools.pickaxe, MAX_SAFE_AMOUNT);
  // Input snapshot itself still serializes fine.
  assert.equal(serializeLedger(s).ok, true);
});

test('overflow: cargo in at cap fails; success result always serializes', () => {
  const s = createCraftingLedgerState({ gold: 0, cargo: { wood: MAX_SAFE_AMOUNT } });
  const r = recordCargoDelta(s, { txId: 'tx_in_cap', cargoId: 'wood', quantity: 1, direction: 'in' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'OVERFLOW_LIMIT');
  const ok = craftTool(base(), { txId: 'tx_ok1', toolId: 'pickaxe' });
  assert.equal(ok.ok, true);
  assert.equal(serializeLedger(ok.state).ok, true);
  assert.equal(deserializeLedger(serializeLedger(ok.state).payload).ok, true);
});

test('candidate semantics: same snapshot + same tx both candidate, neither applied', () => {
  const s = base();
  const a = recordCargoDelta(s, { txId: 'tx_dup_snap', cargoId: 'wood', quantity: 5, direction: 'in' });
  const b = recordCargoDelta(s, { txId: 'tx_dup_snap', cargoId: 'wood', quantity: 5, direction: 'in' });
  for (const r of [a, b]) {
    assert.equal(r.ok, true);
    assert.equal(r.candidate, true);
    assert.equal(r.verified, false);
    assert.equal(r.applied, false);
    assert.equal(r.meta.verified, false);
    assert.equal(r.meta.applied, false);
    assert.equal(r.hostBindingRequired, true);
    assert.equal(r.hostCasRequired, true);
    assert.equal(r.persistenceReadbackRequired, true);
    assert.equal(r.hostContext, null);
    assert.equal(r.receiptVerified, false);
    assert.equal(r.inboundTrust, 'unverified_candidate');
    assert.equal(typeof r.payloadDigest, 'string');
  }
  const c1 = craftTool(s, { txId: 'tx_dup_craft', toolId: 'pickaxe' });
  const c2 = craftTool(s, { txId: 'tx_dup_craft', toolId: 'pickaxe' });
  assert.equal(c1.candidate, true);
  assert.equal(c2.candidate, true);
  assert.equal(c1.applied, false);
  assert.equal(c2.applied, false);
  // Chaining the candidate state does block the replay inside the module.
  assert.equal(craftTool(c1.state, { txId: 'tx_dup_craft', toolId: 'pickaxe' }).reason, 'DUPLICATE_TX_ID');
});

test('hostContext binding: digest/account/revision echoed, applied still false; mismatch rejected', () => {
  const s = base();
  const digest = computeCraftingCandidateDigest({ kind: 'craftTool', txId: 'tx_host', toolId: 'pickaxe' });
  assert.equal(typeof digest, 'string');
  const ok = craftTool(s, {
    txId: 'tx_host', toolId: 'pickaxe',
    hostContext: { accountId: 'acct-1', revision: 7, txId: 'tx_host', payloadDigest: digest },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.applied, false);
  assert.equal(ok.verified, false);
  assert.deepEqual(ok.hostContext, {
    accountId: 'acct-1', revision: 7, txId: 'tx_host', payloadDigest: digest, bound: true,
  });
  assert.equal(craftTool(s, {
    txId: 'tx_host2', toolId: 'pickaxe',
    hostContext: { accountId: 'acct-1', revision: 7, payloadDigest: 'deadbeefdeadbeef' },
  }).reason, 'HOST_CONTEXT_DIGEST_MISMATCH');
  assert.equal(craftTool(s, {
    txId: 'tx_host3', toolId: 'pickaxe',
    hostContext: { accountId: 'acct-1', revision: -1 },
  }).reason, 'INVALID_HOST_CONTEXT');
  assert.equal(recordCargoDelta(s, {
    txId: 'tx_in_receipt', cargoId: 'wood', quantity: 1, direction: 'in', sourceReceiptId: 'rcpt-9',
  }).receiptVerified, false);
});

test('consumedTxIds descriptor snapshot: getter never runs, holes/custom iterator/Proxy fail closed', () => {
  const s = base();
  let getterCalls = 0;
  const evil = [];
  Object.defineProperty(evil, '0', {
    enumerable: true, configurable: true,
    get() { getterCalls += 1; return 'tx_evil'; },
  });
  const r1 = craftTool({ ...s, consumedTxIds: evil }, { txId: 'tx_a', toolId: 'pickaxe' });
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'CORRUPTED_TX_LIST');
  assert.equal(getterCalls, 0);

  const holey = ['tx_1', , 'tx_3']; // eslint-disable-line no-sparse-arrays
  assert.equal(craftTool({ ...s, consumedTxIds: holey }, { txId: 'tx_a', toolId: 'pickaxe' }).ok, false);

  const customIter = ['tx_1'];
  customIter[Symbol.iterator] = function* gen() { yield 'tx_1'; };
  assert.equal(craftTool({ ...s, consumedTxIds: customIter }, { txId: 'tx_a', toolId: 'pickaxe' }).ok, false);

  const proxyArr = new Proxy(['tx_1'], {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  const r4 = craftTool({ ...s, consumedTxIds: proxyArr }, { txId: 'tx_a', toolId: 'pickaxe' });
  assert.equal(r4.ok, false);

  const dup = ['tx_1', 'tx_1'];
  assert.equal(craftTool({ ...s, consumedTxIds: dup }, { txId: 'tx_a', toolId: 'pickaxe' }).reason, 'CORRUPTED_TX_LIST');
});

test('Proxy inputs fail closed without throwing', () => {
  const s = base();
  const throwing = new Proxy({}, { getPrototypeOf() { throw new Error('trap'); } });
  assert.equal(craftTool(throwing, { txId: 'tx_a', toolId: 'pickaxe' }).ok, false);
  assert.equal(craftTool(s, throwing).ok, false);
  assert.equal(recordCargoDelta(s, throwing).ok, false);
  assert.equal(createCraftingLedgerState(throwing).ok, false);
  assert.equal(serializeLedger(throwing).ok, false);
  assert.equal(deserializeLedger(123).ok, false);
});

test('LC-01 duplicate before field validation; LC-03 invalid txId code', () => {
  const s = craftTool(base(), { txId: 'tx_seen', toolId: 'pickaxe' }).state;
  // Replayed tx + bogus tool/cargo fields: duplicate wins.
  assert.equal(craftTool(s, { txId: 'tx_seen', toolId: 'bogus' }).reason, 'DUPLICATE_TX_ID');
  assert.equal(recordCargoDelta(s, { txId: 'tx_seen', cargoId: 'bogus', quantity: -1, direction: 'sideways' }).reason, 'DUPLICATE_TX_ID');
  // Malformed txId is its own code, never UNKNOWN_TOOL_ID.
  assert.equal(craftTool(s, { txId: '', toolId: 'pickaxe' }).reason, 'INVALID_TX_ID');
  assert.equal(craftTool(s, { txId: 42, toolId: 'bogus' }).reason, 'INVALID_TX_ID');
  assert.equal(recordCargoDelta(s, { txId: null, cargoId: 'wood', quantity: 1, direction: 'in' }).reason, 'INVALID_TX_ID');
  assert.equal(craftTool(s, { txId: 'tx_new', toolId: 'bogus' }).reason, 'UNKNOWN_TOOL_ID');
  assert.equal(recordCargoDelta(s, { txId: 'tx_new2', cargoId: 'bogus', quantity: 1, direction: 'in' }).reason, 'UNKNOWN_CARGO_ID');
});

test('createCraftingLedgerState: no silent defaults', () => {
  assert.equal(createCraftingLedgerState().ok, false);
  assert.equal(createCraftingLedgerState(null).ok, false);
  assert.equal(createCraftingLedgerState({}).ok, false);
  assert.equal(createCraftingLedgerState({ gold: -1, cargo: {} }).ok, false);
  assert.equal(createCraftingLedgerState({ gold: '500', cargo: {} }).ok, false);
  assert.equal(createCraftingLedgerState({ gold: MAX_SAFE_AMOUNT + 1, cargo: {} }).ok, false);
  assert.equal(createCraftingLedgerState({ gold: 10, cargo: { wood: -1 } }).ok, false);
  assert.equal(createCraftingLedgerState({ gold: 10, cargo: { rustIron: 1 } }).ok, false);
  assert.equal(createCraftingLedgerState({ gold: 10, cargo: {}, version: '1.0.0' }).reason, 'VERSION_MISMATCH');
  assert.equal(createCraftingLedgerState({ gold: 10, cargo: {}, bogus: 1 }).ok, false);
  let calls = 0;
  const opts = { cargo: {} };
  Object.defineProperty(opts, 'gold', { enumerable: true, get() { calls += 1; return 10; } });
  assert.equal(createCraftingLedgerState(opts).ok, false);
  assert.equal(calls, 0);
  const ok = createCraftingLedgerState({ gold: 10, cargo: { wood: 2 } });
  assert.equal(ok.gold, 10);
  assert.equal(ok.cargo.wood, 2);
  assert.equal(ok.cargo.stone, 0);
});

test('material boundary: zero overlap, mapping unconfirmed/separate', () => {
  const cargoIds = Object.keys(CARGO_ITEMS);
  assert.deepEqual(cargoIds.sort(), ['barrel', 'iron_ingot', 'spice_crate', 'stone', 'wheat_sack', 'wood']);
  for (const id of cargoIds) assert.equal(MAIN_MATERIAL_IDS.includes(id), false);
  for (const id of Object.keys(CARGO_ITEMS)) {
    const m = CARGO_TO_MAIN_MATERIAL_MAP[id];
    assert.equal(m.mainMaterialId, null);
    assert.equal(m.confirmed, false);
    assert.match(m.status, /separate_cargo_inventory/);
  }
  assert.equal(CARGO_TO_MAIN_MATERIAL_MAP.iron_ingot.presumedMainMaterialId, 'steelIngot');
  assert.match(CARGO_TO_MAIN_MATERIAL_MAP.iron_ingot.status, /presumed_unconfirmed/);
});

test('version/range/duplicate validation on deserialize and state', () => {
  const s = base();
  const payload = JSON.parse(serializeLedger(s).payload);
  assert.equal(deserializeLedger(JSON.stringify({ ...payload, version: '1.0.0' })).reason, 'VERSION_MISMATCH');
  assert.equal(deserializeLedger(JSON.stringify({ ...payload, gold: MAX_SAFE_AMOUNT + 1 })).ok, false);
  assert.equal(deserializeLedger(JSON.stringify({ ...payload, extra: 1 })).ok, false);
  assert.equal(deserializeLedger(JSON.stringify({ ...payload, consumedTxIds: ['a', 'a'] })).ok, false);
  assert.equal(deserializeLedger(serializeLedger(s).payload).ok, true);
});

test('original flow still works', () => {
  let s = createCraftingLedgerState({ gold: 200, cargo: { wood: 1, iron_ingot: 3 } });
  const failCraft = craftTool(s, { txId: 'tx_c1', toolId: 'pickaxe' });
  assert.equal(failCraft.reason, 'INSUFFICIENT_MATERIAL');
  assert.equal(failCraft.missingMaterial, 'wood');
  const addWood = recordCargoDelta(s, { txId: 'tx_in1', cargoId: 'wood', quantity: 5, direction: 'in' });
  assert.equal(addWood.ok, true);
  s = addWood.state;
  assert.equal(recordCargoDelta(s, { txId: 'tx_in1', cargoId: 'wood', quantity: 5, direction: 'in' }).reason, 'DUPLICATE_TX_ID');
  const okCraft = craftTool(s, { txId: 'tx_c2', toolId: 'pickaxe' });
  assert.equal(okCraft.ok, true);
  assert.equal(okCraft.state.tools.pickaxe, 1);
  assert.equal(craftTool(okCraft.state, { txId: 'tx_c2', toolId: 'pickaxe' }).reason, 'DUPLICATE_TX_ID');
  const ser = serializeLedger(okCraft.state);
  assert.equal(ser.ok, true);
  const deser = deserializeLedger(ser.payload);
  assert.equal(deser.ok, true);
  assert.deepEqual(deser.state, okCraft.state);
});
