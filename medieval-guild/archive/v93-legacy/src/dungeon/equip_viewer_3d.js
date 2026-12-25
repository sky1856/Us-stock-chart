// equip_viewer_3d.js — 《다크 솔트》 가방(장비창) 3D 회전 영웅 뷰어 v2
//
// PR #222 v1 의 "나무토막 마네킹 + 원시 파츠 + 십자 막대기 불꽃"을 v2에서 전면 교체했다.
//  · 몸체: 실제 3D 영웅 — hero3d_v43.js createHero3D (23관절 스켈레톤 · 4직업+성별 · 5소켓 프리셋 장비)
//  · 비율: hero_proportions_v48.js 6.5~7등신 실사풍 비율 리거(머리 0.78배 · 다리/허리 연장 · 슬림화)
//  · 무기 화염·오라: darkchoco_vfx_v46.js 자체 셰이더 —
//      createFlameCore(style:'weapon') 4색(지옥불·영혼불·저주받은 불·성화)을 무기 소켓에 부착,
//      createAuraEffect(target:'character') 5종(화염·냉기·비전·암흑·성스러움)을 발밑/등뒤에 —
//      셰이더가 depthTest 로 캐릭터 실루엣 뒤에 가려지므로 얼굴·갑옷을 가리지 않는다(maxHeadDiff 0).
//  · 360° 드래그 회전(pointer events) · ?v=91 부터 자동 회전 기본 OFF — 드래그할 때만 회전하고 놓으면 그 각도에 정지
//  · applyEquipment(spec) / applyBagLoadout({ cls, gender, gear }) 즉시 교체 · dispose() 1회 해제
//
// 사용 예:
//   import { createEquipViewer3D } from './equip_viewer_3d.js';
//   const viewer = createEquipViewer3D({ container: el, width: 320, height: 420 });
//   viewer.applyBagLoadout({ cls: 'warrior', gender: 'M', gear: { weapon: { id: 'dg_l_hellfire', grade: 'legendary' }, ... } });
//   viewer.dispose();

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createHero3D } from './hero3d_v43.js';
import { createFlameCore, createAuraEffect, FLAME_SCALE_RANGE, AURA_ELEMENTS } from './darkchoco_vfx_v46.js';
import {
  resolveHeroEquip, resolveBagLoadout, flameFitFor, normalizeClassId, describePlan,
  HERO_EQUIP_3D_SOURCE, SOCKET_IDS,
} from './hero_equip_3d.js';
import { applyHeroProportions, HERO_PROPORTION_PRESET } from './hero_proportions_v48.js';

export const EQUIP_VIEWER_3D_SOURCE = 'equip_viewer_3d';
export const EQUIP_VIEWER_3D_VERSION = '2.1.0';   // ?v=91: autoRotate 기본 OFF · initialYaw 0.235

export const VIEWER_DEFAULTS = Object.freeze({
  width: 360, height: 460, fov: 30,
  tier: null,                      // null → 자동(터치+작은 화면/저사양 = mobile)
  initialYaw: 0.235, autoRotate: false, autoRotateSpeed: 0.55,   // ?v=91: 자동 회전 기본 OFF — 드래그할 때만 회전(놓으면 그 각도에 정지), 기본 3/4 정면 13.5°. 실제 caller(dungeon_ui.js)도 기본값 사용
  dragSpeed: 0.0085, resumeDelayMs: 2200, maxPixelRatio: 2,
  background: null, showPedestal: true, autoStart: true, preserveDrawingBuffer: false,
  useProportions: true, proportions: null,
  heroTint: null,                  // { color, intensity } 선택 — 등급 색감 보정(없으면 기본)
});

const CLASS_ALIAS_TO_ENGINE = Object.freeze({ warrior: 'warrior', knight: 'warrior', ranger: 'archer', archer: 'archer', mage: 'mage', wizard: 'mage', rogue: 'assassin', assassin: 'assassin' });

export function engineClassOf(cls) {
  const k = String(cls || '').trim().toLowerCase();
  return CLASS_ALIAS_TO_ENGINE[k] || 'warrior';
}

function detectTier(explicit) {
  if (explicit === 'mobile' || explicit === 'desktop') return explicit;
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

/* ── 발판(원형 석재) — 영웅 발바닥 y=0 기준 ── */
function buildPedestal(THREE, bag) {
  const group = new THREE.Group();
  group.name = 'EQV_Pedestal';
  const mk = (geo, mat) => { bag.add(geo); bag.add(mat); const m = new THREE.Mesh(geo, mat); group.add(m); return m; };
  const stone = new THREE.MeshStandardMaterial({ color: 0x232735, roughness: 0.82, metalness: 0.22 });
  const darkStone = new THREE.MeshStandardMaterial({ color: 0x14161f, roughness: 0.9, metalness: 0.15 });
  const brass = new THREE.MeshStandardMaterial({ color: 0x9a7a3c, roughness: 0.32, metalness: 0.92, emissive: 0x2a1a05, emissiveIntensity: 0.35 });
  const base = mk(new THREE.CylinderGeometry(1.02, 1.12, 0.10, 48), stone); base.position.y = -0.05; base.receiveShadow = true;
  const topPlate = mk(new THREE.CylinderGeometry(0.96, 1.02, 0.035, 48), darkStone); topPlate.position.y = -0.0125; topPlate.receiveShadow = true;
  const rim = mk(new THREE.TorusGeometry(1.035, 0.014, 8, 64), brass); rim.rotation.x = Math.PI / 2; rim.position.y = 0.002;
  const floor = mk(new THREE.CircleGeometry(3.6, 48), new THREE.MeshStandardMaterial({ color: 0x0b0d14, roughness: 0.95, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.1; floor.receiveShadow = true;
  return group;
}

export function createEquipViewer3D(opts) {
  const o = Object.assign({}, VIEWER_DEFAULTS, opts || {});
  const tier = detectTier(o.tier);

  let canvas = o.canvas || null;
  let createdCanvas = false;
  if (!canvas) {
    canvas = document.createElement('canvas');
    createdCanvas = true;
    if (o.container && typeof o.container.appendChild === 'function') o.container.appendChild(canvas);
  }
  canvas.style.display = canvas.style.display || 'block';
  canvas.style.touchAction = 'none';
  canvas.style.width = canvas.style.width || '100%';
  canvas.style.height = canvas.style.height || '100%';

  let width = Math.max(1, Math.round(o.width || canvas.clientWidth || 360));
  let height = Math.max(1, Math.round(o.height || canvas.clientHeight || 460));

  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: !o.background,
    preserveDrawingBuffer: !!o.preserveDrawingBuffer, powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, o.maxPixelRatio));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  if (o.background) renderer.setClearColor(o.background, 1);

  const scene = new THREE.Scene();
  if (o.background) scene.background = new THREE.Color(o.background);

  const camera = new THREE.PerspectiveCamera(o.fov, width / height, 0.1, 80);

  // 조명 — 영웅 금속 반사 + 어두운 가방 배경에서 실루엣이 또렷하게
  const hemi = new THREE.HemisphereLight(0xbcd2ff, 0x2a1d12, 0.95); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff1dc, 2.25); key.position.set(-2.1, 3.9, 3.3); scene.add(key);
  const fill = new THREE.DirectionalLight(0x9db6e8, 0.75); fill.position.set(2.9, 1.9, 2.3); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffb066, 1.3); rim.position.set(0.5, 2.7, -3.0); scene.add(rim);
  const under = new THREE.PointLight(0x6a8cff, 0.55, 8, 2); under.position.set(0, 0.35, 1.3); scene.add(under);

  // 환경맵 (발판 PBR용 RoomEnvironment PMREM) — 실패해도 뷰어는 계속 동작
  const envBag = new Set();
  let envApplied = false;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const rt = pmrem.fromScene(room, 0.04);
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.55;
    envBag.add(rt); envBag.add(pmrem);
    if (typeof room.dispose === 'function') envBag.add(room);
    envApplied = true;
  } catch (e) { /* env 없이도 동작 */ }

  const pivot = new THREE.Group(); pivot.name = 'EQV_Pivot'; scene.add(pivot);

  const baseBag = new Set();
  let pedestal = null;
  if (o.showPedestal !== false) { pedestal = buildPedestal(THREE, baseBag); pivot.add(pedestal); }

  // 실제 3D 영웅 — hero3d_v43.js (23관절 · 5소켓)
  let hero = null;
  let heroError = null;
  try {
    hero = createHero3D({ renderer, scene, tier });
    pivot.add(hero.group);
  } catch (e) {
    heroError = String((e && e.message) || e);
    hero = null;
  }

  /* ── 상태 ── */
  let yaw = Number.isFinite(o.initialYaw) ? o.initialYaw : VIEWER_DEFAULTS.initialYaw;
  pivot.rotation.y = yaw;
  let autoRotate = !!o.autoRotate;
  let autoRotateSpeed = Number.isFinite(o.autoRotateSpeed) ? o.autoRotateSpeed : VIEWER_DEFAULTS.autoRotateSpeed;
  let dragging = false;
  let lastPointerX = 0;
  let activePointerId = null;
  let resumeAt = 0;
  let timeAcc = 0;
  let lastFrameMs = 0;
  let rafId = 0;
  let running = false;
  let disposed = false;
  let disposeCalls = 0;
  let dragMoves = 0;
  let dragDistance = 0;

  let curPlan = null;
  let curSpec = null;
  let curClass = null;
  let curGender = 'M';
  let propMetrics = null;
  let flameHandles = [];   // [{ handle, parent, socket }]
  let auraHandle = null;
  // v81: 외부(가방 3D 영웅 오버레이 — UAL 7등신 영웅) 갱신·카메라 프레이밍 훅
  const frameHooks = [];
  let frameHookFn = null;

  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

  /* ── 포인터 회전 (마우스/터치 공용 pointer events) ── */
  const onPointerDown = (e) => {
    if (disposed) return;
    dragging = true; activePointerId = e.pointerId; lastPointerX = e.clientX; resumeAt = Infinity;
    try { if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  };
  const onPointerMove = (e) => {
    if (!dragging || disposed) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    const dx = (e.clientX - lastPointerX);
    lastPointerX = e.clientX;
    if (dx === 0) return;
    dragMoves += 1; dragDistance += Math.abs(dx);
    yaw += dx * o.dragSpeed;
    pivot.rotation.y = yaw;
    if (!running) renderFrame();
  };
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false; resumeAt = nowMs() + o.resumeDelayMs;
    try { if (canvas.releasePointerCapture && e && e.pointerId !== undefined) canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    activePointerId = null;
  };
  const onPointerLeave = (e) => { if (dragging && e.buttons === 0) endDrag(e); };
  // WebGL 컨텍스트 손실/복구 대응 — 손실 시 preventedDefault 로 복구를 허용하고, 복구되면 즉시 다시 그린다.
  const onContextLost = (e) => { try { e.preventDefault(); } catch (err) { /* noop */ } };
  const onContextRestored = () => { try { if (!disposed) { frameHero(); renderFrame(); } } catch (err) { /* noop */ } };
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', onPointerLeave);

  function renderFrame() { if (!disposed) renderer.render(scene, camera); }

  /* ── 카메라 프레이밍 — 영웅 머리 꼭대기(리그 실측)와 발판에 맞춰 자동 ── */
  function frameHero() {
    if (frameHookFn) {
      try { if (frameHookFn({ camera, width, height, fov: camera.fov }) === true) { camera.updateMatrixWorld(true); return; } } catch (e) { /* 아래 기본 프레임으로 폴백 */ }
    }
    let headTop = 1.95;
    try {
      if (hero && hero.inst && hero.inst.rig && hero.inst.rig.nodes && hero.inst.rig.nodes.Head) {
        hero.group.updateMatrixWorld(true);
        const v = new THREE.Vector3();
        hero.inst.rig.nodes.Head.getWorldPosition(v); // pivot 기준 로컬(yaw 무관)
        // 머리 뼈는 목 위 — 정수리까지 약 0.30m(비율 적용 시 0.78배)
        const hs = propMetrics && propMetrics.preset ? propMetrics.preset.headScale : 1;
        headTop = v.y + 0.30 * hs;
      }
    } catch (e) { /* noop */ }
    const aspect = Math.max(0.2, width / height);
    const halfV = Math.tan((camera.fov * Math.PI / 180) / 2);
    const bottom = -0.06;
    const h = Math.max(0.8, headTop - bottom);
    const cy = (headTop + bottom) / 2;
    // 자동 프레이밍 — 무대 좌·우·하단 슬롯 버튼(하단 줄 약 62px)에 발이 가리지 않도록
    // 발은 하단 버튼 줄 위에, 몸은 좌우 슬롯 사이 중앙에 오도록 카메라 거리·시선을 계산한다.
    const bottomRowFrac = Math.min(0.3, 62 / Math.max(120, height));
    const feetFrac = bottomRowFrac + 0.03;
    const heroFrac = Math.min(0.78, 0.98 - feetFrac);
    const visH = h / heroFrac;
    const distV = visH / 2 / halfV;
    const distH = 0.72 / (0.58 * halfV * aspect); // 방패·대검 포함 회전 반경이 무대 폭의 58% 이내
    const dist = Math.max(distV, distH);
    const centerFrac = feetFrac + heroFrac / 2;
    const lookY = cy - (centerFrac - 0.5) * visH;
    camera.position.set(0, lookY + dist * 0.10, dist);
    camera.lookAt(0, lookY, 0);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  function disposeVfx() {
    let n = 0;
    for (const f of flameHandles) {
      try { if (f.parent) f.parent.remove(f.handle.group); } catch (e) { /* noop */ }
      try { const r = f.handle.dispose(); if (r) n += (r.geometries || 0) + (r.materials || 0); } catch (e) { /* noop */ }
    }
    flameHandles = [];
    if (auraHandle) {
      try { if (auraHandle.group.parent) auraHandle.group.parent.remove(auraHandle.group); } catch (e) { /* noop */ }
      try { const r = auraHandle.dispose(); if (r) n += (r.geometries || 0) + (r.materials || 0); } catch (e) { /* noop */ }
      auraHandle = null;
    }
    return n;
  }

  /* ── 직업·성별 적용 + 비율 리거 + 카메라 프레이밍 ── */
  function setHeroClass(cls, gender) {
    if (disposed || !hero) return null;
    const eng = engineClassOf(cls);
    if (gender === 'M' || gender === 'F') curGender = gender;
    hero.setHeroClass(eng, curGender);
    curClass = eng;
    planSig = '';
    const rig = hero.inst && hero.inst.rig ? hero.inst.rig : null;
    propMetrics = null;
    if (o.useProportions && rig) {
      try {
        propMetrics = applyHeroProportions(rig, o.proportions || undefined);
        hero.group.position.y = propMetrics.liftY || 0;
      } catch (e) { propMetrics = null; hero.group.position.y = 0; }
    } else {
      hero.group.position.y = 0;
    }
    hero.update(0, { moving: false, camera });
    frameHero();
    if (!running) renderFrame();
    return { cls: eng, gender: curGender, proportions: propMetrics };
  }

  /* ── v4.6 화염·오라 부착 ── */
  function attachVfx(plan) {
    disposeVfx();
    if (!hero || !hero.inst || !hero.inst.rig) return;
    const rig = hero.inst.rig;
    const nodes = rig.nodes || {};
    const vh = Math.max(120, canvas.height || height);

    // ① 무기 엣지 화염 — 전설/속성 무기: v4.6 createFlameCore(style:'weapon') 4색
    if (plan.flame && plan.flame.active) {
      const kind = plan.heroEquip ? plan.heroEquip.weaponKind : 'sword';
      const fit = flameFitFor(kind);
      const scale = Math.max(FLAME_SCALE_RANGE[0], Math.min(FLAME_SCALE_RANGE[1], fit.scale));
      const sockets = [fit.socket];
      if (kind === 'daggers' && nodes.L_ShieldSocket) sockets.push('L_ShieldSocket');
      for (const sockName of sockets) {
        const node = nodes[sockName];
        if (!node) continue;
        let handle = null;
        try {
          handle = createFlameCore(THREE, { style: 'weapon', scale, colorPreset: plan.flame.preset || 'inferno' });
        } catch (e) { handle = null; }
        if (!handle) continue;
        handle.group.position.set(fit.offsetX, fit.guardY, 0);
        handle.group.rotation.set(0, 0, fit.roll);
        if (typeof handle.setIntensity === 'function') handle.setIntensity(plan.flame.intensity || 1);
        if (typeof handle.setViewportHeight === 'function') handle.setViewportHeight(vh);
        handle.update(timeAcc);
        node.add(handle.group);
        flameHandles.push({ handle, parent: node, socket: sockName, preset: plan.flame.preset, scale });
      }
    }

    // ② 캐릭터 오라 — 발밑 바닥 링 + 등 뒤 레이어 (5종) · depthTest 로 얼굴/갑옷을 가리지 않음
    if (plan.trigger && plan.trigger.active && plan.trigger.auraElement && AURA_ELEMENTS[plan.trigger.auraElement]) {
      try {
        auraHandle = createAuraEffect(THREE, { element: plan.trigger.auraElement, target: 'character', intensity: plan.trigger.intensity || 1 });
        auraHandle.group.position.set(0, 0, 0);
        if (typeof auraHandle.setViewportHeight === 'function') auraHandle.setViewportHeight(vh);
        auraHandle.update(timeAcc);
        pivot.add(auraHandle.group);
      } catch (e) { auraHandle = null; }
    }
  }

  let planSig = '';
  function sigOf(plan) {
    if (!plan) return '';
    const s = plan.slots || {};
    return [plan.classId, plan.gender, JSON.stringify(plan.heroEquip), JSON.stringify(plan.flame), JSON.stringify(plan.trigger),
      Object.keys(s).map((k) => (s[k] ? k + ':' + s[k].style + ':' + s[k].rarity + ':' + (s[k].element || '') : '-')).join('|')].join('#');
  }

  function applyPlan(plan, spec) {
    curPlan = plan; curSpec = spec || null;
    if (!plan) return plan;
    if (hero) {
      const wantCls = plan.classId || curClass || 'warrior';
      const wantGender = plan.gender || curGender;
      const wantEng = engineClassOf(wantCls);
      if (!curClass || wantEng !== curClass || wantGender !== curGender) {
        planSig = '';
        setHeroClass(wantCls, wantGender);
      }
      const sig = sigOf(plan);
      // 같은 장비·같은 계획 재적용(드로어 재렌더 등) — 불필요한 장비 교체·화염/오라 재생성 생략
      if (sig !== planSig) {
        planSig = sig;
        const he = plan.heroEquip || {};
        try {
          hero.setEquip({
            weaponKind: he.weaponKind || 'sword',
            armorGrade: he.armorGrade || 'common',
            helmKind: he.helmKind || 'leather',
            legendary: !!he.legendary,
          });
        } catch (e) { /* noop */ }
        attachVfx(plan);
        hero.update(0, { moving: false, camera });
      }
    }
    if (!running) renderFrame();
    return plan;
  }

  /** 장비 spec(슬롯 스타일·팩 아이템·가방 gear) → 계획을 적용한다. */
  function applyEquipment(spec) {
    if (disposed) return null;
    const isBag = spec && typeof spec === 'object' && (spec.gear || spec.equipped || spec.loadout);
    const s = isBag && spec.loadout && typeof spec.loadout === 'object' ? spec.loadout : spec;
    const plan = isBag ? resolveBagLoadout(s) : resolveHeroEquip(s);
    return applyPlan(plan, spec);
  }

  /** 가방 장착 상태 전용: { cls|classId, gender, gear:{ weapon, helmet, armor, gloves, ring, boots } } */
  function applyBagLoadout(loadout) {
    return applyEquipment(Object.assign({}, loadout || {}));
  }

  function step(dt) {
    if (disposed) return;
    const d = Math.min(0.05, Math.max(0, Number.isFinite(dt) ? dt : 1 / 60));
    timeAcc += d;
    if (autoRotate && !dragging && nowMs() >= resumeAt) yaw += autoRotateSpeed * d;
    pivot.rotation.y = yaw;
    if (hero) { try { hero.update(d, { moving: false, camera }); } catch (e) { /* noop */ } }
    for (const f of flameHandles) { try { f.handle.update(timeAcc); } catch (e) { /* noop */ } }
    if (auraHandle) { try { auraHandle.update(timeAcc); } catch (e) { /* noop */ } }
    for (let i = 0; i < frameHooks.length; i += 1) { try { frameHooks[i](d, timeAcc); } catch (e) { /* noop */ } }
    renderFrame();
  }

  function frame(ms) {
    if (!running || disposed) return;
    rafId = requestAnimationFrame(frame);
    const t = ms / 1000;
    const dt = lastFrameMs ? Math.min(0.05, Math.max(0, t - lastFrameMs)) : 1 / 60;
    lastFrameMs = t;
    step(dt);
  }
  function start() { if (running || disposed) return; running = true; lastFrameMs = 0; rafId = requestAnimationFrame(frame); }
  function stop() { running = false; if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } }

  function setAutoRotate(on) { autoRotate = !!on; return autoRotate; }
  function getAutoRotate() { return autoRotate; }
  /** per-frame 훅 — step() 마다 fn(dt, timeAcc) 호출(해제 함수 반환). */
  function addFrameHook(fn) {
    if (typeof fn !== 'function') return () => {};
    frameHooks.push(fn);
    return () => { const i = frameHooks.indexOf(fn); if (i >= 0) frameHooks.splice(i, 1); };
  }
  /** 카메라 프레이밍 대체 훅 — fn({ camera, width, height, fov }) 이 true 를 반환하면 기본 프레이밍을 건너뛴다. */
  function setFrameHook(fn) { frameHookFn = typeof fn === 'function' ? fn : null; return frameHookFn !== null; }
  function setYaw(rad) { yaw = Number.isFinite(rad) ? rad : yaw; pivot.rotation.y = yaw; if (!running) renderFrame(); return yaw; }
  function getYaw() { return yaw; }
  function rotateBy(rad) { return setYaw(yaw + (Number.isFinite(rad) ? rad : 0)); }

  function resize(w, h) {
    if (disposed) return;
    const nw = Math.max(1, Math.round(w || width));
    const nh = Math.max(1, Math.round(h || height));
    width = nw; height = nh;
    renderer.setSize(nw, nh, false);
    frameHero();
    // 뷰포트 높이 변경 → 엠버 불씨 크기 재보정
    const vh = Math.max(120, canvas.height || nh);
    for (const f of flameHandles) { try { if (f.handle.setViewportHeight) f.handle.setViewportHeight(vh); } catch (e) { /* noop */ } }
    if (auraHandle) { try { if (auraHandle.setViewportHeight) auraHandle.setViewportHeight(vh); } catch (e) { /* noop */ } }
    if (!running) renderFrame();
  }

  function debug() {
    let meshes = 0, skinned = 0;
    try { hero.group.traverse((n) => { if (n && n.isMesh) meshes += 1; if (n && n.isSkinnedMesh) skinned += 1; }); } catch (e) { /* noop */ }
    const mem = (renderer.info && renderer.info.memory) ? renderer.info.memory : { geometries: 0, textures: 0 };
    let hd = null; try { hd = hero ? hero.debug() : null; } catch (e) { /* noop */ }
    return {
      source: EQUIP_VIEWER_3D_SOURCE, version: EQUIP_VIEWER_3D_VERSION,
      disposed, disposeCalls, running, autoRotate, autoRotateSpeed, dragging, dragMoves,
      dragDistance: Math.round(dragDistance * 100) / 100,
      yaw: Math.round(yaw * 10000) / 10000,
      meshes, skinned, heroError,
      hero: hd,
      heroClass: curClass, heroGender: curGender,
      proportions: propMetrics ? {
        liftY: Math.round(propMetrics.liftY * 1000) / 1000, totalHeight: Math.round(propMetrics.totalHeight * 1000) / 1000,
        headHeight: Math.round(propMetrics.headHeight * 1000) / 1000, headRatio: propMetrics.headRatio,
        preset: propMetrics.preset, nodes: propMetrics.nodesTouched,
      } : null,
      equip: {
        weaponKind: curPlan && curPlan.heroEquip ? curPlan.heroEquip.weaponKind : null,
        armorGrade: curPlan && curPlan.heroEquip ? curPlan.heroEquip.armorGrade : null,
        legendary: curPlan && curPlan.heroEquip ? curPlan.heroEquip.legendary : false,
      },
      flames: flameHandles.map((f) => ({ preset: f.preset, scale: f.scale, socket: f.socket, kind: f.handle.kind, style: f.handle.style, stats: f.handle.stats })),
      aura: auraHandle ? { kind: auraHandle.kind, element: auraHandle.element, target: auraHandle.target, stats: auraHandle.stats, isDisposed: auraHandle.isDisposed() } : null,
      plan: curPlan ? {
        ok: curPlan.ok, classId: curPlan.classId, gender: curPlan.gender,
        trigger: curPlan.trigger,
        flame: curPlan.flame,
        heroEquip: curPlan.heroEquip,
        slots: Object.keys(curPlan.slots).reduce((acc, k) => { if (curPlan.slots[k]) acc[k] = { style: curPlan.slots[k].style, rarity: curPlan.slots[k].rarity, element: curPlan.slots[k].element }; return acc; }, {}),
        rejected: curPlan.rejected,
      } : null,
      envApplied, memory: { geometries: mem.geometries || 0, textures: mem.textures || 0 },
      contextLost: (() => { try { const g = renderer.getContext(); return !!(g && g.isContextLost && g.isContextLost()); } catch (e) { return false; } })(),
      sizes: { width: canvas.width, height: canvas.height, cssW: width, cssH: height },
    };
  }

  function dispose() {
    disposeCalls += 1;
    if (disposed) return Object.freeze({ alreadyDisposed: true, disposed: 0, disposeCalls });
    disposed = true;
    stop();
    let n = 0;
    try { canvas.removeEventListener('pointerdown', onPointerDown); } catch (e) { /* noop */ }
    try { canvas.removeEventListener('pointermove', onPointerMove); } catch (e) { /* noop */ }
    try { canvas.removeEventListener('pointerup', endDrag); } catch (e) { /* noop */ }
    try { canvas.removeEventListener('pointercancel', endDrag); } catch (e) { /* noop */ }
    try { canvas.removeEventListener('pointerleave', onPointerLeave); } catch (e) { /* noop */ }
    try { canvas.removeEventListener('webglcontextlost', onContextLost); canvas.removeEventListener('webglcontextrestored', onContextRestored); } catch (e) { /* noop */ }
    try { n += disposeVfx(); } catch (e) { /* noop */ }
    try { if (hero) { hero.dispose(); n += 1; } } catch (e) { /* noop */ }
    try { for (const r of baseBag) { if (r && typeof r.dispose === 'function') { r.dispose(); n += 1; } } } catch (e) { /* noop */ }
    try { scene.environment = null; for (const r of envBag) { if (r && typeof r.dispose === 'function') { r.dispose(); n += 1; } } } catch (e) { /* noop */ }
    try { if (pivot.parent) pivot.parent.remove(pivot); } catch (e) { /* noop */ }
    try { if (typeof renderer.dispose === 'function') { renderer.dispose(); n += 1; } } catch (e) { /* noop */ }
    try { if (createdCanvas && canvas.parentNode) canvas.parentNode.removeChild(canvas); } catch (e) { /* noop */ }
    return Object.freeze({ alreadyDisposed: false, disposed: n, disposeCalls });
  }

  // 초기 자세 — 기본 전사 남성
  if (hero) { try { setHeroClass(o.classId || 'warrior', o.gender || 'M'); } catch (e) { heroError = String((e && e.message) || e); } }
  if (o.plan) { try { applyEquipment(o.plan); } catch (e) { /* noop */ } }
  renderFrame();
  if (o.autoStart !== false) start();

  return {
    source: EQUIP_VIEWER_3D_SOURCE, version: EQUIP_VIEWER_3D_VERSION,
    canvas, renderer, scene, camera, pivot, hero,
    setHeroClass, applyEquipment, applyBagLoadout,
    getPlan: () => curPlan, getSpec: () => curSpec, describePlan: () => (curPlan ? describePlan(curPlan) : ''),
    setAutoRotate, getAutoRotate, setYaw, getYaw, rotateBy,
    addFrameHook, setFrameHook,
    step, render: renderFrame, start, stop, resize, frame: frameHero, dispose, debug,
    getAura: () => auraHandle, getFlames: () => flameHandles,
  };
}

export { HERO_EQUIP_3D_SOURCE, SOCKET_IDS, HERO_PROPORTION_PRESET };
