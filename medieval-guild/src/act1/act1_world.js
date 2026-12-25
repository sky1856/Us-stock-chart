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

  function darkHeightFallback(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
    var roll = Math.sin(x * 0.055 + 0.7) * Math.cos(z * 0.05 - 0.4) * 0.38 +
               Math.sin(x * 0.023 - 1.1) * Math.sin(z * 0.027 + 0.5) * 0.55;
    var east = smoothstep01((x - 16) / 18) * 1.45 + smoothstep01((x - 33) / 15) * 2.35;
    east *= 0.82 + 0.18 * Math.sin(z * 0.09 + 0.6);
    var north = smoothstep01((-14 - z) / 18) * 1.65 + smoothstep01((-30 - z) / 16) * 2.45;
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
    if (opts.cape) {
      var cape = new THREE.Mesh(new THREE.PlaneGeometry(isF ? 0.34 : 0.4, 0.78, 1, 1), new THREE.MeshLambertMaterial({ color: opts.cape, side: THREE.DoubleSide }));
      cape.position.set(0, 1.0, -0.2); cape.rotation.x = 0.14; g.add(cape);
      g.userData.cape = cape;
    }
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

  /* 실내 카메라: 플레이어를 향해 살짝 내려보는 부드러운 팔로우 */
  var camPos = new THREE.Vector3(), camAim = new THREE.Vector3();
  function updateIndoorCamera(dt, px, pz, t) {
    var cam = INDOOR.cam;
    var tx = clamp(px, -2.2, 1.6), tz = clamp(pz, -1.6, 2.0);
    var gx = tx * 0.42 + clamp(px * 0.22, -1.2, 1.2), gz = tz + 3.15 + 0.9;
    camPos.set(clamp(gx, -2.6, 2.6), 2.85, clamp(gz, 4.4, 5.4));
    camAim.set(tx * 0.5, 0.9, tz * 0.5 - 0.2);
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
    import('./act1_hometown_darkengine.js').then(function (H) {
      if (!H || typeof H.createHometown3D !== 'function' || typeof H.getHeight !== 'function') {
        VILLAGE.loading = false; VILLAGE.error = 'module-invalid'; return;
      }
      VILLAGE.api = { getHeight: H.getHeight, isBlocked: H.isBlocked, COLLISION: H.COLLISION, SPAWNS: H.SPAWNS, LAYOUT: H.LAYOUT };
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
        VILLAGE.ready = true;
        VILLAGE.loading = false;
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
      m.renderOrder = 1;
      return m;
    } catch (e) { return null; }
  }
  WORLD.makeBlobShadow = makeBlobShadow;

  /* ============================================== 진입/전환 */
  WORLD.enterIndoor = function (playerGroup) {
    WORLD.mode = 'indoor';
    playerGroup.position.set(W.cabin.spawn.x, 0, W.cabin.spawn.z);
    playerGroup.rotation.y = W.cabin.spawn.yaw;
    WORLD.camera = INDOOR.cam;
    if (playerGroup.parent !== INDOOR.scene) INDOOR.scene.add(playerGroup);
    var blobIn = playerGroup.getObjectByName('a1Blob');
    if (blobIn) blobIn.visible = false;
  };
  WORLD.exitToOutdoor = function (playerGroup) {
    WORLD.mode = 'outdoor';
    /* 오두막 문밖 — 모듈 SPAWNS.cabinDoor(-19.3, 16.0, yaw π/2) 에 정확히 선다 */
    var sp = WORLD.getOutdoorSpawn();
    playerGroup.position.set(sp.x, worldHeight(sp.x, sp.z), sp.z);
    playerGroup.rotation.y = sp.yaw;
    WORLD.camera = WORLD.cam;
    if (playerGroup.parent !== WORLD.scene) WORLD.scene.add(playerGroup);
    var blobOut = playerGroup.getObjectByName('a1Blob');
    if (blobOut) blobOut.visible = true;
    VILLAGE.forceRender = true;
  };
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

  /* 실내 충돌 — 문은 문 열림 전 벽 취급 */
  WORLD.indoorCollide = function (px, pz) {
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
    for (var i = 0; i < furn.length; i++) {
      var c = furn[i];
      var dx = px - c.x, dz = pz - c.z;
      var rr = c.r;
      if (dx * dx + dz * dz < rr * rr) {
        var d = Math.sqrt(dx * dx + dz * dz) || 0.001;
        px = c.x + dx / d * rr; pz = c.z + dz / d * rr;
      }
    }
    return { x: px, z: pz, hit: moved };
  };

  /* ============================================== 애니메이션 루프용 틱 */
  WORLD.tick = function (t, dt) {
    var i;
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
  var V_RENDER_MODULO = 12, vFrame = 0;
  /* QA·캡처용: 지금 이 카메라 포즈로 마을을 즉시 한 번 그리고 두 레이어를 맞춘다 */
  WORLD.forceVillageRender = function () {
    if (!villageLive()) return false;
    syncVillageCamera();
    VILLAGE.town.update(0.016);
    VILLAGE.forceRender = false;
    if (WORLD.renderer && WORLD.camera) WORLD.renderer.render(WORLD.mode === 'indoor' ? INDOOR.scene : WORLD.scene, WORLD.camera);
    return true;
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
    }
    window.addEventListener('resize', resize);
    resize();

    if (onProgress) onProgress(1);
    /* 다크엔진 3D 마을은 부트 완료 뒤 비동기로 조립(부트 화면·A1.booted 를 막지 않는다) */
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
      heightSource: VILLAGE.api ? 'act1_hometown_darkengine.getHeight' : 'fallback-identical',
      heightParity: WORLD.heightParity()
    };
  };

  WORLD.updateIndoorCamera = updateIndoorCamera;
  WORLD.buildFigure = buildFigure;
  WORLD.buildWeapon = buildWeapon;

  window.Act1World = WORLD;
})();
