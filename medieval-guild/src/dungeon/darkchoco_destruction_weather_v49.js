// darkchoco_destruction_weather_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 3탄 「보스전 파괴형 오브젝트·빗물 리플·번개 섬광·투사체 스윕」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1탄·2탄 파일 무수정 · THREE 를 인자로 주입받는
// (import 는 v4.7 날씨 프리셋 상수 기준표 하나만) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(전부 GLSL 절차) · Math.random 없음 · DOM 없음 · 결정론(시드 xorshift + 정수 해시).
//
//  ■ ① DestructiblePropsV49 — createDestructibleProps(THREE, opts) — 보스전 파괴형 오브젝트/파편 물리
//    · 아즈고라스 보스 아레나 기둥·나무 상자·점토 항아리·나무 통 4종(온전 오브젝트는 종류별 InstancedMesh, 종류당 1드로우콜).
//    · 공격(damage · areaHit) 또는 보스 돌진(sweepHit — 경로 캡슐 판정)으로 hp 가 0 이 되면 부서지며,
//      종류별 5~10개 3D 파편(단일 InstancedMesh 1드로우콜 · 용량 고정 풀)이 튀어 나와
//      탄도(초기 속도 = 방사형 + 피격 방향·파워 + 상향 버스트) · 중력 · 선형/각 감쇠 · 바닥 바운스(반발 계수 · 마찰 · 회전)로
//      물리 운동한 뒤, sinkDelay 후 서서히 바닥으로 가라앉아(sinkSpeed · sinkDepth · 끝에서 축소) 풀로 반환된다.
//    · 지면 표고: 숫자 groundY 또는 groundFn(x,z) → 높이 함수(비유한 반환 시 groundY 폴백).
//    · 옵션 fail-closed · 런타임 입력 무시/클램프(예외 없음) · 결정론 시드 xorshift · update(dt) 제로 할당(스크래치 재사용).
//    · 옵션: parent · capacity · propCapacity · seed · gravity · restitution · bounceStop · friction · linearDamping · angularDamping ·
//            sinkDelay · sinkSpeed · sinkDepth · fragmentLife · groundY · groundFn.
//    · API: addProp(spec) · removeProp(id) · getProp(id) · props() · damage(id, amount, opts) · breakProp(id, opts) ·
//           areaHit(x, z, radius, opts) · sweepHit(ax, az, bx, bz, radius, opts) · update(dt) · reset() · stats() · getState() · dispose(멱등).
//
//  ■ ② RainRipplesLightningV49 — createRainRipplesLightning(THREE, opts) — 비 오는 날 빗물 리플 & 폭풍 번개 섬광
//    · 지면/물 웅덩이 표면 1드로우콜 절차 GLSL(PlaneGeometry 1 + ShaderMaterial · NormalBlending · depthWrite:false · polygonOffset):
//      셀 해시로 임의 위치·시각에 스폰되는 2층(셀 크기 1.0x · 0.62x) × 3×3 이웃 셀 원형 파동 — 바깥/안쪽 2겹 링 + 중심 스플래시가
//      퍼지며 사라진다. 저주파 FBM 물웅덩이 마스크(어두운 젖은 지면 + 웅덩이 반사광, 웅덩이 안에서 파동이 더 진하고 큼).
//    · 날씨 프리셋 기준표는 v4.7 WEATHER_PRESETS 5종(clear · mist · rain · storm · snow)을 그대로 공유 —
//      rippleOpacity · rippleRate · rippleSize · rippleColor · wetness · puddle · audio.thunder(thunder>0 이면 번개 활성)를
//      setWeather(key, fadeSec) 로 smoothstep 크로스페이드(0이면 즉시 · 최대 30초 · 알 수 없는 key/음수 fade 는 false fail-closed).
//    · 번개 섬광: 폭풍(thunder>0)일 때만 간헐 번개 — 자체 스카이돔(SphereGeometry BackSide · 1드로우콜 절차 GLSL — 구름 결 ·
//      시선 방위각 기준 지그재그 번개 줄기 + 가지 + 지평선 글로우)과 주입된 DirectionalLight 의 순간 섬광이
//      **2단 펄스**(본섬광 → 짧은 재섬광, sampleLightningFlash)로 번쩍인다. onStrike(payload) 콜백으로 천둥 음향 동기 가능.
//      수동 strike(opts) 도 지원. dispose 시 DirectionalLight.intensity 원복.
//    · 옵션 fail-closed: parent · preset · width · depth · centerX · centerZ · groundY · seed · intensity · puddleStrength · cellSize ·
//      rippleSpeed · directionalLight · sky · skyRadius · skyCenterY · baseSkyColor · flashColor · boltColor · rippleColor ·
//      lightningMin · lightningMax · firstStrike · lightBoost · onStrike.
//    · API: update(dt) · setWeather(key, fadeSec) · getWeather() · strike(opts) · getFlash() · setIntensity(v) · setVisible(b) ·
//           stats() · getState() · dispose(멱등).
//
//  ■ ③ SweptProjectileV49 — sweepPointCapsule(...) + createSweptProjectileSystem(THREE, opts) — 고속 투사체/스킬 히트박스 스윕
//    · sweepPointCapsule(p0, p1, a, b, radius, out): 점의 프레임 이동 선분 p0→p1 과 캡슐(축 a→b · 반지름 radius)의
//      **최초 충돌 t∈[0,1]** 해석해(내부 구간 s(t) 이차식 + 양 끝점 구체 후보의 최소 유효 t). out 객체 재사용 Zero-alloc.
//      프레임 드랍으로 투사체가 한 프레임에 수 m 를 이동해도 적을 뚫고 지나가는 터널링이 없다.
//    · createSweptProjectileSystem: 캡슐 타깃 풀(addCapsule · updateCapsule · removeCapsule · clearCapsules · 최대 128),
//      투사체 풀(spawn — 최대 512 · 용량 기본 96), update(dt, onHit) 가 이동 구간을 스윕해 최초 타깃에서 히트,
//      pierce 지원(맞은 타깃 비트마스크 제외 후 잔여 구간 재스윕) · 히트 이벤트 객체 재사용(Zero-alloc) · 중력 옵션.
//    · 풀링된 투사체 트레일: 모든 투사체 궤적을 **리본 메시 1개(1드로우콜)** 로 그린다(BufferGeometry 동적 속성 ·
//      뷰 빌보드 정점 셰이더 · hottest 코어 + 가장자리 페이드 · 꼬리로 갈수록 가늘고 옅어짐 · Additive · trailLife 후 소멸).
//    · 옵션 fail-closed: parent · capacity · targetCapacity · trailCapacity · trailSegments · trailWidth · trailLife · trailColor ·
//      seed · gravity · maxDt.  투사체 spawn 옵션: x · y · z · vx · vy · vz · radius · life · damage · pierce · owner · tag ·
//      gravity · trail · trailColor · trailWidth.
//    · API: addCapsule · updateCapsule · removeCapsule · clearCapsules · capsuleCount · getCapsule · spawn · update(dt, onHit) ·
//           getProjectile(i) · clear(opts) · stats() · getState() · dispose(멱등).
//
//  · 검증: qa/test_darkchoco_v49_part3.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part3_preview.html + qa/smoke_darkchoco_v49_part3.py (Playwright WebGL2 1920×1080 실렌더 시트)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import { WEATHER_PRESETS as W47_WEATHER_PRESETS } from './darkchoco_weather_v47.js';

export const MODULE_ID = 'darkchoco_destruction_weather_v49';
export const MODULE_VERSION = '49.0.0';

const TAU = Math.PI * 2;
const PI = Math.PI;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* ════════════════════════════════════════════════════════════════════════
   공용 유틸 — 색 · 검증 · 시드 난수 · 레지스트리
   ════════════════════════════════════════════════════════════════════════ */
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}
function mixLinear(a, b, t, out) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}
function smoothstep01(t) {
  const x = clamp(isFiniteNum(t) ? t : 0, 0, 1);
  return x * x * (3 - 2 * x);
}
/* r154+ 에서 encodings_fragment → colorspace_fragment 명칭 변경 호환(r147 은 원문 그대로). */
function compatFragmentShader(THREE, src) {
  try {
    if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
      return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
    }
  } catch (e) { /* noop */ }
  return src;
}
function assertOptionKeys(input, allowed, label) {
  if (input === undefined) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function assertThree(THREE, ctors, consts, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  for (const k of consts) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 상수가 필요합니다');
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readIntRange(v, range, name, label) {
  if (!isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return hexToLinear(v);
}
function readVec3(v, name, label) {
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) return [v[0], v[1], v[2]];
  if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) return [v.x, v.y, v.z];
  throw new TypeError(label + ': ' + name + ' 는 유한한 수 3개 배열이어야 합니다');
}
function readOptionalColor(v, fallback, name, label) {
  if (v === undefined || v === null) return fallback;
  return readHexColor(v, name, label);
}
function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return function rand() {
    let x = s >>> 0;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    s = x;
    return x / 4294967296;
  };
}
function makeRegistry() {
  const geos = [];
  const mats = [];
  return {
    geo(g) { if (g && geos.indexOf(g) < 0) geos.push(g); return g; },
    mat(m) { if (m && mats.indexOf(m) < 0) mats.push(m); return m; },
    disposeGeos() { let n = 0; for (const g of geos) { if (g && typeof g.dispose === 'function') { g.dispose(); n += 1; } } return n; },
    disposeMats() { let n = 0; for (const m of mats) { if (m && typeof m.dispose === 'function') { m.dispose(); n += 1; } } return n; },
    counts() { return { geometries: geos.length, materials: mats.length }; },
  };
}
/* 정수 해시 → [0,1) — 결정론 지터·프래그먼트 셰이더 해시 기준 */
function hashInt3(a, b, c, seed) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647) + Math.imul(seed | 0, 1274126177)) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 1274126177) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/* ════════════════════════════════════════════════════════════════════════
   ① DestructiblePropsV49 — 보스전 파괴형 오브젝트 · 파편 물리
   ════════════════════════════════════════════════════════════════════════ */
export const DESTRUCT_PROP_KINDS = Object.freeze(['pillar', 'crate', 'pot', 'barrel']);
export const DESTRUCT_KIND_IDS = Object.freeze({ pillar: 0, crate: 1, pot: 2, barrel: 3 });
export const FRAGMENT_COUNT_RANGE = Object.freeze([5, 10]);

export const DESTRUCT_PROPS = Object.freeze({
  pillar: Object.freeze({
    id: 'pillar', index: 0, ko: '석조 기둥', shape: 'pillar',
    hp: 60, width: 0.95, height: 3.4, depth: 0.95,
    color: '#8b8e86', fragColor: '#a6a89c', edgeColor: '#6f726b',
    roughness: 0.86, metalness: 0.02,
    fragCount: Object.freeze([8, 10]), fragMin: 0.22, fragMax: 0.42,
    burstUp: 3.9, spread: 2.2, spin: 7.5, mass: 1.25, restitutionMul: 0.82, gravityMul: 1.0,
  }),
  crate: Object.freeze({
    id: 'crate', index: 1, ko: '나무 상자', shape: 'crate',
    hp: 24, width: 1.15, height: 1.15, depth: 1.15,
    color: '#8a5a2b', fragColor: '#a86f36', edgeColor: '#5d3a1a',
    roughness: 0.82, metalness: 0.0,
    fragCount: Object.freeze([6, 9]), fragMin: 0.18, fragMax: 0.34,
    burstUp: 4.7, spread: 2.7, spin: 9.0, mass: 1.0, restitutionMul: 1.0, gravityMul: 1.0,
  }),
  pot: Object.freeze({
    id: 'pot', index: 2, ko: '점토 항아리', shape: 'pot',
    hp: 12, width: 0.72, height: 0.95, depth: 0.72,
    color: '#a9583a', fragColor: '#c76c49', edgeColor: '#74341f',
    roughness: 0.74, metalness: 0.0,
    fragCount: Object.freeze([5, 8]), fragMin: 0.13, fragMax: 0.24,
    burstUp: 5.2, spread: 3.0, spin: 11.0, mass: 0.8, restitutionMul: 1.12, gravityMul: 1.0,
  }),
  barrel: Object.freeze({
    id: 'barrel', index: 3, ko: '나무 통', shape: 'barrel',
    hp: 30, width: 0.85, height: 1.05, depth: 0.85,
    color: '#6f4a26', fragColor: '#93653a', edgeColor: '#4a2f17',
    roughness: 0.8, metalness: 0.0,
    fragCount: Object.freeze([6, 9]), fragMin: 0.16, fragMax: 0.3,
    burstUp: 4.5, spread: 2.6, spin: 8.5, mass: 1.0, restitutionMul: 1.0, gravityMul: 1.0,
  }),
});

export const DESTRUCTION_DEFAULTS = Object.freeze({
  capacity: 320, propCapacity: 64, seed: 4903,
  gravity: 16.0, restitution: 0.42, bounceStop: 0.75, friction: 0.62,
  linearDamping: 0.35, angularDamping: 0.8,
  sinkDelay: 0.7, sinkSpeed: 0.32, sinkDepth: 0.55, fragmentLife: 7.0,
  groundY: 0.0,
});
export const DESTRUCTION_RANGES = Object.freeze({
  capacity: Object.freeze([16, 1024]),
  propCapacity: Object.freeze([1, 256]),
  seed: Object.freeze([0, 4294967295]),
  gravity: Object.freeze([1, 40]),
  restitution: Object.freeze([0, 0.95]),
  bounceStop: Object.freeze([0.05, 3]),
  friction: Object.freeze([0, 0.98]),
  linearDamping: Object.freeze([0, 5]),
  angularDamping: Object.freeze([0, 5]),
  sinkDelay: Object.freeze([0, 5]),
  sinkSpeed: Object.freeze([0.05, 2]),
  sinkDepth: Object.freeze([0.1, 2]),
  fragmentLife: Object.freeze([1, 30]),
  groundY: Object.freeze([-50, 50]),
});
export const DESTRUCTION_OPTION_KEYS = Object.freeze([
  'parent', 'capacity', 'propCapacity', 'seed', 'gravity', 'restitution', 'bounceStop', 'friction',
  'linearDamping', 'angularDamping', 'sinkDelay', 'sinkSpeed', 'sinkDepth', 'fragmentLife', 'groundY', 'groundFn',
]);
export const PROP_SPEC_KEYS = Object.freeze(['id', 'kind', 'x', 'y', 'z', 'rotationY', 'scale', 'hp']);
export const BREAK_OPTION_KEYS = Object.freeze(['dirX', 'dirZ', 'power', 'count']);
export const HIT_OPTION_KEYS = Object.freeze(['power', 'damage', 'count']);
export const DESTRUCTION_RUNTIME_RANGES = Object.freeze({
  power: Object.freeze([0, 5]),
  damage: Object.freeze([0, 100000]),
  scale: Object.freeze([0.3, 3]),
  rotationY: Object.freeze([-100, 100]),
});

export function normalizeDestructionOptions(opts) {
  const label = 'darkchoco_destruction_weather_v49.createDestructibleProps';
  const input = assertOptionKeys(opts, DESTRUCTION_OPTION_KEYS, label);
  const out = Object.assign({}, DESTRUCTION_DEFAULTS);
  if (hasOwn(input, 'parent') && input.parent !== null && input.parent !== undefined) {
    if (typeof input.parent !== 'object' || typeof input.parent.add !== 'function') throw new TypeError(label + ': parent 는 Object3D 여야 합니다');
    out.parent = input.parent;
  } else out.parent = null;
  for (const k of ['capacity', 'propCapacity']) {
    if (hasOwn(input, k)) out[k] = readIntRange(input[k], DESTRUCTION_RANGES[k], k, label);
  }
  for (const k of ['seed', 'gravity', 'restitution', 'bounceStop', 'friction', 'linearDamping', 'angularDamping', 'sinkDelay', 'sinkSpeed', 'sinkDepth', 'fragmentLife', 'groundY']) {
    if (hasOwn(input, k)) out[k] = readNumRange(input[k], DESTRUCTION_RANGES[k], k, label);
  }
  if (hasOwn(input, 'groundFn')) {
    if (typeof input.groundFn !== 'function') throw new TypeError(label + ': groundFn 은 함수여야 합니다');
    out.groundFn = input.groundFn;
  } else out.groundFn = null;
  return out;
}

/* 파편 기하 — Box(1,1,1, 2,2,2) 비인덱스 + 정점 양자화 해시 지터(이음매 균열 0) → 납작한 각진 암석/나무 조각. */
export function buildShardGeometry(THREE, seed = 1) {
  const label = 'darkchoco_destruction_weather_v49.buildShardGeometry';
  assertThree(THREE, ['BoxGeometry'], [], label);
  const base = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  const geo = (typeof base.toNonIndexed === 'function') ? base.toNonIndexed() : base;
  if (geo !== base && typeof base.dispose === 'function') base.dispose();
  const pos = geo.attributes && geo.attributes.position;
  if (!pos) throw new TypeError(label + ': BoxGeometry position 속성 없음');
  const arr = pos.array;
  for (let i = 0; i < arr.length; i += 3) {
    const x = arr[i]; const y = arr[i + 1]; const z = arr[i + 2];
    const qx = Math.round(x * 8); const qy = Math.round(y * 8); const qz = Math.round(z * 8);
    const jx = (hashInt3(qx, qy, qz, seed) - 0.5) * 0.24;
    const jy = (hashInt3(qx, qy, qz, seed + 17) - 0.5) * 0.24;
    const jz = (hashInt3(qx, qy, qz, seed + 41) - 0.5) * 0.24;
    // 모서리는 살짝 깎아 쐐기/판 조각 느낌
    const corner = (Math.abs(x) > 0.45 && Math.abs(y) > 0.45 && Math.abs(z) > 0.45) ? 0.88 : 1.0;
    arr[i] = x * corner + jx * 0.55;
    arr[i + 1] = y * corner + jy * 0.55;
    arr[i + 2] = z * corner + jz * 0.55;
  }
  pos.needsUpdate = true;
  if (typeof geo.computeVertexNormals === 'function') geo.computeVertexNormals();
  if (geo.boundingBox === null && typeof geo.computeBoundingBox === 'function') geo.computeBoundingBox();
  if (geo.boundingSphere === null && typeof geo.computeBoundingSphere === 'function') geo.computeBoundingSphere();
  return geo;
}

/* 온전 오브젝트 기하 — 전부 원점 중심 · 높이 1 (−0.5..+0.5) 로 통일해 scale=(w,h,d) · y=base+h/2 로 배치. */
function buildIntactGeometry(THREE, shape) {
  if (shape === 'pillar') return new THREE.CylinderGeometry(0.34, 0.4, 1, 10, 1);
  if (shape === 'crate') return new THREE.BoxGeometry(1, 1, 1);
  if (shape === 'pot') {
    const pts = [
      [0.22, 0.0], [0.40, 0.08], [0.50, 0.32], [0.46, 0.58], [0.28, 0.82], [0.25, 0.92], [0.32, 1.0],
    ].map((p) => new THREE.Vector2(p[0], p[1] - 0.5));
    return new THREE.LatheGeometry(pts, 14);
  }
  // barrel
  const pts = [
    [0.36, 0.0], [0.46, 0.2], [0.5, 0.5], [0.46, 0.8], [0.36, 1.0],
  ].map((p) => new THREE.Vector2(p[0], p[1] - 0.5));
  return new THREE.LatheGeometry(pts, 16);
}

export function createDestructibleProps(THREE, opts) {
  const label = 'darkchoco_destruction_weather_v49.createDestructibleProps';
  assertThree(THREE,
    ['Group', 'Mesh', 'InstancedMesh', 'BoxGeometry', 'CylinderGeometry', 'LatheGeometry', 'Vector2', 'MeshStandardMaterial', 'Matrix4', 'Vector3', 'Quaternion', 'Color'],
    [], label);
  const o = normalizeDestructionOptions(opts);
  const reg = makeRegistry();
  const capacity = o.capacity;
  const propCap = o.propCapacity;

  const group = new THREE.Group();
  group.name = 'v49_destructible_props';
  if (o.parent) o.parent.add(group);

  /* ── 온전 오브젝트: 종류별 InstancedMesh 1개씩 ── */
  const kindMeshes = [];
  const kindColors = [];
  for (const kind of DESTRUCT_PROP_KINDS) {
    const P = DESTRUCT_PROPS[kind];
    const geo = reg.geo(buildIntactGeometry(THREE, P.shape));
    const lin = hexToLinear(P.color);
    const mat = reg.mat(new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: P.roughness, metalness: P.metalness,
    }));
    mat.name = 'v49_destruct_intact_' + kind;
    const im = new THREE.InstancedMesh(geo, mat, propCap);
    im.name = 'v49_destruct_intact_mesh_' + kind;
    im.count = 0;
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = false;
    im.matrixAutoUpdate = false;
    // 슬롯 초기화(0 행렬 = 화면에 보이지 않음)
    const zero = new THREE.Matrix4();
    zero.makeScale(0, 0, 0);
    for (let i = 0; i < propCap; i += 1) im.setMatrixAt(i, zero);
    const col = new THREE.Color();
    col.setRGB(lin[0], lin[1], lin[2]);
    for (let i = 0; i < propCap; i += 1) im.setColorAt(i, col);
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
    kindMeshes.push(im);
    kindColors.push(lin);
  }

  /* ── 파편: 단일 InstancedMesh 1드로우콜 ── */
  const shardGeo = reg.geo(buildShardGeometry(THREE, o.seed % 9973));
  const fragMat = reg.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.92, metalness: 0.02, flatShading: true,
  }));
  fragMat.name = 'v49_destruct_fragment_material';
  const fragMesh = new THREE.InstancedMesh(shardGeo, fragMat, capacity);
  fragMesh.name = 'v49_destruct_fragment_mesh';
  fragMesh.count = capacity;
  fragMesh.frustumCulled = false;
  fragMesh.castShadow = false;
  fragMesh.receiveShadow = false;
  fragMesh.matrixAutoUpdate = false;
  fragMesh.renderOrder = 4;
  {
    const zero = new THREE.Matrix4();
    zero.makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i += 1) fragMesh.setMatrixAt(i, zero);
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < capacity; i += 1) fragMesh.setColorAt(i, white);
    fragMesh.instanceMatrix.needsUpdate = true;
    if (fragMesh.instanceColor) fragMesh.instanceColor.needsUpdate = true;
  }
  group.add(fragMesh);

  /* ── 파편 상태 배열(전부 고정 크기 · update 제로 할당) ── */
  const fState = new Uint8Array(capacity);       // 0 빈 슬롯 · 1 비산/바운스 · 2 가라앉기
  const fGrounded = new Uint8Array(capacity);
  const fKind = new Uint8Array(capacity);
  const fPos = new Float32Array(capacity * 3);
  const fVel = new Float32Array(capacity * 3);
  const fQuat = new Float32Array(capacity * 4);  // (x,y,z,w)
  const fAng = new Float32Array(capacity * 3);
  const fScale = new Float32Array(capacity * 3);
  const fAge = new Float32Array(capacity);
  const fFloor = new Float32Array(capacity);
  const fBound = new Float32Array(capacity);     // 바닥 접촉 반높이
  const fRestY = new Float32Array(capacity);     // 가라앉기 시작 높이

  /* ── 스크래치(제로 할당) ── */
  const sVec = new THREE.Vector3();
  const sQuat = new THREE.Quaternion();
  const sMat = new THREE.Matrix4();
  const sZero = new THREE.Matrix4();
  sZero.makeScale(0, 0, 0);
  const sYAxis = new THREE.Vector3(0, 1, 0);
  const sQYaw = new THREE.Quaternion();
  const sCol = new THREE.Color();

  let rand = makeRng(o.seed);
  let time = 0;
  let fragHead = 0;
  let disposed = false;
  let report = null;
  const props = [];                 // 등록 순서 보존
  const propById = Object.create(null);
  const kindSlotUsed = new Uint8Array(DESTRUCT_PROP_KINDS.length * propCap);
  const kindSlotCount = new Int32Array(DESTRUCT_PROP_KINDS.length);
  const statsObj = {
    spawned: 0, overwritten: 0, breaks: 0, hits: 0, rejected: 0,
    propAdded: 0, propRemoved: 0, areaHits: 0, sweepHits: 0,
  };

  function groundAt(x, z) {
    if (o.groundFn) {
      try {
        const g = o.groundFn(x, z);
        if (isFiniteNum(g)) return g;
      } catch (e) { /* 폴백 */ }
    }
    return o.groundY;
  }
  function zeroInstance(mesh, slot) {
    mesh.setMatrixAt(slot, sZero);
    mesh.instanceMatrix.needsUpdate = true;
  }
  function writeIntactMatrix(prop) {
    const im = kindMeshes[prop.kindIndex];
    sVec.set(prop.x, prop.y + prop.height * 0.5, prop.z);
    sQYaw.setFromAxisAngle(sYAxis, prop.rotationY);
    sMat.compose(sVec, sQYaw, sVec2Set(prop.width, prop.height, prop.depth));
    im.setMatrixAt(prop.kindSlot, sMat);
    im.instanceMatrix.needsUpdate = true;
  }
  const sScaleVec = new THREE.Vector3();
  function sVec2Set(w, h, d) { sScaleVec.set(w, h, d); return sScaleVec; }

  function allocFragSlot() {
    for (let n = 0; n < capacity; n += 1) {
      const i = (fragHead + n) % capacity;
      if (fState[i] === 0) { fragHead = (i + 1) % capacity; return i; }
    }
    // 가득 참 → 링 헤드(가장 오래전 스폰) 덮어쓰기
    const i = fragHead;
    fragHead = (fragHead + 1) % capacity;
    statsObj.overwritten += 1;
    return i;
  }

  /* ── 오브젝트 등록 ── */
  function addProp(spec) {
    if (disposed) return null;
    const input = assertOptionKeys(spec, PROP_SPEC_KEYS, label + '.addProp');
    if (typeof input.id !== 'string' || input.id.length === 0) throw new TypeError(label + '.addProp: id 는 비어 있지 않은 문자열이어야 합니다');
    if (propById[input.id]) throw new RangeError(label + '.addProp: 중복 id ' + input.id);
    if (typeof input.kind !== 'string' || DESTRUCT_KIND_IDS[input.kind] === undefined) throw new TypeError(label + '.addProp: 알 수 없는 kind');
    if (!isFiniteNum(input.x) || !isFiniteNum(input.z)) throw new TypeError(label + '.addProp: x · z 는 유한한 수여야 합니다');
    if (props.length >= propCap) { statsObj.rejected += 1; return null; }
    const P = DESTRUCT_PROPS[input.kind];
    const kIdx = P.index;
    // 종류별 슬롯 배정
    let slot = -1;
    for (let i = 0; i < propCap; i += 1) {
      if (kindSlotUsed[kIdx * propCap + i] === 0) { slot = i; break; }
    }
    if (slot < 0) { statsObj.rejected += 1; return null; }
    const scale = hasOwn(input, 'scale') ? readNumRange(input.scale, DESTRUCTION_RUNTIME_RANGES.scale, 'scale', label + '.addProp') : 1;
    const rotY = hasOwn(input, 'rotationY') ? readNumRange(input.rotationY, DESTRUCTION_RUNTIME_RANGES.rotationY, 'rotationY', label + '.addProp') : 0;
    const baseY = hasOwn(input, 'y') ? (isFiniteNum(input.y) ? input.y : groundAt(input.x, input.z)) : groundAt(input.x, input.z);
    const maxHp = hasOwn(input, 'hp') ? readNumRange(input.hp, [1, 100000], 'hp', label + '.addProp') : P.hp;
    const prop = {
      id: input.id, kind: input.kind, kindIndex: kIdx, kindSlot: slot,
      x: input.x, y: baseY, z: input.z, rotationY: rotY, scale,
      width: P.width * scale, height: P.height * scale, depth: P.depth * scale,
      radius: 0.5 * Math.max(P.width, P.depth) * scale,
      hp: maxHp, maxHp, broken: false, index: props.length,
    };
    kindSlotUsed[kIdx * propCap + slot] = 1;
    kindSlotCount[kIdx] = Math.max(kindSlotCount[kIdx], slot + 1);
    kindMeshes[kIdx].count = kindSlotCount[kIdx];
    props.push(prop);
    propById[prop.id] = prop;
    statsObj.propAdded += 1;
    writeIntactMatrix(prop);
    return prop;
  }

  function removeProp(id) {
    if (disposed) return false;
    const prop = propById[id];
    if (!prop) return false;
    zeroInstance(kindMeshes[prop.kindIndex], prop.kindSlot);
    kindSlotUsed[prop.kindIndex * propCap + prop.kindSlot] = 0;
    delete propById[id];
    const idx = props.indexOf(prop);
    if (idx >= 0) props.splice(idx, 1);
    statsObj.propRemoved += 1;
    return true;
  }

  function getProp(id) {
    const p = propById[id];
    if (!p) return null;
    return Object.freeze({
      id: p.id, kind: p.kind, x: p.x, y: p.y, z: p.z, rotationY: p.rotationY, scale: p.scale,
      width: p.width, height: p.height, depth: p.depth, radius: p.radius,
      hp: p.hp, maxHp: p.maxHp, broken: p.broken,
    });
  }
  function listProps() {
    return props.map((p) => getProp(p.id));
  }

  /* ── 파편 스폰 ── */
  function spawnFragments(prop, count, dirX, dirZ, power) {
    const P = DESTRUCT_PROPS[prop.kind];
    const sc = prop.scale;
    const cx = prop.x; const cz = prop.z; const baseY = prop.y;
    const w = prop.width; const h = prop.height; const d = prop.depth;
    const dLen = Math.hypot(dirX, dirZ);
    const ndx = dLen > 1e-6 ? dirX / dLen : 0;
    const ndz = dLen > 1e-6 ? dirZ / dLen : 0;
    const pwr = clamp(isFiniteNum(power) ? power : 1.2, 0, DESTRUCTION_RUNTIME_RANGES.power[1]);
    const fragLin = hexToLinear(P.fragColor);
    let spawned = 0;
    for (let i = 0; i < count; i += 1) {
      const slot = allocFragSlot();
      const fy = baseY + ((i + 0.5) / count) * h + (rand() - 0.5) * 0.12 * sc;
      const ang = rand() * TAU;
      const rad = 0.32 * Math.max(w, d) * (0.25 + rand() * 0.6);
      const fx = cx + Math.cos(ang) * rad;
      const fz = cz + Math.sin(ang) * rad;
      let ox = Math.cos(ang); let oz = Math.sin(ang);
      const spread = P.spread * sc * (0.5 + rand() * 0.8) * (0.75 + 0.45 * pwr);
      const push = pwr * 2.1 * (0.55 + rand() * 0.75) * sc;
      const o3 = slot * 3; const o4 = slot * 4;
      fState[slot] = 1;
      fGrounded[slot] = 0;
      fKind[slot] = P.index;
      fPos[o3] = fx; fPos[o3 + 1] = fy; fPos[o3 + 2] = fz;
      fVel[o3] = ox * spread + ndx * push + (rand() - 0.5) * 0.9 * sc;
      fVel[o3 + 1] = P.burstUp * Math.sqrt(sc) * (0.62 + rand() * 0.58) + rand() * 0.5 + pwr * 0.35;
      fVel[o3 + 2] = oz * spread + ndz * push + (rand() - 0.5) * 0.9 * sc;
      // 초기 자세 — 결정론 랜덤 축 회전
      const ax = rand() * 2 - 1; const ay = rand() * 2 - 1; const az = rand() * 2 - 1;
      const al = Math.hypot(ax, ay, az) || 1;
      const half = rand() * PI;
      const sc0 = Math.sin(half) / al;
      fQuat[o4] = ax * sc0; fQuat[o4 + 1] = ay * sc0; fQuat[o4 + 2] = az * sc0; fQuat[o4 + 3] = Math.cos(half);
      fAng[o3] = (rand() * 2 - 1) * P.spin;
      fAng[o3 + 1] = (rand() * 2 - 1) * P.spin;
      fAng[o3 + 2] = (rand() * 2 - 1) * P.spin;
      const baseSize = (P.fragMin + rand() * (P.fragMax - P.fragMin)) * sc;
      fScale[o3] = baseSize * (0.7 + rand() * 0.55);
      fScale[o3 + 1] = baseSize * (0.5 + rand() * 0.5);
      fScale[o3 + 2] = baseSize * (0.65 + rand() * 0.6);
      fAge[slot] = 0;
      fFloor[slot] = groundAt(fx, fz);
      fBound[slot] = 0.32 * fScale[o3 + 1];
      fRestY[slot] = 0;
      // 인스턴스 색 — 종류 파편색 × 밝기 지터
      const shade = 0.8 + rand() * 0.34;
      sCol.setRGB(fragLin[0] * shade, fragLin[1] * shade, fragLin[2] * shade);
      fragMesh.setColorAt(slot, sCol);
      spawned += 1;
      statsObj.spawned += 1;
    }
    if (fragMesh.instanceColor) fragMesh.instanceColor.needsUpdate = true;
    return spawned;
  }

  /* ── 파괴 ── */
  function breakProp(id, breakOpts) {
    if (disposed) return 0;
    const prop = propById[id];
    if (!prop || prop.broken) return 0;
    const input = assertOptionKeys(breakOpts, BREAK_OPTION_KEYS, label + '.breakProp');
    const dirX = isFiniteNum(input.dirX) ? input.dirX : 0;
    const dirZ = isFiniteNum(input.dirZ) ? input.dirZ : 0;
    const power = isFiniteNum(input.power) ? clamp(input.power, 0, DESTRUCTION_RUNTIME_RANGES.power[1]) : 1.2;
    const P = DESTRUCT_PROPS[prop.kind];
    let count;
    if (hasOwn(input, 'count') && isFiniteNum(input.count)) {
      count = clamp(Math.round(input.count), FRAGMENT_COUNT_RANGE[0], FRAGMENT_COUNT_RANGE[1]);
    } else {
      count = P.fragCount[0] + Math.floor(rand() * (P.fragCount[1] - P.fragCount[0] + 1));
    }
    prop.broken = true;
    prop.hp = 0;
    zeroInstance(kindMeshes[prop.kindIndex], prop.kindSlot);
    statsObj.breaks += 1;
    return spawnFragments(prop, count, dirX, dirZ, power);
  }

  function damage(id, amount, hitOpts) {
    if (disposed) return false;
    if (!isFiniteNum(amount) || amount <= 0) return false;
    const prop = propById[id];
    if (!prop || prop.broken) return false;
    const input = (hitOpts === undefined) ? {} : assertOptionKeys(hitOpts, BREAK_OPTION_KEYS, label + '.damage');
    statsObj.hits += 1;
    prop.hp -= amount;
    if (prop.hp > 0) return false;
    const power = isFiniteNum(input.power) ? clamp(input.power, 0, DESTRUCTION_RUNTIME_RANGES.power[1]) : clamp(1 + amount / 40, 0, DESTRUCTION_RUNTIME_RANGES.power[1]);
    breakProp(id, {
      dirX: isFiniteNum(input.dirX) ? input.dirX : 0,
      dirZ: isFiniteNum(input.dirZ) ? input.dirZ : 0,
      power,
      count: input.count,
    });
    return true;
  }

  function areaHit(x, z, radius, hitOpts) {
    if (disposed) return 0;
    if (!isFiniteNum(x) || !isFiniteNum(z) || !isFiniteNum(radius) || radius < 0) return 0;
    const input = assertOptionKeys(hitOpts, HIT_OPTION_KEYS, label + '.areaHit');
    const dmg = isFiniteNum(input.damage) ? clamp(input.damage, 0, DESTRUCTION_RUNTIME_RANGES.damage[1]) : 999;
    const power = isFiniteNum(input.power) ? clamp(input.power, 0, DESTRUCTION_RUNTIME_RANGES.power[1]) : 1.35;
    statsObj.areaHits += 1;
    let broke = 0;
    for (const prop of props.slice()) {
      if (prop.broken) continue;
      const dx = prop.x - x; const dz = prop.z - z;
      if (Math.hypot(dx, dz) - prop.radius <= radius) {
        if (damage(prop.id, dmg, { dirX: dx, dirZ: dz, power, count: input.count })) broke += 1;
      }
    }
    return broke;
  }

  function sweepHit(ax, az, bx, bz, radius, hitOpts) {
    if (disposed) return 0;
    if (!isFiniteNum(ax) || !isFiniteNum(az) || !isFiniteNum(bx) || !isFiniteNum(bz) || !isFiniteNum(radius) || radius < 0) return 0;
    const input = assertOptionKeys(hitOpts, HIT_OPTION_KEYS, label + '.sweepHit');
    const dmg = isFiniteNum(input.damage) ? clamp(input.damage, 0, DESTRUCTION_RUNTIME_RANGES.damage[1]) : 999;
    const power = isFiniteNum(input.power) ? clamp(input.power, 0, DESTRUCTION_RUNTIME_RANGES.power[1]) : 1.6;
    const ex = bx - ax; const ez = bz - az;
    const ee = ex * ex + ez * ez;
    const dirX = ee > 1e-9 ? ex : 0; const dirZ = ee > 1e-9 ? ez : 0;
    statsObj.sweepHits += 1;
    let broke = 0;
    for (const prop of props.slice()) {
      if (prop.broken) continue;
      let s = 0;
      if (ee > 1e-9) s = clamp(((prop.x - ax) * ex + (prop.z - az) * ez) / ee, 0, 1);
      const px = ax + ex * s; const pz = az + ez * s;
      const dist = Math.hypot(prop.x - px, prop.z - pz);
      if (dist - prop.radius <= radius) {
        if (damage(prop.id, dmg, { dirX, dirZ, power, count: input.count })) broke += 1;
      }
    }
    return broke;
  }

  /* ── 물리 스텝 ── */
  function update(dt) {
    if (disposed) return 0;
    if (!isFiniteNum(dt) || dt < 0) return 0;
    const step = Math.min(dt, 0.1);
    time += step;
    let active = 0;
    const gBase = o.gravity;
    for (let i = 0; i < capacity; i += 1) {
      const st = fState[i];
      if (st === 0) continue;
      const o3 = i * 3; const o4 = i * 4;
      let px = fPos[o3]; let py = fPos[o3 + 1]; let pz = fPos[o3 + 2];
      let sx = fScale[o3]; let sy = fScale[o3 + 1]; let sz = fScale[o3 + 2];
      let qx = fQuat[o4]; let qy = fQuat[o4 + 1]; let qz = fQuat[o4 + 2]; let qw = fQuat[o4 + 3];
      let age = fAge[i] + step;

      if (st === 1) {
        const P = DESTRUCT_PROPS[DESTRUCT_PROP_KINDS[fKind[i]]];
        let vx = fVel[o3]; let vy = fVel[o3 + 1]; let vz = fVel[o3 + 2];
        const grounded = fGrounded[i] === 1;
        if (!grounded) {
          vy -= gBase * P.gravityMul * step;
          const damp = Math.max(0, 1 - o.linearDamping * step);
          vx *= damp; vy *= damp; vz *= damp;
          px += vx * step; py += vy * step; pz += vz * step;
          // 쿼터니언 적분 dq = 0.5 * ω(0) * q * dt
          const wx = fAng[o3]; const wy = fAng[o3 + 1]; const wz = fAng[o3 + 2];
          const dqx = 0.5 * step * (wx * qw + wy * qz - wz * qy);
          const dqy = 0.5 * step * (wy * qw + wz * qx - wx * qz);
          const dqz = 0.5 * step * (wz * qw + wx * qy - wy * qx);
          const dqw = 0.5 * step * (-wx * qx - wy * qy - wz * qz);
          qx += dqx; qy += dqy; qz += dqz; qw += dqw;
          const ql = Math.hypot(qx, qy, qz, qw) || 1;
          qx /= ql; qy /= ql; qz /= ql; qw /= ql;
          const adamp = Math.max(0, 1 - o.angularDamping * 0.35 * step);
          fAng[o3] *= adamp; fAng[o3 + 1] *= adamp; fAng[o3 + 2] *= adamp;
          // 바닥 충돌
          const floor = groundAt(px, pz);
          fFloor[i] = floor;
          const halfH = 0.32 * sy;
          if (py <= floor + halfH) {
            py = floor + halfH;
            if (vy < 0) {
              const impact = -vy;
              vy = impact * o.restitution * P.restitutionMul;
              vx *= o.friction; vz *= o.friction;
              fAng[o3] *= 0.72; fAng[o3 + 1] *= 0.72; fAng[o3 + 2] *= 0.72;
              fBound[i] = halfH;
              if (vy < o.bounceStop) {
                vy = 0;
                fGrounded[i] = 1;
                fRestY[i] = py;
              }
            }
          }
        } else {
          // 굴러 정지 중 — 수평 마찰 + 각 감쇠
          const roll = Math.max(0, 1 - 5.5 * step);
          vx *= roll; vz *= roll;
          const adamp = Math.max(0, 1 - 6.0 * step);
          fAng[o3] *= adamp; fAng[o3 + 1] *= adamp; fAng[o3 + 2] *= adamp;
          px += vx * step; pz += vz * step;
          const floor = groundAt(px, pz);
          fFloor[i] = floor;
          py = floor + 0.32 * sy;
          if (Math.hypot(vx, vz) < 0.12) { vx = 0; vz = 0; fAng[o3] = 0; fAng[o3 + 1] = 0; fAng[o3 + 2] = 0; }
          // 회전도 서서히 멈춤
          const wx = fAng[o3]; const wy = fAng[o3 + 1]; const wz = fAng[o3 + 2];
          if (wx !== 0 || wy !== 0 || wz !== 0) {
            const dqx = 0.5 * step * (wx * qw + wy * qz - wz * qy);
            const dqy = 0.5 * step * (wy * qw + wz * qx - wx * qz);
            const dqz = 0.5 * step * (wz * qw + wx * qy - wy * qx);
            const dqw = 0.5 * step * (-wx * qx - wy * qy - wz * qz);
            qx += dqx; qy += dqy; qz += dqz; qw += dqw;
            const ql = Math.hypot(qx, qy, qz, qw) || 1;
            qx /= ql; qy /= ql; qz /= ql; qw /= ql;
          }
        }
        fVel[o3] = vx; fVel[o3 + 1] = vy; fVel[o3 + 2] = vz;
        fPos[o3] = px; fPos[o3 + 1] = py; fPos[o3 + 2] = pz;
        fQuat[o4] = qx; fQuat[o4 + 1] = qy; fQuat[o4 + 2] = qz; fQuat[o4 + 3] = qw;
        fAge[i] = age;
        // 가라앉기 전이: 일정 시간 뒤 + 지면 정지, 또는 수명 초과
        const resting = fGrounded[i] === 1 && Math.hypot(vx, vz) < 0.35;
        if ((age >= o.sinkDelay && resting) || age >= o.fragmentLife) {
          fState[i] = 2;
          fRestY[i] = py;
          fGrounded[i] = 0;
        }
        active += 1;
      } else if (st === 2) {
        // 서서히 바닥으로 가라앉아 끝에서 축소되며 사라짐
        py -= o.sinkSpeed * step;
        const prog = clamp((fRestY[i] - py) / o.sinkDepth, 0, 1);
        fAge[i] = age;
        fPos[o3 + 1] = py;
        if (prog >= 1 || age >= o.fragmentLife + 6 || py < fFloor[i] - o.sinkDepth - 1.2) {
          fState[i] = 0;
          fGrounded[i] = 0;
          fragMesh.setMatrixAt(i, sZero);
          continue;
        }
        // 가라앉는 동안 진행 35% 부터 자연 축소(바닥 메시가 없어도 사라져 보이게)
        const shrink = prog <= 0.35 ? 1 : Math.max(0, 1 - (prog - 0.35) / 0.65);
        sx *= shrink; sy *= shrink; sz *= shrink;
        active += 1;
      }

      // 인스턴스 행렬 기록
      sVec.set(fPos[o3], fPos[o3 + 1], fPos[o3 + 2]);
      sQuat.set(fQuat[o4], fQuat[o4 + 1], fQuat[o4 + 2], fQuat[o4 + 3]);
      sScaleVec.set(sx, sy, sz);
      sMat.compose(sVec, sQuat, sScaleVec);
      // 가라앉기 중 축소는 이 프레임만 반영 — 원래 스케일 유지
      if (st === 2) {
        const prog = clamp((fRestY[i] - fPos[o3 + 1]) / o.sinkDepth, 0, 1);
        const shrink = prog <= 0.35 ? 1 : Math.max(0, 1 - (prog - 0.35) / 0.65);
        sScaleVec.set(fScale[o3] * shrink, fScale[o3 + 1] * shrink, fScale[o3 + 2] * shrink);
        sMat.compose(sVec, sQuat, sScaleVec);
      }
      fragMesh.setMatrixAt(i, sMat);
    }
    fragMesh.instanceMatrix.needsUpdate = true;
    return active;
  }

  function reset() {
    if (disposed) return;
    fState.fill(0); fGrounded.fill(0); fKind.fill(0);
    fPos.fill(0); fVel.fill(0); fQuat.fill(0); fAng.fill(0);
    fScale.fill(0); fAge.fill(0); fFloor.fill(0); fBound.fill(0); fRestY.fill(0);
    for (let i = 0; i < capacity; i += 1) fragMesh.setMatrixAt(i, sZero);
    fragMesh.instanceMatrix.needsUpdate = true;
    fragHead = 0;
    time = 0;
    rand = makeRng(o.seed);
    for (const prop of props) {
      prop.broken = false;
      prop.hp = prop.maxHp;
      writeIntactMatrix(prop);
    }
    statsObj.spawned = 0; statsObj.overwritten = 0; statsObj.breaks = 0; statsObj.hits = 0; statsObj.rejected = 0;
    statsObj.areaHits = 0; statsObj.sweepHits = 0;
  }

  function stats() {
    let flying = 0; let sinking = 0;
    for (let i = 0; i < capacity; i += 1) {
      if (fState[i] === 1) flying += 1; else if (fState[i] === 2) sinking += 1;
    }
    let intact = 0; let broken = 0;
    for (const p of props) { if (p.broken) broken += 1; else intact += 1; }
    let intactDrawCalls = 0;
    const kindAlive = [false, false, false, false];
    for (const p of props) if (!p.broken) kindAlive[p.kindIndex] = true;
    for (let k = 0; k < DESTRUCT_PROP_KINDS.length; k += 1) if (kindAlive[k]) intactDrawCalls += 1;
    return {
      propCapacity: propCap, fragmentCapacity: capacity,
      props: props.length, intact, broken,
      activeFragments: flying + sinking, flying, sinking,
      spawned: statsObj.spawned, overwritten: statsObj.overwritten, breaks: statsObj.breaks,
      hits: statsObj.hits, rejected: statsObj.rejected, areaHits: statsObj.areaHits, sweepHits: statsObj.sweepHits,
      fragmentDrawCalls: 1, intactDrawCalls, time,
      fragmentMeshCount: fragMesh.count,
    };
  }

  function getState() {
    return {
      disposed, time, options: o, stats: stats(),
      props: listProps(),
    };
  }

  function dispose() {
    if (report) return report;
    disposed = true;
    let removed = false;
    if (o.parent && group.parent === o.parent) { o.parent.remove(group); removed = true; }
    // 그룹에서 메시 분리
    for (const im of kindMeshes) group.remove(im);
    group.remove(fragMesh);
    const geos = reg.disposeGeos();
    const mats = reg.disposeMats();
    for (const im of kindMeshes) { if (typeof im.dispose === 'function') im.dispose(); }
    if (typeof fragMesh.dispose === 'function') fragMesh.dispose();
    fState.fill(0);
    props.length = 0;
    for (const k of Object.keys(propById)) delete propById[k];
    report = Object.freeze({
      module: MODULE_ID, kind: 'destructible_props', disposed: true,
      geometries: geos, materials: mats, removedFromParent: removed,
      fragmentCapacity: capacity, propCapacity: propCap,
      spawned: statsObj.spawned, breaks: statsObj.breaks,
    });
    return report;
  }

  return {
    kind: 'destructible_props',
    group, kindMeshes, fragmentMesh: fragMesh, fragmentGeometry: shardGeo, fragmentMaterial: fragMat,
    capacity, propCapacity: propCap, options: o,
    addProp, removeProp, getProp, props: listProps,
    breakProp, damage, areaHit, sweepHit,
    update, reset, stats, getState, dispose,
    isDisposed: () => report !== null,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ② RainRipplesLightningV49 — 빗물 리플 & 폭풍 번개 섬광
   ════════════════════════════════════════════════════════════════════════ */
export const RIPPLE_WEATHER_KEYS = Object.freeze(['clear', 'mist', 'rain', 'storm', 'snow']);
export const DEFAULT_RIPPLE_WEATHER = 'rain';

/* v4.7 날씨 프리셋을 단일 로직 기준표로 그대로 공유 — 리플·번개 파라미터를 파생시킨다. */
export const RIPPLE_WEATHER = Object.freeze((() => {
  const out = {};
  for (const k of RIPPLE_WEATHER_KEYS) {
    const p = W47_WEATHER_PRESETS[k];
    out[k] = Object.freeze({
      key: k, ko: p.ko,
      rippleOpacity: p.rippleOpacity, rippleRate: p.rippleRate, rippleSize: p.rippleSize,
      rippleColor: p.rippleColor, wetness: p.wetness, puddle: p.puddle,
      thunder: p.audio ? p.audio.thunder : 0,
      lightning: (p.audio ? p.audio.thunder : 0) > 0,
    });
  }
  return out;
})());

export const RIPPLE_DEFAULTS = Object.freeze({
  preset: DEFAULT_RIPPLE_WEATHER, width: 28, depth: 28, centerX: 0, centerZ: 0, groundY: 0.02,
  seed: 4907, intensity: 1.0, puddleStrength: 1.0, cellSize: 1.5, rippleSpeed: 1.0,
  sky: true, skyRadius: 80, skyCenterY: 0,
  baseSkyColor: '#0e1622', flashColor: '#dbe7ff', boltColor: '#f4f8ff',
  wetBaseColor: '#1e2a36', puddleColor: '#7fa6c8',
  lightningMin: 4.2, lightningMax: 9.5, firstStrike: 1.4, lightBoost: 5.0,
});
export const RIPPLE_RANGES = Object.freeze({
  width: Object.freeze([4, 200]),
  depth: Object.freeze([4, 200]),
  centerX: Object.freeze([-500, 500]),
  centerZ: Object.freeze([-500, 500]),
  groundY: Object.freeze([-50, 50]),
  seed: Object.freeze([0, 4294967295]),
  intensity: Object.freeze([0, 3]),
  puddleStrength: Object.freeze([0, 2]),
  cellSize: Object.freeze([0.5, 5]),
  rippleSpeed: Object.freeze([0.3, 3]),
  skyRadius: Object.freeze([20, 300]),
  skyCenterY: Object.freeze([-10, 50]),
  lightningMin: Object.freeze([0.2, 30]),
  lightningMax: Object.freeze([0.5, 60]),
  firstStrike: Object.freeze([0.02, 3600]),
  lightBoost: Object.freeze([0.5, 20]),
});
export const RIPPLE_SET_INTENSITY_RANGE = Object.freeze([0, 4]);
export const RIPPLE_FADE_RANGE = Object.freeze([0, 30]);
export const RIPPLE_FADE_DEFAULT = 2.5;
export const RIPPLE_OPTION_KEYS = Object.freeze([
  'parent', 'preset', 'width', 'depth', 'centerX', 'centerZ', 'groundY', 'seed', 'intensity', 'puddleStrength',
  'cellSize', 'rippleSpeed', 'directionalLight', 'sky', 'skyRadius', 'skyCenterY',
  'baseSkyColor', 'flashColor', 'boltColor', 'rippleColor', 'wetBaseColor', 'puddleColor',
  'lightningMin', 'lightningMax', 'firstStrike', 'lightBoost', 'onStrike',
]);

/* 2단 펄스 번개 엔벨로프 — 본섬광(빠른 상승 · 지수 감쇠) → 짧은 재섬광(0.14s) */
export const LIGHTNING_PULSE = Object.freeze({
  attack1: 0.012, decay1: 0.055, secondStart: 0.14, attack2: 0.010, decay2: 0.085,
  secondGain: 0.72, duration: 0.55,
});
function pulseEnv(age, t0, attack, decay) {
  const x = age - t0;
  if (x < 0) return 0;
  if (x < attack) return x / attack;
  return Math.exp(-(x - attack) / decay);
}
/* out 에 { flash, bolt } 를 기록해 반환(제로 할당). age<0 · 비유한 · duration 초과 → 0. */
export function lightningEnvelope(age, power, out) {
  const dst = out || { flash: 0, bolt: 0 };
  const p = isFiniteNum(power) ? clamp(power, 0, 2) : 1;
  if (!isFiniteNum(age) || age < 0 || age > LIGHTNING_PULSE.duration) { dst.flash = 0; dst.bolt = 0; return dst; }
  const p1 = pulseEnv(age, 0, LIGHTNING_PULSE.attack1, LIGHTNING_PULSE.decay1);
  const p2 = pulseEnv(age, LIGHTNING_PULSE.secondStart, LIGHTNING_PULSE.attack2, LIGHTNING_PULSE.decay2) * LIGHTNING_PULSE.secondGain;
  dst.flash = clamp((p1 + p2) * p, 0, 1.25);
  const b1 = pulseEnv(age, 0, 0.008, 0.045);
  const b2 = pulseEnv(age, LIGHTNING_PULSE.secondStart, 0.008, 0.06) * 0.4;
  dst.bolt = clamp((b1 + b2) * p, 0, 1.25);
  return dst;
}
export function sampleLightningFlash(age, power) { return lightningEnvelope(age, power, { flash: 0, bolt: 0 }).flash; }
export function sampleLightningBolt(age, power) { return lightningEnvelope(age, power, { flash: 0, bolt: 0 }).bolt; }

export const RIPPLE_VERTEX_SHADER = [
  'varying vec3 vWorldPos;',
  'void main() {',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  vWorldPos = wp.xyz;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

export const RIPPLE_FRAGMENT_SHADER = [
  'varying vec3 vWorldPos;',
  'uniform float uTime;',
  'uniform float uSeed;',
  'uniform float uRippleOpacity;',
  'uniform float uRippleRate;',
  'uniform float uRippleSize;',
  'uniform float uIntensity;',
  'uniform float uWetness;',
  'uniform float uPuddle;',
  'uniform float uPuddleScale;',
  'uniform float uCellSize;',
  'uniform float uRippleSpeed;',
  'uniform vec3 uRippleColor;',
  'uniform vec3 uPuddleColor;',
  'uniform vec3 uBaseColor;',
  '',
  'float rhash21(vec2 p) {',
  '  p = fract(p * vec2(123.34, 345.45));',
  '  p += dot(p, p + 34.345);',
  '  return fract(p.x * p.y);',
  '}',
  'vec2 rhash22(vec2 p) {',
  '  float n = rhash21(p);',
  '  return vec2(n, rhash21(p + n * 17.13 + 3.7));',
  '}',
  'float rnoise(vec2 p) {',
  '  vec2 i = floor(p); vec2 f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  float a = rhash21(i);',
  '  float b = rhash21(i + vec2(1.0, 0.0));',
  '  float c = rhash21(i + vec2(0.0, 1.0));',
  '  float d = rhash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
  '}',
  'float rfbm(vec2 p) {',
  '  float s = 0.0; float a = 0.5;',
  '  for (int i = 0; i < 3; i++) { s += a * rnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }',
  '  return s / 0.875;',
  '}',
  '// 셀마다 주기·위상·중심이 다른 원형 빗방울 파동 — 3x3 이웃 셀 합산',
  'float rippleLayer(vec2 p, float cell, float ratePerSec, float seedOff, float t, float size) {',
  '  vec2 cellId = floor(p / cell);',
  '  float acc = 0.0;',
  '  for (int j = -1; j <= 1; j++) {',
  '    for (int i = -1; i <= 1; i++) {',
  '      vec2 c = cellId + vec2(float(i), float(j));',
  '      vec2 h = rhash22(c + seedOff);',
  '      float period = (0.55 + 0.9 * h.y) / max(ratePerSec, 0.001);',
  '      float tt = t + h.x * period * 7.13;',
  '      float cyc = floor(tt / period);',
  '      vec2 h2 = rhash22(c * 1.37 + vec2(cyc * 3.11, cyc * 1.73) + seedOff);',
  '      float phase = fract(tt / period);',
  '      float lifeFrac = 0.82;',
  '      if (phase > lifeFrac) continue;',
  '      float ageN = phase / lifeFrac;',
  '      vec2 center = (c + 0.14 + 0.72 * h2) * cell;',
  '      float d = length(p - center) / cell;',
  '      float reach = 0.72 * size;',
  '      float r = d / reach;',
  '      if (r >= 1.0) continue;',
  '      float w = 0.075 + 0.042 * ageN;',
  '      float q1 = (r - ageN) / w;',
  '      float ring1 = exp(-q1 * q1);',
  '      float q2 = (r - ageN * 0.62) / (w * 1.18);',
  '      float ring2 = exp(-q2 * q2) * 0.55 * smoothstep(0.12, 0.24, ageN);',
  '      float splash = exp(-d * d * 150.0) * (1.0 - ageN) * (1.0 - ageN) * 1.3;',
  '      float fade = (1.0 - ageN) * (1.0 - ageN);',
  '      acc += (ring1 + ring2 + splash) * fade;',
  '    }',
  '  }',
  '  return acc;',
  '}',
  'void main() {',
  '  vec2 p = vWorldPos.xz;',
  '  float t = uTime * uRippleSpeed;',
  '  float pn = rfbm(p * (0.16 * uPuddleScale) + vec2(uSeed * 0.011, uSeed * 0.017));',
  '  float puddleAmt = clamp(uPuddle, 0.0, 1.0);',
  '  float lo = 1.0 - puddleAmt * 0.72;',
  '  float cover = smoothstep(lo, lo + 0.07, pn) * smoothstep(0.0, 0.15, puddleAmt);',
  '  float wet = clamp(uWetness, 0.0, 1.0);',
  '  float layerA = rippleLayer(p, uCellSize, uRippleRate * 1.0, uSeed * 0.013, t, uRippleSize);',
  '  float layerB = rippleLayer(p + vec2(31.7, 11.3), uCellSize * 0.63, uRippleRate * 1.15, uSeed * 0.031 + 5.0, t + 1.7, uRippleSize);',
  '  float rip = (layerA + 0.8 * layerB) * uRippleOpacity * uIntensity;',
  '  rip *= mix(0.5, 1.5, cover);',
  '  float grain = 0.55 + 0.45 * rnoise(p * 2.7);',
  '  vec3 baseCol = uBaseColor * (0.8 + 0.4 * grain);',
  '  vec3 col = mix(baseCol, uPuddleColor, cover * 0.92);',
  '  float rim = smoothstep(0.0, 0.05, cover) * (1.0 - smoothstep(0.05, 0.15, cover));',
  '  col += uRippleColor * rim * 0.5 * wet;',
  '  col += uRippleColor * rip * 2.15;',
  '  float alpha = clamp(rip * 1.35 + cover * wet * 0.74 + wet * 0.12 * (0.6 + 0.4 * grain), 0.0, 1.0);',
  '  if (alpha <= 0.004) discard;',
  '  gl_FragColor = vec4(col, alpha);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

export const SKY_VERTEX_SHADER = [
  'varying vec3 vDir;',
  'void main() {',
  '  vDir = normalize(position);',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

export const SKY_FRAGMENT_SHADER = [
  'varying vec3 vDir;',
  'uniform vec3 uBaseColor;',
  'uniform vec3 uFlashColor;',
  'uniform vec3 uBoltColor;',
  'uniform float uFlash;',
  'uniform float uBolt;',
  'uniform float uBoltAzimuth;',
  'uniform float uBoltSeed;',
  'uniform float uTime;',
  '',
  'float shash21(vec2 p) {',
  '  p = fract(p * vec2(123.34, 345.45));',
  '  p += dot(p, p + 34.345);',
  '  return fract(p.x * p.y);',
  '}',
  'float snoise(vec2 p) {',
  '  vec2 i = floor(p); vec2 f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  float a = shash21(i);',
  '  float b = shash21(i + vec2(1.0, 0.0));',
  '  float c = shash21(i + vec2(0.0, 1.0));',
  '  float d = shash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
  '}',
  'float sfbm(vec2 p) {',
  '  float s = 0.0; float a = 0.5;',
  '  for (int i = 0; i < 3; i++) { s += a * snoise(p); p = p * 2.03 + vec2(13.1, 7.7); a *= 0.5; }',
  '  return s / 0.875;',
  '}',
  'void main() {',
  '  vec3 d = normalize(vDir);',
  '  float up = clamp(d.y, -0.2, 1.0);',
  '  vec3 col = mix(uBaseColor * 0.42, uBaseColor * 1.18, smoothstep(-0.08, 0.75, up));',
  '  vec2 cp = d.xz / max(d.y + 0.38, 0.16);',
  '  float cloud = sfbm(cp * 1.35 + vec2(uTime * 0.012, uBoltSeed * 0.37));',
  '  col *= 0.76 + 0.5 * cloud;',
  '  float az = atan(d.x, d.z);',
  '  float rel = atan(sin(az - uBoltAzimuth), cos(az - uBoltAzimuth));',
  '  float azGlow = exp(-rel * rel * 1.8);',
  '  float y = clamp(d.y, 0.015, 1.0);',
  '  float zig = (sin(y * 15.0 + uBoltSeed * 6.1) * 0.032 + sin(y * 37.0 + uBoltSeed * 2.3) * 0.015) * (0.35 + y);',
  '  float boltAz = uBoltAzimuth + zig * 2.4;',
  '  float bd = atan(sin(az - boltAz), cos(az - boltAz));',
  '  float core = exp(-(bd * bd) / 0.00016);',
  '  float halo = exp(-(bd * bd) / 0.0045);',
  '  float along = smoothstep(0.02, 0.12, y) * smoothstep(1.0, 0.55, y);',
  '  float branchAz = boltAz + (y - 0.42) * 0.34 * step(0.42, y) + 0.045 * sin(y * 53.0 + uBoltSeed * 9.0);',
  '  float brd = atan(sin(az - branchAz), cos(az - branchAz));',
  '  float branch = exp(-(brd * brd) / 0.00012) * smoothstep(0.42, 0.52, y) * smoothstep(0.95, 0.78, y) * 0.6;',
  '  float bolt = (core * 2.4 + halo * 0.5 + branch) * along * uBolt * step(0.0, d.y);',
  '  col += uBoltColor * bolt * 2.6;',
  '  col += uFlashColor * (azGlow * 0.42 + 0.08) * uFlash * (0.30 + 0.70 * smoothstep(-0.25, 0.9, d.y));',
  '  col *= smoothstep(-0.35, 0.05, d.y) * 0.75 + 0.25;',
  '  gl_FragColor = vec4(col, 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

export const RIPPLE_SHADER_SOURCES = Object.freeze({
  rippleVertex: RIPPLE_VERTEX_SHADER, rippleFragment: RIPPLE_FRAGMENT_SHADER,
  skyVertex: SKY_VERTEX_SHADER, skyFragment: SKY_FRAGMENT_SHADER,
});

export function normalizeRippleOptions(opts) {
  const label = 'darkchoco_destruction_weather_v49.createRainRipplesLightning';
  const input = assertOptionKeys(opts, RIPPLE_OPTION_KEYS, label);
  const out = Object.assign({}, RIPPLE_DEFAULTS);
  out.parent = null; out.directionalLight = null; out.onStrike = null; out.rippleColor = null;
  if (hasOwn(input, 'parent') && input.parent !== null && input.parent !== undefined) {
    if (typeof input.parent !== 'object' || typeof input.parent.add !== 'function') throw new TypeError(label + ': parent 는 Object3D 여야 합니다');
    out.parent = input.parent;
  }
  if (hasOwn(input, 'preset')) {
    if (typeof input.preset !== 'string' || !hasOwn(RIPPLE_WEATHER, input.preset)) throw new TypeError(label + ': 알 수 없는 preset ' + input.preset);
    out.preset = input.preset;
  }
  for (const k of ['width', 'depth', 'centerX', 'centerZ', 'groundY', 'seed', 'intensity', 'puddleStrength', 'cellSize', 'rippleSpeed', 'skyRadius', 'skyCenterY', 'lightningMin', 'lightningMax', 'firstStrike', 'lightBoost']) {
    if (hasOwn(input, k)) out[k] = readNumRange(input[k], RIPPLE_RANGES[k], k, label);
  }
  if (out.lightningMax < out.lightningMin) throw new RangeError(label + ': lightningMax 는 lightningMin 이상이어야 합니다');
  for (const k of ['baseSkyColor', 'flashColor', 'boltColor', 'wetBaseColor', 'puddleColor']) {
    if (hasOwn(input, k)) readHexColor(input[k], k, label);
    out[k] = hexToLinear(out[k]);
  }
  if (hasOwn(input, 'rippleColor')) out.rippleColor = input.rippleColor === null ? null : readHexColor(input.rippleColor, 'rippleColor', label);
  if (hasOwn(input, 'sky')) {
    if (typeof input.sky !== 'boolean') throw new TypeError(label + ': sky 는 boolean 이어야 합니다');
    out.sky = input.sky;
  }
  if (hasOwn(input, 'directionalLight') && input.directionalLight !== null && input.directionalLight !== undefined) {
    const dl = input.directionalLight;
    if (typeof dl !== 'object' || dl.isDirectionalLight !== true || !isFiniteNum(dl.intensity)) {
      throw new TypeError(label + ': directionalLight 는 THREE.DirectionalLight 여야 합니다');
    }
    out.directionalLight = dl;
  }
  if (hasOwn(input, 'onStrike')) {
    if (input.onStrike !== null && typeof input.onStrike !== 'function') throw new TypeError(label + ': onStrike 는 함수여야 합니다');
    out.onStrike = input.onStrike || null;
  }
  return out;
}

function cloneRippleMix(m) {
  return {
    rippleOpacity: m.rippleOpacity, rippleRate: m.rippleRate, rippleSize: m.rippleSize,
    wetness: m.wetness, puddle: m.puddle, thunder: m.thunder,
    rippleColor: [m.rippleColor[0], m.rippleColor[1], m.rippleColor[2]],
  };
}
function mixFromWeatherPreset(key) {
  const p = RIPPLE_WEATHER[key];
  return {
    rippleOpacity: p.rippleOpacity, rippleRate: p.rippleRate, rippleSize: p.rippleSize,
    wetness: p.wetness, puddle: p.puddle, thunder: p.thunder,
    rippleColor: hexToLinear(p.rippleColor),
  };
}

export function createRainRipplesLightning(THREE, opts) {
  const label = 'darkchoco_destruction_weather_v49.createRainRipplesLightning';
  assertThree(THREE,
    ['Group', 'Mesh', 'PlaneGeometry', 'SphereGeometry', 'ShaderMaterial', 'Vector3', 'Color'],
    ['NormalBlending', 'BackSide', 'DoubleSide'], label);
  const o = normalizeRippleOptions(opts);
  const reg = makeRegistry();

  const group = new THREE.Group();
  group.name = 'v49_rain_ripples_lightning';
  if (o.parent) o.parent.add(group);

  /* ── ① 리플 평면 ── */
  const rippleGeo = reg.geo(new THREE.PlaneGeometry(o.width, o.depth, 1, 1));
  const rippleUniforms = {
    uTime: { value: 0 },
    uSeed: { value: o.seed },
    uRippleOpacity: { value: 0 },
    uRippleRate: { value: 1 },
    uRippleSize: { value: 0.6 },
    uIntensity: { value: o.intensity },
    uWetness: { value: 0 },
    uPuddle: { value: 0 },
    uPuddleScale: { value: o.puddleStrength },
    uCellSize: { value: o.cellSize },
    uRippleSpeed: { value: o.rippleSpeed },
    uRippleColor: { value: new THREE.Color(0.7, 0.8, 0.9) },
    uPuddleColor: { value: new THREE.Color(o.puddleColor[0], o.puddleColor[1], o.puddleColor[2]) },
    uBaseColor: { value: new THREE.Color(o.wetBaseColor[0], o.wetBaseColor[1], o.wetBaseColor[2]) },
  };
  const rippleMat = reg.mat(new THREE.ShaderMaterial({
    uniforms: rippleUniforms,
    vertexShader: RIPPLE_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, RIPPLE_FRAGMENT_SHADER),
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }));
  rippleMat.name = 'v49_rain_ripple_material';
  const rippleMesh = new THREE.Mesh(rippleGeo, rippleMat);
  rippleMesh.name = 'v49_rain_ripple_mesh';
  rippleMesh.rotation.x = -PI / 2;
  rippleMesh.position.set(o.centerX, o.groundY, o.centerZ);
  rippleMesh.renderOrder = 6;
  rippleMesh.frustumCulled = false;
  group.add(rippleMesh);

  /* ── ② 번개 스카이돔 ── */
  let skyGeo = null;
  let skyMat = null;
  let skyMesh = null;
  let skyUniforms = null;
  if (o.sky) {
    skyGeo = reg.geo(new THREE.SphereGeometry(o.skyRadius, 24, 12));
    skyUniforms = {
      uBaseColor: { value: new THREE.Color(o.baseSkyColor[0], o.baseSkyColor[1], o.baseSkyColor[2]) },
      uFlashColor: { value: new THREE.Color(o.flashColor[0], o.flashColor[1], o.flashColor[2]) },
      uBoltColor: { value: new THREE.Color(o.boltColor[0], o.boltColor[1], o.boltColor[2]) },
      uFlash: { value: 0 },
      uBolt: { value: 0 },
      uBoltAzimuth: { value: 0.7 },
      uBoltSeed: { value: 3.1 },
      uTime: { value: 0 },
    };
    skyMat = reg.mat(new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: compatFragmentShader(THREE, SKY_FRAGMENT_SHADER),
      transparent: false, depthWrite: false, depthTest: true,
      side: THREE.BackSide,
    }));
    skyMat.name = 'v49_lightning_sky_material';
    skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.name = 'v49_lightning_sky_mesh';
    skyMesh.position.set(o.centerX, o.skyCenterY, o.centerZ);
    skyMesh.renderOrder = -10;
    skyMesh.frustumCulled = false;
    skyMesh.matrixAutoUpdate = false;
    skyMesh.updateMatrix();
    group.add(skyMesh);
  }

  /* ── 런타임 상태 ── */
  const dl = o.directionalLight;
  const lightBaseIntensity = dl ? dl.intensity : 0;
  let rand = makeRng(o.seed ^ 0x5bd1e995);
  let time = 0;
  let disposed = false;
  let report = null;
  let intensity = o.intensity;
  let currentKey = o.preset;
  let fromKey = o.preset;
  let targetKey = o.preset;
  let mixFrom = mixFromWeatherPreset(o.preset);
  let mixTo = mixFromWeatherPreset(o.preset);
  const mixCur = cloneRippleMix(mixTo);
  let fadeT = 1;
  let fadeDur = 1;
  let visible = true;
  const envOut = { flash: 0, bolt: 0 };
  let flashNow = 0;
  let boltNow = 0;
  let flashApplied = 0;
  const lightning = {
    active: false, age: 0, strikeTime: 0, power: 1, azimuth: 0.7, seed: 3.1, manual: false,
    nextAt: o.firstStrike, count: 0, manualCount: 0,
  };
  const statsObj = { strikes: 0, manualStrikes: 0, weatherChanges: 0 };

  function applyMixToUniforms() {
    rippleUniforms.uRippleOpacity.value = mixCur.rippleOpacity;
    rippleUniforms.uRippleRate.value = mixCur.rippleRate;
    rippleUniforms.uRippleSize.value = mixCur.rippleSize;
    rippleUniforms.uWetness.value = mixCur.wetness;
    rippleUniforms.uPuddle.value = mixCur.puddle;
    rippleUniforms.uPuddleScale.value = o.puddleStrength;
    rippleUniforms.uIntensity.value = intensity;
    const c = o.rippleColor || mixCur.rippleColor;
    rippleUniforms.uRippleColor.value.setRGB(c[0], c[1], c[2]);
  }
  applyMixToUniforms();

  function setWeather(key, fadeSec) {
    if (disposed) return false;
    if (typeof key !== 'string' || !hasOwn(RIPPLE_WEATHER, key)) return false;
    const fade = (fadeSec === undefined) ? RIPPLE_FADE_DEFAULT : fadeSec;
    if (!isFiniteNum(fade) || fade < RIPPLE_FADE_RANGE[0] || fade > RIPPLE_FADE_RANGE[1]) return false;
    mixFrom = cloneRippleMix(mixCur);
    mixTo = mixFromWeatherPreset(key);
    fromKey = targetKey;
    targetKey = key;
    statsObj.weatherChanges += 1;
    if (fade <= 0) {
      fadeDur = 0; fadeT = 1;
      mixCur.rippleOpacity = mixTo.rippleOpacity; mixCur.rippleRate = mixTo.rippleRate; mixCur.rippleSize = mixTo.rippleSize;
      mixCur.wetness = mixTo.wetness; mixCur.puddle = mixTo.puddle; mixCur.thunder = mixTo.thunder;
      mixCur.rippleColor[0] = mixTo.rippleColor[0]; mixCur.rippleColor[1] = mixTo.rippleColor[1]; mixCur.rippleColor[2] = mixTo.rippleColor[2];
      currentKey = key;
      applyMixToUniforms();
      if (mixCur.thunder > 0.05 && !lightning.active) lightning.nextAt = time + o.firstStrike;
      return true;
    }
    fadeDur = fade; fadeT = 0;
    return true;
  }

  function beginStrike(power, azimuth, seed, manual) {
    lightning.active = true;
    lightning.age = 0;
    lightning.strikeTime = time;
    lightning.power = power;
    lightning.azimuth = azimuth;
    lightning.seed = seed;
    lightning.manual = !!manual;
    lightning.count += 1;
    statsObj.strikes += 1;
    if (manual) statsObj.manualStrikes += 1;
    if (skyUniforms) {
      skyUniforms.uBoltAzimuth.value = azimuth;
      skyUniforms.uBoltSeed.value = seed;
    }
    const payload = {
      power, azimuth, seed, duration: LIGHTNING_PULSE.duration,
      manual: !!manual, time, count: lightning.count,
    };
    if (o.onStrike) {
      try { o.onStrike(payload); } catch (e) { /* 호스트 콜백 예외 격리 */ }
    }
    return payload;
  }

  function strike(strikeOpts) {
    if (disposed) return null;
    const input = assertOptionKeys(strikeOpts, ['power', 'azimuth', 'seed'], label + '.strike');
    const power = isFiniteNum(input.power) ? clamp(input.power, 0.2, 1.5) : 1.0;
    const azimuth = isFiniteNum(input.azimuth) ? clamp(input.azimuth, -PI, PI) : (rand() * TAU - PI);
    const seed = isFiniteNum(input.seed) ? input.seed : rand() * 100;
    return beginStrike(power, azimuth, seed, true);
  }

  function update(dt) {
    if (disposed) return 0;
    if (!isFiniteNum(dt) || dt < 0) return flashNow;
    const step = Math.min(dt, 0.25);
    time += step;
    rippleUniforms.uTime.value = time;
    if (skyUniforms) skyUniforms.uTime.value = time;
    // 날씨 크로스페이드
    if (fadeDur > 0 && fadeT < 1) {
      fadeT = Math.min(1, fadeT + step / fadeDur);
      const w = smoothstep01(fadeT);
      mixCur.rippleOpacity = mixFrom.rippleOpacity + (mixTo.rippleOpacity - mixFrom.rippleOpacity) * w;
      mixCur.rippleRate = mixFrom.rippleRate + (mixTo.rippleRate - mixFrom.rippleRate) * w;
      mixCur.rippleSize = mixFrom.rippleSize + (mixTo.rippleSize - mixFrom.rippleSize) * w;
      mixCur.wetness = mixFrom.wetness + (mixTo.wetness - mixFrom.wetness) * w;
      mixCur.puddle = mixFrom.puddle + (mixTo.puddle - mixFrom.puddle) * w;
      mixCur.thunder = mixFrom.thunder + (mixTo.thunder - mixFrom.thunder) * w;
      mixFnColor(mixFrom.rippleColor, mixTo.rippleColor, w, mixCur.rippleColor);
      applyMixToUniforms();
      if (fadeT >= 1) currentKey = targetKey;
    }
    // 번개 스케줄러 — 폭풍(thunder>0.05)일 때만
    const thunder = clamp(mixCur.thunder, 0, 1);
    if (thunder > 0.05) {
      if (!lightning.active && time >= lightning.nextAt) {
        beginStrike(0.55 + 0.45 * rand(), rand() * TAU - PI, rand() * 100, false);
      }
    }
    if (lightning.active) {
      lightning.age = Math.max(0, time - lightning.strikeTime);
      lightningEnvelope(lightning.age, lightning.power, envOut);
      if (lightning.age >= LIGHTNING_PULSE.duration) {
        lightning.active = false;
        envOut.flash = 0; envOut.bolt = 0;
        const ivMin = o.lightningMin; const ivMax = o.lightningMax;
        lightning.nextAt = time + ivMin + (ivMax - ivMin) * rand();
      }
    } else {
      envOut.flash = 0; envOut.bolt = 0;
    }
    const scale = lightning.active ? (lightning.manual ? 1 : thunder) : 0;
    flashNow = envOut.flash * scale;
    boltNow = envOut.bolt * (lightning.active ? (lightning.manual ? 1 : clamp(thunder * 1.2, 0, 1)) : 0);
    flashApplied = flashNow;
    if (skyUniforms) {
      skyUniforms.uFlash.value = flashNow;
      skyUniforms.uBolt.value = boltNow;
    }
    if (dl) dl.intensity = lightBaseIntensity * (1 + flashNow * o.lightBoost);
    return flashNow;
  }

  function mixFnColor(a, b, t, out) {
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
    return out;
  }

  function getFlash() {
    return {
      flash: flashNow, bolt: boltNow, applied: flashApplied, active: lightning.active, count: lightning.count,
      nextAt: lightning.nextAt, thunder: mixCur.thunder,
    };
  }
  function getWeather() {
    return {
      key: targetKey, fromKey, currentKey,
      fading: fadeDur > 0 && fadeT < 1, progress: fadeDur > 0 ? fadeT : 1,
      mix: cloneRippleMix(mixCur),
    };
  }
  function setIntensity(v) {
    if (disposed || !isFiniteNum(v)) return intensity;
    intensity = clamp(v, RIPPLE_SET_INTENSITY_RANGE[0], RIPPLE_SET_INTENSITY_RANGE[1]);
    rippleUniforms.uIntensity.value = intensity;
    return intensity;
  }
  function setVisible(v) {
    if (disposed) return visible;
    visible = !!v;
    group.visible = visible;
    return visible;
  }
  function stats() {
    let geos = 0;
    for (const g of [rippleGeo, skyGeo]) if (g) geos += 1;
    return {
      geometries: geos, materials: skyMat ? 2 : 1, meshes: skyMesh ? 2 : 1,
      drawCalls: skyMesh ? 2 : 1,
      rippleDrawCalls: 1, skyDrawCalls: skyMesh ? 1 : 0,
      triangles: 2 + (skyGeo && skyGeo.index ? skyGeo.index.count / 3 : 0),
      skyTriangles: skyGeo ? (skyGeo.index ? skyGeo.index.count / 3 : 0) : 0,
      vertices: skyGeo ? skyGeo.attributes.position.count + 4 : 4,
      time, weatherKey: targetKey, flash: flashNow, bolt: boltNow, thunder: mixCur.thunder,
      lightningActive: lightning.active, strikes: statsObj.strikes, manualStrikes: statsObj.manualStrikes,
      weatherChanges: statsObj.weatherChanges, intensity, visible,
      sky: !!skyMesh, directionalLight: !!dl, lightIntensity: dl ? dl.intensity : null,
    };
  }
  function getState() {
    return {
      disposed, time, options: o, weather: getWeather(), flash: getFlash(),
      lightning: { active: lightning.active, age: lightning.age, nextAt: lightning.nextAt, count: lightning.count },
      stats: stats(),
    };
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    let removed = false;
    if (o.parent && group.parent === o.parent) { o.parent.remove(group); removed = true; }
    group.remove(rippleMesh);
    if (skyMesh) group.remove(skyMesh);
    const geos = reg.disposeGeos();
    const mats = reg.disposeMats();
    let lightRestored = false;
    if (dl) { dl.intensity = lightBaseIntensity; lightRestored = true; }
    lightning.active = false;
    flashNow = 0; boltNow = 0;
    report = Object.freeze({
      module: MODULE_ID, kind: 'rain_ripples_lightning', disposed: true,
      geometries: geos, materials: mats, removedFromParent: removed, lightRestored,
      strikes: statsObj.strikes, weatherKey: targetKey,
      statsBefore: { weatherKey: targetKey, time },
    });
    return report;
  }

  return {
    kind: 'rain_ripples_lightning',
    group, mesh: rippleMesh, geometry: rippleGeo, material: rippleMat, uniforms: rippleUniforms,
    skyMesh, skyGeometry: skyGeo, skyMaterial: skyMat, skyUniforms,
    directionalLight: dl, lightBaseIntensity,
    options: o,
    setWeather, getWeather, strike, getFlash, setIntensity, setVisible,
    update, stats, getState, dispose,
    isDisposed: () => report !== null,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ③ SweptProjectileV49 — 선분-캡슐 스윕 충돌 + 풀링 투사체 트레일
   ════════════════════════════════════════════════════════════════════════ */
function makeSweepOut() {
  return { hit: false, t: 1, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, s: 0, dist: 0, inside: false };
}

/* 점의 이동 선분 p0→p1 과 캡슐(축 a→b · 반지름 radius)의 최초 충돌을 해석적으로 푼다.
   - out 을 재사용해 할당 0. 반환값 = out.hit(boolean).
   - 충돌 시: t(0..1) · x,y,z(충돌점) · nx,ny,nz(캡슐 표면 법선, 운동 반대 방향) · s(축 파라미터 0..1) · dist · inside(p0 가 이미 캡슐 안).
   - 미충돌 시: hit=false · t=1 · x,y,z=p1 · dist=p1 에서 캡슐까지의 거리. */
export function sweepPointCapsule(p0x, p0y, p0z, p1x, p1y, p1z, ax, ay, az, bx, by, bz, radius, out) {
  const dst = out || makeSweepOut();
  if (!(isFiniteNum(p0x) && isFiniteNum(p0y) && isFiniteNum(p0z) && isFiniteNum(p1x) && isFiniteNum(p1y) && isFiniteNum(p1z)
    && isFiniteNum(ax) && isFiniteNum(ay) && isFiniteNum(az) && isFiniteNum(bx) && isFiniteNum(by) && isFiniteNum(bz))) {
    throw new TypeError('sweepPointCapsule: 모든 좌표는 유한한 수여야 합니다');
  }
  if (!isFiniteNum(radius) || radius <= 0) throw new RangeError('sweepPointCapsule: radius 는 0 보다 큰 유한한 수여야 합니다');
  dst.hit = false; dst.t = 1; dst.x = p1x; dst.y = p1y; dst.z = p1z;
  dst.nx = 0; dst.ny = 0; dst.nz = 0; dst.s = 0; dst.dist = 0; dst.inside = false;

  const dx = p1x - p0x; const dy = p1y - p0y; const dz = p1z - p0z;
  const ex = bx - ax; const ey = by - ay; const ez = bz - az;
  const ee = ex * ex + ey * ey + ez * ez;
  const w0x = p0x - ax; const w0y = p0y - ay; const w0z = p0z - az;
  const r2 = radius * radius;
  const dd = dx * dx + dy * dy + dz * dz;

  // 1) 시작점이 이미 캡슐 안 → t = 0
  {
    const s0 = ee > 1e-12 ? clamp((w0x * ex + w0y * ey + w0z * ez) / ee, 0, 1) : 0;
    const cx = ax + ex * s0; const cy = ay + ey * s0; const cz = az + ez * s0;
    const ddx = p0x - cx; const ddy = p0y - cy; const ddz = p0z - cz;
    const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
    if (d2 <= r2) {
      const dl = Math.sqrt(d2);
      dst.hit = true; dst.t = 0; dst.x = p0x; dst.y = p0y; dst.z = p0z;
      dst.s = s0; dst.dist = dl; dst.inside = true;
      if (dl > 1e-9) { dst.nx = ddx / dl; dst.ny = ddy / dl; dst.nz = ddz / dl; }
      else {
        const mv = Math.sqrt(dd);
        if (mv > 1e-9) { dst.nx = -dx / mv; dst.ny = -dy / mv; dst.nz = -dz / mv; }
        else { dst.nx = 0; dst.ny = 1; dst.nz = 0; }
      }
      return true;
    }
  }

  let bestT = 2;
  let bestS = 0;
  let bestCX = ax; let bestCY = ay; let bestCZ = az;

  // 2) 캡슐 내부 구간(s∈[0,1]) 최근점: s(t) = (c0 + t·c1)/ee → 이차식
  if (ee > 1e-12 && dd > 1e-16) {
    const inv = 1 / ee;
    const c0 = w0x * ex + w0y * ey + w0z * ez;
    const c1 = dx * ex + dy * ey + dz * ez;
    const sX = c0 * inv; const vS = c1 * inv;
    const wx = w0x - ex * sX; const wy = w0y - ey * sX; const wz = w0z - ez * sX;
    const ux = dx - ex * vS; const uy = dy - ey * vS; const uz = dz - ez * vS;
    const A = ux * ux + uy * uy + uz * uz;
    const B = 2 * (wx * ux + wy * uy + wz * uz);
    const C = wx * wx + wy * wy + wz * wz - r2;
    if (A > 1e-16) {
      const disc = B * B - 4 * A * C;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        for (let k = 0; k < 2; k += 1) {
          const t = k === 0 ? (-B - sq) / (2 * A) : (-B + sq) / (2 * A);
          if (t < -1e-9 || t > 1 + 1e-9) continue;
          const tc = clamp(t, 0, 1);
          const s = (c0 + tc * c1) * inv;
          if (s < -1e-9 || s > 1 + 1e-9) continue;
          const sc = clamp(s, 0, 1);
          const cx = ax + ex * sc; const cy = ay + ey * sc; const cz = az + ez * sc;
          const hx = p0x + dx * tc; const hy = p0y + dy * tc; const hz = p0z + dz * tc;
          const ddx = hx - cx; const ddy = hy - cy; const ddz = hz - cz;
          const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
          if (d2 > r2 * 1.0001 + 1e-9) continue;
          if (tc < bestT) { bestT = tc; bestS = sc; bestCX = cx; bestCY = cy; bestCZ = cz; }
        }
      }
    }
  }

  // 3) 양 끝점 구체 후보 (s=0 · s=1)
  if (dd > 1e-16) {
    // 끝점 A
    {
      const B = 2 * (w0x * dx + w0y * dy + w0z * dz);
      const C = w0x * w0x + w0y * w0y + w0z * w0z - r2;
      const disc = B * B - 4 * dd * C;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        for (let k = 0; k < 2; k += 1) {
          const t = k === 0 ? (-B - sq) / (2 * dd) : (-B + sq) / (2 * dd);
          if (t < -1e-9 || t > 1 + 1e-9) continue;
          const tc = clamp(t, 0, 1);
          if (tc < bestT) { bestT = tc; bestS = 0; bestCX = ax; bestCY = ay; bestCZ = az; }
        }
      }
    }
    // 끝점 B
    {
      const wbx = w0x - ex; const wby = w0y - ey; const wbz = w0z - ez;
      const B = 2 * (wbx * dx + wby * dy + wbz * dz);
      const C = wbx * wbx + wby * wby + wbz * wbz - r2;
      const disc = B * B - 4 * dd * C;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        for (let k = 0; k < 2; k += 1) {
          const t = k === 0 ? (-B - sq) / (2 * dd) : (-B + sq) / (2 * dd);
          if (t < -1e-9 || t > 1 + 1e-9) continue;
          const tc = clamp(t, 0, 1);
          if (tc < bestT) { bestT = tc; bestS = 1; bestCX = bx; bestCY = by; bestCZ = bz; }
        }
      }
    }
  }

  if (bestT <= 1) {
    const tc = clamp(bestT, 0, 1);
    const hx = p0x + dx * tc; const hy = p0y + dy * tc; const hz = p0z + dz * tc;
    // 충돌점 기준 축 파라미터 보정(부동 오차 정리)
    let s = bestS;
    if (ee > 1e-12) s = clamp(((hx - ax) * ex + (hy - ay) * ey + (hz - az) * ez) / ee, 0, 1);
    const cx = ax + ex * s; const cy = ay + ey * s; const cz = az + ez * s;
    const ddx = hx - cx; const ddy = hy - cy; const ddz = hz - cz;
    const dl = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
    dst.hit = true; dst.t = tc; dst.x = hx; dst.y = hy; dst.z = hz;
    dst.s = s; dst.dist = dl; dst.inside = false;
    if (dl > 1e-9) { dst.nx = ddx / dl; dst.ny = ddy / dl; dst.nz = ddz / dl; }
    else {
      const mv = Math.sqrt(dd);
      if (mv > 1e-9) { dst.nx = -dx / mv; dst.ny = -dy / mv; dst.nz = -dz / mv; }
      else { dst.nx = 0; dst.ny = 1; dst.nz = 0; }
    }
    return true;
  }
  // 미충돌 — p1 에서 캡슐까지 거리 기록
  {
    const s1 = ee > 1e-12 ? clamp(((p1x - ax) * ex + (p1y - ay) * ey + (p1z - az) * ez) / ee, 0, 1) : 0;
    const cx = ax + ex * s1; const cy = ay + ey * s1; const cz = az + ez * s1;
    dst.dist = Math.hypot(p1x - cx, p1y - cy, p1z - cz);
    dst.s = s1;
  }
  return false;
}

export const SWEEP_DEFAULTS = Object.freeze({
  capacity: 96, targetCapacity: 64, trailCapacity: 96, trailSegments: 14,
  trailWidth: 0.16, trailLife: 0.3, trailColor: '#ffb057', seed: 4909, gravity: 0.0, maxDt: 0.25,
});
export const SWEEP_RANGES = Object.freeze({
  capacity: Object.freeze([8, 512]),
  targetCapacity: Object.freeze([4, 128]),
  trailCapacity: Object.freeze([8, 512]),
  trailSegments: Object.freeze([4, 32]),
  trailWidth: Object.freeze([0.02, 1.5]),
  trailLife: Object.freeze([0.05, 2.0]),
  seed: Object.freeze([0, 4294967295]),
  gravity: Object.freeze([-60, 60]),
  maxDt: Object.freeze([0.05, 0.5]),
});
export const SWEEP_OPTION_KEYS = Object.freeze([
  'parent', 'capacity', 'targetCapacity', 'trailCapacity', 'trailSegments', 'trailWidth', 'trailLife',
  'trailColor', 'seed', 'gravity', 'maxDt',
]);
export const CAPSULE_OPTION_KEYS = Object.freeze(['ax', 'ay', 'az', 'bx', 'by', 'bz', 'radius', 'meta']);
export const SPAWN_OPTION_KEYS = Object.freeze([
  'x', 'y', 'z', 'vx', 'vy', 'vz', 'radius', 'life', 'damage', 'pierce', 'owner', 'tag', 'gravity', 'trail', 'trailColor', 'trailWidth',
]);
export const SWEEP_RUNTIME_RANGES = Object.freeze({
  radius: Object.freeze([0.02, 2.0]),
  life: Object.freeze([0.05, 10.0]),
  damage: Object.freeze([0, 1000000]),
  pierce: Object.freeze([0, 8]),
  gravity: Object.freeze([-60, 60]),
  trailWidth: Object.freeze([0.02, 2.0]),
  capsuleRadius: Object.freeze([0.05, 5.0]),
});
export const CLEAR_OPTION_KEYS = Object.freeze(['capsules', 'stats']);

export function normalizeSweepOptions(opts) {
  const label = 'darkchoco_destruction_weather_v49.createSweptProjectileSystem';
  const input = assertOptionKeys(opts, SWEEP_OPTION_KEYS, label);
  const out = Object.assign({}, SWEEP_DEFAULTS);
  out.parent = null;
  if (hasOwn(input, 'parent') && input.parent !== null && input.parent !== undefined) {
    if (typeof input.parent !== 'object' || typeof input.parent.add !== 'function') throw new TypeError(label + ': parent 는 Object3D 여야 합니다');
    out.parent = input.parent;
  }
  for (const k of ['capacity', 'targetCapacity', 'trailCapacity', 'trailSegments']) {
    if (hasOwn(input, k)) out[k] = readIntRange(input[k], SWEEP_RANGES[k], k, label);
  }
  for (const k of ['trailWidth', 'trailLife', 'seed', 'gravity', 'maxDt']) {
    if (hasOwn(input, k)) out[k] = readNumRange(input[k], SWEEP_RANGES[k], k, label);
  }
  if (hasOwn(input, 'trailColor')) out.trailColor = readHexColor(input.trailColor, 'trailColor', label);
  else out.trailColor = hexToLinear(out.trailColor);
  return out;
}

export const TRAIL_VERTEX_SHADER = [
  'attribute vec3 aTangent;',
  'attribute vec3 aColor;',
  'attribute float aAlpha;',
  'attribute float aSide;',
  'attribute float aWidth;',
  'varying vec3 vColor;',
  'varying float vAlpha;',
  'varying float vSide;',
  'void main() {',
  '  vec3 t = aTangent;',
  '  float tl = length(t);',
  '  t = tl > 1e-5 ? t / tl : vec3(1.0, 0.0, 0.0);',
  '  vec3 viewDir = cameraPosition - position;',
  '  vec3 sideVec = cross(t, viewDir);',
  '  float sl = length(sideVec);',
  '  sideVec = sl > 1e-5 ? sideVec / sl : vec3(0.0, 0.0, 1.0);',
  '  vec3 wp = position + sideVec * (aSide * aWidth * 0.5);',
  '  vColor = aColor; vAlpha = aAlpha; vSide = aSide;',
  '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
  '}',
].join('\n');

export const TRAIL_FRAGMENT_SHADER = [
  'varying vec3 vColor;',
  'varying float vAlpha;',
  'varying float vSide;',
  'void main() {',
  '  float edge = max(1.0 - vSide * vSide, 0.0);',
  '  float core = smoothstep(0.55, 0.0, abs(vSide));',
  '  float a = vAlpha * pow(edge, 1.25);',
  '  if (a <= 0.002) discard;',
  '  vec3 col = vColor * (0.55 + 0.38 * core) + vec3(0.9, 0.95, 1.0) * core * 0.16;',
  '  gl_FragColor = vec4(col, a);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

export const TRAIL_SHADER_SOURCES = Object.freeze({ vertex: TRAIL_VERTEX_SHADER, fragment: TRAIL_FRAGMENT_SHADER });

export function createSweptProjectileSystem(THREE, opts) {
  const label = 'darkchoco_destruction_weather_v49.createSweptProjectileSystem';
  assertThree(THREE,
    ['Group', 'Mesh', 'BufferGeometry', 'BufferAttribute', 'ShaderMaterial', 'Color'],
    ['AdditiveBlending', 'DoubleSide'], label);
  const o = normalizeSweepOptions(opts);
  const reg = makeRegistry();
  const capacity = o.capacity;
  const targetCap = o.targetCapacity;
  const trailCap = o.trailCapacity;
  const trailSeg = o.trailSegments;
  const maskWords = Math.ceil(targetCap / 32);

  const group = new THREE.Group();
  group.name = 'v49_swept_projectiles';
  if (o.parent) o.parent.add(group);

  /* ── 캡슐 타깃 풀 ── */
  const cActive = new Uint8Array(targetCap);
  const cAx = new Float32Array(targetCap); const cAy = new Float32Array(targetCap); const cAz = new Float32Array(targetCap);
  const cBx = new Float32Array(targetCap); const cBy = new Float32Array(targetCap); const cBz = new Float32Array(targetCap);
  const cRad = new Float32Array(targetCap);
  const cMeta = new Array(targetCap).fill(null);

  /* ── 투사체 풀 ── */
  const pActive = new Uint8Array(capacity);
  const pX = new Float32Array(capacity); const pY = new Float32Array(capacity); const pZ = new Float32Array(capacity);
  const pVX = new Float32Array(capacity); const pVY = new Float32Array(capacity); const pVZ = new Float32Array(capacity);
  const pRadius = new Float32Array(capacity); const pLife = new Float32Array(capacity); const pGrav = new Float32Array(capacity);
  const pDamage = new Float32Array(capacity); const pPierce = new Uint8Array(capacity);
  const pOwners = new Array(capacity).fill(null); const pTags = new Array(capacity).fill(null);
  const pTrail = new Int16Array(capacity).fill(-1);
  const pMask = new Uint32Array(capacity * maskWords);

  /* ── 트레일 링 버퍼 풀 ── */
  const tActive = new Uint8Array(trailCap);
  const tHead = new Uint8Array(trailCap);
  const tCount = new Uint8Array(trailCap);
  const tWidth = new Float32Array(trailCap);
  const tColor = new Float32Array(trailCap * 3);
  const nodeTotal = trailCap * trailSeg;
  const nX = new Float32Array(nodeTotal); const nY = new Float32Array(nodeTotal); const nZ = new Float32Array(nodeTotal);
  const nBirth = new Float32Array(nodeTotal);

  /* ── 리본 트레일 메시 (1드로우콜) ── */
  const VERTS_PER_TRAIL = (trailSeg - 1) * 6;
  const MAX_VERTS = trailCap * VERTS_PER_TRAIL;
  const tPos = new Float32Array(MAX_VERTS * 3);
  const tTan = new Float32Array(MAX_VERTS * 3);
  const tColArr = new Float32Array(MAX_VERTS * 3);
  const tAlpha = new Float32Array(MAX_VERTS);
  const tSide = new Float32Array(MAX_VERTS);
  const tWidthArr = new Float32Array(MAX_VERTS);
  const trailGeo = reg.geo(new THREE.BufferGeometry());
  const posAttr = new THREE.BufferAttribute(tPos, 3);
  const tanAttr = new THREE.BufferAttribute(tTan, 3);
  const colAttr = new THREE.BufferAttribute(tColArr, 3);
  const alphaAttr = new THREE.BufferAttribute(tAlpha, 1);
  const sideAttr = new THREE.BufferAttribute(tSide, 1);
  const widthAttr = new THREE.BufferAttribute(tWidthArr, 1);
  for (const a of [posAttr, tanAttr, colAttr, alphaAttr, sideAttr, widthAttr]) {
    if (typeof a.setUsage === 'function' && typeof THREE.DynamicDrawUsage === 'number') a.setUsage(THREE.DynamicDrawUsage);
  }
  trailGeo.setAttribute('position', posAttr);
  trailGeo.setAttribute('aTangent', tanAttr);
  trailGeo.setAttribute('aColor', colAttr);
  trailGeo.setAttribute('aAlpha', alphaAttr);
  trailGeo.setAttribute('aSide', sideAttr);
  trailGeo.setAttribute('aWidth', widthAttr);
  trailGeo.setDrawRange(0, 0);
  const trailMat = reg.mat(new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: TRAIL_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, TRAIL_FRAGMENT_SHADER),
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  trailMat.name = 'v49_projectile_trail_material';
  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.name = 'v49_projectile_trail_mesh';
  trailMesh.frustumCulled = false;
  trailMesh.matrixAutoUpdate = false;
  trailMesh.renderOrder = 995;
  trailMesh.visible = false;
  group.add(trailMesh);

  /* ── 스크래치 ── */
  const sweepOut = makeSweepOut();
  const bestOut = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  const hitEvent = {
    slot: 0, targetIndex: -1, target: null, owner: null, tag: null, damage: 0,
    x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, t: 0, remaining: 1, speed: 0,
    vx: 0, vy: 0, vz: 0, pierceLeft: 0, killed: false,
  };
  const sNodeX = new Float32Array(trailSeg); const sNodeY = new Float32Array(trailSeg); const sNodeZ = new Float32Array(trailSeg);
  const sNodeA = new Float32Array(trailSeg); const sNodeW = new Float32Array(trailSeg);
  const tmpCol = new THREE.Color();

  let time = 0;
  let activeCount = 0;
  let usedVerts = 0;
  let disposed = false;
  let report = null;
  const statsObj = { spawned: 0, rejected: 0, hits: 0, killed: 0, expired: 0, spawnRejectedBad: 0 };

  function activeCapsuleCount() {
    let n = 0; for (let i = 0; i < targetCap; i += 1) if (cActive[i]) n += 1; return n;
  }
  function activeTrailCount() {
    let n = 0; for (let i = 0; i < trailCap; i += 1) if (tActive[i]) n += 1; return n;
  }

  /* ── 캡슐 관리 ── */
  function readCapsuleFields(input, base, partial) {
    const out = {};
    const keys = ['ax', 'ay', 'az', 'bx', 'by', 'bz'];
    for (const k of keys) {
      if (hasOwn(input, k)) {
        if (!isFiniteNum(input[k])) throw new TypeError(label + ': ' + k + ' 는 유한한 수여야 합니다');
        out[k] = input[k];
      } else if (!partial) {
        throw new TypeError(label + ': ' + k + ' 가 필요합니다');
      } else {
        out[k] = base[k];
      }
    }
    if (hasOwn(input, 'radius')) {
      out.radius = readNumRange(input.radius, SWEEP_RUNTIME_RANGES.capsuleRadius, 'radius', label);
    } else if (!partial) {
      throw new TypeError(label + ': radius 가 필요합니다');
    } else {
      out.radius = base.radius;
    }
    out.meta = hasOwn(input, 'meta') ? input.meta : (partial ? base.meta : null);
    return out;
  }

  function addCapsule(spec) {
    if (disposed) return -1;
    const input = assertOptionKeys(spec, CAPSULE_OPTION_KEYS, label + '.addCapsule');
    const f = readCapsuleFields(input, null, false);
    let slot = -1;
    for (let i = 0; i < targetCap; i += 1) if (cActive[i] === 0) { slot = i; break; }
    if (slot < 0) return -1;
    cActive[slot] = 1;
    cAx[slot] = f.ax; cAy[slot] = f.ay; cAz[slot] = f.az;
    cBx[slot] = f.bx; cBy[slot] = f.by; cBz[slot] = f.bz;
    cRad[slot] = f.radius; cMeta[slot] = f.meta;
    return slot;
  }
  function getCapsule(index) {
    if (!isInt(index) || index < 0 || index >= targetCap || !cActive[index]) return null;
    return Object.freeze({ index, ax: cAx[index], ay: cAy[index], az: cAz[index], bx: cBx[index], by: cBy[index], bz: cBz[index], radius: cRad[index], meta: cMeta[index] });
  }
  function updateCapsule(index, spec) {
    if (disposed || !isInt(index) || index < 0 || index >= targetCap || !cActive[index]) return false;
    const input = assertOptionKeys(spec, CAPSULE_OPTION_KEYS, label + '.updateCapsule');
    const base = { ax: cAx[index], ay: cAy[index], az: cAz[index], bx: cBx[index], by: cBy[index], bz: cBz[index], radius: cRad[index], meta: cMeta[index] };
    const f = readCapsuleFields(input, base, true);
    cAx[index] = f.ax; cAy[index] = f.ay; cAz[index] = f.az;
    cBx[index] = f.bx; cBy[index] = f.by; cBz[index] = f.bz;
    cRad[index] = f.radius; cMeta[index] = f.meta;
    return true;
  }
  function removeCapsule(index) {
    if (disposed || !isInt(index) || index < 0 || index >= targetCap || !cActive[index]) return false;
    cActive[index] = 0; cMeta[index] = null;
    return true;
  }
  function clearCapsules() {
    if (disposed) return 0;
    let n = 0;
    for (let i = 0; i < targetCap; i += 1) { if (cActive[i]) { cActive[i] = 0; cMeta[i] = null; n += 1; } }
    return n;
  }

  /* ── 트레일 ── */
  function allocTrailSlot() {
    for (let t = 0; t < trailCap; t += 1) {
      if (tActive[t] === 0) { tActive[t] = 1; tHead[t] = 0; tCount[t] = 0; return t; }
    }
    return -1;
  }
  function trailPush(tslot, x, y, z, birth) {
    const base = tslot * trailSeg;
    if (tCount[tslot] > 0) {
      const lastIdx = (tHead[tslot] - 1 + trailSeg) % trailSeg;
      const li = base + lastIdx;
      const ddx = nX[li] - x; const ddy = nY[li] - y; const ddz = nZ[li] - z;
      if (ddx * ddx + ddy * ddy + ddz * ddz < 0.0009) { nX[li] = x; nY[li] = y; nZ[li] = z; return; }
    }
    const w = base + tHead[tslot];
    nX[w] = x; nY[w] = y; nZ[w] = z; nBirth[w] = birth;
    tHead[tslot] = (tHead[tslot] + 1) % trailSeg;
    if (tCount[tslot] < trailSeg) tCount[tslot] += 1;
  }

  /* ── 스폰 ── */
  function spawn(spawnOpts) {
    if (disposed) return -1;
    const input = assertOptionKeys(spawnOpts, SPAWN_OPTION_KEYS, label + '.spawn');
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) {
      if (!hasOwn(input, k) || !isFiniteNum(input[k])) throw new TypeError(label + '.spawn: ' + k + ' 는 유한한 수여야 합니다');
    }
    const radius = hasOwn(input, 'radius') ? readNumRange(input.radius, SWEEP_RUNTIME_RANGES.radius, 'radius', label + '.spawn') : 0.12;
    const life = hasOwn(input, 'life') ? readNumRange(input.life, SWEEP_RUNTIME_RANGES.life, 'life', label + '.spawn') : 2.0;
    const damage = hasOwn(input, 'damage') ? readNumRange(input.damage, SWEEP_RUNTIME_RANGES.damage, 'damage', label + '.spawn') : 10;
    let pierce = 0;
    if (hasOwn(input, 'pierce')) pierce = readIntRange(input.pierce, SWEEP_RUNTIME_RANGES.pierce, 'pierce', label + '.spawn');
    const grav = hasOwn(input, 'gravity') ? readNumRange(input.gravity, SWEEP_RUNTIME_RANGES.gravity, 'gravity', label + '.spawn') : o.gravity;
    let trailOn = true;
    if (hasOwn(input, 'trail')) {
      if (typeof input.trail !== 'boolean') throw new TypeError(label + '.spawn: trail 은 boolean 이어야 합니다');
      trailOn = input.trail;
    }
    const trailColor = hasOwn(input, 'trailColor') ? readHexColor(input.trailColor, 'trailColor', label + '.spawn') : o.trailColor;
    const trailWidth = hasOwn(input, 'trailWidth') ? readNumRange(input.trailWidth, SWEEP_RUNTIME_RANGES.trailWidth, 'trailWidth', label + '.spawn') : o.trailWidth;
    let slot = -1;
    for (let i = 0; i < capacity; i += 1) if (pActive[i] === 0) { slot = i; break; }
    if (slot < 0) { statsObj.rejected += 1; return -1; }
    pActive[slot] = 1;
    pX[slot] = input.x; pY[slot] = input.y; pZ[slot] = input.z;
    pVX[slot] = input.vx; pVY[slot] = input.vy; pVZ[slot] = input.vz;
    pRadius[slot] = radius; pLife[slot] = life; pGrav[slot] = grav; pDamage[slot] = damage; pPierce[slot] = pierce;
    pOwners[slot] = hasOwn(input, 'owner') ? input.owner : null;
    pTags[slot] = hasOwn(input, 'tag') ? input.tag : null;
    for (let w = 0; w < maskWords; w += 1) pMask[slot * maskWords + w] = 0;
    pTrail[slot] = -1;
    if (trailOn) {
      const tslot = allocTrailSlot();
      if (tslot >= 0) {
        pTrail[slot] = tslot;
        tWidth[tslot] = trailWidth;
        tColor[tslot * 3] = trailColor[0]; tColor[tslot * 3 + 1] = trailColor[1]; tColor[tslot * 3 + 2] = trailColor[2];
        trailPush(tslot, input.x, input.y, input.z, time);
      }
    }
    statsObj.spawned += 1;
    return slot;
  }

  /* ── 트레일 리본 렌더 ── */
  function renderTrails() {
    let v = 0;
    const lifeSpan = o.trailLife;
    for (let ts = 0; ts < trailCap; ts += 1) {
      if (!tActive[ts]) continue;
      const base = ts * trailSeg;
      let n = 0;
      for (let k = 0; k < tCount[ts]; k += 1) {
        const idx = (tHead[ts] - 1 - k + trailSeg * 2) % trailSeg;
        const bi = base + idx;
        const age = time - nBirth[bi];
        if (age > lifeSpan || age < -1e-6) break;
        const lifeN = clamp(1 - age / lifeSpan, 0, 1);
        sNodeX[n] = nX[bi]; sNodeY[n] = nY[bi]; sNodeZ[n] = nZ[bi];
        sNodeA[n] = Math.pow(lifeN, 1.35);
        sNodeW[n] = tWidth[ts] * (0.35 + 0.65 * lifeN);
        n += 1;
      }
      if (n === 0) { tActive[ts] = 0; tCount[ts] = 0; continue; }
      if (n < 2) continue;
      const cr = tColor[ts * 3]; const cg = tColor[ts * 3 + 1]; const cb = tColor[ts * 3 + 2];
      for (let q = 0; q < n - 1; q += 1) {
        const xa = sNodeX[q]; const ya = sNodeY[q]; const za = sNodeZ[q];
        const xb = sNodeX[q + 1]; const yb = sNodeY[q + 1]; const zb = sNodeZ[q + 1];
        let tx = xb - xa; let ty = yb - ya; let tz = zb - za;
        const tl = Math.hypot(tx, ty, tz);
        if (tl < 1e-6) continue;
        tx /= tl; ty /= tl; tz /= tl;
        const aa = sNodeA[q]; const ab = sNodeA[q + 1];
        const wa = sNodeW[q]; const wb = sNodeW[q + 1];
        // 두 삼각형 6정점 — (A,-1) (A,+1) (B,-1) / (A,+1) (B,+1) (B,-1)
        const seqX = [xa, xa, xb, xa, xb, xb];
        const seqY = [ya, ya, yb, ya, yb, yb];
        const seqZ = [za, za, zb, za, zb, zb];
        const seqS = [-1, 1, -1, 1, 1, -1];
        const seqA = [aa, aa, ab, aa, ab, ab];
        const seqW = [wa, wa, wb, wa, wb, wb];
        for (let c = 0; c < 6; c += 1) {
          if (v >= MAX_VERTS) break;
          const o3 = v * 3;
          tPos[o3] = seqX[c]; tPos[o3 + 1] = seqY[c]; tPos[o3 + 2] = seqZ[c];
          tTan[o3] = tx; tTan[o3 + 1] = ty; tTan[o3 + 2] = tz;
          tColArr[o3] = cr; tColArr[o3 + 1] = cg; tColArr[o3 + 2] = cb;
          tAlpha[v] = seqA[c]; tSide[v] = seqS[c]; tWidthArr[v] = seqW[c];
          v += 1;
        }
      }
    }
    usedVerts = v;
    if (v > 0) {
      trailGeo.setDrawRange(0, v);
      posAttr.needsUpdate = true; tanAttr.needsUpdate = true; colAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true; sideAttr.needsUpdate = true; widthAttr.needsUpdate = true;
      trailMesh.visible = true;
    } else {
      trailGeo.setDrawRange(0, 0);
      trailMesh.visible = false;
    }
  }

  /* ── 메인 스텝 ── */
  function update(dt, onHit) {
    if (disposed) return 0;
    if (!isFiniteNum(dt) || dt < 0) return activeCount;
    const step = Math.min(dt, o.maxDt);
    time += step;
    let active = 0;
    for (let i = 0; i < capacity; i += 1) {
      if (!pActive[i]) continue;
      const life = pLife[i] - step;
      pVY[i] -= pGrav[i] * step;
      const x0 = pX[i]; const y0 = pY[i]; const z0 = pZ[i];
      const vx = pVX[i]; const vy = pVY[i]; const vz = pVZ[i];
      const x1 = x0 + vx * step; const y1 = y0 + vy * step; const z1 = z0 + vz * step;
      let killed = false;
      let curX = x0; let curY = y0; let curZ = z0;
      let startT = 0;
      let pierce = pPierce[i];
      let finalX = x1; let finalY = y1; let finalZ = z1;
      const maskBase = i * maskWords;
      for (let it = 0; it < 12; it += 1) {
        let bestT = 2; let bestIdx = -1;
        for (let k = 0; k < targetCap; k += 1) {
          if (!cActive[k]) continue;
          if ((pMask[maskBase + (k >> 5)] & (1 << (k & 31))) !== 0) continue;
          if (sweepPointCapsule(curX, curY, curZ, x1, y1, z1, cAx[k], cAy[k], cAz[k], cBx[k], cBy[k], cBz[k], cRad[k] + pRadius[i], sweepOut)) {
            if (sweepOut.t < bestT) {
              bestT = sweepOut.t;
              bestIdx = k;
              bestOut.t = sweepOut.t;
              bestOut.x = sweepOut.x; bestOut.y = sweepOut.y; bestOut.z = sweepOut.z;
              bestOut.nx = sweepOut.nx; bestOut.ny = sweepOut.ny; bestOut.nz = sweepOut.nz;
            }
          }
        }
        if (bestIdx < 0) break;
        const frameT = startT + (1 - startT) * bestT;
        const ix = bestOut.x; const iy = bestOut.y; const iz = bestOut.z;
        hitEvent.slot = i;
        hitEvent.targetIndex = bestIdx;
        hitEvent.target = cMeta[bestIdx];
        hitEvent.owner = pOwners[i];
        hitEvent.tag = pTags[i];
        hitEvent.damage = pDamage[i];
        hitEvent.x = ix; hitEvent.y = iy; hitEvent.z = iz;
        hitEvent.nx = bestOut.nx; hitEvent.ny = bestOut.ny; hitEvent.nz = bestOut.nz;
        hitEvent.t = frameT;
        hitEvent.remaining = 1 - frameT;
        hitEvent.speed = Math.hypot(vx, vy, vz);
        hitEvent.vx = vx; hitEvent.vy = vy; hitEvent.vz = vz;
        hitEvent.pierceLeft = pierce;
        hitEvent.killed = pierce <= 0;
        statsObj.hits += 1;
        if (typeof onHit === 'function') {
          try { onHit(hitEvent); } catch (e) { /* 호스트 콜백 예외 격리 */ }
        }
        if (pierce > 0) {
          pierce -= 1;
          pPierce[i] = pierce;
          pMask[maskBase + (bestIdx >> 5)] |= (1 << (bestIdx & 31));
          startT = frameT;
          const rdx = x1 - ix; const rdy = y1 - iy; const rdz = z1 - iz;
          const rl = Math.hypot(rdx, rdy, rdz);
          if (rl > 1e-9) { const eps = 1e-4 / rl; curX = ix + rdx * eps; curY = iy + rdy * eps; curZ = iz + rdz * eps; }
          else { curX = ix; curY = iy; curZ = iz; }
          continue;
        }
        killed = true;
        finalX = ix; finalY = iy; finalZ = iz;
        break;
      }
      if (killed) {
        pX[i] = finalX; pY[i] = finalY; pZ[i] = finalZ;
        if (pTrail[i] >= 0) trailPush(pTrail[i], finalX, finalY, finalZ, time);
        pActive[i] = 0; pOwners[i] = null; pTags[i] = null; pTrail[i] = -1;
        statsObj.killed += 1;
        continue;
      }
      pX[i] = x1; pY[i] = y1; pZ[i] = z1;
      pLife[i] = life;
      if (life <= 0) {
        if (pTrail[i] >= 0) trailPush(pTrail[i], x1, y1, z1, time);
        pActive[i] = 0; pOwners[i] = null; pTags[i] = null; pTrail[i] = -1;
        statsObj.expired += 1;
        continue;
      }
      if (pTrail[i] >= 0) trailPush(pTrail[i], x1, y1, z1, time);
      active += 1;
    }
    activeCount = active;
    renderTrails();
    return active;
  }

  function getProjectile(i) {
    if (!isInt(i) || i < 0 || i >= capacity || !pActive[i]) return null;
    return Object.freeze({
      slot: i, x: pX[i], y: pY[i], z: pZ[i], vx: pVX[i], vy: pVY[i], vz: pVZ[i],
      radius: pRadius[i], life: pLife[i], damage: pDamage[i], pierce: pPierce[i],
      owner: pOwners[i], tag: pTags[i], trail: pTrail[i],
    });
  }
  function clear(clearOpts) {
    if (disposed) return;
    const input = assertOptionKeys(clearOpts, CLEAR_OPTION_KEYS, label + '.clear');
    for (let i = 0; i < capacity; i += 1) { pActive[i] = 0; pOwners[i] = null; pTags[i] = null; pTrail[i] = -1; pPierce[i] = 0; }
    for (let t = 0; t < trailCap; t += 1) { tActive[t] = 0; tHead[t] = 0; tCount[t] = 0; }
    activeCount = 0; usedVerts = 0;
    trailGeo.setDrawRange(0, 0);
    trailMesh.visible = false;
    if (input.capsules !== false) clearCapsules();
    if (input.stats === true) { statsObj.spawned = 0; statsObj.rejected = 0; statsObj.hits = 0; statsObj.killed = 0; statsObj.expired = 0; }
    time = 0;
  }

  function stats() {
    return {
      capacity, targetCapacity: targetCap, trailCapacity: trailCap, trailSegments: trailSeg,
      activeProjectiles: activeCount, capsules: activeCapsuleCount(),
      activeTrails: activeTrailCount(), trailQuads: usedVerts / 6, trailVertices: usedVerts,
      spawned: statsObj.spawned, rejected: statsObj.rejected, hits: statsObj.hits, killed: statsObj.killed, expired: statsObj.expired,
      drawCalls: trailMesh.visible ? 1 : 0, time,
    };
  }
  function getState() {
    return { disposed, time, options: o, stats: stats() };
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    let removed = false;
    if (o.parent && group.parent === o.parent) { o.parent.remove(group); removed = true; }
    group.remove(trailMesh);
    const geos = reg.disposeGeos();
    const mats = reg.disposeMats();
    pActive.fill(0); tActive.fill(0); cActive.fill(0);
    for (let i = 0; i < capacity; i += 1) { pOwners[i] = null; pTags[i] = null; pTrail[i] = -1; }
    for (let i = 0; i < targetCap; i += 1) cMeta[i] = null;
    activeCount = 0; usedVerts = 0;
    report = Object.freeze({
      module: MODULE_ID, kind: 'swept_projectile', disposed: true,
      geometries: geos, materials: mats, removedFromParent: removed,
      capacity, targetCapacity: targetCap, spawned: statsObj.spawned, hits: statsObj.hits,
    });
    return report;
  }

  return {
    kind: 'swept_projectile',
    group, trailMesh, trailGeometry: trailGeo, trailMaterial: trailMat, options: o,
    capacity, targetCapacity: targetCap,
    addCapsule, updateCapsule, removeCapsule, clearCapsules, capsuleCount: activeCapsuleCount, getCapsule,
    spawn, update, getProjectile, clear, stats, getState, dispose,
    sweepOut,
    isDisposed: () => report !== null,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   패키지 묶음 · 기본 내보내기
   ════════════════════════════════════════════════════════════════════════ */
export const DestructiblePropsV49 = Object.freeze({
  createDestructibleProps, buildShardGeometry, normalizeDestructionOptions,
  DESTRUCT_PROP_KINDS, DESTRUCT_KIND_IDS, DESTRUCT_PROPS, DESTRUCTION_DEFAULTS, DESTRUCTION_RANGES,
  FRAGMENT_COUNT_RANGE,
});
export const RainRipplesLightningV49 = Object.freeze({
  createRainRipplesLightning, normalizeRippleOptions, lightningEnvelope, sampleLightningFlash, sampleLightningBolt,
  RIPPLE_WEATHER_KEYS, RIPPLE_WEATHER, RIPPLE_DEFAULTS, RIPPLE_RANGES, LIGHTNING_PULSE, RIPPLE_SHADER_SOURCES,
});
export const SweptProjectileV49 = Object.freeze({
  createSweptProjectileSystem, sweepPointCapsule, normalizeSweepOptions,
  SWEEP_DEFAULTS, SWEEP_RANGES, TRAIL_SHADER_SOURCES, TRAIL_VERTEX_SHADER, TRAIL_FRAGMENT_SHADER,
});

export default Object.freeze({
  MODULE_ID, MODULE_VERSION,
  DestructiblePropsV49, RainRipplesLightningV49, SweptProjectileV49,
  createDestructibleProps, buildShardGeometry, normalizeDestructionOptions,
  createRainRipplesLightning, normalizeRippleOptions, lightningEnvelope, sampleLightningFlash, sampleLightningBolt,
  createSweptProjectileSystem, sweepPointCapsule, normalizeSweepOptions,
  DESTRUCT_PROP_KINDS, DESTRUCT_PROPS, DESTRUCTION_DEFAULTS,
  RIPPLE_WEATHER_KEYS, RIPPLE_WEATHER, RIPPLE_DEFAULTS, LIGHTNING_PULSE, RIPPLE_SHADER_SOURCES,
  SWEEP_DEFAULTS, SWEEP_RANGES, TRAIL_SHADER_SOURCES,
});

