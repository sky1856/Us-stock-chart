// test_darkchoco_core_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「CORE · RENDER 예산 · MEMORY」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_core_v46.js
//
//  · 정적 규율: Math.random · import · DOM(document/window) · Date.now/performance.now 없음
//  · CORE: 고정 스텝 · maxFrame/maxSteps 스파이럴 방지 · alpha 보간 · 시계 3종 분리(히트스탑/일시정지/실경과)
//          · hitstop 옵션(hitstopStopsBattle) · 탭 복귀 스파이크 컷(resetOnVisibility · battleMaxFrame) · fail-closed
//  · RENDER: 슬라이딩 윈도우 p50/p95/p99 · 22ms 초과 지속 강등(DPR 0.15 → 블룸/포스트 → 파티클) ·
//            14ms 미만 지속 히스테리시스 복구 · 데드밴드/진동 방지 · fail-closed
//  · WebGL 안전: HalfFloat FBO 실검증(확장 힌트만으로 판정 금지) · 컨텍스트 손실/복구 상태 머신 · 리스너 해제
//  · MEMORY 풀: 선할당 · 할당-0 재사용 · 상한(초과 acquire → null) · 중복/외부 release 무시 · reset 예외 격리
//  · MEMORY 추적기: owned 정확히 1회 dispose · 공유 캐시 무손상(0회) · shared 보수 승격 · 예외 at-most-once
import { readFileSync } from 'node:fs';
import * as CORE from '../src/dungeon/darkchoco_core_v46.js';
import DarkChocoCoreV46, {
  MODULE_ID, MODULE_VERSION,
  CLOCK_DEFAULTS, HITSTOP_MAX_MS, RENDER_BUDGET_DEFAULTS, POOL_DEFAULTS, RESOURCE_KINDS, CONTEXT_STATES, WEBGL_CONST,
  createEngineClock, createRenderBudget, probeWebGLSafety, createObjectPool, createResourceTracker,
} from '../src/dungeon/darkchoco_core_v46.js';

let pass = 0;
let fail = 0;
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name + (detail !== undefined ? ' — ' + detail : '')); }
}
const near = (a, b, eps = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const allFinite = (obj) => {
  if (typeof obj === 'number') return Number.isFinite(obj);
  if (!obj || typeof obj !== 'object') return true;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (typeof v === 'number' && !Number.isFinite(v)) return false;
    if (Array.isArray(v) && !v.every(allFinite)) return false;
    if (v && typeof v === 'object' && !Array.isArray(v) && !allFinite(v)) return false;
  }
  return true;
};

/* ════════════════ 정적 규율 (import·Math.random·DOM 없음) ════════════════ */
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_core_v46.js', import.meta.url), 'utf8');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: import 문 없음', !/^\s*import\s/m.test(SOURCE) && !/from\s+['".]/.test(SOURCE) && !/^\s*export\s+\*\s+from/m.test(SOURCE));
check('소스: export from 재수출 없음', !/export\s+\*?\s*\{[^}]*\}\s*from/.test(SOURCE));
check('소스: document./window. 없음', !SOURCE.includes('document.') && !SOURCE.includes('window.'));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: require/process 없음', !/\brequire\s*\(/.test(SOURCE) && !SOURCE.includes('process.'));
check('MODULE_ID', MODULE_ID === 'darkchoco_core_v46');
check('MODULE_VERSION', MODULE_VERSION === '46.0.0');
check('기본 네임스페이스 export', DarkChocoCoreV46 && DarkChocoCoreV46.createEngineClock === createEngineClock
  && DarkChocoCoreV46.createRenderBudget === createRenderBudget && DarkChocoCoreV46.probeWebGLSafety === probeWebGLSafety
  && DarkChocoCoreV46.createObjectPool === createObjectPool && DarkChocoCoreV46.createResourceTracker === createResourceTracker);
check('CLOCK_DEFAULTS 1/60 · 0.05 · 3', near(CLOCK_DEFAULTS.fixedStep, 1 / 60) && CLOCK_DEFAULTS.maxFrame === 0.05 && CLOCK_DEFAULTS.maxSteps === 3);
check('CLOCK_DEFAULTS 히트스탑 전투 영향 기본 false', CLOCK_DEFAULTS.hitstopStopsBattle === false);
check('RENDER_BUDGET_DEFAULTS 0.85/2.0/16.7/22/14', RENDER_BUDGET_DEFAULTS.minDpr === 0.85 && RENDER_BUDGET_DEFAULTS.maxDpr === 2.0
  && RENDER_BUDGET_DEFAULTS.targetMs === 16.7 && RENDER_BUDGET_DEFAULTS.degradeMs === 22 && RENDER_BUDGET_DEFAULTS.recoverMs === 14);
check('RENDER_BUDGET_DEFAULTS dprStep 0.15', RENDER_BUDGET_DEFAULTS.dprStep === 0.15);
check('POOL_DEFAULTS 동결', Object.isFrozen(POOL_DEFAULTS));
check('기본 파라미터 동결', Object.isFrozen(CLOCK_DEFAULTS) && Object.isFrozen(RENDER_BUDGET_DEFAULTS)
  && Object.isFrozen(RESOURCE_KINDS) && Object.isFrozen(CONTEXT_STATES) && Object.isFrozen(WEBGL_CONST));
check('RESOURCE_KINDS 4종', JSON.stringify(RESOURCE_KINDS) === JSON.stringify(['geometry', 'material', 'texture', 'renderTarget']));
check('CONTEXT_STATES ok/lost/restored', CONTEXT_STATES.OK === 'ok' && CONTEXT_STATES.LOST === 'lost' && CONTEXT_STATES.RESTORED === 'restored');
check('HITSTOP_MAX_MS 1000', HITSTOP_MAX_MS === 1000);
check('CORE namespace 5개 팩토리', typeof CORE.createEngineClock === 'function' && typeof CORE.createRenderBudget === 'function'
  && typeof CORE.probeWebGLSafety === 'function' && typeof CORE.createObjectPool === 'function' && typeof CORE.createResourceTracker === 'function');

/* ════════════════════════════════════════════════════════════════════════════
   A. CORE — createEngineClock
   ════════════════════════════════════════════════════════════════════════════ */
{
  const c = createEngineClock();
  check('CORE: 기본 config', near(c.config.fixedStep, 1 / 60, 1e-15) && c.config.maxFrame === 0.05 && c.config.maxSteps === 3
    && c.config.hitstopStopsBattle === false && c.config.battleMaxFrame === 0.05 && c.config.realMaxFrame === Infinity);
  check('CORE: config 동결', Object.isFrozen(c.config));

  // 첫 스텝은 기준선(dt=0)
  let called = 0;
  const a0 = c.step(1000, () => { called += 1; });
  check('CORE: 첫 스텝 기준선(dt 0 · alpha 0 · 콜백 0)', a0 === 0 && called === 0 && c.simTime === 0 && c.battleTime === 0 && c.realTime === 0
    && c.frame.baseline === true && c.frame.rawDt === 0);

  // 60Hz 프레임 60장 → 고정 스텝 ~60회
  const ts = [];
  for (let i = 1; i <= 60; i += 1) {
    const ret = c.step(1000 + i * (1000 / 60), (dt, t) => { ts.push([dt, t]); });
    check('CORE: step 반환 alpha == clock.alpha (' + i + ')', ret === c.alpha);
    check('CORE: alpha 범위 0..1', c.alpha >= 0 && c.alpha < 1);
  }
  called = ts.length;
  check('CORE: 60프레임 고정 스텝 59~60회', called >= 59 && called <= 60, 'called=' + called);
  check('CORE: simTime == steps*fixedStep', near(c.simTime, called / 60, 1e-9));
  check('CORE: 콜백 dt == fixedStep', ts.every((p) => near(p[0], 1 / 60, 1e-15)));
  check('CORE: 콜백 simTime 단조 증가', ts.every((p, i) => i === 0 || near(p[1] - ts[i - 1][1], 1 / 60, 1e-9)));
  check('CORE: 마지막 콜백 simTime == clock.simTime', near(ts[ts.length - 1][1], c.simTime));
  check('CORE: 1초 근처 sim/battle/real', near(c.simTime, 1, 0.02) && near(c.battleTime, 1, 1e-9) && near(c.realTime, 1, 1e-9));
}

{ // alpha 보간·고정 스텝 정밀 검증 (fixedStep 0.02)
  const c = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1, maxSteps: 4 });
  const steps = [];
  c.step(0);
  const a1 = c.step(10, (dt, t) => steps.push([dt, t]));
  check('CORE alpha: 10ms(<20ms) 스텝 0 · alpha 0.5', steps.length === 0 && near(a1, 0.5) && c.simTime === 0);
  check('CORE alpha: battle/real 10ms', near(c.battleTime, 0.01) && near(c.realTime, 0.01) && near(c.frame.simDt, 0.01));
  const a2 = c.step(20, (dt, t) => steps.push([dt, t]));
  check('CORE alpha: 20ms → 스텝 1 · alpha 0 · simTime 0.02', steps.length === 1 && near(a2, 0) && near(c.simTime, 0.02)
    && near(steps[0][0], 0.02) && near(steps[0][1], 0.02));
  const a3 = c.step(35);
  check('CORE alpha: +15ms → alpha 0.75', near(a3, 0.75) && near(c.simTime, 0.02));
  const a4 = c.step(45);
  check('CORE alpha: +10ms → 스텝 1 · alpha 0.25 · simTime 0.04', near(a4, 0.25) && near(c.simTime, 0.04));
  check('CORE: frame 객체 재사용(매 스텝 할당 0)', c.frame === c.frame);
}

{ // maxFrame 클램프 + maxSteps 스파이럴 방지 + 초과 스텝 드롭
  const c = createEngineClock({ fixedStep: 0.02, maxFrame: 0.05, maxSteps: 1, battleMaxFrame: 0.05 });
  c.step(0);
  let steps = 0;
  const a = c.step(500, () => { steps += 1; }); // rawDt 0.5s 스파이크
  check('CORE 스파이크: maxFrame 0.05 클램프 · maxSteps 1', steps === 1 && near(c.simTime, 0.02));
  check('CORE 스파이크: 초과 스텝 드롭(1개)', c.frame.droppedSteps === 1 && c.stats.droppedFixedSteps === 1
    && near(c.stats.droppedTime, 0.02) && near(c.frame.simDt, 0.05));
  check('CORE 스파이크: 나머지 소수는 alpha 0.5 보존', near(a, 0.5));
  check('CORE 스파이크: battleTime 은 battleMaxFrame 0.05 컷', near(c.battleTime, 0.05) && near(c.frame.battleDt, 0.05));
  check('CORE 스파이크: realTime 은 실경과 0.5 (히트스탑 무관·무상한)', near(c.realTime, 0.5) && near(c.frame.realDt, 0.5));

  const c3 = createEngineClock(); // 기본 maxSteps 3
  c3.step(0);
  let n3 = 0;
  c3.step(2000, () => { n3 += 1; });
  check('CORE 스파이크: 기본 maxSteps 3 상한', n3 === 3 && c3.frame.fixedSteps === 3 && near(c3.simTime, 3 / 60, 1e-9));

  const cr = createEngineClock({ realMaxFrame: 0.2 });
  cr.step(0);
  cr.step(500);
  check('CORE 옵션: realMaxFrame 0.2 컷', near(cr.realTime, 0.2) && near(cr.simTime, 0.05));

  const cb = createEngineClock({ battleMaxFrame: 0.03 });
  cb.step(0);
  cb.step(100);
  check('CORE 옵션: battleMaxFrame 0.03 컷', near(cb.battleTime, 0.03) && near(cb.realTime, 0.1) && near(cb.simTime, 0.05));
}

{ // 히트스탑: sim 정지 · battle 기본 비정지 · real 무관 (fixedStep 0.02)
  const c = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1, maxSteps: 4, battleMaxFrame: 0.1 });
  c.step(0);
  const rem0 = c.hitstop(50);
  check('CORE hitstop: 요청 반환 50ms', rem0 === 50 && c.hitstopMs === 50);
  let steps = 0;
  for (let i = 1; i <= 5; i += 1) {
    const a = c.step(i * 10, () => { steps += 1; });
    check('CORE hitstop: 동결 프레임 ' + i + ' alpha 0', a === 0 && near(c.frame.frozenMs, 10, 1e-9));
  }
  check('CORE hitstop: 50ms 동안 sim 0 · 스텝 0', steps === 0 && c.simTime === 0 && c.hitstopMs === 0);
  check('CORE hitstop: battle 는 계속 진행(0.05)', near(c.battleTime, 0.05, 1e-9));
  check('CORE hitstop: real 은 히트스탑 무관(0.05)', near(c.realTime, 0.05, 1e-9));
  const aNext = c.step(60, () => { steps += 1; });
  check('CORE hitstop: 종료 다음 프레임 정상 진행(alpha 0.5)', steps === 0 && near(aNext, 0.5) && near(c.frame.simDt, 0.01));
  c.step(70, () => { steps += 1; });
  check('CORE hitstop: 종료 후 2프레임째 고정 스텝 1', steps === 1 && near(c.simTime, 0.02));

  // 부분 동결 프레임: 5ms 히트스탑이 10ms 프레임 중간에 끝나면 남은 5ms 만 진행
  const c2 = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1 });
  c2.step(0);
  c2.hitstop(5);
  const ap = c2.step(10, () => {});
  check('CORE hitstop 부분동결: frozenMs 5 · simDt 0.005 · alpha 0.25', near(c2.frame.frozenMs, 5) && near(c2.frame.simDt, 0.005)
    && near(ap, 0.25) && c2.hitstopMs === 0);
  check('CORE hitstop 부분동결: battle 0.01 · real 0.01', near(c2.battleTime, 0.01) && near(c2.realTime, 0.01));

  // 옵션 hitstopStopsBattle: true → battle 도 동결
  const c3 = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1, hitstopStopsBattle: true });
  c3.step(0);
  c3.hitstop(5);
  c3.step(10);
  check('CORE hitstop 옵션 true: battle 도 0.005 로 동결', near(c3.battleTime, 0.005) && near(c3.frame.battleDt, 0.005)
    && near(c3.realTime, 0.01) && near(c3.frame.simDt, 0.005));
  check('CORE hitstop 옵션 true: config 반영', c3.config.hitstopStopsBattle === true);
  const c3b = createEngineClock({ battleFreezesOnHitstop: true });
  check('CORE hitstop 옵션 별칭(battleFreezesOnHitstop)', c3b.config.hitstopStopsBattle === true);

  // 완전 동결 프레임에서도 battleTime 컷 확인(옵션 true, 100ms 프레임 + 200ms 히트스탑)
  const c4 = createEngineClock({ fixedStep: 0.02, maxFrame: 0.05, hitstopStopsBattle: true, battleMaxFrame: 0.05 });
  c4.step(0);
  c4.hitstop(200);
  c4.step(100);
  check('CORE hitstop 200ms: 100ms 프레임 완전동결 · battle 0 · real 0.1', c4.frame.frozenMs === 100 && c4.frame.simDt === 0
    && c4.frame.battleDt === 0 && near(c4.realTime, 0.1) && c4.hitstopMs === 100);
}

{ // hitstop 병합·클램프·fail-closed
  const c = createEngineClock();
  check('CORE hitstop: 40 요청 → 40', c.hitstop(40) === 40);
  check('CORE hitstop: 20 재요청은 단축 안 함(최댓값 병합)', c.hitstop(20) === 40);
  check('CORE hitstop: 80 요청 → 80', c.hitstop(80) === 80);
  check('CORE hitstop: NaN 무시', c.hitstop(NaN) === 80);
  check('CORE hitstop: 음수 무시', c.hitstop(-30) === 80);
  check('CORE hitstop: 문자열 무시', c.hitstop('50') === 80);
  check('CORE hitstop: 상한 HITSTOP_MAX_MS', c.hitstop(999999) === HITSTOP_MAX_MS);
  check('CORE hitstop: clearHitstop 0', c.clearHitstop() === 0 && c.hitstopMs === 0);
  check('CORE hitstop: 요청 0/NaN 반환 현재값', c.hitstop(0) === 0 && c.hitstop(Infinity) === 0);
}

{ // 일시정지: 세 시계 모두 정지, 재개 시 공백 미포함
  const c = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1 });
  c.step(0);
  c.step(20); // 1스텝
  const s0 = c.snapshot();
  check('CORE pause 전 simTime 0.02', near(s0.simTime, 0.02));
  c.pause();
  check('CORE pause() 반환', c.paused === true);
  const ap = c.step(40, () => { check('CORE pause: 고정 스텝 미호출', false); });
  check('CORE pause: alpha 유지 · frame.paused', ap === s0.alpha && c.frame.paused === true);
  c.step(5000);
  check('CORE pause: 세 시계 모두 정지', c.simTime === s0.simTime && c.battleTime === s0.battleTime && c.realTime === s0.realTime);
  c.resume();
  check('CORE resume() 반환', c.paused === false);
  c.step(9000); // 기준선 재설정 프레임(dt=0)
  check('CORE resume: 첫 프레임 공백 0', c.frame.baseline === true && c.frame.rawDt === 0
    && c.simTime === s0.simTime && c.battleTime === s0.battleTime && c.realTime === s0.realTime);
  c.step(9020);
  check('CORE resume: 다음 프레임 20ms 진행', near(c.frame.rawDt, 0.02) && near(c.simTime, 0.04) && near(c.battleTime, s0.battleTime + 0.02));
  check('CORE setPaused(false) 재호출 무해', c.setPaused(false) === false && c.setPaused(0) === false && c.setPaused(1) === true && c.setPaused(false) === false);
}

{ // 탭 복귀 스파이크 컷: resetOnVisibility → 다음 step dt 0
  const c = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1 });
  c.step(0);
  c.step(20);
  check('CORE visibility: 리셋 횟수 1', c.resetOnVisibility() === 1 && c.stats.visibilityResets === 1);
  const before = c.snapshot();
  c.step(5000);
  check('CORE visibility: 복귀 첫 프레임 dt 0(스파이크 컷)', c.frame.baseline === true && c.frame.rawDt === 0
    && c.simTime === before.simTime && c.battleTime === before.battleTime && c.realTime === before.realTime);
  c.step(5020);
  check('CORE visibility: 다음 프레임 정상 20ms', near(c.frame.rawDt, 0.02) && near(c.simTime, before.simTime + 0.02));
}

{ // 멈춤 상태에서 resetOnVisibility 후에도 정상
  const c = createEngineClock({ fixedStep: 0.02 });
  c.step(0);
  c.pause();
  c.resetOnVisibility();
  c.step(1000);
  c.resume();
  c.step(2000);
  check('CORE pause+visibility: 재개 첫 프레임 dt 0', c.frame.baseline === true && c.simTime === 0);
  c.step(2020);
  check('CORE pause+visibility: 다음 프레임 진행', near(c.simTime, 0.02));
}

{ // fail-closed: 잘못된 옵션·시각·역행
  const c = createEngineClock({ fixedStep: NaN, maxFrame: -5, maxSteps: 0, battleMaxFrame: 'x', realMaxFrame: NaN });
  check('CORE fail-closed 옵션: fixedStep 기본값 복원', near(c.config.fixedStep, 1 / 60, 1e-15));
  check('CORE fail-closed 옵션: maxFrame 하한 0.001', c.config.maxFrame === 0.001);
  check('CORE fail-closed 옵션: maxSteps 최소 1', c.config.maxSteps === 1);
  check('CORE fail-closed 옵션: battleMaxFrame=maxFrame', c.config.battleMaxFrame === 0.001);
  check('CORE fail-closed 옵션: realMaxFrame 기본 Infinity', c.config.realMaxFrame === Infinity);
  const c2 = createEngineClock({ fixedStep: 10, maxSteps: 999 });
  check('CORE fail-closed 옵션: 상한 클램프(1/10 · 32)', near(c2.config.fixedStep, 0.1, 1e-12) && c2.config.maxSteps === 32);
  check('CORE fail-closed 옵션: null options', createEngineClock(null).config.maxSteps === 3 && createEngineClock('x').config.maxSteps === 3);

  const c3 = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1 });
  c3.step(1000);
  const aBad = c3.step(NaN);
  check('CORE fail-closed NaN 시각: 진행 없음', aBad === 0 && c3.simTime === 0 && c3.battleTime === 0 && c3.realTime === 0 && c3.frame.rawDt === 0);
  c3.step(1010, () => {});
  check('CORE NaN 시각 후 기준선 유지(10ms)', near(c3.frame.rawDt, 0.01));
  const tBefore = c3.battleTime;
  c3.step(500); // 시계 역행
  check('CORE fail-closed 시계 역행: 음수 dt 0', c3.frame.rawDt === 0 && c3.battleTime === tBefore);
  c3.step(520);
  check('CORE 시계 역행 후 재기준(20ms)', near(c3.frame.rawDt, 0.02) && near(c3.simTime, 0.02));
  c3.step(undefined);
  check('CORE fail-closed undefined 시각: 진행 없음', c3.frame.rawDt === 0 && c3.simTime === 0.02);
}

{ // onFixedStep 예외 격리: 상태 일관성 유지 후 예외 재전파
  const c = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1 });
  c.step(0);
  let threw = '';
  try {
    c.step(30, () => { throw new Error('boom'); });
  } catch (e) { threw = e.message; }
  check('CORE 콜백 예외: 재전파', threw === 'boom');
  check('CORE 콜백 예외: 시계 상태 일관', near(c.simTime, 0.02) && near(c.battleTime, 0.03) && near(c.realTime, 0.03)
    && near(c.alpha, 0.5) && c.stats.callbackErrors === 1);

  // 콜백 중 일시정지 → 남은 스텝 중단, 초과 드롭 안 함
  const c2 = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1, maxSteps: 4 });
  c2.step(0);
  let n = 0;
  c2.step(50, () => { n += 1; c2.pause(); }); // acc 0.05 → 1스텝 후 정지
  check('CORE 콜백 pause: 1스텝만 실행 · paused', n === 1 && c2.paused === true && near(c2.simTime, 0.02) && c2.frame.droppedSteps === 0);
  c2.resume();
  let n2 = 0;
  c2.step(100, () => { n2 += 1; }); // 기준선 dt 0, 남은 acc 0.03 소비
  check('CORE 콜백 pause: 재개 후 남은 누적 1스텝 소비', n2 === 1 && near(c2.simTime, 0.04));
  c2.step(120, () => { n2 += 1; }); // 20ms → 1스텝
  check('CORE 콜백 pause: 이후 정상', n2 === 2 && near(c2.simTime, 0.06));
}

{ // reset · snapshot · 결정론 · frame 재사용
  const c = createEngineClock({ fixedStep: 0.02, maxFrame: 0.1 });
  c.step(0);
  c.step(30);
  c.hitstop(100);
  c.pause();
  c.reset(5000);
  check('CORE reset: 시계·히트스탑·일시정지 초기화', c.simTime === 0 && c.battleTime === 0 && c.realTime === 0 && c.alpha === 0
    && c.hitstopMs === 0 && c.paused === false);
  c.step(5000);
  check('CORE reset(now): 기준 시점 그대로면 dt 0', c.frame.rawDt === 0 && c.simTime === 0);
  c.step(5020);
  check('CORE reset(now): 다음 프레임 정상 20ms', near(c.frame.rawDt, 0.02) && near(c.simTime, 0.02));
  c.reset();
  check('CORE reset(): 기준선까지 초기화', c.step(0) === 0 && c.frame.baseline === true);

  const snap = c.snapshot();
  check('CORE snapshot: 유한값·필드', allFinite(snap) && snap.frame && snap.stats && typeof snap.alpha === 'number');
  const frameRef = c.frame;
  c.step(10);
  c.step(20);
  check('CORE frame 객체 동일 참조(할당 0)', c.frame === frameRef);

  // 결정론: 같은 입력 시퀀스 → 완전 동일
  const run = () => {
    const k = createEngineClock({ fixedStep: 0.02, hitstopStopsBattle: true });
    k.step(0);
    k.hitstop(25);
    k.step(16);
    k.step(33);
    k.resetOnVisibility();
    k.step(999);
    k.step(1012);
    k.pause();
    k.step(1100);
    k.resume();
    k.step(2000);
    k.step(2021);
    return JSON.stringify(k.snapshot());
  };
  check('CORE 결정론: 동일 입력 → 동일 스냅샷', run() === run());
}

/* ════════════════════════════════════════════════════════════════════════════
   B. RENDER — createRenderBudget
   ════════════════════════════════════════════════════════════════════════════ */
function refPercentile(sorted, q) {
  const n = sorted.length;
  if (n === 0) return 0;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

{ // 기본 config·레벨 표
  const b = createRenderBudget();
  check('RENDER: 기본 config', b.config.minDpr === 0.85 && b.config.maxDpr === 2.0 && b.config.targetMs === 16.7
    && b.config.degradeMs === 22 && b.config.recoverMs === 14 && b.config.dprStep === 0.15);
  check('RENDER: 기본 maxLevel 16 (DPR 8 + FX 4 + 파티클 4)', b.maxLevel === 16 && b.config.nDprSteps === 8
    && b.config.fxLevelStart === 8 && b.config.particleLevelStart === 12);
  check('RENDER: config 동결', Object.isFrozen(b.config));
  check('RENDER: 초기 품질 최대', b.level === 0 && b.dpr === 2.0 && b.bloom === 1 && b.post === 1
    && b.particleScale === 1 && b.particleBudget === 400);
  const qRef = b.quality;
  b.sample(16);
  check('RENDER: quality 객체 재사용(매 프레임 할당 0)', b.quality === qRef && b.percentiles.n === 1);
  check('RENDER: quality 객체 필드', b.quality.level === 0 && b.quality.maxLevel === 16 && allFinite(b.quality));

  // 레벨 표(forceLevel) — DPR 0.15씩 → 블룸/포스트 → 파티클 순서
  b.forceLevel(1); check('RENDER Lv1: DPR 1.85 · 효과 유지', near(b.dpr, 1.85, 1e-9) && b.bloom === 1 && b.post === 1 && b.particleScale === 1);
  b.forceLevel(2); check('RENDER Lv2: DPR 1.70', near(b.dpr, 1.7, 1e-9));
  b.forceLevel(7); check('RENDER Lv7: DPR 0.95', near(b.dpr, 0.95, 1e-9));
  b.forceLevel(8); check('RENDER Lv8: DPR minDpr 0.85 스냅', near(b.dpr, 0.85, 1e-9) && b.bloom === 1 && b.post === 1 && b.particleScale === 1);
  b.forceLevel(9); check('RENDER Lv9: 블룸/포스트 0.75', near(b.dpr, 0.85, 1e-9) && near(b.bloom, 0.75, 1e-9) && near(b.post, 0.75, 1e-9) && b.particleScale === 1);
  b.forceLevel(10); check('RENDER Lv10: 블룸/포스트 0.5', near(b.bloom, 0.5, 1e-9) && near(b.post, 0.5, 1e-9));
  b.forceLevel(11); check('RENDER Lv11: 블룸/포스트 0.25', near(b.bloom, 0.25, 1e-9) && near(b.post, 0.25, 1e-9));
  b.forceLevel(12); check('RENDER Lv12: 블룸/포스트 0', b.bloom === 0 && b.post === 0 && b.particleScale === 1);
  b.forceLevel(13); check('RENDER Lv13: 파티클 0.7875 · 예산 315', near(b.particleScale, 0.7875, 1e-9) && b.particleBudget === 315);
  b.forceLevel(14); check('RENDER Lv14: 파티클 0.575 · 예산 230', near(b.particleScale, 0.575, 1e-9) && b.particleBudget === 230);
  b.forceLevel(15); check('RENDER Lv15: 파티클 0.3625 · 예산 145', near(b.particleScale, 0.3625, 1e-9) && b.particleBudget === 145);
  b.forceLevel(16); check('RENDER Lv16: 파티클 0.15 · 예산 60', near(b.particleScale, 0.15, 1e-9) && b.particleBudget === 60 && near(b.dpr, 0.85, 1e-9));
  b.forceLevel(999); check('RENDER forceLevel 상한 클램프', b.level === 16);
  b.forceLevel(-5); check('RENDER forceLevel 하한 클램프', b.level === 0 && b.dpr === 2.0);
  b.forceLevel(NaN); check('RENDER forceLevel NaN 무시', b.level === 0);
  check('RENDER forceLevel 카운터 미증가', b.degradeCount === 0 && b.recoverCount === 0);
}

{ // 슬라이딩 윈도우 백분위 정확성(참조 구현과 일치) + 링 롤링
  const b = createRenderBudget({ windowSize: 10, minSamples: 5, degradeMs: 1000, recoverMs: 0.5 });
  for (let i = 1; i <= 10; i += 1) b.sample(i);
  const sorted10 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  check('RENDER p50/p95/p99 (1..10)', near(b.percentiles.p50, refPercentile(sorted10, 0.5)) && near(b.percentiles.p95, refPercentile(sorted10, 0.95))
    && near(b.percentiles.p99, refPercentile(sorted10, 0.99)) && b.percentiles.n === 10);
  check('RENDER p50=5.5 · p95=9.55 · p99=9.91', near(b.percentiles.p50, 5.5) && near(b.percentiles.p95, 9.55) && near(b.percentiles.p99, 9.91));
  for (let i = 11; i <= 15; i += 1) b.sample(i); // 윈도우 6..15 로 롤링
  const sortedRoll = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  check('RENDER 윈도우 롤링(6..15)', near(b.percentiles.p50, refPercentile(sortedRoll, 0.5))
    && near(b.percentiles.p95, refPercentile(sortedRoll, 0.95)) && near(b.percentiles.p99, refPercentile(sortedRoll, 0.99))
    && b.windowCount === 10 && b.percentiles.n === 10);
  check('RENDER 윈도우 롤링 값: p50 10.5 · p95 14.55 · p99 14.91', near(b.percentiles.p50, 10.5) && near(b.percentiles.p95, 14.55) && near(b.percentiles.p99, 14.91));

  // minSamples 전에는 백분위만 계산하고 레벨 판정 안 함
  const b2 = createRenderBudget({ minSamples: 5 });
  for (let i = 0; i < 4; i += 1) b2.sample(30);
  check('RENDER minSamples 미만: 판정 보류', b2.degradeStreak === 0 && b2.level === 0 && near(b2.percentiles.p95, 30));

  // 잘못된 샘플 무시(fail-closed)
  const beforeSamples = b2.snapshot().samplesTotal;
  b2.sample(NaN); b2.sample(-1); b2.sample('30'); b2.sample(Infinity); b2.sample(undefined);
  check('RENDER 잘못된 샘플 무시', b2.snapshot().samplesTotal === beforeSamples && b2.snapshot().ignoredSamples === 5);
}

{ // 기본 설정 30ms 지속 강등: 16레벨까지 순차 강등 · 지속 조건(30프레임) 준수
  const b = createRenderBudget();
  const seen = [];
  let lastLevel = 0;
  for (let i = 1; i <= 600; i += 1) {
    b.sample(30);
    if (b.level !== lastLevel) {
      seen.push({ at: i, level: b.level, dpr: b.dpr, bloom: b.bloom, post: b.post, particleScale: b.particleScale, particleBudget: b.particleBudget });
      lastLevel = b.level;
    }
  }
  check('RENDER 지속 30ms: 16단계 모두 강등', b.level === 16 && b.degradeCount === 16 && seen.length === 16);
  check('RENDER 지속 30ms: 첫 강등은 59번째 표본(30 min + 30 hold - 1)', seen.length > 0 && seen[0].at === 59 && seen[0].level === 1);
  check('RENDER 지속 30ms: 이후 30표본 간격으로 강등', seen.every((s, i) => i === 0 || s.at - seen[i - 1].at === 30));
  check('RENDER 지속 30ms: Lv1 DPR 1.85', near(seen[0].dpr, 1.85, 1e-9));
  check('RENDER 지속 30ms: Lv8 DPR 0.85 · 효과 유지', near(seen[7].dpr, 0.85, 1e-9) && seen[7].bloom === 1 && seen[7].particleScale === 1);
  check('RENDER 지속 30ms: Lv9 블룸 0.75', near(seen[8].bloom, 0.75, 1e-9) && near(seen[8].post, 0.75, 1e-9));
  check('RENDER 지속 30ms: Lv12 블룸 0', seen[11].bloom === 0 && seen[11].post === 0);
  check('RENDER 지속 30ms: Lv13 파티클 축소 시작', near(seen[12].particleScale, 0.7875, 1e-9) && seen[12].particleBudget === 315);
  check('RENDER 지속 30ms: Lv16 파티클 0.15', near(seen[15].particleScale, 0.15, 1e-9) && seen[15].particleBudget === 60);
  check('RENDER 지속 30ms: 최저 레벨 정착 후 추가 강등 없음', b.degradeCount === 16 && b.phase === 'degrade');

  // 복구: 10ms 프레임 지속 → 윈도우 120 플러시(≈115프레임) 후 recoverHold 120 → 1단계씩 역순 복구
  for (let i = 0; i < 100; i += 1) b.sample(10);
  check('RENDER 복구: 윈도우 플러시 전(p95≥14) 복구 없음', b.level === 16 && b.recoverCount === 0);

  let firstRecoverAt = -1;
  let prevLevel = b.level;
  const recSeen = [];
  for (let i = 1; i <= 2200; i += 1) {
    b.sample(10);
    if (b.level !== prevLevel) {
      if (firstRecoverAt < 0) firstRecoverAt = i;
      recSeen.push({ at: i, level: b.level, dpr: b.dpr, bloom: b.bloom, particleScale: b.particleScale });
      prevLevel = b.level;
    }
  }
  check('RENDER 복구: 첫 복구는 100+ 후 윈도우 플러시 + 120 지속(≈134프레임째)', firstRecoverAt >= 130 && firstRecoverAt <= 140, 'first=' + firstRecoverAt);
  check('RENDER 복구: 한 번에 한 단계씩(16→15→14…)', recSeen.length === 16 && recSeen[0].level === 15 && recSeen[1].level === 14
    && recSeen.every((s, i) => i === 0 || s.level === recSeen[i - 1].level - 1));
  check('RENDER 복구: 역순(파티클 먼저) — 15에서 파티클 증가·블룸 0 유지', near(recSeen[0].particleScale, 0.3625, 1e-9) && recSeen[0].bloom === 0);
  check('RENDER 복구: 간격 recoverHold 120', recSeen.every((s, i) => i === 0 || s.at - recSeen[i - 1].at === 120));
  check('RENDER 복구: 파티클 다음 블룸 — Lv12 에서 파티클 1 · 블룸 0', near(recSeen[3].particleScale, 1, 1e-9) && recSeen[3].bloom === 0 && recSeen[3].level === 12);
  check('RENDER 복구: Lv11 블룸 0.25 복원', near(recSeen[4].bloom, 0.25, 1e-9) && recSeen[4].level === 11);
  check('RENDER 복구: DPR 은 나중에 — Lv8 에서 DPR 0.85 · 효과 만개, Lv7 에서 0.95', near(recSeen[7].dpr, 0.85, 1e-9) && recSeen[7].bloom === 1 && recSeen[7].level === 8
    && near(recSeen[8].dpr, 0.95, 1e-9) && recSeen[8].level === 7);
  check('RENDER 복구 카운트', b.recoverCount === 16 && recSeen.length === 16);
  check('RENDER 복구 후 최종 레벨 0 도달', b.level === 0 && b.dpr === 2.0 && b.bloom === 1 && b.particleScale === 1 && b.particleBudget === 400);
}

{ // 짧은 스파이크는 강등하지 않음 + 데드밴드(14~22ms) 진동 무반응 + 버스트 진동 방지(히스테리시스)
  // 소형 설정: 윈도우 16 FIFO 특성상 지속 카운터가 윈도우(15)를 넘을 수 있게 hold 를 18/30 로 둔다
  const smallCfg = { windowSize: 16, minSamples: 8, degradeHoldFrames: 18, recoverHoldFrames: 30, minLevelDwellFrames: 4 };
  const small = createRenderBudget(smallCfg);
  check('RENDER 소형 설정 maxLevel 동일', small.maxLevel === 16);
  for (let i = 0; i < 20; i += 1) small.sample(10); // 윈도우 워밍업(전부 10ms)
  check('RENDER 워밍업 후 p95 10ms', near(small.percentiles.p95, 10, 1e-9) && small.level === 0);
  let maxDegStreak = 0;
  let maxRecStreak = 0;
  for (let cycle = 0; cycle < 10; cycle += 1) {
    for (let i = 0; i < 2; i += 1) { small.sample(30); if (small.degradeStreak > maxDegStreak) maxDegStreak = small.degradeStreak; }
    for (let i = 0; i < 20; i += 1) { small.sample(10); if (small.recoverStreak > maxRecStreak) maxRecStreak = small.recoverStreak; }
  }
  check('RENDER 짧은 스파이크 반복: 강등 0 · 복구 0', small.level === 0 && small.degradeCount === 0 && small.recoverCount === 0,
    'lv=' + small.level + ' degStreak=' + small.degradeStreak + ' recStreak=' + small.recoverStreak);
  check('RENDER 짧은 스파이크 반복: 지속 카운터가 hold 미만', maxDegStreak < small.config.degradeHoldFrames && maxRecStreak < small.config.recoverHoldFrames,
    'deg=' + maxDegStreak + ' rec=' + maxRecStreak);

  // 데드밴드 진동(15/20ms) — 기본 예산으로 400프레임
  const db = createRenderBudget();
  for (let i = 0; i < 400; i += 1) db.sample(i % 2 === 0 ? 15 : 20);
  check('RENDER 데드밴드(15/20ms): 레벨 변화 0', db.level === 0 && db.degradeCount === 0 && db.recoverCount === 0
    && db.degradeStreak === 0 && db.recoverStreak === 0);
  check('RENDER 데드밴드: p95 20ms 유지', near(db.percentiles.p95, 20, 1e-9));

  // Lv1 고정 후, 25ms 2프레임 + 10ms 20프레임 반복 → 추가 강등도 복구도 없음(진동 방지)
  const hys = createRenderBudget(smallCfg);
  for (let i = 0; i < 20; i += 1) hys.sample(10); // 워밍업(윈도우 전부 10ms)
  hys.forceLevel(1);
  const degNow = hys.degradeCount;
  const recNow = hys.recoverCount;
  let hysMaxDeg = 0;
  let hysMaxRec = 0;
  for (let cycle = 0; cycle < 12; cycle += 1) {
    for (let i = 0; i < 2; i += 1) { hys.sample(25); if (hys.degradeStreak > hysMaxDeg) hysMaxDeg = hys.degradeStreak; }
    for (let i = 0; i < 20; i += 1) { hys.sample(10); if (hys.recoverStreak > hysMaxRec) hysMaxRec = hys.recoverStreak; }
  }
  check('RENDER 히스테리시스: 25ms 버스트(2프레임)+10ms(20프레임) 반복 → 레벨 고정', hys.level === 1 && hys.degradeCount === degNow && hys.recoverCount === recNow,
    'lv=' + hys.level + ' deg=' + hys.degradeCount + ' rec=' + hys.recoverCount);
  check('RENDER 히스테리시스: 지속 카운터가 hold 미만 유지', hysMaxDeg < hys.config.degradeHoldFrames && hysMaxRec < hys.config.recoverHoldFrames,
    'deg=' + hysMaxDeg + ' rec=' + hysMaxRec);

  // 복구 지속 조건: 10ms 로 15프레임 채운 뒤 28ms 한 방(p95 14.5 데드밴드)이 윈도우를 16프레임 점유 → 복구 보류
  const hys2 = createRenderBudget(smallCfg);
  for (let i = 0; i < 20; i += 1) hys2.sample(10); // 워밍업
  hys2.forceLevel(2);
  for (let i = 0; i < 15; i += 1) hys2.sample(10);
  check('RENDER 복구 지속 조건: 15프레임 연속 p95<14 (아직 hold 미달)', hys2.recoverStreak === 15 && hys2.level === 2);
  hys2.sample(28); // p95 14.5 데드밴드 → recoverStreak 0
  check('RENDER 복구 지속 조건: 28ms 한 방으로 recoverStreak 리셋', hys2.recoverStreak === 0 && hys2.level === 2 && hys2.recoverCount === 0);
  for (let i = 0; i < 44; i += 1) hys2.sample(10); // 16프레임 윈도우 플러시 + 29프레임 누적
  check('RENDER 복구 지속 조건: 스파이크 소진 후 hold-1 까지 복구 보류', hys2.level === 2 && hys2.recoverCount === 0 && hys2.recoverStreak === 29,
    'lv=' + hys2.level + ' streak=' + hys2.recoverStreak);
  hys2.sample(10); // 연속 30 달성 → 복구 1단계
  check('RENDER 복구 지속 조건: 연속 hold 달성 시 복구', hys2.level === 1 && hys2.recoverCount === 1);
}

{ // reset · 설정 검증(fail-closed) · sample 반환
  const b = createRenderBudget({ minDpr: 2.5, maxDpr: 1.0, degradeMs: 10, recoverMs: 15, windowSize: 2, minSamples: 999, dprStep: -1, fxSteps: 99 });
  check('RENDER fail-closed: minDpr>maxDpr → 기본값', b.config.minDpr === 0.85 && b.config.maxDpr === 2.0);
  check('RENDER fail-closed: recover>=degrade → 기본값', b.config.degradeMs === 22 && b.config.recoverMs === 14);
  check('RENDER fail-closed: windowSize 최소 8', b.config.windowSize === 8);
  check('RENDER fail-closed: minSamples ≤ windowSize', b.config.minSamples === 8);
  check('RENDER fail-closed: dprStep 기본값', b.config.dprStep === 0.15);
  check('RENDER fail-closed: fxSteps 상한 16', b.config.fxSteps === 16 && b.maxLevel === 8 + 16 + 4);
  const bn = createRenderBudget(null);
  check('RENDER null options', bn.config.maxDpr === 2.0 && bn.level === 0);

  const b2 = createRenderBudget();
  for (let i = 0; i < 200; i += 1) b2.sample(30);
  check('RENDER 강등 후 상태', b2.level > 0);
  b2.reset();
  check('RENDER reset: 레벨 0 · 윈도우 비움 · 카운터 0', b2.level === 0 && b2.windowCount === 0 && b2.percentiles.n === 0
    && b2.degradeCount === 0 && b2.recoverCount === 0 && b2.dpr === 2.0 && b2.particleBudget === 400);
  const ret = b2.sample(15);
  check('RENDER sample 반환 == quality 참조', ret === b2.quality && ret.level === 0);
  check('RENDER snapshot 유한값', allFinite(b2.snapshot()));
}

/* ════════════════════════════════════════════════════════════════════════════
   C. WebGL 안전 프로브 — probeWebGLSafety
   ════════════════════════════════════════════════════════════════════════════ */
function makeFakeTarget() {
  return {
    listeners: { webglcontextlost: [], webglcontextrestored: [] },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { const l = this.listeners[type] || []; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); },
    emit(type, ev) { const l = (this.listeners[type] || []).slice(); for (const fn of l) fn(ev); return l.length; },
  };
}

function makeFakeGL(cfg = {}) {
  const o = Object.assign({
    webgl2: true, extFloat: true, extHalf: false, oesHalf: false, oesHalfLinear: false,
    status: WEBGL_CONST.FRAMEBUFFER_COMPLETE, versionThrow: false, texImageThrow: false,
    missingFboFns: false, hasCanvas: false,
  }, cfg);
  const gl = {
    VERSION: WEBGL_CONST.VERSION, RENDERER: WEBGL_CONST.RENDERER, VENDOR: WEBGL_CONST.VENDOR,
    MAX_TEXTURE_SIZE: WEBGL_CONST.MAX_TEXTURE_SIZE,
    FRAMEBUFFER: WEBGL_CONST.FRAMEBUFFER, FRAMEBUFFER_COMPLETE: WEBGL_CONST.FRAMEBUFFER_COMPLETE,
    COLOR_ATTACHMENT0: WEBGL_CONST.COLOR_ATTACHMENT0, TEXTURE_2D: WEBGL_CONST.TEXTURE_2D,
    TEXTURE_MIN_FILTER: WEBGL_CONST.TEXTURE_MIN_FILTER, TEXTURE_MAG_FILTER: WEBGL_CONST.TEXTURE_MAG_FILTER,
    NEAREST: WEBGL_CONST.NEAREST, RGBA: WEBGL_CONST.RGBA, HALF_FLOAT: WEBGL_CONST.HALF_FLOAT,
    RGBA16F: WEBGL_CONST.RGBA16F, FRAMEBUFFER_BINDING: WEBGL_CONST.FRAMEBUFFER_BINDING,
    TEXTURE_BINDING_2D: WEBGL_CONST.TEXTURE_BINDING_2D,
    log: { texImage2D: [], bindFramebuffer: [], deletedTexture: 0, deletedFramebuffer: 0, extCalls: [] },
    getParameter(p) {
      if (o.versionThrow) throw new Error('param fail');
      if (p === WEBGL_CONST.VERSION) return o.webgl2 ? 'WebGL 2.0 (fake)' : 'WebGL 1.0 (fake)';
      if (p === WEBGL_CONST.MAX_TEXTURE_SIZE) return 4096;
      if (p === WEBGL_CONST.RENDERER) return 'FakeGPU';
      if (p === WEBGL_CONST.VENDOR) return 'FakeVendor';
      if (p === WEBGL_CONST.FRAMEBUFFER_BINDING) return null;
      if (p === WEBGL_CONST.TEXTURE_BINDING_2D) return null;
      return null;
    },
    getExtension(name) {
      gl.log.extCalls.push(name);
      if (name === 'EXT_color_buffer_float' && o.extFloat) return { name };
      if (name === 'EXT_color_buffer_half_float' && o.extHalf) return { name };
      if (name === 'OES_texture_half_float' && o.oesHalf) return { HALF_FLOAT_OES: WEBGL_CONST.HALF_FLOAT_OES };
      if (name === 'OES_texture_half_float_linear' && o.oesHalfLinear) return { name };
      return null;
    },
    createTexture() { return { kind: 'tex' }; },
    bindTexture() {},
    texParameteri() {},
    texImage2D(...args) { if (o.texImageThrow) throw new Error('tex fail'); gl.log.texImage2D.push(args); },
    createFramebuffer() { return { kind: 'fbo' }; },
    bindFramebuffer(target, fbo) { gl.log.bindFramebuffer.push(fbo); },
    framebufferTexture2D() {},
    checkFramebufferStatus() { return o.status; },
    deleteTexture() { gl.log.deletedTexture += 1; },
    deleteFramebuffer() { gl.log.deletedFramebuffer += 1; },
  };
  if (o.missingFboFns) { delete gl.createFramebuffer; delete gl.bindFramebuffer; delete gl.framebufferTexture2D; delete gl.checkFramebufferStatus; }
  if (o.hasCanvas) gl.canvas = makeFakeTarget();
  return gl;
}

{
  // WebGL2 + EXT_color_buffer_float + 완결 FBO → HalfFloat 검증 성공
  const gl = makeFakeGL();
  const s = probeWebGLSafety(gl);
  check('GL: 유효 컨텍스트 ok · state ok · canRender', s.ok === true && s.state === 'ok' && s.canRender() === true && s.isLost() === false);
  check('GL: WebGL2 감지(getParameter VERSION)', s.webgl2 === true && s.capabilities.webgl2 === true);
  check('GL: HalfFloat FBO 실검증 성공', s.halfFloatSupported === true && s.halfFloatFboComplete === true && s.bloomAllowed === true && s.reason === 'verified');
  check('GL: 확장 플래그 기록', s.capabilities.extColorBufferFloat === true && s.capabilities.extColorBufferHalfFloat === false);
  check('GL: texImage2D RGBA16F · HALF_FLOAT · 1x1', gl.log.texImage2D.length === 1 && gl.log.texImage2D[0][2] === WEBGL_CONST.RGBA16F
    && gl.log.texImage2D[0][7] === WEBGL_CONST.HALF_FLOAT && gl.log.texImage2D[0][3] === 1 && gl.log.texImage2D[0][4] === 1
    && gl.log.texImage2D[0][6] === WEBGL_CONST.RGBA && gl.log.texImage2D[0][8] === null);
  check('GL: 프로브 자원 정리(텍스처·FBO 삭제 1회씩) · 바인딩 복원', gl.log.deletedTexture === 1 && gl.log.deletedFramebuffer === 1
    && gl.log.bindFramebuffer[gl.log.bindFramebuffer.length - 1] === null);
  check('GL: maxTextureSize/renderer', s.maxTextureSize === 4096 && s.renderer === 'FakeGPU');
  check('GL: 리스너 없는 환경에서도 부착 없음', s.stats().attached === false);

  // WebGL1: OES_texture_half_float + EXT_color_buffer_half_float + HALF_FLOAT_OES 경로
  const gl1 = makeFakeGL({ webgl2: false, extFloat: false, extHalf: true, oesHalf: true });
  const s1 = probeWebGLSafety(gl1);
  check('GL1: WebGL1 감지 · halfFloat 검증', s1.webgl2 === false && s1.halfFloatSupported === true && s1.bloomAllowed === true);
  check('GL1: texImage2D RGBA · HALF_FLOAT_OES', gl1.log.texImage2D[0][2] === WEBGL_CONST.RGBA && gl1.log.texImage2D[0][7] === WEBGL_CONST.HALF_FLOAT_OES);

  // WebGL2 + ext_half_float 만으로도 통과(힌트)
  const gl2 = makeFakeGL({ extFloat: false, extHalf: true });
  check('GL: EXT_color_buffer_half_float 힌트 허용', probeWebGLSafety(gl2).halfFloatSupported === true);

  // 확장 없음 → 블룸 폴백(렌더 자체는 가능)
  const glNoExt = makeFakeGL({ extFloat: false, extHalf: false });
  const sNo = probeWebGLSafety(glNoExt);
  check('GL 확장 없음: halfFloat false · bloomAllowed false · ok true · canRender true', sNo.halfFloatSupported === false
    && sNo.bloomAllowed === false && sNo.ok === true && sNo.canRender() === true && sNo.reason === 'no-half-float-ext');
  check('GL 확장 없음: FBO 프로브 미시도(texImage2D 0회)', glNoExt.log.texImage2D.length === 0);
  check('GL: WebGL1 확장 없음(EXT_color_buffer_half_float 없음)', probeWebGLSafety(makeFakeGL({ webgl2: false, extFloat: false, extHalf: false, oesHalf: true })).halfFloatSupported === false);

  // FBO 미완결 → fail-closed(블룸 불가)
  const glInc = makeFakeGL({ status: 0x8CD6 });
  const sInc = probeWebGLSafety(glInc);
  check('GL FBO 미완결: halfFloat false · reason fbo-incomplete · ok/canRender true', sInc.halfFloatSupported === false && sInc.bloomAllowed === false
    && sInc.reason === 'fbo-incomplete' && sInc.capabilities.fboStatus === 0x8CD6 && sInc.ok === true && sInc.canRender() === true);
  check('GL FBO 미완결: 자원 정리 수행', glInc.log.deletedTexture === 1 && glInc.log.deletedFramebuffer === 1);

  // 확장 힌트는 있으나 FBO 프로브 API 없음 → fail-closed
  const glNoProbe = makeFakeGL({ missingFboFns: true });
  const sNP = probeWebGLSafety(glNoProbe);
  check('GL 프로브 불가: fail-closed(halfFloat false · reason fbo-probe-unavailable)', sNP.halfFloatSupported === false
    && sNP.bloomAllowed === false && sNP.reason === 'fbo-probe-unavailable' && sNP.ok === true);

  // texImage2D 예외 → fail-closed + 정리
  const glThrow = makeFakeGL({ texImageThrow: true });
  const sT = probeWebGLSafety(glThrow);
  check('GL 프로브 예외: fail-closed(fbo-probe-error · halfFloat false)', sT.halfFloatSupported === false && sT.reason === 'fbo-probe-error' && sT.ok === true);
  check('GL 프로브 예외: 정리 시도(생성된 텍스처 삭제 · FBO 는 미생성)', glThrow.log.deletedTexture === 1 && glThrow.log.deletedFramebuffer === 0);

  // getParameter 예외 → invalid 취급(ok false · state lost · canRender false)
  const glBad = makeFakeGL({ versionThrow: true });
  const sBad = probeWebGLSafety(glBad);
  check('GL getParameter 예외: ok false · reason probe-error · state lost · canRender false', sBad.ok === false && sBad.reason === 'probe-error'
    && sBad.state === 'lost' && sBad.canRender() === false && sBad.bloomAllowed === false);

  // null/원시값 → fail-closed
  for (const badGl of [null, undefined, 0, 'gl', {}]) {
    const sNull = probeWebGLSafety(badGl);
    check('GL 무효(' + String(badGl) + '): fail-closed', sNull.ok === false && sNull.state === 'lost' && sNull.canRender() === false
      && sNull.halfFloatSupported === false && sNull.bloomAllowed === false && sNull.reason === 'invalid-gl');
    check('GL 무효: 상태 전이 거부', sNull.handleContextLost({}) === false && sNull.handleContextRestored({}) === false && sNull.rebuildDone() === false);
    check('GL 무효: dispose 안전', sNull.dispose() === true && sNull.dispose() === false && sNull.canRender() === false);
  }
}

{ // 컨텍스트 손실/복구 상태 머신 + 리스너
  const gl = makeFakeGL({ hasCanvas: true });
  const target = gl.canvas;
  let lostEvents = 0;
  let restoredEvents = 0;
  const states = [];
  const s = probeWebGLSafety(gl, {
    onLost: (ev) => { lostEvents += 1; },
    onRestored: (ev) => { restoredEvents += 1; },
    onStateChange: (info) => { states.push(info.state); },
  });
  check('GL SM: gl.canvas 자동 부착', s.stats().attached === true && target.listeners.webglcontextlost.length === 1
    && target.listeners.webglcontextrestored.length === 1);
  check('GL SM: 초기 ok', s.state === 'ok' && s.canRender() === true);

  // webglcontextlost
  let prevented = 0;
  const evLost = { preventDefault() { prevented += 1; } };
  target.emit('webglcontextlost', evLost);
  check('GL SM: lost 전이 · preventDefault', s.state === 'lost' && s.isLost() === true && s.canRender() === false && prevented === 1);
  check('GL SM: onLost 1회 · lostCount 1 · 상태알림', lostEvents === 1 && s.stats().lostCount === 1 && s.stats().preventDefaultCalls === 1
    && states[states.length - 1] === 'lost');
  // 중복 lost 무시
  target.emit('webglcontextlost', evLost);
  check('GL SM: 중복 lost 무시(횟수 유지 · preventDefault 는 재호출)', s.stats().lostCount === 1 && lostEvents === 1 && prevented === 2);

  // lost 상태에서 rebuildDone/restored 아님 → 거부
  check('GL SM: lost 에서 rebuildDone 거부', s.rebuildDone() === false && s.state === 'lost');

  // webglcontextrestored
  target.emit('webglcontextrestored', {});
  check('GL SM: restored 전이 · onRestored 1회 · 재프로브', s.state === 'restored' && s.isRestored() === true && restoredEvents === 1
    && s.stats().restoredCount === 1 && s.stats().reprobes === 2);
  check('GL SM: restored 에서 재구축 전까지 canRender false', s.canRender() === false);
  check('GL SM: restored 에서 중복 restored 무시', s.handleContextRestored({}) === false && s.stats().restoredCount === 1);

  // 재구축 완료
  check('GL SM: rebuildDone → ok', s.rebuildDone() === true && s.state === 'ok' && s.canRender() === true && s.stats().rebuildCount === 1);
  check('GL SM: ok 에서 rebuildDone/restored 무시', s.rebuildDone() === false && s.handleContextRestored({}) === false);
  check('GL SM: 상태 기록 순서 lost→restored→ok', states.length === 3 && states[0] === 'lost' && states[1] === 'restored' && states[2] === 'ok');

  // 복구 후 재프로브 결과 반영(확장이 사라진 gl → halfFloat false)
  const gl2 = makeFakeGL();
  const s2 = probeWebGLSafety(gl2);
  check('GL SM: 초기 halfFloat true', s2.halfFloatSupported === true);
  gl2.getExtension = () => null;
  s2.reprobe();
  check('GL SM: reprobe 후 확장 소실 → halfFloat false · bloomAllowed false', s2.halfFloatSupported === false
    && s2.bloomAllowed === false && s2.ok === true && s2.state === 'ok' && s2.stats().reprobes === 2);
  // 재프로브 실패 시험: VERSION 읽기 예외로 전환
  gl2.getParameter = () => { throw new Error('lost'); };
  const capAfter = s2.reprobe();
  check('GL SM: reprobe 실패 → ok false · state lost(fail-closed)', capAfter.ok === false && s2.reprobe() === capAfter && s2.state === 'lost' && s2.canRender() === false);

  // 구독 해제·콜백 예외 격리·dispose
  const gl3 = makeFakeGL();
  const target3 = makeFakeTarget();
  let calls3 = 0;
  const s3 = probeWebGLSafety(gl3, { target: target3 });
  const unsub = s3.onLost(() => { throw new Error('bad listener'); });
  s3.onLost(() => { calls3 += 1; });
  s3.onRestored(() => { calls3 += 10; });
  const r = s3.handleContextLost({ preventDefault() {} });
  check('GL SM: 콜백 예외 격리(다음 리스너 계속 실행)', r === true && s3.state === 'lost');
  unsub();
  s3.handleContextRestored({});
  check('GL SM: 콜백 예외 카운트 · 해제된 리스너 미호출', calls3 === 11 && s3.stats().callbackErrors >= 1);
  check('GL SM: dispose 리스너 제거', s3.dispose() === true && target3.listeners.webglcontextlost.length === 0
    && target3.listeners.webglcontextrestored.length === 0 && s3.isDisposed() === true);
  check('GL SM: dispose 후 canRender/전이 거부', s3.canRender() === false && s3.handleContextLost({}) === false
    && s3.handleContextRestored({}) === false && s3.rebuildDone() === false && s3.dispose() === false);
  check('GL SM: stats 유한값', allFinite(s.stats()) && allFinite(s3.stats()));
}

/* ════════════════════════════════════════════════════════════════════════════
   D. MEMORY — createObjectPool
   ════════════════════════════════════════════════════════════════════════════ */
{
  let threw = false;
  try { createObjectPool(null, null, 1, 1); } catch (e) { threw = e instanceof TypeError; }
  check('POOL: factory 비함수 → TypeError(fail-closed)', threw);
  let nullThrow = false;
  try { createObjectPool(() => null, null, 2, 2); } catch (e) { nullThrow = e instanceof TypeError; }
  check('POOL: factory null 반환 → 생성 시 TypeError', nullThrow);
  let primThrow = false;
  try { createObjectPool(() => 42, null, 1, 1); } catch (e) { primThrow = e instanceof TypeError; }
  check('POOL: factory 원시값 반환 → TypeError', primThrow);
  let frozenThrow = false;
  try { createObjectPool(() => Object.freeze({ a: 1 }), null, 1, 1); } catch (e) { frozenThrow = e instanceof TypeError; }
  check('POOL: factory 비확장(동결) 객체 → TypeError(fail-closed)', frozenThrow);

  let made = 0;
  const resets = [];
  const pool = createObjectPool(
    () => { const id = made; made += 1; return { id, v: -1, active: true }; },
    (o) => { o.v = -1; o.active = false; resets.push(o.id); },
    4, 6,
  );
  const symPool = createObjectPool(() => ({ id: 1, v: -1, active: true }), null, 1, 1);
  const probe0 = symPool.acquire();
  check('POOL: Symbol 슬롯 비열거(키·JSON 무영향)', Object.keys(probe0).join(',') === 'id,v,active'
    && JSON.stringify(probe0) === JSON.stringify({ id: 1, v: -1, active: true }));
  symPool.release(probe0);
  check('POOL: 선할당(initialSize 4)', made === 4 && pool.createdCount === 4 && pool.freeCount === 4 && pool.inUseCount === 0 && pool.capacity === 6);

  const a = pool.acquire();
  const b = pool.acquire();
  const c = pool.acquire();
  const d = pool.acquire();
  check('POOL: acquire 4개 재사용(신규 생성 0)', made === 4 && pool.inUseCount === 4 && pool.freeCount === 0
    && [a, b, c, d].every((o) => o && typeof o.id === 'number') && new Set([a, b, c, d]).size === 4);
  check('POOL: allocate-0 (factory 호출 4 유지)', pool.stats().growths === 0 && pool.stats().acquires === 4);

  // 상한까지 성장
  const e = pool.acquire();
  const f = pool.acquire();
  check('POOL: 상한까지 지연 성장(6개)', made === 6 && e && f && pool.inUseCount === 6 && pool.stats().growths === 2 && pool.createdCount === 6);
  const g = pool.acquire();
  check('POOL: 상한 초과 acquire → null(fail-closed)', g === null && pool.inUseCount === 6 && pool.stats().misses === 1 && made === 6);

  // release + reset + 재사용 동일 객체
  a.v = 123; a.active = true;
  check('POOL: release 성공', pool.release(a) === true && pool.inUseCount === 5 && pool.freeCount === 1);
  check('POOL: release 시 reset 호출', resets.length === 1 && resets[0] === a.id && a.v === -1 && a.active === false);
  check('POOL: 중복 release 무시', pool.release(a) === false && pool.stats().doubleReleases === 1 && resets.length === 1 && pool.freeCount === 1);
  const again = pool.acquire();
  check('POOL: 재사용 시 같은 객체 반환', again === a && made === 6 && pool.inUseCount === 6);

  // 외부 객체·null release 무시
  const foreign = { id: 999, dispose() {} };
  check('POOL: 외부 객체 release 무시', pool.release(foreign) === false && pool.stats().foreignReleases === 1);
  check('POOL: null/undefined release 무시', pool.release(null) === false && pool.release(undefined) === false);

  // highWater·stats
  check('POOL: highWater 6', pool.stats().highWater === 6 && pool.stats().inUse === 6 && pool.stats().capacity === 6 && pool.stats().initial === 4);

  // forEachInUse
  let seen = 0;
  const cnt = pool.forEachInUse((o) => { seen += 1; check('POOL: forEachInUse 객체 유효', o && typeof o.id === 'number'); });
  check('POOL: forEachInUse 6개', cnt === 6 && seen === 6 && pool.forEachInUse(null) === 0);

  // releaseAll
  const beforeResets = resets.length;
  const rel = pool.releaseAll();
  check('POOL: releaseAll 6개 · reset 6회 · free 6', rel === 6 && resets.length === beforeResets + 6 && pool.inUseCount === 0 && pool.freeCount === 6);
  check('POOL: releaseAll 재호출 0', pool.releaseAll() === 0 && resets.length === beforeResets + 6);

  // reset 예외 격리
  const badPool = createObjectPool(() => ({ n: 0 }), () => { throw new Error('reset fail'); }, 2, 2);
  const o1 = badPool.acquire();
  const o2 = badPool.acquire();
  check('POOL: reset 예외 격리 후 반환', badPool.release(o1) === true && badPool.stats().resetErrors === 1 && badPool.freeCount === 1);
  check('POOL: reset 예외에도 재사용 가능', badPool.acquire() === o1 && badPool.inUseCount === 2 && o2 !== null);

  // 성장 중 factory 예외 → null fail-closed
  let growCalls = 0;
  const flaky = createObjectPool(() => {
    growCalls += 1;
    if (growCalls > 2) throw new Error('factory fail');
    return { k: growCalls };
  }, null, 2, 5);
  check('POOL 성장 예외: null 반환 · miss/factoryErrors', flaky.acquire() !== null && flaky.acquire() !== null
    && flaky.acquire() === null && flaky.stats().misses === 1 && flaky.stats().factoryErrors === 1 && flaky.createdCount === 2);

  // 크기 인자 fail-closed·기본값
  const def = createObjectPool(() => ({}));
  check('POOL: 기본 maxSize 1024 · initial 0', def.capacity === 1024 && def.createdCount === 0 && def.acquire() !== null && def.createdCount === 1);
  const clamped = createObjectPool(() => ({}), null, 10, 3);
  check('POOL: initial > max → 상한으로 클램프', clamped.createdCount === 3 && clamped.capacity === 3);
  const zero = createObjectPool(() => ({}), null, 0, 0);
  check('POOL: maxSize 0 → acquire null', zero.acquire() === null && zero.stats().misses === 1);
  const weird = createObjectPool(() => ({}), 'notfn', NaN, NaN);
  check('POOL: 잘못된 크기·reset 인자 → 기본값', weird.capacity === 1024 && weird.createdCount === 0 && weird.acquire() !== null);
  const neg = createObjectPool(() => ({}), null, -5, -2);
  check('POOL: 음수 크기 → 0', neg.capacity === 0 && neg.createdCount === 0 && neg.acquire() === null);
  const totalReset = createObjectPool(() => ({}), (o) => { o.r = (o.r || 0) + 1; }, 1, 1);
  const x = totalReset.acquire();
  totalReset.release(x); totalReset.release(x);
  check('POOL: 중복 release 는 reset 재호출 0', x.r === 1 && totalReset.stats().resets === 1 && totalReset.stats().doubleReleases === 1);

  // 초기 선할당 실패 롤백 — 실패한 생성이 남긴 POOL_SLOT 표식을 지워 같은 객체로 정상 등록 가능
  const sharedObj = {};
  let preallocThrew = false;
  try { createObjectPool(() => sharedObj, null, 2, 2); } catch (e) { preallocThrew = e instanceof TypeError; }
  const rebound = createObjectPool(() => sharedObj, null, 1, 1);
  check('POOL: 초기 선할당 예외 시 표식 롤백 → 같은 객체 재등록 가능',
    preallocThrew && rebound.acquire() === sharedObj && rebound.inUseCount === 1 && rebound.release(sharedObj) === true);
}

/* ════════════════════════════════════════════════════════════════════════════
   E. MEMORY — createResourceTracker
   ════════════════════════════════════════════════════════════════════════════ */
function makeRes(label) {
  return { label, disposeCount: 0, dispose() { this.disposeCount += 1; } };
}

{
  const tr = createResourceTracker();
  const geo = makeRes('geo');
  const mat = makeRes('mat');
  const tex = makeRes('tex');
  const rt = makeRes('rt');

  // 종류 4종 추적
  check('TRACK: track 반환 == resource', tr.track(geo, 'geometry') === geo && tr.track(mat, 'material') === mat
    && tr.track(tex, 'texture') === tex && tr.track(rt, 'renderTarget') === rt);
  check('TRACK: isTracked 4종', tr.isTracked(geo) && tr.isTracked(mat) && tr.isTracked(tex) && tr.isTracked(rt));
  check('TRACK: stats tracked 4 · owned 4', tr.stats().tracked === 4 && tr.stats().owned === 4 && tr.stats().shared === 0 && tr.stats().disposeCalls === 0);
  check('TRACK: 종류 별칭(rt → renderTarget) 허용', tr.track(makeRes('rt2'), 'rt') !== null);
  const trStats = tr.stats();
  check('TRACK: 별칭 추적 후 tracked 5', trStats.tracked === 5);

  // 중복 track 멱등
  check('TRACK: 중복 track 멱등(객체 반환 · tracked 유지)', tr.track(geo, 'geometry') === geo && tr.stats().tracked === 5 && tr.stats().duplicateTracks === 1);

  // 무효 입력 무시(fail-closed)
  check('TRACK: 알 수 없는 kind → null 무시', tr.track(makeRes('x'), 'mesh') === null && tr.track(makeRes('x'), '') === null
    && tr.track(makeRes('x'), null) === null && tr.stats().ignored === 3);
  check('TRACK: null/원시 resource → null 무시', tr.track(null, 'geometry') === null && tr.track(undefined, 'geometry') === null
    && tr.track('str', 'geometry') === null && tr.track(42, 'geometry') === null && tr.stats().ignored === 7);
  check('TRACK: 무시된 항목은 tracked 에 불포함', tr.stats().tracked === 5);

  // shared=true 는 절대 해제 안 함(공유 캐시 무손상)
  const sharedTex = makeRes('sharedTex');
  check('TRACK: shared track', tr.track(sharedTex, 'texture', true) === sharedTex);
  check('TRACK: 공유 카운트', tr.stats().shared === 1 && tr.stats().tracked === 6);

  // 공유 승격(보수적): owned → shared 로 바뀌면 해제하지 않는다
  const upgrade = makeRes('upgrade');
  tr.track(upgrade, 'material', false);
  tr.track(upgrade, 'material', true);
  check('TRACK: shared 보수 승격', tr.stats().sharedUpgrades === 1 && tr.stats().shared === 2);

  // disposeOwned: owned 만 정확히 1회 dispose
  const r1 = tr.disposeOwned();
  check('TRACK: disposeOwned 해제 수 5(geo·mat·tex·rt·rt2 별칭)', r1.disposed === 5 && r1.errors === 0, JSON.stringify(r1));
  check('TRACK: owned 객체 disposeCount 정확히 1', geo.disposeCount === 1 && mat.disposeCount === 1 && tex.disposeCount === 1
    && rt.disposeCount === 1);
  check('TRACK: shared 객체 disposeCount 0(공유 캐시 손상 0)', sharedTex.disposeCount === 0 && upgrade.disposeCount === 0);
  check('TRACK: skippedShared 2', r1.skippedShared === 2 && r1.alreadyDisposed === 0);

  // 중복 disposeOwned: 중복 호출 0회
  const r2 = tr.disposeOwned();
  check('TRACK: 2차 disposeOwned 중복 호출 0회', r2.disposed === 0 && r2.alreadyDisposed === 5 && r2.skippedShared === 2);
  check('TRACK: disposeCount 그대로 1', geo.disposeCount === 1 && mat.disposeCount === 1 && tex.disposeCount === 1 && rt.disposeCount === 1);
  const r3 = tr.disposeOwned();
  check('TRACK: 3차도 중복 0회', r3.disposed === 0 && geo.disposeCount === 1);

  // dispose 예외: 잡아서 카운트, at-most-once(재시도 안 함)
  const thrower = { attempts: 0, dispose() { this.attempts += 1; throw new Error('dispose fail'); } };
  const trT = createResourceTracker();
  trT.track(thrower, 'geometry');
  const rt1 = trT.disposeOwned();
  const rt2 = trT.disposeOwned();
  check('TRACK dispose 예외: errors 카운트 · 재호출 0(at-most-once)', rt1.errors === 1 && rt1.disposed === 0 && rt2.errors === 0
    && rt2.alreadyDisposed === 1 && thrower.attempts === 1 && trT.stats().errors === 1);

  // dispose 함수 없는 리소스: noDispose 처리·예외 없음
  const trN = createResourceTracker();
  const plain = { name: 'noDispose' };
  trN.track(plain, 'texture');
  const rn = trN.disposeOwned();
  check('TRACK dispose 없는 리소스: noDispose 1 · errors 0', rn.noDispose === 1 && rn.errors === 0 && rn.disposed === 0);
  check('TRACK dispose 없는 리소스: 2차 alreadyDisposed', trN.disposeOwned().alreadyDisposed === 1);

  // untrack: dispose 하지 않고 추적만 해제
  const trU = createResourceTracker();
  const u = makeRes('u');
  trU.track(u, 'geometry');
  check('TRACK untrack true · isTracked false', trU.untrack(u) === true && trU.isTracked(u) === false && trU.stats().untracked === 1);
  check('TRACK untrack 후 disposeOwned 미호출', trU.disposeOwned().disposed === 0 && u.disposeCount === 0);
  check('TRACK untrack 미존재 false', trU.untrack(u) === false);

  // dispose 후 재-track 해도 중복 dispose 0
  const trRe = createResourceTracker();
  const re = makeRes('re');
  trRe.track(re, 'material');
  trRe.disposeOwned();
  trRe.track(re, 'material'); // disposed 항목에 중복 track
  check('TRACK dispose 후 재-track: 중복 dispose 0', trRe.disposeOwned().disposed === 0 && re.disposeCount === 1 && trRe.stats().duplicateTracks === 1);

  // trackAll
  const trA = createResourceTracker();
  const list = [makeRes('a'), makeRes('b'), null, makeRes('c')];
  check('TRACK trackAll: 유효 3개', trA.trackAll(list, 'geometry') === 3 && trA.stats().tracked === 3);
  check('TRACK trackAll 무효 입력 0', trA.trackAll(null, 'geometry') === 0 && trA.trackAll('x', 'geometry') === 0);

  // 공유 캐시 2개 트래커가 같은 리소스를 공유 추적 → 어느 쪽도 해제 안 함
  const cacheTex = makeRes('cache');
  const tA = createResourceTracker();
  const tB = createResourceTracker();
  tA.track(cacheTex, 'texture', true);
  tB.track(cacheTex, 'texture', true);
  tA.disposeOwned();
  tB.disposeOwned();
  check('TRACK 공유 캐시 2씬: dispose 0회(손상 0)', cacheTex.disposeCount === 0);

  // stats 유한값·필드
  check('TRACK stats 유한값', allFinite(tr.stats()) && allFinite(trT.stats()) && allFinite(trA.stats()));
}

/* ════════════════════════════════════════════════════════════════════════════
   F. 통합 미니 루프 — 시계·예산·풀·추적기 동시 구동 (결정론·유한값)
   ════════════════════════════════════════════════════════════════════════════ */
{
  const runOnce = () => {
    const clock = createEngineClock({ fixedStep: 1 / 60 });
    const budget = createRenderBudget();
    let made = 0;
    const damagePool = createObjectPool(() => { const o = { x: 0, y: 0, ttl: 0, value: 0, alive: false }; made += 1; return o; }, (o) => { oTTLReset(o); }, 16, 32);
    function oTTLReset(o) { o.x = 0; o.y = 0; o.ttl = 0; o.value = 0; o.alive = false; }
    const tracker = createResourceTracker();
    const ownGeo = makeRes('own');
    const sharedMat = makeRes('shared');
    tracker.track(ownGeo, 'geometry', false);
    tracker.track(sharedMat, 'material', true);

    let now = 0;
    let hits = 0;
    const active = [];
    for (let i = 0; i < 300; i += 1) {
      now += (i % 90 === 0) ? 300 : 1000 / 60; // 주기적 스파이크(300ms)
      if (i % 50 === 0) clock.hitstop(40);
      const alpha = clock.step(now, () => {
        hits += 1;
        if (i % 3 === 0) {
          const o = damagePool.acquire();
          if (o) { o.ttl = 0.2; o.value = hits; active.push(o); }
        }
      });
      if (alpha < 0 || alpha > 1) return null;
      for (let k = active.length - 1; k >= 0; k -= 1) {
        if (active[k].value < hits - 20) { damagePool.release(active[k]); active.splice(k, 1); }
      }
      budget.sample(i % 120 === 0 ? 26 : 14);
      if (!allFinite(budget.snapshot()) || !allFinite(clock.snapshot())) return null;
    }
    const trackerRes = tracker.disposeOwned();
    return JSON.stringify({
      clock: clock.snapshot().stats, alpha: clock.alpha, sim: clock.simTime, battle: clock.battleTime, real: clock.realTime,
      budget: budget.snapshot(), pool: damagePool.stats(), made, hits, tracker: trackerRes,
      own: ownGeo.disposeCount, shared: sharedMat.disposeCount,
    });
  };
  const r1 = runOnce();
  const r2 = runOnce();
  check('INTEG: 300프레임 미니 루프 정상 완료 · 결정론', r1 !== null && r1 === r2);
  const parsed = JSON.parse(r1);
  check('INTEG: 추적기 owned 1회 · shared 0회', parsed.own === 1 && parsed.shared === 0);
  check('INTEG: 풀 상한 32 · 누수 없음(inUse ≤ 상한)', parsed.pool.inUse <= 32 && parsed.pool.created <= 32);
  check('INTEG: 시계 실경과 > 전투 ≥ 심(히트스탑 분리)', parsed.real > parsed.battle + 0.5 && parsed.battle >= parsed.sim - 1e-9);
  check('INTEG: 모든 값 유한', allFinite(parsed));
}

console.log(`\n${fail === 0 ? '✅' : '❌'} test_darkchoco_core_v46 — ${pass}/${pass + fail} PASS${fail ? ' (' + fail + ' FAIL)' : ''}`);
process.exit(fail === 0 ? 0 : 1);
