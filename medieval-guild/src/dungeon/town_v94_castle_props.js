// town_v94_castle_props.js — 《다크 솔트》 ?v=94 성곽 3종 · 소품 6종 GLB 실전 배치 로더 (브라우저 · THREE + GLTFLoader)
// ─────────────────────────────────────────────────────────────────────────
//  · attachTownV94({ group, placeholders, windowSprites }) → 컨트롤러 { root, ready, getStatus, dispose }
//  · 부팅을 막지 않는 **지연 로딩**: 마을 생성 직후 setTimeout 으로 시작, 9종 GLB(≈6MB)를 병렬 로드.
//  · **우아한 폴백**: 자산별 로드가 실패하면 그 자산의 절차 플레이스홀더를 그대로 둔다(숨기지 않음).
//      성공한 자산의 플레이스홀더만 숨긴다 — 하나가 실패해도 나머지는 그대로 반영되고 예외를 밖으로 던지지 않는다.
//  · 커튼월·망루·소품은 InstancedMesh(재질 1 + 지오메트리 1 = 드로우콜 1) 로 묶는다.
//  · 지면 접지: GLB floorOffsetY 만큼 올리고 centerXZ 로 수평 중심을 맞춘 뒤(커튼월은 Z 스케일 0.50 베이크)
//      인스턴스 배치. tint 는 mat.color 로 알베도에 곱한다.
//  · 배치 기준표·계측은 town_v94_castle_layout.js (THREE 없는 순수 데이터 · Node QA 공용).
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ARCH_V94, PROPS_V94, PROP_PLACEMENTS_V94, buildCastleLayoutV94 } from './town_v94_castle_layout.js';
import { ownedCanvasTexture, radialGlowCanvas } from './town_core_v4.js';

export const MODULE_ID = 'town_v94_castle_props';
export const MODULE_VERSION = '94.1.0';

const ARCH_BASE = new URL('../../assets/models/arch/', import.meta.url).href;
const PROP_BASE = new URL('../../assets/models/props/', import.meta.url).href;

const DEFS_V94 = (function () {
  const out = [];
  for (const k of ['curtainWall', 'roundTower', 'gatehouse']) out.push({ key: k, base: ARCH_BASE, def: ARCH_V94[k], kind: 'arch' });
  for (const k of ['anvil', 'weaponRack', 'woodenCart', 'campfirePot', 'lampPost', 'signpost']) out.push({ key: k, base: PROP_BASE, def: PROPS_V94[k], kind: 'prop' });
  return out;
})();

function loadGLB(loader, url) {
  return new Promise(function (res, rej) {
    loader.load(url, res, undefined, function (err) { rej(err || new Error('GLB load failed: ' + url)); });
  });
}

function findFirstMesh(gltf) {
  let mesh = null;
  try { gltf.scene.traverse(function (o) { if (!mesh && o && o.isMesh) mesh = o; }); } catch (e) { /* noop */ }
  return mesh;
}

/** GLB 메시에서 지오메트리·재질을 꺼내 접지(floorOffsetY)·중심(centerXZ)·tint·rough/metal 을 적용한다. */
function prepareAsset(gltf, def, isWall) {
  const mesh = findFirstMesh(gltf);
  if (!mesh) throw new Error('no mesh in ' + def.id);
  const geo = mesh.geometry;
  if (!geo || !geo.attributes || !geo.attributes.position) throw new Error('no geometry in ' + def.id);
  const cx = def.centerXZ[0], cz = def.centerXZ[1];
  if (isWall && def.zScale && def.zScale !== 1) {
    geo.scale(1, 1, def.zScale); // 커튼월 Z 두께 0.48~0.52 (0.50) — 정규화 메시에 베이크
    geo.translate(-cx, def.floorOffsetY, -cz * def.zScale);
  } else {
    geo.translate(-cx, def.floorOffsetY, -cz);
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (mat) {
    if (mat.color && mat.color.setScalar) mat.color.setScalar(def.tint);
    if (typeof mat.roughness === 'number') mat.roughness = def.roughness;
    if (typeof mat.metalness === 'number') mat.metalness = def.metalness;
    if ('envMapIntensity' in mat) mat.envMapIntensity = 0.55;
    if ('side' in mat) mat.side = THREE.FrontSide;
    mat.userData = mat.userData || {};
    mat.userData.ownMaterial = true;
    mat.userData.v94Tint = def.tint;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
      const t = mat[k];
      if (t && t.isTexture) {
        t.userData = t.userData || {};
        t.userData.ownTexture = true;
        try { if (k === 'map' && t.anisotropy !== undefined) t.anisotropy = 4; } catch (e) { /* noop */ }
      }
    }
  }
  const pos = geo.attributes.position;
  const tris = Math.round((geo.index ? geo.index.count : pos.count) / 3);
  return { geometry: geo, material: mat, tris: tris, verts: pos.count };
}

function makeInstanced(name, geo, mat, items) {
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  im.name = name;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    p.set(it.x || 0, it.y || 0, it.z || 0);
    q.setFromAxisAngle(yAxis, it.ry || 0);
    s.setScalar(it.scale || 1);
    m4.compose(p, q, s);
    im.setMatrixAt(i, m4);
  }
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = false;
  im.receiveShadow = false;
  if (typeof im.computeBoundingSphere === 'function') im.computeBoundingSphere();
  else if (typeof im.computeBoundingBox === 'function') im.computeBoundingBox();
  im.userData.v94Count = items.length;
  return im;
}

/**
 * ?v=94 성곽·소품 로더 부착. 동기 반환(부팅 비차단), ready 는 항상 resolve.
 * @param {{ group: THREE.Object3D, placeholders?: object, windowSprites?: Array }} opts
 */
export function attachTownV94(opts) {
  const o = opts || {};
  const group = o.group;
  const ph = o.placeholders || {};
  const windowSprites = Array.isArray(o.windowSprites) ? o.windowSprites : null;

  const root = new THREE.Group();
  root.name = 'TownV94_CastleProps';
  root.userData.assetId = 'town_v94_castle_props';
  if (group && group.add) group.add(root);

  const layout = buildCastleLayoutV94();
  const status = {
    module: MODULE_ID, version: MODULE_VERSION,
    state: 'pending', started: false, loadMs: 0,
    keys: DEFS_V94.map(function (d) { return d.key; }),
    loaded: [], failed: [], errors: {},
    tris: {}, instances: {},
    placeholdersHidden: [],
    fallback: false
  };
  let disposed = false;
  let resolveReady = null;
  const ready = new Promise(function (res) { resolveReady = res; });
  let settledCount = 0;

  function hidePlaceholder(key, tag) {
    const node = ph[key];
    if (!node) return;
    try { node.visible = false; } catch (e) { /* noop */ }
    if (status.placeholdersHidden.indexOf(tag) < 0) status.placeholdersHidden.push(tag);
  }

  function addLampGlow(placements) {
    let tex = null;
    try { tex = ownedCanvasTexture(radialGlowCanvas(128), true); } catch (e) { tex = null; }
    if (!tex) return;
    for (let i = 0; i < placements.length; i += 1) {
      const it = placements[i];
      const L = PROPS_V94.lampPost.lanternLocal, sc = PROPS_V94.lampPost.scale;
      const lx = L[0] * sc, ly = L[1] * sc, lz = L[2] * sc;
      const c = Math.cos(it.ry || 0), s = Math.sin(it.ry || 0);
      const wx = it.x + lx * c + lz * s, wz = it.z - lx * s + lz * c;
      const sm = new THREE.SpriteMaterial({ name: 'v94_lampGlow', map: tex, color: 0xffb866, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const sp = new THREE.Sprite(sm);
      sp.position.set(wx, ly, wz);
      sp.scale.set(1.25, 1.25, 1);
      sp.renderOrder = 8;
      sp.name = 'TownV94_LampGlow_' + i;
      root.add(sp);
      if (windowSprites) windowSprites.push({ spr: sp, baseScale: 1.25, ph: i * 1.37 + 0.4 });
    }
  }

  function markSettled(key, ok, err, payload) {
    settledCount += 1;
    if (disposed) return;
    if (ok) { status.loaded.push(key); if (payload) { status.tris[key] = payload.tris; status.instances[key] = payload.count; } }
    else { status.failed.push(key); status.errors[key] = String((err && err.message) || err || 'error').slice(0, 200); }
    if (settledCount >= DEFS_V94.length) {
      status.settledAt = Date.now();
      status.fallback = status.failed.length > 0;
      status.state = status.failed.length === 0 ? 'ready' : (status.loaded.length ? 'partial' : 'failed');
      try { console.info('[town-v94] castle/props ' + status.state + ' loaded=' + status.loaded.length + '/' + DEFS_V94.length + (status.failed.length ? ' failed=' + status.failed.join(',') : '') + ' hiddenPh=' + status.placeholdersHidden.join(',') + ' ms=' + status.loadMs); } catch (e) { /* noop */ }
      if (resolveReady) { resolveReady(getStatus()); resolveReady = null; }
    }
  }

  function getStatus() {
    return {
      module: status.module, version: status.version, state: status.state, started: status.started, fallback: status.fallback,
      loadMs: status.loadMs, loaded: status.loaded.slice(), failed: status.failed.slice(), errors: Object.assign({}, status.errors),
      tris: Object.assign({}, status.tris), instances: Object.assign({}, status.instances),
      placeholdersHidden: status.placeholdersHidden.slice(), keys: status.keys.slice()
    };
  }

  function install(key, prepared) {
    if (disposed) return;
    const geo = prepared.geometry, mat = prepared.material;
    if (key === 'curtainWall') {
      const items = layout.walls.map(function (w) { return { x: w.x, z: w.z, ry: w.ry, scale: w.scale }; });
      root.add(makeInstanced('TownV94_CurtainWall', geo, mat, items));
      hidePlaceholder('wall', 'wall');
      return { tris: prepared.tris, count: items.length };
    }
    if (key === 'roundTower') {
      const items = layout.towers.map(function (t) { return { x: t.x, z: t.z, ry: 0, scale: t.scale }; });
      root.add(makeInstanced('TownV94_RoundTower', geo, mat, items));
      hidePlaceholder('towers', 'towers');
      return { tris: prepared.tris, count: items.length };
    }
    if (key === 'gatehouse') {
      const g = layout.gatehouse;
      const items = [{ x: g.x, z: g.z, ry: g.ry, scale: g.scale }];
      root.add(makeInstanced('TownV94_Gatehouse', geo, mat, items));
      hidePlaceholder('gate', 'gate');
      hidePlaceholder('gateTowers', 'gateTowers');
      return { tris: prepared.tris, count: 1 };
    }
    // 소품 6종 — PROP_PLACEMENTS_V94 에서 이 소품의 배치점들
    const def = PROPS_V94[key];
    const own = PROP_PLACEMENTS_V94.filter(function (p) { return p.key === key; });
    const items = own.map(function (p) { return { x: p.x, z: p.z, ry: p.ry, scale: def.scale }; });
    root.add(makeInstanced('TownV94_Prop_' + def.id.replace('prop-', ''), geo, mat, items));
    if (key === 'anvil') hidePlaceholder('anvil', 'anvil');
    if (key === 'weaponRack') hidePlaceholder('racks', 'racks');
    if (key === 'lampPost') addLampGlow(items);
    return { tris: prepared.tris, count: items.length };
  }

  function startLoading() {
    if (disposed || status.started) return;
    status.started = true;
    status.startedAt = Date.now();
    let loader;
    try { loader = new GLTFLoader(); } catch (e) { loader = null; }
    if (!loader) {
      for (const d of DEFS_V94) markSettled(d.key, false, new Error('GLTFLoader unavailable'), null);
      return;
    }
    let remaining = DEFS_V94.length;
    const done = function () { remaining -= 1; if (remaining === 0) status.loadMs = Date.now() - status.startedAt; };
    DEFS_V94.forEach(function (d) {
      const url = d.base + d.def.file.split('/').pop();
      loadGLB(loader, url).then(function (gltf) {
        if (disposed) { done(); return; }
        const prepared = prepareAsset(gltf, d.def, d.key === 'curtainWall');
        const payload = install(d.key, prepared);
        done();
        markSettled(d.key, true, null, payload);
      }).catch(function (err) {
        done();
        markSettled(d.key, false, err, null);
      });
    });
  }

  // 지연 로딩 — 마을 첫 프레임·부팅을 막지 않도록 다음 틱 이후 시작한다.
  const defer = (typeof setTimeout === 'function') ? setTimeout : null;
  if (defer) defer(function () { try { startLoading(); } catch (e) { /* 절대 부팅을 막지 않는다 */ } }, 90);
  else { try { startLoading(); } catch (e) { /* noop */ } }

  return {
    root: root,
    ready: ready,
    getStatus: getStatus,
    layout: layout,
    dispose: function () {
      if (disposed) return;
      disposed = true;
      try { root.traverse(function (o2) {
        if (o2.isMesh || o2.isSprite) {
          if (o2.geometry && o2.geometry.dispose) { try { o2.geometry.dispose(); } catch (e) { /* noop */ } }
          const m = Array.isArray(o2.material) ? o2.material : [o2.material];
          for (const mm of m) {
            if (!mm) continue;
            for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
              const t = mm[k]; if (t && t.isTexture && t.userData && t.userData.ownTexture && t.dispose) { try { t.dispose(); } catch (e) { /* noop */ } }
            }
            if (mm.dispose) { try { mm.dispose(); } catch (e) { /* noop */ } }
          }
        }
      }); } catch (e) { /* noop */ }
      try { if (root.parent) root.parent.remove(root); } catch (e) { /* noop */ }
    }
  };
}

export default { MODULE_ID, MODULE_VERSION, attachTownV94 };
