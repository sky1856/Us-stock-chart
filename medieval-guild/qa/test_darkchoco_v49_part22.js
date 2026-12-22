// test_darkchoco_v49_part22.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.20 (차기 22탄)
//   「ASTRA CSM 그림자 플래너(#517) · 스트림 코디네이션(#515) · 런타임 복구 코어(#513) · 프로파일링 코어(#512) ↔
//     다크초코 v4.9 그림자 캐스케이드·리소스 스트리밍 실전 어댑터」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part22.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · main 에 병합된 실제 astra 코어 4종을 import 해 연동 계약을 그대로 검증
//    - astra_adaptive_shadow_planner_v1.mjs (#517 planShadowCascades)
//    - astra_stream_coordination_v1.mjs (#515 createStreamCoordinator)
//    - astra_runtime_recovery_core_v1.mjs (#513 createRecovery)
//    - astra_profiling_core_v1.mjs (#512 createProfiler)
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · 텍스처/렌더타깃 0 · no timers)
//  · ① AstraCsmShadowAdapter — 분할점·텍셀 스냅 헬퍼 · DirectionalLight 3단 캐스케이드(1024/512/256) ·
//       Perspective/Orthographic 카메라 절두체 경계 → #517 스냅 → 라이트 배치 · 그림자 카메라 좌우/상하 ±half ·
//       깊이 near/far · 절두체 8모서리 라이트 공간 피복 검증 · 텍셀 정렬 · 카메라 평행 이동 시 텍셀 스냅 고정(swimming 차단) ·
//       큰 이동에서 정수 텍셀 이동 · 방향/그림자 설정 변경 · attach/detach · dispose 멱등
//  · ② AstraResourceStreamAdapter — 네임스페이스/인스턴스 모드 · 리소스 등록(GL B·텍스처) · 동시성·대기열·우선순위 ·
//       같은 키 중복 요청 동일 Promise · 대기/진행 중 취소와 disposer 해제 · 서킷 브레이커 격리(GLB 열림에도 텍스처 계속) ·
//       cooldown 후 반열림 시도 · 시도 실패 즉시 재열림 · 취소는 실패로 세지 않음 · 프레임 프로파일링(measureFrame/recordFrame/
//       dispatch·wait 라벨) · requestMany · dispose 멱등(코디네이터 close)
//  · ③ 통합 — CSM 그림자 어댑터로 카메라 30프레임 추적 + 스트림 어댑터로 GLB/텍스처 로드·취소·격리·복구 + 프레임 예산 계측
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as PLANNER from '../src/dungeon/astra_adaptive_shadow_planner_v1.mjs';
import * as STREAM from '../src/dungeon/astra_stream_coordination_v1.mjs';
import * as RECOVERY from '../src/dungeon/astra_runtime_recovery_core_v1.mjs';
import * as PROFILER from '../src/dungeon/astra_profiling_core_v1.mjs';
import ADAPTER, {
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  CSM_ADAPTER_OPTION_KEYS, SHADOW_SETTING_KEYS, SPLIT_CONFIG_KEYS, SNAP_CONFIG_KEYS, CSM_UPDATE_OPTION_KEYS,
  CSM_CASCADE_LIGHT_MODES, CSM_MOBILE_MAX_SHADOW_RESOLUTION, CSM_DESKTOP_MAX_SHADOW_RESOLUTION,
  DEFAULT_LIGHT_DIRECTION, CSM_RESOLUTION_PRESETS,
  STREAM_ADAPTER_OPTION_KEYS, RESOURCE_SPEC_KEYS, REQUEST_OPTION_KEYS, RESOURCE_KINDS,
  computeCascadeSplits, snapShadowBoundsToTexel,
  createAstraCsmShadowAdapter, createAstraResourceStreamAdapter,
  AstraCsmShadowAdapterV49, AstraResourceStreamAdapterV49,
} from '../src/dungeon/darkchoco_astra_csm_stream_adapter_v49.js';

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
const flush = async (n = 40) => { for (let i = 0; i < n; i += 1) await Promise.resolve(); };
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_astra_csm_stream_adapter_v49.js', import.meta.url), 'utf8');

const makeCamera = (px = 0, py = 12, pz = 14, tx = 0, ty = 0, tz = 0) => {
  const c = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300);
  c.position.set(px, py, pz); c.lookAt(tx, ty, tz); c.updateMatrixWorld(true);
  return c;
};
const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const camAxes = (camera) => {
  const e = camera.matrixWorld.elements;
  return { right: norm3([e[0], e[1], e[2]]), up: norm3([e[4], e[5], e[6]]), fwd: norm3([-e[8], -e[9], -e[10]]), pos: [e[12], e[13], e[14]] };
};
function frustumCorners(camera, d0, d1) {
  const a = camAxes(camera);
  const pts = [];
  const add = (x, y, d) => pts.push([
    a.pos[0] + a.right[0] * x + a.up[0] * y + a.fwd[0] * d,
    a.pos[1] + a.right[1] * x + a.up[1] * y + a.fwd[1] * d,
    a.pos[2] + a.right[2] * x + a.up[2] * y + a.fwd[2] * d,
  ]);
  if (camera.isOrthographicCamera) {
    for (const d of [d0, d1]) for (const x of [camera.left, camera.right]) for (const y of [camera.bottom, camera.top]) add(x, y, d);
  } else {
    const t = Math.tan((camera.fov * Math.PI / 180) / 2);
    for (const d of [d0, d1]) for (const sx of [-1, 1]) for (const sy of [-1, 1]) add(sx * t * camera.aspect * d, sy * t * d, d);
  }
  return pts;
}
function checkLightCoverage(cam, report, tag) {
  const b = report.basis;
  let allX = true, allY = true, allD = true, allSnapOk = true;
  for (const c of report.cascades) {
    const pts = frustumCorners(cam, c.near, c.far);
    const ld = c.lightPosition[0] * b.forward[0] + c.lightPosition[1] * b.forward[1] + c.lightPosition[2] * b.forward[2];
    for (const p of pts) {
      const X = p[0] * b.right[0] + p[1] * b.right[1] + p[2] * b.right[2];
      const Y = p[0] * b.up[0] + p[1] * b.up[1] + p[2] * b.up[2];
      const D = p[0] * b.forward[0] + p[1] * b.forward[1] + p[2] * b.forward[2];
      if (X < c.x - c.half - 1e-4 || X > c.x + c.half + 1e-4) allX = false;
      if (Y < c.y - c.half - 1e-4 || Y > c.y + c.half + 1e-4) allY = false;
      if (D - ld < 0.01 - 1e-4 || D - ld > c.shadowCamera.far + 1e-4) allD = false;
    }
    const halfFromRadius = c.requested.radius * c.resolution / (c.resolution - 2);
    if (!(c.half >= halfFromRadius - 1e-4)) allSnapOk = false;
    const tx = c.x / c.texel;
    if (Math.abs(tx - Math.round(tx)) > 1e-6) allSnapOk = false;
    if (Math.abs(c.texel - 2 * c.half / c.resolution) > 1e-12) allSnapOk = false;
  }
  check(tag + ': 절두체 8모서리 라이트 공간 X 피복', allX);
  check(tag + ': 절두체 8모서리 라이트 공간 Y 피복', allY);
  check(tag + ': 절두체 모서리 깊이가 shadow camera near/far 안', allD);
  check(tag + ': 스냅 불변식(half >= radius*res/(res-2) · x 텍셀 정수배 · texel=2*half/res)', allSnapOk);
}

/* ════════════════════ 1. 정적 규율 · 모듈 규격 · 메타 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero WebGLRenderTarget / DataTexture / CanvasTexture / new THREE.Texture / HalfFloatType', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no addEventListener / rAF / setTimeout / Date.now / performance.now', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version 49.20.0', MODULE_ID === 'darkchoco_astra_csm_stream_adapter_v49' && MODULE_VERSION === '49.20.0');
check('ASTRA_CORE_IDS 4종', ASTRA_CORE_IDS.shadowPlanner === 'astra_adaptive_shadow_planner_v1'
  && ASTRA_CORE_IDS.streamCoordination === 'astra_stream_coordination_v1'
  && ASTRA_CORE_IDS.runtimeRecovery === 'astra_runtime_recovery_core_v1'
  && ASTRA_CORE_IDS.profilingCore === 'astra_profiling_core_v1' && ADAPTER_DEPENDENCY_IDS.length === 4);
check('BLOCK_META lighting deps = ADAPTER_DEPENDENCY_IDS(4종)', BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION && BLOCK_META.kind === 'lighting'
  && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps === ADAPTER_DEPENDENCY_IDS && BLOCK_META.deps.length === 4
  && BLOCK_META.deps.join() === [ASTRA_CORE_IDS.shadowPlanner, ASTRA_CORE_IDS.streamCoordination, ASTRA_CORE_IDS.runtimeRecovery, ASTRA_CORE_IDS.profilingCore].join()
  && Object.isFrozen(BLOCK_META) && Object.isFrozen(BLOCK_META.deps));
check('DISPOSED_RESULT 공통 규약(동결 · ok:false · reason disposed)', Object.isFrozen(DISPOSED_RESULT) && DISPOSED_RESULT.ok === false && DISPOSED_RESULT.reason === 'disposed' && ADAPTER.DISPOSED_RESULT === DISPOSED_RESULT);
check('BUDGET_META 예산 수치 · 동결', BUDGET_META.textureMemoryMB === 0 && BUDGET_META.extraLights === 3 && BUDGET_META.shadowMaps === 3
  && BUDGET_META.cascadeResolutions.join() === '1024,512,256' && BUDGET_META.drawCallsAdded === 0 && BUDGET_META.maxCascades === 4
  && BUDGET_META.maxStreamConcurrency === 2 && BUDGET_META.maxPendingRequests === 128 && BUDGET_META.frameBudgetMs === 16.667
  && BUDGET_META.recoveryThreshold === 3 && BUDGET_META.recoveryCooldownMs === 1000 && Object.isFrozen(BUDGET_META) && Object.isFrozen(BUDGET_META.cascadeResolutions));
check('BUDGET_META 섀도 패스 드로우콜 별도 표기 + 모바일 섀도 상한 2048 (MUSE #7936312505)', BUDGET_META.mainPassDrawCallsAdded === 0
  && BUDGET_META.shadowPassCascades === 3 && BUDGET_META.shadowPassDrawCallsPerCasterPerCascade === 1
  && BUDGET_META.defaultShadowPassDrawCallsPerCaster === 1 && BUDGET_META.maxShadowPassDrawCallsPerCaster === 3
  && typeof BUDGET_META.shadowPassNote === 'string' && BUDGET_META.shadowPassNote.includes('캐스터당')
  && BUDGET_META.desktopMaxShadowResolution === 8192 && BUDGET_META.mobileMaxShadowResolution === 2048
  && BUDGET_META.mobileMaxShadowResolution === CSM_MOBILE_MAX_SHADOW_RESOLUTION && CSM_MOBILE_MAX_SHADOW_RESOLUTION === 2048
  && CSM_DESKTOP_MAX_SHADOW_RESOLUTION === 8192 && BUDGET_META.mobileResolutionPreset === CSM_RESOLUTION_PRESETS.mobile
  && CSM_CASCADE_LIGHT_MODES.join() === 'active,split,full' && Object.isFrozen(CSM_CASCADE_LIGHT_MODES));
check('CSM_RESOLUTION_PRESETS 3종 동결', ['mobile', 'standard', 'high'].every((k) => CSM_RESOLUTION_PRESETS[k] && Object.isFrozen(CSM_RESOLUTION_PRESETS[k]) && Object.isFrozen(CSM_RESOLUTION_PRESETS[k].cascadeResolutions))
  && CSM_RESOLUTION_PRESETS.mobile.cascadeResolutions.join() === '512,256,128'
  && CSM_RESOLUTION_PRESETS.standard.cascadeResolutions.join() === '1024,512,256'
  && CSM_RESOLUTION_PRESETS.high.cascadeResolutions.join() === '2048,1024,512');
check('DEFAULT_LIGHT_DIRECTION 원소 동결', DEFAULT_LIGHT_DIRECTION.length === 3 && DEFAULT_LIGHT_DIRECTION.every((v) => Number.isFinite(v)) && Object.isFrozen(DEFAULT_LIGHT_DIRECTION));
check('옵션/스펙 키 목록 동결', [CSM_ADAPTER_OPTION_KEYS, SHADOW_SETTING_KEYS, SPLIT_CONFIG_KEYS, SNAP_CONFIG_KEYS, STREAM_ADAPTER_OPTION_KEYS, RESOURCE_SPEC_KEYS, REQUEST_OPTION_KEYS, RESOURCE_KINDS].every((a) => Array.isArray(a) && Object.isFrozen(a)));
check('RESOURCE_KINDS glb·texture', RESOURCE_KINDS.join() === 'glb,texture');
check('default export 배선', ADAPTER && ADAPTER.createAstraCsmShadowAdapter === createAstraCsmShadowAdapter
  && ADAPTER.createAstraResourceStreamAdapter === createAstraResourceStreamAdapter
  && ADAPTER.computeCascadeSplits === computeCascadeSplits && ADAPTER.snapShadowBoundsToTexel === snapShadowBoundsToTexel
  && ADAPTER.ASTRA_CORE_IDS === ASTRA_CORE_IDS && ADAPTER.BLOCK_META === BLOCK_META && ADAPTER.BUDGET_META === BUDGET_META
  && ADAPTER.AstraCsmShadowAdapterV49 === AstraCsmShadowAdapterV49 && ADAPTER.AstraResourceStreamAdapterV49 === AstraResourceStreamAdapterV49
  && ADAPTER.CSM_RESOLUTION_PRESETS === CSM_RESOLUTION_PRESETS);
check('brief 핸들 2종 동결·create 배선', ['AstraCsmShadowAdapterV49', 'AstraResourceStreamAdapterV49'].every((k) => ADAPTER[k] && Object.isFrozen(ADAPTER[k]) && ADAPTER[k].id === k && typeof ADAPTER[k].create === 'function'));
check('AstraCsmShadowAdapterV49 프리셋/헬퍼 핸들 · AstraResourceStreamAdapterV49 kinds/coreIds', AstraCsmShadowAdapterV49.resolutionPresets === CSM_RESOLUTION_PRESETS
  && AstraCsmShadowAdapterV49.computeCascadeSplits === computeCascadeSplits && AstraCsmShadowAdapterV49.snapShadowBoundsToTexel === snapShadowBoundsToTexel
  && AstraCsmShadowAdapterV49.coreId === 'astra_adaptive_shadow_planner_v1'
  && AstraResourceStreamAdapterV49.resourceKinds === RESOURCE_KINDS
  && AstraResourceStreamAdapterV49.coreIds.streamCoordination === 'astra_stream_coordination_v1'
  && AstraResourceStreamAdapterV49.coreIds.runtimeRecovery === 'astra_runtime_recovery_core_v1'
  && AstraResourceStreamAdapterV49.coreIds.profilingCore === 'astra_profiling_core_v1');

/* ════════════════════ 2. #517 위임 헬퍼 — computeCascadeSplits · snapShadowBoundsToTexel ════════════════════ */
{
  const base = { near: 1, far: 100, count: 2, lambda: 1, resolution: 1024 };
  const direct = PLANNER.planShadowCascades({ ...base, bounds: [{ x: 0, y: 0, radius: 1 }, { x: 0, y: 0, radius: 1 }] });
  const splits = computeCascadeSplits(PLANNER, base);
  check('splits: 코어 직접 호출과 동치 · [1,10,100] (count 2 · lambda 1)', JSON.stringify(splits) === JSON.stringify(direct.splits) && splits.join() === '1,10,100' && Object.isFrozen(splits));
  check('splits: count 1 → [near, far]', computeCascadeSplits(PLANNER, { near: 0.5, far: 40, count: 1 }).join() === '0.5,40');
  const s3 = computeCascadeSplits(PLANNER, { near: 0.5, far: 60, count: 3, lambda: 0.65, resolution: 1024 });
  check('splits: 3단 λ0.65 — 단조 증가 4점 · near 0.5 far 60', s3.length === 4 && s3[0] === 0.5 && s3[3] === 60 && s3[1] > s3[0] && s3[2] > s3[1] && s3[3] > s3[2]);
  check('splits: λ=0 순수 선형(1,34,67,100)', JSON.stringify(computeCascadeSplits(PLANNER, { near: 1, far: 100, count: 3, lambda: 0, resolution: 1024 }).map((v) => Math.round(v * 1e9) / 1e9)) === JSON.stringify([1, 34, 67, 100]));
  check('splits: 기본 count 3 · lambda 0.65 · resolution 1024', computeCascadeSplits(PLANNER, { near: 0.5, far: 60 }).length === 4);
  throwsType(() => computeCascadeSplits(null, base), TypeError, 'splits: planner null → TypeError');
  throwsType(() => computeCascadeSplits({}, base), TypeError, 'splits: 불완전 planner → TypeError');
  throwsType(() => computeCascadeSplits(PLANNER, null), TypeError, 'splits: config null → TypeError');
  throwsType(() => computeCascadeSplits(PLANNER, { ...base, bogus: 1 }), TypeError, 'splits: 알 수 없는 키 → TypeError');
  throwsType(() => computeCascadeSplits(PLANNER, { ...base, near: 0 }), RangeError, 'splits: near 0 → RangeError');
  throwsType(() => computeCascadeSplits(PLANNER, { ...base, near: 10, far: 5 }), RangeError, 'splits: far<=near → RangeError');
  throwsType(() => computeCascadeSplits(PLANNER, { ...base, count: 5 }), RangeError, 'splits: count 5 → RangeError');
  throwsType(() => computeCascadeSplits(PLANNER, { ...base, count: 1.5 }), TypeError, 'splits: 소수 count → TypeError');
  throwsType(() => computeCascadeSplits(PLANNER, { ...base, lambda: 1.5 }), RangeError, 'splits: lambda 1.5 → RangeError');
  throwsType(() => computeCascadeSplits(PLANNER, { ...base, resolution: 8 }), RangeError, 'splits: resolution 8 → RangeError');
  // snapShadowBoundsToTexel
  const sn = snapShadowBoundsToTexel(PLANNER, { x: 0, y: 0, radius: 10 }, { near: 1, far: 100, resolution: 1024 });
  check('snap: (0,0,r10) res 1024 → x 0 · y 0 · half 10*1024/1022 · texel 2*half/1024', sn.x === 0 && sn.y === 0 && near(sn.half, 10 * 1024 / 1022, 1e-12) && near(sn.texel, 2 * sn.half / 1024, 1e-15)
    && sn.resolution === 1024 && sn.near === 1 && sn.far === 100 && sn.requested.radius === 10 && sn.snapDelta.x === 0 && sn.snapDelta.y === 0 && Object.isFrozen(sn) && Object.isFrozen(sn.requested) && Object.isFrozen(sn.snapDelta));
  check('snap: 텍셀 정수배 좌표 · texelUnits 일치', near(sn.texelUnits.x, 0) && near(sn.texelUnits.y, 0) && Math.abs(sn.x / sn.texel - Math.round(sn.x / sn.texel)) < 1e-9);
  // 코어 테스트와 같은 성질: ±0.4 texel 흔들림은 같은 스냅 좌표(격자 고정)
  const t512 = 2 * (10 * 512 / 510) / 512; // radius 10 · res 512 texel (코어 공식)
  const sA = snapShadowBoundsToTexel(PLANNER, { x: t512 * 12.3, y: -t512 * 7.8, radius: 10 }, { resolution: 512 });
  const sB = snapShadowBoundsToTexel(PLANNER, { x: sA.texel * 12.3 - sA.texel * 0.4, y: -sA.texel * 7.8 - sA.texel * 0.4, radius: 10 }, { resolution: 512 });
  check('snap: ±0.4 texel 이동 → 같은 스냅 x·y (격자 고정)', sA.x === sB.x && sA.y === sB.y && sA.texel === sB.texel && sA.texelUnits.x === sB.texelUnits.x && sA.texelUnits.y === sB.texelUnits.y);
  check('snap: 스냅 후에도 원래 경계를 덮는다(|Δx|+radius <= half)', Math.abs(sA.x - sA.requested.x) + sA.requested.radius <= sA.half + 1e-9 && Math.abs(sA.y - sA.requested.y) + sA.requested.radius <= sA.half + 1e-9);
  // 64개 결정론 표본: 텍셀 정렬·피복·-0 정규화
  let seed = 20261222; const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let snapLoopOk = true;
  for (let i = 0; i < 64; i += 1) {
    const bx = rand() * 400 - 200; const by = rand() * 400 - 200; const radius = 0.01 + rand() * 40; const res = [128, 256, 512, 1024][i % 4];
    const c = snapShadowBoundsToTexel(PLANNER, { x: bx, y: by, radius }, { resolution: res });
    if (Math.abs(c.x - bx) + radius > c.half + 1e-9) snapLoopOk = false;
    if (Math.abs(c.y - by) + radius > c.half + 1e-9) snapLoopOk = false;
    if (Math.abs(c.x / c.texel - Math.round(c.x / c.texel)) > 1e-6) snapLoopOk = false;
    if (Math.abs(c.texel - 2 * c.half / res) > 1e-12) snapLoopOk = false;
  }
  check('snap: 64 표본 피복·텍셀 정렬·texel=2*half/res', snapLoopOk);
  check('snap: -0 정규화 (x=0은 +0)', Object.is(snapShadowBoundsToTexel(PLANNER, { x: -0, y: -0, radius: 10 }, { resolution: 1024 }).x, 0) && Object.is(snapShadowBoundsToTexel(PLANNER, { x: -0, y: -0, radius: 10 }, { resolution: 1024 }).y, 0));
  const snDefault = snapShadowBoundsToTexel(PLANNER, { x: 1, y: 2, radius: 3 });
  check('snap: config 생략 기본값(near 0.001 · far 1 · resolution 1024)', snDefault.near === 0.001 && snDefault.far === 1 && snDefault.resolution === 1024);
  throwsType(() => snapShadowBoundsToTexel(null, { x: 0, y: 0, radius: 1 }), TypeError, 'snap: planner null → TypeError');
  throwsType(() => snapShadowBoundsToTexel(PLANNER, {}, {}), TypeError, 'snap: bounds 빈 객체 → TypeError');
  throwsType(() => snapShadowBoundsToTexel(PLANNER, { x: 0, y: 0, radius: 1, extra: 1 }), TypeError, 'snap: bounds 알 수 없는 키 → TypeError');
  throwsType(() => snapShadowBoundsToTexel(PLANNER, { x: 0, y: 0, radius: 0 }), RangeError, 'snap: radius 0 → RangeError');
  throwsType(() => snapShadowBoundsToTexel(PLANNER, { x: 0, y: 0, radius: 1 }, { bogus: 1 }), TypeError, 'snap: config 알 수 없는 키 → TypeError');
  throwsType(() => snapShadowBoundsToTexel(PLANNER, { x: 0, y: 0, radius: 1 }, { resolution: 4 }), RangeError, 'snap: resolution 4 → RangeError');
}

/* ════════════════════ 3. ① CSM 어댑터 — 생성자 검증 · 기본 라이트 3단 ════════════════════ */
throwsType(() => createAstraCsmShadowAdapter(null, PLANNER), TypeError, 'csm: THREE null → TypeError');
throwsType(() => createAstraCsmShadowAdapter({}, PLANNER), TypeError, 'csm: THREE 빈 객체 → TypeError');
throwsType(() => createAstraCsmShadowAdapter({ Vector3: THREE.Vector3, Group: THREE.Group, DirectionalLight: THREE.DirectionalLight }, PLANNER), TypeError, 'csm: THREE.Object3D 없음 → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, null), TypeError, 'csm: planner null → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, {}), TypeError, 'csm: 불완전 planner → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { bogus: 1 }), TypeError, 'csm: 알 수 없는 옵션 → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { name: '' }), TypeError, 'csm: 빈 name → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { cascades: 0 }), RangeError, 'csm: cascades 0 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { cascades: 5 }), RangeError, 'csm: cascades 5 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { cascades: 2.5 }), TypeError, 'csm: 소수 cascades → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { near: 0.0001 }), RangeError, 'csm: near 0.0001 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { near: 10, far: 5 }), RangeError, 'csm: far <= near → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { lambda: 1.5 }), RangeError, 'csm: lambda 1.5 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { resolution: 8 }), RangeError, 'csm: resolution 8 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { cascadeResolutions: [1024, 512] }), TypeError, 'csm: cascadeResolutions 길이 불일치 → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { cascadeResolutions: [1024, 512, 4] }), RangeError, 'csm: cascadeResolutions 값 범위 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { lightDirection: [0, 0, 0] }), RangeError, 'csm: lightDirection 0 벡터 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { lightDirection: [1, 2] }), TypeError, 'csm: lightDirection 비배열 → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { lightDirection: [1, NaN, 0] }), TypeError, 'csm: lightDirection NaN → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { color: 1.5 }), TypeError, 'csm: 소수 color → TypeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { color: 0x1000000 }), RangeError, 'csm: color 범위 초과 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { intensity: -1 }), RangeError, 'csm: intensity -1 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { shadowBias: 2 }), RangeError, 'csm: shadowBias 2 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { shadowNormalBias: -1 }), RangeError, 'csm: shadowNormalBias -1 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { shadowRadius: 65 }), RangeError, 'csm: shadowRadius 65 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { depthMargin: 0 }), RangeError, 'csm: depthMargin 0 → RangeError');
throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { boundsMargin: -1 }), RangeError, 'csm: boundsMargin -1 → RangeError');
{
  const ad = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'csm_defaults' });
  check('csm kind/name/disposed/frames · activated false', ad.kind === 'astra_csm_shadow_adapter' && ad.name === 'csm_defaults' && ad.disposed === false && ad.frames === 0 && ad.activated === false);
  check('csm 기본 라이트 3개 · DirectionalLight · 기본 active 모드(라이트 0만 밝기·castShadow) · group 이름', ad.lights.length === 3 && ad.lights.every((l) => l.isDirectionalLight === true)
    && ad.lights[0].intensity === 1 && ad.lights[1].intensity === 0 && ad.lights[2].intensity === 0
    && ad.lights[0].castShadow === true && ad.lights[1].castShadow === false && ad.lights[2].castShadow === false
    && ad.cascadeLightMode === 'active' && ad.activeCascade === 0
    && ad.group && ad.group.name === 'csm_defaults:csm' && ad.group.children.length === 6);
  check('csm 해상도 3단 [1024,512,256] · mapSize 반영', ad.lights[0].shadow.mapSize.x === 1024 && ad.lights[1].shadow.mapSize.x === 512 && ad.lights[2].shadow.mapSize.x === 256
    && ad.lights.every((l) => l.shadow.mapSize.x === l.shadow.mapSize.y));
  check('csm 그림자 설정 기본값(bias -0.0005 · normalBias 0.02 · radius 2)', ad.lights.every((l) => l.shadow.bias === -0.0005 && l.shadow.normalBias === 0.02 && l.shadow.radius === 2));
  check('csm 라이트 이름 · target 이 group 자식', ad.lights[0].name === 'csm_defaults:cascade0' && ad.lights[2].name === 'csm_defaults:cascade2'
    && ad.lights.every((l) => l.target && l.target.parent === ad.group));
  const ins = ad.inspect();
  check('csm inspect: config·lights·lastReport null·stats', ins.kind === 'astra_csm_shadow_adapter' && ins.name === 'csm_defaults' && ins.config.cascades === 3 && ins.config.near === 0.5 && ins.config.far === 60
    && ins.config.cascadeResolutions.join() === '1024,512,256' && ins.lights.length === 3 && ins.lastReport === null && ins.stats.frames === 0 && Object.isFrozen(ins));
  ad.dispose();
  const mob = createAstraCsmShadowAdapter(THREE, PLANNER, { ...CSM_RESOLUTION_PRESETS.mobile, name: 'csm_mobile' });
  check('csm 프리셋 mobile spread → [512,256,128]', mob.inspect().config.cascadeResolutions.join() === '512,256,128' && mob.lights.map((l) => l.shadow.mapSize.x).join() === '512,256,128');
  mob.dispose();
  const one = createAstraCsmShadowAdapter(THREE, PLANNER, { cascades: 1, resolution: 256, name: 'csm_one' });
  check('csm cascades 1 → 라이트 1 · 해상도 [256]', one.lights.length === 1 && one.inspect().config.cascadeResolutions.join() === '256');
  one.dispose();
  const four = createAstraCsmShadowAdapter(THREE, PLANNER, { cascades: 4, resolution: 512, name: 'csm_four' });
  check('csm cascades 4 → 해상도 [512,256,128,64]', four.inspect().config.cascadeResolutions.join() === '512,256,128,64');
  four.dispose();
}

/* ════════════════════ 4. ① CSM update — PerspectiveCamera 3단 캐스케이드 · 라이트 배치 ════════════════════ */
{
  const ad = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'csm_persp' });
  const cam = makeCamera(0, 12, 14, 0, 0, 0);
  throwsType(() => ad.update(null), TypeError, 'update: camera null → TypeError');
  throwsType(() => ad.update({}), TypeError, 'update: 빈 camera → TypeError');
  throwsType(() => ad.update({ matrixWorld: { elements: new Array(16).fill(0) } }), RangeError, 'update: 축퇴 행렬 camera → RangeError');
  throwsType(() => ad.update({ matrixWorld: { elements: new Array(16).fill(0).map((_, i) => (i === 0 || i === 5 || i === 10 || i === 15 ? 1 : 0)) } }), TypeError, 'update: 형식 미지원 camera(fov/ortho 없음) → TypeError');
  const rep = ad.update(cam);
  check('update: frame 1 · cascadeCount 3 · splits 4점 · resolutions 1024/512/256', rep.frame === 1 && rep.cascadeCount === 3 && rep.splits.length === 4 && rep.resolutions.join() === '1024,512,256');
  check('update: splits 가 computeCascadeSplits(코어) 와 일치', JSON.stringify(rep.splits) === JSON.stringify(computeCascadeSplits(PLANNER, { near: 0.5, far: 60, count: 3, lambda: 0.65, resolution: 1024 })));
  check('update: 캐스케이드 구간 [0.5,s1] · [s1,s2] · [s2,60] 연속', rep.cascades[0].near === rep.splits[0] && rep.cascades[0].far === rep.splits[1]
    && rep.cascades[1].near === rep.splits[1] && rep.cascades[1].far === rep.splits[2]
    && rep.cascades[2].near === rep.splits[2] && rep.cascades[2].far === 60 && rep.cascades[2].far === rep.splits[3]);
  check('update: 원거리로 갈수록 half 증가 · texel 증가 · 해상도 감소', rep.cascades[0].half < rep.cascades[1].half && rep.cascades[1].half < rep.cascades[2].half
    && rep.cascades[0].texel < rep.cascades[2].texel && rep.cascades[0].resolution > rep.cascades[1].resolution && rep.cascades[1].resolution > rep.cascades[2].resolution);
  check('update: 3 캐스케이드 모두 스냅 좌표·half·texel·요청 경계 보유', rep.cascades.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.half) && c.half > 0
    && Number.isFinite(c.texel) && c.texel > 0 && c.requested && c.requested.radius > 0 && c.snapDelta && c.shadowCamera && c.lightPosition));
  check('update: texel 정수배 · half >= radius*res/(res-2) · texel=2*half/res (3캐스케이드)',
    rep.cascades.every((c) => Math.abs(c.x / c.texel - Math.round(c.x / c.texel)) < 1e-6 && Math.abs(c.y / c.texel - Math.round(c.y / c.texel)) < 1e-6
      && c.half >= c.requested.radius * c.resolution / (c.resolution - 2) - 1e-4 && Math.abs(c.texel - 2 * c.half / c.resolution) < 1e-12));
  check('update: report·cascades·basis·splits·lightPosition 동결', Object.isFrozen(rep) && Object.isFrozen(rep.cascades) && Object.isFrozen(rep.cascades[0]) && Object.isFrozen(rep.cascades[0].shadowCamera)
    && Object.isFrozen(rep.basis) && Object.isFrozen(rep.basis.right) && Object.isFrozen(rep.splits) && Object.isFrozen(rep.cascades[0].lightPosition));
  // 실제 DirectionalLight / 그림자 카메라에 반영됐는지
  let lightsMatch = true;
  for (let i = 0; i < 3; i += 1) {
    const c = rep.cascades[i]; const l = ad.lights[i]; const sc = l.shadow.camera;
    if (l.name !== c.lightName || l.shadow.mapSize.x !== c.resolution) lightsMatch = false;
    if (!near(l.position.x, c.lightPosition[0], 1e-5) || !near(l.position.y, c.lightPosition[1], 1e-5) || !near(l.position.z, c.lightPosition[2], 1e-5)) lightsMatch = false;
    if (sc.left !== -c.half || sc.right !== c.half || sc.top !== c.half || sc.bottom !== -c.half) lightsMatch = false;
    if (sc.near !== 0.01 || !near(sc.far, c.shadowCamera.far, 1e-5)) lightsMatch = false;
    // target = light + forward
    if (!near(l.target.position.x - l.position.x, rep.basis.forward[0], 1e-5) || !near(l.target.position.y - l.position.y, rep.basis.forward[1], 1e-5)
      || !near(l.target.position.z - l.position.z, rep.basis.forward[2], 1e-5)) lightsMatch = false;
    // 라이트 위치의 라이트 공간 좌표 = (스냅 x, 스냅 y)
    const lx = l.position.x * rep.basis.right[0] + l.position.y * rep.basis.right[1] + l.position.z * rep.basis.right[2];
    const ly = l.position.x * rep.basis.up[0] + l.position.y * rep.basis.up[1] + l.position.z * rep.basis.up[2];
    if (!near(lx, c.x, 1e-4) || !near(ly, c.y, 1e-4)) lightsMatch = false;
  }
  check('update: DirectionalLight·그림자 카메라에 스냅 결과 반영(좌우/상하 ±half · near/far · target=light+forward · 라이트 공간 좌표=(x,y))', lightsMatch);
  check('update: basis 직교 정규화(right×up=forward)', near(dot3(rep.basis.right, rep.basis.up), 0, 1e-9) && near(dot3(rep.basis.right, rep.basis.forward), 0, 1e-9)
    && near(dot3(rep.basis.up, rep.basis.forward), 0, 1e-9) && near(Math.hypot(...rep.basis.right), 1, 1e-9) && near(Math.hypot(...rep.basis.forward), 1, 1e-9));
  checkLightCoverage(cam, rep, 'persp');
  // 그림자 카메라 투영이 실제 라이트 시점에서 절두체 모서리를 포함하는지(라이트 뷰 공간 직접 확인)
  // -> updateMatrices 로 shadow.matrix 생성 후, 절두체 모서리가 NDC [-1,1] 안에 있는지 검사
  let shadowMatrixOk = true;
  for (let i = 0; i < 3; i += 1) {
    const l = ad.lights[i];
    l.shadow.updateMatrices(l);
    const c = rep.cascades[i];
    const pts = frustumCorners(cam, c.near, c.far);
    for (const p of pts) {
      const e = l.shadow.matrix.elements;
      const w = e[3] * p[0] + e[7] * p[1] + e[11] * p[2] + e[15];
      const nx = (e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12]) / w;
      const ny = (e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]) / w;
      const nz = (e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]) / w;
      if (nx < -1.0005 || nx > 1.0005 || ny < -1.0005 || ny > 1.0005 || nz < -1.0005 || nz > 1.0005) shadowMatrixOk = false;
    }
  }
  check('update: Three.js shadow.matrix 로 투영한 절두체 8모서리가 3 캐스케이드 NDC [-1,1] 안(실제 그림자 맵 착착)', shadowMatrixOk);
  check('stats: frames 1 · lights 3 · cascades 3 · attached false', ad.stats().frames === 1 && ad.stats().lights === 3 && ad.stats().cascades === 3 && ad.stats().attached === false);
  // 두 번째 update → frame 2, 결과 결정론
  const rep2 = ad.update(cam);
  check('update 재호출(frame 2) 결정론 — 같은 카메라 → 같은 스냅·라이트', rep2.frame === 2 && JSON.stringify(rep2.cascades) === JSON.stringify(rep.cascades));
  ad.dispose();
}

/* ════════════════════ 5. ① 텍셀 스냅 그림자 안정화 — 카메라 미세 이동에도 텍셀 격자 고정 ════════════════════ */
{
  const ad = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'csm_snap' });
  const cam = makeCamera(0, 12, 14, 0, 0, 0);
  const repA = ad.update(cam);
  const axes = camAxes(cam);
  // 카메라 미세 평행 이동(회전 없음) — 라이트 공간 이동량이 가장 작은 캐스케이드0 텍셀의 0.2배가 되도록 delta 계산
  const b = repA.basis;
  const dxL = dot3(axes.right, b.right);
  const dyL = dot3(axes.right, b.up);
  const unitShift = Math.max(Math.abs(dxL), Math.abs(dyL), 1e-9);
  const delta = 0.2 * repA.cascades[0].texel / unitShift;
  const cam2 = makeCamera(axes.pos[0] + axes.right[0] * delta, axes.pos[1] + axes.right[1] * delta, axes.pos[2] + axes.right[2] * delta, 0, 0, 0);
  // 같은 방향(회전 없음) 유지: 위치만 이동 후 쿼터니언 복사
  cam2.quaternion.copy(cam.quaternion); cam2.updateMatrixWorld(true);
  const repB = ad.update(cam2);
  check('미세 이동: 카메라 위치가 실제로 움직였다(requested.x 변화)', Math.abs(repB.cascades[0].requested.x - repA.cascades[0].requested.x) > 1e-9
    || Math.abs(repB.cascades[0].requested.y - repA.cascades[0].requested.y) > 1e-9);
  let snapStable = true, naiveWouldShift = true, lightSpacePosStable = true, halfStable = true;
  for (let i = 0; i < 3; i += 1) {
    const a = repA.cascades[i], bb = repB.cascades[i];
    // 스냅 후 좌표는 부동소수점 반올림 수준(≤1e-6 texel)만 변한다
    if (Math.abs(bb.x - a.x) > 1e-6 * a.texel || Math.abs(bb.y - a.y) > 1e-6 * a.texel) snapStable = false;
    if (a.texelUnits.x !== bb.texelUnits.x || a.texelUnits.y !== bb.texelUnits.y) snapStable = false;
    // 스냅 전(연속) 좌표는 실제로 이동했다 → 스냅이 없으면 텍셀 격자에 0.01~0.27 texel 만큼 어긋난다
    const reqShift = Math.hypot(bb.requested.x - a.requested.x, bb.requested.y - a.requested.y);
    if (!(reqShift > 0.005 * a.texel)) naiveWouldShift = false;
    // 라이트의 라이트 공간 X/Y 좌표(= 텍셀 격자 기준) 가 고정 — 깊이(forward) 성분만 절두체를 따라 이동
    const lx = bb.lightPosition[0] * b.right[0] + bb.lightPosition[1] * b.right[1] + bb.lightPosition[2] * b.right[2];
    const ly = bb.lightPosition[0] * b.up[0] + bb.lightPosition[1] * b.up[1] + bb.lightPosition[2] * b.up[2];
    if (!near(lx, a.x, 1e-5) || !near(ly, a.y, 1e-5)) lightSpacePosStable = false;
    if (Math.abs(bb.half - a.half) > 1e-9 * Math.max(1, a.half)) halfStable = false;
  }
  check('미세 이동: 텍셀 스냅 x·y·texelUnits 고정(부동소수점 ≤1e-6 texel) — shadow swimming 차단', snapStable);
  check('미세 이동: 비스냅(연속) 라이트 공간 중심은 실제로 이동 — 스냅이 없으면 흔들림', naiveWouldShift && Math.abs(repB.cascades[0].requested.x - repA.cascades[0].requested.x) > 0.1 * repA.cascades[0].texel);
  check('미세 이동: 라이트 공간 X/Y 좌표 = 스냅 (x,y) 고정 · half/texel 동일(부동소수점 여유)', lightSpacePosStable && halfStable);
  // 그림자 행렬: 고정 월드 점의 라이트 공간 XY 투영(NDC x·y)이 두 프레임에서 동일해야 한다(텍셀 격자 고정).
  const invViewProjXY = (light, p) => {
    const e = light.shadow.matrix.elements;
    const w = e[3] * p[0] + e[7] * p[1] + e[11] * p[2] + e[15];
    return [(e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12]) / w, (e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]) / w];
  };
  ad.update(cam);
  for (const l of ad.lights) l.shadow.updateMatrices(l);
  const projA = ad.lights.map((l) => [[0, 0, 0], [1.5, 0, -2], [-2, 1, 1]].map((p) => invViewProjXY(l, p)));
  ad.update(cam2);
  for (const l of ad.lights) l.shadow.updateMatrices(l);
  let ndcDiffTexels = 0;
  for (let i = 0; i < 3; i += 1) {
    const pts = [[0, 0, 0], [1.5, 0, -2], [-2, 1, 1]];
    for (let k = 0; k < pts.length; k += 1) {
      const nb = invViewProjXY(ad.lights[i], pts[k]);
      const na = projA[i][k];
      const texelDiff = Math.max(Math.abs(nb[0] - na[0]), Math.abs(nb[1] - na[1])) * repA.cascades[i].resolution / 2;
      if (texelDiff > ndcDiffTexels) ndcDiffTexels = texelDiff;
    }
  }
  check('미세 이동: 3 캐스케이드 그림자 맵 XY 투영 이동 < 0.001 텍셀(같은 텍셀 격자)', ndcDiffTexels < 0.001);

  // 큰 이동(라이트 공간 X 로 2.3 texel) → 스냅 x 가 정수 텍셀만큼 이동
  ad.update(cam);
  const rep0 = ad.update(cam);
  const base0 = rep0.cascades[0];
  const shiftWorld = 2.3 * base0.texel;
  const camBig = makeCamera(axes.pos[0] + b.right[0] * shiftWorld, axes.pos[1] + b.right[1] * shiftWorld, axes.pos[2] + b.right[2] * shiftWorld, 0, 0, 0);
  camBig.quaternion.copy(cam.quaternion); camBig.updateMatrixWorld(true);
  const repBig = ad.update(camBig);
  const c0 = repBig.cascades[0];
  const texelStep = Math.round((c0.x - base0.x) / base0.texel);
  check('큰 이동(라이트 X 2.3 texel): 스냅 x 가 정수 텍셀(2 또는 3)만큼 이동 · 텍셀 격자 유지', (texelStep === 2 || texelStep === 3)
    && near(c0.x - base0.x, texelStep * base0.texel, 1e-4) && Math.abs(c0.texelUnits.x - base0.texelUnits.x - texelStep) <= 1);
  checkLightCoverage(camBig, repBig, 'bigMove');
  ad.dispose();
}

/* ════════════════════ 6. ① 카메라 변형 · 방향/그림자 설정 · attach/detach · dispose ════════════════════ */
{
  const ad = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'csm_variants', boundsMargin: 0.5, depthMargin: 3 });
  // OrthographicCamera
  const ortho = new THREE.OrthographicCamera(-6, 6, 5, -5, 0.1, 200);
  ortho.position.set(3, 11, 12); ortho.lookAt(0, 0, 0); ortho.updateMatrixWorld(true);
  const ro = ad.update(ortho);
  check('ortho camera: update 성공 · cascade 3 · coverage', ro.cascadeCount === 3 && ro.frame === 1);
  checkLightCoverage(ortho, ro, 'ortho');
  // 카메라 회전
  const cam = makeCamera(0, 12, 14, 0, 0, 0);
  ad.update(cam);
  const camRot = makeCamera(0, 12, 14, 0, 0, 0);
  camRot.rotateY(0.08); camRot.updateMatrixWorld(true);
  const rr1 = ad.update(cam); const rr2 = ad.update(camRot);
  check('카메라 회전: 캐스케이드 half/스냅 변경 · coverage 유지', rr1.cascades[0].half !== rr2.cascades[0].half || rr1.cascades[0].requested.y !== rr2.cascades[0].requested.y);
  checkLightCoverage(camRot, rr2, 'rotated');
  // boundsMargin·depthMargin 반영
  check('boundsMargin 0.5 · depthMargin 3 반영(요청 radius ≥ 0.5 · shadow far 여유)', rr2.cascades.every((c) => c.requested.radius > 0.5)
    && rr2.cascades.every((c) => near(c.shadowCamera.far, c.depthRange + 6, 1e-5)));

  // setLightDirection — 수직 하향 → basis (right (1,0,0) · up (0,0,1) · forward (0,-1,0))
  const bv = ad.setLightDirection([0, -1, 0]);
  check('setLightDirection 수직 하향: 정규화 basis (right 1,0,0 · up 0,0,1 · forward 0,-1,0)', bv.forward.join() === '0,-1,0' && bv.right.join() === '1,0,0' && bv.up.join() === '0,0,1' && Object.isFrozen(bv));
  const rv = ad.update(cam);
  check('수직 하향 update: 3 캐스케이드 정상 · coverage', rv.cascadeCount === 3 && rv.basis.forward.join() === '0,-1,0');
  checkLightCoverage(cam, rv, 'verticalLight');
  const diag = ad.setLightDirection([0.3, -0.8, 0.5]);
  check('setLightDirection 대각: 단위벡터 정규화', near(Math.hypot(...diag.forward), 1, 1e-9) && diag.forward[1] < 0);
  throwsType(() => ad.setLightDirection([0, 0, 0]), RangeError, 'setLightDirection: 0 벡터 → RangeError');
  throwsType(() => ad.setLightDirection('down'), TypeError, 'setLightDirection: 비배열 → TypeError');
  ad.setLightDirection(undefined); // 기본 방향 복원
  // setShadowSettings
  const ss = ad.setShadowSettings({ bias: -0.001, normalBias: 0.04, radius: 3 });
  check('setShadowSettings: 3 라이트 반영 · 반환 스냅샷', ss.bias === -0.001 && ss.normalBias === 0.04 && ss.radius === 3
    && ad.lights.every((l) => l.shadow.bias === -0.001 && l.shadow.normalBias === 0.04 && l.shadow.radius === 3));
  throwsType(() => ad.setShadowSettings({ bogus: 1 }), TypeError, 'setShadowSettings: 알 수 없는 키 → TypeError');
  throwsType(() => ad.setShadowSettings({ bias: 5 }), RangeError, 'setShadowSettings: bias 범위 → RangeError');
  throwsType(() => ad.setShadowSettings(null), TypeError, 'setShadowSettings: null → TypeError');
  // attach / detach
  const scene = new THREE.Scene();
  ad.update(cam);
  ad.attachTo(scene);
  check('attachTo: group 이 scene 자식 · activated true', ad.group.parent === scene && ad.activated === true && scene.children.includes(ad.group));
  ad.attachTo(scene); // 중복 attach 허용(먼저 detach)
  check('attachTo 중복 호출에도 scene 자식 1개', scene.children.filter((c) => c === ad.group).length === 1);
  ad.detach();
  check('detach: group 분리 · activated false', ad.group.parent === null && ad.activated === false && !scene.children.includes(ad.group));
  throwsType(() => ad.attachTo(null), TypeError, 'attachTo: null → TypeError');
  throwsType(() => ad.attachTo({}), TypeError, 'attachTo: add 없는 객체 → TypeError');
  // dispose
  ad.attachTo(scene);
  const rep = ad.dispose();
  check('dispose 보고: lightsCleared 3 · frames 누적 · 멱등 · group 분리', rep.disposed === true && rep.kind === 'astra_csm_shadow_adapter' && rep.lightsCleared === 3 && rep.frames >= 6 && rep.errors === 0
    && ad.dispose() === rep && ad.disposed === true && ad.group.parent === null && ad.lights.length === 0 && ad.group.children.length === 0);
  check('dispose 후 update/setLightDirection/setShadowSettings/attachTo/setActiveCascade/setCascadeLightMode 모두 DISPOSED_RESULT 반환(예외 아님)', ad.update(cam) === DISPOSED_RESULT
    && ad.setLightDirection([0, -1, 0]) === DISPOSED_RESULT && ad.setShadowSettings({ bias: -0.0005 }) === DISPOSED_RESULT
    && ad.attachTo(scene) === DISPOSED_RESULT && ad.setActiveCascade(1) === DISPOSED_RESULT && ad.setCascadeLightMode('split') === DISPOSED_RESULT);
}

/* ════════════════════ 6-b. ① CSM 라이트 밝기 합산 · 모바일 섀도 상한 (MUSE #7936312505 · DOT #7936529041) ════════════════════ */
{
  // 기본 active: 활성 캐스케이드 1개만 intensity(나머지 0) · castShadow 1개 → 단일 태양과 같은 노출 · 섀도 패스 1
  const ad = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'csm_mode_active', intensity: 1.5 });
  const cam = makeCamera(0, 12, 14, 0, 0, 0);
  check('6-b: active 초기 합계 = intensity(1.5) · 라이트별 [1.5,0,0] · castShadow [true,false,false]', ad.lights.reduce((s, l) => s + l.intensity, 0) === 1.5 && ad.lights.map((l) => l.intensity).join() === '1.5,0,0' && ad.lights.map((l) => l.castShadow).join() === 'true,false,false');
  const rep = ad.update(cam);
  check('6-b: update 보고 lightIntensities·shadowCasting·totalLightIntensity·cascadeLightMode·activeCascade', rep.cascadeLightMode === 'active' && rep.activeCascade === 0 && rep.lightIntensities.join() === '1.5,0,0' && rep.shadowCasting.join() === 'true,false,false' && rep.totalLightIntensity === 1.5);
  const s1 = ad.setActiveCascade(1);
  check('6-b: setActiveCascade(1) → [0,1.5,0] · castShadow [false,true,false] · 합계 유지', s1.ok === true && s1.activeCascade === 1 && s1.intensities.join() === '0,1.5,0' && ad.lights.map((l) => l.castShadow).join() === 'false,true,false' && ad.lights.reduce((s, l) => s + l.intensity, 0) === 1.5);
  const focus2 = (rep.splits[2] + rep.splits[3]) / 2;
  const repFocus = ad.update(cam, { focusDepth: focus2 });
  check('6-b: update(camera,{focusDepth}) → 해당 깊이 캐스케이드 활성(2) · sum = intensity', repFocus.activeCascade === 2 && repFocus.lightIntensities.join() === '0,0,1.5' && repFocus.totalLightIntensity === 1.5 && ad.lights[2].castShadow === true && ad.lights[0].castShadow === false);
  const focus0 = (rep.splits[0] + rep.splits[1]) / 2;
  const repFocus0 = ad.update(cam, { focusDepth: focus0 });
  check('6-b: focusDepth 근거리 → 캐스케이드 0 · [1.5,0,0]', repFocus0.activeCascade === 0 && repFocus0.lightIntensities.join() === '1.5,0,0');
  const mSplit = ad.setCascadeLightMode('split');
  check('6-b: split → 각 0.5(합 1.5 = intensity · 3배 밝기 아님) · 전 캐스케이드 castShadow', mSplit.ok === true && mSplit.intensities.join() === '0.5,0.5,0.5' && ad.lights.every((l) => l.castShadow === true) && ad.lights.reduce((s, l) => s + l.intensity, 0) === 1.5);
  const mFull = ad.setCascadeLightMode('full');
  check('6-b: full(깊이별 셰이더 선택 호스트 전용) → 각 1.5 · 전 castShadow', mFull.intensities.join() === '1.5,1.5,1.5' && ad.lights.reduce((s, l) => s + l.intensity, 0) === 4.5 && ad.lights.every((l) => l.castShadow === true));
  throwsType(() => ad.setCascadeLightMode('bogus'), TypeError, '6-b: setCascadeLightMode 알 수 없는 모드 → TypeError');
  throwsType(() => ad.setActiveCascade(3), RangeError, '6-b: setActiveCascade 범위 초과 → RangeError');
  throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { cascadeLightMode: 'x' }), TypeError, '6-b: 옵션 cascadeLightMode 잘못 → TypeError');
  throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { activeCascade: 3 }), RangeError, '6-b: 옵션 activeCascade 범위 초과 → RangeError');
  throwsType(() => createAstraCsmShadowAdapter(THREE, PLANNER, { mobile: 'yes' }), TypeError, '6-b: 옵션 mobile 비boolean → TypeError');
  throwsType(() => ad.update(cam, { bogus: 1 }), TypeError, '6-b: update 알 수 없는 옵션 → TypeError');
  ad.dispose();

  // 모바일 상한 2048 — mobile:true 로 8192 요청해도 2048 로 상한 · 데스크톱 8192 허용
  const mob = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'csm_mobile_cap', mobile: true, resolution: 8192 });
  check('6-b: mobile:true resolution 8192 → 2048 상한 · cascade [2048,1024,512]', mob.inspect().config.mobile === true && mob.inspect().config.resolution === 2048 && mob.inspect().config.cascadeResolutions.join() === '2048,1024,512' && mob.lights[0].shadow.mapSize.x === 2048);
  const mob2 = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'csm_mobile_cap2', mobile: true, cascadeResolutions: [4096, 2048, 1024] });
  check('6-b: mobile:true 명시 cascadeResolutions 도 2048 상한', mob2.inspect().config.cascadeResolutions.join() === '2048,2048,1024');
  const desk = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'csm_desk_high', resolution: 8192 });
  check('6-b: 데스크톱 해상도 8192 허용', desk.inspect().config.cascadeResolutions.join() === '8192,4096,2048');
  mob.dispose(); mob2.dispose(); desk.dispose();
}

/* ════════════════════ 7. ② 스트림 어댑터 — 생성자 검증 · 네임스페이스/인스턴스 모드 ════════════════════ */
{
  const mkClock = () => { let t = 0; return { now: () => t, add: (d) => { t += d; } }; };
  throwsType(() => createAstraResourceStreamAdapter(null, RECOVERY, PROFILER), TypeError, 'stream: streamCoord null → TypeError');
  throwsType(() => createAstraResourceStreamAdapter({}, RECOVERY, PROFILER), TypeError, 'stream: 불완전 streamCoord → TypeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, null, PROFILER), TypeError, 'stream: recoveryCore null → TypeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, {}, PROFILER), TypeError, 'stream: 불완전 recoveryCore → TypeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, null), TypeError, 'stream: profiler null → TypeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, {}), TypeError, 'stream: 불완전 profiler → TypeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { bogus: 1 }), TypeError, 'stream: 알 수 없는 옵션 → TypeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { name: '' }), TypeError, 'stream: 빈 name → TypeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { concurrency: 0 }), RangeError, 'stream: concurrency 0 → RangeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { concurrency: 65 }), RangeError, 'stream: concurrency 65 → RangeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { maxPending: 0 }), RangeError, 'stream: maxPending 0 → RangeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { recoveryThreshold: 0 }), RangeError, 'stream: recoveryThreshold 0 → RangeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { recoveryCooldownMs: -1 }), RangeError, 'stream: recoveryCooldownMs -1 → RangeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { profilerCapacity: 0 }), RangeError, 'stream: profilerCapacity 0 → RangeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { frameBudgetMs: 0 }), RangeError, 'stream: frameBudgetMs 0 → RangeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { maxProfilerLabels: 0 }), RangeError, 'stream: maxProfilerLabels 0 → RangeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { clock: 5 }), TypeError, 'stream: clock 비함수 → TypeError');
  throwsType(() => createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { frameLabel: '' }), TypeError, 'stream: 빈 frameLabel → TypeError');

  const ck = mkClock();
  const ns = createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { name: 'stream_ns', clock: ck.now, concurrency: 2, maxPending: 16, recoveryThreshold: 2, recoveryCooldownMs: 10, profilerCapacity: 8, frameBudgetMs: 10 });
  check('stream ns: kind/name/disposed · modes 전부 namespace', ns.kind === 'astra_resource_stream_adapter' && ns.name === 'stream_ns' && ns.disposed === false
    && ns.inspect().modes.coordinator === 'namespace' && ns.inspect().modes.recovery === 'namespace' && ns.inspect().modes.profiler === 'namespace');
  check('stream ns: inspect config · coordinator snapshot(owned) · stats 초기값', ns.inspect().config.concurrency === 2 && ns.inspect().config.maxPending === 16
    && ns.inspect().config.recoveryThreshold === 2 && ns.inspect().config.recoveryCooldownMs === 10 && ns.inspect().config.hasClock === true
    && ns.inspect().coordinator.closed === false && ns.stats().coordinators.owned === true && ns.stats().requests === 0 && ns.stats().resources === 0);

  // 인스턴스 모드: 호주가 만든 코디네이터/브레이커/프로파일러를 그대로 감싼다
  let t2 = 0;
  const table = { 'glb:hero': { tag: 'hero' }, 'tex:floor': { tag: 'floor' } };
  const coord = STREAM.createStreamCoordinator({ concurrency: 2, maxPending: 8, load: (k) => Promise.resolve(table[k]), dispose: () => {} });
  const rec = RECOVERY.createRecovery({ threshold: 2, cooldownMs: 10, clock: () => t2 });
  const prof = PROFILER.createProfiler({ capacity: 8, budgetMs: 10, clock: () => t2 });
  const ist = createAstraResourceStreamAdapter(coord, rec, prof, { name: 'stream_inst', clock: () => t2 });
  check('stream inst: modes 전부 instance', ist.inspect().modes.coordinator === 'instance' && ist.inspect().modes.recovery === 'instance' && ist.inspect().modes.profiler === 'instance');
  ist.register('glb:hero', { kind: 'glb' });
  ist.register('tex:floor', { kind: 'texture' });
  const iv = await ist.request('glb:hero');
  check('stream inst: 인스턴스 코디네이터로 로드 · 값 일치', iv === table['glb:hero'] && ist.stats().resolved === 1 && ist.inspect().resources.find((r) => r.key === 'glb:hero').loaded === true);
  throwsType(() => ist.register('tex:floor', { kind: 'texture' }), Error, 'stream inst: 중복 register → Error');
  ist.dispose();
  check('stream inst dispose: 코디네이터 close', ist.disposed === true && coord.snapshot().closed === true);
  ns.dispose();
}

/* ════════════════════ 8. ② register · request 검증 ════════════════════ */
{
  const ck = { t: 0 };
  const ad = createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { name: 'stream_reg', clock: () => ck.t, concurrency: 1, maxPending: 4, profilerCapacity: 8 });
  throwsType(() => ad.register('', { kind: 'glb', loader: () => 1 }), TypeError, 'register: 빈 key → TypeError');
  throwsType(() => ad.register('x'.repeat(257), { kind: 'glb', loader: () => 1 }), TypeError, 'register: key 257자 → TypeError');
  throwsType(() => ad.register('a', null), TypeError, 'register: spec null → TypeError');
  throwsType(() => ad.register('a', { kind: 'nope', loader: () => 1 }), TypeError, 'register: 알 수 없는 kind → TypeError');
  throwsType(() => ad.register('a', { kind: 'glb' }), TypeError, 'register: 네임스페이스 모드 loader 없음 → TypeError');
  throwsType(() => ad.register('a', { kind: 'glb', loader: 5 }), TypeError, 'register: loader 비함수 → TypeError');
  throwsType(() => ad.register('a', { kind: 'glb', loader: () => 1, disposer: 5 }), TypeError, 'register: disposer 비함수 → TypeError');
  throwsType(() => ad.register('a', { kind: 'glb', loader: () => 1, priority: NaN }), TypeError, 'register: priority NaN → TypeError');
  throwsType(() => ad.register('a', { kind: 'glb', loader: () => 1, isolation: 'x'.repeat(65) }), TypeError, 'register: isolation 65자 → TypeError');
  throwsType(() => ad.register('a', { kind: 'glb', loader: () => 1, meta: 5 }), TypeError, 'register: meta 비객체 → TypeError');
  throwsType(() => ad.register('a', { kind: 'glb', loader: () => 1, bogus: 1 }), TypeError, 'register: 알 수 없는 스펙 키 → TypeError');
  const h = ad.register('glb:knight', { kind: 'glb', loader: () => Promise.resolve({ tag: 'knight' }), priority: 2, meta: { size: '8MB' } });
  check('register 핸들: kind·key·resourceKind·isolation(kind 기본)·priority·meta 동결', h.kind === 'astra_stream_resource' && h.key === 'glb:knight' && h.resourceKind === 'glb' && h.isolation === 'glb'
    && h.priority === 2 && h.meta.size === '8MB' && Object.isFrozen(h) && Object.isFrozen(h.meta));
  throwsType(() => ad.register('glb:knight', { kind: 'glb', loader: () => 1 }), Error, 'register: 중복 key → Error');
  throwsType(() => ad.request('glb:nope'), TypeError, 'request: 미등록 key → TypeError');
  throwsType(() => ad.request('glb:knight', { bogus: 1 }), TypeError, 'request: 알 수 없는 옵션 → TypeError');
  throwsType(() => ad.request('glb:knight', { priority: NaN }), TypeError, 'request: priority NaN → TypeError');
  const v = await ad.request('glb:knight');
  check('request: 값 반환 · loaded true · stats resolved 1', v.tag === 'knight' && h.loaded === true && ad.stats().resolved === 1 && ad.stats().requests === 1 && ad.stats().peakInflight === 1);
  check('load 편의: 신규 등록+요청', (await ad.load('tex:moss', { kind: 'texture', loader: () => Promise.resolve({ tag: 'moss' }) })).tag === 'moss');
  check('load 편의: 기존 키는 spec 없이 요청', (await ad.load('glb:knight')).tag === 'knight');
  check('unregister: true → 재호출 false', ad.unregister('tex:moss') === true && ad.unregister('tex:moss') === false);
  throwsType(() => ad.request('tex:moss'), TypeError, 'unregister 후 request → TypeError');
  ad.dispose();
}

/* ════════════════════ 9. ② 동시성 · 우선순위 · 같은 키 중복 · 취소 · disposer (네임스페이스 모드) ════════════════════ */
{
  const ck = { t: 0 };
  const gates = new Map();
  const order = [];
  const disposed = [];
  const ad = createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, {
    name: 'stream_flow', clock: () => ck.t, concurrency: 1, maxPending: 4,
    recoveryThreshold: 3, recoveryCooldownMs: 10, profilerCapacity: 16, frameBudgetMs: 10,
  });
  const mk = (key) => () => { order.push(key); return new Promise((res, rej) => gates.set(key, { res, rej })); };
  ad.register('glb:a', { kind: 'glb', loader: mk('glb:a'), disposer: (v, k) => disposed.push(k + ':' + v.tag) });
  ad.register('glb:b', { kind: 'glb', loader: mk('glb:b'), disposer: (v, k) => disposed.push(k + ':' + v.tag) });
  ad.register('tex:c', { kind: 'texture', loader: mk('tex:c'), priority: 5, disposer: (v, k) => disposed.push(k + ':' + v.tag) });
  ad.register('tex:d', { kind: 'texture', loader: mk('tex:d'), priority: 1, isolation: 'fx-tex', disposer: (v, k) => disposed.push(k + ':' + v.tag) });

  const pa = ad.request('glb:a');
  const pb = ad.request('glb:b');
  const pc = ad.request('tex:c');
  const pbDup = ad.request('glb:b');
  check('같은 키 중복 요청 → 같은 Promise · requests 4회 · started 3(대기열 포함)', pb === pbDup && ad.stats().requests === 4 && ad.stats().started === 3 && ad.stats().peakInflight === 3);
  const snap1 = ad.inspect().coordinator;
  check('동시성 1: active 1 · pending 3(코어 snapshot — active 포함) · a 실행 · b·c 대기', snap1.active === 1 && snap1.pending === 3);
  await flush();
  check('동시성 1: 첫 실행은 glb:a 뿐', order.join() === 'glb:a');
  gates.get('glb:a').res(1);
  check('glb:a resolve → 값 1', (await pa) === 1);
  await flush();
  check('우선순위 5(tex:c)가 먼저 실행 · order a → c', order.join() === 'glb:a,tex:c');
  // 대기 중 glb:b 취소
  check('대기 중 cancel(glb:b) true → 재호출 false', ad.cancel('glb:b') === true && ad.cancel('glb:b') === false);
  let cancelErr = null;
  try { await pb; } catch (e) { cancelErr = e; }
  check('대기 중 취소: Promise reject(cancelled) · cancelled 1 · 로더 미호출', cancelErr !== null && cancelErr.message === 'cancelled' && ad.stats().cancelled === 1 && !order.includes('glb:b'));
  // 진행 중 tex:c 취소 → 나중에 도착한 값은 disposer 로 해제
  check('진행 중 cancel(tex:c) true', ad.cancel('tex:c') === true);
  let cancelErr2 = null;
  try { await pc; } catch (e) { cancelErr2 = e; }
  check('진행 중 취소: 즉시 reject(cancelled)', cancelErr2 !== null && cancelErr2.message === 'cancelled');
  gates.get('tex:c').res({ tag: 'moss-c' });
  await flush();
  check('진행 중 취소 후 도착 값 → disposer(value, key) 즉시 호출 · disposedValues 1', disposed.join() === 'tex:c:moss-c' && ad.stats().disposedValues === 1);
  check('그 다음 대기열 glb:b(취소됨) 실행 안 됨 — 대기열 비어 있음', ad.inspect().coordinator.pending === 0 && ad.inspect().coordinator.active === 0);
  // 재요청 가능(취소된 잡은 제거됨) — 우선순위 옵션으로 tex:d 보다 높게
  const pb2 = ad.request('glb:b', { priority: 3 });
  await flush();
  check('취소 후 같은 키 재요청 → 다시 로드 시작(order 에 glb:b)', order[order.length - 1] === 'glb:b' && ad.inspect().coordinator.active === 1);
  ck.t += 25;
  gates.get('glb:b').res(2);
  check('glb:b 재요청 resolve 값 2', (await pb2) === 2);
  check('프로파일러 wait 라벨: glb 25ms·tex 존재', ad.profilerSnapshot().some((s) => s.label === 'stream.wait.glb' && s.max === 25) && ad.profilerSnapshot().some((s) => s.label === 'stream.dispatch.glb'));

  // requestMany — 성공·실패 allSettled
  const many = ad.requestMany(['glb:b', 'tex:c'], {});
  await flush();
  gates.get('glb:b') && gates.get('glb:b').res(3);
  // tex:c 는 이전 취소된 잡이 남아 있지 않으므로 새 로더 호출 → gate 재설정됨
  await flush();
  if (gates.get('tex:c')) gates.get('tex:c').res(4);
  const settled = await many;
  check('requestMany: allSettled 2건 fulfilled', settled.length === 2 && settled.every((r) => r.status === 'fulfilled') && settled[0].value === 3 && settled[1].value === 4);
  throwsType(() => ad.requestMany([], {}), TypeError, 'requestMany: 빈 배열 → TypeError');
  throwsType(() => ad.requestMany('glb:b'), TypeError, 'requestMany: 비배열 → TypeError');

  // cancelAll / cancelIsolation
  const p1 = ad.request('glb:b'); const p2 = ad.request('tex:d');
  await flush();
  p1.catch(() => {}); p2.catch(() => {});
  check('cancelAll: 대기·진행 2건 취소', ad.cancelAll() === 2 && ad.stats().cancelCalls >= 2);
  await flush();
  gates.get('glb:b') && gates.get('glb:b').res({ tag: 'b5' });
  gates.get('tex:d') && gates.get('tex:d').res({ tag: 'd6' });
  await flush();
  check('cancelAll 후 진행 중이던 glb:b 도착 값 disposer 해제(disposedValues 2 · 대기 취소 tex:d 는 로더 미호출)', ad.stats().disposedValues === 2 && disposed[disposed.length - 1] === 'glb:b:b5');
  ad.dispose();
}

/* ════════════════════ 10. ② 서킷 브레이커 격리 · 반열림 · 재열림 · 취소 비집계 ════════════════════ */
{
  const ck = { t: 0 };
  let loaderCalls = { glb: 0, texture: 0 };
  const failGate = new Map();
  const ad = createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, {
    name: 'stream_circuit', clock: () => ck.t, concurrency: 2, maxPending: 16,
    recoveryThreshold: 2, recoveryCooldownMs: 10, profilerCapacity: 16, frameBudgetMs: 10,
  });
  ad.register('glb:bad1', { kind: 'glb', loader: () => { loaderCalls.glb += 1; return Promise.reject(new Error('glb-boom')); } });
  ad.register('glb:bad2', { kind: 'glb', loader: () => { loaderCalls.glb += 1; return Promise.reject(new Error('glb-boom')); } });
  ad.register('glb:good', { kind: 'glb', loader: () => { loaderCalls.glb += 1; return Promise.resolve({ tag: 'good' }); } });
  ad.register('tex:ok', { kind: 'texture', loader: () => { loaderCalls.texture += 1; return Promise.resolve({ tag: 'tex' }); } });
  ad.register('tex:slow', { kind: 'texture', loader: () => { loaderCalls.texture += 1; return new Promise((res) => failGate.set('tex:slow', res)); } });
  ad.register('glb:failslow', { kind: 'glb', loader: () => { loaderCalls.glb += 1; return Promise.reject(new Error('glb-slow-boom')); } });

  // 1차 실패 → failures 1 open false
  let e1 = null; try { await ad.request('glb:bad1'); } catch (e) { e1 = e; }
  check('서킷: 1차 GLB 실패 → failures 1 · open false', e1 !== null && e1.message === 'glb-boom' && ad.circuits().glb.failures === 1 && ad.circuits().glb.open === false && ad.stats().rejected === 1);
  // 2차 실패 → open true
  let e2 = null; try { await ad.request('glb:bad2'); } catch (e) { e2 = e; }
  check('서킷: 2차 GLB 실패 → failures 2 · open true', e2 !== null && ad.circuits().glb.open === true && ad.circuits().glb.failures === 2);
  // GLB 열림 → fast-fail(로더 미호출)
  const callsBefore = loaderCalls.glb;
  let e3 = null; try { await ad.request('glb:good'); } catch (e) { e3 = e; }
  check('서킷 열림: glb:good fast-fail(AstraCircuitOpenError · kind circuit-open · isolation glb) · 로더 미호출', e3 !== null && e3.name === 'AstraCircuitOpenError' && e3.kind === 'circuit-open' && e3.isolation === 'glb'
    && loaderCalls.glb === callsBefore && ad.stats().circuitRejected === 1);
  // 텍스처 격리: glb 가 열려도 texture 그룹은 계속 정상 로드
  const tv = await ad.request('tex:ok');
  check('서킷 격리: glb 열림 중에도 texture 그룹 정상 로드 · texture.open false', tv.tag === 'tex' && ad.circuits().texture.open === false && ad.circuits().texture.failures === 0 && ad.circuits().glb.open === true);
  // 취소는 실패로 세지 않는다(texture 그룹 failures 0 유지)
  const pSlow = ad.request('tex:slow');
  await flush();
  ad.cancel('tex:slow');
  let eCancel = null; try { await pSlow; } catch (e) { eCancel = e; }
  await flush();
  check('서킷: 취소(cancelled)는 실패로 세지 않음 — texture failures 0', eCancel !== null && eCancel.message === 'cancelled' && ad.circuits().texture.failures === 0 && ad.circuits().texture.open === false);
  // cooldown 미경과(5ms < 10ms) → 여전히 열림
  ck.t += 5;
  let eOpen = null; try { await ad.request('glb:good'); } catch (e) { eOpen = e; }
  check('서킷: cooldown 5ms(미경과) → 여전히 fast-fail', eOpen !== null && eOpen.kind === 'circuit-open' && ad.stats().circuitRejected === 2);
  // cooldown 경과(10ms) → 반열림 시도 성공 → 회복(failures 0 · open false)
  ck.t += 5;
  const recovered = await ad.request('glb:good');
  check('서킷: cooldown 경과 후 반열림 시도 성공 → glb 회복(open false · failures 0)', recovered.tag === 'good' && ad.circuits().glb.open === false && ad.circuits().glb.failures === 0);
  // 다시 2회 실패로 열고, cooldown 경과 후 반열림 «시도 실패» → 즉시 재열림
  let eb1 = null; try { await ad.request('glb:bad1'); } catch (e) { eb1 = e; }
  let eb2 = null; try { await ad.request('glb:bad2'); } catch (e) { eb2 = e; }
  check('서킷 재개방: 2회 실패 → open true', eb1 !== null && eb2 !== null && ad.circuits().glb.open === true);
  ck.t += 10;
  let etrial = null; try { await ad.request('glb:failslow'); } catch (e) { etrial = e; }
  check('서킷: 반열림 시도가 실패하면 즉시 다시 연다(open true)', etrial !== null && etrial.message === 'glb-slow-boom' && ad.circuits().glb.open === true);
  // 트라이얼이 아니면(이미 열림) 로더 미호출
  const callsBefore2 = loaderCalls.glb;
  let eOpen2 = null; try { await ad.request('glb:good'); } catch (e) { eOpen2 = e; }
  check('서킷: 재열림 후 fast-fail · 로더 미호출', eOpen2 !== null && eOpen2.kind === 'circuit-open' && loaderCalls.glb === callsBefore2);
  // resetCircuit / resetAllCircuits
  check('resetCircuit(glb) true · 미등록 false · resetAllCircuits >= 1', ad.resetCircuit('glb') === true && ad.resetCircuit('nope') === false && ad.resetAllCircuits() >= 1 && ad.circuits().glb.open === false);
  const final = await ad.request('glb:good');
  check('리셋 후 정상 로드', final.tag === 'good');
  ad.dispose();
}

/* ════════════════════ 11. ② 프레임 프로파일링 예산 · 통계 · dispose ════════════════════ */
{
  const ck = { t: 0 };
  const ad = createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, {
    name: 'stream_prof', clock: () => ck.t, concurrency: 2, maxPending: 4,
    profilerCapacity: 8, frameBudgetMs: 10, maxProfilerLabels: 16,
  });
  // measureFrame: fn 반환값 유지 · 예외 전파 · 샘플 기록
  const r1 = ad.measureFrame(() => { ck.t += 4; return 42; });
  check('measureFrame: 반환값 42 · frame 샘플 4ms', r1 === 42 && ad.frameReport().sample.max === 4 && ad.frameReport().sample.count === 1 && ad.frameReport().budgetMs === 10);
  const orig = new Error('game-fail');
  let caught = null; try { ad.measureFrame(() => { ck.t += 2; throw orig; }); } catch (e) { caught = e; }
  check('measureFrame: fn 예외 그대로 전파 · 시간 기록', caught === orig && ad.frameReport().sample.count === 2);
  for (const ms of [1, 2, 3, 12, 20, 5, 14, 9, 7]) { ck.t += ms; ad.recordFrame(ms); }
  const fr = ad.frameReport();
  check('frameReport: capacity 8 링버퍼 · count 8 · max 20 · overBudget 3(12,20,14)', fr.sample.label === 'frame' && fr.sample.count === 8 && fr.sample.max === 20 && fr.sample.overBudget === 3 && fr.budgetMs === 10);
  check('frameReport: p50/p95/p99 정렬 통계', fr.sample.p50 <= fr.sample.p95 && fr.sample.p95 <= fr.sample.p99 && fr.sample.p99 === 20);
  throwsType(() => ad.measureFrame(null), TypeError, 'measureFrame: null → TypeError');
  throwsType(() => ad.recordFrame(-1), TypeError, 'recordFrame: -1 → TypeError');
  throwsType(() => ad.recordFrame(NaN), TypeError, 'recordFrame: NaN → TypeError');
  // maxLabels 1 인 프로파일러: frame 라벨 선점 → recordFrame 은 기록 실패를 profilerErrors 로 격리
  const tight = PROFILER.createProfiler({ capacity: 4, budgetMs: 10, maxLabels: 1, clock: () => ck.t });
  const ad2 = createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { name: 'stream_tight', profilerCapacity: 4, frameBudgetMs: 10, maxProfilerLabels: 1 });
  ad2.register('glb:x', { kind: 'glb', loader: () => { ck.t += 1; return Promise.resolve({ tag: 'x' }); } });
  // profiler 는 옵션 maxProfilerLabels 로 생성됨 → 먼저 frame 라벨 기록
  ad2.recordFrame(3);
  const xv = await ad2.request('glb:x');
  if (xv) xv.tag = 'x';
  check('프로파일러 라벨 상한: frame 기록 성공 후 dispatch 라벨 초과 → 게임 작업은 정상 완료(진단 격리)', ad2.frameReport().sample.count === 1 && xv.tag === 'x');
  const ad3 = createAstraResourceStreamAdapter(STREAM, RECOVERY, tight, { name: 'stream_tight2', clock: () => ck.t });
  // tight 인스턴스: maxLabels 1 — 첫 라벨은 dispatch, 이후 recordFrame 이 라벨 초과로 실패 → profilerErrors 1 · false 반환
  ad3.register('tex:y', { kind: 'texture', loader: () => Promise.resolve({ tag: 'y' }) });
  await ad3.request('tex:y');
  const recOk = ad3.recordFrame(2);
  check('인스턴스 프로파일러 라벨 초과: recordFrame false 반환 · profilerErrors 2(dispatch·wait·frame 기록 실패 격리, 게임 작업 비방해)', recOk === false && ad3.stats().profilerErrors === 2 && ad3.stats().resolved === 1);
  ad3.dispose();
  // dispose 멱등 · 이후 차단 · pending 취소
  const ad4 = createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, { name: 'stream_dispose', concurrency: 1, maxPending: 4, profilerCapacity: 4 });
  let gateResolve;
  ad4.register('glb:slow', { kind: 'glb', loader: () => new Promise((res) => { gateResolve = res; }) });
  const ps = ad4.request('glb:slow'); ps.catch(() => {});
  await flush();
  const rep = ad4.dispose();
  check('dispose 보고: disposed · resourcesCleared 1 · coordinatorClosed true · 멱등', rep.disposed === true && rep.kind === 'astra_resource_stream_adapter' && rep.resourcesCleared === 1 && rep.coordinatorClosed === true && ad4.dispose() === rep && ad4.disposed === true);
  await flush();
  check('dispose: 대기 잡 취소 → cancelled 1 · coordinator closed', ad4.stats().cancelled === 1 && ad4.stats().coordinators.closed === true);
  gateResolve({ tag: 'late' });
  await flush();
  const dreg = await ad4.request('glb:slow');
  check('dispose 후 register/unregister/request/load/requestMany/measureFrame/recordFrame/cancel/resetCircuit 모두 DISPOSED_RESULT (Promise API 는 resolve)', ad4.register('a', { kind: 'glb', loader: () => 1 }) === DISPOSED_RESULT
    && ad4.unregister('glb:slow') === DISPOSED_RESULT && ad4.measureFrame(() => 1) === DISPOSED_RESULT && ad4.recordFrame(1) === DISPOSED_RESULT
    && ad4.cancel('glb:slow') === DISPOSED_RESULT && ad4.resetCircuit('glb') === DISPOSED_RESULT && ad4.cancelAll() === DISPOSED_RESULT
    && dreg === DISPOSED_RESULT && (await ad4.requestMany(['glb:slow'])) === DISPOSED_RESULT && (await ad4.load('glb:slow', { kind: 'glb', loader: () => 1 })) === DISPOSED_RESULT);
  ad.dispose(); ad2.dispose();
}

/* ════════════════════ 12. ③ 통합 — 카메라 30프레임 CSM 추적 + 리소스 스트리밍/취소/격리/복구/예산 ════════════════════ */
{
  const ck = { t: 0 };
  const csm = createAstraCsmShadowAdapter(THREE, PLANNER, { name: 'integration_csm', near: 0.5, far: 60, cascades: 3 });
  const scene = new THREE.Scene();
  csm.attachTo(scene);
  const stream = createAstraResourceStreamAdapter(STREAM, RECOVERY, PROFILER, {
    name: 'integration_stream', clock: () => ck.t, concurrency: 2, maxPending: 16,
    recoveryThreshold: 2, recoveryCooldownMs: 10, profilerCapacity: 32, frameBudgetMs: 16.667,
  });
  const gates = new Map();
  const disposedKeys = [];
  const loaders = {
    'glb:hero': () => new Promise((res) => gates.set('glb:hero', res)),
    'glb:goblin': () => new Promise((res) => gates.set('glb:goblin', res)),
    'tex:ground': () => Promise.resolve({ tex: 'ground', size: 1024 }),
    'glb:broken': () => Promise.reject(new Error('corrupt glb')),
  };
  stream.register('glb:hero', { kind: 'glb', loader: loaders['glb:hero'], disposer: (v, k) => disposedKeys.push(k) });
  stream.register('glb:goblin', { kind: 'glb', loader: loaders['glb:goblin'], priority: 1, disposer: (v, k) => disposedKeys.push(k) });
  stream.register('tex:ground', { kind: 'texture', loader: loaders['tex:ground'] });
  stream.register('glb:broken', { kind: 'glb', loader: loaders['glb:broken'] });

  const cam = makeCamera(-4, 12, 14, 0, 0, 0);
  const loaded = { hero: null, goblin: null, ground: null };
  const pGround = stream.request('tex:ground');
  const pBroken = stream.request('glb:broken').catch((e) => e.message);
  await flush();
  loaded.ground = await pGround;
  const b1 = await pBroken;
  const b2 = await stream.request('glb:broken').catch((e) => e.message);
  check('통합: 텍스처 로드 성공 · GLB 2회 순차 실패 → glb 서킷 열림', loaded.ground.tex === 'ground' && b1 === 'corrupt glb' && b2 === 'corrupt glb' && stream.circuits().glb.open === true);
  // glb 열림 중 glb:hero 요청 → fast-fail
  let heroErr = null;
  try { await stream.request('glb:hero'); } catch (e) { heroErr = e; }
  check('통합: glb 서킷 열림 → hero fast-fail(circuit-open)', heroErr !== null && heroErr.kind === 'circuit-open');
  // 텍스처 그룹은 계속 가능
  const pGround2 = stream.request('tex:ground');
  check('통합: glb 열려도 texture 그룹 정상', (await pGround2).tex === 'ground');
  // cooldown 경과 후 반열림 → hero 로드 시작 → 중간 취소? 시도 성공 경로: hero resolve
  ck.t += 10;
  const pHero = stream.request('glb:hero');
  await flush();
  check('통합: cooldown 경과 후 반열림 시도로 hero 로더 호출', gates.has('glb:hero'));
  ck.t += 8;
  gates.get('glb:hero')({ tag: 'hero' });
  loaded.hero = await pHero;
  check('통합: 반열림 시도 성공 → glb 서킷 회복', loaded.hero.tag === 'hero' && stream.circuits().glb.open === false && stream.circuits().glb.failures === 0);
  // goblin 요청 후 진행 중 취소 → 완료 값 disposer 해제
  const pGob = stream.request('glb:goblin');
  await flush();
  stream.cancel('glb:goblin');
  let gobErr = null; try { await pGob; } catch (e) { gobErr = e; }
  ck.t += 3;
  gates.get('glb:goblin')({ tag: 'goblin' });
  await flush();
  check('통합: goblin 진행 중 취소 → cancelled · 도착 값 disposer 해제', gobErr !== null && gobErr.message === 'cancelled' && disposedKeys.join() === 'glb:goblin' && stream.stats().disposedValues === 1);

  // 30프레임: 카메라 평행·회전 이동 + 매 프레임 CSM update + 프레임 예산 계측
  let reports = 0, coverageOk = true, snapLatticeOk = true;
  for (let f = 0; f < 30; f += 1) {
    const x = -4 + f * 0.08;
    cam.position.set(x, 12 + Math.sin(f * 0.2) * 0.5, 14);
    cam.lookAt(f * 0.05, 0, 0);
    cam.updateMatrixWorld(true);
    const result = stream.measureFrame(() => {
      ck.t += 2.5;
      return csm.update(cam);
    });
    reports += 1;
    if (result.cascadeCount !== 3) coverageOk = false;
    for (const c of result.cascades) {
      if (Math.abs(c.x / c.texel - Math.round(c.x / c.texel)) > 1e-6) snapLatticeOk = false;
    }
  }
  check('통합: 30프레임 카메라 추적 — 매 프레임 3 캐스케이드 · 텍셀 정렬 유지', reports === 30 && csm.frames === 30 && coverageOk && snapLatticeOk);
  const fr = stream.frameReport();
  check('통합: measureFrame 30 샘플 · p95 finite · 예산 16.667', fr.sample && fr.sample.count === 30 && fr.sample.p95 === 2.5 && fr.budgetMs === 16.667 && fr.sample.overBudget === 0);
  check('통합: 스트림 통계 · 프레임 사이 로드 완료', stream.stats().resolved >= 3 && stream.stats().cancelled >= 1 && stream.stats().circuitRejected >= 1 && stream.stats().disposedValues === 1);
  const csmRep = csm.inspect();
  check('통합: 마지막 CSM 보고 · 라이트 3개 · 스냅 헬퍼 실연동', csmRep.lastReport.frame === 30 && csmRep.lights.length === 3 && csmRep.basis.forward[1] < 0);
  csm.dispose();
  stream.dispose();
  check('통합 dispose: CSM 라이트 해제 · 스트림 close', csm.disposed === true && stream.disposed === true && stream.stats().coordinators.closed === true);
  void scene;
}

console.log('darkchoco_astra_csm_stream_adapter_v49 QA ' + pass + '/' + (pass + fail) + ' PASS');
if (fail) throw Error('QA failed: ' + fail + ' FAIL');
