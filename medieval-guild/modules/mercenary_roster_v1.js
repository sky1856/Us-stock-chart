'use strict';
/**
 * mercenary_roster_v1 — 용병 고용(최대 2)/특성/해고/장비 내구·수리 순수 로직.
 * 골드 원장은 소유하지 않는다. 고용·해고(퇴직금)·수리는 호스트 원장이
 * 발급한 영수증 전문(hostReceipt)이 계산 비용과 정확히 일치할 때만 반영된다.
 * 영수증 발급 진위는 호스트 신뢰 경계이며, 이 모듈은 owner/action/대상/
 * 금액/일자 결합과 receiptId 재사용을 fail-closed로 막는다.
 * 특성 효과는 투영(projection)일 뿐 전투 적용(applied)은 호스트 몫이다.
 * 결정론·입력 무변형·반환 동결. 모든 입력은 descriptor 스냅샷으로 읽어
 * getter를 호출하지 않는다(getter/숨은키/심볼/프록시 = 거부).
 * 실패 시 입력 state 동일 참조, 손상 state면 state:null.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MercenaryRosterV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'mercenary_roster_v1';
  const VERSION = '1.0.0';
  const MAX_HIRED = 2;
  const MAX_DURABILITY = 100;
  const MAX_RECEIPTS = 10000;
  const MAX_DISMISSALS = 1000;
  const RECEIPT_SOURCE = 'host_ledger';
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    maxHired: MAX_HIRED, ownsGoldLedger: false, ownsCombatLedger: false,
    receiptRequiredForPaidAction: true, traitProjectionOnly: true,
    getterFailClosed: true,
  });
  // 특성: 효과 bp(100bp=1%) 투영. 장비 파손(내구 0)이면 비활성.
  const TRAITS = Object.freeze([
    trait('iron_wall', '철벽', { defenseBp: 1200 }),
    trait('keen_edge', '예리한 칼날', { attackBp: 1000, critBp: 500 }),
    trait('swift_boots', '재빠른 발걸음', { moveSpeedBp: 1000, dodgeBp: 500 }),
    trait('field_medic', '야전 의무병', { healBp: 1500 }),
    trait('scavenger', '전리품 사냥꾼', { dropRateBp: 1000 }),
    trait('lantern_keeper', '등불지기', { lanternRadiusBp: 1500, fearResistBp: 1000 }),
  ]);
  function trait(id, labelKo, effectsBp) {
    return Object.freeze({ id, labelKo, effectsBp: Object.freeze({ ...effectsBp }) });
  }
  const TRAIT_BY_ID = new Map(TRAITS.map((t) => [t.id, t]));
  // 후보: 고용비/일당/수리 단가(내구 1당 골드)는 테스트 가설 수치.
  const CANDIDATES = Object.freeze([
    cand('bram_shield', '브람', 'warrior', 'iron_wall', 300, 40, 2),
    cand('sera_blade', '세라', 'rogue', 'keen_edge', 350, 45, 2),
    cand('tomo_runner', '토모', 'ranger', 'swift_boots', 250, 35, 1),
    cand('mira_medic', '미라', 'mage', 'field_medic', 400, 55, 3),
    cand('gob_scavenger', '고브', 'rogue', 'scavenger', 200, 30, 1),
    cand('elias_lantern', '엘리아스', 'mage', 'lantern_keeper', 380, 50, 3),
  ]);
  function cand(id, labelKo, classId, traitId, hireCostGold, wagePerDayGold, repairGoldPerPoint) {
    return Object.freeze({ id, labelKo, classId, traitId, hireCostGold, wagePerDayGold, repairGoldPerPoint });
  }
  const CAND_BY_ID = new Map(CANDIDATES.map((c) => [c.id, c]));
  const SEVERANCE_DAYS = 3; // 해고 퇴직금 = 일당 * 3
  const BROKEN_REPAIR_MULTIPLIER = 2; // 내구 0 파손 수리 단가 배수

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  const ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
  const RECEIPT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
  const isId = (v) => typeof v === 'string' && ID_RE.test(v);
  const isReceiptId = (v) => typeof v === 'string' && RECEIPT_ID_RE.test(v);
  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  // descriptor 스냅샷: getter를 호출하지 않고 data descriptor만 복사.
  function snap(v, keys) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return null;
      if (Object.getOwnPropertySymbols(v).length !== 0) return null;
      const d = Object.getOwnPropertyDescriptors(v);
      if (Object.keys(d).length !== keys.length) return null;
      const out = {};
      for (const k of keys) {
        const desc = d[k];
        if (!desc || !desc.enumerable || !('value' in desc)) return null;
        out[k] = desc.value;
      }
      return out;
    } catch { return null; }
  }
  function snapArray(v, max) {
    try {
      if (!Array.isArray(v)) return null;
      if (Object.getOwnPropertySymbols(v).length !== 0) return null;
      const d = Object.getOwnPropertyDescriptors(v);
      const len = d.length;
      if (!len || !('value' in len) || !isInt(len.value) || len.value < 0 || len.value > max) return null;
      if (Object.keys(d).length !== len.value + 1) return null;
      const out = [];
      for (let i = 0; i < len.value; i += 1) {
        const desc = d[String(i)];
        if (!desc || !desc.enumerable || !('value' in desc)) return null;
        out.push(desc.value);
      }
      return out;
    } catch { return null; }
  }
  function fail(state, reason, info) { return deepFreeze({ ok: false, reason, state, applied: false, ...(info ? { info } : {}) }); }
  function succeed(state, info) { return deepFreeze({ ok: true, reason: null, state, applied: false, ...(info ? { info } : {}) }); }

  const STATE_KEYS = ['schema', 'version', 'ownerId', 'revision', 'lastDayIndex', 'members', 'dismissals', 'processedReceiptIds'];
  const MEMBER_KEYS = ['mercenaryId', 'traitId', 'gearDurability', 'hiredDayIndex'];
  const DISMISSAL_KEYS = ['mercenaryId', 'dayIndex'];
  const RECEIPT_KEYS = ['receiptId', 'ownerId', 'action', 'mercenaryId', 'amountGold', 'dayIndex', 'source'];

  function parseState(raw) {
    const s = snap(raw, STATE_KEYS);
    if (!s || s.schema !== MODULE_ID || s.version !== VERSION) return null;
    if (!isReceiptId(s.ownerId) || !isInt(s.revision) || s.revision < 0) return null;
    if (!isInt(s.lastDayIndex) || s.lastDayIndex < 0) return null;
    const membersRaw = snapArray(s.members, MAX_HIRED);
    if (!membersRaw) return null;
    const members = [];
    const seen = new Set();
    for (const mRaw of membersRaw) {
      const m = snap(mRaw, MEMBER_KEYS);
      if (!m) return null;
      const c = CAND_BY_ID.get(m.mercenaryId);
      if (!c || m.traitId !== c.traitId) return null;
      if (!isInt(m.gearDurability) || m.gearDurability < 0 || m.gearDurability > MAX_DURABILITY) return null;
      if (!isInt(m.hiredDayIndex) || m.hiredDayIndex < 0 || m.hiredDayIndex > s.lastDayIndex) return null;
      if (seen.has(m.mercenaryId)) return null;
      seen.add(m.mercenaryId);
      members.push(m);
    }
    const disRaw = snapArray(s.dismissals, MAX_DISMISSALS);
    if (!disRaw) return null;
    const dismissals = [];
    for (const dRaw of disRaw) {
      const d = snap(dRaw, DISMISSAL_KEYS);
      if (!d || !CAND_BY_ID.has(d.mercenaryId)) return null;
      if (!isInt(d.dayIndex) || d.dayIndex < 0 || d.dayIndex > s.lastDayIndex) return null;
      if (seen.has(d.mercenaryId) && d.dayIndex >= (members.find((m) => m.mercenaryId === d.mercenaryId)?.hiredDayIndex ?? -1)) return null;
      dismissals.push(d);
    }
    const recRaw = snapArray(s.processedReceiptIds, MAX_RECEIPTS);
    if (!recRaw || recRaw.some((r) => !isReceiptId(r))) return null;
    if (new Set(recRaw).size !== recRaw.length) return null;
    // revision은 영수증/마모 등 모든 변경 횟수와 일치해야 한다(리플레이 정합의 하한).
    if (s.revision < recRaw.length) return null;
    return { ...s, members, dismissals, processedReceiptIds: recRaw.slice() };
  }
  function freezeState(s) {
    return deepFreeze({
      schema: MODULE_ID, version: VERSION, ownerId: s.ownerId, revision: s.revision,
      lastDayIndex: s.lastDayIndex,
      members: s.members.map((m) => ({ ...m })),
      dismissals: s.dismissals.map((d) => ({ ...d })),
      processedReceiptIds: s.processedReceiptIds.slice(),
    });
  }
  function createState(rawOpts) {
    const opts = snap(rawOpts, ['ownerId']);
    if (!opts || !isReceiptId(opts.ownerId)) return fail(null, 'invalid-owner');
    return succeed(freezeState({
      ownerId: opts.ownerId, revision: 0, lastDayIndex: 0,
      members: [], dismissals: [], processedReceiptIds: [],
    }));
  }
  function validateState(raw) {
    const s = parseState(raw);
    return deepFreeze({ ok: !!s, reason: s ? null : 'invalid-state', applied: false });
  }
  // 유료 행동 공통: 입력/영수증 결합 검사. 비용은 호출자가 계산해 넘긴다.
  function checkPaid(state, rawInput, inputKeys, action, expectedAmountGold) {
    const input = snap(rawInput, inputKeys);
    if (!input) return { error: 'invalid-input' };
    if (!CAND_BY_ID.has(input.mercenaryId)) return { error: 'unknown-mercenary' };
    if (!isInt(input.dayIndex) || input.dayIndex < state.lastDayIndex) return { error: 'day-regression' };
    const r = snap(input.hostReceipt, RECEIPT_KEYS);
    if (!r) return { error: 'host-receipt-required' };
    if (!isReceiptId(r.receiptId) || r.ownerId !== state.ownerId || r.action !== action
      || r.mercenaryId !== input.mercenaryId || r.dayIndex !== input.dayIndex
      || r.source !== RECEIPT_SOURCE) return { error: 'host-receipt-mismatch' };
    if (!isInt(r.amountGold) || r.amountGold !== expectedAmountGold) return { error: 'host-receipt-amount-mismatch' };
    if (state.processedReceiptIds.includes(r.receiptId)) return { error: 'receipt-replay' };
    if (state.processedReceiptIds.length >= MAX_RECEIPTS) return { error: 'receipt-log-full' };
    return { input, receipt: r };
  }
  function nextState(state, patch, receiptId, dayIndex) {
    return freezeState({
      ...state, ...patch,
      revision: state.revision + 1,
      lastDayIndex: Math.max(state.lastDayIndex, dayIndex),
      processedReceiptIds: receiptId
        ? [...state.processedReceiptIds, receiptId] : state.processedReceiptIds,
    });
  }

  function hire(rawState, rawInput) {
    const state = parseState(rawState);
    if (!state) return fail(null, 'invalid-state');
    const peek = snap(rawInput, ['mercenaryId', 'dayIndex', 'hostReceipt']);
    if (!peek) return fail(rawState, 'invalid-input');
    const cand = CAND_BY_ID.get(peek.mercenaryId);
    if (!cand) return fail(rawState, 'unknown-mercenary');
    if (state.members.some((m) => m.mercenaryId === cand.id)) return fail(rawState, 'already-hired');
    if (state.members.length >= MAX_HIRED) return fail(rawState, 'roster-full');
    // 해고 당일 재고용 금지(해고-재고용 내구 초기화 악용 차단).
    const lastDismissal = state.dismissals.filter((d) => d.mercenaryId === cand.id).pop();
    if (lastDismissal && isInt(peek.dayIndex) && peek.dayIndex <= lastDismissal.dayIndex) {
      return fail(rawState, 'rehire-same-day-forbidden');
    }
    const chk = checkPaid(state, rawInput, ['mercenaryId', 'dayIndex', 'hostReceipt'], 'hire', cand.hireCostGold);
    if (chk.error) return fail(rawState, chk.error);
    const members = [...state.members, {
      mercenaryId: cand.id, traitId: cand.traitId,
      gearDurability: MAX_DURABILITY, hiredDayIndex: chk.input.dayIndex,
    }].sort((a, b) => (a.mercenaryId < b.mercenaryId ? -1 : 1));
    return succeed(nextState(state, { members }, chk.receipt.receiptId, chk.input.dayIndex),
      { hired: cand.id, traitId: cand.traitId, hireCostGold: cand.hireCostGold, wagePerDayGold: cand.wagePerDayGold });
  }

  function dismiss(rawState, rawInput) {
    const state = parseState(rawState);
    if (!state) return fail(null, 'invalid-state');
    const peek = snap(rawInput, ['mercenaryId', 'dayIndex', 'hostReceipt']);
    if (!peek) return fail(rawState, 'invalid-input');
    const cand = CAND_BY_ID.get(peek.mercenaryId);
    if (!cand) return fail(rawState, 'unknown-mercenary');
    if (!state.members.some((m) => m.mercenaryId === cand.id)) return fail(rawState, 'not-hired');
    if (state.dismissals.length >= MAX_DISMISSALS) return fail(rawState, 'dismissal-log-full');
    const severanceGold = cand.wagePerDayGold * SEVERANCE_DAYS;
    const chk = checkPaid(state, rawInput, ['mercenaryId', 'dayIndex', 'hostReceipt'], 'dismiss', severanceGold);
    if (chk.error) return fail(rawState, chk.error);
    const members = state.members.filter((m) => m.mercenaryId !== cand.id);
    const dismissals = [...state.dismissals, { mercenaryId: cand.id, dayIndex: chk.input.dayIndex }];
    return succeed(nextState(state, { members, dismissals }, chk.receipt.receiptId, chk.input.dayIndex),
      { dismissed: cand.id, severanceGold });
  }

  // 마모는 무상 사건: 영수증 불필요하나 일자 역행/미고용/과량은 거부, 0에서 멈춤.
  function wearGear(rawState, rawInput) {
    const state = parseState(rawState);
    if (!state) return fail(null, 'invalid-state');
    const input = snap(rawInput, ['mercenaryId', 'amount', 'dayIndex']);
    if (!input) return fail(rawState, 'invalid-input');
    if (!CAND_BY_ID.has(input.mercenaryId)) return fail(rawState, 'unknown-mercenary');
    if (!isInt(input.amount) || input.amount < 1 || input.amount > MAX_DURABILITY) return fail(rawState, 'invalid-wear-amount');
    if (!isInt(input.dayIndex) || input.dayIndex < state.lastDayIndex) return fail(rawState, 'day-regression');
    const member = state.members.find((m) => m.mercenaryId === input.mercenaryId);
    if (!member) return fail(rawState, 'not-hired');
    const gearDurability = Math.max(0, member.gearDurability - input.amount);
    const members = state.members.map((m) => (m.mercenaryId === input.mercenaryId ? { ...m, gearDurability } : m));
    return succeed(nextState(state, { members }, null, input.dayIndex),
      { mercenaryId: input.mercenaryId, gearDurability, broken: gearDurability === 0 });
  }

  function repairCostGold(member) {
    const cand = CAND_BY_ID.get(member.mercenaryId);
    const missing = MAX_DURABILITY - member.gearDurability;
    const perPoint = cand.repairGoldPerPoint * (member.gearDurability === 0 ? BROKEN_REPAIR_MULTIPLIER : 1);
    return missing * perPoint;
  }
  function quoteRepair(rawState, rawInput) {
    const state = parseState(rawState);
    if (!state) return fail(null, 'invalid-state');
    const input = snap(rawInput, ['mercenaryId']);
    if (!input) return fail(rawState, 'invalid-input');
    const member = state.members.find((m) => m.mercenaryId === input.mercenaryId);
    if (!member) return fail(rawState, CAND_BY_ID.has(input.mercenaryId) ? 'not-hired' : 'unknown-mercenary');
    return succeed(rawState, {
      mercenaryId: input.mercenaryId, gearDurability: member.gearDurability,
      broken: member.gearDurability === 0, repairCostGold: repairCostGold(member),
    });
  }
  // 수리는 전량 복구만(부분 수리 없음). 만내구 수리 거부.
  function repairGear(rawState, rawInput) {
    const state = parseState(rawState);
    if (!state) return fail(null, 'invalid-state');
    const peek = snap(rawInput, ['mercenaryId', 'dayIndex', 'hostReceipt']);
    if (!peek) return fail(rawState, 'invalid-input');
    const member = state.members.find((m) => m.mercenaryId === peek.mercenaryId);
    if (!member) return fail(rawState, CAND_BY_ID.has(peek.mercenaryId) ? 'not-hired' : 'unknown-mercenary');
    if (member.gearDurability >= MAX_DURABILITY) return fail(rawState, 'already-full-durability');
    const cost = repairCostGold(member);
    const chk = checkPaid(state, rawInput, ['mercenaryId', 'dayIndex', 'hostReceipt'], 'repair', cost);
    if (chk.error) return fail(rawState, chk.error);
    const members = state.members.map((m) => (m.mercenaryId === peek.mercenaryId
      ? { ...m, gearDurability: MAX_DURABILITY } : m));
    return succeed(nextState(state, { members }, chk.receipt.receiptId, chk.input.dayIndex),
      { mercenaryId: peek.mercenaryId, gearDurability: MAX_DURABILITY, repairCostGold: cost });
  }

  // 특성 합산 투영. 파손 장비 용병의 특성은 비활성. applied:false 고정.
  function summarizeRoster(rawState) {
    const state = parseState(rawState);
    if (!state) return fail(null, 'invalid-state');
    const effectsBp = {};
    const members = state.members.map((m) => {
      const traitDef = TRAIT_BY_ID.get(m.traitId);
      const active = m.gearDurability > 0;
      if (active) {
        for (const [k, v] of Object.entries(traitDef.effectsBp)) effectsBp[k] = (effectsBp[k] || 0) + v;
      }
      return {
        mercenaryId: m.mercenaryId, traitId: m.traitId, traitActive: active,
        gearDurability: m.gearDurability, broken: m.gearDurability === 0,
        wagePerDayGold: CAND_BY_ID.get(m.mercenaryId).wagePerDayGold,
      };
    });
    return deepFreeze({
      ok: true, reason: null, applied: false, previewOnly: true,
      hiredCount: members.length, maxHired: MAX_HIRED, members,
      traitEffectsBp: effectsBp,
      totalWagePerDayGold: members.reduce((a, m) => a + m.wagePerDayGold, 0),
    });
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, MAX_HIRED, MAX_DURABILITY,
    SEVERANCE_DAYS, BROKEN_REPAIR_MULTIPLIER, RECEIPT_SOURCE,
    listTraits: () => TRAITS,
    getTrait: (id) => (typeof id === 'string' ? TRAIT_BY_ID.get(id) || null : null),
    listCandidates: () => CANDIDATES,
    getCandidate: (id) => (typeof id === 'string' ? CAND_BY_ID.get(id) || null : null),
    createState, validateState, hire, dismiss, wearGear, quoteRepair, repairGear, summarizeRoster,
  });
});
