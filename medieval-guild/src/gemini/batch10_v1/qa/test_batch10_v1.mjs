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
  createBossPhaseState,
  updateBossHp,
  triggerBossPattern,
} from '../ai_endgame_boss_phases_v1.js';

import {
  getCanonicalRarity,
  evaluateEquippedSetsAndUniques,
} from '../ai_mythic_set_registry_v1.js';

import {
  MODULE_VERSION as NPC_MODULE_VERSION,
  MAX_INN_PROXIMITY_DISTANCE_M,
  createVillageLedgerState,
  merchantTrade,
  blacksmithService,
  innRest,
  serializeVillageLedger,
  deserializeVillageLedger,
} from '../ai_act1_npc_shop_inn_v1.js';

function innCtx(txId, overrides = {}) {
  return {
    alive: true,
    proximityToken: 'tok-inn-1',
    accountId: 'acc1',
    sceneId: 'hometown_inn',
    distanceM: 2,
    revision: 7,
    txId,
    ...overrides,
  };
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
  let s = createVillageLedgerState({ gold: 300 });
  const buy = merchantTrade(s, { txId: 'tx_b1', itemId: 'hp_potion', quantity: 2, side: 'buy' });
  assert.equal(buy.ok, true);
  assert.equal(buy.state.gold, 250);
  assert.equal(merchantTrade(buy.state, { txId: 'tx_b1', itemId: 'hp_potion', quantity: 2, side: 'buy' }).reason, 'DUPLICATE_TX_ID');

  const rep = blacksmithService(buy.state, { txId: 'tx_r1', action: 'repair' });
  assert.equal(rep.ok, true);
  assert.equal(rep.state.gearDurability, 100);

  const enh = blacksmithService(rep.state, { txId: 'tx_e1', action: 'enhance' });
  assert.equal(enh.ok, true);
  assert.equal(enh.state.gearEnhanceLevel, 1);

  const rest = innRest(enh.state, 'tx_i1', innCtx('tx_i1'));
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
  assert.equal(kill2.ok, false);
  assert.equal((kill2.guaranteedDrops || []).length, 0);
  assert.equal((kill2.candidateDrops || []).length, 0);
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
  const full = JSON.parse(JSON.stringify(createVillageLedgerState({ gold: 1000 })));
  full.inventory.hp_potion = 999999999;
  assert.equal(merchantTrade(full, { txId: 'tx_cap', itemId: 'hp_potion', quantity: 1, side: 'buy' }).ok, false);
  let toStringCalls = 0;
  const evilId = { toString() { toStringCalls += 1; return 'hp_potion'; } };
  assert.equal(merchantTrade(createVillageLedgerState({ gold: 1000 }), { txId: 'tx_evil', itemId: evilId, quantity: 1, side: 'buy' }).ok, false);
  assert.equal(toStringCalls, 0);
  const dead = JSON.parse(JSON.stringify(createVillageLedgerState({ gold: 1000 })));
  dead.hp = 0;
  assert.equal(innRest(dead, 'tx_dead', innCtx('tx_dead')).ok, false);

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
  assert.equal(BOSS_MODULE_VERSION, '1.2.0');
  assert.equal(NPC_MODULE_VERSION, '1.2.0');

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

  // saveRevision 2: SAME receipt, already issued in-process, zero candidate.
  const killSr2 = updateBossHp(mkBoss(2), { newHp: 0, timeMs: 1000, saveRevision: 2 });
  assert.equal(killSr2.ok, false);
  assert.equal(killSr2.reason, 'DROP_ALREADY_ISSUED');
  assert.equal(killSr2.dropCandidate.receiptId, killSr1.dropCandidate.receiptId);
  assert.equal(killSr2.candidateDrops.length, 0);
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
  const ledger = createVillageLedgerState({ gold: 300 });
  const buyReq = { txId: 'tx_cas_buy', itemId: 'hp_potion', quantity: 1, side: 'buy' };
  const buy1 = merchantTrade(ledger, buyReq);
  const buy2 = merchantTrade(ledger, buyReq);
  for (const buy of [buy1, buy2]) {
    assert.equal(buy.ok, true);
    assert.equal(buy.applied, false);
    assert.equal(buy.verified, false);
    assert.equal(buy.hostCasRequired, true);
    assert.equal(buy.stateIsCandidate, true);
    assert.equal(buy.hostCasCandidate.kind, 'merchant_trade');
    assert.equal(buy.hostCasCandidate.txId, 'tx_cas_buy');
    assert.equal(buy.hostCasCandidate.claim, 'INSERT_TX_IF_ABSENT_AND_CAS_EXPECTED_STATE');
    assert.deepEqual(buy.hostCasCandidate.expectedState, ledger);
    assert.deepEqual(buy.hostCasCandidate.nextState, buy.state);
    assert.equal(buy.hostCasCandidate.applied, false);
    assert.equal(buy.hostCasCandidate.verified, false);
  }
  assert.equal(buy1.hostCasCandidate.candidateId, buy2.hostCasCandidate.candidateId);
  // Applying the candidate once makes the replay fail the tx check.
  assert.equal(merchantTrade(buy1.state, buyReq).reason, 'DUPLICATE_TX_ID');
  const buyFail = merchantTrade(ledger, { txId: 'tx_cas_bad', itemId: 'hp_potion', quantity: 999, side: 'buy' });
  assert.equal(buyFail.ok, false);
  assert.equal(buyFail.applied, false);
  assert.equal(buyFail.verified, false);
  assert.equal(buyFail.hostCasCandidate, null);

  const repReq = { txId: 'tx_cas_repair', action: 'repair' };
  const rep1 = blacksmithService(ledger, repReq);
  const rep2 = blacksmithService(ledger, repReq);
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
  const repFail = blacksmithService(rep1.state, { txId: 'tx_cas_repair2', action: 'repair' });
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
  assert.equal(innRest(ledger, 'tx_inn_1', { alive: true }).reason, 'PROXIMITY_TOKEN_REQUIRED');
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', { accountId: '' })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', { sceneId: '' })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', { distanceM: MAX_INN_PROXIMITY_DISTANCE_M + 0.01 })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', { distanceM: -1 })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', { alive: false })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', { revision: -1 })).ok, false);
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_other')).reason, 'TX_BINDING_MISMATCH');
  assert.equal(innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1', { extra: 1 })).ok, false);
  let ctxGetterCalls = 0;
  const getterCtx = innCtx('tx_inn_1');
  Object.defineProperty(getterCtx, 'proximityToken', {
    enumerable: true,
    get() { ctxGetterCalls += 1; return 'tok'; },
  });
  assert.equal(innRest(ledger, 'tx_inn_1', getterCtx).ok, false);
  assert.equal(ctxGetterCalls, 0);

  const rest1 = innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1'));
  const rest2 = innRest(ledger, 'tx_inn_1', innCtx('tx_inn_1'));
  for (const rest of [rest1, rest2]) {
    assert.equal(rest.ok, true);
    assert.equal(rest.applied, false);
    assert.equal(rest.verified, false);
    assert.equal(rest.hostCasRequired, true);
    assert.deepEqual(rest.hostCasCandidate.tokenBinding, {
      accountId: 'acc1',
      sceneId: 'hometown_inn',
      distanceM: 2,
      alive: true,
      revision: 7,
      txId: 'tx_inn_1',
      proximityToken: 'tok-inn-1',
    });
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
