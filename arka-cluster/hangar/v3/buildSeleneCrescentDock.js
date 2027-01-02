/* 《아르카 성단》 격납고 v3 — ② 셀레네 〈백은의 새벽〉 · 초승달 크리스털 사선형 도크 (2차 다듬기)
 *   정본 시안: arka-cluster/art/hangars/unit-2-hangar-2types.webp LEFT side (2027-01-02 사용자 선택)
 *
 *   2차 다듬기 (2027-01-02):
 *    · 사선 아이스 크리스털 리브 40기(10베이 × 좌우 × 주/역)를 **좌우 외벽 크리스털 필라스터 밑동(주춧돌)에서
 *      천정 중심 능선의 아치 크라운까지** 실제로 연결·안착시켜 재설계(공중 부유 판자 0).
 *      전용 GLSL 크리스털 셰이더(깊은 네이비→아이스 길이 그라디언트 · 은빛 엣지 림 · 얇은 발광 이음선 · Fresnel, transmission 0)
 *    · 외벽 깊이 보강: 프로스트 석재 플린스 + 수정주 필라스터 22 + 은빛 몰딩/코니스 + 발광 빙하 창(첨두 프레임·창살) + 벽면 크리스털 핀
 *    · 천정: 평면 → 아이스 크리스털 볼트(스프링 네이비 → 능선 발광) + 단면 아치 11 + 능선 빔
 *    · 후면: 3중 아치 리세스(외곽 석조 둘레 → 은 트림 → 안쪽 발광 포탈) · 좌우 빙하 창 · 크리스털 필라스터 · 초승달 메달리온
 *    · 초승달 문: 은 압출 아치 + 외곽 은빛 림 튜브 + 아이스 결정 상감(양면) + 내곽 발광 이음선 + 결정 스파이크 16
 *    · 프로스트 대리석 거울 바닥(Fresnel + 저비용 반사 RT 384×216 · 3프레임 주기) 유지
 *
 *   예산: 실광원 3(방향광 키 + 앰비언트 + 포인트) · transmission 0 · 외부 텍스처 0
 *   반환: { group, lights[3], update(t,dt), floorMat, reflection, views, env, ... }
 */
(function () {
  'use strict';
  var A = window.ArkaHangarV3;

  A.buildSeleneCrescentDock = function (THREE, opts) {
    opts = opts || {};
    var L = A.lin.bind(null, THREE);
    var DEG = Math.PI / 180;
    var group = new THREE.Group(); group.name = 'selene_crescent_dock_v3';
    var beamMats = [], mist = [], flameSprites = [], bannerData = [], glowPulse = [];

    /* ── 치수 ─────────────────────────────────────────────────────────────── */
    var FY = -0.35;                      // 거울 바닥면 (대좌 상판 y=0 · 2호기 발 y=0)
    var HALL_X = 31, BACK_Z = -36.5, FRONT_Z = 46, CEIL_Y = 50.5;
    var SPRING_Y = 40.5;                 // 볼트 스프링 라인(벽 상단)
    var PIL_STEP = 8.25, BAYS = 10;      // 필라스터(z = BACK_Z + k*8.25, k=0..10) · 베이 10
    var CRES = { cy: 13.2, cz: -3.4, R0: 13.4, R1: 11.5, ox: 5.4, oy: 0.8, rot: -0.26, depth: 1.7 };
    var DAIS_R = 10.2;
    function pilZ(k) { return BACK_Z + k * PIL_STEP; }
    function bayZ(k) { return BACK_Z + (k + 0.5) * PIL_STEP; }

    /* ── 절차 텍스처 · 매트리얼 ────────────────────────────────────────────── */
    var T = {
      frost: A.texFrostStone(THREE, 5202),
      navy: A.texNavyCrystal(THREE, 8811),
      iceCrystal: A.texIceCrystal(THREE, 4137),
      vault: A.texIceVault(THREE, 6157),
      iceWindow: A.texIceWindow(THREE),
      banner: A.texBannerSelene(THREE),
      portal: A.texIcePortal(THREE),
      glow: A.glowTexture(THREE),
      dust: A.radialDustTexture(THREE, false),
      mist: A.softMistTexture(THREE)
    };
    T.frostDais = A.cloneTex(THREE, T.frost, 3, 3);
    T.frostTrim = A.cloneTex(THREE, T.frost, 2, 2);
    T.frostPlinth = A.cloneTex(THREE, T.frost, 14, 2);
    T.frostWallTrim = A.cloneTex(THREE, T.frost, 8, 1);
    T.navyBack = A.cloneTex(THREE, T.navy, 5, 3);
    T.navySide = A.cloneTex(THREE, T.navy, 6, 2);
    T.iceShaft = A.cloneTex(THREE, T.iceCrystal, 1, 2);
    T.iceShard = A.cloneTex(THREE, T.iceCrystal, 2, 2);
    T.vault.wrapS = THREE.ClampToEdgeWrapping; T.vault.wrapT = THREE.RepeatWrapping; T.vault.needsUpdate = true;   /* uv.v 0..5 직접 반복 */

    var M = {
      frostDais: new THREE.MeshStandardMaterial({ name: 'selene_frost_dais', map: T.frostDais, color: L(0x93adc7), roughness: 0.28, metalness: 0.18, envMapIntensity: 0.72 }),
      frostTrim: new THREE.MeshStandardMaterial({ name: 'selene_frost_trim', map: T.frostTrim, color: L(0xbed2e4), roughness: 0.42, metalness: 0.20, envMapIntensity: 0.8 }),
      plinth: new THREE.MeshStandardMaterial({ name: 'selene_frost_plinth', map: T.frostPlinth, color: L(0x5d7a9c), roughness: 0.48, metalness: 0.28, envMapIntensity: 0.55 }),
      wallTrim: new THREE.MeshStandardMaterial({ name: 'selene_silver_stone_trim', map: T.frostWallTrim, color: L(0x8fa6c2), roughness: 0.36, metalness: 0.46, envMapIntensity: 0.72 }),
      silver: new THREE.MeshStandardMaterial({ name: 'selene_sculpted_silver', color: L(0xb2c6dd), roughness: 0.14, metalness: 0.95, envMapIntensity: 1.18 }),
      silverTrim: new THREE.MeshStandardMaterial({ name: 'selene_silver_trim', color: L(0x9db5d0), roughness: 0.20, metalness: 0.95, envMapIntensity: 1.12 }),
      ice: new THREE.MeshStandardMaterial({ name: 'selene_ice_crystal', map: T.iceShard, color: L(0xbcdcf8), roughness: 0.16, metalness: 0.40, envMapIntensity: 1.05, flatShading: true, emissive: L(0x2f7fd8), emissiveMap: T.iceShard, emissiveIntensity: 0.42 }),
      icePale: new THREE.MeshStandardMaterial({ name: 'selene_ice_pale', map: T.iceShard, color: L(0xe2f1ff), roughness: 0.10, metalness: 0.50, envMapIntensity: 1.3, flatShading: true, emissive: L(0x5aa8f0), emissiveMap: T.iceShard, emissiveIntensity: 0.34 }),
      iceShaft: new THREE.MeshStandardMaterial({ name: 'selene_ice_pilaster', map: T.iceShaft, color: L(0xa9c9e8), roughness: 0.20, metalness: 0.46, envMapIntensity: 0.95, emissive: L(0x2264c0), emissiveMap: T.iceShaft, emissiveIntensity: 0.24 }),
      crescentGlow: new THREE.MeshBasicMaterial({ name: 'selene_crescent_seam', color: 0xbfe6ff, toneMapped: false, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }),
      inlayGlow: new THREE.MeshBasicMaterial({ name: 'selene_inlay_glow', color: 0x8fd4ff, toneMapped: false, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false }),
      ridgeGlow: new THREE.MeshBasicMaterial({ name: 'selene_ridge_glow', color: 0x8fd0ff, toneMapped: false, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false }),
      navyBack: new THREE.MeshStandardMaterial({ name: 'selene_navy_wall_back', map: T.navyBack, color: L(0xb8cbea), roughness: 0.50, metalness: 0.36, envMapIntensity: 0.5 }),
      navySide: new THREE.MeshStandardMaterial({ name: 'selene_navy_wall_side', map: T.navySide, color: L(0xb8cbea), roughness: 0.50, metalness: 0.36, envMapIntensity: 0.46 }),
      vault: new THREE.MeshStandardMaterial({ name: 'selene_ice_vault', map: T.vault, color: L(0xe4f1ff), roughness: 0.32, metalness: 0.26, envMapIntensity: 0.46, emissive: L(0x8ec8ff), emissiveMap: T.vault, emissiveIntensity: 0.36, side: THREE.DoubleSide }),
      window: new THREE.MeshBasicMaterial({ name: 'selene_ice_window', map: T.iceWindow, color: 0xffffff, toneMapped: false, fog: false, side: THREE.DoubleSide }),
      portal: new THREE.MeshBasicMaterial({ name: 'selene_portal_glow', map: T.portal, color: 0xffffff, toneMapped: false, fog: false, side: THREE.DoubleSide }),
      banner: new THREE.MeshStandardMaterial({ name: 'selene_banner_midnight', map: T.banner, color: L(0xffffff), roughness: 0.85, metalness: 0.10, envMapIntensity: 0.32, side: THREE.DoubleSide }),
      pool: (function () {
        var t = A.canvasTex(THREE, 128, 128, function (g) {
          var rg = g.createRadialGradient(64, 64, 2, 64, 64, 64);
          rg.addColorStop(0, 'rgba(206,232,255,0.95)'); rg.addColorStop(0.42, 'rgba(140,190,246,0.34)'); rg.addColorStop(1, 'rgba(90,150,230,0)');
          g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
        }, { name: 'moonPool' });
        return new THREE.MeshBasicMaterial({ name: 'selene_light_pool', map: t, transparent: true, opacity: 0.20, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      })(),
      contact: (function () {
        var t = A.canvasTex(THREE, 128, 128, function (g) {
          var rg = g.createRadialGradient(64, 64, 4, 64, 64, 64);
          rg.addColorStop(0, 'rgba(0,0,0,0.80)'); rg.addColorStop(0.55, 'rgba(0,0,0,0.44)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
        }, { name: 'contactShadow' });
        return new THREE.MeshBasicMaterial({ name: 'selene_contact_shadow', map: t, transparent: true, opacity: 0.58, depthWrite: false, color: 0x000000 });
      })()
    };

    /* ── 전용 크리스털 GLSL 셰이더 (transmission 0 · Fresnel/Additive 투명감) ───── */
    var crystalMat = new THREE.ShaderMaterial({
      name: 'selene_crystal_rib_shader',
      fog: true,
      side: THREE.DoubleSide,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uDeep: { value: new THREE.Color(0.006, 0.024, 0.085) },
          uIce: { value: new THREE.Color(0.16, 0.40, 0.80) },
          uRim: { value: new THREE.Color(0.58, 0.78, 1.0) },
          uGlow: { value: new THREE.Color(0.30, 0.66, 1.0) },
          uLight: { value: new THREE.Vector3(0.34, 0.72, 0.60).normalize() }
        }
      ]),
      vertexShader: [
        '#include <common>',
        '#include <fog_pars_vertex>',
        'attribute float aU; attribute float aEdge; attribute float aSeam; attribute float aFace;',
        'varying vec3 vN; varying vec3 vW; varying float vU; varying float vEdge; varying float vSeam; varying float vFace;',
        'void main(){',
        '  vU = aU; vEdge = aEdge; vSeam = aSeam; vFace = aFace;',
        '  vN = normalize(mat3(modelMatrix) * normal);',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vW = wp.xyz;',
        '  vec4 mvPosition = viewMatrix * wp;',
        '  gl_Position = projectionMatrix * mvPosition;',
        '  #include <fog_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        '#include <common>',
        '#include <fog_pars_fragment>',
        'uniform float uTime; uniform vec3 uDeep, uIce, uRim, uGlow, uLight;',
        'varying vec3 vN; varying vec3 vW; varying float vU; varying float vEdge; varying float vSeam; varying float vFace;',
        'void main(){',
        '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
        '  if (dot(N, V) < 0.0) N = -N;',
        '  vec3 Ld = normalize(uLight);',
        '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
        '  float fres = pow(1.0 - ndv, 2.2);',
        '  float diff = clamp(dot(N, Ld) * 0.5 + 0.5, 0.0, 1.0);',
        '  float grad = smoothstep(0.02, 0.96, vU);',
        '  /* 면(面)별 고정 명도(vFace) — 절단된 수정의 각진 단면 */',
        '  float lit = 0.66 + 0.62 * diff;',
        '  vec3 base = mix(uDeep, uIce, clamp(grad * 0.64 + diff * 0.30, 0.0, 1.0));',
        '  float band = 0.5 + 0.5 * sin(vU * 60.0 + vFace * 3.4);',
        '  base *= (0.86 + 0.20 * band) * lit;',
        '  vec3 col = base * vFace;',
        '  /* 결정 내부 사선 균열 — 얇은 은빛 이음선 */',
        '  float vein = pow(max(0.0, sin(vU * 34.0 + vFace * 4.0)), 26.0);',
        '  col += uRim * vein * 0.20;',
        '  float rim = smoothstep(0.88, 1.0, vEdge);',
        '  col = mix(col, uRim * (0.48 + 0.38 * diff), rim * 0.72);',
        '  col += uRim * fres * 0.12;',
        '  vec3 H = normalize(Ld + V);',
        '  col += uRim * pow(max(dot(N, H), 0.0), 64.0) * 0.26;',
        '  float pulse = 0.55 + 0.45 * sin(uTime * 1.35 - vU * 11.0);',
        '  col += uGlow * pow(vSeam, 18.0) * (0.30 + 0.32 * pulse);',
        '  col += uGlow * smoothstep(0.975, 1.0, vU) * 0.12;',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '  #include <fog_fragment>',
        '}'
      ].join('\n')
    });

    function inst(parent, geo, mat, mats, name) { return A.makeInstanced(THREE, parent, geo, mat, mats, name); }
    function matFlat(x, y, z, s, ry) {
      var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, ry || 0, 0));
      return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
    }
    function matQ(x, y, z, qx, qy, qz, qw, sx, sy, sz) {
      var q = new THREE.Quaternion(qx, qy, qz, qw);
      return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    }
    function matRY(x, y, z, ry, sx, sy, sz) {
      var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0));
      return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    }

    /* ══════════════════════════════════════════════════════════════════════
     * 1. 반사 거울 바닥 (Fresnel + 평면 반사 RT · 프로스트 슬레이트)
     * ══════════════════════════════════════════════════════════════════════ */
    var FLOOR_VS = [
      'uniform mat4 uTexMatrix;',
      'varying vec4 vRefl; varying vec3 vW;',
      'void main(){',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vW = wp.xyz;',
      '  vRefl = uTexMatrix * wp;',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}'
    ].join('\n');
    var FLOOR_FS = [
      'uniform sampler2D uRefl; uniform mat4 uTexMatrix;',
      'uniform float uTime, uFresnel;',
      'uniform vec3 uDeep, uFrost, uTint, uSky, uInlay;',
      'varying vec4 vRefl; varying vec3 vW;',
      'float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
      '  return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y); }',
      'float fbm(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.03 + 1.7)*0.30 + vnoise(p*4.10 + 3.3)*0.15; }',
      'void main(){',
      '  vec2 p = vW.xz; float t = uTime;',
      '  float f1 = fbm(p * 0.22), f2 = vnoise(p * 1.35);',
      '  vec3 base = mix(uDeep, uFrost, smoothstep(0.34, 0.82, f1) * 0.42 + f2 * 0.09);',
      '  float crack = smoothstep(0.030, 0.0, abs(f1 - 0.5));',
      '  base += uFrost * crack * 0.16;',
      '  vec2 rip = vec2(sin(p.y*0.50 + t*0.35) + sin(p.x*0.33 - t*0.22), cos(p.x*0.42 + t*0.28) + sin(p.y*0.27 - t*0.19)) * 0.5;',
      '  vec2 uv = vRefl.xy / max(vRefl.w, 1e-4) + rip * vec2(0.0035, 0.0085);',
      '  uv = clamp(uv, vec2(0.002), vec2(0.998));',
      '  vec3 refl = texture2D(uRefl, uv).rgb;',
      '  vec3 V = normalize(cameraPosition - vW);',
      '  vec3 N = normalize(vec3(rip.x*0.024, 1.0, rip.y*0.024));',
      '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
      '  float fres = mix(0.13, 0.92, pow(1.0 - ndv, 2.7)) * uFresnel;',
      '  float r = length(p);',
      '  float ang = atan(p.x, p.y);',
      '  float ring1 = smoothstep(0.10, 0.0, abs(r - 13.75));',
      '  float ring2 = smoothstep(0.055, 0.0, abs(r - 22.9)) * 0.55;',
      '  float ticks = step(0.86, fract(ang / 6.2831853 * 72.0)) * smoothstep(14.05, 14.15, r) * smoothstep(15.55, 15.45, r);',
      '  float spokes = smoothstep(0.972, 1.0, cos(ang * 24.0)) * smoothstep(6.9, 7.2, r) * smoothstep(13.55, 13.2, r) * 0.55;',
      '  float inlay = clamp(ring1 + ring2 + ticks * 0.85 + spokes, 0.0, 1.0);',
      '  vec3 col = mix(base, refl * uTint + uSky * 0.045, clamp(fres, 0.0, 1.0));',
      '  col += uInlay * inlay * (0.26 + 0.20 * fres);',
      '  float gl = pow(max(0.0, sin(p.y*1.9 + t*0.8) * sin(p.x*1.7 - t*0.65)), 28.0);',
      '  col += uSky * gl * 0.20;',
      '  gl_FragColor = vec4(col, 1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'
    ].join('\n');
    var reflRT = null;
    var floorMat = new THREE.ShaderMaterial({
      name: 'selene_frost_mirror_floor',
      uniforms: {
        uRefl: { value: null }, uTexMatrix: { value: new THREE.Matrix4() },
        uTime: { value: 0 }, uFresnel: { value: 1.0 },
        uDeep: { value: new THREE.Color(0.012, 0.028, 0.062) },
        uFrost: { value: new THREE.Color(0.21, 0.33, 0.51) },
        uTint: { value: new THREE.Color(0.60, 0.76, 1.0) },
        uSky: { value: new THREE.Color(0.46, 0.68, 0.98) },
        uInlay: { value: new THREE.Color(0.55, 0.85, 1.0) },
        /* 몰입 키트(diurnal_weather · immersion-controller) 호환용 — 라이브 hangar.js 가 b.waterMat.uniforms.uRippleIntensity 를 읽는다. */
        uRippleIntensity: { value: 0 }, uRippleTime: { value: 0 }, uRippleColor: { value: new THREE.Color(0.80, 0.88, 1.0) }
      },
      vertexShader: FLOOR_VS, fragmentShader: FLOOR_FS
    });
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(64, 82), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, FY, 4); floor.name = 'frost_mirror_floor'; group.add(floor);

    var reflection = {
      rt: null, cam: null, frame: 0, floorY: FY, camHideList: [floor],
      ensure: function (renderer) {
        if (reflRT) return;
        reflRT = new THREE.WebGLRenderTarget(384, 216, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false });
        reflection.rt = reflRT;
        floorMat.uniforms.uRefl.value = reflRT.texture;
        reflection.cam = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 600);
      },
      update: function (renderer, scene, camera, look, force) {
        reflection.frame++;
        if (!force && (reflection.frame % 3) !== 1) return false;
        reflection.ensure(renderer);
        var rc = reflection.cam, wy = FY;
        rc.fov = camera.fov; rc.aspect = camera.aspect; rc.near = 0.1; rc.far = 600;
        rc.position.set(camera.position.x, 2 * wy - camera.position.y, camera.position.z);
        rc.up.set(0, 1, 0);
        rc.lookAt(look.x, 2 * wy - look.y, look.z);
        rc.updateProjectionMatrix(); rc.updateMatrixWorld(true);
        var m = floorMat.uniforms.uTexMatrix.value;
        m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
        m.multiply(rc.projectionMatrix); m.multiply(rc.matrixWorldInverse);
        var prevVis = [];
        reflection.camHideList.forEach(function (o) { if (o) { prevVis.push(o.visible); o.visible = false; } });
        var prevRT = renderer.getRenderTarget();
        renderer.setRenderTarget(reflRT);
        renderer.render(scene, rc);
        renderer.setRenderTarget(prevRT);
        reflection.camHideList.forEach(function (o, i) { if (o) o.visible = prevVis[i]; });
        return true;
      },
      dispose: function () { if (reflRT) { reflRT.dispose(); reflRT = null; } }
    };

    /* ══════════════════════════════════════════════════════════════════════
     * 2. 중앙 프로스트 대좌 (3단) + 은 립 + 초승달 상감 + 접지 그림자
     * ══════════════════════════════════════════════════════════════════════ */
    (function dais() {
      var steps = [
        { r: 12.9, top: FY + 0.11, h: 0.24 },
        { r: 11.45, top: FY + 0.22, h: 0.22 },
        { r: DAIS_R, top: 0.0, h: 0.24 }
      ];
      steps.forEach(function (s, i) {
        var m = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r + 0.10, s.h, 80), M.frostDais);
        m.position.y = s.top - s.h / 2; m.name = 'selene_dais_' + i; group.add(m);
      });
      var lipGeo = new THREE.TorusGeometry(1, 0.0058, 8, 112);
      inst(group, lipGeo, M.silver, [matFlat(0, -0.002, 0, DAIS_R), matFlat(0, FY + 0.225, 0, 11.45), matFlat(0, FY + 0.115, 0, 12.9)], 'selene_dais_silver_lip');
      inst(group, new THREE.RingGeometry(0.984, 1.0, 96), M.silver, [matFlat(0, 0.012, 0, 9.9), matFlat(0, 0.012, 0, 5.6)], 'selene_dais_inlay_rings');
      var glow = [matFlat(0, 0.016, 0, 5.0), matFlat(0, 0.016, 0, 3.4)];
      inst(group, new THREE.RingGeometry(0.992, 1.0, 96), M.inlayGlow, glow, 'selene_dais_glow_rings');
      var cs = A.crescentShape(THREE, 8.4, 10.5, 2.6, 0.4, 64);
      var cg = new THREE.ShapeGeometry(cs, 56);
      cg.rotateZ(0.35);
      var cm = new THREE.Mesh(cg, M.inlayGlow);
      cm.rotation.x = -Math.PI / 2; cm.position.set(0, 0.02, 0); cm.name = 'selene_dais_crescent_inlay'; group.add(cm);
      var cs2 = new THREE.Mesh(new THREE.CircleGeometry(7.2, 48), M.contact);
      cs2.rotation.x = -Math.PI / 2; cs2.position.y = 0.032; cs2.renderOrder = 1; cs2.name = 'contact_shadow'; group.add(cs2);
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 3. 거대 3D 초승달 문 아치 — 은 압출 아치 + 외곽 림 튜브 + 아이스 상감 + 내곽 발광 이음선 + 결정 스파이크
     * ══════════════════════════════════════════════════════════════════════ */
    var crescentGroup = new THREE.Group(); crescentGroup.name = 'crescent_gate'; group.add(crescentGroup);
    (function crescentGate() {
      var shape = A.crescentShape(THREE, CRES.R0, CRES.R1, CRES.ox, CRES.oy, 112);
      var geo = new THREE.ExtrudeGeometry(shape, { depth: CRES.depth, bevelEnabled: true, bevelThickness: 0.34, bevelSize: 0.26, bevelSegments: 4, curveSegments: 10, steps: 1 });
      geo.translate(0, 0, -CRES.depth / 2);
      var mesh = new THREE.Mesh(geo, M.silver);
      mesh.name = 'crescent_arch'; crescentGroup.add(mesh);

      /* 내곽 발광 이음선 (초승달 안쪽 날) — 양면 */
      var ia = shape.userData.innerArc;
      var pts = [];
      for (var k = 0; k <= 72; k++) {
        var a = ia.from + ia.span * (k / 72);
        pts.push(new THREE.Vector3(ia.ox + Math.cos(a) * (ia.r + 0.02), ia.oy + Math.sin(a) * (ia.r + 0.02), CRES.depth / 2 + 0.36));
      }
      var curve = new THREE.CatmullRomCurve3(pts);
      var seam = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.15, 6, false), M.crescentGlow);
      seam.name = 'crescent_seam_glow'; crescentGroup.add(seam);
      var seam2 = seam.clone(); seam2.position.z = -(CRES.depth + 0.72); crescentGroup.add(seam2);

      /* 외곽 은빛 림 튜브 (양면) — 초승달 실루엣을 은빛으로 또렷하게 */
      var outStart = shape.userData.aPa, outEnd = shape.userData.aPb + Math.PI * 2;
      var rimPts = [];
      for (var r = 0; r <= 96; r++) {
        var ar = outStart + (outEnd - outStart) * (r / 96);
        rimPts.push(new THREE.Vector3(Math.cos(ar) * (CRES.R0 + 0.16), Math.sin(ar) * (CRES.R0 + 0.16), CRES.depth / 2 + 0.30));
      }
      var rimCurve = new THREE.CatmullRomCurve3(rimPts);
      var rimGeo = new THREE.TubeGeometry(rimCurve, 150, 0.17, 6, false);
      var rim1 = new THREE.Mesh(rimGeo, M.silverTrim); rim1.name = 'crescent_outer_rim'; crescentGroup.add(rim1);
      var rim2 = rim1.clone(); rim2.position.z = -(CRES.depth + 0.60); crescentGroup.add(rim2);

      /* 아이스 결정 상감 (초승달 몸체 외곽 호를 따라 양면에 박힌 다이아몬드 결정 18×2) */
      var studM = [];
      for (var st = 0; st < 18; st++) {
        var tt = (st + 0.5) / 18;
        var as = outStart + (outEnd - outStart) * tt;
        var rs = CRES.R0 - 0.92;
        var sx = Math.cos(as) * rs, sy = Math.sin(as) * rs;
        var qs = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, as - Math.PI / 2));
        var sScale = (st % 2 === 0) ? 1.0 : 0.68;
        studM.push(new THREE.Matrix4().compose(new THREE.Vector3(sx, sy, CRES.depth / 2 + 0.20), qs, new THREE.Vector3(0.46 * sScale, 0.72 * sScale, 0.20)));
        studM.push(new THREE.Matrix4().compose(new THREE.Vector3(sx, sy, -(CRES.depth / 2 + 0.20)), qs, new THREE.Vector3(0.46 * sScale, 0.72 * sScale, 0.20)));
      }
      inst(crescentGroup, new THREE.OctahedronGeometry(1, 0), M.icePale, studM, 'crescent_ice_inlay');

      /* 외곽 결정 스파이크 16 (초승달 두꺼운 바깥 호를 따라) */
      var spikeM = [];
      for (var s = 0; s < 16; s++) {
        var t = (s + 0.5) / 16;
        var ang = outStart + (outEnd - outStart) * t;
        var rOut = CRES.R0 + 0.12;
        var x = Math.cos(ang) * rOut, y = Math.sin(ang) * rOut;
        var len = (s % 2 === 0) ? 2.3 : 1.35;
        var radial = new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0);
        var q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), radial);
        var m = new THREE.Matrix4().compose(new THREE.Vector3(x + radial.x * len * 0.5, y + radial.y * len * 0.5, 0), q, new THREE.Vector3(0.42, len, 0.42));
        spikeM.push(m);
      }
      inst(crescentGroup, new THREE.ConeGeometry(0.5, 1.0, 6), M.icePale, spikeM, 'crescent_spikes');

      crescentGroup.position.set(0, CRES.cy, CRES.cz);
      crescentGroup.rotation.z = CRES.rot;
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 4. 홀 껍데기 — 벽 · 크리스털 볼트 천정 · 능선 빔
     * ══════════════════════════════════════════════════════════════════════ */
    function vaultProfile(u) { return SPRING_Y + (CEIL_Y - SPRING_Y) * Math.pow(u, 1.42); }   /* u 0(벽) → 1(능선) */

    (function hallShell() {
      var back = new THREE.Mesh(new THREE.PlaneGeometry(70, 58), M.navyBack);
      back.position.set(0, 22.5, BACK_Z); back.name = 'wall_back'; group.add(back);
      var left = new THREE.Mesh(new THREE.PlaneGeometry(90, 58), M.navySide);
      left.rotation.y = Math.PI / 2; left.position.set(-HALL_X, 22.5, 4); left.name = 'wall_left'; group.add(left);
      var right = new THREE.Mesh(new THREE.PlaneGeometry(90, 58), M.navySide);
      right.rotation.y = -Math.PI / 2; right.position.set(HALL_X, 22.5, 4); right.name = 'wall_right'; group.add(right);

      /* 아이스 크리스털 볼트 천정 — 좌우 각 8분할 · z 로 5회 반복 */
      var STEPS = 8, ZS = 4;
      var pos = [], uv = [], idx = [];
      for (var sideI = 0; sideI < 2; sideI++) {
        var sgn = sideI === 0 ? -1 : 1;
        var base = pos.length / 3;
        for (var zi = 0; zi <= ZS; zi++) {
          var z = BACK_Z - 2 + (FRONT_Z + 2 - (BACK_Z - 2)) * (zi / ZS);
          for (var ui = 0; ui <= STEPS; ui++) {
            var u = ui / STEPS;
            pos.push(sgn * HALL_X * (1 - u), vaultProfile(u), z);
            uv.push(u, (z - BACK_Z) / 16.5);
          }
        }
        for (var zj = 0; zj < ZS; zj++) {
          for (var uj = 0; uj < STEPS; uj++) {
            var a = base + zj * (STEPS + 1) + uj;
            var b = a + 1;
            var c = a + (STEPS + 1);
            var d = c + 1;
            if (sgn < 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
          }
        }
      }
      var vg = new THREE.BufferGeometry();
      vg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      vg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      vg.setIndex(idx);
      vg.computeVertexNormals();
      var vault = new THREE.Mesh(vg, M.vault);
      vault.name = 'ice_crystal_vault'; group.add(vault);

      /* 능선 빔 (천정 중심 아치) — 육각 크리스털 프리즘 */
      var ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, FRONT_Z - BACK_Z + 3, 6, 1), M.iceShaft);
      ridge.rotation.x = Math.PI / 2; ridge.position.set(0, CEIL_Y - 0.52, (FRONT_Z + BACK_Z) / 2); ridge.name = 'ridge_beam'; group.add(ridge);
      var ridgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, FRONT_Z - BACK_Z - 1), M.ridgeGlow);
      ridgeGlow.position.set(0, CEIL_Y - 1.12, (FRONT_Z + BACK_Z) / 2); ridgeGlow.name = 'ridge_glow_line'; group.add(ridgeGlow);
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 5. 외벽 깊이 — 플린스 · 크리스털 필라스터 22 · 은빛 몰딩 · 발광 빙하 창 · 벽면 크리스털 핀
     * ══════════════════════════════════════════════════════════════════════ */
    (function walls() {
      var zMid = (BACK_Z + FRONT_Z) / 2, zLen = FRONT_Z - BACK_Z;       /* 4.75 · 82.5 */
      var plinthM = [], capM = [], shaftM = [], baseM = [], capiM = [], collarM = [];
      var shaftH = SPRING_Y - 4.0;                                       /* 3.65 → 40.5 */
      for (var sgi = 0; sgi < 2; sgi++) {
        var sg = sgi === 0 ? -1 : 1;
        /* 플린스(벽 하부 석재 띠) — 높이 4.0 · 안쪽 면 x=±29.9 */
        plinthM.push(matQ(sg * (HALL_X - 0.55), FY + 2.0, zMid, 0, 0, 0, 1, 1.1, 4.0, zLen));
        /* 은빛 플린스 캡 몰딩 */
        capM.push(matQ(sg * (HALL_X - 0.60), FY + 4.10, zMid, 0, 0, 0, 1, 1.25, 0.26, zLen + 0.3));
        /* 대벽 스트링 코스(y 21.6) + 상부 코니스(y SPRING_Y-0.55) */
        capM.push(matQ(sg * (HALL_X - 0.60), 21.75, zMid, 0, 0, 0, 1, 1.30, 0.50, zLen));
        capM.push(matQ(sg * (HALL_X - 0.85), SPRING_Y - 0.55, zMid, 0, 0, 0, 1, 1.70, 0.90, zLen + 0.4));
        for (var k = 0; k <= BAYS; k++) {
          var z = pilZ(k);
          /* 크리스털 필라스터 기둥 (육각 수정주) 안쪽 면 ≈ x 29.3 */
          shaftM.push(matQ(sg * (HALL_X - 0.92), 3.65 + shaftH / 2, z, 0, 0, 0, 1, 1, 1, 1));
          /* 주춧돌(베이스 블록) — 리브가 여기서 발사 */
          baseM.push(matQ(sg * (HALL_X - 0.98), 4.42, z, 0, 0, 0, 1, 1, 1, 1));
          /* 주두(캐피털) */
          capiM.push(matQ(sg * (HALL_X - 0.92), SPRING_Y - 0.40, z, 0, 0, 0, 1, 1, 1, 1));
          /* 은빛 칼라 링 2개 (주춧돌 위 · 주두 아래) */
          collarM.push(matQ(sg * (HALL_X - 0.92), 5.55, z, 0, 0, 0, 1, 1, 1, 1));
          collarM.push(matQ(sg * (HALL_X - 0.92), 39.05, z, 0, 0, 0, 1, 1, 1, 1));
        }
      }
      inst(group, new THREE.BoxGeometry(1, 1, 1), M.plinth, plinthM, 'wall_plinth');
      /* 캡/몰딩은 하나의 인스턴스 메시로 */
      inst(group, new THREE.BoxGeometry(1, 1, 1), M.wallTrim, capM, 'wall_silver_moldings');
      inst(group, new THREE.CylinderGeometry(0.72, 0.98, shaftH, 6, 1), M.iceShaft, shaftM, 'crystal_pilasters');
      inst(group, new THREE.BoxGeometry(2.35, 1.25, 2.35), M.plinth, baseM, 'pilaster_base_blocks');
      inst(group, new THREE.BoxGeometry(2.15, 1.45, 2.15), M.wallTrim, capiM, 'pilaster_capitals');
      var colGeo = new THREE.TorusGeometry(0.98, 0.085, 6, 24); colGeo.rotateX(Math.PI / 2);
      inst(group, colGeo, M.silverTrim, collarM, 'pilaster_silver_collars');

      /* ── 발광 빙하 창 (외벽 좌우 베이 + 후면 좌우) ── */
      var winM = [], frameM = [], mullM = [], sillM = [];
      var WIN_SPRING = 9.0, WIN_HALF = 2.35, WIN_APEX = 12.2;
      var skipBays = [1, 3, 5];   /* 기치가 걸리는 베이는 창을 비워 깊이를 살린다 */
      var winShape = A.filledArchShape(THREE, WIN_HALF, WIN_APEX);
      var winGeo = new THREE.ShapeGeometry(winShape, 16); A.normalizeShapeUV(winGeo);
      var frShape = A.pointedArchShape(THREE, WIN_HALF + 0.34, WIN_APEX * 1.035 + 0.3, 0.5);
      var frGeo = new THREE.ExtrudeGeometry(frShape, { depth: 0.62, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 2, curveSegments: 16, steps: 1 });
      frGeo.translate(0, 0, -0.31);
      for (var b = 0; b < BAYS; b++) {
        if (skipBays.indexOf(b) >= 0) continue;
        var zc = bayZ(b);
        for (var s2 = 0; s2 < 2; s2++) {
          var sg2 = s2 === 0 ? -1 : 1, ry = sg2 < 0 ? Math.PI / 2 : -Math.PI / 2;
          winM.push(matRY(sg2 * (HALL_X - 0.10), WIN_SPRING, zc, ry));
          frameM.push(matRY(sg2 * (HALL_X - 0.55), WIN_SPRING - 0.08, zc, ry));
          /* 창살 3 + 가로대 */
          for (var mI = -1; mI <= 1; mI++) mullM.push(matQ(sg2 * (HALL_X - 0.34), WIN_SPRING + 6.6, zc + mI * 1.15, 0, 0, 0, 1, 0.14, 11.6, 0.14));
          mullM.push(matQ(sg2 * (HALL_X - 0.34), WIN_SPRING + 11.0, zc, 0, 0, 0, 1, 0.14, 0.14, 4.9));
          sillM.push(matQ(sg2 * (HALL_X - 0.55), WIN_SPRING - 0.32, zc, 0, 0, 0, 1, 0.78, 0.36, 5.9));
        }
      }
      /* 후면 좌우 빙하 창 2 */
      var BZ_SPRING = 8.5;
      [-21.8, 21.8].forEach(function (bx) {
        winM.push(matRY(bx, BZ_SPRING, BACK_Z + 0.55, 0));
        frameM.push(matRY(bx, BZ_SPRING - 0.08, BACK_Z + 0.88, 0));
        for (var mI2 = -1; mI2 <= 1; mI2++) mullM.push(matQ(bx + mI2 * 1.05, BZ_SPRING + 5.6, BACK_Z + 0.62, 0, 0, 0, 1, 0.14, 10.0, 0.14));
        mullM.push(matQ(bx, BZ_SPRING + 9.6, BACK_Z + 0.62, 0, 0, 0, 1, 4.5, 0.14, 0.14));
        sillM.push(matQ(bx, BZ_SPRING - 0.34, BACK_Z + 0.72, 0, 0, 0, 1, 5.6, 0.36, 0.78));
      });
      inst(group, winGeo, M.window, winM, 'ice_windows');
      inst(group, frGeo, M.wallTrim, frameM, 'ice_window_frames');
      inst(group, new THREE.BoxGeometry(1, 1, 1), M.silverTrim, mullM, 'ice_window_mullions');
      inst(group, new THREE.BoxGeometry(1, 1, 1), M.wallTrim, sillM, 'ice_window_sills');

      /* ── 벽면 크리스털 핀 (창 위 어깨선 — 사선으로 뻗은 빙결 결정 40기) ── */
      var finM = [];
      for (var fb = 0; fb < BAYS; fb++) {
        var fz = bayZ(fb);
        for (var fs = 0; fs < 2; fs++) {
          var fsg = fs === 0 ? -1 : 1;
          [0.6, -0.6].forEach(function (dz, fi) {
            var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(fi === 0 ? 0.42 : -0.42, 0, (fi === 0 ? 1 : -1) * 0.30, 'ZYX'));
            finM.push(new THREE.Matrix4().compose(new THREE.Vector3(fsg * (HALL_X - 0.42), 30.6, fz + dz * (fi === 0 ? 1 : -1)), q, new THREE.Vector3(0.62, 1.0, 0.85)));
          });
        }
      }
      inst(group, new THREE.ConeGeometry(1.0, 9.2, 4, 1), M.ice, finM, 'wall_crystal_fins');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 6. 후면 빙하 포탈 — 3중 아치 리세스 + 크리스털 필라스터 + 초승달 메달리온
     * ══════════════════════════════════════════════════════════════════════ */
    (function icePortal() {
      var PZ = BACK_Z + 0.85;
      var springY = 8.0, half = 9.2, apex = 15.5, th = 1.5;
      var portal = new THREE.Group(); portal.name = 'ice_portal'; portal.position.set(0, 0, PZ); group.add(portal);

      /* ① 외곽 석조 둘레 아치 (깊이 1.8 — 벽에서 튀어나온 리세스 프레임) */
      var outerGeo = new THREE.ExtrudeGeometry(A.pointedArchShape(THREE, half + 2.9, apex * 1.16, 1.75), { depth: 1.8, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.14, bevelSegments: 3, curveSegments: 32, steps: 1 });
      outerGeo.translate(0, 0, -0.95);
      var outer = new THREE.Mesh(outerGeo, M.plinth); outer.position.y = springY - 0.25; outer.name = 'portal_outer_surround'; portal.add(outer);

      /* ② 은 트림 아치 (외곽보다 한 단 안쪽·앞) */
      var frameGeo = new THREE.ExtrudeGeometry(A.pointedArchShape(THREE, half, apex, th), { depth: 1.5, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.11, bevelSegments: 3, curveSegments: 30, steps: 1 });
      frameGeo.translate(0, 0, -0.75);
      var frame = new THREE.Mesh(frameGeo, M.frostTrim); frame.position.y = springY; frame.name = 'portal_frame'; portal.add(frame);
      var trimGeo = new THREE.ExtrudeGeometry(A.pointedArchShape(THREE, half - th + 0.95, apex * 0.955, 0.95), { depth: 1.72, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 30, steps: 1 });
      trimGeo.translate(0, 0, -0.86);
      var trim = new THREE.Mesh(trimGeo, M.silverTrim); trim.position.y = springY + 0.04; trim.name = 'portal_silver_trim'; portal.add(trim);

      /* ③ 안쪽 리세스 발광 포탈 (앞 트림보다 1.4 m 뒤) */
      var c = (apex * apex - half * half) / (2 * half), R = half + c, R2 = R - th;
      var hIn = Math.sqrt(Math.max(0.1, R2 * R2 - c * c));
      var glowGeo = new THREE.ShapeGeometry(A.filledArchShape(THREE, half - th, hIn), 26); A.normalizeShapeUV(glowGeo);
      var glow = new THREE.Mesh(glowGeo, M.portal); glow.position.set(0, springY + 0.02, -1.42); glow.name = 'portal_glow'; portal.add(glow);
      /* 포탈 안 수직 은창살 5 + 상단 초승달 메달리온 */
      var bars = [];
      [-3.6, -1.8, 0, 1.8, 3.6].forEach(function (bx) { bars.push(A.matAt(THREE, bx, springY + 6.4, -1.15, 0, 1, 1, 1)); });
      inst(portal, new THREE.BoxGeometry(0.14, 12.8, 0.14), M.silverTrim, bars, 'portal_bars');
      var medShape = A.crescentShape(THREE, 4.6, 3.93, 1.8, 0.44, 48);
      var medGeo = new THREE.ExtrudeGeometry(medShape, { depth: 0.38, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 2, curveSegments: 8, steps: 1 });
      var med = new THREE.Mesh(medGeo, M.silver); med.position.set(0, springY + apex + 3.5, 0.9); med.rotation.z = -0.2; med.name = 'portal_crescent_medallion'; portal.add(med);
      var medRing = new THREE.Mesh(new THREE.TorusGeometry(5.35, 0.20, 8, 64), M.silverTrim);
      medRing.position.set(0, springY + apex + 3.5, 0.75); medRing.name = 'portal_medallion_ring'; portal.add(medRing);
      var msp = A.makeGlowSprite(THREE, T.glow, '#bfe2ff', 13, 0.32); msp.position.set(0, springY + apex + 3.5, 1.7); msp.material.fog = false; portal.add(msp);
      glowPulse.push({ m: msp.material, base: 0.32, amp: 0.05, sp: 0.6, ph: 0.7 });
      var psp = A.makeGlowSprite(THREE, T.glow, '#8fc8ff', 20, 0.22); psp.position.set(0, springY + 7.0, -1.2); psp.material.fog = false; portal.add(psp);
      glowPulse.push({ m: psp.material, base: 0.22, amp: 0.035, sp: 0.45, ph: 1.4 });

      /* ④ 포탈 좌우 크리스털 필라스터 2 + 주두/주춧돌 */
      var pShaft = [], pBase = [], pCap = [];
      [-1, 1].forEach(function (sg) {
        var px = sg * 13.4;
        pShaft.push(matQ(px, 15.6, BACK_Z + 0.95, 0, 0, 0, 1, 0.9, 0.84, 0.9));
        pBase.push(matQ(px, 1.1, BACK_Z + 0.95, 0, 0, 0, 1, 0.95, 0.95, 0.95));
        pCap.push(matQ(px, 29.4, BACK_Z + 0.95, 0, 0, 0, 1, 0.95, 0.95, 0.95));
      });
      inst(group, new THREE.CylinderGeometry(0.8, 1.05, 30.2, 6, 1), M.iceShaft, pShaft, 'portal_crystal_pilasters');
      inst(group, new THREE.BoxGeometry(2.5, 1.5, 2.5), M.frostTrim, pBase, 'portal_pilaster_bases');
      inst(group, new THREE.BoxGeometry(2.3, 1.7, 2.3), M.wallTrim, pCap, 'portal_pilaster_capitals');

      /* ⑤ 후면 벽 몰딩 (상단 코니스 · 하단 스커트) + 포탈 좌우 문설주(아치 다리를 바닥까지) */
      inst(group, new THREE.BoxGeometry(1, 1, 1), M.wallTrim, [
        matQ(0, 30.7, BACK_Z + 0.45, 0, 0, 0, 1, 68, 0.8, 0.95),
        matQ(0, 1.1, BACK_Z + 0.35, 0, 0, 0, 1, 68, 2.2, 0.75),
        matQ(-11.25, 4.15, BACK_Z + 0.95, 0, 0, 0, 1, 1.95, 9.0, 1.75),
        matQ(11.25, 4.15, BACK_Z + 0.95, 0, 0, 0, 1, 1.95, 9.0, 1.75),
        matQ(-8.52, 3.95, BACK_Z + 1.05, 0, 0, 0, 1, 1.35, 8.6, 1.55),
        matQ(8.52, 3.95, BACK_Z + 1.05, 0, 0, 0, 1, 1.35, 8.6, 1.55)
      ], 'back_wall_moldings');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 7. 사선 크리스털 리브 40 + 천정 단면 아치 11 (외벽 주춧돌 → 천정 능선 크라운에 실제 안착)
     * ══════════════════════════════════════════════════════════════════════ */
    var ribStats = { diagonal: 0, transverse: 0 };
    var ribEnds = [];          /* { p0, dir, ridge } 소켓/보스 좌표용 */
    (function crystalRibs() {
      var P = [], Nn = [], AU = [], AE = [], AS = [], AF = [];
      var _p = new THREE.Vector3(), _t = new THREE.Vector3(), _f = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
      var _a = new THREE.Vector3(), _b2 = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();

      function qbez(p0, p1, p2, t, out) {
        var a = 1 - t;
        out.set(a * a * p0.x + 2 * a * t * p1.x + t * t * p2.x,
                a * a * p0.y + 2 * a * t * p1.y + t * t * p2.y,
                a * a * p0.z + 2 * a * t * p1.z + t * t * p2.z);
        return out;
      }
      function pushV(p, n, u, e, s, f) { P.push(p.x, p.y, p.z); Nn.push(n.x, n.y, n.z); AU.push(u); AE.push(e); AS.push(s); AF.push(f); }

      /* curveFn(t, out) · friction facing hint fFn(t, p, out) · wFn/tFn 폭/두께 */
      function sweep(curveFn, segs, wFn, tFn, fFn, name) {
        var rings = [];
        for (var i = 0; i <= segs; i++) {
          var t = i / segs;
          curveFn(t, _p);
          var p = _p.clone();
          curveFn(Math.min(1, t + 0.012), _d);
          curveFn(Math.max(0, t - 0.012), _c);
          _t.copy(_d).sub(_c).normalize();
          fFn(t, p, _f);
          _f.addScaledVector(_t, -_f.dot(_t));
          if (_f.lengthSq() < 1e-5) _f.set(0, -1, 0);
          _f.normalize();
          _b.crossVectors(_t, _f).normalize();
          _n.crossVectors(_b, _t).normalize();
          var w = wFn(t), th = tFn(t);
          var v = [
            p.clone().addScaledVector(_b, w),    /* 0 +B  (edge)  */
            p.clone().addScaledVector(_n, th),   /* 1 +N  (front ridge → seam) */
            p.clone().addScaledVector(_b, -w),   /* 2 -B  (edge)  */
            p.clone().addScaledVector(_n, -th)   /* 3 -N  (back ridge) */
          ];
          rings.push({ v: v, u: t });
        }
        var edgeA = [1, 0, 1, 0], seamA = [0, 1, 0, 0];
      var FACE_SHADE = [1.08, 0.60, 0.40, 0.90];   /* +N→+B · +B→-N · -N→-B · -B→+N — 절단면별 고정 명도 */
        for (var k = 0; k < 4; k++) {
          var k2 = (k + 1) % 4;
          for (var s = 0; s < segs; s++) {
            var r0 = rings[s], r1 = rings[s + 1];
            var A0 = r0.v[k], B0 = r0.v[k2], C0 = r1.v[k2], D0 = r1.v[k];
            _e1.copy(B0).sub(A0); _e2.copy(D0).sub(A0);
            _n.crossVectors(_e1, _e2).normalize();
            var fshade = FACE_SHADE[k];
            /* tri1 A B C */
            pushV(A0, _n, r0.u, edgeA[k], seamA[k], fshade); pushV(B0, _n, r0.u, edgeA[k2], seamA[k2], fshade); pushV(C0, _n, r1.u, edgeA[k2], seamA[k2], fshade);
            /* tri2 A C D */
            pushV(A0, _n, r0.u, edgeA[k], seamA[k], fshade); pushV(C0, _n, r1.u, edgeA[k2], seamA[k2], fshade); pushV(D0, _n, r1.u, edgeA[k], seamA[k], fshade);
          }
        }
      }

      /* ── 사선 리브 40: 베이 k 마다 좌우 각각 주(필라스터 k → 능선 크라운 k+1) + 역(필라스터 k+1 → 크라운 k) ── */
      var ANCHOR_Y = 10.6, ANCHOR_X = HALL_X - 0.75;   /* x ±30.25 — 필라스터 기둥의 크리스털 브래킷에서 발사 */
      var TIP_Y = CEIL_Y - 0.78;                       /* 능선 빔·보스 안으로 안착 */
      var RIB_BAYS = 7;   /* 근접 베이(7·8·9)는 카메라 시야를 가리므로 생략 — 7베이 × 좌우 × 주/역 = 28기 */
      for (var bay = 0; bay < RIB_BAYS; bay++) {
        for (var si = 0; si < 2; si++) {
          var sg = si === 0 ? -1 : 1;
          for (var fam = 0; fam < 2; fam++) {
            var kA = fam === 0 ? bay : bay + 1;
            var kC = fam === 0 ? bay + 1 : bay;
            var p0 = new THREE.Vector3(sg * ANCHOR_X, ANCHOR_Y, pilZ(kA));
            var p2 = new THREE.Vector3(0, TIP_Y, pilZ(kC));
            var p1 = new THREE.Vector3(sg * ANCHOR_X * 0.40, (ANCHOR_Y + TIP_Y) / 2 + 5.2, (pilZ(kA) + pilZ(kC)) / 2);
            (function (p0, p1, p2) {
              var cf = function (t, out) { return qbez(p0, p1, p2, t, out); };
              var wf = function (t) { return (1.62 - 0.92 * t) * (1 + 0.12 * Math.sin(Math.PI * t)); };
              var tf = function (t) { return (0.26 - 0.12 * t) * (1 + 0.10 * Math.sin(Math.PI * t)); };
              var ff = function (t, p, out) { out.set(-p.x * 0.82, (t < 0.5 ? 9.5 : 18.0) - p.y * 0.55, 7.0 - p.z * 0.55); };
              sweep(cf, 18, wf, tf, ff);
              ribEnds.push({
                p0: p0, dir: qbez(p0, p1, p2, 0.06, new THREE.Vector3()).sub(p0).normalize(),
                w0: wf(0), t0: tf(0), p2: p2, crown: pilZ(kC), side: sg
              });
              ribStats.diagonal++;
            })(p0, p1, p2);
          }
        }
      }

      /* ── 천정 단면 아치 11 (필라스터 z_k 상공: 벽 코니스 → 볼트 프로필을 타고 능선 크라운) ── */
      var crownList = [];
      for (var ak = 0; ak <= BAYS; ak++) {
        (function (zk) {
          var cf = function (t, out) {
            var sgn, u;
            if (t < 0.5) { sgn = -1; u = (0.5 - t) * 2; } else { sgn = 1; u = (t - 0.5) * 2; }
            out.set(sgn * (HALL_X - 0.55) * (1 - u), vaultProfile(u) - 0.40, zk);
            return out;
          };
          var wf = function (t) { return (0.72 + 0.20 * Math.sin(Math.PI * t)) * (t < 0.04 || t > 0.96 ? 0.9 : 1); };
          var tf = function (t) { return 0.24 + 0.06 * Math.sin(Math.PI * t); };
          var ff = function (t, p, out) { out.set(-p.x * 0.25, -0.9, 0.75); };
          sweep(cf, 22, wf, tf, ff);
          ribStats.transverse++;
          crownList.push(zk);
        })(pilZ(ak));
      }

      var rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      rg.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
      rg.setAttribute('aU', new THREE.Float32BufferAttribute(AU, 1));
      rg.setAttribute('aEdge', new THREE.Float32BufferAttribute(AE, 1));
      rg.setAttribute('aSeam', new THREE.Float32BufferAttribute(AS, 1));
      rg.setAttribute('aFace', new THREE.Float32BufferAttribute(AF, 1));
      var ribs = new THREE.Mesh(rg, crystalMat);
      ribs.name = 'crystal_ribs_vault'; ribs.frustumCulled = false; group.add(ribs);

      /* ── 리브 밑동 소켓 클램프 (은빛 — 필라스터 주춧돌 위에서 리브를 물어준다) ── */
      var socketM = [];
      ribEnds.forEach(function (r) {
        var q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), r.dir);
        var pos = r.p0.clone().addScaledVector(r.dir, 1.9);
        socketM.push(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(r.w0 * 2.0, 1.5, r.t0 * 4.4)));
      });
      inst(group, new THREE.BoxGeometry(1, 1, 1), M.silverTrim, socketM, 'rib_wall_sockets');

      /* ── 주춧돌 크리스털 코벨 (리브 발사점을 감싸는 빙결 결정 블록) ── */
      var corbelM = [];
      ribEnds.forEach(function (r) {
        var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0, r.side * -0.35));
        corbelM.push(new THREE.Matrix4().compose(new THREE.Vector3(r.p0.x - r.side * 0.52, r.p0.y - 0.10, r.p0.z), q, new THREE.Vector3(0.86, 1.55, 1.05)));
      });
      inst(group, new THREE.OctahedronGeometry(1, 0), M.icePale, corbelM, 'rib_crystal_corbels');

      /* ── 능선 크라운 보스 11 (은빛 팔각 클램프 — 리브 끝이 여기 안착) ── */
      var bossM = [];
      crownList.forEach(function (zk) {
        bossM.push(new THREE.Matrix4().compose(new THREE.Vector3(0, TIP_Y + 0.05, zk), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 4, 0)), new THREE.Vector3(1.35, 1.15, 1.35)));
      });
      inst(group, new THREE.OctahedronGeometry(1, 0), M.silver, bossM, 'rib_ridge_bosses');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 8. 벽면 빙결 샤드 군락 4 (뒤쪽 모서리 — 눈 덮인 전나무처럼 선 프로스트 크리스털)
     * ══════════════════════════════════════════════════════════════════════ */
    (function wallShards() {
      var shardM = [];
      var clusters = [[-27.4, -31.5, 0.9], [-23.2, -33.2, 0.7], [27.4, -31.5, 0.9], [23.2, -33.2, 0.7]];
      var rnd = A.mulberry32(7707);
      clusters.forEach(function (c, ci) {
        for (var s = 0; s < 4; s++) {
          var ang = (s / 4) * Math.PI * 2 + ci * 1.7;
          var rad = 0.8 + s * 0.55;
          var h = (4.6 + (3 - (s % 3)) * 2.4) * c[2];
          var x = c[0] + Math.cos(ang) * (s === 0 ? 0 : rad), z = c[1] + Math.sin(ang) * (s === 0 ? 0 : rad * 0.7);
          var tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.24, rnd() * 3, (rnd() - 0.5) * 0.24));
          shardM.push(new THREE.Matrix4().compose(new THREE.Vector3(x, FY + h / 2, z), tilt, new THREE.Vector3(0.62 * c[2], h, 0.62 * c[2])));
        }
      });
      inst(group, new THREE.ConeGeometry(1, 1, 6), M.ice, shardM, 'crystal_wall_shards');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 9. 자정빛 초승달 기치 7면 (상단 피벗 스웨이) + 은봉 — 창 없는 베이(1·3·5) + 후면 2
     * ══════════════════════════════════════════════════════════════════════ */
    var bannerMesh = null;
    var _bq = new THREE.Quaternion(), _be = new THREE.Euler(), _bv = new THREE.Vector3(), _bs = new THREE.Vector3(1, 1, 1), _bm = new THREE.Matrix4();
    (function banners() {
      var DEF = [
        { x: -17.6, z: BACK_Z + 0.75, ry: 0 },
        { x: 17.6, z: BACK_Z + 0.75, ry: 0 },
        { x: -30.32, z: bayZ(1), ry: Math.PI / 2 },
        { x: -30.32, z: bayZ(3), ry: Math.PI / 2 },
        { x: -30.32, z: bayZ(5), ry: Math.PI / 2 },
        { x: 30.32, z: bayZ(1), ry: -Math.PI / 2 },
        { x: 30.32, z: bayZ(3), ry: -Math.PI / 2 }
      ];
      var W = 3.9, LEN = 20.6;
      var geo = new THREE.PlaneGeometry(W, LEN, 5, 18);
      var pos = geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var x = pos.getX(i), y = pos.getY(i);
        var v = (y + LEN / 2) / LEN;
        var free = 1 - v * 0.75;
        pos.setZ(i, (Math.sin(v * Math.PI) * 0.36 + Math.sin(x * 1.25 + v * 2.4) * 0.11) * free);
      }
      geo.translate(0, -LEN / 2, 0);
      geo.computeVertexNormals();
      bannerMesh = new THREE.InstancedMesh(geo, M.banner, DEF.length);
      bannerMesh.name = 'banners_midnight'; bannerMesh.frustumCulled = false; group.add(bannerMesh);
      var rods = [], finials = [];
      DEF.forEach(function (d, i) {
        var nx = Math.sin(d.ry), nz = Math.cos(d.ry);
        bannerData.push({ x: d.x + nx * 0.16, y: 28.2, z: d.z + nz * 0.16, ry: d.ry, ph: i * 1.47 });
        var tangent = new THREE.Vector3(nz, 0, -nx);
        var q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
        rods.push(new THREE.Matrix4().compose(new THREE.Vector3(d.x + nx * 0.16, 28.86, d.z + nz * 0.16), q, new THREE.Vector3(1, 1, 1)));
        finials.push(A.matAt(THREE, d.x + nx * 0.16 + tangent.x * 2.45, 28.86, d.z + nz * 0.16 + tangent.z * 2.45, 0, 1, 1, 1));
        finials.push(A.matAt(THREE, d.x + nx * 0.16 - tangent.x * 2.45, 28.86, d.z + nz * 0.16 - tangent.z * 2.45, 0, 1, 1, 1));
      });
      inst(group, new THREE.CylinderGeometry(0.085, 0.085, 4.9, 8), M.silverTrim, rods, 'banner_rods');
      inst(group, new THREE.SphereGeometry(0.17, 10, 8), M.silverTrim, finials, 'banner_rod_finials');
      updateBanners(0);
    })();
    function updateBanners(t) {
      for (var i = 0; i < bannerData.length; i++) {
        var b = bannerData[i];
        var sway = 0.022 * Math.sin(t * 0.80 + b.ph) + 0.009 * Math.sin(t * 1.8 + b.ph * 0.61);
        var slant = 0.008 * Math.sin(t * 0.58 + b.ph * 1.9);
        _be.set(sway, b.ry, slant, 'YXZ'); _bq.setFromEuler(_be);
        _bv.set(b.x, b.y, b.z);
        _bm.compose(_bv, _bq, _bs);
        bannerMesh.setMatrixAt(i, _bm);
      }
      bannerMesh.instanceMatrix.needsUpdate = true;
    }

    /* ══════════════════════════════════════════════════════════════════════
     * 10. 대좌 은등 4 (차가운 불꽃 스프라이트)
     * ══════════════════════════════════════════════════════════════════════ */
    (function lamps() {
      var poles = [], bowls = [];
      [42, -42, 138, -138].forEach(function (deg) {
        var th = deg * DEG, r = 11.9;
        var x = Math.sin(th) * r, z = Math.cos(th) * r;
        var baseY = FY + 0.22;
        poles.push(A.matAt(THREE, x, baseY + 1.55, z, 0, 1, 1, 1));
        bowls.push(A.matAt(THREE, x, baseY + 3.22, z, 0, 1, 1, 1));
        var sp = A.makeGlowSprite(THREE, T.glow, '#a9d8ff', 1.9, 0.82);
        sp.position.set(x, baseY + 3.62, z); group.add(sp);
        flameSprites.push(sp);
      });
      inst(group, new THREE.CylinderGeometry(0.065, 0.10, 3.1, 8), M.silverTrim, poles, 'lamp_poles');
      inst(group, new THREE.CylinderGeometry(0.42, 0.20, 0.34, 12), M.silverTrim, bowls, 'lamp_bowls');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 11. 차가운 달빛 슬릿 빔 3 + 광풀 + 미스트 + 라디얼 먼지
     * ══════════════════════════════════════════════════════════════════════ */
    var slitMat = A.godrayMaterial(THREE, [0.70, 0.86, 1.0], 0.36, 'slit');
    beamMats.push(slitMat);
    var rayDir = new THREE.Vector3(0.42, -1.0, 0.16).normalize();
    A.godShaft(THREE, group, slitMat, new THREE.Vector3(-21.5, 47.5, -3.0), rayDir, 52, 2.6, 8.2, 28);
    A.godShaft(THREE, group, slitMat, new THREE.Vector3(-25.0, 45.0, -10.0), rayDir, 50, 1.5, 5.2, 22);
    A.godShaft(THREE, group, slitMat, new THREE.Vector3(-13.5, 47.5, 2.5), rayDir, 50, 1.3, 4.4, 22);

    var pool = new THREE.Mesh(new THREE.CircleGeometry(15.5, 48), M.pool);
    pool.rotation.x = -Math.PI / 2; pool.position.set(-7.5, FY + 0.02, 4.0); pool.renderOrder = 2; pool.name = 'light_pool'; group.add(pool);

    [[-16, FY + 0.5, 6, 36, 0.11, 0xb8d4ff], [13, FY + 0.7, 0, 32, 0.085, 0xa9c8ff], [0, FY + 0.42, 13, 30, 0.09, 0xbcd4ff], [-6, FY + 0.9, -12, 36, 0.085, 0xa9c8ff]].forEach(function (mp, i) {
      var mm = new THREE.MeshBasicMaterial({ map: T.mist, transparent: true, opacity: mp[4], color: mp[5], depthWrite: false, blending: THREE.NormalBlending });
      var ms = new THREE.Mesh(new THREE.PlaneGeometry(mp[3], mp[3] * 0.8), mm);
      ms.rotation.x = -Math.PI / 2; ms.rotation.z = i * 0.8; ms.position.set(mp[0], mp[1], mp[2]); ms.renderOrder = 3;
      group.add(ms); mist.push({ mesh: ms, baseX: mp[0], baseZ: mp[2], ph: i * 1.7, spin: (i % 2 ? 0.012 : -0.009), baseOp: mp[4] });
    });

    var dustGeo = new THREE.BufferGeometry();
    (function dust() {
      var dn = 400, pos = new Float32Array(dn * 3), rnd = A.mulberry32(998877);
      for (var i = 0; i < dn; i++) {
        pos[i * 3] = (rnd() * 2 - 1) * 29;
        pos[i * 3 + 1] = 0.3 + rnd() * 45;
        pos[i * 3 + 2] = -35 + rnd() * 64;
      }
      dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    })();
    var dustMat = new THREE.PointsMaterial({ color: 0xcfe4ff, map: T.dust, size: 0.13, sizeAttenuation: true, transparent: true, opacity: 0.60, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, alphaTest: 0.004 });
    var dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; dust.renderOrder = 4; dust.name = 'dust_radial'; group.add(dust);

    /* ══════════════════════════════════════════════════════════════════════
     * 12. 실광원 3 (차가운 방향광 키 + 앰비언트 + 초승달 포인트 림)
     * ══════════════════════════════════════════════════════════════════════ */
    var keyLight = new THREE.DirectionalLight(0xcfe4ff, 0.78);
    keyLight.position.set(-14, 42, 19); keyLight.target.position.set(0, 9.5, 0);
    var ambLight = new THREE.AmbientLight(0x2c4266, 0.36);
    var ptLight = new THREE.PointLight(0x6fb2ff, 0.62, 85, 1.4);
    ptLight.position.set(0, 16.5, -5.5);
    var lights = [keyLight, ambLight, ptLight];

    /* ── 프레임 갱신 (t 의 함수 = 결정적) ─────────────────────────────────── */
    function update(t) {
      t = t || 0;
      slitMat.uniforms.uTime.value = t;
      floorMat.uniforms.uTime.value = t;
      crystalMat.uniforms.uTime.value = t;
      updateBanners(t);
      for (var g = 0; g < glowPulse.length; g++) {
        var gp = glowPulse[g];
        gp.m.opacity = gp.base + gp.amp * Math.sin(t * gp.sp + gp.ph);
      }
      for (var f = 0; f < flameSprites.length; f++) {
        var fs = flameSprites[f];
        fs.material.opacity = 0.78 + 0.14 * Math.sin(t * 6.7 + f * 2.3) + 0.06 * Math.sin(t * 12.3 + f * 0.9);
        var sc = 1.9 * (0.94 + 0.08 * Math.sin(t * 8.6 + f * 1.7));
        fs.scale.set(sc, sc, 1);
      }
      for (var m = 0; m < mist.length; m++) {
        var mm = mist[m];
        mm.mesh.rotation.z = mm.ph + t * mm.spin;
        mm.mesh.position.x = mm.baseX + Math.sin(t * 0.07 + mm.ph) * 1.8;
        mm.mesh.position.z = mm.baseZ + Math.cos(t * 0.05 + mm.ph) * 1.6;
      }
      dust.rotation.y = t * 0.006;
      pool.material.opacity = 0.20 + 0.02 * Math.sin(t * 0.55);
      M.ridgeGlow.opacity = 0.46 + 0.10 * Math.sin(t * 0.9);
    }

    var views = {
      hero: { theta: 0.42, pitch: -0.06, dist: 34, ty: 11.2, fov: 57 },
      side: { theta: 0.88, pitch: 0.02, dist: 30.5, ty: 10.6, fov: 54 }
    };

    update(0);

    return {
      id: 'selene', v3: true,
      title: '② 셀레네 〈백은의 새벽〉 — 초승달 크리스털 사선형 도크',
      group: group, lights: lights, beamMats: beamMats, dust: dust,
      floorMat: floorMat, reflection: reflection, floorRefl: floorMat,
      env: 'selene',
      bg: 0x03060c, fog: { color: 0x07121f, near: 52, far: 190 }, exposure: 0.86,
      views: views,
      floorY: FY, daisTopY: 0, mechHeight: 18.5,
      anchors: { HALL_X: HALL_X, BACK_Z: BACK_Z, CEIL_Y: CEIL_Y, SPRING_Y: SPRING_Y, crescent: CRES, DAIS_R: DAIS_R, ribsDiagonal: ribStats.diagonal, ribArches: ribStats.transverse, banners: bannerData.length },
      update: update,
      stats: function () { return A.collectStats(THREE, group); },
      budget: function () { return A.verifyBudget(THREE, { group: group, lights: lights }); },
      dispose: function () { A.disposeGroup(THREE, group); reflection.dispose(); Object.keys(T).forEach(function (k) { if (T[k] && T[k].isTexture) T[k].dispose(); }); Object.keys(M).forEach(function (k) { if (M[k] && M[k].dispose) M[k].dispose(); }); crystalMat.dispose(); }
    };
  };
})();
