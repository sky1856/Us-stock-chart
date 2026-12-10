/* ChoKo QUANT 골동품 가게 — 3D 입체 가게 (사실적인 스타일)
   · hq/salon-showcase-3d.html 과 같은 방식: 순수 WebGL1 + 절차적 지오메트리,
     외부 엔진·GLB·바이너리 에셋 없음. WebGL이 없으면 고정 이미지 폴백.
   · 사실적인 재질만 사용합니다: 목재 결, 황동, 유리, 청자 유약, 따뜻한 스포트라이트.
     반짝임·룬·마법 글로우·캐릭터 같은 연출은 넣지 않습니다.
   · 조작: 드래그로 둘러보기, 휠·버튼으로 가까이/멀리, 진열장 버튼으로 포커스 이동,
     매병 자동 회전(버튼으로 끄기 가능), 전체 화면 버튼, 카운터로 이동 버튼.
   · 자유 이동(WASD 걷기)은 아닙니다. 한 방 안에서 궤도 카메라로 둘러보고
     진열장에 다가가는 방식이며, 그 점은 상태 문구와 PR 본문에도 적혀 있습니다.
   · 가격·확률은 이 파일이 정하지 않습니다. 기존 카운터·가격표·규칙은 그대로 두고,
     캡션만 페이지에 이미 표시된 오늘의 발견 제목(#storeTitle)을 그대로 읽어옵니다.
   · 정보 패널: 3D와 무관하게 동작합니다. 오늘의 발견 제목·등급·가격·탐색 횟수는
     카운터에 이미 표시된 값만 그대로 읽고, 보유 요약은 보유 목록의 실제 행 수만 셉니다.
     합계 금액은 가게 화면에 표시되지 않으므로 만들지 않습니다. WebGL 폴백에서도
     정보 패널은 그대로 보이며 접기 버튼도 계속 동작합니다.
   · 다듬은 타이틀: 장면 위 얇은 금선 명판(세리프 서체·작은 매병 문양·투명 다크 글라스)과
     작고 차분한 G 잔액 표시. 잔액 문구는 카운터(#storeBalance)의 값을 그대로 비춥니다.
   · PR #18 리베이스(main ea7b343c — 초코 통합본을 기준으로 삼음): main에 이미 3D 장면과
     P1 CSS 규칙(canvas/figure[hidden]{display:none!important}), 성공·폴백 hidden 전환,
     Shift+휠 줌, 전체 화면 토글이 들어 있어, 이 커밋은 그 위에만 얹습니다 —
     폴백 시 캔버스 display:none 보강, Ctrl(핀치) 휠 줌 추가, 조명·유리·청자 셰이딩 소폭 보강.
*/
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const canvas = $('antique3d'), fallback = $('antique3dFallback'),
    slider = $('antique3dAngle'), statusEl = $('antique3dStatus');
  if (!canvas || !slider || !statusEl) return;
  let gl;
  try { gl = canvas.getContext('webgl', { alpha: false, antialias: true }); } catch (_) { gl = null; }
  const reduced = (() => { try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();

  /* 정보 패널 + 잔액 비추기: WebGL 여부와 무관하게 동작합니다. 폴백에서도 이 부분은
     실행되도록 WebGL 검사보다 앞에 둡니다. 값은 카운터에 이미 표시된 것만 그대로 읽습니다. */
  const infoStage = $('antique3dStage'), infoToggle = $('antique3dInfoToggle'),
    infoTitle = $('antique3dInfoTitle'), infoGrade = $('antique3dInfoGrade'),
    infoPrice = $('antique3dInfoPrice'), infoRoll = $('antique3dInfoRoll'),
    infoOwned = $('antique3dInfoOwned'), balanceMirror = $('antique3dBalance');
  function syncInfoOffer() {
    if (!infoTitle) return;
    const t = ($('storeTitle') || {}).textContent, g = $('storeGrade'),
      p = $('storePrice'), r = $('storeRoll');
    if ($('storeOffer')?.hidden) {
      infoTitle.textContent = '오늘의 제안을 확인해 주세요';
      if (infoGrade) { infoGrade.className = 'item-grade'; infoGrade.textContent = ''; }
      if (infoPrice) infoPrice.textContent = '—';
      if (infoRoll) infoRoll.textContent = '';
      return;
    }
    const title = (t || '').trim();
    infoTitle.textContent = title || '오늘의 제안을 확인해 주세요';
    if (infoGrade && g) { infoGrade.className = g.className || 'item-grade'; infoGrade.textContent = (g.textContent || '').trim(); }
    if (infoPrice) infoPrice.textContent = ((p && p.textContent) || '').trim() || '—';
    if (infoRoll) infoRoll.textContent = ((r && r.textContent) || '').trim();
  }
  function syncInfoOwned() {
    if (!infoOwned) return;
    const list = $('storeOwned');
    if (!list) { infoOwned.textContent = '보유품을 확인하는 중입니다.'; return; }
    const items = list.querySelectorAll('li');
    if (!items.length) { infoOwned.textContent = '카운터에서 G 지갑을 확인해 주세요.'; return; }
    if (items.length === 1 && /확인 중/.test(items[0].textContent || '')) {
      infoOwned.textContent = '보유품을 확인하는 중입니다.'; return;
    }
    const rows = list.querySelectorAll('li .item-grade');
    if (!rows.length) { infoOwned.textContent = '아직 보유한 골동품이 없습니다.'; return; }
    infoOwned.textContent = '보유 ' + rows.length + '점 · 자세한 목록은 아래 ‘내 골동품’에서 확인하세요.';
  }
  function syncBalance() {
    if (!balanceMirror) return;
    const b = $('storeBalance');
    const t = (b && b.textContent || '').trim();
    balanceMirror.textContent = t || 'G 지갑 확인 중';
  }
  if (infoToggle && infoStage) infoToggle.addEventListener('click', () => {
    const closed = infoStage.classList.toggle('info-closed');
    infoToggle.textContent = closed ? '펼치기' : '접기';
    infoToggle.setAttribute('aria-expanded', String(!closed));
  });
  if (window.MutationObserver) {
    const offerObs = new MutationObserver(() => { syncInfoOffer(); syncBalance(); });
    ['storeTitle', 'storeGrade', 'storePrice', 'storeRoll', 'storeBalance'].forEach((id) => {
      const el = $(id);
      if (el) offerObs.observe(el, { childList: true, characterData: true, subtree: true, attributes: true });
    });
    const offerEl = $('storeOffer');
    if (offerEl) offerObs.observe(offerEl, { attributes: true, attributeFilter: ['hidden'] });
    const ownedEl = $('storeOwned');
    if (ownedEl) new MutationObserver(syncInfoOwned).observe(ownedEl, { childList: true, subtree: true });
  }
  syncInfoOffer(); syncInfoOwned(); syncBalance();

  /* 재질 번호: 0 기본 / 1 목재 / 2 황동 / 3 바닥·석재 / 4 종이·책 / 5 유리 / 6 청자 / 7 램프(발광) */
  const colors = {
    wood: [0.30, 0.17, 0.08], dark: [0.16, 0.09, 0.05], floor: [0.23, 0.14, 0.07],
    shelf: [0.25, 0.14, 0.07], brass: [0.62, 0.44, 0.22], glass: [0.55, 0.68, 0.75],
    celadon: [0.58, 0.74, 0.68], paper: [0.45, 0.30, 0.18], book2: [0.32, 0.22, 0.28],
    stone: [0.30, 0.27, 0.24], rug: [0.35, 0.16, 0.12], lamp: [1.0, 0.75, 0.42]
  };
  const state = { available: false, frames: 0, focus: 'wide', yaw: 0, pitch: 0.35, dist: 4.8, vase: 0, spinning: !reduced };
  const FOCUS = {
    wide:   { target: [0, 0.10, -0.80], dist: 4.8, label: '가게 전체를 보고 있습니다. 드래그하면 둘러볼 수 있어요.' },
    center: { target: [0, 0.13, 0.00],  dist: 2.75, label: '중앙 진열장 · 청자 매병을 가까이서 보고 있습니다.' },
    left:   { target: [-1.72, 0.66, -1.94], dist: 2.55, label: '왼쪽 선반 · 황동 나침반과 책들을 보고 있습니다.' },
    right:  { target: [1.96, 0.04, -1.93],  dist: 2.55, label: '오른쪽 선반 · 고서와 작은 항아리를 보고 있습니다.' }
  };
  const targetNow = { pos: [0, 0.10, -0.80], dist: 4.8 };
  Object.defineProperty(window, 'CKQ_ANTIQUE_3D', {
    get: () => ({ available: state.available, frames: state.frames, focus: state.focus, angle: state.yaw, spinning: state.spinning })
  });

  function staticFallback(message) {
    /* P1 보강: hidden 속성과 함께 display:none도 명시해, 어떤 CSS가 [hidden]을
       덮어써도 빈 캔버스가 폴백 사진 위에 남지 않게 합니다. */
    canvas.hidden = true; canvas.style.display = 'none'; fallback.hidden = false; slider.disabled = true;
    /* 정보 패널 접기 버튼은 폴백에서도 계속 동작합니다. 텍스트 정보는 사진 위에도 보입니다. */
    document.querySelectorAll('#antique3dStage button:not(#antique3dInfoToggle):not(#antique3dCounter)').forEach((b) => { b.disabled = true; });
    statusEl.textContent = message; state.available = false;
  }
  const counterBtn = $('antique3dCounter');
  if (counterBtn) counterBtn.addEventListener('click', () => {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().then(goToCounter).catch(goToCounter);
    } else goToCounter();
  });
  function goToCounter() {
    const head = $('offer-heading');
    if (head) head.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    statusEl.textContent = '감정 카운터로 이동했습니다. 오늘의 발견을 확인하고 구매할 수 있어요.';
  }
  if (!gl) { staticFallback('이 기기는 3D 렌더링을 지원하지 않아 가게 내부 사진으로 보여드립니다.'); return; }

  function compile(kind, source) {
    const shader = gl.createShader(kind); gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const vertex = `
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
  const fragment = `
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
      vec3 caseLight = vec3(0., 1.35, .15) - P;
      float cd = length(caseLight);
      float spot = max(dot(n, normalize(caseLight)), 0.) / (1. + cd * cd * 1.4);
      vec3 lampL = vec3(-1.2, 1.7, -.6) - P, lampR = vec3(1.2, 1.7, -.6) - P;
      float warm = 0.;
      warm += max(dot(n, normalize(lampL)), 0.) / (1. + dot(lampL, lampL) * 1.8);
      warm += max(dot(n, normalize(lampR)), 0.) / (1. + dot(lampR, lampR) * 1.8);
      if (uMaterial == 5) {
        n = faceforward(n, -v, n);
        float ndv = clamp(dot(n, v), 0., 1.);
        float fres = .04 + .96 * pow(1. - ndv, 5.);
        vec3 col = mix(uTint, vec3(.75, .85, .95), .35);
        float edge = min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y));
        float edgeHi = 1. - smoothstep(.0, .05, edge);
        gl_FragColor = vec4(col + vec3(.9, .7, .4) * edgeHi * .3, .06 + fres * .20 + edgeHi * .05);
        return;
      }
      if (uMaterial == 7) { gl_FragColor = vec4(uTint * 1.15, 1.); return; }
      vec3 c = uTint;
      if (uMaterial == 1) {
        float g = .92 + .05 * sin(P.y * 90. + 6. * noise(P.xy * 3.)) + .03 * sin(P.x * 160.);
        c *= g;
      } else if (uMaterial == 6) {
        float g = .94 + .06 * noise(P.xy * 6.);
        c *= g;
      }
      if (uMaterial == 2 && abs(P.y + .335) < .003 && n.y > .8) {
        vec2 contact = P.xz / vec2(.27, .24);
        c *= 1. - .48 * exp(-dot(contact, contact) * 1.65);
      }
      float finish = uMaterial == 2 ? 64. : uMaterial == 6 ? 80. : 14.;
      float spec = pow(max(dot(n, normalize(key + v)), 0.), finish);
      vec3 light = vec3(.36, .32, .27) + direct * vec3(.55, .48, .38)
        + spot * vec3(.65, .50, .30) + warm * vec3(.50, .32, .16);
      vec3 lit = tone(c * light + spec * (uMaterial == 2 ? .43 : uMaterial == 6 ? .24 : .12) * vec3(1., .8, .55)
        + c * pow(1. - max(dot(n, v), 0.), 2.) * .04);
      gl_FragColor = vec4(lit, 1.);
    }
  `;
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    dot = (a, b) => a.reduce((x, v, i) => x + v * b[i], 0),
    norm = (a) => { const k = Math.hypot(...a) || 1; return a.map((v) => v / k); },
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
  function quad(o, a, b, c, d, n) {
    const xy = [[0, 0], [1, 0], [1, 1], [0, 1]];
    [0, 1, 2, 0, 2, 3].forEach((i) => o.push(...[a, b, c, d][i], ...n, ...xy[i]));
  }
  function add(data, col, mat, isGlass, mid, spin) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    (isGlass ? pane : solid).push({ buffer, count: data.length / 8, col: colors[col], mat, mid, spin: !!spin });
  }
  function box(center, size, col, mat) {
    const [x, y, z] = center, [a, b, c] = size.map((v) => v / 2), m = [];
    const f = (i, j, k) => [x + i * a, y + j * b, z + k * c];
    quad(m, f(-1, -1, 1), f(1, -1, 1), f(1, 1, 1), f(-1, 1, 1), [0, 0, 1]);
    quad(m, f(1, -1, -1), f(-1, -1, -1), f(-1, 1, -1), f(1, 1, -1), [0, 0, -1]);
    quad(m, f(1, -1, 1), f(1, -1, -1), f(1, 1, -1), f(1, 1, 1), [1, 0, 0]);
    quad(m, f(-1, -1, -1), f(-1, -1, 1), f(-1, 1, 1), f(-1, 1, -1), [-1, 0, 0]);
    quad(m, f(-1, 1, 1), f(1, 1, 1), f(1, 1, -1), f(-1, 1, -1), [0, 1, 0]);
    quad(m, f(-1, -1, -1), f(1, -1, -1), f(1, -1, 1), f(-1, -1, 1), [0, -1, 0]);
    add(m, col, mat);
  }
  function glassPane(a, b, c, d, n) {
    const m = []; quad(m, a, b, c, d, n);
    add(m, 'glass', 5, true, a.map((v, i) => (v + c[i]) / 2));
  }
  /* 회전 대칭 항아리·매병: [반지름, 높이] 프로파일을 축으로 돌린 면 */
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
    /* 방: 바닥·뒷벽·옆벽 — 사실적인 어두운 목재 가게 내부 */
    box([0, -1.05, -0.5], [7.5, 0.1, 5.5], 'floor', 3);
    box([0, -0.99, 0.6], [2.3, 0.02, 1.5], 'rug', 3);
    box([0, 0.6, -2.2], [7.5, 3.6, 0.15], 'wood', 1);
    box([-3.4, 0.6, -0.5], [0.15, 3.6, 5.5], 'dark', 1);
    box([3.4, 0.6, -0.5], [0.15, 3.6, 5.5], 'dark', 1);
    box([0, 2.35, -0.5], [7.5, 0.15, 5.5], 'dark', 1);
    /* 액자 지도(뒷벽 중앙 위) */
    box([0, 1.45, -2.1], [1.3, 0.85, 0.05], 'dark', 1);
    box([0, 1.45, -2.06], [1.15, 0.7, 0.03], 'paper', 4);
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
    for (let i = 0; i < 3; i++)
      box([1.45 + i * 0.24, -0.12 + (i % 2) * 0.02, -1.95], [0.18, 0.1, 0.32], i % 2 ? 'paper' : 'book2', 4);
    lathe([2.35, -0.12, -1.95], [[0.001, 0], [0.1, 0], [0.13, 0.08], [0.11, 0.2], [0.07, 0.26], [0.09, 0.3], [0.001, 0.3]], 20, 'celadon', 6);
    /* 중앙 받침대 + 유리 진열장 + 청자 매병 */
    box([0, -0.62, 0], [1.15, 0.55, 0.95], 'dark', 1);
    box([0, -0.36, 0], [1.22, 0.05, 1.02], 'brass', 2);
    const y0 = -0.34, y1 = 0.62, x0 = -0.48, x1 = 0.48, z0 = -0.36, z1 = 0.36;
    glassPane([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    glassPane([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
    glassPane([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0]);
    glassPane([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    glassPane([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
    for (const cx of [x0, x1]) for (const cz of [z0, z1])
      box([cx, (y0 + y1) / 2, cz], [0.05, y1 - y0, 0.05], 'brass', 2);
    for (const cz of [z0, z1]) box([0, y1 + .015, cz], [1.02, .04, .045], 'brass', 2);
    for (const cx of [x0, x1]) box([cx, y1 + .015, 0], [.045, .04, .73], 'brass', 2);
    /* 청자 매병 — 회전 대칭 프로파일, 자동 회전 대상 */
    lathe([0, -0.335, 0], [
      [0.001, 0], [0.20, 0], [0.26, 0.02], [0.30, 0.10], [0.32, 0.22],
      [0.30, 0.38], [0.24, 0.52], [0.16, 0.62], [0.13, 0.70], [0.14, 0.76],
      [0.18, 0.80], [0.17, 0.84], [0.001, 0.84]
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
    const eye = [Math.max(-3.17, Math.min(3.17, t[0] + Math.sin(state.yaw) * d)), t[1] + 0.55 + state.pitch, t[2] + Math.cos(state.yaw) * d];
    const v = view(eye, t);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.07, 0.05, 0.04, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniform3fv(loc.uEye, eye);
    gl.uniformMatrix4fv(loc.uMatrix, false, new Float32Array(mm(perspective(narrow ? 0.58 : 0.5, aspect, 0.1, 30), v)));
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
    const moving = Math.abs(f.dist - targetNow.dist) > .002 || f.target.some((x, i) => Math.abs(x - targetNow.pos[i]) > .002);
    if (state.spinning || moving) scheduleDraw();
  }
  function setFocus(name) {
    if (!FOCUS[name]) return;
    state.focus = name;
    scheduleDraw();
    statusEl.textContent = FOCUS[name].label;
    document.querySelectorAll('[data-focus]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.focus === name)));
  }
  function setYaw(deg) {
    state.yaw = Math.max(-1.1, Math.min(1.1, deg * Math.PI / 180));
    slider.value = Math.round(state.yaw * 180 / Math.PI);
    scheduleDraw();
  }
  function init() {
    try {
      program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      loc = {};
      ['aPos', 'aNorm', 'aUV'].forEach((n) => { loc[n] = gl.getAttribLocation(program, n); });
      ['uEye', 'uMatrix', 'uTint', 'uMaterial', 'uRot'].forEach((n) => { loc[n] = gl.getUniformLocation(program, n); });
      gl.useProgram(program);
      geometry();
      state.available = true;
      canvas.hidden = false;
      fallback.hidden = true;
      setFocus('wide');
      scheduleDraw();
    } catch (e) {
      staticFallback('3D 장면을 열지 못해 가게 내부 사진으로 보여드립니다.');
      console.error(e);
    }
  }
  /* 조작: 드래그 둘러보기 · 휠 줌 · 클릭 포커스 · 슬라이더 · 버튼 */
  slider.addEventListener('input', () => setYaw(+slider.value));
  $('antique3dCenter').addEventListener('click', () => { setYaw(0); state.pitch = 0.35; });
  $('antique3dApproach').addEventListener('click', () => setFocus('center'));
  $('antique3dWide').addEventListener('click', () => setFocus('wide'));
  document.querySelectorAll('[data-focus]').forEach((b) =>
    b.addEventListener('click', () => setFocus(b.dataset.focus)));
  const spinBtn = $('antique3dSpin');
  if (spinBtn) spinBtn.addEventListener('click', () => {
    state.spinning = !state.spinning;
    scheduleDraw();
    spinBtn.textContent = state.spinning ? '회전 멈추기' : '매병 회전하기';
    spinBtn.setAttribute('aria-pressed', String(state.spinning));
  });
  const fullBtn = $('antique3dFull');
  if (fullBtn) {
    const stage = $('antique3dStage');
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
      slider.value = Math.round(state.yaw * 180 / Math.PI);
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
    /* P2 보완: 휠 줌은 Shift 또는 Ctrl(트랙패드 핀치)일 때만 적용하고, 일반 휠은
       preventDefault 없이 페이지 스크롤이 그대로 되게 합니다. */
    if (!e.shiftKey && !e.ctrlKey) return;
    e.preventDefault();
    const f = FOCUS[state.focus];
    f.dist = Math.max(2.2, Math.min(5.4, f.dist + (e.deltaY > 0 ? 0.25 : -0.25)));
    scheduleDraw();
  }, { passive: false });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    staticFallback('그래픽 연결이 끊어져 가게 내부 사진으로 보여드립니다.');
  });
  if (window.ResizeObserver) new ResizeObserver(draw).observe(canvas);
  else window.addEventListener('resize', draw);
  /* 고정 전시품 이름은 판매 제안과 분리합니다. */
  init();
})();
