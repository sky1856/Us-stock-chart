import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  HEIRLOOM_TIERS,
  EXISTING_APPLIED_BONUSES,
  BALANCE_PROPOSAL_ATTACK_BONUSES,
  getHeirloomTierSpec,
  evaluateHeirloomUpgrade,
} from '../modules/ai_heirloom_5tier_balance_v1.js';

const receipt = () => ({ id: 'receipt-1', kind: 'heirloom_upgrade' });

test('v1.2.0 canonical levels, costs, materials; existing bonus split from proposal', () => {
  assert.equal(VERSION, '1.2.0');
  assert.deepEqual(HEIRLOOM_TIERS.map((t) => t.reqLevel), [1, 12, 24, 36, 45]);
  assert.deepEqual(HEIRLOOM_TIERS.map((t) => t.forgeCostGold), [0, 150, 600, 2000, 5000]);
  assert.deepEqual([...EXISTING_APPLIED_BONUSES], [0, 8, 22, 46, 84]);
  assert.deepEqual([...BALANCE_PROPOSAL_ATTACK_BONUSES], [18, 64, 145, 235, 340]);

  const mats = HEIRLOOM_TIERS.map((t) => t.materials.map((m) => [m.name, m.qty]));
  assert.deepEqual(mats, [
    [],
    [['철조각', 8], ['가죽', 4]],
    [['강철주괴', 10], ['푸른보석', 3]],
    [['성광석', 8], ['장교토큰', 2]],
    [['불멸의잔불', 1], ['유물조각', 3]],
  ]);

  for (const spec of HEIRLOOM_TIERS) {
    // appliedBonus is the existing bonus only — never existing + proposal.
    assert.equal(spec.appliedBonus, EXISTING_APPLIED_BONUSES[spec.tier - 1]);
    assert.equal(spec.balanceProposal.attackBonus, BALANCE_PROPOSAL_ATTACK_BONUSES[spec.tier - 1]);
    assert.equal(spec.balanceProposal.verified, false);
    assert.equal(spec.balanceProposal.applied, false);
    assert.notEqual(spec.appliedBonus, spec.existingBonus + spec.balanceProposal.attackBonus);
  }

  const t5 = getHeirloomTierSpec({ tier: 5, heroLevel: 45 });
  assert.equal(t5.ok, true);
  assert.equal(t5.appliedBonus, 84);
  assert.equal(t5.balanceProposal.attackBonus, 340);
  assert.equal(t5.spec.auraActive, true);
  assert.equal(t5.spec.bossPurifyReady, true);
  assert.equal(t5.failureRatePct, 0);
  assert.equal(t5.destroyRatePct, 0);
  assert.equal(getHeirloomTierSpec({ tier: 6, heroLevel: 45 }).reason, 'INVALID_TIER');
});

test('DOT counterexamples: omitted heroLevel never meets requirement; tier4 needs Lv36 not Lv35', () => {
  const t5Omitted = getHeirloomTierSpec({ tier: 5 });
  assert.equal(t5Omitted.ok, true);
  assert.equal(t5Omitted.heroLevel, null);
  assert.equal(t5Omitted.levelRequirementMet, false);

  assert.equal(getHeirloomTierSpec({ tier: 1 }).levelRequirementMet, false);
  assert.equal(getHeirloomTierSpec({ tier: 4, heroLevel: 35 }).levelRequirementMet, false);
  assert.equal(getHeirloomTierSpec({ tier: 4, heroLevel: 36 }).levelRequirementMet, true);
  assert.equal(getHeirloomTierSpec({ tier: 5, heroLevel: 44 }).levelRequirementMet, false);
  assert.equal(getHeirloomTierSpec({ tier: 5, heroLevel: 45 }).levelRequirementMet, true);
  assert.equal(getHeirloomTierSpec({ tier: 2, heroLevel: 0 }).ok, false);
  assert.equal(getHeirloomTierSpec({ tier: 2, heroLevel: 12.5 }).reason, 'INVALID_HERO_LEVEL');
});

test('classId, when supplied, only allows warrior/mage/rogue/ranger', () => {
  for (const classId of ['warrior', 'mage', 'rogue', 'ranger']) {
    assert.equal(getHeirloomTierSpec({ tier: 1, heroLevel: 1, classId }).ok, true);
  }
  for (const classId of ['paladin', 'WARRIOR', '', 1, {}]) {
    assert.equal(getHeirloomTierSpec({ tier: 1, heroLevel: 1, classId }).reason, 'INVALID_CLASS_ID');
  }
  assert.equal(
    evaluateHeirloomUpgrade({
      currentTier: 1, heroLevel: 12, gold: 150, classId: 'necromancer',
      materials: { iron_fragment: 8, leather: 4 }, hostReceipt: receipt(),
    }).reason,
    'INVALID_CLASS_ID',
  );
});

test('evaluateHeirloomUpgrade: exact tier1->2 requirements pass, proposal not double-counted', () => {
  const r = evaluateHeirloomUpgrade({
    currentTier: 1,
    targetTier: 2,
    heroLevel: 12,
    gold: 150,
    classId: 'warrior',
    materials: { '철조각': 8, '가죽': 4 },
    hostReceipt: receipt(),
  });
  assert.equal(r.ok, true);
  assert.equal(r.eligible, true);
  assert.equal(r.currentTier, 1);
  assert.equal(r.targetTier, 2);
  assert.equal(r.requiredLevel, 12);
  assert.equal(r.forgeCostGold, 150);
  assert.equal(r.previousAppliedBonus, 0);
  assert.equal(r.appliedBonus, 8); // existing bonus only, not 8 + 64
  assert.equal(r.appliedBonusDelta, 8);
  assert.equal(r.balanceProposal.attackBonus, 64);
  assert.equal(r.balanceProposal.verified, false);
  assert.equal(r.balanceProposal.applied, false);
  assert.deepEqual(r.hostReceipt, { id: 'receipt-1', kind: 'heirloom_upgrade' });

  // targetTier may be omitted (defaults to currentTier + 1); surplus also passes.
  const surplus = evaluateHeirloomUpgrade({
    currentTier: 4, heroLevel: 50, gold: 99999,
    materials: [{ id: 'immortal_ember', qty: 2 }, { id: '유물조각', qty: 9 }],
    hostReceipt: receipt(),
  });
  assert.equal(surplus.ok, true);
  assert.equal(surplus.targetTier, 5);
  assert.equal(surplus.appliedBonus, 84);
  assert.equal(surplus.appliedBonusDelta, 84 - 46);
});

test('evaluateHeirloomUpgrade: only currentTier -> currentTier+1', () => {
  const base = { heroLevel: 45, gold: 99999, materials: {}, hostReceipt: receipt() };
  assert.equal(evaluateHeirloomUpgrade({ ...base, currentTier: 1, targetTier: 3 }).reason, 'TIER_SKIP_FORBIDDEN');
  assert.equal(evaluateHeirloomUpgrade({ ...base, currentTier: 2, targetTier: 2 }).reason, 'TIER_SKIP_FORBIDDEN');
  assert.equal(evaluateHeirloomUpgrade({ ...base, currentTier: 3, targetTier: 2 }).reason, 'TIER_SKIP_FORBIDDEN');
  assert.equal(evaluateHeirloomUpgrade({ ...base, currentTier: 5 }).reason, 'MAX_TIER');
  assert.equal(evaluateHeirloomUpgrade({ ...base, currentTier: 0 }).reason, 'INVALID_CURRENT_TIER');
  assert.equal(evaluateHeirloomUpgrade({ ...base }).reason, 'INVALID_CURRENT_TIER');
});

test('evaluateHeirloomUpgrade: level/gold/materials must actually be met', () => {
  const okInput = {
    currentTier: 3, heroLevel: 36, gold: 2000,
    materials: { holy_light_ore: 8, officer_token: 2 }, hostReceipt: receipt(),
  };
  assert.equal(evaluateHeirloomUpgrade(okInput).ok, true);

  // Tier4 is Lv36 canonically: Lv35 must not pass.
  const lv35 = evaluateHeirloomUpgrade({ ...okInput, heroLevel: 35 });
  assert.equal(lv35.ok, false);
  assert.equal(lv35.reason, 'LEVEL_REQUIREMENT_NOT_MET');
  assert.equal(lv35.levelRequirementMet, false);

  const omitted = { ...okInput };
  delete omitted.heroLevel;
  assert.equal(evaluateHeirloomUpgrade(omitted).reason, 'LEVEL_REQUIREMENT_NOT_MET');
  assert.equal(evaluateHeirloomUpgrade(omitted).levelRequirementMet, false);

  const poor = evaluateHeirloomUpgrade({ ...okInput, gold: 1999 });
  assert.equal(poor.reason, 'INSUFFICIENT_GOLD');
  assert.equal(poor.goldDeficit, 1);
  assert.equal(evaluateHeirloomUpgrade({ ...okInput, gold: -1 }).reason, 'INVALID_GOLD');

  const short = evaluateHeirloomUpgrade({
    ...okInput, materials: { holy_light_ore: 7, officer_token: 2 },
  });
  assert.equal(short.reason, 'INSUFFICIENT_MATERIALS');
  assert.deepEqual(short.materialDeficits, [
    { id: 'holy_light_ore', name: '성광석', requiredQty: 8, ownedQty: 7, deficitQty: 1 },
  ]);
  assert.equal(evaluateHeirloomUpgrade({ ...okInput, materials: undefined }).reason, 'INSUFFICIENT_MATERIALS');
  assert.equal(
    evaluateHeirloomUpgrade({ ...okInput, materials: { holy_light_ore: '8', officer_token: 2 } }).reason,
    'INVALID_MATERIALS',
  );
});

test('evaluateHeirloomUpgrade: hostReceipt {id, kind:"heirloom_upgrade"} is mandatory', () => {
  const base = {
    currentTier: 1, heroLevel: 12, gold: 150,
    materials: { iron_fragment: 8, leather: 4 },
  };
  assert.equal(evaluateHeirloomUpgrade(base).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(evaluateHeirloomUpgrade({ ...base, hostReceipt: null }).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(
    evaluateHeirloomUpgrade({ ...base, hostReceipt: { id: 'x', kind: 'other' } }).reason,
    'INVALID_HOST_RECEIPT',
  );
  assert.equal(
    evaluateHeirloomUpgrade({ ...base, hostReceipt: { kind: 'heirloom_upgrade' } }).reason,
    'INVALID_HOST_RECEIPT',
  );
  assert.equal(
    evaluateHeirloomUpgrade({ ...base, hostReceipt: { id: '  ', kind: 'heirloom_upgrade' } }).reason,
    'INVALID_HOST_RECEIPT',
  );
});

test('Fails closed on getter and throwing Proxy inputs (incl. nested)', () => {
  const bad = {};
  Object.defineProperty(bad, 'tier', { get() { throw new Error('boom'); } });
  assert.equal(getHeirloomTierSpec(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(getHeirloomTierSpec(proxy).ok, false);
  assert.equal(evaluateHeirloomUpgrade(proxy).ok, false);

  const base = {
    currentTier: 1, heroLevel: 12, gold: 150,
    materials: { iron_fragment: 8, leather: 4 }, hostReceipt: receipt(),
  };
  const getterGold = { ...base };
  Object.defineProperty(getterGold, 'gold', { get() { return 99999; } });
  assert.equal(evaluateHeirloomUpgrade(getterGold).ok, false);

  const getterReceiptKind = { ...base, hostReceipt: { id: 'r1' } };
  Object.defineProperty(getterReceiptKind.hostReceipt, 'kind', { get() { return 'heirloom_upgrade'; } });
  assert.equal(evaluateHeirloomUpgrade(getterReceiptKind).ok, false);

  const getterMaterial = { ...base, materials: { leather: 4 } };
  Object.defineProperty(getterMaterial.materials, 'iron_fragment', { get() { return 8; } });
  assert.equal(evaluateHeirloomUpgrade(getterMaterial).ok, false);

  const proxyMaterials = {
    ...base,
    materials: new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } }),
  };
  assert.equal(evaluateHeirloomUpgrade(proxyMaterials).ok, false);

  const getterClass = { tier: 1, heroLevel: 1 };
  Object.defineProperty(getterClass, 'classId', { get() { return 'warrior'; } });
  assert.equal(getHeirloomTierSpec(getterClass).ok, false);
});

test('닷 반례 v1.2.0: revoked Proxy 입력은 예외 전파 없이 fail-closed', () => {
  const revoked = () => {
    const p = Proxy.revocable({}, {});
    p.revoke();
    return p.proxy;
  };
  const base = {
    currentTier: 1, heroLevel: 12, gold: 150,
    materials: { iron_fragment: 8, leather: 4 }, hostReceipt: receipt(),
  };
  const cases = [
    () => getHeirloomTierSpec(revoked()),
    () => evaluateHeirloomUpgrade(revoked()),
    () => evaluateHeirloomUpgrade({ ...base, materials: revoked() }),
    () => evaluateHeirloomUpgrade({ ...base, materials: [revoked()] }),
    () => evaluateHeirloomUpgrade({ ...base, hostReceipt: revoked() }),
    () => evaluateHeirloomUpgrade({ ...base, targetTier: revoked() }),
    () => getHeirloomTierSpec({ tier: 1, heroLevel: 1, classId: revoked() }),
  ];
  for (const run of cases) {
    let r;
    assert.doesNotThrow(() => { r = run(); });
    assert.equal(r.ok, false);
  }
  // 유지 확인: Lv36 경계와 기존 보너스 분리는 그대로다.
  assert.equal(getHeirloomTierSpec({ tier: 4, heroLevel: 35 }).levelRequirementMet, false);
  assert.equal(getHeirloomTierSpec({ tier: 4, heroLevel: 36 }).levelRequirementMet, true);
  assert.deepEqual(HEIRLOOM_TIERS.map((t) => t.reqLevel), [1, 12, 24, 36, 45]);
});
