/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_world.js
 * 실내: Three.js r147 전역 THREE(+GLTFLoader) 기반 아버지의 오두막(7m×6m 목조, 벽난로 3겹 GLSL 불꽃, 참나무 상자, 침대·식탁·가문의 깃발, 나무 문) — 기존 그대로.
 * 실외: 다크엔진 3D 고향 마을(act1_hometown_darkengine.js · Three r169 ES 모듈)이 배경(#a1Village3D)을 그리고,
 *       이 파일의 r147 야외 씬은 플레이어·몬스터·드랍·투사체·이펙트만 투명 배경으로 겹쳐 그린다(같은 카메라 포즈·같은 getHeight).
 *       지형 높이·충돌·경계·스폰은 전부 모듈의 getHeight / isBlocked / COLLISION / SPAWNS 하나만 쓴다.
 *  - EffectComposer/UnrealBloomPass/HalfFloat 미사용(iOS 안전)
 * ========================================================================== */
(function () {
  'use strict';
  var CFG = window.Act1Config;
  var W = CFG.WORLD;

  var WORLD = {
    scene: null, camera: null, renderer: null, indoor: null,
    flames: [], fires: [], torches: [], colliders: [],
    trees: [], bushes: [], grass: null,
    cabinExitWarp: { x: W.cabinExit.x, z: W.cabinExit.z, r: 1.6 },
    interactables: [],
    propSlots: [],      // 다크엔진 GLB 슬롯 11(모루·무기거치대·가마솥·가로등 6·표지판·수레) — source 'glb' | 'fallback'
    buildingSlots: [],  // 다크엔진 절차 건물 7동(오두막·대장간·여관·잡화점·민가2·노점)
    setZone: null,  // (id, name, sub) — combat이 주입
    onLoadProgress: null,
    villageMode: true,
    _rafTime: 0
  };

  /* ------------------------------------------------------------ 헬퍼 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function smoothstep01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  /* ============================================== 지형 높이 — 단일 기준 (다크엔진 act1_hometown_darkengine.getHeight 와 동일 식)
   * 플레이어 · 몬스터 · 드랍 · 투사체 · 카메라가 모두 WORLD.groundY 한 함수만 샘플한다.
   * 모듈 로드 전에는 같은 식의 대체 함수(rim 구릉 포함) — 로드 즉시 모듈의 getHeight 로 교체되어 값이 100% 같다. */
  var VILLAGE = {
    enabled: true, loading: false, ready: false, town: null, api: null,
    error: null, readyError: null, quality: 'high', renderScale: 1, terrainMesh: null, bounds: null
  };
  WORLD.village = VILLAGE;

  /* 다크엔진 3D 오두막 실내(PR #757 act1_cabin_interior_darkengine.js · Three r169 ES 모듈) —
   * 실내 모드에서 작은 r169 렌더러가 #a1Cabin3D 레이어에 그리고, r147 레이어(#a1Canvas)는 플레이어·금줄·마커만 투명 배경으로 위에 겹친다(실외 마을과 같은 2레이어 구조). */
  var CABIN3D = {
    enabled: true, loading: false, ready: false, error: null, cabin: null, scene: null, camera: null,
    renderer: null, container: null, quality: 'high', renderScale: 1, moduleVersion: null, stats: null,
    anchors: null, bounds: null, colliderCount: 0, frames: 0,
    chestTarget: 0, chestOpen: 0, doorGlowT: 0, doorGlowMat: null, forceRender: false
  };
  WORLD.cabin3d = CABIN3D;
  function cabinLive() {
    return !!(CABIN3D.ready && CABIN3D.cabin && CABIN3D.renderer && !CABIN3D.error);
  }
  function setCabinLayerVisible(on) {
    var c = CABIN3D.container || document.getElementById('a1Cabin3D');
    if (c) c.classList.toggle('a1-hidden', !on);
  }

  /* 다크엔진 3D 촌장집 실내(PR #762 act1_chief_house_darkengine.js · Three r169 ES 모듈) —
   * 오두막과 같은 2레이어 구조: r169 렌더러가 #a1Chief3D 에 그리고, r147 레이어(#a1Canvas)는 플레이어·리본·마커만 겹친다.
   * 촌장님 실제 .glb(npc-village-chief.glb)를 앵커 chief(책상 뒤)에 세우고,
   * 상호작용 시 「아버지의 편지」 수령 팝업 → 주퀘스트 갱신(전투 모듈). */
  var CHIEF3D = {
    enabled: true, loading: false, ready: false, error: null, house: null, scene: null, camera: null,
    renderer: null, container: null, quality: 'high', renderScale: 1, moduleVersion: null, stats: null,
    anchors: null, bounds: null, colliderCount: 0, frames: 0, forceRender: false,
    letterHi: 0.22, letterHiTarget: 0.22, letterDecayAt: 0,
    chiefSprite: null, chiefGlow: null, chiefLight: null, chiefBaseY: 0.81, chiefTex: null, chiefTexLoaded: false, chiefError: null,
    chiefGroup: null, chiefGlb: null, chiefObj: null, chiefGlbStatus: 'idle', chiefGlbError: null, chiefGlbCount: 0, chiefGlbHeight: null, chiefGlbSource: null,
    plaque: null, doorGlow: null, doorPulse: 0, doorOpen: 0, meetOn: 0, camOverride: null
  };
  WORLD.chief3d = CHIEF3D;
  /* #75 출구 시그니파이어 — 문 앞에 글자·버튼 없이 은은한 반투명 따뜻한 빛만 띄워 "여기로 나갈 수 있구나"를 보여준다 */
  var DOOR_GLOW = { built: false, items: [] };
  WORLD.doorGlowInfo = function () {
    return { built: DOOR_GLOW.built, items: DOOR_GLOW.items.map(function (it) { return { id: it.id, opacity: it.mat ? Math.round((it.mat.opacity || 0) * 1000) / 1000 : null, base: it.base, x: it.x, z: it.z }; }) };
  };
  function chiefLive() {
    return !!(CHIEF3D.ready && CHIEF3D.house && CHIEF3D.renderer && !CHIEF3D.error);
  }
  function setChiefLayerVisible(on) {
    var c = CHIEF3D.container || document.getElementById('a1Chief3D');
    if (c) c.classList.toggle('a1-hidden', !on);
  }
  var CHIEF = CFG.CHIEF_HOUSE || { chief: { x: 0.62, z: -2.60, r: 2.72 }, doorIn: { x: 4.0, z: 1.515, r: 1.45 }, spawn: { x: 2.82, z: 1.52, yaw: -2.59 }, exit: { x: 1.86, z: -10.19, yaw: -0.134 }, door: { x: 2.113, z: -12.068, r: 2.45 } };

  function darkHeightFallback(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
    var roll = Math.sin(x * 0.055 + 0.7) * Math.cos(z * 0.05 - 0.4) * 0.38 +
               Math.sin(x * 0.023 - 1.1) * Math.sin(z * 0.027 + 0.5) * 0.55;
    var east = smoothstep01((x - 16) / 18) * 1.45 + smoothstep01((x - 33) / 15) * 2.35;
    east *= 0.82 + 0.18 * Math.sin(z * 0.09 + 0.6);
    /* 북쪽 구릉 높이 — 모듈 getHeight 와 동일(2026-12-25 지시: "뒤쪽 초록 언덕이 하늘을 가린다" → 2.45→1.35 · 1.65→0.90) */
    var north = smoothstep01((-14 - z) / 18) * 0.90 + smoothstep01((-30 - z) / 16) * 1.35;
    north *= 0.82 + 0.18 * Math.sin(x * 0.085 - 0.4);
    var h = roll + east + north;
    var rimD = Math.sqrt(x * x + (z + 4) * (z + 4));
    var rim = smoothstep01((rimD - 26) / 30);
    h += rim * Math.max(1.8, 3.4 + 1.7 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.04 - 0.8) + 1.1 * Math.sin((x + z) * 0.032));
    var dp = Math.sqrt(x * x + z * z);
    var dc = Math.sqrt((x + 24) * (x + 24) + (z - 16) * (z - 16));
    var flat = smoothstep01((dp - 12.5) / 7.5) * smoothstep01((dc - 5.5) / 7.0);
    return h * flat;
  }
  function worldHeight(x, z) {
    return VILLAGE.api ? VILLAGE.api.getHeight(x, z) : darkHeightFallback(x, z);
  }
  WORLD.getTerrainHeight = darkHeightFallback;

  function mat(color, opts) {
    var m = new THREE.MeshLambertMaterial({ color: color });
    if (opts) { for (var k in opts) m[k] = opts[k]; }
    return m;
  }
  function box(w, h, d, material, x, y, z, ry) {
    var g = new THREE.BoxGeometry(w, h, d);
    var m = new THREE.Mesh(g, material);
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    m.matrixAutoUpdate = true;
    return m;
  }
  function cyl(rt, rb, h, seg, material, x, y, z) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
    m.position.set(x, y, z);
    return m;
  }

  /* ------------------------------------------------- 공유 지오머트리 캐시 */
  var SHARED = {};
  function sharedTreeMesh(trunkColor, leafColor, h) {
    var key = 'T' + trunkColor + leafColor + h;
    if (SHARED[key]) return SHARED[key];
    var g = new THREE.Group();
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * h, 0.2 * h, 1.6 * h, 6), mat(trunkColor));
    trunk.position.y = 0.8 * h;
    g.add(trunk);
    var leafM = mat(leafColor);
    for (var i = 0; i < 3; i++) {
      var c = new THREE.Mesh(new THREE.ConeGeometry((1.15 - i * 0.28) * h, 1.35 * h, 7), leafM);
      c.position.y = (1.5 + i * 0.62) * h;
      g.add(c);
    }
    SHARED[key] = g;
    return g;
  }
  function sharedBush(color) {
    var key = 'B' + color;
    if (SHARED[key]) return SHARED[key];
    var g = new THREE.Group();
    for (var i = 0; i < 3; i++) {
      var s = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.3, 0.5), 6, 5), mat(color));
      s.position.set(rnd(-0.25, 0.25), rnd(0.14, 0.3), rnd(-0.25, 0.25));
      s.scale.y = 0.75;
      g.add(s);
    }
    SHARED[key] = g;
    return g;
  }

  /* ============================================== 3겹 GLSL 불꽃 (모닥불·화덕·벽난로·횃불) */
  var FLAME_VS = [
    'attribute float aSeed;', 'attribute float aRadius;', 'attribute float aPhase;',
    'uniform float uTime; uniform float uHeight; uniform float uSpread;',
    'varying float vLife; varying float vSeed;',
    'void main(){',
    '  float life = fract(uTime * (0.55 + aSeed * 0.4) + aPhase);',
    '  vLife = life; vSeed = aSeed;',
    '  vec3 p = position;',
    '  float sway = sin(uTime * (2.0 + aSeed * 3.0) + aPhase * 6.2831) * 0.35;',
    '  p.x += sway * life * uSpread * aRadius;',
    '  p.z += cos(uTime * (1.7 + aSeed * 2.6) + aPhase * 4.7) * 0.22 * life * uSpread * aRadius;',
    '  p.y += life * uHeight * (0.75 + aSeed * 0.5);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = (140.0 * (1.0 - life * 0.82) * (0.6 + aRadius)) / max(0.0001, -mv.z);',
    '}'
  ].join('\n');
  var FLAME_FS = [
    'precision mediump float;',
    'uniform vec3 uColorA; uniform vec3 uColorB; uniform float uOpacity;',
    'varying float vLife; varying float vSeed;',
    'void main(){',
    '  vec2 uv = gl_PointCoord - 0.5;',
    '  float d = length(uv);',
    '  if(d > 0.5) discard;',
    '  float a = smoothstep(0.5, 0.06, d) * uOpacity * (1.0 - vLife) * (0.55 + vSeed * 0.45);',
    '  vec3 col = mix(uColorA, uColorB, clamp(vLife * 1.35, 0.0, 1.0));',
    '  gl_FragColor = vec4(col, a);',
    '}'
  ].join('\n');

  function makeFlame(opts) {
    var N = opts.count || 70;
    var pos = new Float32Array(N * 3), seed = new Float32Array(N), rad = new Float32Array(N), ph = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (opts.radius || 0.5);
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = Math.sin(a) * r;
      seed[i] = Math.random(); rad[i] = 0.35 + Math.random() * 0.65; ph[i] = Math.random();
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aRadius', new THREE.BufferAttribute(rad, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    var uni = {
      uTime: { value: Math.random() * 100 },
      uHeight: { value: opts.height || 1.5 },
      uSpread: { value: opts.spread || 1.0 },
      uColorA: { value: new THREE.Color(opts.core || '#ffd76a') },
      uColorB: { value: new THREE.Color(opts.tip || '#e2502a') },
      uOpacity: { value: opts.opacity != null ? opts.opacity : 0.95 }
    };
    var m = new THREE.ShaderMaterial({
      uniforms: uni, vertexShader: FLAME_VS, fragmentShader: FLAME_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    var pts = new THREE.Points(geo, m);
    pts.frustumCulled = false;
    if (opts.pos) pts.position.set(opts.pos.x, opts.pos.y, opts.pos.z);
    if (opts.scale) pts.scale.setScalar(opts.scale);
    return { pts: pts, uni: uni, light: opts.light || 0, color: opts.lightColor || '#ffb457' };
  }

  function addFlame(list, opts, scene) {
    var f = makeFlame(opts);
    scene.add(f.pts);
    if (f.light > 0) {
      var li = new THREE.PointLight(new THREE.Color(f.color), f.light, (opts.lightDist || 14), 2);
      li.position.copy(f.pts.position).y += 0.7;
      scene.add(li);
      f.lightObj = li;
    }
    list.push(f);
    return f;
  }

  /* ============================================== GLB 안전 로더 (실존 파일 + 폴백) */
  var gltfCache = {};
  function loadGLB(url, onLoad, onFail) {
    if (gltfCache[url] === 'err') { if (onFail) onFail(); return; }
    if (gltfCache[url] && gltfCache[url] !== 'loading') { if (onLoad) onLoad(gltfCache[url]); return; }
    var loader = new THREE.GLTFLoader();
    var done = false;
    var fail = function () {
      if (done) return; done = true;
      gltfCache[url] = 'err';
      if (onFail) onFail();
    };
    gltfCache[url] = 'loading';
    try {
      loader.load(url, function (g) {
        if (done) return; done = true;
        gltfCache[url] = g;
        if (onLoad) onLoad(g);
      }, undefined, fail);
      setTimeout(fail, 12000);
    } catch (e) { fail(); }
  }

  /* ============================================== 절차적 캐릭터(폴백/기본)
   * opts.gender === 'f' 이면 노을 절벽에서 고른 여성 모험자 실루엣(가느다란 어깨·긴 머리·짧은 망토)으로 만든다. */
  function buildFigure(opts) {
    var g = new THREE.Group();
    var isF = opts && opts.gender === 'f';
    var skin = mat(opts.skin || '#caa27e');
    var cloth = mat(opts.cloth || '#6f5236');
    var cloakM = mat(opts.cloak || '#5a4630');
    var trimM = mat(opts.trim || '#d8b46a');
    var torso = new THREE.Mesh(new THREE.CylinderGeometry(isF ? 0.165 : 0.19, isF ? 0.215 : 0.24, 0.62, 8), cloth);
    torso.position.y = 1.06; g.add(torso);
    var belt = new THREE.Mesh(new THREE.CylinderGeometry(isF ? 0.22 : 0.245, isF ? 0.225 : 0.245, 0.09, 8), trimM);
    belt.position.y = 0.86; g.add(belt);
    var head = new THREE.Mesh(new THREE.SphereGeometry(isF ? 0.148 : 0.155, 10, 9), skin);
    head.position.y = 1.55; g.add(head);
    var hood = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 9), cloakM);
    hood.position.y = 1.68; g.add(hood);
    if (isF) {
      var hair = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.085, 0.42, 8), mat('#2e2118'));
      hair.position.set(0, 1.4, -0.07); hair.rotation.x = 0.08; g.add(hair);
      var tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.028, 0.34, 6), mat('#2e2118'));
      tail.position.set(0, 1.12, -0.15); tail.rotation.x = 0.14; g.add(tail);
      g.userData.hair = hair;
    }
    var legs = new THREE.Mesh(new THREE.CylinderGeometry(isF ? 0.125 : 0.14, isF ? 0.145 : 0.16, 0.62, 7), mat('#3a3226'));
    legs.position.y = 0.4; g.add(legs);
    var ax = isF ? 0.265 : 0.29, sx = isF ? 0.24 : 0.26;
    var armL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.56, 6), cloth);
    armL.position.set(-ax, 1.08, 0); armL.rotation.z = 0.16; g.add(armL);
    var armR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.56, 6), cloth);
    armR.position.set(ax, 1.08, 0); armR.rotation.z = -0.16; g.add(armR);
    var shL = new THREE.Mesh(new THREE.SphereGeometry(isF ? 0.085 : 0.1, 8, 7), cloakM); shL.position.set(-sx, 1.34, 0); g.add(shL);
    var shR = shL.clone(); shR.position.x = sx; g.add(shR);
    /* 2026-12-26 장비 슬롯 — 망토 조각은 항상 만들되 실제 장착(opts.cape)일 때만 보인다.
     * act1_combat.syncHeroEquipment 가 S.equipped.cape 유무로 visible 를 갱신한다. */
    var cape = new THREE.Mesh(new THREE.PlaneGeometry(isF ? 0.34 : 0.4, 0.78, 1, 1), new THREE.MeshLambertMaterial({ color: opts.cape || opts.cloak || '#5a4630', side: THREE.DoubleSide }));
    cape.position.set(0, 1.0, -0.2); cape.rotation.x = 0.14; cape.visible = !!opts.cape; g.add(cape);
    g.userData.cape = cape;
    g.userData.armL = armL; g.userData.armR = armR; g.userData.head = head;
    g.userData.torso = torso;
    g.userData.gender = isF ? 'f' : 'm';
    /* 발밑 접지 그림자(부드러운 원형 blob) — 실외(다크엔진 마을)에서만 표시 */
    if (WORLD.villageMode) {
      var blob = makeBlobShadow(0.52);
      if (blob) { blob.name = 'a1Blob'; blob.visible = false; g.add(blob); }
    }
    return g;
  }

  /* 무기 프리미티브(직업별) — 무기 회전 애니용 pivot 반환 */
  function buildWeapon(clsId, glow) {
    var piv = new THREE.Group();
    var iron = mat('#8d8478'), wood = mat('#4a3520');
    if (glow) { iron = new THREE.MeshLambertMaterial({ color: '#e9edf5', emissive: new THREE.Color(glow), emissiveIntensity: 0.85 }); }
    if (clsId === 'warrior' || clsId === 'rogue') {
      var len = clsId === 'warrior' ? 1.05 : 0.6;
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, len, 0.016), iron);
      blade.position.y = len / 2 + 0.1; piv.add(blade);
      var guard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.05), mat('#6a5a34'));
      guard.position.y = 0.1; piv.add(guard);
      var grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.18, 6), wood);
      grip.position.y = 0.01; piv.add(grip);
      piv.position.y = 0.06;
    } else if (clsId === 'mage') {
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 1.35, 6), wood);
      shaft.position.y = 0.5; piv.add(shaft);
      var orb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 9), glow ? new THREE.MeshLambertMaterial({ color: '#bfe0ff', emissive: new THREE.Color(glow), emissiveIntensity: 1.0 }) : mat('#9fb8d8'));
      orb.position.y = 1.22; piv.add(orb);
    } else {
      var bow = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.028, 6, 14, Math.PI * 1.12), wood);
      bow.rotation.z = Math.PI / 2; piv.add(bow);
      var str1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.94, 4), mat('#d8cfae'));
      str1.rotation.x = Math.PI / 2; str1.position.z = 0.18; piv.add(str1);
    }
    return piv;
  }

  /* ============================================== 실내 — 아버지의 오두막 */
  var INDOOR = {
    root: null, cam: null,
    flames: [], glows: [],
    chestDone: false, doorOpen: false,
    chestPos: { x: W.cabin.chest.x, z: W.cabin.chest.z, r: W.cabin.chest.r },
    doorPos: { x: W.cabin.door.x, z: W.cabin.door.z, r: W.cabin.door.r },
    interact: null // combat이 주입: 'chest' | 'door'
  };
  WORLD.INDOOR = INDOOR;

  function buildIndoor() {
    var scene = new THREE.Scene();
    scene.background = new THREE.Color('#0a0806');
    scene.fog = new THREE.Fog('#0a0806', 6, 14);
    var root = new THREE.Group(); scene.add(root);
    INDOOR.root = root; INDOOR.scene = scene;

    /* 바닥 — 낡은 목판 */
    var floorM = mat('#5c4327');
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 6.4, 1, 1), floorM);
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02; root.add(floor);
    for (var i = 0; i < 8; i++) {
      var plank = box(7.4, 0.012, 0.02, mat('#4a3620'), 0, 0.028, -3 + i * 0.8);
      root.add(plank);
    }
    /* 러그 */
    var rug = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.8), mat('#6e3b2a'));
    rug.rotation.x = -Math.PI / 2; rug.position.set(-0.6, 0.032, 0.9); root.add(rug);
    var rugBorder = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.05), mat('#8a5a3a'));
    rugBorder.rotation.x = -Math.PI / 2; rugBorder.position.set(-0.6, 0.03, 0.9); root.add(rugBorder);

    /* 벽 — 통나무 3겹 */
    var logM = mat('#543e24');
    var logM2 = mat('#47331e');
    var H = 2.9;
    function wallLogs(len, isX, z, x) {
      for (var j = 0; j < 4; j++) {
        var hgt = 0.72;
        var l;
        if (isX) l = box(len, hgt, 0.42, j % 2 ? logM : logM2, 0, hgt / 2 + j * hgt, z);
        else l = box(0.42, hgt, len, j % 2 ? logM : logM2, x, hgt / 2 + j * hgt, 0);
        root.add(l);
      }
    }
    wallLogs(7.4, true, -3.0);            // 북벽
    wallLogs(6.0, false, undefined, -3.5); // 서벽
    wallLogs(6.0, false, undefined, 3.5);  // 동벽(문 남쪽)
    /* 남벽 — 실내 카메라는 항상 남쪽 바깥에서 안을 본다: 남벽은 그룹으로 만들어
       카메라가 남쪽에 있을 때 숨긴다(안쪽에서 문 앞을 볼 때는 다시 보인다) */
    INDOOR.southWall = new THREE.Group();
    for (var j = 0; j < 4; j++) {
      INDOOR.southWall.add(box(7.4, 0.72, 0.42, j % 2 ? logM : logM2, 0, 0.36 + j * 0.72, 3.0));
    }
    root.add(INDOOR.southWall);

    /* 지붕 — 굴린 짚 + 서까래 */
    var roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 1.7, 4), mat('#6d5a2e'));
    roof.rotation.y = Math.PI / 4; roof.position.y = H + 0.85; roof.scale.z = 0.82; root.add(roof);

    /* 남동쪽 모서리 나무 문(기본 닫힘, 개방 시 회전) */
    var doorPiv = new THREE.Group();
    doorPiv.position.set(3.28, 0, 1.45);
    var doorM = mat('#3f2c17');
    var door = box(0.09, 2.05, 0.95, doorM, 0, 1.03, 0);
    doorPiv.add(door);
    var knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 7), mat('#8a733e'));
    knob.position.set(-0.09, 1.05, 0.32); doorPiv.add(knob);
    var hinge1 = box(0.14, 0.06, 0.07, mat('#6a5a34'), 0.05, 1.8, 0); doorPiv.add(hinge1);
    var hinge2 = box(0.14, 0.06, 0.07, mat('#6a5a34'), 0.05, 0.4, 0); doorPiv.add(hinge2);
    root.add(doorPiv);
    INDOOR.doorPiv = doorPiv;
    /* 문 머틀 + 발판 */
    root.add(box(0.5, 0.3, 1.3, logM2, 3.4, H - 0.15, 1.45));
    var step = box(0.6, 0.1, 1.2, mat('#6b5a3a'), 3.55, 0.05, 1.45); root.add(step);
    /* 창문(서벽) — 따뜻한 불빛 셰이더 없이 방출 재질 대신 밝은 패널 + 점광 */
    var winFrame = box(0.1, 1.0, 1.2, mat('#3a2a18'), -3.42, 1.6, -0.9);
    root.add(winFrame);
    var glowWin = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.84), new THREE.MeshBasicMaterial({ color: '#ffca7a' }));
    glowWin.position.set(-3.29, 1.6, -0.9); glowWin.rotation.y = Math.PI / 2; root.add(glowWin);
    var winLight = new THREE.PointLight('#ffb45e', 0.5, 5.5, 2); winLight.position.set(-2.9, 1.6, -0.9); root.add(winLight);
    INDOOR.glows.push({ mesh: glowWin, min: 0.88, max: 1.0, ph: 1.2 });

    /* ── 벽난로/화덕(북서쪽) — 돌 + 3겹 GLSL 불꽃 ── */
    var stone = mat('#6e6a63'), stoneD = mat('#57534d');
    var hearth = new THREE.Group();
    hearth.position.set(-2.4, 0, -2.2);
    var back = box(1.7, 1.5, 0.28, stone, 0, 0.75, -0.35); hearth.add(back);
    var sideL = box(0.3, 1.5, 0.7, stoneD, -0.85, 0.75, 0.05); hearth.add(sideL);
    var sideR = box(0.3, 1.5, 0.7, stoneD, 0.85, 0.75, 0.05); hearth.add(sideR);
    var mantle = box(1.95, 0.16, 0.5, mat('#5a4326'), 0, 1.56, -0.15); hearth.add(mantle);
    var base = box(1.75, 0.14, 0.75, stoneD, 0, 0.07, 0.05); hearth.add(base);
    var innerGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.9), new THREE.MeshBasicMaterial({ color: '#ff9a3c' }));
    innerGlow.position.set(0, 0.16, -0.2); innerGlow.rotation.x = -Math.PI / 2; hearth.add(innerGlow);
    /* 장작 */
    for (var w = 0; w < 3; w++) {
      var log = cyl(0.055, 0.06, 0.8, 5, mat('#3a2a16'), (w - 1) * 0.14, 0.2 + w * 0.02, (w % 2 ? 0.05 : -0.05));
      log.rotation.z = Math.PI / 2; log.rotation.y = rnd(-0.2, 0.2); hearth.add(log);
    }
    root.add(hearth);
    INDOOR.hearthPos = { x: -2.4, z: -2.2 };
    var flame = addFlame(INDOOR.flames, { count: 64, radius: 0.4, height: 1.15, spread: 0.8, core: '#ffe08a', tip: '#e2502a', pos: { x: -2.4, y: 0.24, z: -2.2 }, light: 1.15, lightDist: 8.5, lightColor: '#ffb457' }, scene);
    flame.pts.position.y = 0.24;

    /* ── 참나무 상자(눈앞 은은한 황금빛) ── */
    var chest = new THREE.Group();
    chest.position.set(W.cabin.chest.x, 0, W.cabin.chest.z);
    var oakM = mat('#6b4a26'), oakD = mat('#573b1e'), bandM = mat('#7d6a3a');
    var cbody = box(0.94, 0.5, 0.6, oakM, 0, 0.25, 0); chest.add(cbody);
    var lid = box(0.96, 0.16, 0.62, oakD, 0, 0.58, 0); chest.add(lid);
    chest.add(box(1.0, 0.06, 0.66, oakD, 0, 0.5, 0));
    [-0.32, 0.32].forEach(function (bx) {
      chest.add(box(0.07, 0.56, 0.64, bandM, bx, 0.27, 0));
    });
    var lock = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 7), new THREE.MeshBasicMaterial({ color: '#ffd76a' }));
    lock.position.set(0, 0.5, 0.33); chest.add(lock);
    chest.userData.lock = lock;
    var chGlow = new THREE.PointLight('#ffd76a', 0.85, 3.6, 2); chGlow.position.set(0, 0.75, 0.4); chest.add(chGlow);
    INDOOR.chestLight = chGlow; INDOOR.chestLock = lock;
    root.add(chest);
    INDOOR.chest = chest;

    /* ── 나무 침대(북동쪽) ── */
    var bed = new THREE.Group();
    bed.position.set(2.3, 0, -1.9);
    var frameM = mat('#4f381d');
    bed.add(box(1.15, 0.24, 2.0, frameM, 0, 0.2, 0));
    bed.add(box(1.15, 0.75, 0.1, frameM, 0, 0.5, -0.98));
    bed.add(box(1.15, 0.5, 0.1, frameM, 0, 0.4, 0.98));
    var matt = box(1.05, 0.16, 1.9, mat('#b8a888'), 0, 0.4, 0); bed.add(matt);
    var blanket = box(1.08, 0.08, 1.1, mat('#7a4a33'), 0, 0.5, 0.4); bed.add(blanket);
    var pillow = box(0.6, 0.12, 0.35, mat('#d8cdb2'), 0, 0.53, -0.72); bed.add(pillow);
    root.add(bed);

    /* ── 식탁 + 의자 + 촛불(남서쪽) ── */
    var tbl = new THREE.Group();
    tbl.position.set(-2.2, 0, 1.7);
    var woodL = mat('#5c4327');
    tbl.add(box(1.3, 0.07, 0.85, woodL, 0, 0.74, 0));
    [[-0.56, -0.33], [0.56, -0.33], [-0.56, 0.33], [0.56, 0.33]].forEach(function (p) {
      tbl.add(box(0.09, 0.72, 0.09, frameM, p[0], 0.36, p[1]));
    });
    var candle = cyl(0.035, 0.04, 0.16, 6, mat('#e8dcc0'), 0.4, 0.86, 0);
    tbl.add(candle);
    var cflame = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffd76a' }));
    cflame.position.set(0.4, 0.98, 0); tbl.add(cflame);
    var clight = new THREE.PointLight('#ffca7a', 0.5, 3.2, 2); clight.position.set(0.4, 1.1, 0); tbl.add(clight);
    INDOOR.glows.push({ mesh: cflame, min: 0.7, max: 1.25, ph: 0.4 });
    root.add(tbl);
    var chair = new THREE.Group(); chair.position.set(-1.3, 0, 1.2);
    chair.add(box(0.4, 0.06, 0.4, woodL, 0, 0.44, 0));
    chair.add(box(0.4, 0.55, 0.05, woodL, 0, 0.72, -0.18));
    [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]].forEach(function (p) {
      chair.add(box(0.05, 0.44, 0.05, frameM, p[0], 0.22, p[1]));
    });
    root.add(chair);

    /* ── 벽에 걸린 옛 가문의 깃발(동벽) ── */
    var banner = new THREE.Group();
    banner.position.set(3.24, 1.95, -0.6);
    var pole = cyl(0.022, 0.022, 1.1, 6, mat('#3f2c17'), 0, 0, 0.12);
    pole.rotation.x = Math.PI / 2; banner.add(pole);
    var flagCloth = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.86), new THREE.MeshLambertMaterial({ color: '#2e3a56', side: THREE.DoubleSide }));
    flagCloth.position.set(0, -0.5, 0); banner.add(flagCloth);
    /* 문장: 금빛 검 + 등불 */
    var emblem = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), new THREE.MeshBasicMaterial({ color: '#c9a44c', transparent: true, opacity: 0.9 }));
    emblem.position.set(0, -0.48, 0.005); banner.add(emblem);
    var bl = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.3, 0.004), new THREE.MeshBasicMaterial({ color: '#f2dca6' }));
    bl.position.set(0, -0.42, 0.008); banner.add(bl);
    var lm2 = new THREE.Mesh(new THREE.CircleGeometry(0.075, 10), new THREE.MeshBasicMaterial({ color: '#ffca7a' }));
    lm2.position.set(0, -0.6, 0.008); banner.add(lm2);
    root.add(banner);
    /* 깃발 은은한 조명 */
    var banLight = new THREE.PointLight('#8fa4d8', 0.35, 3.0, 2); banLight.position.set(2.8, 1.9, -0.6); root.add(banLight);

    /* ── 작은 텃밭 느낌의 화분·항아리 소품 ── */
    var potM = mat('#7a4a33');
    var pot1 = cyl(0.16, 0.12, 0.26, 8, potM, 2.9, 0.13, 2.5); root.add(pot1);
    var plant = sharedBush('#4e6b34'); plant.scale.setScalar(0.8); plant.position.set(2.9, 0.24, 2.5); root.add(plant);
    var jar = cyl(0.14, 0.17, 0.3, 8, mat('#8a7355'), -3.0, 0.15, 0.6); root.add(jar);

    /* 조명 — 벽난로 암모션 + 앰비언트 */
    scene.add(new THREE.AmbientLight('#5a4636', 0.62));
    var moon = new THREE.DirectionalLight('#6a7ba8', 0.22); moon.position.set(-2, 4, 2); scene.add(moon);

    /* 실내 카메라 */
    var cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 40);
    INDOOR.cam = cam;
    INDOOR.boundMin = { x: W.cabin.minX, z: W.cabin.minZ };
    INDOOR.boundMax = { x: W.cabin.maxX, z: W.cabin.maxZ };
  }

  /* 실내 카메라: 플레이어를 향해 살짝 내려보는 부드러운 팔로우
   *  · 2026-12-26 1탄 — 오두막 오프닝(침대 기상 클로즈업 · 상자 클로즈업)용 카메라 오버라이드.
   *    INDOOR.camOverride(dt, px, pz, t) 가 { pos:[x,y,z], aim:[x,y,z], snap:bool } 를 돌려주면 그 포즈로 그린다.
   *    null 반환 → 기본 팔로우 카메라. */
  var camPos = new THREE.Vector3(), camAim = new THREE.Vector3();
  function indoorFollowPose(px, pz) {
    var tx = clamp(px, -2.2, 1.6), tz = clamp(pz, -1.6, 2.0);
    var gx = tx * 0.42 + clamp(px * 0.22, -1.2, 1.2), gz = tz + 3.15 + 0.9;
    return {
      pos: [clamp(gx, -2.6, 2.6), 2.85, clamp(gz, 4.4, 5.4)],
      aim: [tx * 0.5, 0.9, tz * 0.5 - 0.2]
    };
  }
  WORLD.indoorFollowPose = indoorFollowPose;
  WORLD.setIndoorCamOverride = function (fn) { INDOOR.camOverride = (typeof fn === 'function') ? fn : null; return !!INDOOR.camOverride; };
  function updateIndoorCamera(dt, px, pz, t) {
    var cam = INDOOR.cam;
    var ov = (typeof INDOOR.camOverride === 'function') ? INDOOR.camOverride(dt, px, pz, t) : null;
    if (ov && ov.pos && ov.aim) {
      camPos.set(ov.pos[0], ov.pos[1], ov.pos[2]);
      camAim.set(ov.aim[0], ov.aim[1], ov.aim[2]);
      if (ov.snap || !WORLD._camInit) { cam.position.copy(camPos); WORLD._camInit = true; }
      else cam.position.lerp(camPos, 1 - Math.pow(0.0001, dt));
      cam.lookAt(camAim.x, camAim.y, camAim.z);
      if (INDOOR.southWall) INDOOR.southWall.visible = cam.position.z < 2.8;
      return;
    }
    var fp = indoorFollowPose(px, pz);
    camPos.set(fp.pos[0], fp.pos[1], fp.pos[2]);
    camAim.set(fp.aim[0], fp.aim[1], fp.aim[2]);
    if (!WORLD._camInit) { cam.position.copy(camPos); WORLD._camInit = true; }
    cam.position.lerp(camPos, 1 - Math.pow(0.0001, dt));
    cam.lookAt(camAim.x, camAim.y, camAim.z);
    /* 남벽 다이오라마 — 카메라가 남쪽 바깥이면 남벽 숨김 */
    if (INDOOR.southWall) INDOOR.southWall.visible = cam.position.z < 2.8;
  }

  /* ============================================== 실외 — 다크엔진 3D 고향 마을 (act1_hometown_darkengine.js)
   * 바깥 배경(하늘·지형·흙길·건물·나무·소품·화염·파수견)은 ES 모듈의 r169 렌더러가 뒤 레이어(#a1Village3D)에 그리고,
   * 이 r147 씬은 플레이어·몬스터·드랍·투사체·이펙트만 투명 배경으로 위에 겹쳐 그린다.
   * 두 렌더러는 매 프레임 같은 카메라 포즈(WORLD.cam)를 쓰고, 지형 높이는 WORLD.groundY = 모듈 getHeight 하나만 쓴다. */
  function buildOutdoor() {
    var scene = new THREE.Scene();
    scene.background = null;                          // 투명 클리어 → 뒤의 다크엔진 마을이 비친다
    scene.fog = new THREE.FogExp2(0xf2bb88, 0.0066);  // 모듈과 같은 따뜻한 헤이즈 색
    WORLD.scene = scene;

    /* 골든아워 조명 — 뒤 마을의 태양(남동 낮은 고도)·하늘 채움과 같은 색감으로 동적 개체를 비춘다.
     * r147 은 레거시 색 모달(sRGB 출력 인코딩)이라 합계를 ~1.0 안으로 맞춘다 — 넘치면 캐릭터가 하얗게 날아간다. */
    scene.add(new THREE.HemisphereLight(0xbdd4f2, 0x8f6f4c, 0.50));
    var sun = new THREE.DirectionalLight(0xffc07a, 0.62);
    sun.position.set(0.50, 0.35, 0.66).normalize().multiplyScalar(40).add(new THREE.Vector3(-6, 0, 4));
    scene.add(sun);
    var fill = new THREE.DirectionalLight(0x9db8e0, 0.16);
    fill.position.set(-28, 20, -24);
    scene.add(fill);
    scene.add(new THREE.AmbientLight(0x6a5648, 0.24));

    /* 상호작용 닻 — 모듈 LAYOUT.campfire(1.45,0.75) 와 같은 좌표(로드 시 모듈 값으로 다시 맞춘다) */
    WORLD.campfirePos = { x: 1.45, z: 0.75 };
    WORLD.forgePos = { x: W.forge.x, z: W.forge.z, r: W.forge.r };
    WORLD.ground = null; WORLD.grass = null; WORLD.trees = [];

    WORLD.cam = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 220);

    /* 여신 초코 사당 — 광장 모닥불(1.45, 0.75) 곁, 여신 v3 3파츠 .glb(두상+몸체+다크엔진 헤어) + 광휘 + 바닥 금문양 */
    buildGoddessShrine(scene);
    /* #54 광장 중앙 빛기둥 — 촌장 대화(2단계) 뒤에만 표시(기본 숨김) */
    buildLightPillar(scene);
  }

  /* ============================================== 다크엔진 3D 마을 부트 (비동기 ES 모듈)
   * 부트 화면을 막지 않게 setTimeout 으로 미룬다. 모듈이 오면 높이·경계·충돌·스폰을 즉시 모듈 값으로 교체한다. */
  WORLD.initVillage3D = function () {
    if (!VILLAGE.enabled || VILLAGE.loading || VILLAGE.town || VILLAGE.error) return;
    VILLAGE.loading = true;
    var container = document.getElementById('a1Village3D');
    if (!container) { VILLAGE.loading = false; VILLAGE.error = 'no-container'; return; }
    var shortSide = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
    var qParam = new URLSearchParams(location.search).get('v3dquality');
    /* 모바일 가로(짧은 변 < 560)와 헤드리스 QA(SwiftShader)는 경량 품질(그림자 1024·들밀도↓) — QA 캡처는 ?v3dquality=high 로 강제 가능 */
    VILLAGE.quality = (qParam === 'high' || qParam === 'low') ? qParam : ((shortSide < 560 || navigator.webdriver) ? 'low' : 'high');
    import('./act1_hometown_darkengine.js?v=5').then(function (H) {
      if (!H || typeof H.createHometown3D !== 'function' || typeof H.getHeight !== 'function') {
        VILLAGE.loading = false; VILLAGE.error = 'module-invalid'; return;
      }
      VILLAGE.api = { getHeight: H.getHeight, isBlocked: H.isBlocked, COLLISION: H.COLLISION, SPAWNS: H.SPAWNS, LAYOUT: H.LAYOUT,
        /* 2026-12-26 — PR #782 확장 마을 자동 반영 + 목책 울타리 충돌 + 시야 오클루더 */
        isInVillageSafeZone: H.isInVillageSafeZone, isValidMonsterSpawn: H.isValidMonsterSpawn, BUILDING_FOOTPRINTS: H.BUILDING_FOOTPRINTS,
        inWheatField: H.inWheatField, inExpandedVillageGrounds: H.inExpandedVillageGrounds,
        VILLAGE_SAFE_ZONE: H.VILLAGE_SAFE_ZONE, PALISADE: H.PALISADE, PALISADE_WALL: H.PALISADE_WALL,
        resolvePalisadeMove: H.resolvePalisadeMove, palisadeGateAt: H.palisadeGateAt, isAtPalisadeWall: H.isAtPalisadeWall,
        FARM: H.FARM, BROOK: H.BROOK, WOODEN_SIGNS: H.WOODEN_SIGNS, sampleSignLabel: H.sampleSignLabel, OCCLUDER_GROUPS: H.OCCLUDER_GROUPS };
      WORLD.isInVillageSafeZone = function (x, z, r) { return H.isInVillageSafeZone(x, z, r || 0); };
      WORLD.inWheatField = function (x, z, r) { return typeof H.inWheatField === 'function' ? H.inWheatField(x, z, r || 0) : false; };
      WORLD.isValidMonsterSpawn = function (x, z, r) { return H.isValidMonsterSpawn(x, z, r == null ? 0.45 : r); };
      WORLD.resolvePalisadeMove = function (px, pz, nx, nz, r) { return H.resolvePalisadeMove(px, pz, nx, nz, r == null ? 0.38 : r); };
      /* 단일 기준표 — 높이·경계·충돌·스폰이 전부 모듈 값을 쓴다 */
      WORLD.groundY = H.getHeight;
      WORLD.campfirePos = { x: H.LAYOUT.campfire.x, z: H.LAYOUT.campfire.z };
      WORLD.colliders = H.COLLISION.circles.map(function (c) { return { x: c.x, z: c.z, r: c.r }; });
      var b = H.COLLISION.bounds;
      W.bounds = { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ };
      VILLAGE.bounds = { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ };
      var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      /* 내부 해상도 배율 — URL ?v3dscale=0.5~1 로 조절. 헤드리스 QA(SwiftShader)는 기본 0.5(저속 소프트 렌더 대응), 실기기·일반 브라우저는 1(원본 해상도) */
      var scaleParam = parseFloat(new URLSearchParams(location.search).get('v3dscale'));
      var renderScale = Number.isFinite(scaleParam) && scaleParam > 0 ? scaleParam : (navigator.webdriver ? 0.5 : 1);
      var town = H.createHometown3D({
        container: container, preset: 'square', quality: VILLAGE.quality,
        loadGLB: true, trees: true, reducedMotion: reduced,
        manualLoop: true, externalCamera: true, pixelRatioCap: 2,
        renderScale: renderScale,
        /* 헤드리스 QA(SwiftShader)는 그림자 패스를 꺼서 저프레임 붕괴를 막는다 — 실기기·일반 브라우저는 그림자 켜짐 */
        shadows: !navigator.webdriver
      });
      VILLAGE.renderScale = renderScale;
      VILLAGE.town = town;
      VILLAGE.terrainMesh = town.context && town.context.terrain ? town.context.terrain : null;
      WORLD.buildingSlots = ((town.context && town.context.buildings) || []).map(function (g, i) {
        return { slotId: 'darkengine:' + (g.name || ('building-' + i)), label: g.name || '다크엔진 건물', source: 'darkengine', glbPath: null, targetHeight: null };
      });
      town.ready.then(function () {
        if (VILLAGE.town !== town) return;
        syncVillagePropSlots(town);
        addChiefHouseExterior(town);
        addDoorSignifiers(town);
        VILLAGE.ready = true;
        VILLAGE.loading = false;
        /* 2026-12-26 — 모듈 로드 직후 몬스터 스폰 재검증(지붕·안전지대·문 통로 밖으로 이주) */
        if (typeof WORLD.onVillageReady === 'function') { try { WORLD.onVillageReady(); } catch (e) { /* noop */ } }
      }).catch(function (e) {
        /* 렌더러 생성 실패 등 — 빈 화면을 준비 완료로 보고하지 않는다 */
        VILLAGE.readyError = String((e && e.message) || e);
        VILLAGE.error = VILLAGE.readyError;
        VILLAGE.loading = false;
      });
    }).catch(function (e) {
      VILLAGE.error = String((e && e.message) || e);
      VILLAGE.loading = false;
    });
  };

  function syncVillagePropSlots(town) {
    var ctx = town.context || {};
    var st = ctx.glbStatus || {};
    WORLD.propSlots = (ctx.glbSlots || []).map(function (s, i) {
      var src = st[s.key] || (s.placed ? 'glb' : 'pending');
      return {
        slotId: 'darkengine:' + s.key + ':' + i, type: 'prop-' + s.key, label: 'DarkEngine ' + s.key,
        source: src, glbPath: null, tint: s.tint, roughness: s.roughness, metalness: s.metalness,
        x: s.x, z: s.z, groundY: worldHeight(s.x, s.z), glbError: src === 'fallback' ? 'load-failed' : null
      };
    });
  }

  /* 다크엔진 카메라(r169)를 게임 카메라(r147) 포즈에 매 프레임 맞춘다 — 두 레이어의 원근이 정확히 일치 */
  function syncVillageCamera() {
    var town = VILLAGE.town, sc = WORLD.cam;
    if (!town || !sc) return;
    var gc = town.getCamera();
    if (!gc) return;
    gc.position.set(sc.position.x, sc.position.y, sc.position.z);
    gc.quaternion.set(sc.quaternion.x, sc.quaternion.y, sc.quaternion.z, sc.quaternion.w);
    gc.fov = sc.fov;
    gc.aspect = sc.aspect;
    gc.far = 620; gc.near = 0.1;
    gc.updateProjectionMatrix();
    gc.updateMatrixWorld(true);
  }

  function villageLive() {
    return !!(VILLAGE.town && !VILLAGE.error && VILLAGE.town.getRenderer && VILLAGE.town.getRenderer());
  }

  var _blobMat = null, _blobGeo = null;
  function makeBlobShadow(radius) {
    try {
      if (!_blobMat) {
        var cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
        var c2 = cv.getContext('2d');
        var grd = c2.createRadialGradient(64, 64, 4, 64, 64, 62);
        grd.addColorStop(0, 'rgba(18,10,4,0.55)');
        grd.addColorStop(0.55, 'rgba(18,10,4,0.30)');
        grd.addColorStop(1, 'rgba(18,10,4,0)');
        c2.fillStyle = grd; c2.fillRect(0, 0, 128, 128);
        _blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false });
        _blobGeo = new THREE.PlaneGeometry(1, 1);
      }
      var m = new THREE.Mesh(_blobGeo, _blobMat);
      m.rotation.x = -Math.PI / 2;
      m.scale.set(radius * 2.6, radius * 2.6, 1);
      m.position.y = 0.035;
      m.renderOrder = 2;
      return m;
    } catch (e) { return null; }
  }
  WORLD.makeBlobShadow = makeBlobShadow;

  /* 2026-12-26 접지 그림자 토글 — 절차 더미와 실제 3D 리그에 각각 a1Blob 이 있을 수 있어 전부 켜고 끈다 */
  function setPlayerBlobVisible(playerGroup, vis) {
    if (!playerGroup || typeof playerGroup.traverse !== 'function') return 0;
    var n = 0;
    playerGroup.traverse(function (o) { if (o && o.name === 'a1Blob') { o.visible = !!vis; n++; } });
    return n;
  }

  /* ============================================== 진입/전환 */
  WORLD.enterIndoor = function (playerGroup) {
    WORLD.mode = 'indoor';
    playerGroup.position.set(W.cabin.spawn.x, 0, W.cabin.spawn.z);
    playerGroup.rotation.y = W.cabin.spawn.yaw;
    WORLD.camera = INDOOR.cam;
    if (playerGroup.parent !== INDOOR.scene) INDOOR.scene.add(playerGroup);
    setPlayerBlobVisible(playerGroup, false);
    setCabinLayerVisible(cabinLive());
    setChiefLayerVisible(false);
    if (cabinLive()) CABIN3D.forceRender = true;
  };
  WORLD.exitToOutdoor = function (playerGroup) {
    WORLD.mode = 'outdoor';
    /* 오두막 문밖 — 모듈 SPAWNS.cabinDoor(-19.3, 16.0, yaw π/2) 에 정확히 선다 */
    var sp = WORLD.getOutdoorSpawn();
    playerGroup.position.set(sp.x, worldHeight(sp.x, sp.z), sp.z);
    playerGroup.rotation.y = sp.yaw;
    WORLD.camera = WORLD.cam;
    if (playerGroup.parent !== WORLD.scene) WORLD.scene.add(playerGroup);
    setPlayerBlobVisible(playerGroup, true);
    setCabinLayerVisible(false);
    setChiefLayerVisible(false);
    VILLAGE.forceRender = true;
  };
  /* ── 촌장집 실내 진입/퇴장 — 오두막과 같은 r147 오버레이 · r169 촌장집 레이어 ── */
  WORLD.getChiefAnchors = function () {
    var a = (CHIEF3D.house && CHIEF3D.house.anchors) || null;
    return {
      spawn: { x: CHIEF.spawn.x, z: CHIEF.spawn.z, yaw: CHIEF.spawn.yaw },
      chief: a && a.chief ? { x: a.chief.x, z: a.chief.z, yaw: a.chief.yaw || 0 } : { x: CHIEF.chief.x, z: CHIEF.chief.z, yaw: 0 },
      desk: a && a.desk ? { x: a.desk.x, z: a.desk.z, topY: a.desk.topY } : { x: 0.85, z: -1.75, topY: 0.86 },
      door: a && a.door ? { x: a.door.x, z: a.door.z } : { x: CHIEF.doorIn.x, z: CHIEF.doorIn.z }
    };
  };
  WORLD.enterChiefHouse = function (playerGroup) {
    WORLD.mode = 'chief';
    var an = WORLD.getChiefAnchors();
    playerGroup.position.set(an.spawn.x, 0, an.spawn.z);
    playerGroup.rotation.y = an.spawn.yaw;
    WORLD.camera = INDOOR.cam;
    if (playerGroup.parent !== INDOOR.scene) INDOOR.scene.add(playerGroup);
    setPlayerBlobVisible(playerGroup, false);
    setCabinLayerVisible(false);
    setChiefLayerVisible(chiefLive());
    if (chiefLive()) CHIEF3D.forceRender = true;
    /* #80 촌장집 입장 이팩트 — 햇살·촛불·후광·먼지가 잠시 환하게 번진다 */
    if (CHIEF3D.house && CHIEF3D.house.setEntryFlare) CHIEF3D.house.setEntryFlare(1);
  };
  WORLD.exitChiefHouse = function (playerGroup) {
    WORLD.mode = 'outdoor';
    var sp = CHIEF.exit || { x: 1.86, z: -10.19, yaw: -0.134 };
    playerGroup.position.set(sp.x, worldHeight(sp.x, sp.z), sp.z);
    playerGroup.rotation.y = sp.yaw;
    WORLD.camera = WORLD.cam;
    if (playerGroup.parent !== WORLD.scene) WORLD.scene.add(playerGroup);
    setPlayerBlobVisible(playerGroup, true);
    setChiefLayerVisible(false);
    VILLAGE.forceRender = true;
  };
  /* 촌장집 상호작용 대상: 'chief'(촌장님) | 'chiefDoor'(밖으로 나가기) | null */
  WORLD.chiefTarget = function (px, pz, letterDone) {
    if (Math.sqrt(Math.pow(px - CHIEF.chief.x, 2) + Math.pow(pz - CHIEF.chief.z, 2)) < CHIEF.chief.r) return letterDone ? 'chiefAfter' : 'chief';
    if (Math.sqrt(Math.pow(px - CHIEF.doorIn.x, 2) + Math.pow(pz - CHIEF.doorIn.z, 2)) < CHIEF.doorIn.r) return 'chiefDoor';
    return null;
  };
  /* 실내(촌장집) 충돌 — 모듈 colliders(13원) + bounds(±3.74·±3.14) · R 0.30 */
  WORLD.chiefCollide = function (px, pz) {
    var R = 0.30, b = (CHIEF3D.house && CHIEF3D.house.bounds) || { minX: -3.74, maxX: 3.74, minZ: -3.14, maxZ: 3.14 };
    var cs = (CHIEF3D.house && CHIEF3D.house.colliders) || [];
    var hit = false;
    if (px < b.minX + R) { px = b.minX + R; hit = true; }
    if (px > b.maxX - R) { px = b.maxX - R; hit = true; }
    if (pz < b.minZ + R) { pz = b.minZ + R; hit = true; }
    if (pz > b.maxZ - R) { pz = b.maxZ - R; hit = true; }
    for (var it = 0; it < 2; it++) {
      for (var i = 0; i < cs.length; i++) {
        var c = cs[i], ox = px - c.x, oz = pz - c.z, rr = c.r + R;
        if (ox * ox + oz * oz < rr * rr) {
          var d = Math.sqrt(ox * ox + oz * oz) || 0.001;
          px = c.x + ox / d * rr; pz = c.z + oz / d * rr; hit = true;
        }
      }
    }
    if (px < b.minX + R) px = b.minX + R;
    if (px > b.maxX - R) px = b.maxX - R;
    if (pz < b.minZ + R) pz = b.minZ + R;
    if (pz > b.maxZ - R) pz = b.maxZ - R;
    return { x: px, z: pz, hit: hit };
  };
  /* 촌장집 카메라 — 8.0×6.8m 서재를 남쪽에서 내려다보는 디오라마 팔로우(남벽·천장은 cullForCamera 가 숨김) */
  function updateChiefCamera(dt, px, pz, t) {
    var cam = INDOOR.cam;
    if (!cam) return;
    /* #50 촌장 첫 만남 시선 줌 등 외부 카메라 연출(전투 모듈이 매 프레임 제공) */
    if (CHIEF3D.camOverride) {
      var ov = null;
      try { ov = CHIEF3D.camOverride(dt, px, pz, t); } catch (e) { ov = null; }
      if (ov && ov.pos && ov.aim) {
        cam.position.set(ov.pos[0], ov.pos[1], ov.pos[2]);
        cam.lookAt(ov.aim[0], ov.aim[1], ov.aim[2]);
        if (INDOOR.southWall) INDOOR.southWall.visible = false;
        return;
      }
    }
    var tx = clamp(px, -2.4, 2.6), tz = clamp(pz, -1.6, 2.2);
    var gx = tx * 0.40 + 0.85, gz = tz + 3.15 + 1.75;
    camPos.set(clamp(gx, -1.6, 3.0), 3.45, clamp(gz, 5.2, 6.55));
    camAim.set(tx * 0.46 + 0.22, 0.86, tz * 0.46 - 0.32);
    if (!WORLD._chiefCamInit) { cam.position.copy(camPos); WORLD._chiefCamInit = true; }
    cam.position.lerp(camPos, 1 - Math.pow(0.0001, dt));
    cam.lookAt(camAim.x, camAim.y, camAim.z);
    if (INDOOR.southWall) INDOOR.southWall.visible = false;
  }
  WORLD.updateChiefCamera = updateChiefCamera;
  WORLD.setChiefMeet = function (on) { CHIEF3D.meetOn = on ? 1 : 0; CHIEF3D.camOverride = on ? (WORLD._chiefMeetCam || null) : null; if (CHIEF3D.holdReady === undefined) {} return !!on; };
  WORLD.setChiefCamOverride = function (fn) { CHIEF3D.camOverride = (typeof fn === 'function') ? fn : null; return !!CHIEF3D.camOverride; };
  WORLD.kickChiefDoor = function () { CHIEF3D.doorPulse = 0.9; if (CHIEF3D.forceRender !== undefined) CHIEF3D.forceRender = true; return CHIEF3D.doorPulse; };
  WORLD.setChiefMeetCam = function (fn) { WORLD._chiefMeetCam = (typeof fn === 'function') ? fn : null; if (!CHIEF3D.meetOn && CHIEF3D.camOverride === null) CHIEF3D.camOverride = null; return true; };
  /* 문밖 스폰 좌표 단일 기준 — 모듈 SPAWNS.cabinDoor (로드 전에는 같은 좌표의 대체값) */
  WORLD.getOutdoorSpawn = function () {
    var sp = VILLAGE.api && VILLAGE.api.SPAWNS && VILLAGE.api.SPAWNS.cabinDoor;
    if (sp) return { x: sp.x, z: sp.z, yaw: sp.yaw };
    return { x: -19.3, z: 16.0, yaw: Math.PI / 2 };
  };

  /* 실내 상호작용 대상 감지: 'chest' | 'door' | null */
  WORLD.indoorTarget = function (px, pz, chestDone) {
    if (!chestDone && Math.sqrt(Math.pow(px - INDOOR.chestPos.x, 2) + Math.pow(pz - INDOOR.chestPos.z, 2)) < INDOOR.chestPos.r) return 'chest';
    if (Math.sqrt(Math.pow(px - INDOOR.doorPos.x, 2) + Math.pow(pz - INDOOR.doorPos.z, 2)) < INDOOR.doorPos.r) return 'door';
    return null;
  };

  /* 실외 충돌 — 다크엔진 마을 기준표(COLLISION.circles 17 · COLLISION.bounds · isBlocked)만 쓴다.
   *  · 원형 콜라이더 깊이 밀어내기 pen + 0.001(SKIN) · 최대 3회 반복
   *  · r*0.5 초과 이동(회피 구르기 등)은 서브스텝으로 나눠 얇은 장애물 관통 방지
   *  · 경계는 COLLISION.bounds 안쪽(플레이어 반경 여유)으로 클램프 · 비유한 좌표는 직전 위치로 되돌린다 */
  var SKIN = 0.001, SUBSTEP_FACTOR = 0.5, PLAYER_R = 0.45;
  function villageCollide(px, pz, fromX, fromZ) {
    var api = VILLAGE.api;
    var x = px, z = pz, hit = false;
    var sx = (fromX == null ? px : fromX), sz = (fromZ == null ? pz : fromZ);
    if (!Number.isFinite(sx) || !Number.isFinite(sz)) { sx = Number.isFinite(x) ? x : 0; sz = Number.isFinite(z) ? z : 0; }
    if (!Number.isFinite(x) || !Number.isFinite(z)) { x = sx; z = sz; hit = true; }
    var b = api.COLLISION.bounds, cs = api.COLLISION.circles;
    var dx = x - sx, dz = z - sz, moveDist = Math.sqrt(dx * dx + dz * dz);
    var steps = moveDist > PLAYER_R * SUBSTEP_FACTOR ? Math.min(8, Math.ceil(moveDist / (PLAYER_R * SUBSTEP_FACTOR))) : 1;
    for (var s = 1; s <= steps; s++) {
      var cx = sx + dx * s / steps, cz = sz + dz * s / steps;
      for (var it = 0; it < 3; it++) {
        var pushed = false;
        for (var i = 0; i < cs.length; i++) {
          var c = cs[i];
          var ox = cx - c.x, oz = cz - c.z, rr = c.r + PLAYER_R + SKIN;
          var d2 = ox * ox + oz * oz;
          if (d2 < rr * rr) {
            var d = Math.sqrt(d2) || 0.001;
            cx = c.x + ox / d * rr; cz = c.z + oz / d * rr;
            pushed = true; hit = true;
          }
        }
        if (!pushed) break;
      }
      var loX = b.minX + PLAYER_R, hiX = b.maxX - PLAYER_R, loZ = b.minZ + PLAYER_R, hiZ = b.maxZ - PLAYER_R;
      if (cx < loX) { cx = loX; hit = true; }
      if (cx > hiX) { cx = hiX; hit = true; }
      if (cz < loZ) { cz = loZ; hit = true; }
      if (cz > hiZ) { cz = hiZ; hit = true; }
      /* 최종 안전 확인 — 모듈 isBlocked 가 막힘이면 이번 스텝을 버리고 직전 유효 위치로 되돌린다 */
      if (api.isBlocked(cx, cz, PLAYER_R)) { cx = sx; cz = sz; hit = true; break; }
      x = cx; z = cz;
    }
    return hit ? { x: x, z: z, hit: true } : null;
  }
  WORLD.outdoorCollide = function (px, pz, fromX, fromZ) {
    if (VILLAGE.api) return villageCollide(px, pz, fromX, fromZ);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
    var bx = Math.max(-33, Math.min(48.5, px)), bz = Math.max(-46, Math.min(26, pz));
    return (bx !== px || bz !== pz) ? { x: bx, z: bz, hit: true } : null;   // 모듈 로드 전 임시 경계
  };

  /* 실내 충돌 — 다크엔진 실내 모듈의 colliders(12원) + bounds 단일 기준. 모듈 로드 전에는 대체값.
   *  · 문(동벽 z 1.45 ± 0.5)이 열려 있으면 그 폭만큼 x 를 밖(3.95)까지 통과 허용 → 문밖 전환
   *  · 벽 안쪽 여유 R = 0.30m */
  WORLD.indoorCollide = function (px, pz) {
    if (cabinLive() && CABIN3D.cabin.colliders && CABIN3D.cabin.bounds) {
      var R = 0.30, b2 = CABIN3D.cabin.bounds, cs2 = CABIN3D.cabin.colliders;
      var doorC = W.cabin.door, dz = doorC.zSpan || 0.5;
      var atDoor = Math.abs(pz - doorC.z) < dz;
      var maxX2 = (INDOOR.doorOpen && atDoor) ? 3.95 : Math.max(b2.maxX - R, W.cabin.maxX - 0.38);
      var hit2 = false;
      if (px < b2.minX + R) { px = b2.minX + R; hit2 = true; }
      if (px > maxX2) { px = maxX2; hit2 = true; }
      if (pz < b2.minZ + R) { pz = b2.minZ + R; hit2 = true; }
      if (pz > b2.maxZ + R) { pz = b2.maxZ + R; hit2 = true; }
      for (var it = 0; it < 2; it++) {
        for (var i = 0; i < cs2.length; i++) {
          var c = cs2[i], ox = px - c.x, oz = pz - c.z, rr = c.r + R;
          if (ox * ox + oz * oz < rr * rr) {
            var d = Math.sqrt(ox * ox + oz * oz) || 0.001;
            px = c.x + ox / d * rr; pz = c.z + oz / d * rr; hit2 = true;
          }
        }
      }
      if (px < b2.minX + R) px = b2.minX + R;
      if (pz < b2.minZ + R) pz = b2.minZ + R;
      if (pz > b2.maxZ + R) pz = b2.maxZ + R;
      if (!(INDOOR.doorOpen && atDoor) && px > maxX2) px = maxX2;
      return { x: px, z: pz, hit: hit2 };
    }
    var minX = W.cabin.minX, maxX = W.cabin.maxX, minZ = W.cabin.minZ, maxZ = W.cabin.maxZ;
    if (!INDOOR.doorOpen && px > maxX - 0.4) px = maxX - 0.4;
    var moved = false;
    if (px < minX) { px = minX; moved = true; }
    if (pz < minZ) { pz = minZ; moved = true; }
    if (pz > maxZ) { pz = maxZ; moved = true; }
    if (px > maxX + 0.6) { px = maxX + 0.6; moved = true; }
    /* 가구 충돌: 침대·식탁·벽난로·상자 */
    var furn = [
      { x: 2.3, z: -1.9, r: 1.15 },
      { x: -2.2, z: 1.7, r: 0.95 },
      { x: -2.4, z: -2.2, r: 1.05 }
    ];
    furn.push({ x: W.cabin.chest.x, z: W.cabin.chest.z, r: 0.72 });
    for (var j = 0; j < furn.length; j++) {
      var fc = furn[j];
      var dx = px - fc.x, dz2 = pz - fc.z;
      var rr2 = fc.r;
      if (dx * dx + dz2 * dz2 < rr2 * rr2) {
        var dd = Math.sqrt(dx * dx + dz2 * dz2) || 0.001;
        px = fc.x + dx / dd * rr2; pz = fc.z + dz2 / dd * rr2;
      }
    }
    return { x: px, z: pz, hit: moved };
  };

  /* ============================================== 애니메이션 루프용 틱 */
  WORLD.tick = function (t, dt) {
    var i;
    WORLD._rafTime = t;
    for (i = 0; i < WORLD.fires.length; i++) { WORLD.fires[i].uni.uTime.value = t; }
    for (i = 0; i < WORLD.torches.length; i++) { WORLD.torches[i].uni.uTime.value = t; }
    for (i = 0; i < INDOOR.flames.length; i++) { INDOOR.flames[i].uni.uTime.value = t; }
    for (i = 0; i < INDOOR.glows.length; i++) {
      var gl = INDOOR.glows[i];
      var s = gl.min + (Math.sin(t * 2.4 + gl.ph) * 0.5 + 0.5) * (gl.max - gl.min);
      gl.mesh.material.color.setRGB(1 * s, 0.79 * s, 0.48 * s);
    }
    /* 모닥불 불빛 흔들림 */
    for (i = 0; i < WORLD.fires.length; i++) {
      var li2 = WORLD.fires[i].lightObj;
      if (li2) li2.intensity = WORLD.fires[i].light * (0.88 + Math.sin(t * 9 + i * 2.7) * 0.12);
    }
    /* 여신 초코 사당 — 3D 조립체 둥실거림 · 다크엔지 헤어 바람 · 광휘 맥박 · 바닥 금문양 */
    if (GODDESS.grp) {
      var GD = CFG.GODDESS || {};
      var gaw = !!GODDESS.awakened;
      if (GODDESS.fig) GODDESS.fig.position.y = (GODDESS.fig.userData.baseY || 0) + Math.sin(t * 1.15) * (GD.bob || 0);
      if (GODDESS.hair) GODDESS.hair.update(t);
      if (gaw) {
        if (GODDESS.aura) GODDESS.aura.material.opacity = 0.42 + 0.12 * Math.sin(t * 1.7);
        if (GODDESS.ring) GODDESS.ring.material.opacity = 0.36 + 0.14 * Math.sin(t * 2.1);
        if (GODDESS.ring2) GODDESS.ring2.material.opacity = 0.2 + 0.1 * Math.sin(t * 1.3 + 1.0);
        if (GODDESS.light) GODDESS.light.intensity = 0.82 + 0.14 * Math.sin(t * 2.3);
      } else {
        /* 잠든 성소 — 여신 비노출 · 은은한 잠든 빛만 */
        if (GODDESS.aura) GODDESS.aura.material.opacity = 0.10 + 0.03 * Math.sin(t * 0.9);
        if (GODDESS.ring) GODDESS.ring.material.opacity = 0.07 + 0.025 * Math.sin(t * 1.1);
        if (GODDESS.ring2) GODDESS.ring2.material.opacity = 0.045;
        if (GODDESS.light) GODDESS.light.intensity = 0.22 + 0.04 * Math.sin(t * 1.3);
      }
    }
    updateLightPillar(t, dt);
    /* #75 문 시그니파이어 숨쉬기 */
    for (i = 0; i < DOOR_GLOW.items.length; i++) { var dgi = DOOR_GLOW.items[i]; if (dgi.mat) dgi.mat.opacity = dgi.base + dgi.amp * Math.sin(t * dgi.sp + dgi.ph); }
    /* 실내 — 다크엔진 3D 오두막 실내(PR #757)를 r169 렌더러로 그린다(뒤 레이어 #a1Cabin3D).
     * 헤드리스 QA(SwiftShader)는 부담을 줄여 4프레임에 1번만 그린다(실기기·일반 브라우저는 매 프레임). */
    if (WORLD.mode === 'indoor' && cabinLive()) {
      cFrame++;
      var cDue = !navigator.webdriver || (cFrame % C_RENDER_MODULO === 0) || CABIN3D.forceRender === true;
      if (cDue) { CABIN3D.forceRender = false; renderCabin(dt); }
    }
    /* 촌장집 실내(PR #762) — r169 렌더러(#a1Chief3D). 헤드리스 QA는 4프레임에 1번(실기기·일반 브라우저는 매 프레임). */
    if (WORLD.mode === 'chief') {
      chFrame++;
      var chDue = !navigator.webdriver || (chFrame % C_RENDER_MODULO === 0) || CHIEF3D.forceRender === true;
      if (chDue) { CHIEF3D.forceRender = false; renderChief(dt, t); }
    }
    /* 실외 — 다크엔진 3D 마을을 게임 카메라 포즈로 갱신·렌더(뒤 레이어). 실내에서는 쉰다.
     * 헤드리스 QA(SwiftShader)는 마을 렌더가 프레임당 ~0.3초로 비싸므로 4프레임에 1번만 그린다(검증용 조건부).
     * 실기기·일반 브라우저는 매 프레임. */
    if (WORLD.mode === 'outdoor' && villageLive()) {
      vFrame++;
      var due = !navigator.webdriver || (vFrame % V_RENDER_MODULO === 0) || VILLAGE.forceRender === true;
      if (due) {
        VILLAGE.forceRender = false;
        syncVillageCamera();
        VILLAGE.town.update(dt);
      }
    }
  };
  var V_RENDER_MODULO = 12, vFrame = 0, C_RENDER_MODULO = 4, cFrame = 0, chFrame = 0;
  /* QA·캡처용: 지금 이 카메라 포즈로 마을을 즉시 한 번 그리고 두 레이어를 맞춘다 */
  WORLD.forceVillageRender = function () {
    if (WORLD.mode !== 'outdoor') {
      if (WORLD.mode === 'chief') { if (chiefLive()) renderChief(0.016, WORLD._rafTime || 0); }
      else if (cabinLive()) renderCabin(0.016);
      if (WORLD.renderer && WORLD.camera) WORLD.renderer.render(INDOOR.scene, WORLD.camera);
      return WORLD.mode === 'chief' ? chiefLive() : cabinLive();
    }
    if (!villageLive()) return false;
    syncVillageCamera();
    VILLAGE.town.update(0.016);
    VILLAGE.forceRender = false;
    if (WORLD.renderer && WORLD.camera) WORLD.renderer.render(WORLD.scene, WORLD.camera);
    return true;
  };
  /* #88-b (2026-12-29) — 다른 존(사냥터·실내)에 있을 때 마을 다크엔진을 미리 1프레임 그려 둔다.
   *  마을로 돌아오는 전환 페이드 뒤에서 호출 → 첫 프레임의 셰이더·그림자맵 지연 제거(되돌아오자마자 허공이 비치지 않게). */
  WORLD.warmVillage = function () {
    if (!villageLive()) return false;
    if (WORLD.mode === 'outdoor') return true;
    try {
      var town = VILLAGE.town, gc = town && town.getCamera && town.getCamera();
      if (gc) {
        /* 지금 카메라는 다른 존을 보고 있으니 — 마을 광장을 내려다보는 임시 포즈로 1프레임 */
        gc.position.set(2.0, 22.0, 24.0); gc.lookAt(0, 1.5, 0);
        gc.fov = 46; gc.aspect = (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 720);
        gc.updateProjectionMatrix(); gc.updateMatrixWorld(true);
      }
      town.update(0.016);
      syncVillageCamera();   /* WORLD.cam 포즈로 원복(다음 프레임부터 평소처럼 동기화) */
      VILLAGE.forceRender = true;
      return true;
    } catch (e) { return false; }
  };
  WORLD.forceCabinRender = function () {
    if (!cabinLive()) return false;
    renderCabin(0.016);
    if (WORLD.renderer && INDOOR.cam) WORLD.renderer.render(INDOOR.scene, INDOOR.cam);
    return true;
  };
  WORLD.forceChiefRender = function (t) {
    if (!chiefLive()) return false;
    renderChief(0.016, typeof t === 'number' ? t : (WORLD._rafTime || 0));
    if (WORLD.renderer && INDOOR.cam) WORLD.renderer.render(INDOOR.scene, INDOOR.cam);
    return true;
  };

  /* ============================================== 다크엔진 3D 오두막 실내 부트 (ES 모듈 · Three r169)
   * act1_cabin_interior_darkengine.js 의 createDarkEngineCabinInterior — 방 6.5×5.5m 절차 PBR·강돌 벽난로·3겹 GLSL 불꽃·
   * 유품 상자 뚜껑(setChestOpen 0..1)·서벽 창가 햇살·컷어웨이(cullForCamera).
   * 닫을 때: 이전 박스형 실내(INDOOR.root)를 숨기고 r147 실내 씬은 투명 배경으로 플레이어·금줄·마커만 그린다. */
  function makeDoorPortalTexture(T3) {
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
    var c2 = cv.getContext('2d');
    var g = c2.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,242,210,1)'); g.addColorStop(0.45, 'rgba(255,215,152,0.96)'); g.addColorStop(1, 'rgba(255,182,106,0.9)');
    c2.fillStyle = g; c2.fillRect(0, 0, 64, 128);
    var v = c2.createLinearGradient(0, 0, 64, 0);
    v.addColorStop(0, 'rgba(52,30,12,0.6)'); v.addColorStop(0.14, 'rgba(52,30,12,0)'); v.addColorStop(0.86, 'rgba(52,30,12,0)'); v.addColorStop(1, 'rgba(52,30,12,0.6)');
    c2.fillStyle = v; c2.fillRect(0, 0, 64, 128);
    var t = new T3.CanvasTexture(cv); t.colorSpace = T3.SRGBColorSpace; t.needsUpdate = true; return t;
  }

  function applyCabinActive() {
    if (INDOOR.root) INDOOR.root.visible = false;          // 이전 박스형 실내 placeholder 숨김
    if (INDOOR.scene) { INDOOR.scene.background = null; INDOOR.scene.fog = null; }
    for (var i = 0; i < INDOOR.flames.length; i++) {
      var f = INDOOR.flames[i];
      if (f.pts) f.pts.visible = false;
      if (f.lightObj) { f.lightObj.position.set(-1.85, 0.75, -1.95); f.lightObj.intensity = 1.25; f.light = 0; }
    }
    /* 플레이어 아바타가 다크엔진 실내의 화덕·촛불 색감과 어울리게 따뜨한 보조광 */
    if (!INDOOR.fillLight) {
      INDOOR.fillLight = new THREE.PointLight('#ffcf96', 0.86, 11, 2);
      INDOOR.fillLight.position.set(0.3, 2.3, 0.8);
      INDOOR.scene.add(INDOOR.fillLight);
      INDOOR.cabinAmbient = new THREE.AmbientLight('#806a54', 0.34);
      INDOOR.scene.add(INDOOR.cabinAmbient);
    }
    INDOOR.cabinActive = true;
  }

  function resizeCabin() {
    var r = CABIN3D.renderer; if (!r) return;
    var w = window.innerWidth || 1280, h = window.innerHeight || 720;
    var pr = Math.min(window.devicePixelRatio || 1, 2);
    var s = CABIN3D.renderScale || 1;
    r.setPixelRatio(pr);
    r.setSize(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), false);
    var c = CABIN3D.camera;
    if (c) { c.aspect = w / Math.max(1, h); c.updateProjectionMatrix(); }
  }

  function renderCabin(dt) {
    if (!cabinLive()) return;
    var C = CABIN3D, cam = INDOOR.cam;
    if (!cam) return;
    /* 유품 상자 뚜껑 — setChestOpen(0..1)을 부드럽게 이어 진다(상호작용 → 회상 → 유품 수령 동기화) */
    var k = Math.min(1, dt * 3.4);
    if (C.chestOpen !== C.chestTarget) {
      C.chestOpen += (C.chestTarget - C.chestOpen) * k;
      if (Math.abs(C.chestTarget - C.chestOpen) < 0.004) C.chestOpen = C.chestTarget;
    }
    C.cabin.setChestOpen(C.chestOpen);
    /* 나무 문 열림 — 모듈 문은 배치 고정이라, 문 열림 시 문틈을 따뜨한 역광 포털로 채워 연린 문을 보여 준다 */
    var dTarget = INDOOR.doorOpen ? 1 : 0;
    C.doorGlowT += (dTarget - C.doorGlowT) * Math.min(1, dt * 4.2);
    /* #75 문 자동 출입 — 문짝 스윙 없이 문에 은은한 반투명 빛만 상시(숨쉬는 빛) */
    var dgT = WORLD._rafTime || 0;
    if (C.doorGlowMat) C.doorGlowMat.opacity = 0.30 + 0.08 * Math.sin(dgT * 2.0) + C.doorGlowT * 0.55;
    if (C.doorHaloMat) C.doorHaloMat.opacity = 0.20 + 0.06 * Math.sin(dgT * 1.7 + 0.8) + C.doorGlowT * 0.35;
    /* #50 문짝 스윙(다크엔진 문짝 피벗) + 빛줄기 틈 */
    if (C.cabin && C.cabin.setDoorOpen) C.cabin.setDoorOpen(dTarget);
    var cDo = (C.cabin && C.cabin.getDoorOpen) ? C.cabin.getDoorOpen() : 0;
    CABIN3D.doorOpen = cDo;
    cam.updateMatrixWorld(true);
    var c3 = C.camera;
    c3.position.set(cam.position.x, cam.position.y, cam.position.z);
    c3.quaternion.set(cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w);
    c3.fov = cam.fov; c3.aspect = cam.aspect; c3.near = 0.05; c3.far = 80;
    c3.updateProjectionMatrix(); c3.updateMatrixWorld(true);
    C.cabin.cullForCamera(c3.position);
    C.cabin.update(dt);
    C.renderer.render(C.scene, c3);
    C.frames++;
  }

  WORLD.initCabin3D = function () {
    if (!CABIN3D.enabled || CABIN3D.loading || CABIN3D.cabin || CABIN3D.error) return;
    CABIN3D.loading = true;
    var container = document.getElementById('a1Cabin3D');
    if (!container) { CABIN3D.error = 'no-container'; CABIN3D.loading = false; return; }
    var shortSide = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
    var qParam = new URLSearchParams(location.search).get('v3dquality');
    CABIN3D.quality = (qParam === 'high' || qParam === 'low') ? qParam : ((shortSide < 560 || navigator.webdriver) ? 'low' : 'high');
    var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var scaleParam = parseFloat(new URLSearchParams(location.search).get('v3dscale'));
    CABIN3D.renderScale = Number.isFinite(scaleParam) && scaleParam > 0 ? Math.min(1, scaleParam) : (navigator.webdriver ? 0.5 : 1);
    Promise.all([import('./act1_cabin_interior_darkengine.js?v=2'), import('three')]).then(function (mods) {
      var M = mods[0], T3 = mods[1];
      if (!M || typeof M.createDarkEngineCabinInterior !== 'function' || !T3 || !T3.WebGLRenderer) {
        CABIN3D.error = 'module-invalid'; CABIN3D.loading = false; return;
      }
      if (CABIN3D.cabin) { CABIN3D.loading = false; return; }
      var cabin = null, renderer3 = null, scene3 = null, camera3 = null, portalMat = null;
      try {
        cabin = M.createDarkEngineCabinInterior({ quality: CABIN3D.quality, shadows: CABIN3D.quality !== 'low' && !navigator.webdriver, reducedMotion: reduced });
        scene3 = new T3.Scene();
        scene3.background = new T3.Color(0x120d09);
        scene3.add(cabin.group);
        camera3 = new T3.PerspectiveCamera(50, (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 720), 0.05, 80);
        camera3.name = 'Act1CabinCamera';
        renderer3 = new T3.WebGLRenderer({ antialias: CABIN3D.quality !== 'low', alpha: false, powerPreference: 'high-performance' });
        renderer3.outputColorSpace = T3.SRGBColorSpace;
        renderer3.toneMapping = T3.ACESFilmicToneMapping;
        renderer3.toneMappingExposure = 1.14;
        renderer3.shadowMap.enabled = CABIN3D.quality !== 'low' && !navigator.webdriver;
        renderer3.shadowMap.type = T3.PCFSoftShadowMap;
        renderer3.domElement.className = 'cabin3d-canvas';
        renderer3.domElement.setAttribute('aria-hidden', 'true');
        container.appendChild(renderer3.domElement);
        portalMat = new T3.MeshBasicMaterial({ map: makeDoorPortalTexture(T3), color: 0xffe9c4, transparent: true, opacity: 0.30, depthWrite: false, toneMapped: false, side: T3.DoubleSide, blending: T3.AdditiveBlending });
        var portal = new T3.Mesh(new T3.PlaneGeometry(0.97, 2.02), portalMat);
        portal.position.set(3.204, 1.04, 1.45); portal.rotation.y = -Math.PI / 2; portal.renderOrder = 4; portal.name = 'OpenDoorPortal';
        scene3.add(portal);
        /* #75 문 자동 출입 — 문 앞 은은한 반투명 빛(후광 스프라이트) */
        var haloMat = new T3.SpriteMaterial({ map: makeChiefGlowTexture(T3), color: 0xffd79a, transparent: true, opacity: 0.22, blending: T3.AdditiveBlending, depthWrite: false });
        var halo = new T3.Sprite(haloMat);
        halo.position.set(3.10, 1.15, 1.45); halo.scale.set(1.45, 2.05, 1); halo.renderOrder = 5; halo.name = 'CabinDoorHalo';
        scene3.add(halo);
        CABIN3D.doorHaloMat = haloMat;
      } catch (e) {
        CABIN3D.error = 'init: ' + String((e && e.message) || e); CABIN3D.loading = false;
        try { if (cabin) cabin.dispose(); } catch (e2) {}
        try { if (renderer3 && renderer3.domElement && renderer3.domElement.parentNode) renderer3.domElement.parentNode.removeChild(renderer3.domElement); } catch (e3) {}
        return;
      }
      CABIN3D.cabin = cabin; CABIN3D.scene = scene3; CABIN3D.camera = camera3; CABIN3D.renderer = renderer3;
      CABIN3D.container = container; CABIN3D.doorGlowMat = portalMat; CABIN3D.moduleVersion = cabin.version;
      CABIN3D.stats = cabin.getStats(); CABIN3D.anchors = cabin.anchors; CABIN3D.bounds = cabin.bounds;
      CABIN3D.colliderCount = cabin.colliders ? cabin.colliders.length : 0;
      resizeCabin();
      applyCabinActive();
      CABIN3D.cabin.setChestOpen(CABIN3D.chestOpen);
      CABIN3D.ready = true; CABIN3D.loading = false;
      if (WORLD.mode === 'indoor') { setCabinLayerVisible(true); CABIN3D.forceRender = true; }
    }).catch(function (e) {
      CABIN3D.error = 'import: ' + String((e && e.message) || e); CABIN3D.loading = false;
    });
  };

  WORLD.setCabinChestOpen = function (p) {
    CABIN3D.chestTarget = clamp(Number(p) || 0, 0, 1);
    return CABIN3D.chestTarget;
  };
  WORLD.cabinInfo = function () {
    return {
      enabled: CABIN3D.enabled, loading: CABIN3D.loading, ready: CABIN3D.ready, error: CABIN3D.error,
      moduleId: CABIN3D.cabin ? CABIN3D.cabin.moduleId : null, version: CABIN3D.moduleVersion,
      quality: CABIN3D.quality, renderScale: CABIN3D.renderScale, stats: CABIN3D.stats,
      chestOpen: Math.round(CABIN3D.chestOpen * 1000) / 1000, chestTarget: CABIN3D.chestTarget,
      doorGlow: Math.round(CABIN3D.doorGlowT * 1000) / 1000,
      doorGlowOpacity: CABIN3D.doorGlowMat ? Math.round((CABIN3D.doorGlowMat.opacity || 0) * 1000) / 1000 : null,
      doorHaloOpacity: CABIN3D.doorHaloMat ? Math.round((CABIN3D.doorHaloMat.opacity || 0) * 1000) / 1000 : null,
      bounds: CABIN3D.bounds, colliders: CABIN3D.colliderCount, anchors: CABIN3D.anchors,
      active: !!INDOOR.cabinActive, frames: CABIN3D.frames || 0, layerVisible: !!(CABIN3D.container && !CABIN3D.container.classList.contains('a1-hidden'))
    };
  };

  /* ============================================== 다크엔진 3D 촌장집 실내 부트 (ES 모듈 · Three r169)
   * act1_chief_house_darkengine.js 의 createDarkEngineChiefHouse(THREE, opts) — 8.0×6.8m 촌장의 서재:
   * 반목조 회벽 · 강돌 아치 벽난로 3겹 GLSL 불꽃 · 아덴 지도 책상 · 봉랍 아버지의 편지(금빛 잔광) · 출입문.
   * + 촌장님 실제 .glb(npc-village-chief.glb)를 책상 뒤 anchors.chief 에 세운다. */
  function makeChiefPortalTexture(T3) {
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
    var c2 = cv.getContext('2d');
    var g = c2.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,242,210,1)'); g.addColorStop(0.45, 'rgba(255,215,152,0.96)'); g.addColorStop(1, 'rgba(255,182,106,0.9)');
    c2.fillStyle = g; c2.fillRect(0, 0, 64, 128);
    var v = c2.createLinearGradient(0, 0, 64, 0);
    v.addColorStop(0, 'rgba(52,30,12,0.6)'); v.addColorStop(0.14, 'rgba(52,30,12,0)'); v.addColorStop(0.86, 'rgba(52,30,12,0)'); v.addColorStop(1, 'rgba(52,30,12,0.6)');
    c2.fillStyle = v; c2.fillRect(0, 0, 64, 128);
    var t = new T3.CanvasTexture(cv); t.colorSpace = T3.SRGBColorSpace; t.needsUpdate = true; return t;
  }
  function makeChiefGlowTexture(T3) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var c2 = cv.getContext('2d');
    var g = c2.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,226,168,0.72)'); g.addColorStop(0.4, 'rgba(255,190,110,0.34)'); g.addColorStop(1, 'rgba(255,170,80,0)');
    c2.fillStyle = g; c2.fillRect(0, 0, 128, 128);
    var t = new T3.CanvasTexture(cv); t.colorSpace = T3.SRGBColorSpace; t.needsUpdate = true; return t;
  }
  /* 2026-12-27 박지훈 님 확정(12/25 규칙 "건물 안으로 들어가서 촌장 만나") —
   *  · 마을 실외 촌장님.glb 배치 제거 → 촌장집 실내 책상 뒤 닻 (0.62, -2.60) · yaw=0(남쪽 응대)에 실제 .glb 1명만
   *  · 기존 알파 빌보드 스프라이트는 사용하지 않는다(실제 GLB 로 교체) */
  function buildChiefNpc(T3, scene3) {
    var C = CHIEF;
    var an = WORLD.getChiefAnchors();
    var H = C.height || 1.78;
    var grp = new T3.Group(); grp.name = 'ChiefNpcGroup';
    grp.position.set(an.chief.x, 0, an.chief.z);
    grp.rotation.y = (typeof an.chief.yaw === 'number') ? an.chief.yaw : 0;
    var glow = new T3.Sprite(new T3.SpriteMaterial({ map: makeChiefGlowTexture(T3), color: 0xffd89a, transparent: true, opacity: 0.32, blending: T3.AdditiveBlending, depthWrite: false }));
    glow.position.set(0, H * 0.52, -0.10); glow.scale.set(H * 1.4, H * 1.6, 1); glow.renderOrder = 2; grp.add(glow);
    CHIEF3D.chiefGlow = glow;
    var li = new T3.PointLight(0xffca7a, 0.75, 4.2, 2); li.position.set(0, 1.55, 0.55); grp.add(li); CHIEF3D.chiefLight = li;
    scene3.add(grp);
    CHIEF3D.chiefGroup = grp;
    CHIEF3D.chiefGlbStatus = 'loading';
    var glbUrl = C.glb || './assets/glb/npc-village-chief.glb';
    CHIEF3D.chiefGlbSource = glbUrl;
    import('../../vendor/three/addons/loaders/GLTFLoader.js').then(function (mod) {
      var loader = new mod.GLTFLoader();
      loader.load(glbUrl, function (gltf) {
        try {
          var obj = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!obj) { CHIEF3D.chiefGlbStatus = 'error'; CHIEF3D.chiefGlbError = 'empty-gltf'; return; }
          obj.name = 'ChiefGlb';
          obj.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
          var bb = new T3.Box3().setFromObject(obj);
          var size = bb.getSize(new T3.Vector3());
          var s = size.y > 1e-6 ? H / size.y : 1;
          obj.scale.setScalar(s);
          bb.setFromObject(obj);
          obj.position.x -= (bb.min.x + bb.max.x) / 2;
          obj.position.z -= (bb.min.z + bb.max.z) / 2;
          obj.position.y -= bb.min.y;
          /* GLB 원본은 -Z(북쪽)를 보고 있어 앵커 yaw=0(남쪽 응대)에 맞게 모델만 180° 돌린다 */
          obj.rotation.y = Math.PI;
          grp.add(obj);
          CHIEF3D.chiefObj = obj; CHIEF3D.chiefGlb = obj;
          CHIEF3D.chiefGlbStatus = 'loaded'; CHIEF3D.chiefGlbError = null;
          CHIEF3D.chiefGlbCount = (CHIEF3D.chiefGlbCount || 0) + 1;
          CHIEF3D.chiefGlbHeight = +(size.y * s).toFixed(3);
          if (WORLD.mode === 'chief') CHIEF3D.forceRender = true;
        } catch (e) { CHIEF3D.chiefGlbStatus = 'error'; CHIEF3D.chiefGlbError = String((e && e.message) || e); }
      }, undefined, function (err) { CHIEF3D.chiefGlbStatus = 'error'; CHIEF3D.chiefGlbError = String((err && err.message) || err || 'gltf-load-error'); });
    }).catch(function (e) { CHIEF3D.chiefGlbStatus = 'error'; CHIEF3D.chiefGlbError = String((e && e.message) || e); });
    return grp;
  }

  function resizeChief() {
    var r = CHIEF3D.renderer; if (!r) return;
    var w = window.innerWidth || 1280, h = window.innerHeight || 720;
    var pr = Math.min(window.devicePixelRatio || 1, 2);
    var s = CHIEF3D.renderScale || 1;
    r.setPixelRatio(pr);
    r.setSize(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), false);
    var c = CHIEF3D.camera;
    if (c) { c.aspect = w / Math.max(1, h); c.updateProjectionMatrix(); }
  }

  function renderChief(dt, t) {
    if (!chiefLive()) return;
    var C = CHIEF3D, cam = INDOOR.cam;
    if (!cam) return;
    if (t == null) t = WORLD._rafTime || 0;
    if (C.letterDecayAt && t > C.letterDecayAt) { C.letterHiTarget = 0.22; C.letterDecayAt = 0; }
    var k = Math.min(1, dt * 2.2);
    C.letterHi += (C.letterHiTarget - C.letterHi) * k;
    if (Math.abs(C.letterHiTarget - C.letterHi) < 0.002) C.letterHi = C.letterHiTarget;
    C.house.setLetterHighlight(C.letterHi);
    if (C.chiefSprite) C.chiefSprite.position.y = C.chiefBaseY + Math.sin(t * 1.15) * 0.018;
    var meetK = C.meetOn ? 1 : 0;
    if (C.meetOnT == null) C.meetOnT = 0;
    C.meetOnT += ((meetK ? 1 : 0) - C.meetOnT) * Math.min(1, dt * 4.5);
    if (C.chiefGlow) C.chiefGlow.material.opacity = 0.16 + 0.05 * Math.sin(t * 1.7) + C.meetOnT * 0.08;
    if (C.chiefLight) C.chiefLight.intensity = 0.52 + 0.08 * Math.sin(t * 2.1) + C.meetOnT * 0.28;
    /* #50 문짝 스윙 — 진입/이탈 순간 0.9초 열렸다가 닫힌다 + 문틈 빛줄기 */
    if (C.doorPulse > 0) C.doorPulse = Math.max(0, C.doorPulse - dt);
    var cDoorT = C.doorPulse > 0 ? 1 : 0;
    if (C.house && C.house.setDoorOpen) C.house.setDoorOpen(cDoorT);
    C.doorOpenTarget = cDoorT;
    if (C.portalMat) { var cdo = (C.house && C.house.getDoorOpen) ? C.house.getDoorOpen() : 0; C.portalMat.opacity = 0.24 + 0.08 * Math.sin(t * 2.1) + 0.6 * cdo; C.doorOpen = cdo; }
    cam.updateMatrixWorld(true);
    var c3 = C.camera;
    c3.position.set(cam.position.x, cam.position.y, cam.position.z);
    c3.quaternion.set(cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w);
    c3.fov = cam.fov; c3.aspect = cam.aspect; c3.near = 0.05; c3.far = 80;
    c3.updateProjectionMatrix(); c3.updateMatrixWorld(true);
    C.house.cullForCamera(c3.position);
    C.house.update(dt);
    C.renderer.render(C.scene, c3);
    C.frames++;
  }

  WORLD.initChief3D = function () {
    if (!CHIEF3D.enabled || CHIEF3D.loading || CHIEF3D.house || CHIEF3D.error) return;
    CHIEF3D.loading = true;
    var container = document.getElementById('a1Chief3D');
    if (!container) { CHIEF3D.error = 'no-container'; CHIEF3D.loading = false; return; }
    var shortSide = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
    var qParam = new URLSearchParams(location.search).get('v3dquality');
    CHIEF3D.quality = (qParam === 'high' || qParam === 'low') ? qParam : ((shortSide < 560 || navigator.webdriver) ? 'low' : 'high');
    var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var scaleParam = parseFloat(new URLSearchParams(location.search).get('v3dscale'));
    CHIEF3D.renderScale = Number.isFinite(scaleParam) && scaleParam > 0 ? Math.min(1, scaleParam) : (navigator.webdriver ? 0.5 : 1);
    Promise.all([import('./act1_chief_house_darkengine.js?v=3'), import('three')]).then(function (mods) {
      var M = mods[0], T3 = mods[1];
      if (!M || typeof M.createDarkEngineChiefHouse !== 'function' || !T3 || !T3.WebGLRenderer) {
        CHIEF3D.error = 'module-invalid'; CHIEF3D.loading = false; return;
      }
      if (CHIEF3D.house) { CHIEF3D.loading = false; return; }
      var house = null, renderer3 = null, scene3 = null, camera3 = null, portalMat = null;
      try {
        house = M.createDarkEngineChiefHouse(T3, { quality: CHIEF3D.quality, shadows: CHIEF3D.quality !== 'low' && !navigator.webdriver, reducedMotion: reduced });
        scene3 = new T3.Scene();
        scene3.background = new T3.Color(0x120d09);
        scene3.add(house.group);
        camera3 = new T3.PerspectiveCamera(50, (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 720), 0.05, 80);
        camera3.name = 'Act1ChiefCamera';
        renderer3 = new T3.WebGLRenderer({ antialias: CHIEF3D.quality !== 'low', alpha: false, powerPreference: 'high-performance' });
        renderer3.outputColorSpace = T3.SRGBColorSpace;
        renderer3.toneMapping = T3.ACESFilmicToneMapping;
        renderer3.toneMappingExposure = 1.05;
        renderer3.shadowMap.enabled = CHIEF3D.quality !== 'low' && !navigator.webdriver;
        renderer3.shadowMap.type = T3.PCFSoftShadowMap;
        renderer3.domElement.className = 'chief3d-canvas';
        renderer3.domElement.setAttribute('aria-hidden', 'true');
        container.appendChild(renderer3.domElement);
        portalMat = new T3.MeshBasicMaterial({ map: makeChiefPortalTexture(T3), color: 0xffffff, transparent: true, opacity: 0.24, depthWrite: false, toneMapped: false, side: T3.DoubleSide, blending: T3.AdditiveBlending });
        var portal = new T3.Mesh(new T3.PlaneGeometry(0.95, 2.0), portalMat);
        portal.position.set(3.80, 1.05, 1.515); portal.rotation.y = -Math.PI / 2; portal.renderOrder = 4; portal.name = 'ChiefDoorPortal';
        scene3.add(portal);
        CHIEF3D.portalMat = portalMat;
      } catch (e) {
        CHIEF3D.error = 'init: ' + String((e && e.message) || e); CHIEF3D.loading = false;
        try { if (house) house.dispose(); } catch (e2) {}
        try { if (renderer3 && renderer3.domElement && renderer3.domElement.parentNode) renderer3.domElement.parentNode.removeChild(renderer3.domElement); } catch (e3) {}
        return;
      }
      CHIEF3D.house = house; CHIEF3D.scene = scene3; CHIEF3D.camera = camera3; CHIEF3D.renderer = renderer3;
      CHIEF3D.container = container; CHIEF3D.moduleVersion = house.version; CHIEF3D.portalMat = portalMat;
      CHIEF3D.stats = house.getStats(); CHIEF3D.anchors = house.anchors; CHIEF3D.bounds = house.bounds;
      CHIEF3D.colliderCount = house.colliders ? house.colliders.length : 0;
      buildChiefNpc(T3, scene3);
      house.setLetterHighlight(CHIEF3D.letterHi);
      resizeChief();
      CHIEF3D.ready = true; CHIEF3D.loading = false;
      if (WORLD.mode === 'chief') { setChiefLayerVisible(true); CHIEF3D.forceRender = true; }
    }).catch(function (e) {
      CHIEF3D.error = 'import: ' + String((e && e.message) || e); CHIEF3D.loading = false;
    });
  };

  WORLD.setChiefLetterHighlight = function (p, holdSec) {
    var v = clamp(Number(p) || 0, 0, 1);
    CHIEF3D.letterHiTarget = v;
    CHIEF3D.letterDecayAt = (v >= 0.9 && holdSec !== 0) ? ((WORLD._rafTime || 0) + (holdSec || 9)) : 0;
    if (CHIEF3D.house) CHIEF3D.house.setLetterHighlight(v);
    if (v > CHIEF3D.letterHi) CHIEF3D.letterHi = v;
    return v;
  };
  WORLD.setChiefEntryFlare = function (p) {
    var v = clamp(Number(p) || 0, 0, 1);
    if (CHIEF3D.house && CHIEF3D.house.setEntryFlare) CHIEF3D.house.setEntryFlare(v);
    if (CHIEF3D.forceRender !== undefined) CHIEF3D.forceRender = true;
    return v;
  };
  /** #80 분위기 실측(QA) — 햇살 기둥·먼지·후광·플레어·포털 밝기 */
  WORLD.chiefAtmo = function () {
    var h = CHIEF3D.house;
    if (!h || !h.atmoInfo) return null;
    var info = h.atmoInfo();
    info.portalOpacity = CHIEF3D.portalMat ? Math.round((CHIEF3D.portalMat.opacity || 0) * 1000) / 1000 : null;
    info.letterHi = Math.round(CHIEF3D.letterHi * 100) / 100;
    return info;
  };
  WORLD.chiefInfo = function () {
    var c = CHIEF3D;
    var grp = c.chiefSprite && c.chiefSprite.parent;
    return {
      enabled: c.enabled, loading: c.loading, ready: c.ready, error: c.error,
      moduleId: c.house ? c.house.moduleId : null, version: c.moduleVersion, quality: c.quality, renderScale: c.renderScale,
      stats: c.stats, bounds: c.bounds, colliders: c.colliderCount, anchors: c.anchors,
      active: WORLD.mode === 'chief', frames: c.frames || 0,
      layerVisible: !!(c.container && !c.container.classList.contains('a1-hidden')),
      letterHi: Math.round(c.letterHi * 1000) / 1000, letterHiTarget: c.letterHiTarget,
      chief: {
        sprite: !!c.chiefSprite, spriteRemoved: !c.chiefSprite, texLoaded: !!c.chiefTexLoaded, error: c.chiefError,
        glb: c.chiefGlbStatus === 'loaded', glbStatus: c.chiefGlbStatus, glbError: c.chiefGlbError || null, glbCount: c.chiefGlbCount || 0,
        glbSource: c.chiefGlbSource, glbHeight: c.chiefGlbHeight,
        x: c.chiefGroup ? c.chiefGroup.position.x : null, y: c.chiefGroup ? c.chiefGroup.position.y : null, z: c.chiefGroup ? c.chiefGroup.position.z : null,
        yaw: c.chiefGroup ? c.chiefGroup.rotation.y : null,
        height: CHIEF.height || 1.78, baseY: c.chiefBaseY
      },
      door: CHIEF.door, exit: CHIEF.exit, chiefSpot: CHIEF.chief, doorIn: CHIEF.doorIn, spawn: CHIEF.spawn,
      spriteTex: CHIEF.spriteTex
    };
  };

  /* 촌장집 외관 표식(마을 r169 씬) — 촌장집 현판 스프라이트 + 금빛 문 포털 + 문가 점광 */
  function addChiefHouseExterior(town) {
    var C = CFG.CHIEF_HOUSE || CHIEF;
    if (!town || !town.getScene) return;
    import('three').then(function (T3) {
      try {
        var scene = town.getScene();
        if (!scene || !C || !C.door) return;
        var b = C.building || { x: 2.4, z: -14.2, ry: -0.1618 };
        var dirx = Math.sin(b.ry), dirz = Math.cos(b.ry);
        var gy = worldHeight(C.door.x, C.door.z);
        var cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
        var c2 = cv.getContext('2d');
        var g = c2.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,240,205,1)'); g.addColorStop(0.5, 'rgba(255,210,140,0.9)'); g.addColorStop(1, 'rgba(255,180,100,0.8)');
        c2.fillStyle = g; c2.fillRect(0, 0, 128, 64);
        c2.fillStyle = 'rgba(46,26,10,0.85)'; c2.fillRect(0, 0, 128, 5); c2.fillRect(0, 59, 128, 5);
        var tex = new T3.CanvasTexture(cv); tex.colorSpace = T3.SRGBColorSpace;
        var mat = new T3.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false, side: T3.DoubleSide, blending: T3.AdditiveBlending });
        var portal = new T3.Mesh(new T3.PlaneGeometry(0.88, 1.95), mat);
        portal.position.set(C.door.x + dirx * 0.08, gy + 1.02, C.door.z + dirz * 0.08);
        portal.rotation.y = b.ry; portal.renderOrder = 5; portal.name = 'ChiefHouseDoorGlow';
        scene.add(portal);
        DOOR_GLOW.items.push({ id: 'chiefDoor', mat: mat, base: 0.34, amp: 0.08, sp: 1.9, ph: 0.3, x: C.door.x, z: C.door.z });
        var sc = document.createElement('canvas'); sc.width = 512; sc.height = 192;
        var s2 = sc.getContext('2d');
        s2.fillStyle = 'rgba(34,22,12,0.94)'; s2.fillRect(0, 0, 512, 192);
        s2.strokeStyle = '#c9a44c'; s2.lineWidth = 12; s2.strokeRect(10, 10, 492, 172);
        s2.fillStyle = '#f2dca6'; s2.font = '800 108px "Noto Serif KR", Georgia, serif'; s2.textAlign = 'center'; s2.textBaseline = 'middle';
        s2.fillText('촌장집', 256, 104);
        var stex = new T3.CanvasTexture(sc); stex.colorSpace = T3.SRGBColorSpace;
        var smat = new T3.SpriteMaterial({ map: stex, transparent: true, depthWrite: false });
        var spr = new T3.Sprite(smat); spr.scale.set(1.45, 0.54, 1);
        spr.position.set(C.door.x + dirx * 0.30, gy + 3.05, C.door.z + dirz * 0.30); spr.renderOrder = 6; spr.name = 'ChiefHousePlaque';
        scene.add(spr);
        var light = new T3.PointLight(0xffc070, 8, 7.5, 2); light.position.set(C.door.x + dirx * 0.7, gy + 2.2, C.door.z + dirz * 0.7); scene.add(light);
        CHIEF3D.plaque = spr; CHIEF3D.doorGlow = portal;
      } catch (e) { /* noop */ }
    }).catch(function () {});
  }

  /* ============================================== #75 마을 외관 출구 시그니파이어 — 오두막·여관 문에 은은한 반투명 따뜻한 빛
   *  · 문 앞에 글자·버튼 없이 빛만 띄워 "여기로 들어갈 수 있구나"를 직관적으로 보여준다(촌장집은 위 포털과 숨쉬게). */
  function makeDoorHaloTexture(T3) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var c2 = cv.getContext('2d');
    var g = c2.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,232,186,0.62)'); g.addColorStop(0.45, 'rgba(255,190,110,0.28)'); g.addColorStop(1, 'rgba(255,170,80,0)');
    c2.fillStyle = g; c2.fillRect(0, 0, 128, 128);
    var t = new T3.CanvasTexture(cv); t.colorSpace = T3.SRGBColorSpace; t.needsUpdate = true; return t;
  }
  function addDoorSignifiers(town) {
    if (!town || !town.getScene) return;
    import('three').then(function (T3) {
      try {
        var scene = town.getScene(); if (!scene) return;
        var tex = makeDoorPortalTexture(T3);
        var halo = makeDoorHaloTexture(T3);
        var gyC = worldHeight(W.cabinExterior.doorX, W.cabinExterior.doorZ);
        var gyI = worldHeight(-4.985, -5.121);
        var specs = [
          { id: 'cabinDoor', x: W.cabinExterior.doorX, z: W.cabinExterior.doorZ, ry: Math.PI / 2, gy: gyC, w: 0.95, h: 1.95 },
          { id: 'innDoor', x: -4.985, z: -5.121, ry: 0.7254, gy: gyI, w: 1.0, h: 2.0 }
        ];
        specs.forEach(function (s, i) {
          var dirx = Math.sin(s.ry), dirz = Math.cos(s.ry);
          var mat = new T3.MeshBasicMaterial({ map: tex, color: 0xfff0cf, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false, side: T3.DoubleSide, blending: T3.AdditiveBlending });
          var pl = new T3.Mesh(new T3.PlaneGeometry(s.w, s.h), mat);
          pl.position.set(s.x + dirx * 0.07, s.gy + s.h * 0.52, s.z + dirz * 0.07);
          pl.rotation.y = s.ry; pl.renderOrder = 5; pl.name = 'DoorSignifier_' + s.id;
          scene.add(pl);
          DOOR_GLOW.items.push({ id: s.id, mat: mat, base: 0.22, amp: 0.07, sp: 2.0 + i * 0.37, ph: i * 1.9, x: s.x, z: s.z });
          var hm = new T3.SpriteMaterial({ map: halo, color: 0xffd9a0, transparent: true, opacity: 0.26, blending: T3.AdditiveBlending, depthWrite: false });
          var hs = new T3.Sprite(hm);
          hs.position.set(s.x + dirx * 0.12, s.gy + 1.35, s.z + dirz * 0.12); hs.scale.set(1.5, 1.9, 1); hs.renderOrder = 6; hs.name = 'DoorHalo_' + s.id;
          scene.add(hs);
          DOOR_GLOW.items.push({ id: s.id + 'Halo', mat: hm, base: 0.26, amp: 0.08, sp: 1.7 + i * 0.29, ph: 0.7 + i * 1.3, x: s.x, z: s.z });
        });
      } catch (e) { /* noop */ }
      DOOR_GLOW.built = true;
    }).catch(function () {});
  }

  /* ============================================== 여신 초코 사당 (광장 모닥불 곁 · 여신 v3 3파츠 .glb 조립)
   * 2026-12-27 (#35) — 2D 평면 이미지 제거. viewer-heroine-3part.html CHARACTERS.goddess 와 같은 정본 조립:
   *   · 몸체 피벗(rotation.y = π · bodyScale 1.551 · y 0.770) + 두상 피벗(rotation.y = π · headScale 0.470 · y 1.4905 · z 0.0825)
   *   · 다크엔진 절차 헤어(hair_darkengine.js · 달빛 백금 long · 바람 sway)를 두상 피벗 로컬(두상 모델 단위)에 부착
   *   · 두 파츠가 모두 붙으면 조립체 전체를 G.height(2.85m)에 맞춰 자동 스케일·접지(발 y=0) */
  var GODDESS = { grp: null, fig: null, asm: null, bodyPivot: null, headPivot: null, aura: null, ring: null, ring2: null, light: null, glb: null, hair: null,
    parts: { head: false, body: false }, errors: [], error: null, source: 'glb', scale: 1, heightM: 0 };
  WORLD.goddess3d = GODDESS;

  function makeGlowTexture() {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var c2 = cv.getContext('2d'); var g = c2.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,238,196,0.95)');
    g.addColorStop(0.35, 'rgba(255,208,124,0.55)');
    g.addColorStop(0.7, 'rgba(224,150,66,0.16)');
    g.addColorStop(1, 'rgba(224,150,66,0)');
    c2.fillStyle = g; c2.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(cv); t.needsUpdate = true; return t;
  }

  /* 파츠 재질 다듬기 — viewer-heroine-3part.html styleMaterials 와 같은 값(두상 베이크 노멀맵 제거 · 몸체 노멀 스케일 보정) */
  function styleGoddessPart(root, kind) {
    root.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m) {
        if (!m) return;
        m.side = THREE.DoubleSide;
        if (kind === 'head') {
          m.roughness = 0.84; m.metalness = 0.0; m.envMapIntensity = 0.16;
          m.normalMap = null;
        } else {
          m.roughness = 0.92; m.metalness = 0.04; m.envMapIntensity = 0.18;
          if (m.normalMap && m.normalScale) m.normalScale.set(0.7, -0.7);
        }
        if (m.map) { try { m.map.anisotropy = 4; m.map.needsUpdate = true; } catch (e) {} }
        m.needsUpdate = true;
      });
    });
  }

  /* 두상·몸체(·헤어)가 모두 붙으면 조립체를 사당 높이 G.height 에 맞추고 발을 지면에 접지 */
  function fitGoddessAssembly() {
    var G = CFG.GODDESS || {};
    if (!GODDESS.fig || !GODDESS.asm || !GODDESS.parts.head || !GODDESS.parts.body) return;
    try {
      GODDESS.fig.scale.setScalar(1); GODDESS.fig.position.y = 0;
      GODDESS.fig.updateMatrixWorld(true);
      var gy = GODDESS.grp ? GODDESS.grp.position.y : 0;
      var bb = new THREE.Box3().setFromObject(GODDESS.asm);
      var size = new THREE.Vector3(); bb.getSize(size);
      var k = (G.height || 2.85) / Math.max(0.01, size.y);
      GODDESS.fig.scale.setScalar(k);
      GODDESS.fig.position.y = -(bb.min.y - gy) * k;
      GODDESS.fig.userData.baseY = GODDESS.fig.position.y;
      GODDESS.scale = Math.round(k * 1000) / 1000;
      GODDESS.heightM = Math.round(size.y * k * 100) / 100;
      if (WORLD.village) WORLD.village.forceRender = true;
    } catch (e) { GODDESS.errors.push('fit:' + String((e && e.message) || e)); GODDESS.error = 'fit-failed'; }
  }

  function buildGoddessShrine(scene) {
    var G = CFG.GODDESS;
    if (!G || !scene) return null;
    var gy = worldHeight(G.x, G.z);
    var grp = new THREE.Group(); grp.name = 'GoddessChocoShrine';
    grp.position.set(G.x, gy, G.z);
    /* 2026-12-31 — IMG_3649 "초코여신 반이 색이 이상"(허리 아래 드레스가 하얗게 과노출) 원인 수정:
     *  종전에는 카메라를 향한 가산(Additive) 스프라이트가 성소 중심·허리 높이(y=height*0.55)의 평면에 떴다.
     *   · 스프라이트는 깊이 판정이 '그 평면 한 장' 기준 → 카메라보다 먼 쪽(허리 아래 치마)에는 가산 빛이 그대로 덧씌워져 하얗게 날아갔고,
     *     카메라에 가까운 상반신은 몸체가 스프라이트를 가려 정상 → "허리 기준으로 딱 잘린 반쪽 과노출"로 보였다.
     *  → 광휘를 지면에 눕힌 가산 후광(Plane · rotation.x=-π/2)으로 바꾼다. 발밑 지면에서만 은은하게 퍼지고
     *    치마·몸체는 깊이 판정으로 그대로 가려지므로 모델 위에 덧칠되는 빛 0. (반지 2겹·포인트 라이트는 그대로) */
    var auraMat = new THREE.MeshBasicMaterial({ map: makeGlowTexture(), color: 0xffd89a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide });
    var aura = new THREE.Mesh(new THREE.PlaneGeometry(G.height * 1.62, G.height * 1.62), auraMat);
    aura.name = 'GoddessGroundHalo';
    aura.rotation.x = -Math.PI / 2; aura.position.set(0, 0.022, 0); aura.renderOrder = 2; aura.visible = false; grp.add(aura); GODDESS.aura = aura;
    var ringMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.46, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.06, 48), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.035; ring.renderOrder = 2; grp.add(ring); GODDESS.ring = ring;
    var ringMat2 = ringMat.clone(); ringMat2.opacity = 0.24;
    var ring2 = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.38, 48), ringMat2); ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.03; ring2.renderOrder = 2; grp.add(ring2); GODDESS.ring2 = ring2;
    var light = new THREE.PointLight('#ffd28a', 0.85, 6.5, 2); light.position.set(0, G.height * 0.55, 0); grp.add(light); GODDESS.light = light;
    scene.add(grp);
    GODDESS.grp = grp;
    GODDESS.source = 'glb';

    /* ── 여신 v3 정본 3파츠 조립 — viewer-heroine-3part.html 과 같은 피벗·스케일·좌표 ── */
    var fig = new THREE.Group(); fig.name = 'GoddessChoco3D';
    fig.rotation.y = (typeof G.faceYaw === 'number') ? G.faceYaw : 0;
    grp.add(fig); GODDESS.fig = fig;
    var asm = new THREE.Group(); asm.name = 'GoddessAssembly'; fig.add(asm); GODDESS.asm = asm;
    var bp = new THREE.Group(); bp.name = 'goddess-body-pivot';
    bp.rotation.y = Math.PI; bp.scale.setScalar(G.bodyScale); bp.position.set(0, G.bodyY, G.bodyZ); asm.add(bp); GODDESS.bodyPivot = bp;
    var hp = new THREE.Group(); hp.name = 'goddess-head-pivot';
    hp.rotation.y = Math.PI; hp.scale.setScalar(G.headScale); hp.position.set(0, G.headY, G.headZ); asm.add(hp); GODDESS.headPivot = hp;

    var parts = G.parts || {};
    if (parts.body) {
      loadGLB(parts.body, function (gb) {
        try {
          var bobj = gb.scene || (gb.scenes && gb.scenes[0]);
          if (!bobj) { GODDESS.errors.push('body-empty'); return; }
          styleGoddessPart(bobj, 'body');
          bp.add(bobj); GODDESS.parts.body = true; GODDESS.glb = fig;
          fitGoddessAssembly();
        } catch (e) { GODDESS.errors.push('body:' + String((e && e.message) || e)); GODDESS.error = 'body-failed'; }
      }, function () { GODDESS.errors.push('body-load-failed'); GODDESS.error = 'body-load-failed'; });
    }
    if (parts.head) {
      loadGLB(parts.head, function (gh) {
        try {
          var hobj = gh.scene || (gh.scenes && gh.scenes[0]);
          if (!hobj) { GODDESS.errors.push('head-empty'); return; }
          styleGoddessPart(hobj, 'head');
          /* 다크엔진 절차 헤어 — 두상 메쉬 표면 샘플링(부착 전 · 두상 모델 로컬 좌표계) → 두상 피벗에 부착 */
          if (window.HairDarkEngine && typeof window.HairDarkEngine.create === 'function') {
            try {
              var hairc = G.hair || {};
              var hair = window.HairDarkEngine.create({ THREE: THREE, frame: G.frame, skinColor: G.skinColor, maxAniso: 4, headScene: hobj });
              hair.setStyle(hairc.style || 'long'); hair.setColor(hairc.color || 'platinum'); hair.setWind(hairc.wind !== false); hair.setHelmet(false);
              hp.add(hair.group); GODDESS.hair = hair;
            } catch (e) { GODDESS.errors.push('hair:' + String((e && e.message) || e)); }
          }
          hp.add(hobj); GODDESS.parts.head = true; GODDESS.glb = fig;
          fitGoddessAssembly();
        } catch (e) { GODDESS.errors.push('head:' + String((e && e.message) || e)); GODDESS.error = 'head-failed'; }
      }, function () { GODDESS.errors.push('head-load-failed'); GODDESS.error = 'head-load-failed'; });
    }
    return GODDESS;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * #54 광장 중앙 빛기둥 (r147 레이어 · CFG.PILLAR (0, 0.5)) — 촌장 대화 완료 후 표시
   *  · 2겹 가산 빔(외곽 골드 + 안쪽 백열 코어) · 바닥 금문양 링 2겹 · 상승하는 빛 입자 · 포인트 라이트
   *  · WORLD.setLightPillar(on) / WORLD.pillarInfo() 로 제어·프로브 */
  var PILLAR3D = { grp: null, on: false, visible: false, outer: null, inner: null, ring: null, ring2: null, light: null, motes: null, moteArr: null, moteSpeed: null, x: 0, z: 0.5, height: 9, radius: 0.72, ground: 0 };
  function buildLightPillar(scene) {
    var P = CFG.PILLAR || { x: 0, z: 0.5, height: 9, radius: 0.72 };
    if (!scene) return null;
    var gy = worldHeight(P.x, P.z);
    var H = P.height || 9, R = P.radius || 0.72;
    var grp = new THREE.Group(); grp.name = 'PlazaLightPillar';
    grp.position.set(P.x, gy, P.z);
    var outerMat = new THREE.MeshBasicMaterial({ color: 0xffdf9a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    var outer = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.35, R * 0.72, H, 20, 1, true), outerMat);
    outer.position.y = H / 2; outer.renderOrder = 3; grp.add(outer); PILLAR3D.outer = outer;
    var innerMat = new THREE.MeshBasicMaterial({ color: 0xfff4d2, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    var inner = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.42, R * 0.26, H * 0.94, 14, 1, true), innerMat);
    inner.position.y = H * 0.47; inner.renderOrder = 4; grp.add(inner); PILLAR3D.inner = inner;
    var ringMat = new THREE.MeshBasicMaterial({ color: 0xffd77a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    var ring = new THREE.Mesh(new THREE.RingGeometry(R * 1.15, R * 1.65, 48), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; ring.renderOrder = 3; grp.add(ring); PILLAR3D.ring = ring;
    var ring2 = new THREE.Mesh(new THREE.RingGeometry(R * 2.15, R * 2.3, 48), ringMat.clone()); ring2.material.opacity = 0.26; ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.055; ring2.renderOrder = 3; grp.add(ring2); PILLAR3D.ring2 = ring2;
    var li = new THREE.PointLight(0xffd58a, 1.5, 10.5, 2); li.position.set(0, 2.4, 0); grp.add(li); PILLAR3D.light = li;
    var N = 26, arr = new Float32Array(N * 3), spd = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var a = Math.random() * Math.PI * 2, rr = R * (0.35 + Math.random() * 1.25);
      arr[i * 3] = Math.cos(a) * rr; arr[i * 3 + 1] = Math.random() * H * 0.85; arr[i * 3 + 2] = Math.sin(a) * rr;
      spd[i] = 0.35 + Math.random() * 0.55;
    }
    var pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    var pm = new THREE.PointsMaterial({ color: 0xffe9b0, size: 0.13, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, fog: false });
    var motes = new THREE.Points(pg, pm); motes.renderOrder = 5; motes.frustumCulled = false; grp.add(motes);
    PILLAR3D.motes = motes; PILLAR3D.moteArr = arr; PILLAR3D.moteSpeed = spd;
    PILLAR3D.x = P.x; PILLAR3D.z = P.z; PILLAR3D.height = H; PILLAR3D.radius = R; PILLAR3D.ground = gy;
    grp.visible = false;
    scene.add(grp); PILLAR3D.grp = grp;
    return PILLAR3D;
  }
  function updateLightPillar(t, dt) {
    if (!PILLAR3D.grp || !PILLAR3D.visible) return;
    var H = PILLAR3D.height;
    if (PILLAR3D.outer) { PILLAR3D.outer.material.opacity = 0.17 + 0.07 * Math.sin(t * 2.1); PILLAR3D.outer.rotation.y = t * 0.25; }
    if (PILLAR3D.inner) { PILLAR3D.inner.material.opacity = 0.36 + 0.12 * Math.sin(t * 3.3 + 0.7); PILLAR3D.inner.scale.x = PILLAR3D.inner.scale.z = 0.92 + 0.1 * Math.sin(t * 2.7); }
    if (PILLAR3D.ring) { PILLAR3D.ring.material.opacity = 0.42 + 0.18 * Math.sin(t * 2.4); PILLAR3D.ring.rotation.z = t * 0.35; }
    if (PILLAR3D.ring2) { PILLAR3D.ring2.material.opacity = 0.2 + 0.1 * Math.sin(t * 1.7 + 1); PILLAR3D.ring2.rotation.z = -t * 0.22; }
    if (PILLAR3D.light) PILLAR3D.light.intensity = 1.35 + 0.3 * Math.sin(t * 2.8);
    var arr = PILLAR3D.moteArr; if (arr && PILLAR3D.moteSpeed) {
      var d = Math.min(0.05, dt || 0.016);
      for (var i = 0; i < PILLAR3D.moteSpeed.length; i++) { arr[i * 3 + 1] += PILLAR3D.moteSpeed[i] * d; if (arr[i * 3 + 1] > H) arr[i * 3 + 1] = 0.05; }
      PILLAR3D.motes.geometry.attributes.position.needsUpdate = true;
    }
  }
  WORLD.setLightPillar = function (on) {
    PILLAR3D.on = !!on;
    PILLAR3D.visible = !!(on && PILLAR3D.grp);
    if (PILLAR3D.grp) PILLAR3D.grp.visible = PILLAR3D.visible;
    if (on && VILLAGE.town) VILLAGE.forceRender = true;
    return PILLAR3D.on;
  };
  WORLD.pillarInfo = function () {
    return { built: !!PILLAR3D.grp, on: PILLAR3D.on, visible: !!(PILLAR3D.grp && PILLAR3D.grp.visible), x: PILLAR3D.x, z: PILLAR3D.z, height: PILLAR3D.height, radius: PILLAR3D.radius,
      outerOpacity: PILLAR3D.outer ? Math.round(PILLAR3D.outer.material.opacity * 100) / 100 : 0, innerOpacity: PILLAR3D.inner ? Math.round(PILLAR3D.inner.material.opacity * 100) / 100 : 0,
      motes: PILLAR3D.moteArr ? PILLAR3D.moteArr.length : 0, lightIntensity: PILLAR3D.light ? Math.round(PILLAR3D.light.intensity * 100) / 100 : 0 };
  };
  /* #54 여신 존재 상태 — 잠김(비노출·잠든 성소) / 각성(성소 상주) */
  WORLD.setGoddessPresence = function (o) {
    o = o || {};
    var aw = !!o.awakened, out = o.outdoor !== false;
    GODDESS.awakened = aw; GODDESS.outdoor = out;
    if (GODDESS.grp) GODDESS.grp.visible = out;
    if (GODDESS.fig) GODDESS.fig.visible = aw;
    if (GODDESS.aura) GODDESS.aura.visible = true;
    if (GODDESS.ring) GODDESS.ring.visible = true;
    if (GODDESS.ring2) GODDESS.ring2.visible = true;
    if (VILLAGE.town) VILLAGE.forceRender = true;
    return { awakened: aw, outdoor: out, grpVisible: !!(GODDESS.grp && GODDESS.grp.visible), figVisible: !!(GODDESS.fig && GODDESS.fig.visible) };
  };

  WORLD.goddessInfo = function () {
    var G = CFG.GODDESS || {};
    var hs = null;
    try { if (GODDESS.hair && GODDESS.hair.getState) hs = GODDESS.hair.getState(); } catch (e) {}
    return {
      id: G.id, name: G.name, x: G.x, z: G.z, r: G.r, height: G.height, blessing: G.blessing,
      source: GODDESS.source, built: !!GODDESS.grp, glbLoaded: !!(GODDESS.parts.head && GODDESS.parts.body),
      partsLoaded: { head: !!GODDESS.parts.head, body: !!GODDESS.parts.body }, parts: G.parts || null,
      hair: hs, hairEngine: !!(window.HairDarkEngine),
      scale: GODDESS.scale, heightM: GODDESS.heightM, faceYaw: G.faceYaw,
      texLoaded: false, sprite: false, errors: GODDESS.errors.slice(), error: GODDESS.error,
      awakened: !!GODDESS.awakened, visible: !!(GODDESS.fig && GODDESS.fig.visible), grpVisible: !!(GODDESS.grp && GODDESS.grp.visible), outdoor: GODDESS.outdoor !== false,
      hookRegistered: !!(window.ACT1_HOOKS && typeof window.ACT1_HOOKS.playGoddessDescent === 'function'),
      hookName: 'playGoddessDescent', videoSrc: (window.ACT1_HOOKS && window.ACT1_HOOKS.goddessDescentVideoSrc) || null
    };
  };

  /* ============================================== 황금 리본 길잡이(황금 등불 안내 길) + 머리 위 !/? 마커 (r147 레이어)
   * · 엘든 링 축복의 인도 · 츠시마 바람 황금 실타래 — 바닥 점선·마름모 0.
   * · CatmullRomCurve3 완만한 S자 공중 곡선(y = 지면 + 0.55~0.95m)을 2겹 반투명 곡선 리본이 흐른다:
   *     외곽(폭 0.34m · 가우시안 소프트 글로우) + 안쪽(폭 0.13m · 앤틱골드 코어 #fff2c2→#e8b85c)
   *     GLSL 커스텀 셰이더(AdditiveBlending · depthWrite false) — 길이 방향(uv.x)으로 흐르는 빛줄기 파동 +
   *     양끝(0.0·1.0) 투명 페이드 + 가장자리(uv.y) 가우시안 글로우.
   * · 곡선 주변을 따라 천천히 흩날리는 아주 작은 금빛 미세 입자 16개(Points · 크기 극소).
   * · outdoor: getHeight(x,z)+0.55~0.95 · indoor: 0+0.55~0.95. 월드 좌표만 주입받아 그린다(목표 결정은 전투 모듈). */
  var GUIDE = {
    built: false, markersMax: 6, ribbonSegs: 72, ribbonCols: 3, particleCount: 16,
    outerWidth: 0.34, innerWidth: 0.13, floatMin: 0.55, floatMax: 0.95,
    tex: {}, shader: {},
    outdoor: { outer: null, inner: null, outerMat: null, innerMat: null, particles: null, curve: null, pPos: null, pSeed: null, sig: null, sprites: [] },
    indoor: { outer: null, inner: null, outerMat: null, innerMat: null, particles: null, curve: null, pPos: null, pSeed: null, sig: null, sprites: [] },
    debug: { mode: null, trailVisible: false, trailLen: 0, markers: 0, key: null }
  };
  WORLD.guide = GUIDE;

  var RIBBON_VS = [
    'varying vec2 vUv;',
    'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  ].join('\n');
  var RIBBON_FS = [
    'precision mediump float;',
    'uniform float uTime; uniform float uOpacity; uniform vec3 uColorA; uniform vec3 uColorB;',
    'varying vec2 vUv;',
    'void main(){',
    '  float v = abs(vUv.y - 0.5) * 2.0;',
    '  float glow = exp(-v * v * 6.5);',
    '  float core = exp(-v * v * 34.0);',
    '  float ends = smoothstep(0.0, 0.10, vUv.x) * (1.0 - smoothstep(0.90, 1.0, vUv.x));',
    '  float flow = 0.60 + 0.40 * sin(vUv.x * 15.0 - uTime * 2.35);',
    '  float pulse = 0.80 + 0.20 * sin(vUv.x * 4.6 - uTime * 1.15 + 1.3);',
    '  vec3 col = mix(uColorB, uColorA, core);',
    '  float a = (glow * 0.46 + core * 0.80) * ends * flow * pulse * uOpacity;',
    '  gl_FragColor = vec4(col, a);',
    '}'
  ].join('\n');

  function makeRibbonMaterial(kind) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uOpacity: { value: kind === 'outer' ? 0.62 : 0.96 },
        uColorA: { value: new THREE.Color(kind === 'outer' ? '#f4d488' : '#fff2c2') },
        uColorB: { value: new THREE.Color(kind === 'outer' ? '#c9872e' : '#e8b85c') }
      },
      vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
  }

  /* 미세 금빛 입자 텍스처 — 아주 작은 라디얼 글로우 */
  function makeGuideParticleTexture() {
    var cv = document.createElement('canvas'); cv.width = cv.height = 32;
    var c2 = cv.getContext('2d');
    var g = c2.createRadialGradient(16, 16, 0.5, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,244,206,1)'); g.addColorStop(0.35, 'rgba(244,206,120,0.72)'); g.addColorStop(1, 'rgba(232,184,92,0)');
    c2.fillStyle = g; c2.fillRect(0, 0, 32, 32);
    var t = new THREE.CanvasTexture(cv); t.needsUpdate = true; return t;
  }

  function makeMarkTexture(ch) {
    /* 2026-12-28 — 오두막 상자 등 목표 위 부유 마크: 주변 3D 퀄리티에 어울리는 앤틱 골드 세공 '!' 엠블럼.
     *  · 다크 에스프레소 로젠지(마름모꼬리) 판 + 앤틱 골드 베벨 테 + 상하 다이아 핀 + 금빛 세공 글리프
     *  · 미묘한 금빛 글로우(베이크) — 스프라이트 자체의 상하 부유·명멸은 updateQuestGuide 가 담당 */
    var cv = document.createElement('canvas'); cv.width = cv.height = 192;
    var c2 = cv.getContext('2d');
    var cx = 96, cy = 96;
    /* 2026-12-29 지시(박지훈 님) — '!' 마커는 바깥 테두리·배경 판·다이아 핀을 전부 제거하고
     *  부드러운 반투명 금빛/아이보리 '!' 글리프 하나만 은은한 광채·드롭섀도로 둥둥 떠 있게(박스 0). */
    if (ch === '!') {
      /* 1) 아주 은은한 금빛 광채 — 판 없이 글리프 뒤로 스며드는 정도 */
      var glOnly = c2.createRadialGradient(cx, cy, 4, cx, cy, 88);
      glOnly.addColorStop(0, 'rgba(255,214,138,0.26)'); glOnly.addColorStop(0.55, 'rgba(250,190,96,0.10)'); glOnly.addColorStop(1, 'rgba(240,170,60,0)');
      c2.fillStyle = glOnly; c2.fillRect(0, 0, 192, 192);
      /* 2) 반투명 금빛/아이보리 '!' — 하드 테두리 없이 부드러운 드롭섀도만 */
      var onlyFill = c2.createLinearGradient(0, 14, 0, 172);
      onlyFill.addColorStop(0, 'rgba(255,248,224,0.96)'); onlyFill.addColorStop(0.34, 'rgba(255,229,168,0.93)');
      onlyFill.addColorStop(0.68, 'rgba(240,198,126,0.88)'); onlyFill.addColorStop(1, 'rgba(206,154,84,0.82)');
      c2.save();
      c2.shadowColor = 'rgba(14,8,3,0.62)'; c2.shadowBlur = 14; c2.shadowOffsetY = 4;
      c2.fillStyle = onlyFill;
      /* 세로 획 — 위는 둥글고 아래로 갈수록 좁아지는 원뿔대 */
      c2.beginPath();
      c2.moveTo(81, 30); c2.quadraticCurveTo(81, 14, 96, 14); c2.quadraticCurveTo(111, 14, 111, 30);
      c2.lineTo(104.5, 110); c2.quadraticCurveTo(104, 121, 96, 121); c2.quadraticCurveTo(88, 121, 87.5, 110);
      c2.closePath(); c2.fill();
      /* 점 — 둥근 구슬 */
      c2.beginPath(); c2.arc(96, 151, 14.5, 0, Math.PI * 2); c2.fill();
      c2.restore();
      /* 3) 좌상단 은은한 아이보리 하이라이트 — 유리·금속 광택 */
      c2.save();
      c2.lineCap = 'round';
      c2.strokeStyle = 'rgba(255,252,238,0.62)'; c2.lineWidth = 3.2;
      c2.beginPath(); c2.moveTo(88, 34); c2.lineTo(91.5, 104); c2.stroke();
      c2.fillStyle = 'rgba(255,252,238,0.72)';
      c2.beginPath(); c2.arc(91.5, 147, 4.2, 0, Math.PI * 2); c2.fill();
      c2.restore();
      var tOnly = new THREE.CanvasTexture(cv); tOnly.needsUpdate = true; return tOnly;
    }
    /* 1) 은은한 금빛 글로우 */
    var gl = c2.createRadialGradient(cx, cy, 8, cx, cy, 94);
    gl.addColorStop(0, 'rgba(255,206,112,0.46)'); gl.addColorStop(0.55, 'rgba(250,186,86,0.16)'); gl.addColorStop(1, 'rgba(240,170,60,0)');
    c2.fillStyle = gl; c2.fillRect(0, 0, 192, 192);
    /* 2) 로젠지 판(위아래 뾰족한 8각 카르투슈) — 다크 에스프레소 + 앤틱 골드 베벨 테 */
    function lozenge(r, w, h) {
      c2.beginPath(); c2.moveTo(cx, cy - h); c2.lineTo(cx + w, cy - h + r); c2.lineTo(cx + w, cy + h - r);
      c2.lineTo(cx, cy + h); c2.lineTo(cx - w, cy + h - r); c2.lineTo(cx - w, cy - h + r); c2.closePath();
    }
    var goldGrad = c2.createLinearGradient(0, 14, 0, 178);
    goldGrad.addColorStop(0, '#ffeab4'); goldGrad.addColorStop(0.24, '#f1c56a'); goldGrad.addColorStop(0.52, '#c88f37');
    goldGrad.addColorStop(0.80, '#8a571c'); goldGrad.addColorStop(1, '#472a0c');
    lozenge(22, 50, 85); c2.fillStyle = 'rgba(6,4,2,0.72)'; c2.fill();
    lozenge(22, 46, 80); c2.fillStyle = goldGrad; c2.fill();
    c2.lineWidth = 3; c2.strokeStyle = 'rgba(14,8,4,0.96)'; c2.stroke();
    lozenge(18, 38, 72);
    var bed = c2.createLinearGradient(0, 24, 0, 168);
    bed.addColorStop(0, '#2a1a0d'); bed.addColorStop(0.5, '#170e07'); bed.addColorStop(1, '#080504');
    c2.fillStyle = bed; c2.fill(); c2.lineWidth = 1.8; c2.strokeStyle = 'rgba(10,6,3,0.98)'; c2.stroke();
    lozenge(16, 32, 62); c2.lineWidth = 1.3; c2.strokeStyle = 'rgba(255,218,146,0.70)'; c2.stroke();
    /* 3) 상하 다이아 핀 + 좌우 작은 징 */
    function stud(x, y, r) {
      c2.save(); c2.translate(x, y); c2.rotate(Math.PI / 4);
      c2.fillStyle = 'rgba(10,6,3,0.9)'; c2.fillRect(-r - 1.6, -r - 1.6, (r + 1.6) * 2, (r + 1.6) * 2);
      var sg = c2.createLinearGradient(-r, -r, r, r); sg.addColorStop(0, '#fff7dc'); sg.addColorStop(0.5, '#ecc172'); sg.addColorStop(1, '#8a5c24');
      c2.fillStyle = sg; c2.fillRect(-r, -r, r * 2, r * 2);
      c2.fillStyle = 'rgba(255,248,220,0.85)'; c2.fillRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.84);
      c2.restore();
    }
    stud(cx, cy - 82, 5.6); stud(cx, cy + 82, 5.6); stud(cx - 47, cy, 3.6); stud(cx + 47, cy, 3.6);
    /* 4) '?' 글리프 — 세리프 글꼴(로젠지 판 위) */
    var glyphGrad = c2.createLinearGradient(0, 34, 0, 166);
    glyphGrad.addColorStop(0, '#fff1bc'); glyphGrad.addColorStop(0.34, '#f4cb6e'); glyphGrad.addColorStop(0.68, '#cd933b'); glyphGrad.addColorStop(1, '#87561f');
    c2.lineJoin = 'round'; c2.lineCap = 'round';
    c2.font = '900 100px "Noto Serif KR", Georgia, "Times New Roman", serif';
    c2.textAlign = 'center'; c2.textBaseline = 'middle';
    c2.lineWidth = 10; c2.strokeStyle = 'rgba(12,7,3,0.95)'; c2.strokeText(ch, cx, cy + 4);
    c2.fillStyle = glyphGrad; c2.fillText(ch, cx, cy + 4);
    var t = new THREE.CanvasTexture(cv); t.needsUpdate = true; return t;
  }

  function makeRibbonGeometry(maxSegs) {
    var cols = GUIDE.ribbonCols, rows = maxSegs;
    var mk = new THREE.BufferGeometry();
    mk.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3));
    mk.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(rows * cols * 2), 2));
    var idx = [];
    for (var r = 0; r < rows - 1; r++) for (var c = 0; c < cols - 1; c++) {
      var a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
    mk.setIndex(idx); mk.setDrawRange(0, 0);
    return mk;
  }

  function ensureGuide() {
    if (GUIDE.built) return;
    GUIDE.built = true;
    var ptex = makeGuideParticleTexture();
    GUIDE.tex = { bang: makeMarkTexture('!'), ask: makeMarkTexture('?'), particle: ptex };
    [['outdoor', WORLD.scene], ['indoor', INDOOR.scene]].forEach(function (pair) {
      var key = pair[0], scene = pair[1];
      if (!scene) return;
      var set = GUIDE[key];
      ['outer', 'inner'].forEach(function (kind) {
        var mat = makeRibbonMaterial(kind);
        var mesh = new THREE.Mesh(makeRibbonGeometry(GUIDE.ribbonSegs), mat);
        mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 5;
        mesh.name = 'GoldenRibbon' + (kind === 'outer' ? 'Outer' : 'Inner') + '_' + key;
        mesh.userData.kind = 'golden-ribbon-' + kind; mesh.userData.particle = false;
        scene.add(mesh);
        set[kind] = mesh; set[kind + 'Mat'] = mat;
      });
      /* 미세 금빛 입자 16개 */
      var n = GUIDE.particleCount;
      var ppos = new Float32Array(n * 3), pseed = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        pseed[i * 3] = i / n; pseed[i * 3 + 1] = Math.sin(i * 2.399 + 0.4); pseed[i * 3 + 2] = Math.cos(i * 2.399 + 0.4);
        ppos[i * 3 + 1] = -50;
      }
      var pgeo = new THREE.BufferGeometry();
      pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
      var pmat = new THREE.PointsMaterial({ map: ptex, color: 0xffe6a8, size: 0.075, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
      var pts = new THREE.Points(pgeo, pmat);
      pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 6; pts.name = 'GoldenRibbonParticles_' + key;
      pts.userData.kind = 'golden-ribbon-particle';
      scene.add(pts);
      set.particles = pts; set.pPos = ppos; set.pSeed = pseed;
      /* 머리 위 !/? 마커 */
      for (var m = 0; m < GUIDE.markersMax; m++) {
        var mm = new THREE.SpriteMaterial({ map: GUIDE.tex.bang, transparent: true, depthWrite: false, opacity: 0.95 });
        var sp = new THREE.Sprite(mm);
        sp.visible = false; sp.renderOrder = 7; sp.scale.set(0.62, 0.62, 1); sp.name = 'QuestMarker_' + key + '_' + m;
        scene.add(sp); set.sprites.push(sp);
      }
    });
  }

  /* 완만한 S자 공중 곡선(CatmullRomCurve3) — 시작은 플레이어 0.9m 앞, 끝은 목표 stop 전 */
  function buildRibbonCurve(set, pts2d, px, pz, groundFn, indoor, stop) {
    function gy(x, z) { return indoor ? 0 : groundFn(x, z); }
    function hAt(t) { return GUIDE.floatMin + (GUIDE.floatMax - GUIDE.floatMin) * (0.5 + 0.5 * Math.sin(t * 5.2 + 0.6)); }
    var first = pts2d[0] || [px, pz];
    var dx = first[0] - px, dz = first[1] - pz, dl = Math.sqrt(dx * dx + dz * dz) || 1;
    var list = pts2d.map(function (p) { return [p[0], p[1]]; });
    /* 목표 직전 stop 만큼 잘라 리본 끝을 목표 앞에 세운다 */
    if (list.length >= 1 && stop > 0) {
      var L = list[list.length - 1], P = list.length >= 2 ? list[list.length - 2] : [px, pz];
      var sx = L[0] - P[0], sz = L[1] - P[1], sl = Math.sqrt(sx * sx + sz * sz) || 1;
      var cut = Math.min(stop, sl * 0.7);
      list[list.length - 1] = [L[0] - sx / sl * cut, L[1] - sz / sl * cut];
    }
    var v = [new THREE.Vector3(px + dx / dl * 0.9, gy(px, pz) + hAt(0.05) + 0.05, pz + dz / dl * 0.9)];
    var n = list.length;
    for (var i = 0; i < n; i++) {
      var t = (i + 1) / (n + 1);
      v.push(new THREE.Vector3(list[i][0], gy(list[i][0], list[i][1]) + hAt(t), list[i][1]));
    }
    var uniq = [v[0]];
    for (var k = 1; k < v.length; k++) {
      if (uniq[uniq.length - 1].distanceTo(v[k]) > 0.32) uniq.push(v[k]);
    }
    if (uniq.length < 2) return null;
    return new THREE.CatmullRomCurve3(uniq, false, 'catmullrom', 0.5);
  }

  /* 2겹 리본 정점 갱신 — uv: x=길이(t), y=폭(0..1). 외곽 0.34m · 안쪽 0.13m */
  function rebuildRibbon(set, curve, indoor) {
    var SEG = GUIDE.ribbonSegs, cols = GUIDE.ribbonCols;
    var p = curve.getSpacedPoints(SEG);
    var rows = Math.min(SEG + 1, p.length);
    var up = new THREE.Vector3(0, 1, 0), tan = new THREE.Vector3(), side = new THREE.Vector3();
    ['outer', 'inner'].forEach(function (kind) {
      var mesh = set[kind]; if (!mesh) return;
      var halfW = (kind === 'outer' ? GUIDE.outerWidth : GUIDE.innerWidth) * 0.5;
      var pa = mesh.geometry.attributes.position, ua = mesh.geometry.attributes.uv;
      for (var r = 0; r < rows; r++) {
        var a = p[Math.max(0, r - 1)], b = p[Math.min(rows - 1, r + 1)];
        tan.subVectors(b, a); if (tan.lengthSq() < 1e-8) tan.set(0, 0, 1); tan.normalize();
        side.crossVectors(tan, up); if (side.lengthSq() < 1e-8) side.set(1, 0, 0); side.normalize();
        var t = rows > 1 ? r / (rows - 1) : 0;
        for (var c = 0; c < cols; c++) {
          var cv = cols > 1 ? c / (cols - 1) : 0.5;
          var w = (cv - 0.5) * 2;
          var i = r * cols + c;
          pa.setXYZ(i, p[r].x + side.x * w * halfW, p[r].y + side.y * w * halfW, p[r].z + side.z * w * halfW);
          ua.setXY(i, t, cv);
        }
      }
      pa.needsUpdate = true; ua.needsUpdate = true;
      mesh.geometry.setDrawRange(0, (rows - 1) * (cols - 1) * 6);
      mesh.geometry.computeBoundingSphere();
    });
    return rows;
  }

  WORLD.updateQuestGuide = function (o) {
    ensureGuide();
    o = o || {};
    var indoor = o.mode === 'indoor';
    var active = indoor ? GUIDE.indoor : GUIDE.outdoor;
    var inactive = indoor ? GUIDE.outdoor : GUIDE.indoor;
    [inactive.outer, inactive.inner, inactive.particles].forEach(function (m) { if (m) m.visible = false; });
    for (var q = 0; q < inactive.sprites.length; q++) inactive.sprites[q].visible = false;

    var t = o.t || 0, px = o.px || 0, pz = o.pz || 0;
    var groundFn = o.groundFn || worldHeight;
    var vis = false, len = 0, segs = 0;
    var trail = o.trail;
    if (trail && trail.pts && trail.pts.length && active.outer) {
      var lx = px, lz = pz; len = 0;
      for (var i = 0; i < trail.pts.length; i++) {
        len += Math.sqrt(Math.pow(trail.pts[i][0] - lx, 2) + Math.pow(trail.pts[i][1] - lz, 2));
        lx = trail.pts[i][0]; lz = trail.pts[i][1];
      }
      var stop = trail.stop != null ? trail.stop : 0.85;
      var sig = (o.key || '') + '|' + px.toFixed(2) + ',' + pz.toFixed(2) + '|' + (o.mode || '') + '|' +
        trail.pts.map(function (p) { return p[0].toFixed(2) + ':' + p[1].toFixed(2); }).join(';') + '|' + stop;
      if (sig !== active.sig) {
        var curve = buildRibbonCurve(active, trail.pts, px, pz, groundFn, indoor, stop);
        if (curve) { segs = rebuildRibbon(active, curve, indoor); active.curve = curve; active.sig = sig; }
        else { active.curve = null; active.sig = sig; }
      } else if (active.curve) segs = GUIDE.ribbonSegs;
      if (active.curve) {
        vis = true;
        if (active.outerMat) active.outerMat.uniforms.uTime.value = t;
        if (active.innerMat) active.innerMat.uniforms.uTime.value = t;
        active.outer.visible = true; active.inner.visible = true;
        /* 아주 작은 금빛 미세 입자 16개 — 곡선 주변을 따라 천천히 흩날린다 */
        var cu = active.curve, n = GUIDE.particleCount, pp = active.pPos, sd = active.pSeed;
        var pv = new THREE.Vector3();
        for (var k = 0; k < n; k++) {
          var u = ((t * 0.045) + sd[k * 3]) % 1;
          if (u < 0) u += 1;
          cu.getPointAt(u, pv);
          var ang = t * (0.8 + 0.35 * Math.sin(k * 1.7)) + k * 2.4;
          var rad = 0.10 + 0.12 * (0.5 + 0.5 * Math.sin(t * 1.7 + k * 1.1));
          pp[k * 3] = pv.x + Math.cos(ang) * rad;
          pp[k * 3 + 1] = pv.y + Math.sin(t * 1.9 + k * 0.9) * 0.10 + 0.04;
          pp[k * 3 + 2] = pv.z + Math.sin(ang) * rad;
        }
        active.particles.geometry.attributes.position.needsUpdate = true;
        active.particles.material.opacity = 0.72 + 0.22 * Math.sin(t * 2.2);
        active.particles.visible = true;
      }
    }
    if (!vis) { active.outer.visible = false; active.inner.visible = false; active.particles.visible = false; }
    /* 머리 위 ! / ? 마커 */
    var mk = o.markers || [], shown = 0;
    for (var m = 0; m < active.sprites.length; m++) {
      var spr = active.sprites[m], item = mk[m];
      if (!item) { spr.visible = false; continue; }
      var gy = indoor ? 0 : groundFn(item.x, item.z);
      /* 2026-12-29 — '!' 클린 글리프는 판이 없어 머리·상자에 점이 묻히지 않게 0.15m 더 띄운다('?'는 기존 높이 유지) */
      var lift = (item.tex === 'ask') ? 0 : 0.15;
      spr.position.set(item.x, gy + item.y + lift + Math.sin(t * 2.4 + m * 1.7) * 0.085, item.z);   /* 상하 부유 — 목표 안내 마커 */
      var tex = GUIDE.tex[item.tex === 'ask' ? 'ask' : 'bang'];
      if (spr.material.map !== tex) { spr.material.map = tex; spr.material.needsUpdate = true; }
      var sc = item.tex === 'ask' ? 0.82 : 0.68;
      spr.scale.set(sc, sc, 1);
      spr.material.opacity = 0.93 + 0.07 * Math.sin(t * 2.8 + m);
      spr.visible = true; shown++;
    }
    GUIDE.debug = {
      mode: o.mode || null, trailVisible: vis, trailLen: Math.round(len * 10) / 10, markers: shown, key: o.key || null,
      ribbonSegs: vis ? segs : 0, ribbonType: 'catmull-glsl-2layer', ribbonLayers: vis ? 2 : 0,
      particles: vis ? GUIDE.particleCount : 0, floatBand: [GUIDE.floatMin, GUIDE.floatMax], dots: 0
    };
  };


  /* ============================================== 부트 */
  WORLD.build = function (canvas, onProgress) {
    var renderer;
    try {
      /* alpha:true — 실외에서는 투명 클리어로 뒤의 다크엔진 마을을 비추고, 실내는 불투명 배경을 그대로 그린다 */
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setClearColor(0x000000, 0);
    } catch (e) {
      throw new Error('webgl-unavailable');
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = false;
    renderer.outputEncoding = THREE.sRGBEncoding;
    WORLD.renderer = renderer;

    buildIndoor();
    buildOutdoor();

    function resize() {
      var w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false);
      [WORLD.cam, INDOOR.cam].forEach(function (c) {
        if (!c) return;
        c.aspect = w / h;
        c.updateProjectionMatrix();
      });
      resizeCabin();
      resizeChief();
    }
    window.addEventListener('resize', resize);
    resize();

    if (onProgress) onProgress(1);
    /* 다크엔진 3D 오두막 실내(실내 시작 모드)를 먼저 띄우고, 3D 고향 마을은 부트 완료 뒤 비동기로 조립 */
    setTimeout(function () { WORLD.initCabin3D(); }, 0);
    setTimeout(function () { WORLD.initChief3D(); }, 40);
    setTimeout(function () { WORLD.initVillage3D(); }, 80);
    return WORLD;
  };

  /* 지형 높이 샘플 — 전부 WORLD.groundY 하나만 쓴다 (다크엔진 getHeight, 로드 전에는 동일 식 대체) */
  WORLD.groundY = worldHeight;

  /* QA 계약: 지형 높이·평지·메시 일치도 — 메시 일치도는 다크엔진 Terrain 메시 정점으로 계산 */
  WORLD.terrainInfo = function () {
    var g = worldHeight;
    var pts = {
      plaza: g(W.plaza.x, W.plaza.z - 0.5),
      cabin: g(W.cabinExterior.x, W.cabinExterior.z),
      cabinExit: g(-19.3, 16.0),
      forge: g(W.forge.x, W.forge.z),
      eastField: g(36, 0),
      eastBehind: g(46, 0),
      northRidge: g(0, -40),
      northEdge: g(0, -46)
    };
    var meshErr = -1, segs = 0;
    var tm = VILLAGE.terrainMesh;
    if (tm && tm.geometry && tm.geometry.attributes && tm.geometry.attributes.position) {
      meshErr = 0;
      var gp = tm.geometry.attributes.position;
      for (var i = 0; i < gp.count; i++) {
        var e = Math.abs(gp.getY(i) - g(gp.getX(i), gp.getZ(i)));
        if (e > meshErr) meshErr = e;
      }
      segs = (tm.geometry.parameters && tm.geometry.parameters.widthSegments) || 0;
    }
    return { pts: pts, meshErrorMax: meshErr, plazaFlatRadius: 12.5, cabinFlatRadius: 5.5, meshSegments: segs, heightSource: VILLAGE.api ? 'act1_hometown_darkengine.getHeight' : 'fallback-identical' };
  };

  /* 높이 대체식 ↔ 모듈 getHeight 최대 오차(로드 후) — QA 계약: 0 이어야 한다 */
  WORLD.heightParity = function () {
    if (!VILLAGE.api) return null;
    var pts = [[0, 0], [-24, 16], [12, 7], [34, 2.6], [40, 0], [45, 0], [42, 6], [2.4, -37.5], [-9, -36.5], [-30, 20], [26, 3.4], [-36, 28], [46, -42]];
    var mx = 0;
    pts.forEach(function (p) { var e = Math.abs(darkHeightFallback(p[0], p[1]) - VILLAGE.api.getHeight(p[0], p[1])); if (e > mx) mx = e; });
    return mx;
  };

  /* ══════════ 2026-12-26: 안전지대 · 스폰 검증 · 목책 충돌 · 시야 오클루더 — 다크엔진 모듈 로드 전 대체 구현 포함 ══════════ */
  /* 마을 안전지대(목책 타원 19.5×18.5 · 중심 0,-0.5) 판정 — 모듈 로드 후에는 모듈 단일 기준(H.contains) */
  if (typeof WORLD.isInVillageSafeZone !== 'function') {
    WORLD.isInVillageSafeZone = function (x, z, r) {
      r = r || 0;
      var ex = 19.5 + r, ez = 18.5 + r;
      return ((x * x) / (ex * ex) + ((z + 0.5) * (z + 0.5)) / (ez * ez)) <= 1;
    };
  }
  /* 확장 마을 황금 밀밭 타원 — 모듈 로드 전에도 같은 좌표(FARM.field: -37.5, 2.5 · rx 11 · rz 12)로 스폰을 막는다 */
  if (typeof WORLD.inWheatField !== 'function') {
    WORLD.inWheatField = function (x, z, r) {
      r = r || 0;
      var dx = (x + 37.5) / (11.0 + r), dz = (z - 2.5) / (12.0 + r);
      return dx * dx + dz * dz <= 1;
    };
  }
  /* 몬스터 스폰 적합 — 모듈 로드 전에는 안전지대·밀밭·충돌체·경계만 보수적으로 막는다 */
  if (typeof WORLD.isValidMonsterSpawn !== 'function') {
    WORLD.isValidMonsterSpawn = function (x, z, r) {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
      r = r == null ? 0.45 : r;
      var b = W.bounds;
      if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return false;
      if (WORLD.isInVillageSafeZone(x, z, r)) return false;
      if (WORLD.inWheatField(x, z, r + 0.6)) return false;
      var cs = WORLD.colliders || [];
      for (var i = 0; i < cs.length; i++) {
        var c = cs[i];
        if (Math.hypot(x - c.x, z - c.z) < c.r + r + 1.2) return false;
      }
      return true;
    };
  }
  /* 목책 울타리 충돌 — 모듈 로드 전에는 항등(그대로 통과) */
  if (typeof WORLD.resolvePalisadeMove !== 'function') {
    WORLD.resolvePalisadeMove = function (px, pz, nx, nz, r) { return { x: nx, z: nz, blocked: false, slide: false, gate: null, side: null }; };
  }
  /* 시야 반투명 페이드 — 카메라→주인공 사이를 가리는 건물·지붕(다크엔진 오클루더) */
  WORLD.updateOutdoorOcclusionFade = function (cameraPos, playerPos) {
    var town = VILLAGE.town;
    if (!town || typeof town.updateOcclusionFade !== 'function') return null;
    var r = town.updateOcclusionFade(cameraPos, playerPos);
    WORLD.occlusion = r;
    return r;
  };
  WORLD.occlusionInfo = function () {
    var town = VILLAGE.town;
    if (!town || typeof town.getOcclusionState !== 'function') return { occluderCount: 0, ids: [], blocked: [], fades: {}, opacity: 0.22, anyFaded: false };
    var st = town.getOcclusionState();
    st.lastRun = WORLD.occlusion || null;
    return st;
  };

  /* QA·디버그 — 다크엔진 3D 마을 상태 */
  WORLD.villageInfo = function () {
    var town = VILLAGE.town, ctx = town ? town.context : null;
    var stats = null;
    try { stats = town ? town.getStats() : null; } catch (e) { /* noop */ }
    return {
      enabled: VILLAGE.enabled, loading: VILLAGE.loading, ready: VILLAGE.ready,
      error: VILLAGE.error, readyError: VILLAGE.readyError, quality: VILLAGE.quality, renderScale: VILLAGE.renderScale,
      hasRenderer: !!(town && town.getRenderer && town.getRenderer()),
      externalCamera: !!(ctx && ctx.externalCamera),
      buildings: ctx && ctx.buildings ? ctx.buildings.length : 0,
      glbSlots: ctx && ctx.glbSlots ? ctx.glbSlots.length : 0,
      glb: ctx && ctx.glbStatus ? Object.assign({}, ctx.glbStatus) : {},
      treeSource: ctx ? (ctx.treeSource || null) : null,
      stats: stats,
      bounds: VILLAGE.bounds,
      circles: VILLAGE.api ? VILLAGE.api.COLLISION.circles.length : 0,
      spawns: VILLAGE.api ? JSON.parse(JSON.stringify(VILLAGE.api.SPAWNS)) : null,
      /* 2026-12-26 — PR #782 확장 마을(밀밭·풍차·시냇물·물레방아·북쪽 소나무·조각 간판 4종)·안전지대 문 4곳·오클루더 9 */
      expanded: stats ? { wheat: stats.wheat, windmill: stats.windmill, waterwheel: stats.waterwheel, woodenSigns: stats.woodenSigns, safeZoneGates: stats.safeZoneGates, laundryCloths: stats.laundryCloths, hillNorthPines: stats.hill ? stats.hill.northPines : null, occluders: stats.occluders } : null,
      safeZoneGates: stats ? stats.safeZoneGates : null,
      occluders: stats ? stats.occluders : null,
      /* QA·충돌 검증용 — 목책 타원 + 문 4곳 통로(위치·방향·반폭·깊이) */
      safeZone: (VILLAGE.api && VILLAGE.api.VILLAGE_SAFE_ZONE) ? {
        cx: VILLAGE.api.VILLAGE_SAFE_ZONE.cx, cz: VILLAGE.api.VILLAGE_SAFE_ZONE.cz, rx: VILLAGE.api.VILLAGE_SAFE_ZONE.rx, rz: VILLAGE.api.VILLAGE_SAFE_ZONE.rz,
        gates: VILLAGE.api.VILLAGE_SAFE_ZONE.gates.map(function (g) { return { id: g.id, x: Math.round(g.x * 1000) / 1000, z: Math.round(g.z * 1000) / 1000, dirX: g.dirX, dirZ: g.dirZ, halfW: g.halfW, depth: g.depth }; })
      } : null,
      heightSource: VILLAGE.api ? 'act1_hometown_darkengine.getHeight' : 'fallback-identical',
      heightParity: WORLD.heightParity()
    };
  };

  WORLD.updateIndoorCamera = updateIndoorCamera;
  WORLD.buildFigure = buildFigure;
  WORLD.buildWeapon = buildWeapon;

  window.Act1World = WORLD;
})();
