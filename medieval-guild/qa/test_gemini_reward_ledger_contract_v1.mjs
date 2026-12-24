import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CONTRACT_META,
  RECOVERY_POLICY,
  LEDGER_SCHEMA_VERSION,
  ALLOWED_CURRENCIES,
  MAX_CURRENCY_AMOUNT,
  MAX_SNAPSHOT_JSON_LENGTH,
  FORBIDDEN_KEYS,
  fnv1aHex,
  createSeededRng,
  createRewardLedger,
  claimReward,
  getBalancesCopy,
  createSessionLedgerState,
  beginDungeonRun,
  recordBossDefeat,
  recordReturnToTown,
  reenterFloor,
  addLootItem,
  equipItem,
  unequipSlot,
  exportLedgerSnapshot,
  importLedgerSnapshot,
  auditLedgerConsistency,
} from '../src/dungeon/gemini_reward_ledger_contract_v1.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODULE_PATH = path.resolve(__dirname, '../src/dungeon/gemini_reward_ledger_contract_v1.mjs');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 1. Isolation & zero-dependency static check
test('module has 0 imports, 0 require, 0 Math.random', () => {
  const raw = fs.readFileSync(MODULE_PATH, 'utf8');
  const codeOnly = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  assert.equal(/\bimport\s+/.test(codeOnly), false, 'unexpected import statement');
  assert.equal(/\brequire\s*\(/.test(codeOnly), false, 'unexpected require call');
  assert.equal(/\bMath\.random\b/.test(codeOnly), false, 'unexpected Math.random usage');
  assert.equal(CONTRACT_META.imports, 0);
  assert.equal(CONTRACT_META.externalDeps, 0);
  assert.equal(CONTRACT_META.runtimeVerified, false);
  assert.equal(RECOVERY_POLICY.mode, 'fail_closed_reset');
  assert.equal(RECOVERY_POLICY.partialRecovery, false);
  assert.equal(RECOVERY_POLICY.legacySaveMigration, false);
  assert.equal(RECOVERY_POLICY.checksumAuthentication, false);
  assert.equal(CONTRACT_META.recoveryPolicy, 'fail_closed_reset_no_partial_recovery');
  assert.equal(CONTRACT_META.checksumRole, 'corruption_detection_not_authentication');
});

// 2. Basic unique claim & idempotent duplicate blocking
test('basic claimReward credits once and blocks exact duplicate', () => {
  const ledger = createRewardLedger();
  const r1 = claimReward(ledger, {
    act: 2,
    floor: 3,
    sourceType: 'boss_defeat',
    sourceId: 'harbor_warden',
    runId: 'run_1',
    amounts: { gold: 250, salt_shards: 5 },
    tick: 100,
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.status, 'claimed');
  assert.deepEqual(r1.balances, { gold: 250, salt_shards: 5, guild_tokens: 0 });

  // Same persistent boss in a DIFFERENT runId MUST still be blocked
  const r2 = claimReward(ledger, {
    act: 2,
    floor: 3,
    sourceType: 'boss_defeat',
    sourceId: 'harbor_warden',
    runId: 'run_2',
    amounts: { gold: 250, salt_shards: 5 },
    tick: 200,
  });
  assert.equal(r2.ok, false);
  assert.equal(r2.status, 'duplicate_blocked');
  assert.deepEqual(getBalancesCopy(ledger), { gold: 250, salt_shards: 5, guild_tokens: 0 });
  assert.equal(ledger.entryCount, 1);
});

// 3. Chest loot is scoped per runId (same chest across distinct runs is allowed, same run blocked)
test('non-persistent chest_loot scopes uniqueness per runId', () => {
  const ledger = createRewardLedger();
  const c1 = claimReward(ledger, {
    act: 2,
    floor: 1,
    sourceType: 'chest_loot',
    sourceId: 'chest_a',
    runId: 'run_1',
    amounts: { gold: 40 },
  });
  const c1Dup = claimReward(ledger, {
    act: 2,
    floor: 1,
    sourceType: 'chest_loot',
    sourceId: 'chest_a',
    runId: 'run_1',
    amounts: { gold: 40 },
  });
  const c2 = claimReward(ledger, {
    act: 2,
    floor: 1,
    sourceType: 'chest_loot',
    sourceId: 'chest_a',
    runId: 'run_2',
    amounts: { gold: 40 },
  });
  assert.equal(c1.ok, true);
  assert.equal(c1Dup.status, 'duplicate_blocked');
  assert.equal(c2.ok, true);
  assert.equal(getBalancesCopy(ledger).gold, 80);
});

// 4. Reject invalid numeric inputs & zero partial mutation
test('rejects NaN, Infinity, -Infinity, negative, float, unsafe int, zero-only', () => {
  const badValues = [NaN, Infinity, -Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, MAX_CURRENCY_AMOUNT + 1, '100', null, undefined];
  for (const val of badValues) {
    const ledger = createRewardLedger();
    const res = claimReward(ledger, {
      act: 2,
      floor: 1,
      sourceType: 'quest_clear',
      sourceId: 'q_01',
      amounts: { gold: val, salt_shards: 10 },
    });
    assert.equal(res.ok, false, `expected failure for gold=${String(val)}`);
    assert.equal(ledger.entryCount, 0);
    assert.deepEqual(getBalancesCopy(ledger), { gold: 0, salt_shards: 0, guild_tokens: 0 });
  }

  const ledger = createRewardLedger();
  const allZero = claimReward(ledger, {
    act: 2,
    floor: 1,
    sourceType: 'quest_clear',
    sourceId: 'q_zero',
    amounts: { gold: 0, salt_shards: 0 },
  });
  assert.equal(allZero.ok, false);
  assert.equal(allZero.reason, 'amounts_all_zero');
});

// 5. Prototype pollution & unsafe key rejection
test('blocks forbidden prototype keys and malformed IDs', () => {
  for (const badKey of FORBIDDEN_KEYS) {
    const ledger = createRewardLedger();
    const r1 = claimReward(ledger, {
      act: 2,
      floor: 1,
      sourceType: 'quest_clear',
      sourceId: badKey,
      amounts: { gold: 10 },
    });
    assert.equal(r1.ok, false);

    const amounts = Object.create(null);
    amounts[badKey] = 10;
    const r2 = claimReward(ledger, {
      act: 2,
      floor: 1,
      sourceType: 'quest_clear',
      sourceId: 'ok_id',
      amounts,
    });
    assert.equal(r2.ok, false);
  }

  const ledger = createRewardLedger();
  assert.equal(claimReward(ledger, { act: 2, floor: 1, sourceType: 'quest_clear', sourceId: '', amounts: { gold: 1 } }).ok, false);
  assert.equal(claimReward(ledger, { act: 2, floor: 1, sourceType: 'quest_clear', sourceId: '  pad ', amounts: { gold: 1 } }).ok, false);
  assert.equal(claimReward(ledger, { act: 2, floor: 1, sourceType: 'quest_clear', sourceId: 'a'.repeat(129), amounts: { gold: 1 } }).ok, false);
});

// 6. Single-read snapshot defends against mutating getter traps
test('reads mutating input getter once (no TOCTOU double-read)', () => {
  const ledger = createRewardLedger();
  let readCount = 0;
  const input = {
    act: 2,
    floor: 2,
    sourceType: 'floor_clear',
    sourceId: 'floor_2_clear',
    get amounts() {
      readCount += 1;
      return readCount === 1 ? { gold: 50 } : { gold: 999999 };
    },
  };
  const res = claimReward(ledger, input);
  assert.equal(res.ok, true);
  assert.equal(readCount, 1);
  assert.equal(getBalancesCopy(ledger).gold, 50);
});

// 7. Capacity limit enforced atomically
test('enforces maxEntries capacity limit without mutation', () => {
  const ledger = createRewardLedger({ maxEntries: 2 });
  assert.equal(claimReward(ledger, { act: 2, floor: 1, sourceType: 'quest_clear', sourceId: 'q1', amounts: { gold: 10 } }).ok, true);
  assert.equal(claimReward(ledger, { act: 2, floor: 1, sourceType: 'quest_clear', sourceId: 'q2', amounts: { gold: 20 } }).ok, true);
  const r3 = claimReward(ledger, { act: 2, floor: 1, sourceType: 'quest_clear', sourceId: 'q3', amounts: { gold: 30 } });
  assert.equal(r3.ok, false);
  assert.equal(r3.reason, 'ledger_capacity_exceeded');
  assert.equal(ledger.entryCount, 2);
  assert.equal(getBalancesCopy(ledger).gold, 30);
});

// 8. Return to town -> re-enter floor -> boss double-payout blocked & stale token rejected
test('return/re-entry preserves boss claim lock and rejects stale run tokens', () => {
  const session = createSessionLedgerState();
  const r1 = beginDungeonRun(session, { act: 2, floor: 4 });
  assert.equal(r1.ok, true);

  const b1 = recordBossDefeat(session, {
    runId: r1.run.runId,
    epoch: r1.run.epoch,
    bossId: 'salt_kraken',
    amounts: { gold: 500, guild_tokens: 3 },
  });
  assert.equal(b1.ok, true);

  // Loot & equip survive return/re-entry
  assert.equal(addLootItem(session, { itemUid: 'item_w1', templateId: 'harbor_blade', slot: 'weapon' }).ok, true);
  assert.equal(equipItem(session, 'item_w1').ok, true);

  const ret = recordReturnToTown(session, { runId: r1.run.runId, epoch: r1.run.epoch });
  assert.equal(ret.ok, true);

  // Wrong token or wrong floor rejected
  assert.equal(reenterFloor(session, { token: 'deadbeef', act: 2, floor: 4 }).ok, false);
  assert.equal(reenterFloor(session, { token: ret.returnToken.token, act: 2, floor: 5 }).ok, false);

  const r2 = reenterFloor(session, { token: ret.returnToken.token, act: 2, floor: 4 });
  assert.equal(r2.ok, true);

  // Stale run token rejected
  assert.equal(recordBossDefeat(session, {
    runId: r1.run.runId,
    epoch: r1.run.epoch,
    bossId: 'other_boss',
    amounts: { gold: 100 },
  }).reason, 'stale_run_token');

  // Re-defeating same boss after re-entry blocked
  const b2 = recordBossDefeat(session, {
    runId: r2.run.runId,
    epoch: r2.run.epoch,
    bossId: 'salt_kraken',
    amounts: { gold: 500, guild_tokens: 3 },
  });
  assert.equal(b2.ok, false);
  assert.equal(b2.status, 'already_defeated');
  assert.equal(session.ledger.balances.gold, 500);
  assert.equal(session.equipped.weapon, 'item_w1');

  const audit = auditLedgerConsistency(session);
  assert.equal(audit.ok, true);
});

// 9. Loot/equip/unequip conservation & no duplication
test('equip/unequip/replace keeps inventory bijection and rejects duplicate UIDs', () => {
  const session = createSessionLedgerState();
  assert.equal(addLootItem(session, { itemUid: 'w1', templateId: 'sword_t1', slot: 'weapon' }).ok, true);
  assert.equal(addLootItem(session, { itemUid: 'w1', templateId: 'sword_t1', slot: 'weapon' }).status, 'duplicate_blocked');
  assert.equal(addLootItem(session, { itemUid: 'w2', templateId: 'sword_t2', slot: 'weapon' }).ok, true);

  assert.equal(equipItem(session, 'w1').ok, true);
  assert.equal(equipItem(session, 'w1').status, 'noop_already_equipped');
  const swap = equipItem(session, 'w2');
  assert.equal(swap.ok, true);
  assert.equal(swap.replacedItemUid, 'w1');
  assert.equal(session.inventory.w1.equipped, false);
  assert.equal(session.inventory.w2.equipped, true);

  assert.equal(unequipSlot(session, 'weapon').itemUid, 'w2');
  assert.equal(unequipSlot(session, 'weapon').status, 'noop_empty_slot');
  assert.equal(auditLedgerConsistency(session).ok, true);
});

// 10. Save round-trip & post-reload duplicate blocking
test('save snapshot export/import round-trips exactly and blocks reload double-payout', () => {
  const session = createSessionLedgerState();
  const r = beginDungeonRun(session, { act: 2, floor: 5 });
  recordBossDefeat(session, {
    runId: r.run.runId,
    epoch: r.run.epoch,
    bossId: 'tide_monarch',
    amounts: { gold: 1000, salt_shards: 12 },
  });
  addLootItem(session, { itemUid: 'ring_a', templateId: 'coral_band', slot: 'ring_1' });
  equipItem(session, 'ring_a');

  const exp = exportLedgerSnapshot(session);
  assert.equal(exp.ok, true);

  const imp = importLedgerSnapshot(exp.json);
  assert.equal(imp.ok, true);
  assert.equal(imp.status, 'ok');
  assert.deepEqual(getBalancesCopy(imp.session.ledger), { gold: 1000, salt_shards: 12, guild_tokens: 0 });
  assert.equal(imp.session.equipped.ring_1, 'ring_a');

  // Attempt claiming same boss reward after reload
  const dupAfterReload = claimReward(imp.session.ledger, {
    act: 2,
    floor: 5,
    sourceType: 'boss_defeat',
    sourceId: 'tide_monarch',
    runId: 'run_reloaded',
    amounts: { gold: 1000 },
  });
  assert.equal(dupAfterReload.status, 'duplicate_blocked');
  assert.equal(auditLedgerConsistency(imp.session).ok, true);
});

// 11. Save corruption, tampering, version mismatch -> fail-closed reject (partial recovery removed)
test('rejects corrupted/tampered/version-mismatched saves fail-closed without any partial credit', () => {
  const session = createSessionLedgerState();
  claimReward(session.ledger, { act: 2, floor: 1, sourceType: 'quest_clear', sourceId: 'q_a', amounts: { gold: 100 } });
  const exp = exportLedgerSnapshot(session);

  // Truncated JSON
  assert.equal(importLedgerSnapshot('{"schemaVersion":1,"pay').status, 'rejected_corrupt');

  // Version mismatch
  const badVer = JSON.parse(exp.json);
  badVer.schemaVersion = LEDGER_SCHEMA_VERSION + 1;
  assert.equal(importLedgerSnapshot(badVer).reason, 'schema_version_mismatch');

  // Tampered balance (inflated gold) rejected in strict mode
  const tampered = JSON.parse(exp.json);
  tampered.payload.balances.gold = 999999;
  const tamperedRes = importLedgerSnapshot(tampered);
  assert.equal(tamperedRes.status, 'rejected_corrupt');
  assert.equal(tamperedRes.session, null);

  // DOT #8014125251 regression: after saving 100 gold, change only entry.amounts.gold=100000
  // while keeping the original checksum. Even with allowPartialRecovery:true the snapshot must
  // be rejected in full (no re-credit of the tampered entry, no partial session).
  const entryTamper = JSON.parse(exp.json);
  entryTamper.payload.entries[0].amounts.gold = 100000;
  const strictEntryTamper = importLedgerSnapshot(entryTamper);
  assert.equal(strictEntryTamper.ok, false);
  assert.equal(strictEntryTamper.status, 'rejected_corrupt');
  assert.equal(strictEntryTamper.reason, 'checksum_mismatch');
  assert.equal(strictEntryTamper.session, null);

  const partialTamper = importLedgerSnapshot(entryTamper, { allowPartialRecovery: true });
  assert.equal(partialTamper.ok, false);
  assert.equal(partialTamper.status, 'rejected_corrupt');
  assert.equal(partialTamper.reason, 'checksum_mismatch');
  assert.equal(partialTamper.session, null);
  assert.equal(partialTamper.partialRecoveryRequested, true);
  assert.equal(partialTamper.partialRecoveryHonored, false);

  // Duplicate / malformed entries (even with re-computed checksum) are rejected in full and
  // never quarantined into a partial credit.
  const dupEntry = JSON.parse(exp.json);
  dupEntry.payload.entries.push({ ...dupEntry.payload.entries[0] });
  dupEntry.checksum = fnv1aHex(dupEntry.payload);
  const dupRes = importLedgerSnapshot(dupEntry, { allowPartialRecovery: true });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.status, 'rejected_corrupt');
  assert.equal(dupRes.session, null);

  const badEntry = JSON.parse(exp.json);
  badEntry.payload.entries.push({ bad: true });
  badEntry.checksum = fnv1aHex(badEntry.payload);
  const badRes = importLedgerSnapshot(badEntry, { allowPartialRecovery: true });
  assert.equal(badRes.ok, false);
  assert.equal(badRes.status, 'rejected_corrupt');
  assert.equal(badRes.session, null);

  // A valid snapshot still imports strictly even if the caller passes allowPartialRecovery.
  const valid = importLedgerSnapshot(exp.json, { allowPartialRecovery: true });
  assert.equal(valid.ok, true);
  assert.equal(valid.status, 'ok');
  assert.equal(valid.partialRecoveryHonored, false);
  assert.equal(valid.session.ledger.balances.gold, 100);
  assert.equal(auditLedgerConsistency(valid.session).ok, true);
});

// 12. Deterministic seeded fuzz (1,000 actions) verifying conservation invariants
test('1,000-step deterministic Mulberry32 fuzz preserves all conservation invariants', () => {
  const rng = createSeededRng(20261224);
  const session = createSessionLedgerState();
  const bossPool = ['boss_a', 'boss_b', 'boss_c'];
  const slots = ['weapon', 'helm', 'armor', 'ring_1'];
  let itemSeq = 0;

  for (let step = 0; step < 1000; step += 1) {
    const roll = rng();
    if (roll < 0.20) {
      if (session.location === 'town') {
        beginDungeonRun(session, { act: 2, floor: 1 + Math.floor(rng() * 5) });
      } else {
        recordReturnToTown(session);
      }
    } else if (roll < 0.35 && session.location === 'town' && session.lastTownReturnToken) {
      reenterFloor(session, {
        token: session.lastTownReturnToken.token,
        act: session.lastTownReturnToken.act,
        floor: session.lastTownReturnToken.floor,
      });
    } else if (roll < 0.55 && session.location === 'dungeon' && session.activeRun) {
      const bossId = bossPool[Math.floor(rng() * bossPool.length)];
      recordBossDefeat(session, {
        runId: session.activeRun.runId,
        epoch: session.activeRun.epoch,
        bossId,
        amounts: { gold: 10 + Math.floor(rng() * 200), salt_shards: Math.floor(rng() * 5) },
      });
    } else if (roll < 0.72) {
      const currency = ALLOWED_CURRENCIES[Math.floor(rng() * ALLOWED_CURRENCIES.length)];
      const amt = rng() < 0.1 ? -5 : (1 + Math.floor(rng() * 50));
      claimReward(session.ledger, {
        act: 2,
        floor: 1 + Math.floor(rng() * 3),
        sourceType: rng() < 0.5 ? 'chest_loot' : 'quest_clear',
        sourceId: `src_${Math.floor(rng() * 8)}`,
        runId: session.activeRun ? session.activeRun.runId : 'town_run',
        amounts: { [currency]: amt },
      });
    } else if (roll < 0.85) {
      itemSeq += 1;
      addLootItem(session, {
        itemUid: `loot_${itemSeq}`,
        templateId: `tpl_${Math.floor(rng() * 6)}`,
        slot: slots[Math.floor(rng() * slots.length)],
      });
    } else if (roll < 0.94 && itemSeq > 0) {
      equipItem(session, `loot_${1 + Math.floor(rng() * itemSeq)}`);
    } else {
      unequipSlot(session, slots[Math.floor(rng() * slots.length)]);
    }

    if (step % 100 === 99) {
      const audit = auditLedgerConsistency(session);
      assert.equal(audit.ok, true, `invariant failure at step ${step}: ${audit.errors.join(', ')}`);
    }
  }

  const finalAudit = auditLedgerConsistency(session);
  assert.equal(finalAudit.ok, true, finalAudit.errors.join(', '));

  // Idempotent snapshot round-trip at end of fuzz
  const exp = exportLedgerSnapshot(session);
  assert.equal(exp.ok, true);
  const imp = importLedgerSnapshot(exp.json);
  assert.equal(imp.ok, true);
  assert.deepEqual(getBalancesCopy(imp.session.ledger), getBalancesCopy(session.ledger));
  assert.equal(auditLedgerConsistency(imp.session).ok, true);
});

// 13. Re-hashed snapshot metadata boundaries: run/epoch/act/floor/location/token/locks
// (FNV is not authentication, so every field is still validated after a valid checksum)
test('re-hashed snapshots with out-of-bound run/epoch/act/floor/location or forged locks are rejected', () => {
  const withRehash = (obj) => {
    obj.checksum = fnv1aHex(obj.payload);
    return obj;
  };
  const mkActiveDungeon = () => {
    const s = createSessionLedgerState();
    beginDungeonRun(s, { act: 2, floor: 3 });
    return JSON.parse(exportLedgerSnapshot(s).json);
  };

  // DOT #8014125251: recomputed checksum with activeRun.floor=999999 and arbitrary runId
  const r1 = mkActiveDungeon();
  r1.payload.activeRun.floor = 999999;
  assert.equal(importLedgerSnapshot(withRehash(r1)).reason, 'activeRun_floor_exceeds_max');

  const r2 = mkActiveDungeon();
  r2.payload.activeRun.runId = 'arbitrary_run_id';
  assert.equal(importLedgerSnapshot(withRehash(r2)).status, 'rejected_corrupt');

  const r3 = mkActiveDungeon();
  r3.payload.activeRun.act = 999;
  assert.equal(importLedgerSnapshot(withRehash(r3)).status, 'rejected_corrupt');

  const r4 = mkActiveDungeon();
  r4.payload.activeRun.act = 0;
  assert.equal(importLedgerSnapshot(withRehash(r4)).status, 'rejected_corrupt');

  const r5 = mkActiveDungeon();
  r5.payload.activeRun.epoch = 999;
  assert.equal(importLedgerSnapshot(withRehash(r5)).reason, 'active_run_epoch_mismatch');

  const r6 = mkActiveDungeon();
  r6.payload.location = 'limbo';
  assert.equal(importLedgerSnapshot(withRehash(r6)).reason, 'location_invalid');

  const r7 = mkActiveDungeon();
  r7.payload.location = 'town'; // town but activeRun still present
  assert.equal(importLedgerSnapshot(withRehash(r7)).reason, 'town_with_active_run');

  const r8 = mkActiveDungeon();
  r8.payload.activeRun = null; // dungeon without activeRun
  assert.equal(importLedgerSnapshot(withRehash(r8)).reason, 'dungeon_without_active_run');

  // Forged progression locks without a matching ledger receipt
  const sTown = createSessionLedgerState();
  claimReward(sTown.ledger, { act: 2, floor: 1, sourceType: 'quest_clear', sourceId: 'q_a', amounts: { gold: 100 } });
  const f1 = JSON.parse(exportLedgerSnapshot(sTown).json);
  f1.payload.defeatedBosses.push('a2|f3|forged_boss');
  assert.equal(importLedgerSnapshot(withRehash(f1)).reason, 'defeated_boss_without_receipt_0');

  const f2 = JSON.parse(exportLedgerSnapshot(sTown).json);
  f2.payload.clearedFloors.push('a2|f3');
  assert.equal(importLedgerSnapshot(withRehash(f2)).reason, 'cleared_floor_without_receipt_0');

  const f3 = JSON.parse(exportLedgerSnapshot(sTown).json);
  f3.payload.defeatedBosses.push('__proto__');
  assert.equal(importLedgerSnapshot(withRehash(f3)).status, 'rejected_corrupt');

  // Return token: valid round-trip works, altered token hash/floor is rejected
  const sRet = createSessionLedgerState();
  const run = beginDungeonRun(sRet, { act: 2, floor: 4 });
  recordBossDefeat(sRet, { runId: run.run.runId, epoch: run.run.epoch, bossId: 'salt_kraken', amounts: { gold: 50 } });
  recordReturnToTown(sRet, { runId: run.run.runId, epoch: run.run.epoch });
  const retExp = exportLedgerSnapshot(sRet);
  const retOk = importLedgerSnapshot(retExp.json);
  assert.equal(retOk.ok, true);
  assert.equal(retOk.session.lastTownReturnToken.fromRunId, run.run.runId);

  const retBad = JSON.parse(retExp.json);
  retBad.payload.lastTownReturnToken.token = '00000000';
  assert.equal(importLedgerSnapshot(withRehash(retBad)).reason, 'return_token_checksum_mismatch');

  const retBadFloor = JSON.parse(retExp.json);
  retBadFloor.payload.lastTownReturnToken.floor = 9999;
  assert.equal(importLedgerSnapshot(withRehash(retBadFloor)).status, 'rejected_corrupt');

  // Re-entered run round-trips with previousRunId; forged previousRunId rejected
  const re = reenterFloor(sRet, {
    token: retOk.session.lastTownReturnToken.token,
    act: 2,
    floor: 4,
  });
  assert.equal(re.ok, true);
  const reExp = exportLedgerSnapshot(sRet);
  const reOk = importLedgerSnapshot(reExp.json);
  assert.equal(reOk.ok, true);
  assert.equal(reOk.session.activeRun.status, 'reentered');
  assert.equal(reOk.session.activeRun.previousRunId, run.run.runId);

  const reBad = JSON.parse(reExp.json);
  reBad.payload.activeRun.previousRunId = 'run_9_e9';
  assert.equal(importLedgerSnapshot(withRehash(reBad)).reason, 'active_run_previous_mismatch');

  // Unknown payload key rejected
  const extra = JSON.parse(exportLedgerSnapshot(sTown).json);
  extra.payload.hiddenBonus = 999999;
  assert.equal(importLedgerSnapshot(withRehash(extra)).reason, 'payload_unknown_key');

  // Equipped slot mismatch rejected
  const sEq = createSessionLedgerState();
  addLootItem(sEq, { itemUid: 'h1', templateId: 'helm_t1', slot: 'helm' });
  const eqBad = JSON.parse(exportLedgerSnapshot(sEq).json);
  eqBad.payload.equipped = { weapon: 'h1' };
  eqBad.payload.inventory[0].equipped = true;
  assert.equal(importLedgerSnapshot(withRehash(eqBad)).reason, 'equip_slot_mismatch_weapon');
});

// 14. Cyclic, over-deep, oversized, accessor and prototype-key snapshots reject without throwing
test('rejects cyclic/over-deep/oversized/accessor/prototype-key snapshot inputs without throwing', () => {
  const base = JSON.parse(exportLedgerSnapshot(createSessionLedgerState()).json);

  // Cyclic payload object (previously RangeError: Maximum call stack size exceeded)
  const cyclic = { schemaVersion: 1, checksum: '00000000', payload: { ...base.payload } };
  cyclic.payload.self = cyclic.payload;
  let cycRes;
  assert.doesNotThrow(() => { cycRes = importLedgerSnapshot(cyclic); });
  assert.equal(cycRes.ok, false);
  assert.equal(cycRes.status, 'rejected_corrupt');
  assert.equal(cycRes.reason, 'snapshot_cyclic');
  assert.equal(cycRes.session, null);

  // Cyclic top-level input
  const topCyclic = { schemaVersion: 1, checksum: '00000000', payload: base.payload };
  topCyclic.loop = topCyclic;
  assert.equal(importLedgerSnapshot(topCyclic).status, 'rejected_corrupt');

  // Over-deep payload (depth > MAX_SNAPSHOT_DEPTH)
  let deep = { v: 1 };
  for (let i = 0; i < 60; i += 1) deep = { n: deep };
  const deepSnap = { schemaVersion: 1, checksum: '00000000', payload: { ...base.payload, extraDeep: deep } };
  assert.equal(importLedgerSnapshot(deepSnap).reason, 'snapshot_too_deep');

  // Oversized JSON string rejected before parsing
  const huge = '{"schemaVersion":1,"checksum":"00000000","payload":{}}' + ' '.repeat(MAX_SNAPSHOT_JSON_LENGTH + 1);
  const hugeRes = importLedgerSnapshot(huge);
  assert.equal(hugeRes.ok, false);
  assert.equal(hugeRes.reason, 'snapshot_json_too_large');

  // Accessor property is rejected via descriptor read without invoking the getter
  const acc = JSON.parse(exportLedgerSnapshot(createSessionLedgerState()).json);
  let getterCalls = 0;
  Object.defineProperty(acc.payload, 'location', {
    enumerable: true,
    get() { getterCalls += 1; return 'town'; },
  });
  const accRes = importLedgerSnapshot(acc);
  assert.equal(accRes.ok, false);
  assert.equal(accRes.reason, 'snapshot_accessor_property');
  assert.equal(getterCalls, 0);

  // __proto__ key from JSON.parse (own enumerable data property) is rejected as forbidden
  const protoSnap = '{"schemaVersion":1,"checksum":"00000000","payload":{"schemaVersion":1,"__proto__":{"polluted":true}}}';
  assert.equal(importLedgerSnapshot(protoSnap).status, 'rejected_corrupt');

  // Non-plain class instance rejected
  class Weird { constructor() { this.schemaVersion = 1; } }
  assert.equal(importLedgerSnapshot(new Weird()).status, 'rejected_corrupt');

  // Non-finite numbers rejected
  const nanSnap = JSON.parse(exportLedgerSnapshot(createSessionLedgerState()).json);
  nanSnap.payload.balances.gold = NaN;
  assert.equal(importLedgerSnapshot(nanSnap).status, 'rejected_corrupt');
});

console.log(`ALL_PASS gemini_reward_ledger_contract_v1 tests=${passed}`);
