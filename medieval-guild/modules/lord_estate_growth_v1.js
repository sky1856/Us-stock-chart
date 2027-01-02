'use strict';
/**
 * lord_estate_growth_v1 — 성주 영지 성장/건물/세금 (순수 모듈 v1)
 * 순수 input->return, DOM/난수/시계/IO 없음. getter/proxy/sparse는
 * descriptor snapshot으로 fail-closed, 영수증(receiptId) 멱등,
 * preview 지급 0(영수증 미소모). 입력 무변형, 반환 deep-freeze.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LordEstateGrowthV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {

  const XP_THRESHOLDS = Object.freeze([100, 250, 500, 900, 1400, 2000, 2800, 3800, 5000]);
  const BUILDINGS = Object.freeze([
    Object.freeze({ id: 'market', cost: 80, requiredLevel: 1, taxPerDay: 6, capacityBonus: 20, popBonus: 10, xp: 20 }),
    Object.freeze({ id: 'smithy', cost: 150, requiredLevel: 2, taxPerDay: 8, capacityBonus: 10, popBonus: 5, xp: 30 }),
    Object.freeze({ id: 'granary', cost: 120, requiredLevel: 2, taxPerDay: 4, capacityBonus: 40, popBonus: 15, xp: 25 }),
    Object.freeze({ id: 'barracks', cost: 300, requiredLevel: 4, taxPerDay: 10, capacityBonus: 30, popBonus: 20, xp: 60 }),
    Object.freeze({ id: 'chapel', cost: 250, requiredLevel: 5, taxPerDay: 7, capacityBonus: 25, popBonus: 10, xp: 80 }),
    Object.freeze({ id: 'harbor', cost: 600, requiredLevel: 7, taxPerDay: 25, capacityBonus: 60, popBonus: 30, xp: 150 }),
  ]);
  const CATALOG = Object.freeze({ xpThresholds: XP_THRESHOLDS, buildings: BUILDINGS });
  const STATE_KEYS = ['schema', 'version', 'level', 'xp', 'population', 'buildings',
    'treasuryGold', 'collectedThroughDay', 'taxCollections', 'receipts'];
  const levelForXp = (xp) => 1 + XP_THRESHOLDS.filter((t) => xp >= t).length;
  const buildingById = (id) => BUILDINGS.find((b) => b.id === id) || null;
  const capacityOf = (ids) => 50 + ids.reduce((a, id) => a + buildingById(id).capacityBonus, 0);
  const dailyTaxOf = (s) => 5 + s.level * 3
    + s.buildings.reduce((a, id) => a + buildingById(id).taxPerDay, 0);
  function initialFields() {
    return { level: 1, xp: 0, population: 20, buildings: [], treasuryGold: 100, collectedThroughDay: 0, taxCollections: 0 };
  }
  function validateDomain(s) {
    if (!exactKeys(s, STATE_KEYS)) return false;
    if (!isInt(s.xp, 0, 1000000) || s.level !== levelForXp(s.xp)) return false;
    if (!Array.isArray(s.buildings) || s.buildings.length > BUILDINGS.length) return false;
    if (new Set(s.buildings).size !== s.buildings.length) return false;
    if (!s.buildings.every((id) => buildingById(id) !== null)) return false;
    return isInt(s.population, 0, 100000) && s.population <= capacityOf(s.buildings)
      && isInt(s.treasuryGold, 0, 100000000)
      && isInt(s.collectedThroughDay, 0, 1000000) && isInt(s.taxCollections, 0, 1000000);
  }
  function fieldsOf(s, patch) {
    const f = Object.assign({
      level: s.level, xp: s.xp, population: s.population, buildings: s.buildings.slice(),
      treasuryGold: s.treasuryGold, collectedThroughDay: s.collectedThroughDay,
      taxCollections: s.taxCollections,
    }, patch);
    f.level = levelForXp(f.xp);
    return f;
  }
  function planOp(s, op) {
    if (op.kind === 'invest') {
      if (!exactKeys(op, ['kind', 'receiptId', 'gold']) || !isInt(op.gold, 10, 10000)) return { error: 'invalid-operation' };
      if (s.treasuryGold < op.gold) return { error: 'insufficient-gold' };
      const xpGain = Math.floor(op.gold / 10);
      const f = fieldsOf(s, { treasuryGold: s.treasuryGold - op.gold, xp: s.xp + xpGain });
      return { changed: true, fields: f, payout: { gold: 0, essence: 0, reputation: 0 },
        info: { spentGold: op.gold, xpGain, levelBefore: s.level, levelAfter: f.level } };
    }
    if (op.kind === 'build') {
      const b = buildingById(op.buildingId);
      if (!exactKeys(op, ['kind', 'receiptId', 'buildingId']) || !b) return { error: 'invalid-operation' };
      if (s.buildings.includes(b.id)) {
        return { changed: false, fields: fieldsOf(s, {}), payout: { gold: 0, essence: 0, reputation: 0 }, info: { buildingId: b.id, alreadyBuilt: true } };
      }
      if (s.level < b.requiredLevel) return { error: 'level-required', info: { requiredLevel: b.requiredLevel } };
      if (s.treasuryGold < b.cost) return { error: 'insufficient-gold', info: { cost: b.cost } };
      const ids = s.buildings.concat([b.id]);
      const f = fieldsOf(s, {
        buildings: ids, treasuryGold: s.treasuryGold - b.cost, xp: s.xp + b.xp,
        population: Math.min(capacityOf(ids), s.population + b.popBonus),
      });
      return { changed: true, fields: f, payout: { gold: 0, essence: 0, reputation: 0 },
        info: { buildingId: b.id, spentGold: b.cost, levelAfter: f.level } };
    }
    if (op.kind === 'collect_tax') {
      if (!exactKeys(op, ['kind', 'receiptId', 'throughDay']) || !isInt(op.throughDay, 1, 1000000)) return { error: 'invalid-operation' };
      if (op.throughDay <= s.collectedThroughDay) return { error: 'already-collected', info: { collectedThroughDay: s.collectedThroughDay } };
      const span = op.throughDay - s.collectedThroughDay;
      if (span > 30) return { error: 'span-too-large', info: { span, maxSpan: 30 } };
      const gold = dailyTaxOf(s) * span;
      return { changed: true,
        fields: fieldsOf(s, { treasuryGold: s.treasuryGold + gold, collectedThroughDay: op.throughDay, taxCollections: s.taxCollections + 1 }),
        payout: { gold, essence: 0, reputation: 0 }, info: { span, dailyTax: dailyTaxOf(s) } };
    }
    if (op.kind === 'settle') {
      if (!exactKeys(op, ['kind', 'receiptId', 'households']) || !isInt(op.households, 1, 50)) return { error: 'invalid-operation' };
      const room = capacityOf(s.buildings) - s.population;
      const added = Math.min(room, op.households * 3);
      if (added <= 0) return { error: 'population-capacity' };
      return { changed: true, fields: fieldsOf(s, { population: s.population + added }),
        payout: { gold: 0, essence: 0, reputation: Math.floor(added / 10) }, info: { added } };
    }
    return { error: 'unknown-operation' };
  }
  function summaryOf(s) {
    return {
      level: s.level, xp: s.xp,
      nextLevelXp: s.level <= XP_THRESHOLDS.length ? XP_THRESHOLDS[s.level - 1] : null,
      population: s.population, capacity: capacityOf(s.buildings),
      buildings: s.buildings.slice(), treasuryGold: s.treasuryGold,
      dailyTax: dailyTaxOf(s), collectedThroughDay: s.collectedThroughDay,
      taxCollections: s.taxCollections,
    };
  }

  const MODULE_ID = 'lord_estate_growth_v1';
  const VERSION = '1.0.0';
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
  });
  const MAX_RECEIPTS = 512;
  const INVALID = Object.freeze({ invalid: true });

  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function canonical(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  function validString(s) {
    if (s.length > 512) return false;
    for (let i = 0; i < s.length; i += 1) {
      const c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) {
        const n = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
        if (n < 0xdc00 || n > 0xdfff) return false;
        i += 1;
      } else if (c >= 0xdc00 && c <= 0xdfff) return false;
    }
    return true;
  }
  // Descriptor snapshot: never reads a property value directly. Accessors,
  // symbol keys, non-enumerable fields, sparse arrays, cycles, class
  // instances and non-integer numbers are rejected without invoking getters.
  function snap(v, depth, stack) {
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') {
      return (Number.isSafeInteger(v) && !Object.is(v, -0)) ? v : INVALID;
    }
    if (typeof v === 'string') return validString(v) ? v : INVALID;
    if (typeof v !== 'object' || depth > 8 || stack.has(v)) return INVALID;
    stack.add(v);
    try {
      const keys = Reflect.ownKeys(v);
      const descs = Object.getOwnPropertyDescriptors(v);
      if (Array.isArray(v)) {
        if (Object.getPrototypeOf(v) !== Array.prototype) return INVALID;
        const lenDesc = descs.length;
        if (!lenDesc || !('value' in lenDesc) || !Number.isSafeInteger(lenDesc.value)
          || lenDesc.value < 0 || lenDesc.value > 1024) return INVALID;
        if (keys.length !== lenDesc.value + 1) return INVALID; // sparse / extra props
        const out = [];
        for (let i = 0; i < lenDesc.value; i += 1) {
          const d = descs[String(i)];
          if (!d || !('value' in d) || d.enumerable !== true) return INVALID;
          const item = snap(d.value, depth + 1, stack);
          if (item === INVALID) return INVALID;
          out.push(item);
        }
        return out;
      }
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) return INVALID;
      if (keys.length > 64) return INVALID;
      const out = {};
      for (const k of keys) {
        if (typeof k !== 'string' || k === '__proto__' || k === 'constructor' || k === 'prototype') return INVALID;
        const d = descs[k];
        if (!d || !('value' in d) || d.enumerable !== true) return INVALID; // getter/setter
        const item = snap(d.value, depth + 1, stack);
        if (item === INVALID) return INVALID;
        out[k] = item;
      }
      return out;
    } catch { return INVALID; } finally { stack.delete(v); }
  }
  // Snapshot twice and compare: inconsistent/throwing proxy traps fail closed.
  // (A fully transparent proxy is indistinguishable in JS; the returned state
  // is always our own frozen snapshot copy, never the caller's object.)
  function snapshotInput(v) {
    try {
      const a = snap(v, 0, new Set());
      if (a === INVALID) return null;
      const b = snap(v, 0, new Set());
      if (b === INVALID || canonical(a) !== canonical(b)) return null;
      return a;
    } catch { return null; }
  }
  const isPlainSnap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const exactKeys = (v, keys) => isPlainSnap(v)
    && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const isInt = (v, lo, hi) => typeof v === 'number' && Number.isSafeInteger(v) && v >= lo && v <= hi;
  const isId = (v) => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v);
  const zeroPayout = () => ({ gold: 0, essence: 0, reputation: 0 });
  const isPayout = (p) => exactKeys(p, ['gold', 'essence', 'reputation'])
    && isInt(p.gold, 0, 100000000) && isInt(p.essence, 0, 100000000) && isInt(p.reputation, 0, 100000000);

  function validReceipts(r) {
    if (!Array.isArray(r) || r.length > MAX_RECEIPTS) return false;
    const seen = new Set();
    for (const e of r) {
      if (!exactKeys(e, ['id', 'fingerprint']) || !isId(e.id)) return false;
      if (typeof e.fingerprint !== 'string' || e.fingerprint.length === 0 || e.fingerprint.length > 512) return false;
      if (seen.has(e.id)) return false;
      seen.add(e.id);
    }
    return true;
  }
  function validateStateData(s) {
    return isPlainSnap(s) && s.schema === MODULE_ID && s.version === VERSION
      && validReceipts(s.receipts) && validateDomain(s);
  }
  function checkedState(stateIn) {
    const s = snapshotInput(stateIn);
    return (s && validateStateData(s)) ? s : null;
  }
  function result(ok, reason, state, extra) {
    return deepFreeze(Object.assign({
      ok, reason, changed: false, idempotent: false, preview: false,
      payout: zeroPayout(), state,
    }, extra || {}));
  }
  function fingerprintOf(op) {
    const rest = {};
    for (const k of Object.keys(op)) if (k !== 'receiptId') rest[k] = op[k];
    return canonical(rest);
  }
  function prepare(stateIn, opIn) {
    const s = checkedState(stateIn);
    if (!s) return { error: result(false, 'invalid-state', null) };
    const frozen = deepFreeze(s);
    const op = snapshotInput(opIn);
    if (!isPlainSnap(op) || typeof op.kind !== 'string' || !isId(op.receiptId)) {
      return { error: result(false, 'invalid-operation', frozen) };
    }
    const fp = fingerprintOf(op);
    if (fp.length > 512) return { error: result(false, 'invalid-operation', frozen) };
    const prior = s.receipts.find((e) => e.id === op.receiptId);
    if (prior && prior.fingerprint !== fp) {
      return { error: result(false, 'receipt-conflict', frozen) };
    }
    return { s, frozen, op, fp, replay: Boolean(prior) };
  }
  // Pure input -> return. Receipt replay pays nothing twice; preview pays 0
  // and does not consume the receipt.
  function apply(stateIn, opIn) {
    const p = prepare(stateIn, opIn);
    if (p.error) return p.error;
    if (p.replay) return result(true, null, p.frozen, { idempotent: true, info: { receiptId: p.op.receiptId } });
    if (p.s.receipts.length >= MAX_RECEIPTS) return result(false, 'receipt-capacity', p.frozen);
    let plan;
    try { plan = planOp(p.s, p.op); } catch { plan = null; }
    if (!plan || typeof plan !== 'object') return result(false, 'invalid-operation', p.frozen);
    if (plan.error) return result(false, plan.error, p.frozen, plan.info ? { info: plan.info } : {});
    if (!isPayout(plan.payout) || !isPlainSnap(plan.fields)) return result(false, 'invalid-operation', p.frozen);
    const next = Object.assign({ schema: MODULE_ID, version: VERSION }, plan.fields, {
      receipts: p.s.receipts.concat([{ id: p.op.receiptId, fingerprint: p.fp }]),
    });
    if (!validateStateData(next)) return result(false, 'invalid-operation', p.frozen);
    return result(true, null, deepFreeze(next), {
      changed: plan.changed === true, payout: plan.payout,
      info: Object.assign({ receiptId: p.op.receiptId }, plan.info || {}),
    });
  }
  function preview(stateIn, opIn) {
    const p = prepare(stateIn, opIn);
    if (p.error) { const e = p.error; return result(false, e.reason, e.state, { preview: true }); }
    if (p.replay) {
      return result(true, null, p.frozen, {
        preview: true, idempotent: true, projectedPayout: zeroPayout(), wouldChange: false,
        info: { receiptId: p.op.receiptId },
      });
    }
    let plan;
    try { plan = planOp(p.s, p.op); } catch { plan = null; }
    if (!plan || typeof plan !== 'object') return result(false, 'invalid-operation', p.frozen, { preview: true });
    if (plan.error) return result(false, plan.error, p.frozen, Object.assign({ preview: true }, plan.info ? { info: plan.info } : {}));
    if (!isPayout(plan.payout)) return result(false, 'invalid-operation', p.frozen, { preview: true });
    return result(true, null, p.frozen, {
      preview: true, payout: zeroPayout(), projectedPayout: plan.payout,
      wouldChange: plan.changed === true,
      info: Object.assign({ receiptId: p.op.receiptId }, plan.info || {}),
    });
  }
  function createState(input) {
    const inp = snapshotInput(input === undefined ? {} : input);
    if (!exactKeys(inp, [])) return result(false, 'invalid-input', null);
    const state = Object.assign(
      { schema: MODULE_ID, version: VERSION }, initialFields(), { receipts: [] });
    if (!validateStateData(state)) return result(false, 'invalid-input', null);
    return result(true, null, deepFreeze(state), { changed: true });
  }
  function validateState(stateIn) { return checkedState(stateIn) !== null; }
  function getSummary(stateIn) {
    const s = checkedState(stateIn);
    if (!s) return deepFreeze({ ok: false, reason: 'invalid-state' });
    return deepFreeze(Object.assign({ ok: true, moduleId: MODULE_ID, version: VERSION, receiptCount: s.receipts.length }, summaryOf(s)));
  }
  function snapshotState(stateIn) {
    const s = checkedState(stateIn);
    if (!s) return deepFreeze({ ok: false, reason: 'invalid-state', snapshot: null });
    return deepFreeze({ ok: true, reason: null, snapshot: Object.assign({ kind: 'snapshot' }, s) });
  }
  function restoreState(snapshotIn) {
    const snapIn = snapshotInput(snapshotIn);
    if (!isPlainSnap(snapIn) || snapIn.kind !== 'snapshot') return result(false, 'invalid-snapshot', null);
    const state = {};
    for (const k of Object.keys(snapIn)) if (k !== 'kind') state[k] = snapIn[k];
    if (!validateStateData(state)) return result(false, 'invalid-snapshot', null);
    return result(true, null, deepFreeze(state), { changed: true });
  }
  function listCatalog() { return deepFreeze(JSON.parse(JSON.stringify(CATALOG))); }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, CATALOG,
    createState, validateState, getSummary, apply, preview,
    snapshotState, restoreState, listCatalog,
  });

});
