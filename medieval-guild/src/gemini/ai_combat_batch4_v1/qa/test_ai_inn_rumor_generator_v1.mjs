import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateInnMorningBrief } from '../modules/ai_inn_rumor_generator_v1.js';

test('Generates deterministic morning rumor and rotating wandering merchant', () => {
  const a = generateInnMorningBrief({ morning: true, act: 3, day: 4, seed: 6201 });
  const b = generateInnMorningBrief({ morning: true, act: 3, day: 4, seed: 6201 });
  assert.equal(a.ok, true);
  assert.equal(a.rumor.id, b.rumor.id);
  assert.equal(a.innId, 'inn_ashboar');
  assert.ok(a.rumor.act <= 3);
  assert.ok(a.wanderingMerchant.labelKo.length > 0);
});

test('Rejects non-morning rest and invalid act/day', () => {
  assert.equal(generateInnMorningBrief({ morning: false, act: 1, day: 1 }).reason, 'NOT_MORNING_REST');
  assert.equal(generateInnMorningBrief({ morning: true, act: 9, day: 1 }).ok, false);
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const bad = {};
  Object.defineProperty(bad, 'morning', { get() { throw new Error('boom'); } });
  assert.equal(generateInnMorningBrief(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(generateInnMorningBrief(proxy).ok, false);
});
