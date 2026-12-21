import assert from 'node:assert/strict';
import {
  DARK_MUSE_ENGINE, stableHash, compileGraph, planIncremental, runIncremental,
  createArchetypeTable, planArchetypeRemove, planGeneratedFiles,
} from '../src/rpg/dark_muse_engine_v50.js';

let pass = 0;
const check = (name, fn) => { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); };

check('버전 명시', () => {
  assert.equal(DARK_MUSE_ENGINE.name, '다크뮤즈엔진');
  assert.equal(DARK_MUSE_ENGINE.version, '0.3.0');
});
check('해시 결정론·키 순서 무관', () => {
  assert.equal(stableHash({ b: 1, a: [2] }).hash, stableHash({ a: [2], b: 1 }).hash);
  assert.notEqual(stableHash({ a: 1 }).hash, stableHash({ a: 2 }).hash);
});
check('던지는 getter 미실행·거부', () => {
  let called = 0;
  const evil = {}; Object.defineProperty(evil, 'x', { enumerable: true, get() { called += 1; throw new Error(); } });
  assert.equal(stableHash(evil).ok, false); assert.equal(called, 0);
});
check('sparse·순환 거부', () => {
  const sparse = []; sparse[2] = 1;
  assert.equal(stableHash(sparse).ok, false);
  const cycle = {}; cycle.self = cycle;
  assert.equal(stableHash(cycle).ok, false);
});

const graph = compileGraph([
  { id: 'a', deps: [] }, { id: 'b', deps: ['a'] },
  { id: 'c', deps: [] }, { id: 'd', deps: ['b', 'c'] },
  { id: 'pay', deps: ['d'], effect: 'effect' },
]);
check('DAG 컴파일·병렬 웨이브', () => {
  assert.equal(graph.ok, true);
  assert.deepEqual(graph.graph.waves[0], ['a', 'c']);
  assert.deepEqual(graph.graph.order, ['a', 'c', 'b', 'd', 'pay']);
});
check('순환·중복·미지 의존 거부', () => {
  assert.equal(compileGraph([{ id: 'a', deps: ['b'] }, { id: 'b', deps: ['a'] }]).ok, false);
  assert.equal(compileGraph([{ id: 'a' }, { id: 'a' }]).ok, false);
  assert.equal(compileGraph([{ id: 'a', deps: ['ghost'] }]).ok, false);
});
check('dirty 하위 전파 계획', () => {
  const plan = planIncremental(graph, ['a']);
  assert.deepEqual(plan.dirty, ['a', 'b', 'd', 'pay']);
  assert.deepEqual(plan.reused, ['c']);
});

let payRuns = 0;
const executors = {
  a: ({ input }) => input * 2,
  b: ({ deps }) => deps.a + 1,
  c: ({ input }) => input,
  d: ({ deps }) => deps.b + deps.c,
  pay: ({ deps }) => { payRuns += 1; return deps.d; },
};
const first = runIncremental(graph, executors, { a: 1, c: 10 });
check('첫 실행 전부 계산', () => {
  assert.equal(first.ok, true); assert.equal(first.outputs.d, 13);
  assert.equal(first.computed.length, 5); assert.equal(payRuns, 1);
});
const second = runIncremental(graph, executors, { a: 1, c: 10 }, first.cache);
check('같은 입력: pure 재사용, effect는 재실행', () => {
  assert.deepEqual(second.reused, ['a', 'c', 'b', 'd']);
  assert.deepEqual(second.computed, ['pay']); assert.equal(payRuns, 2);
});
const third = runIncremental(graph, executors, { a: 2, c: 10 }, second.cache);
check('변경된 가지 하위만 재계산', () => {
  assert.deepEqual(third.reused, ['c']);
  assert.equal(third.outputs.d, 15);
});
check('출력 cutoff: 결과가 같으면 하위 재사용', () => {
  const g = compileGraph([{ id: 'a' }, { id: 'b', deps: ['a'] }]);
  const exec = { a: ({ input }) => Math.min(input, 5), b: ({ deps }) => deps.a * 10 };
  const r1 = runIncremental(g, exec, { a: 9 });
  const r2 = runIncremental(g, exec, { a: 99 }, r1.cache);
  assert.deepEqual(r2.computed, ['a']); assert.deepEqual(r2.reused, ['b']);
  assert.equal(r2.outputs.b, 50);
});
check('위조 캐시 거부(해시 불일치 시 재계산)', () => {
  const forged = structuredClone(first.cache); forged.a.output = 999;
  const r = runIncremental(graph, executors, { a: 1, c: 10 }, forged);
  assert.equal(r.outputs.a, 2); assert.ok(r.computed.includes('a'));
});
check('실행기 없음·예외 fail-closed', () => {
  assert.equal(runIncremental(graph, {}, { a: 1, c: 1 }).ok, false);
  assert.equal(runIncremental(graph, { ...executors, a: () => { throw new Error(); } }, { a: 1, c: 1 }).ok, false);
});

const table = createArchetypeTable({
  columns: ['x', 'y'],
  entities: [{ id: 1, x: 1, y: 2 }, { id: 2, x: 3, y: 4 }, { id: 3, x: 5, y: 6 }],
});
check('아키타입 SoA 열 배열', () => {
  assert.equal(table.ok, true);
  assert.deepEqual(table.table.columns.x, [1, 3, 5]);
  assert.equal(table.table.signature, 'x+y');
});
check('swap-remove 순수 계획', () => {
  const removed = planArchetypeRemove(table, 1);
  assert.equal(removed.ok, true); assert.equal(removed.movedId, 3);
  assert.deepEqual(removed.table.ids, [3, 2]);
  assert.deepEqual(removed.table.columns.x, [5, 3]);
  assert.deepEqual(table.table.ids, [1, 2, 3]);
});
check('아키타입 위조 거부', () => {
  assert.equal(createArchetypeTable({ columns: ['x'], entities: [{ id: 1, x: NaN }] }).ok, false);
  assert.equal(createArchetypeTable({ columns: ['x'], entities: [{ id: 1, x: 1 }, { id: 1, x: 2 }] }).ok, false);
  assert.equal(planArchetypeRemove(table, 99).ok, false);
});

const desired = [
  { path: 'medieval-guild/src/rpg/a_v50.js', content: 'export const a=1;' },
  { path: 'medieval-guild/qa/test_a_v50.js', content: 'test' },
];
const plan1 = planGeneratedFiles([], desired);
check('코드생성 dry-run create·지문 결정론', () => {
  assert.deepEqual(plan1.actions.map((a) => a.action), ['create', 'create']);
  assert.equal(plan1.fingerprint, planGeneratedFiles([], desired).fingerprint);
});
check('멱등 재실행 skip', () => {
  const existing = plan1.actions.map((a) => ({ path: a.path, hash: a.hash, generated: true }));
  const plan2 = planGeneratedFiles(existing, desired);
  assert.equal(plan2.idempotent, true);
});
check('생성 파일만 update, 수작업 파일 conflict', () => {
  const existing = [
    { path: desired[0].path, hash: 'old', generated: true },
    { path: desired[1].path, hash: 'old', generated: false },
  ];
  const plan = planGeneratedFiles(existing, desired);
  assert.deepEqual(plan.actions.map((a) => a.action), ['update', 'conflict']);
  assert.deepEqual(plan.conflicts, [desired[1].path]);
});
check('경로 탈출·중복 거부', () => {
  assert.equal(planGeneratedFiles([], [{ path: '../evil.js', content: 'x' }]).ok, false);
  assert.equal(planGeneratedFiles([], [desired[0], desired[0]]).ok, false);
});

console.log(`\n${pass} pass, 0 fail — 다크뮤즈엔진 v${DARK_MUSE_ENGINE.version}`);
