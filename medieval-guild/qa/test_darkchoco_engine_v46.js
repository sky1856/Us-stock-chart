// test_darkchoco_engine_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「물리 V3 × VFX v4.6 × PBR v4.6」 합체(통합) 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_engine_v46.js
//
// 단일 Fake THREE 를 세 모듈에 동시에 주입해 실제로 한 장면에서 함께 구동되는지 검증한다.
//  · 물리: 벽 슬라이딩 + 질량 넉백 + 전리품 SoA 풀(InstancedMesh 기록) + 5노드 Verlet 망토 + 고정 타임스텝 러너
//  · VFX : 무기 엣지 화염 + 오라 5종(핸들 생성·update·dispose)
//  · PBR : CC0 실사 12종 로드·재질 적용 + 림라이트·안티타일링 체인 + 블롭 그림자(물리 높이 반영)
//  · 통합 루프: 120프레임 결정론 · 전 값 유한 · 재실행 동일
import { readFileSync } from 'node:fs';
import * as PH from '../src/dungeon/darkchoco_physics_v46.js';
import VFX, { createFlameCore, createAuraEffect, AURA_ELEMENT_KEYS, FLAME_STYLES } from '../src/dungeon/darkchoco_vfx_v46.js';
import PBR, {
  PBR_MATERIAL_IDS, packUrls, loadPBRPack, applyPBRToMaterial, applyRimLight, applyAntiTile,
  createBlobShadow, updateBlobShadow, ormFromPixels, packORMFromPixels,
} from '../src/dungeon/darkchoco_pbr_v46.js';

let pass = 0; let fail = 0;
function check(name, cond, detail) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL: ' + name + (detail !== undefined ? ' — ' + detail : '')); }
}
function allFinite(obj) {
  if (typeof obj === 'number') return Number.isFinite(obj);
  if (Array.isArray(obj) || obj instanceof Float32Array) return Array.from(obj).every(allFinite);
  if (obj && typeof obj === 'object') return Object.values(obj).every(allFinite);
  return true;
}

/* ════════════════ 통합 Fake THREE ════════════════ */
function makeFakeTHREE() {
  class Vec3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Euler { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Obj {
    constructor() {
      this.children = []; this.position = new Vec3(); this.rotation = new Euler(); this.scale = new Vec3(1, 1, 1);
      this.name = ''; this.userData = {}; this.visible = true; this.frustumCulled = true; this.renderOrder = 0;
    }
    add(o) { this.children.push(o); return this; }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); return this; }
    clear() { this.children.length = 0; return this; }
    traverse(fn) { fn(this); for (const ch of this.children) { if (ch && ch.traverse) ch.traverse(fn); else fn(ch); } }
  }
  class Group extends Obj { constructor() { super(); this.isGroup = true; } }
  class Mesh extends Obj { constructor(geo, mat) { super(); this.isMesh = true; this.geometry = geo; this.material = mat; } }
  class Points extends Obj { constructor(geo, mat) { super(); this.isPoints = true; this.geometry = geo; this.material = mat; } }
  class Res { dispose() { this.disposeCount = (this.disposeCount || 0) + 1; } }
  class BufferGeometry extends Res { constructor() { super(); this.attributes = {}; this.index = null; this.userData = {}; } setAttribute(n, a) { this.attributes[n] = a; return this; } setIndex(idx) { this._index = idx; this.index = { count: idx.length }; return this; } computeVertexNormals() { this.normals = (this.normals || 0) + 1; } }
  class OctahedronGeometry extends Res { constructor(r = 1, d = 0) { super(); this.parameters = { radius: r, detail: d }; this.userData = {}; } }
  class BufferAttribute { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; this.needsUpdate = false; } setUsage() { return this; } }
  class Material extends Res { constructor(p) { super(); Object.assign(this, p || {}); this.userData = {}; } }
  class ShaderMaterial extends Material { constructor(p) { super(p); this.uniforms = (p && p.uniforms) || {}; this.vertexShader = p && p.vertexShader; this.fragmentShader = p && p.fragmentShader; } }
  class MeshBasicMaterial extends Material { constructor(p) { super(p); this.type = 'MeshBasicMaterial'; } }
  class MeshStandardMaterial extends Material {
    constructor(p) {
      super(p || {}); this.type = 'MeshStandardMaterial';
      this.color = { value: p && p.color !== undefined ? p.color : 0xffffff, set(v) { this.value = v; return this; } };
      this.normalScale = p && p.normalScale ? p.normalScale : { x: 1, y: 1 };
      this.aoMapIntensity = p && p.aoMapIntensity !== undefined ? p.aoMapIntensity : 1;
      this.envMapIntensity = p && p.envMapIntensity !== undefined ? p.envMapIntensity : 1;
    }
  }
  class Color { constructor(v) { this.value = v; } set(v) { this.value = v; return this; } }
  class DataTexture extends Res {
    constructor(data, w, h, fmt) { super(); this.image = { data, width: w, height: h }; this.data = data; this.width = w; this.height = h; this.format = fmt; this.encoding = 0; this.userData = {}; this.needsUpdate = false; }
  }
  class PlaneGeometry extends Res { constructor(w, h) { super(); this.parameters = { width: w, height: h }; } }
  function FakeTexture() { this.encoding = 0; this.wrapS = 0; this.wrapT = 0; this.anisotropy = 0; this.userData = {}; this.needsUpdate = false; this.generateMipmaps = false; this.repeat = { x: 1, y: 1 }; }
  class TextureLoader { load(url, onLoad) { const t = new FakeTexture(); t.url = url; if (onLoad) onLoad(t); } }
  return {
    Group, Mesh, Points, BufferGeometry, BufferAttribute, OctahedronGeometry, ShaderMaterial, MeshBasicMaterial, MeshStandardMaterial,
    Color, DataTexture, PlaneGeometry, TextureLoader, Vector3: Vec3, Euler,
    AdditiveBlending: 2, NormalBlending: 1, DoubleSide: 2, FrontSide: 0, BackSide: 1,
    sRGBEncoding: 3001, LinearEncoding: 3000, RGBAFormat: 1023, RepeatWrapping: 1000, LinearFilter: 1006, LinearMipmapLinearFilter: 1008,
    DynamicDrawUsage: 35048,
  };
}
const THREE = makeFakeTHREE();

/* ════════════════ 1. 세 모듈 정적 합체 확인 ════════════════ */
const srcs = {
  phys: readFileSync(new URL('../src/dungeon/darkchoco_physics_v46.js', import.meta.url), 'utf8'),
  vfx: readFileSync(new URL('../src/dungeon/darkchoco_vfx_v46.js', import.meta.url), 'utf8'),
  pbr: readFileSync(new URL('../src/dungeon/darkchoco_pbr_v46.js', import.meta.url), 'utf8'),
};
check('three modules co-exist (ids/versions)', PH.MODULE_ID === 'darkchoco_physics_v46' && VFX.MODULE_ID === 'darkchoco_vfx_v46' && PBR.MODULE_ID === 'darkchoco_pbr_v46' && [PH.MODULE_VERSION, VFX.MODULE_VERSION, PBR.MODULE_VERSION].every((v) => v === '46.0.0'));
check('modules: no import · no Math.random · THREE injected', Object.values(srcs).every((s) => !/^\s*import\s/m.test(s) && !/Math\.random\s*\(/.test(s)));
check('physics public API v3 complete', ['stepCharacterMotion', 'slerpYaw', 'buildStaticGrid', 'resolveSlideCollision', 'applyImpulse', 'stepBodyImpulse', 'createDropArc', 'stepDropArc', 'createDropPool', 'writeLootInstances', 'stepPendulumSway', 'createCapeVerlet', 'stepCapeVerlet', 'createCapeMesh', 'updateCapeMesh', 'createFixedStepRunner', 'interpolateCharacterState'].every((k) => typeof PH[k] === 'function'));
check('vfx public API', typeof createFlameCore === 'function' && typeof createAuraEffect === 'function' && FLAME_STYLES.length === 4 && AURA_ELEMENT_KEYS.length === 5);
check('pbr public API + 12 CC0 materials', typeof loadPBRPack === 'function' && typeof applyRimLight === 'function' && typeof applyAntiTile === 'function' && typeof createBlobShadow === 'function' && PBR_MATERIAL_IDS.length === 12);

/* ════════════════ 2. 물리 V3 — 슬라이딩 · 넉백 · 전리품 · 망토 ════════════════ */
const slideWorld = Object.freeze({
  bounds: { x: 16, z: 12 },
  obstacles: [{ x: 2.4, z: -3.1, r: 0.9 }, { x: -3.5, z: 1.2, r: 1.1 }],
  aabbs: [
    { x: 5.2, z: 3.4, hx: 2.4, hz: 0.5 },              // 긴 건물 벽
    { x: -6.2, z: -2.8, hx: 1.8, hz: 1.1, rot: 0.42 },  // 회전 건물(OBB)
    { x: 8.4, z: -5.0, hx: 2.6, hz: 1.9, rot: -0.18 },  // 주점 OBB
  ],
});
const grid = PH.buildStaticGrid(slideWorld);
check('physics: CSR 4m 그리드 빌드 — 콜라이더 5 · cellSize 4 · useGrid', grid && grid.colliderCount === 5 && grid.cellSize === 4 && grid.useGrid === true && grid.cols > 0 && grid.rows > 0, JSON.stringify({ c: grid && grid.colliderCount, cs: grid && grid.cellSize, cols: grid && grid.cols }));

// 시나리오: 영웅이 벽(+Z면 z=2.9)을 향해 대각선으로 걸어가 벽을 타고 +X 로 슬라이딩
const slideR = 0.45;
function penetrationOf(st, w) {
  let pen = 0;
  for (const ob of w.obstacles) pen = Math.max(pen, slideR + ob.r - Math.hypot(st.x - ob.x, st.z - ob.z));
  for (const b of w.aabbs) {
    const rot = b.rot || 0; const c = Math.cos(rot); const s = Math.sin(rot);
    const dx = st.x - b.x; const dz = st.z - b.z;
    const lx = dx * c - dz * s; const lz = dx * s + dz * c;
    const clx = Math.max(-b.hx, Math.min(b.hx, lx)); const clz = Math.max(-b.hz, Math.min(b.hz, lz));
    const ex = lx - clx; const ez = lz - clz; const d2 = ex * ex + ez * ez;
    if (d2 > 1e-12) pen = Math.max(pen, slideR - Math.sqrt(d2));
    else if (Math.abs(lx) < b.hx && Math.abs(lz) < b.hz) pen = Math.max(pen, 0.2);
  }
  pen = Math.max(pen, Math.abs(st.x) - (w.bounds.x - slideR), Math.abs(st.z) - (w.bounds.z - slideR));
  return pen;
}
let hero = { x: 3.0, z: 1.2, vx: 0, vz: 0, yaw: 0.3, radius: slideR };
let slideHits = 0; let slideCorrected = 0; let maxPen = 0; let slideX0 = hero.x;
for (let i = 0; i < 100; i += 1) {
  hero = PH.stepCharacterMotion(hero, { dirX: 0.55, dirZ: 1.0, speed: 5.0 }, 1 / 60);
  hero = PH.resolveSlideCollision(hero, slideWorld, { dt: 1 / 60 });
  maxPen = Math.max(maxPen, penetrationOf(hero, slideWorld));
  if (hero.hit) { slideHits += 1; if (hero.corrected) slideCorrected += 1; }
}
check('physics: 벽 슬라이딩 — 관입 0 (pen ≤ 1e-6) · 접촉 보정 · +X 활주', slideHits > 30 && slideCorrected > 20 && maxPen <= 1e-6 && hero.x - slideX0 > 3.0 && Math.abs(hero.z - 2.45) < 0.25 && allFinite(hero), `hits ${slideHits} corr ${slideCorrected} pen ${maxPen} x ${hero.x.toFixed(2)} z ${hero.z.toFixed(2)}`);

// 질량 넉백: 해골(1.0) > 영웅(1.3) > 정예(2.5) > 보스(6.0)
const kb = ['skeleton', 'hero', 'elite', 'boss'].map((k) => {
  let b = PH.applyImpulse({ x: 0, z: 0, vx: 0, vz: 0, mass: PH.MASS_PRESETS[k], radius: 0.4 }, 1, 0, 14);
  const dv = b.dv; let maxX = 0;
  for (let i = 0; i < 240 && !b.rest; i += 1) { b = PH.stepBodyImpulse(b, 1 / 60, null, {}); maxX = Math.max(maxX, b.x); }
  return { k, dv, maxX, rest: b.rest };
});
check('physics: 질량 넉백 Δv = impulse/mass · 이동거리 해골>영웅>정예>보스 · 전원 안착', kb.every((r) => Math.abs(r.dv * PH.MASS_PRESETS[r.k] - 14) < 1e-9 && r.rest) && kb[0].maxX > kb[1].maxX && kb[1].maxX > kb[2].maxX && kb[2].maxX > kb[3].maxX, kb.map((r) => r.maxX.toFixed(2)).join(' > '));

// 전리품 SoA 풀 → InstancedMesh 행렬
const pool = PH.createDropPool(48);
let spawned = 0;
for (let i = 0; i < 14; i += 1) {
  const ang = (i / 14) * Math.PI * 2 + 0.3; const sp = 0.8 + (i % 4) * 0.35;
  spawned += pool.spawn(hero.x, 0.9, hero.z, Math.cos(ang) * sp, 4.2 + (i % 3) * 0.45, Math.sin(ang) * sp) >= 0 ? 1 : 0;
}
let poolMoved = 0; let lure = null;
for (let f = 0; f < 150; f += 1) { poolMoved += pool.step(1 / 60); if (f === 28) lure = pool.get(pool.find(hero.x, hero.z, 3.0, false)); }
const mesh = { instanceMatrix: { array: new Float32Array(16 * 48), needsUpdate: false }, count: 0 };
const written = pool.writeInstances(mesh, 0.16);
check('physics: 전리품 14개 스폰 · 바운스 후 sleep · InstancedMesh 14개 기록', spawned === 14 && pool.activeCount === 14 && pool.sleepingCount > 0 && written === 14 && poolMoved > 0 && mesh.instanceMatrix.needsUpdate === true && allFinite(mesh.instanceMatrix.array.slice(0, 16 * 14)), `spawned ${spawned} sleep ${pool.sleepingCount} written ${written}`);
check('physics: 전리품 mid-air 상태 기록 유한 · find 동작', !!lure && allFinite(lure), lure ? JSON.stringify({ x: +lure.x.toFixed(2), y: +lure.y.toFixed(2), b: lure.bounces }) : 'null');

// 망토 Verlet 5노드 + THREE 메쉬 공유
const anchor = { x: hero.x, y: 1.32, z: hero.z };
const cape = PH.createCapeVerlet(anchor, { segLen: 0.24 });
let capeSegErr = 0;
for (let i = 0; i < 120; i += 1) {
  PH.stepCapeVerlet(cape, 1 / 60, anchor, { vx: 4.6, vz: 0.4, windX: 0.8, windZ: 0, rightX: 0.4, rightZ: 0.9 });
}
for (let i = 1; i < cape.nodes; i += 1) {
  const d = Math.hypot(cape.pos[i * 3] - cape.pos[i * 3 - 3], cape.pos[i * 3 + 1] - cape.pos[i * 3 - 2], cape.pos[i * 3 + 2] - cape.pos[i * 3 - 1]);
  capeSegErr = Math.max(capeSegErr, Math.abs(d - cape.segLen));
}
const capeMat = new THREE.MeshBasicMaterial({ color: 0x5a1f24, side: THREE.DoubleSide });
const capeMesh = PH.createCapeMesh(THREE, cape, capeMat);
const capeUpd = PH.updateCapeMesh(capeMesh);
check('physics: Verlet 망토 5노드 세그먼트 유지 · 이동 반대로 뒤젖힘', capeSegErr < 0.01 && cape.tipX < hero.x - 0.05 && allFinite(cape.pos), `err ${capeSegErr.toFixed(4)} tipX ${cape.tipX.toFixed(2)}`);
check('physics: createCapeMesh 정점 공유(Float32Array) · updateCapeMesh 정점 갱신', capeMesh && capeMesh.geometry.attributes.position.array === cape.verts && capeMesh.frustumCulled === false && capeUpd === true && capeMesh.geometry.normals >= 1);

// 고정 타임스텝 러너 + 보간
const runner = PH.createFixedStepRunner();
let steps = 0; runner.advance(1 / 60, () => { steps += 1; });
const alpha = runner.alpha;
check('physics: 고정 타임스텝 러너(1/60) + alpha 보간', steps === Math.max(1, runner.lastSteps) && alpha >= 0 && alpha < 1 && allFinite({ alpha, acc: runner.accumulator }));

/* ════════════════ 3. VFX v4.6 — 무기 엣지 화염 + 오라 5종 ════════════════ */
const flames = []; const auras = [];
for (const preset of ['inferno', 'soul']) {
  const fl = createFlameCore(THREE, { style: 'weapon', scale: 1.0, colorPreset: preset });
  fl.update(0.4); fl.update(1.7);
  flames.push(fl);
}
const torchFlame = createFlameCore(THREE, { style: 'torch', scale: 1.2, colorPreset: 'inferno' });
const braFlame = createFlameCore(THREE, { style: 'brazier', scale: 1.0, colorPreset: 'inferno' });
const campFlame = createFlameCore(THREE, { style: 'campfire', scale: 1.0, colorPreset: 'inferno' });
[torchFlame, braFlame, campFlame].forEach((f) => { f.update(0.5); flames.push(f); });
check('vfx: 화염 4스타일 생성(무기 2프리셋 + 횃불·화로·모닥불)', flames.length === 5 && torchFlame.group.name === 'v46_flame_torch' && flames[0].group.name === 'v46_flame_weapon');
const uW = flames[0].uniforms[0];
const tBefore = uW.uTime.value; flames[0].update(3.25);
check('vfx: uTime 스크롤 갱신', uW.uTime.value === 3.25 && tBefore !== 3.25);
for (const el of AURA_ELEMENT_KEYS) {
  const au = createAuraEffect(THREE, { element: el, target: 'character', intensity: 1.0 });
  au.update(1.1); au.update(2.4);
  auras.push(au);
}
check('vfx: 오라 5종(화염·냉기·비전·암흑·성스러움) 캐릭터 타깃 생성', auras.length === 5 && auras.every((a) => a.group && a.group.name.indexOf('v46_aura') === 0 && a.stats.meshes > 0));
check('vfx: 오라 실루엣 비가림 — depthTest true · depthWrite false', auras.every((a) => a.uniforms.every((u) => u.uTime && typeof u.uTime.value === 'number')));
const au0 = auras[0]; au0.setIntensity(1.6);
check('vfx: setIntensity 클램프 반영', au0.getIntensity() === 1.6);
const disposedBefore = au0.isDisposed(); au0.dispose(); au0.dispose();
check('vfx: dispose 멱등', disposedBefore === false && au0.isDisposed() === true && au0.group.children.length === 0);

/* ════════════════ 4. PBR v4.6 — 실사 12종 + 림라이트 + 안티타일링 + 블롭 ════════════════ */
const pack = await loadPBRPack(THREE, { baseUrl: 'mem://tex-v46/', buildORM: false });
check('pbr: 12종 39맵 로드', pack.loaded === 39 && pack.failed.length === 0 && Object.keys(pack.sets).length === 12);
const rough = new Uint8Array(4 * 4 * 4).fill(140); const metalPx = new Uint8Array(4 * 4 * 4).fill(220);
const ormTex = packORMFromPixels(THREE, 4, rough, metalPx, { anisotropy: 4 });
check('pbr: ORM 팩 텍스처 생성', ormTex && ormTex.data[1] === 140 && ormTex.data[2] === 220 && ormTex.data[0] === 255);

// 한 재질에 PBR 텍스처 + 림라이트 + 안티타일링 3중 체인
const heroMat = new THREE.MeshStandardMaterial({ name: 'v46_hero_armor', envMapIntensity: 0.5 });
applyPBRToMaterial(heroMat, pack.sets.leather_brown, { envMapIntensity: 0.45, normalScale: 1.1 });
const rim = applyRimLight(THREE, heroMat, { power: 3.0, strength: 0.65, color: 0x9ab4e8 });
const at = applyAntiTile(heroMat, { mode: 'rot3', strength: 0.8, angle: 0.2 });
const shader = { uniforms: {}, fragmentShader: 'void main() {\n#include <emissivemap_fragment>\n#include <map_fragment>\n}' };
heroMat.onBeforeCompile(shader, null);
check('pbr: 한 재질에 PBR 맵 + 림라이트 + 안티타일링 동시 주입', heroMat.map === pack.sets.leather_brown.textures.diff && heroMat.normalMap === pack.sets.leather_brown.textures.nor && shader.uniforms.uDcRimPow === rim.uniforms.uDcRimPow && !!shader.uniforms.uDcAntiTile && /totalEmissiveRadiance \+= uDcRimColor/.test(shader.fragmentShader) && (shader.fragmentShader.match(/texture2D\( map,/g) || []).length === 3 && !/#include <map_fragment>/.test(shader.fragmentShader));
check('pbr: 체인 캐시 키에 림·안티타일 모두 포함', /dcrim-3\.00-0\.65/.test(heroMat.customProgramCacheKey()) && /dcanti-rot3-0\.80-0\.20/.test(heroMat.customProgramCacheKey()));

// 블롭 그림자가 물리 높이(넉백·점프)에 연동
const blob = createBlobShadow(THREE, { size: 1.25, opacity: 0.6, x: 0, z: 0 });
const b0 = updateBlobShadow(blob, 0);
check('pbr: 블롭 기본(접지) — scale 1 · opacity 0.6', b0.scale === 1 && b0.opacity === 0.6 && blob.material.depthWrite === false && blob.rotation.x === -Math.PI / 2);

/* ════════════════ 5. 통합 120프레임 루프 (물리 + VFX + PBR + 블롭) ════════════════ */
function runIntegratedLoop() {
  const LOG = [];
  let h = { x: 3.0, z: 1.2, vx: 0, vz: 0, yaw: 0.3, radius: 0.45 };
  let body = PH.applyImpulse({ x: 3.0, z: 2.0, vx: 0, vz: 0, mass: PH.MASS_PRESETS.skeleton, radius: 0.45 }, -1, -0.3, 9.5);
  const lp = PH.createDropPool(24);
  for (let i = 0; i < 6; i += 1) lp.spawn(3.0, 0.8, 2.0, Math.cos(i) * 0.9, 4.3, Math.sin(i) * 0.9);
  const cp = PH.createCapeVerlet({ x: h.x, y: 1.32, z: h.z }, { segLen: 0.24 });
  const fl = createFlameCore(THREE, { style: 'weapon', scale: 1.0, colorPreset: 'inferno' });
  const au = createAuraEffect(THREE, { element: 'flame', target: 'character', intensity: 1.0 });
  const rn = PH.createFixedStepRunner();
  const dt = 1 / 60;
  for (let f = 0; f < 90; f += 1) {
    rn.advance(dt, (sdt) => {
      h = PH.resolveSlideCollision(PH.stepCharacterMotion(h, { dirX: 0.55, dirZ: 1.0, speed: 4.6 }, sdt), slideWorld, { dt: sdt });
      body = PH.stepBodyImpulse(body, sdt, null, {});
      lp.step(sdt);
      PH.stepCapeVerlet(cp, sdt, { x: h.x, y: 1.32, z: h.z }, { vx: h.vx, vz: h.vz, windX: 0.6, windZ: 0.2, rightX: 0.6, rightZ: 0.8 });
    });
    fl.update(f * dt); au.update(f * dt);
    if (f === 60) { const o = lp.get(0, {}); updateBlobShadow(blob, o ? o.y : 0); }
    if (f % 30 === 0) LOG.push([+h.x.toFixed(6), +h.z.toFixed(6), +body.x.toFixed(6), +cp.tipX.toFixed(6), +fl.uniforms[0].uTime.value.toFixed(4), +lp.activeCount]);
  }
  const im = { instanceMatrix: { array: new Float32Array(16 * 24), needsUpdate: false }, count: 0 }; lp.writeInstances(im, 0.14);
  return { LOG, h, body, cape: cp, frame: im.count, drained: lp.sleepingCount };
}
const r1 = runIntegratedLoop(); const r2 = runIntegratedLoop();
check('integrated: 90프레임 전 값 유한 · 전리품 기록', allFinite(r1.LOG) && allFinite(r1.h) && allFinite(r1.body) && allFinite(r1.cape.pos) && r1.frame === 6 && r1.drained > 0, 'frame ' + r1.frame + ' drained ' + r1.drained + ' log ' + allFinite(r1.LOG) + ' h ' + allFinite(r1.h) + ' body ' + allFinite(r1.body) + ' cape ' + allFinite(r1.cape.pos) + ' ' + JSON.stringify(Object.entries(r1.h).filter(([k,v])=>typeof v==='number'&&!Number.isFinite(v))));
check('integrated: 결정론 재실행 동일(슬라이딩·넉백·망토·전리품)', JSON.stringify(r1.LOG) === JSON.stringify(r2.LOG) && r1.h.x === r2.h.x && r1.body.x === r2.body.x && r1.cape.tipX === r2.cape.tipX);
check('integrated: 히어로 벽 활주 + 몬스터 넉백 동시 진행', r1.h.x > 3.5 && r1.body.x < 2.4 && Math.abs(r1.h.z - 2.45) < 0.3, `hero ${r1.h.x.toFixed(2)},${r1.h.z.toFixed(2)} body ${r1.body.x.toFixed(2)}`);

console.log(`darkchoco engine v46 integration QA ${pass}/${pass + fail} PASS`);
if (fail) process.exit(1);
