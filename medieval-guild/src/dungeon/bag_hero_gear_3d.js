// bag_hero_gear_3d.js — 《다크 솔트》 가방 3D 영웅: UAL 7등신 + 고급 3D 장비 v2 (v81)
// 'use strict';
//
// ── 무엇을 바꿨나 (v81) ───────────────────────────────────────────────────────
//  · v49(PR #489)까지는 hero3d_v43 '레고 박스 영웅' 소켓(R_SwordSocket·L_ShieldSocket·HelmetSocket…)에
//    박스 프리미티브 파츠를 덧씌우는 오버레이였다(사용자 피드백 "장비들 디테일좀 업데이트 못하나 / 레고같어").
//  · v81은 가방 3D 영웅 자체를 **UAL 7등신 영웅(ual_hero_v49 · ual_standard.glb)** 으로 교체하고,
//    전사는 **gear_detail_v2 고급 장비**(곡면 카이트 실드·바이저 슬릿 투구·다층 곡면 흉갑·4겹 견갑·
//    양면 베벨 대검) 블록 7슬롯 + 천 물리 망토(ClothChainV49)를 장착한다.
//    궁수·마법사(어쌔신 포함)는 UAL 기본 세트(v48 DEFAULT_EQUIP)를 장착한다.
//  · 뷰어(equip_viewer_3d.js)의 pivot/scene/camera 를 공유한다 — 뷰어가 만든 박스 영웅(group)은 숨기고
//    피벗에 UAL 영웅을 붙이므로, 뷰어의 360° 드래그 회전·자동 회전·리사이즈가 그대로 동작한다.
//  · 뷰어에 추가한 두 훅: addFrameHook(프레임마다 UAL 영웅 애니메이션·망토 바람 갱신),
//    setFrameHook(카메라 프레이밍 — UAL 영웅 키에 맞춤).
//  · 장비 장착/해제는 블록 attachBlock/detachBlock 으로 즉시 반영:
//      투구 ↔ 민머리(헤어) · 갑옷(흉갑+폴드·벨트·견갑 2) ↔ 맨몸 · 무기 ↔ 빈손 · 장갑 · 부츠.
//    방패(v2 카이트 실드)는 전사 자동(가방 스키마에 방패 슬롯이 없음) · 망토는 항상.
//
// 사용:
//   import { createBagHeroGearOverlay } from './bag_hero_gear_3d.js';
//   const overlay = createBagHeroGearOverlay(viewer);
//   overlay.sync({ cls: 'warrior', gender: 'M', gear: { weapon, helmet, armor, gloves, ring, boots } });
//   await overlay.ready();   // UAL 에셋 로드 + 첫 장착 완료(QA 대기용 · 선택)
//   overlay.dispose();

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createGLBAssetLibrary } from './darkchoco_glb_loader_v48.js';
import { createUALAssetKit } from './ual_pbr_face_hair_v48.js';
import { createGeomKit } from './ual_pbr_geometry_v48.js';
import { createUALHeroV49 } from './ual_hero_v49.js';
import { DEFAULT_EQUIP } from './ual_pbr_gear_v48.js';
import { registerGearDetailV2, GEAR_DETAIL_V2_BLOCKS } from './gear_detail_v2.js';
import { registerGearVarietyV83, V83_BLOCK } from './gear_variety_v83.js';
import { registerNoviceOutfitV89, tuneNoviceBodyMaterialV89, NOVICE_V89_BLOCK } from './novice_outfit_v89.js';
import {
  BAG_HERO_GEAR_SLOTS, normalizeBagGear, bagGearSignature,
  weaponKindOf, helmetKindOf, armorKindOf, shieldStyleOf,
  helmShapeOf, armorShapeOf, glovesShapeOf, bootsShapeOf, weaponShapeOf, weaponSuppressesShield,
} from './bag_hero_gear_presets.js';

export const BAG_HERO_GEAR_3D_SOURCE = 'bag_hero_gear_3d_ual_v2';
export const BAG_HERO_GEAR_3D_VERSION = '2.1.0';   // ?v=91: 망토 바람 제거 · 고정 처짐

const CLASS_ALIAS = Object.freeze({ warrior: 'warrior', knight: 'warrior', ranger: 'archer', archer: 'archer', mage: 'mage', wizard: 'mage', rogue: 'assassin', assassin: 'assassin' });

export function baseClassOf(cls, hero) {
  const b = hero && hero.inst && hero.inst.baseCls;
  if (b && CLASS_ALIAS[b]) return CLASS_ALIAS[b];
  return CLASS_ALIAS[String(cls || '').trim().toLowerCase()] || 'warrior';
}

/** 가방 직업 → UAL 영웅 클래스(warrior/archer/mage). 어쌔신은 UAL 클래스가 없어 궁수 모델을 쓴다. */
function ualClassOf(cls) {
  const b = baseClassOf(cls, null);
  // ?v=93 — 암살자는 자체 스타일(매트 차콜 가죽·슬림 스카프)로 archer 모델을 빌린다
  if (b === 'assassin') return 'assassin';
  if (b === 'archer') return 'archer';
  if (b === 'mage') return 'mage';
  return 'warrior';
}

/* ── UAL 에셋(킷·GLB·클립) 모듈 캐시 — 가방을 닫았다 열어도 다시 받지 않는다 ── */
let ualEnvPromise = null;
function loadUalEnv() {
  if (!ualEnvPromise) {
    ualEnvPromise = (async () => {
      const ualBase = new URL('../../assets/models/ual-pbr/', import.meta.url).href;
      const cc0Base = new URL('../../assets/models/cc0/', import.meta.url).href;
      const kit = await createUALAssetKit(THREE, ualBase);
      // ?v=89 — 검은 바디슈트(맨네킹) 톤 보정: 가방 전용 env.kit 의 body 재질만 아마 속옷 톤으로 바꾼다.
      try { tuneNoviceBodyMaterialV89(kit); } catch (e) { /* noop */ }
      const lib = createGLBAssetLibrary(THREE, GLTFLoader, SkeletonUtils, { baseUrl: cc0Base });
      await lib.preload(['ual_standard']);
      const gltf = await new Promise((res, rej) => new GLTFLoader().load(cc0Base + 'ual_standard.glb', res, undefined, rej));
      return { kit, lib, clips: gltf.animations || [] };
    })().catch((e) => { ualEnvPromise = null; throw e; });
  }
  return ualEnvPromise;
}

/* UAL 7등신 영웅 키 실측 — 투구(뿔) 포함 최고점 ≈ 2.06, 기본 두상 정수리 ≈ 1.83 */
const UAL_HEAD_TOP = 2.02;
const UAL_FOOT_Y = 0.006;                     // 뷰어 발판 윗면(y≈0.005)
const CAPE_WIND_LOCAL = new THREE.Vector3(0.02, 0.00, -0.03);   // ?v=91: 뒤로 날리던 강풍(0.30, 0.03, -0.40) 제거 — 중력으로 등 라인을 따라 처진다

export function createBagHeroGearOverlay(viewer) {
  let disposed = false;
  let status = 'idle';          // idle | loading | ready | error
  let loadError = null;
  let env = null;
  let hero = null;
  let heroCls = null;
  let curSig = '';
  let curLoadout = null;
  let parts = [];               // 장착 기록 [{ slot, part(blockId), kind, grade, lv, meshes, tris, group }]
  let hiddenBase = 0;
  let boxHidden = false;
  let hookOff = null;
  let frameHookSet = false;
  let loadPromise = null;
  let loadResolve = null;
  let attachErrors = [];
  const windV = new THREE.Vector3();

  function newPromiseHolder() {
    loadPromise = new Promise((res) => { loadResolve = res; });
  }
  newPromiseHolder();

  function resolveLoad(v) { try { if (loadResolve) { loadResolve(v); loadResolve = null; } } catch (e) { /* noop */ } }

  /* ── 카메라 프레이밍 — UAL 영웅 키(머리 꼭대기) 기준, 뷰어 기본 프레임과 같은 공식 ── */
  function frameUal(ctx) {
    if (!hero) return false;
    const camera = ctx.camera;
    const width = Math.max(1, ctx.width || 1), height = Math.max(1, ctx.height || 1);
    const aspect = Math.max(0.2, width / height);
    const fov = camera.fov || 30;
    const halfV = Math.tan((fov * Math.PI / 180) / 2);
    const bottom = -0.06;
    const headTop = UAL_HEAD_TOP;
    const h = Math.max(0.8, headTop - bottom);
    const cy = (headTop + bottom) / 2;
    // 하단 슬롯 버튼 줄(약 62px) 위에 발이 오도록 — 뷰어 기본 frameHero 와 동일한 비율
    const bottomRowFrac = Math.min(0.3, 62 / Math.max(120, height));
    const feetFrac = bottomRowFrac + 0.03;
    const heroFrac = Math.min(0.78, 0.98 - feetFrac);
    const visH = h / heroFrac;
    const distV = visH / 2 / halfV;
    const distH = 0.72 / (0.58 * halfV * aspect);
    const dist = Math.max(distV, distH);
    const centerFrac = feetFrac + heroFrac / 2;
    const lookY = cy - (centerFrac - 0.5) * visH;
    camera.position.set(0, lookY + dist * 0.10, dist);
    camera.lookAt(0, lookY, 0);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return true;
  }

  /* ── 프레임 갱신 — UAL 영웅 애니메이션 + 망토 천 물리(뒤로 부는 바람) ── */
  function onFrame(dt) {
    if (!hero || disposed) return;
    try {
      windV.copy(CAPE_WIND_LOCAL).applyQuaternion(viewer.pivot.quaternion);
      hero.update(dt, { wind: [windV.x, windV.y, windV.z], gustScale: 0.30 });
    } catch (e) { /* noop */ }
  }

  function hideBoxHero() {
    try {
      const g = viewer.hero && viewer.hero.group;
      if (g && g.visible) { g.visible = false; boxHidden = true; hiddenBase += 1; }
    } catch (e) { /* noop */ }
  }

  function makeHero(cls) {
    const h = createUALHeroV49(THREE, env.lib, env.clips, env.kit, {
      cls, headMode: 'separate', grade: 'common', showHelm: false, autoEquip: true,
    });
    // gear_detail_v2 고급 장비 블록 7종 + v83 다종 장비 블록(QQQ1~4 · 무기팩2)을 같은 레지스트리에 등록
    registerGearDetailV2({ THREE, G: createGeomKit(THREE), kit: env.kit, registry: env.kit.__gearRegistry });
    registerGearVarietyV83({ THREE, G: createGeomKit(THREE), kit: env.kit, registry: env.kit.__gearRegistry });
    // ?v=89 수습 모험가 기본 복장(가죽·천 튜닉 + 가슴 스트랩 + 벨트 + 주머니) — 빈 장비 자리 기본 레이어
    registerNoviceOutfitV89({ THREE, G: createGeomKit(THREE), kit: env.kit, registry: env.kit.__gearRegistry });
    h.root.position.set(0, UAL_FOOT_Y, 0);
    viewer.pivot.add(h.root);
    h.setPose('Idle_Loop', 0.30);
    h.update(0);
    return h;
  }

  function destroyHero() {
    if (!hero) return;
    try { hero.dispose(); } catch (e) { /* noop */ }
    try { if (hero.root && hero.root.parent) hero.root.parent.remove(hero.root); } catch (e) { /* noop */ }
    hero = null; heroCls = null;
  }

  /* ── 장착 블록 helpers ── */
  function countGroup(g) {
    let meshes = 0, tris = 0;
    if (g) g.traverse((n) => {
      if (!n.isMesh) return;
      meshes += 1;
      const geo = n.geometry;
      if (geo) tris += Math.round((geo.index ? geo.index.count : (geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0)) / 3);
    });
    return { meshes, tris };
  }
  function slotGroups(slot) {
    // v49 hero: blocks[slot].parts[].group — hero.root 안에서 userData.slot 으로 찾는다
    const out = [];
    if (!hero) return out;
    hero.root.traverse((n) => { if (n.userData && n.userData.slot === slot && n.userData.blockId) out.push(n); });
    return out;
  }
  function attach(slot, blockId, rec, out) {
    if (!hero) return null;
    try {
      const r = hero.attachBlock(slot, blockId);
      const gs = slotGroups(slot);
      let meshes = 0, tris = 0;
      for (const g of gs) { const cg = countGroup(g); meshes += cg.meshes; tris += cg.tris; }
      const item = Object.assign({ slot, part: blockId, group: gs.map((g) => g.name).filter(Boolean).join(',') || null, meshes, tris }, rec || {});
      parts.push(item);
      return r;
    } catch (e) {
      attachErrors.push(slot + ':' + blockId + ' ' + String((e && e.message) || e));
      return null;
    }
  }
  function detach(slot) {
    if (!hero) return;
    try { hero.detachBlock(slot); } catch (e) { /* noop */ }
  }
  /* ?v=89 기본 복장 레이어 — 부품 집계(parts · debug.slots)에는 장착 장비만 남기고, 빈 자리만 기본 복장이 덮는다. */
  function attachBase(slot, blockId) {
    if (!hero) return;
    try { hero.attachBlock(slot, blockId); } catch (e) {
      attachErrors.push('base:' + slot + ':' + blockId + ' ' + String((e && e.message) || e));
    }
  }
  const NOVICE_BASE = Object.freeze({
    chest: V83_BLOCK.armor.traveler_cloth, shoulderL: V83_BLOCK.shoulderL.traveler_cloth, shoulderR: V83_BLOCK.shoulderR.traveler_cloth,
    belt: NOVICE_V89_BLOCK.harness,
    gauntletL: V83_BLOCK.glovesL.gloves_leather, gauntletR: V83_BLOCK.glovesR.gloves_leather,
    greaveL: V83_BLOCK.bootsL.boots_leather, greaveR: V83_BLOCK.bootsR.boots_leather,
  });

  /* ── 장비 적용 — 가방 6슬롯 → UAL 블록 ─────────────────────────────────────── */
  function applyGear() {
    parts = []; attachErrors = [];
    if (!hero) return;
    const gear = normalizeBagGear(curLoadout && curLoadout.gear);
    const cls = heroCls;

    const isWarrior = cls === 'warrior';
    const B = GEAR_DETAIL_V2_BLOCKS.warrior;
    const D = DEFAULT_EQUIP[cls];
    // ① 투구 — QQQ1 6종 모양 블록(가죽 두건·냄비투구·뿔투구·바이저·서클릿·왕관) ↔ 민머리(헤어)
    if (gear.helmet) {
      const hid = V83_BLOCK.helm[helmShapeOf(gear.helmet)] || (isWarrior ? B.helm : D.helm);
      attach('helm', hid, { kind: helmetKindOf(gear.helmet), shape: helmShapeOf(gear.helmet), grade: gear.helmet.grade, lv: gear.helmet.lv, id: gear.helmet.id });
      try { hero.setShowHelm(true); } catch (e) { /* noop */ }
    } else {
      detach('helm');
      try { hero.setShowHelm(false); } catch (e) { /* noop */ }
    }
    // ② 갑옷 — QQQ2 6종 흉갑·견갑(천옷·가죽·사슬·판금·룬 경갑·성소 황금) + 벨트
    if (gear.armor) {
      const aid = armorShapeOf(gear.armor);
      const a = { kind: armorKindOf(gear.armor), shape: aid, grade: gear.armor.grade, lv: gear.armor.lv, id: gear.armor.id };
      attach('chest', V83_BLOCK.armor[aid], a);
      attach('belt', isWarrior ? B.belt : D.belt, a);
      attach('shoulderL', V83_BLOCK.shoulderL[aid], a);
      attach('shoulderR', V83_BLOCK.shoulderR[aid], a);
    } else {
      detach('chest'); detach('belt'); detach('shoulderL'); detach('shoulderR');
      // ?v=89 — 갑옷을 벗고 있어도 맨몸(검은 바디슈트)이 드러나지 않게 수습 천 튜닉 + 가슴 스트랩·가죽 벨트
      attachBase('chest', NOVICE_BASE.chest); attachBase('shoulderL', NOVICE_BASE.shoulderL); attachBase('shoulderR', NOVICE_BASE.shoulderR);
      attachBase('belt', NOVICE_BASE.belt);
    }
    // ③ 무기 — 무기팩2 6종(도끼·낫·철퇴·석궁·지팡이·쌍검)은 전용 블록, 기존 무기는 GD2 대검 / v48 기본
    const wShape = weaponShapeOf(gear.weapon);
    if (gear.weapon) {
      const wk = weaponKindOf(gear.weapon);
      const rec = { kind: wk, shape: wShape, grade: gear.weapon.grade, lv: gear.weapon.lv, id: gear.weapon.id };
      if (wShape) attach('weaponR', V83_BLOCK.weapon[wShape], rec);
      else if (isWarrior) attach('weaponR', wk === 'greatsword' ? B.weaponR : 'longsword', rec);
      else attach('weaponR', D.weaponR, rec);
    } else {
      detach('weaponR');
    }
    // ④ 방패 — 전사 자동(QQQ3 6종: 등급·구성 연동), 양손 무기는 방패 억제(무기팩2 정책)
    const twoHand = !!(gear.weapon && weaponSuppressesShield(gear.weapon));
    if (isWarrior) {
      if (wShape === 'blood_pact_twin_swords') {
        detach('offhandL'); // 쌍검 보조검은 weaponR 블록이 왼손에 함께 부착
      } else if (twoHand) {
        detach('offhandL');
      } else {
        const sh = shieldStyleOf(gear, 'warrior');
        attach('offhandL', V83_BLOCK.shield[sh.shapeId] || B.offhandL, { kind: 'shield', shape: sh.shapeId, grade: sh.grade, lv: 0, id: 'auto:' + sh.shapeId });
      }
    } else {
      attach('offhandL', D.offhandL, { kind: 'offhand', grade: gear.weapon ? gear.weapon.grade : 'common', lv: 0, id: 'auto:' + D.offhandL });
    }
    // ⑤ 장갑 — QQQ4 4종(천·가죽·강철 건틀릿·룬 건틀릿)
    if (gear.gloves) {
      const gid = glovesShapeOf(gear.gloves);
      const g = { kind: 'gauntlet', shape: gid, grade: gear.gloves.grade, lv: gear.gloves.lv, id: gear.gloves.id };
      attach('gauntletL', V83_BLOCK.glovesL[gid] || D.gauntletL, g);
      attach('gauntletR', V83_BLOCK.glovesR[gid] || D.gauntletR, g);
    } else {
      detach('gauntletL'); detach('gauntletR');
      attachBase('gauntletL', NOVICE_BASE.gauntletL); attachBase('gauntletR', NOVICE_BASE.gauntletR); // ?v=89 기본 가죽 팔 보호대·장갑
    }
    // ⑥ 장화 — QQQ4 4종(천·가죽·강철 그리브·룬 그리브)
    if (gear.boots) {
      const bid = bootsShapeOf(gear.boots);
      const b = { kind: 'boots', shape: bid, grade: gear.boots.grade, lv: gear.boots.lv, id: gear.boots.id };
      attach('greaveL', V83_BLOCK.bootsL[bid] || D.greaveL, b);
      attach('greaveR', V83_BLOCK.bootsR[bid] || D.greaveR, b);
    } else {
      detach('greaveL'); detach('greaveR');
      attachBase('greaveL', NOVICE_BASE.greaveL); attachBase('greaveR', NOVICE_BASE.greaveR); // ?v=89 기본 가죽 장화
    }

    // ⑦ 천 물리 망토(ClothChainV49, 금실 테두리 룬 문장) — 항상
    if (!hero.slots || hero.slots.cape !== 'cloth_cape_v49') {
      try { hero.attachBlock('cape', 'cloth_cape_v49'); } catch (e) { attachErrors.push('cape ' + String((e && e.message) || e)); }
    }
    // 무기 인챈트/궤적 OFF — 고급 장비 v2 베벨·룬 홈 디테일을 그대로 보여 준다(시안과 동일)
    try { if (hero.enchant && hero.enchant.setVisible) hero.enchant.setVisible(false); } catch (e) { /* noop */ }
    try { if (hero.trail && hero.trail.mesh) hero.trail.mesh.visible = false; } catch (e) { /* noop */ }
    try { hero.root.updateMatrixWorld(true); } catch (e) { /* noop */ }
  }

  function sigOf(loadout) {
    const cls = (loadout && (loadout.cls || loadout.classId || loadout.class)) || 'warrior';
    const gender = (loadout && loadout.gender) || 'M';
    return bagGearSignature(cls, gender, loadout && loadout.gear);
  }

  function applyLoadout() {
    if (!hero) return;
    const cls = ualClassOf(curLoadout && (curLoadout.cls || curLoadout.classId || curLoadout.class));
    if (cls !== heroCls) {
      destroyHero();
      hero = makeHero(cls); heroCls = cls;
    }
    applyGear();
    curSig = sigOf(curLoadout);
  }

  function startLoad() {
    status = 'loading'; loadError = null;
    hideBoxHero();
    if (!hookOff && typeof viewer.addFrameHook === 'function') hookOff = viewer.addFrameHook(onFrame);
    if (!frameHookSet && typeof viewer.setFrameHook === 'function') { viewer.setFrameHook(frameUal); frameHookSet = true; }
    loadUalEnv().then((e) => {
      if (disposed) return;
      env = e;
      hero = makeHero(ualClassOf(curLoadout && (curLoadout.cls || curLoadout.classId || curLoadout.class)));
      heroCls = hero.cls;
      applyGear();
      curSig = sigOf(curLoadout);
      status = 'ready';
      try { viewer.frame(); } catch (e2) { /* noop */ }
      try { viewer.render(); } catch (e2) { /* noop */ }
      resolveLoad(debug());
    }).catch((e) => {
      status = 'error'; loadError = String((e && e.stack) || e);
      // 로드 실패 — 숨겼던 박스 영웅을 되살려 가방이 빈 화면이 되지 않게 한다
      try { if (boxHidden) { if (viewer.hero && viewer.hero.group) viewer.hero.group.visible = true; boxHidden = false; } } catch (e2) { /* noop */ }
      resolveLoad(debug());
    });
  }

  function sync(loadout) {
    if (disposed) return debug();
    curLoadout = loadout || {};
    if (status === 'idle') { startLoad(); return debug(); }
    if (status === 'loading') return debug();
    if (status === 'error') { startLoad(); return debug(); }
    if (status === 'ready' && hero) {
      const sig = sigOf(curLoadout);
      if (sig !== curSig) { applyLoadout(); try { viewer.render(); } catch (e) { /* noop */ } }
      return debug();
    }
    return debug();
  }

  function clear() {
    // 장착 블록만 해제(영웅·몸·헤어·망토 제외) — 다음 sync 에서 다시 부착
    if (!hero) return;
    for (const slot of ['helm', 'chest', 'belt', 'shoulderL', 'shoulderR', 'weaponR', 'offhandL', 'gauntletL', 'gauntletR', 'greaveL', 'greaveR']) detach(slot);
    try { hero.setShowHelm(false); } catch (e) { /* noop */ }
    parts = []; curSig = '';
  }

  function debug() {
    let meshes = 0, tris = 0;
    if (hero) {
      hero.root.traverse((n) => {
        if (!n.isMesh) return;
        meshes += 1;
        const geo = n.geometry;
        if (geo) tris += Math.round((geo.index ? geo.index.count : (geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0)) / 3);
      });
    }
    let st = null;
    try { st = hero && hero.stats ? hero.stats() : null; } catch (e) { st = null; }
    const slots = {};
    for (const p of parts) slots[p.slot] = (slots[p.slot] || 0) + 1;
    return {
      source: BAG_HERO_GEAR_3D_SOURCE, version: BAG_HERO_GEAR_3D_VERSION, disposed,
      status, error: loadError, rigBound: !!hero,
      sig: curSig, hiddenBase, boxHidden, attachErrors: attachErrors.slice(),
      heroClass: heroCls, hero: st,
      parts: parts.map((p) => ({ slot: p.slot, part: p.part, kind: p.kind, id: p.id || null, grade: p.grade, lv: p.lv, group: p.group, meshes: p.meshes, tris: p.tris })),
      slots, totalMeshes: parts.reduce((a, p) => a + p.meshes, 0), totalTris: parts.reduce((a, p) => a + p.tris, 0),
      liveMeshes: meshes, liveTris: tris,
    };
  }

  function dispose() {
    if (disposed) return { alreadyDisposed: true };
    disposed = true;
    try { if (hookOff) hookOff(); } catch (e) { /* noop */ }
    hookOff = null;
    try { if (frameHookSet && typeof viewer.setFrameHook === 'function') viewer.setFrameHook(null); } catch (e) { /* noop */ }
    frameHookSet = false;
    destroyHero();
    try { if (boxHidden && viewer.hero && viewer.hero.group) viewer.hero.group.visible = true; } catch (e) { /* noop */ }
    boxHidden = false;
    parts = [];
    resolveLoad(debug());
    return { alreadyDisposed: false };
  }

  return {
    source: BAG_HERO_GEAR_3D_SOURCE, version: BAG_HERO_GEAR_3D_VERSION,
    sync, clear, debug, dispose, _slots: BAG_HERO_GEAR_SLOTS,
    ready: () => loadPromise,
    getStatus: () => status,
    getHero: () => hero,
  };
}

export default { BAG_HERO_GEAR_3D_SOURCE, BAG_HERO_GEAR_3D_VERSION, baseClassOf, createBagHeroGearOverlay };
