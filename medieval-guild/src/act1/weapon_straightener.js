// weapon_straightener.js — 《다크 솔트: 꺼져가는 등불의 순례》 3D 무기 .glb 칼날 Z축 직선 평탄화 유틸 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정(2026-12-26): "칼이 옆에서보면 약간휘네" · "아무튼 장착할때는 안휘게해줘"
//   → notes/darksalt-lantern-pilgrimage-plan.md 「인게임 3D 무기 장착 규칙」 그대로 구현.
//
//   HF SF3D 는 정면 사진 1장만 보고 깊이(Z)를 추정하므로, 손잡이/코등이는 둥글게 잘 나와도
//   길고 얇은 칼날은 정측면(90°)에서 보면 Z 중심선이 서서히 휘거나 칼날 끝이 옆으로 쏠린다.
//   이 모듈은 장착 직전에 한 번 호출해 칼날 구간만 Z 중심선을 직선(오프셋 0)으로 평탄화한다.
//
//   ① straightenBladeGLB(object3D, opts) — 메인 진입점
//      · 모델 좌표계: 장축 +Y (하단 -0.5 = 자루 끝 · 상단 +0.5 = 칼끝) · 정면 -Z · 장축 길이 1.0 정규화
//      · 하단 0 ~ handleCutoff 구간(손잡이 · 코등이)은 정점을 한 개도 건드리지 않는다(3D 입체 볼륨 100% 보존)
//      · 칼날 구간 [handleCutoff .. bladeEnd] 를 Y 단면(slices)으로 잘라, 단면마다
//        Z 하한/상한(samplePercentile 컷)의 중앙값 = 단면 중심 c(t) 를 잰다
//        (정점이 minBinCount 미만인 성긴 단면은 이웃 보간 → 메시 밀도 불균일 노이즈 차단)
//      · c(t) 를 median(medianWindow) → 3탭 평균(smoothPasses) 으로 다듬어 추정기로 쓴다
//      · zRef = 코등이 바로 위(전환 구간) 단면 중심 평균 → 칼날이 자루 축과 같은 Z 에서 출발하도록 기준
//      · 각 정점의 Z 를  z' = z − w(t)·(c(t) − zRef)  로 이동 (w = 완만한 smoothstep 전환, 경계 뒤틀림 0)
//        → 이 보정을 iterations 회 반복해 수렴: 남는 중심선 편차가 0 에 수렴 (칼머리 형태 전이도 반영)
//      · 중앙 능선 최소 두께(minThickness) 보강: 단면 Z 두께가 minThickness 보다 얇으면 단면 중심 기준으로
//        minThickness/thick 배율(상한 maxThicknessBoost)만큼 Z 를 부풀려 종이처럼 납작해 보이지 않게 한다
//      · computeVertexNormals() 재계산 + bounding box/sphere 갱신 → 근거리·원거리 모두 반듯한 스페큘러
//   ② measureBladeBend(object3D, opts) — 보정 없이 계측만(보정 전 휘어짐 수치 · 쇼케이스용)
//   ③ WEAPON_STRAIGHT_PRESETS — 신화 무기 5종 검수 프리셋(handleCutoff · minThickness · 실척 scaleM)
//
// · 외부 이미지 0 · 외부 URL 0 · 순수 Three.js r169 로컬 벤더 · 기존 게임 파일(act1.html 등) 무수정
// · 미리보기: medieval-guild/weapon-straight-preview.html · QA: qa/capture_weapon_straight.py
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'weapon_straightener';
export const MODULE_VERSION = '1.0.0';

/** 기본 옵션 — 호출자가 지정하지 않은 값은 여기서 채운다. */
export const DEFAULT_OPTIONS = Object.freeze({
  weaponId: null,          // WEAPON_STRAIGHT_PRESETS 키 (예: 'my-flame-greatsword') — 있으면 프리셋이 기본값
  handleCutoff: 0.40,      // 0..1 · 하단 손잡이·코등이 보존 구간 끝 (이 아래 정점은 무수정)
  bladeEnd: 1.0,           // 0..1 · 직선화 구간 끝 (낫처럼 위쪽이 갈고리인 무기는 1.0 미만으로 잘라 보존)
  slices: 72,              // 칼날 구간 Y 단면 수
  blendFrac: 0.045,        // 전환 구간(전체 높이 대비) — 경계에서 부드럽게 0→100% 적용
  samplePercentile: 2,     // 단면 Z 하한/상한 이상치 컷 (%)
  minBinCount: 12,         // 단면 표본 최소 정점 수(미만이면 보간) — SF3D 메시 밀도 불균일 노이즈 차단
  medianWindow: 3,         // 중심선 median 필터 창(홀수) — 단발 스파이크 제거, 형태 전이(계단)는 보존
  minThickness: 0.008,     // 칼날 단면(중앙 능선) 최소 Z 두께 — 정규화 단위(장축 1.0)
  maxThicknessBoost: 1.5,  // 최소 두께 보강 배율 상한(칼끝 테이퍼 보호)
  smoothPasses: 1,         // 중심선 3탭 스무딩 횟수(단면 노이즈 제거)
  iterations: 3,           // 평탄화 반복 횟수(중심선 잔차를 0 으로 수렴시킨다)
  scaleM: 1.0,             // 실척 환산 길이(m) — mm 보고서 환산용
  clone: false,            // true → 원본 무수정, 계층·지오메트리 복제본을 root 로 반환
  recomputeNormals: true,  // 정점 노멀 재계산
  measure: true            // before/after 중심선 계측(리포트에 기록)
});

/**
 * 신화 무기 5종 프리셋 — handleCutoff 는 각 모델의 실제 손잡이/코등이 경계(정규화 높이 비율) 실측값.
 *   · 화염 대검     : 코등이 끝 t≈0.385 (그 위부터 칼날) · 양손 대검 1.45m
 *   · 태양 성검     : 코등이 끝 t≈0.425 · 성검 1.30m
 *   · 수정 트윈블레이드: 아래 손잡이 끝 t≈0.22 — 자루+수정 칼머리 전체를 한 직선으로 · 장창 2.15m
 *   · 흑요석 낫     : 자루 끝 t≈0.05 만 보존, 자루만 t 0.05~0.76 직선화(위쪽 갈고리 칼날은 보존) · 대낫 2.20m
 *   · 용머리 도끼   : 손잡이 끝 t≈0.55 (그 위 양날 도끼머리) · 양손 도끼 1.05m
 */
export const WEAPON_STRAIGHT_PRESETS = Object.freeze({
  'my-flame-greatsword': Object.freeze({ labelKo: '화염 대검', handleCutoff: 0.385, bladeEnd: 1.0, slices: 72, minThickness: 0.008, scaleM: 1.45 }),
  'my-holy-sunblade': Object.freeze({ labelKo: '태양 성검', handleCutoff: 0.425, bladeEnd: 1.0, slices: 72, minThickness: 0.008, scaleM: 1.30 }),
  'my-crystal-twinblade': Object.freeze({ labelKo: '수정 트윈블레이드', handleCutoff: 0.22, bladeEnd: 1.0, slices: 72, minThickness: 0.006, scaleM: 2.15 }),
  'my-obsidian-scythe': Object.freeze({ labelKo: '흑요석 낫', handleCutoff: 0.05, bladeEnd: 0.76, slices: 64, minThickness: 0.008, scaleM: 2.20 }),
  'my-dragon-waraxe': Object.freeze({ labelKo: '용머리 도끼', handleCutoff: 0.55, bladeEnd: 1.0, slices: 56, minThickness: 0.008, scaleM: 1.05 })
});

/** 합격 기준선 — 미리보기·QA(capture_weapon_straight.py)가 이 수치로 통과/실패를 판정한다. */
export const WEAPON_STRAIGHT_STANDARD = Object.freeze({
  afterMaxMm: 3.0,            // 보정 후 측면 Z 최대 편차 ≤ 3mm (실척 환산)
  afterBendRatioPct: 0.15,    // 보정 후 편차 / 칼날 길이 ≤ 0.15%
  afterVsBeforeMax: 0.05,     // 보정 후 ≤ 보정 전의 5%
  handleShiftMax: 1e-6        // 손잡이·코등이 구간 정점 이동 0
});

const EPS = 1e-9;

/* ───────────────────────────── 유틸 ───────────────────────────── */

function smoothstep(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

function percentileSorted(sorted, p) {
  const n = sorted.length;
  if (n === 0) return NaN;
  const idx = (n - 1) * (p / 100);
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/** 균일 binCenters 위의 값을 t 로 선형 보간. */
function sampleCurve(binCenters, values, t) {
  const n = values.length;
  if (n === 0) return 0;
  if (n === 1 || t <= binCenters[0]) return values[0];
  if (t >= binCenters[n - 1]) return values[n - 1];
  const step = binCenters[1] - binCenters[0];
  const f = (t - binCenters[0]) / step;
  const i = Math.min(n - 2, Math.max(0, Math.floor(f)));
  const fr = f - i;
  return values[i] * (1 - fr) + values[i + 1] * fr;
}

function resolvePreset(weaponId) {
  if (!weaponId) return null;
  const key = String(weaponId).replace(/-sf3d\.glb$/i, '').replace(/\.glb$/i, '');
  return WEAPON_STRAIGHT_PRESETS[key] || WEAPON_STRAIGHT_PRESETS[weaponId] || null;
}

function resolveOptions(opts = {}) {
  const preset = resolvePreset(opts.weaponId || null);
  const merged = { ...DEFAULT_OPTIONS, ...(preset || {}) };
  for (const k of Object.keys(DEFAULT_OPTIONS)) {
    if (opts[k] !== undefined) merged[k] = opts[k];
  }
  if (preset) merged.labelKo = preset.labelKo || merged.weaponId;
  // 경계 보정
  merged.handleCutoff = Math.max(0, Math.min(0.95, Number(merged.handleCutoff)));
  merged.bladeEnd = Math.max(merged.handleCutoff + 0.02, Math.min(1, Number(merged.bladeEnd)));
  merged.slices = Math.max(8, Math.round(merged.slices));
  merged.blendFrac = Math.max(0.005, Math.min(0.2, Number(merged.blendFrac)));
  merged.samplePercentile = Math.max(0, Math.min(15, Number(merged.samplePercentile)));
  merged.minBinCount = Math.max(4, Math.round(Number(merged.minBinCount)));
  merged.medianWindow = Math.max(1, Math.round(Number(merged.medianWindow)) | 1);   // 홀수
  merged.iterations = Math.max(1, Math.min(8, Math.round(Number(merged.iterations))));
  merged.minThickness = Math.max(0, Number(merged.minThickness));
  merged.maxThicknessBoost = Math.max(1, Number(merged.maxThicknessBoost));
  merged.scaleM = Math.max(0.01, Number(merged.scaleM));
  return merged;
}

/* ───────────────────── 지오메트리 수집 · 좌표 변환 ───────────────────── */

/** 루트 로컬 좌표계 기준 메시 목록(메시 로컬 → 루트 로컬 행렬 포함). */
function collectMeshSpaces(root) {
  root.updateWorldMatrix(true, true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out = [];
  root.traverse((o) => {
    if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
      const m = new THREE.Matrix4().multiplyMatrices(invRoot, o.matrixWorld);
      out.push({ mesh: o, geometry: o.geometry, matrix: m, identity: m.equals(new THREE.Matrix4()) });
    }
  });
  return out;
}

/** 루트-로컬 Y 경계. */
function boundsY(spaces) {
  let ymin = Infinity, ymax = -Infinity;
  const v = new THREE.Vector3();
  for (const sp of spaces) {
    const pos = sp.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (!sp.identity) v.applyMatrix4(sp.matrix);
      if (v.y < ymin) ymin = v.y;
      if (v.y > ymax) ymax = v.y;
    }
  }
  return { ymin, ymax, H: Math.max(1e-6, ymax - ymin) };
}

/** 모든 정점을 루트-로컬 (y, z) 로 순회 (콜백). */
function forEachVertex(spaces, fn) {
  const v = new THREE.Vector3();
  for (const sp of spaces) {
    const pos = sp.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (!sp.identity) v.applyMatrix4(sp.matrix);
      fn(i, v, sp);
    }
  }
}

/* ───────────────────── 단면 계측 ───────────────────── */

/**
 * 칼날 구간 [a .. b] 를 N 단면으로 나눠
 *   centers[i] = (p% 하한 + (100-p)% 상한) / 2   (단면 Z 중심)
 *   thick[i]   = 상한 − 하한                   (단면 Z 두께)
 * 를 잰다. 정점 수가 4 미만인 빈 단면은 NaN → 이웃 보간.
 */
function sliceProfile(spaces, yInfo, a, b, N, pct, minCount = 4) {
  const { ymin, H } = yInfo;
  const bins = Array.from({ length: N }, () => []);
  forEachVertex(spaces, (i, v) => {
    const t = (v.y - ymin) / H;
    if (t < a - EPS || t > b + EPS) return;
    let bi = Math.floor(((t - a) / (b - a)) * N);
    if (bi < 0) bi = 0;
    if (bi >= N) bi = N - 1;
    bins[bi].push(v.z);
  });
  const centers = new Array(N).fill(NaN);
  const thick = new Array(N).fill(NaN);
  const counts = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const arr = bins[i];
    counts[i] = arr.length;
    if (arr.length < minCount) continue;
    arr.sort((x, y) => x - y);
    const lo = percentileSorted(arr, pct);
    const hi = percentileSorted(arr, 100 - pct);
    centers[i] = (lo + hi) / 2;
    thick[i] = hi - lo;
  }
  // 빈 단면 보간
  let lastValid = -1;
  for (let i = 0; i < N; i++) {
    if (!Number.isNaN(centers[i])) { lastValid = i; continue; }
    if (lastValid >= 0) centers[i] = centers[lastValid];
  }
  lastValid = -1;
  for (let i = N - 1; i >= 0; i--) {
    if (!Number.isNaN(centers[i])) { lastValid = i; continue; }
    if (lastValid >= 0) centers[i] = centers[lastValid];
  }
  if (Number.isNaN(centers[0])) centers.fill(0);
  for (let i = 0; i < N; i++) if (Number.isNaN(thick[i])) thick[i] = 0;
  return { centers, thick, counts };
}

function smoothSeries(arr, passes) {
  let cur = arr.slice();
  for (let s = 0; s < passes; s++) {
    const next = cur.slice();
    for (let i = 1; i < cur.length - 1; i++) next[i] = 0.25 * cur[i - 1] + 0.5 * cur[i] + 0.25 * cur[i + 1];
    cur = next;
  }
  return cur;
}

/** median 필터(창 홀수) — 단발 스파이크만 깎고 형태 전이(계단)는 그대로 살린다. */
function medianSeries(arr, window) {
  const n = arr.length;
  if (window <= 1 || n < 3) return arr.slice();
  const h = Math.floor(window / 2);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const seg = [];
    for (let k = Math.max(0, i - h); k <= Math.min(n - 1, i + h); k++) seg.push(arr[k]);
    seg.sort((x, y) => x - y);
    out[i] = seg[Math.floor(seg.length / 2)];
  }
  return out;
}

/** 중심선 추정기: median(medianWindow) → 3탭 평균(smoothPasses). */
function estimateCenterline(rawCenters, o) {
  return smoothSeries(medianSeries(rawCenters, o.medianWindow), o.smoothPasses);
}

/** 중심선 → 편차 지표. zRef 기준 최대/평균제곱 편차(정규화 · mm · 칼날 길이 대비 %). */
function evaluateCurve(centers, yInfo, a, b, opts) {
  const N = centers.length;
  const bladeLenNorm = (b - a) * yInfo.H;
  const refBins = Math.max(1, Math.min(N, Math.round((opts.blendFrac / (b - a)) * N)));
  let zRef = 0;
  for (let i = 0; i < refBins; i++) zRef += centers[i];
  zRef /= refBins;
  const mmPerNorm = yInfo.H * opts.scaleM * 1000;
  const tArr = new Array(N), devNorm = new Array(N), devMm = new Array(N);
  // 측정 구간: 전환 램프(smoothstep blend)가 끝나는 코등이 경계 바로 위부터 — 램프 자체는 설계상 미보정 구간
  //   bladeEnd < 1 (낫 등 위쪽 끝도 완만 전환)이면 위쪽 램프 구간도 계측에서 제외
  const blendT = Math.min(opts.blendFrac, (b - a) * 0.5);
  const tMeasureStart = a + blendT - 1e-9;
  const tMeasureEnd = b < 0.9999 ? b - blendT + 1e-9 : Infinity;
  let maxAbs = 0, sumSq = 0, measured = 0, tipDev = 0;
  for (let i = 0; i < N; i++) {
    const d = centers[i] - zRef;
    const tc = a + (b - a) * ((i + 0.5) / N);
    tArr[i] = tc;
    devNorm[i] = d;
    devMm[i] = d * mmPerNorm;
    if (tc >= tMeasureStart && tc <= tMeasureEnd) {
      if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
      sumSq += d * d;
      measured++;
    }
    if (i === N - 1) tipDev = d;
  }
  const rmsNorm = Math.sqrt(sumSq / Math.max(1, measured));
  return {
    zRef,
    bladeLenNorm,
    maxAbsNorm: maxAbs,
    rmsNorm,
    maxAbsMm: maxAbs * mmPerNorm,
    rmsMm: rmsNorm * mmPerNorm,
    tipDevNorm: tipDev,
    tipDevMm: tipDev * mmPerNorm,
    bendRatio: bladeLenNorm > 0 ? maxAbs / bladeLenNorm : 0,
    bendRatioPct: bladeLenNorm > 0 ? (maxAbs / bladeLenNorm) * 100 : 0,
    mmPerNorm,
    curve: { t: tArr, devNorm, devMm }
  };
}

/* ───────────────────── 복제 ───────────────────── */

function cloneWithGeometries(src) {
  const dst = src.clone(true);
  dst.traverse((o) => {
    if (o.isMesh && o.geometry) o.geometry = o.geometry.clone();
  });
  return dst;
}

/* ───────────────────── 핵심 처리 ───────────────────── */

/** 루트 로컬 Z 편차를 실제 정점에 적용(스크래치). */
function applyZShift(spaces, yInfo, a, b, centers, zRef, blendT, easeTop) {
  const tc = centers.map((_, i) => a + (b - a) * ((i + 0.5) / centers.length));
  const v = new THREE.Vector3();
  for (const sp of spaces) {
    const pos = sp.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (!sp.identity) v.applyMatrix4(sp.matrix);
      const t = (v.y - yInfo.ymin) / yInfo.H;
      if (t <= a || t > b + EPS) continue;
      let w = smoothstep((t - a) / blendT);
      if (easeTop && b < 0.9999) w *= 1 - smoothstep((t - (b - blendT)) / blendT);
      if (w <= 0) continue;
      const ci = sampleCurve(tc, centers, t);
      const zNew = v.z - w * (ci - zRef);
      const dz = zNew - v.z;
      if (sp.identity) {
        pos.setZ(i, pos.getZ(i) + dz);
      } else {
        v.z = zNew;
        v.applyMatrix4(sp._inv || (sp._inv = sp.matrix.clone().invert()));
        pos.setXYZ(i, v.x, v.y, v.z);
      }
    }
  }
}

/** 단면 중심 기준 Z 배율 적용(최소 두께 보강). */
function applyZScale(spaces, yInfo, a, b, centers, scaleArr, blendT) {
  const tc = centers.map((_, i) => a + (b - a) * ((i + 0.5) / centers.length));
  const v = new THREE.Vector3();
  for (const sp of spaces) {
    const pos = sp.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (!sp.identity) v.applyMatrix4(sp.matrix);
      const t = (v.y - yInfo.ymin) / yInfo.H;
      if (t <= a || t > b + EPS) continue;
      const s = sampleCurve(tc, scaleArr, t);
      if (s <= 1 + 1e-6) continue;
      const c = sampleCurve(tc, centers, t);
      const zNew = c + (v.z - c) * s;
      const dz = zNew - v.z;
      if (sp.identity) {
        pos.setZ(i, pos.getZ(i) + dz);
      } else {
        v.z = zNew;
        v.applyMatrix4(sp._inv || (sp._inv = sp.matrix.clone().invert()));
        pos.setXYZ(i, v.x, v.y, v.z);
      }
    }
  }
}

/** 노멀 재계산 + 경계 갱신 + 속성 갱신 플래그. */
function finalizeGeometry(spaces, recomputeNormals) {
  const done = new Set();
  let finiteNormals = true;
  for (const sp of spaces) {
    const g = sp.geometry;
    if (done.has(g)) continue;
    done.add(g);
    g.attributes.position.needsUpdate = true;
    if (recomputeNormals) {
      g.computeVertexNormals();
      const n = g.attributes.normal;
      if (n) {
        for (let i = 0; i < n.count; i++) {
          if (!Number.isFinite(n.getX(i)) || !Number.isFinite(n.getY(i)) || !Number.isFinite(n.getZ(i))) { finiteNormals = false; break; }
        }
        n.needsUpdate = true;
      }
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }
  return { recomputed: !!recomputeNormals, geometries: done.size, finiteNormals };
}

/* ───────────────────── 공개 API ───────────────────── */

/**
 * 칼날 Z축 직선 평탄화 계측만 (보정 없음).
 * @param {THREE.Object3D} object3D
 * @param {object} [opts] — weaponId / handleCutoff / bladeEnd / slices / scaleM …
 * @returns {object} evaluateCurve 결과 + 해석된 옵션
 */
export function measureBladeBend(object3D, opts = {}) {
  const o = resolveOptions(opts);
  const spaces = collectMeshSpaces(object3D);
  const yInfo = boundsY(spaces);
  const a = o.handleCutoff, b = o.bladeEnd;
  const prof = sliceProfile(spaces, yInfo, a, b, o.slices, o.samplePercentile, o.minBinCount);
  const centers = estimateCenterline(prof.centers, o);
  const ev = evaluateCurve(centers, yInfo, a, b, o);
  let vertices = 0;
  for (const sp of spaces) vertices += sp.geometry.attributes.position.count;
  return { ...ev, params: o, geometry: { meshes: spaces.length, vertices, H: yInfo.H, ymin: yInfo.ymin, ymax: yInfo.ymax } };
}

/**
 * 무기 .glb(object3D)의 칼날 구간 Z 중심선을 직선(휘어짐 0)으로 평탄화한다.
 *
 * @param {THREE.Object3D} object3D — GLTFLoader 의 gltf.scene (장축 +Y · 정면 -Z · 길이 1.0 정규화)
 * @param {object} [opts]
 * @param {string} [opts.weaponId] — WEAPON_STRAIGHT_PRESETS 키(프리셋 자동 적용)
 * @param {number} [opts.handleCutoff=0.40] — 하단 보존 구간 끝(0..1)
 * @param {number} [opts.bladeEnd=1.0] — 직선화 구간 끝(0..1)
 * @param {number} [opts.minThickness=0.008] — 중앙 능선 최소 Z 두께(정규화 단위)
 * @param {number} [opts.scaleM=1.0] — 실척 환산 길이(m) — mm 보고서용
 * @param {boolean} [opts.clone=false] — true 면 원본 무수정, 복제본을 root 로 반환
 * @returns {object} 리포트 — { ok, root, before, after, thickness, handle, normals, params … }
 */
export function straightenBladeGLB(object3D, opts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('straightenBladeGLB: THREE.Object3D 가 필요합니다');
  const o = resolveOptions(opts);
  const root = o.clone ? cloneWithGeometries(object3D) : object3D;

  const spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('straightenBladeGLB: 메시 지오메트리가 없습니다');
  const yInfo = boundsY(spaces);
  const a = o.handleCutoff, b = o.bladeEnd;
  const N = o.slices;
  const blendT = Math.min(o.blendFrac, (b - a) * 0.5);
  const easeTop = b < 0.9999;

  // ① 보정 전 중심선
  const prof0 = sliceProfile(spaces, yInfo, a, b, N, o.samplePercentile, o.minBinCount);
  const centers0 = estimateCenterline(prof0.centers, o);
  const before = o.measure ? evaluateCurve(centers0, yInfo, a, b, o) : null;
  const refBins0 = Math.max(1, Math.min(N, Math.round((o.blendFrac / (b - a)) * N)));
  const zRef = o.measure ? before.zRef : (() => { let zr = 0; for (let i = 0; i < refBins0; i++) zr += centers0[i]; return zr / refBins0; })();

  // ② 손잡이 구간 스냅샷(before) — 무수정 검증용
  let handleVerts = 0, handleZmin = Infinity, handleZmax = -Infinity;
  forEachVertex(spaces, (i, v) => {
    const t = (v.y - yInfo.ymin) / yInfo.H;
    if (t <= a + EPS) {
      handleVerts++;
      if (v.z < handleZmin) handleZmin = v.z;
      if (v.z > handleZmax) handleZmax = v.z;
    }
  });

  // ③ 칼날 구간 Z 중심 평탄화:  z' = z − w(t)·(c(t) − zRef)  — iterations 회 반복해 잔차를 0 으로 수렴
  const refBins = Math.max(1, Math.min(N, Math.round((o.blendFrac / (b - a)) * N)));
  let centers = centers0;
  let iterationsUsed = 0;
  for (let it = 0; it < o.iterations; it++) {
    if (it > 0) {
      const pf = sliceProfile(spaces, yInfo, a, b, N, o.samplePercentile, o.minBinCount);
      centers = estimateCenterline(pf.centers, o);
    }
    let zr = 0;
    for (let i = 0; i < refBins; i++) zr += centers[i];
    zr /= refBins;
    applyZShift(spaces, yInfo, a, b, centers, zr, blendT, easeTop);
    iterationsUsed++;
  }

  // ④ 보강 전 단면 재계측 → 중앙 능선 최소 두께(minThickness) 보강
  const prof1 = sliceProfile(spaces, yInfo, a, b, N, o.samplePercentile, o.minBinCount);
  const centers1 = estimateCenterline(prof1.centers, o);
  let boostedBins = 0, clampedBins = 0, maxScale = 1, minThickBefore = Infinity;
  const scaleArr = new Array(N).fill(1);
  for (let i = 0; i < N; i++) {
    const tk = prof1.thick[i];
    if (tk > 0 && tk < minThickBefore) minThickBefore = tk;
    if (o.minThickness > 0 && tk > 0 && tk < o.minThickness) {
      const need = o.minThickness / tk;
      const s = Math.min(o.maxThicknessBoost, need);
      if (s > 1.0001) {
        scaleArr[i] = s;
        boostedBins++;
        if (need > o.maxThicknessBoost + 1e-6) clampedBins++;
        if (s > maxScale) maxScale = s;
      }
    }
  }
  if (boostedBins > 0) {
    // 보강 배율을 이웃 단면까지 한 칸 펴서(최댓값 확산) 단차 없이 완만하게 들어오게 한다.
    // 선형 보간이므로 보강 단면 안 어디에서도 원래 필요 배율 이상이 보장된다.
    const spread = scaleArr.slice();
    for (let i = 0; i < N; i++) {
      const l = scaleArr[Math.max(0, i - 1)], r = scaleArr[Math.min(N - 1, i + 1)];
      spread[i] = Math.max(scaleArr[i], l, r);
    }
    applyZScale(spaces, yInfo, a, b, centers1, spread, blendT);
  }

  // ⑤ 최종 계측
  const prof2 = sliceProfile(spaces, yInfo, a, b, N, o.samplePercentile, o.minBinCount);
  const centers2 = estimateCenterline(prof2.centers, o);
  const after = o.measure ? evaluateCurve(centers2, yInfo, a, b, o) : null;
  let minThickAfter = Infinity;
  for (let i = 0; i < N; i++) if (prof2.thick[i] > 0 && prof2.thick[i] < minThickAfter) minThickAfter = prof2.thick[i];

  // ⑥ 손잡이·코등이 구간 무수정 검증
  let handleMaxShift = 0, handleZmin2 = Infinity, handleZmax2 = -Infinity;
  forEachVertex(spaces, (i, v) => {
    const t = (v.y - yInfo.ymin) / yInfo.H;
    if (t <= a + EPS) {
      if (v.z < handleZmin2) handleZmin2 = v.z;
      if (v.z > handleZmax2) handleZmax2 = v.z;
    }
  });
  // (전체 이동량은 손잡이 구간 밖에서만 일어나므로 경계 스냅샷 비교)
  handleMaxShift = Math.max(Math.abs(handleZmin2 - handleZmin), Math.abs(handleZmax2 - handleZmax));
  const handleBoundsPreserved = handleMaxShift <= 1e-7;

  // ⑦ 노멀 재계산 · 경계 갱신
  const normals = finalizeGeometry(spaces, o.recomputeNormals);

  const mmPerNorm = yInfo.H * o.scaleM * 1000;
  const report = {
    id: 'straightenBladeGLB',
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    ok: true,
    weaponId: o.weaponId || null,
    labelKo: o.labelKo || null,
    root,
    params: {
      handleCutoff: a, bladeEnd: b, slices: N, blendFrac: o.blendFrac, blendT,
      samplePercentile: o.samplePercentile, minBinCount: o.minBinCount, medianWindow: o.medianWindow,
      minThickness: o.minThickness, maxThicknessBoost: o.maxThicknessBoost,
      smoothPasses: o.smoothPasses, iterations: iterationsUsed, zRef,
      scaleM: o.scaleM, clone: !!o.clone, recomputeNormals: !!o.recomputeNormals
    },
    geometry: { meshes: spaces.length, vertices: spaces.reduce((s, x) => s + x.geometry.attributes.position.count, 0), H: yInfo.H, ymin: yInfo.ymin, ymax: yInfo.ymax },
    before,
    after,
    thickness: {
      minThickness: o.minThickness,
      minBeforeNorm: Number.isFinite(minThickBefore) ? minThickBefore : null,
      minBeforeMm: Number.isFinite(minThickBefore) ? minThickBefore * mmPerNorm : null,
      minAfterNorm: Number.isFinite(minThickAfter) ? minThickAfter : null,
      minAfterMm: Number.isFinite(minThickAfter) ? minThickAfter * mmPerNorm : null,
      boostedBins, clampedBins, maxScale,
      boostedMm: boostedBins > 0 ? Math.round(maxScale * 1000) / 1000 : 1
    },
    handle: { cutoff: a, vertices: handleVerts, maxShift: handleMaxShift, boundsPreserved: handleBoundsPreserved },
    normals,
    standard: WEAPON_STRAIGHT_STANDARD
  };
  if (report.before && report.after) {
    report.improvement = {
      maxAbsMmBefore: report.before.maxAbsMm,
      maxAbsMmAfter: report.after.maxAbsMm,
      remainRatio: report.before.maxAbsMm > 0 ? report.after.maxAbsMm / report.before.maxAbsMm : 0,
      remainPct: report.before.maxAbsMm > 0 ? (report.after.maxAbsMm / report.before.maxAbsMm) * 100 : 0,
      rmsRatio: report.before.rmsMm > 0 ? report.after.rmsMm / report.before.rmsMm : 0,
      pass: {
        afterMaxMm: report.after.maxAbsMm <= WEAPON_STRAIGHT_STANDARD.afterMaxMm,
        afterBendRatioPct: report.after.bendRatioPct <= WEAPON_STRAIGHT_STANDARD.afterBendRatioPct,
        afterVsBefore: report.before.maxAbsMm <= 0 || report.after.maxAbsMm <= report.before.maxAbsMm * WEAPON_STRAIGHT_STANDARD.afterVsBeforeMax,
        handleUntouched: handleBoundsPreserved,
        normalsFinite: normals.finiteNormals
      }
    };
    report.improvement.pass.all = Object.values(report.improvement.pass).every(Boolean);
    report.ok = report.improvement.pass.all;
  }
  try {
    root.userData.weaponStraightened = {
      version: MODULE_VERSION, weaponId: report.weaponId,
      beforeMaxMm: report.before ? Math.round(report.before.maxAbsMm * 100) / 100 : null,
      afterMaxMm: report.after ? Math.round(report.after.maxAbsMm * 100) / 100 : null
    };
  } catch (e) { /* Object3D 가 아닌 래퍼여도 치명적이지 않다 */ }
  return report;
}

export default Object.freeze({
  MODULE_ID, MODULE_VERSION,
  DEFAULT_OPTIONS, WEAPON_STRAIGHT_PRESETS, WEAPON_STRAIGHT_STANDARD,
  straightenBladeGLB, measureBladeBend
});
