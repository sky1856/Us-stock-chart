// BB3 edge_fuzz_audit 자체 테스트 — node qa/rpg_edge_fuzz_audit_test.js
// 실제 모듈/저장소 없이 스텁으로만 검증한다 (복사본 주입 경로 포함).
import { readFileSync } from 'node:fs';
import {
  EDGE_VALUES, createSeededRng, hashSeed, cloneValue, snapshotValue,
  serializeForReport, mutateInput, runCase, shrinkFailure,
  runEdgeFuzzAudit, formatAuditReport, createDefaultTargets, loadDefaultTargets,
} from './edge_fuzz_audit.js';

let pass = 0, fail = 0;
const check = (n, c) => { if (c) pass++; else { fail++; console.log('FAIL', n); } };

// ---- 시드 RNG 재현성
const seq = (seed) => { const r = createSeededRng(seed); return [r.next(), r.next(), r.int(1000)]; };
check('같은 시드 같은 수열', JSON.stringify(seq(42)) === JSON.stringify(seq(42)));
check('다른 시드 다른 수열', JSON.stringify(seq(42)) !== JSON.stringify(seq(43)));
check('문자열 시드 해시 안정', hashSeed('bb3') === hashSeed('bb3') && hashSeed('bb3') !== hashSeed('bb4'));

// ---- 엣지 코퍼스: 요구 종류 포함
const kinds = new Set(EDGE_VALUES.map((e) => e.kind));
for (const k of ['null', 'undefined', 'nan', 'negative', 'huge', 'infinity', 'empty_string', 'dup_array']) {
  check(`엣지 코퍼스 ${k}`, kinds.has(k));
}

// ---- 스냅샷/직렬화: 특수값 구분
check('NaN 스냅샷 구분', snapshotValue({ a: NaN }) !== snapshotValue({ a: null }));
check('-0 스냅샷 구분', snapshotValue(-0) !== snapshotValue(0));
check('undefined 키 보존', snapshotValue({ a: undefined }) !== snapshotValue({}));
check('보고 직렬화 JSON 안전', JSON.stringify(serializeForReport([NaN, Infinity, undefined, -0]))
  === '[{"$edge":"NaN"},{"$edge":"Infinity"},{"$edge":"undefined"},{"$edge":"-0"}]');

// ---- 좋은 스텁: 모든 엣지를 방어하는 순수 함수 → 전 케이스 통과
const goodStub = {
  module: 'stub_good', name: 'clampAdd',
  fn: (state, amount) => {
    const silver = Number.isFinite(state?.silver) ? Math.max(0, state.silver) : 0;
    const add = Number.isFinite(amount) ? Math.max(0, Math.min(amount, 1e9)) : 0;
    const claimed = Array.isArray(state?.claimed) ? state.claimed.filter((x) => typeof x === 'string') : [];
    return { silver: silver + add, claimed: [...new Set(claimed)] };
  },
  base: () => [{ silver: 100, claimed: ['a'] }, 50],
};
const goodReport = runEdgeFuzzAudit([goodStub], { seed: 7, iterations: 300 });
check('좋은 스텁 전 케이스 통과', goodReport.ok && goodReport.failedCases === 0);
check('케이스 수 집계', goodReport.totalCases === 300 && goodReport.byModule.stub_good.cases === 300);

// ---- 엣지 실제 주입 확인: 기록 스텁이 null/NaN/음수/초대형/undefined 를 모두 봄
const seen = [];
const recorder = {
  module: 'stub_rec', name: 'record',
  fn: (a, b) => { seen.push(a, b); return { ok: true }; },
  base: () => [{ silver: 1 }, 2],
};
runEdgeFuzzAudit([recorder], { seed: 3, iterations: 200 });
const flat = [];
const collect = (v) => { flat.push(v); if (v && typeof v === 'object') Object.values(v).forEach(collect); };
seen.forEach(collect);
check('null 주입됨', flat.includes(null));
check('undefined 주입됨', flat.includes(undefined));
check('NaN 주입됨', flat.some((v) => typeof v === 'number' && Number.isNaN(v)));
check('음수 주입됨', flat.some((v) => typeof v === 'number' && v < 0));
check('초대형 주입됨', flat.some((v) => typeof v === 'number' && v >= 1e12));

// ---- 나쁜 스텁들: 실패 종류별 탐지 + 보고 필드(seed/module/minimalInput)
const badCases = [
  ['throw', { fn: (s) => { if (!s || typeof s !== 'object') throw new TypeError('boom'); return { ok: true }; } }],
  ['input_mutated', { fn: (s) => { if (s && typeof s === 'object') s.silver = 0; return { ok: true }; } }],
  ['non_finite_result', { fn: (s, a) => ({ silver: (s?.silver ?? 0) + a }) }], // NaN 금액 → NaN 누출
  ['invariant', {
    fn: (s, a) => ({ silver: (Number.isFinite(s?.silver) ? s.silver : 0) + (Number.isFinite(a) ? a : 0) }),
    invariant: (r) => r.silver >= 0 || '잔액 음수',
  }],
];
for (const [kind, extra] of badCases) {
  const target = { module: `stub_${kind}`, name: 'bad', base: () => [{ silver: 100, junk: 'x'.repeat(10) }, 50], ...extra };
  const report = runEdgeFuzzAudit([target], { seed: 11, iterations: 200 });
  const f = report.failures.find((x) => x.kind === kind);
  check(`${kind} 탐지`, !!f && !report.ok);
  check(`${kind} 보고 필드`, !!f && f.seed === 11 && f.module === `stub_${kind}`
    && typeof f.caseSeed === 'number' && f.minimalInput !== undefined && Array.isArray(f.edgeKinds));
}

// ---- echo 제외: 오염된 입력을 그대로 반환하는 것은 비유한 누출로 치지 않음
const echoStub = {
  module: 'stub_echo', name: 'echo',
  fn: (s) => ({ ok: false, state: s }),
  base: () => [{ silver: 100 }],
};
check('입력 echo 는 non_finite 아님', runEdgeFuzzAudit([echoStub], { seed: 6, iterations: 100 }).ok);
check('새로 만든 NaN 은 탐지', runCase(
  { module: 'stub_echo', name: 'make', fn: () => ({ x: NaN }), base: () => [{}] }, [{}],
)?.kind === 'non_finite_result');
check('입력 NaN 1개로 결과 NaN 2개면 탐지', runCase(
  { module: 'stub_echo', name: 'make2', fn: (s) => ({ a: s.x, b: NaN }), base: () => [{ x: NaN }] }, [{ x: NaN }],
)?.kind === 'non_finite_result');

// ---- 비결정 스텁: 재전송 비교로 탐지
let counter = 0;
const nondet = {
  module: 'stub_nondet', name: 'tick',
  fn: () => ({ n: ++counter }),
  base: () => [{ silver: 1 }],
};
check('재전송 불일치 탐지',
  runEdgeFuzzAudit([nondet], { seed: 1, iterations: 5 }).failures.some((f) => f.kind === 'replay_mismatch'));

// ---- 중복호출 이중 적용 스텁: 같은 객체 재호출 시 결과 변동 탐지
const applied = new WeakMap();
const doubleApply = {
  module: 'stub_dup', name: 'apply',
  fn: (s) => { const n = (applied.get(s) || 0) + 1; applied.set(s, n); return { silver: (s?.silver || 0) + 10 * n }; },
  base: () => [{ silver: 100 }],
  duplicateModes: ['same'], // replay(복제)는 새 객체라 통과, same 에서만 잡혀야 함
};
check('중복호출 이중 적용 탐지',
  runEdgeFuzzAudit([doubleApply], { seed: 1, iterations: 5 }).failures.some((f) => f.kind === 'duplicate_mismatch'));

// ---- 재적용(정산 재전송): 좋은 정산 통과 / 이중 지급 탐지
const settleGood = {
  module: 'stub_settle', name: 'settle',
  fn: (save, id, reward) => {
    const claimed = Array.isArray(save?.claimedEventIds)
      ? save.claimedEventIds.filter((x) => typeof x === 'string') : [];
    if (!save || typeof save !== 'object' || !Number.isFinite(save.silver) || save.silver < 0
      || typeof id !== 'string' || !id
      || !Number.isFinite(reward?.silver) || reward.silver < 0 || reward.silver > 1e12) {
      return { ok: false, save: { silver: Number.isFinite(save?.silver) ? save.silver : 0, claimedEventIds: claimed }, silverGranted: 0 };
    }
    if (claimed.includes(id)) {
      return { ok: false, save: { silver: save.silver, claimedEventIds: claimed }, silverGranted: 0 };
    }
    return {
      ok: true, silverGranted: reward.silver,
      save: { silver: save.silver + reward.silver, claimedEventIds: [...claimed, id] },
    };
  },
  base: () => [{ silver: 287.20896, claimedEventIds: [] }, 'evt_1', { silver: 18 }],
  requireSerializable: true,
  reapply: {
    makeArgs: (r, args) => [r.save ?? args[0], args[1], args[2]],
    check: (second, first) => !first.ok || second.silverGranted === 0 || '이중 지급',
  },
};
check('좋은 정산 재전송 통과', runEdgeFuzzAudit([settleGood], { seed: 5, iterations: 200 }).ok);

const settleBad = {
  ...settleGood, module: 'stub_settle_bad',
  fn: (save, id, reward) => ({ // claimed 검사 없음 → 재전송마다 지급
    ok: true, silverGranted: reward?.silver || 0,
    save: { silver: (save?.silver || 0) + (reward?.silver || 0), claimedEventIds: [id] },
  }),
};
check('이중 지급 재적용 탐지',
  runEdgeFuzzAudit([settleBad], { seed: 5, iterations: 30 }).failures.some((f) => f.kind === 'reapply_violation'));

// ---- 축소(shrink): 불필요한 키 제거 + 실패 재현 유지
const throwBig = {
  module: 'stub_shrink', name: 'big',
  fn: (s) => { if (typeof s?.silver === 'number' && s.silver > 1000) throw new Error('too big'); return { ok: true }; },
  base: () => [{ silver: 1e12, junkA: 'aaaa', junkB: [1, 2, 3], junkC: { deep: true } }],
};
const minimal = shrinkFailure(throwBig, throwBig.base(), 'throw');
check('축소 후 junk 키 제거', !('junkA' in minimal[0]) && !('junkB' in minimal[0]) && !('junkC' in minimal[0]));
check('축소 입력 실패 재현', runCase(throwBig, minimal)?.kind === 'throw');

// ---- 재현성: 같은 시드 감사 2회 → 실패 보고 동일
const flaky = {
  module: 'stub_flaky', name: 'f',
  fn: (s, a) => { if (!s || typeof s !== 'object') throw new TypeError('no state'); return { silver: (s.silver ?? 0) + (Number.isFinite(a) ? a : 0) }; },
  base: () => [{ silver: 10 }, 5],
};
const r1 = runEdgeFuzzAudit([flaky], { seed: 99, iterations: 100 });
const r2 = runEdgeFuzzAudit([flaky], { seed: 99, iterations: 100 });
check('같은 시드 실패 보고 재현', JSON.stringify(r1.failures) === JSON.stringify(r2.failures) && r1.failures.length > 0);
check('보고 포맷에 seed/module/minimal', (() => {
  const text = formatAuditReport(r1);
  return text.includes('seed=99') && text.includes('module=stub_flaky') && text.includes('minimalInput=');
})());

// ---- 입력 불변 보장: 변형·감사 과정이 원본 base 를 건드리지 않음
const baseObj = [{ silver: 100, claimed: ['a'] }, 50];
const baseSnap = snapshotValue(baseObj);
mutateInput(baseObj, createSeededRng(1));
runEdgeFuzzAudit([{ module: 'stub_mut', name: 'm', fn: (s) => { if (s) s.silver = -1; return {}; }, base: baseObj }],
  { seed: 2, iterations: 50 });
check('원본 base 불변', snapshotValue(baseObj) === baseSnap);
check('cloneValue NaN 보존', Number.isNaN(cloneValue({ a: NaN }).a));

// ---- 기본 대상: 스텁 모듈 주입 시 존재하는 함수만 등록, 정산 재적용 포함
const stubModules = {
  hero_classes: { classStats: (id, lv) => ({ level: Number.isFinite(lv) ? Math.max(1, Math.min(99, lv)) : 1 }) },
  world_events: { settleWorldEventReward: settleGood.fn, validateWorldEventSave: () => ({ ok: true }) },
};
const defaultTargets = createDefaultTargets(stubModules);
check('스텁 주입 대상 등록', defaultTargets.some((t) => t.module === 'hero_classes' && t.name === 'classStats'));
check('없는 모듈 대상 제외', !defaultTargets.some((t) => t.module === 'boss_raids'));
const settleTarget = defaultTargets.find((t) => t.name === 'settleWorldEventReward');
check('정산 대상 재적용/직렬화 검사 포함', !!settleTarget?.reapply && settleTarget.requireSerializable === true);
check('스텁 기본 대상 감사 통과', runEdgeFuzzAudit(defaultTargets, { seed: 4, iterations: 100 }).ok);

// ---- 상대 import: src 없는 로컬 환경에서는 throw 없이 skipped 기록
const loaded = await loadDefaultTargets();
check('모듈 없으면 skipped 기록·무throw',
  Array.isArray(loaded.targets) && loaded.skipped.length + Object.keys(loaded.modules).length === 7);

// ---- 실제 저장소 미사용: 감사 소스에 저장 API 없음
const src = readFileSync(new URL('./edge_fuzz_audit.js', import.meta.url), 'utf8');
for (const banned of ['localStorage', 'sessionStorage', 'indexedDB', 'writeFile', 'createWriteStream']) {
  check(`저장 API 미사용 ${banned}`, !src.includes(banned));
}

console.log(`edge_fuzz_audit test: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
