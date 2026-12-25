// asset_tavern.js — 《다크 솔트》 마을 리모델링 에셋 1조 ② 붉은 등불 선술집 (Red Lantern Tavern)
// ─────────────────────────────────────────────────────────────────────────
// 독립 Three.js ES 모듈. 본체 dungeon3d.js에서 바로 import 해서 쓴다.
//
//   import { createTavern } from './asset_tavern.js';
//   const tavern = createTavern({ texUrl: new URL('./tex-tavern.png', import.meta.url).href });
//   floorGroup.add(tavern.group);      // 발바닥 Y=0, 정면 +Z, 중심 원점
//   // 매 프레임: tavern.update(timeSeconds, dtSeconds);
//   // await tavern.ready  (텍스처 로드 완료 — 안 기다려도 폴백 텍스처로 즉시 동작)
//   // 정리 시: tavern.dispose()
//
// 디자인: town-ref-1-diablo.png · town-ref-2-wartales.png 의 어두운 고딕 목조+석조 양식 —
//         1층 석조 기단 + 2층 내민(제티) 반목조(크림 회벽 + 검은 참나무 골조) 길드 여관,
//         뾰족한 슬레이트 박공지붕·도미 창·석조 굴뚝(연기), 호박빛 다이아 격자 창문,
//         붉은 등불 2개·아치 참나무 문·황금 술잔 간판(흔들림 훅), 술통·벤치 탁자·장작·담쟁이.
// 텍스처: tex-tavern.png(컨셉 원화 → 매달린 술잔 간판에 크롭 매핑), mat-slate/stone/plaster/cobble/wood.png(재질 타일).
// 규칙: Math.random 금지(시드 PRNG), 전역 상태 없음, 라이트는 인스턴스 내부에만 존재.
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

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
  t.anisotropy = 8;
  return t;
}

/* ── 절차 FX 텍스처 ──────────────────────────────────────── */
function glowRadialTex(inner = 'rgba(255,238,214,1)', mid = 'rgba(255,120,70,0.55)', outer = 'rgba(255,50,20,0)') {
  return canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner); g.addColorStop(0.42, mid); g.addColorStop(1, outer);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function glowWarmTex() {
  return glowRadialTex('rgba(255,246,220,1)', 'rgba(255,170,74,0.55)', 'rgba(255,90,10,0)');
}

function flameTex() {
  return canvasTex(128, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w / 2, h * 0.03);
    ctx.bezierCurveTo(w * 0.86, h * 0.42, w * 0.88, h * 0.74, w / 2, h * 0.97);
    ctx.bezierCurveTo(w * 0.12, h * 0.74, w * 0.14, h * 0.42, w / 2, h * 0.03);
    ctx.closePath(); ctx.clip();
    const g = ctx.createRadialGradient(w / 2, h * 0.72, 2, w / 2, h * 0.55, w * 0.62);
    g.addColorStop(0, 'rgba(255,252,228,1)');
    g.addColorStop(0.24, 'rgba(255,214,132,0.95)');
    g.addColorStop(0.55, 'rgba(255,120,50,0.72)');
    g.addColorStop(1, 'rgba(210,44,16,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.restore();
  });
}

function smokeTex() {
  const r = makeRng(0x51a7e);
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 16; i += 1) {
      const cx = w * (0.28 + r() * 0.44), cy = h * (0.3 + r() * 0.4), rad = w * (0.14 + r() * 0.2);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, 'rgba(200,206,222,0.16)');
      g.addColorStop(1, 'rgba(180,188,205,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'destination-in';
    const m = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.72, 'rgba(0,0,0,0.85)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = m; ctx.fillRect(0, 0, w, h);
  });
}

/* 호박빛 다이아몬드 격자 유리창 */
function latticeWindowTex() {
  return canvasTex(256, 384, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h * 0.52, 8, w / 2, h * 0.52, h * 0.62);
    g.addColorStop(0, '#fff3bc'); g.addColorStop(0.34, '#ffc35e'); g.addColorStop(0.72, '#dd7a24'); g.addColorStop(1, '#7a3310');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const r = makeRng(0x3c1d);
    for (let i = 0; i < 26; i += 1) {
      ctx.fillStyle = `rgba(255,236,170,${0.08 + r() * 0.16})`;
      ctx.beginPath(); ctx.arc(r() * w, r() * h, 3 + r() * 9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(14, 14, w - 28, h - 28); ctx.clip();
    ctx.strokeStyle = 'rgba(34,18,8,0.94)'; ctx.lineWidth = 7;
    for (let k = -h; k < w + h; k += 46) {
      ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + h, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k + h, 0); ctx.lineTo(k, h); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#22110a';
    ctx.fillRect(w / 2 - 9, 0, 18, h);
    ctx.fillRect(0, h * 0.5 - 8, w, 16);
    ctx.strokeStyle = '#1b0d06'; ctx.lineWidth = 28; ctx.strokeRect(0, 0, w, h);
    ctx.strokeStyle = '#4a2c16'; ctx.lineWidth = 6; ctx.strokeRect(15, 15, w - 30, h - 30);
  });
}

/* 아치 참나무 문 — 세로 판재 + 철제 띠 + 고리 손잡이 */
function oakDoorTex() {
  return canvasTex(256, 384, (ctx, w, h) => {
    ctx.fillStyle = '#33220f'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i += 1) {
      const x = i * w / 5;
      const g = ctx.createLinearGradient(x, 0, x + w / 5, 0);
      g.addColorStop(0, '#241708'); g.addColorStop(0.45, '#4b3219'); g.addColorStop(0.8, '#3a2613'); g.addColorStop(1, '#21150a');
      ctx.fillStyle = g; ctx.fillRect(x + 2, 0, w / 5 - 4, h);
    }
    // 나뭇결
    const r = makeRng(0xd001);
    ctx.strokeStyle = 'rgba(20,12,5,0.35)'; ctx.lineWidth = 2;
    for (let i = 0; i < 26; i += 1) { const x = r() * w; ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x + 8, h * 0.3, x - 8, h * 0.6, x + 4, h); ctx.stroke(); }
    // 철제 띠 3줄
    for (const k of [0.16, 0.5, 0.84]) {
      ctx.fillStyle = '#181d26'; ctx.fillRect(0, h * k - 15, w, 30);
      ctx.fillStyle = 'rgba(120,132,150,0.5)'; ctx.fillRect(0, h * k - 15, w, 3);
      ctx.fillStyle = '#4b5361';
      for (let i = 0; i < 9; i += 1) { ctx.beginPath(); ctx.arc(16 + i * (w - 32) / 8, h * k, 4.5, 0, 7); ctx.fill(); }
    }
    // 고리 손잡이
    ctx.strokeStyle = '#12161d'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(w * 0.68, h * 0.56, 22, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#6a7384'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w * 0.68, h * 0.56, 22, -1.2, 1.2); ctx.stroke();
    ctx.fillStyle = '#20262f'; ctx.beginPath(); ctx.arc(w * 0.68, h * 0.56 - 24, 8, 0, 7); ctx.fill();
    // 세로 판재 이음매
    ctx.fillStyle = 'rgba(10,6,2,0.7)';
    for (let i = 1; i < 5; i += 1) ctx.fillRect(i * w / 5 - 1.5, 0, 3, h);
  });
}

/* 폴백 재질 텍스처(텍스처 로드 실패 시에만 사용) */
function fallbackMatTex(base, accent) {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const r = makeRng(0x9e3779b1);
    for (let i = 0; i < 700; i += 1) {
      ctx.fillStyle = `rgba(${accent},${0.04 + r() * 0.12})`;
      ctx.fillRect(r() * w, r() * h, 2 + r() * 26, 2 + r() * 8);
    }
  });
}

export const TAVERN_SPEC = Object.freeze({
  id: 'tavern',
  name: '붉은 등불 선술집',
  version: 1,
  width: 8.8,
  depth: 6.5,
  height: 9.45,
  footprintRadius: 5.5,
  interact: { x: 2.0, y: 1.4, z: 2.9 },
  anchor: 'ground-center, front faces +Z, sole Y=0',
  textures: ['tex-tavern.png', 'mat-slate.png', 'mat-stone.png', 'mat-plaster.png', 'mat-cobble.png', 'mat-wood.png'],
  hooks: ['update(time, dt)', 'dispose()', 'ready(Promise)'],
});

export function createTavern(opts = {}) {
  const texUrl = opts.texUrl || new URL('./tex-tavern.png', import.meta.url).href;
  const matUrls = {
    slate: opts.slateUrl || new URL('./mat-slate.png', import.meta.url).href,
    stone: opts.stoneUrl || new URL('./mat-stone.png', import.meta.url).href,
    plaster: opts.plasterUrl || new URL('./mat-plaster.png', import.meta.url).href,
    cobble: opts.cobbleUrl || new URL('./mat-cobble.png', import.meta.url).href,
    wood: opts.woodUrl || new URL('./mat-wood.png', import.meta.url).href,
  };
  const rng = makeRng(0x7a3e21c5);
  const group = new THREE.Group();
  group.name = 'asset_tavern';
  group.userData.assetId = 'tavern';

  const geos = new Set();            // 공유 지오메트리(바지보드 등)도 dispose 시 정확히 1회만 해제
  const mats = [];
  const trackG = (g) => { geos.add(g); return g; };
  const trackM = (m) => { mats.push(m); return m; };

  let built = false;
  let textureLoaded = false;

  const loader = new THREE.TextureLoader();
  function loadTex(url, srgb = true) {
    return new Promise((resolve) => {
      loader.load(url, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = 8;
        resolve(t);
      }, undefined, () => resolve(null));
    });
  }

  const ready = Promise.all([
    loadTex(texUrl), loadTex(matUrls.slate), loadTex(matUrls.stone), loadTex(matUrls.plaster), loadTex(matUrls.cobble), loadTex(matUrls.wood),
  ]).then(([concept, slate, stone, plaster, cobble, wood]) => {
    textureLoaded = [slate, stone, plaster, cobble, wood].every(Boolean);
    if (!built) build({ concept, slate, stone, plaster, cobble, wood });
    return handle;
  });

  /* ── 공용 절차 텍스처 ──────────────────────────────────── */
  const glowRedTex = glowRadialTex();
  const glowTexWarm = glowWarmTex();
  const flameTexture = flameTex();
  const smokeTexture = smokeTex();
  const windowTexture = latticeWindowTex();
  const doorTexture = oakDoorTex();
  const placeholder = {
    slate: fallbackMatTex('#39414f', '190,205,230'),
    stone: fallbackMatTex('#565a66', '200,205,220'),
    plaster: fallbackMatTex('#b6a98e', '230,220,200'),
    cobble: fallbackMatTex('#4a4d55', '190,196,210'),
    wood: fallbackMatTex('#3c2a1a', '190,150,100'),
  };

  /* ── 빌드 본체 ─────────────────────────────────────────── */
  function build(T) {
    built = true;
    const tex = {
      slate: T.slate || placeholder.slate,
      stone: T.stone || placeholder.stone,
      plaster: T.plaster || placeholder.plaster,
      cobble: T.cobble || placeholder.cobble,
      wood: T.wood || placeholder.wood,
    };

    const stdMat = (baseTex, rx = 1, ry = 1, { bump = 0.035, ...rest } = {}) => {
      let map = null;
      if (baseTex) {
        map = baseTex.clone();
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.repeat.set(rx, ry);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
        map.needsUpdate = true;
      }
      const m = new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0.03, ...rest });
      if (map && bump > 0) { m.bumpMap = map; m.bumpScale = bump; }
      return trackM(m);
    };

    const mesh = (geo, material, parent = group) => {
      const ms = new THREE.Mesh(trackG(geo), material);
      ms.castShadow = true; ms.receiveShadow = true;
      parent.add(ms); return ms;
    };
    const box = (w, h, d, material, x, y, z, parent = group) => {
      const ms = mesh(new THREE.BoxGeometry(w, h, d), material, parent);
      ms.position.set(x, y, z); return ms;
    };
    const cyl = (rt, rb, h, material, x, y, z, seg = 12, parent = group) => {
      const ms = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material, parent);
      ms.position.set(x, y, z); return ms;
    };
    const cone = (r, h, material, x, y, z, seg = 8, parent = group) => {
      const ms = mesh(new THREE.ConeGeometry(r, h, seg), material, parent);
      ms.position.set(x, y, z); return ms;
    };
    const sphere = (r, material, x, y, z, seg = 12, parent = group) => {
      const ms = mesh(new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), material, parent);
      ms.position.set(x, y, z); return ms;
    };

    /* ── 재질 팔레트 ──────────────────────────────────────── */
    const M = {
      stone: (w, h, tint = 0xa4abbd) => stdMat(tex.stone, w / 2.7, h / 2.7, { color: tint, roughness: 0.96, bump: 0.06 }),
      stoneTrim: (w, h, tint = 0x8c93a5) => stdMat(tex.stone, w / 2.1, h / 2.1, { color: tint, roughness: 0.93, bump: 0.05 }),
      stoneDark: (w, h) => stdMat(tex.stone, w / 2.7, h / 2.7, { color: 0x5b6172, roughness: 0.98, bump: 0.06 }),
      plaster: (w, h, tint = 0xd8c9a6) => stdMat(tex.plaster, w / 2.3, h / 2.3, { color: tint, roughness: 0.94, bump: 0.03 }),
      slate: (w, h) => stdMat(tex.slate, w / 2.1, h / 2.1, { color: 0xafbdd6, roughness: 0.74, metalness: 0.1, bump: 0.05 }),
      wood: (w, h, tint = 0x8f6c4a) => stdMat(tex.wood, w / 1.8, h / 1.8, { color: tint, roughness: 0.9, bump: 0.04 }),
      timber: (w, h) => stdMat(tex.wood, w / 1.5, h / 1.5, { color: 0x40301f, roughness: 0.95, bump: 0.045 }),
      cobble: (w, h) => stdMat(tex.cobble, w / 2.4, h / 2.4, { color: 0x8e93a5, roughness: 0.86, bump: 0.07 }),
    };
    const ironM = trackM(new THREE.MeshStandardMaterial({ color: 0x2c3340, metalness: 0.82, roughness: 0.44, emissive: 0x05070b, emissiveIntensity: 0.35 }));
    const ironDark = trackM(new THREE.MeshStandardMaterial({ color: 0x1a1f28, metalness: 0.78, roughness: 0.55 }));
    const goldM = trackM(new THREE.MeshStandardMaterial({ color: 0xc79a48, metalness: 0.9, roughness: 0.32, emissive: 0x3a2408, emissiveIntensity: 0.55 }));
    const winMat = trackM(new THREE.MeshStandardMaterial({ color: 0x1a0d05, map: windowTexture, emissive: 0xffffff, emissiveMap: windowTexture, emissiveIntensity: 1.35, roughness: 0.62 }));
    const doorMat = trackM(new THREE.MeshStandardMaterial({ color: 0xffffff, map: doorTexture, roughness: 0.82 }));
    const lanternRedM = trackM(new THREE.MeshStandardMaterial({ color: 0xff7a4a, emissive: 0xff4a22, emissiveIntensity: 2.2, roughness: 0.4 }));
    const lanternWarmM = trackM(new THREE.MeshStandardMaterial({ color: 0xffc066, emissive: 0xffa040, emissiveIntensity: 2.8, roughness: 0.4 }));
    const leafM = trackM(new THREE.MeshStandardMaterial({ color: 0x1f3a1e, roughness: 0.95 }));
    const cavityM = trackM(new THREE.MeshBasicMaterial({ color: 0x090503 }));
    const smokeM = trackM(new THREE.MeshBasicMaterial({ map: smokeTexture, color: 0x9ca6ba, transparent: true, opacity: 0.34, depthWrite: false }));

    /* ── 박공 지붕 헬퍼 (용마루 Z축) ──────────────────────── */
    function mkGableRoof({ cx, cz, width, depth, baseY, rise, overhangX = 0.3, overhangZ = 0.34, thick = 0.18, trimMat = null, parent = group, ridgeMat = null }) {
      const hw = width / 2 + overhangX;
      const slopeLen = Math.hypot(hw, rise);
      const ang = Math.atan2(rise, hw);
      const dpt = depth + overhangZ * 2;
      const rg = new THREE.Group(); rg.position.set(cx, baseY, cz); parent.add(rg);
      const m = M.slate(slopeLen, dpt);
      const L = new THREE.Mesh(trackG(new THREE.BoxGeometry(slopeLen + 0.1, thick, dpt)), m);
      L.position.set(-hw / 2, rise / 2 + thick * 0.42, 0); L.rotation.z = ang; L.castShadow = true; L.receiveShadow = true; rg.add(L);
      const R = new THREE.Mesh(trackG(new THREE.BoxGeometry(slopeLen + 0.1, thick, dpt)), m);
      R.position.set(hw / 2, rise / 2 + thick * 0.42, 0); R.rotation.z = -ang; R.castShadow = true; R.receiveShadow = true; rg.add(R);
      // 용마루 덮개
      const capMat = ridgeMat || M.timber(0.6, dpt);
      const cap = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.11, 0.11, dpt, 6)), capMat);
      cap.rotation.x = Math.PI / 2; cap.position.set(0, rise + thick * 0.55, 0); cap.castShadow = true; rg.add(cap);
      // 앞뒤 박공 처마널(바지보드)
      if (trimMat) {
        const barge = new THREE.BoxGeometry(slopeLen * 0.96, 0.22, 0.1);
        for (const sz of [-1, 1]) {
          const bl = new THREE.Mesh(trackG(barge), trimMat);
          bl.position.set(-hw / 2, rise / 2 - 0.03, sz * (dpt / 2 + 0.02)); bl.rotation.z = ang; bl.castShadow = true; rg.add(bl);
          const br = new THREE.Mesh(trackG(barge.clone()), trimMat);
          br.position.set(hw / 2, rise / 2 - 0.03, sz * (dpt / 2 + 0.02)); br.rotation.z = -ang; br.castShadow = true; rg.add(br);
        }
      }
      return rg;
    }

    /* ── 스프라이트·등불 헬퍼 ─────────────────────────────── */
    const glowSprites = [];
    const pointLights = [];
    const smokeSprites = [];

    function addGlow(x, y, z, color = 0xffa95a, opacity = 0.5, scale = 1.8, parent = group, tex = glowTexWarm) {
      const sm = new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(sm);
      sp.position.set(x, y, z); sp.scale.setScalar(scale);
      parent.add(sp);
      glowSprites.push({ sp, base: opacity, scale, seed: rng() * 10, speed: 1.6 + rng() * 1.4 });
      return sp;
    }

    function addPointLight(x, y, z, color = 0xff7a3a, intensity = 20, distance = 12, decay = 2) {
      const l = new THREE.PointLight(color, intensity, distance, decay);
      l.position.set(x, y, z);
      group.add(l);
      pointLights.push({ light: l, base: intensity, seed: rng() * 10, color });
      return l;
    }

    function addSmokeColumn(x, y, z, rise = 3.4, count = 7, spread = 0.55, size = 1.0, parent = group) {
      for (let i = 0; i < count; i += 1) {
        const sm = new THREE.SpriteMaterial({ map: smokeTexture, color: 0x9aa4b8, transparent: true, opacity: 0, depthWrite: false });
        const sp = new THREE.Sprite(sm);
        sp.position.set(x, y, z);
        parent.add(sp);
        smokeSprites.push({ sp, x, y, z, rise, spread, size, phase: i / count + rng() * 0.08, speed: 0.11 + rng() * 0.05, drift: (rng() - 0.3) * 0.5, seed: rng() * 10 });
      }
    }

    /* 붉은(또는 호박) 등불 — 철제 틀 + 발광 심지 + 헤일로 */
    function addLantern(x, y, z, { red = true, scale = 1, light = 0, parent = group } = {}) {
      const lg = new THREE.Group(); lg.position.set(x, y, z); lg.scale.setScalar(scale); parent.add(lg);
      box(0.05, 0.24, 0.05, ironDark, 0, 0.27, 0, lg);
      cone(0.19, 0.16, ironDark, 0, 0.15, 0, 6, lg);
      for (const [px, pz] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) box(0.03, 0.3, 0.03, ironDark, px, -0.06, pz, lg);
      box(0.22, 0.035, 0.22, ironDark, 0, -0.22, 0, lg);
      box(0.16, 0.24, 0.16, red ? lanternRedM : lanternWarmM, 0, -0.06, 0, lg);
      addGlow(0, -0.06, 0.03, red ? 0xff6a3c : 0xffb45e, 0.42, 1.25 * scale, lg, red ? glowRedTex : glowTexWarm);
      if (light > 0) addPointLight(x, y - 0.06 * scale, z + 0.08, red ? 0xff6436 : 0xffb45e, light, 10, 2);
      return lg;
    }

    /* 고딕 격자 창문 — 발광 유리 + 나무 창틀 + 헤일로 */
    function addWindow(x, y, z, w, h, ry = 0, { halo = 0.34, haloScale = 1.35, frame = true, sill = true, grille = false } = {}) {
      const wg = new THREE.Group(); wg.position.set(x, y, z); wg.rotation.y = ry; group.add(wg);
      const wm = new THREE.Mesh(trackG(new THREE.PlaneGeometry(w, h)), winMat);
      wm.castShadow = false; wm.receiveShadow = false; wg.add(wm);
      if (frame) {
        const fm = M.timber(w, 0.16);
        const t = 0.09;
        box(w + t * 2, t, 0.1, fm, 0, h / 2 + t / 2, 0.025, wg);
        box(w + t * 2, t, 0.1, fm, 0, -h / 2 - t / 2, 0.025, wg);
        box(t, h + t * 2, 0.1, fm, -w / 2 - t / 2, 0, 0.025, wg);
        box(t, h + t * 2, 0.1, fm, w / 2 + t / 2, 0, 0.025, wg);
        if (sill) box(w + 0.3, 0.08, 0.2, fm, 0, -h / 2 - t - 0.04, 0.07, wg);
      }
      if (grille) {
        for (const gx of [-w * 0.25, 0, w * 0.25]) box(0.025, h, 0.03, ironDark, gx, 0, 0.05, wg);
        box(w, 0.025, 0.03, ironDark, 0, 0, 0.05, wg);
      }
      addGlow(0, 0, 0.16, 0xffb45e, halo, (Math.max(w, h) * haloScale) / 0.6 * 0.6, wg);
      return wg;
    }

    /* 반목조 벽면 골조(수평 들보·수직 기둥·대각 버팀목) */
    const tm = (w, h) => M.timber(w, h);
    function hBeam(x0, x1, y, z, t = 0.17, d = 0.1, parent = group) {
      return box(Math.abs(x1 - x0), t, d, tm(Math.abs(x1 - x0), t), (x0 + x1) / 2, y, z, parent);
    }
    function vBeam(x, y0, y1, z, w = 0.15, d = 0.1, parent = group) {
      return box(w, Math.abs(y1 - y0), d, tm(w, Math.abs(y1 - y0)), x, (y0 + y1) / 2, z, parent);
    }
    function diagBeam(x, y, len, ang, z, w = 0.13, d = 0.09, parent = group) {
      const b = box(len, w, d, tm(len, w), x, y, z, parent);
      b.rotation.z = ang; return b;
    }

    /* ── 0) 받침대 — 둥근 자갈 포석 단 (Y=0 기준) ────────── */
    const BASE_Y = 0.28;
    const PL_W = 8.8, PL_D = 6.5, PL_R = 1.2, PL_CZ = 0.2;
    {
      const hw = PL_W / 2, hd = PL_D / 2, r = PL_R;
      const sh = new THREE.Shape();
      sh.moveTo(-hw + r, -hd); sh.lineTo(hw - r, -hd); sh.quadraticCurveTo(hw, -hd, hw, -hd + r);
      sh.lineTo(hw, hd - r); sh.quadraticCurveTo(hw, hd, hw - r, hd);
      sh.lineTo(-hw + r, hd); sh.quadraticCurveTo(-hw, hd, -hw, hd - r);
      sh.lineTo(-hw, -hd + r); sh.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
      const geo = trackG(new THREE.ExtrudeGeometry(sh, { depth: BASE_Y - 0.06, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.12, bevelSegments: 2, curveSegments: 8 }));
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0.06, 0);
      const capMat = trackM(new THREE.MeshStandardMaterial({ map: tex.cobble.clone(), roughness: 0.84, metalness: 0.05, bumpScale: 0.07, color: 0x8e94a6 }));
      capMat.map.wrapS = capMat.map.wrapT = THREE.RepeatWrapping; capMat.map.repeat.set(1 / 2.4, 1 / 2.4); capMat.map.colorSpace = THREE.SRGBColorSpace; capMat.map.needsUpdate = true;
      capMat.bumpMap = capMat.map;
      const sideMat = trackM(new THREE.MeshStandardMaterial({ map: tex.stone.clone(), roughness: 0.95, color: 0x666c7c, bumpScale: 0.05 }));
      sideMat.map.wrapS = sideMat.map.wrapT = THREE.RepeatWrapping; sideMat.map.repeat.set(1 / 1.3, 1 / 1.3); sideMat.map.colorSpace = THREE.SRGBColorSpace; sideMat.map.needsUpdate = true;
      sideMat.bumpMap = sideMat.map;
      const plinth = new THREE.Mesh(geo, [capMat, sideMat]);
      plinth.position.set(0, 0, PL_CZ);
      plinth.receiveShadow = true; plinth.castShadow = true;
      plinth.name = 'tavern_plinth';
      group.add(plinth);
    }

    /* ── 1) 1층 석조 기단 — A동(본채) · B동(우측 돌출 날개) ── */
    const A = { x: -0.9, z: -0.3, w: 4.1, d: 3.5, h: 2.5 };
    const B = { x: 2.0, z: 0.9, w: 2.5, d: 2.9, h: 2.5 };
    const GF_TOP = BASE_Y + A.h;                 // 2.78
    const A_FRONT = A.z + A.d / 2;               // 1.45
    const B_FRONT = B.z + B.d / 2;               // 2.35
    const A_UP = { x: A.x, z: A.z, w: A.w + 0.32, d: A.d + 0.32, h: 2.22 };
    const B_UP = { x: B.x, z: B.z, w: B.w + 0.32, d: B.d + 0.32, h: 2.22 };
    const A_FRONT_UP = A_UP.z + A_UP.d / 2;      // 1.61
    const B_FRONT_UP = B_UP.z + B_UP.d / 2;      // 2.51
    const UP_TOP = GF_TOP + A_UP.h;              // 5.0
    {
      box(A.w, A.h, A.d, M.stone(A.w, A.h), A.x, BASE_Y + A.h / 2, A.z).name = 'tavern_gf_a';
      box(B.w, B.h, B.d, M.stone(B.w, B.h, 0x8990a2), B.x, BASE_Y + B.h / 2, B.z).name = 'tavern_gf_b';
      box(A.w + 0.16, 0.46, A.d + 0.16, M.stoneDark(A.w, 0.5), A.x, BASE_Y + 0.23, A.z);
      box(B.w + 0.16, 0.46, B.d + 0.16, M.stoneDark(B.w, 0.5), B.x, BASE_Y + 0.23, B.z);
      // 모서리 쿼인
      for (const [qx, qz] of [[A.x - A.w / 2 + 0.03, A_FRONT - 0.03], [A.x + A.w / 2 + 0.03, B.z - B.d / 2 + 0.03], [B.x + B.w / 2 - 0.03, B_FRONT - 0.04]]) {
        box(0.3, A.h, 0.3, M.stoneTrim(0.5, A.h, 0x7e8596), qx, BASE_Y + A.h / 2, qz);
      }
      // 1층 처마 띠(돌 코니스)
      box(A.w + 0.2, 0.16, A.d + 0.2, M.stoneTrim(A.w, 0.4, 0x6f7687), A.x, GF_TOP - 0.08, A.z);
      box(B.w + 0.2, 0.16, B.d + 0.2, M.stoneTrim(B.w, 0.4, 0x6f7687), B.x, GF_TOP - 0.08, B.z);
    }

    /* ── 2) 2층 내민 반목조(제티) — 회벽 + 참나무 골조 ───── */
    {
      // 회벽 몸체
      box(A_UP.w, A_UP.h, A_UP.d, M.plaster(A_UP.w, A_UP.h), A_UP.x, GF_TOP + A_UP.h / 2, A_UP.z).name = 'tavern_up_a';
      box(B_UP.w, B_UP.h, B_UP.d, M.plaster(B_UP.w, B_UP.h, 0xcdbb98), B_UP.x, GF_TOP + B_UP.h / 2, B_UP.z).name = 'tavern_up_b';

      // 제티 받침 들보(바닥 장선) + 코벨
      hBeam(A_UP.x - A_UP.w / 2 - 0.04, A_UP.x + A_UP.w / 2 + 0.04, GF_TOP + 0.09, A_FRONT_UP + 0.03, 0.24, 0.2);
      hBeam(B_UP.x - B_UP.w / 2 - 0.04, B_UP.x + B_UP.w / 2 + 0.04, GF_TOP + 0.09, B_FRONT_UP + 0.03, 0.24, 0.2);
      for (const x of [-2.75, -1.85, -0.95, -0.05, 0.85]) box(0.16, 0.24, 0.26, tm(0.16, 0.24), x, GF_TOP - 0.06, A_FRONT_UP - 0.12);
      for (const x of [0.85, 1.65, 2.45, 3.2]) box(0.16, 0.24, 0.26, tm(0.16, 0.24), x, GF_TOP - 0.06, B_FRONT_UP - 0.12);
      // 상단 처마 들보(플레이트)
      hBeam(A_UP.x - A_UP.w / 2, A_UP.x + A_UP.w / 2, UP_TOP - 0.1, A_FRONT_UP + 0.02, 0.2, 0.1);
      hBeam(B_UP.x - B_UP.w / 2, B_UP.x + B_UP.w / 2, UP_TOP - 0.1, B_FRONT_UP + 0.02, 0.2, 0.1);

      /* A동 정면(+Z) 반목조 골조 */
      const zA = A_FRONT_UP + 0.02;
      for (const x of [-3.04, -1.56, -0.24, 1.24]) vBeam(x, GF_TOP + 0.2, UP_TOP - 0.2, zA);
      hBeam(-3.1, 1.3, 3.44, zA, 0.15);          // 창 아래 가로대
      hBeam(-3.1, 1.3, 4.7, zA, 0.15);           // 창 위 가로대
      diagBeam(-2.72, 3.0, 0.78, -0.62, zA, 0.12, 0.085);   // 왼쪽 코너 버팀목
      diagBeam(0.86, 3.0, 0.78, 0.62, zA, 0.12, 0.085);     // 오른쪽 코너 버팀목
      diagBeam(-1.13, 4.42, 0.52, 0.72, zA, 0.11, 0.08);
      diagBeam(0.21, 4.42, 0.52, -0.72, zA, 0.11, 0.08);
      // A동 좌측면(-X) 골조
      const xL = A_UP.x - A_UP.w / 2 - 0.02;
      for (const z of [-2.1, -1.1, -0.1, 0.9, 1.5]) box(0.1, UP_TOP - GF_TOP - 0.4, 0.15, tm(0.15, UP_TOP - GF_TOP), xL, GF_TOP + A_UP.h / 2, z);
      box(0.1, 0.15, A_UP.d, tm(A_UP.d, 0.15), xL, 3.44, A_UP.z);
      box(0.1, 0.15, A_UP.d, tm(A_UP.d, 0.15), xL, 4.7, A_UP.z);

      /* B동 정면(+Z) 반목조 골조 */
      const zB = B_FRONT_UP + 0.02;
      for (const x of [0.68, 1.64, 2.36, 3.32]) vBeam(x, GF_TOP + 0.2, UP_TOP - 0.2, zB);
      hBeam(0.6, 3.4, 3.44, zB, 0.15);
      hBeam(0.6, 3.4, 4.7, zB, 0.15);
      diagBeam(0.95, 3.0, 0.62, -0.66, zB, 0.12, 0.085);
      diagBeam(3.05, 3.0, 0.62, 0.66, zB, 0.12, 0.085);
      // B동 우측면(+X) 골조
      const xR = B_UP.x + B_UP.w / 2 + 0.02;
      for (const z of [-0.62, 0.25, 1.1, 1.95, 2.42]) box(0.1, UP_TOP - GF_TOP - 0.4, 0.15, tm(0.15, UP_TOP - GF_TOP), xR, GF_TOP + B_UP.h / 2, z);
      box(0.1, 0.15, B_UP.d, tm(B_UP.d, 0.15), xR, 3.44, B_UP.z);
      box(0.1, 0.15, B_UP.d, tm(B_UP.d, 0.15), xR, 4.7, B_UP.z);
      diagBeam(xR + 0.01, 3.02, 0.8, 0.62, 0.0, 0.12, 0.085).rotation.set(0, Math.PI / 2, 0.62);
      diagBeam(xR + 0.01, 3.02, 0.66, -0.62, 1.72, 0.12, 0.085).rotation.set(0, Math.PI / 2, 0.62);
    }

    /* ── 3) 박공벽(회벽 삼각) + 반목조 박공 골조 ───────────── */
    const ROOF_A = { rise: 3.0 };
    const ROOF_B = { rise: 2.05 };
    const A_APEX = UP_TOP + ROOF_A.rise;   // 8.00
    const B_APEX = UP_TOP + ROOF_B.rise;   // 7.05
    {
      const mkPlasterGable = (cx, baseW, rise, zPos, flip) => {
        const sh = new THREE.Shape();
        sh.moveTo(-baseW / 2, 0); sh.lineTo(baseW / 2, 0); sh.lineTo(0, rise); sh.closePath();
        const g = trackG(new THREE.ShapeGeometry(sh));
        const m = trackM(new THREE.MeshStandardMaterial({ map: tex.plaster.clone(), color: 0xd6c5a0, roughness: 0.94, side: THREE.DoubleSide }));
        m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.set(1 / 2.3, 1 / 2.3); m.map.colorSpace = THREE.SRGBColorSpace; m.map.needsUpdate = true;
        const ms = new THREE.Mesh(g, m);
        ms.position.set(cx, UP_TOP, zPos); if (flip) ms.rotation.y = Math.PI;
        ms.castShadow = true; ms.receiveShadow = true; group.add(ms);
        return ms;
      };
      mkPlasterGable(A.x, A_UP.w, ROOF_A.rise, A_FRONT_UP + 0.015, false);
      mkPlasterGable(B.x, B_UP.w, ROOF_B.rise, B_FRONT_UP + 0.015, false);
      mkPlasterGable(A.x, A_UP.w, ROOF_A.rise, A_UP.z - A_UP.d / 2 - 0.015, true);
      mkPlasterGable(B.x, B_UP.w, ROOF_B.rise, B_UP.z - B_UP.d / 2 - 0.015, true);

      // A동 박공 반목조 — 처마 경사 들보·왕대공·칼라보·버팀목
      const zA = A_FRONT_UP + 0.04;
      const hwA = A_UP.w / 2, angA = Math.atan2(ROOF_A.rise, hwA), lenA = Math.hypot(hwA, ROOF_A.rise);
      diagBeam(A.x - hwA / 2, UP_TOP + ROOF_A.rise / 2, lenA, angA, zA, 0.16, 0.1);
      diagBeam(A.x + hwA / 2, UP_TOP + ROOF_A.rise / 2, lenA, -angA, zA, 0.16, 0.1);
      vBeam(A.x, UP_TOP, UP_TOP + ROOF_A.rise - 0.25, zA, 0.15);
      hBeam(A.x - hwA * 0.44, A.x + hwA * 0.44, UP_TOP + 1.32, zA, 0.15);
      diagBeam(A.x - 0.85, UP_TOP + 0.6, 0.72, 0.82, zA, 0.11, 0.08);
      diagBeam(A.x + 0.85, UP_TOP + 0.6, 0.72, -0.82, zA, 0.11, 0.08);

      // B동 박공 반목조
      const zB = B_FRONT_UP + 0.04;
      const hwB = B_UP.w / 2, angB = Math.atan2(ROOF_B.rise, hwB), lenB = Math.hypot(hwB, ROOF_B.rise);
      diagBeam(B.x - hwB / 2, UP_TOP + ROOF_B.rise / 2, lenB, angB, zB, 0.16, 0.1);
      diagBeam(B.x + hwB / 2, UP_TOP + ROOF_B.rise / 2, lenB, -angB, zB, 0.16, 0.1);
      vBeam(B.x, UP_TOP, UP_TOP + ROOF_B.rise - 0.25, zB, 0.15);
      hBeam(B.x - hwB * 0.4, B.x + hwB * 0.4, UP_TOP + 0.95, zB, 0.15);
      diagBeam(B.x - 0.56, UP_TOP + 0.46, 0.52, 0.82, zB, 0.11, 0.08);
      diagBeam(B.x + 0.56, UP_TOP + 0.46, 0.52, -0.82, zB, 0.11, 0.08);
    }

    /* ── 4) 지붕 — 뾰족한 슬레이트 박공 2동 + 용마루 장식 ── */
    {
      const roofA = mkGableRoof({
        cx: A.x, cz: A.z, width: A_UP.w, depth: A_UP.d, baseY: UP_TOP, rise: ROOF_A.rise,
        overhangX: 0.32, overhangZ: 0.36, thick: 0.18, trimMat: tm(3.5, 0.25), parent: group,
      });
      roofA.name = 'tavern_roof_a';
      const roofB = mkGableRoof({
        cx: B.x, cz: B.z, width: B_UP.w, depth: B_UP.d, baseY: UP_TOP, rise: ROOF_B.rise,
        overhangX: 0.3, overhangZ: 0.34, thick: 0.18, trimMat: tm(2.6, 0.25), parent: group,
      });
      roofB.name = 'tavern_roof_b';
      // 용마루 나무 첨탑(앞 박공 정상)
      for (const [fx, fz, apex] of [[A.x, A_FRONT_UP + 0.36, A_APEX], [B.x, B_FRONT_UP + 0.34, B_APEX]]) {
        cyl(0.05, 0.075, 0.9, tm(0.1, 0.9), fx, apex + 0.42, fz, 6);
        sphere(0.075, goldM, fx, apex + 0.9, fz, 8);
        cone(0.09, 0.3, ironM, fx, apex + 1.08, fz, 5);
      }
      // A동 뒤 박공 첨탑
      cyl(0.05, 0.07, 0.8, tm(0.1, 0.8), A.x, A_APEX + 0.38, A_UP.z - A_UP.d / 2 - 0.3, 6);
      cone(0.08, 0.26, ironM, A.x, A_APEX + 0.92, A_UP.z - A_UP.d / 2 - 0.3, 5);
    }

    /* ── 5) 도미 창 (A동 지붕 앞 왼쪽) ────────────────────── */
    {
      const dx = -2.28, dBase = 5.92, dFrontZ = A_FRONT_UP + 0.36;  // 1.97
      const dormer = new THREE.Group(); group.add(dormer);
      const dw = 0.95, dh = 0.92, dd = 1.0;
      const dCz = dFrontZ - dd / 2;
      box(dw, dh, dd, M.plaster(dw, dh, 0xd2c19c), dx, dBase + dh / 2, dCz, dormer);
      // 도미 지붕(작은 박공)
      const hw = dw / 2 + 0.13, rise = 0.5, sl = Math.hypot(hw, rise), a = Math.atan2(rise, hw), rTop = dBase + dh;
      const dm = M.slate(sl, dd + 0.3);
      for (const sx of [-1, 1]) {
        const r = new THREE.Mesh(trackG(new THREE.BoxGeometry(sl + 0.06, 0.13, dd + 0.34)), dm);
        r.position.set(dx + sx * hw / 2, rTop + rise / 2 + 0.05, dCz); r.rotation.z = -sx * a; r.castShadow = true; dormer.add(r);
      }
      box(0.12, 0.12, dd + 0.36, tm(0.12, 1), dx, rTop + rise + 0.09, dCz, dormer);
      // 도미 창 + 창틀
      addWindow(dx, dBase + dh * 0.5, dFrontZ + 0.015, 0.4, 0.56, 0, { halo: 0.34, haloScale: 1.15 });
      // 도미 앞 골조
      hBeam(dx - dw / 2, dx + dw / 2, dBase + 0.08, dFrontZ + 0.03, 0.14, 0.08, dormer);
      hBeam(dx - dw / 2, dx + dw / 2, rTop - 0.08, dFrontZ + 0.03, 0.14, 0.08, dormer);
      vBeam(dx - dw / 2 + 0.05, dBase, rTop, dFrontZ + 0.03, 0.13, 0.08, dormer);
      vBeam(dx + dw / 2 - 0.05, dBase, rTop, dFrontZ + 0.03, 0.13, 0.08, dormer);
    }

    /* ── 6) 석조 굴뚝 (A동 뒤 왼쪽) + 연기 ────────────────── */
    {
      const CH = { x: -2.45, z: -1.55, w: 0.95 };
      const yBot = 6.0, h = 2.75;
      box(CH.w, h, CH.w, M.stone(CH.w, h, 0x8d94a5), CH.x, yBot + h / 2, CH.z).name = 'tavern_chimney';
      box(CH.w + 0.2, 0.24, CH.w + 0.2, M.stoneTrim(1.15, 0.4, 0x767d8d), CH.x, yBot + h - 0.1, CH.z);
      box(CH.w + 0.32, 0.24, CH.w + 0.32, M.stoneTrim(1.25, 0.4, 0x6c7384), CH.x, yBot + h + 0.16, CH.z);
      box(0.54, 0.4, 0.54, M.stoneDark(0.55, 0.4), CH.x, yBot + h + 0.48, CH.z);
      box(0.4, 0.12, 0.4, cavityM, CH.x, yBot + h + 0.7, CH.z);
      addSmokeColumn(CH.x, yBot + h + 0.92, CH.z, 3.4, 8, 0.62, 1.05);
    }

    /* ── 7) 정문 — 아치 참나무 문 + 석조 아치 + 붉은 등불 2 ── */
    {
      const DX = B.x, DZ = B_FRONT;                    // 2.0, 2.35
      const dw = 1.05, dh = 1.98;
      const inner = pointedArchShape(dw, dh);
      const outer = pointedArchShape(dw + 0.44, dh + 0.24);
      const fs = outer.clone();
      fs.holes.push(new THREE.Path(inner.getPoints(22).reverse()));
      const fg = trackG(new THREE.ExtrudeGeometry(fs, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.028, bevelSize: 0.028, bevelSegments: 1, curveSegments: 14 }));
      const fm = trackM(new THREE.MeshStandardMaterial({ map: tex.stone.clone(), color: 0x7e8596, roughness: 0.9, bumpScale: 0.05 }));
      fm.map.wrapS = fm.map.wrapT = THREE.RepeatWrapping; fm.map.repeat.set(1 / 2.0, 1 / 2.0); fm.map.colorSpace = THREE.SRGBColorSpace; fm.map.needsUpdate = true; fm.bumpMap = fm.map;
      const arch = new THREE.Mesh(fg, fm);
      arch.position.set(DX, BASE_Y, DZ - 0.02); arch.castShadow = true; arch.receiveShadow = true; group.add(arch);

      // 참나무 문짝 (아치형) — UV 정규화 후 판재 텍스처 매핑
      const doorGeo = trackG(new THREE.ShapeGeometry(inner, 18));
      const pos = doorGeo.attributes.position, uvA = doorGeo.attributes.uv;
      for (let i = 0; i < pos.count; i += 1) uvA.setXY(i, (pos.getX(i) + dw / 2) / dw, pos.getY(i) / dh);
      uvA.needsUpdate = true;
      const door = new THREE.Mesh(doorGeo, doorMat);
      door.position.set(DX, BASE_Y + 0.02, DZ + 0.02);
      door.name = 'tavern_door';
      group.add(door);
      // 문 철제 경첩띠(입체) + 고리
      box(0.98, 0.07, 0.05, ironDark, DX, BASE_Y + 0.42, DZ + 0.045);
      box(0.98, 0.07, 0.05, ironDark, DX, BASE_Y + 0.98, DZ + 0.045);
      box(0.6, 0.07, 0.05, ironDark, DX, BASE_Y + 1.46, DZ + 0.045);
      // 돌 계단 2단
      box(1.7, 0.12, 0.6, M.stoneTrim(1.6, 0.3, 0x818899), DX, BASE_Y + 0.06, DZ + 0.36);
      box(2.0, 0.1, 0.4, M.stoneTrim(1.9, 0.3, 0x707788), DX, BASE_Y - 0.01, DZ + 0.72);

      // 붉은 등불 2개 — 문 양옆 벽 브래킷
      for (const sx of [-1, 1]) {
        const lx = DX + sx * 0.86, ly = BASE_Y + 2.22, lz = DZ + 0.34;
        box(0.05, 0.05, 0.3, ironDark, lx, ly + 0.3, DZ + 0.16);
        cyl(0.03, 0.03, 0.16, ironDark, lx, ly + 0.22, lz, 5);
        addLantern(lx, ly, lz, { red: true, scale: 0.92 });
        addGlow(lx, ly - 0.06, lz + 0.06, 0xff5a30, 0.3, 1.25, group, glowRedTex);
      }
      addPointLight(DX, BASE_Y + 2.15, DZ + 0.7, 0xff5e30, 13, 11, 2);
      addPointLight(-0.7, 4.2, 2.4, 0xffc27a, 6, 9, 2);
    }

    /* ── 8) 매달린 황금 술잔 간판 (tex-tavern.png 크롭) ───── */
    let signPivot = null;
    {
      const bx = 0.86, by = UP_TOP - 0.42, bz = B_FRONT_UP;   // 4.58, 2.51
      // 철제 브래킷 — 가로 팔 + 말린 지지대
      box(0.07, 0.07, 1.18, ironM, bx, by, bz + 0.58);
      const brace = box(0.055, 0.055, 0.68, ironM, bx, by - 0.2, bz + 0.3); brace.rotation.x = -0.76;
      box(0.09, 0.36, 0.1, ironM, bx, by, bz + 0.04);
      sphere(0.07, ironM, bx, by, bz + 1.16, 8);
      // 간판 원판(나무 판 + 크롭된 술잔 그림 양면)
      signPivot = new THREE.Group();
      signPivot.position.set(bx, by - 0.06, bz + 0.84);
      group.add(signPivot);
      // 매다는 사슬 2줄
      for (const sx of [-0.24, 0.24]) cyl(0.02, 0.02, 0.18, ironDark, sx, -0.09, 0, 5, signPivot);
      const board = new THREE.Group(); board.position.set(0, -0.2, 0); signPivot.add(board);
      box(0.66, 1.08, 0.06, M.wood(0.7, 1.1, 0x6d4a2a), 0, -0.54, 0, board);
      let cropTex = null;
      if (T.concept && T.concept.image) cropTex = cropTexFromImage(T.concept.image, 571, 418, 55, 94);
      if (cropTex) {
        const sm = trackM(new THREE.MeshStandardMaterial({ map: cropTex, color: 0xffffff, roughness: 0.72, emissive: 0xffffff, emissiveMap: cropTex, emissiveIntensity: 0.42 }));
        const f1 = new THREE.Mesh(trackG(new THREE.PlaneGeometry(0.62, 1.06)), sm); f1.position.set(0, -0.54, 0.035); board.add(f1);
        const f2 = new THREE.Mesh(trackG(new THREE.PlaneGeometry(0.62, 1.06)), sm); f2.position.set(0, -0.54, -0.035); f2.rotation.y = Math.PI; board.add(f2);
      } else {
        const fallbackMat = trackM(new THREE.MeshStandardMaterial({ map: tankardFallbackTex(), color: 0xffffff, roughness: 0.7 }));
        const f1 = new THREE.Mesh(trackG(new THREE.PlaneGeometry(0.62, 1.06)), fallbackMat); f1.position.set(0, -0.54, 0.035); board.add(f1);
      }
      // 상단 장식 철테
      box(0.72, 0.05, 0.1, ironDark, 0, -0.02, 0, board);
      // 작은 등불 하나 간판 옆(호박빛)
      addGlow(bx, by - 0.55, bz + 0.98, 0xffb45e, 0.4, 1.6);
    }

    /* ── 9) 격자 창문 — 2층·박공·도미·1층 ─────────────────── */
    {
      // 2층 A동 정면 (3개)
      addWindow(-2.25, 4.07, A_FRONT_UP + 0.035, 0.6, 0.92);
      addWindow(-0.9, 4.07, A_FRONT_UP + 0.035, 0.6, 0.92);
      addWindow(0.45, 4.07, A_FRONT_UP + 0.035, 0.6, 0.92);
      // A동 박공창
      addWindow(A.x, 6.05, A_FRONT_UP + 0.05, 0.42, 0.62, 0, { halo: 0.36, haloScale: 1.2 });
      // 2층 B동 정면 (2개)
      addWindow(1.2, 4.07, B_FRONT_UP + 0.035, 0.56, 0.9);
      addWindow(2.8, 4.07, B_FRONT_UP + 0.035, 0.56, 0.9);
      // B동 박공창
      addWindow(B.x, 5.72, B_FRONT_UP + 0.05, 0.42, 0.6, 0, { halo: 0.36, haloScale: 1.2 });
      // B동 우측면(+) 2층·1층
      addWindow(B_UP.x + B_UP.w / 2 + 0.035, 4.07, 0.68, 0.56, 0.9, Math.PI / 2);
      addWindow(B.x + B.w / 2 + 0.035, 1.62, 0.9, 0.44, 0.64, Math.PI / 2, { grille: true });
      // A동 좌측면(-) 2층
      addWindow(A_UP.x - A_UP.w / 2 - 0.035, 4.07, -0.5, 0.56, 0.9, -Math.PI / 2);
      // 1층 A동 정면 창(쇠창살) + B동 문 왼쪽 창
      addWindow(-2.2, 1.62, A_FRONT + 0.035, 0.5, 0.72, 0, { grille: true, halo: 0.34, haloScale: 1.3 });
      addWindow(1.03, 1.6, B_FRONT + 0.035, 0.36, 0.56, 0, { grille: true, halo: 0.3, haloScale: 1.15 });
      // 1층 A동 좌측 창
      addWindow(A.x - A.w / 2 - 0.035, 1.62, 0.35, 0.44, 0.62, -Math.PI / 2, { grille: true });
    }

    /* ── 10) 소품 — 술통·탁자·벤치·장작·담쟁이 ─────────────── */
    const props = new THREE.Group(); props.name = 'tavern_props'; group.add(props);
    const barrel = (x, z, s = 1, ry = 0, parent = props) => {
      const g = new THREE.Group(); g.position.set(x, BASE_Y, z); g.scale.setScalar(s); g.rotation.y = ry; parent.add(g);
      cyl(0.28, 0.25, 0.84, M.wood(0.7, 0.84, 0x6b4c2e), 0, 0.42, 0, 12, g);
      cyl(0.335, 0.335, 0.36, M.wood(0.72, 0.4, 0x6b4c2e), 0, 0.42, 0, 12, g);
      for (const y of [0.16, 0.68]) cyl(0.305, 0.305, 0.06, ironDark, 0, y, 0, 12, g);
      cyl(0.26, 0.26, 0.03, M.woodDark ? M.woodDark(0.5, 0.1) : M.wood(0.5, 0.1, 0x3a2a1a), 0, 0.855, 0, 12, g);
      return g;
    };
    barrel(1.02, 2.86, 1.0, 0.3); barrel(0.42, 2.62, 0.86, 1.1); barrel(3.0, 2.74, 0.82, 0.6);
    // 눕힌 술통(나무 받침 위)
    {
      const kg = new THREE.Group(); kg.position.set(3.02, BASE_Y, 2.86); kg.rotation.y = 0.4; props.add(kg);
      const k1 = cyl(0.27, 0.25, 0.72, M.wood(0.72, 0.72, 0x6b4c2e), 0, 0.52, 0, 12, kg); k1.rotation.z = Math.PI / 2;
      const k2 = cyl(0.3, 0.3, 0.3, M.wood(0.3, 0.4, 0x6b4c2e), 0, 0.52, 0, 12, kg); k2.rotation.z = Math.PI / 2;
      for (const sx of [-0.2, 0.2]) { const b = cyl(0.05, 0.05, 0.72, ironDark, 0, 0.52, 0, 10, kg); b.rotation.z = Math.PI / 2; }
      for (const sx of [-0.28, 0.28]) box(0.1, 0.34, 0.5, tm(0.1, 0.34), sx, 0.17, 0, kg);
    }
    // 야외 벤치 탁자 (정면 왼쪽)
    {
      const tx = -0.85, tz = 2.85;
      box(1.85, 0.09, 0.72, M.wood(1.8, 0.7, 0x6f5234), tx, BASE_Y + 0.76, tz, props);
      for (const sx of [-0.68, 0.68]) {
        const l1 = box(0.1, 0.78, 0.1, tm(0.1, 0.78), tx + sx - 0.16, BASE_Y + 0.38, tz, props); l1.rotation.z = 0.2;
        const l2 = box(0.1, 0.78, 0.1, tm(0.1, 0.78), tx + sx + 0.16, BASE_Y + 0.38, tz, props); l2.rotation.z = -0.2;
        box(0.1, 0.08, 0.6, tm(0.1, 0.6), tx + sx, BASE_Y + 0.3, tz, props);
      }
      // 벤치 2개(앞뒤)
      for (const dz of [-0.62, 0.62]) {
        box(1.7, 0.08, 0.3, M.wood(1.6, 0.3, 0x6f5234), tx, BASE_Y + 0.44, tz + dz, props);
        for (const sx of [-0.68, 0.68]) box(0.1, 0.42, 0.26, tm(0.1, 0.42), tx + sx, BASE_Y + 0.21, tz + dz, props);
      }
      // 탁자 위 맥주잔 2개 + 접시
      for (const [mx, mz] of [[tx - 0.4, tz + 0.08], [tx + 0.25, tz - 0.1]]) {
        cyl(0.075, 0.065, 0.2, trackM(new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.6, metalness: 0.3 })), mx, BASE_Y + 0.9, mz, 10, props);
        cyl(0.08, 0.08, 0.04, trackM(new THREE.MeshStandardMaterial({ color: 0xf0e2c0, roughness: 0.9 })), mx, BASE_Y + 1.01, mz, 10, props);
      }
    }
    // 장작 더미 (왼쪽 코너)
    for (let i = 0; i < 7; i += 1) {
      const lx = -2.85 + (i % 2) * 0.2, ly = BASE_Y + 0.1 + Math.floor(i / 2) * 0.19, lz = 2.35 + Math.floor(i / 2) * 0.08;
      const log = cyl(0.09, 0.09, 0.8, M.wood(0.8, 0.2, 0x6f5133), lx, ly, lz, 8, props);
      log.rotation.x = Math.PI / 2;
    }
    // 벽 벤치(왼쪽 벽 앞)
    box(1.25, 0.08, 0.34, M.wood(1.2, 0.34, 0x6f5234), -2.35, BASE_Y + 0.42, A_FRONT + 0.32, props);
    for (const sx of [-0.5, 0.5]) box(0.1, 0.42, 0.3, tm(0.1, 0.42), -2.35 + sx, BASE_Y + 0.21, A_FRONT + 0.32, props);
    // 담쟁이 — 1층 모서리·2층 모서리에 잎 클러스터
    const ivy = (cx, cy, cz, n = 8, spread = 0.5) => {
      for (let i = 0; i < n; i += 1) {
        const s = sphere(0.07 + rng() * 0.07, leafM, cx + (rng() - 0.5) * spread, cy + (rng() - 0.5) * spread * 1.7, cz + (rng() - 0.5) * spread * 0.4, 6, props);
        s.scale.set(1.1, 0.75, 0.5); s.rotation.z = rng() * 3;
      }
    };
    ivy(A.x - A.w / 2 - 0.02, 1.15, A_FRONT - 0.2, 8, 0.42);
    ivy(A_UP.x - A_UP.w / 2 + 0.16, 3.05, A_FRONT_UP + 0.03, 7, 0.4);
    ivy(B_UP.x + B_UP.w / 2 - 0.06, 3.0, B_FRONT_UP + 0.04, 5, 0.32);

    /* ── 11) 애니메이션 훅 ─────────────────────────────────── */
    function update(time = 0, dt = 0.016) {
      const t = time;
      for (const g of glowSprites) {
        g.sp.material.opacity = g.base * (0.86 + 0.14 * Math.sin(t * g.speed + g.seed));
        const s = g.scale * (0.97 + 0.05 * Math.sin(t * g.speed * 0.7 + g.seed));
        g.sp.scale.set(s, s, 1);
      }
      for (const pl of pointLights) {
        pl.light.intensity = pl.base * (0.86 + 0.1 * Math.sin(t * 7.1 + pl.seed) + 0.06 * Math.sin(t * 12.7 + pl.seed * 1.7));
      }
      for (const s of smokeSprites) {
        const p = ((t * s.speed + s.phase) % 1 + 1) % 1;
        const yy = s.y + p * s.rise;
        const drift = Math.sin(t * 0.5 + s.seed) * 0.25 + p * s.drift;
        s.sp.position.set(s.x + drift, yy, s.z + Math.cos(t * 0.4 + s.seed) * 0.16);
        const sc = s.size * (0.7 + p * 1.9);
        s.sp.scale.set(sc, sc, 1);
        s.sp.material.opacity = 0.5 * Math.sin(Math.PI * Math.min(1, p * 1.15)) * (1 - p * 0.35);
      }
      // 창문·등불 발광 호흡
      winMat.emissiveIntensity = 1.28 + 0.12 * Math.sin(t * 1.6) + 0.05 * Math.sin(t * 4.3);
      lanternRedM.emissiveIntensity = 2.05 + 0.35 * Math.sin(t * 5.2) + 0.18 * Math.sin(t * 8.7 + 1.1);
      lanternWarmM.emissiveIntensity = 2.6 + 0.4 * Math.sin(t * 4.4 + 0.6);
      // 매달린 간판 — 바람에 살랑
      if (signPivot) {
        signPivot.rotation.x = Math.sin(t * 1.25) * 0.055 + Math.sin(t * 2.6 + 0.5) * 0.018;
        signPivot.rotation.z = Math.sin(t * 0.9 + 1.3) * 0.03;
      }
      return t;
    }

    function dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of [glowRedTex, glowTexWarm, flameTexture, smokeTexture, windowTexture, doorTexture, placeholder.slate, placeholder.stone, placeholder.plaster, placeholder.cobble, placeholder.wood]) t.dispose();
    }

    Object.assign(handle, {
      parts: {
        root: group,
        plinth: group.getObjectByName('tavern_plinth'),
        groundFloorA: group.getObjectByName('tavern_gf_a'),
        groundFloorB: group.getObjectByName('tavern_gf_b'),
        upperA: group.getObjectByName('tavern_up_a'),
        upperB: group.getObjectByName('tavern_up_b'),
        roofA: group.getObjectByName('tavern_roof_a'),
        roofB: group.getObjectByName('tavern_roof_b'),
        chimney: group.getObjectByName('tavern_chimney'),
        door: group.getObjectByName('tavern_door'),
        sign: signPivot,
        props,
        glows: glowSprites,
        smoke: smokeSprites,
        lights: pointLights.map((p) => p.light),
        pointLights,
        winMat,
      },
      materialCount: mats.length,
    });
    Object.assign(handle, { update, dispose });
  }

  /* ── 유틸 ───────────────────────────────────────────────── */
  function pointedArchShape(w, h) {
    const hw = w / 2;
    const spring = h * 0.46;
    const s = new THREE.Shape();
    s.moveTo(-hw, 0);
    s.lineTo(-hw, spring);
    s.quadraticCurveTo(-hw * 0.96, spring + (h - spring) * 0.72, 0, h);
    s.quadraticCurveTo(hw * 0.96, spring + (h - spring) * 0.72, hw, spring);
    s.lineTo(hw, 0);
    s.lineTo(-hw, 0);
    return s;
  }

  function cropTexFromImage(img, sx, sy, sw, sh) {
    try {
      const c = document.createElement('canvas');
      c.width = sw * 3; c.height = sh * 3;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      return t;
    } catch (e) { return null; }
  }

  /* 폴백 간판 — 황금 술잔 */
  function tankardFallbackTex() {
    return canvasTex(256, 440, (ctx, w, h) => {
      ctx.fillStyle = '#3a2614'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#7a5426'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, w - 14, h - 14);
      ctx.fillStyle = '#d9a84e';
      ctx.fillRect(w * 0.34, h * 0.36, w * 0.32, h * 0.36);
      ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.36, w * 0.16, h * 0.045, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.3, w * 0.2, h * 0.055, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d9a84e'; ctx.lineWidth = 16;
      ctx.beginPath(); ctx.arc(w * 0.7, h * 0.54, w * 0.11, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    });
  }

  const handle = {
    group,
    spec: TAVERN_SPEC,
    parts: {},
    update: () => {},
    dispose: () => {},
    ready,
    get textureLoaded() { return textureLoaded; },
    get isBuilt() { return built; },
  };
  group.userData.handle = handle;
  return handle;
}

export default { createTavern, TAVERN_SPEC };
