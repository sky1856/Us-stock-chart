// test_endgame_rune_words_v49.js — MMM8 QA (node 실행, 상대 import)
import assert from 'node:assert/strict';
import {
  VERIFICATION_LEVELS, RUNES, RUNE_WORDS, STAT_CAPS, LEDGER_LIMIT,
  listRunes, listRuneWords, getRune, getRuneWord, validateCatalog,
  validateKoreanName, evaluateCombination, computeRuneEffects,
  planSocketRunes, planUnsocketRunes, planRuneWordAction, validateRuneState,
} from '../src/rpg/endgame_rune_words_v49.js';

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

t('catalog 24 runes / 15 words, grades, korean names, caps', () => {
  const v = validateCatalog();
  assert.equal(v.ok, true, v.errors.join(','));
  assert.equal(listRunes().length, 24);
  assert.equal(listRuneWords().length, 15);
  const grades = {};
  for (const r of RUNES) grades[r.grade] = (grades[r.grade] ?? 0) + 1;
  assert.deepEqual(grades, { 하급: 8, 중급: 8, 상급: 5, 고대: 3 });
  for (const w of RUNE_WORDS) {
    assert.equal(w.sockets, w.sequence.length);
    for (const b of w.bonuses) assert.ok(b.value <= b.cap && b.cap <= STAT_CAPS[b.stat]);
  }
  assert.equal(VERIFICATION_LEVELS.BALANCE, 'hypothesis');
});

t('get/list', () => {
  assert.equal(getRune('rune_dragon').name, '용린');
  assert.equal(getRune('rune_nope'), null);
  assert.equal(getRune(123), null);
  assert.equal(getRuneWord('word_dragon_void').sockets, 4);
  assert.equal(getRuneWord('__proto__'), null);
});

t('exact combination + capped effects', () => {
  const r = evaluateCombination({ gearType: '무기', sockets: 4, runeIds: ['rune_dragon', 'rune_void', 'rune_worldtree', 'rune_abyss'] });
  assert.equal(r.status, 'exact');
  assert.equal(r.wordId, 'word_dragon_void');
  assert.ok(r.effects['공격'] <= STAT_CAPS['공격']);
  assert.equal(r.effects['공격'], 110); // 룬 30 + 보너스 80
  assert.ok(r.effects['생명'] <= STAT_CAPS['생명']);
});

t('wrong order vs partial vs no match distinguished', () => {
  const wrong = evaluateCombination({ gearType: '무기', sockets: 2, runeIds: ['rune_thorn', 'rune_ember'] });
  assert.equal(wrong.status, 'wrong_order');
  assert.equal(wrong.wordId, 'word_ember_oath');
  const partial = evaluateCombination({ gearType: '무기', sockets: 4, runeIds: ['rune_dragon', 'rune_inferno'] });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.wordId, 'word_dragon_oath');
  assert.equal(partial.nextRuneId, 'rune_fang');
  assert.equal(partial.remaining, 2);
  const none = evaluateCombination({ gearType: '무기', sockets: 2, runeIds: ['rune_ember', 'rune_stone'] });
  assert.equal(none.status, 'no_match');
});

t('gear restriction and socket mismatch', () => {
  const gear = evaluateCombination({ gearType: '갑옷', sockets: 2, runeIds: ['rune_ember', 'rune_thorn'] });
  assert.equal(gear.status, 'gear_not_allowed');
  const sock = evaluateCombination({ gearType: '무기', sockets: 3, runeIds: ['rune_ember', 'rune_thorn'] });
  assert.equal(sock.status, 'socket_mismatch');
  assert.equal(sock.requiredSockets, 2);
});

t('invalid combinations fail closed', () => {
  assert.equal(evaluateCombination({ gearType: '무기', sockets: 2, runeIds: ['rune_ember', 'rune_ember'] }).status, 'invalid');
  assert.equal(evaluateCombination({ gearType: '무기', sockets: 2, runeIds: ['rune_xxx'] }).status, 'invalid');
  assert.equal(evaluateCombination({ gearType: 'sword', sockets: 2, runeIds: [] }).status, 'invalid');
  assert.equal(evaluateCombination({ gearType: '무기', sockets: 1, runeIds: ['rune_ember', 'rune_thorn'] }).status, 'invalid');
  assert.equal(evaluateCombination({ gearType: '무기', sockets: 2 }).status, 'invalid'); // 누락
  assert.equal(evaluateCombination({ gearType: '무기', sockets: 2, runeIds: [], extra: 1 }).status, 'invalid');
});

const baseState = () => ({
  inventory: { rune_ember: 2, rune_thorn: 1, rune_stone: 1 },
  gear: { gearId: 'gear_1', gearType: '무기', sockets: 2, socketed: null },
  ledger: [],
});

t('socket plan consumes runes, receipt, exact word', () => {
  const r = planSocketRunes({ receiptId: 'mmm8:sock-1', state: baseState(), runeIds: ['rune_ember', 'rune_thorn'] });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.idempotent, false);
  assert.equal(r.evaluation.status, 'exact');
  assert.equal(r.state.inventory.rune_ember, 1);
  assert.equal(r.state.inventory.rune_thorn, 0);
  assert.deepEqual([...r.state.gear.socketed], ['rune_ember', 'rune_thorn']);
  assert.equal(r.state.ledger.length, 1);
  assert.equal(r.receipt.origin, 'mmm8');
});

t('idempotent receipt: same id+payload no double consume; conflict rejected', () => {
  const first = planSocketRunes({ receiptId: 'mmm8:sock-1', state: baseState(), runeIds: ['rune_ember', 'rune_thorn'] });
  const again = planSocketRunes({ receiptId: 'mmm8:sock-1', state: first.state, runeIds: ['rune_ember', 'rune_thorn'] });
  assert.equal(again.ok, true);
  assert.equal(again.idempotent, true);
  assert.equal(again.state.inventory.rune_ember, 1);
  assert.equal(again.state.ledger.length, 1);
  const conflict = planSocketRunes({ receiptId: 'mmm8:sock-1', state: first.state, runeIds: ['rune_stone', 'rune_ember'] });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.reason, 'receipt_id_conflict');
});

t('duplicate socketing and insufficient runes rejected', () => {
  const first = planSocketRunes({ receiptId: 'mmm8:a', state: baseState(), runeIds: ['rune_ember', 'rune_thorn'] });
  const dup = planSocketRunes({ receiptId: 'mmm8:b', state: first.state, runeIds: ['rune_ember', 'rune_stone'] });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'already_socketed');
  const poor = planSocketRunes({ receiptId: 'mmm8:c', state: baseState(), runeIds: ['rune_dragon', 'rune_void'] });
  assert.equal(poor.ok, false);
  assert.match(poor.reason, /^insufficient_rune/);
  const dupRune = planSocketRunes({ receiptId: 'mmm8:d', state: baseState(), runeIds: ['rune_ember', 'rune_ember'] });
  assert.equal(dupRune.ok, false);
});

t('unsocket returns runes idempotently', () => {
  const s1 = planSocketRunes({ receiptId: 'mmm8:a', state: baseState(), runeIds: ['rune_ember', 'rune_thorn'] });
  const u1 = planUnsocketRunes({ receiptId: 'mmm8:u1', state: s1.state });
  assert.equal(u1.ok, true, u1.reason);
  assert.equal(u1.state.inventory.rune_ember, 2);
  assert.equal(u1.state.inventory.rune_thorn, 1);
  assert.equal(u1.state.gear.socketed, null);
  const u2 = planUnsocketRunes({ receiptId: 'mmm8:u1', state: u1.state });
  // 해제 후 socketed가 비어 runeIds가 달라지므로 충돌로 거부(중복 반환 방지)
  assert.equal(u2.ok, false);
  const empty = planUnsocketRunes({ receiptId: 'mmm8:u2', state: baseState() });
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, 'nothing_socketed');
});

t('external receiptId / external ledger receipt rejected', () => {
  for (const bad of ['ext:1', 'sock-1', 'mmm8:', 'MMM8:a', 123]) {
    const r = planSocketRunes({ receiptId: bad, state: baseState(), runeIds: ['rune_ember', 'rune_thorn'] });
    assert.equal(r.ok, false, String(bad));
  }
  const st = baseState();
  st.ledger = [{ receiptId: 'mmm8:x', origin: 'other', action: 'socket', gearId: 'gear_1', runeIds: ['rune_ember'] }];
  assert.equal(planSocketRunes({ receiptId: 'mmm8:y', state: st, runeIds: ['rune_ember', 'rune_thorn'] }).ok, false);
  assert.equal(validateRuneState(st).ok, false);
});

t('ledger 1000 cap and safe-integer precheck', () => {
  const st = baseState();
  st.ledger = Array.from({ length: LEDGER_LIMIT }, (_, i) => ({
    receiptId: 'mmm8:r' + i, origin: 'mmm8', action: 'socket', gearId: 'gear_1', runeIds: ['rune_ember'],
  }));
  const full = planSocketRunes({ receiptId: 'mmm8:new', state: st, runeIds: ['rune_ember', 'rune_thorn'] });
  assert.equal(full.ok, false);
  assert.equal(full.reason, 'ledger_full');
  const over = baseState();
  over.ledger = [...st.ledger, { receiptId: 'mmm8:over', origin: 'mmm8', action: 'socket', gearId: 'gear_1', runeIds: [] }];
  assert.equal(validateRuneState(over).ok, false);
  const huge = baseState();
  huge.inventory = { rune_ember: Number.MAX_SAFE_INTEGER };
  huge.gear.socketed = ['rune_ember'];
  const ovf = planUnsocketRunes({ receiptId: 'mmm8:ovf', state: huge });
  assert.equal(ovf.ok, false);
  assert.ok(['inventory_overflow','number_out_of_range'].includes(ovf.reason), ovf.reason);
  const frac = baseState();
  frac.inventory = { rune_ember: 1.5 };
  assert.equal(validateRuneState(frac).ok, false);
});

t('planRuneWordAction dispatch', () => {
  const r = planRuneWordAction({ action: 'socket', receiptId: 'mmm8:z', state: baseState(), runeIds: ['rune_ember', 'rune_thorn'] });
  assert.equal(r.ok, true);
  assert.equal(planRuneWordAction({ action: 'hack', receiptId: 'mmm8:z', state: baseState() }).ok, false);
});

t('computeRuneEffects caps', () => {
  const r = computeRuneEffects(['rune_dragon', 'rune_inferno'], 'word_dragon_oath');
  assert.equal(r.ok, true);
  assert.ok(r.effects['공격'] <= STAT_CAPS['공격']);
  assert.equal(computeRuneEffects(['rune_ember', 'rune_ember'], null).ok, false);
  assert.equal(computeRuneEffects(['nope'], null).ok, false);
});

t('korean name validation: numeric/english rejected', () => {
  assert.equal(validateKoreanName({ name: '용린 맹세' }).ok, true);
  assert.equal(validateKoreanName({ name: 'Dragon' }).ok, false);
  assert.equal(validateKoreanName({ name: '123' }).ok, false);
  assert.equal(validateKoreanName({ name: 123 }).ok, false);
  assert.equal(validateKoreanName({ name: '룬2' }).ok, false);
  assert.equal(validateKoreanName({}).ok, false);
});

t('pollution: getter not executed (enumerable + non-enumerable)', () => {
  let calls = 0;
  const evil = { gearType: '무기', sockets: 2 };
  Object.defineProperty(evil, 'runeIds', { enumerable: true, get() { calls++; return []; } });
  assert.equal(evaluateCombination(evil).status, 'invalid');
  assert.equal(calls, 0);
  const evil2 = { gearType: '무기', sockets: 2, runeIds: [] };
  Object.defineProperty(evil2, 'hidden', { enumerable: false, get() { calls++; return 1; } });
  assert.equal(evaluateCombination(evil2).status, 'invalid');
  assert.equal(calls, 0);
  const evil3 = { name: '용린' };
  Object.defineProperty(evil3, 'secret', { enumerable: false, value: 1 });
  assert.equal(validateKoreanName(evil3).ok, false);
});

t('pollution: sparse, __proto__, constructor, huge numbers', () => {
  const sparse = ['rune_ember', , 'rune_thorn'];
  assert.equal(evaluateCombination({ gearType: '무기', sockets: 3, runeIds: sparse }).status, 'invalid');
  const proto = JSON.parse('{"gearType":"무기","sockets":2,"runeIds":[],"__proto__":{"x":1}}');
  assert.equal(evaluateCombination(proto).status, 'invalid');
  assert.equal({}.x, undefined);
  const ctor = JSON.parse('{"name":"용린","constructor":{"x":1}}');
  assert.equal(validateKoreanName(ctor).ok, false);
  assert.equal(evaluateCombination({ gearType: '무기', sockets: 1e250, runeIds: [] }).status, 'invalid');
  assert.equal(evaluateCombination({ gearType: '무기', sockets: Number.MAX_VALUE, runeIds: [] }).status, 'invalid');
  const st = baseState();
  st.inventory = { rune_ember: 1e250 };
  assert.equal(validateRuneState(st).ok, false);
  const st2 = baseState();
  st2.inventory = { rune_ember: Number.MAX_VALUE };
  assert.equal(validateRuneState(st2).ok, false);
});

t('pollution: class instance, symbol key, duplicate ledger receipt, missing keys', () => {
  class Evil { constructor() { this.name = '용린'; } }
  assert.equal(validateKoreanName(new Evil()).ok, false);
  const sym = { name: '용린', [Symbol('s')]: 1 };
  assert.equal(validateKoreanName(sym).ok, false);
  const st = baseState();
  const rec = { receiptId: 'mmm8:dup', origin: 'mmm8', action: 'socket', gearId: 'gear_1', runeIds: ['rune_ember'] };
  st.ledger = [rec, { ...rec }];
  assert.equal(validateRuneState(st).ok, false);
  const missing = baseState();
  delete missing.ledger;
  assert.equal(validateRuneState(missing).ok, false);
  assert.equal(validateRuneState(baseState()).ok, true);
});

console.log(`\nALL PASS ${passed}/${passed}`);
