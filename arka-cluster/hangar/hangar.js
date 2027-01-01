/* 《아르카 성단》 격납고 — 아우렐리온 · Hangar Bay 01
 * 1호기 〈황금의 그림자〉 실물 .glb(v4.3 경량 절단본) + 대검 v4.1 + 천문 광배(3D 베벨 아치 · 헤어라인 동심 링 6겹 · 오라 0.14)
 * + 2톤 실크 날개천(바깥 펄 아이보리 / 안쪽 허니골드 · 5겹 오간자) + 아이언맨식 파츠 조립/분해 + 흉부 해치 좌우 2분할 슬라이드 개방(1안)
 *
 * 독립 모듈(arka-cluster/hangar/hangar.js) · THREE r147 로컬 사본(vendor/three.min.js · vendor/GLTFLoader.js)
 * app.js 가 렌더러·진입/복귀 전환을 맡고, 이 모듈은 격납고 씬·HUD·조립 상태만 다룬다.
 * 격리: 이 파일은 arka-cluster/ 밖의 어떤 화면·데이터도 참조하지 않는다.
 */
(function () {
  'use strict';
  var THREE = window.THREE;

  /* ══════════════════════════════════════════════════════════════════════════
   * 0. 에셋 경로 — 1호기 모델 핫스왑은 아래 두 줄만 바꾸면 된다
   * ══════════════════════════════════════════════════════════════════════════ */
  var CONFIG = {
    BODY: 'models/golden_shadow_body_v4_3_hatch_sliced.glb',
    SWORD: 'models/golden_shadow_sword_v4_1.glb',
    COCKPIT: 'models/golden_shadow_cockpit_v2.glb',
    BACKDROP_BASE: 'art/aurelion/',
    BACKDROPS: { hangar: null, palace: 'palace.webp', city: 'city.webp', landscape: 'landscape.webp' }
  };

  /* 조립 파라미터 (미터 · 모델 좌표계: 높이 19.0 · minY 0 · 정면 +Z · 캐릭터 왼쪽 +X) */
  var P = {
    sword: { socket: [-3.52, 0.62], scale: 0.500, yawDeg: -14.0, tiltDeg: 0.0 },
    halo: { centre: [0.0, 16.55, -1.78], R: 2.42, px2m: 0.005498, slim: 0.62, auraOpacity: 0.14, auraSigma: 0.46 },
    hatch: { stroke: 1.06 },
    explode: { sword: [-6.4, 2.4, 2.4], halo: [0.0, 3.6, -5.8], veil: [0.0, 1.6, -5.6] },
    seqDur: 9.8
  };

  var PART_LIST = ['shell', 'hatch', 'rails', 'cockpit', 'sword', 'halo', 'veil'];
  var PARTS_META = {
    shell: {
      label: '몸체', title: '몸체 · 외피 (정본 1호기 v4.3)', code: 'ARKA-BP-001 · 1호기 〈황금의 그림자〉',
      mat: '도자기 아이보리 + 샴페인 골드 세공 · 클리어코트 0.35 · 금박 문장 데칼(3072²)',
      note: '전고 19.0 m · 166,797 tri · 흉부 개구부(폭 1.94 m · y 12.28~15.06 m) 절단면 포함. 2인승 해치 절단본(v4.3).'
    },
    hatch: {
      label: '흉부 해치', title: '흉부 해치 — 좌우 2분할 슬라이드 (1안)', code: 'ARKA-BP-002 · chest_hatch_open',
      mat: '다크 티타늄 내피 0.20 m + 세라믹 외피 · 도금 림 0.24 m',
      note: 'slide_axis [±1, 0, 0] · 스트로크 1.06 m/매 · L↔R 중앙 이음매 Δ0.000 m. 열면 유압 레일·2인승 콕핏·앰버 홀로그램 링이 드러난다.'
    },
    rails: {
      label: '유압 레일', title: '유압 슬라이드 레일 — 2단', code: 'ARKA-BP-002 · hydraulic_rails',
      mat: '강재 빔 · 크롬 마모 스트립 · 청동 실린더 · 크롬 피스톤 로드',
      note: 'y 14.10 m(상단) / 12.98 m(하단) · z 0.64 m. 레일은 해치 개구부 안쪽에만 자리한다.'
    },
    cockpit: {
      label: '콕핏', title: '2인승 콕핏 v2 — 별의 기사 1.78 m + 별의 신부 1.65 m', code: 'ARKA-BP-002 · cockpit_v2 GLB (48,338 tris)',
      mat: '퀼팅 레더 시트 · 샴페인 파이핑 · 타이타늄 셸 · 4점식 하네스 · 브레이드 구리/앰버 케이블 · HUD 2048×640 · 앰버 홀로그램 링/자이로',
      note: '해치 개방(open > 0.02)에서 v1 좌석 6메시 대신 표시 · 오프셋 0 · 스케일 1(몸체 월드 좌표) · 홀로 3종 가산 + HUD/홀로 toneMapped=false.'
    },
    sword: {
      label: '대검', title: '대검 — 오른손 소켓 · 수직(tilt 0°)', code: '1호기 v4.1 대검 · 경량 4.94 MiB',
      mat: '은빛 강철 칼날 · 샴페인 골드 가드/그립',
      note: '소켓 (x −3.52, z 0.62) · yaw −14° · tilt 0° · scale 0.50 → 9.50 m, 칼끝 y=0 · 손가락이 폼멜 칼라를 감싼다.'
    },
    halo: {
      label: '광배', title: '천문 광배 — 3D 베벨 아치 + 헤어라인 동심 링 6겹', code: 'ARKA-BP-001 · halo',
      mat: '샴페인 골드 브러시드 메탈 · 4성 맹글 · 소프트 오라 0.14',
      note: '중심 (0, 16.55, −1.78) · R 2.42 m · 아치 두께 프로파일(±170°) + 동심 헤어라인 6겹.'
    },
    veil: {
      label: '실크 베일', title: '2톤 실크 날개천 — 5겹 오간자 페탈', code: 'ARKA-BP-001 · veil',
      mat: '바깥 펄 아이보리 / 안쪽 허니골드 · 오간자 셰이더(transmission 0)',
      note: 'Verlet 1회 정착 + 실시간 바람 셰이더 · 4항 프레넬 광택 · 직조 마이크로 위브 · 알파 상한 0.84.'
    }
  };

  /* ══════════════════════════════════════════════════════════════════════════
   * 1. 상태
   * ══════════════════════════════════════════════════════════════════════════ */
  var renderer = null, canvas = null, inited = false;
  var hScene = null, hCam = null, root = null;
  var gBody = null, gSwordPivot = null, gHalo = null, gVeil = null, gVeilInner = null;
  var gCockpitV2 = null, ckFlanges = null, ckHolos = [], ckGyros = [], v1CockpitMeshes = [];
  var V1_CK_MATS = { Cockpit_Seat_Cushion: 1, Cockpit_Trim_Champagne: 1, Cockpit_Trim_Amber: 1, Cockpit_Holo_Amber: 1, Cockpit_Chamber_Titanium: 1, Cockpit_Frame_Gunmetal: 1 };
  var nodes = { shell: null, doorL: null, doorR: null, rails: null, cockpit: null, doorLAxis: 1, doorRAxis: -1 };
  var pickables = [];
  var partMats = {};
  var goldMat = null, goldStarMat = null, goldHairMat = null, haloGoldMats = [];
  var auraMat = null, veilMats = [], cockpitGlow = null, dockFlash = null;
  var backdropMesh = null, backdropMat = null, backdropTex = {}, backdropLoader = null;
  var bodyGltf = null, swordGltf = null, cockpitGltf = null;

  var S = {
    active: false, ready: false, loading: false, loadError: null, loadPct: 0,
    explode: 0, explodeTarget: 0,
    hatch: 0, hatchTarget: 0, hatchManual: null,
    seq: { playing: false, t: 0, dur: P.seqDur },
    parts: { shell: true, hatch: true, rails: true, cockpit: true, sword: true, halo: true, veil: true },
    selected: null, backdrop: 'hangar',
    view: { theta: 0.44, pitch: 0.075, dist: 45, tx: 0, ty: 10.6, tz: 0 },
    goal: { theta: 0.44, pitch: 0.075, dist: 45, tx: 0, ty: 10.6, tz: 0 },
    time: 0, unavailableUntil: 0, prewarmStep: 4, partsLoaded: false
  };

  var el = {};
  function $(s) { return document.querySelector(s); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function easeInOut(t) { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { t = clamp01(t); return 1 - Math.pow(1 - t, 3); }
  function sstep(a, b, x) { var t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 2. 격납고 환경 (PMREM 스튜디오 · 실광원 2 + 환경맵 = 성단과 같은 예산)
   * ══════════════════════════════════════════════════════════════════════════ */
  function buildStudioEnv() {
    var s = new THREE.Scene();
    var geo = new THREE.BoxGeometry(1, 1, 1);
    function add(hex, pos, scale, inten) {
      var col = new THREE.Color(hex).multiplyScalar(inten);
      var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(pos[0], pos[1], pos[2]); m.scale.set(scale[0], scale[1], scale[2]); s.add(m); return m;
    }
    var room = new THREE.Mesh(new THREE.BoxGeometry(60, 60, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.020, 0.024, 0.034), side: THREE.BackSide }));
    s.add(room);
    add(0xffffff, [0, 16, 0], [30, 0.4, 30], 1.30);       // top softbox
    add(0xc4d4ff, [-17, 5, 4], [0.4, 20, 20], 0.58);      // left cool
    add(0xffd7a4, [17, 5, 4], [0.4, 20, 20], 0.95);       // right warm
    add(0xffffff, [0, 8, 19], [30, 22, 0.4], 0.20);       // front fill
    add(0xffe9cc, [0, 8, -19], [30, 22, 0.4], 1.20);      // back rim
    add(0x2c313c, [0, -9, 0], [34, 0.4, 34], 0.30);       // floor bounce
    var pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    var rt = pm.fromScene(s, 0.035);
    pm.dispose();
    return rt.texture;
  }

  function makeDeckTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 512;
    var g = c.getContext('2d');
    var rnd = mulberry32(20270102);
    g.fillStyle = '#191d25'; g.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 2600; i++) {
      var x = rnd() * 512, y = rnd() * 512;
      g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,255,255' : '0,0,0') + ',' + (rnd() * 0.05).toFixed(3) + ')';
      g.fillRect(x, y, 1 + rnd() * 24, 1);
    }
    g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 3;
    for (var k = 0; k <= 512; k += 128) {
      g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.stroke();
      g.beginPath(); g.moveTo(0, k); g.lineTo(512, k); g.stroke();
    }
    g.strokeStyle = 'rgba(150,170,200,.15)'; g.lineWidth = 1;
    for (var k2 = 3; k2 <= 512; k2 += 128) {
      g.beginPath(); g.moveTo(k2, 0); g.lineTo(k2, 512); g.stroke();
      g.beginPath(); g.moveTo(0, k2); g.lineTo(512, k2); g.stroke();
    }
    g.fillStyle = 'rgba(190,205,230,.32)';
    var rv = [[14, 14], [114, 14], [14, 114], [114, 114]];
    for (var py = 0; py < 4; py++) for (var px = 0; px < 4; px++) {
      for (var r = 0; r < 4; r++) {
        g.beginPath(); g.arc(px * 128 + rv[r][0], py * 128 + rv[r][1], 2.2, 0, 6.2832); g.fill();
      }
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(22, 22); t.anisotropy = 4; t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function glowTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0.0, 'rgba(255,255,255,1)'); rg.addColorStop(0.12, 'rgba(255,255,255,.82)');
    rg.addColorStop(0.30, 'rgba(255,255,255,.32)'); rg.addColorStop(0.56, 'rgba(255,255,255,.10)');
    rg.addColorStop(0.82, 'rgba(255,255,255,.02)'); rg.addColorStop(1.0, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    var t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
  }
  var GLOW_TEX = null;
  function makeGlowSprite(hex, scale, opacity) {
    if (!GLOW_TEX) GLOW_TEX = glowTexture();
    var m = new THREE.SpriteMaterial({ map: GLOW_TEX, color: new THREE.Color(hex), transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var s = new THREE.Sprite(m); s.scale.set(scale, scale, 1); return s;
  }

  var SHAFT_VS = [
    'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
    'void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }'
  ].join('\n');
  var SHAFT_FS = [
    'uniform vec3 uColor; uniform float uOpacity;',
    'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
    'void main(){',
    '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
    '  float facing = pow(clamp(abs(dot(N, V)), 0.0, 1.0), 1.7);',
    '  float fall = pow(clamp(vUv.y, 0.0, 1.0), 1.55);',
    '  float a = uOpacity * fall * facing;',
    '  gl_FragColor = vec4(uColor * a, 1.0);',
    '}'
  ].join('\n');

  var BACKDROP_VS = [
    'varying vec2 vUv;',
    'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  ].join('\n');
  var BACKDROP_FS = [
    'uniform sampler2D uMap; uniform vec3 uTint; uniform float uShift, uArt, uBlur;',
    'varying vec2 vUv;',
    'void main(){',
    '  vec3 c;',
    '  if (uArt > 0.5) {',
    '    /* MUSE 원화 배경 — brightness 0.35~0.42 + 소프트 DOF 블러 */',
    '    vec2 uv = vec2(clamp(vUv.x + uShift, 0.001, 0.999), clamp(vUv.y, 0.001, 0.999));',
    '    vec2 px = vec2(0.0014 + 0.0028 * uBlur, 0.0014 + 0.0028 * uBlur);',
    '    c  = texture2D(uMap, uv).rgb * 0.28;',
    '    c += texture2D(uMap, uv + vec2(px.x, 0.0)).rgb * 0.12;',
    '    c += texture2D(uMap, uv - vec2(px.x, 0.0)).rgb * 0.12;',
    '    c += texture2D(uMap, uv + vec2(0.0, px.y)).rgb * 0.12;',
    '    c += texture2D(uMap, uv - vec2(0.0, px.y)).rgb * 0.12;',
    '    c += texture2D(uMap, uv + px * 0.72).rgb * 0.06;',
    '    c += texture2D(uMap, uv - px * 0.72).rgb * 0.06;',
    '    c += texture2D(uMap, uv + vec2(px.x, -px.y) * 0.72).rgb * 0.06;',
    '    c += texture2D(uMap, uv + vec2(-px.x, px.y) * 0.72).rgb * 0.06;',
    '    c *= uTint;',
    '  } else {',
    '    /* 격납고 기본 — 어두운 흑요석 성단 역광 + 은은한 골드 림라이트 */',
    '    vec2 p = vUv - vec2(0.5, 0.44);',
    '    float r = length(p);',
    '    vec3 d0 = vec3(0.008, 0.012, 0.028);',
    '    vec3 d1 = vec3(0.060, 0.046, 0.028);',
    '    c = mix(d1, d0, smoothstep(0.04, 0.60, r));',
    '    float sp = 0.0;',
    '    {',
    '      vec2 gp = vUv * 150.0;',
    '      vec2 cell = floor(gp);',
    '      vec2 f = fract(gp) - 0.5;',
    '      float h1 = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);',
    '      float h2 = fract(sin(dot(cell, vec2(39.346, 11.135))) * 24634.6345);',
    '      float h3 = fract(sin(dot(cell, vec2(73.156, 52.235))) * 15423.1234);',
    '      vec2 off = (vec2(h2, h3) - 0.5) * 0.55;',
    '      float dd = length(f - off);',
    '      float tw = 0.55 + 0.45 * sin(h2 * 41.0);',
    '      sp = smoothstep(0.15, 0.02, dd) * step(0.87, h1) * tw;',
    '    }',
    '    c += vec3(0.92, 0.84, 0.62) * sp * 0.50 * smoothstep(0.06, 0.55, r);',
    '    float rim = exp(-pow((vUv.y - 0.36) / 0.045, 2.0)) * exp(-pow(p.x / 0.36, 2.0));',
    '    c += vec3(0.36, 0.26, 0.13) * rim * 0.60;',
    '  }',
    '  /* 부드러운 radial 비네트 — 포털 가장자리로 갈수록 어둠으로 잠김 */',
    '  float vg = smoothstep(0.72, 0.26, length(vUv - 0.5));',
    '  c *= mix(0.20, 1.0, vg);',
    '  float mx = smoothstep(0.0, 0.10, vUv.x) * smoothstep(1.0, 0.90, vUv.x);',
    '  float my = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);',
    '  gl_FragColor = vec4(c, mx * my);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  function buildBay() {
    var bay = new THREE.Group();
    bay.name = 'hangar_bay';

    var deckMat = new THREE.MeshStandardMaterial({ map: makeDeckTexture(), color: 0x7c828c, metalness: 0.66, roughness: 0.56, envMapIntensity: 0.40 });
    var deck = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), deckMat);
    deck.rotation.x = -Math.PI / 2; deck.position.y = -0.62;
    bay.add(deck);

    var obsMat = new THREE.MeshStandardMaterial({ color: lin('#10141b'), metalness: 0.82, roughness: 0.32, envMapIntensity: 0.78 });
    var plat = new THREE.Mesh(new THREE.CylinderGeometry(15.4, 16.4, 0.62, 72), obsMat);
    plat.position.y = -0.31; bay.add(plat);

    var steelMat = new THREE.MeshStandardMaterial({ color: lin('#242a33'), metalness: 0.9, roughness: 0.38, envMapIntensity: 0.82 });
    var wallMat = new THREE.MeshStandardMaterial({ color: lin('#06080c'), metalness: 0.55, roughness: 0.72, envMapIntensity: 0.32, side: THREE.DoubleSide });
    var trimMat = new THREE.MeshStandardMaterial({ color: lin('#c9a35c'), metalness: 0.97, roughness: 0.27, envMapIntensity: 1.25 });
    var amberBasic = new THREE.MeshBasicMaterial({ color: 0xffd28c, toneMapped: false, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    var amberSoft = new THREE.MeshBasicMaterial({ color: 0xffc478, toneMapped: false, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });

    /* 회전 원반 인레이 — 앰버 링 2겹 + 방사 눈금 36 */
    function flatRing(r0, r1, y, mat) {
      var m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 96), mat);
      m.rotation.x = -Math.PI / 2; m.position.y = y; bay.add(m); return m;
    }
    flatRing(11.35, 11.62, 0.016, amberBasic);
    flatRing(14.15, 14.28, 0.016, amberSoft);
    var tickGeo = new THREE.BoxGeometry(0.09, 0.03, 0.62);
    for (var ti = 0; ti < 36; ti++) {
      var ta = ti / 36 * Math.PI * 2;
      var tick = new THREE.Mesh(tickGeo, amberSoft);
      tick.position.set(Math.cos(ta) * 13.0, 0.02, Math.sin(ta) * 13.0);
      tick.rotation.y = Math.PI / 2 - ta;
      bay.add(tick);
    }

    /* 아치 리브 5겹 (R 33) */
    var ribGeo = new THREE.TorusGeometry(33, 0.40, 8, 60, Math.PI);
    [-22, -15, -8, -1, 6].forEach(function (z) {
      var rib = new THREE.Mesh(ribGeo, steelMat); rib.position.z = z; bay.add(rib);
    });
    var ribTrim = new THREE.Mesh(new THREE.TorusGeometry(32.1, 0.10, 6, 72, Math.PI), trimMat);
    ribTrim.position.z = -21.4; bay.add(ribTrim);

    /* 후면 격벽 — 원형 베이 도어 개구부 (R 16.6) */
    var backWall = new THREE.Mesh(new THREE.RingGeometry(16.6, 150, 96, 1), wallMat);
    backWall.position.set(0, 15.5, -25); bay.add(backWall);

    var doorFrame = new THREE.Mesh(new THREE.TorusGeometry(17.2, 0.52, 10, 120), trimMat);
    doorFrame.position.set(0, 15.5, -24.6); bay.add(doorFrame);
    var doorGlow = new THREE.Mesh(new THREE.TorusGeometry(16.48, 0.055, 6, 120), amberBasic);
    doorGlow.position.set(0, 15.5, -24.15); bay.add(doorGlow);

    /* 아스트롤라베 눈금 48 + 장축 12 */
    var tk = new THREE.BoxGeometry(0.11, 1.25, 0.14);
    for (var i48 = 0; i48 < 48; i48++) {
      var a = i48 / 48 * Math.PI * 2;
      var mk = new THREE.Mesh(tk, i48 % 4 === 0 ? trimMat : steelMat);
      mk.position.set(Math.cos(a) * 18.25, 15.5 + Math.sin(a) * 18.25, -24.7);
      mk.rotation.z = a - Math.PI / 2;
      bay.add(mk);
    }
    var spokeGeo = new THREE.BoxGeometry(0.08, 3.4, 0.10);
    for (var s12 = 0; s12 < 12; s12++) {
      var a2 = s12 / 12 * Math.PI * 2 + Math.PI / 12;
      var sp = new THREE.Mesh(spokeGeo, trimMat);
      sp.position.set(Math.cos(a2) * 19.2, 15.5 + Math.sin(a2) * 19.2, -24.8);
      sp.rotation.z = a2 - Math.PI / 2;
      bay.add(sp);
    }

    /* 배경 파노라마 (MUSE 아우렐리온 원화) — 베이 도어 너머로 보인다 */
    backdropMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: null }, uTint: { value: new THREE.Color(0.52, 0.47, 0.39) }, uShift: { value: 0 }, uArt: { value: 0 }, uBlur: { value: 1 } },
      vertexShader: BACKDROP_VS, fragmentShader: BACKDROP_FS,
      transparent: true, depthWrite: false, toneMapped: true
    });
    backdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backdropMat);
    backdropMesh.position.set(0, 15.5, -26.5);
    backdropMesh.scale.set(52, 60, 1);
    backdropMesh.visible = true;
    backdropMesh.renderOrder = 1;
    bay.add(backdropMesh);

    /* 좌우 기둥 + 상부 크레인 빔 + 작업등 포드 4기 (실광원 아님 · 스프라이트/이미시브) */
    [-28, 28].forEach(function (x) {
      var col = new THREE.Mesh(new THREE.BoxGeometry(1.6, 30, 1.6), steelMat);
      col.position.set(x, 15, -8); bay.add(col);
      [21, 27].forEach(function (y) {
        var collar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 2.2), trimMat);
        collar.position.set(x, y, -8); bay.add(collar);
      });
    });
    [-10, 10].forEach(function (x) {
      var beam = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 30), steelMat);
      beam.position.set(x, 29.3, -4); bay.add(beam);
    });

    var shaftMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.88, 0.68) }, uOpacity: { value: 0.15 } },
      vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    var podY = 25.4;
    [[-10, 2.6], [10, 2.6], [-10, -5.4], [10, -5.4]].forEach(function (pp) {
      var g = new THREE.Group(); g.position.set(pp[0], podY, pp[1]);
      var rod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.4, 0.42), steelMat); rod.position.y = 1.7 + 0.65; g.add(rod);
      var housing = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 1.3, 20), steelMat); g.add(housing);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.10, 8, 24), trimMat); rim.rotation.x = Math.PI / 2; rim.position.y = -0.68; g.add(rim);
      var lens = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.08, 20), new THREE.MeshBasicMaterial({ color: 0xfff1d2, toneMapped: false }));
      lens.position.y = -0.7; g.add(lens);
      var gl = makeGlowSprite('#ffe2ae', 6.5, 0.5); gl.position.y = -0.8; g.add(gl);
      bay.add(g);
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 9.0, 24, 26, 1, true), shaftMat);
      shaft.position.set(pp[0], podY - 0.8 - 12.0, pp[1]); bay.add(shaft);
    });

    /* 바닥 앰버 가이드 라인 */
    var guideMat = new THREE.MeshBasicMaterial({ color: 0xffc478, toneMapped: false, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false });
    [[-21.5, -3], [21.5, -3]].forEach(function (q) {
      var ln = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 44), guideMat);
      ln.position.set(q[0], -0.60, q[1]); bay.add(ln);
    });

    /* 부유 성진 먼지 — 64×64 원형 라디얼 그라디언트 스프라이트 텍스처(모박이 사각형 금지) */
    var dustTex = (function () {
      var c = document.createElement('canvas'); c.width = c.height = 64;
      var g = c.getContext('2d');
      var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      rg.addColorStop(0.0, 'rgba(255,255,255,1)');
      rg.addColorStop(0.22, 'rgba(255,246,226,.82)');
      rg.addColorStop(0.50, 'rgba(255,236,200,.26)');
      rg.addColorStop(0.80, 'rgba(255,230,190,.05)');
      rg.addColorStop(1.0, 'rgba(255,230,190,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
      var t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
    })();
    var dn = 360, dpos = new Float32Array(dn * 3), drnd = mulberry32(452002);
    for (var di = 0; di < dn; di++) {
      dpos[di * 3] = (drnd() - 0.5) * 66;
      dpos[di * 3 + 1] = 0.5 + drnd() * 30;
      dpos[di * 3 + 2] = -24 + drnd() * 44;
    }
    var dgeo = new THREE.BufferGeometry();
    dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    var dmat = new THREE.PointsMaterial({ color: 0xffe2b0, map: dustTex, size: 0.075, sizeAttenuation: true, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, alphaTest: 0.004 });
    var dust = new THREE.Points(dgeo, dmat); dust.frustumCulled = false; dust.renderOrder = 4; bay.add(dust);

    /* 접지 그림자 */
    var sc = document.createElement('canvas'); sc.width = 256; sc.height = 128;
    var sg = sc.getContext('2d');
    var grad = sg.createRadialGradient(128, 64, 4, 128, 64, 124);
    grad.addColorStop(0, 'rgba(0,0,0,0.66)'); grad.addColorStop(0.45, 'rgba(0,0,0,0.36)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = grad; sg.fillRect(0, 0, 256, 128);
    var stex = new THREE.CanvasTexture(sc);
    var shadow = new THREE.Mesh(new THREE.PlaneGeometry(28, 14), new THREE.MeshBasicMaterial({ map: stex, transparent: true, depthWrite: false, opacity: 0.9 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.4, 0.025, 0.1); bay.add(shadow);

    hScene.add(bay);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 3. 천문 광배 — 3D 베벨 아치 + 4성 맹글 + 헤어라인 동심 링 6겹 + 소프트 오라 0.14
   * ══════════════════════════════════════════════════════════════════════════ */
  function haloThicknessPx(deg) {
    var T = [[0, 72], [15, 71], [30, 69], [45, 66], [60, 60], [75, 54], [90, 49], [105, 42], [120, 35.5], [135, 27], [150, 19.5], [160, 14], [165, 10], [169, 4.2], [170, 0.35]];
    var a = Math.abs(deg);
    for (var i = 0; i < T.length - 1; i++) {
      if (a <= T[i + 1][0]) { var t = (a - T[i][0]) / (T[i + 1][0] - T[i][0]); return T[i][1] * (1 - t) + T[i + 1][1] * t; }
    }
    return 0;
  }

  function buildHaloRingGeo() {
    var R = P.halo.R, PX2M = P.halo.px2m, SLIM = P.halo.slim;
    var PHI = 170 * Math.PI / 180;
    var NSEG = 300;
    var PROF = [[-0.50, 0], [-0.34, 0.62], [0, 1], [0.34, 0.62], [0.50, 0], [0.34, -0.62], [0, -0.92], [-0.34, -0.62]];
    var PN = PROF.length;
    var rings = [];
    for (var i = 0; i <= NSEG; i++) {
      var th = -PHI + 2 * PHI * i / NSEG;
      var deg = Math.abs(th * 180 / Math.PI);
      var w = Math.max(0.0006, haloThicknessPx(deg) * PX2M * SLIM);
      var d = w * 0.22;
      var er = new THREE.Vector3(Math.sin(th), Math.cos(th), 0);
      var c = new THREE.Vector3(R * Math.sin(th), R * Math.cos(th), 0);
      var ring = [];
      for (var p = 0; p < PN; p++) {
        var v = c.clone().addScaledVector(er, PROF[p][0] * w);
        v.z += PROF[p][1] * d;
        ring.push(v);
      }
      rings.push(ring);
    }
    var pos = [];
    function tri(a, b, cc) { pos.push(a.x, a.y, a.z, b.x, b.y, b.z, cc.x, cc.y, cc.z); }
    for (var ii = 0; ii < NSEG; ii++) {
      var A = rings[ii], B = rings[ii + 1];
      for (var q = 0; q < PN; q++) {
        var q2 = (q + 1) % PN;
        tri(A[q], B[q], B[q2]); tri(A[q], B[q2], A[q2]);
      }
    }
    [[rings[0], true], [rings[NSEG], false]].forEach(function (pa) {
      var rg = pa[0];
      for (var p2 = 1; p2 < PN - 1; p2++) { if (pa[1]) tri(rg[0], rg[p2 + 1], rg[p2]); else tri(rg[0], rg[p2], rg[p2 + 1]); }
    });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    return geo;
  }

  function starShape(rv, rh) {
    var pts = [], N = 96, q = 0.66;
    for (var k = 0; k < N; k++) {
      var a = k / N * Math.PI * 2;
      var c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
      var r = Math.pow(Math.pow(c / rh, q) + Math.pow(s / rv, q), -1 / q);
      pts.push(new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)));
    }
    return new THREE.Shape(pts);
  }

  function buildStarsGeo() {
    var R = P.halo.R;
    var SD = [
      [62, R, 0.46, 0.27, 0.050, 6], [-65, R, 0.27, 0.165, 0.042, -5],
      [126, R, 0.19, 0.14, 0.036, 3], [-125, R, 0.15, 0.11, 0.032, -3]
    ];
    var geos = [];
    for (var i = 0; i < SD.length; i++) {
      var phi = SD[i][0] * Math.PI / 180, r = SD[i][1], rv = SD[i][2], rh = SD[i][3], depth = SD[i][4], tilt = SD[i][5];
      var g = new THREE.ExtrudeGeometry(starShape(rv, rh), { depth: depth, bevelEnabled: true, bevelThickness: depth * 0.35, bevelSize: Math.min(rv, rh) * 0.035, bevelSegments: 1, curveSegments: 2, steps: 1 });
      g.translate(0, 0, -depth / 2);
      g.rotateZ(tilt * Math.PI / 180);
      g.translate(r * Math.sin(phi), r * Math.cos(phi), 0.004);
      geos.push(g.index ? g.toNonIndexed() : g);
    }
    var total = 0;
    for (var j = 0; j < geos.length; j++) total += geos[j].attributes.position.count;
    var pos = new Float32Array(total * 3), off = 0;
    for (var k = 0; k < geos.length; k++) {
      pos.set(geos[k].attributes.position.array, off * 3);
      off += geos[k].attributes.position.count;
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.computeVertexNormals();
    return out;
  }

  var HALO_AURA_VS = [
    'varying vec2 vP;',
    'void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  ].join('\n');
  var HALO_AURA_FS = [
    'uniform vec3 uColor; uniform float uOpacity, uR, uSigma, uHi;',
    'varying vec2 vP;',
    'void main(){',
    '  float r = length(vP);',
    '  float ring = exp(-pow((r - uR) / uSigma, 2.0));',
    '  float outer = exp(-pow((r - uR) / (uSigma * 3.2), 2.0)) * 0.42;',
    '  float inner = exp(-pow(r / (uR * 0.92), 3.0)) * 0.30;',
    '  float a = uOpacity * (0.86 * ring + 0.50 * outer + 0.30 * inner);',
    '  vec3 c = uColor * (a + uHi * 0.16 * ring);',
    '  gl_FragColor = vec4(c, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  function buildHalo() {
    var H = P.halo;
    gHalo = new THREE.Group(); gHalo.name = 'halo';
    gHalo.position.set(H.centre[0], H.centre[1], H.centre[2]);
    root.add(gHalo);

    goldMat = new THREE.MeshStandardMaterial({ color: lin('#E9CD92'), metalness: 0.96, roughness: 0.22, envMapIntensity: 1.45, emissive: new THREE.Color(0x3a2a10), emissiveIntensity: 0.35, flatShading: true, side: THREE.DoubleSide });
    goldStarMat = goldMat.clone(); goldStarMat.envMapIntensity = 1.8; goldStarMat.roughness = 0.18; goldStarMat.emissiveIntensity = 0.55;
    goldHairMat = goldMat.clone(); goldHairMat.flatShading = false; goldHairMat.envMapIntensity = 1.7; goldHairMat.roughness = 0.24; goldHairMat.emissiveIntensity = 0.5;
    haloGoldMats = [{ m: goldMat, base: 0.35 }, { m: goldStarMat, base: 0.55 }, { m: goldHairMat, base: 0.5 }];

    var ring = new THREE.Mesh(buildHaloRingGeo(), goldMat);
    ring.name = 'halo_ring'; ring.userData.hgPart = 'halo'; pickables.push(ring); gHalo.add(ring);

    var stars = new THREE.Mesh(buildStarsGeo(), goldStarMat);
    stars.name = 'halo_stars'; stars.userData.hgPart = 'halo'; pickables.push(stars); gHalo.add(stars);

    /* 천문 광배 헤어라인 동심 링 6겹 */
    var RR = H.R;
    var RINGS = [
      [RR - 0.66, Math.PI * 1.52, 0.012], [RR - 0.40, Math.PI * 1.70, 0.010],
      [RR - 0.15, Math.PI * 1.88, 0.009], [RR + 0.14, Math.PI * 1.78, 0.009],
      [RR + 0.39, Math.PI * 1.60, 0.010], [RR + 0.65, Math.PI * 1.36, 0.011]
    ];
    for (var ri = 0; ri < RINGS.length; ri++) {
      var rr = RINGS[ri];
      var hm = new THREE.Mesh(new THREE.TorusGeometry(rr[0], rr[2], 5, 128, rr[1]), goldHairMat);
      hm.rotation.z = Math.PI / 2 - rr[1] / 2;
      hm.position.z = 0.002;
      hm.name = 'halo_hair_' + ri; hm.userData.hgPart = 'halo'; pickables.push(hm); gHalo.add(hm);
    }

    var half = H.R * 1.9;
    auraMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xFFD98F) }, uOpacity: { value: H.auraOpacity }, uR: { value: H.R }, uSigma: { value: H.auraSigma }, uHi: { value: 0 } },
      vertexShader: HALO_AURA_VS, fragmentShader: HALO_AURA_FS,
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide
    });
    var aura = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 2 * half), auraMat);
    aura.position.z = -0.05; aura.renderOrder = 2; aura.name = 'halo_aura'; gHalo.add(aura);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 4. 2톤 실크 날개천 — 5겹 오간자 페탈 (Verlet 정착 + 실시간 바람 셰이더)
   *    바깥(정면) = 펄 아이보리 · 안쪽(뒷면) = 허니골드
   * ══════════════════════════════════════════════════════════════════════════ */
  var VEIL_SPECS = [
    { name: 'veil_back', opacity: 1.0, nu: 14, nv: 50, phase: 0.4, twist: 0.60, bow: 0.10, wrinkle: 1.0,
      ctrl: [[0.10, 16.05, -1.10], [0.20, 13.0, -1.55], [0.55, 8.5, -1.85], [1.10, 3.9, -1.75], [0.95, 0.75, -1.35]],
      w: [[0, 0.42], [0.18, 1.25], [0.45, 1.90], [0.70, 1.60], [0.88, 0.85], [1.0, 0.0]] },
    { name: 'veil_right_long', opacity: 1.0, nu: 14, nv: 56, phase: 1.7, twist: 1.10, bow: 0.14, wrinkle: 1.15,
      ctrl: [[0.28, 16.02, -1.02], [1.50, 13.3, -1.35], [2.20, 10.0, -1.12], [4.10, 6.6, -0.55], [5.05, 4.1, -0.12], [6.30, 1.4, 0.20]],
      w: [[0, 0.44], [0.16, 1.30], [0.42, 2.15], [0.66, 1.85], [0.86, 1.0], [1.0, 0.0]] },
    { name: 'veil_right_mid', opacity: 1.0, nu: 14, nv: 52, phase: 2.6, twist: 0.90, bow: 0.12, wrinkle: 1.05,
      ctrl: [[0.22, 16.10, -0.98], [1.90, 14.2, -1.15], [3.30, 12.0, -0.82], [4.60, 9.6, -0.22], [5.55, 8.3, 0.20], [6.30, 7.1, 0.40]],
      w: [[0, 0.40], [0.16, 0.95], [0.42, 1.62], [0.68, 1.35], [0.88, 0.72], [1.0, 0.0]] },
    { name: 'veil_right_short', opacity: 1.0, nu: 12, nv: 38, phase: 3.4, twist: 0.70, bow: 0.08, wrinkle: 0.85,
      ctrl: [[0.18, 16.16, -0.92], [1.20, 15.2, -1.00], [2.70, 13.9, -0.60], [3.90, 12.6, -0.10], [4.45, 11.8, 0.20]],
      w: [[0, 0.34], [0.20, 0.72], [0.50, 1.05], [0.76, 0.80], [0.92, 0.40], [1.0, 0.0]] },
    { name: 'veil_left', opacity: 1.0, nu: 14, nv: 52, phase: 5.1, twist: 0.70, bow: 0.10, wrinkle: 1.0,
      ctrl: [[-0.32, 16.02, -1.05], [-1.90, 13.2, -1.45], [-3.20, 9.0, -1.60], [-3.35, 4.5, -1.45], [-2.90, 0.90, -1.10]],
      w: [[0, 0.40], [0.18, 1.05], [0.45, 1.60], [0.70, 1.35], [0.88, 0.75], [1.0, 0.0]] }
  ];

  function widthAt(table, s) {
    for (var i = 0; i < table.length - 1; i++) {
      if (s <= table[i + 1][0]) { var t = (s - table[i][0]) / (table[i + 1][0] - table[i][0]); return table[i][1] * (1 - t) + table[i + 1][1] * t; }
    }
    return 0;
  }
  function dist3(a, ia, ib) {
    var dx = a[ia * 3] - a[ib * 3], dy = a[ia * 3 + 1] - a[ib * 3 + 1], dz = a[ia * 3 + 2] - a[ib * 3 + 2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  var SILK_VS = [
    'uniform float uTime, uWindAmp, uPhase;',
    'varying vec3 vN; varying vec3 vW; varying vec2 vUv;',
    'void main(){',
    '  vUv = uv;',
    '  vec3 p = position;',
    '  float freeW = smoothstep(0.015, 0.55, uv.y);',
    '  float ph = uv.y * 5.2 + uv.x * 3.1 + uPhase;',
    '  p.z += sin(uTime * 0.85 + ph) * 0.16 * freeW * uWindAmp;',
    '  p.x += sin(uTime * 0.58 + ph * 1.37) * 0.11 * freeW * uWindAmp;',
    '  p.y += cos(uTime * 0.72 + ph) * 0.06 * freeW * uWindAmp;',
    '  vN = normalize(mat3(modelMatrix) * normal);',
    '  vec4 wp = modelMatrix * vec4(p, 1.0);',
    '  vW = wp.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var SILK_FS = [
    'uniform vec3 oBase, oEdge, oSheen, oBack, iBase, iEdge, iSheen, iBack;',
    'uniform float uOpacity, uOpacityFacing, uReveal, uHi;',
    'varying vec3 vN; varying vec3 vW; varying vec2 vUv;',
    'void main(){',
    '  bool front = gl_FrontFacing;',
    '  vec3 N = normalize(vN); if (!front) N = -N;',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);',
    '  float fres = pow(1.0 - ndv, 1.8);',
    '  vec3 uBase = front ? oBase : iBase;',
    '  vec3 uEdge = front ? oEdge : iEdge;',
    '  vec3 uSheen = front ? oSheen : iSheen;',
    '  vec3 uBack = front ? oBack : iBack;',
    '  vec3 L1 = normalize(vec3(-0.44, 0.70, 0.56));',
    '  vec3 L2 = normalize(vec3( 0.52, 0.52, -0.68));',
    '  vec3 H1 = normalize(L1 + V), H2 = normalize(L2 + V);',
    '  float s1 = pow(max(dot(N, H1), 0.0), 48.0);',
    '  float s2 = pow(max(dot(N, H2), 0.0), 22.0);',
    '  float back = pow(max(dot(-N, L1), 0.0), 1.4);',
    '  float wx = sin(vUv.x * 260.0 + vUv.y * 46.0);',
    '  float wy = sin(vUv.y * 520.0);',
    '  float weave = 0.5 + 0.5 * wx * wy;',
    '  float floaty = 0.5 + 0.5 * sin(vUv.y * 11.0 + vUv.x * 2.0);',
    '  vec3 L3 = normalize(vec3(-0.62, 0.72, 0.30));',
    '  vec3 c1 = uBase * (0.64 + 0.22 * ndv) * (0.46 + 0.66 * (0.5 + 0.5 * dot(N, L3))) * (0.93 + 0.07 * weave);',
    '  vec3 c2 = uEdge * fres * 0.95;',
    '  vec3 c3 = uSheen * (s1 * 0.80 + s2 * 0.36) * (0.72 + 0.50 * weave);',
    '  vec3 c4 = uBack * back * 0.48;',
    '  vec3 col = c1 + c2 + c3 + c4;',
    '  col += uSheen * uHi * (0.16 + 0.55 * fres);',
    '  float du = abs(vUv.x - 0.5);',
    '  float thread = smoothstep(0.470, 0.487, du) * (1.0 - smoothstep(0.491, 0.498, du));',
    '  col += uSheen * thread * (0.18 + 0.82 * fres) * 0.44;',
    '  float eu = smoothstep(0.0, 0.17, vUv.x) * smoothstep(1.0, 0.83, vUv.x);',
    '  float ev = smoothstep(0.0, 0.06, vUv.y) * pow(smoothstep(1.0, 0.40, vUv.y), 0.80);',
    '  float sheer = mix(uOpacityFacing, uOpacityFacing * 0.52, smoothstep(0.22, 0.92, vUv.y) * 0.72);',
    '  float rev = clamp(uReveal * 1.30 - vUv.y * 0.62, 0.0, 1.0);',
    '  float alpha = uOpacity * sheer * mix(1.0, 1.5, fres) * eu * ev * (0.90 + 0.10 * weave + 0.04 * floaty) * rev;',
    '  alpha = clamp(alpha, 0.0, 0.84);',
    '  gl_FragColor = vec4(col, alpha);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  function buildVeil() {
    gVeil = new THREE.Group(); gVeil.name = 'veil'; gVeil.position.set(0, 16.1, 0); root.add(gVeil);
    gVeilInner = new THREE.Group(); gVeilInner.position.set(0, -16.1, 0); gVeil.add(gVeilInner);
    veilMats = [];
    var Z = new THREE.Vector3(0, 0, 1);

    for (var si = 0; si < VEIL_SPECS.length; si++) {
      var sp = VEIL_SPECS[si];
      var NU = sp.nu, NV = sp.nv;
      var curve = new THREE.CatmullRomCurve3(sp.ctrl.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }), false, 'catmullrom', 0.5);
      var N = (NU + 1) * (NV + 1);
      var pos = new Float32Array(N * 3);
      function idx(i, j) { return j * (NU + 1) + i; }
      for (var j = 0; j <= NV; j++) {
        var s = j / NV;
        var c = curve.getPointAt(s);
        var tng = curve.getTangentAt(s).normalize();
        var side = new THREE.Vector3().crossVectors(tng, Z);
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0); else side.normalize();
        var w = widthAt(sp.w, s);
        var tw = sp.twist * Math.sin(Math.PI * s);
        side.applyAxisAngle(tng, tw);
        var nrm = new THREE.Vector3().crossVectors(tng, side).multiplyScalar(sp.twist >= 0 ? 1 : -1);
        if (nrm.lengthSq() < 1e-6) nrm.set(0, 0, 1); else nrm.normalize();
        var wave = sp.bow * Math.sin(s * Math.PI * 2.2 + sp.phase);
        for (var i = 0; i <= NU; i++) {
          var u = i / NU - 0.5;
          var pt = c.clone().addScaledVector(side, u * w);
          var wr = sp.wrinkle * w;
          var fold = wr * (0.120 * Math.sin(s * Math.PI * 6.4 + sp.phase * 1.7 + 4.4 * (u + 0.5)) + 0.065 * Math.sin(s * Math.PI * 11.5 - sp.phase * 0.8 + 8.2 * u)) * sstep(0.04, 0.30, s);
          pt.addScaledVector(nrm, wave + 0.16 * sp.bow * (1 - 4 * u * u) + fold);
          var kk = idx(i, j);
          pos[kk * 3] = pt.x; pos[kk * 3 + 1] = pt.y; pos[kk * 3 + 2] = pt.z;
        }
      }
      /* Verlet 1회 정착 (무게중심 고정 매듭 + 몸체 타원 콜라이더 + 바닥) */
      var cur = new Float32Array(pos), prev = new Float32Array(pos);
      var pinned = new Uint8Array(N);
      for (var jj = 0; jj <= 1; jj++) for (var ii = 0; ii <= NU; ii++) pinned[idx(ii, jj)] = 1;
      var cons = [];
      for (var j3 = 0; j3 <= NV; j3++) for (var i3 = 0; i3 <= NU; i3++) {
        if (i3 < NU) cons.push([idx(i3, j3), idx(i3 + 1, j3), dist3(pos, idx(i3, j3), idx(i3 + 1, j3)), 1.0]);
        if (j3 < NV) cons.push([idx(i3, j3), idx(i3, j3 + 1), dist3(pos, idx(i3, j3), idx(i3, j3 + 1)), 1.0]);
        if (j3 < NV - 1) cons.push([idx(i3, j3), idx(i3, j3 + 2), dist3(pos, idx(i3, j3), idx(i3, j3 + 2)), 0.80]);
        if (i3 < NU - 1) cons.push([idx(i3, j3), idx(i3 + 2, j3), dist3(pos, idx(i3, j3), idx(i3 + 2, j3)), 0.50]);
      }
      var dts = 1 / 60, damp = 0.93, g = -0.05, amp = 0.11, kRest = 0.35, steps = 84;
      var acc = new Float32Array(N * 3);
      for (var st = 0; st < steps; st++) {
        for (var k = 0; k < N; k++) {
          if (pinned[k]) { prev[k * 3] = cur[k * 3]; prev[k * 3 + 1] = cur[k * 3 + 1]; prev[k * 3 + 2] = cur[k * 3 + 2]; continue; }
          var x = cur[k * 3], y = cur[k * 3 + 1], z = cur[k * 3 + 2];
          var w1 = 0.55 * y - 0.30 * x + sp.phase * 1.7;
          acc[k * 3] = amp * Math.sin(w1) + kRest * (pos[k * 3] - x);
          acc[k * 3 + 1] = g + amp * 0.30 * Math.cos(w1) + kRest * (pos[k * 3 + 1] - y);
          acc[k * 3 + 2] = amp * 0.85 * Math.sin(0.85 * y + 0.42 * x + sp.phase * 2.3) + kRest * (pos[k * 3 + 2] - z);
          var vx = (x - prev[k * 3]) * damp, vy = (y - prev[k * 3 + 1]) * damp, vz = (z - prev[k * 3 + 2]) * damp;
          prev[k * 3] = x; prev[k * 3 + 1] = y; prev[k * 3 + 2] = z;
          cur[k * 3] = x + vx + acc[k * 3] * dts * dts * 60;
          cur[k * 3 + 1] = y + vy + acc[k * 3 + 1] * dts * dts * 60;
          cur[k * 3 + 2] = z + vz + acc[k * 3 + 2] * dts * dts * 60;
        }
        for (var it = 0; it < 3; it++) {
          for (var ci = 0; ci < cons.length; ci++) {
            var cc = cons[ci];
            var aa = cc[0], bb = cc[1], rest = cc[2], kf = cc[3];
            var dx = cur[bb * 3] - cur[aa * 3], dy = cur[bb * 3 + 1] - cur[aa * 3 + 1], dz = cur[bb * 3 + 2] - cur[aa * 3 + 2];
            var dd = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9;
            var diff = (dd - rest) / dd * 0.5 * kf;
            dx *= diff; dy *= diff; dz *= diff;
            if (!pinned[aa]) { cur[aa * 3] += dx; cur[aa * 3 + 1] += dy; cur[aa * 3 + 2] += dz; }
            if (!pinned[bb]) { cur[bb * 3] -= dx; cur[bb * 3 + 1] -= dy; cur[bb * 3 + 2] -= dz; }
          }
          for (var k4 = 0; k4 < N; k4++) {
            if (pinned[k4]) continue;
            var xx = cur[k4 * 3], yy = cur[k4 * 3 + 1], zz = cur[k4 * 3 + 2];
            var rx = 1.62, ry = 8.8, rz = 1.30, cy = 9.0, cz = -0.10;
            var ex = xx / rx, ey = (yy - cy) / ry, ez = (zz - cz) / rz;
            var ee = Math.sqrt(ex * ex + ey * ey + ez * ez);
            if (ee < 1.0 && ee > 1e-3) { cur[k4 * 3] = xx / ee; cur[k4 * 3 + 1] = cy + (yy - cy) / ee; cur[k4 * 3 + 2] = cz + (zz - cz) / ee; }
            if (cur[k4 * 3 + 1] < 0.16) cur[k4 * 3 + 1] = 0.16;
          }
        }
      }

      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(cur.slice(), 3));
      var uv = new Float32Array(N * 2), ind = [];
      for (var j5 = 0; j5 <= NV; j5++) for (var i5 = 0; i5 <= NU; i5++) { var kk5 = idx(i5, j5); uv[kk5 * 2] = i5 / NU; uv[kk5 * 2 + 1] = j5 / NV; }
      for (var j6 = 0; j6 < NV; j6++) for (var i6 = 0; i6 < NU; i6++) {
        var a6 = idx(i6, j6), b6 = idx(i6 + 1, j6), c6 = idx(i6, j6 + 1), d6 = idx(i6 + 1, j6 + 1);
        ind.push(a6, b6, d6, a6, d6, c6);
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(ind);
      geo.computeVertexNormals();

      var mat = new THREE.ShaderMaterial({
        vertexShader: SILK_VS, fragmentShader: SILK_FS, transparent: true, depthWrite: false,
        side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: {
          /* 바깥(정면) 펄 아이보리 */
          oBase: { value: new THREE.Color(0.955, 0.935, 0.895) }, oEdge: { value: new THREE.Color(0.98, 0.965, 0.94) },
          oSheen: { value: new THREE.Color(1.0, 0.982, 0.955) }, oBack: { value: new THREE.Color(0.96, 0.945, 0.97) },
          /* 안쪽(뒷면) 허니골드 */
          iBase: { value: new THREE.Color(0.92, 0.70, 0.34) }, iEdge: { value: new THREE.Color(1.0, 0.83, 0.50) },
          iSheen: { value: new THREE.Color(1.0, 0.88, 0.58) }, iBack: { value: new THREE.Color(0.98, 0.76, 0.40) },
          uOpacity: { value: sp.opacity }, uOpacityFacing: { value: 0.70 },
          uTime: { value: 0 }, uWindAmp: { value: 1 }, uPhase: { value: sp.phase },
          uReveal: { value: 1 }, uHi: { value: 0 }
        }
      });
      veilMats.push(mat);
      var mesh = new THREE.Mesh(geo, mat);
      mesh.name = sp.name; mesh.renderOrder = 3; mesh.frustumCulled = false;
      mesh.userData.hgPart = 'veil'; pickables.push(mesh);
      gVeilInner.add(mesh);
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 5. 모델 로드 · 파츠 등록
   * ══════════════════════════════════════════════════════════════════════════ */
  function cloneMatSet(o, envInt) {
    var mats = Array.isArray(o.material) ? o.material : [o.material];
    var cloned = mats.map(function (m) {
      var c = m.clone();
      if (c.isMeshStandardMaterial) { c.envMapIntensity = envInt; c.needsUpdate = true; }
      return c;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
    return cloned;
  }

  function registerPart(partId, obj, envInt) {
    var list = partMats[partId] || (partMats[partId] = []);
    obj.traverse(function (o) {
      if (!o.isMesh) return;
      o.userData.hgPart = partId;
      pickables.push(o);
      var cloned = cloneMatSet(o, envInt);
      cloned.forEach(function (m) {
        list.push({ m: m, e: m.emissive ? m.emissive.clone() : null, ei: m.emissiveIntensity != null ? m.emissiveIntensity : 1 });
      });
    });
    return list;
  }

  function findNode(r, name) {
    var found = null;
    r.traverse(function (o) { if (!found && o.name === name) found = o; });
    return found;
  }

  function setupModel(body, sword, cockpit) {
    gBody = body.scene;
    gBody.name = 'unit1_body';
    root.add(gBody);
    body.scene.updateMatrixWorld(true);

    nodes.shell = findNode(gBody, 'body_shell');
    nodes.doorL = findNode(gBody, 'hatch_door_L');
    nodes.doorR = findNode(gBody, 'hatch_door_R');
    nodes.rails = findNode(gBody, 'hydraulic_rails');
    nodes.cockpit = findNode(gBody, 'cockpit_interior');
    /* 경량 압축본(KHR_mesh_quantization)은 노드마다 자체 변환(위치·스케일)을 갖는다 → 문짝의 기본 위치를 보존해 슬라이드 오프셋을 더한다 */
    nodes.doorLBase = nodes.doorL ? nodes.doorL.position.clone() : null;
    nodes.doorRBase = nodes.doorR ? nodes.doorR.position.clone() : null;
    if (nodes.doorL) nodes.doorL.userData.hgPart = 'hatch';
    if (nodes.doorR) nodes.doorR.userData.hgPart = 'hatch';

    if (nodes.shell) registerPart('shell', nodes.shell, 1.15);
    if (nodes.doorL) registerPart('hatch', nodes.doorL, 1.15);
    if (nodes.doorR) registerPart('hatch', nodes.doorR, 1.15);
    if (nodes.rails) registerPart('rails', nodes.rails, 1.2);
    if (nodes.cockpit) registerPart('cockpit', nodes.cockpit, 1.15);

    /* 대검 — 오른손 소켓 수직(tilt 0°) */
    var sw = sword.scene;
    sw.scale.setScalar(P.sword.scale);
    sw.position.set(0, 0, 0);
    gSwordPivot = new THREE.Group(); gSwordPivot.name = 'sword_socket';
    gSwordPivot.add(sw);
    root.add(gSwordPivot);
    registerPart('sword', sw, 1.45);

    /* ── 콕핏 v2 (1.51 MiB · 48,338 tris) — 해치 열림(open > 0.02)이면 v1 좌석 6메시 대신 표시 ── */
    v1CockpitMeshes = [];
    if (nodes.cockpit) {
      nodes.cockpit.traverse(function (o) {
        if (o.isMesh && o.material && V1_CK_MATS[o.material.name]) v1CockpitMeshes.push(o);
      });
    }
    if (cockpit) {
      gCockpitV2 = cockpit.scene.getObjectByName('cockpit_v2') || cockpit.scene;
      gCockpitV2.position.set(0, 0, 0); gCockpitV2.rotation.set(0, 0, 0); gCockpitV2.scale.set(1, 1, 1);
      root.add(gCockpitV2);
      ckFlanges = gCockpitV2.getObjectByName('v2_flanges');
      ckHolos = [gCockpitV2.getObjectByName('holo_ring'), gCockpitV2.getObjectByName('holo_aura')];
      ckGyros = [gCockpitV2.getObjectByName('holo_gyro_0'), gCockpitV2.getObjectByName('holo_gyro_1')];
      var ckMats = partMats['cockpit'] || (partMats['cockpit'] = []);
      var PICK_CK = { v2_chamber_wall: 1, holo_aura: 1, seat_pilot_pan: 1, seat_pilot_back: 1, seat_pilot_head: 1, seat_bride_pan: 1, seat_bride_back: 1, seat_bride_head: 1, hud_main: 1, v2_amber_strip_L: 1, v2_amber_strip_R: 1, holo_ring_outer: 1 };
      gCockpitV2.traverse(function (o) {
        if (!o.isMesh) return;
        o.userData.hgPart = 'cockpit';
        if (PICK_CK[o.name]) pickables.push(o);
        var m = o.material;
        var cv = m && m.userData && m.userData.cockpitV2;
        if (cv) {
          /* glTF 코어에 없는 캐논 합성 규칙 재적용 — 가산 홀로 · toneMapped=false · envMapIntensity */
          if (cv.blending === 'AdditiveBlending') { m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.transparent = true; }
          if (cv.toneMapped === false) m.toneMapped = false;
          if (typeof cv.envMapIntensity === 'number') m.envMapIntensity = cv.envMapIntensity;
          m.needsUpdate = true;
        }
        if (o.name === 'holo_aura') o.renderOrder = 5;
        ckMats.push({ m: m, e: m.emissive ? m.emissive.clone() : null, ei: m.emissiveIntensity != null ? m.emissiveIntensity : 1 });
      });
      gCockpitV2.visible = false;
    }

    /* 콕핏 앰버 스필 (해치 열림 정도에 연동) · 대검 도킹 플래시 */
    cockpitGlow = makeGlowSprite('#ffb055', 5.6, 0);
    cockpitGlow.position.set(0, 13.7, 0.75);
    root.add(cockpitGlow);
    dockFlash = makeGlowSprite('#ffe2a8', 7.5, 0);
    dockFlash.position.set(P.sword.socket[0], 8.8, P.sword.socket[1]);
    root.add(dockFlash);

    applyTransforms(performance.now());
    S.prewarmStep = 0; S.partsLoaded = true;
    if (el.loadTxt) el.loadTxt.textContent = '1호기 GPU 전개 마무리 중…';
    if (el.loadPct) el.loadPct.textContent = '99%';
  }

  /* 로딩 오버레이 뒤에서 무거운 리소스(콕핏 v2·대검·광배·베일)를 프레임별로 나눠 GPU 업로드
   * → 첫 등장 프레임에 대량 업로드가 몰려 생기는 히치·컨텍스트 손실을 막는다 */
  function prewarmApply() {
    if (S.prewarmStep === 0) {
      if (gCockpitV2) { gCockpitV2.visible = true; if (ckFlanges) ckFlanges.visible = true; }
      if (cockpitGlow) cockpitGlow.visible = true;
      if (dockFlash) dockFlash.visible = true;
      S.prewarmStep = 1;
    } else if (S.prewarmStep === 1) {
      if (gSwordPivot) gSwordPivot.visible = true;
      S.prewarmStep = 2;
    } else if (S.prewarmStep === 2) {
      if (gHalo) gHalo.visible = true;
      if (gVeil) gVeil.visible = true;
      /* 모든 셰이더 프로그램을 로딩 오버레이 뒤에서 미리 컴파일 (첫 등장 프레임 컴파일 히치·컨텍스트 손실 방지) */
      if (renderer && renderer.compile) { try { renderer.compile(hScene, hCam); } catch (e) { /* 무시 */ } }
      S.prewarmStep = 3;
    } else if (S.prewarmStep === 3) {
      S.prewarmStep = 4;
      S.ready = true; S.loading = false; S.loadPct = 100;
      if (el.load) { el.loadTxt.textContent = '1호기 〈황금의 그림자〉 v4.3 전개 완료'; el.loadPct.textContent = '100%'; el.load.classList.add('done'); }
      applyTransforms(performance.now());
      syncHud(true);
    }
  }

  function startLoad() {
    if (S.ready || S.loading) return;
    S.loading = true; S.loadError = null; S.loadPct = 0;
    updateLoadUi();
    var loader = new THREE.GLTFLoader();
    var frac = { body: 0, sword: 0, cockpit: 0 }, done = 0, failed = false;
    function pct() {
      S.loadPct = Math.round(clamp01(frac.body * 0.55 + frac.sword * 0.33 + frac.cockpit * 0.12) * 100);
      updateLoadUi();
    }
    function fail(err) {
      if (failed) return; failed = true;
      S.loading = false; S.loadError = String(err && err.message ? err.message : err);
      if (el.loadTxt) el.loadTxt.textContent = '1호기 모델을 불러오지 못했습니다 — 다시 시도해 주세요';
      if (el.loadPct) el.loadPct.textContent = 'ERR';
    }
    function finish() {
      if (done < 3 || failed) return;
      try { setupModel(bodyGltf, swordGltf, cockpitGltf); } catch (e) { fail(e); }
    }
    loader.load(CONFIG.BODY, function (g) { bodyGltf = g; frac.body = 1; done++; pct(); finish(); },
      function (e) { if (e && e.total) { frac.body = e.loaded / e.total; pct(); } },
      fail);
    loader.load(CONFIG.SWORD, function (g) { swordGltf = g; frac.sword = 1; done++; pct(); finish(); },
      function (e) { if (e && e.total) { frac.sword = e.loaded / e.total; pct(); } },
      fail);
    loader.load(CONFIG.COCKPIT, function (g) { cockpitGltf = g; frac.cockpit = 1; done++; pct(); finish(); },
      function (e) { if (e && e.total) { frac.cockpit = e.loaded / e.total; pct(); } },
      fail);
  }

  function updateLoadUi() {
    if (el.loadTxt) el.loadTxt.textContent = S.loadError ? el.loadTxt.textContent : '1호기 〈황금의 그림자〉 전개 중…';
    if (el.loadPct) el.loadPct.textContent = S.loadError ? 'ERR' : (S.loadPct + '%');
  }

  /* 배경 파노라마 — MUSE 아우렐리온 원화 3종 (궁전 / 도시 / 풍경) */
  var BACKDROP_FIT = {
    palace: { w: 50, h: 62.5, cy: 23.5 },
    city: { w: 60, h: 45, cy: 23.5 },
    landscape: { w: 50, h: 62.5, cy: 20.0 }
  };
  function loadBackdrop(id, cb) {
    if (id === 'hangar' || !CONFIG.BACKDROPS[id]) { if (cb) cb(); return; }
    if (backdropTex[id] || !backdropLoader) { if (cb) cb(); return; }
    var url = CONFIG.BACKDROP_BASE + CONFIG.BACKDROPS[id];
    backdropLoader.load(url, function (t) {
      t.encoding = THREE.sRGBEncoding;
      backdropTex[id] = t;
      if (cb) cb();
      if (S.backdrop === id) applyBackdrop(id);
    }, undefined, function () { /* 배경 실패는 치명적이지 않다 */ });
  }
  function applyBackdrop(id) {
    if (!backdropMat) return;
    if (id === 'hangar') {
      /* 기본값 — 어두운 격납고 역광 (원화 없음) */
      backdropMat.uniforms.uArt.value = 0;
      backdropMesh.position.set(0, 15.5, -26.5);
      backdropMesh.scale.set(52, 60, 1);
      backdropMesh.visible = true;
      return;
    }
    var t = backdropTex[id];
    if (!t) return;
    var fit = BACKDROP_FIT[id] || BACKDROP_FIT.palace;
    backdropMat.uniforms.uMap.value = t;
    backdropMat.uniforms.uArt.value = 1;
    backdropMesh.scale.set(fit.w, fit.h, 1);
    backdropMesh.position.y = fit.cy;
    backdropMesh.visible = true;
  }

  function buildProcedural() {
    if (goldMat) return;
    buildHalo();
    buildVeil();
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 6. 조립 상태 · 변환
   * ══════════════════════════════════════════════════════════════════════════ */
  function hatchTargetNow() {
    if (S.hatchManual !== null) return S.hatchManual ? 1 : 0;
    return S.explodeTarget;
  }

  function applyTransforms(now, o) {
    if (!gBody) return;
    o = o || {};
    var e = o.explode != null ? o.explode : S.explode;
    var ho = easeInOut(o.hatch != null ? o.hatch : S.hatch);
    var swE = o.swordE != null ? o.swordE : e;
    var hlE = o.haloE != null ? o.haloE : e;
    var vlE = o.veilE != null ? o.veilE : e;
    var t = now * 0.001;
    var bob = Math.sin(t * 0.9) * 0.10 * e;

    gBody.position.y = o.bodyY != null ? o.bodyY : 0;

    gSwordPivot.position.set(P.sword.socket[0] + P.explode.sword[0] * swE, P.explode.sword[1] * swE + bob * swE, P.sword.socket[1] + P.explode.sword[2] * swE);
    gSwordPivot.rotation.set(0, P.sword.yawDeg * Math.PI / 180 + swE * 0.26, P.sword.tiltDeg * Math.PI / 180);

    gHalo.position.set(P.halo.centre[0] + P.explode.halo[0] * hlE, P.halo.centre[1] + P.explode.halo[1] * hlE + bob * 0.8 * hlE, P.halo.centre[2] + P.explode.halo[2] * hlE);
    gVeil.position.set(P.explode.veil[0] * vlE, 16.1 + P.explode.veil[1] * vlE + bob * 0.5 * vlE, P.explode.veil[2] * vlE);
    gVeil.scale.y = o.veilScaleY != null ? o.veilScaleY : 1;

    if (nodes.doorL) nodes.doorL.position.x = (nodes.doorLBase ? nodes.doorLBase.x : 0) + P.hatch.stroke * ho;
    if (nodes.doorR) nodes.doorR.position.x = (nodes.doorRBase ? nodes.doorRBase.x : 0) - P.hatch.stroke * ho;

    if (nodes.shell) nodes.shell.visible = S.parts.shell;
    if (nodes.doorL) nodes.doorL.visible = S.parts.hatch;
    if (nodes.doorR) nodes.doorR.visible = S.parts.hatch;
    if (nodes.rails) nodes.rails.visible = S.parts.rails;
    var showV2 = ho > 0.02;
    if (nodes.cockpit) nodes.cockpit.visible = S.parts.cockpit && !showV2;
    if (gCockpitV2) {
      var v2vis = S.parts.cockpit && showV2;
      gCockpitV2.visible = v2vis;
      if (ckFlanges) ckFlanges.visible = v2vis;
      for (var cv2 = 0; cv2 < v1CockpitMeshes.length; cv2++) v1CockpitMeshes[cv2].visible = S.parts.cockpit && !showV2;
    }
    gSwordPivot.visible = S.parts.sword && !(o.swordHidden);
    gHalo.visible = S.parts.halo && (o.haloVis == null || o.haloVis > 0.001);
    gVeil.visible = S.parts.veil && (o.veilVis == null || o.veilVis > 0.001);

    var hf = o.haloAura != null ? o.haloAura : 1;
    if (auraMat) auraMat.uniforms.uOpacity.value = P.halo.auraOpacity * hf * (S.selected === 'halo' ? 1.35 : 1);
    if (auraMat) auraMat.uniforms.uHi.value = (S.selected === 'halo' && o.haloAura == null) ? 1 : 0;
    for (var gi = 0; gi < haloGoldMats.length; gi++) {
      haloGoldMats[gi].m.emissiveIntensity = haloGoldMats[gi].base * hf + (S.selected === 'halo' && o.haloAura == null ? 0.55 : 0);
    }
    if (gHalo) gHalo.scale.setScalar(o.haloScale != null ? o.haloScale : 1);

    for (var vi = 0; vi < veilMats.length; vi++) {
      var vm = veilMats[vi];
      vm.uniforms.uTime.value = S.time;
      vm.uniforms.uReveal.value = o.veilReveal != null ? o.veilReveal : 1;
      vm.uniforms.uHi.value = S.selected === 'veil' ? 1 : 0;
    }

    if (cockpitGlow) {
      cockpitGlow.visible = ho > 0.01 && S.parts.cockpit && !gCockpitV2;
      cockpitGlow.material.opacity = 0.42 * ho;
    }
    if (dockFlash) {
      var fl = o.flash != null ? o.flash : 0;
      dockFlash.material.opacity = fl;
      dockFlash.visible = fl > 0.01;
      dockFlash.scale.set(6 + fl * 6, 6 + fl * 6, 1);
    }
  }

  function seqLabel(t) {
    if (t < 2.6) return '① 몸체 착지';
    if (t < 4.4) return '② 흉부 해치 밀폐';
    if (t < 6.0) return '③ 천문 광배 점등';
    if (t < 7.6) return '④ 실크 베일 펼침';
    if (t < 9.5) return '⑤ 오른손 대검 장착';
    return '도킹 완료';
  }

  function applySequence(t) {
    var bodyP = easeOut(clamp01(t / 2.6));
    var hp = easeInOut(clamp01((t - 2.6) / 1.8));
    var hl = easeInOut(clamp01((t - 4.4) / 1.6));
    var vp = easeInOut(clamp01((t - 6.0) / 1.6));
    var sp = easeInOut(clamp01((t - 7.6) / 1.8));
    var flash = t > 9.25 && t < 9.85 ? Math.sin(Math.PI * (t - 9.25) / 0.6) : 0;

    S.explode = 1; S.hatch = 1 - hp;
    applyTransforms(performance.now(), {
      explode: 1,
      bodyY: (1 - bodyP) * 30,
      hatch: 1 - hp,
      swordE: 1 - sp, swordHidden: sp <= 0.001,
      haloE: 1 - hl, haloVis: hl, haloAura: hl, haloScale: 0.9 + 0.1 * hl,
      veilE: 0, veilVis: vp, veilScaleY: 0.06 + 0.94 * vp, veilReveal: vp,
      flash: flash
    });
  }

  function finishSequence() {
    S.seq.playing = false; S.seq.t = S.seq.dur;
    S.explode = 0; S.explodeTarget = 0; S.hatch = 0; S.hatchTarget = 0; S.hatchManual = false;
    if (el.slider) { el.slider.disabled = false; }
    applyTransforms(performance.now());
    if (el.seqBar) el.seqBar.classList.remove('on');
    syncHud(true);
  }
  function stopSequence() { finishSequence(); }

  function playSequence() {
    if (!S.ready) return false;
    S.selected = null; restoreHighlight();
    for (var i = 0; i < PART_LIST.length; i++) S.parts[PART_LIST[i]] = true;
    S.seq.playing = true; S.seq.t = 0;
    if (el.slider) el.slider.disabled = true;
    if (el.seqBar) el.seqBar.classList.add('on');
    syncHud(true);
    return true;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 7. 파츠 선택 · 하이라이트 · HUD
   * ══════════════════════════════════════════════════════════════════════════ */
  function restoreHighlight() {
    PART_LIST.forEach(function (pid) {
      var list = partMats[pid] || [];
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (it.e && it.m.emissive) { it.m.emissive.copy(it.e); it.m.emissiveIntensity = it.ei; }
      }
    });
  }

  function selectPart(id) {
    if (id && PART_LIST.indexOf(id) < 0) id = null;
    if (id && !S.parts[id]) { S.parts[id] = true; }
    S.selected = id;
    restoreHighlight();
    if (id) {
      var list = partMats[id] || [];
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (it.e && it.m.emissive) {
          it.m.emissive.setHex(0x8a6420);
          it.m.emissiveIntensity = Math.max(it.ei, 0.55);
        }
      }
    }
    renderInfo();
    syncHud();
  }

  function renderInfo() {
    if (!el.info) return;
    if (!S.selected) { el.info.classList.remove('on'); el.info.innerHTML = ''; return; }
    var m = PARTS_META[S.selected];
    if (!m) { el.info.classList.remove('on'); return; }
    el.info.innerHTML = '<button type="button" class="x" data-hg-deselect aria-label="선택 해제">✕</button>' +
      '<div class="ki">' + m.code + '</div>' +
      '<div class="ti">' + m.title + '</div>' +
      '<div class="ma">' + m.mat + '</div>' +
      '<div class="no">' + m.note + '</div>';
    el.info.classList.add('on');
  }

  var hudCache = { pct: -1, hatch: '', seq: '', parts: '' };
  function syncHud(force) {
    if (!el.slider) return;
    var pct = S.seq.playing ? Math.round(clamp01(S.seq.t / S.seq.dur) * 100) : Math.round(S.explodeTarget * 100);
    if (force || pct !== hudCache.pct) {
      hudCache.pct = pct;
      if (el.pct) el.pct.textContent = pct + '%';
      if (!S.seq.playing) el.slider.value = String(pct);
    }
    var hk = S.seq.playing ? '' : (hatchTargetNow() > 0.5 ? 'close' : 'open');
    if (force || hk !== hudCache.hatch) {
      hudCache.hatch = hk;
      if (el.hatch) {
        el.hatch.textContent = hk === 'close' ? '◆ 흉부 해치 닫기' : '◇ 흉부 해치 열기';
        el.hatch.classList.toggle('on', hk === 'close');
        el.hatch.setAttribute('aria-pressed', hk === 'close' ? 'true' : 'false');
        el.hatch.disabled = S.seq.playing || !S.ready;
      }
    }
    var sk = S.seq.playing ? 'stop' : 'play';
    if (force || sk !== hudCache.seq) {
      hudCache.seq = sk;
      if (el.seq) { el.seq.textContent = sk === 'stop' ? '■ 조립 중지' : '▶ 순차 조립 재생'; el.seq.classList.toggle('on', sk === 'stop'); el.seq.disabled = !S.ready; }
    }
    var pk = PART_LIST.map(function (p) { return S.parts[p] ? '1' : '0'; }).join('') + '|' + (S.selected || '');
    if (force || pk !== hudCache.parts) {
      hudCache.parts = pk;
      if (el.parts) {
        Array.prototype.forEach.call(el.parts.querySelectorAll('[data-hg-part]'), function (b) {
          var id = b.getAttribute('data-hg-part');
          b.classList.toggle('on', !!S.parts[id]);
          b.classList.toggle('off', !S.parts[id]);
          b.setAttribute('aria-pressed', S.parts[id] ? 'true' : 'false');
        });
      }
      if (el.seg) {
        Array.prototype.forEach.call(el.seg.querySelectorAll('[data-bg]'), function (b) {
          b.classList.toggle('on', b.getAttribute('data-bg') === S.backdrop);
        });
      }
    }
  }
  function updateSeqHud() {
    var p = clamp01(S.seq.t / S.seq.dur);
    if (el.seqFill) el.seqFill.style.width = (p * 100).toFixed(1) + '%';
    if (el.seqTxt) el.seqTxt.textContent = seqLabel(S.seq.t);
    hudCache.pct = -1;
    syncHud();
  }

  function setExplode(v, opts) {
    opts = opts || {};
    if (S.seq.playing) return false;
    S.explodeTarget = clamp01(+v || 0);
    S.hatchManual = null;
    if (opts.immediate) { S.explode = S.explodeTarget; S.hatch = hatchTargetNow(); applyTransforms(performance.now()); }
    syncHud(true);
    return true;
  }
  function setHatch(v) {
    if (S.seq.playing) return false;
    S.hatchManual = v == null ? null : !!v; // 해치 수동 토글은 분해 슬라이더 값을 바꾸지 않는다
    syncHud(true);
    return true;
  }
  function toggleHatch() { return setHatch(!(hatchTargetNow() > 0.5)); }
  function setPart(id, on) {
    if (PART_LIST.indexOf(id) < 0) return false;
    S.parts[id] = !!on;
    if (!on && S.selected === id) { S.selected = null; renderInfo(); }
    applyTransforms(performance.now());
    syncHud(true);
    return true;
  }
  function togglePart(id) { return setPart(id, !S.parts[id]); }
  function setBackdrop(id) {
    if (!(id in CONFIG.BACKDROPS)) return false;
    S.backdrop = id;
    if (id === 'hangar') applyBackdrop('hangar');
    else if (backdropTex[id]) applyBackdrop(id); else loadBackdrop(id);
    syncHud(true);
    return true;
  }
  function resetView() {
    var w = (renderer && renderer.domElement.clientWidth) || window.innerWidth || 1440;
    var h = (renderer && renderer.domElement.clientHeight) || window.innerHeight || 900;
    var portrait = (w / h) < 0.9;
    var dist = portrait ? 53 : 45, ty = portrait ? 10.0 : 10.6;
    S.view = { theta: 0.44, pitch: 0.075, dist: dist, tx: 0, ty: ty, tz: 0 };
    S.goal = { theta: 0.44, pitch: 0.075, dist: dist, tx: 0, ty: ty, tz: 0 };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 8. 카메라 · 렌더 틱
   * ══════════════════════════════════════════════════════════════════════════ */
  function applyHCamera() {
    var w = renderer.domElement.clientWidth || window.innerWidth;
    var h = renderer.domElement.clientHeight || window.innerHeight;
    var asp = w / Math.max(1, h);
    if (Math.abs(hCam.aspect - asp) > 1e-4) hCam.aspect = asp;
    hCam.fov = asp < 0.9 ? 46 : 42;
    hCam.updateProjectionMatrix();
    var v = S.view, cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
    hCam.position.set(v.tx + v.dist * cp * Math.sin(v.theta), v.ty + v.dist * sp, v.tz + v.dist * cp * Math.cos(v.theta));
    hCam.lookAt(v.tx, v.ty, v.tz);
    hCam.updateMatrixWorld();
  }

  function tick(dt, now) {
    if (!S.active || !hScene) return;
    S.time += dt;

    var k = 1 - Math.exp(-dt * 8.5);
    S.view.theta += (S.goal.theta - S.view.theta) * k;
    S.view.pitch += (S.goal.pitch - S.view.pitch) * k;
    S.view.dist += (S.goal.dist - S.view.dist) * k;
    S.view.ty += (S.goal.ty - S.view.ty) * k;
    if (S.goal.tx != null) S.view.tx += (S.goal.tx - S.view.tx) * k;
    if (S.goal.tz != null) S.view.tz += (S.goal.tz - S.view.tz) * k;
    applyHCamera();

    if (S.ready) {
      if (S.seq.playing) {
        S.seq.t += dt;
        applySequence(S.seq.t);
        updateSeqHud();
        if (S.seq.t >= S.seq.dur + 0.22) finishSequence();
      } else {
        S.hatchTarget = hatchTargetNow();
        var ke = 1 - Math.exp(-dt * 9.0), kh = 1 - Math.exp(-dt * 5.2);
        S.explode += (S.explodeTarget - S.explode) * ke; if (Math.abs(S.explodeTarget - S.explode) < 0.0008) S.explode = S.explodeTarget;
        S.hatch += (S.hatchTarget - S.hatch) * kh; if (Math.abs(S.hatchTarget - S.hatch) < 0.0008) S.hatch = S.hatchTarget;
        applyTransforms(now);
        var pctNow = Math.round(S.explodeTarget * 100);
        if (pctNow !== hudCache.pct && !(el.slider && el.slider.matches && el.slider.matches(':active'))) { hudCache.pct = pctNow; if (el.pct) el.pct.textContent = pctNow + '%'; }
      }
    }

    if (backdropMat) backdropMat.uniforms.uShift.value = (S.view.theta - 0.44) * 0.012;

    if (S.partsLoaded && S.prewarmStep < 4) prewarmApply();

    /* 콕핏 v2 홀로 자이로 — 해치가 열려 보일 때만 천천히 선회 */
    if (gCockpitV2 && gCockpitV2.visible) {
      if (ckGyros[0]) ckGyros[0].rotation.y += dt * 0.45;
      if (ckGyros[1]) ckGyros[1].rotation.z += dt * 0.30;
    }

    renderer.render(hScene, hCam);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 9. 포인터 (오비트 · 핀치 · 휠 · 파츠 탭 피킹)
   * ══════════════════════════════════════════════════════════════════════════ */
  function visibleChain(o) {
    var p = o;
    while (p) { if (p.visible === false) return false; p = p.parent; }
    return true;
  }
  var ray = null, ndc = null;
  function pickAt(px, py) {
    if (!pickables.length) return;
    if (!ray) { ray = new THREE.Raycaster(); ndc = new THREE.Vector2(); }
    var rect = canvas.getBoundingClientRect();
    ndc.set(((px - rect.left) / rect.width) * 2 - 1, -((py - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, hCam);
    var hits = ray.intersectObjects(pickables, false);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      if (!visibleChain(o)) continue;
      var id = o.userData.hgPart;
      if (id && S.parts[id]) { selectPart(id); return; }
    }
    selectPart(null);
  }

  function bindCanvas() {
    var ptrs = new Map(), drag = null, pinch0 = null;
    canvas.addEventListener('pointerdown', function (e) {
      if (!S.active) return;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false };
      else if (ptrs.size === 2) {
        var a = Array.from(ptrs.values());
        pinch0 = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), dist: S.goal.dist }; drag = null;
      }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!S.active) return;
      var p = ptrs.get(e.pointerId); if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 1 && drag) {
        if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 5) drag.moved = true;
        if (drag.moved) {
          S.goal.theta = clamp(S.goal.theta - dx * 0.0052, -1.05, 1.05);
          S.goal.pitch = clamp(S.goal.pitch + dy * 0.0042, -0.03, 0.62);
        }
      } else if (ptrs.size === 2 && pinch0) {
        var a = Array.from(ptrs.values());
        var d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (d > 0) S.goal.dist = clamp(pinch0.dist * (pinch0.d / d), 11, 112);
      }
    });
    function up(e) {
      if (!S.active) { ptrs.delete(e.pointerId); return; }
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch0 = null;
      if (ptrs.size === 0) {
        if (drag && !drag.moved && performance.now() - drag.t < 650) pickAt(e.clientX, e.clientY);
        drag = null;
      }
    }
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', function (e) {
      if (!S.active) return;
      e.preventDefault();
      S.goal.dist = clamp(S.goal.dist * Math.exp(e.deltaY * 0.0009), 11, 112);
    }, { passive: false });
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 10. HUD 바인딩 · 초기화 · 공개 API
   * ══════════════════════════════════════════════════════════════════════════ */
  function bindHud() {
    el.hangar = document.getElementById('hangar');
    el.back = document.getElementById('hgBack');
    el.slider = document.getElementById('hgExplode');
    el.pct = document.getElementById('hgPct');
    el.hatch = document.getElementById('hgHatch');
    el.seq = document.getElementById('hgSeq');
    el.parts = document.getElementById('hgParts');
    el.seg = document.getElementById('hgBg');
    el.seqBar = document.getElementById('hgSeqBar');
    el.seqFill = document.getElementById('hgSeqFill');
    el.seqTxt = document.getElementById('hgSeqTxt');
    el.info = document.getElementById('hgInfo');
    el.load = document.getElementById('hgLoad');
    el.loadTxt = document.getElementById('hgLoadTxt');
    el.loadPct = document.getElementById('hgLoadPct');
    if (!el.parts) return;

    /* 파츠 칩 */
    var ph = '<span class="lb">파츠</span>';
    for (var i = 0; i < PART_LIST.length; i++) {
      var p = PART_LIST[i];
      ph += '<button type="button" class="hg-chip on" data-hg-part="' + p + '" aria-pressed="true">' + PARTS_META[p].label + '</button>';
    }
    el.parts.innerHTML = ph;
    el.parts.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-hg-part]') : null;
      if (b) togglePart(b.getAttribute('data-hg-part'));
    });

    /* 배경 선택 */
    if (el.seg) {
      el.seg.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-bg]') : null;
        if (b) setBackdrop(b.getAttribute('data-bg'));
      });
    }
    if (el.back) el.back.addEventListener('click', function () { if (window.__arka && window.__arka.exitHangar) window.__arka.exitHangar(); });
    if (el.slider) el.slider.addEventListener('input', function () { setExplode(+el.slider.value / 100); });
    if (el.hatch) el.hatch.addEventListener('click', function () { toggleHatch(); });
    if (el.seq) el.seq.addEventListener('click', function () { if (S.seq.playing) stopSequence(); else playSequence(); });
    if (el.info) el.info.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-hg-deselect]') : null;
      if (b) selectPart(null);
    });
  }

  function init(r, c) {
    if (inited) return;
    renderer = r; canvas = c; inited = true;
    hScene = new THREE.Scene();
    hScene.background = new THREE.Color(0x05070c);
    hScene.fog = new THREE.Fog(0x06080d, 46, 205);
    hCam = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
    if (renderer) hScene.environment = buildStudioEnv();

    var key = new THREE.DirectionalLight(0xfff1dc, 0.98);
    key.position.set(-16, 34, 26); key.target.position.set(0, 11, 0);
    hScene.add(key); hScene.add(key.target);
    var amb = new THREE.AmbientLight(0x3d4c68, 0.30);
    hScene.add(amb);

    root = new THREE.Group(); root.name = 'unit1'; hScene.add(root);
    buildBay();
    backdropLoader = new THREE.TextureLoader();
    bindHud();
    if (canvas) bindCanvas();
    resetView();
  }

  function enter() {
    buildProcedural();
    resetView();
    S.active = true; S.time = 0;
    var hg = document.getElementById('hangar');
    if (hg) hg.setAttribute('aria-hidden', 'false');
    if (S.ready) {
      if (el.load) el.load.classList.add('done');
    } else {
      if (el.load) el.load.classList.remove('done');
      startLoad();
    }
    if (S.backdrop !== 'hangar') loadBackdrop(S.backdrop, function () { if (S.backdrop !== 'hangar') applyBackdrop(S.backdrop); });
    applyBackdrop(S.backdrop);
    applyTransforms(performance.now());
    syncHud(true);
  }

  function leave() {
    if (S.seq.playing) finishSequence();
    S.active = false;
    var hg = document.getElementById('hangar');
    if (hg) hg.setAttribute('aria-hidden', 'true');
  }

  function stats() {
    return {
      active: S.active, ready: S.ready, loading: S.loading, loadPct: S.loadPct, loadError: S.loadError, prewarmStep: S.prewarmStep, partsLoaded: !!S.partsLoaded,
      explode: +S.explode.toFixed(3), explodeTarget: S.explodeTarget,
      hatch: +S.hatch.toFixed(3), hatchTarget: S.hatchTarget, hatchManual: S.hatchManual, hatchOpen: S.hatch > 0.98,
      hatchDoorL: nodes.doorL ? +(nodes.doorL.position.x - (nodes.doorLBase ? nodes.doorLBase.x : 0)).toFixed(3) : null,
      hatchDoorR: nodes.doorR ? +(nodes.doorR.position.x - (nodes.doorRBase ? nodes.doorRBase.x : 0)).toFixed(3) : null,
      seq: { playing: S.seq.playing, t: +S.seq.t.toFixed(2), dur: S.seq.dur, phase: seqLabel(S.seq.t) },
      parts: { shell: S.parts.shell, hatch: S.parts.hatch, rails: S.parts.rails, cockpit: S.parts.cockpit, sword: S.parts.sword, halo: S.parts.halo, veil: S.parts.veil },
      selected: S.selected, backdrop: S.backdrop, backdropReady: S.backdrop === 'hangar' || !!backdropTex[S.backdrop],
      camera: { theta: +S.view.theta.toFixed(3), pitch: +S.view.pitch.toFixed(3), dist: +S.view.dist.toFixed(1) },
      calls: renderer ? renderer.info.render.calls : 0, tris: renderer ? renderer.info.render.triangles : 0,
      points: renderer ? renderer.info.render.points : 0,
      geometries: renderer ? renderer.info.memory.geometries : 0, textures: renderer ? renderer.info.memory.textures : 0,
      programs: renderer && renderer.info.programs ? renderer.info.programs.length : 0,
      lights: 2, model: CONFIG.BODY, swordModel: CONFIG.SWORD, cockpitModel: CONFIG.COCKPIT,
      cockpitV2: !!gCockpitV2, cockpitV2Visible: !!(gCockpitV2 && gCockpitV2.visible), v1CockpitMeshes: v1CockpitMeshes.length,
      partsMeta: PART_LIST
    };
  }

  function setView(v) {
    v = v || {};
    if (v.theta != null) { S.goal.theta = clamp(v.theta, -1.05, 1.05); }
    if (v.pitch != null) { S.goal.pitch = clamp(v.pitch, -0.03, 0.62); }
    if (v.dist != null) { S.goal.dist = clamp(v.dist, 11, 112); }
    if (v.ty != null) { S.goal.ty = v.ty; }
    if (v.immediate) { S.view.theta = S.goal.theta; S.view.pitch = S.goal.pitch; S.view.dist = S.goal.dist; S.view.ty = S.goal.ty; }
    return { theta: S.goal.theta, pitch: S.goal.pitch, dist: S.goal.dist, ty: S.goal.ty };
  }

  window.ARKA_HANGAR = {
    init: init, enter: enter, leave: leave, tick: tick, stats: stats,
    isActive: function () { return S.active; },
    isReady: function () { return S.ready; },
    setExplode: setExplode, setHatch: setHatch, toggleHatch: toggleHatch,
    setPart: setPart, togglePart: togglePart,
    playSequence: playSequence, stopSequence: stopSequence,
    setBackdrop: setBackdrop, selectPart: selectPart, resetView: resetView, setView: setView,
    state: stats,
    debugNodes: function () {
      function info(n) {
        if (!n) return null;
        var o = { name: n.name, type: n.type, visible: n.visible, pos: [n.position.x, n.position.y, n.position.z], scale: [n.scale.x, n.scale.y, n.scale.z], rot: [n.rotation.x, n.rotation.y, n.rotation.z], children: [] };
        if (n.isMesh && n.geometry) {
          n.geometry.computeBoundingBox();
          var bb = n.geometry.boundingBox;
          o.bbMin = [bb.min.x, bb.min.y, bb.min.z]; o.bbMax = [bb.max.x, bb.max.y, bb.max.z];
          var m = Array.isArray(n.material) ? n.material[0] : n.material;
          o.mat = m ? { name: m.name, type: m.type, map: !!(m.map), side: m.side, opacity: m.opacity, transparent: m.transparent, visible: m.visible } : null;
          o.drawRange = [n.geometry.drawRange.start, n.geometry.drawRange.count];
          o.attrs = Object.keys(n.geometry.attributes);
          o.indexed = !!n.geometry.index;
        }
        for (var i = 0; i < n.children.length; i++) o.children.push(info(n.children[i]));
        return o;
      }
      return { doorL: info(nodes.doorL), doorR: info(nodes.doorR), shell: info(nodes.shell) };
    },
    CONFIG: CONFIG
  };
})();
