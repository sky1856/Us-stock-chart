// asset_stash.js — 《다크 솔트》 마을 리모델링 에셋 2조 ③ 철제 개인창고 (Horadric-style Stash)
// ─────────────────────────────────────────────────────────────────────────
// 독립 Three.js ES 모듈. 본체 dungeon3d.js에서 바로 import 해서 쓴다.
//
//   import { createStash } from './asset_stash.js';
//   const stash = createStash({ texUrl: new URL('./tex-stash.png', import.meta.url).href });
//   floorGroup.add(stash.group);      // 발바닥 Y=0, 정면 +Z, 중심 원점
//   // 매 프레임: stash.update(timeSeconds, dtSeconds);
//   // 상호작용: stash.setOpen(true) / stash.toggle() / stash.isOpen
//   // await stash.ready  (텍스처 로드 완료 — 안 기다려도 폴백 텍스처로 즉시 동작)
//   // 정리 시: stash.dispose()
//
// 디자인: 디아2 호라드릭/개인 보관함 감성 — 묵직한 흑철 띠 + 다크 오크 대형 보물 상자,
//         황금 룬 자물쇠 판·황금 룬 고리·금화 더미. 발광 포인트 라이트 + 룬 맥동 훅 포함.
// 규칙: Math.random 금지(시드 PRNG), 전역 상태 없음, lighting은 인스턴스 내부에만 존재.
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

function makeRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function canvasTex(w, h, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function radialGlowTex(inner = 'rgba(255,240,205,1)', mid = 'rgba(255,170,70,0.55)') {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, mid);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function shadowTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.82)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.5)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// ── 폴백 절차 텍스처 (tex-stash.png 로드 실패/대기 중에도 깨지지 않게) ──
function fallbackWoodTex() {
  const rng = makeRng(0x5701);
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2a1c12'; ctx.fillRect(0, 0, w, h);
    const rows = 5;
    for (let r = 0; r < rows; r += 1) {
      const y = (r / rows) * h;
      const n = 0.82 + rng() * 0.3;
      ctx.fillStyle = `rgb(${(72 * n) | 0},${(48 * n) | 0},${(30 * n) | 0})`;
      ctx.fillRect(0, y + 2, w, h / rows - 4);
      ctx.fillStyle = 'rgba(6,3,2,0.85)'; ctx.fillRect(0, y, w, 3);
      for (let k = 0; k < 22; k += 1) {
        ctx.fillStyle = `rgba(${rng() < 0.5 ? '255,220,180' : '8,4,2'},${0.04 + rng() * 0.07})`;
        ctx.fillRect(rng() * w, y + 5 + rng() * (h / rows - 10), 12 + rng() * 90, 1 + rng() * 2);
      }
    }
  });
}

function fallbackPanelTex() {
  // 텍스처 로드 전 임시: 흑철 띠 + 룬 자물쇠 판 느낌의 간단한 캔버스
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#2a1c12'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#0a0604'; ctx.lineWidth = 3;
    for (let y = 60; y < h; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = '#333a44';
    for (const x of [70, 442]) ctx.fillRect(x - 26, 0, 52, h);
    ctx.fillRect(0, 230, w, 52);
    ctx.fillStyle = '#b8893c';
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 92, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f3c56a';
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 70, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#140c06';
    ctx.beginPath(); ctx.arc(w / 2, h / 2 - 14, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(w / 2 - 8, h / 2 - 10, 16, 42);
  });
}

function cropTex(srcImage, sx, sy, sw, sh, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.drawImage(srcImage, sx * srcImage.width, sy * srcImage.height, sw * srcImage.width, sh * srcImage.height, 0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const STASH_SPEC = Object.freeze({
  id: 'stash',
  name: '철제 개인창고',
  version: 1,
  width: 2.94,
  depth: 2.1,
  height: 2.33,
  footprintRadius: 1.93,
  interact: { x: 0, y: 1.0, z: 1.45 },
  anchor: 'ground-center, front faces +Z, sole Y=0',
  textures: ['tex-stash.png'],
  hooks: ['update(time, dt)', 'setOpen(open, instant)', 'toggle()', 'dispose()', 'ready(Promise)'],
});

export function createStash(opts = {}) {
  const texUrl = opts.texUrl || new URL('./tex-stash.png', import.meta.url).href;
  const rng = makeRng(0x5741a5);
  const group = new THREE.Group();
  group.name = 'asset_stash';
  group.userData.assetId = 'stash';

  const geos = new Set();             // 공유 지오메트리(리벳·기둥 등)도 1회만 해제
  const mats = [];
  const texs = new Set();              // 인스턴스가 소유한 모든 텍스처(폴백·비동기 로드·크롭) — dispose 시 정확히 1회만 해제
  const ownTex = (t) => { if (t) texs.add(t); return t; };
  let disposed = false;                // 종료 세대 가드 — 비동기 로더 콜백이 종료 후 도착하면 그룹에 붙이지 않고 즉시 1회 해제
  const track = (g) => { geos.add(g); return g; };
  const mat = (m) => { mats.push(m); return m; };
  const mesh = (geo, m, parent = group) => { const ms = new THREE.Mesh(track(geo), m); parent.add(ms); return ms; };

  /* ── 재질 ─────────────────────────────────────────────── */
  const woodFallback = ownTex(fallbackWoodTex());
  woodFallback.repeat.set(2.2, 1.5);
  const panelFallback = ownTex(fallbackPanelTex());
  const woodMat = mat(new THREE.MeshStandardMaterial({ color: 0x8795ae, map: woodFallback, roughness: 0.86, metalness: 0.04 }));
  const woodSideMat = mat(new THREE.MeshStandardMaterial({ color: 0x7d8ba4, map: woodFallback, roughness: 0.9, metalness: 0.03, side: THREE.DoubleSide }));
  const panelMat = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: panelFallback, roughness: 0.62, metalness: 0.2 }));
  const panelBackMat = mat(new THREE.MeshStandardMaterial({ color: 0xa9b4c8, map: woodFallback, roughness: 0.8, metalness: 0.1 }));
  const ironMat = mat(new THREE.MeshStandardMaterial({ color: 0x3d4553, metalness: 0.84, roughness: 0.44, emissive: 0x05070b, emissiveIntensity: 0.4 }));
  const ironDark = mat(new THREE.MeshStandardMaterial({ color: 0x1c2129, metalness: 0.78, roughness: 0.55 }));
  const goldMat = mat(new THREE.MeshStandardMaterial({ color: 0xb48c46, metalness: 0.9, roughness: 0.34, emissive: 0x241605, emissiveIntensity: 0.22 }));
  const goldBright = mat(new THREE.MeshStandardMaterial({ color: 0xd0a85a, metalness: 0.92, roughness: 0.3, emissive: 0x2c1c06, emissiveIntensity: 0.28 }));
  const gemMat = mat(new THREE.MeshStandardMaterial({ color: 0x3a1e04, emissive: 0xffb04a, emissiveIntensity: 2.2, roughness: 0.25, metalness: 0.2 }));
  const stoneMat = mat(new THREE.MeshStandardMaterial({ color: 0x4b4f5a, roughness: 0.95, metalness: 0.06 }));
  const stoneTrim = mat(new THREE.MeshStandardMaterial({ color: 0x646a78, roughness: 0.9, metalness: 0.08 }));
  const cavityMat = mat(new THREE.MeshBasicMaterial({ color: 0x050302 }));
  const coinMat = mat(new THREE.MeshStandardMaterial({ color: 0xd8a648, metalness: 0.92, roughness: 0.28, emissive: 0x4a2a06, emissiveIntensity: 0.55 }));
  const gemRed = mat(new THREE.MeshStandardMaterial({ color: 0x4a0a0c, emissive: 0xff3a3a, emissiveIntensity: 1.5, roughness: 0.2, metalness: 0.2 }));
  const gemBlue = mat(new THREE.MeshStandardMaterial({ color: 0x0a2040, emissive: 0x5aa8ff, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.2 }));

  /* ── 0) 받침 석조 대좌 (Y=0 기준) ─────────────────────── */
  const plinth = mesh(new THREE.CylinderGeometry(1.6, 1.72, 0.14, 28), stoneMat);
  plinth.position.y = 0.07;
  plinth.name = 'stash_plinth';
  const plinthTrim = mesh(new THREE.TorusGeometry(1.585, 0.028, 6, 40), stoneTrim);
  plinthTrim.rotation.x = -Math.PI / 2; plinthTrim.position.y = 0.142;
  const plinthRing = mesh(new THREE.TorusGeometry(1.46, 0.022, 6, 44), goldMat);
  plinthRing.rotation.x = -Math.PI / 2; plinthRing.position.y = 0.146;
  // 대좌 가장자리 룬 홈 8개
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const g = gemMat; // 작은 룬 못
    const stud = mesh(new THREE.OctahedronGeometry(0.038, 0), g);
    stud.position.set(Math.cos(a) * 1.31, 0.152, Math.sin(a) * 1.31);
  }

  const BASE_Y = 0.14;
  const BODY_W = 2.2, BODY_H = 1.02, BODY_D = 1.56;
  const BODY_CY = BASE_Y + BODY_H / 2;       // 0.65
  const BODY_TOP = BASE_Y + BODY_H;          // 1.16
  const FRONT_Z = BODY_D / 2;                // 0.78

  /* ── 1) 다크 오크 몸통 ───────────────────────────────── */
  const body = mesh(new THREE.BoxGeometry(BODY_W, BODY_H, BODY_D), woodMat);
  body.position.y = BODY_CY;
  body.name = 'stash_body';

  // 정면 룬 자물쇠 아트 패널 (tex-stash.png 원화를 1:1 정사각으로 그대로 사용)
  const panelGeo = new THREE.PlaneGeometry(0.98, 0.98);
  const panel = mesh(panelGeo, panelMat);
  panel.position.set(0, BODY_CY, FRONT_Z + 0.006);
  panel.name = 'stash_front_panel';
  // 패널 액자 — 흑철 테두리
  const frameT = mesh(new THREE.BoxGeometry(1.12, 0.06, 0.055), ironMat); frameT.position.set(0, BODY_CY + 0.52, FRONT_Z + 0.02);
  const frameB = mesh(new THREE.BoxGeometry(1.12, 0.06, 0.055), ironMat); frameB.position.set(0, BODY_CY - 0.52, FRONT_Z + 0.02);
  const frameL = mesh(new THREE.BoxGeometry(0.07, 1.1, 0.055), ironMat); frameL.position.set(-0.525, BODY_CY, FRONT_Z + 0.02);
  const frameR = mesh(new THREE.BoxGeometry(0.07, 1.1, 0.055), ironMat); frameR.position.set(0.525, BODY_CY, FRONT_Z + 0.02);
  // 뒷면 패널 (뒤에서 봐도 밋밋하지 않게)
  const backPanel = mesh(new THREE.PlaneGeometry(0.98, 0.98), panelBackMat);
  backPanel.position.set(0, BODY_CY, -FRONT_Z - 0.006); backPanel.rotation.y = Math.PI;

  /* ── 2) 묵직한 흑철 띠 · 모서리 철판 · 리벳 ───────────── */
  const bandGeoV = new THREE.BoxGeometry(0.17, BODY_H + 0.04, 0.055);
  for (const sx of [-1, 1]) {
    const fb = mesh(bandGeoV, ironMat); fb.position.set(sx * 0.75, BODY_CY, FRONT_Z + 0.02);
    const bb = mesh(bandGeoV, ironMat); bb.position.set(sx * 0.75, BODY_CY, -FRONT_Z - 0.02);
  }
  // 상·하단 가로 철띠
  const railTop = mesh(new THREE.BoxGeometry(BODY_W + 0.1, 0.1, BODY_D + 0.1), ironMat); railTop.position.y = BODY_TOP - 0.045;
  const railBot = mesh(new THREE.BoxGeometry(BODY_W + 0.1, 0.1, BODY_D + 0.1), ironMat); railBot.position.y = BASE_Y + 0.05;
  // 네 모서리 철판 기둥
  const postGeo = new THREE.BoxGeometry(0.17, BODY_H + 0.06, 0.17);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = mesh(postGeo, ironMat);
    post.position.set(sx * (BODY_W / 2 - 0.02), BODY_CY, sz * (BODY_D / 2 - 0.02));
  }
  // 리벳
  const rivetGeo = new THREE.SphereGeometry(0.036, 7, 5);
  const rivetY = [0.33, 0.65, 0.97];
  for (const sx of [-1, 1]) for (const y of rivetY) {
    const rv = mesh(rivetGeo, ironDark); rv.position.set(sx * 0.75, y, FRONT_Z + 0.052);
    const rvB = mesh(rivetGeo, ironDark); rvB.position.set(sx * 0.75, y, -FRONT_Z - 0.052);
  }
  for (let i = 0; i < 4; i += 1) {
    const x = -0.84 + i * 0.56;
    const rt = mesh(rivetGeo, ironDark); rt.position.set(x, BODY_TOP - 0.045, FRONT_Z + 0.055);
    const rb = mesh(rivetGeo, ironDark); rb.position.set(x, BASE_Y + 0.05, FRONT_Z + 0.055);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0.36, 0.94]) {
    const rv = mesh(rivetGeo, ironDark); rv.position.set(sx * (BODY_W / 2 + 0.07), y, sz * (BODY_D / 2 - 0.02));
  }

  /* ── 3) 황금 룬 자물쇠 베젤 (원화 자물쇠를 가리지 않도록 얇은 한 줄 고리) ── */
  const lockY = 0.69;
  const lockBezel = mesh(new THREE.TorusGeometry(0.305, 0.017, 8, 36), goldMat);
  lockBezel.position.set(0, lockY + 0.02, FRONT_Z + 0.024);
  // 베젤 위 룬 못 4개 (그림의 황금 룬 자물쇠 둘레에 박힌 입체 장식)
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const gem = mesh(new THREE.OctahedronGeometry(0.034, 0), gemMat);
    gem.position.set(Math.cos(a) * 0.305, lockY + 0.02 + Math.sin(a) * 0.305, FRONT_Z + 0.044);
    gem.userData.runeGem = true;
  }
  // 패널 모서리 황금 장식 못 4개
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const stud = mesh(new THREE.OctahedronGeometry(0.03, 0), goldMat);
    stud.position.set(sx * 0.47, BODY_CY + sy * 0.47, FRONT_Z + 0.045);
  }

  /* ── 4) 옆 손잡이 고리 ────────────────────────────────── */
  for (const sx of [-1, 1]) {
    const mount = mesh(new THREE.BoxGeometry(0.07, 0.2, 0.2), ironDark);
    mount.position.set(sx * (BODY_W / 2 + 0.01), 0.73, 0);
    const handle = mesh(new THREE.TorusGeometry(0.155, 0.03, 7, 20), ironMat);
    handle.rotation.y = Math.PI / 2;
    handle.position.set(sx * (BODY_W / 2 + 0.075), 0.57, 0);
    handle.name = sx < 0 ? 'stash_handle_l' : 'stash_handle_r';
  }

  /* ── 5) 뚜껑 (뒤쪽 경첩 축 기준으로 열림) ───────────────── */
  const HINGE_Z = -FRONT_Z;         // -0.78
  const LID_R = 0.8;
  const LID_W = BODY_W + 0.04;      // 2.24
  const lid = new THREE.Group();
  lid.name = 'stash_lid';
  lid.position.set(0, BODY_TOP, HINGE_Z);
  group.add(lid);

  // 반원통 뚜껑: 축(Y)→X, 반원이 위쪽(+Y)을 향하도록 회전
  const lidGeo = new THREE.CylinderGeometry(LID_R, LID_R, LID_W, 26, 1, false, 0, Math.PI);
  lidGeo.rotateZ(Math.PI / 2);
  const lidMesh = mesh(lidGeo, woodSideMat, lid);
  lidMesh.position.set(0, 0, LID_R);  // 그룹 원점(경첩)에서 앞으로 +0.78
  lidMesh.name = 'stash_lid_shell';

  // 뚜껑 위 흑철 띠 3개 (반원통 껍질)
  const lidBandGeo = new THREE.CylinderGeometry(LID_R + 0.035, LID_R + 0.035, 0.17, 26, 1, true, 0, Math.PI);
  lidBandGeo.rotateZ(Math.PI / 2);
  for (const bx of [-0.75, 0, 0.75]) {
    const lb = mesh(lidBandGeo, ironMat, lid);
    lb.position.set(bx, 0, LID_R);
  }
  // 뚜껑 위 황금 실선 장식 2줄
  const lidGoldGeo = new THREE.CylinderGeometry(LID_R + 0.016, LID_R + 0.016, 0.04, 26, 1, true, 0, Math.PI);
  lidGoldGeo.rotateZ(Math.PI / 2);
  for (const gx of [-0.38, 0.38]) {
    const lg = mesh(lidGoldGeo, goldMat, lid);
    lg.position.set(gx, 0, LID_R);
  }
  // 뚜껑 앞단 철제 립
  const lidLip = mesh(new THREE.BoxGeometry(LID_W + 0.04, 0.1, 0.1), ironMat, lid);
  lidLip.position.set(0, 0.045, LID_R + LID_R - 0.02); // 앞 가장자리
  // 뚜껑 앞면 룬 못 5개
  for (let i = 0; i < 5; i += 1) {
    const rv = mesh(rivetGeo, ironDark, lid);
    rv.position.set(-0.9 + i * 0.45, 0.06, LID_R + LID_R + 0.032);
  }
  // 뚜껑 꼭대기 황금 능선 (얇게)
  const lidRidge = mesh(new THREE.BoxGeometry(LID_W - 0.3, 0.03, 0.06), goldMat, lid);
  lidRidge.position.set(0, LID_R + 0.024, LID_R);
  // 뚜껑 경첩 2개
  const hingeGeo = new THREE.BoxGeometry(0.28, 0.2, 0.18);
  for (const sx of [-1, 1]) {
    const hg = mesh(hingeGeo, ironDark, lid);
    hg.position.set(sx * 0.72, 0.02, -0.05);
  }
  // 뚜껑 앞 중앙 잠금 고리(hasp) — 뚜껑과 함께 움직임
  const hasp = new THREE.Group();
  hasp.name = 'stash_hasp';
  hasp.position.set(0, 0.1, LID_R + LID_R + 0.015);
  hasp.rotation.x = -0.2;
  lid.add(hasp);
  const haspPlate = mesh(new THREE.BoxGeometry(0.28, 0.38, 0.07), ironDark, hasp);
  const haspGoldEdge = mesh(new THREE.BoxGeometry(0.31, 0.05, 0.08), goldMat, hasp); haspGoldEdge.position.y = 0.15;
  const haspGoldEdge2 = mesh(new THREE.BoxGeometry(0.31, 0.05, 0.08), goldMat, hasp); haspGoldEdge2.position.y = -0.15;
  const haspRing = mesh(new THREE.TorusGeometry(0.105, 0.026, 7, 20), goldMat, hasp);
  haspRing.position.set(0, -0.05, 0.052);
  haspRing.name = 'stash_hasp_ring';

  /* ── 6) 열었을 때 보이는 동전·보물 더미 ─────────────────── */
  const cavity = mesh(new THREE.PlaneGeometry(BODY_W - 0.1, BODY_D - 0.1), cavityMat);
  cavity.rotation.x = -Math.PI / 2; cavity.position.y = BODY_TOP + 0.006;
  const coins = new THREE.Group();
  coins.name = 'stash_treasure';
  coins.visible = false;
  group.add(coins);
  const coinGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.03, 12);
  for (let i = 0; i < 34; i += 1) {
    const rr = Math.sqrt(rng()) * 0.86;
    const a = rng() * Math.PI * 2;
    const x = Math.cos(a) * rr * 0.86, z = Math.sin(a) * rr * 0.62;
    const cn = new THREE.Mesh(track(coinGeo), coinMat);
    cn.position.set(x, BODY_TOP + 0.05 + (1 - rr / 0.9) * 0.1 + rng() * 0.02, z);
    cn.rotation.set((rng() - 0.5) * 0.5, rng() * Math.PI, (rng() - 0.5) * 0.5);
    coins.add(cn);
  }
  // 황금 성배 + 보석
  const chalice = new THREE.Group();
  const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.05, 0.15, 10)), goldBright);
  cup.position.y = 0.14; chalice.add(cup);
  const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.03, 0.1, 8)), goldMat);
  stem.position.y = 0.045; chalice.add(stem);
  const cbase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.085, 0.025, 10)), goldMat);
  cbase.position.y = -0.006; chalice.add(cbase);
  chalice.position.set(0.22, BODY_TOP + 0.17, -0.12);
  coins.add(chalice);
  for (const [gx, gz, gm] of [[-0.36, 0.16, gemRed], [-0.3, 0.24, gemBlue], [0.46, 0.18, gemBlue], [-0.5, -0.12, gemBlue], [0.04, 0.34, gemRed]]) {
    const gm2 = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.055, 0)), gm);
    gm2.position.set(gx, BODY_TOP + 0.2 + rng() * 0.03, gz);
    gm2.rotation.y = rng() * 3;
    coins.add(gm2);
  }

  /* ── 7) 발광: 룬 자물쇠 포인트 라이트 + 글로우 스프라이트 ── */
  const glowTex = ownTex(radialGlowTex('rgba(255,240,205,1)', 'rgba(255,170,70,0.55)'));
  const glowMat = mat(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb45a, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, 0.78, FRONT_Z + 0.18);
  glow.scale.setScalar(1.9);
  group.add(glow);
  const glowSmall = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: glowTex, color: 0xffc670, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })));
  glowSmall.position.set(0, lockY, FRONT_Z + 0.34);
  glowSmall.scale.setScalar(0.9);
  group.add(glowSmall);

  const light = new THREE.PointLight(0xffb257, 3.6, 7.5, 1.85);
  light.position.set(0, 1.5, 1.15);
  light.name = 'stash_glow_light';
  group.add(light);

  // 접촉 그림자
  const shadeMat = mat(new THREE.MeshBasicMaterial({ map: ownTex(shadowTex()), transparent: true, opacity: 0.62, depthWrite: false }));
  const shade = mesh(new THREE.PlaneGeometry(4.5, 4.5), shadeMat);
  shade.rotation.x = -Math.PI / 2; shade.position.y = 0.004;
  shade.renderOrder = -1;

  /* ── 8) 텍스처 비동기 로드 → 원화 반영 + 목재 크롭 재질 ── */
  let textureLoaded = false;
  const ready = new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.load(texUrl, (tex) => {
      // 종료(dispose) 이후 도착한 텍스처는 종료된 그룹/재질에 붙이지 않고 여기서 1회만 즉시 해제한다.
      if (disposed) {
        try { tex.dispose(); } catch (e) { /* noop */ }
        resolve({ ok: false, disposed: true, textureLoaded: false, url: texUrl });
        return;
      }
      ownTex(tex);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      textureLoaded = true;
      // 정면 아트 패널: 텍스처 원화 그대로
      panelMat.map = tex;
      panelMat.color.set(0xffffff);
      panelMat.roughness = 0.56;
      panelMat.metalness = 0.3;
      panelMat.emissive = new THREE.Color(0x3a2610);
      panelMat.emissiveMap = tex;
      panelMat.emissiveIntensity = 0.34;
      panelMat.needsUpdate = true;
      // 몸통·뚜껑 목재: 같은 원화의 마른 널빤지 영역 크롭 (결이 잘게 보이게 repeat 상향)
      const woodCrop = ownTex(cropTex(tex.image, 0.284, 0.055, 0.2, 0.15, 2.6, 1.9));
      woodMat.map = woodCrop; woodMat.color.set(0x8795ae); woodMat.needsUpdate = true;
      woodSideMat.map = ownTex(cropTex(tex.image, 0.284, 0.055, 0.2, 0.15, 3.4, 1.2)); woodSideMat.color.set(0x7d8ba4); woodSideMat.needsUpdate = true;
      panelBackMat.map = ownTex(cropTex(tex.image, 0.284, 0.055, 0.2, 0.15, 1.6, 1.6)); panelBackMat.color.set(0xa9b4c8); panelBackMat.needsUpdate = true;
      // 흑철 재질에 미세한 스틸 크롭(리벳 영역)을 약하게
      const ironCrop = ownTex(cropTex(tex.image, 0.0, 0.36, 0.2, 0.11, 2.0, 2.0));
      ironMat.map = ironCrop; ironMat.color.set(0x9aa6ba); ironMat.needsUpdate = true;
      resolve({ ok: true, textureLoaded: true, url: texUrl });
    }, undefined, () => {
      resolve({ ok: false, disposed, textureLoaded: false, url: texUrl });
    });
  });

  /* ── 9) 애니메이션 훅 ─────────────────────────────────── */
  let open = !!opts.open;
  let openT = open ? 1 : 0;
  const OPEN_ANGLE = -1.86; // rad (약 107°)
  const tmpColor = new THREE.Color();

  function setOpen(v, instant = false) {
    open = !!v;
    if (instant) openT = open ? 1 : 0;
  }
  function toggle(instant = false) { setOpen(!open, instant); }

  function update(time = 0, dt = 0.016) {
    const step = Math.min(1, Math.max(0, dt) * 5.5);
    const target = open ? 1 : 0;
    openT += (target - openT) * (openT === target ? 1 : step);
    if (Math.abs(target - openT) < 0.0005) openT = target;
    // 이징(부드러운 개폐)
    const eased = openT * openT * (3 - 2 * openT);
    lid.rotation.x = OPEN_ANGLE * eased;
    coins.visible = openT > 0.06;

    // 룬·금속 맥동
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.15);
    const pulse2 = 0.5 + 0.5 * Math.sin(time * 6.4 + 1.3);
    gemMat.emissiveIntensity = 1.05 + pulse * 0.65 + pulse2 * 0.16;
    goldBright.emissiveIntensity = 0.22 + pulse * 0.16;
    light.intensity = 3.3 + pulse * 0.75 + Math.sin(time * 5.1) * 0.14;
    glowMat.opacity = 0.26 + pulse * 0.12;
    glow.scale.setScalar(1.85 + pulse * 0.18);
    glowSmall.material.opacity = 0.16 + pulse2 * 0.12;
    haspRing.rotation.z = Math.sin(time * 1.3) * 0.08;
    // 열림 상태에선 내부 금화가 반짝임
    coinMat.emissiveIntensity = 0.45 + (openT > 0.06 ? pulse * 0.4 : 0);
    if (openT > 0.06) light.position.y = 1.5 + eased * 0.25;
    return openT;
  }

  function dispose() {
    if (disposed) return;               // 멱등 — 외부 스윕 없이 자체 1회 해제
    disposed = true;
    for (const g of geos) { try { g.dispose(); } catch (e) { /* noop */ } }
    for (const m of mats) { try { m.dispose(); } catch (e) { /* noop */ } }
    for (const t of texs) { try { t.dispose(); } catch (e) { /* noop */ } }
    texs.clear();
  }

  // 초기 상태 반영 (전체 장당 스케일 1.12 — 마을 대형 소품 사이즈)
  group.scale.setScalar(1.12);
  update(0, 0);

  const handle = {
    group,
    parts: { plinth, body, panel, lid, hasp, haspRing, coins, light, glow, lockBezel, gemMat },
    spec: STASH_SPEC,
    update,
    setOpen,
    toggle,
    get isOpen() { return open; },
    get openT() { return openT; },
    get textureLoaded() { return textureLoaded; },
    ready,
    dispose,
    __selfContainedDispose: true,       // 모든 소유 지오메트리·재질·텍스처를 dispose()가 정확히 1회 해제
  };
  group.userData.handle = handle;
  return handle;
}

export default { createStash, STASH_SPEC };
