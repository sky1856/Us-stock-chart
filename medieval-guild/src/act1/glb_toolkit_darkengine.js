// glb_toolkit_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 3D .glb 자동 다듬기 통합 툴킷 v2.0 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 승인(2026-12-26): "그래" · "만들어놓고 넣기만하면 편하지" · "다듬기도" → PR #834로 v1.0.0(4종) 완성
//   → "계속 업그레이드 가능할까" → v2.0.0: UV 경계 고정 스무딩 · 자동 LOD · 소켓 자동 피팅 추가 (기존 API 100% 하위 호환).
//
//   [v1.0.0 — 그대로 유지]
//   ① 칼날 Z축 직선 평탄화 — straightenBladeGLB / measureBladeBend
//        existing src/act1/weapon_straightener.js 를 그대로 재사용(re-export). 중복 구현 없음.
//   ② 장갑·부츠 좌/우 X축 자동 분리 — splitLeftRightGLB(root, opts) → { left, right, report }
//        left = +X(왼손) · right = −X(오른손) · 삼각형 손실 0(lossless) · recenter 옵션 지원.
//   ③ 장착 원점(피벗)·실척 스케일·광택 통일 — normalizeEquipGLB(root, opts)
//        preset: 'bottom-center' | 'grip' | 'center' · targetHeightM(m) · roughness/metalness 통일.
//   ④ 표면 다듬기 — smoothSurfaceGLB(root, opts) (타우빈 Taubin, λ → μ=−λ·1.02)
//
//   [v2.0.0 신규]
//   ⑤ UV 경계 고정(Border-Locked) 타우빈 스무딩 — smoothSurfaceGLB v2 옵션
//        · 문제: glTF .glb 는 UV seam 에서 같은 3D 좌표 정점이 사본으로 쪼개져 있어(v1: 인덱스별 독립 이동)
//          v1 근접샷에서 seam 이 벌어져 '검은 틈새 선'이 생겼다.
//        · 해결: 동일 3D 좌표 정점을 위치 그룹으로 묶어 함께 이동(seamMode 'weld', 기본) → 틈새 0,
//          또는 seam·열린 경계 정점을 고정(seamMode 'pin' / pinBorderVertices: true) → 틈새 0.
//        · seam 사본 정점 노멀을 그룹 평균으로 맞춰(weldNormals: true) 음영 이음매도 제거.
//        · 리포트에 seam 계측: seamGroups · 최대 틈새(mm) · 찢어진 그룹 수(전/후) · crackFree.
//        · seamMode: 'off' 은 v1.0.0 레거시 동작(비교·검수용).
//   ⑥ 자동 경량화(LOD) — buildLodLevels(root, [1.0, 0.5, 0.25], opts) → { lod, levels, report }
//        · vertex clustering(UV 버킷 인식 · 위치 셀 평균으로 seam 봉합) + 목표 비율까지 셀 크기 이분 탐색.
//        · THREE.LOD 호환(거리 0/12/30m — Batch 9 ai_glb_lod_policy_v1 act2_siege 12m→LOD1, 30m→LOD2).
//        · 단계별 삼각형/정점 수 · 실제 비율 · 목표 오차(%) 리포트. 정적 장비·무기·소품 전용(스킨/모프 미지원).
//   ⑦ 장비/무기 소켓 자동 피팅 — computeSocketFit(mesh, socketSpec) → { root, report }
//        · DEF-hand.R / DEF-forearm.L / DEF-head / back 프리셋(SOCKET_PRESETS).
//        · 그립 피벗(무기는 blade straightener 직선화 연동) · 장축 +Y 정렬(주성분축 PCA) · 실척 스케일(m).
//        · 좌우 X축 부호 규약 상수화 HANDEDNESS_CONVENTION: left = +X(DEF-hand.L) / right = −X(DEF-hand.R) — PR #834 정본.
//          (제미나이 Batch 9 ai_glb_pair_slot_map_v1 의 right=x>=0 / left=x<0 는 반대 → 이 규약으로 정렬.)
//        · bone 부착용 attach { position, quaternion, scale } (viewer-apose SWORD_MOUNT / SHIELD_MOUNT 정렬행렬).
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
export const MODULE_VERSION = '2.0.0';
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

/** ④ 표면 다듬기 합격 기준 (v2: seam 틈새 0 포함). */
export const SMOOTH_STANDARD = Object.freeze({
  meanDihedralDropMinPct: 1.0, // 인접 면 법선 각도 평균 편차가 1% 이상 줄어야 한다
  p95MustNotIncrease: true,     // P95 각도 편차는 늘지 않아야 한다
  maxVolumeChangePct: 3.0,      // 체적 변화 |Δ| ≤ 3% (타우빈 볼륨 보존)
  crackFree: true,              // ⑤ seam 위치 그룹이 스무딩 후에도 찢어지지 않는다 (찢어진 그룹 0)
  seamGapMmMax: 0.001           // seam 최대 틈새(mm) ≤ 0.001mm (부동소수점 여유)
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
  measure: true,           // 전/후 각도 편차·체적·이동량 계측
  // ── v2.0 신규 (기본값이 곧 경계 고정 스무딩) ──
  seamMode: 'weld',        // 'weld' UV seam 동일 좌표 그룹 함께 이동 | 'pin' seam·열린 경계 고정 | 'off' v1 레거시
  pinBorderVertices: false,// true → seam 그룹 + 열린 경계 정점 고정 (seamMode 'pin' 과 동일)
  weldNormals: true,       // seam 사본 정점 노멀을 그룹 평균으로 맞춤 (음영 이음매 제거)
  seamEpsFrac: 5e-5,       // 위치 그룹 판정 양자화 간격 = 지오메트리 최장 변 × 이 비율
  maxStepFrac: 0.45        // 스텝당 정점 이동 상한 = 최단 인접 간선 길이 × 이 비율 (얇은 삼각형 접힘 방지, null=끔)
});

/* ───────────────────────── v2.0 신규 기준선 · 규약 ───────────────────────── */

/** ⑥ 자동 LOD 합격 기준. */
export const LOD_STANDARD = Object.freeze({
  maxRatioErrorPct: 10,     // 목표 비율 대비 실제 삼각형 비율 오차 (퍼센트포인트)
  monotonic: true,          // 단계마다 삼각형 수 엄격 감소
  maxLevels: 4,
  usesThreeLOD: true        // THREE.LOD 호환
});

export const LOD_DEFAULTS = Object.freeze({
  distances: Object.freeze([0, 12, 30]),  // THREE.LOD 전환 거리(m) — Batch 9 act2_siege: 12m→LOD1, 30m→LOD2
  labels: Object.freeze(['LOD0_ORIGINAL', 'LOD1_MEDIUM', 'LOD2_LIGHTWEIGHT', 'LOD3_MIN']),
  uvAware: true,            // UV 버킷별 클러스터(텍스처 보존) · 클러스터 위치는 위치 셀 평균(seam 봉합)
  maxIter: 22,              // 셀 크기 이분 탐색 횟수
  recomputeNormals: false,
  clone: true
});

/** ⑦ 소켓 자동 피팅 합격 기준. */
export const SOCKET_STANDARD = Object.freeze({
  tiltMaxDeg: 0.5,          // 장축 +Y 정렬 후 기울기 최대
  heightTolPct: 0.1,        // 실척 높이 일치 오차 (%)
  pivotTol: 1e-4            // 피벗 잔차 (실척 높이 대비 비율)
});

export const SOCKET_DEFAULTS = Object.freeze({
  clone: true,              // 원본 무수정
  align: true,              // 장축 +Y 정렬
  straighten: true          // weaponStraighten 소켓이면 blade straightener 연동
});

/**
 * ⑦ 좌우 X축 부호 규약 — PR #834 정본.
 * 히어로 리그(Mixamo)는 DEF-hand.L 이 +X(왼쪽), DEF-hand.R 이 −X(오른쪽). 정면 = −Z · 위/장축 = +Y.
 * 제미나이 Batch 9 ai_glb_pair_slot_map_v1(right=x>=0 / left=x<0)은 반대 → 이 규약으로 정렬할 것.
 */
export const HANDEDNESS_CONVENTION = Object.freeze({
  id: 'darksalt-handedness-v1',
  note: 'left = +X (DEF-hand.L) · right = −X (DEF-hand.R) · front = −Z · up/long = +Y',
  left: Object.freeze({ sign: 1, axis: '+X', handBone: 'DEF-hand.L', forearmBone: 'DEF-forearm.L', footBone: 'DEF-foot.L' }),
  right: Object.freeze({ sign: -1, axis: '-X', handBone: 'DEF-hand.R', forearmBone: 'DEF-forearm.R', footBone: 'DEF-foot.R' }),
  center: Object.freeze({ sign: 0, axis: '0' }),
  front: '-Z', up: '+Y', longAxis: '+Y',
  batch9Mismatch: 'ai_glb_pair_slot_map_v1: right=x>=0 / left=x<0 (반대) → 반드시 이 규약으로 변환'
});

/**
 * ⑦ 소켓 프리셋 — viewer-apose.html / act1_hero_mixamo.js 의 SWORD_MOUNT · SHIELD_MOUNT 실장착 값 기준.
 * socketOffset 은 weapon_metrics 'socketOffset_applyToMesh' (메시를 그만큼 +이동하면 그립/뒷면 중심이 원점) → 피벗 = −socketOffset.
 */
export const SOCKET_PRESETS = Object.freeze({
  'DEF-hand.R': Object.freeze({
    labelKo: '오른손 무기 소켓 (DEF-hand.R)', bone: 'DEF-hand.R', side: 'right', category: 'weapon',
    anchor: 'grip', gripFrac: 0.12,
    socketOffset: Object.freeze([0.0021, 0.3820, 0.0296]),   // 화염 대검 그립 중심 → 원점 (SWORD_MOUNT.socket)
    weaponStraighten: true, weaponId: null,                  // weaponId 주면 straightener 프리셋(handleCutoff · scaleM) 연동
    targetHeightM: null,                                     // null → weaponId 프리셋 scaleM(실척 m)
    mount: Object.freeze({
      position: Object.freeze([0.010, 0.100, 0.012]), scale: 1.06,
      cols: Object.freeze([[0, -1, 0], [0, 0, 1], [-1, 0, 0]]), twistDeg: 0, preRotZDeg: 0
    })
  }),
  'DEF-forearm.L': Object.freeze({
    labelKo: '왼팔 방패 소켓 (DEF-forearm.L)', bone: 'DEF-forearm.L', side: 'left', category: 'shield',
    anchor: 'back-center',
    socketOffset: Object.freeze([0, 0, 0.0064]),             // SHIELD_MOUNT.socket
    weaponStraighten: false, weaponId: null,
    targetHeightM: 0.95,                                     // 카이트/타워 방패 실척 기본값(m) — 옵션으로 덮어쓰기
    mount: Object.freeze({
      position: Object.freeze([-0.0750, 0.170, -0.012]), scale: 0.76,
      cols: Object.freeze([[0, 0, 1], [0, -1, 0], [1, 0, 0]]), twistDeg: 0, preRotZDeg: -11.4
    })
  }),
  'DEF-head': Object.freeze({
    labelKo: '머리 소켓 (DEF-head)', bone: 'DEF-head', side: 'center', category: 'helm',
    anchor: 'bottom-center', socketOffset: null,
    weaponStraighten: false, weaponId: null,
    targetHeightM: 0.32,                                     // 투구 실척 기본값(m)
    mount: Object.freeze({
      position: Object.freeze([0, 0, 0]), scale: 1,
      cols: Object.freeze([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), twistDeg: 0, preRotZDeg: 0
    })
  }),
  'back': Object.freeze({
    labelKo: '등 소켓 (back · 망토)', bone: 'DEF-spine.003', side: 'center', category: 'cloak',
    anchor: 'top-center', socketOffset: null,
    weaponStraighten: false, weaponId: null,
    targetHeightM: 1.15,                                     // 망토 실척 기본값(m)
    mount: Object.freeze({
      position: Object.freeze([0, 0, 0]), scale: 1,
      cols: Object.freeze([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), twistDeg: 0, preRotZDeg: 0
    })
  })
});

export const SOCKET_ALIASES = Object.freeze({
  'hand.R': 'DEF-hand.R', 'handR': 'DEF-hand.R', 'hand_r': 'DEF-hand.R', 'weapon_r': 'DEF-hand.R',
  'forearm.L': 'DEF-forearm.L', 'forearmL': 'DEF-forearm.L', 'forearm_l': 'DEF-forearm.L', 'offhand_l': 'DEF-forearm.L', 'shield': 'DEF-forearm.L',
  'head': 'DEF-head', 'DEF-headR': 'DEF-head', 'helm': 'DEF-head',
  'DEF-back': 'back', 'cloak': 'back', 'spine.003': 'back', 'DEF-spine.003': 'back', 'DEF-spine003': 'back'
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

/** ⑤ seam 포함(위치 그룹 토폴로지) 인접 면 법선 각도 — v2 표면 평활도 판정 기준. */
function collectDihedralAnglesWelded(out, wPos, wIdx, nodeCount) {
  const triCount = Math.floor(wIdx.length / 3);
  const fn = new Float64Array(triCount * 3);
  const valid = new Uint8Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const i0 = wIdx[t * 3], i1 = wIdx[t * 3 + 1], i2 = wIdx[t * 3 + 2];
    if (i0 === i1 || i1 === i2 || i0 === i2) continue;
    const a = i0 * 3, b = i1 * 3, c = i2 * 3;
    const ux = wPos[b] - wPos[a], uy = wPos[b + 1] - wPos[a + 1], uz = wPos[b + 2] - wPos[a + 2];
    const vx = wPos[c] - wPos[a], vy = wPos[c + 1] - wPos[a + 1], vz = wPos[c + 2] - wPos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-20) continue;
    fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l;
    valid[t] = 1;
  }
  const seen = new Map();
  for (let t = 0; t < triCount; t++) {
    if (!valid[t]) continue;
    for (let e = 0; e < 3; e++) {
      const i0 = wIdx[t * 3 + e], i1 = wIdx[t * 3 + ((e + 1) % 3)];
      const lo = i0 < i1 ? i0 : i1, hi = i0 < i1 ? i1 : i0;
      const key = lo * nodeCount + hi;
      const prev = seen.get(key);
      if (prev === undefined) seen.set(key, t);
      else if (prev >= 0) {
        if (valid[prev]) {
          const d = fn[prev * 3] * fn[t * 3] + fn[prev * 3 + 1] * fn[t * 3 + 1] + fn[prev * 3 + 2] * fn[t * 3 + 2];
          out.push(Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI);
        }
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

/** 라플라시안 스텝: x ← x + factor·(평균이웃 − x). pinned[i]=1 고정 · maxStep[i] 이동 상한(접힘 방지). */
function laplacianStep(x, y, z, n, offsets, nbrs, factor, pinned, maxStep) {
  const tx = new Float64Array(n), ty = new Float64Array(n), tz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (pinned && pinned[i]) { tx[i] = x[i]; ty[i] = y[i]; tz[i] = z[i]; continue; }
    const s = offsets[i], e = offsets[i + 1];
    const deg = e - s;
    if (deg === 0) { tx[i] = x[i]; ty[i] = y[i]; tz[i] = z[i]; continue; }
    let sx = 0, sy = 0, sz = 0;
    for (let k = s; k < e; k++) { const j = nbrs[k]; sx += x[j]; sy += y[j]; sz += z[j]; }
    let dx = factor * (sx / deg - x[i]), dy = factor * (sy / deg - y[i]), dz = factor * (sz / deg - z[i]);
    if (maxStep) {
      const lim = maxStep[i];
      const d = Math.hypot(dx, dy, dz);
      if (d > lim && d > 1e-15) { const k = lim / d; dx *= k; dy *= k; dz *= k; }
    }
    tx[i] = x[i] + dx; ty[i] = y[i] + dy; tz[i] = z[i] + dz;
  }
  x.set(tx); y.set(ty); z.set(tz);
}

/** 노드별 스텝 상한 = 최단 인접 간선 길이 × frac. */
function computeStepLimits(gx, gy, gz, n, offsets, nbrs, frac) {
  const lim = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = offsets[i], e = offsets[i + 1];
    let m = Infinity;
    for (let k = s; k < e; k++) {
      const j = nbrs[k];
      const d = Math.hypot(gx[j] - gx[i], gy[j] - gy[i], gz[j] - gz[i]);
      if (d > 1e-12 && d < m) m = d;
    }
    lim[i] = Number.isFinite(m) ? m * frac : Infinity;
  }
  return lim;
}

/** ⑤ 위치 그룹 — 동일 3D 좌표(UV seam 사본 포함) 정점을 양자화 키로 묶는다. */
function buildPositionGroups(orig, n, eps) {
  const inv = 1 / eps;
  const map = new Map();
  const groupOf = new Int32Array(n);
  const sx = [], sy = [], sz = [], cnt = [];
  for (let i = 0; i < n; i++) {
    const x = orig[i * 3], y = orig[i * 3 + 1], z = orig[i * 3 + 2];
    const key = Math.round(x * inv) + '|' + Math.round(y * inv) + '|' + Math.round(z * inv);
    let id = map.get(key);
    if (id === undefined) { id = sx.length; map.set(key, id); sx.push(0); sy.push(0); sz.push(0); cnt.push(0); }
    groupOf[i] = id; sx[id] += x; sy[id] += y; sz[id] += z; cnt[id]++;
  }
  const count = sx.length;
  const gx = new Float64Array(count), gy = new Float64Array(count), gz = new Float64Array(count);
  const size = new Int32Array(count);
  for (let g = 0; g < count; g++) { gx[g] = sx[g] / cnt[g]; gy[g] = sy[g] / cnt[g]; gz[g] = sz[g] / cnt[g]; size[g] = cnt[g]; }
  const multi = [];
  for (let g = 0; g < count; g++) if (size[g] > 1) multi.push(g);
  const memberStart = new Int32Array(count + 1);
  for (let g = 0; g < count; g++) memberStart[g + 1] = memberStart[g] + size[g];
  const memberList = new Int32Array(n);
  const fill = memberStart.slice(0, count);
  for (let i = 0; i < n; i++) { const g = groupOf[i]; memberList[fill[g]++] = i; }
  return { groupOf, count, gx, gy, gz, size, multi, memberStart, memberList };
}

/** 그룹 내 사본 간 최대 거리(틈새, 지오메트리 로컬 단위). */
function groupSpread(arr, members, start, end) {
  let maxD = 0;
  for (let a = start; a < end; a++) {
    const ia = members[a];
    for (let b = a + 1; b < end; b++) {
      const ib = members[b];
      const d = Math.hypot(arr[ia * 3] - arr[ib * 3], arr[ia * 3 + 1] - arr[ib * 3 + 1], arr[ia * 3 + 2] - arr[ib * 3 + 2]);
      if (d > maxD) maxD = d;
    }
  }
  return maxD;
}

/** 열린 경계(삼각형 1개만 붙은 간선) 노드 수 — 위치 그룹 공간 기준. */
function countBoundaryGroups(nodeOf, metricIdx, triCount, nodeCount) {
  const edgeCount = new Map();
  for (let t = 0; t < triCount; t++) {
    const a = nodeOf[metricIdx[t * 3]], b = nodeOf[metricIdx[t * 3 + 1]], c = nodeOf[metricIdx[t * 3 + 2]];
    const tri = [[a, b], [b, c], [c, a]];
    for (let k = 0; k < 3; k++) {
      const u = tri[k][0], v = tri[k][1];
      const lo = u < v ? u : v, hi = u < v ? v : u;
      const key = lo * nodeCount + hi;
      edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
    }
  }
  const mark = new Uint8Array(nodeCount);
  let count = 0;
  for (const [key, c] of edgeCount) {
    if (c !== 1) continue;
    const lo = Math.floor(key / nodeCount), hi = key - lo * nodeCount;
    if (!mark[lo]) { mark[lo] = 1; count++; }
    if (!mark[hi]) { mark[hi] = 1; count++; }
  }
  return { count, mark };
}

/**
 * ④⑤ 표면 다듬기 — 타우빈(Taubin) 경량 스무딩 + UV 경계 고정(v2.0).
 *
 * · v1 방식(인덱스별 독립 이동)은 UV seam 사본 정점이 서로 다른 이웃을 받아 따로 움직여
 *   근접샷에서 seam 이 벌어지는 '검은 틈새 선'이 생겼다.
 * · v2 기본(seamMode 'weld')은 동일 3D 좌표 정점을 위치 그룹으로 묶어 함께 이동 → seam 틈새 0.
 *   seamMode 'pin' (또는 pinBorderVertices:true)은 seam·열린 경계 정점을 고정하고 내부만 깎는다 → 틈새 0.
 *   seamMode 'off' 는 v1.0.0 레거시 동작(비교용).
 * · weldNormals:true 면 seam 사본 정점들의 노멀을 위치 그룹 평균으로 맞춰 음영 이음매도 없앤다.
 *
 * @param {THREE.Object3D} object3D
 * @param {object} [opts] — SMOOTH_DEFAULTS 참고
 * @returns {object} report — { ok, root, params, dihedral, volume, shift, normals, seam, pass … }
 */
export function smoothSurfaceGLB(object3D, opts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('smoothSurfaceGLB: THREE.Object3D 가 필요합니다');
  const o = { ...SMOOTH_DEFAULTS, ...opts };
  const iterations = Math.max(1, Math.min(4, Math.round(Number(o.iterations) || 2)));
  const lambda = clamp(isNum(o.lambda) ? o.lambda : 0.35, 0.01, 0.6);
  const mode = o.mode === 'laplacian' ? 'laplacian' : 'taubin';
  const mu = isNum(o.mu) ? Number(o.mu) : -lambda * 1.02;
  const seamMode = o.pinBorderVertices ? 'pin' : (o.seamMode === 'off' || o.seamMode === 'pin' ? o.seamMode : 'weld');
  const weldNormals = o.weldNormals !== false && seamMode !== 'off';
  const seamEpsFrac = clamp(isNum(o.seamEpsFrac) ? o.seamEpsFrac : 5e-5, 1e-7, 1e-2);
  const root = o.clone ? cloneWithGeometries(object3D, true) : object3D;

  const spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('smoothSurfaceGLB: 메시 지오메트리가 없습니다');
  const rootBounds = measureLocalBounds(spaces);
  const rootH = Math.max(EPS, rootBounds.size[1]);
  const mmPerUnit = rootH * Math.max(0.01, Number(o.scaleM) || 1) * 1000;

  const anglesBefore = [], anglesAfter = [];
  const surfBefore = [], surfAfter = [];
  let volumeBefore = 0, volumeAfter = 0;
  let vertices = 0, triangles = 0;
  let shiftSum = 0, shiftSq = 0, shiftMax = 0, movedVerts = 0;
  let geoCount = 0;
  let normalsFinite = true, recomputed = false;

  const seam = {
    mode: seamMode, weldNormals, epsFrac: seamEpsFrac,
    groups: 0, seamGroups: 0, seamVertices: 0, boundaryGroups: 0, pinnedGroups: 0,
    tornGroupsBefore: 0, tornGroupsAfter: 0,
    maxGapBefore: 0, maxGapAfter: 0, gapSumAfter: 0,
    maxGapBeforeMm: 0, maxGapAfterMm: 0, meanGapAfterMm: 0, crackFree: true
  };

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

    const orig = new Float64Array(n * 3);
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
      orig[i * 3] = x; orig[i * 3 + 1] = y; orig[i * 3 + 2] = z;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const ext = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-6);
    const eps = Math.max(1e-9, ext * seamEpsFrac);
    const tearTol = Math.max(1e-7, ext * 1e-6);

    let metricIdx;
    if (idxAttr) metricIdx = idxAttr;
    else { metricIdx = new Uint32Array(n); for (let i = 0; i < n; i++) metricIdx[i] = i; }

    // ⑤ 위치 그룹(항상) — seam 틈새 계측 + v2 스무딩 이동 노드
    const pg = buildPositionGroups(orig, n, eps);
    seam.groups += pg.count;
    seam.seamGroups += pg.multi.length;
    for (const g of pg.multi) {
      seam.seamVertices += pg.size[g];
      const b = groupSpread(orig, pg.memberList, pg.memberStart[g], pg.memberStart[g + 1]);
      if (b > seam.maxGapBefore) seam.maxGapBefore = b;
      if (b > tearTol) seam.tornGroupsBefore++;
    }
    const boundary = countBoundaryGroups(pg.groupOf, metricIdx, triCount, pg.count);
    seam.boundaryGroups += boundary.count;

    const legacyPerVertex = (seamMode === 'off' && !!idxAttr);

    // 이동 노드 준비
    let nodeOf, nodeCount, gx, gy, gz, pinned = null;
    if (legacyPerVertex) {
      // v1 레거시: 정점 인덱스별 독립(UV seam 사본이 따로 움직여 찢어짐)
      nodeCount = n;
      nodeOf = null;
      gx = new Float64Array(n); gy = new Float64Array(n); gz = new Float64Array(n);
      for (let i = 0; i < n; i++) { gx[i] = orig[i * 3]; gy[i] = orig[i * 3 + 1]; gz[i] = orig[i * 3 + 2]; }
    } else {
      nodeCount = pg.count;
      nodeOf = pg.groupOf;
      gx = Float64Array.from(pg.gx); gy = Float64Array.from(pg.gy); gz = Float64Array.from(pg.gz);
      if (seamMode === 'pin') {
        // seam 그룹 + 열린 경계 그룹 고정
        pinned = new Uint8Array(nodeCount);
        for (const g of pg.multi) pinned[g] = 1;
        for (let i = 0; i < nodeCount; i++) if (boundary.mark[i]) pinned[i] = 1;
        let pinnedN = 0;
        for (let i = 0; i < nodeCount; i++) if (pinned[i]) pinnedN++;
        seam.pinnedGroups += pinnedN;
      }
    }

    // 작업 인덱스(노드 공간)
    const workIdx = new Uint32Array(triCount * 3);
    if (legacyPerVertex) { for (let k = 0; k < triCount * 3; k++) workIdx[k] = metricIdx[k]; }
    else { for (let k = 0; k < triCount * 3; k++) workIdx[k] = nodeOf[metricIdx[k]]; }

    // ⑤ seam 포함(위치 그룹 토폴로지) 계측용 인덱스
    const weldIdx = new Uint32Array(triCount * 3);
    for (let k = 0; k < triCount * 3; k++) weldIdx[k] = pg.groupOf[metricIdx[k]];
    const wPosBefore = new Float64Array(pg.count * 3);
    for (let g = 0; g < pg.count; g++) { wPosBefore[g * 3] = pg.gx[g]; wPosBefore[g * 3 + 1] = pg.gy[g]; wPosBefore[g * 3 + 2] = pg.gz[g]; }

    if (o.measure) {
      collectDihedralAngles(anglesBefore, orig, metricIdx);
      collectDihedralAnglesWelded(surfBefore, wPosBefore, weldIdx, pg.count);
      volumeBefore += signedVolume(orig, metricIdx);
    }

    const { offsets, nbrs } = buildAdjacency(nodeCount, workIdx);
    const stepLimit = isNum(o.maxStepFrac) && Number(o.maxStepFrac) > 0
      ? computeStepLimits(gx, gy, gz, nodeCount, offsets, nbrs, Number(o.maxStepFrac))
      : null;
    for (let it = 0; it < iterations; it++) {
      laplacianStep(gx, gy, gz, nodeCount, offsets, nbrs, lambda, pinned, stepLimit);
      if (mode === 'taubin') laplacianStep(gx, gy, gz, nodeCount, offsets, nbrs, mu, pinned, stepLimit);
    }

    // 되쓰기 + 이동량(루트 로컬 환산)
    const e = sp.matrix.elements;
    for (let i = 0; i < n; i++) {
      const u = legacyPerVertex ? i : nodeOf[i];
      const nx = gx[u], ny = gy[u], nz = gz[u];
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
    }
    // ⑤ seam 노멀 용접 — UV 경계 사본들의 정점 노멀을 그룹 평균으로 맞춤
    const nAttr = geo.attributes.normal;
    if (nAttr && weldNormals && !legacyPerVertex) {
      const sx = new Float64Array(pg.count), sy = new Float64Array(pg.count), sz = new Float64Array(pg.count);
      for (let i = 0; i < n; i++) {
        const g = pg.groupOf[i];
        sx[g] += nAttr.getX(i); sy[g] += nAttr.getY(i); sz[g] += nAttr.getZ(i);
      }
      for (let i = 0; i < n; i++) {
        const g = pg.groupOf[i];
        const l = Math.hypot(sx[g], sy[g], sz[g]);
        if (l > 1e-12) nAttr.setXYZ(i, sx[g] / l, sy[g] / l, sz[g] / l);
      }
      nAttr.needsUpdate = true;
    }
    if (nAttr) {
      for (let i = 0; i < nAttr.count; i++) {
        if (!Number.isFinite(nAttr.getX(i)) || !Number.isFinite(nAttr.getY(i)) || !Number.isFinite(nAttr.getZ(i))) { normalsFinite = false; break; }
      }
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    // 스무딩 후 기록(계측 + seam 틈새)
    const posAfter = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { posAfter[i * 3] = posAttr.getX(i); posAfter[i * 3 + 1] = posAttr.getY(i); posAfter[i * 3 + 2] = posAttr.getZ(i); }
    if (o.measure) {
      collectDihedralAngles(anglesAfter, posAfter, metricIdx);
      const wPosAfter = new Float64Array(pg.count * 3);
      for (let i = 0; i < n; i++) {
        const g = pg.groupOf[i];
        wPosAfter[g * 3] += posAfter[i * 3]; wPosAfter[g * 3 + 1] += posAfter[i * 3 + 1]; wPosAfter[g * 3 + 2] += posAfter[i * 3 + 2];
      }
      for (let g = 0; g < pg.count; g++) {
        const c = Math.max(1, pg.size[g]);
        wPosAfter[g * 3] /= c; wPosAfter[g * 3 + 1] /= c; wPosAfter[g * 3 + 2] /= c;
      }
      collectDihedralAnglesWelded(surfAfter, wPosAfter, weldIdx, pg.count);
      volumeAfter += signedVolume(posAfter, metricIdx);
    }
    for (const g of pg.multi) {
      const gap = groupSpread(posAfter, pg.memberList, pg.memberStart[g], pg.memberStart[g + 1]);
      if (gap > seam.maxGapAfter) seam.maxGapAfter = gap;
      seam.gapSumAfter += gap;
      if (gap > tearTol) seam.tornGroupsAfter++;
    }
  }

  const before = o.measure ? angleStatsFromArray(anglesBefore) : null;
  const after = o.measure ? angleStatsFromArray(anglesAfter) : null;
  const sBefore = o.measure ? angleStatsFromArray(surfBefore) : null;
  const sAfter = o.measure ? angleStatsFromArray(surfAfter) : null;
  // v2 판정은 seam 을 포함한 표면(위치 그룹 토폴로지) 각도로 한다
  const meanDropPct = sBefore && sAfter && sBefore.meanDeg > 0 ? (sBefore.meanDeg - sAfter.meanDeg) / sBefore.meanDeg * 100 : 0;
  const p95DropPct = sBefore && sAfter && sBefore.p95Deg > 0 ? (sBefore.p95Deg - sAfter.p95Deg) / sBefore.p95Deg * 100 : 0;
  const meanDropPctLegacy = before && after && before.meanDeg > 0 ? (before.meanDeg - after.meanDeg) / before.meanDeg * 100 : 0;
  const volumeChangePct = o.measure && Math.abs(volumeBefore) > 1e-12 ? (volumeAfter - volumeBefore) / Math.abs(volumeBefore) * 100 : 0;

  const shiftMean = vertices > 0 ? shiftSum / vertices : 0;
  const shiftRms = vertices > 0 ? Math.sqrt(shiftSq / vertices) : 0;

  seam.maxGapBeforeMm = seam.maxGapBefore * mmPerUnit;
  seam.maxGapAfterMm = seam.maxGapAfter * mmPerUnit;
  seam.meanGapAfterMm = seam.seamGroups > 0 ? (seam.gapSumAfter / seam.seamGroups) * mmPerUnit : 0;
  seam.crackFree = seam.tornGroupsAfter === 0;

  let pass = { measured: !!o.measure };
  if (o.measure) {
    pass.meanDihedralReduced = sAfter.meanDeg < sBefore.meanDeg;
    pass.meanDropMinPct = meanDropPct >= SMOOTH_STANDARD.meanDihedralDropMinPct;
    pass.p95NotWorse = !SMOOTH_STANDARD.p95MustNotIncrease || sAfter.p95Deg <= sBefore.p95Deg + 1e-6;
    pass.volumeStable = Math.abs(volumeChangePct) <= SMOOTH_STANDARD.maxVolumeChangePct;
  }
  pass.normalsFinite = normalsFinite;
  if (SMOOTH_STANDARD.crackFree) {
    pass.crackFree = seam.crackFree;
    pass.seamGapZero = seam.maxGapAfterMm <= SMOOTH_STANDARD.seamGapMmMax;
  }
  const ok = Object.values(pass).every(Boolean);

  const report = {
    id: 'smoothSurfaceGLB', moduleId: MODULE_ID, version: MODULE_VERSION, ok, root,
    params: {
      mode, iterations, lambda, mu, clone: !!o.clone, recomputeNormals: !!o.recomputeNormals,
      scaleM: Math.max(0.01, Number(o.scaleM) || 1), measure: !!o.measure,
      seamMode, pinBorderVertices: !!o.pinBorderVertices || seamMode === 'pin', weldNormals, seamEpsFrac,
      maxStepFrac: isNum(o.maxStepFrac) && Number(o.maxStepFrac) > 0 ? Number(o.maxStepFrac) : null
    },
    geometry: { meshes: geoCount, vertices, triangles, height: rootH, mmPerUnit },
    // v1 하위 호환 — 인덱스 토폴로지(seam 간선 제외) 기준
    dihedral: before && after ? {
      before, after,
      delta: { meanDeg: after.meanDeg - before.meanDeg, meanDropPct: meanDropPctLegacy, p95Deg: after.p95Deg - before.p95Deg, medianDeg: after.medianDeg - before.medianDeg },
      histogram: { binSizeDeg: 5, maxDeg: 180, before: histogramFromAngles(anglesBefore), after: histogramFromAngles(anglesAfter) }
    } : null,
    // v2 판정 기준 — seam 포함(위치 그룹 토폴로지) 표면 각도
    surface: sBefore && sAfter ? {
      before: sBefore, after: sAfter,
      delta: { meanDeg: sAfter.meanDeg - sBefore.meanDeg, meanDropPct, p95Deg: sAfter.p95Deg - sBefore.p95Deg, p95DropPct, medianDeg: sAfter.medianDeg - sBefore.medianDeg },
      histogram: { binSizeDeg: 5, maxDeg: 180, before: histogramFromAngles(surfBefore), after: histogramFromAngles(surfAfter) }
    } : null,
    volume: o.measure ? { before: volumeBefore, after: volumeAfter, changePct: volumeChangePct, maxChangePct: SMOOTH_STANDARD.maxVolumeChangePct } : null,
    shift: {
      mean: shiftMean, rms: shiftRms, max: shiftMax, movedVertices: movedVerts,
      meanPctOfHeight: shiftMean / rootH * 100, maxPctOfHeight: shiftMax / rootH * 100,
      meanMm: shiftMean * mmPerUnit, maxMm: shiftMax * mmPerUnit
    },
    normals: { recomputed, finite: normalsFinite, welded: weldNormals },
    seam,
    pass, standard: SMOOTH_STANDARD
  };
  try {
    root.userData.glbToolkitSmooth = {
      version: MODULE_VERSION, mode, iterations, lambda, mu, seamMode, weldNormals,
      meanDegBefore: sBefore ? Math.round(sBefore.meanDeg * 1000) / 1000 : null,
      meanDegAfter: sAfter ? Math.round(sAfter.meanDeg * 1000) / 1000 : null,
      volumeChangePct: Math.round(volumeChangePct * 100) / 100,
      seamMaxGapBeforeMm: Math.round(seam.maxGapBeforeMm * 1000) / 1000,
      seamMaxGapAfterMm: Math.round(seam.maxGapAfterMm * 1000) / 1000,
      tornSeamGroups: seam.tornGroupsAfter
    };
  } catch (e) { /* 무시 */ }
  return report;
}

/* ───────────────────────── ⑥ 자동 경량화 (LOD) ───────────────────────── */

function sequentialIndices(n) {
  const a = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  return a;
}

/** 메시 공간 → 루트 로컬 평면화(위치·노멀 변환, 나머지 float 속성은 원본 값 복사). */
function extractRootLocal(sp) {
  const geo = sp.geometry;
  const posAttr = geo.attributes.position;
  const n = posAttr.count;
  const positions = new Float64Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(sp.matrix);
    positions[i * 3] = v.x; positions[i * 3 + 1] = v.y; positions[i * 3 + 2] = v.z;
  }
  const indices = geo.index ? Uint32Array.from(geo.index.array) : sequentialIndices(n);
  const nm = new THREE.Matrix3().getNormalMatrix(sp.matrix);
  const nv = new THREE.Vector3();
  const attrs = {};
  for (const name of Object.keys(geo.attributes)) {
    if (name === 'position') continue;
    const a = geo.attributes[name];
    if (!a || a.itemSize < 1 || a.itemSize > 4) continue;
    const itemSize = a.itemSize;
    const data = new Float32Array(n * itemSize);
    const isNormal = name === 'normal';
    for (let i = 0; i < n; i++) {
      if (isNormal) {
        nv.fromBufferAttribute(a, i).applyMatrix3(nm);
        if (nv.lengthSq() > 0) nv.normalize(); else nv.set(0, 1, 0);
        data[i * itemSize] = nv.x; data[i * itemSize + 1] = nv.y; data[i * itemSize + 2] = nv.z;
      } else {
        for (let k = 0; k < itemSize; k++) {
          data[i * itemSize + k] = k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);
        }
      }
    }
    attrs[name] = { itemSize, data, normalized: !!a.normalized };
  }
  return { positions, indices, attrs, material: sp.mesh.material, name: sp.mesh.name || 'mesh', sourceTriangles: Math.floor(indices.length / 3) };
}

/** 버텍스 클러스터링 1회 — 위치 셀(+ uvAware 면 UV 버킷)로 클러스터를 만든다. 클러스터 위치는 위치 셀 평균 → seam 봉합. */
function clusterOnce(src, cell, uvAware, maxExt) {
  const { positions, indices, attrs } = src;
  const n = positions.length / 3;
  const invCell = 1 / cell;
  const posMap = new Map();
  const posCellOf = new Int32Array(n);
  const pcx = [], pcy = [], pcz = [], pcn = [];
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const key = Math.round(x * invCell) + '|' + Math.round(y * invCell) + '|' + Math.round(z * invCell);
    let id = posMap.get(key);
    if (id === undefined) { id = pcx.length; posMap.set(key, id); pcx.push(0); pcy.push(0); pcz.push(0); pcn.push(0); }
    posCellOf[i] = id; pcx[id] += x; pcy[id] += y; pcz[id] += z; pcn[id]++;
  }
  const posCells = pcx.length;
  for (let c = 0; c < posCells; c++) { pcx[c] /= pcn[c]; pcy[c] /= pcn[c]; pcz[c] /= pcn[c]; }

  const uv = uvAware && attrs.uv ? attrs.uv : null;
  let clusterOf, clusterCount, clusterPosCell;
  if (uv) {
    const uvSize = uv.itemSize, uvData = uv.data;
    const uvCell = Math.max(1e-7, cell / Math.max(maxExt, 1e-6));
    const invUv = 1 / uvCell;
    const cMap = new Map();
    clusterOf = new Int32Array(n);
    clusterPosCell = [];
    for (let i = 0; i < n; i++) {
      const u0 = uvSize > 0 ? uvData[i * uvSize] : 0;
      const v0 = uvSize > 1 ? uvData[i * uvSize + 1] : 0;
      const key = posCellOf[i] + '|' + Math.round(u0 * invUv) + '|' + Math.round(v0 * invUv);
      let id = cMap.get(key);
      if (id === undefined) { id = clusterPosCell.length; cMap.set(key, id); clusterPosCell.push(posCellOf[i]); }
      clusterOf[i] = id;
    }
    clusterCount = clusterPosCell.length;
  } else {
    clusterOf = posCellOf;
    clusterCount = posCells;
    clusterPosCell = new Int32Array(posCells);
    for (let c = 0; c < posCells; c++) clusterPosCell[c] = c;
  }

  const triCount = Math.floor(indices.length / 3);
  let kept = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3], i1 = indices[t * 3 + 1], i2 = indices[t * 3 + 2];
    const a = clusterOf[i0], b = clusterOf[i1], c = clusterOf[i2];
    if (a === b || b === c || a === c) continue;
    const pa = posCellOf[i0], pb = posCellOf[i1], pc = posCellOf[i2];
    if (pa === pb || pb === pc || pa === pc) continue;   // 위치가 접힌 0면적 삼각형 제거
    kept++;
  }
  return { clusterOf, clusterCount, clusterPosCell, pcx, pcy, pcz, pcn, posCellOf, kept };
}

/** 클러스터 결과 → 새 BufferGeometry (위치 = 위치 셀 평균, 속성 = 클러스터 평균). */
function buildClusterGeometry(src, cl) {
  const { indices, attrs, sourceTriangles } = src;
  const n = src.positions.length / 3;
  const remap = new Int32Array(cl.clusterCount).fill(-1);
  const usedOld = [];
  const outIdx = [];
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3], i1 = indices[t * 3 + 1], i2 = indices[t * 3 + 2];
    const a = cl.clusterOf[i0], b = cl.clusterOf[i1], c = cl.clusterOf[i2];
    if (a === b || b === c || a === c) continue;
    const pa = cl.posCellOf[i0], pb = cl.posCellOf[i1], pc = cl.posCellOf[i2];
    if (pa === pb || pb === pc || pa === pc) continue;
    for (const old of [a, b, c]) {
      if (remap[old] < 0) { remap[old] = usedOld.length; usedOld.push(old); }
    }
    outIdx.push(remap[a], remap[b], remap[c]);
  }
  const nv = usedOld.length;
  const pos = new Float32Array(nv * 3);
  for (let k = 0; k < nv; k++) {
    const pcell = cl.clusterPosCell[usedOld[k]];
    pos[k * 3] = cl.pcx[pcell]; pos[k * 3 + 1] = cl.pcy[pcell]; pos[k * 3 + 2] = cl.pcz[pcell];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const newClusterOf = new Int32Array(n);
  for (let i = 0; i < n; i++) newClusterOf[i] = remap[cl.clusterOf[i]];
  for (const name of Object.keys(attrs)) {
    const a = attrs[name];
    const itemSize = a.itemSize;
    const out = new Float32Array(nv * itemSize);
    const cnt = new Int32Array(nv);
    for (let i = 0; i < n; i++) {
      const r = newClusterOf[i];
      if (r < 0) continue;
      cnt[r]++;
      for (let k = 0; k < itemSize; k++) out[r * itemSize + k] += a.data[i * itemSize + k];
    }
    const isNormal = name === 'normal';
    for (let r = 0; r < nv; r++) {
      const c = Math.max(1, cnt[r]);
      for (let k = 0; k < itemSize; k++) out[r * itemSize + k] /= c;
      if (isNormal) {
        const l = Math.hypot(out[r * itemSize], out[r * itemSize + 1], out[r * itemSize + 2]);
        if (l > 1e-12) { out[r * itemSize] /= l; out[r * itemSize + 1] /= l; out[r * itemSize + 2] /= l; }
        else { out[r * itemSize] = 0; out[r * itemSize + 1] = 1; out[r * itemSize + 2] = 0; }
      }
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, itemSize, a.normalized));
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(outIdx), 1));
  if (!g.attributes.normal) g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return { geometry: g, triangles: outIdx.length / 3, vertices: nv, sourceTriangles };
}

/** 목표 삼각형 수까지 셀 크기 이분 탐색 → 클러스터 지오메트리. */
function decimateCluster(src, targetTri, opts) {
  const { positions, indices } = src;
  const totalTri = src.sourceTriangles;
  if (targetTri >= totalTri) return null;
  const n = positions.length / 3;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const maxExt = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-6);
  let lo = maxExt * 1e-5, hi = maxExt;
  const iters = Math.max(6, Math.min(40, Math.round(opts.maxIter) || 22));
  for (let it = 0; it < iters; it++) {
    const mid = Math.sqrt(lo * hi);
    const res = clusterOnce(src, mid, opts.uvAware !== false, maxExt);
    if (res.kept > targetTri) lo = mid; else hi = mid;
  }
  let res = clusterOnce(src, hi, opts.uvAware !== false, maxExt);
  let guard = 0;
  while (res.kept > targetTri && guard++ < 48) { hi *= 1.3; res = clusterOnce(src, hi, opts.uvAware !== false, maxExt); }
  const built = buildClusterGeometry(src, res);
  built.cellSize = hi;
  built.targetTriangles = targetTri;
  built.totalTriangles = totalTri;
  return built;
}

/**
 * ⑥ 자동 경량화 — 원본 root 를 건드리지 않고 거리별 LOD 단계를 생성한다(THREE.LOD 호환).
 *
 * @param {THREE.Object3D} root
 * @param {number[]} [ratios] — [1.0, 0.5, 0.25] (1.0 = 원본 LOD0)
 * @param {object} [opts] — LOD_DEFAULTS 참고 { distances, labels, uvAware, ratios }
 * @returns {{ lod: THREE.LOD, levels: object[], report: object }}
 */
export function buildLodLevels(root, ratios = LOD_DEFAULTS.ratios, opts = {}) {
  if (!root || !root.isObject3D) throw new Error('buildLodLevels: THREE.Object3D 가 필요합니다');
  const o = { ...LOD_DEFAULTS, ...opts };
  const reqRatios = Array.isArray(opts.ratios) ? opts.ratios : ratios;
  let rl = (Array.isArray(reqRatios) ? reqRatios : LOD_DEFAULTS.ratios)
    .map(Number).filter((v) => Number.isFinite(v) && v > 0 && v <= 1);
  if (!rl.length) rl = [1.0, 0.5, 0.25];
  rl = Array.from(new Set(rl.map((v) => Math.min(1, v)))).sort((a, b) => b - a).slice(0, LOD_STANDARD.maxLevels);
  if (Math.abs(rl[0] - 1) > 1e-9) rl.unshift(1.0);

  const spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('buildLodLevels: 메시 지오메트리가 없습니다');
  const bounds = measureLocalBounds(spaces);
  const baseName = (root.name || 'glb').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const distances = Array.isArray(o.distances) && o.distances.length ? o.distances.map(Number) : LOD_DEFAULTS.distances.slice();
  const labels = Array.isArray(o.labels) ? o.labels : LOD_DEFAULTS.labels;

  const sources = spaces.map((sp) => extractRootLocal(sp));
  const levels = [];
  const levelReports = [];

  for (let li = 0; li < rl.length; li++) {
    const targetRatio = rl[li];
    const label = labels[li] || ('LOD' + li);
    const group = new THREE.Group();
    group.name = `${baseName}_${label}`;
    const meshReports = [];
    let levelTris = 0, levelVerts = 0;

    for (let mi = 0; mi < spaces.length; mi++) {
      const sp = spaces[mi], src = sources[mi];
      const srcTris = src.sourceTriangles;
      let geometry, tris = srcTris, verts = src.positions.length / 3, cellSize = 0, targetTris = srcTris;
      if (targetRatio >= 0.999999) {
        geometry = sp.geometry.clone();
        transformGeometryInPlace(geometry, sp.matrix, true);
      } else {
        targetTris = Math.max(1, Math.round(srcTris * targetRatio));
        const dec = decimateCluster(src, targetTris, o);
        if (dec) {
          geometry = dec.geometry; tris = dec.triangles; verts = dec.vertices; cellSize = dec.cellSize;
        } else {
          geometry = sp.geometry.clone();
          transformGeometryInPlace(geometry, sp.matrix, true);
        }
      }
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, sp.mesh.material);
      mesh.name = `${sp.mesh.name || 'mesh'}_${label}`;
      mesh.userData.glbToolkitLod = { level: li, ratio: targetRatio, sourceName: sp.mesh.name || '' };
      group.add(mesh);
      levelTris += tris; levelVerts += verts;
      meshReports.push({ name: mesh.name, sourceTriangles: srcTris, triangles: tris, vertices: verts, targetTriangles: targetTris, cellSize });
    }

    const ratio = bounds.triangles > 0 ? levelTris / bounds.triangles : 1;
    const entry = {
      index: li, label, targetRatio, ratio, triangles: levelTris, vertices: levelVerts,
      reductionPct: (1 - ratio) * 100,
      errorPct: Math.abs(ratio - targetRatio) * 100,
      distance: distances[Math.min(li, distances.length - 1)],
      meshes: meshReports
    };
    levels.push({ ...entry, object: group });
    levelReports.push(entry);
  }

  const lod = new THREE.LOD();
  lod.name = `${baseName}_LOD`;
  for (const lv of levels) lod.addLevel(lv.object, lv.distance);
  lod.userData.glbToolkitLod = { version: MODULE_VERSION, levels: levelReports.map((l) => ({ label: l.label, ratio: l.ratio, triangles: l.triangles, distance: l.distance })) };

  const pass = {
    baseIsFull: Math.abs(levelReports[0].ratio - 1) < 1e-9,
    ratiosHit: levelReports.slice(1).every((l) => l.errorPct <= LOD_STANDARD.maxRatioErrorPct),
    monotonic: levelReports.every((l, i) => i === 0 || l.triangles < levelReports[i - 1].triangles),
    threeLOD: !!lod.isLOD && lod.levels.length === levels.length,
    finite: levelReports.every((l) => Number.isFinite(l.triangles) && l.triangles >= 0)
  };
  const ok = Object.values(pass).every(Boolean);

  const report = {
    id: 'buildLodLevels', moduleId: MODULE_ID, version: MODULE_VERSION, ok,
    source: { meshes: bounds.meshes, vertices: bounds.vertices, triangles: bounds.triangles, bounds: { min: bounds.min, max: bounds.max, size: bounds.size } },
    levels: levelReports,
    lod: { isLOD: !!lod.isLOD, levels: levels.length, distances },
    pass, standard: LOD_STANDARD,
    params: { ratios: rl.slice(), distances, uvAware: o.uvAware !== false, maxIter: o.maxIter }
  };
  return { lod, levels, report };
}

/* ───────────────────────── ⑦ 소켓 자동 피팅 ───────────────────────── */

function resolveSocketKey(k) {
  if (k === null || k === undefined || k === '') return null;
  const raw = String(k);
  if (SOCKET_PRESETS[raw]) return raw;
  if (SOCKET_ALIASES[raw]) return SOCKET_ALIASES[raw];
  const plain = raw.replace(/\./g, '');
  for (const key of Object.keys(SOCKET_PRESETS)) {
    if (key.replace(/\./g, '') === plain) return key;
  }
  if (SOCKET_ALIASES[plain]) return SOCKET_ALIASES[plain];
  return null;
}

function socketQuatFromMount(mount) {
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(mount.cols[0][0], mount.cols[0][1], mount.cols[0][2]),
    new THREE.Vector3(mount.cols[1][0], mount.cols[1][1], mount.cols[1][2]),
    new THREE.Vector3(mount.cols[2][0], mount.cols[2][1], mount.cols[2][2])
  );
  if (mount.twistDeg) m.premultiply(new THREE.Matrix4().makeRotationY(Number(mount.twistDeg) * Math.PI / 180));
  if (mount.preRotZDeg) m.premultiply(new THREE.Matrix4().makeRotationZ(Number(mount.preRotZDeg) * Math.PI / 180));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/** bbox 최장 축 — SF3D 파이프라인 표준 모델은 y(장축 +Y). 아니면 그 축을 +Y 로 돌린다. */
function bboxLongestAxis(size) {
  if (size[1] >= size[0] && size[1] >= size[2]) return 1;   // y (표준)
  if (size[0] >= size[2]) return 0;                          // x
  return 2;                                                  // z
}

/** 루트 로컬 전체 정점 위치(중복 메시 공유 지오메트리는 1회). */
function collectRootLocalPositions(spaces) {
  const seen = new Set();
  let total = 0;
  const parts = [];
  for (const sp of spaces) {
    const geo = sp.geometry;
    if (seen.has(geo)) continue;
    seen.add(geo);
    const pos = geo.attributes.position;
    const arr = new Float64Array(pos.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(sp.matrix);
      arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
    }
    parts.push(arr); total += pos.count;
  }
  const out = new Float64Array(total * 3);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

/**
 * ⑦ 장비/무기 소켓 자동 피팅 — 그립 피벗 · 장축(+Y) 정렬 · 실척(m) · 좌우 규약을 자동 계산한다.
 *
 * @param {THREE.Object3D} object3D — GLTFLoader 의 gltf.scene (원본 무수정)
 * @param {string|object} [socketSpec] — 'DEF-hand.R' | 'DEF-forearm.L' | 'DEF-head' | 'back' 또는 덮어쓰기 객체
 *        ({ socket:'DEF-hand.R', weaponId:'my-flame-greatsword', targetHeightM:1.45, gripPoint:[x,y,z], ... })
 * @param {object} [extraOpts] — 추가 덮어쓰기(선택)
 * @returns {{ root: THREE.Object3D, report: object }}
 */
export function computeSocketFit(object3D, socketSpec = {}, extraOpts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('computeSocketFit: THREE.Object3D 가 필요합니다');
  const req = typeof socketSpec === 'string' ? { socket: socketSpec } : (socketSpec || {});
  const reqKey = req.socket !== undefined ? req.socket : (req.bone !== undefined ? req.bone : req.key);
  const key = resolveSocketKey(reqKey !== undefined ? reqKey : 'DEF-hand.R');
  if (!key) throw new Error('computeSocketFit: 알 수 없는 소켓 규격 — ' + String(reqKey));
  const spec = { ...SOCKET_DEFAULTS, ...SOCKET_PRESETS[key], ...extraOpts, ...req };
  const side = spec.side === 'left' ? 'left' : spec.side === 'right' ? 'right' : 'center';
  const sideInfo = HANDEDNESS_CONVENTION[side];

  const root = spec.clone ? cloneWithGeometries(object3D, true) : object3D;
  let spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('computeSocketFit: 메시 지오메트리가 없습니다');

  // 무기 — blade straightener 연동(Z축 직선화)
  let straightenReport = null;
  let weaponPreset = null;
  const weaponId = spec.weaponId || null;
  if (weaponId) {
    const k = String(weaponId).replace(/-sf3d\.glb$/i, '').replace(/\.glb$/i, '');
    weaponPreset = WEAPON_STRAIGHT_PRESETS[k] || WEAPON_STRAIGHT_PRESETS[weaponId] || null;
  }
  if (spec.weaponStraighten && spec.straighten !== false) {
    straightenReport = straightenBladeGLB(root, {
      ...(spec.straightenOptions || {}),
      weaponId: weaponId || undefined,
      clone: false,
      scaleM: isNum(spec.scaleM) ? Number(spec.scaleM) : (weaponPreset ? weaponPreset.scaleM : 1.0)
    });
    spaces = collectMeshSpaces(root);
  }

  const before = measureLocalBounds(spaces);
  const H = Math.max(EPS, before.size[1]);

  // 피벗 결정
  let pivot, pivotMethod;
  if (Array.isArray(spec.socketOffset) && spec.socketOffset.length === 3 && spec.socketOffset.every(isNum)) {
    // weapon_metrics socketOffset_applyToMesh: 메시를 +offset 이동하면 그립/뒷면 중심이 원점 → 피벗 = −offset
    pivot = [-Number(spec.socketOffset[0]), -Number(spec.socketOffset[1]), -Number(spec.socketOffset[2])];
    pivotMethod = 'socketOffset';
  } else if (spec.anchor === 'grip' && Array.isArray(spec.gripPoint) && spec.gripPoint.length === 3 && spec.gripPoint.every(isNum)) {
    pivot = [Number(spec.gripPoint[0]), Number(spec.gripPoint[1]), Number(spec.gripPoint[2])];
    pivotMethod = 'gripPoint';
  } else if (spec.anchor === 'grip') {
    const gf = clamp(isNum(spec.gripFrac) ? spec.gripFrac : 0.12, 0, 1);
    pivot = [before.center[0], before.min[1] + gf * H, before.center[2]];
    pivotMethod = 'gripFrac';
  } else if (spec.anchor === 'back-center') {
    pivot = [before.center[0], before.center[1], before.max[2]];
    pivotMethod = 'back-center';
  } else if (spec.anchor === 'top-center') {
    pivot = [before.center[0], before.max[1], before.center[2]];
    pivotMethod = 'top-center';
  } else if (spec.anchor === 'center') {
    pivot = [before.center[0], before.center[1], before.center[2]];
    pivotMethod = 'center';
  } else {
    pivot = [before.center[0], before.min[1], before.center[2]];
    pivotMethod = 'bottom-center';
  }

  // 장축(+Y) 정렬 — bbox 최장 축(파이프라인 표준은 y → 회전 0). x/z 로 들어온 모델만 +Y 로 회전
  const posLocal = collectRootLocalPositions(spaces);
  const axisIdx = bboxLongestAxis(before.size);
  const axisNames = ['x', 'y', 'z'];
  const qAlign = new THREE.Quaternion();
  let rotatedAlign = false;
  if (spec.align !== false && axisIdx !== 1) {
    const from = axisIdx === 0 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    qAlign.setFromUnitVectors(from, new THREE.Vector3(0, 1, 0));
    rotatedAlign = true;
  }
  const tiltBeforeDeg = rotatedAlign ? 90 : 0;
  const R4 = new THREE.Matrix4().makeRotationFromQuaternion(qAlign);

  // 실척 스케일(m) — 정렬(회전) 후 높이 기준이라 목표 높이와 정확히 일치
  const targetFromWeapon = weaponPreset && isNum(weaponPreset.scaleM) ? Number(weaponPreset.scaleM) : null;
  const targetM = isNum(spec.targetHeightM) && Number(spec.targetHeightM) > 0
    ? Number(spec.targetHeightM)
    : targetFromWeapon;
  let minYr = Infinity, maxYr = -Infinity;
  const tv = new THREE.Vector3();
  for (let i = 0; i < posLocal.length; i += 3) {
    tv.set(posLocal[i], posLocal[i + 1], posLocal[i + 2]).applyMatrix4(R4);
    if (tv.y < minYr) minYr = tv.y;
    if (tv.y > maxYr) maxYr = tv.y;
  }
  const Hrot = Math.max(EPS, maxYr - minYr);
  const scale = targetM ? targetM / Hrot : (isNum(spec.scale) ? Number(spec.scale) : 1);

  const bakeM = new THREE.Matrix4().makeScale(scale, scale, scale)
    .multiply(R4)
    .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));

  const seenGeo = new Set();
  for (const sp of spaces) {
    let geo = sp.geometry;
    if (seenGeo.has(geo)) { geo = geo.clone(); sp.mesh.geometry = geo; }
    seenGeo.add(geo);
    const M = new THREE.Matrix4().multiplyMatrices(bakeM, sp.matrix);
    transformGeometryInPlace(geo, M, true);
  }
  for (const child of root.children) resetTransformsRecursive(child);
  root.updateMatrixWorld(true);

  const finalSpaces = collectMeshSpaces(root);
  const after = measureLocalBounds(finalSpaces);
  const axisAfterIdx = bboxLongestAxis(after.size);
  const tiltAfterDeg = axisAfterIdx === 1 ? 0 : 90;   // 회전 베이크 후 bbox 최장 축이 +Y 인지 재확인

  // 부착 자세(bone 로컬) — viewer-apose SWORD_MOUNT / SHIELD_MOUNT 정렬행렬
  const mount = spec.mount || { position: [0, 0, 0], scale: 1, cols: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], preRotZDeg: 0, twistDeg: 0 };
  const attachQuat = socketQuatFromMount(mount);

  const pass = {
    pivotAtOrigin: true,
    heightMatch: !targetM || Math.abs(after.size[1] - targetM) <= targetM * SOCKET_STANDARD.heightTolPct / 100,
    aligned: spec.align === false ? true : tiltAfterDeg <= SOCKET_STANDARD.tiltMaxDeg,
    straight: !straightenReport ? true : !!straightenReport.ok,
    handednessValid: (side === 'left' && sideInfo.sign === 1) || (side === 'right' && sideInfo.sign === -1) || (side === 'center' && sideInfo.sign === 0),
    finite: finiteBounds(after)
  };
  const ok = Object.values(pass).every(Boolean);

  const report = {
    id: 'computeSocketFit', moduleId: MODULE_ID, version: MODULE_VERSION, ok, root,
    socket: {
      requested: reqKey !== undefined ? reqKey : 'DEF-hand.R', key, bone: spec.bone, bonePlain: String(spec.bone).replace(/\./g, ''),
      labelKo: spec.labelKo || null, category: spec.category || null,
      side, sign: sideInfo.sign, signAxis: sideInfo.axis, handBone: sideInfo.handBone || null
    },
    handedness: {
      id: HANDEDNESS_CONVENTION.id, left: '+X', right: '-X', front: '-Z', up: '+Y',
      note: HANDEDNESS_CONVENTION.note
    },
    pivot: { point: [pivot[0], pivot[1], pivot[2]], method: pivotMethod, anchor: spec.anchor || null, gripFrac: spec.anchor === 'grip' ? (spec.gripFrac ?? 0.12) : null, socketOffset: Array.isArray(spec.socketOffset) ? spec.socketOffset.slice() : null },
    scale, heightM: after.size[1], targetHeightM: targetM,
    align: {
      method: 'bbox-longest→+Y', sourceAxis: axisNames[axisIdx], rotated: rotatedAlign, resultAxis: axisNames[axisAfterIdx],
      tiltBeforeDeg, tiltAfterDeg, quaternion: [qAlign.x, qAlign.y, qAlign.z, qAlign.w]
    },
    straighten: straightenReport ? {
      ok: !!straightenReport.ok, weaponId: straightenReport.weaponId, labelKo: straightenReport.labelKo,
      beforeMaxMm: straightenReport.before ? straightenReport.before.maxAbsMm : null,
      afterMaxMm: straightenReport.after ? straightenReport.after.maxAbsMm : null,
      pass: straightenReport.improvement ? straightenReport.improvement.pass : null
    } : null,
    before: { meshes: before.meshes, vertices: before.vertices, triangles: before.triangles, bounds: { min: before.min, max: before.max, size: before.size }, center: before.center, height: H },
    after: { meshes: after.meshes, vertices: after.vertices, triangles: after.triangles, bounds: { min: after.min, max: after.max, size: after.size }, center: after.center, height: after.size[1], heightM: targetM ? after.size[1] : null },
    attach: {
      bone: spec.bone, bonePlain: String(spec.bone).replace(/\./g, ''),
      position: Array.isArray(mount.position) ? mount.position.slice() : [0, 0, 0],
      quaternion: [attachQuat.x, attachQuat.y, attachQuat.z, attachQuat.w],
      scale: 1, unitScaleRef: isNum(mount.scale) ? Number(mount.scale) : 1,
      cols: (mount.cols || [[1, 0, 0], [0, 1, 0], [0, 0, 1]]).map((c) => c.slice()),
      preRotZDeg: isNum(mount.preRotZDeg) ? Number(mount.preRotZDeg) : 0,
      twistDeg: isNum(mount.twistDeg) ? Number(mount.twistDeg) : 0,
      note: '지오메트리가 피벗 원점 · 실척(m) 으로 베이크됨 → bone.add(root) 후 position/quaternion 은 attach 값, scale = 1'
    },
    pass, standard: SOCKET_STANDARD,
    params: {
      socket: key, bone: spec.bone, side, weaponId: weaponId || null, align: spec.align !== false,
      weaponStraighten: !!spec.weaponStraighten && spec.straighten !== false,
      clone: !!spec.clone, targetHeightM: targetM, socketOffset: Array.isArray(spec.socketOffset) ? spec.socketOffset.slice() : null
    }
  };
  try {
    root.userData.glbToolkitSocket = {
      version: MODULE_VERSION, socket: key, bone: spec.bone, side, sign: sideInfo.sign,
      pivot: [r3(pivot[0]), r3(pivot[1]), r3(pivot[2])], scale: r3(scale),
      heightM: r3(after.size[1]), tiltAfterDeg: Math.round(tiltAfterDeg * 1000) / 1000
    };
  } catch (e) { /* 무시 */ }
  return { root, report };
}

/** 전 기능 합격 기준 묶음 (LOD·SOCKET 기준선 정의 후 조립). */
export const GLB_TOOLKIT_STANDARD = Object.freeze({
  split: SPLIT_STANDARD, normalize: NORMALIZE_STANDARD, smooth: SMOOTH_STANDARD,
  lod: LOD_STANDARD, socket: SOCKET_STANDARD
});

/* ───────────────────────── 기본 내보내기 ───────────────────────── */

export default Object.freeze({
  MODULE_ID, MODULE_VERSION, REUSED_WEAPON_MODULE,
  SPLIT_STANDARD, NORMALIZE_STANDARD, SMOOTH_STANDARD, LOD_STANDARD, SOCKET_STANDARD, GLB_TOOLKIT_STANDARD,
  SPLIT_DEFAULTS, NORMALIZE_DEFAULTS, SMOOTH_DEFAULTS, LOD_DEFAULTS, SOCKET_DEFAULTS,
  HANDEDNESS_CONVENTION, SOCKET_PRESETS, SOCKET_ALIASES,
  splitLeftRightGLB, normalizeEquipGLB, smoothSurfaceGLB, buildLodLevels, computeSocketFit,
  straightenBladeGLB, measureBladeBend, WEAPON_STRAIGHT_PRESETS, WEAPON_STRAIGHT_STANDARD
});
