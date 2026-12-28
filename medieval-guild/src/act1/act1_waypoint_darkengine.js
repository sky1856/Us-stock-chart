/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — 거점 고정 이동 포탈(웨이포인트) 「푸른 룬 석조 아치」
 * act1_waypoint_darkengine.js  (ES module · Three.js r169 로컬 벤더 · 0원 절차 자산)
 * ─────────────────────────────────────────────────────────────────────────────
 * · 박지훈 님 확정(2026-12-28 #65):
 *     "마을에도 포탈 설치" · "마을 사이드에 넣어" · "망루도 사이드" ·
 *     "처음엔 아무연결도 없으니 반응무" · "촌장마을은 밟으면 푸른빛 깨어나지만 연결된곳은 없음"
 *     시안: downloads/waypoint-portal-ui-mockup.png (다크 에스프레소 + 앤틱 골드 + 푸른 룬 아치)
 *   → 거점(고향 마을 · 동쪽 망루 · 아덴 외성 · 아덴 내성)에 세우는 **고정** 포탈.
 *     처음에는 꺼진 돌(잠든 상태 — 룬이 흐릿하고 빛이 없다) → 플레이어가 밟으면 **푸른빛으로 깨어난다**.
 *     개인 귀환 포탈(portal_diablo_darkengine.js · 소용돌이 균열)과는 모양(석조 아치)·색(청백 룬)이 완전히 다르다.
 *
 * · 외형 (높이 3.35m × 폭 2.1m · 1유닛 = 1m, y=0 지면, 정면 +Z):
 *     ① 강돌 단상(원형 계단) + 지면 룬 링 데칼(원형 룬 16종 · Additive)
 *     ② 돌기둥 2개 + 반원 아치(Torus) + 꼭대기 주춧돌 — 잠들면 회색 돌, 깨면 푸른 룬 발광
 *     ③ 아치 안쪽 「푸른 룬 막(膜)」 GLSL — 개방 시 소용돌이 빛, 잠들면 거의 투명
 *     ④ 기둥 세로 룬 띠 · 아치 원호 룬 띠 · 중앙 룬 표식 (CanvasTexture 절차 룬 · Additive)
 *     ⑤ 푸른 PointLight(맥동) + 상승하는 룬 티끌 70
 *
 * · API:
 *     import { createWaypointPortal, WAYPOINT_PORTAL_SPEC } from './act1_waypoint_darkengine.js';
 *     const wp = createWaypointPortal(THREE, { position: {x,y,z}, rotationY, awake: false });
 *     scene.add(wp.group);
 *     wp.update(dt, camera);        // 호스트 루프(자동 rAF 없음 — autoLoop 옵션으로 켤 수 있음)
 *     wp.awaken();                  // 0→1 푸른빛 점등 (약 0.95s)
 *     wp.setAwake(true, true);      // 저장본 복원 — 즉시 깨어난 상태
 *     wp.isAwake(); wp.getState(); wp.dispose();
 *
 * · Math.random 금지(시드 mulberry32 고정) · 외부 이미지/사운드 파일 0 · document 없으면 텍스처 생략 안전.
 * ========================================================================== */
import * as THREE_NS from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'act1_waypoint_darkengine';
export const MODULE_VERSION = '1.0.0';

export const WAYPOINT_PORTAL_SPEC = Object.freeze({
  archHalfW: 0.85,          // 기둥 중심 반폭 (m)
  pillarW: 0.36, pillarH: 2.12, pillarD: 0.42,
  archTube: 0.16,
  daisR: 1.62, daisH: 0.16,
  triggerRadius: 1.45,      // 밟으면 깨어나고 이동 포탈 창이 열리는 반경 (m)
  awakeDuration: 0.95,      // 잠든 돌 → 푸른빛 점등 시간 (s)
  lightColor: 0x5fb4ff,
  lightAwakeIntensity: 15.0,
  lightDistance: 15.0,
  particleCount: 70,
  dormantRune: 0x7f8ea0,    // 잠든 상태 룬(흐릿한 회청)
  awakeRune: 0xbfe8ff       // 깨어난 룬(청백)
});

const TAU = Math.PI * 2;
const RUNE_GLYPHS = [
  [[[0, -0.5], [0, 0.5]], [[0, -0.32], [0.34, -0.06]], [[0, 0.02], [0.34, 0.28]]],
  [[[0, -0.5], [0, 0.5]], [[0, -0.5], [0.32, -0.22], [0.32, 0.18], [0, 0.5]]],
  [[[0, -0.5], [0, 0.5]], [[0, -0.22], [0.30, 0.02], [0, 0.26]]],
  [[[0, -0.5], [0, 0.5]], [[0, -0.42], [0.30, -0.16]], [[0, -0.14], [0.30, 0.12]]],
  [[[0, -0.5], [0, 0.5]], [[0, -0.5], [0.30, -0.28], [0, -0.05]], [[0, -0.05], [0.32, 0.46]]],
  [[[0.24, -0.46], [-0.02, -0.14], [0.26, 0.22]]],
  [[[-0.32, -0.42], [0.32, 0.42]], [[0.32, -0.42], [-0.32, 0.42]]],
  [[[0, -0.5], [0, 0.5]], [[0, -0.42], [0.30, -0.18], [0, -0.02]]],
  [[[-0.28, -0.5], [-0.28, 0.5]], [[0.28, -0.5], [0.28, 0.5]], [[-0.28, -0.14], [0.28, 0.14]]],
  [[[0, -0.5], [0, 0.5]], [[-0.28, -0.16], [0.28, 0.16]]],
  [[[0, -0.5], [0, 0.5]]],
  [[[-0.22, -0.48], [-0.04, -0.20], [0.22, -0.42]], [[0.22, 0.48], [0.04, 0.20], [-0.22, 0.42]]],
  [[[-0.26, -0.5], [-0.26, 0.02], [0.26, -0.2], [0.26, -0.5]], [[-0.26, 0.5], [-0.26, 0.02], [0.26, 0.24], [0.26, 0.5]]],
  [[[0, -0.5], [0, 0.5]], [[0, -0.05], [-0.30, -0.5]], [[0, -0.05], [0.30, -0.5]]],
  [[[0.22, -0.46], [-0.16, -0.20], [0.20, 0.04], [-0.20, 0.46]]]
];

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── 절차 룬 텍스처 ① 기둥 세로 띠 (128×512) ───────────────────────────── */
function makePillarRuneCanvas(seed) {
  const W = 128, H = 512;
  const cvs = document.createElement('canvas'); cvs.width = W; cvs.height = H;
  const g = cvs.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = 'rgba(120,200,255,0.95)'; g.shadowBlur = 14;
  g.strokeStyle = 'rgba(225,244,255,0.96)'; g.lineWidth = 5;
  const rnd = mulberry32(seed);
  for (let i = 0; i < 6; i++) {
    const gl = RUNE_GLYPHS[(i * 3 + ((seed >> 2) % 5)) % RUNE_GLYPHS.length];
    const cx = W / 2, cy = 44 + i * 84;
    g.save(); g.translate(cx, cy); g.rotate((rnd() - 0.5) * 0.16);
    g.beginPath();
    for (const seg of gl) { g.moveTo(seg[0][0] * 56, seg[0][1] * 56); for (let k = 1; k < seg.length; k++) g.lineTo(seg[k][0] * 56, seg[k][1] * 56); }
    g.stroke(); g.restore();
  }
  return cvs;
}

/* ── 절차 룬 텍스처 ② 아치 원호 띠 (512×512 — RingGeometry(0.62,0.86, arc PI) 평면 UV) ── */
function makeArchRuneCanvas(seed) {
  const S = 512, cx = S / 2, cy = S / 2;
  const cvs = document.createElement('canvas'); cvs.width = S; cvs.height = S;
  const g = cvs.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = 'rgba(120,200,255,0.95)'; g.shadowBlur = 14;
  g.strokeStyle = 'rgba(225,244,255,0.96)'; g.lineWidth = 5;
  /* 바깥/안쪽 원호 테두리 (반지름 0.62~0.86 → 픽셀 반지름 184~256) */
  for (const rr of [188, 252]) {
    g.beginPath(); g.arc(cx, cy, rr, Math.PI, TAU); g.stroke();
  }
  const rnd = mulberry32(seed);
  for (let i = 0; i < 13; i++) {
    const ang = Math.PI + (i + 0.5) / 13 * Math.PI;       // 위쪽 반원(0..π → 화면 위쪽은 -y)
    const R = 220;
    const px = cx + Math.cos(ang) * R, py = cy + Math.sin(ang) * R;
    const gl = RUNE_GLYPHS[(i * 2 + 1) % RUNE_GLYPHS.length];
    g.save(); g.translate(px, py); g.rotate(ang + Math.PI / 2 + (rnd() - 0.5) * 0.12);
    g.beginPath();
    for (const seg of gl) { g.moveTo(seg[0][0] * 44, seg[0][1] * 44); for (let k = 1; k < seg.length; k++) g.lineTo(seg[k][0] * 44, seg[k][1] * 44); }
    g.stroke(); g.restore();
  }
  return cvs;
}

/* ── 절차 룬 텍스처 ③ 중앙 표식 (128×128) ───────────────────────────────── */
function makeSigilCanvas(seed) {
  const S = 128, cx = S / 2, cy = S / 2;
  const cvs = document.createElement('canvas'); cvs.width = S; cvs.height = S;
  const g = cvs.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.shadowColor = 'rgba(120,200,255,0.95)'; g.shadowBlur = 12;
  g.strokeStyle = 'rgba(230,246,255,0.98)'; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.arc(cx, cy, 52, 0, TAU); g.stroke();
  g.beginPath(); g.arc(cx, cy, 40, 0, TAU); g.lineWidth = 2.4; g.stroke();
  g.lineWidth = 5;
  const gl = RUNE_GLYPHS[(seed % 5)];
  g.save(); g.translate(cx, cy);
  g.beginPath();
  for (const seg of gl) { g.moveTo(seg[0][0] * 46, seg[0][1] * 46); for (let k = 1; k < seg.length; k++) g.lineTo(seg[k][0] * 46, seg[k][1] * 46); }
  g.stroke(); g.restore();
  return cvs;
}

/* ── 절차 룬 텍스처 ④ 지면 룬 링 데칼 (512×512 · 원형 룬 16종) ───────────── */
function makeGroundRingCanvas(seed) {
  const S = 512, cx = S / 2, cy = S / 2;
  const cvs = document.createElement('canvas'); cvs.width = S; cvs.height = S;
  const g = cvs.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = 'rgba(110,195,255,0.95)'; g.shadowBlur = 12;
  g.strokeStyle = 'rgba(215,240,255,0.95)';
  for (const rr of [228, 190, 130]) { g.lineWidth = rr === 130 ? 3 : 5; g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.stroke(); }
  /* 8방향 발광 쐐기 */
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * 136, cy + Math.sin(a) * 136); g.lineTo(cx + Math.cos(a) * 186, cy + Math.sin(a) * 186); g.lineWidth = 3; g.stroke();
  }
  const rnd = mulberry32(seed);
  for (let i = 0; i < 16; i++) {
    const ang = i / 16 * TAU;
    const px = cx + Math.cos(ang) * 209, py = cy + Math.sin(ang) * 209;
    const gl = RUNE_GLYPHS[(i * 5 + 2) % RUNE_GLYPHS.length];
    g.save(); g.translate(px, py); g.rotate(ang + Math.PI / 2 + (rnd() - 0.5) * 0.1);
    g.lineWidth = 4;
    g.beginPath();
    for (const seg of gl) { g.moveTo(seg[0][0] * 34, seg[0][1] * 34); for (let k = 1; k < seg.length; k++) g.lineTo(seg[k][0] * 34, seg[k][1] * 34); }
    g.stroke(); g.restore();
  }
  return cvs;
}

/* ── 푸른 룬 막(膜) GLSL — 아치 안쪽 소용돌이 ─────────────────────────── */
const MEMBRANE_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const MEMBRANE_FRAG = `
uniform float uTime, uAwake;
varying vec2 vUv;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = h21(i), b = h21(i + vec2(1.0, 0.0)), c = h21(i + vec2(0.0, 1.0)), d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main(){
  vec2 p = (vUv - 0.5) * 2.0;
  vec2 e = p / vec2(0.94, 0.98);
  float r = length(e);
  float th = atan(e.y, e.x);
  float edge = 1.0 - smoothstep(0.88, 1.02, r);
  float spin = th + uTime * 0.85 + (1.0 - r) * 2.4;
  float n = n2(vec2(cos(spin) * (0.6 + r * 2.6), sin(spin) * (0.6 + r * 2.6)) + vec2(uTime * 0.22, -uTime * 0.17));
  float arms = 0.5 + 0.5 * sin(spin * 2.0 + n * 5.2 - uTime * 1.1 + r * 2.6);
  float bright = clamp((n * 0.7 + arms * 0.55 + 0.10) * (0.25 + 0.9 * smoothstep(0.05, 0.95, r)), 0.0, 1.0);
  vec3 cVoid = vec3(0.010, 0.030, 0.120);
  vec3 cDeep = vec3(0.030, 0.150, 0.520);
  vec3 cMid  = vec3(0.120, 0.470, 0.960);
  vec3 cHi   = vec3(0.720, 0.930, 1.000);
  vec3 col = mix(cVoid, cDeep, smoothstep(0.05, 0.35, bright));
  col = mix(col, cMid, smoothstep(0.30, 0.68, bright));
  col = mix(col, cHi,  smoothstep(0.70, 1.02, bright));
  col += cHi * pow(max(0.0, 1.0 - r), 3.0) * 0.18;
  float a = edge * (0.035 + 0.80 * clamp(uAwake, 0.0, 1.0));
  gl_FragColor = vec4(col * (0.30 + 0.95 * uAwake), a);
}
`;

/* ═══════════════════════════════════════════════════════════════════════════
   createWaypointPortal(THREE, opts) — 메인 팩토리
   opts: position {x,y,z} · rotationY · awake(bool) · seed · autoLoop(bool, 기본 false)
   반환: { group, name, update(dt, camera), awaken(), setAwake(v, instant), isAwake(), getState(), dispose() }
   ═══════════════════════════════════════════════════════════════════════════ */
export function createWaypointPortal(THREEArg, optsArg = {}) {
  let T = THREEArg, opts = optsArg;
  if (!(THREEArg && THREEArg.Group)) { T = THREE_NS; opts = THREEArg || {}; }
  const SP = WAYPOINT_PORTAL_SPEC;
  const seed = (opts.seed == null ? 0x0d17a11 : opts.seed) >>> 0;
  const rnd = mulberry32(seed);
  const hasDom = (typeof document !== 'undefined');

  const root = new T.Group();
  root.name = 'WaypointPortal';

  const disposed = { v: false };
  const state = { time: 0, awake: opts.awake ? 1 : 0, target: opts.awake ? 1 : 0, flashes: 0, phase: opts.awake ? 'awake' : 'dormant' };

  /* 재질 — 잠든 돌(회색) → 깨어난 푸른 룬 */
  const stoneMat = new T.MeshStandardMaterial({ color: 0x8b8378, roughness: 0.92, metalness: 0.04, name: 'wpStone' });
  const stoneDarkMat = new T.MeshStandardMaterial({ color: 0x625b52, roughness: 0.95, metalness: 0.05, name: 'wpStoneDark' });
  const trimMat = new T.MeshStandardMaterial({ color: 0x7a7266, roughness: 0.8, metalness: 0.12, name: 'wpTrim' });

  /* ① 단상(원형 계단) */
  const dais = new T.Mesh(new T.CylinderGeometry(SP.daisR, SP.daisR + 0.14, SP.daisH, 40, 1), stoneMat);
  dais.position.y = SP.daisH / 2; dais.receiveShadow = true; dais.name = 'wpDais';
  root.add(dais);
  const daisTop = new T.Mesh(new T.CylinderGeometry(SP.daisR - 0.18, SP.daisR - 0.14, 0.05, 40, 1), stoneDarkMat);
  daisTop.position.y = SP.daisH + 0.02; daisTop.name = 'wpDaisTop'; root.add(daisTop);

  /* ② 돌기둥 2개 + 반원 아치 + 꼭대기 주춧돌 */
  const pillarGeo = new T.BoxGeometry(SP.pillarW, SP.pillarH, SP.pillarD);
  const capGeo = new T.BoxGeometry(SP.pillarW + 0.14, 0.16, SP.pillarD + 0.12);
  for (const sx of [-1, 1]) {
    const pil = new T.Mesh(pillarGeo, stoneMat);
    pil.position.set(sx * SP.archHalfW, SP.daisH + SP.pillarH / 2, 0);
    pil.castShadow = true; pil.receiveShadow = true; pil.name = 'wpPillar'; root.add(pil);
    const base = new T.Mesh(capGeo, stoneDarkMat);
    base.position.set(sx * SP.archHalfW, SP.daisH + 0.1, 0); base.castShadow = true; base.receiveShadow = true; root.add(base);
    const cap = new T.Mesh(capGeo, trimMat);
    cap.position.set(sx * SP.archHalfW, SP.daisH + SP.pillarH + 0.04, 0); cap.castShadow = true; root.add(cap);
  }
  const archY = SP.daisH + SP.pillarH + 0.08;
  const arch = new T.Mesh(new T.TorusGeometry(SP.archHalfW, SP.archTube, 10, 32, Math.PI), stoneMat);
  arch.position.set(0, archY, 0); arch.castShadow = true; arch.receiveShadow = true; arch.name = 'wpArch'; root.add(arch);
  const keystone = new T.Mesh(new T.BoxGeometry(0.34, 0.44, SP.pillarD + 0.14), trimMat);
  keystone.position.set(0, archY + SP.archHalfW + 0.06, 0); keystone.castShadow = true; keystone.name = 'wpKeystone'; root.add(keystone);

  /* ③ 아치 안쪽 푸른 룬 막(膜) */
  const memMat = new T.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAwake: { value: state.awake } },
    vertexShader: MEMBRANE_VERT, fragmentShader: MEMBRANE_FRAG,
    transparent: true, depthWrite: false, side: T.DoubleSide
  });
  const memH = SP.pillarH - 0.06;
  const membrane = new T.Mesh(new T.PlaneGeometry(SP.archHalfW * 2 - SP.pillarW * 0.7, memH), memMat);
  membrane.position.set(0, SP.daisH + 0.18 + memH / 2, 0.02);
  membrane.renderOrder = 5; membrane.name = 'wpMembrane'; membrane.frustumCulled = false;
  root.add(membrane);

  /* ④ 절차 룬 텍스처 (기둥 띠 · 아치 원호 · 중앙 표식 · 지면 링) */
  let runeMats = [], runeTexs = [], groundMat = null;
  if (hasDom) {
    const mkTex = (cvs) => { const t = new T.CanvasTexture(cvs); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; runeTexs.push(t); return t; };
    const mkRuneMat = (tex, op) => {
      const m = new T.MeshBasicMaterial({ map: tex, color: SP.dormantRune, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false });
      runeMats.push(m); return m;
    };
    /* 기둥 세로 룬 띠 — 기둥 앞면(+Z) */
    const pillarTex = mkTex(makePillarRuneCanvas(seed ^ 0x51a7));
    for (const sx of [-1, 1]) {
      const strip = new T.Mesh(new T.PlaneGeometry(0.27, 1.5), mkRuneMat(pillarTex, 0.32));
      strip.position.set(sx * SP.archHalfW, SP.daisH + 1.12, SP.pillarD / 2 + 0.012);
      strip.renderOrder = 4; strip.name = 'wpPillarRunes'; root.add(strip);
    }
    /* 아치 원호 룬 띠 — 반원 링 (위쪽 반원) */
    const archTex = mkTex(makeArchRuneCanvas(seed ^ 0x7a3c));
    const arcRing = new T.Mesh(new T.RingGeometry(0.62, 0.86, 36, 1, 0, Math.PI), mkRuneMat(archTex, 0.34));
    arcRing.position.set(0, archY, SP.pillarD / 2 + 0.01);
    arcRing.renderOrder = 4; arcRing.name = 'wpArchRunes'; root.add(arcRing);
    /* 중앙 룬 표식 — 아치 꼭대기 주춧돌 앞 */
    const sigilTex = mkTex(makeSigilCanvas(seed ^ 0x19f));
    const sigil = new T.Mesh(new T.PlaneGeometry(0.36, 0.36), mkRuneMat(sigilTex, 0.36));
    sigil.position.set(0, archY + SP.archHalfW + 0.06, SP.pillarD / 2 + 0.085);
    sigil.renderOrder = 4; sigil.name = 'wpSigil'; root.add(sigil);
    /* 지면 룬 링 데칼 — 단상 위 평면 */
    const ringTex = mkTex(makeGroundRingCanvas(seed ^ 0x3d1));
    groundMat = new T.MeshBasicMaterial({ map: ringTex, color: SP.dormantRune, transparent: true, opacity: 0.30, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false });
    const ring = new T.Mesh(new T.CircleGeometry(SP.daisR - 0.22, 40), groundMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = SP.daisH + 0.055; ring.renderOrder = 3; ring.name = 'wpGroundRing';
    root.add(ring);
  }

  /* ⑤ 푸른 PointLight (깨어날 때만) */
  const light = new T.PointLight(SP.lightColor, 0, SP.lightDistance, 2);
  light.position.set(0, 1.65, 0.8); light.name = 'wpLight'; root.add(light);

  /* ⑥ 상승 룬 티끌 (깨어날 때만) */
  const PN = SP.particleCount | 0;
  const pGeo = new T.BufferGeometry();
  const pPos = new Float32Array(PN * 3), pSeed = new Float32Array(PN * 3);
  for (let i = 0; i < PN; i++) {
    pSeed[i * 3] = rnd(); pSeed[i * 3 + 1] = rnd(); pSeed[i * 3 + 2] = rnd();
    pPos[i * 3] = (rnd() - 0.5) * 2.2; pPos[i * 3 + 1] = 0.3 + rnd() * 2.8; pPos[i * 3 + 2] = (rnd() - 0.5) * 0.9;
  }
  pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
  const pMat = new T.PointsMaterial({ color: 0x9fdcff, size: 0.085, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
  const particles = new T.Points(pGeo, pMat);
  particles.name = 'wpSparks'; particles.frustumCulled = false; particles.renderOrder = 6; root.add(particles);

  /* 위치·회전 */
  const pos = opts.position || { x: 0, y: 0, z: 0 };
  root.position.set(pos.x || 0, pos.y || 0, pos.z || 0);
  root.rotation.y = opts.rotationY || 0;

  const _tmpColor = new T.Color();
  const _cDormant = new T.Color(SP.dormantRune), _cAwake = new T.Color(SP.awakeRune);

  function applyVisuals() {
    const a = state.awake;
    const t = state.time;
    const pulse = 0.9 + 0.1 * Math.sin(t * 2.2) + 0.04 * Math.sin(t * 5.1 + 0.7);

    memMat.uniforms.uTime.value = t;
    memMat.uniforms.uAwake.value = a;
    membrane.visible = a > 0.01;

    /* 룬 — 잠들면 흐릿한 회청, 깨면 청백 발광 */
    _tmpColor.copy(_cDormant).lerp(_cAwake, a);
    for (let i = 0; i < runeMats.length; i++) {
      runeMats[i].color.copy(_tmpColor);
      const base = i < 2 ? 0.30 : (i === 3 ? 0.42 : 0.32);
      runeMats[i].opacity = base + (0.68 + 0.12 * Math.sin(t * 2.6 + i)) * a;
    }
    if (groundMat) {
      groundMat.color.copy(_tmpColor);
      groundMat.opacity = 0.26 + (0.62 + 0.08 * Math.sin(t * 1.9)) * a;
    }
    light.intensity = SP.lightAwakeIntensity * a * pulse;
    pMat.opacity = 0.88 * a;
    if (a > 0.01) {
      const pos3 = pGeo.attributes.position.array;
      for (let i = 0; i < PN; i++) {
        const sp = 0.22 + pSeed[i * 3 + 2] * 0.5;
        let y = pos3[i * 3 + 1] + sp * 0.016;
        if (y > 3.15) y = 0.25 + pSeed[i * 3] * 0.5;
        pos3[i * 3 + 1] = y;
        pos3[i * 3] = (pSeed[i * 3] - 0.5) * 2.2 + Math.sin(t * 0.9 + i) * 0.08;
        pos3[i * 3 + 2] = (pSeed[i * 3 + 1] - 0.5) * 0.9 + Math.cos(t * 0.7 + i * 1.3) * 0.06;
      }
      pGeo.attributes.position.needsUpdate = true;
    }
  }

  function update(dtRaw) {
    if (disposed.v) return;
    const dt = Math.min(0.05, Math.max(0.0001, dtRaw == null ? 0.016 : dtRaw));
    state.time += dt;
    if (state.awake !== state.target) {
      const step = dt / SP.awakeDuration;
      if (state.awake < state.target) { state.awake = Math.min(state.target, state.awake + step); if (state.awake >= 1) { state.awake = 1; state.flashes++; state.phase = 'awake'; } }
      else { state.awake = Math.max(state.target, state.awake - step); if (state.awake <= 0) state.phase = 'dormant'; }
    }
    applyVisuals();
  }

  function setAwake(v, instant) {
    state.target = v ? 1 : 0;
    if (instant) { state.awake = state.target; state.phase = v ? 'awake' : 'dormant'; }
    else state.phase = v ? 'awakening' : 'dormant';
    applyVisuals();
    return state.awake;
  }
  function awaken(instant) { state.flashes += instant ? 0 : 0; return setAwake(true, !!instant); }
  function isAwake() { return state.target === 1; }
  function getState() {
    return { phase: state.phase, awake: Math.round(state.awake * 1000) / 1000, target: state.target, time: Math.round(state.time * 100) / 100, flashes: state.flashes, lightIntensity: Math.round(light.intensity * 100) / 100, particles: PN, position: { x: root.position.x, y: root.position.y, z: root.position.z } };
  }
  function dispose() {
    if (disposed.v) return;
    disposed.v = true;
    root.traverse((o) => {
      if (o.geometry) { try { o.geometry.dispose(); } catch (e) {} }
      if (o.material) { try { o.material.dispose(); } catch (e) {} }
    });
    for (let i = 0; i < runeTexs.length; i++) { try { runeTexs[i].dispose(); } catch (e) {} }
    if (root.parent) root.parent.remove(root);
  }

  applyVisuals();

  let rafId = 0;
  if (opts.autoLoop && typeof requestAnimationFrame === 'function') {
    let last = 0;
    const tick = (now) => {
      if (disposed.v) return;
      rafId = requestAnimationFrame(tick);
      const dt = last ? (now - last) / 1000 : 0.016; last = now;
      update(dt);
    };
    rafId = requestAnimationFrame(tick);
  }

  return {
    group: root, name: 'WaypointPortal',
    update, awaken, setAwake, isAwake, getState, dispose,
    stopLoop: () => { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } },
    spec: SP
  };
}

export default createWaypointPortal;
