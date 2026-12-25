'use strict';
/**
 * siege_weapons_v1 — 공성 병기(공격측 야전) 순수 로직.
 * #732 성벽 방어시설(수성측)과 별개: 이 모듈은 공성 유닛의 승무원/탄약/
 * 쿨다운/내구와 결정론 피해 계산만 소유한다. 자원·건설비용 원장은 없다
 * (입력에 resources/gold 등이 있으면 거부). 난수 없음: 피해는 정수 공식.
 * fail-closed·입력 무변형·반환 동결. 손상 state면 state:null.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SiegeWeaponsV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'siege_weapons_v1';
  const VERSION = '1.0.0';
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    distinctFrom: 'wall_defense_build_v1 (#732) defense facilities',
    ownsResourceLedger: false,
  });
  // targetBonusBp: 목표 종류별 피해 배율(bp). ammoType null = 탄약 불요.
  const WEAPONS = Object.freeze([
    wpn('battering_ram', '충차', 120, 2, 6, 1, 1, 2, null, 0, { gate: 15000, wall: 8000, tower: 5000, troop: 3000 }),
    wpn('siege_tower', '공성탑', 180, 4, 8, 1, 1, 3, null, 0, { gate: 4000, wall: 10000, tower: 8000, troop: 5000 }),
    wpn('trebuchet', '트레뷰셋', 90, 3, 6, 5, 10, 5, 'stone', 6, { gate: 10000, wall: 14000, tower: 12000, troop: 6000 }),
    wpn('mangonel', '망고넬', 70, 2, 5, 3, 7, 4, 'stone', 8, { gate: 8000, wall: 11000, tower: 9000, troop: 9000 }),
    wpn('field_ballista', '야전 발리스타', 60, 1, 4, 2, 8, 3, 'bolt', 10, { gate: 6000, wall: 7000, tower: 10000, troop: 12000 }),
  ]);
  function wpn(id, labelKo, maxHp, minCrew, maxCrew, minRange, maxRange, cooldown, ammoType, ammoCapacity, targetBonusBp) {
    const baseDamage = { battering_ram: 40, siege_tower: 20, trebuchet: 55, mangonel: 38, field_ballista: 30 }[id];
    return Object.freeze({
      id, labelKo, maxHp, minCrew, maxCrew, minRange, maxRange, cooldown,
      ammoType, ammoCapacity, baseDamage, targetBonusBp: Object.freeze({ ...targetBonusBp }),
    });
  }
  const WPN_BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));
  const TARGET_KINDS = Object.freeze(['gate', 'wall', 'tower', 'troop']);
  const MAX_UNITS = 12;
  const MAX_LANE = 7;
  const MAX_DISTANCE = 12;
  const LEDGER_KEYS = Object.freeze(['resources', 'gold', 'wood', 'stone', 'iron', 'cost']);

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function isPlain(v) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return false;
      for (const k of Object.keys(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !('value' in d)) return false;
      }
      return true;
    } catch { return false; }
  }
  const exactKeys = (v, keys) => isPlain(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const hasLedgerKey = (v) => isPlain(v) && Object.keys(v).some((k) => LEDGER_KEYS.includes(k));
  const ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
  function fail(state, reason, info) { return deepFreeze({ ok: false, reason, state, ...(info ? { info } : {}) }); }
  function succeed(state, info) { return deepFreeze({ ok: true, reason: null, state, ...(info ? { info } : {}) }); }

  const STATE_KEYS = ['schema', 'version', 'units'];
  const UNIT_KEYS = ['unitId', 'type', 'lane', 'distance', 'hp', 'crew', 'ammo', 'cooldownRemaining'];

  function isValidState(s) {
    try {
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (!Array.isArray(s.units) || s.units.length > MAX_UNITS) return false;
      let prevId = '';
      const positions = new Set();
      for (const u of s.units) {
        if (!exactKeys(u, UNIT_KEYS)) return false;
        if (typeof u.unitId !== 'string' || !ID_RE.test(u.unitId) || u.unitId <= prevId) return false;
        prevId = u.unitId;
        const w = WPN_BY_ID.get(u.type);
        if (!w) return false;
        if (!isInt(u.lane) || u.lane < 0 || u.lane > MAX_LANE) return false;
        if (!isInt(u.distance) || u.distance < 1 || u.distance > MAX_DISTANCE) return false;
        const pos = `${u.lane}:${u.distance}`;
        if (positions.has(pos)) return false;
        positions.add(pos);
        if (!isInt(u.hp) || u.hp < 0 || u.hp > w.maxHp) return false;
        if (!isInt(u.crew) || u.crew < 0 || u.crew > w.maxCrew) return false;
        if (!isInt(u.ammo) || u.ammo < 0 || u.ammo > w.ammoCapacity) return false;
        if (!isInt(u.cooldownRemaining) || u.cooldownRemaining < 0 || u.cooldownRemaining > w.cooldown) return false;
        if (u.hp === 0 && u.cooldownRemaining !== 0) return false; // 파괴 유닛 쿨다운 잔존 = 손상
      }
      return true;
    } catch { return false; }
  }
  const guard = (s) => (isValidState(s) ? s : null);
  function clone(s) {
    return { schema: MODULE_ID, version: VERSION, units: s.units.map((u) => ({ ...u })) };
  }
  const make = (s) => deepFreeze(clone(s));
  const findUnit = (s, id) => s.units.find((u) => u.unitId === id) || null;

  function createState(input = {}) {
    if (hasLedgerKey(input)) return fail(null, 'resource-ledger-forbidden');
    if (!exactKeys(input, [])) return fail(null, 'invalid-input');
    return succeed(make({ units: [] }));
  }
  function listWeapons() {
    return deepFreeze(WEAPONS.map((w) => ({ ...w, targetBonusBp: { ...w.targetBonusBp } })));
  }
  function getWeapon(type) {
    const w = WPN_BY_ID.get(type);
    return w ? deepFreeze({ ...w, targetBonusBp: { ...w.targetBonusBp } }) : null;
  }

  function deploy(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (hasLedgerKey(input)) return fail(state, 'resource-ledger-forbidden');
    if (!exactKeys(input, ['unitId', 'type', 'lane', 'distance', 'crew'])) return fail(state, 'invalid-input');
    if (typeof input.unitId !== 'string' || !ID_RE.test(input.unitId)) return fail(state, 'invalid-unit-id');
    const w = WPN_BY_ID.get(input.type);
    if (!w) return fail(state, 'unknown-weapon-type');
    if (!isInt(input.lane) || input.lane < 0 || input.lane > MAX_LANE) return fail(state, 'invalid-lane');
    if (!isInt(input.distance) || input.distance < 1 || input.distance > MAX_DISTANCE) return fail(state, 'invalid-distance');
    if (!isInt(input.crew) || input.crew < 0 || input.crew > w.maxCrew) return fail(state, 'invalid-crew');
    if (state.units.length >= MAX_UNITS) return fail(state, 'unit-capacity-full');
    if (findUnit(state, input.unitId)) return fail(state, 'duplicate-unit');
    if (state.units.some((u) => u.lane === input.lane && u.distance === input.distance)) return fail(state, 'position-occupied');
    const next = clone(state);
    next.units.push({
      unitId: input.unitId, type: input.type, lane: input.lane, distance: input.distance,
      hp: w.maxHp, crew: input.crew, ammo: 0, cooldownRemaining: 0,
    });
    next.units.sort((a, b) => (a.unitId < b.unitId ? -1 : 1));
    return succeed(make(next));
  }
  function setCrew(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['unitId', 'crew'])) return fail(state, 'invalid-input');
    const u = findUnit(state, input.unitId);
    if (!u) return fail(state, 'unknown-unit');
    if (u.hp === 0) return fail(state, 'unit-destroyed');
    const w = WPN_BY_ID.get(u.type);
    if (!isInt(input.crew) || input.crew < 0 || input.crew > w.maxCrew) return fail(state, 'invalid-crew');
    const next = clone(state);
    findUnit(next, u.unitId).crew = input.crew;
    return succeed(make(next));
  }
  function loadAmmo(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['unitId', 'ammoType', 'qty'])) return fail(state, 'invalid-input');
    const u = findUnit(state, input.unitId);
    if (!u) return fail(state, 'unknown-unit');
    if (u.hp === 0) return fail(state, 'unit-destroyed');
    const w = WPN_BY_ID.get(u.type);
    if (w.ammoType === null) return fail(state, 'ammo-not-required');
    if (input.ammoType !== w.ammoType) return fail(state, 'ammo-type-mismatch', { required: w.ammoType });
    if (!isInt(input.qty) || input.qty < 1) return fail(state, 'invalid-qty');
    if (u.ammo + input.qty > w.ammoCapacity) return fail(state, 'ammo-capacity-exceeded', { capacity: w.ammoCapacity, loaded: u.ammo });
    const next = clone(state);
    findUnit(next, u.unitId).ammo += input.qty;
    return succeed(make(next));
  }
  // 피해 = floor(base * targetBp/10000 * crewFactorBp/10000) - armor, 최소 1.
  // crewFactor: minCrew에서 10000, 초과 1명당 +500, 상한 12000.
  function computeDamage(weapon, crew, targetKind, armor) {
    const crewFactorBp = Math.min(12000, 10000 + Math.max(0, crew - weapon.minCrew) * 500);
    const raw = Math.floor((weapon.baseDamage * weapon.targetBonusBp[targetKind] * crewFactorBp) / 100000000);
    return { damage: Math.max(1, raw - armor), rawDamage: raw, crewFactorBp };
  }
  function fire(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['unitId', 'targetKind', 'targetDistance', 'armor'])) return fail(state, 'invalid-input');
    const u = findUnit(state, input.unitId);
    if (!u) return fail(state, 'unknown-unit');
    if (u.hp === 0) return fail(state, 'unit-destroyed');
    if (!TARGET_KINDS.includes(input.targetKind)) return fail(state, 'unknown-target-kind');
    if (!isInt(input.targetDistance) || input.targetDistance < 0 || input.targetDistance > MAX_DISTANCE) return fail(state, 'invalid-target-distance');
    if (!isInt(input.armor) || input.armor < 0 || input.armor > 1000) return fail(state, 'invalid-armor');
    const w = WPN_BY_ID.get(u.type);
    if (u.crew < w.minCrew) return fail(state, 'insufficient-crew', { minCrew: w.minCrew, crew: u.crew });
    if (u.cooldownRemaining > 0) return fail(state, 'cooldown-active', { cooldownRemaining: u.cooldownRemaining });
    if (w.ammoType !== null && u.ammo < 1) return fail(state, 'out-of-ammo');
    const range = Math.abs(u.distance - input.targetDistance);
    if (range < w.minRange) return fail(state, 'target-too-close', { range, minRange: w.minRange, maxRange: w.maxRange });
    if (range > w.maxRange) return fail(state, 'target-out-of-range', { range, minRange: w.minRange, maxRange: w.maxRange });
    const calc = computeDamage(w, u.crew, input.targetKind, input.armor);
    const next = clone(state);
    const nu = findUnit(next, u.unitId);
    if (w.ammoType !== null) nu.ammo -= 1;
    nu.cooldownRemaining = w.cooldown;
    return succeed(make(next), {
      unitId: u.unitId, type: u.type, targetKind: input.targetKind, range,
      damage: calc.damage, rawDamage: calc.rawDamage, crewFactorBp: calc.crewFactorBp,
      ammoRemaining: nu.ammo, cooldown: w.cooldown,
    });
  }
  function advanceTicks(state, ticks = 1) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!isInt(ticks) || ticks < 1 || ticks > 10000) return fail(state, 'invalid-ticks');
    const next = clone(state);
    for (const u of next.units) u.cooldownRemaining = Math.max(0, u.cooldownRemaining - ticks);
    return succeed(make(next));
  }
  function damageUnit(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['unitId', 'amount'])) return fail(state, 'invalid-input');
    const u = findUnit(state, input.unitId);
    if (!u) return fail(state, 'unknown-unit');
    if (u.hp === 0) return fail(state, 'unit-destroyed');
    if (!isInt(input.amount) || input.amount < 1 || input.amount > 100000) return fail(state, 'invalid-amount');
    const next = clone(state);
    const nu = findUnit(next, u.unitId);
    nu.hp = Math.max(0, nu.hp - input.amount);
    const destroyed = nu.hp === 0;
    if (destroyed) nu.cooldownRemaining = 0;
    return succeed(make(next), { unitId: u.unitId, hpRemaining: nu.hp, destroyed });
  }
  function repairUnit(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['unitId', 'amount'])) return fail(state, 'invalid-input');
    const u = findUnit(state, input.unitId);
    if (!u) return fail(state, 'unknown-unit');
    if (u.hp === 0) return fail(state, 'unit-destroyed'); // 파괴 유닛 수리 불가
    const w = WPN_BY_ID.get(u.type);
    if (u.hp >= w.maxHp) return fail(state, 'already-full-hp');
    if (!isInt(input.amount) || input.amount < 1 || input.amount > 100000) return fail(state, 'invalid-amount');
    const next = clone(state);
    const nu = findUnit(next, u.unitId);
    const healed = Math.min(input.amount, w.maxHp - nu.hp);
    nu.hp += healed;
    return succeed(make(next), { unitId: u.unitId, hpRemaining: nu.hp, healed });
  }
  function removeUnit(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['unitId'])) return fail(state, 'invalid-input');
    const u = findUnit(state, input.unitId);
    if (!u) return fail(state, 'unknown-unit');
    if (u.hp > 0 && u.cooldownRemaining > 0) return fail(state, 'cooldown-active', { cooldownRemaining: u.cooldownRemaining });
    const next = clone(state);
    next.units = next.units.filter((x) => x.unitId !== u.unitId);
    return succeed(make(next), { removedUnitId: u.unitId, wasDestroyed: u.hp === 0 });
  }
  function getSummary(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state' });
    return deepFreeze({
      ok: true, unitCount: state.units.length,
      aliveCount: state.units.filter((u) => u.hp > 0).length,
      destroyedCount: state.units.filter((u) => u.hp === 0).length,
      readyCount: state.units.filter((u) => u.hp > 0 && u.cooldownRemaining === 0
        && u.crew >= WPN_BY_ID.get(u.type).minCrew
        && (WPN_BY_ID.get(u.type).ammoType === null || u.ammo > 0)).length,
      totalCrew: state.units.reduce((s, u) => s + u.crew, 0),
    });
  }
  function snapshotState(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state', snapshot: null });
    return deepFreeze({ ok: true, reason: null, snapshot: { kind: 'snapshot', ...clone(state) } });
  }
  function restoreState(snapshot) {
    try {
      if (!exactKeys(snapshot, ['kind', ...STATE_KEYS]) || snapshot.kind !== 'snapshot') return fail(null, 'invalid-snapshot');
      const candidate = { schema: snapshot.schema, version: snapshot.version, units: snapshot.units };
      if (!isValidState(candidate)) return fail(null, 'invalid-snapshot');
      return succeed(make(candidate));
    } catch { return fail(null, 'invalid-snapshot'); }
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, WEAPONS, TARGET_KINDS, MAX_UNITS,
    createState, listWeapons, getWeapon, deploy, setCrew, loadAmmo, fire,
    advanceTicks, damageUnit, repairUnit, removeUnit, getSummary,
    snapshotState, restoreState,
  });
});
