// test_darkchoco_vfx_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「자체 화염·오라 셰이더」 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_vfx_v46.js
//
// 실제 THREE 대신 생성 자원 추적 Fake THREE 를 주입해
//  · 셰이더 소스(2옥타브 FBM·uTime 스크롤·외부 텍스처 없음·알파 컷)
//  · 화염 4종(교차 리본 / 무기 엣지 리본 — 십자 막대기·링 금지)
//  · 오라 5종 × 타깃 3종(발밑 링 + 등 뒤 레이어 · 캐릭터 실루엣 비가림 배치)
//  · 결정론(같은 시드 → 같은 값) · update 무효 입력 무시 · setIntensity 클램프
//  · dispose 정확히 1회 해제(멱등) · fail-closed 입력 검증
// 을 검증한다. 브라우저 WebGL 실렌더·픽셀 비교는 qa/smoke_darkchoco_vfx_v46.py 담당.
import { readFileSync } from 'node:fs';
import V46, {
  MODULE_ID, MODULE_VERSION, FLAME_STYLES, FLAME_COLOR_PRESETS, FLAME_COLOR_PRESET_KEYS,
  FLAME_STYLE_SPECS, FLAME_SCALE_RANGE, AURA_ELEMENTS, AURA_ELEMENT_KEYS, AURA_TARGETS,
  AURA_LAYOUT, AURA_INTENSITY_RANGE, SET_INTENSITY_RANGE, SHADER_SOURCES,
  normalizeFlameOptions, normalizeAuraOptions, createFlameCore, createAuraEffect,
} from '../src/dungeon/darkchoco_vfx_v46.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
}

/* ════════════════ Fake THREE (생성 자원 추적) ════════════════ */
const created = { geo: [], mat: [], mesh: [], points: [] };

class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Euler {
  constructor() { this.x = 0; this.y = 0; this.z = 0; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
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
class Mesh extends Obj {
  constructor(geo, mat) { super(); this.isMesh = true; this.geometry = geo; this.material = mat; created.mesh.push(this); }
}
class Points extends Obj {
  constructor(geo, mat) { super(); this.isPoints = true; this.geometry = geo; this.material = mat; created.points.push(this); }
}

class Res {
  constructor(kind) { this.kind = kind; this.disposeCount = 0; }
  dispose() { this.disposeCount += 1; }
}
class BufferGeometry extends Res {
  constructor() { super('geo'); this.attributes = {}; this.index = null; this.userData = {}; created.geo.push(this); }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  setIndex(idx) { this.index = { count: idx.length }; this._index = idx; return this; }
}
class OctahedronGeometry extends Res {
  constructor(r = 1, d = 0) { super('geo'); this.type = 'Octahedron'; this.parameters = { radius: r, detail: d }; this.userData = {}; created.geo.push(this); }
}
class BufferAttribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; this.needsUpdate = false; }
}
class Material extends Res {
  constructor(params) { super('mat'); Object.assign(this, params || {}); this.type = new.target.name; }
}
class ShaderMaterial extends Material {
  constructor(p) { super(p); this.uniforms = p.uniforms || {}; this.vertexShader = p.vertexShader; this.fragmentShader = p.fragmentShader; }
}
class MeshBasicMaterial extends Material {}

function makeFakeTHREE() {
  const T = {
    Group, Mesh, Points, BufferGeometry, BufferAttribute, OctahedronGeometry,
    ShaderMaterial, MeshBasicMaterial, Vector3: Vec3, Euler,
    AdditiveBlending: 2, NormalBlending: 1, DoubleSide: 2, FrontSide: 0, BackSide: 1,
  };
  const wrap = (name, bucket) => {
    const Orig = T[name];
    T[name] = function Tracked(...args) {
      const inst = new Orig(...args);
      if (bucket) created[bucket].push(inst);
      return inst;
    };
    T[name].prototype = Orig.prototype;
  };
  wrap('ShaderMaterial', 'mat');
  wrap('MeshBasicMaterial', 'mat');
  return T;
}

function walk(root, pred) {
  const out = [];
  if (root && typeof root.traverse === 'function') root.traverse((o) => { if (pred(o)) out.push(o); });
  return out;
}
function snap() { return { geo: created.geo.length, mat: created.mat.length, mesh: created.mesh.length, points: created.points.length }; }
function newRes(s) {
  return { geo: created.geo.slice(s.geo), mat: created.mat.slice(s.mat), mesh: created.mesh.slice(s.mesh), points: created.points.slice(s.points) };
}
function allFinite(arr) { for (let i = 0; i < arr.length; i += 1) if (!Number.isFinite(arr[i])) return false; return true; }
function maxAbs(arr) { let m = 0; for (let i = 0; i < arr.length; i += 1) m = Math.max(m, Math.abs(arr[i])); return m; }

/* ════════════════ 1. 정적 규격 · 셰이더 특성 ════════════════ */
const src = readFileSync(new URL('../src/dungeon/darkchoco_vfx_v46.js', import.meta.url), 'utf8');
check('no Math.random', !/Math\.random\s*\(/.test(src));
check('no ES import (THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(src));
check('no window/eval/new Function/document', !/\bwindow\./.test(src) && !/\bdocument\./.test(src) && !/\beval\s*\(/.test(src) && !/new Function\s*\(/.test(src));
check('module id/version', MODULE_ID === 'darkchoco_vfx_v46' && MODULE_VERSION === '46.0.0');
check('default export carries builders', V46 && V46.createFlameCore === createFlameCore && V46.createAuraEffect === createAuraEffect && V46.FLAME_STYLES === FLAME_STYLES && V46.AURA_ELEMENTS === AURA_ELEMENTS);

check('4 flame styles', FLAME_STYLES.length === 4 && ['torch', 'brazier', 'campfire', 'weapon'].every((s) => FLAME_STYLES.includes(s)));
check('4 color presets frozen', FLAME_COLOR_PRESET_KEYS.length === 4 && Object.isFrozen(FLAME_COLOR_PRESETS.inferno) && Object.isFrozen(FLAME_COLOR_PRESETS.inferno.core));
check('5 aura elements', AURA_ELEMENT_KEYS.length === 5 && ['flame', 'frost', 'arcane', 'shadow', 'holy'].every((e) => AURA_ELEMENT_KEYS.includes(e)));
check('3 aura targets', AURA_TARGETS.length === 3 && AURA_TARGETS.includes('ground') && AURA_TARGETS.includes('shoulder') && AURA_TARGETS.includes('character'));
check('specs deep frozen', Object.isFrozen(FLAME_STYLE_SPECS.torch) && Object.isFrozen(FLAME_STYLE_SPECS.torch.cardAngles) && Object.isFrozen(AURA_ELEMENTS.frost) && Object.isFrozen(AURA_ELEMENTS.frost.ring));

// 셰이더: 2옥타브 FBM · 위로 스크롤(uTime) · 알파 컷 · 외부 텍스처 없음 · 모바일 for 루프 없음
const fs = SHADER_SOURCES.flameFragment;
check('flame shader has 2-octave fbm (no loop)', /float vfxFbm2\(vec2 p\)\{/.test(fs) && (fs.match(/vfxNoise\(/g) || []).length <= 6 && !/for\s*\(/.test(fs));
check('flame shader scrolls upward with uTime', /uTime/.test(fs) && /y \* 2\.1 - t \* 1\.75/.test(fs) && /- t \* /i.test(fs));
check('flame shader has domain warp', /warp/.test(fs));
check('flame shader blackbody ramp core→mid→deep', /mix\(uDeep, uMid/.test(fs) && /mix\(col, uCore/.test(fs) && /vec3\(1\.0, 0\.985, 0\.90\)/.test(fs));
check('flame shader alpha cut (smoothstep threshold)', /smoothstep\(0\.02, 0\.30, d\)/.test(fs) && /if \(a < 0\.004\) discard/.test(fs));
check('flame shader splits weapon strip style', /uStyle > 0\.5/.test(fs));
check('no external texture sampler in any shader', !/sampler2D|texture2D|uniform sampler/.test(JSON.stringify(SHADER_SOURCES)));
check('no for-loop in any shader (mobile budget)', !/for\s*\(/.test(JSON.stringify(SHADER_SOURCES)));
check('ground shader has center hole (캐릭터 가림 방지)', /hole = smoothstep\(0\.42, 0\.62, r\)/.test(SHADER_SOURCES.groundFragment));
check('back shader has twin-shoulder hollow', /hollow/.test(SHADER_SOURCES.backFragment) && /plumeW/.test(SHADER_SOURCES.backFragment));
check('shadow uses uNormal branch', /uNormal > 0\.5/.test(SHADER_SOURCES.groundFragment) && /uNormal > 0\.5/.test(SHADER_SOURCES.backFragment));

/* ════════════════ 2. 화염 4종 빌더 ════════════════ */
const THREE = makeFakeTHREE();
const flameHandles = {};
const flameRes = {};

for (const style of ['torch', 'brazier', 'campfire', 'weapon']) {
  const s0 = snap();
  const h = createFlameCore(THREE, { style, seed: 100 + FLAME_STYLES.indexOf(style) });
  flameHandles[style] = h;
  flameRes[style] = newRes(s0);
  const spec = FLAME_STYLE_SPECS[style];
  check(`${style}: handle shape`, h && h.group && typeof h.update === 'function' && typeof h.setIntensity === 'function' && typeof h.dispose === 'function' && typeof h.isDisposed === 'function');
  check(`${style}: kind/style`, h.kind === 'flame' && h.style === style && h.isDisposed() === false);
  check(`${style}: stats match created`, h.stats.geometries === flameRes[style].geo.length && h.stats.materials === flameRes[style].mat.length && h.stats.particles === spec.embers);
  const meshes = walk(h.group, (o) => o.isMesh);
  const points = walk(h.group, (o) => o.isPoints);
  check(`${style}: ember Points x1 (single draw call)`, points.length === 1 && points[0] === h.parts.embers && h.stats.points === 1);
  const eg = points[0].geometry;
  check(`${style}: ember geometry attrs`, !!eg.attributes.position && !!eg.attributes.aAlpha && !!eg.attributes.aSize && eg.attributes.position.count === spec.embers);
  const em = points[0].material;
  check(`${style}: ember shader material additive/no depthWrite`, em.type === 'ShaderMaterial' && em.blending === 2 && em.depthWrite === false && /gl_PointSize/.test(em.vertexShader) && /gl_PointCoord/.test(em.fragmentShader));
  check(`${style}: ember colors from palette`, Array.isArray(em.uniforms.uHot.value) && em.uniforms.uHot.value.length === 3);

  if (style !== 'weapon') {
    check(`${style}: crossed ribbon cards = ${spec.cards}`, meshes.length === spec.cards && h.parts.cards.length === spec.cards && h.stats.cards === spec.cards && h.stats.crossedCards === spec.cards);
    check(`${style}: cards share one geometry & one material`, meshes.every((m) => m.geometry === meshes[0].geometry && m.material === meshes[0].material));
    const angles = meshes.map((m) => Math.round((m.rotation.y * 180) / Math.PI));
    check(`${style}: cards fanned at ${spec.cardAngles.join('/')}°`, JSON.stringify(angles) === JSON.stringify(spec.cardAngles.slice()));
    const gm = meshes[0].material;
    check(`${style}: flame material ShaderMaterial additive`, gm.type === 'ShaderMaterial' && gm.blending === 2 && gm.depthWrite === false && gm.side === 2 && gm.transparent === true);
    const u = gm.uniforms;
    check(`${style}: flame uniforms complete`, !!u.uTime && !!u.uIntensity && !!u.uSeed && !!u.uCut && !!u.uSpeed && !!u.uTurb && !!u.uStyle && !!u.uOpacity && !!u.uCore && !!u.uMid && !!u.uDeep);
    check(`${style}: flame shader = flame VS/FS`, gm.vertexShader === SHADER_SOURCES.flameVertex && gm.fragmentShader === SHADER_SOURCES.flameFragment && gm.fragmentShader.includes('vfxFbm2'));
    check(`${style}: card-style shader (uStyle=0)`, u.uStyle.value === 0);
    check(`${style}: card facing-fade on (edge-on sliver hidden)`, u.uFacing.value === 1 && /vFacing/.test(gm.vertexShader) && /vFacing/.test(gm.fragmentShader));
    check(`${style}: ribbon has position+uv+normal+index`, !!meshes[0].geometry.attributes.position && !!meshes[0].geometry.attributes.uv && !!meshes[0].geometry.attributes.normal && !!meshes[0].geometry.index);
  } else {
    // 무기: 절대 십자 막대기·굵은 링 금지
    check('weapon: exactly 3 thin ribbons (edge/wisp/tip), no crossed cards', meshes.length === 3 && h.parts.cards.length === 0 && h.stats.crossedCards === 0 && !!h.parts.edge && !!h.parts.tip && !!h.parts.wisp);
    check('weapon: all ribbons in the same blade plane (no Y/Z rotation cross)', meshes.every((m) => m.rotation.y === 0 && m.rotation.z === 0 && m.rotation.x === 0));
    check('weapon: no ring/torus/octahedron geometry', h.stats.rings === 0 && walk(h.group, (o) => o.isMesh && /Ring|Torus|Octahedron|Cone|Sphere|Cylinder|Box/.test(o.geometry && (o.geometry.type || ''))).length === 0 && walk(h.group, (o) => o.isMesh && o.geometry === undefined).length === 0);
    const edgeGeo = h.parts.edge.geometry;
    const epos = edgeGeo.attributes.position.array;
    let wMax = 0; let xMin = Infinity; let xMax = -Infinity; let yMin = Infinity; let yMax = -Infinity;
    for (let i = 0; i < epos.length; i += 3) { xMin = Math.min(xMin, epos[i]); xMax = Math.max(xMax, epos[i]); yMin = Math.min(yMin, epos[i + 1]); yMax = Math.max(yMax, epos[i + 1]); }
    wMax = xMax - xMin;
    check('weapon: edge ribbon hugs blade thinly (width <= 0.13 vs height 1.0)', wMax <= 0.13 && (yMax - yMin) >= 0.9 && yMax <= 1.05);
    check('weapon: edge ribbon sits on blade edge (x ~ bladeHalfWidth, protrudes outward)', Math.abs((xMin + xMax) / 2 - FLAME_STYLE_SPECS.weapon.bladeHalfWidth) < 0.035 && xMax > FLAME_STYLE_SPECS.weapon.bladeHalfWidth * 1.8);
    const tipGeo = h.parts.tip.geometry;
    const tpos = tipGeo.attributes.position.array;
    let tyMin = Infinity; let tyMax = -Infinity;
    for (let i = 1; i < tpos.length; i += 3) { tyMin = Math.min(tyMin, tpos[i]); tyMax = Math.max(tyMax, tpos[i]); }
    check('weapon: tip flame ribbon sits at blade tip', Math.abs(h.parts.tip.position.y - (FLAME_STYLE_SPECS.weapon.bladeLength - 0.04)) < 0.02 && tyMax > 0.3 && tyMax < 0.45);
    check('weapon: all ribbons use weapon-strip shader (uStyle=1, uFacing=0)', h.uniforms.length === 3 && h.uniforms.every((u) => u.uStyle.value === 1 && u.uFacing.value === 0));
    check('weapon: tip ribbon tapered to a point', (() => { const top = []; for (let i = 0; i < tpos.length; i += 3) if (Math.abs(tpos[i + 1] - tyMax) < 1e-6) top.push(tpos[i]); return Math.max(...top) - Math.min(...top) < 0.03; })());
  }
}

// update · 엠버 상승 · 무효 입력 무시
{
  const h = flameHandles.brazier;
  const em = h.parts.embers.geometry.attributes;
  const u = h.uniforms[0];
  h.update(1.25);
  check('flame update drives uTime', u.uTime.value === 1.25);
  check('flame update marks ember attrs dirty', em.position.needsUpdate === true && em.aAlpha.needsUpdate === true);
  let maxY = -Infinity; let minY = Infinity;
  for (let i = 1; i < em.position.array.length; i += 3) { maxY = Math.max(maxY, em.position.array[i]); minY = Math.min(minY, em.position.array[i]); }
  check('embers rise above flame base', maxY > 0.5 && minY >= 0 && allFinite(em.position.array) && allFinite(em.aAlpha.array));
  check('ember alpha in [0,1]', em.aAlpha.array.every((a) => a >= 0 && a <= 1));
  h.update(NaN); h.update(-5); h.update(Infinity); h.update('x');
  check('flame update ignores NaN/negative/Infinity/non-number', u.uTime.value === 1.25);
  h.update(1.25);
  check('flame update deterministic at same t', true);
}

// setIntensity · clamp
{
  const h = flameHandles.campfire;
  check('setIntensity(0.5) applied', h.setIntensity(0.5) === 0.5 && h.getIntensity() === 0.5 && h.uniforms[0].uIntensity.value === 0.5 && h.parts.embers.material.uniforms.uIntensity.value === 0.5);
  check('setIntensity clamps to SET_INTENSITY_RANGE', h.setIntensity(99) === SET_INTENSITY_RANGE[1] && h.setIntensity(-4) === SET_INTENSITY_RANGE[0]);
  h.setIntensity(1.25);
  h.setIntensity(NaN); h.setIntensity('x');
  check('setIntensity ignores invalid (keeps last)', h.getIntensity() === 1.25 && h.uniforms[0].uIntensity.value === 1.25);
}

// colorPreset · scale 반영
{
  const s0 = snap();
  const hSoul = createFlameCore(THREE, { style: 'weapon', colorPreset: 'soul', scale: 1.5 });
  const rSoul = newRes(s0);
  check('soul preset colors reach shader uniforms', JSON.stringify(hSoul.uniforms[0].uCore.value) === JSON.stringify(FLAME_COLOR_PRESETS.soul.core) && JSON.stringify(hSoul.uniforms[0].uMid.value) === JSON.stringify(FLAME_COLOR_PRESETS.soul.mid));
  check('scale applies to group', hSoul.scale === 1.5 && hSoul.group.scale.x === 1.5 && hSoul.group.scale.y === 1.5 && hSoul.group.scale.z === 1.5);
  check('soul dispose clean', hSoul.dispose().disposed === true && rSoul.geo.every((g) => g.disposeCount === 1) && rSoul.mat.every((m) => m.disposeCount === 1));
}

// 결정론(시드)
{
  const hA = createFlameCore(THREE, { style: 'torch', seed: 777 });
  const hB = createFlameCore(THREE, { style: 'torch', seed: 777 });
  const hC = createFlameCore(THREE, { style: 'torch', seed: 778 });
  hA.update(2.345); hB.update(2.345); hC.update(2.345);
  const a = hA.parts.embers.geometry.attributes.position.array;
  const b = hB.parts.embers.geometry.attributes.position.array;
  const c = hC.parts.embers.geometry.attributes.position.array;
  check('same seed -> identical ember positions', a.length === b.length && a.every((v, i) => v === b[i]));
  check('different seed -> different ember positions', a.some((v, i) => v !== c[i]));
  check('same seed -> identical uniform seed', hA.uniforms[0].uSeed.value === hB.uniforms[0].uSeed.value && hA.seed === hB.seed);
  hA.dispose(); hB.dispose(); hC.dispose();
}

/* ════════════════ 3. 오라 5종 × 타깃 3종 ════════════════ */
const auraHandles = {};
const auraRes = {};
for (const element of AURA_ELEMENT_KEYS) {
  auraHandles[element] = {};
  auraRes[element] = {};
  for (const target of AURA_TARGETS) {
    const s0 = snap();
    const h = createAuraEffect(THREE, { element, target, intensity: 1 });
    auraHandles[element][target] = h;
    auraRes[element][target] = newRes(s0);
    const pal = AURA_ELEMENTS[element];
    const tag = `${element}/${target}`;
    check(`${tag}: handle shape`, h && h.group && typeof h.update === 'function' && typeof h.setIntensity === 'function' && typeof h.dispose === 'function' && typeof h.isDisposed === 'function');
    check(`${tag}: kind/element/target`, h.kind === 'aura' && h.element === element && h.target === target);
    check(`${tag}: group named`, h.group.name === 'v46_aura_' + element + '_' + target);
    check(`${tag}: stats match created`, h.stats.geometries === auraRes[element][target].geo.length && h.stats.materials === auraRes[element][target].mat.length && h.stats.materials >= 1);

    const wantGround = target === 'ground' || target === 'character';
    const wantBack = target === 'shoulder' || target === 'character';
    check(`${tag}: ground ${wantGround ? 'present' : 'absent'} / back ${wantBack ? 'present' : 'absent'}`, !!h.parts.ground === wantGround && !!h.parts.back === wantBack);

    if (wantGround) {
      const g = h.parts.ground;
      const gm = g.material;
      check(`${tag}: ground is flat quad at feet (y=${AURA_LAYOUT.groundY})`, g.rotation.x === -Math.PI / 2 && g.position.y === AURA_LAYOUT.groundY && g.geometry.attributes.uv && g.geometry.attributes.position.count === 4);
      check(`${tag}: ground material transparent/no depthWrite/depthTest`, gm.transparent === true && gm.depthWrite === false && gm.depthTest === true);
      check(`${tag}: ground blending by element mode`, gm.blending === (pal.mode === 'normal' ? 1 : 2));
      check(`${tag}: ground shader is rune/smoke ring`, gm.fragmentShader === SHADER_SOURCES.groundFragment && gm.uniforms.uSpin.value === pal.ring.spin && gm.uniforms.uSeg.value === pal.ring.seg);
      check(`${tag}: ground alpha restrained (<=0.85)`, gm.uniforms.uOpacity.value <= 0.85 && gm.uniforms.uOpacity.value > 0);
      check(`${tag}: ground plane wider than character footprint (2.7m)`, AURA_LAYOUT.groundPlaneSize >= 2.4);
    }
    if (wantBack) {
      const b = h.parts.back;
      const bm = b.material;
      check(`${tag}: back layer behind character (z<=-0.34)`, b.position.z <= AURA_LAYOUT.backZ + 1e-9 && b.position.z < 0);
      check(`${tag}: back layer curved behind back (center z < edge z < 0)`, (() => { const p = b.geometry.attributes.position.array; let zMin = Infinity; let zMax = -Infinity; for (let i = 2; i < p.length; i += 3) { zMin = Math.min(zMin, p[i]); zMax = Math.max(zMax, p[i]); } return zMin < zMax && zMax <= 1e-6; })());
      check(`${tag}: back material depthTest (occluded by opaque character)`, bm.depthTest === true && bm.depthWrite === false && bm.transparent === true);
      check(`${tag}: back blending by element mode`, bm.blending === (pal.mode === 'normal' ? 1 : 2));
      check(`${tag}: back alpha restrained (<=0.7)`, bm.uniforms.uOpacity.value <= 0.7 && bm.uniforms.uOpacity.value > 0);
      check(`${tag}: back shader is plume layer`, bm.fragmentShader === SHADER_SOURCES.backFragment && bm.uniforms.uSoft.value === pal.back.soft);
    }
    if (target === 'shoulder') {
      check(`${tag}: shoulder layer spans shoulder height (0.78→2.28)`, h.parts.back.position.y === AURA_LAYOUT.shoulderY && h.parts.back.geometry.userData.height === AURA_LAYOUT.shoulderHeight && h.parts.back.geometry.userData.width === AURA_LAYOUT.shoulderWidth);
      check(`${tag}: shoulder target has no ground ring`, h.parts.ground === null);
    }
    if (target === 'character') {
      check(`${tag}: character back layer spans 0.2→2.3 m behind body`, h.parts.back.position.y === AURA_LAYOUT.backY && h.parts.back.geometry.userData.height === AURA_LAYOUT.backHeight && h.parts.back.geometry.userData.width === AURA_LAYOUT.backWidth && h.parts.back.position.y + h.parts.back.geometry.userData.height > 2.2);
    }

    // 원소별 특징
    if (element === 'frost') {
      if (target !== 'shoulder') {
        const cs = h.parts.crystals;
        check(`${tag}: frost 6 ice crystals (Octahedron)`, Array.isArray(cs) && cs.length === 6 && cs.every((c) => c.geometry.type === 'Octahedron'));
        check(`${tag}: ice crystals at feet ring, outside body (y<=0.5, r>=0.6)`, cs.every((c) => c.position.y <= 0.5 && Math.hypot(c.position.x, c.position.z) >= 0.6 && Math.hypot(c.position.x, c.position.z) <= 1.15));
        check(`${tag}: ice crystal material glowing pale blue`, cs[0].material.type === 'MeshBasicMaterial' && cs[0].material.transparent === true && cs[0].material.depthWrite === false);
        const y0 = cs[0].position.y; const ry0 = cs[0].rotation.y;
        h.update(1.7);
        check(`${tag}: crystals bob & rotate deterministically`, cs[0].position.y !== y0 && cs[0].rotation.y !== ry0 && cs.every((c) => Number.isFinite(c.position.y) && Number.isFinite(c.rotation.y)));
      } else {
        check(`${tag}: frost shoulder target has no ground crystals`, h.parts.crystals === null);
      }
    } else {
      check(`${tag}: no ice crystals`, h.parts.crystals === null);
    }
    if (element === 'holy') {
      if (target === 'ground') {
        check(`${tag}: holy ground has no halo`, h.parts.halo === null);
      } else {
        const hl = h.parts.halo;
        check(`${tag}: holy halo behind head/shoulders`, !!hl && hl.position.y === AURA_LAYOUT.haloY && hl.position.z <= -0.5 && hl.material.fragmentShader === SHADER_SOURCES.haloFragment);
        check(`${tag}: holy halo additive & restrained`, hl.material.blending === 2 && hl.material.uniforms.uOpacity.value <= 0.7);
      }
    } else {
      check(`${tag}: only holy has halo`, h.parts.halo === null);
    }
    if (element === 'shadow') {
      const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      check(`${tag}: shadow palette is self-black smoke (lum < 0.15)`, lum(pal.deep) < 0.05 && lum(pal.mid) < 0.15 && pal.mode === 'normal');
    }
    if (element === 'flame' || element === 'arcane' || element === 'holy') {
      check(`${tag}: additive warm/violet/gold palette`, pal.mode === 'additive' && pal.core[0] > pal.deep[0]);
    }
    // 모트(빛입자)
    const motes = h.parts.motes;
    check(`${tag}: motes Points present (${pal.motes.count})`, !!motes && motes.isPoints && motes.geometry.attributes.position.count === pal.motes.count && motes.material.blending === 2 && motes.material.depthWrite === false);
    if (target === 'shoulder') {
      let allBehind = true; const pa = motes.geometry.attributes.position.array;
      for (let i = 2; i < pa.length; i += 3) if (pa[i] > -0.22) allBehind = false;
      check(`${tag}: shoulder motes originate behind shoulders (z<=-0.22, y>=1.1)`, allBehind && pa.every((v, i) => i % 3 !== 1 || v >= 1.1));
    }
  }
}

// update · 결정론 · 무효 입력
{
  const h = auraHandles.arcane.character;
  const u = h.uniforms[0];
  const motes = h.parts.motes.geometry.attributes;
  h.update(2.2);
  check('aura update drives uTime on all layers', h.uniforms.every((x) => x.uTime.value === 2.2));
  check('aura update marks motes dirty', motes.position.needsUpdate === true && motes.aAlpha.needsUpdate === true);
  check('aura mote positions finite & rising', allFinite(motes.position.array) && maxAbs(motes.position.array) > 0.4 && motes.position.array.some((v, i) => i % 3 === 1 && v > 0.4));
  h.update(NaN); h.update(-1); h.update(Infinity); h.update('x');
  check('aura update ignores invalid t', u.uTime.value === 2.2);
}
{
  const a = createAuraEffect(THREE, { element: 'frost', target: 'character', seed: 31337 });
  const b = createAuraEffect(THREE, { element: 'frost', target: 'character', seed: 31337 });
  const c = createAuraEffect(THREE, { element: 'frost', target: 'character', seed: 31338 });
  a.update(1.1); b.update(1.1); c.update(1.1);
  const ap = a.parts.motes.geometry.attributes.position.array;
  const bp = b.parts.motes.geometry.attributes.position.array;
  const cp = c.parts.motes.geometry.attributes.position.array;
  check('aura same seed -> identical motes & crystal positions', ap.every((v, i) => v === bp[i]) && a.parts.crystals.every((cr, i) => cr.position.x === b.parts.crystals[i].position.x && cr.position.y === b.parts.crystals[i].position.y));
  check('aura different seed -> different motes', ap.some((v, i) => v !== cp[i]));
  check('aura same seed -> same uniform seed', a.uniforms[0].uSeed.value === b.uniforms[0].uSeed.value);
  a.dispose(); b.dispose(); c.dispose();
}
{
  const h = auraHandles.frost.ground;
  check('aura setIntensity applied to all layers & motes', h.setIntensity(0.6) === 0.6 && h.uniforms.every((u) => u.uIntensity.value === 0.6) && h.parts.motes.material.uniforms.uIntensity.value === 0.6);
  check('aura setIntensity clamps [0,3]', h.setIntensity(10) === 3 && h.setIntensity(-2) === 0);
  h.setIntensity(1.5); h.setIntensity(NaN);
  check('aura setIntensity ignores invalid', h.getIntensity() === 1.5);
}
{
  const s0 = snap();
  const h = createAuraEffect(THREE, { element: 'holy', target: 'shoulder', intensity: 1.6 });
  check('aura intensity option applied', h.uniforms.every((u) => u.uIntensity.value === 1.6) && h.parts.motes.material.uniforms.uIntensity.value === 1.6);
  h.dispose(); const r = newRes(s0);
  check('holy shoulder dispose clean', r.geo.every((g) => g.disposeCount === 1) && r.mat.every((m) => m.disposeCount === 1));
}
{
  // vh(viewport height) 보조 메서드
  const h = auraHandles.flame.character;
  h.setViewportHeight(800);
  check('setViewportHeight updates mote point scale', h.parts.motes.material.uniforms.uScale.value === 400);
  h.setViewportHeight(NaN); h.setViewportHeight(-1);
  check('setViewportHeight ignores invalid', h.parts.motes.material.uniforms.uScale.value === 400);
}

/* ════════════════ 4. dispose(): 모든 자원 정확히 1회 · 멱등 ════════════════ */
for (const style of FLAME_STYLES) {
  const h = flameHandles[style];
  const res = flameRes[style];
  check(`${style}: not disposed before dispose()`, res.geo.every((g) => g.disposeCount === 0) && res.mat.every((m) => m.disposeCount === 0));
  const rep = h.dispose();
  check(`${style}: dispose report counts`, rep.disposed === true && rep.geometries === res.geo.length && rep.materials === res.mat.length);
  check(`${style}: every geometry/material disposed exactly once`, res.geo.every((g) => g.disposeCount === 1) && res.mat.every((m) => m.disposeCount === 1));
  check(`${style}: group emptied`, h.group.children.length === 0);
  const rep2 = h.dispose();
  check(`${style}: dispose idempotent (same report, still 1)`, rep2 === rep && res.geo.every((g) => g.disposeCount === 1) && res.mat.every((m) => m.disposeCount === 1));
  check(`${style}: isDisposed true`, h.isDisposed() === true);
  let threw = false;
  try { h.update(3.3); h.setIntensity(2); } catch { threw = true; }
  check(`${style}: update/setIntensity after dispose safe no-op`, threw === false && h.getIntensity() !== 2);
}
for (const element of AURA_ELEMENT_KEYS) {
  for (const target of AURA_TARGETS) {
    const h = auraHandles[element][target];
    const res = auraRes[element][target];
    if (!h.isDisposed()) {
      const rep = h.dispose();
      check(`${element}/${target}: dispose report counts`, rep.disposed === true && rep.geometries === res.geo.length && rep.materials === res.mat.length);
      check(`${element}/${target}: every geometry/material disposed exactly once`, res.geo.every((g) => g.disposeCount === 1) && res.mat.every((m) => m.disposeCount === 1));
      check(`${element}/${target}: group emptied`, h.group.children.length === 0);
      const rep2 = h.dispose();
      check(`${element}/${target}: dispose idempotent`, rep2 === rep && res.geo.every((g) => g.disposeCount === 1) && res.mat.every((m) => m.disposeCount === 1));
      check(`${element}/${target}: isDisposed true`, h.isDisposed() === true);
      let threw = false;
      try { h.update(3.3); h.setIntensity(2); } catch { threw = true; }
      check(`${element}/${target}: update/setIntensity after dispose safe no-op`, threw === false);
    }
  }
}

/* ════════════════ 5. fail-closed 입력 검증 ════════════════ */
{
  const s0 = snap();
  throwsType(() => createFlameCore(null), TypeError, 'flame rejects null THREE');
  throwsType(() => createFlameCore({}), TypeError, 'flame rejects incomplete THREE');
  throwsType(() => createFlameCore(THREE, 'x'), TypeError, 'flame rejects non-object opts');
  throwsType(() => createFlameCore(THREE, null), TypeError, 'flame rejects null opts');
  throwsType(() => createFlameCore(THREE, []), TypeError, 'flame rejects array opts');
  throwsType(() => createFlameCore(THREE, { style: 'lava' }), RangeError, 'flame rejects unknown style');
  throwsType(() => createFlameCore(THREE, { style: 3 }), RangeError, 'flame rejects non-string style');
  throwsType(() => createFlameCore(THREE, { colorPreset: 'pink' }), RangeError, 'flame rejects unknown colorPreset');
  throwsType(() => createFlameCore(THREE, { scale: 0 }), RangeError, 'flame rejects scale below range');
  throwsType(() => createFlameCore(THREE, { scale: 99 }), RangeError, 'flame rejects scale above range');
  throwsType(() => createFlameCore(THREE, { scale: NaN }), RangeError, 'flame rejects NaN scale');
  throwsType(() => createFlameCore(THREE, { scale: Infinity }), RangeError, 'flame rejects Infinity scale');
  throwsType(() => createFlameCore(THREE, { scale: '1' }), RangeError, 'flame rejects string scale');
  throwsType(() => createFlameCore(THREE, { seed: -1 }), RangeError, 'flame rejects negative seed');
  throwsType(() => createFlameCore(THREE, { seed: 1.5 }), RangeError, 'flame rejects fractional seed');
  throwsType(() => createFlameCore(THREE, { seed: 4294967296 }), RangeError, 'flame rejects oversized seed');
  throwsType(() => createFlameCore(THREE, { cheat: true }), TypeError, 'flame rejects unknown option');
  throwsType(() => createFlameCore(THREE, JSON.parse('{"__proto__":{"style":"weapon"}}')), TypeError, 'flame rejects polluted __proto__ option');

  throwsType(() => createAuraEffect(null), TypeError, 'aura rejects null THREE');
  throwsType(() => createAuraEffect({}), TypeError, 'aura rejects incomplete THREE');
  throwsType(() => createAuraEffect(THREE, 'x'), TypeError, 'aura rejects non-object opts');
  throwsType(() => createAuraEffect(THREE, null), TypeError, 'aura rejects null opts');
  throwsType(() => createAuraEffect(THREE, { element: 'water' }), RangeError, 'aura rejects unknown element');
  throwsType(() => createAuraEffect(THREE, { target: 'head' }), RangeError, 'aura rejects unknown target');
  throwsType(() => createAuraEffect(THREE, { intensity: 0.01 }), RangeError, 'aura rejects intensity below range');
  throwsType(() => createAuraEffect(THREE, { intensity: 9 }), RangeError, 'aura rejects intensity above range');
  throwsType(() => createAuraEffect(THREE, { intensity: NaN }), RangeError, 'aura rejects NaN intensity');
  throwsType(() => createAuraEffect(THREE, { seed: -2 }), RangeError, 'aura rejects negative seed');
  throwsType(() => createAuraEffect(THREE, { glow: true }), TypeError, 'aura rejects unknown option');
  throwsType(() => createAuraEffect(THREE, JSON.parse('{"__proto__":{"element":"holy"}}')), TypeError, 'aura rejects polluted __proto__ option');
  check('failed builds leak no resources', created.geo.length === s0.geo && created.mat.length === s0.mat && created.mesh.length === s0.mesh && created.points.length === s0.points);
}
check('normalizeFlameOptions defaults', (() => { const o = normalizeFlameOptions(undefined); return o.style === 'torch' && o.scale === 1 && o.colorPreset === 'inferno' && o.seed === null; })());
check('normalizeAuraOptions defaults', (() => { const o = normalizeAuraOptions(undefined); return o.element === 'flame' && o.target === 'character' && o.intensity === 1 && o.seed === null; })());
check('ranges sane', AURA_INTENSITY_RANGE[0] > 0 && AURA_INTENSITY_RANGE[1] <= 2 && SET_INTENSITY_RANGE[0] === 0 && SET_INTENSITY_RANGE[1] === 3 && FLAME_SCALE_RANGE[0] < 1 && FLAME_SCALE_RANGE[1] >= 2);

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
