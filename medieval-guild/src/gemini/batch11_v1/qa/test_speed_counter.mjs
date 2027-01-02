import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  MIN_COOLDOWN_SEC,
  BOOTS_BONUS_TIERS_PCT,
  GLOVES_BONUS_TIERS_PCT,
  WEAPON_BASE_COOLDOWNS_SEC,
  computeMovementSpeed,
  computeAttackSpeed,
} from '../combat_speed_balance_v1.js';

function revoked(target) {
  const r = Proxy.revocable(target, {});
  r.revoke();
  return r.proxy;
}

test('version 1.1.0 + canonical weapon table, non-canonical ids rejected', () => {
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.deepEqual({ ...WEAPON_BASE_COOLDOWNS_SEC }, {
    dagger: 0.42,
    twin_dagger: 0.42,
    one_hand_sword: 0.58,
    bow: 0.65,
    wand: 0.68,
    staff: 0.68,
    greatsword: 0.95,
    warhammer: 0.95,
  });
  for (const [weaponType, base] of Object.entries(WEAPON_BASE_COOLDOWNS_SEC)) {
    const r = computeAttackSpeed({ weaponType });
    assert.equal(r.ok, true, weaponType);
    assert.equal(r.baseCooldownSec, base, weaponType);
    assert.equal(r.cooldownSec, base, weaponType);
    assert.equal(r.attackSpeedPct, 100, weaponType);
  }
  for (const weaponType of ['sword', 'mace', 'spear', 'axe', '__proto__', 'constructor', 'DAGGER']) {
    const r = computeAttackSpeed({ weaponType });
    assert.equal(r.ok, false, weaponType);
    assert.equal(r.error, 'UNKNOWN_WEAPON_TYPE', weaponType);
  }
  assert.equal(computeAttackSpeed({ weaponType: ' dagger' }).error, 'INVALID_WEAPON_TYPE');
});

test('revoked Proxy in every position fails closed without throwing', () => {
  const cases = [
    () => computeMovementSpeed(revoked({})),
    () => computeMovementSpeed(revoked([])),
    () => computeAttackSpeed(revoked({})),
    () => computeAttackSpeed(revoked([])),
    () => computeMovementSpeed({ modifiers: revoked([]) }),
    () => computeAttackSpeed({ weaponType: 'bow', modifiers: revoked([]) }),
    () => computeMovementSpeed({ modifiers: [revoked({})] }),
    () => computeMovementSpeed({ modifiers: [{ id: revoked({}), pct: 5, expiresAtMs: 10 }] }),
    () => computeMovementSpeed({ modifiers: [{ id: 'a', pct: revoked({}), expiresAtMs: 10 }] }),
    () => computeMovementSpeed({ bootsBonusPct: revoked({}) }),
    () => computeMovementSpeed({ honeyBreadActive: revoked({}) }),
    () => computeMovementSpeed({ mounted: revoked({}) }),
    () => computeMovementSpeed({ frozen: revoked({}) }),
    () => computeAttackSpeed({ weaponType: revoked({}) }),
    () => computeAttackSpeed({ weaponType: 'bow', glovesBonusPct: revoked({}) }),
    () => computeAttackSpeed({ weaponType: 'bow', frozen: revoked({}) }),
  ];
  for (const run of cases) {
    let r;
    assert.doesNotThrow(() => { r = run(); });
    assert.equal(r.ok, false);
    assert.equal(typeof r.error, 'string');
  }
  assert.equal(computeMovementSpeed(revoked({})).error, 'INVALID_INPUT');
  assert.equal(computeMovementSpeed({ modifiers: revoked([]) }).error, 'PROXY_OR_TRAP_ERROR');
});

test('duplicate modifier id rejected (active, expired+active, attack); distinct ids sum once each', () => {
  const dupActive = computeMovementSpeed({
    nowMs: 0,
    modifiers: [
      { id: 'haste', pct: 10, expiresAtMs: 5000 },
      { id: 'haste', pct: 10, expiresAtMs: 5000 },
    ],
  });
  assert.equal(dupActive.ok, false);
  assert.equal(dupActive.error, 'DUPLICATE_MODIFIER_ID');
  assert.equal(dupActive.detail, 'haste');

  // 만료분이 섞여도 중복 id는 거부 (재활성화·이중 기여 경로 차단)
  const dupExpired = computeMovementSpeed({
    nowMs: 1000,
    modifiers: [
      { id: 'haste', pct: 10, expiresAtMs: 999 },
      { id: 'haste', pct: 10, expiresAtMs: 5000 },
    ],
  });
  assert.equal(dupExpired.ok, false);
  assert.equal(dupExpired.error, 'DUPLICATE_MODIFIER_ID');

  const dupAttack = computeAttackSpeed({
    weaponType: 'bow',
    modifiers: [
      { id: 'frenzy', pct: 10, expiresAtMs: 5000 },
      { id: 'frenzy', pct: 5, expiresAtMs: 5000 },
    ],
  });
  assert.equal(dupAttack.ok, false);
  assert.equal(dupAttack.error, 'DUPLICATE_MODIFIER_ID');

  const distinct = computeMovementSpeed({
    nowMs: 0,
    modifiers: [
      { id: 'a', pct: 10, expiresAtMs: 5000 },
      { id: 'b', pct: 10, expiresAtMs: 5000 },
      { id: '__proto__', pct: 5, expiresAtMs: 5000 },
    ],
  });
  assert.equal(distinct.ok, true);
  assert.equal(distinct.speedPct, 125);
  assert.deepEqual(distinct.activeModifierIds, ['a', 'b', '__proto__']);
});

test('mount canonical formula 1.75*(1+(boots+bread)*0.5), sprint x1.20, cap 210', () => {
  const base = computeMovementSpeed({ mounted: true });
  assert.equal(base.speedPct, 175);
  assert.equal(base.speedMps, 7.35);

  // 신화 신발 +20%: 175 * 1.10 = 192.5% (8.09 m/s)
  const boots20 = computeMovementSpeed({ mounted: true, bootsBonusPct: 20 });
  assert.equal(boots20.speedPct, 192.5);
  assert.equal(boots20.speedMps, 8.09);

  // 벌꿀빵만: 175 * 1.05 = 183.75%
  const breadOnly = computeMovementSpeed({ mounted: true, honeyBreadActive: true });
  assert.equal(breadOnly.speedPct, 183.75);

  // 신발 20 + 빵 10: 175 * 1.15 = 201.25% (8.45 m/s)
  const both = computeMovementSpeed({ mounted: true, bootsBonusPct: 20, honeyBreadActive: true });
  assert.equal(both.speedPct, 201.25);
  assert.equal(both.speedMps, 8.45);

  // 질주 x1.20: 보너스 0이면 정확히 캡 210%
  const sprintBase = computeMovementSpeed({ mounted: true, sprinting: true });
  assert.equal(sprintBase.speedPct, 210);
  assert.equal(sprintBase.rawSpeedPct, 210);
  assert.equal(sprintBase.speedMps, 8.82);

  // 신발 4 질주: 178.5 * 1.20 = 214.2 -> 캡 210
  const sprintBoots4 = computeMovementSpeed({ mounted: true, sprinting: true, bootsBonusPct: 4 });
  assert.equal(sprintBoots4.rawSpeedPct, 214.2);
  assert.equal(sprintBoots4.speedPct, 210);

  // 최대 보너스 질주: 201.25 * 1.20 = 241.5 -> 캡 210
  const sprintMax = computeMovementSpeed({
    mounted: true, sprinting: true, bootsBonusPct: 20, honeyBreadActive: true,
  });
  assert.equal(sprintMax.rawSpeedPct, 241.5);
  assert.equal(sprintMax.speedPct, 210);

  // modifier는 정본식 위에 %p 가산, 만료분 제외
  const withMod = computeMovementSpeed({
    mounted: true,
    bootsBonusPct: 20,
    nowMs: 100,
    modifiers: [
      { id: 'tailwind', pct: 10, expiresAtMs: 5000 },
      { id: 'old', pct: 50, expiresAtMs: 100 },
    ],
  });
  assert.equal(withMod.speedPct, 202.5);
  assert.deepEqual(withMod.expiredModifierIds, ['old']);
});

test('boots/gloves discrete tiers only', () => {
  assert.deepEqual([...BOOTS_BONUS_TIERS_PCT], [0, 4, 7, 10, 13, 15, 16, 18, 20]);
  assert.deepEqual([...GLOVES_BONUS_TIERS_PCT], [0, 4, 8, 12, 14, 16, 18, 22]);

  for (const tier of BOOTS_BONUS_TIERS_PCT) {
    const r = computeMovementSpeed({ bootsBonusPct: tier });
    assert.equal(r.ok, true, `boots ${tier}`);
    assert.equal(r.speedPct, 100 + tier, `boots ${tier}`);
  }
  for (const bad of [1, 2, 3, 5, 6, 14, 19, 19.5, 20.5, 21, -4, NaN, Infinity, '20', null]) {
    const r = computeMovementSpeed({ bootsBonusPct: bad });
    assert.equal(r.ok, false, `boots ${String(bad)}`);
    assert.equal(r.error, 'INVALID_BOOTS_BONUS', `boots ${String(bad)}`);
  }

  for (const tier of GLOVES_BONUS_TIERS_PCT) {
    const r = computeAttackSpeed({ weaponType: 'one_hand_sword', glovesBonusPct: tier });
    assert.equal(r.ok, true, `gloves ${tier}`);
    assert.equal(r.attackSpeedPct, 100 + tier, `gloves ${tier}`);
  }
  for (const bad of [1, 2, 6, 10, 15, 20, 21, 22.5, -1, NaN, '22', null]) {
    const r = computeAttackSpeed({ weaponType: 'one_hand_sword', glovesBonusPct: bad });
    assert.equal(r.ok, false, `gloves ${String(bad)}`);
    assert.equal(r.error, 'INVALID_GLOVES_BONUS', `gloves ${String(bad)}`);
  }
});

test('min cooldown 0.24s floor + attack cap 165', () => {
  assert.equal(MIN_COOLDOWN_SEC, 0.24);
  // 모든 정본 무기 × 공속 캡에서도 쿨타임은 0.24s 이상
  for (const weaponType of Object.keys(WEAPON_BASE_COOLDOWNS_SEC)) {
    const r = computeAttackSpeed({
      weaponType,
      glovesBonusPct: 22,
      modifiers: [{ id: 'frenzy', pct: 100, expiresAtMs: 5000 }],
    });
    assert.equal(r.ok, true, weaponType);
    assert.equal(r.attackSpeedPct, 165, weaponType);
    assert.ok(r.cooldownSec >= MIN_COOLDOWN_SEC, `${weaponType} cd ${r.cooldownSec}`);
  }
  // 최속: twin_dagger 0.42 / 1.65 = 0.2545s (하한 0.24에는 닿지 않음)
  const fastest = computeAttackSpeed({
    weaponType: 'twin_dagger',
    glovesBonusPct: 22,
    modifiers: [{ id: 'frenzy', pct: 60, expiresAtMs: 5000 }],
  });
  assert.equal(fastest.attackSpeedPct, 165);
  assert.equal(fastest.cooldownSec, 0.2545);
});

test('frozen removed as non-canonical: true rejected, false/omitted allowed', () => {
  const moveFrozen = computeMovementSpeed({ frozen: true });
  assert.equal(moveFrozen.ok, false);
  assert.equal(moveFrozen.error, 'FROZEN_NOT_CANONICAL');

  const atkFrozen = computeAttackSpeed({ weaponType: 'bow', frozen: true });
  assert.equal(atkFrozen.ok, false);
  assert.equal(atkFrozen.error, 'FROZEN_NOT_CANONICAL');

  assert.equal(computeMovementSpeed({ frozen: false }).speedPct, 100);
  assert.equal(computeAttackSpeed({ weaponType: 'bow', frozen: false }).ok, true);
  assert.equal(computeMovementSpeed({ frozen: 'true' }).error, 'INVALID_FROZEN_FLAG');
  assert.equal(computeAttackSpeed({ weaponType: 'bow', frozen: 1 }).error, 'INVALID_FROZEN_FLAG');

  // 음수 modifier 하한은 동결과 별개로 유지
  const slowed = computeMovementSpeed({
    modifiers: [{ id: 'chill', pct: -95, expiresAtMs: 5000 }],
  });
  assert.equal(slowed.speedPct, 25);
});

test('walk regression: cap 135, bread, expiry boundary', () => {
  assert.equal(computeMovementSpeed({}).speedMps, 4.2);
  const capped = computeMovementSpeed({
    nowMs: 1000,
    bootsBonusPct: 20,
    honeyBreadActive: true,
    modifiers: [
      { id: 'haste_scroll', pct: 20, expiresAtMs: 5000 },
      { id: 'expired_dash', pct: 30, expiresAtMs: 999 },
    ],
  });
  assert.equal(capped.speedPct, 135);
  assert.equal(capped.speedMps, 5.67);
  assert.deepEqual(capped.expiredModifierIds, ['expired_dash']);
  // 만료 경계: expiresAtMs == nowMs는 만료
  const boundary = computeMovementSpeed({
    nowMs: 5000,
    modifiers: [{ id: 'a', pct: 10, expiresAtMs: 5000 }],
  });
  assert.equal(boundary.speedPct, 100);
  assert.deepEqual(boundary.expiredModifierIds, ['a']);
});
