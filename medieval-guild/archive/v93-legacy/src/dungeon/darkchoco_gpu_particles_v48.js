// darkchoco_gpu_particles_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「GPU 인스턴스 파티클 풀 · 대시 잔상 · 발자국/스크래치 풀」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "GPU 파티클 · 잔상 · 발자국 풀" (v4.8 전투·환경 연출/모바일 방어 계층)
//
// 본편(dungeon3d.js · index.html)과 다른 진행 중인 엔진 브랜치 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈 · Three.js r147 호환 · 결정론(Math.random 없음) · DOM 없음.
//
//  ■ ① 1드로우콜 GPU 인스턴스 전투·환경 파티클 풀 — createGpuParticlePool(THREE, opts)
//    · 단일 THREE.InstancedMesh(capacity 512~1024, 기본 1024) + MeshBasicMaterial.onBeforeCompile
//      커스텀 버텍스/프래그먼트 셰이더. 드로우콜 1 · 스폰/업데이트 시 new THREE.Vector3 / new Mesh / 배열 할당 0.
//    · 8종 프리셋(PARTICLE_PRESETS):
//        swordSparks 검기 스파크(streak) · flameEmbers 화염 불티(ember) · iceShards 빙결 파편(shard) ·
//        magicScatter 마법 비산(arcane) · hitBlood 피격 혈흔(blood) · footDust 발밑 먼지(dust) ·
//        goddessGold 여신 금빛 가루(glint) · weatherSplash 비/눈 물보라(splash)
//    · 수명(age=uTime-aLife.x) · 등가속 + 지면 바운스(닫힌 해: tHit·vUp·restitution) · 크기 감쇠(smoothstep) ·
//      색상 그래디언트(mix colorA→colorB) + 페이드인/아웃 알파를 전부 인스턴스 어트리뷰트 + 버텍스 셰이더에서 GPU 계산.
//      CPU update(dt) 는 uTime 유니폼 1개 갱신 + 활성 수 카운트뿐(제자리 갱신).
//    · 링 버퍼 스폰(head % capacity) — 가득 차면 가장 오래된 슬롯 덮어쓰기(overwrites 기록) · 버퍼/배열 증가 0.
//    · 셰이더 물리식은 export 순수 함수 sampleParticleMotion / sampleParticleStyle 과 1:1 동일.
//
//  ■ ② 대시·회피 잔상(Afterimage Trail) — createAfterimageTrail(THREE, opts)
//    · 플레이어/보스 고속 돌진 시 반투명 프레넬 실루엣 잔상 링버퍼(최대 16개 = AFTERIMAGE_CAP, 기본 16 재사용).
//    · 1드로우콜 InstancedMesh(공유 LatheGeometry 후드 실루엣 1개) + ShaderMaterial 프레넬 림
//      pow(1-|N·V|, uFresnelPower) · AdditiveBlending · 수명 페이드(pow(1-t,1.6)) · 뒤로 갈수록 7.5% 팽창.
//    · push(pose) 는 슬롯 matrix·aTint/aTime 만 제자리 기록(할당 0) · 가득 차면 최고참 슬롯 덮어쓰기 · 누수 0.
//
//  ■ ③ 발자국/바닥 스크래치 풀 — createFootprintPool(THREE, opts)
//    · 이동 시 석판 물웅덩이 물결(puddle) · 흙먼지 발자국(mud) · 바닥 스크래치(scratch) 링버퍼(최대 64개 = FOOTPRINT_CAP).
//    · 1드로우콜 InstancedMesh(공유 지면 쿼드) + ShaderMaterial 절차 패턴(퍼지는 물결 링 / 장화 트레드 / 할퀴기 3~4줄).
//    · stamp(type,x,y,z,opts) · footstep(x,y,z,{surface}) · ripple / footprint / scratch 헬퍼.
//    · polygonOffset(-4/-4)+depthWrite:false 로 지면 z-fighting 방지 · 수명 페이드는 셰이더가 계산.
//
//  ■ ④ 모바일·iOS 방어 — p95 프레임 타임 자동 스로틀 (setBudgetScale)
//    · BUDGET_SCALES = [1, 0.5, 0.25] (100% → 50% → 25%).
//    · pool.setBudgetScale(scale) 로 즉시 적용(종류별 소수 잔여를 분리 누적해 1개짜리 호출도 종류마다 4회에 1번 결정론 스폰).
//    · createBudgetGovernor(opts) · pool.update(dt) 가 p95 프레임 타임을 링 윈도우에서 계산해
//      p95 > p95HighMs(기본 22ms) 가 sustainFrames(기본 30프레임) 지속되면 단계 강하, p95 < p95LowMs(기본 14ms) 지속 시 복구.
//      autoThrottle:false 면 자동 변경 없음(수동 setBudgetScale 만).
//    · record/update 경로는 고정 Float32Array + quickselect(제자리) — 프레임당 할당 0.
//
//  · 입력 검증: 생성 옵션은 fail-closed(알 수 없는 키·범위 밖 값 → 예외), 런타임 입력은 무시/거부(예외 없음).
//  · 자원 해제: dispose() 멱등(동일 보고서 반환) — geometry·material 각 1회 해제 · 부모 씬에서 분리 · 참조 비움.
//  · 검증: qa/test_darkchoco_gpu_particles_v48.js (Node · 실제 r147 three.min.js)
//          qa/gpu_particles_v48_preview.html + qa/smoke_darkchoco_gpu_particles_v48.py (Playwright WebGL2 1920×1080 1컷)
//          → /workspace/downloads/darkchoco-v48-gpu-particles.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_gpu_particles_v48';
export const MODULE_VERSION = '48.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isVec3Like = (v) => !!v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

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
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(label + '.' + key + ': 숫자여야 합니다');
  if (spec.int && !Number.isInteger(v)) throw new TypeError(label + '.' + key + ': 정수여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': 범위 ' + spec.min + '~' + spec.max + ' 밖 — ' + v);
  return v;
}
function boolOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  if (typeof o[key] !== 'boolean') throw new TypeError(label + '.' + key + ': boolean 이어야 합니다');
  return o[key];
}
function parentOpt(o, label) {
  if (!hasOwn(o, 'parent') || o.parent === undefined || o.parent === null) return null;
  const p = o.parent;
  if (typeof p !== 'object' || typeof p.add !== 'function' || typeof p.remove !== 'function') {
    throw new TypeError(label + '.parent: add/remove 를 가진 씬 객체여야 합니다');
  }
  return p;
}

/* ════════════════════════════════════════════════════════════════════════
   0. 색상 · 공개 규격
   ════════════════════════════════════════════════════════════════════════ */
export function srgbChannelToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
/** 0xRRGGBB(hex) → 선형 RGB 3값을 out[off..off+2] 에 기록(할당 0). */
export function hexToLinearRGB(hex, out, off) {
  const h = hex | 0;
  out[off] = srgbChannelToLinear(((h >> 16) & 255) / 255);
  out[off + 1] = srgbChannelToLinear(((h >> 8) & 255) / 255);
  out[off + 2] = srgbChannelToLinear((h & 255) / 255);
  return out;
}

export const PARTICLE_SHAPES = Object.freeze({
  ember: 0, streak: 1, shard: 2, arcane: 3, blood: 4, dust: 5, glint: 6, splash: 7,
});
export const PARTICLE_KINDS = Object.freeze([
  'swordSparks', 'flameEmbers', 'iceShards', 'magicScatter',
  'hitBlood', 'footDust', 'goddessGold', 'weatherSplash',
]);
export const PARTICLE_KIND_IDS = Object.freeze({
  swordSparks: 0, flameEmbers: 1, iceShards: 2, magicScatter: 3,
  hitBlood: 4, footDust: 5, goddessGold: 6, weatherSplash: 7,
});

function freezePreset(p) {
  for (const k of Object.keys(p)) {
    if (Array.isArray(p[k])) Object.freeze(p[k]);
  }
  Object.freeze(p);
  return p;
}
const PRESET_DEFS = {
  // 검기 스파크 — 칼끝이 스치는 방향으로 길게 뻗는 백금-주황 스트리크, 지면에서 가볍게 튄다
  swordSparks: freezePreset({
    shape: 'streak', count: 22, life: [0.20, 0.42], speed: [3.2, 8.2], cone: 0.62, dir: [0, 0.55, 1],
    gravity: 11.0, restitution: 0.34, size0: [0.045, 0.085], size1: [0.006, 0.016], stretch: [2.2, 3.6],
    spin: [-2, 2], colorA: 0xfff4c8, colorB: 0xff7b22, opacity: 1.0, radius: 0.05, groundDelta: -0.02,
  }),
  // 화염 불티 — 위로 떠오르며 타오르는 주황 불티(음의 중력)
  flameEmbers: freezePreset({
    shape: 'ember', count: 14, life: [0.55, 1.15], speed: [0.5, 1.7], cone: 0.55, dir: [0, 1, 0],
    gravity: -1.3, restitution: 0, size0: [0.06, 0.12], size1: [0.012, 0.03], stretch: [1, 1],
    spin: [-3, 3], colorA: 0xffe08a, colorB: 0xff3a00, opacity: 1.0, radius: 0.16, groundDelta: 0,
  }),
  // 빙결 파편 — 사방으로 튀는 푸른 다이아몬드 파편, 지면 바운스 후 부서지듯 소멸
  iceShards: freezePreset({
    shape: 'shard', count: 16, life: [0.45, 0.85], speed: [2.6, 6.0], cone: 0.7, dir: [0, 0.6, 0],
    gravity: 12.0, restitution: 0.26, size0: [0.08, 0.15], size1: [0.03, 0.055], stretch: [1, 1],
    spin: [-4, 4], colorA: 0xe9fbff, colorB: 0x4fa8ff, opacity: 0.95, radius: 0.06, groundDelta: -0.02,
  }),
  // 마법 비산 — 보랏빛 4각 별가루, 천천히 낙하·회전
  magicScatter: freezePreset({
    shape: 'arcane', count: 16, life: [0.40, 0.80], speed: [2.2, 5.4], cone: 0.8, dir: [0, 0.4, 0],
    gravity: 2.2, restitution: 0.12, size0: [0.10, 0.20], size1: [0.02, 0.05], stretch: [1, 1],
    spin: [-2.5, 2.5], colorA: 0xe6b8ff, colorB: 0x7a3cff, opacity: 1.0, radius: 0.10, groundDelta: -0.02,
  }),
  // 피격 혈흔 — 어두운 핏빛 불규칙 비산 + 지면 안착
  hitBlood: freezePreset({
    shape: 'blood', count: 12, life: [0.32, 0.60], speed: [3.0, 7.0], cone: 0.55, dir: [0, 0.3, 0],
    gravity: 15.0, restitution: 0.04, size0: [0.05, 0.10], size1: [0.02, 0.035], stretch: [1, 1],
    spin: [-1.5, 1.5], colorA: 0xff5a44, colorB: 0x6e0d14, opacity: 0.92, radius: 0.04, groundDelta: -0.02,
  }),
  // 발밑 먼지 — 이동/착지 시 피어오르는 부드러운 흙먼지 퍼프(점점 확산)
  footDust: freezePreset({
    shape: 'dust', count: 8, life: [0.45, 0.95], speed: [0.25, 0.85], cone: 0.75, dir: [0, 0.25, 0],
    gravity: -0.18, restitution: 0, size0: [0.12, 0.22], size1: [0.42, 0.72], stretch: [1, 1],
    spin: [-0.9, 0.9], colorA: 0xbfa98c, colorB: 0x6c5b49, opacity: 0.38, radius: 0.14, groundDelta: 0,
  }),
  // 여신 금빛 가루 — 천천히 상승하며 반짝이는 금빛 4방 광채
  goddessGold: freezePreset({
    shape: 'glint', count: 12, life: [1.1, 2.1], speed: [0.18, 0.7], cone: 0.45, dir: [0, 1, 0],
    gravity: -0.32, restitution: 0, size0: [0.06, 0.14], size1: [0.015, 0.035], stretch: [1, 1],
    spin: [-1.6, 1.6], colorA: 0xfff7cf, colorB: 0xffbf3a, opacity: 1.0, radius: 0.40, groundDelta: 0,
  }),
  // 비/눈 물보라 — 빗방울이 석판에 부딪힐 때 퍼지는 물보라 링
  weatherSplash: freezePreset({
    shape: 'splash', count: 10, life: [0.26, 0.50], speed: [0.9, 2.3], cone: 0.95, dir: [0, 1, 0],
    gravity: 10.5, restitution: 0.08, size0: [0.07, 0.14], size1: [0.035, 0.075], stretch: [1, 1],
    spin: [-2, 2], colorA: 0xd9efff, colorB: 0x6fa8d8, opacity: 0.62, radius: 0.06, groundDelta: -0.005,
  }),
};
/* 프리셋을 숫자 필드로 정규화(런타임 조회용 · 동결) */
export const PARTICLE_PRESETS = Object.freeze((() => {
  const out = {};
  for (const kind of PARTICLE_KINDS) {
    const p = PRESET_DEFS[kind];
    const d = p.dir;
    const dl = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1;
    out[kind] = Object.freeze({
      kind, id: PARTICLE_KIND_IDS[kind], shape: p.shape, shapeId: PARTICLE_SHAPES[p.shape],
      count: p.count, lifeMin: p.life[0], lifeMax: p.life[1], speedMin: p.speed[0], speedMax: p.speed[1],
      cone: p.cone, dirX: d[0] / dl, dirY: d[1] / dl, dirZ: d[2] / dl,
      gravity: p.gravity, restitution: p.restitution,
      size0Min: p.size0[0], size0Max: p.size0[1], size1Min: p.size1[0], size1Max: p.size1[1],
      stretchMin: p.stretch[0], stretchMax: p.stretch[1], spinMin: p.spin[0], spinMax: p.spin[1],
      colorA: p.colorA, colorB: p.colorB, opacity: p.opacity, radius: p.radius, groundDelta: p.groundDelta,
    });
  }
  return out;
})());

export const BUDGET_SCALES = Object.freeze([1, 0.5, 0.25]);
export function normalizeBudgetScale(scale) {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) return null;
  if (scale === 1) return 1;
  if (scale === 0.5) return 0.5;
  if (scale === 0.25) return 0.25;
  return null;
}

export const POOL_OPTION_RANGES = Object.freeze({
  capacity: Object.freeze({ min: 512, max: 1024, int: true, def: 1024 }),
  seed: Object.freeze({ min: 0, max: 4294967295, int: true, def: 0x5da1c0de }),
  autoThrottle: Object.freeze({ bool: true, def: true }),
  p95HighMs: Object.freeze({ min: 8, max: 60, def: 22 }),
  p95LowMs: Object.freeze({ min: 4, max: 40, def: 14 }),
  windowSize: Object.freeze({ min: 16, max: 480, int: true, def: 90 }),
  sustainFrames: Object.freeze({ min: 5, max: 240, int: true, def: 30 }),
});
export function normalizePoolOptions(opts) {
  const o = checkKeys(opts, Object.assign({ parent: true }, POOL_OPTION_RANGES), 'createGpuParticlePool');
  const cap = numOpt(o, 'capacity', POOL_OPTION_RANGES.capacity, 'createGpuParticlePool');
  const seed = numOpt(o, 'seed', POOL_OPTION_RANGES.seed, 'createGpuParticlePool') >>> 0;
  const autoThrottle = boolOpt(o, 'autoThrottle', POOL_OPTION_RANGES.autoThrottle, 'createGpuParticlePool');
  const p95HighMs = numOpt(o, 'p95HighMs', POOL_OPTION_RANGES.p95HighMs, 'createGpuParticlePool');
  const p95LowMs = numOpt(o, 'p95LowMs', POOL_OPTION_RANGES.p95LowMs, 'createGpuParticlePool');
  if (!(p95HighMs > p95LowMs)) throw new RangeError('createGpuParticlePool: p95HighMs 는 p95LowMs 보다 커야 합니다');
  const windowSize = numOpt(o, 'windowSize', POOL_OPTION_RANGES.windowSize, 'createGpuParticlePool');
  const sustainFrames = numOpt(o, 'sustainFrames', POOL_OPTION_RANGES.sustainFrames, 'createGpuParticlePool');
  const parent = parentOpt(o, 'createGpuParticlePool');
  return { capacity: cap, seed, autoThrottle, p95HighMs, p95LowMs, windowSize, sustainFrames, parent };
}

export const GOVERNOR_OPTION_RANGES = Object.freeze({
  windowSize: Object.freeze({ min: 16, max: 480, int: true, def: 90 }),
  sustainFrames: Object.freeze({ min: 5, max: 240, int: true, def: 30 }),
  p95HighMs: Object.freeze({ min: 8, max: 60, def: 22 }),
  p95LowMs: Object.freeze({ min: 4, max: 40, def: 14 }),
});
/* quickselect — 고정 스크래치 배열 제자리 정렬(할당 0) */
function selectKth(arr, n, k) {
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const pivot = arr[(lo + hi) >> 1];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (arr[i] < pivot) i += 1;
      while (arr[j] > pivot) j -= 1;
      if (i <= j) {
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
        i += 1; j -= 1;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else break;
  }
  return arr[k];
}
/**
 * p95 프레임 타임 기반 예산 거버너 — 고정 링 윈도우 + quickselect(제자리) → record 당 할당 0.
 * record(frameMs) → 적용 스케일(1 · 0.5 · 0.25) 반환.
 */
export function createBudgetGovernor(opts) {
  const o = checkKeys(opts, GOVERNOR_OPTION_RANGES, 'createBudgetGovernor');
  const windowSize = numOpt(o, 'windowSize', GOVERNOR_OPTION_RANGES.windowSize, 'createBudgetGovernor');
  const sustainFrames = numOpt(o, 'sustainFrames', GOVERNOR_OPTION_RANGES.sustainFrames, 'createBudgetGovernor');
  const p95HighMs = numOpt(o, 'p95HighMs', GOVERNOR_OPTION_RANGES.p95HighMs, 'createBudgetGovernor');
  const p95LowMs = numOpt(o, 'p95LowMs', GOVERNOR_OPTION_RANGES.p95LowMs, 'createBudgetGovernor');
  if (!(p95HighMs > p95LowMs)) throw new RangeError('createBudgetGovernor: p95HighMs 는 p95LowMs 보다 커야 합니다');
  const ring = new Float32Array(windowSize);
  const scratch = new Float32Array(windowSize);
  const minSamples = Math.min(sustainFrames, windowSize);
  let wp = 0;
  let count = 0;
  let level = 0; // BUDGET_SCALES 인덱스
  let slowStreak = 0;
  let fastStreak = 0;
  let downgrades = 0;
  let upgrades = 0;
  let lastP95 = 0;
  let changed = false;

  function computeP95() {
    if (count <= 0) return 0;
    for (let i = 0; i < count; i += 1) scratch[i] = ring[i];
    const k = Math.min(count - 1, Math.ceil(0.95 * count) - 1);
    return selectKth(scratch, count, Math.max(0, k));
  }
  function record(frameMs) {
    changed = false;
    if (!isFiniteNum(frameMs) || frameMs <= 0) return BUDGET_SCALES[level];
    ring[wp] = frameMs;
    wp = (wp + 1) % windowSize;
    count = Math.min(count + 1, windowSize);
    if (count < minSamples) return BUDGET_SCALES[level];
    const p95 = computeP95();
    lastP95 = p95;
    if (p95 > p95HighMs) {
      slowStreak += 1; fastStreak = 0;
      if (slowStreak >= sustainFrames && level < BUDGET_SCALES.length - 1) {
        level += 1; slowStreak = 0; downgrades += 1; changed = true;
      }
    } else if (p95 < p95LowMs) {
      fastStreak += 1; slowStreak = 0;
      if (fastStreak >= sustainFrames && level > 0) {
        level -= 1; fastStreak = 0; upgrades += 1; changed = true;
      }
    } else {
      slowStreak = 0; fastStreak = 0;
    }
    return BUDGET_SCALES[level];
  }
  function reset() {
    ring.fill(0); wp = 0; count = 0; level = 0; slowStreak = 0; fastStreak = 0;
    downgrades = 0; upgrades = 0; lastP95 = 0; changed = false;
  }
  function setScale(scale) {
    const s = normalizeBudgetScale(scale);
    if (s === null) return BUDGET_SCALES[level];
    level = BUDGET_SCALES.indexOf(s);
    slowStreak = 0; fastStreak = 0;
    return s;
  }
  function stats() {
    return {
      scale: BUDGET_SCALES[level], level, p95Ms: lastP95, samples: count,
      slowStreak, fastStreak, downgrades, upgrades, windowSize, sustainFrames,
      p95HighMs, p95LowMs, lastChanged: changed,
    };
  }
  return {
    record, reset, setScale, stats,
    getScale: () => BUDGET_SCALES[level],
    getP95Ms: () => lastP95,
    getSampleCount: () => count,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   1. GPU 파티클 순수 물리·스타일 (셰이더 1:1 대응 · Node QA 용)
   ════════════════════════════════════════════════════════════════════════ */
/**
 * 파티클 등가속 + 지면 바운스(닫힌 해) 위치. motion: { x,y,z,vx,vy,vz,gravity,restitution,groundY }.
 * GLSL 버텍스 셰이더와 동일식: p = o + v*age; p.y -= 0.5*g*age²; tHit·vDown·vUp = vDown*rest.
 */
export function sampleParticleMotion(m, age, out) {
  const o = out || { x: 0, y: 0, z: 0 };
  const g = m.gravity;
  const rest = m.restitution;
  const gy = m.groundY;
  const x = m.x + m.vx * age;
  const z = m.z + m.vz * age;
  let y = m.y + m.vy * age - 0.5 * g * age * age;
  if (g > 0.0001 && rest > 0.0001 && m.y >= gy) {
    const disc = m.vy * m.vy + 2 * g * (m.y - gy);
    const tHit = (m.vy + Math.sqrt(Math.max(disc, 0))) / g;
    if (tHit > 0 && age > tHit) {
      const t2 = age - tHit;
      const vDown = g * tHit - m.vy;
      const vUp = vDown * rest;
      y = gy + Math.max(0, vUp * t2 - 0.5 * g * t2 * t2);
    }
  }
  if (g > 0.0001 && y < gy) y = gy;
  o.x = x; o.y = y; o.z = z;
  return o;
}
/** 크기 감쇠(smoothstep)·알파(페이드인 0.06/페이드아웃)·색상 그래디언트(mix). */
export function sampleParticleStyle(s, age, out) {
  const o = out || {};
  const t = clamp(age / s.life, 0, 1);
  const e = t * t * (3 - 2 * t);
  o.t = t;
  o.size = s.size0 + (s.size1 - s.size0) * e;
  const fadeIn = smoothstep(0, 0.06, t);
  o.alpha = s.opacity * fadeIn * (1 - t);
  o.r = s.r0 + (s.r1 - s.r0) * t;
  o.g = s.g0 + (s.g1 - s.g0) * t;
  o.b = s.b0 + (s.b1 - s.b0) * t;
  return o;
}

/* ════════════════════════════════════════════════════════════════════════
   2. 셰이더 소스
   ════════════════════════════════════════════════════════════════════════ */
const PARTICLE_VERTEX = [
  'uniform float uTime;',
  'attribute vec3 aOrigin;',
  'attribute vec3 aVelocity;',
  'attribute vec4 aLife;',   // birth, life, gravity, restitution
  'attribute vec4 aSize;',   // size0, size1, groundY, stretch
  'attribute vec3 aColorA;',
  'attribute vec3 aColorB;',
  'attribute vec4 aMeta;',   // shapeId, opacity, seed, spin
  'varying vec2 vUv;',
  'varying vec4 vColor;',
  'varying float vShape;',
  'varying float vT;',
  'varying float vSeed;',
  'varying float vHot;',
  'void main() {',
  '  vUv = uv;',
  '  vShape = aMeta.x;',
  '  vT = 1.0;',
  '  vSeed = aMeta.z;',
  '  vHot = 0.0;',
  '  vColor = vec4(0.0);',
  '  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
  '  float life = aLife.y;',
  '  float age = uTime - aLife.x;',
  '  if (life > 0.0001 && age >= 0.0 && age < life) {',
  '    float t = clamp(age / life, 0.0, 1.0);',
  '    vT = t;',
  '    float g = aLife.z;',
  '    float rest = aLife.w;',
  '    float groundY = aSize.z;',
  '    // ① 이동 — 등가속 + 지면 바운스 (JS sampleParticleMotion 과 동일식)',
  '    vec3 p = aOrigin + aVelocity * age;',
  '    p.y -= 0.5 * g * age * age;',
  '    if (g > 0.0001 && rest > 0.0001 && aOrigin.y >= groundY) {',
  '      float disc = aVelocity.y * aVelocity.y + 2.0 * g * (aOrigin.y - groundY);',
  '      float tHit = (aVelocity.y + sqrt(max(disc, 0.0))) / g;',
  '      if (tHit > 0.0 && age > tHit) {',
  '        float t2 = age - tHit;',
  '        float vDown = g * tHit - aVelocity.y;',
  '        float vUp = vDown * rest;',
  '        p.y = groundY + max(0.0, vUp * t2 - 0.5 * g * t2 * t2);',
  '      }',
  '    }',
  '    if (g > 0.0001 && p.y < groundY) p.y = groundY;',
  '    // ② 크기 감쇠 — smoothstep 보간',
  '    float s = t * t * (3.0 - 2.0 * t);',
  '    float size = mix(aSize.x, aSize.y, s);',
  '    // ③ 색상 그래디언트 + 페이드',
  '    vec3 col = mix(aColorA, aColorB, t);',
  '    float fadeIn = smoothstep(0.0, 0.06, t);',
  '    float alpha = aMeta.y * fadeIn * (1.0 - t);',
  '    vColor = vec4(col, alpha);',
  '    // ④ 카메라 페이싱 빌보드(뷰 공간 쿼드) — streak 은 진행방향 정렬·스트레치',
  '    vec4 mv = modelViewMatrix * vec4(p, 1.0);',
  '    vec3 velNow = aVelocity;',
  '    velNow.y -= g * age;',
  '    vec2 vdir = (modelViewMatrix * vec4(velNow, 0.0)).xy;',
  '    float vlen = length(vdir);',
  '    if (vlen > 0.0001) vdir /= vlen; else vdir = vec2(1.0, 0.0);',
  '    float isStreak = (aMeta.x > 0.5 && aMeta.x < 1.5) ? 1.0 : 0.0;',
  '    float rot = aMeta.z * 6.2831853 + aMeta.w * age;',
  '    vec2 along = vec2(cos(rot), sin(rot));',
  '    if (isStreak > 0.5) along = vdir;',
  '    vec2 across = vec2(-along.y, along.x);',
  '    float stretch = mix(1.0, aSize.w, isStreak);',
  '    vec2 q = along * (position.x * stretch) + across * position.y;',
  '    mv.xy += q * size;',
  '    gl_Position = projectionMatrix * mv;',
  '    vHot = fadeIn * (1.0 - t);',
  '  }',
  '}',
].join('\n');

const PARTICLE_FRAGMENT = [
  'uniform float uTime;',
  'varying vec2 vUv;',
  'varying vec4 vColor;',
  'varying float vShape;',
  'varying float vT;',
  'varying float vSeed;',
  'varying float vHot;',
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0;',
  '  float r = length(p);',
  '  float mask = 0.0;',
  '  float hot = 0.0;',
  '  vec3 col = vColor.rgb;',
  '  float shape = vShape;',
  '  float seed = vSeed;',
  '  if (shape < 0.5) {',
  '    // 0 ember — 부드러운 불티 + 밝은 심지',
  '    float halo = 1.0 - smoothstep(0.0, 1.0, r); halo *= halo;',
  '    float core = 1.0 - smoothstep(0.0, 0.42, r);',
  '    mask = halo * 0.72 + core * 0.55;',
  '    hot = core * 0.75;',
  '  } else if (shape < 1.5) {',
  '    // 1 streak — 검기 스파크(쿼드가 진행방향으로 늘어남)',
  '    float ax = abs(p.x); float ay = abs(p.y);',
  '    float body = (1.0 - smoothstep(0.55, 1.0, ax)) * (1.0 - smoothstep(0.10, 0.55, ay));',
  '    float tip = 1.0 - ax * 0.75;',
  '    float core = (1.0 - smoothstep(0.0, 0.28, ay)) * (1.0 - smoothstep(0.35, 0.95, ax));',
  '    mask = body * (0.62 + 0.38 * tip);',
  '    hot = core;',
  '  } else if (shape < 2.5) {',
  '    // 2 shard — 빙결 파편 다이아몬드 + 면 굴절',
  '    float d = abs(p.x) * 0.92 + abs(p.y) * 1.08;',
  '    mask = 1.0 - smoothstep(0.72, 0.96, d);',
  '    float facet = 0.55 + 0.45 * step(0.0, p.x * p.y);',
  '    float edge = smoothstep(0.52, 0.74, d) * (1.0 - smoothstep(0.74, 0.96, d));',
  '    col = col * facet + vec3(0.72, 0.90, 1.0) * edge * 0.75;',
  '    hot = edge * 0.8;',
  '  } else if (shape < 3.5) {',
  '    // 3 arcane — 4각 마법 별 + 후광',
  '    float ang = atan(p.y, p.x) + seed * 6.2831853;',
  '    float rad = length(p);',
  '    float starR = 0.26 + 0.66 * pow(abs(cos(2.0 * ang)), 5.0);',
  '    float star = 1.0 - smoothstep(starR * 0.72, starR, rad);',
  '    float halo = (1.0 - smoothstep(0.0, 1.0, rad)) * 0.42;',
  '    mask = max(star, halo);',
  '    hot = star * 0.76;',
  '  } else if (shape < 4.5) {',
  '    // 4 blood — 불규칙 피격 혈흔',
  '    float ang = atan(p.y, p.x);',
  '    float wob = 0.70 + 0.18 * sin(ang * 3.0 + seed * 19.0) + 0.10 * sin(ang * 5.0 - seed * 31.0);',
  '    mask = 1.0 - smoothstep(wob * 0.72, wob, r);',
  '    float coreB = 1.0 - smoothstep(0.0, wob * 0.45, r);',
  '    col = mix(col, col * 1.35 + vec3(0.06, 0.0, 0.0), coreB * 0.5);',
  '    hot = coreB * 0.18;',
  '  } else if (shape < 5.5) {',
  '    // 5 dust — 흙먼지 퍼프(노이즈 구름)',
  '    float cloud = (1.0 - smoothstep(0.22, 1.0, r)) * (0.62 + 0.38 * sin(p.x * 4.7 + seed * 17.0) * sin(p.y * 5.3 - seed * 13.0));',
  '    mask = clamp(cloud, 0.0, 1.0) * 0.9;',
  '    hot = 0.0;',
  '  } else if (shape < 6.5) {',
  '    // 6 glint — 여신 금빛 가루 4방 광채 + 후광',
  '    float g1 = max(0.0, 1.0 - abs(p.x) * 8.0) * max(0.0, 1.0 - abs(p.y) * 1.15);',
  '    float g2 = max(0.0, 1.0 - abs(p.y) * 8.0) * max(0.0, 1.0 - abs(p.x) * 1.15);',
  '    float halo = 1.0 - smoothstep(0.0, 0.55, r);',
  '    float tw = 0.72 + 0.28 * sin(seed * 37.0 + vT * 10.0);',
  '    mask = clamp(halo * 0.55 + (g1 + g2) * 0.95, 0.0, 1.0) * tw;',
  '    hot = max(g1, g2) * 0.85;',
  '  } else {',
  '    // 7 splash — 비/눈 물보라(퍼지는 링 + 방울)',
  '    float ring = smoothstep(0.45, 0.62, r) * (1.0 - smoothstep(0.70, 0.92, r));',
  '    float ang = atan(p.y, p.x);',
  '    float drops = pow(abs(sin(ang * 4.0 + seed * 23.0)), 14.0) * (1.0 - smoothstep(0.0, 0.95, r)) * 0.9;',
  '    mask = clamp(ring * 0.8 + drops, 0.0, 1.0);',
  '    hot = ring * 0.35;',
  '  }',
  '  float a = clamp(vColor.a * mask, 0.0, 1.0);',
  '  if (a < 0.004) discard;',
  '  vec3 outCol = mix(col, vec3(1.0, 0.98, 0.94), clamp(hot * vHot * 0.85, 0.0, 0.9));',
  '  outCol += col * hot * vHot * 0.6;',
  '  gl_FragColor = vec4(outCol, a);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

const AFTERIMAGE_VERTEX = [
  'uniform float uTime;',
  'attribute vec3 aTint;',
  'attribute vec4 aTime;',   // birth, life, seed, opacity
  'varying vec3 vNormalV;',
  'varying vec3 vViewDir;',
  'varying vec4 vTint;',     // rgb + alpha
  'varying float vLifeK;',
  'void main() {',
  '  vNormalV = vec3(0.0, 0.0, 1.0);',
  '  vViewDir = vec3(0.0, 0.0, 1.0);',
  '  vTint = vec4(aTint, 0.0);',
  '  vLifeK = 1.0;',
  '  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
  '  float life = aTime.y;',
  '  float age = uTime - aTime.x;',
  '  if (life > 0.0001 && age >= 0.0 && age < life) {',
  '    float t = clamp(age / life, 0.0, 1.0);',
  '    vLifeK = t;',
  '    // 잔상은 뒤로 갈수록 7.5% 팽창(모델 공간 스케일)',
  '    vec4 ip = vec4(position * (1.0 + 0.075 * t), 1.0);',
  '    vec4 worldPos = modelMatrix * instanceMatrix * ip;',
  '    vec4 mv = viewMatrix * worldPos;',
  '    mat3 im = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);',
  '    mat3 mm = mat3(modelMatrix[0].xyz, modelMatrix[1].xyz, modelMatrix[2].xyz);',
  '    mat3 vm = mat3(viewMatrix[0].xyz, viewMatrix[1].xyz, viewMatrix[2].xyz);',
  '    vec3 wn = normalize(mm * im * normal);',
  '    vNormalV = normalize(vm * wn);',
  '    vViewDir = normalize(-mv.xyz);',
  '    float fadeIn = smoothstep(0.0, 0.08, t);',
  '    float fadeOut = pow(1.0 - t, 1.6);',
  '    vTint = vec4(aTint, aTime.w * fadeIn * fadeOut);',
  '    gl_Position = projectionMatrix * mv;',
  '  }',
  '}',
].join('\n');

const AFTERIMAGE_FRAGMENT = [
  'uniform float uFresnelPower;',
  'uniform float uFresnelIntensity;',
  'uniform float uCoreAlpha;',
  'varying vec3 vNormalV;',
  'varying vec3 vViewDir;',
  'varying vec4 vTint;',
  'varying float vLifeK;',
  'void main() {',
  '  float a0 = vTint.a;',
  '  if (a0 <= 0.0005) discard;',
  '  float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);',
  '  float rim = pow(1.0 - ndv, uFresnelPower);',
  '  float body = rim * uFresnelIntensity + uCoreAlpha;',
  '  float a = clamp(a0 * body, 0.0, 1.0);',
  '  if (a <= 0.001) discard;',
  '  vec3 col = vTint.rgb * (0.55 + rim * 1.15);',
  '  gl_FragColor = vec4(col, a);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

const FOOTPRINT_VERTEX = [
  'uniform float uTime;',
  'attribute vec4 aState;',   // birth, life, typeId, seed
  'attribute vec4 aParams;',  // size, strength, yaw, stretch
  'attribute vec3 aTint;',
  'varying vec2 vUv;',
  'varying vec4 vTint;',
  'varying float vType;',
  'varying float vT;',
  'varying float vSeed;',
  'varying float vStrength;',
  'void main() {',
  '  vUv = uv;',
  '  vType = aState.z;',
  '  vSeed = aState.w;',
  '  vT = 1.0;',
  '  vTint = vec4(aTint, 0.0);',
  '  vStrength = aParams.y;',
  '  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
  '  float life = aState.y;',
  '  float age = uTime - aState.x;',
  '  if (life > 0.0001 && age >= 0.0 && age < life) {',
  '    float t = clamp(age / life, 0.0, 1.0);',
  '    vT = t;',
  '    float fadeIn = smoothstep(0.0, 0.05, t);',
  '    float fadeOut = 1.0 - smoothstep(0.55, 1.0, t);',
  '    // puddle(0) 는 퍼지며 팽창 · mud(1)/scratch(2) 는 등장 시 살짝 번지고 정지',
  '    float grow = (aState.z < 0.5) ? mix(0.35, 1.0, 1.0 - pow(1.0 - t, 2.4)) : mix(0.72, 1.0, smoothstep(0.0, 0.16, t));',
  '    vTint = vec4(aTint, aParams.y * fadeIn * fadeOut);',
  '    vec4 local = vec4(position * aParams.x * grow, 1.0);',
  '    vec4 worldPos = modelMatrix * instanceMatrix * local;',
  '    gl_Position = projectionMatrix * viewMatrix * worldPos;',
  '  }',
  '}',
].join('\n');

const FOOTPRINT_FRAGMENT = [
  'uniform float uTime;',
  'varying vec2 vUv;',
  'varying vec4 vTint;',
  'varying float vType;',
  'varying float vT;',
  'varying float vSeed;',
  'varying float vStrength;',
  'float gpHash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0;',
  '  float r = length(p);',
  '  float mask = 0.0;',
  '  vec3 col = vTint.rgb;',
  '  if (vType < 0.5) {',
  '    // 0 puddle — 석판 물웅덩이 물결: 퍼지는 2겹 링 + 잔물결 + 젖은 광택',
  '    float ang = atan(p.y, p.x);',
  '    float wob = 0.035 * sin(ang * 5.0 + vSeed * 21.0 + vT * 4.0);',
  '    float rr = length(p) * (1.0 + wob);',
  '    float r1 = mix(0.22, 0.86, 1.0 - pow(1.0 - vT, 2.6));',
  '    float ring1 = smoothstep(r1 - 0.090, r1 - 0.018, rr) * (1.0 - smoothstep(r1 - 0.018, r1 + 0.035, rr));',
  '    float r2 = r1 * 0.62;',
  '    float ring2 = smoothstep(r2 - 0.062, r2 - 0.012, rr) * (1.0 - smoothstep(r2 - 0.012, r2 + 0.030, rr)) * 0.55;',
  '    float sheen = (1.0 - smoothstep(0.0, 0.55, rr)) * 0.12 * (1.0 - vT);',
  '    mask = clamp(ring1 + ring2 + sheen, 0.0, 1.0);',
  '  } else if (vType < 1.5) {',
  '    // 1 mud — 흙먼지 장화 발자국(앞코 + 뒤꿈치 + 트레드 + 얼룩)',
  '    vec2 q = p; q.x += 0.06 * sin(q.y * 5.0 + vSeed * 12.0);',
  '    float sole = length(vec2(q.x / 0.30, (q.y - 0.24) / 0.34));',
  '    float heel = length(vec2(q.x / 0.24, (q.y + 0.46) / 0.20));',
  '    float m1 = 1.0 - smoothstep(0.78, 1.02, sole);',
  '    float m2 = 1.0 - smoothstep(0.78, 1.02, heel);',
  '    float tread = 0.72 + 0.28 * step(0.0, sin(q.y * 26.0 + vSeed * 8.0));',
  '    float speck = 0.82 + 0.18 * gpHash21(floor(p * 18.0) + vSeed * 9.0);',
  '    mask = max(m1, m2) * tread * speck;',
  '    col *= 0.85 + 0.30 * gpHash21(floor(p * 11.0) + 3.0);',
  '  } else {',
  '    // 2 scratch — 바닥 스크래치(할퀴기 4줄 + 초기 스파크)',
  '    float yoff = p.y - 0.18 * p.x * p.x + 0.05 * sin(p.x * 7.0 + vSeed * 15.0);',
  '    float lines = 0.0;',
  '    for (int i = 0; i < 4; i++) {',
  '      float fi = float(i);',
  '      float off = (fi - 1.5) * 0.26;',
  '      float w = 0.075 + 0.015 * fi;',
  '      float seg = 1.0 - smoothstep(0.60, 1.0, abs(p.x) + 0.08 * sin(p.x * 9.0 + fi + vSeed * 17.0));',
  '      float line = (1.0 - smoothstep(0.0, w, abs(yoff - off))) * seg * (0.55 + 0.15 * fi);',
  '      lines = max(lines, line);',
  '    }',
  '    float sparks = (1.0 - smoothstep(0.0, 0.5, vT)) * 0.35;',
  '    mask = clamp(lines + sparks * max(0.0, 1.0 - abs(yoff) * 2.0) * (1.0 - smoothstep(0.55, 0.95, abs(p.x))), 0.0, 1.0);',
  '  }',
  '  float a = clamp(vTint.a * mask, 0.0, 1.0);',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(col, a);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

export const SHADER_SOURCES = Object.freeze({
  particleVertex: PARTICLE_VERTEX,
  particleFragment: PARTICLE_FRAGMENT,
  afterimageVertex: AFTERIMAGE_VERTEX,
  afterimageFragment: AFTERIMAGE_FRAGMENT,
  footprintVertex: FOOTPRINT_VERTEX,
  footprintFragment: FOOTPRINT_FRAGMENT,
  PARTICLE_UNIFORMS: Object.freeze(['uTime']),
  PARTICLE_ATTRIBUTES: Object.freeze(['aOrigin', 'aVelocity', 'aLife', 'aSize', 'aColorA', 'aColorB', 'aMeta']),
  AFTERIMAGE_UNIFORMS: Object.freeze(['uTime', 'uFresnelPower', 'uFresnelIntensity', 'uCoreAlpha']),
  FOOTPRINT_UNIFORMS: Object.freeze(['uTime']),
});

/* r154+ 에서 encodings_fragment → colorspace_fragment 명칭 변경 호환(r147 은 그대로) */
function resolveEncodingShader(THREE, src) {
  if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
    return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
  }
  return src;
}

/* ════════════════════════════════════════════════════════════════════════
   3. ① GPU 인스턴스 파티클 풀
   ════════════════════════════════════════════════════════════════════════ */
export function createGpuParticlePool(THREE, opts) {
  requireTHREE(THREE, ['InstancedMesh', 'PlaneGeometry', 'MeshBasicMaterial', 'InstancedBufferAttribute'], 'createGpuParticlePool');
  const o = normalizePoolOptions(opts);
  const capacity = o.capacity;

  /* ── 고정 버퍼(생성 시 1회) ── */
  const aOrigin = new Float32Array(capacity * 3);
  const aVelocity = new Float32Array(capacity * 3);
  const aLife = new Float32Array(capacity * 4);
  const aSize = new Float32Array(capacity * 4);
  const aColorA = new Float32Array(capacity * 3);
  const aColorB = new Float32Array(capacity * 3);
  const aMeta = new Float32Array(capacity * 4);
  const slotBirth = new Float32Array(capacity);
  const slotLife = new Float32Array(capacity);
  const presetColA = new Float32Array(PARTICLE_KINDS.length * 3);
  const presetColB = new Float32Array(PARTICLE_KINDS.length * 3);
  for (let i = 0; i < PARTICLE_KINDS.length; i += 1) {
    const pr = PARTICLE_PRESETS[PARTICLE_KINDS[i]];
    hexToLinearRGB(pr.colorA, presetColA, i * 3);
    hexToLinearRGB(pr.colorB, presetColB, i * 3);
  }

  const geometry = new THREE.PlaneGeometry(1, 1);
  const attrs = {
    aOrigin: new THREE.InstancedBufferAttribute(aOrigin, 3),
    aVelocity: new THREE.InstancedBufferAttribute(aVelocity, 3),
    aLife: new THREE.InstancedBufferAttribute(aLife, 4),
    aSize: new THREE.InstancedBufferAttribute(aSize, 4),
    aColorA: new THREE.InstancedBufferAttribute(aColorA, 3),
    aColorB: new THREE.InstancedBufferAttribute(aColorB, 3),
    aMeta: new THREE.InstancedBufferAttribute(aMeta, 4),
  };
  for (const k of Object.keys(attrs)) {
    if (typeof attrs[k].setUsage === 'function' && typeof THREE.DynamicDrawUsage === 'number') attrs[k].setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(k, attrs[k]);
  }

  const uniforms = { uTime: { value: 0 } };
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, toneMapped: true,
  });
  material.name = 'darkchoco-gpu-particles-v48';
  material.onBeforeCompile = function (shader) {
    if (!shader) return;
    if (!shader.uniforms) shader.uniforms = {};
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = resolveEncodingShader(THREE, PARTICLE_VERTEX);
    shader.fragmentShader = resolveEncodingShader(THREE, PARTICLE_FRAGMENT);
  };
  material.customProgramCacheKey = function () { return MODULE_ID + '_particles'; };

  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'darkchoco-gpu-particles-v48';
  mesh.count = capacity;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 990;
  mesh.matrixAutoUpdate = false;
  mesh.visible = true;

  const governor = createBudgetGovernor({
    windowSize: o.windowSize, sustainFrames: o.sustainFrames,
    p95HighMs: o.p95HighMs, p95LowMs: o.p95LowMs,
  });

  /* ── 런타임 상태 ── */
  let time = 0;
  let head = 0;
  let aliveCount = 0;
  let frames = 0;
  let disposed = false;
  let report = null;
  let rngState = (o.seed >>> 0) || 0x9e3779b9;
  let budgetScale = 1;
  // 종류별 소수 잔여 예산 — 공용 스칼라 하나면 25%에서 여러 종류를 1개씩 섞어 부를 때
  // 잔여가 마지막 종류에 몰려 그 종류만 스폰된다(Dot #350 반례). 종류마다 따로 누적한다.
  const budgetAccumByKind = new Float64Array(PARTICLE_KINDS.length);
  const statsObj = {
    capacity, requested: 0, spawned: 0, throttled: 0, overwrites: 0,
    emits: 0, rejected: 0, kinds: new Uint32Array(PARTICLE_KINDS.length),
  };

  function rand() {
    let x = rngState >>> 0;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    rngState = x;
    return x / 4294967296;
  }
  const rngRange = (a, b) => a + (b - a) * rand();
  function resolveKind(kind) {
    if (typeof kind === 'string') {
      const id = PARTICLE_KIND_IDS[kind];
      return typeof id === 'number' ? id : -1;
    }
    if (isFiniteNum(kind) && isInt(kind) && kind >= 0 && kind < PARTICLE_KINDS.length) return kind;
    return -1;
  }

  function markDirty() {
    attrs.aOrigin.needsUpdate = true;
    attrs.aVelocity.needsUpdate = true;
    attrs.aLife.needsUpdate = true;
    attrs.aSize.needsUpdate = true;
    attrs.aColorA.needsUpdate = true;
    attrs.aColorB.needsUpdate = true;
    attrs.aMeta.needsUpdate = true;
  }

  function spawnOne(pr, x, y, z, dx, dy, dz, power, radius, groundY) {
    const slot = head;
    const prevLife = slotLife[slot];
    if (prevLife > 0.0001 && time < slotBirth[slot] + prevLife) statsObj.overwrites += 1;

    /* 결정론 난수 — 고정 순서(속성별 소비 순서 불변) */
    const life = rngRange(pr.lifeMin, pr.lifeMax);
    const speed = rngRange(pr.speedMin, pr.speedMax) * power;
    // 균일 구면 방향 u
    const uy = rand() * 2 - 1;
    const phi = rand() * TAU;
    const sq = Math.sqrt(Math.max(0, 1 - uy * uy));
    const ux = sq * Math.cos(phi);
    const uz = sq * Math.sin(phi);
    // 방출 방향 cone 샘플링
    let vx = dx + ux * pr.cone;
    let vy = dy + uy * pr.cone;
    let vz = dz + uz * pr.cone;
    const vl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
    vx = (vx / vl) * speed; vy = (vy / vl) * speed; vz = (vz / vl) * speed;
    // 생성 지터(구 내부)
    const jr = radius * Math.cbrt(rand());
    const px = x + ux * jr;
    let py = y + uy * jr;
    const pz = z + uz * jr;
    if (pr.gravity > 0 && py < groundY) py = groundY;
    const size0 = rngRange(pr.size0Min, pr.size0Max);
    const size1 = rngRange(pr.size1Min, pr.size1Max);
    const stretch = rngRange(pr.stretchMin, pr.stretchMax);
    const spin = rngRange(pr.spinMin, pr.spinMax);
    const seed = rand(); // 회전 위상·트윙클·형태 흔들림 시드

    const s3 = slot * 3;
    const s4 = slot * 4;
    aOrigin[s3] = px; aOrigin[s3 + 1] = py; aOrigin[s3 + 2] = pz;
    aVelocity[s3] = vx; aVelocity[s3 + 1] = vy; aVelocity[s3 + 2] = vz;
    aLife[s4] = time; aLife[s4 + 1] = life; aLife[s4 + 2] = pr.gravity; aLife[s4 + 3] = pr.restitution;
    aSize[s4] = size0; aSize[s4 + 1] = size1; aSize[s4 + 2] = groundY; aSize[s4 + 3] = stretch;
    const ci = pr.id * 3;
    aColorA[s3] = presetColA[ci]; aColorA[s3 + 1] = presetColA[ci + 1]; aColorA[s3 + 2] = presetColA[ci + 2];
    aColorB[s3] = presetColB[ci]; aColorB[s3 + 1] = presetColB[ci + 1]; aColorB[s3 + 2] = presetColB[ci + 2];
    aMeta[s4] = pr.shapeId; aMeta[s4 + 1] = pr.opacity; aMeta[s4 + 2] = seed; aMeta[s4 + 3] = spin;
    slotBirth[slot] = time;
    slotLife[slot] = life;
    head = slot + 1 >= capacity ? 0 : slot + 1;
    return life;
  }

  function emit(kind, x, y, z, emitOpts) {
    if (disposed) return 0;
    const kid = resolveKind(kind);
    if (kid < 0 || !isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) { statsObj.rejected += 1; return 0; }
    const pr = PARTICLE_PRESETS[PARTICLE_KINDS[kid]];
    let count = pr.count;
    let power = 1;
    let radius = pr.radius;
    let dx = pr.dirX; let dy = pr.dirY; let dz = pr.dirZ;
    let groundY = y + pr.groundDelta;
    if (emitOpts !== undefined && emitOpts !== null && typeof emitOpts === 'object') {
      if (isFiniteNum(emitOpts.count) && isInt(emitOpts.count) && emitOpts.count >= 1 && emitOpts.count <= 64) count = emitOpts.count;
      if (isFiniteNum(emitOpts.power) && emitOpts.power >= 0.1 && emitOpts.power <= 4) power = emitOpts.power;
      if (isFiniteNum(emitOpts.radius) && emitOpts.radius >= 0 && emitOpts.radius <= 3) radius = emitOpts.radius;
      if (isFiniteNum(emitOpts.groundY)) groundY = emitOpts.groundY;
      const d = emitOpts.dir;
      if (isVec3Like(d)) {
        const dl = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z);
        if (dl > 1e-5) { dx = d.x / dl; dy = d.y / dl; dz = d.z / dl; }
      }
    }
    /* 예산 스케일(100→50→25%) — 종류별 소수 잔여 누적으로 결정론 스폰 */
    const scaled = count * budgetScale + budgetAccumByKind[kid];
    const n = Math.floor(scaled + 1e-9);
    budgetAccumByKind[kid] = scaled - n;
    statsObj.requested += count;
    statsObj.emits += 1;
    statsObj.kinds[kid] += n;
    statsObj.throttled += Math.max(0, count - n);
    for (let i = 0; i < n; i += 1) spawnOne(pr, x, y, z, dx, dy, dz, power, radius, groundY);
    statsObj.spawned += n;
    if (n > 0) markDirty();
    return n;
  }
  function burst(kind, pos, emitOpts) {
    if (!isVec3Like(pos)) { statsObj.rejected += 1; return 0; }
    return emit(kind, pos.x, pos.y, pos.z, emitOpts);
  }

  function setBudgetScale(scale) {
    const s = normalizeBudgetScale(scale);
    if (s === null) return budgetScale;
    budgetScale = s;
    budgetAccumByKind.fill(0);
    governor.setScale(s);
    return budgetScale;
  }

  function update(dt) {
    if (disposed) return 0;
    if (!isFiniteNum(dt) || dt < 0) return aliveCount;
    const rawMs = dt * 1000;
    time += clamp(dt, 0, 0.25);
    uniforms.uTime.value = time;
    if (o.autoThrottle) {
      const s = governor.record(rawMs);
      if (s !== budgetScale) { budgetScale = s; budgetAccumByKind.fill(0); }
    }
    let alive = 0;
    for (let i = 0; i < capacity; i += 1) {
      const l = slotLife[i];
      if (l > 0.0001 && time >= slotBirth[i] && time < slotBirth[i] + l) alive += 1;
    }
    aliveCount = alive;
    frames += 1;
    return alive;
  }

  function reset() {
    if (disposed) return;
    head = 0; time = 0; aliveCount = 0; frames = 0; budgetAccumByKind.fill(0);
    aOrigin.fill(0); aVelocity.fill(0); aLife.fill(0); aSize.fill(0);
    aColorA.fill(0); aColorB.fill(0); aMeta.fill(0);
    slotBirth.fill(0); slotLife.fill(0);
    uniforms.uTime.value = 0;
    statsObj.requested = 0; statsObj.spawned = 0; statsObj.throttled = 0; statsObj.overwrites = 0;
    statsObj.emits = 0; statsObj.rejected = 0; statsObj.kinds.fill(0);
    markDirty();
  }

  function stats() {
    let accumTotal = 0;
    for (let i = 0; i < budgetAccumByKind.length; i += 1) accumTotal += budgetAccumByKind[i];
    return {
      capacity, head, time, alive: aliveCount, frames,
      requested: statsObj.requested, spawned: statsObj.spawned, throttled: statsObj.throttled,
      overwrites: statsObj.overwrites, emits: statsObj.emits, rejected: statsObj.rejected,
      budgetScale, budgetAccum: accumTotal, budgetAccumByKind: Array.from(budgetAccumByKind), drawCalls: 1, autoThrottle: o.autoThrottle,
      governor: governor.stats(), kinds: Array.from(statsObj.kinds),
    };
  }

  function dispose() {
    if (report) return report;
    disposed = true;
    let removed = false;
    if (o.parent && mesh.parent === o.parent) { o.parent.remove(mesh); removed = true; }
    if (typeof geometry.dispose === 'function') geometry.dispose();
    if (typeof material.dispose === 'function') material.dispose();
    uniforms.uTime.value = 0;
    mesh.visible = false;
    aliveCount = 0;
    report = Object.freeze({
      module: MODULE_ID, kind: 'particle_pool', disposed: true, capacity,
      geometry: true, material: true, attributes: 7, removedFromParent: removed,
      spawned: statsObj.spawned, overwrites: statsObj.overwrites,
    });
    return report;
  }

  if (o.parent) o.parent.add(mesh);
  markDirty();

  return {
    mesh, geometry, material, uniforms, attributes: attrs, capacity,
    emit, burst, update, reset, stats, dispose,
    setBudgetScale, getBudgetScale: () => budgetScale,
    reportFrameTime: (ms) => { if (o.autoThrottle) { const s = governor.record(ms); if (s !== budgetScale) { budgetScale = s; budgetAccumByKind.fill(0); } } return budgetScale; },
    getAliveCount: () => aliveCount,
    getTime: () => time,
    isDisposed: () => report !== null,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   4. ② 대시·회피 잔상 (Afterimage Trail)
   ════════════════════════════════════════════════════════════════════════ */
export const AFTERIMAGE_CAP = 16;
export const AFTERIMAGE_PALETTES = Object.freeze({
  dash: 0x7fd8ff, dodge: 0xffe2a6, boss: 0xff7a4d, arcane: 0xb98cff,
});
export const AFTERIMAGE_OPTION_RANGES = Object.freeze({
  capacity: Object.freeze({ min: 1, max: AFTERIMAGE_CAP, int: true, def: AFTERIMAGE_CAP }),
  seed: Object.freeze({ min: 0, max: 4294967295, int: true, def: 0x0af7e11a }),
  fresnelPower: Object.freeze({ min: 1, max: 5, def: 2.1 }),
  fresnelIntensity: Object.freeze({ min: 0.2, max: 3, def: 1.35 }),
  coreAlpha: Object.freeze({ min: 0, max: 0.5, def: 0.14 }),
  opacity: Object.freeze({ min: 0, max: 1, def: 0.85 }),
});
export function normalizeAfterimageOptions(opts) {
  const o = checkKeys(opts, Object.assign({ parent: true }, AFTERIMAGE_OPTION_RANGES), 'createAfterimageTrail');
  return {
    capacity: numOpt(o, 'capacity', AFTERIMAGE_OPTION_RANGES.capacity, 'createAfterimageTrail'),
    seed: numOpt(o, 'seed', AFTERIMAGE_OPTION_RANGES.seed, 'createAfterimageTrail') >>> 0,
    fresnelPower: numOpt(o, 'fresnelPower', AFTERIMAGE_OPTION_RANGES.fresnelPower, 'createAfterimageTrail'),
    fresnelIntensity: numOpt(o, 'fresnelIntensity', AFTERIMAGE_OPTION_RANGES.fresnelIntensity, 'createAfterimageTrail'),
    coreAlpha: numOpt(o, 'coreAlpha', AFTERIMAGE_OPTION_RANGES.coreAlpha, 'createAfterimageTrail'),
    opacity: numOpt(o, 'opacity', AFTERIMAGE_OPTION_RANGES.opacity, 'createAfterimageTrail'),
    parent: parentOpt(o, 'createAfterimageTrail'),
  };
}

/** 후드 실루엣 Lathe 프로필(키 2.02m · 밑단에서 머리까지) */
function buildAfterimageGeometry(THREE) {
  const prof = [
    [0.002, 0.00], [0.46, 0.00], [0.50, 0.06], [0.46, 0.18], [0.36, 0.50], [0.30, 0.85],
    [0.34, 1.08], [0.40, 1.22], [0.38, 1.34], [0.24, 1.44], [0.12, 1.50], [0.11, 1.54],
    [0.19, 1.60], [0.21, 1.70], [0.20, 1.82], [0.14, 1.92], [0.05, 1.99], [0.002, 2.02],
  ];
  const pts = [];
  for (let i = 0; i < prof.length; i += 1) pts.push(new THREE.Vector2(prof[i][0], prof[i][1]));
  return new THREE.LatheGeometry(pts, 28);
}

export function createAfterimageTrail(THREE, opts) {
  requireTHREE(THREE, ['InstancedMesh', 'LatheGeometry', 'ShaderMaterial', 'Matrix4', 'Vector3', 'InstancedBufferAttribute', 'Vector2'], 'createAfterimageTrail');
  const o = normalizeAfterimageOptions(opts);
  const capacity = o.capacity;

  const geometry = buildAfterimageGeometry(THREE);
  const aTint = new Float32Array(capacity * 3);
  const aTime = new Float32Array(capacity * 4); // birth, life, seed, opacity
  const tintAttr = new THREE.InstancedBufferAttribute(aTint, 3);
  const timeAttr = new THREE.InstancedBufferAttribute(aTime, 4);
  geometry.setAttribute('aTint', tintAttr);
  geometry.setAttribute('aTime', timeAttr);

  const uniforms = {
    uTime: { value: 0 },
    uFresnelPower: { value: o.fresnelPower },
    uFresnelIntensity: { value: o.fresnelIntensity },
    uCoreAlpha: { value: o.coreAlpha },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: resolveEncodingShader(THREE, AFTERIMAGE_VERTEX),
    fragmentShader: resolveEncodingShader(THREE, AFTERIMAGE_FRAGMENT),
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide,
  });
  material.name = 'darkchoco-afterimage-v48';

  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'darkchoco-afterimage-v48';
  mesh.count = capacity;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 985;
  mesh.matrixAutoUpdate = false;

  const scratchMat = new THREE.Matrix4();
  const scratchScale = new THREE.Vector3();
  const paletteCols = {};
  for (const k of Object.keys(AFTERIMAGE_PALETTES)) {
    const arr = new Float32Array(3);
    hexToLinearRGB(AFTERIMAGE_PALETTES[k], arr, 0);
    paletteCols[k] = arr;
  }
  const slotBirth = new Float32Array(capacity);
  const slotLife = new Float32Array(capacity);

  let time = 0;
  let head = 0;
  let aliveCount = 0;
  let disposed = false;
  let report = null;
  let rngState = (o.seed >>> 0) || 0x9e3779b9;
  const statsObj = { pushed: 0, overwrites: 0, rejected: 0, cleared: 0 };
  // 미사용 슬롯 초기화(수명 0 → 셰이더 컷)
  for (let i = 0; i < capacity; i += 1) aTime[i * 4 + 1] = 0;

  function rand() {
    let x = rngState >>> 0;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    rngState = x;
    return x / 4294967296;
  }
  function resolveTint(tint, outOff) {
    if (tint === undefined || tint === null) {
      aTint[outOff] = paletteCols.dash[0]; aTint[outOff + 1] = paletteCols.dash[1]; aTint[outOff + 2] = paletteCols.dash[2];
      return true;
    }
    if (typeof tint === 'string' && hasOwn(AFTERIMAGE_PALETTES, tint)) {
      const c = paletteCols[tint];
      aTint[outOff] = c[0]; aTint[outOff + 1] = c[1]; aTint[outOff + 2] = c[2];
      return true;
    }
    if (isFiniteNum(tint) && isInt(tint) && tint >= 0 && tint <= 0xffffff) {
      hexToLinearRGB(tint, aTint, outOff);
      return true;
    }
    return false;
  }
  /** push({ x, y, z, yaw?, scale?, tint?, life?, opacity? }) → 슬롯 인덱스 또는 -1 */
  function push(pose, poseOpts) {
    if (disposed) return -1;
    if (!isVec3Like(pose)) { statsObj.rejected += 1; return -1; }
    const x = pose.x; const y = pose.y; const z = pose.z;
    let yaw = isFiniteNum(pose.yaw) ? pose.yaw : 0;
    let scale = isFiniteNum(pose.scale) ? pose.scale : 1;
    let life = isFiniteNum(pose.life) ? pose.life : 0.32;
    let opacity = isFiniteNum(pose.opacity) ? pose.opacity : o.opacity;
    let tint = pose.tint;
    if (poseOpts !== undefined && poseOpts !== null && typeof poseOpts === 'object') {
      if (isFiniteNum(poseOpts.yaw)) yaw = poseOpts.yaw;
      if (isFiniteNum(poseOpts.scale)) scale = poseOpts.scale;
      if (isFiniteNum(poseOpts.life)) life = poseOpts.life;
      if (isFiniteNum(poseOpts.opacity)) opacity = poseOpts.opacity;
      if (poseOpts.tint !== undefined) tint = poseOpts.tint;
    }
    scale = clamp(scale, 0.1, 4);
    life = clamp(life, 0.05, 1.0);
    opacity = clamp(opacity, 0, 1);
    if (opacity <= 0) { statsObj.rejected += 1; return -1; }
    const slot = head;
    const s3 = slot * 3;
    if (!resolveTint(tint, s3)) { statsObj.rejected += 1; return -1; }
    if (slotLife[slot] > 0.0001 && time < slotBirth[slot] + slotLife[slot]) statsObj.overwrites += 1;

    scratchMat.makeRotationY(yaw);
    scratchScale.set(scale, scale, scale);
    scratchMat.scale(scratchScale);
    scratchMat.setPosition(x, y, z);
    mesh.setMatrixAt(slot, scratchMat);
    mesh.instanceMatrix.needsUpdate = true; // #674 — setMatrixAt 은 CPU 배열만 쓴다. 누락 시 GPU 업로드(version++)가 일어나지 않아 첫 업로드 후 잔상이 갱신되지 않는다.

    const s4 = slot * 4;
    aTime[s4] = time; aTime[s4 + 1] = life; aTime[s4 + 2] = rand(); aTime[s4 + 3] = opacity;
    slotBirth[slot] = time; slotLife[slot] = life;
    tintAttr.needsUpdate = true;
    timeAttr.needsUpdate = true;
    head = slot + 1 >= capacity ? 0 : slot + 1;
    statsObj.pushed += 1;
    return slot;
  }

  function update(dt) {
    if (disposed) return 0;
    if (!isFiniteNum(dt) || dt < 0) return aliveCount;
    time += clamp(dt, 0, 0.25);
    uniforms.uTime.value = time;
    let alive = 0;
    for (let i = 0; i < capacity; i += 1) {
      const l = slotLife[i];
      if (l > 0.0001 && time >= slotBirth[i] && time < slotBirth[i] + l) alive += 1;
    }
    aliveCount = alive;
    return alive;
  }
  function clear() {
    if (disposed) return;
    for (let i = 0; i < capacity; i += 1) { slotLife[i] = 0; slotBirth[i] = 0; aTime[i * 4] = 0; aTime[i * 4 + 1] = 0; }
    aliveCount = 0; head = 0; statsObj.cleared += 1;
    timeAttr.needsUpdate = true;
  }
  function stats() {
    return {
      capacity, head, time, alive: aliveCount, pushed: statsObj.pushed, overwrites: statsObj.overwrites,
      rejected: statsObj.rejected, cleared: statsObj.cleared, drawCalls: 1,
      maxCapacity: AFTERIMAGE_CAP,
    };
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    let removed = false;
    if (o.parent && mesh.parent === o.parent) { o.parent.remove(mesh); removed = true; }
    if (typeof geometry.dispose === 'function') geometry.dispose();
    if (typeof material.dispose === 'function') material.dispose();
    uniforms.uTime.value = 0; uniforms.uFresnelIntensity.value = 0;
    mesh.visible = false;
    aliveCount = 0;
    report = Object.freeze({
      module: MODULE_ID, kind: 'afterimage_trail', disposed: true, capacity,
      geometry: true, material: true, removedFromParent: removed, pushed: statsObj.pushed,
    });
    return report;
  }

  if (o.parent) o.parent.add(mesh);

  return {
    mesh, geometry, material, uniforms, capacity,
    push, update, clear, stats, dispose,
    getAliveCount: () => aliveCount,
    getTime: () => time,
    isDisposed: () => report !== null,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   5. ③ 발자국 · 물웅덩이 물결 · 바닥 스크래치 풀
   ════════════════════════════════════════════════════════════════════════ */
export const FOOTPRINT_CAP = 64;
export const FOOTPRINT_TYPES = Object.freeze(['puddle', 'mud', 'scratch']);
export const FOOTPRINT_TYPE_IDS = Object.freeze({ puddle: 0, mud: 1, scratch: 2 });
export const FOOTPRINT_DEFAULTS = Object.freeze({
  puddle: Object.freeze({ life: 1.35, size: 1.5, strength: 0.72, color: 0x9fd8ff }),
  mud: Object.freeze({ life: 6.0, size: 0.42, strength: 0.82, color: 0x4a3a2b }),
  scratch: Object.freeze({ life: 4.5, size: 1.1, strength: 0.85, color: 0xd8c8b0 }),
});
export const FOOTPRINT_OPTION_RANGES = Object.freeze({
  capacity: Object.freeze({ min: 1, max: FOOTPRINT_CAP, int: true, def: FOOTPRINT_CAP }),
  seed: Object.freeze({ min: 0, max: 4294967295, int: true, def: 0x0f007b11 }),
});
export function normalizeFootprintOptions(opts) {
  const o = checkKeys(opts, Object.assign({ parent: true }, FOOTPRINT_OPTION_RANGES), 'createFootprintPool');
  return {
    capacity: numOpt(o, 'capacity', FOOTPRINT_OPTION_RANGES.capacity, 'createFootprintPool'),
    seed: numOpt(o, 'seed', FOOTPRINT_OPTION_RANGES.seed, 'createFootprintPool') >>> 0,
    parent: parentOpt(o, 'createFootprintPool'),
  };
}
const SURFACE_TO_TYPE = Object.freeze({
  puddle: 'puddle', wet: 'puddle', slate: 'puddle', rain: 'puddle',
  mud: 'mud', dirt: 'mud', soil: 'mud', snow: 'mud',
});

export function createFootprintPool(THREE, opts) {
  requireTHREE(THREE, ['InstancedMesh', 'PlaneGeometry', 'ShaderMaterial', 'Matrix4', 'InstancedBufferAttribute'], 'createFootprintPool');
  const o = normalizeFootprintOptions(opts);
  const capacity = o.capacity;

  const geometry = new THREE.PlaneGeometry(1, 1);
  if (typeof geometry.rotateX === 'function') geometry.rotateX(-Math.PI / 2);
  const aState = new Float32Array(capacity * 4);  // birth, life, typeId, seed
  const aParams = new Float32Array(capacity * 4); // size, strength, yaw, stretch
  const aTint = new Float32Array(capacity * 3);
  const stateAttr = new THREE.InstancedBufferAttribute(aState, 4);
  const paramsAttr = new THREE.InstancedBufferAttribute(aParams, 4);
  const tintAttr = new THREE.InstancedBufferAttribute(aTint, 3);
  geometry.setAttribute('aState', stateAttr);
  geometry.setAttribute('aParams', paramsAttr);
  geometry.setAttribute('aTint', tintAttr);

  const uniforms = { uTime: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: resolveEncodingShader(THREE, FOOTPRINT_VERTEX),
    fragmentShader: resolveEncodingShader(THREE, FOOTPRINT_FRAGMENT),
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  material.name = 'darkchoco-footprint-v48';

  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'darkchoco-footprint-v48';
  mesh.count = capacity;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 980;
  mesh.matrixAutoUpdate = false;

  const scratchMat = new THREE.Matrix4();
  const typeCols = {};
  for (const k of FOOTPRINT_TYPES) {
    const arr = new Float32Array(3);
    hexToLinearRGB(FOOTPRINT_DEFAULTS[k].color, arr, 0);
    typeCols[k] = arr;
  }
  const slotBirth = new Float32Array(capacity);
  const slotLife = new Float32Array(capacity);
  const slotType = new Uint8Array(capacity);

  let time = 0;
  let head = 0;
  let aliveCount = 0;
  let disposed = false;
  let report = null;
  let rngState = (o.seed >>> 0) || 0x9e3779b9;
  const statsObj = { stamps: 0, overwrites: 0, rejected: 0, cleared: 0, byType: new Uint32Array(FOOTPRINT_TYPES.length) };
  for (let i = 0; i < capacity; i += 1) aState[i * 4 + 1] = 0;

  function rand() {
    let x = rngState >>> 0;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    rngState = x;
    return x / 4294967296;
  }
  function resolveType(type) {
    if (typeof type === 'string' && hasOwn(FOOTPRINT_TYPE_IDS, type)) return FOOTPRINT_TYPE_IDS[type];
    return -1;
  }
  /** stamp(type, x, y, z, { yaw?, size?, strength?, life? }) → 슬롯 인덱스 또는 -1 */
  function stamp(type, x, y, z, stampOpts) {
    if (disposed) return -1;
    const tid = resolveType(type);
    if (tid < 0 || !isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) { statsObj.rejected += 1; return -1; }
    const tname = FOOTPRINT_TYPES[tid];
    const def = FOOTPRINT_DEFAULTS[tname];
    let yaw = 0; let size = def.size; let strength = def.strength; let life = def.life;
    if (stampOpts !== undefined && stampOpts !== null && typeof stampOpts === 'object') {
      if (isFiniteNum(stampOpts.yaw)) yaw = stampOpts.yaw;
      if (isFiniteNum(stampOpts.size) && stampOpts.size >= 0.05 && stampOpts.size <= 4) size = stampOpts.size;
      if (isFiniteNum(stampOpts.strength) && stampOpts.strength >= 0.05 && stampOpts.strength <= 1) strength = stampOpts.strength;
      if (isFiniteNum(stampOpts.life) && stampOpts.life >= 0.05 && stampOpts.life <= 12) life = stampOpts.life;
    }
    const slot = head;
    if (slotLife[slot] > 0.0001 && time < slotBirth[slot] + slotLife[slot]) statsObj.overwrites += 1;

    scratchMat.makeRotationY(yaw);
    scratchMat.setPosition(x, y + 0.012, z);
    mesh.setMatrixAt(slot, scratchMat);
    mesh.instanceMatrix.needsUpdate = true; // #674 — setMatrixAt 은 CPU 배열만 쓴다. 누락 시 GPU 업로드(version++)가 일어나지 않아 첫 업로드 후 발자국이 갱신되지 않는다.

    const s4 = slot * 4;
    const s3 = slot * 3;
    const seed = rand();
    aState[s4] = time; aState[s4 + 1] = life; aState[s4 + 2] = tid; aState[s4 + 3] = seed;
    aParams[s4] = size; aParams[s4 + 1] = strength; aParams[s4 + 2] = yaw; aParams[s4 + 3] = 1;
    const c = typeCols[tname];
    aTint[s3] = c[0]; aTint[s3 + 1] = c[1]; aTint[s3 + 2] = c[2];
    slotBirth[slot] = time; slotLife[slot] = life; slotType[slot] = tid;
    stateAttr.needsUpdate = true; paramsAttr.needsUpdate = true; tintAttr.needsUpdate = true;
    head = slot + 1 >= capacity ? 0 : slot + 1;
    statsObj.stamps += 1; statsObj.byType[tid] += 1;
    return slot;
  }
  // 공개 API(api.stamp)를 경유 — v93 업로드 래퍼가 stamp 를 감쌌을 때 footstep/ripple/footprint/scratch 호출도 빠짐없이 추적된다.
  let api = null;
  function callPublicStamp(type, x, y, z, o2) {
    return (api && typeof api.stamp === 'function' && api.stamp !== stamp) ? api.stamp(type, x, y, z, o2) : stamp(type, x, y, z, o2);
  }
  function footstep(x, y, z, stepOpts) {
    let type = 'puddle';
    if (stepOpts && typeof stepOpts === 'object' && typeof stepOpts.surface === 'string' && hasOwn(SURFACE_TO_TYPE, stepOpts.surface)) {
      type = SURFACE_TO_TYPE[stepOpts.surface];
    }
    return callPublicStamp(type, x, y, z, stepOpts);
  }
  const ripple = (x, y, z, o2) => callPublicStamp('puddle', x, y, z, o2);
  const footprint = (x, y, z, o2) => callPublicStamp('mud', x, y, z, o2);
  const scratch = (x, y, z, o2) => callPublicStamp('scratch', x, y, z, o2);

  function update(dt) {
    if (disposed) return 0;
    if (!isFiniteNum(dt) || dt < 0) return aliveCount;
    time += clamp(dt, 0, 0.25);
    uniforms.uTime.value = time;
    let alive = 0;
    for (let i = 0; i < capacity; i += 1) {
      const l = slotLife[i];
      if (l > 0.0001 && time >= slotBirth[i] && time < slotBirth[i] + l) alive += 1;
    }
    aliveCount = alive;
    return alive;
  }
  function clear() {
    if (disposed) return;
    for (let i = 0; i < capacity; i += 1) { slotLife[i] = 0; slotBirth[i] = 0; aState[i * 4] = 0; aState[i * 4 + 1] = 0; }
    aliveCount = 0; head = 0; statsObj.cleared += 1;
    stateAttr.needsUpdate = true;
  }
  function stats() {
    return {
      capacity, head, time, alive: aliveCount, stamps: statsObj.stamps, overwrites: statsObj.overwrites,
      rejected: statsObj.rejected, cleared: statsObj.cleared, drawCalls: 1, maxCapacity: FOOTPRINT_CAP,
      byType: { puddle: statsObj.byType[0], mud: statsObj.byType[1], scratch: statsObj.byType[2] },
    };
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    let removed = false;
    if (o.parent && mesh.parent === o.parent) { o.parent.remove(mesh); removed = true; }
    if (typeof geometry.dispose === 'function') geometry.dispose();
    if (typeof material.dispose === 'function') material.dispose();
    uniforms.uTime.value = 0;
    mesh.visible = false;
    aliveCount = 0;
    report = Object.freeze({
      module: MODULE_ID, kind: 'footprint_pool', disposed: true, capacity,
      geometry: true, material: true, removedFromParent: removed, stamps: statsObj.stamps,
    });
    return report;
  }

  if (o.parent) o.parent.add(mesh);

  api = {
    mesh, geometry, material, uniforms, capacity,
    stamp, footstep, ripple, footprint, scratch, update, clear, stats, dispose,
    getAliveCount: () => aliveCount,
    getTime: () => time,
    isDisposed: () => report !== null,
  };
  return api;
}

export default Object.freeze({
  MODULE_ID, MODULE_VERSION,
  PARTICLE_SHAPES, PARTICLE_KINDS, PARTICLE_KIND_IDS, PARTICLE_PRESETS,
  BUDGET_SCALES, normalizeBudgetScale, POOL_OPTION_RANGES, normalizePoolOptions,
  GOVERNOR_OPTION_RANGES, createBudgetGovernor,
  srgbChannelToLinear, hexToLinearRGB,
  sampleParticleMotion, sampleParticleStyle,
  SHADER_SOURCES,
  createGpuParticlePool,
  AFTERIMAGE_CAP, AFTERIMAGE_PALETTES, AFTERIMAGE_OPTION_RANGES, normalizeAfterimageOptions, createAfterimageTrail,
  FOOTPRINT_CAP, FOOTPRINT_TYPES, FOOTPRINT_TYPE_IDS, FOOTPRINT_DEFAULTS, FOOTPRINT_OPTION_RANGES, normalizeFootprintOptions, createFootprintPool,
});
