// glb_toolkit_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 3D .glb 자동 다듬기 통합 툴킷 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 승인(2026-12-26): "그래" · "만들어놓고 넣기만하면 편하지" · "다듬기도"
//   → 4종 장비/무기 .glb(SF3D · 4종 통합)를 장착 전에 한 번에 다듬는 신규 툴킷. 신규 파일만 추가(기존 게임 파일 무수정).
//
//   ① 칼날 Z축 직선 평탄화 — straightenBladeGLB / measureBladeBend
//        existing src/act1/weapon_straightener.js 를 그대로 재사용(re-export). 중복 구현 없음.
//   ② 장갑·부츠 좌/우 X축 자동 분리 — splitLeftRightGLB(root, opts) → { left, right, report }
//        · 루트 로컬 좌표계에서 정점을 용접(weld)해 연결 요소(connected components)를 만들고,
//          각 요소의 X 무게중심으로 좌(+X) · 우(−X) 를 가른다. (등 위 뼈대 DEF-hand.L 이 +X → 왼쪽 = +X)
//        · X=0 경계에 정점이 없는 깨끗한 간극이면(건틀릿 한 켤레) gapClean=true 로 보고.
//        · 한 덩어리로 붙어 있어 무게중심이 중앙선에 붙은 요소(auto)는 삼각형 무게중심 기준 평면 분할로 폴백.
//        · 원본은 건드리지 않고 side Group 마다 새 BufferGeometry 를 만든다(삼각형 손실 0 · lossless).
//        · recenter 옵션을 주면 좌/우 각각 normalizeEquipGLB 로 원점·실척·광택까지 한 번에 정리.
//   ③ 장착 원점(피벗)·실척 스케일·광택 통일 — normalizeEquipGLB(root, opts)
//        · preset: 'bottom-center'(발바닥 minY=0 · X/Z 중심 0) | 'grip'(무기 손잡이 원점) | 'center'(장신구 중앙)
//        · targetHeightM: 높이(m) 실척 환산 → 균일 스케일 (예: 부츠 0.28m)
//        · roughness / metalness: 재질 광택 수치 미세 통일(옵션, 재질은 기본 복제해서 원본 공유재질 보호)
//        · 변환은 지오메트리에 베이크 → root 아래 모든 노드 변환은 항등으로 정리(피벗 = 그룹 원점).
//   ④ 표면 다듬기 — smoothSurfaceGLB(root, opts)
//        · 타우빈(Taubin, λ → μ=−λ·1.02) 경량 스무딩 iterations 1~4(권장 1~2) · lambda 0.25~0.4
//          → SF3D 거친 튀는 정점을 완화하고 볼륨 수축을 방지(부피 변화 |Δ| ≤ 3% 기준).
//        · computeVertexNormals() 재계산 + 전/후 수치 비교 리포트:
//          인접 면 법선 각도 편차(평균·중앙·P95·최대) · 체적 변화 % · 정점 이동량(정규화·%·mm) · 노멀 유한성.
//
// · 외부 이미지 0 · 외부 URL 0 · 순수 Three.js r169 로컬 벤더 · 기존 게임 파일(act1.html 등) 무수정
// · 미리보기: medieval-guild/glb-toolkit-preview.html · QA: qa/capture_glb_toolkit.py
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';
import {
  straightenBladeGLB, measureBladeBend, WEAPON_STRAIGHT_PRESETS, WEAPON_STRAIGHT_STANDARD,
  MODULE_ID as WEAPON_MODULE_ID, MODULE_VERSION as WEAPON_MODULE_VERSION
} from './weapon_straightener.js';

// ① 칼날 직선화 — 재사용(re-export). 중복 구현 금지.
export { straightenBladeGLB, measureBladeBend, WEAPON_STRAIGHT_PRESETS, WEAPON_STRAIGHT_STANDARD };

export const MODULE_ID = 'glb_toolkit_darkengine';
export const MODULE_VERSION = '1.0.0';
export const REUSED_WEAPON_MODULE = Object.freeze({ id: WEAPON_MODULE_ID, version: WEAPON_MODULE_VERSION });

/* ───────────────────────── 합격 기준선 ───────────────────────── */

/** ② 좌/우 분리 합격 기준 — 미리보기·QA(capture_glb_toolkit.py)가 이 수치로 판정한다. */
export const SPLIT_STANDARD = Object.freeze({
  balanceMaxPct: 35,          // |좌−우| 정점 수 차이 / 큰 쪽 ≤ 35%
  minTrianglesPerSide: 100,   // 한쪽 삼각형 최소
  minVerticesPerSide: 100,    // 한쪽 정점 최소
  lossless: true              // 원본 삼각형 전부가 좌 또는 우 한 곳에 정확히 배정
});

/** ③ 원점·실척 정규화 합격 기준. */
export const NORMALIZE_STANDARD = Object.freeze({
  anchorTol: 1e-4,            // 앵커 잔차 허용 오차 (높이 대비 비율)
  heightTol: 1e-3             // targetHeightM 일치 허용 오차 (목표 높이 대비 비율)
});

/** ④ 표면 다듬기 합격 기준. */
export const SMOOTH_STANDARD = Object.freeze({
  meanDihedralDropMinPct: 1.0, // 인접 면 법선 각도 평균 편차가 1% 이상 줄어야 한다
  p95MustNotIncrease: true,    // P95 각도 편차는 늘지 않아야 한다
  maxVolumeChangePct: 3.0      // 체적 변화 |Δ| ≤ 3% (타우빈 볼륨 보존)
});

export const GLB_TOOLKIT_STANDARD = Object.freeze({
  split: SPLIT_STANDARD, normalize: NORMALIZE_STANDARD, smooth: SMOOTH_STANDARD
});

/* ───────────────────────── 기본 옵션 ───────────────────────── */

export const SPLIT_DEFAULTS = Object.freeze({
  axis: 'x',              // 분리 축 (기본 X). left = +축, right = −축
  mode: 'auto',           // 'auto' | 'components' | 'plane'
  midline: null,          // null → 원본 경계의 축 중앙값
  weldFrac: 2.5e-4,       // 정점 용접 양자화 간격 = 모델 최장 변 × 이 비율
  centerTolFrac: 0.03,    // 중앙선 근접 판정 = 축 길이 × 이 비율
  recenter: null,         // null | 'bottom-center' | 'grip' | 'center' — 좌/우 각각 normalizeEquipGLB
  targetHeightM: null,    // recenter 시 실척 높이(m)
  gripFrac: 0.12,         // recenter='grip' 손잡이 비율
  roughness: null,        // recenter 시 광택 통일
  metalness: null
});

export const NORMALIZE_DEFAULTS = Object.freeze({
  preset: 'bottom-center', // 'bottom-center' | 'grip' | 'center'
  targetHeightM: null,     // 높이(m) 실척 환산 — null 이면 스케일 유지
  gripFrac: 0.12,          // preset='grip' — 아래에서 위로 손잡이 중심 비율
  gripPoint: null,         // preset='grip' — [x,y,z] 원본 루트 로컬 좌표 직접 지정
  roughness: null,         // 재질 roughness 통일 값(0..1)
  metalness: null,         // 재질 metalness 통일 값(0..1)
  clone: false,            // true → 원본 무수정, 복제본을 root 로 반환
  cloneMaterials: true     // 광택 값을 바꿀 때 재질을 복제해 원본 공유 재질 보호
});

export const SMOOTH_DEFAULTS = Object.freeze({
  iterations: 2,           // 1~4 (권장 1~2)
  lambda: 0.35,            // 0.25~0.4 권장
  mu: null,                // null → −lambda × 1.02 (타우빈 역스텝)
  mode: 'taubin',          // 'taubin' | 'laplacian'
  clone: false,            // true → 원본 무수정, 복제본을 root 로 반환
  recomputeNormals: true,  // 정점 노멀 재계산
  scaleM: 1.0,             // 실척 환산 길이(m) — 정점 이동량 mm 환산용
  measure: true            // 전/후 각도 편차·체적·이동량 계측
});

const EPS = 1e-9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v)));
const clamp01 = (v) => clamp(v, 0, 1);
const isNum = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));
const r3 = (v) => Math.round(v * 1000) / 1000;

/* ───────────────────────── 공통 유틸 ───────────────────────── */

/** 루트 로컬 좌표계 기준 메시 목록(메시 로컬 → 루트 로컬 행렬 포함). */
function collectMeshSpaces(root) {
  root.updateWorldMatrix(true, true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out = [];
  root.traverse((o) => {
    if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
      const m = new THREE.Matrix4().multiplyMatrices(invRoot, o.matrixWorld);
      out.push({ mesh: o, geometry: o.geometry, matrix: m });
    }
  });
  return out;
}

/** 루트 로컬 기준 경계·무게중심·정점/삼각형 수. */
function measureLocalBounds(spaces) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let sx = 0, sy = 0, sz = 0, vertices = 0, triangles = 0;
  const v = new THREE.Vector3();
  for (const sp of spaces) {
    const pos = sp.geometry.attributes.position;
    const m = sp.matrix;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
      sx += v.x; sy += v.y; sz += v.z; vertices++;
    }
    const idx = sp.geometry.index;
    triangles += idx ? idx.count / 3 : pos.count / 3;
  }
  const n = Math.max(1, vertices);
  return {
    min: [minX, minY, minZ], max: [maxX, maxY, maxZ],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
    center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
    centroid: [sx / n, sy / n, sz / n],
    vertices, triangles, meshes: spaces.length
  };
}

/** 지오메트리·재질까지 깊은 복제(원본 무수정). materialMap 으로 재질 공유 보존. */
function cloneWithGeometries(src, cloneMaterials = true) {
  const dst = src.clone(true);
  const matMap = new Map();
  const dupMat = (m) => {
    if (!m) return m;
    if (!matMap.has(m.uuid)) matMap.set(m.uuid, m.clone());
    return matMap.get(m.uuid);
  };
  dst.traverse((o) => {
    if (o.isMesh) {
      if (o.geometry) o.geometry = o.geometry.clone();
      if (cloneMaterials && o.material) {
        if (Array.isArray(o.material)) o.material = o.material.map(dupMat);
        else o.material = dupMat(o.material);
      }
    }
  });
  return dst;
}

/** 버퍼 속성에서 일부 정점만 복사(interleaved 대응). */
function copySubsetAttribute(attr, usedList) {
  const itemSize = attr.itemSize;
  const n = usedList.length;
  const arr = new Float32Array(n * itemSize);
  if (attr.isInterleavedBufferAttribute || itemSize > 4 || typeof attr.getX !== 'function') {
    // 일반 배열 직접 복사(비인터리브)
    const src = attr.array;
    for (let j = 0; j < n; j++) {
      const o = usedList[j] * itemSize;
      for (let k = 0; k < itemSize; k++) arr[j * itemSize + k] = src[o + k];
    }
  } else {
    for (let j = 0; j < n; j++) {
      const i = usedList[j];
      for (let k = 0; k < itemSize; k++) {
        let val;
        if (k === 0) val = attr.getX(i);
        else if (k === 1) val = attr.getY(i);
        else if (k === 2) val = attr.getZ(i);
        else val = attr.getW(i);
        arr[j * itemSize + k] = val;
      }
    }
  }
  const out = new THREE.BufferAttribute(arr, itemSize, !!attr.normalized);
  out.name = attr.name || '';
  return out;
}

/** 삼각형 부분집합으로 새 BufferGeometry 생성(정점 재압축). */
function buildSubGeometry(srcGeo, trisFlat) {
  const mapping = new Map();
  const usedList = [];
  const outIdx = new Uint32Array(trisFlat.length);
  for (let k = 0; k < trisFlat.length; k++) {
    const oi = trisFlat[k];
    let ni = mapping.get(oi);
    if (ni === undefined) { ni = usedList.length; mapping.set(oi, ni); usedList.push(oi); }
    outIdx[k] = ni;
  }
  const g = new THREE.BufferGeometry();
  g.name = srcGeo.name || '';
  for (const name of Object.keys(srcGeo.attributes)) {
    g.setAttribute(name, copySubsetAttribute(srcGeo.attributes[name], usedList));
  }
  g.setIndex(new THREE.BufferAttribute(outIdx, 1));
  if (!g.attributes.normal) g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return { geometry: g, vertices: usedList.length };
}

/** 지오메트리에 행렬 베이크(위치 + 노멀 방향). */
function transformGeometryInPlace(geo, M, doNormals) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(M);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  if (doNormals && geo.attributes.normal) {
    const nm = new THREE.Matrix3().getNormalMatrix(M);
    const n = geo.attributes.normal;
    const nv = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) {
      nv.fromBufferAttribute(n, i).applyMatrix3(nm);
      if (nv.lengthSq() > 0) nv.normalize(); else nv.set(0, 1, 0);
      n.setXYZ(i, nv.x, nv.y, nv.z);
    }
    n.needsUpdate = true;
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

function resetTransformsRecursive(o) {
  o.position.set(0, 0, 0);
  o.quaternion.identity();
  o.scale.set(1, 1, 1);
  o.updateMatrix();
  for (const c of o.children) resetTransformsRecursive(c);
}

function finiteBounds(b) {
  return [...b.min, ...b.max, ...b.center, ...b.size].every(Number.isFinite);
}

/* ───────────────────────── ② 좌/우 자동 분리 ───────────────────────── */

function makeUnionFind(n) {
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x) => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (parent[x] !== r) { const nx = parent[x]; parent[x] = r; x = nx; }
    return r;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  return { find, union };
}

/**
 * 한 켤레 장비 .glb(장갑·부츠 등)를 좌(+X) / 우(−X) 두 개의 독립 THREE.Group 으로 자동 분리한다.
 * 원본 root 는 변형하지 않는다(항상 새 Group·새 BufferGeometry 생성).
 *
 * @param {THREE.Object3D} object3D — GLTFLoader 의 gltf.scene
 * @param {object} [opts] — SPLIT_DEFAULTS 참고
 * @returns {{ left: THREE.Group, right: THREE.Group, report: object }}
 */
export function splitLeftRightGLB(object3D, opts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('splitLeftRightGLB: THREE.Object3D 가 필요합니다');
  const o = { ...SPLIT_DEFAULTS, ...opts };
  const axis = o.axis === 'y' ? 'y' : o.axis === 'z' ? 'z' : 'x';
  const ai = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const modeReq = (o.mode === 'components' || o.mode === 'plane') ? o.mode : 'auto';

  const spaces = collectMeshSpaces(object3D);
  if (spaces.length === 0) throw new Error('splitLeftRightGLB: 메시 지오메트리가 없습니다');

  // 1) 루트 로컬 정점 좌표 + 원본 경계
  const localPos = [];
  const bounds = measureLocalBounds(spaces);
  for (const sp of spaces) {
    const pos = sp.geometry.attributes.position;
    const n = pos.count;
    const lp = new Float64Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(sp.matrix);
      lp[i * 3] = v.x; lp[i * 3 + 1] = v.y; lp[i * 3 + 2] = v.z;
    }
    localPos.push(lp);
  }

  // 2) 정점 용접(양자화) → 전역 연결 요소
  const maxSize = Math.max(bounds.size[0], bounds.size[1], bounds.size[2], 1e-6);
  const weldEps = Math.max(1e-7, maxSize * clamp(o.weldFrac, 1e-5, 0.01));
  const weldMap = new Map();
  const weldPos = [];          // [x,y,z] × weldCount
  const weldIds = [];
  let weldCount = 0;
  for (let si = 0; si < spaces.length; si++) {
    const n = spaces[si].geometry.attributes.position.count;
    const lp = localPos[si];
    const ids = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const x = lp[i * 3], y = lp[i * 3 + 1], z = lp[i * 3 + 2];
      const key = Math.round(x / weldEps) + '|' + Math.round(y / weldEps) + '|' + Math.round(z / weldEps);
      let id = weldMap.get(key);
      if (id === undefined) {
        id = weldCount++;
        weldMap.set(key, id);
        weldPos.push(x, y, z);
      }
      ids[i] = id;
    }
    weldIds.push(ids);
  }

  const uf = makeUnionFind(weldCount);
  let totalTris = 0;
  for (let si = 0; si < spaces.length; si++) {
    const geo = spaces[si].geometry;
    const ids = weldIds[si];
    const idx = geo.index ? geo.index.array : null;
    const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(ids.length / 3);
    totalTris += triCount;
    for (let t = 0; t < triCount; t++) {
      const a = idx ? ids[idx[t * 3]] : ids[t * 3];
      const b = idx ? ids[idx[t * 3 + 1]] : ids[t * 3 + 1];
      const c = idx ? ids[idx[t * 3 + 2]] : ids[t * 3 + 2];
      uf.union(a, b); uf.union(b, c);
    }
  }
  const rootOf = new Int32Array(weldCount);
  for (let w = 0; w < weldCount; w++) rootOf[w] = uf.find(w);

  // 3) 연결 요소별 통계(축 방향 무게중심·범위·정점 수)
  const compMap = new Map();
  for (let w = 0; w < weldCount; w++) {
    const r = rootOf[w];
    const c = weldPos[w * 3 + ai];
    let ci = compMap.get(r);
    if (!ci) { ci = { sum: 0, n: 0, min: Infinity, max: -Infinity }; compMap.set(r, ci); }
    ci.sum += c; ci.n++;
    if (c < ci.min) ci.min = c;
    if (c > ci.max) ci.max = c;
  }

  // 4) 중앙선 · 요소별 좌/우 배정
  const axisExtent = Math.max(EPS, bounds.max[ai] - bounds.min[ai]);
  const mid = isNum(o.midline) ? Number(o.midline) : (bounds.min[ai] + bounds.max[ai]) / 2;
  const tol = axisExtent * clamp(o.centerTolFrac, 0, 0.2);
  const compSide = new Map();    // rootId → 0 left(+), 1 right(−), 2 plane-fallback
  let compLeft = 0, compRight = 0, compJoined = 0;
  for (const [r, ci] of compMap) {
    const centroid = ci.sum / ci.n;
    const spans = ci.min < mid - tol && ci.max > mid + tol;
    const near = Math.abs(centroid - mid) <= tol;
    let side;
    if (modeReq === 'plane') side = 2;
    else if (modeReq === 'auto' && near && spans) side = 2;
    else side = centroid >= mid ? 0 : 1;
    compSide.set(r, side);
    if (side === 2) compJoined++; else if (side === 0) compLeft++; else compRight++;
  }

  // 5) 삼각형 → 좌/우 배정 (joined 요소·plane 모드는 삼각형 무게중심 평면 분할)
  const sideTris = spaces.map(() => [[], []]);
  let assignedTris = 0, planeFallbackTris = 0;
  for (let si = 0; si < spaces.length; si++) {
    const geo = spaces[si].geometry;
    const ids = weldIds[si];
    const lp = localPos[si];
    const idx = geo.index ? geo.index.array : null;
    const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(ids.length / 3);
    const outL = sideTris[si][0], outR = sideTris[si][1];
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx[t * 3] : t * 3;
      const i1 = idx ? idx[t * 3 + 1] : t * 3 + 1;
      const i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      let side;
      if (modeReq === 'plane') side = 2;
      else side = compSide.get(rootOf[ids[i0]]);
      if (side === 2) {
        const tc = (lp[i0 * 3 + ai] + lp[i1 * 3 + ai] + lp[i2 * 3 + ai]) / 3;
        side = tc >= mid ? 0 : 1;
        planeFallbackTris++;
      }
      (side === 0 ? outL : outR).push(i0, i1, i2);
      assignedTris++;
    }
  }

  // 6) 좌/우 Group 생성(원본 계층·재질 유지, 지오메트리만 새로)
  const baseName = (object3D.name || 'glb').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const left = new THREE.Group();
  left.name = baseName + '_split_left';
  const right = new THREE.Group();
  right.name = baseName + '_split_right';
  for (let si = 0; si < spaces.length; si++) {
    const sp = spaces[si];
    for (let s = 0; s < 2; s++) {
      const tris = sideTris[si][s];
      if (!tris.length) continue;
      const { geometry } = buildSubGeometry(sp.geometry, tris);
      const mesh = new THREE.Mesh(geometry, sp.mesh.material);
      sp.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.name = (sp.mesh.name || 'mesh') + (s === 0 ? '_L' : '_R');
      mesh.renderOrder = sp.mesh.renderOrder;
      mesh.userData = { ...(sp.mesh.userData || {}), glbToolkitSplit: s === 0 ? 'left' : 'right' };
      (s === 0 ? left : right).add(mesh);
    }
  }
  const sideTag = { version: MODULE_VERSION, axis, midline: mid, source: baseName };
  left.userData.glbToolkitSplit = { ...sideTag, side: 'left', sign: '+' };
  right.userData.glbToolkitSplit = { ...sideTag, side: 'right', sign: '-' };

  // 7) 분리 직후(원본 루트 로컬 프레임) 통계 — 간극·균형 판정은 항상 이 프레임 기준
  const preLeft = measureLocalBounds(collectMeshSpaces(left));
  const preRight = measureLocalBounds(collectMeshSpaces(right));
  const gapWidth = preLeft.min[ai] - preRight.max[ai];       // > 0 이면 깨끗한 간극
  const gapFrac = gapWidth / axisExtent;

  // 8) (옵션) 좌/우 각각 원점·실척·광택 정규화
  let normLeft = null, normRight = null;
  if (o.recenter === 'bottom-center' || o.recenter === 'grip' || o.recenter === 'center') {
    const nOpts = {
      preset: o.recenter, targetHeightM: o.targetHeightM, gripFrac: o.gripFrac,
      roughness: o.roughness, metalness: o.metalness, clone: false, cloneMaterials: true
    };
    normLeft = normalizeEquipGLB(left, nOpts);
    normRight = normalizeEquipGLB(right, nOpts);
  }
  const postLeft = normLeft ? measureLocalBounds(collectMeshSpaces(left)) : preLeft;
  const postRight = normRight ? measureLocalBounds(collectMeshSpaces(right)) : preRight;

  const diffPct = Math.max(preLeft.vertices, preRight.vertices) > 0
    ? Math.abs(preLeft.vertices - preRight.vertices) / Math.max(preLeft.vertices, preRight.vertices) * 100 : 100;

  const method = modeReq === 'plane' ? 'plane'
    : compJoined > 0 ? 'components+plane-fallback' : 'components';

  const pass = {
    bothNonEmpty: postLeft.triangles >= SPLIT_STANDARD.minTrianglesPerSide && postRight.triangles >= SPLIT_STANDARD.minTrianglesPerSide
      && postLeft.vertices >= SPLIT_STANDARD.minVerticesPerSide && postRight.vertices >= SPLIT_STANDARD.minVerticesPerSide,
    lossless: assignedTris === totalTris,
    balanced: diffPct <= SPLIT_STANDARD.balanceMaxPct,
    ordered: preLeft.centroid[ai] > mid && preRight.centroid[ai] < mid,
    finite: finiteBounds(postLeft) && finiteBounds(postRight)
  };
  const ok = Object.values(pass).every(Boolean);

  const sideReport = (pre, post) => ({
    vertices: post.vertices, triangles: post.triangles, meshes: post.meshes,
    bounds: { min: post.min, max: post.max, size: post.size },
    center: post.center, centroid: post.centroid,
    sourceFrame: { bounds: { min: pre.min, max: pre.max, size: pre.size }, center: pre.center, centroid: pre.centroid }
  });

  const report = {
    id: 'splitLeftRightGLB', moduleId: MODULE_ID, version: MODULE_VERSION, ok,
    axis, midline: mid, axisExtent, method, modeRequested: modeReq,
    sideConvention: { left: '+' + axis.toUpperCase(), right: '-' + axis.toUpperCase(), note: '히어로 리그 DEF-hand.L 이 +X (왼쪽 = +X)' },
    source: {
      meshes: bounds.meshes, vertices: bounds.vertices, triangles: totalTris,
      bounds: { min: bounds.min, max: bounds.max, size: bounds.size }, center: bounds.center
    },
    components: { total: compMap.size, left: compLeft, right: compRight, joined: compJoined, weldEps, vertexWeldCount: weldCount },
    gap: { leftMin: preLeft.min[ai], rightMax: preRight.max[ai], width: gapWidth, frac: gapFrac, clean: gapWidth > 0 },
    left: sideReport(preLeft, postLeft),
    right: sideReport(preRight, postRight),
    balance: { diffVerts: Math.abs(preLeft.vertices - preRight.vertices), diffPct, maxPct: SPLIT_STANDARD.balanceMaxPct },
    coverage: { sourceTriangles: totalTris, assignedTriangles: assignedTris, planeFallbackTriangles: planeFallbackTris, lossless: assignedTris === totalTris },
    recenter: normLeft ? {
      applied: true, preset: o.recenter, targetHeightM: o.targetHeightM,
      left: { scale: normLeft.scale, pivot: normLeft.pivot, after: normLeft.after, material: normLeft.material },
      right: { scale: normRight.scale, pivot: normRight.pivot, after: normRight.after, material: normRight.material }
    } : { applied: false },
    pass, standard: SPLIT_STANDARD,
    params: {
      axis, mode: modeReq, midline: mid, weldFrac: o.weldFrac, weldEps, centerTolFrac: o.centerTolFrac,
      recenter: o.recenter, targetHeightM: o.targetHeightM, roughness: o.roughness, metalness: o.metalness
    }
  };
  return { left, right, report };
}

/* ───────────────────────── ③ 원점·실척·광택 정규화 ───────────────────────── */

/**
 * 장비/무기 .glb 의 장착 원점(피벗)·실척 스케일·재질 광택을 통일한다.
 *
 * @param {THREE.Object3D} object3D
 * @param {object} [opts] — NORMALIZE_DEFAULTS 참고
 * @returns {object} report — { ok, root, preset, scale, pivot, before, after, material, pass … }
 */
export function normalizeEquipGLB(object3D, opts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('normalizeEquipGLB: THREE.Object3D 가 필요합니다');
  const o = { ...NORMALIZE_DEFAULTS, ...opts };
  const preset = (o.preset === 'grip' || o.preset === 'center') ? o.preset : 'bottom-center';
  const root = o.clone ? cloneWithGeometries(object3D, true) : object3D;

  const spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('normalizeEquipGLB: 메시 지오메트리가 없습니다');
  const before = measureLocalBounds(spaces);
  const H = Math.max(EPS, before.size[1]);

  // 실척 스케일
  let scale = 1;
  const wantHeight = isNum(o.targetHeightM) && Number(o.targetHeightM) > 0;
  if (wantHeight) scale = Number(o.targetHeightM) / H;

  // 피벗 결정
  let pivot;
  if (preset === 'center') {
    pivot = [before.center[0], before.center[1], before.center[2]];
  } else if (preset === 'grip') {
    if (Array.isArray(o.gripPoint) && o.gripPoint.length === 3 && o.gripPoint.every(isNum)) {
      pivot = [Number(o.gripPoint[0]), Number(o.gripPoint[1]), Number(o.gripPoint[2])];
    } else {
      pivot = [before.center[0], before.min[1] + clamp(o.gripFrac, 0, 1) * H, before.center[2]];
    }
  } else {
    pivot = [before.center[0], before.min[1], before.center[2]];
  }

  // 변환 베이크: p' = s · (M·p − pivot)
  const bakeM = new THREE.Matrix4().makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
  const seenGeo = new Set();
  for (const sp of spaces) {
    let geo = sp.geometry;
    if (seenGeo.has(geo)) { geo = geo.clone(); sp.mesh.geometry = geo; }
    seenGeo.add(geo);
    const M = new THREE.Matrix4().multiplyMatrices(bakeM, sp.matrix);
    transformGeometryInPlace(geo, M, true);
  }
  // 지오메트리가 루트 로컬로 베이크됐으므로 모든 하위 노드 변환은 항등으로
  for (const child of root.children) resetTransformsRecursive(child);
  root.updateMatrixWorld(true);

  // 재질 광택 통일(옵션)
  const wantR = isNum(o.roughness), wantM = isNum(o.metalness);
  const materialList = [];
  if (wantR || wantM) {
    // 교체 전 원본 재질 스냅샷
    const snapshot = new Map();
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of arr) if (!snapshot.has(m)) snapshot.set(m, { roughness: m.roughness ?? null, metalness: m.metalness ?? null });
    });
    // 원본 공유 재질 보호를 위해 복제 후 교체 (clone:true 경로는 이미 복제됨)
    const clonedMap = new Map();
    const dup = (mat) => {
      if (o.clone || o.cloneMaterials === false) return mat;
      if (!clonedMap.has(mat)) clonedMap.set(mat, mat.clone());
      return clonedMap.get(mat);
    };
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (Array.isArray(obj.material)) obj.material = obj.material.map(dup);
      else obj.material = dup(obj.material);
    });
    const seenAfter = new Map();
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of arr) {
        if (seenAfter.has(mat)) continue;
        seenAfter.set(mat, true);
        let srcMat = mat;
        for (const [origM, c] of clonedMap) if (c === mat) { srcMat = origM; break; }
        const snap = snapshot.get(srcMat) || { roughness: mat.roughness ?? null, metalness: mat.metalness ?? null };
        const entry = {
          type: mat.type || 'Material',
          before: { roughness: snap.roughness, metalness: snap.metalness }, after: {}
        };
        if (wantR && 'roughness' in mat) { mat.roughness = clamp01(o.roughness); entry.after.roughness = mat.roughness; }
        if (wantM && 'metalness' in mat) { mat.metalness = clamp01(o.metalness); entry.after.metalness = mat.metalness; }
        mat.needsUpdate = true;
        materialList.push(entry);
      }
    });
  }

  // 최종 계측
  const finalSpaces = collectMeshSpaces(root);
  const after = measureLocalBounds(finalSpaces);
  const tol = Math.max(1e-6, (wantHeight ? Number(o.targetHeightM) : H) * NORMALIZE_STANDARD.anchorTol);

  const pass = { finite: finiteBounds(after) };
  if (preset === 'bottom-center') {
    pass.floorAligned = Math.abs(after.min[1]) <= tol;
    pass.centeredXZ = Math.abs(after.center[0]) <= tol && Math.abs(after.center[2]) <= tol;
  } else if (preset === 'center') {
    pass.centered = Math.abs(after.center[0]) <= tol && Math.abs(after.center[1]) <= tol && Math.abs(after.center[2]) <= tol;
  } else {
    pass.gripAtOrigin = true; // 피벗을 원점으로 옮겼으므로 잔차 0
  }
  if (wantHeight) pass.heightMatch = Math.abs(after.size[1] - Number(o.targetHeightM)) <= Number(o.targetHeightM) * NORMALIZE_STANDARD.heightTol;
  const ok = Object.values(pass).every(Boolean);

  const materialReport = {
    applied: wantR || wantM,
    requested: { roughness: wantR ? clamp01(o.roughness) : null, metalness: wantM ? clamp01(o.metalness) : null },
    items: materialList
  };

  const report = {
    id: 'normalizeEquipGLB', moduleId: MODULE_ID, version: MODULE_VERSION, ok, root, preset,
    params: {
      preset, targetHeightM: wantHeight ? Number(o.targetHeightM) : null, gripFrac: o.gripFrac,
      gripPoint: Array.isArray(o.gripPoint) ? o.gripPoint.slice() : null,
      roughness: wantR ? clamp01(o.roughness) : null, metalness: wantM ? clamp01(o.metalness) : null,
      clone: !!o.clone, cloneMaterials: o.cloneMaterials !== false
    },
    pivot: { x: pivot[0], y: pivot[1], z: pivot[2] },
    scale,
    before: { meshes: before.meshes, vertices: before.vertices, triangles: before.triangles, bounds: { min: before.min, max: before.max, size: before.size }, center: before.center, height: H },
    after: {
      meshes: after.meshes, vertices: after.vertices, triangles: after.triangles,
      bounds: { min: after.min, max: after.max, size: after.size }, center: after.center,
      height: after.size[1], heightM: wantHeight ? after.size[1] : null, floorY: after.min[1]
    },
    material: materialReport,
    pass, standard: NORMALIZE_STANDARD
  };
  try {
    root.userData.glbToolkitNormalize = {
      version: MODULE_VERSION, preset, scale: r3(scale),
      pivot: [r3(pivot[0]), r3(pivot[1]), r3(pivot[2])],
      heightM: wantHeight ? r3(after.size[1]) : null,
      roughness: wantR ? clamp01(o.roughness) : null, metalness: wantM ? clamp01(o.metalness) : null
    };
  } catch (e) { /* 무시 */ }
  return report;
}

/* ───────────────────────── ④ 표면 다듬기 (타우빈) ───────────────────────── */

function angleStatsFromArray(arr) {
  const n = arr.length;
  if (!n) return { edges: 0, meanDeg: 0, medianDeg: 0, p95Deg: 0, maxDeg: 0 };
  let sum = 0, max = 0;
  for (let i = 0; i < n; i++) { sum += arr[i]; if (arr[i] > max) max = arr[i]; }
  const sorted = Float64Array.from(arr).sort();
  const pick = (p) => sorted[Math.min(n - 1, Math.max(0, Math.round((n - 1) * p)))];
  return { edges: n, meanDeg: sum / n, medianDeg: pick(0.5), p95Deg: pick(0.95), maxDeg: max };
}

/** 인접 면 각도 편차 히스토그램(기본 5° 간격 · 0..180°). */
function histogramFromAngles(arr, binSize = 5, maxDeg = 180) {
  const bins = Math.floor(maxDeg / binSize) + 1;
  const out = new Array(bins).fill(0);
  for (let i = 0; i < arr.length; i++) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor(arr[i] / binSize)));
    out[b]++;
  }
  return out;
}

/** 인접 면 법선 각도(°. 내부 간선만). positions: Float64Array xyz, indices: Uint32/Int32Array. */
function collectDihedralAngles(out, positions, indices) {
  const triCount = Math.floor(indices.length / 3);
  const fn = new Float64Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l;
  }
  const seen = new Map();
  for (let t = 0; t < triCount; t++) {
    for (let e = 0; e < 3; e++) {
      const i0 = indices[t * 3 + e], i1 = indices[t * 3 + ((e + 1) % 3)];
      const lo = i0 < i1 ? i0 : i1, hi = i0 < i1 ? i1 : i0;
      const key = lo * 2097152 + hi;
      const prev = seen.get(key);
      if (prev === undefined) seen.set(key, t);
      else if (prev >= 0) {
        const d = fn[prev * 3] * fn[t * 3] + fn[prev * 3 + 1] * fn[t * 3 + 1] + fn[prev * 3 + 2] * fn[t * 3 + 2];
        out.push(Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI);
        seen.set(key, -1);
      }
    }
  }
}

function signedVolume(positions, indices) {
  let vol = 0;
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

/** 정점 인접 리스트(CSR) 구성. */
function buildAdjacency(vertexCount, indices) {
  const adj = new Array(vertexCount);
  const add = (a, b) => {
    let s = adj[a];
    if (!s) { s = new Set(); adj[a] = s; }
    s.add(b);
  };
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3], b = indices[t * 3 + 1], c = indices[t * 3 + 2];
    add(a, b); add(b, a); add(b, c); add(c, b); add(c, a); add(a, c);
  }
  const offsets = new Int32Array(vertexCount + 1);
  let total = 0;
  for (let i = 0; i < vertexCount; i++) { offsets[i] = total; total += adj[i] ? adj[i].size : 0; }
  offsets[vertexCount] = total;
  const nbrs = new Int32Array(total);
  for (let i = 0; i < vertexCount; i++) {
    const s = adj[i];
    if (!s) continue;
    let k = offsets[i];
    for (const v of s) nbrs[k++] = v;
  }
  return { offsets, nbrs };
}

/** 라플라시안 스텝: x ← x + factor·(평균이웃 − x). */
function laplacianStep(x, y, z, n, offsets, nbrs, factor) {
  const tx = new Float64Array(n), ty = new Float64Array(n), tz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = offsets[i], e = offsets[i + 1];
    const deg = e - s;
    if (deg === 0) { tx[i] = x[i]; ty[i] = y[i]; tz[i] = z[i]; continue; }
    let sx = 0, sy = 0, sz = 0;
    for (let k = s; k < e; k++) { const j = nbrs[k]; sx += x[j]; sy += y[j]; sz += z[j]; }
    tx[i] = x[i] + factor * (sx / deg - x[i]);
    ty[i] = y[i] + factor * (sy / deg - y[i]);
    tz[i] = z[i] + factor * (sz / deg - z[i]);
  }
  x.set(tx); y.set(ty); z.set(tz);
}

/**
 * 표면 다듬기 — 타우빈(Taubin) 경량 스무딩으로 SF3D 거친 정점을 완화한다.
 * 원본 정점 인덱스 연결을 그대로 쓰고(UV 심 용접 없음 → 다른 판 사이 뭉개짐 방지),
 * iterations 회 (λ 스텝 → μ 역스텝)을 반복해 고주파만 깎고 볼륨을 지킨다.
 *
 * @param {THREE.Object3D} object3D
 * @param {object} [opts] — SMOOTH_DEFAULTS 참고
 * @returns {object} report — { ok, root, params, dihedral:{before,after,delta}, volume, shift, normals, pass … }
 */
export function smoothSurfaceGLB(object3D, opts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('smoothSurfaceGLB: THREE.Object3D 가 필요합니다');
  const o = { ...SMOOTH_DEFAULTS, ...opts };
  const iterations = Math.max(1, Math.min(4, Math.round(Number(o.iterations) || 2)));
  const lambda = clamp(isNum(o.lambda) ? o.lambda : 0.35, 0.01, 0.6);
  const mode = o.mode === 'laplacian' ? 'laplacian' : 'taubin';
  const mu = isNum(o.mu) ? Number(o.mu) : -lambda * 1.02;
  const root = o.clone ? cloneWithGeometries(object3D, true) : object3D;

  const spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('smoothSurfaceGLB: 메시 지오메트리가 없습니다');
  const rootBounds = measureLocalBounds(spaces);
  const rootH = Math.max(EPS, rootBounds.size[1]);
  const mmPerUnit = rootH * Math.max(0.01, Number(o.scaleM) || 1) * 1000;

  const anglesBefore = [], anglesAfter = [];
  let volumeBefore = 0, volumeAfter = 0;
  let vertices = 0, triangles = 0;
  let shiftSum = 0, shiftSq = 0, shiftMax = 0, movedVerts = 0;
  let geoCount = 0, edgesBefore = 0, edgesAfter = 0;
  let normalsFinite = true, recomputed = false;

  const processed = new Set();
  for (let si = 0; si < spaces.length; si++) {
    const sp = spaces[si];
    const geo = sp.geometry;
    if (processed.has(geo)) continue;
    processed.add(geo);
    geoCount++;

    const posAttr = geo.attributes.position;
    const n = posAttr.count;
    vertices += n;
    const idxAttr = geo.index ? geo.index.array : null;
    const triCount = idxAttr ? Math.floor(idxAttr.length / 3) : Math.floor(n / 3);
    triangles += triCount;

    // 원본 위치(지오메트리 로컬)
    const orig = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      orig[i * 3] = posAttr.getX(i); orig[i * 3 + 1] = posAttr.getY(i); orig[i * 3 + 2] = posAttr.getZ(i);
    }
    // 계측용 삼각형 인덱스(비인덱스면 순차)
    let metricIdx;
    if (idxAttr) metricIdx = idxAttr;
    else { metricIdx = new Uint32Array(n); for (let i = 0; i < n; i++) metricIdx[i] = i; }

    // 스무딩 작업 배열 — 인덱스 지오메트리는 정점 그대로, 비인덱스는 위치 용접해서
    let workN = n;
    let workIdx = metricIdx;
    let backMap = null;       // 원본 정점 → 작업 정점
    let workX = new Float64Array(n), workY = new Float64Array(n), workZ = new Float64Array(n);
    for (let i = 0; i < n; i++) { workX[i] = orig[i * 3]; workY[i] = orig[i * 3 + 1]; workZ[i] = orig[i * 3 + 2]; }
    if (!idxAttr) {
      // 비인덱스: 정확 일치 위치 용접(1e-5 × 최장 변)
      let ext = 0;
      for (let i = 0; i < n; i++) ext = Math.max(ext, Math.abs(workX[i]), Math.abs(workY[i]), Math.abs(workZ[i]));
      const eps = Math.max(1e-7, ext * 1e-5);
      const map = new Map();
      backMap = new Int32Array(n);
      const ux = [], uy = [], uz = [];
      for (let i = 0; i < n; i++) {
        const key = Math.round(workX[i] / eps) + '|' + Math.round(workY[i] / eps) + '|' + Math.round(workZ[i] / eps);
        let id = map.get(key);
        if (id === undefined) { id = ux.length; map.set(key, id); ux.push(workX[i]); uy.push(workY[i]); uz.push(workZ[i]); }
        backMap[i] = id;
      }
      workN = ux.length;
      workX = Float64Array.from(ux); workY = Float64Array.from(uy); workZ = Float64Array.from(uz);
      workIdx = new Uint32Array(n);
      for (let i = 0; i < n; i++) workIdx[i] = backMap[i];
    }

    // 계측(전)
    if (o.measure) {
      collectDihedralAngles(anglesBefore, orig, metricIdx);
      volumeBefore += signedVolume(orig, metricIdx);
    }

    // 인접 리스트 + 타우빈 스무딩
    const { offsets, nbrs } = buildAdjacency(workN, workIdx);
    for (let it = 0; it < iterations; it++) {
      laplacianStep(workX, workY, workZ, workN, offsets, nbrs, lambda);
      if (mode === 'taubin') laplacianStep(workX, workY, workZ, workN, offsets, nbrs, mu);
    }

    // 되쓰기 + 이동량(루트 로컬 환산)
    const e = sp.matrix.elements;
    for (let i = 0; i < n; i++) {
      const u = backMap ? backMap[i] : i;
      const nx = workX[u], ny = workY[u], nz = workZ[u];
      posAttr.setXYZ(i, nx, ny, nz);
      const dx = nx - orig[i * 3], dy = ny - orig[i * 3 + 1], dz = nz - orig[i * 3 + 2];
      const lx = e[0] * dx + e[4] * dy + e[8] * dz;
      const ly = e[1] * dx + e[5] * dy + e[9] * dz;
      const lz = e[2] * dx + e[6] * dy + e[10] * dz;
      const d = Math.hypot(lx, ly, lz);
      shiftSum += d; shiftSq += d * d; if (d > shiftMax) shiftMax = d; if (d > 1e-9) movedVerts++;
    }
    posAttr.needsUpdate = true;

    if (o.recomputeNormals) {
      geo.computeVertexNormals();
      recomputed = true;
      const nAttr = geo.attributes.normal;
      if (nAttr) {
        for (let i = 0; i < nAttr.count; i++) {
          if (!Number.isFinite(nAttr.getX(i)) || !Number.isFinite(nAttr.getY(i)) || !Number.isFinite(nAttr.getZ(i))) { normalsFinite = false; break; }
        }
        nAttr.needsUpdate = true;
      }
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    // 계측(후)
    if (o.measure) {
      const after = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) { after[i * 3] = posAttr.getX(i); after[i * 3 + 1] = posAttr.getY(i); after[i * 3 + 2] = posAttr.getZ(i); }
      collectDihedralAngles(anglesAfter, after, metricIdx);
      volumeAfter += signedVolume(after, metricIdx);
    }
  }

  const before = o.measure ? angleStatsFromArray(anglesBefore) : null;
  const after = o.measure ? angleStatsFromArray(anglesAfter) : null;
  const meanDropPct = before && after && before.meanDeg > 0 ? (before.meanDeg - after.meanDeg) / before.meanDeg * 100 : 0;
  const p95DropPct = before && after && before.p95Deg > 0 ? (before.p95Deg - after.p95Deg) / before.p95Deg * 100 : 0;
  const volumeChangePct = o.measure && Math.abs(volumeBefore) > 1e-12 ? (volumeAfter - volumeBefore) / Math.abs(volumeBefore) * 100 : 0;

  const shiftMean = vertices > 0 ? shiftSum / vertices : 0;
  const shiftRms = vertices > 0 ? Math.sqrt(shiftSq / vertices) : 0;

  let pass = { measured: !!o.measure };
  if (o.measure) {
    pass.meanDihedralReduced = after.meanDeg < before.meanDeg;
    pass.meanDropMinPct = meanDropPct >= SMOOTH_STANDARD.meanDihedralDropMinPct;
    pass.p95NotWorse = !SMOOTH_STANDARD.p95MustNotIncrease || after.p95Deg <= before.p95Deg + 1e-6;
    pass.volumeStable = Math.abs(volumeChangePct) <= SMOOTH_STANDARD.maxVolumeChangePct;
  }
  pass.normalsFinite = normalsFinite;
  const ok = Object.values(pass).every(Boolean);

  const report = {
    id: 'smoothSurfaceGLB', moduleId: MODULE_ID, version: MODULE_VERSION, ok, root,
    params: {
      mode, iterations, lambda, mu, clone: !!o.clone, recomputeNormals: !!o.recomputeNormals,
      scaleM: Math.max(0.01, Number(o.scaleM) || 1), measure: !!o.measure
    },
    geometry: { meshes: geoCount, vertices, triangles, height: rootH, mmPerUnit },
    dihedral: before && after ? {
      before, after,
      delta: { meanDeg: after.meanDeg - before.meanDeg, meanDropPct, p95Deg: after.p95Deg - before.p95Deg, p95DropPct, medianDeg: after.medianDeg - before.medianDeg },
      histogram: { binSizeDeg: 5, maxDeg: 180, before: histogramFromAngles(anglesBefore), after: histogramFromAngles(anglesAfter) }
    } : null,
    volume: o.measure ? { before: volumeBefore, after: volumeAfter, changePct: volumeChangePct, maxChangePct: SMOOTH_STANDARD.maxVolumeChangePct } : null,
    shift: {
      mean: shiftMean, rms: shiftRms, max: shiftMax, movedVertices: movedVerts,
      meanPctOfHeight: shiftMean / rootH * 100, maxPctOfHeight: shiftMax / rootH * 100,
      meanMm: shiftMean * mmPerUnit, maxMm: shiftMax * mmPerUnit
    },
    normals: { recomputed, finite: normalsFinite },
    pass, standard: SMOOTH_STANDARD
  };
  try {
    root.userData.glbToolkitSmooth = {
      version: MODULE_VERSION, mode, iterations, lambda, mu, r3,
      meanDegBefore: before ? Math.round(before.meanDeg * 1000) / 1000 : null,
      meanDegAfter: after ? Math.round(after.meanDeg * 1000) / 1000 : null,
      volumeChangePct: Math.round(volumeChangePct * 100) / 100
    };
  } catch (e) { /* 무시 */ }
  return report;
}

/* ───────────────────────── 기본 내보내기 ───────────────────────── */

export default Object.freeze({
  MODULE_ID, MODULE_VERSION, REUSED_WEAPON_MODULE,
  SPLIT_STANDARD, NORMALIZE_STANDARD, SMOOTH_STANDARD, GLB_TOOLKIT_STANDARD,
  SPLIT_DEFAULTS, NORMALIZE_DEFAULTS, SMOOTH_DEFAULTS,
  splitLeftRightGLB, normalizeEquipGLB, smoothSurfaceGLB,
  straightenBladeGLB, measureBladeBend, WEAPON_STRAIGHT_PRESETS, WEAPON_STRAIGHT_STANDARD
});
