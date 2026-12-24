// ual_hero_harness_v91.mjs — Node 전용 createUALHeroV49 하네스 (?v=91b rollback·단독 detach 재피팅 QA)
//
//  · 브라우저 자산 로더(createUALAssetKit / GLBAssetLibrary / GLTFLoader) 없이, ual_rig_probe_v91 이 읽은
//    실제 ual_standard.glb(Rig 본 53개 + Mannequin 2 primitive: M_Main / M_Joints)로 THREE.SkinnedMesh 2개와
//    Skeleton 을 그대로 재구성해 createUALHeroV49 에 넘긴다.
//  · kit.mats / kit.hairMats 는 실제 THREE.MeshStandardMaterial 을 돌려주는 지연 프록시, metas 는 두상 조형용 실측값.
//  · 이 하네스가 만든 hero 는 실제 ual_hero_v49.attachBlock / detachBlock / buildRegistryBlock 경로를 그대로 실행한다.
import { createGeomKit } from '../src/dungeon/ual_pbr_geometry_v48.js';
import { registerGearVarietyV83 } from '../src/dungeon/gear_variety_v83.js';
import { registerNoviceOutfitV89 } from '../src/dungeon/novice_outfit_v89.js';
import { createUALHeroV49, MODULE_ID, MODULE_VERSION } from '../src/dungeon/ual_hero_v49.js';

export function makeKitV91(THREE) {
  const matCache = {};
  const make = (key) => new THREE.MeshStandardMaterial({ name: String(key), color: 0x808080, roughness: 0.7, metalness: 0.1 });
  const mats = new Proxy(matCache, {
    get(t, p) {
      if (p === 'then') return undefined;
      if (!(p in t)) t[p] = make(p);
      return t[p];
    },
    set(t, p, v) { t[p] = v; return true; },
    has() { return true; },
  });
  const hairCache = {};
  const hairMats = new Proxy(hairCache, {
    get(t, p) {
      if (p === 'then') return undefined;
      if (!(p in t)) t[p] = make('hair_' + String(p));
      return t[p];
    },
    set(t, p, v) { t[p] = v; return true; },
    has() { return true; },
  });
  const meta = {
    skin: [222, 176, 148], eyeL: [0.38, 0.52], eyeR: [0.62, 0.52], browY: 0.64,
    noseTipY: 0.45, alarY: 0.40, noseBaseY: 0.36, mouthY: 0.28, chinY: 0.12, hairlineY: 0.80,
  };
  return { mats, hairMats, metas: { warrior: Object.assign({}, meta), archer: Object.assign({}, meta), mage: Object.assign({}, meta) } };
}

/** 실제 GLB 리그(probe)로 actor.root (본 계층 + SkinnedMesh 2개)를 만든다. */
export function buildActorV91(THREE, rig) {
  const group = new THREE.Group();
  group.name = 'ual_standard';
  const jointSet = new Set(rig.jointIdx);
  const objs = rig.nodes.map((n, i) => {
    const o = jointSet.has(i) ? new THREE.Bone() : new THREE.Object3D();
    o.name = n.name;
    o.position.set(n.t[0], n.t[1], n.t[2]);
    o.quaternion.set(n.r[0], n.r[1], n.r[2], n.r[3]);
    o.scale.set(n.s[0], n.s[1], n.s[2]);
    return o;
  });
  rig.nodes.forEach((n, i) => { for (const c of n.children) objs[i].add(objs[c]); });
  for (const r of rig.rootIdx) group.add(objs[r]);
  const bones = rig.jointIdx.map((ni) => objs[ni]);
  const boneInverses = [];
  for (let k = 0; k < rig.jointIdx.length; k++) boneInverses.push(new THREE.Matrix4().fromArray(rig.ibm, k * 16));
  const skeleton = new THREE.Skeleton(bones, boneInverses);
  const meshNodeIdx = rig.nodes.findIndex((n) => n.name === 'Mannequin');
  const meshes = [];
  for (const pr of rig.primitives) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pr.pos), 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(pr.jnt), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(pr.wgt), 4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(pr.idx), 1));
    g.computeBoundingSphere();
    const m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ name: 'src_' + pr.material }));
    m.name = pr.material;
    objs[meshNodeIdx].add(m);
    meshes.push(m);
  }
  group.updateMatrixWorld(true);
  for (const m of meshes) m.bind(skeleton, m.matrixWorld.clone());
  return { root: group, meshes, skeleton, dispose() {} };
}

/** 하네스 + 실제 createUALHeroV49 (autoEquip off) + v83/novice 블록 등록. */
export function createHeroV91(THREE, rig, opts) {
  const kit = makeKitV91(THREE);
  const lib = { cloneActor: () => buildActorV91(THREE, rig) };
  const hero = createUALHeroV49(THREE, lib, [], kit, Object.assign({ cls: 'warrior', autoEquip: false }, opts || {}));
  const G = createGeomKit(THREE);
  registerGearVarietyV83({ THREE, G, kit, registry: kit.__gearRegistry });
  registerNoviceOutfitV89({ THREE, G, kit, registry: kit.__gearRegistry });
  return { hero, kit, registry: kit.__gearRegistry, G };
}

export { MODULE_ID, MODULE_VERSION };
