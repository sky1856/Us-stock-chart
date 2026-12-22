// 다크뮤즈엔진 v1.7.0 품질 게이트 QA — 독립 Node 실행: node medieval-guild/qa/test_dark_muse_quality_gate_v49.js
import {
  MODULE_ID, MODULE_VERSION, BLOCK_META, COUNTEREXAMPLE_CATALOG,
  planPropertyCases, planShrink, evaluateQualityGate, compareSnapshot,
  planQaWaves, classifyFailure, planReproCommand, describeQualityGate,
} from '../src/rpg/dark_muse_quality_gate_v49.js';

let pass = 0, failCount = 0;
function check(name, cond) {
  if (cond) { pass++; } else { failCount++; console.error('FAIL', name); }
}

// 메타·규격
check('module id', MODULE_ID === 'dark_muse_quality_gate');
check('version 1.7.0', MODULE_VERSION === '1.7.0');
check('block meta frozen pure', Object.isFrozen(BLOCK_META) && BLOCK_META.kind === 'pure');
check('catalog has dot patterns', COUNTEREXAMPLE_CATALOG.length === 16);
check('catalog frozen', Object.isFrozen(COUNTEREXAMPLE_CATALOG));
check('describe', describeQualityGate().functions.length === 7);

// 속성 케이스 결정론
const a = planPropertyCases({ seed: 42, count: 20 });
const b = planPropertyCases({ seed: 42, count: 20 });
check('property ok', a.ok && a.cases.length === 20);
check('property deterministic', JSON.stringify(a.cases) === JSON.stringify(b.cases));
check('property seed differs', JSON.stringify(planPropertyCases({ seed: 43, count: 20 }).cases) !== JSON.stringify(a.cases));
check('property pattern filter', planPropertyCases({ seed: 1, count: 5, patterns: ['throwing-getter'] }).cases.every((c) => c.pattern === 'throwing-getter'));
check('property unknown pattern', planPropertyCases({ seed: 1, count: 5, patterns: ['nope'] }).ok === false);
check('property count cap', planPropertyCases({ seed: 1, count: 9999 }).ok === false);
check('property expect from catalog', a.cases.every((c) => typeof c.expect === 'string'));

// 입력 안전: getter 미실행·sparse·프로토타입·거대 수치
let getterCalls = 0;
const evil = {};
Object.defineProperty(evil, 'seed', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('getter rejected', planPropertyCases(evil).ok === false);
check('getter not executed', getterCalls === 0);
check('sparse rejected', planPropertyCases({ seed: 1, count: 2, patterns: [,] }).ok === false);
check('proto key rejected', evaluateQualityGate(JSON.parse('{"__proto__":1,"coveragePct":90,"mutationPct":90,"passed":1,"failed":0}')).ok === false);
check('huge number rejected', planShrink({ size: Number.MAX_VALUE }).ok === false);
check('nan rejected', evaluateQualityGate({ coveragePct: NaN, mutationPct: 90, passed: 1, failed: 0 }).ok === false);
check('null input rejected', planShrink(null).ok === false);

// 축소 계획
const sh = planShrink({ size: 100 });
check('shrink halves', sh.ok && sh.candidates[0] === 50 && sh.candidates[sh.candidates.length - 1] === 0);
check('shrink floor', planShrink({ size: 10, minSize: 3 }).candidates.every((c) => c >= 3));
check('shrink zero', planShrink({ size: 0 }).candidates.length === 0);
check('shrink bad floor', planShrink({ size: 5, minSize: 9 }).ok === false);

// 품질 게이트
check('gate pass', evaluateQualityGate({ coveragePct: 90, mutationPct: 70, passed: 100, failed: 0 }).gate === 'pass');
check('gate block failed', evaluateQualityGate({ coveragePct: 90, mutationPct: 70, passed: 99, failed: 1 }).reasons.includes('tests-failed'));
check('gate block coverage', evaluateQualityGate({ coveragePct: 50, mutationPct: 70, passed: 10, failed: 0 }).gate === 'block');
check('gate block mutation', evaluateQualityGate({ coveragePct: 90, mutationPct: 10, passed: 10, failed: 0 }).gate === 'block');
check('gate block flaky', evaluateQualityGate({ coveragePct: 90, mutationPct: 70, passed: 10, failed: 0, flaky: 1 }).gate === 'block');
check('gate no tests', evaluateQualityGate({ coveragePct: 90, mutationPct: 70, passed: 0, failed: 0 }).reasons.includes('no-tests'));
check('gate pct range', evaluateQualityGate({ coveragePct: 101, mutationPct: 70, passed: 1, failed: 0 }).ok === false);

// 스냅샷 비교
const snap = compareSnapshot({ before: { a: 1, b: 2 }, after: { a: 1, b: 3, c: 4 } });
check('snapshot diff', snap.ok && snap.changed.join() === 'b' && snap.added.join() === 'c' && !snap.identical);
check('snapshot identical', compareSnapshot({ before: { a: 1 }, after: { a: 1 } }).identical === true);
check('snapshot fingerprint stable', compareSnapshot({ before: { a: 1 }, after: { a: 1 } }).beforeFingerprint === compareSnapshot({ before: { a: 1 }, after: { a: 2 } }).beforeFingerprint);
check('snapshot removed', compareSnapshot({ before: { a: 1, b: 2 }, after: { a: 1 } }).removed.join() === 'b');

// 닷 반례 회귀: 중첩 player.hp 10→20 — 변경 표시와 지문이 함께 달라야 한다.
// (기존 지문은 최상위 키만 직렬화해 중첩 변경에도 지문이 같았다.)
const nested = compareSnapshot({ before: { player: { hp: 10 } }, after: { player: { hp: 20 } } });
check('nested hp change detected', nested.ok && nested.changed.join() === 'player' && !nested.identical);
check('nested hp fingerprint differs', nested.beforeFingerprint !== nested.afterFingerprint && nested.fingerprintEqual === false);
// 지문 동일만으로 통과 판정 금지: identical은 내용 비교 기준이므로
// 내용이 다르면 지문 일치 여부와 무관하게 identical=false여야 한다.
check('identical is content-based not fingerprint', nested.identical === false);
const nestedSame = compareSnapshot({ before: { player: { hp: 10, mp: 5 } }, after: { player: { mp: 5, hp: 10 } } });
check('nested key order identical', nestedSame.identical === true && nestedSame.changed.length === 0);
check('nested key order fingerprint equal', nestedSame.fingerprintEqual === true && nestedSame.beforeFingerprint === nestedSame.afterFingerprint);
const deepArr = compareSnapshot({ before: { party: [{ hp: 10 }] }, after: { party: [{ hp: 20 }] } });
check('deep array nested change', deepArr.changed.join() === 'party' && !deepArr.identical && deepArr.beforeFingerprint !== deepArr.afterFingerprint);
const nestedAdded = compareSnapshot({ before: { player: { hp: 10 } }, after: { player: { hp: 10, mp: 5 } } });
check('nested key added is change', nestedAdded.changed.join() === 'player' && !nestedAdded.identical && nestedAdded.beforeFingerprint !== nestedAdded.afterFingerprint);

// QA 웨이브
const waves = planQaWaves({ tasks: [
  { id: 'a', durationMs: 10 }, { id: 'b', deps: ['a'], durationMs: 5 },
  { id: 'c', deps: ['a'], durationMs: 20 }, { id: 'd', deps: ['b', 'c'], durationMs: 1 },
], maxParallel: 2 });
check('waves ok', waves.ok && waves.waveCount === 3);
check('waves critical path', waves.criticalPathMs === 31);
check('waves parallel cap', planQaWaves({ tasks: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], maxParallel: 2 }).waves[0].length === 2);
check('waves cycle rejected', planQaWaves({ tasks: [{ id: 'a', deps: ['b'] }, { id: 'b', deps: ['a'] }] }).ok === false);
check('waves unknown dep', planQaWaves({ tasks: [{ id: 'a', deps: ['z'] }] }).ok === false);
check('waves duplicate', planQaWaves({ tasks: [{ id: 'a' }, { id: 'a' }] }).ok === false);

// 실패 분류·재현 명령
check('classify 429 no retry', classifyFailure({ message: 'HTTP 429 rate limit' }).retryable === false);
check('classify approval no retry', classifyFailure({ message: 'approval denied' }).category === 'approval');
check('classify timeout retry', classifyFailure({ message: 'timed out' }).retryable === true);
check('classify assertion', classifyFailure({ message: 'AssertionError: expected 1' }).category === 'assertion');
check('repro command', planReproCommand({ file: 'medieval-guild/qa/test_x.js', seed: 42, caseId: 'throwing-getter#3' }).command === 'node medieval-guild/qa/test_x.js --seed 42 --case throwing-getter#3');
check('repro injection rejected', planReproCommand({ file: 'x.js; rm -rf /' }).ok === false);
check('repro traversal rejected', planReproCommand({ file: '../secret.js' }).ok === false);

console.log(`QA ${pass}/${pass + failCount} PASS`);
if (failCount > 0) process.exit(1);
