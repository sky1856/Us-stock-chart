// test_darkchoco_combat_fx_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「무기 궤적·스파크·데칼·쉐이크」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_combat_fx_v47.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 무기 궤적: 링 버퍼 · Catmull-Rom 리샘플 · 꼬리 알파/너비 테이퍼 · 프리셋 5종 · 버퍼 제자리 갱신(zero-alloc)
//  · 격돌 스파크 풀: 백청색 코어 + 금빛 스파크 선분 12~16 + 팽창 링 · 풀 상한/덮어쓰기 · 수명 소멸
//  · 바닥 데칼 풀: 5종 타입 · polygonOffset 겹침 방지 · 링 버퍼 덮어쓰기 · 수명/페이드 파라미터
//  · 카메라 리그 FX: 트라우마 감쇠 쉐이크(제곱 진폭 · 경계) · 붉은 비네팅 intensity 감쇠 · 결정론
//  · 비네팅 오버레이: 클립공간 쿼드 · intensity 반영 · dispose
//  · 전 빌더: fail-closed 입력 검증 · 자원 누수 0 · dispose 정확히 1회(멱등) · 사후 호출 무해
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import M, {
  MODULE_ID, MODULE_VERSION, SEED_RANGE,
  TRAIL_PRESETS, TRAIL_PRESET_KEYS, TRAIL_DEFAULTS,
  TRAIL_CAPACITY_RANGE, TRAIL_SEGMENTS_RANGE, TRAIL_WINDOW_RANGE, TRAIL_TAPER_RANGE,
  TRAIL_INTENSITY_RANGE, TRAIL_SET_INTENSITY_RANGE, normalizeTrailOptions, createWeaponTrail,
  IMPACT_PALETTES, IMPACT_PALETTE_KEYS, IMPACT_DEFAULTS, SPARK_COUNT_RANGE, MAX_BURSTS_RANGE,
  IMPACT_LIFE_RANGE, IMPACT_POWER_RANGE, IMPACT_INTENSITY_RANGE, IMPACT_SET_INTENSITY_RANGE,
  normalizeImpactOptions, createImpactSparkPool,
  DECAL_TYPES, DECAL_TYPE_INDEX, DECAL_DEFAULTS, DECAL_CAPACITY_RANGE, DECAL_RADIUS_RANGE,
  DECAL_LIFE_RANGE, DECAL_STRENGTH_RANGE, DECAL_FADE_START_RANGE, normalizeDecalOptions, createGroundDecalPool,
  CAMERA_FX_DEFAULTS, VIGNETTE_DEFAULTS, normalizeCameraFxOptions, createCameraRigFX,
  normalizeVignetteOptions, createVignetteOverlay, SHADER_SOURCES,
} from '../src/dungeon/darkchoco_combat_fx_v47.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-5) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
}
function allFinite(arr) {
  for (let i = 0; i < arr.length; i += 1) if (!Number.isFinite(arr[i])) return false;
  return true;
}
function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}
function spyDispose(res) {
  const orig = res.dispose.bind(res);
  const spy = { count: 0, dispose() { spy.count += 1; orig(); } };
  res.dispose = spy.dispose;
  return spy;
}

/* ════════════════ zero-alloc 추적용 THREE 프록시 (생성자 호출 카운트) ════════════════ */
const allocCount = { n: 0 };
const TrackedTHREE = new Proxy(THREE, {
  get(target, prop) {
    const v = target[prop];
    if (typeof v === 'function' && /^[A-Z]/.test(String(prop))) {
      return new Proxy(v, {
        construct(t, args) { allocCount.n += 1; return Reflect.construct(t, args, t); },
        apply(t, thisArg, args) { allocCount.n += 1; return Reflect.apply(t, thisArg, args); },
      });
    }
    return v;
  },
});

const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_combat_fx_v47.js', import.meta.url), 'utf8');

/* ════════════════ 1. 정적 규율 · 상수 · 셰이더 ════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: eval/new Function 없음', !/\beval\s*\(/.test(SOURCE) && !/new Function\s*\(/.test(SOURCE));
check('소스: import 문 없음(THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(SOURCE));
check('소스: require 문 없음', !/\brequire\s*\(/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_combat_fx_v47');
check('MODULE_VERSION', MODULE_VERSION === '47.0.0');
check('default export 에 전 빌더 존재', M && M.createWeaponTrail === createWeaponTrail && M.createImpactSparkPool === createImpactSparkPool
  && M.createGroundDecalPool === createGroundDecalPool && M.createCameraRigFX === createCameraRigFX
  && M.createVignetteOverlay === createVignetteOverlay && M.SHADER_SOURCES === SHADER_SOURCES);
check('5종 궤적 프리셋', TRAIL_PRESET_KEYS.length === 5
  && ['steel', 'flame', 'emerald', 'arcane', 'holy'].every((k) => TRAIL_PRESET_KEYS.includes(k)));
check('궤적 프리셋 깊은 동결', Object.isFrozen(TRAIL_PRESETS) && Object.isFrozen(TRAIL_PRESETS.steel) && Object.isFrozen(TRAIL_PRESETS.emerald.core)
  && Object.isFrozen(TRAIL_PRESETS.flame.mid) && Object.isFrozen(TRAIL_PRESETS.arcane.edge) && Object.isFrozen(TRAIL_PRESETS.holy));
check('궤적 프리셋 색 규격', TRAIL_PRESET_KEYS.every((k) => {
  const p = TRAIL_PRESETS[k];
  return Array.isArray(p.core) || (p.core && p.core.length === 3) ? (p.core.length === 3 && p.mid.length === 3 && p.edge.length === 3
    && p.core.every((v) => v >= 0 && v <= 1) && p.mid.every((v) => v >= 0 && v <= 1) && p.edge.every((v) => v >= 0 && v <= 1)
    && p.intensity > 0 && typeof p.ko === 'string') : false;
}));
check('은백(steel) 은 밝고 푸른 기운', TRAIL_PRESETS.steel.core[0] >= 0.95 && TRAIL_PRESETS.steel.mid[2] >= TRAIL_PRESETS.steel.mid[0]);
check('초록검기(emerald) 는 녹색 우세', TRAIL_PRESETS.emerald.mid[1] > TRAIL_PRESETS.emerald.mid[0] && TRAIL_PRESETS.emerald.mid[1] > TRAIL_PRESETS.emerald.mid[2]);
check('격돌 팔레트 6종(gold 기본 포함)', IMPACT_PALETTE_KEYS.length === 6 && IMPACT_PALETTE_KEYS.includes('gold')
  && IMPACT_PALETTE_KEYS.every((k) => Object.isFrozen(IMPACT_PALETTES[k])));
check('gold 팔레트: 백청색 코어 + 금빛 스파크 + 금빛 링', (() => {
  const g = IMPACT_PALETTES.gold;
  const keys = ['core', 'glow', 'ray', 'sparkHot', 'sparkMid', 'sparkTail', 'ring', 'ringHot'];
  if (!keys.every((k) => g[k] && g[k].length === 3 && Object.isFrozen(g[k]))) return false;
  // 백청색: 푸른 채널이 붉은 채널 이상 · 금빛 스파크: R > G > B
  return g.core[2] >= g.core[0] && g.core[0] > 0.8 && g.sparkMid[0] > g.sparkMid[1] && g.sparkMid[1] > g.sparkMid[2];
})());
check('데칼 5종 타입 순서', DECAL_TYPES.length === 5 && DECAL_TYPES.join(',') === 'scorch,crack,frost,poison,holy');
check('데칼 타입 인덱스 매핑', DECAL_TYPE_INDEX.scorch === 0 && DECAL_TYPE_INDEX.crack === 1 && DECAL_TYPE_INDEX.frost === 2
  && DECAL_TYPE_INDEX.poison === 3 && DECAL_TYPE_INDEX.holy === 4);
check('기본값 동결', Object.isFrozen(TRAIL_DEFAULTS) && Object.isFrozen(IMPACT_DEFAULTS) && Object.isFrozen(DECAL_DEFAULTS)
  && Object.isFrozen(CAMERA_FX_DEFAULTS) && Object.isFrozen(VIGNETTE_DEFAULTS));
check('기본값 핵심 수치', TRAIL_DEFAULTS.preset === 'steel' && TRAIL_DEFAULTS.windowSec > 0 && IMPACT_DEFAULTS.palette === 'gold'
  && IMPACT_DEFAULTS.sparkCount >= 12 && IMPACT_DEFAULTS.sparkCount <= 16 && DECAL_DEFAULTS.radius > 0
  && CAMERA_FX_DEFAULTS.traumaDecay > 0 && VIGNETTE_DEFAULTS.maxAlpha > 0);
check('상수 범위 sanity', SEED_RANGE[1] === 4294967295 && TRAIL_CAPACITY_RANGE[0] >= 4 && TRAIL_SEGMENTS_RANGE[1] >= 32
  && SPARK_COUNT_RANGE[0] === 12 && SPARK_COUNT_RANGE[1] === 16 && MAX_BURSTS_RANGE[1] >= 8
  && IMPACT_POWER_RANGE[0] < 1 && IMPACT_POWER_RANGE[1] >= 3 && DECAL_CAPACITY_RANGE[1] >= 24);
check('SHADER_SOURCES 깊은 동결 · 11종', Object.isFrozen(SHADER_SOURCES) && Object.keys(SHADER_SOURCES).length === 11);
check('외부 텍스처 0: texture2D/sampler2D 없음', Object.values(SHADER_SOURCES).every((s) => !/texture2D|sampler2D|samplerCube/.test(s)));

const trailFs = SHADER_SOURCES.trailFragment;
check('궤적 FS: 2옥타브 FBM + 루프 없음', /float vfxFbm2\(vec2 p\)\{/.test(trailFs) && !/for\s*\(/.test(trailFs));
check('궤적 FS: 끝단 알파 테이퍼 pow(s, uAlphaPow)', /pow\(s,\s*uAlphaPow\)/.test(trailFs));
check('궤적 FS: 칼끝 엣지 화이트 코어 + uFade', /edgeLine/.test(trailFs) && /uFade/.test(trailFs) && /uCore/.test(trailFs) && /uMid/.test(trailFs) && /uEdge/.test(trailFs));
const coreFs = SHADER_SOURCES.impactCoreFragment;
check('코어 FS: 백청색 코어 + 금빛 방사 광선', /uCore/.test(coreFs) && /uGlow/.test(coreFs) && /uRay/.test(coreFs)
  && /cos\(ang \* 6\.0/.test(coreFs) && /cos\(ang \* 4\.0/.test(coreFs) && /smoothstep\(coreR, 0\.0, r\)/.test(coreFs));
const ringFs = SHADER_SOURCES.impactRingFragment;
check('링 FS: 팽창 충격파 링(이중 링)', /uRing/.test(ringFs) && /uRingHot/.test(ringFs) && /ring = smoothstep/.test(ringFs) && /innerRing/.test(ringFs));
const sparkVs = SHADER_SOURCES.impactSparkVertex;
const sparkFs = SHADER_SOURCES.impactSparkFragment;
check('스파크 VS: 카메라 페이싱 쿼드 선분(px 폭 · 수직 오프셋)', /aTail/.test(sparkVs) && /uResolution/.test(sparkVs) && /perp/.test(sparkVs) && /aMisc\.z \* 2\.0 \/ uResolution/.test(sparkVs));
check('스파크 FS: 백열 머리 → 금빛 → 주황 꼬리 테이퍼', /uHot/.test(sparkFs) && /uMid/.test(sparkFs) && /uTail/.test(sparkFs) && /pow\(max\(0\.0, 1\.0 - vU\), 1\.45\)/.test(sparkFs));
const decalFs = SHADER_SOURCES.decalFragment;
check('데칼 FS: 5종 분기(0~4) 전부 존재', /t < 0\.5/.test(decalFs) && /t < 1\.5/.test(decalFs) && /t < 2\.5/.test(decalFs) && /t < 3\.5/.test(decalFs) && /\} else \{/.test(decalFs));
check('데칼 FS: 각 타입 특징(soot/crack/spokes/bub/holy ring)', /soot/.test(decalFs) && /crack1/.test(decalFs) && /spokes/.test(decalFs)
  && /bubRim/.test(decalFs) && /ring1/.test(decalFs) && /ticks/.test(decalFs));
check('데칼 FS: uFadeStart 페이드아웃', /uFadeStart/.test(decalFs) && /fadeOut = 1\.0 - smoothstep\(uFadeStart, 1\.0, vAge01\)/.test(decalFs));
check('데칼 VS: 수명 진행률 vAge01 = ageSec/aLife · 등장 페이드 0.12초', /float ageSec = uTime - aBirth/.test(SHADER_SOURCES.decalVertex)
  && /vAge01 = ageSec \/ max\(0\.0001, aLife\)/.test(SHADER_SOURCES.decalVertex) && /vFadeIn = smoothstep\(0\.0, 0\.12, ageSec\)/.test(SHADER_SOURCES.decalVertex));
check('비네팅 VS: 클립공간 풀스크린 쿼드', /gl_Position = vec4\(position\.xy, 0\.0, 1\.0\)/.test(SHADER_SOURCES.vignetteVertex));
check('비네팅 FS: 테두리 붉은 비네팅', /uColor/.test(SHADER_SOURCES.vignetteFragment) && /uHot/.test(SHADER_SOURCES.vignetteFragment) && /uIntensity/.test(SHADER_SOURCES.vignetteFragment) && /pow\(edge, 1\.35\)/.test(SHADER_SOURCES.vignetteFragment));

/* ════════════════ 2. 무기 궤적 — createWeaponTrail ════════════════ */
{
  const d = normalizeTrailOptions(undefined);
  check('trail normalize 기본값', d.preset === 'steel' && d.capacity === 24 && d.segments === 28 && d.windowSec === 0.16
    && d.taperPow === 1.7 && d.alphaPow === 1.9 && d.intensity === 1 && d.seed === null);
  const o2 = normalizeTrailOptions({ preset: 'emerald', capacity: 32, segments: 20, windowSec: 0.2, taperPow: 2.0, alphaPow: 2.2, intensity: 1.5, seed: 1234 });
  check('trail normalize 사용자값', o2.preset === 'emerald' && o2.capacity === 32 && o2.segments === 20 && o2.windowSec === 0.2 && o2.seed === 1234);

  // 프리셋 5종 각각 생성 · 색 반영
  for (const pk of TRAIL_PRESET_KEYS) {
    const h = createWeaponTrail(THREE, { preset: pk });
    const p = TRAIL_PRESETS[pk];
    check(`trail[${pk}] mesh/material 구성`, h.group.children.length === 1 && h.mesh.isMesh && h.material.isShaderMaterial
      && h.material.transparent === true && h.material.depthWrite === false && h.material.depthTest === true
      && h.material.blending === THREE.AdditiveBlending && h.material.side === THREE.DoubleSide
      && h.mesh.frustumCulled === false && h.mesh.renderOrder === 992 && h.mesh.visible === false);
    check(`trail[${pk}] 프리셋 색 유니폼`, near(h.uniforms.uCore.value.r, p.core[0], 1e-6) && near(h.uniforms.uMid.value.g, p.mid[1], 1e-6)
      && near(h.uniforms.uEdge.value.b, p.edge[2], 1e-6) && near(h.uniforms.uIntensity.value, p.intensity, 1e-6));
    check(`trail[${pk}] stats`, h.stats.geometries === 1 && h.stats.materials === 1 && h.stats.meshes === 1
      && h.stats.capacity === 24 && h.stats.segments === 28 && h.stats.vertices === 58 && h.stats.triangles === 56);
    check(`trail[${pk}] dispose 멱등`, (() => {
      const gSpy = spyDispose(h.geometry); const mSpy = spyDispose(h.material);
      const r1 = h.dispose(); const r2 = h.dispose();
      return r1 === r2 && r1.disposed === true && r1.geometries === 1 && r1.materials === 1
        && gSpy.count === 1 && mSpy.count === 1 && h.group.children.length === 0 && h.isDisposed() === true;
    })());
    // 사후 호출 무해
    let threw = false;
    try { h.push({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, 1); h.update(1); h.clear(); h.setPreset('flame'); h.setIntensity(2); } catch { threw = true; }
    check(`trail[${pk}] dispose 후 무해`, threw === false && h.push({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, 2) === false && h.update(2) === false && h.setPreset('flame') === false);
  }

  // 지오메트리 UV 정적 규약
  const h = createWeaponTrail(THREE, { preset: 'emerald', capacity: 12, segments: 16, windowSec: 0.2, taperPow: 1.7, alphaPow: 1.9 });
  const uv = h.geometry.attributes.uv.array;
  check('trail uv: u=0..1 (j/segs), v=0 안쪽 / 1 칼끝', near(uv[0], 0) && near(uv[1], 0) && near(uv[2], 0) && near(uv[3], 1)
    && near(uv[(16 * 2) * 2], 1) && near(uv[(16 * 2) * 2 + 1], 0) && near(uv[(16 * 2 + 1) * 2 + 1], 1));
  check('trail index = segments*6', h.geometry.index.count === 16 * 6);

  // push 검증 (fail-closed)
  check('trail push: null/NaN/음수시간 거부', h.push(null, { x: 0, y: 1, z: 0 }, 0.1) === false && h.push({ x: NaN, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, 0.1) === false
    && h.push({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, -1) === false && h.push({ x: 0, y: 0, z: 0 }, { x: 0, y: Infinity, z: 0 }, 0.1) === false);
  check('trail push: 실패 시 샘플 0', h.getSampleCount() === 0);
  check('trail push: 정상 1건', h.push({ x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 0.1) === true && h.getSampleCount() === 1);
  check('trail push: 시간 역행·중복 거부', h.push({ x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 0.1) === false && h.push({ x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 0.05) === false && h.getSampleCount() === 1);

  // 링 버퍼 상한 + 덮어쓰기
  h.clear();
  for (let i = 0; i < 40; i += 1) h.push({ x: Math.cos(i * 0.1), y: Math.sin(i * 0.1), z: 0 }, { x: 0, y: 0, z: 0 }, i * 0.01);
  check('trail 링 버퍼 상한(capacity=12)', h.getSampleCount() === 12 && h.getCapacity() === 12);
  // 윈도우 트림: 마지막 시각 0.39, window 0.2 → t>=0.19 샘플만 유효 (0.19..0.39 → 21개 중 상한 12 → 12개 모두 유효해야; 더 큰 t 로 검사)
  h.update(0.39);
  check('trail update: 윈도우 안 12개 유효', h.getValidSampleCount() === 12 && h.mesh.visible === true && h.getFade() > 0.5);
  h.update(0.62); // newest 0.39, age 0.23 > 0.2 → 전부 만료
  check('trail update: 윈도우 밖 전부 만료 → 숨김', h.getValidSampleCount() === 0 && h.mesh.visible === false && h.getFade() === 0);

  // 2샘플 미만 숨김
  h.clear();
  h.push({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, 1.0);
  check('trail 1샘플 → 숨김', h.update(1.0) === false && h.mesh.visible === false && h.getValidSampleCount() === 1);

  // Catmull-Rom 원호 정확도 + 너비 테이퍼 + 제자리 갱신
  h.clear();
  const N = 16;
  for (let i = 0; i < N; i += 1) {
    const th = -0.85 + (i / (N - 1)) * 1.7;
    h.push({ x: Math.cos(th), y: Math.sin(th), z: 0 }, { x: 0.2 * Math.cos(th), y: 0.2 * Math.sin(th), z: 0 }, i * 0.02);
  }
  const posAttrRef = h.positionAttribute;
  const posArrRef = posAttrRef.array;
  const verBefore = posAttrRef.version;
  const okUpd = h.update((N - 1) * 0.02 + 0.001);
  check('trail update 성공 · visible · fade≈1', okUpd === true && h.mesh.visible === true && h.getFade() > 0.99);
  check('trail 버퍼 제자리 갱신(동일 배열 참조) + version 증가', h.positionAttribute === posAttrRef && h.positionAttribute.array === posArrRef && posAttrRef.version > verBefore);
  check('trail 위치 배열 전부 유한', allFinite(posArrRef));
  // 외측(홀수 정점) = 팁 곡선 반지름 1 원호 근사 · 내측(짝수 정점) = 0.2~1 사이 테이퍼
  let maxRadiusErr = 0;
  let prevGap = -1;
  let gapMonotonic = true;
  let tailGap = 0;
  let headGap = 0;
  for (let j = 0; j <= 16; j += 1) {
    const vi = j * 2;
    const ix = posArrRef[vi * 3]; const iy = posArrRef[vi * 3 + 1]; const iz = posArrRef[vi * 3 + 2];
    const ox = posArrRef[(vi + 1) * 3]; const oy = posArrRef[(vi + 1) * 3 + 1]; const oz = posArrRef[(vi + 1) * 3 + 2];
    const rOut = Math.sqrt(ox * ox + oy * oy + oz * oz);
    maxRadiusErr = Math.max(maxRadiusErr, Math.abs(rOut - 1));
    const gap = Math.sqrt((ox - ix) ** 2 + (oy - iy) ** 2 + (oz - iz) ** 2);
    if (j === 0) tailGap = gap;
    if (j === 16) headGap = gap;
    if (gap + 1e-6 < prevGap) gapMonotonic = false;
    prevGap = gap;
  }
  check('trail Catmull-Rom 팁 원호 정확도(반지름 오차 < 0.01)', maxRadiusErr < 0.01);
  check('trail 꼬리(s=0) 너비 0 으로 수렴', tailGap < 1e-5);
  check('trail 머리(s=1) 너비 = 손잡이~칼끝 거리 0.8', near(headGap, 0.8, 0.01));
  check('trail 너비 테이퍼 단조 증가', gapMonotonic === true);

  // update(t, tip, base) 편의 오버로드
  const h2 = createWeaponTrail(THREE, { preset: 'flame', capacity: 8, segments: 8, windowSec: 0.3 });
  for (let i = 0; i < 10; i += 1) h2.update(i * 0.02, { x: 1, y: 1 + i * 0.01, z: 0 }, { x: 0, y: 1, z: 0 });
  check('trail update(t, tip, base) 샘플링', h2.getSampleCount() === 8 && h2.getValidSampleCount() >= 8 && h2.mesh.visible === true);
  check('trail update(): 무효 시각 거부', h2.update(NaN) === false && h2.update(-1) === false && h2.update('x') === false);

  // setPreset / setIntensity
  check('trail setPreset: 잘못된 이름 거부', h2.setPreset('pink') === false && h2.setPreset(null) === false && h2.getPreset() === 'flame');
  check('trail setPreset: holy 적용', h2.setPreset('holy') === true && h2.getPreset() === 'holy'
    && near(h2.uniforms.uMid.value.r, TRAIL_PRESETS.holy.mid[0], 1e-6) && near(h2.uniforms.uIntensity.value, TRAIL_PRESETS.holy.intensity, 1e-6));
  check('trail setIntensity: 클램프', h2.setIntensity(9) === TRAIL_SET_INTENSITY_RANGE[1] && near(h2.uniforms.uIntensity.value, TRAIL_PRESETS.holy.intensity * TRAIL_SET_INTENSITY_RANGE[1], 1e-5));
  check('trail setIntensity: 음수 → 0 · NaN 무시', h2.setIntensity(-3) === 0 && h2.setIntensity(NaN) === 0 && h2.uniforms.uIntensity.value === 0);

  // zero-alloc: 추적 THREE 로 재생성 후 200회 갱신 중 THREE 생성자 호출 0
  const hT = createWeaponTrail(TrackedTHREE, { preset: 'steel', capacity: 16, segments: 12, windowSec: 0.2 });
  allocCount.n = 0;
  for (let i = 0; i < 200; i += 1) {
    const th = i * 0.05;
    hT.update(i / 60, { x: Math.cos(th), y: Math.sin(th), z: 0.1 }, { x: 0, y: 0, z: 0.1 });
  }
  check('trail zero-alloc: 200회 update 중 THREE 할당 0', allocCount.n === 0);
  check('trail zero-alloc: 핫 함수 소스에 new/배열 복사 없음', ['push', 'update', 'clear'].every((k) => {
    const s = hT[k].toString();
    return !/\bnew\s/.test(s) && !/\.slice\(/.test(s) && !/\.map\(/.test(s) && !/Array\.from/.test(s);
  }));
  hT.dispose();

  // fail-closed 생성 검증
  const before = allocCount.n;
  throwsType(() => createWeaponTrail(null), TypeError, 'trail: null THREE 거부');
  throwsType(() => createWeaponTrail({}), TypeError, 'trail: 불완전 THREE 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, 'x'), TypeError, 'trail: 문자열 opts 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, null), TypeError, 'trail: null opts 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, []), TypeError, 'trail: 배열 opts 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { preset: 'lava' }), RangeError, 'trail: 알 수 없는 preset 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { preset: 3 }), RangeError, 'trail: 비문자열 preset 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { capacity: 3 }), RangeError, 'trail: capacity 하한 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { capacity: 97 }), RangeError, 'trail: capacity 상한 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { capacity: 8.5 }), RangeError, 'trail: capacity 비정수 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { segments: 3 }), RangeError, 'trail: segments 하한 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { segments: 65 }), RangeError, 'trail: segments 상한 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { windowSec: 0.001 }), RangeError, 'trail: windowSec 하한 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { windowSec: NaN }), RangeError, 'trail: windowSec NaN 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { taperPow: 0.1 }), RangeError, 'trail: taperPow 하한 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { alphaPow: 9 }), RangeError, 'trail: alphaPow 상한 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { intensity: 0.1 }), RangeError, 'trail: intensity 하한 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { intensity: Infinity }), RangeError, 'trail: intensity Infinity 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { seed: -1 }), RangeError, 'trail: seed 음수 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { seed: 1.5 }), RangeError, 'trail: seed 소수 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, { cheat: true }), TypeError, 'trail: 알 수 없는 옵션 거부');
  throwsType(() => createWeaponTrail(TrackedTHREE, JSON.parse('{"__proto__":{"preset":"holy"}}')), TypeError, 'trail: __proto__ 오염 옵션 거부');
  check('trail fail-closed: 실패 생성은 자원 누수 0', allocCount.n === before);
  h.dispose(); h2.dispose();
}

/* ════════════════ 3. 격돌 스파크 풀 — createImpactSparkPool ════════════════ */
{
  const d = normalizeImpactOptions(undefined);
  check('impact normalize 기본값', d.palette === 'gold' && d.maxBursts === 8 && d.sparkCount === 14 && d.life === 0.44
    && d.intensity === 1 && d.seed === null && d.sparkCount >= SPARK_COUNT_RANGE[0] && d.sparkCount <= SPARK_COUNT_RANGE[1]);

  const h = createImpactSparkPool(THREE, { palette: 'gold', maxBursts: 4, sparkCount: 14, life: 0.44, seed: 777 });
  check('impact stats/구성', h.stats.maxBursts === 4 && h.stats.sparkCount === 14 && h.stats.maxSparks === 56 && h.stats.draws === 3
    && h.stats.geometries === 3 && h.stats.materials === 3 && h.stats.meshes === 3 && h.group.children.length === 3);
  check('impact 버퍼 정점/인덱스 수', h.geometry.core.attributes.position.count === 4 * 4 && h.geometry.ring.attributes.position.count === 4 * 4
    && h.geometry.sparks.attributes.position.count === 56 * 4 && h.geometry.core.index.count === 4 * 6
    && h.geometry.ring.index.count === 4 * 6 && h.geometry.sparks.index.count === 56 * 6);
  check('impact 머티리얼 3종 Additive/DepthWrite off/DoubleSide', [h.materials.core, h.materials.ring, h.materials.sparks].every((m) => m.isShaderMaterial
    && m.transparent === true && m.depthWrite === false && m.blending === THREE.AdditiveBlending && m.side === THREE.DoubleSide && m.toneMapped === false));
  check('impact 초기 활성 0 · 파라미터 표시 0', h.getActiveCount() === 0 && h.geometry.core.attributes.aParams.array.every((v, i) => (i % 4 !== 3) || v === 0));

  // fire fail-closed
  check('impact fire: 잘못된 입력 거부', h.fire(null) === -1 && h.fire({ x: NaN, y: 0, z: 0 }) === -1 && h.fire({ x: 0, y: 0 }) === -1
    && h.fire({ x: 0, y: 0, z: 0 }, null) === -1 && h.fire({ x: 0, y: 0, z: 0 }, []) === -1
    && h.fire({ x: 0, y: 0, z: 0 }, { power: 0.1 }) === -1 && h.fire({ x: 0, y: 0, z: 0 }, { power: 9 }) === -1
    && h.fire({ x: 0, y: 0, z: 0 }, { normal: { x: 0, y: NaN, z: 0 } }) === -1 && h.fire({ x: 0, y: 0, z: 0 }, { time: -1 }) === -1
    && h.fire({ x: 0, y: 0, z: 0 }, { cheat: 1 }) === -1);

  // 발사 → 진행 → 소멸
  h.update(10.0);
  const slot = h.fire({ x: 0, y: 1.2, z: 0.3 }, { power: 1.4, normal: { x: 0, y: 0, z: 1 }, time: 10.0 });
  check('impact fire: 첫 슬롯 0 반환', slot === 0);
  h.update(10.0);
  check('impact update(발사 시각): 활성 1 · 코어/링 표시', h.getActiveCount() === 1
    && h.geometry.core.attributes.aParams.array[3] === 1 && h.geometry.ring.attributes.aParams.array[3] === 1);
  const cParams = h.geometry.core.attributes.aParams.array;
  const rParams = h.geometry.ring.attributes.aParams.array;
  const coreSize0 = cParams[0];
  const ringSize0 = rParams[0];
  const sHead = h.geometry.sparks.attributes.position.array;
  const sMisc = h.geometry.sparks.attributes.aMisc.array;
  let sparkAlpha0 = 0;
  for (let i = 0; i < 14; i += 1) sparkAlpha0 = Math.max(sparkAlpha0, sMisc[(i * 4) * 4 + 3]);
  check('impact update(발사 직후): 스파크 알파 > 0', sparkAlpha0 > 0.1);
  const headSnap0 = sHead.slice(0, 12);
  h.update(10.05);
  const alpha05 = (() => { let m = 0; for (let i = 0; i < 14; i += 1) m = Math.max(m, sMisc[(i * 4) * 4 + 3]); return m; })();
  const headSnap1 = sHead.slice(0, 12);
  check('impact update: 스파크 머리 이동', !arraysEqual(headSnap0, headSnap1) && alpha05 > 0.1 && allFinite(sHead));
  check('impact 링 팽창(크기 증가)', rParams[0] > ringSize0 && cParams[0] >= coreSize0 && cParams[0] <= 0.62 * 2.0 * 1.5);
  // 스파크 방향: 머리 - 원점(0,1.2,0.3) (중력 보정 후) 이 거리에 비례하고 전부 유한
  let minSpread = Infinity; let maxSpread = 0;
  for (let i = 0; i < 14; i += 1) {
    const vx = sHead[(i * 4) * 3] - 0;
    const vy = sHead[(i * 4) * 3 + 1] - 1.2 + 0.5 * 4.2 * 0.05 * 0.05;
    const vz = sHead[(i * 4) * 3 + 2] - 0.3;
    const len = Math.sqrt(vx * vx + vy * vy + vz * vz);
    minSpread = Math.min(minSpread, len); maxSpread = Math.max(maxSpread, len);
  }
  check('impact 스파크 배열 유한·방사 거리 대칭', allFinite(sHead) && allFinite(h.geometry.sparks.attributes.aTail.array) && allFinite(sMisc)
    && minSpread > 0.05 && maxSpread < 1.2 && maxSpread > minSpread);

  // 풀 상한 + 링 덮어쓰기 (maxBursts=4)
  for (let i = 0; i < 7; i += 1) h.fire({ x: i, y: 1, z: 0 }, { power: 1, time: 10.5 + i * 0.01 });
  const slots = [];
  for (let i = 0; i < 4; i += 1) slots.push(h.fire({ x: 9, y: 1, z: 0 }, { time: 11.0 + i * 0.01 }));
  check('impact 풀 상한: 슬롯 순환 0..maxBursts-1', slots.join(',') === '0,1,2,3');
  h.update(11.05);
  check('impact 활성 수 ≤ maxBursts', h.getActiveCount() <= 4 && h.getActiveCount() === 4);
  // 수명 만료 → 활성 0 · 표시 0
  h.update(11.05 + 0.44 + 0.01);
  let anyVis = false; let anySpark = false;
  for (let i = 3; i < cParams.length; i += 4) if (cParams[i] !== 0) anyVis = true;
  for (let i = 3; i < rParams.length; i += 4) if (rParams[i] !== 0) anyVis = true;
  for (let i = 3; i < sMisc.length; i += 4) if (sMisc[i] !== 0) anySpark = true;
  check('impact 수명 만료 → 활성 0 · 코어/링/스파크 알파 0', h.getActiveCount() === 0 && anyVis === false && anySpark === false);

  // power 스케일: 같은 진행률에서 power 2 가 링 크기 큼
  const hp1 = createImpactSparkPool(THREE, { maxBursts: 1, seed: 5 });
  const hp2 = createImpactSparkPool(THREE, { maxBursts: 1, seed: 5 });
  hp1.update(0); hp1.fire({ x: 0, y: 0, z: 0 }, { power: 1, time: 0 }); hp1.update(0.1);
  hp2.update(0); hp2.fire({ x: 0, y: 0, z: 0 }, { power: 2, time: 0 }); hp2.update(0.1);
  check('impact power 2 → 링/코어 크기 증가', hp2.geometry.ring.attributes.aParams.array[0] > hp1.geometry.ring.attributes.aParams.array[0]
    && hp2.geometry.core.attributes.aParams.array[0] > hp1.geometry.core.attributes.aParams.array[0]);
  hp1.dispose(); hp2.dispose();

  // 법선 방향 편향: normal (1,0,0) → 스파크 x 성분 평균 양수(법선 축 주변 원뿔 분포)
  const hn = createImpactSparkPool(THREE, { maxBursts: 1, seed: 9 });
  hn.update(0); hn.fire({ x: 0, y: 0, z: 0 }, { normal: { x: 1, y: 0, z: 0 }, time: 0 }); hn.update(0.01);
  const nh = hn.geometry.sparks.attributes.position.array;
  let sumAbsX = 0; let sumRad = 0; let minAbsYz = Infinity;
  for (let i = 0; i < 14; i += 1) {
    const vx = nh[(i * 4) * 3]; const vy = nh[(i * 4) * 3 + 1] + 0.5 * 4.2 * 0.01 * 0.01; const vz = nh[(i * 4) * 3 + 2];
    const len = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
    sumAbsX += Math.abs(vx / len);
    sumRad += Math.sqrt(vy * vy + vz * vz) / len;
    minAbsYz = Math.min(minAbsYz, Math.sqrt(vy * vy + vz * vz) / len);
  }
  check('impact normal (1,0,0) → 법선 x축 주변 원뿔 분포(|x| 평균 > 0.2, 수직 성분 > 0.5)', sumAbsX / 14 > 0.2 && sumRad / 14 > 0.55 && minAbsYz > 0.5);
  hn.dispose();

  // setPalette / setIntensity / setViewport
  check('impact setPalette: 잘못된 이름 거부', h.setPalette('pink') === false && h.getPalette() === 'gold');
  check('impact setPalette: frost 적용', h.setPalette('frost') === true && h.getPalette() === 'frost'
    && near(h.uniforms.core.uCore.value.b, IMPACT_PALETTES.frost.core[2], 1e-6) && near(h.uniforms.sparks.uMid.value.b, IMPACT_PALETTES.frost.sparkMid[2], 1e-6));
  check('impact setIntensity: 클램프 + 3머티리얼 반영', h.setIntensity(9) === IMPACT_SET_INTENSITY_RANGE[1]
    && h.uniforms.core.uIntensity.value === IMPACT_SET_INTENSITY_RANGE[1] && h.uniforms.ring.uIntensity.value === IMPACT_SET_INTENSITY_RANGE[1]
    && h.uniforms.sparks.uIntensity.value === IMPACT_SET_INTENSITY_RANGE[1] && h.setIntensity(NaN) === IMPACT_SET_INTENSITY_RANGE[1]);
  check('impact setViewport: 해상도 반영 · 무효 거부', h.setViewport(1280, 720) === true && h.uniforms.sparks.uResolution.value.x === 1280
    && h.uniforms.sparks.uResolution.value.y === 720 && h.setViewport(0, 720) === false && h.setViewport(NaN, 1) === false && h.uniforms.sparks.uResolution.value.x === 1280);

  // 결정론: 같은 시드·같은 발사 → 동일 버퍼
  const da = createImpactSparkPool(THREE, { maxBursts: 2, sparkCount: 12, seed: 4242 });
  const db = createImpactSparkPool(THREE, { maxBursts: 2, sparkCount: 12, seed: 4242 });
  for (const x of [da, db]) { x.update(0); x.fire({ x: 1, y: 2, z: 3 }, { power: 1.3, time: 0 }); x.fire({ x: -1, y: 1, z: 0 }, { power: 0.8, normal: { x: 0, y: 1, z: 0 }, time: 0.05 }); x.update(0.2); }
  check('impact 결정론: 같은 시드 → 동일 버퍼', arraysEqual(da.geometry.core.attributes.aParams.array, db.geometry.core.attributes.aParams.array)
    && arraysEqual(da.geometry.sparks.attributes.position.array, db.geometry.sparks.attributes.position.array)
    && arraysEqual(da.geometry.sparks.attributes.aTail.array, db.geometry.sparks.attributes.aTail.array));
  da.dispose(); db.dispose();

  // clear
  h.update(20); h.fire({ x: 0, y: 0, z: 0 }, { time: 20 }); h.update(20.1);
  h.clear();
  check('impact clear → 활성 0 · 표시 0', h.getActiveCount() === 0 && h.geometry.core.attributes.aParams.array[3] === 0 && h.geometry.sparks.attributes.aMisc.array[3] === 0);

  // zero-alloc
  const hT = createImpactSparkPool(TrackedTHREE, { maxBursts: 4, sparkCount: 16 });
  allocCount.n = 0;
  hT.update(0);
  for (let i = 0; i < 60; i += 1) {
    if (i % 10 === 0) hT.fire({ x: i * 0.1, y: 1, z: 0 }, { power: 1.2, time: i / 60 });
    hT.update(i / 60);
  }
  check('impact zero-alloc: 60회 update/fire 중 THREE 할당 0', allocCount.n === 0);
  check('impact zero-alloc: 핫 함수 소스에 new 없음', ['fire', 'update', 'clear'].every((k) => {
    const s = hT[k].toString();
    return !/\bnew\s/.test(s) && !/\.slice\(/.test(s) && !/\.map\(/.test(s) && !/Array\.from/.test(s);
  }));
  hT.dispose();

  // dispose
  const gSpies = [spyDispose(h.geometry.core), spyDispose(h.geometry.ring), spyDispose(h.geometry.sparks)];
  const mSpies = [spyDispose(h.materials.core), spyDispose(h.materials.ring), spyDispose(h.materials.sparks)];
  const r1 = h.dispose(); const r2 = h.dispose();
  check('impact dispose: 3 geo/3 mat 1회 · 멱등 · group 비움', r1 === r2 && r1.disposed === true && r1.geometries === 3 && r1.materials === 3
    && gSpies.every((s) => s.count === 1) && mSpies.every((s) => s.count === 1) && h.group.children.length === 0 && h.isDisposed() === true);
  let threw = false;
  try { h.fire({ x: 0, y: 0, z: 0 }); h.update(1); h.clear(); h.setPalette('gold'); h.setIntensity(1); h.setViewport(100, 100); } catch { threw = true; }
  check('impact dispose 후 무해', threw === false && h.fire({ x: 0, y: 0, z: 0 }) === -1 && h.update(1) === false && h.setPalette('gold') === false && h.setViewport(100, 100) === false);

  // fail-closed 생성
  const before = allocCount.n;
  throwsType(() => createImpactSparkPool(null), TypeError, 'impact: null THREE 거부');
  throwsType(() => createImpactSparkPool({}), TypeError, 'impact: 불완전 THREE 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, 1), TypeError, 'impact: 비객체 opts 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { palette: 'lava' }), RangeError, 'impact: 알 수 없는 palette 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { maxBursts: 0 }), RangeError, 'impact: maxBursts 하한 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { maxBursts: 25 }), RangeError, 'impact: maxBursts 상한 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { sparkCount: 11 }), RangeError, 'impact: sparkCount 11 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { sparkCount: 17 }), RangeError, 'impact: sparkCount 17 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { sparkCount: 12.5 }), RangeError, 'impact: sparkCount 비정수 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { life: 0.01 }), RangeError, 'impact: life 하한 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { sparkSpeed: 0 }), RangeError, 'impact: sparkSpeed 0 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { drag: 0 }), RangeError, 'impact: drag 0 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { intensity: 0.01 }), RangeError, 'impact: intensity 하한 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { seed: 4294967296 }), RangeError, 'impact: seed 상한 초과 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, { boom: true }), TypeError, 'impact: 알 수 없는 옵션 거부');
  throwsType(() => createImpactSparkPool(TrackedTHREE, JSON.parse('{"__proto__":{"palette":"holy"}}')), TypeError, 'impact: __proto__ 오염 옵션 거부');
  check('impact fail-closed: 실패 생성은 자원 누수 0', allocCount.n === before);
  check('impact sparkCount 12·16 경계 허용', (() => {
    const a = createImpactSparkPool(TrackedTHREE, { sparkCount: 12, maxBursts: 1 });
    const b = createImpactSparkPool(TrackedTHREE, { sparkCount: 16, maxBursts: 1 });
    const ok = a.getSparkCount() === 12 && b.getSparkCount() === 16; a.dispose(); b.dispose(); return ok;
  })());
  check('impact 나머지 팔레트 적용 오류 없음', IMPACT_PALETTE_KEYS.every((pk) => {
    const p = createImpactSparkPool(THREE, { palette: pk, maxBursts: 1 });
    const ok = p.getPalette() === pk; p.dispose(); return ok;
  }));
}

/* ════════════════ 4. 바닥 데칼 풀 — createGroundDecalPool ════════════════ */
{
  const d = normalizeDecalOptions(undefined);
  check('decal normalize 기본값', d.capacity === 24 && d.groundY === 0.02 && d.radius === 0.9 && d.life === 9 && d.strength === 1 && d.fadeStart === 0.62 && d.seed === null);

  const h = createGroundDecalPool(THREE, { capacity: 6, groundY: 0.03, radius: 1.0, life: 8, seed: 333 });
  const mat = h.material;
  check('decal 단일 메시 · 1드로우콜 stats', h.group.children.length === 1 && h.mesh.isMesh && h.stats.draws === 1
    && h.stats.capacity === 6 && h.stats.vertices === 24 && h.stats.triangles === 12);
  check('decal polygonOffset 겹침 방지', mat.polygonOffset === true && mat.polygonOffsetFactor === -4 && mat.polygonOffsetUnits === -4
    && mat.depthWrite === false && mat.depthTest === true && mat.transparent === true && mat.blending === THREE.NormalBlending && mat.side === THREE.DoubleSide);
  check('decal 지오메트리 정점/인덱스', h.geometry.attributes.position.count === 24 && h.geometry.attributes.aType.count === 24
    && h.geometry.index.count === 6 * 6 && h.geometry.attributes.position.array.every((v) => v === 0));
  const uvArr = h.geometry.attributes.uv.array;
  check('decal uv 모서리 4점 (0,0)(0,1)(1,1)(1,0)', near(uvArr[0], 0) && near(uvArr[1], 0) && near(uvArr[2], 0) && near(uvArr[3], 1)
    && near(uvArr[4], 1) && near(uvArr[5], 1) && near(uvArr[6], 1) && near(uvArr[7], 0));

  // spawn fail-closed
  check('decal spawn: 잘못된 입력 거부', h.spawn('lava', { x: 0, z: 0 }) === -1 && h.spawn(null, { x: 0, z: 0 }) === -1
    && h.spawn('crack', null) === -1 && h.spawn('crack', { x: NaN, z: 0 }) === -1 && h.spawn('crack', { x: 0 }) === -1
    && h.spawn('crack', { x: 0, y: NaN, z: 0 }) === -1 && h.spawn('crack', { x: 0, z: 0 }, null) === -1
    && h.spawn('crack', { x: 0, z: 0 }, []) === -1 && h.spawn('crack', { x: 0, z: 0 }, { bogus: 1 }) === -1
    && h.spawn('crack', { x: 0, z: 0 }, { radius: 0.1 }) === -1 && h.spawn('crack', { x: 0, z: 0 }, { life: 0.1 }) === -1
    && h.spawn('crack', { x: 0, z: 0 }, { strength: 5 }) === -1 && h.spawn('crack', { x: 0, z: 0 }, { rotation: NaN }) === -1
    && h.spawn('crack', { x: 0, z: 0 }, { seed: NaN }) === -1 && h.spawn('crack', { x: 0, z: 0 }, { time: -1 }) === -1);
  check('decal: 실패 spawn 후 활성 0', h.getActiveCount(0) === 0);

  // 5종 타입 전부 + 기본값
  h.update(1.0);
  for (let ti = 0; ti < DECAL_TYPES.length; ti += 1) {
    const type = DECAL_TYPES[ti];
    const slot = h.spawn(type, { x: ti * 2, z: 0.5 });
    check(`decal spawn[${type}] 슬롯 ${ti}`, slot === ti);
  }
  const pos = h.geometry.attributes.position.array;
  const typeArr = h.geometry.attributes.aType.array;
  const birthArr = h.geometry.attributes.aBirth.array;
  const lifeArr = h.geometry.attributes.aLife.array;
  const strArr = h.geometry.attributes.aStrength.array;
  const seedArr = h.geometry.attributes.aSeed.array;
  let typesOk = true;
  for (let ti = 0; ti < 5; ti += 1) {
    for (let k = 0; k < 4; k += 1) {
      const vi = ti * 4 + k;
      if (typeArr[vi] !== ti || !near(birthArr[vi], 1.0, 1e-5) || !near(lifeArr[vi], 8, 1e-5) || !near(strArr[vi], 1, 1e-5)) typesOk = false;
    }
    // 모서리 위치: 중심으로부터 XZ 반경 1.0 (±), y = groundY 0.03
    for (let k = 0; k < 4; k += 1) {
      const vi = ti * 4 + k;
      if (!near(pos[vi * 3 + 1], 0.03, 1e-6)) typesOk = false;
    }
  }
  check('decal 5종 타입 인덱스/기본 수명·강도·지면높이', typesOk === true);
  check('decal: 유효 샘플 seed 채워짐 · 전부 유한', allFinite(seedArr) && allFinite(pos) && seedArr.slice(0, 20).some((v) => v !== 0));
  check('decal 활성 수(t=1.0)=5', h.getActiveCount(1.0) === 5 && h.getActiveCount(1.0 - 0.001) === 0);

  // 명시적 옵션(회전 0 · 반지름 2 · y 0.5 · life 20 · strength 0.5 · seed 7) — 6번째 슬롯(인덱스 5)
  h.update(2.0);
  const s5 = h.spawn('holy', { x: 10, y: 0.5, z: -2 }, { radius: 2, rotation: 0, life: 20, strength: 0.5, seed: 7, time: 2.0 });
  check('decal 6번째 spawn → 슬롯 5', s5 === 5);
  const p5 = h.geometry.attributes.position.array;
  const o5 = 5 * 4;
  // 회전 0: corner (-1,-1)→(x-2, y, z-2), (-1,1)→(x-2, z+2), (1,1)→(x+2, z+2), (1,-1)→(x+2, z-2)
  check('decal 반지름/회전 0 모서리 좌표', near(p5[o5 * 3], 8) && near(p5[o5 * 3 + 1], 0.5) && near(p5[o5 * 3 + 2], -4)
    && near(p5[(o5 + 1) * 3], 8) && near(p5[(o5 + 1) * 3 + 2], 0) && near(p5[(o5 + 2) * 3], 12)
    && near(p5[(o5 + 2) * 3 + 2], 0) && near(p5[(o5 + 3) * 3], 12) && near(p5[(o5 + 3) * 3 + 2], -4));
  check('decal 명시 seed/strength/life 반영', near(h.geometry.attributes.aSeed.array[o5], 7) && near(strArr[o5], 0.5) && near(lifeArr[o5], 20)
    && typeArr[o5] === DECAL_TYPE_INDEX.holy);
  // 다음 spawn 은 슬롯 0 으로 순환(덮어쓰기) · 회전 π/2: (-1,-1) → x=-1, z=+1
  const s6 = h.spawn('frost', { x: 0, z: 0 }, { radius: 1, rotation: Math.PI / 2, time: 2.0 });
  check('decal 슬롯 순환(7번째 → 0 덮어쓰기)', s6 === 0);
  check('decal 회전 π/2 모서리 회전', near(p5[0 * 3], -1, 1e-5) && near(p5[0 * 3 + 2], 1, 1e-5)
    && near(p5[1 * 3], 1, 1e-5) && near(p5[1 * 3 + 2], 1, 1e-5));

  // 링 버퍼 상한: capacity+여러 번 spawn → 활성 <= capacity · 커서 순환
  for (let i = 0; i < 20; i += 1) h.spawn('scorch', { x: i, z: i }, { time: 3.0 });
  check('decal 풀 상한: 활성 ≤ capacity', h.getActiveCount(3.0) <= 6 && h.getCursor() >= 0 && h.getCursor() < 6);

  // update uTime · 무효 무시
  check('decal update: uTime 반영', h.update(4.5) === true && h.uniforms.uTime.value === 4.5);
  check('decal update: 무효 인자 무시', h.update(NaN) === false && h.update(-1) === false && h.uniforms.uTime.value === 4.5);

  // 수명 만료 → 활성 0 (t=3.0 + life 8 = 11 초과)
  h.update(12.0);
  check('decal 수명 만료 → 활성 0', h.getActiveCount(12.0) === 0);
  // fadeStart 유니폼
  check('decal uFadeStart 기본 0.62', h.uniforms.uFadeStart.value === 0.62);

  // clear
  h.update(20.0); h.spawn('poison', { x: 0, z: 0 }, { time: 20.0 });
  check('decal spawn 후 활성 1', h.getActiveCount(20.5) === 1);
  h.clear();
  check('decal clear → 활성 0 · 강도 0', h.getActiveCount(20.5) === 0 && h.geometry.attributes.aStrength.array[0] === 0);

  // 결정론: 같은 시드 → 같은 회전·seed
  const da = createGroundDecalPool(THREE, { capacity: 2, seed: 99 });
  const db = createGroundDecalPool(THREE, { capacity: 2, seed: 99 });
  for (const x of [da, db]) { x.update(0); x.spawn('crack', { x: 1, z: 2 }, { radius: 1.5, time: 0 }); }
  check('decal 결정론: 같은 시드 → 동일 좌표/시드', arraysEqual(da.geometry.attributes.position.array, db.geometry.attributes.position.array)
    && arraysEqual(da.geometry.attributes.aSeed.array, db.geometry.attributes.aSeed.array));
  da.dispose(); db.dispose();

  // zero-alloc
  const hT = createGroundDecalPool(TrackedTHREE, { capacity: 8 });
  allocCount.n = 0;
  hT.update(0);
  for (let i = 0; i < 80; i += 1) {
    if (i % 4 === 0) hT.spawn(DECAL_TYPES[i % 5], { x: i * 0.1, z: 0 }, { time: i / 60 });
    hT.update(i / 60);
  }
  check('decal zero-alloc: 80회 update/spawn 중 THREE 할당 0', allocCount.n === 0);
  check('decal zero-alloc: 핫 함수 소스에 new 없음', ['spawn', 'update', 'clear'].every((k) => {
    const s = hT[k].toString();
    return !/\bnew\s/.test(s) && !/\.slice\(/.test(s) && !/\.map\(/.test(s) && !/Array\.from/.test(s);
  }));
  hT.dispose();

  // dispose
  const gSpy = spyDispose(h.geometry); const mSpy = spyDispose(h.material);
  const r1 = h.dispose(); const r2 = h.dispose();
  check('decal dispose: 1 geo/1 mat 1회 · 멱등 · group 비움', r1 === r2 && r1.disposed === true && r1.geometries === 1 && r1.materials === 1
    && gSpy.count === 1 && mSpy.count === 1 && h.group.children.length === 0 && h.isDisposed() === true);
  let threw = false;
  try { h.spawn('crack', { x: 0, z: 0 }); h.update(1); h.clear(); } catch { threw = true; }
  check('decal dispose 후 무해', threw === false && h.spawn('crack', { x: 0, z: 0 }) === -1 && h.update(1) === false && h.getActiveCount(1) === 0);

  // fail-closed 생성
  const before = allocCount.n;
  throwsType(() => createGroundDecalPool(null), TypeError, 'decal: null THREE 거부');
  throwsType(() => createGroundDecalPool({}), TypeError, 'decal: 불완전 THREE 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, 7), TypeError, 'decal: 비객체 opts 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { capacity: 0 }), RangeError, 'decal: capacity 0 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { capacity: 97 }), RangeError, 'decal: capacity 상한 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { radius: 0.1 }), RangeError, 'decal: radius 하한 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { radius: 9 }), RangeError, 'decal: radius 상한 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { life: 0.1 }), RangeError, 'decal: life 하한 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { strength: 2 }), RangeError, 'decal: strength 상한 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { fadeStart: 0.01 }), RangeError, 'decal: fadeStart 하한 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { fadeStart: 0.99 }), RangeError, 'decal: fadeStart 상한 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { groundY: NaN }), RangeError, 'decal: groundY NaN 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { seed: -5 }), RangeError, 'decal: seed 음수 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, { decal: 1 }), TypeError, 'decal: 알 수 없는 옵션 거부');
  throwsType(() => createGroundDecalPool(TrackedTHREE, JSON.parse('{"__proto__":{"capacity":2}}')), TypeError, 'decal: __proto__ 오염 옵션 거부');
  check('decal fail-closed: 실패 생성은 자원 누수 0', allocCount.n === before);
}

/* ════════════════ 5. 카메라 리그 FX — createCameraRigFX ════════════════ */
{
  const d = normalizeCameraFxOptions(undefined);
  check('rig normalize 기본값', d.traumaDecay === 1.6 && d.maxOffsetX === 0.085 && d.maxOffsetY === 0.06 && d.maxRoll === 0.014
    && d.maxVignette === 1 && d.intensity === 1 && d.seed === null);

  const rig = createCameraRigFX({ seed: 4711 });
  check('rig 초기 상태', rig.getTrauma() === 0 && rig.getVignette() === 0 && rig.getTime() === 0 && rig.isDisposed() === false);
  check('rig 초기 shake 0', (() => { const s = rig.getShake(); return s.x === 0 && s.y === 0 && s.roll === 0; })());

  // addTrauma 검증·클램프
  check('rig addTrauma: 무효 무시', rig.addTrauma(NaN) === 0 && rig.addTrauma(-1) === 0 && rig.addTrauma('x') === 0 && rig.addTrauma(Infinity) === 0);
  check('rig addTrauma: 가산·클램프 1', rig.addTrauma(0.4) === 0.4 && rig.addTrauma(0.9) === 1 && rig.addTrauma(0.5) === 1);

  // 감쇠: 선형 1.6/s
  const rigD = createCameraRigFX({ traumaDecay: 2.0 });
  rigD.addTrauma(1.0);
  rigD.update(0.25);
  check('rig 감쇠: 0.25s 후 trauma 0.5', near(rigD.getTrauma(), 0.5, 1e-9));
  rigD.update(NaN); rigD.update(-1); rigD.update('x');
  check('rig update: 무효 dt 무시', near(rigD.getTrauma(), 0.5, 1e-9) && near(rigD.getTime(), 0.25, 1e-9));
  rigD.update(0.25);
  check('rig 감쇠: 0.5s 후 trauma 0', rigD.getTrauma() === 0);
  rigD.update(5);
  const zs = rigD.getShake();
  check('rig trauma 0 → shake 정확히 0', zs.x === 0 && zs.y === 0 && zs.roll === 0);

  // shake 경계 + 제곱 진폭(트라우마 1 vs 0.5 = 4배 — 같은 시각 t=0 에서 비교)
  const A = createCameraRigFX({ seed: 88 });
  const B = createCameraRigFX({ seed: 88 });
  A.addTrauma(1.0); B.addTrauma(0.5);
  let ratioOk = true;
  const sA0 = A.getShake({}); const sB0 = B.getShake({});
  for (const k of ['x', 'y', 'roll']) if (Math.abs(sA0[k]) > 1e-6 && !near(sB0[k] / sA0[k], 0.25, 1e-6)) ratioOk = false;
  check('rig 진폭 = trauma² (0.5 → 0.25배)', ratioOk === true && (Math.abs(sA0.x) > 1e-6 || Math.abs(sA0.y) > 1e-6));
  let maxX = 0; let maxY = 0; let maxRoll = 0;
  for (let i = 0; i < 30; i += 1) {
    A.update(1 / 60);
    const sa = A.getShake({});
    maxX = Math.max(maxX, Math.abs(sa.x)); maxY = Math.max(maxY, Math.abs(sa.y)); maxRoll = Math.max(maxRoll, Math.abs(sa.roll));
  }
  check('rig shake 경계(x≤0.085, y≤0.06, roll≤0.014)', maxX <= 0.085 + 1e-9 && maxY <= 0.06 + 1e-9 && maxRoll <= 0.014 + 1e-9 && maxX > 0.002 && maxY > 0.001);
  check('rig shake 시간에 따라 변화(노이즈)', (() => { const s1 = A.getShake({}); A.update(1 / 60); const s2 = A.getShake({}); return s1.x !== s2.x || s1.y !== s2.y || s1.roll !== s2.roll; })());

  // getShake(out) · sample(out) 제자리 기록
  const out = { x: 99, y: 99, roll: 99, vignette: 99 };
  const ret = A.getShake(out);
  check('rig getShake(out) 동일 객체 반환·기록', ret === out && out.x !== 0 && Number.isFinite(out.roll));
  rig.setVignette(0.3); rig.pulseVignette(0.4);
  const ret2 = rig.sample(out);
  check('rig sample(out) shake + vignette', ret2 === out && near(out.vignette, 0.7, 1e-9) && out.vignette <= 1);

  // 비네팅: base + pulse · 펄스 감쇠 2.8/s · 클램프
  const rigV = createCameraRigFX({ vignetteDecay: 2.0, maxVignette: 0.9 });
  check('rig setVignette 클램프', rigV.setVignette(0.4) === 0.4 && rigV.setVignette(2) === 1 && rigV.setVignette(-1) === 0 && rigV.setVignette(NaN) === 0);
  rigV.setVignette(0.3);
  check('rig pulseVignette 가산·클램프', rigV.pulseVignette(0.5) === 0.5 && rigV.pulseVignette(0.9) === 1 && rigV.pulseVignette(-2) === 1 && rigV.pulseVignette(NaN) === 1);
  check('rig getVignette = min(maxVignette, base+pulse)', near(rigV.getVignette(), 0.9, 1e-9));
  rigV.update(0.25);
  check('rig 비네팅 펄스 감쇠(2/s × 0.25s)', near(rigV.getPulse(), 0.5, 1e-9) && near(rigV.getVignette(), 0.8, 1e-9));
  rigV.update(0.25);
  check('rig 비네팅 펄스 소멸 → base 유지', rigV.getPulse() === 0 && near(rigV.getVignette(), 0.3, 1e-9));

  // intensity 배율 · reset
  rigV.addTrauma(1); rigV.setIntensity(2); rigV.update(0.0);
  const sI2 = rigV.getShake({});
  rigV.setIntensity(1); const sI1 = rigV.getShake({});
  check('rig setIntensity 2배 → shake 2배 · 클램프', near(sI2.x, sI1.x * 2, 1e-9) && sI1.x !== 0 && rigV.setIntensity(-1) === 0 && rigV.setIntensity(99) === 4 && rigV.setIntensity(NaN) === 4);
  rigV.reset();
  check('rig reset', rigV.getTrauma() === 0 && rigV.getVignette() === 0 && rigV.getPulse() === 0 && rigV.getTime() === 0);

  // 결정론
  const D1 = createCameraRigFX({ seed: 321 });
  const D2 = createCameraRigFX({ seed: 321 });
  for (const r of [D1, D2]) { r.addTrauma(0.8); r.pulseVignette(0.3); for (let i = 0; i < 20; i += 1) r.update(1 / 60); }
  const s1 = D1.getShake(); const s2 = D2.getShake();
  check('rig 결정론: 같은 시드 → 동일 출력', s1.x === s2.x && s1.y === s2.y && s1.roll === s2.roll && D1.getVignette() === D2.getVignette());

  // dispose
  rig.addTrauma(0.5);
  const dr1 = rig.dispose(); const dr2 = rig.dispose();
  check('rig dispose: 멱등 · 보고', dr1 === dr2 && dr1.disposed === true && dr1.geometries === 0 && dr1.materials === 0 && rig.isDisposed() === true && rig.getTrauma() === 0);
  let threw = false;
  try { rig.addTrauma(1); rig.setVignette(0.5); rig.pulseVignette(0.5); rig.update(1); rig.getShake(); rig.getVignette(); rig.sample(); rig.setIntensity(2); rig.reset(); } catch { threw = true; }
  check('rig dispose 후 무해', threw === false && rig.update(1) === false && rig.getVignette() === 0 && rig.addTrauma(0.5) === 0);

  // fail-closed 생성
  throwsType(() => createCameraRigFX('x'), TypeError, 'rig: 문자열 opts 거부');
  throwsType(() => createCameraRigFX(null), TypeError, 'rig: null opts 거부');
  throwsType(() => createCameraRigFX([]), TypeError, 'rig: 배열 opts 거부');
  throwsType(() => createCameraRigFX({ traumaDecay: 0 }), RangeError, 'rig: traumaDecay 0 거부');
  throwsType(() => createCameraRigFX({ maxOffsetX: 2 }), RangeError, 'rig: maxOffsetX 상한 거부');
  throwsType(() => createCameraRigFX({ maxRoll: -1 }), RangeError, 'rig: maxRoll 음수 거부');
  throwsType(() => createCameraRigFX({ freqX: 0.1 }), RangeError, 'rig: freqX 하한 거부');
  throwsType(() => createCameraRigFX({ maxVignette: 2 }), RangeError, 'rig: maxVignette 상한 거부');
  throwsType(() => createCameraRigFX({ vignetteDecay: NaN }), RangeError, 'rig: vignetteDecay NaN 거부');
  throwsType(() => createCameraRigFX({ shake: true }), TypeError, 'rig: 알 수 없는 옵션 거부');
  throwsType(() => createCameraRigFX(JSON.parse('{"__proto__":{"intensity":2}}')), TypeError, 'rig: __proto__ 오염 옵션 거부');
}

/* ════════════════ 6. 비네팅 오버레이 — createVignetteOverlay ════════════════ */
{
  const d = normalizeVignetteOptions(undefined);
  check('vignette normalize 기본값', d.maxAlpha === 0.9 && d.inner === 0.48 && d.outer === 1.08 && d.seed === null
    && d.color.length === 3 && d.hot.length === 3 && d.color[0] > d.color[1]);

  const v = createVignetteOverlay(THREE, {});
  check('vignette 구성: 클립공간 쿼드 · depthTest off · 투명', v.mesh.isMesh && v.geometry.type === 'PlaneGeometry'
    && v.material.depthTest === false && v.material.depthWrite === false && v.material.transparent === true
    && v.material.blending === THREE.NormalBlending && v.mesh.frustumCulled === false && v.mesh.visible === false
    && v.mesh.renderOrder === 9999 && v.stats.geometries === 1 && v.stats.materials === 1);
  check('vignette setIntensity: 클램프·표시', v.setIntensity(0.5) === 0.5 && near(v.uniforms.uIntensity.value, 0.5) && v.mesh.visible === true
    && v.setIntensity(3) === 1 && v.setIntensity(-1) === 0 && v.mesh.visible === false && v.setIntensity(NaN) === 0);
  const rig = createCameraRigFX({});
  rig.setVignette(0.42);
  check('vignette update(rig) → rig.getVignette 반영', v.update(rig) === 0.42 && near(v.uniforms.uIntensity.value, 0.42) && v.mesh.visible === true);
  check('vignette update(number) · 무효 무시', v.update(0.7) === 0.7 && v.update(null) === 0.7 && v.update(NaN) === 0.7 && v.update('x') === 0.7);

  // zero-alloc update
  const vT = createVignetteOverlay(TrackedTHREE, {});
  allocCount.n = 0;
  for (let i = 0; i < 50; i += 1) { vT.update(i / 100); vT.setIntensity(i / 100); }
  check('vignette zero-alloc: update/setIntensity 중 THREE 할당 0', allocCount.n === 0);
  vT.dispose();

  // dispose
  const gSpy = spyDispose(v.geometry); const mSpy = spyDispose(v.material);
  const r1 = v.dispose(); const r2 = v.dispose();
  check('vignette dispose: 1 geo/1 mat 1회 · 멱등', r1 === r2 && r1.disposed === true && r1.geometries === 1 && r1.materials === 1
    && gSpy.count === 1 && mSpy.count === 1 && v.isDisposed() === true && v.mesh.visible === false);
  let threw = false;
  try { v.update(0.5); v.setIntensity(0.5); v.dispose(); } catch { threw = true; }
  check('vignette dispose 후 무해', threw === false && v.update(0.9) === 0.7 && v.setIntensity(0.9) === 0.7 && v.isDisposed() === true);

  // fail-closed 생성
  const before = allocCount.n;
  throwsType(() => createVignetteOverlay(null), TypeError, 'vignette: null THREE 거부');
  throwsType(() => createVignetteOverlay({}), TypeError, 'vignette: 불완전 THREE 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, 1), TypeError, 'vignette: 비객체 opts 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, { color: [1, 0] }), RangeError, 'vignette: color 길이 2 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, { color: [2, 0, 0] }), RangeError, 'vignette: color 성분 > 1 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, { color: 'red' }), RangeError, 'vignette: color 문자열 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, { maxAlpha: 1.5 }), RangeError, 'vignette: maxAlpha 상한 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, { inner: 0.9, outer: 0.5 }), RangeError, 'vignette: outer ≤ inner 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, { inner: -0.1 }), RangeError, 'vignette: inner 음수 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, { seed: 1.2 }), RangeError, 'vignette: seed 소수 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, { bloom: 1 }), TypeError, 'vignette: 알 수 없는 옵션 거부');
  throwsType(() => createVignetteOverlay(TrackedTHREE, JSON.parse('{"__proto__":{"maxAlpha":0.1}}')), TypeError, 'vignette: __proto__ 오염 옵션 거부');
  check('vignette fail-closed: 실패 생성은 자원 누수 0', allocCount.n === before);
  rig.dispose();
}

/* ════════════════ ⑧. DOT 리뷰 반영 회귀 — 시간 역행 방지 · dispose 예외 격리 ════════════════ */
{
  // ① 마지막 유효 업데이트 시각(lastUpdateTime) · 시간 역행 시 만료된 궤적 재활성 금지
  const h = createWeaponTrail(THREE, { preset: 'emerald', capacity: 12, segments: 12, windowSec: 0.16 });
  h.push({ x: 1, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, 0);
  h.push({ x: 1, y: 1.1, z: 0 }, { x: 0, y: 0, z: 0 }, 0.05);
  h.update(1);
  check('회귀 궤적: update(1) 만료 → 숨김 · valid 0 · lastUpdateTime 1', h.getValidSampleCount() === 0 && h.mesh.visible === false && h.getFade() === 0 && h.getLastUpdateTime() === 1);
  const rev = h.update(0.05);
  check('회귀 궤적: 시간 역행 update(0.05) 거부 — 재활성 없음', rev === false && h.mesh.visible === false && h.getValidSampleCount() === 0 && h.getFade() === 0 && h.uniforms.uTime.value === 1 && h.getLastUpdateTime() === 1);
  check('회귀 궤적: 역행 시 update(t, tip, base) 오버로드도 거부', h.update(0.05, { x: 1, y: 2, z: 0 }, { x: 0, y: 0, z: 0 }) === false && h.getSampleCount() === 2);
  h.clear();
  check('회귀 궤적: 명시적 clear() 에서만 기준 초기화', h.getLastUpdateTime() === -Infinity && h.getSampleCount() === 0);
  h.push({ x: 1, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, 0);
  h.push({ x: 1, y: 1.1, z: 0 }, { x: 0, y: 0, z: 0 }, 0.05);
  check('회귀 궤적: clear 후 낮은 시각부터 재기록·표시', h.update(0.05) === true && h.mesh.visible === true && h.getValidSampleCount() === 2 && h.getLastUpdateTime() === 0.05);
  check('회귀 궤적: 같은 시각 update 는 허용', h.update(0.05) === true && h.getLastUpdateTime() === 0.05);
  h.dispose();
}
{
  // ② 실제 THREE r147 — material dispose 리스너 예외에도 지오메트리·그룹 정리 · 보고서 보존
  const h = createWeaponTrail(THREE, { preset: 'flame', capacity: 8, segments: 8 });
  const scene = new THREE.Scene(); scene.add(h.group);
  let geoDisposed = 0;
  h.geometry.addEventListener('dispose', () => { geoDisposed += 1; });
  h.material.addEventListener('dispose', () => { throw new Error('material dispose listener boom'); });
  const rep = h.dispose();
  check('회귀 dispose(궤적): material 리스너 예외에도 geometry 해제 · 그룹 비움 · 부모 분리', geoDisposed === 1 && rep.geometries === 1 && rep.errors >= 1 && h.group.children.length === 0 && h.group.parent === null && scene.children.length === 0 && h.isDisposed());
  check('회귀 dispose(궤적): 동일 동결 보고서 · 재호출 멱등', Object.isFrozen(rep) && h.dispose() === rep && geoDisposed === 1);
}
{
  // ② 실제 THREE r147 — 스파크 풀: 코어 재질 예외에도 나머지 재질·3지오메트리·그룹 정리
  const h = createImpactSparkPool(THREE, {})
  const scene = new THREE.Scene(); scene.add(h.group);
  let geoDisposed = 0;
  for (const gk of ['core', 'ring', 'sparks']) h.geometry[gk].addEventListener('dispose', () => { geoDisposed += 1; });
  h.materials.core.addEventListener('dispose', () => { throw new Error('core material dispose boom'); });
  const rep = h.dispose();
  check('회귀 dispose(스파크): 재질 1건 예외에도 3지오메트리 해제 · 나머지 재질 정리', geoDisposed === 3 && rep.geometries === 3 && rep.materials === 2 && rep.errors >= 1);
  check('회귀 dispose(스파크): 그룹 비움 · 부모 분리 · 동일 보고서', h.group.children.length === 0 && h.group.parent === null && scene.children.length === 0 && h.dispose() === rep && Object.isFrozen(rep));
}
{
  // ② 실제 THREE r147 — 데칼 풀 · 비네팅 오버레이: 재질 예외에도 지오메트리 해제
  const d = createGroundDecalPool(THREE, {});
  const scene = new THREE.Scene(); scene.add(d.group);
  let dGeoDisposed = 0;
  d.geometry.addEventListener('dispose', () => { dGeoDisposed += 1; });
  d.material.addEventListener('dispose', () => { throw new Error('decal material dispose boom'); });
  const dRep = d.dispose();
  check('회귀 dispose(데칼): 재질 예외에도 geometry 해제 · 그룹 비움 · 부모 분리', dGeoDisposed === 1 && dRep.geometries === 1 && dRep.errors >= 1 && d.group.children.length === 0 && d.group.parent === null && scene.children.length === 0 && d.dispose() === dRep && Object.isFrozen(dRep));
  const v = createVignetteOverlay(THREE, {});
  let vGeoDisposed = 0;
  v.geometry.addEventListener('dispose', () => { vGeoDisposed += 1; });
  v.material.addEventListener('dispose', () => { throw new Error('vignette material dispose boom'); });
  const vRep = v.dispose();
  check('회귀 dispose(비네팅): 재질 예외에도 geometry 해제 · 동일 보고서', vGeoDisposed === 1 && vRep.geometries === 1 && vRep.materials === 0 && vRep.errors >= 1 && v.dispose() === vRep && Object.isFrozen(vRep));
}

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
