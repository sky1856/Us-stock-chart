/* 《아르카 성단》 ARKA CLUSTER — 독립 3D 리빙 월드
 * Three.js r147 (arka-cluster/vendor/three.min.js 로컬 사본) · 모듈 분리: data/world-data.js · styles.css · index.html
 * 창건 2027-01-01 · 성좌주 박지훈 님 — 《다크 솔트》(medieval-guild/) 및 ai-quant/, hq/ 와 완전 격리.
 */
(function () {
  'use strict';

  var W = window.ARKA_WORLD;
  var THREE = window.THREE;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var SYSTEM_MAP = {};
  W.systems.forEach(function (s) { SYSTEM_MAP[s.id] = s; });
  var CHAR_MAP = {};
  W.characters.forEach(function (c) { CHAR_MAP[c.id] = c; });
  var MACHINE_MAP = {};
  (W.machines || []).forEach(function (m) { MACHINE_MAP[m.id] = m; });
  var PLATE_TYPES = ['화보', '설정화', '스케일 비교', '단면도'];

  /* ── 물리엔진 1단계 모듈 (physics/ · 비강체 표현 레이어) ── */
  var ORBITAL = window.ARKA_ORBITAL;
  var CLOTH = window.ARKA_CLOTH;
  var WHISPERS = window.ARKA_WHISPERS;
  var PS = window.ARKA_PLANET_SHADERS;
  /* ── 살아 있는 성단 · 부하 12직위 (living-world/ · data/staff-roster.js) ── */
  var LIVING = window.ARKA_LIVING_ADAPTER;
  var LIVING_CORE = window.ARKA_LIVING_WORLD;
  var STAFF = window.ARKA_STAFF;
  /* ── 격납고 (Aurelion · Hangar Bay 01 · 1호기 파츠 조립) ── */
  var HANGAR = window.ARKA_HANGAR || null;
  /* ── 4대 몰입 키트 브리지 (immersion/immersion-controller.js — 사운드 · 시간/날씨 · 연대기 · 흔적) ── */
  var IMM = window.ARKA_IMMERSION || null;
  var immersionErr = '';
  var HANGAR_DESCENT_MS = 1500;
  var HANGAR_ASCEND_MS = 460;
  var living = { world: LIVING.createWorld(), logCount: 0, autoDay: 0 };
  var timeFlow = ORBITAL.createTimeFlow();
  var inertia = ORBITAL.createInertia();
  var CHRON_KEY = 'arka.cluster.chronicles.v1';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  /* ══════════════════════════════════════════════════════════════════
   * 1. 상태
   * ══════════════════════════════════════════════════════════════════ */
  var state = {
    mode: 'overview',        // overview | aurelion | selene | carcados | idra | relations | machines | episode
    drawerOpen: false,
    timelineIndex: 4,
    drawer: { type: null, sysId: null, charId: null, relNode: 'serena', machineFilter: 'all', machineId: null, machinePlate: 0, partId: 'front' },
    lightbox: { items: [], idx: 0, open: false },
    /* 신의 버튼 5종 상태 */
    observe: { active: false, targetKey: null, cur: null, dir: 1 },
    whispers: [],
    whisperSeq: 0,
    chronicles: [],
    /* 살아 있는 성단 관측 상태 */
    living: { focus: null, rigId: 'golden-shadow', notice: '' },
    /* 격납고 진입/복귀 상태 (idle | descend | hangar | ascend) — bay: aurelion(사일로) | selene(수면 도크) */
    hangar: { phase: 'idle', t0: 0, saved: null, bay: null }
  };
  try {
    var _chrRaw = window.localStorage.getItem(CHRON_KEY);
    if (_chrRaw) { var _chrArr = JSON.parse(_chrRaw); if (Array.isArray(_chrArr)) state.chronicles = _chrArr.slice(0, 30); }
  } catch (e) { /* 저장소 비활성(사생활 보호 모드 등) — 메모리 목록으로 동작 */ }

  var size = { w: window.innerWidth, h: window.innerHeight };
  var isMobile = function () { return size.w / size.h < 0.9 || size.w <= 900; };

  /* ══════════════════════════════════════════════════════════════════
   * 2. Three.js — 렌더러 · 카메라 · 등급/조명
   * ══════════════════════════════════════════════════════════════════ */
  var canvas = $('#gl');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(size.w, size.h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.setClearColor(0x04060c, 1);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(42, size.w / size.h, 0.1, 700);

  var ctxLost = 0;
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); ctxLost++; }, false);

  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  /* ── 환경맵 (PMREM · 금속 반사용, 조명 예산 밖) ── */
  function makeEnv() {
    var c = document.createElement('canvas'); c.width = 512; c.height = 256;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#121a2a'); grad.addColorStop(0.40, '#2a3a58'); grad.addColorStop(0.50, '#7d92b6');
    grad.addColorStop(0.56, '#202b44'); grad.addColorStop(1, '#05070d');
    g.fillStyle = grad; g.fillRect(0, 0, 512, 256);
    var r1 = g.createRadialGradient(140, 66, 0, 140, 66, 130);
    r1.addColorStop(0, 'rgba(255,228,176,1)'); r1.addColorStop(0.3, 'rgba(255,208,140,.45)'); r1.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = r1; g.fillRect(0, 0, 512, 256);
    var r2 = g.createRadialGradient(380, 118, 0, 380, 118, 170);
    r2.addColorStop(0, 'rgba(170,220,255,.55)'); r2.addColorStop(1, 'rgba(170,220,255,0)');
    g.fillStyle = r2; g.fillRect(0, 0, 512, 256);
    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.encoding = THREE.sRGBEncoding;
    var pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    var env = pm.fromEquirectangular(tex).texture;
    tex.dispose(); pm.dispose();
    return env;
  }
  scene.environment = makeEnv();
  if (HANGAR) HANGAR.init(renderer, canvas);

  /* ── 3광원 예산: Key Directional + Fill Ambient (+ 환경맵) ── */
  var keyLight = new THREE.DirectionalLight(0xfff0d8, 1.55);
  keyLight.position.set(-14, 22, 16);
  scene.add(keyLight);
  var fillLight = new THREE.AmbientLight(0x7f93b8, 0.42);
  scene.add(fillLight);

  /* ── 글로우 텍스처 ── */
  function glowTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0.0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.10, 'rgba(255,255,255,.86)');
    rg.addColorStop(0.26, 'rgba(255,255,255,.34)');
    rg.addColorStop(0.52, 'rgba(255,255,255,.10)');
    rg.addColorStop(0.80, 'rgba(255,255,255,.02)');
    rg.addColorStop(1.0, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    var t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  }
  var GLOW_TEX = glowTexture();

  /* ── 아나모픽 플레어 텍스처 (가로로 얇은 수평 광선 · 가산 전용) ── */
  function flareTexture() {
    var w = 512, h = 64, c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d');
    var img = g.createImageData(w, h), d = img.data;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var dx = (x - w / 2) / (w / 2), dy = (y - h / 2) / (h / 2);
        var streak = Math.exp(-Math.pow(dx / 0.36, 2) * 3.2) * Math.exp(-Math.pow(dy / 0.085, 2) * 2.4) * 0.86;
        var core = Math.exp(-dx * dx * 420) * Math.exp(-dy * dy * 26) * 0.95;
        var tip = Math.exp(-Math.pow((Math.abs(dx) - 0.42) / 0.20, 2)) * Math.exp(-dy * dy * 12) * 0.16;
        var a = Math.max(0, Math.min(1, streak + core + tip));
        var i = (y * w + x) * 4;
        d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(c); t.needsUpdate = true; t.encoding = THREE.sRGBEncoding;
    return t;
  }
  var FLARE_TEX = flareTexture();

  function makeFlare(hex, width, height, opacity, depthTest) {
    var m = new THREE.SpriteMaterial({
      map: FLARE_TEX, color: new THREE.Color(hex), transparent: true, opacity: opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: depthTest !== false, toneMapped: false
    });
    var s = new THREE.Sprite(m);
    s.scale.set(width, height, 1);
    return s;
  }

  function makeSprite(hex, scale, opacity, depthTest) {
    var m = new THREE.SpriteMaterial({
      map: GLOW_TEX, color: new THREE.Color(hex), transparent: true, opacity: opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: depthTest !== false, toneMapped: false
    });
    var s = new THREE.Sprite(m);
    s.scale.set(scale, scale, 1);
    return s;
  }

  /* ══════════════════════════════════════════════════════════════════
   * 3. 하늘 — 흑요석 인디고 성막 + 성진(星塵) 띠 + 2층 별
   * ══════════════════════════════════════════════════════════════════ */
  var skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: [
      'varying vec3 vDir;',
      'void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
    ].join('\n'),
    fragmentShader: [
      'varying vec3 vDir;',
      'uniform float uTime;',
      'float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
      'float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);',
      '  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),',
      '             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }',
      'float fbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.07 + vec3(0.3, 1.1, 0.7); a *= 0.5; } return s; }',
      'void main(){',
      '  vec3 d = normalize(vDir);',
      /* 흑요석 남색 우주 — 깊고 고요한 바탕 */
      '  vec3 base = mix(vec3(0.008, 0.013, 0.030), vec3(0.020, 0.030, 0.062), smoothstep(-0.85, 0.95, d.y));',
      /* 은하수 대원 좌표 (띠의 법선 · 긴 방향 · 높이) */
      '  vec3 gN = normalize(vec3(0.46, 0.72, -0.52));',
      '  float glat = dot(d, gN);',
      '  vec3 gx = normalize(cross(gN, vec3(0.0, 1.0, 0.0)));',
      '  vec3 gy = cross(gN, gx);',
      '  vec3 q = vec3(dot(d, gx), dot(d, gy), glat);',
      '  float cloud = fbm3(q * 2.6 + vec3(1.7, 0.3, 2.1));',
      '  float fine  = noise(q * 11.0 + vec3(4.2, 1.9, 0.7));',
      '  float dustN = fbm3(q * vec3(3.4, 3.4, 8.5) + vec3(5.1, 2.7, 0.4));',
      /* 띠 단면: 단단한 중심대 + 넓은 은은한 후광 */
      '  float core = exp(-(glat * glat) / 0.011);',
      '  float halo = exp(-(glat * glat) / 0.090);',
      '  float bulge = 0.55 + 0.75 * cloud + 0.30 * fine;',
      /* 성간 먼지 띠의 미세한 어둠 */
      '  float lane = smoothstep(0.40, 0.72, dustN) * exp(-(glat * glat) / 0.022);',
      '  vec3 glow = vec3(0.34, 0.28, 0.195) * (core * bulge) * 0.62;',
      '  glow += vec3(0.105, 0.130, 0.195) * (halo * (0.45 + 0.70 * cloud)) * 0.55;',
      '  glow *= (1.0 - 0.58 * lane);',
      /* 은하수 안의 미세 항성 먼지 입자 */
      '  float grain = pow(noise(d * 165.0), 15.0) * (core * 0.9 + halo * 0.22);',
      '  glow += vec3(0.84, 0.80, 0.70) * grain * 0.9;',
      '  vec3 col = base + glow;',
      /* 4대 항성계 방향의 아주 옅은 고유 색기 (과한 네온 금지) */
      '  col += vec3(0.075, 0.052, 0.018) * pow(max(dot(d, normalize(vec3(-0.97, 0.20, 0.12))), 0.0), 5.0) * 0.42;',
      '  col += vec3(0.026, 0.060, 0.088) * pow(max(dot(d, normalize(vec3(0.83, 0.25, -0.46))), 0.0), 5.0) * 0.42;',
      '  col += vec3(0.018, 0.055, 0.062) * pow(max(dot(d, normalize(vec3(0.61, -0.34, 0.58))), 0.0), 5.0) * 0.42;',
      '  col += vec3(0.050, 0.032, 0.086) * pow(max(dot(d, normalize(vec3(-0.67, -0.37, -0.61))), 0.0), 5.0) * 0.42;',
      '  col += (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) * 0.0032;',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  });
  var sky = new THREE.Mesh(new THREE.SphereGeometry(240, 48, 32), skyMat);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);

  var starMats = [];
  function buildStars() {
    var rnd = mulberry32(20270101);
    var bandN = new THREE.Vector3(0.46, 0.72, -0.52).normalize();
    var bandX = new THREE.Vector3().crossVectors(bandN, new THREE.Vector3(0, 1, 0)).normalize();
    var bandY = new THREE.Vector3().crossVectors(bandN, bandX).normalize();
    function gauss() { return (rnd() + rnd() + rnd() + rnd() - 2) * 0.7; }
    /* 별빛 온도 — 따뜻한 아이보리 · 옅은 금빛 · 쿨 실버 · 청백 */
    var tints = [[0.90, 0.92, 1.00], [1.00, 0.93, 0.80], [0.80, 0.89, 1.00], [0.98, 0.88, 0.70], [0.97, 0.96, 0.94], [1.00, 0.90, 0.76]];
    var layers = [
      /* 원경 미세 항성 필드 */
      { count: 3200, rMin: 96, rMax: 178, sMin: 0.85, sMax: 2.0, bMin: 0.40, bMax: 1.0, tw: 0.55, par: 0.55 },
      /* 중간 밝기 항성 */
      { count: 340, rMin: 78, rMax: 160, sMin: 1.6, sMax: 3.2, bMin: 0.68, bMax: 1.0, tw: 1.0, par: 0.80 },
      /* 은하수 띠에 몰린 성진(星塵) 별무리 */
      { count: 3000, rMin: 108, rMax: 196, sMin: 0.55, sMax: 1.55, bMin: 0.34, bMax: 0.98, tw: 0.75, band: 0.115, par: 1.00 },
      /* 띠 주변의 드문 성진 */
      { count: 900, rMin: 112, rMax: 200, sMin: 0.6, sMax: 1.3, bMin: 0.30, bMax: 0.8, tw: 0.6, band: 0.30, par: 1.15 },
      /* 크고 작은 항성 광채 — 앵커 스타 (미세한 4방향 광선) */
      { count: 120, rMin: 86, rMax: 190, sMin: 2.2, sMax: 4.3, bMin: 0.82, bMax: 1.15, tw: 0.95, band: 0.22, bandShare: 0.6, par: 1.32 }
    ];
    layers.forEach(function (L) {
      var pos = new Float32Array(L.count * 3);
      var colA = new Float32Array(L.count * 3);
      var sizeA = new Float32Array(L.count);
      var phaseA = new Float32Array(L.count);
      var speedA = new Float32Array(L.count);
      for (var i = 0; i < L.count; i++) {
        var dir, r = L.rMin + rnd() * (L.rMax - L.rMin);
        if (L.band && (L.bandShare == null || rnd() < L.bandShare)) {
          var phi = rnd() * Math.PI * 2;
          var lat = gauss() * L.band;
          dir = new THREE.Vector3(
            Math.cos(phi) * bandX.x + Math.sin(phi) * bandY.x + lat * bandN.x,
            Math.cos(phi) * bandX.y + Math.sin(phi) * bandY.y + lat * bandN.y,
            Math.cos(phi) * bandX.z + Math.sin(phi) * bandY.z + lat * bandN.z
          ).normalize();
        } else {
          var u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
          dir = new THREE.Vector3(Math.cos(th) * s, u, Math.sin(th) * s);
        }
        pos[i * 3] = dir.x * r; pos[i * 3 + 1] = dir.y * r; pos[i * 3 + 2] = dir.z * r;
        var t = tints[(rnd() * tints.length) | 0];
        var b = L.bMin + Math.pow(rnd(), 2.0) * (L.bMax - L.bMin);
        colA[i * 3] = t[0] * b; colA[i * 3 + 1] = t[1] * b; colA[i * 3 + 2] = t[2] * b;
        sizeA[i] = L.sMin + Math.pow(rnd(), 2.2) * (L.sMax - L.sMin);
        phaseA[i] = rnd() * Math.PI * 2;
        speedA[i] = (0.4 + rnd() * 1.3) * L.tw;
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colA, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizeA, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phaseA, 1));
      geo.setAttribute('aSpeed', new THREE.BufferAttribute(speedA, 1));
      var mat = new THREE.ShaderMaterial({
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
        uniforms: {
          uTime: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() },
          /* 성진 관성 패럴랙스: 카메라 각속도 지연(NDC) × 층별 깊이 계수 + 줌 미세 스케일 */
          uInertia: { value: new THREE.Vector2(0, 0) }, uZoom: { value: 0 }, uLayer: { value: L.par || 1 }
        },
        vertexShader: [
          'attribute float aSize; attribute vec3 aColor; attribute float aPhase; attribute float aSpeed;',
          'uniform float uTime; uniform float uPixelRatio; uniform vec2 uInertia; uniform float uZoom; uniform float uLayer;',
          'varying vec3 vColor; varying float vTw; varying float vBig;',
          'void main(){',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  gl_Position = projectionMatrix * mv;',
          '  gl_Position.xy += uInertia * uLayer * gl_Position.w;',
          '  float tw = 0.68 + 0.32 * sin(uTime * aSpeed + aPhase);',
          '  vTw = tw; vColor = aColor; vBig = smoothstep(2.0, 3.6, aSize);',
          '  float persp = clamp(64.0 / max(14.0, -mv.z), 0.55, 1.85);',
          '  gl_PointSize = aSize * uPixelRatio * persp * (0.85 + 0.30 * tw) * (1.0 + uZoom * uLayer);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'varying vec3 vColor; varying float vTw; varying float vBig;',
          'void main(){',
          '  vec2 p = gl_PointCoord - 0.5;',
          '  float d = length(p);',
          '  float core = smoothstep(0.5, 0.03, d);',
          '  float a = pow(core, 2.1) * (0.55 + 0.45 * vTw);',
          '  if (vBig > 0.01) {',
          '    float sx = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 5.5);',
          '    float sy = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 5.5);',
          '    a += (sx + sy) * 0.50 * vBig * (0.6 + 0.4 * vTw);',
          '  }',
          '  if (a < 0.004) discard;',
          '  gl_FragColor = vec4(vColor * (0.92 + 0.55 * vTw), a);',
          '}'
        ].join('\n')
      });
      var pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false; pts.renderOrder = -50;
      scene.add(pts);
      starMats.push(mat);
    });
  }
  buildStars();

  /* ══════════════════════════════════════════════════════════════════
   * 4. 궤도 링 · 행성 셰이더 (Schlick Fresnel · 절차적 띠)
   * ══════════════════════════════════════════════════════════════════ */
  var planetMats = [];
  var cloudMats = [];
  var atmoMats = [];
  var ringMats = [];
  var starSurfaceMats = [];
  var gateFxMats = [];
  var ringShadowTargets = []; // { ball, ring, planetMat, ringMat }

  function makePlanetRing(sysId, p, starPos, atmo, tilt) {
    var geo = new THREE.RingGeometry(p.ring.inner, p.ring.outer, 160, 1);
    var mat = PS.makeRingMaterial(sysId, p, starPos, atmo);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2 + (tilt || 0.24);
    mesh.renderOrder = 5;
    ringMats.push(mat);
    return mesh;
  }

  function tickRing(radius, count, mat, bigEvery) {
    var geo = new THREE.BoxGeometry(0.018, 0.16, 0.018);
    var inst = new THREE.InstancedMesh(geo, mat, count);
    var m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
    var e = new THREE.Euler();
    for (var i = 0; i < count; i++) {
      var a = i / count * Math.PI * 2;
      pos.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      e.set(0, 0, a); q.setFromEuler(e);
      var sc = (i % (bigEvery || 4) === 0) ? 1.55 : 0.75;
      s.set(1, sc, 1);
      m.compose(pos, q, s);
      inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    return inst;
  }

  /* ── 케플러 타원 궤도 링 메쉬 (orbit-local XZ 평면 · 근점 인수 ω 회전 포함) ── */
  function makeOrbitTubeGeometry(a, e, omega, tube, seg) {
    var p = a * (1 - e * e);
    var pts = [];
    var N = 72;
    for (var i = 0; i < N; i++) {
      var nu = i / N * Math.PI * 2;
      var r = p / (1 + e * Math.cos(nu));
      var ang = nu + omega;
      pts.push(new THREE.Vector3(r * Math.cos(ang), 0, -r * Math.sin(ang)));
    }
    var curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    return new THREE.TubeGeometry(curve, seg || 180, tube, 5, true);
  }

  /* ══════════════════════════════════════════════════════════════════
   * 5. 4대 항성계
   * ══════════════════════════════════════════════════════════════════ */
  var sysRefs = {};
  var planetOrbits = [];   // { orbit, pivot, holder, systemId, index, name, resonance, spec }
  var primaryPlanets = {}; // sysId → 대표 행성 holder (관측 대상)
  var beaconList = [];     // 기체 궤도 표식
  var machineRefs = {};    // machineId → 표식 ref
  var spinObjects = []; // { obj, speed, phase }
  var orbitDecor = [];  // 클로즈업 화보에서 숨길 궤도선 · 아스트롤라베 프레임
  var starVisuals = {}; // sysId → [core, halo, haloWide, flare]

  function buildSystem(sys) {
    var sc = sys.scene, pal = sys.palette;
    var sysIdx = W.systems.indexOf(sys);
    var g = new THREE.Group();
    g.position.fromArray(sc.pos);
    var starPos = new THREE.Vector3().fromArray(sc.pos);

    /* 성운 먼지 헤일로 (아주 옅게) */
    var dust = makeSprite(sc.dust, 24, 0.15, true);
    g.add(dust);
    var dust2 = makeSprite(pal.primary, 13, 0.10, true);
    g.add(dust2);

    /* 항성 — DarkEngine 플라즈마 대류 과립 + 온도별 프레넬 림 + 코로나 셸 + 얇은 아나모픽 플레어 */
    var coreMat = PS.makeStarMaterial(sys.id);
    starSurfaceMats.push(coreMat);
    var core = new THREE.Mesh(new THREE.SphereGeometry(0.50, 52, 34), coreMat);
    g.add(core);
    spinObjects.push({ obj: core, speed: 0.030, axis: 'y' });
    var halo = makeSprite(sc.star, 4.8, 0.70, true);
    g.add(halo);
    var haloWide = makeSprite(sc.corona, 12.0, 0.20, true);
    g.add(haloWide);
    /* 가로로 얇은 아나모픽 플레어 — 항성 온도색 */
    var flare = makeFlare(sc.star, 10.4, 0.64, 0.64, true);
    flare.renderOrder = 6;
    g.add(flare);
    starVisuals[sys.id] = [core, halo, haloWide, flare];

    /* 궤도 · 행성 */
    var metalHex = { aurelion: '#c9a35c', selene: '#c3ccd6', carcados: '#6f99a3', idra: '#6c5a90' }[sys.id];
    var ringMetal = new THREE.MeshStandardMaterial({ color: lin(metalHex), metalness: 1.0, roughness: 0.34, envMapIntensity: 1.3 });
    var ringMetalDim = new THREE.MeshStandardMaterial({ color: lin(metalHex), metalness: 0.9, roughness: 0.5, envMapIntensity: 1.0 });

    var planets = [];
    sc.planets.forEach(function (p, i) {
      var orbit = new THREE.Group();
      orbit.rotation.x = p.incl;
      orbit.rotation.z = p.incl * 0.42;
      g.add(orbit);

      /* 케플러 타원 궤도 — 이심률 e · 장반경 a · 각운동량 보존 dθ/dt = h / r²
       * 공전 주기는 아르카 게이트 위상 맥박(8초)의 정수배로 양자화(궤도 공명). */
      var dirSign = p.speed < 0 ? -1 : 1;
      var basePeriod = Math.PI * 2 / Math.abs(p.speed);
      var q = ORBITAL.quantizePeriod(basePeriod, ORBITAL.TUNING.GATE_PULSE_PERIOD);
      var ecc = 0.055 + 0.032 * ((sysIdx * 3 + i * 2) % 5);          // 0.055 ~ 0.183
      var argPeri = (sysIdx * 1.37 + i * 2.11 + 0.6) % (Math.PI * 2); // 근점 방위
      var orbitK = ORBITAL.createKepler({ a: p.r, e: ecc, period: q.period, dir: dirSign, periapsis: argPeri, phase: p.phase });

      var ringLine = new THREE.Mesh(makeOrbitTubeGeometry(p.r, ecc, argPeri, i === 0 ? 0.020 : 0.014, 180), i === 0 ? ringMetal : ringMetalDim);
      orbit.add(ringLine);
      orbitDecor.push(ringLine);

      var pivot = new THREE.Object3D();
      pivot.rotation.y = orbitK.alpha();
      orbit.add(pivot);

      var holder = new THREE.Object3D();
      holder.position.x = orbitK.r();
      pivot.add(holder);

      planetOrbits.push({
        orbit: orbitK, pivot: pivot, holder: holder, systemId: sys.id, index: i, name: p.name,
        resonance: q.resonance,
        spec: { a: p.r, e: ecc, period: q.period, dir: dirSign, periapsis: argPeri, phase: p.phase }
      });
      if (i === 0) primaryPlanets[sys.id] = holder;

      /* DarkEngine 행성 4계층 — 절차 PBR 지표 + 독립 구름층 + 얇은 대기 헤일로 + 고리 */
      var mat = PS.makePlanetMaterial(sys.id, i, p, starPos, sc.atmo, 0.26);
      planetMats.push(mat);
      var segU = p.size >= 0.50 ? (isMobile() ? 56 : 72) : (p.size >= 0.26 ? (isMobile() ? 32 : 48) : (isMobile() ? 22 : 36));
      var segV = p.size >= 0.50 ? (isMobile() ? 36 : 48) : (p.size >= 0.26 ? (isMobile() ? 22 : 32) : (isMobile() ? 14 : 24));
      var ball = new THREE.Mesh(new THREE.SphereGeometry(p.size, segU, segV), mat);
      holder.add(ball);
      spinObjects.push({ obj: ball, speed: 0.050 + 0.016 * ((sysIdx + i) % 4), axis: 'y' });

      var cloudMat = PS.makeCloudMaterial(sys.id, i, starPos, sc.atmo);
      cloudMats.push(cloudMat);
      var cSegU = Math.max(20, Math.floor(segU * 0.62));
      var cSegV = Math.max(13, Math.floor(segV * 0.62));
      var cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(p.size * 1.014, cSegU, cSegV), cloudMat);
      cloudMesh.rotation.z = (i % 2 ? 0.15 : -0.11);
      cloudMesh.renderOrder = 2;
      holder.add(cloudMesh);
      spinObjects.push({ obj: cloudMesh, speed: (PS.LOOKS[sys.id] ? PS.LOOKS[sys.id].cloudSpeed : 0.045) + i * 0.005, axis: 'y' });

      var atmoMat = PS.makeAtmoMaterial(sys.id, starPos, sc.atmo);
      atmoMats.push(atmoMat);
      var atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(p.size * 1.035, Math.max(24, Math.floor(segU * 0.52)), Math.max(14, Math.floor(segV * 0.52))), atmoMat);
      atmoMesh.renderOrder = 3;
      holder.add(atmoMesh);

      /* 고리 행성 — 동심원 · 카시니 간극 · 행성 그늘 · 표면 고리 그림자 */
      if (p.ring) {
        var ringMesh = makePlanetRing(sys.id, p, starPos, sc.atmo, 0.26);
        holder.add(ringMesh);
        ringShadowTargets.push({ ball: ball, ring: ringMesh, planetMat: mat, ringMat: ringMesh.material });
      }

      /* 셀레네 — 수직 궤도 엘리베이터 첨탑 */
      if (p.spire) {
        var spireMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d8f3ff'), transparent: true, opacity: 0.85, toneMapped: false });
        var spire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 2.1, 5), spireMat);
        spire.position.y = p.size + 1.02;
        holder.add(spire);
        var tip = makeSprite('#b8e8ff', 0.85, 0.9, true);
        tip.position.y = p.size + 2.05;
        holder.add(tip);
        var crown = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.010, 5, 40), ringMetal);
        crown.rotation.x = Math.PI / 2 + 0.12;
        crown.position.y = p.size + 1.72;
        holder.add(crown);
      }

      /* 카르카도스 — 분쇄 고리 (소행성대) */
      if (p.belt) {
        var rnd = mulberry32(77 + i);
        var N = 72;
        var inst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.045, 0), new THREE.MeshStandardMaterial({ color: lin('#9bb6bc'), metalness: 0.55, roughness: 0.55, envMapIntensity: 1.1 }), N);
        var mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler(), vv = new THREE.Vector3(), ss = new THREE.Vector3();
        for (var k = 0; k < N; k++) {
          var ang = rnd() * Math.PI * 2, rr = p.size * (1.55 + rnd() * 0.7);
          vv.set(Math.cos(ang) * rr, (rnd() - 0.5) * 0.14, Math.sin(ang) * rr);
          ee.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28); qq.setFromEuler(ee);
          var s = 0.5 + rnd() * 1.1; ss.set(s, s * 0.7, s);
          mm.compose(vv, qq, ss); inst.setMatrixAt(k, mm);
        }
        inst.instanceMatrix.needsUpdate = true;
        var belt = new THREE.Group(); belt.add(inst);
        holder.add(belt);
        spinObjects.push({ obj: belt, speed: 0.34, axis: 'y' });
      }

      /* 이드라 — 안개 장막 입자 고리 */
      if (p.veil) {
        var rnd2 = mulberry32(913 + i);
        var NP = 190;
        var pos = new Float32Array(NP * 3), col = new Float32Array(NP * 3), sz = new Float32Array(NP);
        var cc = lin('#b497dc');
        for (var v = 0; v < NP; v++) {
          var a2 = rnd2() * Math.PI * 2, r2 = p.size * (1.35 + rnd2() * 1.5);
          pos[v * 3] = Math.cos(a2) * r2; pos[v * 3 + 1] = (rnd2() - 0.5) * 0.22; pos[v * 3 + 2] = Math.sin(a2) * r2;
          var bb = 0.35 + rnd2() * 0.5;
          col[v * 3] = cc.r * bb; col[v * 3 + 1] = cc.g * bb; col[v * 3 + 2] = cc.b * bb;
          sz[v] = 1.2 + rnd2() * 1.6;
        }
        var vg = new THREE.BufferGeometry();
        vg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        vg.setAttribute('color', new THREE.BufferAttribute(col, 3));
        vg.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
        var vm = new THREE.ShaderMaterial({
          transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true,
          uniforms: { uPixelRatio: { value: renderer.getPixelRatio() } },
          vertexShader: [
            'attribute float aSize; uniform float uPixelRatio; varying vec3 vC;',
            'void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;',
            '  gl_PointSize = aSize * uPixelRatio * clamp(26.0 / max(4.0, -mv.z), 0.6, 2.4); }'
          ].join('\n'),
          fragmentShader: [
            'varying vec3 vC;',
            'void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(vC, a * 0.55); }'
          ].join('\n')
        });
        var veil = new THREE.Points(vg, vm);
        veil.renderOrder = 1;
        var veilG = new THREE.Group(); veilG.add(veil); veilG.rotation.x = 0.35;
        holder.add(veilG);
        spinObjects.push({ obj: veilG, speed: -0.22, axis: 'y' });
      }

      planets.push({ pivot: pivot, mat: mat, speed: p.speed, orbit: orbitK, holder: holder, name: p.name, primary: i === 0 });
    });

    /* 시스템 외곽 아스트롤라베 황동 링 (눈금 포함) */
    var outerR = 6.05 + (sys.id === 'aurelion' ? 0.25 : 0);
    var frame = new THREE.Group();
    frame.rotation.set(Math.PI / 2 + 0.30, 0.0, 0.16);
    g.add(frame);
    var frameRing = new THREE.Mesh(new THREE.TorusGeometry(outerR, 0.030, 6, 180), ringMetal);
    frame.add(frameRing);
    frame.add(tickRing(outerR + 0.20, 64, ringMetalDim, 4));
    orbitDecor.push(frame);
    var frame2 = new THREE.Group();
    frame2.rotation.set(Math.PI / 2 - 0.52, 0.0, -0.42);
    g.add(frame2);
    var frameRing2 = new THREE.Mesh(new THREE.TorusGeometry(outerR - 0.65, 0.018, 6, 180), ringMetalDim);
    frame2.add(frameRing2);
    orbitDecor.push(frame2);
    spinObjects.push({ obj: frame, speed: 0.035, axis: 'z' });
    spinObjects.push({ obj: frame2, speed: -0.05, axis: 'z' });

    scene.add(g);
    sysRefs[sys.id] = { group: g, core: core, halo: halo, haloWide: haloWide, dust: dust, dust2: dust2, planets: planets, starPos: starPos, labelPos: new THREE.Vector3(sc.pos[0], sc.pos[1] + 3.4, sc.pos[2]) };
  }
  W.systems.forEach(buildSystem);

  /* ══════════════════════════════════════════════════════════════════
   * 6. 아르카 게이트 — 역회전 황동·티타늄 아스트롤라베 아밀러리
   * ══════════════════════════════════════════════════════════════════ */
  var CORE_VS = [
    'varying vec3 vN; varying vec3 vW; varying vec3 vP;',
    'void main(){',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vP = position;',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');
  var gateDustMat = null;
  var gateRefs = (function buildGate() {
    var g = new THREE.Group();
    var brass = new THREE.MeshStandardMaterial({ color: lin('#d9b36c'), metalness: 1.0, roughness: 0.24, envMapIntensity: 1.75 });
    var brassDark = new THREE.MeshStandardMaterial({ color: lin('#8a6a3a'), metalness: 0.96, roughness: 0.40, envMapIntensity: 1.35 });
    var titan = new THREE.MeshStandardMaterial({ color: lin('#9aa6b8'), metalness: 1.0, roughness: 0.24, envMapIntensity: 1.7 });

    var coreMat = new THREE.ShaderMaterial({
      uniforms: { uA: { value: lin('#fff2d2').multiplyScalar(2.9) }, uB: { value: lin('#ffb45c').multiplyScalar(0.7) } },
      vertexShader: CORE_VS,
      fragmentShader: [
        'varying vec3 vN; varying vec3 vW; varying vec3 vP;',
        'uniform vec3 uA; uniform vec3 uB;',
        'void main(){ vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
        '  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 1.6);',
        '  gl_FragColor = vec4(mix(uA, uB, rim), 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n')
    });
    var core = new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 22), coreMat);
    g.add(core);
    var halo = makeSprite('#fff0cf', 3.4, 0.62, true); g.add(halo);
    var haloWide = makeSprite('#e2b672', 9.5, 0.15, true); g.add(haloWide);
    var gateFlare = makeFlare('#ffe2a8', 11.4, 0.54, 0.34, true);
    gateFlare.renderOrder = 6;
    g.add(gateFlare);

    /* 금빛 시머 링 — 중심 완전 투과(additive) · opacity 0.12~0.18, 검은 도넛 금지 */
    var shimmerMat = PS.makeShimmerMaterial('#e8c47a');
    gateFxMats.push(shimmerMat);
    var shimmer = new THREE.Mesh(new THREE.RingGeometry(2.45, 5.05, 128, 1), shimmerMat);
    shimmer.rotation.x = -Math.PI / 2;
    shimmer.renderOrder = 2;
    g.add(shimmer);

    /* 게이트 주변을 떠다니는 극세 황금 성진 입자 */
    gateDustMat = PS.makeDustMaterial('#f4d79a', renderer.getPixelRatio());
    var dustRnd = mulberry32(452001);
    var DN = 230;
    var dpos = new Float32Array(DN * 3), dsize = new Float32Array(DN), dphase = new Float32Array(DN);
    for (var di = 0; di < DN; di++) {
      var da = dustRnd() * Math.PI * 2;
      var dr = 3.55 + dustRnd() * 1.95;
      dpos[di * 3] = Math.cos(da) * dr;
      dpos[di * 3 + 1] = (dustRnd() - 0.5) * 1.55;
      dpos[di * 3 + 2] = Math.sin(da) * dr;
      dsize[di] = 1.25 + Math.pow(dustRnd(), 2.2) * 3.5;
      dphase[di] = dustRnd();
    }
    var dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    dg.setAttribute('aSize', new THREE.BufferAttribute(dsize, 1));
    dg.setAttribute('aPhase', new THREE.BufferAttribute(dphase, 1));
    var dust = new THREE.Points(dg, gateDustMat);
    dust.frustumCulled = false; dust.renderOrder = 2;
    g.add(dust);

    var rings = [];
    function addRing(radius, tube, mat, rot, speed, ticks, tickMat) {
      var spin = new THREE.Group();
      g.add(spin);
      var frame = new THREE.Group();
      frame.rotation.set(rot[0], rot[1], rot[2]);
      spin.add(frame);
      frame.add(new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 200), mat));
      if (ticks) frame.add(tickRing(radius + 0.14, ticks, tickMat || brassDark, 6));
      spin.userData.speed = speed;
      rings.push(spin);
      return { spin: spin, frame: frame };
    }
    addRing(2.70, 0.036, brass, [Math.PI / 2, 0, 0], 0.11, 0);
    addRing(3.28, 0.028, titan, [0.62, 0.35, 0.20], -0.078, 0);
    addRing(3.88, 0.024, brassDark, [-0.85, 0.10, 0.95], 0.058, 0);
    var outer = addRing(4.64, 0.030, brass, [Math.PI / 2, 0, 0], -0.038, 72, brassDark);
    /* 극세 이중 샴페인 골드 아스트롤라베 링 */
    addRing(4.86, 0.010, brass, [Math.PI / 2, 0, 0], 0.029, 0);
    addRing(4.34, 0.009, brass, [Math.PI / 2, 0, 0], -0.052, 0);

    /* 4대 항성계 보석 노드 (외곽 황동 링 위 · 각 항성계 방향) */
    W.systems.forEach(function (s) {
      var a = Math.atan2(s.scene.pos[2], s.scene.pos[0]);
      var gemMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(s.palette.primary), toneMapped: false });
      var gem = new THREE.Mesh(new THREE.SphereGeometry(0.10, 14, 10), gemMat);
      gem.position.set(Math.cos(a) * 4.64, Math.sin(a) * 4.64, 0);
      outer.frame.add(gem);
      var gl = makeSprite(s.palette.primary, 1.05, 0.85, true);
      gl.position.copy(gem.position); outer.frame.add(gl);
    });

    scene.add(g);
    return { group: g, rings: rings, core: core, halo: halo, haloWide: haloWide };
  })();

  /* ══════════════════════════════════════════════════════════════════
   * 7. 항행 항로 — 빛의 맥박이 흐르는 곡선 레인
   * ══════════════════════════════════════════════════════════════════ */
  var laneMats = [];
  var laneList = [];   // {mat, ownerId, base}
  var gateLanes = {}; // sysId -> {mat, mesh}
  var LANE_VS = [
    'varying vec2 vUv;',
    'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  ].join('\n');
  var LANE_FS = [
    'varying vec2 vUv;',
    'uniform float uTime; uniform float uSpeed; uniform float uDots; uniform float uOpacity; uniform float uActive; uniform float uWell; uniform float uWellK;',
    'uniform vec3 uColor;',
    'void main(){',
    '  float x = vUv.x;',
    /* 아르카 게이트 중력 우물 좌표: D(x) = x − (well/k)(1 − e^{−k x}), D′ = 1 − well·e^{−k x}
     * 광자 펄스는 게이트 부근에서 빠르고(우물이 깊은 곳) 항성계 끝으로 갈수록 느려진다. */
    '  float D = x - (uWell / uWellK) * (1.0 - exp(-uWellK * x));',
    '  float travel = fract(D * uDots - uTime * uSpeed * (1.0 + uActive * 1.35));',
    '  float bead = pow(max(0.0, 1.0 - abs(travel - 0.5) * 2.0), 5.0);',
    '  float ends = smoothstep(0.0, 0.055, x) * smoothstep(1.0, 0.945, x);',
    '  float base = 0.16 + 0.20 * uActive;',
    '  float well = 1.0 + 0.40 * uWell * exp(-uWellK * x);',
    '  float a = (base + bead * (0.70 + 0.62 * uActive) * well) * ends * uOpacity;',
    '  vec3 c = uColor * (0.58 * well + 2.10 * bead * (0.72 + 0.55 * uActive) * well);',
    '  gl_FragColor = vec4(c, a);',
    '}'
  ].join('\n');

  function makeLane(points, hex, opt) {
    opt = opt || {};
    var curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
    var geo = new THREE.TubeGeometry(curve, opt.seg || 140, opt.radius || 0.030, 5, false);
    var mat = new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: {
        uTime: { value: 0 }, uColor: { value: new THREE.Color(hex) },
        uSpeed: { value: opt.speed || 0.14 }, uDots: { value: opt.dots || 6 },
        uOpacity: { value: opt.opacity || 0.9 }, uActive: { value: 0 },
        uWell: { value: opt.well != null ? opt.well : 0 }, uWellK: { value: ORBITAL.TUNING.LANE_WELL_K }
      },
      vertexShader: LANE_VS, fragmentShader: LANE_FS
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3; mesh.frustumCulled = false;
    scene.add(mesh);
    laneMats.push(mat);
    var entry = { mesh: mesh, mat: mat, ownerId: opt.ownerId || null, base: opt.opacity || 0.9 };
    laneList.push(entry);
    return entry;
  }

  W.systems.forEach(function (sys) {
    var dir = new THREE.Vector3().fromArray(sys.scene.pos);
    var dirN = dir.clone().normalize();
    var perp = new THREE.Vector3().crossVectors(dirN, new THREE.Vector3(0, 1, 0)).normalize();
    var start = dirN.clone().multiplyScalar(4.78);
    var end = dir.clone().sub(dirN.clone().multiplyScalar(2.1));
    var p1 = start.clone().lerp(end, 0.30).addScaledVector(perp, 2.0).add(new THREE.Vector3(0, 1.7, 0));
    var p2 = start.clone().lerp(end, 0.68).addScaledVector(perp, -1.5).add(new THREE.Vector3(0, -1.2, 0));
    var lane = makeLane([start, p1, p2, end], sys.palette.primary, { dots: 6, speed: 0.13, radius: 0.028, opacity: 1.0, ownerId: sys.id, well: ORBITAL.TUNING.LANE_WELL_GATE });
    gateLanes[sys.id] = lane;
  });
  /* 외곽 순환 항로 (① → ② → ③ → ④ → ①, 옅게) */
  W.systems.forEach(function (sys, i) {
    var a = new THREE.Vector3().fromArray(sys.scene.pos);
    var b = new THREE.Vector3().fromArray(W.systems[(i + 1) % W.systems.length].scene.pos);
    var m = a.clone().add(b).multiplyScalar(0.5);
    m.normalize().multiplyScalar(m.length() * 1.16);
    var s0 = a.clone().add(a.clone().normalize().multiplyScalar(2.6));
    var e0 = b.clone().add(b.clone().normalize().multiplyScalar(2.6));
    var q = new THREE.Vector3().crossVectors(a, b).normalize().multiplyScalar(2.4);
    var pts = [s0, m.clone().add(q).add(new THREE.Vector3(0, 1.6, 0)), m.clone().sub(q).add(new THREE.Vector3(0, -1.2, 0)), e0];
    makeLane(pts, sys.palette.secondary, { dots: 9, speed: 0.075, radius: 0.008, opacity: 0.52, seg: 160, well: ORBITAL.TUNING.LANE_WELL_RING });
  });

  /* ── 기체 궤도 표식 — 관측(시선 동행) 대상이 되는 작은 공명 표식 (5기체) ── */
  (function buildMachineBeacons() {
    (W.machines || []).forEach(function (m, i) {
      var ref = sysRefs[m.systemId];
      var sys = SYSTEM_MAP[m.systemId];
      if (!ref || !sys) return;
      var sysIdx = W.systems.indexOf(sys);
      var orbitG = new THREE.Group();
      orbitG.rotation.x = 0.20 + (i % 3) * 0.14;
      orbitG.rotation.z = (i - 2) * 0.085;
      ref.group.add(orbitG);
      var a = 2.02 + (i % 3) * 0.24;
      var e = 0.07 + 0.025 * (i % 3);
      var argPeri = 0.7 + i * 1.13;
      var q = ORBITAL.quantizePeriod(Math.PI * 2 / (0.16 + (i % 3) * 0.03), ORBITAL.TUNING.GATE_PULSE_PERIOD);
      var orbitK = ORBITAL.createKepler({ a: a, e: e, period: q.period, dir: (i % 2 ? -1 : 1), periapsis: argPeri, phase: 1.1 * i });
      var pivot = new THREE.Object3D(); pivot.rotation.y = orbitK.alpha(); orbitG.add(pivot);
      var holder = new THREE.Object3D(); holder.position.x = orbitK.r(); pivot.add(holder);
      var glow = makeSprite(sys.palette.primary, 0.60, 0.88, true); holder.add(glow);
      var core = makeSprite('#ffffff', 0.22, 0.95, true); holder.add(core);
      var ring = new THREE.Mesh(makeOrbitTubeGeometry(a, e, argPeri, 0.006, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(sys.palette.primary), transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false }));
      ring.visible = false;
      orbitG.add(ring);
      var entry = { id: m.id, nameKo: m.nameKo, systemId: m.systemId, sysIdx: sysIdx, orbit: orbitK, pivot: pivot, holder: holder, ring: ring, root: orbitG, color: sys.palette.primary, resonance: q.resonance };
      beaconList.push(entry);
      machineRefs[m.id] = entry;
    });
  })();

  /* ══════════════════════════════════════════════════════════════════
   * 8. 카메라 리그 — 오비트 · 0.7초 플라이 투 · 드로어 시프트
   * ══════════════════════════════════════════════════════════════════ */
  var cam = { theta: 0.62, pitch: 0.46, dist: 48, target: new THREE.Vector3(0, 0.4, 0) };
  var goal = { theta: 0.62, pitch: 0.46, dist: 48, target: new THREE.Vector3(0, 0.4, 0) };
  var tween = null;
  var shift = { x: 0, y: 0, tx: 0, ty: 0 };
  var userDragging = false;
  var lastInteract = -10;

  function focusSystemId() {
    if (state.mode === 'episode') return W.episode.systemId || 'aurelion';
    return SYSTEM_MAP[state.mode] ? state.mode : null;
  }
  function baseFov() { return isMobile() ? 54 : 42; }

  function goalForMode() {
    var mobile = isMobile();
    var sys = focusSystemId();
    if (!sys) {
      return {
        target: new THREE.Vector3(0, 0.4, 0),
        theta: state.mode === 'relations' ? 0.95 : 0.62,
        pitch: mobile ? 0.62 : 0.46,
        dist: mobile ? 110 : 48
      };
    }
    var s = SYSTEM_MAP[sys], v = s.scene.view;
    return {
      target: new THREE.Vector3().fromArray(s.scene.pos),
      theta: v.theta,
      pitch: v.pitch + (mobile ? 0.08 : 0),
      dist: v.dist * (mobile ? 2.0 : 1.0)
    };
  }

  function flyToMode(dur) {
    var g = goalForMode();
    if (!dur) {
      cam.target.copy(g.target); cam.theta = g.theta; cam.pitch = g.pitch; cam.dist = g.dist;
      goal.target.copy(g.target); goal.theta = g.theta; goal.pitch = g.pitch; goal.dist = g.dist;
      tween = null; return;
    }
    var from = { target: cam.target.clone(), theta: cam.theta, pitch: cam.pitch, dist: cam.dist };
    var to = { target: g.target.clone(), theta: cam.theta + wrapAngle(g.theta - cam.theta), pitch: g.pitch, dist: g.dist };
    tween = { t: 0, dur: dur, from: from, to: to };
    goal.target.copy(to.target); goal.theta = to.theta; goal.pitch = to.pitch; goal.dist = to.dist;
  }

  function applyViewOffset() {
    if (Math.abs(shift.x) < 0.5 && Math.abs(shift.y) < 0.5) {
      if (camera.view && camera.view.enabled) camera.clearViewOffset();
    } else {
      camera.setViewOffset(size.w, size.h, shift.x, shift.y, size.w, size.h);
    }
  }

  function computeShiftGoal() {
    if (!state.drawerOpen || !focusSystemId()) { shift.tx = 0; shift.ty = 0; return; }
    var d = $('#drawer');
    if (isMobile()) {
      var badge = $('.badge');
      var badgeBottom = badge ? badge.offsetTop + badge.offsetHeight : 76;
      var sheetTop = d.offsetTop || (size.h * 0.44);
      var centerY = Math.max(badgeBottom + 60, (badgeBottom + sheetTop) * 0.5 + 8);
      shift.tx = 0;
      shift.ty = size.h / 2 - centerY;
    } else {
      var w = d.offsetWidth || 412;
      var left = d.offsetLeft || (size.w - w - 16);
      shift.tx = size.w / 2 - left * 0.5;
      shift.ty = 16;
    }
  }

  var _obsV = new THREE.Vector3();
  function observeDist(base) { return base * (isMobile() ? 1.55 : 1); }
  function resolveObserveTarget() {
    var mode = state.mode;
    if (mode === 'machines' && state.drawer.machineId && machineRefs[state.drawer.machineId]) {
      var mr = machineRefs[state.drawer.machineId];
      return { key: 'machine:' + mr.id, kind: 'machine', id: mr.id, holder: mr.holder, label: mr.nameKo, base: 9.5 };
    }
    if (SYSTEM_MAP[mode]) {
      var chId = state.drawer.charId;
      var ch = chId && CHAR_MAP[chId];
      if (ch && ch.machineId && machineRefs[ch.machineId]) {
        var mr2 = machineRefs[ch.machineId];
        return { key: 'machine:' + mr2.id, kind: 'machine', id: mr2.id, holder: mr2.holder, label: ch.nameKo + ' · ' + mr2.nameKo, base: 9.5 };
      }
      if (primaryPlanets[mode]) {
        return { key: 'planet:' + mode, kind: 'planet', id: mode, holder: primaryPlanets[mode], label: SYSTEM_MAP[mode].nameKo + ' 대표 행성', base: 10.5 };
      }
    }
    if (mode === 'episode' && machineRefs['golden-shadow']) {
      var mr3 = machineRefs['golden-shadow'];
      return { key: 'machine:' + mr3.id, kind: 'machine', id: mr3.id, holder: mr3.holder, label: mr3.nameKo, base: 9.5 };
    }
    return { key: 'gate', kind: 'gate', id: 'gate', holder: null, label: '아르카 게이트', base: 22 };
  }
  function applyObserveGoal(resetDist) {
    if (!state.observe.active) return;
    var t = resolveObserveTarget();
    state.observe.cur = t;
    if (resetDist || state.observe.targetKey !== t.key) {
      state.observe.targetKey = t.key;
      goal.dist = observeDist(t.base);
      goal.pitch = isMobile() ? 0.42 : 0.30;
    }
    tween = null;
  }
  function stopObserve() {
    if (!state.observe.active) return;
    state.observe.active = false;
    state.observe.cur = null;
    state.observe.targetKey = null;
    updateGodbar();
  }
  function toggleObserve() {
    if (state.observe.active) { stopObserve(); return; }
    state.observe.active = true;
    state.observe.targetKey = null;
    applyObserveGoal(true);
    updateGodbar();
  }

  function updateCamera(dt) {
    /* ③ 관측 — 선택한 항성계/인물/기체 궤도를 카메라가 부드럽게 동행 */
    if (state.observe.active) {
      var ot = state.observe.cur || resolveObserveTarget();
      if (ot) {
        state.observe.cur = ot;
        if (ot.holder) ot.holder.getWorldPosition(_obsV); else _obsV.set(0, 0, 0);
        goal.target.lerp(_obsV, 1 - Math.exp(-dt * 4.6));
        cam.target.lerp(_obsV, 1 - Math.exp(-dt * 7.5));
        if (!userDragging) goal.theta += 0.045 * dt * state.observe.dir;
        goal.pitch += ((isMobile() ? 0.42 : 0.30) - goal.pitch) * (1 - Math.exp(-dt * 2.4));
        tween = null;
      }
    }
    if (tween) {
      tween.t += dt;
      var k = easeInOut(Math.min(1, tween.t / tween.dur));
      cam.theta = tween.from.theta + (tween.to.theta - tween.from.theta) * k;
      cam.pitch = tween.from.pitch + (tween.to.pitch - tween.from.pitch) * k;
      cam.dist = tween.from.dist + (tween.to.dist - tween.from.dist) * k;
      cam.target.lerpVectors(tween.from.target, tween.to.target, k);
      if (k >= 1) tween = null;
    } else {
      /* 자동 저속 회전 (전체 성단 · 인물 관계도) */
      if (!userDragging && !focusSystemId() && !reduceMotion && performance.now() / 1000 - lastInteract > 4) {
        var auto = 0.020 * dt;
        cam.theta += auto; goal.theta += auto;
      }
      var s = 1 - Math.exp(-dt * 7.5);
      cam.theta += (goal.theta - cam.theta) * s;
      cam.pitch += (goal.pitch - cam.pitch) * s;
      cam.dist += (goal.dist - cam.dist) * s;
      cam.target.lerp(goal.target, s);
    }
    /* 드로어 시프트 보간 */
    var ss = 1 - Math.exp(-dt * 6.5);
    shift.x += (shift.tx - shift.x) * ss;
    shift.y += (shift.ty - shift.y) * ss;
    if (Math.abs(shift.tx - shift.x) < 0.3) shift.x = shift.tx;
    if (Math.abs(shift.ty - shift.y) < 0.3) shift.y = shift.ty;
    applyViewOffset();

    camera.fov = baseFov();
    camera.aspect = size.w / size.h;
    camera.updateProjectionMatrix();

    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    camera.position.set(
      cam.target.x + cam.dist * cp * Math.sin(cam.theta),
      cam.target.y + cam.dist * sp,
      cam.target.z + cam.dist * cp * Math.cos(cam.theta)
    );
    camera.lookAt(cam.target);
  }

  /* ══════════════════════════════════════════════════════════════════
   * 9. 3D 라벨 · 화면 좌표 피킹
   * ══════════════════════════════════════════════════════════════════ */
  var labelEls = {};
  function buildLabels() {
    var root = $('#labels');
    W.systems.forEach(function (sys) {
      var b = document.createElement('button');
      b.className = 'syslabel';
      b.type = 'button';
      b.dataset.id = sys.id;
      b.style.setProperty('--accent', sys.palette.primary);
      b.innerHTML = '<span class="g">' + esc(sys.glyph) + '</span><span class="nm">' + esc(sys.nameKo) + '</span><span class="s">' + esc(sys.realm) + '</span>';
      b.addEventListener('click', function (e) { e.stopPropagation(); select(sys.id); });
      root.appendChild(b);
      labelEls[sys.id] = b;
    });
  }
  buildLabels();

  var _v = new THREE.Vector3();
  function projectToScreen(v3) {
    _v.copy(v3).project(camera);
    return { x: (_v.x * 0.5 + 0.5) * size.w, y: (-_v.y * 0.5 + 0.5) * size.h, z: _v.z };
  }

  function updateLabels() {
    var focused = focusSystemId();
    W.systems.forEach(function (sys) {
      var ref = sysRefs[sys.id], el = labelEls[sys.id];
      var p = projectToScreen(ref.labelPos);
      var visible = p.z < 1 && p.x > -80 && p.x < size.w + 80 && p.y > -60 && p.y < size.h + 60;
      el.classList.toggle('hidden', !visible || focused === sys.id);
      el.classList.toggle('dim', !!focused && focused !== sys.id);
      if (visible) el.style.transform = 'translate(-50%,-50%) translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)';
      /* 라벨 자체가 translate(-50%,-50%) 기준이므로 left/top 0 에서 이동 */
    });
  }

  function pickAt(px, py) {
    var best = null, bd = (isMobile() ? 48 : 66);
    bd = bd * bd;
    W.systems.forEach(function (sys) {
      var ref = sysRefs[sys.id];
      var p = projectToScreen(ref.starPos);
      if (p.z > 1) return;
      var dx = p.x - px, dy = p.y - py, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = sys.id; }
    });
    if (best) return best;
    var g = projectToScreen(new THREE.Vector3(0, 0, 0));
    if (g.z < 1) {
      var gx = g.x - px, gy = g.y - py;
      if (gx * gx + gy * gy < 58 * 58) return 'overview';
    }
    return null;
  }

  /* ══════════════════════════════════════════════════════════════════
   * 10. 포인터 · 휠 · 핀치 · 키보드
   * ══════════════════════════════════════════════════════════════════ */
  var pointers = new Map();
  var dragState = null;
  var pinchStart = null;
  var hintHidden = false;

  function hideHint() {
    if (hintHidden) return; hintHidden = true;
    var h = $('#hint'); if (h) h.classList.add('off');
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (state.hangar.phase !== 'idle') return;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragState = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false };
      tween = null;
    } else if (pointers.size === 2) {
      var arr = Array.from(pointers.values());
      pinchStart = { d: Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y), dist: goal.dist };
      dragState = null;
    }
  });
  canvas.addEventListener('pointermove', function (e) {
    if (state.hangar.phase !== 'idle') return;
    var p = pointers.get(e.pointerId);
    if (!p) {
      /* hover cursor */
      if (!userDragging) {
        var hit = pickAt(e.clientX, e.clientY);
        canvas.style.cursor = hit ? 'pointer' : 'grab';
      }
      return;
    }
    var dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 1 && dragState) {
      var mx = e.clientX - dragState.sx, my = e.clientY - dragState.sy;
      if (Math.abs(mx) + Math.abs(my) > 5) dragState.moved = true;
      if (dragState.moved) {
        userDragging = true;
        canvas.classList.add('dragging');
        hideHint();
        lastInteract = performance.now() / 1000;
        if (state.observe.active) stopObserve();   // 드래그 시 관측 자동 해제
        goal.theta -= dx * 0.0052;
        goal.pitch = Math.max(-0.85, Math.min(1.22, goal.pitch + dy * 0.0042));
        cam.theta -= dx * 0.0022;
      }
    } else if (pointers.size === 2 && pinchStart) {
      var arr = Array.from(pointers.values());
      var d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      if (d > 0) {
        goal.dist = Math.max(5, Math.min(140, pinchStart.dist * (pinchStart.d / d)));
        hideHint();
      }
    }
  });
  function endPointer(e) {
    if (state.hangar.phase !== 'idle') return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (pointers.size === 0) {
      canvas.classList.remove('dragging');
      userDragging = false;
      if (dragState && !dragState.moved && performance.now() - dragState.t < 600) {
        var hit = pickAt(e.clientX, e.clientY);
        if (hit) { if (hit === 'overview') select('overview'); else select(hit); }
      }
      dragState = null;
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', function (e) {
    if (state.hangar.phase !== 'idle') return;
    e.preventDefault();
    hideHint();
    tween = null;
    goal.dist = Math.max(5, Math.min(140, goal.dist * Math.exp(e.deltaY * 0.00095)));
    lastInteract = performance.now() / 1000;
  }, { passive: false });

  window.addEventListener('keydown', function (e) {
    if (state.hangar.phase !== 'idle') {
      if (e.key === 'Escape' && state.hangar.phase === 'hangar') exitHangar();
      return;
    }
    if (rosterState.open) {
      if (e.key === 'Escape') closeRoster();
      return;
    }
    if (awakenState.open) {
      if (e.key === 'Escape') closeAwaken();
      return;
    }
    if (state.lightbox.open) {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === 'ArrowRight') stepLightbox(1);
      return;
    }
    if (e.key === 'Escape' && state.drawerOpen) closeDrawer();
  });

  /* ══════════════════════════════════════════════════════════════════
   * 11. UI — 필 버튼 · 연표
   * ══════════════════════════════════════════════════════════════════ */
  var PILL_ITEMS = [
    { key: 'overview', label: '전체 성단', accent: '#e8d9b8' }
  ].concat(W.systems.map(function (s) {
    return { key: s.id, glyph: s.glyph, label: s.nameKo, accent: s.palette.primary };
  })).concat([
    { key: 'living', label: '살아 있는 성단', accent: '#9fe0c0' },
    { key: 'relations', label: '인물·관계도', accent: '#c9b7e2' },
    { key: 'machines', label: '기체 도감', accent: '#e8c47a' },
    { key: 'episode', label: '제1화', accent: '#f3cf8a' }
  ]);

  function buildPills() {
    var root = $('#pills');
    PILL_ITEMS.forEach(function (it) {
      var b = document.createElement('button');
      b.className = 'pill'; b.type = 'button'; b.dataset.key = it.key;
      b.style.setProperty('--accent', it.accent);
      b.innerHTML = (it.glyph ? '<span class="g">' + esc(it.glyph) + '</span>' : '') + esc(it.label);
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () { select(it.key); });
      root.appendChild(b);
    });
  }
  function setActivePill(key) {
    $$('#pills .pill').forEach(function (b) {
      var on = b.dataset.key === key;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on && b.scrollIntoView) {
        try { b.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) { /* 구형 브라우저 — 무시 */ }
      }
    });
  }
  buildPills();

  function buildTimeline() {
    var root = $('#tlTrack');
    W.timeline.forEach(function (t, i) {
      var b = document.createElement('button');
      b.className = 'tl-node'; b.type = 'button'; b.dataset.i = i;
      b.setAttribute('role', 'tab');
      b.innerHTML = '<span class="dot"></span><span class="lb">' + esc(t.short) + '</span><span class="bar"></span>';
      b.addEventListener('click', function () { setTimeline(i); });
      root.appendChild(b);
    });
    setTimeline(state.timelineIndex);
  }
  function setTimeline(i) {
    state.timelineIndex = i;
    var t = W.timeline[i];
    var stg = $('#tlStage'); if (stg) stg.textContent = W.meta.stageBadge;
    $$('#tlTrack .tl-node').forEach(function (b) {
      var k = +b.dataset.i;
      b.classList.toggle('active', k === i);
      b.classList.toggle('done', k < i);
      b.setAttribute('aria-selected', k === i ? 'true' : 'false');
    });
    $('#tlEra').textContent = t.era;
    $('#tlTitle').textContent = '— ' + t.title;
    $('#tlDetail').textContent = '· ' + t.kind + ' · ' + t.detail;
  }
  buildTimeline();

  /* ══════════════════════════════════════════════════════════════════
   * 12. 드로어 — 시스템 · 전체 성단 · 인물 관계도 · 제1화
   * ══════════════════════════════════════════════════════════════════ */
  var drawerEl = $('#drawer');

  function openDrawer(kicker, titleHtml, bodyHtml, accent) {
    $('#drawerKicker').textContent = kicker;
    $('#drawerTitle').innerHTML = titleHtml;
    $('#drawerBody').innerHTML = bodyHtml;
    drawerEl.style.setProperty('--accent', accent || '#e8c47a');
    $('#drawerBody').style.setProperty('--accent', accent || '#e8c47a');
    state.drawerOpen = true;
    drawerEl.classList.add('open');
    drawerEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('drawer-open');
    $('#drawerBody').scrollTop = 0;
    /* 레이아웃이 반영된 뒤 시프트 목표 계산 */
    requestAnimationFrame(function () { computeShiftGoal(); });
  }
  function closeDrawer() {
    state.drawerOpen = false;
    drawerEl.classList.remove('open');
    drawerEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('drawer-open');
    computeShiftGoal();
  }
  $('#drawerClose').addEventListener('click', closeDrawer);

  function slotBlock(slot) {
    if (!slot) return '';
    var meta = slot.meta || W.museSlotMeta;
    return '' +
      '<div class="slot">' +
        '<div class="slot-line">' + esc(meta.label) + '</div>' +
        '<div class="slot-grid">' +
          '<span>temperament <b>' + esc(slot.temperament) + '</b></span>' +
          '<span>loyalty <b>' + Number(slot.loyalty).toFixed(2) + '</b></span>' +
          '<span>curiosity <b>' + Number(slot.curiosity).toFixed(2) + '</b></span>' +
          '<span>resonanceBias <b>' + esc(slot.resonanceBias) + '</b></span>' +
        '</div>' +
        '<div class="slot-note">id <b>' + esc(slot.id) + '</b> · status <b>' + esc(slot.status) + '</b> · 장착 전 독립 슬롯 · ' +
          esc((meta.referenceModules || []).join(' · ')) + '</div>' +
      '</div>';
  }

  /* ── 정본 아트(#1039 PASS) 공용 렌더 — 기체 파츠 · 인물 3뷰 ── */
  function charArtLightboxItems(ch) {
    var ca = ch && ch.canonArt;
    if (ca) {
      var arr = (ca.parts || []).map(function (p) { return { src: p.src, cap: p.caption }; });
      if (ca.sheet) arr.push({ src: ca.sheet.src, cap: ca.sheet.caption });
      return arr;
    }
    if (ch && ch.art) return [{ src: ch.art, cap: ch.nameKo + ' — MUSE arka-roster-v2 기준 화보 (정본 3뷰 수령 대기)' }];
    return [];
  }

  function charArtHtml(ch, opts) {
    opts = opts || {};
    var ca = ch.canonArt;
    var compact = opts.compact ? ' compact' : '';
    if (ca) {
      var parts = ca.parts || [];
      var first = parts[0] || ca.sheet;
      var btns = parts.map(function (p) {
        return '<button type="button" class="part-btn sm' + (p === first ? ' active' : '') + '" data-cart="' + esc(ch.id + ':' + p.key) + '">' + esc(p.no + ' ' + p.label) + '</button>';
      }).join('');
      if (ca.sheet) btns += '<button type="button" class="part-btn sm sheet" data-cart="' + esc(ch.id + ':sheet') + '">▦ ' + esc(ca.sheet.label) + '</button>';
      return '' +
        '<div class="de-panel char-art' + compact + '" data-art-for="' + esc(ch.id) + '" style="--accent:' + esc(opts.accent || '#e8c47a') + '">' +
          '<div class="char-art-head"><span class="ca-kicker">CANON 3-VIEW · ' + esc(String(ch.nameEn).toUpperCase()) + '</span>' +
            '<span class="m-badge canon">' + esc(opts.compact ? '#1039 PASS' : (ca.ref || '정본 3뷰 PASS')) + '</span></div>' +
          '<button type="button" class="char-art-stage" data-char-art-lb="' + esc(ch.id) + '" aria-label="' + esc(first.caption) + ' 크게 보기">' +
            '<img class="char-art-img" loading="lazy" src="' + esc(first.src) + '" alt="' + esc(first.caption) + '">' +
            '<span class="plate-zoom">⤢ 크게 보기</span>' +
          '</button>' +
          '<div class="part-tabs sm">' + btns + '</div>' +
          '<p class="art-note muted ca-note">정본 3뷰 ' + esc(ch.nameKo) + ' — #1039 정본 원화 PASS · 정면/측면/후면 수채 아트북 통일</p>' +
        '</div>';
    }
    if (ch.canonStatus === 'canon') {
      return '' +
        '<div class="de-panel char-art waiting' + compact + '" data-art-wait="' + esc(ch.id) + '">' +
          '<div class="char-art-head"><span class="ca-kicker">MUSE arka-roster-v2 기준 화보</span>' +
            '<span class="m-badge wait">정본 3뷰 수령 대기</span></div>' +
          '<button type="button" class="char-art-stage" data-char-art-lb="' + esc(ch.id) + '" aria-label="' + esc(ch.nameKo) + ' 기준 화보 크게 보기">' +
            '<img class="char-art-img" loading="lazy" src="' + esc(ch.art || '') + '" alt="' + esc(ch.nameKo + ' — MUSE arka-roster-v2 기준 화보') + '">' +
          '</button>' +
          '<p class="art-note muted ca-note">정본 3뷰 세트는 #1039 수령 대기 중입니다. 수령 전까지 기존 MUSE v2 화보를 그대로 유지합니다.</p>' +
        '</div>';
    }
    return '' +
      '<div class="de-panel char-art waiting' + compact + '">' +
        '<div class="char-art-head"><span class="ca-kicker">DRAFT 직위 · 이름 미확정</span><span class="m-badge wait">정본 3뷰 수령 대기</span></div>' +
      '</div>';
  }

  function charCard(ch) {
    var kv = '';
    kv += '<dt>소속</dt><dd>' + esc(ch.affiliation) + '</dd>';
    if (ch.age && ch.age !== '미확정') kv += '<dt>나이</dt><dd>' + esc(ch.age) + '</dd>';
    if (ch.effectiveEra) kv += '<dt>시점</dt><dd>' + esc(ch.effectiveEra) + '</dd>';
    if (ch.partner && ch.partner !== '—') kv += '<dt>파트너</dt><dd>' + esc(ch.partner) + '</dd>';
    if (ch.machine && ch.machine !== '—') kv += '<dt>기체</dt><dd>' + esc(ch.machine) + '</dd>';
    if (ch.provisional) kv += '<dt>비고</dt><dd>이름 미확정 · 미확정 초안 (2화에서 확정 예정)</dd>';
    if (ch.sourceRef) kv += '<dt>출처</dt><dd>' + esc(ch.sourceRef) + '</dd>';
    var badge = ch.canonStatus === 'draft'
      ? '<span class="m-badge draft">가칭 · 미확정 초안</span>'
      : '<span class="m-badge canon">정본 확정</span>';
    function para(label, body) {
      return body ? '<div class="bio-block"><span class="bio-label">' + esc(label) + '</span><p class="bio-text">' + esc(body) + '</p></div>' : '';
    }
    var relChips = (ch.relations || []).map(function (r) {
      var target = r.withId;
      if (CHAR_MAP[target]) {
        return '<button type="button" class="chip link" data-open-char="' + esc(target) + '">' + esc(r.label) + ' → ' + esc(CHAR_MAP[target].nameKo) + '</button>';
      }
      if (MACHINE_MAP[target]) {
        return '<button type="button" class="chip link" data-machine="' + esc(target) + '">' + esc(r.label) + ' → ' + esc(MACHINE_MAP[target].nameKo) + '</button>';
      }
      if (SYSTEM_MAP[target]) {
        return '<button type="button" class="chip link" data-goto="' + esc(target) + '">' + esc(r.label) + ' → ' + esc(SYSTEM_MAP[target].nameKo) + '</button>';
      }
      return '<span class="chip">' + esc(r.label) + '</span>';
    }).join('');
    var machineBtn = '';
    if (ch.machineId && MACHINE_MAP[ch.machineId]) {
      var mm = MACHINE_MAP[ch.machineId];
      machineBtn = '<button type="button" class="m-link-btn" data-machine="' + esc(mm.id) + '">기체 도감에서 ' + esc(mm.nameKo) + ' 보기 →</button>';
    }
    var artHtml = charArtHtml(ch, { accent: ch.systemId && SYSTEM_MAP[ch.systemId] ? SYSTEM_MAP[ch.systemId].palette.primary : '#e8c47a' });
    return '' +
      '<div class="card char-card">' +
        '<h4>' + esc(ch.nameKo) + ' <small>' + esc(ch.nameEn) + '</small><span class="role">' + esc(ch.title) + '</span></h4>' +
        '<div class="m-badges" style="margin-top:6px">' + badge + (ch.canonArt ? '<span class="m-badge canon">정본 3뷰 PASS</span>' : '<span class="m-badge wait">정본 3뷰 수령 대기</span>') + '</div>' +
        artHtml +
        '<div class="chips" style="margin-top:8px">' + ch.traits.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('') + '</div>' +
        '<p class="lead" style="margin-top:9px">' + esc(ch.detail) + '</p>' +
        para('성격 기질', ch.temperament) +
        para('말투 · 신념', ch.creed) +
        para('과거의 흔적', ch.past) +
        para('공명 기체와의 인연', ch.machineBond) +
        '<dl class="kv" style="margin-top:9px">' + kv + '</dl>' +
        (relChips ? '<div class="bio-block"><span class="bio-label">핵심 관계</span><div class="chips" style="margin-top:5px">' + relChips + '</div></div>' : '') +
        machineBtn +
        slotBlock(ch.slot) +
        (ch.slotNote ? '<div class="bio-block"><span class="bio-label">성격 AI 슬롯 해설</span><p class="bio-text">' + esc(ch.slotNote) + '</p></div>' : '') +
      '</div>';
  }

  function galleryHtml(items, offset) {
    return '<div class="gallery">' + items.map(function (g, i) {
      var cls = (g.paper || (g.src && g.src.indexOf('art/canon/') !== -1)) ? ' class="paper"' : '';
      return '<button type="button"' + cls + ' data-lb="' + (offset + i) + '" aria-label="' + esc(g.cap) + ' 크게 보기"><img loading="lazy" src="' + esc(g.src) + '" alt="' + esc(g.cap) + '"></button>';
    }).join('') + '</div>';
  }

  function machineCard(m) {
    var sw = (m.palette || []).map(function (p) {
      return '<span class="sw" style="background:' + esc(p.hex) + '" title="' + esc(p.name + ' ' + p.hex) + '"></span>';
    }).join('');
    var badge = machineBadge(m);
    return '' +
      '<div class="card m-card-inline">' +
        '<h4>' + esc(m.nameKo) + ' <small>' + esc(m.nameEn) + '</small>' + badge + '</h4>' +
        '<div class="swatches" style="margin-top:6px">' + sw + '</div>' +
        '<dl class="kv">' +
          '<dt>소속</dt><dd>' + esc(m.faction) + '</dd>' +
          '<dt>분류</dt><dd>' + esc(m.klass) + '</dd>' +
          '<dt>공명</dt><dd>' + esc(m.contract) + '</dd>' +
          (m.height && m.height !== '—' ? '<dt>전고</dt><dd>' + esc(m.height) + '</dd>' : '') +
          '<dt>외형</dt><dd>' + esc(m.look) + '</dd>' +
        '</dl>' +
        '<p>' + esc(m.note) + '</p>' +
        '<button type="button" class="m-link-btn" data-machine="' + esc(m.id) + '">기체 도감 상세 보기 →</button>' +
      '</div>';
  }

  function renderSystem(sys, opts) {
    opts = opts || {};
    var charId = state.drawer.charId && CHAR_MAP[state.drawer.charId] && CHAR_MAP[state.drawer.charId].systemId === sys.id
      ? state.drawer.charId : sys.residents[0];
    state.drawer.charId = charId;
    var ch = CHAR_MAP[charId];
    if (opts.keepScroll !== true) { /* openDrawer resets scroll */ }

    var tabs = sys.residents.map(function (id) {
      var c = CHAR_MAP[id];
      return '<button type="button" class="tab' + (id === charId ? ' active' : '') + '" data-char="' + esc(id) + '">' + esc(c.nameKo) + '</button>';
    }).join('');

    var bodies = sys.bodies.map(function (b) {
      return '<div class="planet-row"><span class="pd"></span><span>' + esc(b) + '</span></div>';
    }).join('');

    var staffList = STAFF.bySystem(sys.id);
    var staffSec = '<div class="sec"><div class="sec-label">부하 · 실무진 슬롯 — ' + esc(sys.nameKo) + ' (' + staffList.length + '직위 · draft)</div>' +
      '<ul class="staff-list compact">' + staffList.map(function (p) { return staffRowHtml(p, true); }).join('') + '</ul>' +
      '<p class="art-note" style="margin-top:6px">고유 이름 미확정 직위는 <b>draft · 이름 미확정</b>으로 표기합니다. 교역·정비 로그의 담당 슬롯으로 연결됩니다.</p></div>';

    var machines = sys.machines.map(function (id) {
      var m = MACHINE_MAP[id];
      if (!m) return '';
      var mGal = m.parts && m.sheet
        ? [{ src: m.parts[0].src, cap: m.parts[0].caption, paper: true }, { src: m.sheet.src, cap: m.sheet.caption, paper: true }]
        : m.plates.slice(0, 2);
      return '<div class="sec"><div class="sec-label">연계 기체</div>' + machineCard(m) + '</div>' +
        '<div class="sec"><div class="sec-label">정본 기체 원화 (#1039 PASS)</div>' + galleryHtml(mGal, 100 + sys.gallery.length) + '</div>';
    }).join('');

    var hangarCta = sys.id === 'aurelion'
      ? '<button type="button" class="hg-enter-inline" data-enter-hangar="aurelion" aria-label="아우렐리온 격납고 1호기 진입">' +
          '<span>◈ 행성 진입 — 격납고 1호기 〈황금의 그림자〉</span>' +
          '<i>대기권 글로우 통과 → 지하 원형 왕실 사일로 · 파츠 조립 도크</i>' +
        '</button>'
      : (sys.id === 'selene'
        ? '<button type="button" class="hg-enter-inline hg-enter-selene" data-enter-hangar="selene" aria-label="셀레네 격납고 2호기 진입">' +
            '<span>◈ 행성 진입 — 격납고 2호기 〈백은의 새벽〉</span>' +
            '<i>대기권 글로우 통과 → 빙하 대리석 수면 도크 · 파츠 조립 도크</i>' +
          '</button>'
        : '');

    var galleryOffset = 0;
    var body = '' +
      '<button type="button" class="hero" data-lb="0" aria-label="' + esc(sys.keyArtCaption) + ' 크게 보기">' +
        '<img src="' + esc(sys.keyArt) + '" alt="' + esc(sys.keyArtCaption) + '">' +
        '<span class="cap">' + esc(sys.keyArtCaption) + '</span>' +
      '</button>' +
      '<div class="chips" style="margin-top:10px">' +
        '<span class="chip accent">' + esc(sys.light) + '</span>' +
        '<span class="chip">' + esc(sys.tone) + '</span>' +
        '<span class="chip">' + esc(sys.founded) + '</span>' +
      '</div>' +
      hangarCta +
      '<p class="lead" style="margin-top:12px">' + esc(sys.lore) + '</p>' +

      '<div class="sec"><div class="sec-label">거주 인물</div>' +
        '<div class="tabs">' + tabs + '</div>' + charCard(ch) +
        '<div class="slot-note" style="margin-top:8px;font-size:10px;color:var(--ink3);line-height:1.5">' +
          '* 이 세계의 인물에는 MUSE의 캐릭터 이식형 경량 AI(PR #926 · #932 구조)를 꽂는 독립 어댑터 슬롯이 자리합니다. ' +
          '세계 밖 제작자(초코·뮤즈·아스트라·닷)는 주민이 아니라 창작자입니다.</div>' +
      '</div>' +

      staffSec +
      '<div class="sec"><div class="sec-label">대표 천체</div><div class="planet-list">' + bodies + '</div></div>' +
      '<div class="sec"><div class="sec-label">세력 · 진영</div>' +
        '<dl class="kv">' +
          '<dt>세력</dt><dd>' + esc(sys.faction.name) + '</dd>' +
          '<dt>기반</dt><dd>' + esc(sys.faction.side) + '</dd>' +
          '<dt>관계</dt><dd>' + esc(sys.faction.stance) + '</dd>' +
        '</dl></div>' +
      machines +
      '<div class="sec"><div class="sec-label">원화 갤러리</div>' + galleryHtml(sys.gallery.slice(1), 1) + '</div>';

    /* 라이트박스 목록: 시스템 갤러리 + 연계 기체 갤러리 */
    var lbItems = sys.gallery.slice();
    sys.machines.forEach(function (id) {
      var m = MACHINE_MAP[id];
      if (m) m.plates.forEach(function (g) { lbItems.push({ src: g.src, cap: g.caption || g.label }); });
    });

    openDrawer(
      sys.glyph + ' ' + sys.nameEn.toUpperCase() + ' SYSTEM',
      esc(sys.nameKo) + ' <small>' + esc(sys.realm) + ' · ' + esc(sys.realmEn) + '</small>',
      body, sys.palette.primary
    );
    state.drawer.type = 'system'; state.drawer.sysId = sys.id;
    state.drawer.sys = sys;
    state.drawer.lightboxItems = lbItems;
  }

  /* ── 기체 도감 (5기체 · 통일 화보/설정화/스케일/단면 + 제원 표) ── */
  var MACHINE_FILTERS = [
    { id: 'all', label: '전체', accent: '#e8c47a' },
    { id: 'aurelion', label: '아우렐리온', accent: '#e8c47a' },
    { id: 'selene', label: '셀레네', accent: '#b8e4f5' },
    { id: 'carcados', label: '카르카도스', accent: '#5ea8b4' },
    { id: 'idra', label: '이드라', accent: '#9b7cc4' }
  ];

  function machineBadge(m) {
    return m.canonStatus === 'draft'
      ? '<span class="m-badge draft">' + esc(m.badge || '정본 원화 PASS · 설정 미확정') + '</span>'
      : '<span class="m-badge canon">' + esc(m.badge || '정본 확정') + '</span>';
  }
  function swatchRow(palette, withNames) {
    return (palette || []).map(function (p) {
      return '<span class="sw-chip" title="' + esc(p.name + ' ' + p.hex) + '"><i class="sw" style="background:' + esc(p.hex) + '"></i>' +
        (withNames ? '<em>' + esc(p.name) + '</em><code>' + esc(p.hex) + '</code>' : '') + '</span>';
    }).join('');
  }

  function renderMachines(keepScroll) {
    var f = state.drawer.machineFilter || 'all';
    var list = (W.machines || []).filter(function (m) { return f === 'all' || m.systemId === f; });
    var chips = MACHINE_FILTERS.map(function (x) {
      return '<button type="button" class="mfilter' + (x.id === f ? ' active' : '') + '" data-filter="' + x.id + '" style="--accent:' + x.accent + '">' + esc(x.label) + '</button>';
    }).join('');
    var lineup = (W.machines || []).map(function (m) {
      var sys = SYSTEM_MAP[m.systemId];
      var front = (m.parts && m.parts[0]) || m.plates[0];
      return '<button type="button" class="cl-item" data-machine="' + esc(m.id) + '" style="--accent:' + esc(sys.palette.primary) + '" aria-label="' + esc(m.unitLabel + ' ' + m.nameKo + ' 상세 보기') + '">' +
        '<span class="cl-img"><img loading="lazy" src="' + esc(front.src) + '" alt="' + esc(m.unitLabel + ' ' + m.nameKo + ' 정본 3뷰 정면') + '"></span>' +
        '<span class="cl-no">' + esc(m.unitLabel) + '</span>' +
        '<b class="cl-name">' + esc(m.nameKo) + '</b>' +
        '<span class="cl-ref">' + esc(m.artRef || '#1039 정본 PASS') + '</span>' +
      '</button>';
    }).join('');
    var cards = list.map(function (m) {
      var sys = SYSTEM_MAP[m.systemId];
      var front = (m.parts && m.parts[0]) || m.plates[0];
      return '<button type="button" class="m-card" data-machine="' + esc(m.id) + '" style="--accent:' + esc(sys.palette.primary) + '">' +
        '<span class="m-thumb"><img loading="lazy" src="' + esc(front.src) + '" alt="' + esc(m.unitLabel + ' ' + m.nameKo + ' 정본 3뷰 정면') + '">' +
          '<span class="m-sys">' + esc(sys.glyph + ' ' + sys.nameKo) + '</span>' + machineBadge(m) + '</span>' +
        '<span class="m-meta">' +
          '<span class="m-artref">' + esc(m.unitLabel + ' · ' + (m.artRef || '#1039 정본 PASS')) + '</span>' +
          '<b class="m-name">' + esc(m.nameKo) + '</b><span class="m-en">' + esc(m.nameEn) + '</span>' +
          '<span class="swatches">' + swatchRow(m.palette, false) + '</span>' +
          '<span class="m-spec">전고 ' + esc(m.height) + '</span>' +
          '<span class="m-spec">' + esc(m.contract) + '</span>' +
        '</span>' +
      '</button>';
    }).join('');
    var body = '' +
      '<div class="sec"><div class="sec-label">정본 5기체 라인업 — #1039 정본 원화 PASS</div>' +
        '<div class="canon-lineup">' + lineup + '</div>' +
        '<p class="art-note" style="margin-top:8px">《아르카 성단》 정본 기체 5기 — <b>1~5호기 전원 #1039 정본 원화 PASS</b>. 카드를 누르면 기체별 <b>정본 파츠 뷰(01 정면 · 02 측면 · 03 후면 · 04 무기 · 05 광배 · 06 망토/베일)</b>와 분리 시트, 기사로봇 디테일 제원, 2인승 탑승 구조를 봅니다.</p>' +
      '</div>' +
      '<div class="mfilters">' + chips + '</div>' +
      '<div class="m-grid">' + cards + '</div>' +
      '<p class="art-note muted" style="margin-top:10px">1·2호기는 정본 설정 확정, 3~5호기는 정본 원화(.webp) PASS 후 전담 조종사·최종 출력 등 서사 설정 문서 갱신 대기 상태입니다. 확정되지 않은 수치는 지어내지 않고 <b>미확정</b>으로 표기합니다.</p>';
    openDrawer('MACHINE CODEX · 5 UNITS', '기체 도감 <small>#1039 정본 원화 5기체 · 파츠별 6뷰 · 분리 시트 · 2인승 탑승 구조</small>', body, '#e8c47a');
    state.drawer.type = 'machines';
    state.drawer.machineId = null;
    state.drawer.lightboxItems = [];
    (W.machines || []).forEach(function (m) {
      (m.parts || []).forEach(function (p) { state.drawer.lightboxItems.push({ src: p.src, cap: p.caption }); });
      if (m.sheet) state.drawer.lightboxItems.push({ src: m.sheet.src, cap: m.sheet.caption });
    });
    if (keepScroll) { $('#drawerBody').scrollTop = 0; }
  }

  function renderMachineDetail(id) {
    var m = MACHINE_MAP[id];
    if (!m) { renderMachines(); return; }
    var sys = SYSTEM_MAP[m.systemId];
    var parts = (m.parts || []);
    var views = parts.map(function (p) { return { key: p.key, no: p.no, label: p.label, kind: p.kind, src: p.src, caption: p.caption }; });
    if (m.sheet) views.push({ key: 'sheet', no: m.sheet.no, label: m.sheet.label, kind: '시트', src: m.sheet.src, caption: m.sheet.caption });
    var activeKey = state.drawer.partId || 'front';
    var activeIdx = 0;
    for (var vi = 0; vi < views.length; vi++) { if (views[vi].key === activeKey) { activeIdx = vi; break; } }
    var active = views[activeIdx];
    var tabs = views.map(function (v) {
      var on = v.key === active.key;
      var isSheet = v.key === 'sheet';
      return '<button type="button" class="part-btn' + (isSheet ? ' sheet' : '') + (on ? ' active' : '') + '" data-part="' + esc(v.key) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        (isSheet ? '▦ ' : esc(v.no) + ' ') + esc(v.label) + '</button>';
    }).join('');
    var lbItems = views.map(function (v) { return { src: v.src, cap: v.caption }; });
    var plates = m.plates || [];
    var scalePlate = plates[2] || null;
    var cutPlate = plates[3] || null;
    var cutIdx = -1;
    if (scalePlate) lbItems.push({ src: scalePlate.src, cap: scalePlate.caption });
    if (cutPlate) { cutIdx = lbItems.length; lbItems.push({ src: cutPlate.src, cap: cutPlate.caption }); }

    var viewer = '<div class="de-panel canon-viewer" style="--accent:' + esc(sys.palette.primary) + '">' +
      '<div class="cv-head"><span class="cv-kicker">CANON PARTS · ' + esc(m.unitLabel) + ' ' + esc(m.nameEn.toUpperCase()) + '</span>' +
        '<span class="m-badge canon">' + esc(m.artRef || '#1039 정본 PASS') + '</span></div>' +
      '<div class="part-tabs">' + tabs + '</div>' +
      '<button type="button" class="canon-hero' + (active.key === 'sheet' ? ' wide' : '') + '" data-lb="' + activeIdx + '" aria-label="' + esc(active.caption) + ' 크게 보기">' +
        '<img src="' + esc(active.src) + '" alt="' + esc(active.caption) + '">' +
        '<span class="plate-zoom">⤢ 크게 보기</span>' +
      '</button>' +
      '<p class="cv-caption"><b>' + esc(active.no + ' ' + active.label) + '</b> ' + esc(active.caption) + '</p>' +
    '</div>';

    var row = function (k, v) { return '<tr><th>' + esc(k) + '</th><td>' + v + '</td></tr>'; };
    var b = m.boarding || {};
    var pilots = (m.pilotIds || []).map(function (cid) {
      var c = CHAR_MAP[cid];
      return c ? '<button type="button" class="chip link" data-open-char="' + esc(cid) + '">' + esc(c.nameKo + ' · ' + c.title) + ' →</button>' : '';
    }).join('');
    if (m.partnerId && CHAR_MAP[m.partnerId]) {
      var pc = CHAR_MAP[m.partnerId];
      pilots += '<button type="button" class="chip link" data-open-char="' + esc(pc.id) + '">' + esc(pc.nameKo + ' · ' + pc.title + ' (공명 파트너)') + ' →</button>';
    }
    if (!pilots) pilots = '<span class="chip">미확정 — 전담 조종사 · 별의 신부 조합 미지정</span>';
    var partFiles = views.map(function (v) { return '<li><b>' + esc(v.no + ' ' + v.label) + '</b> — <code>' + esc(v.src.replace('art/', '')) + '</code></li>'; }).join('');
    var staffSlotHtml = (function () {
      var list = LIVING.machineStaff(m.id);
      if (!list.length) return '';
      return '<div class="lv-staff-line" style="margin-top:8px">정비·관측 슬롯 (draft) ' + list.map(function (p) {
        return '<button type="button" class="staff-link sm" data-staff="' + esc(p.id) + '">' + esc(p.title) + ' <i>draft · 이름 미확정</i></button>';
      }).join('') + '</div>';
    })();
    var spec =
      '<table class="spec-table">' +
        row('구분', machineBadge(m) + ' <span class="muted">· ' + esc(m.effectiveEra) + '</span>') +
        row('정본 원화', '<b>' + esc(m.artRef || '#1039 정본 PASS') + '</b> <span class="muted">· 파츠 ' + parts.length + '종 + 분리 시트</span>') +
        row('소속 항성계 / 진영', '<button type="button" class="link-inline" data-goto="' + esc(m.systemId) + '">' + esc(sys.glyph + ' ' + sys.nameKo + ' · ' + sys.realm) + ' →</button><br>' + esc(m.faction)) +
        row('분류', esc(m.klass)) +
        row('전고', esc(m.height)) +
        row('공명 출력', esc(m.output)) +
        row('공명 조합', esc(m.contract)) +
        row('주무장', esc(m.armament)) +
        row('장갑 / 베일 재질', esc(m.material)) +
        row('운용 환경', esc(m.environment)) +
        row('디자인 모티프', esc(m.motif)) +
        row('탑승 정원', esc(b.crew) + ' <span class="muted">· 상세는 아래 ‘2인승 탑승 구조 요약’</span>') +
        row('컬러 팔레트', '<span class="swatches large">' + swatchRow(m.palette, true) + '</span>') +
        row('연계 원화 파일', '<ul class="plate-files">' + partFiles + '</ul>') +
        row('출처', esc(m.sourceRef)) +
      '</table>';

    var st = m.structure || {};
    var stLabels = [['shell', '외장'], ['joint', '관절'], ['frame', '내부 프레임'], ['cockpit', '콕핏'], ['temper', '감정 온도 · 명명 상태']];
    var stRows = stLabels.filter(function (x) { return st[x[0]]; }).map(function (x) {
      return '<div class="st-row"><span class="st-k">' + esc(x[1]) + '</span><p class="st-v">' + esc(st[x[0]]) + '</p></div>';
    }).join('');
    var structSec = '<div class="sec"><div class="sec-label">기사로봇 디테일 구조 메모 — 정본 문서 기준</div>' +
      '<div class="de-panel struct-panel">' + stRows + '</div></div>';

    var boardSec = '<div class="sec"><div class="sec-label">2인승 탑승 구조 요약 — 조종석 · 공명 시트</div>' +
      '<div class="de-panel board-panel">' +
        (cutPlate ? '<button type="button" class="board-fig" data-lb="' + cutIdx + '" aria-label="' + esc(cutPlate.caption) + ' 크게 보기">' +
          '<img loading="lazy" src="' + esc(cutPlate.src) + '" alt="' + esc(cutPlate.caption) + '">' +
          '<span class="board-cap">⤢ 조종석 · 탑승 구조 단면도 — 흉부 파일럿 콕핏 + 목 뒤 공명 시트</span></button>' : '') +
        '<div class="board-grid">' +
          '<div class="bg-row"><span>승무 정원</span><b>' + esc(b.crew) + '</b></div>' +
          '<div class="bg-row"><span>파일럿 콕핏</span><b>' + esc(b.pilotSeat) + '</b></div>' +
          '<div class="bg-row"><span>공명 파트너석</span><b>' + esc(b.partnerSeat) + '</b></div>' +
          '<div class="bg-row"><span>탑승 해치</span><b>' + esc(b.hatch) + '</b></div>' +
          '<div class="bg-row"><span>서스펜션 · 캐노피</span><b>' + esc(b.suspension) + '</b></div>' +
          '<div class="bg-row"><span>전고 대비 스케일</span><b>' + esc(b.scale) + '</b></div>' +
        '</div>' +
        '<p class="art-note" style="margin-top:8px">기체는 겉멋 조각상이 아니라 <b>1.78m 조종사 + 1.65m 공명 파트너(별의 신부)</b>가 실제로 탑승 · 착좌 · 연결해 조종하는 현실 공학 구조를 갖습니다. 탑승 해치 → 보딩 브리지 → 흉부 파일럿 콕핏 · 목 뒤 공명 시트 순으로 이어집니다.</p>' +
      '</div></div>';

    var body = '' +
      '<div class="m-detail-nav"><button type="button" class="m-back" data-machine-back="1">← 기체 도감</button>' +
        '<div class="mfilters mini">' +
          (W.machines || []).map(function (x) { return '<button type="button" class="mfilter' + (x.id === m.id ? ' active' : '') + '" data-machine="' + esc(x.id) + '">' + esc(x.unitLabel + ' ' + x.nameKo.replace(/〈|〉/g, '')) + '</button>'; }).join('') +
        '</div></div>' +
      viewer +
      '<p class="lead" style="margin-top:10px">' + esc(m.note) + '</p>' +
      '<div class="sec"><div class="sec-label">기사로봇 디테일 제원 — 통일 제원 표</div>' + spec + '</div>' +
      structSec +
      boardSec +
      '<div class="sec"><div class="sec-label">실시간 물리 미리보기 — 실크 베일 · 콕핏 서스펜션</div>' +
        '<div class="phys-card">' +
          '<canvas class="phys-canvas" id="physPreview" aria-label="실시간 Verlet 실크 베일과 임계 감쇠 서스펜션 미리보기"></canvas>' +
          '<div class="phys-row">' +
            '<button type="button" class="qnav" data-awaken="' + esc(m.id) + '">④ 각성 · 기동 의식 열기 →</button>' +
            '<span class="phys-note">탭 = 착지 충격 · 드래그 = 돌풍</span>' +
          '</div>' +
        '</div></div>' +
      '<div class="sec"><div class="sec-label">관련 인물 · 진영</div>' +
        '<div class="chips">' + pilots +
          '<button type="button" class="chip link" data-goto="' + esc(m.systemId) + '">' + esc(sys.glyph + ' ' + sys.nameKo + ' 항성계 보기 →') + '</button>' +
          '<button type="button" class="chip link" data-goto="relations">인물·관계도 →</button>' +
          '<button type="button" class="chip link" data-goto="living">살아 있는 성단 — 생애 기록 →</button>' +
        '</div>' +
        staffSlotHtml +
      '</div>';

    openDrawer(
      sys.glyph + ' ' + sys.nameEn.toUpperCase() + ' SYSTEM · ' + (m.canonStatus === 'draft' ? 'CANON ART PASS' : 'CANON'),
      esc(m.nameKo) + ' <small>' + esc(m.unitLabel + ' · ' + m.nameEn) + '</small>',
      body, sys.palette.primary
    );
    state.drawer.type = 'machines';
    state.drawer.machineId = m.id;
    state.drawer.lightboxItems = lbItems;
    var pv = $('#physPreview');
    if (pv && CLOTH) {
      try { CLOTH.mount(pv, { mode: 'preview', palette: paletteForCloth(m, sys), label: m.id }); } catch (err) { /* 2D context 불가 환경 — 미리보기만 생략 */ }
    }
  }

  function openMachine(id) {
    var m = MACHINE_MAP[id];
    if (!m) return;
    state.drawer.machinePlate = 0;
    state.drawer.partId = 'front';
    state.drawer.machineId = id;
    state.mode = 'machines';
    setActivePill('machines');
    updateSceneMood();
    if (state.observe.active) applyObserveGoal(false); else flyToMode(0.7);
    renderMachineDetail(id);
    if (state.observe.active) applyObserveGoal(false);
  }

  function renderOverview() {
    var wv = W.worldview || {};
    var idn = wv.identity || {};
    var grid = W.systems.map(function (s) {
      return '<button type="button" class="sys-btn" data-goto="' + esc(s.id) + '" style="--accent:' + esc(s.palette.primary) + '">' +
        '<span class="g">' + esc(s.glyph) + ' ' + esc(s.nameEn.toUpperCase()) + '</span>' +
        '<b>' + esc(s.nameKo) + '</b><span>' + esc(s.realm) + '</span><span class="t">' + esc(s.tone) + '</span></button>';
    }).join('');
    var vLaws = (wv.laws || []).map(function (l) {
      return '<div class="law"><span class="n">' + esc(l.n) + '</span><div><b>' + esc(l.name) + '</b>' + esc(l.body) + '</div></div>';
    }).join('');
    var axis = (wv.conflictAxis || []).map(function (a) {
      return '<div class="axis-row"><div class="ax-head"><b>' + esc(a.a) + '</b><i>↔</i><b>' + esc(a.b) + '</b><span class="ax-tag">' + esc(a.label) + '</span></div><p>' + esc(a.body) + '</p></div>';
    }).join('');
    var eras = (wv.eraSummary || []).map(function (e) {
      return '<div class="era-row"><span class="era-k">' + esc(e.era) + '</span><span class="era-v">' + esc(e.text) + '</span></div>';
    }).join('');
    var stages = W.stages.map(function (st) {
      return '<div class="stage-card"><div class="sh"><span class="tier">' + esc(st.tier) + '</span><span class="ttl">' + esc(st.title) + '</span>' +
        (st.ref ? '<span class="ref">' + esc(st.ref) + '</span>' : '') +
        '<span class="st">' + esc(st.state) + '</span></div>' +
        '<div class="items">' + st.items.map(function (it) { return '<span>' + esc(it) + '</span>'; }).join('') + '</div></div>';
    }).join('');
    var laws = W.laws.map(function (l) {
      return '<div class="law"><span class="n">' + esc(l.n) + '</span><div><b>' + esc(l.name) + '</b>' + esc(l.body) + '</div></div>';
    }).join('');
    var pal = W.artStandard.palette.map(function (p) {
      return '<div class="planet-row"><span class="pd" style="background:' + 'var(--gold)' + '"></span><span><b style="color:var(--ink);font-weight:600">' + esc(p.name) + '</b> — ' + esc(p.colors.join(' · ')) + '</span></div>';
    }).join('');
    var body = '' +
      '<button type="button" class="hero muse-hero" data-lb="0" aria-label="기체 5기 대표 파노라마 크게 보기">' +
        '<img src="art/muse-v2/machines-5-v2.webp" alt="아르카 성단 기체 5기 대표 파노라마 — MUSE arka-roster-v2 기준 화보"><span class="cap">기체 5기 대표 파노라마 — MUSE arka-roster-v2 기준 화보 · 정본 원화(#1039 PASS) 교체 완료 · 기록 보존</span></button>' +
      '<p class="lead" style="margin-top:12px">“' + esc(W.meta.tagline) + '”<br><span class="muted">' + esc(W.meta.sovereign) + ' · ' + esc(W.meta.founded) + '</span></p>' +
      '<div class="quick-nav">' +
        '<button type="button" class="qnav" data-goto="living">살아 있는 성단 →</button>' +
        '<button type="button" class="qnav" data-goto="machines">기체 도감 →</button>' +
        '<button type="button" class="qnav" data-goto="relations">인물·관계도 →</button>' +
        '<button type="button" class="qnav" data-goto="episode">제1화 →</button>' +
      '</div>' +

      '<div class="sec"><div class="sec-label">세계 정체성 — 우주 테라리움</div>' +
        '<div class="museum-lead"><span class="ml-kicker">' + esc(idn.name || 'Cosmic Terrarium') + '</span>' +
        '<p class="ml-lead">' + esc(idn.lead || '') + '</p>' +
        '<p class="art-note" style="margin-top:8px">' + esc(idn.body || '') + '</p></div>' +
      '</div>' +

      '<div class="sec"><div class="sec-label">세계의 3대 법칙</div><div class="laws">' + vLaws + '</div></div>' +

      '<div class="sec"><div class="sec-label">4대 항성계 구도와 갈등 축</div>' +
        '<div class="sys-grid">' + grid + '</div>' +
        (wv.gate ? '<div class="gate-card"><b>' + esc(wv.gate.name) + '</b><p>' + esc(wv.gate.body) + '</p></div>' : '') +
        '<div class="axis-list">' + axis + '</div>' +
      '</div>' +

      '<div class="sec"><div class="sec-label">성단 연표 요약</div><div class="era-list">' + eras + '</div>' +
        '<p class="art-note muted" style="margin-top:7px">서사 시계(제국력 · 신력)와 현실 연대(2027-01-01 창건)는 분리해 기록합니다.</p></div>' +

      '<div class="sec"><div class="sec-label">성단 완성 단계 (1·2·3차)</div><div class="stages">' + stages + '</div></div>' +
      '<div class="sec"><div class="sec-label">성격 AI 슬롯 (MUSE 모듈)</div>' +
        '<p class="art-note">세계의 인물 하나하나에 MUSE의 캐릭터 이식형 경량 AI를 꽂을 수 있는 독립 어댑터 슬롯이 준비되어 있습니다. ' +
        '각 인물 카드의 <b>“' + esc(W.museSlotMeta.label) + '”</b> 표시를 확인하세요. (참조: ' + esc(W.museSlotMeta.referenceModules.join(' · ')) + ')</p></div>' +
      '<div class="sec"><div class="sec-label">세계 운영 4원칙</div><div class="laws">' + laws + '</div></div>' +
      '<div class="sec"><div class="sec-label">미술 기준</div>' +
        '<p class="art-note"><b>기준 컷</b> — ' + esc(W.artStandard.line) + '<br><b>금지</b> — ' + esc(W.artStandard.forbid) + '</p>' +
        '<div class="planet-list" style="margin-top:8px">' + pal + '</div></div>' +
      '<div class="sec"><div class="sec-label">성도 · 키비주얼</div>' + galleryHtml([
        { src: 'art/atlas/cluster-keyvisual.webp', cap: '아르카 성단 키비주얼' },
        { src: 'art/atlas/star-map.webp', cap: '아르카 성단 성도' },
        { src: 'art/machines/golden-shadow-couture.webp', cap: '정본 기준 컷 — 〈황금의 그림자〉' }
      ], 1) + '</div>';

    openDrawer('ARKA CLUSTER · WORLD OVERVIEW', '아르카 성단 <small>' + esc(W.meta.legend) + '</small>', body, '#e8c47a');
    state.drawer.type = 'overview';
    state.drawer.lightboxItems = [
      { src: 'art/muse-v2/machines-5-v2.webp', cap: '아르카 성단 기체 5기 대표 파노라마 — MUSE arka-roster-v2 기준 화보 (#8283715165 · 정본 원화 #1039 교체 완료)' },
      { src: 'art/atlas/cluster-keyvisual.webp', cap: '아르카 성단 키비주얼' },
      { src: 'art/atlas/star-map.webp', cap: '아르카 성단 성도' },
      { src: 'art/machines/golden-shadow-couture.webp', cap: '정본 기준 컷 — 〈황금의 그림자〉' }
    ];
  }

  /* ── 인물 관계도 SVG ── */
  var REL_POS = {
    sovereign: [180, 28], aurelion: [50, 102], selene: [142, 102], carcados: [234, 102], idra: [314, 102],
    kairos: [28, 188], serena: [88, 188], lucian: [190, 188], lumia: [250, 188],
    'golden-shadow': [58, 270], 'silver-dawn': [218, 270],
    'arcadia-royal': [44, 356], 'dawn-republic': [242, 356]
  };
  var REL_SHORT = { sovereign: '성좌주' };
  var EDGE_LABELS = {
    'serena|kairos': '자발적 서약', 'lucian|lumia': '자발적 서약', 'golden-shadow|silver-dawn': '숙명의 대칭',
    'arcadia-royal|dawn-republic': '냉전', 'arcadia-royal|kairos': '반역 · 추격'
  };

  function textWidth(s, fs) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0x1100) w += fs * 0.98; else if (s[i] === ' ') w += fs * 0.30; else w += fs * 0.60;
    }
    return w;
  }
  function edgeKey(e) {
    var pair = [e.a, e.b].sort().join('|');
    var pairRev = [e.b, e.a].sort().join('|');
    return EDGE_LABELS[pair] ? pair : (EDGE_LABELS[pairRev] ? pairRev : null);
  }

  function buildRelationsSvg() {
    var sel = state.drawer.relNode;
    var nodeMap = {};
    W.relations.nodes.forEach(function (n) { nodeMap[n.id] = n; });
    var edgesSvg = '', labelsSvg = '', nodesSvg = '';
    var incident = {};
    W.relations.edges.forEach(function (e) {
      var a = REL_POS[e.a], b = REL_POS[e.b];
      if (!a || !b) return;
      var hi = (e.a === sel || e.b === sel);
      var cls = 'edge ' + e.kind + (hi ? ' hi' : (sel ? ' dim' : ''));
      var d;
      var key = [e.a, e.b].sort().join('|');
      if (key === 'arcadia-royal|kairos') {
        d = 'M ' + a[0] + ' ' + (a[1] + 10) + ' Q ' + (a[0] + 6) + ' 300 ' + b[0] + ' ' + (b[1] - 11);
      } else if (key === 'aurelion|kairos') {
        d = 'M ' + a[0] + ' ' + (a[1] + 10) + ' L ' + b[0] + ' ' + (b[1] - 11);
      } else {
        d = 'M ' + a[0] + ' ' + a[1] + ' L ' + b[0] + ' ' + b[1];
      }
      edgesSvg += '<path class="' + cls + '" d="' + d + '"/>';
      var lbl = EDGE_LABELS[key];
      if (lbl) {
        var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        if (key === 'serena|kairos' || key === 'lucian|lumia') { my += 21; }
        if (key === 'golden-shadow|silver-dawn') { my -= 3; }
        if (key === 'arcadia-royal|dawn-republic') { my -= 5; }
        if (key === 'arcadia-royal|kairos') { mx = 64; my = 304; }
        labelsSvg += '<text class="elabel" x="' + mx.toFixed(1) + '" y="' + my.toFixed(1) + '">' + esc(lbl) + '</text>';
      }
    });
    W.relations.nodes.forEach(function (n) {
      var p = REL_POS[n.id]; if (!p) return;
      var label = REL_SHORT[n.id] || n.label;
      var w = textWidth(label, 10) + 16;
      var on = n.id === sel;
      nodesSvg += '<g class="enode ' + n.kind + (on ? ' sel' : '') + '" data-node="' + esc(n.id) + '" transform="translate(' + p[0] + ',' + p[1] + ')">' +
        '<rect x="' + (-w / 2).toFixed(1) + '" y="-10" width="' + w.toFixed(1) + '" height="20" rx="10"></rect>' +
        '<text y="0.5">' + esc(label) + '</text></g>';
    });
    return '<svg class="rel-svg" viewBox="0 0 360 386" role="img" aria-label="아르카 성단 인물 관계도">' + edgesSvg + labelsSvg + nodesSvg + '</svg>';
  }

  function renderRelations(keepScroll) {
    var sel = state.drawer.relNode;
    var node = W.relations.nodes.filter(function (n) { return n.id === sel; })[0] || W.relations.nodes[0];
    var nodeLabel = function (id) {
      var n = W.relations.nodes.filter(function (x) { return x.id === id; })[0];
      return n ? n.label : id;
    };
    var detail = '';
    var ch = node.slot ? CHAR_MAP[node.slot] : null;
    if (ch) {
      detail = '<div class="rel-detail">' + charCard(ch) + '</div>';
    } else {
      detail = '<div class="rel-detail"><div class="card"><h4>' + esc(node.label) + '</h4><p>' + esc(node.sub) + '</p></div></div>';
    }
    var rows = W.relations.edges.filter(function (e) { return e.a === sel || e.b === sel; }).map(function (e) {
      var other = e.a === sel ? e.b : e.a;
      return '<div class="rel-row"><span class="kind">' + esc(e.kind.toUpperCase()) + '</span>' +
        '<b>' + esc(nodeLabel(sel)) + ' — ' + esc(nodeLabel(other)) + '</b>' +
        (e.label ? '<span>' + esc(e.label) + '</span>' : '') +
        (e.status ? '<span>' + esc(e.status) + '</span>' : '') + '</div>';
    }).join('');

    var nodeHint = '<p class="art-note" style="margin-top:8px">노드를 누르면 그 인물의 상세와 성격 AI 슬롯을 봅니다. ' +
      '관계는 양방향으로 기록되며, 신뢰·갈등 변화는 기체의 발광 온도와 출력 계수에 반영됩니다.</p>';

    var heroIds = ['kairos', 'serena', 'lucian', 'lumia'];
    var canonChars = heroIds.map(function (id) { return CHAR_MAP[id]; }).filter(function (c) { return c && c.canonArt; });
    var canonGrid = canonChars.length ? '<div class="sec"><div class="sec-label">정본 3뷰 — 주역 ' + canonChars.length + '인 · #1039 정본 PASS</div>' +
      '<div class="char-canon-grid">' + canonChars.map(function (c) {
        var sy = SYSTEM_MAP[c.systemId];
        return charArtHtml(c, { compact: true, accent: sy ? sy.palette.primary : '#e8c47a' });
      }).join('') + '</div>' +
      '<p class="art-note muted" style="margin-top:7px">카이로스 · 세레나 · 루시안 · 루미아 주역 4인 정본 3뷰(#1039 정본 PASS)로 교체 완료. 카드 안의 <b>01 정면 · 02 측면 · 03 후면 · 3뷰 시트</b> 버튼으로 바로 전환하고, 이미지를 누르면 크게 봅니다.</p>' +
    '</div>' : '';

    var museTop = '<div class="sec"><div class="sec-label">기준 화보 보존 — 부하 4인 정본 3뷰 수령 대기</div>' +
      '<figure class="muse-hero-fig">' +
        '<button type="button" class="hero muse-hero" data-lb="1" aria-label="부하 4인 대표 원화 크게 보기">' +
          '<img loading="lazy" src="art/muse-v2/subordinates-4-v2.webp" alt="부하 4인 대표 — 근위대장 · 의회 서기 · 공방 장인 · 기록관 (MUSE arka-roster-v2)">' +
          '<span class="cap">부하 4인 대표 — 근위대장 · 의회 서기 · 공방 장인 · 기록관 (MUSE arka-roster-v2)</span>' +
          '<span class="wait-flag">정본 3뷰 수령 대기</span>' +
        '</button>' +
        '<figcaption class="muse-credit">부하 4인(황금 근위대장 · 은빛 서기 · 청록 대장장이 · 심연 기록관)은 #1039 정본 3뷰 <b>수령 대기</b> 중입니다. 수령 전까지 기존 MUSE arka-roster-v2 화보를 그대로 유지합니다.</figcaption>' +
      '</figure>' +
      '<figure class="muse-hero-fig" style="margin-top:8px">' +
        '<button type="button" class="hero muse-hero" data-lb="0" aria-label="주역 4인 MUSE v2 기준 화보 크게 보기">' +
          '<img loading="lazy" src="art/muse-v2/main-4-v2.webp" alt="아르카 성단 주역 4인 — 카이로스 · 세레나 · 루시안 · 루미아 (MUSE arka-roster-v2 기준 화보)">' +
          '<span class="cap">주역 4인 MUSE arka-roster-v2 기준 화보 — 정본 3뷰로 교체 완료 · 기록 보존</span>' +
        '</button>' +
        '<figcaption class="muse-credit">MUSE #8283715165 · arka-roster-v2 수채 아트북 — 정본 3뷰(#1039 PASS) 교체 후에도 기준 화보로 보존합니다.</figcaption>' +
      '</figure>' +
    '</div>';

    var relLb = [
      { src: 'art/muse-v2/main-4-v2.webp', cap: '주역 4인 MUSE arka-roster-v2 기준 화보 — 카이로스 · 세레나 · 루시안 · 루미아 (정본 3뷰로 교체 완료 · 기록 보존)' },
      { src: 'art/muse-v2/subordinates-4-v2.webp', cap: '부하 4인 대표 — 근위대장 · 의회 서기 · 공방 장인 · 기록관 (MUSE arka-roster-v2 · 정본 3뷰 수령 대기)' }
    ];
    canonChars.forEach(function (c) {
      charArtLightboxItems(c).forEach(function (it) { relLb.push(it); });
    });
    var chIds = canonChars.map(function (c) { return c.id; }).join(',');

    var body = '' +
      canonGrid +
      museTop +
      '<div class="rel-wrap" style="margin-top:10px">' + buildRelationsSvg() + '</div>' +
      nodeHint + detail +
      '<div class="sec"><div class="sec-label">' + esc(node.label) + '의 관계</div><div class="rel-rows">' + (rows || '<p class="art-note muted">직접 연결된 관계 없음</p>') + '</div></div>' +
      '<div class="sec"><div class="sec-label">서약 로직</div>' +
        '<p class="art-note">단독 기사 최대 출력 30% 이하 · 비공명 결합은 과부하 위험 · <b>자발적 서약 + 신뢰 공명</b>에서 최대 출력 각성. ' +
        '감정 온도가 장갑 발광색(앰버 · 시안 · 백금)을 바꿉니다.</p></div>' +
      staffRosterSectionHtml();

    openDrawer('RELATIONSHIP ATLAS', '인물·관계도 <small>신력 452년 · 제1화 기준 · 주역 4인 정본 3뷰 PASS + 부하·실무진 12직위</small>', body, '#c9b7e2');
    state.drawer.type = 'relations';
    state.drawer.lightboxItems = relLb;
    if (keepScroll) { /* 스크롤 유지 */ }
  }

  function renderEpisode() {
    var ep = W.episode;
    var art = ep.art.map(function (a, i) {
      return '<button type="button" data-lb="' + i + '" aria-label="' + esc(a.cap) + ' 크게 보기"><img loading="lazy" src="' + esc(a.src) + '" alt="' + esc(a.cap) + '"></button>';
    }).join('');
    var quotes = ep.quotes.map(function (q) {
      return '<div class="blockquote"><span class="who">' + esc(q.who) + '</span>' + esc(q.line) + '</div>';
    }).join('');
    var syn = ep.synopsis.map(function (p) { return '<p class="lead" style="margin-top:8px">' + esc(p) + '</p>'; }).join('');
    var body = '' +
      '<div class="ep-strip">' + art + '</div>' +
      '<div style="margin-top:10px"><span class="ep-when">' + esc(ep.number) + ' · ' + esc(ep.when) + '</span></div>' +
      '<p class="lead" style="margin-top:10px">' + esc(ep.title) + '</p>' +
      '<div class="chips" style="margin-top:8px">' + ep.cast.map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') + '</div>' +
      '<div class="sec"><div class="sec-label">줄거리</div>' + syn + '</div>' +
      '<div class="sec"><div class="sec-label">명장면</div>' + quotes + '</div>' +
      '<div class="sec"><div class="sec-label">그날 밤</div><p class="lead">' + esc(ep.closing) + '</p></div>' +
      '<div class="sec"><button type="button" class="tab" data-goto="' + esc(ep.systemId) + '">① 아우렐리온으로 이동 →</button></div>';

    openDrawer('EPISODE 01 · 신력 452년', '〈' + esc(ep.title) + '〉 <small>아우렐리온 · 황혼 왕국 아르카디아</small>', body, '#f3cf8a');
    state.drawer.type = 'episode';
    state.drawer.lightboxItems = ep.art.slice();
  }

  /* ── 라이트박스 ── */
  function openLightbox(items, idx) {
    if (!items || !items.length) return;
    state.lightbox.items = items; state.lightbox.idx = idx; state.lightbox.open = true;
    renderLightbox();
    $('#lightbox').classList.add('open');
  }
  function renderLightbox() {
    var L = state.lightbox, it = L.items[L.idx];
    if (!it) return;
    $('#lbImg').src = it.src; $('#lbImg').alt = it.cap || '';
    $('#lbCap').textContent = it.cap || '';
    $('#lbCount').textContent = (L.idx + 1) + ' / ' + L.items.length;
    var many = L.items.length > 1;
    $('#lbPrev').style.display = many ? '' : 'none';
    $('#lbNext').style.display = many ? '' : 'none';
  }
  function stepLightbox(d) {
    var L = state.lightbox; if (!L.open) return;
    L.idx = (L.idx + d + L.items.length) % L.items.length;
    renderLightbox();
  }
  function closeLightbox() {
    state.lightbox.open = false;
    $('#lightbox').classList.remove('open');
  }
  $('#lbClose').addEventListener('click', closeLightbox);
  $('#lbPrev').addEventListener('click', function (e) { e.stopPropagation(); stepLightbox(-1); });
  $('#lbNext').addEventListener('click', function (e) { e.stopPropagation(); stepLightbox(1); });
  $('#lightbox').addEventListener('click', function (e) { if (e.target === $('#lightbox') || e.target.tagName === 'FIGURE') closeLightbox(); });

  /* ── 드로어 내부 위임 클릭 ── */
  $('#drawerBody').addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-lb],[data-char],[data-goto],[data-node],[data-machine],[data-machine-back],[data-filter],[data-plate],[data-part],[data-cart],[data-char-art-lb],[data-open-char],[data-awaken],[data-seal],[data-del],[data-living-focus],[data-living-rig],[data-living-act],[data-restore-chr],[data-staff],[data-open-roster],[data-enter-hangar],[data-open-book]') : null;
    if (!t) return;
    if (t.hasAttribute('data-open-book')) { if (IMM && IMM.openBook) IMM.openBook(); return; }
    if (t.hasAttribute('data-enter-hangar')) { enterHangar(t.getAttribute('data-enter-hangar') || null); return; }
    if (t.hasAttribute('data-char-art-lb')) {
      var clc = CHAR_MAP[t.getAttribute('data-char-art-lb')];
      if (clc) openLightbox(charArtLightboxItems(clc), 0);
      return;
    }
    if (t.hasAttribute('data-cart')) {
      var cv = String(t.getAttribute('data-cart')).split(':');
      var cc = CHAR_MAP[cv[0]];
      if (cc && cc.canonArt) {
        var ckey = cv[1];
        var citem = null;
        (cc.canonArt.parts || []).forEach(function (p) { if (p.key === ckey) citem = p; });
        if (!citem && cc.canonArt.sheet && ckey === 'sheet') citem = cc.canonArt.sheet;
        var cblock = t.closest ? t.closest('[data-art-for]') : null;
        if (citem && cblock) {
          var cimg = cblock.querySelector('.char-art-img');
          if (cimg) { cimg.src = citem.src; cimg.alt = citem.caption; }
          var cstage = cblock.querySelector('.char-art-stage');
          if (cstage) cstage.setAttribute('aria-label', citem.caption + ' 크게 보기');
          cblock.classList.toggle('wide', ckey === 'sheet');
          var cbs = cblock.querySelectorAll('[data-cart]');
          for (var cbi = 0; cbi < cbs.length; cbi++) cbs[cbi].classList.toggle('active', cbs[cbi] === t);
        }
      }
      return;
    }
    if (t.hasAttribute('data-part')) {
      var pdb = $('#drawerBody');
      var keepTop = pdb ? pdb.scrollTop : 0;
      state.drawer.partId = t.getAttribute('data-part');
      renderMachineDetail(state.drawer.machineId);
      if (pdb) pdb.scrollTop = keepTop;
      return;
    }
    if (t.hasAttribute('data-open-roster')) { openRoster(); return; }
    if (t.hasAttribute('data-living-focus')) { state.living.focus = t.getAttribute('data-living-focus'); state.living.notice = ''; refreshLiving(); return; }
    if (t.hasAttribute('data-living-rig')) { state.living.rigId = t.getAttribute('data-living-rig'); state.living.notice = ''; refreshLiving(); return; }
    if (t.hasAttribute('data-living-act')) { livingService(t.getAttribute('data-living-act')); return; }
    if (t.hasAttribute('data-restore-chr')) { restoreChronicle(t.getAttribute('data-restore-chr')); return; }
    if (t.hasAttribute('data-staff')) { openStaff(t.getAttribute('data-staff')); return; }
    if (t.hasAttribute('data-awaken')) { openAwaken(t.getAttribute('data-awaken')); return; }
    if (t.hasAttribute('data-seal')) { sealChronicle(); return; }
    if (t.hasAttribute('data-del')) { deleteChronicle(t.getAttribute('data-del')); return; }
    if (t.hasAttribute('data-lb')) {
      openLightbox(state.drawer.lightboxItems || [], +t.getAttribute('data-lb'));
      return;
    }
    if (t.hasAttribute('data-machine')) {
      openMachine(t.getAttribute('data-machine'));
      return;
    }
    if (t.hasAttribute('data-machine-back')) {
      renderMachines();
      return;
    }
    if (t.hasAttribute('data-filter')) {
      state.drawer.machineFilter = t.getAttribute('data-filter');
      renderMachines();
      return;
    }
    if (t.hasAttribute('data-plate')) {
      state.drawer.machinePlate = +t.getAttribute('data-plate') || 0;
      renderMachineDetail(state.drawer.machineId);
      return;
    }
    if (t.hasAttribute('data-open-char')) {
      var oc = CHAR_MAP[t.getAttribute('data-open-char')];
      if (oc) {
        state.drawer.charId = oc.id;
        select(oc.systemId);
      }
      return;
    }
    if (t.hasAttribute('data-char')) {
      state.drawer.charId = t.getAttribute('data-char');
      if (state.drawer.type === 'system') {
        var sys = SYSTEM_MAP[state.drawer.sysId];
        renderSystem(sys);
      }
      if (state.observe.active) applyObserveGoal(false);
      return;
    }
    if (t.hasAttribute('data-goto')) {
      select(t.getAttribute('data-goto'));
      return;
    }
    if (t.hasAttribute('data-node')) {
      state.drawer.relNode = t.getAttribute('data-node');
      renderRelations(true);
      return;
    }
  });

  /* ══════════════════════════════════════════════════════════════════
   * 12.5 신의 버튼 5종 — 시간의 호흡 · 속삭임 · 관측 · 각성 · 기록
   * ══════════════════════════════════════════════════════════════════ */
  var GOD_ICONS = {
    time: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7.5v4.5l3 1.8"/></svg>',
    whisper: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h9M4 13h13M4 16.5h6"/><circle cx="18.6" cy="7.2" r="1.1"/></svg>',
    observe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.6"/><path d="M12 3.5v3.8M12 16.7v3.8M3.5 12h3.8M16.7 12h3.8"/></svg>',
    awaken: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17.5h16M7.2 17.5a4.8 4.8 0 0 1 9.6 0M12 5.5v3M5.7 8.7l1.9 1.9M18.3 8.7l-1.9 1.9"/></svg>',
    chronicle: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4"/></svg>'
  };
  var GOD_BTNS = [
    { key: 'time', label: '1×', tip: '① 시간의 호흡 — ⏸ · 1× · 5× · 30× 배속' },
    { key: 'whisper', label: '속삭임', tip: '② 속삭임 — 항성계에 징조 한 줄 띄우기' },
    { key: 'observe', label: '관측', tip: '③ 관측 — 선택 대상 시선 동행 (드래그 시 자동 해제)' },
    { key: 'awaken', label: '각성', tip: '④ 각성 — 기동 의식 미리보기' },
    { key: 'chronicle', label: '기록', tip: '⑤ 기록 — 연대기 봉인 스냅샷' }
  ];

  function buildGodbar() {
    var root = $('#godbar'); if (!root) return;
    var html = '<div class="god-clock" aria-hidden="true"><b id="godClockY">신력 452년</b><span id="godClockD">1일차</span></div>';
    GOD_BTNS.forEach(function (g) {
      html += '<button type="button" class="god-btn" data-god="' + g.key + '" data-tip="' + esc(g.tip) + '" aria-label="' + esc(g.tip) + '">' +
        '<span class="gb-ic">' + GOD_ICONS[g.key] + '</span>' +
        '<span class="gb-lb">' + esc(g.label) + '</span>' +
        (g.key === 'whisper' ? '<i class="gb-count" style="display:none"></i>' : '') +
      '</button>';
    });
    root.innerHTML = html;
    root.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-god]') : null;
      if (b) onGod(b.getAttribute('data-god'));
    });
    updateGodbar();
    updateClockUi(true);
  }

  function updateGodbar() {
    var root = $('#godbar'); if (!root) return;
    var tBtn = root.querySelector('[data-god="time"]');
    if (tBtn) {
      var lb = tBtn.querySelector('.gb-lb');
      if (lb) lb.textContent = timeFlow.label();
      tBtn.classList.toggle('active', timeFlow.scaleIdx() !== 1);
      tBtn.setAttribute('aria-label', '① 시간의 호흡 — 현재 배속 ' + timeFlow.label() + ' (누르면 배속 전환)');
      tBtn.setAttribute('data-tip', '① 시간의 호흡 — ' + timeFlow.label() + ' (⏸ · 1× · 5× · 30×)');
    }
    var oBtn = root.querySelector('[data-god="observe"]');
    if (oBtn) {
      oBtn.classList.toggle('active', !!state.observe.active);
      oBtn.setAttribute('aria-pressed', state.observe.active ? 'true' : 'false');
      oBtn.setAttribute('data-tip', state.observe.active ? '③ 관측 중 — ' + (state.observe.cur ? state.observe.cur.label : '시선 동행') + ' (드래그 시 해제)' : '③ 관측 — 선택 대상 시선 동행 (드래그 시 자동 해제)');
    }
    var wBtn = root.querySelector('[data-god="whisper"]');
    if (wBtn) {
      var cnt = wBtn.querySelector('.gb-count');
      if (cnt) { cnt.textContent = state.whispers.length ? String(state.whispers.length) : ''; cnt.style.display = state.whispers.length ? '' : 'none'; }
    }
    document.body.classList.toggle('time-paused', timeFlow.scale() === 0);
  }

  var clockTextCache = '';
  function updateClockUi(force) {
    var c = timeFlow.clock();
    var key = c.year + '|' + c.doy;
    if (!force && key === clockTextCache) return;
    clockTextCache = key;
    var y = $('#godClockY'), d = $('#godClockD');
    if (y) y.textContent = '신력 ' + c.year + '년';
    if (d) d.textContent = c.doy + '일차';
  }

  function onGod(key) {
    if (key === 'time') { timeFlow.cycleScale(); updateGodbar(); updateClockUi(true); }
    else if (key === 'whisper') { triggerWhisper(); }
    else if (key === 'observe') { toggleObserve(); }
    else if (key === 'awaken') { openAwaken(currentAwakenMachine()); }
    else if (key === 'chronicle') { renderChronicles(); }
  }

  /* ── ② 속삭임 · 징조 전파 + AI 주민 반응 로그/토스트 ── */
  var whisperToastTimer = null, whisperMarkTimers = {};
  function triggerWhisper(systemIdOpt) {
    var focus = SYSTEM_MAP[state.mode] ? state.mode : null;
    var sysId = systemIdOpt || focus || W.systems[state.whisperSeq % W.systems.length].id;
    var c = timeFlow.clock();
    var entry = WHISPERS.create({ world: W, systemId: sysId, index: state.whisperSeq, day: +timeFlow.day().toFixed(2), clock: c.label });
    state.whisperSeq++;
    state.whispers.push(entry);
    if (state.whispers.length > 30) state.whispers.shift();
    showWhisperToast(entry);
    var el = labelEls[entry.systemId];
    if (el) {
      el.classList.add('whisper');
      if (whisperMarkTimers[entry.systemId]) clearTimeout(whisperMarkTimers[entry.systemId]);
      whisperMarkTimers[entry.systemId] = setTimeout(function () { el.classList.remove('whisper'); }, 9000);
    }
    updateGodbar();
    return entry;
  }
  function showWhisperToast(e) {
    var el = $('#wtoast'); if (!el) return;
    el.style.setProperty('--accent', e.accent);
    el.innerHTML = '<div class="wt-head"><span class="wt-k">징조 · ' + esc(e.systemGlyph + ' ' + e.systemName) + '</span><span class="wt-d">' + esc(e.clock) + '</span></div>' +
      '<p class="wt-rumor">' + esc(e.rumor) + '</p>' +
      '<p class="wt-react"><b>' + esc(e.residentName) + '</b><span>' + esc(e.reaction) + '</span></p>' +
      '<div class="wt-foot">' + esc(WHISPERS.META.seal) + '</div>';
    el.classList.add('on');
    if (whisperToastTimer) clearTimeout(whisperToastTimer);
    whisperToastTimer = setTimeout(function () { el.classList.remove('on'); }, 7500);
  }

  /* ── ④ 각성 · 기동 의식 오버레이 ── */
  var awakenState = { open: false, inst: null, machineId: null, uiLast: 0 };
  function paletteForCloth(m, sys) {
    var p = (m && m.palette) || [];
    return {
      armor: (p[1] && p[1].hex) || (p[0] && p[0].hex) || '#f4e6c2',
      line: (p[0] && p[0].hex) || sys.palette.primary,
      glow: (p[2] && p[2].hex) || sys.palette.glow,
      halo: (p[2] && p[2].hex) || sys.palette.accent,
      silk: sys.palette.secondary
    };
  }
  function currentAwakenMachine() {
    if (state.drawer.machineId && MACHINE_MAP[state.drawer.machineId]) return state.drawer.machineId;
    if (SYSTEM_MAP[state.mode]) {
      var ch = state.drawer.charId && CHAR_MAP[state.drawer.charId];
      if (ch && ch.machineId && MACHINE_MAP[ch.machineId]) return ch.machineId;
      var sm = (SYSTEM_MAP[state.mode].machines || [])[0];
      if (sm && MACHINE_MAP[sm]) return sm;
    }
    return 'golden-shadow';
  }
  function renderAwakenStrip() {
    var strip = $('#awakenStrip'); if (!strip) return;
    var marks = ['①', '②', '③', '④', '⑤', '⑥'];
    strip.innerHTML = CLOTH.TUNING.SEQ.map(function (s, i) {
      return '<span class="aw-chip" data-phase="' + s.key + '"><i>' + marks[i] + '</i>' + esc(s.label) + '</span>';
    }).join('');
  }
  function updateAwakenUi(force) {
    if (!awakenState.open) return;
    var now = performance.now();
    if (!force && now - awakenState.uiLast < 100) return;
    awakenState.uiLast = now;
    var aw = CLOTH.getAwaken();
    if (!aw) return;
    var st = aw.state, sp = aw.spring;
    $$('#awakenStrip .aw-chip').forEach(function (chip) {
      var key = chip.getAttribute('data-phase');
      var idx = -1, curIdx = -1;
      CLOTH.TUNING.SEQ.forEach(function (s, i) { if (s.key === key) idx = i; if (s.key === st.phase) curIdx = i; });
      chip.classList.toggle('active', key === st.phase);
      chip.classList.toggle('done', idx < curIdx || st.phase === 'hold');
    });
    var met = $('#awakenMetrics');
    if (met) {
      met.textContent = 't ' + st.t.toFixed(2) + 's · ζ ' + sp.zeta.toFixed(2) + ' · 서스펜션 ' + (sp.x * 100).toFixed(1) + 'cm' +
        (sp.maxSink > 0 ? ' (최대 침하 ' + (sp.maxSink * 100).toFixed(1) + 'cm @' + sp.tPeak.toFixed(2) + 's)' : '') +
        ' · Verlet ' + aw.veil.cols + '×' + aw.veil.rows;
    }
  }
  function openAwaken(machineId) {
    var m = MACHINE_MAP[machineId] || (W.machines || [])[0];
    if (!m) return;
    var sys = SYSTEM_MAP[m.systemId];
    var el = $('#awaken');
    $('#awakenTitle').innerHTML = esc(m.nameKo) + ' <small>' + esc(m.nameEn) + ' · ' + esc(sys.nameKo) + '</small>';
    $('#awakenKicker').textContent = 'AWAKENING · 기동 의식 — ' + sys.nameEn.toUpperCase() + ' SYSTEM';
    el.style.setProperty('--accent', sys.palette.primary);
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
    awakenState.open = true;
    awakenState.machineId = m.id;
    if (awakenState.inst) { CLOTH.dispose(awakenState.inst); awakenState.inst = null; }
    var canvas = $('#awakenCanvas');
    awakenState.inst = CLOTH.mount(canvas, { mode: 'awaken', palette: paletteForCloth(m, sys), label: m.id });
    renderAwakenStrip();
    updateAwakenUi(true);
  }
  function closeAwaken() {
    if (!awakenState.open) return;
    awakenState.open = false;
    if (awakenState.inst) { CLOTH.dispose(awakenState.inst); awakenState.inst = null; }
    var el = $('#awaken');
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
  }

  /* ── ⑤ 기록 · 연대기 봉인 스냅샷 (localStorage) ── */
  function selectionInfo() {
    if (state.mode === 'machines') {
      return state.drawer.machineId && MACHINE_MAP[state.drawer.machineId] ? '기체 도감 · ' + MACHINE_MAP[state.drawer.machineId].nameKo : '기체 도감';
    }
    if (SYSTEM_MAP[state.mode]) {
      var s = SYSTEM_MAP[state.mode];
      var ch = state.drawer.charId && CHAR_MAP[state.drawer.charId];
      return s.nameKo + (ch && ch.systemId === s.id ? ' · ' + ch.nameKo : '');
    }
    if (state.mode === 'episode') return '제1화';
    if (state.mode === 'relations') return '인물·관계도';
    if (state.mode === 'living') return '살아 있는 성단';
    return '전체 성단';
  }
  function fmtSealed(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function saveChronicles() {
    try { window.localStorage.setItem(CHRON_KEY, JSON.stringify(state.chronicles)); } catch (e) { /* 저장 불가 시 메모리 유지 */ }
  }
  function sealChronicle() {
    syncLiving(Math.floor(timeFlow.day()));
    var c = timeFlow.clock();
    var lvSave = living.world.save();
    var snap = {
      id: 'chr-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 46656).toString(36),
      sealedAt: new Date().toISOString(),
      clock: c.label, year: c.year, doy: c.doy, day: +timeFlow.day().toFixed(2),
      speed: timeFlow.label(), scale: timeFlow.scale(), timelineIndex: state.timelineIndex,
      selection: selectionInfo(),
      observe: state.observe.active && state.observe.cur ? state.observe.cur.label : null,
      living: lvSave,
      livingLogCount: lvSave.serviceLog.length,
      whispers: state.whispers.slice(-10).map(function (w) {
        return { systemName: w.systemName, residentName: w.residentName, rumor: w.rumor, reaction: w.reaction, clock: w.clock };
      })
    };
    state.chronicles.unshift(snap);
    if (state.chronicles.length > 30) state.chronicles.length = 30;
    saveChronicles();
    renderChronicles();
    return snap;
  }
  function deleteChronicle(id) {
    state.chronicles = state.chronicles.filter(function (c) { return c.id !== id; });
    saveChronicles();
    renderChronicles();
  }
  function renderChronicles() {
    var list = state.chronicles;
    var cards = list.map(function (c) {
      var ws = c.whispers || [];
      var wHtml = ws.length
        ? '<div class="chr-whisper"><span class="chr-wlabel">징조 로그 ' + ws.length + '건</span>' + ws.slice(-3).reverse().map(function (w) {
            return '<div class="chr-wrow"><b>' + esc(w.systemName) + ' · ' + esc(w.residentName) + '</b> ' + esc(w.rumor) + ' <em>' + esc(w.reaction) + '</em></div>';
          }).join('') + '</div>'
        : '<div class="chr-whisper muted">기록된 징조 없음</div>';
      var lvHtml = c.living
        ? '<div class="chr-living"><span class="chr-wlabel">살아 있는 성단 봉인</span>D+' + c.living.day + ' · 교역 원장 · 생애 기록 ' + (c.living.serviceLog ? c.living.serviceLog.length : 0) + '건 · 출처 사건 재생 복원 가능</div>'
        : '<div class="chr-living muted">살아 있는 성단 스냅샷 없음 (이전 버전 카드)</div>';
      return '<article class="chr-card" data-chr-id="' + esc(c.id) + '">' +
        '<div class="chr-head"><b>' + esc(c.clock) + '</b><span class="chr-speed">배속 ' + esc(c.speed) + '</span></div>' +
        '<dl class="kv chr-kv">' +
          '<dt>대상</dt><dd>' + esc(c.selection || '—') + '</dd>' +
          '<dt>연표</dt><dd>' + esc((W.timeline[c.timelineIndex] && W.timeline[c.timelineIndex].era) || '—') + '</dd>' +
          '<dt>관측</dt><dd>' + esc(c.observe || '해제') + '</dd>' +
          '<dt>성단일</dt><dd>D+' + Number(c.day || 0).toFixed(2) + '</dd>' +
        '</dl>' + wHtml + lvHtml +
        '<div class="chr-foot"><span>봉인 ' + esc(fmtSealed(c.sealedAt)) + '</span>' +
          '<span class="chr-foot-btns">' + (c.living ? '<button type="button" class="chr-restore" data-restore-chr="' + esc(c.id) + '">복원</button>' : '') +
          '<button type="button" class="chr-del" data-del="' + esc(c.id) + '">삭제</button></span></div>' +
      '</article>';
    }).join('');
    var body = '' +
      (state.living.notice ? '<div class="lv-notice" role="status">' + esc(state.living.notice) + '</div>' : '') +
      '<p class="art-note">현재 성단 시각 · 배속 · 선택 대상 · 징조(속삭임) 로그를 <b>연대기 스냅샷 카드</b>로 봉인합니다. 살아 있는 성단의 <b>교역 원장과 기체 생애 기록</b>도 함께 봉인되며, 카드의 <b>복원</b>은 출처 사건과 기록을 재생해 같은 상태를 되돌립니다. 봉인본은 이 브라우저의 <code>localStorage</code>에만 저장되며 정본 연표는 바꾸지 않습니다.</p>' +
      '<div class="chr-actions"><button type="button" class="qnav seal-btn" data-seal="1">현재 시점 연대기 봉인</button>' +
        (IMM ? '<button type="button" class="qnav" data-open-book="1">📖 만화책 연대기 펼치기</button>' : '') +
        '<span class="phys-note">현재 ' + esc(timeFlow.clock().label) + ' · ' + esc(timeFlow.label()) + ' · 대상 ' + esc(selectionInfo()) + ' · D+' + living.world.day + ' · 생애 기록 ' + living.logCount + '건</span></div>' +
      '<div class="chr-list" id="chrList">' + (cards || '<p class="art-note muted chr-empty">아직 봉인된 연대기 카드가 없습니다. 위 버튼으로 현재 시점을 봉인해 보세요.</p>') + '</div>';
    openDrawer('CHRONICLE SEAL · 연대기 봉인', '기록 <small>성단 시각 · 배속 · 대상 · 징조 로그 · 살아 있는 성단 스냅샷</small>', body, '#e8c47a');
    state.drawer.type = 'chronicle';
    state.drawer.lightboxItems = [];
  }

  /* ══════════════════════════════════════════════════════════════════
   * 12.7 살아 있는 성단 (Living World v1 어댑터) — 교역 수지 · 시간 압축 · 기체 생애 · 12직위 슬롯
   * ══════════════════════════════════════════════════════════════════ */
  var livingSigCache = '';

  function livingHour() {
    var f = timeFlow.day() % 1;
    if (f < 0) f += 1;
    return Math.min(23, Math.floor(f * 24));
  }
  function livingSig() {
    var c = timeFlow.clock();
    return [living.world.day, living.logCount, livingHour(), state.living.focus || '', state.living.rigId, state.living.notice || '', timeFlow.label(), c.year, c.doy].join('|');
  }
  function syncLiving(targetDay) {
    if (!living.world || !(living.world.day < targetDay)) return { steps: 0, added: 0 };
    var r = LIVING.syncToDay(living.world, living, targetDay, 128);
    living.autoDay = living.world.day;
    return r;
  }
  function livingService(kind, rigIdOpt) {
    var rigId = rigIdOpt || state.living.rigId || 'golden-shadow';
    try {
      var st = LIVING.manualService(living.world, living, rigId, kind);
      var last = st.history[st.history.length - 1];
      state.living.notice = '생애 기록 추가 — ' + LIVING.historyLabel(last) + ' (가상 기록) · 마모 ' + (st.wear / 100).toFixed(1) + '%';
    } catch (err) {
      state.living.notice = '기록 불가 — ' + LIVING.friendlyError(err);
    }
    livingSigCache = '';
    refreshLiving();
    return state.living.notice;
  }
  function restoreChronicle(id) {
    var snap = null;
    for (var i = 0; i < state.chronicles.length; i++) if (state.chronicles[i].id === id) snap = state.chronicles[i];
    if (!snap) return null;
    if (!snap.living) {
      state.living.notice = '이 카드에는 살아 있는 성단 스냅샷이 없습니다 (이전 버전 기록).';
      renderChronicles();
      return null;
    }
    try {
      var w = LIVING.restoreWorld(snap.living);
      living.world = w;
      living.logCount = snap.living.serviceLog.length;
      living.autoDay = w.day;
      var d = (snap.day != null && isFinite(snap.day)) ? snap.day : w.day;
      timeFlow.setDay(d);
      updateGodbar(); updateClockUi(true);
      syncLiving(Math.floor(timeFlow.day()));
      var evCount = w.view().sourceEvents.length;
      state.living.notice = '연대기 복원 완료 — 출처 고정 사건 ' + evCount + '건 + 생애 기록 ' + snap.living.serviceLog.length + '건 재생 · D+' + w.day + ' · ' + timeFlow.clock().label;
      livingSigCache = '';
      renderChronicles();
      return { day: w.day, logCount: living.logCount, sourceEvents: evCount };
    } catch (err) {
      state.living.notice = '복원 실패 — ' + LIVING.friendlyError(err);
      renderChronicles();
      return null;
    }
  }
  function openStaff(id) {
    select('relations');
    requestAnimationFrame(function () {
      var row = document.querySelector('#drawerBody [data-staff-row="' + id + '"]');
      if (!row) return;
      if (row.scrollIntoView) row.scrollIntoView({ block: 'center' });
      row.classList.add('flash');
    });
  }

  function staffChipHtml(p, small) {
    return '<button type="button" class="staff-link' + (small ? ' sm' : '') + '" data-staff="' + esc(p.id) + '">' +
      esc(p.title) + ' <i>draft · 이름 미확정</i></button>';
  }
  function staffRowHtml(p, compact) {
    var sys = SYSTEM_MAP[p.systemId];
    var chips = '';
    if (p.linkMachineId && MACHINE_MAP[p.linkMachineId]) {
      chips += '<button type="button" class="chip link sm" data-machine="' + esc(p.linkMachineId) + '">연계 기체 → ' + esc(MACHINE_MAP[p.linkMachineId].nameKo) + '</button>';
    } else if (p.linkText) {
      chips += '<span class="sr-link">연계 · ' + esc(p.linkText) + '</span>';
    }
    if (p.charId && CHAR_MAP[p.charId]) {
      chips += '<button type="button" class="chip link sm" data-open-char="' + esc(p.charId) + '">성격 AI 슬롯 → ' + esc(CHAR_MAP[p.charId].nameKo) + '</button>';
    }
    return '<li class="staff-row' + (compact ? ' compact' : '') + '" id="staff-' + esc(p.id) + '" data-staff-row="' + esc(p.id) + '" style="--accent:' + esc(sys.palette.primary) + '">' +
      '<div class="sr-h"><span class="sr-idx">' + esc(sys.glyph) + '</span><b>' + esc(p.title) + '</b>' +
        '<span class="sr-no">#' + (p.order < 10 ? '0' + p.order : '' + p.order) + '</span><span class="sr-badge">draft · 이름 미확정</span></div>' +
      '<div class="sr-m"><span><i>소속</i> ' + esc(p.superior) + '</span><span><i>일과</i> ' + esc(p.duty) + '</span></div>' +
      (chips ? '<div class="sr-chips">' + chips + '</div>' : '') +
    '</li>';
  }
  function staffRosterSectionHtml() {
    var groups = W.systems.map(function (sys) {
      var list = STAFF.bySystem(sys.id);
      return '<div class="sr-group" style="--accent:' + esc(sys.palette.primary) + '">' +
        '<div class="sr-group-h"><span class="g">' + esc(sys.glyph) + '</span><b>' + esc(sys.nameKo) + '</b><span>' + esc(sys.realm) + ' · ' + list.length + '직위</span></div>' +
        '<ul class="staff-list">' + list.map(function (p) { return staffRowHtml(p, false); }).join('') + '</ul>' +
      '</div>';
    }).join('');
    return '<div class="sec" id="staffRoster">' +
      '<div class="sec-label">부하 · 실무진 12개 직위 로스터 — 4대 항성계 (draft)</div>' +
      '<div class="lv-staff-line" style="margin-bottom:7px"><button type="button" class="qnav" data-open-roster="1">12직위 전체 로스터 펼치기 →</button><span>항성계별 4열 보드 · 대표 부하 4인 원화</span></div>' +
      '<div class="staff-muse-row">' +
        '<button type="button" class="staff-muse-pic" data-lb="1" aria-label="부하 4인 대표 원화 크게 보기">' +
          '<img loading="lazy" src="art/muse-v2/subordinates-4-v2.webp" alt="부하 4인 대표 — 근위대장 · 의회 서기 · 공방 장인 · 기록관 (MUSE arka-roster-v2)">' +
        '</button>' +
        '<div class="staff-muse-text">' +
          '<span class="sm-kicker">MUSE arka-roster-v2 · 대표 부하 4인</span> <span class="m-badge wait">정본 3뷰 수령 대기</span>' +
          '<p class="art-note"><b>4대 성계 세로 타로 4폭</b> — ① 아우렐리온 의장 근위대장 · ② 셀레네 의회 서기 · ③ 카르카도스 공방 장인 · ④ 이드라 아르카 게이트 기록관. 12직위 로스터 중 대표 4인의 원화이며, 나머지 직위는 <b>draft · 이름 미확정</b> 슬롯입니다.</p>' +
        '</div>' +
      '</div>' +
      '<p class="art-note" style="margin-top:8px">정본 출처: <b>' + esc(STAFF.META.sourceRef) + '</b>. 고유 이름이 미확정인 직위는 임의로 지어내지 않고 전부 <b>draft · 이름 미확정</b>으로 표기합니다. MUSE 2차 궁정 12인 원문 수령 시 정식 이름으로 매핑합니다.</p>' +
      groups +
      '<p class="art-note muted" style="margin-top:8px">직위마다 교역 · 정비 · 소문 로그의 담당 슬롯으로 연결됩니다 — <b>살아 있는 성단</b> 탭의 교역/정비 로그와 기체 상세의 담당 슬롯에서 확인하세요.</p>' +
    '</div>';
  }

  /* ── 부하·실무진 12직위 전체 로스터 오버레이 (4열 보드) ── */
  var rosterState = { open: false };
  var ROSTER_LIGHTBOX = [
    { src: 'art/muse-v2/main-4-v2.webp', cap: '주역 4인 — 카이로스 · 세레나 · 루시안 · 루미아 (MUSE arka-roster-v2)' },
    { src: 'art/muse-v2/subordinates-4-v2.webp', cap: '부하 4인 대표 — 근위대장 · 의회 서기 · 공방 장인 · 기록관 (MUSE arka-roster-v2)' }
  ];
  function rosterHtml() {
    var cols = W.systems.map(function (sys) {
      var list = STAFF.bySystem(sys.id);
      return '<div class="roster-col" style="--accent:' + esc(sys.palette.primary) + '">' +
        '<div class="roster-col-h"><span class="g">' + esc(sys.glyph) + '</span><b>' + esc(sys.nameKo) + '</b><span>' + esc(sys.realm) + ' · ' + list.length + '직위</span></div>' +
        '<ul class="staff-list">' + list.map(function (p) { return staffRowHtml(p, false); }).join('') + '</ul>' +
      '</div>';
    }).join('');
    return '<div class="roster-cols">' + cols + '</div>' +
      '<aside class="roster-art">' +
        '<button type="button" data-roster-art="1" aria-label="부하 4인 대표 원화 크게 보기">' +
          '<img src="art/muse-v2/subordinates-4-v2.webp" alt="부하 4인 대표 — 근위대장 · 의회 서기 · 공방 장인 · 기록관 (MUSE arka-roster-v2)">' +
        '</button>' +
        '<span class="sm-kicker" style="display:block;font-size:9.5px;font-weight:700;letter-spacing:.08em;color:var(--gold)">MUSE arka-roster-v2 · 대표 부하 4인</span>' +
        '<p class="art-note"><b>4대 성계 세로 타로 4폭</b> — ① 아우렐리온 의장 근위대장 · ② 셀레네 의회 서기 · ③ 카르카도스 공방 장인 · ④ 이드라 아르카 게이트 기록관.</p>' +
        '<p class="art-note muted">정본 출처: ' + esc(STAFF.META.sourceRef) + ' · 고유 이름 미확정 직위는 전부 <b>draft · 이름 미확정</b>으로 표기합니다.</p>' +
      '</aside>';
  }
  function openRoster() {
    var el = $('#roster'), body = $('#rosterBody');
    if (!el || !body) return;
    body.innerHTML = rosterHtml();
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
    rosterState.open = true;
  }
  function closeRoster() {
    var el = $('#roster');
    if (!el) return;
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
    rosterState.open = false;
  }

  function lvStat(k, v, cls) {
    return '<div class="lv-stat' + (cls ? ' ' + cls : '') + '"><span>' + esc(k) + '</span><b>' + v + '</b></div>';
  }
  function renderLiving() {
    var body = '' +
      '<div class="sec" id="lvTime" style="margin-top:0"></div>' +
      '<div class="sec" id="lvTrade"></div>' +
      '<div class="sec" id="lvRig"></div>' +
      '<div class="lv-legend" style="margin-top:12px">' +
        '<p class="art-note"><b>Living World v1</b> — 《아르카 성단》은 게임이 아니라 우주 테라리움이다. 이 탭은 성좌주가 유리병 바깥에서 내려다보는 <b>관측 기록</b>이다: ① 살아 있는 성단(4대 항성계 교역로 자원 수지 · 차단/재개) · ② 원거리 시간 압축(시간의 호흡 연동 — 집중 항성계는 시간별 시각 지표, 원거리는 일 단위 압축) · ③ 기체 생애 기록(운용 · 마모 · 정비 · 부품 교체 · 소유권/위치 이력).</p>' +
        '<p class="art-note muted" style="margin-top:5px">⏸·1× 0.5일/초·5× 2.5일/초·30× 15일/초 — 시간의 호흡 배속이 그대로 교역 원장과 기체 운용 기록에 적용됩니다. 집중 항성계에만 24시간 시각 지표를 얹고, 원거리 항성계 + 게이트는 일 단위 재고로만 압축 관측합니다.</p>' +
        '<p class="art-note muted" style="margin-top:5px">' + esc(LIVING.definition.meta.simNote) + ' 정본 근거: DOT PR #1038 DarkEngine Living World v1 (VERSION ' + esc(LIVING_CORE.VERSION) + ') 독립 어댑터.</p>' +
      '</div>';
    openDrawer('LIVING CLUSTER · 살아 있는 성단', '살아 있는 성단 <small>교역 수지 · 시간 압축 · 기체 생애 — DOT PR #1038 어댑터</small>', body, '#9fe0c0');
    state.drawer.type = 'living';
    state.drawer.lightboxItems = [];
    livingSigCache = '';
    refreshLiving();
  }
  function refreshLiving() {
    var boxT = $('#lvTime'), boxS = $('#lvTrade'), boxR = $('#lvRig');
    if (!boxT || !boxS || !boxR) return;
    livingSigCache = livingSig();
    var focus = (state.living.focus && SYSTEM_MAP[state.living.focus]) ? state.living.focus : 'aurelion';
    var hour = livingHour();
    var v = living.world.view(focus, hour);
    boxT.innerHTML = livingTimeHtml(v, focus, hour);
    boxS.innerHTML = livingTradeHtml(v);
    boxR.innerHTML = livingRigHtml(v);
  }
  function livingTimeHtml(v, focus, hour) {
    var c = timeFlow.clock();
    var sys = SYSTEM_MAP[focus];
    var siteView = null;
    for (var i = 0; i < v.sites.length; i++) if (v.sites[i].id === focus) siteView = v.sites[i];
    var va = (siteView && siteView.visualActivity) || { hour: hour, trafficIndex: 0 };
    var chips = W.systems.map(function (s) {
      var on = s.id === focus;
      return '<button type="button" class="lv-chip-btn' + (on ? ' active' : '') + '" data-living-focus="' + esc(s.id) + '" style="--accent:' + esc(s.palette.primary) + '">' + esc(s.glyph + ' ' + s.nameKo) + '</button>';
    }).join('');
    var bars = '';
    for (var h = 0; h < 24; h++) {
      var vh = living.world.view(focus, h);
      var sv = null;
      for (var j = 0; j < vh.sites.length; j++) if (vh.sites[j].id === focus) sv = vh.sites[j];
      var idx = (sv && sv.visualActivity) ? sv.visualActivity.trafficIndex : 0;
      bars += '<i class="lv-bar' + (h === hour ? ' on' : '') + '" style="height:' + (5 + Math.round(idx * 0.34)) + 'px" title="' + (h < 10 ? '0' : '') + h + ':00 · 교통 지표 ' + idx + '"></i>';
    }
    var hh = (hour < 10 ? '0' : '') + hour;
    return '<div class="sec-label">② 원거리 시간 압축 — 시간의 호흡 연동</div>' +
      '<div class="lv-clock"><b>신력 ' + c.year + '년 · ' + c.doy + '일차</b><span>D+' + v.day + ' · 배속 ' + esc(timeFlow.label()) + ' · ' + hh + ':00</span></div>' +
      '<div class="lv-focus-chips">' + chips + '</div>' +
      '<div class="lv-modes"><span class="lv-mode local">집중 ' + esc(sys.glyph + ' ' + sys.nameKo) + ' · 시간별 시각 지표</span><span class="lv-mode remote">원거리 3계 + 게이트 · 일 단위 압축 (D+' + v.day + ')</span></div>' +
      '<div class="lv-hours" role="img" aria-label="' + esc(sys.nameKo) + ' 24시간 시각 지표 — 현재 ' + hour + '시 교통 ' + va.trafficIndex + '">' + bars + '</div>' +
      '<div class="lv-hour-axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>' +
      '<div class="lv-hour-note">현재 <b>' + hour + '시</b> · 교통 지표 <b>' + va.trafficIndex + '</b> / 100 <span>절차적 시각 전용 — 경제·정본 상태 불변</span></div>';
  }
  function livingTradeHtml(v) {
    var a = v.audit;
    var sitesById = {};
    v.sites.forEach(function (s) { sitesById[s.id] = s; });
    var movesByLink = {};
    if (a) a.moves.forEach(function (m) { movesByLink[m.id] = m.quantity; });
    var statRow;
    if (a) {
      statRow = '<div class="lv-stats">' +
        lvStat('일일 생산', a.produced) + lvStat('일일 소비', a.consumed) + lvStat('교역', a.traded) +
        lvStat('부족', a.unmet, a.unmet > 0 ? 'warn' : '') + lvStat('넘침', a.overflow) + lvStat('재고 합', a.after) +
      '</div>' +
      '<div class="lv-law">수지 보존 ✓ D+' + a.day + ' — 이전 재고 ' + a.before + ' + 생산 ' + a.produced + ' = 이후 재고 ' + a.after + ' + 소비 ' + a.consumed + ' + 넘침 ' + a.overflow + ' (' + (a.before + a.produced) + ' = ' + (a.after + a.consumed + a.overflow) + ')</div>';
    } else {
      var sum0 = 0; v.sites.forEach(function (s) { sum0 += s.stock; });
      statRow = '<div class="lv-law idle">D+0 — 아직 첫 교역일 전 · 초기 재고 ' + sum0 + ' · 시간의 호흡(▶)으로 하루가 지나면 일일 원장이 시작됩니다.</div>';
    }
    var siteHtml = LIVING.siteOrder().map(function (id) {
      var info = LIVING.siteInfo(id);
      var vs = sitesById[id], sd = LIVING.siteDef(id);
      var pct = Math.round(vs.stock / vs.capacity * 100);
      var clerk = LIVING.tradeClerk(id).map(function (p) { return staffChipHtml(p, true); }).join('');
      return '<div class="lv-site' + (vs.detail === 'local-hourly' ? ' focused' : '') + '" style="--accent:' + esc(info.accent) + '">' +
        '<div class="lv-site-h"><span class="lv-glyph">' + esc(info.glyph) + '</span><b>' + esc(info.nameKo) + '</b>' +
          '<span class="lv-detail ' + (vs.detail === 'local-hourly' ? 'local' : 'remote') + '">' + (vs.detail === 'local-hourly' ? '집중 · 시간별' : '원거리 · 일 단위') + '</span>' +
          (vs.unmet > 0 ? '<span class="lv-unmet">부족 ' + vs.unmet + '</span>' : '') +
        '</div>' +
        '<div class="lv-bar-wrap"><i style="width:' + pct + '%"></i></div>' +
        '<div class="lv-site-m"><span>재고 <b>' + vs.stock + '</b> / ' + vs.capacity + '</span><span>생산 ' + sd.production + ' · 소비 ' + sd.demand + '</span><span>' + esc(LIVING.factionName(vs.owner)) + '</span></div>' +
        '<div class="lv-staff-line">교역 기록 슬롯 ' + (clerk || '—') + '</div>' +
      '</div>';
    }).join('');
    var linksById = {};
    v.links.forEach(function (l) { linksById[l.id] = l; });
    var groupsHtml = LIVING.linkGroups().map(function (g) {
      var rows = g.ids.map(function (lid) {
        var lk = linksById[lid], info = LIVING.linkInfo(lid), q = movesByLink[lid] || 0;
        var ev = !lk.open ? LIVING.routeStateAt(lid, v.day) : null;
        return '<div class="lv-route' + (lk.open ? '' : ' closed') + '">' +
          '<span class="lv-route-n">' + esc(info.label) + '</span>' +
          '<span class="lv-route-state ' + (lk.open ? 'open' : 'closed') + '">' + (lk.open ? '개통' : '차단') + '</span>' +
          '<span class="lv-route-f">' + (lk.open ? ('수송 ' + q + ' / 용량 ' + lk.capacity) : esc((ev && ev.note) || '출처 사건으로 차단됨')) + '</span>' +
        '</div>';
      }).join('');
      return '<div class="lv-route-group"><div class="lv-route-group-h">' + esc(g.label) + '</div>' + rows + '</div>';
    }).join('');
    var ro = LIVING.routeObserver().map(function (p) { return staffChipHtml(p, true); }).join('');
    var closedNow = v.links.filter(function (l) { return !l.open; }).map(function (l) {
      var ev = LIVING.routeStateAt(l.id, v.day);
      return LIVING.linkInfo(l.id).label + (ev && ev.note ? ' — ' + ev.note : '');
    });
    var routeNow = closedNow.length
      ? '<div class="lv-law closed-now">차단 중 항로 ' + closedNow.length + '개 — ' + esc(closedNow.join(' · ')) + '</div>'
      : '<div class="lv-law ok-now">모든 교역로 개통 — 차단 중인 항로 없음</div>';
    return '<div class="sec-label">① 살아 있는 성단 — 4대 항성계 교역로 자원 수지</div>' +
      statRow + routeNow +
      '<div class="lv-sites">' + siteHtml + '</div>' +
      '<div class="sec-label" style="margin-top:12px">교역로 — 차단 / 재개 상태</div>' +
      groupsHtml +
      '<div class="lv-staff-line" style="margin-top:6px">항로 관측 슬롯 ' + (ro || '—') + '</div>' +
      '<div class="lv-totals">누적 — 생산 ' + v.totals.produced + ' · 소비 ' + v.totals.consumed + ' · 교역 ' + v.totals.traded + ' · 부족 ' + v.totals.unmet + ' · 넘침 ' + v.totals.overflow + '</div>';
  }
  function livingRigHtml(v) {
    var rigId = state.living.rigId;
    if (!LIVING.rigInfo(rigId)) rigId = 'golden-shadow';
    var rv = null;
    for (var i = 0; i < v.rigs.length; i++) if (v.rigs[i].id === rigId) rv = v.rigs[i];
    var mm = LIVING.machineMeta(rigId);
    var sys = SYSTEM_MAP[(mm && mm.systemId) || 'aurelion'];
    var tabs = v.rigs.map(function (r) {
      var rmm = LIVING.machineMeta(r.id);
      var rs = SYSTEM_MAP[(rmm && rmm.systemId) || 'aurelion'];
      return '<button type="button" class="lv-rig-tab' + (r.id === rigId ? ' active' : '') + '" data-living-rig="' + esc(r.id) + '" style="--accent:' + esc(rs.palette.primary) + '">' + esc(((rmm && rmm.nameKo) || r.name).replace(/〈|〉/g, '')) + '</button>';
    }).join('');
    var wearPct = rv.wear / 100;
    var parts = rv.parts.map(function (part) { return '<span class="lv-part">' + esc(LIVING.partLabel(part)) + '</span>'; }).join('');
    var staff = LIVING.machineStaff(rigId).map(function (p) { return staffChipHtml(p, true); }).join('');
    var ownerEvents = rv.history.filter(function (h) { return h.kind === 'rig-owner'; }).length;
    var histRows = rv.history.slice(-60).reverse().map(function (h) {
      var isSrc = h.origin === 'source';
      var note = LIVING.historyNote(rigId, h);
      return '<li class="lv-ev ' + (isSrc ? 'src' : 'proc') + '"><span class="lv-ev-day">D+' + h.day + '</span>' +
        '<span class="lv-ev-origin">' + (isSrc ? '고정 사건' : '가상 기록') + '</span>' +
        '<b>' + esc(LIVING.historyLabel(h)) + '</b>' + (note ? '<span class="lv-ev-note">' + esc(note) + '</span>' : '') + '</li>';
    }).join('');
    var more = rv.history.length > 60 ? '<div class="lv-ev-more">최근 60건 표시 · 전체 ' + rv.history.length + '건</div>' : '';
    var notice = state.living.notice ? '<div class="lv-notice" role="status">' + esc(state.living.notice) + '</div>' : '';
    var rd = LIVING.rigInfo(rigId);
    var srcHist = rv.history.filter(function (h) { return h.origin === 'source'; }).slice().reverse();
    var lockedHtml = '<div class="lv-locked"><span class="lv-locked-k">출처 고정 사건 — 소유권 · 위치 이력</span>' +
      '<div class="lv-locked-init">정의 초기값 — ' + esc(LIVING.factionName(rd.owner)) + ' · ' + esc(LIVING.siteInfo(rd.site).nameKo) + '</div>' +
      (srcHist.length ? srcHist.map(function (h) {
        return '<div class="lv-locked-row"><span class="lv-ev-day">D+' + h.day + '</span><b>' + esc(LIVING.historyLabel(h)) + '</b><span class="lv-locked-note">' + esc(LIVING.historyNote(rigId, h)) + '</span></div>';
      }).join('') : '<div class="lv-locked-row muted">출처 사건 없음 — 정의 초기값 유지</div>') +
    '</div>';
    return '<div class="sec-label">③ 기체 생애 기록 — 운용 · 마모 · 정비 · 부품 교체 · 이력</div>' +
      '<div class="lv-rig-tabs">' + tabs + '</div>' +
      '<div class="lv-rig" style="--accent:' + esc(sys.palette.primary) + '">' +
        '<div class="lv-rig-h"><b>' + esc((mm && mm.nameKo) || rv.name) + '</b>' +
          (mm ? '<span class="m-badge ' + (mm.canonStatus === 'draft' ? 'draft' : 'canon') + '">' + esc(mm.badge) + '</span>' : '') +
          '<span class="lv-rig-loc">' + esc(LIVING.siteInfo(rv.site).glyph + ' ' + LIVING.siteInfo(rv.site).nameKo) + ' · ' + esc(LIVING.factionName(rv.owner)) + '</span></div>' +
        '<div class="lv-rig-stats">' +
          '<div class="lv-rig-stat"><span>운용 시간</span><b>' + rv.hours + ' h</b></div>' +
          '<div class="lv-rig-stat"><span>마모</span><b>' + wearPct.toFixed(1) + '%</b></div>' +
          '<div class="lv-rig-stat"><span>생애 기록</span><b>' + rv.history.length + ' 건</b></div>' +
          '<div class="lv-rig-stat"><span>소유권 변경</span><b>' + ownerEvents + ' 건</b></div>' +
        '</div>' +
        '<div class="lv-bar-wrap wear"><i style="width:' + Math.min(100, Math.round(rv.wear / 100)) + '%"></i></div>' +
        '<div class="lv-parts">' + parts + '</div>' +
        '<div class="lv-staff-line">정비·관측 슬롯 ' + (staff || '—') + '</div>' +
        '<div class="lv-rig-actions">' +
          '<button type="button" class="qnav lv-act" data-living-act="operate">운용 8시간 기록</button>' +
          '<button type="button" class="qnav lv-act" data-living-act="repair">정비 −4.0% 기록</button>' +
          '<button type="button" class="qnav lv-act" data-living-act="replace-part">부품 교체 기록</button>' +
        '</div>' +
        notice +
        '<div class="lv-owner-line">현재 — 소유 <b>' + esc(LIVING.factionName(rv.owner)) + '</b> · 위치 <b>' + esc(LIVING.siteInfo(rv.site).nameKo) + '</b> · 출처 고정 사건 ' + ownerEvents + '건</div>' +
        lockedHtml +
        '<ul class="lv-timeline">' + histRows + '</ul>' + more +
      '</div>' +
      '<p class="art-note" style="margin-top:6px">출처 표기 — <b>고정 사건</b>: 정본 출처(관계도·기체 도감)와 비정본 시뮬레이션 사건이 결정한 위치/소유권 이동 · <b>가상 기록</b>: 절차적 운용·정비·부품 교체(자동 관측 운용 최대 ' + LIVING.AUTO_LOG_CAP + '건 + 수동 기록). <b>⑤ 기록</b>으로 봉인하면 이 생애 기록과 교역 원장이 함께 저장되고, 카드의 <b>복원</b>으로 출처 사건과 기록을 재생해 같은 상태를 되돌립니다.</p>';
  }

  /* ══════════════════════════════════════════════════════════════════
   * 13. 선택(select) — 카메라 플라이 + 드로어 + 라이트 상태
   * ══════════════════════════════════════════════════════════════════ */
  function updateSceneMood() {
    var focused = focusSystemId();
    Object.keys(gateLanes).forEach(function (id) {
      gateLanes[id].mat.uniforms.uActive.value = (id === focused) ? 1 : (focused ? 0.15 : 0.35);
    });
  }

  /* 클로즈업 화보 모드 — 궤도선·프레임·다른 항성계·항로를 숨겨 행성과 고리에 집중 */
  function setCloseUp(on) {
    state.closeUp = !!on;
    document.body.classList.toggle('closeup', !!on);
    orbitDecor.forEach(function (o) { o.visible = !on; });
    laneList.forEach(function (L) { L.mesh.visible = !on; });
    Object.keys(starVisuals).forEach(function (id) {
      starVisuals[id].forEach(function (o) { o.visible = !on; });
    });
    beaconList.forEach(function (b) { if (b.root) b.root.visible = !on; });
    Object.keys(sysRefs).forEach(function (id) {
      sysRefs[id].group.visible = !on || id === state.mode;
      sysRefs[id].planets.forEach(function (pl) {
        pl.holder.visible = !on || (id === state.mode && !!pl.primary);
      });
    });
    updateHangarCta();
  }

  function select(key, opts) {
    opts = opts || {};
    if (state.closeUp) setCloseUp(false);
    if (key === 'relations') { state.mode = 'relations'; }
    else if (key === 'episode') { state.mode = 'episode'; }
    else if (key === 'machines') { state.mode = 'machines'; }
    else if (key === 'living') { state.mode = 'living'; }
    else if (SYSTEM_MAP[key]) { state.mode = key; state.living.focus = key; if (state.drawer.charId && CHAR_MAP[state.drawer.charId].systemId !== key) state.drawer.charId = null; }
    else { state.mode = 'overview'; }

    setActivePill(key);
    updateSceneMood();
    if (!state.observe.active) flyToMode(opts.duration != null ? opts.duration : 0.7);

    if (key === 'relations') { state.drawer.relNode = state.drawer.relNode || 'serena'; renderRelations(); }
    else if (key === 'episode') { renderEpisode(); }
    else if (key === 'machines') { renderMachines(); }
    else if (key === 'living') { renderLiving(); }
    else if (SYSTEM_MAP[key]) { renderSystem(SYSTEM_MAP[key]); }
    else { renderOverview(); }
    if (state.observe.active) applyObserveGoal(false);
    updateHangarCta();
  }

  /* ══════════════════════════════════════════════════════════════════
   * 13.5 격납고 진입 · 복귀 — 대기권 글로우 전환 + 원래 카메라·배속 보존
   * ══════════════════════════════════════════════════════════════════ */
  function hangarBayForMode() { return state.mode === 'selene' ? 'selene' : 'aurelion'; }
  function updateHangarCta() {
    var bay = hangarBayForMode();
    var eligible = (state.mode === 'aurelion' || state.mode === 'selene');
    document.body.classList.toggle('enter-ready', !!HANGAR && eligible && state.hangar.phase === 'idle' && !state.closeUp);
    var btn = document.getElementById('enterHangar');
    if (btn) {
      var isSel = bay === 'selene';
      btn.setAttribute('aria-label', isSel ? '셀레네 행성 진입 — 격납고 2호기' : '아우렐리온 행성 진입 — 격납고 1호기');
      btn.classList.toggle('selene', isSel);
      var bEl = document.getElementById('enterHangarB');
      var iEl = document.getElementById('enterHangarI');
      if (bEl) bEl.textContent = isSel ? '행성 진입 · 격납고 2호기' : '행성 진입 · 격납고 1호기';
      if (iEl) iEl.textContent = isSel ? '셀레네 · 2호기 〈백은의 새벽〉' : '아우렐리온 · 1호기 〈황금의 그림자〉';
    }
  }
  function descentFxEl() { return document.getElementById('descentFx'); }

  function enterHangar(bayArg) {
    if (!HANGAR || state.hangar.phase !== 'idle') return false;
    var bay = (bayArg === 'selene' || bayArg === 'aurelion') ? bayArg : hangarBayForMode();
    if (state.closeUp) setCloseUp(false);
    if (state.observe.active) stopObserve();
    if (state.mode !== bay) select(bay, { duration: 0 });
    closeDrawer();
    var planetPos = new THREE.Vector3();
    if (primaryPlanets[bay]) primaryPlanets[bay].getWorldPosition(planetPos);
    else planetPos.fromArray(SYSTEM_MAP[bay].scene.pos);
    state.hangar.saved = {
      theta: cam.theta, pitch: cam.pitch, dist: cam.dist, target: cam.target.clone(),
      gTheta: goal.theta, gPitch: goal.pitch, gDist: goal.dist, gTarget: goal.target.clone(),
      shiftX: shift.x, shiftY: shift.y
    };
    state.hangar.bay = bay;
    state.hangar.phase = 'descend';
    state.hangar.t0 = performance.now();
    document.body.classList.add('descending');
    document.body.classList.remove('enter-ready');
    var fx = descentFxEl(); if (fx) { fx.classList.remove('out', 'fast'); fx.classList.toggle('selene', bay === 'selene'); fx.classList.add('on'); }
    var toTheta = Math.atan2(-planetPos.x, -planetPos.z) + 0.55;
    if (!isFinite(toTheta)) toTheta = cam.theta;
    var toDist = isMobile() ? 6.0 : 5.0;
    tween = {
      t: 0, dur: HANGAR_DESCENT_MS / 1000,
      from: { target: cam.target.clone(), theta: cam.theta, pitch: cam.pitch, dist: cam.dist },
      to: { target: planetPos.clone(), theta: cam.theta + wrapAngle(toTheta - cam.theta), pitch: 0.14, dist: toDist }
    };
    goal.target.copy(planetPos); goal.theta = tween.to.theta; goal.pitch = 0.14; goal.dist = toDist;
    return true;
  }

  function beginHangarScene() {
    state.hangar.phase = 'hangar';
    document.body.classList.remove('descending');
    document.body.classList.add('hangar-on');
    if (HANGAR) HANGAR.enter(state.hangar.bay || 'aurelion');
    if (IMM) { try { IMM.onHangarEnter(state.hangar.bay || 'aurelion'); } catch (e) { immersionErr = String(e && e.message || e); } }
    var fx = descentFxEl(); if (fx) { fx.classList.remove('on', 'fast'); fx.classList.add('out'); }
  }

  function exitHangar() {
    if (state.hangar.phase !== 'hangar') return false;
    state.hangar.phase = 'ascend';
    state.hangar.t0 = performance.now();
    var fx = descentFxEl(); if (fx) { fx.classList.remove('out'); fx.classList.add('on', 'fast'); }
    return true;
  }

  function finishExitHangar() {
    var s = state.hangar.saved;
    if (HANGAR) HANGAR.leave();
    document.body.classList.remove('hangar-on');
    if (s) {
      cam.theta = s.theta; cam.pitch = s.pitch; cam.dist = s.dist; cam.target.copy(s.target);
      goal.theta = s.gTheta; goal.pitch = s.gPitch; goal.dist = s.gDist; goal.target.copy(s.gTarget);
      shift.x = s.shiftX; shift.y = s.shiftY; shift.tx = s.shiftX; shift.ty = s.shiftY;
      applyViewOffset();
    }
    tween = null;
    state.hangar.phase = 'idle';
    state.hangar.saved = null;
    state.hangar.bay = null;
    var fx = descentFxEl(); if (fx) { fx.classList.remove('on', 'fast'); fx.classList.remove('selene'); fx.classList.add('out'); }
    updateSceneMood();
    updateLabels();
    updateHangarCta();
    if (IMM) { try { IMM.onHangarExit(); } catch (e) { immersionErr = String(e && e.message || e); } }
  }

  /* ══════════════════════════════════════════════════════════════════
   * 14. 리사이즈 · 초기화 · 애니메이션 루프
   * ══════════════════════════════════════════════════════════════════ */
  function onResize() {
    size.w = window.innerWidth; size.h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size.w, size.h, false);
    camera.aspect = size.w / size.h;
    camera.updateProjectionMatrix();
    starMats.forEach(function (m) { m.uniforms.uPixelRatio.value = renderer.getPixelRatio(); });
    if (gateDustMat) gateDustMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    if (!tween) flyToMode(0);
    computeShiftGoal();
  }
  var resizeRaf = null;
  window.addEventListener('resize', function () {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(onResize);
  });
  window.addEventListener('orientationchange', function () { setTimeout(onResize, 250); });

  var frames = 0, elapsed = 0, lastTs = performance.now();
  var qs = new URLSearchParams(location.search);
  var prevCam = { theta: cam.theta, pitch: cam.pitch, dist: cam.dist };
  var lastClockTick = 0;
  var lastLivingTick = 0;
  var _ringV = new THREE.Vector3(), _ringN = new THREE.Vector3(), _ringQ = new THREE.Quaternion();

  function animate(now) {
    requestAnimationFrame(animate);
    var rawDt = Math.max(0.001, (now - lastTs) / 1000);
    var dt = Math.min(ORBITAL.TUNING.MAX_REAL_DT, rawDt);
    lastTs = now;

    /* 격납고 — 성단 시뮬레이션을 멈추고(시간·배속·카메라 보존) 격납고 씬을 그린다 */
    if (state.hangar.phase === 'hangar' || state.hangar.phase === 'ascend') {
      if (state.hangar.phase === 'ascend' && (now - state.hangar.t0) >= HANGAR_ASCEND_MS) {
        finishExitHangar();
      } else if (HANGAR && HANGAR.isActive()) {
        var dtH = Math.min(0.25, rawDt);
        if (IMM) { try { IMM.tickHangar(dtH, now); } catch (e) { immersionErr = String(e && e.message || e); } }
        HANGAR.tick(dtH, now);
        frames++;
        return;
      }
    }
    if (state.hangar.phase === 'descend' && (now - state.hangar.t0) >= HANGAR_DESCENT_MS) {
      beginHangarScene();
    }

    elapsed += dt;

    /* ① 시간의 호흡 — 배속(⏸·1×·5×·30×)을 곱한 가상 시간 dtSim */
    var dtSim = timeFlow.tick(dt);
    var simT = timeFlow.simTime();

    /* 살아 있는 성단 — 성단일(floor)과 교역 원장·기체 생애 기록 동기화 (하루 단위) */
    var lvTarget = Math.floor(timeFlow.day());
    if (lvTarget > living.world.day) syncLiving(lvTarget);

    /* 케플러 타원 궤도 적분 (dθ/dt = h / r²) + 기체 궤도 표식 */
    for (var j = 0; j < planetOrbits.length; j++) {
      var po = planetOrbits[j];
      po.orbit.step(dtSim);
      po.pivot.rotation.y = po.orbit.alpha();
      po.holder.position.x = po.orbit.r();
    }
    for (var bi = 0; bi < beaconList.length; bi++) {
      var bc = beaconList[bi];
      bc.orbit.step(dtSim);
      bc.pivot.rotation.y = bc.orbit.alpha();
      bc.holder.position.x = bc.orbit.r();
      bc.ring.visible = !!(state.observe.active && state.observe.cur && state.observe.cur.kind === 'machine' && state.observe.cur.id === bc.id);
    }
    for (var k = 0; k < spinObjects.length; k++) {
      var s = spinObjects[k];
      if (s.axis === 'y') s.obj.rotation.y += s.speed * dtSim; else s.obj.rotation.z += s.speed * dtSim;
    }

    /* 카메라 (관측 동행 포함) */
    updateCamera(dt);

    /* 성진 관성 패럴랙스 — 카메라 각속도/줌 속도를 임계 감쇠 스프링으로 지연 */
    var dThetaCam = cam.theta - prevCam.theta;
    var dPitchCam = cam.pitch - prevCam.pitch;
    var dDistCam = cam.dist - prevCam.dist;
    prevCam.theta = cam.theta; prevCam.pitch = cam.pitch; prevCam.dist = cam.dist;
    var par = inertia.update(dt, dThetaCam, dPitchCam, dDistCam);
    for (var si = 0; si < starMats.length; si++) {
      starMats[si].uniforms.uInertia.value.set(par.x, par.y);
      starMats[si].uniforms.uZoom.value = par.z;
    }

    /* 별 · 하늘 (배경의 미세 반짝임은 실시간 기준) */
    if (skyMat) skyMat.uniforms.uTime.value = elapsed;
    for (var i = 0; i < starMats.length; i++) starMats[i].uniforms.uTime.value = elapsed;

    /* DarkEngine — 행성 · 구름 · 대기 · 항성 표면 · 게이트 시머/성진 시간(배속 simT 동기) */
    for (var pm = 0; pm < planetMats.length; pm++) planetMats[pm].uniforms.uTime.value = simT;
    for (var cm = 0; cm < cloudMats.length; cm++) cloudMats[cm].uniforms.uTime.value = simT;
    for (var am = 0; am < atmoMats.length; am++) atmoMats[am].uniforms.uTime.value = simT;
    for (var sm = 0; sm < starSurfaceMats.length; sm++) starSurfaceMats[sm].uniforms.uTime.value = simT;
    for (var gm = 0; gm < gateFxMats.length; gm++) {
      if (gateFxMats[gm].uniforms.uTime) gateFxMats[gm].uniforms.uTime.value = simT;
    }
    if (gateDustMat) gateDustMat.uniforms.uTime.value = simT;

    /* 고리 그림자 · 고리 그늘 — 행성/고리 월드 좌표·법선을 셰이더에 동기 */
    for (var rt = 0; rt < ringShadowTargets.length; rt++) {
      var rs = ringShadowTargets[rt];
      rs.ball.getWorldPosition(_ringV);
      rs.planetMat.uniforms.uCenter.value.copy(_ringV);
      rs.ringMat.uniforms.uCenter.value.copy(_ringV);
      rs.ring.getWorldQuaternion(_ringQ);
      _ringN.set(0, 0, 1).applyQuaternion(_ringQ).normalize();
      rs.planetMat.uniforms.uRingN.value.copy(_ringN);
    }

    /* 항성 호흡 — 아르카 게이트 위상 맥박에 동기화(모든 항성계 · 게이트가 같은 위상) */
    var gateA = timeFlow.gateAngle();
    W.systems.forEach(function (sys, idx) {
      var r = sysRefs[sys.id];
      var pulse = 1 + 0.045 * Math.sin(gateA + idx * 1.7);
      r.halo.scale.set(4.8 * pulse, 4.8 * pulse, 1);
      r.haloWide.scale.set(12.0 * (2 - pulse), 12.0 * (2 - pulse), 1);
    });
    /* 게이트 역회전 · 항성계에 포커스하면 게이트는 부드럽게 물러난다 */
    for (var m = 0; m < gateRefs.rings.length; m++) {
      var g = gateRefs.rings[m];
      g.rotation.y += g.userData.speed * dtSim;
    }
    var gateTargetScale = focusSystemId() ? 0.0001 : 1;
    var gs = gateRefs.group.scale.x;
    gs += (gateTargetScale - gs) * (1 - Math.exp(-dt * 7.0));
    if (Math.abs(gateTargetScale - gs) < 0.002) gs = gateTargetScale;
    gateRefs.group.scale.setScalar(gs);
    gateRefs.group.visible = gs > 0.01;
    var gp = 1 + 0.05 * Math.sin(gateA + 0.6);
    gateRefs.halo.scale.set(3.4 * gp, 3.4 * gp, 1);
    gateRefs.haloWide.scale.set(9.5 * (2 - gp), 9.5 * (2 - gp), 1);
    gateRefs.core.rotation.y += 0.25 * dtSim;

    /* 항로 광자 펄스 · 포커스 시 해당 항성계 항로만 밝게 남기고 나머지 항로는 옅게
     * uTime 은 배속이 곱해진 simT → ⸸ 정지, 30× 가속. 우물 가속/감속은 shader 의 uWell. */
    var foc = focusSystemId();
    var lk = 1 - Math.exp(-dt * 4.5);
    for (var n = 0; n < laneList.length; n++) {
      var L = laneList[n];
      L.mat.uniforms.uTime.value = simT;
      var targetOp = L.base * (foc ? (L.ownerId === foc ? 1.0 : 0.10) : 1.0);
      var curOp = L.mat.uniforms.uOpacity.value;
      L.mat.uniforms.uOpacity.value = curOp + (targetOp - curOp) * lk;
    }

    updateLabels();

    /* 성단 시계 · 각성 오버레이 UI (저빈도 갱신) */
    if (now - lastClockTick > 120) {
      lastClockTick = now;
      updateClockUi(false);
      if (awakenState.open) updateAwakenUi(false);
    }
    /* 살아 있는 성단 탭 — 열려 있을 때만 · 서명이 바뀔 때만 갱신 */
    if (now - lastLivingTick > 320) {
      lastLivingTick = now;
      if (state.drawerOpen && state.drawer.type === 'living' && livingSig() !== livingSigCache) refreshLiving();
    }

    /* 실크 베일 Verlet · 콕핏 서스펜션 스프링 (2D Canvas · 경량)
     * 내부에서 dt 를 자체 클램프(시퀀스 0.10s · 적분 누적 0.05s · 고정 스텝 1/60s) */
    CLOTH.tick(rawDt);

    /* 4대 몰입 키트 — 행성 시간대·날씨를 성단 주광·보조광·노출·성진에 반영 (광원 추가 0) */
    if (IMM) { try { IMM.tickCluster(dt); } catch (e) { immersionErr = String(e && e.message || e); } }

    renderer.render(scene, camera);
    frames++;
  }

  /* 초기 상태 */
  onResize();
  flyToMode(0);
  setActivePill('overview');
  updateSceneMood();
  updateHangarCta();
  buildGodbar();
  var enterHangarBtn = $('#enterHangar');
  if (enterHangarBtn) enterHangarBtn.addEventListener('click', function () { enterHangar(); });
  var awakenCloseBtn = $('#awakenClose');
  if (awakenCloseBtn) awakenCloseBtn.addEventListener('click', closeAwaken);
  var awakenReplayBtn = $('#awakenReplay');
  if (awakenReplayBtn) awakenReplayBtn.addEventListener('click', function () { CLOTH.replayAwaken(); updateAwakenUi(true); });
  var awakenEl = $('#awaken');
  if (awakenEl) awakenEl.addEventListener('click', function (e) { if (e.target === awakenEl) closeAwaken(); });
  var rosterCloseBtn = $('#rosterClose');
  if (rosterCloseBtn) rosterCloseBtn.addEventListener('click', closeRoster);
  var rosterEl = $('#roster');
  if (rosterEl) rosterEl.addEventListener('click', function (e) {
    if (e.target === rosterEl) { closeRoster(); return; }
    var art = e.target.closest ? e.target.closest('[data-roster-art]') : null;
    if (art) openLightbox(ROSTER_LIGHTBOX, 1);
  });
  if (qs.get('machine') && MACHINE_MAP[qs.get('machine')]) {
    openMachine(qs.get('machine'));
    if (qs.get('part')) { state.drawer.partId = qs.get('part'); renderMachineDetail(qs.get('machine')); }
    else if (qs.get('plate')) { state.drawer.machinePlate = Math.max(0, +qs.get('plate') || 0); renderMachineDetail(qs.get('machine')); }
  } else if (qs.get('view') && (SYSTEM_MAP[qs.get('view')] || qs.get('view') === 'relations' || qs.get('view') === 'machines' || qs.get('view') === 'episode' || qs.get('view') === 'living' || qs.get('view') === 'overview')) {
    select(qs.get('view'), { duration: 0 });
  }
  if (qs.get('awaken')) openAwaken(qs.get('machine') && MACHINE_MAP[qs.get('machine')] ? qs.get('machine') : currentAwakenMachine());
  requestAnimationFrame(animate);

  /* 디버그 · QA API */
  window.__arka = {
    state: state,
    select: function (k) { select(k); },
    enterHangar: function (bay) { return enterHangar(bay); },
    exitHangar: function () { return exitHangar(); },
    hangar: function () { return HANGAR ? HANGAR.stats() : null; },
    openMachine: openMachine,
    renderMachines: renderMachines,
    closeDrawer: closeDrawer,
    setTimeline: setTimeline,
    openLightbox: openLightbox,
    stats: function () {
      return {
        frames: frames, ctxLost: ctxLost, mode: state.mode, drawerOpen: state.drawerOpen,
        machineId: state.drawer.machineId, machineFilter: state.drawer.machineFilter,
        timelineIndex: state.timelineIndex, calls: renderer.info.render.calls,
        tris: renderer.info.render.triangles, points: renderer.info.render.points,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        programs: renderer.info.programs ? renderer.info.programs.length : 0,
        lights: (HANGAR && HANGAR.isActive()) ? 2 : ((keyLight ? 1 : 0) + (fillLight ? 1 : 0)), envMap: !!scene.environment,
        hangarPhase: state.hangar.phase, hangarBay: state.hangar.bay, hangarActive: !!(HANGAR && HANGAR.isActive()),
        hangar: (HANGAR && HANGAR.isActive()) ? HANGAR.stats() : null,
        theta: +cam.theta.toFixed(3), pitch: +cam.pitch.toFixed(3), dist: +cam.dist.toFixed(2),
        shiftX: +shift.x.toFixed(1), shiftY: +shift.y.toFixed(1), tweening: !!tween,
        timeScale: timeFlow.scale(), simTime: +timeFlow.simTime().toFixed(2), day: +timeFlow.day().toFixed(2),
        observe: state.observe.active, w: size.w, h: size.h
      };
    },
    project: function (id) {
      var v = id === 'gate' ? new THREE.Vector3(0, 0, 0) : sysRefs[id].starPos;
      return projectToScreen(v);
    },
    /* DarkEngine 클로즈업 검수/화보 카메라 — 대표 행성을 기준으로 낮/밤 경계선이 보이는 각도 */
    closeUpInfo: function () {
      return {
        closeUp: !!state.closeUp,
        decorVisible: orbitDecor.filter(function (o) { return o.visible; }).length,
        lanesVisible: laneList.filter(function (L) { return L.mesh.visible; }).length,
        groupsVisible: Object.keys(sysRefs).filter(function (id) { return sysRefs[id].group.visible; }),
        bodyClass: document.body.className
      };
    },
    closeUpPlanet: function (sysId, opts) {
      opts = opts || {};
      if (!SYSTEM_MAP[sysId] || !primaryPlanets[sysId]) return null;
      select(sysId, { duration: 0 });
      closeDrawer();
      var holder = primaryPlanets[sysId];
      var p = new THREE.Vector3(); holder.getWorldPosition(p);
      var starP = new THREE.Vector3().fromArray(SYSTEM_MAP[sysId].scene.pos);
      var sunDir = starP.clone().sub(p);
      var sunH = new THREE.Vector3(sunDir.x, 0, sunDir.z);
      if (sunH.lengthSq() < 1e-4) sunH.set(0, 0, 1);
      sunH.normalize();
      var ang = opts.lightAngle != null ? opts.lightAngle : 1.32;
      var side = new THREE.Vector3(-sunH.z, 0, sunH.x);
      var camH = sunH.clone().multiplyScalar(Math.cos(ang)).addScaledVector(side, Math.sin(ang)).normalize();
      var theta = Math.atan2(camH.x, camH.z);
      var pitch = opts.pitch != null ? opts.pitch : 0.54;
      var dist = opts.dist != null ? opts.dist : 6.5;
      goal.target.copy(p); cam.target.copy(p);
      goal.theta = cam.theta = theta; goal.pitch = cam.pitch = pitch; goal.dist = cam.dist = dist;
      tween = null;
      shift.tx = 0; shift.ty = 0; shift.x = 0; shift.y = 0; applyViewOffset();
      state.observe.active = false;
      setCloseUp(true);
      return { x: p.x, y: p.y, z: p.z, theta: theta, pitch: pitch, dist: dist };
    },
    /* ── 신의 버튼 5종 · 물리 QA API ── */
    setTimeScale: function (i) { timeFlow.setScaleIdx(i); updateGodbar(); updateClockUi(true); return timeFlow.snapshot(); },
    cycleTime: function () { timeFlow.cycleScale(); updateGodbar(); updateClockUi(true); return timeFlow.snapshot(); },
    whisper: function (sysId) { return triggerWhisper(sysId); },
    clearWhispers: function () { state.whispers = []; updateGodbar(); },
    toggleObserve: function () { toggleObserve(); return { active: state.observe.active, target: state.observe.cur ? state.observe.cur.label : null }; },
    openAwaken: openAwaken,
    closeAwaken: closeAwaken,
    replayAwaken: function () { CLOTH.replayAwaken(); },
    sealChronicle: sealChronicle,
    openChronicles: renderChronicles,
    deleteChronicle: deleteChronicle,
    restoreChronicle: restoreChronicle,
    openRoster: openRoster,
    closeRoster: closeRoster,
    /* ── 살아 있는 성단 (Living World v1) QA API ── */
    livingState: function () {
      var c = timeFlow.clock();
      return {
        day: living.world.day, logCount: living.logCount, focus: (state.living.focus && SYSTEM_MAP[state.living.focus]) ? state.living.focus : 'aurelion',
        rigId: state.living.rigId, notice: state.living.notice, definitionId: living.world.definitionId,
        contractVersion: LIVING_CORE.VERSION, clock: c.label, hour: livingHour(), timeLabel: timeFlow.label()
      };
    },
    livingView: function (focus, hour) {
      var f = focus === undefined ? ((state.living.focus && SYSTEM_MAP[state.living.focus]) ? state.living.focus : 'aurelion') : focus;
      return living.world.view(f, hour === undefined ? livingHour() : hour);
    },
    livingAdvance: function (days) {
      var n = Number(days) || 0;
      timeFlow.setDay(Math.floor(timeFlow.day()) + n);
      syncLiving(Math.floor(timeFlow.day()));
      livingSigCache = '';
      refreshLiving();
      return { worldDay: living.world.day, logCount: living.logCount, timeDay: timeFlow.day(), clock: timeFlow.clock().label };
    },
    livingFocus: function (sysId) { if (SYSTEM_MAP[sysId]) state.living.focus = sysId; livingSigCache = ''; refreshLiving(); return state.living.focus; },
    livingRig: function (rigId) { if (LIVING.rigInfo(rigId)) state.living.rigId = rigId; livingSigCache = ''; refreshLiving(); return state.living.rigId; },
    livingService: function (kind, rigId) { return livingService(kind, rigId); },
    livingVerify: function () { return LIVING.verify(); },
    livingAutoCap: LIVING.AUTO_LOG_CAP,
    verifyKepler: function () {
      var out = planetOrbits.map(function (po) {
        var v = ORBITAL.verifyKepler(po.spec);
        v.systemId = po.systemId; v.name = po.name; v.resonance = po.resonance;
        return v;
      });
      var pass = out.every(function (x) { return x.pass; });
      var maxPeriod = 0, maxFlux = 0, maxAna = 0;
      out.forEach(function (x) {
        maxPeriod = Math.max(maxPeriod, x.periodRelErr);
        maxFlux = Math.max(maxFlux, x.arealFluxVar);
        maxAna = Math.max(maxAna, x.analyticMaxThetaErr);
      });
      return { count: out.length, pass: pass, maxPeriodRelErr: maxPeriod, maxArealFluxVar: maxFlux, maxAnalyticThetaErr: maxAna, orbits: out };
    },
    physics: function () {
      return {
        time: timeFlow.snapshot(),
        inertia: inertia.state(),
        lanes: {
          gateSpeedAtGate: +ORBITAL.laneSpeedFactor(0, ORBITAL.TUNING.LANE_WELL_GATE).toFixed(3),
          gateSpeedMid: +ORBITAL.laneSpeedFactor(0.5, ORBITAL.TUNING.LANE_WELL_GATE).toFixed(3),
          gateSpeedEnd: +ORBITAL.laneSpeedFactor(1, ORBITAL.TUNING.LANE_WELL_GATE).toFixed(3),
          ringWell: ORBITAL.TUNING.LANE_WELL_RING
        },
        orbits: planetOrbits.map(function (po) {
          return {
            systemId: po.systemId, name: po.name, a: po.orbit.a, e: po.orbit.e, period: po.orbit.period,
            resonance: po.resonance, theta: +po.orbit.theta().toFixed(4), r: +po.orbit.r().toFixed(4), substeps: po.orbit.substepsLast()
          };
        }),
        beacons: beaconList.map(function (b) { return { id: b.id, a: b.orbit.a, e: b.orbit.e, period: b.orbit.period, resonance: b.resonance }; }),
        cloth: CLOTH.stats(),
        observe: { active: state.observe.active, target: state.observe.cur ? state.observe.cur.label : null },
        whispers: state.whispers.length,
        awakenOpen: awakenState.open,
        chronicles: state.chronicles.length
      };
    },
    godText: function () {
      return {
        clockY: ($('#godClockY') || {}).textContent || '', clockD: ($('#godClockD') || {}).textContent || '',
        timeLabel: ($('#godbar [data-god="time"] .gb-lb') || {}).textContent || '',
        whisperCount: ($('#godbar .gb-count') || {}).textContent || '',
        observeActive: !!($('#godbar [data-god="observe"]') && $('#godbar [data-god="observe"]').classList.contains('active')),
        toastOn: !!($('#wtoast') && $('#wtoast').classList.contains('on'))
      };
    },
    /* 몰입 키트 오류 확인용 */
    immersionError: function () { return immersionErr; }
  };

  /* ── 4대 몰입 키트 브리지 연결 (비동기 ES 모듈 4종 로드 후 UI·사운드·날씨·연대기 초기화) ── */
  if (IMM && IMM.bind) {
    IMM.bind({
      mode: function () { return state.mode; },
      timeScaleIdx: function () { return timeFlow.scaleIdx(); },
      timeScale: function () { return timeFlow.scale(); },
      day: function () { return timeFlow.day(); },
      clock: function () { return timeFlow.clock(); },
      hangarPhase: function () { return state.hangar.phase; },
      hangarBay: function () { return state.hangar.bay; },
      isHangarActive: function () { return !!(HANGAR && HANGAR.isActive()); },
      getHangar: function () { return HANGAR; },
      canvas: function () { return canvas; },
      renderOnce: function () {
        if (state.hangar.phase === 'hangar' && HANGAR && HANGAR.isActive()) {
          var d = HANGAR.dbg(); if (d && d.renderer) d.renderer.render(d.scene, d.cam);
        } else { renderer.render(scene, camera); }
      },
      livingRig: function (rigId) { try { return living.world.rigState(rigId); } catch (e) { return null; } },
      timeline: function () { return W.timeline || []; },
      clusterRefs: function () {
        return { keyLight: keyLight, fillLight: fillLight, renderer: renderer, gateDustMat: gateDustMat };
      },
      closeDrawer: function () { closeDrawer(); },
      openRecords: function () { renderChronicles(); },
      logImmersionError: function (m) { immersionErr = String(m || ''); }
    });
  }
})();
