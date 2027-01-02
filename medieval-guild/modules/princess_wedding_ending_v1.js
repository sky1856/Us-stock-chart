'use strict';
/**
 * princess_wedding_ending_v1 — 아르덴 공주 결혼식 엔딩 준비/서약/확정 (순수 모듈 v1)
 * 순수 input->return, DOM/난수/시계/IO 없음. getter/proxy/sparse는
 * descriptor snapshot으로 fail-closed, 영수증(receiptId) 멱등,
 * preview 지급 0(영수증 미소모). 입력 무변형, 반환 deep-freeze.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PrincessWeddingEndingV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {

  const STEPS = Object.freeze(['royal_consent', 'ring_forged', 'chapel_prepared', 'vows_exchanged', 'feast_held']);
  const VOWS = Object.freeze([
    Object.freeze({ id: 'lantern_vow', blessing: 30, reputation: 20 }),
    Object.freeze({ id: 'sword_vow', blessing: 20, reputation: 35 }),
    Object.freeze({ id: 'dawn_vow', blessing: 25, reputation: 25 }),
  ]);
  const DOWRY_GOLD = 1000;
  const CATALOG = Object.freeze({ steps: STEPS, vows: VOWS, dowryGold: DOWRY_GOLD });
  const STATE_KEYS = ['schema', 'version', 'completedSteps', 'vowId', 'blessing',
    'dowryClaimed', 'endingId', 'receipts'];
  const vowById = (id) => VOWS.find((v) => v.id === id) || null;
  function initialFields() {
    return { completedSteps: [], vowId: null, blessing: 0, dowryClaimed: false, endingId: null };
  }
  function validateDomain(s) {
    if (!exactKeys(s, STATE_KEYS)) return false;
    if (!Array.isArray(s.completedSteps) || s.completedSteps.length > STEPS.length) return false;
    for (let i = 0; i < s.completedSteps.length; i += 1) {
      if (s.completedSteps[i] !== STEPS[i]) return false; // prefix chain only
    }
    if (s.vowId !== null && !vowById(s.vowId)) return false;
    if (s.completedSteps.includes('vows_exchanged') && s.vowId === null) return false;
    const finalized = s.endingId !== null;
    if (finalized && s.endingId !== 'arden_wedding') return false;
    if (finalized !== s.dowryClaimed) return false;
    if (finalized && s.completedSteps.length !== STEPS.length) return false;
    const expectedBlessing = finalized ? vowById(s.vowId).blessing : 0;
    return isInt(s.blessing, 0, 1000) && s.blessing === expectedBlessing
      && typeof s.dowryClaimed === 'boolean';
  }
  function fieldsOf(s, patch) {
    return Object.assign({
      completedSteps: s.completedSteps.slice(), vowId: s.vowId, blessing: s.blessing,
      dowryClaimed: s.dowryClaimed, endingId: s.endingId,
    }, patch);
  }
  function planOp(s, op) {
    if (op.kind === 'complete_step') {
      const idx = STEPS.indexOf(op.stepId);
      if (!exactKeys(op, ['kind', 'receiptId', 'stepId']) || idx < 0) return { error: 'invalid-operation' };
      if (idx < s.completedSteps.length) {
        return { changed: false, fields: fieldsOf(s, {}), payout: { gold: 0, essence: 0, reputation: 0 }, info: { stepId: op.stepId, alreadyCompleted: true } };
      }
      if (idx > s.completedSteps.length) {
        return { error: 'out-of-order', info: { expectedStepId: STEPS[s.completedSteps.length] } };
      }
      if (op.stepId === 'vows_exchanged' && s.vowId === null) return { error: 'vow-required' };
      return { changed: true,
        fields: fieldsOf(s, { completedSteps: s.completedSteps.concat([op.stepId]) }),
        payout: { gold: 0, essence: 0, reputation: 2 }, info: { stepId: op.stepId } };
    }
    if (op.kind === 'choose_vow') {
      const v = vowById(op.vowId);
      if (!exactKeys(op, ['kind', 'receiptId', 'vowId']) || !v) return { error: 'invalid-operation' };
      if (s.completedSteps.includes('vows_exchanged')) return { error: 'vow-locked' };
      if (s.vowId === v.id) {
        return { changed: false, fields: fieldsOf(s, {}), payout: { gold: 0, essence: 0, reputation: 0 }, info: { vowId: v.id } };
      }
      return { changed: true, fields: fieldsOf(s, { vowId: v.id }),
        payout: { gold: 0, essence: 0, reputation: 0 }, info: { vowId: v.id, previousVowId: s.vowId } };
    }
    if (op.kind === 'finalize_ending') {
      if (!exactKeys(op, ['kind', 'receiptId'])) return { error: 'invalid-operation' };
      if (s.endingId !== null) {
        return { changed: false, fields: fieldsOf(s, {}), payout: { gold: 0, essence: 0, reputation: 0 }, info: { endingId: s.endingId, alreadyFinalized: true } };
      }
      if (s.completedSteps.length !== STEPS.length) {
        return { error: 'steps-incomplete', info: { remainingStepIds: STEPS.slice(s.completedSteps.length) } };
      }
      const v = vowById(s.vowId);
      return { changed: true,
        fields: fieldsOf(s, { blessing: v.blessing, dowryClaimed: true, endingId: 'arden_wedding' }),
        payout: { gold: DOWRY_GOLD, essence: 0, reputation: v.reputation },
        info: { endingId: 'arden_wedding', vowId: v.id, blessing: v.blessing } };
    }
    return { error: 'unknown-operation' };
  }
  function summaryOf(s) {
    return {
      completedSteps: s.completedSteps.slice(),
      nextStepId: s.completedSteps.length < STEPS.length ? STEPS[s.completedSteps.length] : null,
      vowId: s.vowId, blessing: s.blessing, dowryClaimed: s.dowryClaimed,
      endingId: s.endingId, married: s.endingId === 'arden_wedding',
      progressBp: Math.floor((s.completedSteps.length * 10000) / STEPS.length),
    };
  }

  const MODULE_ID = 'princess_wedding_ending_v1';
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
