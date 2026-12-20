// test_dungeon_realistic_v45.js — 《다크 솔트》 1막 던전 실사 PBR·소품 모듈 v4.5 단위 테스트
// 실행: node --experimental-detect-module medieval-guild/qa/test_dungeon_realistic_v45.js
// (Node 20 에서 ESM 자동 감지. 또는 .mjs 로 복사해 실행)
//
// 실제 THREE 대신 Fake THREE(생성 자원 추적) + Fake Document(canvas 2D 스텁) 를 주입해
// 모듈의 구조·좌표·텍스처 픽셀 특성·조명·dispose 1회 해제·페이싱 상수를 검증한다.
// 브라우저 WebGL 실렌더 검증은 qa/smoke_dungeon_realistic_v45.py (Playwright 1컷) 담당.
import { readFileSync } from 'node:fs';
import V45, {
  MODULE_ID, MODULE_VERSION, TEXTURE_SIZE_HIGH, TEXTURE_SIZE_MOBILE, TEXTURE_SIZE_RANGE,
  LEGACY_BOUNDS, CATACOMB_DEFAULT_BOUNDS, SANCTUM_DEFAULT_BOUNDS, BOUNDS_LIMITS, SCALE_VS_LEGACY,
  QUALITY_TIERS, LIGHT_PRESETS, DUNGEON_PACING_V45, getCatacombLayout, getBossSanctumLayout,
  getPacingForFloor, validatePacing, buildCatacombProps, buildBossSanctumProps,
} from '../src/dungeon/dungeon_realistic_v45.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
}

/* ════════════════ Fake THREE ════════════════ */
const created = { geo: [], mat: [], tex: [] };

class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Vec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
}
class Euler {
  constructor() { this.x = 0; this.y = 0; this.z = 0; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Quaternion {
  setFromEuler(e) { this.e = { x: e.x, y: e.y, z: e.z }; return this; }
}
class Matrix4 {
  constructor() { this.p = null; this.s = null; }
  compose(p, q, s) { this.p = { x: p.x, y: p.y, z: p.z }; this.s = { x: s.x, y: s.y, z: s.z }; return this; }
}

class Res {
  constructor(kind) { this.kind = kind; this.disposeCount = 0; }
  dispose() { this.disposeCount += 1; }
}

class Obj {
  constructor() {
    this.children = []; this.position = new Vec3(); this.rotation = new Euler(); this.scale = new Vec3(1, 1, 1);
    this.name = ''; this.userData = {}; this.visible = true; this.frustumCulled = true;
  }
  add(o) { this.children.push(o); return this; }
  remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); return this; }
  clear() { this.children.length = 0; return this; }
  traverse(fn) { fn(this); for (const ch of this.children) { if (ch && ch.traverse) ch.traverse(fn); else fn(ch); } }
}
class Group extends Obj { constructor() { super(); this.isGroup = true; } }
class Mesh extends Obj { constructor(geo, mat) { super(); this.isMesh = true; this.geometry = geo; this.material = mat; } }
class InstancedMesh extends Mesh {
  constructor(geo, mat, count) { super(geo, mat); this.isInstancedMesh = true; this.count = count; this.instanceMatrix = { needsUpdate: false }; this.matrices = []; }
  setMatrixAt(i, m) { this.matrices[i] = m; }
  computeBoundingSphere() { this.boundingSphere = { radius: 1 }; }
}
class Sprite extends Obj { constructor(mat) { super(); this.isSprite = true; this.material = mat; } }
class Points extends Obj { constructor(geo, mat) { super(); this.isPoints = true; this.geometry = geo; this.material = mat; } }

class BufferGeometry extends Res {
  constructor() { super('geo'); this.attributes = {}; this.index = null; this.rotatedX = 0; }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  setIndex(idx) { this.index = { count: idx.length }; this._index = idx; return this; }
  rotateX(a) { this.rotatedX += a; return this; }
}
class BufferAttribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; this.needsUpdate = false; }
}
class BoxGeometry extends BufferGeometry { constructor(w = 1, h = 1, d = 1) { super(); this.type = 'Box'; this.parameters = { width: w, height: h, depth: d }; this.attributes.position = { count: 24 }; this.index = { count: 36 }; } }
class PlaneGeometry extends BufferGeometry { constructor(w = 1, h = 1) { super(); this.type = 'Plane'; this.parameters = { width: w, height: h }; this.attributes.position = { count: 4 }; this.index = { count: 6 }; } }
class CylinderGeometry extends BufferGeometry { constructor(rt = 1, rb = 1, h = 1, rs = 8) { super(); this.type = 'Cylinder'; this.parameters = { radiusTop: rt, radiusBottom: rb, height: h, radialSegments: rs }; this.attributes.position = { count: (rs + 1) * 4 }; this.index = { count: rs * 6 }; } }
class SphereGeometry extends BufferGeometry { constructor(r = 1, ws = 8, hs = 6) { super(); this.type = 'Sphere'; this.parameters = { radius: r }; this.attributes.position = { count: (ws + 1) * (hs + 1) }; this.index = { count: ws * hs * 6 }; } }
class CircleGeometry extends BufferGeometry { constructor(r = 1, seg = 8) { super(); this.type = 'Circle'; this.parameters = { radius: r }; this.attributes.position = { count: seg + 2 }; this.index = { count: seg * 3 }; } }
class RingGeometry extends BufferGeometry { constructor(ri = 0.5, ro = 1, seg = 8) { super(); this.type = 'Ring'; this.parameters = { innerRadius: ri, outerRadius: ro }; this.attributes.position = { count: seg * 2 }; this.index = { count: seg * 6 }; } }
class TorusGeometry extends BufferGeometry { constructor(r = 1, t = 0.4, rs = 6, ts = 8, arc = Math.PI * 2) { super(); this.type = 'Torus'; this.parameters = { radius: r, tube: t, arc }; this.attributes.position = { count: (rs + 1) * (ts + 1) }; this.index = { count: rs * ts * 6 }; } }
class ConeGeometry extends BufferGeometry { constructor(r = 1, h = 1, seg = 8) { super(); this.type = 'Cone'; this.parameters = { radius: r, height: h }; this.attributes.position = { count: seg * 3 }; } }
class IcosahedronGeometry extends BufferGeometry { constructor(r = 1, d = 0) { super(); this.type = 'Icosahedron'; this.parameters = { radius: r }; this.attributes.position = { count: 60 }; this.index = { count: 60 }; } }

class Material extends Res {
  constructor(params) { super('mat'); Object.assign(this, params || {}); this.type = new.target.name; }
}
class MeshStandardMaterial extends Material {}
class MeshBasicMaterial extends Material {}
class ShaderMaterial extends Material {
  constructor(p) { super(p); this.uniforms = p.uniforms || {}; this.vertexShader = p.vertexShader; this.fragmentShader = p.fragmentShader; }
}
class SpriteMaterial extends Material {}
class PointsMaterial extends Material {}

class CanvasTexture extends Res {
  constructor(canvas) {
    super('tex');
    this.image = canvas; this.repeat = new Vec2(1, 1); this.offset = new Vec2(0, 0);
    this.wrapS = 0; this.wrapT = 0; this.colorSpace = ''; this.anisotropy = 1; this.needsUpdate = false; this.name = '';
  }
}

class Light extends Obj {
  constructor(color, intensity) { super(); this.isLight = true; this.color = color; this.intensity = intensity; }
}
class AmbientLight extends Light {}
class HemisphereLight extends Light { constructor(sky, ground, intensity) { super(sky, intensity); this.groundColor = ground; } }
class DirectionalLight extends Light {}
class PointLight extends Light { constructor(color, intensity, distance, decay) { super(color, intensity); this.isPointLight = true; this.distance = distance; this.decay = decay; } }
class Color { constructor(c) { this.c = c; } }

function makeFakeTHREE() {
  const T = {
    Group, Mesh, InstancedMesh, Sprite, Points, BufferGeometry, BufferAttribute,
    BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, CircleGeometry, RingGeometry, TorusGeometry, ConeGeometry, IcosahedronGeometry,
    MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, SpriteMaterial, PointsMaterial, CanvasTexture,
    AmbientLight, HemisphereLight, DirectionalLight, PointLight, Matrix4, Quaternion, Euler, Vector3: Vec3, Color,
    RepeatWrapping: 1000, ClampToEdgeWrapping: 1001, SRGBColorSpace: 'srgb', LinearSRGBColorSpace: 'srgb-linear',
    AdditiveBlending: 2, NormalBlending: 1, DoubleSide: 2, FrontSide: 0, BackSide: 1,
  };
  // 모든 생성자를 감싸 생성 자원을 추적한다
  const wrap = (name, bucket) => {
    const Orig = T[name];
    T[name] = function Tracked(...args) {
      const inst = new Orig(...args);
      if (bucket) created[bucket].push(inst);
      return inst;
    };
    T[name].prototype = Orig.prototype;
  };
  for (const g of ['BoxGeometry', 'PlaneGeometry', 'CylinderGeometry', 'SphereGeometry', 'CircleGeometry', 'RingGeometry', 'TorusGeometry', 'ConeGeometry', 'IcosahedronGeometry', 'BufferGeometry']) wrap(g, 'geo');
  for (const m of ['MeshStandardMaterial', 'MeshBasicMaterial', 'ShaderMaterial', 'SpriteMaterial', 'PointsMaterial']) wrap(m, 'mat');
  wrap('CanvasTexture', 'tex');
  return T;
}

/* ════════════════ Fake Document (canvas 2D 스텁) ════════════════ */
function makeFakeCtx(canvas) {
  const ops = canvas._ops;
  const count = (n) => { ops[n] = (ops[n] || 0) + 1; };
  const grad = () => ({ stops: [], addColorStop(off, col) { this.stops.push([off, col]); } });
  return {
    canvas,
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
    lineCap: 'butt', lineJoin: 'miter', shadowBlur: 0, shadowColor: 'transparent', filter: 'none', font: '', textAlign: 'start',
    save() { count('save'); }, restore() { count('restore'); },
    translate() { count('translate'); }, rotate() { count('rotate'); }, scale() { count('scale'); },
    beginPath() { count('beginPath'); }, closePath() { count('closePath'); },
    moveTo() { count('moveTo'); }, lineTo() { count('lineTo'); },
    arc() { count('arc'); }, ellipse() { count('ellipse'); }, arcTo() { count('arcTo'); },
    quadraticCurveTo() { count('quadraticCurveTo'); }, bezierCurveTo() { count('bezierCurveTo'); }, rect() { count('rect'); },
    fill() { count('fill'); }, stroke() { count('stroke'); }, clip() { count('clip'); },
    fillRect() { count('fillRect'); }, strokeRect() { count('strokeRect'); }, clearRect() { count('clearRect'); },
    createLinearGradient() { count('createLinearGradient'); return grad(); },
    createRadialGradient() { count('createRadialGradient'); return grad(); },
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    getImageData(x, y, w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData(img) { count('putImageData'); canvas._images.push(img); canvas._lastImage = img; },
    drawImage() { count('drawImage'); },
  };
}
function makeFakeDocument() {
  const canvases = [];
  return {
    _canvases: canvases,
    createElement(tag) {
      if (tag !== 'canvas') throw new Error('unexpected tag: ' + tag);
      const canvas = { tagName: 'CANVAS', width: 0, height: 0, _images: [], _ops: {}, _lastImage: null };
      canvas.getContext = (type) => {
        if (type !== '2d') return null;
        if (!canvas._ctx) canvas._ctx = makeFakeCtx(canvas);
        return canvas._ctx;
      };
      canvases.push(canvas);
      return canvas;
    },
  };
}

function walkCollect(root, pred) {
  const out = [];
  root.traverse((o) => { if (pred(o)) out.push(o); });
  return out;
}
function pixelStats(img) {
  const d = img.data; let min = 255; let max = 0; let sum = 0; let greenish = 0; let dark = 0; let lowR = 0; let total = 0;
  for (let i = 0; i < d.length; i += 4 * 37) {
    const r = d[i]; const g = d[i + 1]; const b = d[i + 2];
    const lum = (r + g + b) / 3;
    if (lum < min) min = lum; if (lum > max) max = lum; sum += lum;
    if (g > r + 6 && g > b + 6) greenish += 1;
    if (lum < 60) dark += 1;
    if (lum < 40) lowR += 1;
    total += 1;
  }
  return { min, max, mean: sum / total, greenishFrac: greenish / total, darkFrac: dark / total, lowFrac: lowR / total, total };
}
function checksum(arr) { let h = 0; for (let i = 0; i < arr.length; i += 101) h = (h * 31 + arr[i]) >>> 0; return h; }

/* ════════════════ 1. 정적 규격·순수성 ════════════════ */
const src = readFileSync(new URL('../src/dungeon/dungeon_realistic_v45.js', import.meta.url), 'utf8');
check('no Math.random', !/Math\.random\s*\(/.test(src));
check('no ES import (THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(src));
check('no window/eval/new Function', !/\bwindow\./.test(src) && !/\beval\s*\(/.test(src) && !/new Function\s*\(/.test(src));
check('module id/version', MODULE_ID === 'dungeon_realistic_v45' && typeof MODULE_VERSION === 'string');
check('texture size range 512~1024', TEXTURE_SIZE_HIGH === 1024 && TEXTURE_SIZE_MOBILE === 512 && TEXTURE_SIZE_RANGE[0] === 512 && TEXTURE_SIZE_RANGE[1] === 1024);
check('default export carries builders', V45 && V45.buildCatacombProps === buildCatacombProps && V45.buildBossSanctumProps === buildBossSanctumProps && V45.DUNGEON_PACING_V45 === DUNGEON_PACING_V45);

/* ════════════════ 2. "넓고 크게" 스케일 규격 ════════════════ */
check('catacomb bounds 72×56 (36×28)', CATACOMB_DEFAULT_BOUNDS.x === 36 && CATACOMB_DEFAULT_BOUNDS.z === 28);
check('sanctum bounds 72×60 (36×30)', SANCTUM_DEFAULT_BOUNDS.x === 36 && SANCTUM_DEFAULT_BOUNDS.z === 30);
for (const axis of ['x', 'z']) {
  check('catacomb scale vs crypt >= 1.9 (' + axis + ')', CATACOMB_DEFAULT_BOUNDS[axis] / LEGACY_BOUNDS.crypt[axis] >= 1.9);
  check('sanctum scale vs abyss >= 1.9 (' + axis + ')', SANCTUM_DEFAULT_BOUNDS[axis] / LEGACY_BOUNDS.abyss[axis] >= 1.9);
  check('bounds limits enforce >= 1.5× legacy', BOUNDS_LIMITS[axis][0] >= Math.max(LEGACY_BOUNDS.crypt[axis], LEGACY_BOUNDS.abyss[axis]) * 1.5);
}
check('SCALE_VS_LEGACY catacomb vs corridor z ~2.95', Math.abs(SCALE_VS_LEGACY.catacomb.vsCorridor.z - 56 / 19) < 0.01);
check('SCALE_VS_LEGACY sanctum area > 4×', SCALE_VS_LEGACY.sanctum.vsAbyss.area > 4);
check('quality tiers 1024/512', QUALITY_TIERS.high.textureSize === 1024 && QUALITY_TIERS.mobile.textureSize === 512);
check('mobile tier lighter lights', QUALITY_TIERS.mobile.flameLights < QUALITY_TIERS.high.flameLights && QUALITY_TIERS.mobile.brazierLights < QUALITY_TIERS.high.brazierLights);

/* ════════════════ 3. 레이아웃 ════════════════ */
const catL = getCatacombLayout();
check('catacomb layout id/bounds', catL.id === 'catacomb' && catL.bounds.x === 36 && catL.bounds.z === 28);
check('catacomb frozen', Object.isFrozen(catL) && Object.isFrozen(catL.pillars) && Object.isFrozen(catL.obstacles));
check('catacomb 4 grand pillars', catL.pillars.length === 4);
{
  let minD = Infinity;
  for (let i = 0; i < catL.pillars.length; i += 1) for (let j = i + 1; j < catL.pillars.length; j += 1) minD = Math.min(minD, Math.hypot(catL.pillars[i].x - catL.pillars[j].x, catL.pillars[i].z - catL.pillars[j].z));
  check('pillar spacing generous (>= 19 m)', minD >= 19);
}
check('catacomb 5 prison cells', catL.prisonCells.length === 5 && catL.prisonCells.every((c) => c.halfW > 2));
check('prison cell bay pitch 5.75 m', Math.abs((catL.prisonCells[1].x - catL.prisonCells[0].x) - 5.75) < 0.01);
check('catacomb 3 ossuary niches', catL.ossuaryNiches.length === 3);
check('catacomb 7 sarcophagi (1 on dais)', catL.sarcophagi.length === 7 && catL.sarcophagi.filter((s) => s.dais).length === 1);
check('catacomb 4 standing braziers', catL.braziers.length === 4);
check('catacomb 13 wall torches', catL.torches.length === 13 && catL.torches.some((t) => t.side === 'w') && catL.torches.some((t) => t.side === 'e'));
check('catacomb 2 cool teal shafts', catL.coolShafts.length === 2 && catL.coolShafts.every((s) => s.height >= 12));
check('catacomb central plaza free radius >= 12', catL.centralPlaza.radius >= 12);
{
  let insidePlaza = 0;
  for (const ob of catL.obstacles) if (Math.hypot(ob.x, ob.z) < catL.centralPlaza.radius - ob.r) insidePlaza += 1;
  check('no obstacle blocks central battle plaza', insidePlaza === 0);
}
check('catacomb 9 puddles', catL.puddles.length === 9 && catL.puddles.every((p) => p.rx > 2 && p.rz > 1.4));
check('catacomb playerStart/portal anchors', catL.playerStart.z > 20 && catL.portal.z < -24);
check('catacomb cameraHint (45° quarter view)', catL.cameraHint.fov === 40 && catL.cameraHint.position.y > 30 && catL.cameraHint.pitchDeg > 45);
{
  const scaled = getCatacombLayout({ bounds: { x: 40, z: 32 } });
  check('catacomb scaled bounds echo', scaled.bounds.x === 40 && scaled.bounds.z === 32);
  check('catacomb scaled pillar x ratio', Math.abs(scaled.pillars[0].x / catL.pillars[0].x - 40 / 36) < 0.001);
  check('catacomb scaled obstacle present', scaled.obstacles.length === catL.obstacles.length);
}
throwsType(() => getCatacombLayout({ bounds: { x: 10, z: 10 } }), RangeError, 'layout rejects tiny bounds (<1.5×)');
throwsType(() => getCatacombLayout({ cheat: true }), TypeError, 'layout rejects unknown option');
throwsType(() => getCatacombLayout(null), TypeError, 'layout rejects null options');

const sncL = getBossSanctumLayout();
check('sanctum layout id/bounds', sncL.id === 'sanctum' && sncL.bounds.x === 36 && sncL.bounds.z === 30);
check('sanctum frozen', Object.isFrozen(sncL) && Object.isFrozen(sncL.cracks));
check('sanctum giant rune circle radius 14.5', sncL.dais.runeRadius === 14.5 && sncL.dais.plazaRadius > sncL.dais.runeRadius);
check('sanctum rune circle fits arena proportion', sncL.dais.runeRadius / sncL.bounds.z > 0.45);
check('sanctum 4 corner braziers', sncL.braziers.length === 4 && new Set(sncL.braziers.map((b) => b.corner)).size === 4);
{
  const xs = sncL.braziers.map((b) => b.x); const zs = sncL.braziers.map((b) => b.z);
  check('sanctum brazier spacing grand (x >= 50, z >= 40)', (Math.max(...xs) - Math.min(...xs)) >= 50 && (Math.max(...zs) - Math.min(...zs)) >= 40);
  check('braziers outside rune circle', sncL.braziers.every((b) => Math.hypot(b.x, b.z) > sncL.dais.outerRadius + 8));
}
check('sanctum 8 columns (some broken)', sncL.columns.length === 8 && sncL.columns.filter((c) => c.broken).length >= 3);
check('sanctum 12 lava cracks radiating', sncL.cracks.length === 12 && sncL.cracks.every((c) => c.length > 10));
check('sanctum statue head/hand/ruined arch anchors', sncL.statueHead && sncL.giantHand && sncL.ruinedArch && sncL.giantHand.x > 0);
check('sanctum bossSpawn inside rune circle', Math.hypot(sncL.bossSpawn.x, sncL.bossSpawn.z) < sncL.dais.runeRadius);
check('sanctum obstacles include 4 giant braziers', sncL.obstacles.filter((o) => o.kind === 'giant_brazier').length === 4);
throwsType(() => getBossSanctumLayout({ bounds: { x: 99, z: 99 } }), RangeError, 'sanctum layout rejects oversized bounds');

/* ════════════════ 4. 조명 프리셋 ════════════════ */
const cp = LIGHT_PRESETS.catacomb; const sp = LIGHT_PRESETS.sanctum;
check('light presets frozen', Object.isFrozen(cp) && Object.isFrozen(sp) && Object.isFrozen(cp.torches));
{
  const amber = parseInt(cp.torches.color.slice(1), 16);
  const ar = (amber >> 16) & 255; const ag = (amber >> 8) & 255; const ab = amber & 255;
  check('catacomb torch amber warm (r>g>b)', ar > ag && ag > ab);
  const teal = parseInt(cp.coolShafts.color.slice(1), 16);
  const tr = (teal >> 16) & 255; const tg = (teal >> 8) & 255; const tb = teal & 255;
  check('catacomb cool shaft teal (b>=r, g>r)', tb > tr && tg > tr);
  check('catacomb amber vs teal contrast preset', cp.torches.intensity > 1 && cp.coolShafts.intensity > 1 && cp.exposure > 1);
  const red = parseInt(sp.braziers.color.slice(1), 16);
  const rr = (red >> 16) & 255; const rg = (red >> 8) & 255; const rb = red & 255;
  check('sanctum brazier blood red (r >> g,b)', rr > 200 && rr > rg * 2 && rr > rb * 2);
  check('sanctum rune preset pulse', sp.rune.pulseHz > 0 && sp.rune.intensity > 1);
  check('sanctum crack colors', sp.crackCore[0] > sp.crackCore[2] && sp.crackEdge[0] > sp.crackEdge[1] && sp.crackIntensity > 0);
  check('fog presets', cp.fog.far > cp.fog.near && sp.fog.far > sp.fog.near);
}

/* ════════════════ 5. DUNGEON_PACING_V45 ════════════════ */
check('pacing frozen', Object.isFrozen(DUNGEON_PACING_V45) && Object.isFrozen(DUNGEON_PACING_V45.floors[1].zones[0].spawns[0]));
check('pacing validate clean', JSON.stringify(validatePacing()) === '[]');
check('pacing floors 1,2,3', DUNGEON_PACING_V45.floors[1].id === 'crypt' && DUNGEON_PACING_V45.floors[2].id === 'corridor' && DUNGEON_PACING_V45.floors[3].id === 'sanctum');
{
  const agg = DUNGEON_PACING_V45.aggro;
  check('narrow aggro default 4.5', agg.defaultAggroRadius === 4.5 && agg.defaultAggroRadius <= 5);
  check('elite aggro 5.5 < boss 7.5', agg.eliteAggroRadius === 5.5 && agg.bossAggroRadius === 7.5);
  check('chain aggro limited to 1 linked', agg.chainAggro.enabled === true && agg.chainAggro.maxLinkedPerPull === 1 && agg.chainAggro.linkRadius <= 3.5);
  check('max simultaneous engaged <= 6', agg.maxSimultaneousEngaged <= 6);
  check('leash radius set', agg.leashRadius >= 8 && agg.leashRadius <= 14);
  for (const fk of ['1', '2', '3']) {
    const f = DUNGEON_PACING_V45.floors[fk];
    check(`floor ${fk} 4 zones`, f.zones.length === 4);
    const special = f.zones.filter((z) => z.kind === 'elite' || z.kind === 'boss');
    check(`floor ${fk} single elite/boss zone separated`, special.length === 1);
    for (const z of f.zones) {
      if (z.kind !== 'boss') check(`${z.id} 3~5 spawns`, z.spawns.length >= 3 && z.spawns.length <= 5);
      check(`${z.id} narrow aggro`, z.aggroRadius > 0 && z.aggroRadius <= agg.bossAggroRadius);
      check(`${z.id} maxSimultaneous <= 5`, z.maxSimultaneous <= 5 && z.maxSimultaneous >= z.spawns.length);
    }
  }
  const f3 = DUNGEON_PACING_V45.floors[3];
  const bossZ = f3.zones.find((z) => z.kind === 'boss');
  check('boss zone has boss + trigger + arena + 2 reinforcement waves', bossZ.boss.type === 'azgorath' && bossZ.trigger.type === 'enter_radius' && bossZ.arenaRadiusM === 14.5 && bossZ.reinforcements.length === 2);
  check('boss reinforcement waves at 66%/33% HP', bossZ.reinforcements[0].atBossHpPct === 66 && bossZ.reinforcements[1].atBossHpPct === 33);
  check('sanctum zoneTotal includes boss+reinforcements', f3.zoneTotal === 15);
  check('total floor totals 16/19/15', DUNGEON_PACING_V45.floors[1].zoneTotal === 16 && DUNGEON_PACING_V45.floors[2].zoneTotal === 19);
  // 분산 스폰 앵커 최소 간격
  for (const fk of ['1', '2', '3']) {
    const f = DUNGEON_PACING_V45.floors[fk];
    let minD = Infinity;
    for (const z of f.zones) for (let i = 0; i < z.spawns.length; i += 1) for (let j = i + 1; j < z.spawns.length; j += 1) minD = Math.min(minD, Math.hypot(z.spawns[i].x - z.spawns[j].x, z.spawns[i].z - z.spawns[j].z));
    check(`floor ${fk} anchors spread >= 3 m`, minD >= 3);
    let minGap = Infinity;
    for (let i = 0; i < f.zones.length; i += 1) for (let j = i + 1; j < f.zones.length; j += 1) minGap = Math.min(minGap, Math.hypot(f.zones[i].center.x - f.zones[j].center.x, f.zones[i].center.z - f.zones[j].center.z));
    check(`floor ${fk} zones separated >= 8 m`, minGap >= 8);
  }
  // 첫 구역은 플레이어 시작점에서 즉시 어그로되지 않아야 한다
  const p0 = { x: 0, z: 22.5 };
  const f1z = DUNGEON_PACING_V45.floors[1].zones[0];
  check('entry zone outside aggro range of playerStart', f1z.spawns.every((s) => Math.hypot(s.x - p0.x, s.z - p0.z) > f1z.aggroRadius + 2));
  const p3 = { x: 0, z: 25.5 };
  const f3z = f3.zones[0];
  check('sanctum entry zone outside aggro range of playerStart', f3z.spawns.every((s) => Math.hypot(s.x - p3.x, s.z - p3.z) > f3z.aggroRadius + 2));
}
check('getPacingForFloor unknown null', getPacingForFloor(9) === null && getPacingForFloor(null) === null && getPacingForFloor(1.5) === null);
check('getPacingForFloor default frozen ref', getPacingForFloor(1) === DUNGEON_PACING_V45.floors[1]);
{
  const scaledP = getPacingForFloor(1, { bounds: { x: 40, z: 32 } });
  const z0 = DUNGEON_PACING_V45.floors[1].zones[0].spawns[0]; const s0 = scaledP.zones[0].spawns[0];
  check('pacing scales anchors with bounds', Math.abs(s0.x / z0.x - 40 / 36) < 0.001 && Math.abs(s0.z / z0.z - 32 / 28) < 0.001 && scaledP.bounds.x === 40);
  check('pacing scaled frozen', Object.isFrozen(scaledP) && Object.isFrozen(scaledP.zones[0]));
}
throwsType(() => getPacingForFloor(1, { bogus: 1 }), TypeError, 'pacing rejects unknown option');

/* ════════════════ 6. buildCatacombProps (high) ════════════════ */
const THREE = makeFakeTHREE();
const doc = makeFakeDocument();
const snap0 = { geo: created.geo.length, mat: created.mat.length, tex: created.tex.length };

const cat = buildCatacombProps(THREE, { quality: 'high', seed: 4501, document: doc });
const catRes = { geo: created.geo.slice(snap0.geo), mat: created.mat.slice(snap0.mat), tex: created.tex.slice(snap0.tex) };
check('catacomb handle shape', cat && cat.group && cat.parts && typeof cat.update === 'function' && typeof cat.dispose === 'function' && typeof cat.isDisposed === 'function');
check('catacomb parts 5 groups', ['floor', 'walls', 'props', 'lights', 'fx'].every((k) => cat.parts[k] && cat.parts[k].isGroup && cat.parts[k].children.length > 0));
check('catacomb stats tracked', cat.stats.geometries === catRes.geo.length && cat.stats.materials === catRes.mat.length && cat.stats.textures === catRes.tex.length && cat.stats.meshes > 0 && cat.stats.triangles > 0);
check('catacomb instanced meshes present', cat.stats.instancedMeshes >= 4);
check('catacomb sprites present', cat.stats.sprites >= 20);
check('catacomb handles bounds/obstacles/pacing', cat.bounds.x === 36 && cat.bounds.z === 28 && Array.isArray(cat.obstacles) && cat.obstacles.length > 15 && cat.pacing === DUNGEON_PACING_V45.floors[1]);

// PBR 텍스처 규격
const F = cat.textures;
check('catacomb PBR textures exist', !!(F.floorAlbedo && F.floorBump && F.floorRough && F.wallAlbedo && F.wallBump && F.pillarAlbedo && F.pillarBump));
check('catacomb floor albedo/bump 1024 (high)', F.floorAlbedo.image.width === 1024 && F.floorAlbedo.image.height === 1024 && F.floorBump.image.width === 1024);
check('catacomb floor roughness 1024 (high)', F.floorRough.image.width === 1024 && F.floorRough.image.height === 1024);
check('catacomb wall albedo/bump 1024', F.wallAlbedo.image.width === 1024 && F.wallBump.image.width === 1024);
check('all catacomb textures 64..1024', catRes.tex.every((t) => t.image.width >= 64 && t.image.width <= 1024 && t.image.height >= 64 && t.image.height <= 1024));
check('floor albedo tiled (repeat ~3.6,2.8 — 20m tile)', Math.abs(F.floorAlbedo.repeat.x - 3.6) < 0.01 && Math.abs(F.floorAlbedo.repeat.y - 2.8) < 0.01);
check('floor roughness 1:1 non-tiled clamp', F.floorRough.repeat.x === 1 && F.floorRough.repeat.y === 1 && F.floorRough.wrapS === 1001);
check('PBR map colorSpace flags', F.floorAlbedo.colorSpace === 'srgb' && F.floorBump.colorSpace === 'srgb-linear' && F.floorRough.colorSpace === 'srgb-linear');
const fm = cat.materials.floor;
check('floor material uses map+bumpMap+roughnessMap', fm.isMesh || fm.type === 'MeshStandardMaterial');
check('floor material PBR slots distinct', fm.map === F.floorAlbedo && fm.bumpMap === F.floorBump && fm.roughnessMap === F.floorRough && fm.map !== fm.roughnessMap && fm.bumpScale > 0.1);
check('wall material uses map+bumpMap', cat.materials.wall.map === F.wallAlbedo && cat.materials.wall.bumpMap === F.wallBump);

// 텍스처 픽셀 특성 (시드 결정론 · 이끼/젖음/균열)
const floorAlbedoStats = pixelStats(F.floorAlbedo.image._lastImage);
check('floor albedo alive (not blank, variance)', floorAlbedoStats.max - floorAlbedoStats.min > 60 && floorAlbedoStats.mean > 30 && floorAlbedoStats.mean < 140);
check('floor albedo has moss (greenish pixels > 3%)', floorAlbedoStats.greenishFrac > 0.03);
check('floor albedo has dark joints/cracks', floorAlbedoStats.darkFrac > 0.02);
const floorRoughStats = pixelStats(F.floorRough.image._lastImage);
check('roughness map has mirror puddles (min < 0.2)', floorRoughStats.min < 50);
check('roughness map has dry stone (max > 0.7*255)', floorRoughStats.max > 180);
check('roughness puddle coverage reasonable (3%~45%)', floorRoughStats.lowFrac > 0.03 && floorRoughStats.lowFrac < 0.45);
const floorBumpStats = pixelStats(F.floorBump.image._lastImage);
check('floor bump map has relief range', floorBumpStats.max - floorBumpStats.min > 90);

// 조명 — 호박빛 횃불 + 차가운 청록빛 대비
const catPointLights = walkCollect(cat.group, (o) => o.isPointLight);
const catTorchLights = catPointLights.filter((l) => l.color === 0xff9a45);
const catBrazierLights = catPointLights.filter((l) => l.color === 0xff8a35);
const catCoolLights = catPointLights.filter((l) => l.color === 0x56c6d8);
check('catacomb 4 amber torch point lights (high)', catTorchLights.length === QUALITY_TIERS.high.flameLights);
check('catacomb 3 amber brazier point lights (high)', catBrazierLights.length === QUALITY_TIERS.high.brazierLights);
check('catacomb 2 cool teal shaft point lights', catCoolLights.length === 2 && catCoolLights.every((l) => l.position.y > 10));
check('catacomb global lights (ambient+hemi+key+rim)', walkCollect(cat.group, (o) => o.isLight).length === catPointLights.length + 4);
check('catacomb light flicker registries', cat.lights.flickers.length >= 7 && cat.lights.torchLightCount === 4 && cat.lights.brazierLightCount === 3);

// 소품 구성
const instBars = walkCollect(cat.group, (o) => o.isInstancedMesh && o.name === 'cat_prison_bars')[0];
const instSkulls = walkCollect(cat.group, (o) => o.isInstancedMesh && o.name === 'cat_skulls')[0];
const instBones = walkCollect(cat.group, (o) => o.isInstancedMesh && o.name === 'cat_bones')[0];
const instStone = walkCollect(cat.group, (o) => o.isInstancedMesh && o.name === 'cat_stone_blocks')[0];
const instRubble = walkCollect(cat.group, (o) => o.isInstancedMesh && o.name === 'cat_rubble')[0];
check('prison bars instanced (>= 45 bars)', instBars && instBars.count >= 45);
check('skulls instanced (>= 60 skulls: niches+cells)', instSkulls && instSkulls.count >= 60);
check('bones instanced (>= 25)', instBones && instBones.count >= 25);
check('stone blocks instanced (pillars+piers+sarcophagi+dais)', instStone && instStone.count >= 60);
check('rubble instanced', instRubble && instRubble.count >= 40);
check('prison cell arches (5 torus)', walkCollect(cat.group, (o) => o.isMesh && o.geometry.type === 'Torus').length >= 5);
check('cool shafts (2 open cylinders)', walkCollect(cat.group, (o) => o.name && o.name.startsWith('cat_cool_shaft_')).length === 2);
check('broken arch group', !!walkCollect(cat.group, (o) => o.name === 'cat_broken_arch')[0]);
check('broken columns 3 + fallen drums 3', walkCollect(cat.group, (o) => o.name && o.name.startsWith('cat_broken_column_')).length === 3 && walkCollect(cat.group, (o) => o.name && o.name.startsWith('cat_fallen_drum_')).length === 3);
check('puddle reflection overlay plane (1:1 transparent)', (() => { const m = walkCollect(cat.group, (o) => o.name === 'cat_puddle_overlay')[0]; return m && m.material.transparent === true && m.material.depthWrite === false && m.material.map === cat.textures.puddleOverlay && cat.textures.puddleOverlay.repeat.x === 1 && cat.textures.puddleOverlay.image.width === 1024 && (cat.textures.puddleOverlay.image._ops.ellipse || 0) >= 50; })());

// update 결정론·안전성
const li0 = catTorchLights[0];
const i0 = li0.intensity;
cat.update(0.37);
const i1 = li0.intensity;
check('catacomb update flickers deterministically', Number.isFinite(i1) && i1 !== i0);
cat.update(0.37 + 100.0);
cat.update(NaN); cat.update(-5); cat.update(Infinity);
check('catacomb update ignores NaN/negative', Number.isFinite(li0.intensity));
const sy0 = walkCollect(cat.group, (o) => o.isSprite)[0].scale.x;
cat.update(1.234); cat.update(1.234);
check('catacomb sprite scale stays finite', Number.isFinite(sy0) && Number.isFinite(walkCollect(cat.group, (o) => o.isSprite)[0].scale.x));

/* ════════════════ 7. buildCatacombProps (mobile) ════════════════ */
{
  const docM = makeFakeDocument();
  const s1 = { geo: created.geo.length, mat: created.mat.length, tex: created.tex.length };
  const mob = buildCatacombProps(THREE, { quality: 'mobile', seed: 4501, document: docM });
  const mobRes = { geo: created.geo.slice(s1.geo), mat: created.mat.slice(s1.mat), tex: created.tex.slice(s1.tex) };
  check('mobile floor textures 512', mob.textures.floorAlbedo.image.width === 512 && mob.textures.floorBump.image.width === 512 && mob.textures.floorRough.image.width === 512);
  check('mobile uses fewer point lights', walkCollect(mob.group, (o) => o.isPointLight).length < catPointLights.length);
  check('mobile lighter budget', mob.stats.meshes <= cat.stats.meshes && mob.stats.triangles <= cat.stats.triangles);
  check('mobile dispose once', (() => { const r = mob.dispose(); return mobRes.geo.every((g) => g.disposeCount === 1) && mobRes.mat.every((m) => m.disposeCount === 1) && mobRes.tex.every((t) => t.disposeCount === 1) && r.disposed === true; })());
}

/* ════════════════ 8. buildBossSanctumProps (high) ════════════════ */
const s2 = { geo: created.geo.length, mat: created.mat.length, tex: created.tex.length };
const docS = makeFakeDocument();
const snc = buildBossSanctumProps(THREE, { quality: 'high', seed: 4502, document: docS });
const sncRes = { geo: created.geo.slice(s2.geo), mat: created.mat.slice(s2.mat), tex: created.tex.slice(s2.tex) };
const S = snc.textures;
check('sanctum handle shape', snc && snc.group && snc.parts && typeof snc.update === 'function' && typeof snc.dispose === 'function');
check('sanctum stats tracked', snc.stats.geometries === sncRes.geo.length && snc.stats.materials === sncRes.mat.length && snc.stats.textures === sncRes.tex.length);
check('sanctum obsidian PBR textures 1024', S.floorAlbedo.image.width === 1024 && S.floorBump.image.width === 1024 && S.floorRough.image.width === 1024);
check('sanctum floor material map+bumpMap+roughnessMap', snc.materials.floor.map === S.floorAlbedo && snc.materials.floor.bumpMap === S.floorBump && snc.materials.floor.roughnessMap === S.floorRough);
const obsStats = pixelStats(S.floorAlbedo.image._lastImage);
check('obsidian floor is dark polished (mean < 80)', obsStats.mean < 80 && obsStats.max > 60);
const obsRough = pixelStats(S.floorRough.image._lastImage);
check('obsidian roughness wet-polished range', obsRough.min < 50 && obsRough.max > 150);

// 룬 마법진
check('rune circle 1024 texture exists', S.rune && S.rune.image.width === 1024 && S.rune.image.height === 1024);
check('rune circle drawn as vector glow (many segments, multi-pass strokes)', (S.rune.image._ops.lineTo || 0) > 1200 && (S.rune.image._ops.stroke || 0) >= 8 && (S.rune.image._ops.createRadialGradient || 0) >= 2);
const runeMeshes = walkCollect(snc.group, (o) => o.name === 'snc_rune_circle');
check('rune circle mesh (additive, transparent, no depthWrite)', runeMeshes.length === 1 && runeMeshes[0].material === snc.materials.rune && snc.materials.rune.transparent === true && snc.materials.rune.blending === 2 && snc.materials.rune.depthWrite === false);
check('rune circle geometry radius = layout 14.5', Math.abs(runeMeshes[0].geometry.parameters.radius - 14.5) < 0.01);
check('rune halo plane present', !!walkCollect(snc.group, (o) => o.name === 'snc_rune_halo')[0]);
check('rune red point light present', walkCollect(snc.group, (o) => o.isPointLight && o.color === 0xff2f18).length === 1);

// 용암 균열 셰이더
const crackMeshes = walkCollect(snc.group, (o) => o.name && o.name.startsWith('snc_lava_crack_'));
check('12 lava crack ribbon meshes', crackMeshes.length === 12);
check('crack ribbons have position+uv+index', crackMeshes.every((m) => m.geometry.attributes.position && m.geometry.attributes.uv && m.geometry.index));
check('crack ribbons use ShaderMaterial', crackMeshes.every((m) => m.material === snc.materials.crack && m.material.type === 'ShaderMaterial'));
{
  const u = snc.materials.crack.uniforms;
  check('crack shader uniforms', u && u.uTime && u.uCore && u.uEdge && u.uIntensity && typeof u.uTime.value === 'number');
  check('crack shader code uses uTime + additive', /uTime/.test(snc.materials.crack.fragmentShader) && snc.materials.crack.vertexShader.includes('projectionMatrix') && snc.materials.crack.blending === 2);
  // 리본 정점 y 가 단상 위/바닥 높이를 따라간다 (all finite)
  const pos = crackMeshes[0].geometry.attributes.position.array;
  let allFinite = true; let yMin = Infinity; let yMax = -Infinity;
  for (let i = 0; i < pos.length; i += 1) { if (!Number.isFinite(pos[i])) allFinite = false; }
  for (let i = 1; i < pos.length; i += 3) { yMin = Math.min(yMin, pos[i]); yMax = Math.max(yMax, pos[i]); }
  check('crack ribbon vertices finite and drape dais→floor', allFinite && yMin >= 0 && yMax > yMin);
}

// 4모서리 화로
const sncPointLights = walkCollect(snc.group, (o) => o.isPointLight);
const brazierLights = sncPointLights.filter((l) => l.color === 0xff5a22);
check('sanctum 4 red brazier point lights', brazierLights.length === 4);
check('brazier lights at 4 distinct corners', new Set(brazierLights.map((l) => (l.position.x > 0 ? 'e' : 'w') + (l.position.z > 0 ? 's' : 'n'))).size === 4);
check('brazier ember Points x4', walkCollect(snc.group, (o) => o.isPoints).length === 4);
const sparkPts = walkCollect(snc.group, (o) => o.isPoints)[0];
check('spark geometry has position attr', sparkPts.geometry.attributes.position && sparkPts.geometry.attributes.position.count >= 14);
check('sanctum red flame sprites >= 16 + glows', walkCollect(snc.group, (o) => o.isSprite && o.material === snc.materials.flameRed).length >= 16 && walkCollect(snc.group, (o) => o.isSprite && o.material === snc.materials.glowRed).length >= 4);
check('sanctum mist sprites 10', walkCollect(snc.group, (o) => o.name && o.name.startsWith('snc_mist_')).length === 10);
check('sanctum global lights (ambient+hemi+key+rim)', walkCollect(snc.group, (o) => o.isLight).length === sncPointLights.length + 4);

// 부서진 고대 석상 파편
check('statue head + giant hand groups', !!walkCollect(snc.group, (o) => o.name === 'v45_statue_head')[0] && !!walkCollect(snc.group, (o) => o.name === 'v45_giant_hand')[0]);
const headGroup = walkCollect(snc.group, (o) => o.name === 'v45_statue_head')[0];
check('statue head built from >= 15 parts (eyes hollow)', headGroup.children.length >= 15 && headGroup.children.some((m) => m.material === snc.materials.void));
check('8 columns built', walkCollect(snc.group, (o) => o.name && o.name.startsWith('snc_column_')).length === 8);
check('ruined gothic arch group with tracery', (() => { const g = walkCollect(snc.group, (o) => o.name === 'snc_ruined_arch')[0]; return g && g.children.filter((m) => m.geometry && m.geometry.type === 'Torus').length >= 2; })());
check('sanctum 4 giant brazier bowls + pedestal blocks instanced', walkCollect(snc.group, (o) => o.name && o.name.startsWith('snc_brazier_bowl_')).length === 4);
check('fallen drums 5', walkCollect(snc.group, (o) => o.name && o.name.startsWith('snc_fallen_drum_')).length === 5);
check('rubble instanced', walkCollect(snc.group, (o) => o.isInstancedMesh && o.name === 'snc_rubble')[0].count >= 60);
check('dais steps + rim + floor', !!walkCollect(snc.group, (o) => o.name === 'snc_dais_step')[0] && !!walkCollect(snc.group, (o) => o.name === 'snc_dais_plaza')[0] && !!walkCollect(snc.group, (o) => o.name === 'snc_dais_rim')[0]);

// update
const rl = walkCollect(snc.group, (o) => o.isPointLight && o.color === 0xff2f18)[0];
snc.update(2.5);
check('sanctum update drives crack uTime', snc.materials.crack.uniforms.uTime.value === 2.5);
check('sanctum update pulses rune opacity/light', snc.materials.rune.opacity > 0.6 && snc.materials.rune.opacity <= 1 && Number.isFinite(rl.intensity));
{
  const arr = sparkPts.geometry.attributes.position.array;
  let ok = true;
  for (let i = 0; i < arr.length; i += 1) if (!Number.isFinite(arr[i])) ok = false;
  check('sanctum spark positions finite after update', ok && sparkPts.geometry.attributes.position.needsUpdate === true);
  // 스파크가 실제로 상승했는지 (y 최대 > base)
  let maxY = -Infinity;
  for (let i = 1; i < arr.length; i += 3) maxY = Math.max(maxY, arr[i]);
  check('sanctum sparks rise above brazier', maxY > 4);
}
snc.update(NaN); snc.update(-1); snc.update(Infinity);
check('sanctum update ignores invalid t', snc.materials.crack.uniforms.uTime.value === 2.5);
check('sanctum brazier flicker changes intensity', (() => { const l = brazierLights[0]; const a = l.intensity; snc.update(3.3); return l.intensity !== a && Number.isFinite(l.intensity); })());

/* ════════════════ 9. 결정론(시드) ════════════════ */
{
  const dA = makeFakeDocument();
  const sA = { geo: created.geo.length, mat: created.mat.length, tex: created.tex.length };
  const hA = buildCatacombProps(THREE, { document: dA });
  const resA = { geo: created.geo.slice(sA.geo), mat: created.mat.slice(sA.mat), tex: created.tex.slice(sA.tex) };
  const sumA = checksum(hA.textures.floorAlbedo.image._lastImage.data);
  const sumAr = checksum(hA.textures.floorRough.image._lastImage.data);
  const obstA = JSON.stringify(hA.obstacles);
  const dA2 = makeFakeDocument();
  const hA2 = buildCatacombProps(THREE, { document: dA2 });
  const hA2Res = { geo: created.geo.slice(-resA.geo.length), mat: created.mat.slice(-resA.mat.length), tex: created.tex.slice(-resA.tex.length) };
  check('same seed -> identical floor albedo pixels', checksum(hA2.textures.floorAlbedo.image._lastImage.data) === sumA);
  check('same seed -> identical roughness puddle map', checksum(hA2.textures.floorRough.image._lastImage.data) === sumAr);
  check('same seed -> identical stats/obstacles', hA.stats.triangles === hA2.stats.triangles && JSON.stringify(hA2.obstacles) === obstA);
  const dB = makeFakeDocument();
  const hB = buildCatacombProps(THREE, { seed: 9999, document: dB });
  check('different seed -> different texture', checksum(hB.textures.floorAlbedo.image._lastImage.data) !== sumA);
  const dS2 = makeFakeDocument();
  const hS2 = buildBossSanctumProps(THREE, { document: dS2 });
  check('sanctum same seed deterministic stats', hS2.stats.triangles === snc.stats.triangles && hS2.stats.meshes === snc.stats.meshes);
  hA.dispose(); hA2.dispose(); hB.dispose(); hS2.dispose();
  check('determinism handles dispose cleanly', resA.geo.every((g) => g.disposeCount === 1) && resA.tex.every((t) => t.disposeCount === 1));
}

/* ════════════════ 10. dispose(): 모든 자원 각 1회 해제 · 멱등 ════════════════ */
{
  const before = catRes.geo.filter((g) => g.disposeCount > 0).length + catRes.mat.filter((m) => m.disposeCount > 0).length + catRes.tex.filter((t) => t.disposeCount > 0).length;
  check('catacomb resources not disposed before dispose()', before === 0);
  const rep = cat.dispose();
  check('catacomb dispose report counts', rep.disposed === true && rep.geometries === catRes.geo.length && rep.materials === catRes.mat.length && rep.textures === catRes.tex.length);
  check('catacomb every geometry disposed exactly once', catRes.geo.every((g) => g.disposeCount === 1));
  check('catacomb every material disposed exactly once', catRes.mat.every((m) => m.disposeCount === 1));
  check('catacomb every texture disposed exactly once', catRes.tex.every((t) => t.disposeCount === 1));
  check('catacomb group emptied', cat.group.children.length === 0 && cat.group.traverse((o) => { if (o !== cat.group) throw new Error('child remains'); }) === undefined);
  const rep2 = cat.dispose();
  check('catacomb dispose idempotent (2nd call no-op)', rep2 === rep && catRes.geo.every((g) => g.disposeCount === 1) && catRes.mat.every((m) => m.disposeCount === 1) && catRes.tex.every((t) => t.disposeCount === 1));
  check('catacomb isDisposed flag', cat.isDisposed() === true);
  let threw = false;
  try { cat.update(5.5); } catch { threw = true; }
  check('catacomb update after dispose is safe no-op', threw === false);
}
{
  const rep = snc.dispose();
  check('sanctum dispose report counts', rep.disposed === true && rep.geometries === sncRes.geo.length && rep.materials === sncRes.mat.length && rep.textures === sncRes.tex.length);
  check('sanctum every geometry disposed exactly once', sncRes.geo.every((g) => g.disposeCount === 1));
  check('sanctum every material disposed exactly once', sncRes.mat.every((m) => m.disposeCount === 1));
  check('sanctum every texture disposed exactly once', sncRes.tex.every((t) => t.disposeCount === 1));
  check('sanctum group emptied', snc.group.children.length === 0);
  const rep2 = snc.dispose();
  check('sanctum dispose idempotent', rep2 === rep && sncRes.tex.every((t) => t.disposeCount === 1));
  check('sanctum isDisposed flag', snc.isDisposed() === true);
}

/* ════════════════ 11. fail-closed 입력 검증 ════════════════ */
{
  const snap = { geo: created.geo.length, mat: created.mat.length, tex: created.tex.length };
  throwsType(() => buildCatacombProps(null), TypeError, 'rejects null THREE');
  throwsType(() => buildCatacombProps({}), TypeError, 'rejects incomplete THREE');
  throwsType(() => buildCatacombProps(THREE, 'x'), TypeError, 'rejects non-object opts');
  throwsType(() => buildCatacombProps(THREE, { quality: 'ultra', document: doc }), RangeError, 'rejects unknown quality');
  throwsType(() => buildCatacombProps(THREE, { bounds: { x: 10, z: 10 }, document: doc }), RangeError, 'rejects bounds below 1.5× legacy');
  throwsType(() => buildCatacombProps(THREE, { bounds: { x: 100, z: 100 }, document: doc }), RangeError, 'rejects oversized bounds');
  throwsType(() => buildCatacombProps(THREE, { seed: -1, document: doc }), RangeError, 'rejects negative seed');
  throwsType(() => buildCatacombProps(THREE, { seed: 1.5, document: doc }), RangeError, 'rejects fractional seed');
  throwsType(() => buildCatacombProps(THREE, { cheat: true, document: doc }), TypeError, 'rejects unknown option');
  throwsType(() => buildCatacombProps(THREE, JSON.parse('{"__proto__":{"document":1}}')), TypeError, 'rejects polluted __proto__ option');
  throwsType(() => buildCatacombProps(THREE, { document: {} }), TypeError, 'rejects non-document opts.document');
  throwsType(() => buildCatacombProps(THREE, { quality: 'high' }), TypeError, 'rejects missing document in Node');
  throwsType(() => buildBossSanctumProps(null), TypeError, 'sanctum rejects null THREE');
  throwsType(() => buildBossSanctumProps(THREE, { bounds: { x: 20, z: 20 }, document: doc }), RangeError, 'sanctum rejects tiny bounds');
  check('failed builds leak no resources', created.geo.length === snap.geo && created.mat.length === snap.mat && created.tex.length === snap.tex);
}

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
