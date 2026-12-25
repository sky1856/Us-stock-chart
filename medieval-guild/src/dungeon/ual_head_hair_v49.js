// ual_head_hair_v49.js — 《다크 솔트》 UAL 7등신 영웅 업그레이드 v4.9: 일체형 3D 두상 · 통째 볼륨 3D 헤어 (2안 비교)
// 'use strict';
// · 1안(separate): `head_block`(목·턱·뒤통수·귀까지 한 곡면인 피부색 일체형 두상) + `hair_block`(속이 찬 폐곡면 두피 셸 + 두께·볼륨)
// · 2안(unified) : `unified_head_hair_block` — 얼굴 두상과 헤어가 헤어라인에서 오프셋 0 으로 이어지는 **하나의 연속 곡면**
// · 실사 얼굴 UV(20대 훈남·미녀 3직업)는 정면에 정투영 + 정점 변위(턱·광대·안와·콧대·입술)로 조각하고,
//   가장자리는 피부색으로 셰이더 블렌드해 텍스처의 어두운 테두리·이음매를 없앤다.
// · THREE 는 인자로 주입(import 없음) · Math.random 없음 · DOM 없음 · 결정론.
// · ?v=93 — 직업별 젊은 스타일 헤어(텍스처·톤·광택)는 hero_style_v93.js 단일 기준표에서 읽는다.
import { getStyleHairV93 } from './hero_style_v93.js';

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const HEAD_MODES = Object.freeze(['separate', 'unified']);
export const FACE_LAYOUT_V49 = Object.freeze({ faceW: 0.164, faceH: 0.232 });

/* 두상 단면 프로파일 (y, rx, rzFront, rzBack, cz) — 실측 UAL 두상 앵커(H.minY 1.551 · maxY 1.829 · hx 0.0867 · hz 0.115) 기반 */
const HEAD_RINGS = [
  // 목 (몸통 깃 안으로 들어가 가려지는 부분)
  [1.428, 0.060, 0.058, 0.060, -0.010],
  [1.462, 0.056, 0.053, 0.055, -0.010],
  [1.498, 0.052, 0.048, 0.050, -0.010],
  [1.528, 0.050, 0.049, 0.052, -0.008],
  // 턱 밑 → 턱 → 얼굴 → 이마 → 정수리
  [1.544, 0.044, 0.060, 0.056, -0.006],
  [1.558, 0.041, 0.083, 0.066, 0.000],
  [1.575, 0.058, 0.094, 0.078, 0.004],
  [1.610, 0.073, 0.106, 0.090, 0.004],
  [1.650, 0.0805, 0.114, 0.100, 0.004],
  [1.700, 0.0855, 0.119, 0.112, 0.003],
  [1.750, 0.087, 0.115, 0.114, 0.002],
  [1.790, 0.083, 0.103, 0.106, 0.000],
  [1.815, 0.068, 0.084, 0.088, -0.004],
  [1.832, 0.034, 0.050, 0.054, -0.008],
];

const CLASS_TUNE = {
  warrior: { jaw: 1.25, brow: 1.15, cheek: 1.0, orbit: 1.05, nose: 1.0, lip: 0.95, chin: 1.1 },
  archer: { jaw: 0.72, brow: 0.85, cheek: 1.1, orbit: 0.92, nose: 0.9, lip: 1.15, chin: 0.85 },
  mage: { jaw: 0.95, brow: 1.25, cheek: 0.9, orbit: 1.1, nose: 1.1, lip: 0.9, chin: 0.95 },
};

/* 헤어라인 위도(°): 정면 이마 → 관자 → 귀 위 → 옆 → 뒤통수/목덜미 */
const HAIRLINE = {
  warrior: [[0, 34], [18, 37], [36, 36], [50, 27], [60, 14], [68, -2], [76, -14], [88, -22], [104, -31], [130, -41], [155, -52], [180, -58]],
  archer: [[0, 31], [18, 34], [36, 32], [50, 22], [60, 9], [68, -6], [76, -17], [88, -24], [104, -32], [130, -41], [155, -52], [180, -58]],
  mage: [[0, 33], [18, 36], [36, 34], [50, 24], [60, 11], [68, -4], [76, -15], [88, -23], [104, -32], [130, -41], [155, -52], [180, -58]],
};

function curveTable(table, x) {
  if (x <= table[0][0]) return table[0][1];
  const n = table.length;
  if (x >= table[n - 1][0]) return table[n - 1][1];
  let i = 0; while (i < n - 2 && x > table[i + 1][0]) i++;
  const p0 = table[Math.max(0, i - 1)], p1 = table[i], p2 = table[i + 1], p3 = table[Math.min(n - 1, i + 2)];
  const t = (x - p1[0]) / (p2[0] - p1[0]);
  const m1 = ((p2[1] - p0[1]) / Math.max(1e-6, p2[0] - p0[0])) * (p2[0] - p1[0]);
  const m2 = ((p3[1] - p1[1]) / Math.max(1e-6, p3[0] - p1[0])) * (p2[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}

/* ════════════════════════ 두상 형태 함수 ════════════════════════ */
export function createHeadShape(ctx) {
  const { anchors, meta, cls } = ctx;
  const H = anchors.head;
  const Y_CHIN = H.minY + 0.002;               // 1.5532
  const C = [0, H.minY + H.hy, (H.minZ + H.maxZ) * 0.5];  // 두상 중심
  const RX_P = HEAD_RINGS.map((r) => [r[0], r[1]]);
  const RZF_P = HEAD_RINGS.map((r) => [r[0], r[2]]);
  const RZB_P = HEAD_RINGS.map((r) => [r[0], r[3]]);
  const CZ_P = HEAD_RINGS.map((r) => [r[0], r[4]]);
  const FW = FACE_LAYOUT_V49.faceW, FH = FACE_LAYOUT_V49.faceH;
  const T = CLASS_TUNE[cls] || CLASS_TUNE.warrior;
  const uL = meta.eyeL[0], uR = meta.eyeR[0], vEye = (meta.eyeL[1] + meta.eyeR[1]) * 0.5;
  const vBrow = meta.browY, vTip = meta.noseTipY, vAlar = meta.alarY, vNoseB = meta.noseBaseY;
  const vMouth = meta.mouthY, vChin = meta.chinY, vHair = meta.hairlineY;

  const gs = (u, v, cu, cv, su, sv, amp) => {
    const du = (u - cu) / su, dv = (v - cv) / sv;
    return amp * Math.exp(-0.5 * (du * du + dv * dv));
  };
  /** 얼굴 정점 변위(m) — v48 시안의 조각식(턱·광대·안와·콧대·입술)을 그대로 계승 */
  function sculpt(u, v) {
    let d = 0;
    d += gs(u, v, 0.5, vHair - 0.14, 0.24, 0.11, 0.0032);
    d += gs(u, v, 0.5, vBrow - 0.006, 0.05, 0.032, 0.0032 * T.brow);
    for (const s of [-1, 1]) {
      d += gs(u, v, 0.5 + s * 0.132, vBrow + 0.008, 0.115, 0.026, 0.0034 * T.brow);
      const eU = s < 0 ? uL : uR;
      d += gs(u, v, eU, vEye, 0.082, 0.058, -0.0072 * T.orbit);
      d += gs(u, v, eU, vEye + 0.042, 0.075, 0.020, 0.0021 * T.brow);
      d += gs(u, v, eU, vEye - 0.066, 0.08, 0.022, -0.0016);
      d += gs(u, v, 0.5 + s * 0.30, vEye - 0.095, 0.085, 0.050, 0.0048 * T.cheek);
      d += gs(u, v, 0.5 + s * 0.22, vMouth + 0.085, 0.085, 0.055, 0.0030 * T.cheek);
      d += gs(u, v, 0.5 + s * 0.345, vMouth + 0.01, 0.060, 0.070, -0.0022);
      d += gs(u, v, 0.5 + s * 0.44, vBrow + 0.06, 0.05, 0.08, -0.0018);
      d += gs(u, v, 0.5 + s * 0.30, vChin + 0.105, 0.070, 0.052, 0.0028 * T.jaw);
      d += gs(u, v, 0.5 + s * 0.19, vChin + 0.055, 0.09, 0.030, 0.0022 * T.jaw);
      d += gs(u, v, 0.5 + s * 0.072, vAlar - 0.006, 0.032, 0.024, 0.0056 * T.nose);
      d += gs(u, v, 0.5 + s * 0.105, vAlar - 0.014, 0.018, 0.028, -0.0022);
      d += gs(u, v, 0.5 + s * 0.036, vNoseB + 0.007, 0.020, 0.011, -0.0036);
      d += gs(u, v, 0.5 + s * 0.135, vMouth + 0.062, 0.028, 0.055, -0.0018);
      d += gs(u, v, 0.5 + s * 0.112, vMouth, 0.026, 0.015, -0.0026);
    }
    d += gs(u, v, 0.5, (vBrow + vTip) * 0.5, 0.030, 0.075, 0.0044 * T.nose);
    d += gs(u, v, 0.5, vTip + 0.055, 0.032, 0.045, 0.0048 * T.nose);
    d += gs(u, v, 0.5, vTip, 0.040, 0.028, 0.0086 * T.nose);
    d += gs(u, v, 0.5, vNoseB - 0.022, 0.05, 0.018, -0.0022);
    d += gs(u, v, 0.5, (vMouth + vNoseB) * 0.5, 0.018, 0.03, -0.0012);
    d += gs(u, v, 0.5, vMouth + 0.022, 0.105, 0.013, 0.0056 * T.lip);
    d += gs(u, v, 0.5, vMouth - 0.022, 0.095, 0.016, 0.0066 * T.lip);
    d += gs(u, v, 0.5, vMouth, 0.10, 0.0044, -0.0030);
    d += gs(u, v, 0.5, vMouth - 0.056, 0.075, 0.018, -0.0020);
    d += gs(u, v, 0.5, vChin + 0.045, 0.085, 0.036, 0.0062 * T.chin);
    const fade = smoothstep(0.0, 0.045, u) * (1 - smoothstep(0.955, 1.0, u)) * smoothstep(0.0, 0.04, v) * (1 - smoothstep(0.97, 1.0, v));
    return d * fade;
  }

  /** (lonDeg, y) → 두상 표면점. lon 0 = 정면(+Z), ±180 = 뒤통수(-Z) */
  function point(lonDeg, y, withSculpt) {
    const lon = lonDeg * DEG;
    const yy = clamp(y, HEAD_RINGS[0][0], HEAD_RINGS[HEAD_RINGS.length - 1][0]);
    const rx = curveTable(RX_P, yy), rzF = curveTable(RZF_P, yy), rzB = curveTable(RZB_P, yy), cz = curveTable(CZ_P, yy);
    const s = Math.sin(lon), c = Math.cos(lon);
    let x = rx * s;
    let z = cz + (c >= 0 ? rzF : rzB) * c;
    if (withSculpt !== false) {
      const u = clamp(x / FW + 0.5, 0, 1), v = (yy - Y_CHIN) / FH;
      const lonFade = 1 - smoothstep(84, 104, Math.abs(lonDeg));
      const d = sculpt(u, v) * lonFade;
      if (d !== 0) {
        const rz = c >= 0 ? rzF : rzB;
        const nx = s / Math.max(0.02, rx), nz = c / Math.max(0.02, rz);
        const nl = Math.hypot(nx, nz) || 1;
        x += (nx / nl) * d; z += (nz / nl) * d;
      }
    }
    return [x, yy, z];
  }
  function normal(lonDeg, y) {
    const e = 1.2;
    const a = point(lonDeg - e, y, true), b = point(lonDeg + e, y, true);
    const c = point(lonDeg, y - 0.002, true), d = point(lonDeg, y + 0.002, true);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }
  function uvFace(lonDeg, y) {
    const p = point(lonDeg, y, true);
    return [clamp(p[0] / FW + 0.5, 0.012, 0.988), clamp((clamp(y, HEAD_RINGS[0][0], 1.832) - Y_CHIN) / FH, 0.008, 0.992)];
  }
  return { H, C, Y_CHIN, FW, FH, point, normal, uvFace, rxAt: (y) => curveTable(RX_P, y), hairlineLat: (lonDeg) => curveTable(HAIRLINE[cls], Math.abs(((lonDeg + 540) % 360) - 180)) };
}

/* ════════════════════════ 헤어 기준 곡면 (두상 표면 + 타원체 상부) ════════════════════════ */
function hairBase(shape, lonDeg, latDeg, extra) {
  const H = shape.H, C = shape.C;
  const la = lonDeg * DEG, ph = latDeg * DEG, spoke = Math.cos(ph);
  const wEll = smoothstep(50, 76, latDeg);
  const yHead = clamp(C[1] + (H.hy + 0.002) * Math.sin(ph), 1.56, 1.831);
  const pHead = shape.point(lonDeg, yHead, true);
  const pEll = [(H.hx + 0.004) * spoke * Math.sin(la), C[1] + (H.hy + 0.002) * Math.sin(ph), C[2] + (H.hz + 0.004) * spoke * Math.cos(la)];
  const x = lerp(pHead[0], pEll[0], wEll), y = lerp(pHead[1], pEll[1], wEll), z = lerp(pHead[2], pEll[2], wEll);
  const nx = x / (H.hx * H.hx), ny = (y - C[1]) / (H.hy * H.hy), nz = (z - C[2]) / (H.hz * H.hz);
  const nl = Math.hypot(nx, ny, nz) || 1;
  const o = extra || 0;
  return [x + (nx / nl) * o, y + (ny / nl) * o, z + (nz / nl) * o];
}
function dirOf(lonDeg, latDeg) {
  const la = lonDeg * DEG, ph = latDeg * DEG, cp = Math.cos(ph);
  return [cp * Math.sin(la), Math.sin(ph), cp * Math.cos(la)];
}
function slerpDir(a, b, t) {
  const dot = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
  const ang = Math.acos(dot);
  if (ang < 1e-4) return a.slice();
  const s = Math.sin(ang);
  const wa = Math.sin((1 - t) * ang) / s, wb = Math.sin(t * ang) / s;
  return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
}
function dirToLonLat(d) {
  const lat = Math.asin(clamp(d[1], -1, 1)) / DEG;
  const lon = Math.atan2(d[0], d[2]) / DEG;
  return [lon, lat];
}
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm3v(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

/** 헤어 캡 바깥 오프셋(m) — 헤어라인에서 0(두상과 만남) → 정수리로 갈수록 두께·볼륨. 표면 자체에 락 홈(결)을 조각한다 */
export function hairCapOffsetV49(cls, lonDeg, latDeg, lminDeg) {
  const t = clamp((latDeg - lminDeg) / Math.max(10, 88 - lminDeg), 0, 1);
  const alon = Math.abs(((lonDeg + 540) % 360) - 180); // 0=정면, 180=뒤
  const rise = smoothstep(0.0, 0.30, t);
  const lr = lonDeg * DEG, pr = latDeg * DEG;
  let base = 0.006 + 0.030 * Math.pow(t, 0.70);       // 헤어라인 ~0.6cm → 정수리 ~3.6cm
  let groove = 0;
  if (cls === 'warrior') {
    // 앞 → 뒤로 쓸어 넘김: 락 홈은 경도 방향
    const ph = 0.9 * Math.sin(pr * 1.9) + 0.4 * Math.sin(pr * 4.3 + 1.1);
    groove = 0.0052 * Math.sin(lr * 8.0 + ph) + 0.0028 * Math.sin(lr * 15.0 + 1.3 + ph * 1.6) + 0.0014 * Math.sin(lr * 27.0 + 0.6);
    base += 0.014 * Math.exp(-Math.pow((latDeg - 48) / 22, 2)) * Math.exp(-Math.pow((alon - 180) / 100, 2));
    base += 0.006 * Math.exp(-Math.pow(alon / 45, 2)) * Math.exp(-Math.pow((latDeg - 58) / 14, 2));
    // 정수리 등줄기 클럼프 3줄(융기)
    for (const l0 of [-24, 0, 24]) base += 0.007 * Math.exp(-Math.pow((lonDeg - l0) / 9, 2)) * Math.exp(-Math.pow((latDeg - 52) / 22, 2));
  } else if (cls === 'archer') {
    const ph = 0.8 * Math.sin(pr * 1.7);
    groove = 0.0050 * Math.sin(lr * 8.5 + ph) + 0.0026 * Math.sin(lr * 16.0 + 0.4 + 1.2 * Math.sin(pr * 3.1));
    base += 0.016 * Math.exp(-Math.pow((latDeg - 52) / 22, 2));
    base += 0.008 * Math.exp(-Math.pow((alon - 165) / 60, 2)) * Math.exp(-Math.pow((latDeg - 14) / 24, 2));
  } else {
    // 가르마(정면 0°)에서 양옆으로 흐른 뒤 아래로 낙하 — 정수리엔 위도 홈, 옆머리엔 경도 홈
    const wTop = smoothstep(32, 60, latDeg);
    const gTop = 0.0050 * Math.sin(pr * 14.0 + 0.6 * Math.sin(lr * 3.0)) + 0.0026 * Math.sin(pr * 24.0 + 0.5 + Math.sin(lr * 2.0));
    const gSide = 0.0046 * Math.sin(lr * 9.0 + 0.7 * Math.sin(pr * 1.4)) + 0.0024 * Math.sin(lr * 17.0 + 1.1);
    groove = gTop * wTop + gSide * (1 - wTop);
    groove -= 0.0045 * Math.exp(-Math.pow(lonDeg / 7, 2)) * smoothstep(36, 70, latDeg); // 가르마 골
    base += 0.016 * Math.exp(-Math.pow((latDeg - 50) / 22, 2));
  }
  const fadeGr = smoothstep(0.03, 0.30, t) * (1 - 0.6 * smoothstep(0.86, 1.0, t));
  return Math.max(0, base + groove * fadeGr) * rise;
}
/** 이전 이름 호환 */
export function hairVolumeV49(cls, lonDeg, latDeg, lminDeg) { return hairCapOffsetV49(cls, lonDeg, latDeg, lminDeg); }

/* ════════════════════════ 머티리얼 (얼굴 가장자리 피부색 블렌드) ════════════════════════ */
function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

export function createHeadMaterialsV49(THREE, kit, cls, opts) {
  const meta = kit.metas[cls];
  const hi = kit.__v49HiResTex && kit.__v49HiResTex[cls] ? kit.__v49HiResTex[cls] : null;
  const skin = new THREE.Color().fromArray([meta.skin[0] / 255, meta.skin[1] / 255, meta.skin[2] / 255].map(srgbToLinear));
  const faceMat = kit.mats[cls + '_face'].clone();
  if (hi) {
    if (hi.face) faceMat.map = hi.face;
    if (hi.nor) faceMat.normalMap = hi.nor;
    if (hi.rough) faceMat.roughnessMap = hi.rough;
    faceMat.normalScale = new THREE.Vector2(1.05, 1.05);
  }
  faceMat.onBeforeCompile = function v49FaceSkinBlend(shader) {
    shader.uniforms.uV49Skin = { value: skin };
    // r169(본편 벤더)에서는 기본 varying `vUv` 가 사라지고 vMapUv 등으로 분리되어 있다 —
    // 자체 varying(v49FaceUv)을 버텍스에서 넘겨 r147/r169 모두에서 같은 UV 로 블렌드한다.
    shader.vertexShader = 'varying vec2 v49FaceUv;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n  v49FaceUv = uv;'
    );
    shader.fragmentShader = 'uniform vec3 uV49Skin;\nvarying vec2 v49FaceUv;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        // 타원 페이스 마스크 — 이목구비 타원 밖(관자·턱밑·목 경계)은 피부색으로 부드럽게 블렌드
        float eU = (v49FaceUv.x - 0.5) / 0.352;
        float eV = (v49FaceUv.y - 0.545) / 0.470;
        float ee = length(vec2(eU, eV));
        float sb = smoothstep(0.84, 1.02, ee);
        diffuseColor.rgb = mix(diffuseColor.rgb, uV49Skin, sb);
      }`
    );
  };
  faceMat.customProgramCacheKey = function () { return 'ual_v49_face_skin_blend_v3'; };
  faceMat.needsUpdate = true;
  const skinMat = new THREE.MeshStandardMaterial({ color: skin.clone(), roughness: 0.60, metalness: 0.0, envMapIntensity: 0.45, side: THREE.DoubleSide, name: 'ual_v49_skin_' + cls });
  /* ?v=93 — 스타일 헤어: 전사 다크 챠콜/흙발 · 마법사 소프트 애쉬/브라운 · 암살자 딥 블랙 · 궁수 내추럴 브라운 */
  const styleKey = (opts && opts.styleCls) || cls;
  const hairStyle = getStyleHairV93(styleKey);
  const hairKey = hairStyle.source;
  const hairMat = kit.hairMats[hairKey + '_solid'].clone();
  const hairMapKey = 'hair_' + hairStyle.texture;
  if (hi && hi.hair && hairStyle.texture === hairKey) hairMat.map = hi.hair;
  else if (kit.T && kit.T[hairMapKey]) hairMat.map = kit.T[hairMapKey];
  hairMat.alphaTest = 0; hairMat.transparent = false; hairMat.side = THREE.DoubleSide;
  hairMat.roughness = hairStyle.roughness; hairMat.metalness = hairStyle.metalness; hairMat.envMapIntensity = hairStyle.env;
  hairMat.color.setRGB(hairStyle.tint[0], hairStyle.tint[1], hairStyle.tint[2]);
  hairMat.name = 'ual_v49_hair_' + styleKey;
  for (const tex of [faceMat.map, faceMat.normalMap, faceMat.roughnessMap, hairMat.map]) { if (tex) tex.anisotropy = 8; }
  return {
    cls, skinColor: skin, skinMat, faceMat, hairMat, hiRes: !!hi, hairStyle,
    setSkin(v) { skin.copy(v); skinMat.color.copy(v); },
    dispose() { try { faceMat.dispose(); skinMat.dispose(); hairMat.dispose(); } catch (e) { /* noop */ } },
  };
}

/* ════════════════════════ 지오메트리 병합 유틸 ════════════════════════ */
function toNI(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
/** [{ geo, matIndex }] → 머티리얼 그룹이 있는 단일 BufferGeometry(비인덱스) */
function concatGrouped(THREE, items) {
  const pos = [], nor = [], uv = []; const groups = []; let offset = 0;
  for (const it of items) {
    if (!it || !it.geo) continue;
    const g = toNI(it.geo);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const cnt = p.count;
    for (let i = 0; i < cnt; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (u) uv.push(u.getX(i), u.getY(i)); else uv.push(0, 0);
    }
    const last = groups[groups.length - 1];
    if (last && last.materialIndex === it.matIndex) last.count += cnt;
    else groups.push({ start: offset, count: cnt, materialIndex: it.matIndex });
    offset += cnt;
    if (g !== it.geo) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  for (const gr of groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

/* ════════════════════════ 일체형 두상 (얼굴+목+뒤통수+귀) ════════════════════════ */
export function buildHeadGeometryV49(ctx, shape) {
  const { THREE, G } = ctx;
  const sh = shape || createHeadShape(ctx);
  const NU = 104, NLON = 180;
  // y 행: 목 10행 + 두상 42행
  const yRows = [];
  for (let i = 0; i < 10; i++) yRows.push(lerp(1.428, 1.544, i / 10));
  for (let i = 0; i <= 42; i++) { const t = i / 42; yRows.push(lerp(1.544, 1.832, Math.pow(t, 0.94))); }
  const NY = yRows.length - 1;
  const rowN = NU + 1, colN = yRows.length;
  const P = new Float32Array(rowN * colN * 3), N = new Float32Array(rowN * colN * 3);
  for (let i = 0; i <= NU; i++) {
    const lon = -NLON + (i / NU) * 360;
    for (let j = 0; j < colN; j++) {
      const k = (i * colN + j) * 3;
      const p = sh.point(lon, yRows[j], true), n = sh.normal(lon, yRows[j]);
      P[k] = p[0]; P[k + 1] = p[1]; P[k + 2] = p[2];
      N[k] = n[0]; N[k + 1] = n[1]; N[k + 2] = n[2];
    }
  }
  // 셀 분류: 얼굴 재질 존(|lon| <= 94°, y >= 1.552) vs 피부 존
  const faceIdx = [], skinIdx = [];
  for (let i = 0; i < NU; i++) {
    const lonMid = -NLON + ((i + 0.5) / NU) * 360;
    for (let j = 0; j < NY; j++) {
      const yMid = (yRows[j] + yRows[j + 1]) * 0.5;
      const a = i * colN + j, b = (i + 1) * colN + j, c = a + 1, d = b + 1;
      const isFace = Math.abs(lonMid) <= 94 && yMid >= 1.552;
      const arr = isFace ? faceIdx : skinIdx;
      arr.push(a, b, c, b, d, c);
    }
  }
  function subGeo(indices, uvFn) {
    const pos = [], nor = [], uv = [];
    for (const v of indices) {
      const k = v * 3;
      pos.push(P[k], P[k + 1], P[k + 2]); nor.push(N[k], N[k + 1], N[k + 2]);
      const i = Math.floor(v / colN), j = v % colN;
      const lon = -NLON + (i / NU) * 360;
      const t = uvFn(lon, yRows[j]);
      uv.push(t[0], t[1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  }
  const faceGeo = subGeo(faceIdx, (lon, y) => sh.uvFace(lon, y));
  const skinGeo = subGeo(skinIdx, (lon, y) => [(lon + 180) / 360 * 3, (y - 1.42) * 4]);

  // 귀 (피부 재질, 피부 존에 병합) — 두상 측면에 납작하게 밀착
  const earItems = [];
  const H = sh.H;
  const earY = 1.664;
  const earX = sh.rxAt(earY);
  for (const s of [-1, 1]) {
    const ear = G.sphere(1, 16, 12);
    G.trs(ear, [s * (earX + 0.0012), earY, sh.C[2] - 0.020], [0.02, s * -0.46, s * 0.10], [0.0085, 0.0295, 0.0175]);
    earItems.push({ geo: ear, matIndex: 1 });
    const lobe = G.sphere(1, 12, 9);
    G.trs(lobe, [s * (earX + 0.0032), earY - 0.0285, sh.C[2] - 0.012], [0, s * -0.3, s * 0.08], [0.0066, 0.0115, 0.0105]);
    earItems.push({ geo: lobe, matIndex: 1 });
    const helix = G.torus(0.0145, 0.0030, 6, 14, Math.PI * 1.35);
    G.trs(helix, [s * (earX + 0.0068), earY + 0.004, sh.C[2] - 0.017], [0.08, s * (Math.PI / 2 - 0.46), s * 0.30], [1, 1, 1]);
    earItems.push({ geo: helix, matIndex: 1 });
  }
  const skinMerged = G.merge([skinGeo, ...earItems.map((e) => e.geo)]);
  return { faceGeo, skinMerged, shape: sh, yRows };
}

/* ════════════════════════ 통째 3D 헤어 (속 찬 폐곡면 셸 + 클럼프 볼륨) ════════════════════════ */
function hairUV(lonDeg, latDeg) { return [(lonDeg + 180) / 360 * 4, 0.06 + Math.max(-60, latDeg) / 90 * 2.1]; }

/** 직업별 헤어 실루엣 추가분 — 전부 속이 찬 닫힌 솔리드(셸·튜브), 얇은 카드 없음 */
function buildHairExtrasV49(ctx, shape) {
  const { THREE, G, cls } = ctx;
  const H = shape.H, C = shape.C;
  const items = [];
  const add = (geo) => items.push({ geo, matIndex: 2 });
  const tube = (pts, r0, r1, seg, rad) => G.tube(pts, (t) => lerp(r0, r1, Math.pow(t, 0.9)), seg || 16, rad || 8, { tileV: 3.0, tileU: 1.4 });
  const lminAt = (lon) => shape.hairlineLat(lon);
  const capAt = (lon, lat) => hairCapOffsetV49(cls, lon, lat, lminAt(lon));

  if (cls === 'warrior') {
    // 짧게 뒤로 넘긴 머리 — 캡 자체 조각으로 충분. 관자 앞 짧은 구레나룻 쐐기만 얇게 보강
    for (const s of [-1, 1]) {
      const p0 = hairBase(shape, s * 56, 26, capAt(s * 56, 26) * 0.75);
      const p1 = new THREE.Vector3(s * 0.0855, 1.712, 0.034);
      const p2 = new THREE.Vector3(s * 0.0845, 1.665, 0.046);
      const p3 = new THREE.Vector3(s * 0.0805, 1.632, 0.046);
      add(tube([new THREE.Vector3(p0[0], p0[1], p0[2]), p1, p2, p3], 0.0095, 0.0028, 12, 7));
    }
  } else if (cls === 'archer') {
    // (a) 앞머리(뱅) — 속이 찬 곡면 덩어리 (헤어라인 안쪽에서 시작해 이마 위로 흘러내림)
    const latEdge = (lon) => 25 + 5 * Math.sin(lon * 0.11 + 0.4) + 2.5 * Math.sin(lon * 0.29) - 6 * Math.exp(-Math.pow(lon / 22, 2));
    const bfn = (u, v) => {
      const lon = -58 + 116 * u;
      const lat = lerp(latEdge(lon), 56, v);
      const off = capAt(lon, Math.max(lat, lminAt(lon))) * 0.50 + 0.020 * smoothstep(0.88, 0.22, v) + 0.004 * Math.sin(u * Math.PI);
      return hairBase(shape, lon, lat, off);
    };
    add(G.shellGeo(30, 9, bfn, 0.012, { center: [0, 1.74, 0.0], uvFn: (u, v) => [(u * 1.6), 0.50 + v * 0.55] }));
    // (b) 앞머리 끝 락 4가닥
    for (const lon of [-38, -14, 13, 37]) {
      const le = latEdge(lon);
      const pts = [];
      for (let k = 0; k <= 4; k++) { const s = k / 4; pts.push(new THREE.Vector3(...hairBase(shape, lon + s * 4, lerp(46, le - 2.5, s), capAt(lon, 46) * 0.55 + 0.020 * s))); }
      add(tube(pts, 0.011, 0.004, 10, 7));
    }
    // (c) 뒤로 묶은 땋은 꼬리 — 두 줄 인터리브 솔리드 튜브
    const spine = [
      new THREE.Vector3(0, 1.715, -0.086), new THREE.Vector3(0, 1.625, -0.138),
      new THREE.Vector3(0.010, 1.505, -0.150), new THREE.Vector3(0.013, 1.385, -0.140),
      new THREE.Vector3(0.006, 1.295, -0.128), new THREE.Vector3(0.002, 1.240, -0.120),
    ];
    const curve = new THREE.CatmullRomCurve3(spine);
    for (let strand = 0; strand < 2; strand++) {
      const pts = [];
      for (let k = 0; k <= 26; k++) {
        const t = k / 26, p = curve.getPoint(t);
        const wave = Math.sin(t * Math.PI * 2 * 4.2 + strand * Math.PI) * 0.021 * Math.min(1, t * 2.2);
        pts.push(new THREE.Vector3(p.x + wave, p.y, p.z - 0.008 * Math.cos(t * Math.PI * 2 * 4.2 + strand * Math.PI)));
      }
      add(G.tube(pts, (t) => 0.020 * (0.55 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08))) * (1 - 0.72 * smoothstep(0.68, 1, t)), 44, 9, { tileV: 4.4, tileU: 1.4 }));
    }
    { const ring = G.torus(0.024, 0.006, 6, 18); G.trs(ring, [0, 1.702, -0.090], [1.25, 0, 0]); add(ring); }
  } else {
    // 마법사 — 플래티넘 실버 장발: 뒷머리 커튼 + 가슴 앞 락 + 옆/뒤 중간 락
    for (const s of [-1, 1]) {
      // 가슴 앞으로 흘러내리는 앞머리 락 2가닥 (얼굴 바깥 실루엣을 따라 — 얼굴 가림 0)
      for (let i = 0; i < 2; i++) {
        const lo = s * (74 + i * 10), la = 16 - i * 12;
        const p0 = hairBase(shape, lo, la, capAt(lo, la) * 0.75);
        const p1 = new THREE.Vector3(s * (0.112 + i * 0.011), 1.640, 0.022 - i * 0.016);
        const p2 = new THREE.Vector3(s * (0.120 + i * 0.011), 1.520, 0.042 - i * 0.012);
        const p3 = new THREE.Vector3(s * (0.122 + i * 0.011), 1.400, 0.050 - i * 0.006);
        const p4 = new THREE.Vector3(s * (0.112 + i * 0.012), 1.285 - i * 0.02, 0.044);
        add(tube([new THREE.Vector3(p0[0], p0[1], p0[2]), p1, p2, p3, p4], 0.0115 - i * 0.002, 0.0044, 20, 8));
      }
      // 옆·뒤로 흘러내리는 중간 락 2
      for (let i = 0; i < 2; i++) {
        const p0 = hairBase(shape, s * (104 + i * 20), 14 - i * 12, 0.018);
        const p1 = new THREE.Vector3(s * (0.100 + i * 0.010), 1.600, -0.030 - i * 0.016);
        const p2 = new THREE.Vector3(s * (0.110 + i * 0.012), 1.460, -0.054 - i * 0.016);
        const p3 = new THREE.Vector3(s * (0.100 + i * 0.010), 1.340, -0.064 - i * 0.012);
        add(tube([new THREE.Vector3(p0[0], p0[1], p0[2]), p1, p2, p3], 0.015, 0.0055, 16, 8));
      }
    }
    // 뒷머리 통째 커튼(폐곡면) — 견갑골 위까지, 물결·끝단 테이퍼
    const cfn = (u, v) => {
      const phi = (u - 0.5) * 2 * 84 * DEG;
      const taper = smoothstep(0.70, 1.0, v);
      const yBot = 1.362 - 0.075 * Math.cos(phi * 0.92);                 // 등 가운데가 더 길게(U자 밑단)
      const y = lerp(1.725, yBot, v) + 0.012 * Math.sin(v * Math.PI) * (1 - Math.cos(phi));
      const wid = (0.080 + 0.042 * Math.sin(Math.PI * v * 0.82)) * (1 - 0.32 * taper) + 0.012 * Math.sin(v * 7 + u * 5) * v;
      const dep = (0.100 + 0.036 * Math.pow(v, 0.85)) * (1 - 0.22 * taper);
      const wave = 0.016 * Math.sin(u * 11.0 + v * 4.5) * (0.30 + 0.70 * v);
      const x = (wid + wave) * Math.sin(phi);
      const z = -0.004 - (dep + 0.010 * Math.sin(v * Math.PI)) * Math.cos(phi) - 0.010 * v;
      return [x, y, z];
    };
    add(G.shellGeo(34, 18, cfn, 0.024, { center: [0, 1.50, 0.0], uvFn: (u, v) => [u * 4.0, 0.08 + v * 2.4] }));
  }
  return items;
}

/** 1안 — 분리형 `hair_block`: 속이 찬 폐곡면 두피 셸(바깥+안쪽+테두리) + 클럼프 솔리드 */
export function buildHairBlockV49(ctx, opts) {
  const { THREE, G, anchors, cls } = ctx;
  const shape = createHeadShape(ctx);
  const items = [];
  // 1안 폐곡면 셸: 안쪽 면 = 두상 표면(+1mm), 바깥 면 = cap 오프셋. 방사(放射) 법선을 주입해 요철에서도 뒤집힘 0
  const headC = [0, 1.700, shape.C[2]];
  const radialN = (p) => { const nx = p[0] - headC[0], ny = (p[1] - headC[1]) * 0.9, nz = p[2] - headC[2]; const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l]; };
  const shell = G.shellGeo(96, 22, (u, v) => {
    const lon = -180 + u * 360;
    const lmin = shape.hairlineLat(lon);
    const lat = lmin + (89.0 - lmin) * v;
    return hairBase(shape, lon, lat, 0.0012);
  }, (u, v) => {
    const lon = -180 + u * 360;
    const lmin = shape.hairlineLat(lon);
    const lat = lmin + (89.0 - lmin) * v;
    const cap = hairCapOffsetV49(cls, lon, lat, lmin);
    return Math.max(0.004, cap - 0.0012 + 0.0010);   // 바깥 = cap + 0.001
  }, { normalFn: (u, v) => { const lon = -180 + u * 360; const lmin = shape.hairlineLat(lon); const lat = lmin + (89.0 - lmin) * v; return radialN(hairBase(shape, lon, lat, 0.0012)); }, wrapU: true, uvFn: (u, v) => { const lon = -180 + u * 360; const lmin = shape.hairlineLat(lon); const lat = lmin + (89.0 - lmin) * v; return hairUV(lon, lat); } });
  items.push({ geo: shell, matIndex: 0 });
  for (const it of buildHairExtrasV49(ctx, shape)) items.push({ geo: it.geo, matIndex: 0 });
  const geo = concatGrouped(THREE, items.map((it) => ({ geo: it.geo, matIndex: 0 })));
  const mesh = new THREE.Mesh(geo, [ctx.headMats.hairMat]);
  mesh.name = 'hair_block_v49_' + cls;
  mesh.castShadow = true; mesh.receiveShadow = true;
  const group = new THREE.Group(); group.name = 'hairBlockGroup_' + cls; group.add(mesh);
  return [{ bone: 'DEF-head', group }];
}

/** 2안 — `unified_head_hair_block`: 두상 + 헤어라인에서 오프셋 0 으로 이어지는 연속 헤어 곡면 + 클럼프가 한 지오메트리 */
export function buildUnifiedHeadHairGeometryV49(ctx, shape) {
  const { THREE, G, cls } = ctx;
  const sh = shape || createHeadShape(ctx);
  const head = buildHeadGeometryV49(ctx, sh);
  const cap = G.gridGeo(96, 22, (u, v) => {
    const lon = -180 + u * 360;
    const lmin = sh.hairlineLat(lon);
    const lat = lmin + (89.0 - lmin) * v;
    const off = hairCapOffsetV49(cls, lon, lat, lmin); // v=0 → 0(두상 표면과 같은 점)
    return hairBase(sh, lon, lat, off);
  }, (u, v) => { const lon = -180 + u * 360; const lmin = sh.hairlineLat(lon); const lat = lmin + (89.0 - lmin) * v; return hairUV(lon, lat); }, { flip: false, wrapU: true });
  const hairParts = [cap];
  for (const it of buildHairExtrasV49(ctx, sh)) hairParts.push(it.geo);
  return { head, hairParts };
}

/** 2안 통합 블록 → parts (단일 메시·머티리얼 3그룹 [face, skin, hair]) */
export function buildUnifiedHeadHairBlockV49(ctx) {
  const { THREE, cls } = ctx;
  const shape = createHeadShape(ctx);
  const { head, hairParts } = buildUnifiedHeadHairGeometryV49(ctx, shape);
  const items = [{ geo: head.faceGeo, matIndex: 0 }, { geo: head.skinMerged, matIndex: 1 }];
  for (const g of hairParts) items.push({ geo: g, matIndex: 2 });
  const geo = concatGrouped(THREE, items);
  const hm = ctx.headMats;
  const mesh = new THREE.Mesh(geo, [hm.faceMat, hm.skinMat, hm.hairMat]);
  mesh.name = 'unified_head_hair_block_v49_' + cls;
  mesh.castShadow = true; mesh.receiveShadow = true;
  const group = new THREE.Group(); group.name = 'unifiedHeadGroup_' + cls; group.add(mesh);
  return [{ bone: 'DEF-head', group }];
}

/** 1안 두상 블록 → parts (단일 메시·머티리얼 2그룹 [face, skin]) */
export function buildHeadBlockV49(ctx) {
  const { THREE, cls } = ctx;
  const shape = createHeadShape(ctx);
  const head = buildHeadGeometryV49(ctx, shape);
  const geo = concatGrouped(THREE, [{ geo: head.faceGeo, matIndex: 0 }, { geo: head.skinMerged, matIndex: 1 }]);
  const hm = ctx.headMats;
  const mesh = new THREE.Mesh(geo, [hm.faceMat, hm.skinMat]);
  mesh.name = 'head_block_v49_' + cls;
  mesh.castShadow = true; mesh.receiveShadow = true;
  const group = new THREE.Group(); group.name = 'headBlockGroup_' + cls; group.add(mesh);
  return [{ bone: 'DEF-head', group }];
}

export default Object.freeze({
  HEAD_MODES, FACE_LAYOUT_V49, createHeadShape, hairVolumeV49,
  createHeadMaterialsV49, buildHeadGeometryV49, buildHairBlockV49, buildHeadBlockV49,
  buildUnifiedHeadHairBlockV49, buildUnifiedHeadHairGeometryV49,
});
