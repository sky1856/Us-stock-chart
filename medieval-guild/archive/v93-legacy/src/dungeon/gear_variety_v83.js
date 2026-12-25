// gear_variety_v83.js — 《다크 솔트》 v83 다종 3D 장비 (QQQ1~4 모양 + GG2 무기팩2)
// 'use strict';
//
// ── 왜 만든 것인가 (v83) ─────────────────────────────────────────────────────
//  · 박지훈 님: "장비 모양별로 종류 많나" → "채워" · "능력치 다르게해서 종류는 많아지는거지"
//  · 뮤즈 QQQ1~4(투구 6·갑옷 6·방패 6·장갑 4·장화 4)와 GG2 무기팩2 6종의 데이터를 실제 THREE 블록으로 만든다.
//  · v81 bag_hero_gear_3d.js 는 어느 장비를 껴도 GD2 고급 장비 1종(전사)·v48 기본 1종만 보여줬다 →
//    이 모듈이 슬롯별 여러 블록(v83_<slot>_<shape>)을 kit.__gearRegistry 에 등록하면
//    bag_hero_gear_3d.js 가 장비 모양에 맞는 블록을 골라 부착한다.
//  · 좌표계는 gear_detail_v2 / ual_pbr_gear_v48 과 동일: 모델 좌표(정면 +Z, 좌측 +X, 위 +Y).
//  · THREE·G·kit 는 ctx 로 주입(순수 모듈) · Math.random 없음 · DOM 없음 · 결정론.

import { HELM_SHAPES_V49, HELM_MATERIALS_V49 } from '../rpg/helm_shapes_v49.js';
import { listArmorShapes } from '../rpg/armor_shapes_v49.js';
import { SHIELD_SHAPES } from '../rpg/shield_shapes_v49.js';
import { BOOTS_GLOVES_CATALOG } from '../rpg/boots_gloves_shapes_v49.js';
import { getWeapon } from '../items_3d_weapons_pack2.js';
import { V83_SHAPES } from './bag_hero_gear_presets.js';

export const GEAR_VARIETY_V83_SOURCE = 'gear_variety_v83';
export const GEAR_VARIETY_V83_VERSION = '1.1.0';   // ?v=91b: 방패 장갑별 컵 프로파일·커프 손목 연장·투구/망토 보정

/* ── ?v=91 방패·전완 물리 정합 배치 상수 (박지훈 님: "방패가 팔을 먹고들어가면 안된다" · "물리법칙에 안맞아") ──
 *  · 기준점은 **전완 본 로컬 외측 법선**(전완 축 e→w 에 수직인 u)이다. 방패 안쪽 면(패드)은
 *    전완 바깥 표면에서 +1~2.5cm 뜬 평면을 따르고, 손잡이·스트랩은 그 간극 안에만 머문다(관통 0).
 *  · roll 은 −32.5°: 팔꿈치가 굽는 쪽(+φ)이 아니라 **굽힘 반대(외측)면**에 방패를 둔다.
 *    v89 의 +38° 는 팔꿈치 굽힘 방향과 같아 idle·walk·attack·jog 에서 상완·견갑이 방패를 10cm+ 뚫고 들어왔다.
 *  · tiltK(−0.09): 팔꿈치 쪽이 조금 바깥, 손 쪽이 전완에 밀착(전완 테이퍼·견갑 외피를 따라간다). */
export const SHIELD_FIT_V91 = Object.freeze({
  rollRad: -0.5672,      // −32.5° (전완 축 둘레 roll)
  innerH: 0.106,        // 전완 중점(tRef)에서 전완 축 → 패드 안쪽 면 반지름 (m)
  tiltK: -0.09,          // dh/dt 기울기 (위쪽 = 바깥)
  axialShift: 0.02,      // t 방향(손 쪽 +) 미세 이동
  lateralShift: 0.04,    // v 방향(전완 정면 쪽 +) 미세 이동
  padBackT: 0.008,       // 패드 안쪽 면 = surf − t/2 − 0.008
  strapIn: 0.006,        // 스트랩이 패드 안쪽으로 나오는 두께 (m)
  handleR: 0.009,        // 손잡이 관 반지름
  handleIn: 0.004,       // 손잡이 관 중심이 패드 안쪽으로 들어가는 거리
  depthWCap: 0.060,      // 가로 볼록 최대 깊이 (v89 0.075 → 0.060)
  depthHCap: 0.016,      // 세로 볼록 최대 깊이
});

/* ── ?v=91b 장갑 두께별 방패 fit (DOT #8001892954 · #8012134896 보완) ──
 *  천(커프 r 0.050) · 가죽(0.055) · 강철(0.062) · 룬(0.066) 장갑은 커프 길이·두께·컵 위치가 달라
 *  같은 평면 배치 하나로는 "교차 0 + 최소 간격 2mm + 고정 (t,s) 레이 접촉 간극 ≤5cm" 를 4장갑 모두 만족하지 못한다.
 *  그래서 장갑 종류별로 **세로 컵 프로파일 profile(t)** 을 둔다:
 *   · profile : [[t(전완 팔꿈치→손목 m), pull(m)], ...] — 패드 안쪽 면을 전완 축 쪽으로 당기는 양(양수 = 당김).
 *     전완+장갑 외피 반경 프로파일에 맞춘 값이다: 맨팔 구간(t≲0.18)은 더 당겨 간극 ≤5cm,
 *     장갑 커프·손목 스트랩·트림 링이 뛰는 구간(t≳0.19~0.27)은 덜 당겨 관통 0(≥2mm)을 지킨다.
 *     노트 사이는 smoothstep 보간.
 *   · lat    : 가로 컵 페이드 세기(0~1) — 절대 |x| 창(latX0→latX1) 밖의 옆모서리는 덜 당긴다(접촉밴드 |x|≤0.07 은 가득).
 *  유효 이동량 δh(t,x) = −profile(t) · S(t) · (1−S2(t)) · latF(|x|)
 *    S: flareA(0.015)→flareB(0.085) 0→1, S2: flareC(0.28)→flareD(0.35) 0→1 (손목 아래 원위치 복귀).
 *  검증: qa/test_shield_clearance_v91.js (실제 GLB M_Main + M_Joints · 고정 전완 (t,s) 레이 게이지). */
export const SHIELD_GLOVE_FIT_V91 = Object.freeze({
  gloves_cloth: Object.freeze({ lat: 1.0, profile: Object.freeze([[0.06, 0.038], [0.10, 0.031], [0.14, 0.036], [0.18, 0.047], [0.22, 0.021], [0.26, 0.018], [0.30, 0.018]]) }),
  gloves_leather: Object.freeze({ lat: 1.0, profile: Object.freeze([[0.06, 0.033], [0.08, 0.033], [0.10, 0.032], [0.12, 0.032], [0.14, 0.032], [0.16, 0.035], [0.18, 0.029], [0.20, 0.024], [0.22, 0.019], [0.24, 0.018], [0.26, 0.016], [0.28, 0.016]]) }),
  gloves_steel_gauntlet: Object.freeze({ lat: 1.0, profile: Object.freeze([[0.06, 0.033], [0.08, 0.033], [0.10, 0.03], [0.12, 0.034], [0.14, 0.03], [0.16, 0.025], [0.18, 0.023], [0.20, 0.02], [0.22, 0.015], [0.24, 0.016], [0.26, 0.012], [0.28, 0.013]]) }),
  gloves_rune_gauntlet: Object.freeze({ lat: 1.0, profile: Object.freeze([[0.06, 0.032], [0.08, 0.032], [0.10, 0.032], [0.12, 0.029], [0.14, 0.022], [0.16, 0.021], [0.18, 0.020], [0.20, 0.018], [0.22, 0.013], [0.24, 0.015], [0.26, 0.012], [0.28, 0.013]]) }),
});
// 세로 컵 전이 구간 · 가로 컵 절대 |x| 창(m, 방패 중심에서의 거리): |x|≤latX0 가득 당김 → latX1 에서 0
export const SHIELD_FIT_CUP_V91 = Object.freeze({ flareA: 0.015, flareB: 0.085, flareC: 0.280, flareD: 0.350, latX0: 0.07, latX1: 0.12 });
export const SHIELD_GLOVE_DEFAULT_V91 = 'gloves_leather';

/** 세로 컵 프로파일 보간 — 노트 사이는 smoothstep(0→1) 로 완만히 잇는다. */
export function cupProfileV91(profile, t) {
  const n = profile.length;
  if (!n) return 0;
  if (t <= profile[0][0]) return profile[0][1];
  if (t >= profile[n - 1][0]) return profile[n - 1][1];
  for (let i = 0; i < n - 1; i++) {
    const a = profile[i], b = profile[i + 1];
    if (t <= b[0]) {
      const u = (t - a[0]) / Math.max(1e-9, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * (u * u * (3 - 2 * u));
    }
  }
  return profile[n - 1][1];
}

/** 장갑 id → 방패 피팅 파라미터(장갑별 세로 컵 프로파일 + 가로 페이드). */
export function shieldGloveFitV91(gloveId) {
  const known = Object.prototype.hasOwnProperty.call(SHIELD_GLOVE_FIT_V91, gloveId);
  const g = known ? SHIELD_GLOVE_FIT_V91[gloveId] : SHIELD_GLOVE_FIT_V91[SHIELD_GLOVE_DEFAULT_V91];
  return {
    gloveId: known ? gloveId : SHIELD_GLOVE_DEFAULT_V91,
    profile: g.profile, lat: g.lat,
  };
}
const DEG = Math.PI / 180;

export function v83BlockId(slotKey, shapeId) {
  return 'v83_' + slotKey + '_' + shapeId;
}

export const V83_BLOCK = Object.freeze({
  helm: Object.freeze(Object.fromEntries(V83_SHAPES.helm.map((id) => [id, v83BlockId('helm', id)]))),
  armor: Object.freeze(Object.fromEntries(V83_SHAPES.armor.map((id) => [id, v83BlockId('armor', id)]))),
  shoulderL: Object.freeze(Object.fromEntries(V83_SHAPES.armor.map((id) => [id, v83BlockId('shoulderL', id)]))),
  shoulderR: Object.freeze(Object.fromEntries(V83_SHAPES.armor.map((id) => [id, v83BlockId('shoulderR', id)]))),
  shield: Object.freeze(Object.fromEntries(V83_SHAPES.shield.map((id) => [id, v83BlockId('shield', id)]))),
  glovesL: Object.freeze(Object.fromEntries(V83_SHAPES.gloves.map((id) => [id, v83BlockId('glovesL', id)]))),
  glovesR: Object.freeze(Object.fromEntries(V83_SHAPES.gloves.map((id) => [id, v83BlockId('glovesR', id)]))),
  bootsL: Object.freeze(Object.fromEntries(V83_SHAPES.boots.map((id) => [id, v83BlockId('bootsL', id)]))),
  bootsR: Object.freeze(Object.fromEntries(V83_SHAPES.boots.map((id) => [id, v83BlockId('bootsR', id)]))),
  weapon: Object.freeze(Object.fromEntries(V83_SHAPES.weapon.map((id) => [id, v83BlockId('weapon', id)]))),
});

/* ═══════════════════════ 공용 유틸 ═══════════════════════ */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;


/* 면 와인딩 ↔ 정점 법선 정렬(법선 불일치 0) — 지오메트리 생성 직후 1회 적용한다.
 *  · 셸 첨두·좁은 능선·2점 튜브(꼭지점 부족)·급회전 튜브에서 computeVertexNormals/유한차분 법선과
 *    와인딩이 엇갈리는 삼각형만 골라 정점 1↔2를 교환한다(정점 법선은 그대로 둠). */
function reconcileWindingV85(geo) {
  const pos = geo.attributes && geo.attributes.position;
  const nor = geo.attributes && geo.attributes.normal;
  if (!pos || !nor) return geo;
  const idx = geo.index;
  const triCount = Math.floor((idx ? idx.count : pos.count) / 3);
  const pa = pos.array, na = nor.array;
  const ix = idx ? idx.array : null;
  let swapped = 0;
  for (let t = 0; t < triCount; t++) {
    const o = t * 3;
    const i0 = ix ? ix[o] : o, i1 = ix ? ix[o + 1] : o + 1, i2 = ix ? ix[o + 2] : o + 2;
    const p0 = i0 * 3, p1 = i1 * 3, p2 = i2 * 3;
    const e1x = pa[p1] - pa[p0], e1y = pa[p1 + 1] - pa[p0 + 1], e1z = pa[p1 + 2] - pa[p0 + 2];
    const e2x = pa[p2] - pa[p0], e2y = pa[p2 + 1] - pa[p0 + 1], e2z = pa[p2 + 2] - pa[p0 + 2];
    const fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
    if (fx * fx + fy * fy + fz * fz < 1e-20) continue;
    const sx = na[p0] + na[p1] + na[p2], sy = na[p0 + 1] + na[p1 + 1] + na[p2 + 1], sz = na[p0 + 2] + na[p1 + 2] + na[p2 + 2];
    if (fx * sx + fy * sy + fz * sz < 0) {
      if (ix) { const tmp = ix[o + 1]; ix[o + 1] = ix[o + 2]; ix[o + 2] = tmp; }
      else {
        for (let k = 0; k < 3; k++) {
          const a = p1 + k, b = p2 + k;
          let tmp = na[a]; na[a] = na[b]; na[b] = tmp;
          tmp = pa[a]; pa[a] = pa[b]; pa[b] = tmp;
        }
        if (geo.attributes.uv) { const ua = geo.attributes.uv.array; for (let k = 0; k < 2; k++) { const a = i1 * 2 + k, b = i2 * 2 + k; const tmp = ua[a]; ua[a] = ua[b]; ua[b] = tmp; } }
      }
      swapped++;
    }
  }
  if (swapped) { pos.needsUpdate = true; nor.needsUpdate = true; if (idx) idx.needsUpdate = true; }
  return geo;
}

/* ── ?v=85 shellGeo 대체: 강건한 유한차분 법선·와인딩 ─────────────────────────────
 *  G.shellGeo 는 du=1e-4/nu 로 접선을 구해 cross 길이² 가 1e-18 미만이면 법선을 (0,1,0)으로
 *  퇴화시킨다. 우리 패널(torsoV85/카울/견갑)은 좌표 크기가 ~1e-6 이라 전 정점이 퇴화해
 *  법선·두께 방향·와인딩이 ±y 로 무너졌다(검은 지그재그 얼룩의 원인).
 *  여기서는 스텝을 2.5e-3 으로 굵게 잡고, center 바깥 방향으로 정점별 정렬한다. */
let _V85_THREE = null;
function shellGeoV85(nu, nv, fn, thickness, opts) {
  const THREE = _V85_THREE;
  const o = opts || {};
  const row = nu + 1, cnt = row * (nv + 1);
  const P = [], N = [], U = [];
  const du = 2.5e-3, dv = 2.5e-3;
  const getP = (u, v) => { const r = fn(u, v); return (r && r.isVector3) ? [r.x, r.y, r.z] : [r[0], r[1], r[2]]; };
  const c = o.centerFn ? null : (Array.isArray(o.center) ? o.center : (o.center ? [o.center.x, o.center.y, o.center.z] : null));
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const p = getP(u, v);
      const a1 = getP(Math.min(1, u + du), v), a0 = getP(Math.max(0, u - du), v);
      const b1 = getP(u, Math.min(1, v + dv)), b0 = getP(u, Math.max(0, v - dv));
      const ax = a1[0] - a0[0], ay = a1[1] - a0[1], az = a1[2] - a0[2];
      const bx = b1[0] - b0[0], by = b1[1] - b0[1], bz = b1[2] - b0[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      let l = Math.hypot(nx, ny, nz);
      const cen = o.centerFn ? o.centerFn(u, v) : c;
      if (l < 1e-14) { nx = p[0] - (cen ? cen[0] : 0); ny = 0; nz = p[2] - (cen ? cen[2] : 0); l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny = 0; nz /= l; }
      else { nx /= l; ny /= l; nz /= l; }
      if (cen) {
        const dot = nx * (p[0] - cen[0]) + ny * (p[1] - cen[1]) + nz * (p[2] - cen[2]);
        if (dot < 0) { nx = -nx; ny = -ny; nz = -nz; }
      }
      P.push(p); N.push([nx, ny, nz]);
      U.push(o.uvFn ? o.uvFn(u, v) : [u, v]);
    }
  }
  const th = typeof thickness === 'function' ? thickness : () => thickness;
  const pos = [], nor = [], uv = [], idx = [];
  for (const sign of [1, -1]) {
    for (let k = 0; k < cnt; k++) {
      const t = th((k % row) / nu, Math.floor(k / row) / nv) * 0.5 * sign;
      pos.push(P[k][0] + N[k][0] * t, P[k][1] + N[k][1] * t, P[k][2] + N[k][2] * t);
      nor.push(N[k][0] * sign, N[k][1] * sign, N[k][2] * sign);
      uv.push(U[k][0], U[k][1]);
    }
  }
  const off = cnt;
  /* 쿼드별 와인딩 — 기존엔 첫 정점의 FL 하나로 결정해 첨두·능선에서 이웃과 부호가 엇갈리면
   * 반대 와인딩 삼각형이 생겼다(법선 불일치). 쿼드의 기하 면 법선과 네 정점 법선 평균의
   * 내적으로 쿼드마다 결정한다. */
  const quadOutward = (a, b, c2, d) => {
    const e1x = P[b][0] - P[a][0], e1y = P[b][1] - P[a][1], e1z = P[b][2] - P[a][2];
    const e2x = P[c2][0] - P[a][0], e2y = P[c2][1] - P[a][1], e2z = P[c2][2] - P[a][2];
    const fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
    const sx = N[a][0] + N[b][0] + N[c2][0] + N[d][0], sy = N[a][1] + N[b][1] + N[c2][1] + N[d][1], sz = N[a][2] + N[b][2] + N[c2][2] + N[d][2];
    return (fx * sx + fy * sy + fz * sz) >= 0;
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * row + i, b = a + 1, c2 = a + row, d = c2 + 1;
    if (quadOutward(a, b, c2, d)) { idx.push(a, b, c2, b, d, c2); idx.push(off + a, off + c2, off + b, off + b, off + c2, off + d); }
    else { idx.push(a, c2, b, b, c2, d); idx.push(off + a, off + b, off + c2, off + b, off + d, off + c2); }
  }
  /* 림(경계 띠) — DOT 리뷰 #7957511458 보완:
   *  · 같은 사각형을 정·역방향으로 2중 생성하던 것을 사각형당 삼각형 2개로 줄였다(중복 0).
   *  · 정점 법선으로 셸 법선(N)을 쓰던 것을 지오메트리 면 법선으로 바꾸고, 안쪽 기준점(ik)에서
   *    림 중심으로 향하는 방향과 부호가 맞도록 와인딩·법선을 정렬했다(법선 불일치 0).
   *  · wrapU(폐곡면)는 u=0/u=nu 가 같은 seam 이므로 세로 seam 림을 만들지 않는다. */
  const rimQuad = (k0, k1, ik0, ik1) => {
    const pp = (k, s) => { const t = th((k % row) / nu, Math.floor(k / row) / nv) * 0.5 * s; return [P[k][0] + N[k][0] * t, P[k][1] + N[k][1] * t, P[k][2] + N[k][2] * t]; };
    const c0 = pp(k0, 1), c1 = pp(k1, 1), c2 = pp(k0, -1), c3 = pp(k1, -1);
    const ex = c1[0] - c0[0], ey = c1[1] - c0[1], ez = c1[2] - c0[2];
    const tx = c2[0] - c0[0], ty = c2[1] - c0[1], tz = c2[2] - c0[2];
    let nx = ey * tz - ez * ty, ny = ez * tx - ex * tz, nz = ex * ty - ey * tx;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-12) return; // 퇴화 경계(길이 0) — 림 생략
    nx /= nl; ny /= nl; nz /= nl;
    const mx = (c0[0] + c1[0] + c2[0] + c3[0]) * 0.25, my = (c0[1] + c1[1] + c2[1] + c3[1]) * 0.25, mz = (c0[2] + c1[2] + c2[2] + c3[2]) * 0.25;
    const inx = (P[ik0][0] + P[ik1][0]) * 0.5, iny = (P[ik0][1] + P[ik1][1]) * 0.5, inz = (P[ik0][2] + P[ik1][2]) * 0.5;
    const flip = (nx * (mx - inx) + ny * (my - iny) + nz * (mz - inz)) < 0;
    const sn = flip ? -1 : 1;
    const base = pos.length / 3;
    pos.push(c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2], c3[0], c3[1], c3[2]);
    for (let q = 0; q < 4; q++) nor.push(nx * sn, ny * sn, nz * sn);
    uv.push(U[k0][0], U[k0][1], U[k1][0], U[k1][1], U[k0][0], U[k0][1], U[k1][0], U[k1][1]);
    if (!flip) idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    else idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  };
  for (let i = 0; i < nu; i++) {
    rimQuad(i, i + 1, i + row, i + 1 + row); // 아래 경계 v=0 (안쪽 행 v=1)
    rimQuad(nv * row + i, nv * row + i + 1, (nv - 1) * row + i, (nv - 1) * row + i + 1); // 위 경계 v=1 (안쪽 행 v=nv-1)
  }
  if (!o.wrapU) {
    /* 닫힌 seam 행(예: 두건 상단처럼 파라미터가 스스로 닫히는 구간)은 u=0/u=nu 가 같은 점이므로
     * 왼쪽·오른쪽 세로 림이 겹친다(중복 삼각형) → 그 행의 세로 림을 건너뛴다. */
    const samePt = (a, b) => {
      const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
      return dx * dx + dy * dy + dz * dz < 1e-12;
    };
    for (let j = 0; j < nv; j++) {
      const kL0 = j * row, kL1 = (j + 1) * row, kR0 = j * row + nu, kR1 = (j + 1) * row + nu;
      if (samePt(P[kL0], P[kR0]) && samePt(P[kL1], P[kR1])) continue;
      rimQuad(kL0, kL1, kL0 + 1, kL1 + 1); // 왼쪽 경계 u=0 (안쪽 열 u=1)
      rimQuad(kR0, kR1, kR0 - 1, kR1 - 1); // 오른쪽 경계 u=1 (안쪽 열 u=nu-1)
    }
  }
  if (o.wrapU) {
    const av = (arr, k0, k1) => {
      const x = arr[k0 * 3] + arr[k1 * 3], y = arr[k0 * 3 + 1] + arr[k1 * 3 + 1], z = arr[k0 * 3 + 2] + arr[k1 * 3 + 2];
      const l = Math.hypot(x, y, z) || 1;
      arr[k0 * 3] = arr[k1 * 3] = x / l; arr[k0 * 3 + 1] = arr[k1 * 3 + 1] = y / l; arr[k0 * 3 + 2] = arr[k1 * 3 + 2] = z / l;
    };
    for (let j = 0; j <= nv; j++) { av(nor, j * row, j * row + nu); av(nor, off + j * row, off + j * row + nu); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return reconcileWindingV85(g);
}

/* ── ?v=85 렌더 LOD·예산 (DOT 리뷰 #7957511458 대응) ─────────────────────────────
 *  · QQQ2 armor_shapes_v49 의 budget 은 데이터 정의용 가설 수치(여행자 흉갑 900 tris 등)로,
 *    실제 렌더 기준인 ?v=81 gd2 장비 실측과는 다른 계약이다.
 *    GD2 실측(gear_detail_v2_report.json): cuirass 17,708 + fauld 6,144 = 23,852 ·
 *    pauldron 10,440/쪽 · helmet 20,980 · 3슬롯 합 65,712.
 *  · v85 는 이 실측을 기준으로 렌더 예산을 다시 정의한다(desktop: gd2 의 1/2·1/3·1/4,
 *    3슬롯 ≤ gd2 3슬롯의 30%). 모바일은 별도 LOD 로 셸 세그먼트·장식 프리미티브를 줄여
 *    desktop 예산의 45% 이하로 낸다. 게임 능력치(stats)·블록 ID 는 불변이다.
 *  · 이 예산은 qa/gear_v85_preview.html testContract + qa/smoke_gear_v85.py 가
 *    LOD 별 실측 삼각형으로 회귀 검증한다(초과 시 FAIL). */
export const GEAR_V85_RENDER_BUDGET = Object.freeze({
  reference: Object.freeze({
    source: 'medieval-guild/qa/gear_detail_v2_report.json (GD2 실측)',
    chest: 23852, shoulder: 10440, helm: 20980, set: 65712,
    derivation: Object.freeze({
      desktopChest: 'gd2 chest 23,852 × 1/2 = 11,926 → 11,900',
      desktopShoulder: 'gd2 pauldron/쪽 10,440 × 1/3 = 3,480',
      desktopHood: 'gd2 helmet 20,980 × 1/4 = 5,245 → 5,200',
      desktopSet: 'gd2 3슬롯 65,712 × 0.30 = 19,713 → 19,700',
      mobileRatio: 'desktop 예산 × 0.45 이하',
    }),
  }),
  desktop: Object.freeze({ chest: 11900, shoulder: 3480, shouldersBoth: 6960, hood: 5200, set: 19700 }),
  mobile: Object.freeze({ chest: 5300, shoulder: 1560, shouldersBoth: 3120, hood: 2300, set: 9000 }),
});

export const GEAR_V85_LOD = Object.freeze({ desktop: 'desktop', mobile: 'mobile' });

/* LOD 선택 우선순위: ctx.lod/ctx.tier → kit.__gearLod → globalThis.__V85_GEAR_LOD__ → 기기 감지.
 *  기기 감지는 equip_viewer_3d.js 의 detectTier 와 같은 기준(pointer: coarse + 작은 화면/저사양). */
export function resolveGearLodV85(ctx) {
  const c = ctx && (ctx.lod || ctx.tier);
  if (c === 'mobile' || c === 'desktop') return c;
  const k = ctx && ctx.kit;
  if (k && (k.__gearLod === 'mobile' || k.__gearLod === 'desktop')) return k.__gearLod;
  if (typeof globalThis !== 'undefined') {
    const g = globalThis.__V85_GEAR_LOD__;
    if (g === 'mobile' || g === 'desktop') return g;
  }
  try {
    if (typeof window === 'undefined') return 'desktop';
    const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const small = Math.min(window.innerWidth || 1280, window.innerHeight || 800) <= 520;
    const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 8;
    const mem = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 8;
    if (coarse && (small || cores <= 4 || mem <= 4)) return 'mobile';
  } catch (e) { /* noop */ }
  return 'desktop';
}

const lodSeg = (n, lod, min) => lod === 'mobile' ? Math.max(min || 1, Math.round(n * 0.55)) : n;

/* mobile LOD + 2점 튜브 보정: G(지오메트리 킷)를 감싼다(모양·재질·UV 동일).
 *  · 모든 LOD 공통: 제어점이 2개뿐인 튜브(가죽 끈·교차 끈)는 중간점을 1개 넣어 3점으로 만든다.
 *    (G.tube 의 CatmullRomCurve3 이 2점에서 2개 삼각형의 법선을 뒤집는 문제 — 2점 끈의 법선 불일치 0)
 *    + 생성 튜브 와인딩을 정점 법선에 맞춰 정렬한다(급회전 바인딩 대응).
 *  · mobile: 장식 프리미티브 세그먼트를 줄이고 shellGeo 도 nu/nv×0.55 로 생성한다. */
function gearGeomLodV85(G, lod) {
  const mobile = lod === 'mobile';
  const tube0 = G.tube, sphere0 = G.sphere, torus0 = G.torus, cyl0 = G.cyl, loft0 = G.loftY, shell0 = G.shellGeo;
  const fixPts = (pts) => {
    if (pts && pts.length === 2 && pts[0] && pts[0].clone && pts[1]) return [pts[0], pts[0].clone().lerp(pts[1], 0.5), pts[1]];
    return pts;
  };
  const out = Object.assign({}, G, {
    tube: (pts, r, ts, rs, o) => reconcileWindingV85(tube0(fixPts(pts), r,
      mobile ? Math.max(4, Math.round((ts || 8) * 0.5)) : (ts || 8),
      mobile ? Math.max(4, Math.round((rs || 4) * 0.75)) : (rs || 4), o)),
  });
  if (!mobile) return out;
  return Object.assign(out, {
    sphere: (r, ws, hs) => sphere0(r, Math.max(4, Math.round((ws || 16) * 0.65)), Math.max(2, Math.round((hs || 12) * 0.55))),
    torus: (R, tb, rs, ts, arc) => torus0(R, tb, Math.max(4, Math.round((rs || 8) * 0.55)), Math.max(6, Math.round((ts || 24) * 0.5)), arc),
    cyl: (rt, rb, h, seg, open) => cyl0(rt, rb, h, Math.max(6, Math.round((seg || 16) * 0.55)), open),
    loftY: (rings, seg, o) => loft0(rings, Math.max(6, Math.round((seg || 24) * 0.55)), o),
    shellGeo: (nu, nv, fn, th, o) => reconcileWindingV85(shell0(Math.max(4, Math.round(nu * 0.55)), Math.max(2, Math.round(nv * 0.55)), fn, th, o)),
  });
}

function packItems(THREE, G, items) {
  const byMat = new Map();
  for (const it of items) {
    if (!it || !it.geo) continue;
    if (!byMat.has(it.mat)) byMat.set(it.mat, []);
    byMat.get(it.mat).push(it.geo);
  }
  const group = new THREE.Group();
  let tris = 0;
  for (const [mat, geos] of byMat) {
    const merged = geos.length === 1 ? geos[0] : G.merge(geos);
    if (geos.length > 1) for (const g of geos) if (g !== merged && g.dispose) g.dispose();
    let geo = merged;
    if (merged.index) { geo = merged.toNonIndexed(); merged.dispose(); }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    tris += Math.round((geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0) / 3);
  }
  group.userData.v83Tris = tris;
  return group;
}

function rotY(v, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

/* ═══════════════════════ 재질 (PBR) ═══════════════════════ */
function getMat(THREE, kit, key, spec) {
  if (!kit.__v83Mats) kit.__v83Mats = {};
  const cache = kit.__v83Mats;
  const ck = key + '|' + (spec.color === undefined ? '' : spec.color) + '|' + (spec.emissive === undefined ? '' : spec.emissive) + '|' + (spec.emissiveIntensity === undefined ? '' : spec.emissiveIntensity);
  if (cache[ck]) return cache[ck];
  const K = (kit && kit.mats) || {};
  const opts = { color: spec.color, metalness: spec.metalness === undefined ? 0.3 : spec.metalness, roughness: spec.roughness === undefined ? 0.6 : spec.roughness, envMapIntensity: spec.envMapIntensity === undefined ? 0.7 : spec.envMapIntensity };
  if (spec.emissive !== undefined) { opts.emissive = spec.emissive; opts.emissiveIntensity = spec.emissiveIntensity === undefined ? 1 : spec.emissiveIntensity; }
  const tex = K.steel || K.iron;
  if (spec.metalness > 0.6 && tex && tex.normalMap && spec.normalMap !== false) { opts.normalMap = tex.normalMap; opts.normalScale = new THREE.Vector2(0.7, 0.7); }
  const m = new THREE.MeshStandardMaterial(opts);
  m.name = 'v83_' + key;
  if (spec.side === 'double') m.side = THREE.DoubleSide;
  cache[ck] = m;
  return m;
}

function matsOf(THREE, kit) {
  if (!kit.__v83MatSet) kit.__v83MatSet = createMats(THREE, kit);
  return kit.__v83MatSet;
}

function createMats(THREE, kit) {
  const g = (k, s) => getMat(THREE, kit, k, s);
  const dark = g('dark', { color: 0x050608, metalness: 0, roughness: 0.98, envMapIntensity: 0.04 });
  const leather = g('leather', { color: 0x5a3a20, metalness: 0.03, roughness: 0.82, envMapIntensity: 0.35 });
  const leatherDark = g('leather_dark', { color: 0x2a1c11, metalness: 0.03, roughness: 0.88, envMapIntensity: 0.3 });
  const cloth = g('cloth', { color: 0x6b6152, metalness: 0, roughness: 0.96, envMapIntensity: 0.2 });
  const wool = g('wool', { color: 0x5a5145, metalness: 0, roughness: 0.98, envMapIntensity: 0.18 });
  const iron = g('iron', { color: 0x646a72, metalness: 0.85, roughness: 0.52, envMapIntensity: 0.7 });
  const steel = g('steel', { color: 0x9aa3ad, metalness: 0.92, roughness: 0.34, envMapIntensity: 0.9 });
  const steelDark = g('steel_dark', { color: 0x2e3641, metalness: 0.9, roughness: 0.46, envMapIntensity: 0.7 });
  const bronze = g('bronze', { color: 0xa9743f, metalness: 0.88, roughness: 0.42, envMapIntensity: 0.8 });
  const brass = g('brass', { color: 0xb08a3e, metalness: 0.9, roughness: 0.36, envMapIntensity: 0.85 });
  const silver = g('silver', { color: 0xc9cdd3, metalness: 0.95, roughness: 0.28, envMapIntensity: 0.95 });
  const gold = g('gold', { color: 0xd4af37, metalness: 0.95, roughness: 0.3, envMapIntensity: 1.0 });
  const goldDark = g('gold_dark', { color: 0x8f6519, metalness: 0.95, roughness: 0.4, envMapIntensity: 0.85 });
  const horn = g('horn', { color: 0xd8c7a3, metalness: 0.0, roughness: 0.7, envMapIntensity: 0.25 });
  const fur = g('fur', { color: 0x4a3826, metalness: 0.0, roughness: 1.0, envMapIntensity: 0.12 });
  const runeStone = g('rune_stone', { color: 0x3e6b7a, metalness: 0.1, roughness: 0.6, envMapIntensity: 0.4, emissive: 0x1d5566, emissiveIntensity: 0.55 });
  const gemRuby = g('gem_ruby', { color: 0xb3122e, metalness: 0.0, roughness: 0.15, envMapIntensity: 0.6, emissive: 0x5a0a14, emissiveIntensity: 0.8 });
  const gemSapphire = g('gem_sapphire', { color: 0x1d4fa3, metalness: 0.0, roughness: 0.15, envMapIntensity: 0.6, emissive: 0x0a2050, emissiveIntensity: 0.8 });
  const oak = g('oak_wood', { color: 0x7a5a34, metalness: 0.02, roughness: 0.85, envMapIntensity: 0.25 });
  const mythril = g('mythril', { color: 0xa8c8e8, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.05, emissive: 0x245a8a, emissiveIntensity: 0.4 });
  const runeGlow = g('rune_glow', { color: 0xe6b04a, metalness: 0.3, roughness: 0.3, emissive: 0xffa030, emissiveIntensity: 1.8 });
  const woodPine = g('pine_wood', { color: 0x6b4a2f, metalness: 0.0, roughness: 0.86, envMapIntensity: 0.2 });
  const stone = g('ancient_stone', { color: 0x6c6a64, metalness: 0.05, roughness: 0.9, envMapIntensity: 0.25 });
  return { dark, leather, leatherDark, cloth, wool, iron, steel, steelDark, bronze, brass, silver, gold, goldDark, horn, fur, runeStone, gemRuby, gemSapphire, oak, mythril, runeGlow, woodPine, stone };
}

const HELM_MAT_BY_ID = new Map(HELM_MATERIALS_V49.map((m) => [m.id, m]));
function darkenHex(hex, f) {
  const n = parseInt(String(hex || '#9aa3ad').replace('#', ''), 16) || 0x9aa3ad;
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f)), g = Math.min(255, Math.round(((n >> 8) & 255) * f)), b = Math.min(255, Math.round((n & 255) * f));
  return (r << 16) | (g << 8) | b;
}

function helmMat(THREE, kit, id) {
  const d = HELM_MAT_BY_ID.get(id) || HELM_MAT_BY_ID.get('steel');
  // ?v=91: 금속 투구가 어둡게 죽어 '검은 원통'으로 보이던 문제 — 금속은 밝은 은빛 강철 톤 유지(비금속만 살짝 어둡게)
  const soft = (id === 'cloth' || id === 'leather' || id === 'fur' || id === 'horn');
  const hl = soft ? darkenHex(d.baseColorHex, 0.8) : darkenHex(d.baseColorHex, 0.92);
  const spec = { color: hl, metalness: d.metalness, roughness: Math.min(1, d.roughness + 0.12), envMapIntensity: 0.44 };
  if (id === 'rune_stone') { spec.emissive = 0x16404e; spec.emissiveIntensity = 0.4; }
  if (id === 'gem_ruby') { spec.emissive = 0x4a0810; spec.emissiveIntensity = 0.55; }
  if (id === 'gem_sapphire') { spec.emissive = 0x081a40; spec.emissiveIntensity = 0.55; }
  return getMat(THREE, kit, 'helm_' + id, spec);
}

const ARMOR_FAMILY = {
  linen: { m: 0.0, r: 0.95, e: 0.0 }, wool: { m: 0.0, r: 0.98, e: 0.0 }, cloth: { m: 0.0, r: 0.95, e: 0.0 },
  leather: { m: 0.05, r: 0.72, e: 0.0 }, brass: { m: 0.9, r: 0.35, e: 0.0 },
  'iron-chain': { m: 0.85, r: 0.5, e: 0.0 }, 'steel-plate': { m: 0.95, r: 0.28, e: 0.0 },
  'rune-alloy': { m: 0.85, r: 0.35, e: 0.6 }, gemstone: { m: 0.2, r: 0.15, e: 0.8 },
  'gilded-steel': { m: 0.95, r: 0.26, e: 0.25 },
};
function armorMat(THREE, kit, material, colorHex, trimHex, emissive) {
  const fam = ARMOR_FAMILY[material] || ARMOR_FAMILY['steel-plate'];
  const soft = material === 'linen' || material === 'wool' || material === 'cloth' || material === 'leather';
  const color = darkenHex(colorHex || '#9aa3ad', soft ? 0.76 : 0.42);
  const spec = { color, metalness: fam.m, roughness: Math.min(1, fam.r + 0.1), envMapIntensity: 0.42 };
  const em = clamp(emissive || 0, 0, 1);
  if (em > 0 || fam.e > 0) {
    const source = /rune|gem/.test(material) ? darkenHex(trimHex || colorHex, 0.55) : darkenHex(colorHex, 0.6);
    spec.emissive = source || 0x2a5f6e;
    spec.emissiveIntensity = Math.min(0.2, Math.max(fam.e * 0.2, em * 0.2));
  }
  return getMat(THREE, kit, 'armor_' + material, spec);
}

const SHIELD_MAT_DEF = {
  oak_wood: { c: 0x5f4528, m: 0.02, r: 0.85 }, leather: { c: 0x45301b, m: 0.05, r: 0.8 },
  iron: { c: 0x4d535b, m: 0.85, r: 0.52 }, steel: { c: 0x747d88, m: 0.92, r: 0.34 },
  brass: { c: 0x8f6f30, m: 0.9, r: 0.36 }, dark_iron: { c: 0x262c34, m: 0.88, r: 0.44 },
  mythril: { c: 0x6d87a6, m: 0.95, r: 0.26, e: 0x15324e, ei: 0.16 },
  gold: { c: 0xa8842a, m: 0.95, r: 0.3, e: 0x33220a, ei: 0.22 },
};
function shieldMat(THREE, kit, key) {
  const d = SHIELD_MAT_DEF[key] || SHIELD_MAT_DEF.steel;
  const spec = { color: d.c, metalness: d.m, roughness: d.r, envMapIntensity: 0.75 };
  if (d.e !== undefined) { spec.emissive = d.e; spec.emissiveIntensity = d.ei; }
  return getMat(THREE, kit, 'shield_' + key, spec);
}

const GB_MAT_DEF = {
  cloth: { c: 0x4f483f, e: null }, leather: { c: 0x47301d, e: null },
  steel: { c: 0x5f6771, e: null }, rune: { c: 0x313c50, e: 0x123240, ei: 0.08 },
};
function gbMat(THREE, kit, item) {
  const d = GB_MAT_DEF[item.material] || GB_MAT_DEF.cloth;
  const r = item.reflect || {};
  const spec = { color: d.c, metalness: r.metalness === undefined ? 0.1 : Math.min(0.76, r.metalness), roughness: r.roughness === undefined ? 0.8 : Math.min(0.95, r.roughness + 0.14), envMapIntensity: Math.min(0.5, r.envMapIntensity === undefined ? 0.4 : r.envMapIntensity * 0.42) };
  if (d.e !== null) { spec.emissive = d.e; spec.emissiveIntensity = d.ei; }
  return getMat(THREE, kit, 'gb_' + item.material, spec);
}

const WEAPON_MAT_DEF = {
  PINE_WOOD: { c: 0x5a3d26, m: 0.0, r: 0.86 }, LEATHER_WORN: { c: 0x33221a, m: 0.04, r: 0.8 },
  DARK_IRON: { c: 0x272c34, m: 0.9, r: 0.46 }, STEEL_BLADE: { c: 0x8f99a6, m: 1.0, r: 0.28 },
  GOLD_TRIM: { c: 0x9c7d2c, m: 1.0, r: 0.32 }, ANCIENT_STONE: { c: 0x5c5a54, m: 0.05, r: 0.9 },
  WET_COBBLE: { c: 0x484c52, m: 0.1, r: 0.55 },
};
function weaponMat(THREE, kit, code, glowHex) {
  if (code === 'RUNE_GLOW') {
    const col = glowHex ? parseInt(String(glowHex).replace('#', ''), 16) : 0xffa030;
    return getMat(THREE, kit, 'weapon_glow_' + String(glowHex || 'default'), { color: col, metalness: 0.2, roughness: 0.3, envMapIntensity: 0.4, emissive: col, emissiveIntensity: 1.3 });
  }
  const d = WEAPON_MAT_DEF[code] || WEAPON_MAT_DEF.STEEL_BLADE;
  return getMat(THREE, kit, 'weapon_' + code, { color: d.c, metalness: d.m, roughness: d.r, envMapIntensity: 0.6 });
}

/* ═══════════════════════ 투구 6종 (QQQ1 helm_shapes_v49) ═══════════════════════ */
function helmPrimGeo(THREE, G, part, offsetMm) {
  const sx = part.sizeMm.x / 1000, sy = part.sizeMm.y / 1000, sz = part.sizeMm.z / 1000;
  switch (part.geometry) {
    case 'box': return G.box(sx, sy, sz);
    case 'cylinder': { const g = G.cyl(0.5, 0.5, 1, 16); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'sphere_half': { const g = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'disc': { const g = G.cyl(0.5, 0.5, 1, 20); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'cone': { const g = G.cyl(0.02, 0.5, 1, 12); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'spike': { const g = G.cyl(0.005, 0.5, 1, 8); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'torus': {
      const g = G.torus(0.5, 0.06, 8, 24);
      return G.trs(g, null, null, [sx / 1.12, sy / 1.12, Math.max(0.002, sz) / 0.12]);
    }
    case 'faceted_gem': { const g = G.sphere(1, 4, 2); return G.trs(g, null, null, [sx * 0.46, sy * 0.5, sz * 0.46]); }
    case 'curved_plate': return helmCurvedPlate(THREE, G, part, offsetMm, sx, sy, sz);
    default: return G.box(sx, sy, sz);
  }
}

function helmCurvedPlate(THREE, G, part, offsetMm, sx, sy, sz) {
  const rx = sx / 2, ry = sy / 2, rz = sz / 2;
  const ell = (lonDeg, latDeg) => {
    const lo = lonDeg * DEG, la = latDeg * DEG, cp = Math.cos(la);
    return [rx * cp * Math.sin(lo), ry * Math.sin(la), rz * cp * Math.cos(lo)];
  };
  let lon0 = -180, lon1 = 180, lat0 = -25, lat1 = 88, nu = 24, nv = 10;
  const role = part.role;
  if (role === 'shell') {
    if (part._silhouette === 'hood') { lon0 = 62; lon1 = 298; lat0 = -58; lat1 = 88; }
  } else if (role === 'visor') { lon0 = -58; lon1 = 58; lat0 = -22; lat1 = 22; nu = 14; nv = 6; }
  else if (role === 'cheek_guard') {
    const side = offsetMm.x >= 0 ? 1 : -1; lon0 = side * 90 - 32; lon1 = side * 90 + 32; lat0 = -56; lat1 = 14; nu = 10; nv = 8;
  } else if (role === 'neck_guard') { lon0 = 115; lon1 = 245; lat0 = -70; lat1 = -12; nu = 14; nv = 6; }
  else if (role === 'lining') {
    const sp = G.sphere(1, 14, 10); return G.trs(sp, null, null, [rx, ry, rz]);
  }
  const fn = (u, v) => ell(lerp(lon0, lon1, u), lerp(lat0, lat1, v));
  return G.shellGeo(nu, nv, fn, 0.008, { center: [0, 0, 0], wrapU: lon1 - lon0 >= 359.9, uvFn: (a, b) => [a * 2, b] });
}

/* ── ?v=85 가죽 두건(일반) — 이마 위 아치 개구부 · 뒤통수 피크 · 천 주름 · 롤 바인딩 · 어깨 카울 ──
 *  · ?v=83 두건은 매끈한 반구(둥근 돔)에 이마 띠·턱끈 상자만 붙어 '둥글고 단순'했다.
 *  · 얼굴 개구부를 이마 위 아치(edgeLon: lat 26°→60° 에서 닫힘)로 만들어 두건다운 실루엣을 만들고,
 *    뒤통수 피크 · 뒤·옆면의 고인 천 주름 · 롤 바인딩 · 정수리→뒷목 중심 솔기 · 접힘 주름선을 얹는다.
 *  · 두건에서 이어지는 어깨 카울(2겹 천 주름 망토)은 머리 회전과 분리되도록 DEF-spine003 에 붙인다. */
function buildHoodV85(ctx, shape) {
  _V85_THREE = ctx.THREE;
  const { THREE, anchors, kit } = ctx;
  const lod = resolveGearLodV85(ctx);
  const G = gearGeomLodV85(ctx.G, lod);
  const M = matsOf(THREE, kit);
  const H = anchors.head;
  const hc0 = [0, H.minY + H.hy, (H.minZ + H.maxZ) * 0.5];
  const HC = [0, hc0[1] + 0.010, hc0[2] - 0.006];
  const RX = H.hx + 0.032, RY = H.hy + 0.030, RZ = H.hz + 0.034;
  const V = G.V3;
  const headItems = [], cowlItems = [];
  const add = (geo, mat) => headItems.push({ geo, mat });
  const addC = (geo, mat) => cowlItems.push({ geo, mat });
  const leather = helmMat(THREE, kit, 'leather');
  const leatherDk = getMat(THREE, kit, 'v85_hood_leather_dk', { color: darkenHex('#7A4A2B', 0.50), metalness: 0.04, roughness: 0.86, envMapIntensity: 0.34 });
  const cloth = helmMat(THREE, kit, 'cloth');
  const bronze = M.bronze;

  // ① 어두운 내피 — 개구부 안쪽·머리 뒤가 검게 채워진다(?v=83 과 같은 크기 유지: 얼굴 가면을 가리지 않게)
  {
    const lin = G.sphere(1, 10, 6);
    G.trs(lin, [0, hc0[1] + 0.010 + 0.018, hc0[2] - 0.004 - 0.004], null, [Math.min(0.108, H.hx + 0.014), Math.min(0.128, H.hy + 0.012), Math.min(0.112, H.hz + 0.012)]);
    add(lin, M.dark);
  }

  // ② 두건 셸 — 얼굴 개구부는 이마 위 아치, 뒤통수는 뾰족 피크, 뒤·옆면은 고인 천 주름
  const wrapDeg = (d) => Math.abs(((d + 540) % 360) - 180);
  const edgeLon = (latDeg) => 64 * (1 - G.smoothstep(26, 60, latDeg));
  const surf = (lonDeg, latDeg, off) => {
    const la = lonDeg * DEG, ph = latDeg * DEG, cp = Math.cos(ph);
    const dl = wrapDeg(lonDeg - 180);
    const peak = 0.036 * G.smoothstep(14, 82, latDeg) * Math.exp(-Math.pow(dl / 55, 2));
    const foldW = G.smoothstep(52, 108, dl) * (1 - G.smoothstep(28, 68, latDeg)) * G.smoothstep(-66, -30, latDeg);
    const fold = 0.0085 * foldW * Math.sin(lonDeg * DEG * 12 + 0.6);
    const o = (off || 0) + peak * 0.22 + fold;
    return [(RX + o) * cp * Math.sin(la), HC[1] + (RY + o) * Math.sin(ph) + peak * 0.55, HC[2] + (RZ + o) * cp * Math.cos(la) - peak * 0.55];
  };
  const shellFn = (u, v) => { const latDeg = lerp(-60, 86, v); const eL = edgeLon(latDeg); return surf(lerp(eL, 360 - eL, u), latDeg, 0.0); };
  add(shellGeoV85(lodSeg(28, lod, 8), lodSeg(10, lod, 3), shellFn, 0.011, { center: [0, HC[1], HC[2]], uvFn: (a, b) => [a * 5, b * 2.4] }), leather);

  // ③ 얼굴 개구부 롤 바인딩 (왼쪽 턱 → 이마 아치 정점 → 오른쪽 턱)
  {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const lat = lerp(-60, 57, i / 12); const p = surf(edgeLon(lat) + 0.8, lat, 0.008); pts.push(V(p[0], p[1], p[2])); }
    for (let i = 12; i >= 0; i--) { const lat = lerp(-60, 57, i / 12); const p = surf(360 - edgeLon(lat) - 0.8, lat, 0.008); pts.push(V(p[0], p[1], p[2])); }
    add(G.tube(pts, (t) => 0.0074 + 0.0030 * Math.sin(Math.PI * clamp(t, 0, 1)), 30, 4), leatherDk);
  }
  // ④ 목·어깨 밑단 테두리
  {
    const pts = [];
    for (let i = 0; i < 16; i++) { const p = shellFn(i / 16, 0.004); pts.push(V(p[0] * 1.008, p[1], p[2] * 1.008)); }
    add(G.tube(pts, 0.0062, 16, 4), leatherDk);
  }
  // ⑤ 정수리 중심 솔기 (이마 아치 정점 → 정수리 → 뒷목)
  {
    const pts = [];
    for (let i = 0; i <= 4; i++) { const lat = lerp(57, 89.3, i / 4); const p = surf(0, lat, 0.009); pts.push(V(p[0], p[1], p[2])); }
    for (let i = 1; i <= 8; i++) { const lat = lerp(89.3, -56, i / 8); const p = surf(180, lat, 0.009); pts.push(V(p[0], p[1], p[2])); }
    add(G.tube(pts, 0.0044, 16, 4), leatherDk);
  }
  // ⑥ 고인 천 주름 접힘선 4줄 (양옆·뒷목)
  for (const [lo0, la0, lo1, la1, lo2, la2] of [
    [78, 14, 100, -2, 116, -22], [282, 14, 260, -2, 244, -22],
    [148, -6, 158, -22, 170, -44], [212, -6, 202, -22, 190, -44],
  ]) {
    const pts = [];
    for (let i = 0; i <= 5; i++) { const t = i / 5; const lo = t < 0.5 ? lerp(lo0, lo1, t * 2) : lerp(lo1, lo2, (t - 0.5) * 2); const la = t < 0.5 ? lerp(la0, la1, t * 2) : lerp(la1, la2, (t - 0.5) * 2); const p = surf(lo, la, 0.0095); pts.push(V(p[0], p[1], p[2])); }
    add(G.tube(pts, (t) => 0.0042 * (0.35 + 0.65 * Math.sin(Math.PI * clamp(t, 0, 1))), 6, 4), leatherDk);
  }
  // ⑦ 바인딩 리벳(놋쇠) 3개씩 양쪽
  for (const s of [-1, 1]) for (const lat of [14, 32, 47]) {
    const p = surf(s * (edgeLon(lat) + 0.8), lat, 0.0155); const g = G.sphere(0.0046, 5, 3); G.trs(g, [p[0], p[1], p[2]], null, [1, 1, 0.8]); add(g, bronze);
  }
  // ⑧ 턱끈 — 턱 밑을 지나는 곡선 가죽 끈 + 놋쇠 버클 (?v=83 의 상자 턱끈이 턱 위로 떠 있던 것을 내린다)
  {
    const jy = HC[1] - RY * 0.67, cy = HC[1] - RY * 0.98;
    const pts = [V(-H.hx - 0.010, jy, HC[2] + 0.030), V(-0.058, cy + 0.014, HC[2] + 0.070), V(0, cy, HC[2] + 0.084), V(0.058, cy + 0.014, HC[2] + 0.070), V(H.hx + 0.010, jy, HC[2] + 0.030)];
    add(G.tube(pts, 0.0068, 10, 4), leatherDk);
    const bk = G.cyl(0.011, 0.012, 0.006, 8); G.trs(bk, [0.040, cy + 0.016, HC[2] + 0.080], [Math.PI / 2, 0, 0]);
    add(bk, bronze);
  }

  // ⑨ 어깨 카울 — 두건에서 이어져 가슴·등 위를 덮는 2겹 천 주름 망토 (DEF-spine003, 머리 회전과 분리)
  //   어깨 관절(±90°)은 견갑이 덮으므로 카울을 앞(±72°)·뒤(180±74°) 판으로 나눠 견갑과 겹침을 없앤다.
  {
    const mkCowl = (thOff, half, opt) => {
      const fn = (u, v) => {
        const thDeg = thOff + (u - 0.5) * 2 * half, th = thDeg * DEG, sn = Math.sin(th), cs = Math.cos(th);
        const eu = Math.abs(u - 0.5) * 2;
        const yb = opt.yb + opt.dip * Math.pow(eu, 1.5) + opt.wave * Math.sin((u - 0.5) * Math.PI * 7 + opt.ph);
        const y = lerp(yb, opt.yt, v);
        const fold = opt.fold * Math.sin((u - 0.5) * Math.PI * 7 + opt.ph) * (1 - 0.6 * v);
        const rx = lerp(opt.rxB, opt.rxT, Math.pow(v, 0.85)) + fold, rz = lerp(opt.rzB, opt.rzT, Math.pow(v, 0.85)) + fold;
        return [rx * Math.sign(sn) * Math.pow(Math.abs(sn), 0.88), y, opt.cz + rz * Math.sign(cs) * Math.pow(Math.abs(cs), 0.88)];
      };
      addC(shellGeoV85(lodSeg(opt.nu, lod, 5), lodSeg(opt.nv, lod, 2), fn, opt.th, { center: [0, opt.cy, 0], uvFn: (a, b) => [a * 4, b * 1.5] }), leather);
      const hem = [];
      for (let i = 0; i <= opt.nu; i++) { const p = fn(i / opt.nu, 0.02); hem.push(V(p[0] * 1.008, p[1], p[2] * 1.008)); }
      addC(G.tube(hem, 0.0060, opt.nu, 4), leatherDk);
      return fn;
    };
    // 안쪽 긴 카울 — 앞: 가슴 위(1.405~1.548) / 뒤: 등 위(1.435~1.548)
    mkCowl(0, 72, { yb: 1.408, dip: 0.050, wave: 0.012, ph: 0.4, yt: 1.548, rxB: 0.228, rzB: 0.175, rxT: 0.120, rzT: 0.112, fold: 0.008, cz: 0.002, cy: 1.50, nu: 20, nv: 4, th: 0.010 });
    mkCowl(180, 74, { yb: 1.432, dip: 0.030, wave: 0.012, ph: 1.7, yt: 1.548, rxB: 0.218, rzB: 0.166, rxT: 0.120, rzT: 0.112, fold: 0.008, cz: -0.004, cy: 1.50, nu: 20, nv: 4, th: 0.010 });
    // 겉겹 짧은 카울 (한 겹 더 — 어깨 목 둘레를 감싼다)
    const front2 = mkCowl(0, 70, { yb: 1.478, dip: 0.034, wave: 0.008, ph: 1.9, yt: 1.546, rxB: 0.196, rzB: 0.158, rxT: 0.126, rzT: 0.116, fold: 0.006, cz: 0.002, cy: 1.52, nu: 18, nv: 2, th: 0.008 });
    mkCowl(180, 72, { yb: 1.486, dip: 0.024, wave: 0.008, ph: 2.6, yt: 1.546, rxB: 0.190, rzB: 0.152, rxT: 0.126, rzT: 0.116, fold: 0.006, cz: -0.004, cy: 1.52, nu: 18, nv: 2, th: 0.008 });
    // 목 앞 놋쇠 클래스프(브로치)
    const p = front2(0.5, 0.32);
    const disc = G.cyl(0.022, 0.024, 0.009, 10); G.trs(disc, [p[0], p[1], p[2] + 0.008], [Math.PI / 2, 0, 0]);
    addC(disc, bronze);
    const ring = G.torus(0.0145, 0.0038, 4, 10); G.trs(ring, [p[0], p[1], p[2] + 0.014]);
    addC(ring, bronze);
    const gem = G.sphere(0.0065, 6, 4); G.trs(gem, [p[0], p[1], p[2] + 0.015], null, [1, 1.2, 0.6]);
    addC(gem, M.gemRuby);
  }

  void cloth;
  const gHead = packItems(THREE, G, headItems); gHead.name = 'V83_helm_leather_hood';
  const gCowl = packItems(THREE, G, cowlItems); gCowl.name = 'V83_cowl_leather_hood';
  return [{ bone: 'DEF-head', group: gHead }, { bone: 'DEF-spine003', group: gCowl }];
}

/* ── ?v=85 투구 챙·장식 보강 (냄비투구 곡면 챙·꼭지·리벳 / 뿔투구 이마 리벳) ── */
function helmExtrasV85(ctx, shapeId, base, items) {
  _V85_THREE = ctx.THREE;
  const { THREE, G, kit } = ctx;
  if (shapeId === 'iron_pot_helm') {
    const iron = helmMat(THREE, kit, 'iron'), steel = helmMat(THREE, kit, 'steel');
    // 평평한 원판 챙 → 살짝 처진 곡면 챙 + 굴림 테두리(강철)
    const by = base[1] - 0.064, bz = base[2];
    const rxi = 0.113, rzi = 0.119, rxo = 0.150, rzo = 0.156;
    const brimFn = (u, v) => {
      const a = u * Math.PI * 2;
      const rx = lerp(rxi, rxo, v), rz = lerp(rzi, rzo, v);
      const droop = -0.030 * Math.pow(v, 1.5) - 0.006 * Math.sin(a) * v;
      return [rx * Math.sin(a), by - 0.006 + droop, bz + rz * Math.cos(a)];
    };
    items.push({ geo: shellGeoV85(22, 3, brimFn, 0.008, { center: [0, by - 0.02, bz], wrapU: true, uvFn: (a, b) => [a * 3, b] }), mat: iron });
    const rimP = [];
    for (let i = 0; i < 22; i++) { const p = brimFn(i / 22, 0.985); rimP.push(G.V3(p[0], p[1] - 0.002, p[2])); }
    items.push({ geo: G.tube(rimP, 0.0052, 22, 4, { closed: true }), mat: steel });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.25;
      const p = brimFn(a / (Math.PI * 2), 0.60);
      const rv = G.sphere(0.0048, 6, 4); G.trs(rv, [p[0], p[1] + 0.006, p[2]], null, [1, 0.7, 1]);
      items.push({ geo: rv, mat: steel });
    }
    // 꼭대기 돔 캡 + 꼭지(핀) — 원통 뚜껑이 납작한 것을 덮는다
    const topY = base[1] + 0.026 + 0.105;
    const cap = new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    G.trs(cap, [0, topY - 0.010, base[2]], null, [0.112, 0.038, 0.118]);
    items.push({ geo: cap, mat: iron });
    const fin = G.cyl(0.010, 0.014, 0.030, 8); G.trs(fin, [0, topY + 0.030, base[2]]);
    items.push({ geo: fin, mat: steel });
    const knob = G.sphere(0.016, 8, 5); G.trs(knob, [0, topY + 0.056, base[2]], null, [1, 0.85, 1]);
    items.push({ geo: knob, mat: steel });
    // 리벳 띠에 굵은 리벳 10개
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.15;
      const rv = G.sphere(0.0056, 6, 4); G.trs(rv, [0.113 * Math.sin(a) * 1.04, base[1] - 0.044, base[2] + 0.119 * Math.cos(a) * 1.04], null, [1, 1, 0.75]);
      items.push({ geo: rv, mat: steel });
    }
  } else if (shapeId === 'viking_horn_helm') {
    // 이마 띠 위 강철 리벳 7개
    const steel = helmMat(THREE, kit, 'steel');
    for (let k = 0; k < 5; k++) {
      const a = lerp(-1.15, 1.15, k / 4);
      const rv = G.sphere(0.0052, 6, 4); G.trs(rv, [0.112 * Math.sin(a) * 1.035, base[1] + 0.050, base[2] + 0.118 * Math.cos(a) * 1.035], null, [1, 1, 0.75]);
      items.push({ geo: rv, mat: steel });
    }
  } else if (shapeId === 'sanctuary_visor_helm') {
    // 십자 장식(fin) 위 금장 띠 + 앞면 금빛 십자 오버레이
    const gold = helmMat(THREE, kit, 'gold');
    for (const dz of [-0.030, 0.030]) {
      const b1 = G.box(0.030, 0.128, 0.006); G.trs(b1, [0, base[1] + 0.168, base[2] + dz]);
      items.push({ geo: b1, mat: gold });
    }
    const b2 = G.box(0.030, 0.006, 0.070); G.trs(b2, [0, base[1] + 0.168, base[2]]);
    items.push({ geo: b2, mat: gold });
  }
}

function buildHelmV83(ctx, shapeId) {
  _V85_THREE = ctx.THREE;
  const { THREE, anchors, kit } = ctx;
  const lod = resolveGearLodV85(ctx);
  const G = gearGeomLodV85(ctx.G, lod);
  const M = matsOf(THREE, kit);
  const shape = HELM_SHAPES_V49.find((h) => h.id === shapeId);
  if (!shape) throw new Error('buildHelmV83: unknown helm shape ' + shapeId);
  if (shapeId === 'leather_hood') return buildHoodV85(ctx, shape);
  const H = anchors.head;
  const hc0 = [0, H.minY + H.hy, (H.minZ + H.maxZ) * 0.5];
  const an = shape.anchorMm || { x: 0, y: 0, z: 0 };
  const base = [hc0[0] + an.x / 1000, hc0[1] + 0.010 + an.y / 1000, hc0[2] - 0.004 + an.z / 1000];
  const items = [];
  // 속이 비지 않게 어두운 내피 — 얼굴/머리 뒤쪽이 검게 채워진다
  {
    const lin = G.sphere(1, 16, 10);
    G.trs(lin, [base[0], base[1], base[2]], null, [Math.min(0.108, H.hx + 0.014), Math.min(0.128, H.hy + 0.012), Math.min(0.112, H.hz + 0.012)]);
    items.push({ geo: lin, mat: M.dark });
  }
  for (const part of shape.parts) {
    if (shapeId === 'iron_pot_helm' && part.role === 'brim') continue; // ?v=85: 곡면 챙은 helmExtrasV85 가 만든다
    // ?v=91: 냄비투구 코 가리개가 눈·코를 덮던 문제 — 일반 투구는 이마 위 라인까지만 내려온다
    if (shapeId === 'iron_pot_helm' && part.role === 'nose_guard') continue;
    const qty = part.quantity || 1;
    for (let k = 0; k < qty; k++) {
      const ang = qty > 1 ? (k / qty) * Math.PI * 2 : 0;
      const off = rotY([part.offsetMm.x / 1000, part.offsetMm.y / 1000, part.offsetMm.z / 1000], ang);
      const pos = [base[0] + off[0], base[1] + off[1], base[2] + off[2]];
      const rot = [part.rotationDeg.x * DEG, part.rotationDeg.y * DEG + ang, part.rotationDeg.z * DEG];
      const p = Object.assign({ _silhouette: shape.silhouette }, part);
      const geo = helmPrimGeo(THREE, G, p, part.offsetMm);
      G.trs(geo, pos, rot, null);
      items.push({ geo, mat: helmMat(THREE, kit, part.material) });
    }
  }
  helmExtrasV85(Object.assign({}, ctx, { G }), shapeId, base, items);
  if (shapeId === 'iron_pot_helm') {
    // ?v=91 투구 하단을 눈 라인(머리 높이 58%) 위로 올린다 — 눈/코/얼굴 비침 0
    const eyeLine = H.minY + (H.maxY - H.minY) * 0.62;
    for (const it of items) {
      const pa = it.geo.attributes && it.geo.attributes.position;
      if (!pa) continue;
      for (let i = 0; i < pa.count; i++) if (pa.getY(i) < eyeLine) pa.setY(i, eyeLine);
      pa.needsUpdate = true;
      it.geo.computeVertexNormals();
    }
  }
  const group = packItems(THREE, G, items);
  group.name = 'V83_helm_' + shapeId;
  return [{ bone: 'DEF-head', group }];
}

/* ═══════════════════════ 갑옷 6종 (QQQ2 armor_shapes_v49 → v85 다층 리모델링) ═══════════════════════
 *  · ?v=83 의 단일 원통(가슴통)을 ?v=81 gear_detail_v2 수준의 다층 곡면 흉갑으로 다시 짓는다.
 *      흉판 → 복판 → 폴드 라메 → 벨트/태셋 순서의 겹침 · 금속 림 · 리벳 · 메달리온 · 천 주름 실루엣.
 *  · 좌표·체형 실측은 gear_detail_v2 의 torsoPt / buildHelmetV2 와 동일한 UAL 7등신 바인드 좌표
 *    (정면 +Z · 좌측 +X · 위 +Y). 부착 본도 gd2 와 같다: 흉갑 DEF-spine003 / 폴드·스커트 DEF-spine002.
 *  · 경량 원칙: 곡면 셸 30~40×6~16 세그먼트 · 림/리벳 5~6각 튜브·8×6 구체 · 재질은 kit 캐시 공유
 *    (M.brass·M.gold·armorMat 등) — 블록당 삼각형은 gd2 대비 1/2~1/3 로 모바일 부담을 최소화한다.
 *  · ?v=81 방패 180° 행렬 · 종아리 망토(ClothChainV49)는 이 블록들과 무관(건드리지 않음). */
const ARMOR_BY_ID = new Map(listArmorShapes().map((a) => [a.id, a]));

/* 토르소 단면 프로파일 — gear_detail_v2.js TX/TZ/TCZ 실측과 같은 값(아래 허리 1.06 · 위 목 1.56 까지 확장). */
const V85_TX = [[0.86, 0.150], [0.92, 0.158], [0.98, 0.152], [1.04, 0.140], [1.10, 0.136], [1.16, 0.130], [1.20, 0.140], [1.26, 0.148], [1.32, 0.156], [1.38, 0.170], [1.44, 0.176], [1.48, 0.172], [1.51, 0.158], [1.54, 0.118], [1.56, 0.100]];
const V85_TZ = [[0.86, 0.072], [0.92, 0.098], [0.98, 0.108], [1.04, 0.116], [1.10, 0.122], [1.16, 0.122], [1.20, 0.124], [1.26, 0.126], [1.32, 0.126], [1.38, 0.128], [1.44, 0.112], [1.48, 0.090], [1.51, 0.072], [1.54, 0.048], [1.56, 0.036]];
const V85_CZ = [[0.86, 0.010], [0.98, 0.008], [1.06, 0.008], [1.16, 0.006], [1.26, 0.004], [1.38, 0.000], [1.48, -0.008], [1.54, -0.012], [1.56, -0.012]];

function torsoV85(G, K, y, thDeg, out) {
  const rx = G.curve1(V85_TX, y) * K.kx + (out || 0);
  const rz = G.curve1(V85_TZ, y) * K.kz + (out || 0);
  const cz = G.curve1(V85_CZ, y);
  const th = thDeg * DEG, s = Math.sin(th), c = Math.cos(th), e = K.e;
  return [rx * Math.sign(s) * Math.pow(Math.abs(s), e), y, cz + rz * Math.sign(c) * Math.pow(Math.abs(c), e)];
}

function armorFitV85(comp) {
  const d = comp.dimensionsM, sil = comp.silhouette;
  // TX/TZ 는 몸 실측 프로파일이므로 1.0 아래로 줄이지 않는다(줄이면 몸통이 뚫고 나온다).
  const kx = 0.985 + clamp((d.width - 0.42) / 0.10, 0, 1) * 0.06;
  const kz = 0.985 + clamp((d.depth - 0.26) / 0.10, 0, 1) * 0.06;
  const e = sil === 'angular' ? 0.70 : sil === 'bulky' ? 0.80 : sil === 'ceremonial' ? 0.85 : sil === 'layered' ? 0.85 : 0.88;
  return { kx, kz, e };
}

/* 갑옷 실루엣별 재질 한 벌 — 흉갑·견갑이 같은 규칙(금속 림·바디 톤)을 쓰도록 공유한다. */
function armorMatsV85(THREE, kit, M, sil, comp) {
  const matName = comp.material;
  let bodyMat;
  if (matName === 'gilded-steel') {
    bodyMat = getMat(THREE, kit, 'v85_gilded_body', { color: darkenHex(comp.colorHex, 0.74), metalness: 0.94, roughness: 0.28, envMapIntensity: 0.9, emissive: darkenHex(comp.colorHex, 0.42), emissiveIntensity: 0.16 });
  } else if (matName === 'rune-alloy') {
    bodyMat = getMat(THREE, kit, 'v85_rune_body', { color: darkenHex(comp.colorHex, 0.78), metalness: 0.86, roughness: 0.32, envMapIntensity: 0.7, emissive: 0x0f2f3c, emissiveIntensity: 0.34 });
  } else if (matName === 'iron-chain') {
    bodyMat = getMat(THREE, kit, 'v85_chain_body', { color: darkenHex(comp.colorHex, 0.58), metalness: 0.82, roughness: 0.56, envMapIntensity: 0.7 });
  } else {
    bodyMat = armorMat(THREE, kit, comp.material, comp.colorHex, comp.trimColorHex, 0);
  }
  let trimMat, trimHi, accentMat, underMat, bodyDark, gemMat;
  if (sil === 'slim') {
    trimMat = armorMat(THREE, kit, 'leather', comp.trimColorHex, comp.colorHex, 0);
    trimHi = M.brass; accentMat = M.leatherDark;
    underMat = getMat(THREE, kit, 'v85_linen_under', { color: darkenHex(comp.colorHex, 0.55), metalness: 0.0, roughness: 0.96, envMapIntensity: 0.18 });
    bodyDark = getMat(THREE, kit, 'v85_linen_dark', { color: darkenHex(comp.colorHex, 0.64), metalness: 0.0, roughness: 0.95, envMapIntensity: 0.2 });
    gemMat = M.brass;
  } else if (sil === 'fitted') {
    trimMat = armorMat(THREE, kit, 'leather', comp.trimColorHex, comp.colorHex, 0);
    trimHi = M.brass; accentMat = M.leatherDark;
    underMat = getMat(THREE, kit, 'v85_leather_under', { color: darkenHex(comp.colorHex, 0.42), metalness: 0.05, roughness: 0.86, envMapIntensity: 0.3 });
    bodyDark = getMat(THREE, kit, 'v85_leather_dark', { color: darkenHex(comp.colorHex, 0.56), metalness: 0.08, roughness: 0.66, envMapIntensity: 0.44 });
    gemMat = M.brass;
  } else if (sil === 'layered') {
    trimMat = getMat(THREE, kit, 'v85_chain_trim', { color: darkenHex(comp.trimColorHex, 0.68), metalness: 0.86, roughness: 0.44, envMapIntensity: 0.75 });
    trimHi = M.steel; accentMat = M.iron;
    underMat = getMat(THREE, kit, 'v85_chain_under', { color: darkenHex(comp.colorHex, 0.42), metalness: 0.78, roughness: 0.62, envMapIntensity: 0.55 });
    bodyDark = getMat(THREE, kit, 'v85_chain_dark', { color: darkenHex(comp.colorHex, 0.44), metalness: 0.84, roughness: 0.5, envMapIntensity: 0.62 });
    gemMat = M.gemSapphire;
  } else if (sil === 'bulky') {
    trimMat = M.brass; trimHi = M.brass; accentMat = M.bronze;
    underMat = getMat(THREE, kit, 'v85_plate_under', { color: 0x1a1d22, metalness: 0.3, roughness: 0.8, envMapIntensity: 0.25 });
    bodyDark = getMat(THREE, kit, 'v85_plate_dark', { color: darkenHex(comp.colorHex, 0.36), metalness: 0.92, roughness: 0.38, envMapIntensity: 0.75 });
    gemMat = M.gemSapphire;
  } else if (sil === 'angular') {
    trimMat = getMat(THREE, kit, 'v85_rune_trim', { color: darkenHex(comp.trimColorHex, 0.62), metalness: 0.82, roughness: 0.3, envMapIntensity: 0.7, emissive: 0x1b5566, emissiveIntensity: 0.5 });
    trimHi = trimMat;
    accentMat = getMat(THREE, kit, 'v85_rune_glow', { color: 0x6fe0f2, metalness: 0.2, roughness: 0.3, envMapIntensity: 0.4, emissive: 0x2fb8d8, emissiveIntensity: 1.3 });
    underMat = getMat(THREE, kit, 'v85_rune_under', { color: 0x141b25, metalness: 0.3, roughness: 0.7, envMapIntensity: 0.3 });
    bodyDark = getMat(THREE, kit, 'v85_rune_dark', { color: darkenHex(comp.colorHex, 0.52), metalness: 0.86, roughness: 0.4, envMapIntensity: 0.6, emissive: 0x0c2631, emissiveIntensity: 0.28 });
    gemMat = M.runeStone;
  } else { // ceremonial
    trimMat = M.gold;
    trimHi = getMat(THREE, kit, 'v85_gold_bright', { color: 0xe2bc60, metalness: 1.0, roughness: 0.24, envMapIntensity: 1.05, emissive: 0x3a2506, emissiveIntensity: 0.3 });
    accentMat = M.goldDark;
    underMat = getMat(THREE, kit, 'v85_gold_under', { color: 0x1d1810, metalness: 0.3, roughness: 0.78, envMapIntensity: 0.25 });
    bodyDark = getMat(THREE, kit, 'v85_gold_dark', { color: darkenHex(comp.colorHex, 0.52), metalness: 0.92, roughness: 0.36, envMapIntensity: 0.8, emissive: 0x2a1c05, emissiveIntensity: 0.16 });
    gemMat = M.gemRuby;
  }
  return { bodyMat, bodyDark, underMat, trimMat, trimHi, accentMat, gemMat };
}

/* v85 갑옷 빌더 공용 키트 — 곡면 패널·림 튜브·장식선·리벳·원통 랩·메달리온·고르제. */
function armorKitV85(THREE, G, kit, def, comp, lod) {
  const LOD = lod === 'mobile' ? 'mobile' : 'desktop';
  const M = matsOf(THREE, kit);
  const K = armorFitV85(comp);
  const mats = armorMatsV85(THREE, kit, M, comp.silhouette, comp);
  const main = [], lower = [];
  const V = G.V3;
  const tp = (y, th, out) => torsoV85(G, K, y, th, out);
  const B = Object.assign({ THREE, G, kit, M, K, main, lower, V, tp, sil: comp.silhouette, def, comp, lod: LOD }, mats);
  B.panel = (list, thHalf, botFn, topFn, out, ridgeFn, o) => {
    const opts = o || {};
    const fn = (u, v) => {
      const th = (opts.thOff || 0) + (u - 0.5) * 2 * thHalf;
      const yb = typeof botFn === 'function' ? botFn(u) : botFn;
      const yt = typeof topFn === 'function' ? topFn(u) : topFn;
      const y = lerp(yb, yt, v);
      const oo = (typeof out === 'function' ? out(u, v) : out) + (ridgeFn ? ridgeFn(u, v) : 0);
      return tp(y, th, oo);
    };
    const nu = lodSeg(opts.nu || 36, LOD, 4), nv = lodSeg(opts.nv || 12, LOD, 2);
    const geo = shellGeoV85(nu, nv, fn, opts.th || 0.008, { center: [0, opts.cy === undefined ? 1.35 : opts.cy, 0], uvFn: (a, b) => [a * (opts.tu || 2.6), b * (opts.tv || 1.6)] });
    list.push({ geo, mat: opts.mat || mats.bodyMat });
    return fn;
  };
  B.wrap = (list, yBotFn, yTopFn, outFn, mat, o) => {
    const opts = o || {};
    const fn = (u, v) => {
      const th = u * 360;
      const yb = typeof yBotFn === 'function' ? yBotFn(th) : yBotFn;
      const yt = typeof yTopFn === 'function' ? yTopFn(th) : yTopFn;
      const y = lerp(yb, yt, v);
      const oo = typeof outFn === 'function' ? outFn(u, v, th) : outFn;
      return tp(y, th, oo);
    };
    const nu = lodSeg(opts.nu || 32, LOD, 4), nv = lodSeg(opts.nv || 10, LOD, 1);
    list.push({ geo: shellGeoV85(nu, nv, fn, opts.th || 0.007, { center: [0, opts.cy === undefined ? 1.3 : opts.cy, 0], wrapU: true, uvFn: (a, b) => [a * (opts.tu || 4), b * (opts.tv || 2)] }), mat });
    return fn;
  };
  B.rim = (list, fn, vv, r, mat, n, k) => {
    const N = lodSeg(n || 34, LOD, 5), sk = k || 1.012, pts = [];
    for (let i = 0; i <= N; i++) { const p = fn(i / N, vv); pts.push(V(p[0] * sk, p[1], p[2] * sk)); }
    list.push({ geo: G.tube(pts, r, Math.max(10, Math.min(26, N)), 4), mat });
    return pts;
  };
  B.line = (list, fn, u0, v0, u1, v1, r, mat, n) => {
    const N = lodSeg(n || 12, LOD, 3), pts = [];
    for (let i = 0; i <= N; i++) { const t = i / N; const p = fn(lerp(u0, u1, t), lerp(v0, v1, t)); pts.push(V(p[0] * 1.012, p[1], p[2] * 1.012)); }
    list.push({ geo: G.tube(pts, r, Math.max(6, Math.min(12, N)), 4), mat });
    return pts;
  };
  B.stud = (list, p, r, mat, k) => {
    const g = G.sphere(r, 5, 3);
    G.trs(g, [p[0] * (k || 1.02), p[1], p[2] * (k || 1.02)], null, [1, 1, 0.72]);
    list.push({ geo: g, mat });
  };
  return B;
}

/* 가슴 메달리온(접시 + 링 + 광선 + 팔면체 보석) — gd2 메달리온의 경량 버전. */
function emblemV85(B, list, fn, uc, vc, o) {
  const opt = o || {};
  const { G, V } = B;
  const p = fn(uc, vc);
  const back = !!opt.back, sgn = back ? -1 : 1;
  const r = opt.r || 0.045;
  const cx = p[0], cy = p[1], cz = p[2] * 1.012 + sgn * 0.003;
  const matA = opt.matA || B.accentMat, matB = opt.matB || B.trimMat, gm = opt.gem || B.gemMat;
  const disc = G.cyl(r, r * 1.08, 0.013, 12); G.trs(disc, [cx, cy, cz], [Math.PI / 2, 0, 0]);
  list.push({ geo: disc, mat: matA });
  const ring = G.torus(r * 0.82, Math.max(0.0042, r * 0.105), 4, 12); G.trs(ring, [cx, cy, cz + sgn * 0.0075]);
  list.push({ geo: ring, mat: matB });
  if (opt.innerRing) { const r2 = G.torus(r * 0.52, 0.0036, 4, 12); G.trs(r2, [cx, cy, cz + sgn * 0.0095]); list.push({ geo: r2, mat: matB }); }
  if (opt.rays) {
    for (let k = 0; k < opt.rays; k++) {
      const a = (k / opt.rays) * Math.PI * 2 + (opt.rayPhase || 0);
      const r0 = r * 1.02, r1 = r * (opt.rayLen || 1.5), L = r1 - r0;
      const ray = G.box(r * 0.20, L * 1.04, 0.006);
      G.trs(ray, [cx + Math.cos(a) * (r0 + L * 0.5), cy + Math.sin(a) * (r0 + L * 0.5), cz + sgn * 0.002], [0, 0, a - Math.PI / 2]);
      list.push({ geo: ray, mat: matB });
    }
  }
  if (opt.cross) {
    const cv = G.box(r * 0.26, r * 1.07, 0.008); G.trs(cv, [cx, cy + r * 0.04, cz + sgn * 0.011]); list.push({ geo: cv, mat: matB });
    const ch = G.box(r * 0.74, r * 0.24, 0.008); G.trs(ch, [cx, cy + r * 0.16, cz + sgn * 0.011]); list.push({ geo: ch, mat: matB });
  }
  const gem = G.sphere(1, 4, 2);
  G.trs(gem, [cx, cy + r * (opt.cross ? 0.05 : 0), cz + sgn * (r * 0.24)], [0, Math.PI / 4, 0], [r * 0.36, r * 0.42, r * 0.2]);
  list.push({ geo: gem, mat: gm });
  return { x: cx, y: cy, z: cz };
}

/* 목 보호 판금(고르제) — 2겹 · 안쪽 라이닝 · 금속 림 · 리벳. */
function gorgetV85(B, list, o) {
  const opt = o || {};
  const { G, V, K, bodyMat, bodyDark, underMat, trimMat, trimHi } = B;
  const kx = K.kx, kz = K.kz, p = opt.p || 2.3, mat = opt.mat || bodyDark, rimMat = opt.rimMat || trimMat;
  // 위: 목을 감싸며 밖으로 펼쳐지는 판 — 흉판 스쿱(목선) 위를 덮는다
  const r1 = [
    { y: 1.458, rx: 0.152 * kx, rz: 0.134 * kz, cz: -0.005, p },
    { y: 1.500, rx: 0.132 * kx, rz: 0.116 * kz, cz: -0.006, p },
    { y: 1.534, rx: 0.112 * kx, rz: 0.099 * kz, cz: -0.007, p: p - 0.05 },
    { y: 1.565, rx: 0.094 * kx, rz: 0.083 * kz, cz: -0.010, p: p - 0.1 },
  ];
  list.push({ geo: G.loftY(r1, 14, { tileU: 3, tileV: 1.2 }), mat });
  const rl = [
    { y: 1.430, rx: 0.104 * kx, rz: 0.096 * kz, cz: -0.008, p: 2.2 },
    { y: 1.500, rx: 0.096 * kx, rz: 0.088 * kz, cz: -0.008, p: 2.2 },
    { y: 1.580, rx: 0.080 * kx, rz: 0.070 * kz, cz: -0.010, p: 2.2 },
  ];
  list.push({ geo: G.loftY(rl, 10, { tileU: 3, tileV: 1 }), mat: underMat });
  // 아래: 흉판·복판 위로 겹쳐 내려오는 고르제 겹판 (out 을 흉판보다 살짝 밖으로)
  const r2 = [
    { y: 1.402, rx: 0.196 * kx, rz: 0.170 * kz, cz: -0.004, p: p + 0.05 },
    { y: 1.436, rx: 0.182 * kx, rz: 0.158 * kz, cz: -0.005, p },
    { y: 1.470, rx: 0.160 * kx, rz: 0.138 * kz, cz: -0.006, p },
  ];
  list.push({ geo: G.loftY(r2, 14, { tileU: 3, tileV: 1 }), mat: opt.mat2 || bodyMat });
  for (const [yy, rx, rz] of [[1.565, 0.099 * kx, 0.088 * kz], [1.402, 0.201 * kx, 0.175 * kz]]) {
    const pts = [];
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; pts.push(V(rx * Math.sin(a), yy, -0.006 + rz * Math.cos(a))); }
    list.push({ geo: G.tube(pts, 0.0056, 18, 4, { closed: true }), mat: rimMat });
  }
  const nR = opt.rivets === undefined ? 8 : opt.rivets;
  for (let i = 0; i < nR; i++) {
    const a = (i / nR) * Math.PI * 2 + 0.3;
    const rg = G.sphere(0.0048, 5, 3); G.trs(rg, [0.183 * kx * Math.sin(a), 1.438, -0.005 + 0.159 * kz * Math.cos(a)], null, [1, 1, 0.7]);
    list.push({ geo: rg, mat: rimMat === trimMat ? trimHi : rimMat });
  }
}

/* 허리 조임 가죽 띠 + 버클 — 벨트(gd2) 위를 감싸는 층. */
function waistCinchV85(B, list, y, o) {
  const opt = o || {};
  const { G, V, tp, bodyDark, trimMat, trimHi } = B;
  const out = opt.out === undefined ? 0.024 : opt.out;
  const bandFn = B.wrap(list, y - 0.018, y + 0.018, out, opt.mat || bodyDark, { nu: 24, nv: 1, th: 0.007, cy: y, tu: 4, tv: 0.4 });
  B.rim(list, bandFn, 0.95, 0.0038, opt.rimMat || trimMat, 22, 1.012);
  B.rim(list, bandFn, 0.05, 0.0038, opt.rimMat || trimMat, 22, 1.012);
  // 황동 버클 (앞 중심)
  const bp = tp(y, 0, out + 0.008);
  const disc = G.cyl(0.026, 0.028, 0.012, 12); G.trs(disc, [0, bp[1], bp[2] + 0.002], [Math.PI / 2, 0, 0]);
  list.push({ geo: disc, mat: opt.buckleMat || trimHi });
  const ring = G.torus(0.017, 0.0042, 4, 12); G.trs(ring, [0, bp[1], bp[2] + 0.010]);
  list.push({ geo: ring, mat: opt.buckleMat || trimHi });
  const pin = G.box(0.004, 0.028, 0.005); G.trs(pin, [0, bp[1], bp[2] + 0.012]);
  list.push({ geo: pin, mat: opt.buckleMat || trimHi });
  return bandFn;
}

/* ── 고딕 다층 판금 흉갑 (bulky / ceremonial 공용) ──────────────────────────── */
function chestGothicPlateV85(B, o) {
  const opt = o || {};
  const { G, main, lower, V, panel, wrap, rim, line, stud, bodyMat, bodyDark, underMat, trimMat, trimHi, accentMat, gemMat, K } = B;
  const kx = K.kx, kz = K.kz;
  // ① 안감(감베종) 360° — 겨드랑이·옆구리 틈이 맨몸으로 보이지 않게
  wrap(main, 1.085, 1.50, () => 0.008, underMat, { nu: 16, nv: 4, th: 0.006, cy: 1.3, tu: 4, tv: 2 });

  // ② 흉판(breastplate) — 중심 능선 + 목선 스쿱 + 금속 림 2단 + 리벳
  const bpTop = (u) => 1.503 - 0.046 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.32), 1.65);
  const bpBot = (u) => 1.345 - 0.055 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.12), 1.25);
  const bpFn = panel(main, 74, bpBot, bpTop, 0.024, (u) => 0.0090 * Math.exp(-Math.pow((u - 0.5) / 0.055, 2)), { nu: 26, nv: 8, th: 0.0085, cy: 1.42, mat: bodyMat });
  rim(main, bpFn, 0.985, 0.0060, trimMat, 20, 1.014);
  rim(main, bpFn, 0.015, 0.0042, opt.accentRim ? trimMat : accentMat, 20, 1.012);
  for (const uu of [0.08, 0.24, 0.40, 0.60, 0.76, 0.92]) stud(main, bpFn(uu, 0.90), 0.0054, trimMat, 1.03);
  for (const s of [-1, 1]) line(main, bpFn, 0.5 + s * 0.05, 0.16, 0.5 + s * 0.30, 0.86, 0.0030, accentMat, 6);

  // ③ 복판(plackart) — 흉판 밑을 덮는 중간 겹판 (out 0.023) + 황동 음각선
  const pkTop = (u) => 1.398 - 0.020 * Math.pow(Math.abs(u - 0.5) * 2, 1.6);
  const pkBot = (u) => 1.275 - 0.048 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.1), 1.2);
  const pkFn = panel(main, 80, pkBot, pkTop, 0.032, (u) => 0.006 * Math.exp(-Math.pow((u - 0.5) / 0.07, 2)), { nu: 24, nv: 5, th: 0.008, cy: 1.34, mat: bodyDark });
  rim(main, pkFn, 0.975, 0.0058, trimMat, 18, 1.014);
  rim(main, pkFn, 0.02, 0.0042, accentMat, 18, 1.012);
  for (const uu of [0.14, 0.36, 0.64, 0.86]) stud(main, pkFn(uu, 0.82), 0.0052, trimMat, 1.03);
  for (const s of [-1, 1]) line(main, pkFn, 0.5 + s * 0.012, 0.84, 0.5 + s * 0.10, 0.16, 0.0028, trimHi, 6);

  // 04 폴드(fauld) 3겹 — DEF-spine002
  const nLame = opt.lames || 3;
  for (let k = 0; k < nLame; k++) {
    const y1 = (opt.lameTop || 1.292) - k * 0.056, y0 = y1 - 0.066;
    const fn = panel(lower, 86, (u) => y0 + 0.020 * Math.pow(Math.abs(u - 0.5) * 2, 1.5), y1, (u, v) => 0.0345 - 0.0015 * k + 0.0030 * Math.sin(Math.PI * v), null, { nu: 20, nv: 3, th: 0.0078, cy: (y0 + y1) / 2, mat: bodyDark, tu: 2.2, tv: 0.8 });
    rim(lower, fn, 0.04, 0.0050, trimMat, 16, 1.014);
    for (const uu of [0.10, 0.32, 0.68, 0.90]) stud(lower, fn(uu, 0.55), 0.0048, trimMat, 1.03);
    if (opt.filigree) { for (const s of [-1, 1]) line(lower, fn, 0.5 + s * 0.06, 0.72, 0.5 + s * 0.24, 0.72, 0.0024, trimHi, 5); }
  }

  // ⑤ 뒷판 + 척추 리지 + 등 메달리온
  const bkTop = (u) => 1.502 - 0.068 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.4), 1.8);
  const bkBot = (u) => 1.245 + 0.015 * Math.pow(Math.abs(u - 0.5) * 2, 1.6);
  const bkFn = panel(main, 78, bkBot, bkTop, 0.024, (u) => 0.009 * Math.exp(-Math.pow((u - 0.5) / 0.05, 2)), { nu: 26, nv: 6, th: 0.0082, cy: 1.38, thOff: 180, mat: bodyMat, tu: 2.4, tv: 1.8 });
  rim(main, bkFn, 0.985, 0.0060, trimMat, 20, 1.014);
  rim(main, bkFn, 0.014, 0.0052, accentMat, 20, 1.012);
  for (const uu of [0.12, 0.34, 0.66, 0.88]) stud(main, bkFn(uu, 0.90), 0.0052, trimMat, 1.03);
  emblemV85(B, main, bkFn, 0.5, 0.55, { r: opt.backEmblemR || 0.040, gem: gemMat, back: true, matA: accentMat, matB: trimMat, rays: opt.filigree ? 8 : 0 });

  // ⑥ 가슴 메달리온
  emblemV85(B, main, bpFn, 0.5, 0.55, { r: opt.emblemR || 0.052, gem: gemMat, matA: accentMat, matB: trimMat, rays: opt.rays || 8, rayLen: opt.rayLen || 1.42, rayPhase: Math.PI / 8, innerRing: !!opt.filigree, cross: !!opt.cross });

  // ⑦ 고르제(목 보호 판금)
  gorgetV85(B, main, { p: opt.gorgetP || 2.3, rivets: 8 });

  // ⑧ 어깨 멜리 가죽 스트랩 + 금 버클
  for (const s of [-1, 1]) {
    const pts = [B.tp(1.492, s * 42, 0.027), B.tp(1.522, s * 22, 0.027), B.tp(1.518, -s * 20, 0.027), B.tp(1.478, -s * 44, 0.027)].map((q) => V(q[0], q[1], q[2]));
    main.push({ geo: G.tube(pts, 0.014, 8, 4), mat: B.accentMat });
    const bq = B.tp(1.470, s * 40, 0.040);
    const bk = G.cyl(0.019, 0.021, 0.011, 8); G.trs(bk, [bq[0], bq[1], bq[2] + 0.004], [Math.PI / 2, 0, s * -0.3]);
    main.push({ geo: bk, mat: trimMat });
  }

  // ⑨ 가슴 장식 필리그리(의전용) — S자 황금 장식선 2쌍 + 루비 스터드
  if (opt.filigree) {
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const t = i / 10;
          const u = 0.5 + s * (0.14 + 0.16 * t + 0.03 * Math.sin(t * Math.PI * 2.2 + k));
          const v = 0.22 + k * 0.30 + t * 0.26;
          const p = bpFn(u, clamp(v, 0.06, 0.94));
          pts.push(V(p[0] * 1.012, p[1], p[2] * 1.012));
        }
        main.push({ geo: G.tube(pts, 0.0028, 8, 4), mat: trimHi });
      }
      stud(main, bpFn(0.5 + s * 0.13, 0.76), 0.0056, gemMat, 1.03);
      stud(main, bpFn(0.5 + s * 0.19, 0.42), 0.0050, gemMat, 1.03);
    }
  }

  // ⑩ 벨트 아래로 늘어나는 짧은 탭(앞·뒤) — spine002
  for (const thOff of [0, 180]) {
    const fn = panel(lower, 22, (u) => 1.05 - 0.20 - 0.02 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.2), 1.5), 1.055, 0.013, null, { nu: 6, nv: 4, th: 0.007, cy: 0.95, thOff, mat: opt.tabardMat || accentMat, tu: 1, tv: 1 });
    rim(lower, fn, 0.02, 0.0042, trimMat, 6, 1.015);
    stud(lower, fn(0.5, 0.12), 0.006, trimMat, 1.03);
  }
}

/* ── ① 여행자 천옷 (slim) — 스쿱 넥라인·세로 주름·플래킷 끈·허리 로프·자락 ── */
function chestSlimV85(B) {
  const { G, main, lower, V, panel, wrap, rim, line, stud, bodyMat, bodyDark, underMat, trimMat, trimHi, accentMat } = B;
  wrap(main, 1.085, 1.495, (u, v, th) => 0.008 + 0.0012 * Math.sin(th * DEG * 7 + 0.8) * (1 - 0.4 * v), underMat, { nu: 20, nv: 5, th: 0.007, cy: 1.3, tu: 5, tv: 2 });
  // 앞 튜닉 판
  const top = (u) => 1.500 - 0.082 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.30), 1.7);
  const bot = (u) => 1.185 - 0.020 * Math.pow(Math.abs(u - 0.5) * 2, 1.4);
  const frontFn = panel(main, 82, bot, top, (u, v) => 0.0235 + 0.0026 * Math.sin((u - 0.5) * Math.PI * 7) * Math.sin(Math.PI * (0.25 + 0.75 * v)), null, { nu: 24, nv: 7, th: 0.0075, cy: 1.34, mat: bodyMat });
  rim(main, frontFn, 0.992, 0.0058, trimMat, 20, 1.012);
  rim(main, frontFn, 0.012, 0.0052, trimMat, 20, 1.012);
  for (const s of [-1, 1]) line(main, frontFn, 0.5 + s * 0.035, 0.36, 0.5 + s * 0.030, 0.97, 0.0036, trimMat, 8);
  for (let k = 0; k < 4; k++) {
    const vv = 0.44 + k * 0.13;
    const a = frontFn(0.47, vv), b = frontFn(0.53, vv + 0.035);
    main.push({ geo: G.tube([V(a[0] * 1.012, a[1], a[2] * 1.012), V(b[0] * 1.012, b[1], b[2] * 1.012)], 0.0030, 6, 5), mat: accentMat });
  }
  // 뒤 튜닉 판
  const btop = (u) => 1.500 - 0.055 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.35), 1.7);
  const bbot = (u) => 1.185 - 0.012 * Math.pow(Math.abs(u - 0.5) * 2, 1.4);
  const backFn = panel(main, 82, bbot, btop, (u, v) => 0.0235 + 0.0026 * Math.sin((u - 0.5) * Math.PI * 6 + 0.5) * Math.sin(Math.PI * (0.25 + 0.75 * v)), null, { nu: 24, nv: 7, th: 0.0075, cy: 1.34, thOff: 180, mat: bodyMat });
  rim(main, backFn, 0.992, 0.0054, trimMat, 20, 1.012);
  rim(main, backFn, 0.012, 0.0050, trimMat, 20, 1.012);
  line(main, backFn, 0.5, 0.04, 0.5, 0.95, 0.0034, trimMat, 8);
  // 스탠딩 칼라 (부드럽게 접힌 옷깃)
  {
    const cf = (u, v) => { const th = (u - 0.5) * 2 * 66; const yTopC = 1.552 - 0.030 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.6), 1.5); const y = lerp(1.492, yTopC, v); const p = B.tp(y, th, 0.030 + 0.003 * v); return p; };
    main.push({ geo: shellGeoV85(16, 4, cf, 0.0075, { center: [0, 1.52, 0], uvFn: (a, b) => [a * 2, b] }), mat: bodyMat });
    const pts = []; for (let i = 0; i <= 14; i++) { const p = cf(i / 14, 0.97); pts.push(V(p[0] * 1.012, p[1], p[2] * 1.012)); }
    main.push({ geo: G.tube(pts, 0.0050, 14, 4), mat: trimMat });
  }
  // 허리 로프 두름 (벨트 위 1.128) + 매듭
  {
    const y = 1.128, outR = 0.024, pts = [];
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 360; const p = B.tp(y + 0.004 * Math.sin(a * DEG * 3), a, outR); pts.push(V(p[0], p[1], p[2])); }
    main.push({ geo: G.tube(pts, 0.0082, 24, 4, { closed: true }), mat: trimMat });
    const kp = B.tp(y, 0, outR + 0.008);
    const knot = G.sphere(0.013, 8, 5); G.trs(knot, [0, kp[1] - 0.002, kp[2]], null, [1.15, 0.9, 0.8]);
    main.push({ geo: knot, mat: trimMat });
    for (const s of [-1, 1]) {
      const e = G.tube([V(s * 0.006, kp[1] - 0.010, kp[2] + 0.002), V(0.010 * s, kp[1] - 0.036, kp[2] + 0.004), V(s * 0.018, kp[1] - 0.060, kp[2] + 0.006)], (t) => lerp(0.006, 0.003, t), 5, 4);
      main.push({ geo: e, mat: trimMat });
    }
  }
  // 앞·뒤 자락 (spine002) — 무릎 위 천 주름 + 물결 밑단
  for (const thOff of [0, 180]) {
    const h = thOff === 0 ? 46 : 76;
    const fn = panel(lower, h, (u) => 0.885 + 0.024 * Math.sin((u - 0.5) * Math.PI * 4 + (thOff ? 1 : 0)), 1.165, (u, v) => 0.014 + 0.008 * Math.pow(1 - v, 1.2) + 0.0020 * Math.sin((u - 0.5) * Math.PI * 8 + (thOff ? 1.3 : 0)) * (1 - 0.5 * v), null, { nu: 22, nv: 4, th: 0.007, cy: 1.0, thOff, mat: bodyMat, tu: 3, tv: 1.2 });
    rim(lower, fn, 0.02, 0.0050, trimMat, 20, 1.008);
    for (const uu of [0.2, 0.5, 0.8]) line(lower, fn, uu, 0.10, uu - (uu - 0.5) * 0.16, 0.86, 0.0028, bodyDark, 6);
  }
}

/* ── ② 가죽 조끼 (fitted) — V넥·가슴판 2쪽 곡면·X자 끈 여밈·복부 띠·조임 벨트·가죽 폴드 스커트 ── */
function chestFittedV85(B) {
  const { G, main, lower, V, panel, wrap, rim, line, stud, bodyMat, bodyDark, underMat, trimMat, trimHi, accentMat } = B;
  wrap(main, 1.085, 1.497, () => 0.008, underMat, { nu: 22, nv: 6, th: 0.007, cy: 1.3, tu: 4, tv: 2 });
  // 앞 가죽 흉판 — V넥 + 양쪽 가슴 곡면(pec ridge)
  const top = (u) => 1.500 - 0.070 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.55), 1.5);
  const bot = (u) => 1.305 - 0.030 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.15), 1.3);
  const frontFn = panel(main, 78, bot, top, 0.024, (u) => 0.0065 * Math.exp(-Math.pow((Math.abs(u - 0.5) - 0.16) / 0.10, 2)), { nu: 24, nv: 7, th: 0.0082, cy: 1.40, mat: bodyMat });
  rim(main, frontFn, 0.99, 0.0056, trimMat, 20, 1.012);
  rim(main, frontFn, 0.015, 0.0050, trimMat, 20, 1.012);
  line(main, frontFn, 0.5, 0.06, 0.5, 0.98, 0.0042, accentMat, 8);
  for (let k = 0; k < 5; k++) {
    const vv = 0.16 + k * 0.17;
    const a = frontFn(0.472, vv), b = frontFn(0.528, vv + 0.075);
    const c = frontFn(0.528, vv), d = frontFn(0.472, vv + 0.075);
    for (const [p0, p1] of [[a, b], [c, d]]) main.push({ geo: G.tube([V(p0[0] * 1.012, p0[1], p0[2] * 1.012), V(p1[0] * 1.012, p1[1], p1[2] * 1.012)], 0.0032, 4, 4), mat: trimHi });
    stud(main, frontFn(0.462, vv), 0.0034, trimHi, 1.016); stud(main, frontFn(0.538, vv), 0.0034, trimHi, 1.016);
  }
  for (const s of [-1, 1]) {
    line(main, frontFn, 0.5 + s * 0.15, 0.68, 0.5 + s * 0.32, 0.95, 0.0048, trimMat, 6);
    stud(main, frontFn(0.5 + s * 0.32, 0.93), 0.0052, trimHi, 1.02);
  }
  // 복부 가죽 띠 (plackart)
  const pkTop = (u) => 1.335 - 0.016 * Math.pow(Math.abs(u - 0.5) * 2, 1.5);
  const pkBot = (u) => 1.205 - 0.026 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.1), 1.2);
  const pkFn = panel(main, 80, pkBot, pkTop, 0.032, (u) => 0.0045 * Math.exp(-Math.pow((u - 0.5) / 0.08, 2)), { nu: 22, nv: 4, th: 0.008, cy: 1.27, mat: bodyDark });
  rim(main, pkFn, 0.975, 0.0054, trimMat, 16, 1.014);
  rim(main, pkFn, 0.025, 0.0048, trimMat, 16, 1.014);
  for (const uu of [0.12, 0.34, 0.66, 0.88]) stud(main, pkFn(uu, 0.78), 0.0050, trimHi, 1.026);
  // 뒷판
  const btop = (u) => 1.500 - 0.058 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.35), 1.7);
  const bbot = (u) => 1.205 + 0.014 * Math.pow(Math.abs(u - 0.5) * 2, 1.5);
  const backFn = panel(main, 78, bbot, btop, 0.024, (u) => 0.0065 * Math.exp(-Math.pow((u - 0.5) / 0.06, 2)), { nu: 24, nv: 6, th: 0.0082, cy: 1.36, thOff: 180, mat: bodyMat });
  rim(main, backFn, 0.99, 0.0054, trimMat, 20, 1.012);
  rim(main, backFn, 0.015, 0.0048, trimMat, 20, 1.012);
  line(main, backFn, 0.5, 0.04, 0.5, 0.95, 0.0040, accentMat, 8);
  for (const uu of [0.16, 0.38, 0.62, 0.84]) stud(main, backFn(uu, 0.88), 0.0048, trimHi, 1.02);
  // 어깨 가죽 스트랩 + 버클
  for (const s of [-1, 1]) {
    const pts = [B.tp(1.492, s * 42, 0.027), B.tp(1.522, s * 22, 0.027), B.tp(1.518, -s * 20, 0.027), B.tp(1.474, -s * 44, 0.027)].map((q) => V(q[0], q[1], q[2]));
    main.push({ geo: G.tube(pts, 0.0135, 10, 5), mat: trimMat });
    const bq = B.tp(1.468, s * 40, 0.040);
    const bk = G.cyl(0.017, 0.019, 0.010, 10); G.trs(bk, [bq[0], bq[1], bq[2] + 0.004], [Math.PI / 2, 0, s * -0.3]);
    main.push({ geo: bk, mat: trimHi });
  }
  // 허리 조임 가죽 띠 + 황동 버클 (벨트 위 1.13)
  waistCinchV85(B, main, 1.132, { out: 0.031, mat: bodyDark, rimMat: trimMat, buckleMat: trimHi });
  // 가죽 폴드 스커트 (spine002) — 8줄 세로 스트립 + 밑단 스터드
  const skirtFn = wrap(lower, (th) => 0.945 + 0.025 * Math.abs(Math.sin(th * DEG * 3)) + 0.020 * Math.max(0, Math.cos(th * DEG)), 1.135, (u, v, th) => 0.014 + 0.008 * Math.pow(1 - v, 1.2), bodyDark, { nu: 24, nv: 4, th: 0.0075, cy: 1.03, tu: 5, tv: 1.2 });
  rim(lower, skirtFn, 0.02, 0.0048, trimMat, 22, 1.006);
  for (let k = 0; k < 8; k++) {
    const u = (k + 0.5) / 8;
    line(lower, skirtFn, u, 0.06, u, 0.92, 0.0048, trimMat, 5);
    stud(lower, skirtFn(u === 0.5 ? 0.5 : u, 0.16), 0.0052, trimHi, 1.02);
  }
}

/* ── ③ 사슬 갑옷 (layered) — 사슬 언더 셸·상단 사슬 가슴판·겹침 라메 3겹·사슬 스커트 ── */
function chestLayeredV85(B) {
  const { G, main, lower, V, panel, wrap, rim, line, stud, bodyMat, bodyDark, underMat, trimMat, trimHi, gemMat } = B;
  wrap(main, 1.085, 1.50, (u, v, th) => 0.008 + 0.0015 * Math.sin(th * DEG * 9 + v * 5), underMat, { nu: 20, nv: 5, th: 0.006, cy: 1.3, tu: 5, tv: 3 });
  // 상단 사슬 가슴판(bib)
  const bibTop = (u) => 1.505 - 0.085 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.28), 1.6);
  const bibBot = (u) => 1.335 - 0.028 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.2), 1.4);
  const bibFn = panel(main, 78, bibBot, bibTop, 0.023, (u) => 0.0065 * Math.exp(-Math.pow((u - 0.5) / 0.10, 2)), { nu: 24, nv: 7, th: 0.008, cy: 1.42, mat: bodyMat });
  rim(main, bibFn, 0.99, 0.0058, trimHi, 20, 1.014);
  rim(main, bibFn, 0.012, 0.0048, trimMat, 20, 1.012);
  for (const uu of [0.10, 0.30, 0.50, 0.70, 0.90]) stud(main, bibFn(uu, 0.88), 0.0052, trimHi, 1.028);
  line(main, bibFn, 0.03, 0.42, 0.97, 0.42, 0.0030, trimMat, 12);
  line(main, bibFn, 0.08, 0.70, 0.92, 0.70, 0.0026, trimMat, 10);
  // 복판 라메 (spine003)
  const l0Top = (u) => 1.372 - 0.018 * Math.pow(Math.abs(u - 0.5) * 2, 1.5);
  const l0Bot = (u) => 1.268 - 0.030 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.1), 1.2);
  const l0Fn = panel(main, 82, l0Bot, l0Top, 0.031, (u) => 0.0055 * Math.exp(-Math.pow((u - 0.5) / 0.07, 2)), { nu: 22, nv: 4, th: 0.0075, cy: 1.32, mat: bodyDark, tu: 2.4, tv: 1.0 });
  rim(main, l0Fn, 0.04, 0.0052, trimHi, 18, 1.014);
  rim(main, l0Fn, 0.97, 0.0042, trimMat, 18, 1.012);
  for (const uu of [0.14, 0.38, 0.62, 0.86]) stud(main, l0Fn(uu, 0.72), 0.0048, trimHi, 1.026);
  // 폴드 라메 2겹 (spine002)
  for (let k = 0; k < 2; k++) {
    const yt = 1.298 - k * 0.060;
    const fn = panel(lower, 86, (u) => yt - 0.080 + 0.016 * Math.pow(Math.abs(u - 0.5) * 2, 1.5), yt, 0.0335 + 0.0015 * k, (u) => 0.005 * Math.exp(-Math.pow((u - 0.5) / 0.07, 2)), { nu: 20, nv: 3, th: 0.0075, cy: yt - 0.04, mat: k ? bodyMat : bodyDark, tu: 2.4, tv: 0.8 });
    rim(lower, fn, 0.04, 0.0050, trimHi, 16, 1.014);
    for (const uu of [0.12, 0.36, 0.64, 0.88]) stud(lower, fn(uu, 0.66), 0.0046, trimHi, 1.026);
  }
  // 사슬 스커트 — 톱니 밑단 + 사슬 결 띠 2줄
  const skirtFn = wrap(lower, (th) => 0.915 + 0.028 * Math.abs(Math.sin(th * DEG * 3.5)), (th) => 1.13 - 0.01 * Math.pow(Math.abs(Math.cos(th * DEG)), 1.5), (u, v, th) => 0.014 + 0.008 * Math.pow(1 - v, 1.2) + 0.0018 * Math.sin(th * DEG * 12), bodyMat, { nu: 24, nv: 4, th: 0.007, cy: 1.02, tu: 6, tv: 2 });
  rim(lower, skirtFn, 0.02, 0.0048, trimMat, 22, 1.006);
  rim(lower, skirtFn, 0.36, 0.0030, trimMat, 20, 1.008);
  rim(lower, skirtFn, 0.68, 0.0030, trimMat, 20, 1.008);
  // 등판 + 등 메달리온
  const bkTop = (u) => 1.502 - 0.070 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.4), 1.8);
  const bkBot = (u) => 1.245 + 0.018 * Math.pow(Math.abs(u - 0.5) * 2, 1.6);
  const bkFn = panel(main, 78, bkBot, bkTop, 0.023, (u) => 0.008 * Math.exp(-Math.pow((u - 0.5) / 0.055, 2)), { nu: 24, nv: 6, th: 0.008, cy: 1.38, thOff: 180, mat: bodyMat, tu: 2.6, tv: 1.6 });
  rim(main, bkFn, 0.99, 0.0054, trimHi, 20, 1.014);
  for (const uu of [0.12, 0.34, 0.66, 0.88]) stud(main, bkFn(uu, 0.88), 0.0050, trimHi, 1.028);
  emblemV85(B, main, bkFn, 0.5, 0.55, { r: 0.036, gem: gemMat, back: true, matA: B.accentMat, matB: trimMat });
  emblemV85(B, main, bibFn, 0.5, 0.50, { r: 0.036, gem: gemMat, matA: B.accentMat, matB: trimMat });
  // 사슬 목깃 + 맨살 방지 라이닝
  gorgetV85(B, main, { p: 2.35, rivets: 6, mat: bodyDark, mat2: bodyMat });
}

/* ── ④ 아르덴 판금 (bulky) — 고딕 다층 곡면 흉갑 ── */
function chestBulkyV85(B) {
  chestGothicPlateV85(B, { lames: 3, emblemR: 0.052, rays: 8, rayLen: 1.42, cross: false, filigree: false, tabardMat: B.accentMat });
}

/* ── ⑤ 룬 경갑 (angular) — 각진 셰브런 판 + 룬 발광선 + 다이아 룬석 ── */
function chestAngularV85(B) {
  const { G, main, lower, V, panel, wrap, rim, line, stud, bodyMat, bodyDark, underMat, trimMat, trimHi, accentMat, gemMat } = B;
  wrap(main, 1.085, 1.50, () => 0.008, underMat, { nu: 16, nv: 4, th: 0.006, cy: 1.3, tu: 4, tv: 2 });
  // 각진 흉판 — 아래가 V(셰브런)
  const bpTop = (u) => 1.505 - 0.070 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.35), 1.35);
  const bpBot = (u) => 1.300 + 0.058 * Math.abs(u - 0.5) * 2;
  const bpFn = panel(main, 76, bpBot, bpTop, 0.024, (u) => 0.0075 * Math.exp(-Math.pow((u - 0.5) / 0.065, 2)), { nu: 22, nv: 7, th: 0.0085, cy: 1.4, mat: bodyMat });
  rim(main, bpFn, 0.985, 0.0056, trimMat, 18, 1.014);
  rim(main, bpFn, 0.015, 0.0050, trimMat, 18, 1.014);
  for (const uu of [0.10, 0.30, 0.50, 0.70, 0.90]) stud(main, bpFn(uu, 0.90), 0.0050, trimMat, 1.03);
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; const p = bpFn(0.5 + s * (0.045 + t * 0.30), 0.20 + t * 0.66); pts.push(V(p[0] * 1.014, p[1], p[2] * 1.014)); }
    main.push({ geo: G.tube(pts, 0.0034, 12, 4), mat: accentMat });
    for (const tv of [0.35, 0.66]) {
      const p = bpFn(0.5 + s * (0.045 + tv * 0.30), 0.20 + tv * 0.66);
      const d = G.sphere(1, 4, 2); G.trs(d, [p[0] * 1.02, p[1], p[2] * 1.02], [0, 0, Math.PI / 4], [0.009, 0.015, 0.003]);
      main.push({ geo: d, mat: accentMat });
    }
  }
  {
    const p = bpFn(0.5, 0.64);
    const ring = G.torus(0.030, 0.0052, 4, 14); G.trs(ring, [p[0], p[1], p[2] * 1.014 + 0.006]);
    main.push({ geo: ring, mat: trimMat });
    const g = G.sphere(1, 4, 2); G.trs(g, [p[0], p[1], p[2] * 1.014 + 0.012], [0, 0, Math.PI / 4], [0.022, 0.032, 0.012]);
    main.push({ geo: g, mat: gemMat });
  }
  // 복판 (V 셰브런) + 룬선
  const pkTop = (u) => 1.365 - 0.018 * Math.pow(Math.abs(u - 0.5) * 2, 1.1);
  const pkBot = (u) => 1.262 + 0.020 * Math.abs(u - 0.5) * 2;
  const pkFn = panel(main, 80, pkBot, pkTop, 0.031, (u) => 0.005 * Math.exp(-Math.pow((u - 0.5) / 0.07, 2)), { nu: 20, nv: 4, th: 0.008, cy: 1.32, mat: bodyDark });
  rim(main, pkFn, 0.97, 0.0052, trimMat, 16, 1.014);
  rim(main, pkFn, 0.03, 0.0046, trimMat, 16, 1.014);
  for (const uu of [0.16, 0.40, 0.60, 0.84]) stud(main, pkFn(uu, 0.76), 0.0048, trimMat, 1.03);
  for (const s of [-1, 1]) line(main, pkFn, 0.5 + s * 0.08, 0.80, 0.5, 0.18, 0.0028, accentMat, 6);
  // 폴드 라메 2겹 (V 셰브런)
  for (let k = 0; k < 2; k++) {
    const yt = 1.262 - k * 0.062;
    const fn = panel(lower, 84, (u) => yt - 0.085 + 0.022 * Math.abs(u - 0.5) * 2, yt, 0.0325 + 0.0015 * k, null, { nu: 18, nv: 3, th: 0.0078, cy: yt - 0.045, mat: k ? bodyMat : bodyDark, tu: 2, tv: 0.8 });
    rim(lower, fn, 0.05, 0.0048, trimMat, 14, 1.014);
    for (const s of [-1, 1]) line(lower, fn, 0.5 + s * 0.10, 0.78, 0.5, 0.22, 0.0026, accentMat, 5);
    stud(lower, fn(0.5, 0.86), 0.0046, trimMat, 1.03);
  }
  // 각진 등판 + 척추 룬선
  const bkTop = (u) => 1.502 - 0.062 * Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2 * 1.4), 1.6);
  const bkBot = (u) => 1.245 + 0.020 * Math.abs(u - 0.5) * 2;
  const bkFn = panel(main, 78, bkBot, bkTop, 0.024, (u) => 0.008 * Math.exp(-Math.pow((u - 0.5) / 0.055, 2)), { nu: 22, nv: 6, th: 0.0082, cy: 1.38, thOff: 180, mat: bodyMat });
  rim(main, bkFn, 0.985, 0.0054, trimMat, 18, 1.014);
  rim(main, bkFn, 0.015, 0.0050, trimMat, 18, 1.014);
  line(main, bkFn, 0.5, 0.10, 0.5, 0.88, 0.0032, accentMat, 10);
  for (const uu of [0.12, 0.36, 0.64, 0.88]) stud(main, bkFn(uu, 0.90), 0.0048, trimMat, 1.03);
  // 각진 목깃
  gorgetV85(B, main, { p: 2.9, rivets: 6, rimMat: trimMat });
  // 앞·뒤 각진 탭 (spine002)
  for (const thOff of [0, 180]) {
    const fn = panel(lower, 20, (u) => 0.875 + 0.085 * Math.abs(u - 0.5) * 2, 1.05, 0.013, null, { nu: 6, nv: 4, th: 0.0072, cy: 0.95, thOff, mat: bodyDark, tu: 1, tv: 1 });
    rim(lower, fn, 0.03, 0.0042, trimMat, 8, 1.015);
    line(lower, fn, 0.5, 0.12, 0.5, 0.9, 0.0026, accentMat, 5);
  }
}

/* ── ⑥ 성소 황금 흉갑 (ceremonial) — 황금 다층 판금 + 태양 메달리온 + 필리그리 + 루비 ── */
function chestCeremonialV85(B) {
  chestGothicPlateV85(B, { lames: 3, emblemR: 0.060, rays: 12, rayLen: 1.55, cross: false, filigree: true, accentRim: true, backEmblemR: 0.046, gorgetP: 2.4, tabardMat: getMat(B.THREE, B.kit, 'v85_ivory_cloth', { color: 0xcfc3a4, metalness: 0.0, roughness: 0.9, envMapIntensity: 0.3 }) });
}

function buildArmorChestV83(ctx, armorId) {
  _V85_THREE = ctx.THREE;
  const { THREE, kit } = ctx;
  const lod = resolveGearLodV85(ctx);
  const G = gearGeomLodV85(ctx.G, lod);
  const def = ARMOR_BY_ID.get(armorId);
  if (!def) throw new Error('buildArmorChestV83: unknown armor ' + armorId);
  const comp = def.components[0];
  const B = armorKitV85(THREE, G, kit, def, comp, lod);
  if (comp.silhouette === 'slim') chestSlimV85(B);
  else if (comp.silhouette === 'fitted') chestFittedV85(B);
  else if (comp.silhouette === 'layered') chestLayeredV85(B);
  else if (comp.silhouette === 'bulky') chestBulkyV85(B);
  else if (comp.silhouette === 'angular') chestAngularV85(B);
  else chestCeremonialV85(B);
  const group = packItems(THREE, G, B.main);
  group.name = 'V83_armor_' + armorId;
  const parts = [{ bone: 'DEF-spine003', group }];
  if (B.lower.length) {
    const g2 = packItems(THREE, G, B.lower);
    g2.name = 'V83_armor_skirt_' + armorId;
    parts.push({ bone: 'DEF-spine002', group: g2 });
  }
  return parts;
}

/* ═══════════════════════ 견갑 6종 — 실루엣별 겹침 라메(폴드런) ═══════════════════════ */
function buildArmorShoulderV83(ctx, armorId, side) {
  _V85_THREE = ctx.THREE;
  const { THREE, anchors, kit } = ctx;
  const lod = resolveGearLodV85(ctx);
  const G = gearGeomLodV85(ctx.G, lod);
  const def = ARMOR_BY_ID.get(armorId);
  if (!def) throw new Error('buildArmorShoulderV83: unknown armor ' + armorId);
  const comp = def.components[1];
  const sil = comp.silhouette;
  const M = matsOf(THREE, kit);
  const mk = armorMatsV85(THREE, kit, M, sil, comp);
  const { bodyMat, bodyDark, trimMat, trimHi, accentMat, gemMat } = mk;
  const S = side === 'L' ? anchors.armL.s : anchors.armR.s;
  const topSign = side === 'L' ? 1 : -1;
  const armM = new THREE.Matrix4().makeRotationZ(side === 'L' ? -Math.PI / 2 : Math.PI / 2);
  armM.setPosition(S[0], S[1], S[2]);
  const V = G.V3;
  const items = [];
  const addArm = (geo, mat) => { geo.applyMatrix4(armM); items.push({ geo, mat }); };
  const sc = sil === 'slim' ? 0.86 : sil === 'fitted' ? 0.88 : sil === 'layered' ? 0.94 : sil === 'angular' ? 0.95 : sil === 'bulky' ? 1.0 : 1.06;
  const capR = (sil === 'slim' ? 0.086 : sil === 'fitted' ? 0.090 : sil === 'layered' ? 0.094 : sil === 'angular' ? 0.092 : sil === 'bulky' ? 0.098 : 0.102) * sc;
  const capFn = (a, b) => {
    const az = (a - 0.5) * 2 * (sil === 'angular' ? 106 : 118) * DEG, po = b * (sil === 'angular' ? 72 : 84) * DEG;
    const rr = capR * (1.05 - 0.12 * b);
    return [-topSign * rr * Math.cos(po) * Math.cos(az) * 1.03, -0.020 + rr * Math.sin(po) * 0.95 + 0.015 * Math.cos(po), rr * Math.cos(po) * Math.sin(az) * 1.07];
  };
  const capGeo = (nu, nv, tu, tv) => shellGeoV85(lodSeg(nu, lod, 5), lodSeg(nv, lod, 2), capFn, 0.009, { center: [0, 0.02, 0], uvFn: (a, b) => [a * tu, b * tv] });
  const lame = (o) => {
    const fn = (a, b) => {
      const psi = (a - 0.5) * 2 * o.psi * DEG;
      const y = lerp(o.y0, o.y1, b) + (o.droop === undefined ? 0.014 : o.droop) * (1 - Math.cos(psi));
      const rr = o.r * (0.90 + (o.grow === undefined ? 0.13 : o.grow) * b) + (o.ridge || 0) * Math.cos(psi) * 0.85;
      return [-topSign * rr * Math.cos(psi), y, rr * Math.sin(psi) * 1.04];
    };
    const lnu = lodSeg(o.nu ? Math.min(o.nu, 14) : 14, lod, 5), lnv = lodSeg(o.nv ? Math.min(o.nv, 4) : 4, lod, 2);
    addArm(shellGeoV85(lnu, lnv, fn, o.th || 0.008, { center: [0, (o.y0 + o.y1) / 2, 0], uvFn: (a, b) => [a * 2.2, b * 1.3] }), o.mat || bodyDark);
    if (o.edgeMat) {
      const edge = [], N = lnu;
      for (let i = 0; i <= N; i++) { const p = fn(i / N, 0.97); edge.push(V(p[0] * 1.03, p[1] + 0.001, p[2] * 1.03)); }
      addArm(G.tube(edge, o.edgeR || 0.006, N, 4), o.edgeMat);
    }
    if (o.ridgeMat) {
      const rg = [];
      for (let i = 0; i <= 4; i++) { const p = fn(0.5, i / 4); rg.push(V(p[0] * 1.04, p[1], p[2] * 1.04)); }
      addArm(G.tube(rg, 0.0048, 6, 4), o.ridgeMat);
    }
    if (o.studMat) {
      for (const uu of (o.studs || [0.16, 0.84])) {
        const p = fn(uu, 0.72); const g = G.sphere(0.005, 5, 3); G.trs(g, [p[0] * 1.05, p[1], p[2] * 1.05], null, [1, 1, 0.7]); addArm(g, o.studMat);
      }
    }
    if (o.glowMat) {
      for (const s of [0.22, 0.78]) {
        const gpts = [];
        for (let i = 0; i <= 3; i++) { const p = fn(s, i / 3); gpts.push(V(p[0] * 1.045, p[1], p[2] * 1.045)); }
        addArm(G.tube(gpts, 0.0028, 5, 4), o.glowMat);
      }
    }
    return fn;
  };

  // ── 실루엣별 겹침 라메 구성 ──
  if (sil === 'slim') {
    // 천 어깨 덧댐 — 부드러운 패드 2겹 + 가죽 파이핑
    addArm(capGeo(14, 5, 2.2, 1.2), bodyMat);
    {
      const rimP = []; for (let i = 0; i <= 14; i++) { const p = capFn(i / 14, 0.96); rimP.push(V(p[0] * 1.035, p[1] + 0.002, p[2] * 1.035)); }
      addArm(G.tube(rimP, 0.0056, 16, 4), trimMat);
    }
    lame({ y0: 0.030, y1: 0.104, r: 0.094, psi: 110, ridge: 0.004, mat: bodyDark, edgeMat: trimMat, edgeR: 0.0052, droop: 0.010, nu: 14, nv: 4 });
    lame({ y0: 0.082, y1: 0.150, r: 0.090, psi: 102, ridge: 0.003, mat: bodyMat, edgeMat: trimMat, edgeR: 0.0046, droop: 0.010, nu: 12, nv: 4 });
  } else if (sil === 'fitted') {
    // 가죽 견갑 — 캡 + 겹침 라메 2겹 + 놋쇠 스터드
    addArm(capGeo(14, 5, 2.2, 1.2), bodyMat);
    {
      const rimP = []; for (let i = 0; i <= 14; i++) { const p = capFn(i / 14, 0.96); rimP.push(V(p[0] * 1.035, p[1] + 0.002, p[2] * 1.035)); }
      addArm(G.tube(rimP, 0.0064, 16, 4), trimMat);
      const sg = G.sphere(0.011, 6, 4); G.trs(sg, [capFn(0.5, 0.72)[0] * 1.02, capFn(0.5, 0.72)[1] + 0.004, capFn(0.5, 0.72)[2] * 1.02], null, [1, 0.8, 1]);
      addArm(sg, trimHi);
    }
    lame({ y0: 0.024, y1: 0.104, r: 0.100, psi: 114, ridge: 0.005, mat: bodyDark, edgeMat: trimMat, edgeR: 0.0062, ridgeMat: trimMat, studMat: trimHi, nu: 14, nv: 4 });
    lame({ y0: 0.084, y1: 0.160, r: 0.104, psi: 106, ridge: 0.004, mat: bodyMat, edgeMat: trimMat, edgeR: 0.0056, studMat: trimHi, nu: 14, nv: 4 });
  } else if (sil === 'layered') {
    // 사슬 견갑 — 캡 + 겹침 라메 3겹 + 강철 림·리벳
    addArm(capGeo(14, 5, 2.2, 1.2), bodyDark);
    {
      const rimP = []; for (let i = 0; i <= 14; i++) { const p = capFn(i / 14, 0.96); rimP.push(V(p[0] * 1.035, p[1] + 0.002, p[2] * 1.035)); }
      addArm(G.tube(rimP, 0.0062, 16, 4), trimHi);
    }
    lame({ y0: 0.010, y1: 0.088, r: 0.100, psi: 116, ridge: 0.006, mat: bodyDark, edgeMat: trimHi, edgeR: 0.0058, ridgeMat: trimMat, studMat: trimHi, nu: 14, nv: 4 });
    lame({ y0: 0.066, y1: 0.144, r: 0.106, psi: 110, ridge: 0.006, mat: bodyMat, edgeMat: trimHi, edgeR: 0.0054, ridgeMat: trimMat, studMat: trimHi, nu: 14, nv: 4 });
    lame({ y0: 0.122, y1: 0.196, r: 0.110, psi: 102, ridge: 0.005, mat: bodyDark, edgeMat: trimHi, edgeR: 0.0050, studMat: trimHi, nu: 14, nv: 4 });
  } else if (sil === 'angular') {
    // 룬 경갑 — 각진 판 2겹 + 청록 룬 선 + 다이아 룬석 스파이크
    addArm(capGeo(12, 4, 2.0, 1.2), bodyMat);
    {
      const rimP = []; for (let i = 0; i <= 12; i++) { const p = capFn(i / 12, 0.96); rimP.push(V(p[0] * 1.035, p[1] + 0.002, p[2] * 1.035)); }
      addArm(G.tube(rimP, 0.0058, 14, 4), trimMat);
    }
    lame({ y0: 0.018, y1: 0.104, r: 0.100, psi: 108, ridge: 0.010, mat: bodyDark, edgeMat: trimMat, edgeR: 0.0060, ridgeMat: trimMat, glowMat: accentMat, droop: 0.008, nu: 12, nv: 4 });
    lame({ y0: 0.084, y1: 0.168, r: 0.104, psi: 98, ridge: 0.009, mat: bodyMat, edgeMat: trimMat, edgeR: 0.0054, glowMat: accentMat, droop: 0.008, nu: 12, nv: 4 });
    const spike = G.cyl(0.018, 0.5, 1, 6);
    G.trs(spike, [capFn(0.5, 0.66)[0], capFn(0.5, 0.66)[1] + 0.07, capFn(0.5, 0.66)[2]], [0, 0, topSign * 0.55], [0.042, 0.12, 0.042]);
    addArm(spike, gemMat);
  } else if (sil === 'bulky') {
    // 아르덴 판금 견갑 — 캡 + 겹침 라메 3겹 + 황동 림·능선·리벳 + 낮은 황동 볏
    addArm(capGeo(14, 5, 2.4, 1.3), bodyDark);
    {
      const rimP = []; for (let i = 0; i <= 16; i++) { const p = capFn(i / 16, 0.96); rimP.push(V(p[0] * 1.035, p[1] + 0.002, p[2] * 1.035)); }
      addArm(G.tube(rimP, 0.0068, 18, 4), trimMat);
      const collar = G.torus(0.104 * sc, 0.0075, 4, 14); G.trs(collar, [0, -0.016, 0], [Math.PI / 2, 0, 0]);
      addArm(collar, accentMat);
      // 낮은 능선 볏 (어깨 위 앞→뒤)
      const finP = [];
      for (let i = 0; i <= 5; i++) { const t = i / 5; const p = capFn(0.5, 0.62 + 0.36 * t); finP.push(V(p[0] - topSign * 0.008, p[1] + 0.008, p[2])); }
      addArm(G.tube(finP, (t) => 0.0065 * Math.sin(Math.PI * (0.15 + 0.7 * t)), 8, 4), trimMat);
    }
    lame({ y0: -0.020, y1: 0.060, r: 0.104, psi: 118, ridge: 0.008, mat: bodyDark, edgeMat: trimMat, edgeR: 0.0064, ridgeMat: accentMat, studMat: trimMat, nu: 14, nv: 4 });
    lame({ y0: 0.044, y1: 0.124, r: 0.110, psi: 112, ridge: 0.008, mat: bodyMat, edgeMat: trimMat, edgeR: 0.0060, ridgeMat: accentMat, studMat: trimMat, nu: 14, nv: 4 });
    lame({ y0: 0.108, y1: 0.186, r: 0.114, psi: 104, ridge: 0.007, mat: bodyDark, edgeMat: trimMat, edgeR: 0.0056, studMat: trimMat, nu: 14, nv: 4 });
  } else {
    // 성소 황금 견갑 — 캡 + 겹침 라메 3겹 + 밝은 금테·루비 스터드 + 금빛 날개 크레스트
    addArm(capGeo(14, 5, 2.4, 1.3), bodyMat);
    {
      const rimP = []; for (let i = 0; i <= 16; i++) { const p = capFn(i / 16, 0.96); rimP.push(V(p[0] * 1.035, p[1] + 0.002, p[2] * 1.035)); }
      addArm(G.tube(rimP, 0.0070, 18, 4), trimHi);
      const collar = G.torus(0.108 * sc, 0.0080, 4, 14); G.trs(collar, [0, -0.016, 0], [Math.PI / 2, 0, 0]);
      addArm(collar, trimMat);
      // 금빛 날개 크레스트 — 날개 깃 3장 (뒤쪽으로 꺾임)
      for (let k = 0; k < 3; k++) {
        const b0 = V(-topSign * 0.085 * sc, 0.060 + k * 0.020, 0.040 + k * 0.020);
        const tip = V(-topSign * (0.132 + k * 0.012) * sc, 0.028 + k * 0.012, 0.126 + k * 0.026);
        const mid = b0.clone().lerp(tip, 0.5).add(V(-topSign * 0.024, 0.014, 0));
        addArm(G.tube([b0, mid, tip], (t) => lerp(0.014, 0.002, t), 6, 4), k % 2 ? trimMat : trimHi);
      }
      const gem = G.sphere(0.011, 6, 4); G.trs(gem, [capFn(0.5, 0.74)[0] * 1.02, capFn(0.5, 0.74)[1] + 0.003, capFn(0.5, 0.74)[2] * 1.02], null, [1, 0.75, 1]);
      addArm(gem, gemMat);
    }
    lame({ y0: -0.024, y1: 0.058, r: 0.106, psi: 120, ridge: 0.009, mat: bodyMat, edgeMat: trimHi, edgeR: 0.0068, ridgeMat: trimMat, studMat: gemMat, studs: [0.14, 0.86], nu: 14, nv: 4 });
    lame({ y0: 0.042, y1: 0.124, r: 0.113, psi: 114, ridge: 0.009, mat: bodyDark, edgeMat: trimHi, edgeR: 0.0062, ridgeMat: trimMat, studMat: gemMat, studs: [0.18, 0.82], nu: 14, nv: 4 });
    lame({ y0: 0.108, y1: 0.190, r: 0.117, psi: 104, ridge: 0.008, mat: bodyMat, edgeMat: trimHi, edgeR: 0.0058, studMat: trimMat, nu: 14, nv: 4 });
  }
  const group = packItems(THREE, G, items);
  group.name = 'V83_shoulder' + side + '_' + armorId;
  return [{ bone: side === 'L' ? 'DEF-upper_armL' : 'DEF-upper_armR', group }];
}

/* ═══════════════════════ 방패 6종 (QQQ3 shield_shapes_v49) ═══════════════════════ */
const SHIELD_BY_ID = new Map(SHIELD_SHAPES.map((s) => [s.id, s]));

function shieldHalfW(shape, w) {
  const hw = w / 2;
  if (shape === 'round' || shape === 'buckler' || shape === 'spiked_round') {
    return (v) => hw * Math.sqrt(Math.max(0, 1 - Math.pow(2 * clamp(v, 0.01, 0.99) - 1, 2)));
  }
  if (shape === 'tower') {
    return (v) => {
      let f = 1;
      if (v < 0.12) f = lerp(0.84, 1, v / 0.12);
      if (v > 0.86) f = Math.sqrt(Math.max(0.02, 1 - Math.pow((v - 0.86) / 0.14, 2)));
      return hw * f * 0.94;
    };
  }
  if (shape === 'kite') {
    const prof = [[0, 0.02], [0.05, 0.32], [0.16, 0.66], [0.34, 0.88], [0.58, 0.99], [0.78, 1.0], [0.92, 0.97], [1.0, 0.9]];
    return (v) => hw * G_curve1(prof, v);
  }
  // aegis
  const prof = [[0, 0.02], [0.05, 0.36], [0.16, 0.72], [0.36, 0.92], [0.62, 1.0], [0.82, 0.99], [0.94, 0.94], [1.0, 0.88]];
  return (v) => hw * G_curve1(prof, v);
}
function G_curve1(pts, x) {
  const n = pts.length;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0; while (i < n - 2 && x > pts[i + 1][0]) i++;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
  const t = (x - p1[0]) / (p2[0] - p1[0]);
  const m1 = (p2[1] - p0[1]) / Math.max(1e-6, p2[0] - p0[0]) * (p2[0] - p1[0]);
  const m2 = (p3[1] - p1[1]) / Math.max(1e-6, p3[0] - p1[0]) * (p2[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}

/** ?v=91 방패 배치 프레임 — 전완 축 ax · 정규직교 외측 법선 u(ax⊥u) · v=ax×u · 장갑별 fit. 테스트가 같은 프레임을 쓴다. */
export function shieldFitFrameV91(THREE, anchors, gloveId) {
  const gfit = shieldGloveFitV91(gloveId);
  const L = anchors.armL;
  const ax = new THREE.Vector3(L.w[0] - L.e[0], L.w[1] - L.e[1], L.w[2] - L.e[2]);
  const armLen = ax.length() || 1; ax.normalize();
  const roll = SHIELD_FIT_V91.rollRad;
  const uRaw = new THREE.Vector3(0, Math.cos(roll), Math.sin(roll));
  const uDir = uRaw.clone().addScaledVector(ax, -uRaw.dot(ax)).normalize();   // ax 에 정규직교(투영 제거)
  const vDir = new THREE.Vector3().crossVectors(ax, uDir).normalize();         // ax × u
  return { gfit, E: new THREE.Vector3(L.e[0], L.e[1], L.e[2]), ax, armLen, tRef: armLen * 0.5, uDir, vDir, roll };
}

function buildShieldV83(ctx, shieldId) {
  const { THREE, G, anchors, kit } = ctx;
  const M = matsOf(THREE, kit);
  const def = SHIELD_BY_ID.get(shieldId);
  if (!def) throw new Error('buildShieldV83: unknown shield ' + shieldId);
  const V = G.V3;
  const w = def.widthM, h = def.heightM, t = def.thicknessM, c = def.curvature;
  const halfW = shieldHalfW(def.shape, w);
  const yBot = -h * 0.42, yTop = h * 0.58;
  const midY = (yBot + yTop) / 2;
  // ?v=89 피팅 보정 — 곡률 깊이. 프리셋 curvature(0.05~0.14)는 폭 대비 비율(가로 볼록)이다.
  //  기존 c*10*0.32 는 지름 0.62m 원형 방패를 깊이 0.3m 갑(돔)으로 부풀려, 뒤판 스트랩은 팔에 있지만
  //  방패 몸체가 팔 앞으로 0.2~0.3m 떠 보였다(실플레이 QA "방패 부유"). 깊이를 폭의 ~7% 이내로 눕힌다.
  const depthW = Math.min(SHIELD_FIT_V91.depthWCap, c * w * 0.85);   // 가로 볼록(가운데가 가장 바깥)
  const depthH = Math.min(SHIELD_FIT_V91.depthHCap, c * h * 0.22);   // 세로 볼록(미세)
  // ?v=91 장갑 두께별 fit — 전완 축·길이·장갑 파라미터를 지오메트리 생성 전에 잡는다(세로 컵 워프에 필요)
  const frame = shieldFitFrameV91(THREE, anchors, ctx.gloveId);
  const { gfit, ax, tRef } = frame;
  const L = anchors.armL;
  const surfZ = (x, v) => {
    const nx = clamp(Math.abs(x) / Math.max(1e-6, halfW(v)), 0, 1);
    return depthW * (1 - Math.pow(nx, 1.7)) + depthH * Math.sin(v * Math.PI) - 0.02;
  };
  const surf = (u, v, off) => {
    const vv = clamp(v, 0.01, 0.99);
    const x = (u - 0.5) * 2 * halfW(vv);
    return [x, lerp(yBot, yTop, vv), surfZ(x, vv) + (off || 0)];
  };
  const bodyMat = shieldMat(THREE, kit, def.primaryMaterial);
  const rimMat = shieldMat(THREE, kit, def.rimMaterial);
  const accentMat = def.emblem === 'rune_circle' ? M.runeStone : (def.emblem === 'aegis_sun' || def.emblem === 'sanctuary_cross' ? M.gold : M.brass);
  const gemMat = def.emblem === 'rune_circle' ? M.runeStone : (def.emblem === 'aegis_sun' ? M.gemRuby : M.gemSapphire);
  const items = [];
  const add = (geo, mat) => items.push({ geo, mat });

  // 본체 셸
  add(G.shellGeo(30, 18, (u, v) => surf(u, v, 0), Math.max(0.016, t * 0.55), { center: [0, midY, -0.08], uvFn: (a, b) => [a * 2, b * 2] }), bodyMat);
  // 안쪽 패드(가죽)
  add(G.shellGeo(18, 12, (u, v) => { const p = surf(0.5 + (u - 0.5) * 0.72, 0.12 + v * 0.76, 0); return [p[0], p[1], p[2] - t * 0.5 - 0.004]; }, 0.008, { center: [0, midY, -0.08], flipNormal: true }), M.leatherDark);

  // 외곽 테두리
  const outline = [];
  const N = 26;
  const sample = (u, v) => { const p = surf(u, v, 0.002); return V(p[0], p[1], p[2]); };
  for (let i = 0; i <= N; i++) outline.push(sample(0.5 - 0.5 * Math.cos((i / N) * Math.PI / 2), 0.01));
  for (let i = 0; i <= N; i++) outline.push(sample(0.02, lerp(0.02, 0.98, i / N)));
  for (let i = 0; i <= N; i++) outline.push(sample(lerp(0.02, 0.98, i / N), 0.98));
  for (let i = 0; i <= N; i++) outline.push(sample(0.98, lerp(0.98, 0.02, i / N)));
  for (let i = 0; i <= N; i++) outline.push(sample(0.5 + 0.5 * Math.cos((i / N) * Math.PI / 2), 0.01));
  add(G.tube(outline, def.shape === 'tower' || def.shape === 'aegis' ? 0.013 : 0.011, 140, 8, { closed: true }), rimMat);

  // 리벳
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const u = 0.5 + 0.4 * Math.cos(a), v = 0.5 + 0.4 * Math.sin(a);
    const p = surf(u, v, 0.006);
    const rg = G.sphere(0.0072, 8, 6); G.trs(rg, p, null, [1, 1, 0.62]);
    add(rg, rimMat);
  }

  // 중앙 면(문양 필드)
  const faceMat = def.emblem === 'aegis_sun' ? M.goldDark : (def.shape === 'tower' ? M.steelDark : (def.shape === 'round' ? M.oak : M.steelDark));
  add(G.shellGeo(20, 12, (u, v) => surf(0.5 + (u - 0.5) * 0.8, 0.06 + v * 0.88, 0.005), 0.005, { center: [0, midY, -0.08] }), faceMat);

  // 엠블럼
  const es = clamp(def.emblemScale, 0.15, 0.85);
  const ex = 0, ey = lerp(yBot, yTop, 0.56), ez = surfZ(0, 0.56) + 0.014;
  const er = es * (w / 2);
  if (def.emblem === 'iron_boss' || def.emblem === 'central_boss') {
    const disc = G.cyl(er, er * 1.06, 0.018, 22); G.trs(disc, [ex, ey, ez], [Math.PI / 2, 0, 0]); add(disc, rimMat);
    const dome = G.sphere(0.72, 16, 10); G.trs(dome, [ex, ey, ez + 0.008], null, [er, er, er * 0.55]); add(dome, def.emblem === 'central_boss' ? rimMat : M.iron);
    const ring = G.torus(er * 0.86, 0.008, 6, 22); G.trs(ring, [ex, ey, ez + 0.012]); add(ring, rimMat);
  } else if (def.emblem === 'tower_crest') {
    const b1 = G.box(er * 0.55, er * 1.35, 0.012); G.trs(b1, [ex, ey, ez]); add(b1, rimMat);
    for (const dx of [-0.36, 0, 0.36]) { const b2 = G.box(er * 0.24, er * 0.34, 0.012); G.trs(b2, [ex + dx * er, ey + er * 0.78, ez]); add(b2, rimMat); }
    const base = G.box(er * 1.2, er * 0.16, 0.014); G.trs(base, [ex, ey - er * 0.58, ez]); add(base, rimMat);
  } else if (def.emblem === 'sanctuary_cross') {
    const v1 = G.box(er * 0.26, er * 1.5, 0.012); G.trs(v1, [ex, ey, ez]); add(v1, accentMat);
    const h1 = G.box(er * 1.1, er * 0.26, 0.012); G.trs(h1, [ex, ey + er * 0.28, ez]); add(h1, accentMat);
    const gem = G.sphere(1, 4, 2); G.trs(gem, [ex, ey + er * 0.28, ez + 0.012], [0, 0, Math.PI / 4], [er * 0.24, er * 0.24, er * 0.12]); add(gem, gemMat);
  } else if (def.emblem === 'rune_circle') {
    const r1 = G.torus(er * 0.72, 0.009, 6, 24); G.trs(r1, [ex, ey, ez]); add(r1, runeGlowOf(kit, THREE));
    const r2 = G.torus(er * 0.42, 0.007, 6, 20); G.trs(r2, [ex, ey, ez]); add(r2, runeGlowOf(kit, THREE));
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      const bar = G.box(er * 0.16, er * 0.5, 0.008); G.trs(bar, [ex + Math.cos(a) * er * 0.3, ey + Math.sin(a) * er * 0.3, ez], [0, 0, a + Math.PI / 2]); add(bar, M.runeStone);
    }
  } else {
    // aegis_sun
    const disc = G.cyl(er * 0.5, er * 0.56, 0.016, 22); G.trs(disc, [ex, ey, ez], [Math.PI / 2, 0, 0]); add(disc, accentMat);
    const gem = G.sphere(1, 4, 2); G.trs(gem, [ex, ey, ez + 0.012], [0, 0, Math.PI / 4], [er * 0.3, er * 0.3, er * 0.14]); add(gem, gemMat);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const ray = G.box(er * 0.34, er * 0.1, 0.01); G.trs(ray, [ex + Math.cos(a) * er * 0.86, ey + Math.sin(a) * er * 0.86, ez], [0, 0, a]); add(ray, accentMat);
    }
    const ring = G.torus(er * 0.66, 0.008, 6, 24); G.trs(ring, [ex, ey, ez + 0.004]); add(ring, accentMat);
  }

  // 가시(가시 룬 방패)
  if ((def.spikeCount || 0) > 0) {
    for (let k = 0; k < def.spikeCount; k++) {
      const a = (k / def.spikeCount) * Math.PI * 2;
      const rx = (w / 2) * 0.92, ry = (h / 2) * 0.92;
      const sx0 = Math.cos(a) * rx, sy0 = midY + Math.sin(a) * ry;
      // ?v=91: 가시를 곡면 판 표면에 실제로 붙인다 — v89 의 고정 z=−0.01 은 가장자리 곡률 때문에 판 뒤로 4~5cm 떠
      //  견갑(sanctuary_gold)과 0.003m, 손과 0.004m 까지 접근했다. 표면 높이 surfZ(x,v) 에 중심을 두면 판 두께(t) 안에 머문다.
      const vv = clamp((sy0 - yBot) / (yTop - yBot), 0.01, 0.99);
      const sz = surfZ(clamp(sx0, -halfW(vv), halfW(vv)), vv);
      const sp = G.cyl(0.008, 0.5, 1, 8);
      G.trs(sp, [sx0, sy0, sz], [0, 0, a - Math.PI / 2], [0.042, 0.12, 0.042]);
      add(sp, rimMat);
    }
  }

  // 뒤쪽 — 팔 스트랩 2개 + 손잡이 (?v=91: 내면 곡률을 따라가는 얇은 띠·곡선 막대 — 안쪽으로 튀어나오지 않는다)
  //  v89 의 직선 상자(로컬 z 고정)는 곡면 보드의 가운데에서 5~7cm, 손잡이 관은 전완 축까지 파고들었다.
  //  이제 둘 다 surf() 안쪽 면을 그대로 따라가며 패드 안쪽으로 strapIn / handleIn+handleR 만큼만 나온다.
  const PADBACK = t * 0.5 + SHIELD_FIT_V91.padBackT;
  for (const v0 of [0.38, 0.62]) {
    const strapFn = (u, vv) => {
      const v2 = v0 + (vv - 0.5) * 0.055;
      const p = surf(0.5 + (u - 0.5) * 0.62, v2, 0);
      return [p[0], p[1], p[2] - PADBACK - SHIELD_FIT_V91.strapIn * 0.5];
    };
    add(G.shellGeo(16, 2, strapFn, SHIELD_FIT_V91.strapIn, { center: [0, midY, -0.30], uvFn: (a, b) => [a * 3, b] }), M.leatherDark);
  }
  {
    const hp = [];
    for (let i = 0; i <= 10; i++) {
      const u = 0.40 + (i / 10) * 0.20;
      const p = surf(u, 0.56, 0);
      hp.push(V(p[0], p[1], p[2] - PADBACK - SHIELD_FIT_V91.handleIn));
    }
    add(G.tube(hp, SHIELD_FIT_V91.handleR, 12, 6), M.leather);
  }

  // 세로 컵(전완 외피 프로파일) — 장갑 두께별 profile(t) 만큼 판을 팔 쪽으로 당긴다(팔꿈치 쪽·손목 아래는 S/S2 로 완충).
  {
    const t0 = tRef + SHIELD_FIT_V91.axialShift;
    const span = Math.max(1e-4, SHIELD_FIT_CUP_V91.flareB - SHIELD_FIT_CUP_V91.flareA);
    const span2 = Math.max(1e-4, SHIELD_FIT_CUP_V91.flareD - SHIELD_FIT_CUP_V91.flareC);
    const smooth = (x) => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };
    for (const it of items) {
      const pa = it.geo.attributes && it.geo.attributes.position;
      if (!pa) continue;
      for (let i = 0; i < pa.count; i++) {
        const y = pa.getY(i), x = pa.getX(i);
        const tEst = t0 + (midY - y);
        const S = smooth((tEst - SHIELD_FIT_CUP_V91.flareA) / span);     // 0(팔꿈치·견갑 쪽) → 1(손 쪽): 팔 쪽으로 당김
        const S2 = smooth((tEst - SHIELD_FIT_CUP_V91.flareC) / span2);       // 1 → 0(손목 아래): 원위치 복귀(손·손가락 관통 0)
        // 가로 컵 보정 — ?v=91b: 절대 |x|(방패 중심으로부터 m) 창으로 가장자리를 덜 당긴다.
        //  접촉밴드(|s|≤0.03 ↔ |x|≤0.07)는 가득 당기고, |x| 0.07→0.12 에서 0으로 빠진다 — 옆모서리는 견갑(jog 등)에서 띄운다.
        const xabs = Math.abs(x);
        const uu = clamp((xabs - SHIELD_FIT_CUP_V91.latX0) / Math.max(1e-6, SHIELD_FIT_CUP_V91.latX1 - SHIELD_FIT_CUP_V91.latX0), 0, 1);
        const latF = 1 - gfit.lat * (uu * uu * (3 - 2 * uu));
        const pull = cupProfileV91(gfit.profile, tEst);
        pa.setZ(i, pa.getZ(i) - pull * S * (1 - S2) * latF);
      }
      pa.needsUpdate = true;
      it.geo.computeVertexNormals();
    }
  }

  // 부착 행렬 — ?v=91 물리 정합: 고정 기준점은 **전완 본 로컬 외측 법선** u(전완 축 e→w 에 수직).
  //  · 180° 반전 방향(v81: 넓은 윗변 위)과 90° 롤 기저(X=−v · Y=−ax · Z=u)는 그대로 보존한다.
  //  · u·v 를 실제 전완 축 ax 에 정규직교화한다(임의 축에서도 u⊥ax · v=ax×u · |u|=|v|=1).
  //  · 패드 안쪽 면의 중심(로컬 (0, midY, zPadC))을 기준 평면 E + ax·(tRef+axialShift) + u·innerH + v·lateralShift 에 놓고,
  //    장갑 두께별 보정은 바로 위 워프(innerH/tiltK/lat 컵)가 더한다.
  //  · 기울기 tiltK: 면 법선 n = normalize(u − k·ax) → 팔꿈치 쪽은 바깥으로, 손 쪽은 전완에 밀착.
  const { uDir, vDir } = frame;
  const nrmZ = new THREE.Vector3().copy(uDir).addScaledVector(ax, -SHIELD_FIT_V91.tiltK).normalize();  // 배치는 기준 평면, 장갑 보정은 아래 워프가 전담
  const axn = ax.dot(nrmZ);
  const yAxis = new THREE.Vector3().copy(ax).multiplyScalar(-1).addScaledVector(nrmZ, axn).normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, nrmZ).normalize();
  const place = new THREE.Matrix4().makeBasis(xAxis, yAxis, nrmZ);
  const zPadC = depthW + depthH - 0.02 - PADBACK;   // 보드 중심(u=0.5·v=0.5) 패드 안쪽 면 로컬 z
  const localRef = new THREE.Vector3(0, midY, zPadC);
  const target = new THREE.Vector3(L.e[0], L.e[1], L.e[2])
    .addScaledVector(ax, tRef + SHIELD_FIT_V91.axialShift)
    .addScaledVector(uDir, SHIELD_FIT_V91.innerH)
    .addScaledVector(vDir, SHIELD_FIT_V91.lateralShift);
  place.setPosition(target.clone().sub(localRef.clone().applyMatrix4(place)));
  for (const it of items) it.geo.applyMatrix4(place);

  const group = packItems(THREE, G, items);
  group.name = 'V83_shield_' + shieldId;
  // ?v=89 — 손목(DEF-handL) 대신 전완(DEF-forearmL) 본에 부착: Idle 에서 손목 비틀림이 방패를 뒤·바깥으로 기울이지 않는다.
  return [{ bone: 'DEF-forearmL', group }];
}

function runeGlowOf(kit, THREE) {
  return getMat(THREE, kit, 'shield_rune_glow', { color: 0x3c7d9c, metalness: 0.2, roughness: 0.4, envMapIntensity: 0.3, emissive: 0x1f6886, emissiveIntensity: 0.5 });
}

/* ═══════════════════════ 장갑·장화 (QQQ4 boots_gloves_shapes_v49) ═══════════════════════ */
const GB_BY_ID = new Map(BOOTS_GLOVES_CATALOG.map((it) => [it.id, it]));

function buildGlovesV83(ctx, itemId, side) {
  const { THREE, G, anchors, kit } = ctx;
  const M = matsOf(THREE, kit);
  const item = GB_BY_ID.get(itemId);
  if (!item) throw new Error('buildGlovesV83: unknown gloves ' + itemId);
  const A = side === 'L' ? anchors.armL : anchors.armR;
  const sign = side === 'L' ? 1 : -1;
  const mat = gbMat(THREE, kit, item);
  const trim = item.material === 'steel' ? M.brass : (item.material === 'rune' ? M.silver : (item.material === 'leather' ? M.leatherDark : M.cloth));
  const W = A.w; // 손목
  const hand = A.hand;
  const E = A.e;
  const dx = W[0] - E[0], dy = W[1] - E[1], dz = W[2] - E[2];
  const dl = Math.hypot(dx, dy, dz) || 1;
  const dir = [dx / dl, dy / dl, dz / dl];
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dir[0], dir[1], dir[2]));
  const armItems = [], handItems = [];
  const put = (list, geo, mat2, pos, quat) => { G.trs(geo, pos, quat || null, null); list.push({ geo, mat: mat2 }); };
  // 소매/커프 (전완)
  // ?v=91b: 커프를 손목 관절(W) 너머 0.012m 까지 연장한다 — 기존에는 커프가 W−0.05·cuffLen(장갑별 4~7mm)에서
  //  끝나 그 앞(t≈0.27)은 반경 ~1cm 의 맨 손목 피부만 남아, 방패 안쪽 면과의 간극이 6~7cm 로 튀었다(고정 (t,s) 레이 게이지).
  //  손목까지 덮는 소매로 마무리해 전완→손목 외피가 끊기지 않게 한다.
  const cuffLen = item.material === 'cloth' ? 0.085 : item.material === 'leather' ? 0.105 : item.material === 'steel' ? 0.13 : 0.145;
  const cuffR = item.material === 'cloth' ? 0.050 : item.material === 'leather' ? 0.055 : item.material === 'steel' ? 0.062 : 0.066;
  const CUFF_END_OUT = 0.012;                       // 손목 관절(W) 너머 연장
  const cuffFull = cuffLen * 1.05 + CUFF_END_OUT;    // 팔꿈치 쪽 시작(W−1.05·cuffLen)은 그대로
  const cuffMid = (CUFF_END_OUT - cuffLen * 1.05) * 0.5;
  const cuffPos = [W[0] + dir[0] * cuffMid, W[1] + dir[1] * cuffMid, W[2] + dir[2] * cuffMid];
  const cuff = G.cyl(cuffR * 0.94, cuffR, cuffFull, 14);
  put(armItems, cuff, mat, cuffPos, q);
  // 커프 트림 링
  if (item.material !== 'cloth') {
    const ring = G.torus(cuffR * 1.01, 0.007, 6, 18);
    ring.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dir[0], dir[1], dir[2])));
    ring.translate(W[0] - dir[0] * 0.015, W[1] - dir[1] * 0.015, W[2] - dir[2] * 0.015);
    armItems.push({ geo: ring, mat: trim });
  }
  // 손등 장갑 본체
  const palm = G.sphere(1, 12, 8);
  G.trs(palm, [hand[0], hand[1] + 0.004, hand[2]], null, [0.052, 0.060, 0.044]);
  handItems.push({ geo: palm, mat });
  // 손가락 덮개(반원통)
  const fingers = G.cyl(0.5, 0.5, 1, 12);
  G.trs(fingers, [hand[0] + sign * 0.04, hand[1] + 0.002, hand[2] + 0.01], [0, 0, Math.PI / 2], [0.085, 0.078, 0.062]);
  handItems.push({ geo: fingers, mat });
  if (item.components.includes('knuckle_plate')) {
    const kp = G.box(0.07, 0.036, 0.09); G.trs(kp, [hand[0] + sign * 0.015, hand[1] + 0.036, hand[2] + 0.018]); handItems.push({ geo: kp, mat: trim });
    const kp2 = G.sphere(1, 10, 8); G.trs(kp2, [hand[0] + sign * 0.015, hand[1] + 0.046, hand[2] + 0.018], null, [0.04, 0.022, 0.05]); handItems.push({ geo: kp2, mat });
  }
  if (item.components.includes('wrist_strap')) {
    const st = G.torus(cuffR * 1.05, 0.008, 6, 18);
    st.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dir[0], dir[1], dir[2])));
    st.translate(W[0] - dir[0] * 0.05, W[1] - dir[1] * 0.05, W[2] - dir[2] * 0.05);
    armItems.push({ geo: st, mat: trim });
  }
  if (item.components.includes('rune_inlay')) {
    const ri = G.box(0.045, 0.012, 0.055); G.trs(ri, [hand[0] + sign * 0.015, hand[1] + 0.058, hand[2] + 0.018]); handItems.push({ geo: ri, mat: runeGlowOf(kit, THREE) });
  }
  const gArm = packItems(THREE, G, armItems); gArm.name = 'V83_glovesArm_' + side + '_' + itemId;
  const gHand = packItems(THREE, G, handItems); gHand.name = 'V83_glovesHand_' + side + '_' + itemId;
  return [
    { bone: side === 'L' ? 'DEF-forearmL' : 'DEF-forearmR', group: gArm },
    { bone: side === 'L' ? 'DEF-handL' : 'DEF-handR', group: gHand },
  ];
}

function buildBootsV83(ctx, itemId, side) {
  const { THREE, G, anchors, kit } = ctx;
  const M = matsOf(THREE, kit);
  const item = GB_BY_ID.get(itemId);
  if (!item) throw new Error('buildBootsV83: unknown boots ' + itemId);
  const Lg = side === 'L' ? anchors.legL : anchors.legR;
  const sign = side === 'L' ? 1 : -1;
  const mat = gbMat(THREE, kit, item);
  const trim = item.material === 'steel' ? M.brass : (item.material === 'rune' ? M.silver : (item.material === 'leather' ? M.leatherDark : M.cloth));
  const K = Lg.k, A = Lg.a;
  const cx = A[0] || sign * 0.092, cz = A[2] || 0.006;
  const shinTop = K[1] - 0.02, shinBot = A[1] + 0.035;
  const shinH = Math.max(0.16, shinTop - shinBot);
  const shinMidY = (shinTop + shinBot) / 2;
  const rShin = item.material === 'cloth' ? 0.070 : item.material === 'leather' ? 0.075 : item.material === 'steel' ? 0.083 : 0.086;
  const armItems = [], footItems = [];
  // 정강이
  const shin = G.cyl(rShin * 0.92, rShin * 1.02, shinH, 14);
  G.trs(shin, [cx, shinMidY, cz]);
  armItems.push({ geo: shin, mat });
  if (item.material !== 'cloth') {
    const ring = G.torus(rShin * 1.01, 0.007, 6, 18); G.trs(ring, [cx, shinTop - 0.015, cz], [Math.PI / 2, 0, 0]);
    armItems.push({ geo: ring, mat: trim });
  }
  if (item.components.includes('shin_plate')) {
    const plate = G.box(rShin * 1.5, shinH * 0.72, 0.05);
    G.trs(plate, [cx, shinMidY + 0.01, cz + rShin * 0.78]);
    armItems.push({ geo: plate, mat });
    const ridge = G.box(0.026, shinH * 0.66, 0.02);
    G.trs(ridge, [cx, shinMidY + 0.01, cz + rShin * 0.78 + 0.032]);
    armItems.push({ geo: ridge, mat: trim });
  }
  if (item.material === 'steel' || item.material === 'rune') {
    const cop = G.sphere(1, 12, 8); G.trs(cop, [cx, K[1] - 0.012, cz + 0.02], null, [rShin * 1.06, rShin * 0.86, rShin * 1.04]);
    armItems.push({ geo: cop, mat });
  }
  if (item.components.includes('ankle_strap')) {
    const st = G.torus(rShin * 1.03, 0.009, 6, 18); G.trs(st, [cx, shinBot + 0.02, cz], [Math.PI / 2, 0, 0]);
    armItems.push({ geo: st, mat: trim });
  }
  if (item.components.includes('rune_inlay')) {
    const ri = G.box(0.03, shinH * 0.56, 0.014); G.trs(ri, [cx, shinMidY + 0.01, cz + rShin * 0.78 + 0.046]);
    armItems.push({ geo: ri, mat: runeGlowOf(kit, THREE) });
  }
  // 발 — 발등 덮개 + 앞코 + 밑창
  const footLen = item.material === 'cloth' ? 0.22 : 0.25;
  const toe = G.sphere(1, 12, 8);
  G.trs(toe, [cx, A[1] - 0.01, cz + footLen * 0.42], null, [0.055, 0.048, footLen * 0.56]);
  footItems.push({ geo: toe, mat });
  const cap = G.sphere(1, 10, 8);
  G.trs(cap, [cx, A[1] - 0.008, cz + footLen * 0.80], null, [0.056, 0.044, 0.062]);
  footItems.push({ geo: cap, mat: item.material === 'steel' || item.material === 'rune' ? trim : mat });
  const sole = G.box(0.115, 0.026, footLen);
  G.trs(sole, [cx, A[1] - 0.052, cz + footLen * 0.42]);
  footItems.push({ geo: sole, mat: M.dark });
  const gArm = packItems(THREE, G, armItems); gArm.name = 'V83_bootsShin_' + side + '_' + itemId;
  const gFoot = packItems(THREE, G, footItems); gFoot.name = 'V83_bootsFoot_' + side + '_' + itemId;
  return [
    { bone: side === 'L' ? 'DEF-shinL' : 'DEF-shinR', group: gArm },
    { bone: side === 'L' ? 'DEF-footL' : 'DEF-footR', group: gFoot },
  ];
}

/* ═══════════════════════ 무기 6종 (GG2 items_3d_weapons_pack2) ═══════════════════════ */
function weaponPartGeo(THREE, G, part) {
  const sx = part.size[0], sy = part.size[1], sz = part.size[2];
  switch (part.shape) {
    case 'box': return G.box(sx, sy, sz);
    case 'cylinder': { const g = G.cyl(0.5, 0.5, 1, 14); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'cone': { const g = G.cyl(0.02, 0.5, 1, 12); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'sphere': { const g = G.sphere(0.5, 14, 10); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'torus': { const g = G.torus(0.5, 0.06, 6, 20); return G.trs(g, null, null, [sx / 1.12, sy / 1.12, Math.max(0.004, sz) / 0.12]); }
    case 'prism': { const g = G.cyl(0.5, 0.5, 1, 6); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'disc': { const g = G.cyl(0.5, 0.5, 1, 18); return G.trs(g, null, null, [sx, sz, sy]); }
    case 'wedge': {
      const rings = [
        { y: -sy * 0.5, rx: sx * 0.22, rz: sz * 0.5, p: 1.8 },
        { y: -sy * 0.12, rx: sx * 0.42, rz: sz * 0.5, p: 1.8 },
        { y: sy * 0.25, rx: sx * 0.5, rz: sz * 0.45, p: 1.6 },
        { y: sy * 0.5, rx: sx * 0.16, rz: sz * 0.35, p: 1.4 },
      ];
      return G.loftY(rings, 8, { tileU: 1, tileV: 1 });
    }
    default: return G.box(sx, sy, sz);
  }
}

function buildWeaponV83(ctx, weaponId) {
  const { THREE, G, anchors, kit } = ctx;
  const got = getWeapon(weaponId);
  if (!got || !got.ok) throw new Error('buildWeaponV83: unknown weapon ' + weaponId);
  const def = got.weapon;
  const glowByPart = new Map((def.glowCores || []).map((g) => [g.partId, g]));
  const R = anchors.armR, L = anchors.armL;
  const O = [R.hand[0], R.hand[1] + 0.006, R.hand[2]];
  const OL = [L.hand[0], L.hand[1] + 0.006, L.hand[2]];
  const mainItems = [], offItems = [];
  for (const part of def.parts) {
    const glow = glowByPart.get(part.id);
    const mat = weaponMat(THREE, kit, part.materialCode, glow ? glow.color : null);
    const geo = weaponPartGeo(THREE, G, part);
    const isOff = part.parentSocket === 'L_ShieldSocket';
    const origin = isOff ? OL : O;
    const p = part.position;
    const rot = part.rotationEuler || [0, 0, 0];
    G.trs(geo, [origin[0] + p[0], origin[1] + p[1], origin[2] + p[2]], rot, null);
    (isOff ? offItems : mainItems).push({ geo, mat });
  }
  const gMain = packItems(THREE, G, mainItems); gMain.name = 'V83_weapon_' + weaponId;
  const out = [{ bone: 'DEF-handR', group: gMain }];
  if (offItems.length) {
    const gOff = packItems(THREE, G, offItems); gOff.name = 'V83_weaponOff_' + weaponId;
    out.push({ bone: 'DEF-handL', group: gOff });
  }
  return out;
}

/* ═══════════════════════ 레지스트리 등록 ═══════════════════════ */
export function registerGearVarietyV83(ctxKit) {
  const { THREE, G, kit } = ctxKit;
  const registry = ctxKit.registry || (kit && kit.__gearRegistry);
  if (!registry) throw new Error('registerGearVarietyV83: registry(kit.__gearRegistry) 필요');
  const reg = (cls, slot, blockId, label, build) => {
    registry[cls] = registry[cls] || {};
    registry[cls][slot] = registry[cls][slot] || {};
    registry[cls][slot][blockId] = { blockId, slot, cls, label, v83: true, build };
  };
  const classes = ['warrior', 'archer', 'mage'];
  for (const cls of classes) {
    for (const id of V83_SHAPES.helm) reg(cls, 'helm', V83_BLOCK.helm[id], 'v83 투구 ' + id, (ctx) => buildHelmV83(ctx, id));
    for (const id of V83_SHAPES.armor) {
      reg(cls, 'chest', V83_BLOCK.armor[id], 'v83 갑옷 ' + id, (ctx) => buildArmorChestV83(ctx, id));
      reg(cls, 'shoulderL', V83_BLOCK.shoulderL[id], 'v83 견갑 L ' + id, (ctx) => buildArmorShoulderV83(ctx, id, 'L'));
      reg(cls, 'shoulderR', V83_BLOCK.shoulderR[id], 'v83 견갑 R ' + id, (ctx) => buildArmorShoulderV83(ctx, id, 'R'));
    }
    for (const id of V83_SHAPES.shield) reg(cls, 'offhandL', V83_BLOCK.shield[id], 'v83 방패 ' + id, (ctx) => buildShieldV83(ctx, id));
    for (const id of V83_SHAPES.gloves) {
      reg(cls, 'gauntletL', V83_BLOCK.glovesL[id], 'v83 장갑 L ' + id, (ctx) => buildGlovesV83(ctx, id, 'L'));
      reg(cls, 'gauntletR', V83_BLOCK.glovesR[id], 'v83 장갑 R ' + id, (ctx) => buildGlovesV83(ctx, id, 'R'));
    }
    for (const id of V83_SHAPES.boots) {
      reg(cls, 'greaveL', V83_BLOCK.bootsL[id], 'v83 장화 L ' + id, (ctx) => buildBootsV83(ctx, id, 'L'));
      reg(cls, 'greaveR', V83_BLOCK.bootsR[id], 'v83 장화 R ' + id, (ctx) => buildBootsV83(ctx, id, 'R'));
    }
    for (const id of V83_SHAPES.weapon) reg(cls, 'weaponR', V83_BLOCK.weapon[id], 'v83 무기 ' + id, (ctx) => buildWeaponV83(ctx, id));
  }
  return registry;
}

export default Object.freeze({
  GEAR_VARIETY_V83_SOURCE, GEAR_VARIETY_V83_VERSION, V83_BLOCK,
  registerGearVarietyV83, v83BlockId,
});
