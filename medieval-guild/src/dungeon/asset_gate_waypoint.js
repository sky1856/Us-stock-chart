// asset_gate_waypoint.js — 《다크 솔트》 마을 리모델링 에셋 2조 ④ 잿빛 성문 & 웨이포인트
// ─────────────────────────────────────────────────────────────────────────
// 독립 Three.js ES 모듈. 본체 dungeon3d.js에서 바로 import 해서 쓴다.
//
//   import { createGateWaypoint, createGate, createWaypoint } from './asset_gate_waypoint.js';
//   const gw = createGateWaypoint({ texUrl: new URL('./tex-gate.png', import.meta.url).href });
//   floorGroup.add(gw.group);         // 발바닥 Y=0, 정면 +Z, 성문 중심 원점 · 웨이포인트는 앞쪽 +Z
//   gw.update(timeSeconds, dtSeconds);
//   gw.setGateOpen(true);             // 철창 문짝 양쪽 열림(애니메이션)
//   gw.setWaypointActive(true);       // 웨이포인트 점등/소등
//   await gw.ready;
//
// 구성
//   · 잿빛 고딕 성문(createGate): 첨두 고딕 석조 아치(압출 메시), 거대 철창 문짝 2짝(경첩 회전 훅),
//     양옆 크레넬 감시탑(탑정 화로 + 벽면 횃불 + 붉은 길드 깃발 + 슬릿 창), 성벽 날개.
//     아치 안쪽 배경에는 tex-gate.png 원화를 어둡게 깔아 깊이감을 준다(문 열리면 자동으로 옅어짐).
//   · 웨이포인트(createWaypoint): 석조 원반 + 회전 룬 링 2겹 + 푸른 발광 링 + 빛기둥 + 부유 룬 수정 + 상승 입자.
// 규칙: Math.random 금지(시드 PRNG), 전역 상태 없음.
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

function radialGlowTex(inner = 'rgba(255,240,205,1)', mid = 'rgba(255,160,60,0.55)') {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner); g.addColorStop(0.35, mid); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function flameTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h * 0.68, 4, w / 2, h * 0.62, w * 0.48);
    g.addColorStop(0, 'rgba(255,250,220,1)');
    g.addColorStop(0.25, 'rgba(255,196,90,0.95)');
    g.addColorStop(0.55, 'rgba(255,110,24,0.7)');
    g.addColorStop(1, 'rgba(120,20,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(w / 2, 6);
    ctx.bezierCurveTo(w * 0.78, h * 0.4, w * 0.86, h * 0.78, w / 2, h * 0.96);
    ctx.bezierCurveTo(w * 0.14, h * 0.78, w * 0.22, h * 0.4, w / 2, 6);
    ctx.fill();
  });
}

function beamTex() {
  return canvasTex(64, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.16, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const s = ctx.createLinearGradient(0, 0, w, 0);
    s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.5, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = s; ctx.fillRect(0, 0, w, h);
  });
}

function shadowTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.8)'); g.addColorStop(0.6, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// ── 폴백 절차 텍스처 ────────────────────────────────────────
function fallbackStoneTex() {
  const rng = makeRng(0x5700e);
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#3c4049'; ctx.fillRect(0, 0, w, h);
    const bh = 64, bw = 128;
    for (let row = 0; row < h / bh; row += 1) {
      const off = (row % 2) * (bw / 2);
      for (let col = -1; col < w / bw + 1; col += 1) {
        const n = 0.82 + rng() * 0.36;
        ctx.fillStyle = `rgb(${(88 * n) | 0},${(94 * n) | 0},${(106 * n) | 0})`;
        ctx.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
        const gr = ctx.createLinearGradient(0, row * bh, 0, row * bh + bh);
        gr.addColorStop(0, 'rgba(255,255,255,0.1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.28)');
        ctx.fillStyle = gr; ctx.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
      }
    }
    for (let i = 0; i < 26; i += 1) {
      ctx.strokeStyle = 'rgba(8,10,14,0.55)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); let px = rng() * w, py = rng() * h; ctx.moveTo(px, py);
      for (let k = 0; k < 4; k += 1) { px += (rng() - 0.5) * 36; py += (rng() - 0.5) * 24; ctx.lineTo(px, py); }
      ctx.stroke();
    }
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

// ── 고딕 첨두 아치 수학 ─────────────────────────────────────
// 두 원호(중심 ±C, 반지름 R = HALF + C)가 만나 꼭짓점을 이루는 첨두 아치.
const SPRING_Y = 3.6;     // 아치 시작(스프링) 높이
const ARCH_C = 0.55;      // 첨두 중심 오프셋
const IN_HALF = 2.2;      // 안쪽 아치 반폭
const R_IN = IN_HALF + ARCH_C;   // 2.75
const OUT_HALF = 2.95;    // 바깥 아치 반폭
const R_OUT = OUT_HALF + ARCH_C; // 3.5
const APEX_IN = SPRING_Y + Math.sqrt(R_IN * R_IN - ARCH_C * ARCH_C);   // ≈ 6.295
const APEX_OUT = SPRING_Y + Math.sqrt(R_OUT * R_OUT - ARCH_C * ARCH_C); // ≈ 7.056

function archTopY(x, half, R) {
  const ax = Math.min(Math.abs(x), half);
  const d = Math.min(ax + ARCH_C, R);
  return SPRING_Y + Math.sqrt(Math.max(0, R * R - d * d));
}

// 웨이포인트 룬 텍스처 (푸른 발광 링) ───────────────────────
function waypointOuterTex() {
  return canvasTex(1024, 1024, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    ctx.shadowColor = 'rgba(70,170,255,0.95)'; ctx.shadowBlur = 22;
    ctx.strokeStyle = 'rgba(190,235,255,0.96)'; ctx.fillStyle = 'rgba(200,240,255,0.98)';
    for (const [r, lw] of [[486, 12], [452, 4], [392, 3], [332, 5]]) {
      ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    // 룬 밴드 눈금
    for (let i = 0; i < 56; i += 1) {
      const a = (i / 56) * Math.PI * 2;
      const r0 = i % 2 ? 452 : 440, r1 = 486;
      ctx.lineWidth = i % 4 === 0 ? 4 : 2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
    }
    // 룬 문자 28자
    ctx.font = 'bold 62px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const runes = 'ᚦᚠᚢᛚᛞᚩᚱᛉᛊᛏᛒᛖᛗᛜᛟᚲᚷᚹᚺᚾᛁᚨᛇᛈᛃᛖᛊᛏᛞ';
    for (let i = 0; i < 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 422, cy + Math.sin(a) * 422);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillText(runes[i % runes.length], 0, 0);
      ctx.restore();
    }
    // 이중 별(8각) + 원형 매듭
    for (let s = 0; s < 2; s += 1) {
      ctx.lineWidth = 5; ctx.beginPath();
      for (let i = 0; i <= 8; i += 1) {
        const a = (i / 8) * Math.PI * 2 + s * Math.PI / 8 - Math.PI / 2;
        const x = cx + Math.cos(a) * 326, y = cy + Math.sin(a) * 326;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.stroke();
    }
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const nx = cx + Math.cos(a) * 326, ny = cy + Math.sin(a) * 326;
      ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(nx, ny, 26, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(nx, ny, 9, 0, Math.PI * 2); ctx.fill();
    }
  });
}

function waypointSigilTex() {
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    ctx.shadowColor = 'rgba(70,170,255,0.95)'; ctx.shadowBlur = 16;
    ctx.strokeStyle = 'rgba(190,235,255,0.96)'; ctx.fillStyle = 'rgba(200,240,255,0.98)';
    for (const [r, lw] of [[232, 9], [206, 3], [150, 5], [74, 3]]) {
      ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.lineWidth = 5;
    for (let s = 0; s < 2; s += 1) {
      ctx.beginPath();
      for (let i = 0; i <= 3; i += 1) {
        const a = (i / 3) * Math.PI * 2 + s * Math.PI / 3 - Math.PI / 2;
        const x = cx + Math.cos(a) * 150, y = cy + Math.sin(a) * 150;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.stroke();
    }
    ctx.font = 'bold 30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const runes = 'ᚦᚠᚢᛚᛞᚩᚱᛉᛊᛏᛒᛖ';
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save(); ctx.translate(cx + Math.cos(a) * 178, cy + Math.sin(a) * 178);
      ctx.rotate(a + Math.PI / 2); ctx.fillText(runes[i % runes.length], 0, 0); ctx.restore();
    }
    ctx.fillStyle = 'rgba(215,245,255,0.95)';
    ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.fill();
  });
}

/* ═══════════════════════════════════════════════════════════
 *  잿빛 고딕 성문
 * ═══════════════════════════════════════════════════════════ */
export const GATE_SPEC = Object.freeze({
  id: 'gate',
  name: '잿빛 고딕 성문',
  version: 1,
  width: 10.7,
  depth: 2.4,
  height: 9.1,
  opening: { halfWidth: IN_HALF, springY: SPRING_Y, apexY: +APEX_IN.toFixed(3) },
  interact: { x: 0, y: 1.4, z: 1.2 },
  anchor: 'ground-center, front faces +Z, sole Y=0',
  textures: ['tex-gate.png'],
  hooks: ['update(time, dt)', 'setOpen(open, instant)', 'dispose()', 'ready(Promise)'],
});

export function createGate(opts = {}) {
  const texUrl = opts.texUrl || new URL('./tex-gate.png', import.meta.url).href;
  const rng = makeRng(0x6a7e01);
  const group = new THREE.Group();
  group.name = 'asset_gate';
  group.userData.assetId = 'gate';

  const geos = new Set(), mats = [];   // 공유 지오메트리도 1회만 해제
  const texs = new Set();              // 인스턴스 소유 텍스처(폴백·비동기 로드·크롭) — dispose 시 정확히 1회만 해제
  const ownTex = (t) => { if (t) texs.add(t); return t; };
  let disposed = false;                // 종료 세대 가드 — 비동기 로더 콜백이 종료 후 도착하면 그룹에 붙이지 않고 즉시 1회 해제
  const track = (g) => { geos.add(g); return g; };
  const mat = (m) => { mats.push(m); return m; };
  const mesh = (geo, m, parent = group, shadow = true) => { const ms = new THREE.Mesh(track(geo), m); ms.castShadow = shadow; ms.receiveShadow = shadow; parent.add(ms); return ms; };

  /* ── 재질 ─────────────────────────────────────────────── */
  const stoneFallback = ownTex(fallbackStoneTex());
  const stoneFallbackBox = ownTex(fallbackStoneTex()); stoneFallbackBox.repeat.set(2.2, 4.4);
  const stoneFallbackDark = ownTex(fallbackStoneTex()); stoneFallbackDark.repeat.set(2.4, 1.5);
  const stoneFallbackCool = ownTex(fallbackStoneTex()); stoneFallbackCool.repeat.set(1.2, 2.4);
  const stoneMat = mat(new THREE.MeshStandardMaterial({ color: 0xc9d0de, map: stoneFallback, roughness: 0.94, metalness: 0.04 }));
  const stoneBoxMat = mat(new THREE.MeshStandardMaterial({ color: 0xb4bfd2, map: stoneFallbackBox, roughness: 0.93, metalness: 0.05 }));
  const stoneDark = mat(new THREE.MeshStandardMaterial({ color: 0x6f7788, map: stoneFallbackDark, roughness: 0.96, metalness: 0.04 }));
  const stoneCool = mat(new THREE.MeshStandardMaterial({ color: 0xa8b2c8, map: stoneFallbackCool, roughness: 0.9, metalness: 0.06 }));
  const ironMat = mat(new THREE.MeshStandardMaterial({ color: 0x2d333d, metalness: 0.86, roughness: 0.42, emissive: 0x04060a, emissiveIntensity: 0.5 }));
  const ironEdge = mat(new THREE.MeshStandardMaterial({ color: 0x4b5464, metalness: 0.9, roughness: 0.34, emissive: 0x080c14, emissiveIntensity: 0.5 }));
  const goldMat = mat(new THREE.MeshStandardMaterial({ color: 0xb48c46, metalness: 0.9, roughness: 0.34, emissive: 0x241605, emissiveIntensity: 0.28 }));
  const goldBright = mat(new THREE.MeshStandardMaterial({ color: 0xd2a858, metalness: 0.92, roughness: 0.3, emissive: 0x352208, emissiveIntensity: 0.4 }));
  const clothMat = mat(new THREE.MeshStandardMaterial({ color: 0x66151a, roughness: 0.92, metalness: 0.02, side: THREE.DoubleSide, emissive: 0x1a0406, emissiveIntensity: 0.6 }));
  const slitMat = mat(new THREE.MeshStandardMaterial({ color: 0x180d05, emissive: 0xff8428, emissiveIntensity: 0.34, roughness: 0.6 }));
  const coalMat = mat(new THREE.MeshStandardMaterial({ color: 0x351006, emissive: 0xff7a1e, emissiveIntensity: 2.3, roughness: 0.55 }));
  const cavityMat = mat(new THREE.MeshBasicMaterial({ color: 0x04060a }));

  const glowWarmTex = ownTex(radialGlowTex('rgba(255,238,200,1)', 'rgba(255,150,55,0.55)'));
  const flameTexBase = ownTex(flameTex());

  /* ── 1) 첨두 고딕 석조 아치 (압출 메시) ───────────────── */
  const archShape = new THREE.Shape();
  archShape.moveTo(-OUT_HALF, 0);
  archShape.lineTo(-OUT_HALF, SPRING_Y);
  for (let i = 0; i <= 44; i += 1) {
    const x = lerp(-OUT_HALF, OUT_HALF, i / 44);
    archShape.lineTo(x, archTopY(x, OUT_HALF, R_OUT));
  }
  archShape.lineTo(OUT_HALF, 0);
  archShape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-IN_HALF, 0);
  hole.lineTo(-IN_HALF, SPRING_Y);
  for (let i = 0; i <= 40; i += 1) {
    const x = lerp(-IN_HALF, IN_HALF, i / 40);
    hole.lineTo(x, archTopY(x, IN_HALF, R_IN));
  }
  hole.lineTo(IN_HALF, 0);
  hole.closePath();
  archShape.holes.push(hole);
  const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 0.98, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 1, steps: 1 });
  archGeo.translate(0, 0.05, -0.54); // 베벨 두께만큼 올려 발바닥 최저점을 정확히 Y=0에 맞춤
  const arch = mesh(archGeo, stoneMat);
  arch.name = 'gate_arch';
  // 아치 앞면 고딕 홈 장식 — 아치 곡선을 따라가는 얇은 띠 (금속 룬 밴드 느낌의 석조)
  // 아치 정점 방패 문장
  const crest = new THREE.Group();
  crest.name = 'gate_crest';
  crest.position.set(0, APEX_OUT - 0.02, 0.47);
  group.add(crest);
  const crestRing = mesh(new THREE.TorusGeometry(0.34, 0.055, 8, 26), goldMat, crest);
  const crestGem = mesh(new THREE.OctahedronGeometry(0.24, 0), goldBright, crest);
  crestGem.scale.set(0.85, 1.15, 0.42);
  const crestSpikeL = mesh(new THREE.ConeGeometry(0.1, 0.65, 4), goldMat, crest);
  crestSpikeL.position.set(-0.42, 0.34, -0.02); crestSpikeL.rotation.z = 0.5;
  const crestSpikeR = mesh(new THREE.ConeGeometry(0.1, 0.65, 4), goldMat, crest);
  crestSpikeR.position.set(0.42, 0.34, -0.02); crestSpikeR.rotation.z = -0.5;
  const crestTop = mesh(new THREE.ConeGeometry(0.12, 0.8, 4), goldMat, crest);
  crestTop.position.set(0, 0.72, -0.02);

  /* ── 2) 아치 발치 고딕 부벽 기둥 + 첨탑 ─────────────────── */
  for (const sx of [-1, 1]) {
    const bx = sx * 2.63;
    const base = mesh(new THREE.BoxGeometry(0.86, 0.42, 1.5), stoneDark); base.position.set(bx, 0.21, 0.06);
    const col = mesh(new THREE.BoxGeometry(0.66, 3.25, 1.28), stoneCool); col.position.set(bx, 2.02, 0.06);
    const cap = mesh(new THREE.BoxGeometry(0.86, 0.26, 1.46), stoneDark); cap.position.set(bx, 3.76, 0.06);
    const pin = mesh(new THREE.ConeGeometry(0.4, 1.55, 4), stoneDark); pin.rotation.y = Math.PI / 4; pin.position.set(bx, 4.66, 0.06);
    const pinTip = mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.7, 5), goldMat); pinTip.position.set(bx, 5.7, 0.06);
    const gem = mesh(new THREE.OctahedronGeometry(0.09, 0), goldBright); gem.position.set(bx, 4.62, 0.72);
  }

  /* ── 3) 양옆 크레넬 감시탑 (탑정 화로 + 벽면 횃불 + 깃발) ── */
  const flames = [];   // { sp, baseY, baseScale, seed }
  const lights = [];   // { light, base, seed }
  const embers = [];   // { sp, x, z, y0, phase, speed, wob }
  const TX = 3.78;     // 탑 중심 x
  const towerFrontZ = 0.88;

  function makeFlame(x, y, z, scale, seed) {
    const m = mat(new THREE.SpriteMaterial({ map: flameTexBase, color: 0xffa64a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95 }));
    const sp = new THREE.Sprite(m);
    sp.position.set(x, y, z); sp.scale.setScalar(scale);
    sp.userData = { baseY: y, baseScale: scale, seed };
    group.add(sp);
    flames.push({ sp, baseY: y, baseScale: scale, seed });
    return sp;
  }
  function makeGlowSprite(x, y, z, scale, opacity, color = 0xffb060) {
    const m = mat(new THREE.SpriteMaterial({ map: glowWarmTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    const sp = new THREE.Sprite(m);
    sp.position.set(x, y, z); sp.scale.setScalar(scale);
    group.add(sp);
    return sp;
  }
  function makeLight(x, y, z, intensity, dist, seed) {
    const l = new THREE.PointLight(0xff9a45, intensity, dist, 1.85);
    l.position.set(x, y, z);
    group.add(l);
    lights.push({ light: l, base: intensity, seed });
    return l;
  }
  function addEmbers(x, y, z, count, seed) {
    const m = mat(new THREE.SpriteMaterial({ map: glowWarmTex, color: 0xffb86a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
    for (let i = 0; i < count; i += 1) {
      const sp = new THREE.Sprite(m);
      const e = { sp, x: x + (rng() - 0.5) * 0.3, z: z + (rng() - 0.5) * 0.2, y0: y, phase: rng(), speed: 0.35 + rng() * 0.4, wob: rng() * 6.28, amp: 0.05 + rng() * 0.08 };
      sp.position.set(e.x, y, e.z);
      sp.scale.setScalar(0.11);
      sp.userData.ember = e;
      group.add(sp);
      embers.push(e);
    }
  }

  for (const sx of [-1, 1]) {
    const tx = sx * TX;
    // 기단·탑신·띠돌림
    const plinth = mesh(new THREE.BoxGeometry(1.98, 0.58, 2.06), stoneDark); plinth.position.set(tx, 0.29, 0);
    const shaft = mesh(new THREE.BoxGeometry(1.52, 5.62, 1.72), stoneBoxMat); shaft.position.set(tx, 3.39, 0);
    for (const y of [1.22, 3.66, 6.02]) {
      const course = mesh(new THREE.BoxGeometry(1.68, 0.2, 1.88), stoneDark); course.position.set(tx, y, 0);
    }
    // 탑 꼭대기 배틀먼트 + 총안
    const deck = mesh(new THREE.BoxGeometry(1.78, 0.28, 1.98), stoneDark); deck.position.set(tx, 6.34, 0);
    const merlonGeo = new THREE.BoxGeometry(0.4, 0.56, 0.4);
    for (const mx of [-0.66, -0.22, 0.22, 0.66]) {
      const mf = mesh(merlonGeo, stoneDark); mf.position.set(tx + mx, 6.76, 0.76);
      const mb = mesh(merlonGeo, stoneDark); mb.position.set(tx + mx, 6.76, -0.76);
    }
    for (const mz of [-0.36, 0, 0.36]) {
      const ml = mesh(merlonGeo, stoneDark); ml.position.set(tx - 0.7, 6.76, mz);
      const mr = mesh(merlonGeo, stoneDark); mr.position.set(tx + 0.7, 6.76, mz);
    }
    // 탑정 화로 (디아블로 참고 시안의 탑 위 불바다)
    const brazier = mesh(new THREE.CylinderGeometry(0.44, 0.26, 0.34, 12), ironMat); brazier.position.set(tx, 6.78, 0);
    const brazierRim = mesh(new THREE.TorusGeometry(0.44, 0.045, 6, 20), ironEdge); brazierRim.rotation.x = Math.PI / 2; brazierRim.position.set(tx, 6.95, 0);
    const coals = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 12), coalMat, group, false); coals.position.set(tx, 6.94, 0);
    makeFlame(tx, 7.42, 0, 1.4, rng() * 10);
    makeFlame(tx - 0.16, 7.24, 0.1, 0.9, rng() * 10);
    makeFlame(tx + 0.14, 7.26, -0.08, 0.8, rng() * 10);
    makeGlowSprite(tx, 7.45, 0, 3.4, 0.55);
    makeLight(tx, 7.55, 0.2, 8.5, 15, rng() * 10);
    addEmbers(tx, 7.35, 0, 5, rng() * 10);
    // 벽면 횃불 쇠그릇 (성문 정면 양옆)
    const sconceY = 3.02, sconceZ = towerFrontZ + 0.34;
    const arm = mesh(new THREE.BoxGeometry(0.14, 0.14, 0.46), ironMat); arm.position.set(tx, sconceY - 0.2, towerFrontZ + 0.24);
    const brace = mesh(new THREE.BoxGeometry(0.1, 0.62, 0.1), ironMat); brace.position.set(tx, sconceY - 0.42, towerFrontZ + 0.16); brace.rotation.x = 0.55;
    const bowl = mesh(new THREE.CylinderGeometry(0.26, 0.14, 0.24, 10), ironMat); bowl.position.set(tx, sconceY, sconceZ);
    const bowlRim = mesh(new THREE.TorusGeometry(0.26, 0.035, 6, 16), ironEdge); bowlRim.rotation.x = Math.PI / 2; bowlRim.position.set(tx, sconceY + 0.12, sconceZ);
    const coal2 = mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 10), coalMat, group, false); coal2.position.set(tx, sconceY + 0.12, sconceZ);
    makeFlame(tx, sconceY + 0.42, sconceZ, 0.95, rng() * 10);
    makeFlame(tx + 0.07, sconceY + 0.3, sconceZ + 0.03, 0.64, rng() * 10);
    makeGlowSprite(tx, sconceY + 0.42, sconceZ + 0.05, 2.0, 0.5);
    makeLight(tx, sconceY + 0.5, sconceZ + 0.3, 11.5, 13, rng() * 10);
    addEmbers(tx, sconceY + 0.36, sconceZ, 4, rng() * 10);
    // 붉은 길드 깃발 + 황금 문장
    const banner = mesh(new THREE.BoxGeometry(0.62, 1.86, 0.045), clothMat); banner.position.set(tx, 5.38, towerFrontZ + 0.03);
    const bannerTip = mesh(new THREE.ConeGeometry(0.44, 0.5, 4), clothMat); bannerTip.rotation.y = Math.PI / 4; bannerTip.rotation.x = Math.PI; bannerTip.scale.z = 0.06; bannerTip.position.set(tx, 4.27, towerFrontZ + 0.03);
    const bannerBar = mesh(new THREE.BoxGeometry(0.82, 0.08, 0.08), ironMat); bannerBar.position.set(tx, 6.34, towerFrontZ + 0.06);
    const emblem = mesh(new THREE.OctahedronGeometry(0.132, 0), goldBright, group, false); emblem.position.set(tx, 5.64, towerFrontZ + 0.075); emblem.scale.set(0.82, 1.25, 0.35);
    const emblemRing = mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 16), goldMat, group, false); emblemRing.position.set(tx, 5.08, towerFrontZ + 0.075);
    // 슬릿 창 (따뜻한 불빛)
    for (const wy of [2.45, 4.7]) {
      const slit = mesh(new THREE.BoxGeometry(0.095, 0.44, 0.06), slitMat, group, false); slit.position.set(tx, wy, towerFrontZ + 0.02);
      const slitFrame = mesh(new THREE.BoxGeometry(0.17, 0.57, 0.045), ironMat); slitFrame.position.set(tx, wy, towerFrontZ + 0.005);
    }
    // 성벽 날개 (탑 바깥쪽으로 이어지는 커튼월)
    const wingX = sx * (TX + 0.76 + 0.62);
    const wing = mesh(new THREE.BoxGeometry(1.24, 4.2, 1.18), stoneBoxMat); wing.position.set(wingX, 2.1, -0.06);
    const wingCap = mesh(new THREE.BoxGeometry(1.3, 0.22, 1.28), stoneDark); wingCap.position.set(wingX, 4.26, -0.06);
    for (const mx of [-0.42, 0.05, 0.48]) {
      const wm = mesh(new THREE.BoxGeometry(0.34, 0.48, 0.34), stoneDark); wm.position.set(wingX + mx, 4.5, 0.42);
      const wm2 = mesh(new THREE.BoxGeometry(0.34, 0.48, 0.34), stoneDark); wm2.position.set(wingX + mx, 4.5, -0.54);
    }
    const wingEnd = mesh(new THREE.BoxGeometry(0.62, 4.65, 1.3), stoneDark); wingEnd.position.set(sx * (TX + 0.76 + 1.28), 2.32, -0.06);
    // 우는토끼? 아니오 — 벽 날개에 작은 불씨 슬릿
    const wslit = mesh(new THREE.BoxGeometry(0.1, 0.38, 0.05), slitMat, group, false); wslit.position.set(wingX, 2.9, 0.53);
    const wslitFrame = mesh(new THREE.BoxGeometry(0.18, 0.48, 0.04), ironMat); wslitFrame.position.set(wingX, 2.9, 0.515);
  }

  /* ── 4) 철창 문짝 2짝 (경첩 회전) ───────────────────────── */
  const doorL = new THREE.Group(); doorL.name = 'gate_door_left'; doorL.position.set(-IN_HALF, 0, 0.16); group.add(doorL);
  const doorR = new THREE.Group(); doorR.name = 'gate_door_right'; doorR.position.set(IN_HALF, 0, 0.16); group.add(doorR);

  function buildDoorLeaf(leaf, dir) {
    const barXs = [0.18, 0.46, 0.74, 1.02, 1.30, 1.58, 1.86, 2.12];
    for (const lx of barXs) {
      const worldAbsX = IN_HALF - lx;
      const top = archTopY(worldAbsX, IN_HALF, R_IN) - 0.1;
      const bottom = 0.32;
      const h = Math.max(0.3, top - bottom);
      const bar = mesh(new THREE.BoxGeometry(0.08, h, 0.08), ironMat, leaf);
      bar.position.set(dir * lx, bottom + h / 2, 0);
      const spike = mesh(new THREE.ConeGeometry(0.072, 0.28, 4), ironEdge, leaf);
      spike.rotation.z = Math.PI; spike.position.set(dir * lx, bottom - 0.125, 0);
    }
    // 가로 철창
    for (const y of [0.58, 1.3, 2.02, 2.74, 3.46]) {
      const len = 2.14;
      const hb = mesh(new THREE.BoxGeometry(len, 0.075, 0.075), ironEdge, leaf);
      hb.position.set(dir * (0.04 + len / 2), y, 0);
    }
    // 아치 곡선을 따라 올라가는 짧은 가로창 (스프링 위)
    for (const y of [3.95, 4.4, 4.85, 5.3]) {
      const xAllow = Math.sqrt(Math.max(0, R_IN * R_IN - Math.pow(y - SPRING_Y, 2))) - ARCH_C; // 이 높이에서 허용되는 |x|
      const lxEnd = IN_HALF - xAllow; // 경첩 기준 끝 위치
      if (lxEnd < 0.34) continue;
      const len = Math.min(2.12, lxEnd) - 0.06;
      const hb = mesh(new THREE.BoxGeometry(len, 0.07, 0.07), ironEdge, leaf);
      hb.position.set(dir * (0.06 + len / 2), y, 0);
    }
    // X자 사선 철제 버팀대
    const diagLen = 3.18, ang = 0.552;
    const d1 = mesh(new THREE.BoxGeometry(0.06, diagLen, 0.055), ironMat, leaf);
    d1.position.set(dir * 1.12, 1.98, 0.06); d1.rotation.z = -dir * ang;
    const d2 = mesh(new THREE.BoxGeometry(0.06, diagLen, 0.055), ironMat, leaf);
    d2.position.set(dir * 1.12, 1.98, -0.06); d2.rotation.z = dir * ang;
    // 중앙 맞닫이 기둥 + 꼭대기 창끝
    const stile = mesh(new THREE.BoxGeometry(0.13, 5.76, 0.13), ironEdge, leaf);
    stile.position.set(dir * 2.13, 3.18, 0);
    const stileTip = mesh(new THREE.ConeGeometry(0.095, 0.34, 4), ironEdge, leaf);
    stileTip.position.set(dir * 2.13, 6.25, 0);
    // 문고리
    const ring = mesh(new THREE.TorusGeometry(0.165, 0.032, 7, 22), ironEdge, leaf);
    ring.position.set(dir * 1.96, 2.12, 0.1);
    const ringMount = mesh(new THREE.BoxGeometry(0.1, 0.24, 0.07), ironMat, leaf);
    ringMount.position.set(dir * 2.02, 2.38, 0.06);
    // 경첩 3개
    for (const hy of [0.72, 2.16, 3.6]) {
      const strap = mesh(new THREE.BoxGeometry(0.5, 0.14, 0.055), ironEdge, leaf);
      strap.position.set(dir * 0.25, hy, 0.06);
      const pin = mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.4, 8), ironMat, leaf);
      pin.position.set(0, hy, 0.02);
    }
  }
  buildDoorLeaf(doorL, 1);
  buildDoorLeaf(doorR, -1);

  /* ── 5) 아치 안쪽 배경 원화 패널 (tex-gate.png) ─────────── */
  const backdropMat = mat(new THREE.MeshBasicMaterial({ color: 0x7d8698, transparent: true, opacity: 0.97, depthWrite: false }));
  const backdrop = new THREE.Mesh(track(new THREE.PlaneGeometry(6.4, 8.533)), backdropMat);
  backdrop.position.set(0, 4.2665, -0.8);
  backdrop.name = 'gate_backdrop';
  backdrop.renderOrder = -2;
  group.add(backdrop);
  // 문 뒤 완전 암흑 차단판(원화 로드 전에도 검게 보이게)
  const blackout = mesh(new THREE.PlaneGeometry(4.9, 6.4), cavityMat, group, false);
  blackout.position.set(0, 3.2, -0.95);

  /* ── 6) 접촉 그림자 ───────────────────────────────────── */
  const shadeMat = mat(new THREE.MeshBasicMaterial({ map: ownTex(shadowTex()), transparent: true, opacity: 0.66, depthWrite: false }));
  const shade = mesh(new THREE.PlaneGeometry(13.5, 5.2), shadeMat, group, false);
  shade.rotation.x = -Math.PI / 2; shade.position.set(0, 0.006, 0.55); shade.renderOrder = -1;

  /* ── 7) 텍스처 비동기 로드 → 석재 크롭 + 배경 원화 ─────── */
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
      backdropMat.map = tex;
      backdropMat.color.set(0x828c9e);
      backdropMat.needsUpdate = true;
      // 아치·탑 석조: 같은 원화의 벽돌 영역 크롭(압출 UV는 월드 좌표 단위 → repeat로 타일 크기 조절) — 한밤의 푸른 회색 톤
      stoneMat.map = ownTex(cropTex(tex.image, 0.19, 0.015, 0.24, 0.17, 0.34, 0.34)); stoneMat.color.set(0x9fb0d0); stoneMat.needsUpdate = true;
      stoneBoxMat.map = ownTex(cropTex(tex.image, 0.19, 0.015, 0.24, 0.17, 1.9, 3.8)); stoneBoxMat.color.set(0x8fa5d0); stoneBoxMat.needsUpdate = true;
      stoneDark.map = ownTex(cropTex(tex.image, 0.19, 0.015, 0.24, 0.17, 2.4, 1.5)); stoneDark.color.set(0x6c7a99); stoneDark.needsUpdate = true;
      stoneCool.map = ownTex(cropTex(tex.image, 0.02, 0.28, 0.11, 0.22, 1.2, 2.4)); stoneCool.color.set(0x90a2c6); stoneCool.needsUpdate = true;
      // 철창 재질에 원화의 철창 음영을 옅게
      const ironCrop = ownTex(cropTex(tex.image, 0.36, 0.53, 0.1, 0.12, 2.2, 2.2));
      ironMat.map = ironCrop; ironMat.color.set(0x6c7686); ironMat.needsUpdate = true;
      resolve({ ok: true, textureLoaded: true, url: texUrl });
    }, undefined, () => resolve({ ok: false, disposed, textureLoaded: false, url: texUrl }));
  });

  /* ── 8) 애니메이션 훅 ─────────────────────────────────── */
  let open = !!opts.open;
  let openT = open ? 1 : 0;
  const MAX_DOOR_ANGLE = 1.18;

  function setOpen(v, instant = false) {
    open = !!v;
    if (instant) openT = open ? 1 : 0;
  }

  function update(time = 0, dt = 0.016) {
    const step = Math.min(1, Math.max(0, dt) * 2.6);
    const target = open ? 1 : 0;
    openT += (target - openT) * (openT === target ? 1 : step);
    if (Math.abs(target - openT) < 0.0005) openT = target;
    const eased = openT * openT * (3 - 2 * openT);
    doorL.rotation.y = MAX_DOOR_ANGLE * eased;
    doorR.rotation.y = -MAX_DOOR_ANGLE * eased;
    backdropMat.opacity = lerp(0.97, 0.42, eased);

    // 횃불·화로 불꽃 일렁임
    for (const f of flames) {
      const fl = 0.9 + 0.13 * Math.sin(time * 11.0 + f.seed) + 0.07 * Math.sin(time * 23.0 + f.seed * 1.7);
      f.sp.scale.set(f.baseScale * fl, f.baseScale * (0.94 + 0.12 * Math.sin(time * 9.1 + f.seed * 2.2)), 1);
      f.sp.position.y = f.baseY + 0.035 * Math.sin(time * 7.3 + f.seed);
    }
    for (const l of lights) {
      l.light.intensity = l.base * (0.86 + 0.17 * Math.sin(time * 9.3 + l.seed) + 0.08 * Math.sin(time * 17.1 + l.seed * 0.6));
    }
    // 불씨 상승
    for (const e of embers) {
      const p = ((time * e.speed * 0.42 + e.phase) % 1);
      e.sp.position.set(e.x + Math.sin(time * 1.7 + e.wob) * e.amp, e.y0 + p * 1.5, e.z + Math.cos(time * 1.3 + e.wob) * e.amp * 0.6);
      const sc = 0.05 + 0.1 * (1 - p);
      e.sp.scale.setScalar(sc);
      e.sp.material.opacity = 0.75 * Math.sin(Math.PI * p);
    }
    // 정점 문장 금빛 맥동
    goldBright.emissiveIntensity = 0.36 + 0.2 * (0.5 + 0.5 * Math.sin(time * 1.9));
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

  update(0, 0);

  const handle = {
    group,
    parts: { arch, doorL, doorR, backdrop, flames, lights, embers, crest, goldBright },
    spec: GATE_SPEC,
    update, setOpen,
    get isOpen() { return open; },
    get openT() { return openT; },
    get textureLoaded() { return textureLoaded; },
    ready, dispose,
    __selfContainedDispose: true,       // 모든 소유 지오메트리·재질·텍스처를 dispose()가 정확히 1회 해제
  };
  group.userData.handle = handle;
  return handle;
}

/* ═══════════════════════════════════════════════════════════
 *  웨이포인트 (푸른 룬 원반)
 * ═══════════════════════════════════════════════════════════ */
export const WAYPOINT_SPEC = Object.freeze({
  id: 'waypoint',
  name: '웨이포인트 룬 원반',
  version: 1,
  radius: 2.08,
  height: 4.8,
  anchor: 'ground-center, sole Y=0',
  hooks: ['update(time, dt)', 'setActive(active, instant)', 'dispose()'],
});

export function createWaypoint(opts = {}) {
  const rng = makeRng(0x7a9f02);
  const group = new THREE.Group();
  group.name = 'asset_waypoint';
  group.userData.assetId = 'waypoint';

  const geos = new Set(), mats = [];
  const texs = new Set();
  const ownTex = (t) => { if (t) texs.add(t); return t; };
  let disposed = false;
  const track = (g) => { geos.add(g); return g; };
  const mat = (m) => { mats.push(m); return m; };
  const mesh = (geo, m, parent = group, shadow = true) => { const ms = new THREE.Mesh(track(geo), m); ms.castShadow = shadow; ms.receiveShadow = shadow; parent.add(ms); return ms; };

  const stoneFallback = ownTex(fallbackStoneTex());
  const stoneMat = mat(new THREE.MeshStandardMaterial({ color: 0x5b6274, map: stoneFallback, roughness: 0.93, metalness: 0.05 }));
  const stoneTrim = mat(new THREE.MeshStandardMaterial({ color: 0x8d96aa, map: stoneFallback, roughness: 0.88, metalness: 0.08 }));
  const goldMat = mat(new THREE.MeshStandardMaterial({ color: 0xb98c3e, metalness: 0.9, roughness: 0.32, emissive: 0x3a2408, emissiveIntensity: 0.5 }));
  const blueSt = mat(new THREE.MeshStandardMaterial({ color: 0x14304a, emissive: 0x5cc0ff, emissiveIntensity: 1.8, roughness: 0.25, metalness: 0.2 }));
  const crystalMat = mat(new THREE.MeshStandardMaterial({ color: 0x1a3c60, emissive: 0x58b8f5, emissiveIntensity: 1.35, roughness: 0.22, metalness: 0.25 }));

  const glowBlueTex = ownTex(radialGlowTex('rgba(225,246,255,1)', 'rgba(70,155,255,0.55)'));
  const beamT = ownTex(beamTex());
  const outerT = ownTex(waypointOuterTex());
  const sigilT = ownTex(waypointSigilTex());

  /* ── 1) 석조 원반 대좌 ───────────────────────────────── */
  const base = mesh(new THREE.CylinderGeometry(1.98, 2.1, 0.14, 44), stoneMat);
  base.position.y = 0.07;
  base.name = 'waypoint_base';
  const rim = mesh(new THREE.TorusGeometry(1.93, 0.08, 8, 64), stoneTrim);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.14;
  const innerRim = mesh(new THREE.TorusGeometry(1.72, 0.026, 6, 64), goldMat);
  innerRim.rotation.x = Math.PI / 2; innerRim.position.y = 0.152;
  // 원반 둘레 룬 스터드 8개
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const stud = mesh(new THREE.BoxGeometry(0.24, 0.2, 0.24), stoneTrim);
    stud.position.set(Math.cos(a) * 1.88, 0.16, Math.sin(a) * 1.88);
    stud.rotation.y = -a;
    const gm = mesh(new THREE.OctahedronGeometry(0.055, 0), blueSt, group, false);
    gm.position.set(Math.cos(a) * 1.96, 0.26, Math.sin(a) * 1.96);
  }

  /* ── 2) 발광 룬 링 2겹 (회전) ──────────────────────────── */
  const outerMat = mat(new THREE.MeshBasicMaterial({ map: outerT, color: 0x6fd0ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const outerRing = new THREE.Mesh(track(new THREE.PlaneGeometry(3.56, 3.56)), outerMat);
  outerRing.rotation.x = -Math.PI / 2; outerRing.position.y = 0.156;
  outerRing.name = 'waypoint_rune_ring';
  group.add(outerRing);

  const sigilMat = mat(new THREE.MeshBasicMaterial({ map: sigilT, color: 0x8fe0ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const sigil = new THREE.Mesh(track(new THREE.PlaneGeometry(1.94, 1.94)), sigilMat);
  sigil.rotation.x = -Math.PI / 2; sigil.position.y = 0.162;
  sigil.name = 'waypoint_sigil';
  group.add(sigil);

  const ringMatA = mat(new THREE.MeshBasicMaterial({ color: 0x78d6ff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }));
  const glowRingA = new THREE.Mesh(track(new THREE.TorusGeometry(1.44, 0.036, 8, 64)), ringMatA);
  glowRingA.rotation.x = Math.PI / 2; glowRingA.position.y = 0.18;
  group.add(glowRingA);
  const ringMatB = mat(new THREE.MeshBasicMaterial({ color: 0xa8e8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  const glowRingB = new THREE.Mesh(track(new THREE.TorusGeometry(0.9, 0.026, 8, 48)), ringMatB);
  glowRingB.rotation.x = Math.PI / 2; glowRingB.position.y = 0.195;
  group.add(glowRingB);
  // 중심 글레어
  const coreMat = mat(new THREE.MeshBasicMaterial({ map: glowBlueTex, color: 0x9fe2ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  const core = new THREE.Mesh(track(new THREE.CircleGeometry(0.62, 32)), coreMat);
  core.rotation.x = -Math.PI / 2; core.position.y = 0.168;
  group.add(core);

  /* ── 3) 빛기둥 ────────────────────────────────────────── */
  const beamMat = mat(new THREE.MeshBasicMaterial({ map: beamT, color: 0x5fc0ff, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const beam = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.82, 3.9, 26, 1, true)), beamMat);
  beam.position.y = 2.08; beam.renderOrder = 2;
  group.add(beam);
  const coreBeamMat = mat(new THREE.MeshBasicMaterial({ map: beamT, color: 0xcaf0ff, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const coreBeam = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.24, 2.9, 14, 1, true)), coreBeamMat);
  coreBeam.position.y = 1.58; coreBeam.renderOrder = 3;
  group.add(coreBeam);

  /* ── 4) 부유 룬 수정 4개 ──────────────────────────────── */
  const crystals = [];
  for (let i = 0; i < 4; i += 1) {
    const c = mesh(new THREE.OctahedronGeometry(0.13, 0), crystalMat, group, false);
    c.scale.set(0.8, 1.5, 0.8);
    group.add(c); // mesh() already adds
    crystals.push({ m: c, phase: (i / 4) * Math.PI * 2 });
  }

  /* ── 5) 상승 빛입자 16개 ──────────────────────────────── */
  const motes = [];
  for (let i = 0; i < 16; i += 1) {
    const m = mat(new THREE.SpriteMaterial({ map: glowBlueTex, color: 0x9fe4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
    const sp = new THREE.Sprite(m);
    const e = { sp, r: 0.35 + rng() * 1.25, a: rng() * Math.PI * 2, phase: rng(), speed: 0.22 + rng() * 0.22, wob: rng() * 6.28 };
    group.add(sp);
    motes.push(e);
  }

  /* ── 6) 조명·글로우 ───────────────────────────────────── */
  const glowMat = mat(new THREE.SpriteMaterial({ map: glowBlueTex, color: 0x74d0ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }));
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, 0.9, 0); glow.scale.setScalar(4.6);
  group.add(glow);
  const topGlow = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: glowBlueTex, color: 0x86d8ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })));
  topGlow.position.set(0, 3.95, 0); topGlow.scale.setScalar(2.6);
  group.add(topGlow);

  const light = new THREE.PointLight(0x59c4ff, 10.0, 13, 1.9);
  light.position.set(0, 1.15, 0);
  light.name = 'waypoint_light';
  group.add(light);

  /* ── 7) 애니메이션 훅 ─────────────────────────────────── */
  let active = opts.active !== false;
  let activeLevel = active ? 1 : 0;

  function setActive(v, instant = false) {
    active = !!v;
    if (instant) activeLevel = active ? 1 : 0;
  }

  function update(time = 0, dt = 0.016) {
    const target = active ? 1 : 0;
    activeLevel += (target - activeLevel) * Math.min(1, Math.max(0, dt) * 3.2);
    if (Math.abs(target - activeLevel) < 0.0005) activeLevel = target;
    const al = activeLevel;

    outerRing.rotation.z += dt * 0.16;
    sigil.rotation.z -= dt * 0.34;
    beam.rotation.y += dt * 0.35;
    coreBeam.rotation.y -= dt * 0.6;

    const pulse = 0.5 + 0.5 * Math.sin(time * 2.4);
    const pulse2 = 0.5 + 0.5 * Math.sin(time * 3.7 + 1.1);
    outerMat.opacity = (0.74 + pulse * 0.22) * al;
    sigilMat.opacity = (0.72 + pulse2 * 0.26) * al;
    ringMatA.opacity = (0.7 + pulse * 0.3) * al;
    ringMatB.opacity = (0.65 + pulse2 * 0.3) * al;
    beamMat.opacity = (0.25 + pulse * 0.14) * al;
    coreBeamMat.opacity = (0.18 + pulse2 * 0.12) * al;
    coreMat.opacity = (0.65 + pulse * 0.25) * al;
    core.scale.setScalar(1 + pulse * 0.08);
    glowMat.opacity = (0.3 + pulse * 0.18) * al;
    glow.scale.setScalar(4.4 + pulse * 0.4);
    topGlow.material.opacity = (0.28 + pulse2 * 0.16) * al;
    light.intensity = (8.4 + pulse * 2.6) * al;
    crystalMat.emissiveIntensity = (1.15 + pulse * 0.55) * al;
    blueSt.emissiveIntensity = (1.4 + pulse2 * 0.9) * al;
    beam.visible = al > 0.02;
    coreBeam.visible = al > 0.02;

    for (let i = 0; i < crystals.length; i += 1) {
      const c = crystals[i];
      const a = time * 0.55 + c.phase;
      c.m.position.set(Math.cos(a) * 1.12, 1.18 + Math.sin(time * 1.7 + c.phase) * 0.2, Math.sin(a) * 1.12);
      c.m.rotation.y = time * 1.4 + c.phase;
      c.m.visible = al > 0.05;
    }
    for (const e of motes) {
      const p = ((time * e.speed + e.phase) % 1);
      const ang = e.a + time * 0.25;
      e.sp.position.set(Math.cos(ang) * e.r, 0.2 + p * 3.8, Math.sin(ang) * e.r);
      e.sp.scale.setScalar(0.08 + 0.14 * Math.sin(Math.PI * p));
      e.sp.material.opacity = 0.85 * Math.sin(Math.PI * p) * al;
      e.sp.visible = al > 0.05;
    }
    return activeLevel;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const g of geos) { try { g.dispose(); } catch (e) { /* noop */ } }
    for (const m of mats) { try { m.dispose(); } catch (e) { /* noop */ } }
    for (const t of texs) { try { t.dispose(); } catch (e) { /* noop */ } }
    texs.clear();
  }

  update(0, 0);

  const handle = {
    group,
    parts: { base, outerRing, sigil, glowRingA, glowRingB, beam, coreBeam, core, crystals, motes, light, glow },
    spec: WAYPOINT_SPEC,
    update, setActive,
    get isActive() { return active; },
    get activeLevel() { return activeLevel; },
    ready: Promise.resolve(true),
    dispose,
    __selfContainedDispose: true,
  };
  group.userData.handle = handle;
  return handle;
}

/* ═══════════════════════════════════════════════════════════
 *  결합: 잿빛 성문 + 앞쪽 웨이포인트 원반
 * ═══════════════════════════════════════════════════════════ */
export const GATE_WAYPOINT_SPEC = Object.freeze({
  id: 'gate_waypoint',
  name: '잿빛 성문 & 웨이포인트',
  version: 1,
  width: GATE_SPEC.width,
  depth: 5.9,
  height: GATE_SPEC.height,
  defaultWaypointOffsetZ: 3.9,
  anchor: 'gate at origin (front +Z), waypoint disc centered at (0, 0, +3.9)',
  hooks: ['update(time, dt)', 'setGateOpen(open, instant)', 'setWaypointActive(active, instant)', 'dispose()', 'ready(Promise)'],
});

export function createGateWaypoint(opts = {}) {
  const group = new THREE.Group();
  group.name = 'asset_gate_waypoint';
  group.userData.assetId = 'gate_waypoint';

  const gate = createGate(opts);
  const waypoint = createWaypoint(opts);
  const wpZ = opts.waypointOffsetZ !== undefined ? opts.waypointOffsetZ : GATE_WAYPOINT_SPEC.defaultWaypointOffsetZ;
  waypoint.group.position.set(0, 0, wpZ);
  group.add(gate.group, waypoint.group);

  const ready = Promise.all([gate.ready, waypoint.ready]).then(([g]) => ({ ok: !!(g && g.ok), gate: g, waypoint: { ok: true } }));

  let gateOpenState = !!opts.open;
  function setGateOpen(v, instant = false) { gateOpenState = !!v; gate.setOpen(v, instant); }
  function setWaypointActive(v, instant = false) { waypoint.setActive(v, instant); }

  function update(time = 0, dt = 0.016) {
    gate.update(time, dt);
    waypoint.update(time, dt);
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    gate.dispose(); waypoint.dispose();
  }

  update(0, 0);

  const handle = {
    group, gate, waypoint, spec: GATE_WAYPOINT_SPEC,
    update, setGateOpen, setWaypointActive,
    get isGateOpen() { return gateOpenState; },
    ready, dispose,
    __selfContainedDispose: true,
  };
  group.userData.handle = handle;
  return handle;
}

export default { createGate, createWaypoint, createGateWaypoint, GATE_SPEC, WAYPOINT_SPEC, GATE_WAYPOINT_SPEC };
