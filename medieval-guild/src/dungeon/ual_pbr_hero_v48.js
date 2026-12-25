// ual_pbr_hero_v48.js — 《다크 솔트》 UAL 7등신 휴머노이드 PBR 영웅 조립 모듈 (v4.8 시안)
// 'use strict';
// · darkchoco_glb_loader_v48.js (createGLBAssetLibrary.cloneActor) 로 UAL 7등신 액터를 복제
// · Three.js r147 전역 빌드 + GLTFLoader.r147 + SkeletonUtils.r147
// · 슬롯(블록) 구조: face · hair · helm · chest · shoulderL/R · gauntletL/R · belt · greaveL/R · cape · weaponR · offhandL
//     attachBlock(slot, blockId) / detachBlock(slot) / setEquipBlock(slot, blockId|null) / setShowHelm(bool)
// · showHelm:true → helm 블록 표시 · hair 블록 완전 숨김(hairGroup.visible=false). showHelm:false → 반대.
// · 교체·해제 시 이전 파츠를 본에서 분리하고 지오메트리를 dispose (반복 교체 메모리 누수 없음, 재질·텍스처는 키트 공유)

import { createGeomKit } from './ual_pbr_geometry_v48.js';
import { createUALAssetKit } from './ual_pbr_face_hair_v48.js';
import { registerGear, DEFAULT_EQUIP } from './ual_pbr_gear_v48.js';

export const UAL_SLOTS = Object.freeze(['face', 'hair', 'helm', 'chest', 'shoulderL', 'shoulderR', 'gauntletL', 'gauntletR', 'belt', 'greaveL', 'greaveR', 'cape', 'weaponR', 'offhandL']);
export const UAL_CLASSES = Object.freeze(['warrior', 'archer', 'mage']);
export const UAL_SLOT_BONES = Object.freeze({
  face: ['DEF-head'], hair: ['DEF-head'], helm: ['DEF-head'], chest: ['DEF-spine003', 'DEF-spine002'], shoulderL: ['DEF-upper_armL'],
  shoulderR: ['DEF-upper_armR'], gauntletL: ['DEF-forearmL', 'DEF-handL'], gauntletR: ['DEF-forearmR', 'DEF-handR'], belt: ['DEF-hips'],
  greaveL: ['DEF-thighL', 'DEF-shinL', 'DEF-footL'], greaveR: ['DEF-thighR', 'DEF-shinR', 'DEF-footR'], cape: ['DEF-spine003'],
  weaponR: ['DEF-handR'], offhandL: ['DEF-handL'],
});
export { createUALAssetKit, DEFAULT_EQUIP };

/* CPU 스키닝으로 바인드 포즈 월드 정점 → 본별 클라우드 산출 */
function measureSkinned(THREE, mesh) {
  mesh.updateMatrixWorld(true);
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones, nB = bones.length;
  const boneMats = bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[i]));
  const comp = (attr, i, k) => (k === 0 ? attr.getX(i) : k === 1 ? attr.getY(i) : k === 2 ? attr.getZ(i) : attr.getW(i));
  const world = new Float32Array(pos.count * 3);
  const dom = new Int32Array(pos.count);
  const v = new THREE.Vector3(), p = new THREE.Vector3();
  const bmi = mesh.bindMatrixInverse, bm = mesh.bindMatrix;
  const mw = mesh.matrixWorld;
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
  return { cloud };
}

export function createUALHero(THREE, lib, clips, kit, opts) {
  const o = opts || {};
  const cls = o.cls;
  if (!UAL_CLASSES.includes(cls)) throw new Error('createUALHero: cls must be warrior/archer/mage (got ' + cls + ')');
  if (!kit || !kit.mats) throw new Error('createUALHero: asset kit required');
  const G = createGeomKit(THREE);
  if (!kit.__gearRegistry) kit.__gearRegistry = registerGear({ THREE, G, mats: kit.mats, kit });
  const registry = kit.__gearRegistry;

  const root = new THREE.Group();
  root.name = 'UALPBRHero_' + cls;
  const actor = lib.cloneActor('ual_standard', { position: [0, 0, 0] });
  actor.root.position.set(0, 0, 0);
  root.add(actor.root);
  root.updateMatrixWorld(true);

  const skinnedMeshes = [];
  root.traverse((n) => { if (n.isSkinnedMesh) skinnedMeshes.push(n); });
  if (!skinnedMeshes.length) throw new Error('createUALHero: skinned mesh not found in ual_standard clone');
  const skinned = skinnedMeshes[0];
  // UAL Mannequin 은 재질 2슬롯(M_Main·M_Joints) = SkinnedMesh 2개 → 모두 어두운 체인메일 언더수트로 교체
  const originalMaterials = skinnedMeshes.map((m) => (Array.isArray(m.material) ? m.material.slice() : m.material));
  for (const m of skinnedMeshes) {
    m.material = kit.mats.body;
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
  }

  // 본 이름 맵 · 바인드 행렬 스냅샷
  const bones = skinned.skeleton.bones;
  const boneMap = {};
  const bindMat = {};
  const bindInv = {};
  for (const b of bones) {
    boneMap[b.name] = b;
    bindMat[b.name] = b.matrixWorld.clone();
    bindInv[b.name] = b.matrixWorld.clone().invert();
  }
  const measure = measureSkinned(THREE, skinned);
  const cloud = measure.cloud;
  const bp = (name) => { const b = boneMap[name]; const v = new THREE.Vector3(); b.getWorldPosition(v); return [v.x, v.y, v.z]; };
  const hc = cloud['DEF-head'];
  const anchors = {
    head: { minY: hc.min[1], maxY: hc.max[1], minZ: hc.min[2], maxZ: hc.max[2], hx: hc.size[0] / 2, hy: hc.size[1] / 2, hz: hc.size[2] / 2 },
    bone: {},
    cloud,
  };
  for (const n of ['DEF-hips', 'DEF-spine001', 'DEF-spine002', 'DEF-spine003', 'DEF-neck', 'DEF-head', 'DEF-shoulderL', 'DEF-shoulderR', 'DEF-toeL']) anchors.bone[n] = bp(n);
  const sL = bp('DEF-upper_armL'), eL = bp('DEF-forearmL'), wL = bp('DEF-handL');
  const sR = bp('DEF-upper_armR'), eR = bp('DEF-forearmR'), wR = bp('DEF-handR');
  const hL = cloud['DEF-handL'], hR = cloud['DEF-handR'];
  anchors.armL = { s: sL, e: eL, w: wL, hand: [hL.centroid[0] + 0.030, hL.centroid[1] + 0.006, hL.centroid[2]] };
  anchors.armR = { s: sR, e: eR, w: wR, hand: [hR.centroid[0] - 0.030, hR.centroid[1] + 0.006, hR.centroid[2]] };
  anchors.legL = { h: bp('DEF-thighL'), k: bp('DEF-shinL'), a: bp('DEF-footL') };
  anchors.legR = { h: bp('DEF-thighR'), k: bp('DEF-shinR'), a: bp('DEF-footR') };

  // 3D 가면·두상 캡·목이 마네킹 머리/목을 완전히 덮도록, 클론 지오메트리의 목 위쪽 정점을 축소(내부 코어화).
  // (라이브러리 원본 지오메트리는 공유이므로 반드시 clone 후 수정 — 원본 노란 마네킹에는 영향 없음)
  const NECK_SHRINK_Y = 1.492, NECK_SHRINK_K = 0.68;
  const clonedGeos = [];
  for (const m of skinnedMeshes) {
    const g2 = m.geometry.clone();
    clonedGeos.push(g2);
    m.geometry = g2;
    const pa = g2.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const py = pa.getY(i);
      if (py > NECK_SHRINK_Y) {
        pa.setXYZ(i, pa.getX(i) * NECK_SHRINK_K, NECK_SHRINK_Y + (py - NECK_SHRINK_Y) * NECK_SHRINK_K, pa.getZ(i) * NECK_SHRINK_K);
      }
    }
    pa.needsUpdate = true;
    g2.computeVertexNormals();
    g2.computeBoundingSphere(); g2.computeBoundingBox();
  }

  // 자체 애니메이션 믹서 (46클립 중 임의 클립 포즈 고정용)
  const clipMap = new Map();
  if (Array.isArray(clips)) for (const c of clips) if (c && c.name) clipMap.set(c.name, c);
  const mixer = new THREE.AnimationMixer(actor.root);
  let currentAction = null, currentClip = null;
  const seed = o.seed === undefined ? ({ warrior: 11, archer: 23, mage: 37 }[cls]) : o.seed;
  const rndFn = G.rng(seed);
  const rnd = { next: rndFn, jitter: (a, b) => a + rndFn() * (b - a) };

  const blocks = {};             // slot → { blockId, label, entry, parts:[{boneName, group}] }
  const stats = { blocksBuilt: 0, blocksDetached: 0, geometriesBuilt: 0, geometriesDisposed: 0, attachCalls: 0, detachCalls: 0 };
  let showHelm = !!o.showHelm;

  function countGeos(group) { let n = 0, m = 0; group.traverse((x) => { if (x.isMesh) { n++; m += x.geometry ? 1 : 0; } }); return { meshes: n, geos: m }; }

  function applyHelmVisibility() {
    const hide = { face: false };
    for (const slot of ['helm', 'hair']) {
      const blk = blocks[slot];
      if (!blk) continue;
      const vis = slot === 'helm' ? showHelm : !showHelm;
      for (const part of blk.parts) part.group.visible = vis;
    }
    const hb = blocks.hair, hlb = blocks.helm;
    hero.hairGroup = hb && hb.parts[0] ? hb.parts[0].group : null;
    hero.helmGroup = hlb && hlb.parts[0] ? hlb.parts[0].group : null;
    if (hero.hairGroup) hero.hairGroup.name = 'hairGroup_' + cls;
    if (hero.helmGroup) hero.helmGroup.name = 'helmGroup_' + cls;
  }

  function detachBlock(slot) {
    if (!UAL_SLOTS.includes(slot)) throw new Error('detachBlock: unknown slot ' + slot);
    const blk = blocks[slot];
    if (!blk) return { slot, detached: false, disposedGeometries: 0 };
    let disposed = 0;
    for (const part of blk.parts) {
      const g = part.group;
      if (g.parent) g.parent.remove(g);
      g.traverse((x) => {
        if (x.isMesh && x.geometry) {
          x.geometry.dispose();
          disposed += 1;
          stats.geometriesDisposed += 1;
        }
      });
      g.clear ? g.clear() : null;
    }
    delete blocks[slot];
    stats.blocksDetached += 1; stats.detachCalls += 1;
    applyHelmVisibility();
    return { slot, detached: true, blockId: blk.blockId, disposedGeometries: disposed };
  }

  function attachBlock(slot, blockId) {
    if (!UAL_SLOTS.includes(slot)) throw new Error('attachBlock: unknown slot ' + slot);
    if (blockId === null || blockId === undefined) return detachBlock(slot);
    const slotReg = registry[cls][slot];
    if (!slotReg) throw new Error('attachBlock: no registry for ' + cls + '/' + slot);
    const entry = slotReg[blockId] || Object.values(slotReg).find((e) => e.blockId === blockId);
    if (!entry) throw new Error('attachBlock: unknown block "' + blockId + '" for ' + cls + '/' + slot + ' (have: ' + Object.keys(slotReg).join(', ') + ')');
    if (blocks[slot] && blocks[slot].blockId === entry.blockId) return { slot, blockId: entry.blockId, rebuilt: false };
    if (blocks[slot]) detachBlock(slot);

    const ctx = { THREE, G, mats: kit.mats, kit, meta: kit.metas[cls], anchors, cls, rnd };
    const parts = entry.build(ctx);
    if (!Array.isArray(parts) || !parts.length) throw new Error('attachBlock: builder returned no parts for ' + entry.blockId);
    const attached = [];
    for (const part of parts) {
      const bone = boneMap[part.bone];
      if (!bone) throw new Error('attachBlock: bone not found ' + part.bone);
      const inv = bindInv[part.bone];
      inv.decompose(part.group.position, part.group.quaternion, part.group.scale);
      part.group.matrixAutoUpdate = true;
      part.group.userData.blockId = entry.blockId;
      part.group.userData.slot = slot;
      bone.add(part.group);
      attached.push({ boneName: part.bone, group: part.group });
    }
    blocks[slot] = { blockId: entry.blockId, label: entry.label, entry, parts: attached };
    stats.blocksBuilt += 1; stats.attachCalls += 1;
    stats.geometriesBuilt += parts.reduce((s, p) => s + countGeos(p.group).geos, 0);
    applyHelmVisibility();
    root.updateMatrixWorld(true);
    return { slot, blockId: entry.blockId, label: entry.label, bones: attached.map((p) => p.boneName), meshes: parts.reduce((s, p) => s + countGeos(p.group).meshes, 0) };
  }

  function setShowHelm(v) {
    showHelm = !!v;
    applyHelmVisibility();
    return showHelm;
  }

  function setPose(clipName, time) {
    const clip = clipMap.get(clipName);
    if (!clip) throw new Error('setPose: clip not found "' + clipName + '"');
    if (currentAction) { currentAction.stop(); }
    const action = mixer.clipAction(clip);
    action.reset();
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.play();
    mixer.setTime(0);
    mixer.setTime(time || 0);
    currentAction = action; currentClip = clipName;
    root.updateMatrixWorld(true);
    return { clip: clipName, duration: clip.duration, time: time || 0 };
  }

  /* ?v=93 — 필수 모션 7종 연결용 클립 재생기(ual_essential_anims_v93.js 가 사용).
     · loop:true  → LoopRepeat (이미 같은 클립이면 끊지 않고 timeScale 만 갱신)
     · loop:false → LoopOnce + clampWhenFinished(옵션) — 1회성 모션 끝나면 마지막 자세 유지 또는 다음 클립으로 복귀
     · fade>0     → 이전 액션에서 crossFadeFrom 으로 자연스럽게 전환 */
  function playClip(clipName, opts) {
    const clip = clipMap.get(clipName);
    if (!clip) throw new Error('playClip: clip not found "' + clipName + '"');
    const o = opts || {};
    const loop = o.loop !== false;
    const fade = Math.max(0, +o.fade || 0);
    const ts = Number.isFinite(+o.timeScale) && +o.timeScale > 0 ? +o.timeScale : 1;
    const action = mixer.clipAction(clip);
    const same = currentAction === action;
    const loopingSame = same && loop && currentClip === clipName && !o.restart;
    if (loopingSame) {
      action.setEffectiveTimeScale(ts);
    } else {
      action.reset();
      action.enabled = true;
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop && !!o.clampWhenFinished;
      action.setEffectiveTimeScale(ts);
      action.setEffectiveWeight(1);
      action.play();
      if (!same && currentAction) {
        if (fade > 0) { try { action.crossFadeFrom(currentAction, fade, false); } catch (e) { /* noop */ } }
        else { try { currentAction.stop(); } catch (e) { /* noop */ } }
      }
      currentAction = action; currentClip = clipName;
    }
    root.updateMatrixWorld(true);
    return { clip: clipName, duration: clip.duration, loop, clampWhenFinished: action.clampWhenFinished, timeScale: ts, fade };
  }

  const hero = {
    cls, root, actor, skinned, skinnedMeshes, bones: boneMap, anchors, kit,
    get showHelm() { return showHelm; },
    get slots() { const out = {}; for (const s of UAL_SLOTS) out[s] = blocks[s] ? blocks[s].blockId : null; return out; },
    hairGroup: null, helmGroup: null,
    listBlocks(slot) { return slot ? Object.keys(registry[cls][slot] || {}) : registry[cls]; },
    blockLabel(slot) { return blocks[slot] ? blocks[slot].label : null; },
    attachBlock, detachBlock,
    setEquipBlock: attachBlock,
    setShowHelm,
    setPose,
    playClip,
    clipNames() { return Array.from(clipMap.keys()); },
    hasClip(name) { return clipMap.has(name); },
    clipDuration(name) { const c = clipMap.get(name); return c ? c.duration : 0; },
    animationState() {
      return {
        clip: currentClip,
        time: currentAction ? currentAction.time : 0,
        paused: !!(currentAction && currentAction.paused),
        enabled: !!(currentAction && currentAction.enabled),
        loop: currentAction ? currentAction.loop : null,
        clampWhenFinished: !!(currentAction && currentAction.clampWhenFinished),
        timeScale: currentAction ? currentAction.getEffectiveTimeScale() : 0,
        weight: currentAction ? currentAction.getEffectiveWeight() : 0,
        running: !!(currentAction && currentAction.isRunning()),
      };
    },
    update(dt) { mixer.update(dt); root.updateMatrixWorld(true); },
    stats() {
      let liveMeshes = 0, liveGeos = 0;
      for (const s of Object.keys(blocks)) for (const part of blocks[s].parts) {
        part.group.traverse((x) => { if (x.isMesh) { liveMeshes++; if (x.geometry) liveGeos++; } });
      }
      return {
        cls, showHelm, slots: hero.slots, hairGroupVisible: !!(hero.hairGroup && hero.hairGroup.visible),
        helmGroupVisible: !!(hero.helmGroup && hero.helmGroup.visible),
        blocks: Object.keys(blocks).length, liveBlockMeshes: liveMeshes, liveBlockGeometries: liveGeos,
        geometriesBuilt: stats.geometriesBuilt, geometriesDisposed: stats.geometriesDisposed,
        blocksBuilt: stats.blocksBuilt, blocksDetached: stats.blocksDetached,
        attachCalls: stats.attachCalls, detachCalls: stats.detachCalls,
        leak: stats.geometriesBuilt - stats.geometriesDisposed - liveGeos,
      };
    },
    dispose() {
      for (const s of UAL_SLOTS.slice()) detachBlock(s);
      try { mixer.stopAllAction(); mixer.uncacheRoot(actor.root); } catch (e) { /* noop */ }
      skinnedMeshes.forEach((m, i) => { m.material = originalMaterials[i]; });
      for (const gg of clonedGeos) { try { gg.dispose(); } catch (e) { /* noop */ } }
      if (root.parent) root.parent.remove(root);
      if (actor && typeof actor.dispose === 'function') { try { actor.dispose(); } catch (e) { /* noop */ } }
      return hero.stats();
    },
  };
  applyHelmVisibility();
  return hero;
}

export default { createUALHero, createUALAssetKit, UAL_SLOTS, UAL_CLASSES, UAL_SLOT_BONES, DEFAULT_EQUIP };
