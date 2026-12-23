// world3d.js — 100% Three.js 대륙 디오라마 (스케일 업 1단계).
// 대륙 3배 확장 · 산맥·만·해안 절벽·강·석교·침엽수/활엽수 숲,
// 5대 도시 2~3배 웅장 랜드마크, 도시당 주민 8명, 범선 3척, 라이벌 상단 마차 2대,
// 마차 3단계 진화(소형→2필 중형→대형 상단+기병), 연질 그림자·화로 불꽃 입자·밤 미니어처 블룸. 네온 금지.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** 대륙 스케일 — 도시 간격·지형·바다·카메라 한계를 이 값 하나로 넓힌다(지도 1.6배).
    도시·마차·핀의 크기는 그대로 두고 '거리'만 벌려 오밀조밀함을 없앤다. */
export const MAP = 2.2;

const CITY_BASE = {
  arden: { x: 0, z: -20, name: '아르덴 성' },
  saltmier: { x: -46, z: -7, name: '살트미어' },
  velkar: { x: 31, z: -19, name: '벨카르' },
  miren: { x: -9, z: 27, name: '뮈렌' },
  castel: { x: 48, z: 26, name: '카스텔 로쉬' },
};

export const CITY_POS = Object.fromEntries(
  Object.entries(CITY_BASE).map(([id, p]) => [id, { x: p.x * MAP, z: p.z * MAP, name: p.name }])
);

const ROAD_PAIRS = [
  ['arden', 'saltmier', -10],
  ['arden', 'velkar', 9],
  ['arden', 'miren', 7],
  ['saltmier', 'miren', -9],
  ['velkar', 'castel', 10],
  ['miren', 'castel', -9],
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
  wheat: 0xb98f3a,
};

const clamp = THREE.MathUtils.clamp;
/** 모델의 정면(+X, 말 머리·뱃머리 쪽)을 이동 방향으로 돌린다.
    dx·dz가 0이면(곡선 끝) 회전을 건드리지 않아 마차가 홱 돌지 않는다. */
function faceAlong(obj, dx, dz) {
  if (!dx && !dz) return obj.rotation.y;
  obj.rotation.y = Math.atan2(-dz, dx);
  return obj.rotation.y;
}
/** 정면(로컬 +X)과 실제 진행 벡터의 내적 — 1이면 정면 주행, -1이면 후진. */
function facingDot(ry, dx, dz) {
  const n = Math.hypot(dx, dz);
  if (!n) return 1;
  return (Math.cos(ry) * dx - Math.sin(ry) * dz) / n;
}
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 지형 높이의 원형 — 좌표를 1/MAP로 되돌려 넓힌 대륙에서도 같은 굴곡을 유지한다. */
function baseHeight(x, z) {
  const r = Math.hypot(x * 0.94, z);
  const falloff = 1 - smooth(46, 66, r);
  const hills = Math.sin(x * 0.11 + 1.3) * 1.15 + Math.cos(z * 0.13 - 0.4) * 0.95 + Math.sin((x + z) * 0.055) * 0.7;
  const ridge = Math.max(0, Math.sin(x * 0.27 + 0.6) * Math.cos(z * 0.23 + 1.1)) * 3.4;
  const ridge2 = Math.max(0, Math.sin(x * 0.09 - 2.1) * Math.cos(z * 0.08 + 0.3)) * 1.7;
  let h = (2.1 + hills + ridge + ridge2) * falloff - 0.9;
  // 만(Bay) — 서해안의 얕은 만입
  h += -2.3 * Math.exp(-((x + 42) ** 2 + (z - 8) ** 2) / 170) * falloff;
  return h;
}

function rawHeight(x, z) {
  return baseHeight(x / MAP, z / MAP);
}

const CITY_LEVEL = {};
for (const [id, p] of Object.entries(CITY_POS)) CITY_LEVEL[id] = Math.max(0.25, rawHeight(p.x, p.z) + 0.15);

function heightAt(x, z) {
  let h = rawHeight(x, z);
  for (const [id, p] of Object.entries(CITY_POS)) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < 10.5) {
      const t = 1 - smooth(4.6, 10.5, d);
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
function shadowize(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/* ── 소품 팩토리: 상자·술통·장작 더미·천막·격자 창 ── */
function makeCrate(s = 0.34, m) {
  const g = new THREE.Group();
  const mm = m || mat(C.wood, { roughness: 1 });
  g.add(box(s, s, s, mm, 0, s / 2, 0));
  g.add(box(s * 1.04, s * 0.12, s * 1.04, mat(C.woodDark, { roughness: 1 }), 0, s * 0.35, 0));
  return g;
}
function makeBarrel(r = 0.2, m) {
  const g = new THREE.Group();
  const body = cyl(r, r * 0.86, r * 2.2, m || mat(C.wood, { roughness: 1 }), 9);
  body.position.y = r * 1.1;
  g.add(body);
  const ring1 = cyl(r * 1.04, r * 1.04, r * 0.14, mat(0x2c2620, { roughness: 1, metalness: 0.3 }), 9);
  ring1.position.y = r * 0.55;
  const ring2 = cyl(r * 1.04, r * 1.04, r * 0.14, mat(0x2c2620, { roughness: 1, metalness: 0.3 }), 9);
  ring2.position.y = r * 1.7;
  g.add(ring1, ring2);
  return g;
}
function makeWoodpile(n = 5) {
  const g = new THREE.Group();
  const logMat = mat(0x4a3521, { roughness: 1 });
  for (let i = 0; i < n; i++) {
    const row = Math.floor((Math.sqrt(8 * i + 1) + 1) / 2);
    const log = cyl(0.07, 0.07, 0.9, logMat, 6);
    log.rotation.z = Math.PI / 2;
    log.position.set(0, 0.08 + row * 0.13, -0.36 + (i % 4) * 0.24 + (row % 2) * 0.1);
    g.add(log);
  }
  return g;
}
function makeTent(color) {
  const g = new THREE.Group();
  const t = cone(0.75, 1.1, mat(color, { roughness: 1, side: THREE.DoubleSide }), 7);
  t.position.y = 0.55;
  g.add(t);
  g.add(box(0.05, 0.9, 0.05, mat(C.woodDark), 0.35, 0.45, 0.35));
  return g;
}

function makePerson(cloak = 0x3b3430, opts = {}) {
  const g = new THREE.Group();
  const skin = mat(0xc9a98a, { roughness: 0.9 });
  const cloth = mat(cloak, { roughness: 0.95 });
  const dark = mat(0x241d18, { roughness: 1 });
  const body = box(0.26, 0.4, 0.18, cloth, 0, 0.52, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), skin);
  head.position.y = 0.8;
  g.add(body, head);
  // 모자: 후드 / 골 베레모 / 챙 모자
  const hat = opts.hat || 'hood';
  if (hat === 'hood') {
    const hood = cone(0.13, 0.18, dark, 7);
    hood.position.y = 0.86;
    g.add(hood);
  } else if (hat === 'cap') {
    const capH = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mat(opts.hatColor || 0x6b5a3a, { roughness: 1 }));
    capH.position.y = 0.85;
    g.add(capH);
  } else if (hat === 'brim') {
    const brim = cyl(0.2, 0.2, 0.02, mat(opts.hatColor || 0x7a6a48, { roughness: 1 }), 10);
    brim.position.y = 0.88;
    const topH = cyl(0.09, 0.11, 0.12, brim.material, 8);
    topH.position.y = 0.95;
    g.add(brim, topH);
  }
  const armL = box(0.06, 0.3, 0.06, cloth, -0.16, 0.52, 0);
  const armR = box(0.06, 0.3, 0.06, cloth, 0.16, 0.52, 0);
  armL.geometry.translate(0, -0.15, 0); armL.position.y = 0.68;
  armR.geometry.translate(0, -0.15, 0); armR.position.y = 0.68;
  const legL = box(0.08, 0.36, 0.08, dark, -0.07, 0.18, 0);
  const legR = box(0.08, 0.36, 0.08, dark, 0.07, 0.18, 0);
  legL.geometry.translate(0, -0.18, 0); legL.position.y = 0.36;
  legR.geometry.translate(0, -0.18, 0); legR.position.y = 0.36;
  g.add(armL, armR, legL, legR);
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
  if (opts.bag) {
    g.add(box(0.22, 0.26, 0.16, mat(0x6e5a3c, { roughness: 1 }), -0.02, 0.3, 0.2));
    g.add(box(0.02, 0.3, 0.02, mat(0x3a2f22), 0, 0.55, 0.2));
  }
  g.userData.parts = { legL, legR, armL, armR, body, head };
  shadowize(g.children[0], true, false);
  return g;
}

/* ── 마차 팩토리 — 등급(horses·크기·호위)로 진화한다 ── */
function makeWagon({ horses = 1, bedLen = 2.0, bedW = 1.05, canopyR = 0.62, escorts = 2, cavalry = false, banner = null, scale = 1.2 } = {}) {
  const g = new THREE.Group();
  const cart = new THREE.Group();
  cart.add(box(bedLen, 0.32, bedW, mat(C.woodDark), 0, 0.75, 0));
  const railL = box(bedLen * 0.94, 0.16, 0.05, mat(C.wood), 0, 0.98, bedW / 2);
  const railR = box(bedLen * 0.94, 0.16, 0.05, mat(C.wood), 0, 0.98, -bedW / 2);
  cart.add(railL, railR);
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(canopyR, canopyR, bedLen * 0.92, 12, 1, true, 0, Math.PI), mat(0xe6d7b8, { roughness: 1, side: THREE.DoubleSide }));
  canopy.rotation.z = Math.PI / 2;
  canopy.position.set(0, 1.08 + (canopyR - 0.62) * 0.4, 0);
  cart.add(canopy);
  const wheels = [];
  const wx = bedLen * 0.36;
  for (const [px, pz] of [[-wx, bedW / 2 + 0.04], [wx, bedW / 2 + 0.04], [-wx, -bedW / 2 - 0.04], [wx, -bedW / 2 - 0.04]]) {
    const wg = new THREE.Group();
    wg.position.set(px, 0.45, pz);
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
  lantern.position.set(-bedLen * 0.5, 1.35, bedW / 2 + 0.1);
  cart.add(lantern);
  const cartLight = new THREE.PointLight(0xffc08a, 6.5, 9, 2);
  cartLight.position.copy(lantern.position);
  cart.add(cartLight);
  if (banner) {
    const pole = box(0.05, 1.7, 0.05, mat(C.woodDark), bedLen * 0.3, 1.7, 0);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.34), new THREE.MeshStandardMaterial({ color: banner, roughness: 0.9, side: THREE.DoubleSide }));
    cloth.position.set(bedLen * 0.3 + 0.3, 2.35, 0);
    cart.add(pole, cloth);
    cart.userData.banner = cloth;
  }
  shadowize(cart.children[0]);
  g.add(cart);

  const horseMat = mat(0x6b4e31, { roughness: 0.95 });
  const allHorses = [];
  for (let hI = 0; hI < horses; hI++) {
    const horseG = new THREE.Group();
    horseG.position.set(bedLen * 0.5 + 0.75 + hI * 1.15, 0, 0);
    horseG.add(box(0.95, 0.55, 0.45, horseMat, 0, 0.95, 0));
    const neck = box(0.28, 0.6, 0.3, horseMat, 0.48, 1.28, 0);
    neck.rotation.z = -0.5;
    horseG.add(neck);
    const head = box(0.36, 0.24, 0.26, mat(0x7a5c3a), 0.72, 1.5, 0);
    horseG.add(head);
    horseG.add(box(0.5, 0.08, 0.34, mat(0x39291c), 0, 1.25, 0));
    const hlegs = [];
    for (const [lx, lz] of [[-0.32, 0.15], [0.32, 0.15], [-0.32, -0.15], [0.32, -0.15]]) {
      const leg = box(0.08, 0.6, 0.08, mat(0x5b3f27), lx, 0.3, lz);
      leg.geometry.translate(0, -0.3, 0);
      leg.position.y = 0.6;
      horseG.add(leg);
      hlegs.push(leg);
    }
    shadowize(horseG.children[0]);
    g.add(horseG);
    allHorses.push({ group: horseG, legs: hlegs });
  }

  const driver = makePerson(0x4a3a28);
  driver.position.set(-bedLen * 0.18, 0.9, 0.1);
  driver.scale.set(0.9, 0.9, 0.9);
  g.add(driver);
  const escortList = [];
  for (let i = 0; i < escorts; i++) {
    const e = makePerson(i % 2 ? 0x2e3830 : 0x3c4652, { spear: true });
    e.position.set(-bedLen * 0.5 - 0.75 - (i >> 1) * 0.7, 0, i % 2 ? -0.95 : 0.95);
    e.scale.set(0.95, 0.95, 0.95);
    g.add(e);
    escortList.push(e);
  }
  if (cavalry) {
    for (let i = 0; i < 2; i++) {
      const rider = new THREE.Group();
      const mount = new THREE.Group();
      mount.add(box(0.95, 0.5, 0.42, mat(0x4e3a26, { roughness: 0.95 }), 0, 0.9, 0));
      const mneck = box(0.26, 0.55, 0.28, mat(0x4e3a26), 0.45, 1.2, 0);
      mneck.rotation.z = -0.5;
      mount.add(mneck);
      const mhead = box(0.34, 0.22, 0.24, mat(0x5b442c), 0.68, 1.4, 0);
      mount.add(mhead);
      const mlegs = [];
      for (const [lx, lz] of [[-0.3, 0.14], [0.3, 0.14], [-0.3, -0.14], [0.3, -0.14]]) {
        const leg = box(0.08, 0.55, 0.08, mat(0x43301e), lx, 0.28, lz);
        leg.geometry.translate(0, -0.28, 0);
        leg.position.y = 0.55;
        mount.add(leg);
        mlegs.push(leg);
      }
      const man = makePerson(i ? 0x50404a : 0x43485a, { spear: true, hat: 'cap', hatColor: 0x3a4050 });
      man.position.y = 1.02;
      man.scale.setScalar(0.92);
      rider.add(mount, man);
      rider.position.set(-bedLen * 0.5 - 0.7 - (escorts > 2 ? 1.4 : 0.7), 0, i ? -1.9 : 1.9);
      g.add(rider);
      escortList.push(rider);
      rider.userData.mlegs = mlegs;
    }
  }
  g.scale.setScalar(scale);
  return { group: g, wheels, horses: allHorses, driver, escorts: escortList, lantern, cart };
}

/* ── 범선 팩토리 ── */
function makeShip({ hullColor = 0x4a3521, sailColor = 0xe4dccb, flag = 0x8c2b22, len = 5.4 } = {}) {
  const g = new THREE.Group();
  const hull = box(len, 0.85, 1.7, mat(hullColor, { roughness: 0.9 }), 0, 0.55, 0);
  g.add(hull);
  const bow = cone(0.85, 1.6, mat(hullColor, { roughness: 0.9 }), 4);
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(len / 2 + 0.7, 0.55, 0);
  bow.scale.set(1, 1, 0.62);
  g.add(bow);
  g.add(box(len * 0.8, 0.12, 1.35, mat(C.wood, { roughness: 1 }), 0, 1.0, 0));
  const mast = box(0.14, 3.6, 0.14, mat(C.woodDark), 0.2, 2.7, 0);
  g.add(mast);
  const yard = box(0.1, 0.1, 2.6, mat(C.woodDark), 0.2, 4.1, 0);
  g.add(yard);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.5, 6, 4), new THREE.MeshStandardMaterial({ color: sailColor, roughness: 0.95, side: THREE.DoubleSide }));
  sail.position.set(0.02, 2.85, 0);
  sail.rotation.y = Math.PI / 2;
  // 돛에 살짝 볼륨(바람 받은 커브)
  const sp = sail.geometry.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const z = sp.getZ(i);
    sp.setX(i, sp.getX(i) - Math.cos((z / 2.6) * Math.PI) * 0.34 + 0.34);
  }
  sail.geometry.computeVertexNormals();
  g.add(sail);
  const fg = box(0.4, 0.24, 0.02, mat(flag, { roughness: 0.9, side: THREE.DoubleSide }), 0.2, 4.55, 0.21);
  g.add(fg);
  // 선미 성궐 — 범선 실루엣을 잡아준다
  const stern = box(0.95, 0.62, 1.3, mat(hullColor, { roughness: 0.9 }), -len * 0.42, 1.12, 0);
  g.add(stern);
  g.add(box(1.0, 0.08, 1.38, mat(C.woodDark), -len * 0.42, 1.45, 0));
  for (const [wx, wz] of [[-len * 0.44, 0.5], [-len * 0.44, -0.5]]) {
    const win = box(0.03, 0.16, 0.2, emis(0xffc07a, 1.4), wx, 1.18, wz);
    g.add(win);
  }
  // 앞돚대 + 작은 앞돚
  const foreMast = box(0.11, 2.6, 0.11, mat(C.woodDark), len * 0.3, 2.2, 0);
  g.add(foreMast);
  const foreSail = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5, 3, 3), new THREE.MeshStandardMaterial({ color: sailColor, roughness: 0.95, side: THREE.DoubleSide }));
  foreSail.position.set(len * 0.3, 2.9, 0);
  foreSail.rotation.y = Math.PI / 2;
  g.add(foreSail);
  // 돚대 끝(보우스프릿)
  const sprit = box(1.5, 0.08, 0.08, mat(C.woodDark), len * 0.5 + 0.6, 1.25, 0);
  sprit.rotation.z = -0.22;
  g.add(sprit);
  const deckLamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), emis(0xffd9a0, 2.2));
  deckLamp.position.set(-len * 0.35, 1.35, 0);
  g.add(deckLamp);
  shadowize(hull);
  g.userData.sail = sail;
  g.userData.flag = fg;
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
  // 연질 그림자
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x100d0a, 0.0042 / MAP);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600 * MAP);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.05).texture;
  scene.environmentIntensity = 0.28;

  // ── 빛: 달빛(주광 그림자) + 도시 등불
  scene.add(new THREE.HemisphereLight(0x4a5c68, 0x1a1510, 1.15));
  const moonLight = new THREE.DirectionalLight(0xb5c9d8, 1.85);
  moonLight.position.set(-45 * MAP, 62 * MAP, 34 * MAP);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.left = -88 * MAP;
  moonLight.shadow.camera.right = 88 * MAP;
  moonLight.shadow.camera.top = 88 * MAP;
  moonLight.shadow.camera.bottom = -88 * MAP;
  moonLight.shadow.camera.near = 10;
  moonLight.shadow.camera.far = 220 * MAP;
  moonLight.shadow.bias = -0.0006;
  moonLight.shadow.radius = 3.2;
  scene.add(moonLight);
  const fill = new THREE.DirectionalLight(0x6d5a42, 0.5);
  fill.position.set(34 * MAP, 16 * MAP, -40 * MAP);
  scene.add(fill);

  // ── 하늘: 그라디언트 돔 + 별 + 달
  const skyGeo = new THREE.SphereGeometry(270 * MAP, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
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
  const sp = new Float32Array(1100 * 3);
  for (let i = 0; i < 1100; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(1 - Math.random() * 0.82);
    const r = 185 * MAP;
    sp[i * 3] = r * Math.sin(ph) * Math.cos(th);
    sp[i * 3 + 1] = r * Math.cos(ph) + 12 * MAP;
    sp[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfcabb, size: 0.5, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false, fog: false })));

  const moon = new THREE.Mesh(new THREE.SphereGeometry(3.6 * MAP, 20, 16), emis(0xdfe3df, 1.25));
  moon.position.set(-76 * MAP, 66 * MAP, 88 * MAP);
  scene.add(moon);

  // ── 바다 (정점 컬러로 파문 하이라이트)
  const seaGeo = new THREE.PlaneGeometry(430 * MAP, 430 * MAP, 72, 72);
  seaGeo.rotateX(-Math.PI / 2);
  const seaBase = new THREE.Color(0x16282b), seaHi = new THREE.Color(0x3d5c5e);
  const seaCols = new Float32Array(seaGeo.attributes.position.count * 3);
  seaGeo.setAttribute('color', new THREE.BufferAttribute(seaCols, 3));
  const seaMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.22, metalness: 0.6, transparent: true, opacity: 0.97 });
  const sea = new THREE.Mesh(seaGeo, seaMat);
  sea.position.y = -0.55;
  sea.receiveShadow = false;
  scene.add(sea);

  // ── 대륙 지형 (3배 확장 → 지도 1.6배 추가 확장)
  const tGeo = new THREE.PlaneGeometry(140 * MAP, 140 * MAP, 168, 168);
  tGeo.rotateX(-Math.PI / 2);
  const pos = tGeo.attributes.position;
  const colors = [];
  const cWetSand = new THREE.Color(0x7d6b4a), cSand = new THREE.Color(0xa08b62), cGrass = new THREE.Color(0x44512c), cForest = new THREE.Color(0x2c3a22), cRock = new THREE.Color(0x6a6252), cDark = new THREE.Color(0x241f18), cSnowC = new THREE.Color(0x9aa0a2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const col = new THREE.Color();
    if (h < 0.05) col.copy(cDark);
    else if (h < 0.45) col.copy(cWetSand);
    else if (h < 1.1) col.copy(cSand).lerp(cGrass, smooth(0.5, 1.1, h));
    else if (h < 3.0) col.copy(cGrass).lerp(cForest, smooth(1.2, 3.0, h));
    else if (h < 5.6) col.copy(cForest).lerp(cRock, smooth(3.4, 5.6, h));
    else col.copy(cRock).lerp(cSnowC, smooth(6.4, 8.2, h));
    const n = 0.92 + Math.random() * 0.16;
    colors.push(col.r * n, col.g * n, col.b * n);
  }
  tGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  tGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(tGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // ── 강 (뮈렌 → 서해)
  const riverCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-9, 0, 29), new THREE.Vector3(-13, 0, 37), new THREE.Vector3(-17, 0, 45),
    new THREE.Vector3(-23, 0, 53), new THREE.Vector3(-31, 0, 62), new THREE.Vector3(-39, 0, 70),
  ].map((v) => new THREE.Vector3(v.x * MAP, 0, v.z * MAP))
    .map((v) => new THREE.Vector3(v.x, heightAt(v.x, v.z) + 0.05, v.z)));
  const river = new THREE.Mesh(
    new THREE.TubeGeometry(riverCurve, 64, 0.95, 6, false),
    new THREE.MeshStandardMaterial({ color: 0x1d3234, roughness: 0.2, metalness: 0.55 })
  );
  river.scale.y = 0.35;
  scene.add(river);

  // ── 산맥 (능선 · 눈 덕인 고봉)
  const rockMat = mat(C.rock, { roughness: 1, flatShading: true });
  const snowMat = mat(C.snow, { roughness: 0.9, flatShading: true });
  const mountainSpots = [
    [22, -41, 10.8], [36, -44, 8.8], [5, -46, 12.2], [-15, -42, 8.2],
    [46, -7, 9.4], [50, 10, 7.4], [-46, 15, 8.4], [-43, -26, 9.2],
    [19, 44, 8.8], [-26, 47, 7.0], [34, -30, 7.6], [-30, -38, 7.2], [40, 34, 7.8], [-8, -38, 6.8],
  ].map(([x, z, h]) => [x * MAP, z * MAP, h * 1.18]);
  for (const [x, z, h] of mountainSpots) {
    const base = heightAt(x, z);
    const mGeo = new THREE.ConeGeometry(h * 0.58, h, 9, 3);
    // 능선 흠 — 봉우리를 깎돌같이 거칠게
    const mp = mGeo.attributes.position;
    for (let vi = 0; vi < mp.count; vi++) {
      const vy = mp.getY(vi);
      const j = 1 - Math.abs(vy) / (h / 2);
      mp.setX(vi, mp.getX(vi) + (Math.sin(vi * 12.7 + x) * 0.16 + Math.random() * 0.1) * j * h * 0.22);
      mp.setZ(vi, mp.getZ(vi) + (Math.cos(vi * 9.3 + z) * 0.16 + Math.random() * 0.1) * j * h * 0.22);
    }
    mGeo.computeVertexNormals();
    const m = new THREE.Mesh(mGeo, rockMat);
    m.position.set(x, base + h / 2 - 0.4, z);
    m.rotation.y = Math.random() * Math.PI;
    m.scale.set(1.15 + Math.random() * 0.25, 1, 0.9 + Math.random() * 0.2);
    m.castShadow = true;
    scene.add(m);
    if (h > 8.6) {
      const cap = cone(h * 0.26, h * 0.3, snowMat, 6);
      cap.position.set(x, base + h - h * 0.16, z);
      cap.scale.x = 1.15;
      scene.add(cap);
    }
  }
  // 해안 절벽 (동쪽 카스텔 로쉬 뒤편)
  for (let i = 0; i < 7; i++) {
    const x = (55 + Math.random() * 6) * MAP, z = (14 + i * 4.4) * MAP;
    const base = heightAt(x, z);
    if (base < 0.2) continue;
    const cliff = box(3.2 + Math.random() * 2, 1.4 + Math.random() * 1.6, 2.6, rockMat, x, base + 0.4, z);
    cliff.rotation.y = Math.random() * 0.6;
    cliff.castShadow = true;
    scene.add(cliff);
  }

  // ── 숲 (침엽수 + 활엽수, 인스턴스)
  const coniferGeo = new THREE.ConeGeometry(0.62, 2.3, 6);
  coniferGeo.translate(0, 1.15, 0);
  const broadGeo = new THREE.IcosahedronGeometry(0.78, 0);
  broadGeo.translate(0, 1.5, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.11, 0.6, 5);
  trunkGeo.translate(0, 0.3, 0);
  const coniferMat = mat(0x24321f, { roughness: 1, flatShading: true });
  const broadMat = mat(0x3a4a26, { roughness: 1, flatShading: true });
  const trunkMat = mat(0x2a2018, { roughness: 1 });
  const riverPts = riverCurve.getPoints(30);
  const coniferPos = [], broadPos = [];
  let guard = 0;
  while (coniferPos.length + broadPos.length < 440 && guard++ < 5200) {
    const x = (Math.random() - 0.5) * 118 * MAP;
    const z = (Math.random() - 0.5) * 118 * MAP;
    const h = heightAt(x, z);
    if (h < 0.9 || h > 6.6) continue;
    if (Object.values(CITY_POS).some((p) => Math.hypot(p.x - x, p.z - z) < 12)) continue;
    if (riverPts.some((p) => Math.hypot(p.x - x, p.z - z) < 4.5)) continue;
    const isConifer = h > 3.2 || Math.random() < 0.55;
    (isConifer ? coniferPos : broadPos).push([x, h, z]);
  }
  const dummy = new THREE.Object3D();
  function plant(geo, m2, list) {
    const crown = new THREE.InstancedMesh(geo, m2, list.length);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    crown.castShadow = true;
    list.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      const s = 0.75 + Math.random() * 0.7;
      dummy.scale.set(s, s * (0.9 + Math.random() * 0.3), s);
      dummy.rotation.y = Math.random() * Math.PI;
      dummy.updateMatrix();
      crown.setMatrixAt(i, dummy.matrix);
      trunks.setMatrixAt(i, dummy.matrix);
    });
    scene.add(crown, trunks);
  }
  plant(coniferGeo, coniferMat, coniferPos);
  plant(broadGeo, broadMat, broadPos);

  // ── 밭(황금 밀밭 포함)과 바위
  const fieldMats = [mat(0x4e4a24, { roughness: 1 }), mat(0x5a4f28, { roughness: 1 }), mat(0x3f4526, { roughness: 1 })];
  const wheatMat = mat(C.wheat, { roughness: 0.85, emissive: 0x5c4312, emissiveIntensity: 0.35 });
  for (const [id, p] of Object.entries(CITY_POS)) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const d = 9.6 + (i % 2) * 2.1;
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      const h = heightAt(x, z);
      if (h < 0.5) continue;
      const isWheat = id === 'miren' && i % 2 === 0;
      const f = box(isWheat ? 3.4 : 3.0, 0.07, isWheat ? 2.2 : 1.9, isWheat ? wheatMat : fieldMats[i % 3], x, h + 0.04, z);
      f.rotation.y = -a + (i % 2) * 0.3;
      f.receiveShadow = true;
      scene.add(f);
      if (isWheat) for (let k = 0; k < 5; k++) f.add(box(0.06, 0.34 + Math.random() * 0.2, 0.06, wheatMat, -1.4 + k * 0.7, 0.2, 0));
    }
  }
  const rockGeo = new THREE.DodecahedronGeometry(0.65, 0);
  const rockMat2 = mat(0x5d5648, { roughness: 1, flatShading: true });
  for (let i = 0; i < 90; i++) {
    const x = (Math.random() - 0.5) * 112 * MAP, z = (Math.random() - 0.5) * 112 * MAP;
    const h = heightAt(x, z);
    if (h < 0.5) continue;
    if (Object.values(CITY_POS).some((p) => Math.hypot(p.x - x, p.z - z) < 10)) continue;
    const r = new THREE.Mesh(rockGeo, rockMat2);
    r.position.set(x, h + 0.1, z);
    const sc = 0.5 + Math.random() * 1.3;
    r.scale.set(sc, sc * (0.5 + Math.random() * 0.6), sc);
    r.rotation.set(Math.random(), Math.random(), Math.random());
    r.castShadow = true;
    scene.add(r);
  }

  // ── 도로 (튜브) + 경로 커브
  const roadMat = mat(0x5c4d3a, { roughness: 1 });
  const routeCurves = {};
  function makeRoute(a, b, bend, { draw = true } = {}) {
    const A = CITY_POS[a], Bc = CITY_POS[b];
    const dx = Bc.x - A.x, dz = Bc.z - A.z;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const off = 8.0;
    const sx = A.x + ux * off, sz = A.z + uz * off;
    const ex = Bc.x - ux * off, ez = Bc.z - uz * off;
    const mx = (sx + ex) / 2 - uz * bend;
    const mz = (sz + ez) / 2 + ux * bend;
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      const x = (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * mx + t * t * ex;
      const z = (1 - t) * (1 - t) * sz + 2 * (1 - t) * t * mz + t * t * ez;
      pts.push(new THREE.Vector3(x, heightAt(x, z) + 0.12, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    if (!draw) return curve;
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 56, 0.32, 5, false), roadMat);
    tube.receiveShadow = true;
    scene.add(tube);
    return curve;
  }
  for (const [a, b, bend] of ROAD_PAIRS) {
    routeCurves[a + '>' + b] = makeRoute(a, b, bend);
    routeCurves[b + '>' + a] = makeRoute(b, a, -bend);
  }
  // 도로를 새로 깔지 않는 구간의 이동 곡선 — 마차가 멈추지 않고 제 길로 지나간다.
  for (const [a, b, bend] of [['saltmier', 'velkar', -26], ['velkar', 'miren', 18]]) {
    if (!routeCurves[a + '>' + b]) routeCurves[a + '>' + b] = makeRoute(a, b, bend, { draw: false });
    if (!routeCurves[b + '>' + a]) routeCurves[b + '>' + a] = makeRoute(b, a, -bend, { draw: false });
  }

  // ── 해상 항로 (살트미어 ↔ 카스텔 로쉬) — 해안을 돌아 바다로 잇는 길
  const seaCurves = {};
  {
    const pts = [
      [-66, -26], [-70, -40], [-58, -52], [-34, -62], [-6, -66],
      [22, -62], [46, -50], [60, -34], [64, -12], [62, 10], [62, 34],
    ].map(([x, z]) => new THREE.Vector3(x * MAP, -0.58, z * MAP));
    const curve = new THREE.CatmullRomCurve3(pts);
    seaCurves['saltmier>castel'] = curve;
    seaCurves['castel>saltmier'] = new THREE.CatmullRomCurve3(pts.slice().reverse());
    // 항로 부표 — 은은한 등 하나씩
    const buoyMat = mat(0x6a5a44, { roughness: 1 });
    for (let i = 1; i < 26; i++) {
      const p = curve.getPointAt(i / 26);
      const buoy = cyl(0.16, 0.22, 0.5, buoyMat, 7);
      buoy.position.set(p.x, -0.32, p.z);
      scene.add(buoy);
      if (i % 3 === 0) {
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), emis(0xffb066, 1.6));
        light.position.set(p.x, 0.02, p.z);
        scene.add(light);
      }
    }
  }

  // ── 석교 (강 위)
  const bridge = new THREE.Group();
  const bridgePt = riverCurve.getPointAt(0.4);
  bridge.position.set(bridgePt.x - 2.2, heightAt(bridgePt.x, bridgePt.z) + 0.1, bridgePt.z);
  bridge.rotation.y = -0.5;
  const deck = box(7.0, 0.26, 2.2, mat(C.stone, { roughness: 1 }), 0, 0.5, 0);
  deck.castShadow = true;
  bridge.add(deck);
  for (const s of [-1, 1]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.2, 6, 14, Math.PI), mat(C.stone, { roughness: 1 }));
    arch.position.set(s * 1.7, 0.46, 0);
    arch.rotation.z = Math.PI;
    bridge.add(arch);
  }
  for (let i = -3; i <= 3; i++) bridge.add(box(0.22, 0.62, 0.22, mat(C.stoneDark), i * 1.0, 0.9, 0.98));
  scene.add(bridge);

  // ── 도시 팩토리
  const cities = {};
  const cityGroups = {};
  const walkers = [];
  const lamps = [];
  const animated = [];
  const flames = [];

  function addHouse(g, x, z, w = 1.2, h = 1, d = 1.1, plaster = C.plaster, rotY = 0) {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = rotY;
    const body = box(w, h, d, mat(plaster, { roughness: 0.95 }), 0, h / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);
    // 기와 지붕(4면) + 처마
    const roof = cone(Math.max(w, d) * 0.82, h * 0.75, mat(C.roofDark, { roughness: 0.95, flatShading: true }), 4);
    roof.position.set(0, h + h * 0.34, 0);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    grp.add(roof);
    const eave = box(w * 1.12, 0.06, d * 1.12, mat(C.woodDark), 0, h + 0.02, 0);
    grp.add(eave);
    // 발광 창살 — 두 겹 격자
    const win = box(w * 0.22, h * 0.26, 0.02, emis(C.window, 1.1), w * 0.2, h * 0.55, d / 2 + 0.01);
    grp.add(win);
    for (const dx of [-w * 0.04, w * 0.04]) grp.add(box(0.014, h * 0.26, 0.024, mat(0x1c1712), w * 0.2 + dx, h * 0.55, d / 2 + 0.02));
    const win2 = win.clone();
    win2.position.set(-w * 0.2, h * 0.55, d / 2 + 0.01);
    grp.add(win2);
    g.add(grp);
    return body;
  }

  function pad(id) {
    const p = CITY_POS[id];
    const g = new THREE.Group();
    g.position.set(p.x, CITY_LEVEL[id] + 0.42, p.z);
    const base = cyl(6.8, 7.6, 0.5, mat(C.stoneDark, { roughness: 1 }), 32);
    base.position.y = -0.32;
    base.receiveShadow = true;
    g.add(base);
    const top = cyl(6.5, 6.5, 0.14, mat(0x3a3327, { roughness: 1 }), 32);
    top.position.y = -0.06;
    top.receiveShadow = true;
    g.add(top);
    // 외곽 성벽 + 흉벽(총안)
    for (let i = 0; i < 16; i++) {
      if (i % 8 === 0) continue;
      const a = (i / 16) * Math.PI * 2;
      const wall = box(2.3, 0.85, 0.24, mat(C.stone, { roughness: 1 }), Math.cos(a) * 6.1, 0.42, Math.sin(a) * 6.1);
      wall.rotation.y = -a + Math.PI / 2;
      wall.castShadow = true;
      g.add(wall);
      for (let mI = -1; mI <= 1; mI += 2) {
        const mer = box(0.22, 0.2, 0.26, mat(C.stoneDark), Math.cos(a) * 6.1, 0.95, Math.sin(a) * 6.1);
        mer.rotation.y = -a + Math.PI / 2;
        mer.translateX(mI * 0.7);
        g.add(mer);
      }
    }
    // 깃대
    for (const [bx, bz] of [[-5.6, 0], [5.6, 0]]) {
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
    const l = new THREE.PointLight(color, intensity * 1.7, 15, 2);
    l.position.set(x, 2.2, z);
    g.add(l);
    lamps.push(l);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), emis(0xffd9a0, 2.0));
    bulb.position.set(x, 1.9, z);
    g.add(bulb);
    g.add(box(0.07, 1.9, 0.07, mat(C.woodDark), x, 0.95, z));
  }

  // 화로(모닥불) — 불꽃 입자 포함
  function addCampfire(g, x, z, scale = 1) {
    const fire = new THREE.Group();
    fire.position.set(x, 0, z);
    for (let i = 0; i < 5; i++) {
      const log = cyl(0.06 * scale, 0.06 * scale, 0.7 * scale, mat(C.woodDark), 5);
      log.rotation.set(Math.PI / 2, 0, (i / 5) * Math.PI);
      log.position.y = 0.08;
      fire.add(log);
    }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16 * scale, 8, 6), emis(0xff8a3a, 1.6));
    glow.position.y = 0.22 * scale;
    fire.add(glow);
    const fl = new THREE.PointLight(0xff8a3a, 4.2 * scale, 9, 2);
    fl.position.y = 0.6;
    fire.add(fl);
    lamps.push(fl);
    // 불꽃 입자
    const n = 26;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(n * 3);
    const seeds = new Float32Array(n);
    for (let i = 0; i < n; i++) { pPos[i * 3] = (Math.random() - 0.5) * 0.3; pPos[i * 3 + 1] = Math.random() * 0.9; pPos[i * 3 + 2] = (Math.random() - 0.5) * 0.3; seeds[i] = Math.random(); }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xffa04a, size: 0.09 * scale, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    fire.add(pts);
    flames.push({ geo: pGeo, seeds, base: new THREE.Vector3(x, 0, z), h: 1.1 * scale });
    animated.push({ kind: 'fire', obj: glow });
    g.add(fire);
    return fire;
  }

  function walker(g, radius, speed, phase, color, opts = {}, y = 0.3) {
    const person = makePerson(color, opts);
    person.position.y = 0.02;
    person.scale.setScalar(1.2);
    g.add(person);
    walkers.push({ obj: person, radius, speed, phase, y, kind: 'orbit' });
    return person;
  }
  // 도시당 주민 8명 — 상인·경비병·짐꾼·주민 실루엣 다양화
  const WALKER_BOOK = [
    { c: 0x3c4652, o: { spear: true, hat: 'cap', hatColor: 0x39404e } },
    { c: 0x54402f, o: { sack: true } },
    { c: 0x2e3830, o: { spear: true } },
    { c: 0x6a4a30, o: { bag: true, hat: 'brim' } },
    { c: 0x4a4230, o: { hat: 'brim', hatColor: 0x7a6a48 } },
    { c: 0x54402f, o: { sack: true, hat: 'cap', hatColor: 0x6b5a3a } },
    { c: 0x3f4a34, o: { bag: true } },
    { c: 0x5c3a34, o: { hat: 'hood' } },
  ];
  function addWalkers(g, seedPhase = 0) {
    WALKER_BOOK.forEach((w, i) => {
      const radius = 2.1 + ((i * 0.61) % 2.6);
      const speed = 0.2 + ((i * 0.37) % 0.3);
      walker(g, radius, speed, seedPhase + i * 0.79, w.c, w.o);
    });
  }

  // ① 아르덴 성 — 이중 성벽 · 대성당 첨탑 · 성채 2배
  {
    const g = pad('arden');
    // 성채(keep)
    const keep = box(4.6, 5.6, 4.6, mat(C.stone), 0, 3.1, 0);
    keep.castShadow = true;
    g.add(keep);
    const keepTop = box(5.1, 0.3, 5.1, mat(C.stoneDark), 0, 6.0, 0);
    g.add(keepTop);
    const keepRoof = cone(3.7, 2.1, mat(C.roofDark, { flatShading: true }), 4);
    keepRoof.position.set(0, 7.2, 0);
    keepRoof.rotation.y = Math.PI / 4;
    keepRoof.castShadow = true;
    g.add(keepRoof);
    for (const [sx, sz] of [[-2.7, -2.7], [2.7, -2.7], [-2.7, 2.7], [2.7, 2.7]]) {
      const t = cyl(0.75, 0.9, 6.4, mat(C.stone), 8);
      t.position.set(sx, 3.4, sz);
      t.castShadow = true;
      g.add(t);
      const roof = cone(1.05, 1.7, mat(C.roof, { flatShading: true }), 8);
      roof.position.set(sx, 7.4, sz);
      g.add(roof);
      const tw = box(0.18, 0.3, 0.02, emis(C.window, 1.2), sx, 5.0, sz + 0.86);
      g.add(tw);
    }
    // 이중 성벽(내곽)
    for (let i = 0; i < 12; i++) {
      if (i % 6 === 0) continue;
      const a = (i / 12) * Math.PI * 2;
      const wall = box(2.1, 1.5, 0.3, mat(C.stone, { roughness: 1 }), Math.cos(a) * 4.0, 0.75, Math.sin(a) * 4.0);
      wall.rotation.y = -a + Math.PI / 2;
      wall.castShadow = true;
      g.add(wall);
    }
    // 대성당 — 첨탑 쌍둥이 + 장미창
    const nave = box(2.4, 2.9, 4.3, mat(0xcfc4a8, { roughness: 0.95 }), -3.4, 1.45, 0.6);
    nave.castShadow = true;
    g.add(nave);
    const naveRoof = cone(1.85, 1.7, mat(0x3d4a5c, { flatShading: true }), 4);
    naveRoof.position.set(-3.4, 3.75, 0.6);
    naveRoof.rotation.y = Math.PI / 4;
    naveRoof.castShadow = true;
    g.add(naveRoof);
    for (const dz of [-1.7, 1.7]) {
      const tower = box(0.95, 5.6, 0.95, mat(0xcfc4a8, { roughness: 0.95 }), -3.4, 2.8, 0.6 + dz);
      tower.castShadow = true;
      g.add(tower);
      const spire = cone(0.78, 2.2, mat(0x3d4a5c, { flatShading: true }), 8);
      spire.position.set(-3.4, 6.7, 0.6 + dz);
      g.add(spire);
      g.add(box(0.2, 0.34, 0.02, emis(C.window, 1.4), -3.4 + 0.49, 4.4, 0.6 + dz));
    }
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 12), emis(0xffc07a, 1.5));
    rose.rotation.x = Math.PI / 2;
    rose.position.set(-3.4, 2.4, 0.6 + 2.16);
    g.add(rose);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.2), new THREE.MeshStandardMaterial({ color: 0x8c2b22, roughness: 0.9, side: THREE.DoubleSide }));
    banner.position.set(0, 2.6, 2.35);
    g.add(banner);
    animated.push({ kind: 'banner', obj: banner });
    addHouse(g, 2.9, 3.6, 1.5, 1.1, 1.3);
    addHouse(g, 4.2, 1.6, 1.3, 1.0, 1.2);
    addHouse(g, 4.1, -2.6, 1.4, 1.1, 1.2);
    addHouse(g, -1.2, -4.2, 1.3, 0.95, 1.1);
    const b1 = makeBarrel(0.22); b1.position.set(1.6, 0, -3.6); g.add(b1);
    const b2 = makeBarrel(0.22); b2.position.set(2.0, 0, -3.3); g.add(b2);
    const cr = makeCrate(0.36); cr.position.set(2.9, 0, 2.4); cr.rotation.y = 0.5; g.add(cr);
    const wp = makeWoodpile(6); wp.position.set(-1.6, 0, 3.6); g.add(wp);
    addLamp(g, -3.6, -3.6);
    addLamp(g, 3.4, 3.6, 0xffc891, 5);
    addCampfire(g, 1.2, -1.8, 0.9);
    addWalkers(g, 0.4);
    cityGroups.arden = g;
  }

  // ② 살트미어 — 대등대 · 부두(말뚝) · 크레인 · 소금 자루
  {
    const g = pad('saltmier');
    const lh = cyl(0.85, 1.3, 6.2, mat(0xd9d2c2, { roughness: 0.95 }), 14);
    lh.position.set(-3.4, 3.3, -2.0);
    lh.castShadow = true;
    g.add(lh);
    const lhBand = cyl(1.06, 1.12, 1.1, mat(0x8c2b22, { roughness: 0.9 }), 14);
    lhBand.position.set(-3.4, 4.4, -2.0);
    g.add(lhBand);
    const cap = cyl(1.2, 1.2, 0.24, mat(C.stoneDark), 14);
    cap.position.set(-3.4, 6.5, -2.0);
    g.add(cap);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8), emis(0xffd9a0, 2.4));
    lamp.position.set(-3.4, 6.85, -2.0);
    g.add(lamp);
    const beamPivot = new THREE.Group();
    beamPivot.position.set(-3.4, 6.85, -2.0);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.9, 13, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc891, transparent: true, opacity: 0.045, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 7.2;
    beamPivot.add(beam);
    g.add(beamPivot);
    animated.push({ kind: 'beam', obj: beamPivot });
    addLamp(g, -3.4, -2.0, 0xffc891, 5);
    // 소금 자루 더미
    for (let i = 0; i < 9; i++) {
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), mat(0xe6d6b4, { roughness: 1 }));
      sack.position.set(0.8 + (i % 3) * 0.55, 0.3 + Math.floor(i / 3) * 0.44, 2.0 + (i % 2) * 0.3);
      sack.scale.set(1, 0.82, 0.9);
      sack.castShadow = true;
      g.add(sack);
    }
    addHouse(g, 2.4, -3.0, 2.0, 1.3, 1.6, 0xcfc5ae);
    addHouse(g, 4.4, 1.4, 1.4, 1.1, 1.3, 0xbfb6a2);
    addHouse(g, 1.2, 3.6, 1.5, 1.05, 1.3, 0xd6cbb4);
    // 부두 — 물 위로 길게, 나무 말뚝
    const pier = box(7.4, 0.14, 1.6, mat(C.wood), 0, 0.34, 6.2);
    pier.castShadow = true;
    g.add(pier);
    for (const px of [-3.0, -1.0, 1.0, 3.0]) {
      for (const pz of [5.6, 6.8]) {
        const piling = cyl(0.09, 0.1, 1.3, mat(C.woodDark), 6);
        piling.position.set(px, -0.35, pz);
        g.add(piling);
      }
    }
    // 크레인 — A프레임 + 밧줄 + 상자
    const crane = new THREE.Group();
    crane.position.set(2.6, 0, 5.0);
    for (const s of [-1, 1]) {
      const leg = box(0.12, 3.4, 0.12, mat(C.wood), s * 0.5, 1.7, 0);
      leg.rotation.z = s * 0.16;
      crane.add(leg);
    }
    const arm = box(3.6, 0.14, 0.14, mat(C.wood), 1.3, 3.35, 0);
    arm.rotation.z = 0.18;
    crane.add(arm);
    const rope = box(0.03, 1.7, 0.03, mat(0x8a7a5c), 2.5, 2.5, 0);
    crane.add(rope);
    const hang = makeCrate(0.4);
    hang.position.set(2.5, 1.55, 0);
    crane.add(hang);
    crane.castShadow = true;
    g.add(crane);
    const b3 = makeBarrel(0.24); b3.position.set(-2.2, 0, 3.8); g.add(b3);
    const cr2 = makeCrate(0.4); cr2.position.set(3.8, 0, 3.0); cr2.rotation.y = 0.3; g.add(cr2);
    addWalkers(g, 1.1);
    cityGroups.saltmier = g;
  }

  // ③ 벨카르 — 대형 용광로 · 광산 레일 · 광차 · 연기
  {
    const g = pad('velkar');
    const hill = cone(3.8, 3.4, mat(C.rock, { flatShading: true }), 7);
    hill.position.set(-2.8, 1.7, -2.4);
    hill.scale.set(1.3, 0.9, 1.2);
    hill.castShadow = true;
    g.add(hill);
    const mouth = box(1.5, 1.5, 0.16, new THREE.MeshStandardMaterial({ color: 0x0b0908, roughness: 1 }), -2.8, 1.05, -0.6);
    g.add(mouth);
    // 광산 레일 + 광차
    for (const rx of [-0.22, 0.22]) {
      const rail = box(5.4, 0.06, 0.08, mat(0x6a6258, { metalness: 0.6, roughness: 0.4 }), -0.6 + rx * 0, 0.14, -0.05 + rx);
      rail.rotation.y = 0.28;
      g.add(rail);
    }
    for (let i = 0; i < 7; i++) {
      const sleeper = box(0.62, 0.05, 0.16, mat(C.woodDark), -3.0 + i * 0.8, 0.09, -0.05);
      sleeper.rotation.y = 0.28;
      g.add(sleeper);
    }
    const mcart = new THREE.Group();
    mcart.add(box(0.66, 0.4, 0.5, mat(0x4a4038, { metalness: 0.4, roughness: 0.6 }), 0, 0.3, 0));
    const ore = box(0.56, 0.16, 0.4, mat(0x7d6b4a, { roughness: 1 }), 0, 0.56, 0);
    mcart.add(ore);
    mcart.position.set(-0.4, 0, -0.05);
    mcart.rotation.y = 0.28;
    g.add(mcart);
    // 대형 용광로
    const smelter = cyl(0.95, 1.35, 4.6, mat(C.stoneDark, { roughness: 1 }), 12);
    smelter.position.set(3.8, 2.5, -1.8);
    smelter.castShadow = true;
    g.add(smelter);
    const stack = cyl(0.4, 0.5, 2.2, mat(C.stoneDark), 10);
    stack.position.set(3.8, 5.8, -1.8);
    g.add(stack);
    const fire = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), emis(0xff7a2a, 1.3));
    fire.position.set(3.8, 1.2, -1.05);
    g.add(fire);
    const forgeLight = new THREE.PointLight(0xff8a3a, 4.5, 12, 2);
    forgeLight.position.set(3.8, 2.2, -0.8);
    g.add(forgeLight);
    lamps.push(forgeLight);
    animated.push({ kind: 'fire', obj: fire });
    // 연기 입자
    {
      const n = 30;
      const sGeo = new THREE.BufferGeometry();
      const sPos = new Float32Array(n * 3);
      const sSeeds = new Float32Array(n);
      for (let i = 0; i < n; i++) { sPos[i * 3] = (Math.random() - 0.5) * 0.5; sPos[i * 3 + 1] = 6.8 + Math.random() * 2.4; sPos[i * 3 + 2] = (Math.random() - 0.5) * 0.5; sSeeds[i] = Math.random(); }
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      const smoke = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: 0x8a8578, size: 0.5, transparent: true, opacity: 0.16, depthWrite: false }));
      flames.push({ geo: sGeo, seeds: sSeeds, base: new THREE.Vector3(3.8, 6.6, -1.8), h: 3.4, smoke: true });
      g.add(smoke);
    }
    addHouse(g, 0.4, 3.2, 1.6, 1.1, 1.3, 0x8d8272);
    addHouse(g, 3.0, 3.6, 1.4, 1.0, 1.2, 0x8d8272);
    addHouse(g, 5.2, 1.0, 1.2, 1.0, 1.1, 0x83786a);
    addLamp(g, 1.0, -2.6);
    const wp2 = makeWoodpile(8); wp2.position.set(2.4, 0, 1.2); wp2.rotation.y = -0.4; g.add(wp2);
    const cr3 = makeCrate(0.38); cr3.position.set(1.4, 0, 2.6); g.add(cr3);
    addWalkers(g, 0.7);
    cityGroups.velkar = g;
  }

  // ④ 뮈렌 — 풍차 4기 · 황금 밀밭 · 대곡창 · 물레방아
  {
    const g = pad('miren');
    function windmill(x, z, s = 1) {
      const mill = cyl(0.8 * s, 1.35 * s, 4.2 * s, mat(0xd6c6a4, { roughness: 0.95 }), 10);
      mill.position.set(x, 2.1 * s, z);
      mill.castShadow = true;
      g.add(mill);
      const capM = cone(1.1 * s, 1.3 * s, mat(C.roofDark, { flatShading: true }), 8);
      capM.position.set(x, 4.8 * s, z);
      g.add(capM);
      const blades = new THREE.Group();
      blades.position.set(x, 4.2 * s, z + 0.15 * s);
      for (let i = 0; i < 4; i++) {
        const b = box(0.22 * s, 3.1 * s, 0.05, mat(C.plaster, { roughness: 1 }), 0, 0, 0);
        b.geometry.translate(0, 1.55 * s, 0);
        b.rotation.z = (i / 4) * Math.PI * 2;
        blades.add(b);
      }
      g.add(blades);
      animated.push({ kind: 'mill', obj: blades, speed: 0.9 / s });
    }
    windmill(-3.0, -1.2, 1.0);
    windmill(1.4, -3.2, 0.72);
    windmill(-4.4, 1.8, 0.66);
    windmill(2.2, -0.4, 0.58);
    // 대곡창(창고)
    const barn = box(2.6, 1.7, 3.6, mat(0x9a6a3a, { roughness: 0.95 }), 3.6, 0.85, 2.2);
    barn.castShadow = true;
    g.add(barn);
    const barnRoof = box(3.0, 0.7, 4.0, mat(C.roofDark, { flatShading: true }), 3.6, 2.0, 2.2);
    barnRoof.rotation.x = 0.0;
    g.add(barnRoof);
    g.add(box(0.7, 1.0, 0.06, mat(C.woodDark), 3.6, 0.5, 4.02));
    // 물레방아
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.11, 6, 16), mat(C.woodDark));
    wheel.position.set(-4.6, 1.3, 3.6);
    wheel.rotation.y = Math.PI / 2;
    g.add(wheel);
    animated.push({ kind: 'waterwheel', obj: wheel });
    addHouse(g, 0.8, 3.4, 1.6, 1.1, 1.3);
    addHouse(g, 3.8, 4.4, 1.3, 1.0, 1.2);
    addLamp(g, -0.8, 2.6);
    const cr4 = makeCrate(0.36); cr4.position.set(2.2, 0, 3.8); g.add(cr4);
    const cr5 = makeCrate(0.36); cr5.position.set(2.6, 0.36, 3.9); cr5.rotation.y = 0.4; g.add(cr5);
    addWalkers(g, 1.6);
    cityGroups.miren = g;
  }

  // ⑤ 카스텔 로쉬 — 해안 요새(흉벽) · 천막 시장 · 노점
  {
    const g = pad('castel');
    // 요새 성벽 + 흉벽
    const wall1 = box(5.8, 2.1, 0.55, mat(C.stone), -2.0, 1.05, -2.6);
    wall1.castShadow = true;
    g.add(wall1);
    for (let i = 0; i < 6; i++) g.add(box(0.3, 0.3, 0.6, mat(C.stoneDark), -4.4 + i * 0.95, 2.2, -2.6));
    const wall2 = box(0.55, 2.1, 4.0, mat(C.stone), -4.7, 1.05, -0.6);
    g.add(wall2);
    for (let i = 0; i < 4; i++) g.add(box(0.6, 0.3, 0.3, mat(C.stoneDark), -4.7, 2.2, -2.2 + i * 0.95));
    const gateT = cyl(0.8, 0.9, 3.0, mat(C.stoneDark), 8);
    gateT.position.set(1.0, 1.5, -2.6);
    gateT.castShadow = true;
    g.add(gateT);
    const gateRoof = cone(1.05, 1.2, mat(C.roof, { flatShading: true }), 8);
    gateRoof.position.set(1.0, 3.55, -2.6);
    g.add(gateRoof);
    const gate = box(1.5, 1.6, 0.24, new THREE.MeshStandardMaterial({ color: 0x0b0908 }), -0.4, 0.8, -2.3);
    g.add(gate);
    // 천막 시장
    const tentCols = [0x8c2b22, 0x3d4a5c, 0x9a6a3a, 0x4f6a3a];
    for (let i = 0; i < 4; i++) {
      const t = makeTent(tentCols[i]);
      t.position.set(-2.6 + (i % 2) * 1.7, 0, 1.4 + Math.floor(i / 2) * 2.0);
      t.rotation.y = Math.random();
      g.add(t);
    }
    // 노점 — 지붕 천 + 상자
    for (let i = 0; i < 3; i++) {
      const stall = new THREE.Group();
      stall.position.set(0.4 + i * 1.5, 0, 3.6);
      stall.add(box(0.9, 0.5, 0.6, mat(C.wood), 0, 0.25, 0));
      const canopy = box(1.1, 0.05, 0.8, mat(tentCols[(i + 1) % 4], { side: THREE.DoubleSide }), 0, 1.3, 0);
      canopy.rotation.x = -0.16;
      stall.add(canopy);
      for (const px of [-0.45, 0.45]) stall.add(box(0.06, 1.3, 0.06, mat(C.woodDark), px, 0.65, 0.3));
      stall.add(box(0.06, 1.3, 0.06, mat(C.woodDark), -0.45, 0.65, -0.3), box(0.06, 1.3, 0.06, mat(C.woodDark), 0.45, 0.65, -0.3));
      g.add(stall);
    }
    addHouse(g, 2.6, 1.8, 1.5, 1.1, 1.3, 0xcbb896);
    addHouse(g, 0.4, 5.0, 1.4, 1.0, 1.2, 0xbfae8e);
    addHouse(g, 4.4, 4.0, 1.4, 1.1, 1.3, 0xc4b294);
    addLamp(g, -3.8, 2.0);
    addLamp(g, 3.6, 2.8, 0xffc891, 5);
    addCampfire(g, 1.8, 2.0, 1.0);
    const b5 = makeBarrel(0.24); b5.position.set(-1.2, 0, 4.8); g.add(b5);
    const b6 = makeBarrel(0.24); b6.position.set(-1.7, 0, 5.1); g.add(b6);
    // 항구 소형 배
    const boat = new THREE.Group();
    boat.add(box(2.4, 0.5, 0.9, mat(C.woodDark), 0, 0.42, 0));
    const mast = box(0.07, 2.1, 0.07, mat(C.woodDark), 0, 1.6, 0);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.5), new THREE.MeshStandardMaterial({ color: 0x8c2b22, roughness: 0.95, side: THREE.DoubleSide }));
    sail.position.set(0.16, 1.7, 0);
    boat.add(mast, sail);
    boat.position.set(5.4, 0.4, 4.4);
    boat.rotation.y = -0.6;
    animated.push({ kind: 'boat', obj: boat });
    g.add(boat);
    addWalkers(g, 0.2);
    cityGroups.castel = g;
  }


  // ── 도시 핀 — 3D 대륙 위에서 목적지를 바로 고른다(탭). 황동 기둥 + 보석 + 고리.
  const pinRoot = new THREE.Group();
  pinRoot.visible = false;
  scene.add(pinRoot);
  const pins = {};
  const pinPickables = [];
  const pinBrass = new THREE.MeshStandardMaterial({ color: C.brass, metalness: 0.9, roughness: 0.35, emissive: 0x4a3410, emissiveIntensity: 0.5, envMapIntensity: 1.0 });
  const pinGem = new THREE.MeshStandardMaterial({ color: 0xE0B36A, metalness: 0.75, roughness: 0.3, emissive: 0x8a5f1c, emissiveIntensity: 0.85 });
  const pinRingMat = new THREE.MeshStandardMaterial({ color: 0xCFA95E, metalness: 0.85, roughness: 0.32, emissive: 0x5a4416, emissiveIntensity: 0.45 });
  const pinDestMat = new THREE.MeshStandardMaterial({ color: 0xFFF6E0, metalness: 0.5, roughness: 0.2, emissive: 0xffe0a0, emissiveIntensity: 2.4 });
  for (const [id, p] of Object.entries(CITY_POS)) {
    const g = new THREE.Group();
    const base = CITY_LEVEL[id] + 0.3;
    g.position.set(p.x, base, p.z);
    const pole = cyl(0.045, 0.06, 4.2, pinBrass, 6);
    pole.position.y = 2.1;
    pole.castShadow = false;
    g.add(pole);
    const tip = cyl(0, 0.42, 0.7, pinBrass, 6);
    tip.position.y = 4.5;
    g.add(tip);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.045, 5, 24), pinRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 4.0;
    g.add(ring);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), pinGem);
    gem.position.y = 5.1;
    g.add(gem);
    // 탭 판정용 투명 구 — 손가락이 닿는 반경을 넓힌다.
    const hit = new THREE.Mesh(new THREE.SphereGeometry(2.0, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.y = 4.8;
    g.add(hit);
    for (const m of [pole, tip, ring, gem, hit]) { m.userData.cityId = id; pinPickables.push(m); }
    pinRoot.add(g);
    pins[id] = { group: g, gem, ring, hit };
  }
  // 도시 자체도 탭 대상 — 핀을 정확히 못 눌러도 도시를 누르면 열린다.
  for (const [id, g] of Object.entries(cityGroups)) g.userData.cityId = id;

  // ── 심연 던전·레이드 랜드마크 3종 — 거대 세계지도 위에서 바로 보이고 탭하면 심연으로 진입 ──
  const DUNGEON_SPOTS = [
    { id: 'crypt', name: '고딕 지하묘지', bx: -24, bz: 6, kind: 'crypt', col: 0x8fb8e0 },
    { id: 'altar', name: '불타는 심연 제단 · 레이드', bx: 18, bz: 14, kind: 'altar', col: 0xff5a1a },
    { id: 'gate', name: '잊힌 심연의 관문', bx: 24, bz: 10, kind: 'gate', col: 0xb06bff },
  ];
  const dungeonLandmarks = [];
  const lmStone = mat(0x4a463f, { roughness: 0.95 });
  const lmDark = mat(0x1e1b18, { roughness: 1 });
  const lmFlame = emis(0xff8a2a, 2.6);
  const lmHole = new THREE.MeshBasicMaterial({ color: 0x030407 });
  for (const sp of DUNGEON_SPOTS) {
    const x = sp.bx * MAP, z = sp.bz * MAP;
    const base = Math.max(0.3, heightAt(x, z));
    const g = new THREE.Group();
    g.position.set(x, base, z);
    g.scale.setScalar(1.25);
    if (sp.kind === 'crypt') {
      // 고딕 지하묘지 — 석조 영묘 입구 · 첨두 아치 · 계단 · 횃불
      g.add(shadowize(box(7.2, 5.2, 2.4, lmStone, 0, 2.6, 0)));
      g.add(box(8.0, 0.7, 3.0, lmDark, 0, 5.4, 0));
      g.add(box(2.6, 3.6, 0.4, lmHole, 0, 1.8, 1.25));
      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.26, 6, 16, Math.PI), lmStone); arch.position.set(0, 3.6, 1.35); g.add(arch);
      g.add(box(0.5, 4.0, 0.5, lmStone, -1.5, 2.0, 1.4), box(0.5, 4.0, 0.5, lmStone, 1.5, 2.0, 1.4));
      g.add(box(5.0, 0.35, 1.0, lmDark, 0, 0.2, 2.1), box(4.2, 0.35, 0.9, lmDark, 0, 0.55, 1.6));
      for (const sx of [-2.9, 2.9]) {
        g.add(box(0.55, 5.4, 0.75, lmStone, sx, 2.7, 1.45));
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.8, 6), lmFlame); f.position.set(sx, 4.7, 1.8); g.add(f);
      }
      // 푸른 영혼빛 문
      const soul = box(2.0, 3.0, 0.1, emis(sp.col, 1.2), 0, 1.8, 1.22); soul.material.transparent = true; soul.material.opacity = 0.55; g.add(soul);
    } else if (sp.kind === 'altar') {
      // 불타는 심연 제단(보스 레이드 입구) — 흑요석 단 · 뿔 기둥 · 거대 화로 · 뿔 해골 아이콘
      g.add(box(9.0, 0.6, 7.0, lmDark, 0, 0.3, 0), box(7.0, 0.6, 5.2, lmStone, 0, 0.9, 0), box(5.0, 0.6, 3.4, lmDark, 0, 1.5, 0));
      for (const sx of [-3.4, 3.4]) {
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 5.4, 7), lmStone));
        g.children[g.children.length - 1].position.set(sx, 3.6, -1.8);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.2, 6), lmDark); horn.position.set(sx * 1.22, 6.4, -1.8); horn.rotation.z = sx > 0 ? -0.55 : 0.55; g.add(horn);
        const fire = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.5, 7), lmFlame); fire.position.set(sx, 5.2, 1.4); g.add(fire);
      }
      const core = box(2.2, 1.4, 1.2, lmFlame, 0, 2.6, 0); g.add(core);
      // 뿔 달린 해골 보스 아이콘 — 떠서 빙빙 회전
      const skull = new THREE.Group(); skull.position.set(0, 6.8, 0);
      const hd = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), emis(0xff3a1a, 2.2)); hd.scale.set(1, 0.9, 0.95); skull.add(hd);
      for (const sx of [-1, 1]) {
        const h1 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.1, 6), lmDark); h1.position.set(sx * 0.8, 0.7, 0); h1.rotation.z = sx * -0.7; skull.add(h1);
        const h2 = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.8, 6), lmDark); h2.position.set(sx * 1.3, 1.2, 0); h2.rotation.z = sx * -1.25; skull.add(h2);
      }
      g.add(skull);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.08, 5, 26), emis(0xff7a2a, 2.0)); halo.rotation.x = Math.PI / 2; halo.position.set(0, 5.6, 0); g.add(halo);
      g.userData.skull = skull; g.userData.halo = halo;
    } else {
      // 잊힌 심연의 관문 — 부서진 고딕 아치 + 보랏빛 룬
      g.add(box(0.9, 5.6, 1.0, lmStone, -2.0, 2.8, 0), box(0.9, 4.2, 1.0, lmStone, 2.0, 2.1, 0));
      const arc = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.34, 6, 16, Math.PI), lmStone); arc.position.set(0, 4.6, 0); g.add(arc);
      const rift = box(3.0, 4.4, 0.12, emis(sp.col, 1.6), 0, 2.3, 0); rift.material.transparent = true; rift.material.opacity = 0.66; g.add(rift);
      g.add(box(4.6, 0.4, 1.6, lmDark, 0, 0.2, 0.6));
    }
    // 탭 판정용 투명 구
    const hit = new THREE.Mesh(new THREE.SphereGeometry(5.2, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.set(0, 3.4, 0);
    g.add(hit);
    g.traverse((o) => { if (o.isMesh) o.userData.cityId = 'dungeon:' + sp.id; });
    hit.userData.cityId = 'dungeon:' + sp.id;
    pinPickables.push(hit);
    scene.add(g);
    dungeonLandmarks.push({ ...sp, group: g, x, z });
  }

  let pinsOn = false, pinDest = null, pinHere = null;
  function setCityPins(on, dest = null, here = null) {
    const next = !!on;
    if (next !== pinsOn) { pinsOn = next; pinRoot.visible = next; }
    if (here !== pinHere) {
      pinHere = here || null;
      for (const [id, p] of Object.entries(pins)) p.group.visible = id !== pinHere;
    }
    setDestination(dest);
  }
  function setDestination(dest) {
    if (dest === pinDest && !(dest == null && pinDest == null)) return;
    pinDest = dest || null;
    for (const [id, p] of Object.entries(pins)) {
      const on = id === pinDest;
      p.ring.material = on ? pinDestMat : pinRingMat;
      p.gem.material = on ? pinDestMat : pinGem;
      p.group.scale.setScalar(on ? 1.3 : 1);
    }
  }

  // ── 목적지 안내 — 황금 항로 곡선 + 화살촉 + 도착지 빛기둥(3D 지형 위에 직접 그린다)
  const guideRoot = new THREE.Group();
  guideRoot.visible = false;
  scene.add(guideRoot);
  const guideGold = new THREE.MeshStandardMaterial({
    color: 0xF2C874, emissive: 0xB8801F, emissiveIntensity: 1.35,
    metalness: 0.55, roughness: 0.32, transparent: true, opacity: 0.95, depthWrite: false,
  });
  const guideBeamMat = new THREE.MeshBasicMaterial({
    color: 0xFFD98A, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
  let guideKey = null, guideArrow = null, guideRing = null, guideSpin = null;

  /** from→to 곡선 — 있으면 기존 항로, 없으면 두 도시를 잇는 완만한 호. */
  function guideCurveFor(from, to, route) {
    const key = from + '>' + to;
    const found = (route === 'sea' ? seaCurves[key] : routeCurves[key]) || routeCurves[key] || seaCurves[key];
    if (found) return found;
    const A = CITY_POS[from], Bc = CITY_POS[to];
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = A.x + (Bc.x - A.x) * t, z = A.z + (Bc.z - A.z) * t;
      pts.push(new THREE.Vector3(x, 0, z));
    }
    return new THREE.CatmullRomCurve3(pts);
  }

  function clearGuide() {
    const wasVisible = guideRoot.visible;
    guideRoot.visible = false;
    guideKey = null;
    guideArrow = null; guideRing = null; guideSpin = null;
    while (guideRoot.children.length) {
      const ch = guideRoot.children[0];
      guideRoot.remove(ch);
      ch.geometry?.dispose?.();
    }
    if (wasVisible && !overviewOn) restoreCityView();
  }

  /** 목적지 고르는 순간 — 대륙 전체를 한눈에(도시 이름표가 모두 보이는 지도 뷰). */
  let overviewOn = false;
  function setOverview(on) {
    const next = !!on;
    if (next === overviewOn) return;
    overviewOn = next;
    if (overviewOn) {
      if (mode.name !== 'city') return;
      orbit.des.target.set(0, 2.5, 0);
      orbit.des.radius = 130 * MAP;
      orbit.des.phi = 0.74;
    } else if (!guideRoot.visible) {
      restoreCityView();
    }
  }

  /** 목적지 안내를 지우면 도시 기본 구도로 돌아간다. */
  function restoreCityView() {
    if (mode.name !== 'city' || !mode.city) return;
    const p = CITY_POS[mode.city];
    const aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
    orbit.des.target.set(p.x, CITY_LEVEL[mode.city] + 3.0, p.z);
    orbit.des.radius = aspect < 0.8 ? 50 : 28;
    orbit.des.phi = 0.8;
  }

  /** 목적지까지의 황금 화살표·빛기둥. null이면 지운다. */
  function setGuide(next) {
    if (!next || !next.to || !next.from || next.to === next.from) { clearGuide(); return false; }
    const key = next.from + '>' + next.to + ':' + (next.route || 'road');
    if (key === guideKey && guideRoot.visible) return true;
    clearGuide();
    guideKey = key;
    const base = guideCurveFor(next.from, next.to, next.route);
    // 지면에 묻히지 않게 살짝 띄운 사본
    const pts = base.getPoints(48).map((p) => new THREE.Vector3(p.x, Math.max(heightAt(p.x, p.z), p.y) + 2.3, p.z));
    const curve = new THREE.CatmullRomCurve3(pts);
    guideRoot.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 72, 0.3, 6, false), guideGold));
    // 화살촉 — 진행 방향을 그대로 가리킨다(원뿔 +Y축을 눕힌다).
    const head = new THREE.Group();
    const cone3d = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3.4, 9), guideGold);
    cone3d.rotation.x = Math.PI / 2;
    head.add(cone3d);
    const ap = curve.getPointAt(0.6), an = curve.getPointAt(0.66);
    head.position.copy(ap);
    head.userData.y0 = ap.y;
    head.rotation.y = Math.atan2(an.x - ap.x, an.z - ap.z);
    guideRoot.add(head);
    guideArrow = head;
    // 도착지 — 빛기둥 + 회전 고리
    const dp = CITY_POS[next.to], dy = Math.max(heightAt(dp.x, dp.z), 0);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.5, 18, 14, 1, true), guideBeamMat);
    beam.position.set(dp.x, dy + 9, dp.z);
    guideRoot.add(beam);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.11, 6, 40), guideGold);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(dp.x, dy + 0.5, dp.z);
    guideRoot.add(ring);
    guideRing = ring;
    const spin = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.05, 6, 32), guideGold);
    spin.rotation.x = Math.PI / 2;
    spin.position.set(dp.x, dy + 1.6, dp.z);
    guideRoot.add(spin);
    guideSpin = spin;
    guideRoot.visible = true;
    // 두 도시가 한 화면에 들어오게 카메라를 벌린다 — 화살표가 보여야 안내가 된다.
    if (mode.name === 'city') {
      const A = CITY_POS[next.from], B2 = CITY_POS[next.to];
      const mx = (A.x + B2.x) / 2, mz = (A.z + B2.z) / 2;
      const dist = Math.hypot(B2.x - A.x, B2.z - A.z);
      orbit.des.target.set(mx, Math.max(heightAt(mx, mz), 0) + 2.5, mz);
      orbit.des.radius = clamp(Math.max(44, dist * 1.25), 44, 120 * MAP);
      orbit.des.phi = 0.86;
    }
    return true;
  }

  // ── 도시 이름표 — 3D 도시를 화면 좌표로 투영해 UI가 이름표를 얹는다.
  const projV = new THREE.Vector3();
  function cityScreens() {
    camera.updateMatrixWorld();
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    const out = {};
    for (const [id, p] of Object.entries(CITY_POS)) {
      projV.set(p.x, CITY_LEVEL[id] + 8.2, p.z).project(camera);
      out[id] = {
        x: (projV.x * 0.5 + 0.5) * w,
        y: (-projV.y * 0.5 + 0.5) * h,
        visible: projV.z > -1 && projV.z < 1,
        onScreen: projV.x > -1.1 && projV.x < 1.1 && projV.y > -1.1 && projV.y < 1.1,
      };
    }
    return out;
  }

  // ── 황동 천구(아스트롤라베)
  const armillary = new THREE.Group();
  armillary.position.set(0, 44, -12 * MAP);
  armillary.scale.setScalar(2.1);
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

  // ── 플레이어 캐러밴 — 등급에 따라 진화한다
  const caravanRig = { group: new THREE.Group(), wheels: [], horses: [], driver: null, escorts: [], lantern: null, tier: -1 };
  function buildCaravanTier(tier) {
    if (caravanRig.tier === tier) return;
    caravanRig.tier = tier;
    const parent = caravanRig.group;
    while (parent.children.length) {
      const ch = parent.children[0];
      parent.remove(ch);
      ch.traverse?.((o) => { o.geometry?.dispose?.(); });
    }
    const cfg = [
      { horses: 1, bedLen: 1.7, bedW: 0.95, canopyR: 0.55, escorts: 2, cavalry: false, scale: 1.05 },
      { horses: 2, bedLen: 2.2, bedW: 1.1, canopyR: 0.66, escorts: 2, cavalry: false, scale: 1.2 },
      { horses: 2, bedLen: 2.7, bedW: 1.25, canopyR: 0.78, escorts: 2, cavalry: true, banner: 0x8c2b22, scale: 1.35 },
    ][tier] || {};
    const rig = makeWagon(cfg);
    parent.add(rig.group);
    caravanRig.wheels = rig.wheels;
    caravanRig.horses = rig.horses;
    caravanRig.driver = rig.driver;
    caravanRig.escorts = rig.escorts;
    caravanRig.lantern = rig.lantern;
  }
  buildCaravanTier(0);
  caravanRig.group.visible = false;
  scene.add(caravanRig.group);
  let wheelSpin = 0;

  // ── 라이벌 상단 마차 2대 — 교역로를 따라 오간다
  const rivals = [];
  const RIVAL_ROUTES = ['arden>saltmier', 'velkar>castel'];
  RIVAL_ROUTES.forEach((key, i) => {
    const rig = makeWagon({
      horses: 2, bedLen: 2.3, bedW: 1.1, canopyR: 0.68, escorts: 2, cavalry: false,
      banner: i ? 0x2e4a3a : 0x3a4a6a, scale: 1.15,
    });
    rig.group.visible = true;
    scene.add(rig.group);
    rivals.push({ rig, curve: routeCurves[key] || null, t: i ? 0.3 : 0.7, dir: i ? 1 : -1, speed: 0.024 + i * 0.007, key });
  });

  // ── 범선 3척 — 바다를 순항한다
  const ships = [];
  const SHIP_ROUTES = [
    { r: 64 * MAP, a0: 0.4, sp: 0.008, sail: 0xe4dccb, flag: 0x8c2b22 },
    { r: 72 * MAP, a0: 2.6, sp: -0.005, sail: 0xd6cbb4, flag: 0x2e4a3a },
    { r: 58 * MAP, a0: 4.5, sp: 0.010, sail: 0xcbb896, flag: 0x3a4a6a },
  ];
  SHIP_ROUTES.forEach((cfg, i) => {
    const ship = makeShip({ sailColor: cfg.sail, flag: cfg.flag, len: 5.0 + i * 0.9 });
    scene.add(ship);
    ships.push({ obj: ship, r: cfg.r, a: cfg.a0, sp: cfg.sp, phase: i * 2.1 });
  });

  // ── 플레이어 범선 — 해상 항로를 고르면 마차 대신 이 배가 출항한다
  const shipRig = makeShip({ hullColor: 0x3f2c1c, sailColor: 0xe9dcc0, flag: 0x8c2b22, len: 7.4 });
  shipRig.scale.setScalar(1.12);
  shipRig.visible = false;
  {
    // 선수 깃발과 선수등
    const bowLight = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), emis(0xffc07a, 2.6));
    bowLight.position.set(4.4, 1.5, 0);
    shipRig.add(bowLight);
    const bowLamp = new THREE.PointLight(0xffb271, 4.2, 12, 2);
    bowLamp.position.set(4.4, 1.7, 0);
    shipRig.add(bowLamp);
  }
  scene.add(shipRig);

  // ── 야영 연출 — 모닥불 + 둘러앉은 호위/상단원 + 천막과 마차(턴을 넘길 때 한 번씩)
  const CAMP_SCALE = 1.5;
  let camp = null;
  {
    const g = new THREE.Group();
    g.visible = false;
    addCampfire(g, 0, 0, 1.8);
    // 지면 화광 — 모닥불이 땅에 번지는 빛
    const glowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.4, 24),
      new THREE.MeshBasicMaterial({ color: 0xff9a4a, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    glowDisc.rotation.x = -Math.PI / 2;
    glowDisc.position.y = 0.04;
    g.add(glowDisc);
    const tent = makeTent(0x5c4a32);
    tent.position.set(-2.1, 0, -1.6);
    tent.scale.setScalar(1.25);
    g.add(tent);
    const wood = makeWoodpile(6);
    wood.position.set(0.9, 0, 1.2);
    g.add(wood);
    const crate1 = makeCrate(0.5); crate1.position.set(1.5, 0, 0.35); g.add(crate1);
    const crate2 = makeCrate(0.4); crate2.position.set(1.75, 0, 0.95); g.add(crate2);
    // 둘러앉은 호위·상단원 4인 — 다리를 접고 불을 본다
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.55;
      const man = makePerson(i % 2 ? 0x2e3830 : 0x3c4652, { hat: i === 1 ? 'brim' : 'hood', spear: i === 2 });
      man.position.set(Math.cos(a) * 1.0, -0.12, Math.sin(a) * 1.0);
      man.rotation.y = -a + Math.PI / 2;
      man.scale.setScalar(1.02);
      const parts = man.userData.parts;
      parts.legL.rotation.x = -1.25;
      parts.legR.rotation.x = -1.25;
      parts.armL.rotation.x = 0.55;
      parts.armR.rotation.x = 0.45;
      g.add(man);
    }
    scene.add(g);
    camp = { group: g, age: 0, ttl: 5.2, alive: false };
  }

  // ── 반딧불
  const flyGeo = new THREE.BufferGeometry();
  const flyN = 140;
  const flyPos = new Float32Array(flyN * 3);
  const flySeed = new Float32Array(flyN);
  for (let i = 0; i < flyN; i++) {
    const p = Object.values(CITY_POS)[i % 5];
    flyPos[i * 3] = p.x + (Math.random() - 0.5) * 11;
    flyPos[i * 3 + 1] = 0.9 + Math.random() * 2.6;
    flyPos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 11;
    flySeed[i] = Math.random() * 10;
  }
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  const flies = new THREE.Points(flyGeo, new THREE.PointsMaterial({ color: 0xffca86, size: 0.1, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(flies);

  // ── 후처리 — EffectComposer/Bloom 초기화·렌더 실패 시 기본 renderer.render로 자동 폴백(검은 화면 방지)
  let composer = null, bloom = null, basicFallback = false;
  try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.5, 0.88);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  } catch (e) {
    composer = null; bloom = null; basicFallback = true;
  }
  function drawFrame() {
    if (composer && !basicFallback) {
      try { composer.render(); return; } catch (e) { basicFallback = true; composer = null; }
    }
    renderer.render(scene, camera);
  }
  // ?devqa=1 옵트인 훅이 설치된 경우에만 실제 render begin/end를 통지한다(기본 OFF · 실패해도 게임 무영향).
  // beginRender는 측정 개시만, endRender(ticket,{success:ok})는 draw 성공 후에만 success:true(throw 시 false로 invalid 기록·query는 finally에서 정리).
  function renderFrame() {
    const dq = typeof globalThis !== 'undefined' ? globalThis.__DARKSALT_DEVQA__ : null;
    if (!dq || typeof dq.beginRender !== 'function') { drawFrame(); return; }
    let ticket = null;
    let ok = false;
    try { ticket = dq.beginRender({ canvas, gl: renderer.getContext ? renderer.getContext() : null, scenario: 'darksalt-world' }); } catch (e) { ticket = null; }
    try { drawFrame(); ok = true; } finally { try { dq.endRender(ticket, { success: ok }); } catch (e) { /* QA 훅 실패는 게임 무영향 */ } }
  }
  // WebGL 컨텍스트 로스트 복구 — 캔버스가 검게 죽지 않게
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; }, false);
  canvas.addEventListener('webglcontextrestored', () => { try { resize(); } catch (e) { /* */ } clock.getDelta(); if (alive && !raf) raf = requestAnimationFrame(frame); }, false);

  // ── 카메라 오빗
  const orbit = {
    theta: 0.62, phi: 0.7, radius: 175 * MAP,
    target: new THREE.Vector3(0, 2, 2),
    des: { theta: 0.62, phi: 0.7, radius: 175 * MAP, target: new THREE.Vector3(0, 2, 2) },
    auto: true, lastInput: 0,
  };
  const mode = { name: 'title' };
  let caravanCurve = null;
  let travelTarget = 0;
  let travelProgress = 0;
  let paused = false;
  let vessel = 'wagon';
  const caravanPos = new THREE.Vector3();
  let travelFacingDot = 1;

  function setScene(next) {
    const changed = next.mode !== mode.name || next.city !== mode.city || next.from !== mode.from || next.to !== mode.to || (next.route || null) !== (mode.route || null);
    mode.name = next.mode;
    mode.city = next.city;
    mode.from = next.from;
    mode.to = next.to;
    mode.route = next.route;
    if (!changed) return;
    orbit.lastInput = performance.now();
    if (next.mode === 'travel' && next.from && next.to) {
      vessel = next.route === 'sea' ? 'ship' : 'wagon';
      const key = next.from + '>' + next.to;
      const rev = next.to + '>' + next.from;
      caravanCurve = vessel === 'ship'
        ? (seaCurves[key] || seaCurves[rev] || null)
        : (routeCurves[key] || routeCurves[rev] || null);
      caravanRig.group.visible = vessel === 'wagon';
      shipRig.visible = vessel === 'ship';
      travelProgress = typeof next.progress === 'number' ? next.progress : 0.05;
      travelTarget = travelProgress;
      const aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
      orbit.des.radius = vessel === 'ship' ? (aspect < 1.75 ? 30 : 22) : (aspect < 1.75 ? 44 : 33);
      orbit.des.phi = vessel === 'ship' ? 1.02 : 0.9;
      // 범선은 옆에서 보여야 돚이 산다 — 진행 방향의 수직으로 카메라를 세운다.
      if (vessel === 'ship' && caravanCurve) {
        const t0 = clamp(travelProgress, 0, 1);
        const a = caravanCurve.getPointAt(t0);
        const b = caravanCurve.getPointAt(Math.min(1, t0 + 0.03));
        const heading = Math.atan2(b.z - a.z, b.x - a.x);
        orbit.des.theta = heading + Math.PI * 0.3;
      }
      orbit.auto = false;
    } else if (next.city) {
      caravanRig.group.visible = false;
      shipRig.visible = false;
      const p = CITY_POS[next.city];
      orbit.des.target.set(p.x, CITY_LEVEL[next.city] + 3.0, p.z);
      const aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
      orbit.des.radius = next.mode === 'title' ? 175 * MAP : (aspect < 0.8 ? 50 : 28);
      orbit.des.phi = 0.8;
      orbit.auto = true;
    } else {
      caravanRig.group.visible = false;
      shipRig.visible = false;
      orbit.des.target.set(0, 0.5, 1);
      orbit.des.radius = 175 * MAP;
      orbit.des.phi = 0.7;
      orbit.auto = true;
    }
  }

  /** 야영 — 지도 위 상단 옆에서 모닥불이 피었다가 사라진다. */
  function playCamp({ city, at } = {}) {
    if (!camp) return false;
    let pos;
    if (at && at.x != null) pos = new THREE.Vector3(at.x, 0, at.z);
    else if (mode.name === 'travel' && caravanRig.group.visible) pos = caravanRig.group.position.clone().add(new THREE.Vector3(-4.2, 0, 3.6));
    else {
      // 도시 씬 — 카메라 쪽으로 비껴 앉은 빈터. 어느 각도에서 보든 시야 안에 온다.
      const p = CITY_POS[city] || CITY_POS.arden;
      const th = orbit.theta + 0.55;
      pos = new THREE.Vector3(p.x + Math.cos(th) * 9.0, 0, p.z + Math.sin(th) * 9.0);
    }
    pos.y = Math.max(heightAt(pos.x, pos.z), -0.4) + 0.04;
    camp.group.position.copy(pos);
    camp.group.rotation.y = -orbit.theta + Math.PI * 0.62;
    camp.group.scale.setScalar(0.35 * CAMP_SCALE);
    camp.group.visible = true;
    camp.age = 0;
    camp.alive = true;
    // 잠시 카메라가 모닥불을 돌아본다(끝나면 원래 구도로).
    if (camp.prev) { orbit.des.target.copy(camp.prev.target); orbit.des.radius = camp.prev.radius; orbit.des.phi = camp.prev.phi; orbit.auto = camp.prev.auto; }
    camp.prev = { target: orbit.des.target.clone(), radius: orbit.des.radius, phi: orbit.des.phi, auto: orbit.auto, mode: mode.name };
    const cityP = CITY_POS[city] || CITY_POS.arden;
    orbit.des.target.set((pos.x * 0.62) + (cityP.x * 0.38), pos.y + 1.4, (pos.z * 0.62) + (cityP.z * 0.38));
    orbit.des.radius = Math.min(orbit.des.radius, 15.5);
    orbit.des.phi = 0.92;
    orbit.auto = false;
    return true;
  }

  function setTravelProgress(p, { pause } = {}) {
    paused = !!pause;
    if (pause) { travelTarget = travelProgress; return; }
    if (p > travelProgress) travelTarget = Math.min(1, p);
  }

  function setCaravanTier(tier) {
    buildCaravanTier(clamp(Number(tier) || 0, 0, 2));
  }

  // ── 입력(드래그 회전 · 휠/핀치 줌)
  const pointers = new Map();
  let lastPinch = 0;
  canvas.style.touchAction = 'none';
  // 탭(짧게 눌렀다 떼기)과 드래그를 구분한다 — HUD/드로어 조작은 캔버스에 닿지 않는다.
  let tapStart = null, gestureMoved = false, gestureMulti = false;
  let tapCb = null;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function cityAt(clientX, clientY) {
    if (!pinsOn) return null;
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pinPickables, false);
    if (hits.length && hits[0].object.userData.cityId) return hits[0].object.userData.cityId;
    const cityHits = raycaster.intersectObjects(Object.values(cityGroups), true);
    for (const h of cityHits) {
      let o = h.object;
      while (o) { if (o.userData && o.userData.cityId) return o.userData.cityId; o = o.parent; }
    }
    return null;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas) return;
    if (pointers.size === 0) { tapStart = { x: e.clientX, y: e.clientY, t: performance.now() }; gestureMoved = false; gestureMulti = false; }
    else gestureMulti = true;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.lastInput = performance.now();
    canvas.setPointerCapture?.(e.pointerId);
    if (pointers.size === 2) lastPinch = pinchDist();
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) > 9) gestureMoved = true;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.lastInput = performance.now();
    if (pointers.size === 1) {
      orbit.des.theta -= (e.clientX - prev.x) * 0.006;
      orbit.des.phi = clamp(orbit.des.phi - (e.clientY - prev.y) * 0.004, 0.3, 1.32);
      orbit.auto = false;
    } else if (pointers.size === 2) {
      const d = pinchDist();
      if (lastPinch) orbit.des.radius = clamp(orbit.des.radius * (lastPinch / d), 8, 200 * MAP);
      lastPinch = d;
    }
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = 0;
    if (pointers.size === 0) {
      const quick = tapStart && !gestureMoved && !gestureMulti && performance.now() - tapStart.t < 700;
      tapStart = null;
      if (quick) {
        const id = cityAt(e.clientX, e.clientY);
        if (tapCb) tapCb(id, { x: e.clientX, y: e.clientY });
      }
    }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.des.radius = clamp(orbit.des.radius * (1 + Math.sign(e.deltaY) * 0.08), 8, 200 * MAP);
    orbit.lastInput = performance.now();
    orbit.auto = false;
  }, { passive: false });

  function pinchDist() {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }

  function placeOnCurve(rig, curve, t, dir = 1) {
    const p = curve.getPointAt(clamp(t, 0, 1));
    // 이동 방향(+dir)을 본다 — 역주행(dir=-1)이면 말 머리도 뒤로 돌린다.
    const ahead = curve.getPointAt(clamp(t + 0.008 * dir, 0, 1));
    rig.group.position.copy(p);
    faceAlong(rig.group, ahead.x - p.x, ahead.z - p.z);
    rig.group.userData.facingDot = facingDot(rig.group.rotation.y, ahead.x - p.x, ahead.z - p.z);
    return p;
  }

  // ── 루프
  let raf = 0, alive = true, visible = true;
  const clock = new THREE.Clock();
  let renderCount = 0;
  const seaPosAttr = seaGeo.attributes.position;
  const seaColAttr = seaGeo.attributes.color;
  const seaXY = seaPosAttr.array.slice();
  const tmpCol = new THREE.Color();

  function frame() {
    if (!alive) return;
    const dt = Math.min(0.05, clock.getDelta());
    const t = performance.now() / 1000;

    // 도시 핀 — 살아 있는 표식(떠 있는 보석 + 도는 고리)
    if (pinRoot.visible) {
      for (const p of Object.values(pins)) {
        p.gem.position.y = 5.1 + Math.sin(t * 1.7 + p.group.position.x * 0.2) * 0.16;
        p.gem.rotation.y = t * 0.9;
        p.ring.rotation.z = t * 0.5;
      }
    }

    // 심연 랜드마크 — 레이드 제단의 뿔 해골·고리 회전
    for (const lm of dungeonLandmarks) {
      const sk = lm.group.userData.skull;
      if (sk) { sk.rotation.y = t * 0.8; sk.position.y = 6.8 + Math.sin(t * 1.9) * 0.25; }
      const hl = lm.group.userData.halo;
      if (hl) hl.rotation.z = t * 0.9;
    }

    // 카메라
    if (orbit.auto && performance.now() - orbit.lastInput > 3500) orbit.des.theta += dt * 0.035;
    orbit.theta += (orbit.des.theta - orbit.theta) * Math.min(1, dt * 3);
    orbit.phi += (orbit.des.phi - orbit.phi) * Math.min(1, dt * 3);
    orbit.radius += (orbit.des.radius - orbit.radius) * Math.min(1, dt * 2.6);

    // 여행: 마차 또는 범선 이동
    if (mode.name === 'travel' && caravanCurve) {
      travelProgress += (travelTarget - travelProgress) * Math.min(1, dt * 1.35);
      const p = clamp(travelProgress, 0, 1);
      const pt = caravanCurve.getPointAt(p);
      const ahead = caravanCurve.getPointAt(Math.min(1, p + 0.01));
      const dirX = ahead.x - pt.x, dirZ = ahead.z - pt.z;
      if (vessel === 'ship') {
        // 범선 — 파도에 뜨고, 돛이 바람을 먹는다. 뱃머리는 진행 방향.
        shipRig.position.set(pt.x, pt.y + Math.sin(t * 1.25) * 0.11, pt.z);
        faceAlong(shipRig, dirX, dirZ);
        travelFacingDot = facingDot(shipRig.rotation.y, dirX, dirZ);
        shipRig.rotation.z = Math.sin(t * 1.05) * 0.055;
        if (shipRig.userData.sail) shipRig.userData.sail.rotation.x = Math.sin(t * 1.1) * 0.06;
        caravanPos.copy(shipRig.position);
        orbit.des.target.set(pt.x, pt.y + (paused ? -1.6 : 2.0), pt.z);
      } else {
        caravanRig.group.position.copy(pt);
        faceAlong(caravanRig.group, dirX, dirZ);
        travelFacingDot = facingDot(caravanRig.group.rotation.y, dirX, dirZ);
        caravanRig.group.position.y = pt.y + Math.sin(t * 9) * 0.03;
        caravanPos.copy(caravanRig.group.position);
        orbit.des.target.set(pt.x, pt.y + (paused ? -2.4 : 0.8), pt.z);
        wheelSpin += dt * 3.4;
        caravanRig.wheels.forEach((w) => { w.rotation.z = wheelSpin; });
        caravanRig.horses.forEach((h, hi) => { h.legs.forEach((leg, i) => { leg.rotation.z = Math.sin(t * 7 + hi * 0.9 + i * 1.2) * 0.5; }); });
        if (caravanRig.driver) caravanRig.driver.userData.parts.legL.rotation.z = 0.1;
      }
    }

    // 야영 — 피었다가 사그라지는 모닥불
    if (camp && camp.alive) {
      camp.age += dt;
      const k = camp.age / camp.ttl;
      const grow = Math.min(1, k / 0.18);
      const fade = k > 0.78 ? Math.max(0, (1 - k) / 0.22) : 1;
      camp.group.scale.setScalar(0.35 + 0.65 * grow * (0.55 + 0.45 * fade));
      camp.group.scale.multiplyScalar(CAMP_SCALE);
      camp.group.position.y += 0;
      if (k >= 1) {
        camp.alive = false;
        camp.group.visible = false;
        if (camp.prev) {
          if (mode.name === camp.prev.mode) {
            orbit.des.target.copy(camp.prev.target);
            orbit.des.radius = camp.prev.radius;
            orbit.des.phi = camp.prev.phi;
            orbit.auto = camp.prev.auto;
          }
          camp.prev = null;
        }
      }
    }

    // 라이벌 상단 마차
    for (const rv of rivals) {
      if (!rv.curve) continue;
      rv.t += rv.dir * rv.speed * dt;
      if (rv.t > 1) { rv.t = 1; rv.dir = -1; }
      if (rv.t < 0) { rv.t = 0; rv.dir = 1; }
      placeOnCurve(rv.rig, rv.curve, rv.t, rv.dir);
      rv.rig.group.position.y += Math.sin(t * 8 + rv.t * 40) * 0.02;
      rv.rig.wheels.forEach((w) => { w.rotation.z += dt * 3.2 * rv.dir; });
      rv.rig.horses.forEach((h, hi) => { h.legs.forEach((leg, i) => { leg.rotation.z = Math.sin(t * 6.4 + hi * 0.9 + i * 1.2) * 0.48; }); });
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
      // 바다 — 파도 + 파문 하이라이트(정점 컬러)
      const sp2 = seaPosAttr.array;
      const sc2 = seaColAttr.array;
      for (let i = 0; i < sp2.length; i += 3) {
        const x = seaXY[i], z = seaXY[i + 2];
        const w = Math.sin(x * 0.22 + t * 0.7) * 0.12 + Math.cos(z * 0.19 - t * 0.55) * 0.1;
        sp2[i + 1] = w;
        const k = 0.66 + (w + 0.22) / 0.44 * 0.95;
        const c = tmpCol.copy(seaBase).lerp(seaHi, clamp((w + 0.22) / 0.44, 0, 1) * 0.8);
        sc2[i] = c.r * k; sc2[i + 1] = c.g * k; sc2[i + 2] = c.b * k;
      }
      seaPosAttr.needsUpdate = true;
      seaColAttr.needsUpdate = true;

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
        if (a.kind === 'mill') a.obj.rotation.x += dt * (a.speed || 0.9);
        if (a.kind === 'waterwheel') a.obj.rotation.z += dt * 0.5;
        if (a.kind === 'boat') { a.obj.position.y = 0.4 + Math.sin(t * 1.6 + (a.obj.userData.phase || 0)) * 0.06; a.obj.rotation.z = Math.sin(t * 1.4 + (a.obj.userData.phase || 0)) * 0.03; }
        if (a.kind === 'banner') a.obj.rotation.y = Math.sin(t * 1.7) * 0.12;
        if (a.kind === 'fire') a.obj.scale.setScalar(0.85 + Math.sin(t * 9) * 0.12 + Math.sin(t * 21) * 0.06);
        if (a.kind === 'beam') a.obj.rotation.x = t * 0.5;
      }
      // 범선 순항
      for (const s of ships) {
        s.a += s.sp * dt;
        const x = Math.cos(s.a) * s.r, z = Math.sin(s.a) * s.r;
        s.obj.position.set(x, -0.62 + Math.sin(t * 1.1 + s.phase) * 0.14, z);
        // 원을 도는 속도 벡터(-sin a, cos a)·sp 방향으로 뱃머리를 세운다.
        const vx = -Math.sin(s.a) * s.sp, vz = Math.cos(s.a) * s.sp;
        faceAlong(s.obj, vx, vz);
        s.facingDot = facingDot(s.obj.rotation.y, vx, vz);
        s.obj.rotation.z = Math.sin(t * 1.2 + s.phase) * 0.045;
        s.obj.userData.sail.rotation.x = Math.sin(t * 0.9 + s.phase) * 0.04;
      }
      // 불꽃·연기 입자
      for (const f of flames) {
        const arr = f.geo.attributes.position.array;
        for (let i = 0; i < f.seeds.length; i++) {
          arr[i * 3 + 1] += dt * (f.smoke ? 0.7 : 1.3) * (0.6 + f.seeds[i] * 0.8);
          arr[i * 3] += Math.sin(t * 2 + f.seeds[i] * 9) * dt * 0.18;
          if (arr[i * 3 + 1] > f.base.y + f.h) {
            arr[i * 3] = (Math.random() - 0.5) * 0.3;
            arr[i * 3 + 1] = f.base.y;
            arr[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
          }
        }
        f.geo.attributes.position.needsUpdate = true;
      }
      armillary.rotation.y += dt * 0.06;
      armillary.children[2].rotation.z += dt * 0.02;
      // 목적지 안내 — 황금 화살표가 숨 쉬고, 도착 고리·빛기둥이 돈다
      if (guideRoot.visible) {
        guideGold.emissiveIntensity = 1.15 + Math.sin(t * 3.1) * 0.35;
        if (guideArrow) guideArrow.position.y = guideArrow.userData.y0 + Math.sin(t * 2.1) * 0.28;
        if (guideRing) guideRing.rotation.z = t * 0.7;
        if (guideSpin) guideSpin.rotation.z = -t * 1.1;
        guideBeamMat.opacity = 0.16 + Math.sin(t * 2.4) * 0.05;
      }
      // 반딧불
      const fp = flyGeo.attributes.position.array;
      for (let i = 0; i < flyN; i++) {
        fp[i * 3 + 1] += Math.sin(t * 0.8 + flySeed[i]) * dt * 0.25;
        fp[i * 3] += Math.cos(t * 0.5 + flySeed[i]) * dt * 0.12;
      }
      flyGeo.attributes.position.needsUpdate = true;
      // 등불 흔들림
      lamps.forEach((l, i) => { l.userData.base = l.userData.base || l.intensity; l.intensity = l.userData.base * (0.9 + Math.sin(t * 5.5 + i) * 0.08); });
      if (caravanRig.lantern) caravanRig.lantern.scale.setScalar(0.94 + Math.sin(t * 8) * 0.08);
    }

    renderFrame();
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
    const w = Math.max(1, canvas.clientWidth || window.innerWidth || 1);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight || 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (composer) { try { composer.setSize(w, h); bloom?.setSize?.(w, h); } catch (e) { basicFallback = true; composer = null; renderer.setSize(w, h, false); } }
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
    setCaravanTier,
    setCityPins,
    setDestination,
    onCanvasTap(fn) { tapCb = fn; },
    cityAt,
    setGuide,
    setOverview,
    cityScreens,
    get mapScale() { return MAP; },
    get fallbackBasic() { return basicFallback; },
    playCamp,
    focusCity(id) { setScene({ mode: 'city', city: id }); },
    stats() {
      return {
        walkers: walkers.length,
        ships: ships.length,
        rivalWagons: rivals.length,
        caravanTier: caravanRig.tier,
        cities: Object.keys(cityGroups).length,
        shadows: renderer.shadowMap.enabled,
        pointLights: lamps.length,
        seaRoutes: Object.keys(seaCurves).length,
        seaBuoys: scene.children.filter((o) => o.geometry && o.geometry.type === 'CylinderGeometry').length,
        campBuilt: !!camp,
        mapScale: MAP,
        guide: guideRoot.visible,
      };
    },
    debug() {
      return {
        mode: mode.name, route: mode.route || null, vessel,
        radius: orbit.radius, desRadius: orbit.des.radius,
        target: orbit.target.toArray().map((v) => +v.toFixed(2)),
        caravan: caravanRig.group.position.toArray().map((v) => +v.toFixed(2)),
        ship: shipRig.position.toArray().map((v) => +v.toFixed(2)),
        visible: caravanRig.group.visible, shipVisible: shipRig.visible,
        progress: travelProgress, target2: travelTarget, tier: caravanRig.tier,
        camp: camp ? { alive: camp.alive, visible: camp.group.visible, at: camp.group.position.toArray().map((v) => +v.toFixed(2)) } : null,
        guide: guideKey,
        mapScale: MAP,
        // 마차 정면(로컬 +X)이 세계에서 향하는 방향 — 진행 방향과 같은지 검증용
        facing: [+Math.cos(caravanRig.group.rotation.y).toFixed(3), -Math.sin(caravanRig.group.rotation.y).toFixed(3)],
        facingDot: +travelFacingDot.toFixed(3),
        rivals: rivals.map((r) => ({
          t: +r.t.toFixed(3), dir: r.dir,
          facing: [+Math.cos(r.rig.group.rotation.y).toFixed(3), -Math.sin(r.rig.group.rotation.y).toFixed(3)],
          facingDot: +(r.rig.group.userData.facingDot || 0).toFixed(3),
        })),
        ships: ships.map((s) => ({ facing: [+Math.cos(s.obj.rotation.y).toFixed(3), -Math.sin(s.obj.rotation.y).toFixed(3)], a: +s.a.toFixed(3), facingDot: +(s.facingDot || 0).toFixed(3) })),
      };
    },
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
      composer?.dispose?.();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
