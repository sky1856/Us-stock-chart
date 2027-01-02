import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = path.resolve(__dirname, '..');

import {
  createCastleSiegeState,
  computeWallCapacity,
  stepSiegeDefense,
} from '../ai_act2_castle_siege_v1.js';

import {
  MODULE_VERSION as BOSS_MODULE_VERSION,
  DROP_HOST_LEDGER_CONTRACT,
  createBossPhaseState,
  updateBossHp,
  triggerBossPattern,
  rederiveDropCandidate,
  classifyHostDropReceiptReadback,
} from '../ai_endgame_boss_phases_v1.js';

import {
  getCanonicalRarity,
  evaluateEquippedSetsAndUniques,
} from '../ai_mythic_set_registry_v1.js';

import {
  MODULE_VERSION as NPC_MODULE_VERSION,
  MAX_INN_PROXIMITY_DISTANCE_M,
  HOST_CAS_CONTRACT,
  tokenClaimKeyFor,
  createVillageLedgerState,
  merchantTrade,
  blacksmithService,
  innRest,
  serializeVillageLedger,
  deserializeVillageLedger,
} from '../ai_act1_npc_shop_inn_v1.js';

function npcCtx(txId, npcRole, revision, overrides = {}) {
  return {
    proximityToken: `tok-${txId}`,
    accountId: 'acc1',
    characterId: 'char1',
    npcId: `npc-${npcRole}`,
    npcRole,
    sceneId: 'hometown',
    distanceM: 2,
    revision,
    txId,
    ...overrides,
  };
}
function innCtx(txId, revision = 7, overrides = {}) {
  return npcCtx(txId, 'innkeeper', revision, {
    alive: true, proximityToken: 'tok-inn-1', sceneId: 'hometown_inn', ...overrides,
  });
}
function mkLedger(gold = 300, revision = 7) {
  return createVillageLedgerState({ gold, accountId: 'acc1', characterId: 'char1', revision });
}

import {
  findRoute,
} from '../ai_world_map_v4_routes_v1.js';

const MODULE_FILES = [
  'ai_act2_castle_siege_v1.js',
  'ai_endgame_boss_phases_v1.js',
  'ai_mythic_set_registry_v1.js',
  'ai_act1_npc_shop_inn_v1.js',
  'ai_world_map_v4_routes_v1.js',
];

test('static purity audit: 0 imports, 0 Math.random, 0 external URLs, 0 require', () => {
  for (const file of MODULE_FILES) {
    const content = fs.readFileSync(path.join(MODULE_DIR, file), 'utf8');
    assert.equal(/\bimport\s+/.test(content), false, `${file} contains import`);
    assert.equal(/\brequire\s*\(/.test(content), false, `${file} contains require()`);
    assert.equal(/\bMath\.random\b/.test(content), false, `${file} contains Math.random`);
    assert.equal(/https?:\/\//i.test(content), false, `${file} contains external URL`);
  }
});

test('castle siege: gate stages, barracks capacity (24/ea), night beacons & fire arrows', () => {
  assert.equal(computeWallCapacity(3).totalTroops, 72);
  let s = createCastleSiegeState({ barracksCount: 2, isNight: false });
  const rClose = stepSiegeDefense(s, { nearestEnemyDistM: 60, enemyCount: 10 });
  assert.equal(rClose.ok, true);
  assert.equal(rClose.gateStage, 'portcullis_down');
  assert.equal(rClose.wallTroopsDeployed, 48);
  assert.equal(rClose.fireArrowsActive, false);

  const rBridge = stepSiegeDefense(rClose.state, { nearestEnemyDistM: 25, enemyCount: 10, isNight: true });
  assert.equal(rBridge.gateStage, 'drawbridge_up');
  assert.equal(rBridge.beaconsLit, true);
  assert.equal(rBridge.fireArrowsActive, true);
  assert.equal(rBridge.activeBuff.damageMult, 1.35);
});

test('boss phases: 75/50/25 monotonic transitions, cooldowns, enrage, guaranteed drops', () => {
  let s = createBossPhaseState({ bossId: 'act2_warlord', maxHp: 1000 });
  const p2 = updateBossHp(s, { newHp: 750, timeMs: 1000 });
  assert.equal(p2.phase, 2);
  assert.equal(p2.phaseChanged, true);

  // Heal must NOT regress phase
  const heal = updateBossHp(p2.state, { newHp: 900, timeMs: 2000 });
  assert.equal(heal.phase, 2);

  const pat1 = triggerBossPattern(heal.state, { patternId: 'meteor_rain', timeMs: 3000 });
  assert.equal(pat1.ok, true);
  const patCd = triggerBossPattern(pat1.state, { patternId: 'meteor_rain', timeMs: 4000 });
  assert.equal(patCd.ok, false);
  assert.equal(patCd.reason, 'PATTERN_ON_COOLDOWN');

  const p4 = updateBossHp(pat1.state, { newHp: 200, timeMs: 5000 });
  assert.equal(p4.phase, 4);
  assert.equal(p4.enraged, true);

  const kill = updateBossHp(p4.state, { newHp: 0, timeMs: 6000 });
  assert.equal(kill.defeated, true);
  // Candidate only: nothing is actually paid by the pure module.
  assert.equal(kill.guaranteedDrops.length, 0);
  assert.equal(kill.actualDrops.length, 0);
  assert.equal(kill.candidateDrops.length, 2);
  assert.equal(kill.applied, false);
  assert.equal(kill.verified, false);
});

test('mythic set registry: canonical epic, codex check blocks fake common set, unique dedup', () => {
  assert.equal(getCanonicalRarity('epic').colorHex, '#A855F7');
  assert.equal(getCanonicalRarity('heroic'), null);

  const fakeCommon = evaluateEquippedSetsAndUniques([
    { instanceUid: 'u1', slot: 'helm', rarityId: 'common', setId: 'arden_guardian', pieceId: 'arden_helm' },
  ]);
  assert.equal(fakeCommon.ok, false);
  assert.equal(fakeCommon.reason, 'SET_RARITY_MISMATCH');

  const valid = evaluateEquippedSetsAndUniques([
    { instanceUid: 'u1', slot: 'helm', rarityId: 'set', setId: 'arden_guardian', pieceId: 'arden_helm', uniqueOptionId: 'ember_surge' },
    { instanceUid: 'u2', slot: 'armor', rarityId: 'set', setId: 'arden_guardian', pieceId: 'arden_armor', uniqueOptionId: 'ember_surge' },
    { instanceUid: 'u3', slot: 'gloves', rarityId: 'set', setId: 'arden_guardian', pieceId: 'arden_gloves' },
    { instanceUid: 'u4', slot: 'boots', rarityId: 'set', setId: 'arden_guardian', pieceId: 'arden_boots' },
  ]);
  assert.equal(valid.ok, true);
  assert.equal(valid.setCounts.arden_guardian, 4);
  assert.equal(valid.activeSetBonuses.length, 2);
  assert.deepEqual(valid.activeUniqueOptionIds, ['ember_surge']);
  assert.deepEqual(valid.blockedDuplicateOptions, ['ember_surge']);
});

test('village npc ledger: merchant, blacksmith, inn, dup tx block, serialization round-trip', () => {
  let s = mkLedger(300);
  const buy = merchantTrade(s, { txId: 'tx_b1', itemId: 'hp_potion', quantity: 2, side: 'buy' }, npcCtx('tx_b1', 'merchant', 7));
  assert.equal(buy.ok, true);
  assert.equal(buy.state.gold, 250);
  assert.equal(merchantTrade(buy.state, { txId: 'tx_b1', itemId: 'hp_potion', quantity: 2, side: 'buy' }, npcCtx('tx_b1', 'merchant', 8)).reason, 'DUPLICATE_TX_ID');

  const rep = blacksmithService(buy.state, { txId: 'tx_r1', action: 'repair' }, npcCtx('tx_r1', 'blacksmith', 8));
  assert.equal(rep.ok, true);
  assert.equal(rep.state.gearDurability, 100);

  const enh = blacksmithService(rep.state, { txId: 'tx_e1', action: 'enhance' }, npcCtx('tx_e1', 'blacksmith', 9));
  assert.equal(enh.ok, true);
  assert.equal(enh.state.gearEnhanceLevel, 1);

  const rest = innRest(enh.state, 'tx_i1', innCtx('tx_i1', 10));
  assert.equal(rest.ok, true);
  assert.equal(rest.state.timeOfDay, 'day');

  const ser = serializeVillageLedger(rest.state);
  assert.equal(ser.ok, true);
  const deser = deserializeVillageLedger(ser.payload);
  assert.equal(deser.ok, true);
  assert.deepEqual(deser.state, rest.state);
});

test('world map v4 routes: bidirectional, unlock gating, unreachable check', () => {
  const locked = findRoute({ from: 'hometown', to: 'arden_castle', unlockedFlags: [] });
  assert.equal(locked.ok, false);
  assert.equal(locked.reachable, false);

  const forward = findRoute({ from: 'hometown', to: 'canal_port', unlockedFlags: ['act1_complete', 'canal_stage_2'] });
  assert.equal(forward.ok, true);
  assert.deepEqual(forward.path, ['hometown', 'east_watchtower', 'arden_castle', 'canal_port']);
  assert.equal(forward.totalDistanceM, 360 + 720 + 600);

  const reverse = findRoute({ from: 'canal_port', to: 'hometown', unlockedFlags: ['act1_complete', 'canal_stage_2'] });
  assert.equal(reverse.ok, true);
  assert.deepEqual(reverse.path, ['canal_port', 'arden_castle', 'east_watchtower', 'hometown']);
  assert.equal(reverse.totalDistanceM, forward.totalDistanceM);
});

test('getter/accessor fail-closed check across event objects', () => {
  const s = createCastleSiegeState();
  const bad = {};
  let called = false;
  Object.defineProperty(bad, 'nearestEnemyDistM', {
    get() {
      called = true;
      return 10;
    },
    enumerable: true,
  });
  const res = stepSiegeDefense(s, bad);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(called, false);
});

test('DOT 8091045896 counterexamples: siege atomicity, boss clock/drop, set forgery, npc caps, map speed/flags', () => {
  // 1 siege partial apply + snapshot retention
  const s0 = createCastleSiegeState({ barracksCount: 2, isNight: false });
  const badStep = stepSiegeDefense(s0, { isNight: true, barracksCount: -1 });
  assert.equal(badStep.ok, false);
  assert.equal(badStep.state.isNight, false);
  const open = stepSiegeDefense(s0, { nearestEnemyDistM: 10, enemyCount: 0 });
  assert.equal(open.ok, true);
  const nightOnly = stepSiegeDefense(open.state, { isNight: true });
  assert.equal(nightOnly.ok, true);
  assert.notEqual(nightOnly.gateStage, 'drawbridge_up');

  // 2 boss clock overflow + duplicate drop from same init
  const b0 = createBossPhaseState({ bossId: 'act2_warlord', maxHp: 1000, encounterId: 'enc1', accountId: 'acc1', saveRevision: 1 });
  assert.equal(triggerBossPattern(b0, { patternId: 'cleave', timeMs: Number.MAX_SAFE_INTEGER }).ok, false);
  const kill1 = updateBossHp(b0, { newHp: 0, timeMs: 1000 });
  assert.equal(kill1.guaranteedDrops.length, 0);
  assert.equal(kill1.candidateDrops.length, 2);
  const kill2 = updateBossHp(b0, { newHp: 0, timeMs: 1000 });
  // No local claim consumption: replay re-derives the identical unpaid
  // candidate (host durable ledger is the only exactly-once authority).
  assert.equal(kill2.ok, true);
  assert.equal(kill2.guaranteedDrops.length, 0);
  assert.equal(kill2.actualDrops.length, 0);
  assert.deepEqual(kill2.dropCandidate, kill1.dropCandidate);
  assert.equal(updateBossHp(kill1.state, { newHp: 1, timeMs: 2000 }).ok, false);

  // 3 set forgery + array getter
  const forged = evaluateEquippedSetsAndUniques([
    { instanceUid: 'fake', slot: 'not-a-slot', rarityId: 'common', uniqueOptionId: 'ember_surge' },
  ]);
  assert.equal(forged.ok, false);
  let getterCalls = 0;
  const arr = [];
  Object.defineProperty(arr, '0', { enumerable: true, get() { getterCalls += 1; return { instanceUid: 'u9', slot: 'helm', rarityId: 'set', setId: 'arden_guardian', pieceId: 'arden_helm' }; } });
  arr.length = 1;
  assert.equal(evaluateEquippedSetsAndUniques(arr).ok, false);
  assert.equal(getterCalls, 0);

  // 4 npc caps / toString / HP0 inn
  const full = JSON.parse(JSON.stringify(mkLedger(1000)));
  full.inventory.hp_potion = 999999999;
  assert.equal(merchantTrade(full, { txId: 'tx_cap', itemId: 'hp_potion', quantity: 1, side: 'buy' }, npcCtx('tx_cap', 'merchant', 7)).ok, false);
  let toStringCalls = 0;
  const evilId = { toString() { toStringCalls += 1; return 'hp_potion'; } };
  assert.equal(merchantTrade(mkLedger(1000), { txId: 'tx_evil', itemId: evilId, quantity: 1, side: 'buy' }, npcCtx('tx_evil', 'merchant', 7)).ok, false);
  assert.equal(toStringCalls, 0);
  const dead = JSON.parse(JSON.stringify(mkLedger(1000)));
  dead.hp = 0;
  assert.equal(innRest(dead, 'tx_dead', innCtx('tx_dead', 7)).ok, false);

  // 5 map speed + flags getter + start lock
  assert.equal(findRoute({ from: 'hometown', to: 'east_watchtower', unlockedFlags: [], speedMPerMin: Number.MIN_VALUE }).ok, false);
  let flagGetterCalls = 0;
  const flags = [];
  Object.defineProperty(flags, '0', { enumerable: true, get() { flagGetterCalls += 1; return 'act1_complete'; } });
  flags.length = 1;
  assert.equal(findRoute({ from: 'hometown', to: 'arden_castle', unlockedFlags: flags }).ok, false);
  assert.equal(flagGetterCalls, 0);
  assert.equal(findRoute({ from: 'arden_castle', to: 'canal_port', unlockedFlags: ['canal_stage_2'] }).ok, false);
});

test('DOT 8114745497: boss receipt pinned to encounter, npc CAS candidates, inn bound token', async () => {
  assert.equal(BOSS_MODULE_VERSION, '1.4.0');
  assert.equal(NPC_MODULE_VERSION, '1.4.0');

  // P0 boss: same account/encounter/boss, saveRevision 1 -> 2 only.
  const mkBoss = (saveRevision) => createBossPhaseState({
    bossId: 'act2_warlord', maxHp: 1000, encounterId: 'enc-811', accountId: 'acc-811', saveRevision,
  });
  const killSr1 = updateBossHp(mkBoss(1), { newHp: 0, timeMs: 1000, saveRevision: 1 });
  assert.equal(killSr1.ok, true);
  assert.equal(killSr1.candidateDrops.length, 2);
  assert.equal(killSr1.guaranteedDrops.length, 0);
  assert.equal(killSr1.actualDrops.length, 0);
  assert.equal(killSr1.applied, false);
  assert.equal(killSr1.verified, false);
  assert.equal(killSr1.dropStatus, 'CANDIDATE_PENDING_HOST_LEDGER');
  assert.equal(killSr1.dropCandidate.receiptBasis.saveRevisionExcluded, true);
  assert.deepEqual(killSr1.dropCandidate.receiptBasis, {
    bossId: 'act2_warlord', encounterId: 'enc-811', accountId: 'acc-811', saveRevisionExcluded: true,
  });
  assert.equal(killSr1.dropCandidate.casCondition.expectedSaveRevision, 1);
  assert.equal(killSr1.dropCandidate.casCondition.claim, 'INSERT_RECEIPT_IF_ABSENT');
  assert.equal(killSr1.dropCandidate.paymentStatus, 'NOT_PAID_PENDING_HOST_LEDGER');
  assert.equal(killSr1.dropCandidate.hostLedgerClaimRequired, true);
  assert.equal(killSr1.dropCandidate.applied, false);
  assert.equal(killSr1.dropCandidate.verified, false);

  // saveRevision 2: SAME receipt+payload re-derived (local Set must not
  // consume the unpaid candidate); only the CAS condition refreshes.
  const killSr2 = updateBossHp(mkBoss(2), { newHp: 0, timeMs: 1000, saveRevision: 2 });
  assert.equal(killSr2.ok, true);
  assert.equal(killSr2.dropCandidate.receiptId, killSr1.dropCandidate.receiptId);
  assert.equal(killSr2.dropCandidate.payloadDigest, killSr1.dropCandidate.payloadDigest);
  assert.equal(killSr2.dropCandidate.claimState, 'UNCONFIRMED');
  assert.equal(killSr2.dropCandidate.alreadyPaid, false);
  assert.equal(killSr2.dropCandidate.localClaimConsumed, false);
  assert.equal(killSr2.dropCandidate.casCondition.expectedSaveRevision, 2);
  assert.equal(killSr2.candidateDrops.length, 2);
  assert.equal(killSr2.actualDrops.length, 0);
  assert.equal(killSr2.applied, false);
  assert.equal(killSr2.verified, false);

  // saveRevision is a CAS condition: echoing a stale one fails before candidate.
  const stale = updateBossHp(mkBoss(3), { newHp: 0, timeMs: 1000, saveRevision: 2 });
  assert.equal(stale.ok, false);
  assert.equal(stale.reason, 'STALE_SAVE_REVISION');
  assert.equal(stale.candidateDrops.length, 0);

  // Separate import instance: re-derives the SAME receipt + candidate, but
  // still pays nothing (host persistent-ledger claim is the only payment).
  const fresh = await import('../ai_endgame_boss_phases_v1.js?fresh=8114745497');
  const killFresh = fresh.updateBossHp(
    fresh.createBossPhaseState({
      bossId: 'act2_warlord', maxHp: 1000, encounterId: 'enc-811', accountId: 'acc-811', saveRevision: 2,
    }),
    { newHp: 0, timeMs: 1000 },
  );
  assert.equal(killFresh.ok, true);
  assert.equal(killFresh.dropCandidate.receiptId, killSr1.dropCandidate.receiptId);
  assert.equal(killFresh.candidateDrops.length, 2);
  assert.equal(killFresh.guaranteedDrops.length, 0);
  assert.equal(killFresh.actualDrops.length, 0);
  assert.equal(killFresh.applied, false);
  assert.equal(killFresh.verified, false);

  // merchant/blacksmith: same original state + tx twice -> same explicit CAS
  // candidate, applied/verified false on success AND failure.
  const ledger = mkLedger(300);
  const buyReq = { txId: 'tx_cas_buy', itemId: 'hp_potion', quantity: 1, side: 'buy' };
  const buy1 = merchantTrade(ledger, buyReq, npcCtx('tx_cas_buy', 'merchant', 7));
  const buy2 = merchantTrade(ledger, buyReq, npcCtx('tx_cas_buy', 'merchant', 7));
  for (const buy of [buy1, buy2]) {
    assert.equal(buy.ok, true);
    assert.equal(buy.applied, false);
    assert.equal(buy.verified, false);
    assert.equal(buy.hostCasRequired, true);
    assert.equal(buy.stateIsCandidate, true);
    assert.equal(buy.hostCasCandidate.kind, 'merchant_trade');
    assert.equal(buy.hostCasCandidate.txId, 'tx_cas_buy');
    assert.equal(buy.hostCasCandidate.claim, 'INSERT_TX_ID_AND_TOKEN_CLAIM_KEY_IF_ABSENT_AND_CAS_EXPECTED_STATE');
    assert.equal(buy.hostCasCandidate.binding.accountId, 'acc1');
    assert.equal(buy.hostCasCandidate.binding.characterId, 'char1');
    assert.equal(buy.hostCasCandidate.expectedRevision, 7);
    assert.equal(buy.hostCasCandidate.nextRevision, 8);
    assert.equal(typeof buy.hostCasCandidate.tokenClaimKey, 'string');
    assert.deepEqual(buy.hostCasCandidate.expectedState, ledger);
    assert.deepEqual(buy.hostCasCandidate.nextState, buy.state);
    assert.equal(buy.hostCasCandidate.applied, false);
    assert.equal(buy.hostCasCandidate.verified, false);
  }
  assert.equal(buy1.hostCasCandidate.candidateId, buy2.hostCasCandidate.candidateId);
  // Applying the candidate once makes the replay fail the tx check.
  assert.equal(merchantTrade(buy1.state, buyReq, npcCtx('tx_cas_buy', 'merchant', 8)).reason, 'DUPLICATE_TX_ID');
  const buyFail = merchantTrade(ledger, { txId: 'tx_cas_bad', itemId: 'hp_potion', quantity: 999, side: 'buy' }, npcCtx('tx_cas_bad', 'merchant', 7));
  assert.equal(buyFail.ok, false);
  assert.equal(buyFail.applied, false);
  assert.equal(buyFail.verified, false);
  assert.equal(buyFail.hostCasCandidate, null);

  const repReq = { txId: 'tx_cas_repair', action: 'repair' };
  const rep1 = blacksmithService(ledger, repReq, npcCtx('tx_cas_repair', 'blacksmith', 7));
  const rep2 = blacksmithService(ledger, repReq, npcCtx('tx_cas_repair', 'blacksmith', 7));
  for (const rep of [rep1, rep2]) {
    assert.equal(rep.ok, true);
    assert.equal(rep.applied, false);
    assert.equal(rep.verified, false);
    assert.equal(rep.hostCasRequired, true);
    assert.equal(rep.hostCasCandidate.kind, 'blacksmith_service');
    assert.deepEqual(rep.hostCasCandidate.expectedState, ledger);
    assert.deepEqual(rep.hostCasCandidate.nextState, rep.state);
  }
  assert.equal(rep1.hostCasCandidate.candidateId, rep2.hostCasCandidate.candidateId);
  const repFail = blacksmithService(rep1.state, { txId: 'tx_cas_repair2', action: 'repair' }, npcCtx('tx_cas_repair2', 'blacksmith', 8));
  assert.equal(repFail.ok, false);
  assert.equal(repFail.applied, false);
  assert.equal(repFail.verified, false);
  assert.equal(repFail.hostCasCandidate, null);

  // inn: no token / unbound token fails closed; bound token is carried in
  // hostCasCandidate.tokenBinding with account/scene/distance/alive/revision/tx.
  const noCtx = innRest(ledger, 'tx_inn_1');
  assert.equal(noCtx.ok, false);
  assert.equal(noCtx.reason, 'HOST_CONTEXT_REQUIRED');
  assert.equal(noCtx.applied, false);
  assert.equal(noCtx.verified, false);
  assert.equal(noCtx.hostCasCandidate, null);
  assert.equal(innRest(ledger, 'tx_inn_1', { alive: true }).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7, { accountId: '' })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7, { sceneId: '' })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7, { distanceM: MAX_INN_PROXIMITY_DISTANCE_M + 0.01 })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7, { distanceM: -1 })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7, { alive: false })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7, { revision: -1 })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_other', 7)).reason, 'TX_BINDING_MISMATCH');
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7, { extra: 1 })).ok, false);
  let ctxGetterCalls = 0;
  const getterCtx = innCtx('tx_inn_1', 7);
  Object.defineProperty(getterCtx, 'proximityToken', {
    enumerable: true,
    get() { ctxGetterCalls += 1; return 'tok'; },
  });
  assert.equal(innRest(ledger, 'tx_inn_1', getterCtx).ok, false);
  assert.equal(ctxGetterCalls, 0);

  const rest1 = innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7));
  const rest2 = innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', 7));
  for (const rest of [rest1, rest2]) {
    assert.equal(rest.ok, true);
    assert.equal(rest.applied, false);
    assert.equal(rest.verified, false);
    assert.equal(rest.hostCasRequired, true);
    assert.equal(rest.hostCasCandidate.tokenBinding.accountId, 'acc1');
    assert.equal(rest.hostCasCandidate.tokenBinding.characterId, 'char1');
    assert.equal(rest.hostCasCandidate.tokenBinding.npcRole, 'innkeeper');
    assert.equal(rest.hostCasCandidate.tokenBinding.sceneId, 'hometown_inn');
    assert.equal(rest.hostCasCandidate.tokenBinding.revision, 7);
    assert.equal(rest.hostCasCandidate.tokenBinding.txId, 'tx_inn_1');
    assert.equal(rest.hostCasCandidate.tokenBinding.proximityToken, 'tok-inn-1');
    assert.equal(typeof rest.hostCasCandidate.tokenClaimKey, 'string');
    assert.equal(rest.hostCasCandidate.proximityToken, 'tok-inn-1');
    assert.equal(rest.hostCasCandidate.expectedRevision, 7);
    assert.equal(rest.hostCasCandidate.nextRevision, 8);
    assert.deepEqual(rest.hostCasCandidate.expectedState, ledger);
    assert.deepEqual(rest.hostCasCandidate.nextState, rest.state);
    assert.equal(rest.hostCasCandidate.applied, false);
    assert.equal(rest.hostCasCandidate.verified, false);
  }
  assert.equal(rest1.hostCasCandidate.candidateId, rest2.hostCasCandidate.candidateId);
});

test('DOT 8123125791: boss candidate not locally consumed, npc authority binding', () => {
  // (a) Host CAS failure / ack loss: identical receipt+payload re-derives
  // every time; already-paid only from durable host readback.
  const b0 = createBossPhaseState({
    bossId: 'final_monarch', maxHp: 5000, encounterId: 'enc-812', accountId: 'acc-812', saveRevision: 4,
  });
  const kill = updateBossHp(b0, { newHp: 0, timeMs: 100 });
  assert.equal(kill.ok, true);
  assert.equal(kill.dropCandidate.claimState, 'UNCONFIRMED');
  assert.equal(kill.dropCandidate.alreadyPaid, false);
  for (let i = 0; i < 3; i += 1) {
    const again = updateBossHp(b0, { newHp: 0, timeMs: 100 });
    assert.equal(again.ok, true);
    assert.deepEqual(again.dropCandidate, kill.dropCandidate);
  }
  const rederived = rederiveDropCandidate(kill.state);
  assert.equal(rederived.ok, true);
  assert.deepEqual(rederived.dropCandidate, kill.dropCandidate);
  const terminal = updateBossHp(kill.state, { newHp: 0, timeMs: 200 });
  assert.equal(terminal.ok, false);
  assert.deepEqual(terminal.dropCandidate, kill.dropCandidate);
  assert.equal(terminal.actualDrops.length, 0);

  const cand = kill.dropCandidate;
  const noRecord = classifyHostDropReceiptReadback(cand, null);
  assert.equal(noRecord.classification, 'UNCONFIRMED_RETRYABLE');
  assert.equal(noRecord.retryable, true);
  assert.equal(noRecord.alreadyPaid, false);
  const claimed = classifyHostDropReceiptReadback(cand, fullHostRecord(cand, 'CLAIMED'));
  assert.equal(claimed.classification, 'CLAIMED_UNPAID');
  assert.equal(claimed.alreadyPaid, false);
  const paid = classifyHostDropReceiptReadback(cand, fullHostRecord(cand, 'PAID'));
  assert.equal(paid.classification, 'ALREADY_PAID');
  assert.equal(paid.actualDrops.length, 0);
  assert.equal(paid.applied, false);
  const mismatch = classifyHostDropReceiptReadback(cand, {
    receiptId: cand.receiptId, payloadDigest: 'forged', status: 'PAID',
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.classification, 'MISMATCH_HOLD');

  // (b) NPC authority binding: account/character/revision exact match.
  const ledger = mkLedger(300, 7);
  const req = { txId: 'tx_bind', itemId: 'mp_potion', quantity: 1, side: 'buy' };
  assert.equal(merchantTrade(ledger, req).ok, false); // no hostContext
  assert.equal(merchantTrade(ledger, req, npcCtx('tx_bind', 'merchant', 7, { accountId: 'accB' })).ok, false);
  assert.equal(merchantTrade(ledger, req, npcCtx('tx_bind', 'merchant', 7, { characterId: 'charB' })).ok, false);
  assert.equal(merchantTrade(ledger, req, npcCtx('tx_bind', 'merchant', 6)).ok, false); // stale rev
  assert.equal(merchantTrade(ledger, req, npcCtx('tx_bind', 'blacksmith', 7)).ok, false); // role
  const buy = merchantTrade(ledger, req, npcCtx('tx_bind', 'merchant', 7));
  assert.equal(buy.ok, true);
  assert.equal(buy.state.gold, 280); // MP potion 20G parity
  assert.equal(buy.state.revision, 8);
  assert.equal(buy.hostCasCandidate.binding.accountId, 'acc1');
  assert.equal(buy.hostCasCandidate.expectedRevision, 7);

  // Same inn token across accounts: identical tokenClaimKey so the host
  // insert-if-absent claim blocks cross-account reuse.
  const ledgerB = createVillageLedgerState({ gold: 300, accountId: 'accB', characterId: 'charB', revision: 7 });
  const restA = innRest(ledger, 'tx_rest_a', innCtx('tx_rest_a', 7));
  const restB = innRest(ledgerB, 'tx_rest_b', innCtx('tx_rest_b', 7, {
    accountId: 'accB', characterId: 'charB', sceneId: 'arbitrary_scene',
  }));
  assert.equal(restA.ok, true);
  assert.equal(restB.ok, true); // candidate only; host token claim decides
  assert.equal(restA.hostCasCandidate.tokenClaimKey, restB.hostCasCandidate.tokenClaimKey);
  assert.equal(restA.applied, false);
  assert.equal(restB.applied, false);
  // Token bound to original revision: stale revision fails closed.
  assert.equal(innRest(ledger, 'tx_rest_c', innCtx('tx_rest_c', 6)).ok, false);
  // Create without binding fails closed.
  assert.equal(createVillageLedgerState({ gold: 300 }).ok, false);
  assert.equal(createVillageLedgerState().ok, false);
});

// Canonical durable host ledger record for a bound candidate. Every field
// here is REQUIRED for a CLAIMED/PAID conclusion (paidAtMs only when PAID):
// omission, forgery or mismatch of any one must HOLD, never confirm payment.
function fullHostRecord(cand, status = 'PAID', overrides = {}) {
  const paid = status === 'PAID';
  return {
    receiptId: cand.receiptId,
    payloadDigest: cand.payloadDigest,
    status: paid ? 'PAID' : 'CLAIMED',
    claimState: paid ? 'PAID' : 'CLAIMED',
    paymentStatus: paid ? 'PAID' : 'CLAIMED_UNPAID',
    bossId: cand.bossId,
    encounterId: cand.encounterId,
    accountId: cand.accountId,
    maxHp: cand.maxHp,
    candidateDrops: cand.candidateDrops.map((d) => ({ ...d })),
    transactionId: 'ledger-tx-8124306156',
    claimedAtMs: 1000,
    ...(paid ? { paidAtMs: 2000 } : {}),
    ...overrides,
  };
}
function assertReadbackHold(result, label) {
  assert.equal(result.ok, false, label);
  assert.equal(result.classification, 'MISMATCH_HOLD', label);
  assert.equal(result.hold, true, label);
  assert.equal(result.retryable, false, label);
  assert.equal(result.durableClaimConfirmed, false, label);
  assert.equal(result.alreadyPaid, false, label);
  assert.equal(result.paymentConfirmedByHostReadback, false, label);
  assert.equal(result.actualDrops.length, 0, label);
  assert.equal(result.applied, false, label);
  assert.equal(result.verified, false, label);
  assert.equal(result.nextAction, 'HOLD_DO_NOT_INSERT_OR_PAY', label);
  assert.equal(result.reinsertionForbidden, true, label);
  assert.equal(result.claimOwnership, null, label);
}

test('DOT 8124306156 P0: payment confirmation requires full candidate binding + full host ledger record', async () => {
  const kill = updateBossHp(
    createBossPhaseState({
      bossId: 'final_monarch', maxHp: 5000, encounterId: 'enc-8124306156',
      accountId: 'acc-8124306156', saveRevision: 4,
    }),
    { newHp: 0, timeMs: 100 },
  );
  assert.equal(kill.ok, true);
  const cand = kill.dropCandidate;
  const paidRecord = fullHostRecord(cand, 'PAID');
  const claimedRecord = fullHostRecord(cand, 'CLAIMED');

  // Exact 닷 counterexample: no complete candidate, fake receipt/digest,
  // status:'PAID' alone must never confirm anything.
  assertReadbackHold(
    classifyHostDropReceiptReadback(
      { receiptId: 'fake', payloadDigest: 'fake' },
      { receiptId: 'fake', payloadDigest: 'fake', status: 'PAID' },
    ),
    'fake minimal candidate + PAID',
  );
  assertReadbackHold(
    classifyHostDropReceiptReadback({ receiptId: 'fake', payloadDigest: 'fake' }, null),
    'fake minimal candidate + no record is not retryable',
  );
  // Normal candidate, host record omitting account/encounter/boss/txn.
  assertReadbackHold(
    classifyHostDropReceiptReadback(cand, {
      receiptId: cand.receiptId, payloadDigest: cand.payloadDigest, status: 'PAID',
    }),
    'host record omits binding/txn',
  );
  assertReadbackHold(
    classifyHostDropReceiptReadback(cand, {
      receiptId: cand.receiptId, payloadDigest: cand.payloadDigest, status: 'CLAIMED',
    }),
    'claimed record omits binding/txn',
  );

  // Candidate omission sweep: deleting ANY canonical candidate field holds.
  for (const key of Object.keys(cand)) {
    const incomplete = { ...cand };
    delete incomplete[key];
    assertReadbackHold(
      classifyHostDropReceiptReadback(incomplete, paidRecord),
      `candidate omits ${key}`,
    );
  }
  // Candidate forgery sweep, including nested binding/payload/CAS objects.
  const forgedCandidates = [
    { ...cand, bossId: 'act2_warlord' },
    { ...cand, encounterId: 'enc-other' },
    { ...cand, accountId: 'acc-other' },
    { ...cand, maxHp: 4999 },
    { ...cand, receiptId: 'boss-drop:v2:0000000000000000' },
    { ...cand, payloadDigest: '0000000000000000' },
    { ...cand, claimState: 'PAID' },
    { ...cand, alreadyPaid: true },
    { ...cand, durableClaimConfirmed: true },
    { ...cand, localClaimConsumed: true },
    { ...cand, actualDrops: cand.candidateDrops },
    { ...cand, candidateDrops: [{ itemId: 'dragonscale_mythic_piece', qty: 99, guaranteed: true }] },
    { ...cand, receiptBasis: { ...cand.receiptBasis, accountId: 'acc-other' } },
    { ...cand, receiptBasis: { bossId: cand.bossId } },
    { ...cand, payload: { ...cand.payload, encounterId: 'enc-other' } },
    { ...cand, payload: { receiptId: cand.receiptId, payloadDigest: cand.payloadDigest } },
    { ...cand, casCondition: { ...cand.casCondition, claim: 'INSERT_ALWAYS' } },
    { ...cand, casCondition: { receiptId: cand.receiptId } },
    { ...cand, hostLedgerContract: { ...cand.hostLedgerContract, claimedUnpaidReinsertionForbidden: false } },
    { ...cand, saveRevision: null },
    { ...cand, expectedSaveRevision: cand.expectedSaveRevision + 1 },
    { ...cand, nextRevision: cand.expectedRevision },
    { ...cand, unknownField: 1 },
  ];
  forgedCandidates.forEach((forged, i) => {
    assertReadbackHold(classifyHostDropReceiptReadback(forged, paidRecord), `forged candidate #${i}`);
  });
  // Unbound legacy candidate: derivable, but never payment-confirmable and
  // never retryable into a host claim without encounter/account binding.
  const unboundKill = updateBossHp(
    createBossPhaseState({ bossId: 'act2_warlord', maxHp: 1000 }),
    { newHp: 0, timeMs: 100 },
  );
  assertReadbackHold(classifyHostDropReceiptReadback(unboundKill.dropCandidate, null), 'unbound + no record');
  assertReadbackHold(
    classifyHostDropReceiptReadback(unboundKill.dropCandidate, {
      ...paidRecord,
      receiptId: unboundKill.dropCandidate.receiptId,
      payloadDigest: unboundKill.dropCandidate.payloadDigest,
      bossId: 'act2_warlord',
      candidateDrops: unboundKill.dropCandidate.candidateDrops,
    }),
    'unbound + paid record',
  );
  // Getter on candidate/host record: rejected without invocation.
  let getterCalls = 0;
  const getterCand = { ...cand };
  Object.defineProperty(getterCand, 'accountId', {
    enumerable: true, get() { getterCalls += 1; return cand.accountId; },
  });
  assertReadbackHold(classifyHostDropReceiptReadback(getterCand, paidRecord), 'candidate getter');
  const getterHost = { ...paidRecord };
  Object.defineProperty(getterHost, 'transactionId', {
    enumerable: true, get() { getterCalls += 1; return 'ledger-tx-8124306156'; },
  });
  assertReadbackHold(classifyHostDropReceiptReadback(cand, getterHost), 'host getter');
  assert.equal(getterCalls, 0);

  // Host record omission sweep: deleting ANY required field holds, for
  // both PAID and CLAIMED conclusions.
  for (const record of [paidRecord, claimedRecord]) {
    for (const key of Object.keys(record)) {
      const incomplete = { ...record };
      delete incomplete[key];
      assertReadbackHold(
        classifyHostDropReceiptReadback(cand, incomplete),
        `host ${record.status} record omits ${key}`,
      );
    }
  }
  // Host record forgery / inconsistency sweep.
  const forgedRecords = [
    { ...paidRecord, accountId: 'acc-other' },
    { ...paidRecord, encounterId: 'enc-other' },
    { ...paidRecord, bossId: 'act2_warlord' },
    { ...paidRecord, receiptId: 'boss-drop:v2:0000000000000000' },
    { ...paidRecord, payloadDigest: '0000000000000000' },
    { ...paidRecord, transactionId: null },
    { ...paidRecord, transactionId: '' },
    { ...paidRecord, transactionId: 42 },
    { ...paidRecord, candidateDrops: [{ itemId: 'dragonscale_mythic_piece', qty: 99, guaranteed: true }] },
    { ...paidRecord, candidateDrops: [] },
    { ...paidRecord, claimState: 'CLAIMED' },
    { ...paidRecord, paymentStatus: 'CLAIMED_UNPAID' },
    { ...paidRecord, status: 'ALREADY_PAID' },
    { ...paidRecord, claimedAtMs: '1000' },
    { ...paidRecord, paidAtMs: 999 },
    { ...paidRecord, maxHp: 4999 },
    { ...paidRecord, applied: false },
    { ...paidRecord, unknownField: 1 },
    { ...claimedRecord, paymentStatus: 'PAID' },
    { ...claimedRecord, claimState: 'PAID' },
    { ...claimedRecord, paidAtMs: 2000 },
    { ...claimedRecord, transactionId: null },
  ];
  forgedRecords.forEach((forged, i) => {
    assertReadbackHold(classifyHostDropReceiptReadback(cand, forged), `forged host record #${i}`);
  });

  // Complete records: the only paths to CLAIMED_UNPAID / ALREADY_PAID.
  const noRecord = classifyHostDropReceiptReadback(cand, null);
  assert.equal(noRecord.ok, true);
  assert.equal(noRecord.classification, 'UNCONFIRMED_RETRYABLE');
  assert.equal(noRecord.retryable, true);
  assert.equal(noRecord.bindingComplete, true);
  assert.equal(noRecord.hostLedgerRecordComplete, false);
  assert.equal(noRecord.reinsertionForbidden, false);
  assert.equal(noRecord.nextAction, 'INSERT_RECEIPT_IF_ABSENT_UNDER_SAVE_REVISION_CAS');
  assert.equal(noRecord.applied, false);
  assert.equal(noRecord.verified, false);

  const claimed = classifyHostDropReceiptReadback(cand, claimedRecord);
  assert.equal(claimed.ok, true);
  assert.equal(claimed.classification, 'CLAIMED_UNPAID');
  assert.equal(claimed.durableClaimConfirmed, true);
  assert.equal(claimed.alreadyPaid, false);
  assert.equal(claimed.paymentConfirmedByHostReadback, false);
  assert.equal(claimed.hostLedgerRecordComplete, true);
  // CLAIMED_UNPAID = durable claim ownership: resume the exactly-once
  // payment under the existing claim; re-insertion is forbidden.
  assert.equal(claimed.retryable, false);
  assert.equal(claimed.reinsertionForbidden, true);
  assert.equal(claimed.paymentRecoveryRetryable, true);
  assert.equal(claimed.paymentRecovery, 'EXACTLY_ONCE_CAS_CLAIMED_TO_PAID_ON_TRANSACTION_ID');
  assert.equal(claimed.nextAction, 'RESUME_PAYMENT_UNDER_EXISTING_DURABLE_CLAIM');
  assert.deepEqual(claimed.claimOwnership, {
    receiptId: cand.receiptId,
    accountId: cand.accountId,
    encounterId: cand.encounterId,
    bossId: cand.bossId,
    transactionId: 'ledger-tx-8124306156',
    claimState: 'CLAIMED',
  });
  assert.equal(claimed.applied, false);
  assert.equal(claimed.verified, false);

  const paid = classifyHostDropReceiptReadback(cand, paidRecord);
  assert.equal(paid.ok, true);
  assert.equal(paid.classification, 'ALREADY_PAID');
  assert.equal(paid.durableClaimConfirmed, true);
  assert.equal(paid.alreadyPaid, true);
  assert.equal(paid.paymentConfirmedByHostReadback, true);
  assert.equal(paid.hostLedgerRecordComplete, true);
  assert.equal(paid.retryable, false);
  assert.equal(paid.reinsertionForbidden, true);
  assert.equal(paid.paymentRecoveryRetryable, false);
  assert.equal(paid.nextAction, 'NONE_ALREADY_PAID_DO_NOT_REPAY');
  assert.equal(paid.claimOwnership.transactionId, 'ledger-tx-8124306156');
  assert.equal(paid.claimOwnership.claimState, 'PAID');
  assert.equal(paid.actualDrops.length, 0);
  assert.equal(paid.applied, false);
  assert.equal(paid.verified, false);

  // Contract is explicit on the candidate and as a module export.
  assert.equal(DROP_HOST_LEDGER_CONTRACT.claimedUnpaidReinsertionForbidden, true);
  assert.deepEqual(
    [...DROP_HOST_LEDGER_CONTRACT.hostRecordRequiredFields],
    ['receiptId', 'payloadDigest', 'status', 'claimState', 'paymentStatus',
      'bossId', 'encounterId', 'accountId', 'maxHp', 'candidateDrops', 'transactionId', 'claimedAtMs'],
  );
  assert.deepEqual([...DROP_HOST_LEDGER_CONTRACT.hostRecordRequiredFieldsWhenPaid],
    [...DROP_HOST_LEDGER_CONTRACT.hostRecordRequiredFields, 'paidAtMs']);
  assert.deepEqual(cand.hostLedgerContract, DROP_HOST_LEDGER_CONTRACT);

  // Host-ledger simulation: CAS failure, ACK loss and reconnect must all
  // resolve through readback classification, paying exactly once.
  const ledger = new Map();
  let paymentCount = 0;
  const hostInsertClaim = (candidate, expectedSaveRevision, liveSaveRevision) => {
    if (expectedSaveRevision !== liveSaveRevision) return { ok: false, reason: 'CAS_FAILED' };
    if (ledger.has(candidate.receiptId)) return { ok: false, reason: 'ALREADY_CLAIMED' };
    ledger.set(candidate.receiptId, fullHostRecord(candidate, 'CLAIMED'));
    return { ok: true };
  };
  const hostResumePayment = (candidate, transactionId) => {
    const record = ledger.get(candidate.receiptId);
    if (!record || record.transactionId !== transactionId || record.status !== 'CLAIMED') {
      return { ok: false, reason: 'PAID_CAS_FAILED' };
    }
    ledger.set(candidate.receiptId, fullHostRecord(candidate, 'PAID', { transactionId }));
    paymentCount += 1;
    return { ok: true };
  };
  // 1) Claim CAS failure: nothing durable, same candidate stays retryable.
  assert.equal(hostInsertClaim(cand, cand.expectedSaveRevision, cand.expectedSaveRevision + 1).ok, false);
  assert.equal(classifyHostDropReceiptReadback(cand, ledger.get(cand.receiptId) ?? null).classification,
    'UNCONFIRMED_RETRYABLE');
  // 2) Claim insert succeeds but its ACK is lost: readback shows durable
  //    CLAIMED_UNPAID ownership; re-insertion is refused, payment resumes.
  assert.equal(hostInsertClaim(cand, cand.expectedSaveRevision, cand.expectedSaveRevision).ok, true);
  const afterAckLoss = classifyHostDropReceiptReadback(cand, ledger.get(cand.receiptId));
  assert.equal(afterAckLoss.classification, 'CLAIMED_UNPAID');
  assert.equal(afterAckLoss.reinsertionForbidden, true);
  assert.equal(hostInsertClaim(cand, cand.expectedSaveRevision, cand.expectedSaveRevision).ok, false);
  assert.equal(paymentCount, 0);
  // 3) Reconnect in a fresh module instance: identical candidate, readback
  //    still CLAIMED_UNPAID, resume pays exactly once under the claim txn.
  const fresh = await import('../ai_endgame_boss_phases_v1.js?fresh=8124306156');
  const freshKill = fresh.updateBossHp(
    fresh.createBossPhaseState({
      bossId: 'final_monarch', maxHp: 5000, encounterId: 'enc-8124306156',
      accountId: 'acc-8124306156', saveRevision: 9,
    }),
    { newHp: 0, timeMs: 100 },
  );
  assert.equal(freshKill.dropCandidate.receiptId, cand.receiptId);
  assert.equal(freshKill.dropCandidate.payloadDigest, cand.payloadDigest);
  const reconnected = fresh.classifyHostDropReceiptReadback(
    freshKill.dropCandidate, ledger.get(cand.receiptId),
  );
  assert.equal(reconnected.classification, 'CLAIMED_UNPAID');
  assert.equal(hostResumePayment(cand, reconnected.claimOwnership.transactionId).ok, true);
  assert.equal(paymentCount, 1);
  // 4) Payment ACK lost / duplicate resume: CAS refuses, readback is
  //    ALREADY_PAID, and no second payment happens.
  assert.equal(hostResumePayment(cand, reconnected.claimOwnership.transactionId).ok, false);
  const finalReadback = classifyHostDropReceiptReadback(cand, ledger.get(cand.receiptId));
  assert.equal(finalReadback.classification, 'ALREADY_PAID');
  assert.equal(paymentCount, 1);

  assert.equal(BOSS_MODULE_VERSION, '1.4.0');
});

test('DOT 8124306156 sibling: npc single token key requires host atomic claim re-verification', () => {
  // The token-alone key is identical across accounts (single global claim),
  // and the contract states the host must re-verify issuance binding at
  // atomic claim time, claim tx+token insert-if-absent in one atomic step,
  // and resolve conflict/CAS failure/ACK loss/reconnect by readback, never
  // by re-applying.
  assert.equal(tokenClaimKeyFor('tok-shared'), tokenClaimKeyFor('tok-shared'));
  assert.equal(HOST_CAS_CONTRACT.tokenClaimKeyScope, 'PROXIMITY_TOKEN_ALONE');
  assert.equal(HOST_CAS_CONTRACT.tokenClaim, 'INSERT_TOKEN_CLAIM_KEY_IF_ABSENT_GLOBALLY_ACROSS_ACCOUNTS');
  assert.equal(HOST_CAS_CONTRACT.atomicClaim, 'SINGLE_ATOMIC_HOST_TRANSACTION_ALL_OR_NOTHING');
  assert.equal(HOST_CAS_CONTRACT.reverifyAtClaimTime,
    'REVERIFY_TOKEN_ISSUANCE_BINDING_AT_ATOMIC_CLAIM_TIME');
  assert.deepEqual([...HOST_CAS_CONTRACT.claimRecordRequiredFields],
    ['tokenClaimKey', 'txId', 'accountId', 'characterId', 'npcId', 'npcRole',
      'sceneId', 'revision', 'candidateId']);
  assert.equal(HOST_CAS_CONTRACT.onClaimConflict,
    'HOLD_DO_NOT_APPLY_READBACK_EXISTING_TX_AND_TOKEN_CLAIM');
  assert.equal(HOST_CAS_CONTRACT.onCasFailure,
    'HOLD_DO_NOT_APPLY_READBACK_EXISTING_TX_AND_TOKEN_CLAIM');
  assert.equal(HOST_CAS_CONTRACT.onAckLoss,
    'READBACK_TX_AND_TOKEN_CLAIM_BEFORE_ANY_RETRY_NEVER_REAPPLY');
  assert.equal(HOST_CAS_CONTRACT.onReconnect,
    'READBACK_TX_AND_TOKEN_CLAIM_BEFORE_ANY_RETRY_NEVER_REAPPLY');
  assert.equal(HOST_CAS_CONTRACT.exactlyOnce,
    'ONE_TOKEN_ONE_TX_ONE_APPLICATION_GLOBALLY_ACROSS_ACCOUNTS');

  // Every NPC entry point carries the same re-verification contract.
  const ledger = mkLedger(300, 7);
  const results = [
    merchantTrade(ledger, { txId: 'tx_atomic_buy', itemId: 'hp_potion', quantity: 1, side: 'buy' },
      npcCtx('tx_atomic_buy', 'merchant', 7)),
    blacksmithService(ledger, { txId: 'tx_atomic_repair', action: 'repair' },
      npcCtx('tx_atomic_repair', 'blacksmith', 7)),
    innRest(ledger, 'tx_atomic_rest', innCtx('tx_atomic_rest', 7)),
  ];
  for (const result of results) {
    assert.equal(result.ok, true);
    assert.equal(result.applied, false);
    assert.equal(result.verified, false);
    const hv = result.hostCasCandidate.hostVerification;
    assert.equal(hv.required, true);
    assert.equal(hv.atomicClaim, HOST_CAS_CONTRACT.atomicClaim);
    assert.equal(hv.reverifyAtClaimTime, HOST_CAS_CONTRACT.reverifyAtClaimTime);
    assert.deepEqual([...hv.claimRecordRequiredFields], [...HOST_CAS_CONTRACT.claimRecordRequiredFields]);
    assert.equal(hv.onClaimConflict, HOST_CAS_CONTRACT.onClaimConflict);
    assert.equal(hv.onCasFailure, HOST_CAS_CONTRACT.onCasFailure);
    assert.equal(hv.onAckLoss, HOST_CAS_CONTRACT.onAckLoss);
    assert.equal(hv.onReconnect, HOST_CAS_CONTRACT.onReconnect);
    assert.equal(hv.exactlyOnce, HOST_CAS_CONTRACT.exactlyOnce);
    assert.equal(hv.tokenClaimKey, result.hostCasCandidate.tokenClaimKey);
    assert.equal(hv.applied, false);
    assert.equal(hv.verified, false);
  }
  // Same token under another account: identical claim key, so the host's
  // single global atomic claim is what blocks the second application.
  const ledgerB = createVillageLedgerState(
    { gold: 300, accountId: 'accB', characterId: 'charB', revision: 7 },
  );
  const restB = innRest(ledgerB, 'tx_atomic_rest_b', innCtx('tx_atomic_rest_b', 7, {
    accountId: 'accB', characterId: 'charB',
  }));
  assert.equal(restB.ok, true);
  assert.equal(restB.hostCasCandidate.tokenClaimKey, results[2].hostCasCandidate.tokenClaimKey);
  assert.equal(restB.applied, false);
  assert.equal(restB.verified, false);

  // Sibling omission sweep: deleting any hostContext field fails closed.
  const ctx = npcCtx('tx_omit', 'merchant', 7);
  for (const key of Object.keys(ctx)) {
    const incomplete = { ...ctx };
    delete incomplete[key];
    const result = merchantTrade(
      ledger, { txId: 'tx_omit', itemId: 'hp_potion', quantity: 1, side: 'buy' }, incomplete,
    );
    assert.equal(result.ok, false, `hostContext omits ${key}`);
    assert.equal(result.hostCasCandidate, null, `hostContext omits ${key}`);
    assert.equal(result.applied, false, `hostContext omits ${key}`);
    assert.equal(result.verified, false, `hostContext omits ${key}`);
  }
  assert.equal(NPC_MODULE_VERSION, '1.4.0');
});
