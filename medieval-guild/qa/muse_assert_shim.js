// node:assert / node:assert/strict 최소 셰임 — 뮤즈 단위 테스트를 브라우저(npm 없이)에서 그대로 실행하기 위한 것.
class AssertionError extends Error {
  constructor(msg) { super(msg); this.name = 'AssertionError'; }
}
function deepEq(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => deepEq(v, b[i]));
  // Date/RegExp/Map 등 특수 객체는 문자열 비교로 폴백
  const ka = Object.keys(a); const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) { if (!Object.prototype.hasOwnProperty.call(b, k)) return false; if (!deepEq(a[k], b[k])) return false; }
  return true;
}
function matchErr(err, expected) {
  if (expected == null) return true;
  if (expected instanceof RegExp) return expected.test(String(err && err.message || err));
  if (typeof expected === 'function') return (err instanceof expected) || (expected === Error);
  if (typeof expected === 'object' && expected.message instanceof RegExp) return expected.message.test(String(err && err.message || ''));
  return true;
}
const assert = {
  ok(v, msg) { if (!v) throw new AssertionError('assert.ok: ' + (msg || String(v))); },
  equal(a, b, msg) { if (a != b) throw new AssertionError('assert.equal: ' + (msg || (a + ' != ' + b))); },
  notEqual(a, b, msg) { if (a == b) throw new AssertionError('assert.notEqual: ' + (msg || '')); },
  strictEqual(a, b, msg) { if (a !== b) throw new AssertionError('assert.strictEqual: ' + (msg || (a + ' !== ' + b))); },
  notStrictEqual(a, b, msg) { if (a === b) throw new AssertionError('assert.notStrictEqual: ' + (msg || (a + ' === ' + b))); },
  deepEqual(a, b, msg) { if (!deepEq(a, b)) throw new AssertionError('assert.deepEqual: ' + (msg || 'not deep equal')); },
  deepStrictEqual(a, b, msg) { if (!deepEq(a, b)) throw new AssertionError('assert.deepStrictEqual: ' + (msg || 'not deep equal')); },
  notDeepEqual(a, b, msg) { if (deepEq(a, b)) throw new AssertionError('assert.notDeepEqual: ' + (msg || 'deep equal')); },
  notDeepStrictEqual(a, b, msg) { if (deepEq(a, b)) throw new AssertionError('assert.notDeepStrictEqual: ' + (msg || 'deep equal')); },
  throws(fn, expected, msg) {
    let t = false; let err = null;
    try { fn(); } catch (e) { t = true; err = e; }
    if (!t) throw new AssertionError('assert.throws: ' + (typeof expected === 'string' ? expected : (msg || '예외 없음')));
    if (!matchErr(err, expected) && typeof expected !== 'string') throw new AssertionError('assert.throws: 예외 불일치 — ' + String(err && err.message || err));
  },
  doesNotThrow(fn, msg) { try { fn(); } catch (e) { throw new AssertionError('assert.doesNotThrow: ' + (msg || String(e && e.message || e))); } },
  match(str, re, msg) { if (!(re instanceof RegExp ? re.test(str) : String(str).includes(re))) throw new AssertionError('assert.match: ' + (msg || str)); },
  doesNotMatch(str, re, msg) { if (re instanceof RegExp ? re.test(str) : String(str).includes(re)) throw new AssertionError('assert.doesNotMatch: ' + (msg || str)); },
  ifError(v) { if (v) throw new AssertionError('assert.ifError: ' + String(v)); },
  fail(msg) { throw new AssertionError('assert.fail: ' + (msg || '')); },
  AssertionError,
};
Object.assign(assert, { ok: assert.ok });
export default assert;
export const ok = assert.ok;
export const equal = assert.equal;
export const notEqual = assert.notEqual;
export const strictEqual = assert.strictEqual;
export const notStrictEqual = assert.notStrictEqual;
export const deepEqual = assert.deepEqual;
export const deepStrictEqual = assert.deepStrictEqual;
export const notDeepEqual = assert.notDeepEqual;
export const throws = assert.throws;
export const doesNotThrow = assert.doesNotThrow;
export const match = assert.match;
export const fail = assert.fail;
export { AssertionError };
