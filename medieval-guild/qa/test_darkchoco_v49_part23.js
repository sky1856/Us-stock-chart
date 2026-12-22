// test_darkchoco_v49_part23.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.21 (차기 23탄)
//   「ASTRA Advanced CCD v1(#514 moving capsule endpoints) · ASTRA Engine Integration QA v1(#516 리허설) ↔
//     다크초코 v4.9 근접 무기 휘두르기(대검/도끼/보스 철퇴)·돌진/구르기 캡슐 충돌 실전 어댑터」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part23.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · main 에 병합된 실제 astra 코어를 import 해 연동 계약을 그대로 검증
//    - astra_advanced_ccd_v1.mjs (#514 sweepMovingCapsule) — main File: qa/test_astra_advanced_ccd_v1.mjs
//    - qa/astra_engine_integration_rehearsal_v1.mjs (#516 rehearseEngine) + 리허설이 요구하는 5코어
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · 텍스처/렌더타깃 0 · no timers)
//  · ① 순수 기하 — 점-선분 · 선분-선분 최근접점
//  · ② sweepMeleeCapsuleVsSphere — #514 보수 구간 → 정밀화 t·[tEnter,tExit]·피격점·법선 · clear · budget 차단 ·
//       초기 겹침 · 이동 표적 · bladeRadius 합산 · autoRefine · fail-closed 검증 · 무작위 120표본 · 동결
//  · ③ sweepMeleeCapsuleVsCapsule — 보스 철퇴 vs 구르기 캡슐 · 회피 · capsuleSamples 무관 동일 t · budget 차단 · 무작위
//  · ④ AstraMeleeSweepAdapter — 생성자 검증 · 무기/표적 등록·해제 · Object3D 본 계층 캡처 · 명시 포즈 · 인라인 표적 ·
//       다중 적 우선순위(최초 t → priority → 거리 → id) · maxHits · includeMisses · blocked · sweepWeaponVsCapsule ·
//       통계/inspect/dispose 멱등 · dispose 후 fail-closed
//  · ⑤ runEngineRehearsalWithAdapters — #516 리허설(15 checks) + 어댑터 계약(11 checks) = 26 · 주입 코어 실제 호출 ·
//       verifyAdapter false · 리허설 예외 격리 · 인자 검증
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as CCD from '../src/dungeon/astra_advanced_ccd_v1.mjs';
import * as REHEARSAL from './astra_engine_integration_rehearsal_v1.mjs';
import * as REPLAY from '../src/dungeon/astra_replay_core_v1.mjs';
import * as PROFILER from '../src/dungeon/astra_profiling_core_v1.mjs';
import * as RECOVERY from '../src/dungeon/astra_runtime_recovery_core_v1.mjs';
import * as STREAM from '../src/dungeon/astra_stream_coordination_v1.mjs';
import ADAPTER, {
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  WEAPON_PRESETS, WEAPON_PRESET_NAMES,
  MELEE_ADAPTER_OPTION_KEYS, WEAPON_SPEC_KEYS, WEAPON_CAPSULE_KEYS, TARGET_REGISTER_KEYS, TARGET_INLINE_KEYS,
  TARGET_POSE_KEYS, CAPSULE_SPEC_KEYS, SWEEP_QUERY_KEYS, CAPSULE_SWEEP_OPTION_KEYS, REHEARSAL_OPTION_KEYS,
  pointSegmentClosest, segmentSegmentClosest,
  sweepMeleeCapsuleVsSphere, sweepMeleeCapsuleVsCapsule,
  createAstraMeleeSweepAdapter, runEngineRehearsalWithAdapters,
  AstraMeleeSweepAdapterV49, EngineRehearsalBridgeV49,
} from '../src/dungeon/darkchoco_astra_melee_ccd_adapter_v49.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_astra_melee_ccd_adapter_v49.js', import.meta.url), 'utf8');
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };

/* ════════════════════ 1. 정적 규율 · 모듈 규격 · 메타 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget/Texture/HalfFloatType (texture memory 0)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no timers / listeners / rAF / clock', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version 49.21.0', MODULE_ID === 'darkchoco_astra_melee_ccd_adapter_v49' && MODULE_VERSION === '49.21.0');
check('ASTRA_CORE_IDS 2종', ASTRA_CORE_IDS.advancedCcd === 'astra_advanced_ccd_v1' && ASTRA_CORE_IDS.engineIntegrationQa === 'astra_engine_integration_rehearsal_v1'
  && ADAPTER_DEPENDENCY_IDS.length === 2 && ADAPTER_DEPENDENCY_IDS[0] === ASTRA_CORE_IDS.advancedCcd && ADAPTER_DEPENDENCY_IDS[1] === ASTRA_CORE_IDS.engineIntegrationQa);
check('BLOCK_META combat deps = ADAPTER_DEPENDENCY_IDS(2종) 동결', BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION && BLOCK_META.kind === 'combat'
  && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps === ADAPTER_DEPENDENCY_IDS && BLOCK_META.deps.length === 2
  && BLOCK_META.deps.join() === ASTRA_CORE_IDS.advancedCcd + ',' + ASTRA_CORE_IDS.engineIntegrationQa && Object.isFrozen(BLOCK_META) && Object.isFrozen(BLOCK_META.deps));
check('BUDGET_META 예산 수치 · 동결', BUDGET_META.textureMemoryMB === 0 && BUDGET_META.renderTargetsAllocatedByAdapter === 0 && BUDGET_META.extraLights === 0
  && BUDGET_META.drawCallsAdded === 0 && BUDGET_META.maxWeapons === 64 && BUDGET_META.maxTargets === 128 && BUDGET_META.maxHitsDefault === 8
  && BUDGET_META.maxHitsLimit === 64 && BUDGET_META.defaultTolerance === 1e-5 && BUDGET_META.maxNodesDefault === 4096 && BUDGET_META.maxNodesCeiling === 100000
  && BUDGET_META.maxRefineNodes === 65536 && BUDGET_META.refineSamples === 64 && BUDGET_META.contactEpsilon === 1e-7
  && BUDGET_META.defaultCapsuleSamples === 5 && BUDGET_META.maxCapsuleSamples === 17 && BUDGET_META.weaponPresets === 3
  && BUDGET_META.coreCallsPerSphereTarget === 1 && BUDGET_META.coreCallsPerCapsuleTarget === 5 && Object.isFrozen(BUDGET_META));
check('WEAPON_PRESETS 3종(greatsword·axe·bossMace) 동결', WEAPON_PRESET_NAMES.join(',') === 'greatsword,axe,bossMace'
  && WEAPON_PRESETS.greatsword.bladeRadius === 0.085 && WEAPON_PRESETS.axe.bladeRadius === 0.16 && WEAPON_PRESETS.bossMace.bladeRadius === 0.28
  && ['greatsword', 'axe', 'bossMace'].every((k) => Object.isFrozen(WEAPON_PRESETS[k])) && Object.isFrozen(WEAPON_PRESETS) && Object.isFrozen(WEAPON_PRESET_NAMES));
check('옵션/스펙 키 목록 동결', [MELEE_ADAPTER_OPTION_KEYS, WEAPON_SPEC_KEYS, WEAPON_CAPSULE_KEYS, TARGET_REGISTER_KEYS, TARGET_INLINE_KEYS, TARGET_POSE_KEYS, CAPSULE_SPEC_KEYS, SWEEP_QUERY_KEYS, CAPSULE_SWEEP_OPTION_KEYS, REHEARSAL_OPTION_KEYS]
  .every((a) => Array.isArray(a) && Object.isFrozen(a) && a.length > 0));
check('default export 배선', ADAPTER && ADAPTER.createAstraMeleeSweepAdapter === createAstraMeleeSweepAdapter && ADAPTER.runEngineRehearsalWithAdapters === runEngineRehearsalWithAdapters
  && ADAPTER.sweepMeleeCapsuleVsSphere === sweepMeleeCapsuleVsSphere && ADAPTER.sweepMeleeCapsuleVsCapsule === sweepMeleeCapsuleVsCapsule
  && ADAPTER.pointSegmentClosest === pointSegmentClosest && ADAPTER.segmentSegmentClosest === segmentSegmentClosest
  && ADAPTER.ASTRA_CORE_IDS === ASTRA_CORE_IDS && ADAPTER.BLOCK_META === BLOCK_META && ADAPTER.BUDGET_META === BUDGET_META
  && ADAPTER.WEAPON_PRESETS === WEAPON_PRESETS && ADAPTER.AstraMeleeSweepAdapterV49 === AstraMeleeSweepAdapterV49
  && ADAPTER.EngineRehearsalBridgeV49 === EngineRehearsalBridgeV49);
check('brief 핸들 2종 동결·create/run 배선', ['AstraMeleeSweepAdapterV49', 'EngineRehearsalBridgeV49'].every((k) => ADAPTER[k] && Object.isFrozen(ADAPTER[k]) && ADAPTER[k].id === k)
  && typeof AstraMeleeSweepAdapterV49.create === 'function' && typeof EngineRehearsalBridgeV49.run === 'function'
  && AstraMeleeSweepAdapterV49.coreId === 'astra_advanced_ccd_v1' && EngineRehearsalBridgeV49.coreId === 'astra_engine_integration_rehearsal_v1'
  && AstraMeleeSweepAdapterV49.weaponPresets === WEAPON_PRESETS && AstraMeleeSweepAdapterV49.sweepSphere === sweepMeleeCapsuleVsSphere
  && AstraMeleeSweepAdapterV49.sweepCapsule === sweepMeleeCapsuleVsCapsule);

/* ════════════════════ 2. 순수 기하 헬퍼 ════════════════════ */
{
  const p1 = pointSegmentClosest([0, 0, 0], [-1, 0, 0], [1, 0, 0]);
  check('pointSegmentClosest: 영점 투영 (u=0.5, 거리 0)', near(p1.u, 0.5) && near(p1.distance, 0) && near(p1.point[0], 0));
  const p2 = pointSegmentClosest([2, 3, 0], [0, 0, 0], [1, 0, 0]);
  check('pointSegmentClosest: 끝점 클램프 (u=1, point [1,0,0], 거리 √10)', near(p2.u, 1) && near(p2.point[0], 1) && near(p2.distance, Math.hypot(1, 3)));
  const p3 = pointSegmentClosest([5, 0, 4], [1, 1, 1], [1, 1, 1]);
  check('pointSegmentClosest: 0길이 선분 = 점', near(p3.distance, Math.hypot(4, 1, 3)) && near(p3.u, 0));
  const s1 = segmentSegmentClosest([-1, 0, 0], [1, 0, 0], [0, -1, 1], [0, 1, 1]);
  check('segmentSegmentClosest: 수직 교차 최근접 거리 1 · c1=[0,0,0] · c2=[0,0,1]', near(s1.distance, 1) && near(s1.c1[0], 0) && near(s1.c1[1], 0) && near(s1.c2[2], 1));
  const s2 = segmentSegmentClosest([0, 0, 0], [0, 2, 0], [0, 0, 0.2], [0, 1.2, 0.2]);
  check('segmentSegmentClosest: 평행 수직 선분(z 0.2)', near(s2.distance, 0.2));
  const s3 = segmentSegmentClosest([3, 3, 3], [3, 3, 3], [0, 0, 0], [0, 0, 0]);
  check('segmentSegmentClosest: 점-점 거리', near(s3.distance, Math.hypot(3, 3, 3)));
  const s4 = segmentSegmentClosest([0, 0, 0], [1, 0, 0], [2, 0, 0], [2, 1, 0]);
  check('segmentSegmentClosest: 끝점-끝점 최근접', near(s4.distance, 1) && near(s4.c1[0], 1) && near(s4.c2[0], 2));
}

/* ════════════════════ 3. sweepMeleeCapsuleVsSphere — #514 코어 실연동 ════════════════════ */
const KNOWN_W = { a0: [-1, 1, 0], a1: [-1, -1, 0], b0: [1, 1, 0], b1: [1, -1, 0], radius: 0 };
const KNOWN_T = { id: 'known', p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.1 };
{
  const hit = sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, {});
  check('known: #514 possible → hit · t≈0.45 · tExit≈0.55 · span≈0.1', hit.status === 'hit' && hit.contact === true && hit.coreKind === 'possible'
    && near(hit.t, 0.45, 1e-4) && near(hit.tEnter, 0.45, 1e-4) && near(hit.tExit, 0.55, 1e-4) && near(hit.contactSpan, 0.1, 2e-4));
  check('known: interval 이 t 를 포함 · coreCalls 1 · refined', hit.interval && hit.interval.lo <= hit.t + 1e-9 && hit.interval.hi >= hit.t - 1e-9 && hit.coreCalls === 1 && hit.refined === true);
  check('known: hitPoint [0,0.1,0] · normal [0,1,0] · distance 0.1', hit.hitPoint && near(hit.hitPoint[0], 0, 1e-4) && near(hit.hitPoint[1], 0.1, 1e-4) && near(hit.hitPoint[2], 0, 1e-4)
    && hit.normal && near(hit.normal[1], 1, 1e-4) && near(hit.distance, 0.1, 1e-4));
  check('known: 결과 최상위·벡터 동결', Object.isFrozen(hit) && Object.isFrozen(hit.hitPoint) && Object.isFrozen(hit.normal) && Object.isFrozen(hit.interval));
  check('known: hitRaw.t 정밀 (1e-4 이내)', hit.hitRaw && near(hit.hitRaw.t, 0.45, 1e-4));

  const sep = sweepMeleeCapsuleVsSphere(CCD, { ...KNOWN_W, a1: KNOWN_W.a0, b1: KNOWN_W.b0 }, KNOWN_T, {});
  check('clear: 정지 캡슐 분리 → miss · coreKind clear · interval null', sep.status === 'miss' && sep.contact === false && sep.coreKind === 'clear'
    && sep.interval === null && sep.t === null && sep.coreCalls === 1 && sep.refined === false);

  const overlap = sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, { id: 'big', p0: [0, 0, 0], p1: [0, 0, 0], radius: 2 }, {});
  check('초기 겹침(radius 2): t=0 · tExit=1 · contact', overlap.status === 'hit' && overlap.t === 0 && overlap.tExit === 1 && near(overlap.contactSpan, 1, 1e-6));

  const moving = sweepMeleeCapsuleVsSphere(CCD, { a0: [0, 0, 0], a1: [0, 0, 0], b0: [0, 1, 0], b1: [0, 1, 0], radius: 0 },
    { id: 'runner', p0: [2, 0, 0], p1: [-2, 0, 0], radius: 0.5 }, {});
  check('이동 표적 p0→p1: 교차 t≈0.375 · tExit≈0.625', moving.status === 'hit' && near(moving.t, 0.375, 1e-4) && near(moving.tExit, 0.625, 1e-4));

  const thick = sweepMeleeCapsuleVsSphere(CCD, { ...KNOWN_W, radius: 0.2 }, KNOWN_T, {});
  check('bladeRadius 0.2 + target 0.1 = 0.3 합산 접촉', thick.status === 'hit' && near(thick.effectiveRadius, 0.3) && near(thick.t, 0.35, 1e-4)
    && near(thick.distance, 0.3, 1e-4) && near(thick.tExit, 0.65, 1e-4));

  const point = sweepMeleeCapsuleVsSphere(CCD, { a0: [0, 0, 0], a1: [0, -1, 0], b0: [0, 0, 0], b1: [0, -1, 0], radius: 0 }, { id: 'p', p0: [0.5, 0, 0], p1: [0.5, 0, 0], radius: 0.1 }, {});
  check('0길이 블레이드(점) 스윕: 분리 → clear', point.status === 'miss' && point.coreKind === 'clear');

  const budget = sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { maxNodes: 1, autoRefine: false });
  check('budget(자동 정련 off): unresolved · blocked · contact false · interval hi=1', budget.status === 'unresolved' && budget.unresolved === true && budget.blocked === true
    && budget.contact === false && budget.t === null && budget.coreKind === 'budget' && budget.interval && budget.interval.hi === 1);
  const autoRefined = sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { maxNodes: 1, autoRefine: true, maxRefineNodes: 65536 });
  check('budget(자동 정련 on): 재시도 후 hit · budgetRetries >= 1 · coreCalls >= 2', autoRefined.status === 'hit' && autoRefined.budgetRetries >= 1 && autoRefined.coreCalls >= 2
    && near(autoRefined.t, 0.45, 1e-4));

  // fail-closed 검증
  throwsType(() => sweepMeleeCapsuleVsSphere(null, KNOWN_W, KNOWN_T, {}), TypeError, '코어 누락 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere({}, KNOWN_W, KNOWN_T, {}), TypeError, '코어 sweepMovingCapsule 누락 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, { ...KNOWN_W, a0: [0, 0] }, KNOWN_T, {}), TypeError, 'weapon a0 길이 2 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, { ...KNOWN_W, a0: [NaN, 0, 0] }, KNOWN_T, {}), TypeError, 'weapon NaN 좌표 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, { ...KNOWN_W, a0: [2e6, 0, 0] }, KNOWN_T, {}), RangeError, 'weapon 좌표 범위 초과 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, { ...KNOWN_W, radius: -1 }, KNOWN_T, {}), RangeError, 'bladeRadius 음수 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, { ...KNOWN_T, radius: '0.1' }, {}), TypeError, 'target radius 문자열 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, { ...KNOWN_T, extra: 1 }, {}), TypeError, 'target 알 수 없는 키 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, { ...KNOWN_T, priority: NaN }, {}), TypeError, 'target priority NaN → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, { ...KNOWN_W, foo: 1 }, KNOWN_T, {}), TypeError, 'weapon 알 수 없는 키 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { foo: 1 }), TypeError, '옵션 알 수 없는 키 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { tolerance: 0 }), RangeError, 'tolerance 0 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { tolerance: 2 }), RangeError, 'tolerance 2 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { maxNodes: 0 }), RangeError, 'maxNodes 0 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { maxNodes: 100001 }), RangeError, 'maxNodes 100001 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { refineSamples: 7 }), RangeError, 'refineSamples 7 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { autoRefine: 'yes' }), TypeError, 'autoRefine 문자열 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsSphere(CCD, KNOWN_W, KNOWN_T, { contactEpsilon: -1 }), RangeError, 'contactEpsilon 음수 → RangeError');

  // 무작위 120 표본 — 샘플 시각 t 에 접촉하도록 radius 를 키워 만들고, 어댑터가 t 이전의 최초 접촉을 정확히 잡는지 확인
  let seed = 23;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const rv = (span = 4) => [rand() * span - span / 2, rand() * span - span / 2, rand() * span - span / 2];
  let randPass = 0;
  let randTotal = 0;
  for (let i = 0; i < 120; i += 1) {
    const a0 = rv(); const a1 = rv(); const b0 = rv(); const b1 = rv(); const p0 = rv(); const p1 = rv();
    const t = rand(); const u = rand();
    const A = lerp(a0, a1, t); const B = lerp(b0, b1, t); const P = lerp(p0, p1, t);
    const C = lerp(A, B, u);
    const d = dist(C, P);
    const bladeRadius = rand() * 0.15;
    const targetRadius = d + 0.05 + rand() * 0.2;
    const eff = bladeRadius + targetRadius;
    const r = sweepMeleeCapsuleVsSphere(CCD, { a0, a1, b0, b1, radius: bladeRadius }, { id: 'r' + i, p0, p1, radius: targetRadius }, {});
    randTotal += 1;
    const ok = r.status === 'hit' && r.t <= t + 1e-5 && r.t <= r.tExit + 1e-12 && r.distance <= eff + 5e-5
      && (r.t <= 1e-9 || Math.abs(r.distance - eff) <= 5e-5);
    if (ok) randPass += 1; else console.log('  rand sphere fail', i, r.status, r.t, t, r.distance, eff);
  }
  check('무작위 120표본: 접촉 표본 포함 · 최초 t ≤ 표본 t · 진입 거리 = 유효 반지름', randPass === randTotal && randTotal === 120);
}

/* ════════════════════ 4. sweepMeleeCapsuleVsCapsule — 보스 철퇴 vs 구르기 캡슐 ════════════════════ */
const MACE = { a0: [-3, 0, 0], a1: [3, 0, 0], b0: [-3, 2, 0], b1: [3, 2, 0], radius: 0.25 };
const ROLL = { a0: [0, 0, 0.2], a1: [0, 0, 0.2], b0: [0, 1.2, 0.2], b1: [0, 1.2, 0.2], radius: 0.3 };
{
  const hit = sweepMeleeCapsuleVsCapsule(CCD, MACE, ROLL, {});
  const expected = (3 - Math.sqrt(0.55 * 0.55 - 0.2 * 0.2)) / 6;
  check('capsule: 보스 철퇴 vs 구르기 캡슐 hit · t≈' + expected.toFixed(6), hit.status === 'hit' && hit.contact === true && near(hit.t, expected, 1e-4)
    && near(hit.tExit, 1 - expected, 1e-4));
  check('capsule: coreCalls = samples 5 · exactNodes > 0 · interval 이 t 포함', hit.coreCalls === 5 && hit.samples === 5 && hit.exactNodes > 0
    && hit.interval && hit.interval.lo <= hit.t + 1e-6 && hit.interval.hi >= hit.t - 1e-6 && hit.coreKind === 'possible' && hit.refined === true);
  check('capsule: 진입 거리 = 0.55 · pointA≈pointB≈hitPoint · normal 단위벡터', near(hit.distance, 0.55, 1e-4) && dist(hit.pointA, hit.pointB) < 1e-3
    && dist(hit.pointA, hit.hitPoint) < 1e-3 && near(Math.hypot(...hit.normal), 1, 1e-3) && near(hit.normal[0], -(Math.sqrt(0.55 * 0.55 - 0.04)) / 0.55, 1e-3));
  check('capsule: coveragePad 0.15 · coreRadius 0.7 · 결과 동결', near(hit.coveragePad, 0.15) && near(hit.coreRadius, 0.7)
    && Object.isFrozen(hit) && Object.isFrozen(hit.hitPoint) && Object.isFrozen(hit.pointA) && Object.isFrozen(hit.normal) && Object.isFrozen(hit.intervals));

  const hit17 = sweepMeleeCapsuleVsCapsule(CCD, MACE, ROLL, { capsuleSamples: 17 });
  check('capsule: capsuleSamples 5 vs 17 동일 t (정련이 표본 패딩과 무관)', hit17.status === 'hit' && near(hit17.t, hit.t, 1e-4) && hit17.coreCalls === 17);

  const far = { a0: [0, 0, 3], a1: [0, 0, 3], b0: [0, 1.2, 3], b1: [0, 1.2, 3], radius: 0.3 };
  const miss = sweepMeleeCapsuleVsCapsule(CCD, MACE, far, {});
  check('capsule: 멀리 있는 방어자 → miss · coreKind clear', miss.status === 'miss' && miss.contact === false && miss.coreKind === 'clear' && miss.t === null);

  const dodge = { a0: [0, 0, 1.2], a1: [0, 0, 3.5], b0: [0, 1.2, 1.2], b1: [0, 1.2, 3.5], radius: 0.3 };
  const dodged = sweepMeleeCapsuleVsCapsule(CCD, MACE, dodge, {});
  check('capsule: 회피 구르기(z 1.2→3.5) → miss', dodged.status === 'miss' && dodged.coreKind === 'clear');

  const budget = sweepMeleeCapsuleVsCapsule(CCD, MACE, ROLL, { maxNodes: 1, autoRefine: false });
  check('capsule: budget(자동 정련 off) → unresolved blocked fail-closed', budget.status === 'unresolved' && budget.blocked === true && budget.unresolved === true && budget.contact === false);

  throwsType(() => sweepMeleeCapsuleVsCapsule(null, MACE, ROLL, {}), TypeError, 'capsule: 코어 누락 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsCapsule(CCD, { ...MACE, radius: -1 }, ROLL, {}), RangeError, 'capsule: attacker radius 음수 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsCapsule(CCD, MACE, { ...ROLL, b1: [0, 1.2] }, {}), TypeError, 'capsule: defender b1 길이 2 → TypeError');
  throwsType(() => sweepMeleeCapsuleVsCapsule(CCD, MACE, ROLL, { capsuleSamples: 1 }), RangeError, 'capsule: capsuleSamples 1 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsCapsule(CCD, MACE, ROLL, { capsuleSamples: 18 }), RangeError, 'capsule: capsuleSamples 18 → RangeError');
  throwsType(() => sweepMeleeCapsuleVsCapsule(CCD, MACE, ROLL, { unknown: true }), TypeError, 'capsule: 옵션 알 수 없는 키 → TypeError');

  // 무작위 캡슐-캡슐 24 표본
  let seed = 91;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const rv = (span = 4) => [rand() * span - span / 2, rand() * span - span / 2, rand() * span - span / 2];
  let rcPass = 0;
  let rcTotal = 0;
  for (let i = 0; i < 24; i += 1) {
    const a0 = rv(); const a1 = rv(); const b0 = rv(); const b1 = rv();
    const c0 = rv(); const c1 = rv(); const d0 = rv(); const d1 = rv();
    const t = rand(); const u = rand(); const v = rand();
    const X = lerp(lerp(a0, a1, t), lerp(b0, b1, t), u);
    const Y = lerp(lerp(c0, c1, t), lerp(d0, d1, t), v);
    const dd = dist(X, Y);
    const rA = rand() * 0.1;
    const rD = dd + 0.06 + rand() * 0.1;
    const eff = rA + rD;
    const r = sweepMeleeCapsuleVsCapsule(CCD, { a0, a1, b0, b1, radius: rA }, { a0: c0, a1: c1, b0: d0, b1: d1, radius: rD }, { capsuleSamples: 3, maxNodes: 16384 });
    rcTotal += 1;
    const ok = r.status === 'hit' && r.t <= t + 1e-4 && r.distance <= eff + 5e-4
      && (r.t <= 1e-9 || Math.abs(r.distance - eff) <= 5e-4);
    if (ok) rcPass += 1; else console.log('  rand capsule fail', i, r.status, r.coreKind, r.t, t, r.distance, eff);
  }
  check('무작위 캡슐-캡슐 24표본: 최초 t ≤ 표본 t · 진입 거리 = 유효 반지름', rcPass === rcTotal && rcTotal === 24);
}

/* ════════════════════ 5. AstraMeleeSweepAdapter — 어댑터 계약 ════════════════════ */
// 계측용 코어 래퍼 — 실제 #514 sweepMovingCapsule 을 그대로 위임하며 호출 수만 센다.
let coreProxyCalls = 0;
const CCD_PROXY = {
  sweepMovingCapsule(args) { coreProxyCalls += 1; return CCD.sweepMovingCapsule(args); },
};
{
  throwsType(() => createAstraMeleeSweepAdapter(null, CCD, {}), TypeError, 'adapter: THREE 누락 → TypeError');
  throwsType(() => createAstraMeleeSweepAdapter({}, CCD, {}), TypeError, 'adapter: THREE.Vector3 누락 → TypeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, null, {}), TypeError, 'adapter: 코어 누락 → TypeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, {}, {}), TypeError, 'adapter: 코어 함수 누락 → TypeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, CCD, { nope: 1 }), TypeError, 'adapter: 알 수 없는 옵션 → TypeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, CCD, { tolerance: 0 }), RangeError, 'adapter: tolerance 0 → RangeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, CCD, { maxHits: 65 }), RangeError, 'adapter: maxHits 65 → RangeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, CCD, { maxWeapons: 0 }), RangeError, 'adapter: maxWeapons 0 → RangeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, CCD, { maxTargets: 0 }), RangeError, 'adapter: maxTargets 0 → RangeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, CCD, { capsuleSamples: 18 }), RangeError, 'adapter: capsuleSamples 18 → RangeError');
  throwsType(() => createAstraMeleeSweepAdapter(THREE, CCD, { name: '' }), TypeError, 'adapter: 빈 name → TypeError');

  const ad = createAstraMeleeSweepAdapter(THREE, CCD_PROXY, { name: 'qa_adapter' });
  check('adapter: kind/name/frame/disposed 초기 상태', ad.kind === 'astra_melee_sweep_adapter' && ad.name === 'qa_adapter' && ad.frame === 0 && ad.disposed === false && Object.isFrozen(ad));

  // 무기 등록 검증
  throwsType(() => ad.registerWeapon('', {}), TypeError, 'registerWeapon: 빈 id → TypeError');
  throwsType(() => ad.registerWeapon('w', { wrist: new THREE.Object3D() }), TypeError, 'registerWeapon: wrist 만 있으면 TypeError');
  throwsType(() => ad.registerWeapon('w', { foo: 1 }), TypeError, 'registerWeapon: 알 수 없는 키 → TypeError');
  throwsType(() => ad.registerWeapon('w', { bladeRadius: -1 }), RangeError, 'registerWeapon: bladeRadius 음수 → RangeError');
  const hw = ad.registerWeapon('sword', { bladeRadius: 0.05, meta: { hero: 1 } });
  check('registerWeapon: 핸들 동결·id·kind', Object.isFrozen(hw) && hw.id === 'sword' && hw.kind === 'melee_weapon_handle' && typeof hw.unregister === 'function' && hw.release === hw.unregister);
  throwsType(() => ad.registerWeapon('sword', {}), TypeError, 'registerWeapon: 중복 id → TypeError');
  throwsType(() => ad.getWeaponPose('sword'), Error, 'getWeaponPose: 포즈 없음 → Error');
  throwsType(() => ad.getWeaponPose('nope'), TypeError, 'getWeaponPose: 없는 무기 → TypeError');

  // 명시 포즈
  throwsType(() => ad.setWeaponCapsule('nope', { a0: [0, 0, 0], a1: [1, 0, 0], b0: [0, 1, 0], b1: [1, 1, 0] }), TypeError, 'setWeaponCapsule: 없는 무기 → TypeError');
  throwsType(() => ad.setWeaponCapsule('sword', { a0: [0, 0, 0], a1: [1, 0] }), TypeError, 'setWeaponCapsule: 벡터 길이 → TypeError');
  throwsType(() => ad.setWeaponCapsule('sword', { a0: [0, 0, 0], a1: [1, 0, 0], b0: [0, 1, 0], b1: [1, 1, 0], x: 1 }), TypeError, 'setWeaponCapsule: 알 수 없는 키 → TypeError');
  const pose = ad.setWeaponCapsule('sword', { a0: [-2, -0.5, 0], a1: [2, -0.5, 0], b0: [-2, 1.5, 0], b1: [2, 1.5, 0] });
  check('setWeaponCapsule: 포즈 반환(tipSpeed 4 · wristSpeed 4 · bladeRadius 0.05)', pose.id === 'sword' && near(pose.tipSpeed, 4) && near(pose.wristSpeed, 4) && near(pose.bladeRadius, 0.05)
    && Object.isFrozen(pose) && Object.isFrozen(pose.a0));

  // 표적 등록 검증
  throwsType(() => ad.registerTarget('', { object: new THREE.Object3D(), radius: 0.3 }), TypeError, 'registerTarget: 빈 id → TypeError');
  throwsType(() => ad.registerTarget('t', { object: new THREE.Object3D() }), TypeError, 'registerTarget: radius 누락 → TypeError');
  throwsType(() => ad.registerTarget('t', { object: new THREE.Object3D(), radius: -1 }), RangeError, 'registerTarget: radius 음수 → RangeError');
  throwsType(() => ad.registerTarget('t', { object: new THREE.Object3D(), radius: 0.3, foo: 1 }), TypeError, 'registerTarget: 알 수 없는 키 → TypeError');
  const ht = ad.registerTarget('mob', { object: new THREE.Object3D(), radius: 0.25, priority: 4 });
  check('registerTarget: 핸들 동결·id·kind', Object.isFrozen(ht) && ht.id === 'mob' && ht.kind === 'melee_target_handle' && typeof ht.unregister === 'function');
  throwsType(() => ad.registerTarget('mob', { object: new THREE.Object3D(), radius: 0.25 }), TypeError, 'registerTarget: 중복 id → TypeError');
  throwsType(() => ad.setTargetActive('nope', true), TypeError, 'setTargetActive: 없는 표적 → TypeError');
  throwsType(() => ad.setTargetActive('mob', 'on'), TypeError, 'setTargetActive: non-boolean → TypeError');
  check('setTargetActive false/true', ad.setTargetActive('mob', false) === false && ad.setTargetActive('mob', true) === true);
  ad.setTargetActive('mob', false); // Object3D 캡처 테스트에서는 등록 표적을 t_bones 하나만 활성으로 둔다

  // 인라인 표적 — 다중 적 우선순위 (C pri9 · B pri2 동시 t=0.3375 → A pri10 은 더 늦은 t=0.6375)
  const multiTargets = [
    { id: 'A', p0: [0.8, 0, 0], p1: [0.8, 0, 0], radius: 0.25, priority: 10 },
    { id: 'B', p0: [-0.4, 0, 0], p1: [-0.4, 0, 0], radius: 0.25, priority: 2 },
    { id: 'C', p0: [-0.4, 0, 0], p1: [-0.4, 0, 0], radius: 0.25, priority: 9 },
  ];
  const callsBefore = coreProxyCalls;
  const sw = ad.sweepWeapon('sword', multiTargets);
  check('sweepWeapon: 3적 · 순서 C(pri9) → B(pri2) → A(늦은 t·pri10) · best=C', sw.hits.length === 3 && sw.hits.map((h) => h.targetId).join(',') === 'C,B,A'
    && sw.best === sw.hits[0] && sw.hitCount === 3 && sw.missCount === 0 && sw.evaluated === 3 && sw.blocked === false);
  check('sweepWeapon: t C/B=0.325 · A=0.625 (유효 0.30: blade 0.05 + target 0.25) · contacts', near(sw.hits[0].t, 0.325, 1e-4) && near(sw.hits[1].t, 0.325, 1e-4) && near(sw.hits[2].t, 0.625, 1e-4));
  check('sweepWeapon: coreProxy 실제 호출 3회 · coreCalls 3 · frame 0', coreProxyCalls - callsBefore === 3 && sw.coreCalls === 3 && sw.frame === 0 && sw.weapon.maxSpeed === 4);
  check('sweepWeapon: 반환 동결(hits/best/weapon/config/results)', Object.isFrozen(sw) && Object.isFrozen(sw.hits) && Object.isFrozen(sw.hits[0]) && Object.isFrozen(sw.best)
    && Object.isFrozen(sw.weapon) && Object.isFrozen(sw.config) && Object.isFrozen(sw.results));

  const limited = ad.sweepWeapon('sword', multiTargets, { maxHits: 1 });
  check('sweepWeapon maxHits 1: hits 1 · hitCount 3 · best=C', limited.hits.length === 1 && limited.hitCount === 3 && limited.best.targetId === 'C');
  const unlim = ad.sweepWeapon('sword', multiTargets, { maxHits: 0 });
  check('sweepWeapon maxHits 0: 무제한 3', unlim.hits.length === 3);
  const withMiss = ad.sweepWeapon('sword', [
    { id: 'far', p0: [0, 0, 5], p1: [0, 0, 5], radius: 0.2 },
    { id: 'near', p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.2 },
  ], { includeMisses: true });
  check('sweepWeapon includeMisses: results 2 (far miss 포함) · hits 1 near', withMiss.results.length === 2 && withMiss.hits.length === 1 && withMiss.hits[0].targetId === 'near'
    && withMiss.results.find((r) => r.targetId === 'far').status === 'miss');
  const defaultMiss = ad.sweepWeapon('sword', [
    { id: 'far', p0: [0, 0, 5], p1: [0, 0, 5], radius: 0.2 },
    { id: 'near', p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.2 },
  ]);
  check('sweepWeapon 기본: results 에 miss 제외 · missCount 1', defaultMiss.results.length === 1 && defaultMiss.missCount === 1);

  const inactive = ad.sweepWeapon('sword', [
    { id: 'off', p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.3, active: false },
  ]);
  check('sweepWeapon active:false 제외 skipped 1', inactive.hits.length === 0 && inactive.evaluated === 0 && inactive.skipped === 1 && inactive.best === null);

  const blocked = ad.sweepWeapon('sword', [
    { id: 'x1', p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.3 },
    { id: 'x2', p0: [0.5, 0, 0], p1: [0.5, 0, 0], radius: 0.3 },
  ], { maxNodes: 1, autoRefine: false });
  check('sweepWeapon budget 차단: blocked true · unresolved 2 · hits 0 · best null', blocked.blocked === true && blocked.unresolved.length === 2 && blocked.hits.length === 0 && blocked.best === null
    && blocked.results.every((r) => r.status === 'unresolved' && r.blocked === true));

  // 인라인 표적 검증
  throwsType(() => ad.sweepWeapon('sword', 'not-array'), TypeError, 'sweepWeapon: targets 비배열 → TypeError');
  throwsType(() => ad.sweepWeapon('sword', [{ p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.2 }]), TypeError, 'sweepWeapon: id 누락 → TypeError');
  throwsType(() => ad.sweepWeapon('sword', [
    { id: 'dup', p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.2 },
    { id: 'dup', p0: [1, 0, 0], p1: [1, 0, 0], radius: 0.2 },
  ]), TypeError, 'sweepWeapon: 중복 id → TypeError');
  throwsType(() => ad.sweepWeapon('nope', []), TypeError, 'sweepWeapon: 없는 무기 → TypeError');
  throwsType(() => ad.sweepWeapon('sword', [], { foo: 1 }), TypeError, 'sweepWeapon: 알 수 없는 쿼리 옵션 → TypeError');
  throwsType(() => ad.sweepWeapon('sword', [], { maxHits: 65 }), RangeError, 'sweepWeapon: maxHits 65 → RangeError');

  // Object3D 본 계층 캡처 — 부모 그룹 이동 포함
  const group = new THREE.Group();
  const wrist = new THREE.Object3D(); const tip = new THREE.Object3D();
  wrist.position.set(0, -0.5, 0); tip.position.set(0, 1.5, 0);
  group.add(wrist); group.add(tip); group.position.set(-2, 0, 0);
  const targetGroup = new THREE.Group();
  const targetObj = new THREE.Object3D(); targetGroup.add(targetObj); targetGroup.position.set(0, 0, 0);
  ad.registerWeapon('bones', { wrist, tip, bladeRadius: 0.02 });
  ad.registerTarget('t_bones', { object: targetObj, radius: 0.28, priority: 3 });
  const snap1 = ad.captureFrame();
  check('captureFrame #1: frame 1 · 첫 프레임 prev=curr(정지) · 스냅 동결', snap1.frame === 1 && ad.frame === 1 && snap1.weapons.length === 1 && snap1.targets.length === 2
    && Object.isFrozen(snap1) && Object.isFrozen(snap1.weapons[0]) && near(snap1.weapons[0].a0[0], -2) && near(snap1.weapons[0].a1[0], -2) && near(snap1.weapons[0].tipSpeed, 0));
  group.position.set(2, 0, 0); targetGroup.position.set(0.25, 0, 0);
  const snap2 = ad.captureFrame();
  check('captureFrame #2: prev→curr 이동 캡슐(A0 -2 → A1 2 · tipSpeed 4) · 표적 0→0.25', snap2.frame === 2 && snap2.targets.length === 2
    && near(snap2.weapons.find((w) => w.id === 'bones').a0[0], -2) && near(snap2.weapons.find((w) => w.id === 'bones').a1[0], 2)
    && near(snap2.weapons.find((w) => w.id === 'bones').tipSpeed, 4)
    && near(snap2.targets.find((t) => t.id === 't_bones').p0[0], 0) && near(snap2.targets.find((t) => t.id === 't_bones').p1[0], 0.25));
  const boneHit = ad.sweepWeapon('bones');
  check('sweepWeapon 등록 표적(Object3D) 자동 사용: hit · t≈0.453333 (검 x=-2+4t · 표적 x=0.25t · 유효 0.30)', boneHit.hits.length === 1 && boneHit.best && boneHit.best.targetId === 't_bones'
    && near(boneHit.best.t, 1.7 / 3.75, 2e-3) && boneHit.frame === 2, JSON.stringify({ t: boneHit.best && boneHit.best.t }));

  // 명시 표적 포즈
  ad.registerTarget('explicit_t', { radius: 0.2, priority: 1 });
  throwsType(() => ad.sweepWeapon('sword'), Error, 'sweepWeapon: 포즈 없는 등록 표적 → Error');
  ad.setTargetPose('explicit_t', { p0: [0.4, 0, 0], p1: [0.4, 0, 0] });
  const expSweep = ad.sweepWeapon('sword', undefined, { maxHits: 0 });
  check('setTargetPose 명시 표적 참여: hit t≈0.5375 (x=0.4, eff 0.25)', expSweep.hits.some((h) => h.targetId === 'explicit_t' && near(h.t, 0.5375, 2e-3)));
  throwsType(() => ad.setTargetPose('nope', { p0: [0, 0, 0], p1: [0, 0, 0] }), TypeError, 'setTargetPose: 없는 표적 → TypeError');
  throwsType(() => ad.setTargetPose('explicit_t', { p0: [0, 0] }), TypeError, 'setTargetPose: 벡터 길이 → TypeError');

  // sweepWeaponVsCapsule — 무기(보스 철퇴) vs 구르기 캡슐
  ad.registerWeapon('mace', { bladeRadius: 0.25 });
  ad.setWeaponCapsule('mace', { a0: [-3, 0, 0], a1: [3, 0, 0], b0: [-3, 2, 0], b1: [3, 2, 0] });
  const rollHit = ad.sweepWeaponVsCapsule('mace', { a0: [0, 0, 0.2], a1: [0, 0, 0.2], b0: [0, 1.2, 0.2], b1: [0, 1.2, 0.2], radius: 0.3 });
  check('sweepWeaponVsCapsule: 보스 철퇴 vs 구르기 hit · t≈0.414609 · weaponId/frame', rollHit.status === 'hit' && near(rollHit.t, 0.414609, 1e-4) && rollHit.weaponId === 'mace'
    && rollHit.frame === 2 && rollHit.coreCalls === 5);
  const rollDodge = ad.sweepWeaponVsCapsule('mace', { a0: [0, 0, 1.2], a1: [0, 0, 3.5], b0: [0, 1.2, 1.2], b1: [0, 1.2, 3.5], radius: 0.3 });
  check('sweepWeaponVsCapsule: 회피 roll → miss', rollDodge.status === 'miss' && rollDodge.coreKind === 'clear');
  const directCapsule = ad.sweepCapsuleVsCapsule(MACE, ROLL, { capsuleSamples: 5 });
  check('adapter.sweepCapsuleVsCapsule: 직접 호출 hit · t≈0.414609', directCapsule.status === 'hit' && near(directCapsule.t, 0.414609, 1e-4));
  throwsType(() => ad.sweepWeaponVsCapsule('nope', ROLL), TypeError, 'sweepWeaponVsCapsule: 없는 무기 → TypeError');
  throwsType(() => ad.sweepWeaponVsCapsule('mace', { ...ROLL, radius: -1 }), RangeError, 'sweepWeaponVsCapsule: radius 음수 → RangeError');

  // 해제 · 통계 · inspect · dispose
  check('unregisterTarget/unregisterWeapon 반환', ht.unregister() === true && ad.unregisterTarget('mob') === false && ad.unregisterWeapon('bones') === true);
  const stats = ad.stats();
  check('stats: sweeps/hits/coreCalls/weapons/targets', stats.kind === 'astra_melee_sweep_adapter' && stats.sweeps >= 7 && stats.hits >= 6 && stats.coreCalls > 0
    && stats.capsuleSweeps >= 3 && stats.targets === 2 && stats.weapons === 2 && stats.disposed === false && Object.isFrozen(stats));
  const inspected = ad.inspect();
  check('inspect: 옵션·무기 2·표적 2 · 동결', inspected.id === MODULE_ID && inspected.version === MODULE_VERSION && inspected.weapons.length === 2 && inspected.targets.length === 2
    && inspected.options.maxHits === 8 && inspected.options.capsuleSamples === 5 && Object.isFrozen(inspected) && Object.isFrozen(inspected.weapons));
  const cleared = ad.clearTargets();
  check('clearTargets: 2개 제거 · targets 0', cleared === 2 && ad.stats().targets === 0);
  ad.registerTarget('last', { object: new THREE.Object3D(), radius: 0.2 });
  const rep = ad.dispose();
  check('dispose: 보고 동결 · weaponsCleared 2 · targetsCleared 1 · disposed true', rep.disposed === true && rep.kind === 'astra_melee_sweep_adapter' && rep.weaponsCleared === 2 && rep.targetsCleared === 1
    && ad.disposed === true && Object.isFrozen(rep));
  check('dispose 멱등: 두 번째 호출 같은 보고 객체', ad.dispose() === rep);
  check('dispose 후 inspect 는 disposed 보고(던지지 않음)', ad.inspect().disposed === true);
  check('dispose 후 captureFrame/registerWeapon/sweepWeapon 등 동작 메서드 모두 DISPOSED_RESULT 반환(예외 아님)', ad.captureFrame() === DISPOSED_RESULT
    && ad.registerWeapon('x', {}) === DISPOSED_RESULT && ad.sweepWeapon('sword', []) === DISPOSED_RESULT
    && ad.unregisterWeapon('x') === DISPOSED_RESULT && ad.setTargetActive('y', true) === DISPOSED_RESULT && ad.clearTargets() === DISPOSED_RESULT
    && Object.isFrozen(DISPOSED_RESULT) && DISPOSED_RESULT.ok === false && DISPOSED_RESULT.reason === 'disposed' && ADAPTER.DISPOSED_RESULT === DISPOSED_RESULT);
}

/* ════════════════════ 6. runEngineRehearsalWithAdapters — #516 리허설 브리지 ════════════════════ */
{
  const cores = { THREE, replayCore: REPLAY, profilerCore: PROFILER, recoveryCore: RECOVERY, advancedCcd: CCD, streamCoord: STREAM };
  const res = await runEngineRehearsalWithAdapters(REHEARSAL, cores, {});
  check('bridge: #516 리허설(15) + 어댑터(11) = 26 checks · ok true · failed []', res.ok === true && res.rehearsalChecks === 15 && res.adapterChecks === 11
    && res.totalChecks === 26 && res.failed.length === 0 && res.checks.length === 11 && res.checks.every((c) => c.ok === true), JSON.stringify(res.failed));
  check('bridge: 주입 #514 코어 실제 호출(adapterCoreCalls >= 10) · stage done', res.adapterCoreCalls >= 10 && res.stage === 'done' && res.error === null && Object.isFrozen(res) && Object.isFrozen(res.checks));
  check('bridge: 리허설 보고 · 어댑터 dispose 보고 포함', res.rehearsal && res.rehearsal.checks === 15 && res.dispose && res.dispose.disposed === true && res.dispose.kind === 'astra_melee_sweep_adapter');
  check('bridge: core id 2종', res.core.advancedCcd === 'astra_advanced_ccd_v1' && res.core.engineIntegrationQa === 'astra_engine_integration_rehearsal_v1');

  // 함수 평면 주입(네임스페이스 대신 함수 직접) 도 허용
  const flat = {
    THREE,
    recordReplay: REPLAY.recordReplay, verifyReplay: REPLAY.verifyReplay,
    createProfiler: PROFILER.createProfiler, createRecovery: RECOVERY.createRecovery,
    sweepMovingCapsule: CCD.sweepMovingCapsule, createStreamCoordinator: STREAM.createStreamCoordinator,
  };
  const resFlat = await runEngineRehearsalWithAdapters(REHEARSAL, flat, {});
  check('bridge: 평면 함수 주입도 동작 · ok true 26', resFlat.ok === true && resFlat.totalChecks === 26);

  const resNoAdapter = await runEngineRehearsalWithAdapters(REHEARSAL, { replayCore: REPLAY, profilerCore: PROFILER, recoveryCore: RECOVERY, advancedCcd: CCD, streamCoord: STREAM }, { verifyAdapter: false });
  check('bridge: verifyAdapter false → rehearsal-only(15) · THREE 없이 동작', resNoAdapter.ok === true && resNoAdapter.stage === 'rehearsal-only' && resNoAdapter.rehearsalChecks === 15
    && resNoAdapter.adapterChecks === 0 && resNoAdapter.totalChecks === 15);

  const resTol = await runEngineRehearsalWithAdapters(REHEARSAL, cores, { tolerance: 1e-4, maxNodes: 8192 });
  check('bridge: tolerance/maxNodes 옵션 전달 · ok true', resTol.ok === true && resTol.totalChecks === 26);

  await (async () => {
    let caught = null;
    try { await runEngineRehearsalWithAdapters(REHEARSAL, { ...cores, THREE: undefined }, {}); } catch (e) { caught = e; }
    check('bridge: verifyAdapter true + THREE 누락 → TypeError', caught instanceof TypeError);
  })();
  await (async () => {
    let caught = null;
    try { await runEngineRehearsalWithAdapters(null, cores, {}); } catch (e) { caught = e; }
    check('bridge: rehearsal 누락 → TypeError', caught instanceof TypeError);
  })();
  await (async () => {
    let caught = null;
    try { await runEngineRehearsalWithAdapters(REHEARSAL, null, {}); } catch (e) { caught = e; }
    check('bridge: cores 누락 → TypeError', caught instanceof TypeError);
  })();
  await (async () => {
    let caught = null;
    try { await runEngineRehearsalWithAdapters(REHEARSAL, { THREE }, {}); } catch (e) { caught = e; }
    check('bridge: 코어 함수 누락 → TypeError', caught instanceof TypeError);
  })();
  await (async () => {
    let caught = null;
    try { await runEngineRehearsalWithAdapters(REHEARSAL, cores, { foo: 1 }); } catch (e) { caught = e; }
    check('bridge: 알 수 없는 옵션 → TypeError', caught instanceof TypeError);
  })();

  // 리허설이 던지면 격리 보고(throw 아님 · ok false · stage rehearsal)
  const brokenRehearsal = { rehearseEngine() { throw new Error('rehearsal boom'); } };
  const resFail = await runEngineRehearsalWithAdapters(brokenRehearsal, cores, {});
  check('bridge: 리허설 예외 → ok false · stage rehearsal · error 포함', resFail.ok === false && resFail.stage === 'rehearsal' && /rehearsal boom/.test(resFail.error)
    && resFail.totalChecks === 0 && resFail.failed.length === 1 && Object.isFrozen(resFail));
}

console.log('darkchoco_astra_melee_ccd_adapter_v49 QA ' + pass + '/' + (pass + fail) + ' PASS');
if (fail) throw Error('QA failed: ' + fail + ' FAIL');
