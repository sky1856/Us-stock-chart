// world3d.js — 100% Three.js 대륙 디오라마. 바다·산맥·강·도로·석교·5도시 랜드마크,
// 실제로 걷는 주민과 굴러가는 마차, 밤의 등불과 황동 천구(블룸). 네온 금지.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const CITY_POS = {
  arden: { x: 0, z: -12, name: '아르덴 성' },
  saltmier: { x: -27, z: -4, name: '살트미어' },
  velkar: { x: 18, z: -11, name: '벨카르' },
  miren: { x: -5, z: 16, name: '뮈렌' },
  castel: { x: 28, z: 15, name: '카스텔 로쉬' },
};

const ROAD_PAIRS = [
  ['arden', 'saltmier', -6],
  ['arden', 'velkar', 5],
  ['arden', 'miren', 4],
  ['saltmier', 'miren', -5],
  ['velkar', 'castel', 6],
  ['miren', 'castel', -5],
];

const C = {
  ink: 0x14100c,
  stone: 0x6c6455,
  stoneDark: 0x4a4237,
  plaster: 0xd9c7a6,
  plasterDark: 0xb9a789,
  wood: 0x5b3e27,
  woodDark: 0x39291c,
  roof: 0x7a3226,
  roofDark: 0x4c231c,
  brass: 0xb08a4a,
  silver: 0xc9c6bf,
  window: 0xffc07a,
  water: 0x16211f,
  grass: 0x33301f,
  soil: 0x2a261c,
  rock: 0x4f4a40,
  snow: 0xb9b7ae,
};

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function rawHeight(x, z) {
  const r = Math.hypot(x * 0.94, z);
  const falloff = 1 - smooth(24, 35, r);
  const hills = Math.sin(x * 0.17 + 1.3) * 0.85 + Math.cos(z * 0.21 - 0.4) * 0.7 + Math.sin((x + z) * 0.09) * 0.5;
  const ridge = Math.max(0, Math.sin(x * 0.42 + 0.6) * Math.cos(z * 0.36 + 1.1)) * 2.6;
  return (1.9 + hills + ridge) * falloff - 0.9;
}

const CITY_LEVEL = {};
for (const [id, p] of Object.entries(CITY_POS)) CITY_LEVEL[id] = Math.max(0.25, rawHeight(p.x, p.z) + 0.15);

function heightAt(x, z) {
  let h = rawHeight(x, z);
  for (const [id, p] of Object.entries(CITY_POS)) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < 7) {
      const t = 1 - smooth(3.2, 7, d);
      h = h * (1 - t) + CITY_LEVEL[id] * t;
    }
  }
  return h;
}

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.04, ...opts });
const emis = (color, intensity = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.5 });

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}
function cyl(rt, rb, h, m, seg = 10) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
}
function cone(r, h, m, seg = 8) {
  return new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m);
}

function makePerson(cloak = 0x3b3430, opts = {}) {
  const g = new THREE.Group();
  const skin = mat(0xc9a98a, { roughness: 0.9 });
  const cloth = mat(cloak, { roughness: 0.95 });
  const dark = mat(0x241d18, { roughness: 1 });
  const body = box(0.26, 0.4, 0.18, cloth, 0, 0.52, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), skin);
  head.position.y = 0.8;
  const hood = cone(0.13, 0.18, dark, 7);
  hood.position.y = 0.86;
  const armL = box(0.06, 0.3, 0.06, cloth, -0.16, 0.52, 0);
  const armR = box(0.06, 0.3, 0.06, cloth, 0.16, 0.52, 0);
  armL.geometry.translate(0, -0.15, 0); armL.position.y = 0.68;
  armR.geometry.translate(0, -0.15, 0); armR.position.y = 0.68;
  const legL = box(0.08, 0.36, 0.08, dark, -0.07, 0.18, 0);
  const legR = box(0.08, 0.36, 0.08, dark, 0.07, 0.18, 0);
  legL.geometry.translate(0, -0.18, 0); legL.position.y = 0.36;
  legR.geometry.translate(0, -0.18, 0); legR.position.y = 0.36;
  g.add(body, head, hood, armL, armR, legL, legR);
  if (opts.spear) {
    const sp = box(0.025, 1.05, 0.025, mat(0x8c8a84, { metalness: 0.5, roughness: 0.4 }), 0.24, 0.55, 0);
    g.add(sp);
  }
  if (opts.sack) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mat(0x8b7a5c, { roughness: 1 }));
    s.position.set(0.2, 0.5, 0.02);
    s.scale.set(1, 0.9, 0.8);
    g.add(s);
  }
  g.userData.parts = { legL, legR, armL, armR, body, head };
  return g;
}

export function createWorld(canvas, { reducedMotion = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setClearColor(C.ink, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x100d0a, 0.0062);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.05).texture;
  scene.environmentIntensity = 0.28;

  // ── 빛: 달빛 하나 + 도시 등불
  scene.add(new THREE.HemisphereLight(0x4a5c68, 0x1a1510, 1.15));
  const moonLight = new THREE.DirectionalLight(0xb5c9d8, 1.85);
  moonLight.position.set(-26, 34, 18);
  scene.add(moonLight);
  const fill = new THREE.DirectionalLight(0x6d5a42, 0.5);
  fill.position.set(20, 10, -24);
  scene.add(fill);

  // ── 하늘: 그라디언트 돔 + 별 + 달
  const skyGeo = new THREE.SphereGeometry(160, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x0a0b10) },
      mid: { value: new THREE.Color(0x241a15) },
      bot: { value: new THREE.Color(0x4a2f1e) },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
      void main(){ float h = normalize(vP).y; vec3 c = mix(bot, mid, smoothstep(-0.1,0.22,h)); c = mix(c, top, smoothstep(0.18,0.75,h)); gl_FragColor = vec4(c,1.0); }`,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  const starGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(1 - Math.random() * 0.82);
    const r = 120;
    sp[i * 3] = r * Math.sin(ph) * Math.cos(th);
    sp[i * 3 + 1] = r * Math.cos(ph) + 8;
    sp[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfcabb, size: 0.42, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false })));

  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 16), emis(0xdfe3df, 1.25));
  moon.position.set(-52, 46, 62);
  scene.add(moon);

  // ── 바다
  const seaGeo = new THREE.PlaneGeometry(260, 260, 48, 48);
  seaGeo.rotateX(-Math.PI / 2);
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x16282b, roughness: 0.26, metalness: 0.55, transparent: true, opacity: 0.97 });
  const sea = new THREE.Mesh(seaGeo, seaMat);
  sea.position.y = -0.55;
  scene.add(sea);
  const seaBase = seaGeo.attributes.position.array.slice();

  // ── 대륙 지형
  const tGeo = new THREE.PlaneGeometry(76, 76, 110, 110);
  tGeo.rotateX(-Math.PI / 2);
  const pos = tGeo.attributes.position;
  const colors = [];
  const cSand = new THREE.Color(0xa08b62), cGrass = new THREE.Color(0x464428), cRock = new THREE.Color(0x6a6252), cDark = new THREE.Color(0x241f18);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const col = new THREE.Color();
    if (h < 0.25) col.copy(cSand);
    else if (h < 2.2) col.copy(cGrass).lerp(cSand, 1 - smooth(0.25, 1.1, h));
    else col.copy(cGrass).lerp(cRock, smooth(2.2, 4.5, h));
    if (h < -0.1) col.copy(cDark);
    const n = 0.92 + Math.random() * 0.16;
    colors.push(col.r * n, col.g * n, col.b * n);
  }
  tGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  tGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(tGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true }));
  scene.add(terrain);

  // ── 강 (뮈렌 → 서해)
  const riverCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5, 0, 15), new THREE.Vector3(-9, 0, 20), new THREE.Vector3(-14, 0, 26), new THREE.Vector3(-19, 0, 33),
  ].map((v) => new THREE.Vector3(v.x, heightAt(v.x, v.z) + 0.05, v.z)));
  const river = new THREE.Mesh(
    new THREE.TubeGeometry(riverCurve, 40, 0.62, 6, false),
    new THREE.MeshStandardMaterial({ color: 0x1d3234, roughness: 0.2, metalness: 0.55 })
  );
  river.scale.y = 0.35;
  scene.add(river);

  // ── 산맥 (능선)
  const rockMat = mat(C.rock, { roughness: 1, flatShading: true });
  const snowMat = mat(C.snow, { roughness: 0.9, flatShading: true });
  const mountainSpots = [
    [13, -24, 6.4], [21, -26, 5.2], [3, -27, 7.2], [-9, -25, 4.8],
    [27, -4, 5.6], [29, 6, 4.4], [-27, 9, 5.0], [-25, -15, 5.4], [11, 26, 5.2], [-15, 28, 4.2],
  ];
  for (const [x, z, h] of mountainSpots) {
    const base = heightAt(x, z);
    const m = new THREE.Mesh(new THREE.ConeGeometry(h * 0.58, h, 7), rockMat);
    m.position.set(x, base + h / 2 - 0.3, z);
    m.rotation.y = Math.random() * Math.PI;
    m.scale.set(1.15 + Math.random() * 0.25, 1, 0.9 + Math.random() * 0.2);
    scene.add(m);
    if (h > 6.8) {
      const cap = cone(h * 0.26, h * 0.3, snowMat, 6);
      cap.position.set(x, base + h - h * 0.16, z);
      cap.scale.x = 1.15;
      scene.add(cap);
    }
  }

  // ── 소나무 (인스턴스)
  const treeGeo = new THREE.ConeGeometry(0.55, 1.9, 6);
  treeGeo.translate(0, 0.95, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.5, 5);
  trunkGeo.translate(0, 0.25, 0);
  const treeMat = mat(0x28311f, { roughness: 1, flatShading: true });
  const trunkMat = mat(0x2a2018, { roughness: 1 });
  const treePositions = [];
  let guard = 0;
  while (treePositions.length < 90 && guard++ < 900) {
    const x = (Math.random() - 0.5) * 62;
    const z = (Math.random() - 0.5) * 62;
    const h = heightAt(x, z);
    if (h < 0.8 || h > 4.4) continue;
    if (Object.values(CITY_POS).some((p) => Math.hypot(p.x - x, p.z - z) < 8)) continue;
    if (riverCurve.getPoints(20).some((p) => Math.hypot(p.x - x, p.z - z) < 3)) continue;
    treePositions.push([x, h, z]);
  }
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, treePositions.length);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  const dummy = new THREE.Object3D();
  treePositions.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    const s = 0.8 + Math.random() * 0.6;
    dummy.scale.set(s, s, s);
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
    trunks.setMatrixAt(i, dummy.matrix);
  });
  scene.add(trees, trunks);

  // ── 밭과 바위 (대륙에 결을 준다)
  const fieldMats = [mat(0x4e4a24, { roughness: 1 }), mat(0x5a4f28, { roughness: 1 }), mat(0x3f4526, { roughness: 1 })];
  for (const [id, p] of Object.entries(CITY_POS)) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const d = 6.4 + (i % 2) * 1.4;
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      const h = heightAt(x, z);
      if (h < 0.5) continue;
      const f = box(2.6, 0.06, 1.6, fieldMats[i % 3], x, h + 0.03, z);
      f.rotation.y = -a + (i % 2) * 0.3;
      scene.add(f);
    }
  }
  const rockGeo = new THREE.DodecahedronGeometry(0.55, 0);
  const rockMat2 = mat(0x5d5648, { roughness: 1, flatShading: true });
  for (let i = 0; i < 40; i++) {
    const x = (Math.random() - 0.5) * 60, z = (Math.random() - 0.5) * 60;
    const h = heightAt(x, z);
    if (h < 0.5) continue;
    if (Object.values(CITY_POS).some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
    const r = new THREE.Mesh(rockGeo, rockMat2);
    r.position.set(x, h + 0.1, z);
    const sc = 0.5 + Math.random() * 1.1;
    r.scale.set(sc, sc * (0.5 + Math.random() * 0.6), sc);
    r.rotation.set(Math.random(), Math.random(), Math.random());
    scene.add(r);
  }

  // ── 도로 (튜브) + 경로 커브
  const roadMat = mat(0x5c4d3a, { roughness: 1 });
  const routeCurves = {};
  function makeRoute(a, b, bend) {
    const A = CITY_POS[a], Bc = CITY_POS[b];
    const dx = Bc.x - A.x, dz = Bc.z - A.z;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    // 성문 밖에서 출발해 성문 앞에 도착한다(도시 안을 가로지르지 않는다)
    const sx = A.x + ux * 5.3, sz = A.z + uz * 5.3;
    const ex = Bc.x - ux * 5.3, ez = Bc.z - uz * 5.3;
    const mx = (sx + ex) / 2 - uz * bend;
    const mz = (sz + ez) / 2 + ux * bend;
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * mx + t * t * ex;
      const z = (1 - t) * (1 - t) * sz + 2 * (1 - t) * t * mz + t * t * ez;
      pts.push(new THREE.Vector3(x, heightAt(x, z) + 0.12, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 44, 0.23, 5, false), roadMat);
    scene.add(tube);
    return curve;
  }
  for (const [a, b, bend] of ROAD_PAIRS) {
    routeCurves[a + '>' + b] = makeRoute(a, b, bend);
    routeCurves[b + '>' + a] = makeRoute(b, a, -bend);
  }

  // ── 석교 (뮈렌–살트미어 길이 강을 건너는 곳)
  const bridge = new THREE.Group();
  const bridgePt = riverCurve.getPointAt(0.42);
  bridge.position.set(bridgePt.x - 1.5, heightAt(bridgePt.x, bridgePt.z) + 0.1, bridgePt.z);
  bridge.rotation.y = -0.5;
  const deck = box(5.2, 0.22, 1.7, mat(C.stone, { roughness: 1 }), 0, 0.42, 0);
  bridge.add(deck);
  for (const s of [-1, 1]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 6, 14, Math.PI), mat(C.stone, { roughness: 1 }));
    arch.position.set(s * 1.25, 0.4, 0);
    arch.rotation.z = Math.PI;
    bridge.add(arch);
  }
  for (let i = -2; i <= 2; i++) bridge.add(box(0.2, 0.5, 0.2, mat(C.stoneDark), i * 2, 0.72, 0.78));
  scene.add(bridge);

  // ── 도시 팩토리
  const cities = {};
  const cityGroups = {};
  const walkers = [];
  const lamps = [];
  const animated = [];

  function addHouse(g, x, z, w = 1.2, h = 1, d = 1.1, plaster = C.plaster) {
    const bodyM = mat(plaster, { roughness: 0.95 });
    const body = box(w, h, d, bodyM, x, h / 2, z);
    g.add(body);
    const roof = cone(Math.max(w, d) * 0.8, h * 0.75, mat(C.roofDark, { roughness: 0.95, flatShading: true }), 4);
    roof.position.set(x, h + h * 0.34, z);
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    const win = box(w * 0.22, h * 0.26, 0.02, emis(C.window, 1.1), x + w * 0.2, h * 0.55, z + d / 2 + 0.01);
    g.add(win);
    return body;
  }

  function pad(id) {
    const p = CITY_POS[id];
    const g = new THREE.Group();
    g.position.set(p.x, CITY_LEVEL[id] + 0.42, p.z);
    const base = cyl(4.6, 5.2, 0.42, mat(C.stoneDark, { roughness: 1 }), 28);
    base.position.y = -0.28;
    g.add(base);
    const top = cyl(4.35, 4.35, 0.12, mat(0x3a3327, { roughness: 1 }), 28);
    top.position.y = -0.06;
    g.add(top);
    // 성벽 조각 (문이 될 틈을 남긴다)
    for (let i = 0; i < 12; i++) {
      if (i % 4 === 0) continue;
      const a = (i / 12) * Math.PI * 2;
      const wall = box(2.0, 0.55, 0.2, mat(C.stone, { roughness: 1 }), Math.cos(a) * 4.15, 0.28, Math.sin(a) * 4.15);
      wall.rotation.y = -a + Math.PI / 2;
      g.add(wall);
    }
    // 깃대
    for (const [bx, bz] of [[-3.9, 0], [3.9, 0]]) {
      g.add(box(0.06, 2.4, 0.06, mat(C.woodDark), bx, 1.2, bz));
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36), new THREE.MeshStandardMaterial({ color: 0x8c2b22, roughness: 0.9, side: THREE.DoubleSide }));
      cloth.position.set(bx + 0.3, 2.2, bz);
      g.add(cloth);
      animated.push({ kind: 'banner', obj: cloth });
    }
    scene.add(g);
    return g;
  }

  function addLamp(g, x, z, color = 0xffb066, intensity = 7) {
    const l = new THREE.PointLight(color, intensity * 1.7, 14, 2);
    l.position.set(x, 2.2, z);
    g.add(l);
    lamps.push(l);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), emis(0xffd9a0, 2.0));
    bulb.position.set(x, 1.9, z);
    g.add(bulb);
    g.add(box(0.07, 1.9, 0.07, mat(C.woodDark), x, 0.95, z));
  }

  function walker(g, radius, speed, phase, color, y = 0.3) {
    const person = makePerson(color, { sack: Math.random() > 0.6 });
    person.position.y = 0.02;
    person.scale.setScalar(1.2);
    g.add(person);
    walkers.push({ obj: person, radius, speed, phase, y, kind: 'orbit' });
    return person;
  }

  // ① 아르덴 성 — 성채 · 탑 4 · 성벽 · 깃발
  {
    const g = pad('arden');
    const keep = box(2.6, 3.2, 2.6, mat(C.stone), 0, 1.9, 0);
    g.add(keep);
    const keepTop = box(2.9, 0.25, 2.9, mat(C.stoneDark), 0, 3.55, 0);
    g.add(keepTop);
    const keepRoof = cone(2.05, 1.2, mat(C.roofDark, { flatShading: true }), 4);
    keepRoof.position.set(0, 4.3, 0);
    keepRoof.rotation.y = Math.PI / 4;
    g.add(keepRoof);
    for (const [sx, sz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
      const t = cyl(0.42, 0.5, 2.6, mat(C.stone), 8);
      t.position.set(sx, 1.55, sz);
      g.add(t);
      const roof = cone(0.6, 0.9, mat(C.roof, { flatShading: true }), 8);
      roof.position.set(sx, 3.3, sz);
      g.add(roof);
    }
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.2), new THREE.MeshStandardMaterial({ color: 0x8c2b22, roughness: 0.9, side: THREE.DoubleSide }));
    banner.position.set(0, 2.4, 1.35);
    g.add(banner);
    animated.push({ kind: 'banner', obj: banner });
    addHouse(g, -3.1, 1.9, 1.3, 0.9, 1.2);
    addHouse(g, 3.0, 2.4, 1.1, 0.8, 1.0);
    addHouse(g, 2.9, -2.2, 1.2, 0.9, 1.1);
    addLamp(g, -2.3, -2.6);
    walker(g, 3.3, 0.32, 0.4, 0x3c4652);
    walker(g, 2.4, 0.45, 2.2, 0x54402f);
    walker(g, 3.8, 0.22, 4.4, 0x2e3830);
    cityGroups.arden = g;
  }

  // ② 살트미어 — 등대 · 부두 · 배 · 소금 자루
  {
    const g = pad('saltmier');
    const lh = cyl(0.45, 0.75, 3.6, mat(0xd9d2c2, { roughness: 0.95 }), 12);
    lh.position.set(-2.4, 2.0, -1.2);
    g.add(lh);
    const cap = cyl(0.7, 0.7, 0.18, mat(C.stoneDark), 12);
    cap.position.set(-2.4, 3.9, -1.2);
    g.add(cap);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), emis(0xffd9a0, 2.1));
    lamp.position.set(-2.4, 4.15, -1.2);
    g.add(lamp);
    const beamPivot = new THREE.Group();
    beamPivot.position.set(-2.4, 4.15, -1.2);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.5, 9, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc891, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 4.2;
    beamPivot.add(beam);
    g.add(beamPivot);
    animated.push({ kind: 'beam', obj: beamPivot });
    addLamp(g, -2.4, -1.2, 0xffc891, 5);
    for (let i = 0; i < 5; i++) g.add(box(0.28, 0.28, 0.34, mat(0xe6d6b4, { roughness: 1 }), 1.2 + (i % 3) * 0.4, 0.42 + Math.floor(i / 3) * 0.32, 1.6));
    addHouse(g, 1.5, -1.8, 1.5, 1.0, 1.2, 0xcfc5ae);
    addHouse(g, 2.9, 0.9, 1.0, 0.85, 1.0, 0xbfb6a2);
    const pier = box(3.6, 0.12, 1.0, mat(C.wood), 0, 0.34, 3.4);
    g.add(pier);
    for (const bz of [2.0, 4.6]) {
      const boat = new THREE.Group();
      const hull = box(1.5, 0.32, 0.6, mat(C.woodDark), 0, 0.28, 0);
      const mast = box(0.06, 1.3, 0.06, mat(C.woodDark), 0, 1.0, 0);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9), new THREE.MeshStandardMaterial({ color: 0xe4dccb, roughness: 0.95, side: THREE.DoubleSide }));
      sail.position.set(0.1, 1.05, 0);
      boat.add(hull, mast, sail);
      boat.position.set(2.4, 0.4, bz);
      boat.rotation.y = 0.4;
      boat.userData.phase = bz;
      animated.push({ kind: 'boat', obj: boat });
      g.add(boat);
    }
    walker(g, 2.8, 0.3, 1.1, 0x3a4a4a);
    walker(g, 3.6, 0.24, 3.4, 0x51442f);
    cityGroups.saltmier = g;
  }

  // ③ 벨카르 — 광산 입구 · 용광로 · 광차
  {
    const g = pad('velkar');
    const hill = cone(2.2, 2.0, mat(C.rock, { flatShading: true }), 7);
    hill.position.set(-1.6, 1.0, -1.4);
    hill.scale.set(1.3, 0.9, 1.2);
    g.add(hill);
    const mouth = box(0.9, 0.9, 0.12, new THREE.MeshStandardMaterial({ color: 0x0b0908, roughness: 1 }), -1.6, 0.6, -0.35);
    g.add(mouth);
    const smelter = cyl(0.5, 0.7, 2.6, mat(C.stoneDark, { roughness: 1 }), 10);
    smelter.position.set(2.4, 1.55, -1.0);
    g.add(smelter);
    const fire = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), emis(0xff7a2a, 1.2));
    fire.position.set(2.4, 2.95, -1.0);
    g.add(fire);
    const forgeLight = new THREE.PointLight(0xff8a3a, 3.2, 8, 2);
    forgeLight.position.set(2.4, 3.1, -1.0);
    g.add(forgeLight);
    lamps.push(forgeLight);
    animated.push({ kind: 'fire', obj: fire });
    addHouse(g, 0.2, 2.0, 1.2, 0.8, 1.0, 0x8d8272);
    addHouse(g, 2.2, 2.2, 1.0, 0.8, 1.0, 0x8d8272);
    addLamp(g, 0.4, -1.9);
    walker(g, 3.2, 0.28, 0.7, 0x4a3b2c);
    walker(g, 2.2, 0.4, 2.9, 0x3a3128);
    const cart = box(0.7, 0.3, 0.4, mat(C.woodDark), 1.4, 0.45, 1.8);
    g.add(cart);
    cityGroups.velkar = g;
  }

  // ④ 뮈렌 — 풍차 · 곡창 · 물레방아
  {
    const g = pad('miren');
    const mill = cyl(0.55, 0.95, 2.8, mat(0xd6c6a4, { roughness: 0.95 }), 10);
    mill.position.set(-1.8, 1.7, -0.8);
    g.add(mill);
    const capM = cone(0.75, 0.9, mat(C.roofDark, { flatShading: true }), 8);
    capM.position.set(-1.8, 3.45, -0.8);
    g.add(capM);
    const blades = new THREE.Group();
    blades.position.set(-1.8, 3.1, 0.0);
    for (let i = 0; i < 4; i++) {
      const b = box(0.16, 2.1, 0.04, mat(C.plaster, { roughness: 1 }), 0, 0, 0);
      b.geometry.translate(0, 1.05, 0);
      b.rotation.z = (i / 4) * Math.PI * 2;
      blades.add(b);
    }
    g.add(blades);
    animated.push({ kind: 'mill', obj: blades });
    const silo1 = cyl(0.6, 0.6, 1.6, mat(C.plasterDark, { roughness: 1 }), 12);
    silo1.position.set(1.7, 1.05, -1.3);
    g.add(silo1);
    const siloTop = cone(0.68, 0.5, mat(C.roofDark, { flatShading: true }), 10);
    siloTop.position.set(1.7, 2.1, -1.3);
    g.add(siloTop);
    const silo2 = cyl(0.5, 0.5, 1.3, mat(C.plasterDark, { roughness: 1 }), 12);
    silo2.position.set(2.8, 0.9, -0.6);
    g.add(silo2);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.08, 6, 16), mat(C.woodDark));
    wheel.position.set(-2.9, 0.9, 2.2);
    wheel.rotation.y = Math.PI / 2;
    g.add(wheel);
    animated.push({ kind: 'waterwheel', obj: wheel });
    addHouse(g, 0.6, 2.1, 1.3, 0.9, 1.1);
    addHouse(g, 2.6, 2.3, 1.0, 0.8, 1.0);
    addLamp(g, -0.6, 1.6);
    walker(g, 3.4, 0.3, 1.6, 0x4a4230);
    walker(g, 2.5, 0.36, 4.0, 0x3f4a34);
    cityGroups.miren = g;
  }

  // ⑤ 카스텔 로쉬 — 요새 성문 · 항구 · 노점
  {
    const g = pad('castel');
    const wall1 = box(3.4, 1.3, 0.4, mat(C.stone), -1.2, 0.9, -1.6);
    g.add(wall1);
    const wall2 = box(0.4, 1.3, 2.4, mat(C.stone), -2.9, 0.9, -0.4);
    g.add(wall2);
    const gateT = cyl(0.45, 0.5, 1.8, mat(C.stoneDark), 8);
    gateT.position.set(0.6, 1.15, -1.6);
    g.add(gateT);
    const gateRoof = cone(0.62, 0.7, mat(C.roof, { flatShading: true }), 8);
    gateRoof.position.set(0.6, 2.35, -1.6);
    g.add(gateRoof);
    const gate = box(0.9, 1.0, 0.2, new THREE.MeshStandardMaterial({ color: 0x0b0908 }), -0.9, 0.6, -1.35);
    g.add(gate);
    addHouse(g, 1.6, 1.2, 1.3, 0.9, 1.1, 0xcbb896);
    addHouse(g, 0.2, 2.2, 1.1, 0.8, 1.0, 0xbfae8e);
    for (let i = 0; i < 3; i++) {
      g.add(box(0.7, 0.18, 0.5, mat(C.wood), -1.6 + i * 1.1, 0.36, 2.4));
      g.add(box(0.06, 0.9, 0.06, mat(C.woodDark), -1.6 + i * 1.1, 0.65, 2.4));
    }
    const boat = new THREE.Group();
    boat.add(box(1.6, 0.34, 0.62, mat(C.woodDark), 0, 0.3, 0));
    const mast = box(0.06, 1.4, 0.06, mat(C.woodDark), 0, 1.1, 0);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), new THREE.MeshStandardMaterial({ color: 0x8c2b22, roughness: 0.95, side: THREE.DoubleSide }));
    sail.position.set(0.12, 1.15, 0);
    boat.add(mast, sail);
    boat.position.set(3.3, 0.4, 2.6);
    boat.rotation.y = -0.6;
    animated.push({ kind: 'boat', obj: boat });
    g.add(boat);
    addLamp(g, -2.4, 1.2);
    walker(g, 2.9, 0.34, 0.2, 0x4a3038);
    walker(g, 3.7, 0.26, 3.1, 0x3b3a2c);
    cityGroups.castel = g;
  }

  // ── 황동 천구(아스트롤라베) — 대륙 위에 떠 있는 은은한 빛
  const armillary = new THREE.Group();
  armillary.position.set(0, 27, -8);
  armillary.scale.setScalar(1.35);
  armillary.rotation.x = 0.42;
  const brassMat = new THREE.MeshStandardMaterial({ color: C.brass, metalness: 0.95, roughness: 0.3, envMapIntensity: 1.1 });
  const ringGeo = new THREE.TorusGeometry(4.4, 0.055, 8, 96);
  const r1 = new THREE.Mesh(ringGeo, brassMat);
  const r2 = new THREE.Mesh(ringGeo, brassMat); r2.rotation.y = Math.PI / 2;
  const r3 = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.035, 8, 96), mat(C.silver, { metalness: 0.9, roughness: 0.25 }));
  r3.rotation.x = 1.0;
  armillary.add(r1, r2, r3);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const tick = box(0.05, 0.4, 0.04, brassMat, Math.cos(a) * 4.4, Math.sin(a) * 4.4, 0);
    tick.rotation.z = a;
    armillary.add(tick);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12), mat(0x1c1917, { metalness: 0.4, roughness: 0.6 }));
  armillary.add(core);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), emis(0xffc07a, 3));
  sun.position.set(3.6, 1.2, 0);
  armillary.add(sun);
  scene.add(armillary);

  // ── 캐러밴 (마차 · 말 · 호위)
  const caravan = new THREE.Group();
  caravan.visible = false;
  const cart = new THREE.Group();
  const bed = box(2.0, 0.32, 1.05, mat(C.woodDark), 0, 0.75, 0);
  cart.add(bed);
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.9, 12, 1, true, 0, Math.PI), mat(0xe6d7b8, { roughness: 1, side: THREE.DoubleSide }));
  canopy.rotation.z = Math.PI / 2;
  canopy.position.set(0, 1.1, 0);
  cart.add(canopy);
  const wheels = [];
  for (const [wx, wz] of [[-0.7, 0.56], [0.7, 0.56], [-0.7, -0.56], [0.7, -0.56]]) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.45, wz);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 14), mat(C.wood, { roughness: 0.9 }));
    rim.rotation.x = Math.PI / 2;
    wg.add(rim);
    for (let s = 0; s < 4; s++) {
      const spoke = box(0.78, 0.045, 0.04, mat(C.woodDark), 0, 0, 0);
      spoke.rotation.z = (s / 4) * Math.PI;
      wg.add(spoke);
    }
    cart.add(wg);
    wheels.push(wg);
  }
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), emis(0xffd9a0, 2.6));
  lantern.position.set(-1.0, 1.35, 0.5);
  cart.add(lantern);
  const cartLight = new THREE.PointLight(0xffc08a, 6.5, 9, 2);
  cartLight.position.copy(lantern.position);
  cart.add(cartLight);
  caravan.add(cart);

  const horseG = new THREE.Group();
  horseG.position.set(1.9, 0, 0);
  horseG.add(box(0.95, 0.55, 0.45, mat(0x6b4e31, { roughness: 0.95 }), 0, 0.95, 0));
  const neck = box(0.28, 0.6, 0.3, mat(0x6b4e31), 0.48, 1.28, 0);
  neck.rotation.z = -0.5;
  horseG.add(neck);
  const head = box(0.36, 0.24, 0.26, mat(0x7a5c3a), 0.72, 1.5, 0);
  horseG.add(head);
  const hlegs = [];
  for (const [lx, lz] of [[-0.32, 0.15], [0.32, 0.15], [-0.32, -0.15], [0.32, -0.15]]) {
    const leg = box(0.08, 0.6, 0.08, mat(0x5b3f27), lx, 0.3, lz);
    leg.geometry.translate(0, -0.3, 0);
    leg.position.y = 0.6;
    horseG.add(leg);
    hlegs.push(leg);
  }
  horseG.add(box(0.5, 0.08, 0.34, mat(0x39291c), 0, 1.25, 0));
  caravan.add(horseG);

  const driver = makePerson(0x4a3a28);
  driver.position.set(-0.3, 0.9, 0.1);
  driver.scale.set(0.9, 0.9, 0.9);
  caravan.add(driver);
  const escorts = [];
  for (let i = 0; i < 2; i++) {
    const e = makePerson(i ? 0x2e3830 : 0x3c4652, { spear: true });
    e.position.set(-2.1 - i * 0.7, 0, i ? -0.9 : 0.9);
    e.scale.set(0.95, 0.95, 0.95);
    caravan.add(e);
    escorts.push(e);
  }
  caravan.scale.setScalar(1.2);
  scene.add(caravan);
  const caravanParts = { wheels, hlegs, driver, escorts, lantern };
  let wheelSpin = 0;

  // ── 반딧불
  const flyGeo = new THREE.BufferGeometry();
  const flyN = 90;
  const flyPos = new Float32Array(flyN * 3);
  const flySeed = new Float32Array(flyN);
  for (let i = 0; i < flyN; i++) {
    const p = Object.values(CITY_POS)[i % 5];
    flyPos[i * 3] = p.x + (Math.random() - 0.5) * 8;
    flyPos[i * 3 + 1] = 0.8 + Math.random() * 2.4;
    flyPos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 8;
    flySeed[i] = Math.random() * 10;
  }
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  const flies = new THREE.Points(flyGeo, new THREE.PointsMaterial({ color: 0xffca86, size: 0.09, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(flies);

  // ── 후처리
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.5, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ── 카메라 오빗
  const orbit = {
    theta: 0.62, phi: 0.7, radius: 93,
    target: new THREE.Vector3(0, 2, 2),
    des: { theta: 0.62, phi: 0.7, radius: 93, target: new THREE.Vector3(0, 2, 2) },
    auto: true, lastInput: 0,
  };
  const mode = { name: 'title' };
  let caravanCurve = null;
  let travelTarget = 0;
  let travelProgress = 0;
  let paused = false;
  let caravanPos = new THREE.Vector3();

  function setScene(next) {
    const changed = next.mode !== mode.name || next.city !== mode.city || next.from !== mode.from || next.to !== mode.to;
    mode.name = next.mode;
    mode.city = next.city;
    mode.from = next.from;
    mode.to = next.to;
    if (!changed) return;
    orbit.lastInput = performance.now();
    if (next.mode === 'travel' && next.from && next.to) {
      const key = next.from + '>' + next.to;
      caravanCurve = routeCurves[key] || routeCurves[next.to + '>' + next.from];
      caravan.visible = true;
      travelProgress = typeof next.progress === 'number' ? next.progress : 0.05;
      travelTarget = travelProgress;
      const aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
      orbit.des.radius = aspect < 1.75 ? 27 : 20;
      orbit.des.phi = 0.9;
      orbit.auto = false;
    } else if (next.city) {
      caravan.visible = false;
      const p = CITY_POS[next.city];
      orbit.des.target.set(p.x, CITY_LEVEL[next.city] + 2.2, p.z);
      const aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
      orbit.des.radius = next.mode === 'title' ? 93 : (aspect < 0.8 ? 27 : 15.5);
      orbit.des.phi = 0.8;
      orbit.auto = true;
    } else {
      caravan.visible = false;
      orbit.des.target.set(0, 0.5, 1);
      orbit.des.radius = 93;
      orbit.des.phi = 0.7;
      orbit.auto = true;
    }
  }

  function setTravelProgress(p, { pause } = {}) {
    paused = !!pause;
    if (pause) { travelTarget = travelProgress; return; }
    if (p > travelProgress) travelTarget = Math.min(1, p);
  }

  // ── 입력(드래그 회전 · 휠/핀치 줌)
  const pointers = new Map();
  let lastPinch = 0;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.lastInput = performance.now();
    canvas.setPointerCapture?.(e.pointerId);
    if (pointers.size === 2) lastPinch = pinchDist();
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.lastInput = performance.now();
    if (pointers.size === 1) {
      orbit.des.theta -= (e.clientX - prev.x) * 0.006;
      orbit.des.phi = clamp(orbit.des.phi - (e.clientY - prev.y) * 0.004, 0.3, 1.32);
      orbit.auto = false;
    } else if (pointers.size === 2) {
      const d = pinchDist();
      if (lastPinch) orbit.des.radius = clamp(orbit.des.radius * (lastPinch / d), 7, 78);
      lastPinch = d;
    }
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = 0;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.des.radius = clamp(orbit.des.radius * (1 + Math.sign(e.deltaY) * 0.08), 7, 78);
    orbit.lastInput = performance.now();
    orbit.auto = false;
  }, { passive: false });

  function pinchDist() {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }

  // ── 루프
  let raf = 0, last = performance.now(), alive = true, visible = true;
  const clock = new THREE.Clock();
  let renderCount = 0;

  function frame() {
    if (!alive) return;
    const dt = Math.min(0.05, clock.getDelta());
    const t = performance.now() / 1000;

    // 카메라
    if (orbit.auto && performance.now() - orbit.lastInput > 3500) orbit.des.theta += dt * 0.035;
    orbit.theta += (orbit.des.theta - orbit.theta) * Math.min(1, dt * 3);
    orbit.phi += (orbit.des.phi - orbit.phi) * Math.min(1, dt * 3);
    orbit.radius += (orbit.des.radius - orbit.radius) * Math.min(1, dt * 2.6);

    // 여행: 마차 이동
    if (mode.name === 'travel' && caravanCurve) {
      travelProgress += (travelTarget - travelProgress) * Math.min(1, dt * 1.35);
      const p = clamp(travelProgress, 0, 1);
      const pt = caravanCurve.getPointAt(p);
      const ahead = caravanCurve.getPointAt(Math.min(1, p + 0.01));
      caravan.position.lerp(pt, 0.5);
      const facing = Math.atan2(-(ahead.z - pt.z), ahead.x - pt.x);
      caravan.rotation.y = facing;
      caravan.position.y = pt.y + Math.sin(t * 9) * 0.03;
      caravanPos.copy(caravan.position);
      orbit.des.target.set(pt.x, pt.y + (paused ? -1.8 : 0.6), pt.z);
      // 바퀴·말
      wheelSpin += dt * 3.4;
      caravanParts.wheels.forEach((w) => { w.rotation.z = wheelSpin; });
      caravanParts.hlegs.forEach((leg, i) => { leg.rotation.z = Math.sin(t * 7 + i * 1.2) * 0.5; });
      caravanParts.driver.userData.parts.legL.rotation.z = 0.1;
    }
    orbit.target.lerp(orbit.des.target, Math.min(1, dt * (mode.name === 'travel' ? 3.2 : 2.2)));

    const sph = new THREE.Vector3(
      Math.sin(orbit.phi) * Math.cos(orbit.theta),
      Math.cos(orbit.phi),
      Math.sin(orbit.phi) * Math.sin(orbit.theta)
    ).multiplyScalar(orbit.radius);
    camera.position.copy(orbit.target).add(sph);
    camera.lookAt(orbit.target);

    // 살아 있는 세계
    if (!reducedMotion) {
      // 바다
      const sp2 = seaGeo.attributes.position.array;
      for (let i = 0; i < sp2.length; i += 3) {
        const x = seaBase[i], z = seaBase[i + 2];
        sp2[i + 1] = Math.sin(x * 0.22 + t * 0.7) * 0.12 + Math.cos(z * 0.19 - t * 0.55) * 0.1;
      }
      seaGeo.attributes.position.needsUpdate = true;

      // 주민 걷기
      for (const w of walkers) {
        const a = w.phase + t * w.speed;
        w.obj.position.x = Math.cos(a) * w.radius;
        w.obj.position.z = Math.sin(a) * w.radius;
        w.obj.rotation.y = -a;
        const parts = w.obj.userData.parts;
        parts.legL.rotation.x = Math.sin(t * 6 + w.phase) * 0.55;
        parts.legR.rotation.x = -Math.sin(t * 6 + w.phase) * 0.55;
        parts.armL.rotation.x = -Math.sin(t * 6 + w.phase) * 0.4;
        parts.armR.rotation.x = Math.sin(t * 6 + w.phase) * 0.4;
        w.obj.position.y = w.y + Math.abs(Math.sin(t * 6 + w.phase)) * 0.03;
      }
      for (const a of animated) {
        if (a.kind === 'mill') a.obj.rotation.x += dt * 0.9;
        if (a.kind === 'waterwheel') a.obj.rotation.z += dt * 0.5;
        if (a.kind === 'boat') { a.obj.position.y = 0.4 + Math.sin(t * 1.6 + (a.obj.userData.phase || 0)) * 0.06; a.obj.rotation.z = Math.sin(t * 1.4 + (a.obj.userData.phase || 0)) * 0.03; }
        if (a.kind === 'banner') a.obj.rotation.y = Math.sin(t * 1.7) * 0.12;
        if (a.kind === 'fire') { a.obj.scale.setScalar(0.85 + Math.sin(t * 9) * 0.12 + Math.sin(t * 21) * 0.06); }
        if (a.kind === 'beam') a.obj.rotation.x = t * 0.5;
      }
      armillary.rotation.y += dt * 0.06;
      armillary.children[2].rotation.z += dt * 0.02;
      // 반딧불
      const fp = flyGeo.attributes.position.array;
      for (let i = 0; i < flyN; i++) {
        fp[i * 3 + 1] += Math.sin(t * 0.8 + flySeed[i]) * dt * 0.25;
        fp[i * 3] += Math.cos(t * 0.5 + flySeed[i]) * dt * 0.12;
      }
      flyGeo.attributes.position.needsUpdate = true;
      // 등불 흔들림
      lamps.forEach((l, i) => { l.intensity = l.userData.base || (l.userData.base = l.intensity); l.intensity = l.userData.base * (0.9 + Math.sin(t * 5.5 + i) * 0.08); });
      caravanParts.lantern.scale.setScalar(0.94 + Math.sin(t * 8) * 0.08);
    }

    composer.render();
    renderCount++;
    raf = requestAnimationFrame(frame);
  }

  let panelShift = 0, panelShiftY = 0;
  function applyView() {
    const w = renderer.domElement.width / renderer.getPixelRatio();
    const h = renderer.domElement.height / renderer.getPixelRatio();
    if (panelShift || panelShiftY) camera.setViewOffset(w, h, panelShift * 0.55, panelShiftY * 0.4, w, h);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  }
  function setPanelOffset(px, py = 0) {
    if (Math.abs(px - panelShift) < 2 && Math.abs(py - panelShiftY) < 2) return;
    panelShift = px; panelShiftY = py;
    applyView();
  }
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    bloom.setSize(w, h);
    applyView();
  }

  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  const io = new IntersectionObserver((en) => { visible = en[0].isIntersecting; if (visible && alive && !raf) { clock.getDelta(); raf = requestAnimationFrame(frame); } }, { threshold: 0.01 });
  io.observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { cancelAnimationFrame(raf); raf = 0; }
    else if (alive && visible && !raf) { clock.getDelta(); raf = requestAnimationFrame(frame); }
  });

  resize();
  raf = requestAnimationFrame(frame);

  return {
    get ready() { return true; },
    get renders() { return renderCount; },
    setScene,
    setTravelProgress,
    setPanelOffset,
    focusCity(id) { setScene({ mode: 'city', city: id }); },
    debug() { return { mode: mode.name, radius: orbit.radius, desRadius: orbit.des.radius, target: orbit.target.toArray().map((v) => +v.toFixed(2)), caravan: caravan.position.toArray().map((v) => +v.toFixed(2)), visible: caravan.visible, progress: travelProgress, target2: travelTarget }; },
    resize,
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      io.disconnect();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose?.(); m.dispose(); });
      });
      composer.dispose?.();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
