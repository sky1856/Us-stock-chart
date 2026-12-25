// ual_hero_v49.js — 《다크 솔트》 UAL 7등신 영웅 업그레이드 v4.9 통합 모듈
// 'use strict';
// · HeadSwap: UAL Mannequin(마네킹)의 목·머리 정점을 목 안쪽으로 완전히 접어 소멸(비침 0)
//   → 화이트/다크 마네킹 머리통·턱 경계가 측면·후면에서도 보이지 않는다.
// · 머리 2안:
//     1안 separate — `face`(head_block_v49: 목·턱·뒤통수·귀 일체형 피부 두상) + `hair`(hair_block_v49: 속 찬 폐곡면 통째 헤어)
//                    → 투구 착용 시 hair 슬롯만 숨김(쉽게 분리)
//     2안 unified  — `face` = unified_head_hair_block(얼굴+헤어가 헤어라인에서 이어지는 연속 1통) → 투구 시 통째 교체
// · 등급(common/legendary): 전설 착용 시 3직업 금빛/룬 어깨 갑주·투구 장식·가슴 문장(legend* 슬롯 4개) 추가
// · 망토 천 물리: ClothChainV49 규약 어댑터(기본값: ual_cloth_enchant_v49 폴백, opts.v49 로 1탄 모듈 주입 가능)
// · 무기 인챈트: WeaponEnchantV49 규약 어댑터(전사 화염·궁수 번개·마법사 성광/비전) + 1드로우콜 속성 궤적
// · 세부 장비(투구·흉갑·견갑·팔목·허리·각반·보조무기)는 v48 gear 레지스트리를 그대로 재사용한다(기존 파일 무수정).
// · THREE·lib·clips·kit 를 인자로 주입받는다(순수 import 는 같은 폴더 v48/v49 모듈만) · Math.random 없음 · DOM 없음.

import { createGeomKit } from './ual_pbr_geometry_v48.js';
import { registerGear, DEFAULT_EQUIP } from './ual_pbr_gear_v48.js';
import { createHeadMaterialsV49, buildHeadBlockV49, buildHairBlockV49, buildUnifiedHeadHairBlockV49, createHeadShape } from './ual_head_hair_v49.js';
import { buildLegendBlockV49, createLegendMaterialsV49 } from './ual_legend_gear_v49.js';
import {
  createClothChainFallbackV49, createSkinnedClothMeshFallbackV49,
  createWeaponEnchantFallbackV49, createEnchantTrailV49,
} from './ual_cloth_enchant_v49.js';
import { createHeroStylerV93, modelClassOfV93, HERO_STYLE_V93_VERSION } from './hero_style_v93.js';

export const MODULE_ID = 'ual_hero_v49';
export const MODULE_VERSION = '49.1.0';   // ?v=91b: 왼 장갑 교체/단독 해제 시 방패 재피팅 + rollback
export const R147_REVISION = '147';
export const UAL_HERO_SLOTS = Object.freeze([
  'face', 'hair', 'helm', 'chest', 'shoulderL', 'shoulderR', 'gauntletL', 'gauntletR', 'belt',
  'greaveL', 'greaveR', 'cape', 'weaponR', 'offhandL',
  'legendShoulderL', 'legendShoulderR', 'legendHelm', 'legendChest',
]);
/* ?v=93 — 'assassin' 스타일 클래스 추가(archer 모델/블록을 빌려 팔레트·헤어·림으로 구분 · 신규 메시 0) */
export const UAL_HERO_CLASSES = Object.freeze(['warrior', 'archer', 'mage', 'assassin']);
export const HERO_STYLE_VERSION = HERO_STYLE_V93_VERSION;
export const UAL_HERO_GRADES = Object.freeze(['common', 'legendary']);
export const WEAPON_ENCHANT_TYPE = Object.freeze({ warrior: 'fire', archer: 'lightning', mage: 'holy' });

/* 망토 색/재질 키 · 인챈트 씨드 */
const CAPE_MAT = { warrior: 'clothCrimson', archer: 'clothGreen', mage: 'clothIndigo', assassin: 'clothGreen' };
const HEAD_HIDE_BONE = Object.freeze({ 'DEF-head': true, 'DEF-neck': true });

/* ── v48 measureSkinned 와 동일한 바인드 포즈 실측(구름·본 좌표) ── */
function measureSkinned(THREE, mesh) {
  mesh.updateMatrixWorld(true);
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones, nB = bones.length;
  const boneMats = bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[i]));
  const comp = (attr, i, k) => (k === 0 ? attr.getX(i) : k === 1 ? attr.getY(i) : k === 2 ? attr.getZ(i) : attr.getW(i));
  const world = new Float32Array(pos.count * 3);
  const dom = new Int32Array(pos.count);
  const v = new THREE.Vector3(), p = new THREE.Vector3();
  const bmi = mesh.bindMatrixInverse, bm = mesh.bindMatrix, mw = mesh.matrixWorld;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(bm);
    let sx = 0, sy = 0, sz = 0, domW = -1, domI = 0;
    for (let k = 0; k < 4; k++) {
      const w = comp(sw, i, k); if (w <= 0) continue;
      const bi = comp(si, i, k); if (bi >= nB) continue;
      const m = boneMats[bi].elements;
      sx += (m[0] * v.x + m[4] * v.y + m[8] * v.z + m[12]) * w;
      sy += (m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13]) * w;
      sz += (m[2] * v.x + m[6] * v.y + m[10] * v.z + m[14]) * w;
      if (w > domW) { domW = w; domI = bi; }
    }
    p.set(sx, sy, sz).applyMatrix4(bmi).applyMatrix4(mw);
    world[i * 3] = p.x; world[i * 3 + 1] = p.y; world[i * 3 + 2] = p.z;
    dom[i] = domI;
  }
  const acc = {};
  for (const b of bones) acc[b.name] = { n: 0, cx: 0, cy: 0, cz: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  for (let i = 0; i < pos.count; i++) {
    const a = acc[bones[dom[i]].name]; if (!a) continue;
    const x = world[i * 3], y = world[i * 3 + 1], z = world[i * 3 + 2];
    a.n++; a.cx += x; a.cy += y; a.cz += z;
    if (x < a.min[0]) a.min[0] = x; if (y < a.min[1]) a.min[1] = y; if (z < a.min[2]) a.min[2] = z;
    if (x > a.max[0]) a.max[0] = x; if (y > a.max[1]) a.max[1] = y; if (z > a.max[2]) a.max[2] = z;
  }
  const cloud = {};
  for (const k in acc) {
    const a = acc[k]; if (!a.n) continue;
    cloud[k] = { n: a.n, centroid: [a.cx / a.n, a.cy / a.n, a.cz / a.n], min: a.min, max: a.max, size: [a.max[0] - a.min[0], a.max[1] - a.min[1], a.max[2] - a.min[2]] };
  }
  return { cloud, dom };
}

/* ════════════════════════ HeadSwap — 마네킹 목·머리 정점 완전 소멸 ════════════════════════ */
/**
 * 클론 지오메트리에서 DEF-head · DEF-neck 가중치가 지배적인 정점을 목 안쪽 한 점(반경 ~1mm)으로 접는다.
 * → 마네킹 머리통·목·턱선이 완전히 사라져 새 일체형 두상이 그 자리를 대신한다(비침 0).
 */
export function collapseMannequinHeadV49(THREE, mesh, bones) {
  const g = mesh.geometry;
  const pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const names = bones.map((b) => b.name);
  const headIdx = [];
  for (let i = 0; i < names.length; i++) if (HEAD_HIDE_BONE[names[i]]) headIdx.push(i);
  const isHead = new Uint8Array(names.length);
  for (const i of headIdx) isHead[i] = 1;
  let collapsed = 0, remaining = 0;
  // 접힘 목표: 목 중심(raw) — 새 두상의 목(반경 0.05m+) 안쪽
  const CX = 0, CY = 1.452, CZ = -0.010;
  for (let i = 0; i < pos.count; i++) {
    let headW = 0, totalW = 0;
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent ? sw.getComponent(i, k) : (k === 0 ? sw.getX(i) : k === 1 ? sw.getY(i) : k === 2 ? sw.getZ(i) : sw.getW(i));
      const bi = si.getComponent ? si.getComponent(i, k) : (k === 0 ? si.getX(i) : k === 1 ? si.getY(i) : k === 2 ? si.getZ(i) : si.getW(i));
      if (w <= 0) continue;
      totalW += w;
      if (bi < isHead.length && isHead[bi]) headW += w;
    }
    const y = pos.getY(i);
    // 목·머리 지배(가중치 50% 이상) 정점만 접는다 — 몸통·어깨 깃(blend)은 보존
    if (totalW > 0 && headW / totalW >= 0.5 && y > 1.36) {
      pos.setXYZ(i, CX + (pos.getX(i) - CX) * 0.02, CY, CZ + (pos.getZ(i) - CZ) * 0.02);
      collapsed += 1;
    } else if (headW / totalW > 0.5) {
      remaining += 1;
    }
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere(); g.computeBoundingBox();
  return { collapsed, remaining };
}

/* ════════════════════════ 메인 — createUALHeroV49 ════════════════════════ */
export function createUALHeroV49(THREE, lib, clips, kit, opts) {
  const o = opts || {};
  const cls = o.cls;
  if (!UAL_HERO_CLASSES.includes(cls)) throw new Error('createUALHeroV49: cls must be warrior/archer/mage/assassin (got ' + cls + ')');
  if (!kit || !kit.mats) throw new Error('createUALHeroV49: asset kit required');
  /* ?v=93 — 직업 스타일(팔레트·PBR 재질·헤어·프레넬 림). 모델/블록 레지스트리 키는 modelCls(assassin→archer). */
  const modelCls = modelClassOfV93(cls);
  const styler = o.styler || createHeroStylerV93(THREE, kit, cls);
  const styleMats = styler.mats;
  const G = createGeomKit(THREE);
  if (!kit.__gearRegistry) kit.__gearRegistry = registerGear({ THREE, G, mats: kit.mats, kit });
  const registry = kit.__gearRegistry;
  const v49 = o.v49 || {};

  if (!kit.__v49CapeTex) kit.__v49CapeTex = {};
  const headMats = o.headMats || createHeadMaterialsV49(THREE, kit, modelCls, Object.assign({}, o, { styleCls: cls }));
  const legendMats = createLegendMaterialsV49(THREE, kit, modelCls);

  const root = new THREE.Group();
  root.name = 'UALHeroV49_' + cls;
  const actor = lib.cloneActor('ual_standard', { position: [0, 0, 0] });
  actor.root.position.set(0, 0, 0);
  root.add(actor.root);
  root.updateMatrixWorld(true);

  const skinnedMeshes = [];
  root.traverse((n) => { if (n.isSkinnedMesh) skinnedMeshes.push(n); });
  if (!skinnedMeshes.length) throw new Error('createUALHeroV49: skinned mesh not found in ual_standard clone');
  const skinned = skinnedMeshes[0];
  const originalMaterials = skinnedMeshes.map((m) => (Array.isArray(m.material) ? m.material.slice() : m.material));
  for (const m of skinnedMeshes) {
    m.material = styleMats.body || kit.mats.body;
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    try { styler.rim.patch(m.material); } catch (e) { /* noop */ }
  }

  // 본 이름 맵 · 바인드 행렬 스냅샷
  const bones = skinned.skeleton.bones;
  const boneMap = {}, bindInv = {};
  for (const b of bones) { boneMap[b.name] = b; bindInv[b.name] = b.matrixWorld.clone().invert(); }
  const measure = measureSkinned(THREE, skinned);
  const cloud = measure.cloud;
  const bp = (name) => { const b = boneMap[name]; const v = new THREE.Vector3(); b.getWorldPosition(v); return [v.x, v.y, v.z]; };
  const hc = cloud['DEF-head'];
  const anchors = {
    head: { minY: hc.min[1], maxY: hc.max[1], minZ: hc.min[2], maxZ: hc.max[2], hx: hc.size[0] / 2, hy: hc.size[1] / 2, hz: hc.size[2] / 2 },
    bone: {}, cloud,
  };
  for (const n of ['DEF-hips', 'DEF-spine001', 'DEF-spine002', 'DEF-spine003', 'DEF-neck', 'DEF-head', 'DEF-shoulderL', 'DEF-shoulderR', 'DEF-toeL']) anchors.bone[n] = bp(n);
  const sL = bp('DEF-upper_armL'), eL = bp('DEF-forearmL'), wL = bp('DEF-handL');
  const sR = bp('DEF-upper_armR'), eR = bp('DEF-forearmR'), wR = bp('DEF-handR');
  const hL = cloud['DEF-handL'], hR = cloud['DEF-handR'];
  anchors.armL = { s: sL, e: eL, w: wL, hand: [hL.centroid[0] + 0.030, hL.centroid[1] + 0.006, hL.centroid[2]] };
  anchors.armR = { s: sR, e: eR, w: wR, hand: [hR.centroid[0] - 0.030, hR.centroid[1] + 0.006, hR.centroid[2]] };
  anchors.legL = { h: bp('DEF-thighL'), k: bp('DEF-shinL'), a: bp('DEF-footL') };
  anchors.legR = { h: bp('DEF-thighR'), k: bp('DEF-shinR'), a: bp('DEF-footR') };

  // ── HeadSwap: 마네킹 목·머리 정점 접기(클론 지오메트리만 수정 — 라이브러리 원본 불변) ──
  const clonedGeos = [];
  const headSwap = { collapsedVertices: 0, remainingHeadVertices: 0, meshes: [] };
  for (const m of skinnedMeshes) {
    const g2 = m.geometry.clone();
    clonedGeos.push(g2);
    m.geometry = g2;
    const r = collapseMannequinHeadV49(THREE, m, bones);
    headSwap.collapsedVertices += r.collapsed;
    headSwap.remainingHeadVertices += r.remaining;
    headSwap.meshes.push({ name: m.name, collapsed: r.collapsed, remaining: r.remaining });
  }

  // 자체 애니메이션 믹서
  const clipMap = new Map();
  if (Array.isArray(clips)) for (const c of clips) if (c && c.name) clipMap.set(c.name, c);
  const mixer = new THREE.AnimationMixer(actor.root);
  let currentAction = null, currentClip = null;
  const seed = o.seed === undefined ? ({ warrior: 11, archer: 23, mage: 37, assassin: 29 }[cls]) : o.seed;
  const rndFn = G.rng(seed);
  const rnd = { next: rndFn, jitter: (a, b) => a + rndFn() * (b - a) };

  const blocks = {};
  const stats = { blocksBuilt: 0, blocksDetached: 0, geometriesBuilt: 0, geometriesDisposed: 0, attachCalls: 0, detachCalls: 0, rebuilds: 0 };
  let showHelm = !!o.showHelm;
  let headMode = o.headMode === 'unified' ? 'unified' : 'separate';
  let grade = o.grade === 'legendary' ? 'legendary' : 'common';
  let disposed = false;

  // 두상·헤어·전설 블록 ctx — ?v=93: 스타일 재질/헤어를 주입한다(블록 레지스트리·메타는 modelCls)
  const baseCtx = { THREE, G, mats: styleMats, kit, meta: kit.metas[modelCls], anchors, cls: modelCls, styleCls: cls, hairMats: styler.hairMats, rnd, headMats, legendMats };
  const headShape = createHeadShape(baseCtx);

  function countGeos(group) { let n = 0, m = 0; group.traverse((x) => { if (x.isMesh) { n++; m += x.geometry ? 1 : 0; } }); return { meshes: n, geos: m }; }

  /* ── 슬롯 부착/해제 ── */
  const isV83ShieldId = (id) => /^v83_shield_/.test(String(id || ''));
  const gloveIdOfBlock = (id) => { const m = /^v83_glovesL_(.+)$/.exec(String(id || '')); return m ? m[1] : null; };
  const currentGloveId = () => gloveIdOfBlock(blocks.gauntletL && blocks.gauntletL.blockId);

  /* ?v=91c: 지오메트리는 정확히 1회만 dispose 한다 — 부분 부착 rollback·disposeUnusedParts·detach 가 겹쳐도 중복 처분 0. */
  const disposedGeosSet = new WeakSet();
  function disposeGeoOnce(geo) {
    if (!geo || disposedGeosSet.has(geo)) return false;
    disposedGeosSet.add(geo);
    try { geo.dispose(); } catch (e) { /* noop */ }
    return true;
  }

  /* 슬롯만 해제한다(재피팅 없음). 공개 detachBlock 과 내부 교체가 쓴다. */
  function detachBlockRaw(slot) {
    if (slot === 'cape') return detachCape();
    const blk = blocks[slot];
    if (!blk) return { slot, detached: false, disposedGeometries: 0 };
    let disposedGeos = 0;
    for (const part of blk.parts) {
      const g = part.group;
      if (g.parent) g.parent.remove(g);
      g.traverse((x) => {
        if (!x.isMesh || !x.geometry) return;
        if (x.userData && x.userData.v49CleanupDispose) return; // cleanup closure 가 직접 처분(weaponR 소유 trail)
        if (disposeGeoOnce(x.geometry)) { disposedGeos += 1; stats.geometriesDisposed += 1; }
      });
    }
    // ?v=91c: cleanup closure 가 직접 처분한 지오메트리 수(반환값)를 합산한다.
    const extraDisposed = blk.cleanup ? (Number(blk.cleanup()) || 0) : 0;
    if (extraDisposed > 0) { disposedGeos += extraDisposed; stats.geometriesDisposed += extraDisposed; }
    delete blocks[slot];
    stats.blocksDetached += 1; stats.detachCalls += 1;
    return { slot, detached: true, blockId: blk.blockId, disposedGeometries: disposedGeos };
  }

  function disposeUnusedParts(parts) {
    for (const part of parts || []) {
      const g = part && part.group;
      if (!g) continue;
      try {
        g.traverse((x) => {
          if (!x.isMesh || !x.geometry) return;
          if (x.userData && x.userData.v49CleanupDispose) return;
          disposeGeoOnce(x.geometry);
        });
      } catch (e) { /* noop */ }
    }
  }

  /* v48/v83 레지스트리 블록 파츠를 '빌드+검증'만 한다(슬롯 상태는 건드리지 않는다).
   *  ?v=91b: 새 방패/장갑을 먼저 준비·검증한 뒤 교체하고, 실패하면 이전 슬롯 상태를 그대로 둔다(rollback).
   *  gloveIdOverride 는 장갑 교체 시 '새 장갑 id' 로 방패 피팅을 준비하는 데 쓴다. */
  function buildRegistryBlock(slot, blockId, gloveIdOverride) {
    const slotReg = registry[modelCls] && registry[modelCls][slot];
    if (!slotReg) throw new Error('attachBlock: no registry for ' + modelCls + '/' + slot);
    const entry = slotReg[blockId] || Object.values(slotReg).find((e) => e.blockId === blockId);
    if (!entry) throw new Error('attachBlock: unknown block "' + blockId + '" for ' + cls + '/' + slot + ' (have: ' + Object.keys(slotReg).join(', ') + ')');
    const ctx = { ...baseCtx, meta: kit.metas[modelCls] };
    // ?v=91 장갑 두께별 방패 fit — 방패 빌더에 현재 왼 장갑 id('v83_glovesL_<glovesId>')를 넘긴다
    if (slot === 'offhandL') ctx.gloveId = gloveIdOverride !== undefined ? gloveIdOverride : currentGloveId();
    const parts = entry.build(ctx);
    if (!Array.isArray(parts) || !parts.length) throw new Error('attachBlock: builder returned no parts for ' + entry.blockId);
    for (const p of parts) if (!p || !boneMap[p.bone]) throw new Error('attachBlock: bone not found ' + (p && p.bone));
    return { entry, parts };
  }

  /* 방패 재피팅: 새 방패를 준비·검증한 뒤 기존 방패를 교체한다. 교체 중 실패하면 기존 방패를 되돌린다. */
  function swapShieldPrepared(prepared, prevShieldId) {
    try {
      if (blocks.offhandL) detachBlockRaw('offhandL');
      attachParts('offhandL', prepared.entry.blockId, prepared.parts, null);
      return { ok: true, blockId: prepared.entry.blockId };
    } catch (e) {
      disposeUnusedParts(prepared.parts);
      let rollbackOk = false, rollbackErr = null;
      try {
        if (blocks.offhandL) detachBlockRaw('offhandL');
        if (prevShieldId) {
          const back = buildRegistryBlock('offhandL', prevShieldId, undefined);
          attachParts('offhandL', back.entry.blockId, back.parts, null);
        }
        rollbackOk = true;
      } catch (e2) { rollbackErr = String((e2 && e2.message) || e2); }
      // ?v=91c: rollback 결과를 예외에 명시(기존 그룹 유지 여부 · 실패 사유)
      try { e.rollback = { ok: rollbackOk, error: rollbackErr, blockId: blocks.offhandL ? blocks.offhandL.blockId : null }; } catch (e3) { /* noop */ }
      throw e;
    }
  }

  function detachBlock(slot) {
    if (!UAL_HERO_SLOTS.includes(slot)) throw new Error('detachBlock: unknown slot ' + slot);
    if (slot === 'cape') return detachCape();
    const prevShieldId = (slot === 'gauntletL' && isV83ShieldId(blocks.offhandL && blocks.offhandL.blockId)) ? blocks.offhandL.blockId : null;
    const res = detachBlockRaw(slot);
    // ?v=91b: 왼 장갑만 단독 해제하면 남은 v83 방패에 이전 장갑 fit 이 그대로 남는다 → 기본 fit(gloveId null)으로 다시 피팅.
    //  새 방패를 먼저 준비·검증한 뒤 교체, 실패하면 기존 방패 유지(rollback).
    if (res.detached && prevShieldId) {
      let prepared = null;
      try { prepared = buildRegistryBlock('offhandL', prevShieldId, null); }
      catch (e) { return Object.assign({}, res, { shieldRefit: { ok: false, blockId: prevShieldId, gloveId: null, error: String((e && e.message) || e), rolledBack: true } }); }
      try {
        const out = swapShieldPrepared(prepared, prevShieldId);
        return Object.assign({}, res, { shieldRefit: { ok: true, blockId: out.blockId, gloveId: null } });
      } catch (e) {
        return Object.assign({}, res, { shieldRefit: { ok: false, blockId: prevShieldId, gloveId: null, error: String((e && e.message) || e), rolledBack: !!(blocks.offhandL && blocks.offhandL.blockId === prevShieldId), rollbackError: e && e.rollback ? e.rollback.error : null } });
      }
    }
    return res;
  }

  function attachParts(slot, blockId, parts, cleanup) {
    const attached = [];
    /* ?v=93 — 붙는 파츠 메시의 재질을 직업 스타일 클론으로 교체 + 프레넬 림 패치(새 메시·드로우콜 0) */
    for (const part of parts) {
      try { styler.applyToGroup(part.group); } catch (e) { /* noop */ }
    }
    try {
      for (const part of parts) {
        const bone = boneMap[part.bone];
        if (!bone) throw new Error('attachBlock: bone not found ' + part.bone);
        const inv = bindInv[part.bone];
        inv.decompose(part.group.position, part.group.quaternion, part.group.scale);
        part.group.matrixAutoUpdate = true;
        part.group.userData.blockId = blockId;
        part.group.userData.slot = slot;
        bone.add(part.group);
        attached.push({ boneName: part.bone, group: part.group });
      }
    } catch (e) {
      // ?v=91c: 부분 부착 rollback — 이미 붙은 새 그룹을 본에서 제거하고 지오메트리를 정확히 1회 dispose 한다.
      //  blocks[slot] 은 설정하지 않았으므로 orphan 그룹이 남지 않고 기존/rollback 그룹만 남는다.
      for (const a of attached) {
        const g = a.group;
        if (g.parent) g.parent.remove(g);
        try {
          g.traverse((x) => {
            if (!x.isMesh || !x.geometry) return;
            if (x.userData && x.userData.v49CleanupDispose) return;
            disposeGeoOnce(x.geometry);
          });
        } catch (e2) { /* noop */ }
      }
      throw e;
    }
    blocks[slot] = { blockId, parts: attached, cleanup: cleanup || null };
    stats.blocksBuilt += 1; stats.attachCalls += 1;
    stats.geometriesBuilt += parts.reduce((s, p) => s + countGeos(p.group).geos, 0);
    root.updateMatrixWorld(true);
    return attached;
  }

  function attachBlock(slot, blockId) {
    if (!UAL_HERO_SLOTS.includes(slot)) throw new Error('attachBlock: unknown slot ' + slot);
    if (blockId === null || blockId === undefined) return detachBlock(slot);
    if (slot === 'cape') return attachCape();
    if (blocks[slot] && blocks[slot].blockId === blockId) return { slot, blockId, rebuilt: false };

    // ── 두상·헤어 (v49) ──
    if (slot === 'face') {
      let parts;
      if (blockId === 'unified_head_hair_block') parts = buildUnifiedHeadHairBlockV49(baseCtx);
      else if (blockId === 'head_block_v49') parts = buildHeadBlockV49(baseCtx);
      else throw new Error('attachBlock: v49 face blockId 는 head_block_v49 | unified_head_hair_block (got ' + blockId + ')');
      if (blocks[slot]) detachBlockRaw(slot);
      attachParts(slot, blockId, parts);
      return { slot, blockId, label: blockId };
    }
    if (slot === 'hair') {
      if (blockId !== 'hair_block_v49') throw new Error('attachBlock: v49 hair blockId 는 hair_block_v49 (got ' + blockId + ')');
      const parts = buildHairBlockV49(baseCtx);
      if (blocks[slot]) detachBlockRaw(slot);
      attachParts(slot, blockId, parts);
      return { slot, blockId, label: blockId };
    }
    // ── 전설 장식 (v49) ──
    if (slot === 'legendShoulderL' || slot === 'legendShoulderR' || slot === 'legendHelm' || slot === 'legendChest') {
      const part = slot === 'legendShoulderL' ? 'shoulderL' : slot === 'legendShoulderR' ? 'shoulderR' : slot === 'legendHelm' ? 'helm' : 'chest';
      const parts = buildLegendBlockV49(baseCtx, part);
      if (blocks[slot]) detachBlockRaw(slot);
      attachParts(slot, blockId, parts);
      return { slot, blockId, label: blockId };
    }

    // ── v48 레지스트리 재사용 (helm·chest·shoulder·gauntlet·belt·greave·weaponR·offhandL) ──
    //  ?v=91b: 기존에는 blocks[slot] 를 먼저 detachBlock() 한 뒤 빌드했다 — 빌드가 실패하면 슬롯이 비고,
    //  장갑 교체 뒤 방패 재빌드가 실패하면 두 슬롯(gauntletL/offhandL)의 일관성이 깨졌다.
    //  이제 '새 파츠 빌드·검증 → 모두 성공한 뒤에만 교체(실패 시 이전 상태 유지 = rollback)' 순서다.
    const { entry, parts } = buildRegistryBlock(slot, blockId, undefined);

    let cleanup = null;
    let patched = 0;
    let pendingTrail = null;
    if (slot === 'weaponR') {
      // 무기 메시 재질을 클론해 속성 인챈트를 이 무기에만 적용(키트 공유 재질 불변)
      const clones = [];
      for (const part of parts) part.group.traverse((x) => {
        if (!x.isMesh || !x.material) return;
        const src = Array.isArray(x.material) ? x.material : [x.material];
        const cloned = src.map((m) => { const c = m.clone(); c.name = (m.name || '') + '_v49weapon'; clones.push(c); return c; });
        x.material = Array.isArray(x.material) ? cloned : cloned[0];
      });
      if (!enchant) enchant = createEnchant();
      for (const part of parts) patched += enchant.attach(part.group);
      // ?v=91c: 궤적 소유권을 슬롯 cleanup closure 로 capture 하고, old detach 뒤에 전역 trail 로 commit 한다.
      //  (이전: 새 trail 을 전역 trail 에 먼저 대입 → old cleanup 이 새 trail 을 dispose/널 → hero.trail false)
      const tg = buildWeaponTrailGeometryV49(THREE, cls, anchors.armR.hand);
      const ownTrail = createEnchantTrailV49(THREE, { geometry: tg, type: WEAPON_ENCHANT_TYPE[cls], intensity: grade === 'legendary' ? 1.00 : 0.80, seed: { warrior: 3, archer: 7, mage: 13 }[cls], speed: 1.1, name: cls + '_enchant_trail' });
      ownTrail.mesh.userData = Object.assign({}, ownTrail.mesh.userData, { v49CleanupDispose: true });
      parts[0].group.add(ownTrail.mesh);
      pendingTrail = ownTrail;
      cleanup = () => {
        if (enchant) { for (const part of parts) enchant.detach(part.group); }
        let extra = 0;
        if (ownTrail && !(ownTrail.isDisposed && ownTrail.isDisposed())) { ownTrail.dispose(); extra = 1; }
        if (trail === ownTrail) trail = null;
        for (const c of clones) { try { c.dispose(); } catch (e) { /* noop */ } }
        return extra;
      };
    }
    const result = { slot, blockId: entry.blockId, label: entry.label, bones: parts.map((p) => p.bone), meshes: parts.reduce((s, p) => s + countGeos(p.group).meshes, 0) };
    if (slot === 'weaponR') result.enchantPatched = patched;

    // 무기: old detach(이전 cleanup 이 자기 소유 trail 만 처분) → 새 파츠 부착 → 새 trail commit
    if (slot === 'weaponR') {
      try {
        if (blocks[slot]) detachBlockRaw(slot);
        attachParts(slot, entry.blockId, parts, cleanup);
      } catch (e) {
        try { cleanup(); } catch (e2) { /* noop */ }
        disposeUnusedParts(parts);
        if (trail === pendingTrail) trail = null;
        throw e;
      }
      trail = pendingTrail;
      return result;
    }

    // ── ?v=91b: 왼 장갑 교체 + v83 방패 재피팅 — 두 슬롯을 원자적으로 교체 ──
    if (slot === 'gauntletL' && isV83ShieldId(blocks.offhandL && blocks.offhandL.blockId)) {
      const prevGauntletId = blocks.gauntletL ? blocks.gauntletL.blockId : null;
      const shieldId = blocks.offhandL.blockId;
      // 새 장갑에 맞춘 새 방패를 '먼저' 빌드·검증한다 — 여기서 실패하면 아무 슬롯도 바뀌지 않는다(기존 장갑·방패 유지).
      let refit = null;
      try {
        refit = buildRegistryBlock('offhandL', shieldId, gloveIdOfBlock(entry.blockId));
      } catch (e) {
        // ?v=91c: 방패 빌드 실패 시 attach 이전인 새 장갑 파츠 지오메트리를 정리한다(누수 0)
        disposeUnusedParts(parts);
        throw e;
      }
      try {
        if (blocks.gauntletL) detachBlockRaw('gauntletL');
        attachParts('gauntletL', entry.blockId, parts, cleanup);
        detachBlockRaw('offhandL');
        attachParts('offhandL', refit.entry.blockId, refit.parts, null);
      } catch (e) {
        // 교체 도중 실패 → 새 부착분(blocks 에 올라간 것) 해제 후 이전 장갑·방패 구성으로 rollback
        try { if (blocks.gauntletL && blocks.gauntletL.blockId === entry.blockId) detachBlockRaw('gauntletL'); } catch (e1) { /* noop */ }
        try { if (blocks.offhandL && blocks.offhandL.blockId === refit.entry.blockId) detachBlockRaw('offhandL'); } catch (e1) { /* noop */ }
        disposeUnusedParts(parts); disposeUnusedParts(refit.parts);
        let rollbackOk = false, rollbackErr = null;
        try {
          if (blocks.gauntletL) detachBlockRaw('gauntletL');
          if (prevGauntletId) {
            const gBack = buildRegistryBlock('gauntletL', prevGauntletId, undefined);
            attachParts('gauntletL', gBack.entry.blockId, gBack.parts, null);
          }
          if (blocks.offhandL) detachBlockRaw('offhandL');
          const sBack = buildRegistryBlock('offhandL', shieldId, currentGloveId());
          attachParts('offhandL', sBack.entry.blockId, sBack.parts, null);
          rollbackOk = true;
        } catch (e2) { rollbackErr = String((e2 && e2.message) || e2); }
        // ?v=91c: rollback 결과를 예외에 명시(기존 그룹 유지 여부 · 실패 사유)
        try { e.rollback = { ok: rollbackOk, error: rollbackErr, gauntletL: blocks.gauntletL ? blocks.gauntletL.blockId : null, offhandL: blocks.offhandL ? blocks.offhandL.blockId : null }; } catch (e3) { /* noop */ }
        throw e;
      }
      result.shieldRefit = { ok: true, blockId: refit.entry.blockId, gloveId: gloveIdOfBlock(entry.blockId) };
      return result;
    }

    if (blocks[slot]) detachBlockRaw(slot);
    attachParts(slot, entry.blockId, parts, cleanup);
    return result;
  }

  /* ── 망토 천 물리 (ClothChainV49 규약) ── */
  let cape = null;
  function createCape() {
    const anchor = new THREE.Group();
    anchor.name = 'v49_cape_anchor_' + cls;
    bindInv['DEF-spine003'].decompose(anchor.position, anchor.quaternion, anchor.scale);
    boneMap['DEF-spine003'].add(anchor);
    root.updateMatrixWorld(true);
    const chainFactory = (v49 && v49.createClothChainV49) || createClothChainFallbackV49;
    const meshFactory = (v49 && v49.createSkinnedClothMeshV49) || createSkinnedClothMeshFallbackV49;
    const chain = chainFactory(THREE, {
      anchor, name: cls + '_cape', segments: 5, segmentLength: 0.236, stiffness: 16, damping: 3.0,
      gravityScale: 1.0, windScale: 1.0, maxBackAngle: 34, maxForwardAngle: 10, maxSideAngle: 42,
      bodyRadius: 0.155, capsuleTop: 0.05, capsuleBottom: -1.32,
      anchorOffset: [0, 1.478, -0.138], restLocalDir: [0, -1, -0.12], capsuleOffset: [0, 0, 0.085],
      groundY: 0.02, seed: { warrior: 0xca9e01, archer: 0x51eeae, mage: 0x6d00a1 }[cls],
    });
    root.updateMatrixWorld(true);
    chain.reset();
    const clothMat = makeCapeMaterial(THREE, grade);
    const mesh = meshFactory(THREE, chain, {
      parent: root, across: 10, widthTop: 0.32, widthBottom: 0.58, bulge: 0.055,
      transparent: false, side: 'double', material: clothMat, name: cls + '_cape_v49_mesh',
    });
    try { styler.rim.patch(clothMat); } catch (e) { /* noop */ }
    return { anchor, chain, mesh: mesh.mesh || mesh, meshHandle: mesh, material: clothMat, ownsMaterial: true, clothMatKey: grade };
  }
  function makeCapeMaterial(THREE, g) {
    const base = styleMats[CAPE_MAT[cls]] || kit.mats[CAPE_MAT[cls]];
    const mat = base.clone();
    mat.side = THREE.DoubleSide; mat.shadowSide = THREE.DoubleSide;
    mat.name = 'ual_v49_cape_' + cls + '_' + g;
    if (g === 'legendary') {
      // 전설 망토 — 금실 테두리 + 등 중앙 룬 문장(절차 DataTexture, DOM 무관)
      const tex = createLegendCapeTextureV49(THREE, cls);
      mat.map = tex; mat.color = new THREE.Color(0xffffff);
      mat.emissive = new THREE.Color(0x2a1602); mat.emissiveIntensity = 0.5;
      mat.roughness = 0.86; mat.metalness = 0.10; mat.envMapIntensity = 0.35;
      mat.needsUpdate = true;
      const prevDispose = mat.dispose.bind(mat);
      mat.dispose = () => { try { tex.dispose(); } catch (e) { /* noop */ } prevDispose(); };
    }
    return mat;
  }
  function attachCape() {
    if (blocks.cape && cape) return { slot: 'cape', blockId: 'cloth_cape_v49', rebuilt: false };
    if (!cape) cape = createCape();
    blocks.cape = { blockId: 'cloth_cape_v49', parts: [{ boneName: 'DEF-spine003', group: cape.mesh }], cleanup: null, cloth: true };
    stats.blocksBuilt += 1; stats.attachCalls += 1; stats.geometriesBuilt += 1;
    return { slot: 'cape', blockId: 'cloth_cape_v49', label: '천 물리 망토(ClothChainV49)', chain: cape.chain.stats ? cape.chain.stats() : null };
  }
  function detachCape() {
    if (!blocks.cape || !cape) return { slot: 'cape', detached: false, disposedGeometries: 0 };
    let disposedGeos = 0;
    try { if (cape.meshHandle && cape.meshHandle.dispose) { cape.meshHandle.dispose(); disposedGeos += 1; } } catch (e) { /* noop */ }
    try { cape.chain.dispose(); } catch (e) { /* noop */ }
    if (cape.ownsMaterial && cape.material) { try { cape.material.dispose(); } catch (e) { /* noop */ } }
    if (cape.anchor && cape.anchor.parent) cape.anchor.parent.remove(cape.anchor);
    cape = null; delete blocks.cape;
    stats.blocksDetached += 1; stats.detachCalls += 1; stats.geometriesDisposed += disposedGeos;
    return { slot: 'cape', detached: true, blockId: 'cloth_cape_v49', disposedGeometries: disposedGeos };
  }
  function refreshCapeGrade() {
    if (!cape) return;
    if (cape.clothMatKey === grade) return;
    const oldMat = cape.material;
    const newMat = makeCapeMaterial(THREE, grade);
    cape.mesh.material = newMat;
    if (cape.meshHandle) cape.meshHandle.material = newMat;
    cape.material = newMat; cape.clothMatKey = grade;
    try { oldMat.dispose(); } catch (e) { /* noop */ }
  }

  /* ── 무기 인챈트 ── */
  let enchant = null, trail = null;
  function createEnchant() {
    const factory = (v49 && v49.createWeaponEnchant) || createWeaponEnchantFallbackV49;
    return factory(THREE, {
      type: WEAPON_ENCHANT_TYPE[cls], grade: grade === 'legendary' ? 'legendary' : 'epic',
      intensity: 1.15, speed: 1.0, rimPower: 2.3, seed: { warrior: 11, archer: 23, mage: 37 }[cls],
    });
  }
  function refreshEnchantGrade() {
    if (enchant && enchant.setGrade) enchant.setGrade(grade === 'legendary' ? 'legendary' : 'epic');
    if (trail && trail.setIntensity) trail.setIntensity(grade === 'legendary' ? 1.00 : 0.80);
  }

  /* ── 두상/헤어/투구 가시성 ── */
  function setBlockVisible(slot, vis) {
    const blk = blocks[slot];
    if (!blk) return;
    for (const p of blk.parts) p.group.visible = !!vis;
  }
  function applyHeadVisibility() {
    if (disposed) return;
    if (headMode === 'unified') {
      const wantFace = showHelm ? 'head_block_v49' : 'unified_head_hair_block';
      if (blocks.hair) detachBlock('hair');
      if (!blocks.face || blocks.face.blockId !== wantFace) {
        stats.rebuilds += 1;
        attachBlock('face', wantFace);
      }
    } else {
      if (!blocks.face || blocks.face.blockId !== 'head_block_v49') { stats.rebuilds += 1; attachBlock('face', 'head_block_v49'); }
      if (!blocks.hair) { stats.rebuilds += 1; attachBlock('hair', 'hair_block_v49'); }
      setBlockVisible('hair', !showHelm);
    }
    setBlockVisible('helm', showHelm);
    setBlockVisible('legendHelm', showHelm);
    root.updateMatrixWorld(true);
  }
  function setHeadMode(mode) {
    if (!['separate', 'unified'].includes(mode)) throw new Error('setHeadMode: separate | unified (got ' + mode + ')');
    headMode = mode; applyHeadVisibility();
    return headMode;
  }
  function setShowHelm(v) { showHelm = !!v; applyHeadVisibility(); return showHelm; }
  function setGrade(g) {
    grade = g === 'legendary' ? 'legendary' : 'common';
    const ids = {
      legendShoulderL: modelCls + '_legend_pauldron_L', legendShoulderR: modelCls + '_legend_pauldron_R',
      legendHelm: modelCls + '_legend_helm_ornament', legendChest: modelCls + '_legend_chest_sigil',
    };
    for (const slot of ['legendShoulderL', 'legendShoulderR', 'legendHelm', 'legendChest']) {
      if (grade === 'legendary') attachBlock(slot, ids[slot]); else if (blocks[slot]) detachBlock(slot);
    }
    refreshCapeGrade(); refreshEnchantGrade();
    setBlockVisible('legendHelm', showHelm && grade === 'legendary');
    root.updateMatrixWorld(true);
    return grade;
  }

  /* ── 포즈 ── */
  function setPose(clipName, time) {
    const clip = clipMap.get(clipName);
    if (!clip) throw new Error('setPose: clip not found "' + clipName + '"');
    if (currentAction) currentAction.stop();
    const action = mixer.clipAction(clip);
    action.reset();
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.play();
    mixer.setTime(0);
    mixer.setTime(time || 0);
    currentAction = action; currentClip = clipName;
    root.updateMatrixWorld(true);
    if (cape && cape.chain) cape.chain.reset();
    return { clip: clipName, duration: clip.duration, time: time || 0 };
  }

  /* ── 프레임 갱신: 애니메이션 + 망토 천 물리 + 인챈트/궤적 ── */
  const lastRootPos = new THREE.Vector3();
  let hasLastPos = false;
  function update(dt, motion) {
    if (disposed) return;
    const d = typeof dt === 'number' && Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0;
    if (d > 0) mixer.update(d);
    root.updateMatrixWorld(true);
    if (cape && cape.chain && d > 0) {
      const mo = Object.assign({}, motion || {});
      if (!hasLastPos) { root.getWorldPosition(lastRootPos); hasLastPos = true; }
      const cur = new THREE.Vector3(); root.getWorldPosition(cur);
      const vx = (cur.x - lastRootPos.x) / d, vy = (cur.y - lastRootPos.y) / d, vz = (cur.z - lastRootPos.z) / d;
      lastRootPos.copy(cur);
      const mv = mo.velocity && mo.velocity.length >= 3 ? mo.velocity : [0, 0, 0];
      mo.velocity = [mv[0] + vx, mv[1] + vy, mv[2] + vz];
      cape.chain.update(d, mo);
    }
    if (enchant && d > 0) enchant.update(d);
    if (trail && d > 0) trail.update(d);
    root.updateMatrixWorld(true);
  }
  function seek(t) {
    if (enchant && enchant.seek) enchant.seek(t);
    if (trail && trail.seek) trail.seek(t);
    if (cape && cape.chain) cape.chain.reset();
  }

  const hero = {
    cls, modelCls, root, actor, skinned, skinnedMeshes, bones: boneMap, anchors, kit, headMats, legendMats, headShape, styler, styleState: () => styler.state(),
    get styleRim() { return styler.rim; },
    get showHelm() { return showHelm; },
    get headMode() { return headMode; },
    get grade() { return grade; },
    get slots() { const out = {}; for (const s of UAL_HERO_SLOTS) out[s] = blocks[s] ? blocks[s].blockId : null; return out; },
    get cape() { return cape; },
    get enchant() { return enchant; },
    get trail() { return trail; },
    headSwap,
    listBlocks(slot) { return slot ? Object.keys(registry[modelCls][slot] || {}) : registry[modelCls]; },
    blockLabel(slot) { return blocks[slot] ? blocks[slot].blockId : null; },
    attachBlock, detachBlock,
    setEquipBlock: attachBlock,
    setShowHelm, setHeadMode, setGrade, setPose, update, seek,
    clipNames() { return Array.from(clipMap.keys()); },
    stats() {
      let liveMeshes = 0, liveGeos = 0;
      for (const s of Object.keys(blocks)) for (const part of blocks[s].parts) {
        part.group.traverse((x) => { if (x.isMesh) { liveMeshes++; if (x.geometry) liveGeos++; } });
      }
      return {
        cls, showHelm, headMode, grade, slots: hero.slots,
        blocks: Object.keys(blocks).length, liveBlockMeshes: liveMeshes, liveBlockGeometries: liveGeos,
        geometriesBuilt: stats.geometriesBuilt, geometriesDisposed: stats.geometriesDisposed,
        blocksBuilt: stats.blocksBuilt, blocksDetached: stats.blocksDetached,
        attachCalls: stats.attachCalls, detachCalls: stats.detachCalls, rebuilds: stats.rebuilds,
        leak: stats.geometriesBuilt - stats.geometriesDisposed - liveGeos,
        headSwap: { collapsedVertices: headSwap.collapsedVertices, remainingHeadVertices: headSwap.remainingHeadVertices, meshes: headSwap.meshes.slice() },
        cape: cape ? (cape.chain.stats ? cape.chain.stats() : null) : null,
        enchant: enchant ? (enchant.getState ? enchant.getState() : null) : null,
        trail: !!trail,
      };
    },
    dispose() {
      if (disposed) return hero.stats();
      disposed = true;
      for (const s of UAL_HERO_SLOTS.slice()) { if (blocks[s]) detachBlock(s); }
      try { styler.dispose(); } catch (e) { /* noop */ }
      if (enchant) { try { enchant.dispose(); } catch (e) { /* noop */ } enchant = null; }
      if (trail) { try { trail.dispose(); } catch (e) { /* noop */ } trail = null; }
      try { mixer.stopAllAction(); mixer.uncacheRoot(actor.root); } catch (e) { /* noop */ }
      for (const c of headMats._owned || []) { /* noop */ }
      if (headMats && !o.headMats && headMats.dispose) headMats.dispose();
      if (legendMats && legendMats.dispose) legendMats.dispose();
      skinnedMeshes.forEach((m, i) => { m.material = originalMaterials[i]; });
      for (const gg of clonedGeos) { try { gg.dispose(); } catch (e) { /* noop */ } }
      if (root.parent) root.parent.remove(root);
      if (actor && typeof actor.dispose === 'function') { try { actor.dispose(); } catch (e) { /* noop */ } }
      return hero.stats();
    },
  };

  // 기본 장착
  const eq = Object.assign({}, DEFAULT_EQUIP[modelCls]);
  if (o.autoEquip !== false) {
    const equipList = o.equip || ['face', 'hair', 'helm', 'chest', 'shoulderL', 'shoulderR', 'gauntletL', 'gauntletR', 'belt', 'greaveL', 'greaveR', 'cape', 'weaponR', 'offhandL'];
    for (const slot of equipList) {
      if (slot === 'face') attachBlock('face', headMode === 'unified' ? 'unified_head_hair_block' : 'head_block_v49');
      else if (slot === 'hair') { if (headMode === 'separate') attachBlock('hair', 'hair_block_v49'); }
      else if (slot === 'cape') attachBlock('cape', 'cloth_cape_v49');
      else attachBlock(slot, eq[slot]);
    }
    if (grade === 'legendary') setGrade('legendary');
    applyHeadVisibility();
  }
  return hero;
}

/* ════════════════════════ 전설 망토 절차 텍스처 (금실 테두리 + 룬 문장) ════════════════════════ */
export function createLegendCapeTextureV49(THREE, cls) {
  const N = 96;
  const data = new Uint8Array(N * N * 4);
  const base = { warrior: [112, 18, 22], archer: [32, 62, 38], mage: [26, 28, 72], assassin: [34, 42, 60] }[cls] || [108, 20, 20];
  const gold = [206, 162, 70];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / (N - 1), v = y / (N - 1);
      const edge = Math.min(u, 1 - u, v, 1 - v);
      const weave = 0.88 + 0.12 * Math.sin(x * 1.9) * Math.sin(y * 1.7);
      let c = [base[0] * weave, base[1] * weave, base[2] * weave];
      if (edge < 0.055) {                               // 금실 테두리 띠
        const st = (Math.floor((x + y) / 6) % 2 === 0) ? 1.0 : 0.82;
        c = [gold[0] * st, gold[1] * st, gold[2] * st];
      } else if (edge < 0.075) {                        // 테두리 안쪽 금실 점선
        if (Math.floor((x + y) / 6) % 2 === 0) c = [gold[0] * 0.85, gold[1] * 0.72, gold[2] * 0.5];
      } else {
        // 등 중앙 룬 문장 — 좁은 세로 룬선 + 작은 마름모
        const du = Math.abs(u - 0.5), dv = Math.abs(v - 0.46);
        const dia = du + dv * 0.9;
        if (Math.abs(dia - 0.105) < 0.011) c = [gold[0], gold[1], gold[2]];
        if (du < 0.007 && dv > 0.06 && dv < 0.20 && (Math.floor(v * 34) % 2 === 0)) c = [gold[0] * 0.95, gold[1] * 0.85, gold[2] * 0.62];
        // 어깨~등 세로 주름 음영
        const fold = 0.90 + 0.10 * Math.sin(u * 18.0 + Math.sin(v * 5.0) * 1.2);
        c = [c[0] * fold, c[1] * fold, c[2] * fold];
      }
      const idx = (y * N + x) * 4;
      data[idx] = Math.max(0, Math.min(255, c[0])); data[idx + 1] = Math.max(0, Math.min(255, c[1])); data[idx + 2] = Math.max(0, Math.min(255, c[2])); data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.0, 1.0);
  if ('colorSpace' in tex && THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace; else tex.encoding = THREE.sRGBEncoding;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/* ════════════════════════ 무기 속성 궤적 지오메트리 (1드로우콜 가산 리본) ════════════════════════ */
export function buildWeaponTrailGeometryV49(THREE, cls, hand) {
  const pos = [], uv = [], idx = [];
  const hx = hand[0], hy = hand[1] + 0.006, hz = hand[2];
  function ribbon(rows) {
    // rows: [{c:[x,y,z], side:[dx,dy,dz], w}] — 각 단면 2정점(양쪽)
    const start = pos.length / 3;
    for (let r = 0; r < rows.length; r++) {
      const R = rows[r]; const t = r / Math.max(1, rows.length - 1);
      pos.push(R.c[0] - R.side[0] * R.w, R.c[1] - R.side[1] * R.w, R.c[2] - R.side[2] * R.w);
      pos.push(R.c[0] + R.side[0] * R.w, R.c[1] + R.side[1] * R.w, R.c[2] + R.side[2] * R.w);
      uv.push(0, t, 1, t);
      if (r < rows.length - 1) {
        const a = start + r * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
    }
  }
  if (cls === 'warrior') {
    // 화염 대검 — 날 길이 전체를 감싸는 직교 2장 리본(정면·측면 모두 보임)
    const rowsA = [], rowsB = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, y = hy + 0.17 + t * 0.90;
      const w = 0.045 + 0.045 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.05));
      rowsA.push({ c: [hx, y, hz], side: [1, 0, 0], w });
      rowsB.push({ c: [hx, y, hz], side: [0, 0, 1], w: w * 0.75 });
    }
    ribbon(rowsA); ribbon(rowsB);
    // 잔불 궤적(검 끝에서 위로 흩날리는 리본)
    const rowsC = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; rowsC.push({ c: [hx + 0.02 * Math.sin(t * 5), hy + 1.06 + t * 0.16, hz], side: [1, 0, 0], w: 0.05 * (1 - 0.75 * t) }); }
    ribbon(rowsC);
  } else if (cls === 'archer') {
    // 번개 활 — 양쪽 림 곡선을 따라 지그재그 흐름
    for (const s of [1, -1]) {
      const rows = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16, yy = 0.065 + t * 0.70;
        const z = -0.012 + 0.075 * Math.sin(Math.min(1, t * 1.55) * Math.PI * 0.62) - 0.075 * Math.pow(Math.max(0, t - 0.62) / 0.38, 1.8) * 0.95;
        rows.push({ c: [hx, hy + s * yy, hz + z], side: [1, 0, 0], w: 0.036 - 0.014 * t });
      }
      ribbon(rows);
    }
    const rowsS = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; rowsS.push({ c: [hx, hy - 0.76 + t * 1.52, hz - 0.03], side: [1, 0, 0], w: 0.022 * Math.sin(Math.PI * t) + 0.008 }); }
    ribbon(rowsS);
  } else {
    // 비전 스태프 — 보주를 도는 기울어진 마법진 궤도 2겹 + 위로 솟는 오라
    const oc = [hx, hy + 1.085, hz + 0.02];
    for (let k = 0; k < 2; k++) {
      const R = 0.095 + k * 0.045, rows = [];
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const x = oc[0] + R * Math.cos(a), yy = oc[1] + R * Math.sin(a) * (0.42 + k * 0.12), z = oc[2] + R * Math.sin(a) * 0.62 * (k ? -1 : 1);
        const nx = Math.cos(a), ny = Math.sin(a) * 0.42, nz = Math.sin(a) * 0.62 * (k ? -1 : 1);
        const nl = Math.hypot(nx, ny, nz) || 1;
        rows.push({ c: [x, yy, z], side: [nx / nl, ny / nl, nz / nl], w: 0.016 + 0.008 * k });
      }
      ribbon(rows);
    }
    const rowsA = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; rowsA.push({ c: [oc[0] + 0.02 * Math.sin(t * 4), oc[1] + 0.06 + t * 0.22, oc[2]], side: [1, 0, 0], w: 0.05 * (1 - 0.8 * t) }); }
    ribbon(rowsA);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/* ════════════════════════ 고해상도 v4.9 텍스처 업그레이드 (얼굴 2048 · 헤어 1024×2048 · PBR 1024) ════════════════════════ */
/**
 * v4.8 에셋 키트의 재질 맵을 v4.9 고해상도 폴더(assets/models/ual-pbr/v49)의 2K/1K 맵으로 교체한다.
 * · 기존 v4.8 텍스처 파일은 건드리지 않고 새 폴더만 읽는다.
 * · DOMParser·document 없이 THREE.TextureLoader 만 사용 — 브라우저(WebGL)에서만 호출한다.
 */
export async function applyHiResKitV49(THREE, kit, baseUrl, opts) {
  const base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const TL = new THREE.TextureLoader();
  const load = (p, srgb, wrap) => new Promise((res, rej) => {
    TL.load(base + p, (t) => {
      if (srgb) { if ('colorSpace' in t && THREE.SRGBColorSpace !== undefined) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding; }
      if (wrap === 'repeat') { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
      if (wrap === 'hair') { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; }
      t.anisotropy = (opts && opts.anisotropy) || 8;
      res(t);
    }, undefined, () => rej(new Error('v49 hi-res texture load failed: ' + p)));
  });
  const created = [];
  const L = async (p, srgb, wrap) => { const t = await load(p, srgb, wrap); created.push(t); return t; };
  const [ironD, ironN, ironR, ironM, goldD, goldN, goldR, goldM, leaD, leaN, leaR, chain, cCrimson, cGreen, cIndigo, cLinen, cDark,
    hBlack, hBrown, hSilver, hDark, hGrey, hWhite] = await Promise.all([
    L('pbr/metal_iron_rusty_diff.webp', true, 'repeat'), L('pbr/metal_iron_rusty_nor.webp', false, 'repeat'), L('pbr/metal_iron_rusty_rough.webp', false, 'repeat'), L('pbr/metal_iron_rusty_metal.webp', false, 'repeat'),
    L('pbr/metal_gold_hammered_diff.webp', true, 'repeat'), L('pbr/metal_gold_hammered_nor.webp', false, 'repeat'), L('pbr/metal_gold_hammered_rough.webp', false, 'repeat'), L('pbr/metal_gold_hammered_metal.webp', false, 'repeat'),
    L('pbr/leather_brown_diff.webp', true, 'repeat'), L('pbr/leather_brown_nor.webp', false, 'repeat'), L('pbr/leather_brown_rough.webp', false, 'repeat'), L('pbr/chainmail.webp', true, 'repeat'),
    L('pbr/cloth_crimson.webp', true, 'repeat'), L('pbr/cloth_green.webp', true, 'repeat'), L('pbr/cloth_indigo.webp', true, 'repeat'), L('pbr/cloth_linen.webp', true, 'repeat'), L('pbr/cloth_dark.webp', true, 'repeat'),
    L('tex/hair_black.webp', true, 'hair'), L('tex/hair_brown.webp', true, 'hair'), L('tex/hair_silver.webp', true, 'hair'), L('tex/hair_dark.webp', true, 'hair'), L('tex/hair_grey.webp', true, 'hair'), L('tex/hair_white.webp', true, 'hair'),
  ]);
  const M = kit.mats;
  const set = (mat, props) => { if (!mat) return; Object.assign(mat, props); mat.needsUpdate = true; };
  set(M.steel, { map: ironD, normalMap: ironN, roughnessMap: ironR, metalnessMap: ironM });
  set(M.steelPlain, { normalMap: ironN, roughnessMap: ironR, metalnessMap: ironM });
  set(M.steelEdge, { normalMap: ironN });
  set(M.brass, { map: goldD, normalMap: goldN, roughnessMap: goldR, metalnessMap: goldM });
  set(M.silver, { normalMap: goldN });
  for (const k of ['leather', 'leatherDark', 'leatherGreen']) set(M[k], { map: leaD, normalMap: leaN, roughnessMap: leaR });
  for (const k of ['wood', 'woodDark']) set(M[k], { normalMap: leaN });
  set(M.clothCrimson, { map: cCrimson }); set(M.clothGreen, { map: cGreen }); set(M.clothIndigo, { map: cIndigo });
  set(M.clothLinen, { map: cLinen }); set(M.clothDark, { map: cDark });
  set(M.chain, { map: chain }); set(M.body, { map: chain });
  const hairMaps = { black: hBlack, brown: hBrown, silver: hSilver, dark: hDark, grey: hGrey, white: hWhite };
  for (const hn of Object.keys(hairMaps)) {
    for (const suffix of ['_cut', '_solid', '_wisp']) { const hm = kit.hairMats && kit.hairMats[hn + suffix]; if (hm) set(hm, { map: hairMaps[hn] }); }
  }
  // 두상·헤어 전용 고해상 세트 (2K 얼굴 알베도/노멀/러프 · 1K×2K 헤어)
  kit.__v49HiResTex = kit.__v49HiResTex || {};
  const FACE = ['warrior', 'archer', 'mage'];
  const faceTex = await Promise.all(FACE.map(async (cls) => {
    const [face, nor, rough] = await Promise.all([L('tex/' + cls + '_face.webp', true, null), L('tex/' + cls + '_face_nor.webp', false, null), L('tex/' + cls + '_face_rough.webp', false, null)]);
    const hairKey = { warrior: 'black', archer: 'brown', mage: 'silver' }[cls];
    kit.__v49HiResTex[cls] = { face, nor, rough, hair: hairMaps[hairKey] };
    return cls;
  }));
  const prevDispose = kit.dispose;
  kit.dispose = () => { for (const t of created) { try { t.dispose(); } catch (e) { /* noop */ } } if (typeof prevDispose === 'function') prevDispose(); };
  return { base, textures: created.length, faces: faceTex, sizes: { face: 2048, hair: [1024, 2048], pbr: 1024 } };
}

export default Object.freeze({
  MODULE_ID, MODULE_VERSION, R147_REVISION, UAL_HERO_SLOTS, UAL_HERO_CLASSES, UAL_HERO_GRADES, WEAPON_ENCHANT_TYPE,
  collapseMannequinHeadV49, createUALHeroV49, createLegendCapeTextureV49, buildWeaponTrailGeometryV49, applyHiResKitV49,
});