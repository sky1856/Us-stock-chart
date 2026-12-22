// darkchoco_astra_melee_ccd_adapter_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.21 (차기 23탄)
//   「ASTRA Advanced CCD v1(#514 moving capsule endpoints) · ASTRA Engine Integration QA v1(#516 리허설) ↔
//     다크초코 v4.9 근접 무기 휘두르기(대검/도끼/보스 철퇴)·돌진/구르기 캡슐 충돌 실전 어댑터」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~22탄/모바일/astra 코어 파일 무수정 ·
// import 없는(Three.js · 코어 모듈을 인자로 주입받는) 독립 어댑터 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(추가 0MB) · 라이트/드로우콜 0 · Math.random 없음 · DOM 없음 · 타이머 없음 · 결정론.
//
//  이 모듈은 새 렌더러/물리가 아니라, main 에 병합된 ASTRA 코어 2종의 계약 위에서 v4.9 근접 전투 스윕을
//  안전하게 연결하는 «접착제» 다.  코어 네임스페이스는 호주가 주입한다:
//    · #514 astra_advanced_ccd_v1.mjs                       → sweepMovingCapsule (이동 구간 캡슐 보수적 CCD)
//    · #516 qa/astra_engine_integration_rehearsal_v1.mjs    → rehearseEngine (5코어 통합 리허설)
//
//  ■ ① AstraMeleeSweepAdapter — createAstraMeleeSweepAdapter(THREE, advCcd, opts)
//    · 캐릭터/보스 손목~검끝 두 본(Bone/Object3D)의 «이전 프레임(A0, B0) → 현재 프레임(A1, B1)» 이동 선분 캡슐을
//      #514 sweepMovingCapsule 에 넘겨, 60fps 미만·고속 휘두르기에서도 적중 누락(tunneling) 없이 «최초 접촉»을 잡는다.
//    · #514 코어 계약: sweepMovingCapsule 은 「정확한 TOI」가 아니라 «가능 접촉 구간» {kind:'possible'|'clear'|'budget', lo, hi}
//      를 반환하고, 미해결(budget) 구간은 막거나 더 정련해야 한다고 명시한다.  어댑터는 이 계약을 그대로 지켜:
//        ① 코어로 보수적 구간 [lo, hi] 를 받는다(kind clear → 접촉 없음 · budget → 상한 노드로 자동 재시도).
//        ② 구간 안에서 어댑터의 «정밀 거리 함수»(점-선분 / 선분-선분)를 결정론적 스캔 + 이분법으로 정련해
//           최초 접촉 시간 t ∈ [0,1] · 접촉 구간 [tEnter, tExit] · 피격점(hitPoint) · 블레이드점 · 법선 · 최소 거리를 계산한다.
//        ③ 재시도 후에도 budget 이면 fail-closed: status:'unresolved' · blocked:true (접촉으로 단정하지 않는다).
//    · 무기 추적: registerWeapon(id, {wrist, tip, bladeRadius?, meta?}) → captureFrame() 이 매 프레임
//        손목·검끝의 월드 위치를 읽어 prev→curr 이동 캡슐을 만든다.  본 없이 setWeaponCapsule(id, {a0,a1,b0,b1,bladeRadius?})
//        로 직접 포즈를 넣을 수도 있다. (Object3D · {position} · [x,y,z] 모두 허용)
//    · 대상: registerTarget(id, {object, radius, priority?, active?, meta?}) + captureFrame() 으로 이동 구형 표적을
//        자동 추적하거나, sweepWeapon(id, targets, opts) 에 인라인 표적 [{id, p0, p1, radius, priority?, active?, meta?}] 을 넘긴다.
//        코어에는 p0→p1 이동 구체(반지름 = 대상 반지름 + bladeRadius)와 a0→a1/b0→b1 이동 캡슐을 그대로 넘긴다.
//    · 다중 적 우선순위: 적중을 «최초 접촉 시간 t 오름차순»(1e-9 동률 구간) → «priority 내림차순» → «거리 오름차순» →
//        «대상 id 오름차순» 으로 정렬한다.  best = hits[0] · maxHits 로 상한(기본 8, 0=무제한).
//    · 캡슐-캡슐: sweepCapsuleVsCapsule(attacker, defender, opts) · sweepWeaponVsCapsule(weaponId, defender, opts)
//        — 보스 철퇴 이동 캡슐 vs 구르기(돌진) 방어 캡슐.  #514 로 방어 캡슐 중심선을 캡슐Samples 개 구체로 보수적 피복
//        (간격/2 만큼 반지름 가산) 후, 합집합 구간 안에서 선분-선분 정밀 거리로 최초 접촉 t·양쪽 접촉점·법선을 정련한다.
//    · 조작: captureFrame · setWeaponCapsule · getWeaponPose · setTargetPose · setTargetActive · unregisterWeapon ·
//        unregisterTarget · clearTargets · sweepWeapon · sweepWeaponVsCapsule · sweepCapsuleVsCapsule ·
//        stats · inspect · dispose (멱등 — 등록 정리 · 이후 호출 fail-closed).
//    · 기본값: tolerance 1e-5 · maxNodes 4096 · autoRefine true · maxRefineNodes 65536 · refineSamples 64 ·
//        contactEpsilon 1e-7 · maxHits 8 · maxWeapons 64 · maxTargets 128 · capsuleSamples 5.  옵션은 fail-closed.
//
//  ■ ② 통합 리허설 브리지 — runEngineRehearsalWithAdapters(rehearsal, cores, opts)
//    · #516 rehearseEngine 이 요구하는 5코어 함수(recordReplay · verifyReplay · createProfiler · createRecovery ·
//      sweepMovingCapsule · createStreamCoordinator)를 cores 에서 정규화해 넘기고 리허설을 실행한다.
//    · 이어서 어댑터 계약을 같은 코어 인스턴스로 검증한다: 알려진 접촉 구간(#516 기하 → t≈0.45 · [0.45,0.55]) ·
//      분리(clear) · budget 미해결 보수 차단 · 고속 스윕 뚫림(tunneling) 차단 · 보스 철퇴 vs 구르기 캡슐 ·
//      다중 적 우선순위 · Object3D 본 프레임 캡처 · 코어 실제 호출 횟수 · dispose 멱등.
//    · 반환(동결): { ok, totalChecks, rehearsalChecks, adapterChecks, failed[], checks[], core, adapterCoreCalls, rehearsal, dispose }.
//
//  ■ ③ 통합 메타: BLOCK_META { id, version, kind:'combat', deps: ADAPTER_DEPENDENCY_IDS(#514 Advanced CCD · #516 Engine Integration QA) } ·
//      BUDGET_META(어댑터 자체 부하 0 · 상한/기본값). dispose 이후 「동작」 메서드는 모두 DISPOSED_RESULT({ ok:false, reason:'disposed' })
//      를 반환한다(MUSE REVIEW #7936312505 반영: deps 정합 · dispose 호출 규약 통일).
//
//  ■ 검증: qa/test_darkchoco_v49_part23.js (실제 r147 three.min.js + main 의 #514/#516 코어 실연동 계약 테스트) ·
//          qa/v49_part23_preview.html + qa/smoke_darkchoco_v49_part23.py (Playwright WebGL2 실렌더 스모크) ·
//          python3 qa/lint_modules.py.
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_astra_melee_ccd_adapter_v49';
export const MODULE_VERSION = '49.21.0';

export const ASTRA_CORE_IDS = Object.freeze({
  advancedCcd: 'astra_advanced_ccd_v1',
  engineIntegrationQa: 'astra_engine_integration_rehearsal_v1',
});
export const ADAPTER_DEPENDENCY_IDS = Object.freeze([
  ASTRA_CORE_IDS.advancedCcd, ASTRA_CORE_IDS.engineIntegrationQa,
]);
/** dispose 이후 「동작」 메서드가 공통으로 반환하는 동결 결과(다크초코 아스트라 어댑터 5종 공통 규약). */
export const DISPOSED_RESULT = Object.freeze({ ok: false, reason: 'disposed' });

/* ════════════════════════════════════════════════════════════════════════
   공용 검증·수학 유틸 (v4.9 모듈 규격과 동일 — fail-closed · 결정론)
   ════════════════════════════════════════════════════════════════════════ */
const MAX_COORD = 1e6;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const cleanZero = (n) => (n === 0 ? 0 : n);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const errMessage = (e) => String(e && e.message !== undefined ? e.message : e).slice(0, 240);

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
function readBool(v, fallback, name, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
function requireId(v, label) {
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': id 는 1~64자 문자열이어야 합니다');
  return v;
}
function assertCore(core, fns, label) {
  if (!core || (typeof core !== 'object' && typeof core !== 'function')) throw new TypeError(label + ': 코어 모듈을 주입해야 합니다');
  for (const k of fns) if (typeof core[k] !== 'function') throw new TypeError(label + ': 코어에 ' + k + ' 함수가 필요합니다');
}

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const freezeVec = (v) => Object.freeze([cleanZero(round6(v[0])), cleanZero(round6(v[1])), cleanZero(round6(v[2]))]);
const freezeRawVec = (v) => Object.freeze([cleanZero(v[0]), cleanZero(v[1]), cleanZero(v[2])]);

function readVec3(v, name, label) {
  if (!Array.isArray(v) || v.length !== 3) throw new TypeError(label + ': ' + name + ' 는 [x,y,z] 배열이어야 합니다');
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNum(v[i])) throw new TypeError(label + ': ' + name + '[' + i + '] 가 유한한 수가 아닙니다');
    if (Math.abs(v[i]) > MAX_COORD) throw new RangeError(label + ': ' + name + '[' + i + '] 범위 초과');
  }
  return [cleanZero(v[0]), cleanZero(v[1]), cleanZero(v[2])];
}

/** 점 p 에서 선분 a-b 까지 최근접점과 거리(0 길이 선분 = 점). */
export function pointSegmentClosest(p, a, b) {
  const ab = sub3(b, a);
  const ap = sub3(p, a);
  const ee = dot3(ab, ab);
  const u = ee > 1e-24 ? clamp(dot3(ap, ab) / ee, 0, 1) : 0;
  const point = add3(a, scale3(ab, u));
  return { point, u, distance: dist3(p, point) };
}

/** 두 선분의 최근접점 쌍(거리 최소). 한쪽이 점이어도 동작. */
export function segmentSegmentClosest(p1, q1, p2, q2) {
  const d1 = sub3(q1, p1);
  const d2 = sub3(q2, p2);
  const r = sub3(p1, p2);
  const a = dot3(d1, d1);
  const e = dot3(d2, d2);
  const f = dot3(d2, r);
  const EPS = 1e-12;
  let s;
  let t;
  if (a <= EPS && e <= EPS) {
    s = 0; t = 0;
  } else if (a <= EPS) {
    s = 0; t = clamp(f / e, 0, 1);
  } else {
    const c = dot3(d1, r);
    if (e <= EPS) {
      t = 0; s = clamp(-c / a, 0, 1);
    } else {
      const b = dot3(d1, d2);
      const denom = a * e - b * b;
      s = denom !== 0 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  const c1 = add3(p1, scale3(d1, s));
  const c2 = add3(p2, scale3(d2, t));
  return { distance: dist3(c1, c2), c1, c2, s, t };
}

/** Object3D(Bone) · {position} · [x,y,z] 에서 월드 위치를 읽는다(삼각함수·할당 없음 — Object3D 행렬만 갱신). */
function readWorldPosition(input, label) {
  if (Array.isArray(input)) return readVec3(input, 'position', label);
  if (!input || typeof input !== 'object') throw new TypeError(label + ': Object3D(또는 {position} · [x,y,z]) 이 필요합니다');
  if (input.matrixWorld && input.matrixWorld.elements && typeof input.updateWorldMatrix === 'function') {
    input.updateWorldMatrix(true, false);
    const e = input.matrixWorld.elements;
    const x = e[12]; const y = e[13]; const z = e[14];
    if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z) || Math.abs(x) > MAX_COORD || Math.abs(y) > MAX_COORD || Math.abs(z) > MAX_COORD) {
      throw new RangeError(label + ': Object3D 월드 좌표가 유효하지 않습니다');
    }
    return [cleanZero(x), cleanZero(y), cleanZero(z)];
  }
  const p = input.position && isFiniteNum(input.position.x) ? input.position : input;
  if (!isFiniteNum(p.x) || !isFiniteNum(p.y) || !isFiniteNum(p.z)) {
    throw new TypeError(label + ': Object3D 또는 {position:{x,y,z}} · [x,y,z] 가 필요합니다');
  }
  if (Math.abs(p.x) > MAX_COORD || Math.abs(p.y) > MAX_COORD || Math.abs(p.z) > MAX_COORD) throw new RangeError(label + ': 좌표 범위 초과');
  return [cleanZero(p.x), cleanZero(p.y), cleanZero(p.z)];
}

/* ════════════════════════════════════════════════════════════════════════
   스펙 · 프리셋 · 옵션 키 (전부 동결 · fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
/** 무기 프리셋 — 손목~검끝 위치는 본이 주므로 여기서는 «블레이드 접촉 반지름» 기본값만 제공한다. */
export const WEAPON_PRESETS = Object.freeze({
  greatsword: Object.freeze({ kind: 'greatsword', bladeRadius: 0.085, note: '대검 — 넓은 호 · 두꺼운 블레이드' }),
  axe: Object.freeze({ kind: 'axe', bladeRadius: 0.16, note: '도끼 — 외날 머리 · 접촉 반지름 큼' }),
  bossMace: Object.freeze({ kind: 'bossMace', bladeRadius: 0.28, note: '보스 철퇴 — 두꺼운 자루+머리 · 느리고 큰 스윕' }),
});
export const WEAPON_PRESET_NAMES = Object.freeze(Object.keys(WEAPON_PRESETS));

export const MELEE_ADAPTER_OPTION_KEYS = Object.freeze([
  'name', 'tolerance', 'maxNodes', 'autoRefine', 'maxRefineNodes', 'refineSamples',
  'contactEpsilon', 'maxHits', 'maxWeapons', 'maxTargets', 'capsuleSamples',
]);
export const WEAPON_SPEC_KEYS = Object.freeze(['wrist', 'tip', 'bladeRadius', 'meta']);
export const WEAPON_CAPSULE_KEYS = Object.freeze(['a0', 'a1', 'b0', 'b1', 'bladeRadius']);
export const TARGET_REGISTER_KEYS = Object.freeze(['object', 'radius', 'priority', 'active', 'meta']);
export const TARGET_INLINE_KEYS = Object.freeze(['id', 'p0', 'p1', 'radius', 'priority', 'active', 'meta']);
export const TARGET_POSE_KEYS = Object.freeze(['p0', 'p1']);
export const CAPSULE_SPEC_KEYS = Object.freeze(['a0', 'a1', 'b0', 'b1', 'radius']);
export const SWEEP_QUERY_KEYS = Object.freeze(['tolerance', 'maxNodes', 'autoRefine', 'maxRefineNodes', 'refineSamples', 'maxHits', 'includeMisses']);
export const CAPSULE_SWEEP_OPTION_KEYS = Object.freeze(['tolerance', 'maxNodes', 'autoRefine', 'maxRefineNodes', 'refineSamples', 'capsuleSamples', 'contactEpsilon']);
export const REHEARSAL_OPTION_KEYS = Object.freeze(['tolerance', 'maxNodes', 'verifyAdapter']);

const SWEEP_CONFIG_KEYS = Object.freeze(['tolerance', 'maxNodes', 'autoRefine', 'maxRefineNodes', 'refineSamples', 'contactEpsilon']);
const CAPSULE_CONFIG_KEYS = Object.freeze(['tolerance', 'maxNodes', 'autoRefine', 'maxRefineNodes', 'refineSamples', 'contactEpsilon', 'capsuleSamples']);

function readSweepConfig(opts, label, base) {
  const o = assertOptionKeys(opts, base.capsule ? CAPSULE_CONFIG_KEYS : SWEEP_CONFIG_KEYS, label);
  const tolerance = o.tolerance === undefined ? base.tolerance : readNumRange(o.tolerance, [1e-9, 1], 'tolerance', label);
  const maxNodes = o.maxNodes === undefined ? base.maxNodes : readIntRange(o.maxNodes, [1, 100000], 'maxNodes', label);
  const autoRefine = readBool(o.autoRefine, base.autoRefine, 'autoRefine', label);
  const maxRefineNodes = o.maxRefineNodes === undefined ? base.maxRefineNodes : readIntRange(o.maxRefineNodes, [1, 100000], 'maxRefineNodes', label);
  const refineSamples = o.refineSamples === undefined ? base.refineSamples : readIntRange(o.refineSamples, [8, 512], 'refineSamples', label);
  const contactEpsilon = o.contactEpsilon === undefined ? base.contactEpsilon : readNumRange(o.contactEpsilon, [0, 1e-2], 'contactEpsilon', label);
  const out = { tolerance, maxNodes, autoRefine, maxRefineNodes: Math.max(maxRefineNodes, maxNodes), refineSamples, contactEpsilon };
  if (base.capsule) {
    out.capsuleSamples = o.capsuleSamples === undefined ? base.capsuleSamples : readIntRange(o.capsuleSamples, [2, 17], 'capsuleSamples', label);
  }
  return out;
}

function readCapsuleSpec(spec, label) {
  if (!isPlainObject(spec)) throw new TypeError(label + ': {a0,a1,b0,b1,radius} 객체가 필요합니다');
  for (const k of Object.keys(spec)) if (CAPSULE_SPEC_KEYS.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 키 ' + k);
  const a0 = readVec3(spec.a0, 'a0', label);
  const a1 = readVec3(spec.a1, 'a1', label);
  const b0 = readVec3(spec.b0, 'b0', label);
  const b1 = readVec3(spec.b1, 'b1', label);
  const radius = readNumRange(spec.radius, [0, MAX_COORD], 'radius', label);
  return { a0, a1, b0, b1, radius };
}

function readTargetGeometry(target, label) {
  if (!isPlainObject(target)) throw new TypeError(label + ': 대상 객체가 필요합니다');
  for (const k of Object.keys(target)) if (TARGET_INLINE_KEYS.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 키 ' + k);
  const p0 = readVec3(target.p0, 'p0', label);
  const p1 = readVec3(target.p1, 'p1', label);
  const radius = readNumRange(target.radius, [0, MAX_COORD], 'radius', label);
  const priority = target.priority === undefined ? 0 : readNumRange(target.priority, [-MAX_COORD, MAX_COORD], 'priority', label);
  let id = null;
  if (target.id !== undefined) id = requireId(target.id, label);
  return { id, p0, p1, radius, priority };
}

/* ════════════════════════════════════════════════════════════════════════
   코어 호출 · 정밀화 (보수 구간 → 최초 접촉 t · 접촉 구간 · 피격점)
   ════════════════════════════════════════════════════════════════════════ */
function callCoreWithRetries(advCcd, args, cfg) {
  let nodes = cfg.maxNodes;
  let calls = 0;
  let retries = 0;
  let res = advCcd.sweepMovingCapsule({ ...args, maxNodes: nodes });
  calls += 1;
  validateCoreResult(res, 'sweepMovingCapsule');
  while (res.kind === 'budget' && cfg.autoRefine && nodes < cfg.maxRefineNodes) {
    nodes = Math.min(cfg.maxRefineNodes, nodes * 4);
    res = advCcd.sweepMovingCapsule({ ...args, maxNodes: nodes });
    calls += 1; retries += 1;
    validateCoreResult(res, 'sweepMovingCapsule');
  }
  return { res, nodes, calls, retries };
}
function validateCoreResult(res, label) {
  if (!res || typeof res !== 'object') throw new TypeError(label + ': 코어 결과가 객체가 아닙니다');
  if (res.kind !== 'possible' && res.kind !== 'clear' && res.kind !== 'budget') throw new TypeError(label + ': 알 수 없는 코어 kind ' + res.kind);
  if (res.kind === 'possible' || res.kind === 'budget') {
    if (!isFiniteNum(res.lo) || !isFiniteNum(res.hi)) throw new TypeError(label + ': 코어 구간 lo/hi 가 유한한 수가 아닙니다');
  }
}

/**
 * #514 sweepMovingCapsule 과 같은 보수적 분기한정(좌측 우선 DFS · Lipschitz 하한)을 «정밀 거리 함수» 위에서 돌린다.
 * 캡슐-캡슐에서 #514 의 보수 피복 구간(넓힌 반지름이라 더 이른 하한) 뒤에 실제 접촉이 오는 경우를 정확히 잡기 위함이다.
 */
function branchAndBoundEarliest(distanceAt, radius, start, speedBound, cfg) {
  const pad = 1e-8;
  const tol = cfg.tolerance;
  let nodes = cfg.maxNodes;
  let calls = 0;
  let retries = 0;
  const run = (budget) => {
    let count = 0;
    const stack = [[clamp01(start), 1]];
    while (stack.length) {
      const [lo, hi] = stack.pop();
      if (count >= budget) return { kind: 'budget', lo, hi: 1, count };
      count += 1;
      const mid = (lo + hi) * 0.5;
      if (distanceAt(mid) - speedBound * (hi - lo) * 0.5 > radius + pad) continue;
      if (hi - lo <= tol) return { kind: 'possible', lo, hi, count };
      stack.push([mid, hi]);
      stack.push([lo, mid]);
    }
    return { kind: 'clear', count };
  };
  let res = run(nodes);
  calls += 1;
  while (res.kind === 'budget' && cfg.autoRefine && nodes < cfg.maxRefineNodes) {
    nodes = Math.min(cfg.maxRefineNodes, nodes * 4);
    res = run(nodes);
    calls += 1; retries += 1;
  }
  return { res, calls, retries, exactNodes: res.count };
}

/**
 * 정밀 거리 함수 위에서 «최초 접촉»을 찾는다: 보수 분기한정 → 구간 정련 → (보수 여유로 스친 가짜 양성이면)
 * 그 구간 끝(hi)부터 다시 분기한정. #514 처럼 «미해결은 막는다» — 반복 상한 초과/budget 은 unresolved(fail-closed).
 */
function searchEarliestContact(distanceAt, radius, start, speedBound, cfg) {
  let cursor = clamp01(start);
  let bnbCalls = 0;
  let budgetRetries = 0;
  let exactNodes = 0;
  let lastMin = Infinity;
  for (let iter = 0; iter < 32; iter += 1) {
    const bnb = branchAndBoundEarliest(distanceAt, radius, cursor, speedBound, cfg);
    bnbCalls += bnb.calls; budgetRetries += bnb.retries; exactNodes += bnb.exactNodes;
    if (bnb.res.kind === 'budget') return { status: 'unresolved', bnbCalls, budgetRetries, exactNodes };
    if (bnb.res.kind === 'clear') return { status: 'miss', minDistance: lastMin, bnbCalls, budgetRetries, exactNodes };
    const lo = clamp01(bnb.res.lo);
    const hi = clamp01(Math.max(bnb.res.hi, bnb.res.lo));
    const ref = refineContact(distanceAt, radius, lo, hi, cfg);
    if (isFiniteNum(ref.minDistance) && ref.minDistance < lastMin) lastMin = ref.minDistance;
    if (ref.contact) return { status: 'hit', refined: ref, bracket: [lo, hi], bnbCalls, budgetRetries, exactNodes };
    if (hi >= 1) return { status: 'miss', minDistance: lastMin, bnbCalls, budgetRetries, exactNodes };
    cursor = hi;
  }
  return { status: 'unresolved', bnbCalls, budgetRetries, exactNodes };
}

/**
 * 코어가 준 보수 구간 [lo,hi] 안에서 «정밀 거리 함수» distanceAt(t) 로 최초 접촉을 정련한다.
 * 접촉이 없으면(코어 보수 여유로 인한 근접 스침) contact:false + minDistance.
 */
function refineContact(distanceAt, radius, lo, hi, cfg) {
  const eps = cfg.contactEpsilon;
  const wLo = clamp01(lo);
  const wHi = clamp01(hi < wLo ? wLo : hi);
  const N = cfg.refineSamples;
  const ts = new Array(N + 1);
  const ds = new Array(N + 1);
  let minD = Infinity;
  let minIdx = 0;
  let insideIdx = -1;
  for (let i = 0; i <= N; i += 1) {
    const t = wLo + (wHi - wLo) * (i / N);
    const d = distanceAt(t);
    ts[i] = t; ds[i] = d;
    if (d < minD) { minD = d; minIdx = i; }
    if (insideIdx < 0 && d <= radius + eps) insideIdx = i;
  }
  // 표본 사이에 스치는 접촉(tangent)까지 잡기 위해 최소 표본 주변을 황금분할로 한 번 더 좁힌다.
  if (insideIdx < 0) {
    const a = ts[Math.max(0, minIdx - 1)];
    const b = ts[Math.min(N, minIdx + 1)];
    if (b > a) {
      let gl = a; let gr = b;
      const phi = 0.6180339887498949;
      let x1 = gr - (gr - gl) * phi;
      let x2 = gl + (gr - gl) * phi;
      let f1 = distanceAt(x1);
      let f2 = distanceAt(x2);
      for (let k = 0; k < 40 && gr - gl > 1e-15; k += 1) {
        if (f1 < f2) { gr = x2; x2 = x1; f2 = f1; x1 = gr - (gr - gl) * phi; f1 = distanceAt(x1); } else { gl = x1; x1 = x2; f1 = f2; x2 = gl + (gr - gl) * phi; f2 = distanceAt(x2); }
      }
      const tm = (gl + gr) * 0.5;
      const dm = distanceAt(tm);
      if (dm < minD) { minD = dm; minIdx = -1; ts.push(tm); ds.push(dm); }
      if (dm <= radius + eps && insideIdx < 0) {
        // a 와 tm 사이(또는 tm 과 b 사이)에서 처음 들어오는 지점을 이분법으로 찾는다.
        let outT = a; let inT = tm;
        if (distanceAt(a) <= radius + eps) { outT = Math.max(0, a - (b - a)); inT = a; }
        if (distanceAt(outT) <= radius + eps) {
          return finishContact(distanceAt, radius, eps, outT, N, cfg);
        }
        for (let k = 0; k < 48; k += 1) {
          const m = (outT + inT) * 0.5;
          if (distanceAt(m) <= radius + eps) inT = m; else outT = m;
        }
        return finishContact(distanceAt, radius, eps, inT, N, cfg);
      }
    }
  }
  if (insideIdx < 0) return { contact: false, minDistance: minD };
  if (insideIdx === 0) return finishContact(distanceAt, radius, eps, wLo, N, cfg);
  // ts[insideIdx-1] 은 밖, ts[insideIdx] 는 안 → 최초 진입 t 이분법
  let a = ts[insideIdx - 1];
  let b = ts[insideIdx];
  for (let k = 0; k < 48; k += 1) {
    const m = (a + b) * 0.5;
    if (distanceAt(m) <= radius + eps) b = m; else a = m;
  }
  return finishContact(distanceAt, radius, eps, b, N, cfg);
}

function finishContact(distanceAt, radius, eps, tEnter, N, cfg) {
  const t0 = clamp01(tEnter);
  let tExit = 1;
  let lastInside = t0;
  let minAfter = distanceAt(t0);
  for (let i = 1; i <= N; i += 1) {
    const t = t0 + (1 - t0) * (i / N);
    const d = distanceAt(t);
    if (d < minAfter) minAfter = d;
    if (d > radius + eps) {
      let a = lastInside;
      let b = t;
      for (let k = 0; k < 48; k += 1) {
        const m = (a + b) * 0.5;
        if (distanceAt(m) <= radius + eps) a = m; else b = m;
      }
      tExit = clamp01(b);
      break;
    }
    lastInside = t;
  }
  return { contact: true, tEnter: t0, tExit, contactSpan: Math.max(0, tExit - t0), minDistance: minAfter };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① 근접 스윕 — 이동 캡슐(무기) vs 이동 구체(적) / 이동 캡슐(구르기)
   ════════════════════════════════════════════════════════════════════════ */
const BASE_SWEEP_CONFIG = Object.freeze({
  tolerance: 1e-5, maxNodes: 4096, autoRefine: true, maxRefineNodes: 65536,
  refineSamples: 64, contactEpsilon: 1e-7, capsuleSamples: 5, capsule: false,
});
function baseConfig(capsule) {
  return capsule ? { ...BASE_SWEEP_CONFIG, capsule: true } : BASE_SWEEP_CONFIG;
}
const emptyInternalConfig = (cfg) => ({
  tolerance: cfg.tolerance, maxNodes: cfg.maxNodes, autoRefine: cfg.autoRefine,
  maxRefineNodes: cfg.maxRefineNodes, refineSamples: cfg.refineSamples, contactEpsilon: cfg.contactEpsilon,
});

/**
 * 이동 캡슐(무기 a0→a1 · b0→b1) vs 이동 구체(표적 p0→p1 · radius) 스윕.
 * #514 sweepMovingCapsule 로 보수 구간을 받고 정련해 최초 접촉 t·[tEnter,tExit]·피격점을 돌려준다.
 */
export function sweepMeleeCapsuleVsSphere(advCcd, weapon, target, opts) {
  const label = 'sweepMeleeCapsuleVsSphere';
  assertCore(advCcd, ['sweepMovingCapsule'], label);
  const w = readCapsuleSpec(weapon, label + '.weapon');
  const tg = readTargetGeometry(target, label + '.target');
  const cfg = readSweepConfig(opts, label, baseConfig(false));
  const effectiveRadius = w.radius + tg.radius;
  if (!(effectiveRadius <= MAX_COORD)) throw new RangeError(label + ': bladeRadius + target.radius 범위 초과');
  const args = {
    p0: tg.p0, p1: tg.p1, a0: w.a0, a1: w.a1, b0: w.b0, b1: w.b1,
    radius: effectiveRadius, tolerance: cfg.tolerance, maxNodes: cfg.maxNodes,
  };
  const out = callCoreWithRetries(advCcd, args, cfg);
  const core = out.res;
  const base = {
    targetId: tg.id, priority: tg.priority, radius: tg.radius, bladeRadius: w.radius,
    effectiveRadius, coreKind: core.kind, coreNodes: out.nodes, coreCalls: out.calls, budgetRetries: out.retries,
  };
  if (core.kind === 'budget') {
    return Object.freeze({
      ...base, status: 'unresolved', contact: false, unresolved: true, blocked: true, refined: false,
      t: null, tEnter: null, tExit: null, contactSpan: null,
      interval: Object.freeze({ lo: clamp01(core.lo), hi: 1 }),
      minDistance: null, distance: null,
      hitPoint: null, bladePoint: null, targetPoint: null, normal: null,
    });
  }
  if (core.kind === 'clear') {
    return Object.freeze({
      ...base, status: 'miss', contact: false, unresolved: false, blocked: false, refined: false,
      t: null, tEnter: null, tExit: null, contactSpan: null, interval: null,
      minDistance: null, distance: null,
      hitPoint: null, bladePoint: null, targetPoint: null, normal: null,
    });
  }
  const lo = clamp01(core.lo);
  const hi = clamp01(Math.max(core.hi, core.lo));
  const interval = Object.freeze({ lo, hi });
  const evaluate = (t) => {
    const P = lerp3(tg.p0, tg.p1, t);
    const A = lerp3(w.a0, w.a1, t);
    const B = lerp3(w.b0, w.b1, t);
    const cp = pointSegmentClosest(P, A, B);
    return { distance: cp.distance, P, C: cp.point, A, B };
  };
  const distanceAt = (t) => evaluate(t).distance;
  const relMove = sub3(tg.p1, tg.p0);
  const sweepSpeed = Math.max(len3(sub3(sub3(w.a1, w.a0), relMove)), len3(sub3(sub3(w.b1, w.b0), relMove)));
  let refined = refineContact(distanceAt, effectiveRadius, lo, hi, cfg);
  let exactNodes = 0;
  if (!refined.contact && hi < 1) {
    // #514 보수 구간이 «가짜 양성(보수 여유로 스친 근접)»이면 그 끝부터 정밀 분기한정으로 계속 찾는다.
    const exact = searchEarliestContact(distanceAt, effectiveRadius, hi, sweepSpeed, cfg);
    exactNodes = exact.exactNodes;
    if (exact.status === 'unresolved') {
      return Object.freeze({
        ...base, status: 'unresolved', contact: false, unresolved: true, blocked: true, refined: false, exactNodes,
        t: null, tEnter: null, tExit: null, contactSpan: null, interval,
        minDistance: null, distance: null, hitPoint: null, bladePoint: null, targetPoint: null, normal: null,
      });
    }
    if (exact.status === 'hit') refined = exact.refined;
    else refined = { contact: false, minDistance: Math.min(refined.minDistance, exact.minDistance) };
  }
  if (!refined.contact) {
    return Object.freeze({
      ...base, status: 'miss', contact: false, unresolved: false, blocked: false, refined: true, exactNodes,
      t: null, tEnter: null, tExit: null, contactSpan: null, interval,
      minDistance: isFiniteNum(refined.minDistance) ? round6(refined.minDistance) : null, distance: null,
      hitPoint: null, bladePoint: null, targetPoint: null, normal: null,
    });
  }
  const tEnter = refined.tEnter;
  const ev = evaluate(tEnter);
  const d = ev.distance;
  const dir = d > 1e-12 ? scale3(sub3(ev.C, ev.P), 1 / d) : [0, 1, 0];
  const targetPoint = add3(ev.P, scale3(dir, tg.radius));
  const bladePoint = sub3(ev.C, scale3(dir, w.radius));
  return Object.freeze({
    ...base, status: 'hit', contact: true, unresolved: false, blocked: false, refined: true, exactNodes,
    t: round6(tEnter), tEnter: round6(tEnter), tExit: round6(refined.tExit), contactSpan: round6(refined.contactSpan),
    interval,
    minDistance: round6(Math.min(refined.minDistance, d)), distance: round6(d),
    hitPoint: freezeVec(targetPoint), bladePoint: freezeVec(bladePoint), targetPoint: freezeVec(targetPoint),
    normal: Object.freeze([cleanZero(round6(dir[0])), cleanZero(round6(dir[1])), cleanZero(round6(dir[2]))]),
    hitRaw: Object.freeze({ t: tEnter, point: freezeRawVec(targetPoint), bladePoint: freezeRawVec(bladePoint), normal: freezeRawVec(dir) }),
  });
}

/**
 * 이동 캡슐(공격자 a0→a1 · b0→b1 · radius) vs 이동 캡슐(방어자 a0→a1 · b0→b1 · radius) 스윕.
 * #514 로 방어 캡슐 중심선을 capsuleSamples 개 구체로 보수 피복(간격/2 가산)한 구간 합집합을 얻은 뒤,
 * 선분-선분 정밀 거리로 최초 접촉 t 를 정련한다. (보스 철퇴 vs 구르기 캡슐)
 */
export function sweepMeleeCapsuleVsCapsule(advCcd, attacker, defender, opts) {
  const label = 'sweepMeleeCapsuleVsCapsule';
  assertCore(advCcd, ['sweepMovingCapsule'], label);
  const atk = readCapsuleSpec(attacker, label + '.attacker');
  const def = readCapsuleSpec(defender, label + '.defender');
  const cfg = readSweepConfig(opts, label, baseConfig(true));
  const effectiveRadius = atk.radius + def.radius;
  if (!(effectiveRadius <= MAX_COORD)) throw new RangeError(label + ': attacker.radius + defender.radius 범위 초과');
  const samples = cfg.capsuleSamples;
  const len0 = dist3(def.a0, def.b0);
  const len1 = dist3(def.a1, def.b1);
  const sampleGap = samples > 1 ? Math.max(len0, len1) / (samples - 1) : 0;
  const pad = sampleGap * 0.5;
  const coreRadius = effectiveRadius + pad;
  if (!(coreRadius <= MAX_COORD)) throw new RangeError(label + ': 보수 피복 반지름 범위 초과');
  const intervals = [];
  let coreCalls = 0;
  let budgetRetries = 0;
  let anyBudget = false;
  let anyPossible = false;
  for (let i = 0; i < samples; i += 1) {
    const s = samples > 1 ? i / (samples - 1) : 0;
    const q0 = lerp3(def.a0, def.b0, s);
    const q1 = lerp3(def.a1, def.b1, s);
    const args = {
      p0: q0, p1: q1, a0: atk.a0, a1: atk.a1, b0: atk.b0, b1: atk.b1,
      radius: coreRadius, tolerance: cfg.tolerance, maxNodes: cfg.maxNodes,
    };
    const out = callCoreWithRetries(advCcd, args, cfg);
    coreCalls += out.calls; budgetRetries += out.retries;
    if (out.res.kind === 'budget') { anyBudget = true; break; }
    if (out.res.kind === 'possible') {
      anyPossible = true;
      const lo = clamp01(Math.min(out.res.lo, out.res.hi));
      const hi = clamp01(Math.max(out.res.lo, out.res.hi));
      intervals.push([Math.max(0, lo - cfg.tolerance), Math.min(1, hi + cfg.tolerance)]);
    }
  }
  const base = {
    kind: 'capsule_vs_capsule',
    attackerRadius: atk.radius, defenderRadius: def.radius, effectiveRadius,
    samples, sampleGap: round6(sampleGap), coveragePad: round6(pad), coreRadius: round6(coreRadius),
    coreCalls, budgetRetries,
  };
  if (anyBudget) {
    return Object.freeze({
      ...base, status: 'unresolved', contact: false, unresolved: true, blocked: true, refined: false, coreKind: 'budget',
      intervals: Object.freeze(intervals.map((iv) => Object.freeze({ lo: round6(iv[0]), hi: round6(iv[1]) }))),
      interval: null, t: null, tEnter: null, tExit: null, contactSpan: null,
      minDistance: null, distance: null, hitPoint: null, pointA: null, pointB: null, normal: null,
    });
  }
  if (!anyPossible) {
    return Object.freeze({
      ...base, status: 'miss', contact: false, unresolved: false, blocked: false, refined: false, coreKind: 'clear',
      intervals: Object.freeze([]), interval: null, t: null, tEnter: null, tExit: null, contactSpan: null,
      minDistance: null, distance: null, hitPoint: null, pointA: null, pointB: null, normal: null,
    });
  }
  intervals.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const iv of intervals) {
    const last = merged.length ? merged[merged.length - 1] : null;
    if (!last || iv[0] > last[1] + 2 * cfg.tolerance) merged.push([iv[0], iv[1]]);
    else last[1] = Math.max(last[1], iv[1]);
  }
  const evaluate = (t) => {
    const aL = lerp3(atk.a0, atk.a1, t);
    const aR = lerp3(atk.b0, atk.b1, t);
    const dL = lerp3(def.a0, def.a1, t);
    const dR = lerp3(def.b0, def.b1, t);
    const cc = segmentSegmentClosest(aL, aR, dL, dR);
    return { distance: cc.distance, c1: cc.c1, c2: cc.c2, aL, aR, dL, dR };
  };
  // #514 보수 피복 구간은 «넓힌 반지름» 기준이라 실제 반지름 접촉보다 먼저 열린다.
  // 따라서 그 최초 하한(loMin)부터 1까지, «정밀 선분-선분 거리» 위에서 #514 와 같은 보수 분기한정을 돌려
  // 실제 반지름의 최초 접촉 구간을 잡는다(좌측 우선 DFS 라 항상 최초 구간).
  const start = merged[0][0];
  const atkSpeed = Math.max(dist3(atk.a0, atk.a1), dist3(atk.b0, atk.b1));
  const defSpeed = Math.max(dist3(def.a0, def.a1), dist3(def.b0, def.b1));
  const speedBound = atkSpeed + defSpeed;
  const exact = searchEarliestContact((t) => evaluate(t).distance, effectiveRadius, start, speedBound, cfg);
  const exactNodes = exact.exactNodes;
  const frozenIntervals = Object.freeze(merged.map((iv) => Object.freeze({ lo: round6(iv[0]), hi: round6(iv[1]) })));
  if (exact.status === 'unresolved') {
    return Object.freeze({
      ...base, status: 'unresolved', contact: false, unresolved: true, blocked: true, refined: false, coreKind: 'budget',
      intervals: frozenIntervals, interval: null, exactNodes,
      t: null, tEnter: null, tExit: null, contactSpan: null,
      minDistance: null, distance: null, hitPoint: null, pointA: null, pointB: null, normal: null,
    });
  }
  if (exact.status === 'miss') {
    return Object.freeze({
      ...base, status: 'miss', contact: false, unresolved: false, blocked: false, refined: true, coreKind: 'possible',
      intervals: frozenIntervals, interval: null, exactNodes,
      t: null, tEnter: null, tExit: null, contactSpan: null,
      minDistance: isFiniteNum(exact.minDistance) ? round6(exact.minDistance) : null, distance: null,
      hitPoint: null, pointA: null, pointB: null, normal: null,
    });
  }
  const exactBracket = exact.bracket;
  const refined = exact.refined;
  const intervalObj = Object.freeze({ lo: round6(exactBracket[0]), hi: round6(exactBracket[1]) });
  const tEnter = refined.tEnter;
  const ev = evaluate(tEnter);
  const d = ev.distance;
  const dir = d > 1e-12 ? scale3(sub3(ev.c1, ev.c2), 1 / d) : [0, 1, 0];
  const pointA = sub3(ev.c1, scale3(dir, atk.radius));
  const pointB = add3(ev.c2, scale3(dir, def.radius));
  const hitPoint = [(pointA[0] + pointB[0]) * 0.5, (pointA[1] + pointB[1]) * 0.5, (pointA[2] + pointB[2]) * 0.5];
  return Object.freeze({
    ...base, status: 'hit', contact: true, unresolved: false, blocked: false, refined: true, coreKind: 'possible',
    intervals: frozenIntervals, interval: intervalObj, exactNodes,
    t: round6(tEnter), tEnter: round6(tEnter), tExit: round6(refined.tExit), contactSpan: round6(refined.contactSpan),
    minDistance: round6(Math.min(refined.minDistance, d)), distance: round6(d),
    hitPoint: freezeVec(hitPoint), pointA: freezeVec(pointA), pointB: freezeVec(pointB),
    normal: Object.freeze([cleanZero(round6(dir[0])), cleanZero(round6(dir[1])), cleanZero(round6(dir[2]))]),
    hitRaw: Object.freeze({ t: tEnter, point: freezeRawVec(hitPoint), pointA: freezeRawVec(pointA), pointB: freezeRawVec(pointB), normal: freezeRawVec(dir) }),
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② 어댑터 — createAstraMeleeSweepAdapter(THREE, advCcd, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createAstraMeleeSweepAdapter(THREE, advCcd, opts) {
  const label = 'astraMeleeSweepAdapter';
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Vector3 !== 'function') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  assertCore(advCcd, ['sweepMovingCapsule'], label + '.advCcd');
  const o = assertOptionKeys(opts, MELEE_ADAPTER_OPTION_KEYS, label);
  const name = readName(o.name, 'astra_melee_sweep_adapter', label);
  const defaults = {
    tolerance: o.tolerance === undefined ? BASE_SWEEP_CONFIG.tolerance : readNumRange(o.tolerance, [1e-9, 1], 'tolerance', label),
    maxNodes: o.maxNodes === undefined ? BASE_SWEEP_CONFIG.maxNodes : readIntRange(o.maxNodes, [1, 100000], 'maxNodes', label),
    autoRefine: readBool(o.autoRefine, true, 'autoRefine', label),
    maxRefineNodes: o.maxRefineNodes === undefined ? BASE_SWEEP_CONFIG.maxRefineNodes : readIntRange(o.maxRefineNodes, [1, 100000], 'maxRefineNodes', label),
    refineSamples: o.refineSamples === undefined ? BASE_SWEEP_CONFIG.refineSamples : readIntRange(o.refineSamples, [8, 512], 'refineSamples', label),
    contactEpsilon: o.contactEpsilon === undefined ? BASE_SWEEP_CONFIG.contactEpsilon : readNumRange(o.contactEpsilon, [0, 1e-2], 'contactEpsilon', label),
    maxHits: o.maxHits === undefined ? 8 : readIntRange(o.maxHits, [0, 64], 'maxHits', label),
    maxWeapons: o.maxWeapons === undefined ? 64 : readIntRange(o.maxWeapons, [1, 256], 'maxWeapons', label),
    maxTargets: o.maxTargets === undefined ? 128 : readIntRange(o.maxTargets, [1, 1024], 'maxTargets', label),
    capsuleSamples: o.capsuleSamples === undefined ? BASE_SWEEP_CONFIG.capsuleSamples : readIntRange(o.capsuleSamples, [2, 17], 'capsuleSamples', label),
  };
  const baseCfg = Object.freeze({
    tolerance: defaults.tolerance, maxNodes: defaults.maxNodes, autoRefine: defaults.autoRefine,
    maxRefineNodes: Math.max(defaults.maxRefineNodes, defaults.maxNodes),
    refineSamples: defaults.refineSamples, contactEpsilon: defaults.contactEpsilon,
    capsuleSamples: defaults.capsuleSamples,
  });

  const state = { disposed: false, frame: 0 };
  const weapons = new Map();
  const targets = new Map();
  const counters = {
    frames: 0, sweeps: 0, capsuleSweeps: 0, coreCalls: 0, targetsEvaluated: 0,
    hits: 0, misses: 0, unresolved: 0, budgetRetries: 0, capsuleQueries: 0,
  };
  let disposeReport = null;

  /** dispose 이후 「동작」 메서드는 예외 대신 DISPOSED_RESULT({ ok:false, reason:'disposed' }) 를 반환한다(어댑터 5종 공통 규약). */
  function isDisposed() { return state.disposed; }
  function readWeapon(query) {
    const q = assertOptionKeys(query, ['tolerance', 'maxNodes', 'autoRefine', 'maxRefineNodes', 'refineSamples', 'maxHits', 'includeMisses'], label + '.sweepWeapon');
    const cfg = readSweepConfig({
      tolerance: q.tolerance === undefined ? baseCfg.tolerance : q.tolerance,
      maxNodes: q.maxNodes === undefined ? baseCfg.maxNodes : q.maxNodes,
      autoRefine: q.autoRefine === undefined ? baseCfg.autoRefine : q.autoRefine,
      maxRefineNodes: q.maxRefineNodes === undefined ? baseCfg.maxRefineNodes : q.maxRefineNodes,
      refineSamples: q.refineSamples === undefined ? baseCfg.refineSamples : q.refineSamples,
      contactEpsilon: baseCfg.contactEpsilon,
    }, label + '.sweepWeapon', { ...baseCfg, capsule: false });
    return {
      cfg,
      maxHits: q.maxHits === undefined ? defaults.maxHits : readIntRange(q.maxHits, [0, 64], 'maxHits', label + '.sweepWeapon'),
      includeMisses: readBool(q.includeMisses, false, 'includeMisses', label + '.sweepWeapon'),
    };
  }
  function readCapsuleQuery(query) {
    return readSweepConfig(query, label + '.capsule', { ...baseCfg, capsule: true });
  }
  function weaponPose(id) {
    const w = weapons.get(id);
    if (!w) throw new TypeError(label + ': 등록되지 않은 무기 ' + id);
    if (!w.prev || !w.curr) throw new Error(label + ': 무기 ' + id + ' 포즈가 없습니다(먼저 captureFrame 또는 setWeaponCapsule)');
    return {
      a0: w.prev.a, a1: w.curr.a, b0: w.prev.b, b1: w.curr.b, radius: w.bladeRadius,
    };
  }

  function registerWeapon(id, spec) {
    if (isDisposed()) return DISPOSED_RESULT;
    const wid = requireId(id, label + '.registerWeapon');
    if (weapons.has(wid)) throw new TypeError(label + '.registerWeapon: 이미 등록된 무기 ' + wid);
    if (weapons.size >= defaults.maxWeapons) throw new RangeError(label + '.registerWeapon: 무기 상한 ' + defaults.maxWeapons);
    const s = assertOptionKeys(spec, WEAPON_SPEC_KEYS, label + '.registerWeapon');
    const hasWrist = s.wrist !== undefined && s.wrist !== null;
    const hasTip = s.tip !== undefined && s.tip !== null;
    if (hasWrist !== hasTip) throw new TypeError(label + '.registerWeapon: wrist 와 tip 은 함께 주어야 합니다');
    if (hasWrist && (typeof s.wrist !== 'object' || typeof s.tip !== 'object')) throw new TypeError(label + '.registerWeapon: wrist/tip 은 Object3D · {position} · [x,y,z] 여야 합니다');
    const bladeRadius = s.bladeRadius === undefined ? 0 : readNumRange(s.bladeRadius, [0, MAX_COORD * 0.5], 'bladeRadius', label + '.registerWeapon');
    const rec = {
      id: wid, wrist: hasWrist ? s.wrist : null, tip: hasTip ? s.tip : null,
      bladeRadius, meta: s.meta === undefined ? null : s.meta, prev: null, curr: null, explicit: false,
    };
    weapons.set(wid, rec);
    const release = () => unregisterWeapon(wid);
    return Object.freeze({ kind: 'melee_weapon_handle', id: wid, unregister: release, release });
  }
  function unregisterWeapon(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const wid = requireId(id, label + '.unregisterWeapon');
    return weapons.delete(wid);
  }
  function registerTarget(id, spec) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.registerTarget');
    if (targets.has(tid)) throw new TypeError(label + '.registerTarget: 이미 등록된 표적 ' + tid);
    if (targets.size >= defaults.maxTargets) throw new RangeError(label + '.registerTarget: 표적 상한 ' + defaults.maxTargets);
    if (!isPlainObject(spec)) throw new TypeError(label + '.registerTarget: {object, radius, ...} 객체가 필요합니다');
    for (const k of Object.keys(spec)) if (TARGET_REGISTER_KEYS.indexOf(k) < 0) throw new TypeError(label + '.registerTarget: 알 수 없는 키 ' + k);
    if (spec.radius === undefined) throw new TypeError(label + '.registerTarget: radius 가 필요합니다');
    if (spec.object === undefined || spec.object === null) {
      // 명시 포즈 전용 표적 — setTargetPose 로 p0/p1 을 넣는다.
    }
    const radius = readNumRange(spec.radius, [0, MAX_COORD], 'radius', label + '.registerTarget');
    const priority = spec.priority === undefined ? 0 : readNumRange(spec.priority, [-MAX_COORD, MAX_COORD], 'priority', label + '.registerTarget');
    const active = readBool(spec.active, true, 'active', label + '.registerTarget');
    const rec = {
      id: tid, object: spec.object, radius, priority, active, meta: spec.meta === undefined ? null : spec.meta,
      prev: null, curr: null, explicit: false,
    };
    targets.set(tid, rec);
    const release = () => unregisterTarget(tid);
    return Object.freeze({ kind: 'melee_target_handle', id: tid, unregister: release, release });
  }
  function unregisterTarget(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.unregisterTarget');
    return targets.delete(tid);
  }
  function clearTargets() {
    if (isDisposed()) return DISPOSED_RESULT;
    const n = targets.size;
    targets.clear();
    return n;
  }
  function setTargetActive(id, active) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.setTargetActive');
    const t = targets.get(tid);
    if (!t) throw new TypeError(label + '.setTargetActive: 등록되지 않은 표적 ' + tid);
    if (typeof active !== 'boolean') throw new TypeError(label + '.setTargetActive: active 는 boolean 이어야 합니다');
    t.active = active;
    return t.active;
  }

  function setWeaponCapsule(id, capsule) {
    if (isDisposed()) return DISPOSED_RESULT;
    const wid = requireId(id, label + '.setWeaponCapsule');
    const w = weapons.get(wid);
    if (!w) throw new TypeError(label + '.setWeaponCapsule: 등록되지 않은 무기 ' + wid);
    if (!isPlainObject(capsule)) throw new TypeError(label + '.setWeaponCapsule: {a0,a1,b0,b1,bladeRadius?} 객체가 필요합니다');
    for (const k of Object.keys(capsule)) if (WEAPON_CAPSULE_KEYS.indexOf(k) < 0) throw new TypeError(label + '.setWeaponCapsule: 알 수 없는 키 ' + k);
    const a0 = readVec3(capsule.a0, 'a0', label + '.setWeaponCapsule');
    const a1 = readVec3(capsule.a1, 'a1', label + '.setWeaponCapsule');
    const b0 = readVec3(capsule.b0, 'b0', label + '.setWeaponCapsule');
    const b1 = readVec3(capsule.b1, 'b1', label + '.setWeaponCapsule');
    if (capsule.bladeRadius !== undefined) w.bladeRadius = readNumRange(capsule.bladeRadius, [0, MAX_COORD * 0.5], 'bladeRadius', label + '.setWeaponCapsule');
    w.prev = { a: a0, b: b0 };
    w.curr = { a: a1, b: b1 };
    w.explicit = true;
    return getWeaponPose(wid);
  }
  function getWeaponPose(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const wid = requireId(id, label + '.getWeaponPose');
    const p = weaponPose(wid);
    return Object.freeze({
      id: wid, a0: freezeRawVec(p.a0), a1: freezeRawVec(p.a1), b0: freezeRawVec(p.b0), b1: freezeRawVec(p.b1),
      bladeRadius: p.radius,
      tipSpeed: round6(dist3(p.b0, p.b1)), wristSpeed: round6(dist3(p.a0, p.a1)),
    });
  }
  function setTargetPose(id, pose) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.setTargetPose');
    const t = targets.get(tid);
    if (!t) throw new TypeError(label + '.setTargetPose: 등록되지 않은 표적 ' + tid);
    const p = assertOptionKeys(pose, TARGET_POSE_KEYS, label + '.setTargetPose');
    const p0 = readVec3(p.p0, 'p0', label + '.setTargetPose');
    const p1 = readVec3(p.p1, 'p1', label + '.setTargetPose');
    t.prev = p0; t.curr = p1; t.explicit = true;
    return Object.freeze({ id: tid, p0: freezeRawVec(p0), p1: freezeRawVec(p1), radius: t.radius, priority: t.priority });
  }

  function captureFrame() {
    if (isDisposed()) return DISPOSED_RESULT;
    state.frame += 1;
    counters.frames += 1;
    const wSnaps = [];
    for (const w of weapons.values()) {
      if (!w.wrist || !w.tip) continue;
      const a = readWorldPosition(w.wrist, label + '.captureFrame.weapon[' + w.id + '].wrist');
      const b = readWorldPosition(w.tip, label + '.captureFrame.weapon[' + w.id + '].tip');
      if (!w.curr) w.prev = { a, b };
      else w.prev = { a: w.curr.a, b: w.curr.b };
      w.curr = { a, b };
      wSnaps.push(Object.freeze({
        id: w.id, a0: freezeRawVec(w.prev.a), a1: freezeRawVec(w.curr.a), b0: freezeRawVec(w.prev.b), b1: freezeRawVec(w.curr.b),
        bladeRadius: w.bladeRadius, tipSpeed: round6(dist3(w.prev.b, w.curr.b)),
      }));
    }
    const tSnaps = [];
    for (const t of targets.values()) {
      if (!t.object) continue;
      const p = readWorldPosition(t.object, label + '.captureFrame.target[' + t.id + ']');
      if (!t.curr) t.prev = p.slice();
      else t.prev = t.curr.slice();
      t.curr = p;
      tSnaps.push(Object.freeze({
        id: t.id, p0: freezeRawVec(t.prev), p1: freezeRawVec(t.curr), radius: t.radius, priority: t.priority, active: t.active,
      }));
    }
    return Object.freeze({
      kind: 'melee_frame', frame: state.frame, weapons: Object.freeze(wSnaps), targets: Object.freeze(tSnaps),
    });
  }

  function readInlineTargets(list) {
    if (!Array.isArray(list)) throw new TypeError(label + '.sweepWeapon: targets 는 배열이어야 합니다');
    if (list.length > defaults.maxTargets) throw new RangeError(label + '.sweepWeapon: 표적 상한 ' + defaults.maxTargets);
    const seen = new Set();
    const out = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      const tl = label + '.sweepWeapon.targets[' + i + ']';
      if (!isPlainObject(item)) throw new TypeError(tl + ': 객체가 필요합니다');
      const g = readTargetGeometry(item, tl);
      if (!g.id) throw new TypeError(tl + ': id 가 필요합니다');
      if (seen.has(g.id)) throw new TypeError(tl + ': 중복 id ' + g.id);
      seen.add(g.id);
      const active = readBool(item.active, true, 'active', tl);
      out.push({ id: g.id, p0: g.p0, p1: g.p1, radius: g.radius, priority: g.priority, active, meta: item.meta === undefined ? null : item.meta });
    }
    return out;
  }
  function registeredTargets() {
    const out = [];
    for (const t of targets.values()) {
      if (!t.curr) throw new Error(label + '.sweepWeapon: 표적 ' + t.id + ' 포즈가 없습니다(먼저 captureFrame 또는 setTargetPose)');
      out.push({ id: t.id, p0: t.prev.slice(), p1: t.curr.slice(), radius: t.radius, priority: t.priority, active: t.active, meta: t.meta });
    }
    return out;
  }
  function sortHits(a, b) {
    const dt = a.t - b.t;
    if (Math.abs(dt) > 1e-9) return dt;
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.distance !== b.distance) return a.distance - b.distance;
    return a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0;
  }

  function sweepWeapon(weaponId, targetsArg, queryOpts) {
    if (isDisposed()) return DISPOSED_RESULT;
    const wid = requireId(weaponId, label + '.sweepWeapon');
    const pose = weaponPose(wid);
    const q = readWeapon(queryOpts);
    const list = targetsArg === undefined ? registeredTargets() : readInlineTargets(targetsArg);
    const activeList = list.filter((t) => t.active);
    const skipped = list.length - activeList.length;
    const results = [];
    let coreCalls = 0;
    let budgetRetries = 0;
    let contactCount = 0;
    let missCount = 0;
    let unresolvedCount = 0;
    for (const t of activeList) {
      const r = sweepMeleeCapsuleVsSphere(advCcd, pose, { id: t.id, p0: t.p0, p1: t.p1, radius: t.radius, priority: t.priority }, q.cfg);
      coreCalls += r.coreCalls; budgetRetries += r.budgetRetries;
      const extra = { meta: t.meta === undefined ? null : t.meta };
      const merged = Object.freeze({ ...r, ...extra });
      results.push(merged);
      if (r.status === 'hit') contactCount += 1;
      else if (r.status === 'unresolved') unresolvedCount += 1;
      else missCount += 1;
    }
    counters.sweeps += 1;
    counters.coreCalls += coreCalls;
    counters.budgetRetries += budgetRetries;
    counters.targetsEvaluated += activeList.length;
    counters.hits += contactCount;
    counters.misses += missCount;
    counters.unresolved += unresolvedCount;
    const hitResults = results.filter((r) => r.status === 'hit').sort(sortHits);
    const allHitCount = hitResults.length;
    const limited = q.maxHits > 0 && hitResults.length > q.maxHits ? hitResults.slice(0, q.maxHits) : hitResults;
    const best = allHitCount > 0 ? hitResults[0] : null;
    const unresolvedList = results.filter((r) => r.status === 'unresolved');
    const outResults = q.includeMisses ? results : results.filter((r) => r.status !== 'miss');
    const speedMax = Math.max(dist3(pose.a0, pose.a1), dist3(pose.b0, pose.b1));
    return Object.freeze({
      kind: 'melee_sweep', weaponId: wid, frame: state.frame,
      weapon: Object.freeze({
        a0: freezeRawVec(pose.a0), a1: freezeRawVec(pose.a1), b0: freezeRawVec(pose.b0), b1: freezeRawVec(pose.b1),
        bladeRadius: pose.radius, tipSpeed: round6(dist3(pose.b0, pose.b1)), wristSpeed: round6(dist3(pose.a0, pose.a1)),
        maxSpeed: round6(speedMax),
      }),
      hits: Object.freeze(limited),
      best,
      results: Object.freeze(outResults),
      unresolved: Object.freeze(unresolvedList),
      blocked: unresolvedCount > 0,
      evaluated: activeList.length, hitCount: allHitCount, missCount, skipped,
      config: Object.freeze({
        tolerance: q.cfg.tolerance, maxNodes: q.cfg.maxNodes, autoRefine: q.cfg.autoRefine,
        maxRefineNodes: q.cfg.maxRefineNodes, refineSamples: q.cfg.refineSamples,
        contactEpsilon: q.cfg.contactEpsilon, maxHits: q.maxHits, includeMisses: q.includeMisses,
      }),
      coreCalls, budgetRetries,
    });
  }

  function sweepCapsuleVsCapsule(attacker, defender, capsuleOpts) {
    if (isDisposed()) return DISPOSED_RESULT;
    const cfg = readCapsuleQuery(capsuleOpts);
    const r = sweepMeleeCapsuleVsCapsule(advCcd, attacker, defender, cfg);
    counters.capsuleSweeps += 1;
    counters.capsuleQueries += 1;
    counters.coreCalls += r.coreCalls;
    counters.budgetRetries += r.budgetRetries;
    if (r.status === 'hit') counters.hits += 1; else if (r.status === 'unresolved') counters.unresolved += 1; else counters.misses += 1;
    return Object.freeze({ ...r, frame: state.frame });
  }
  function sweepWeaponVsCapsule(weaponId, defender, capsuleOpts) {
    if (isDisposed()) return DISPOSED_RESULT;
    const wid = requireId(weaponId, label + '.sweepWeaponVsCapsule');
    const pose = weaponPose(wid);
    const cfg = readCapsuleQuery(capsuleOpts);
    const r = sweepMeleeCapsuleVsCapsule(advCcd, pose, defender, cfg);
    counters.capsuleSweeps += 1;
    counters.capsuleQueries += 1;
    counters.coreCalls += r.coreCalls;
    counters.budgetRetries += r.budgetRetries;
    if (r.status === 'hit') counters.hits += 1; else if (r.status === 'unresolved') counters.unresolved += 1; else counters.misses += 1;
    return Object.freeze({ ...r, weaponId: wid, frame: state.frame });
  }

  function stats() {
    return Object.freeze({
      kind: 'astra_melee_sweep_adapter', name,
      frames: counters.frames, sweeps: counters.sweeps, capsuleSweeps: counters.capsuleSweeps,
      capsuleQueries: counters.capsuleQueries, coreCalls: counters.coreCalls, budgetRetries: counters.budgetRetries,
      targetsEvaluated: counters.targetsEvaluated, hits: counters.hits, misses: counters.misses,
      unresolved: counters.unresolved, weapons: weapons.size, targets: targets.size, disposed: state.disposed,
    });
  }
  function inspect() {
    const wList = [];
    for (const w of weapons.values()) {
      wList.push(Object.freeze({
        id: w.id, bladeRadius: w.bladeRadius, hasBones: !!(w.wrist && w.tip), explicit: w.explicit,
        hasPose: !!(w.prev && w.curr), meta: w.meta,
      }));
    }
    const tList = [];
    for (const t of targets.values()) {
      tList.push(Object.freeze({
        id: t.id, radius: t.radius, priority: t.priority, active: t.active, explicit: t.explicit,
        hasPose: !!(t.prev && t.curr), meta: t.meta,
      }));
    }
    return Object.freeze({
      kind: 'astra_melee_sweep_adapter', id: MODULE_ID, version: MODULE_VERSION, name, disposed: state.disposed,
      options: Object.freeze({ ...defaults }),
      stats: stats(), weapons: Object.freeze(wList), targets: Object.freeze(tList),
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    state.disposed = true;
    const weaponsCleared = weapons.size;
    const targetsCleared = targets.size;
    weapons.clear();
    targets.clear();
    disposeReport = Object.freeze({
      disposed: true, kind: 'astra_melee_sweep_adapter', name,
      weaponsCleared, targetsCleared,
      frames: counters.frames, sweeps: counters.sweeps, capsuleSweeps: counters.capsuleSweeps,
      coreCalls: counters.coreCalls, hits: counters.hits, misses: counters.misses, unresolved: counters.unresolved,
    });
    return disposeReport;
  }

  return Object.freeze({
    kind: 'astra_melee_sweep_adapter', name,
    get disposed() { return state.disposed; },
    get frame() { return state.frame; },
    registerWeapon, unregisterWeapon, registerTarget, unregisterTarget, clearTargets, setTargetActive,
    setWeaponCapsule, getWeaponPose, setTargetPose, captureFrame,
    sweepWeapon, sweepWeaponVsCapsule, sweepCapsuleVsCapsule,
    stats, inspect, dispose,
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ 통합 리허설 브리지 — runEngineRehearsalWithAdapters(rehearsal, cores, opts)
   ════════════════════════════════════════════════════════════════════════ */
function pickFn(cores, namespaces, fnNames, label) {
  for (const ns of namespaces) {
    const c = ns ? cores[ns] : cores;
    if (c && typeof c === 'object') {
      for (const fn of fnNames) if (typeof c[fn] === 'function') return c[fn].bind(c);
    }
  }
  throw new TypeError(label + ': cores 에서 ' + fnNames.join('/') + ' 함수를 찾을 수 없습니다');
}
function pickFnDirect(sources, fn, label) {
  for (const src of sources) {
    if (!src) continue;
    if (typeof src[fn] === 'function') return src[fn].bind(src);
  }
  throw new TypeError(label + ': cores 에서 ' + fn + ' 함수를 찾을 수 없습니다');
}

export async function runEngineRehearsalWithAdapters(rehearsal, cores, opts) {
  const label = 'runEngineRehearsalWithAdapters';
  if (!rehearsal || typeof rehearsal.rehearseEngine !== 'function') throw new TypeError(label + ': rehearsal.rehearseEngine 함수가 필요합니다');
  if (!cores || typeof cores !== 'object') throw new TypeError(label + ': cores 객체가 필요합니다');
  const o = assertOptionKeys(opts, REHEARSAL_OPTION_KEYS, label);
  const tolerance = o.tolerance === undefined ? BASE_SWEEP_CONFIG.tolerance : readNumRange(o.tolerance, [1e-9, 1], 'tolerance', label);
  const maxNodes = o.maxNodes === undefined ? BASE_SWEEP_CONFIG.maxNodes : readIntRange(o.maxNodes, [1, 100000], 'maxNodes', label);
  const verifyAdapter = readBool(o.verifyAdapter, true, 'verifyAdapter', label);

  const advSweep = pickFnDirect([cores.advancedCcd, cores.ccd, cores], 'sweepMovingCapsule', label);
  const recordReplay = pickFnDirect([cores.replayCore, cores.replay, cores], 'recordReplay', label);
  const verifyReplay = pickFnDirect([cores.replayCore, cores.replay, cores], 'verifyReplay', label);
  const createProfiler = pickFnDirect([cores.profilerCore, cores.profiler, cores], 'createProfiler', label);
  const createRecovery = pickFnDirect([cores.recoveryCore, cores.recovery, cores], 'createRecovery', label);
  const createStreamCoordinator = pickFnDirect([cores.streamCoord, cores.streamCoordination, cores.stream, cores], 'createStreamCoordinator', label);

  let adapterCoreCalls = 0;
  const countedCcd = Object.freeze({
    sweepMovingCapsule(args) { adapterCoreCalls += 1; return advSweep(args); },
  });

  let rehearsalReport;
  try {
    rehearsalReport = await rehearsal.rehearseEngine({
      recordReplay, verifyReplay, createProfiler, createRecovery,
      sweepMovingCapsule: advSweep, createStreamCoordinator,
    });
  } catch (e) {
    return Object.freeze({
      ok: false, stage: 'rehearsal', error: errMessage(e),
      totalChecks: 0, rehearsalChecks: 0, adapterChecks: 0, failed: Object.freeze(['rehearsal: ' + errMessage(e)]),
      checks: Object.freeze([]), core: ASTRA_CORE_IDS, adapterCoreCalls: 0, rehearsal: null, dispose: null,
    });
  }
  const rehearsalChecks = rehearsalReport && isInt(rehearsalReport.checks) && rehearsalReport.checks >= 0 ? rehearsalReport.checks : 0;
  if (!verifyAdapter) {
    return Object.freeze({
      ok: true, stage: 'rehearsal-only', totalChecks: rehearsalChecks,
      rehearsalChecks, adapterChecks: 0, failed: Object.freeze([]), checks: Object.freeze([]),
      core: ASTRA_CORE_IDS, adapterCoreCalls: 0, rehearsal: rehearsalReport, dispose: null,
    });
  }
  const THREE = cores.THREE;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Vector3 !== 'function') throw new TypeError(label + ': cores.THREE (Three.js r147) 가 필요합니다');

  const checks = [];
  const check = (name, cond, detail) => { checks.push(Object.freeze({ name, ok: !!cond, detail: detail === undefined ? null : String(detail) })); };
  const near = (a, b, eps) => isFiniteNum(a) && isFiniteNum(b) && Math.abs(a - b) <= eps;
  let adapter = null;
  let disposeReport = null;
  let bridgeError = null;
  try {
    // ── ① #516 기하 알려진 접촉 구간 ──
    const knownWeapon = { a0: [-1, 1, 0], a1: [-1, -1, 0], b0: [1, 1, 0], b1: [1, -1, 0], radius: 0 };
    const knownTarget = { id: 'known', p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.1, priority: 0 };
    const known = sweepMeleeCapsuleVsSphere(countedCcd, knownWeapon, knownTarget, { tolerance, maxNodes });
    check('known contact hit (t≈0.45)', known.status === 'hit' && near(known.t, 0.45, 2e-3) && near(known.tExit, 0.55, 2e-3),
      JSON.stringify({ status: known.status, t: known.t, tExit: known.tExit }));
    check('known contact hitPoint≈[0,0.1,0] normal=[0,1,0]',
      known.hitPoint && near(known.hitPoint[0], 0, 1e-3) && near(known.hitPoint[1], 0.1, 1e-3) && near(known.hitPoint[2], 0, 1e-3)
      && known.normal && near(known.normal[1], 1, 1e-3),
      JSON.stringify({ hitPoint: known.hitPoint, normal: known.normal }));
    // ── ② 분리(clear) ──
    const clearWeapon = { a0: [-1, 1, 0], a1: [-1, -1, 0], b0: [1, 1, 0], b1: [1, -1, 0], radius: 0 };
    const sep = sweepMeleeCapsuleVsSphere(countedCcd, { ...clearWeapon, a1: clearWeapon.a0, b1: clearWeapon.b0 }, knownTarget, { tolerance, maxNodes });
    check('known separation clear/miss', sep.status === 'miss' && sep.coreKind === 'clear' && sep.contact === false, sep.coreKind);
    // ── ③ budget 미해결 보수 차단 (상한 노드 · autoRefine off) ──
    const budget = sweepMeleeCapsuleVsSphere(countedCcd, knownWeapon, knownTarget, { tolerance, maxNodes: 1, autoRefine: false });
    check('budget unresolved blocks (fail-closed)', budget.status === 'unresolved' && budget.blocked === true && budget.unresolved === true && budget.contact === false, budget.status);
    // ── ④ 고속 대검 스윕 — 정적 샘플은 뚫림, 스윕은 명중 ──
    const swing = { a0: [-2, -0.5, 0], a1: [2, -0.5, 0], b0: [-2, 1.5, 0], b1: [2, 1.5, 0], radius: 0.02 };
    const mob = { id: 'mob', p0: [0, 0, 0], p1: [0, 0, 0], radius: 0.3, priority: 0 };
    const swingHit = sweepMeleeCapsuleVsSphere(countedCcd, swing, mob, { tolerance, maxNodes });
    const staticDist = pointSegmentClosest([0, 0, 0], swing.a1, swing.b1).distance;
    check('fast swing tunnels static sample (dist 2 > eff 0.32)', staticDist > 0.3 + swing.radius, staticDist);
    check('fast swing sweep catches t≈0.42 (no tunneling)', swingHit.status === 'hit' && near(swingHit.t, (2 - 0.32) / 4, 3e-3),
      JSON.stringify({ status: swingHit.status, t: swingHit.t, expected: (2 - 0.32) / 4 }));
    // ── ⑤ 보스 철퇴 vs 구르기 캡슐 ──
    const mace = { a0: [-3, 0, 0], a1: [3, 0, 0], b0: [-3, 2, 0], b1: [3, 2, 0], radius: 0.25 };
    const roll = { a0: [0, 0, 0.2], a1: [0, 0, 0.2], b0: [0, 1.2, 0.2], b1: [0, 1.2, 0.2], radius: 0.3 };
    const rollHit = sweepMeleeCapsuleVsCapsule(countedCcd, mace, roll, { tolerance, maxNodes, capsuleSamples: 5 });
    const rollExpected = (3 - Math.sqrt(0.55 * 0.55 - 0.2 * 0.2)) / 6;
    check('boss mace vs roll capsule hit t≈' + round6(rollExpected), rollHit.status === 'hit' && near(rollHit.t, rollExpected, 3e-3),
      JSON.stringify({ status: rollHit.status, t: rollHit.t, expected: round6(rollExpected) }));
    // ── ⑥ 어댑터 register/capture/sweep 다중 적 우선순위 ──
    adapter = createAstraMeleeSweepAdapter(THREE, countedCcd, { name: 'rehearsal_bridge', tolerance, maxNodes });
    adapter.registerWeapon('greatsword', { bladeRadius: 0 });
    adapter.setWeaponCapsule('greatsword', { a0: [-2, -0.5, 0], a1: [2, -0.5, 0], b0: [-2, 1.5, 0], b1: [2, 1.5, 0] });
    const multi = adapter.sweepWeapon('greatsword', [
      { id: 'A', p0: [0.8, 0, 0], p1: [0.8, 0, 0], radius: 0.25, priority: 10 },
      { id: 'B', p0: [-0.4, 0, 0], p1: [-0.4, 0, 0], radius: 0.25, priority: 2 },
      { id: 'C', p0: [-0.4, 0, 0], p1: [-0.4, 0, 0], radius: 0.25, priority: 9 },
    ]);
    check('multi-target priority order C(pri9) → B(pri2) → A(pri10 @later t)',
      multi.hits.length === 3 && multi.hits[0].targetId === 'C' && multi.hits[1].targetId === 'B' && multi.hits[2].targetId === 'A'
      && multi.best === multi.hits[0] && near(multi.hits[0].t, 0.3375, 3e-3) && near(multi.hits[2].t, 0.6375, 3e-3),
      multi.hits.map((h) => h.targetId + '@' + h.t).join(','));
    // ── ⑦ Object3D 본 프레임 캡처 ──
    const wrist = new THREE.Object3D(); const tip = new THREE.Object3D();
    wrist.position.set(-2, -0.5, 0); tip.position.set(-2, 1.5, 0);
    const targetObj = new THREE.Object3D(); targetObj.position.set(0, 0, 0);
    adapter.registerWeapon('bones', { wrist, tip, bladeRadius: 0 });
    adapter.registerTarget('mob', { object: targetObj, radius: 0.3, priority: 1 });
    adapter.captureFrame();
    wrist.position.set(2, -0.5, 0); tip.position.set(2, 1.5, 0);
    adapter.captureFrame();
    const boneSweep = adapter.sweepWeapon('bones');
    check('Object3D bone prev→curr capture sweep hit', boneSweep.hits.length === 1 && boneSweep.best && boneSweep.best.targetId === 'mob'
      && near(boneSweep.best.t, (2 - 0.3) / 4, 3e-3) && boneSweep.weapon.tipSpeed > 3.9,
      JSON.stringify({ hits: boneSweep.hits.length, t: boneSweep.best && boneSweep.best.t, tipSpeed: boneSweep.weapon.tipSpeed }));
    check('adapter actually called injected #514 core', adapterCoreCalls > 0, adapterCoreCalls);
    disposeReport = adapter.dispose();
    const disposeAgain = adapter.dispose();
    check('dispose idempotent report', disposeReport.disposed === true && disposeAgain === disposeReport, disposeReport.kind);
  } catch (e) {
    bridgeError = errMessage(e);
    check('bridge adapter checks ran without error', false, bridgeError);
  }
  const failed = checks.filter((c) => !c.ok).map((c) => c.name);
  return Object.freeze({
    ok: failed.length === 0 && !bridgeError,
    stage: bridgeError ? 'adapter' : 'done',
    error: bridgeError,
    totalChecks: rehearsalChecks + checks.length,
    rehearsalChecks, adapterChecks: checks.length,
    failed: Object.freeze(failed),
    checks: Object.freeze(checks),
    core: ASTRA_CORE_IDS,
    adapterCoreCalls,
    rehearsal: rehearsalReport,
    dispose: disposeReport,
  });
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const AstraMeleeSweepAdapterV49 = Object.freeze({
  id: 'AstraMeleeSweepAdapterV49',
  create: createAstraMeleeSweepAdapter,
  weaponPresets: WEAPON_PRESETS,
  weaponPresetNames: WEAPON_PRESET_NAMES,
  sweepSphere: sweepMeleeCapsuleVsSphere,
  sweepCapsule: sweepMeleeCapsuleVsCapsule,
  coreId: ASTRA_CORE_IDS.advancedCcd,
});
export const EngineRehearsalBridgeV49 = Object.freeze({
  id: 'EngineRehearsalBridgeV49',
  run: runEngineRehearsalWithAdapters,
  coreId: ASTRA_CORE_IDS.engineIntegrationQa,
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'combat', deps: ADAPTER_DEPENDENCY_IDS });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0,
  renderTargetsAllocatedByAdapter: 0,
  extraLights: 0,
  drawCallsAdded: 0,
  maxWeapons: 64,
  maxTargets: 128,
  maxHitsDefault: 8,
  maxHitsLimit: 64,
  defaultTolerance: 1e-5,
  maxNodesDefault: 4096,
  maxNodesCeiling: 100000,
  maxRefineNodes: 65536,
  refineSamples: 64,
  contactEpsilon: 1e-7,
  defaultCapsuleSamples: 5,
  maxCapsuleSamples: 17,
  weaponPresets: 3,
  coreCallsPerSphereTarget: 1,
  coreCallsPerCapsuleTarget: 5,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  WEAPON_PRESETS, WEAPON_PRESET_NAMES,
  MELEE_ADAPTER_OPTION_KEYS, WEAPON_SPEC_KEYS, WEAPON_CAPSULE_KEYS, TARGET_REGISTER_KEYS, TARGET_INLINE_KEYS,
  TARGET_POSE_KEYS, CAPSULE_SPEC_KEYS, SWEEP_QUERY_KEYS, CAPSULE_SWEEP_OPTION_KEYS, REHEARSAL_OPTION_KEYS,
  pointSegmentClosest, segmentSegmentClosest,
  sweepMeleeCapsuleVsSphere, sweepMeleeCapsuleVsCapsule,
  createAstraMeleeSweepAdapter, runEngineRehearsalWithAdapters,
  AstraMeleeSweepAdapterV49, EngineRehearsalBridgeV49,
});
export default DEFAULT_EXPORT;
