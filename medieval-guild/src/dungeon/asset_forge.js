// asset_forge.js — 《다크 솔트》 마을 리모델링 에셋 1조 ① 고딕 대장간 (Gothic Forge)
// ─────────────────────────────────────────────────────────────────────────
// 독립 Three.js ES 모듈. 본체 dungeon3d.js에서 바로 import 해서 쓴다.
//
//   import { createForge } from './asset_forge.js';
//   const forge = createForge({ texUrl: new URL('./tex-forge.png', import.meta.url).href });
//   floorGroup.add(forge.group);      // 발바닥 Y=0, 정면 +Z, 중심 원점
//   // 매 프레임: forge.update(timeSeconds, dtSeconds);
//   // await forge.ready  (텍스처 로드 완료 — 안 기다려도 폴백 텍스처로 즉시 동작)
//   // 정리 시: forge.dispose()
//
// 디자인: town-ref-1-diablo.png · town-ref-2-wartales.png 의 어두운 고딕 석조 양식 —
//         뾰족한 슬레이트 지붕 + 철제 용마루 장식, 석조 벽체·부벽·첨탑, 뾰족 고딕 대아치 개방 화덕,
//         거대 석조 굴뚝(연기), 실외 노천 화로, 모루·담금 물통·무기 거치대·술통·석탄 더미, 매달린 철제 등불.
// 텍스처: tex-forge.png(컨셉 원화 → 아치 내부 화덕 장면·간판에 매핑), mat-slate/stone/cobble/wood.png(재질 타일).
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

/* ── 절차 FX 텍스처(폴백 겸용) ──────────────────────────── */
function glowRadialTex(inner = 'rgba(255,244,214,1)', mid = 'rgba(255,168,72,0.55)', outer = 'rgba(255,90,10,0)') {
  return canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner); g.addColorStop(0.42, mid); g.addColorStop(1, outer);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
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
    g.addColorStop(0.24, 'rgba(255,224,132,0.95)');
    g.addColorStop(0.55, 'rgba(255,142,42,0.72)');
    g.addColorStop(1, 'rgba(220,52,6,0)');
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
    // 전체를 부드러운 원형 마스크로
    ctx.globalCompositeOperation = 'destination-in';
    const m = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.72, 'rgba(0,0,0,0.85)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = m; ctx.fillRect(0, 0, w, h);
  });
}

/* 고딕 창문 — 호박빛 다이아몬드 격자 유리 */
function latticeWindowTex() {
  return canvasTex(256, 384, (ctx, w, h) => {
    let g = ctx.createRadialGradient(w / 2, h * 0.52, 8, w / 2, h * 0.52, h * 0.62);
    g.addColorStop(0, '#fff3bc'); g.addColorStop(0.34, '#ffc35e'); g.addColorStop(0.72, '#dd7a24'); g.addColorStop(1, '#7a3310');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // 성글게 비치는 불씨 점
    const r = makeRng(0x3c1d);
    for (let i = 0; i < 26; i += 1) {
      ctx.fillStyle = `rgba(255,236,170,${0.08 + r() * 0.16})`;
      ctx.beginPath(); ctx.arc(r() * w, r() * h, 3 + r() * 9, 0, Math.PI * 2); ctx.fill();
    }
    // 다이아몬드 격자 리드
    ctx.save();
    ctx.beginPath(); ctx.rect(14, 14, w - 28, h - 28); ctx.clip();
    ctx.strokeStyle = 'rgba(34,18,8,0.94)'; ctx.lineWidth = 7;
    for (let k = -h; k < w + h; k += 46) {
      ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + h, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k + h, 0); ctx.lineTo(k, h); ctx.stroke();
    }
    ctx.restore();
    // 창살(수직 중앙 + 가로대)
    ctx.fillStyle = '#22110a';
    ctx.fillRect(w / 2 - 9, 0, 18, h);
    ctx.fillRect(0, h * 0.5 - 8, w, 16);
    // 나무 창틀 테두리
    ctx.strokeStyle = '#1b0d06'; ctx.lineWidth = 28; ctx.strokeRect(0, 0, w, h);
    ctx.strokeStyle = '#4a2c16'; ctx.lineWidth = 6; ctx.strokeRect(15, 15, w - 30, h - 30);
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

export const FORGE_SPEC = Object.freeze({
  id: 'forge',
  name: '고딕 대장간',
  version: 1,
  width: 8.0,
  depth: 6.15,
  height: 8.55,
  footprintRadius: 5.1,
  interact: { x: -0.75, y: 1.6, z: 2.6 },
  anchor: 'ground-center, front faces +Z, sole Y=0',
  textures: ['tex-forge.png', 'mat-slate.png', 'mat-stone.png', 'mat-cobble.png', 'mat-wood.png'],
  hooks: ['update(time, dt)', 'emitEmbers(n, x, y, z, color)', 'dispose()', 'ready(Promise)'],
});

export function createForge(opts = {}) {
  const texUrl = opts.texUrl || new URL('./tex-forge.png', import.meta.url).href;
  const matUrls = {
    slate: opts.slateUrl || new URL('./mat-slate.png', import.meta.url).href,
    stone: opts.stoneUrl || new URL('./mat-stone.png', import.meta.url).href,
    cobble: opts.cobbleUrl || new URL('./mat-cobble.png', import.meta.url).href,
    wood: opts.woodUrl || new URL('./mat-wood.png', import.meta.url).href,
  };
  const rng = makeRng(0xf02e19a7);
  const group = new THREE.Group();
  group.name = 'asset_forge';
  group.userData.assetId = 'forge';

  const geos = new Set();            // 공유 지오메트리(바지보드 등)도 dispose 시 정확히 1회만 해제
  const mats = [];
  const trackG = (g) => { geos.add(g); return g; };
  const trackM = (m) => { mats.push(m); return m; };

  let built = false;
  let textureLoaded = false;

  /* ── 텍스처 로드 ───────────────────────────────────────── */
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
    loadTex(texUrl), loadTex(matUrls.slate), loadTex(matUrls.stone), loadTex(matUrls.cobble), loadTex(matUrls.wood),
  ]).then(([concept, slate, stone, cobble, wood]) => {
    textureLoaded = [slate, stone, cobble, wood].every(Boolean);
    if (!built) build({ concept, slate, stone, cobble, wood });
    return handle;
  });

  /* ── 공용 절차 텍스처 ──────────────────────────────────── */
  const glowTexWarm = glowRadialTex();
  const flameTexture = flameTex();
  const smokeTexture = smokeTex();
  const windowTexture = latticeWindowTex();
  const windowTextureCool = windowTexture.clone(); windowTextureCool.needsUpdate = true; windowTextureCool.repeat.set(1, 1);
  const placeholder = {
    slate: fallbackMatTex('#39414f', '190,205,230'),
    stone: fallbackMatTex('#565a66', '200,205,220'),
    cobble: fallbackMatTex('#4a4d55', '190,196,210'),
    wood: fallbackMatTex('#3c2a1a', '190,150,100'),
  };

  /* ── 빌드 본체 ─────────────────────────────────────────── */
  function build(T) {
    built = true;
    const tex = {
      slate: T.slate || placeholder.slate,
      stone: T.stone || placeholder.stone,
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
      const m = new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0.04, ...rest });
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

    /* ── 재질 팔레트 (밤 + 화덕 대비) ─────────────────────── */
    const M = {
      stone: (w, h, tint = 0xa2a9bb) => stdMat(tex.stone, w / 2.7, h / 2.7, { color: tint, roughness: 0.96, bump: 0.06 }),
      stoneTrim: (w, h, tint = 0x8d94a6) => stdMat(tex.stone, w / 2.2, h / 2.2, { color: tint, roughness: 0.93, bump: 0.05 }),
      stoneDark: (w, h) => stdMat(tex.stone, w / 2.7, h / 2.7, { color: 0x5e6474, roughness: 0.98, bump: 0.06 }),
      slate: (w, h) => stdMat(tex.slate, w / 2.1, h / 2.1, { color: 0xafbdd6, roughness: 0.74, metalness: 0.1, bump: 0.05 }),
      wood: (w, h, tint = 0x8f6c4a) => stdMat(tex.wood, w / 1.8, h / 1.8, { color: tint, roughness: 0.9, bump: 0.04 }),
      woodDark: (w, h) => stdMat(tex.wood, w / 1.8, h / 1.8, { color: 0x4e3a28, roughness: 0.94, bump: 0.04 }),
      cobble: (w, h, tint = 0x8b90a2) => stdMat(tex.cobble, w / 2.4, h / 2.4, { color: tint, roughness: 0.86, bump: 0.07 }),
    };
    const ironM = trackM(new THREE.MeshStandardMaterial({ color: 0x2c3340, metalness: 0.82, roughness: 0.44, emissive: 0x05070b, emissiveIntensity: 0.35 }));
    const ironDark = trackM(new THREE.MeshStandardMaterial({ color: 0x1a1f28, metalness: 0.78, roughness: 0.55 }));
    const steelM = trackM(new THREE.MeshStandardMaterial({ color: 0xb9c4d6, metalness: 0.92, roughness: 0.3, emissive: 0x1a2330, emissiveIntensity: 0.4 }));
    const goldM = trackM(new THREE.MeshStandardMaterial({ color: 0xc79a48, metalness: 0.9, roughness: 0.32, emissive: 0x3a2408, emissiveIntensity: 0.55 }));
    const emberM = trackM(new THREE.MeshStandardMaterial({ color: 0xff7a1e, emissive: 0xff6a12, emissiveIntensity: 1.8, roughness: 0.6 }));
    const anvilM = trackM(new THREE.MeshStandardMaterial({ color: 0x5d6678, metalness: 0.86, roughness: 0.4 }));
    const hotCoreM = trackM(new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb04a, emissiveIntensity: 2.0, roughness: 0.5 }));
    const winMat = trackM(new THREE.MeshStandardMaterial({ color: 0x1a0d05, map: windowTexture, emissive: 0xffffff, emissiveMap: windowTexture, emissiveIntensity: 1.55, roughness: 0.62 }));
    const waterM = trackM(new THREE.MeshStandardMaterial({ color: 0x1d4d5a, emissive: 0x0d3540, emissiveIntensity: 0.55, roughness: 0.14, metalness: 0.25 }));
    const coalM = trackM(new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.72, metalness: 0.2 }));
    const smokeM = trackM(new THREE.MeshBasicMaterial({ map: smokeTexture, color: 0x9ca6ba, transparent: true, opacity: 0.34, depthWrite: false }));
    const cavityM = trackM(new THREE.MeshBasicMaterial({ color: 0x090503 }));

    /* 박공 지붕 생성 헬퍼 (용마루 Z축 기준) */
    function mkGableRoof({ cx, cz, width, depth, baseY, rise, overhangX = 0.28, overhangZ = 0.3, thick = 0.18, slateMatFn, trimMat = null, parent = group, ridgeCap = true }) {
      const hw = width / 2 + overhangX;
      const slopeLen = Math.hypot(hw, rise);
      const ang = Math.atan2(rise, hw);
      const dpt = depth + overhangZ * 2;
      const rg = new THREE.Group(); rg.position.set(cx, baseY, cz); parent.add(rg);
      const m = slateMatFn ? slateMatFn(slopeLen, dpt) : M.slate(slopeLen, dpt);
      const L = new THREE.Mesh(trackG(new THREE.BoxGeometry(slopeLen + 0.1, thick, dpt)), m);
      L.position.set(-hw / 2, rise / 2 + thick * 0.42, 0); L.rotation.z = ang; L.castShadow = true; L.receiveShadow = true; rg.add(L);
      const R = new THREE.Mesh(trackG(new THREE.BoxGeometry(slopeLen + 0.1, thick, dpt)), m);
      R.position.set(hw / 2, rise / 2 + thick * 0.42, 0); R.rotation.z = -ang; R.castShadow = true; R.receiveShadow = true; rg.add(R);
      if (ridgeCap) {
        const capMat = trimMat || M.woodDark(0.6, dpt);
        const cap = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.11, 0.11, dpt, 6)), capMat);
        cap.rotation.x = Math.PI / 2; cap.position.set(0, rise + thick * 0.55, 0); cap.castShadow = true; rg.add(cap);
      }
      if (trimMat) {
        const barge = new THREE.BoxGeometry(slopeLen * 0.96, 0.2, 0.1);
        for (const sz of [-1, 1]) {
          const bl = new THREE.Mesh(trackG(barge), trimMat);
          bl.position.set(-hw / 2, rise / 2 - 0.02, sz * (dpt / 2 + 0.02)); bl.rotation.z = ang; bl.castShadow = true; rg.add(bl);
          const br = new THREE.Mesh(trackG(barge.clone()), trimMat);
          br.position.set(hw / 2, rise / 2 - 0.02, sz * (dpt / 2 + 0.02)); br.rotation.z = -ang; br.castShadow = true; rg.add(br);
        }
      }
      return rg;
    }

    /* ── 헬퍼: 스프라이트·불꽃·연기·등불 ─────────────────── */
    const flameSprites = [];
    const glowSprites = [];
    const smokeSprites = [];
    const embers = [];
    const pointLights = [];

    function addGlow(x, y, z, color = 0xffa95a, opacity = 0.5, scale = 1.8, parent = group) {
      const sm = new THREE.SpriteMaterial({ map: glowTexWarm, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(sm);
      sp.position.set(x, y, z); sp.scale.setScalar(scale);
      parent.add(sp);
      glowSprites.push({ sp, base: opacity, scale, seed: rng() * 10, speed: 1.6 + rng() * 1.4 });
      return sp;
    }

    function addFlame(x, y, z, scale = 1, color = 0xffc878, parent = group) {
      const sm = new THREE.SpriteMaterial({ map: flameTexture, color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(sm);
      sp.position.set(x, y, z); sp.scale.set(scale * 0.72, scale * 1.08, 1);
      sp.center.set(0.5, 0.12);
      parent.add(sp);
      flameSprites.push({ sp, baseScale: scale, baseY: y, baseX: x, baseZ: z, seed: rng() * 20, speed: 5.5 + rng() * 3.5 });
      return sp;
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

    function addPointLight(x, y, z, color = 0xff8f3a, intensity = 22, distance = 12, decay = 2) {
      const l = new THREE.PointLight(color, intensity, distance, decay);
      l.position.set(x, y, z);
      group.add(l);
      pointLights.push({ light: l, base: intensity, seed: rng() * 10, color });
      return l;
    }

    function addLantern(x, y, z, { color = 0xffb45e, scale = 1, light = 0, parent = group } = {}) {
      const lg = new THREE.Group(); lg.position.set(x, y, z); lg.scale.setScalar(scale); parent.add(lg);
      box(0.05, 0.22, 0.05, ironDark, 0, 0.26, 0, lg);           // 매다는 사슬
      cone(0.19, 0.16, ironDark, 0, 0.15, 0, 6, lg);              // 지붕
      for (const [px, pz] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) box(0.028, 0.3, 0.028, ironDark, px, -0.06, pz, lg);
      box(0.22, 0.035, 0.22, ironDark, 0, -0.22, 0, lg);
      const core = box(0.16, 0.24, 0.16, trackM(new THREE.MeshStandardMaterial({ color: 0xffc066, emissive: 0xffa040, emissiveIntensity: 2.9, roughness: 0.4 })), 0, -0.06, 0, lg);
      addGlow(0, -0.06, 0.02, color, 0.55, 1.5 * scale, lg);
      if (light > 0) addPointLight(x, y - 0.06 * scale, z + 0.05, color, light, 9, 2);
      return { lg, core };
    }

    /* ── 0) 받침대 — 둥근 직사각형 자갈 포석 단 (Y=0 기준) ── */
    const BASE_Y = 0.28;
    const PL_W = 8.0, PL_D = 6.15, PL_R = 1.15;
    {
      const hw = PL_W / 2, hd = PL_D / 2, r = PL_R;
      const sh = new THREE.Shape();
      sh.moveTo(-hw + r, -hd); sh.lineTo(hw - r, -hd); sh.quadraticCurveTo(hw, -hd, hw, -hd + r);
      sh.lineTo(hw, hd - r); sh.quadraticCurveTo(hw, hd, hw - r, hd);
      sh.lineTo(-hw + r, hd); sh.quadraticCurveTo(-hw, hd, -hw, hd - r);
      sh.lineTo(-hw, -hd + r); sh.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
      const geo = trackG(new THREE.ExtrudeGeometry(sh, { depth: BASE_Y - 0.06, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.12, bevelSegments: 2, curveSegments: 8 }));
      geo.rotateX(-Math.PI / 2);
      // extrude z → world y: 0..BASE_Y-0.06, bevel adds ±0.05
      geo.translate(0, 0.06, 0);
      // 캡(윗면)은 자갈 텍스처(월드 좌표 UV → 타일 2.4m), 옆면은 석조 단
      const capMat = trackM(new THREE.MeshStandardMaterial({ map: tex.cobble.clone(), roughness: 0.84, metalness: 0.05, bumpScale: 0.07, color: 0x8e94a6 }));
      capMat.map.wrapS = capMat.map.wrapT = THREE.RepeatWrapping; capMat.map.repeat.set(1 / 2.4, 1 / 2.4); capMat.map.colorSpace = THREE.SRGBColorSpace; capMat.map.needsUpdate = true;
      capMat.bumpMap = capMat.map;
      const sideMat = trackM(new THREE.MeshStandardMaterial({ map: tex.stone.clone(), roughness: 0.95, color: 0x666c7c, bumpScale: 0.05 }));
      sideMat.map.wrapS = sideMat.map.wrapT = THREE.RepeatWrapping; sideMat.map.repeat.set(1 / 1.3, 1 / 1.3); sideMat.map.colorSpace = THREE.SRGBColorSpace; sideMat.map.needsUpdate = true;
      sideMat.bumpMap = sideMat.map;
      const plinth = new THREE.Mesh(geo, [capMat, sideMat]);
      plinth.position.set(0, 0, 0.1);
      plinth.receiveShadow = true; plinth.castShadow = true;
      plinth.name = 'forge_plinth';
      group.add(plinth);
    }

    /* ── 1) 본채 — 석조 대장간 홀 ─────────────────────────── */
    const HALL = { x: -0.75, z: -0.35, w: 4.3, d: 3.7, h: 3.55 };
    const HALL_TOP = BASE_Y + HALL.h;           // 3.83
    const HALL_ROOF_RISE = 3.15;
    const HALL_APEX = HALL_TOP + HALL_ROOF_RISE; // 6.98
    const HALL_FRONT = HALL.z + HALL.d / 2;      // 1.50
    {
      // 벽체
      box(HALL.w, HALL.h, HALL.d, M.stone(HALL.w, HALL.h), HALL.x, BASE_Y + HALL.h / 2, HALL.z).name = 'forge_hall';
      // 하단 석조 기단(스커트)
      box(HALL.w + 0.18, 0.5, HALL.d + 0.18, M.stoneDark(HALL.w, 0.6), HALL.x, BASE_Y + 0.25, HALL.z);
      // 모서리 모서리돌(쿼인)
      for (const sx of [-1, 1]) box(0.34, HALL.h, 0.34, M.stoneTrim(0.5, HALL.h, 0x7e8596), HALL.x + sx * (HALL.w / 2 - 0.03), BASE_Y + HALL.h / 2, HALL_FRONT - 0.03);
      // 앞벽 처마 띠(수평 코니스)
      box(HALL.w + 0.26, 0.18, 0.2, M.stoneTrim(HALL.w, 0.4), HALL.x, HALL_TOP - 0.12, HALL_FRONT + 0.06);

      /* 박공벽(삼각) 앞·뒤 — 석조 */
      const mkGableWall = (zPos, flip) => {
        const sh = new THREE.Shape();
        sh.moveTo(-HALL.w / 2, 0); sh.lineTo(HALL.w / 2, 0); sh.lineTo(0, HALL_ROOF_RISE); sh.closePath();
        const g = trackG(new THREE.ShapeGeometry(sh));
        const m = trackM(new THREE.MeshStandardMaterial({ map: tex.stone.clone(), color: 0x8b92a3, roughness: 0.95, side: THREE.DoubleSide, bumpScale: 0.05 }));
        m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.set(1 / 2.7, 1 / 2.7); m.map.colorSpace = THREE.SRGBColorSpace; m.map.needsUpdate = true;
        m.bumpMap = m.map;
        const ms = new THREE.Mesh(g, m);
        ms.position.set(HALL.x, HALL_TOP, zPos);
        if (flip) ms.rotation.y = Math.PI;
        ms.castShadow = true; ms.receiveShadow = true;
        group.add(ms);
        return ms;
      };
      mkGableWall(HALL_FRONT + 0.01, false);
      mkGableWall(HALL.z - HALL.d / 2 - 0.01, true);

      /* 지붕 — 뾰족 박공 슬레이트 (용마루 Z축) */
      const roofG = mkGableRoof({
        cx: HALL.x, cz: HALL.z, width: HALL.w, depth: HALL.d, baseY: HALL_TOP, rise: HALL_ROOF_RISE,
        overhangX: 0.3, overhangZ: 0.32, thick: 0.18,
        slateMatFn: (sl, dp) => M.slate(sl, dp),
        trimMat: M.woodDark(3.2, 0.3),
        parent: group,
      });
      roofG.name = 'forge_roof';

      /* 용마루 철제 크레스팅(뾰족 창살) + 박공 정상 철제 십자 첨탑 */
      const crestN = 9;
      for (let i = 0; i < crestN; i += 1) {
        const z = HALL.z - HALL.d / 2 - 0.15 + (i / (crestN - 1)) * (HALL.d + 0.3);
        cyl(0.025, 0.03, 0.36, ironDark, HALL.x, HALL_APEX + 0.24, z, 5);
        cone(0.05, 0.2, ironDark, HALL.x, HALL_APEX + 0.5, z, 4);
      }
      box(0.07, 0.07, HALL.d + 0.42, ironDark, HALL.x, HALL_APEX + 0.1, HALL.z);
      // 앞 박공 정상 철제 첨탑
      cyl(0.045, 0.06, 0.85, ironM, HALL.x, HALL_APEX + 0.42, HALL_FRONT + 0.28, 6);
      box(0.5, 0.055, 0.055, ironM, HALL.x, HALL_APEX + 0.6, HALL_FRONT + 0.28);
      cone(0.08, 0.3, ironM, HALL.x, HALL_APEX + 0.98, HALL_FRONT + 0.28, 5);
      sphere(0.07, goldM, HALL.x, HALL_APEX + 0.6, HALL_FRONT + 0.28, 10);
      // 뒤 박공 첨탑
      cyl(0.045, 0.06, 0.85, ironM, HALL.x, HALL_APEX + 0.42, HALL.z - HALL.d / 2 - 0.25, 6);
      cone(0.08, 0.3, ironM, HALL.x, HALL_APEX + 0.98, HALL.z - HALL.d / 2 - 0.25, 5);
    }

    /* ── 2) 거대 고딕 대아치 화덕 (정면 중앙) ─────────────── */
    const ARCH = { x: -0.75, w: 1.66, h: 2.95, frameT: 0.26, z: HALL_FRONT };
    {
      const inner = pointedArchShape(ARCH.w, ARCH.h);
      const outer = pointedArchShape(ARCH.w + ARCH.frameT * 2, ARCH.h + ARCH.frameT);
      // 프레임(뚫린 아치 링) — 압출
      const frameShape = outer.clone();
      const holePath = new THREE.Path(inner.getPoints(24).reverse());
      frameShape.holes.push(holePath);
      const fg = trackG(new THREE.ExtrudeGeometry(frameShape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 14 }));
      const fm = trackM(new THREE.MeshStandardMaterial({ map: tex.stone.clone(), color: 0x7f8697, roughness: 0.9, bumpScale: 0.05 }));
      fm.map.wrapS = fm.map.wrapT = THREE.RepeatWrapping; fm.map.repeat.set(1 / 2.0, 1 / 2.0); fm.map.colorSpace = THREE.SRGBColorSpace; fm.map.needsUpdate = true; fm.bumpMap = fm.map;
      const frameMesh = new THREE.Mesh(fg, fm);
      frameMesh.position.set(ARCH.x, BASE_Y, ARCH.z - 0.02);
      frameMesh.castShadow = true; frameMesh.receiveShadow = true;
      group.add(frameMesh);

      // 아치 내부 — tex-forge.png 컨셉 화덕 장면 크롭을 발광 배경으로 매핑
      const archBackMat = trackM(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.55 }));
      let crop = null;
      if (T.concept && T.concept.image) crop = cropTexFromImage(T.concept.image, 196, 300, 134, 168);
      if (crop) { archBackMat.color.setHex(0x8f8f8f); archBackMat.map = crop; archBackMat.emissiveMap = crop; archBackMat.emissiveIntensity = 0.10; }
      else { archBackMat.color.setHex(0x3a1c08); archBackMat.emissive.setHex(0xff7a22); archBackMat.emissiveIntensity = 1.2; }
      const bg = trackG(new THREE.ShapeGeometry(inner, 18));
      normalizeShapeUV(bg, ARCH.w, ARCH.h);
      const back = new THREE.Mesh(bg, archBackMat);
      back.position.set(ARCH.x, BASE_Y + 0.02, ARCH.z + 0.02);
      back.name = 'forge_arch_back';
      group.add(back);

      // 화덕 안 실제 입체 소품 — 불씨 단·모루 실루엣·불꽃 스프라이트
      box(0.92, 0.14, 0.32, emberM, ARCH.x, BASE_Y + 0.36, ARCH.z + 0.12);
      box(0.46, 0.16, 0.22, emberM, ARCH.x - 0.05, BASE_Y + 0.48, ARCH.z + 0.1);
      // 안쪽 작은 모루
      box(0.42, 0.1, 0.2, ironM, ARCH.x + 0.28, BASE_Y + 0.92, ARCH.z + 0.16);
      box(0.14, 0.2, 0.14, ironDark, ARCH.x + 0.28, BASE_Y + 0.78, ARCH.z + 0.16);
      box(0.46, 0.1, 0.22, ironM, ARCH.x + 0.28, BASE_Y + 0.64, ARCH.z + 0.16);
      addFlame(ARCH.x - 0.18, BASE_Y + 1.0, ARCH.z + 0.22, 0.62, 0xffc470);
      addFlame(ARCH.x + 0.08, BASE_Y + 1.12, ARCH.z + 0.2, 0.74, 0xffce80);
      addFlame(ARCH.x + 0.26, BASE_Y + 1.0, ARCH.z + 0.24, 0.6, 0xffb050);
      addFlame(ARCH.x - 0.34, BASE_Y + 0.9, ARCH.z + 0.26, 0.48, 0xffa848);
      addGlow(ARCH.x, BASE_Y + 1.3, ARCH.z + 0.34, 0xff9a3a, 0.4, 2.4);
      addPointLight(ARCH.x, BASE_Y + 1.55, ARCH.z + 0.8, 0xff8a34, 17, 12, 2);
      // 아치 기둥 안쪽 촛대형 횃불 2개
      for (const sx of [-1, 1]) {
        box(0.06, 0.06, 0.32, ironDark, ARCH.x + sx * 0.72, BASE_Y + 1.75, ARCH.z + 0.18);
        addFlame(ARCH.x + sx * 0.72, BASE_Y + 1.95, ARCH.z + 0.3, 0.5, 0xffc070);
        addGlow(ARCH.x + sx * 0.72, BASE_Y + 1.95, ARCH.z + 0.3, 0xffa040, 0.4, 1.1);
      }

      /* 부벽·첨탑 — 아치 양옆 */
      for (const sx of [-1, 1]) {
        const bx = ARCH.x + sx * (ARCH.w / 2 + ARCH.frameT + 0.3);
        box(0.46, 4.3, 0.62, M.stoneTrim(0.5, 4.3, 0x7a8192), bx, BASE_Y + 2.15, HALL_FRONT + 0.22);
        box(0.56, 0.24, 0.72, M.stoneTrim(0.6, 0.4), bx, BASE_Y + 4.32, HALL_FRONT + 0.24);
        cone(0.34, 0.95, M.slate(0.7, 0.95), bx, BASE_Y + 4.9, HALL_FRONT + 0.24, 4).rotation.y = Math.PI / 4;
        cyl(0.03, 0.035, 0.5, ironM, bx, BASE_Y + 5.6, HALL_FRONT + 0.24, 5);
        sphere(0.055, goldM, bx, BASE_Y + 5.6, HALL_FRONT + 0.24, 8);
        // 부벽 상단 작은 검은 화살촉 장식
        cone(0.1, 0.24, ironDark, bx, BASE_Y + 5.9, HALL_FRONT + 0.24, 4);
      }

      /* 아치 위 박공 페디먼트 — 작은 고딕 박공 + 삼엽창 */
      const pedW = ARCH.w + ARCH.frameT * 2 + 0.5, pedRise = 1.12, pedBase = BASE_Y + ARCH.h + 0.28;
      const psh = new THREE.Shape();
      psh.moveTo(-pedW / 2, 0); psh.lineTo(pedW / 2, 0); psh.lineTo(0, pedRise); psh.closePath();
      const pg = trackG(new THREE.ExtrudeGeometry(psh, { depth: 0.26, bevelEnabled: false }));
      const pm = trackM(new THREE.MeshStandardMaterial({ map: tex.stone.clone(), color: 0x767d8e, roughness: 0.93 }));
      pm.map.wrapS = pm.map.wrapT = THREE.RepeatWrapping; pm.map.repeat.set(1 / 2.2, 1 / 2.2); pm.map.colorSpace = THREE.SRGBColorSpace; pm.map.needsUpdate = true;
      const ped = new THREE.Mesh(pg, pm);
      ped.position.set(ARCH.x, pedBase, HALL_FRONT + 0.02); ped.castShadow = true; ped.receiveShadow = true;
      group.add(ped);
      // 페디먼트 슬레이트 테두리
      const pedSlope = Math.hypot(pedW / 2 + 0.12, pedRise + 0.08);
      const pedAng = Math.atan2(pedRise + 0.08, pedW / 2 + 0.12);
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(trackG(new THREE.BoxGeometry(pedSlope, 0.14, 0.38)), M.slate(pedSlope, 0.4));
        e.position.set(ARCH.x + sx * (pedW / 4 + 0.06), pedBase + pedRise / 2 + 0.04, HALL_FRONT + 0.2);
        e.rotation.z = -sx * pedAng; e.castShadow = true; group.add(e);
      }
      // 삼엽 소창(작은 다이아 창)
      const tw = new THREE.Mesh(trackG(new THREE.CircleGeometry(0.2, 6)), winMat);
      tw.position.set(ARCH.x, pedBase + pedRise * 0.36, HALL_FRONT + 0.295); tw.rotation.z = Math.PI / 6;
      tw.castShadow = false; group.add(tw);
      addGlow(ARCH.x, pedBase + pedRise * 0.36, HALL_FRONT + 0.36, 0xffb45a, 0.32, 1.05);
      // 페디먼트 꼭대기 철제 십자
      cyl(0.03, 0.03, 0.55, ironM, ARCH.x, pedBase + pedRise + 0.26, HALL_FRONT + 0.16, 5);
      box(0.3, 0.045, 0.045, ironM, ARCH.x, pedBase + pedRise + 0.33, HALL_FRONT + 0.16);
    }

    /* ── 3) 정면 창 — 고딕 란셋 다이아 창 + 문 옆 쇠창살 ───── */
    {
      const wx = 1.1, wy = BASE_Y + 2.42;
      const wm = box(0.44, 1.0, 0.08, winMat, wx, wy, HALL_FRONT + 0.03);
      wm.castShadow = false;
      const top = mesh(trackG(new THREE.ConeGeometry(0.31, 0.42, 4)), winMat);
      top.position.set(wx, wy + 0.69, HALL_FRONT + 0.03); top.rotation.y = Math.PI / 4; top.scale.z = 0.18; top.castShadow = false;
      // 석조 창틀 + 창턱
      box(0.62, 0.1, 0.16, M.stoneTrim(0.7, 0.2), wx, wy - 0.56, HALL_FRONT + 0.06);
      for (const sx of [-1, 1]) box(0.09, 1.06, 0.1, M.stoneTrim(0.2, 1.0), wx + sx * 0.26, wy, HALL_FRONT + 0.05);
      box(0.04, 1.0, 0.04, ironDark, wx, wy, HALL_FRONT + 0.09);
      box(0.44, 0.04, 0.04, ironDark, wx, wy + 0.1, HALL_FRONT + 0.09);
      addGlow(wx, wy, HALL_FRONT + 0.16, 0xffb45a, 0.34, 1.5);
    }

    /* ── 4) 우측 화로 별관 — 돌출 석조 + 노천 화로 + 거대 굴뚝 ─ */
    const ANNEX = { x: 2.5, z: 0.15, w: 2.3, d: 2.7, h: 2.42 };
    const ANNEX_TOP = BASE_Y + ANNEX.h;                // 2.70
    const ANNEX_FRONT = ANNEX.z + ANNEX.d / 2;          // 1.50
    {
      box(ANNEX.w, ANNEX.h, ANNEX.d, M.stone(ANNEX.w, ANNEX.h, 0x9aa1b3), ANNEX.x, BASE_Y + ANNEX.h / 2, ANNEX.z).name = 'forge_annex';
      box(ANNEX.w + 0.16, 0.48, ANNEX.d + 0.16, M.stoneDark(ANNEX.w, 0.5), ANNEX.x, BASE_Y + 0.24, ANNEX.z);
      // 별관 박공벽
      const rise = 1.55;
      const sh = new THREE.Shape();
      sh.moveTo(-ANNEX.w / 2, 0); sh.lineTo(ANNEX.w / 2, 0); sh.lineTo(0, rise); sh.closePath();
      const gm = trackM(new THREE.MeshStandardMaterial({ map: tex.stone.clone(), color: 0x82899a, roughness: 0.95, side: THREE.DoubleSide }));
      gm.map.wrapS = gm.map.wrapT = THREE.RepeatWrapping; gm.map.repeat.set(1 / 2.7, 1 / 2.7); gm.map.colorSpace = THREE.SRGBColorSpace; gm.map.needsUpdate = true;
      for (const [zPos, flip] of [[ANNEX_FRONT + 0.01, false], [ANNEX.z - ANNEX.d / 2 - 0.01, true]]) {
        const ms = new THREE.Mesh(trackG(new THREE.ShapeGeometry(sh)), gm);
        ms.position.set(ANNEX.x, ANNEX_TOP, zPos); if (flip) ms.rotation.y = Math.PI;
        ms.castShadow = true; ms.receiveShadow = true; group.add(ms);
      }
      mkGableRoof({ cx: ANNEX.x, cz: ANNEX.z, width: ANNEX.w, depth: ANNEX.d, baseY: ANNEX_TOP, rise, overhangX: 0.24, overhangZ: 0.26, thick: 0.16, slateMatFn: (sl, dp) => M.slate(sl, dp), trimMat: M.woodDark(2.4, 0.25) });

      /* 노천 화로 아치 (별관 정면) */
      const hw = 1.08, hh = 1.32;
      const inner = pointedArchShape(hw, hh);
      const outer = pointedArchShape(hw + 0.44, hh + 0.22);
      const fs = outer.clone();
      fs.holes.push(new THREE.Path(inner.getPoints(20).reverse()));
      const fg = trackG(new THREE.ExtrudeGeometry(fs, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1, curveSegments: 12 }));
      const fm2 = trackM(new THREE.MeshStandardMaterial({ map: tex.stone.clone(), color: 0x7a8192, roughness: 0.9, bumpScale: 0.05 }));
      fm2.map.wrapS = fm2.map.wrapT = THREE.RepeatWrapping; fm2.map.repeat.set(1 / 2.0, 1 / 2.0); fm2.map.colorSpace = THREE.SRGBColorSpace; fm2.map.needsUpdate = true; fm2.bumpMap = fm2.map;
      const fr = new THREE.Mesh(fg, fm2);
      fr.position.set(ANNEX.x, BASE_Y, ANNEX_FRONT - 0.02); fr.castShadow = true; fr.receiveShadow = true; group.add(fr);
      // 화로 내부 암흑 + 불씨 + 불꽃
      const bgG = trackG(new THREE.ShapeGeometry(inner, 16));
      normalizeShapeUV(bgG, hw, hh);
      const backM = trackM(new THREE.MeshStandardMaterial({ color: 0x1c0c05, emissive: 0xff6a1a, emissiveIntensity: 0.9, roughness: 0.9 }));
      const hb = new THREE.Mesh(bgG, backM); hb.position.set(ANNEX.x, BASE_Y + 0.02, ANNEX_FRONT + 0.01); group.add(hb);
      box(0.86, 0.16, 0.32, emberM, ANNEX.x, BASE_Y + 0.3, ANNEX_FRONT + 0.1);
      box(0.5, 0.24, 0.24, hotCoreM, ANNEX.x, BASE_Y + 0.48, ANNEX_FRONT + 0.08);
      addFlame(ANNEX.x - 0.16, BASE_Y + 0.86, ANNEX_FRONT + 0.14, 1.0, 0xffc46c);
      addFlame(ANNEX.x + 0.12, BASE_Y + 1.0, ANNEX_FRONT + 0.12, 1.2, 0xffd07a);
      addFlame(ANNEX.x, BASE_Y + 0.72, ANNEX_FRONT + 0.18, 0.78, 0xffb050);
      addFlame(ANNEX.x + 0.3, BASE_Y + 0.78, ANNEX_FRONT + 0.16, 0.62, 0xffa848);
      addGlow(ANNEX.x, BASE_Y + 1.05, ANNEX_FRONT + 0.28, 0xff9438, 0.4, 2.2);
      addPointLight(ANNEX.x, BASE_Y + 1.1, ANNEX_FRONT + 0.75, 0xff7e2c, 15, 11, 2);
      // 화로 상단 돌 후드
      box(1.52, 0.42, 0.42, M.stoneTrim(1.5, 0.5, 0x6e7586), ANNEX.x, BASE_Y + 1.66, ANNEX_FRONT + 0.08);
      box(1.3, 0.3, 0.3, M.stoneTrim(1.3, 0.4, 0x646b7c), ANNEX.x, BASE_Y + 1.98, ANNEX_FRONT - 0.06);
      // 화로 아래 장작 구멍
      box(0.7, 0.3, 0.1, cavityM, ANNEX.x, BASE_Y + 0.15, ANNEX_FRONT + 0.03);

      /* 거대 석조 굴뚝 — 지붕 위로 우뚝 */
      const CH = { x: 1.86, z: -0.42, w: 1.0, h: 4.55 };
      const chBottom = 3.55;
      box(CH.w, CH.h, CH.w, M.stone(CH.w, CH.h, 0x8a91a2), CH.x, chBottom + CH.h / 2, CH.z).name = 'forge_chimney';
      box(CH.w + 0.2, 0.26, CH.w + 0.2, M.stoneTrim(1.2, 0.4, 0x767d8d), CH.x, chBottom + 0.12, CH.z);     // 굴뚝 하단 띠
      box(CH.w + 0.2, 0.26, CH.w + 0.2, M.stoneTrim(1.2, 0.4, 0x767d8d), CH.x, chBottom + CH.h - 0.12, CH.z); // 상단 띠
      box(CH.w + 0.34, 0.26, CH.w + 0.34, M.stoneTrim(1.3, 0.4, 0x6c7384), CH.x, chBottom + CH.h + 0.16, CH.z); // 굴뚝 관석
      box(0.58, 0.42, 0.58, M.stoneDark(0.6, 0.4), CH.x, chBottom + CH.h + 0.5, CH.z);
      box(0.44, 0.12, 0.44, cavityM, CH.x, chBottom + CH.h + 0.73, CH.z);
      addSmokeColumn(CH.x, chBottom + CH.h + 0.95, CH.z, 3.3, 8, 0.6, 1.05);
      addSmokeColumn(ANNEX.x, BASE_Y + 2.4, ANNEX_FRONT - 0.1, 1.6, 3, 0.3, 0.5);
    }

    /* ── 5) 지붕 위 도미 창(작은 고딕 창고) ───────────────── */
    {
      const dg = new THREE.Group();
      // +X 경사면 위(y 계산: apex - dx*rise/hw) — x=0.72 위치, 정면 +X
      const hw = HALL.w / 2 + 0.3, slope = HALL_ROOF_RISE / hw;
      const dx = 0.72 - HALL.x;                                  // 1.47
      const roofY = HALL_APEX - dx * slope;                      // ≈ 4.77
      dg.position.set(0.78, roofY + 0.12, 0.35);
      dg.rotation.y = Math.PI / 2;                               // 로컬 +Z → 월드 +X
      group.add(dg);
      box(0.9, 0.86, 0.86, M.stone(0.9, 0.86, 0x868d9e), 0, 0.43, 0, dg);
      // 작은 박공 슬레이트 지붕
      const rw = 0.95, rd = 0.92, rise = 0.52, baseY = 0.86;
      const hw2 = rw / 2 + 0.12, sl = Math.hypot(hw2, rise), a = Math.atan2(rise, hw2);
      const sm = M.slate(sl, rd);
      for (const sx of [-1, 1]) {
        const r = new THREE.Mesh(trackG(new THREE.BoxGeometry(sl + 0.06, 0.12, rd)), sm);
        r.position.set(sx * hw2 / 2, baseY + rise / 2 + 0.05, 0); r.rotation.z = -sx * a; r.castShadow = true; dg.add(r);
      }
      // 박공 삼각벽
      const tsh = new THREE.Shape(); tsh.moveTo(-rw / 2, 0); tsh.lineTo(rw / 2, 0); tsh.lineTo(0, rise); tsh.closePath();
      const tm = trackM(new THREE.MeshStandardMaterial({ color: 0x8b92a3, roughness: 0.9, side: THREE.DoubleSide }));
      const tg = new THREE.Mesh(trackG(new THREE.ShapeGeometry(tsh)), tm); tg.position.set(0, baseY, rd / 2 - 0.02); dg.add(tg);
      // 창
      const w = new THREE.Mesh(trackG(new THREE.PlaneGeometry(0.4, 0.58)), winMat);
      w.position.set(0, 0.45, 0.44); w.castShadow = false; dg.add(w);
      addGlow(0, 0.45, 0.52, 0xffb45a, 0.36, 1.05, dg);
      // 작은 첨탑
      cyl(0.025, 0.03, 0.4, ironM, 0, baseY + rise + 0.22, rd / 2 - 0.02, 5, dg);
    }

    /* ── 6) 소품 — 모루·담금 물통·무기 거치대·술통·상자·석탄 ── */
    const props = new THREE.Group(); props.name = 'forge_props'; group.add(props);
    // 6-1) 나무 그루터기 + 모루 (정면 중앙)
    {
      const sx = 0.12, sz = 2.42;
      cyl(0.36, 0.42, 0.5, M.wood(0.8, 0.5, 0x7a5a3c), sx, BASE_Y + 0.25, sz, 12, props);
      // 모루 — 밑판·허리·상판·뿔
      box(0.5, 0.14, 0.34, anvilM, sx, BASE_Y + 0.57, sz, props);
      box(0.22, 0.2, 0.22, anvilM, sx, BASE_Y + 0.74, sz, props);
      box(0.78, 0.16, 0.3, anvilM, sx, BASE_Y + 0.92, sz, props);
      const horn = cone(0.11, 0.4, anvilM, sx + 0.55, BASE_Y + 0.93, sz, 8, props);
      horn.rotation.z = -Math.PI / 2;
      // 모루 위에 식지 않은 쇠막대
      const bar = box(0.05, 0.05, 0.7, steelM, sx - 0.05, BASE_Y + 0.98, sz, props); bar.rotation.y = 0.5;
      box(0.3, 0.06, 0.18, hotCoreM, sx - 0.28, BASE_Y + 0.98, sz + 0.2, props).rotation.y = 0.5;
    }
    // 6-2) 담금 물통 (정면 왼쪽)
    {
      const tx = -1.22, tz = 2.52;
      box(1.12, 0.36, 0.56, M.wood(1.1, 0.4, 0x6e5136), tx, BASE_Y + 0.18, tz, props);
      for (const dz of [-0.22, 0.22]) box(1.16, 0.08, 0.05, ironDark, tx, BASE_Y + 0.3, tz + dz, props);
      for (const dx of [-0.52, 0.52]) box(0.05, 0.32, 0.6, ironDark, tx + dx, BASE_Y + 0.2, tz, props);
      const wtr = box(0.98, 0.04, 0.42, waterM, tx, BASE_Y + 0.33, tz, props); wtr.castShadow = false;
      for (const lx of [-0.4, 0.4]) box(0.08, 0.16, 0.08, M.wood(0.2, 0.2), tx + lx, BASE_Y - 0.02 + 0.08, tz, props);
    }
    // 6-3) 무기 거치대 — 검 3·도끼 2 (아치 오른쪽 벽 앞)
    {
      const rg = new THREE.Group(); rg.position.set(0.95, BASE_Y, 1.86); rg.rotation.y = -0.12; props.add(rg);
      box(1.16, 0.1, 0.1, M.woodDark(1.2, 0.2), 0, 0.06, 0.12, rg);
      box(1.16, 0.1, 0.1, M.woodDark(1.2, 0.2), 0, 1.16, 0.12, rg);
      for (const sx of [-0.56, 0.56]) { box(0.1, 1.3, 0.1, M.woodDark(0.2, 1.3), sx, 0.65, 0.12, rg); }
      // 검 3자루 (칼날 위로)
      for (let i = 0; i < 3; i += 1) {
        const bx = -0.34 + i * 0.26;
        const blade = box(0.065, 1.28, 0.03, steelM, bx, 0.84, 0.26, rg); blade.rotation.x = -0.08; blade.rotation.z = (i - 1) * 0.03;
        box(0.24, 0.05, 0.05, goldM, bx, 1.46, 0.26, rg).rotation.z = (i - 1) * 0.03;
        box(0.05, 0.24, 0.05, M.woodDark(0.1, 0.3), bx, 1.62, 0.25, rg);
        sphere(0.045, goldM, bx, 1.78, 0.25, 8, rg);
      }
      // 도끼 2자루
      for (const sx of [-0.46, 0.42]) {
        const handle = box(0.055, 1.3, 0.055, M.wood(0.1, 1.3, 0x7a5b3c), sx, 0.86, 0.3, rg); handle.rotation.z = sx < 0 ? 0.06 : -0.06;
        box(0.26, 0.22, 0.05, ironM, sx + (sx < 0 ? -0.13 : 0.13), 1.36, 0.3, rg).rotation.z = sx < 0 ? 0.06 : -0.06;
        box(0.2, 0.05, 0.07, steelM, sx + (sx < 0 ? -0.22 : 0.22), 1.36, 0.3, rg).rotation.z = sx < 0 ? 0.06 : -0.06;
      }
    }
    // 6-4) 술통·상자·자루·석탄 더미
    const barrel = (x, z, s = 1, parent = props) => {
      const g = new THREE.Group(); g.position.set(x, BASE_Y, z); g.scale.setScalar(s); parent.add(g);
      cyl(0.28, 0.25, 0.82, M.wood(0.7, 0.82, 0x6b4c2e), 0, 0.41, 0, 12, g);
      cyl(0.335, 0.335, 0.36, M.wood(0.72, 0.4, 0x6b4c2e), 0, 0.41, 0, 12, g); // 배부른 허리
      for (const y of [0.16, 0.66]) cyl(0.305, 0.305, 0.06, ironDark, 0, y, 0, 12, g);
      cyl(0.26, 0.26, 0.03, M.woodDark(0.5, 0.1), 0, 0.835, 0, 12, g);
    };
    barrel(1.62, 2.42, 1.0); barrel(2.02, 2.68, 0.86); barrel(3.18, 2.02, 0.92); barrel(3.55, 1.42, 0.8);
    // (배럴 실루엣 보강은 barrel 헬퍼 내부에서 처리)
    const crate = (x, z, s = 0.6, ry = 0, parent = props) => {
      const c = box(s, s, s, M.wood(s, s, 0x6f5335), x, BASE_Y + s / 2, z, parent); c.rotation.y = ry;
      const t1 = box(s * 1.04, s * 0.1, s * 1.04, M.woodDark(s, 0.2), x, BASE_Y + s * 0.88, z, parent); t1.rotation.y = ry;
      const t2 = box(s * 1.04, s * 0.1, s * 1.04, M.woodDark(s, 0.2), x, BASE_Y + s * 0.12, z, parent); t2.rotation.y = ry;
    };
    crate(2.95, 2.5, 0.62, 0.22); crate(3.5, 1.95, 0.5, -0.18);
    // 석탄·광석 더미 (왼쪽 앞)
    for (let i = 0; i < 9; i += 1) {
      const a = rng() * Math.PI * 2, rr = rng() * 0.42;
      const s = sphere(0.09 + rng() * 0.09, coalM, -2.55 + Math.cos(a) * rr, BASE_Y + 0.07 + rng() * 0.12, 2.26 + Math.sin(a) * rr * 0.8, 8, props);
      s.scale.y = 0.8;
    }
    // 삽 (석탄 더미에 기댐)
    { const sh = box(0.05, 1.25, 0.05, M.wood(0.1, 1.2, 0x7a5b3c), -2.05, BASE_Y + 0.62, 2.32, props); sh.rotation.z = -0.28; box(0.2, 0.3, 0.04, ironM, -1.86, BASE_Y + 0.16, 2.32, props).rotation.z = -0.28; }
    // 자루 2개
    for (const [sx, sz, ss] of [[-1.96, 2.4, 0.78], [-2.3, 2.66, 0.66]]) {
      const sack = sphere(0.26 * ss, trackM(new THREE.MeshStandardMaterial({ color: 0x655640, roughness: 0.96 })), sx, BASE_Y + 0.2 * ss, sz, 10, props);
      sack.scale.set(1, 0.8, 1.1);
    }
    // 장작 더미 (별관 옆)
    for (let i = 0; i < 5; i += 1) {
      const lx = 3.42, lz = 0.5 + (i % 2) * 0.2, ly = BASE_Y + 0.1 + Math.floor(i / 2) * 0.19;
      const log = cyl(0.09, 0.09, 0.72, M.wood(0.8, 0.2, 0x6f5133), lx, ly, lz + Math.floor(i / 2) * 0.08, 8, props);
      log.rotation.x = Math.PI / 2;
    }
    // 벽에 매단 장작 도끼 (아치 옆)
    { const h = box(0.05, 0.85, 0.05, M.wood(0.1, 0.8, 0x7a5b3c), 1.02, BASE_Y + 1.35, HALL_FRONT + 0.08, props); h.rotation.z = 0.12; box(0.3, 0.26, 0.04, ironM, 0.92, BASE_Y + 1.66, HALL_FRONT + 0.09, props).rotation.z = 0.12; }

    /* ── 7) 매달린 철제 등불 (왼쪽 부벽 브래킷) + 간판 ───── */
    {
      const bx = ARCH.x - (ARCH.w / 2 + ARCH.frameT + 0.3) - 0.24; // 왼쪽 부벽 밖
      // 가로 팔
      box(0.06, 0.06, 0.86, ironM, bx, BASE_Y + 3.05, HALL_FRONT + 0.64);
      box(0.05, 0.05, 0.66, ironM, bx, BASE_Y + 2.82, HALL_FRONT + 0.55).rotation.x = 0.72;
      cyl(0.035, 0.035, 0.22, ironDark, bx, BASE_Y + 3.05 - 0.12, HALL_FRONT + 1.02, 5);
      addLantern(bx, BASE_Y + 2.76, HALL_FRONT + 1.04, { color: 0xffb45e, scale: 1.06, light: 7 });
      // 대장간 간판 — 검은 판 + 황금 모루 문장
      const plaqueTex = signedPlaqueTex();
      const plaqueMat = trackM(new THREE.MeshStandardMaterial({ map: plaqueTex, color: 0xffffff, roughness: 0.55, metalness: 0.35, emissive: 0x3a2408, emissiveIntensity: 0.4 }));
      const pl = new THREE.Mesh(trackG(new THREE.PlaneGeometry(0.92, 0.42)), plaqueMat);
      pl.position.set(ARCH.x, BASE_Y + ARCH.h + 0.06, HALL_FRONT + 0.335);
      group.add(pl);
    }

    /* ── 8) 불씨 파티클 이미터(훅) ─────────────────────────── */
    // 화덕·노천화로 위로 이따금 튀는 불씨
    const emberMats = [];
    function spawnEmber(x, y, z, color = 0xffb050, life = 1.6) {
      const mat = new THREE.SpriteMaterial({ map: glowTexWarm, color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, y, z); sp.scale.setScalar(0.1 + rng() * 0.1);
      group.add(sp);
      embers.push({ sp, mat, x, y, z, vx: (rng() - 0.5) * 0.5, vy: 0.7 + rng() * 0.9, vz: (rng() - 0.5) * 0.35, life, age: 0, size: 0.08 + rng() * 0.1, seed: rng() * 10 });
      if (embers.length > 48) {
        const old = embers.shift(); group.remove(old.sp); old.mat.dispose();
      }
    }
    const emberSources = [
      { x: ARCH.x, y: BASE_Y + 1.25, z: ARCH.z + 0.24, color: 0xffb050 },
      { x: ANNEX.x, y: BASE_Y + 1.15, z: ANNEX_FRONT + 0.18, color: 0xffa040 },
    ];
    let emberAcc = 0;

    /* ── 9) 애니메이션 훅 ──────────────────────────────────── */
    let timeNow = 0;
    function update(time = 0, dt = 0.016) {
      const t = time; timeNow = t;
      const step = clamp(dt, 0, 0.1);

      // 불꽃 스프라이트 — 일렁임
      for (const f of flameSprites) {
        const w1 = Math.sin(t * f.speed + f.seed);
        const w2 = Math.sin(t * f.speed * 1.73 + f.seed * 2.3);
        const k = 0.86 + 0.14 * w1 + 0.07 * w2;
        f.sp.scale.set(f.baseScale * 0.72 * (0.94 + 0.08 * w2), f.baseScale * 1.08 * k, 1);
        f.sp.position.set(f.baseX + Math.sin(t * 6.3 + f.seed) * 0.035, f.baseY + Math.cos(t * 5.1 + f.seed) * 0.03, f.baseZ);
        f.sp.material.opacity = 0.58 + 0.14 * w1;
      }
      // 발광 헤일로 — 은은한 맥동
      for (const g of glowSprites) {
        g.sp.material.opacity = g.base * (0.88 + 0.12 * Math.sin(t * g.speed + g.seed));
        const s = g.scale * (0.97 + 0.05 * Math.sin(t * g.speed * 0.7 + g.seed));
        g.sp.scale.set(s, s, 1);
      }
      // 포인트 라이트 플리커
      for (const pl of pointLights) {
        pl.light.intensity = pl.base * (0.86 + 0.1 * Math.sin(t * 7.3 + pl.seed) + 0.06 * Math.sin(t * 13.1 + pl.seed * 1.7));
      }
      // 화덕 불씨 방출
      emberAcc += step;
      if (emberAcc > 0.12) {
        emberAcc = 0;
        const src = emberSources[Math.floor(rng() * emberSources.length)];
        spawnEmber(src.x + (rng() - 0.5) * 0.5, src.y, src.z + (rng() - 0.5) * 0.1, src.color);
      }
      // 불씨 입자 상승·소멸
      for (let i = embers.length - 1; i >= 0; i -= 1) {
        const e = embers[i];
        e.age += step;
        if (e.age >= e.life) { group.remove(e.sp); e.mat.dispose(); embers.splice(i, 1); continue; }
        const p = e.age / e.life;
        e.x += (e.vx + Math.sin(t * 3 + e.seed) * 0.25) * step;
        e.y += e.vy * (1 - p * 0.5) * step;
        e.z += e.vz * step;
        e.sp.position.set(e.x, e.y, e.z);
        const sc = e.size * (1 - p * 0.45);
        e.sp.scale.set(sc, sc, 1);
        e.mat.opacity = 0.95 * (1 - p) * (0.7 + 0.3 * Math.sin(t * 18 + e.seed));
      }
      // 연기 기둥 — 위로 피어오르며 확산·소멸
      for (const s of smokeSprites) {
        const p = ((t * s.speed + s.phase) % 1 + 1) % 1;
        const yy = s.y + p * s.rise;
        const drift = Math.sin(t * 0.5 + s.seed) * 0.25 + p * s.drift;
        s.sp.position.set(s.x + drift, yy, s.z + Math.cos(t * 0.4 + s.seed) * 0.16);
        const sc = s.size * (0.7 + p * 1.9);
        s.sp.scale.set(sc, sc, 1);
        s.sp.material.opacity = 0.5 * Math.sin(Math.PI * Math.min(1, p * 1.15)) * (1 - p * 0.35);
      }
      // 창문 발광 은은한 호흡
      winMat.emissiveIntensity = 1.5 + 0.12 * Math.sin(t * 1.7);
      emberM.emissiveIntensity = 1.75 + 0.35 * Math.sin(t * 3.1);
      hotCoreM.emissiveIntensity = 1.95 + 0.4 * Math.sin(t * 4.3 + 1.2);
      return t;
    }

    function emitEmbers(n = 14, x = emberSources[0].x, y = emberSources[0].y, z = emberSources[0].z, color = 0xffb050) {
      const cnt = clamp(Math.round(n), 1, 40);
      for (let i = 0; i < cnt; i += 1) {
        spawnEmber(x + (rng() - 0.5) * 0.5, y + rng() * 0.2, z + (rng() - 0.5) * 0.2, color, 1.2 + rng() * 0.9);
      }
    }

    function dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of [glowTexWarm, flameTexture, smokeTexture, windowTexture, windowTextureCool, placeholder.slate, placeholder.stone, placeholder.cobble, placeholder.wood]) t.dispose();
      for (const e of embers) e.mat.dispose();
    }

    Object.assign(handle, {
      parts: {
        root: group,
        plinth: group.getObjectByName('forge_plinth'),
        hall: group.getObjectByName('forge_hall'),
        roof: group.getObjectByName('forge_roof'),
        annex: group.getObjectByName('forge_annex'),
        chimney: group.getObjectByName('forge_chimney'),
        archBack: group.getObjectByName('forge_arch_back'),
        props,
        flames: flameSprites,
        glows: glowSprites,
        smoke: smokeSprites,
        embers,
        lights: pointLights.map((p) => p.light),
        pointLights,
        winMat,
      },
      materialCount: mats.length,
      meshCount: group.children.length,
    });
    Object.assign(handle, { update, emitEmbers, dispose });
  }

  /* ── 유틸: 뾰족 고딕 아치 Shape ─────────────────────────── */
  function pointedArchShape(w, h) {
    const hw = w / 2;
    const spring = h * 0.46;       // 아치 시작 높이
    const s = new THREE.Shape();
    s.moveTo(-hw, 0);
    s.lineTo(-hw, spring);
    s.quadraticCurveTo(-hw * 0.96, spring + (h - spring) * 0.72, 0, h);
    s.quadraticCurveTo(hw * 0.96, spring + (h - spring) * 0.72, hw, spring);
    s.lineTo(hw, 0);
    s.lineTo(-hw, 0);
    return s;
  }

  /* ShapeGeometry UV(정점 x,y) → 0..1 정규화 */
  function normalizeShapeUV(geo, w, h) {
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i += 1) {
      uv.setXY(i, (pos.getX(i) + w / 2) / w, pos.getY(i) / h);
    }
    uv.needsUpdate = true;
  }

  /* tex-*.png 컨셉 이미지에서 특정 영역을 잘라 텍스처로 */
  function cropTexFromImage(img, sx, sy, sw, sh) {
    try {
      const c = document.createElement('canvas');
      c.width = sw; c.height = sh;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      return t;
    } catch (e) { return null; }
  }

  /* 대장간 간판 — 어두운 철판 + 황금 모루 문장 */
  function signedPlaqueTex() {
    return canvasTex(512, 236, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2b2f38'); g.addColorStop(0.5, '#1b1e25'); g.addColorStop(1, '#12141a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c9963e'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3; ctx.strokeRect(18, 18, w - 36, h - 36);
      // 황금 모루 문장
      ctx.fillStyle = '#e0b055';
      ctx.beginPath();
      ctx.moveTo(w * 0.30, h * 0.34); ctx.lineTo(w * 0.70, h * 0.34); ctx.lineTo(w * 0.70, h * 0.42);
      ctx.lineTo(w * 0.585, h * 0.44); ctx.lineTo(w * 0.57, h * 0.56); ctx.lineTo(w * 0.64, h * 0.56);
      ctx.lineTo(w * 0.64, h * 0.66); ctx.lineTo(w * 0.36, h * 0.66); ctx.lineTo(w * 0.36, h * 0.56);
      ctx.lineTo(w * 0.43, h * 0.56); ctx.lineTo(w * 0.415, h * 0.44); ctx.lineTo(w * 0.30, h * 0.42);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(w * 0.70, h * 0.36); ctx.quadraticCurveTo(w * 0.80, h * 0.38, w * 0.80, h * 0.42); ctx.lineTo(w * 0.70, h * 0.42); ctx.closePath(); ctx.fill();
      // 작은 불꽃
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath(); ctx.moveTo(w * 0.22, h * 0.68); ctx.quadraticCurveTo(w * 0.25, h * 0.5, w * 0.22, h * 0.38);
      ctx.quadraticCurveTo(w * 0.19, h * 0.5, w * 0.22, h * 0.68); ctx.fill();
      ctx.beginPath(); ctx.moveTo(w * 0.78, h * 0.68); ctx.quadraticCurveTo(w * 0.81, h * 0.5, w * 0.78, h * 0.38);
      ctx.quadraticCurveTo(w * 0.75, h * 0.5, w * 0.75, h * 0.38); ctx.quadraticCurveTo(w * 0.75, h * 0.5, w * 0.78, h * 0.68); ctx.fill();
    });
  }

  /* ── 반환 핸들 ─────────────────────────────────────────── */
  const handle = {
    group,
    spec: FORGE_SPEC,
    parts: {},
    update: () => {},
    emitEmbers: () => {},
    dispose: () => {},
    ready,
    get textureLoaded() { return textureLoaded; },
    get isBuilt() { return built; },
  };
  group.userData.handle = handle;
  return handle;
}

export default { createForge, FORGE_SPEC };
