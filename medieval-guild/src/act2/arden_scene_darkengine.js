/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴 외성 대도시 · 내성 성채 1차 씬
   arden_scene_darkengine.js  (2026-12-28 · 신규 격리 모듈 · 기존 act1.html 0줄 충돌)

   구성
     ① 내성 성채   : castle_kit_darkengine createCastleComposition (ironclad · 아덴 왕실 색 보정)
                     · 깊은 석재 해자(환상) · 쇠사슬 목조 도개교(평시 하강 t=0.35) · 문짝 닫힘
                     · 쇠창살(portcullis)은 키트 것 숨김 → b25-arden-portcullis GLB 로 내려진 상태
                     · 오른쪽 성벽 밑 지하수로 출구 = b25-arden-waterway-grate (녹슨 쇠창살)
     ② 외성 대도시 : 운하(해자와 연결되는 도시 수로) + b25 아치 인도교 2기 · 나룻배
                     + 반목조 가옥 24채(다크엔진 절차 PBR 배치) + 노점·가로등·게시판·여관 간판·대장간·수레
                     + 시장 광장 · 외성 성벽 · 남문 · 경비병(경비대장·석궁병)·학자
     ③ 반환 API   : group · ready(Promise) · update(dt) · colliders · pois · anchors · stats · dispose
   좌표 정본: notes/darksalt-world-coords.md — arden_outer(+6,0,0) 남쪽(+Z) = 외성 대도시, 북쪽(−Z) = 내성 해자·성문.
   ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCastleComposition, CASTLE_STANDARD } from './castle_kit_darkengine.js';

export const MODULE_ID = 'arden_scene_darkengine';
export const MODULE_VERSION = '1.0.0';

/* ── 단일 배치 기준표 (초안 좌표 → QA·미니맵·충돌이 같은 표를 읽는다) ── */
export const ARDEN_LAYOUT = Object.freeze({
  groundY: 0.30,
  city: Object.freeze({ x0: -56, x1: 56, z0: 35.55, z1: 102 }),
  canal: Object.freeze({ x: 19, half: 3.1, waterY: -1.25, bedY: -2.2, wallY: -2.75 }),
  bridges: Object.freeze([48, 64]),
  bridgeLength: 6.8, bridgeWidth: 2.49,
  plaza: Object.freeze({ x: -13, z: 58, w: 20, d: 18 }),
  gate: Object.freeze({ x: 0, z: 20.2, front: 23.4, stopZ: 24.55, bridgeTip: 35.9 }),
  waterway: Object.freeze({ x: 19, z: 27.55, headwallZ0: 25.6, headwallZ1: 26.8 }),
  spawn: Object.freeze({ x: 0, z: 74, yaw: Math.PI }),
  island: Object.freeze({ halfW: 30.5, halfD: 25.5, r: 7.0, moatW: 10 })
});

const G = ARDEN_LAYOUT.groundY;
const B25 = './assets/models/batch25/';
const B24 = './assets/models/batch24/';

/* ═════════════════════════════════════════════════════════════════════════════
   1. 지오메트리 헬퍼 (미터 UV · 비인덱스 병합 배처)
   ═════════════════════════════════════════════════════════════════════════════ */
function scaleBoxUV(g, w, h, d) {
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4);
    uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
  }
  return g;
}
function boxG(w, h, d) { return scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d); }
function scaleCylUV(g, r, h) {
  const uv = g.attributes.uv; const circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function cylG(rt, rb, h, seg = 12) { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1); return scaleCylUV(g, Math.max(rt, rb), h); }
function coneG(r, h, seg = 12) { const g = new THREE.ConeGeometry(r, h, seg); return scaleCylUV(g, r, Math.hypot(r, h)); }

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1);
function trsM(x, y, z, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _v.set(x, y, z);
  return new THREE.Matrix4().compose(_v, _q, _s1);
}

class Batch {
  constructor(mats, name) { this.mats = mats; this.name = name; this.geos = {}; this.count = 0; }
  push(key, geo, M) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (M) g.applyMatrix4(M);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    (this.geos[key] || (this.geos[key] = [])).push(g);
    this.count += 1;
  }
  add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { this.push(key, geo, trsM(x, y, z, rx, ry, rz)); }
  finalize() {
    const group = new THREE.Group(); group.name = this.name;
    let tris = 0;
    for (const key of Object.keys(this.geos)) {
      const list = this.geos[key];
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mat = this.mats[key] || this.mats.stone;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = this.name + ':' + key;
      mesh.castShadow = true; mesh.receiveShadow = true;
      tris += merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3;
      group.add(mesh);
    }
    this.geos = {};
    group.userData.tris = Math.round(tris);
    return group;
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   2. 반목조 가옥 절차 생성기 (아덴 외성 · 다크엔진 PBR 재질 재사용)
   ── 석조 1층 + 내민 2층 반목조 + 박공 슬레이트 지붕 + 굴뚝 + 따뜻한 창문
   ═════════════════════════════════════════════════════════════════════════════ */
function rnd(seed) { const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); }

function addHouse(batch, def) {
  const { x, z, ry } = def;
  const w = def.w ?? 7.4, d = def.d ?? 6.4, h1 = def.h1 ?? 3.0, h2 = def.h2 ?? 2.45, roofH = def.roofH ?? 3.0;
  const sd = def.seed ?? 1;
  const Mh = trsM(x, G, z, 0, ry, 0);
  const add = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => {
    batch.push(key, geo, new THREE.Matrix4().multiplyMatrices(Mh, trsM(lx, ly, lz, rx, ry2, rz)));
  };
  /* ① 석조 1층 + 기단 */
  add('stone', boxG(w, h1, d), 0, h1 / 2, 0);
  add('trim', boxG(w + 0.26, 0.55, d + 0.26), 0, 0.275, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('trim', boxG(0.52, h1, 0.52), sx * (w / 2), h1 / 2, sz * (d / 2));
  /* ② 층간 내민 들보 */
  const w2 = w + 0.46, d2 = d + 0.46, y2 = h1 + 0.16;
  add('trim', boxG(w2 + 0.14, 0.3, d2 + 0.14), 0, h1 + 0.07, 0);
  /* ③ 반목조 2층 */
  add('plaster', boxG(w2, h2, d2), 0, y2 + h2 / 2, 0);
  // 목재 골조 — 앞뒤(z ±d2/2) · 옆(x ±w2/2)
  for (const sz of [1, -1]) {
    for (const sx of [-1, 1]) add('wood', boxG(0.24, h2, 0.18), sx * (w2 / 2 - 0.07), y2 + h2 / 2, sz * (d2 / 2 + 0.03));
    add('wood', boxG(w2, 0.22, 0.16), 0, y2 + 0.12, sz * (d2 / 2 + 0.03));
    add('wood', boxG(w2, 0.22, 0.16), 0, y2 + h2 - 0.14, sz * (d2 / 2 + 0.03));
    add('wood', boxG(0.2, h2, 0.16), 0, y2 + h2 / 2, sz * (d2 / 2 + 0.03));
    for (const sx of [-1, 1]) {
      const bx = sx * (w2 / 2 - 0.62);
      add('wood', boxG(0.14, h2 * 1.08, 0.13), bx, y2 + h2 / 2, sz * (d2 / 2 + 0.07), 0, 0, sx * 0.52);
    }
  }
  for (const sx of [1, -1]) {
    add('wood', boxG(0.16, 0.22, d2), sx * (w2 / 2 + 0.03), y2 + 0.12, 0);
    add('wood', boxG(0.16, 0.22, d2), sx * (w2 / 2 + 0.03), y2 + h2 - 0.14, 0);
    add('wood', boxG(0.16, h2, 0.2), sx * (w2 / 2 + 0.03), y2 + h2 / 2, 0);
    for (const sz of [-1, 1]) add('wood', boxG(0.15, h2, 0.2), sx * (w2 / 2 + 0.03), y2 + h2 / 2, sz * (d2 / 2 - 0.06));
  }
  /* ④ 박공 벽 (삼각 plaster) + 박공 목재 */
  {
    const tri = new THREE.Shape();
    tri.moveTo(-d2 / 2, 0); tri.lineTo(d2 / 2, 0); tri.lineTo(0, roofH); tri.closePath();
    const gb = new THREE.ExtrudeGeometry(tri, { depth: w2 - 0.04, bevelEnabled: false, curveSegments: 1 });
    gb.rotateY(Math.PI / 2); gb.translate(-(w2 - 0.04) / 2, y2 + h2, 0);
    add('plaster', gb, 0, 0, 0);
    // 박공 벽(±X 면) 목재 — 중앙 수직 기둥 + 처마 경사 서까래(지붕 경사면과 같은 방향)
    {
      const sl = Math.atan2(roofH, d2 / 2), len = Math.hypot(roofH, d2 / 2) - 0.15;
      for (const sx of [-1, 1]) {
        add('wood', boxG(0.16, roofH - 0.22, 0.15), sx * (w2 / 2 + 0.05), y2 + h2 + (roofH - 0.22) / 2, 0);
        for (const sz of [-1, 1]) {
          add('wood', boxG(0.16, len, 0.15), sx * (w2 / 2 + 0.05), y2 + h2 + roofH / 2 - 0.05, sz * d2 / 4, sz > 0 ? (Math.PI - sl) : -(Math.PI - sl), 0, 0);
        }
      }
    }
  }
  /* ⑤ 슬레이트 박공 지붕 2면 + 용마루 */
  const slope = Math.atan2(roofH, d2 / 2), rl = Math.hypot(roofH, d2 / 2) + 0.6;
  for (const sz of [1, -1]) add('roof', boxG(w2 + 1.05, 0.26, rl), 0, y2 + h2 + roofH / 2 - 0.08, sz * (d2 / 4 + 0.02), sz * slope, 0, 0);
  add('roof', boxG(w2 + 1.16, 0.24, 0.36), 0, y2 + h2 + roofH + 0.02, 0);
  /* ⑥ 굴뚝 */
  {
    const cx = (rnd(sd + 1) - 0.5) * w * 0.48, cz = (rnd(sd + 2) - 0.5) * d * 0.34;
    add('stone', boxG(0.72, roofH + 1.1, 0.72), cx, y2 + h2 + 0.42, cz);
    add('trim', boxG(0.9, 0.2, 0.9), cx, y2 + h2 + roofH + 1.0, cz);
  }
  /* ⑦ 창문 (1층 2 · 2층 3) + 문 */
  const fz = d / 2 + 0.02, fz2 = d2 / 2 + 0.05;
  function windowAt(ly, lx, lz, faceZ, ww = 0.86, wh = 1.0, lit = true) {
    const key = lit ? 'glass' : 'dark';
    if (faceZ) {
      add('dark', boxG(ww + 0.16, wh + 0.16, 0.1), lx, ly, lz);
      add(key, boxG(ww, wh, 0.08), lx, ly, lz + (faceZ > 0 ? 0.04 : -0.04));
      add('wood', boxG(ww + 0.34, 0.14, 0.18), lx, ly + wh / 2 + 0.12, lz);
      add('wood', boxG(ww + 0.3, 0.12, 0.22), lx, ly - wh / 2 - 0.1, lz);
      add('wood', boxG(0.08, wh, 0.12), lx, ly, lz + faceZ * 0.07);
      add('wood', boxG(ww, 0.08, 0.12), lx, ly, lz + faceZ * 0.07);
    } else {
      add('dark', boxG(0.1, wh + 0.16, ww + 0.16), lx, ly, lz);
      add(key, boxG(0.08, wh, ww), lx + faceZ * 0.04, ly, lz);
      add('wood', boxG(0.18, 0.14, ww + 0.34), lx, ly + wh / 2 + 0.12, lz);
      add('wood', boxG(0.22, 0.12, ww + 0.3), lx, ly - wh / 2 - 0.1, lz);
    }
  }
  const doorX = (rnd(sd + 3) - 0.5) * Math.max(0.5, w - 3.6);
  for (const sx of [-1, 1]) windowAt(1.6, doorX + sx * (w * 0.3), fz + 0.02, 1, 0.85, 0.95, true);
  for (const lx of [-w2 * 0.32, 0, w2 * 0.32]) windowAt(y2 + h2 * 0.52, lx, fz2, 1, 0.78, 0.9, true);
  // 문
  add('wood', boxG(1.16, 2.1, 0.16), doorX, 1.1, fz + 0.03);
  add('trim', boxG(1.5, 0.22, 0.3), doorX, 2.24, fz + 0.06);
  for (const sx of [-1, 1]) add('trim', boxG(0.2, 2.2, 0.28), doorX + sx * 0.67, 1.1, fz + 0.06);
  add('gold', boxG(0.1, 0.1, 0.08), doorX + 0.36, 1.08, fz + 0.13);
  add('trim', boxG(1.7, 0.18, 0.62), doorX, 0.09, fz + 0.3);
  // 뒤·옆 창
  for (const lx of [-w * 0.28, w * 0.28]) windowAt(1.6, lx, -fz - 0.02, -1, 0.8, 0.9, rnd(sd + lx) > 0.4);
  for (const sx of [-1, 1]) for (const lz of [-d * 0.24, d * 0.24]) windowAt(1.6, sx * (w / 2 + 0.02), lz, -sx, 0.8, 0.9, rnd(sd + sx + lz) > 0.45);

  /* 충돌 AABB (앞쪽 계단 포함) */
  const along = Math.abs(Math.sin(ry)) > 0.5;
  const hx = (along ? d : w) / 2 + 0.45, hz = (along ? w : d) / 2 + 0.45;
  return { x1: x - hx, x2: x + hx, z1: z - hz, z2: z + hz };
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. 하늘 · 원경 · 대기 (다크엔진 황혼 금빛 지평선)
   ═════════════════════════════════════════════════════════════════════════════ */
function buildAtmosphere(scene) {
  const R = 720;
  const geo = new THREE.SphereGeometry(R, 36, 20);
  const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(0x24365c), cMid = new THREE.Color(0x6f83a4), cHor = new THREE.Color(0xf4b578), cLow = new THREE.Color(0x4d3f33);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / R;
    if (y < 0) c.copy(cHor).lerp(cLow, Math.min(1, -y * 4.0));
    else if (y < 0.22) c.copy(cHor).lerp(cMid, y / 0.22);
    else c.copy(cMid).lerp(cTop, Math.min(1, (y - 0.22) / 0.5));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.name = 'ArdenSkyDome'; sky.renderOrder = -10; scene.add(sky);

  const seg = 96, RR = 420; const rpos = [], rcol = [], ridx = [];
  const cLo = new THREE.Color(0x5a5560), cHi = new THREE.Color(0x8b8aa0);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const cx = Math.cos(a) * RR, cz = Math.sin(a) * RR - 10;
    const h = 34 + 26 * Math.abs(Math.sin(i * 0.37)) + 16 * Math.sin(a * 3.1 + 0.8) + 9 * Math.sin(a * 7.3 + 0.2);
    rpos.push(cx, -24, cz, cx, h, cz);
    rcol.push(cLo.r, cLo.g, cLo.b, cHi.r, cHi.g, cHi.b);
    if (i < seg) { const p = i * 2; ridx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
  rg.setIndex(ridx); rg.computeVertexNormals();
  const ridge = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide }));
  ridge.name = 'ArdenDistantRidge'; scene.add(ridge);

  const far = new THREE.Mesh(new THREE.CircleGeometry(900, 48), new THREE.MeshBasicMaterial({ color: 0x4d5a44, fog: true }));
  far.rotation.x = -Math.PI / 2; far.position.set(0, -3.2, 20); far.name = 'ArdenFarGround'; scene.add(far);
}

/* ── 아덴 왕실 청금 문장 배너 텍스처 (ironclad 기본 흑색 문장 덮어쓰기) ── */
function makeArdenBannerTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const x = cv.getContext('2d');
  const grd = x.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#22386a'); grd.addColorStop(0.55, '#1b2e59'); grd.addColorStop(1, '#152449');
  x.fillStyle = grd; x.fillRect(0, 0, 128, 236);
  // 아래 끝 프린지(찢어진 삼각)
  x.beginPath(); x.moveTo(0, 236); x.lineTo(128, 236); x.lineTo(128, 256);
  for (let i = 0; i < 5; i++) { x.lineTo(128 - (i + 0.5) * 25.6, 244); x.lineTo(128 - (i + 1) * 25.6, 256); }
  x.closePath(); x.fillStyle = '#152449'; x.fill();
  // 금장 테두리
  x.strokeStyle = '#e2b453'; x.lineWidth = 7; x.strokeRect(5, 5, 118, 226);
  x.strokeStyle = 'rgba(226,180,83,0.55)'; x.lineWidth = 2; x.strokeRect(14, 14, 100, 208);
  // 왕실 문장 — 왕관 + 수직 검 + 날개
  x.fillStyle = '#e9bd5c'; x.strokeStyle = '#e9bd5c';
  x.beginPath(); x.moveTo(40, 78); x.lineTo(46, 52); x.lineTo(56, 68); x.lineTo(64, 44); x.lineTo(72, 68); x.lineTo(82, 52); x.lineTo(88, 78); x.closePath(); x.fill();
  x.fillRect(42, 80, 44, 8);
  x.lineWidth = 5; x.beginPath(); x.moveTo(64, 96); x.lineTo(64, 186); x.stroke();
  x.lineWidth = 4; x.beginPath(); x.moveTo(46, 108); x.lineTo(64, 122); x.lineTo(82, 108); x.stroke();
  x.lineWidth = 3; x.beginPath(); x.arc(64, 95, 5, 0, Math.PI * 2); x.stroke();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

/* ═════════════════════════════════════════════════════════════════════════════
   4. createArdenWorld
   ═════════════════════════════════════════════════════════════════════════════ */
export function createArdenWorld(opts = {}) {
  const group = new THREE.Group(); group.name = 'ArdenWorld';
  buildAtmosphere(opts.scene || group);

  /* ── ① 내성 성채 (castle kit · ironclad → 아덴 왕실 색 보정) ── */
  const comp = createCastleComposition({ style: 'ironclad', seed: 0x0a2de2, barracks: 2, stakes: false });
  comp.group.position.set(0, 0, 0);
  group.add(comp.group);
  const iron = comp.stylePacks.ironclad.materials;
  const royal = comp.stylePacks.royal.materials;
  // 도시 지면·지붕용 — 이끼 월드 셰이더 훅 없는 평면 재질(짙은 초록 얼룩 제거) + 슬레이트 지붕을 따뜻한 흙빛 슬레이트로
  const plainMat = (src, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ map: src.map || null, bumpMap: src.bumpMap || null, bumpScale: src.bumpScale ?? 1, roughness: src.roughness ?? 0.9, metalness: src.metalness ?? 0, ...extra });
    m.name = (src.name || 'mat') + '_city';
    return m;
  };
  const cityMats = Object.assign({}, royal, {
    cobble: plainMat(royal.cobble, { roughness: 0.95, color: 0xc9b89e }),
    trim: plainMat(royal.trim, { roughness: 0.9, color: 0xc7b497 }),
    base: plainMat(royal.base, { roughness: 0.95, color: 0xd2c2a6 }),
    roof: plainMat(royal.roof, { color: 0xc7b399, roughness: 0.8 }),
    plaster: plainMat(royal.plaster, { color: 0xf0e2c8 })
  });
  // 해자·운하 물빛 — 정본 시안의 청록빛 수로
  comp.env.waterMat.color.setHex(0x3d7f92); comp.env.waterMat.roughness = 0.1; comp.env.waterMat.opacity = 0.94; comp.env.waterMat.needsUpdate = true;
  // 화강암 → 아덴의 따뜻한 회색 석재: 절차 텍스처를 자체 발광 0.44 로 끌어올림
  for (const k of ['stone', 'trim', 'base', 'roof', 'plank', 'wood', 'cobble', 'plaster']) {
    const m = iron[k]; if (!m) continue;
    m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map || null; m.emissiveIntensity = 0.44;
    m.needsUpdate = true;
  }
  const ardenBannerTex = makeArdenBannerTexture();
  iron.banner.map = ardenBannerTex; iron.banner.needsUpdate = true;
  iron.gold.color.setHex(0xe2b453);
  // 성문: 도개교 하강(t=0.35) · 문짝 닫힘 · 키트 쇠살문은 숨김 → b25-arden-portcullis GLB 사용
  comp.setGate(0.35, { immediate: true });
  const gate = comp.assemblies.ironclad.gate;
  gate.portcullis.visible = false;

  /* ── ② 해자 환경 정리 — 도시 영역 평탄화 + 운하 도랑 파기 ── */
  const env = comp.env;
  {
    const tg = env.terrain.geometry; const pa = tg.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), z = pa.getZ(i);
      if (z <= 34.8) continue;   // 해자(z<35.5)는 원래 지형·수면 유지
      const t = THREE.MathUtils.smoothstep(z, 34.8, 35.4);
      let flat = 0.10;
      const ax = Math.abs(x - 19);
      if (z > 35.0) {
        if (ax < 4.3) flat = -2.78;   // 운하 도랑
        else if (ax < 5.1) flat = 0.10 + (-2.78 - 0.10) * (1 - (ax - 4.3) / 0.8) * 0.55;
      }
      pa.setY(i, THREE.MathUtils.lerp(pa.getY(i), flat, t));
    }
    pa.needsUpdate = true; tg.computeVertexNormals(); tg.computeBoundingSphere();
    // 도시 반경 수목·바위 정리(도개교 앞 조망 확보)
    for (const ch of env.group.children.slice()) {
      if (!ch.name) continue;
      if (ch.name.startsWith('CastleTree') || ch.name.startsWith('CastleRock')) {
        if (ch.position.z > 33.5) ch.visible = false;
      }
    }
  }

  /* ── ③ 외성 도시 지형 · 운하 호안 · 가도 · 광장 · 가옥 · 외성벽 (병합 배처) ── */
  const B = new Batch(cityMats, 'ArdenCity');
  const L = ARDEN_LAYOUT;
  const C = L.canal;
  const colliders = [];

  // 도시 조약돌 바닥 (운하 좌우 슬래브)
  B.add('cobble', boxG(15.8 - (-56), 0.6, L.city.z1 - 35.55), -20.1, G - 0.3, (L.city.z1 + 35.55) / 2);
  B.add('cobble', boxG(56 - 22.2, 0.6, L.city.z1 - 35.55), 39.1, G - 0.3, (L.city.z1 + 35.55) / 2);
  // 운하 호안 석벽 + 갓돌 + 바닥
  B.add('base', boxG(0.65, 2.95, L.city.z1 - 35.55), 16.125, -1.17, (L.city.z1 + 35.55) / 2);
  B.add('base', boxG(0.65, 2.95, L.city.z1 - 35.55), 21.875, -1.17, (L.city.z1 + 35.55) / 2);
  B.add('trim', boxG(1.0, 0.16, L.city.z1 - 35.5), 16.2, 0.39, (L.city.z1 + 35.5) / 2);
  B.add('trim', boxG(1.0, 0.16, L.city.z1 - 35.5), 21.8, 0.39, (L.city.z1 + 35.5) / 2);
  B.add('base', boxG(5.2, 1.0, L.city.z1 - 35.55), 19, -2.7, (L.city.z1 + 35.55) / 2);
  // 주 도로 (남문→도개교) · 십자 거리 2 · 광장
  B.add('trim', boxG(6.6, 0.04, L.city.z1 - 36.0), 0, G + 0.015, (L.city.z1 + 36.0) / 2);
  for (const bz of L.bridges) {
    B.add('trim', boxG(16.1 - (-56), 0.04, 4.4), (-56 + 16.1) / 2, G + 0.015, bz);
    B.add('trim', boxG(56 - 21.9, 0.04, 4.4), (56 + 21.9) / 2, G + 0.015, bz);
  }
  B.add('trim', boxG(L.plaza.w, 0.05, L.plaza.d), L.plaza.x, G + 0.02, L.plaza.z);
  // 광장 테두리 석단
  for (const [px, pz, pw, pd] of [
    [L.plaza.x, L.plaza.z - L.plaza.d / 2, L.plaza.w + 0.5, 0.42], [L.plaza.x, L.plaza.z + L.plaza.d / 2, L.plaza.w + 0.5, 0.42],
    [L.plaza.x - L.plaza.w / 2, L.plaza.z, 0.42, L.plaza.d + 0.5], [L.plaza.x + L.plaza.w / 2, L.plaza.z, 0.42, L.plaza.d + 0.5]
  ]) B.add('base', boxG(pw, 0.14, pd), px, G + 0.06, pz);
  // 운하 동·서 호안 계단 (물가 계단)
  for (const [sx, sz, sry] of [[16.5, 56, 0], [21.5, 72, Math.PI]]) {
    for (let i = 0; i < 4; i++) B.add('trim', boxG(0.5, 0.24, 1.7), sx + (sry ? -1 : 1) * i * 0.0, G - 0.16 - i * 0.3, sz + (sry ? -1 : 1) * i * 0.55);
  }

  /* 가옥 24채 */
  const houses = [];
  const addH = (x, z, ry, w, d, extra = {}) => {
    const idx = houses.length + 1;
    const c = addHouse(B, { x, z, ry, w, d, seed: idx * 7.13, ...extra });
    houses.push({ x, z, ry, w, d, ...c }); colliders.push(c);
  };
  // 서측 바깥 줄 (동향)
  for (const z of [40.5, 48.5, 56.5, 64.5, 72.5, 80.5, 89.5]) addH(-31.2, z, Math.PI / 2, 7.3, 6.6);
  // 서측 도로변 줄 (동향) — 광장 구간 비움
  for (const z of [40.0, 73.0, 80.8, 88.6]) addH(-9.8, z, Math.PI / 2, 7.1, 6.4);
  // 도로~운하 사이 줄 (서향) — 성문 조망을 위해 북쪽(운하 입구)은 시장 거리로 비움
  for (const z of [72.8, 80.4, 88.0, 95.2]) addH(9.8, z, -Math.PI / 2, 7.1, 6.2);
  // 운하 동쪽 호안 줄 (서향) — 55.2 는 여관(대형)
  addH(29.2, 39.6, -Math.PI / 2, 6.6, 6.4);
  addH(29.4, 55.2, -Math.PI / 2, 8.6, 7.6, { h1: 3.2, h2: 2.7, roofH: 3.3 });
  for (const z of [71.4, 78.6, 85.8, 93.0]) addH(29.2, z, -Math.PI / 2, 7.0, 6.4);
  // 동측 바깥 줄 (서향)
  for (const z of [58.0, 86.0]) addH(47.4, z, -Math.PI / 2, 7.4, 6.6);

  /* 외성 성벽 (서·동·남) + 모서리 망루 + 남문 */
  function crenelRun(cx, cz, len, ry, h = 4.2, thick = 1.1) {
    const alongX = Math.abs(Math.sin(ry)) < 0.5;
    const w = alongX ? len : thick, d = alongX ? thick : len;
    B.add('stone', boxG(w, h, d), cx, G + h / 2, cz, 0, ry, 0);
    B.add('trim', boxG(w + (alongX ? 0 : 0.24), 0.24, d + (alongX ? 0.24 : 0)), cx, G + h + 0.12, cz, 0, ry, 0);
    const n = Math.floor(len / 1.7);
    for (let i = 0; i < n; i++) {
      const off = -len / 2 + (i + 0.5) * (len / n);
      B.add('stone', boxG(alongX ? 0.85 : thick, 0.8, alongX ? thick : 0.85), cx + (alongX ? off : 0), G + h + 0.64, cz + (alongX ? 0 : off));
    }
  }
  crenelRun(-56.5, 69.2, 66.5, Math.PI / 2); colliders.push({ x1: -57.4, x2: -55.6, z1: 35.6, z2: 102.5 });
  crenelRun(56.5, 69.2, 66.5, Math.PI / 2); colliders.push({ x1: 55.6, x2: 57.4, z1: 35.6, z2: 102.5 });
  crenelRun(-30.3, 102.5, 51.6, 0); colliders.push({ x1: -56.5, x2: -4.2, z1: 101.8, z2: 103.2 });
  crenelRun(30.3, 102.5, 51.6, 0); colliders.push({ x1: 4.2, x2: 56.5, z1: 101.8, z2: 103.2 });
  colliders.push({ x1: -4.4, x2: 4.4, z1: 101.8, z2: 103.4 }); // 남문(닫힘)
  // 모서리·남문 망루
  for (const [tx, tz] of [[-56.5, 37.2], [56.5, 37.2], [-56.5, 102.5], [56.5, 102.5]]) {
    B.add('stone', boxG(6.4, 8.4, 6.4), tx, G + 4.2, tz);
    B.add('trim', boxG(6.9, 0.3, 6.9), tx, G + 8.5, tz);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      B.add('stone', boxG(1.3, 1.0, 1.3), tx + s * 2.5, G + 9.2, tz + (i - 1.5) * 1.5);
      B.add('stone', boxG(1.3, 1.0, 1.3), tx + (i - 1.5) * 1.5, G + 9.2, tz + s * 2.5);
    }
    B.add('roof', coneG(4.9, 3.4, 4), tx, G + 11.5, tz, 0, Math.PI / 4, 0);
  }
  for (const sx of [-1, 1]) {
    B.add('stone', boxG(5.6, 9.0, 5.6), sx * 7.2, G + 4.5, 102.5);
    B.add('trim', boxG(6.1, 0.32, 6.1), sx * 7.2, G + 9.1, 102.5);
    for (let i = 0; i < 4; i++) B.add('stone', boxG(1.1, 0.95, 1.1), sx * 7.2 + (i - 1.5) * 1.4, G + 9.75, 102.5 + 2.2);
    B.add('roof', coneG(4.3, 3.0, 4), sx * 7.2, G + 11.9, 102.5, 0, Math.PI / 4, 0);
  }
  // 남문 문루 + 닫힌 나무 문짝
  B.add('stone', boxG(9.4, 1.6, 2.6), 0, G + 5.9, 102.5);
  B.add('wood', boxG(7.2, 4.8, 0.4), 0, G + 2.5, 102.3);
  for (const sx of [-2.2, 0, 2.2]) B.add('iron', boxG(0.22, 4.8, 0.5), sx, G + 2.5, 102.1);
  for (const sy of [1.0, 2.5, 4.0]) B.add('iron', boxG(7.2, 0.2, 0.5), 0, G + sy, 102.1);

  /* 성벽 위 깃발(아덴 청금) */
  for (const [fx, fz] of [[-7.2, 102.0], [7.2, 102.0], [-56.2, 36.9], [56.2, 36.9]]) {
    B.add('wood', cylG(0.08, 0.1, 3.8, 6), fx, G + 11.4 + 1.9, fz);
    B.add('banner', (() => { const p = new THREE.PlaneGeometry(1.5, 2.6, 1, 1); return p; })(), fx + 0.8, G + 11.4 + 2.2, fz + 0.12);
  }

  const cityGroup = B.finalize(); group.add(cityGroup);

  /* ── ④ 지하수로 출구 (해자 안쪽 기슭 · 녹슨 쇠창살) — 절차 석조 + b25 GLB ── */
  {
    const HB = new Batch(iron, 'WaterwayPortal');
    const ww = L.waterway;
    // 머리벽 + 좌우 날개벽
    HB.add('base', boxG(7.6, 6.4, 1.3), ww.x, -1.7 + 3.2, 26.2);
    HB.add('trim', boxG(8.1, 0.3, 1.6), ww.x, 4.62, 26.2);
    for (const sx of [-1, 1]) {
      HB.add('trim', boxG(1.0, 5.6, 2.6), ww.x + sx * 3.55, 0.1, 27.0);
      HB.add('base', boxG(0.4, 5.6, 0.4), ww.x + sx * 4.15, 0.0, 28.1);
    }
    // 어둠 구멍(뒤)
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3.4), new THREE.MeshBasicMaterial({ color: 0x05060a }));
    hole.position.set(ww.x, 0.25, 26.9); hole.name = 'WaterwayDarkMouth'; group.add(hole);
    const hg = HB.finalize(); group.add(hg);
  }

  /* ── ④b 도시 가로수 — 성채 조경 라이브러리(nature_darkengine) 재사용 ── */
  {
    const lib = env.library;
    const treeSpots = [
      ['oak', 13.9, 41.0, 0.78], ['birch', 24.3, 43.8, 0.80], ['willow', 24.0, 50.8, 0.72],
      ['oak', 14.0, 70.8, 0.72], ['birch', 24.1, 80.6, 0.78], ['oak', -25.7, 52.3, 0.84],
      ['birch', -25.5, 68.3, 0.78], ['oak', 3.6, 44.0, 0.66], ['birch', -3.8, 90.6, 0.74],
      ['willow', 13.9, 96.0, 0.80], ['oak', 34.3, 63.2, 0.84], ['birch', 40.8, 72.6, 0.78]
    ];
    for (const [sp, x, z, sc] of treeSpots) {
      const base = lib && lib.species && lib.species[sp]; if (!base) continue;
      const tree = lib.build(sp, { position: [x, G - 0.05, z], height: base.height * sc, yaw: (x * 1.3 + z * 0.7) % 6.28, tiltX: 0.02, tiltZ: 0.015 });
      tree.name = 'CityTree:' + sp + ':' + x + ':' + z; group.add(tree);
    }
  }

  /* ── ⑤ b25/b24 GLB 2막 소품·NPC 배치표 ── */
  const glbDefs = {
    'bridge': { url: B25 + 'b25-arden-canal-wooden-bridge-sf3d.glb', tris: 18200 },
    'grate': { url: B25 + 'b25-arden-waterway-grate-sf3d.glb', tris: 38368 },
    'portcullis': { url: B25 + 'b25-arden-portcullis-sf3d.glb', tris: 27560 },
    'stallRed': { url: B25 + 'b25-arden-market-stall-red-sf3d.glb', tris: 57168 },
    'stallBlue': { url: B25 + 'b25-arden-market-stall-blue-sf3d.glb', tris: 51772 },
    'lantern': { url: B25 + 'b25-arden-street-lantern-post-sf3d.glb', tris: 6400 },
    'board': { url: B25 + 'b25-arden-mercenary-notice-board-sf3d.glb', tris: 21752 },
    'innSign': { url: B25 + 'b25-arden-guild-inn-sign-sf3d.glb', tris: 17672 },
    'forge': { url: B25 + 'b25-arden-forge-anvil-hearth-sf3d.glb', tris: 27788 },
    'boat': { url: B25 + 'b25-arden-canal-mooring-boat-sf3d.glb', tris: 22992 },
    'chainPost': { url: B25 + 'b25-arden-drawbridge-chain-post-sf3d.glb', tris: 26232 },
    'cart': { url: B25 + 'b25-arden-wooden-cargo-cart-sf3d.glb', tris: 25276 },
    'captain': { url: B24 + 'b24-arden-captain-sf3d.glb', tris: 20728 },
    'guard': { url: B24 + 'b24-arden-crossbow-guard-sf3d.glb', tris: 15100 },
    'scholar': { url: B24 + 'b24-arden-scholar-sf3d.glb', tris: 15744 },
    'banner': { url: B24 + 'b24-arden-banner-stand-sf3d.glb', tris: 8744 }
  };

  /* instances: {key, x, z, y?, h?(높이 m) | w?(너비 m), face?(앞면 방향 rad, 0=+Z), rotY?, sink?, collide?} */
  const instances = [
    // 운하 인도교 2기 (길이 6.8m)
    { key: 'bridge', x: 19, z: 48, w: 6.8, y: 0.33, rotY: 0 },
    { key: 'bridge', x: 19, z: 64, w: 6.8, y: 0.33, rotY: 0 },
    // 성문 쇠창살(내려진 상태)
    { key: 'portcullis', x: 0, z: 22.85, w: 4.3, y: 0.24, face: 0 },
    // 지하수로 녹슨 쇠창살 (해자 기슭)
    { key: 'grate', x: 19, z: 27.65, w: 4.5, y: -1.78, face: 0 },
    // 도개교 권양기 2기 (외성 쪽 교두)
    { key: 'chainPost', x: -5.3, z: 36.5, h: 1.9, y: G, face: 0 },
    { key: 'chainPost', x: 5.3, z: 36.5, h: 1.9, y: G, face: 0 },
    // 도개교 교두 아덴 왕실 깃발 거치대 2기
    { key: 'banner', x: -7.4, z: 38.2, h: 3.0, y: G, face: 0.35, collide: [0.5, 0.5] },
    { key: 'banner', x: 7.4, z: 38.2, h: 3.0, y: G, face: -0.35, collide: [0.5, 0.5] },
    // 시장 노점 (광장)
    { key: 'stallRed', x: -16.6, z: 52.4, w: 2.7, face: Math.PI / 2, collide: [1.4, 1.3] },
    { key: 'stallBlue', x: -17.0, z: 58.4, w: 2.6, face: Math.PI / 2, collide: [1.4, 1.3] },
    { key: 'stallRed', x: -10.4, z: 62.8, w: 2.7, face: Math.PI / 2, collide: [1.4, 1.3] },
    // 가로등 6기
    { key: 'lantern', x: -4.9, z: 43.5, h: 3.5, face: 0 },
    { key: 'lantern', x: -4.9, z: 60.5, h: 3.5, face: 0 },
    { key: 'lantern', x: -4.9, z: 77.0, h: 3.5, face: 0 },
    { key: 'lantern', x: 4.9, z: 68.6, h: 3.5, face: Math.PI },
    { key: 'lantern', x: 23.4, z: 56.5, h: 3.5, face: Math.PI / 2 },
    { key: 'lantern', x: 23.4, z: 72.5, h: 3.5, face: Math.PI / 2 },
    // 게시판 · 여관 간판 · 대장간 · 수레
    { key: 'board', x: -5.6, z: 57.2, h: 2.4, face: Math.PI / 2, collide: [1.3, 0.9] },
    { key: 'innSign', x: 25.0, z: 53.8, h: 2.8, face: -Math.PI / 2, collide: [0.7, 0.7] },
    { key: 'forge', x: -17.4, z: 68.6, w: 2.7, face: 0, collide: [1.3, 1.1] },
    { key: 'cart', x: 5.4, z: 57.6, w: 2.8, face: -1.9, collide: [1.5, 1.2] },
    // 나룻배 — 정박 1 + 유람 1(동적)
    { key: 'boat', x: 17.7, z: 42.0, h: 1.5, y: -1.72, rotY: Math.PI / 2 + 0.06, name: 'MooredBoat' },
    { key: 'boat', x: 20.2, z: 78.0, h: 1.5, y: -1.72, rotY: Math.PI / 2, name: 'FerryBoat', dynamic: true }
  ];
  // NPC — 성문 경비대장·석궁병 2·학자
  instances.push(
    { key: 'captain', x: 3.1, z: 36.3, h: 1.9, face: 0.15, name: 'GateCaptain', collide: [0.45, 0.45] },
    { key: 'guard', x: -3.2, z: 36.1, h: 1.88, face: 0, name: 'GateGuardL', collide: [0.4, 0.4] },
    { key: 'guard', x: 4.3, z: 37.6, h: 1.88, face: 0.4, name: 'GateGuardR', collide: [0.4, 0.4] },
    { key: 'scholar', x: -7.4, z: 58.8, h: 1.84, face: Math.PI / 2, name: 'ArdenScholar', collide: [0.4, 0.4] }
  );

  const dynamic = { ferry: null, ferryT: 0, glows: [] };
  const loaded = {}; // key → {scene, size}
  let glbTris = 0;

  function loadGLB(key) {
    return new Promise((resolve) => {
      const def = glbDefs[key];
      const loader = new GLTFLoader(opts.manager);
      loader.load(def.url, (gltf) => {
        const src = gltf.scene;
        src.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(src);
        const size = box.getSize(new THREE.Vector3());
        src.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true; o.receiveShadow = true;
            if (o.material) {
              o.material.side = THREE.FrontSide;
              if (o.material.map) o.material.map.anisotropy = 4;
              o.material.metalness = Math.min(1, (o.material.metalness ?? 0));
            }
          }
        });
        loaded[key] = { scene: src, size, min: box.min.clone(), max: box.max.clone() };
        resolve(key);
      }, undefined, (err) => { console.warn('[arden] GLB load failed', key, err); loaded[key] = null; resolve(key); });
    });
  }

  function instantiate(def, idx) {
    const src = loaded[def.key];
    if (!src) return null;
    const wrap = new THREE.Group();
    wrap.name = def.name || ('GLB_' + def.key + '_' + idx);
    const inst = src.scene.clone(true);
    // 스케일 결정: 높이(h) 또는 너비(w) 지정
    const s = def.h ? def.h / src.size.y : (def.w ? def.w / src.size.x : 1);
    inst.scale.setScalar(s);
    // 바닥 정렬용: 원본 bbox 기준
    const cx = (src.min.x + src.max.x) / 2, cz = (src.min.z + src.max.z) / 2;
    inst.position.set(-cx * s, -src.min.y * s, -cz * s);
    wrap.add(inst);
    wrap.position.set(def.x, def.y ?? G, def.z);
    wrap.rotation.y = def.rotY !== undefined ? def.rotY : ((def.face ?? 0) + Math.PI); // 모델 정면 = −Z → +Z 보정
    group.add(wrap);
    glbTris += glbDefs[def.key].tris;
    if (def.collide) {
      const hx = def.collide[0], hz = def.collide[1];
      colliders.push({ x1: def.x - hx, x2: def.x + hx, z1: def.z - hz, z2: def.z + hz });
    }
    return wrap;
  }

  /* ── ⑥ 도시 조명 — 대장간 화로 · 광장 랜턴 (점광 2기) + 가로등 글로우 스프라이트 ── */
  const lights = {};
  {
    const forgeLight = new THREE.PointLight(0xff8a3c, 22, 16, 2);
    forgeLight.position.set(-17.4, 1.7, 67.4); forgeLight.name = 'ForgeLight'; group.add(forgeLight); lights.forge = forgeLight;
    const plazaLight = new THREE.PointLight(0xffb066, 14, 22, 2);
    plazaLight.position.set(-4.9, 3.4, 60.5); plazaLight.name = 'PlazaLanternLight'; group.add(plazaLight); lights.plaza = plazaLight;

    // 글로우 스프라이트 (가로등 유리 + 대장간 화구 + 도개교 횃불은 키트 스프라이트가 담당)
    const gcv = document.createElement('canvas'); gcv.width = gcv.height = 64;
    const gx = gcv.getContext('2d'); const grd = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,236,190,1)'); grd.addColorStop(0.35, 'rgba(255,196,110,0.55)'); grd.addColorStop(1, 'rgba(255,160,70,0)');
    gx.fillStyle = grd; gx.fillRect(0, 0, 64, 64);
    const gtex = new THREE.CanvasTexture(gcv); gtex.colorSpace = THREE.SRGBColorSpace;
    const glowMat = new THREE.SpriteMaterial({ map: gtex, color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.9 });
    const glowSpots = [
      [-4.9, 3.42, 43.5, 2.4], [-4.9, 3.42, 60.5, 2.6], [-4.9, 3.42, 77.0, 2.4],
      [4.9, 3.42, 68.6, 2.4], [23.4, 3.42, 56.5, 2.4], [23.4, 3.42, 72.5, 2.4],
      [-17.4, 1.15, 67.7, 2.8]
    ];
    for (const [x, y, z, sc] of glowSpots) {
      const sp = new THREE.Sprite(glowMat); sp.position.set(x, y, z); sp.scale.set(sc, sc, 1);
      sp.userData.baseScale = sc; sp.userData.phase = (x * 1.7 + z * 0.9) % 6.28; group.add(sp); dynamic.glows.push(sp);
    }
  }

  /* ── ⑦ 충돌체 — 해자·도개교·운하 ── */
  // 해자: 도개교 통로(|x|≤2.55) 밖은 전부 막힘
  colliders.push({ x1: -80, x2: -2.55, z1: 10, z2: 35.75 });
  colliders.push({ x1: 2.55, x2: 80, z1: 10, z2: 35.75 });
  // 성문 쇠창살 앞 정지선
  colliders.push({ x1: -3.0, x2: 3.0, z1: 22.2, z2: 24.35 });
  // 운하(다리 폭 구간만 통행)
  const bHalf = 0.92;
  let zPrev = 35.5;
  for (const bz of L.bridges) {
    colliders.push({ x1: 15.55, x2: 22.45, z1: zPrev, z2: bz - bHalf });
    zPrev = bz + bHalf;
  }
  colliders.push({ x1: 15.55, x2: 22.45, z1: zPrev, z2: 103 });

  /* ── ⑧ 상호작용 지점 (POI) ── */
  const pois = [
    { id: 'gate', name: '아덴 성문 경비병', x: 3.0, z: 36.2, r: 3.4,
      text: '「성문은 통제 중이다. 공주의 명령서 없이는 누구도 들일 수 없소.」\n— 쇠창살이 내려진 성문. 2막 본편에서 《공주의 명령서》를 손에 넣어야 열린다.' },
    { id: 'waterway', name: '성벽 밑 지하수로 출구', x: 15.2, z: 39.2, r: 4.6,
      text: '「녹슨 쇠창살로 막혀 있다. 바깥 운하 쪽에서는 열 수 없다.」\n— 고향 마을 우물·지하 묘지 수로로 이어지는 잠입로. 안쪽에서만 열린다.' },
    { id: 'inn', name: '아덴 여관 «황금 사자»', x: 24.4, z: 54.4, r: 3.2,
      text: '여행자와 용병으로 북적이는 여관.\n— 2막 본편에서 두 번째 동료가 머무는 곳. (여관 용병 고용소는 후속 개방)' },
    { id: 'forge', name: '대장간', x: -16.2, z: 67.2, r: 3.2,
      text: '화덕의 불길이 이글거린다. 모루 위에 식지 않은 검 한 자루가 놓여 있다.\n— 2막 본편에서 아덴 왕실 장비를 벼릴 수 있다.' },
    { id: 'board', name: '용병 의뢰 게시판', x: -5.2, z: 57.2, r: 2.8,
      text: '«성벽 보수 인부 모집» «늪지대 실종자 수색» «폐광산 정찰» — 의뢰서가 빼곡하다.\n— 동료·용병 고용소는 《공주의 명령서》 수령 후 열린다.' },
    { id: 'stall', name: '시장 노점', x: -15.4, z: 52.6, r: 2.8,
      text: '붉은 천막 아래 과일과 빵이 가지런하다.\n「아덴 시장에 온 걸 환영하오, 순례자.」' },
    { id: 'bridge', name: '운하 인도교', x: 19, z: 48, r: 2.4,
      text: '아치형 목조 인도교. 아래로 운하 물길이 성채 해자로 흘러든다.' },
    { id: 'scholar', name: '아덴 학자', x: -7.0, z: 59.6, r: 2.4,
      text: '「왕이 사라진 뒤로 성문은 굳게 닫혔소. 공주님조차 명령서 없이는 성에 들지 못하지…」' }
  ];

  /* ── ⑨ 비동기 GLB 로드 후 배치 ── */
  let readyResolve; const ready = new Promise((res) => { readyResolve = res; });
  (async () => {
    const keys = Object.keys(glbDefs);
    let done = 0; const total = keys.length;
    await Promise.all(keys.map((k) => loadGLB(k).then(() => { done += 1; if (opts.onProgress) opts.onProgress(done / total); })));
    instances.forEach((def, i) => {
      const w = instantiate(def, i);
      if (def.dynamic && w) dynamic.ferry = w;
    });
    readyResolve(world);
  })();

  /* ── ⑩ 업데이트 (게이트·불꽃·나룻배·글로우) ── */
  const state = { time: 0 };
  function update(dt = 0.016) {
    const d = Math.min(0.1, Math.max(0, dt));
    state.time += d; const t = state.time;
    comp.update(d);
    // 유람 나룻배 — 운하 남단(96) ↔ 광장 앞(56) 왕복
    if (dynamic.ferry) {
      const span = 40, cyc = (Math.sin(t * 0.085) * 0.5 + 0.5) * span;
      const z = 56 + cyc;
      const dir = Math.cos(t * 0.085) >= 0 ? 1 : -1;
      dynamic.ferry.position.set(19.9, -1.72 + Math.sin(t * 1.6) * 0.035, z);
      dynamic.ferry.rotation.y = Math.PI / 2 + (dir > 0 ? 0 : Math.PI) + Math.sin(t * 0.9) * 0.02;
    }
    // 가로등·화덕 글로우 일렁임
    for (const sp of dynamic.glows) {
      const k = 1 + 0.09 * Math.sin(t * 9.2 + sp.userData.phase) + 0.05 * Math.sin(t * 21.3 + sp.userData.phase * 1.7);
      sp.scale.set(sp.userData.baseScale * k, sp.userData.baseScale * k, 1);
    }
    if (lights.forge) lights.forge.intensity = 22 * (0.86 + 0.14 * Math.sin(t * 11.1) * Math.sin(t * 3.3 + 0.7));
    if (lights.plaza) lights.plaza.intensity = 14 * (0.93 + 0.07 * Math.sin(t * 8.3));
  }

  function countTris(obj) {
    let t = 0; obj.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    return Math.round(t);
  }
  function getStats() {
    return {
      moduleId: MODULE_ID, version: MODULE_VERSION,
      tris: countTris(group), glbTris, houses: houses.length, glbs: instances.length, glbKeys: Object.keys(glbDefs).length,
      gate: comp.getGateState(), castle: { style: comp.style, tris: comp.assemblies.ironclad.stats.tris },
      cityTris: cityGroup.userData.tris, cityBatchParts: cityGroup.children.length
    };
  }
  function dispose() {
    group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    comp.dispose(); ardenBannerTex.dispose();
  }

  const world = {
    moduleId: MODULE_ID, version: MODULE_VERSION, group, comp, royalMats: royal, ironMats: iron,
    layout: ARDEN_LAYOUT, colliders, pois, houses, ready, update, getStats, dispose,
    dynamic, state, lights, anchors: {
      spawn: L.spawn, gate: { x: L.gate.x, z: L.gate.stopZ }, bridges: L.bridges, canalX: L.canal.x,
      waterway: { x: L.waterway.x, z: L.waterway.z }
    }
  };
  update(0);
  return world;
}

export default Object.freeze({ MODULE_ID, MODULE_VERSION, ARDEN_LAYOUT, createArdenWorld });
