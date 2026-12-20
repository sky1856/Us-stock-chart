// BBB4 QA · act1_dungeon_gimmicks_v48 (node medieval-guild/qa/test_act1_dungeon_gimmicks_v48.js)
import {
  GIMMICKS, LAYERS, KINDS, validateGimmick, validateCatalog,
  getGimmick, listGimmicks, planReveal, planTriggerTrap, planDisarm, planActivate,
} from '../src/dungeon/act1_dungeon_gimmicks_v48.js';

let pass = 0; let failCount = 0;
const check = (name, cond) => {
  if (cond) { pass += 1; } else { failCount += 1; console.log(`FAIL: ${name}`); }
};
const clone = (o) => JSON.parse(JSON.stringify(o));

// 카탈로그 기본
check('catalog ok', validateCatalog().ok === true);
check('catalog count 24', GIMMICKS.length === 24);
for (const layer of LAYERS) {
  for (const kind of KINDS) {
    check(`coverage ${layer}/${kind}>=2`, listGimmicks({ layer, kind }).length >= 2);
  }
}
check('list all', listGimmicks().length === 24);
check('list bad layer empty', listGimmicks({ layer: 'constructor' }).length === 0);
check('list bad key empty', listGimmicks({ foo: 1 }).length === 0);
check('get unknown null', getGimmick('nope_nope') === null);
check('get prototype null', getGimmick('constructor') === null);
check('boss layer floors', GIMMICKS.filter((g) => g.layer === 'abyss_altar').every((g) => g.floor === 5));
check('mobile<=desktop particles', GIMMICKS.every((g) => g.particlesMobile <= g.particlesDesktop));

// validateGimmick 반례
const base = clone(GIMMICKS[0]);
check('valid entry', validateGimmick(base).ok === true);
check('huge dc rejected', validateGimmick({ ...base, dc: 1e250 }).ok === false);
check('MAX_VALUE reward rejected', validateGimmick({ ...base, rewardSilver: Number.MAX_VALUE }).ok === false);
check('floor layer mismatch', validateGimmick({ ...base, floor: 5 }).ok === false);
check('trigger kind mismatch', validateGimmick({ ...base, trigger: 'step' }).ok === false);
check('effect kind mismatch', validateGimmick({ ...base, effectId: 'poison' }).ok === false);
check('english name rejected', validateGimmick({ ...base, nameKo: 'Secret Room' }).ok === false);
check('numeric name rejected', validateGimmick({ ...base, nameKo: '12345' }).ok === false);
check('extra key rejected', validateGimmick({ ...base, extra: 1 }).ok === false);
check('missing key rejected', (() => { const c = clone(base); delete c.dc; return validateGimmick(c).ok === false; })());
check('self prerequisite rejected', validateGimmick({ ...base, prerequisiteId: base.id }).ok === false);
check('mobile>desktop rejected', validateGimmick({ ...base, particlesMobile: 999 }).ok === false);
const trap = clone(GIMMICKS.find((g) => g.kind === 'trap'));
check('trap no telegraph rejected', validateGimmick({ ...trap, telegraphMs: 0 }).ok === false);
check('trap damage over cap rejected', validateGimmick({ ...trap, damagePct: 99 }).ok === false);
check('non-trap damage rejected', validateGimmick({ ...base, damagePct: 5 }).ok === false);

// 던지는 getter 미실행
let getterCalls = 0;
const evil = clone(base);
Object.defineProperty(evil, 'dc', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('throwing getter rejected', validateGimmick(evil).ok === false);
check('getter not executed', getterCalls === 0);
const evilPlan = { gimmickId: 'cat_secret_ossuary', perception: 20, claimedReceiptIds: [] };
Object.defineProperty(evilPlan, 'receiptId', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('plan getter rejected', planReveal(evilPlan).ok === false);
check('plan getter not executed', getterCalls === 0);

// sparse / 중복 카탈로그
const sparse = clone(GIMMICKS); delete sparse[3];
check('sparse catalog rejected', validateCatalog(sparse).ok === false);
const dup = clone(GIMMICKS); dup[1] = clone(dup[0]);
check('duplicate id rejected', validateCatalog(dup).ok === false);
const badPre = clone(GIMMICKS);
badPre.find((g) => g.id === 'cat_mech_rune').prerequisiteId = 'abyss_mech_offering';
check('later-layer prerequisite rejected', validateCatalog(badPre).ok === false);

// planReveal
const reveal = planReveal({ gimmickId: 'cat_secret_ossuary', perception: 10, receiptId: 'rcpt_a1', claimedReceiptIds: [] });
check('reveal ok', reveal.ok && reveal.revealed && reveal.rewardSilver === 40 && reveal.rewardItemId === 'old_silver_coin');
check('reveal atomic spec', Array.isArray(reveal.saveAtomically) && reveal.receiptId === 'rcpt_a1');
const revealLow = planReveal({ gimmickId: 'cat_secret_ossuary', perception: 9, receiptId: 'rcpt_a2', claimedReceiptIds: [] });
check('reveal dc not met no reward', revealLow.ok && !revealLow.revealed && revealLow.rewardSilver === 0);
const revealDup = planReveal({ gimmickId: 'cat_secret_ossuary', perception: 20, receiptId: 'rcpt_a1', claimedReceiptIds: ['rcpt_a1'] });
check('reveal duplicate zero', revealDup.ok && revealDup.duplicate && revealDup.rewardSilver === 0);
check('reveal kind mismatch', planReveal({ gimmickId: 'cat_trap_darts', perception: 20, receiptId: 'rcpt_a3', claimedReceiptIds: [] }).ok === false);
check('reveal huge perception rejected', planReveal({ gimmickId: 'cat_secret_ossuary', perception: 1e250, receiptId: 'rcpt_a4', claimedReceiptIds: [] }).ok === false);
check('reveal forged claimed rejected', planReveal({ gimmickId: 'cat_secret_ossuary', perception: 20, receiptId: 'rcpt_a5', claimedReceiptIds: ['rcpt_a5', 'rcpt_a5'] }).ok === false);

// planTriggerTrap
const trig = planTriggerTrap({ gimmickId: 'blood_trap_blades', receiptId: 'rcpt_b1', claimedReceiptIds: [] });
check('trap trigger damage/effect', trig.ok && trig.triggered && trig.damagePct === 15 && trig.effectId === 'bleed' && trig.telegraphMs === 700);
const trigDup = planTriggerTrap({ gimmickId: 'blood_trap_blades', receiptId: 'rcpt_b1', claimedReceiptIds: ['rcpt_b1'] });
check('trap duplicate no damage', trigDup.ok && !trigDup.triggered && trigDup.damagePct === 0);

// planDisarm
const disarmRogue = planDisarm({ gimmickId: 'cat_trap_darts', classId: 'rogue', skillValue: 8, receiptId: 'rcpt_c1', claimedReceiptIds: [] });
check('rogue bonus disarm', disarmRogue.ok && disarmRogue.disarmed && disarmRogue.effective === 11);
const disarmFail = planDisarm({ gimmickId: 'cat_trap_darts', classId: 'warrior', skillValue: 8, receiptId: 'rcpt_c2', claimedReceiptIds: [] });
check('disarm fail triggers damage', disarmFail.ok && !disarmFail.disarmed && disarmFail.damagePct === 8);
check('archer alias rejected', planDisarm({ gimmickId: 'cat_trap_darts', classId: 'archer', skillValue: 20, receiptId: 'rcpt_c3', claimedReceiptIds: [] }).ok === false);
check('paladin rejected', planDisarm({ gimmickId: 'cat_trap_darts', classId: 'paladin', skillValue: 20, receiptId: 'rcpt_c4', claimedReceiptIds: [] }).ok === false);

// planActivate
const actBlocked = planActivate({ gimmickId: 'cat_mech_rune', solvedIds: [], itemIds: ['catacomb_rune_key'], receiptId: 'rcpt_d1', claimedReceiptIds: [] });
check('activate prerequisite blocked', actBlocked.ok && !actBlocked.activated && actBlocked.reason === 'prerequisite_missing');
const actNoItem = planActivate({ gimmickId: 'cat_mech_rune', solvedIds: ['cat_mech_gate'], itemIds: [], receiptId: 'rcpt_d2', claimedReceiptIds: [] });
check('activate item blocked', actNoItem.ok && !actNoItem.activated && actNoItem.reason === 'required_item_missing');
const actOk = planActivate({ gimmickId: 'cat_mech_rune', solvedIds: ['cat_mech_gate'], itemIds: ['catacomb_rune_key'], receiptId: 'rcpt_d3', claimedReceiptIds: [] });
check('activate ok reward', actOk.ok && actOk.activated && actOk.effectId === 'unlock_door' && actOk.rewardSilver === 80);
const actDup = planActivate({ gimmickId: 'cat_mech_rune', solvedIds: ['cat_mech_gate'], itemIds: ['catacomb_rune_key'], receiptId: 'rcpt_d3', claimedReceiptIds: ['rcpt_d3'] });
check('activate duplicate zero', actDup.ok && actDup.duplicate && actDup.rewardSilver === 0);
check('activate forged solved rejected', planActivate({ gimmickId: 'cat_mech_rune', solvedIds: ['constructor'], itemIds: [], receiptId: 'rcpt_d4', claimedReceiptIds: [] }).ok === false);
const elite = planActivate({ gimmickId: 'abyss_mech_elite_gate', solvedIds: ['abyss_mech_offering'], itemIds: [], receiptId: 'rcpt_d5', claimedReceiptIds: [] });
check('elite gate spawn', elite.ok && elite.activated && elite.effectId === 'spawn_elite');

console.log(`BBB4 QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
