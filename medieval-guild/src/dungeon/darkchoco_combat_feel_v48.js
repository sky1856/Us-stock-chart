// darkchoco_combat_feel_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「전투 타격감 · 프레넬 림 · 머터리얼 캐시」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "타격감 · 프레넬 · 캐시 업그레이드" (v4.8 전투 연출/자원 계층)
//
// 본편(dungeon3d.js · index.html)과 병렬 모듈(darkchoco_render_v48.js) 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈 · Three.js r147 호환 · 결정론(Math.random 없음) · DOM 없음.
//
//  ■ ① 상용 ARPG 타격감 코어 — 히트스톱(Hit-Stop) + 공격 방향 마이크로 쉐이크
//    · createHitStopController(opts) — 크리티컬/강타/보스 타격 시 애니메이션·파티클만 30~70ms 일시 정지.
//      step(rawDt) 가 { animDt, particleDt, cameraDt, hudDt, animScale, remainingMs } 를 분리 반환:
//      animScale 은 0..1(동결 비율), cameraDt·hudDt 는 항상 실경과 rawDt 그대로 → 카메라·HUD 는 멈추지 않는다.
//      프레임률(30/60/120Hz)과 무관하게 동결 총량(ms)이 같다(부분 프레임은 비율 진행).
//      연타 시 잔여는 max(기존, 신규) 병합 · maxMs 상한 클램프.
//    · createMicroShake(opts) — 공격 방향 벡터(dir, 선택적 카메라 기저 right/up)를 받아
//      감쇠 스프링(언더댐핑) 2축 오프셋을 적분. trigger 마다 속도 임펄스 누적(최대 maxAccum 클램프)·
//      변위 maxOffset 클램프 · 정지 임계 이하에서 0 스냅. step(dt, out) 는 재사용 버퍼에 기록(제자리 갱신).
//    · createCombatFeelCore(opts) — onHit({ kind, dir, power, crit, ms, basis }) 한 번으로
//      히트스톱 + 방향 쉐이크를 동시 발동, step(rawDt) 가 애니/파티클/카메라/HUD 시간을 분리 보고.
//
//  ■ ② 프레넬(Fresnel) 피격·무적·버프 림 셰이더 패치 (onBeforeCompile · 재질 복제 0)
//    · createFresnelRimBank(THREE, opts) — 공유 uniform 1세트
//      { uFresnelColor, uFresnelIntensity, uFresnelFlash, uFresnelPower } 를 들고,
//      patch(material) 가 MeshStandard/Physical 재질의 onBeforeCompile 에 프레넬 림 발광을 주입.
//      모든 패치 재질이 "같은 uniform 객체"를 참조(재질 clone 0 · 히트 시 생성/GC 0).
//    · 상태 4종(FRESNEL_PRESETS): hit 피격 흰/붉은 플래시 · frost 빙결 푸른 서리 ·
//      blessing 여신 축복 금빛 · elite 정예 보라 오라(무한 펄스).
//      setStatus/triggerHit → update(dt) 가 상태 가중치를 합성해 uniform 을 제자리 갱신.
//    · unpatch(material) 는 원본 onBeforeCompile·customProgramCacheKey·userData 마커를 정확히 복원,
//      dispose() 는 패치 전부 해제 + uniform 0 + 핸들 참조 0(멱등 · uniform 누수 0).
//
//  ■ ③ 탄성 넉백 · 사망 임펄스(Death Impulse) · 머터리얼/지오메트리 공유 캐시
//    · createKnockbackState/applyKnockbackImpulse/stepKnockback/knockbackEnergy — 피격 방향 탄성
//      넉백(스프링-감쇠 언더댐핑 곡선): 밀려나 살짝 되돌아온 뒤 0 으로 수렴, 에너지 단조 감소.
//    · createKnockbackPool(opts) — 고정 슬롯 사각 풀(제자리 갱신 · settle 슬롯 재사용)로 적 id 별 넉백 상태 관리.
//    · createDeathImpulseSystem(opts) — 처치 시 짧은 넉백(지수 마찰 슬라이드) + 쓰러짐(토플) +
//      페이드아웃(축소·침강) 수명주기. 완료 시 부모에서 분리하고 슬롯 참조를 비운다(누수 0).
//      공유 재질/지오메트리는 해제하지 않음(MaterialCache 소관) — 반복 처치/dispose 멱등.
//    · createMaterialCache(THREE, opts) — 정규화 키(canonicalMaterialKey / canonicalGeometryKey) 기반
//      공유 풀. acquireMaterial/acquireGeometry 는 같은 키면 같은 인스턴스 반환(참조 카운트),
//      반복 스폰 시 생성 수 고정 → 메모리 증가 차단. stats() 로 히트율 산출 · dispose() 1회 해제(멱등).
//
//  · 입력 검증: 생성 옵션은 fail-closed(알 수 없는 키·범위 밖 값 → 예외), 런타임 입력은 무시/거부.
//  · 검증: qa/test_darkchoco_combat_feel_v48.js (Node · 실제 r147 three.min.js)
//          qa/combat_feel_v48_preview.html + qa/smoke_darkchoco_combat_feel_v48.py (Playwright WebGL2 1920×1080 1컷)
//          → /workspace/downloads/darkchoco-v48-combat-feel.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_combat_feel_v48';
export const MODULE_VERSION = '48.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const fract = (x) => x - Math.floor(x);
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

function requireTHREE(THREE, ctors, label) {
  if (!THREE || (typeof THREE !== 'object' && typeof THREE !== 'function')) {
    throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  }
  for (const k of ctors || []) {
    if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  }
  return THREE;
}
function checkKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (!hasOwn(allowed, k)) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  }
  return input;
}
function numOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  const v = o[key];
  if (!isFiniteNum(v)) throw new TypeError(label + '.' + key + ': 유한한 숫자여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}
function intOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  const v = o[key];
  if (!isInt(v)) throw new TypeError(label + '.' + key + ': 정수여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}
function hexOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  const v = o[key];
  if (!isInt(v) || v < 0x000000 || v > 0xffffff) throw new TypeError(label + '.' + key + ': 0x000000..0xffffff 정수(hex) 여야 합니다');
  return v;
}
function freezeDeep(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const k of Object.keys(obj)) freezeDeep(obj[k]);
  }
  return obj;
}
function vec3Parts(v) {
  if (Array.isArray(v)) {
    if (v.length < 3 || !isFiniteNum(v[0]) || !isFiniteNum(v[1]) || !isFiniteNum(v[2])) return null;
    return [v[0], v[1], v[2]];
  }
  if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) return [v.x, v.y, v.z];
  return null;
}

/* ════════════════════════════════════════════════════════════════════════
   ① 상용 ARPG 타격감 코어 — 히트스톱(Hit-Stop)
   ════════════════════════════════════════════════════════════════════════ */
export const HITSTOP_LIMITS = Object.freeze({ minMs: 30, maxMs: 70 });
export const HIT_KINDS = Object.freeze(['light', 'heavy', 'crit', 'boss']);
// 기본 동결 시간(ms) — 극타입만 30~70ms 구간. light 는 0(정지 없음).
export const HITSTOP_KIND_MS = Object.freeze({ light: 0, heavy: 42, crit: 56, boss: 68 });
// 무기 타입별 마이크로 쉐이크 파워 배율
export const HIT_SHAKE_SCALE = Object.freeze({ light: 0.35, heavy: 0.85, crit: 1.0, boss: 1.3 });
export const HITSTOP_OPTION_RANGES = Object.freeze({
  minMs: Object.freeze({ min: 0, max: 70, def: 30 }),
  maxMs: Object.freeze({ min: 30, max: 70, def: 70 }),
});

export function normalizeHitStopOptions(opts) {
  checkKeys(opts, { minMs: 1, maxMs: 1 }, 'HitStop');
  const o = opts || {};
  const minMs = numOpt(o, 'minMs', HITSTOP_OPTION_RANGES.minMs, 'HitStop');
  const maxMs = numOpt(o, 'maxMs', HITSTOP_OPTION_RANGES.maxMs, 'HitStop');
  if (minMs > maxMs) throw new RangeError('HitStop: minMs 는 maxMs 이하여야 합니다 — ' + minMs + ' > ' + maxMs);
  return Object.freeze({ minMs, maxMs });
}

/** 타입(또는 ms 덮어쓰기) → 실제 히트스톱 ms. light 는 0, 그 외/덮어쓰기는 30~70ms 로 클램프. */
export function resolveHitStopMs(kind, overrideMs) {
  if (!HIT_KINDS.includes(kind)) throw new TypeError('HitStop: 알 수 없는 타격 타입 — ' + String(kind));
  if (overrideMs === undefined || overrideMs === null) return HITSTOP_KIND_MS[kind];
  if (!isFiniteNum(overrideMs)) throw new TypeError('HitStop: ms 는 유한한 숫자여야 합니다');
  if (overrideMs <= 0) return 0;
  return clamp(overrideMs, HITSTOP_LIMITS.minMs, HITSTOP_LIMITS.maxMs);
}

/** 순수 함수 — 잔여 히트스톱(ms)과 실경과 rawDt(초)로 이번 프레임 애니/파티클 배율(0..1)을 계산. */
export function stepHitStop(remainingMs, rawDt) {
  const before = Math.max(0, isFiniteNum(remainingMs) ? remainingMs : 0);
  const dt = isFiniteNum(rawDt) && rawDt > 0 ? rawDt : 0;
  const dtMs = dt * 1000;
  if (before <= 0 || dtMs <= 0) {
    return { remainingMs: before, frozenMs: 0, animScale: before > 0 ? 0 : 1 };
  }
  const frozenMs = Math.min(before, dtMs);
  return { remainingMs: before - frozenMs, frozenMs, animScale: 1 - frozenMs / dtMs };
}

/**
 * createHitStopController(opts) — 애니/파티클만 동결하는 히트스톱 시계.
 * trigger(kind, overrideMs) · step(rawDt) → { animDt, particleDt, cameraDt, hudDt, animScale, remainingMs, active, frozenMs }.
 */
export function createHitStopController(opts) {
  const o = normalizeHitStopOptions(opts);
  let remainingMs = 0;
  const st = {
    kind: 'hitstop', triggers: 0, applied: 0, merged: 0, frames: 0, frozenFrames: 0,
    totalFrozenMs: 0, lastMs: 0, peakMs: 0, resets: 0,
  };
  const out = {
    rawDt: 0, animScale: 1, particleScale: 1, cameraScale: 1, hudScale: 1,
    animDt: 0, particleDt: 0, cameraDt: 0, hudDt: 0, frozenMs: 0, remainingMs: 0, active: false,
  };
  function trigger(kind, overrideMs) {
    st.triggers += 1;
    let ms = resolveHitStopMs(kind, overrideMs);
    if (ms > 0) ms = clamp(ms, o.minMs, o.maxMs);
    if (ms <= 0) return 0;
    st.applied += 1;
    if (remainingMs > 0) st.merged += 1;
    if (ms > remainingMs) remainingMs = ms;
    st.lastMs = ms;
    if (remainingMs > st.peakMs) st.peakMs = remainingMs;
    return ms;
  }
  function step(rawDt, target) {
    const dt = isFiniteNum(rawDt) && rawDt > 0 ? rawDt : 0;
    const dtMs = dt * 1000;
    const before = remainingMs;
    const frozenMs = Math.min(before, dtMs);
    remainingMs = before - frozenMs;
    const animScale = dtMs > 0 ? 1 - frozenMs / dtMs : (before > 0 ? 0 : 1);
    if (frozenMs > 0) { st.totalFrozenMs += frozenMs; st.frozenFrames += 1; }
    st.frames += 1;
    const t = target || out;
    t.rawDt = dt;
    t.animScale = animScale;
    t.particleScale = animScale;
    t.cameraScale = 1;
    t.hudScale = 1;
    t.animDt = dt * animScale;
    t.particleDt = dt * animScale;
    t.cameraDt = dt;
    t.hudDt = dt;
    t.frozenMs = frozenMs;
    t.remainingMs = remainingMs;
    t.active = remainingMs > 0;
    return t;
  }
  function reset() { remainingMs = 0; st.resets += 1; }
  function dispose() {
    remainingMs = 0;
    return { disposed: true, kind: 'hitstop', remainingMs: 0 };
  }
  return {
    kind: 'hitstop', options: o, trigger, step, reset, dispose,
    getRemainingMs: () => remainingMs,
    isActive: () => remainingMs > 0,
    stats: () => ({ ...st, remainingMs }),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ① 공격 방향 감쇠 스프링 마이크로 카메라 쉐이크
   ════════════════════════════════════════════════════════════════════════ */
export const MICRO_SHAKE_DEFAULTS = Object.freeze({
  stiffness: 250,     // 스프링 상수 k (1/s²)
  damping: 18,        // 감쇠 계수 c (1/s) — 언더댐핑 ζ≈0.57 로 살짝 반동
  impulse: 1.15,      // power 1 당 초기 속도 임펄스 (m/s)
  maxOffset: 0.07,    // 카메라 변위 상한 (m)
  maxAccum: 1.8,      // 연타 누적 속도 상한 (m/s) — 2연타쯤에서 포화
  maxImpulse: 2.0,    // 1회 power 상한 — 보스 배율 1.3 수용
  restOffset: 0.0004, // 정지 스냅 변위 임계 (m)
  restSpeed: 0.008,   // 정지 스냅 속도 임계 (m/s)
  maxDt: 1 / 120,     // 적분 서브스텝 상한 (s)
});
export const MICRO_SHAKE_RANGES = Object.freeze({
  stiffness: Object.freeze({ min: 40, max: 900, def: 250 }),
  damping: Object.freeze({ min: 4, max: 90, def: 18 }),
  impulse: Object.freeze({ min: 0.05, max: 6, def: 1.15 }),
  maxOffset: Object.freeze({ min: 0.005, max: 0.30, def: 0.07 }),
  maxAccum: Object.freeze({ min: 0.02, max: 6, def: 1.8 }),
  maxImpulse: Object.freeze({ min: 0.05, max: 4, def: 2.0 }),
  restOffset: Object.freeze({ min: 1e-5, max: 0.02, def: 0.0004 }),
  restSpeed: Object.freeze({ min: 1e-4, max: 0.5, def: 0.008 }),
  maxDt: Object.freeze({ min: 1 / 480, max: 1 / 20, def: 1 / 120 }),
});

export function normalizeMicroShakeOptions(opts) {
  checkKeys(opts, { stiffness: 1, damping: 1, impulse: 1, maxOffset: 1, maxAccum: 1, maxImpulse: 1, restOffset: 1, restSpeed: 1, maxDt: 1 }, 'MicroShake');
  const o = opts || {};
  const r = {};
  for (const k of Object.keys(MICRO_SHAKE_RANGES)) r[k] = numOpt(o, k, MICRO_SHAKE_RANGES[k], 'MicroShake');
  return Object.freeze(r);
}

/**
 * 공격 방향 → 카메라 평면 2D 단위 벡터.
 * basis { right, up } 가 있으면 3D dir 을 내적 투영, 없으면 (x, z) 지면 방향(2D dir {x,y} 도 허용).
 * out 에 {x,y} 기록, 유효하지 않으면 false.
 */
export function projectShakeDirection(dir, basis, out) {
  const d = vec3Parts(dir);
  if (!d) return false;
  let dx = 0; let dy = 0;
  if (basis !== undefined && basis !== null) {
    if (!isPlainObject(basis)) throw new TypeError('MicroShake: basis 는 { right, up } 객체여야 합니다');
    const r = vec3Parts(basis.right);
    const u = vec3Parts(basis.up);
    if (!r || !u) throw new TypeError('MicroShake: basis.right/up 은 3D 벡터여야 합니다');
    dx = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
    dy = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  } else if (d[2] !== 0 || (d[0] === 0 && d[1] === 0)) {
    dx = d[0]; dy = d[2];
  } else {
    dx = d[0]; dy = d[1];
  }
  const len = Math.hypot(dx, dy);
  if (!(len > 1e-9)) { out.x = 0; out.y = 0; return false; }
  out.x = dx / len;
  out.y = dy / len;
  return true;
}

export function createMicroShake(opts) {
  const o = normalizeMicroShakeOptions(opts);
  let x = 0; let y = 0; let vx = 0; let vy = 0;
  const st = { kind: 'micro_shake', triggers: 0, clamped: 0, steps: 0, restSnaps: 0, ignoredDir: 0, peak: 0, peakSpeed: 0 };
  const dirOut = { x: 0, y: 0 };
  const last = { x: 0, y: 0, vx: 0, vy: 0, magnitude: 0, active: false };
  function writeOut(t) {
    t.x = x; t.y = y; t.vx = vx; t.vy = vy;
    t.magnitude = Math.hypot(x, y);
    t.active = (x !== 0 || y !== 0 || vx !== 0 || vy !== 0);
    return t;
  }
  function trigger(dir, power, basis) {
    const p = power === undefined ? 1 : (isFiniteNum(power) ? clamp(power, 0, o.maxImpulse) : 0);
    if (!(p > 0)) return 0;
    if (!projectShakeDirection(dir, basis, dirOut)) { st.ignoredDir += 1; return 0; }
    const dv = p * o.impulse;
    vx += dirOut.x * dv;
    vy += dirOut.y * dv;
    let sp = Math.hypot(vx, vy);
    if (sp > o.maxAccum) {
      const s = o.maxAccum / sp;
      vx *= s; vy *= s;
      sp = o.maxAccum;
      st.clamped += 1;
    }
    let m = Math.hypot(x, y);
    if (m > o.maxOffset) { const s = o.maxOffset / m; x *= s; y *= s; m = o.maxOffset; }
    st.triggers += 1;
    if (sp > st.peakSpeed) st.peakSpeed = sp;
    if (m > st.peak) st.peak = m;
    return sp;
  }
  function step(dt, out) {
    const dtc = isFiniteNum(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (dtc > 0 && (x !== 0 || y !== 0 || vx !== 0 || vy !== 0)) {
      const n = Math.max(1, Math.ceil(dtc / o.maxDt));
      const h = dtc / n;
      for (let i = 0; i < n; i += 1) {
        const ax = -o.stiffness * x - o.damping * vx;
        const ay = -o.stiffness * y - o.damping * vy;
        vx += ax * h; vy += ay * h;
        x += vx * h; y += vy * h;
        const sp = Math.hypot(vx, vy);
        if (sp > o.maxAccum) { const s = o.maxAccum / sp; vx *= s; vy *= s; }
        const m = Math.hypot(x, y);
        if (m > o.maxOffset) { const s = o.maxOffset / m; x *= s; y *= s; }
      }
      st.steps += 1;
      const m = Math.hypot(x, y);
      const sp = Math.hypot(vx, vy);
      if (m > st.peak) st.peak = m;
      if (sp > st.peakSpeed) st.peakSpeed = sp;
      if (m <= o.restOffset && sp <= o.restSpeed) {
        x = 0; y = 0; vx = 0; vy = 0;
        st.restSnaps += 1;
      }
    }
    return writeOut(out || last);
  }
  function sample(out) { return writeOut(out || last); }
  function reset() { x = 0; y = 0; vx = 0; vy = 0; st.restSnaps += 1; }
  function dispose() { reset(); return { disposed: true, kind: 'micro_shake', active: false }; }
  return {
    kind: 'micro_shake', options: o, trigger, step, sample, reset, dispose,
    isActive: () => (x !== 0 || y !== 0 || vx !== 0 || vy !== 0),
    getState: () => writeOut({}),
    stats: () => ({ ...st, x, y, vx, vy, magnitude: Math.hypot(x, y) }),
  };
}

/** 전투 타격감 코어 — onHit 한 번으로 히트스톱 + 방향 쉐이크를 묶고, step 이 시간을 4계통으로 분리한다. */
export function createCombatFeelCore(opts) {
  checkKeys(opts, { hitstop: 1, shake: 1 }, 'CombatFeelCore');
  const o = opts || {};
  const hitstop = createHitStopController(o.hitstop);
  const shake = createMicroShake(o.shake);
  const shakeOut = { x: 0, y: 0, vx: 0, vy: 0, magnitude: 0, active: false };
  const out = {
    animDt: 0, particleDt: 0, cameraDt: 0, hudDt: 0, animScale: 1,
    remainingMs: 0, hitstopActive: false, frozenMs: 0,
    shakeX: 0, shakeY: 0, shakeMag: 0,
  };
  function onHit(hit) {
    if (!isPlainObject(hit)) throw new TypeError('CombatFeelCore.onHit: hit 객체가 필요합니다');
    checkKeys(hit, { kind: 1, crit: 1, dir: 1, power: 1, ms: 1, basis: 1 }, 'CombatFeelCore.onHit');
    let kind = hit.kind;
    if (kind === undefined) kind = hit.crit === true ? 'crit' : 'heavy';
    if (!HIT_KINDS.includes(kind)) throw new TypeError('CombatFeelCore.onHit: 알 수 없는 타격 타입 — ' + String(kind));
    const ms = hitstop.trigger(kind, hit.ms);
    const power = hit.power === undefined ? 1 : (isFiniteNum(hit.power) ? clamp(hit.power, 0, 1) : 0);
    const dir = hit.dir === undefined ? { x: 0, y: 0, z: 1 } : hit.dir;
    const sp = shake.trigger(dir, power * HIT_SHAKE_SCALE[kind], hit.basis);
    return { kind, hitstopMs: ms, shakeSpeed: sp };
  }
  function step(rawDt, target) {
    const hs = hitstop.step(rawDt);
    // 카메라는 히트스톱에 동결되지 않고 실경과(cameraDt)로 계속 감쇠한다.
    shake.step(hs.cameraDt, shakeOut);
    const t = target || out;
    t.animDt = hs.animDt;
    t.particleDt = hs.particleDt;
    t.cameraDt = hs.cameraDt;
    t.hudDt = hs.hudDt;
    t.animScale = hs.animScale;
    t.remainingMs = hs.remainingMs;
    t.hitstopActive = hs.active;
    t.frozenMs = hs.frozenMs;
    t.shakeX = shakeOut.x;
    t.shakeY = shakeOut.y;
    t.shakeMag = shakeOut.magnitude;
    return t;
  }
  function reset() { hitstop.reset(); shake.reset(); }
  function dispose() {
    return { disposed: true, kind: 'combat_feel_core', hitstop: hitstop.dispose(), shake: shake.dispose() };
  }
  return { kind: 'combat_feel_core', onHit, step, reset, dispose, hitstop, shake, getState: () => ({ ...out }) };
}

/* ════════════════════════════════════════════════════════════════════════
   ② 프레넬(Fresnel) 림 셰이더 패치 — 공유 uniform · 재질 복제 0
   ════════════════════════════════════════════════════════════════════════ */
export const FRESNEL_STATUS_KEYS = Object.freeze(['hit', 'frost', 'blessing', 'elite']);
export const FRESNEL_PRESETS = Object.freeze({
  hit: freezeDeep({
    ko: '피격 플래시', color: [1.00, 0.32, 0.24], intensity: 2.10, flash: 1.10,
    durationMs: 170, decayPow: 2.0, pulseAmp: 0.0, pulseHz: 0.0, infinite: false,
  }),
  frost: freezeDeep({
    ko: '빙결 서리', color: [0.38, 0.78, 1.00], intensity: 1.15, flash: 0.10,
    durationMs: 3000, decayPow: 1.0, pulseAmp: 0.06, pulseHz: 1.6, infinite: false,
  }),
  blessing: freezeDeep({
    ko: '여신 축복', color: [1.00, 0.80, 0.36], intensity: 1.45, flash: 0.16,
    durationMs: 4000, decayPow: 1.0, pulseAmp: 0.12, pulseHz: 0.9, infinite: false,
  }),
  elite: freezeDeep({
    ko: '정예 오라', color: [0.64, 0.34, 1.00], intensity: 0.95, flash: 0.0,
    durationMs: 0, decayPow: 1.0, pulseAmp: 0.32, pulseHz: 1.25, infinite: true,
  }),
});
export const FRESNEL_MARK_KEY = '__dcFresnelV48';
export const FRESNEL_SHADER = Object.freeze({
  CACHE_KEY: 'dc_fresnel_rim_v48',
  MARK: 'DC_FRESNEL_V48',
  UNIFORM_NAMES: Object.freeze(['uFresnelColor', 'uFresnelIntensity', 'uFresnelFlash', 'uFresnelPower']),
  PARS: [
    'uniform vec3 uFresnelColor;',
    'uniform float uFresnelIntensity;',
    'uniform float uFresnelFlash;',
    'uniform float uFresnelPower;',
    '',
  ].join('\n'),
  PATCH: [
    '#include <emissivemap_fragment>',
    '{',
    '\tvec3 dcFresnelV = normalize( vViewPosition );',
    '\tfloat dcFresnelF = pow( 1.0 - clamp( dot( normalize( normal ), dcFresnelV ), 0.0, 1.0 ), uFresnelPower );',
    '\ttotalEmissiveRadiance += uFresnelColor * ( uFresnelIntensity * dcFresnelF ) + vec3( 1.0, 0.94, 0.88 ) * ( uFresnelFlash * dcFresnelF * dcFresnelF ); // DC_FRESNEL_V48',
    '}',
    '',
  ].join('\n'),
});
export const FRESNEL_OPTION_RANGES = Object.freeze({
  power: Object.freeze({ min: 0.5, max: 8, def: 3.0 }),
  maxDurationMs: Object.freeze({ min: 100, max: 600000, def: 60000 }),
});

export function normalizeFresnelOptions(opts) {
  checkKeys(opts, { power: 1, maxDurationMs: 1 }, 'FresnelRimBank');
  const o = opts || {};
  return Object.freeze({
    power: numOpt(o, 'power', FRESNEL_OPTION_RANGES.power, 'FresnelRimBank'),
    maxDurationMs: numOpt(o, 'maxDurationMs', FRESNEL_OPTION_RANGES.maxDurationMs, 'FresnelRimBank'),
  });
}

/** onBeforeCompile 로 받은 shader 에 공유 uniform 객체 참조를 연결하고 프레넬 림 코드를 주입(멱등). */
export function applyFresnelRimToShader(shader, uniforms, stats) {
  if (!shader || !shader.uniforms || typeof shader.fragmentShader !== 'string') {
    throw new TypeError('applyFresnelRimToShader: shader(uniforms · fragmentShader) 가 필요합니다');
  }
  if (shader.fragmentShader.includes(FRESNEL_SHADER.MARK)) {
    if (shader.uniforms.uFresnelIntensity !== uniforms.uFresnelIntensity) {
      throw new Error('applyFresnelRimToShader: 같은 shader 에 다른 uniform 세트가 이미 적용되어 있습니다');
    }
    return false;
  }
  const includeToken = '#include <emissivemap_fragment>';
  const count = shader.fragmentShader.split(includeToken).length - 1;
  if (count !== 1) {
    throw new Error('applyFresnelRimToShader: emissivemap_fragment 청크를 정확히 1개 찾지 못했습니다 (count=' + count + ')');
  }
  shader.uniforms.uFresnelColor = uniforms.uFresnelColor;
  shader.uniforms.uFresnelIntensity = uniforms.uFresnelIntensity;
  shader.uniforms.uFresnelFlash = uniforms.uFresnelFlash;
  shader.uniforms.uFresnelPower = uniforms.uFresnelPower;
  shader.fragmentShader = FRESNEL_SHADER.PARS + shader.fragmentShader.replace(includeToken, FRESNEL_SHADER.PATCH);
  if (stats) stats.shaderApplies += 1;
  return true;
}

/**
 * createFresnelRimBank(THREE, opts) — 공유 uniform 1세트를 가진 프레넬 림 뱅크.
 * patch(material) · unpatch(material) · setStatus(name, { durationMs }) · triggerHit() · clearStatus(name) ·
 * update(dt) · getState() · stats() · dispose().
 */
export function createFresnelRimBank(THREE, opts) {
  requireTHREE(THREE, ['Color'], 'FresnelRimBank');
  const o = normalizeFresnelOptions(opts);
  const uniforms = {
    uFresnelColor: { value: new THREE.Color(0, 0, 0) },
    uFresnelIntensity: { value: 0 },
    uFresnelFlash: { value: 0 },
    uFresnelPower: { value: o.power },
  };
  const statuses = {};
  for (const k of FRESNEL_STATUS_KEYS) statuses[k] = { active: false, remainingMs: 0, durationMs: 0, elapsedMs: 0 };
  const st = {
    kind: 'fresnel_rim', statusSets: 0, triggers: 0, updates: 0, patches: 0, patchIdempotent: 0,
    unpatches: 0, shaderApplies: 0, maxIntensity: 0, clears: 0, statusExpiries: 0, errors: 0,
  };
  const patched = new Map();
  const stateOut = { intensity: 0, flash: 0, r: 0, g: 0, b: 0, activeCount: 0, active: [] };
  let disposedReport = null;
  let activeCount = 0;

  function zeroUniforms() {
    uniforms.uFresnelColor.value.setRGB(0, 0, 0);
    uniforms.uFresnelIntensity.value = 0;
    uniforms.uFresnelFlash.value = 0;
  }
  function setStatus(name, opt) {
    if (!FRESNEL_STATUS_KEYS.includes(name)) throw new TypeError('FresnelRimBank.setStatus: 알 수 없는 상태 — ' + String(name));
    checkKeys(opt, { durationMs: 1 }, 'FresnelRimBank.setStatus');
    const preset = FRESNEL_PRESETS[name];
    let dur = 0;
    if (!preset.infinite) {
      dur = (opt && opt.durationMs !== undefined)
        ? numOpt(opt, 'durationMs', { min: 1, max: o.maxDurationMs, def: preset.durationMs }, 'FresnelRimBank.setStatus')
        : preset.durationMs;
    }
    const s = statuses[name];
    s.active = true;
    s.remainingMs = dur;
    s.durationMs = dur;
    s.elapsedMs = 0;
    st.statusSets += 1;
    if (name === 'hit') st.triggers += 1;
    return { name, durationMs: dur };
  }
  function clearStatus(name) {
    if (!FRESNEL_STATUS_KEYS.includes(name)) throw new TypeError('FresnelRimBank.clearStatus: 알 수 없는 상태 — ' + String(name));
    const s = statuses[name];
    const was = s.active;
    s.active = false; s.remainingMs = 0; s.durationMs = 0; s.elapsedMs = 0;
    st.clears += 1;
    return was;
  }
  function triggerHit() { return setStatus('hit'); }
  function update(dt) {
    const step = isFiniteNum(dt) && dt > 0 ? dt : 0;
    const dtMs = step * 1000;
    st.updates += 1;
    let wcR = 0; let wcG = 0; let wcB = 0; let wi = 0; let wf = 0; let count = 0;
    for (let i = 0; i < FRESNEL_STATUS_KEYS.length; i += 1) {
      const k = FRESNEL_STATUS_KEYS[i];
      const s = statuses[k];
      if (!s.active) continue;
      const p = FRESNEL_PRESETS[k];
      s.elapsedMs += dtMs;
      if (!p.infinite) {
        s.remainingMs -= dtMs;
        if (s.remainingMs <= 0) {
          s.remainingMs = 0; s.active = false; st.statusExpiries += 1;
          continue;
        }
      }
      let w = p.infinite ? 1 : Math.pow(clamp(s.remainingMs / s.durationMs, 0, 1), p.decayPow);
      if (p.pulseAmp > 0 && p.pulseHz > 0) w *= 1 + p.pulseAmp * Math.sin(TAU * p.pulseHz * (s.elapsedMs / 1000));
      if (!(w > 0)) continue;
      count += 1;
      const pw = p.intensity * w;
      wcR += p.color[0] * pw; wcG += p.color[1] * pw; wcB += p.color[2] * pw;
      wi += pw; wf += p.flash * w;
    }
    activeCount = count;
    if (wi > 1e-6) {
      uniforms.uFresnelColor.value.setRGB(wcR / wi, wcG / wi, wcB / wi);
      uniforms.uFresnelIntensity.value = wi;
      uniforms.uFresnelFlash.value = wf;
      if (wi > st.maxIntensity) st.maxIntensity = wi;
    } else {
      zeroUniforms();
    }
    return wi;
  }
  function patch(material) {
    if (disposedReport) throw new Error('FresnelRimBank.patch: 이미 dispose 된 bank 입니다');
    if (!material || !material.isMaterial || (material.isMeshStandardMaterial !== true && material.isMeshPhysicalMaterial !== true)) {
      throw new TypeError('FresnelRimBank.patch: MeshStandardMaterial/MeshPhysicalMaterial 만 패치할 수 있습니다');
    }
    if (patched.has(material)) { st.patchIdempotent += 1; return patched.get(material); }
    if (material.userData && material.userData[FRESNEL_MARK_KEY]) {
      throw new Error('FresnelRimBank.patch: 이미 다른 bank 에 패치된 재질입니다');
    }
    const origOnBeforeCompile = material.onBeforeCompile;
    const origCacheKey = material.customProgramCacheKey;
    const record = {
      material, bank: null, origOnBeforeCompile, origCacheKey,
      patchedSequence: st.patches + 1, shaderApplies: 0,
    };
    material.onBeforeCompile = function dcFresnelOnBeforeCompile(shader, renderer) {
      const r = origOnBeforeCompile && origOnBeforeCompile.call(this, shader, renderer);
      if (applyFresnelRimToShader(shader, uniforms, st)) record.shaderApplies += 1;
      return r;
    };
    material.customProgramCacheKey = function dcFresnelCacheKey() {
      const base = typeof origCacheKey === 'function' ? origCacheKey.call(material) : '';
      return FRESNEL_SHADER.CACHE_KEY + '|' + base;
    };
    if (!material.userData) material.userData = {};
    material.userData[FRESNEL_MARK_KEY] = record;
    if ('needsUpdate' in material) material.needsUpdate = true;
    patched.set(material, record);
    st.patches += 1;
    return record;
  }
  function unpatch(material) {
    const rec = patched.get(material);
    if (!rec) return false;
    material.onBeforeCompile = rec.origOnBeforeCompile;
    material.customProgramCacheKey = rec.origCacheKey;
    if (material.userData) delete material.userData[FRESNEL_MARK_KEY];
    if ('needsUpdate' in material) material.needsUpdate = true;
    patched.delete(material);
    st.unpatches += 1;
    return true;
  }
  function getState() {
    const c = uniforms.uFresnelColor.value;
    stateOut.intensity = uniforms.uFresnelIntensity.value;
    stateOut.flash = uniforms.uFresnelFlash.value;
    stateOut.r = c.r; stateOut.g = c.g; stateOut.b = c.b;
    stateOut.activeCount = activeCount;
    stateOut.active = FRESNEL_STATUS_KEYS.filter((k) => statuses[k].active);
    return stateOut;
  }
  function stats() {
    return {
      ...st, patched: patched.size, activeStatuses: activeCount,
      intensity: uniforms.uFresnelIntensity.value, flash: uniforms.uFresnelFlash.value,
    };
  }
  function reset() {
    for (const k of FRESNEL_STATUS_KEYS) { statuses[k].active = false; statuses[k].remainingMs = 0; statuses[k].durationMs = 0; statuses[k].elapsedMs = 0; }
    activeCount = 0;
    zeroUniforms();
  }
  function dispose() {
    if (disposedReport) return disposedReport;
    const errors = [];
    let unpatchedCount = 0;
    for (const m of Array.from(patched.keys())) {
      try { if (unpatch(m)) unpatchedCount += 1; } catch (e) { errors.push(String(e)); st.errors += 1; }
    }
    reset();
    disposedReport = Object.freeze({
      disposed: true, kind: 'fresnel_rim', unpatched: unpatchedCount, remainingPatched: patched.size, errors,
    });
    return disposedReport;
  }
  return {
    kind: 'fresnel_rim', options: o, uniforms, setStatus, clearStatus, triggerHit, update, patch, unpatch,
    getState, stats, reset, dispose,
    has: (m) => patched.has(m),
    patchedCount: () => patched.size,
    isDisposed: () => disposedReport !== null,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ③ 탄성 넉백 (Knockback) — 스프링-감쇠 수렴
   ════════════════════════════════════════════════════════════════════════ */
export const KNOCKBACK_DEFAULTS = Object.freeze({
  stiffness: 150,     // 1/s²
  damping: 12,        // 1/s (ζ≈0.49 언더댐핑 → 살짝 되돌아오는 탄성)
  impulse: 1.0,       // power 1 당 속도 (m/s)
  maxOffset: 1.1,     // m
  maxSpeed: 9.0,      // m/s
  maxPower: 4.0,
  restOffset: 0.002,  // m
  restSpeed: 0.02,    // m/s
  maxDt: 1 / 60,
});
export const KNOCKBACK_RANGES = Object.freeze({
  stiffness: Object.freeze({ min: 20, max: 600, def: 150 }),
  damping: Object.freeze({ min: 2, max: 80, def: 12 }),
  impulse: Object.freeze({ min: 0.05, max: 8, def: 1.0 }),
  maxOffset: Object.freeze({ min: 0.05, max: 6, def: 1.1 }),
  maxSpeed: Object.freeze({ min: 0.5, max: 30, def: 9.0 }),
  maxPower: Object.freeze({ min: 0.1, max: 12, def: 4.0 }),
  restOffset: Object.freeze({ min: 1e-5, max: 0.05, def: 0.002 }),
  restSpeed: Object.freeze({ min: 1e-4, max: 0.5, def: 0.02 }),
  maxDt: Object.freeze({ min: 1 / 480, max: 1 / 20, def: 1 / 60 }),
});
const DEFAULT_KNOCKBACK_OPTIONS = Object.freeze(
  Object.keys(KNOCKBACK_RANGES).reduce((acc, k) => { acc[k] = KNOCKBACK_DEFAULTS[k]; return acc; }, {}),
);

export function normalizeKnockbackOptions(opts, label) {
  const L = label || 'Knockback';
  checkKeys(opts, Object.keys(KNOCKBACK_RANGES).reduce((a, k) => { a[k] = 1; return a; }, {}), L);
  const o = opts || {};
  const r = {};
  for (const k of Object.keys(KNOCKBACK_RANGES)) r[k] = numOpt(o, k, KNOCKBACK_RANGES[k], L);
  return Object.freeze(r);
}

export function createKnockbackState() {
  return { x: 0, z: 0, vx: 0, vz: 0, active: false, settled: true, hits: 0, peak: 0, time: 0 };
}

function dirXZ(dir, out) {
  const d = vec3Parts(dir);
  if (!d) return false;
  const len = Math.hypot(d[0], d[2]);
  if (!(len > 1e-9)) { out.x = 0; out.z = 0; return false; }
  out.x = d[0] / len; out.z = d[2] / len;
  return true;
}
const _kbDir = { x: 0, z: 0 };

/** 피격 방향 임펄스 — 속도에 dir * power * impulse 를 더하고 maxSpeed 로 클램프. */
export function applyKnockbackImpulse(state, dir, power, opts) {
  const o = opts === undefined ? DEFAULT_KNOCKBACK_OPTIONS : (opts.stiffness !== undefined && opts.maxPower !== undefined ? opts : normalizeKnockbackOptions(opts, 'Knockback'));
  if (!state || typeof state !== 'object') throw new TypeError('applyKnockbackImpulse: state 객체가 필요합니다');
  const p = isFiniteNum(power) ? clamp(power, 0, o.maxPower) : 0;
  if (!(p > 0)) return 0;
  if (!dirXZ(dir, _kbDir)) return 0;
  const dv = p * o.impulse;
  state.vx += _kbDir.x * dv;
  state.vz += _kbDir.z * dv;
  let sp = Math.hypot(state.vx, state.vz);
  if (sp > o.maxSpeed) { const s = o.maxSpeed / sp; state.vx *= s; state.vz *= s; sp = o.maxSpeed; }
  state.hits += 1;
  state.active = true;
  state.settled = false;
  return sp;
}

/** 스프링-감쇠 적분(반암시적 오일러 · 서브스텝). 반환 { x, z, speed, active, settled }. */
export function stepKnockback(state, dt, opts) {
  const o = opts === undefined ? DEFAULT_KNOCKBACK_OPTIONS : (opts.stiffness !== undefined && opts.maxPower !== undefined ? opts : normalizeKnockbackOptions(opts, 'Knockback'));
  if (!state || typeof state !== 'object') throw new TypeError('stepKnockback: state 객체가 필요합니다');
  const dtc = isFiniteNum(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
  if (dtc > 0 && state.active) {
    const n = Math.max(1, Math.ceil(dtc / o.maxDt));
    const h = dtc / n;
    for (let i = 0; i < n; i += 1) {
      const ax = -o.stiffness * state.x - o.damping * state.vx;
      const az = -o.stiffness * state.z - o.damping * state.vz;
      state.vx += ax * h; state.vz += az * h;
      state.x += state.vx * h; state.z += state.vz * h;
      const sp = Math.hypot(state.vx, state.vz);
      if (sp > o.maxSpeed) { const s = o.maxSpeed / sp; state.vx *= s; state.vz *= s; }
      const m = Math.hypot(state.x, state.z);
      if (m > o.maxOffset) { const s = o.maxOffset / m; state.x *= s; state.z *= s; }
    }
    state.time += dtc;
    const m = Math.hypot(state.x, state.z);
    const sp = Math.hypot(state.vx, state.vz);
    if (m > state.peak) state.peak = m;
    if (m <= o.restOffset && sp <= o.restSpeed) {
      state.x = 0; state.z = 0; state.vx = 0; state.vz = 0;
      state.active = false; state.settled = true;
    }
  }
  return { x: state.x, z: state.z, speed: Math.hypot(state.vx, state.vz), active: state.active, settled: state.settled };
}

/** 스프링-감쇠 계의 역학 에너지(0.5v² + 0.5kx²) — 감쇠 수렴 검증용. */
export function knockbackEnergy(state, opts) {
  const o = opts === undefined ? DEFAULT_KNOCKBACK_OPTIONS : (opts.stiffness !== undefined && opts.maxPower !== undefined ? opts : normalizeKnockbackOptions(opts, 'Knockback'));
  return 0.5 * (state.vx * state.vx + state.vz * state.vz) + 0.5 * o.stiffness * (state.x * state.x + state.z * state.z);
}

/**
 * createKnockbackPool(opts) — 고정 슬롯 넉백 풀. acquire/release(id) · trigger(id, dir, power) ·
 * step(dt) · getOffset(id, out) · stats() · dispose(). 슬롯 상태 객체는 재사용(제자리 갱신).
 */
export function createKnockbackPool(opts) {
  checkKeys(opts, { capacity: 1, physics: 1 }, 'KnockbackPool');
  const o2 = opts || {};
  const cap = o2.capacity === undefined ? 64 : intOpt(o2, 'capacity', { min: 1, max: 1024, def: 64 }, 'KnockbackPool');
  const physics = normalizeKnockbackOptions(o2.physics, 'KnockbackPool.physics');
  const states = new Array(cap);
  for (let i = 0; i < cap; i += 1) states[i] = createKnockbackState();
  const free = [];
  for (let i = cap - 1; i >= 0; i -= 1) free.push(i);
  const index = new Map();
  const slotOwner = new Array(cap).fill(null);
  const st = { kind: 'knockback_pool', capacity: cap, acquired: 0, released: 0, reused: 0, overwrites: 0, triggers: 0, steps: 0, active: 0, peakActive: 0 };
  function resetSlot(i) {
    const s = states[i];
    s.x = 0; s.z = 0; s.vx = 0; s.vz = 0; s.active = false; s.settled = true; s.hits = 0; s.peak = 0; s.time = 0;
  }
  function acquire(id) {
    if (index.has(id)) return index.get(id);
    let slot = -1;
    if (free.length > 0) {
      slot = free.pop();
    } else {
      for (let i = 0; i < cap; i += 1) {
        if (!states[i].active) { slot = i; break; }
      }
      if (slot < 0) throw new RangeError('KnockbackPool: 모든 슬롯이 활성 상태입니다 — capacity=' + cap);
      const oldId = slotOwner[slot];
      if (oldId !== null) index.delete(oldId);
      st.overwrites += 1;
    }
    const prevOwner = slotOwner[slot];
    if (prevOwner !== null) st.reused += 1;
    resetSlot(slot);
    slotOwner[slot] = id;
    index.set(id, slot);
    st.acquired += 1;
    return slot;
  }
  function release(id) {
    if (!index.has(id)) return false;
    const slot = index.get(id);
    resetSlot(slot);
    index.delete(id);
    slotOwner[slot] = null;
    free.push(slot);
    st.released += 1;
    return true;
  }
  function trigger(id, dir, power) {
    const slot = acquire(id);
    applyKnockbackImpulse(states[slot], dir, power, physics);
    st.triggers += 1;
    return slot;
  }
  function step(dt) {
    let active = 0;
    for (let i = 0; i < cap; i += 1) {
      const s = states[i];
      if (!s.active) continue;
      stepKnockback(s, dt, physics);
      if (s.active) active += 1;
    }
    st.steps += 1;
    st.active = active;
    if (active > st.peakActive) st.peakActive = active;
    return active;
  }
  function getOffset(id, out) {
    const t = out || { x: 0, z: 0, active: false };
    const slot = index.get(id);
    if (slot === undefined) { t.x = 0; t.z = 0; t.active = false; return t; }
    t.x = states[slot].x; t.z = states[slot].z; t.active = states[slot].active; t.settled = states[slot].settled;
    return t;
  }
  function reset() { for (let i = 0; i < cap; i += 1) { resetSlot(i); slotOwner[i] = null; } index.clear(); free.length = 0; for (let i = cap - 1; i >= 0; i -= 1) free.push(i); st.active = 0; }
  function stats() { return { ...st, size: index.size, free: free.length }; }
  function dispose() { reset(); return Object.freeze({ disposed: true, kind: 'knockback_pool', capacity: cap, active: 0 }); }
  return { kind: 'knockback_pool', physics, acquire, release, trigger, step, getOffset, reset, stats, dispose, activeCount: () => index.size, has: (id) => index.has(id), stateOf: (id) => states[index.get(id)] };
}

/* ════════════════════════════════════════════════════════════════════════
   ③ 사망 임펄스 (Death Impulse) — 넉백 슬라이드 + 쓰러짐 + 페이드아웃 수명주기
   ════════════════════════════════════════════════════════════════════════ */
export const DEATH_DEFAULTS = Object.freeze({
  capacity: 16,
  speed: 3.4,          // power 1 당 초기 슬라이드 속도 (m/s)
  friction: 7.5,       // 지수 마찰 (1/s)
  maxSlide: 1.8,       // 최대 슬라이드 (m)
  holdMs: 120,         // 쓰러짐 시작 후 페이드 시작까지 (ms)
  toppleMs: 260,       // 쓰러짐(토플) 지속 (ms)
  fadeMs: 420,         // 축소·침강 페이드 (ms)
  sink: 0.55,          // 페이드 중 침강 (m)
  toppleRad: 1.30,     // 최대 쓰러짐 각 (rad)
  shrinkTo: 0.05,      // 페이드 종료 시 축소 배율
  maxPower: 4.0,
});
export const DEATH_RANGES = Object.freeze({
  capacity: Object.freeze({ min: 1, max: 256, def: 16, int: true }),
  speed: Object.freeze({ min: 0.2, max: 20, def: 3.4 }),
  friction: Object.freeze({ min: 0.5, max: 40, def: 7.5 }),
  maxSlide: Object.freeze({ min: 0.05, max: 12, def: 1.8 }),
  holdMs: Object.freeze({ min: 0, max: 2000, def: 120 }),
  toppleMs: Object.freeze({ min: 30, max: 2000, def: 260 }),
  fadeMs: Object.freeze({ min: 60, max: 3000, def: 420 }),
  sink: Object.freeze({ min: 0, max: 3, def: 0.55 }),
  toppleRad: Object.freeze({ min: 0, max: Math.PI * 0.5, def: 1.30 }),
  shrinkTo: Object.freeze({ min: 0, max: 0.95, def: 0.05 }),
  maxPower: Object.freeze({ min: 0.1, max: 12, def: 4.0 }),
});

export function normalizeDeathOptions(opts) {
  checkKeys(opts, Object.keys(DEATH_RANGES).reduce((a, k) => { a[k] = 1; return a; }, {}), 'DeathImpulse');
  const o = opts || {};
  const r = {};
  for (const k of Object.keys(DEATH_RANGES)) {
    if (DEATH_RANGES[k].int) r[k] = intOpt(o, k, DEATH_RANGES[k], 'DeathImpulse');
    else r[k] = numOpt(o, k, DEATH_RANGES[k], 'DeathImpulse');
  }
  return Object.freeze(r);
}

/**
 * createDeathImpulseSystem(opts) — 적 처치 시 짧은 넉백 + 쓰러짐 + 페이드아웃을 관리.
 * kill(target, { dir, power }) 은 target.group(Object3D) 의 transform 을 직접 갱신하고,
 * 수명이 끝나면 부모에서 분리(group.parent.remove)·visible=false·슬롯 참조 해제(누수 0).
 * 공유 재질/지오메트리는 절대 dispose 하지 않는다(MaterialCache 소관).
 * step(dt) · getActiveCount() · stats() · dispose().
 */
export function createDeathImpulseSystem(opts) {
  const o = normalizeDeathOptions(opts);
  const slots = new Array(o.capacity);
  for (let i = 0; i < o.capacity; i += 1) {
    slots[i] = {
      active: false, group: null, dirX: 0, dirZ: 0, v0: 0, ageMs: 0, phase: 'idle',
      startX: 0, startY: 0, startZ: 0, baseRotX: 0, baseRotY: 0, baseRotZ: 0,
      baseScaleX: 1, baseScaleY: 1, baseScaleZ: 1, slide: 0, progress: 0, detached: false, doneFrame: 0,
    };
  }
  const byGroup = new Map();
  let cursor = 0;
  let frame = 0;
  const st = {
    kind: 'death_impulse', capacity: o.capacity, kills: 0, completed: 0, duplicates: 0,
    forcedRecycles: 0, slotReuses: 0, peakActive: 0, active: 0, detached: 0, materialDisposes: 0,
  };
  const progressOut = { active: 0, phase: 'idle', progress: 0, slide: 0, topple: 0, scale: 1, sink: 0 };
  let disposedReport = null;

  function validateTarget(target) {
    if (!isPlainObject(target) && typeof target !== 'object') throw new TypeError('DeathImpulse.kill: target 객체가 필요합니다');
    const g = target && target.group;
    if (!g || !g.position || !g.rotation || !g.scale) throw new TypeError('DeathImpulse.kill: target.group 은 position·rotation·scale 을 가진 Object3D 여야 합니다');
    if (!isFiniteNum(g.position.x) || !isFiniteNum(g.position.y) || !isFiniteNum(g.position.z)) throw new TypeError('DeathImpulse.kill: target.group.position 이 유효하지 않습니다');
    if (!isFiniteNum(g.rotation.x) || !isFiniteNum(g.rotation.y) || !isFiniteNum(g.rotation.z)) throw new TypeError('DeathImpulse.kill: target.group.rotation 이 유효하지 않습니다');
    if (!isFiniteNum(g.scale.x) || !isFiniteNum(g.scale.y) || !isFiniteNum(g.scale.z)) throw new TypeError('DeathImpulse.kill: target.group.scale 이 유효하지 않습니다');
    return g;
  }
  function finalize(slot) {
    const g = slot.group;
    if (g) {
      if (g.parent && typeof g.parent.remove === 'function') { g.parent.remove(g); st.detached += 1; }
      g.visible = false;
      byGroup.delete(g);
    }
    slot.active = false; slot.group = null; slot.phase = 'done'; slot.progress = 1; slot.detached = true;
    slot.doneFrame = frame;
    st.completed += 1;
  }
  function pickSlot() {
    for (let i = 0; i < o.capacity; i += 1) {
      const idx = (cursor + i) % o.capacity;
      if (!slots[idx].active) { cursor = (idx + 1) % o.capacity; return slots[idx]; }
    }
    // 전 슬롯 사용 중 → 가장 오래된 슬롯(완료 처리) 강제 회수
    let oldest = slots[0];
    for (let i = 1; i < o.capacity; i += 1) if (slots[i].ageMs > oldest.ageMs) oldest = slots[i];
    st.forcedRecycles += 1;
    finalize(oldest);
    return oldest;
  }
  function kill(target, killOpt) {
    if (disposedReport) throw new Error('DeathImpulse.kill: 이미 dispose 되었습니다');
    const g = validateTarget(target);
    checkKeys(killOpt, { dir: 1, power: 1 }, 'DeathImpulse.kill');
    const k = killOpt || {};
    if (byGroup.has(g)) { st.duplicates += 1; return null; }
    const p = k.power === undefined ? 1 : (isFiniteNum(k.power) ? clamp(k.power, 0, o.maxPower) : 0);
    if (!dirXZ(k.dir || { x: 0, y: 0, z: 1 }, _kbDir)) { _kbDir.x = 0; _kbDir.z = 1; }
    const slot = pickSlot();
    if (slot.doneFrame !== 0 || slot.phase === 'done') st.slotReuses += 1;
    slot.active = true; slot.group = g; slot.dirX = _kbDir.x; slot.dirZ = _kbDir.z;
    slot.v0 = p * o.speed; slot.ageMs = 0; slot.phase = 'knock'; slot.slide = 0; slot.progress = 0; slot.detached = false;
    slot.startX = g.position.x; slot.startY = g.position.y; slot.startZ = g.position.z;
    slot.baseRotX = g.rotation.x; slot.baseRotY = g.rotation.y; slot.baseRotZ = g.rotation.z;
    slot.baseScaleX = g.scale.x; slot.baseScaleY = g.scale.y; slot.baseScaleZ = g.scale.z;
    byGroup.set(g, slot);
    st.kills += 1;
    st.active += 1;
    if (st.active > st.peakActive) st.peakActive = st.active;
    return slot;
  }
  function applySlot(slot) {
    const g = slot.group;
    const t = slot.ageMs / 1000;
    // 넉백 슬라이드 — 지수 마찰 closed form(프레임률 무관)
    const rawSlide = o.friction > 0 ? (slot.v0 / o.friction) * (1 - Math.exp(-o.friction * t)) : slot.v0 * t;
    const slide = Math.min(o.maxSlide, rawSlide);
    slot.slide = slide;
    g.position.x = slot.startX + slot.dirX * slide;
    g.position.z = slot.startZ + slot.dirZ * slide;
    // 쓰러짐 — 공격 방향으로 토플(축별 회전 근사: X += dirZ·θ, Z -= dirX·θ)
    const toppleP = easeOutCubic(clamp(slot.ageMs / o.toppleMs, 0, 1));
    const ang = o.toppleRad * toppleP;
    g.rotation.x = slot.baseRotX + slot.dirZ * ang;
    g.rotation.z = slot.baseRotZ - slot.dirX * ang;
    // 페이드아웃 — holdMs 이후 축소·침강
    const fadeP = clamp((slot.ageMs - o.holdMs) / o.fadeMs, 0, 1);
    const shrink = 1 - (1 - o.shrinkTo) * fadeP;
    g.scale.x = slot.baseScaleX * shrink;
    g.scale.y = slot.baseScaleY * shrink;
    g.scale.z = slot.baseScaleZ * shrink;
    g.position.y = slot.startY - o.sink * fadeP * fadeP;
    slot.progress = fadeP;
    slot.phase = fadeP <= 0 ? 'knock' : (fadeP < 1 ? 'fade' : 'done');
    if (slot.ageMs >= o.holdMs + o.fadeMs) return true;
    return false;
  }
  function step(dt) {
    const dtc = isFiniteNum(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    frame += 1;
    if (dtc <= 0) return st.active;
    for (let i = 0; i < o.capacity; i += 1) {
      const s = slots[i];
      if (!s.active) continue;
      s.ageMs += dtc * 1000;
      const done = applySlot(s);
      if (done) { st.active -= 1; finalize(s); }
    }
    return st.active;
  }
  function getActiveCount() {
    let n = 0;
    for (let i = 0; i < o.capacity; i += 1) if (slots[i].active) n += 1;
    return n;
  }
  function getProgress(group) {
    const s = byGroup.get(group);
    if (!s || !s.active) { progressOut.active = 0; progressOut.phase = 'idle'; return progressOut; }
    progressOut.active = 1; progressOut.phase = s.phase; progressOut.progress = s.progress;
    progressOut.slide = s.slide; progressOut.topple = clamp(s.ageMs / o.toppleMs, 0, 1); progressOut.scale = s.group.scale.x; progressOut.sink = s.startY - s.group.position.y;
    return progressOut;
  }
  function stats() {
    return { ...st, active: getActiveCount(), tracked: byGroup.size };
  }
  function dispose() {
    if (disposedReport) return disposedReport;
    let activeBefore = 0;
    for (let i = 0; i < o.capacity; i += 1) {
      const s = slots[i];
      if (!s.active) continue;
      activeBefore += 1;
      if (s.group) {
        if (s.group.parent && typeof s.group.parent.remove === 'function') { s.group.parent.remove(s.group); st.detached += 1; }
        s.group.visible = false;
      }
      s.active = false; s.group = null; s.phase = 'done';
    }
    byGroup.clear();
    st.active = 0;
    disposedReport = Object.freeze({ disposed: true, kind: 'death_impulse', activeBefore, activeAfter: 0, detached: st.detached, errors: [] });
    return disposedReport;
  }
  return { kind: 'death_impulse', options: o, kill, step, getActiveCount, getProgress, stats, dispose, isDisposed: () => disposedReport !== null };
}

/* ════════════════════════════════════════════════════════════════════════
   ③ 머터리얼 / 지오메트리 공유 캐시 (MaterialCache)
   ════════════════════════════════════════════════════════════════════════ */
export const MATERIAL_TYPES = Object.freeze(['MeshStandardMaterial', 'MeshPhysicalMaterial']);
export const GEOMETRY_TYPES = Object.freeze([
  'BoxGeometry', 'SphereGeometry', 'CylinderGeometry', 'CapsuleGeometry', 'ConeGeometry',
  'PlaneGeometry', 'TorusGeometry', 'IcosahedronGeometry', 'DodecahedronGeometry',
  'OctahedronGeometry', 'RingGeometry', 'CircleGeometry',
]);
export const MATERIAL_CACHE_RANGES = Object.freeze({
  maxMaterials: Object.freeze({ min: 1, max: 4096, def: 512 }),
  maxGeometries: Object.freeze({ min: 1, max: 8192, def: 1024 }),
});
const MATERIAL_PARAM_KEYS = Object.freeze({
  type: 1, color: 1, roughness: 1, metalness: 1, emissive: 1, emissiveIntensity: 1,
  flatShading: 1, side: 1, transparent: 1, opacity: 1, vertexColors: 1, wireframe: 1, map: 1,
});
const MATERIAL_PARAM_DEFAULTS = Object.freeze({
  type: 'MeshStandardMaterial', color: 0xffffff, roughness: 1, metalness: 0, emissive: 0x000000,
  emissiveIntensity: 1, flatShading: false, side: 0, transparent: false, opacity: 1,
  vertexColors: false, wireframe: false, map: null,
});
const MATERIAL_NUMERIC_BOUNDS = Object.freeze({
  roughness: Object.freeze([0, 1]), metalness: Object.freeze([0, 1]), emissiveIntensity: Object.freeze([0, 10]), opacity: Object.freeze([0, 1]),
});

function fx4(v) { return (Math.round(v * 10000) / 10000).toFixed(4); }
function hex6(hex) { return '#' + hex.toString(16).padStart(6, '0'); }
function boolToken(b) { return b ? '1' : '0'; }
function normalizeMaterialParams(params) {
  if (!isPlainObject(params)) throw new TypeError('MaterialCache: 재질 파라미터는 객체여야 합니다');
  checkKeys(params, MATERIAL_PARAM_KEYS, 'MaterialCache.material');
  const out = {};
  const type = params.type === undefined ? MATERIAL_PARAM_DEFAULTS.type : params.type;
  if (!MATERIAL_TYPES.includes(type)) throw new TypeError('MaterialCache.material: 지원하지 않는 재질 타입 — ' + String(type));
  out.type = type;
  out.color = hexOpt(params, 'color', { def: MATERIAL_PARAM_DEFAULTS.color }, 'MaterialCache.material');
  out.emissive = hexOpt(params, 'emissive', { def: MATERIAL_PARAM_DEFAULTS.emissive }, 'MaterialCache.material');
  for (const k of ['roughness', 'metalness', 'emissiveIntensity', 'opacity']) {
    let v = MATERIAL_PARAM_DEFAULTS[k];
    if (hasOwn(params, k) && params[k] !== undefined) {
      if (!isFiniteNum(params[k])) throw new TypeError('MaterialCache.material.' + k + ': 유한한 숫자여야 합니다');
      const b = MATERIAL_NUMERIC_BOUNDS[k];
      if (params[k] < b[0] || params[k] > b[1]) throw new RangeError('MaterialCache.material.' + k + ': ' + b[0] + '..' + b[1] + ' 범위 밖 — ' + params[k]);
      v = params[k];
    }
    out[k] = v;
  }
  if (hasOwn(params, 'side') && params.side !== undefined) {
    if (!isInt(params.side) || params.side < 0 || params.side > 2) throw new TypeError('MaterialCache.material.side: 0..2 정수여야 합니다');
    out.side = params.side;
  } else out.side = MATERIAL_PARAM_DEFAULTS.side;
  out.flatShading = !!params.flatShading;
  out.transparent = !!params.transparent;
  out.vertexColors = !!params.vertexColors;
  out.wireframe = !!params.wireframe;
  out.map = params.map === undefined ? null : params.map;
  return out;
}
function mapToken(map) {
  if (map === null || map === undefined) return 'none';
  if (typeof map === 'string') {
    if (!map.length) throw new TypeError('MaterialCache.material.map: 빈 문자열 키는 허용되지 않습니다');
    return 's:' + map;
  }
  if (typeof map === 'object' && typeof map.uuid === 'string') return 'u:' + map.uuid;
  throw new TypeError('MaterialCache.material.map: 문자열 키 또는 uuid 를 가진 텍스처 객체여야 합니다');
}

/** PBR 재질 파라미터 → 결정론 정규화 키(프로퍼티 순서 무관). */
export function canonicalMaterialKey(params) {
  const p = normalizeMaterialParams(params);
  return [
    p.type, 'c' + hex6(p.color), 'r' + fx4(p.roughness), 'm' + fx4(p.metalness),
    'e' + hex6(p.emissive), 'ei' + fx4(p.emissiveIntensity), 'fs' + boolToken(p.flatShading),
    'sd' + p.side, 'tr' + boolToken(p.transparent), 'op' + fx4(p.opacity),
    'vc' + boolToken(p.vertexColors), 'wf' + boolToken(p.wireframe), 'map' + mapToken(p.map),
  ].join('|');
}

/** 지오메트리 { type, args } → 결정론 정규화 키. */
export function canonicalGeometryKey(spec) {
  if (!isPlainObject(spec)) throw new TypeError('MaterialCache.geometry: 지오메트리 스펙은 객체여야 합니다');
  checkKeys(spec, { type: 1, args: 1 }, 'MaterialCache.geometry');
  if (!GEOMETRY_TYPES.includes(spec.type)) throw new TypeError('MaterialCache.geometry: 지원하지 않는 지오메트리 타입 — ' + String(spec.type));
  const args = spec.args === undefined ? [] : spec.args;
  if (!Array.isArray(args) || args.length < 1 || args.length > 10) throw new TypeError('MaterialCache.geometry.args: 1..10 개 숫자 배열이어야 합니다');
  for (let i = 0; i < args.length; i += 1) {
    if (!isFiniteNum(args[i])) throw new TypeError('MaterialCache.geometry.args[' + i + ']: 유한한 숫자여야 합니다');
    if (Math.abs(args[i]) > 10000) throw new RangeError('MaterialCache.geometry.args[' + i + ']: ±10000 범위 밖 — ' + args[i]);
  }
  return spec.type + '|' + args.map(fx4).join(',');
}

/**
 * createMaterialCache(THREE, opts) — 키 기반 공유 PBR 재질/지오메트리 풀.
 * acquireMaterial(params) · releaseMaterial(materialOrKey) · acquireGeometry(spec) · releaseGeometry(geoOrKey) ·
 * stats() · dispose(). 같은 키는 항상 같은 인스턴스(참조 카운트). dispose 는 각 항목 정확히 1회 해제(멱등).
 */
export function createMaterialCache(THREE, opts) {
  requireTHREE(THREE, ['MeshStandardMaterial', 'MeshPhysicalMaterial', 'BoxGeometry'], 'MaterialCache');
  checkKeys(opts, { maxMaterials: 1, maxGeometries: 1 }, 'MaterialCache');
  const o = opts || {};
  const maxMaterials = intOpt(o, 'maxMaterials', MATERIAL_CACHE_RANGES.maxMaterials, 'MaterialCache');
  const maxGeometries = intOpt(o, 'maxGeometries', MATERIAL_CACHE_RANGES.maxGeometries, 'MaterialCache');
  const materials = new Map();   // key → entry { material, refs, createdSeq, lastUse }
  const geometries = new Map();  // key → entry { geometry, refs, createdSeq, lastUse }
  const materialByObject = new Map();
  const geometryByObject = new Map();
  const st = {
    kind: 'material_cache', materialHits: 0, materialMisses: 0, materialEvictions: 0,
    geometryHits: 0, geometryMisses: 0, geometryEvictions: 0,
    materialRefAdds: 0, materialRefReleases: 0, materialUnderflows: 0,
    geometryRefAdds: 0, geometryRefReleases: 0, geometryUnderflows: 0,
    seq: 0, disposed: false, disposeCalls: 0,
  };
  let disposedReport = null;

  function evictOne(map, objectMap, counter) {
    let victimKey = null; let victim = null;
    for (const [k, e] of map) {
      if (e.refs > 0) continue;
      if (!victim || e.lastUse < victim.lastUse) { victim = e; victimKey = k; }
    }
    if (!victim) throw new RangeError('MaterialCache: 캐시 상한 도달 — 참조 중인 항목만 남았습니다 (' + map.size + ')');
    const isGeometry = counter === 'geometryEvictions';
    // 재질 entry 는 { material }, 지오메트리 entry 는 { geometry } 만 가진다 — 반대쪽 필드를 참조하면 dispose 가 조용히 실패하고 역참조가 남는다
    const target = isGeometry ? victim.geometry : victim.material;
    if (!target || typeof target.dispose !== 'function') {
      throw new TypeError('MaterialCache: 회수 대상 ' + (isGeometry ? '지오메트리' : '재질') + ' 인스턴스가 없습니다 — ' + String(victimKey));
    }
    try { target.dispose(); } catch (e) { /* 해제 예외는 상한 회수에서 무시 */ }
    map.delete(victimKey);
    objectMap.delete(target);
    if (isGeometry) st.geometryEvictions += 1; else st.materialEvictions += 1;
    return target;
  }
  function acquireMaterial(params) {
    if (disposedReport) throw new Error('MaterialCache: 이미 dispose 되었습니다');
    const key = canonicalMaterialKey(params);
    const hit = materials.get(key);
    if (hit) {
      hit.refs += 1; hit.lastUse = st.seq; st.seq += 1;
      st.materialHits += 1; st.materialRefAdds += 1;
      return hit.material;
    }
    if (materials.size >= maxMaterials) evictOne(materials, materialByObject, 'materialEvictions');
    const p = normalizeMaterialParams(params);
    const ctor = THREE[p.type];
    if (typeof ctor !== 'function') throw new TypeError('MaterialCache: THREE.' + p.type + ' 생성자가 없습니다');
    const ctorParams = {
      color: p.color, roughness: p.roughness, metalness: p.metalness, emissive: p.emissive,
      emissiveIntensity: p.emissiveIntensity, flatShading: p.flatShading, side: p.side,
      transparent: p.transparent, opacity: p.opacity, vertexColors: p.vertexColors, wireframe: p.wireframe,
    };
    if (p.map && typeof p.map === 'object') ctorParams.map = p.map;
    const material = new ctor(ctorParams);
    material.name = 'dc_cache:' + key;
    const entry = { key, material, refs: 1, createdSeq: st.seq, lastUse: st.seq };
    st.seq += 1;
    materials.set(key, entry);
    materialByObject.set(material, entry);
    st.materialMisses += 1; st.materialRefAdds += 1;
    return material;
  }
  function releaseMaterial(ref) {
    const entry = typeof ref === 'string' ? materials.get(ref) : materialByObject.get(ref);
    if (!entry) return -1;
    entry.lastUse = st.seq; st.seq += 1;
    if (entry.refs > 0) { entry.refs -= 1; st.materialRefReleases += 1; }
    else st.materialUnderflows += 1;
    return entry.refs;
  }
  function acquireGeometry(spec) {
    if (disposedReport) throw new Error('MaterialCache: 이미 dispose 되었습니다');
    const key = canonicalGeometryKey(spec);
    const hit = geometries.get(key);
    if (hit) {
      hit.refs += 1; hit.lastUse = st.seq; st.seq += 1;
      st.geometryHits += 1; st.geometryRefAdds += 1;
      return hit.geometry;
    }
    if (geometries.size >= maxGeometries) evictOne(geometries, geometryByObject, 'geometryEvictions');
    const ctor = THREE[spec.type];
    if (typeof ctor !== 'function') throw new TypeError('MaterialCache: THREE.' + spec.type + ' 생성자가 없습니다');
    const geometry = new ctor(...(spec.args || []));
    geometry.name = 'dc_cache:' + key;
    const entry = { key, geometry, refs: 1, createdSeq: st.seq, lastUse: st.seq };
    st.seq += 1;
    geometries.set(key, entry);
    geometryByObject.set(geometry, entry);
    st.geometryMisses += 1; st.geometryRefAdds += 1;
    return geometry;
  }
  function releaseGeometry(ref) {
    const entry = typeof ref === 'string' ? geometries.get(ref) : geometryByObject.get(ref);
    if (!entry) return -1;
    entry.lastUse = st.seq; st.seq += 1;
    if (entry.refs > 0) { entry.refs -= 1; st.geometryRefReleases += 1; }
    else st.geometryUnderflows += 1;
    return entry.refs;
  }
  function stats() {
    const mTotal = st.materialHits + st.materialMisses;
    const gTotal = st.geometryHits + st.geometryMisses;
    let liveMatRefs = 0; for (const e of materials.values()) liveMatRefs += e.refs;
    let liveGeoRefs = 0; for (const e of geometries.values()) liveGeoRefs += e.refs;
    return {
      ...st,
      materialCount: materials.size, geometryCount: geometries.size,
      materialHitRate: mTotal > 0 ? st.materialHits / mTotal : 0,
      geometryHitRate: gTotal > 0 ? st.geometryHits / gTotal : 0,
      liveMaterialRefs: liveMatRefs, liveGeometryRefs: liveGeoRefs,
    };
  }
  function peekMaterial(key) { const e = materials.get(key); return e ? e.material : null; }
  function peekGeometry(key) { const e = geometries.get(key); return e ? e.geometry : null; }
  function dispose() {
    if (disposedReport) { st.disposeCalls += 1; return disposedReport; }
    const errors = [];
    let matCount = 0; let geoCount = 0;
    for (const e of materials.values()) {
      try { e.material.dispose(); matCount += 1; } catch (err) { errors.push(String(err)); }
    }
    for (const e of geometries.values()) {
      try { e.geometry.dispose(); geoCount += 1; } catch (err) { errors.push(String(err)); }
    }
    materials.clear(); geometries.clear(); materialByObject.clear(); geometryByObject.clear();
    st.disposed = true; st.disposeCalls += 1;
    disposedReport = Object.freeze({ disposed: true, kind: 'material_cache', materials: matCount, geometries: geoCount, errors });
    return disposedReport;
  }
  return {
    kind: 'material_cache', options: Object.freeze({ maxMaterials, maxGeometries }),
    acquireMaterial, releaseMaterial, acquireGeometry, releaseGeometry,
    peekMaterial, peekGeometry, stats, dispose,
    isDisposed: () => disposedReport !== null,
    counts: () => ({ materials: materials.size, geometries: geometries.size }),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   공개 묶음
   ════════════════════════════════════════════════════════════════════════ */
export const SHADER_SOURCES = Object.freeze({
  fresnel: FRESNEL_SHADER,
});

export default {
  MODULE_ID, MODULE_VERSION,
  HITSTOP_LIMITS, HIT_KINDS, HITSTOP_KIND_MS, HIT_SHAKE_SCALE, HITSTOP_OPTION_RANGES,
  normalizeHitStopOptions, resolveHitStopMs, stepHitStop, createHitStopController,
  MICRO_SHAKE_DEFAULTS, MICRO_SHAKE_RANGES, normalizeMicroShakeOptions, projectShakeDirection, createMicroShake,
  createCombatFeelCore,
  FRESNEL_STATUS_KEYS, FRESNEL_PRESETS, FRESNEL_MARK_KEY, FRESNEL_SHADER, FRESNEL_OPTION_RANGES,
  normalizeFresnelOptions, applyFresnelRimToShader, createFresnelRimBank,
  KNOCKBACK_DEFAULTS, KNOCKBACK_RANGES, normalizeKnockbackOptions, createKnockbackState,
  applyKnockbackImpulse, stepKnockback, knockbackEnergy, createKnockbackPool,
  DEATH_DEFAULTS, DEATH_RANGES, normalizeDeathOptions, createDeathImpulseSystem,
  MATERIAL_TYPES, GEOMETRY_TYPES, MATERIAL_CACHE_RANGES, canonicalMaterialKey, canonicalGeometryKey, createMaterialCache,
  SHADER_SOURCES,
};
