// test_dark_muse_engine_lite_v51.js — 다크뮤즈엔진 v0.6.1 (v51 lite) QA
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, MODULE_VERSION, BLOCK_META,
  DARK_MUSE_LITE, LITE_LIMITS, liteHash, compileLite, planLiteIncremental, runLite, planLiteBudget,
} from '../src/rpg/dark_muse_engine_lite_v51.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); };

t('버전·예산 상수·BLOCK_META freeze', () => {
  assert.equal(DARK_MUSE_LITE.version, '0.6.1');
  assert.equal(MODULE_VERSION, '0.6.1');
  assert.equal(DARK_MUSE_LITE.codename, 'v51-lite');
  assert.equal(BLOCK_META.moduleId, MODULE_ID);
  assert.deepEqual(BLOCK_META.kinds, ['pure', 'lifecycle']);
  assert.ok(Object.isFrozen(BLOCK_META) && Object.isFrozen(BLOCK_META.cacheScope));
  assert.ok(DARK_MUSE_LITE.excludedPacks.includes('archetype-soa'));
});
t('소스 크기 예산 이내 (경량화 실측)', () => {
  const bytes = readFileSync(new URL('../src/rpg/dark_muse_engine_lite_v51.js', import.meta.url)).length;
  assert.ok(bytes <= DARK_MUSE_LITE.sizeBudgetBytes, `${bytes} > ${DARK_MUSE_LITE.sizeBudgetBytes}`);
  assert.ok(bytes < 12276, 'v0.3.0(12,276B)보다 작아야 함');
});
t('해시 결정론·키 순서 무관', () => {
  assert.equal(liteHash({ b: 1, a: 2 }).hash, liteHash({ a: 2, b: 1 }).hash);
  assert.notEqual(liteHash({ a: 1 }).hash, liteHash({ a: 2 }).hash);
  assert.equal(liteHash({ a: Number.NaN }).ok, false);
});
const nodes = [
  { id: 'a' }, { id: 'b', deps: ['a'] }, { id: 'c', deps: ['a'] },
  { id: 'd', deps: ['b', 'c'] }, { id: 'pay', deps: ['d'], effect: 'effect' },
];
t('DAG 컴파일·웨이브', () => {
  const r = compileLite(nodes);
  assert.equal(r.ok, true);
  assert.deepEqual(r.graph.waves, [['a'], ['b', 'c'], ['d'], ['pay']]);
  assert.equal(r.graph.edges, 5);
});
t('순환·중복·미지 의존 거부', () => {
  assert.equal(compileLite([{ id: 'a', deps: ['b'] }, { id: 'b', deps: ['a'] }]).reason, 'dependency-cycle');
  assert.equal(compileLite([{ id: 'a' }, { id: 'a' }]).ok, false);
  assert.equal(compileLite([{ id: 'a', deps: ['zzz'] }]).reason, 'unknown-dependency');
  assert.equal(compileLite([]).ok, false);
});
t('노드 예산 초과 거부', () => {
  const many = Array.from({ length: LITE_LIMITS.maxNodes + 1 }, (_, i) => ({ id: `n${i}` }));
  assert.equal(compileLite(many).ok, false);
});
t('dirty 하위 전파', () => {
  const g = compileLite(nodes);
  const p = planLiteIncremental(g, ['b']);
  assert.deepEqual(p.dirty, ['b', 'd', 'pay']);
  assert.deepEqual(p.reused, ['a', 'c']);
  assert.equal(planLiteIncremental(g, ['zzz']).reason, 'unknown-node');
});
const execs = {
  a: ({ input }) => input * 2,
  b: ({ deps }) => deps.a + 1,
  c: ({ deps }) => deps.a + 10,
  d: ({ deps }) => deps.b + deps.c,
  pay: ({ deps }) => deps.d,
};
t('실행·메모 재사용·effect는 항상 실행', () => {
  const g = compileLite(nodes);
  const r1 = runLite(g, execs, { a: 5 });
  assert.equal(r1.ok, true);
  assert.equal(r1.outputs.pay, 31);
  let payCalls = 0;
  const r2 = runLite(g, { ...execs, pay: ({ deps }) => { payCalls += 1; return deps.d; } }, { a: 5 }, r1.cache);
  assert.deepEqual(r2.reused, ['a', 'b', 'c', 'd']);
  assert.deepEqual(r2.computed, ['pay']);
  assert.equal(payCalls, 1);
  assert.equal(r2.outputs.pay, 31);
});
t('입력 변경 시 하위 재계산', () => {
  const g = compileLite(nodes);
  const r1 = runLite(g, execs, { a: 5 });
  const r2 = runLite(g, execs, { a: 6 }, r1.cache);
  assert.equal(r2.outputs.pay, 35);
  assert.deepEqual(r2.reused, []);
});
t('위조 캐시 재계산', () => {
  const g = compileLite(nodes);
  const r1 = runLite(g, execs, { a: 5 });
  const forged = structuredClone(r1.cache);
  forged.a.output = 999; // outputHash 불일치
  const r2 = runLite(g, execs, { a: 5 }, forged);
  assert.equal(r2.outputs.a, 10);
  assert.ok(r2.computed.includes('a'));
});
t('DOT 반례: 같은 입력·로직만 10→20이면 캐시 재사용 금지', () => {
  const g = compileLite([{ id: 'a' }, { id: 'b', deps: ['a'] }]);
  const r1 = runLite(g, { a: () => 10, b: ({ deps }) => deps.a + 1 }, { a: 1 });
  assert.equal(r1.outputs.b, 11);
  const r2 = runLite(g, { a: () => 20, b: ({ deps }) => deps.a + 1 }, { a: 1 }, r1.cache);
  assert.equal(r2.outputs.a, 20); assert.equal(r2.outputs.b, 21);
  assert.deepEqual(r2.computed, ['a', 'b']); assert.deepEqual(r2.reused, []);
});
t('implVersion 상향: 같은 소스·클로저 변경도 재평가', () => {
  const g = compileLite([{ id: 'a', implVersion: 1 }, { id: 'b', deps: ['a'] }]);
  let k = 10;
  const r1 = runLite(g, { a: { implVersion: 1, run: () => k }, b: ({ deps }) => deps.a + 1 }, {});
  k = 20;
  const r2 = runLite(g, { a: { implVersion: 2, run: () => k }, b: ({ deps }) => deps.a + 1 }, {}, r1.cache);
  assert.equal(r2.outputs.b, 21); assert.deepEqual(r2.computed, ['a', 'b']);
  const g2 = compileLite([{ id: 'a', implVersion: 2 }, { id: 'b', deps: ['a'] }]);
  const r3 = runLite(g2, { a: () => 20, b: ({ deps }) => deps.a + 1 }, {}, r1.cache);
  assert.equal(r3.outputs.b, 21); assert.ok(r3.computed.includes('a'));
});
t('schemaVersion 상향: 해당 노드 재평가, 출력 같으면 하위 cutoff', () => {
  const mk = (s) => compileLite([{ id: 'a', schemaVersion: s }, { id: 'b', deps: ['a'] }]);
  const exec = { a: () => 10, b: ({ deps }) => deps.a + 1 };
  const r1 = runLite(mk(1), exec, {});
  const r2 = runLite(mk(2), exec, {}, r1.cache);
  assert.deepEqual(r2.computed, ['a']); assert.deepEqual(r2.reused, ['b']);
  assert.equal(r2.cache.a.scope.schemaVersion, '2');
});
t('scope 없는 구 캐시는 재사용하지 않음', () => {
  const g = compileLite([{ id: 'a' }]);
  const r1 = runLite(g, { a: () => 10 }, { a: 1 });
  const legacy = structuredClone(r1.cache); delete legacy.a.scope;
  const r2 = runLite(g, { a: () => 10 }, { a: 1 }, legacy);
  assert.deepEqual(r2.computed, ['a']); assert.equal(r2.outputs.a, 10);
});
t('kind lifecycle·충돌/불량 버전·주입 불일치 fail-closed', () => {
  let runs = 0;
  const g = compileLite([{ id: 'a', kind: 'lifecycle' }]);
  const exec = { a: () => { runs += 1; return 1; } };
  const r1 = runLite(g, exec, {});
  runLite(g, exec, {}, r1.cache);
  assert.equal(runs, 2);
  assert.equal(compileLite([{ id: 'a', kind: 'pure', effect: 'effect' }]).ok, false);
  assert.equal(compileLite([{ id: 'a', implVersion: 'bad version!' }]).ok, false);
  assert.equal(compileLite([{ id: 'a', bogus: 1 }]).ok, false);
  const gp = compileLite([{ id: 'a', blockId: 'blk_a' }]);
  assert.equal(runLite(gp, { a: { blockId: 'other', run: () => 1 } }, {}).reason, 'executor-mismatch');
  assert.equal(runLite(gp, { a: { kind: 'lifecycle', run: () => 1 } }, {}).reason, 'executor-mismatch');
  assert.equal(runLite(gp, { a: { implVersion: 'bad version!', run: () => 1 } }, {}).ok, false);
});
t('실행기 누락·throw·불량 출력 fail-closed', () => {
  const g = compileLite(nodes);
  assert.equal(runLite(g, {}, { a: 1 }).reason, 'executor-missing');
  assert.equal(runLite(g, { ...execs, a: () => { throw new Error('x'); } }, { a: 1 }).reason, 'executor-threw');
  assert.equal(runLite(g, { ...execs, a: () => Number.NaN }, { a: 1 }).reason, 'output-shape');
});
t('던지는 getter 미실행·sparse·프로토타입 키 거부', () => {
  let calls = 0;
  const evil = [{ id: 'a' }];
  Object.defineProperty(evil[0], 'deps', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(compileLite(evil).ok, false);
  assert.equal(calls, 0);
  const sparse = [{ id: 'a' }]; sparse.length = 3;
  assert.equal(compileLite(sparse).ok, false);
  assert.equal(liteHash(JSON.parse('{"__proto__":1}')).ok, false);
  assert.equal(liteHash({ constructor: 1 }).ok, false);
});
t('예산 가이드 lite/full', () => {
  assert.equal(planLiteBudget({ nodes: 10, edges: 20, cacheEntries: 10 }).tier, 'lite');
  assert.equal(planLiteBudget({ nodes: LITE_LIMITS.maxNodes + 1 }).tier, 'full');
  assert.equal(planLiteBudget({ nodes: -1 }).ok, false);
  assert.equal(planLiteBudget({ nodes: 1.5 }).ok, false);
  assert.ok(planLiteBudget({ nodes: 10 }).estBytes > 0);
});
t('캐시 예산 초과 거부', () => {
  const g = compileLite(nodes);
  const big = Object.fromEntries(Array.from({ length: LITE_LIMITS.maxCacheEntries + 1 }, (_, i) => [`k${i}`, {}]));
  assert.equal(runLite(g, execs, { a: 1 }, big).reason, 'budget-exceeded');
});

console.log(`\n${pass} pass, 0 fail`);
