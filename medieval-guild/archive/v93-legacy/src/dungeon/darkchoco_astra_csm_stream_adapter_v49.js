// darkchoco_astra_csm_stream_adapter_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.20 (차기 22탄)
//   「ASTRA CSM 그림자 플래너(#517) · 스트림 코디네이션(#515) · 런타임 복구 코어(#513) · 프로파일링 코어(#512) ↔
//     다크초코 v4.9 그림자 캐스케이드·리소스 스트리밍 실전 어댑터」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~21탄/모바일/astra 코어 파일 무수정 ·
// import 없는(Three.js · 코어 모듈을 인자로 주입받는) 독립 어댑터 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(추가 0MB) · Math.random 없음 · DOM 없음 · 타이머 없음 · 결정론.
//
//  이 모듈은 새 렌더러가 아니라, main 에 병합된 ASTRA 코어 4종의 계약 위에서 v4.9 그림자·리소스 스트리밍을
//  안전하게 연결하는 «접착제» 다.  코어 인스턴스/네임스페이스는 호주가 주입한다:
//    · #517 astra_adaptive_shadow_planner_v1.mjs  → planShadowCascades (분할점 + 텍셀 스냅)
//    · #515 astra_stream_coordination_v1.mjs      → createStreamCoordinator (동시성·대기열·우선순위·취소)
//    · #513 astra_runtime_recovery_core_v1.mjs    → createRecovery (동기 서킷 브레이커)
//    · #512 astra_profiling_core_v1.mjs           → createProfiler (프레임 예산 프로파일러)
//
//  ■ ① AstraCsmShadowAdapter — createAstraCsmShadowAdapter(THREE, csmPlanner, opts)
//    · #517 planShadowCascades 의 로그/선형 분할점과 텍셀 스냅을 실제 Three.js DirectionalLight «3단 캐스케이드»
//      (근거리 고해상도 · 중거리 · 원거리)에 연결한다. 캐스케이드마다 DirectionalLight 1개 + 그림자 카메라 1개.
//    · update(camera) 한 번으로:
//        - 카메라 절두체를 분할 깊이 [splits[i], splits[i+1]] 에서 8개 모서리로 잘라 «월드 고정 라이트 공간»
//          (right · up · forward 직교 기저, 원점 = 월드 0) 에 투영하고, 각 캐스케이드의 보수적 경계 상자
//          {x, y, radius} (boundsMargin 포함)를 만든다.
//        - #517 planShadowCascades 로 분할점을 얻고, 캐스케이드별로 count:1 · 자기 해상도로 다시 호출해
//          «텍셀 격자에 스냅된» x · y · half · texel 을 받는다(스냅 후에도 원래 경계를 항상 덮는다 — 코어 보장).
//        - 라이트를 스냅된 중심(x, y) + 라이트 진행축(forward) 위에 두고, 그림자 직교 카메라 좌우/상하를 ±half,
//          near/far 를 절두체 깊이 범위 ± depthMargin 으로 맞춘다. 라이트의 라이트 공간 좌표가 텍셀의 정수배이므로
//          카메라가 평행 이동해도 월드 공간의 «그림자 텍셀 격자» 가 고정되어 그림자 경계 떨림(shadow swimming)이
//          원천 차단된다. (스냅 전후 값·텍셀 이동량을 보고에 그대로 남긴다.)
//    · 분할점·스냅 헬퍼(전역 export, 코어 위임):
//        computeCascadeSplits(csmPlanner, {near, far, count?, lambda?, resolution?}) → splits[]
//        snapShadowBoundsToTexel(csmPlanner, {x,y,radius}, {near?, far?, resolution?}) → 스냅된 캐스케이드
//    · 조작: setLightDirection([x,y,z]) · setShadowSettings({bias?, normalBias?, radius?}) · attachTo(scene) · detach()
//        lights · group · stats() · inspect() · dispose() (멱등 — 그림자 맵 해제 · 라이트 castShadow 해제 · 그룹 분리)
//    · 기본값: cascades 3 · near 0.5 · far 60 · lambda 0.65 · resolution 1024(캐스케이드별 [1024,512,256]) ·
//        lightDirection [0.45,-1,0.35] 정규화 · shadowBias -0.0005 · shadowNormalBias 0.02 · shadowRadius 2 ·
//        depthMargin 2 · boundsMargin 0.25.  옵션은 fail-closed(모르는 키·범위 초과 → TypeError/RangeError).
//
//  ■ ② AstraResourceStreamAdapter — createAstraResourceStreamAdapter(streamCoord, recoveryCore, profiler, opts)
//    · streamCoord · recoveryCore · profiler 각각 «코어 네임스페이스» 또는 «이미 만든 인스턴스» 를 받는다(자동 판별).
//        - 네임스페이스 모드: #515 createStreamCoordinator·#513 createRecovery·#512 createProfiler 를 opts 로 직접
//          만들어 어댑터가 소유한다. 리소스별 loader/disposer 를 어댑터가 등록해 로딩·취소 정리를 책임진다.
//        - 인스턴스 모드: 호주가 만든 코디네이터/브레이커/프로파일러를 그대로 감싼다. 로더는 호주 코디네이터의 것.
//    · GLB · 텍스처 비동기 스트리밍:
//        register(key, { kind:'glb'|'texture', loader?, disposer?, priority?, isolation?, meta? }) → 핸들
//        request(key, { priority? }) → Promise · load(key, spec, opts) (등록+요청) · requestMany(keys, opts) → allSettled
//        cancel(key) · cancelIsolation(isolation) · cancelAll() · unregister(key)
//        · 우선순위(priority)는 #515 코디네이터가 그대로 처리한다(같은 키 중복 요청은 같은 Promise).
//        · 대기 중 취소 → 즉시 제거 · 로딩 중 취소 → 완료된 값은 disposer 로 즉시 해제(#515 dispose 계약).
//    · 서킷 브레이커 격리(#513): «isolation» 그룹마다 별도 브레이커(네임스페이스 모드) — GLB 로더가 연속 실패해
//      열려도 텍스처 그룹은 계속 로드된다. 열린 그룹은 fast-fail(AstraCircuitOpenError · loader 미호출),
//      cooldown 이 지나면 반열림 시도 1회 허용, 그 시도가 실패하면 즉시 다시 연다. 취소는 실패로 세지 않는다.
//      (코어 #513 은 동기 연산 전용이므로 비동기 로드의 «시작 게이트» 와 settle 시점 성공/실패 계수를 어댑터가
//       코어 run() 계약 그대로 연결한다: 성공 → run(()=>true) 로 실패 수 초기화, 실패 → run(()=>throw) 로 누적.)
//    · 프레임 프로파일링 예산(#512):
//        measureFrame(fn) → profiler.measure(frameLabel, fn) (반환값·예외 그대로)
//        recordFrame(ms) · frameReport() → p50/p95/p99/max/overBudget · profilerSnapshot()
//        · 로드 «디스패치» 동기 시간은 profiler.measure('stream.dispatch.<kind>', …) 로, 대기~완료 시간은 옵션
//          clock 이 있으면 profiler.record('stream.wait.<kind>', ms) 로 계측한다(진단 오류는 게임 작업을 방해하지 않음).
//    · circuits() · resetCircuit(isolation) · resetAllCircuits() · stats() · inspect() · dispose() (멱등 — 코디네이터 close)
//    · 기본값: concurrency 2 · maxPending 128 · recoveryThreshold 3 · recoveryCooldownMs 1000 · profilerCapacity 240 ·
//        frameBudgetMs 16.667 · maxProfilerLabels 64 · frameLabel 'frame'.  옵션 fail-closed.
//
//  ■ ③ 통합 메타: BLOCK_META { id, version, kind:'lighting', deps: ADAPTER_DEPENDENCY_IDS(#517 CSM 플래너 · #515 스트림 · #513 복구 · #512 프로파일링) } ·
//      BUDGET_META(캐스케이드 라이트 3 · 그림자 맵 3 · 메인 패스 추가 드로우콜 0 · 섀도 패스 드로우콜(캐스터×활성 캐스케이드) 별도 표기 ·
//      모바일 섀도 해상도 상한 2048 별도 표기 · 스트림 동시성/대기열 · 프로파일러/복구 기본값).
//  ■ MUSE REVIEW #7936312505 · DOT #7936529041 반영:
//      · deps = ADAPTER_DEPENDENCY_IDS · dispose 이후 동작 메서드는 DISPOSED_RESULT({ ok:false, reason:'disposed' }) 반환
//      · DirectionalLight 3개 밝기 중접 보정 — cascadeLightMode 기본 'active': 한 번에 활성 캐스케이드 1개만 intensity 를 갖고(나머지 0·castShadow false)
//        → 단일 태양과 같은 노출(3점 밝기·중복 그림자 없음). 호스트가 카메라 깊이에 따라 setActiveCascade(i) 또는 update(camera, { focusDepth })
//        로 전환하거나, "깊이별 셰이더 캐스케이드 선택을 하는 호스트"는 'split'(합 = intensity) / 'full'(각 캐스케이드 = intensity) 을 고른다.
//      · mobile:true 옵션 — 캐스케이드 해상도를 CSM_MOBILE_MAX_SHADOW_RESOLUTION(2048) 으로 상한한다.
//      · dispose 이후 동작 메서드는 DISPOSED_RESULT 반환.
//
//  ■ 검증: qa/test_darkchoco_v49_part22.js (실제 r147 three.min.js + main 의 #517/#515/#513/#512 코어 실연동 계약 테스트) ·
//          qa/v49_part22_preview.html + qa/smoke_darkchoco_v49_part22.py (Playwright WebGL2 실렌더 스모크) ·
//          python3 qa/lint_modules.py.
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_astra_csm_stream_adapter_v49';
export const MODULE_VERSION = '49.20.0';

export const ASTRA_CORE_IDS = Object.freeze({
  shadowPlanner: 'astra_adaptive_shadow_planner_v1',
  streamCoordination: 'astra_stream_coordination_v1',
  runtimeRecovery: 'astra_runtime_recovery_core_v1',
  profilingCore: 'astra_profiling_core_v1',
});
export const ADAPTER_DEPENDENCY_IDS = Object.freeze([
  ASTRA_CORE_IDS.shadowPlanner, ASTRA_CORE_IDS.streamCoordination,
  ASTRA_CORE_IDS.runtimeRecovery, ASTRA_CORE_IDS.profilingCore,
]);
/** dispose 이후 「동작」 메서드가 공통으로 반환하는 동결 결과(다크초코 아스트라 어댑터 5종 공통 규약). */
export const DISPOSED_RESULT = Object.freeze({ ok: false, reason: 'disposed' });
/** 초기 밀도: 'active'=(기본) 활성 캐스케이드 1개만 intensity(단일 태양 노출) · 'split'=각 intensity/cascades(합=단일 태양) · 'full'=각 intensity(전부 켜짼 — 깊이별 셰이더 선택 호스트 전용). */
export const CSM_CASCADE_LIGHT_MODES = Object.freeze(['active', 'split', 'full']);
export const CSM_MOBILE_MAX_SHADOW_RESOLUTION = 2048;
export const CSM_DESKTOP_MAX_SHADOW_RESOLUTION = 8192;

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 유틸 (v4.9 모듈 규격과 동일 — fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
const MAX_COORD = 1e6;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const errMessage = (e) => String(e && e.message !== undefined ? e.message : e).slice(0, 240);
const cleanZero = (n) => (n === 0 ? 0 : n);

function assertOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return cleanZero(v);
}
function readIntRange(v, range, name, label) {
  if (!isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
function assertCore(core, fns, label) {
  if (!core || (typeof core !== 'object' && typeof core !== 'function')) throw new TypeError(label + ': 코어 모듈을 주입해야 합니다');
  for (const k of fns) if (typeof core[k] !== 'function') throw new TypeError(label + ': 코어에 ' + k + ' 함수가 필요합니다');
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① CSM 그림자 어댑터 — #517 astra_adaptive_shadow_planner_v1 ↔ Three.js DirectionalLight 3단 캐스케이드
   ════════════════════════════════════════════════════════════════════════ */
export const CSM_ADAPTER_OPTION_KEYS = Object.freeze([
  'name', 'cascades', 'near', 'far', 'lambda', 'resolution', 'cascadeResolutions',
  'lightDirection', 'color', 'intensity', 'shadowBias', 'shadowNormalBias', 'shadowRadius',
  'depthMargin', 'boundsMargin', 'cascadeLightMode', 'activeCascade', 'mobile',
]);
export const SHADOW_SETTING_KEYS = Object.freeze(['bias', 'normalBias', 'radius']);
export const SPLIT_CONFIG_KEYS = Object.freeze(['near', 'far', 'count', 'lambda', 'resolution']);
export const SNAP_CONFIG_KEYS = Object.freeze(['near', 'far', 'resolution']);
export const CSM_UPDATE_OPTION_KEYS = Object.freeze(['focusDepth']);
export const DEFAULT_LIGHT_DIRECTION = Object.freeze([0.45, -1, 0.35]);
/** 캐스케이드 해상도 프리셋 — 호주 품질 정책(mobile · standard · high)에 그대로 spread 해 쓴다. */
export const CSM_RESOLUTION_PRESETS = Object.freeze({
  mobile: Object.freeze({ cascades: 3, resolution: 512, cascadeResolutions: Object.freeze([512, 256, 128]) }),
  standard: Object.freeze({ cascades: 3, resolution: 1024, cascadeResolutions: Object.freeze([1024, 512, 256]) }),
  high: Object.freeze({ cascades: 3, resolution: 2048, cascadeResolutions: Object.freeze([2048, 1024, 512]) }),
});

function readDirection(v, fallback, name, label) {
  const src = v === undefined ? fallback : v;
  if (!Array.isArray(src) || src.length !== 3) throw new TypeError(label + ': ' + name + ' 는 [x,y,z] 배열이어야 합니다');
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNum(src[i])) throw new TypeError(label + ': ' + name + '[' + i + '] 가 유한한 수가 아닙니다');
    out[i] = src[i];
  }
  const len = Math.hypot(out[0], out[1], out[2]);
  if (!(len > 1e-6)) throw new RangeError(label + ': ' + name + ' 는 0 벡터일 수 없습니다');
  return Object.freeze([cleanZero(out[0] / len), cleanZero(out[1] / len), cleanZero(out[2] / len)]);
}
function readLightBounds(b, label) {
  if (!isPlainObject(b)) throw new TypeError(label + ': bounds 는 {x,y,radius} 객체여야 합니다');
  for (const k of Object.keys(b)) if (k !== 'x' && k !== 'y' && k !== 'radius') throw new TypeError(label + ': bounds 알 수 없는 키 ' + k);
  if (!isFiniteNum(b.x) || !isFiniteNum(b.y) || !isFiniteNum(b.radius)) throw new TypeError(label + ': bounds x/y/radius 는 유한한 수여야 합니다');
  if (Math.abs(b.x) > MAX_COORD || Math.abs(b.y) > MAX_COORD) throw new RangeError(label + ': bounds 좌표 범위 초과');
  if (!(b.radius >= 0.001) || b.radius > MAX_COORD) throw new RangeError(label + ': bounds.radius 범위 초과');
  return { x: cleanZero(b.x), y: cleanZero(b.y), radius: b.radius };
}
// 라이트 기저: forward = 빛 진행 방향(라이트 → 장면). right·up·forward 직교 정규화(right × up = forward).
function makeBasis(f) {
  let r = [f[2], 0, -f[0]]; // cross([0,1,0], f)
  let rl = Math.hypot(r[0], r[1], r[2]);
  if (rl < 1e-6) { r = [1, 0, 0]; rl = 1; } // 수직 하향/상향 빛
  r = [r[0] / rl, r[1] / rl, r[2] / rl];
  let u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]]; // cross(f, r)
  const ul = Math.hypot(u[0], u[1], u[2]);
  u = [u[0] / ul, u[1] / ul, u[2] / ul];
  return Object.freeze({
    right: Object.freeze(r.map(cleanZero)),
    up: Object.freeze(u.map(cleanZero)),
    forward: Object.freeze([cleanZero(f[0]), cleanZero(f[1]), cleanZero(f[2])]),
  });
}
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** #517 위임 — 로그/선형 분할점만 계산한다(코어 planShadowCascades 가 분할과 스냅을 함께 계산). */
export function computeCascadeSplits(csmPlanner, config) {
  const label = 'computeCascadeSplits';
  assertCore(csmPlanner, ['planShadowCascades'], label);
  if (!isPlainObject(config)) throw new TypeError(label + ': {near, far, ...} 객체가 필요합니다');
  const c = assertOptionKeys(config, SPLIT_CONFIG_KEYS, label);
  const near = readNumRange(c.near, [0.001, MAX_COORD], 'near', label);
  const far = readNumRange(c.far, [0.001, MAX_COORD], 'far', label);
  if (!(far > near)) throw new RangeError(label + ': far(' + far + ') 는 near(' + near + ') 보다 커야 합니다');
  const count = c.count === undefined ? 3 : readIntRange(c.count, [1, 4], 'count', label);
  const lambda = c.lambda === undefined ? 0.65 : readNumRange(c.lambda, [0, 1], 'lambda', label);
  const resolution = c.resolution === undefined ? 1024 : readIntRange(c.resolution, [16, 8192], 'resolution', label);
  const bounds = [];
  for (let i = 0; i < count; i += 1) bounds.push({ x: 0, y: 0, radius: 1 });
  const plan = csmPlanner.planShadowCascades({ near, far, count, lambda, resolution, bounds });
  return Object.freeze(plan.splits.slice());
}

/** #517 위임 — 라이트 공간 경계 {x,y,radius} 하나를 텍셀 격자에 스냅한 캐스케이드 한 개로 만든다. */
export function snapShadowBoundsToTexel(csmPlanner, bounds, config) {
  const label = 'snapShadowBoundsToTexel';
  assertCore(csmPlanner, ['planShadowCascades'], label);
  const b = readLightBounds(bounds, label);
  const c = assertOptionKeys(config === undefined ? {} : config, SNAP_CONFIG_KEYS, label);
  const near = c.near === undefined ? 0.001 : readNumRange(c.near, [0.001, MAX_COORD], 'near', label);
  const far = c.far === undefined ? Math.max(1, near * 2) : readNumRange(c.far, [0.001, MAX_COORD], 'far', label);
  if (!(far > near)) throw new RangeError(label + ': far(' + far + ') 는 near(' + near + ') 보다 커야 합니다');
  const resolution = c.resolution === undefined ? 1024 : readIntRange(c.resolution, [16, 8192], 'resolution', label);
  const plan = csmPlanner.planShadowCascades({ near, far, count: 1, lambda: 0, resolution, bounds: [b] });
  const casc = plan.cascades[0];
  return Object.freeze({
    near: casc.near, far: casc.far,
    x: casc.x, y: casc.y, half: casc.half, texel: casc.texel, resolution: casc.resolution,
    requested: Object.freeze({ x: b.x, y: b.y, radius: b.radius }),
    snapDelta: Object.freeze({ x: round6(casc.x - b.x), y: round6(casc.y - b.y) }),
    texelUnits: Object.freeze({ x: Math.round(casc.x / casc.texel), y: Math.round(casc.y / casc.texel) }),
  });
}

export function createAstraCsmShadowAdapter(THREE, csmPlanner, opts) {
  const label = 'astraCsmShadowAdapter';
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ['Vector3', 'Group', 'DirectionalLight', 'Object3D']) {
    if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 가 필요합니다');
  }
  assertCore(csmPlanner, ['planShadowCascades'], label + '.csmPlanner');
  const o = assertOptionKeys(opts, CSM_ADAPTER_OPTION_KEYS, label);
  const name = readName(o.name, 'astra_csm_shadow_adapter', label);
  const cascades = o.cascades === undefined ? 3 : readIntRange(o.cascades, [1, 4], 'cascades', label);
  const near = o.near === undefined ? 0.5 : readNumRange(o.near, [0.001, MAX_COORD], 'near', label);
  const far = o.far === undefined ? 60 : readNumRange(o.far, [0.001, MAX_COORD], 'far', label);
  if (!(far > near)) throw new RangeError(label + ': far(' + far + ') 는 near(' + near + ') 보다 커야 합니다');
  const lambda = o.lambda === undefined ? 0.65 : readNumRange(o.lambda, [0, 1], 'lambda', label);
  if (o.mobile !== undefined && typeof o.mobile !== 'boolean') throw new TypeError(label + ': mobile 은 boolean 이어야 합니다');
  const mobile = o.mobile === true;
  const maxResolutionCap = mobile ? CSM_MOBILE_MAX_SHADOW_RESOLUTION : CSM_DESKTOP_MAX_SHADOW_RESOLUTION;
  let resolution = o.resolution === undefined ? 1024 : readIntRange(o.resolution, [16, CSM_DESKTOP_MAX_SHADOW_RESOLUTION], 'resolution', label);
  if (mobile && resolution > CSM_MOBILE_MAX_SHADOW_RESOLUTION) resolution = CSM_MOBILE_MAX_SHADOW_RESOLUTION;
  let cascadeResolutions;
  if (o.cascadeResolutions === undefined) {
    cascadeResolutions = [];
    for (let i = 0; i < cascades; i += 1) cascadeResolutions.push(Math.min(maxResolutionCap, Math.max(16, Math.round(resolution / Math.pow(2, i)))));
  } else {
    if (!Array.isArray(o.cascadeResolutions) || o.cascadeResolutions.length !== cascades) {
      throw new TypeError(label + ': cascadeResolutions 는 길이 ' + cascades + ' 배열이어야 합니다');
    }
    cascadeResolutions = o.cascadeResolutions.map((r, i) => Math.min(maxResolutionCap, readIntRange(r, [16, CSM_DESKTOP_MAX_SHADOW_RESOLUTION], 'cascadeResolutions[' + i + ']', label)));
  }
  let cascadeLightMode = o.cascadeLightMode === undefined ? 'active' : o.cascadeLightMode;
  if (typeof cascadeLightMode !== 'string' || CSM_CASCADE_LIGHT_MODES.indexOf(cascadeLightMode) < 0) {
    throw new TypeError(label + ': cascadeLightMode 는 active|split|full 중 하나여야 합니다');
  }
  let activeCascade = o.activeCascade === undefined ? 0 : readIntRange(o.activeCascade, [0, cascades - 1], 'activeCascade', label);
  let lightDirection = readDirection(o.lightDirection, DEFAULT_LIGHT_DIRECTION, 'lightDirection', label);
  let color = 0xffffff;
  if (o.color !== undefined) {
    if (!isInt(o.color)) throw new TypeError(label + ': color 는 정수여야 합니다');
    if (o.color < 0 || o.color > 0xffffff) throw new RangeError(label + ': color 범위 0~0xffffff');
    color = o.color;
  }
  const intensity = o.intensity === undefined ? 1 : readNumRange(o.intensity, [0, 100], 'intensity', label);
  let shadowBias = o.shadowBias === undefined ? -0.0005 : readNumRange(o.shadowBias, [-1, 1], 'shadowBias', label);
  let shadowNormalBias = o.shadowNormalBias === undefined ? 0.02 : readNumRange(o.shadowNormalBias, [0, 10], 'shadowNormalBias', label);
  let shadowRadius = o.shadowRadius === undefined ? 2 : readNumRange(o.shadowRadius, [0, 64], 'shadowRadius', label);
  const depthMargin = o.depthMargin === undefined ? 2 : readNumRange(o.depthMargin, [0.01, MAX_COORD], 'depthMargin', label);
  const boundsMargin = o.boundsMargin === undefined ? 0.25 : readNumRange(o.boundsMargin, [0, MAX_COORD], 'boundsMargin', label);

  const state = { disposed: false };
  let basis = makeBasis(lightDirection);
  /** 캐스케이드 i 라이트의 intensity — 총량 intensity 를 모드별로 배분해 단일 태양과 노출을 맞준다. */
  function intensityFor(i) {
    if (cascadeLightMode === 'active') return i === activeCascade ? intensity : 0;
    if (cascadeLightMode === 'split') return intensity / cascades;
    return intensity;
  }
  function applyLightIntensities() {
    for (let i = 0; i < lights.length; i += 1) {
      lights[i].intensity = intensityFor(i);
      lights[i].castShadow = cascadeLightMode !== 'active' || i === activeCascade;
    }
    return lights.map((l) => round6(l.intensity));
  }
  const group = new THREE.Group();
  group.name = name + ':csm';
  const lights = [];
  for (let i = 0; i < cascades; i += 1) {
    const light = new THREE.DirectionalLight(color, intensityFor(i));
    light.name = name + ':cascade' + i;
    light.castShadow = cascadeLightMode !== 'active' || i === activeCascade;
    light.shadow.mapSize.set(cascadeResolutions[i], cascadeResolutions[i]);
    light.shadow.bias = shadowBias;
    light.shadow.normalBias = shadowNormalBias;
    light.shadow.radius = shadowRadius;
    const sc = light.shadow.camera;
    sc.left = -1; sc.right = 1; sc.top = 1; sc.bottom = -1;
    sc.near = 0.01; sc.far = 1;
    sc.updateProjectionMatrix();
    light.position.set(0, 10, 0);
    if (light.target && light.target.position) light.target.position.set(0, 0, 0);
    group.add(light);
    if (light.target) group.add(light.target);
    lights.push(light);
  }

  let frame = 0;
  let parentRef = null;
  let lastReport = null;
  let disposeReport = null;

  function readCameraBasis(camera) {
    if (!camera || typeof camera !== 'object') throw new TypeError(label + '.update: camera 가 필요합니다');
    if (typeof camera.updateWorldMatrix === 'function') camera.updateWorldMatrix(true, false);
    else if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld(true);
    const m = camera.matrixWorld && camera.matrixWorld.elements;
    if (!m || m.length !== 16) throw new TypeError(label + '.update: camera.matrixWorld 가 필요합니다');
    for (let i = 0; i < 16; i += 1) if (!isFiniteNum(m[i])) throw new TypeError(label + '.update: camera.matrixWorld 에 비유한 수가 있습니다');
    let rx = m[0], ry = m[1], rz = m[2];
    let ux = m[4], uy = m[5], uz = m[6];
    let bx = m[8], by = m[9], bz = m[10];
    const rl = Math.hypot(rx, ry, rz);
    const ul = Math.hypot(ux, uy, uz);
    const bl = Math.hypot(bx, by, bz);
    if (!(rl > 1e-9) || !(ul > 1e-9) || !(bl > 1e-9)) throw new RangeError(label + '.update: camera 행렬이 축퇴했습니다');
    rx /= rl; ry /= rl; rz /= rl;
    ux /= ul; uy /= ul; uz /= ul;
    bx /= bl; by /= bl; bz /= bl;
    return {
      pos: [m[12], m[13], m[14]],
      right: [rx, ry, rz],
      up: [ux, uy, uz],
      forward: [-bx, -by, -bz],
    };
  }
  function frustumSlicePoints(camera, cam, d0, d1) {
    const pts = [];
    const isPersp = camera.isPerspectiveCamera === true
      || (camera.isOrthographicCamera !== true && isFiniteNum(camera.fov) && isFiniteNum(camera.aspect));
    if (isPersp) {
      if (!(camera.fov > 0 && camera.fov < 180) || !(camera.aspect > 0)) {
        throw new TypeError(label + '.update: perspective camera 의 fov/aspect 가 유효하지 않습니다');
      }
      const halfH = Math.tan((camera.fov * Math.PI / 180) / 2);
      const halfW = halfH * camera.aspect;
      for (let di = 0; di < 2; di += 1) {
        const d = di === 0 ? d0 : d1;
        for (let si = 0; si < 4; si += 1) {
          const sx = (si & 1) ? 1 : -1;
          const sy = (si & 2) ? 1 : -1;
          const x = sx * halfW * d;
          const y = sy * halfH * d;
          pts.push([
            cam.pos[0] + cam.right[0] * x + cam.up[0] * y + cam.forward[0] * d,
            cam.pos[1] + cam.right[1] * x + cam.up[1] * y + cam.forward[1] * d,
            cam.pos[2] + cam.right[2] * x + cam.up[2] * y + cam.forward[2] * d,
          ]);
        }
      }
      return pts;
    }
    const isOrtho = camera.isOrthographicCamera === true
      || (isFiniteNum(camera.left) && isFiniteNum(camera.right) && isFiniteNum(camera.top) && isFiniteNum(camera.bottom));
    if (!isOrtho) throw new TypeError(label + '.update: 지원하지 않는 camera 형식입니다');
    const xL = camera.left, xR = camera.right, yB = camera.bottom, yT = camera.top;
    if (!(xR > xL) || !(yT > yB)) throw new TypeError(label + '.update: orthographic camera 경계가 유효하지 않습니다');
    for (let di = 0; di < 2; di += 1) {
      const d = di === 0 ? d0 : d1;
      for (let xi = 0; xi < 2; xi += 1) {
        for (let yi = 0; yi < 2; yi += 1) {
          const x = xi === 0 ? xL : xR;
          const y = yi === 0 ? yB : yT;
          pts.push([
            cam.pos[0] + cam.right[0] * x + cam.up[0] * y + cam.forward[0] * d,
            cam.pos[1] + cam.right[1] * x + cam.up[1] * y + cam.forward[1] * d,
            cam.pos[2] + cam.right[2] * x + cam.up[2] * y + cam.forward[2] * d,
          ]);
        }
      }
    }
    return pts;
  }

  /** 매 프레임: 카메라 절두체 → 캐스케이드별 라이트 공간 경계 → #517 텍셀 스냅 → 3개 DirectionalLight 적용.
   *  @param {object} camera  @param {{focusDepth?:number}} [updateOpts] focusDepth 가 주어지면 그 깊이를 품은 캐스케이드를 활성으로 고른다. */
  function update(camera, updateOpts) {
    if (state.disposed) return DISPOSED_RESULT;
    const uo = assertOptionKeys(updateOpts === undefined ? {} : updateOpts, CSM_UPDATE_OPTION_KEYS, label + '.update');
    const cam = readCameraBasis(camera);
    const rL = basis.right, uL = basis.up, f = basis.forward;
    // 1) #517 로 분할점 획득(분할은 경계와 무관 — 더미 경계로 코어를 그대로 통과시킨다).
    const dummyBounds = [];
    for (let i = 0; i < cascades; i += 1) dummyBounds.push({ x: 0, y: 0, radius: 1 });
    const splitPlan = csmPlanner.planShadowCascades({ near, far, count: cascades, lambda, resolution, bounds: dummyBounds });
    const splits = splitPlan.splits.slice();
    // 1-b) focusDepth 가 주어지면 그 깊이 구간의 캐스케이드를 활성으로 전환(단일 태양 노출 유지).
    if (uo.focusDepth !== undefined) {
      const fd = readNumRange(uo.focusDepth, [0, MAX_COORD], 'focusDepth', label + '.update');
      let pick = cascades - 1;
      for (let i = 0; i < cascades; i += 1) {
        if (fd >= splits[i] && fd < splits[i + 1]) { pick = i; break; }
      }
      activeCascade = pick;
    }
    // 2) 캐스케이드별 경계·스냅·라이트 적용
    const entries = [];
    for (let i = 0; i < cascades; i += 1) {
      const d0 = splits[i];
      const d1 = splits[i + 1];
      const pts = frustumSlicePoints(camera, cam, d0, d1);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minD = Infinity, maxD = -Infinity;
      for (let pi = 0; pi < pts.length; pi += 1) {
        const p = pts[pi];
        const X = p[0] * rL[0] + p[1] * rL[1] + p[2] * rL[2];
        const Y = p[0] * uL[0] + p[1] * uL[1] + p[2] * uL[2];
        const D = p[0] * f[0] + p[1] * f[1] + p[2] * f[2];
        if (X < minX) minX = X;
        if (X > maxX) maxX = X;
        if (Y < minY) minY = Y;
        if (Y > maxY) maxY = Y;
        if (D < minD) minD = D;
        if (D > maxD) maxD = D;
      }
      const bx = (minX + maxX) / 2;
      const by = (minY + maxY) / 2;
      let radius = Math.max((maxX - minX) / 2, (maxY - minY) / 2) + boundsMargin;
      if (!(radius >= 0.001)) radius = 0.001;
      const res = cascadeResolutions[i];
      const snapped = snapShadowBoundsToTexel(csmPlanner, { x: bx, y: by, radius }, { near: d0, far: d1, resolution: res });
      const sx = snapped.x, sy = snapped.y, half = snapped.half;
      const depthRange = maxD - minD;
      const farPlane = Math.max(1, depthRange + depthMargin * 2);
      const lx = cleanZero(rL[0] * sx + uL[0] * sy + f[0] * (minD - depthMargin));
      const ly = cleanZero(rL[1] * sx + uL[1] * sy + f[1] * (minD - depthMargin));
      const lz = cleanZero(rL[2] * sx + uL[2] * sy + f[2] * (minD - depthMargin));
      const light = lights[i];
      light.position.set(lx, ly, lz);
      if (light.target && light.target.position) {
        light.target.position.set(cleanZero(lx + f[0]), cleanZero(ly + f[1]), cleanZero(lz + f[2]));
        light.target.updateMatrixWorld(true);
      }
      const sc = light.shadow.camera;
      sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
      sc.near = 0.01; sc.far = farPlane;
      sc.updateProjectionMatrix();
      light.updateMatrixWorld(true);
      entries.push(Object.freeze({
        index: i,
        near: snapped.near, far: snapped.far,
        resolution: snapped.resolution,
        texel: snapped.texel, half: snapped.half,
        x: snapped.x, y: snapped.y,
        requested: Object.freeze({ x: round6(bx), y: round6(by), radius: round6(radius) }),
        snapDelta: snapped.snapDelta,
        texelUnits: snapped.texelUnits,
        lightName: light.name,
        lightPosition: Object.freeze([round6(lx), round6(ly), round6(lz)]),
        shadowCamera: Object.freeze({
          left: -half, right: half, top: half, bottom: -half,
          near: 0.01, far: round6(farPlane),
        }),
        depthRange: round6(depthRange),
      }));
    }
    applyLightIntensities();
    frame += 1;
    lastReport = Object.freeze({
      frame,
      near, far, lambda,
      splits: Object.freeze(splits),
      cascades: Object.freeze(entries),
      cascadeCount: entries.length,
      resolutions: Object.freeze(cascadeResolutions.slice()),
      cascadeLightMode,
      activeCascade,
      lightIntensities: Object.freeze(lights.map((l) => round6(l.intensity))),
      shadowCasting: Object.freeze(lights.map((l) => l.castShadow)),
      totalLightIntensity: round6(lights.reduce((s, l) => s + l.intensity, 0)),
      lightDirection: Object.freeze([lightDirection[0], lightDirection[1], lightDirection[2]]),
      basis: Object.freeze({
        right: Object.freeze(rL.slice()), up: Object.freeze(uL.slice()), forward: Object.freeze(f.slice()),
      }),
      cameraPosition: Object.freeze([round6(cam.pos[0]), round6(cam.pos[1]), round6(cam.pos[2])]),
    });
    return lastReport;
  }

  function setLightDirection(dir) {
    if (state.disposed) return DISPOSED_RESULT;
    lightDirection = readDirection(dir, DEFAULT_LIGHT_DIRECTION, 'lightDirection', label);
    basis = makeBasis(lightDirection);
    return basis;
  }
  /** 활성 캐스케이드 전환 — 'active' 모드에서 카메라 깊이에 맞는 라이트 1개만 켜 집중 조명·섀도 패스 1개를 유지한다. */
  function setActiveCascade(index) {
    if (state.disposed) return DISPOSED_RESULT;
    const idx = readIntRange(index, [0, cascades - 1], 'activeCascade', label + '.setActiveCascade');
    activeCascade = idx;
    const intensities = applyLightIntensities();
    return Object.freeze({ ok: true, activeCascade, cascadeLightMode, intensities: Object.freeze(intensities) });
  }
  /** 밝기 배분 모드 전환 — active(기본·단일 태양 노출) | split(합=단일 태양) | full(깊이별 쉐이더 선택 호스트 전용). */
  function setCascadeLightMode(mode) {
    if (state.disposed) return DISPOSED_RESULT;
    if (typeof mode !== 'string' || CSM_CASCADE_LIGHT_MODES.indexOf(mode) < 0) {
      throw new TypeError(label + '.setCascadeLightMode: active|split|full 중 하나여야 합니다');
    }
    cascadeLightMode = mode;
    const intensities = applyLightIntensities();
    return Object.freeze({ ok: true, cascadeLightMode, activeCascade, intensities: Object.freeze(intensities) });
  }
  function setShadowSettings(settings) {
    if (state.disposed) return DISPOSED_RESULT;
    if (!isPlainObject(settings)) throw new TypeError(label + '.setShadowSettings: 객체가 필요합니다');
    const s = assertOptionKeys(settings, SHADOW_SETTING_KEYS, label + '.setShadowSettings');
    const nextBias = s.bias === undefined ? shadowBias : readNumRange(s.bias, [-1, 1], 'bias', label + '.setShadowSettings');
    const nextNorm = s.normalBias === undefined ? shadowNormalBias : readNumRange(s.normalBias, [0, 10], 'normalBias', label + '.setShadowSettings');
    const nextRad = s.radius === undefined ? shadowRadius : readNumRange(s.radius, [0, 64], 'radius', label + '.setShadowSettings');
    shadowBias = nextBias; shadowNormalBias = nextNorm; shadowRadius = nextRad;
    for (const light of lights) {
      light.shadow.bias = shadowBias;
      light.shadow.normalBias = shadowNormalBias;
      light.shadow.radius = shadowRadius;
    }
    return Object.freeze({ bias: shadowBias, normalBias: shadowNormalBias, radius: shadowRadius });
  }
  function attachTo(parent) {
    if (state.disposed) return DISPOSED_RESULT;
    if (!parent || typeof parent.add !== 'function') throw new TypeError(label + '.attachTo: Scene/Group(add) 이 필요합니다');
    if (parentRef) detach();
    parent.add(group);
    parentRef = parent;
    return group;
  }
  function detach() {
    if (parentRef && typeof parentRef.remove === 'function') {
      try { parentRef.remove(group); } catch (err) { /* 분리 실패는 dispose 를 막지 않는다 */ }
    }
    parentRef = null;
    return group;
  }
  function stats() {
    return Object.freeze({
      frames: frame, lights: lights.length, cascades,
      resolutions: Object.freeze(cascadeResolutions.slice()),
      cascadeLightMode, activeCascade, mobile, intensity,
      lightIntensities: Object.freeze(lights.map((l) => round6(l.intensity))),
      near, far, lambda, disposed: state.disposed, attached: parentRef !== null,
    });
  }
  function inspect() {
    const lightList = [];
    for (let i = 0; i < lights.length; i += 1) {
      const l = lights[i];
      lightList.push(Object.freeze({
        index: i, name: l.name, mapSize: Object.freeze([l.shadow.mapSize.x, l.shadow.mapSize.y]),
        castShadow: l.castShadow, bias: l.shadow.bias, normalBias: l.shadow.normalBias, radius: l.shadow.radius,
        position: Object.freeze([round6(l.position.x), round6(l.position.y), round6(l.position.z)]),
        target: l.target ? Object.freeze([round6(l.target.position.x), round6(l.target.position.y), round6(l.target.position.z)]) : null,
      }));
    }
    return Object.freeze({
      kind: 'astra_csm_shadow_adapter', name, disposed: state.disposed,
      config: Object.freeze({
        cascades, near, far, lambda, resolution,
        cascadeResolutions: Object.freeze(cascadeResolutions.slice()),
        lightDirection: Object.freeze([lightDirection[0], lightDirection[1], lightDirection[2]]),
        color, intensity, cascadeLightMode, activeCascade, mobile, shadowBias, shadowNormalBias, shadowRadius, depthMargin, boundsMargin,
      }),
      basis, lights: Object.freeze(lightList), lastReport, stats: stats(),
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    detach();
    state.disposed = true;
    let shadowMapsDisposed = 0;
    const lightCount = lights.length;
    for (const light of lights) {
      light.castShadow = false;
      if (light.shadow && light.shadow.map && typeof light.shadow.map.dispose === 'function') {
        try { light.shadow.map.dispose(); shadowMapsDisposed += 1; } catch (err) { /* 해제 실패는 무시 */ }
        light.shadow.map = null;
      }
    }
    if (typeof group.clear === 'function') group.clear();
    else for (const l of lights) group.remove(l);
    lights.length = 0;
    disposeReport = Object.freeze({
      disposed: true, kind: 'astra_csm_shadow_adapter', name,
      lightsCleared: lightCount, shadowMapsDisposed, frames: frame, errors: 0,
    });
    return disposeReport;
  }

  return Object.freeze({
    kind: 'astra_csm_shadow_adapter', name,
    get group() { return group; },
    get lights() { return Object.freeze(lights.slice()); },
    get activated() { return parentRef !== null; },
    get frames() { return frame; },
    get disposed() { return state.disposed; },
    get cascadeLightMode() { return cascadeLightMode; },
    get activeCascade() { return activeCascade; },
    update, setLightDirection, setShadowSettings, attachTo, detach,
    setActiveCascade, setCascadeLightMode,
    stats, inspect, dispose,
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② 리소스 스트림 어댑터 — #515 코디네이터 + #513 서킷 브레이커 격리 + #512 프레임 예산 프로파일링
   ════════════════════════════════════════════════════════════════════════ */
export const STREAM_ADAPTER_OPTION_KEYS = Object.freeze([
  'name', 'concurrency', 'maxPending', 'recoveryThreshold', 'recoveryCooldownMs',
  'profilerCapacity', 'frameBudgetMs', 'maxProfilerLabels', 'clock', 'frameLabel',
]);
export const RESOURCE_SPEC_KEYS = Object.freeze(['kind', 'loader', 'disposer', 'priority', 'isolation', 'meta']);
export const REQUEST_OPTION_KEYS = Object.freeze(['priority']);
export const RESOURCE_KINDS = Object.freeze(['glb', 'texture']);
export const RESOURCE_KIND_SET = Object.freeze({ glb: true, texture: true });

export function createAstraResourceStreamAdapter(streamCoord, recoveryCore, profiler, opts) {
  const label = 'astraResourceStreamAdapter';
  /* ── 주입 모드 판별(네임스페이스 또는 인스턴스) ── */
  let coordMode;
  if (streamCoord && typeof streamCoord.createStreamCoordinator === 'function') coordMode = 'namespace';
  else if (streamCoord && typeof streamCoord.request === 'function' && typeof streamCoord.cancel === 'function'
    && typeof streamCoord.close === 'function' && typeof streamCoord.snapshot === 'function') coordMode = 'instance';
  else throw new TypeError(label + ': streamCoord 는 astra_stream_coordination_v1 네임스페이스 또는 코디네이터 인스턴스여야 합니다');
  let recoveryMode;
  if (recoveryCore && typeof recoveryCore.createRecovery === 'function') recoveryMode = 'namespace';
  else if (recoveryCore && typeof recoveryCore.run === 'function' && typeof recoveryCore.snapshot === 'function'
    && typeof recoveryCore.reset === 'function') recoveryMode = 'instance';
  else throw new TypeError(label + ': recoveryCore 는 astra_runtime_recovery_core_v1 네임스페이스 또는 인스턴스여야 합니다');
  let profilerMode;
  if (profiler && typeof profiler.createProfiler === 'function') profilerMode = 'namespace';
  else if (profiler && typeof profiler.record === 'function' && typeof profiler.measure === 'function'
    && typeof profiler.snapshot === 'function') profilerMode = 'instance';
  else throw new TypeError(label + ': profiler 는 astra_profiling_core_v1 네임스페이스 또는 인스턴스여야 합니다');

  const o = assertOptionKeys(opts, STREAM_ADAPTER_OPTION_KEYS, label);
  const name = readName(o.name, 'astra_resource_stream_adapter', label);
  const concurrency = o.concurrency === undefined ? 2 : readIntRange(o.concurrency, [1, 64], 'concurrency', label);
  const maxPending = o.maxPending === undefined ? 128 : readIntRange(o.maxPending, [1, 10000], 'maxPending', label);
  const recoveryThreshold = o.recoveryThreshold === undefined ? 3 : readIntRange(o.recoveryThreshold, [1, 1024], 'recoveryThreshold', label);
  const recoveryCooldownMs = o.recoveryCooldownMs === undefined ? 1000 : readNumRange(o.recoveryCooldownMs, [0, 1e9], 'recoveryCooldownMs', label);
  const profilerCapacity = o.profilerCapacity === undefined ? 240 : readIntRange(o.profilerCapacity, [1, 10000], 'profilerCapacity', label);
  const frameBudgetMs = o.frameBudgetMs === undefined ? 16.667 : readNumRange(o.frameBudgetMs, [1e-6, 1e6], 'frameBudgetMs', label);
  const maxProfilerLabels = o.maxProfilerLabels === undefined ? 64 : readIntRange(o.maxProfilerLabels, [1, 256], 'maxProfilerLabels', label);
  let clock = null;
  if (o.clock !== undefined) {
    if (typeof o.clock !== 'function') throw new TypeError(label + ': clock 은 함수여야 합니다');
    clock = o.clock;
  }
  const frameLabel = readName(o.frameLabel, 'frame', label);

  const recoveryConfig = { threshold: recoveryThreshold, cooldownMs: recoveryCooldownMs };
  if (clock) recoveryConfig.clock = clock;
  const profilerConfig = { capacity: profilerCapacity, budgetMs: frameBudgetMs, maxLabels: maxProfilerLabels };
  if (clock) profilerConfig.clock = clock;

  let prof;
  if (profilerMode === 'namespace') {
    prof = profiler.createProfiler(profilerConfig);
    if (!prof || typeof prof.record !== 'function' || typeof prof.measure !== 'function' || typeof prof.snapshot !== 'function') {
      throw new TypeError(label + ': createProfiler 인스턴스가 프로파일러 계약을 따르지 않습니다');
    }
  } else prof = profiler;

  const state = { disposed: false };
  const resources = new Map(); // key -> rec
  const inflight = new Map();  // key -> wrapped promise
  const valueRecs = new Map(); // value -> rec (취소 후 도착 값의 disposer 매핑)
  const breakers = new Map();  // isolation -> { run, snapshot, reset }
  const counters = {
    requests: 0, started: 0, resolved: 0, rejected: 0, cancelled: 0, circuitRejected: 0,
    profilerErrors: 0, peakInflight: 0, registered: 0, unregistered: 0,
    disposedValues: 0, disposalErrors: 0, cancelCalls: 0,
  };
  let disposeReport = null;

  /* ── 서킷 브레이커(#513) ── */
  function getBreaker(isolation) {
    const old = breakers.get(isolation);
    if (old) return old;
    let b;
    if (recoveryMode === 'namespace') {
      b = recoveryCore.createRecovery(recoveryConfig);
      if (!b || typeof b.run !== 'function' || typeof b.snapshot !== 'function' || typeof b.reset !== 'function') {
        throw new TypeError(label + ': createRecovery 인스턴스가 복구 코어 계약을 따르지 않습니다');
      }
    } else b = recoveryCore;
    breakers.set(isolation, b);
    return b;
  }
  function makeCircuitError(isolation, kind) {
    const e = new Error(label + ': 서킷 브레이커 열림 (' + isolation + ' · ' + kind + ')');
    e.name = 'AstraCircuitOpenError';
    e.kind = 'circuit-open';
    e.isolation = isolation;
    e.circuitState = kind;
    e.astraCircuit = true;
    return e;
  }
  // 열려 있으면 fast-fail. cooldown 이 지난 뒤 #513 run(()=>true) 이 성공하면 «반열림 시도» 1회 허용.
  function circuitGate(isolation) {
    const b = getBreaker(isolation);
    const snap = b.snapshot();
    if (!snap || snap.open !== true) return { error: null, trial: false };
    const probe = b.run(() => true);
    if (probe && probe.ok === true) return { error: null, trial: true };
    return { error: makeCircuitError(isolation, probe && probe.kind ? probe.kind : 'open'), trial: false };
  }
  function settleSuccess(isolation) {
    const b = getBreaker(isolation);
    try { b.run(() => true); } catch (err) { /* 진단성 리셋 실패는 로드 결과를 바꾸지 않는다 */ }
  }
  function recordFailure(isolation, err, wasTrial) {
    const b = getBreaker(isolation);
    const thrower = () => { throw err; };
    try { b.run(thrower); } catch (e) { /* 무시 */ }
    if (wasTrial) {
      // 반열림 시도가 실패하면 즉시 다시 연다(코어에 half-open 상태가 없어 실패 누적을 채운다).
      for (let i = 0; i < 256 && b.snapshot().open !== true; i += 1) {
        try { b.run(thrower); } catch (e) { break; }
      }
    }
  }

  /* ── 프로파일링(#512) ── */
  function dispatchLabel(kind) { return 'stream.dispatch.' + kind; }
  function waitLabel(kind) { return 'stream.wait.' + kind; }
  function recordSafe(labelText, ms) {
    try { prof.record(labelText, ms); return true; }
    catch (err) { counters.profilerErrors += 1; return false; }
  }
  function clockNow() {
    if (!clock) return null;
    try {
      const t = clock();
      return isFiniteNum(t) ? t : null;
    } catch (err) { return null; }
  }

  /* ── 코디네이터(#515) 내부 load/dispose — 네임스페이스 모드에서 어댑터 소유 코디네이터에만 쓰인다 ── */
  function rememberValueRec(value, rec) {
    if (value !== null && (typeof value === 'object' || typeof value === 'function')) valueRecs.set(value, rec);
  }
  function internalLoad(key) {
    const rec = resources.get(key);
    if (!rec) throw new Error(label + ': 알 수 없는 리소스 키 ' + key);
    const gate = circuitGate(rec.isolation);
    if (gate.error) throw gate.error;
    if (gate.trial) rec.trialOnStart = true;
    rec.loadCount += 1;
    const out = prof.measure(dispatchLabel(rec.kind), () => rec.loader(key));
    if (out && typeof out.then === 'function') {
      return out.then((value) => { rememberValueRec(value, rec); return value; });
    }
    rememberValueRec(out, rec);
    return out;
  }
  function internalDispose(value) {
    counters.disposedValues += 1;
    const rec = valueRecs.get(value);
    if (rec) valueRecs.delete(value);
    if (rec && rec.disposer) {
      try { rec.disposer(value, rec.key); } catch (err) { counters.disposalErrors += 1; }
    }
  }

  let coordinator;
  if (coordMode === 'namespace') {
    coordinator = streamCoord.createStreamCoordinator({ load: internalLoad, dispose: internalDispose, concurrency, maxPending });
    if (!coordinator || typeof coordinator.request !== 'function' || typeof coordinator.cancel !== 'function'
      || typeof coordinator.close !== 'function' || typeof coordinator.snapshot !== 'function') {
      throw new TypeError(label + ': createStreamCoordinator 인스턴스가 코디네이터 계약을 따르지 않습니다');
    }
  } else coordinator = streamCoord;

  /* ── 리소스 등록 ── */
  function register(key, spec) {
    if (state.disposed) return DISPOSED_RESULT;
    if (typeof key !== 'string' || !key.length || key.length > 256) throw new TypeError(label + '.register: key 는 1~256자 문자열이어야 합니다');
    if (resources.has(key)) throw new Error(label + '.register: 이미 등록된 리소스 키 ' + key);
    if (!isPlainObject(spec)) throw new TypeError(label + '.register: 리소스 스펙 객체가 필요합니다');
    const sp = assertOptionKeys(spec, RESOURCE_SPEC_KEYS, label + '.register');
    if (typeof sp.kind !== 'string' || !hasOwn(RESOURCE_KIND_SET, sp.kind)) {
      throw new TypeError(label + '.register: kind 는 ' + RESOURCE_KINDS.join('|') + ' 여야 합니다');
    }
    if (coordMode === 'namespace') {
      if (typeof sp.loader !== 'function') throw new TypeError(label + '.register: loader 함수가 필요합니다');
    } else if (sp.loader !== undefined && typeof sp.loader !== 'function') {
      throw new TypeError(label + '.register: loader 는 함수여야 합니다');
    }
    if (sp.disposer !== undefined && typeof sp.disposer !== 'function') throw new TypeError(label + '.register: disposer 는 함수여야 합니다');
    const priority = sp.priority === undefined ? 0 : readNumRange(sp.priority, [-1e9, 1e9], 'priority', label + '.register');
    const isolation = sp.isolation === undefined ? sp.kind : readName(sp.isolation, sp.kind, label + '.register');
    if (sp.meta !== undefined && !isPlainObject(sp.meta)) throw new TypeError(label + '.register: meta 는 객체여야 합니다');
    getBreaker(isolation); // 등록 시점에 브레이커 생성 가능 여부를 fail-closed 로 확인
    const rec = {
      key, kind: sp.kind, loader: sp.loader || null, disposer: sp.disposer || null,
      isolation, priority, meta: sp.meta ? Object.freeze(Object.assign({}, sp.meta)) : null,
      loaded: false, loadCount: 0, trialOnStart: false, startedAt: null,
    };
    resources.set(key, rec);
    counters.registered += 1;
    return Object.freeze({
      kind: 'astra_stream_resource', key, resourceKind: rec.kind, isolation, priority, meta: rec.meta,
      get loaded() { return rec.loaded; },
      request(options) { return request(key, options); },
      cancel() { return cancel(key); },
      unregister() { return unregister(key); },
    });
  }
  function unregister(key) {
    if (state.disposed) return DISPOSED_RESULT;
    if (!resources.has(key)) return false;
    cancel(key);
    resources.delete(key);
    counters.unregistered += 1;
    return true;
  }

  function readPriority(options, fallback, fnLabel) {
    const ro = assertOptionKeys(options, REQUEST_OPTION_KEYS, fnLabel);
    return ro.priority === undefined ? fallback : readNumRange(ro.priority, [-1e9, 1e9], 'priority', fnLabel);
  }
  function request(key, options) {
    if (state.disposed) return Promise.resolve(DISPOSED_RESULT);
    const rec = resources.get(key);
    if (!rec) throw new TypeError(label + '.request: 등록되지 않은 리소스 키 ' + String(key));
    const priority = readPriority(options, rec.priority, label + '.request');
    counters.requests += 1;
    const existing = inflight.get(key);
    if (existing) return existing;
    const gate = circuitGate(rec.isolation);
    if (gate.error) {
      counters.circuitRejected += 1;
      return Promise.reject(gate.error);
    }
    counters.started += 1;
    rec.trialOnStart = gate.trial;
    rec.startedAt = clockNow();
    let raw;
    try {
      raw = prof.measure(dispatchLabel(rec.kind), () => coordinator.request(key, priority));
    } catch (err) {
      counters.rejected += 1;
      recordFailure(rec.isolation, err, rec.trialOnStart === true);
      throw err;
    }
    let wrapped;
    wrapped = Promise.resolve(raw).then((value) => {
      if (inflight.get(key) === wrapped) inflight.delete(key);
      counters.resolved += 1;
      rec.loaded = true;
      if (valueRecs.get(value) === rec) valueRecs.delete(value);
      settleSuccess(rec.isolation);
      if (clock && rec.startedAt !== null) {
        const t1 = clockNow();
        if (t1 !== null && t1 >= rec.startedAt) recordSafe(waitLabel(rec.kind), t1 - rec.startedAt);
      }
      return value;
    }, (err) => {
      if (inflight.get(key) === wrapped) inflight.delete(key);
      const msg = errMessage(err);
      if (msg === 'cancelled' || msg === 'cancellation pending') {
        counters.cancelled += 1;
        throw err;
      }
      if (err && err.astraCircuit === true) {
        counters.circuitRejected += 1;
        throw err;
      }
      counters.rejected += 1;
      recordFailure(rec.isolation, err, rec.trialOnStart === true);
      if (clock && rec.startedAt !== null) {
        const t1 = clockNow();
        if (t1 !== null && t1 >= rec.startedAt) recordSafe(waitLabel(rec.kind), t1 - rec.startedAt);
      }
      throw err;
    });
    inflight.set(key, wrapped);
    if (inflight.size > counters.peakInflight) counters.peakInflight = inflight.size;
    return wrapped;
  }
  function load(key, spec, options) {
    if (state.disposed) return Promise.resolve(DISPOSED_RESULT);
    if (typeof key !== 'string' || !key.length) throw new TypeError(label + '.load: key 가 필요합니다');
    if (!resources.has(key)) register(key, spec);
    return request(key, options);
  }
  function requestMany(keys, options) {
    if (state.disposed) return Promise.resolve(DISPOSED_RESULT);
    if (!Array.isArray(keys) || keys.length === 0) throw new TypeError(label + '.requestMany: 비어 있지 않은 key 배열이 필요합니다');
    if (keys.length > 10000) throw new RangeError(label + '.requestMany: key 가 너무 많습니다');
    const list = [];
    for (let i = 0; i < keys.length; i += 1) list.push(request(keys[i], options));
    return Promise.allSettled(list);
  }

  function cancel(key) {
    if (state.disposed) return DISPOSED_RESULT;
    if (typeof key !== 'string' || !key.length) return false;
    const ok = coordinator.cancel(key);
    if (ok) counters.cancelCalls += 1;
    return ok;
  }
  function cancelIsolation(isolation) {
    if (state.disposed) return DISPOSED_RESULT;
    let n = 0;
    for (const key of Array.from(inflight.keys())) {
      const rec = resources.get(key);
      if (rec && rec.isolation === isolation && coordinator.cancel(key)) {
        counters.cancelCalls += 1;
        n += 1;
      }
    }
    return n;
  }
  function cancelAll() {
    if (state.disposed) return DISPOSED_RESULT;
    let n = 0;
    for (const key of Array.from(inflight.keys())) {
      if (coordinator.cancel(key)) { counters.cancelCalls += 1; n += 1; }
    }
    return n;
  }

  /* ── 프레임 예산 계측(#512) ── */
  function measureFrame(fn) {
    if (state.disposed) return DISPOSED_RESULT;
    if (typeof fn !== 'function') throw new TypeError(label + '.measureFrame: fn 함수가 필요합니다');
    return prof.measure(frameLabel, fn);
  }
  function recordFrame(ms) {
    if (state.disposed) return DISPOSED_RESULT;
    if (!isFiniteNum(ms) || ms < 0) throw new TypeError(label + '.recordFrame: ms 는 0 이상의 유한한 수여야 합니다');
    return recordSafe(frameLabel, ms);
  }
  function profilerSnapshot() {
    try {
      const s = prof.snapshot();
      return Object.freeze((s || []).map((e) => Object.freeze(Object.assign({}, e))));
    } catch (err) { return Object.freeze([]); }
  }
  function frameReport() {
    const snap = profilerSnapshot();
    let sample = null;
    let labelCount = snap.length;
    for (let i = 0; i < snap.length; i += 1) if (snap[i].label === frameLabel) sample = snap[i];
    return Object.freeze({ label: frameLabel, budgetMs: frameBudgetMs, sample, labels: labelCount });
  }

  function circuits() {
    const out = {};
    for (const iso of breakers.keys()) {
      const s = getBreaker(iso).snapshot();
      out[iso] = Object.freeze({ failures: s.failures, open: s.open === true, busy: s.busy === true });
    }
    return Object.freeze(out);
  }
  function resetCircuit(isolation) {
    if (state.disposed) return DISPOSED_RESULT;
    if (typeof isolation !== 'string' || !breakers.has(isolation)) return false;
    return getBreaker(isolation).reset() === true;
  }
  function resetAllCircuits() {
    if (state.disposed) return DISPOSED_RESULT;
    let n = 0;
    for (const iso of breakers.keys()) if (getBreaker(iso).reset() === true) n += 1;
    return n;
  }

  function stats() {
    return Object.freeze({
      requests: counters.requests, started: counters.started, resolved: counters.resolved,
      rejected: counters.rejected, cancelled: counters.cancelled, circuitRejected: counters.circuitRejected,
      cancelCalls: counters.cancelCalls, profilerErrors: counters.profilerErrors,
      peakInflight: counters.peakInflight, inflight: inflight.size,
      registered: counters.registered, unregistered: counters.unregistered, resources: resources.size,
      disposedValues: counters.disposedValues, disposalErrors: counters.disposalErrors,
      coordinators: { owned: coordMode === 'namespace', closed: coordinator.snapshot().closed === true },
      disposed: state.disposed,
    });
  }
  function inspect() {
    const resList = [];
    for (const rec of resources.values()) {
      resList.push(Object.freeze({
        key: rec.key, kind: rec.kind, isolation: rec.isolation, priority: rec.priority,
        loaded: rec.loaded, loadCount: rec.loadCount, meta: rec.meta,
      }));
    }
    let coordSnap = null;
    try {
      const s = coordinator.snapshot();
      coordSnap = Object.freeze({ active: s.active, pending: s.pending, closed: s.closed });
    } catch (err) { coordSnap = null; }
    return Object.freeze({
      kind: 'astra_resource_stream_adapter', name, disposed: state.disposed,
      modes: Object.freeze({ coordinator: coordMode, recovery: recoveryMode, profiler: profilerMode }),
      config: Object.freeze({
        concurrency, maxPending, recoveryThreshold, recoveryCooldownMs,
        profilerCapacity, frameBudgetMs, maxProfilerLabels, frameLabel, hasClock: clock !== null,
      }),
      coordinator: coordSnap,
      circuits: circuits(),
      profiler: profilerSnapshot(),
      frame: frameReport(),
      resources: Object.freeze(resList),
      stats: stats(),
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    state.disposed = true;
    let closeError = null;
    try { coordinator.close(); } catch (err) { closeError = errMessage(err); }
    const resourcesCleared = resources.size;
    resources.clear();
    inflight.clear();
    valueRecs.clear();
    breakers.clear();
    disposeReport = Object.freeze({
      disposed: true, kind: 'astra_resource_stream_adapter', name,
      resourcesCleared,
      resolved: counters.resolved, rejected: counters.rejected,
      cancelled: counters.cancelled, circuitRejected: counters.circuitRejected,
      profilerErrors: counters.profilerErrors,
      coordinatorClosed: closeError === null, closeError,
    });
    return disposeReport;
  }

  return Object.freeze({
    kind: 'astra_resource_stream_adapter', name,
    get disposed() { return state.disposed; },
    register, unregister, request, load, requestMany,
    cancel, cancelIsolation, cancelAll,
    measureFrame, recordFrame, frameReport, profilerSnapshot,
    circuits, resetCircuit, resetAllCircuits,
    stats, inspect, dispose,
  });
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const AstraCsmShadowAdapterV49 = Object.freeze({
  id: 'AstraCsmShadowAdapterV49',
  create: createAstraCsmShadowAdapter,
  resolutionPresets: CSM_RESOLUTION_PRESETS,
  cascadeLightModes: CSM_CASCADE_LIGHT_MODES,
  mobileMaxShadowResolution: CSM_MOBILE_MAX_SHADOW_RESOLUTION,
  desktopMaxShadowResolution: CSM_DESKTOP_MAX_SHADOW_RESOLUTION,
  computeCascadeSplits, snapShadowBoundsToTexel,
  coreId: ASTRA_CORE_IDS.shadowPlanner,
});
export const AstraResourceStreamAdapterV49 = Object.freeze({
  id: 'AstraResourceStreamAdapterV49',
  create: createAstraResourceStreamAdapter,
  resourceKinds: RESOURCE_KINDS,
  coreIds: Object.freeze({
    streamCoordination: ASTRA_CORE_IDS.streamCoordination,
    runtimeRecovery: ASTRA_CORE_IDS.runtimeRecovery,
    profilingCore: ASTRA_CORE_IDS.profilingCore,
  }),
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'lighting', deps: ADAPTER_DEPENDENCY_IDS });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0,
  renderTargetsAllocatedByAdapter: 0,
  extraLights: 3,
  shadowMaps: 3,
  cascadeResolutions: Object.freeze([1024, 512, 256]),
  drawCallsAdded: 0,
  mainPassDrawCallsAdded: 0,
  shadowPassCascades: 3,
  shadowPassDrawCallsPerCasterPerCascade: 1,
  defaultShadowPassDrawCallsPerCaster: 1,
  maxShadowPassDrawCallsPerCaster: 3,
  shadowPassNote: '메인 패스 추가 드로우콜 0. 섀도 패스는 그림자 캐스터당 활성 캐스케이드 수만큼 드로우콜이 든다 — 기본 cascadeLightMode="active" 는 활성 캐스케이드 1개만 castShadow(캐스터당 1회), "split"/"full" 은 캐스케이드 수만큼(기본 3회, 최대 4회).',
  maxCascades: 4,
  maxShadowResolution: 8192,
  desktopMaxShadowResolution: 8192,
  mobileMaxShadowResolution: 2048,
  mobileResolutionPreset: CSM_RESOLUTION_PRESETS.mobile,
  maxStreamConcurrency: 2,
  maxPendingRequests: 128,
  resourceKinds: 2,
  profilerCapacity: 240,
  frameBudgetMs: 16.667,
  maxProfilerLabels: 64,
  recoveryThreshold: 3,
  recoveryCooldownMs: 1000,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  CSM_ADAPTER_OPTION_KEYS, SHADOW_SETTING_KEYS, SPLIT_CONFIG_KEYS, SNAP_CONFIG_KEYS, CSM_UPDATE_OPTION_KEYS,
  CSM_CASCADE_LIGHT_MODES, CSM_MOBILE_MAX_SHADOW_RESOLUTION, CSM_DESKTOP_MAX_SHADOW_RESOLUTION,
  DEFAULT_LIGHT_DIRECTION, CSM_RESOLUTION_PRESETS,
  STREAM_ADAPTER_OPTION_KEYS, RESOURCE_SPEC_KEYS, REQUEST_OPTION_KEYS, RESOURCE_KINDS,
  computeCascadeSplits, snapShadowBoundsToTexel,
  createAstraCsmShadowAdapter, createAstraResourceStreamAdapter,
  AstraCsmShadowAdapterV49, AstraResourceStreamAdapterV49,
});
export default DEFAULT_EXPORT;
