// node:assert/strict 최소 셰임 — 뮤즈 단위 테스트를 브라우저(npm 없이)에서 그대로 실행하기 위한 것.
class AssertionError extends Error {}
function deepEq(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return Number.isNaN(a) && Number.isNaN(b);
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}
const assert = {
  ok(v, msg) { if (!v) throw new AssertionError('assert.ok: ' + (msg || String(v))); },
  equal(a, b, msg) { if (a != b) throw new AssertionError('assert.equal: ' + (msg || (a + ' != ' + b))); },
  strictEqual(a, b, msg) { if (a !== b) throw new AssertionError('assert.strictEqual: ' + (msg || (a + ' !== ' + b))); },
  deepEqual(a, b, msg) { if (!deepEq(a, b)) throw new AssertionError('assert.deepEqual: ' + (msg || 'not deep equal')); },
  notEqual(a, b, msg) { if (a == b) throw new AssertionError('assert.notEqual: ' + (msg || '')); },
  throws(fn, msg) { let t = false; try { fn(); } catch { t = true; } if (!t) throw new AssertionError('assert.throws: ' + (msg || '')); },
  AssertionError,
};
export default assert;
export { AssertionError };
