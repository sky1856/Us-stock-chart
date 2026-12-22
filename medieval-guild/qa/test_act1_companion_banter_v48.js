// HHH5 QA — run with: node medieval-guild/qa/test_act1_companion_banter_v48.js
import assert from 'node:assert/strict';
import {
  BANTER_LINES, COMPANIONS, CONTEXTS, GLOBAL_GAP_MS, MAX_PROCESSED_EVENTS,
  createBanterState, getLine, listLines, planBanter, validateCatalog,
  validateLine, validateState, pruneProcessedEventIds, BANTER_LEDGER_KIND,
} from '../src/rpg/act1_companion_banter_v48.js';

let pass = 0;
let fail = 0;
function check(name, fn) {
  try { fn(); pass += 1; } catch (err) { fail += 1; console.error(`FAIL ${name}: ${err.message}`); }
}

check('catalog is exactly 36 lines, 3 companions x 3 contexts x 4', () => {
  assert.equal(BANTER_LINES.length, 36);
  assert.equal(validateCatalog().ok, true);
  for (const c of COMPANIONS) {
    for (const ctx of CONTEXTS) {
      assert.equal(listLines({ companionId: c.id, context: ctx }).length, 4);
    }
  }
});

check('ids and texts are unique, Korean, short', () => {
  assert.equal(new Set(BANTER_LINES.map((l) => l.id)).size, 36);
  assert.equal(new Set(BANTER_LINES.map((l) => l.text)).size, 36);
  for (const l of BANTER_LINES) {
    assert.match(l.text, /[가-힣]/);
    assert.ok(l.text.length <= 48);
    assert.equal(validateLine(l).ok, true);
    assert.equal(getLine(l.id), l);
  }
});

check('canonical companion/class mapping, archer/paladin rejected', () => {
  assert.deepEqual(COMPANIONS.map((c) => [c.id, c.classId]),
    [['korvan', 'warrior'], ['ria', 'ranger'], ['asel', 'mage']]);
  const s = createBanterState();
  for (const bad of ['archer', 'paladin', 'constructor', '__proto__', 42, null]) {
    assert.equal(planBanter({ companionId: bad, context: 'field', nowMs: 0, state: s }).ok, false);
  }
});

check('rotation: four field lines cycle without repeat, then cooldown blocks', () => {
  let state = createBanterState();
  const seen = [];
  let now = 1000000;
  for (let i = 0; i < 4; i += 1) {
    const r = planBanter({ companionId: 'ria', context: 'field', nowMs: now, eventId: `evt:${i}`, state });
    assert.equal(r.ok, true);
    seen.push(r.line.id);
    state = r.nextState;
    now += GLOBAL_GAP_MS;
  }
  assert.equal(new Set(seen).size, 4);
  // All four shown within the last minute: only the 60s-cooldown danger line
  // is back exactly at its boundary; the rest stay blocked (see below).
  const boundary = planBanter({ companionId: 'ria', context: 'field', nowMs: now, eventId: 'evt:4', state });
  assert.equal(boundary.ok, true);
  assert.equal(boundary.line.trigger, 'danger');
  const allCooling = createBanterState();
  for (const l of listLines({ companionId: 'ria', context: 'field' })) {
    allCooling.lastShownMsById[l.id] = 1000000;
  }
  const blocked = planBanter({
    companionId: 'ria', context: 'field', nowMs: 1001000, eventId: 'evt:5', state: allCooling,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'cooldown');
  assert.equal(blocked.line, null);
  assert.ok(blocked.retryAfterMs > 0);
});

check('cooldown expiry boundary: exactly cooldownMs later is eligible', () => {
  const line = getLine('banter:korvan:combat:engage');
  const state = createBanterState();
  state.lastShownMsById[line.id] = 100000;
  const before = planBanter({
    companionId: 'korvan', context: 'combat', trigger: 'engage',
    nowMs: 100000 + line.cooldownMs - 1, state,
  });
  assert.equal(before.ok, false);
  assert.equal(before.retryAfterMs, 1);
  const at = planBanter({
    companionId: 'korvan', context: 'combat', trigger: 'engage',
    nowMs: 100000 + line.cooldownMs, state,
  });
  assert.equal(at.ok, true);
  assert.equal(at.line.id, line.id);
});

check('duplicate eventId never shows twice, even after reconnect (state round-trip)', () => {
  const first = planBanter({
    companionId: 'asel', context: 'shrine', trigger: 'pray',
    nowMs: 500000, eventId: 'shrine:visit:1', state: createBanterState(),
  });
  assert.equal(first.ok, true);
  const restored = JSON.parse(JSON.stringify(first.nextState));
  const again = planBanter({
    companionId: 'asel', context: 'shrine', trigger: 'pray',
    nowMs: 500000 + 999999, eventId: 'shrine:visit:1', state: restored,
  });
  assert.equal(again.ok, false);
  assert.equal(again.duplicate, true);
  assert.equal(again.line, null);
  assert.deepEqual(again.nextState, restored);
});

check('global gap: same companion cannot speak twice inside the gap, others can', () => {
  const first = planBanter({
    companionId: 'korvan', context: 'field', nowMs: 200000, eventId: 'g:1', state: createBanterState(),
  });
  assert.equal(first.ok, true);
  const tooSoon = planBanter({
    companionId: 'korvan', context: 'combat', nowMs: 200000 + GLOBAL_GAP_MS - 1,
    eventId: 'g:2', state: first.nextState,
  });
  assert.equal(tooSoon.ok, false);
  assert.equal(tooSoon.reason, 'global-gap');
  assert.equal(tooSoon.retryAfterMs, 1);
  const other = planBanter({
    companionId: 'ria', context: 'combat', nowMs: 200001, eventId: 'g:3', state: first.nextState,
  });
  assert.equal(other.ok, true);
});

check('input state is never mutated', () => {
  const state = createBanterState();
  const frozen = JSON.stringify(state);
  const r = planBanter({ companionId: 'ria', context: 'shrine', nowMs: 300000, eventId: 'm:1', state });
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(state), frozen);
  assert.notEqual(r.nextState, state);
});

check('trigger must belong to the context; unknown context rejected', () => {
  const s = createBanterState();
  assert.equal(planBanter({ companionId: 'ria', context: 'field', trigger: 'boss', nowMs: 0, state: s }).reason, 'trigger-mismatch');
  assert.equal(planBanter({ companionId: 'ria', context: 'dungeon', nowMs: 0, state: s }).reason, 'context-unknown');
  assert.deepEqual(listLines({ companionId: 'ria', context: 'field', trigger: 'boss' }), []);
  assert.deepEqual(listLines({ companionId: 'nobody' }), []);
});

check('processed-event ledger rolls instead of stopping banter', () => {
  const state = createBanterState();
  state.processedEventIds = Array.from({ length: MAX_PROCESSED_EVENTS }, (_, i) => `evt:${i}`);
  const r = planBanter({ companionId: 'ria', context: 'field', nowMs: 0, eventId: 'evt:new', state });
  assert.equal(r.ok, true);
  assert.equal(r.ledgerKind, BANTER_LEDGER_KIND);
  assert.equal(r.prunedEventCount, 1);
  assert.equal(r.nextState.processedEventIds.length, MAX_PROCESSED_EVENTS);
  assert.equal(r.nextState.processedEventIds[0], 'evt:1');
  assert.equal(r.nextState.processedEventIds.at(-1), 'evt:new');
  // 최근 이벤트 중복은 여전히 차단된다.
  const dup = planBanter({ companionId: 'ria', context: 'field', nowMs: 100000, eventId: 'evt:new', state: r.nextState });
  assert.equal(dup.duplicate, true);
  // 정리 헬퍼: 위조 입력은 null, 정상 입력은 최근 128건만.
  assert.equal(pruneProcessedEventIds(['evt:1', 'evt:1']), null);
  assert.equal(pruneProcessedEventIds(Array.from({ length: 200 }, (_, i) => `evt:${i}`)).length, MAX_PROCESSED_EVENTS);
});

check('forged state rejected: unknown line, future time, duplicate recent, bad version', () => {
  const base = createBanterState();
  const cases = [
    { ...base, lastShownMsById: { 'banter:fake:field:depart': 0 } },
    { ...base, lastShownMsById: { 'banter:ria:field:depart': 999999 } },
    { ...base, lastSpokenMsByCompanion: { nobody: 0 } },
    { ...base, recentIds: ['banter:ria:field:depart', 'banter:ria:field:depart'] },
    { ...base, processedEventIds: ['evt:1', 'evt:1'] },
    { ...base, version: 2 },
    { ...base, extra: true },
  ];
  for (const state of cases) {
    assert.equal(validateState(state, 1000).ok, false);
    assert.equal(planBanter({ companionId: 'ria', context: 'field', nowMs: 1000, state }).ok, false);
  }
});

check('tampered catalog rejected: duplicate text, english text, bad cooldown, missing line', () => {
  const clone = BANTER_LINES.map((l) => ({ ...l }));
  assert.equal(validateCatalog(clone).ok, true);
  const dupText = clone.map((l, i) => (i === 1 ? { ...l, text: clone[0].text } : l));
  assert.equal(validateCatalog(dupText).ok, false);
  const english = clone.map((l, i) => (i === 0 ? { ...l, text: 'hello there' } : l));
  assert.equal(validateCatalog(english).ok, false);
  const numeric = clone.map((l, i) => (i === 0 ? { ...l, text: 12345 } : l));
  assert.equal(validateCatalog(numeric).ok, false);
  const cooldown = clone.map((l, i) => (i === 0 ? { ...l, cooldownMs: 0 } : l));
  assert.equal(validateCatalog(cooldown).ok, false);
  const huge = clone.map((l, i) => (i === 0 ? { ...l, cooldownMs: 1e250 } : l));
  assert.equal(validateCatalog(huge).ok, false);
  assert.equal(validateCatalog(clone.slice(1)).ok, false);
  const renamed = clone.map((l, i) => (i === 0 ? { ...l, companionName: '다른이름' } : l));
  assert.equal(validateCatalog(renamed).ok, false);
});

check('throwing getters are never executed (enumerable and non-enumerable)', () => {
  let calls = 0;
  const evil = { companionId: 'ria', context: 'field', nowMs: 0, state: createBanterState() };
  Object.defineProperty(evil, 'eventId', {
    enumerable: true, get() { calls += 1; throw new Error('boom'); },
  });
  assert.equal(planBanter(evil).ok, false);
  const evilState = createBanterState();
  Object.defineProperty(evilState, 'recentIds', {
    enumerable: false, get() { calls += 1; throw new Error('boom'); },
  });
  assert.equal(validateState(evilState).ok, false);
  assert.equal(calls, 0);
});

check('sparse arrays and prototype keys rejected', () => {
  const sparse = [...BANTER_LINES.map((l) => ({ ...l }))];
  delete sparse[3];
  assert.equal(validateCatalog(sparse).ok, false);
  const state = createBanterState();
  state.recentIds = ['banter:ria:field:depart'];
  delete state.recentIds[0];
  assert.equal(validateState(state).ok, false);
  assert.equal(planBanter(JSON.parse('{"companionId":"ria","context":"field","nowMs":0,"state":{"version":1,"lastShownMsById":{"__proto__":0},"lastSpokenMsByCompanion":{},"recentIds":[],"processedEventIds":[]}}')).ok, false);
});

check('invalid now/eventId rejected, huge numbers fail closed', () => {
  const s = createBanterState();
  for (const nowMs of [-1, 1.5, Number.MAX_VALUE, NaN, Infinity, '0']) {
    assert.equal(planBanter({ companionId: 'ria', context: 'field', nowMs, state: s }).ok, false);
  }
  for (const eventId of ['', 'has space', 'x'.repeat(81), 42]) {
    assert.equal(planBanter({ companionId: 'ria', context: 'field', nowMs: 0, eventId, state: s }).ok, false);
  }
});

check('recentIds capped and ordered, boss line is blood-lord era high priority', () => {
  let state = createBanterState();
  let now = 0;
  for (let i = 0; i < 20; i += 1) {
    const companion = COMPANIONS[i % 3].id;
    const context = CONTEXTS[i % 3];
    const r = planBanter({ companionId: companion, context, nowMs: now, eventId: `cap:${i}`, state });
    if (r.ok) state = r.nextState;
    now += 200000;
  }
  assert.ok(state.recentIds.length <= 12);
  assert.equal(new Set(state.recentIds).size, state.recentIds.length);
  assert.equal(getLine('banter:korvan:combat:boss').priority, 10);
});

console.log(`HHH5 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
