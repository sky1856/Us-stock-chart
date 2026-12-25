// src/v2/village_scene.js — 《꺼져가는 등불의 순례》 v2 「아르덴 성채 광장」 (Three.js r169 · 로컬 vendor 전용)
// ─────────────────────────────────────────────────────────────────────────────
// · 5구역 광역 성채 마을 (스티어링 반영):
//     중앙   — 여신 초코 신전 광장 (달빛 룬 오라 원판 + 3겹 GLSL 횃불 4기 + 방사형 자갈길)
//     서쪽   — 잿빛 성문 (쌍탑 게이트하우스 · 신전까지 시야 완전 개방)
//     동쪽   — 브란의 화덕 (3겹 GLSL 화덕 불 + 모루 + 무기 거치대 + 물통)
//     남서   — 잿빛 멧돼지 (반목조 여관 + 3겹 모닥불 + 가마솥 + 벤치 + 모닥불 강아지)
//     남동   — 만물상 (상인 천막 진열대 + 나무 수레 + 갈림길 표지판)
//   외곽은 커튼월 + 4모서리 원형 망루(겹침 스냅)로 감싼다.
// · 모든 배치물은 asset_slots.js 의 '블록 슬롯' → mountSlot(slot) 이
//     GLB 로드(가능하면) → 자동 XZ 중앙정렬 · 바닥 Y=0 접지 · targetHeight 스케일 · tint/roughness/metalness 적용
//     실패하면 같은 자리의 절차 폴백(fallbackType)이 그대로 선다.
// · GLB 가 도착하면 asset_slots.js 의 glbPath 한 줄만 바꾸면 교체 끝 (레이아웃 코드 0줄 수정).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';
import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { createVfx, rng } from './vfx_core.js';
import { VILLAGE_SLOTS, VFX_ANCHORS, getSlot, SLOT_BY_ID, REQUIRED_SLOT_KINDS } from './asset_slots.js';
import { CLASSES, ROYAL_ROSTER, ZONES, VILLAGE_BOUNDS, CAMERA_PRESETS, HERO_START } from './config.js';

/* ═══════════════════════════════════════════════════════════════════════════
   0) 절차 텍스처 (전부 캔버스 · 외부 요청 0)
   ═══════════════════════════════════════════════════════════════════════════ */
function _canvas(S, H) { const c = document.createElement('canvas'); c.width = S; c.height = H || S; return c; }
function _tex(c, aniso, opts = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = opts.clampS ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.wrapT = opts.clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.anisotropy = aniso;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function drawGrassCanvas(S) {
  const c = _canvas(S), g = c.getContext('2d'), rnd = rng(707);
  const gr = g.createLinearGradient(0, 0, S, S);
  gr.addColorStop(0, '#2f3d26'); gr.addColorStop(0.5, '#36472b'); gr.addColorStop(1, '#2c3a24');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2400; i++) {
    const x = rnd() * S, y = rnd() * S, len = 4 + rnd() * 12, ang = -Math.PI / 2 + (rnd() - 0.5) * 0.9;
    const v = rnd();
    g.strokeStyle = v < 0.45 ? 'rgba(92,120,62,0.42)' : v < 0.8 ? 'rgba(58,84,42,0.5)' : 'rgba(128,140,72,0.26)';
    g.lineWidth = 1 + rnd() * 1.4;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
  }
  for (let i = 0; i < 90; i++) {
    const x = rnd() * S, y = rnd() * S, r = 14 + rnd() * 44;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rnd() < 0.5 ? 'rgba(30,44,22,0.22)' : 'rgba(86,96,50,0.14)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  return c;
}

function drawCobbleCanvas(S) {
  const c = _canvas(S), g = c.getContext('2d'), rnd = rng(909);
  g.fillStyle = '#2a2621'; g.fillRect(0, 0, S, S);
  const n = 7, cell = S / n;
  for (let r = 0; r < n; r++) {
    const off = (r % 2) * cell * 0.5;
    for (let k = -1; k <= n; k++) {
      const cx = k * cell + off + cell * 0.5 + (rnd() - 0.5) * cell * 0.12;
      const cy = r * cell + cell * 0.5 + (rnd() - 0.5) * cell * 0.12;
      const rw = cell * (0.38 + rnd() * 0.07), rh = cell * (0.36 + rnd() * 0.07);
      const v = 92 + Math.floor(rnd() * 46);
      g.fillStyle = 'rgb(' + (v + 12) + ',' + (v + 5) + ',' + (v - 6) + ')';
      g.beginPath();
      if (g.roundRect) g.roundRect(cx - rw, cy - rh, rw * 2, rh * 2, cell * 0.16); else g.rect(cx - rw, cy - rh, rw * 2, rh * 2);
      g.fill();
      g.fillStyle = 'rgba(255,236,205,0.10)';
      g.beginPath(); g.ellipse(cx - rw * 0.25, cy - rh * 0.35, rw * 0.55, rh * 0.34, -0.3, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(18,14,10,0.55)'; g.lineWidth = 2; g.stroke();
    }
  }
  return c;
}

function drawBrickCanvas(S) {
  const c = _canvas(S), g = c.getContext('2d'), rnd = rng(202);
  g.fillStyle = '#16120f'; g.fillRect(0, 0, S, S);
  const rows = 8, cols = 4, bh = S / rows, bw = S / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bw * 0.5;
    for (let k = -1; k <= cols; k++) {
      const x = k * bw + off, y = r * bh;
      const v = 74 + Math.floor(rnd() * 34);
      g.fillStyle = 'rgb(' + (v + 14) + ',' + (v + 6) + ',' + (v - 6) + ')';
      g.fillRect(x + 2.5, y + 2.5, bw - 5, bh - 5);
      for (let s = 0; s < 9; s++) {
        g.fillStyle = rnd() < 0.5 ? 'rgba(255,228,195,0.05)' : 'rgba(0,0,0,0.16)';
        g.beginPath(); g.arc(x + 3 + rnd() * (bw - 6), y + 3 + rnd() * (bh - 6), 2 + rnd() * 9, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(255,232,205,0.07)'; g.fillRect(x + 2.5, y + 2.5, bw - 5, 2.5);
    }
  }
  return c;
}

function drawRoofCanvas(S) {
  const c = _canvas(S), g = c.getContext('2d'), rnd = rng(1201);
  g.fillStyle = '#2c1a14'; g.fillRect(0, 0, S, S);
  const rows = 6, cols = 6, rh = S / rows, cw = S / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * cw * 0.5;
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + off, y = r * rh;
      const v = 168 + Math.floor(rnd() * 40);
      g.fillStyle = 'rgb(' + v + ',' + Math.floor(v * 0.82) + ',' + Math.floor(v * 0.68) + ')';
      g.beginPath();
      g.moveTo(x + 2, y + 2); g.lineTo(x + cw - 2, y + 2);
      g.lineTo(x + cw - 2, y + rh * 0.68); g.quadraticCurveTo(x + cw * 0.5, y + rh * 1.04, x + 2, y + rh * 0.68);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(36,18,12,0.75)'; g.lineWidth = 3; g.stroke();
      g.fillStyle = 'rgba(255,225,190,0.10)'; g.fillRect(x + 6, y + 6, cw - 12, 5);
    }
  }
  return c;
}

function drawPlasterCanvas(S) {
  const c = _canvas(S), g = c.getContext('2d'), rnd = rng(1301);
  g.fillStyle = '#d9cbb0'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 320; k++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,246,226,0.10)' : 'rgba(84,66,44,0.08)';
    g.beginPath(); g.arc(rnd() * S, rnd() * S, 3 + rnd() * 22, 0, Math.PI * 2); g.fill();
  }
  for (let k = 0; k < 22; k++) {
    const x = rnd() * S;
    const gr = g.createLinearGradient(x, 0, x + 30, 0);
    gr.addColorStop(0, 'rgba(70,54,36,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x, 0, 30, S);
  }
  return c;
}

function drawWoodCanvas(S) {
  const c = _canvas(S), g = c.getContext('2d'), rnd = rng(1401);
  g.fillStyle = '#6f4c2c'; g.fillRect(0, 0, S, S);
  const planks = 5, pw = S / planks;
  for (let i = 0; i < planks; i++) {
    const v = 96 + Math.floor(rnd() * 44);
    g.fillStyle = 'rgb(' + (v + 22) + ',' + Math.floor(v * 0.72) + ',' + Math.floor(v * 0.46) + ')';
    g.fillRect(i * pw + 2, 0, pw - 4, S);
    for (let k = 0; k < 26; k++) {
      const y = rnd() * S;
      g.strokeStyle = rnd() < 0.5 ? 'rgba(34,20,10,0.25)' : 'rgba(255,222,170,0.08)';
      g.lineWidth = 1 + rnd() * 1.5;
      g.beginPath(); g.moveTo(i * pw + 4, y); g.lineTo(i * pw + pw - 4, y + (rnd() - 0.5) * 14); g.stroke();
    }
    g.fillStyle = 'rgba(20,12,6,0.65)'; g.fillRect(i * pw, 0, 3, S);
  }
  return c;
}

function drawSignCanvas(text, icon, bg, fg, accent) {
  const W = 512, H = 192, c = _canvas(W, H), g = c.getContext('2d');
  g.fillStyle = bg || '#241a14'; g.fillRect(0, 0, W, H);
  g.strokeStyle = accent || '#e0b25a'; g.lineWidth = 10; g.strokeRect(9, 9, W - 18, H - 18);
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 3; g.strokeRect(22, 22, W - 44, H - 44);
  g.fillStyle = fg || '#f6e7c6';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const label = (icon ? icon + ' ' : '') + text;
  g.font = '800 78px "Noto Serif KR", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", serif';
  g.fillText(label, W / 2, H / 2 + 4, W - 64);
  return c;
}

/* ═══════════════════════════════════════════════════════════════════════════
   1) 공유 재질 (씬 하나가 소유 · dispose 대상)
   ═══════════════════════════════════════════════════════════════════════════ */
function makeMaterials(tex) {
  const S = (id, o) => new THREE.MeshStandardMaterial({ name: id, ...o });
  const M = {
    grass: S('grass', { map: tex.grass, color: 0xcfd8b8, roughness: 0.96, metalness: 0.0 }),
    cobble: S('cobble', { map: tex.cobble, color: 0xd8cfc0, roughness: 0.9, metalness: 0.04 }),
    cobbleEdge: S('cobbleEdge', { color: 0x6f675b, roughness: 0.92, metalness: 0.04 }),
    dirt: S('dirt', { map: tex.cobble, color: 0x8a7660, roughness: 1.0, metalness: 0.0 }),
    brick: S('brick', { map: tex.brick, color: 0xa89c8c, roughness: 0.92, metalness: 0.03 }),
    brickDark: S('brickDark', { map: tex.brick, color: 0x7c7266, roughness: 0.94, metalness: 0.03 }),
    stone: S('stone', { map: tex.brick, color: 0xa79e90, roughness: 0.9, metalness: 0.05 }),
    stonePlain: S('stonePlain', { color: 0x4c463f, roughness: 0.95, metalness: 0.03 }),
    stoneLight: S('stoneLight', { color: 0xb9b0a0, roughness: 0.86, metalness: 0.05 }),
    plaster: S('plaster', { map: tex.plaster, color: 0xf0e2c6, roughness: 0.9, metalness: 0.0 }),
    woodDark: S('woodDark', { map: tex.wood, color: 0x5a3c24, roughness: 0.86, metalness: 0.03 }),
    woodMid: S('woodMid', { map: tex.wood, color: 0x8a6240, roughness: 0.84, metalness: 0.03 }),
    woodLight: S('woodLight', { map: tex.wood, color: 0xb08658, roughness: 0.8, metalness: 0.03 }),
    roofRed: S('roofRed', { map: tex.roof, color: 0xb4593c, roughness: 0.84, metalness: 0.04 }),
    roofSlate: S('roofSlate', { map: tex.roof, color: 0x5c6678, roughness: 0.8, metalness: 0.08 }),
    windowGlow: S('windowGlow', { color: 0x3a2410, emissive: 0xffa64a, emissiveIntensity: 1.55, roughness: 0.4, metalness: 0.0 }),
    eaveGlow: S('eaveGlow', { color: 0x241407, emissive: 0xff9a40, emissiveIntensity: 0.95, roughness: 0.6, metalness: 0.0 }),
    windowGlowCool: S('windowGlowCool', { color: 0x1a2230, emissive: 0x9fc4ff, emissiveIntensity: 1.7, roughness: 0.4, metalness: 0.0 }),
    windowDark: S('windowDark', { color: 0x14100c, emissive: 0x3a2410, emissiveIntensity: 0.5, roughness: 0.5, metalness: 0.0 }),
    iron: S('iron', { color: 0x1b1815, roughness: 0.52, metalness: 0.72 }),
    gold: S('gold', { color: 0xc99b3e, roughness: 0.34, metalness: 0.86, emissive: 0x4a2f08, emissiveIntensity: 0.55 }),
    clothRed: S('clothRed', { color: 0x8f2e2b, roughness: 0.92, metalness: 0.0 }),
    clothCream: S('clothCream', { color: 0xe6d8ba, roughness: 0.92, metalness: 0.0 }),
    clothBlue: S('clothBlue', { color: 0x2c4a72, roughness: 0.9, metalness: 0.0 }),
    water: S('water', { color: 0x27486a, emissive: 0x1d3c6c, emissiveIntensity: 0.7, roughness: 0.16, metalness: 0.35, transparent: true, opacity: 0.92 }),
    darkVoid: S('darkVoid', { color: 0x070504, roughness: 1.0, metalness: 0.0 }),
    hearthGlow: S('hearthGlow', { color: 0x1a0a04, emissive: 0xff6a1e, emissiveIntensity: 2.8, roughness: 0.6, metalness: 0.0 }),
    moonStone: S('moonStone', { color: 0xdbe4f8, roughness: 0.5, metalness: 0.18, emissive: 0x8fa6ff, emissiveIntensity: 0.4 }),
    moonStoneDim: S('moonStoneDim', { color: 0xa8b4d6, roughness: 0.6, metalness: 0.15, emissive: 0x5c70c8, emissiveIntensity: 0.22 }),
    hairPlatinum: S('hairPlatinum', { color: 0xeef1fb, roughness: 0.42, metalness: 0.1, emissive: 0x9fb2ff, emissiveIntensity: 0.25 }),
    hairRaven: S('hairRaven', { color: 0x14141b, roughness: 0.45, metalness: 0.15 }),
    pearl: S('pearl', { color: 0xdfe9ff, roughness: 0.4, metalness: 0.22, emissive: 0x5f86c4, emissiveIntensity: 0.28 }),
    pearlTrim: S('pearlTrim', { color: 0x6fa8d8, roughness: 0.42, metalness: 0.3, emissive: 0x2f5c94, emissiveIntensity: 0.3 }),
    skin: S('skin', { color: 0xe9c6a4, roughness: 0.72, metalness: 0.0 }),
    leaf: S('leaf', { color: 0x35543a, roughness: 0.9, metalness: 0.0 }),
    leafWarm: S('leafWarm', { color: 0x4a5c30, roughness: 0.9, metalness: 0.0 }),
    trunk: S('trunk', { color: 0x3a2a1c, roughness: 0.95, metalness: 0.0 }),
  };
  return M;
}

/* ═══════════════════════════════════════════════════════════════════════════
   2) 절차 폴백 빌더 (GLB 없거나 실패해도 같은 자리·같은 높이로 선다)
   ═══════════════════════════════════════════════════════════════════════════ */
function box(w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, seg, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function sph(r, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true;
  return m;
}

function buildStoneWall(M) {
  const g = new THREE.Group();
  const W = 3.64, H = 5.1, D = 1.5;
  g.add(box(W, H, D, M.brick, 0, H / 2, 0));
  g.add(box(W + 0.14, 0.72, D + 0.26, M.stonePlain, 0, 0.36, 0));
  g.add(box(W + 0.1, 0.2, D + 0.2, M.stoneLight, 0, H + 0.02, 0));
  for (const x of [-1.51, -0.51, 0.49, 1.49]) g.add(box(0.6, 0.92, D, M.brick, x, H + 0.5, 0));
  for (const z of [D / 2 + 0.004, -D / 2 - 0.004]) {
    g.add(box(0.14, 0.78, 0.02, M.darkVoid, 0, 3.15, z));
    g.add(box(0.14, 0.78, 0.02, M.darkVoid, -0.95, 3.15, z));
    g.add(box(0.14, 0.78, 0.02, M.darkVoid, 0.95, 3.15, z));
  }
  return g;
}

function buildRoundTower(M) {
  const g = new THREE.Group();
  const r = VILLAGE_BOUNDS.towerRadius;
  g.add(cyl(r + 0.2, r + 0.38, 1.3, 20, M.stonePlain, 0, 0.65, 0));
  g.add(cyl(r - 0.06, r + 0.12, 7.6, 22, M.brick, 0, 5.1, 0));
  g.add(cyl(r + 0.22, r - 0.02, 0.6, 22, M.stoneLight, 0, 9.1, 0));
  g.add(cyl(r + 0.16, r + 0.16, 0.42, 22, M.brick, 0, 9.6, 0));
  g.add(cyl(r - 0.3, r - 0.3, 0.05, 20, M.darkVoid, 0, 9.86, 0));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const m = box(0.62, 0.86, 0.52, M.brick, Math.cos(a) * (r - 0.12), 10.24, Math.sin(a) * (r - 0.12), 0, -a + Math.PI / 2, 0);
    g.add(m);
  }
  for (const y of [3.4, 6.4]) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const w = box(0.16, 0.92, 0.1, M.darkVoid, Math.cos(a) * (r + 0.06), y, Math.sin(a) * (r + 0.06), 0, -a + Math.PI / 2, 0);
      g.add(w);
    }
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.04, 0.07, 6, 30), M.stoneLight);
  ring.rotation.x = Math.PI / 2; ring.position.y = 8.75; g.add(ring);
  return g;
}

function buildGatehouse(M) {
  const g = new THREE.Group();
  const D = 4.2;
  // 좌우 쌍탑
  for (const sx of [-4.25, 4.25]) {
    g.add(box(2.75, 8.3, D, M.brick, sx, 4.15, 0));
    g.add(box(2.95, 1.1, D + 0.2, M.stonePlain, sx, 0.55, 0));
    g.add(box(3.05, 0.42, D + 0.28, M.stoneLight, sx, 8.3, 0));
    for (const dx of [-0.92, 0, 0.92]) g.add(box(0.62, 0.86, D + 0.06, M.brick, sx + dx, 8.93, 0));
    for (const sz of [D / 2 + 0.01, -D / 2 - 0.01]) {
      g.add(box(0.16, 1.0, 0.03, M.darkVoid, sx, 5.6, sz));
      g.add(box(0.16, 1.0, 0.03, M.darkVoid, sx, 3.1, sz));
    }
    // 붉은 배너 + 금장
    const banner = box(1.0, 2.3, 0.06, M.clothRed, sx, 6.05, D / 2 + 0.09);
    g.add(banner);
    const emblem = box(0.36, 0.36, 0.04, M.gold, sx, 6.55, D / 2 + 0.13, 0, 0, Math.PI / 4);
    g.add(emblem);
  }
  // 중앙 성문 블록
  const gateW = 6.0;
  g.add(box(gateW, 6.4, D - 0.5, M.brickDark, 0, 3.2, 0));
  g.add(box(gateW + 0.2, 0.42, D - 0.2, M.stoneLight, 0, 6.42, 0));
  for (const dx of [-2.35, -1.2, 0, 1.2, 2.35]) g.add(box(0.66, 0.8, D - 0.4, M.brick, dx, 7.02, 0));
  // 아치 출입구 (앞뒤 관통)
  g.add(box(3.1, 3.2, D - 0.4, M.darkVoid, 0, 1.6, 0));
  for (const sz of [D / 2 - 0.24, -(D / 2 - 0.24)]) {
    const arch = new THREE.Mesh(new THREE.CircleGeometry(1.55, 28, 0, Math.PI), M.darkVoid);
    arch.position.set(0, 3.2, sz); g.add(arch);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.24, 8, 26, Math.PI), M.stoneLight);
    frame.position.set(0, 3.2, sz + (sz > 0 ? 0.06 : -0.06)); g.add(frame);
    for (const sx of [-1.72, 1.72]) g.add(box(0.5, 3.25, 0.4, M.stoneLight, sx, 1.62, sz + (sz > 0 ? 0.02 : -0.02)));
  }
  // 문짝 (반쯤 열린 목재 문) + 포트컬리스
  for (const sx of [-0.78, 0.78]) {
    const door = box(1.42, 3.05, 0.18, M.woodDark, sx, 1.55, 0.4, 0, sx < 0 ? 0.32 : -0.32, 0);
    g.add(door);
  }
  for (let i = -2; i <= 2; i++) g.add(box(0.07, 2.5, 0.07, M.iron, i * 0.5, 3.4, D / 2 - 0.18));
  return g;
}

/* 반목조 중세 건물 코어 (여관·대장장이·잡화점 공용) */
function buildTimberHouse(M, o) {
  const g = new THREE.Group();
  const w = o.w, d = o.d, h = o.h;
  const baseH = o.baseH;
  const roofH = o.roofH || h * 0.3;
  const wallTop = h - roofH;
  const wallH = wallTop - baseH;
  const zF = d / 2;

  // 1) 석조 기단 + 회벽 상부
  g.add(box(w, baseH, d, M.brick, 0, baseH / 2, 0));
  g.add(box(w + 0.12, 0.4, d + 0.12, M.stonePlain, 0, 0.2, 0));
  g.add(box(w - 0.16, wallH, d - 0.16, M.plaster, 0, baseH + wallH / 2, 0));

  // 2) 반목조 골조 — 앞뒤 기둥·가로보·사선 버팀대
  const beamT = 0.22, beamZ = 0.16;
  const posts = o.posts || [-w / 2 + 0.14, -w / 6, w / 6, w / 2 - 0.14];
  for (const sx of posts) for (const zz of [zF - 0.03, -zF + 0.03]) g.add(box(beamT, wallH + 0.05, beamZ, M.woodDark, sx, baseH + wallH / 2, zz));
  for (const y of [baseH + 0.15, baseH + wallH - 0.14, baseH + wallH * 0.52]) {
    for (const zz of [zF + 0.02, -zF - 0.02]) g.add(box(w, beamT, beamZ, M.woodDark, 0, y, zz));
  }
  for (const sx of [-(w / 2 - 0.05), w / 2 - 0.05]) g.add(box(beamZ, wallH + 0.05, beamT, M.woodDark, sx, baseH + wallH / 2, 0));
  for (const sx of [-(w / 2 - 0.05), w / 2 - 0.05]) {
    for (const zz of [-d / 4, d / 4, 0]) g.add(box(beamZ, wallH + 0.05, beamT, M.woodDark, sx, baseH + wallH / 2, zz));
  }
  // 사선 버팀대 (앞면 양끝)
  for (const sx of [-1, 1]) {
    const len = Math.hypot(w / 4.6, wallH * 0.44);
    const ang = Math.atan2(wallH * 0.44, w / 4.6) * sx;
    g.add(box(0.18, len, 0.14, M.woodDark, sx * (w / 2 - w / 6.4 - 0.15), baseH + wallH * 0.74, zF + 0.05, 0, 0, ang));
  }

  // 3) 박공 삼각벽 + 지붕 슬래브 + 용마루
  const tri = new THREE.Shape();
  tri.moveTo(-w / 2 + 0.02, 0); tri.lineTo(w / 2 - 0.02, 0); tri.lineTo(0, roofH - 0.06); tri.closePath();
  for (const zz of [zF - 0.06, -zF + 0.06]) {
    const gm = new THREE.Mesh(new THREE.ShapeGeometry(tri), M.plaster);
    gm.position.set(0, wallTop, zz); if (zz < 0) gm.rotation.y = Math.PI;
    g.add(gm);
  }
  g.add(box(0.2, roofH - 0.1, 0.16, M.woodDark, 0, wallTop + (roofH - 0.1) / 2, zF + 0.05));
  for (const sx of [-1, 1]) {
    const ang = Math.atan2(roofH, w / 2);
    const len = Math.hypot(w / 2, roofH);
    g.add(box(0.18, len, 0.15, M.woodDark, sx * w / 4, wallTop + roofH / 2, zF + 0.05, 0, 0, -sx * ang));
  }
  const slopeLen = Math.hypot(w / 2 + 0.55, roofH + 0.28);
  const slopeAng = Math.atan2(roofH + 0.1, w / 2 + 0.35);
  const roofMat = o.roofMat || M.roofRed;
  for (const sx of [-1, 1]) {
    const slab = box(slopeLen, 0.16, d + 0.7, roofMat, sx * (w / 4 + 0.16), wallTop + roofH / 2 + 0.02, 0, 0, 0, -sx * slopeAng);
    g.add(slab);
  }
  g.add(box(0.24, 0.24, d + 0.78, M.woodDark, 0, wallTop + roofH + 0.1, 0));
  // 처마 아래 은은한 조명띠
  g.add(box(w - 0.5, 0.05, 0.05, M.eaveGlow, 0, wallTop - 0.3, zF + 0.13));

  // 4) 굴뚝
  if (o.chimney) {
    const [cx, ch] = o.chimney;
    g.add(box(0.86, ch, 0.86, M.brickDark, cx, wallTop + ch / 2 - 0.2, 0));
    g.add(box(1.02, 0.2, 1.02, M.stoneLight, cx, wallTop + ch - 0.22, 0));
  }

  // 5) 창문 (앞면) — 따뜻한 불빛
  const winMat = o.winMat || M.windowGlow;
  const winY = baseH + wallH * 0.56;
  const winXs = o.windows || [-w / 3, 0, w / 3];
  for (const wx of winXs) {
    g.add(box(1.12, 1.42, 0.1, M.woodDark, wx, winY, zF + 0.03));
    g.add(box(0.86, 1.16, 0.12, winMat, wx, winY, zF + 0.07));
    g.add(box(0.06, 1.16, 0.14, M.woodDark, wx, winY, zF + 0.1));
    g.add(box(0.86, 0.06, 0.14, M.woodDark, wx, winY, zF + 0.1));
    g.add(box(1.3, 0.11, 0.24, M.woodMid, wx, winY - 0.77, zF + 0.09));
    if (o.upperWindows) {
      const uy = baseH + wallH * 0.95;
      g.add(box(0.92, 1.02, 0.1, M.woodDark, wx, uy, zF + 0.03));
      g.add(box(0.68, 0.8, 0.12, winMat, wx, uy, zF + 0.07));
    }
  }
  // 측면 창 (동/서)
  for (const sx of [-1, 1]) {
    g.add(box(0.1, 1.3, 1.0, M.woodDark, sx * (w / 2 + 0.02), winY, 0));
    g.add(box(0.12, 1.04, 0.72, winMat, sx * (w / 2 + 0.06), winY, 0));
  }

  // 6) 문
  const dx = o.doorX || 0;
  g.add(box(1.52, 2.62, 0.16, M.woodDark, dx, 1.3, zF + 0.05));
  g.add(box(1.16, 2.28, 0.18, M.woodMid, dx, 1.14, zF + 0.09));
  g.add(box(0.1, 2.28, 0.2, M.woodDark, dx, 1.14, zF + 0.1));
  g.add(sph(0.07, M.gold, dx + 0.42, 1.12, zF + 0.19));
  g.add(box(1.9, 0.2, 0.85, M.stoneLight, dx, 0.1, zF + 0.42));

  // 7) 간판 (앞면 평면 · 불빛 살짝)
  if (o.sign) {
    const stex = _tex(drawSignCanvas(o.sign.text, o.sign.icon, o.sign.bg, o.sign.fg || '#f6e7c6', o.sign.accent || '#e0b25a'), 4, { clampS: true, clampT: true });
    o.ctx.signTextures.push(stex);
    const smat = new THREE.MeshStandardMaterial({ map: stex, roughness: 0.7, metalness: 0.05, emissive: 0xffffff, emissiveMap: stex, emissiveIntensity: 0.28 });
    o.ctx.extraMats.add(smat);
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.98, 0.1), [M.woodDark, M.woodDark, M.woodDark, M.woodDark, smat, M.woodDark]);
    board.position.set(dx, baseH + wallH - 0.52 + (o.signYOffset || 0), zF + 0.18);
    board.castShadow = true;
    g.add(board);
    g.add(box(2.78, 0.09, 0.14, M.gold, dx, baseH + wallH - 0.52 + 0.53 + (o.signYOffset || 0), zF + 0.18));
    g.add(box(2.78, 0.09, 0.14, M.gold, dx, baseH + wallH - 0.52 - 0.53 + (o.signYOffset || 0), zF + 0.18));
  }
  return g;
}

function buildInnHouse(M, ctx) {
  const g = buildTimberHouse(M, {
    ctx, w: 9.2, d: 4.8, h: 6.2, baseH: 1.7, roofMat: M.roofRed,
    windows: [-3.15, -1.1, 1.15, 3.2], upperWindows: true,
    doorX: 2.15, chimney: [2.75, 2.5],
    sign: { icon: '🍺', text: '잿빛 멧돼지', bg: '#2a1a16', accent: '#f0b24a' },
    signYOffset: 0.42,
  });
  // 처마 등롱 2개(발광)
  for (const sx of [-3.6, 3.6]) {
    g.add(sph(0.16, M.windowGlow, sx, 2.75, 2.66));
    g.add(box(0.06, 0.5, 0.06, M.iron, sx, 3.06, 2.66));
  }
  // 문 앞 배럴 2개
  g.add(cyl(0.42, 0.38, 0.92, 14, M.woodMid, -3.7, 0.46, 2.95));
  g.add(cyl(0.44, 0.44, 0.08, 14, M.iron, -3.7, 0.62, 2.95));
  g.add(cyl(0.44, 0.44, 0.08, 14, M.iron, -3.7, 0.28, 2.95));
  g.add(cyl(0.36, 0.33, 0.8, 14, M.woodDark, -4.55, 0.4, 2.65));
  return g;
}

function buildForgeHouse(M, ctx) {
  const g = buildTimberHouse(M, {
    ctx, w: 7.6, d: 4.6, h: 6.05, baseH: 2.55, roofH: 1.55, roofMat: M.roofSlate,
    windows: [-2.35], posts: [-3.66, -0.95, 1.15, 3.66], doorX: 1.95,
    chimney: [-2.1, 2.7], winMat: M.windowGlow,
    sign: { icon: '🔥', text: '브란의 화덕', bg: '#241612', accent: '#ff9a4a' },
    signYOffset: 0.1,
  });
  // 대형 노천 화덕 아치 (앞면 왼쪽) — 속이 타오르는 발광 벽
  g.add(box(2.6, 2.45, 0.3, M.stonePlain, -2.25, 1.25, 2.34));
  g.add(box(2.1, 1.85, 0.16, M.hearthGlow, -2.25, 1.08, 2.48));
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.26, 8, 22, Math.PI), M.stoneLight);
  arch.position.set(-2.25, 1.98, 2.5); g.add(arch);
  for (const sx of [-3.36, -1.14]) g.add(box(0.46, 2.06, 0.46, M.stoneLight, sx, 1.03, 2.42));
  g.add(box(2.6, 0.36, 0.7, M.stoneLight, -2.25, 0.18, 2.64));
  g.add(box(2.5, 0.22, 0.9, M.stoneLight, -2.25, 2.62, 2.46));
  // 굴뚝 위 연기 앵커용 돌 테두리
  g.add(box(1.16, 0.24, 1.16, M.stonePlain, -2.1, 6.1, 0));
  // 작업대 + 물통(담금질)
  g.add(box(1.5, 0.16, 0.8, M.woodMid, 0.15, 1.02, 2.72));
  g.add(box(0.16, 0.94, 0.7, M.woodDark, -0.5, 0.47, 2.72));
  g.add(box(0.16, 0.94, 0.7, M.woodDark, 0.8, 0.47, 2.72));
  const barrel = cyl(0.42, 0.38, 0.98, 14, M.woodDark, 3.05, 0.49, 2.7);
  g.add(barrel);
  g.add(cyl(0.45, 0.45, 0.08, 14, M.iron, 3.05, 0.7, 2.7));
  g.add(cyl(0.45, 0.45, 0.08, 14, M.iron, 3.05, 0.28, 2.7));
  g.add(cyl(0.36, 0.36, 0.04, 14, M.water, 3.05, 0.975, 2.7));
  // 벽걸이 도구 (집게·망치)
  g.add(box(0.08, 0.9, 0.06, M.iron, 0.35, 2.05, 2.32, 0, 0, 0.24));
  g.add(box(0.08, 0.75, 0.06, M.iron, 0.75, 2.1, 2.32, 0, 0, -0.2));
  g.add(box(0.34, 0.2, 0.12, M.iron, 0.35, 2.52, 2.32));
  // 화덕 빛 반사구
  const lightBand = box(1.2, 0.08, 0.06, M.windowGlow, -2.25, 2.78, 2.52);
  g.add(lightBand);
  return g;
}

function buildShopHouse(M, ctx) {
  const g = buildTimberHouse(M, {
    ctx, w: 7.4, d: 4.2, h: 5.15, baseH: 1.35, roofH: 1.4, roofMat: M.roofRed,
    windows: [-2.42, 2.46], posts: [-3.56, -1.0, 0.12, 3.56], doorX: 0.15,
    chimney: [2.25, 1.7],
    sign: { icon: '🛒', text: '만물상', bg: '#1c2820', accent: '#ffe08a' },
    signYOffset: 0.5,
  });
  // 줄무늬 천막 (앞면 기울어진 차양)
  for (let i = 0; i < 8; i++) {
    const sx = -2.87 + i * 0.82;
    const stripe = box(0.82, 0.07, 1.85, i % 2 ? M.clothCream : M.clothRed, sx, 2.66, 3.12, -0.26, 0, 0);
    g.add(stripe);
  }
  g.add(box(6.7, 0.09, 0.09, M.woodDark, 0, 2.42, 3.98));
  for (const sx of [-3.25, 3.25]) g.add(box(0.11, 2.36, 0.11, M.woodDark, sx, 1.18, 3.95));
  // 진열대 카운터
  g.add(box(4.3, 0.14, 1.0, M.woodMid, 0, 0.98, 3.25));
  g.add(box(4.1, 0.9, 0.86, M.woodDark, 0, 0.48, 3.25));
  g.add(box(4.2, 0.1, 0.95, M.woodLight, 0, 0.95, 3.25));
  // 카운터 진열품 (항아리·두루마리·상자)
  g.add(cyl(0.15, 0.19, 0.4, 10, M.clothBlue, -1.5, 1.27, 3.2));
  g.add(cyl(0.13, 0.17, 0.32, 10, M.gold, -1.05, 1.23, 3.35));
  g.add(box(0.56, 0.4, 0.42, M.clothCream, 1.55, 1.25, 3.2));
  g.add(box(0.46, 0.32, 0.34, M.clothRed, 0.98, 1.21, 3.35));
  g.add(cyl(0.28, 0.3, 0.48, 12, M.woodDark, 3.55, 0.24, 3.1));
  g.add(box(0.68, 0.68, 0.68, M.woodMid, -3.6, 0.34, 3.0, 0, 0.3, 0));
  g.add(box(0.58, 0.52, 0.58, M.woodLight, -3.55, 0.94, 3.04, 0, -0.25, 0));
  // 처마 등롱
  for (const sx of [-2.8, 2.8]) g.add(sph(0.14, M.windowGlow, sx, 2.28, 2.3));
  return g;
}

/* 소품 폴백 (GLB 실패 대비) */
function buildAnvil(M) {
  const g = new THREE.Group();
  g.add(cyl(0.42, 0.48, 0.86, 12, M.woodDark, 0, 0.43, 0));
  g.add(box(0.86, 0.2, 0.42, M.iron, 0, 0.96, 0));
  g.add(box(0.4, 0.3, 0.32, M.iron, -0.1, 1.2, 0));
  g.add(box(0.62, 0.24, 0.3, M.stonePlain, 0.42, 1.02, 0));
  return g;
}
function buildWeaponRack(M) {
  const g = new THREE.Group();
  for (const sx of [-0.62, 0.62]) g.add(box(0.14, 1.6, 0.5, M.woodDark, sx, 0.8, 0));
  g.add(box(1.5, 0.14, 0.56, M.woodDark, 0, 1.55, 0));
  g.add(box(1.5, 0.12, 0.56, M.woodDark, 0, 0.62, 0));
  for (const sx of [-0.32, 0.05, 0.4]) {
    g.add(box(0.09, 1.32, 0.05, M.stoneLight, sx, 0.95, 0.16));
    g.add(box(0.3, 0.07, 0.08, M.gold, sx, 1.34, 0.16));
    g.add(box(0.07, 0.3, 0.07, M.woodDark, sx, 0.44, 0.16));
  }
  return g;
}
function buildWoodenCart(M) {
  const g = new THREE.Group();
  g.add(box(1.9, 0.16, 1.05, M.woodMid, 0, 0.72, 0));
  g.add(box(1.9, 0.42, 0.1, M.woodDark, 0, 0.98, -0.5));
  g.add(box(1.9, 0.42, 0.1, M.woodDark, 0, 0.98, 0.5));
  g.add(box(0.1, 0.42, 1.05, M.woodDark, -0.92, 0.98, 0));
  g.add(box(0.1, 0.42, 1.05, M.woodDark, 0.92, 0.98, 0));
  for (const sx of [-0.45, 0.45]) {
    const wheel = cyl(0.52, 0.52, 0.14, 18, M.woodDark, 0, 0.52, sx > 0 ? 0.62 : -0.62, Math.PI / 2, 0, 0);
    g.add(wheel);
    g.add(cyl(0.14, 0.14, 0.2, 10, M.iron, 0, 0.52, sx > 0 ? 0.62 : -0.62, Math.PI / 2, 0, 0));
  }
  g.add(box(0.12, 0.12, 1.3, M.woodDark, -1.35, 0.66, 0.28, 0, 0.25, 0.15));
  g.add(box(0.12, 0.12, 1.3, M.woodDark, -1.35, 0.66, -0.28, 0, -0.25, 0.15));
  g.add(box(0.7, 0.5, 0.66, M.clothCream, 0.3, 1.08, 0, 0, 0.3, 0));
  g.add(box(0.56, 0.44, 0.56, M.woodLight, -0.42, 1.04, 0.05, 0, -0.2, 0));
  return g;
}
function buildCampfirePot(M) {
  const g = new THREE.Group();
  const rnd = rng(555);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), M.stonePlain);
    st.position.set(Math.cos(a) * 0.66, 0.13, Math.sin(a) * 0.66);
    st.rotation.set(rnd() * 3, rnd() * 6, rnd() * 3); st.scale.setScalar(0.8 + rnd() * 0.5); st.castShadow = true;
    g.add(st);
  }
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.5;
    g.add(cyl(0.07, 0.08, 0.8, 8, M.woodDark, Math.cos(a) * 0.2, 0.18, Math.sin(a) * 0.2, 1.1, a, 0));
  }
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    g.add(cyl(0.035, 0.045, 1.45, 8, M.iron, Math.cos(a) * 0.5, 0.72, Math.sin(a) * 0.5, Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42));
  }
  const pot = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12, 0, Math.PI * 2, Math.PI * 0.32, Math.PI * 0.68), M.iron);
  pot.position.y = 1.02; pot.castShadow = true; g.add(pot);
  g.add(cyl(0.42, 0.42, 0.07, 16, M.iron, 0, 1.28, 0));
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 16, Math.PI), M.iron).translateY(1.5));
  return g;
}
function buildLampPost(M) {
  const g = new THREE.Group();
  g.add(cyl(0.2, 0.28, 0.36, 10, M.stonePlain, 0, 0.18, 0));
  g.add(cyl(0.07, 0.1, 2.55, 10, M.iron, 0, 1.62, 0));
  g.add(box(0.08, 0.08, 0.62, M.iron, 0, 2.86, 0.22));
  g.add(box(0.3, 0.44, 0.3, M.iron, 0, 2.6, 0.5));
  g.add(box(0.24, 0.34, 0.24, M.windowGlow, 0, 2.6, 0.5));
  g.add(cyl(0.02, 0.24, 0.24, 4, M.iron, 0, 2.94, 0.5, 0, Math.PI / 4, 0));
  return g;
}
function buildSignpost(M) {
  const g = new THREE.Group();
  g.add(cyl(0.1, 0.14, 1.95, 8, M.woodDark, 0, 0.98, 0));
  const boards = [[0.95, 0.28, 0.42, 2.02], [0.8, -0.22, -0.55, 1.74], [0.72, 0.12, 1.4, 1.48]];
  for (const [len, ry, y, z] of boards) {
    g.add(box(len, 0.26, 0.07, M.woodMid, Math.sin(ry) * 0.3, y, Math.cos(ry) * 0.3, 0, ry, 0));
    g.add(box(0.24, 0.26, 0.07, M.woodMid, Math.sin(ry) * (len / 2 + 0.06), y, Math.cos(ry) * (len / 2 + 0.06), 0, ry, Math.PI / 4));
  }
  return g;
}
function buildFountain(M) {
  const g = new THREE.Group();
  g.add(cyl(1.62, 1.78, 0.62, 18, M.stoneLight, 0, 0.31, 0));
  g.add(cyl(1.5, 1.5, 0.1, 18, M.water, 0, 0.63, 0));
  g.add(cyl(0.34, 0.46, 1.35, 12, M.stoneLight, 0, 1.28, 0));
  g.add(cyl(0.86, 0.72, 0.22, 16, M.stoneLight, 0, 2.0, 0));
  g.add(cyl(0.78, 0.78, 0.08, 16, M.water, 0, 2.14, 0));
  g.add(sph(0.24, M.moonStone, 0, 2.36, 0));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.04, 6, 26), M.moonStoneDim);
  ring.rotation.x = Math.PI / 2; ring.position.y = 2.24; g.add(ring);
  return g;
}
function buildBench(M) {
  const g = new THREE.Group();
  g.add(box(1.9, 0.12, 0.56, M.woodMid, 0, 0.5, 0));
  g.add(box(1.9, 0.5, 0.1, M.woodMid, 0, 0.92, -0.26, -0.18, 0, 0));
  for (const sx of [-0.78, 0.78]) {
    g.add(box(0.14, 0.5, 0.5, M.woodDark, sx, 0.25, 0));
    g.add(box(0.12, 0.62, 0.1, M.woodDark, sx, 0.82, -0.24, -0.18, 0, 0));
  }
  return g;
}
function buildWeaponStand(M) {
  return new THREE.Group();
}

/* ── 캐릭터 폴백 (여신 · 공주 · 주인공) ── */
function buildGoddessStatue(M) {
  const g = new THREE.Group();
  const ro = ROYAL_ROSTER.goddess;
  const robe = M.moonStone, trim = M.moonStoneDim, hair = M.hairPlatinum;
  // 발치 달 무늬 링
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 8, 36), M.gold);
  baseRing.rotation.x = Math.PI / 2; baseRing.position.y = 0.05; g.add(baseRing);
  // 긴 드레스 (아래로 퍼지는 로브)
  g.add(cyl(0.3, 0.86, 2.05, 18, robe, 0, 1.06, 0));
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.075, 8, 30), trim);
  hem.rotation.x = Math.PI / 2; hem.position.y = 0.07; g.add(hem);
  // 허리띠 + 소매
  g.add(cyl(0.3, 0.34, 0.16, 14, M.gold, 0, 2.07, 0));
  g.add(cyl(0.26, 0.32, 0.82, 14, robe, 0, 2.52, 0));
  // 팔 (기도하듯 가슴 앞으로 모은 자세)
  for (const sx of [-1, 1]) {
    const arm = cyl(0.085, 0.1, 0.86, 10, robe, sx * 0.34, 2.5, 0.16, 0.75, 0, sx * 0.5);
    g.add(arm);
    g.add(sph(0.085, M.skin, sx * 0.1, 2.35, 0.5));
  }
  // 어깨 망토
  const cape = cyl(0.16, 0.52, 1.3, 14, trim, 0, 2.4, -0.26, 0.06, 0, 0);
  g.add(cape);
  // 목·머리
  g.add(cyl(0.09, 0.11, 0.2, 12, M.skin, 0, 3.0, 0));
  g.add(sph(0.27, M.skin, 0, 3.26, 0.02, 0.94, 1.06, 0.94));
  // 달빛 백금 머리 (뒤로 흐르는 장발 + 앞머리)
  g.add(sph(0.295, hair, 0, 3.33, -0.03, 1.0, 1.0, 1.0));
  g.add(cyl(0.24, 0.3, 1.15, 14, hair, 0, 2.72, -0.2, 0.1, 0, 0));
  g.add(sph(0.1, hair, -0.2, 3.14, 0.22));
  g.add(sph(0.1, hair, 0.2, 3.14, 0.22));
  // 티아라 + 두 겹 후광
  g.add(cyl(0.245, 0.255, 0.07, 16, M.gold, 0, 3.44, 0));
  const halo1 = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.035, 8, 44), M.gold);
  halo1.position.set(0, 3.3, -0.34); g.add(halo1);
  const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.022, 8, 44), M.moonStone);
  halo2.position.set(0, 3.3, -0.42); g.add(halo2);
  // 달 크레센트 (머리 뒤)
  const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 26, Math.PI * 1.25), M.moonStone);
  crescent.position.set(0, 3.36, -0.3); crescent.rotation.z = Math.PI * 0.375; g.add(crescent);
  return g;
}

function buildPrincessFigure(M) {
  const g = new THREE.Group();
  const ro = ROYAL_ROSTER.princess;
  // 진주빛 청람 드레스
  g.add(cyl(0.26, 0.62, 1.18, 16, M.pearl, 0, 0.66, 0));
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.055, 8, 26), M.pearlTrim);
  hem.rotation.x = Math.PI / 2; hem.position.y = 0.08; g.add(hem);
  g.add(cyl(0.2, 0.26, 0.16, 12, M.pearlTrim, 0, 1.22, 0));
  g.add(cyl(0.19, 0.22, 0.48, 12, M.pearl, 0, 1.46, 0));
  // 팔
  for (const sx of [-1, 1]) g.add(cyl(0.06, 0.075, 0.62, 8, M.pearl, sx * 0.26, 1.42, 0.04, 0.12, 0, sx * 0.16));
  // 목·머리
  g.add(cyl(0.055, 0.07, 0.14, 10, M.skin, 0, 1.72, 0));
  g.add(sph(0.17, M.skin, 0, 1.9, 0.01, 0.95, 1.05, 0.95));
  // 흑발 (긴 생머리 + 앞머리)
  g.add(sph(0.185, M.hairRaven, 0, 1.95, -0.02));
  g.add(cyl(0.15, 0.22, 0.86, 12, M.hairRaven, 0, 1.5, -0.15, 0.08, 0, 0));
  g.add(sph(0.075, M.hairRaven, -0.125, 1.87, 0.14));
  g.add(sph(0.075, M.hairRaven, 0.125, 1.87, 0.14));
  // 작은 티아라
  const tiara = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 6, 20, Math.PI), M.pearlTrim);
  tiara.position.set(0, 2.04, 0.03); g.add(tiara);
  // 어깨 망토
  g.add(cyl(0.12, 0.4, 0.95, 12, M.pearlTrim, 0, 1.42, -0.19, 0.08, 0, 0));
  return g;
}

function buildHeroFigure(M, pickId) {
  const cls = CLASSES[pickId] || CLASSES.warrior;
  const c = new THREE.Color(cls.color);
  const armorMat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.55, emissive: c.clone().multiplyScalar(0.12), emissiveIntensity: 0.6 });
  const clothMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(cls.dark), roughness: 0.88, metalness: 0.08 });
  const accentMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(cls.accent), roughness: 0.5, metalness: 0.35, emissive: new THREE.Color(cls.color), emissiveIntensity: 0.35 });
  const g = new THREE.Group();
  // 다리 + 장화
  for (const sx of [-1, 1]) {
    g.add(cyl(0.085, 0.105, 0.84, 10, clothMat, sx * 0.13, 0.42, 0));
    g.add(box(0.19, 0.16, 0.32, M.iron, sx * 0.13, 0.08, 0.05));
  }
  // 몸통 + 흉갑
  g.add(cyl(0.23, 0.29, 0.62, 12, armorMat, 0, 1.13, 0));
  g.add(cyl(0.3, 0.24, 0.16, 12, accentMat, 0, 1.42, 0));
  g.add(box(0.5, 0.1, 0.34, M.woodDark, 0, 0.88, 0));
  g.add(box(0.12, 0.12, 0.05, M.gold, 0, 0.88, 0.19));
  // 팔
  for (const sx of [-1, 1]) {
    g.add(cyl(0.07, 0.085, 0.6, 8, armorMat, sx * 0.36, 1.12, 0.02, 0.14, 0, sx * 0.2));
    g.add(sph(0.085, clothMat, sx * 0.42, 0.82, 0.06));
  }
  // 머리 · 직업별 두식
  g.add(cyl(0.07, 0.09, 0.14, 10, M.skin, 0, 1.54, 0));
  g.add(sph(0.155, M.skin, 0, 1.7, 0.01, 0.95, 1.05, 0.95));
  if (pickId === 'warrior') {
    g.add(sph(0.175, M.stoneLight, 0, 1.75, 0, 1, 0.95, 1));
    g.add(box(0.05, 0.2, 0.06, M.stoneLight, 0, 1.68, 0.16));
    g.add(box(0.06, 0.26, 0.34, accentMat, 0, 1.93, -0.02));
  } else {
    // 후드 (마법사·도적·궁수)
    g.add(sph(0.19, clothMat, 0, 1.74, -0.03, 1, 1.08, 1.05));
    g.add(cyl(0.17, 0.26, 0.34, 10, clothMat, 0, 1.52, -0.1, 0.25, 0, 0));
    g.add(sph(0.14, M.skin, 0, 1.7, 0.05));
  }
  // 망토
  g.add(box(0.66, 1.02, 0.06, clothMat, 0, 1.08, -0.22, 0.12, 0, 0));
  g.add(box(0.68, 0.16, 0.08, accentMat, 0, 1.5, -0.2, 0.12, 0, 0));
  // 직업별 절차 무기 (GLB 무기는 mountSlot 후 별도 부착)
  if (pickId === 'warrior') {
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.07, 18), armorMat);
    shield.rotation.z = Math.PI / 2; shield.position.set(-0.5, 1.0, 0.12); g.add(shield);
    const boss = sph(0.11, M.gold, -0.54, 1.0, 0.12); g.add(boss);
  } else if (pickId === 'ranger') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.022, 6, 22, Math.PI), M.woodMid);
    bow.position.set(-0.46, 1.05, 0.12); bow.rotation.z = -Math.PI / 2; bow.rotation.y = 0.3; g.add(bow);
    g.add(box(0.012, 1.04, 0.012, M.clothCream, -0.46, 1.05, 0.12));
  } else if (pickId === 'mage') {
    g.add(cyl(0.03, 0.035, 1.65, 8, M.woodMid, 0.5, 1.25, 0.08));
    g.add(sph(0.1, M.moonStone, 0.5, 2.12, 0.08));
  }
  // 직업 문장 빛 (발밑 작은 링)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.025, 6, 30), accentMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.04; g.add(ring);
  return g;
}

function buildDogFigure(M) {
  const g = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.9, metalness: 0 });
  const furDark = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9, metalness: 0 });
  g.add(box(0.72, 0.34, 0.34, fur, 0, 0.5, 0));
  g.add(box(0.3, 0.32, 0.3, fur, 0.42, 0.68, 0.02));
  g.add(box(0.2, 0.16, 0.2, furDark, 0.62, 0.62, 0.02));
  for (const sx of [-0.26, 0.24]) for (const sz of [-0.12, 0.12]) g.add(cyl(0.055, 0.06, 0.42, 8, fur, sx, 0.22, sz));
  g.add(box(0.08, 0.08, 0.3, fur, -0.38, 0.64, -0.02, 0, 0.3, 0.6));
  for (const sz of [-0.09, 0.09]) g.add(box(0.1, 0.14, 0.05, furDark, 0.44, 0.86, sz));
  return g;
}

/* 폴백 타입 → 빌더 */
const FALLBACK_BUILDERS = {
  stoneWall: buildStoneWall,
  roundTower: buildRoundTower,
  gatehouse: buildGatehouse,
  innHouse: buildInnHouse,
  forgeHouse: buildForgeHouse,
  shopHouse: buildShopHouse,
  anvil: buildAnvil,
  weaponRack: buildWeaponRack,
  woodenCart: buildWoodenCart,
  campfirePot: buildCampfirePot,
  lampPost: buildLampPost,
  signpost: buildSignpost,
  fountain: buildFountain,
  bench: buildBench,
  weaponStand: buildWeaponStand,
  goddessStatue: buildGoddessStatue,
  princessFigure: buildPrincessFigure,
  heroFigure: (M, ctx) => buildHeroFigure(M, ctx.pickId),
  dogFigure: buildDogFigure,
  none: () => new THREE.Group(),
};

/* ═══════════════════════════════════════════════════════════════════════════
   3) mountSlot — 블록 슬롯 하나를 로드·중앙정렬·접지·스케일·틴트 적용, 실패 시 폴백
   ═══════════════════════════════════════════════════════════════════════════ */
/**
 * @param {object} slot  asset_slots.js 슬롯 객체 { slotId, category, glbPath, fallbackType, targetHeight, pos, rotY, tint, roughness, metalness, zScale? }
 * @param {THREE.Object3D} parent
 * @param {object} ctx  { loader, glbCache, M, pickId, extraMats, ... }
 * @returns {Promise<{holder: THREE.Group, slot: object, source: 'glb'|'fallback', fallbackType: string, error?: string}>}
 */
export async function mountSlot(slot, parent, ctx) {
  const holder = new THREE.Group();
  holder.name = 'slot:' + slot.slotId;
  holder.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
  holder.rotation.y = slot.rotY || 0;
  holder.userData = { slotId: slot.slotId, category: slot.category, source: 'fallback', slot };
  parent.add(holder);

  // 1) 절차 폴백을 먼저 즉시 세운다 (GLB 가 늦거나 실패해도 화면이 비지 않음)
  const builder = FALLBACK_BUILDERS[slot.fallbackType] || FALLBACK_BUILDERS.none;
  let fallback = null;
  if (slot.fallbackType !== 'none') {
    fallback = builder(ctx.M, ctx);
    holder.add(fallback);
  }

  let source = 'fallback';
  let error = null;
  // 2) glbPath 가 있으면 로드 → 성공 시 폴백 제거 후 GLB 인스턴스 장착
  if (slot.glbPath) {
    try {
      const gltf = await loadGltf(ctx, slot.glbPath);
      const inst = prepareGlbInstance(gltf.scene, slot);
      if (fallback) { holder.remove(fallback); disposeTree(fallback); fallback = null; }
      holder.add(inst);
      source = 'glb';
    } catch (e) {
      error = (e && e.message) ? e.message : String(e);
      // 폴백 유지 (콘솔 에러 없이 조용히 대체)
    }
  }
  holder.userData.source = source;
  if (error) holder.userData.glbError = error;
  return { holder, slot, source, fallbackType: slot.fallbackType, error: error || undefined };
}

function loadGltf(ctx, path) {
  if (!ctx.glbCache.has(path)) {
    const p = ctx.loader.loadAsync(path);
    ctx.glbCache.set(path, p);
  }
  return ctx.glbCache.get(path);
}

/** GLB 원본을 건드리지 않고 복제 → 자동 중앙정렬 XZ · 접지(Y=0) · targetHeight 스케일 · tint/rough/metal 적용 */
export function prepareGlbInstance(srcScene, slot) {
  const obj = srcScene.clone(true);
  // 재질은 인스턴스별로 복제(텍스처·지오메트리는 공유)
  obj.traverse((n) => {
    if (!n.isMesh) return;
    n.castShadow = true; n.receiveShadow = true;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    const cloned = mats.map((m) => {
      const c = m.clone();
      if (slot.tint !== undefined && slot.tint !== null && c.color) c.color.setScalar(slot.tint);
      if (slot.roughness !== undefined && slot.roughness !== null && 'roughness' in c) c.roughness = slot.roughness;
      if (slot.metalness !== undefined && slot.metalness !== null && 'metalness' in c) c.metalness = slot.metalness;
      return c;
    });
    n.material = Array.isArray(n.material) ? cloned : cloned[0];
  });
  // Z 두께 보정 → 높이 기준 스케일 → XZ 중앙 · 바닥 접지
  const zScale = slot.zScale || 1;
  obj.scale.set(1, 1, zScale);
  obj.updateMatrixWorld(true);
  let bb = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3(); bb.getSize(size);
  const s = (slot.targetHeight && size.y > 1e-6) ? slot.targetHeight / size.y : 1;
  obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
  bb = new THREE.Box3().setFromObject(obj);
  const center = new THREE.Vector3(); bb.getCenter(center);
  obj.position.x -= center.x; obj.position.z -= center.z; obj.position.y -= bb.min.y;
  obj.updateMatrixWorld(true);
  obj.userData.grounded = { height: +(bb.max.y - bb.min.y).toFixed(3), width: +(bb.max.x - bb.min.x).toFixed(3), depth: +(bb.max.z - bb.min.z).toFixed(3) };
  return obj;
}

function disposeTree(root) {
  root.traverse((n) => {
    if (n.isMesh || n.isPoints) {
      if (n.geometry) n.geometry.dispose();
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      for (const m of mats) if (m && m.dispose) m.dispose();
    }
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   4) 3D 하늘 (황혼 → 초저녁 그라데이션 돔) — 노을 지는 서쪽 + 달빛 별
   ═══════════════════════════════════════════════════════════════════════════ */
function createSkyDome() {
  const geo = new THREE.SphereGeometry(210, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x0a1433) },
      uMid: { value: new THREE.Color(0x3d3468) },
      uHorizon: { value: new THREE.Color(0xe8904e) },
      uSunDir: { value: new THREE.Vector3(-0.82, 0.10, -0.42).normalize() },
      uSun: { value: new THREE.Color(0xffc27a) },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop, uMid, uHorizon, uSun, uSunDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.08, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
        col = mix(col, uTop, smoothstep(0.16, 0.62, h));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSun * pow(sd, 22.0) * 0.55 * (1.0 - smoothstep(0.0, 0.35, h));
        col += uSun * pow(sd, 3.0) * 0.18 * (1.0 - smoothstep(0.0, 0.5, h));
        // 지평선 아래는 어두운 지면색
        col = mix(col, vec3(0.06, 0.07, 0.10), smoothstep(0.0, -0.08, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/* 별 — 상단 하늘에만 옅게 (가산 포인트) */
function createStars() {
  const N = 260, pos = new Float32Array(N * 3), rnd = rng(31337);
  for (let i = 0; i < N; i++) {
    const a = rnd() * Math.PI * 2, e = 0.16 + rnd() * 1.0, r = 195;
    pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    pos[i * 3 + 1] = Math.sin(e) * r;
    pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return p;
}

/* ═══════════════════════════════════════════════════════════════════════════
   5) createVillageScene
   ═══════════════════════════════════════════════════════════════════════════ */
export function createVillageScene({ canvas, container, pickId = 'warrior', onZoneChange = null, onToast = null } = {}) {
  const isSmall = typeof window !== 'undefined' && Math.min(window.innerWidth || 1440, window.innerHeight || 900) < 520;
  const isMobileLike = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && isSmall);

  /* ── 렌더러 ── */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileLike ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x2a2542, 54, 150);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 420);

  const vfx = createVfx({ anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4) });

  /* ── 텍스처·재질 ── */
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);
  const tex = {
    grass: _tex(drawGrassCanvas(512), aniso, { repeat: [16, 16] }),
    cobble: _tex(drawCobbleCanvas(512), aniso, { repeat: [1, 1] }),
    brick: _tex(drawBrickCanvas(512), aniso, { repeat: [2.2, 1.6] }),
    roof: _tex(drawRoofCanvas(512), aniso, { repeat: [3.4, 2.4] }),
    plaster: _tex(drawPlasterCanvas(512), aniso, { repeat: [2.5, 1.8] }),
    wood: _tex(drawWoodCanvas(512), aniso, { repeat: [1.5, 1.5] }),
  };
  const M = makeMaterials(tex);
  const extraMats = new Set();
  const signTextures = [];
  const ctx = {
    loader: new GLTFLoader(), glbCache: new Map(), M, pickId, extraMats, signTextures,
    scene, renderer, camera, vfx,
  };

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0x8a9ce0, 0x33281b, 1.1);
  scene.add(hemi);
  const moonKey = new THREE.DirectionalLight(0xc4d2ff, 2.3);
  moonKey.position.set(12, 30, 24);
  moonKey.castShadow = true;
  moonKey.shadow.mapSize.set(isMobileLike ? 1024 : 2048, isMobileLike ? 1024 : 2048);
  moonKey.shadow.camera.near = 1; moonKey.shadow.camera.far = 95;
  moonKey.shadow.camera.left = -34; moonKey.shadow.camera.right = 34; moonKey.shadow.camera.top = 30; moonKey.shadow.camera.bottom = -30;
  moonKey.shadow.bias = -0.0006;
  scene.add(moonKey); scene.add(moonKey.target); moonKey.target.position.set(0, 0, 0);
  const duskFill = new THREE.DirectionalLight(0xff9a5a, 0.62);
  duskFill.position.set(-30, 9, -8);
  scene.add(duskFill);
  const rimLight = new THREE.DirectionalLight(0x8ea8ff, 0.5);
  rimLight.position.set(14, 16, -26);
  scene.add(rimLight);

  /* ── 하늘 돔 + 별 + 지면 ── */
  const sky = createSkyDome(); scene.add(sky);
  const stars = createStars(); scene.add(stars);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(170, 170, 1, 1), M.grass);
  ground.rotation.x = -Math.PI / 2; ground.position.y = 0; ground.receiveShadow = true;
  scene.add(ground);

  // 중앙 광장 자갈 원판 + 테두리
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(VILLAGE_BOUNDS.plazaRadius, 64), M.cobble);
  plaza.material = M.cobble.clone(); plaza.material.map = tex.cobble.clone(); plaza.material.map.repeat.set(6, 6); plaza.material.map.needsUpdate = true;
  extraMats.add(plaza.material); signTextures.push(plaza.material.map);
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.03; plaza.receiveShadow = true;
  scene.add(plaza);
  const plazaRing = new THREE.Mesh(new THREE.RingGeometry(VILLAGE_BOUNDS.plazaRadius, VILLAGE_BOUNDS.plazaRadius + 0.42, 64), M.cobbleEdge);
  plazaRing.rotation.x = -Math.PI / 2; plazaRing.position.y = 0.032; plazaRing.receiveShadow = true; scene.add(plazaRing);

  // 방사형 자갈길 5개 (서 성문 · 동 대장간 · 남서 여관 · 남동 만물상 · 북 분수)
  const pathMatBase = M.cobble.clone(); pathMatBase.map = tex.cobble.clone(); pathMatBase.map.repeat.set(1, 1); pathMatBase.map.needsUpdate = true;
  extraMats.add(pathMatBase); signTextures.push(pathMatBase.map);
  function addPath(x0, z0, x1, z1, width, y = 0.022) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const g = new THREE.PlaneGeometry(width, len);
    const m = pathMatBase.clone(); m.map = pathMatBase.map.clone(); m.map.repeat.set(Math.max(1, width / 2.4), Math.max(1, len / 2.4)); m.map.needsUpdate = true;
    extraMats.add(m); signTextures.push(m.map);
    const mesh = new THREE.Mesh(g, m);
    mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = -Math.atan2(dx, dz);
    mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  // 서쪽 성문로 (넓은 대로 — 성문 → 신전 시야 개방)
  addPath(-6.7, 0, -20.9, 0, 4.2);
  // 동쪽 대장간로 (북동 대장간 앞마당으로)
  addPath(6.5, -1.8, 15.2, -4.3, 3.4);
  // 남서 여관로 (여관 앞마당 모닥불로)
  addPath(-3.5, 4.95, -6.4, 11.8, 3.0);
  // 남동 만물상로
  addPath(3.5, 4.95, 7.4, 11.2, 3.0);
  // 북쪽 분수로 + 분수 광장
  addPath(0, -6.7, 0, -9.2, 3.0);
  const fountainPad = new THREE.Mesh(new THREE.CircleGeometry(4.1, 40), pathMatBase.clone());
  fountainPad.material.map = pathMatBase.map.clone(); fountainPad.material.map.repeat.set(3.4, 3.4); fountainPad.material.map.needsUpdate = true;
  extraMats.add(fountainPad.material); signTextures.push(fountainPad.material.map);
  fountainPad.rotation.x = -Math.PI / 2; fountainPad.position.set(0, 0.024, -10.4); fountainPad.receiveShadow = true; scene.add(fountainPad);
  // 광장 남쪽 입구 패드 (카메라 쪽 진입로)
  addPath(0, 6.7, 0, 10.6, 3.2);
  // 대장간·여관 흙마당
  const forgeDirt = new THREE.Mesh(new THREE.CircleGeometry(5.0, 30), M.dirt);
  forgeDirt.rotation.x = -Math.PI / 2; forgeDirt.position.set(16.6, 0.018, -4.8); forgeDirt.receiveShadow = true; scene.add(forgeDirt);
  const innDirt = new THREE.Mesh(new THREE.CircleGeometry(4.6, 30), M.dirt);
  innDirt.rotation.x = -Math.PI / 2; innDirt.position.set(-7.8, 0.018, 12.6); innDirt.receiveShadow = true; scene.add(innDirt);

  /* ── 중앙 신전 기단 (절차 고정 구조물) ── */
  const pedestal = new THREE.Group(); scene.add(pedestal);
  const pedBase = cyl(2.45, 2.72, 0.32, 10, M.stonePlain, 0, 0.16, 0); pedestal.add(pedBase);
  const pedDrum = cyl(1.95, 2.12, 0.5, 36, M.stone, 0, 0.57, 0); pedestal.add(pedDrum);
  const pedTop = cyl(1.86, 1.94, 0.24, 36, M.stoneLight, 0, 0.94, 0); pedestal.add(pedTop);
  const pedTrim = new THREE.Mesh(new THREE.TorusGeometry(1.88, 0.05, 8, 48), M.gold); pedTrim.rotation.x = Math.PI / 2; pedTrim.position.y = 1.07; pedestal.add(pedTrim);
  // 달빛 문양 원판 (기단 위)
  const pedDisc = new THREE.Mesh(new THREE.CircleGeometry(1.8, 48), new THREE.MeshStandardMaterial({ color: 0xcfd8ef, roughness: 0.55, metalness: 0.2, emissive: 0x6f86e8, emissiveIntensity: 0.35 }));
  extraMats.add(pedDisc.material);
  pedDisc.rotation.x = -Math.PI / 2; pedDisc.position.y = 1.065; pedestal.add(pedDisc);
  // 기단 주위 4방위 작은 달석
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    pedestal.add(cyl(0.14, 0.2, 0.62, 6, M.moonStoneDim, Math.cos(a) * 1.5, 1.37, Math.sin(a) * 1.5));
  }

  /* ── VFX: 발밑 룬 원판 + 신전 횃불 4기 + 화덕 불 + 모닥불 ── */
  const runeAnchor = VFX_ANCHORS.shrineRune;
  const rune = vfx.createRuneCircle({ radius: runeAnchor.radius, palette: runeAnchor.palette, veil: true, veilHeight: 1.5, seed: 0.7, light: true, motes: true });
  rune.group.position.set(runeAnchor.pos[0], runeAnchor.pos[1], runeAnchor.pos[2]);
  rune.group.position.y = 0.036;
  scene.add(rune.group);

  const torches = [];
  for (const ta of VFX_ANCHORS.shrineTorches) {
    const t = vfx.createTorch({ height: 3.35, flameScale: 0.6, seed: ta.seed, lightColor: 0xffb066, lightIntensity: 27, lightDistance: 17 });
    t.group.position.set(ta.pos[0], 0, ta.pos[2]);
    scene.add(t.group);
    torches.push(t);
  }

  // 대장간 화덕 불 (3겹 노이즈 화염 · 뜨거운 주황)
  const ff = VFX_ANCHORS.forgeFire;
  const forgeFire = vfx.createCampfire({ scale: ff.scale, seed: ff.seed, lightIntensity: 95, lightDistance: 28, lightColor: 0xff8438, poolSize: 8.0, smoke: true, withPit: true });
  forgeFire.group.position.set(ff.pos[0], 0, ff.pos[2]);
  scene.add(forgeFire.group);

  // 여관 모닥불 (가마솥 아래 — 가마솥 GLB 는 슬롯이 담당)
  const ic = VFX_ANCHORS.innCampfire;
  const innFire = vfx.createCampfire({ scale: 0.82, seed: ic.seed, lightIntensity: 52, lightDistance: 21, lightColor: 0xff8f42, poolSize: 5.4, smoke: true, withPit: false });
  innFire.group.position.set(ic.pos[0], ic.pos[1], ic.pos[2]);
  scene.add(innFire.group);

  // 대장간 굴뚝 연기
  {
    const cs = VFX_ANCHORS.forgeChimneySmoke;
    const smMat = vfx.makeMoteMaterial({ span: 4.6, size: 1, opacity: 0.17, colA: 0x8a7d76, colB: 0x3d3835, style: 5, smoke: true });
    const sm = vfx.makePoints(vfx.makeMoteGeometry(34, 0.12, 0.5, 0.5, 1.1, 7777), smMat);
    sm.position.set(cs.pos[0], cs.pos[1], cs.pos[2]); sm.renderOrder = 1; scene.add(sm);
    const tick = (t) => { smMat.uniforms.uTime.value = t + 7.0; };
    vfx.update.__extra = tick; // 문서화용 — 실제 갱신은 아래 animate 에서 직접 호출
    ctx.chimneySmokeTick = tick;
  }

  // 정원수 2그루 (북서·북동 모서리 앞 — 시야 방해 없음)
  for (const [tx, tz, sc] of [[-19.6, -11.6, 1.0], [13.2, -12.3, 1.08], [-20.4, 11.2, 0.9]]) {
    const tr = new THREE.Group();
    tr.add(cyl(0.26 * sc, 0.4 * sc, 3.2 * sc, 8, M.trunk, 0, 1.6 * sc, 0));
    tr.add(sph(1.55 * sc, M.leaf, 0, 4.1 * sc, 0, 1, 0.9, 1));
    tr.add(sph(1.15 * sc, M.leafWarm, 0.9 * sc, 3.4 * sc, 0.3 * sc));
    tr.add(sph(1.05 * sc, M.leaf, -0.85 * sc, 3.6 * sc, -0.35 * sc));
    tr.position.set(tx, 0, tz); scene.add(tr);
  }

  /* ── 슬롯 마운트 (GLB + 폴백) ── */
  const worldRoot = new THREE.Group(); worldRoot.name = 'village-slots'; scene.add(worldRoot);
  const slotResults = new Map();
  const mountPromises = [];
  for (const slot of VILLAGE_SLOTS) {
    const p = mountSlot(slot, worldRoot, ctx).then((res) => {
      slotResults.set(slot.slotId, res);
      return res;
    });
    mountPromises.push(p);
  }
  // 주인공 직업 무기(GL) 를 주인공 손에 부착 — hero 슬롯 마운트 후
  let heroWeaponAttached = null;
  const heroPromise = mountPromises[VILLAGE_SLOTS.findIndex((s) => s.slotId === 'hero')].then(async (heroRes) => {
    const cls = CLASSES[pickId] || CLASSES.warrior;
    const base = getSlot(cls.weaponSlotId);
    if (!base) return null;
    const attach = HERO_WEAPON_ATTACH[pickId] || HERO_WEAPON_ATTACH.warrior;
    const wSlot = { ...base, slotId: base.slotId + '-hero', pos: [0, 0, 0], rotY: 0 };
    const res = await mountSlot(wSlot, heroRes.holder, ctx);
    res.holder.position.set(attach.pos[0], attach.pos[1], attach.pos[2]);
    res.holder.rotation.set(attach.rot[0], attach.rot[1], attach.rot[2]);
    res.holder.scale.setScalar(attach.scale || 1);
    res.holder.name = 'slot:hero-weapon';
    heroWeaponAttached = res;
    return res;
  });
  mountPromises.push(heroPromise);

  /* ── 카메라 리그 (오비트 + 프리셋) ── */
  const camState = { target: new THREE.Vector3(), yaw: 0, pitch: 0.28, dist: 48, fov: 42, tween: null, preset: 'overview' };
  let userTouched = false;

  function applyCamera() {
    const cy = Math.cos(camState.pitch);
    camera.position.set(
      camState.target.x + Math.sin(camState.yaw) * cy * camState.dist,
      camState.target.y + Math.sin(camState.pitch) * camState.dist,
      camState.target.z + Math.cos(camState.yaw) * cy * camState.dist,
    );
    camera.lookAt(camState.target);
  }
  function stretchedPreset(p) {
    // 세로/좁은 화면에서도 5구역이 들어오도록 거리 자동 보정
    const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
    const aspect = W / H;
    const pos = new THREE.Vector3().fromArray(p.pos), tgt = new THREE.Vector3().fromArray(p.target);
    const off = pos.clone().sub(tgt);
    let dist = off.length();
    if (aspect < 1.55) dist *= Math.min(1.9, 1.55 / aspect);
    off.setLength(dist);
    return { pos: tgt.clone().add(off), target: tgt, fov: p.fov };
  }
  function applyPreset(id, immediate = true) {
    const p = CAMERA_PRESETS[id] || CAMERA_PRESETS.overview;
    const q = stretchedPreset(p);
    const off = q.pos.clone().sub(q.target);
    const to = {
      target: q.target.clone(),
      yaw: Math.atan2(off.x, off.z),
      pitch: Math.asin(THREE.MathUtils.clamp(off.y / off.length(), -0.99, 0.99)),
      dist: off.length(),
      fov: q.fov,
    };
    camState.preset = id;
    if (immediate) {
      camState.target.copy(to.target); camState.yaw = to.yaw; camState.pitch = to.pitch; camState.dist = to.dist; camState.fov = to.fov;
      camera.fov = to.fov; camera.updateProjectionMatrix(); applyCamera();
    } else {
      camState.tween = { t: 0, dur: 1.1, from: { target: camState.target.clone(), yaw: camState.yaw, pitch: camState.pitch, dist: camState.dist, fov: camState.fov }, to };
    }
    if (typeof onZoneChange === 'function') onZoneChange(id);
  }

  /* ── 크기 조절 ── */
  function resize() {
    const W = Math.max(1, container ? container.clientWidth : window.innerWidth);
    const H = Math.max(1, container ? container.clientHeight : window.innerHeight);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const px = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    vfx.setPixelScale(px);
    if (!userTouched) applyPreset(camState.preset, true);
  }

  /* ── 입력: 드래그 오비트 · 휠 · 핀치 · WASD 이동 ── */
  const pointers = new Map();
  let lastPinch = null;
  const dom = renderer.domElement;
  const keys = new Set();
  function onPointerDown(e) {
    userTouched = true; camState.tween = null;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dom.setPointerCapture) { try { dom.setPointerCapture(e.pointerId); } catch (_) { /* noop */ } }
    if (pointers.size === 2) { const pts = [...pointers.values()]; lastPinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y); }
  }
  function onPointerMove(e) {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      camState.yaw -= dx * 0.0042;
      camState.pitch = THREE.MathUtils.clamp(camState.pitch + dy * 0.0032, 0.06, 1.15);
      applyCamera();
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinch && d > 0) {
        camState.dist = THREE.MathUtils.clamp(camState.dist * (lastPinch / d), 10, 85);
        applyCamera();
      }
      lastPinch = d;
    }
  }
  function onPointerUp(e) { pointers.delete(e.pointerId); if (pointers.size < 2) lastPinch = null; }
  function onWheel(e) {
    userTouched = true; camState.tween = null;
    camState.dist = THREE.MathUtils.clamp(camState.dist + e.deltaY * 0.022, 10, 85);
    applyCamera();
  }
  function onKeyDown(e) { keys.add(e.code); }
  function onKeyUp(e) { keys.delete(e.code); }
  function onResize() { resize(); }

  dom.addEventListener('pointerdown', onPointerDown);
  dom.addEventListener('pointermove', onPointerMove);
  dom.addEventListener('pointerup', onPointerUp);
  dom.addEventListener('pointercancel', onPointerUp);
  dom.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);

  /* ── 주인공 이동 (WASD · 화면 안 클램프 · 기단 회피) ── */
  const heroMove = { x: HERO_START.pos[0], z: HERO_START.pos[2], speed: 4.2, group: null };
  function updateHero(dt) {
    const heroRes = slotResults.get('hero');
    if (!heroRes) return;
    heroMove.group = heroRes.holder;
    let mx = 0, mz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (mx || mz) {
      const len = Math.hypot(mx, mz);
      mx /= len; mz /= len;
      // 카메라 yaw 기준 이동
      const sin = Math.sin(camState.yaw), cos = Math.cos(camState.yaw);
      const wx = mx * cos + mz * sin, wz = -mx * sin + mz * cos;
      heroMove.x += wx * heroMove.speed * dt;
      heroMove.z += wz * heroMove.speed * dt;
      const B = VILLAGE_BOUNDS;
      heroMove.x = THREE.MathUtils.clamp(heroMove.x, -B.halfW + 3.2, B.halfW - 3.2);
      heroMove.z = THREE.MathUtils.clamp(heroMove.z, -B.halfD + 3.2, B.halfD - 3.2);
      const pr = Math.hypot(heroMove.x, heroMove.z);
      if (pr < 2.9) { heroMove.x = (heroMove.x / (pr || 1)) * 2.9; heroMove.z = (heroMove.z / (pr || 1)) * 2.9; }
      heroRes.holder.rotation.y = Math.atan2(wx, wz);
      heroRes.holder.position.x = heroMove.x; heroRes.holder.position.z = heroMove.z;
      heroRes.holder.position.y = Math.abs(Math.sin(animT * 9.5)) * 0.05;
    }
  }

  /* ── 애니메이션 루프 ── */
  let animT = 0, lastWall = performance.now(), rafId = 0, disposed = false, frames = 0;
  const clock = new THREE.Clock();
  let lastFps = 0, fpsAcc = 0, fpsFrames = 0;
  function animate() {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    animT += dt;
    const now = performance.now();
    // 카메라 트윈
    if (camState.tween) {
      const tw = camState.tween;
      tw.t += dt / tw.dur;
      const k = THREE.MathUtils.clamp(tw.t, 0, 1), e = k * k * (3 - 2 * k);
      camState.target.lerpVectors(tw.from.target, tw.to.target, e);
      camState.yaw = THREE.MathUtils.lerp(tw.from.yaw, tw.to.yaw, e);
      camState.pitch = THREE.MathUtils.lerp(tw.from.pitch, tw.to.pitch, e);
      camState.dist = THREE.MathUtils.lerp(tw.from.dist, tw.to.dist, e);
      camState.fov = THREE.MathUtils.lerp(tw.from.fov, tw.to.fov, e);
      camera.fov = camState.fov; camera.updateProjectionMatrix();
      applyCamera();
      if (k >= 1) camState.tween = null;
    }
    updateHero(dt);
    vfx.update(animT);
    if (ctx.chimneySmokeTick) ctx.chimneySmokeTick(animT);
    // 달빛·별 은은한 호흡
    stars.rotation.y = animT * 0.004;
    renderer.render(scene, camera);
    frames++;
    // FPS 계측
    fpsAcc += (now - lastWall) / 1000; lastWall = now; fpsFrames++;
    if (fpsAcc >= 0.5) { lastFps = Math.round(fpsFrames / fpsAcc); fpsAcc = 0; fpsFrames = 0; }
  }

  /* ── 준비 완료 Promise (모든 슬롯 마운트 종료) ── */
  let readyResolve; const readyPromise = new Promise((res) => { readyResolve = res; });
  let assetsReport = null;
  Promise.allSettled(mountPromises).then((settled) => {
    const rows = [];
    for (const [slotId, r] of slotResults) rows.push({ slotId, source: r.source, fallbackType: r.fallbackType, error: r.error || null });
    if (heroWeaponAttached) rows.push({ slotId: 'hero-weapon', source: heroWeaponAttached.source, fallbackType: heroWeaponAttached.fallbackType, error: heroWeaponAttached.error || null });
    assetsReport = {
      total: rows.length,
      glb: rows.filter((r) => r.source === 'glb').length,
      fallback: rows.filter((r) => r.source === 'fallback').length,
      errors: rows.filter((r) => r.error),
      rows,
      heroWeapon: heroWeaponAttached ? heroWeaponAttached.source : null,
    };
    readyResolve(assetsReport);
  });

  // 초기 카메라·크기
  applyPreset('overview', true);
  resize();
  animate();
  // 첫 리사이즈 후 한 번 더 (컨테이너 레이아웃 반영)
  requestAnimationFrame(() => { if (!disposed) resize(); });

  function focusZone(zoneId) {
    if (!CAMERA_PRESETS[zoneId]) return;
    userTouched = true;
    applyPreset(zoneId, false);
  }

  function resetView() {
    userTouched = false;
    applyPreset('overview', false);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    dom.removeEventListener('pointerdown', onPointerDown);
    dom.removeEventListener('pointermove', onPointerMove);
    dom.removeEventListener('pointerup', onPointerUp);
    dom.removeEventListener('pointercancel', onPointerUp);
    dom.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', onResize);
    vfx.dispose();
    for (const t of Object.values(tex)) t.dispose();
    for (const m of extraMats) m.dispose();
    for (const t of signTextures) t.dispose();
    for (const m of Object.values(M)) m.dispose();
    scene.traverse((n) => {
      if (n.isMesh || n.isPoints) {
        if (n.geometry) n.geometry.dispose();
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        for (const m of mats) if (m && m !== undefined && m.dispose && !Object.values(M).includes(m) && !extraMats.has(m)) { /* 공유 재질은 위에서 이미 해제 */ }
      }
    });
    scene.clear();
    renderer.dispose();
  }

  return {
    scene, camera, renderer, vfx, ctx,
    slots: slotResults,
    ready: readyPromise,
    get assetsReport() { return assetsReport; },
    focusZone, resetView, applyPreset, dispose,
    setPresetForTest(id) { userTouched = true; camState.tween = null; applyPreset(id, true); },
    setCamForTest(pos, target, fov) {
      userTouched = true; camState.tween = null;
      const p = new THREE.Vector3().fromArray(pos), t = new THREE.Vector3().fromArray(target);
      const off = p.clone().sub(t);
      camState.target.copy(t); camState.fov = fov || camera.fov;
      camState.dist = off.length(); camState.yaw = Math.atan2(off.x, off.z);
      camState.pitch = Math.asin(THREE.MathUtils.clamp(off.y / off.length(), -0.99, 0.99));
      camera.fov = camState.fov; camera.updateProjectionMatrix(); applyCamera();
    },
    state() {
      return {
        preset: camState.preset, frames, fps: lastFps,
        camera: { pos: camera.position.toArray().map((v) => +v.toFixed(2)), target: camState.target.toArray().map((v) => +v.toFixed(2)), fov: +camera.fov.toFixed(1) },
        hero: { x: +heroMove.x.toFixed(2), z: +heroMove.z.toFixed(2) },
        renderer: { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, size: [renderer.domElement.width, renderer.domElement.height], dpr: renderer.getPixelRatio() },
        vfx: { ...vfx.stats },
        pickId,
      };
    },
  };
}

/* 주인공 손 위치 — 직업별 GLB 무기 부착 오프셋 (hero 로컬 좌표) */
const HERO_WEAPON_ATTACH = {
  warrior: { pos: [0.44, 0.56, 0.1], rot: [0.05, 0.1, 0.14], scale: 0.94 },
  mage: { pos: [0.48, 0.16, 0.08], rot: [0.02, 0.05, 0.04], scale: 0.98 },
  rogue: { pos: [0.42, 0.86, 0.14], rot: [0.1, 0.1, -0.32], scale: 1.0 },
  ranger: { pos: [0.42, 0.86, 0.14], rot: [0.1, 0.1, -0.32], scale: 1.0 },
};

export default createVillageScene;
