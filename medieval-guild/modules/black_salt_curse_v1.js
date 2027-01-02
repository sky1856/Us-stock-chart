'use strict';
/**
 * black_salt_curse_v1 — 검은소금 저주 단계/정화/봉인 (순수 모듈 v1)
 * 순수 input->return, DOM/난수/시계/IO 없음. getter/proxy/sparse는
 * descriptor snapshot으로 fail-closed, 영수증(receiptId) 멱등,
 * preview 지급 0(영수증 미소모). 입력 무변형, 반환 deep-freeze.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlackSaltCurseV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {

  const CATALOG = Object.freeze({
    sources: Object.freeze(['demon_breath', 'black_salt_ingest', 'cursed_relic', 'abyss_well']),
    methods: Object.freeze([
      Object.freeze({ id: 'lantern_light', multiplier: 1 }),
      Object.freeze({ id: 'dawn_prayer', multiplier: 1 }),
      Object.freeze({ id: 'holy_salt', multiplier: 2 }),
    ]),
    stages: Object.freeze([
      Object.freeze({ id: 'none', min: 0 }), Object.freeze({ id: 'whisper', min: 1 }),
      Object.freeze({ id: 'stain', min: 25 }), Object.freeze({ id: 'hunger', min: 50 }),
      Object.freeze({ id: 'devouring', min: 75 }), Object.freeze({ id: 'consumed', min: 100 }),
    ]),
  });
  const STATE_KEYS = ['schema', 'version', 'curse', 'purifiedTotal', 'essenceTotal',
    'sealed', 'inflictCount', 'purifyCount', 'receipts'];
  function stageOf(curse) {
    let cur = CATALOG.stages[0];
    for (const s of CATALOG.stages) if (curse >= s.min) cur = s;
    return cur.id;
  }
  function initialFields() {
    return { curse: 0, purifiedTotal: 0, essenceTotal: 0, sealed: false, inflictCount: 0, purifyCount: 0 };
  }
  function validateDomain(s) {
    return exactKeys(s, STATE_KEYS) && isInt(s.curse, 0, 100)
      && isInt(s.purifiedTotal, 0, 1000000) && isInt(s.essenceTotal, 0, 1000000)
      && typeof s.sealed === 'boolean'
      && isInt(s.inflictCount, 0, 1000000) && isInt(s.purifyCount, 0, 1000000)
      && s.essenceTotal <= Math.floor(s.purifiedTotal / 5) + s.purifyCount;
  }
  function fieldsOf(s, patch) {
    return Object.assign({
      curse: s.curse, purifiedTotal: s.purifiedTotal, essenceTotal: s.essenceTotal,
      sealed: s.sealed, inflictCount: s.inflictCount, purifyCount: s.purifyCount,
    }, patch);
  }
  function planOp(s, op) {
    if (op.kind === 'inflict') {
      if (!exactKeys(op, ['kind', 'receiptId', 'amount', 'sourceId'])
        || !isInt(op.amount, 1, 50) || !CATALOG.sources.includes(op.sourceId)) return { error: 'invalid-operation' };
      if (s.sealed) return { error: 'curse-sealed' };
      const applied = Math.min(op.amount, 100 - s.curse);
      return {
        changed: applied > 0,
        fields: fieldsOf(s, { curse: s.curse + applied, inflictCount: s.inflictCount + (applied > 0 ? 1 : 0) }),
        payout: { gold: 0, essence: 0, reputation: 0 },
        info: { applied, stage: stageOf(s.curse + applied) },
      };
    }
    if (op.kind === 'purify') {
      const method = CATALOG.methods.find((m) => m.id === op.methodId);
      if (!exactKeys(op, ['kind', 'receiptId', 'amount', 'methodId'])
        || !isInt(op.amount, 1, 50) || !method) return { error: 'invalid-operation' };
      const reduction = Math.min(s.curse, op.amount * method.multiplier);
      const essence = Math.floor(reduction / 5);
      return {
        changed: reduction > 0,
        fields: fieldsOf(s, {
          curse: s.curse - reduction, purifiedTotal: s.purifiedTotal + reduction,
          essenceTotal: s.essenceTotal + essence,
          purifyCount: s.purifyCount + (reduction > 0 ? 1 : 0),
        }),
        payout: { gold: 0, essence, reputation: 0 },
        info: { reduction, stage: stageOf(s.curse - reduction) },
      };
    }
    if (op.kind === 'seal' || op.kind === 'unseal') {
      if (!exactKeys(op, ['kind', 'receiptId'])) return { error: 'invalid-operation' };
      if (op.kind === 'seal') {
        if (s.sealed) return { changed: false, fields: fieldsOf(s, {}), payout: { gold: 0, essence: 0, reputation: 0 }, info: { sealed: true } };
        return { changed: true, fields: fieldsOf(s, { sealed: true }), payout: { gold: 0, essence: 0, reputation: 1 }, info: { sealed: true } };
      }
      if (!s.sealed) return { error: 'not-sealed' };
      return { changed: true, fields: fieldsOf(s, { sealed: false }), payout: { gold: 0, essence: 0, reputation: 0 }, info: { sealed: false } };
    }
    return { error: 'unknown-operation' };
  }
  function summaryOf(s) {
    return {
      curse: s.curse, stage: stageOf(s.curse), sealed: s.sealed,
      purifiedTotal: s.purifiedTotal, essenceTotal: s.essenceTotal,
      inflictCount: s.inflictCount, purifyCount: s.purifyCount,
      maxHpPenaltyBp: s.curse * 30, attackBonusBp: s.curse * 20,
      consumed: s.curse >= 100,
    };
  }

  const MODULE_ID = 'black_salt_curse_v1';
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
