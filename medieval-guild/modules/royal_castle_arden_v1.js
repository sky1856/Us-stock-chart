'use strict';
/**
 * royal_castle_arden_v1 — 왕성 아르덴 구역 해금/방 복원/알현 (순수 모듈 v1)
 * 순수 input->return, DOM/난수/시계/IO 없음. getter/proxy/sparse는
 * descriptor snapshot으로 fail-closed, 영수증(receiptId) 멱등,
 * preview 지급 0(영수증 미소모). 입력 무변형, 반환 deep-freeze.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RoyalCastleArdenV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {

  const ZONES = Object.freeze([
    Object.freeze({ id: 'outer_gate', unlockCost: 0 }),
    Object.freeze({ id: 'courtyard', unlockCost: 50 }),
    Object.freeze({ id: 'great_hall', unlockCost: 120 }),
    Object.freeze({ id: 'royal_chamber', unlockCost: 200 }),
    Object.freeze({ id: 'chapel', unlockCost: 150 }),
    Object.freeze({ id: 'treasury_vault', unlockCost: 400 }),
  ]);
  const ROOMS = Object.freeze([
    Object.freeze({ id: 'gatehouse', zoneId: 'outer_gate', cost: 40, reputation: 2 }),
    Object.freeze({ id: 'stables', zoneId: 'courtyard', cost: 70, reputation: 3 }),
    Object.freeze({ id: 'throne_room', zoneId: 'great_hall', cost: 200, reputation: 10 }),
    Object.freeze({ id: 'banquet_hall', zoneId: 'great_hall', cost: 160, reputation: 6 }),
    Object.freeze({ id: 'king_bedchamber', zoneId: 'royal_chamber', cost: 180, reputation: 8 }),
    Object.freeze({ id: 'arden_chamber', zoneId: 'royal_chamber', cost: 180, reputation: 8 }),
    Object.freeze({ id: 'wedding_chapel', zoneId: 'chapel', cost: 220, reputation: 12 }),
    Object.freeze({ id: 'vault_annex', zoneId: 'treasury_vault', cost: 300, reputation: 5 }),
  ]);
  const TOPICS = Object.freeze([
    Object.freeze({ id: 'petitioners', gold: 30 }),
    Object.freeze({ id: 'merchants', gold: 60 }),
    Object.freeze({ id: 'knights', gold: 45 }),
  ]);
  const CATALOG = Object.freeze({ zones: ZONES, rooms: ROOMS, topics: TOPICS });
  const STATE_KEYS = ['schema', 'version', 'unlockedZones', 'restoredRooms',
    'reputation', 'audiences', 'treasuryGold', 'receipts'];
  const zoneIndex = (id) => ZONES.findIndex((z) => z.id === id);
  const roomById = (id) => ROOMS.find((r) => r.id === id) || null;
  function initialFields() {
    return { unlockedZones: ['outer_gate'], restoredRooms: [], reputation: 0, audiences: 0, treasuryGold: 200 };
  }
  function validateDomain(s) {
    if (!exactKeys(s, STATE_KEYS)) return false;
    if (!Array.isArray(s.unlockedZones) || s.unlockedZones.length < 1 || s.unlockedZones.length > ZONES.length) return false;
    for (let i = 0; i < s.unlockedZones.length; i += 1) {
      if (s.unlockedZones[i] !== ZONES[i].id) return false; // prefix chain only
    }
    if (!Array.isArray(s.restoredRooms) || new Set(s.restoredRooms).size !== s.restoredRooms.length) return false;
    let roomRep = 0;
    for (const id of s.restoredRooms) {
      const r = roomById(id);
      if (!r || !s.unlockedZones.includes(r.zoneId)) return false;
      roomRep += r.reputation;
    }
    return isInt(s.reputation, 0, 1000000) && s.reputation >= roomRep
      && isInt(s.audiences, 0, 100) && isInt(s.treasuryGold, 0, 100000000);
  }
  function fieldsOf(s, patch) {
    return Object.assign({
      unlockedZones: s.unlockedZones.slice(), restoredRooms: s.restoredRooms.slice(),
      reputation: s.reputation, audiences: s.audiences, treasuryGold: s.treasuryGold,
    }, patch);
  }
  function planOp(s, op) {
    if (op.kind === 'unlock_zone') {
      const idx = zoneIndex(op.zoneId);
      if (!exactKeys(op, ['kind', 'receiptId', 'zoneId']) || idx < 0) return { error: 'invalid-operation' };
      if (s.unlockedZones.includes(op.zoneId)) {
        return { changed: false, fields: fieldsOf(s, {}), payout: { gold: 0, essence: 0, reputation: 0 }, info: { zoneId: op.zoneId, alreadyUnlocked: true } };
      }
      if (idx !== s.unlockedZones.length) {
        return { error: 'zone-locked', info: { expectedZoneId: ZONES[s.unlockedZones.length].id } };
      }
      const cost = ZONES[idx].unlockCost;
      if (s.treasuryGold < cost) return { error: 'insufficient-gold', info: { cost } };
      return { changed: true,
        fields: fieldsOf(s, { unlockedZones: s.unlockedZones.concat([op.zoneId]), treasuryGold: s.treasuryGold - cost }),
        payout: { gold: 0, essence: 0, reputation: 0 }, info: { zoneId: op.zoneId, spentGold: cost } };
    }
    if (op.kind === 'restore_room') {
      const r = roomById(op.roomId);
      if (!exactKeys(op, ['kind', 'receiptId', 'roomId']) || !r) return { error: 'invalid-operation' };
      if (s.restoredRooms.includes(r.id)) {
        return { changed: false, fields: fieldsOf(s, {}), payout: { gold: 0, essence: 0, reputation: 0 }, info: { roomId: r.id, alreadyRestored: true } };
      }
      if (!s.unlockedZones.includes(r.zoneId)) return { error: 'zone-locked', info: { zoneId: r.zoneId } };
      if (s.treasuryGold < r.cost) return { error: 'insufficient-gold', info: { cost: r.cost } };
      return { changed: true,
        fields: fieldsOf(s, { restoredRooms: s.restoredRooms.concat([r.id]), treasuryGold: s.treasuryGold - r.cost, reputation: s.reputation + r.reputation }),
        payout: { gold: 0, essence: 0, reputation: r.reputation }, info: { roomId: r.id, spentGold: r.cost } };
    }
    if (op.kind === 'hold_audience') {
      const t = TOPICS.find((x) => x.id === op.topicId);
      if (!exactKeys(op, ['kind', 'receiptId', 'topicId']) || !t) return { error: 'invalid-operation' };
      if (!s.restoredRooms.includes('throne_room')) return { error: 'throne-room-required' };
      if (s.audiences >= 100) return { error: 'audience-capacity' };
      const gold = Math.max(5, t.gold - s.audiences * 2);
      return { changed: true,
        fields: fieldsOf(s, { treasuryGold: s.treasuryGold + gold, reputation: s.reputation + 1, audiences: s.audiences + 1 }),
        payout: { gold, essence: 0, reputation: 1 }, info: { topicId: t.id } };
    }
    if (op.kind === 'grant_funds') {
      if (!exactKeys(op, ['kind', 'receiptId', 'gold']) || !isInt(op.gold, 1, 10000)) return { error: 'invalid-operation' };
      return { changed: true, fields: fieldsOf(s, { treasuryGold: s.treasuryGold + op.gold }),
        payout: { gold: op.gold, essence: 0, reputation: 0 }, info: { grantedGold: op.gold } };
    }
    return { error: 'unknown-operation' };
  }
  function summaryOf(s) {
    return {
      unlockedZones: s.unlockedZones.slice(),
      nextZoneId: s.unlockedZones.length < ZONES.length ? ZONES[s.unlockedZones.length].id : null,
      restoredRooms: s.restoredRooms.slice(),
      restorableRoomIds: ROOMS.filter((r) => s.unlockedZones.includes(r.zoneId) && !s.restoredRooms.includes(r.id)).map((r) => r.id),
      reputation: s.reputation, audiences: s.audiences, treasuryGold: s.treasuryGold,
      throneRoomReady: s.restoredRooms.includes('throne_room'),
      weddingChapelReady: s.restoredRooms.includes('wedding_chapel'),
    };
  }

  const MODULE_ID = 'royal_castle_arden_v1';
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
