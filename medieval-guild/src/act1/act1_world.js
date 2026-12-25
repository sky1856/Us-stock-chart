/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_world.js
 * Three.js r147 전역 THREE(+GLTFLoader) 기반. EffectComposer/UnrealBloomPass/HalfFloat 미사용(iOS 안전).
 *  - 실내: 아버지의 오두막(7m×6m 목조, 벽난로 3겹 GLSL 불꽃, 참나무 상자, 침대·식탁·가문의 깃발, 나무 문)
 *  - 실외: 남서쪽 오두막 외관 + 중앙 작은 고향 마을(여관·대장간 화덕·우물·모닥불) + 동쪽/북쪽 초보 사냥터
 *  - GLB는 실존 파일만 안전 로드(타임아웃·onError 폴백, 404/콘솔 에러 0)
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
    propSlots: [],      // 실존 GLB 소품 슬롯 6종(9 인스턴스) — source 'glb' | 'fallback'
    buildingSlots: [],  // 건물 GLB 슬롯 훅 — arch-half-timber-house.glb 1줄 교체 대기
    setZone: null,  // (id, name, sub) — combat이 주입
    onLoadProgress: null,
    _rafTime: 0
  };

  /* ------------------------------------------------------------ 헬퍼 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function smoothstep01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  /* ============================================== 지형 높이맵 — 단일 기준 getTerrainHeight(x, z)
   * 플레이어 · 몬스터 · 소품 · 풀 · 돌길 · 드랍 · 투사체 · 카메라가 모두 이 함수만 샘플한다.
   *  · 마을 광장(반경 12.5m)과 오두막 터(반경 5.5m)는 정확히 평평한 0m (걷기 편한 광장)
   *  · 동쪽 사냥터 뒤편(x 16→48)과 북쪽 능선(z -14→-46)은 완만히 솟는 구릉
   *  · 그 사이 완만한 물결(roll)로 단조로운 평면 인상을 없앤다. */
  var TERRAIN = {
    plazaCenter: { x: W.plaza.x, z: W.plaza.z - 0.5 },
    plazaFlatR0: 12.5, plazaFlatR1: 20.0,
    cabinFlatR0: 5.5, cabinFlatR1: 12.5
  };
  function getTerrainHeight(x, z) {
    var roll = Math.sin(x * 0.055 + 0.7) * Math.cos(z * 0.05 - 0.4) * 0.38 +
               Math.sin(x * 0.023 - 1.1) * Math.sin(z * 0.027 + 0.5) * 0.55;
    var east = smoothstep01((x - 16) / 18) * 1.45 + smoothstep01((x - 33) / 15) * 2.35;
    east *= 0.82 + 0.18 * Math.sin(z * 0.09 + 0.6);
    var north = smoothstep01((-14 - z) / 18) * 1.65 + smoothstep01((-30 - z) / 16) * 2.45;
    north *= 0.82 + 0.18 * Math.sin(x * 0.085 - 0.4);
    var h = roll + east + north;
    var dp = Math.sqrt(Math.pow(x - TERRAIN.plazaCenter.x, 2) + Math.pow(z - TERRAIN.plazaCenter.z, 2));
    var dc = Math.sqrt(Math.pow(x - W.cabinExterior.x, 2) + Math.pow(z - W.cabinExterior.z, 2));
    var flat = smoothstep01((dp - TERRAIN.plazaFlatR0) / (TERRAIN.plazaFlatR1 - TERRAIN.plazaFlatR0)) *
               smoothstep01((dc - TERRAIN.cabinFlatR0) / (TERRAIN.cabinFlatR1 - TERRAIN.cabinFlatR0));
    return h * flat;
  }
  WORLD.getTerrainHeight = getTerrainHeight;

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

  /* ============================================== 실외 — 고향 마을 + 사냥터 */
  function buildOutdoor() {
    var scene = new THREE.Scene();
    scene.background = new THREE.Color('#10130e');
    scene.fog = new THREE.Fog('#10130e', 42, 130);
    var root = new THREE.Group(); scene.add(root);
    WORLD.scene = scene;

    /* 지면 — 단일 getTerrainHeight(x, z) 샘플 (마을·오두막 평지 → 사냥터 뒤편·북쪽 능선 완만한 구릉) */
    var g = new THREE.PlaneGeometry(240, 240, 96, 96);
    g.rotateX(-Math.PI / 2);
    var pos = g.attributes.position;
    var col = new Float32Array(pos.count * 3);
    var cDark = [0.27, 0.34, 0.19], cLite = [0.45, 0.51, 0.31];
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var th = getTerrainHeight(x, z);
      pos.setY(i, th);
      var n = Math.sin(x * 0.17 + 0.4) * Math.cos(z * 0.15 - 0.8) * 0.5 + 0.5;
      var k = clamp(0.42 + th * 0.10 + (n - 0.5) * 0.55, 0, 1);
      col[i * 3] = cDark[0] + (cLite[0] - cDark[0]) * k;
      col[i * 3 + 1] = cDark[1] + (cLite[1] - cDark[1]) * k;
      col[i * 3 + 2] = cDark[2] + (cLite[2] - cDark[2]) * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    var groundM = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    var ground = new THREE.Mesh(g, groundM);
    scene.add(ground);
    WORLD.ground = ground;

    /* 잔디 뭉치(마을 주변 밀도↑) — 지형 높이에 정확히 심는다 */
    var grassG = new THREE.Group();
    var gm = new THREE.MeshLambertMaterial({ color: '#6e8442', side: THREE.DoubleSide });
    var bladeGeo = new THREE.ConeGeometry(0.035, 0.42, 3);
    var nGrass = 460;
    for (var gi = 0; gi < nGrass; gi++) {
      var gx = rnd(-34, 44), gz = rnd(-44, 24);
      var gmMesh = new THREE.Mesh(bladeGeo, gm);
      var sc = rnd(0.7, 1.6);
      gmMesh.scale.set(1, sc, 1);
      gmMesh.position.set(gx, getTerrainHeight(gx, gz) + 0.19 * sc, gz);
      gmMesh.rotation.z = rnd(-0.2, 0.2);
      grassG.add(gmMesh);
    }
    scene.add(grassG);
    WORLD.grass = grassG;

    /* 돌길 — 오두막→마을, 마을→동쪽, 마을→북쪽 (돌마다 지형 높이 샘플) */
    var pathM = mat('#7a6a4a');
    function path(x1, z1, x2, z2, width) {
      var dx = x2 - x1, dz = z2 - z1, len = Math.sqrt(dx * dx + dz * dz);
      var n = Math.ceil(len / 1.15);
      for (var i = 0; i <= n; i++) {
        var t = i / n;
        var px = x1 + dx * t + rnd(-0.3, 0.3), pz = z1 + dz * t + rnd(-0.3, 0.3);
        var st = new THREE.Mesh(new THREE.CircleGeometry(rnd(0.42, 0.62) * (width || 1), 6), pathM);
        st.rotation.x = -Math.PI / 2;
        st.position.set(px, getTerrainHeight(px, pz) + 0.045, pz);
        st.rotation.z = rnd(0, 6.28);
        scene.add(st);
      }
    }
    path(W.cabinExterior.doorX, W.cabinExterior.doorZ, -6, 8, 1.1); path(-6, 8, 0, 2.5);
    path(2, 1.5, 20, 0, 1.2); path(20, 0, 40, 2, 1.0);      // 동쪽
    path(0, -3, 2, -20, 1.1); path(2, -20, 0, -38, 1.0);    // 북쪽

    /* ── 하프팀버 마을 집 3채 ── */
    function house(x, z, ry, scale, wallColor) {
      var grp = new THREE.Group();
      grp.position.set(x, 0, z); grp.rotation.y = ry || 0;
      var s = scale || 1;
      var wallM = mat(wallColor || '#c9b48e');
      var beamM = mat('#4a3620'), roofM = mat('#7a4a33');
      var body = box(4.6 * s, 2.5 * s, 3.6 * s, wallM, 0, 1.25 * s, 0); grp.add(body);
      /* 팀버 프레임 */
      [[-2.28 * s, 0], [2.28 * s, 0]].forEach(function (p) { grp.add(box(0.16 * s, 2.5 * s, 0.16 * s, beamM, p[0], 1.25 * s, 1.82 * s)); grp.add(box(0.16 * s, 2.5 * s, 0.16 * s, beamM, p[0], 1.25 * s, -1.82 * s)); });
      grp.add(box(4.6 * s, 0.15 * s, 0.16 * s, beamM, 0, 2.45 * s, 1.82 * s));
      grp.add(box(4.6 * s, 0.15 * s, 0.16 * s, beamM, 0, 2.45 * s, -1.82 * s));
      /* 지붕 */
      var roof = new THREE.Mesh(new THREE.ConeGeometry(3.4 * s, 1.7 * s, 4), roofM);
      roof.rotation.y = Math.PI / 4; roof.position.y = 3.2 * s; roof.scale.z = 0.62; grp.add(roof);
      /* 문·창 */
      var doorM = box(0.85 * s, 1.5 * s, 0.08 * s, mat('#3f2c17'), 0.8 * s, 0.75 * s, 1.84 * s); grp.add(doorM);
      var win = box(0.7 * s, 0.7 * s, 0.06 * s, new THREE.MeshBasicMaterial({ color: '#ffca7a' }), -1.1 * s, 1.5 * s, 1.84 * s); grp.add(win);
      var wl = new THREE.PointLight('#ffb45e', 0.4, 5, 2); wl.position.set(-1.1 * s, 1.6 * s, 2.3 * s); grp.add(wl);
      root.add(grp);
      WORLD.colliders.push({ x: x, z: z, r: 2.9 * s });
      return grp;
    }
    var inn = house(-8, -9, 0.5, 1.18, '#c9b48e');           // 여관(가장 큼)
    var houseS = house(6.5, 7.5, -0.4, 0.92, '#bfa87f');
    var houseNE = house(9.5, -3.5, 0.9, 0.8, '#c2a97e');

    /* ── 건물 GLB 슬롯 훅 ──
     * 지금은 기존 절차 플레이스홀더(더미)를 그대로 둔다(기하 무수정).
     * ACT1.ARCH_SLOTS.halfTimberHouse.glbPath 한 줄만 켜면 4곳이 자동 교체된다. */
    var PRIM_REFS = WORLD._primRefs || (WORLD._primRefs = {});
    function registerBuildingSlot(def) {
      var slot = {
        slotId: def.slotId, label: def.label, x: def.x, z: def.z, rotY: def.rotY,
        targetHeight: def.targetHeight, placeholder: def.placeholder, glbHolder: null,
        source: 'placeholder', glbPath: null, tint: 0.55, roughness: 0.85, metalness: 0.0
      };
      WORLD.buildingSlots.push(slot);
      mountBuildingSlot(slot, CFG.ARCH_SLOTS && CFG.ARCH_SLOTS.halfTimberHouse);
      return slot;
    }
    function mountBuildingSlot(slot, cfg) {
      if (slot.glbHolder && slot.glbHolder.parent) { slot.glbHolder.parent.remove(slot.glbHolder); slot.glbHolder = null; }
      if (slot.placeholder && !slot.placeholder.parent) root.add(slot.placeholder);
      slot.source = 'placeholder';
      var glbPath = cfg && cfg.glbPath ? cfg.glbPath : null;
      slot.glbPath = glbPath;
      if (!glbPath) return;
      slot.tint = cfg.tint != null ? cfg.tint : 0.55;
      slot.roughness = cfg.roughness != null ? cfg.roughness : 0.85;
      slot.metalness = cfg.metalness != null ? cfg.metalness : 0.0;
      loadGLB(glbPath, function (gltf) {
        try {
          var inst = prepareGlbInstance(gltf.scene, { targetHeight: slot.targetHeight, tint: slot.tint, roughness: slot.roughness, metalness: slot.metalness });
          var holder = new THREE.Group();
          holder.name = 'arch:' + slot.slotId;
          holder.position.set(slot.x, getTerrainHeight(slot.x, slot.z), slot.z);
          holder.rotation.y = slot.rotY;
          holder.add(inst);
          root.add(holder);
          if (slot.placeholder && slot.placeholder.parent) slot.placeholder.parent.remove(slot.placeholder);
          slot.glbHolder = holder; slot.source = 'glb';
        } catch (e) { slot.source = 'placeholder'; }
      }, function () { slot.source = 'placeholder'; });
    }
    WORLD.reloadBuildingSlots = function () {
      var cfg = CFG.ARCH_SLOTS && CFG.ARCH_SLOTS.halfTimberHouse;
      for (var s = 0; s < WORLD.buildingSlots.length; s++) mountBuildingSlot(WORLD.buildingSlots[s], cfg);
      return WORLD.buildingSlots.map(function (b) { return b.slotId + ':' + b.source; });
    };
    registerBuildingSlot({ slotId: 'house-inn', label: '여관 「잿빛 멧돼지」', x: -8, z: -9, rotY: 0.5, targetHeight: 5.2, placeholder: inn });
    registerBuildingSlot({ slotId: 'house-village-s', label: '마을 민가(남)', x: 6.5, z: 7.5, rotY: -0.4, targetHeight: 4.1, placeholder: houseS });
    registerBuildingSlot({ slotId: 'house-village-ne', label: '마을 민가(동북)', x: 9.5, z: -3.5, rotY: 0.9, targetHeight: 3.6, placeholder: houseNE });

    /* 여관 간판 */
    var signP = cyl(0.05, 0.05, 1.5, 5, mat('#3f2c17'), -8.8, 1.5, -6.2);
    signP.rotation.z = 0.1; root.add(signP);
    var sign = box(1.1, 0.6, 0.05, mat('#5a4326'), -8.6, 2.0, -6.15); sign.rotation.y = 0.5; root.add(sign);

    /* ── 대장간 화덕(노점 형태) ── */
    var forge = new THREE.Group();
    forge.position.set(W.forge.x, 0, W.forge.z);
    var anvilM = mat('#4a4a50'), stoneM = mat('#6e6a63');
    var fbase = box(2.2, 0.9, 1.5, stoneM, 0, 0.45, 0); forge.add(fbase);
    var chimney = box(0.6, 2.6, 0.6, stoneM, -0.6, 1.3, -0.3); forge.add(chimney);
    var anvil = box(0.7, 0.22, 0.3, anvilM, 0.35, 1.0, 0.2); forge.add(anvil);
    var anvilFoot = box(0.3, 0.3, 0.26, mat('#5a4326'), 0.35, 0.78, 0.2); forge.add(anvilFoot);
    var fflame = addFlame(WORLD.fires, { count: 52, radius: 0.42, height: 1.5, spread: 0.9, core: '#ffe08a', tip: '#e2502a', pos: { x: W.forge.x - 0.55, y: 0.92, z: W.forge.z - 0.25 }, light: 1.0, lightDist: 9, lightColor: '#ff9a3c' }, scene);
    root.add(forge);
    WORLD.forgePos = { x: W.forge.x, z: W.forge.z, r: W.forge.r };
    /* 무기 거치대 */
    var rack = box(1.6, 0.08, 0.08, mat('#4a3620'), W.forge.x + 1.9, 1.1, W.forge.z + 0.4);
    root.add(rack);
    var rackBlades = [];
    for (var ri = 0; ri < 3; ri++) {
      var dsp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 0.02), mat('#8d8478'));
      dsp.position.set(W.forge.x + 1.55 + ri * 0.35, 0.7, W.forge.z + 0.4); root.add(dsp);
      rackBlades.push(dsp);
    }
    PRIM_REFS.forgeAnvil = [anvil, anvilFoot];
    PRIM_REFS.forgeRack = [rack].concat(rackBlades);

    /* ── 우물 ── */
    var well = new THREE.Group();
    well.position.set(W.well.x, 0, W.well.z);
    var wstone = mat('#7d7a72');
    well.add(cyl(0.85, 0.95, 0.8, 12, wstone, 0, 0.4, 0));
    well.add(cyl(0.7, 0.7, 0.1, 12, mat('#2a3a44'), 0, 0.82, 0));
    [-0.8, 0.8].forEach(function (p) { well.add(box(0.12, 1.7, 0.12, mat('#4a3620'), p, 1.2, 0)); });
    var wroof = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.6, 4), mat('#7a4a33'));
    wroof.rotation.y = Math.PI / 4; wroof.position.y = 2.2; well.add(wroof);
    root.add(well);
    WORLD.colliders.push({ x: W.well.x, z: W.well.z, r: 1.1 });

    /* ── 중앙 모닥불(광장) ── */
    var cp = { x: W.plaza.x, z: W.plaza.z - 0.5 };
    for (var li = 0; li < 5; li++) {
      var lg = cyl(0.09, 0.1, 1.15, 5, mat('#3a2a16'), cp.x, 0.3, cp.z);
      lg.rotation.z = 0.9; lg.rotation.y = li * 1.256;
      lg.position.x += Math.cos(li * 1.256) * 0.3; lg.position.z += Math.sin(li * 1.256) * 0.3;
      root.add(lg);
    }
    var stones = new THREE.Group();
    for (var si = 0; si < 7; si++) {
      var stn = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), mat('#6e6a63'));
      var ang = si * 0.9;
      stn.position.set(cp.x + Math.cos(ang) * 0.95, 0.12, cp.z + Math.sin(ang) * 0.95);
      stones.add(stn);
    }
    root.add(stones);
    addFlame(WORLD.fires, { count: 80, radius: 0.55, height: 2.2, spread: 1.0, core: '#ffd76a', tip: '#d84a1e', pos: { x: cp.x, y: 0.2, z: cp.z }, light: 1.5, lightDist: 15, lightColor: '#ffb457' }, scene);
    WORLD.campfirePos = cp;

    /* ── 남서쪽 언덕: 아버지의 오두막 외관 ── */
    var cab = new THREE.Group();
    cab.position.set(W.cabinExterior.x, 0, W.cabinExterior.z);
    cab.rotation.y = 0.62;
    var clogM = mat('#543e24'), clogM2 = mat('#47331e');
    for (var cj = 0; cj < 4; cj++) {
      var cl = box(5.4, 0.75, 0.45, cj % 2 ? clogM : clogM2, 0, 0.38 + cj * 0.75, -2.2);
      cab.add(cl);
      var cl2 = box(5.4, 0.75, 0.45, cj % 2 ? clogM : clogM2, 0, 0.38 + cj * 0.75, 2.2);
      cab.add(cl2);
      if (cj < 3) {
        cab.add(box(0.45, 0.75, 4.4, cj % 2 ? clogM : clogM2, -2.6, 0.38 + cj * 0.75, 0));
        /* 동벽은 문(아래 2줄만 남김) */
        if (cj < 2) cab.add(box(0.45, 0.75, 4.4, cj % 2 ? clogM : clogM2, 2.6, 0.38 + cj * 0.75, 0));
      }
    }
    var cdoor = box(1.15, 1.9, 0.12, mat('#3f2c17'), 2.62, 0.98, 0.2);
    cab.add(cdoor);
    var cwin = box(0.06, 0.8, 0.9, new THREE.MeshBasicMaterial({ color: '#ffca7a' }), -2.65, 1.6, -0.5);
    cab.add(cwin);
    var cwl = new THREE.PointLight('#ffb45e', 0.75, 8, 2); cwl.position.set(-3.3, 1.7, -0.5); cab.add(cwl);
    var croof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.0, 4), mat('#6d5a2e'));
    croof.rotation.y = Math.PI / 4; croof.position.y = 4.0; croof.scale.z = 0.72; cab.add(croof);
    /* 텃밭 + 울타리 */
    var garden = new THREE.Group();
    garden.position.set(1.2, 0, 3.2);
    var soil = box(2.6, 0.14, 1.6, mat('#4a3a26'), 0, 0.07, 0); garden.add(soil);
    for (var gi2 = 0; gi2 < 5; gi2++) {
      var crop = sharedBush('#5a7a3a');
      crop.scale.setScalar(rnd(0.4, 0.62));
      crop.position.set(-1.0 + gi2 * 0.5, 0.14, rnd(-0.4, 0.4));
      garden.add(crop);
    }
    cab.add(garden);
    var fenceM = mat('#5a4326');
    for (var fi = 0; fi < 7; fi++) {
      var fp = cyl(0.05, 0.05, 0.85, 5, fenceM, -3.4 + fi * 0.55, 0.42, 3.9);
      cab.add(fp);
    }
    cab.add(box(3.9, 0.07, 0.07, fenceM, -1.75, 0.7, 3.9));
    root.add(cab);
    WORLD.colliders.push({ x: W.cabinExterior.x, z: W.cabinExterior.z, r: 3.0 });
    registerBuildingSlot({ slotId: 'house-cabin-exterior', label: '아버지의 오두막(외관)', x: W.cabinExterior.x, z: W.cabinExterior.z, rotY: 0.62, targetHeight: 5.0, placeholder: cab });

    /* ── 나무·바위·울타리 ── */
    var trunkC = '#4a3620';
    var avoid = [[W.plaza.x, W.plaza.z, 10], [W.forge.x, W.forge.z, 7], [W.well.x, W.well.z, 6], [W.cabinExterior.x, W.cabinExterior.z, 9],
      [-8, -9, 8], [6.5, 7.5, 7], [9.5, -3.5, 7],
      [26, 2, 12], [0, -28, 12], [W.cabinExterior.doorX, W.cabinExterior.doorZ, 5], [2, 1.5, 6]];
    function clearOf(x, z) {
      for (var i = 0; i < avoid.length; i++) {
        var a = avoid[i];
        if (Math.sqrt(Math.pow(x - a[0], 2) + Math.pow(z - a[1], 2)) < a[2]) return false;
      }
      return true;
    }
    /* 동쪽/북쪽 숲 */
    for (var ti = 0; ti < 46; ti++) {
      var tx, tz;
      if (ti % 2 === 0) { tx = rnd(14, 46); tz = rnd(-18, 16); }
      else { tx = rnd(-14, 16); tz = rnd(-44, -14); }
      if (!clearOf(tx, tz)) continue;
      var isPine = Math.random() < 0.6;
      var h = rnd(0.9, 1.7);
      var tr = sharedTreeMesh(trunkC, isPine ? (Math.random() < 0.5 ? '#2e4a2e' : '#3a5638') : '#5a6e3a', h);
      tr.position.set(tx, getTerrainHeight(tx, tz), tz);
      tr.rotation.y = rnd(0, 6.28);
      scene.add(tr);
      WORLD.colliders.push({ x: tx, z: tz, r: 0.5 });
      WORLD.trees.push(tr);
    }
    /* 마을 가로수 · 울타리 */
    for (var vi = 0; vi < 10; vi++) {
      var vx = -12 + vi * 2.6, vz = (vi % 2 ? 5.5 : -6.5);
      if (!clearOf(vx, vz)) continue;
      var vt = sharedTreeMesh(trunkC, '#4e6634', rnd(0.7, 1.0));
      vt.position.set(vx, getTerrainHeight(vx, vz), vz);
      scene.add(vt);
      WORLD.colliders.push({ x: vx, z: vz, r: 0.42 });
    }
    var rockM = mat('#7d7a72');
    for (var ri2 = 0; ri2 < 26; ri2++) {
      var rx = rnd(-34, 46), rz = rnd(-44, 24);
      if (!clearOf(rx, rz)) continue;
      var rGeom = new THREE.DodecahedronGeometry(rnd(0.25, 0.75), 0);
      var rk = new THREE.Mesh(rGeom, rockM);
      rk.position.set(rx, getTerrainHeight(rx, rz) + rGeom.parameters.radius * 0.35, rz);
      rk.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
      scene.add(rk);
      if (rGeom.parameters.radius > 0.5) WORLD.colliders.push({ x: rx, z: rz, r: 0.6 });
    }
    /* 사냥터 경계 울타리 — 입구 길은 즐겁게 트여 있고, 기둥·가로대는 지형을 따라간다 */
    function fenceLine(x1, z1, x2, z2) {
      var dx = x2 - x1, dz = z2 - z1, len = Math.sqrt(dx * dx + dz * dz);
      var n = Math.max(1, Math.ceil(len / 1.6));
      var prev = null;
      for (var i = 0; i <= n; i++) {
        var t = i / n;
        var px = x1 + dx * t, pz = z1 + dz * t;
        var py = getTerrainHeight(px, pz);
        var post = cyl(0.07, 0.07, 1.0, 5, fenceM, px, py + 0.5, pz);
        scene.add(post);
        if (prev) {
          var segLen = Math.sqrt(Math.pow(px - prev.x, 2) + Math.pow(pz - prev.z, 2));
          var rail = box(segLen, 0.07, 0.07, fenceM, (prev.x + px) / 2, (prev.y + py) / 2 + 0.72, (prev.z + pz) / 2);
          rail.rotation.y = -Math.atan2(pz - prev.z, px - prev.x);
          rail.rotation.z = Math.atan2(py - prev.y, Math.sqrt(Math.pow(px - prev.x, 2) + Math.pow(pz - prev.z, 2)));
          scene.add(rail);
        }
        prev = { x: px, y: py, z: pz };
      }
    }
    fenceLine(13.5, -9.5, 13.5, -2.3); fenceLine(13.5, 3.7, 13.5, 9.5);   // 동쪽 입구(길 간격)
    fenceLine(-9.5, -13.5, -2.2, -13.5); fenceLine(4.8, -13.5, 9.5, -13.5); // 북쪽 입구(길 간격)

    /* ── 길잡이 횃불(오두막 문) — 입구 가로등 4개는 실존 prop-lamp-post GLB 슬롯으로 교체됨 ── */
    function torch(x, z) {
      var ty = getTerrainHeight(x, z);
      var post = cyl(0.06, 0.07, 2.0, 5, fenceM, x, ty + 1.0, z);
      scene.add(post);
      var head = cyl(0.09, 0.07, 0.22, 6, mat('#3a2a16'), x, ty + 2.05, z);
      scene.add(head);
      addFlame(WORLD.torches, { count: 22, radius: 0.12, height: 0.7, spread: 0.5, core: '#ffe08a', tip: '#e2502a', pos: { x: x, y: ty + 2.1, z: z }, light: 0.55, lightDist: 6, lightColor: '#ffb457' }, scene);
    }
    torch(W.cabinExterior.doorX - 1.2, W.cabinExterior.doorZ + 1.0);

    /* 하늘 — 반투명 별 + 달(기본 재질만) */
    var starGeo = new THREE.BufferGeometry();
    var sN = 260, sPos = new Float32Array(sN * 3);
    for (var si2 = 0; si2 < sN; si2++) {
      var sa = rnd(0, Math.PI * 2), sr = rnd(60, 110), sy = rnd(18, 80);
      sPos[si2 * 3] = Math.cos(sa) * sr; sPos[si2 * 3 + 1] = sy; sPos[si2 * 3 + 2] = Math.sin(sa) * sr;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    var stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#cfd8ea', size: 0.7, sizeAttenuation: true, transparent: true, opacity: 0.85 }));
    scene.add(stars);
    var moonMesh = new THREE.Mesh(new THREE.CircleGeometry(3.4, 20), new THREE.MeshBasicMaterial({ color: '#e8e4d4', transparent: true, opacity: 0.92 }));
    moonMesh.position.set(-46, 34, -72); moonMesh.lookAt(0, 0, 0);
    scene.add(moonMesh);

    /* 조명 */
    scene.add(new THREE.AmbientLight('#4a5468', 0.55));
    var dMoon = new THREE.DirectionalLight('#8fa0c4', 0.5);
    dMoon.position.set(-30, 40, -20);
    scene.add(dMoon);
    var warm = new THREE.DirectionalLight('#c4956a', 0.22);
    warm.position.set(20, 14, 24);
    scene.add(warm);

    WORLD.cam = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 220);
  }

  /* ============================================== GLB 인스턴스 정규화
   * src/v2/village_scene.js prepareGlbInstance 와 동일한 규약(중앙정렬 XZ · 바닥 Y=0 접지 · targetHeight 스케일 ·
   * tint/roughness/metalness 적용). 원본 gltf.scene 은 건드리지 않고 복제한다. */
  function prepareGlbInstance(srcScene, slot) {
    var obj = srcScene.clone(true);
    obj.traverse(function (n) {
      if (!n.isMesh) return;
      var mats = Array.isArray(n.material) ? n.material : [n.material];
      var cloned = mats.map(function (m) {
        var c = m.clone();
        if (slot.tint != null && c.color) c.color.setScalar(slot.tint);
        if (slot.roughness != null && ('roughness' in c)) c.roughness = slot.roughness;
        if (slot.metalness != null && ('metalness' in c)) c.metalness = slot.metalness;
        return c;
      });
      n.material = Array.isArray(n.material) ? cloned : cloned[0];
    });
    obj.updateMatrixWorld(true);
    var bb = new THREE.Box3().setFromObject(obj);
    var size = new THREE.Vector3(); bb.getSize(size);
    var s = (slot.targetHeight && size.y > 1e-6) ? slot.targetHeight / size.y : 1;
    if (s !== 1) obj.scale.multiplyScalar(s);
    obj.updateMatrixWorld(true);
    bb.setFromObject(obj);
    var center = new THREE.Vector3(); bb.getCenter(center);
    obj.position.x -= center.x; obj.position.z -= center.z; obj.position.y -= bb.min.y;
    obj.updateMatrixWorld(true);
    return obj;
  }

  /* ============================================== GLB 소품 폴백(로드 전·실패 시 자리 지킴) */
  var PROP_FALLBACK = {
    anvil: function () {
      var g = new THREE.Group();
      g.add(box(0.7, 0.22, 0.3, mat('#4a4a50'), 0, 0.62, 0));
      g.add(box(0.3, 0.5, 0.26, mat('#5a4326'), 0, 0.26, 0));
      return g;
    },
    weaponRack: function () {
      var g = new THREE.Group(); var wood = mat('#4a3620'), iron = mat('#8d8478');
      g.add(box(1.5, 0.08, 0.08, wood, 0, 1.1, 0));
      [-0.7, 0.7].forEach(function (x) { g.add(box(0.09, 1.2, 0.09, wood, x, 0.6, 0)); });
      for (var i = 0; i < 3; i++) g.add(box(0.05, 0.85, 0.02, iron, -0.4 + i * 0.4, 0.95, 0.03));
      return g;
    },
    woodenCart: function () {
      var g = new THREE.Group(); var wood = mat('#5c4327'), rim = mat('#3f2c17');
      g.add(box(1.25, 0.16, 0.72, wood, 0, 0.62, 0));
      g.add(box(1.25, 0.32, 0.07, wood, 0, 0.82, 0.36)); g.add(box(1.25, 0.32, 0.07, wood, 0, 0.82, -0.36));
      [-0.42, 0.42].forEach(function (x) {
        var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 10), rim);
        wheel.rotation.x = Math.PI / 2; wheel.position.set(x, 0.32, 0.44); g.add(wheel);
        var wheel2 = wheel.clone(); wheel2.position.z = -0.44; g.add(wheel2);
      });
      return g;
    },
    campfirePot: function () {
      var g = new THREE.Group(); var iron = mat('#3a3a40'), wood = mat('#3a2a16');
      var pot = cyl(0.34, 0.26, 0.42, 10, iron, 0, 0.78, 0); g.add(pot);
      for (var i = 0; i < 3; i++) {
        var a = i * Math.PI * 2 / 3;
        var leg = box(0.06, 1.35, 0.06, wood, Math.cos(a) * 0.36, 0.62, Math.sin(a) * 0.36);
        leg.rotation.z = -Math.cos(a) * 0.22; leg.rotation.x = Math.sin(a) * 0.22; g.add(leg);
      }
      g.add(cyl(0.03, 0.03, 0.9, 5, iron, 0, 1.32, 0));
      return g;
    },
    lampPost: function () {
      var g = new THREE.Group(); var wood = mat('#4a3620');
      g.add(cyl(0.07, 0.09, 2.4, 6, wood, 0, 1.2, 0));
      g.add(box(0.34, 0.42, 0.34, mat('#2e2418'), 0, 2.62, 0));
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.24), new THREE.MeshBasicMaterial({ color: '#ffca7a' })));
      g.children[2].position.set(0, 2.62, 0);
      return g;
    },
    signpost: function () {
      var g = new THREE.Group(); var wood = mat('#4a3620'), board = mat('#5a4326');
      g.add(cyl(0.07, 0.08, 2.1, 6, wood, 0, 1.05, 0));
      var b1 = box(0.95, 0.24, 0.06, board, 0.12, 1.75, 0.05); b1.rotation.z = 0.06; g.add(b1);
      var b2 = box(0.8, 0.22, 0.06, board, -0.1, 1.42, -0.05); b2.rotation.z = -0.08; g.add(b2);
      return g;
    }
  };

  function mountPropSlots(root) {
    var defs = CFG.PROP_SLOTS || [];
    for (var i = 0; i < defs.length; i++) {
      (function (def) {
        var gy = getTerrainHeight(def.x, def.z);
        var holder = new THREE.Group();
        holder.name = 'prop:' + def.slotId;
        holder.position.set(def.x, gy, def.z);
        holder.rotation.y = def.rotY || 0;
        root.add(holder);
        var slot = {
          slotId: def.slotId, type: def.type, label: def.label, glbPath: def.glbPath, holder: holder,
          x: def.x, z: def.z, groundY: gy, targetHeight: def.targetHeight, tint: def.tint, roughness: def.roughness,
          metalness: def.metalness, source: 'fallback', glbError: null, flame: null
        };
        var fb = def.fallback && PROP_FALLBACK[def.fallback] ? PROP_FALLBACK[def.fallback](def) : null;
        if (fb) holder.add(fb);
        if (def.kind === 'lamp') {
          slot.flame = addFlame(WORLD.torches, { count: 22, radius: 0.12, height: 0.7, spread: 0.5, core: '#ffe08a', tip: '#e2502a', pos: { x: def.x, y: gy + 2.62, z: def.z }, light: 0.55, lightDist: 6, lightColor: '#ffb457' }, WORLD.scene);
        }
        WORLD.propSlots.push(slot);
        if (def.colliderR) WORLD.colliders.push({ x: def.x, z: def.z, r: def.colliderR });
        loadGLB(def.glbPath, function (gltf) {
          try {
            var inst = prepareGlbInstance(gltf.scene, def);
            if (fb && fb.parent) holder.remove(fb);
            holder.add(inst);
            slot.source = 'glb';
            if (slot.flame) {
              var top = gy + def.targetHeight + 0.12;
              slot.flame.pts.position.y = top;
              if (slot.flame.lightObj) slot.flame.lightObj.position.y = top + 0.25;
            }
            if (def.hide && WORLD._primRefs && WORLD._primRefs[def.hide]) {
              WORLD._primRefs[def.hide].forEach(function (m) { m.visible = false; });
            }
          } catch (e) { slot.glbError = String(e && e.message || e); }
        }, function () { slot.source = 'fallback'; slot.glbError = 'load-failed'; });
      })(defs[i]);
    }
  }

  /* ============================================== GLB 옵션 로드(있으면 교체) */
  function tryLoadProps(scene, root) {
    /* 상자: 참나무 상자 = wooden_crate_01.glb (실존 확인) — 실내 상자는 프리미티브 유지(상호작용 일관성) */
    loadGLB('./assets/models/cc0/wooden_lantern_01.glb', function (gltf) {
      try {
        var m = prepareGlbInstance(gltf.scene, { targetHeight: 1.05, tint: 0.72, roughness: 0.85, metalness: 0 });
        m.position.x += W.plaza.x + 2.2; m.position.z += W.plaza.z + 1.8;
        m.position.y += getTerrainHeight(W.plaza.x + 2.2, W.plaza.z + 1.8);
        root.add(m);
      } catch (e) { /* 폴백 무시 */ }
    }, null);
    loadGLB('./assets/models/cc0/wine_barrel_01.glb', function (gltf) {
      try {
        var m = prepareGlbInstance(gltf.scene, { targetHeight: 1.15, tint: 0.62, roughness: 0.85, metalness: 0 });
        m.position.x += W.forge.x + 2.6; m.position.z += W.forge.z + 1.1;
        m.position.y += getTerrainHeight(W.forge.x + 2.6, W.forge.z + 1.1);
        root.add(m);
        var m2 = prepareGlbInstance(gltf.scene, { targetHeight: 0.95, tint: 0.62, roughness: 0.85, metalness: 0 });
        m2.position.x += -9.6; m2.position.z += -6.6;
        m2.position.y += getTerrainHeight(-9.6, -6.6);
        root.add(m2);
      } catch (e) { /* 폴백 무시 */ }
    }, null);
    /* 실존 1K 소품 6종 GLB — 모루 · 무기 거치대 · 짐수레 · 모닥불 가마솥 · 가로등 · 표지판 */
    mountPropSlots(root);
  }

  /* ============================================== 진입/전환 */
  WORLD.enterIndoor = function (playerGroup) {
    WORLD.mode = 'indoor';
    playerGroup.position.set(W.cabin.spawn.x, 0, W.cabin.spawn.z);
    playerGroup.rotation.y = W.cabin.spawn.yaw;
    WORLD.camera = INDOOR.cam;
    if (playerGroup.parent !== INDOOR.scene) INDOOR.scene.add(playerGroup);
  };
  WORLD.exitToOutdoor = function (playerGroup) {
    WORLD.mode = 'outdoor';
    playerGroup.position.set(W.cabinExit.x, getTerrainHeight(W.cabinExit.x, W.cabinExit.z), W.cabinExit.z);
    playerGroup.rotation.y = W.cabinExit.yaw;
    WORLD.camera = WORLD.cam;
    if (playerGroup.parent !== WORLD.scene) WORLD.scene.add(playerGroup);
  };

  /* 실내 상호작용 대상 감지: 'chest' | 'door' | null */
  WORLD.indoorTarget = function (px, pz, chestDone) {
    if (!chestDone && Math.sqrt(Math.pow(px - INDOOR.chestPos.x, 2) + Math.pow(pz - INDOOR.chestPos.z, 2)) < INDOOR.chestPos.r) return 'chest';
    if (Math.sqrt(Math.pow(px - INDOOR.doorPos.x, 2) + Math.pow(pz - INDOOR.doorPos.z, 2)) < INDOOR.doorPos.r) return 'door';
    return null;
  };

  /* 실외 충돌 — darkchoco_physics_v46 규약을 경량 재사용:
   *  · 원형 콜라이더 깊이 밀어내기 pen + 0.001(SKIN) · 최대 3회 반복
   *  · r*0.5 초과 이동(회피 구르기 등)은 서브스텝으로 나눠 얇은 장애물 관통 방지
   *  · fromX/fromZ 가 있으면 swept 서브스텝, 없으면 현재 위치 디피넨트레이션 */
  var SKIN = 0.001, SUBSTEP_FACTOR = 0.5, PLAYER_R = 0.45;
  WORLD.outdoorCollide = function (px, pz, fromX, fromZ) {
    var x = px, z = pz, hit = false;
    var sx = (fromX == null ? px : fromX), sz = (fromZ == null ? pz : fromZ);
    var dx = x - sx, dz = z - sz, moveDist = Math.sqrt(dx * dx + dz * dz);
    var steps = moveDist > PLAYER_R * SUBSTEP_FACTOR ? Math.min(8, Math.ceil(moveDist / (PLAYER_R * SUBSTEP_FACTOR))) : 1;
    for (var s = 1; s <= steps; s++) {
      var cx = sx + dx * s / steps, cz = sz + dz * s / steps;
      for (var it = 0; it < 3; it++) {
        var pushed = false;
        for (var i = 0; i < WORLD.colliders.length; i++) {
          var c = WORLD.colliders[i];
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
      x = cx; z = cz;
    }
    return hit ? { x: x, z: z, hit: true } : null;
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
    if (WORLD.mode === 'outdoor' && WORLD.grass) { /* 잔디는 정적 — 성능 */ }
  };

  /* ============================================== 부트 */
  WORLD.build = function (canvas, onProgress) {
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
      throw new Error('webgl-unavailable');
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = false;
    renderer.outputEncoding = THREE.sRGBEncoding;
    WORLD.renderer = renderer;

    buildIndoor();
    buildOutdoor();
    tryLoadProps(WORLD.scene, WORLD.scene);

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
    return WORLD;
  };

  /* 지형 높이 샘플 — 전부 getTerrainHeight 단일 기준을 쓴다 */
  WORLD.groundY = getTerrainHeight;

  /* QA 계약: 지형 높이·평지·메시 일치도 */
  WORLD.terrainInfo = function () {
    var pts = {
      plaza: getTerrainHeight(W.plaza.x, W.plaza.z - 0.5),
      cabin: getTerrainHeight(W.cabinExterior.x, W.cabinExterior.z),
      cabinExit: getTerrainHeight(W.cabinExit.x, W.cabinExit.z),
      forge: getTerrainHeight(W.forge.x, W.forge.z),
      eastField: getTerrainHeight(36, 0),
      eastBehind: getTerrainHeight(46, 0),
      northRidge: getTerrainHeight(0, -40),
      northEdge: getTerrainHeight(0, -46)
    };
    var meshErr = 0;
    if (WORLD.ground) {
      var gp = WORLD.ground.geometry.attributes.position;
      for (var i = 0; i < gp.count; i++) {
        var e = Math.abs(gp.getY(i) - getTerrainHeight(gp.getX(i), gp.getZ(i)));
        if (e > meshErr) meshErr = e;
      }
    }
    return { pts: pts, meshErrorMax: meshErr, plazaFlatRadius: TERRAIN.plazaFlatR0, cabinFlatRadius: TERRAIN.cabinFlatR0, meshSegments: 96 };
  };

  WORLD.updateIndoorCamera = updateIndoorCamera;
  WORLD.buildFigure = buildFigure;
  WORLD.buildWeapon = buildWeapon;

  window.Act1World = WORLD;
})();
