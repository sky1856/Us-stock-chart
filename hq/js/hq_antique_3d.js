(() => {
'use strict';
/* ChoKo QUANT 골동품 가게 — 3D 스테이지. 처음부터 새로 작성한 파일입니다.
   순수 WebGL1 + 절차적 지오메트리만 사용합니다. 외부 엔진, GLB, 이미지 없음.
   사진(assets/antique-store-interior.webp)은 WebGL이 실패했을 때의 폴백으로만 씁니다.
   장면: 어두운 목재 가게 내부, 황동, 따뜻한 전등, 유리 진열장 안의 청자 매병. */
const $ = (id) => document.getElementById(id);
const canvas = $('aqCanvas'), fallback = $('aqFallback'), slider = $('aqAngle'),
  statusEl = $('aqStatus'), stage = $('aqStage');
if (!canvas || !fallback || !statusEl) return;
const reduced = (() => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } })();

/* ---------- 정보 패널: 카운터에 이미 표시된 값만 그대로 읽습니다 ---------- */
const infoStage = stage, infoToggle = $('aqInfoToggle');
function syncOffer() {
  const t = $('storeTitle'), g = $('storeGrade'), p = $('storePrice'), r = $('storeRoll');
  const it = $('aqInfoTitle'), ig = $('aqInfoGrade'), ip = $('aqInfoPrice'), ir = $('aqInfoRoll');
  if (!it || !t) return;
  const title = (t.textContent || '').trim();
  it.textContent = title || '오늘의 제안을 확인해 주세요';
  if (ig && g) { ig.className = g.className; ig.textContent = g.textContent || ''; }
  if (ip && p) ip.textContent = (p.textContent || '').trim() || '—';
  if (ir && r) ir.textContent = (r.textContent || '').trim();
}
function syncOwned() {
  const el = $('aqInfoOwned'), list = $('storeOwned');
  if (!el || !list) return;
  const rows = list.querySelectorAll('li .item-grade');
  const items = list.querySelectorAll('li');
  if (!items.length) { el.textContent = '보유품을 확인하는 중입니다.'; return; }
  if (!rows.length) { el.textContent = '아직 보유한 골동품이 없습니다.'; return; }
  el.textContent = '보유 ' + rows.length + '개 · 자세한 목록은 아래 ‘내 골동품’을 보세요.';
}
function syncBalance() {
  const b = $('storeBalance'), t = $('aqBalance');
  if (b && t) t.textContent = (b.textContent || '').trim() || 'G 지갑 확인 중';
}
function syncStrip() {
  const titleEl = $('aqStripTitle'), dotsEl = $('aqStripDots'), rollEl = $('storeRoll'), t = $('storeTitle');
  if (!titleEl) return;
  const title = t ? (t.textContent || '').trim() : '';
  titleEl.textContent = title || '오늘의 제안을 확인해 주세요';
  if (!dotsEl) return;
  const m = rollEl ? (/오늘\s*(\d+)\s*\//.exec(rollEl.textContent || '') || null) : null;
  const used = m ? Math.min(3, Math.max(0, parseInt(m[1], 10) || 0)) : 0;
  dotsEl.querySelectorAll('.aq-dot').forEach((d, i) => d.classList.toggle('on', i < used));
  dotsEl.setAttribute('aria-label', m ? ('오늘 탐색 ' + used + ' / 3회') : '오늘 탐색 횟수');
}
if (infoToggle && infoStage) infoToggle.addEventListener('click', () => {
  const closed = infoStage.classList.toggle('aq-info-closed');
  infoToggle.setAttribute('aria-expanded', String(!closed));
  infoToggle.textContent = closed ? '펼치기' : '접기';
});
if (window.MutationObserver) {
  const obs = new MutationObserver(() => { syncOffer(); syncBalance(); syncStrip(); });
  ['storeTitle', 'storeGrade', 'storePrice', 'storeRoll', 'storeBalance'].forEach((id) => {
    const el = $(id);
    if (el) obs.observe(el, { childList: true, characterData: true, subtree: true });
  });
  const offerEl = $('storeOffer');
  if (offerEl) obs.observe(offerEl, { attributes: true });
  const ownedEl = $('storeOwned');
  if (ownedEl) new MutationObserver(syncOwned).observe(ownedEl, { childList: true, subtree: true });
}
syncOffer(); syncOwned(); syncBalance(); syncStrip();

/* ---------- WebGL 장면 ---------- */
const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
const COLORS = {
  wood: [0.40, 0.24, 0.12], dark: [0.24, 0.14, 0.08], floor: [0.34, 0.21, 0.11],
  shelf: [0.34, 0.20, 0.11], brass: [0.78, 0.58, 0.30], glass: [0.55, 0.68, 0.75],
  celadon: [0.68, 0.84, 0.78], paper: [0.60, 0.44, 0.27], paperOld: [0.52, 0.40, 0.26], book2: [0.44, 0.30, 0.38],
  stone: [0.40, 0.37, 0.33], rug: [0.48, 0.23, 0.16], lamp: [1.0, 0.82, 0.52],
  wainscot: [0.30, 0.17, 0.09]
};
const state = { available: false, frames: 0, focus: 'wide', yaw: 0, pitch: 0.30, vase: 0, spinning: !reduced, framing: null };
const FOCUS = {
  wide:   { target: [0, 0.05, -0.40], dist: 5.6, label: '가게 전체를 보고 있습니다. 드래그하면 둘러볼 수 있어요.' },
  center: { target: [0, 0.15, 0.00],  dist: 3.0, label: '중앙 진열장 · 청자 매병을 가까이서 보고 있습니다.' },
  left:   { target: [-1.72, 0.66, -1.94], dist: 2.5, label: '왼쪽 선반 · 황동 나침반과 책들을 보고 있습니다.' },
  right:  { target: [1.96, 0.04, -1.93],  dist: 2.5, label: '오른쪽 선반 · 고서와 작은 항아리를 보고 있습니다.' }
};
const targetNow = { pos: [0, 0.05, -0.40], dist: 5.6 };
Object.defineProperty(window, 'CKQ_ANTIQUE_3D', {
  get: () => ({ available: state.available, frames: state.frames, focus: state.focus, angle: state.yaw, spinning: state.spinning, framing: state.framing })
});

function showFallback(message) {
  canvas.hidden = true; canvas.style.display = 'none';
  fallback.hidden = false;
  if (slider) slider.disabled = true;
  stage.querySelectorAll('button:not(#aqInfoToggle):not(#aqCounter)').forEach((b) => { b.disabled = true; });
  statusEl.textContent = message;
  state.available = false;
}
const counterBtn = $('aqCounter');
function goToCounter() {
  const head = $('offer-heading');
  if (head) head.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  statusEl.textContent = '감정 카운터로 이동했습니다. 오늘의 발견을 확인하고 구매할 수 있어요.';
}
if (counterBtn) counterBtn.addEventListener('click', () => {
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().then(goToCounter).catch(goToCounter);
  } else goToCounter();
});
if (!gl) { showFallback('이 기기는 3D 렌더링을 지원하지 않아 가게 내부 사진으로 보여드립니다.'); return; }

function compile(kind, source) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, source); gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
  return shader;
}
const vertexSrc = `
  attribute vec3 aPos, aNorm;
  attribute vec2 aUV;
  uniform mat4 uMatrix;
  uniform float uRot;
  varying vec3 P, N;
  varying vec2 uv;
  void main(){
    float c = cos(uRot), s = sin(uRot);
    vec3 p = vec3(c * aPos.x + s * aPos.z, aPos.y, -s * aPos.x + c * aPos.z);
    vec3 n = vec3(c * aNorm.x + s * aNorm.z, aNorm.y, -s * aNorm.x + c * aNorm.z);
    P = p; N = n; uv = aUV;
    gl_Position = uMatrix * vec4(p, 1.0);
  }
`;
const fragmentSrc = `
  precision mediump float;
  varying vec3 P, N;
  varying vec2 uv;
  uniform vec3 uEye, uTint;
  uniform int uMaterial;
  vec3 tone(vec3 c){ return pow(max(c, 0.0), vec3(.80)); }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main(){
    vec3 n = normalize(N), v = normalize(uEye - P);
    vec3 key = normalize(vec3(-.45, .8, .5));
    float direct = max(dot(n, key), 0.);
    /* 진열장 위 스포트라이트 — 매병을 비추는 따뜻한 빛 */
    vec3 caseLight = vec3(0., 1.5, .3) - P;
    float cd = length(caseLight);
    float spot = max(dot(n, normalize(caseLight)), 0.) / (1. + cd * cd * 1.4);
    /* 펜던트 램프 두 개 — 따뜻한 전등 */
    vec3 lampL = vec3(-1.2, 1.7, -.6) - P, lampR = vec3(1.2, 1.7, -.6) - P;
    float warm = 0.;
    warm += max(dot(n, normalize(lampL)), 0.) / (1. + dot(lampL, lampL) * 1.8);
    warm += max(dot(n, normalize(lampR)), 0.) / (1. + dot(lampR, lampR) * 1.8);
    /* 광택 표면의 램프 반사: 마루·황동·청자에 따뜻한 하이라이트 띠 */
    vec3 R = reflect(-v, n);
    float lampGloss = 0.;
    lampGloss += pow(max(dot(R, normalize(lampL)), 0.), 42.) / (1. + dot(lampL, lampL) * 1.2);
    lampGloss += pow(max(dot(R, normalize(lampR)), 0.), 42.) / (1. + dot(lampR, lampR) * 1.2);
    /* 바닥 근처 접촉 음영(가짜 AO): 바닥·받침대 하단이 자연스럽게 어두워진다 */
    float ao = clamp(.72 + .28 * smoothstep(-1.05, .1, P.y), 0., 1.);
    if (uMaterial == 5) {
      n = faceforward(n, -v, n);
      float ndv = clamp(dot(n, v), 0., 1.);
      float fres = .04 + .96 * pow(1. - ndv, 5.);
      /* 유리는 가장자리에서 두께감이 느껴지는 옅은 녹색, 램프 반사 줄무늬 */
      vec3 col = mix(uTint, vec3(.78, .86, .95), .35);
      col = mix(col, vec3(.52, .70, .63), pow(1. - ndv, 2.) * .45);
      float edge = min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y));
      float edgeHi = 1. - smoothstep(.0, .05, edge);
      float streak = pow(max(dot(R, normalize(key + vec3(0., .3, 0.))), 0.), 32.);
      gl_FragColor = vec4(col + vec3(.95, .75, .42) * edgeHi * .35 + vec3(1., .85, .6) * streak * .25, .07 + fres * .22 + edgeHi * .06);
      return;
    }
    if (uMaterial == 7) { gl_FragColor = vec4(uTint * 1.2, 1.); return; }
    vec3 c = uTint;
    float roughVar = 1.;
    if (uMaterial == 1) {
      /* 목재: 결이 뚜렷한 나뭇결 + 판재마다 다른 톤 */
      float grain = sin(P.y * 64. + 9. * noise(P.xy * 2.5) + 3. * noise(P.yx * 5.));
      float fine = sin(P.y * 180. + 5. * noise(P.xy * 6.));
      float panel = hash(floor(P.xy * vec2(1.5, .8)));
      c *= (.86 + .09 * grain + .03 * fine) * (.94 + .10 * panel);
      roughVar = .85 + .3 * noise(P.xy * 4.);
    } else if (uMaterial == 6) {
      /* 청자 유약: 얼음균열 그물 + 유약이 고인 옅은 부분 + 세로 광택 */
      float web = noise(P.xy * 13.) * noise(P.xy * 27.);
      float webLine = smoothstep(.30, .42, web) * (1. - smoothstep(.42, .55, web));
      float pool = noise(P.xy * 3. + 7.);
      float streak = .5 + .5 * sin(P.x * 40. + P.y * 6.);
      c = mix(c, vec3(.78, .90, .84), pool * .35);
      c *= .96 + .04 * web;
      c -= vec3(.05, .06, .05) * webLine;
      c += vec3(.02, .04, .03) * streak;
    } else if (uMaterial == 3) {
      /* 광택 마루: 판재 이음선 + 판재마다 다른 톤 + 결 */
      float px = fract((P.x + 3.75) * 2.2);
      float seam = (1. - smoothstep(0., .035, px)) + smoothstep(.965, 1., px);
      float plankTone = hash(vec2(floor((P.x + 3.75) * 2.2), 0.));
      float g = .94 + .05 * sin(P.z * 48. + 3. * noise(P.xz * 2.)) + .03 * sin(P.z * 130.);
      c *= g * (.90 + .16 * plankTone);
      c *= 1. - .28 * clamp(seam, 0., 1.);
      roughVar = .7 + .5 * noise(P.xz * 3.);
    } else if (uMaterial == 4) {
      /* 종이·책·러그: 섬유 질감 + 가장자리 낡은 톤 */
      float fibre = noise(P.xy * 24.) * .6 + noise(P.xy * 57.) * .4;
      float edge = min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y));
      c *= .93 + .07 * fibre;
      c *= .86 + .14 * smoothstep(.0, .14, edge);
    } else if (uMaterial == 2) {
      /* 황동: 자연스러운 녹·변색 얼룩 + 광택 편차 */
      float pat = noise(P.xy * 4. + 3.);
      c = mix(c, c * vec3(.68, .60, .48), smoothstep(.58, .82, pat) * .55);
      roughVar = .6 + .8 * pat;
    } else if (uMaterial == 8) {
      c *= .92 + .08 * noise(P.xy * 7.);
    }
    float finish = uMaterial == 2 ? 64. : uMaterial == 6 ? 90. : uMaterial == 3 ? 48. : 14.;
    float spec = pow(max(dot(n, normalize(key + v)), 0.), finish);
    float specAmt = uMaterial == 2 ? .45 : uMaterial == 6 ? .30 : uMaterial == 3 ? .28 : .12;
    /* 평평한 주변광을 줄이고 방향광·스포트·램프를 키워 입체감을 살린다 */
    vec3 light = vec3(.46, .42, .37) + direct * vec3(.78, .66, .50)
      + spot * vec3(.95, .74, .44) + warm * vec3(.70, .48, .25);
    float glossAmt = uMaterial == 2 ? .5 : uMaterial == 3 ? .45 : uMaterial == 6 ? .4 : .1;
    vec3 lit = tone(c * light * ao + (spec * specAmt + lampGloss * glossAmt * roughVar) * vec3(1., .8, .55)
      + c * pow(1. - max(dot(n, v), 0.), 2.) * .05);
    /* 청자 림라이트: 가장자리가 따뜻하게, 안쪽은 옅은 청록으로 빛난다 */
    if (uMaterial == 6) lit += vec3(.10, .08, .04) * pow(1. - max(dot(n, v), 0.), 3.)
      + vec3(.04, .07, .07) * pow(1. - max(dot(n, v), 0.), 2.);
    gl_FragColor = vec4(lit, 1.);
  }
`;
const sub = (a, b) => a.map((v, i) => v - b[i]),
  dot = (a, b) => a.reduce((x, v, i) => x + v * b[i], 0),
  norm = (a) => { const k = Math.hypot(a[0], a[1], a[2]) || 1; return a.map((v) => v / k); },
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function view(eye, target) {
  const z = norm(sub(eye, target)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}
function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
}
function mm(a, b) {
  const out = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++)
    out[i * 4 + j] = a[j] * b[i * 4] + a[j + 4] * b[i * 4 + 1] + a[j + 8] * b[i * 4 + 2] + a[j + 12] * b[i * 4 + 3];
  return out;
}

const solid = [], pane = [];
function addQuad(o, a, b, c, d, n) {
  const xy = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const pts = [a, b, c, d];
  [0, 1, 2, 0, 2, 3].forEach((i) => o.push(...pts[i], ...n, ...xy[i]));
}
function add(data, col, mat, isGlass, mid, spin) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  (isGlass ? pane : solid).push({ buffer, count: data.length / 8, col: COLORS[col], mat, mid, spin: !!spin });
}
function box(center, size, col, mat) {
  const [x, y, z] = center, [a, b, c] = size.map((v) => v / 2), m = [];
  const f = (i, j, k) => [x + i * a, y + j * b, z + k * c];
  addQuad(m, f(-1, -1, 1), f(1, -1, 1), f(1, 1, 1), f(-1, 1, 1), [0, 0, 1]);
  addQuad(m, f(1, -1, -1), f(-1, -1, -1), f(-1, 1, -1), f(1, 1, -1), [0, 0, -1]);
  addQuad(m, f(1, -1, 1), f(1, -1, -1), f(1, 1, -1), f(1, 1, 1), [1, 0, 0]);
  addQuad(m, f(-1, -1, -1), f(-1, -1, 1), f(-1, 1, 1), f(-1, 1, -1), [-1, 0, 0]);
  addQuad(m, f(-1, 1, 1), f(1, 1, 1), f(1, 1, -1), f(-1, 1, -1), [0, 1, 0]);
  addQuad(m, f(-1, -1, -1), f(1, -1, -1), f(1, -1, 1), f(-1, -1, 1), [0, -1, 0]);
  add(m, col, mat);
}
function glassPane(a, b, c, d, n) {
  const m = []; addQuad(m, a, b, c, d, n);
  add(m, 'glass', 5, true, a.map((v, i) => (v + c[i]) / 2));
}
function lathe(center, profile, segments, col, mat, spin) {
  const [cx, cy, cz] = center, data = [];
  for (let s = 0; s < segments; s++) {
    const a0 = (s / segments) * Math.PI * 2, a1 = ((s + 1) / segments) * Math.PI * 2;
    const p0 = [Math.cos(a0), Math.sin(a0)], p1 = [Math.cos(a1), Math.sin(a1)];
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
      const dr = r1 - r0, dy = y1 - y0, len = Math.hypot(dr, dy) || 1;
      const flat = [dy / len, -dr / len];
      const smooth = (k) => {
        if (!spin || k <= 1 || k >= profile.length - 2) return flat;
        const a = profile[k - 1], b = profile[k + 1], ry = b[1] - a[1], rr = b[0] - a[0];
        const d = Math.hypot(ry, rr) || 1;
        return [ry / d, -rr / d];
      };
      const n0 = smooth(i), n1 = smooth(i + 1);
      const v = (r, y, p, n) => [cx + r * p[0], cy + y, cz + r * p[1], n[0] * p[0], n[1], n[0] * p[1], s / segments, y];
      const A = v(r0, y0, p0, n0), B = v(r0, y0, p1, n0), C = v(r1, y1, p1, n1), D = v(r1, y1, p0, n1);
      data.push(...A, ...B, ...C, ...A, ...C, ...D);
    }
  }
  add(data, col, mat, false, center, spin);
}

let program, loc, geometryDone = false;
function geometry() {
  /* 방: 광택 마루·뒷벽·옆벽·천장 — 어두운 목재 가게 내부 */
  box([0, -1.05, -0.5], [7.5, 0.1, 5.5], 'floor', 3);
  box([0, -0.99, 0.6], [2.3, 0.02, 1.5], 'rug', 4);
  box([0, -0.985, 0.6], [1.9, 0.012, 1.15], 'dark', 4);
  box([0, 0.6, -2.2], [7.5, 3.6, 0.15], 'wood', 1);
  box([-3.4, 0.6, -0.5], [0.15, 3.6, 5.5], 'dark', 1);
  box([3.4, 0.6, -0.5], [0.15, 3.6, 5.5], 'dark', 1);
  box([0, 2.35, -0.5], [7.5, 0.15, 5.5], 'dark', 1);
  /* 허리벽(웨인스코트): 뒷벽 하단 목재 패널 + 상단 몰딩 */
  box([0, -0.55, -2.11], [7.5, 0.9, 0.06], 'wainscot', 1);
  box([0, -0.08, -2.09], [7.5, 0.07, 0.09], 'brass', 2);
  for (const x of [-2.5, -1.25, 0, 1.25, 2.5]) box([x, -0.55, -2.10], [0.07, 0.9, 0.05], 'dark', 1);
  /* 액자 지도(뒷벽 중앙 위) — 오래된 지도: 옅은 종이에 그려진 길과 위치 표시 */
  box([0, 1.45, -2.1], [1.3, 0.85, 0.05], 'dark', 1);
  box([0, 1.45, -2.06], [1.15, 0.7, 0.03], 'paper', 4);
  box([0, 1.45, -2.04], [0.95, 0.55, 0.02], 'paperOld', 4);
  box([0, 1.52, -2.028], [0.7, 0.018, 0.012], 'dark', 0);
  box([-0.18, 1.42, -2.028], [0.018, 0.34, 0.012], 'dark', 0);
  box([0.28, 1.38, -2.028], [0.05, 0.05, 0.012], 'book2', 0);
  /* 천장 들보 2개 — 목재 천장의 입체감 */
  box([0, 2.26, -1.6], [7.5, 0.14, 0.3], 'dark', 1);
  box([0, 2.26, 0.6], [7.5, 0.14, 0.3], 'dark', 1);
  /* 왼쪽 벽 작은 액자 그림 */
  box([-3.31, 1.0, -0.5], [0.04, 0.72, 0.92], 'dark', 1);
  box([-3.29, 1.0, -0.5], [0.02, 0.58, 0.78], 'paperOld', 4);
  box([-3.28, 1.0, -0.5], [0.02, 0.4, 0.6], 'paper', 4);
  /* 펜던트 램프 2개 — 따뜻한 전구 */
  for (const x of [-1.2, 1.2]) {
    box([x, 1.95, -0.6], [0.03, 0.5, 0.03], 'dark', 0);
    box([x, 1.62, -0.6], [0.34, 0.14, 0.34], 'brass', 2);
    box([x, 1.52, -0.6], [0.12, 0.08, 0.12], 'lamp', 7);
  }
  /* 뒷벽 선반 + 소품: 왼쪽은 책·황동 나침반, 오른쪽은 고서·작은 항아리 */
  for (const x of [-1.9, 1.9]) {
    box([x, 0.55, -1.95], [2.0, 0.06, 0.45], 'shelf', 1);
    box([x, -0.15, -1.95], [2.0, 0.06, 0.45], 'shelf', 1);
  }
  const bookCols = ['paper', 'book2', 'paper', 'book2'];
  for (let i = 0; i < 4; i++)
    box([-2.55 + i * 0.22, 0.78 + (i % 2) * 0.03, -1.95], [0.16, 0.42 + (i % 3) * 0.06, 0.3], bookCols[i], 4);
  lathe([-1.35, 0.58, -1.95], [[0.001, 0], [0.16, 0], [0.16, 0.03], [0.001, 0.03]], 20, 'brass', 2);
  box([-1.35, 0.62, -1.95], [0.2, 0.015, 0.03], 'dark', 0);
  box([-1.35, 0.66, -1.95], [0.03, 0.06, 0.015], 'brass', 2);
  /* 아래 선반: 왼쪽은 황동 그릇 + 눕힌 책 더미, 오른쪽은 고서 + 작은 항아리 2개 */
  lathe([-2.5, -0.12, -1.95], [[0.001, 0], [0.12, 0], [0.14, 0.05], [0.10, 0.10], [0.001, 0.10]], 20, 'brass', 2);
  box([-1.5, -0.095, -1.95], [0.4, 0.05, 0.3], 'book2', 4);
  box([-1.48, -0.045, -1.95], [0.36, 0.05, 0.28], 'paper', 4);
  for (let i = 0; i < 3; i++)
    box([1.45 + i * 0.24, -0.07 + (i % 2) * 0.02, -1.95], [0.18, 0.1, 0.32], i % 2 ? 'paper' : 'book2', 4);
  lathe([2.35, -0.12, -1.95], [[0.001, 0], [0.1, 0], [0.13, 0.08], [0.11, 0.2], [0.07, 0.26], [0.09, 0.3], [0.001, 0.3]], 20, 'celadon', 6);
  lathe([2.12, -0.12, -1.95], [[0.001, 0], [0.06, 0], [0.07, 0.05], [0.05, 0.12], [0.06, 0.15], [0.001, 0.15]], 20, 'celadon', 6);
  /* 중앙 받침대 + 유리 진열장 + 청자 매병 */
  box([0, -0.62, 0], [1.35, 0.55, 1.10], 'dark', 1);
  box([0, -0.36, 0], [1.42, 0.05, 1.17], 'brass', 2);
  box([0, -0.36, 0.59], [0.5, 0.04, 0.02], 'brass', 2);
  const y0 = -0.34, y1 = 0.85, x0 = -0.60, x1 = 0.60, z0 = -0.48, z1 = 0.48;
  glassPane([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  glassPane([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
  glassPane([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0]);
  glassPane([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
  glassPane([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
  for (const cx of [x0, x1]) for (const cz of [z0, z1])
    box([cx, (y0 + y1) / 2, cz], [0.05, y1 - y0, 0.05], 'brass', 2);
  for (const cz of [z0, z1]) box([0, y1 + 0.015, cz], [1.26, 0.04, 0.045], 'brass', 2);
  for (const cx of [x0, x1]) box([cx, y1 + 0.015, 0], [0.045, 0.04, 0.97], 'brass', 2);
  /* 청자 매병 — 회전 대칭 프로파일, 자동 회전 대상 */
  lathe([0, -0.335, 0], [
    [0.001, 0], [0.27, 0], [0.35, 0.03], [0.41, 0.13], [0.43, 0.28],
    [0.41, 0.48], [0.32, 0.65], [0.22, 0.78], [0.18, 0.88], [0.19, 0.95],
    [0.24, 1.00], [0.23, 1.05], [0.001, 1.05]
  ], 48, 'celadon', 6, true);
  geometryDone = true;
}
function draw() {
  if (!state.available || !geometryDone || canvas.hidden) return;
  const r = canvas.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 1.8),
    width = Math.round(r.width * ratio), height = Math.round(r.height * ratio);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const aspect = width / height, narrow = aspect < 1.4;
  const t = targetNow.pos, d = targetNow.dist;
  const eye = [Math.max(-3.17, Math.min(3.17, t[0] + Math.sin(state.yaw) * d)), t[1] + 0.45 + state.pitch, t[2] + Math.cos(state.yaw) * d];
  const v = view(eye, t);
  gl.viewport(0, 0, width, height);
  gl.clearColor(0.10, 0.08, 0.06, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);
  gl.uniform3fv(loc.uEye, eye);
  const fovNow = narrow ? 0.66 : 0.58;
  state.framing = { eye: eye.slice(), target: t.slice(), dist: d, fov: fovNow, aspect, w: width, h: height };
  gl.uniformMatrix4fv(loc.uMatrix, false, new Float32Array(mm(perspective(fovNow, aspect, 0.1, 30), v)));
  const drawMesh = (o) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, o.buffer);
    [[loc.aPos, 3, 0], [loc.aNorm, 3, 12], [loc.aUV, 2, 24]].forEach(([i, n, p]) => {
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, p);
      gl.enableVertexAttribArray(i);
    });
    gl.uniform3fv(loc.uTint, o.col);
    gl.uniform1i(loc.uMaterial, o.mat);
    gl.uniform1f(loc.uRot, o.spin ? state.vase : 0);
    gl.drawArrays(gl.TRIANGLES, 0, o.count);
  };
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
  solid.forEach(drawMesh);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  const zz = (o) => -(v[2] * o.mid[0] + v[6] * o.mid[1] + v[10] * o.mid[2] + v[14]);
  [...pane].sort((a, b) => zz(b) - zz(a)).forEach(drawMesh);
  gl.depthMask(true); gl.flush(); state.frames++;
}
let lastT = 0;
let inView = true, nextFrame = null;
function scheduleDraw() {
  if (state.available && inView && !document.hidden && nextFrame === null) {
    nextFrame = requestAnimationFrame(frame);
  }
}
if (window.IntersectionObserver) new IntersectionObserver(([entry]) => {
  inView = entry.isIntersecting;
  if (inView) scheduleDraw();
}).observe(canvas);
document.addEventListener('visibilitychange', scheduleDraw);
function frame(t) {
  nextFrame = null;
  if (!state.available || !inView || document.hidden) { lastT = t; return; }
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  if (state.spinning) state.vase += dt * 0.45;
  const f = FOCUS[state.focus];
  for (let i = 0; i < 3; i++) targetNow.pos[i] += (f.target[i] - targetNow.pos[i]) * 0.07;
  targetNow.dist += (f.dist - targetNow.dist) * 0.07;
  draw();
  const moving = Math.abs(f.dist - targetNow.dist) > 0.002 || f.target.some((x, i) => Math.abs(x - targetNow.pos[i]) > 0.002);
  if (state.spinning || moving) scheduleDraw();
}
function setFocus(name) {
  if (!FOCUS[name]) return;
  state.focus = name;
  scheduleDraw();
  statusEl.textContent = FOCUS[name].label;
  document.querySelectorAll('[data-aq-focus]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.aqFocus === name)));
}
function setYaw(deg) {
  state.yaw = Math.max(-1.1, Math.min(1.1, deg * Math.PI / 180));
  if (slider) slider.value = Math.round(state.yaw * 180 / Math.PI);
  scheduleDraw();
}
function init() {
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSrc));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSrc));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    loc = {};
    ['aPos', 'aNorm', 'aUV'].forEach((n) => { loc[n] = gl.getAttribLocation(program, n); });
    ['uEye', 'uMatrix', 'uTint', 'uMaterial', 'uRot'].forEach((n) => { loc[n] = gl.getUniformLocation(program, n); });
    gl.useProgram(program);
    geometry();
    state.available = true;
    canvas.hidden = false; canvas.style.display = '';
    fallback.hidden = true;
    setFocus('wide');
    draw();
    scheduleDraw();
    if (document.readyState !== 'complete') window.addEventListener('load', draw, { once: true });
  } catch (e) {
    showFallback('3D 장면을 열지 못해 가게 내부 사진으로 보여드립니다.');
    if (window.console && console.error) console.error(e);
  }
}
/* 조작: 드래그 둘러보기 · 휠 줌 · 클릭 포커스 · 슬라이더 · 버튼 */
if (slider) slider.addEventListener('input', () => setYaw(+slider.value));
const centerBtn = $('aqCenter');
if (centerBtn) centerBtn.addEventListener('click', () => { setYaw(0); state.pitch = 0.30; });
const approachBtn = $('aqApproach');
if (approachBtn) approachBtn.addEventListener('click', () => setFocus('center'));
const wideBtn = $('aqWide');
if (wideBtn) wideBtn.addEventListener('click', () => setFocus('wide'));
document.querySelectorAll('[data-aq-focus]').forEach((b) =>
  b.addEventListener('click', () => setFocus(b.dataset.aqFocus)));
const spinBtn = $('aqSpin');
if (spinBtn) spinBtn.addEventListener('click', () => {
  state.spinning = !state.spinning;
  scheduleDraw();
  spinBtn.textContent = state.spinning ? '회전 멈추기' : '매병 회전하기';
  spinBtn.setAttribute('aria-pressed', String(state.spinning));
});
const fullBtn = $('aqFull');
if (fullBtn) {
  fullBtn.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === stage) await document.exitFullscreen();
      else if (stage.requestFullscreen) await stage.requestFullscreen();
      else throw Error('fullscreen unsupported');
    } catch (_) { statusEl.textContent = '이 브라우저에서는 전체 화면을 열 수 없습니다.'; }
  });
  document.addEventListener('fullscreenchange', () => {
    fullBtn.textContent = document.fullscreenElement === stage ? '전체 화면 닫기' : '전체 화면';
    if (state.available) draw();
  });
}
let drag = null, moved = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (!state.available || e.button !== 0 || drag) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch };
  moved = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
    state.yaw = Math.max(-1.1, Math.min(1.1, drag.yaw + dx * 0.005));
    state.pitch = Math.max(-0.2, Math.min(0.9, drag.pitch - dy * 0.004));
    if (slider) slider.value = Math.round(state.yaw * 180 / Math.PI);
    scheduleDraw();
  }
});
const endDrag = (e) => {
  if (drag && drag.id === e.pointerId) {
    if (e.type === 'pointerup' && moved < 6) {
      const r = canvas.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
      setFocus(fx < 0.33 ? 'left' : fx > 0.66 ? 'right' : 'center');
    }
    drag = null;
  }
};
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(k, endDrag);
canvas.addEventListener('wheel', (e) => {
  if (!e.shiftKey && !e.ctrlKey) return;
  e.preventDefault();
  const f = FOCUS[state.focus];
  f.dist = Math.max(2.2, Math.min(5.4, f.dist + (e.deltaY > 0 ? 0.25 : -0.25)));
  scheduleDraw();
}, { passive: false });
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  showFallback('그래픽 연결이 끊어져 가게 내부 사진으로 보여드립니다.');
});
if (window.ResizeObserver) new ResizeObserver(draw).observe(canvas);
else window.addEventListener('resize', draw);
init();
})();
