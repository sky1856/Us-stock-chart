// darkchoco_v48_visuals.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「타겟 적 붉은 외곽선 · 실사 나무(가지·알파 잎 카드)」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 기준서: docs/DARK_SALT_STANDARD_V47.md — ⑤ 전투·안정성(타겟 적 붉은 외곽선) · ② 시야/3D 통일(실사 나무)
//
// 본편(dungeon3d.js · index.html) 무수정 · THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// 외부 텍스처 의존 0(외곽선은 GLSL, 잎 카드는 절차 DataTexture) · Three.js r147 호환 ·
// 결정론(Math.random 없음) · DOM 없음 · 색·난수 전부 시드/상수로 고정.
//
//  ■ ① createTargetOutlineHighlighter(THREE, opts) — 타겟/피격 몬스터 메시 외곽에만 붉은 실루엣
//    · BackSide 팽창 셸(법선 방향으로 thickness 만큼 부풀린 셸) + 프레넬 림 + 펄스(비정수 사인 합).
//    · 셸은 대상 메시의 자식으로 붙여 트랜스폼·골격 애니메이션을 자동 추적하고,
//      한 타겟의 모든 메시가 공유하는 ShaderMaterial 1개로 드로우콜 = 셸 수(= 대상 메시 수)만 늘린다.
//    · SkinnedMesh 는 SkinnedMesh 셸로 복제(skeleton·bindMatrix·bindMode 유지)해 스킨 변형을 따라간다.
//    · setTargets(list)/setTarget(obj) 는 diff 기반 — 유지 타겟은 셸·재질·flash 타이머를 그대로 두고,
//      빠진 타겟만 제거, 새 타겟만 부착한다(반환 = 새로 부착한 셸 수).
//    · 상위 Group 과 하위 Mesh 를 함께 넘겨도 이미 셸을 가진 메시(meshToRecord)는 Set/Map 으로 중복 제거.
//    · refresh(target) 는 명시적 재부착(장비·LOD·가시성 변경 후) — 기존 레코드를 해제하고 새로 만든다.
//    · 지원 제외: InstancedMesh(isInstancedMesh)·morph 대상(morphTargetInfluences/morphAttributes)은
//      셸을 만들지 않고 건너뛴다(스킨 변형만 지원 — 셰이더에 morph 경로 없음). getStats().skippedUnsupported 로 집계.
//    · clearTarget() · flash(target, tNow, strength) · update(t) · getTargets() · getStats()
//    · dispose() 는 소유 지오메트리(복제본)·재질만 정확히 1회 해제(멱등) — 원본 지오메트리는 건드리지 않는다.
//
//  ■ ② createRealisticTreeBuilder(THREE, opts) — 브로콜리형 구형 나무를 대체하는 실사풍 나무 생성기
//    · 참나무(oak)·소나무(pine)·자작나무(birch) 3종.
//    · 비대칭 분기 나무줄기: 시드 LCG 로 굽은 줄기·기울기·골든앵글 + 지터 가지·하위 가지를 만든 뒤
//      전 나무의 줄기·가지를 하나의 머지 BufferGeometry(버텍스 컬러 껍질 + 바람 가중 aWind)로 굽는다 → 드로우콜 1.
//    · 절차적 알파 잎 클러스터 카드: 종마다 128² RGBA DataTexture(참나무 넓은 잎 · 소나무 바늘 다발 ·
//      자작나무 작은 잎)를 수학적으로 픽셀에 찍어 만들고, 3장 교차 카드 지오메트리를 종별 InstancedMesh
//      (인스턴스 컬러 틴트)로 뿌린다 → 종 수만큼 드로우콜.
//    · 바람(GPU): 잎 인스턴스 행렬(instanceMatrix)은 build() 때 1회 정적으로 업로드하고 끝 — 매 프레임 재업로드 0.
//      종별 독립 leafCardGeometry 에 InstancedBufferAttribute vec2 aLeafWind[phase, weight] 를 1회 업로드하고
//      MeshStandardMaterial.onBeforeCompile 로 정점 셰이더에서 begin_vertex 뒤 바람 delta 를 계산한다.
//      delta 는 빌더 로컬(월드 정렬) 좌표이므로 instanceMatrix 선형부 A=mat3(instanceMatrix) 의 역변환
//      localDelta = vec3(dot(A[0],delta),dot(A[1],delta),dot(A[2],delta)) / max(1e-6, dot(A[0],A[0]))
//      로 transformed 에 적용해 회전·스케일이 찌그러지지 않는다. update(t) 는 uTime·uWindStrength·uWindHz 만 갱신.
//      줄기 trunkMaterial.onBeforeCompile 도 같은 uTime·uWindStrength·uWindHz 유니폼 객체를 공유해
//      setWind(0, hz) 이면 줄기·잎이 함께 정지한다.
//    · 프러스텀 컬링: 잎 InstancedMesh·줄기 메시 모두 frustumCulled = true. r147 Frustum 은 geometry.boundingSphere
//      만 보므로(인스턴스 행렬 미반영) 종별 카드 지오메트리에 인스턴스 배치 + 최대 바람 이동량만큼 확장한
//      boundingSphere/boundingBox 를 직접 기록한다.
//    · addTree({x,z,species,scale,rotY,seed}) → build() → update(t) → dispose().
//    · dispose() 는 지오메트리·재질·텍스처를 정확히 1회 해제(멱등), group 을 비우고 부모에서 분리.
//
//  · 입력 검증: 생성 옵션은 fail-closed(알 수 없는 키·범위 밖 값 → 예외), 런타임 입력은 무시/거부(예외 없음).
//  · 검증: qa/qa_v48_visuals.mjs (Node · 실제 r147 three.min.js)
//          qa/v48_visuals_preview.html + qa/smoke_darkchoco_v48_visuals.py (Playwright WebGL2 1920×1080 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_v48_visuals';
export const MODULE_VERSION = '48.1.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export const SEED_RANGE = Object.freeze([0, 4294967295]);

/* 결정론 LCG (mulberry32 계열) — 같은 시드 = 같은 나무·같은 잎 텍스처 */
function createRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function requireTHREE(THREE) {
  const need = ['Group', 'Mesh', 'ShaderMaterial', 'BufferGeometry', 'Color', 'Vector3', 'Matrix4', 'Quaternion', 'Euler'];
  if (!THREE || typeof THREE !== 'object' || need.some((k) => typeof THREE[k] !== 'function')) {
    throw new TypeError('darkchoco_v48_visuals: THREE (Three.js r147) 를 주입해야 합니다');
  }
}

function checkOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (!hasOwn(allowed, k)) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  }
  return input;
}

function numOpt(opts, key, spec, label) {
  if (!hasOwn(opts, key) || opts[key] === undefined) return spec.def;
  const v = opts[key];
  if (!isFiniteNum(v)) throw new TypeError(label + '.' + key + ': 유한한 숫자여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}

function intOpt(opts, key, spec, label) {
  if (!hasOwn(opts, key) || opts[key] === undefined) return spec.def;
  const v = opts[key];
  if (!isInt(v)) throw new TypeError(label + '.' + key + ': 정수여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}

function colorOpt(opts, key, spec, label) {
  if (!hasOwn(opts, key) || opts[key] === undefined) return spec.def;
  const v = opts[key];
  if (!isInt(v) || v < 0x000000 || v > 0xffffff) throw new TypeError(label + '.' + key + ': 0x000000..0xffffff 정수(hex) 여야 합니다');
  return v;
}

/* ════════════════════════════════════════════════════════════════════════
   1. 타겟 적 붉은 외곽선 (Target Outline Highlighter)
   ════════════════════════════════════════════════════════════════════════ */
export const OUTLINE_DEFAULTS = Object.freeze({
  color: 0xff2116,        // 타겟 적 붉은 외곽선
  hitColor: 0xff4526,     // 피격 순간 뜨거운 주홍빛 적광(붉은 기운 유지)
  thickness: 0.045,       // m — 셸 법선 팽창 폭
  pulseHz: 2.2,           // 초당 펄스 주기
  pulseDepth: 0.35,       // 펄스 진폭(0..0.9)
  rimPower: 2.6,          // 프레넬 림 지수
  intensity: 1.55,        // 발광 강도
  hitDuration: 0.26,      // 피격 섬광 지속(초)
  maxMeshes: 64,          // 셸 상한(드로우콜 방어)
});
export const OUTLINE_RANGES = Object.freeze({
  thickness: Object.freeze({ min: 0.005, max: 0.25 }),
  pulseHz: Object.freeze({ min: 0, max: 8 }),
  pulseDepth: Object.freeze({ min: 0, max: 0.9 }),
  rimPower: Object.freeze({ min: 1, max: 8 }),
  intensity: Object.freeze({ min: 0.2, max: 4 }),
  hitDuration: Object.freeze({ min: 0.05, max: 1.5 }),
  maxMeshes: Object.freeze({ min: 1, max: 256 }),
});
const OUTLINE_ALLOWED = OUTLINE_DEFAULTS;

export const OUTLINE_SHADER = Object.freeze({
  vertex: `#include <common>
#include <skinning_pars_vertex>
uniform float uTime;
uniform float uInflate;
uniform float uPulseHz;
uniform float uPulseDepth;
varying vec3 vViewDir;
varying vec3 vNormalV;
void main() {
  vec3 transformed = position;
  vec3 objectNormal = normal;
  #ifdef USE_SKINNING
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
  #endif
  #include <skinning_vertex>
  float pulse = 1.0 + uPulseDepth * (0.55 * sin(uTime * 6.2831853 * uPulseHz) + 0.45 * sin(uTime * 6.2831853 * uPulseHz * 1.6180339 + 1.7));
  vec3 nrm = normalize(objectNormal);
  transformed += nrm * uInflate * pulse;
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vViewDir = normalize(-mvPosition.xyz);
  vNormalV = normalize(normalMatrix * nrm);
  gl_Position = projectionMatrix * mvPosition;
}`,
  fragment: `#include <common>
uniform vec3 uColor;
uniform vec3 uHitColor;
uniform float uTime;
uniform float uPulseHz;
uniform float uPulseDepth;
uniform float uIntensity;
uniform float uRimPower;
uniform float uFlash;
varying vec3 vViewDir;
varying vec3 vNormalV;
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewDir);
  float facing = clamp(dot(-N, V), 0.0, 1.0);
  float rim = pow(1.0 - facing, max(uRimPower, 0.5));
  float pulse = 1.0 + uPulseDepth * 0.6 * sin(uTime * 6.2831853 * uPulseHz + 0.6);
  float alpha = clamp(0.16 + rim * 0.92, 0.0, 1.0);
  vec3 col = mix(uColor, uHitColor, clamp(uFlash, 0.0, 1.0) * 0.85);
  float glow = uIntensity * (0.45 + 0.8 * rim) * pulse * (1.0 + uFlash * 0.7);
  gl_FragColor = vec4(col * glow, alpha);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`,
});

/* r169(본편 벤더) 호환 — r154+ 에서 encodings_fragment 청크가 colorspace_fragment 로 바뀌었다. */
function compatOutlineFragment(THREE, src) {
  try {
    if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
      return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
    }
  } catch (e) { /* noop */ }
  return src;
}

export function normalizeOutlineOptions(opts) {
  const o = checkOptionKeys(opts, OUTLINE_ALLOWED, 'outline');
  return Object.freeze({
    color: colorOpt(o, 'color', { def: OUTLINE_DEFAULTS.color }, 'outline'),
    hitColor: colorOpt(o, 'hitColor', { def: OUTLINE_DEFAULTS.hitColor }, 'outline'),
    thickness: numOpt(o, 'thickness', { ...OUTLINE_RANGES.thickness, def: OUTLINE_DEFAULTS.thickness }, 'outline'),
    pulseHz: numOpt(o, 'pulseHz', { ...OUTLINE_RANGES.pulseHz, def: OUTLINE_DEFAULTS.pulseHz }, 'outline'),
    pulseDepth: numOpt(o, 'pulseDepth', { ...OUTLINE_RANGES.pulseDepth, def: OUTLINE_DEFAULTS.pulseDepth }, 'outline'),
    rimPower: numOpt(o, 'rimPower', { ...OUTLINE_RANGES.rimPower, def: OUTLINE_DEFAULTS.rimPower }, 'outline'),
    intensity: numOpt(o, 'intensity', { ...OUTLINE_RANGES.intensity, def: OUTLINE_DEFAULTS.intensity }, 'outline'),
    hitDuration: numOpt(o, 'hitDuration', { ...OUTLINE_RANGES.hitDuration, def: OUTLINE_DEFAULTS.hitDuration }, 'outline'),
    maxMeshes: intOpt(o, 'maxMeshes', { ...OUTLINE_RANGES.maxMeshes, def: OUTLINE_DEFAULTS.maxMeshes }, 'outline'),
  });
}

export function createTargetOutlineHighlighter(THREE, opts) {
  requireTHREE(THREE);
  const cfg = normalizeOutlineOptions(opts);
  const group = new THREE.Group();
  group.name = 'V48TargetOutline';

  const records = new Map(); // target Object3D -> { entries:[{mesh,shell,geometry}], material, flashStart, flashStrength }
  const meshToRecord = new Map(); // 셸을 가진 Mesh -> 소유 레코드 (계층 중복 선택 차단 · flash 해석)
  const ownedGeometries = new Set();
  const ownedMaterials = new Set();
  let createdGeometries = 0;
  let createdMaterials = 0;
  let shellTotal = 0;
  let skippedUnsupported = 0; // InstancedMesh · morph 대상 등 지원 제외로 건너뛴 메시 수
  let time = 0;
  let disposed = false;
  let disposeReport = null;

  function makeMaterial() {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(cfg.color) },
        uHitColor: { value: new THREE.Color(cfg.hitColor) },
        uTime: { value: 0 },
        uInflate: { value: cfg.thickness },
        uPulseHz: { value: cfg.pulseHz },
        uPulseDepth: { value: cfg.pulseDepth },
        uIntensity: { value: cfg.intensity },
        uRimPower: { value: cfg.rimPower },
        uFlash: { value: 0 },
      },
      vertexShader: OUTLINE_SHADER.vertex,
      fragmentShader: compatOutlineFragment(THREE, OUTLINE_SHADER.fragment),
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      toneMapped: false, // 톤맵 보정으로 붉은색이 흰빛으로 빠지지 않게 고정
      fog: false,
    });
    mat.name = 'V48TargetOutlineMaterial';
    ownedMaterials.add(mat);
    createdMaterials += 1;
    return mat;
  }

  function flashValueAt(rec, t) {
    if (!rec || !(rec.flashStrength > 0)) return 0;
    const age = t - rec.flashStart;
    if (age < 0 || age >= cfg.hitDuration) return 0;
    return rec.flashStrength * (1 - age / cfg.hitDuration);
  }

  function syncRecordUniforms(rec) {
    const u = rec.material.uniforms;
    u.uTime.value = time;
    u.uFlash.value = flashValueAt(rec, time);
  }

  /* 지원 제외 대상 판별 — morph 타깃은 셰이더에 경로가 없고, InstancedMesh 는 인스턴스별 셸·본인 스켈레톤 의미가 다르다 */
  function unsupportedReason(obj) {
    if (obj.isInstancedMesh === true) return 'instanced';
    const infl = obj.morphTargetInfluences;
    if (Array.isArray(infl) ? infl.length > 0 : (!!infl && typeof infl.length === 'number' && infl.length > 0)) return 'morph';
    const geo = obj.geometry;
    if (geo && geo.morphAttributes) {
      const mp = geo.morphAttributes.position;
      const mn = geo.morphAttributes.normal;
      if ((Array.isArray(mp) && mp.length > 0) || (Array.isArray(mn) && mn.length > 0)) return 'morph';
    }
    return '';
  }

  function removeRecord(target) {
    const rec = records.get(target);
    if (!rec) return 0;
    let removed = 0;
    for (const e of rec.entries) {
      if (e.shell.parent === e.mesh) e.mesh.remove(e.shell);
      else if (e.shell.parent) e.shell.parent.remove(e.shell);
      e.shell.visible = false;
      if (meshToRecord.get(e.mesh) === rec) meshToRecord.delete(e.mesh);
      if (ownedGeometries.has(e.geometry)) {
        try { e.geometry.dispose(); } catch (_) { /* 해제 예외는 dispose 보고서의 errors 로만 집계 */ }
        ownedGeometries.delete(e.geometry);
      }
      removed += 1;
    }
    shellTotal -= rec.entries.length;
    if (ownedMaterials.has(rec.material)) {
      try { rec.material.dispose(); } catch (_) { /* 무시 */ }
      ownedMaterials.delete(rec.material);
    }
    records.delete(target);
    return removed;
  }

  function buildRecord(target, claimedNow) {
    if (!target || typeof target !== 'object' || typeof target.traverse !== 'function') return null;
    const material = makeMaterial();
    const entries = [];
    let capped = false;
    target.traverse((obj) => {
      if (capped) return;
      if (shellTotal + entries.length >= cfg.maxMeshes) { capped = true; return; }
      if (!obj || obj.isMesh !== true) return;
      if (obj.visible === false) return;
      if (obj.userData && obj.userData.__v48OutlineShell === true) return;
      if (obj.userData && obj.userData.outlineSkip === true) return;
      // 이미 셸을 가진 메시(상위 Group 과 하위 Mesh 를 함께 선택해도 1개만) · 이번 호출에서 선점한 메시
      if (meshToRecord.has(obj)) return;
      if (claimedNow && claimedNow.has(obj)) return;
      const why = unsupportedReason(obj);
      if (why) { skippedUnsupported += 1; return; }
      if (!obj.geometry || !obj.geometry.attributes || !obj.geometry.attributes.position) return;
      let geometry;
      try {
        geometry = obj.geometry.clone();
      } catch (_) {
        return;
      }
      if (!geometry.attributes.normal) {
        try { geometry.computeVertexNormals(); } catch (_) { /* normal 없으면 셸 생략 */ geometry.dispose(); return; }
      }
      let shell;
      if (obj.isSkinnedMesh === true && typeof THREE.SkinnedMesh === 'function') {
        try {
          shell = new THREE.SkinnedMesh(geometry, material);
          if (obj.skeleton) shell.bind(obj.skeleton, obj.bindMatrix);
          if (obj.bindMatrixInverse && shell.bindMatrixInverse) shell.bindMatrixInverse.copy(obj.bindMatrixInverse);
          shell.bindMode = obj.bindMode || 'attached';
        } catch (_) {
          geometry.dispose();
          return;
        }
      } else {
        shell = new THREE.Mesh(geometry, material);
      }
      shell.name = 'V48OutlineShell';
      shell.userData.__v48OutlineShell = true;
      shell.frustumCulled = false;
      shell.castShadow = false;
      shell.receiveShadow = false;
      shell.renderOrder = 6;
      shell.matrixAutoUpdate = true;
      // 대상 메시의 자식(로컬 항등)으로 붙여 월드 트랜스폼·골격 변형을 그대로 따라간다.
      obj.add(shell);
      entries.push({ mesh: obj, shell, geometry });
      if (claimedNow) claimedNow.add(obj);
      ownedGeometries.add(geometry);
      createdGeometries += 1;
    });
    if (entries.length === 0) {
      if (ownedMaterials.has(material)) {
        try { material.dispose(); } catch (_) { /* 무시 */ }
        ownedMaterials.delete(material);
      }
      return null;
    }
    const rec = { target, entries, material, flashStart: -1e9, flashStrength: 0 };
    records.set(target, rec);
    for (const e of entries) meshToRecord.set(e.mesh, rec);
    shellTotal += entries.length;
    syncRecordUniforms(rec);
    return rec;
  }

  function clearTarget() {
    if (disposed) return 0;
    let removed = 0;
    for (const target of Array.from(records.keys())) removed += removeRecord(target);
    return removed;
  }

  /* diff 기반 선택 — 유지 타겟은 셸·재질·flash 타이머 그대로, 빠진 타겟만 제거, 새 타겟만 부착. 반환 = 새 셸 수 */
  function setTargets(targets) {
    if (disposed) return 0;
    const list = Array.isArray(targets) ? targets : (targets ? [targets] : []);
    const wanted = [];
    const wantedSet = new Set();
    for (const t of list) {
      if (!t || typeof t !== 'object' || typeof t.traverse !== 'function') continue;
      if (wantedSet.has(t)) continue;
      wantedSet.add(t);
      wanted.push(t);
    }
    for (const target of Array.from(records.keys())) {
      if (!wantedSet.has(target)) removeRecord(target);
    }
    const claimedNow = new Set();
    let added = 0;
    for (const t of wanted) {
      if (records.has(t)) continue;
      const rec = buildRecord(t, claimedNow);
      if (rec) added += rec.entries.length;
    }
    return added;
  }

  function setTarget(target) {
    return setTargets(target ? [target] : []);
  }

  /* 명시적 재부착 — 장비 교체·LOD/가시성 변경처럼 타겟 내부 구성이 바뀐 뒤 호출. 기존 레코드는 해제 후 재생성 */
  function refresh(target) {
    if (disposed) return 0;
    if (target === undefined || target === null) {
      const all = Array.from(records.keys());
      for (const t of all) removeRecord(t);
      const claimedNow = new Set();
      let added = 0;
      for (const t of all) {
        const rec = buildRecord(t, claimedNow);
        if (rec) added += rec.entries.length;
      }
      return added;
    }
    if (typeof target !== 'object' || typeof target.traverse !== 'function') return 0;
    removeRecord(target);
    const rec = buildRecord(target);
    return rec ? rec.entries.length : 0;
  }

  function flash(target, tNow, strength) {
    if (disposed) return 0;
    let rec = null;
    if (target && typeof target === 'object') {
      if (records.has(target)) rec = records.get(target);
      else if (meshToRecord.has(target)) rec = meshToRecord.get(target);
    } else if (!target && records.size === 1) rec = records.values().next().value;
    if (!rec) return 0;
    const start = isFiniteNum(tNow) ? tNow : time;
    const s = clamp(isFiniteNum(strength) ? strength : 1, 0, 2);
    rec.flashStart = start;
    rec.flashStrength = s;
    syncRecordUniforms(rec);
    return s;
  }

  function update(t) {
    if (disposed || !isFiniteNum(t)) return false;
    time = t;
    for (const rec of records.values()) syncRecordUniforms(rec);
    return true;
  }

  function getTargets() {
    return Array.from(records.keys());
  }

  function getStats() {
    const activeGeometries = ownedGeometries.size;
    const activeMaterials = ownedMaterials.size;
    return Object.freeze({
      targets: records.size,
      shells: shellTotal,
      drawCalls: shellTotal,          // 셸 1개 = 1 드로우콜(공유 재질 1개)
      geometries: activeGeometries,
      materials: activeMaterials,
      createdGeometries,
      createdMaterials,
      skippedUnsupported,
      time,
    });
  }

  function isDisposed() {
    return disposed;
  }

  function dispose() {
    if (disposeReport) return disposeReport;
    let errors = 0;
    const clearedTargets = records.size;
    for (const target of Array.from(records.keys())) {
      try { removeRecord(target); } catch (_) { errors += 1; }
    }
    records.clear();
    shellTotal = 0;
    // 혹시 남은 소유 자원이 있으면 한 번 더 정리
    for (const g of Array.from(ownedGeometries)) {
      try { g.dispose(); } catch (_) { errors += 1; }
      ownedGeometries.delete(g);
    }
    for (const m of Array.from(ownedMaterials)) {
      try { m.dispose(); } catch (_) { errors += 1; }
      ownedMaterials.delete(m);
    }
    if (group.parent) group.parent.remove(group);
    while (group.children.length > 0) group.remove(group.children[0]);
    disposed = true;
    disposeReport = Object.freeze({
      disposed: true,
      targets: clearedTargets,
      geometries: createdGeometries,
      materials: createdMaterials,
      errors,
    });
    return disposeReport;
  }

  return {
    kind: 'target_outline_highlighter',
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    group,
    config: cfg,
    groupAnchor: group, // API 균일용 빈 앵커(셸은 대상 메시 자식으로 부착됨)
    setTarget,
    setTargets,
    refresh,
    clearTarget,
    clear: clearTarget,
    flash,
    update,
    getTargets,
    getStats,
    stats: getStats, // 함수 — 호출 시점 실측
    dispose,
    isDisposed,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   2. 실사 나무 빌더 (Realistic Tree Builder) — 참나무 · 소나무 · 자작나무
   ════════════════════════════════════════════════════════════════════════ */
export const TREE_SPECIES = Object.freeze(['oak', 'pine', 'birch']);
export const TREE_SPECIES_INDEX = Object.freeze({ oak: 0, pine: 1, birch: 2 });
export const TREE_SPECS = Object.freeze({
  oak: Object.freeze({
    ko: '참나무', en: 'Oak',
    heightM: Object.freeze([6.6, 9.4]), trunkRadiusM: Object.freeze([0.32, 0.46]),
    trunkRatio: Object.freeze([0.40, 0.50]), limbs: Object.freeze([4, 6]),
    leafClusters: Object.freeze([18, 48]), leafCardM: Object.freeze([2.0, 2.9]),
    leafStyle: 'broadleaf',
    bark: Object.freeze({ base: Object.freeze([0.048, 0.040, 0.032]), dark: Object.freeze([0.014, 0.012, 0.010]), hi: Object.freeze([0.095, 0.080, 0.062]) }),
    tint: Object.freeze({ base: Object.freeze([0.60, 0.72, 0.52]), spread: Object.freeze([0.09, 0.08, 0.06]) }),
  }),
  pine: Object.freeze({
    ko: '소나무', en: 'Pine',
    heightM: Object.freeze([8.0, 12.0]), trunkRadiusM: Object.freeze([0.23, 0.32]),
    trunkRatio: Object.freeze([0.95, 1.0]), limbs: Object.freeze([8, 10]),
    leafClusters: Object.freeze([20, 64]), leafCardM: Object.freeze([1.35, 1.95]),
    leafStyle: 'needle',
    bark: Object.freeze({ base: Object.freeze([0.052, 0.036, 0.024]), dark: Object.freeze([0.016, 0.011, 0.007]), hi: Object.freeze([0.100, 0.070, 0.045]) }),
    tint: Object.freeze({ base: Object.freeze([0.58, 0.72, 0.62]), spread: Object.freeze([0.08, 0.08, 0.06]) }),
  }),
  birch: Object.freeze({
    ko: '자작나무', en: 'Birch',
    heightM: Object.freeze([7.2, 10.6]), trunkRadiusM: Object.freeze([0.145, 0.205]),
    trunkRatio: Object.freeze([0.74, 0.86]), limbs: Object.freeze([4, 6]),
    leafClusters: Object.freeze([18, 48]), leafCardM: Object.freeze([1.15, 1.65]),
    leafStyle: 'smallleaf',
    bark: Object.freeze({ base: Object.freeze([0.34, 0.33, 0.30]), dark: Object.freeze([0.024, 0.023, 0.022]), hi: Object.freeze([0.50, 0.485, 0.44]) }),
    tint: Object.freeze({ base: Object.freeze([0.64, 0.76, 0.50]), spread: Object.freeze([0.08, 0.08, 0.06]) }),
  }),
});
export const TREE_DEFAULTS = Object.freeze({
  seed: 4801,
  windStrength: 0.24,       // m — 상단 잎 클러스터 최대 흔들림
  windHz: 0.32,             // 초당 기본 주기
  windDir: Object.freeze([1, 0.35]),
  leafTextureSize: 128,     // 절차 DataTexture 한 변(px)
  alphaTest: 0.45,          // 잎 알파 컷(>=)
  maxTrees: 256,            // 안전 상한
  anisotropy: 4,
});
export const TREE_RANGES = Object.freeze({
  windStrength: Object.freeze({ min: 0, max: 0.9 }),
  windHz: Object.freeze({ min: 0.05, max: 3 }),
  leafTextureSize: Object.freeze({ min: 64, max: 512 }),
  alphaTest: Object.freeze({ min: 0.1, max: 0.9 }),
  maxTrees: Object.freeze({ min: 1, max: 400 }),
  anisotropy: Object.freeze({ min: 1, max: 16 }),
});
const TREE_ALLOWED = TREE_DEFAULTS;
const ADD_TREE_ALLOWED = Object.freeze({ x: 0, z: 0, y: 0, species: 'oak', scale: 1, rotY: 0, seed: 0 });
const ADD_TREE_KEYS = Object.freeze(['x', 'z', 'y', 'species', 'scale', 'rotY', 'seed']);

export function normalizeTreeOptions(opts) {
  const o = checkOptionKeys(opts, TREE_ALLOWED, 'trees');
  const leafTextureSize = intOpt(o, 'leafTextureSize', { ...TREE_RANGES.leafTextureSize, def: TREE_DEFAULTS.leafTextureSize }, 'trees');
  if ((leafTextureSize & (leafTextureSize - 1)) !== 0) throw new RangeError('trees.leafTextureSize: 2의 거듭제곱이어야 합니다 — ' + leafTextureSize);
  const windStrength = numOpt(o, 'windStrength', { ...TREE_RANGES.windStrength, def: TREE_DEFAULTS.windStrength }, 'trees');
  const windHz = numOpt(o, 'windHz', { ...TREE_RANGES.windHz, def: TREE_DEFAULTS.windHz }, 'trees');
  let wdx = TREE_DEFAULTS.windDir[0];
  let wdz = TREE_DEFAULTS.windDir[1];
  if (hasOwn(o, 'windDir') && o.windDir !== undefined) {
    const wd = o.windDir;
    if (!Array.isArray(wd) || wd.length !== 2 || !isFiniteNum(wd[0]) || !isFiniteNum(wd[1]) || (wd[0] === 0 && wd[1] === 0)) {
      throw new TypeError('trees.windDir: [x, z] 유한한 2원 배열(0,0 제외)이어야 합니다');
    }
    wdx = wd[0]; wdz = wd[1];
  }
  const wdLen = Math.hypot(wdx, wdz) || 1;
  wdx /= wdLen; wdz /= wdLen;
  let seed = TREE_DEFAULTS.seed;
  if (hasOwn(o, 'seed') && o.seed !== undefined) {
    if (!isInt(o.seed) || o.seed < SEED_RANGE[0] || o.seed > SEED_RANGE[1]) throw new TypeError('trees.seed: 0..4294967295 정수여야 합니다');
    seed = o.seed;
  }
  const alphaTest = numOpt(o, 'alphaTest', { ...TREE_RANGES.alphaTest, def: TREE_DEFAULTS.alphaTest }, 'trees');
  const maxTrees = intOpt(o, 'maxTrees', { ...TREE_RANGES.maxTrees, def: TREE_DEFAULTS.maxTrees }, 'trees');
  const anisotropy = intOpt(o, 'anisotropy', { ...TREE_RANGES.anisotropy, def: TREE_DEFAULTS.anisotropy }, 'trees');
  return Object.freeze({
    seed, windStrength, windHz, windDir: Object.freeze([wdx, wdz]),
    leafTextureSize, alphaTest, maxTrees, anisotropy,
  });
}

/* ── 절차 알파 잎 클러스터 텍스처 (128² RGBA DataTexture, DOM 없음) ──
   종별로 픽셀에 잎 도형을 수학적으로 찍는다: 참나무=넓은 타원 잎 뭉치, 소나무=바늘 다발, 자작나무=가는 가지의 작은 잎. */
function leafTextureSeed(species) {
  if (species === 'oak') return 0x0a4b51;
  if (species === 'pine') return 0x0b1e7c;
  if (species === 'birch') return 0x0b12c4;
  return 0;
}
export function generateLeafTextureData(species, size = 128) {
  if (!TREE_SPECIES.includes(species)) throw new TypeError('leafTexture: 알 수 없는 수종 — ' + species);
  if (!isInt(size) || size < 64 || size > 512 || (size & (size - 1)) !== 0) throw new RangeError('leafTexture: size 는 64..512 2의 거듭제곱이어야 합니다');
  const rng = createRng(leafTextureSeed(species) ^ (size * 2654435761 >>> 0));
  const data = new Uint8Array(size * size * 4);
  const prims = []; // { kind:'ellipse'|'line', ... , r,g,b } — 나중 도형이 잎 위에 덮인다
  const addEllipse = (cx, cy, rx, ry, rot, r, g, b) => prims.push({ kind: 'ellipse', cx, cy, rx, ry, rot, r, g, b });
  const addLine = (x0, y0, x1, y1, hw, r, g, b) => prims.push({ kind: 'line', x0, y0, x1, y1, hw, r, g, b });

  if (species === 'oak') {
    // 참나무 — 넓은 잎 클러스터 카드: 7개 잎 뭉치(각 12~15장)가 겹쳐 빽빽한 수관 덩어리를 이룬다
    const clumpN = 8;
    const clumps = [];
    for (let c = 0; c < clumpN; c += 1) {
      const a = (c / clumpN) * TAU + rng() * 0.7;
      const rr = c === 0 ? 0.05 : 0.16 + rng() * 0.21;
      const cx = clamp(0.5 + Math.cos(a) * rr, 0.14, 0.86);
      const cy = clamp(0.5 + Math.sin(a) * rr * 0.9, 0.14, 0.86);
      clumps.push([cx, cy]);
      addLine(0.5, 0.5, cx, cy, 0.007, 0.05, 0.038, 0.022);
    }
    for (let c = 0; c < clumps.length; c += 1) {
      const [ccx, ccy] = clumps[c];
      const leaves = 17 + Math.floor(rng() * 5);
      for (let i = 0; i < leaves; i += 1) {
        const a = rng() * TAU, rad = Math.sqrt(rng()) * 0.150;
        const cx = clamp(ccx + Math.cos(a) * rad, 0.06, 0.94);
        const cy = clamp(ccy + Math.sin(a) * rad * 0.92, 0.06, 0.94);
        const rx = 0.050 + rng() * 0.040;
        const ry = 0.025 + rng() * 0.022;
        const rot = rng() * Math.PI;
        const shade = 0.60 + rng() * 0.62;
        addEllipse(cx, cy, rx, ry, rot, 0.045 * shade + rng() * 0.02, 0.140 * shade + rng() * 0.045, 0.024 * shade);
      }
    }
  } else if (species === 'pine') {
    // 소나무 — 바늘 가지 카드: 아래 중심(0.5, 0.05)에서 5개 가지가 부채꼴로 뻗고, 가지마다 바늘쌍이 빽빽하다
    const branchN = 6;
    for (let b = 0; b < branchN; b += 1) {
      const ang = Math.PI / 2 + (b - (branchN - 1) / 2) * 0.42 + (rng() - 0.5) * 0.18;
      const len = 0.56 + rng() * 0.24;
      const bx0 = 0.5, by0 = 0.05;
      const bx1 = clamp(bx0 + Math.cos(ang) * len, 0.05, 0.95);
      const by1 = clamp(by0 + Math.sin(ang) * len, 0.04, 0.96);
      addLine(bx0, by0, bx1, by1, 0.008, 0.085, 0.055, 0.03);
      // 줄기 방향 단위벡터·수직벡터
      const dx = bx1 - bx0, dy = by1 - by0;
      const L = Math.hypot(dx, dy) || 1e-6;
      const ux = dx / L, uy = dy / L;
      const px = -uy, py = ux;
      const pairN = 26 + Math.floor(rng() * 8);
      for (let i = 0; i < pairN; i += 1) {
        const f = 0.10 + (i / pairN) * 0.90;
        const ox = bx0 + dx * f, oy = by0 + dy * f;
        const spread = (0.5 + rng() * 0.25) * (1.05 - 0.45 * f);
        for (const side of [-1, 1]) {
          const sl = 0.085 + rng() * 0.07;
          const aa = spread * side * (0.7 + rng() * 0.5);
          // 바늘 방향 = 가지 방향 + 좌우 각도
          const nx = ux * Math.cos(aa) + px * Math.sin(aa) * side;
          const ny = uy * Math.cos(aa) + py * Math.sin(aa);
          const shade = 0.62 + rng() * 0.55;
          addLine(ox, oy, clamp(ox + nx * sl, 0.03, 0.97), clamp(oy + ny * sl, 0.03, 0.97),
            0.0095 + rng() * 0.0042,
            0.024 * shade + rng() * 0.012, 0.102 * shade + rng() * 0.036, 0.052 * shade);
        }
      }
    }
    // 꼭대기 바늘 다발
    for (let i = 0; i < 26; i += 1) {
      const a = Math.PI / 2 + (rng() - 0.5) * 1.5;
      const sl = 0.10 + rng() * 0.10;
      const shade = 0.65 + rng() * 0.5;
      addLine(0.5, 0.08, clamp(0.5 + Math.cos(a) * sl, 0.04, 0.96), clamp(0.08 + Math.sin(a) * sl, 0.04, 0.96),
        0.0095 + rng() * 0.0040, 0.024 * shade, 0.105 * shade + rng() * 0.03, 0.055 * shade);
    }
  } else {
    // 자작나무 — 가는 가지 5줄기 + 잎 150장이 가지 좌우로 다닥다닥 붙는다
    const twigN = 5;
    for (let b = 0; b < twigN; b += 1) {
      const ang = Math.PI / 2 + (b - (twigN - 1) / 2) * 0.46 + (rng() - 0.5) * 0.2;
      const len = 0.58 + rng() * 0.22;
      const bx0 = 0.5, by0 = 0.09;
      const bx1 = clamp(bx0 + Math.cos(ang) * len, 0.06, 0.94);
      const by1 = clamp(by0 + Math.sin(ang) * len, 0.05, 0.95);
      addLine(bx0, by0, bx1, by1, 0.006, 0.085, 0.062, 0.036);
      const dx = bx1 - bx0, dy = by1 - by0;
      const L = Math.hypot(dx, dy) || 1e-6;
      const px = -dy / L, py = dx / L;
      const leaves = 40;
      for (let i = 0; i < leaves; i += 1) {
        const f = 0.10 + (i / leaves) * 0.9;
        const side = (i % 2 === 0 ? 1 : -1);
        const off = side * (0.025 + rng() * 0.065);
        const cx = clamp(bx0 + dx * f + px * off, 0.05, 0.95);
        const cy = clamp(by0 + dy * f + py * off, 0.04, 0.96);
        const rx = 0.040 + rng() * 0.030;
        const ry = 0.023 + rng() * 0.017;
        const rot = rng() * Math.PI;
        const shade = 0.62 + rng() * 0.58;
        addEllipse(cx, cy, rx, ry, rot, 0.095 * shade + rng() * 0.03, 0.225 * shade + rng() * 0.055, 0.032 * shade);
      }
    }
  }

  let covered = 0;
  for (let py = 0; py < size; py += 1) {
    const v = (py + 0.5) / size;
    for (let px = 0; px < size; px += 1) {
      const u = (px + 0.5) / size;
      let alpha = 0;
      let cr = 0, cg = 0, cb = 0;
      for (let k = 0; k < prims.length; k += 1) {
        const p = prims[k];
        let cov = 0;
        if (p.kind === 'ellipse') {
          const dx = u - p.cx, dy = v - p.cy;
          const cosR = Math.cos(p.rot), sinR = Math.sin(p.rot);
          const lx = dx * cosR + dy * sinR;
          const ly = -dx * sinR + dy * cosR;
          const q = Math.sqrt((lx / p.rx) * (lx / p.rx) + (ly / p.ry) * (ly / p.ry));
          const edgePx = Math.min(p.rx, p.ry) * size;
          cov = clamp((1 - q) * edgePx + 0.5, 0, 1);
        } else {
          const vx = p.x1 - p.x0, vy = p.y1 - p.y0;
          const len2 = vx * vx + vy * vy || 1e-9;
          const tt = clamp(((u - p.x0) * vx + (v - p.y0) * vy) / len2, 0, 1);
          const dx = u - (p.x0 + vx * tt), dy = v - (p.y0 + vy * tt);
          const dist = Math.hypot(dx, dy);
          cov = clamp((p.hw - dist) * size + 0.5, 0, 1);
        }
        if (cov > 0) {
          // 나중 도형이 위에 덮인다(잎 결의 겹침) — straight alpha 'over' 합성
          const newAlpha = alpha + cov * (1 - alpha);
          if (newAlpha > 1e-6) {
            const wOld = (alpha * (1 - cov)) / newAlpha;
            const wNew = cov / newAlpha;
            cr = cr * wOld + p.r * wNew;
            cg = cg * wOld + p.g * wNew;
            cb = cb * wOld + p.b * wNew;
          }
          alpha = newAlpha;
        }
      }
      const idx = (py * size + px) * 4;
      const a8 = Math.round(clamp(alpha, 0, 1) * 255);
      data[idx] = Math.round(clamp(Math.pow(clamp(cr, 0, 1), 1 / 2.2), 0, 1) * 255);
      data[idx + 1] = Math.round(clamp(Math.pow(clamp(cg, 0, 1), 1 / 2.2), 0, 1) * 255);
      data[idx + 2] = Math.round(clamp(Math.pow(clamp(cb, 0, 1), 1 / 2.2), 0, 1) * 255);
      data[idx + 3] = a8;
      if (a8 > 127) covered += 1;
    }
  }
  return { species, size, data, covered };
}

/* 교차 알파 카드 3장(수직 60° 간격 + 살짝 기울임) — InstancedMesh 공용 지오메트리 */
function createLeafCardGeometry(THREE) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const tilts = [0.0, 0.2, -0.18];
  // 수직 쿼드(XY 평면, 카드 높이 1 · 폭 1): 하단(-0.5)→v=0, 상단(+0.5)→v=1
  const corners = [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]];
  for (let c = 0; c < angles.length; c += 1) {
    const a = angles[c];
    const ca = Math.cos(a), sa = Math.sin(a);
    const tx = tilts[c];
    const ct = Math.cos(tx), st = Math.sin(tx);
    const base = c * 4;
    for (let k = 0; k < 4; k += 1) {
      const [lx, ly, lz] = corners[k];
      // X 축 기울임 → Y 축 회전(카드가 서로 60° 로 교차)
      const y1 = ly * ct - lz * st;
      const z1 = ly * st + lz * ct;
      const x2 = lx * ca + z1 * sa;
      const z2 = -lx * sa + z1 * ca;
      positions.push(x2, y1 + 0.5, z2);
      // 법선: (0,0,1) → X 기울임 (0,-st,ct) → Y 회전
      normals.push(ct * sa, -st, ct * ca);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/* 나무 골격용 순수 벡터 헬퍼 (THREE 할당 없이 결정론 생성) */
const pv = (x, y, z) => ({ x, y, z });
const pAdd = (a, b) => pv(a.x + b.x, a.y + b.y, a.z + b.z);
const pScale = (a, s) => pv(a.x * s, a.y * s, a.z * s);
const pLen = (a) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z) || 1e-9;
const pNorm = (a) => { const l = pLen(a); return pv(a.x / l, a.y / l, a.z / l); };
const pDir = (az, elev) => pv(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev));

function jitterDir(rng, dir, amount) {
  return pNorm(pv(dir.x + (rng() - 0.5) * amount, dir.y + (rng() - 0.5) * amount * 0.7, dir.z + (rng() - 0.5) * amount));
}

function trunkPointAt(nodes, t) {
  // nodes: [{a,b}] 연속 구간 — 누적 길이 기준 비율 t 위치와 반지름
  const total = nodes.length;
  const f = clamp(t, 0, 1) * total;
  const i = Math.min(total - 1, Math.floor(f));
  const lf = f - i;
  const n = nodes[i];
  return {
    p: pAdd(n.a, pScale(pv(n.b.x - n.a.x, n.b.y - n.a.y, n.b.z - n.a.z), lf)),
    r: lerp(n.ra, n.rb, lf),
  };
}

function addSegment(list, a, b, ra, rb, radial, hSeg) {
  list.push({ a, b, ra: Math.max(0.012, ra), rb: Math.max(0.008, rb), radial, hSeg });
}

function addCluster(list, pos, rng, cardMin, cardMax, height) {
  const yNorm = clamp(pos.y / Math.max(0.001, height), 0, 1);
  list.push({
    x: pos.x, y: pos.y, z: pos.z,
    yaw: rng() * TAU, tiltX: (rng() - 0.5) * 0.62, tiltZ: (rng() - 0.5) * 0.62,
    scale: lerp(cardMin, cardMax, rng()),
    phase: rng() * TAU,
    weight: 0.35 + 0.65 * yNorm * yNorm,
    shade: rng(),
  });
}

/* 3종 골격 생성 — 비대칭 분기 줄기 + 잎 클러스터 위치 */
function buildTreeSkeleton(species, rng) {
  const spec = TREE_SPECS[species];
  const segments = [];
  const clusters = [];
  const H = lerp(spec.heightM[0], spec.heightM[1], rng());
  const R = lerp(spec.trunkRadiusM[0], spec.trunkRadiusM[1], rng());
  const cardMin = spec.leafCardM[0], cardMax = spec.leafCardM[1];

  if (species === 'oak') {
    const leanAz = rng() * TAU;
    const lean = lerp(0.05, 0.13, rng());
    let p = pv(0, 0, 0);
    let dir = pNorm(pv(Math.cos(leanAz) * lean, 1, Math.sin(leanAz) * lean));
    const trunkH = H * lerp(spec.trunkRatio[0], spec.trunkRatio[1], rng());
    const nodes = [];
    let r = R;
    const segCount = 4;
    for (let i = 0; i < segCount; i += 1) {
      const segLen = trunkH / segCount;
      const q = pAdd(p, pScale(dir, segLen));
      nodes.push({ a: p, b: q, ra: r, rb: r * 0.87 });
      addSegment(segments, p, q, r, r * 0.87, i < 2 ? 9 : 7, i < 2 ? 2 : 1);
      r *= 0.87;
      // 비대칭 굽힘 — 구간마다 다른 방향으로 살짝 휜다
      dir = pNorm(pv(dir.x + (rng() - 0.5) * 0.46 + Math.cos(leanAz) * 0.10, 1, dir.z + (rng() - 0.5) * 0.46 + Math.sin(leanAz) * 0.10));
      p = q;
    }
    const limbN = spec.limbs[0] + Math.floor(rng() * (spec.limbs[1] - spec.limbs[0] + 1));
    for (let i = 0; i < limbN; i += 1) {
      const tAt = clamp(lerp(0.5, 0.99, (i + 0.5) / limbN) + (rng() - 0.5) * 0.1, 0.42, 1);
      const at = trunkPointAt(nodes, tAt);
      const az = leanAz + i * 2.399963 + (rng() - 0.5) * 0.9;
      const elev = lerp(0.5, 1.0, rng());
      const len = H * lerp(0.25, 0.4, rng()) * (1 - 0.22 * tAt);
      const ldir = pDir(az, elev);
      const mid = pAdd(at.p, pScale(ldir, len * 0.55));
      mid.y += len * 0.07;
      const end = pAdd(mid, pScale(pNorm(pv(ldir.x + (rng() - 0.5) * 0.3, ldir.y + 0.42, ldir.z + (rng() - 0.5) * 0.3)), len * 0.45));
      const r0 = at.r * 0.62;
      addSegment(segments, at.p, mid, r0, r0 * 0.64, 6, 1);
      addSegment(segments, mid, end, r0 * 0.64, r0 * 0.34, 5, 1);
      addCluster(clusters, pAdd(end, pv((rng() - 0.5) * 0.8, 0.35 + rng() * 0.5, (rng() - 0.5) * 0.8)), rng, cardMin, cardMax, H);
      addCluster(clusters, pAdd(mid, pv((rng() - 0.5) * 0.7, 0.3 + rng() * 0.5, (rng() - 0.5) * 0.7)), rng, cardMin * 0.9, cardMax * 0.95, H);
      addCluster(clusters, pAdd(at.p, pScale(pv(mid.x - at.p.x, mid.y - at.p.y, mid.z - at.p.z), 0.45)), rng, cardMin * 0.78, cardMax * 0.85, H);
      // 하위 가지 1~2개
      const subN = 1 + (rng() < 0.55 ? 1 : 0);
      for (let s = 0; s < subN; s += 1) {
        const sb = pAdd(mid, pScale(pv(end.x - mid.x, end.y - mid.y, end.z - mid.z), 0.25 + rng() * 0.4));
        const sdir = jitterDir(rng, pNorm(pv(ldir.x, ldir.y + 0.5, ldir.z)), 1.3);
        const send = pAdd(sb, pScale(sdir, len * lerp(0.34, 0.5, rng())));
        addSegment(segments, sb, send, r0 * 0.34, r0 * 0.16, 4, 1);
        addCluster(clusters, pAdd(send, pv((rng() - 0.5) * 0.6, 0.2 + rng() * 0.4, (rng() - 0.5) * 0.6)), rng, cardMin * 0.85, cardMax, H);
      }
    }
    // 수관 꼭대기
    const top = trunkPointAt(nodes, 1).p;
    for (let k = 0; k < 3; k += 1) {
      addCluster(clusters, pAdd(top, pv((rng() - 0.5) * 1.5, 0.4 + rng() * 0.6, (rng() - 0.5) * 1.5)), rng, cardMin, cardMax, H);
    }
  } else if (species === 'pine') {
    const bendAz = rng() * TAU;
    let p = pv(0, 0, 0);
    let dir = pNorm(pv(Math.cos(bendAz) * 0.06, 1, Math.sin(bendAz) * 0.06));
    const trunkH = H * lerp(spec.trunkRatio[0], spec.trunkRatio[1], rng());
    const nodes = [];
    let r = R;
    const segCount = 5;
    for (let i = 0; i < segCount; i += 1) {
      const segLen = trunkH / segCount;
      const q = pAdd(p, pScale(dir, segLen));
      nodes.push({ a: p, b: q, ra: r, rb: r * 0.82 });
      addSegment(segments, p, q, r, r * 0.82, i < 2 ? 8 : 7, 2);
      r *= 0.82;
      const wob = (i % 2 === 0 ? 1 : -1) * (0.10 + rng() * 0.12);
      dir = pNorm(pv(dir.x + Math.cos(bendAz + i) * wob, 1, dir.z + Math.sin(bendAz + i) * wob));
      p = q;
    }
    const levels = spec.limbs[0] + Math.floor(rng() * (spec.limbs[1] - spec.limbs[0] + 1));
    for (let lv = 0; lv < levels; lv += 1) {
      const tAt = lerp(0.18, 0.93, lv / Math.max(1, levels - 1)) + (rng() - 0.5) * 0.03;
      const at = trunkPointAt(nodes, clamp(tAt, 0.12, 0.97));
      const cnt = (tAt < 0.45 ? 3 : 2) + (rng() < 0.35 ? 1 : 0);
      for (let k = 0; k < cnt; k += 1) {
        const az = lv * 2.399963 + (k / cnt) * TAU + (rng() - 0.5) * 0.55;
        const len = (1 - tAt * 0.72) * lerp(1.5, 2.45, rng());
        const elev = lerp(0.10, 0.36, rng()) + tAt * 0.22;
        const bdir = pDir(az, elev);
        const mid = pAdd(at.p, pScale(bdir, len * 0.55));
        mid.y += len * 0.06;
        const end = pAdd(mid, pScale(pNorm(pv(bdir.x + (rng() - 0.5) * 0.25, bdir.y + 0.3, bdir.z + (rng() - 0.5) * 0.25)), len * 0.45));
        const r0 = Math.max(0.016, at.r * 0.34);
        addSegment(segments, at.p, mid, r0, r0 * 0.55, 5, 1);
        addSegment(segments, mid, end, r0 * 0.55, Math.max(0.008, r0 * 0.2), 4, 1);
        addCluster(clusters, pAdd(end, pv((rng() - 0.5) * 0.5, 0.12 + rng() * 0.3, (rng() - 0.5) * 0.5)), rng, cardMin, cardMax, H);
        if (rng() < 0.75) addCluster(clusters, pAdd(mid, pv((rng() - 0.5) * 0.45, 0.1 + rng() * 0.25, (rng() - 0.5) * 0.45)), rng, cardMin * 0.85, cardMax * 0.95, H);
      }
    }
    const top = trunkPointAt(nodes, 1).p;
    for (let k = 0; k < 3; k += 1) addCluster(clusters, pAdd(top, pv((rng() - 0.5) * 0.7, -0.25 + rng() * 0.35, (rng() - 0.5) * 0.7)), rng, cardMin * 0.9, cardMax, H);
  } else {
    // birch
    const leanAz = rng() * TAU;
    const lean = lerp(0.04, 0.10, rng());
    let p = pv(0, 0, 0);
    let dir = pNorm(pv(Math.cos(leanAz) * lean, 1, Math.sin(leanAz) * lean));
    const splitH = H * lerp(spec.trunkRatio[0], spec.trunkRatio[1], rng());
    const nodes = [];
    let r = R;
    const segCount = 5;
    for (let i = 0; i < segCount; i += 1) {
      const segLen = splitH / segCount;
      const q = pAdd(p, pScale(dir, segLen));
      nodes.push({ a: p, b: q, ra: r, rb: r * 0.88 });
      addSegment(segments, p, q, r, r * 0.88, 6, 4); // 자작나무 껍질 가로 띠용 heightSegments 4
      r *= 0.88;
      dir = pNorm(pv(dir.x + Math.cos(leanAz + i * 1.3) * 0.14, 1, dir.z + Math.sin(leanAz + i * 1.3) * 0.14));
      p = q;
    }
    // 줄기 갈라짐 — 주 줄기 1개(더 김) + 곁줄기 1개(짧고 기울어짐): 비대칭
    const split = trunkPointAt(nodes, 1);
    const leaderN = 2;
    for (let k = 0; k < leaderN; k += 1) {
      let lp = split.p;
      let lr = split.r * (k === 0 ? 0.72 : 0.5);
      let ldir = pNorm(pv(dir.x + (k === 0 ? 0.08 : -0.32) + (rng() - 0.5) * 0.2, 1, dir.z + (k === 0 ? -0.06 : 0.3) + (rng() - 0.5) * 0.2));
      const lLen = (H - splitH) * (k === 0 ? 1.0 : 0.62);
      for (let s = 0; s < 3; s += 1) {
        const q = pAdd(lp, pScale(ldir, lLen / 3));
        addSegment(segments, lp, q, lr, lr * 0.8, 4, 2);
        lr *= 0.8; lp = q;
        ldir = pNorm(pv(ldir.x + (rng() - 0.5) * 0.3, 1, ldir.z + (rng() - 0.5) * 0.3));
      }
      addCluster(clusters, pAdd(lp, pv((rng() - 0.5) * 0.5, 0.05, (rng() - 0.5) * 0.5)), rng, cardMin, cardMax, H);
      addCluster(clusters, pAdd(pAdd(split.p, pScale(pv(lp.x - split.p.x, lp.y - split.p.y, lp.z - split.p.z), 0.66)), pv((rng() - 0.5) * 0.5, 0.1, (rng() - 0.5) * 0.5)), rng, cardMin * 0.85, cardMax * 0.95, H);
    }
    const limbN = spec.limbs[0] + Math.floor(rng() * (spec.limbs[1] - spec.limbs[0] + 1));
    for (let i = 0; i < limbN; i += 1) {
      const tAt = clamp(lerp(0.42, 0.9, (i + 0.5) / limbN) + (rng() - 0.5) * 0.08, 0.36, 0.94);
      const at = trunkPointAt(nodes, tAt);
      const az = leanAz + i * 2.399963 + (rng() - 0.5) * 0.8;
      const len = H * lerp(0.16, 0.28, rng()) * (1 - 0.16 * tAt);
      const ldir = pDir(az, lerp(0.62, 1.05, rng()));
      const mid = pAdd(at.p, pScale(ldir, len * 0.55));
      const end = pAdd(mid, pScale(pNorm(pv(ldir.x + (rng() - 0.5) * 0.3, ldir.y + 0.4, ldir.z + (rng() - 0.5) * 0.3)), len * 0.45));
      const r0 = at.r * 0.42;
      addSegment(segments, at.p, mid, r0, r0 * 0.6, 4, 2);
      addSegment(segments, mid, end, r0 * 0.6, r0 * 0.26, 3, 1);
      addCluster(clusters, pAdd(end, pv((rng() - 0.5) * 0.45, 0.1 + rng() * 0.3, (rng() - 0.5) * 0.45)), rng, cardMin, cardMax, H);
      addCluster(clusters, pAdd(mid, pv((rng() - 0.5) * 0.4, 0.1 + rng() * 0.28, (rng() - 0.4) * 0.4)), rng, cardMin * 0.8, cardMax * 0.92, H);
      addCluster(clusters, pAdd(at.p, pScale(pv(mid.x - at.p.x, mid.y - at.p.y, mid.z - at.p.z), 0.45)), rng, cardMin * 0.76, cardMax * 0.86, H);
      const twig = pAdd(mid, pScale(pv(end.x - mid.x, end.y - mid.y, end.z - mid.z), 0.5));
      const tdir = jitterDir(rng, pNorm(pv(ldir.x, ldir.y + 0.5, ldir.z)), 1.2);
      const tend = pAdd(twig, pScale(tdir, len * 0.42));
      addSegment(segments, twig, tend, r0 * 0.26, r0 * 0.12, 3, 1);
      addCluster(clusters, pAdd(tend, pv((rng() - 0.5) * 0.4, 0.08 + rng() * 0.25, (rng() - 0.5) * 0.4)), rng, cardMin * 0.85, cardMax * 0.95, H);
    }
  }
  // 클러스터 수 상한(스펙 범위 밖이면 잘라낸다 — 항상 비어 있지 않음)
  const maxC = spec.leafClusters[1];
  if (clusters.length > maxC) clusters.length = maxC;
  return { height: H, radius: R, segments, clusters };
}

/* 껍질 버텍스 컬러 — 높이·방위·결정론 사인 노이즈로 명암·띠를 만든다 */
function barkColor(species, hNorm, angle, wx, wz, baseY, heightWorld, out) {
  const bark = TREE_SPECS[species].bark;
  const n = 0.5 + 0.5 * Math.sin(hNorm * 27.0 + angle * 3.1 + wx * 2.3 + wz * 1.7);
  if (species === 'birch') {
    // 자작나무 — 밝은 흰 껍질 + 불규칙 가로 렌티셀 띠(어둠)
    const band = Math.sin(hNorm * 74.0 + Math.sin(wx * 1.9 + wz * 1.3) * 1.4 + Math.sin(angle) * 0.4);
    const dark = (hNorm > 0.03 && hNorm < 0.985 && band > 0.74) ? clamp((band - 0.74) * 5.2, 0, 1) * 0.92 : 0;
    const tipDark = hNorm > 0.94 ? (hNorm - 0.94) / 0.06 * 0.35 : 0;
    const k = 0.35 + 0.45 * n;
    out[0] = lerp(lerp(bark.base[0], bark.hi[0], k), bark.dark[0], clamp(dark + tipDark, 0, 1));
    out[1] = lerp(lerp(bark.base[1], bark.hi[1], k), bark.dark[1], clamp(dark + tipDark, 0, 1));
    out[2] = lerp(lerp(bark.base[2], bark.hi[2], k), bark.dark[2], clamp(dark + tipDark, 0, 1));
    return;
  }
  // 참나무·소나무 — 세로 결(moss/짙은 골) 명암
  const groove = 0.5 + 0.5 * Math.sin(angle * 7.0 + hNorm * 11.0 + wx * 3.1);
  const dark = clamp(0.25 * groove + 0.35 * (1 - n) + (hNorm < 0.08 ? 0.18 : 0), 0, 1);
  const hi = clamp(0.55 * n + 0.25 * groove, 0, 1);
  out[0] = lerp(lerp(bark.base[0], bark.dark[0], dark), bark.hi[0], hi * 0.55);
  out[1] = lerp(lerp(bark.base[1], bark.dark[1], dark), bark.hi[1], hi * 0.55);
  out[2] = lerp(lerp(bark.base[2], bark.dark[2], dark), bark.hi[2], hi * 0.55);
}

export function createRealisticTreeBuilder(THREE, opts) {
  requireTHREE(THREE);
  const cfg = normalizeTreeOptions(opts);
  const windState = { strength: cfg.windStrength, hz: cfg.windHz };
  const group = new THREE.Group();
  group.name = 'V48RealisticTrees';

  const treeSpecs = [];       // queued addTree records
  const created = { geometries: 0, materials: 0, textures: 0 };
  const ownedGeometries = new Set();
  const ownedMaterials = new Set();
  const ownedTextures = new Set();
  let builtMeshes = [];
  let built = false;
  let disposed = false;
  let disposeReport = null;
  let time = 0;
  let treeSeedCounter = 0;

  /* ── 잎 텍스처 3종 + 재질 + 교차 카드 지오메트리 (빌더 생성 시 1회) ── */
  const leafTextures = {};
  const leafMaterials = {};
  const leafTextureInfo = {};
  /* GPU 바람 유니폼 — 줄기와 잎이 같은 객체를 공유(setWind(0, hz) → 함께 정지) */
  const windUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: windState.strength },
    uWindHz: { value: windState.hz },
    uWindDir: { value: new THREE.Vector2(cfg.windDir[0], cfg.windDir[1]) },
  };
  const LEAF_WIND_CACHE_KEY = 'v48_tree_leaf_wind_v1';
  const TRUNK_WIND_CACHE_KEY = 'v48_tree_trunk_wind_v2';
  const TRUNK_REF_STRENGTH = TREE_DEFAULTS.windStrength; // 0.24 — 이 세기에서 줄기 진폭은 기존 aWind 그대로
  const MAX_RUNTIME_WIND = TREE_RANGES.windStrength.max; // 0.9 — setWind 상한(바운딩 확장에 사용)
  const WIND_VERTEX_HEADER = 'uniform float uTime;\nuniform float uWindStrength;\nuniform float uWindHz;\n';
  const LEAF_WIND_VERTEX_PATCH = [
    '#include <begin_vertex>',
    '{',
    '  float v48w = uTime * uWindHz * 6.2831853;',
    '  float v48sway = aLeafWind.y * uWindStrength;',
    '  float v48wave = sin(v48w + aLeafWind.x) + 0.42 * sin(v48w * 2.17 + aLeafWind.x * 1.71 + 1.3);',
    '  vec3 v48delta = vec3(',
    '    v48sway * v48wave * uWindDir.x,',
    '    v48sway * 0.2 * sin(v48w * 1.31 + aLeafWind.x * 0.7),',
    '    v48sway * v48wave * uWindDir.y',
    '  );',
    '  #ifdef USE_INSTANCING',
    '    mat3 v48A = mat3(instanceMatrix);',
    '    vec3 v48localDelta = vec3(dot(v48A[0], v48delta), dot(v48A[1], v48delta), dot(v48A[2], v48delta)) / max(1e-6, dot(v48A[0], v48A[0]));',
    '    transformed += v48localDelta;',
    '  #else',
    '    transformed += v48delta;',
    '  #endif',
    '}',
  ].join('\n');
  for (const species of TREE_SPECIES) {
    const texInfo = generateLeafTextureData(species, cfg.leafTextureSize);
    let texture;
    try {
      texture = new THREE.DataTexture(texInfo.data, texInfo.size, texInfo.size, THREE.RGBAFormat);
      texture.name = 'V48Leaf_' + species;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
      texture.anisotropy = cfg.anisotropy;
      if (THREE.sRGBEncoding !== undefined) texture.encoding = THREE.sRGBEncoding;
      texture.needsUpdate = true;
    } catch (e) {
      // DataTexture 생성 불가 환경이면 최소 스텁(테스트/헤드리스 방어)
      throw new TypeError('darkchoco_v48_visuals: DataTexture 생성 실패 — ' + (e && e.message));
    }
    ownedTextures.add(texture);
    created.textures += 1;
    leafTextures[species] = texture;
    leafTextureInfo[species] = { size: texInfo.size, covered: texInfo.covered };

    const mat = new THREE.MeshStandardMaterial({
      name: 'V48LeafMat_' + species,
      map: texture,
      alphaTest: cfg.alphaTest,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.0,
      color: 0xffffff,
      depthWrite: true,
      fog: true,
    });
    // GPU 잎 바람 — begin_vertex 뒤 aLeafWind[phase,weight]·uTime·uWindStrength·uWindHz·uWindDir 로 delta 계산,
    // instanceMatrix 선형부의 역변환으로 로컬 transformed 에 적용(회전·스케일 비틀림 0). instanceMatrix 는 정적.
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uWindStrength = windUniforms.uWindStrength;
      shader.uniforms.uWindHz = windUniforms.uWindHz;
      shader.uniforms.uWindDir = windUniforms.uWindDir;
      shader.vertexShader = WIND_VERTEX_HEADER + 'uniform vec2 uWindDir;\nattribute vec2 aLeafWind;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        LEAF_WIND_VERTEX_PATCH
      );
    };
    mat.customProgramCacheKey = () => LEAF_WIND_CACHE_KEY;
    ownedMaterials.add(mat);
    created.materials += 1;
    leafMaterials[species] = mat;
  }

  /* ── 줄기 머지 재질 + aWind 정점 셰이더 바람 (잎과 동일 uTime·uWindStrength·uWindHz 유니폼 공유) ── */
  const trunkMaterial = new THREE.MeshStandardMaterial({
    name: 'V48TreeBarkMerged',
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    color: 0xffffff,
    fog: true,
  });
  trunkMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindHz = windUniforms.uWindHz;
    shader.vertexShader = WIND_VERTEX_HEADER + 'attribute float aWind;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n' +
      '{\n' +
      '  float v48w = uTime * uWindHz * 6.2831853;\n' +
      '  float v48gain = uWindStrength / ' + TRUNK_REF_STRENGTH.toFixed(4) + ';\n' +
      '  float v48WindPhase = transformed.x * 0.21 + transformed.z * 0.17;\n' +
      '  transformed.x += sin(v48w + v48WindPhase + transformed.y * 0.35) * aWind * v48gain;\n' +
      '  transformed.z += cos(v48w * 1.11 + v48WindPhase * 1.3 + transformed.y * 0.3) * aWind * 0.6 * v48gain;\n' +
      '}'
    );
  };
  trunkMaterial.customProgramCacheKey = () => TRUNK_WIND_CACHE_KEY;
  ownedMaterials.add(trunkMaterial);
  created.materials += 1;

  /* ── addTree 입력 검증(생성 단계 fail-closed) ── */
  function normalizeTreeInput(input) {
    if (!isPlainObject(input)) throw new TypeError('addTree: 객체 옵션이 필요합니다');
    for (const k of Object.keys(input)) {
      if (!ADD_TREE_KEYS.includes(k)) throw new TypeError('addTree: 알 수 없는 옵션 — ' + k);
    }
    const x = hasOwn(input, 'x') ? input.x : ADD_TREE_ALLOWED.x;
    const z = hasOwn(input, 'z') ? input.z : ADD_TREE_ALLOWED.z;
    const y = hasOwn(input, 'y') ? input.y : ADD_TREE_ALLOWED.y;
    const scale = hasOwn(input, 'scale') ? input.scale : ADD_TREE_ALLOWED.scale;
    const rotY = hasOwn(input, 'rotY') ? input.rotY : ADD_TREE_ALLOWED.rotY;
    const species = hasOwn(input, 'species') ? input.species : ADD_TREE_ALLOWED.species;
    if (!isFiniteNum(x) || !isFiniteNum(z) || !isFiniteNum(y)) throw new TypeError('addTree: x·z·y 는 유한한 숫자여야 합니다');
    if (!isFiniteNum(scale) || scale < 0.25 || scale > 4) throw new RangeError('addTree.scale: 0.25..4 범위여야 합니다');
    if (!isFiniteNum(rotY)) throw new TypeError('addTree.rotY: 유한한 숫자여야 합니다');
    if (!TREE_SPECIES.includes(species)) throw new TypeError('addTree.species: oak|pine|birch 중 하나여야 합니다');
    let seed = null;
    if (hasOwn(input, 'seed') && input.seed !== undefined) {
      if (!isInt(input.seed) || input.seed < SEED_RANGE[0] || input.seed > SEED_RANGE[1]) throw new TypeError('addTree.seed: 0..4294967295 정수여야 합니다');
      seed = input.seed;
    }
    return { x, z, y, scale, rotY, species, seed };
  }

  function addTree(input) {
    if (disposed) return null;
    const t = normalizeTreeInput(input);
    if (treeSpecs.length >= cfg.maxTrees) return null;
    const idx = treeSpecs.length;
    const seed = t.seed !== null ? t.seed : ((cfg.seed + Math.imul(idx + 1, 0x9e3779b1)) >>> 0);
    const rec = Object.freeze({ index: idx, x: t.x, y: t.y, z: t.z, scale: t.scale, rotY: t.rotY, species: t.species, seed });
    treeSpecs.push(rec);
    built = false; // 다음 build() 에서 재생성
    return rec;
  }

  function addTrees(list) {
    if (!Array.isArray(list)) return 0;
    let n = 0;
    for (const item of list) { if (addTree(item)) n += 1; }
    return n;
  }

  function disposeBuilt() {
    for (const mesh of builtMeshes) {
      if (mesh.parent) mesh.parent.remove(mesh);
      const geo = mesh.geometry;
      if (geo && ownedGeometries.has(geo)) {
        try { geo.dispose(); } catch (_) { /* 무시 */ }
        ownedGeometries.delete(geo);
      }
      if (mesh.dispose && typeof mesh.dispose === 'function' && mesh.isInstancedMesh) {
        try { mesh.dispose(); } catch (_) { /* 무시 */ }
      }
    }
    builtMeshes = [];
  }

  /* r147 Frustum.intersectsObject 는 geometry.boundingSphere 만 본다(인스턴스 행렬 미반영).
     종별 잎 카드 지오메트리에 인스턴스 카드 배치 + setWind 상한(0.9)까지의 최대 바람 이동량을 포함한
     boundingSphere/boundingBox 를 직접 기록해야 프러스텀 컬링이 정확해진다. */
  function writeLeafBounds(geometry, mesh, list) {
    geometry.computeBoundingSphere();
    const base = geometry.boundingSphere;
    const baseCenter = new THREE.Vector3().copy(base.center);
    const baseRadius = base.radius;
    const _m = new THREE.Matrix4();
    const _c = new THREE.Vector3();
    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const items = [];
    for (let i = 0; i < list.length; i += 1) {
      const it = list[i];
      mesh.getMatrixAt(i, _m);
      _c.copy(baseCenter).applyMatrix4(_m);
      // 최대 바람 delta 크기 = weight * strength * sqrt(1.42^2 + 0.2^2) ≈ weight * strength * 1.434
      const windMargin = it.weight * MAX_RUNTIME_WIND * 1.434;
      const r = baseRadius * it.scale + windMargin;
      items.push({ x: _c.x, y: _c.y, z: _c.z, r });
      if (_c.x - r < min.x) min.x = _c.x - r;
      if (_c.x + r > max.x) max.x = _c.x + r;
      if (_c.y - r < min.y) min.y = _c.y - r;
      if (_c.y + r > max.y) max.y = _c.y + r;
      if (_c.z - r < min.z) min.z = _c.z - r;
      if (_c.z + r > max.z) max.z = _c.z + r;
    }
    const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
    let radius = 0;
    for (const it of items) {
      const d = Math.hypot(it.x - center.x, it.y - center.y, it.z - center.z) + it.r;
      if (d > radius) radius = d;
    }
    geometry.boundingSphere = new THREE.Sphere(center, radius);
    geometry.boundingBox = new THREE.Box3(min, max);
  }

  function build() {
    if (disposed) return getStats();
    disposeBuilt();
    treeSeedCounter = 0;

    const trunkPos = [];
    const trunkNorm = [];
    const trunkCol = [];
    const trunkWind = [];
    const speciesInstances = { oak: [], pine: [], birch: [] };
    const speciesCount = { oak: 0, pine: 0, birch: 0 };
    let segmentCount = 0;
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

    const _q = new THREE.Quaternion();
    const _up = new THREE.Vector3(0, 1, 0);
    const _dir = new THREE.Vector3();
    const _mid = new THREE.Vector3();
    const _m4 = new THREE.Matrix4();
    const _euler = new THREE.Euler();
    const _one = new THREE.Vector3(1, 1, 1);
    const _col = [0, 0, 0];

    for (const tree of treeSpecs) {
      const rng = createRng(tree.seed);
      const skel = buildTreeSkeleton(tree.species, rng);
      const spec = TREE_SPECS[tree.species];
      speciesCount[tree.species] += 1;
      treeSeedCounter += 1;
      const cosR = Math.cos(tree.rotY), sinR = Math.sin(tree.rotY);
      const H = skel.height * tree.scale;

      // ① 줄기·가지 구간 → 원뿔대 지오메트리 → 월드 변환 → 머지 배열에 누적
      for (const seg of skel.segments) {
        const a = pv(tree.x + (seg.a.x * cosR + seg.a.z * sinR) * tree.scale, tree.y + seg.a.y * tree.scale, tree.z + (-seg.a.x * sinR + seg.a.z * cosR) * tree.scale);
        const b = pv(tree.x + (seg.b.x * cosR + seg.b.z * sinR) * tree.scale, tree.y + seg.b.y * tree.scale, tree.z + (-seg.b.x * sinR + seg.b.z * cosR) * tree.scale);
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (!(len > 1e-5)) continue;
        let geo;
        try {
          geo = new THREE.CylinderGeometry(seg.rb * tree.scale, seg.ra * tree.scale, len, seg.radial, seg.hSeg, true);
        } catch (_) {
          continue;
        }
        _dir.set(dx / len, dy / len, dz / len);
        _q.setFromUnitVectors(_up, _dir);
        _mid.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
        _m4.compose(_mid, _q, _one);
        geo.applyMatrix4(_m4);
        if (geo.attributes.uv) geo.deleteAttribute('uv');
        const flat = geo.index ? geo.toNonIndexed() : geo;
        const pAttr = flat.attributes.position;
        const nAttr = flat.attributes.normal;
        for (let i = 0; i < pAttr.count; i += 1) {
          const vx = pAttr.getX(i), vy = pAttr.getY(i), vz = pAttr.getZ(i);
          const nx = nAttr.getX(i), ny = nAttr.getY(i), nz = nAttr.getZ(i);
          trunkPos.push(vx, vy, vz);
          trunkNorm.push(nx, ny, nz);
          const hNorm = clamp((vy - tree.y) / Math.max(0.001, H), 0, 1);
          const ang = Math.atan2(vx - tree.x, vz - tree.z);
          barkColor(tree.species, hNorm, ang, vx, vz, tree.y, H, _col);
          trunkCol.push(_col[0], _col[1], _col[2]);
          trunkWind.push(Math.pow(hNorm, 1.7) * 0.10 * tree.scale);
          if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
          if (vy < minY) minY = vy; if (vy > maxY) maxY = vy;
          if (vz < minZ) minZ = vz; if (vz > maxZ) maxZ = vz;
        }
        if (flat !== geo) flat.dispose();
        geo.dispose();
        segmentCount += 1;
      }

      // ② 잎 클러스터 → 종별 인스턴스 목록(월드 좌표 + 쿼터니언 + 바람 위상)
      const tint = spec.tint;
      for (const cl of skel.clusters) {
        const wx = tree.x + (cl.x * cosR + cl.z * sinR) * tree.scale;
        const wy = tree.y + cl.y * tree.scale;
        const wz = tree.z + (-cl.x * sinR + cl.z * cosR) * tree.scale;
        _euler.set(cl.tiltX, tree.rotY + cl.yaw, cl.tiltZ, 'YXZ');
        _q.setFromEuler(_euler);
        speciesInstances[tree.species].push({
          px: wx, py: wy, pz: wz,
          qx: _q.x, qy: _q.y, qz: _q.z, qw: _q.w,
          scale: cl.scale * tree.scale,
          phase: cl.phase + wx * 0.13 + wz * 0.11,
          weight: cl.weight,
          tr: clamp(tint.base[0] + (cl.shade - 0.5) * 2 * tint.spread[0], 0.4, 1.25),
          tg: clamp(tint.base[1] + (cl.shade - 0.5) * 2 * tint.spread[1], 0.4, 1.25),
          tb: clamp(tint.base[2] + (cl.shade - 0.5) * 2 * tint.spread[2], 0.4, 1.25),
        });
      }
    }

    // ③ 줄기 머지 BufferGeometry 1개 (드로우콜 1)
    let trunkVertices = 0;
    let trunkTriangles = 0;
    if (trunkPos.length > 0) {
      const merged = new THREE.BufferGeometry();
      merged.name = 'V48TreeTrunksMerged';
      merged.setAttribute('position', new THREE.Float32BufferAttribute(trunkPos, 3));
      merged.setAttribute('normal', new THREE.Float32BufferAttribute(trunkNorm, 3));
      merged.setAttribute('color', new THREE.Float32BufferAttribute(trunkCol, 3));
      merged.setAttribute('aWind', new THREE.Float32BufferAttribute(trunkWind, 1));
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      // 줄기 바람 최대 이동량만큼 바운딩 확장(프러스텀 컬링 안전 여유)
      let maxTrunkWind = 0;
      for (let i = 0; i < trunkWind.length; i += 1) if (trunkWind[i] > maxTrunkWind) maxTrunkWind = trunkWind[i];
      const trunkMargin = maxTrunkWind * (MAX_RUNTIME_WIND / TRUNK_REF_STRENGTH) * 1.2;
      if (trunkMargin > 0) {
        merged.boundingSphere.radius += trunkMargin;
        merged.boundingBox.expandByScalar(trunkMargin);
      }
      const trunkMesh = new THREE.Mesh(merged, trunkMaterial);
      trunkMesh.frustumCulled = true;
      trunkMesh.name = 'V48TreeTrunkMesh';
      trunkMesh.castShadow = true;
      trunkMesh.receiveShadow = true;
      group.add(trunkMesh);
      builtMeshes.push(trunkMesh);
      ownedGeometries.add(merged);
      created.geometries += 1;
      trunkVertices = trunkPos.length / 3;
      trunkTriangles = trunkVertices / 3;
    }

    // ④ 종별 잎 InstancedMesh (인스턴스 컬러 틴트) — 종별 독립 leafCardGeometry 에 aLeafWind 1회 업로드,
    //    instanceMatrix 는 정적(바람은 onBeforeCompile 정점 셰이더의 uniform 으로만).
    const speciesMeshes = {};
    let totalLeafClusters = 0;
    const _color = new THREE.Color();
    for (const species of TREE_SPECIES) {
      const list = speciesInstances[species];
      if (list.length === 0) continue;
      const cardGeo = createLeafCardGeometry(THREE);
      cardGeo.name = 'V48LeafCardGeometry_' + species;
      const leafWindData = new Float32Array(list.length * 2);
      for (let i = 0; i < list.length; i += 1) {
        leafWindData[i * 2] = list[i].phase;
        leafWindData[i * 2 + 1] = list[i].weight;
      }
      const leafWindAttr = new THREE.InstancedBufferAttribute(leafWindData, 2);
      leafWindAttr.setUsage(THREE.StaticDrawUsage);
      leafWindAttr.needsUpdate = true;
      cardGeo.setAttribute('aLeafWind', leafWindAttr);
      ownedGeometries.add(cardGeo);
      created.geometries += 1;
      const inst = new THREE.InstancedMesh(cardGeo, leafMaterials[species], list.length);
      inst.name = 'V48TreeLeaves_' + species;
      inst.castShadow = false;
      inst.receiveShadow = false;
      inst.frustumCulled = true;
      inst.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      for (let i = 0; i < list.length; i += 1) {
        const it = list[i];
        _mid.set(it.px, it.py, it.pz);
        _q.set(it.qx, it.qy, it.qz, it.qw);
        _dir.set(it.scale, it.scale, it.scale);
        _m4.compose(_mid, _q, _dir);
        inst.setMatrixAt(i, _m4);
        _color.setRGB(it.tr, it.tg, it.tb);
        inst.setColorAt(i, _color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      writeLeafBounds(cardGeo, inst, list);
      inst.userData.v48Species = species;
      inst.userData.v48Instances = list;
      group.add(inst);
      builtMeshes.push(inst);
      speciesMeshes[species] = inst;
      totalLeafClusters += list.length;
    }
    built = true;
    // 빌드 직후 기준 자세(= update(0) 없이)도 바람 0 상태로 둔다
    windUniforms.uTime.value = 0;
    windUniforms.uWindStrength.value = windState.strength;
    windUniforms.uWindHz.value = windState.hz;
    windUniforms.uWindDir.value.set(cfg.windDir[0], cfg.windDir[1]);
    return getStats();
  }

  /* update(t) — GPU 바람 유니폼만 갱신. instanceMatrix 는 건드리지 않는다(needsUpdate 0회 · 업로드 0B). */
  function update(t) {
    if (disposed || !isFiniteNum(t)) return false;
    time = t;
    windUniforms.uTime.value = t;
    windUniforms.uWindStrength.value = windState.strength;
    windUniforms.uWindHz.value = windState.hz;
    return true;
  }

  function getStats() {
    let trunkVertices = 0;
    let trunkTriangles = 0;
    let leafClusters = 0;
    let drawCalls = 0;
    const speciesCounts = { oak: 0, pine: 0, birch: 0 };
    const speciesClusters = { oak: 0, pine: 0, birch: 0 };
    for (const t of treeSpecs) speciesCounts[t.species] += 1;
    for (const mesh of builtMeshes) {
      drawCalls += 1;
      if (mesh.isInstancedMesh) {
        const n = mesh.count || 0;
        leafClusters += n;
        const sp = mesh.userData.v48Species;
        if (sp && hasOwn(speciesClusters, sp)) speciesClusters[sp] += n;
      } else if (mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position) {
        trunkVertices += mesh.geometry.attributes.position.count;
        trunkTriangles += Math.floor(mesh.geometry.attributes.position.count / 3);
      }
    }
    return Object.freeze({
      built,
      trees: treeSpecs.length,
      speciesCounts: Object.freeze(speciesCounts),
      speciesClusters: Object.freeze(speciesClusters),
      leafClusters,
      trunkVertices,
      trunkTriangles,
      drawCalls,
      geometries: ownedGeometries.size,
      materials: ownedMaterials.size,
      textures: ownedTextures.size,
      createdGeometries: created.geometries,
      createdMaterials: created.materials,
      createdTextures: created.textures,
      time,
    });
  }

  function getTreeCount() { return treeSpecs.length; }

  function isDisposed() { return disposed; }

  function dispose() {
    if (disposeReport) return disposeReport;
    let errors = 0;
    disposeBuilt();
    for (const g of Array.from(ownedGeometries)) {
      try { g.dispose(); } catch (_) { errors += 1; }
      ownedGeometries.delete(g);
    }
    for (const m of Array.from(ownedMaterials)) {
      try { m.dispose(); } catch (_) { errors += 1; }
      ownedMaterials.delete(m);
    }
    for (const tx of Array.from(ownedTextures)) {
      try { tx.dispose(); } catch (_) { errors += 1; }
      ownedTextures.delete(tx);
    }
    if (group.parent) group.parent.remove(group);
    while (group.children.length > 0) group.remove(group.children[0]);
    disposed = true;
    disposeReport = Object.freeze({
      disposed: true,
      trees: treeSpecs.length,
      geometries: created.geometries,
      materials: created.materials,
      textures: created.textures,
      errors,
    });
    return disposeReport;
  }

  return {
    kind: 'realistic_tree_builder',
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    group,
    config: cfg,
    leafTextureInfo: Object.freeze(leafTextureInfo),
    addTree,
    addTrees,
    build,
    update,
    setWind(strength, hz) { // 선택적 런타임 미세 조정(잘못된 입력 무시) — 줄기·잎 공유 유니폼에 즉시 반영
      if (disposed) return false;
      let ok = false;
      if (isFiniteNum(strength) && strength >= 0 && strength <= TREE_RANGES.windStrength.max) { windState.strength = strength; ok = true; }
      if (isFiniteNum(hz) && hz >= TREE_RANGES.windHz.min && hz <= TREE_RANGES.windHz.max) { windState.hz = hz; ok = true; }
      if (ok) {
        windUniforms.uWindStrength.value = windState.strength;
        windUniforms.uWindHz.value = windState.hz;
      }
      return ok;
    },
    getTreeCount,
    getStats,
    dispose,
    isDisposed,
  };
}

export default {
  MODULE_ID, MODULE_VERSION, SEED_RANGE,
  OUTLINE_DEFAULTS, OUTLINE_RANGES, OUTLINE_SHADER,
  normalizeOutlineOptions, createTargetOutlineHighlighter,
  TREE_SPECIES, TREE_SPECIES_INDEX, TREE_SPECS, TREE_DEFAULTS, TREE_RANGES,
  normalizeTreeOptions, generateLeafTextureData, createRealisticTreeBuilder,
};
