import assert from 'node:assert/strict';
import {
  ACT1_BOUNTIES, validateBounty, validateCatalog, getBounty, listBounties,
  receiptIdFor, expectedDefeatRecord, planAccept, planAbandon, planClaim,
  planClaimAll, planBoard, BOUNTY_LEDGER_CAP,
} from '../src/rpg/act1_bounty_board_v48.js';

let pass = 0;
function check(name, fn) { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); }

check('catalog is exactly 10 and valid', () => {
  assert.equal(ACT1_BOUNTIES.length, 10);
  assert.deepEqual(validateCatalog(), { ok: true, count: 10 });
});
check('finale is blood_lord with canonical boss record', () => {
  const last = ACT1_BOUNTIES[9];
  assert.equal(last.targetId, 'blood_lord');
  assert.equal(last.defeatRecord, 'boss_defeat:blood_lord');
  assert.equal(expectedDefeatRecord(last), 'boss_defeat:blood_lord');
  assert.equal(receiptIdFor(last.id), 'bounty:bounty_blood_lord');
  assert.equal(receiptIdFor('constructor'), null);
  assert.equal(getBounty('__proto__'), null);
});
check('list filters', () => {
  assert.equal(listBounties().length, 10);
  assert.equal(listBounties({ tier: 'legendary' }).length, 1);
  assert.equal(listBounties({ maxLevel: 5 }).length, 2);
  assert.equal(listBounties({ zoneId: 'abyss_altar' }).length, 3);
  assert.equal(listBounties({ tier: 'mythic' }), null);
});
check('spec tampering rejected', () => {
  const b = { ...ACT1_BOUNTIES[0] };
  assert.equal(validateBounty({ ...b, silver: 301 }).ok, false);
  assert.equal(validateBounty({ ...b, silver: 1e250 }).ok, false);
  assert.equal(validateBounty({ ...b, silver: Number.MAX_VALUE }).ok, false);
  assert.equal(validateBounty({ ...b, nameKo: 'Bandit 1' }).ok, false);
  assert.equal(validateBounty({ ...b, nameKo: 42 }).ok, false);
  assert.equal(validateBounty({ ...b, defeatRecord: 'boss_defeat:blood_lord' }).ok, false);
  assert.equal(validateBounty({ ...b, extra: 1 }).ok, false);
  const sparse = [...ACT1_BOUNTIES]; delete sparse[3];
  assert.equal(validateCatalog(sparse).ok, false);
  const dup = ACT1_BOUNTIES.map((x) => ({ ...x })); dup[1] = { ...dup[0] };
  assert.equal(validateCatalog(dup).ok, false);
});
check('throwing getter never executed', () => {
  let calls = 0;
  const evil = { ...ACT1_BOUNTIES[0] };
  Object.defineProperty(evil, 'silver', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(validateBounty(evil).ok, false);
  const evil2 = {};
  Object.defineProperty(evil2, 'bountyId', { enumerable: false, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planClaim(evil2).ok, false);
  assert.equal(calls, 0);
});
check('accept flow, level gate, cap, duplicate', () => {
  const a = planAccept({ bountyId: 'bounty_bandit_chief', level: 3, acceptedIds: [], receipts: [] });
  assert.equal(a.ok, true); assert.deepEqual(a.nextAcceptedIds, ['bounty_bandit_chief']);
  assert.equal(planAccept({ bountyId: 'bounty_bandit_chief', level: 2, acceptedIds: [], receipts: [] }).reason, 'level-gate');
  const dup = planAccept({ bountyId: 'bounty_bandit_chief', level: 3, acceptedIds: ['bounty_bandit_chief'], receipts: [] });
  assert.equal(dup.duplicate, true);
  const full = ['bounty_bandit_chief', 'bounty_wolf_alpha', 'bounty_grave_robber'];
  assert.equal(planAccept({ bountyId: 'bounty_blood_brute', level: 20, acceptedIds: full, receipts: [] }).reason, 'active-cap');
  assert.equal(planAccept({ bountyId: 'bounty_bandit_chief', level: 3, acceptedIds: [], receipts: ['bounty:bounty_bandit_chief'] }).reason, 'already-claimed');
  assert.equal(planAccept({ bountyId: 'constructor', level: 3, acceptedIds: [], receipts: [] }).ok, false);
});
check('abandon flow', () => {
  const r = planAbandon({ bountyId: 'bounty_bandit_chief', acceptedIds: ['bounty_bandit_chief'], receipts: [] });
  assert.equal(r.ok, true); assert.deepEqual(r.nextAcceptedIds, []);
  assert.equal(planAbandon({ bountyId: 'bounty_bandit_chief', acceptedIds: [], receipts: [] }).reason, 'not-accepted');
});
const baseClaim = {
  bountyId: 'bounty_bandit_chief', level: 5, acceptedIds: ['bounty_bandit_chief'],
  records: ['bounty_defeat:bounty_bandit_chief'], receipts: [], silver: 100, xp: 50,
};
check('claim pays once with fixed receipt and atomic spec', () => {
  const r = planClaim(baseClaim);
  assert.equal(r.ok, true); assert.equal(r.silver, 80); assert.equal(r.xp, 60);
  assert.equal(r.receiptId, 'bounty:bounty_bandit_chief');
  assert.equal(r.nextSilver, 180); assert.equal(r.nextXp, 110);
  assert.deepEqual(r.nextAcceptedIds, []);
  assert.equal(r.atomicSave.mustSaveTogether, true);
  assert.equal(r.grantsRecord, null);
});
check('reconnect retransmission is duplicate payout 0', () => {
  const r = planClaim({ ...baseClaim, acceptedIds: [], receipts: ['bounty:bounty_bandit_chief'], silver: 180, xp: 110 });
  assert.equal(r.ok, true); assert.equal(r.duplicate, true); assert.equal(r.silver, 0); assert.equal(r.nextSilver, 180);
});
check('no defeat record, no payout; record never minted', () => {
  const r = planClaim({ ...baseClaim, records: [] });
  assert.equal(r.ok, false); assert.equal(r.reason, 'defeat-record-missing');
  assert.equal(r.silver, 0); assert.equal(r.requiresRecord, 'bounty_defeat:bounty_bandit_chief');
  assert.equal(planClaim({ ...baseClaim, records: ['bounty_defeat:bounty_wolf_alpha'] }).ok, false);
  assert.equal(planClaim({ ...baseClaim, acceptedIds: [] }).reason, 'not-accepted');
});
check('boss bounty requires canonical record, alias rejected', () => {
  const boss = {
    bountyId: 'bounty_blood_lord', level: 16, acceptedIds: ['bounty_blood_lord'],
    records: ['boss_defeat:blood_lord'], receipts: [], silver: 0, xp: 0,
  };
  const r = planClaim(boss);
  assert.equal(r.ok, true); assert.equal(r.silver, 1200);
  assert.equal(planClaim({ ...boss, records: ['boss_defeat:azgorath'] }).ok, false);
  assert.equal(planClaim({ ...boss, records: ['bounty_defeat:bounty_blood_lord'] }).ok, false);
  assert.equal(planClaim({ ...boss, records: [] }).reason, 'defeat-record-missing');
});
check('shared ledger: foreign receipts ignored, forged own rejected', () => {
  const r = planClaim({ ...baseClaim, receipts: ['story:ch1', 'act3_snow_clear:x', 'tutorial:step1'] });
  assert.equal(r.ok, true); assert.equal(r.nextReceipts.length, 4);
  assert.equal(planClaim({ ...baseClaim, receipts: ['bounty:unknown'] }).ok, false);
  assert.equal(planClaim({ ...baseClaim, receipts: ['bounty:bounty_wolf_alpha', 'bounty:bounty_wolf_alpha'] }).ok, false);
  assert.equal(planClaim({ ...baseClaim, receiptId: 'bounty:evil' }).ok, false);
});
check('ledger capacity and safe-integer prechecks', () => {
  const full = Array.from({ length: BOUNTY_LEDGER_CAP }, (_, i) => `other:${i}`);
  const r = planClaim({ ...baseClaim, receipts: full });
  assert.equal(r.ok, false); assert.equal(r.reason, 'save-capacity'); assert.equal(r.silver, 0);
  const almost = Array.from({ length: BOUNTY_LEDGER_CAP - 1 }, (_, i) => `other:${i}`);
  assert.equal(planClaim({ ...baseClaim, receipts: almost }).ok, true);
  assert.equal(planClaim({ ...baseClaim, silver: Number.MAX_SAFE_INTEGER }).reason, 'save-capacity');
  assert.equal(planClaim({ ...baseClaim, silver: 1e250 }).ok, false);
  assert.equal(planClaim({ ...baseClaim, xp: -1 }).ok, false);
});
check('sparse / duplicate state rejected', () => {
  const sparse = ['bounty_bandit_chief']; sparse.length = 3;
  assert.equal(planClaim({ ...baseClaim, acceptedIds: sparse }).ok, false);
  assert.equal(planClaim({ ...baseClaim, acceptedIds: ['bounty_bandit_chief', 'bounty_bandit_chief'] }).ok, false);
  assert.equal(planClaim({ ...baseClaim, records: ['bounty_defeat:bounty_bandit_chief', 'bounty_defeat:bounty_bandit_chief'] }).ok, false);
});
check('claim all is all-or-nothing', () => {
  const input = {
    bountyIds: ['bounty_bandit_chief', 'bounty_wolf_alpha'], level: 6,
    acceptedIds: ['bounty_bandit_chief', 'bounty_wolf_alpha'],
    records: ['bounty_defeat:bounty_bandit_chief', 'bounty_defeat:bounty_wolf_alpha'],
    receipts: [], silver: 0, xp: 0,
  };
  const r = planClaimAll(input);
  assert.equal(r.ok, true); assert.equal(r.silver, 200); assert.equal(r.xp, 150);
  assert.deepEqual(r.nextAcceptedIds, []);
  const partial = planClaimAll({ ...input, records: ['bounty_defeat:bounty_bandit_chief'] });
  assert.equal(partial.ok, false); assert.equal(partial.silver, 0);
  assert.equal(planClaimAll({ ...input, bountyIds: ['bounty_bandit_chief', 'bounty_bandit_chief'] }).ok, false);
});
check('board statuses', () => {
  const r = planBoard({
    level: 5, acceptedIds: ['bounty_bandit_chief'],
    records: ['bounty_defeat:bounty_bandit_chief'], receipts: ['bounty:bounty_wolf_alpha'],
  });
  assert.equal(r.ok, true); assert.equal(r.entries.length, 10);
  assert.equal(r.entries[0].status, 'claimable');
  assert.equal(r.entries[1].status, 'claimed');
  assert.equal(r.entries[2].status, 'locked');
  const r2 = planBoard({ level: 20, acceptedIds: [], records: [], receipts: [] });
  assert.equal(r2.entries[9].status, 'available');
});

console.log(`\n${pass} pass, 0 fail`);
