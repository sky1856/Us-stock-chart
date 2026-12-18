// dungeon3d.js — 《다크 솔트》 심연 던전 3D 핵앤슬래시 엔진(Three.js + UnrealBloomPass).
// 쿼터뷰 실시간 전투: 아셀(기사) 이동·기본 공격·화염 휠윈드·지옥불 강타·돌진 방패·피의 함성·물약,
// 스켈레톤 전사/궁수/챔피언·타락한 악마·거대 뿔 악마 보스 아즈고라스, 3층 던전(지하묘지·피의 회랑·불타는 심연 제단),
// 바닥 등급별 빛기둥 전리품·보스 예고 장판·광폭화. 상태 반영은 전부 opts.onIntent(순수 fsm)로 넘긴다.
// Math.random 금지 — 연출 난수도 시드 PRNG(visualRand)만 쓴다.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as Rules from './dungeon/rules.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* 연출 전용 시드 PRNG (게임 상태와 무관) */
let _vseed = 0x2f6e2b1;
function vr() {
  _vseed = (_vseed * 1664525 + 1013904223) >>> 0;
  return _vseed / 4294967296;
}
const vrange = (a, b) => a + vr() * (b - a);

/* ── 캔버스 절차 텍스처 ─────────────────────────────────── */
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

function makeGlowTex(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,160,60,0.55)') {
  return canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, mid);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function makeFlameTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h * 0.68, 4, w / 2, h * 0.62, w * 0.48);
    g.addColorStop(0, 'rgba(255,250,220,1)');
    g.addColorStop(0.25, 'rgba(255,196,90,0.95)');
    g.addColorStop(0.55, 'rgba(255,110,24,0.7)');
    g.addColorStop(1, 'rgba(120,20,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w / 2, 6);
    ctx.bezierCurveTo(w * 0.78, h * 0.4, w * 0.86, h * 0.78, w / 2, h * 0.96);
    ctx.bezierCurveTo(w * 0.14, h * 0.78, w * 0.22, h * 0.4, w / 2, 6);
    ctx.fill();
  });
}

function makeSwirlTex() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5);
      ctx.strokeStyle = 'rgba(255,150,50,' + (0.35 + i * 0.1) + ')';
      ctx.lineWidth = 10 + i * 3;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.34, 0.15, 1.85);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, w * 0.5);
    g.addColorStop(0, 'rgba(255,220,140,0.55)');
    g.addColorStop(0.5, 'rgba(255,120,30,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w * 0.5, 0, Math.PI * 2); ctx.fill();
  });
}

function makeFloorTex(theme) {
  return canvasTex(1024, 1024, (ctx, w, h) => {
    const base = theme === 'abyss' ? '#4a3a32' : theme === 'corridor' ? '#443e3c' : theme === 'village' ? '#4c4e58' : '#54504a';
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const cell = 128;
    for (let gy = 0; gy < h / cell; gy++) {
      for (let gx = 0; gx < w / cell; gx++) {
        const n = 0.88 + vr() * 0.28;
        const r = (theme === 'corridor' ? 116 : theme === 'village' ? 104 : 108) * n, g = (theme === 'corridor' ? 102 : theme === 'village' ? 106 : 102) * n, b = (theme === 'corridor' ? 98 : theme === 'village' ? 120 : 94) * n;
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        const off = (gy % 2) * (cell / 2);
        ctx.fillRect(((gx * cell + off) % w) + 4, gy * cell + 4, cell - 8, cell - 8);
        const gr = ctx.createLinearGradient(gx * cell + off, gy * cell, gx * cell + off + cell, gy * cell + cell);
        gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)');
        ctx.fillStyle = gr; ctx.fillRect(((gx * cell + off) % w) + 4, gy * cell + 4, cell - 8, cell - 8);
        for (let k = 0; k < 18; k++) {
          ctx.fillStyle = `rgba(${vr() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + vr() * 0.05})`;
          ctx.fillRect(((gx * cell + off) % w) + 6 + vr() * (cell - 16), gy * cell + 6 + vr() * (cell - 16), 2 + vr() * 10, 1 + vr() * 3);
        }
        // 균열
        if (vr() < 0.35) {
          ctx.strokeStyle = 'rgba(10,8,6,0.55)'; ctx.lineWidth = 1.2;
          ctx.beginPath();
          let px = gx * cell + vr() * cell, py = gy * cell + vr() * cell;
          ctx.moveTo(px, py);
          for (let k = 0; k < 4; k++) { px += vrange(-22, 22); py += vrange(-22, 22); ctx.lineTo(px, py); }
          ctx.stroke();
        }
        if (theme === 'corridor' && vr() < 0.16) {
          ctx.fillStyle = 'rgba(92,12,12,0.5)';
          ctx.beginPath(); ctx.ellipse(gx * cell + 64, gy * cell + 64, 26 + vr() * 22, 18 + vr() * 14, vr() * 3, 0, Math.PI * 2); ctx.fill();
        }
        if (theme === 'village' && vr() < 0.2) {
          ctx.fillStyle = 'rgba(30,60,34,0.16)';
          ctx.beginPath(); ctx.arc(gx * cell + vr() * cell, gy * cell + vr() * cell, 10 + vr() * 20, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // 이끼·때
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = `rgba(${theme === 'abyss' ? '255,120,40' : '20,26,20'},${0.04 + vr() * 0.06})`;
      const rr = 3 + vr() * 20;
      ctx.beginPath(); ctx.arc(vr() * w, vr() * h, rr, 0, Math.PI * 2); ctx.fill();
    }
  }, 8, 6);
}

function makeWallTex(theme) {
  return canvasTex(1024, 512, (ctx, w, h) => {
    const base = theme === 'abyss' ? '#4a342c' : theme === 'village' ? '#4a4c58' : '#4a463f';
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const bh = 64, bw = 160;
    for (let row = 0; row < h / bh; row++) {
      const off = (row % 2) * (bw / 2);
      for (let col = -1; col < w / bw + 1; col++) {
        const n = 0.84 + vr() * 0.32;
        const r = (theme === 'abyss' ? 112 : theme === 'village' ? 98 : 102) * n, g = (theme === 'abyss' ? 84 : theme === 'village' ? 98 : 96) * n, b = (theme === 'abyss' ? 74 : theme === 'village' ? 112 : 90) * n;
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        ctx.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
        const gr = ctx.createLinearGradient(0, row * bh, 0, row * bh + bh);
        gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.22)');
        ctx.fillStyle = gr; ctx.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
      }
    }
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = 'rgba(8,6,4,0.5)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); let px = vr() * w, py = vr() * h; ctx.moveTo(px, py);
      for (let k = 0; k < 4; k++) { px += vrange(-18, 18); py += vrange(-12, 12); ctx.lineTo(px, py); }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, 0, w, 48);
  }, 4, 1);
}

function makeRuneTex() {
  // 광장 중앙 고딕 룬 문양 — 이중 원·별·룬 문자
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    ctx.strokeStyle = 'rgba(255,206,120,0.95)'; ctx.fillStyle = 'rgba(255,206,120,0.95)';
    for (const [r, lw] of [[240, 7], [214, 3], [150, 4], [86, 3]]) { ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.lineWidth = 4;
    for (let sdx = 0; sdx < 2; sdx++) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI * 2 + sdx * Math.PI / 4 - Math.PI / 2; const x = cx + Math.cos(a) * 208, y = cy + Math.sin(a) * 208; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.font = 'bold 26px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const runes = 'ᚦᚠᚢᛚᛞᚩᚱᛉᛊᛏᛒᛖᛗᛜᛟᚲᚷᚹᚺᚾᛁ';
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; ctx.save(); ctx.translate(cx + Math.cos(a) * 182, cy + Math.sin(a) * 182); ctx.rotate(a + Math.PI / 2); ctx.fillText(runes[i % runes.length], 0, 0); ctx.restore(); }
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx, cy - 66); ctx.lineTo(cx + 44, cy); ctx.lineTo(cx, cy + 66); ctx.lineTo(cx - 44, cy); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,120,40,0.85)'; ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fill();
  });
}

function makeSmokeTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(200,200,210,0.55)'); g.addColorStop(0.5, 'rgba(150,150,165,0.25)'); g.addColorStop(1, 'rgba(80,80,90,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function makeLavaTex() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#180602'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = vr() * w, y = vr() * h, r = 8 + vr() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,220,120,0.95)');
      g.addColorStop(0.35, 'rgba(255,120,25,0.8)');
      g.addColorStop(1, 'rgba(60,10,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // 굳은 암각
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(14,6,4,0.85)';
      ctx.beginPath();
      ctx.ellipse(vr() * w, vr() * h, 6 + vr() * 16, 4 + vr() * 10, vr() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 6, 6);
}

function ringTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w * 0.5);
    g.addColorStop(0, 'rgba(255,90,20,0)');
    g.addColorStop(0.72, 'rgba(255,90,20,0.85)');
    g.addColorStop(0.86, 'rgba(255,190,90,0.95)');
    g.addColorStop(1, 'rgba(255,60,10,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); ctx.fill();
  });
}

function beamTex() {
  return canvasTex(64, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const s = ctx.createLinearGradient(0, 0, w, 0);
    s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.5, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = s; ctx.fillRect(0, 0, w, h);
  });
}

/* ── Three.js 기본 ───────────────────────────────────────── */
const ENEMY_DEF = { skeleton_warrior: 2, skeleton_archer: 1, skeleton_champion: 5, corrupted_demon: 4, azgorath: 10 };
const BOSS_PATTERN = { sweepRange: 5.0, sweepArc: 1.25, sweepWindup: 0.62, sweepDmg: 27, eruptionDmg: 30, eruptionRadius: 2.25, eruptionWindup: 1.45, eruptionCd: 6.2, chargeDmg: 30 };

export function createDungeon(canvas, opts = {}) {
  const reduced = !!opts.reducedMotion;
  const fxEl = opts.fxEl || null;
  const onIntent = opts.onIntent || (() => {});
  const onHud = opts.onHud || (() => {});
  const onSfx = opts.onSfx || (() => {});
  const onDenied = opts.onDenied || (() => {});
  const onToggleInventory = opts.onToggleInventory || (() => {});
  const onHurt = opts.onHurt || (() => {});

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.32;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06070b);
  scene.fog = new THREE.FogExp2(0x080a10, 0.026);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 220);
  camera.position.set(0, 15.5, 12.5);

  let composer = null, bloom = null, basicFallback = false;
  try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.95, 0.58, 0.52);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  } catch (e) {
    composer = null; bloom = null; basicFallback = true;
  }
  const bloomCtl = { set strength(v) { if (bloom) bloom.strength = v; }, set radius(v) { if (bloom) bloom.radius = v; }, set threshold(v) { if (bloom) bloom.threshold = v; } };
  function renderFrame() {
    if (composer && !basicFallback) {
      try { composer.render(); return; } catch (e) { basicFallback = true; composer = null; }
    }
    renderer.render(scene, camera);
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; }, false);
  canvas.addEventListener('webglcontextrestored', () => { try { resize(); } catch (e) { /* */ } if (active && !raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); } }, false);

  // 공통 텍스처·재질
  const TEX = {
    glowWarm: makeGlowTex('rgba(255,235,200,1)', 'rgba(255,150,60,0.55)'),
    glowRed: makeGlowTex('rgba(255,180,160,1)', 'rgba(255,40,20,0.55)'),
    glowBlue: makeGlowTex('rgba(210,235,255,1)', 'rgba(60,130,255,0.55)'),
    flame: makeFlameTex(),
    swirl: makeSwirlTex(),
    ring: ringTex(),
    beam: beamTex(),
    floorCrypt: makeFloorTex('crypt'), floorCorridor: makeFloorTex('corridor'), floorAbyss: makeFloorTex('abyss'), floorVillage: makeFloorTex('village'),
    wallCrypt: makeWallTex('crypt'), wallCorridor: makeWallTex('corridor'), wallAbyss: makeWallTex('abyss'), wallVillage: makeWallTex('village'),
    rune: makeRuneTex(), smoke: makeSmokeTex(),
    lava: makeLavaTex(),
  };
  const MAT = {
    steel: new THREE.MeshStandardMaterial({ color: 0x8a97ab, metalness: 0.85, roughness: 0.36, emissive: 0x141a22, emissiveIntensity: 0.5 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x3d4656, metalness: 0.8, roughness: 0.45, emissive: 0x0a0e14, emissiveIntensity: 0.5 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.9, roughness: 0.3, emissive: 0x3a2608, emissiveIntensity: 0.55 }),
    cape: new THREE.MeshStandardMaterial({ color: 0x6d1515, roughness: 0.92, side: THREE.DoubleSide }),
    bone: new THREE.MeshStandardMaterial({ color: 0xf0e8d2, roughness: 0.8, metalness: 0.02, emissive: 0x262018, emissiveIntensity: 0.6 }),
    boneDark: new THREE.MeshStandardMaterial({ color: 0xbab29c, roughness: 0.86 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x6c5846, metalness: 0.55, roughness: 0.72 }),
    boneIron: new THREE.MeshStandardMaterial({ color: 0x3a3f47, metalness: 0.75, roughness: 0.5 }),
    demonSkin: new THREE.MeshStandardMaterial({ color: 0x5b211a, roughness: 0.72, metalness: 0.08 }),
    demonDark: new THREE.MeshStandardMaterial({ color: 0x2a0f0c, roughness: 0.8, metalness: 0.1 }),
    lava: new THREE.MeshStandardMaterial({ color: 0x220a04, emissive: 0xff6a1a, emissiveIntensity: 1.5, roughness: 0.6 }),
    lavaHot: new THREE.MeshStandardMaterial({ color: 0x331006, emissive: 0xffa53a, emissiveIntensity: 2.0, roughness: 0.55 }),
    eyeOrange: new THREE.MeshStandardMaterial({ color: 0x220a00, emissive: 0xff8028, emissiveIntensity: 2.6 }),
    eyeBlue: new THREE.MeshStandardMaterial({ color: 0x0a1420, emissive: 0x7fc4ff, emissiveIntensity: 3.2 }),
    eyeRed: new THREE.MeshStandardMaterial({ color: 0x220404, emissive: 0xff3820, emissiveIntensity: 2.6 }),
    blob: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false }),
  };
  const BLOB_GEO = new THREE.CircleGeometry(1, 20);
  const BLOB_GEO_ROT = BLOB_GEO.clone().rotateX(-Math.PI / 2);

  /* ── 전역 씬 루트 ────────────────────────────────────── */
  const worldRoot = new THREE.Group();
  scene.add(worldRoot);
  const floorRoot = new THREE.Group();
  worldRoot.add(floorRoot);
  const actorRoot = new THREE.Group();
  worldRoot.add(actorRoot);
  const fxRoot = new THREE.Group();
  worldRoot.add(fxRoot);
  const dropRoot = new THREE.Group();
  worldRoot.add(dropRoot);
  const teleRoot = new THREE.Group();
  worldRoot.add(teleRoot);

  // 조명
  const ambient = new THREE.AmbientLight(0x2c3a4a, 0.9);
  scene.add(ambient);
  const hemi = new THREE.HemisphereLight(0x3a4a60, 0x120b08, 0.55);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x8fa6c8, 0.85);
  moon.position.set(-10, 22, 8);
  scene.add(moon);
  const playerLight = new THREE.PointLight(0xffa45a, 1.35, 9, 1.8);
  playerLight.position.set(0, 2.2, 0);
  scene.add(playerLight);
  // 스킬 폭발등 (재사용)
  const flashLights = [0, 1].map(() => {
    const l = new THREE.PointLight(0xff8a2a, 0, 16, 1.8);
    l.position.set(0, 2, 0);
    scene.add(l);
    return { light: l, t: 0, ttl: 1 };
  });
  let flashIdx = 0;
  function flashLight(x, y, z, intensity = 6, dist = 16, color = 0xff8a2a) {
    const f = flashLights[flashIdx++ % flashLights.length];
    f.light.position.set(x, y, z); f.light.intensity = intensity; f.light.distance = dist; f.light.color.setHex(color);
    f.t = 0; f.ttl = 0.45;
  }

  /* ── 바닥·벽·소품 빌더 ─────────────────────────────── */
  let floorGroup = null;
  let floorDispose = [];
  let torchLights = [];
  let flameSprites = [];
  let lavaMesh = null, lavaTex = null;
  let portalGroup = null, portalRing = null, portalBeam = null, portalActive = false;
  let obstacles = [];
  let cfg = Rules.floorConfig(1);
  let villageFacilities = [];
  let villageNpcs = [];
  let villagePortal = null;
  let villageNear = null;

  function track(obj) { floorDispose.push(obj); return obj; }
  function rm(m){ floorDispose.push(m); return m; }

  function addBox(w, h, d, m, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    floorGroup.add(mesh);
    return mesh;
  }
  function addCyl(rt, rb, h, m, x, y, z, seg = 8) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
    mesh.position.set(x, y, z);
    floorGroup.add(mesh);
    return mesh;
  }

  function makeFlameSprite(x, y, z, scale = 1, color = 0xffa040) {
    const mat = new THREE.SpriteMaterial({ map: TEX.flame, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95 });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.setScalar(scale);
    sp.userData.baseY = y; sp.userData.seed = vr() * 10; sp.userData.scale = scale;
    floorGroup.add(sp);
    flameSprites.push(sp);
    return sp;
  }

  function addTorch(x, y, z, intensity = 1.5, dist = 11) {
    const l = new THREE.PointLight(0xff9a45, intensity, dist, 1.9);
    l.position.set(x, y, z);
    floorGroup.add(l);
    torchLights.push({ light: l, base: intensity, seed: vr() * 10 });
    return l;
  }

  function gothicArch(parent, x, y, z, rotY, w, h, depthMat) {
    const g = new THREE.Group();
    const dark = new THREE.MeshBasicMaterial({ color: 0x04050a });
    const frame = new THREE.MeshStandardMaterial({ color: 0x4c463d, roughness: 0.95 });
    // 어두운 아치 구멍
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dark);
    hole.position.set(0, h / 2, 0);
    g.add(hole);
    // 반원 아치 + 첨두
    const arc = new THREE.Mesh(new THREE.TorusGeometry(w / 2, 0.16, 6, 18, Math.PI), frame);
    arc.position.set(0, h, 0.02);
    g.add(arc);
    // 기둥
    for (const sx of [-w / 2, w / 2]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, h, 0.34), frame);
      col.position.set(sx, h / 2, 0.03);
      g.add(col);
    }
    // 창살
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, h * 0.92, 0.05), frame);
      bar.position.set(i * (w / 5.4), h * 0.46, 0.06);
      g.add(bar);
    }
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    return g;
  }

  function buildFloor(nextCfg) {
    // 정리
    if (floorGroup) {
      floorRoot.remove(floorGroup);
      floorGroup.traverse((o) => { if (o.geometry && !o.userData.keepGeo) o.geometry.dispose(); });
      floorDispose.forEach((m) => { if (m && m.dispose) m.dispose(); });
      floorDispose = [];
    }
    torchLights = []; flameSprites = []; lavaMesh = null; portalGroup = null; portalRing = null; portalBeam = null; portalActive = false;
    villagePortal = null; villageNpcs = []; villageNear = null;
    floorGroup = new THREE.Group();
    floorRoot.add(floorGroup);
    cfg = nextCfg;
    obstacles = cfg.obstacles || [];
    const theme = cfg.theme;
    const bx = cfg.bounds.x, bz = cfg.bounds.z;

    // 바닥 — 1024px 절차 석조 텍스처 + bumpMap·roughnessMap으로 플라스틱 느낌 제거
    const floorMap = theme === 'abyss' ? TEX.floorAbyss : theme === 'corridor' ? TEX.floorCorridor : theme === 'village' ? TEX.floorVillage : TEX.floorCrypt;
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMap, bumpMap: floorMap, bumpScale: 0.12, roughnessMap: floorMap,
      color: 0xffffff, roughness: 0.88, metalness: 0.04,
    });
    rm(floorMat);
    const fg = new THREE.PlaneGeometry((bx + 1.6) * 2, (bz + 1.6) * 2);
    fg.rotateX(-Math.PI / 2);
    const floorMesh = new THREE.Mesh(fg, floorMat);
    floorMesh.position.y = 0;
    floorGroup.add(floorMesh);
    // 바닥 테두리 돌출 단
    const rimMat = rm(new THREE.MeshStandardMaterial({ color: theme === 'abyss' ? 0x2a201c : 0x3c3831, roughness: 0.95 }));
    addBox((bx + 1.9) * 2, 0.5, 0.5, rimMat, 0, -0.22, bz + 1.05);
    addBox((bx + 1.9) * 2, 0.5, 0.5, rimMat, 0, -0.22, -bz - 1.05);
    addBox(0.5, 0.5, (bz + 1.9) * 2, rimMat, bx + 1.05, -0.22, 0);
    addBox(0.5, 0.5, (bz + 1.9) * 2, rimMat, -bx - 1.05, -0.22, 0);

    // 벽 — 석조 텍스처 + bumpMap
    const wallMap = theme === 'abyss' ? TEX.wallAbyss : theme === 'corridor' ? TEX.wallCorridor : theme === 'village' ? TEX.wallVillage : TEX.wallCrypt;
    const wallMat = rm(new THREE.MeshStandardMaterial({ map: wallMap, bumpMap: wallMap, bumpScale: 0.18, roughnessMap: wallMap, color: 0xffffff, roughness: 0.92 }));
    const wallH = 5.4, wallT = 1.0, wy = wallH / 2;
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    const mkWall = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(wallGeo, wallMat);
      m.scale.set(w, h, d); m.position.set(x, y, z);
      floorGroup.add(m);
      return m;
    };
    mkWall((bx + 1.9) * 2, wallH, wallT, 0, wy, -bz - 0.5);
    mkWall((bx + 1.9) * 2, wallH, wallT, 0, wy, bz + 0.5);
    mkWall(wallT, wallH, (bz + 1.1) * 2, -bx - 0.5, wy, 0);
    mkWall(wallT, wallH, (bz + 1.1) * 2, bx + 0.5, wy, 0);

    // 벽 기둥(부벽)과 고딕 아치·횃불
    const pilMat = rm(new THREE.MeshStandardMaterial({ color: theme === 'abyss' ? 0x3a2a22 : 0x4a453d, roughness: 0.9, metalness: 0.05 }));
    const nPilN = Math.max(3, Math.round((bx * 2) / 5.6));
    for (let i = 0; i <= nPilN; i++) {
      const x = -bx + (i / nPilN) * bx * 2;
      for (const z of [-bz - 0.02, bz + 0.02]) {
        const pil = addBox(1.05, wallH + 0.9, 0.75, pilMat, x, (wallH + 0.9) / 2, z);
        pil.rotation.y = 0;
        addBox(1.35, 0.35, 0.95, pilMat, x, wallH + 0.55, z); // 수도
        addBox(1.25, 0.3, 0.9, pilMat, x, 0.15, z);
      }
    }
    const nPilS = Math.max(2, Math.round((bz * 2) / 5.4));
    for (let i = 0; i <= nPilS; i++) {
      const z = -bz + (i / nPilS) * bz * 2;
      for (const x of [-bx - 0.02, bx + 0.02]) addBox(0.75, wallH + 0.9, 1.05, pilMat, x, (wallH + 0.9) / 2, z);
    }

    // 벽 아치(어두운 창살) + 벽 횃불
    const archRoot = new THREE.Group();
    floorGroup.add(archRoot);
    for (let i = 0; i < nPilN; i++) {
      const cx = -bx + ((i + 0.5) / nPilN) * bx * 2;
      gothicArch(archRoot, cx, 0.9, -bz + 0.06, 0, 2.1, 2.4);
      if (i % 2 === 0) {
        // 벽 횃불
        addBox(0.12, 0.5, 0.3, MAT.boneIron, cx - 1.2, 2.7, -bz + 0.35);
        makeFlameSprite(cx - 1.2, 3.15, -bz + 0.45, 0.85);
        if (torchLights.length < 5) addTorch(cx - 1.2, 3.2, -bz + 1.1, 1.5, 10.5);
      }
    }
    for (let i = 0; i < nPilS; i++) {
      const cz = -bz + ((i + 0.5) / nPilS) * bz * 2;
      gothicArch(archRoot, -bx + 0.06, 0.9, cz, Math.PI / 2, 2.0, 2.3);
      gothicArch(archRoot, bx - 0.06, 0.9, cz, -Math.PI / 2, 2.0, 2.3);
    }

    // 화로·기둥 장애물
    const pillarMat = rm(new THREE.MeshStandardMaterial({ color: theme === 'abyss' ? 0x2b221f : 0x555049, roughness: 0.88, metalness: 0.06 }));
    for (const ob of obstacles) {
      if (theme === 'abyss') {
        // 큰 화롯대
        addCyl(ob.r * 0.62, ob.r * 0.4, 1.3, pillarMat, ob.x, 0.65, ob.z, 8);
        addCyl(ob.r * 1.06, ob.r * 0.62, 0.42, MAT.boneIron, ob.x, 1.5, ob.z, 10);
        const coals = new THREE.Mesh(new THREE.SphereGeometry(ob.r * 0.82, 10, 6), MAT.lavaHot);
        coals.scale.y = 0.42; coals.position.set(ob.x, 1.7, ob.z);
        floorGroup.add(coals);
        makeFlameSprite(ob.x, 2.55, ob.z, 1.7);
        addTorch(ob.x, 2.8, ob.z, 2.2, 12);
      } else {
        const pil = addCyl(ob.r * 0.86, ob.r, 5.0, pillarMat, ob.x, 2.5, ob.z, 10);
        pil.rotation.y = Math.PI / 8;
        addBox(ob.r * 2.5, 0.42, ob.r * 2.5, pillarMat, ob.x, 0.21, ob.z);
        addBox(ob.r * 2.5, 0.42, ob.r * 2.5, pillarMat, ob.x, 5.05, ob.z);
        pil.rotation.y = 0.4;
        pil.geometry = new THREE.CylinderGeometry(ob.r * 0.86, ob.r, 5.0, 8);
      }
    }

    // 테마별 소품
    const propMat = rm(new THREE.MeshStandardMaterial({ color: theme === 'abyss' ? 0x33261f : 0x5a554c, roughness: 0.95 }));
    const propDark = rm(new THREE.MeshStandardMaterial({ color: 0x2c2823, roughness: 1 }));
    if (theme === 'crypt') {
      // 석관(북벽 앞) + 뼈 무더기
      const sarc = [[-6.5, -bz + 1.6], [6.5, -bz + 1.6], [-bx + 1.4, 3.5], [bx - 1.4, 3.5]];
      for (const [sx, sz] of sarc) {
        addBox(2.1, 0.72, 0.95, propMat, sx, 0.36, sz);
        addBox(2.25, 0.16, 1.08, propDark, sx, 0.78, sz);
        addBox(0.16, 0.3, 1.1, propMat, sx, 0.82, sz);
        addBox(0.95, 0.16, 0.12, propDark, sx, 0.82, sz);
      }
      for (let i = 0; i < 16; i++) {
        const px = vrange(-bx + 1, bx - 1), pz = vrange(-bz + 1, bz - 1);
        if (Math.hypot(px, pz - cfg.playerStart.z) < 4 || Math.hypot(px, pz) < 6) continue;
        const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, vrange(0.4, 0.8), 5), MAT.bone);
        bone.position.set(px, 0.07, pz); bone.rotation.set(Math.PI / 2, vr() * 3, vr() * 3);
        floorGroup.add(bone);
        if (i % 3 === 0) {
          const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), MAT.bone);
          skull.position.set(px + 0.25, 0.13, pz + 0.2); skull.scale.set(1, 1.1, 0.9);
          floorGroup.add(skull);
        }
      }
      // 큰 화로 2개 (남쪽 입구 옆)
      for (const [fx2, fz2] of [[-4.2, bz - 1.6], [4.2, bz - 1.6]]) {
        addCyl(0.42, 0.3, 0.95, MAT.boneIron, fx2, 0.48, fz2, 8);
        const coals = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 5), MAT.lavaHot);
        coals.scale.y = 0.4; coals.position.set(fx2, 0.98, fz2);
        floorGroup.add(coals);
        makeFlameSprite(fx2, 1.45, fz2, 1.05);
        addTorch(fx2, 1.7, fz2, 1.6, 10);
      }
    } else if (theme === 'corridor') {
      // 붉은 배너 + 사슬 + 피 웅덩이
      const bannerMat = rm(new THREE.MeshStandardMaterial({ color: 0x6a1212, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x2a0404, emissiveIntensity: 0.4 }));
      for (let i = 0; i < nPilN; i++) {
        const cx = -bx + ((i + 0.35) / nPilN) * bx * 2;
        const b = addBox(1.3, 2.6, 0.06, bannerMat, cx, 3.6, -bz + 0.62);
        b.rotation.x = 0.05;
        const sigil = addBox(0.5, 0.5, 0.08, rm(new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.8, roughness: 0.4, emissive: 0x4a3208, emissiveIntensity: 0.5 })), cx, 3.9, -bz + 0.66);
        sigil.rotation.z = Math.PI / 4;
      }
      for (const [cxx, czz] of [[-8.5, -bz + 0.8], [-2.5, -bz + 0.6], [8.5, -bz + 0.8], [2.5, bz - 0.7]]) {
        const chain = addCyl(0.05, 0.05, 3.4, MAT.boneIron, cxx, 3.6, czz, 5);
        chain.rotation.z = 0.12;
      }
      const bloodMat = rm(new THREE.MeshBasicMaterial({ color: 0x4a0808, transparent: true, opacity: 0.55, depthWrite: false }));
      for (let i = 0; i < 9; i++) {
        const d = new THREE.Mesh(new THREE.CircleGeometry(vrange(0.5, 1.3), 14), bloodMat);
        d.rotation.x = -Math.PI / 2; d.position.set(vrange(-bx + 2, bx - 2), 0.015, vrange(-bz + 2, bz - 2));
        d.scale.set(1, vrange(0.6, 1), 1);
        floorGroup.add(d);
      }
      // 중앙 제단 화로
      for (const [fx2, fz2] of [[0, 0]]) {
        addCyl(0.55, 0.4, 0.9, MAT.boneIron, fx2, 0.45, fz2, 8);
        makeFlameSprite(fx2, 1.45, fz2, 1.2);
        addTorch(fx2, 1.7, fz2, 1.8, 11);
      }
      for (const [fx2, fz2] of [[-bx + 2.2, -bz + 2], [bx - 2.2, -bz + 2]]) {
        addCyl(0.42, 0.3, 0.95, MAT.boneIron, fx2, 0.48, fz2, 8);
        makeFlameSprite(fx2, 1.5, fz2, 1.05);
      }
    } else if (theme === 'abyss') {
      // ── 불타는 심연 제단 — 용암 바다 위 제단 ──
      lavaTex = rm(TEX.lava);
      const lavaMat = rm(new THREE.MeshBasicMaterial({ map: lavaTex, color: 0xffffff }));
      const lg = new THREE.PlaneGeometry(140, 140);
      lg.rotateX(-Math.PI / 2);
      lavaMesh = new THREE.Mesh(lg, lavaMat);
      lavaMesh.position.y = -1.45;
      floorGroup.add(lavaMesh);
      // 제단 낭떠러지 암벽
      const cliff = rm(new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 1 }));
      addBox((bx + 1.6) * 2 + 1.6, 2.2, 1.2, cliff, 0, -1.1, bz + 1.7);
      addBox((bx + 1.6) * 2 + 1.6, 2.2, 1.2, cliff, 0, -1.1, -bz - 1.7);
      addBox(1.2, 2.2, (bz + 1.6) * 2 + 1.6, cliff, bx + 1.7, -1.1, 0);
      addBox(1.2, 2.2, (bz + 1.6) * 2 + 1.6, cliff, -bx - 1.7, -1.1, 0);
      // 용암 균열 — 제단 바닥 가장자리 글로우
      for (let i = 0; i < 10; i++) {
        const side = i % 2 ? 1 : -1;
        const crack = addBox(vrange(2.2, 4.2), 0.03, 0.22, MAT.lavaHot, vrange(-bx + 3, bx - 3), 0.02, side * (bz - vrange(0.8, 3.2)));
        crack.rotation.y = vrange(-0.6, 0.6);
      }
      // 뒤편 거대한 옥좌/제단 + 뿔 장식 아치
      addBox(5.2, 1.2, 1.9, propMat, 0, 0.6, -bz + 1.4);
      addBox(6.4, 0.4, 2.5, propDark, 0, 1.3, -bz + 1.4);
      for (const sx of [-2.4, 2.4]) {
        addCyl(0.55, 0.7, 5.2, pillarMat, sx, 2.6, -bz + 1.2, 8);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.6, 7), MAT.demonDark);
        horn.position.set(sx * 1.25, 5.2, -bz + 1.2); horn.rotation.z = sx > 0 ? -0.55 : 0.55;
        floorGroup.add(horn);
      }
      const backGlow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.2), rm(new THREE.MeshBasicMaterial({ color: 0xff5a12, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })));
      backGlow.position.set(0, 2.8, -bz + 0.9);
      floorGroup.add(backGlow);
      const rune = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 24), MAT.lavaHot);
      rune.rotation.x = -Math.PI / 2; rune.position.set(0, 0.03, 0);
      floorGroup.add(rune);
      // 원경 고딕 뼈 아치(장식)
      for (const [ax, az, ry] of [[-bx + 3, -bz - 3, 0.4], [bx - 3, -bz - 3, -0.4], [0, -bz - 5.5, 0]]) {
        const g = gothicArch(floorGroup, ax, 0.4, az, ry, 4.2, 6.0);
        g.scale.setScalar(1.9);
      }
      // 사슬
      for (const [cxx, czz] of [[-7, -bz + 2.6], [7, -bz + 2.6], [-3.5, -bz + 2.2], [3.5, -bz + 2.2]]) {
        addCyl(0.06, 0.06, 4.2, MAT.boneIron, cxx, 4.0, czz, 5);
      }
    }

    // 거점 마을 시설 — 걸어가거나 라벨 클릭으로 상호작용
    villageFacilities = [];
    villageNpcs = [];
    if (theme === 'village') {
      const wood = rm(new THREE.MeshStandardMaterial({ color: 0x5a3d28, roughness: 0.95 }));
      const woodDark = rm(new THREE.MeshStandardMaterial({ color: 0x35241a, roughness: 1 }));
      const stoneM = rm(new THREE.MeshStandardMaterial({ color: 0xb8b2a6, map: TEX.wallVillage, bumpMap: TEX.wallVillage, bumpScale: 0.12, roughness: 0.93 }));
      const roofM = rm(new THREE.MeshStandardMaterial({ color: 0x5a2418, roughness: 0.86 }));
      const roofM2 = rm(new THREE.MeshStandardMaterial({ color: 0x2f3a4a, roughness: 0.84 }));
      const clothM = rm(new THREE.MeshStandardMaterial({ color: 0x7a2a26, roughness: 0.92, side: THREE.DoubleSide }));
      const winMat = rm(new THREE.MeshStandardMaterial({ color: 0x4a2a10, emissive: 0xff9a3a, emissiveIntensity: 2.0, roughness: 0.4 }));
      const winMatCool = rm(new THREE.MeshStandardMaterial({ color: 0x1a2a3a, emissive: 0xffb45a, emissiveIntensity: 1.5, roughness: 0.4 }));
      const smokeSprites = [];
      // 고딕 마을 가옥 — 석조 몸체 + 목조 대들보 + 뾰족 지붕 + 주황빛 발광 창문 + 굴뚝 연기
      const mkHouse = (hx, hz, w, d, h, rotY = 0, roofMat = roofM, chim = true) => {
        const g = new THREE.Group(); g.position.set(hx, 0, hz); g.rotation.y = rotY; floorGroup.add(g);
        const addM = (geo, m, x, y, z) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); g.add(mesh); return mesh; };
        addM(new THREE.BoxGeometry(w, h, d), stoneM, 0, h / 2, 0);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) addM(new THREE.BoxGeometry(0.2, h, 0.2), woodDark, sx * (w / 2), h / 2, sz * (d / 2));
        addM(new THREE.BoxGeometry(w + 0.12, 0.2, 0.2), woodDark, 0, h - 0.1, d / 2);
        addM(new THREE.BoxGeometry(w + 0.12, 0.18, 0.2), woodDark, 0, h * 0.52, d / 2);
        addM(new THREE.BoxGeometry(0.2, 0.18, d + 0.12), woodDark, w / 2, h - 0.1, 0);
        const roofH = Math.max(2.2, w * 0.62);
        const roof = addM(new THREE.ConeGeometry(0.7071, 1, 4), roofMat, 0, h + roofH / 2, 0);
        roof.rotation.y = Math.PI / 4; roof.scale.set(w * 1.16, roofH, d * 1.16);
        addM(new THREE.ConeGeometry(0.045, 0.85, 5), MAT.trim, 0, h + roofH + 0.35, 0);
        const nWin = Math.max(1, Math.floor(w / 1.7));
        for (let i = 0; i < nWin; i++) {
          const wx = (i - (nWin - 1) / 2) * 1.6;
          const wm = i % 2 ? winMatCool : winMat;
          addM(new THREE.BoxGeometry(0.52, 0.86, 0.08), wm, wx, h * 0.62, d / 2 + 0.04);
          const arch = addM(new THREE.ConeGeometry(0.29, 0.34, 4), wm, wx, h * 0.62 + 0.56, d / 2 + 0.04); arch.rotation.y = Math.PI / 4; arch.scale.z = 0.18;
          addM(new THREE.BoxGeometry(0.64, 0.08, 0.12), woodDark, wx, h * 0.62 - 0.48, d / 2 + 0.05);
        }
        addM(new THREE.BoxGeometry(0.9, 1.5, 0.1), woodDark, 0, 0.75, d / 2 + 0.03);
        const doorArch = addM(new THREE.ConeGeometry(0.5, 0.4, 4), woodDark, 0, 1.5, d / 2 + 0.03); doorArch.rotation.y = Math.PI / 4; doorArch.scale.z = 0.2;
        if (chim) {
          addM(new THREE.BoxGeometry(0.55, h * 0.9 + 0.9, 0.55), stoneM, w * 0.28, h * 0.75 + 0.6, -d * 0.18);
          smokeSprites.push({ x: hx + Math.cos(rotY) * w * 0.28, y: h * 0.75 + 1.5, z: hz - Math.sin(rotY) * w * 0.28, t: vr(), speed: 0.35 + vr() * 0.15 });
        }
        return g;
      };
      // 광장 중앙 고딕 룬 문양 바닥 — 천천히 도는 발광 룬 서클
      const runeMesh = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 13.5), rm(new THREE.MeshBasicMaterial({ map: TEX.rune, color: 0xd8b064, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      runeMesh.rotation.x = -Math.PI / 2; runeMesh.position.set(0, 0.04, 0.5); floorGroup.add(runeMesh);
      floorGroup.userData.runeMesh = runeMesh;
      // 마을 주변 고딕 가옥 7채 — 뾰족 지붕과 불타는 창문
      mkHouse(-10.2, -6.2, 4.8, 3.6, 3.2, 0.18, roofM);
      mkHouse(-12.6, 6.6, 3.8, 3.2, 2.9, 0.8, roofM2);
      mkHouse(11.9, -5.8, 4.4, 3.4, 3.0, -0.35, roofM);
      mkHouse(12.4, 7.4, 3.6, 3.0, 2.8, -0.7, roofM2);
      mkHouse(0, -12.2, 7.4, 3.4, 3.6, 0, roofM2, false);
      mkHouse(-7.6, 10.2, 3.6, 2.8, 2.6, Math.PI + 0.15, roofM);
      mkHouse(7.6, 10.2, 3.6, 2.8, 2.6, Math.PI - 0.15, roofM2);
      const goldM = MAT.trim;
      // 분수대 (중앙 0, 0.5) — 돌 수반 + 푸른 물빛
      addCyl(1.7, 1.95, 0.45, stoneM, 0, 0.22, 0.5, 16);
      const rimT = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.14, 8, 24), stoneM); rimT.rotation.x = Math.PI / 2; rimT.position.set(0, 0.46, 0.5); floorGroup.add(rimT);
      addCyl(1.45, 1.45, 0.1, rm(new THREE.MeshStandardMaterial({ color: 0x1a3a4a, emissive: 0x2a8fc8, emissiveIntensity: 1.1, roughness: 0.15 })), 0, 0.46, 0.5, 16);
      addCyl(0.26, 0.34, 1.7, stoneM, 0, 0.95, 0.5, 10);
      addCyl(0.32, 0.4, 1.9, stoneM, 0, 0.95, 0.5, 10);
      addCyl(0.85, 0.5, 0.2, stoneM, 0, 1.9, 0.5, 12);
      const fGlow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), rm(new THREE.MeshBasicMaterial({ color: 0x7fd4ff }))); fGlow.position.set(0, 2.15, 0.5); floorGroup.add(fGlow);
      addTorch(0, 1.6, 0.5, 1.5, 10);
      // 대장간 (-9.5,-4.5) — 고딕 돌집(굴뚝 연기) · 화도 · 모루 · 횃불
      makeFlameSprite(-11.0, 5.7, -6.2, 0.9);
      // 화덕(노란 불빛)
      addBox(1.2, 1.0, 1.0, woodDark, -9.5, 0.5, -4.0);
      const hearth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.3), MAT.lavaHot); hearth.position.set(-9.5, 0.65, -3.48); floorGroup.add(hearth);
      makeFlameSprite(-9.5, 1.15, -3.4, 1.2);
      addTorch(-9.0, 1.6, -3.2, 2.0, 11);
      // 모루
      addBox(0.6, 0.45, 0.3, MAT.boneIron, -8.4, 0.55, -4.0);
      addBox(0.35, 0.4, 0.35, woodDark, -8.4, 0.2, -4.0);
      // 연금술사 노점 (8.5,-5) — 천막 · 가마솥 · 약병
      addBox(2.8, 0.15, 1.6, wood, 8.5, 1.1, -5.1);
      for (const [lx, lz] of [[7.2, -5.8], [9.8, -5.8], [7.2, -4.4], [9.8, -4.4]]) addBox(0.12, 2.4, 0.12, woodDark, lx, 1.2, lz);
      const tentTop = addBox(3.4, 0.2, 2.4, clothM, 8.5, 2.6, -5.1); tentTop.rotation.x = -0.12;
      addCyl(0.42, 0.3, 0.5, MAT.boneIron, 8.5, 0.55, -5.0, 10);
      const potionCols = [0x5cff8a, 0x5aa8ff, 0xff7ad8, 0xffd24a];
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 6), new THREE.MeshStandardMaterial({ color: potionCols[i], emissive: potionCols[i], emissiveIntensity: 2.2, roughness: 0.3 }));
        b.position.set(7.8 + i * 0.45, 1.32, -4.9); floorGroup.add(b);
        addCyl(0.04, 0.05, 0.18, woodDark, 7.8 + i * 0.45, 1.5, -4.9, 5);
      }
      addTorch(8.5, 2.1, -4.4, 1.4, 9, 0xffc07a);
      // 길드 깃발 4개 — 광장 입구
      const bannerC = rm(new THREE.MeshStandardMaterial({ color: 0x7a1a1a, roughness: 0.9, side: THREE.DoubleSide }));
      for (const [bx0, bz0] of [[-3.6, 3.2], [3.6, 3.2], [-3.6, -2.2], [3.6, -2.2]]) {
        addCyl(0.05, 0.06, 4.4, woodDark, bx0, 2.2, bz0, 6);
        const cloth = addBox(0.62, 1.35, 0.05, bannerC, bx0 + 0.02, 3.4, bz0 + 0.18);
        cloth.rotation.y = bx0 > 0 ? -0.25 : 0.25;
        const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), MAT.trim); emblem.position.set(bx0, 3.6, bz0 + 0.24); floorGroup.add(emblem);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 4), MAT.trim); tip.rotation.y = Math.PI / 4; tip.position.set(bx0, 2.05, bz0 + 0.18); tip.scale.z = 0.1; floorGroup.add(tip);
      }
      // 3D 모닥불 — 불꽃 + 연기
      makeFlameSprite(-3.5, 0.95, 6.5, 1.5); makeFlameSprite(-3.1, 0.75, 6.7, 1.0); makeFlameSprite(-3.9, 0.7, 6.3, 0.9);
      addTorch(-3.5, 1.0, 6.5, 2.4, 12);
      smokeSprites.push({ x: -3.5, y: 1.4, z: 6.5, t: 0, speed: 0.55 });
      // 상인 거래소 (10.5,4.5) — 마차 · 천막 · 화물
      addBox(2.4, 1.0, 1.4, wood, 10.8, 1.0, 4.5);
      addBox(2.6, 0.4, 1.6, clothM, 10.8, 2.1, 4.5);
      for (const sx of [9.4, 12.2]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.14, 12), woodDark); w.rotation.x = Math.PI / 2; w.position.set(sx, 0.5, 5.35); floorGroup.add(w); }
      addBox(0.8, 0.8, 0.8, wood, 9.2, 0.4, 3.3); addBox(0.7, 0.7, 0.7, woodDark, 9.9, 0.35, 3.5);
      addCyl(0.28, 0.28, 0.7, woodDark, 12.3, 0.35, 4.0, 8);
      addTorch(10.6, 2.4, 4.0, 1.5, 10, 0xffb060);
      // 길드 의뢰 게시판 (-10,5.5)
      addBox(2.2, 1.4, 0.18, wood, -10, 1.5, 5.5);
      for (const sx of [-11.0, -9.0]) addBox(0.16, 2.2, 0.16, woodDark, sx, 1.1, 5.5);
      addBox(2.5, 0.2, 0.5, woodDark, -10, 2.3, 5.5);
      const paperM = rm(new THREE.MeshStandardMaterial({ color: 0xd9c9a0, roughness: 0.9 }));
      for (let i = 0; i < 4; i++) { const p = addBox(0.36, 0.46, 0.03, paperM, -10.75 + (i % 2) * 0.55, 1.72 - Math.floor(i / 2) * 0.5, 5.42); p.rotation.z = (i % 2 ? 1 : -1) * 0.06; }
      // 모닥불 & 여관 (-3.5, 6.5) — 장작불 · 통나무 의자 · 작은 천막
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const lg = addCyl(0.09, 0.09, 0.9, woodDark, -3.5 + Math.cos(a) * 0.28, 0.12, 6.5 + Math.sin(a) * 0.28, 5); lg.rotation.z = Math.PI / 2; lg.rotation.y = a; }
      makeFlameSprite(-3.5, 0.55, 6.5, 1.35);
      addTorch(-3.5, 1.0, 6.5, 2.3, 12, 0xff9a45);
      for (const [sx, sz] of [[-5.1, 6.2], [-1.9, 6.2], [-3.5, 8.1]]) { const log = addCyl(0.26, 0.26, 1.1, wood, sx, 0.26, sz, 8); log.rotation.z = Math.PI / 2; }
      // 용병 길드 선술집 (-5.5,-7.2) — 목조 건물 · 간판 · 따뜻한 창불
      addBox(4.0, 2.8, 2.8, wood, -5.5, 1.4, -8.2);
      addBox(4.6, 0.6, 3.3, roofM, -5.5, 3.0, -8.2);
      addBox(1.0, 1.9, 0.12, woodDark, -5.5, 0.95, -6.82);
      for (const wx of [-6.7, -4.3]) { const win = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), rm(new THREE.MeshBasicMaterial({ color: 0xffc06a }))); win.position.set(wx, 1.65, -6.78); floorGroup.add(win); }
      addBox(1.5, 0.5, 0.1, goldM, -5.5, 2.35, -6.7);
      addTorch(-5.5, 2.0, -6.3, 1.6, 9, 0xffa050);
      // 2층/3층 안내 표판 · 울타리 · 나무 · 짐수레
      for (let i = 0; i < 9; i++) {
        const fx2 = -15 + i * 3.7, fz2 = 11.6;
        addCyl(0.09, 0.11, 0.85, woodDark, fx2, 0.42, fz2, 5);
      }
      addBox(33, 0.12, 0.1, wood, 0, 0.75, 11.6);
      for (const [tx, tz, s] of [[-13.2, 8.8, 1.1], [13.4, 9.0, 1.3], [-13.6, -8.8, 1.2], [13.8, -8.4, 1.0], [4.5, -9.8, 0.9]]) {
        addCyl(0.2 * s, 0.3 * s, 2.6 * s, woodDark, tx, 1.3 * s, tz, 6);
        const crown = new THREE.Mesh(new THREE.SphereGeometry(1.1 * s, 8, 6), rm(new THREE.MeshStandardMaterial({ color: 0x2c3a24, roughness: 1 }))); crown.position.set(tx, 2.9 * s, tz); floorGroup.add(crown);
      }
      // 심연의 규열 포탈 (0,-8.5) — 보라/진홍빛 회전 포탈
      const pg = new THREE.Group(); pg.position.set(0, 0.05, -8.5);
      const pm1 = new THREE.MeshBasicMaterial({ color: 0xa64dff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      const pm2 = new THREE.MeshBasicMaterial({ color: 0xff3a5a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
      const vr1 = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.14, 8, 36), pm1); vr1.rotation.x = -Math.PI / 2; vr1.position.y = 0.08; pg.add(vr1);
      const vr2 = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.1, 8, 30), pm2); vr2.rotation.x = -Math.PI / 2; vr2.position.y = 0.35; pg.add(vr2);
      const vbeam = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.6, 6.5, 16, 1, true), new THREE.MeshBasicMaterial({ map: TEX.beam, color: 0xc06bff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      vbeam.position.y = 3.3; pg.add(vbeam);
      const coreM = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), pm2); coreM.position.y = 1.2; coreM.scale.y = 1.7; pg.add(coreM);
      const pl2 = new THREE.PointLight(0xb06bff, 4.0, 16, 1.8); pl2.position.y = 1.8; pg.add(pl2);
      pg.userData.vr1 = vr1; pg.userData.vr2 = vr2; pg.userData.core = coreM; pg.userData.beam = vbeam;
      floorGroup.add(pg);
      villagePortal = pg;
      // 연기 파티클 — 굴뚝·모닥불 위로 떠오르는 반투명 스프라이트
      floorGroup.userData.smoke = smokeSprites.map((sm) => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.smoke, color: 0x9a9aa8, transparent: true, opacity: 0.3, depthWrite: false }));
        sp.position.set(sm.x, sm.y, sm.z); sp.scale.set(0.7, 0.7, 1);
        sp.userData = { ...sm, baseY: sm.y };
        floorGroup.add(sp); return sp;
      });
      // 경비병 2 · 주민 5 — 살아 있는 거대 마을
      const npcDefs = [
        { x: 2.8, z: -6.5, kind: 'guard', wp: [[2.8, -6.5], [3.8, -2], [3.2, 3.5]] },
        { x: -2.8, z: -6.0, kind: 'guard', wp: [[-2.8, -6.0], [-3.4, -1.5], [-2.6, 4]] },
        { x: 5.5, z: 1.8, kind: 'villager', wp: [[5.5, 1.8], [1.5, 4.5], [-1.5, 1.5], [4, -1.5]] },
        { x: -6.5, z: 1.5, kind: 'villager', wp: [[-6.5, 1.5], [-11.5, 0.5], [-12, 4.5], [-7, 4]] },
        { x: 6.8, z: -1.8, kind: 'villager', wp: [[6.8, -1.8], [11.8, -1], [12.5, 2], [8, 1.5]] },
        { x: -1.5, z: 3.5, kind: 'villager', wp: [[-1.5, 3.5], [2.5, 6.5], [4.2, 8.2], [0.5, 7.5]] },
        { x: -7.2, z: -2.5, kind: 'villager', wp: [[-7.2, -2.5], [-12.4, -2.2], [-12.8, 2], [-8, 1]] },
      ];
      for (const nd of npcDefs) {
        const npc = buildVillagerNpc(nd.kind);
        npc.group.position.set(nd.x, 0, nd.z);
        floorGroup.add(npc.group);
        villageNpcs.push({ ...npc, kind: nd.kind, x: nd.x, z: nd.z, wp: nd.wp, wpi: 1 % nd.wp.length, speed: nd.kind === 'guard' ? 0.8 : 0.62, walk: vr() * 6, pause: 0 });
      }
      // 시설 앵커 — 상호작용 판정과 라벨 위치
      villageFacilities = Rules.VILLAGE_FACILITIES.map((f) => ({ ...f, y: f.id === 'portal' ? 3.4 : 2.9, near: false }));
    }

    // 포탈 (1·2층 — 클리어하면 열린다)
    if (cfg.portal) {
      portalGroup = new THREE.Group();
      portalGroup.position.set(cfg.portal.x, 0.03, cfg.portal.z);
      portalGroup.visible = false;
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x59c8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const r1 = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.25, 36), ringMat);
      r1.rotation.x = -Math.PI / 2; portalGroup.add(r1);
      portalRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 24), ringMat);
      portalRing.rotation.x = -Math.PI / 2; portalRing.position.y = 0.03; portalGroup.add(portalRing);
      const beamMat = new THREE.MeshBasicMaterial({ map: TEX.beam, color: 0x7fd4ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      portalBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.05, 7, 14, 1, true), beamMat);
      portalBeam.position.y = 3.5; portalGroup.add(portalBeam);
      const pl = new THREE.PointLight(0x59c8ff, 0, 10, 1.8); pl.position.y = 1.8; portalGroup.add(pl);
      portalGroup.userData.light = pl;
      floorGroup.add(portalGroup);
    }

    // 테마별 분위기
    if (theme === 'abyss') {
      // 흑요석 전장 — 번지지 않는 낮은 블룸(threshold 높음) + 어두운 앰비언트로 아즈고라스 실루엣과 용암 대비 선명하게
      ambient.color.setHex(0x7a4a30); ambient.intensity = 0.72;
      hemi.color.setHex(0x8a502e); hemi.groundColor.setHex(0x2a1008); hemi.intensity = 0.30;
      moon.color.setHex(0xffb27a); moon.intensity = 1.05;
      scene.fog.color.setHex(0x1a0804); scene.fog.density = 0.012;
      scene.background.setHex(0x0c0302);
      bloomCtl.strength = 0.28; bloomCtl.radius = 0.4; bloomCtl.threshold = 0.94;
      for (const tl of torchLights) tl.base *= 0.22;
      flashLights.forEach((f) => { f.light.intensity = 0; });
    } else if (theme === 'corridor') {
      ambient.color.setHex(0x6a5a70); ambient.intensity = 1.45;
      hemi.color.setHex(0x7a6478); hemi.groundColor.setHex(0x2a1a1c); hemi.intensity = 0.85;
      moon.color.setHex(0xc0a8c8); moon.intensity = 1.15;
      scene.fog.color.setHex(0x181018); scene.fog.density = 0.016;
      scene.background.setHex(0x0e0a12);
      bloomCtl.strength = 0.9; bloomCtl.radius = 0.58; bloomCtl.threshold = 0.55;
    } else if (theme === 'village') {
      ambient.color.setHex(0x7a8ab0); ambient.intensity = 1.75;
      hemi.color.setHex(0x8a9ac0); hemi.groundColor.setHex(0x3a3028); hemi.intensity = 1.0;
      moon.color.setHex(0xb8ccf0); moon.intensity = 1.7;
      scene.fog.color.setHex(0x121a30); scene.fog.density = 0.009;
      scene.background.setHex(0x0a1020);
      bloomCtl.strength = 0.75; bloomCtl.radius = 0.55; bloomCtl.threshold = 0.62;
    } else {
      ambient.color.setHex(0x6a80a0); ambient.intensity = 1.65;
      hemi.color.setHex(0x7a90b4); hemi.groundColor.setHex(0x2a2620); hemi.intensity = 0.9;
      moon.color.setHex(0xa8c0e8); moon.intensity = 1.5;
      scene.fog.color.setHex(0x0e131c); scene.fog.density = 0.014;
      scene.background.setHex(0x070a12);
      bloomCtl.strength = 0.85; bloomCtl.radius = 0.56; bloomCtl.threshold = 0.58;
    }
  }

  /* ── 기사(아셀) 모델 ────────────────────────────────── */
  function buildKnight() {
    const g = new THREE.Group();
    const root = new THREE.Group(); // 상체 회전(스킬 연출)
    g.add(root);
    // 몸통
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.4), MAT.steelDark);
    torso.position.y = 1.28; root.add(torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.46), MAT.steel);
    chest.position.y = 1.4; root.add(chest);
    const trimCross = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.52, 0.48), MAT.trim);
    trimCross.position.y = 1.3; root.add(trimCross);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.44), MAT.trim);
    belt.position.y = 1.02; root.add(belt);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.42, 8), MAT.steelDark);
    skirt.position.y = 0.85; root.add(skirt);
    // 어깨 갑주
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), MAT.steel);
      p.scale.set(1.1, 0.8, 1.0); p.position.set(sx * 0.44, 1.56, 0);
      root.add(p);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 6), MAT.trim);
      spike.position.set(sx * 0.52, 1.74, 0); spike.rotation.z = sx * -0.5; root.add(spike);
    }
    // 머리(투구)
    const head = new THREE.Group();
    head.position.y = 1.86;
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.36, 10), MAT.steel);
    head.add(helm);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.steelDark);
    dome.position.y = 0.18; head.add(dome);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.08), new THREE.MeshBasicMaterial({ color: 0x05070a }));
    visor.position.set(0, -0.02, 0.2); head.add(visor);
    const eyeG = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, 0.03), MAT.eyeOrange);
    eyeG.position.set(-0.07, -0.02, 0.245); head.add(eyeG);
    const eyeG2 = eyeG.clone(); eyeG2.position.x = 0.07; head.add(eyeG2);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.34), MAT.trim);
    crest.position.y = 0.26; head.add(crest);
    root.add(head);
    // 망토
    const capeMat = MAT.cape.clone();
    const capeGeo = new THREE.PlaneGeometry(0.78, 1.15, 6, 8);
    const cape = new THREE.Mesh(capeGeo, capeMat);
    cape.position.set(0, 1.15, -0.28);
    cape.rotation.x = 0.14;
    root.add(cape);
    // 팔 (왼: 방패, 오른: 검)
    const armL = new THREE.Group(); armL.position.set(-0.46, 1.52, 0); root.add(armL);
    const uArmL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.5, 0.17), MAT.steelDark); uArmL.position.y = -0.26; armL.add(uArmL);
    const fArmL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.46, 0.15), MAT.steel); fArmL.position.y = -0.64; armL.add(fArmL);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 14), MAT.steelDark);
    shield.rotation.z = Math.PI / 2; shield.position.set(-0.2, -0.55, 0.12); armL.add(shield);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), MAT.trim); boss.position.set(-0.25, -0.55, 0.12); armL.add(boss);
    const armR = new THREE.Group(); armR.position.set(0.46, 1.52, 0); root.add(armR);
    const uArmR = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.5, 0.17), MAT.steelDark); uArmR.position.y = -0.26; armR.add(uArmR);
    const fArmR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.46, 0.15), MAT.steel); fArmR.position.y = -0.64; armR.add(fArmR);
    // 검 — 그립 기준으로 뻗는다
    const sword = new THREE.Group();
    sword.position.set(0, -0.78, 0.08);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 6), MAT.trim); sword.add(grip);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.09), MAT.trim); guard.position.y = 0.16; sword.add(guard);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xc9d2dc, metalness: 0.95, roughness: 0.22, emissive: 0x000000, emissiveIntensity: 0 });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.55, 0.035), bladeMat); blade.position.y = 0.98; sword.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.26, 4), bladeMat); tip.position.y = 1.87; sword.add(tip);
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false });
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.68, 0.05), edgeMat); edge.position.y = 1.02; sword.add(edge);
    armR.add(sword);
    sword.rotation.x = -0.35;
    armR.rotation.x = -0.25;
    // 클래스별 무기 — 마법사: 룬 지팡이 / 암살자: 쌍단검
    const staff = new THREE.Group();
    staff.position.set(0, -0.78, 0.08);
    const staffRod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.05, 6), MAT.rust); staffRod.position.y = 0.72; staff.add(staffRod);
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
    const staffOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), orbMat); staffOrb.position.y = 1.82; staff.add(staffOrb);
    const staffLight = new THREE.PointLight(0xff7a2a, 1.0, 5, 2); staffLight.position.y = 1.82; staff.add(staffLight);
    staff.visible = false; armR.add(staff);
    const daggers = new THREE.Group();
    daggers.position.set(0, -0.78, 0.08);
    for (const sx of [-0.28, 0.28]) {
      const dgBlade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.78, 0.03), new THREE.MeshStandardMaterial({ color: 0xbfc8e0, metalness: 0.9, roughness: 0.25, emissive: 0x3a2a6a, emissiveIntensity: 0.8 }));
      dgBlade.position.set(sx, 0.5, 0); daggers.add(dgBlade);
      const dgTip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 4), dgBlade.material); dgTip.position.set(sx, 0.97, 0); daggers.add(dgTip);
    }
    daggers.visible = false; armR.add(daggers);
    // 마법사·암살자 후드
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.44, 7), capeMat); hood.position.set(0, 2.05, -0.04); hood.visible = false; root.add(hood);
    // 다리
    function leg(sx) {
      const lg = new THREE.Group(); lg.position.set(sx * 0.17, 0.82, 0);
      const th = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.44, 0.22), MAT.steelDark); th.position.y = -0.22; lg.add(th);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.42, 0.19), MAT.steel); sh.position.y = -0.6; lg.add(sh);
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), MAT.trim); knee.position.set(0, -0.42, 0.09); lg.add(knee);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.32), MAT.steelDark); boot.position.set(0, -0.78, 0.06); lg.add(boot);
      root.add(lg);
      return lg;
    }
    const legL = leg(-1), legR = leg(1);
    // 아URA용 오라 링
    const aura = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.0, 28), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.05; g.add(aura);
    // 보호막 구
    const shieldBubble = new THREE.Mesh(new THREE.SphereGeometry(1.25, 18, 12), new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: false }));
    shieldBubble.position.y = 1.1; g.add(shieldBubble);
    // 그림자
    const blob = new THREE.Mesh(BLOB_GEO_ROT, MAT.blob); blob.position.y = 0.02; blob.scale.setScalar(0.75); g.add(blob);

    return { group: g, root, torso, head, cape, capeMat, armL, armR, sword, blade, bladeMat, edgeMat, legL, legR, aura, shieldBubble, blob, staff, staffOrb, daggers, hood };
  }

  const player = buildKnight();
  actorRoot.add(player.group);
  player.group.visible = false;

  /** 주인공 클래스별 외형 — 잿빛 기사(대검/진홍 망토) · 화염 마법사(지팡이/푸른 로브) · 그림자 암살자(쌍단검/암록 후드) */
  let curHeroClass = 'warrior';
  let classDefs = {};
  let classList = [];
  function applyHeroClass(cls) {
    curHeroClass = cls;
    classList = Rules.classSkills(cls);
    classDefs = Object.fromEntries(classList.map((s) => [s.id, s]));
    player.sword.visible = cls === 'warrior';
    player.staff.visible = cls === 'mage';
    player.daggers.visible = cls === 'rogue';
    player.hood.visible = cls !== 'warrior';
    player.capeMat.color.setHex(cls === 'mage' ? 0x1e2c7a : cls === 'rogue' ? 0x1c3a2c : 0x6d1515);
    player.edgeMat.color.setHex(cls === 'mage' ? 0xff8a2a : cls === 'rogue' ? 0xa070ff : 0xff8a2a);
    player.staffOrb.material.color.setHex(cls === 'mage' ? 0xff8a2a : 0xff8a2a);
  }

  /* ── 적 모델 ────────────────────────────────────────── */
  function bonePair(parent, x, y, z, len, thick, rotZ) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(thick * 0.75, thick, len, 5), MAT.bone);
    m.position.set(x, y, z); m.rotation.z = rotZ || 0; parent.add(m); return m;
  }

  function buildSkeleton(kind) {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body);
    const isChamp = kind === 'skeleton_champion', isArcher = kind === 'skeleton_archer';
    const sc = isChamp ? 1.32 : 1;
    body.scale.setScalar(sc);
    // 골반·척추·늑골
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.22), MAT.bone); pelvis.position.y = 0.92; body.add(pelvis);
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.66, 5), MAT.bone); spine.position.y = 1.32; body.add(spine);
    for (let i = 0; i < 3; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.2 - i * 0.02, 0.035, 5, 12), MAT.bone);
      rib.position.y = 1.18 + i * 0.14; rib.rotation.x = Math.PI / 2; rib.scale.z = 0.75; body.add(rib);
    }
    // 머리
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), MAT.bone);
    skull.position.y = 1.82; skull.scale.set(0.95, 1.08, 0.95); body.add(skull);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.14), MAT.boneDark); jaw.position.set(0, 1.7, 0.06); body.add(jaw);
    const eyeMat = isChamp ? MAT.eyeRed : MAT.eyeBlue;
    for (const sx of [-0.065, 0.065]) {
      const ey = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), eyeMat);
      ey.position.set(sx, 1.84, 0.155); body.add(ey);
    }
    // 어깨·팔
    for (const sx of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), MAT.bone); sh.position.set(sx * 0.27, 1.55, 0); body.add(sh);
    }
    const armL = new THREE.Group(); armL.position.set(-0.28, 1.53, 0); body.add(armL);
    bonePair(armL, 0, -0.2, 0, 0.38, 0.05, 0.06);
    bonePair(armL, 0.02, -0.52, 0.04, 0.36, 0.045, 0.15);
    const armR = new THREE.Group(); armR.position.set(0.28, 1.53, 0); body.add(armR);
    bonePair(armR, 0, -0.2, 0, 0.38, 0.05, -0.1);
    bonePair(armR, 0.0, -0.52, 0.08, 0.36, 0.045, -0.2);
    // 다리
    function bLeg(sx) {
      const lg = new THREE.Group(); lg.position.set(sx * 0.13, 0.86, 0);
      bonePair(lg, 0, -0.22, 0, 0.42, 0.055, 0);
      bonePair(lg, 0, -0.6, 0.02, 0.4, 0.045, 0.04);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.24), MAT.boneDark); foot.position.set(0, -0.82, 0.06); lg.add(foot);
      body.add(lg); return lg;
    }
    const legL = bLeg(-1), legR = bLeg(1);
    let weapon = null, offhand = null;
    if (isChamp) {
      // 흑철 흉갑·뿔 투구·대검·찢긴 망토
      const cuirass = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.4), MAT.boneIron); cuirass.position.y = 1.34; body.add(cuirass);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.42), MAT.trim); trim.position.y = 1.34; body.add(trim);
      const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.26, 8), MAT.boneIron); helm.position.y = 1.92; body.add(helm);
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 6), MAT.boneDark);
        horn.position.set(sx * 0.22, 2.08, 0); horn.rotation.z = sx * -0.75; body.add(horn);
      }
      const capeG = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.95), new THREE.MeshStandardMaterial({ color: 0x2a1010, roughness: 0.95, side: THREE.DoubleSide }));
      capeG.position.set(0, 1.15, -0.26); capeG.rotation.x = 0.16; body.add(capeG);
      const sw = new THREE.Group(); sw.position.set(0, -0.78, 0.1);
      const gd = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.1), MAT.boneIron); gd.position.y = 0.12; sw.add(gd);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 0.04), new THREE.MeshStandardMaterial({ color: 0x5a5f68, metalness: 0.8, roughness: 0.4 }));
      bl.position.y = 1.0; sw.add(bl);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.6, 0.05), MAT.eyeRed); glow.position.y = 1.0; sw.add(glow);
      armR.add(sw); sw.rotation.x = -0.3; armR.rotation.x = -0.2;
      weapon = sw;
    } else if (isArcher) {
      // 활(반원 토러스) + 화살통
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 5, 16, Math.PI * 1.1), MAT.rust);
      bow.position.set(0.05, -0.72, 0.18); bow.rotation.z = Math.PI / 2 - 0.5; bow.rotation.y = Math.PI / 2;
      armL.add(bow);
      const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.52, 6), MAT.rust); quiver.position.set(-0.12, 1.3, -0.24); quiver.rotation.z = 0.35; body.add(quiver);
      armR.rotation.x = -0.9;
      offhand = bow;
    } else {
      // 녹슨 검 + 나무 원형 방패
      const sw = new THREE.Group(); sw.position.set(0, -0.78, 0.08);
      const gd = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.07), MAT.rust); gd.position.y = 0.08; sw.add(gd);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.95, 0.03), MAT.rust); bl.position.y = 0.58; sw.add(bl);
      armR.add(sw); sw.rotation.x = -0.35; armR.rotation.x = -0.3;
      const shd = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12), MAT.rust);
      shd.rotation.z = Math.PI / 2; shd.position.set(-0.12, -0.52, 0.12); armL.add(shd);
      const shd2 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), MAT.boneIron); shd2.position.set(-0.16, -0.52, 0.12); armL.add(shd2);
      weapon = sw;
    }
    const blob = new THREE.Mesh(BLOB_GEO_ROT, MAT.blob); blob.position.y = 0.02; blob.scale.setScalar(0.6 * sc); g.add(blob);
    return { group: g, body, armL, armR, legL, legR, weapon, head: skull, height: 2.0 * sc };
  }

  function buildDemon() {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body);
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), MAT.demonSkin);
    torso.scale.set(1, 1.15, 0.85); torso.position.y = 1.32; body.add(torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.12), MAT.lavaHot); chest.position.set(0, 1.38, 0.33); body.add(chest);
    // 갈비뼈 같은 용암 균열
    for (let i = 0; i < 4; i++) {
      for (const sx of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.045, 0.06), MAT.lava);
        c.position.set(sx * 0.2, 1.5 - i * 0.12, 0.3); c.rotation.z = sx * 0.5; body.add(c);
      }
    }
    const head = new THREE.Group(); head.position.y = 1.92; head.position.z = 0.1; body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), MAT.demonSkin); skull.scale.set(1, 0.95, 1.1); head.add(skull);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.22), MAT.demonDark); jaw.position.set(0, -0.14, 0.12); head.add(jaw);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.48, 6), MAT.demonDark);
      horn.position.set(sx * 0.19, 0.24, 0); horn.rotation.z = sx * -0.65; head.add(horn);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), MAT.eyeOrange); eye.position.set(sx * 0.09, 0.03, 0.23); head.add(eye);
    }
    // 팔 + 발톱
    for (const sx of [-1, 1]) {
      const armG = new THREE.Group(); armG.position.set(sx * 0.46, 1.6, 0); body.add(armG);
      const ua = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.5, 7), MAT.demonSkin); ua.position.y = -0.24; armG.add(ua);
      const fa = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 7), MAT.demonSkin); fa.position.y = -0.68; armG.add(fa);
      for (let k = -1; k <= 1; k++) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.24, 5), MAT.boneDark);
        claw.position.set(k * 0.07, -1.0, 0.04); claw.rotation.x = 0.4; armG.add(claw);
      }
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 5), MAT.demonDark); spike.position.set(sx * 0.06, -0.02, -0.04); spike.rotation.z = sx * 0.5; armG.add(spike);
      if (sx === 1) body.userData.armR = armG;
      else body.userData.armL = armG;
    }
    function dLeg(sx) {
      const lg = new THREE.Group(); lg.position.set(sx * 0.2, 0.86, 0);
      const th = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.44, 7), MAT.demonSkin); th.position.y = -0.22; lg.add(th);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.42, 7), MAT.demonSkin); sh.position.y = -0.62; lg.add(sh);
      const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.28), MAT.demonDark); hoof.position.set(0, -0.84, 0.05); lg.add(hoof);
      body.add(lg); return lg;
    }
    const legL = dLeg(-1), legR = dLeg(1);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.09, 0.9, 5), MAT.demonDark);
    tail.position.set(0, 0.9, -0.42); tail.rotation.x = 1.0; body.add(tail);
    const blob = new THREE.Mesh(BLOB_GEO_ROT, MAT.blob); blob.position.y = 0.02; blob.scale.setScalar(0.72); g.add(blob);
    return { group: g, body, armL: body.userData.armL, armR: body.userData.armR, legL, legR, head, height: 2.2 };
  }

  function buildAzgorath() {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body);
    body.scale.setScalar(2.05);
    // 거대한 몸통
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), MAT.demonSkin);
    torso.scale.set(1.08, 1.05, 0.82); torso.position.y = 1.5; body.add(torso);
    const abs = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.4), MAT.demonDark); abs.position.y = 1.02; body.add(abs);
    // 가슴 용암 심장
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), MAT.lavaHot); core.position.set(0, 1.52, 0.5); body.add(core);
    for (let i = 0; i < 5; i++) {
      for (const sx of [-1, 1]) {
        const crack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.07), MAT.lavaHot);
        crack.position.set(sx * (0.24 + i * 0.03), 1.86 - i * 0.14, 0.42 - i * 0.02); crack.rotation.z = sx * 0.55; body.add(crack);
      }
    }
    // 흉갑 띠(어두운 판금)
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.22, 0.6), MAT.demonDark); pauldron.position.y = 1.95; body.add(pauldron);
    for (const sx of [-1, 1]) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.62, 7), MAT.boneDark);
      sp.position.set(sx * 0.78, 2.22, 0); sp.rotation.z = sx * -0.45; body.add(sp);
      const sp2 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.48, 6), MAT.boneDark);
      sp2.position.set(sx * 0.98, 1.98, 0.05); sp2.rotation.z = sx * -1.0; body.add(sp2);
    }
    // 머리 — 뿔 왕관
    const head = new THREE.Group(); head.position.set(0, 2.34, 0.16); body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), MAT.demonSkin); skull.scale.set(1, 0.9, 1.05); head.add(skull);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.3), MAT.demonDark); muzzle.position.set(0, -0.18, 0.18); head.add(muzzle);
    for (let i = -1; i <= 1; i++) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 5), MAT.bone); fang.position.set(i * 0.1, -0.3, 0.32); head.add(fang);
    }
    for (const sx of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.1), MAT.demonDark); brow.position.set(sx * 0.14, 0.12, 0.3); brow.rotation.z = sx * -0.35; head.add(brow);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), MAT.eyeOrange); eye.position.set(sx * 0.14, 0.02, 0.31); head.add(eye);
      // 큰 뿔 (3단 곡선)
      const hornRoot = new THREE.Group(); hornRoot.position.set(sx * 0.26, 0.18, 0); head.add(hornRoot);
      const h1 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.5, 7), MAT.demonDark); h1.position.set(sx * 0.12, 0.2, 0); h1.rotation.z = sx * -0.55; hornRoot.add(h1);
      const h2 = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.44, 7), MAT.demonDark); h2.position.set(sx * 0.34, 0.5, 0); h2.rotation.z = sx * -0.95; hornRoot.add(h2);
      const h3 = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.36, 6), MAT.demonDark); h3.position.set(sx * 0.58, 0.68, 0); h3.rotation.z = sx * -1.4; hornRoot.add(h3);
    }
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.22, 7), MAT.lava); crown.position.set(0, 0.34, 0); head.add(crown);
    // 팔 + 거대한 화염 도끼
    const armR = new THREE.Group(); armR.position.set(0.86, 1.86, 0); body.add(armR);
    const uaR = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.56, 8), MAT.demonSkin); uaR.position.y = -0.28; armR.add(uaR);
    const faR = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.58, 8), MAT.demonSkin); faR.position.y = -0.78; armR.add(faR);
    const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.26, 8), MAT.demonDark); bracer.position.y = -0.82; armR.add(bracer);
    const axe = new THREE.Group(); axe.position.set(0, -1.06, 0.14); armR.add(axe);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.1, 7), MAT.boneIron); shaft.position.y = 0.55; axe.add(shaft);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x3a2a24, metalness: 0.7, roughness: 0.45, emissive: 0xc23a0a, emissiveIntensity: 1.3 });
    const bladeR = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 4), bladeMat); bladeR.position.set(0.32, 1.25, 0); bladeR.rotation.z = -Math.PI / 2; bladeR.scale.set(0.55, 1, 1); axe.add(bladeR);
    const bladeL = bladeR.clone(); bladeL.position.x = -0.32; bladeL.rotation.z = Math.PI / 2; axe.add(bladeL);
    const axeGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8), MAT.lavaHot); axeGlow.position.y = 1.62; axe.add(axeGlow);
    axe.rotation.x = -0.2; armR.rotation.x = -0.25;
    const armL = new THREE.Group(); armL.position.set(-0.86, 1.86, 0); body.add(armL);
    const uaL = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.56, 8), MAT.demonSkin); uaL.position.y = -0.28; armL.add(uaL);
    const faL = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.58, 8), MAT.demonSkin); faL.position.y = -0.78; armL.add(faL);
    for (let k = -1; k <= 1; k++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.32, 5), MAT.boneDark); claw.position.set(k * 0.08, -1.14, 0.05); claw.rotation.x = 0.35; armL.add(claw);
    }
    // 다리
    function aLeg(sx) {
      const lg = new THREE.Group(); lg.position.set(sx * 0.34, 0.98, 0);
      const th = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.5, 8), MAT.demonSkin); th.position.y = -0.24; lg.add(th);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.46, 8), MAT.demonSkin); sh.position.y = -0.68; lg.add(sh);
      const knee = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 6), MAT.demonDark); knee.position.set(0, -0.46, 0.2); knee.rotation.x = 1.1; lg.add(knee);
      const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.46), MAT.demonDark); hoof.position.set(0, -0.92, 0.08); lg.add(hoof);
      body.add(lg); return lg;
    }
    const legL = aLeg(-1), legR = aLeg(1);
    // 허리 천 + 사슬
    const loin = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.9), new THREE.MeshStandardMaterial({ color: 0x231010, roughness: 0.95, side: THREE.DoubleSide }));
    loin.position.set(0, 0.72, 0.42); body.add(loin);
    // 광폭화 오라
    const aura = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.5, 32), new THREE.MeshBasicMaterial({ color: 0xff2a08, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.05; g.add(aura);
    const blob = new THREE.Mesh(BLOB_GEO_ROT, MAT.blob); blob.position.y = 0.02; blob.scale.setScalar(1.9); g.add(blob);
    return { group: g, body, armL, armR, axe, legL, legR, head, core, aura, height: 4.6 };
  }

  /* ── 레이드 파티 AI 아군 — 리아(원거리·약점 간파) · 코르반(전위 탱커) ── */
  function buildLia() {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body);
    const cloakMat = new THREE.MeshStandardMaterial({ color: 0x2a3766, roughness: 0.88, metalness: 0.05, side: THREE.DoubleSide });
    const cloakMat2 = new THREE.MeshStandardMaterial({ color: 0x18203c, roughness: 0.92, metalness: 0.04 });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 0.72, 8), cloakMat); torso.position.y = 1.2; body.add(torso);
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.72, 8), cloakMat2); skirt.position.y = 0.62; body.add(skirt);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.44, 7), cloakMat); hood.position.y = 1.82; body.add(hood);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 7), new THREE.MeshStandardMaterial({ color: 0xd8bfa4, roughness: 0.8 })); face.position.set(0, 1.68, 0.08); body.add(face);
    for (const sx of [-0.045, 0.045]) { const ey = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), MAT.eyeBlue); ey.position.set(sx, 1.7, 0.19); body.add(ey); }
    const armL = new THREE.Group(); armL.position.set(-0.28, 1.5, 0); body.add(armL);
    const armR = new THREE.Group(); armR.position.set(0.28, 1.5, 0); body.add(armR);
    for (const [arm] of [[armL], [armR]]) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.12), cloakMat2); a.position.y = -0.24; arm.add(a);
      const dagger = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.02), new THREE.MeshStandardMaterial({ color: 0x9fc8ff, emissive: 0x3a7fff, emissiveIntensity: 1.8, metalness: 0.8, roughness: 0.3 }));
      dagger.position.set(0, -0.62, 0.08); arm.add(dagger);
    }
    armR.rotation.x = -0.5;
    const bandolier = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.32), MAT.trim); bandolier.position.y = 1.3; bandolier.rotation.z = 0.6; body.add(bandolier);
    function lLeg(sx) {
      const lg = new THREE.Group(); lg.position.set(sx * 0.12, 0.56, 0);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.15), cloakMat2); b.position.y = -0.2; lg.add(b);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.24), MAT.steelDark); boot.position.set(0, -0.46, 0.04); lg.add(boot);
      body.add(lg); return lg;
    }
    const legL = lLeg(-1), legR = lLeg(1);
    const blob = new THREE.Mesh(BLOB_GEO_ROT, MAT.blob); blob.position.y = 0.02; blob.scale.setScalar(0.55); g.add(blob);
    return { group: g, body, armL, armR, legL, legR, head: hood, height: 2.05 };
  }

  function buildKorban() {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body);
    const goldSteel = new THREE.MeshStandardMaterial({ color: 0x8a7a52, metalness: 0.85, roughness: 0.38 });
    const silverSteel = new THREE.MeshStandardMaterial({ color: 0x9aa3ae, metalness: 0.85, roughness: 0.32 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.6, 0.46), goldSteel); torso.position.y = 1.3; body.add(torso);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.52), silverSteel); plate.position.y = 1.42; body.add(plate);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.5), MAT.trim); belt.position.y = 1.0; body.add(belt);
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), goldSteel); p.scale.set(1.15, 0.82, 1); p.position.set(sx * 0.5, 1.6, 0); body.add(p);
    }
    const head = new THREE.Group(); head.position.y = 1.9; body.add(head);
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 0.38, 10), silverSteel); head.add(helm);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), goldSteel); dome.position.y = 0.18; head.add(dome);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.075, 0.06), new THREE.MeshBasicMaterial({ color: 0x05070a })); visor.position.set(0, -0.02, 0.22); head.add(visor);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.36, 6), MAT.cape); plume.position.y = 0.36; head.add(plume);
    const armL = new THREE.Group(); armL.position.set(-0.52, 1.54, 0); body.add(armL);
    const uL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.54, 0.2), goldSteel); uL.position.y = -0.26; armL.add(uL);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.8), silverSteel); shield.position.set(-0.24, -0.36, 0.16); armL.add(shield);
    const shieldTrim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.22, 0.16), MAT.trim); shieldTrim.position.set(-0.25, -0.36, 0.16); armL.add(shieldTrim);
    const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.18, 12), MAT.trim); emblem.rotation.y = -Math.PI / 2; emblem.position.set(-0.33, -0.3, 0.16); armL.add(emblem);
    const armR = new THREE.Group(); armR.position.set(0.52, 1.54, 0); body.add(armR);
    const uR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.54, 0.2), goldSteel); uR.position.y = -0.26; armR.add(uR);
    const hammer = new THREE.Group(); hammer.position.set(0, -0.66, 0.08); armR.add(hammer);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 7), MAT.rust); handle.position.y = 0.3; hammer.add(handle);
    const hHead = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.3, 0.32), silverSteel); hHead.position.y = 0.95; hammer.add(hHead);
    const hGlow = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.36), MAT.trim); hGlow.position.y = 0.95; hammer.add(hGlow);
    hammer.rotation.x = -0.3; armR.rotation.x = -0.2;
    function kLeg(sx) {
      const lg = new THREE.Group(); lg.position.set(sx * 0.19, 0.84, 0);
      const th = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.24), goldSteel); th.position.y = -0.22; lg.add(th);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.42, 0.21), silverSteel); sh.position.y = -0.6; lg.add(sh);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.34), goldSteel); boot.position.set(0, -0.8, 0.05); lg.add(boot);
      body.add(lg); return lg;
    }
    const legL = kLeg(-1), legR = kLeg(1);
    const blob = new THREE.Mesh(BLOB_GEO_ROT, MAT.blob); blob.position.y = 0.02; blob.scale.setScalar(0.78); g.add(blob);
    return { group: g, body, armL, armR, legL, legR, head, height: 2.15 };
  }

  /* ── 거점 마을 주민·경비병 NPC ─────────────────────────── */
  function buildVillagerNpc(kind) {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body);
    const isGuard = kind === 'guard';
    const clothM = new THREE.MeshStandardMaterial({ color: isGuard ? 0x3a4254 : (vr() < 0.5 ? 0x5a4636 : 0x3e4a3a), roughness: 0.95 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc9a98a, roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x241d18, roughness: 1 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.18), clothM); torso.position.y = 0.54; body.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 9, 7), skin); head.position.y = 0.83; body.add(head);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.2, 7), dark); hood.position.y = 0.9; body.add(hood);
    const armL = new THREE.Group(); armL.position.set(-0.17, 0.68, 0); body.add(armL);
    const armR = new THREE.Group(); armR.position.set(0.17, 0.68, 0); body.add(armR);
    for (const arm of [armL, armR]) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.07), clothM); a.position.y = -0.16; arm.add(a); }
    if (isGuard) {
      const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.2, 8), MAT.steel); helm.position.y = 0.9; body.add(helm);
      const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.7, 5), MAT.rust); spear.position.set(0.25, 0.85, 0.06); body.add(spear);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 5), MAT.steel); tip.position.set(0.25, 1.76, 0.06); body.add(tip);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10), MAT.steelDark); sh.rotation.z = Math.PI / 2; sh.position.set(-0.2, 0.55, 0.1); body.add(sh);
    } else if (vr() < 0.5) {
      const bag = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 6), new THREE.MeshStandardMaterial({ color: 0x8b7a5c, roughness: 1 })); bag.position.set(0.22, 0.48, 0.04); body.add(bag);
    }
    const legL = new THREE.Group(); legL.position.set(-0.075, 0.36, 0); body.add(legL);
    const legR = new THREE.Group(); legR.position.set(0.075, 0.36, 0); body.add(legR);
    for (const lg of [legL, legR]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.36, 0.085), dark); b.position.y = -0.18; lg.add(b); }
    const blob = new THREE.Mesh(BLOB_GEO_ROT, MAT.blob); blob.position.y = 0.02; blob.scale.setScalar(0.42); g.add(blob);
    return { group: g, body, armL, armR, legL, legR };
  }

  /* ── 런타임 상태 ─────────────────────────────────────── */
  let active = false, raf = 0, lastT = 0, time = 0, frames = 0, renders = 0;
  let lastState = null;
  let currentRunId = null, currentFloor = 0, frozen = true, died = false;
  let rt = null, stats = null, statsKey = '';
  let playerObj = { x: 0, z: 8, vx: 0, vz: 0, faceX: 0, faceZ: -1, walk: 0, invuln: 0, anim: { atk: 0, whirl: 0, smash: 0, dash: 0, roar: 0, hurt: 0 } };
  let dash = null;
  // POE2식 긴급 구르기 회피 — 무적 프레임 + 쿨다운
  let roll = null;
  let dodgeReadyAt = 0;
  const DODGE_CD = 1.5, DODGE_DIST = 5.2, DODGE_DUR = 0.3;
  function dodge() {
    if (!rt || frozen || died) return false;
    if (time < dodgeReadyAt) return false;
    const inp = inputVec();
    let dx, dz;
    if (inp.mag > 0.15) { dx = inp.x / inp.mag; dz = inp.z / inp.mag; }
    else { const f = faceDir(); dx = f.x; dz = f.z; }
    roll = { t: 0, dx, dz };
    playerObj.invuln = Math.max(playerObj.invuln || 0, time + 0.44);
    dodgeReadyAt = time + DODGE_CD;
    setFacing(dx, dz);
    clickTarget = null; moveTarget = null;
    spawnRing(playerObj.x, playerObj.z, 1.0, 0xd8d0c0, 0.28);
    burst(playerObj.x, 0.4, playerObj.z, 8, 0xb8b0a0, { size: 0.22, speed: 3, ttl: 0.35, grav: 0.4 });
    onSfx('charge');
    return true;
  }
  const tickQueue = []; // [{ at, fn }]
  const enemies = [];
  let enemySeq = 0;
  const allies = []; // 레이드 파티 AI — 리아 · 코르반
  const allyShots = []; // 리아의 은신 단검 투척체
  const projectiles = [];
  const telegraphs = [];
  const particles = []; // { mesh, vx,vy,vz, t, ttl, spin }
  const floats = []; // DOM floating numbers { el, pos, t, ttl, init }
  const dropObjs = new Map(); // dropId -> { group, beam, labelEl, x, z, t, grade, itemId }
  const pendingKillPos = new Map(); // killId -> { x, z }
  let boss = null; // enemy ref
  let lastHitTarget = null, lastHitT = -99;
  let camTarget = new THREE.Vector3(0, 0, 8);
  let camPos = new THREE.Vector3(0, 15.5, 20);
  let shake = 0;
  let hudTimer = 0;
  let victoryFxDone = false;

  /* ── 입력 ───────────────────────────────────────────── */
  const keys = new Set();
  let joy = { x: 0, z: 0 };
  let moveTarget = null; // {x,z}
  let clickTarget = null; // enemy ref
  let attackHeld = false;
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function inputVec() {
    let x = 0, z = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    x += joy.x; z += joy.z;
    const n = Math.hypot(x, z);
    if (n > 1) { x /= n; z /= n; }
    return { x, z, mag: Math.min(1, n) };
  }

  function onKeyDown(e) {
    if (!active) return;
    const code = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyF', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ', 'KeyE'].includes(code)) {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(code);
    if (frozen) return;
    // POE2식 — Space: 긴급 구르기 회피(무적 프레임) · F/좌클릭: 기본 공격
    if (code === 'Space') { dodge(); }
    else if (code === 'Digit1') cast(classList[0] ? classList[0].id : 'whirlwind');
    else if (code === 'Digit2') cast(classList[1] ? classList[1].id : 'smash');
    else if (code === 'Digit3') cast(classList[2] ? classList[2].id : 'charge');
    else if (code === 'Digit4') cast(classList[3] ? classList[3].id : 'roar');
    else if (code === 'KeyQ') cast('potion_hp');
    else if (code === 'KeyE') { if (cfg.isVillage) api.interactNearest(); else cast('potion_mp'); }
    else if (code === 'KeyF') { if (cfg.isVillage) api.interactNearest(); else if (!e.repeat) { attackHeld = true; cast('attack'); } }
    else if (code === 'KeyB' || code === 'KeyI') onToggleInventory();
  }
  function onKeyUp(e) {
    keys.delete(e.code);
    if (e.code === 'KeyF') attackHeld = false;
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function syncCameraAspect() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth || 1), h = Math.max(1, canvas.clientHeight || 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (composer) { try { composer.setSize(w, h); } catch (e) { basicFallback = true; composer = null; renderer.setSize(w, h, false); } }
    syncCameraAspect();
  }

  // 캔버스 클릭 — 땅이면 이동, 적이면 추적·공격
  canvas.addEventListener('pointerdown', (e) => {
    if (!active || frozen) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // 적 판정
    let picked = null, best = Infinity;
    for (const en of enemies) {
      if (!en.alive) continue;
      const p = new THREE.Vector3(en.x, en.height * 0.5, en.z).project(camera);
      const sx = (p.x * 0.5 + 0.5) * rect.width + rect.left, sy = (-p.y * 0.5 + 0.5) * rect.height + rect.top;
      const d = Math.hypot(sx - e.clientX, sy - e.clientY);
      const grab = Math.max(34, 520 / Math.max(1, camera.position.distanceTo(new THREE.Vector3(en.x, 1, en.z)))) * (en.def.boss ? 1.8 : en.def.elite ? 1.3 : 1);
      if (d < grab && d < best) { best = d; picked = en; }
    }
    if (picked) { clickTarget = picked; moveTarget = null; return; }
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      clickTarget = null;
      moveTarget = { x: clamp(hit.x, -cfg.bounds.x + 0.6, cfg.bounds.x - 0.6), z: clamp(hit.z, -cfg.bounds.z + 0.6, cfg.bounds.z - 0.6) };
    }
  });

  window.addEventListener('resize', () => { if (active) resize(); });
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  });

  /* ── 유틸: 충돌·투영·파티클·숫자 ─────────────────────── */
  function clampToArena(pos, radius) {
    pos.x = clamp(pos.x, -cfg.bounds.x + radius + 0.3, cfg.bounds.x - radius - 0.3);
    pos.z = clamp(pos.z, -cfg.bounds.z + radius + 0.3, cfg.bounds.z - radius - 0.3);
    for (const ob of obstacles) {
      const dx = pos.x - ob.x, dz = pos.z - ob.z;
      const d = Math.hypot(dx, dz), min = ob.r + radius;
      if (d < min && d > 0.0001) { pos.x = ob.x + (dx / d) * min; pos.z = ob.z + (dz / d) * min; }
    }
  }
  function projectToScreen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z > -1 && v.z < 1 };
  }
  function clearNode(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }

  function floatText(x, y, z, text, cls = '') {
    if (!fxEl) return;
    const el = document.createElement('div');
    el.className = 'dg-float ' + cls;
    el.textContent = text;
    fxEl.appendChild(el);
    floats.push({ el, pos: new THREE.Vector3(x + vrange(-0.35, 0.35), y, z + vrange(-0.2, 0.2)), t: 0, ttl: cls.includes('crit') ? 1.15 : 0.85 });
    if (floats.length > 60) { const f = floats.shift(); clearNode(f.el); }
  }

  const particlePool = [];
  function spawnParticle(x, y, z, color, size = 0.2, speed = 4, ttl = 0.5, opts2 = {}) {
    let p = null;
    if (particlePool.length) p = particlePool.pop();
    if (!p) {
      const mat = new THREE.SpriteMaterial({ map: opts2.tex || TEX.glowWarm, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      p = new THREE.Sprite(mat);
      fxRoot.add(p);
    }
    p.visible = true;
    p.material.map = opts2.tex || TEX.glowWarm;
    p.material.color.setHex(color);
    p.material.opacity = 1;
    p.position.set(x, y, z);
    p.scale.setScalar(size);
    const a = opts2.angle != null ? opts2.angle : vr() * Math.PI * 2;
    const el = opts2.elev != null ? opts2.elev : vrange(0.2, 1);
    const sp = speed * vrange(0.4, 1.1);
    particles.push({ mesh: p, vx: Math.cos(a) * sp, vy: el * sp * (opts2.up != null ? opts2.up : 0.8), vz: Math.sin(a) * sp, t: 0, ttl, size, grav: opts2.grav != null ? opts2.grav : 6 });
  }
  function burst(x, y, z, n, color, { size = 0.26, speed = 5, ttl = 0.45, tex, grav = 6 } = {}) {
    const count = reduced ? Math.ceil(n * 0.5) : n;
    for (let i = 0; i < count; i++) spawnParticle(x, y, z, color, size * vrange(0.7, 1.3), speed, ttl * vrange(0.7, 1.2), { tex, grav });
  }
  function fireBurst(x, z, scale = 1) {
    burst(x, 0.7, z, 22, 0xff8a2a, { size: 0.42 * scale, speed: 4.6 * scale, ttl: 0.7, tex: TEX.flame, grav: 2 });
    burst(x, 0.4, z, 12, 0xffd27a, { size: 0.2 * scale, speed: 6 * scale, ttl: 0.45, tex: TEX.glowWarm, grav: 4 });
    spawnRing(x, z, 1.8 * scale, 0xff7a2a, 0.4);
  }

  // 바닥 링 이펙트
  const ringPool = [];
  function spawnRing(x, z, radius, color, ttl = 0.4, y = 0.06, thickness = 1) {
    let r = ringPool.pop();
    if (!r) {
      const mat = new THREE.MeshBasicMaterial({ map: TEX.ring, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      r = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      r.rotation.x = -Math.PI / 2;
      fxRoot.add(r);
    }
    r.visible = true;
    r.material.color.setHex(color);
    r.material.opacity = 0.95;
    r.position.set(x, y, z);
    r.scale.setScalar(radius);
    particles.push({ ring: true, mesh: r, t: 0, ttl, from: radius * 0.45, to: radius * 1.25, thick: thickness });
  }

  /* ── 파티클/링 업데이트 ─────────────────────────────── */
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt;
      const k = p.t / p.ttl;
      if (k >= 1) {
        p.mesh.visible = false;
        if (p.ring) ringPool.push(p.mesh); else particlePool.push(p.mesh);
        particles.splice(i, 1);
        continue;
      }
      if (p.ring) {
        const s = lerp(p.from, p.to, k);
        p.mesh.scale.setScalar(s);
        p.mesh.material.opacity = (1 - k) * 0.9;
      } else {
        p.vy -= p.grav * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        if (p.mesh.position.y < 0.05) { p.mesh.position.y = 0.05; p.vy *= -0.3; }
        p.mesh.material.opacity = Math.max(0, 1 - k * 1.15);
        p.mesh.scale.setScalar(p.size * (0.7 + 0.5 * (1 - k)));
      }
    }
  }

  /* ── 레이드 파티 AI — 리아(원거리·지원) · 코르반(전위 탱커) ─────── */
  function spawnAllies(state) {
    const party = Rules.raidPartyStats(state);
    const mk = (id, builder, st, extraSpec) => {
      const model = builder();
      const def = Rules.ALLY_DEFS[id] || null;
      const spec = extraSpec || { id, kind: id === 'lia' ? 'bolt' : 'hammer', color: def ? def.color : 0xffffff };
      if (extraSpec) tintAllyModel(model, id, spec.color);
      const a = {
        id, def: def || { id, name: spec.name, keepDist: spec.keepDist, range: spec.range, atkCd: spec.atkCd, mult: spec.mult, moveSpeed: spec.moveSpeed },
        name: extraSpec ? spec.name : def.name, spec, model, height: model.height, stats: st, hp: st.maxHp, maxHp: st.maxHp,
        x: playerObj.x + (id === 'lia' ? -1.9 : id === 'korban' ? 1.9 : (vr() < 0.5 ? -1.4 : 1.4)), z: playerObj.z + 0.7, alive: true, downT: 0,
        cd: 0.7 + vr() * 0.5, walk: vr() * 5, flash: 0, block: 0, healCd: 2 + vr() * 2, callCd: 6, ai: 'follow',
      };
      model.group.position.set(a.x, 0, a.z);
      actorRoot.add(model.group);
      allies.push(a);
    };
    mk('lia', buildLia, party.lia);
    mk('korban', buildKorban, party.korban);
    if (state) {
      for (const ex of Rules.activeExtraAllies(state)) {
        const st = { maxHp: ex.maxHp, atk: ex.atk, def: ex.def };
        const b = ex.kind === 'spear' ? buildKorban : buildLia;
        mk(ex.id, b, st, ex);
      }
    }
  }

  /** 용병·스토리 동료 모델 구분 — 색을 바꿔 개성을 준다. */
  function tintAllyModel(model, id, color) {
    const c = new THREE.Color(color);
    model.group.traverse((o) => {
      if (!o.isMesh || !o.material || !o.material.color) return;
      if (o.material === MAT.blob) return;
      if (o.material.color.getHex() === 0x2a3766 || o.material.color.getHex() === 0x18203c || o.material.color.getHex() === 0x8a7a52) {
        const m = o.material.clone();
        m.color.lerp(c, 0.55);
        m.emissive = new THREE.Color(color); m.emissiveIntensity = 0.18;
        o.material = m;
      }
    });
    if (id === 'kaela' || id === 'kael') {
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.9, 6), MAT.rust); staff.position.set(0.3, 1.1, 0.05); model.body.add(staff);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff8a2a })); orb.position.set(0.3, 2.08, 0.05); model.body.add(orb);
      const l = new THREE.PointLight(0xff7a2a, 1.2, 5, 2); l.position.set(0.3, 2.05, 0.05); model.body.add(l);
    } else if (id === 'sera' || id === 'elise') {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 5, 20), new THREE.MeshBasicMaterial({ color: 0xfff0a0 })); halo.position.y = 2.12; halo.rotation.x = Math.PI / 2; model.body.add(halo);
    } else if (id === 'raven') {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.03, 5, 16, Math.PI * 1.15), MAT.rust); bow.position.set(0.05, -0.65, 0.2); bow.rotation.y = Math.PI / 2; model.armL.add(bow);
    } else if (id === 'valen' || id === 'garrick') {
      const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 6), MAT.rust); spear.position.set(0.3, 1.25, 0.06); model.body.add(spear);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 5), MAT.steel); tip.position.set(0.3, 2.55, 0.06); model.body.add(tip);
    }
  }

  const allyById = (id) => allies.find((a) => a.id === id) || null;

  function damageAlly(ally, raw) {
    if (!ally || !ally.alive || frozen) return;
    let dmg = Math.max(1, raw - ally.stats.def * 0.45);
    if (ally.block > 0) dmg = Math.max(1, Math.round(dmg * 0.4)); // 코르반 방패 막기 — 피해 60% 경감
    dmg = Math.round(dmg);
    ally.hp = Math.max(0, ally.hp - dmg);
    ally.flash = 0.15;
    floatText(ally.x, ally.height * 0.95, ally.z, (ally.block > 0 ? '막음 -' : '-') + dmg, 'ally-hurt');
    if (ally.hp <= 0) {
      ally.alive = false; ally.downT = 8; ally.ai = 'down';
      floatText(ally.x, ally.height + 0.3, ally.z, ally.name + ' 쓰러짐', 'warn');
      burst(ally.x, 1.0, ally.z, 12, 0xff6a4a, { size: 0.24, speed: 3, ttl: 0.5 });
    }
  }

  /** 가장 위협적인 적 — 보스 > 정예 > 남은 체력이 많은 적. */
  function pickThreat(x, z) {
    let best = null, score = -Infinity;
    for (const en of enemies) {
      if (!en.alive) continue;
      const d = Math.hypot(en.x - x, en.z - z);
      const s = (en.def.boss ? 100 : en.def.elite ? 30 : 0) + en.hp * 0.1 - d * 0.6;
      if (s > score) { score = s; best = en; }
    }
    return best;
  }

  /** 알림 대사 — 화면에 잠깐 띄우는 파티 콜아웃(순수 연출). */
  function callout(who, text, cls = '') {
    if (!fxEl) return;
    const el = document.createElement('div');
    el.className = 'dg-callout ' + cls;
    el.textContent = (who ? who + ': ' : '') + text;
    fxEl.appendChild(el);
    floats.push({ el, pos: new THREE.Vector3(playerObj.x, 2.9, playerObj.z), t: 0, ttl: 1.7, callout: true });
  }

  function updateAllies(dt) {
    for (const a of allies) {
      const model = a.model;
      if (!a.alive) {
        a.downT -= dt;
        model.group.rotation.x = lerp(model.group.rotation.x, -Math.PI * 0.45, Math.min(1, dt * 6));
        if (a.downT <= 0 && !frozen) {
          a.alive = true; a.hp = Math.round(a.maxHp * 0.5); a.ai = 'follow';
          a.x = clamp(playerObj.x + vrange(-1.5, 1.5), -cfg.bounds.x + 1, cfg.bounds.x - 1);
          a.z = clamp(playerObj.z + 1.2, -cfg.bounds.z + 1, cfg.bounds.z - 1);
          model.group.rotation.x = 0;
          spawnRing(a.x, a.z, 1.2, 0x9fd8ff, 0.4);
          floatText(a.x, a.height + 0.2, a.z, a.name + ' 복귀', 'buff');
        }
        continue;
      }
      if (a.flash > 0) a.flash -= dt;
      if (a.block > 0) a.block -= dt;
      if (a.healCd > 0) a.healCd -= dt;
      if (a.callCd > 0) a.callCd -= dt;
      const def = a.def;
      let mx = 0, mz = 0, moving = false, target = null;

      /* ── 코르반: 전위 탱커 — 위협적인 적에게 전진·도발, 예고 장판 회피/방패 막기 ── */
      if (a.id === 'korban') {
        // 예고 장판 안에 있으면 탈출 기동, 시간이 촉박하면 방패 막기
        let insideTg = null;
        for (const tg of telegraphs) {
          if (tg.kind === 'circle' && tg.t < tg.dur) {
            const d = Math.hypot(a.x - tg.x, a.z - tg.z);
            if (d < tg.radius + 0.55) { insideTg = tg; break; }
          }
        }
        if (insideTg) {
          const remain = insideTg.dur - insideTg.t;
          const dx = a.x - insideTg.x, dz = a.z - insideTg.z, d = Math.hypot(dx, dz) || 0.01;
          if (remain > 0.38) {
            a.ai = 'dodge';
            mx = dx / d; mz = dz / d; moving = true; // 장판 밖으로 회피 스텝
          } else {
            a.ai = 'block';
            if (a.block < 0.2) a.block = 0.5;
            model.armL.rotation.x = lerp(model.armL.rotation.x, -1.25, Math.min(1, dt * 16));
          }
        } else if (a.ai === 'dodge' || a.ai === 'block') a.ai = 'chase';
        if (!moving) {
          target = pickThreat(a.x, a.z);
          if (target) {
            const dx = target.x - a.x, dz = target.z - a.z;
            const dist = Math.hypot(dx, dz) || 0.001;
            model.group.rotation.y = Math.atan2(dx, dz);
            const reach = def.keepDist + target.radius;
            if (dist > reach) { mx = dx / dist; mz = dz / dist; moving = true; if (a.ai !== 'block') a.ai = 'chase'; }
            a.cd -= dt;
            if (dist <= def.range + target.radius + 0.5 && a.cd <= 0) {
              a.cd = def.atkCd;
              model.armR.rotation.x = -1.8;
              tickQueue.push({ at: time + 0.18, fn: () => { model.armR.rotation.x = -0.2; } });
              spawnRing(target.x, target.z, 1.15, 0xffd24a, 0.3);
              burst(target.x, 1.2, target.z, 8, 0xffd24a, { size: 0.22, speed: 3, ttl: 0.35 });
              damageEnemy(target, def.mult, { source: 'korban', atkOverride: a.stats.atk });
              // 도발 — 주변 적의 어그로를 코르반으로
              for (const en of enemies) {
                if (en.alive && !en.def.boss && Math.hypot(en.x - a.x, en.z - a.z) < 6 && vr() < 0.55) en.targetId = 'korban';
              }
              if (target.def.boss && a.callCd <= 0) { a.callCd = 10; callout('코르반', '내가 붙잡는다 — 때려!', 'tank'); }
            }
          } else {
            const ox = 1.9, oz = 0.9;
            const dx = (playerObj.x + ox) - a.x, dz = (playerObj.z + oz) - a.z, dist = Math.hypot(dx, dz);
            if (dist > 1.6) { mx = dx / dist; mz = dz / dist; moving = true; model.group.rotation.y = Math.atan2(dx, dz); }
          }
        }
      } else if (a.id === 'lia') {
        /* ── 리아: 원거리 딜러·지원 — 안전 거리 유지, 긴급 치유, 약점 간파 ── */
        target = pickThreat(a.x, a.z);
        // 아셀 HP 35% 이하 → 긴급 치유/보호막 지원
        const hpFrac = rt ? rt.hp / Math.max(1, rt.maxHp) : 1;
        if (rt && hpFrac <= 0.35 && a.healCd <= 0) {
          a.healCd = 14;
          const heal = Math.round(rt.maxHp * 0.22);
          rt.hp = Math.min(rt.maxHp, rt.hp + heal);
          rt.shield = Math.max(rt.shield || 0, 35); rt.shieldUntil = Math.max(rt.shieldUntil || 0, time + 4);
          a.ai = 'support';
          spawnRing(playerObj.x, playerObj.z, 1.6, 0x7fd8ff, 0.45);
          burst(playerObj.x, 1.3, playerObj.z, 14, 0x7fd8ff, { size: 0.24, speed: 2.5, ttl: 0.6, grav: -2 });
          floatText(playerObj.x, 2.6, playerObj.z, '+' + heal + ' 치유', 'heal');
          callout('리아', '버텨요! 치유와 보호막!', 'heal');
          onSfx('potion');
        }
        if (target) {
          const dx = target.x - a.x, dz = target.z - a.z;
          const dist = Math.hypot(dx, dz) || 0.001;
          model.group.rotation.y = Math.atan2(dx, dz);
          const ideal = def.keepDist + (target.def.boss ? 2.4 : 0);
          if (dist < ideal - 1.2) { mx = -dx / dist; mz = -dz / dist; moving = true; a.ai = 'backstep'; }
          else if (dist > ideal + 1.8) { mx = dx / dist; mz = dz / dist; moving = true; if (a.ai !== 'support') a.ai = 'kite'; }
          if (!moving && a.ai !== 'support' && a.ai !== 'heal') a.ai = 'fire';
          a.cd -= dt;
          if (a.cd <= 0 && dist <= def.range + 2) {
            a.cd = def.atkCd;
            model.armR.rotation.x = -1.7;
            tickQueue.push({ at: time + 0.16, fn: () => { model.armR.rotation.x = -0.5; } });
            const mat = new THREE.MeshBasicMaterial({ color: 0x8fc4ff });
            const m = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.62, 5), mat);
            m.rotation.x = Math.PI / 2;
            fxRoot.add(m);
            allyShots.push({ mesh: m, x: a.x, z: a.z, target, dmgMult: def.mult, speed: 17, ttl: 1.8, owner: 'lia' });
            burst(a.x + (dx / dist) * 0.6, 1.35, a.z + (dz / dist) * 0.6, 3, 0x8fc4ff, { size: 0.16, speed: 1.5, ttl: 0.25 });
            if (a.callCd <= 0) { a.callCd = 9; callout('리아', '약점 간파 — 저기를 노려!', 'insight'); }
          }
        } else {
          const ox = -1.9, oz = 0.9;
          const dx = (playerObj.x + ox) - a.x, dz = (playerObj.z + oz) - a.z, dist = Math.hypot(dx, dz);
          if (dist > 1.6) { mx = dx / dist; mz = dz / dist; moving = true; model.group.rotation.y = Math.atan2(dx, dz); }
          a.ai = 'follow';
        }
      } else {
        /* ── 용병·스토리 동료 — 역할별 AI: 광역 화염 · 치유/보호막 · 관통창 · 명사수 ── */
        const spec = a.spec || { kind: 'bolt' };
        target = pickThreat(a.x, a.z);
        // 치유형(세라·엘리스) — 가장 위험한 파티원(플레이어 포함) 회복 + 보호막
        if (spec.healCd && a.healCd <= 0) {
          const members = [{ id: 'player', hp: rt ? rt.hp : 0, maxHp: rt ? rt.maxHp : 1, isPlayer: true }];
          for (const al of allies) if (al.alive) members.push({ id: al.id, hp: al.hp, maxHp: al.maxHp, ally: al });
          let low = null, frac = 0.72;
          for (const mm of members) { const f = mm.hp / Math.max(1, mm.maxHp); if (f < frac) { frac = f; low = mm; } }
          if (low && low.isPlayer && rt) {
            a.healCd = spec.healCd;
            const heal = Math.round(low.maxHp * 0.25);
            rt.hp = Math.min(rt.maxHp, rt.hp + heal); rt.shield = Math.max(rt.shield || 0, 28); rt.shieldUntil = Math.max(rt.shieldUntil || 0, time + 3.5);
            burst(playerObj.x, 1.3, playerObj.z, 12, 0xfff0a0, { size: 0.26, speed: 2.4, ttl: 0.6, grav: -2 });
            floatText(playerObj.x, 2.6, playerObj.z, '+' + heal + ' 치유', 'heal');
            spawnRing(playerObj.x, playerObj.z, 1.5, 0xfff0a0, 0.42);
            callout(a.name, '재의 축복 — 버텨요!', 'heal');
            a.ai = 'support';
          } else if (low && low.ally) {
            a.healCd = spec.healCd;
            const heal = Math.round(low.maxHp * 0.25);
            low.ally.hp = Math.min(low.ally.maxHp, low.ally.hp + heal); low.ally.block = 0.5;
            floatText(low.ally.x, low.ally.height + 0.2, low.ally.z, '+' + heal, 'heal');
            spawnRing(low.ally.x, low.ally.z, 1.3, 0xfff0a0, 0.42);
            a.ai = 'support';
          }
        }
        if (target) {
          const dx = target.x - a.x, dz = target.z - a.z, dist = Math.hypot(dx, dz) || 0.001;
          model.group.rotation.y = Math.atan2(dx, dz);
          const ideal = (spec.keepDist || a.def.keepDist || 5) + (target.def.boss ? 1.8 : 0);
          if (dist < ideal - 1.2) { mx = -dx / dist; mz = -dz / dist; moving = true; a.ai = 'backstep'; }
          else if (dist > ideal + 1.6) { mx = dx / dist; mz = dz / dist; moving = true; a.ai = 'kite'; }
          a.cd -= dt;
          if (a.cd <= 0 && dist <= (spec.range || 6) + 1.5) {
            a.cd = spec.atkCd || 1.6;
            model.armR.rotation.x = -1.6;
            tickQueue.push({ at: time + 0.16, fn: () => { model.armR.rotation.x = -0.5; } });
            const col = spec.color || 0x8fc4ff;
            if (spec.kind === 'spear') {
              // 발렌·개릭 — 전방 관통 창술
              let hits = 0;
              for (const en of enemies) {
                if (!en.alive) continue;
                const ex = en.x - a.x, ez = en.z - a.z, ed = Math.hypot(ex, ez) || 0.001;
                const dot = (ex * dx + ez * dz) / (ed * dist);
                if (ed <= (spec.pierce || 3.6) + en.radius && dot > 0.76) {
                  hits += 1;
                  damageEnemy(en, spec.mult || 0.85, { source: spec.id, atkOverride: a.stats.atk });
                  spawnRing(en.x, en.z, 0.85, col, 0.25);
                }
              }
              const sx = a.x + (dx / dist) * 1.7, sz = a.z + (dz / dist) * 1.7;
              for (let i = 0; i < 5; i++) spawnParticle(sx, 1.2, sz, col, 0.2, 3, 0.3, { angle: Math.atan2(dz, dx), elev: 0.1, grav: 0 });
              if (hits > 1) floatText(a.x, 2.5, a.z, '관통 ×' + hits, 'skill');
            } else {
              const mat = new THREE.MeshBasicMaterial({ color: col });
              const geo = spec.kind === 'arrow' ? new THREE.CylinderGeometry(0.03, 0.03, 0.95, 5) : new THREE.SphereGeometry(spec.kind === 'fire' ? 0.2 : 0.11, 8, 6);
              const m = new THREE.Mesh(geo, mat);
              if (spec.kind === 'arrow') m.rotation.z = Math.PI / 2;
              fxRoot.add(m);
              allyShots.push({ mesh: m, x: a.x, z: a.z, target, dmgMult: spec.mult || 0.8, speed: spec.kind === 'arrow' ? 22 : 16, ttl: 2.0, owner: spec.id, kind: spec.kind, splash: spec.splash || 0, crit: spec.crit || 0 });
            }
            if (a.callCd <= 0 && spec.story) {
              a.callCd = 12;
              callout(a.name, (spec.lines && spec.lines[Math.floor(vr() * spec.lines.length)]) || '간다!', 'companion');
            }
          }
        } else {
          const ox = a.id.length % 2 ? -2.6 : 2.6, oz = 1.3;
          const dx = (playerObj.x + ox) - a.x, dz = (playerObj.z + oz) - a.z, dist = Math.hypot(dx, dz);
          if (dist > 1.6) { mx = dx / dist; mz = dz / dist; moving = true; model.group.rotation.y = Math.atan2(dx, dz); }
          a.ai = 'follow';
        }
      }
      if (a.block > 0 && (a.id === 'korban' || a.spec && a.spec.kind === 'spear')) { mx = 0; mz = 0; moving = false; }
      if (mx || mz) {
        const sp = def.moveSpeed * (a.ai === 'dodge' ? 1.35 : 1) * (a.ai === 'backstep' ? 1.15 : 1);
        const pos = { x: a.x + mx * sp * dt, z: a.z + mz * sp * dt };
        clampToArena(pos, 0.45);
        a.x = pos.x; a.z = pos.z;
        a.walk += dt * 8.5;
      }
      model.group.position.set(a.x, 0, a.z);
      model.group.rotation.x = 0;
      const sw = moving ? Math.sin(a.walk) * 0.5 : Math.sin(time * 1.7 + a.stats.atk) * 0.04;
      model.legL.rotation.x = sw; model.legR.rotation.x = -sw;
      model.body.position.y = moving ? Math.abs(Math.sin(a.walk)) * 0.04 : 0;
      if (a.id === 'korban') {
        if (a.block <= 0) model.armL.rotation.x = lerp(model.armL.rotation.x, 0, Math.min(1, dt * 8));
        else model.armL.rotation.x = lerp(model.armL.rotation.x, -1.25, Math.min(1, dt * 18));
        if (a.ai !== 'attack-windup') model.armR.rotation.x = lerp(model.armR.rotation.x, -0.2, Math.min(1, dt * 8));
      } else if (a.cd < def.atkCd - 0.2) model.armR.rotation.x = lerp(model.armR.rotation.x, -0.5, Math.min(1, dt * 8));
    }
  }

  function updateAllyShots(dt) {
    for (let i = allyShots.length - 1; i >= 0; i--) {
      const s = allyShots[i];
      s.ttl -= dt;
      const t = s.target && s.target.alive ? s.target : null;
      if (t) {
        const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz) || 0.001;
        const step = s.speed * dt;
        if (d <= step + t.radius * 0.6) {
          t.marked = 3.0; // 소문 약점 간파 — 받는 피해 +15%
          const owner = allyById(s.owner) || allyById('lia');
          const atkO = owner ? owner.stats.atk : null;
          if (s.kind === 'fire' && s.splash > 0) {
            // 광역 화염구 — 대상 주변 적까지 함께 태운다
            burst(t.x, 1.0, t.z, 18, 0xff7a2a, { size: 0.42, speed: 4, ttl: 0.55, tex: TEX.flame });
            spawnRing(t.x, t.z, s.splash, 0xff7a2a, 0.36);
            flashLight(t.x, 1.4, t.z, 5, 12, 0xff7a2a);
            for (const en of enemies) {
              if (!en.alive) continue;
              if (Math.hypot(en.x - t.x, en.z - t.z) <= s.splash + en.radius) {
                damageEnemy(en, en === t ? s.dmgMult : s.dmgMult * 0.6, { source: s.owner, atkOverride: atkO, markedBonus: 0.15 });
              }
            }
          } else {
            damageEnemy(t, s.dmgMult, { source: s.owner || 'lia', atkOverride: atkO, fixedCrit: !!(s.crit && vr() < s.crit), markedBonus: 0.15 });
          }
          spawnRing(t.x, t.z, 0.95, s.kind === 'fire' ? 0xff8a2a : s.kind === 'arrow' ? 0x6ac86a : 0x6f9cff, 0.28);
          fxRoot.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose();
          allyShots.splice(i, 1);
          continue;
        }
        s.x += (dx / d) * step; s.z += (dz / d) * step;
        s.mesh.position.set(s.x, 1.35, s.z);
        s.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (s.ttl <= 0) {
        fxRoot.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose();
        allyShots.splice(i, 1);
      }
    }
  }

  /* ── 층 시작/리셋 ──────────────────────────────────── */
  function clearActors() {
    for (const en of enemies) { actorRoot.remove(en.model.group); }
    enemies.length = 0; boss = null; enemySeq = 0;
    for (const a of allies) actorRoot.remove(a.model.group);
    allies.length = 0;
    for (const s of allyShots) fxRoot.remove(s.mesh);
    allyShots.length = 0;
    for (const pr of projectiles) fxRoot.remove(pr.mesh);
    projectiles.length = 0;
    for (const tg of telegraphs) { clearNode(tg.el); fxRoot.remove(tg.ringMesh); fxRoot.remove(tg.innerRing); if (tg.lineMesh) fxRoot.remove(tg.lineMesh); }
    telegraphs.length = 0;
    tickQueue.length = 0;
    for (const f of floats) clearNode(f.el);
    floats.length = 0;
    for (const [id, d] of dropObjs) { clearNode(d.labelEl); dropRoot.remove(d.group); }
    dropObjs.clear();
    pendingKillPos.clear();
    clickTarget = null; moveTarget = null; dash = null;
    lastHitTarget = null; lastHitT = -99;
  }

  function clearFloorFx() {
    // 텔레그래프 DOM/링은 clearActors에서 정리된다
  }

  function buildFloorFor(floor, { fullReset }) {
    const nextCfg = Rules.floorConfig(floor);
    buildFloor(nextCfg);
    clearActors();
    // 적 스폰
    for (const sp of nextCfg.spawns) {
      const def = Rules.ENEMIES[sp.type];
      if (!def) continue;
      const model = sp.type === 'azgorath' ? buildAzgorath() : sp.type === 'corrupted_demon' ? buildDemon() : buildSkeleton(sp.type);
      const en = {
        id: 'e' + (enemySeq++), type: sp.type, def, model, height: model.height,
        x: sp.x, z: sp.z, homeX: sp.x, homeZ: sp.z, hp: def.hp, maxHp: def.hp, alive: true,
        radius: def.radius || 0.55, cd: vrange(0.4, 1.3), windup: 0, windupKind: null, walk: vr() * 6, flash: 0, deathT: 0,
        stagger: 0, enraged: false, summoned: false, actionCd: 2.2, targetX: sp.x, targetZ: sp.z, strafe: vr() < 0.5 ? 1 : -1,
        aiState: 'spawn', targetId: 'player', marked: 0, charge: null, chargeCd: 4.5 + vr() * 2, aggroT: 0, recovery: 0,
        elapsedT: 0, raidPhase: 1, raidTurn: 0, raidPattern: null, raidDmg: null,
      };
      // 어그로 — 일부 적은 파티 아군을 노린다.
      if (!def.boss && vr() < 0.4) en.targetId = vr() < 0.55 ? 'korban' : 'lia';
      model.group.position.set(sp.x, 0, sp.z);
      actorRoot.add(model.group);
      enemies.push(en);
      if (sp.type === 'azgorath') boss = en;
    }
    // 레이드 파티 AI 아군 — 리아 · 코르반
    spawnAllies(lastState);
    // 플레이어 위치
    playerObj.x = nextCfg.playerStart.x; playerObj.z = nextCfg.playerStart.z;
    playerObj.vx = 0; playerObj.vz = 0; playerObj.faceX = 0; playerObj.faceZ = -1;
    playerObj.anim = { atk: 0, whirl: 0, smash: 0, dash: 0, roar: 0, hurt: 0 };
    playerObj.invuln = 1.0;
    player.group.position.set(playerObj.x, 0, playerObj.z);
    player.group.visible = true;
    player.group.rotation.y = Math.PI;
    for (const a of allies) {
      a.x = playerObj.x + (a.id === 'lia' ? -1.9 : 1.9); a.z = playerObj.z + 0.7;
      a.model.group.position.set(a.x, 0, a.z);
    }
    camTarget.set(playerObj.x * 0.55, 0, playerObj.z * 0.42 - 0.8);
    camPos.set(playerObj.x, 21.5, playerObj.z + 18.0);
    frozen = false; died = false; victoryFxDone = false;
    teleRoot.visible = true;
  }

  /* ── 드롭(빛기둥) ──────────────────────────────────── */
  const GRADE_STYLE = {
    common: { beam: 0xd8e2f0, h: 3.2, r: 0.42, opacity: 0.55 },
    rare: { beam: 0xffd24a, h: 5.6, r: 0.55, opacity: 0.9 },
    legendary: { beam: 0xff7a1a, h: 9.5, r: 0.78, opacity: 1.0 },
  };

  function dropGearView(drop) {
    if (drop.legend) return Rules.gearOfInstance(Rules.legendInstanceOf(drop.legend));
    if (drop.itemId) return Rules.getDungeonGear(drop.itemId);
    return null;
  }

  function dropLabelText(drop) {
    if (drop.legend) {
      const g = dropGearView(drop);
      const rarity = (Rules.MUSE.Legendary.getRarity(drop.legend.rarity) || {}).name || '전설';
      return { main: (Rules.GRADE_LABEL[g ? g.grade : 'legendary'] || '전설') + ' : ' + drop.legend.name, sub: rarity + ': ' + drop.legend.name, grade: g ? g.grade : 'legendary' };
    }
    if (drop.itemId) {
      const g = Rules.getDungeonGear(drop.itemId);
      if (g) return { main: Rules.GRADE_LABEL[g.grade] + ' : ' + g.name, sub: Rules.GRADE_EN[g.grade] + ': ' + g.en, grade: g.grade };
    }
    if (drop.stones > 0) return { main: '은화 ×' + drop.silver + ' · 강화석 ×' + drop.stones, sub: 'GOLD ×' + drop.silver, grade: 'gold' };
    return { main: '은화 ×' + drop.silver, sub: 'GOLD ×' + drop.silver, grade: 'gold' };
  }

  function makeDropObject(drop, x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const style = drop.grade ? GRADE_STYLE[drop.grade] : { beam: 0xffe08a, h: 2.4, r: 0.32, opacity: 0.55 };
    // 빛기둥
    const beamMat = new THREE.MeshBasicMaterial({ map: TEX.beam, color: style.beam, transparent: true, opacity: style.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(style.r * 0.7, style.r, style.h, 12, 1, true), beamMat);
    beam.position.y = style.h / 2;
    group.add(beam);
    // 바닥 링
    const ringMat = new THREE.MeshBasicMaterial({ map: TEX.ring, color: style.beam, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; ring.scale.setScalar(drop.grade === 'legendary' ? 1.6 : drop.grade === 'rare' ? 1.15 : 0.8);
    group.add(ring);
    // 아이템 또는 금화 더미
    let itemMesh = null;
    const dropGear = dropGearView(drop);
    if (drop.legend || drop.itemId) {
      const gear = dropGear;
      const col = Rules.GRADE_COLOR[gear ? gear.grade : 'common'];
      const glowMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(col), emissiveIntensity: drop.grade === 'legendary' ? 3.4 : 2.2, metalness: 0.7, roughness: 0.3 });
      itemMesh = buildLootItemMesh(gear, glowMat);
      itemMesh.position.y = 0.55;
      itemMesh.userData.spin = true;
      group.add(itemMesh);
    } else {
      const coinMat = new THREE.MeshStandardMaterial({ color: 0xd9a73a, metalness: 0.9, roughness: 0.3, emissive: 0x6b4508, emissiveIntensity: 0.8 });
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 9), coinMat);
        c.position.set(vrange(-0.22, 0.22), 0.04 + i * 0.045, vrange(-0.2, 0.2));
        c.rotation.y = vr() * 3;
        group.add(c);
      }
    }
    // 라벨 (DOM)
    let labelEl = null;
    if (fxEl) {
      const t = dropLabelText(drop);
      labelEl = document.createElement('button');
      labelEl.type = 'button';
      labelEl.className = 'dg-loot-label grade-' + (drop.grade || 'gold');
      labelEl.innerHTML = `<b>${t.main}</b><i>${t.sub}</i>`;
      labelEl.dataset.drop = drop.id;
      labelEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!frozen) onIntent({ type: 'DUNGEON_PICKUP', dropId: drop.id });
      });
      fxEl.appendChild(labelEl);
    }
    dropRoot.add(group);
    dropObjs.set(drop.id, { group, beam, ring, itemMesh, labelEl, x, z, t: 0, grade: drop.grade || 'gold', itemId: drop.itemId || null, legend: !!drop.legend, hudH: style.h, spawned: false });
  }

  function buildLootItemMesh(gear, glowMat) {
    const g = new THREE.Group();
    const slot = gear ? gear.slot : 'weapon';
    if (slot === 'weapon') {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.05, 0.035), glowMat); bl.position.y = 0.2; g.add(bl);
      const gd = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.08), MAT.trim); gd.position.y = -0.34; g.add(gd);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 4), glowMat); tip.position.y = 0.82; g.add(tip);
    } else if (slot === 'helmet') {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.32, 10), glowMat); h.position.y = 0; g.add(h);
      const cr = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.3), MAT.trim); cr.position.y = 0.2; g.add(cr);
    } else if (slot === 'armor') {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.2), glowMat); b.position.y = 0; g.add(b);
      for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), glowMat); p.position.set(sx * 0.3, 0.22, 0); g.add(p); }
    } else if (slot === 'gloves') {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.36, 0.16), glowMat); a.position.y = 0; g.add(a);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.2), glowMat); b.position.y = -0.2; g.add(b);
    } else if (slot === 'ring') {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 6, 18), glowMat); g.add(r);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), MAT.lavaHot); gem.position.y = 0.22; g.add(gem);
    } else {
      for (const sx of [-1, 0.1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.26), glowMat); b.position.set(sx * 0.16, 0, 0); g.add(b); }
    }
    return g;
  }

  function syncDrops(run) {
    const drops = run.pendingDrops || [];
    const ids = new Set(drops.map((d) => d.id));
    // 사라진 드롭 제거 (획득)
    for (const [id, d] of [...dropObjs]) {
      if (!ids.has(id)) {
        burst(d.x, 0.9, d.z, 10, d.grade === 'legendary' ? 0xffa53a : d.grade === 'rare' ? 0xffd24a : 0xffe08a, { size: 0.25, speed: 4, ttl: 0.5 });
        spawnRing(d.x, d.z, 1.1, d.grade === 'legendary' ? 0xff8a2a : 0xffd24a, 0.32);
        clearNode(d.labelEl);
        dropRoot.remove(d.group);
        dropObjs.delete(id);
      }
    }
    // 새 드롭 설치
    for (const drop of drops) {
      if (dropObjs.has(drop.id)) continue;
      const kp = pendingKillPos.get(drop.killId);
      let x = kp ? kp.x : playerObj.x + vrange(-2, 2);
      let z = kp ? kp.z : playerObj.z + vrange(-2, 2);
      // 여러 드롭이 겹치지 않게 흩뿌린다
      for (let tries = 0; tries < 6; tries++) {
        let ok = true;
        for (const d of dropObjs.values()) if (Math.hypot(d.x - x, d.z - z) < 0.95) { ok = false; break; }
        if (ok) break;
        x += vrange(-0.9, 0.9); z += vrange(-0.7, 0.7);
      }
      clampToArena({ get x() { return x; }, set x(v) { x = v; }, get z() { return z; }, set z(v) { z = v; } }, 0.4);
      makeDropObject(drop, x, z);
      const d = dropObjs.get(drop.id);
      if (drop.grade === 'legendary') {
        burst(x, 1.2, z, 26, 0xff9a3a, { size: 0.36, speed: 5, ttl: 0.9, tex: TEX.flame, grav: 1.5 });
        flashLight(x, 2.4, z, 7, 16, 0xff8a2a);
        shake = Math.max(shake, 0.35);
      } else if (drop.grade === 'rare') {
        burst(x, 1.0, z, 14, 0xffd24a, { size: 0.24, speed: 4, ttl: 0.7 });
      }
    }
  }

  /* ── 스킬·공격 ─────────────────────────────────────── */
  function faceDir() { return { x: playerObj.faceX, z: playerObj.faceZ }; }

  function setFacing(dx, dz) {
    const n = Math.hypot(dx, dz);
    if (n > 0.001) { playerObj.faceX = dx / n; playerObj.faceZ = dz / n; }
  }

  function cast(skillId) {
    if (!rt || frozen) return { ok: false, reason: 'frozen' };
    const res = Rules.castSkill(rt, skillId, time);
    if (!res.ok) {
      const msg = res.reason === 'mana' ? '마나 부족' : res.reason === 'cooldown' ? '' : res.reason === 'empty' ? '물약 없음' : res.reason === 'full' ? '이미 가득' : '';
      if (msg) { onDenied(skillId, msg, res.reason); floatText(playerObj.x, 2.4, playerObj.z, msg, 'warn'); }
      return res;
    }
    rt = res.runtime;
    const sk = res.skill;
    const cs = classDefs[skillId] || null;
    const fx = cs ? cs.fx : skillId;
    const now = time;
    const buffed = Rules.attackBuff(rt, now);
    const st = rt.stats;
    if (skillId === 'attack') {
      playerObj.anim.atk = 0.28;
      onSfx('tap');
      // 전방 부채꼴 피해
      const f = faceDir();
      const hitList = enemies.filter((en) => en.alive && inCone(en, f, sk.range, sk.cone));
      for (const en of hitList) damageEnemy(en, sk.mult * buffed, { source: 'attack' });
      // 검 궤적
      spawnSlash(f);
      if (!hitList.length) burst(playerObj.x + f.x * 1.5, 1.2, playerObj.z + f.z * 1.5, 4, 0xffcf8a, { size: 0.16, speed: 2, ttl: 0.25 });
    } else if (fx === 'spin') {
      playerObj.anim.whirl = 0.62;
      onSfx('whirl');
      const fxCol = cs && cs.color ? cs.color : 0xff7a1a;
      spawnWhirlFx(fxCol);
      flashLight(playerObj.x, 1.8, playerObj.z, 5.5, 14, fxCol);
      shake = Math.max(shake, 0.18);
      for (let i = 0; i < (sk.hits || 3); i++) {
        tickQueue.push({ at: now + 0.04 + i * 0.19, fn: () => {
          if (!rt || frozen) return;
          const buffNow = Rules.attackBuff(rt, time);
          for (const en of enemies) {
            if (!en.alive) continue;
            const d = Math.hypot(en.x - playerObj.x, en.z - playerObj.z);
            if (d <= sk.radius + en.radius) damageEnemy(en, sk.mult * buffNow, { source: skillId });
          }
          spawnRing(playerObj.x, playerObj.z, sk.radius, fxCol, 0.3);
        } });
      }
    } else if (fx === 'cone') {
      playerObj.anim.smash = 0.42;
      onSfx('smash');
      const f = faceDir();
      const tx = playerObj.x + f.x * 2.9, tz = playerObj.z + f.z * 2.9;
      tickQueue.push({ at: now + 0.24, fn: () => {
        if (!rt || frozen) return;
        const buffNow = Rules.attackBuff(rt, time);
        for (const en of enemies.filter((e) => e.alive && inCone(e, f, sk.range, sk.cone))) {
          damageEnemy(en, sk.mult * buffNow, { source: 'smash' });
          const kx = en.x - playerObj.x, kz = en.z - playerObj.z, kn = Math.hypot(kx, kz) || 1;
          en.x += (kx / kn) * 0.9; en.z += (kz / kn) * 0.9; clampToArena(en, en.radius);
        }
        fireBurst(tx, tz, 1.35);
        flashLight(tx, 1.4, tz, 8, 18, 0xff7a1a);
        shake = Math.max(shake, 0.4);
      } });
    } else if (fx === 'dash') {
      const f = faceDir();
      const dist = sk.dist || 6.4;
      dash = { t: 0, dur: 0.28, dx: f.x, dz: f.z, total: dist, hit: new Set(), mult: sk.mult || 1.3 };
      playerObj.anim.dash = 0.28;
      onSfx('charge');
      spawnRing(playerObj.x, playerObj.z, 1.0, cs && cs.color ? cs.color : 0x7fd0ff, 0.3);
      shieldFxT = time;
    } else if (fx === 'buff') {
      playerObj.anim.roar = 0.6;
      onSfx('roar');
      const col = cs && cs.color ? cs.color : 0xff2a1a;
      spawnRing(playerObj.x, playerObj.z, 3.4, col, 0.55);
      burst(playerObj.x, 1.2, playerObj.z, 22, col, { size: 0.3, speed: 4.5, ttl: 0.6, grav: 1 });
      flashLight(playerObj.x, 1.8, playerObj.z, 6, 14, col);
      shake = Math.max(shake, 0.28);
      floatText(playerObj.x, 2.7, playerObj.z, '공격력 +' + Math.round((sk.buff || 0.35) * 100) + '%' + (sk.shield ? ' · 보호막 ' + sk.shield : ''), 'buff');
      if (cs && cs.mark) {
        for (const en of enemies) if (en.alive && Math.hypot(en.x - playerObj.x, en.z - playerObj.z) < 7) en.marked = Math.max(en.marked || 0, 8);
        spawnRing(playerObj.x, playerObj.z, 6.5, 0xff5a5a, 0.5);
      }
    } else if (fx === 'meteor') {
      // 메테오 폭격 — 전방 지점에 거대 운석 낙하
      playerObj.anim.smash = 0.5;
      onSfx('smash');
      const f = faceDir();
      const tx = clamp(playerObj.x + f.x * Math.min(sk.range || 7, 6.5), -cfg.bounds.x + 1, cfg.bounds.x - 1);
      const tz = clamp(playerObj.z + f.z * Math.min(sk.range || 7, 6.5), -cfg.bounds.z + 1, cfg.bounds.z - 1);
      const tele = new THREE.Mesh(new THREE.RingGeometry(sk.radius * 0.82, sk.radius, 40), new THREE.MeshBasicMaterial({ color: 0xff3a12, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      tele.rotation.x = -Math.PI / 2; tele.position.set(tx, 0.08, tz); fxRoot.add(tele);
      arcFx.push({ mesh: tele, t: 0, ttl: 0.42, spin: 1.4, fade: true });
      tickQueue.push({ at: now + 0.42, fn: () => {
        if (!rt || frozen) return;
        const buffNow = Rules.attackBuff(rt, time);
        for (const en of enemies) {
          if (!en.alive) continue;
          if (Math.hypot(en.x - tx, en.z - tz) <= sk.radius + en.radius) damageEnemy(en, (sk.mult || 2.4) * buffNow, { source: 'meteor' });
        }
        fireBurst(tx, tz, 2.4);
        flashLight(tx, 1.8, tz, 11, 22, 0xff6a1a);
        shake = Math.max(shake, 0.55);
      } });
    } else if (skillId === 'potion_hp') {
      onSfx('potion');
      burst(playerObj.x, 1.3, playerObj.z, 12, 0x5cff8a, { size: 0.22, speed: 2.5, ttl: 0.6, grav: -2 });
      floatText(playerObj.x, 2.5, playerObj.z, '+' + Math.round(rt.maxHp * sk.heal), 'heal');
    } else if (skillId === 'potion_mp') {
      onSfx('potion');
      burst(playerObj.x, 1.3, playerObj.z, 12, 0x5aa8ff, { size: 0.22, speed: 2.5, ttl: 0.6, grav: -2 });
      floatText(playerObj.x, 2.5, playerObj.z, '+' + Math.round(rt.maxMp * sk.restore), 'mana');
    }
    return res;
  }
  let shieldFxT = -99;

  function inCone(en, f, range, halfAngle) {
    const dx = en.x - playerObj.x, dz = en.z - playerObj.z;
    const d = Math.hypot(dx, dz);
    if (d > range + en.radius) return false;
    if (d < 0.9) return true;
    const dot = (dx * f.x + dz * f.z) / d;
    return dot >= Math.cos(halfAngle);
  }

  function spawnSlash(f) {
    // 부채꼴 베기 궤적 — 토러스 아크를 잠깐 보여준다
    const mat = new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const arc = new THREE.Mesh(new THREE.RingGeometry(1.2, 2.6, 18, 1, -1.0, 2.0), mat);
    arc.rotation.x = -Math.PI / 2;
    arc.position.set(playerObj.x, 0.9, playerObj.z);
    arc.rotation.z = -Math.atan2(f.x, f.z) + Math.PI / 2;
    fxRoot.add(arc);
    arcFx.push({ mesh: arc, t: 0, ttl: 0.22, spin: 0 });
  }
  const arcFx = [];
  const whirlFx = [];

  function spawnWhirlFx(tint = 0xff7a1a) {
    // 시안 1의 원형 화염 회전 베기 — 회전하는 불꽃 아크 3겹 + 소용돌이 판 + 파티클
    const cMain = new THREE.Color(tint);
    const cBright = cMain.clone().lerp(new THREE.Color(0xffffff), 0.35);
    const root = new THREE.Group();
    root.position.set(playerObj.x, 0.15, playerObj.z);
    const arcs = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({ color: i === 1 ? cBright : cMain, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const a = new THREE.Mesh(new THREE.TorusGeometry(2.35 + i * 0.18, 0.085 - i * 0.012, 6, 40, Math.PI * 1.25), m);
      a.rotation.x = Math.PI / 2; a.rotation.z = i * 2.1;
      a.position.y = 0.55 + i * 0.22;
      root.add(a); arcs.push(a);
    }
    const swirlMat = new THREE.MeshBasicMaterial({ map: TEX.swirl, color: cBright, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const swirl = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), swirlMat);
    swirl.rotation.x = -Math.PI / 2; swirl.position.y = 0.12;
    root.add(swirl);
    fxRoot.add(root);
    whirlFx.push({ root, arcs, swirl, t: 0, ttl: 0.68 });
    for (let i = 0; i < 26; i++) {
      const a = vr() * Math.PI * 2, r = 1.6 + vr() * 1.4;
      spawnParticle(playerObj.x + Math.cos(a) * r, 0.6 + vr() * 0.6, playerObj.z + Math.sin(a) * r, i % 2 ? tint : cBright.getHex(), 0.3, 2.4, 0.5, { tex: TEX.flame, angle: a + Math.PI / 2, grav: 0.5, elev: 0.4 });
    }
  }

  function updateArcFx(dt) {
    for (let i = arcFx.length - 1; i >= 0; i--) {
      const a = arcFx[i]; a.t += dt;
      const k = a.t / a.ttl;
      if (k >= 1) { fxRoot.remove(a.mesh); a.mesh.geometry.dispose(); a.mesh.material.dispose(); arcFx.splice(i, 1); continue; }
      a.mesh.material.opacity = (1 - k) * 0.85;
      a.mesh.rotation.z += dt * 6;
    }
    for (let i = whirlFx.length - 1; i >= 0; i--) {
      const w = whirlFx[i]; w.t += dt;
      const k = w.t / w.ttl;
      if (k >= 1) { fxRoot.remove(w.root); whirlFx.splice(i, 1); continue; }
      w.root.position.set(playerObj.x, 0.15, playerObj.z);
      const fade = k > 0.7 ? (1 - k) / 0.3 : 1;
      w.arcs.forEach((a, idx) => { a.rotation.z += dt * (10 + idx * 1.6) * w.arcsDir; a.material.opacity = 0.95 * fade; a.rotation.x = Math.PI / 2 + Math.sin(w.t * 14 + idx) * 0.12; });
      w.swirl.rotation.z -= dt * 7;
      w.swirl.material.opacity = 0.9 * fade;
      w.swirl.scale.setScalar(0.75 + 0.4 * Math.min(1, k * 2.2));
    }
    // 파이어 볼트(화염 원뿔) 같은 단발 fx 없음
  }

  /* ── 적 피해·처치·플레이어 피해 ─────────────────────── */
  function damageEnemy(en, mult, { source = 'attack', fixedCrit = false, atkOverride = null, markedBonus = 0.15 } = {}) {
    if (!en.alive || !rt) return;
    const buff = Rules.attackBuff(rt, time);
    const atk = (atkOverride != null ? atkOverride : rt.stats.atk) * buff * (lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun && lastState.rpg.dungeon.activeRun.elixirUsed ? 1.15 : 1);
    // 상태와 무관한 연출용 결정론 rng(시간 기반 시드)
    const visRng = createVisRng();
    const critChance = atkOverride != null ? 0.12 : rt.stats.crit;
    const roll = Rules.rollDamage(visRng, atk, ENEMY_DEF[en.type] || 2, { crit: critChance, critMult: rt.stats.critMult, mult, variance: 0.09 });
    let dmg = roll.dmg;
    if (en.marked > 0) dmg = Math.round(dmg * (1 + markedBonus)); // 약점 간파 표식 — 받는 피해 +15%
    if (fixedCrit) { dmg = Math.round(dmg * 1.5); roll.crit = true; }
    en.hp = Math.max(0, en.hp - dmg);
    en.flash = 0.16;
    en.stagger = Math.min(0.18, en.stagger + 0.05);
    lastHitTarget = en; lastHitT = time;
    const hy = en.def.boss ? 4.6 : en.height * 0.95;
    floatText(en.x, hy, en.z, roll.crit ? 'CRITICAL ' + dmg : String(dmg), roll.crit ? 'crit' : source === 'smash' || source === 'whirlwind' ? 'skill' : 'hit');
    burst(en.x, en.height * 0.6, en.z, roll.crit ? 10 : 5, roll.crit ? 0xffe08a : 0xff9a4a, { size: roll.crit ? 0.3 : 0.2, speed: 4.5, ttl: 0.35 });
    onSfx(roll.crit ? 'crit' : 'hit');
    if (en.hp <= 0) killEnemy(en);
  }

  let _visSeq = 1;
  function createVisRng() {
    _visSeq = (_visSeq * 1103515245 + 12345 + ((time * 1000) | 0)) >>> 0;
    let s = _visSeq || 1;
    return { next() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; } };
  }

  function killEnemy(en) {
    if (!en.alive) return;
    en.alive = false;
    en.deathT = 0;
    const killId = (lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun ? lastState.rpg.dungeon.activeRun.id : 'run') + ':' + (currentFloor || 1) + ':' + en.id;
    pendingKillPos.set(killId, { x: en.x, z: en.z });
    // 피 웅덩이
    const bloodMat = new THREE.MeshBasicMaterial({ color: 0x3a0606, transparent: true, opacity: 0.6, depthWrite: false });
    const blood = new THREE.Mesh(new THREE.CircleGeometry(en.def.boss ? 2.6 : 0.7 + en.radius * 0.5, 14), bloodMat);
    blood.rotation.x = -Math.PI / 2; blood.position.set(en.x, 0.02, en.z); blood.scale.set(1, vrange(0.6, 0.9), 1);
    fxRoot.add(blood);
    arcFx.push({ mesh: blood, t: 0, ttl: 99999, spin: 0, blood: true });
    if (en.def.boss) {
      burst(en.x, 2.2, en.z, 60, 0xff8a2a, { size: 0.6, speed: 9, ttl: 1.2, tex: TEX.flame, grav: 2 });
      spawnRing(en.x, en.z, 5.5, 0xff7a1a, 0.9);
      flashLight(en.x, 3, en.z, 12, 30, 0xff6a1a);
      shake = 1.1;
    } else {
      burst(en.x, en.height * 0.6, en.z, en.def.elite ? 18 : 9, 0xffc27a, { size: 0.24, speed: 4, ttl: 0.55 });
      if (en.def.elite) shake = Math.max(shake, 0.25);
    }
    if (clickTarget === en) clickTarget = null;
    // POE식 플라스크 자동 충전 — 적 처치마다 물약 사용 횟수 회복(보스는 전량 충전)
    if (rt) {
      rt.potions.hp = Math.min(Rules.POTION_CHARGES, rt.potions.hp + 1);
      rt.flaskKills = (rt.flaskKills || 0) + 1;
      if (en.def.boss) { rt.potions.hp = Rules.POTION_CHARGES; rt.potions.mp = Rules.POTION_CHARGES; }
      else if (rt.flaskKills % 2 === 0) rt.potions.mp = Math.min(Rules.POTION_CHARGES, rt.potions.mp + 1);
    }
    // fsm에 처치 보고 — 전리품 굴림·경험치·의뢰 진행도는 상태 전이가 한다
    onIntent({ type: 'DUNGEON_KILL', enemyType: en.type, killId });
  }

  function hurtPlayer(raw, fromX, fromZ) {
    if (!rt || frozen || died) return;
    if (time < playerObj.invuln) return;
    const dmg = Rules.incomingDamage(raw, rt, rt.stats.def);
    if (dmg <= 0) { floatText(playerObj.x, 2.3, playerObj.z, '막음', 'shield'); playerObj.invuln = time + 0.25; return; }
    rt.hp = Math.max(0, rt.hp - dmg);
    playerObj.invuln = time + 0.42;
    playerObj.anim.hurt = 0.25;
    floatText(playerObj.x, 2.35, playerObj.z, '-' + dmg, 'hurt');
    onSfx('hurt');
    onHurt(dmg);
    shake = Math.max(shake, 0.3);
    if (fromX != null) {
      const dx = playerObj.x - fromX, dz = playerObj.z - fromZ, n = Math.hypot(dx, dz) || 1;
      playerObj.vx += (dx / n) * 3.5; playerObj.vz += (dz / n) * 3.5;
    }
    if (rt.hp <= 0) {
      died = true; frozen = true;
      burst(playerObj.x, 1.2, playerObj.z, 24, 0xff3a2a, { size: 0.3, speed: 4, ttl: 0.8 });
      onIntent({ type: 'DUNGEON_DEFEAT' });
    }
  }

  /* 파티 대상 판정 — 어그로 대상(플레이어·리아·코르반)의 현재 좌표 */
  function targetPoint(id) {
    if (id === 'lia' || id === 'korban') {
      const a = allyById(id);
      if (a && a.alive) return { x: a.x, z: a.z, ally: a };
    }
    return { x: playerObj.x, z: playerObj.z, ally: null };
  }
  function strikeTarget(id, dmg, fx, fz) {
    if (id === 'lia' || id === 'korban') {
      const a = allyById(id);
      if (a && a.alive) damageAlly(a, dmg);
    } else hurtPlayer(dmg, fx, fz);
  }

  /* ── 적 AI ─────────────────────────────────────────── */
  function spawnProjectile(en, tx, tz) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc07a });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 5), mat);
    m.rotation.x = Math.PI / 2;
    const dx = tx - en.x, dz = tz - en.z, n = Math.hypot(dx, dz) || 1;
    m.position.set(en.x, 1.35, en.z);
    m.rotation.y = Math.atan2(dx, dz);
    fxRoot.add(m);
    projectiles.push({ mesh: m, x: en.x, z: en.z, vx: (dx / n) * 13, vz: (dz / n) * 13, dmg: en.def.dmg, ttl: 2.2, targetId: en.targetId || 'player' });
    onSfx('tap');
  }

  function addTelegraph(x, z, radius, dur, dmg, kind = 'circle') {
    const ringMat = new THREE.MeshBasicMaterial({ map: TEX.ring, color: 0xff2a12, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ringMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMat);
    ringMesh.rotation.x = -Math.PI / 2; ringMesh.position.set(x, 0.07, z); ringMesh.scale.setScalar(radius);
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    const innerRing = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.95, 28), innerMat);
    innerRing.rotation.x = -Math.PI / 2; innerRing.position.set(x, 0.06, z);
    fxRoot.add(ringMesh); fxRoot.add(innerRing);
    telegraphs.push({ x, z, radius, dmg, t: 0, dur, ringMesh, innerRing, kind, exploded: false });
  }

  function explodeTelegraph(tg) {
    tg.exploded = true;
    if (tg.kind === 'line') {
      // 돌진 경로 판정 — 선분 근접 거리
      for (const m of partyMembers()) {
        const d = distPointSegment(m.x, m.z, tg.x0, tg.z0, tg.x1, tg.z1);
        if (d <= tg.width * 0.5 + 0.55) {
          if (m.id === 'player') hurtPlayer(tg.dmg, (tg.x0 + tg.x1) / 2, (tg.z0 + tg.z1) / 2);
          else damageAlly(m.ally, tg.dmg);
        }
      }
      // 돌진 경로 불길
      const segLen = Math.hypot(tg.x1 - tg.x0, tg.z1 - tg.z0);
      const n = Math.max(3, Math.round(segLen / 1.8));
      for (let i = 0; i <= n; i++) {
        const k = i / n, bx = lerp(tg.x0, tg.x1, k), bz = lerp(tg.z0, tg.z1, k);
        burst(bx, 0.6, bz, 6, 0xff8a2a, { size: 0.42, speed: 3.2, ttl: 0.6, tex: TEX.flame, grav: 1.5 });
        spawnRing(bx, bz, tg.width * 0.6, 0xff5a1a, 0.32);
      }
      flashLight((tg.x0 + tg.x1) / 2, 1.6, (tg.z0 + tg.z1) / 2, 8, 18, 0xff6a1a);
      shake = Math.max(shake, 0.5);
      return;
    }
    const px = playerObj.x - tg.x, pz = playerObj.z - tg.z;
    if (Math.hypot(px, pz) <= tg.radius + 0.35) hurtPlayer(tg.dmg, tg.x, tg.z);
    for (const a of allies) {
      if (a.alive && Math.hypot(a.x - tg.x, a.z - tg.z) <= tg.radius + 0.35) damageAlly(a, tg.dmg);
    }
    // 불기둥 연출
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(tg.radius * 0.42, tg.radius * 0.68, 5.5, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    pillar.position.set(tg.x, 2.75, tg.z);
    fxRoot.add(pillar);
    burst(tg.x, 0.8, tg.z, 20, 0xff8a2a, { size: 0.5, speed: 5, ttl: 0.7, tex: TEX.flame, grav: 2 });
    spawnRing(tg.x, tg.z, tg.radius * 1.1, 0xff5a1a, 0.45);
    flashLight(tg.x, 1.6, tg.z, 7, 14, 0xff6a1a);
    shake = Math.max(shake, 0.35);
    arcFx.push({ mesh: pillar, t: 0, ttl: 0.5, spin: 0, scaleY: true });
  }

  function partyMembers() {
    const list = [{ id: 'player', x: playerObj.x, z: playerObj.z }];
    for (const a of allies) if (a.alive) list.push({ id: a.id, x: a.x, z: a.z, ally: a });
    return list;
  }
  function distPointSegment(px, pz, x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    const len2 = dx * dx + dz * dz || 1;
    const t = clamp(((px - x0) * dx + (pz - z0) * dz) / len2, 0, 1);
    return Math.hypot(px - (x0 + dx * t), pz - (z0 + dz * t));
  }

  /** 돌진 경로 예고 장판(붉은 직사각형) */
  function addLineTelegraph(x0, z0, x1, z1, width, dur, dmg) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2412, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, len), mat);
    mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = -ang;
    mesh.position.set((x0 + x1) / 2, 0.065, (z0 + z1) / 2);
    fxRoot.add(mesh);
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff6a3a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.14, len), edgeMat);
    edge.rotation.x = -Math.PI / 2; edge.rotation.z = -ang;
    edge.position.set((x0 + x1) / 2, 0.068, (z0 + z1) / 2);
    fxRoot.add(edge);
    telegraphs.push({ kind: 'line', x: (x0 + x1) / 2, z: (z0 + z1) / 2, x0, z0, x1, z1, width, dmg, t: 0, dur, ringMesh: edge, innerRing: new THREE.Object3D(), lineMesh: mesh, exploded: false });
  }

  function summonAdds() {
    if (!boss) return;
    const spots = [[-6, -3.5], [6, -3.5]];
    for (const [sx, sz] of spots) {
      const def = Rules.ENEMIES.skeleton_warrior;
      const model = buildSkeleton('skeleton_warrior');
      const en = {
        id: 'e' + (enemySeq++), type: 'skeleton_warrior', def, model, height: model.height,
        x: boss.x + sx * 0.5, z: boss.z + 3 + Math.abs(sx) * 0.2, homeX: sx, homeZ: sz, hp: def.hp, maxHp: def.hp, alive: true,
        radius: def.radius, cd: 0.8, windup: 0, windupKind: null, walk: 0, flash: 0, deathT: 0, stagger: 0, enraged: false, summoned: true, actionCd: 0, targetX: 0, targetZ: 0, strafe: 1,
      };
      model.group.position.set(en.x, 0, en.z);
      actorRoot.add(model.group);
      enemies.push(en);
      spawnRing(en.x, en.z, 1.1, 0xff5a1a, 0.4);
      burst(en.x, 0.8, en.z, 10, 0xff7a2a, { size: 0.24, speed: 3, ttl: 0.5 });
    }
  }

  function updateEnemies(dt) {
    for (const en of enemies) {
      if (!en.alive) {
        en.deathT += dt;
        const k = Math.min(1, en.deathT / (en.def.boss ? 1.6 : 0.55));
        en.model.group.rotation.x = -k * Math.PI * 0.48;
        en.model.group.position.y = -k * (en.def.boss ? 0.8 : 0.25);
        if (en.def.boss && en.deathT > 2.2) en.model.group.visible = false;
        else if (k > 0.85) en.model.group.visible = false;
        continue;
      }
      if (en.marked > 0) en.marked -= dt;
      // ── 적 AI 상태 머신: spawn → chase(추적)/kite(궁수 거리 유지) → windup(예비 동작) → recover → 사망 ──
      // 어그로: 일정 주기로 대상 재선택(플레이어 중심, 일부는 파티 아군을 노린다)
      en.aggroT -= dt;
      if (en.aggroT <= 0 && !en.def.boss && en.windup <= 0) {
        en.aggroT = 2.4 + vr() * 1.6;
        const cand = [];
        const kor = allyById('korban'), li = allyById('lia');
        if (kor && kor.alive) cand.push('korban', 'korban');
        if (li && li.alive) cand.push('lia');
        cand.push('player', 'player', 'player');
        const pick = cand[Math.floor(vr() * cand.length)];
        if (pick !== en.targetId && (pick === 'player' || (pick === 'korban' && kor && kor.alive) || (pick === 'lia' && li && li.alive))) en.targetId = pick;
        else en.targetId = 'player';
      }
      const tp = targetPoint(en.targetId);
      const px = tp.x, pz = tp.z;
      const dx = px - en.x, dz = pz - en.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const def = en.def;
      en.walk += dt * (1.6 + def.speed * 0.9);
      // 피격 플래시
      if (en.flash > 0) { en.flash -= dt; en.model.body.scale.setScalar((en.type === 'azgorath' ? 2.05 : en.type === 'skeleton_champion' ? 1.32 : 1) * (1 + Math.max(0, en.flash) * 0.5)); }
      if (en.stagger > 0) { en.stagger -= dt; }
      // 보스 특수 패턴
      if (def.boss) { updateBoss(en, dt, dx, dz, dist); continue; }
      // 이동/공격
      if (en.windup > 0) {
        en.aiState = 'windup';
        en.windup -= dt;
        en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -2.3, Math.min(1, dt * 12));
        if (en.windup <= 0) {
          // 타격 판정 — 어그로 대상이 사거리 안에 있으면
          en.aiState = 'recover';
          en.model.armR.rotation.x = -0.3;
          if (def.ranged) {
            spawnProjectile(en, px + (tp.ally ? 0 : playerObj.vx * 0.35), pz + (tp.ally ? 0 : playerObj.vz * 0.35));
          } else if (dist <= def.range + 0.7) {
            strikeTarget(en.targetId, def.dmg, en.x, en.z);
          }
          en.cd = def.atkCd * vrange(0.9, 1.15);
        }
        faceModel(en, dx, dz);
        continue;
      }
      if (def.ranged) {
        // 궁수 — 거리 유지·측면 이동·사격
        if (dist < (def.keepDist || 6) - 1.2) {
          en.aiState = 'kite';
          const nx = en.x - (dx / dist) * def.speed * 0.7 * dt, nz = en.z - (dz / dist) * def.speed * 0.7 * dt;
          en.x = nx; en.z = nz;
        } else if (dist > (def.keepDist || 6) + 1.5) {
          en.aiState = 'chase';
          en.x += (dx / dist) * def.speed * 0.8 * dt; en.z += (dz / dist) * def.speed * 0.8 * dt;
        } else {
          en.aiState = 'strafe';
          en.x += (-dz / dist) * def.speed * 0.45 * dt * en.strafe; en.z += (dx / dist) * def.speed * 0.45 * dt * en.strafe;
          if (vr() < 0.004) en.strafe *= -1;
        }
        en.cd -= dt;
        if (en.cd <= 0 && dist < def.range + 2) { en.windup = 0.38; en.cd = 0.01; en.model.armL.rotation.z = -0.9; }
      } else {
        const reach = def.range * 0.86;
        if (dist > reach) {
          en.aiState = 'chase';
          const sp = def.speed * (en.stagger > 0 ? 0.4 : 1);
          en.x += (dx / dist) * sp * dt; en.z += (dz / dist) * sp * dt;
        } else en.aiState = 'engage';
        en.cd -= dt;
        if (dist <= def.range + 0.55 && en.cd <= 0) {
          en.windup = def.elite ? 0.52 : en.type === 'corrupted_demon' ? 0.3 : 0.34;
          en.cd = 0.01;
        }
      }
      // 적끼리 겹침 방지
      for (const other of enemies) {
        if (other === en || !other.alive) continue;
        const ox = en.x - other.x, oz = en.z - other.z;
        const od = Math.hypot(ox, oz), min = en.radius + other.radius + 0.1;
        if (od < min && od > 0.0001) { en.x += (ox / od) * (min - od) * 0.5; en.z += (oz / od) * (min - od) * 0.5; }
      }
      clampToArena(en, en.radius);
      faceModel(en, dx, dz);
      // 걷기 애니메이션
      const sw = Math.sin(en.walk) * 0.45;
      en.model.legL.rotation.x = sw; en.model.legR.rotation.x = -sw;
      en.model.body.position.y = Math.abs(Math.sin(en.walk)) * 0.06;
      if (en.type !== 'skeleton_archer' && en.windup <= 0) en.model.armR.rotation.x = -0.3 + sw * 0.25;
      en.model.group.position.set(en.x, 0, en.z);
    }
  }

  function faceModel(en, dx, dz) {
    if (Math.abs(dx) + Math.abs(dz) > 0.001) en.model.group.rotation.y = Math.atan2(dx, dz);
  }

  /* ── 아즈고라스 보스 AI 상태 머신 ───────────────────────
     spawn → chase → [sweep-windup → recover] | [eruption-cast → recover] | [charge-windup → charging → recover]
     HP 50% 이하에서 enrage(광폭화): 공격 속도↑ · 지옥불 분출 수↑ · 추가 소환 · 붉은 오라 ── */
  function updateBoss(en, dt, dx, dz, dist) {
    const def = en.def;
    const hpPct = en.hp / en.maxHp;
    en.elapsedT = (en.elapsedT || 0) + dt;
    // 뮤즈 boss_raids — 페이즈(1~4): 70%·40%·15% 또는 enrageSec 경과
    const raidPhase = Rules.bossRaidPhase(en.type, hpPct, en.elapsedT) || 1;
    if (raidPhase !== en.raidPhase) {
      const prevPhase = en.raidPhase || 1;
      en.raidPhase = raidPhase;
      if (raidPhase > prevPhase && raidPhase < 4) {
        floatText(en.x, 5.6, en.z, raidPhase + '페이즈', 'rage');
        spawnRing(en.x, en.z, 4.6, raidPhase === 2 ? 0xff8a2a : 0xff3a1a, 0.6);
        shake = Math.max(shake, 0.3);
      }
    }
    if (!en.enraged && hpPct <= Rules.BOSS_ENRAGE_PCT) {
      en.enraged = true;
      en.aiState = 'enrage';
      en.windup = 0; en.windupKind = null; en.charge = null;
      en.recovery = 0.9;
      onSfx('boss_roar');
      floatText(en.x, 5.2, en.z, '광폭화!', 'rage');
      spawnRing(en.x, en.z, 6, 0xff2a08, 0.8);
      flashLight(en.x, 3, en.z, 10, 26, 0xff3a10);
      shake = Math.max(shake, 0.6);
      if (!en.summoned) { en.summoned = true; summonAdds(); }
      en.model.aura.material.opacity = 0.75;
      opts.onBossHazard?.('enrage', { hpPct });
    }
    const enr = en.enraged ? 1 : 0;
    en.model.body.scale.setScalar(2.05 * (1 + Math.sin(time * 2.2) * 0.012));
    if (en.enraged) en.model.aura.rotation.z += dt * 1.8;
    faceModel(en, dx, dz);

    // 돌진 실행 중
    if (en.charge) {
      const c = en.charge; c.t += dt;
      const step = c.speed * dt;
      en.x = clamp(en.x + c.dx * step, -cfg.bounds.x + en.radius, cfg.bounds.x - en.radius);
      en.z = clamp(en.z + c.dz * step, -cfg.bounds.z + en.radius, cfg.bounds.z - en.radius);
      en.model.group.position.set(en.x, 0, en.z);
      en.model.armR.rotation.x = -1.15;
      for (const m of partyMembers()) {
        if (c.hit.has(m.id)) continue;
        if (Math.hypot(m.x - en.x, m.z - en.z) < en.radius + 1.05) {
          c.hit.add(m.id);
          const dmg = en.raidDmg != null ? en.raidDmg : BOSS_PATTERN.chargeDmg + enr * 5;
          if (m.id === 'player') hurtPlayer(dmg, en.x, en.z); else damageAlly(m.ally, dmg);
        }
      }
      if (vr() < dt * 50) burst(en.x + vrange(-1, 1), 0.5, en.z + vrange(-1, 1), 2, 0xff7a2a, { size: 0.5, speed: 2, ttl: 0.45, tex: TEX.flame, grav: 1 });
      shake = Math.max(shake, 0.14);
      if (c.t >= c.dur) {
        en.charge = null; en.raidDmg = null; en.recovery = 0.85; en.aiState = 'recover';
        en.actionCd = en.enraged ? 1.4 : 2.2; en.chargeCd = en.enraged ? 6 : 8.5;
        spawnRing(en.x, en.z, 2.4, 0xff5a1a, 0.4);
        shake = Math.max(shake, 0.45);
      }
      return;
    }
    // 후딜(회복)
    if (en.recovery > 0) {
      en.recovery -= dt;
      en.aiState = en.recovery > 0 ? 'recover' : 'chase';
      en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -0.25, Math.min(1, dt * 6));
      return;
    }
    // 예비 동작(예고 장판 → 발동)
    if (en.windup > 0) {
      en.windup -= dt;
      if (en.windupKind === 'sweep') {
        const up = clamp(1 - en.windup / BOSS_PATTERN.sweepWindup, 0, 1);
        en.model.armR.rotation.x = lerp(-0.25, -2.6, up);
        if (en.windup <= 0) {
          en.model.armR.rotation.x = 0.3;
          const f = { x: dx / dist, z: dz / dist };
          // 부채꼴 — 플레이어와 파티 아군 모두 피해
          for (const m of partyMembers()) {
            const ox = m.x - en.x, oz = m.z - en.z, pd = Math.hypot(ox, oz);
            if (pd <= BOSS_PATTERN.sweepRange + 1.2) {
              const dot = (ox * f.x + oz * f.z) / (pd || 1);
              if (dot >= Math.cos(BOSS_PATTERN.sweepArc)) {
                if (m.id === 'player') hurtPlayer(BOSS_PATTERN.sweepDmg + enr * 6, en.x, en.z); else damageAlly(m.ally, BOSS_PATTERN.sweepDmg + enr * 6);
              }
            }
          }
          spawnRing(en.x + f.x * 2.6, en.z + f.z * 2.6, 3.2, 0xff5a1a, 0.36);
          burst(en.x + f.x * 2.8, 0.6, en.z + f.z * 2.8, 18, 0xff8a2a, { size: 0.4, speed: 6, ttl: 0.5, tex: TEX.flame });
          flashLight(en.x + f.x * 2.5, 1.4, en.z + f.z * 2.5, 7, 16, 0xff6a1a);
          shake = Math.max(shake, 0.45);
          en.recovery = 0.35; en.aiState = 'recover';
          en.actionCd = en.enraged ? 1.2 : 1.9;
        }
      } else if (en.windupKind === 'charge') {
        en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -1.5, Math.min(1, dt * 8));
        if (en.windup <= 0) {
          const cd = en.chargeDir || { dx: dx / dist, dz: dz / dist, dist: 8 };
          en.charge = { t: 0, dur: Math.max(0.32, cd.dist / 17), dx: cd.dx, dz: cd.dz, speed: 17, hit: new Set() };
          en.aiState = 'charging';
        }
      } else {
        en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -2.4, Math.min(1, dt * 6));
        if (en.windup <= 0) { en.recovery = 0.4; en.aiState = 'recover'; en.model.armR.rotation.x = 0.2; }
      }
      return;
    }
    // 추격
    en.actionCd -= dt; en.chargeCd -= dt; en.cd -= dt;
    if (dist > 3.8) {
      en.aiState = 'chase';
      const sp = def.speed * (en.enraged ? 1.35 : 1) * (en.stagger > 0 ? 0.4 : 1);
      en.x += (dx / dist) * sp * dt; en.z += (dz / dist) * sp * dt;
      clampToArena(en, en.radius);
      en.model.group.position.set(en.x, 0, en.z);
      const sw = Math.sin(time * 4) * 0.25;
      en.model.legL.rotation.x = sw; en.model.legR.rotation.x = -sw;
    }
    en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -0.25, Math.min(1, dt * 6));
    if (en.actionCd <= 0) {
      const canCharge = en.chargeCd <= 0 && dist > 4.5 && dist < 14;
      if (canCharge && vr() < 0.42) {
        // 돌진 경로 예고 — 보스에서 목표 방향으로 붉은 경로 장판
        en.windup = en.enraged ? 0.9 : 1.15; en.windupKind = 'charge'; en.aiState = 'charge-windup';
        const f = { x: dx / dist, z: dz / dist };
        const len = Math.min(11, Math.max(6, dist + 2.5));
        const tx1 = clamp(en.x + f.x * len, -cfg.bounds.x + en.radius, cfg.bounds.x - en.radius);
        const tz1 = clamp(en.z + f.z * len, -cfg.bounds.z + en.radius, cfg.bounds.z - en.radius);
        const realLen = Math.hypot(tx1 - en.x, tz1 - en.z);
        en.chargeDir = { dx: (tx1 - en.x) / (realLen || 1), dz: (tz1 - en.z) / (realLen || 1), dist: realLen };
        addLineTelegraph(en.x, en.z, tx1, tz1, 2.8, en.windup, BOSS_PATTERN.chargeDmg);
        onSfx('boss_roar');
        floatText(en.x, 5.2, en.z, '돌진 경로 경고!', 'rage-small');
        opts.onBossHazard?.('charge', { x: tx1, z: tz1 });
      } else if (dist <= BOSS_PATTERN.sweepRange + 0.8 && vr() < 0.62) {
        en.windup = BOSS_PATTERN.sweepWindup * (en.enraged ? 0.75 : 1); en.windupKind = 'sweep'; en.aiState = 'sweep-windup';
        addTelegraph(playerObj.x, playerObj.z, 1.4, en.windup, 0, 'sweep');
        floatText(en.x, 5.2, en.z, '도끼 휘둘러 베기!', 'rage-small');
      } else {
        // 뮤즈 boss_raids 패턴 — 페이즈별 풀에서 결정론(turn 순환)으로 고른다. 광폭화면 4페이즈(전체 풀·계수 1.5배).
        en.raidTurn = (en.raidTurn || 0) + 1;
        const effPhase = en.enraged ? 4 : Math.max(1, raidPhase);
        const pat = Rules.bossRaidPattern(en.type, effPhase, en.raidTurn);
        en.raidPattern = pat ? pat.id : null;
        const pdmg = pat ? Rules.bossRaidDamage(en.type, pat.id, effPhase) : (BOSS_PATTERN.eruptionDmg + enr * 5);
        if (pat && pat.shape === 'line') {
          // 군주의 심판 — 직선 경로 예고 후 돌진
          const f = { x: dx / dist, z: dz / dist };
          const len = Math.min(12, Math.max(6, (pat.radius || 4) + dist));
          const tx1 = clamp(en.x + f.x * len, -cfg.bounds.x + en.radius, cfg.bounds.x - en.radius);
          const tz1 = clamp(en.z + f.z * len, -cfg.bounds.z + en.radius, cfg.bounds.z - en.radius);
          const realLen = Math.hypot(tx1 - en.x, tz1 - en.z);
          en.windup = Math.max(0.6, pat.telegraphSec * 0.5); en.windupKind = 'charge'; en.aiState = 'charge-windup';
          en.chargeDir = { dx: (tx1 - en.x) / (realLen || 1), dz: (tz1 - en.z) / (realLen || 1), dist: realLen };
          en.raidDmg = pdmg;
          addLineTelegraph(en.x, en.z, tx1, tz1, 2.8, en.windup, pdmg);
          onSfx('boss_roar');
          floatText(en.x, 5.2, en.z, pat.name + '!', 'rage-small');
          opts.onBossHazard?.('charge', { x: tx1, z: tz1, pattern: pat.id });
        } else {
          // 원형 예고 장판(심연 균열 · 검은 소소 폭풍 · 지옥불 분출)
          const n = pat ? Math.max(2, Math.min(7, Math.round((pat.radius || 5) / 1.5))) : (en.enraged ? 6 : (hpPct < 0.65 ? 5 : 4));
          const rad = pat ? Math.max(1.9, Math.min(4.4, (pat.radius || 5) * 0.62)) : BOSS_PATTERN.eruptionRadius;
          const tele = pat ? Math.max(0.95, pat.telegraphSec * 0.5) * (en.enraged ? 0.82 : 1) : BOSS_PATTERN.eruptionWindup * (en.enraged ? 0.82 : 1);
          for (let i = 0; i < n; i++) {
            let tx, tz;
            if (i === 0) { tx = playerObj.x; tz = playerObj.z; }
            else if (i === 1) { tx = playerObj.x + playerObj.vx * 0.6; tz = playerObj.z + playerObj.vz * 0.6; }
            else {
              const a = (i / n) * Math.PI * 2 + vr() * 0.8, r = 2.6 + vr() * 3.6;
              tx = clamp(playerObj.x + Math.cos(a) * r, -cfg.bounds.x + 1.5, cfg.bounds.x - 1.5);
              tz = clamp(playerObj.z + Math.sin(a) * r, -cfg.bounds.z + 1.5, cfg.bounds.z - 1.5);
            }
            addTelegraph(tx, tz, rad, tele, pdmg);
          }
          en.windup = 0.55; en.windupKind = 'cast'; en.aiState = 'eruption-cast';
          en.actionCd = BOSS_PATTERN.eruptionCd - enr * 1.6;
          onSfx('boss_roar');
          floatText(en.x, 5.2, en.z, pat ? pat.name : '지옥불 분출', 'rage-small');
          opts.onBossHazard?.('eruption', { n, pattern: pat ? pat.id : null });
        }
      }
    }
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.ttl -= dt;
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.mesh.position.set(p.x, 1.35, p.z);
      const tp = targetPoint(p.targetId);
      const hit = Math.hypot(p.x - tp.x, p.z - tp.z) < 0.62;
      if (hit) strikeTarget(p.targetId, p.dmg, p.x - p.vx * 0.1, p.z - p.vz * 0.1);
      if (hit || p.ttl <= 0 || Math.abs(p.x) > cfg.bounds.x + 1 || Math.abs(p.z) > cfg.bounds.z + 1) {
        fxRoot.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose();
        projectiles.splice(i, 1);
      }
    }
  }

  function removeTelegraphMeshes(tg) {
    fxRoot.remove(tg.ringMesh); fxRoot.remove(tg.innerRing); if (tg.lineMesh) fxRoot.remove(tg.lineMesh);
    if (tg.kind !== 'line') { tg.ringMesh.geometry.dispose(); tg.ringMesh.material.dispose(); tg.innerRing.geometry.dispose(); tg.innerRing.material.dispose(); }
  }

  function updateTelegraphs(dt) {
    for (let i = telegraphs.length - 1; i >= 0; i--) {
      const tg = telegraphs[i];
      tg.t += dt;
      const k = clamp(tg.t / tg.dur, 0, 1);
      if (tg.kind === 'circle') {
        tg.ringMesh.rotation.z += dt * 1.4;
        tg.ringMesh.material.opacity = 0.55 + 0.45 * Math.sin(tg.t * 14);
        tg.innerRing.material.opacity = 0.16 + 0.3 * k;
        tg.ringMesh.scale.setScalar(tg.radius * (1.08 - 0.08 * k));
      } else if (tg.kind === 'line') {
        tg.ringMesh.material.opacity = 0.55 + 0.35 * Math.sin(tg.t * 16);
        if (tg.lineMesh) tg.lineMesh.material.opacity = 0.24 + 0.22 * k + Math.sin(tg.t * 12) * 0.08;
      }
      if (!tg.exploded && tg.t >= tg.dur) {
        if (tg.kind === 'circle' || tg.kind === 'line') explodeTelegraph(tg);
        else removeTelegraphMeshes(tg);
      }
      const ttl = tg.kind === 'line' ? tg.dur + 0.12 : tg.dur + 0.08;
      if (tg.t >= ttl) {
        if (tg.kind !== 'sweep') removeTelegraphMeshes(tg);
        telegraphs.splice(i, 1);
      }
    }
  }

  /* ── 플레이어 업데이트 ─────────────────────────────── */
  function updatePlayer(dt) {
    if (!rt) return;
    // 마나 재생
    rt.mp = Math.min(rt.maxMp, rt.mp + dt * 3.2);
    const st = rt.stats;
    const inp = inputVec();
    let mx = 0, mz = 0;
    // 긴급 구르기 회피 중 — 이동 조작을 잠시 잠그고 굴러간다
    if (roll) {
      roll.t += dt;
      const k = clamp(roll.t / DODGE_DUR, 0, 1);
      const step = (DODGE_DIST / DODGE_DUR) * dt * (1 - k * 0.35);
      playerObj.x = clamp(playerObj.x + roll.dx * step, -cfg.bounds.x + 0.6, cfg.bounds.x - 0.6);
      playerObj.z = clamp(playerObj.z + roll.dz * step, -cfg.bounds.z + 0.6, cfg.bounds.z - 0.6);
      if (player.root) player.root.rotation.x = -k * Math.PI * 1.8;
      if (k >= 1) { roll = null; if (player.root) player.root.rotation.x = 0; }
      player.group.position.set(playerObj.x, 0, playerObj.z);
      return;
    }
    // 대시 중
    if (dash) {
      dash.t += dt;
      const k = clamp(dash.t / dash.dur, 0, 1);
      const step = (dash.total / dash.dur) * dt;
      playerObj.x = clamp(playerObj.x + dash.dx * step, -cfg.bounds.x + 0.6, cfg.bounds.x - 0.6);
      playerObj.z = clamp(playerObj.z + dash.dz * step, -cfg.bounds.z + 0.6, cfg.bounds.z - 0.6);
      // 돌진 경로 피해
      for (const en of enemies) {
        if (!en.alive || dash.hit.has(en.id)) continue;
        if (Math.hypot(en.x - playerObj.x, en.z - playerObj.z) < en.radius + 1.0) {
          dash.hit.add(en.id);
      burst(playerObj.x + (dash.dx) * 0.9, 0.8, playerObj.z + (dash.dz) * 0.9, 4, curHeroClass === 'rogue' ? 0x9a6bff : 0xffd27a, { size: 0.2, speed: 2, ttl: 0.3 });
          damageEnemy(en, (dash.mult || 1.3) * Rules.attackBuff(rt, time), { source: 'charge' });
        }
      }
      burst(playerObj.x, 0.5, playerObj.z, 3, 0xffd27a, { size: 0.2, speed: 2, ttl: 0.3 });
      if (k >= 1) dash = null;
    } else if (inp.mag > 0.08) {
      // 키·조이스틱 이동
      clickTarget = null; moveTarget = null;
      mx = inp.x; mz = inp.z;
      setFacing(mx, mz);
    } else if (clickTarget && clickTarget.alive) {
      // 클릭 추적
      const dx = clickTarget.x - playerObj.x, dz = clickTarget.z - playerObj.z;
      const d = Math.hypot(dx, dz);
      setFacing(dx, dz);
      const reach = 1.75 + clickTarget.radius;
      if (d > reach) { mx = dx / d; mz = dz / d; }
      else if (Rules.canCast(rt, 'attack', time).ok) cast('attack');
    } else if (moveTarget) {
      const dx = moveTarget.x - playerObj.x, dz = moveTarget.z - playerObj.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.25) { mx = dx / d; mz = dz / d; setFacing(dx, dz); } else moveTarget = null;
    } else if (attackHeld) {
      // 스페이스/공격 버튼 — 가장 가까운 적을 향해 베기
      let near = null, nd = 3.0;
      for (const en of enemies) {
        if (!en.alive) continue;
        const d = Math.hypot(en.x - playerObj.x, en.z - playerObj.z) - en.radius;
        if (d < nd) { nd = d; near = en; }
      }
      if (near) {
        setFacing(near.x - playerObj.x, near.z - playerObj.z);
        if (Rules.canCast(rt, 'attack', time).ok) cast('attack');
      }
    }
    if (mx || mz) {
      const speed = st.moveSpeed * (playerObj.anim.atk > 0 ? 0.72 : 1) * (playerObj.anim.whirl > 0 ? 0.55 : 1) * (playerObj.anim.smash > 0 ? 0.3 : 1);
      const pos = { x: playerObj.x + mx * speed * dt, z: playerObj.z + mz * speed * dt };
      clampToArena(pos, 0.55);
      playerObj.x = pos.x; playerObj.z = pos.z;
      playerObj.walk += dt * 9.5;
    }
    // 속도 관성(피격 넉백)
    if (Math.abs(playerObj.vx) > 0.01 || Math.abs(playerObj.vz) > 0.01) {
      const pos = { x: playerObj.x + playerObj.vx * dt, z: playerObj.z + playerObj.vz * dt };
      clampToArena(pos, 0.55);
      playerObj.x = pos.x; playerObj.z = pos.z;
      playerObj.vx *= Math.pow(0.02, dt); playerObj.vz *= Math.pow(0.02, dt);
    }
    // 애니메이션 타이머
    for (const k of ['atk', 'whirl', 'smash', 'dash', 'roar', 'hurt']) {
      if (playerObj.anim[k] > 0) playerObj.anim[k] = Math.max(0, playerObj.anim[k] - dt);
    }
    applyPlayerPose(dt, mx || mz);
    // 카메라·조명
    player.group.position.set(playerObj.x, 0, playerObj.z);
    player.group.rotation.y = Math.atan2(playerObj.faceX, playerObj.faceZ);
    playerLight.position.set(playerObj.x, 2.3, playerObj.z);
    // 버프/보호막 표시
    const buffed = rt.buffUntil > time;
    player.aura.material.opacity = buffed ? 0.55 + Math.sin(time * 8) * 0.15 : 0;
    player.edgeMat.opacity = playerObj.anim.whirl > 0 || playerObj.anim.smash > 0 ? 0.85 : buffed ? 0.45 : 0.0;
    const shielded = rt.shield > 0 && rt.shieldUntil > time;
    player.shieldBubble.material.opacity = shielded ? 0.35 + Math.sin(time * 6) * 0.08 : 0;
    if (!shielded) rt.shield = 0;
    // 포탈 진입 (층 클리어 후)
    if (portalGroup && portalActive) {
      const pd = Math.hypot(playerObj.x - cfg.portal.x, playerObj.z - cfg.portal.z);
      if (pd < 1.15 && !portalConsumed) {
        portalConsumed = true;
        onIntent({ type: 'DUNGEON_DESCEND' });
      }
    }
  }
  let portalConsumed = false;

  function applyPlayerPose(dt, moving) {
    const a = playerObj.anim;
    const sw = moving ? Math.sin(playerObj.walk) * 0.55 : Math.sin(time * 1.6) * 0.04;
    player.legL.rotation.x = sw; player.legR.rotation.x = -sw;
    player.root.position.y = moving ? Math.abs(Math.sin(playerObj.walk)) * 0.045 : Math.sin(time * 1.8) * 0.015;
    // 망토 흔들림
    player.cape.rotation.x = 0.14 + Math.sin(time * 3.2) * 0.04 + (moving ? 0.16 : 0);
    // 팔·검
    let armR = -0.25, swordX = -0.35, rootY = 0;
    if (a.atk > 0) {
      const k = 1 - a.atk / 0.28; // 0→1
      const sw2 = Math.sin(k * Math.PI);
      armR = -0.25 - sw2 * 1.9;
      swordX = -0.35 - sw2 * 1.5;
      rootY = -sw2 * 0.5;
    }
    if (a.whirl > 0) {
      const k = 1 - a.whirl / 0.62;
      player.root.rotation.y = k * Math.PI * 2 * 1.5;
      armR = -1.35;
      swordX = -1.3;
    } else {
      player.root.rotation.y = lerp(player.root.rotation.y % (Math.PI * 2), 0, Math.min(1, dt * 14));
      if (Math.abs(player.root.rotation.y) < 0.05) player.root.rotation.y = 0;
    }
    if (a.smash > 0) {
      const k = 1 - a.smash / 0.42;
      const up = k < 0.55 ? k / 0.55 : 1 - (k - 0.55) / 0.45;
      armR = -0.25 - up * 2.7;
      swordX = -0.35 - up * 1.6;
    }
    if (a.dash > 0) {
      armR = -1.5; player.root.position.y = 0.05;
    }
    if (a.roar > 0) {
      const k = 1 - a.roar / 0.6;
      const up = Math.sin(Math.min(1, k * 1.6) * Math.PI);
      armR = -0.25 - up * 1.4; player.armL.rotation.x = -up * 1.4;
    } else {
      player.armL.rotation.x = lerp(player.armL.rotation.x, 0, Math.min(1, dt * 10));
    }
    if (a.hurt > 0) rootY += Math.sin((1 - a.hurt / 0.25) * Math.PI) * 0.12;
    player.armR.rotation.x = lerp(player.armR.rotation.x, armR, Math.min(1, dt * 26));
    player.sword.rotation.x = lerp(player.sword.rotation.x, swordX, Math.min(1, dt * 26));
    player.root.rotation.x = lerp(player.root.rotation.x, rootY, Math.min(1, dt * 20));
  }

  /* ── tickQueue / 페이드 이펙트 ─────────────────────── */
  function updateTickQueue() {
    for (let i = tickQueue.length - 1; i >= 0; i--) {
      if (time >= tickQueue[i].at) {
        const fn = tickQueue[i].fn;
        tickQueue.splice(i, 1);
        fn();
      }
    }
  }

  /* ── 루프 ──────────────────────────────────────────── */
  function update(dt) {
    time += dt;
    updatePlayer(dt);
    updateAllies(dt);
    updateAllyShots(dt);
    updateEnemies(dt);
    updateProjectiles(dt);
    updateTelegraphs(dt);
    updateTickQueue();
    updateParticles(dt);
    updateArcFx(dt);
    // 불꽃·횃불 깜빡임
    for (const fl of flameSprites) {
      const s = fl.userData.scale * (0.9 + Math.sin(time * 9 + fl.userData.seed) * 0.09 + Math.sin(time * 23 + fl.userData.seed * 2) * 0.05);
      fl.scale.set(s * 0.95, s * 1.25, 1);
      fl.position.y = fl.userData.baseY + Math.sin(time * 7 + fl.userData.seed) * 0.04;
    }
    for (const tl of torchLights) tl.light.intensity = tl.base * (0.86 + Math.sin(time * 8.5 + tl.seed) * 0.1 + Math.sin(time * 19 + tl.seed) * 0.05);
    if (lavaTex && lavaMesh) { lavaTex.offset.x = (time * 0.012) % 1; lavaTex.offset.y = (time * 0.008) % 1; }
    for (const f of flashLights) { if (f.light.intensity > 0) { f.t += dt; const k = f.t / f.ttl; if (k >= 1) f.light.intensity = 0; else f.light.intensity *= Math.pow(0.03, dt); } }
    // 루프 — 거점 마을 연출 (룬 서클 회전 · 굴뚝연기)
    if (floorGroup && floorGroup.userData.runeMesh) floorGroup.userData.runeMesh.rotation.z += dt * 0.12;
    if (floorGroup && floorGroup.userData.smoke) {
      for (const sp of floorGroup.userData.smoke) {
        const u = sp.userData; u.t += dt * u.speed;
        const k = (u.t % 1 + 1) % 1;
        sp.position.set(u.x + Math.sin(time * 0.8 + u.t * 4) * 0.25 * k, u.baseY + k * 3.2, u.z + Math.cos(time * 0.6 + u.t * 3) * 0.2 * k);
        const sc = 0.55 + k * 1.9; sp.scale.set(sc, sc, 1);
        sp.material.opacity = Math.min(1, k * 6) * (1 - k) * 0.42;
      }
    }
    if (villagePortal) {
      const ud = villagePortal.userData;
      ud.vr1.rotation.z += dt * 1.4; ud.vr2.rotation.z -= dt * 2.2;
      ud.core.scale.y = 1.7 + Math.sin(time * 3.2) * 0.12;
      ud.beam.material.opacity = 0.6 + Math.sin(time * 4) * 0.15;
      if (vr() < dt * 14) spawnParticle(vrange(-1.2, 1.2), 0.2, -8.5 + vrange(-1.2, 1.2), vr() < 0.5 ? 0xa64dff : 0xff3a5a, 0.26, 0.5, 1.1, { elev: 1.9, grav: -0.4 });
    }
    if (villageNpcs.length) {
      for (const n of villageNpcs) {
        if (n.pause > 0) { n.pause -= dt; continue; }
        const [tx, tz] = n.wp[n.wpi];
        const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
        if (d < 0.15) { n.wpi = (n.wpi + 1) % n.wp.length; n.pause = 0.8 + vr() * 1.6; continue; }
        n.x += (dx / d) * n.speed * dt; n.z += (dz / d) * n.speed * dt;
        n.walk += dt * 6.5;
        n.group.position.set(n.x, 0, n.z);
        n.group.rotation.y = Math.atan2(dx, dz);
        const sw = Math.sin(n.walk) * 0.5;
        n.legL.rotation.x = sw; n.legR.rotation.x = -sw;
        n.body.position.y = Math.abs(Math.sin(n.walk)) * 0.03;
      }
    }
    if (cfg.isVillage && !frozen) {
      let near = null;
      for (const f of villageFacilities) {
        const d = Math.hypot(playerObj.x - f.x, playerObj.z - f.z);
        f.near = d <= f.r + 1.35;
        if (f.near) near = f.id;
      }
      villageNear = near;
    }
    // 포탈 회전·활성
    if (portalGroup) {
      if (portalActive) {
        portalGroup.visible = true;
        portalRing.rotation.z += dt * 2.2;
        portalBeam.material.opacity = 0.65 + Math.sin(time * 4) * 0.2;
        portalGroup.userData.light.intensity = 3.5;
        playerLight.intensity = 1.35;
      } else portalGroup.visible = false;
    }
    // 드롭 오브젝트 보빙·라벨 투영
    for (const d of dropObjs.values()) {
      d.t += dt;
      if (d.itemMesh) { d.itemMesh.rotation.y += dt * 1.8; d.itemMesh.position.y = 0.62 + Math.sin(d.t * 2.4) * 0.12; }
      d.beam.material.opacity = (d.grade === 'legendary' ? 0.85 : 0.55) + Math.sin(d.t * 5) * 0.12;
      if (d.grade === 'legendary' && vr() < dt * 22) spawnParticle(d.x + vrange(-0.35, 0.35), 0.2, d.z + vrange(-0.35, 0.35), 0xff8a2a, 0.24, 0.6, 0.7, { tex: TEX.flame, elev: 1.8, grav: -0.2 });
      if (d.labelEl) {
        const sc = projectToScreen(d.x, (d.grade === 'legendary' ? 2.9 : 2.2) + Math.sin(d.t * 2) * 0.07, d.z);
        if (sc.visible) {
          d.labelEl.style.transform = `translate(-50%,-100%) translate(${sc.x.toFixed(1)}px, ${sc.y.toFixed(1)}px)`;
          d.labelEl.style.opacity = '1';
        } else d.labelEl.style.opacity = '0';
      }
    }
    // 플로팅 숫자 투영
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt;
      const k = f.t / f.ttl;
      if (k >= 1) { clearNode(f.el); floats.splice(i, 1); continue; }
      f.pos.y += dt * (0.9 - k * 0.4);
      const sc = projectToScreen(f.pos.x, f.pos.y, f.pos.z);
      f.el.style.transform = `translate(-50%,-50%) translate(${sc.x.toFixed(1)}px, ${sc.y.toFixed(1)}px) scale(${(0.8 + Math.min(1, k * 5) * 0.25).toFixed(2)})`;
      f.el.style.opacity = String(k > 0.6 ? Math.max(0, 1 - (k - 0.6) / 0.4) : 1);
    }
    // 카메라 — 부드러운 추적 + 약간의 시선 선행 (거점 마을은 마을 중심을 함께 본다)
    const leadX = playerObj.faceX * 1.3, leadZ = playerObj.faceZ * 1.3 - 0.6;
    const tx = cfg.isVillage ? playerObj.x * 0.55 : playerObj.x + leadX;
    const tz = cfg.isVillage ? playerObj.z * 0.42 - 0.8 : playerObj.z + leadZ + 0.8;
    camTarget.x = lerp(camTarget.x, tx, Math.min(1, dt * 3.2));
    camTarget.z = lerp(camTarget.z, tz, Math.min(1, dt * 3.2));
    const camH = cfg.isBoss ? 19.5 : cfg.isVillage ? 21.5 : 16.2, camD = cfg.isBoss ? 15.0 : cfg.isVillage ? 18.0 : 12.6;
    camPos.x = lerp(camPos.x, camTarget.x, Math.min(1, dt * 3.2));
    camPos.z = lerp(camPos.z, camTarget.z + camD, Math.min(1, dt * 3.2));
    camPos.y = lerp(camPos.y, camH, Math.min(1, dt * 2.5));
    if (shake > 0) {
      shake = Math.max(0, shake - dt * 1.8);
      const s = reduced ? 0 : shake * 0.35;
      camera.position.set(camPos.x + Math.sin(time * 61) * s, camPos.y + Math.cos(time * 53) * s, camPos.z + Math.sin(time * 47) * s);
    } else {
      camera.position.copy(camPos);
    }
    camera.lookAt(camTarget.x, 1.0, camTarget.z - 0.6);
  }

  function makeHudSnapshot() {
    const bossAlive = boss && boss.alive;
    const cds = {};
    for (const sk of [...classList, Rules.DUNGEON_SKILLS[0], Rules.DUNGEON_SKILLS[5], Rules.MANA_POTION]) {
      const until = rt && rt.cds ? rt.cds[sk.id] || 0 : 0;
      cds[sk.id] = sk.cd > 0 ? clamp((until - time) / sk.cd, 0, 1) : 0;
    }
    const target = (lastHitTarget && time - lastHitT < 4 && lastHitTarget.alive) ? lastHitTarget : null;
    const run = lastState && lastState.rpg && lastState.rpg.dungeon ? lastState.rpg.dungeon.activeRun : null;
    const party = [{ id: 'asel', name: '아셀', role: '길드장 · 전사', hp: rt ? Math.max(0, Math.round(rt.hp)) : 0, maxHp: rt ? rt.maxHp : 1, alive: !died, color: '#c8322a' }];
    for (const a of allies) {
      party.push({ id: a.id, name: a.name, role: (a.spec && a.spec.role) || (a.id === 'lia' ? '원거리 · 약점 간파' : '전위 탱커'), hp: Math.max(0, Math.round(a.hp)), maxHp: a.maxHp, alive: a.alive, ai: a.ai, story: !!(a.spec && a.spec.story), icon: a.spec ? a.spec.icon : null, color: a.id === 'lia' ? '#4a7fd8' : a.id === 'korban' ? '#c9a44a' : '#b07ad8' });
    }
    return {
      hp: rt ? Math.round(rt.hp) : 0, maxHp: rt ? rt.maxHp : 1,
      mp: rt ? Math.round(rt.mp) : 0, maxMp: rt ? rt.maxMp : 1,
      cds, potions: rt ? { ...rt.potions } : { hp: 0, mp: 0 },
      buff: rt && rt.buffUntil > time ? Math.ceil(rt.buffUntil - time) : 0,
      shield: rt && rt.shield > 0 && rt.shieldUntil > time ? Math.round(rt.shield) : 0,
      party,
      floor: cfg.floor, floorId: cfg.id, floorName: cfg.name, floorEn: cfg.en, theme: cfg.theme, isBoss: cfg.isBoss,
      kills: run ? run.killed : 0, clearTarget: Rules.floorClearTarget(cfg.floor),
      floorCleared: !!(run && run.floorCleared), portalActive,
      bossDefeated: !!(run && run.bossDefeated), victory: !!(run && run.victory), defeated: !!(run && run.defeated),
      boss: bossAlive ? { hpPct: boss.hp / boss.maxHp, hp: Math.round(boss.hp), maxHp: boss.maxHp, enraged: boss.enraged } : null,
      target: target ? { en: target.def.en, ko: target.def.ko, lvl: target.def.lvl, hpPct: target.hp / target.maxHp, elite: !!target.def.elite, boss: !!target.def.boss } : null,
      minimap: {
        bounds: cfg.bounds, floor: cfg.floor,
        player: { x: playerObj.x, z: playerObj.z, fx: playerObj.faceX, fz: playerObj.faceZ },
        enemies: enemies.filter((e) => e.alive).map((e) => ({ x: e.x, z: e.z, type: e.type, boss: !!e.def.boss, elite: !!e.def.elite })),
        drops: [...dropObjs.values()].map((d) => ({ x: d.x, z: d.z, grade: d.grade })),
        portal: cfg.portal ? { x: cfg.portal.x, z: cfg.portal.z, active: portalActive } : null,
      },
      isVillage: !!cfg.isVillage,
      villageNear,
      village: cfg.isVillage ? villageFacilities.map((f) => ({ id: f.id, name: f.name, sub: f.sub, icon: f.icon, hint: f.hint, x: f.x, z: f.z, y: f.y, near: f.near })) : null,
      enemiesAlive: enemies.filter((e) => e.alive).length,
      dropsOnGround: dropObjs.size,
      frozen, died, time,
    };
  }

  function frame(now) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000 || 0.016));
    lastT = now;
    frames += 1;
    if (rt) {
      if (!frozen) update(dt);
      else {
        // 얼어붙은 상태(승리/패배/일시정지)에서도 연출은 조용히 돈다
        time += dt * 0.4;
        updateParticles(dt * 0.5);
        updateArcFx(dt * 0.5);
      }
      // HUD 스냅샷 (약 15Hz)
      hudTimer += dt;
      if (hudTimer >= 0.066) { hudTimer = 0; onHud(makeHudSnapshot()); }
    }
    renderFrame();
    renders += 1;
  }

  /* ── 상태 동기화(스토어 → 엔진) ─────────────────────── */
  function syncState(state) {
    lastState = state;
    const dg = state && state.rpg && state.rpg.dungeon;
    const run = dg ? dg.activeRun : null;
    if (!run || state.phase !== 'DUNGEON') return;
    const ps = Rules.playerStats(state);
    const clsNow = ps.heroClass || 'warrior';
    if (clsNow !== curHeroClass || !classList.length) applyHeroClass(clsNow);
    const key = [ps.maxHp, ps.maxMp, ps.atk, ps.def, Math.round(ps.crit * 1000), Math.round(ps.moveSpeed * 100), clsNow].join('|');
    if (!rt || key !== statsKey) {
      statsKey = key;
      if (!rt || !currentRunId) rt = Rules.createRuntime(ps); else Rules.refreshRuntimeStats(rt, ps);
      stats = ps;
    }
    if (currentRunId !== run.id) {
      currentRunId = run.id;
      currentFloor = run.floor;
      buildFloorFor(run.floor, { fullReset: true });
      rt = Rules.createRuntime(ps);
      portalConsumed = false;
      portalActive = false;
    } else if (currentFloor !== run.floor) {
      currentFloor = run.floor;
      if (rt) {
        rt.hp = Math.min(rt.maxHp, Math.round(rt.hp + rt.maxHp * 0.3));
        rt.mp = Math.min(rt.maxMp, Math.round(rt.mp + rt.maxMp * 0.5));
        rt.potions = { hp: Rules.POTION_CHARGES, mp: Rules.POTION_CHARGES };
        rt.cds = {}; rt.buffUntil = 0; rt.shield = 0; rt.shieldUntil = 0;
      }
      buildFloorFor(run.floor, { keepRuntime: true });
      portalConsumed = false;
      portalActive = false;
    }
    // 층 클리어 → 포탈 열림
    const shouldPortal = !!(run.floorCleared && cfg.portal && !run.victory && !run.defeated);
    if (shouldPortal && !portalActive) {
      portalActive = true;
      if (portalGroup && cfg.portal) {
        portalGroup.visible = true;
        spawnRing(cfg.portal.x, cfg.portal.z, 2.0, 0x59c8ff, 0.6);
        burst(cfg.portal.x, 1.2, cfg.portal.z, 16, 0x7fd4ff, { size: 0.3, speed: 3, ttl: 0.7, grav: -1 });
      }
      onSfx('portal');
      floatText(cfg.portal.x, 2.6, cfg.portal.z, '심연의 포탈이 열렸다', 'portal');
    }
    // 드롭 동기화
    syncDrops(run);
    // 승리/패배 시 정지
    if (run.victory || run.defeated) frozen = true;
    else if (!died) frozen = false;
  }

  function enter(state) {
    active = true;
    if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
    resize();
    syncState(state);
  }
  function leave() {
    active = false;
    cancelAnimationFrame(raf); raf = 0;
    for (const f of floats) clearNode(f.el); floats.length = 0;
    for (const d of dropObjs.values()) clearNode(d.labelEl);
  }

  /* ── 디버그·QA ─────────────────────────────────────── */
  function debug() {
    return {
      active, frozen, died, floor: cfg.floor, floorId: cfg.id, theme: cfg.theme, heroClass: curHeroClass, classSkills: classList.map((s) => s.id), fallbackBasic: basicFallback, invuln: +(Math.max(0, (playerObj.invuln || 0) - time)).toFixed(2), rolling: !!roll, dodgeReady: +(Math.max(0, dodgeReadyAt - time)).toFixed(2),
      runId: currentRunId, time: +time.toFixed(2), frames, renders,
      player: { x: +playerObj.x.toFixed(2), z: +playerObj.z.toFixed(2), hp: rt ? rt.hp : 0, mp: rt ? Math.round(rt.mp) : 0, maxHp: rt ? rt.maxHp : 0, maxMp: rt ? rt.maxMp : 0, faceX: +playerObj.faceX.toFixed(2), faceZ: +playerObj.faceZ.toFixed(2) },
      enemies: enemies.map((e) => ({ id: e.id, type: e.type, x: +e.x.toFixed(2), z: +e.z.toFixed(2), hp: e.hp, maxHp: e.maxHp, alive: e.alive, enraged: e.enraged, aiState: e.aiState, targetId: e.targetId, marked: +(e.marked || 0).toFixed(1) })),
      allies: allies.map((a) => ({ id: a.id, hp: Math.round(a.hp), maxHp: a.maxHp, alive: a.alive, ai: a.ai, block: +Math.max(0, a.block).toFixed(2), x: +a.x.toFixed(2), z: +a.z.toFixed(2), healCd: +Math.max(0, a.healCd).toFixed(1) })),
      alive: enemies.filter((e) => e.alive).length, total: enemies.length,
      drops: [...dropObjs.values()].map((d) => ({ x: +d.x.toFixed(2), z: +d.z.toFixed(2), grade: d.grade, itemId: d.itemId })),
      portal: cfg.portal ? { ...cfg.portal, active: portalActive } : null,
      boss: boss ? { hp: boss.hp, maxHp: boss.maxHp, alive: boss.alive, enraged: boss.enraged, aiState: boss.aiState, windup: +(boss.windup || 0).toFixed(2), windupKind: boss.windupKind, actionCd: +(boss.actionCd || 0).toFixed(2), chargeCd: +(boss.chargeCd || 0).toFixed(2), recovery: +(boss.recovery || 0).toFixed(2), x: +boss.x.toFixed(2), z: +boss.z.toFixed(2), raidPhase: boss.raidPhase || 1, raidPattern: boss.raidPattern || null, elapsedT: +(boss.elapsedT || 0).toFixed(1) } : null,
      telegraphs: telegraphs.length,
      stats: stats ? { ...stats, gear: undefined } : null,
      rt: rt ? { cds: { ...rt.cds }, potions: { ...rt.potions }, buffLeft: Math.max(0, +(rt.buffUntil - time).toFixed(1)), shield: rt.shield, hp: rt.hp, mp: Math.round(rt.mp), flaskKills: rt.flaskKills || 0 } : null,
      cds: makeHudSnapshot().cds,
    };
  }

  const api = {
    get active() { return active; },
    get ready() { return true; },
    enter, leave, syncState, resize, cast, dodge,
    debug,
    setMove(x, z) { joy = { x: clamp(+x || 0, -1, 1), z: clamp(+z || 0, -1, 1) }; },
    setAttackHeld(v) { attackHeld = !!v; },
    setPlayerPos(x, z) { playerObj.x = x; playerObj.z = z; playerObj.vx = 0; playerObj.vz = 0; },
    setFrozen(v) { frozen = !!v; },
    /** QA: 렌더 없이 게임 시간을 진행(헤드리스 SwiftShader 저프레임 대응) */
    simulate(sec) { const n = Math.min(600, Math.round((+sec || 0) * 60)); for (let i = 0; i < n; i++) update(1 / 60); onHud(makeHudSnapshot()); return +time.toFixed(2); },
    // QA: 모든 살아 있는 적 처치(실제 처치 경로 → fsm DUNGEON_KILL)
    killAll() {
      let n = 0;
      for (const en of [...enemies]) { if (en.alive) { damageEnemy(en, 999, { source: 'debug' }); n += 1; } }
      return n;
    },
    hurtBossTo(pct) { if (boss && boss.alive) { boss.hp = Math.max(1, Math.round(boss.maxHp * pct)); if (pct <= Rules.BOSS_ENRAGE_PCT) { /* 광폭화 트리거는 update에서 */ } return boss.hp; } return 0; },
    damagePlayer(raw) { hurtPlayer(raw); },
    pickupDrop(dropId) { onIntent({ type: 'DUNGEON_PICKUP', dropId }); },
    onHudUpdate: null,
    project(x, y, z) { return projectToScreen(x, y, z); },
    interactNearest() { if (villageNear) { opts.onVillageInteract?.(villageNear); return villageNear; } return null; },
    villageNear() { return villageNear; },
    restAll() { if (rt) { rt.hp = rt.maxHp; rt.mp = rt.maxMp; rt.potions = { hp: Rules.POTION_CHARGES, mp: Rules.POTION_CHARGES }; rt.cds = {}; rt.shield = 0; rt.buffUntil = 0; for (const a of allies) { if (!a.alive) { a.alive = true; a.model.group.rotation.x = 0; } a.hp = a.maxHp; } spawnRing(playerObj.x, playerObj.z, 2.2, 0xffd27a, 0.6); burst(playerObj.x, 1.2, playerObj.z, 18, 0xffe0a0, { size: 0.26, speed: 2.6, ttl: 0.8, grav: -1.5 }); return true; } return false; },
    refillPotions(kind) { if (!rt) return false; if (kind === 'hp') rt.potions.hp = Rules.POTION_CHARGES; else if (kind === 'mp') rt.potions.mp = Rules.POTION_CHARGES; else return false; burst(playerObj.x, 1.3, playerObj.z, 10, kind === 'hp' ? 0x5cff8a : 0x5aa8ff, { size: 0.22, speed: 2.2, ttl: 0.5, grav: -2 }); return true; },
    dispose() {
      leave();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      composer?.dispose?.();
      renderer.dispose();
    },
  };
  return api;
}
