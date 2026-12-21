// ual_cloth_enchant_v49.js — 《다크 솔트》 UAL 7등신 영웅 업그레이드 v4.9: 천 물리 망토 · 무기 속성 인챈트
// 'use strict';
// · v4.9 엔진 1탄 `createClothChainV49` · `createSkinnedClothMeshV49` 와 5탄 `createWeaponEnchant` 의
//   **호출 규약(옵션·반환 핸들·dispose 보고서)을 그대로 따르는 자체 완결 폴백 구현**이다.
//   → 1탄·5탄 모듈이 본편에 합류하면 `createUALHeroV49(..., { v49: { createClothChainV49, createSkinnedClothMeshV49, createWeaponEnchant } })`
//     로 주입해 그대로 갈아끼울 수 있고, 아직 합류 전인 독립 브랜치에서도 시안·스모크가 자립 실행된다.
// · THREE 는 인자로 주입받는다(import 없음) · 외부 텍스처 0 · Math.random 없음 · DOM 없음 · 결정론.
// · 구성:
//     createClothChainFallbackV49   — 앵커 본 체인(3~5본) Verlet 진자 + 콘 클램프 + 캡슐/지면 충돌
//     createSkinnedClothMeshFallbackV49 — 체인 본에 스키닝된 망토 리본 SkinnedMesh(1드로우콜)
//     createWeaponEnchantFallbackV49 — MeshStandardMaterial onBeforeCompile 1드로우콜 속성 발광(화염·서리·번개·성광)
//     createEnchantTrailV49         — 무기 속성 궤적 1드로우콜 가산(Additive) 리본
//     clampConeDirV49 · sampleGustV49 · rotateByQuatV49 — 순수 함수(테스트용 공개)

export const MODULE_ID = 'ual_cloth_enchant_v49';
export const MODULE_VERSION = '49.0.0';
export const R147_REVISION = '147';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function toVec3(v, def) {
  if (Array.isArray(v) && v.length >= 3 && isNum(v[0]) && isNum(v[1]) && isNum(v[2])) return [v[0], v[1], v[2]];
  if (v && isNum(v.x) && isNum(v.y) && isNum(v.z)) return [v.x, v.y, v.z];
  return def ? def.slice() : null;
}
function norm3(a) {
  const l = Math.hypot(a[0], a[1], a[2]);
  if (l < 1e-9) return [0, -1, 0];
  return [a[0] / l, a[1] / l, a[2] / l];
}
function numRange(v, lo, hi, def) {
  return (isNum(v) && v >= lo && v <= hi) ? v : def;
}

/** 쿼터니언으로 벡터 회전 — out 에 기록(할당 0). */
export function rotateByQuatV49(x, y, z, qx, qy, qz, qw, out) {
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  out[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
  out[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
  out[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
  return out;
}

/** 결정론 돌풍 0~1 (평균 ~0.5). */
export function sampleGustV49(t, seed) {
  if (!isNum(t)) return 0.5;
  const ph = (((seed >>> 0) % 2048) / 2048) * TAU;
  return clamp(0.5 + 0.30 * Math.sin(t * 0.83 + ph) + 0.20 * Math.sin(t * 2.11 + ph * 2.3 + 0.7), 0, 1);
}

/**
 * 앵커 로컬 방향 콘 클램프 — rest(기본 아래·약간 뒤) 기준으로 뒤(maxBack)·앞(maxForward)·측(maxSide) 각도(도) 안으로 제한.
 * localDir 는 단위벡터여야 한다(out 에 단위벡터 기록). 반환: { clamped, pitchDeg, rollDeg }
 */
export function clampConeDirV49(dx, dy, dz, restX, restY, restZ, maxBackDeg, maxForwardDeg, maxSideDeg, out) {
  const rx = restX, ry = restY, rz = restZ;
  // 기준 평면(YZ) 기준 피치: 아래(-Y)에서 뒤(-Z)로 기우는 각
  const pitchRest = Math.atan2(-rz, -ry);
  const pitch = Math.atan2(-dz, -dy);
  let dPitch = pitch - pitchRest;
  while (dPitch > Math.PI) dPitch -= TAU;
  while (dPitch < -Math.PI) dPitch += TAU;
  let pClamped = clamp(dPitch, -maxForwardDeg * DEG, maxBackDeg * DEG);
  let roll = Math.asin(clamp(dx, -1, 1));
  let rClamped = clamp(roll, -maxSideDeg * DEG, maxSideDeg * DEG);
  const wasClamped = Math.abs(pClamped - dPitch) > 1e-6 || Math.abs(rClamped - roll) > 1e-6;
  // 재구성: 피치 + 롤(로컬 X 기울기)
  const sinP = Math.sin(pitchRest + pClamped);
  const cosP = Math.cos(pitchRest + pClamped);
  const cx = Math.sin(rClamped), cy = -Math.cos(rClamped) * cosP, cz = -Math.cos(rClamped) * sinP;
  const l = Math.hypot(cx, cy, cz) || 1;
  out[0] = cx / l; out[1] = cy / l; out[2] = cz / l;
  return { clamped: wasClamped, pitchDeg: (pitchRest + pClamped) / DEG, rollDeg: rClamped / DEG };
}

function quatFromTo(THREE, ax, ay, az, bx, by, bz, out) {
  const r = ax * bx + ay * by + az * bz + 1;
  if (r < 1e-6) {
    let ox = 0, oy = 1, oz = 0;
    if (Math.abs(ax) > 0.9) { ox = 1; oy = 0; oz = 0; }
    const cx = ay * oz - az * oy, cy = az * ox - ax * oz, cz = ax * oy - ay * ox;
    const cl = Math.hypot(cx, cy, cz) || 1;
    out.set(cx / cl, cy / cl, cz / cl, 0);
    return out;
  }
  out.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, r);
  const l = Math.hypot(out.x, out.y, out.z, out.w) || 1;
  out.set(out.x / l, out.y / l, out.z / l, out.w / l);
  return out;
}

/* ════════════════════════ 1. 망토 천 체인 (ClothChainV49 규약) ════════════════════════ */
export function createClothChainFallbackV49(THREE, opts) {
  const o = opts || {};
  const anchor = o.anchor;
  if (!anchor || typeof anchor.add !== 'function') throw new TypeError('createClothChainV49(fallback): anchor(Object3D) 가 필요합니다');
  if (typeof THREE.Bone !== 'function') throw new TypeError('createClothChainV49(fallback): THREE.Bone 이 필요합니다');
  const segments = Math.round(numRange(o.segments, 3, 5, 4));
  const segmentLength = numRange(o.segmentLength, 0.04, 0.5, 0.16);
  const stiffness = numRange(o.stiffness, 1, 120, 16);
  const damping = numRange(o.damping, 0.2, 16, 3.2);
  const gravityScale = numRange(o.gravityScale, 0, 2, 1);
  const windScale = numRange(o.windScale, 0, 3, 1);
  const maxBackAngle = numRange(o.maxBackAngle, 5, 88, 78);
  const maxForwardAngle = numRange(o.maxForwardAngle, 0, 80, 16);
  const maxSideAngle = numRange(o.maxSideAngle, 0, 88, 52);
  const bodyRadius = numRange(o.bodyRadius, 0, 1.5, 0.13);
  const capsuleTop = numRange(o.capsuleTop, -0.5, 1.5, 0.05);
  const capsuleBottom = numRange(o.capsuleBottom, -3, 0.5, -0.95);
  const anchorOffset = toVec3(o.anchorOffset, [0, 0, 0]);
  const restDir = norm3(toVec3(o.restLocalDir, [0, -1, -0.14]));
  const capsuleOffset = toVec3(o.capsuleOffset, [0, 0, 0.075]);   // 캡슐 중심(몸통 중앙)으로의 앵커-로컬 이동
  const groundY = isNum(o.groundY) ? o.groundY : null;
  let groundYValue = groundY;
  const wind = toVec3(o.wind, [0, 0, 0]);
  const name = typeof o.name === 'string' && o.name ? o.name : 'cape';
  const seed = (o.seed === undefined) ? 0xca9e01 : (o.seed >>> 0);
  const BF = 78; // (참고 상수 — Verlet 감쇠는 damping 에서 파생)

  // ── 본 체인 ──
  const bones = [];
  for (let i = 0; i < segments; i++) {
    const b = new THREE.Bone();
    b.name = 'v49_cloth_' + name + '_' + i;
    if (i === 0) b.position.set(anchorOffset[0], anchorOffset[1], anchorOffset[2]);
    else b.position.set(0, -segmentLength, 0);
    b.userData.v49Cloth = { chain: name, index: i };
    if (i === 0) anchor.add(b); else bones[i - 1].add(b);
    bones.push(b);
  }

  const N = segments + 1;
  const pos = new Float32Array(N * 3);
  const prev = new Float32Array(N * 3);
  const aPos = new THREE.Vector3(), aQuat = new THREE.Quaternion(), aScl = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), tmpV = new THREE.Vector3();
  const j0 = [0, 0, 0];
  const ldir = [0, 0, 0], wdir = [0, 0, 0];
  const state = { time: 0, steps: 0, resets: 0, clamped: 0, capsuleHits: 0, groundHits: 0, deviationDeg: 0, maxDeviationDeg: 0, speed: 0, frames: 0 };
  let disposedReport = null;
  const prevWorldQ = new THREE.Quaternion();

  function syncAnchor() {
    anchor.updateWorldMatrix(true, false);
    anchor.matrixWorld.decompose(aPos, aQuat, aScl);
    // anchorOffset 을 앵커 월드에 적용
    tmpV.set(anchorOffset[0], anchorOffset[1], anchorOffset[2]).applyQuaternion(aQuat).add(aPos);
    j0[0] = tmpV.x; j0[1] = tmpV.y; j0[2] = tmpV.z;
    return j0;
  }

  function applyBones() {
    anchor.getWorldQuaternion(prevWorldQ);
    for (let i = 0; i < segments; i++) {
      const a = i * 3, b = (i + 1) * 3;
      let dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
      const l = Math.hypot(dx, dy, dz);
      if (l > 1e-8) { dx /= l; dy /= l; dz /= l; } else { dx = 0; dy = -1; dz = 0; }
      quatFromTo(THREE, 0, -1, 0, dx, dy, dz, tmpQ2);
      const pInv = prevWorldQ.clone().invert();
      bones[i].quaternion.copy(pInv.multiply(tmpQ2));
      prevWorldQ.copy(tmpQ2);
    }
  }

  function reset() {
    if (disposedReport) return stats();
    syncAnchor();
    // 앵커 월드 회전 기준 rest 방향
    rotateByQuatV49(restDir[0], restDir[1], restDir[2], aQuat.x, aQuat.y, aQuat.z, aQuat.w, wdir);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = j0[0] + wdir[0] * segmentLength * i;
      pos[i * 3 + 1] = j0[1] + wdir[1] * segmentLength * i;
      pos[i * 3 + 2] = j0[2] + wdir[2] * segmentLength * i;
    }
    if (groundYValue !== null) for (let i = 1; i < N; i++) if (pos[i * 3 + 1] < groundYValue) pos[i * 3 + 1] = groundYValue;
    prev.set(pos);
    applyBones();
    anchor.updateWorldMatrix(false, true);
    state.resets += 1;
    return stats();
  }

  function update(dt, motion) {
    if (disposedReport) return stats();
    if (!isNum(dt) || dt <= 0) return stats();
    const d = clamp(dt, 0.0001, 0.1);
    const mo = (motion && typeof motion === 'object') ? motion : {};
    syncAnchor();
    const gust = sampleGustV49(state.time + state.steps * 0.016, seed);
    const gustScale = isNum(mo.gustScale) ? mo.gustScale : 1;
    const mw = mo.wind ? toVec3(mo.wind, [0, 0, 0]) : [0, 0, 0];
    const wv = mo.velocity ? toVec3(mo.velocity, [0, 0, 0]) : [0, 0, 0];
    const wx = (wind[0] + mw[0]) * windScale * (0.55 + 0.9 * gust * gustScale);
    const wy = (wind[1] + mw[1]) * windScale * (0.35 + 0.5 * gust * gustScale);
    const wz = (wind[2] + mw[2]) * windScale * (0.55 + 0.9 * gust * gustScale);
    const gx = -wv[0] * 0.55 * windScale, gy = -9.81 * gravityScale - wv[1] * 0.35, gz = -wv[2] * 0.55 * windScale;
    const damp = Math.max(0, 1 - damping * d);
    const dt2 = d * d;
    for (let i = 1; i < N; i++) {
      const k = i * 3;
      const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
      const vx = (px - prev[k]) * damp, vy = (py - prev[k + 1]) * damp, vz = (pz - prev[k + 2]) * damp;
      prev[k] = px; prev[k + 1] = py; prev[k + 2] = pz;
      pos[k] = px + vx + (gx + wx) * dt2;
      pos[k + 1] = py + vy + (gy + wy) * dt2;
      pos[k + 2] = pz + vz + (gz + wz) * dt2;
    }
    pos[0] = j0[0]; pos[1] = j0[1]; pos[2] = j0[2];
    prev[0] = j0[0]; prev[1] = j0[1]; prev[2] = j0[2];
    const iters = 2;
    // 캡슐 중심(앵커 로컬 capsuleOffset → 월드)
    tmpV.set(capsuleOffset[0], 0, capsuleOffset[2]).applyQuaternion(aQuat);
    const capCx = j0[0] + tmpV.x, capCz = j0[2] + tmpV.z;
    const capTop = j0[1] + capsuleTop, capBot = j0[1] + capsuleBottom;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < segments; i++) {
        const a = i * 3, b = (i + 1) * 3;
        let dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
        const l = Math.hypot(dx, dy, dz);
        if (l > 1e-8) { const s = segmentLength / l; pos[b] = pos[a] + dx * s; pos[b + 1] = pos[a + 1] + dy * s; pos[b + 2] = pos[a + 2] + dz * s; }
      }
      // 콘 클램프(앵커 로컬 방향)
      for (let i = 0; i < segments; i++) {
        const a = i * 3, b = (i + 1) * 3;
        let dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
        const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        // world → anchor local (inverse quat)
        rotateByQuatV49(dx, dy, dz, -aQuat.x, -aQuat.y, -aQuat.z, aQuat.w, ldir);
        const c = clampConeDirV49(ldir[0], ldir[1], ldir[2], restDir[0], restDir[1], restDir[2], maxBackAngle, maxForwardAngle, maxSideAngle, ldir);
        if (c.clamped && it === 0) state.clamped += 1;
        rotateByQuatV49(ldir[0], ldir[1], ldir[2], aQuat.x, aQuat.y, aQuat.z, aQuat.w, wdir);
        pos[b] = pos[a] + wdir[0] * segmentLength; pos[b + 1] = pos[a + 1] + wdir[1] * segmentLength; pos[b + 2] = pos[a + 2] + wdir[2] * segmentLength;
      }
      // 캡슐 충돌(몸통 관통 방지)
      if (bodyRadius > 0) {
        for (let i = 1; i < N; i++) {
          const k = i * 3;
          const cy = clamp(pos[k + 1], capBot, capTop);
          if (pos[k + 1] < capBot || pos[k + 1] > capTop) { /* 캡슐 밖(위/아래)은 반경만 유지 */ }
          const dx = pos[k] - capCx, dz = pos[k + 2] - capCz;
          const r = Math.hypot(dx, dz);
          if (r < bodyRadius) {
            const nx = r > 1e-6 ? dx / r : 0, nz = r > 1e-6 ? dz / r : -1;
            pos[k] = capCx + nx * bodyRadius; pos[k + 2] = capCz + nz * bodyRadius;
            if (it === iters - 1) state.capsuleHits += 1;
          }
        }
      }
    }
    if (groundYValue !== null) {
      for (let i = 1; i < N; i++) if (pos[i * 3 + 1] < groundYValue) { pos[i * 3 + 1] = groundYValue; state.groundHits += 1; }
    }
    applyBones();
    // 편차 통계(현재 아래 방향 대비)
    const end = (N - 1) * 3;
    let ex = pos[end] - pos[0], ey = pos[end + 1] - pos[1], ez = pos[end + 2] - pos[2];
    const el = Math.hypot(ex, ey, ez) || 1;
    const dev = Math.acos(clamp(-ey / el, -1, 1)) / DEG;
    state.deviationDeg = dev; if (dev > state.maxDeviationDeg) state.maxDeviationDeg = dev;
    state.time += d; state.steps += 1; state.frames += 1;
    return stats();
  }

  function getJointsWorld(out) {
    const dst = out && out.length >= pos.length ? out : new Float32Array(pos.length);
    dst.set(pos);
    return dst;
  }
  function setWind(w) {
    if (disposedReport) return false;
    const v = toVec3(w, null);
    if (!v) return false;
    wind[0] = v[0]; wind[1] = v[1]; wind[2] = v[2];
    return true;
  }
  function setGroundY(y) {
    if (disposedReport) return false;
    if (y === null) { groundYValue = null; return true; }
    if (!isNum(y)) return false;
    groundYValue = y; return true;
  }
  let groundYValueDummy = null; // (미사용)
  function stats() {
    return {
      name, segments, segmentLength, anchorOffset: anchorOffset.slice(), restLocalDir: restDir.slice(),
      maxBackAngle, maxForwardAngle, maxSideAngle, bodyRadius, capsuleTop, capsuleBottom,
      stiffness, damping, gravityScale, windScale, groundY: groundYValue, time: state.time,
      steps: state.steps, resets: state.resets, clamped: state.clamped, capsuleHits: state.capsuleHits,
      groundHits: state.groundHits, deviationDeg: Math.round(state.deviationDeg * 100) / 100,
      maxDeviationDeg: Math.round(state.maxDeviationDeg * 100) / 100, speed: state.speed,
    };
  }
  function dispose() {
    if (disposedReport) return disposedReport;
    let removed = false;
    if (bones[0] && bones[0].parent === anchor) { anchor.remove(bones[0]); removed = true; }
    for (const b of bones) b.quaternion.set(0, 0, 0, 1);
    disposedReport = Object.freeze({
      module: MODULE_ID, kind: 'cloth_chain', disposed: true, name, bones: bones.length,
      removedFromParent: removed, parentDetached: bones[0].parent === null, secondIdentical: true, isDisposed: true,
    });
    return disposedReport;
  }

  // (groundYValue 는 setGroundY 로 런타임 변경 가능)

  anchor.updateWorldMatrix(true, false);
  reset();
  return {
    name, segments, bones, anchor, update, reset, getJointsWorld, setWind, setGroundY, stats, dispose,
    getBones: () => bones.slice(),
    getGroundY: () => groundYValue,
    isDisposed: () => disposedReport !== null,
  };
}

/* ════════════════════════ 2. 스키닝 망토 메시 (SkinnedClothMeshV49 규약) ════════════════════════ */
export function createSkinnedClothMeshFallbackV49(THREE, chain, opts) {
  const o = opts || {};
  if (!chain || !Array.isArray(chain.bones) || typeof chain.reset !== 'function' || typeof chain.getJointsWorld !== 'function') {
    throw new TypeError('createSkinnedClothMeshV49(fallback): createClothChainV49 핸들이 필요합니다');
  }
  const parent = o.parent || null;
  const across = Math.round(numRange(o.across, 2, 16, 8));
  const widthTop = numRange(o.widthTop, 0, 10, 0.44);
  const widthBottom = numRange(o.widthBottom, 0, 10, 0.66);
  const bulge = numRange(o.bulge, 0, 10, 0.04);
  const name = typeof o.name === 'string' && o.name ? o.name : chain.name + '_mesh';
  const uvU = numRange(o.uvU, 0.1, 32, 1);
  const uvV = numRange(o.uvV, 0.1, 32, 1);

  chain.reset();
  const anchor = chain.anchor;
  anchor.updateWorldMatrix(true, true);
  const n = chain.segments;
  const joints = chain.getJointsWorld();
  const aq = anchor.getWorldQuaternion(new THREE.Quaternion());
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(aq);
  const back = new THREE.Vector3(0, 0, -1).applyQuaternion(aq);

  const rows = n + 1, cols = across + 1, vCount = rows * cols;
  const posArr = new Float32Array(vCount * 3), uvArr = new Float32Array(vCount * 2);
  const skinIdx = new Uint16Array(vCount * 4), skinWt = new Float32Array(vCount * 4);
  for (let r = 0; r < rows; r++) {
    const t = r / n;
    const w = widthTop + (widthBottom - widthTop) * t;
    const jx = joints[r * 3], jy = joints[r * 3 + 1], jz = joints[r * 3 + 2];
    for (let c = 0; c < cols; c++) {
      const u = c / across;
      const lat = (u - 0.5) * w;
      // 뒤로 볼록한 돔 + 세로 물결 주름(평면 깃발처럼 보이지 않게) + 양 끝 말림
      const pleat = 0.022 * Math.cos(Math.PI * 2 * (u * 3.0 + 0.15 * Math.sin(r * 1.3))) * (0.25 + 0.75 * t);
      const curl = 0.030 * Math.pow(Math.abs(2 * u - 1), 2.4) * (0.4 + 0.6 * t) * (u < 0.5 ? 1 : -1);
      const dome = bulge * (1 - Math.pow(2 * u - 1, 2)) + pleat;
      const vi = r * cols + c;
      posArr[vi * 3] = jx + side.x * lat + back.x * (dome + curl);
      posArr[vi * 3 + 1] = jy + side.y * lat + back.y * (dome + curl);
      posArr[vi * 3 + 2] = jz + side.z * lat + back.z * (dome + curl);
      uvArr[vi * 2] = u * uvU;
      uvArr[vi * 2 + 1] = (1 - t) * uvV;
      const b = vi * 4;
      if (r === 0) { skinIdx[b] = 0; skinWt[b] = 1; }
      else if (r === n) { skinIdx[b] = n - 1; skinWt[b] = 1; }
      else { skinIdx[b] = r - 1; skinWt[b] = 0.5; skinIdx[b + 1] = r; skinWt[b + 1] = 0.5; }
    }
  }
  const idxArr = new Uint16Array((rows - 1) * across * 6);
  let ii = 0;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < across; c++) {
    const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
    idxArr[ii++] = a; idxArr[ii++] = d; idxArr[ii++] = b; idxArr[ii++] = b; idxArr[ii++] = d; idxArr[ii++] = e;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWt, 4));
  geometry.setIndex(new THREE.Uint16BufferAttribute(idxArr, 1));
  geometry.computeVertexNormals();

  let material = o.material || null;
  let ownsMaterial = false;
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color: o.color === undefined ? 0x7d1a1a : o.color,
      roughness: o.roughness === undefined ? 0.86 : o.roughness,
      metalness: o.metalness === undefined ? 0.02 : o.metalness,
      opacity: o.opacity === undefined ? 1 : o.opacity,
      transparent: o.transparent === undefined ? (o.opacity !== undefined && o.opacity < 1) : !!o.transparent,
      side: o.side === 'front' ? THREE.FrontSide : THREE.DoubleSide,
      name: name + '_mat',
    });
    ownsMaterial = true;
  }
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.castShadow = true; mesh.receiveShadow = true;
  const skeleton = new THREE.Skeleton(chain.bones);
  if (parent) parent.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(skeleton);

  let report = null;
  function dispose() {
    if (report) return report;
    let removed = false;
    if (mesh.parent) { mesh.parent.remove(mesh); removed = true; }
    if (typeof geometry.dispose === 'function') geometry.dispose();
    if (ownsMaterial && material && typeof material.dispose === 'function') material.dispose();
    if (typeof skeleton.dispose === 'function') skeleton.dispose();
    mesh.visible = false;
    report = Object.freeze({
      module: MODULE_ID, kind: 'cloth_mesh', disposed: true, name, vertices: vCount, bones: n,
      geometry: true, material: true, ownsMaterial, removedFromParent: removed,
      parentDetached: mesh.parent === null, meshHidden: true, secondIdentical: true, isDisposed: true,
    });
    return report;
  }
  return { mesh, geometry, material, skeleton, name, vertices: vCount, dispose, isDisposed: () => report !== null };
}

/* ════════════════════════ 3. 무기 속성 인챈트 (WeaponEnchantV49 규약) ════════════════════════ */
export const UAL_ENCHANT_TYPES = Object.freeze(['fire', 'frost', 'lightning', 'holy']);
export const UAL_ENCHANT_TYPE_IDS = Object.freeze({ fire: 0, frost: 1, lightning: 2, holy: 3 });
export const UAL_ENCHANT_PALETTE = Object.freeze({
  fire: Object.freeze({ A: '#ff5a14', B: '#ffd27a' }),
  frost: Object.freeze({ A: '#4ea8ff', B: '#c8f2ff' }),
  lightning: Object.freeze({ A: '#5c8cff', B: '#e8f4ff' }),
  holy: Object.freeze({ A: '#9a4bff', B: '#ffe6a8' }),
});
export const UAL_ENCHANT_GRADE_INTENSITY = Object.freeze({ none: 0, common: 0.55, rare: 0.8, epic: 1.05, legendary: 1.35, mythic: 1.75 });

function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function hexLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
}

export const ENCHANT_VERTEX_PARS = `\nvarying vec3 vEnchPos;\n`;
export const ENCHANT_VERTEX_BODY = `\n  vEnchPos = position;\n`;
export const ENCHANT_FRAGMENT_PARS = `
uniform float uEnchTime;
uniform float uEnchType;
uniform float uEnchIntensity;
uniform float uEnchRimPower;
uniform float uEnchSeed;
uniform vec3 uEnchColorA;
uniform vec3 uEnchColorB;
varying vec3 vEnchPos;

float enchHash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float enchNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = enchHash31(i);
  float n100 = enchHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = enchHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = enchHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = enchHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = enchHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = enchHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = enchHash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float enchFbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int k = 0; k < 3; k++) {
    s += a * enchNoise3(p);
    p *= 2.03;
    a *= 0.5;
  }
  return s / 0.875;
}
vec3 v49EnchantGlow(vec3 p, vec3 n, vec3 viewPos) {
  float I = uEnchIntensity;
  if (I <= 0.0001) return vec3(0.0);
  float t = uEnchTime;
  vec3 nn = normalize(n);
  vec3 vv = normalize(viewPos);
  float ndv = clamp(dot(nn, vv), 0.0, 1.0);
  float rim = pow(1.0 - ndv, max(uEnchRimPower, 0.5));
  vec3 off = vec3(uEnchSeed * 0.137, uEnchSeed * 0.291, uEnchSeed * 0.113);
  vec3 q = p * 7.0 + off;
  vec3 glow = vec3(0.0);
  if (uEnchType < 0.5) {
    float lick = enchFbm(vec3(q.x * 0.8, q.y * 0.55 - t * 1.9, q.z * 0.8));
    float flame = smoothstep(0.30, 0.85, lick + rim * 0.55);
    float travel = fract(p.y * 2.6 + t * 0.9 + enchNoise3(q * 1.3) * 0.6);
    float spark = smoothstep(0.80, 1.0, enchNoise3(vec3(floor(q.x * 2.2), floor(p.y * 22.0 - t * 9.0), floor(q.z * 2.2))));
    spark *= smoothstep(0.0, 0.25, travel) * (1.0 - smoothstep(0.55, 1.0, travel));
    glow = uEnchColorA * (rim * 1.75 + flame * 0.55) + uEnchColorB * (rim * rim * 1.15 + spark * 1.45);
  } else if (uEnchType < 1.5) {
    float edge = pow(1.0 - ndv, max(uEnchRimPower * 1.25, 0.5));
    float cell = enchHash31(floor(q * 2.4));
    float tw = 0.5 + 0.5 * sin(t * 3.2 + cell * 6.2831);
    float crystal = smoothstep(0.72, 0.98, cell * (0.65 + 0.35 * tw)) * (0.35 + 0.65 * rim);
    float frostN = enchFbm(q * 0.9 + vec3(0.0, t * 0.15, 0.0));
    glow = uEnchColorB * (edge * 1.55 + crystal * 1.05) + uEnchColorA * (rim * 0.75 + smoothstep(0.45, 0.8, frostN) * 0.3);
  } else if (uEnchType < 2.5) {
    float flick = 0.55 + 0.45 * sin(t * 23.0 + sin(t * 7.0) * 2.0);
    float band = abs(enchNoise3(vec3(q.x * 1.6 + t * 2.4, p.y * 3.0, q.z * 1.6 - t * 1.3)) - 0.5);
    float arc = smoothstep(0.055, 0.0, band) * (0.35 + 0.65 * rim);
    float band2 = abs(enchNoise3(vec3(q.x * 3.1 - t * 3.7, p.y * 5.2 + t * 0.8, q.z * 3.1)) - 0.5);
    float arc2 = smoothstep(0.04, 0.0, band2) * (0.25 + 0.75 * rim);
    glow = uEnchColorB * (arc * 2.1 * flick + arc2 * 1.4) + uEnchColorA * (rim * 0.9 + rim * rim * 0.6);
  } else {
    float pulse = 0.82 + 0.18 * sin(t * 2.6);
    float darkRim = pow(1.0 - ndv, max(uEnchRimPower * 0.85, 0.5));
    float halo = smoothstep(0.62, 0.98, 1.0 - ndv);
    float star = enchHash31(floor(q * 1.9));
    float glint = smoothstep(0.88, 0.995, star) * (0.55 + 0.45 * sin(t * 4.1 + star * 40.0));
    float sweep = smoothstep(0.55, 0.9, enchFbm(q * 0.7 + vec3(0.0, -t * 0.5, 0.0)));
    glow = uEnchColorA * (darkRim * 1.5 + halo * 0.5) * pulse + uEnchColorB * (glint * 2.2 + rim * rim * 0.8 + sweep * rim * 0.7);
  }
  return glow * I;
}
`;
export const ENCHANT_FRAGMENT_BODY = `\n  gl_FragColor.rgb += v49EnchantGlow(vEnchPos, normal, vViewPosition);\n`;

export function injectEnchantVertex(src) {
  let out = String(src);
  if (out.indexOf('varying vec3 vEnchPos;') < 0) {
    if (out.indexOf('#include <common>') >= 0) out = out.replace('#include <common>', '#include <common>\n' + ENCHANT_VERTEX_PARS);
    else out = ENCHANT_VERTEX_PARS + '\n' + out;
  }
  if (out.indexOf('vEnchPos = position;') < 0) {
    if (out.indexOf('#include <begin_vertex>') >= 0) out = out.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + ENCHANT_VERTEX_BODY);
    else out = out.replace('void main() {', 'void main() {\n' + ENCHANT_VERTEX_BODY);
  }
  return out;
}
export function injectEnchantFragment(src) {
  let out = String(src);
  if (out.indexOf('vec3 v49EnchantGlow(') < 0) {
    if (out.indexOf('#include <common>') >= 0) out = out.replace('#include <common>', '#include <common>\n' + ENCHANT_FRAGMENT_PARS);
    else out = ENCHANT_FRAGMENT_PARS + '\n' + out;
  }
  if (out.indexOf('gl_FragColor.rgb += v49EnchantGlow(') < 0) {
    if (out.indexOf('#include <output_fragment>') >= 0) out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + ENCHANT_FRAGMENT_BODY);
    else if (out.indexOf('#include <opaque_fragment>') >= 0) out = out.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + ENCHANT_FRAGMENT_BODY);
    else throw new Error('injectEnchantFragment: output_fragment 앵커를 찾을 수 없습니다');
  }
  return out;
}

export function createWeaponEnchantFallbackV49(THREE, opts) {
  const o = opts || {};
  if (!THREE || !THREE.Color) throw new TypeError('createWeaponEnchant(fallback): THREE 가 필요합니다');
  const type = UAL_ENCHANT_TYPES.indexOf(o.type) >= 0 ? o.type : 'fire';
  const grade = (o.grade && UAL_ENCHANT_GRADE_INTENSITY[o.grade] !== undefined) ? o.grade : 'legendary';
  const intensityMul = numRange(o.intensity, 0, 3, 1);
  const speed = numRange(o.speed, 0.1, 4, 1);
  const rimPower = numRange(o.rimPower, 1, 6, 2.4);
  const seed = isNum(o.seed) ? o.seed : 11;
  const pal = UAL_ENCHANT_PALETTE[type];
  const U = {
    uEnchTime: { value: 0 }, uEnchType: { value: UAL_ENCHANT_TYPE_IDS[type] },
    uEnchIntensity: { value: UAL_ENCHANT_GRADE_INTENSITY[grade] * intensityMul },
    uEnchRimPower: { value: rimPower }, uEnchSeed: { value: seed },
    uEnchColorA: { value: new THREE.Color().fromArray(hexLinear(pal.A)) },
    uEnchColorB: { value: new THREE.Color().fromArray(hexLinear(pal.B)) },
  };
  const UNIFORM_NAMES = Object.keys(U);
  const state = { type, grade, intensityMul, speed, rimPower, seed, time: 0, visible: true };
  const records = new Map();
  let compileCount = 0, patchSeq = 0, disposed = false, report = null;

  function setPalette(t) {
    const p = UAL_ENCHANT_PALETTE[t]; const a = hexLinear(p.A), b = hexLinear(p.B);
    U.uEnchColorA.value.setRGB(a[0], a[1], a[2]); U.uEnchColorB.value.setRGB(b[0], b[1], b[2]);
    U.uEnchType.value = UAL_ENCHANT_TYPE_IDS[t];
  }
  function refreshIntensity() { U.uEnchIntensity.value = state.visible ? UAL_ENCHANT_GRADE_INTENSITY[state.grade] * state.intensityMul : 0; }
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!mat || (mat.isMeshStandardMaterial !== true && mat.isMeshPhysicalMaterial !== true)) return false;
    if (typeof mat.onBeforeCompile !== 'function') return false;
    records.set(mat, { onBeforeCompile: mat.onBeforeCompile, customProgramCacheKey: mat.customProgramCacheKey });
    const patchId = ++patchSeq;
    mat.onBeforeCompile = function v49EnchantOnBeforeCompile(shader) {
      if (typeof this.__prevOB === 'function') this.__prevOB(shader);
      if (!shader || shader.__v49EnchPatchId === patchId) return;
      shader.__v49EnchPatchId = patchId;
      shader.vertexShader = injectEnchantVertex(shader.vertexShader);
      shader.fragmentShader = injectEnchantFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of UNIFORM_NAMES) shader.uniforms[n] = U[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49EnchantCacheKey() {
      const prev = records.get(this);
      const base = prev && typeof prev.customProgramCacheKey === 'function' ? String(prev.customProgramCacheKey.call(this) || '') : '';
      return base + '|v49_enchant_v1';
    };
    mat.needsUpdate = true;
    return true;
  }
  function unpatchMaterial(mat) {
    const rec = records.get(mat);
    if (!rec) return false;
    mat.onBeforeCompile = rec.onBeforeCompile;
    mat.customProgramCacheKey = rec.customProgramCacheKey;
    records.delete(mat);
    mat.needsUpdate = true;
    return true;
  }
  function attach(target) {
    if (disposed || !target) return 0;
    let added = 0;
    if (target.isMaterial) {
      if (Array.isArray(target)) { for (const m of target) if (patchMaterial(m)) added += 1; }
      else if (patchMaterial(target)) added += 1;
      return added;
    }
    if (target.isMesh) {
      const ms = Array.isArray(target.material) ? target.material : [target.material];
      for (const m of ms) if (patchMaterial(m)) added += 1;
      return added;
    }
    if (typeof target.traverse === 'function') {
      target.traverse((obj) => {
        if (obj && obj.isMesh && obj.material) {
          const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of ms) if (patchMaterial(m)) added += 1;
        }
      });
    }
    return added;
  }
  function detach(target) {
    if (!target) return 0;
    let removed = 0;
    if (target.isMaterial) return unpatchMaterial(target) ? 1 : 0;
    if (target.isMesh) {
      const ms = Array.isArray(target.material) ? target.material : [target.material];
      for (const m of ms) if (unpatchMaterial(m)) removed += 1;
      return removed;
    }
    if (typeof target.traverse === 'function') target.traverse((obj) => { if (obj.isMesh && obj.material) { const ms = Array.isArray(obj.material) ? obj.material : [obj.material]; for (const m of ms) if (unpatchMaterial(m)) removed += 1; } });
    return removed;
  }
  function setType(t) { if (disposed || UAL_ENCHANT_TYPES.indexOf(t) < 0) return state.type; state.type = t; setPalette(t); return state.type; }
  function setGrade(g) { if (disposed || UAL_ENCHANT_GRADE_INTENSITY[g] === undefined) return state.grade; state.grade = g; refreshIntensity(); return state.grade; }
  function setIntensity(m) { if (disposed || !isNum(m)) return U.uEnchIntensity.value; state.intensityMul = clamp(m, 0, 3); refreshIntensity(); return U.uEnchIntensity.value; }
  function setVisible(v) { state.visible = v !== false; refreshIntensity(); return state.visible; }
  function update(dt) { if (disposed) return state.time; const d = clamp(isNum(dt) ? dt : 0, 0, 0.25); state.time += d * state.speed; U.uEnchTime.value = state.time; return state.time; }
  function seek(t) { if (disposed) return state.time; state.time = isNum(t) ? Math.max(0, t) : 0; U.uEnchTime.value = state.time; return state.time; }
  function getState() {
    return Object.freeze({
      type: state.type, typeId: U.uEnchType.value, grade: state.grade, intensityMul: state.intensityMul,
      effectiveIntensity: U.uEnchIntensity.value, speed: state.speed, rimPower: state.rimPower, seed: state.seed,
      time: state.time, attached: records.size, compiles: compileCount, visible: state.visible, disposed,
    });
  }
  function stats() { return Object.freeze({ attached: records.size, compiles: compileCount, disposed, time: state.time, effectiveIntensity: U.uEnchIntensity.value }); }
  function dispose() {
    if (report) return report;
    disposed = true;
    let restored = 0;
    for (const m of Array.from(records.keys())) if (unpatchMaterial(m)) restored += 1;
    report = Object.freeze({ module: MODULE_ID, kind: 'weapon_enchant', disposed: true, restored, remainingAttached: records.size, secondIdentical: true, isDisposed: true });
    return report;
  }
  return { U, attach, detach, setType, setGrade, setIntensity, setVisible, update, seek, getState, getStats: getState, stats, dispose, isDisposed: () => report !== null };
}

/* ════════════════════════ 4. 무기 속성 궤적 1드로우콜 가산 리본 ════════════════════════ */
const TRAIL_VERT = `
varying vec2 vTrailUv;
void main() {
  vTrailUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const TRAIL_FRAG = `
precision highp float;
uniform float uTime;
uniform float uIntensity;
uniform float uSeed;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec2 vTrailUv;
float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), f.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float u = vTrailUv.x, v = vTrailUv.y;
  float edge = sin(u * 3.14159);
  float n = tNoise(vec2(v * 9.0 - uTime * 2.4, u * 3.0 + uSeed * 0.37));
  float n2 = tNoise(vec2(v * 21.0 - uTime * 4.7, u * 7.0 + 4.0));
  float streaks = smoothstep(0.25, 0.85, n * 0.65 + n2 * 0.5);
  float head = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.72, 1.0, u));
  float flick = 0.72 + 0.28 * sin(uTime * 9.0 + uSeed + v * 12.0);
  float a = edge * pow(max(streaks, 0.001), 1.35) * head * flick;
  vec3 col = mix(uColorA, uColorB, clamp(streaks * (0.6 + 0.4 * u), 0.0, 1.0));
  gl_FragColor = vec4(col * uIntensity * (0.55 + 0.9 * a), a * 0.92);
}
`;

export function createEnchantTrailV49(THREE, opts) {
  const o = opts || {};
  if (!o.geometry) throw new TypeError('createEnchantTrailV49: geometry 가 필요합니다');
  const type = UAL_ENCHANT_TYPES.indexOf(o.type) >= 0 ? o.type : 'fire';
  const pal = UAL_ENCHANT_PALETTE[type];
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uIntensity: { value: numRange(o.intensity, 0, 4, 1.35) }, uSeed: { value: isNum(o.seed) ? o.seed : 3 },
      uColorA: { value: new THREE.Color().fromArray(hexLinear(pal.A)) }, uColorB: { value: new THREE.Color().fromArray(hexLinear(pal.B)) },
    },
    vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(o.geometry, material);
  mesh.name = o.name || ('enchant_trail_' + type);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  let time = 0, disposed = false;
  function update(dt) { if (disposed) return time; time += clamp(isNum(dt) ? dt : 0, 0, 0.25) * numRange(o.speed, 0.1, 4, 1); material.uniforms.uTime.value = time; return time; }
  function seek(t) { time = isNum(t) ? Math.max(0, t) : 0; material.uniforms.uTime.value = time; return time; }
  function setType(t) {
    if (disposed || UAL_ENCHANT_TYPES.indexOf(t) < 0) return;
    const p = UAL_ENCHANT_PALETTE[t]; const a = hexLinear(p.A), b = hexLinear(p.B);
    material.uniforms.uColorA.value.setRGB(a[0], a[1], a[2]); material.uniforms.uColorB.value.setRGB(b[0], b[1], b[2]);
  }
  function setIntensity(v) { if (!disposed && isNum(v)) material.uniforms.uIntensity.value = clamp(v, 0, 4); }
  function dispose() {
    if (disposed) return { disposed: true };
    disposed = true;
    if (mesh.parent) mesh.parent.remove(mesh);
    o.geometry.dispose(); material.dispose();
    return { disposed: true, module: MODULE_ID, kind: 'enchant_trail' };
  }
  return { mesh, material, geometry: o.geometry, update, seek, setType, setIntensity, dispose, isDisposed: () => disposed };
}

export default Object.freeze({
  MODULE_ID, MODULE_VERSION, R147_REVISION,
  rotateByQuatV49, sampleGustV49, clampConeDirV49,
  createClothChainFallbackV49, createSkinnedClothMeshFallbackV49,
  UAL_ENCHANT_TYPES, UAL_ENCHANT_TYPE_IDS, UAL_ENCHANT_PALETTE, UAL_ENCHANT_GRADE_INTENSITY,
  injectEnchantVertex, injectEnchantFragment, createWeaponEnchantFallbackV49, createEnchantTrailV49,
});
