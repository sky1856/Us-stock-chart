/* 다크초코 3D 엔진 v4 — app: renderer, PMREM env, 3-point lights, UI, animation loop, capture & GLB export API */
(function () {
  'use strict';
  const V4 = window.__v4;
  const $ = function (id) { return document.getElementById(id); };
  const loadMask = $('loadmask'), loadStep = $('load-step'), loadBar = $('load-bar'), loadErr = $('load-err');
  const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms || 0); }); };
  function setLoad(p, msg) {
    V4.progress = p;
    if (loadBar) loadBar.style.width = p + '%';
    if (loadStep && msg) loadStep.textContent = msg;
    if (window.__v4OnProgress) window.__v4OnProgress(p, msg);
  }
  function fail(e) {
    V4.error = String((e && e.stack) || e);
    if (loadErr) loadErr.textContent = V4.error;
    console.error('[v4] ' + V4.error);
  }
  window.addEventListener('error', function (ev) { V4.error = V4.error || String(ev.message); });
  window.addEventListener('unhandledrejection', function (ev) { V4.error = V4.error || String(ev.reason); });

  const canvas = $('view');

  /* ─────────── renderer / scene / camera ─────────── */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !(MOBILE_TIER && !IS_IOS), powerPreference: 'high-performance', preserveDrawingBuffer: false });
  } catch (e) { fail(e); return; }
  renderer.setPixelRatio(DPR.cur);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = MOBILE_TIER ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  const MAX_ANISO = renderer.capabilities.getMaxAnisotropy ? Math.min(MOBILE_TIER ? 4 : 8, renderer.capabilities.getMaxAnisotropy()) : 4;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06070a);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 80);
  camera.position.set(1.4, 1.45, 4.5);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.6;
  controls.maxDistance = 8.0;
  controls.maxPolarAngle = Math.PI * 0.53;
  controls.autoRotateSpeed = 1.6;
  controls.target.set(0, 1.02, 0);

  const state = {
    anim: 'idle', playing: true, speed: 1, t: 0, lastNow: 0,
    bones: false, wire: false, rotate: false, ready: false,
    cls: 'warrior', lod: false, gender: 'male',
    mode: 'char', kitFocus: 'all', codePreset: {}, windOn: true,
    equip: { HelmetSocket: '', L_PauldronSocket: '', R_PauldronSocket: '', R_SwordSocket: '', L_ShieldSocket: '' }
  };

  /* per-class LOD quality tuning (seg / patch / rad multipliers → 8,000–15,000 tris per character) */
  const GEO_LOD = {
    warrior: { seg: 0.41, patch: 0.37, rad: 0.46 },
    archer: { seg: 0.45, patch: 0.38, rad: 0.46 },
    mage: { seg: 0.50, patch: 0.46, rad: 0.50 },
    assassin: { seg: 0.50, patch: 0.46, rad: 0.50 },
    fwarrior: { seg: 0.37, patch: 0.33, rad: 0.43 },
    farcher: { seg: 0.41, patch: 0.34, rad: 0.42 },
    fmage: { seg: 0.47, patch: 0.43, rad: 0.47 },
    fassassin: { seg: 0.46, patch: 0.41, rad: 0.46 }
  };
  if (CHAR.FEMALE_ORDER) CHAR.FEMALE_ORDER.forEach(function (fk) { if (!GEO_LOD[fk]) GEO_LOD[fk] = GEO_LOD[CHAR.FEMALE_DEFS[fk].base]; });
  const RIGS = {};

  /* ─────────── textures (procedural, canvas 2D) ─────────── */
  const T = {};
  let materialSet = null;
  let pbrFactory = null;
  /* v5.0 — environment presets (studio ↔ dungeon torch) + light registry */
  let LIGHTS = null;
  let STUDIO_BG = null;
  const DUNGEON_BG = new THREE.Color(0x030304);
  const ENVS = { studio: null, dungeon: null, mode: 'studio' };

  function texFromCanvas(c, srgb) {
    const tx = new THREE.CanvasTexture(c);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.anisotropy = MAX_ANISO;
    tx.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    tx.userData.mimeType = 'image/jpeg';
    tx.needsUpdate = true;
    return tx;
  }

  /* v5.0 — shader patches (r147 chunks). ORM is sampled ONCE (was 3×), optional skin SSS wrap, fresnel rim lift for dark scenes.
     maps stay assigned on the material so GLTFExporter still writes occlusion / metalRoughness textures. */
  const RIMU = { value: 0.07 };
  const AO_CHUNK = [
    'float ambientOcclusion = ( ormT.r - 1.0 ) * aoMapIntensity + 1.0;',
    'reflectedLight.indirectDiffuse *= ambientOcclusion;',
    '#if defined( USE_ENVMAP ) && defined( STANDARD )',
    '  float dotNV = saturate( dot( geometry.normal, geometry.viewDir ) );',
    '  reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );',
    '#endif'].join('\n');
  const RIM_CHUNK = 'totalEmissiveRadiance += vec3( 0.55, 0.70, 1.0 ) * uRim * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );';
  /* v4.3 — moss / wetness mask computed once right after map sampling (world-space Y + procedural breakup noise) */
  const MOSS_COLOR_CHUNK = [
    'float kitMossMask = 0.0; float kitWetMask = 0.0;',
    '{',
    '  vec3 mp = vKitPosW;',
    '  float mn = fract( sin( dot( floor( mp * 9.0 ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );',
    '  float mn2 = fract( sin( dot( floor( mp * 2.6 ), vec3( 39.346, 11.135, 83.155 ) ) ) * 24634.6345 );',
    '  float mn3 = fract( sin( dot( floor( mp * vec3( 1.6, 0.6, 1.6 ) + 3.7 ), vec3( 17.13, 91.7, 51.3 ) ) ) * 17531.77 );',
    '  float mNoise = clamp( mn * 0.40 + mn2 * 0.45 + mn3 * 0.35, 0.0, 1.0 );',
    '  float mY = mp.y + ( mNoise - 0.5 ) * 0.70;',
    '  float span = max( 0.05, uMossY1 - uMossY0 );',
    '  float fall = 1.0 - smoothstep( uMossY0, uMossY0 + span, mY );',
    '  float mPatch = smoothstep( 0.18, 0.62, mn3 * 0.62 + mn2 * 0.50 );',
    '  kitMossMask = saturate( fall * ( 0.30 + 0.70 * mPatch ) * uMossAmt * ( 0.45 + 0.90 * mNoise ) );',
    '  kitWetMask = saturate( ( 1.0 - smoothstep( uMossY0, uMossY0 + span * 0.78, mY ) ) * uMossWet * ( 0.55 + 0.45 * mn ) );',
    '}',
    '#include <color_fragment>',
    '{',
    '  vec3 mossBase = uMossColor * ( 0.34 + 1.15 * dot( diffuseColor.rgb, vec3( 0.3333 ) ) );',
    '  diffuseColor.rgb = mix( diffuseColor.rgb, mossBase, clamp( kitMossMask * 0.92, 0.0, 1.0 ) );',
    '  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.50, 0.58, 0.64 ), kitWetMask * 0.85 );',
    '}'
  ].join('\n');
  const MOSS_ORM_CHUNK = [
    'vec4 ormT = texture2D( roughnessMap, vUv );',
    'float roughnessFactor = roughness * ormT.g;',
    'roughnessFactor = mix( roughnessFactor, 0.16, kitWetMask * 0.85 );',
    'roughnessFactor = mix( roughnessFactor, 0.97, kitMossMask * 0.85 );'
  ].join('\n');
  const METAL_CHUNK = 'float metalnessFactor = metalness * ormT.b * ( 1.0 - kitMossMask * 0.92 );';
  const FRAG_UNIFORMS = 'uniform float uRim; uniform float uAniso; uniform float uAnisoPow; uniform float uAnisoRim; uniform float uAnisoShift; uniform vec3 uAnisoTint; uniform float uMossY0; uniform float uMossY1; uniform float uMossAmt; uniform float uMossWet; uniform vec3 uMossColor; varying vec3 vKitPosW;\n';
  /* v4.3 — anisotropic specular band + fresnel rim inside the r147 directional light loop */
  function applyAniso(f) {
    const tag = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
    const i0 = f.indexOf(tag);
    if (i0 < 0) return f;
    const iEnd = f.indexOf('#pragma unroll_loop_end', i0);
    if (iEnd < 0) return f;
    const block = f.slice(i0, iEnd);
    const call = 'RE_Direct( directLight, geometry, material, reflectedLight );';
    const pos = block.indexOf(call);
    if (pos < 0) return f;
    const EXTRA = [
      call,
      '{',
      '  vec3 aN = normalize( geometry.normal );',
      '  vec3 aV = geometry.viewDir;',
      '  vec3 aL = directLight.direction;',
      '  vec3 aH = normalize( aL + aV );',
      '  vec3 aUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );',
      '  vec3 aT = cross( aUp, aN );',
      '  float aTl = length( aT );',
      '  aT = aTl > 0.06 ? aT / aTl : normalize( cross( vec3( 1.0, 0.0, 0.0 ), aN ) );',
      '  aT = normalize( aT + aN * uAnisoShift );',
      '  float aTH = dot( aT, aH );',
      '  float aSin = sqrt( max( 0.0, 1.0 - aTH * aTH ) );',
      '  float aBand = pow( aSin, max( 2.0, uAnisoPow ) );',
      '  float aFres = pow( 1.0 - saturate( dot( aN, aV ) ), 3.0 );',
      '  float aMetal = smoothstep( 0.30, 0.85, metalnessFactor );',
      '  float aFace = smoothstep( -0.08, 0.22, dot( aN, aL ) );',
      '  vec3 aCol = directLight.color * uAnisoTint * ( aBand * uAniso * 0.095 + aFres * uAnisoRim * 0.05 ) * aMetal * aFace;',
      '  reflectedLight.directSpecular += aCol;',
      '}'
    ].join('\n');
    const nb = block.slice(0, pos) + EXTRA + block.slice(pos + call.length);
    return f.slice(0, i0) + nb + f.slice(iEnd);
  }
  /* v4.3 — the directional loop lives inside the unresolved #include <lights_fragment_begin> chunk,
     so patch the chunk text itself once and swap the include for it */
  const LIGHTS_BEGIN_ANISO = applyAniso(THREE.ShaderChunk.lights_fragment_begin);
  const ANISO_OK = (LIGHTS_BEGIN_ANISO !== THREE.ShaderChunk.lights_fragment_begin);
  function sssChunk() {
    const src = THREE.ShaderChunk.lights_physical_pars_fragment;
    const key = 'vec3 irradiance = dotNL * directLight.color;';
    if (src.indexOf(key) < 0) return src;
    return src.replace(key, key + '\n  float wrapNL = saturate( ( dot( geometry.normal, directLight.direction ) + 0.5 ) / 1.5 );' +
      '\n  reflectedLight.directDiffuse += ( wrapNL - dotNL ) * directLight.color * vec3( 1.0, 0.30, 0.18 ) * BRDF_Lambert( material.diffuseColor );');
  }
  function patchORM(mat) {
    /* v4.3 — per-profile uniform block. Any material sharing a customProgramCacheKey shares the SAME U object
       (r147 reuses the compiled program and its uniforms when the cache key matches). */
    if (!mat.userData._profileKey) {
      mat.userData._profileKey = 'base';
      mat.userData.U = STD.profileU['base'] || (STD.profileU['base'] = STD.makeProfileU());
    }
    mat.onBeforeCompile = function (sh) {
      const U = mat.userData.U;
      sh.uniforms.uRim = RIMU;
      for (const k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = 'varying vec3 vKitPosW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKitPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      let f = sh.fragmentShader
        .replace('#include <color_fragment>', MOSS_COLOR_CHUNK)
        .replace('#include <roughnessmap_fragment>', MOSS_ORM_CHUNK)
        .replace('#include <metalnessmap_fragment>', METAL_CHUNK)
        .replace('#include <aomap_fragment>', AO_CHUNK)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + RIM_CHUNK);
      if (mat.userData.sss) f = f.replace('#include <lights_physical_pars_fragment>', sssChunk());
      if (ANISO_OK) f = f.replace('#include <lights_fragment_begin>', LIGHTS_BEGIN_ANISO);
      sh.fragmentShader = FRAG_UNIFORMS + f;
    };
    mat.customProgramCacheKey = function () { return 'dc43-' + (mat.userData._profileKey || 'base') + (mat.userData.sss ? '-sss' : ''); };
    return mat;
  }

  function buildMaterials() {
    const cache = {};
    function maps(key) {
      if (!cache[key]) {
        const t = T[key];
        const orm = texFromCanvas(t.orm, false);
        cache[key] = {
          map: texFromCanvas(t.albedo, true),
          normalMap: texFromCanvas(t.normal, false),
          orm: orm
        };
      }
      return cache[key];
    }
    function pbr(key, opt) {
      opt = opt || {};
      const mp = maps(key);
      return patchORM(new THREE.MeshStandardMaterial({
        name: key + (opt.name ? '_' + opt.name : ''),
        map: mp.map,
        normalMap: mp.normalMap,
        aoMap: mp.orm, roughnessMap: mp.orm, metalnessMap: mp.orm,
        roughness: 1.0, metalness: 1.0,
        normalScale: new THREE.Vector2(opt.ns === undefined ? 1.0 : opt.ns, opt.ns === undefined ? 1.0 : opt.ns),
        aoMapIntensity: opt.ao === undefined ? 0.9 : opt.ao,
        envMapIntensity: opt.env === undefined ? 1.0 : opt.env,
        color: opt.color === undefined ? 0xffffff : opt.color,
        side: opt.side === undefined ? THREE.DoubleSide : opt.side
      }));
    }
    pbrFactory = pbr;
    const M = {
      steel: pbr('steel', { env: 0.92, ns: 1.4 }),
      brass: pbr('brass', { env: 1.1, ns: 1.0 }),
      leather: pbr('leather', { env: 0.28, ns: 1.0 }),
      clothRed: pbr('clothRed', { env: 0.12, ns: 1.0 }),
      clothNavy: pbr('clothNavy', { env: 0.15, ns: 1.0 }),
      wood: pbr('wood', { env: 0.15, ns: 1.0 }),
      mail: pbr('mail', { env: 0.8, ns: 1.05 }),
      skin: pbr('skin', { env: 0.20, ns: 0.85 }),
      hair: pbr('hair', { env: 0.20, ns: 1.0 }),
      sole: pbr('leather', { env: 0.2, color: 0x5a544e, name: 'sole' }),
      dark: new THREE.MeshStandardMaterial({ name: 'dark', color: 0x08080a, roughness: 0.85, metalness: 0.15, side: THREE.DoubleSide }),
      eyeWhite: new THREE.MeshStandardMaterial({ name: 'eyeWhite', color: 0x746a5c, roughness: 0.55, metalness: 0.0 }),
      iris: new THREE.MeshStandardMaterial({ name: 'iris', color: 0x2a1b11, roughness: 0.22, metalness: 0.0 }),
      /* v4.1 — 4-class material set */
      clothGreen: pbr('clothGreen', { env: 0.14, ns: 1.05 }),
      clothArcane: pbr('clothArcane', { env: 0.20, ns: 1.0 }),
      clothBlack: pbr('clothBlack', { env: 0.10, ns: 1.0 }),
      linen: pbr('linen', { env: 0.10, ns: 1.0 }),
      leatherDark: pbr('leatherDark', { env: 0.30, ns: 1.0 }),
      steelDark: pbr('steelDark', { env: 0.95, ns: 1.35 }),
      yew: pbr('yew', { env: 0.16, ns: 1.0 }),
      hairWhite: pbr('hairWhite', { env: 0.20, ns: 1.0 }),
      hairGrey: pbr('hairGrey', { env: 0.20, ns: 1.0 }),
      string: new THREE.MeshStandardMaterial({ name: 'string', color: 0xc9bda2, roughness: 0.82, metalness: 0.0 }),
      glint: new THREE.MeshBasicMaterial({ name: 'glint', color: 0xdfe6ee, toneMapped: false }),
      darkSoft: new THREE.MeshStandardMaterial({ name: 'darkSoft', color: 0x15110e, roughness: 0.85, metalness: 0.0 }),
      irisArcane: new THREE.MeshStandardMaterial({ name: 'irisArcane', color: 0x1a5f9c, emissive: 0x2aa0ff, emissiveIntensity: 0.62, roughness: 0.18, metalness: 0.0 }),
      irisGreen: new THREE.MeshStandardMaterial({ name: 'irisGreen', color: 0x2c4a28, roughness: 0.20, metalness: 0.0 }),
      arcaneCore: new THREE.MeshBasicMaterial({ name: 'arcaneCore', color: 0xd9f4ff, toneMapped: false }),
      arcaneHalo: new THREE.MeshBasicMaterial({ name: 'arcaneHalo', color: 0x54b8ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, toneMapped: false })
    };
    {
      const am = pbr('arcane', { env: 1.2, ns: 0.5 });
      am.emissive = new THREE.Color(0xffffff);
      am.emissiveMap = am.map;
      am.emissiveIntensity = 2.3;
      M.arcane = am;
      M.feather = pbr('linen', { env: 0.02, ns: 0.2, color: 0xf4eddc, name: 'fletch' });
    }
    /* ── v4.2 — drop-item materials (gold / obsidian / dragon-scale / frost / storm + emissive cores & additive halos) ── */
    function glowMat(color) { return new THREE.MeshBasicMaterial({ name: 'glow', color: color, toneMapped: false }); }
    function haloMat(color, op) {
      const m = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, toneMapped: false });
      m.userData.baseOpacity = op;
      return m;
    }
    {
      M.gold = pbr('brass', { env: 1.45, ns: 1.0, color: 0xffd88a, name: 'gold' });
      M.obsidian = pbr('steelDark', { env: 1.0, ns: 1.25, color: 0x51447a, name: 'obsidian' });
      M.dragonScale = pbr('mail', { env: 0.72, ns: 1.15, color: 0x3f9c68, name: 'dragonScale' });
      M.thornWood = pbr('wood', { env: 0.2, ns: 1.0, color: 0x93a574, name: 'thornWood' });
      M.frostSteel = pbr('steel', { env: 1.15, ns: 1.25, color: 0xc6e8ff, name: 'frostSteel' });
      M.stormSteel = pbr('steelDark', { env: 1.05, ns: 1.3, color: 0x9cc4f2, name: 'stormSteel' });
      M.flameCore = glowMat(0xff7a26); M.flameHalo = haloMat(0xff5416, 0.17);
      M.frostCore = glowMat(0xcff4ff); M.frostHalo = haloMat(0x5cc8ff, 0.16);
      M.shadowCore = glowMat(0xc07bff); M.shadowHalo = haloMat(0x7a2cff, 0.18);
      M.stormCore = glowMat(0xd6efff); M.stormHalo = haloMat(0x4a9dff, 0.18);
      M.thornCore = glowMat(0xa4ff70); M.thornHalo = haloMat(0x46e060, 0.16);
      M.dragonCore = glowMat(0x84ffb8); M.dragonHalo = haloMat(0x2ee58a, 0.15);
      M.goldHalo = haloMat(0xffc85a, 0.14);
      M.arcaneHalo.userData.baseOpacity = 0.16;
      M.runeOrb = new THREE.MeshStandardMaterial({ name: 'runeOrb', color: 0x2f6fd0, emissive: 0x56b8ff, emissiveIntensity: 1.25, roughness: 0.14, metalness: 0.1 });
      M.runeRing = new THREE.MeshStandardMaterial({ name: 'runeRing', color: 0x2a6c9c, emissive: 0x86dcff, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.55 });
      M.runeCrystal = glowMat(0xaee8ff);
      M.gemRed = new THREE.MeshStandardMaterial({ name: 'gemRed', color: 0x9c1a26, emissive: 0xff2d40, emissiveIntensity: 1.25, roughness: 0.15, metalness: 0.2 });
      M.gemGreen = new THREE.MeshStandardMaterial({ name: 'gemGreen', color: 0x1e8a4c, emissive: 0x2ad878, emissiveIntensity: 0.85, roughness: 0.15, metalness: 0.2 });
      M.gemPurple = new THREE.MeshStandardMaterial({ name: 'gemPurple', color: 0x5a2a9c, emissive: 0xb45cff, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.2 });
      /* v4.2 — female face materials */
      M.lip = new THREE.MeshStandardMaterial({ name: 'lip', color: 0xb45a5c, roughness: 0.42, metalness: 0.0 });
      M.eyeWhiteF = new THREE.MeshStandardMaterial({ name: 'eyeWhiteF', color: 0xd6cfc3, roughness: 0.50, metalness: 0.0 });
    }
    M.skin.userData.sss = true; M.skin.needsUpdate = true;   /* v5.0 — skin SSS wrap diffuse */
    M.lip.userData.sss = true; M.lip.needsUpdate = true;
    /* ── v4.3 — standard material code bindings: characters · gear · kit share one registry ── */
    if (STD) {
      STD.bind('M.steel', M.steel, 'STEEL_BLADE');
      STD.bind('M.steelDark', M.steelDark, 'DARK_IRON');
      STD.bind('M.mail', M.mail, 'DARK_IRON', 0xc8ccd4);
      STD.bind('M.brass', M.brass, 'GOLD_TRIM');
      STD.bind('M.gold', M.gold, 'GOLD_TRIM');
      STD.bind('M.frostSteel', M.frostSteel, 'STEEL_BLADE', 0xc6e8ff);
      STD.bind('M.stormSteel', M.stormSteel, 'STEEL_BLADE', 0x9cc4f2);
      STD.bind('M.obsidian', M.obsidian, 'DARK_IRON', 0x8a78c8);
      STD.bind('M.wood', M.wood, 'PINE_WOOD');
      STD.bind('M.yew', M.yew, 'PINE_WOOD', 0xc8b48c);
      STD.bind('M.thornWood', M.thornWood, 'PINE_WOOD', 0x93a574);
    }
    materialSet = M;
    return M;
  }

  /* ─────────── PMREM environment (procedural light studio) ─────────── */
  function buildEnv() {
    const pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    const es = new THREE.Scene();
    es.background = new THREE.Color(0x090b10);
    function panel(color, intensity, w, h, pos, look) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide
      }));
      m.position.set(pos[0], pos[1], pos[2]);
      m.lookAt(look ? look[0] : 0, look ? look[1] : 0, look ? look[2] : 0);
      es.add(m);
      return m;
    }
    panel(0xfff0e0, 3.0, 3.4, 3.4, [-3.0, 4.4, 3.4]);
    panel(0xc8d6ee, 1.25, 2.0, 3.4, [4.6, 1.6, 1.8]);
    panel(0xff8a55, 1.5, 1.0, 2.6, [-2.6, 2.4, -4.4]);
    panel(0xc8d8f4, 1.45, 1.3, 2.8, [3.2, 2.6, -4.0]);
    panel(0xffffff, 1.2, 3.6, 0.9, [0, 6.2, 0.4]);
    panel(0x3a2a1c, 0.7, 6.0, 6.0, [0, -1.4, 0], [0, 0, 0]);
    const tex = pm.fromScene(es, 0.035).texture;
    pm.dispose();
    return tex;
  }

  /* v5.0 — dungeon environment preset (torch-lit, cold moon slit) — built lazily on first toggle */
  function buildEnvDungeon() {
    const pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    const es = new THREE.Scene();
    es.background = new THREE.Color(0x020203);
    function panel(color, intensity, w, h, pos, look) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
      m.position.set(pos[0], pos[1], pos[2]); m.lookAt(look ? look[0] : 0, look ? look[1] : 0, look ? look[2] : 0); es.add(m);
    }
    panel(0xff7b32, 6.0, 0.9, 1.7, [-2.8, 1.8, 2.2]);      /* near torch (front-left) */
    panel(0xff9a50, 2.4, 0.6, 1.3, [3.6, 1.2, -2.6]);      /* far torch (back-right) */
    panel(0x6f8dff, 1.2, 5.0, 0.35, [0, 5.0, -3.2]);       /* cold moon slit */
    panel(0xff5a1c, 0.8, 6.0, 6.0, [0, -1.4, 0], [0, 0, 0]); /* ember floor bounce */
    const tex = pm.fromScene(es, 0.04).texture;
    pm.dispose();
    return tex;
  }
  function setEnvMode(mode) {
    if (!LIGHTS || !ENVS.studio) return;
    mode = mode === 'dungeon' ? 'dungeon' : 'studio';
    if (mode === 'dungeon' && !ENVS.dungeon) ENVS.dungeon = buildEnvDungeon();
    ENVS.mode = mode;
    const D = mode === 'dungeon';
    scene.environment = D ? ENVS.dungeon : ENVS.studio;
    const mul = D ? { key: 0.45, fill: 0.12, rim: 1.0, rim2: 0.5, hemi: 0.12, face: 0.06 } : { key: 1, fill: 1, rim: 1, rim2: 1, hemi: 1, face: 1 };
    for (const k in mul) LIGHTS[k].intensity = LIGHTS[k].userData.base * mul[k];
    LIGHTS.key.color.setHex(D ? 0xffc9a0 : 0xfff1e2);
    LIGHTS.torch.intensity = D ? 2.3 : 0;
    scene.background = D ? DUNGEON_BG : (STUDIO_BG || new THREE.Color(0x06070a));
    RIMU.value = D ? 0.13 : 0.07;
    const b = $('btn-env'); if (b) { b.textContent = D ? '환경 : 던전 (횃불)' : '환경 : 스튜디오'; b.classList.toggle('on', D); }
  }
  V4.setEnv = setEnvMode;
  V4.setRim = function (v) { RIMU.value = v; };
  /* v4.3 API — mode · kit · material codes · smoothing stats */
  V4.setMode = function (m) { return setMode(m); };
  V4.getMode = function () { return state.mode; };
  V4.kitFocus = function (id) { return kitFocus(id); };
  V4.getKitStats = function () {
    if (!KITDATA) return null;
    return { stats: KITDATA.stats, mats: Object.keys(KITDATA.mats), items: KITDATA.items.map(function (it) { return { id: it.id, kr: it.kr, en: it.en, desc: it.desc, tris: it.tris, verts: it.verts, meshes: it.meshes, mats: it.mats, focus: it.focus }; }) };
  };
  V4.getSmoothStats = function () { return smoothSummary(); };
  V4.getMaterialCodes = function () { return STD ? STD.info() : null; };
  V4.setMaterialCode = function (code, patch) {
    if (!STD || !STD.codes[code]) return { ok: false, error: 'unknown code' };
    const res = STD.set(code, patch || {});
    if (res.ok) { if (state.mode === 'kit') refreshKitUI(); } else { refreshKitUI(); }
    buildCodeButtons(); renderFrame();
    return res;
  };
  V4.cycleMaterialCode = function (code) { return cycleCode(code); };
  V4.restoreMaterialCodes = function () { return resetCodes(); };
  V4.setWind = function (on) { state.windOn = !!on; if (KIT) KIT.wind.amp.value = state.windOn ? 1.0 : 0.0; if (state.mode === 'kit') refreshKitUI(); };
  V4.getMaterialBindings = function () { const out = {}; if (STD) for (const k in STD.bindings) out[k] = STD.bindings[k].code; return out; };
  V4.setKitCamera = function () { setKitCamera(); renderFrame(); };
  V4.setView = function (tx, ty, tz, az, el, dist) {
    const a = az * DEG, e = el * DEG;
    controls.target.set(tx, ty, tz);
    camera.position.set(tx + Math.sin(a) * Math.cos(e) * dist, ty + Math.sin(e) * dist, tz + Math.cos(a) * Math.cos(e) * dist);
    camera.lookAt(controls.target); controls.update(); renderFrame();
    if (dom.hudAz) dom.hudAz.textContent = pad3(az) + '°';
  };

  /* ─────────── background gradient + floor ─────────── */
  function buildBackdrop() {
    const c = mkCanvas(512, 512), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(256, 220, 20, 256, 240, 380);
    g.addColorStop(0, '#131925');
    g.addColorStop(0.42, '#0b0e16');
    g.addColorStop(0.78, '#06070b');
    g.addColorStop(1, '#040508');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
    const tx = new THREE.CanvasTexture(c);
    tx.encoding = THREE.sRGBEncoding;
    STUDIO_BG = tx;
    scene.background = tx;
  }

  function buildStage() {
    // large faded stone floor
    const fc = mkCanvas(512, 512), fx = fc.getContext('2d');
    const fg = fx.createRadialGradient(256, 256, 30, 256, 256, 256);
    fg.addColorStop(0, 'rgba(24,26,33,1)');
    fg.addColorStop(0.30, 'rgba(17,19,25,0.94)');
    fg.addColorStop(0.55, 'rgba(10,11,15,0.72)');
    fg.addColorStop(0.82, 'rgba(6,7,10,0.22)');
    fg.addColorStop(1, 'rgba(6,7,10,0)');
    fx.fillStyle = fg; fx.fillRect(0, 0, 512, 512);
    // concentric etched rings
    fx.strokeStyle = 'rgba(120,126,140,0.10)';
    for (let i = 0; i < 4; i++) { fx.lineWidth = 1; fx.beginPath(); fx.arc(256, 256, 78 + i * 44, 0, TAU); fx.stroke(); }
    const ftx = new THREE.CanvasTexture(fc);
    ftx.encoding = THREE.sRGBEncoding;
    const floorMat = new THREE.MeshStandardMaterial({
      map: ftx, transparent: true, roughness: 0.74, metalness: 0.42, envMapIntensity: 0.55, depthWrite: false
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(7.5, 72), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.002;
    floor.receiveShadow = true;
    floor.name = 'STAGE_Floor';
    scene.add(floor);

    // dais disc
    const daisMat = new THREE.MeshStandardMaterial({ color: 0x0f1116, roughness: 0.50, metalness: 0.6, envMapIntensity: 0.7 });
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.215, 0.07, 96), daisMat);
    dais.position.y = -0.036;
    dais.receiveShadow = true; dais.castShadow = true;
    scene.add(dais);
    // top inset plate
    const plate = new THREE.Mesh(new THREE.CircleGeometry(0.98, 72), new THREE.MeshStandardMaterial({ color: 0x13161d, roughness: 0.44, metalness: 0.65, envMapIntensity: 0.6 }));
    plate.rotation.x = -Math.PI / 2; plate.position.y = 0.0005; plate.receiveShadow = true;
    scene.add(plate);
    // brass ring + glow ring
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x8f6f3e, roughness: 0.34, metalness: 1.0, envMapIntensity: 1.1 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.125, 0.013, 8, 96), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.0015;
    scene.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.985, 0.008, 6, 96), ringMat);
    ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.0015;
    scene.add(ring2);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(1.055, 0.0035, 6, 96), new THREE.MeshBasicMaterial({ color: 0xff7a3d, transparent: true, opacity: 0.55, toneMapped: false }));
    glow.rotation.x = Math.PI / 2; glow.position.y = 0.002;
    scene.add(glow);
  }

  function buildLights() {
    const key = new THREE.DirectionalLight(0xfff1e2, 2.15);
    key.position.set(-2.5, 4.2, 3.4);
    key.castShadow = true;
    key.shadow.mapSize.set(MOBILE_TIER ? 1024 : 2048, MOBILE_TIER ? 1024 : 2048);
    key.shadow.camera.left = -1.5; key.shadow.camera.right = 1.5;
    key.shadow.camera.top = 2.5; key.shadow.camera.bottom = -0.5;
    key.shadow.camera.near = 0.5; key.shadow.camera.far = 12;
    key.shadow.bias = -0.00022; key.shadow.normalBias = 0.0075; key.shadow.radius = 2.6;
    scene.add(key);
    scene.add(key.target);
    const fill = new THREE.DirectionalLight(0x9fb4e0, 0.42);
    fill.position.set(3.8, 1.8, 2.4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xff9a60, 1.45);
    rim.position.set(2.6, 2.8, -3.4);
    scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0x9ab4e8, 0.75);
    rim2.position.set(-3.0, 2.2, -3.0);
    rim2.visible = !MOBILE_TIER; scene.add(rim2);
    const hemi = new THREE.HemisphereLight(0x4a5a78, 0x140f0c, 0.28);
    scene.add(hemi);
    const face = new THREE.DirectionalLight(0xffe6d2, 0.32);
    face.position.set(0.4, 1.9, 3.0);
    face.visible = !MOBILE_TIER; scene.add(face);
    if (MOBILE_TIER) { rim.intensity *= 1.15; key.intensity *= 1.05; }
    /* v5.0 — dungeon torch: pre-allocated once so toggling the env never recompiles shaders (intensity 0 in studio mode) */
    const torch = new THREE.PointLight(0xff8a3d, 0, 7.5, 2);
    torch.position.set(-1.35, 1.7, 1.7);
    scene.add(torch);
    /* v4.3 — kit brazier warmth (always allocated, intensity 0 outside kit mode) */
    const kitTorch = new THREE.PointLight(0xff9048, 0, 12.0, 2);
    kitTorch.position.set(2.95, 1.8, 1.15);
    scene.add(kitTorch);
    [key, fill, rim, rim2, hemi, face].forEach(function (l) { l.userData.base = l.intensity; });
    return { key: key, fill: fill, rim: rim, rim2: rim2, hemi: hemi, face: face, torch: torch, kitTorch: kitTorch };
  }

  /* ─────────── skeleton helper overlay ─────────── */
  let skelHelper = null;
  function buildSkeletonHelper(rig) {
    const group = new THREE.Group();
    group.name = 'SkeletonHelper';
    const pairs = [];
    let curRig = rig;
    const sockDefs = rig.sockets || CHAR.SOCKETS_BY_CLASS.warrior;
    CHAR.JOINTS.forEach(function (d) { if (d[1]) pairs.push([d[1], d[0]]); });
    sockDefs.forEach(function (s) { pairs.push([s.joint, 'SOCKET_' + s.name]); });
    const posArr = new Float32Array(pairs.length * 6);
    const lgeo = new THREE.BufferGeometry();
    lgeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ color: 0xffb27a, depthTest: false, transparent: true, opacity: 0.9 }));
    lines.frustumCulled = false;
    lines.renderOrder = 998;
    group.add(lines);
    const jointMat = new THREE.MeshBasicMaterial({ color: 0xff7a3d, depthTest: false, transparent: true, opacity: 0.95 });
    const sockMat = new THREE.MeshBasicMaterial({ color: 0x6fb6ff, depthTest: false, transparent: true, opacity: 0.95 });
    const jGeo = new THREE.SphereGeometry(0.017, 8, 6);
    const sGeo = new THREE.OctahedronGeometry(0.03, 0);
    const markers = [];
    CHAR.JOINTS.forEach(function (d) {
      const m = new THREE.Mesh(jGeo, jointMat);
      m.renderOrder = 999;
      group.add(m);
      markers.push({ mesh: m, node: d[0], sock: false });
    });
    sockDefs.forEach(function (s) {
      const m = new THREE.Mesh(sGeo, sockMat);
      m.renderOrder = 999;
      group.add(m);
      markers.push({ mesh: m, node: 'SOCKET_' + s.name, sock: true });
    });
    const v = new THREE.Vector3();
    group.userData.setRig = function (newRig) { curRig = newRig; };
    group.userData.update = function () {
      for (let i = 0; i < pairs.length; i++) {
        curRig.nodes[pairs[i][0]].getWorldPosition(v);
        posArr[i * 6] = v.x; posArr[i * 6 + 1] = v.y; posArr[i * 6 + 2] = v.z;
        curRig.nodes[pairs[i][1]].getWorldPosition(v);
        posArr[i * 6 + 3] = v.x; posArr[i * 6 + 4] = v.y; posArr[i * 6 + 5] = v.z;
      }
      lgeo.attributes.position.needsUpdate = true;
      for (let i = 0; i < markers.length; i++) {
        curRig.nodes[markers[i].node].getWorldPosition(v);
        markers[i].mesh.position.copy(v);
      }
    };
    group.visible = false;
    scene.add(group);
    return group;
  }

  /* ─────────── app state holders ─────────── */
  let rig = null, slash = null, helper = null, burst = null;
  let KITDATA = null;
  function activeRig() { const R = RIGS[state.cls]; return R ? (state.lod ? R.lod : R.full) : null; }
  function activeStats() { const R = RIGS[state.cls]; return R ? (state.lod ? R.statsLod : R.statsFull) : null; }
  function activeMeshList() { const R = RIGS[state.cls]; return R ? (state.lod ? R.meshLod : R.meshFull) : []; }
  function refreshActive() {
    const R = RIGS[state.cls];
    if (!R) return;
    CHAR.SOCKETS = CHAR.SOCKETS_BY_CLASS[state.cls] || CHAR.SOCKETS_BY_CLASS[ANIM.baseClass(state.cls)];
    CHAR.stats = activeStats();
    CHAR.meshList = activeMeshList();
    rig = activeRig();
    rig.root.visible = true;
    if (!rig._items) rig._items = {};
    applyEquip(rig, state.cls);
    if (helper) { helper.userData.setRig(rig); if (helper.visible) helper.userData.update(); }
  }

  /* ─────────── v4.3 — mode switch [캐릭터] ↔ [스탠다드 키트] ─────────── */
  const CAM_LIM = { char: { min: 1.6, max: 8.0 }, kit: { min: 0.7, max: 36.0 } };
  function applyKitFocus() {
    if (!KITDATA) return;
    const id = state.kitFocus || 'all';
    for (let i = 0; i < KITDATA.items.length; i++) {
      const it = KITDATA.items[i];
      it.obj.visible = (id === 'all') || it.id === id;
    }
  }
  function setKitCamera() {
    if (!KITDATA) return;
    const id = state.kitFocus || 'all';
    let f = { x: 0.25, y: 1.95, z: -0.55, az: -8, el: 13, dist: 18.4 };
    if (id !== 'all') {
      const it = KITDATA.items.filter(function (x) { return x.id === id; })[0];
      if (it && it.focus) f = it.focus;
    }
    const az = f.az * DEG, el = f.el * DEG;
    controls.target.set(f.x, f.y, f.z);
    camera.position.set(f.x + Math.sin(az) * Math.cos(el) * f.dist, f.y + Math.sin(el) * f.dist, f.z + Math.cos(az) * Math.cos(el) * f.dist);
    camera.lookAt(controls.target);
    controls.update();
    if (dom.hudAz) dom.hudAz.textContent = pad3(f.az) + '°';
  }
  function kitFocus(id) {
    state.kitFocus = id || 'all';
    applyKitFocus();
    document.querySelectorAll('.kit-btn').forEach(function (b) { b.classList.toggle('on', b.dataset.kit === state.kitFocus); });
    if (state.mode === 'kit') { setKitCamera(); renderFrame(); }
    refreshKitUI();
    return state.kitFocus;
  }
  function syncModeUI() {
    document.querySelectorAll('.mode-btn').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === state.mode); });
  }
  function setMode(mode) {
    mode = mode === 'kit' ? 'kit' : 'char';
    state.mode = mode;
    const isKit = mode === 'kit';
    document.body.classList.toggle('kitmode', isKit);
    for (const k in RIGS) { if (RIGS[k].full && RIGS[k].full.root) RIGS[k].full.root.visible = false; if (RIGS[k].lod && RIGS[k].lod.root) RIGS[k].lod.root.visible = false; }
    if (helper) helper.visible = false;
    if (slash) slash.visible = false;
    if (burst) burst.visible = false;
    if (KITDATA) KITDATA.root.visible = isKit;
    if (LIGHTS) LIGHTS.kitTorch.intensity = isKit ? 1.9 : 0;
    controls.minDistance = isKit ? CAM_LIM.kit.min : CAM_LIM.char.min;
    controls.maxDistance = isKit ? CAM_LIM.kit.max : CAM_LIM.char.max;
    if (isKit) {
      RIMU.value = 0.05;
      applyKitFocus();
      setKitCamera();
      refreshKitUI();
    } else {
      RIMU.value = ENVS.mode === 'dungeon' ? 0.13 : 0.07;
      if (RIGS[state.cls]) {
        RIGS[state.cls].full.root.visible = !state.lod;
        RIGS[state.cls].lod.root.visible = state.lod;
      }
      refreshActive();
      applyPose();
      refreshUI();
      setCamera(18, 8, 5.0, 0.99);
    }
    syncModeUI();
    renderFrame();
    return state.mode;
  }

  /* ─────────── v4.2 — 5-socket real-time equipment swap ─────────── */
  function attachItem(R, cls, sockName, itemId) {
    const key = sockName + '|' + itemId;
    if (R._items[key]) return R._items[key];
    const def = ITEMS.byId[itemId];
    if (!def) return null;
    const sockDef = (R.sockets || CHAR.SOCKETS_BY_CLASS[cls] || []).filter(function (s) { return s.name === sockName; })[0] || { name: sockName };
    const res = ITEMS.buildGroup(def, sockName, cls, materialSet, R.JW);
    const g = res.group;
    const base = ANIM.baseClass(cls);
    const restW = sockDef.worldQuat ? CHAR.worldQuatFor(sockDef.worldQuat, base) : new THREE.Quaternion();
    const itemFrame = (def.frames && def.frames[sockName]) || def.frame || null;
    const target = itemFrame ? CHAR.worldQuatFor(itemFrame, base) : new THREE.Quaternion();
    g.quaternion.copy(restW.clone().invert()).multiply(target);
    if (cls.charAt(0) === 'f') g.scale.setScalar(def.slotKind === 'helmet' ? 0.94 : (def.slotKind === 'pauldron' ? 0.90 : 0.97));
    R.nodes[sockName].add(g);
    R._items[key] = g;
    return g;
  }
  function applyEquip(R, cls) {
    if (!R || !R.nodes) return;
    for (let i = 0; i < ITEMS.SOCKETS.length; i++) {
      const sockName = ITEMS.SOCKETS[i];
      const node = R.nodes[sockName];
      if (!node) continue;
      const choice = state.equip[sockName] || '';
      for (let c = 0; c < node.children.length; c++) {
        const ch = node.children[c];
        if (ch.isMesh && ch.name.indexOf('M_') === 0) ch.visible = (choice === '');
        else if (ch.userData && ch.userData.itemGroup) ch.visible = false;
      }
      if (choice && choice !== 'none') {
        const g = attachItem(R, cls, sockName, choice);
        if (g) g.visible = true;
      }
    }
  }
  function syncEquipUI() {
    for (let i = 0; i < ITEMS.SOCKETS.length; i++) {
      const s = ITEMS.SOCKETS[i];
      const sel = $('eq-' + s);
      if (sel) sel.value = state.equip[s] || '';
    }
    const c = $('eq-count');
    if (c) {
      let n = 0;
      for (let i = 0; i < ITEMS.SOCKETS.length; i++) { const v = state.equip[ITEMS.SOCKETS[i]]; if (v && v !== 'none') n++; }
      c.textContent = n + '/5';
      const bl = $('bl-status');
      if (bl && /장비 \d+\/5/.test(bl.textContent)) bl.textContent = bl.textContent.replace(/장비 \d+\/5/, '장비 ' + n + '/5');
    }
  }
  function setEquip(sockName, val) {
    if (ITEMS.SOCKETS.indexOf(sockName) < 0) return;
    val = val || '';
    if (val !== '' && val !== 'none' && !ITEMS.byId[val]) return;
    state.equip[sockName] = val;
    if (rig) applyEquip(rig, state.cls);
    syncEquipUI();
    applyPose();
    renderFrame();
    if (V4.onEquipChange) V4.onEquipChange(sockName, val);
  }
  function buildEquipUI() {
    for (let i = 0; i < ITEMS.SOCKETS.length; i++) {
      const sockName = ITEMS.SOCKETS[i];
      const sel = $('eq-' + sockName);
      if (!sel) continue;
      sel.innerHTML = '';
      const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '클래스 기본 장비';
      sel.appendChild(o0);
      const list = ITEMS.slotsFor(sockName);
      for (let k = 0; k < list.length; k++) {
        const d = list[k];
        const o = document.createElement('option'); o.value = d.id;
        o.textContent = (d.rarity === '전설' ? '★ ' : '◆ ') + d.kr + ' · ' + d.rarity;
        o.style.color = ITEMS.rarityColor(d.rarity);
        sel.appendChild(o);
      }
      const on = document.createElement('option'); on.value = 'none'; on.textContent = '비움 (탈착)';
      sel.appendChild(on);
      (function (sn) { sel.addEventListener('change', function () { setEquip(sn, sel.value); }); })(sockName);
    }
    syncEquipUI();
  }
  const dom = {
    hudAz: $('hud-az'), hudAnim: $('hud-animname'), hudAnimT: $('hud-animt'),
    stTris: $('st-tris'), stVerts: $('st-verts'), stJoints: $('st-joints'), stSockets: $('st-sockets'), stMaps: $('st-maps'),
    sexBtns: Array.prototype.slice.call(document.querySelectorAll('.sex-btn'))
  };
  function pad3(n) { n = ((Math.round(n) % 360) + 360) % 360; return ('00' + n).slice(-3); }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }

  function setCamera(azDeg, elDeg, dist, targetY) {
    const az = azDeg * DEG, el = elDeg * DEG;
    const ty = targetY === undefined ? 1.02 : targetY;
    controls.target.set(0, ty, 0);
    camera.position.set(Math.sin(az) * Math.cos(el) * dist, ty + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
    camera.lookAt(controls.target);
    controls.update();
    if (dom.hudAz) dom.hudAz.textContent = pad3(azDeg) + '°';
  }
  function currentAz() {
    return Math.round(Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z) / DEG);
  }

  /* v5.0 — Cape secondary motion: 3-bone spring chain driven by chest velocity (inertia) on top of the keyframed sway */
  const CAPE = { on: true, rig: null, prev: new THREE.Vector3(), has: false, a: [0, 0, 0], av: [0, 0, 0], b: [0, 0, 0], bv: [0, 0, 0], dt: 0, tmp: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler() };
  function capeReset() { CAPE.has = false; for (let i = 0; i < 3; i++) { CAPE.a[i] = CAPE.av[i] = CAPE.b[i] = CAPE.bv[i] = 0; } }
  function capeStep() {
    if (!CAPE.on || !rig || !rig.nodes.Cape_0) return;
    if (CAPE.rig !== rig) { CAPE.rig = rig; capeReset(); }
    const dt = Math.min(CAPE.dt, 0.05);
    if (dt > 0) {
      rig.nodes.Chest.getWorldPosition(CAPE.tmp);
      if (CAPE.has) {
        const vx = (CAPE.tmp.x - CAPE.prev.x) / dt, vy = (CAPE.tmp.y - CAPE.prev.y) / dt, vz = (CAPE.tmp.z - CAPE.prev.z) / dt;
        const sp = Math.hypot(vx, vz);
        for (let i = 0; i < 3; i++) {
          const w = 1 + i * 0.55;
          const tp = Math.max(-0.5, Math.min(0.8, vz * 0.30 * w - vy * 0.10 * w)) + Math.sin(state.t * 1.9 + i * 0.8) * 0.02 * (1 + sp);
          const tr = Math.max(-0.4, Math.min(0.4, -vx * 0.22 * w));
          CAPE.av[i] += ((tp - CAPE.a[i]) * 70 - CAPE.av[i] * 7.5) * dt; CAPE.a[i] += CAPE.av[i] * dt;
          CAPE.bv[i] += ((tr - CAPE.b[i]) * 70 - CAPE.bv[i] * 7.5) * dt; CAPE.b[i] += CAPE.bv[i] * dt;
        }
      }
      CAPE.prev.copy(CAPE.tmp); CAPE.has = true;
    }
    for (let i = 0; i < 3; i++) {
      const bn = rig.nodes['Cape_' + i];
      CAPE.e.set(CAPE.a[i], 0, CAPE.b[i]);
      bn.quaternion.multiply(CAPE.q.setFromEuler(CAPE.e));
    }
  }
  V4.setCape = function (on) { CAPE.on = !!on; capeReset(); };

  function applyPose() {
    if (!rig) return 0;
    const dur = ANIM.durFor(state.cls)[state.anim];
    const lt = ((state.t % dur) + dur) % dur;
    ANIM.apply(rig, state.anim, lt, state.cls);
    capeStep();
    if (state.mode === 'kit') {
      if (slash) slash.visible = false;
      if (burst) burst.visible = false;
      if (helper && helper.visible) helper.userData.update();
      return lt;
    }
    if (state.anim === 'attack') {
      if (VFX) VFX.update(slash, { rig: rig, cls: state.cls, attackT: lt / dur, dur: dur, camera: camera, playing: true });
      else ANIM.updateSlash(slash, lt / dur, true, state.cls);
      if (ANIM.baseClass(state.cls) === 'mage') { burst.userData.cam = camera; ANIM.updateBurst(burst, rig, lt / dur, true); }
      else burst.visible = false;
    } else { if (VFX) VFX.hide(slash); else slash.visible = false; burst.visible = false; }
    if (helper && helper.visible) helper.userData.update();
    return lt;
  }
  function renderFrame() {
    applyPose();
    if (VFX && VFX.isActive(slash)) VFX.Bloom.renderToScreen(renderer, scene, camera);
    else renderer.render(scene, camera);
  }

  /* ─────────── UI: skeleton tree, stats, textures, parts list ─────────── */
  function buildTree() {
    const tree = $('tree');
    tree.innerHTML = '';
    const sockDefs = CHAR.SOCKETS_BY_CLASS[state.cls] || CHAR.SOCKETS;
    const depth = {};
    CHAR.JOINTS.forEach(function (d) { depth[d[0]] = d[1] ? depth[d[1]] + 1 : 0; });
    const order = [];
    function visit(name) {
      order.push(name);
      CHAR.JOINTS.forEach(function (d) { if (d[1] === name) visit(d[0]); });
    }
    visit('Root');
    order.forEach(function (name) {
      const d = depth[name];
      const def = CHAR.JOINTS.filter(function (x) { return x[0] === name; })[0];
      const line = document.createElement('div');
      line.className = 'j';
      line.innerHTML = '<span class="br">' + (d > 0 ? '│ '.repeat(d - 1) + '├─' : '') + '</span><span class="dot"></span><span class="nm">' + name + '</span>' +
        (def[3] ? '<span class="kr">rest rot</span>' : '');
      tree.appendChild(line);
      sockDefs.forEach(function (s) {
        if (s.joint === name) {
          const l2 = document.createElement('div');
          l2.className = 'j sock';
          l2.innerHTML = '<span class="br">' + '│ '.repeat(d) + '├─' + '</span><span class="dot"></span><span class="nm">' + s.name + '</span><span class="kr">' + s.kr + '</span>';
          tree.appendChild(l2);
        }
      });
    });
  }

  function buildTexGrid() {
    const grid = $('tex-grid');
    grid.innerHTML = '';
    const cells = [];
    TexLib.order.forEach(function (k) {
      const t = T[k];
      const cell = document.createElement('div');
      cell.className = 'tex-cell';
      const cvA = copyScaled(t.albedo, 108, 108);
      const cvN = copyScaled(t.normal, 108, 108);
      const cvO = copyScaled(t.orm, 108, 108);
      [cvA, cvN, cvO].forEach(function (cv, i) {
        cv.style.position = 'absolute'; cv.style.inset = '0'; cv.style.width = '100%'; cv.style.height = '100%';
        cv.style.display = i === 0 ? 'block' : 'none';
        cv.dataset.ch = ['albedo', 'normal', 'orm'][i];
        cell.appendChild(cv);
      });
      const lab = document.createElement('div');
      lab.className = 'lab'; lab.textContent = t.label + ' ' + t.size;
      cell.appendChild(lab);
      grid.appendChild(cell);
      cells.push(cell);
    });
    const tabs = $('tex-tabs');
    tabs.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        tabs.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        const ch = b.dataset.ch;
        $('sec-texch').textContent = ch.toUpperCase();
        cells.forEach(function (cell) {
          cell.querySelectorAll('canvas').forEach(function (cv) { cv.style.display = cv.dataset.ch === ch ? 'block' : 'none'; });
        });
      });
    });
  }

  function refreshUI() {
    const R = RIGS[state.cls];
    if (!R) return;
    buildTree();
    const st = activeStats();
    dom.stTris.textContent = fmt(st.tris);
    dom.stVerts.textContent = fmt(st.verts);
    dom.stJoints.textContent = String(CHAR.JOINTS.length);
    dom.stSockets.textContent = String(CHAR.SOCKETS.length);
    dom.stMaps.textContent = String(TexLib.order.length * 3) + ' MAPS';
    $('sg-tris').textContent = fmt(st.tris);
    $('sg-verts').textContent = fmt(st.verts);
    $('sg-mesh').textContent = fmt(st.meshes);
    $('sg-parts').textContent = fmt(st.partGeoms);
    $('sg-joints').textContent = String(CHAR.JOINTS.length);
    $('sg-socks').textContent = String(CHAR.SOCKETS.length);
    $('sg-tex').textContent = TexLib.order.length + ' SETS · 1024²/512²';
    $('sp-count').textContent = st.meshes + ' MESHES · ' + st.partGeoms + ' PARTS';
    $('sec-joints').textContent = CHAR.JOINTS.length + ' JOINTS · ' + CHAR.SOCKETS.length + ' SOCKETS';

    // parts list (merged meshes)
    const plist = $('parts-list');
    plist.innerHTML = '';
    const list = CHAR.meshList.slice().sort(function (a, b) { return b.tris - a.tris; });
    $('sec-plist').textContent = list.length + ' MESHES';
    list.slice(0, 40).forEach(function (m) {
      const row = document.createElement('div');
      row.className = 'pr';
      row.innerHTML = '<span>' + m.node + ' · ' + m.mat + '</span><span>' + fmt(m.tris) + ' tris</span>';
      row.title = m.parts.join(', ');
      plist.appendChild(row);
    });
    if (list.length > 40) {
      const more = document.createElement('div');
      more.className = 'pr';
      more.innerHTML = '<span>… +' + (list.length - 40) + ' more</span><span></span>';
      plist.appendChild(more);
    }
    // class + LOD buttons
    document.querySelectorAll('.cls-btn').forEach(function (b) { b.classList.toggle('on', b.dataset.cls === ANIM.baseClass(state.cls)); });
    if (dom.sexBtns) dom.sexBtns.forEach(function (b) { b.classList.toggle('on', b.dataset.sex === (state.cls.charAt(0) === 'f' ? 'female' : 'male')); });
    syncEquipUI();
    const lodBtn = $('btn-lod');
    if (lodBtn) {
      lodBtn.classList.toggle('on', state.lod);
      lodBtn.textContent = state.lod ? '경량 LOD ON' : '경량 LOD OFF';
    }
    const C = CHAR.CLASSES[state.cls];
    const tag = $('hud-cls');
    if (tag) tag.innerHTML = C.kr + ' <span>· ' + C.en + '</span>';
    const q = $('hud-quality');
    if (q) q.textContent = state.lod ? 'LOD · ' + fmt(R.statsLod.tris) : 'FULL · ' + fmt(R.statsFull.tris);
    setBlStatus(C.kr + ' · ' + (state.lod ? 'LOD ' : '') + fmt(st.tris) + ' tris · ' + st.meshes + ' meshes · ' + C.tag + ' · 장비 ' + equipCount() + '/5');
  }
  function equipCount() {
    let n = 0;
    for (let i = 0; i < ITEMS.SOCKETS.length; i++) { const v = state.equip[ITEMS.SOCKETS[i]]; if (v && v !== 'none') n++; }
    return n;
  }

  /* ─────────── v4.3 — standard kit UI · material code presets ─────────── */
  const CODE_PRESETS = {
    STEEL_BLADE: [{ label: '기본 은강철' }, { label: '빙청 강철', patch: { color: 0xa9d2f2, tint: [0.55, 0.85, 1.0], aniso: 1.05, rim: 0.8 } }, { label: '흑강철', patch: { color: 0x9aa2b4, tint: [0.70, 0.78, 0.95], aniso: 0.85, rim: 0.9 } }],
    DARK_IRON: [{ label: '기본 흑철' }, { label: '녹슨 흑철', patch: { color: 0xb08a6a, tint: [0.95, 0.72, 0.50] } }, { label: '심연 흑철', patch: { color: 0x8e92b8, tint: [0.55, 0.62, 1.0], rim: 0.6 } }],
    GOLD_TRIM: [{ label: '기본 황금' }, { label: '로즈 골드', patch: { color: 0xffb08a, tint: [1.0, 0.72, 0.55] } }, { label: '고대 청동', patch: { color: 0xcfb26a, env: 1.25, roughMul: 0.95 } }],
    WET_COBBLE: [{ label: '기본 젖은 자갈' }, { label: '빗물 자갈', patch: { color: 0xc4d6ea, env: 0.95 } }, { label: '이끼 낀 자갈', patch: { color: 0xbfe0b0 } }],
    ANCIENT_STONE: [{ label: '기본 석재' }, { label: '달빛 석재', patch: { color: 0xbcc8e0 } }, { label: '흑암 석재', patch: { color: 0x8a8e9a } }],
    PINE_WOOD: [{ label: '기본 송목' }, { label: '생송 원목', patch: { color: 0xe8c89a } }, { label: '그을린 송목', patch: { color: 0x9a8a7e } }],
    RUNE_GLOW: [{ label: '기본 룬(청)' }, { label: '화염 룬', patch: { emissive: 0xff8a3d, color: 0xffc48a, tint: [1.0, 0.72, 0.45] } }, { label: '고대 금빛 룬', patch: { emissive: 0xffd36a, color: 0xffe0a0 } }],
    MOSS: [{ label: '기본 이끼' }, { label: '깊은 숲 이끼', patch: { color: 0x9fc87a } }, { label: '가을 이끼', patch: { color: 0xd8c070 } }]
  };
  function cycleCode(code) {
    if (!STD || !STD.codes[code]) return null;
    const list = CODE_PRESETS[code] || [{ label: '기본' }];
    const cur = state.codePreset[code] || 0;
    const next = (cur + 1) % list.length;
    state.codePreset[code] = next;
    STD.codes[code] = JSON.parse(JSON.stringify(STD.ORIG[code]));
    const p = list[next].patch;
    if (p) for (const k in p) STD.codes[code][k] = p[k];
    const n = STD.apply(code);
    buildCodeButtons();
    if (state.mode === 'kit') refreshKitUI();
    renderFrame();
    return { code: code, preset: list[next].label, updated: n };
  }
  function resetCodes() {
    if (!STD) return 0;
    for (let i = 0; i < STD.CODE_ORDER.length; i++) { STD.restore(STD.CODE_ORDER[i]); state.codePreset[STD.CODE_ORDER[i]] = 0; }
    buildCodeButtons(); if (state.mode === 'kit') refreshKitUI(); renderFrame();
    return STD.CODE_ORDER.length;
  }
  function buildCodeButtons() {
    const wrap = $('code-btns');
    if (!wrap || !STD) return;
    if (!wrap.children.length) {
      STD.CODE_ORDER.forEach(function (code) {
        const row = document.createElement('button');
        row.className = 'code-row'; row.dataset.code = code;
        row.innerHTML = '<i class="sw"></i><span class="cd">' + code + '</span><span class="ko">' + STD.codes[code].ko + '</span><b class="ct"></b>';
        row.addEventListener('click', function () { cycleCode(code); });
        wrap.appendChild(row);
      });
    }
    STD.CODE_ORDER.forEach(function (code) {
      const row = wrap.querySelector('.code-row[data-code="' + code + '"]');
      if (!row) return;
      const cfg = STD.codes[code];
      const sw = row.querySelector('.sw'); if (sw) sw.style.background = '#' + ('000000' + cfg.color.toString(16)).slice(-6);
      const ko = row.querySelector('.ko'); if (ko) ko.textContent = (CODE_PRESETS[code] && state.codePreset[code]) ? CODE_PRESETS[code][state.codePreset[code]].label : cfg.ko;
      let cnt = 0; for (const k in STD.bindings) if (STD.bindings[k].code === code) cnt++;
      const ct = row.querySelector('.ct'); if (ct) ct.textContent = cnt;
      row.classList.toggle('alt', !!state.codePreset[code]);
    });
  }
  function refreshKitUI() {
    if (!KITDATA) return;
    const id = state.kitFocus || 'all';
    const list = KITDATA.items.filter(function (x) { return id === 'all' || x.id === id; });
    const tris = list.reduce(function (a, x) { return a + x.tris; }, 0);
    const verts = list.reduce(function (a, x) { return a + x.verts; }, 0);
    dom.stTris.textContent = fmt(tris);
    dom.stVerts.textContent = fmt(verts);
    dom.stJoints.textContent = id === 'all' ? String(KITDATA.items.length) : '1';
    dom.stSockets.textContent = KITDATA.stats.grassInstances + ' TI';
    dom.stMaps.textContent = String(TexLib.order.length * 3) + ' MAPS';
    const tag = $('hud-cls'); if (tag) tag.innerHTML = '스탠다드 키트 <span>· STANDARD KIT</span>';
    const q = $('hud-quality'); if (q) q.textContent = (id === 'all' ? 'ALL' : id.toUpperCase()) + ' · ' + fmt(tris) + ' tris';
    const set = function (k, v) { const el = $(k); if (el) el.textContent = v; };
    set('sg-tris', fmt(tris)); set('sg-verts', fmt(verts)); set('sg-mesh', String(KITDATA.stats.items)); set('sg-parts', String(KITDATA.items.length));
    set('sg-joints', String(KITDATA.stats.grassInstances)); set('sg-socks', String(STD.CODE_ORDER.length)); set('sg-tex', TexLib.order.length + ' SETS · ' + STD.CODE_ORDER.length + ' STD CODES');
    const klist = $('kit-list');
    if (klist) {
      klist.innerHTML = '';
      KITDATA.items.forEach(function (it) {
        const row = document.createElement('div'); row.className = 'pr' + (it.id === id ? ' sel' : '');
        row.innerHTML = '<span>' + it.kr + ' · ' + it.en + '</span><span>' + fmt(it.tris) + ' tris</span>';
        row.title = it.desc; klist.appendChild(row);
      });
    }
    const sm = smoothSummary();
    set('kit-smooth', sm.enabled ? ('Taubin ' + sm.passes + '패스 · 임계 ' + sm.angleThresholdDeg + '° · 이동 ' + fmt(sm.movedVerts) + ' · 하드 엣지 분할 ' + fmt(sm.splitVerts)) : 'OFF (?smooth=0)');
    const anisoOn = !/[?&]aniso=0/.test(location.search);
    set('kit-aniso', (anisoOn ? 'ON' : 'OFF (?aniso=0)') + ' · 금속 스페큘러 밴드 + 프레넬 림 · shadow bias -0.00022 / normalBias 0.0075');
    const windBtn = $('btn-kit-wind'); if (windBtn) { windBtn.classList.toggle('on', state.windOn); windBtn.textContent = state.windOn ? '바람 ON' : '바람 OFF'; }
    setBlStatus('스탠다드 키트 · ' + KITDATA.stats.items + ' 모듈 · ' + fmt(KITDATA.stats.tris) + ' tris · 풀 인스턴스 ' + KITDATA.stats.grassInstances + ' · STD 재질 코드 ' + STD.CODE_ORDER.length + '종');
  }

  /* ─────────── UI wiring ─────────── */
  function setAnim(name) {
    if (!ANIM.durations[name]) return;
    state.anim = name;
    state.t = 0;
    document.querySelectorAll('.anim-btn').forEach(function (b) { b.classList.toggle('on', b.dataset.anim === name); });
    dom.hudAnim.textContent = name.toUpperCase();
  }
  function setPlaying(b) {
    state.playing = b;
    const btn = $('btn-play');
    if (btn) btn.textContent = b ? '❚❚ 일시정지' : '▶ 재생';
  }
  function setClass(cls) {
    if (!RIGS[cls] || !RIGS[cls].full) return;
    for (const k in RIGS) { RIGS[k].full.root.visible = false; RIGS[k].lod.root.visible = false; }
    state.cls = cls;
    state.gender = (CHAR.CLASSES[cls] && CHAR.CLASSES[cls].female) ? 'female' : 'male';
    RIGS[cls].full.root.visible = !state.lod;
    RIGS[cls].lod.root.visible = state.lod;
    refreshActive();
    state.t = 0;
    capeReset();
    refreshUI();
    applyPose();
    renderFrame();
  }
  function setGender(g) {
    state.gender = g === 'female' ? 'female' : 'male';
    const base = ANIM.baseClass(state.cls);
    const target = (state.gender === 'female' ? 'f' : '') + base;
    if (RIGS[target]) setClass(target);
  }
  function setLOD(on) {
    on = !!on;
    if (on !== state.lod) {
      state.lod = on;
      for (const k in RIGS) { RIGS[k].full.root.visible = false; RIGS[k].lod.root.visible = false; }
      RIGS[state.cls].full.root.visible = !state.lod;
      RIGS[state.cls].lod.root.visible = state.lod;
    }
    refreshActive();
    refreshUI();
    applyPose();
    renderFrame();
  }
  function wireUI() {
    document.querySelectorAll('.cam-btn').forEach(function (b) {
      b.addEventListener('click', function () { setCamera(parseFloat(b.dataset.az), parseFloat(b.dataset.el), 4.35, 1.02); });
    });
    document.querySelectorAll('.anim-btn').forEach(function (b) {
      b.addEventListener('click', function () { setAnim(b.dataset.anim); setPlaying(true); });
    });
    $('btn-play').addEventListener('click', function () { setPlaying(!state.playing); });
    $('btn-step').addEventListener('click', function () { setPlaying(false); state.t += 0.05; renderFrame(); });
    $('speed').addEventListener('input', function (e) {
      state.speed = parseFloat(e.target.value);
      $('speedv').textContent = state.speed.toFixed(2) + '×';
    });
    $('btn-bones').addEventListener('click', function () {
      state.bones = !state.bones;
      helper.visible = state.bones;
      $('btn-bones').classList.toggle('on', state.bones);
    });
    $('btn-wire').addEventListener('click', function () {
      state.wire = !state.wire;
      for (const k in materialSet) {
        const m = materialSet[k];
        if (m && 'wireframe' in m) { m.wireframe = state.wire; m.needsUpdate = true; }
      }
      $('btn-wire').classList.toggle('on', state.wire);
    });
    $('btn-rotate').addEventListener('click', function () {
      state.rotate = !state.rotate;
      controls.autoRotate = state.rotate;
      $('btn-rotate').classList.toggle('on', state.rotate);
    });
    document.querySelectorAll('.cls-btn').forEach(function (b) {
      b.addEventListener('click', function () { setClass((state.gender === 'female' ? 'f' : '') + b.dataset.cls); });
    });
    dom.sexBtns.forEach(function (b) {
      b.addEventListener('click', function () { setGender(b.dataset.sex); });
    });
    const lodBtn = $('btn-lod');
    if (lodBtn) lodBtn.addEventListener('click', function () { setLOD(!state.lod); });
    const envBtn = $('btn-env');
    if (envBtn) envBtn.addEventListener('click', function () { setEnvMode(ENVS.mode === 'dungeon' ? 'studio' : 'dungeon'); });
    document.querySelectorAll('.mode-btn').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.dataset.mode); });
    });
    document.querySelectorAll('.kit-btn').forEach(function (b) {
      b.addEventListener('click', function () { kitFocus(b.dataset.kit); });
    });
    const cr = $('btn-code-reset'); if (cr) cr.addEventListener('click', function () { resetCodes(); });
    const kw = $('btn-kit-wind'); if (kw) kw.addEventListener('click', function () { state.windOn = !state.windOn; if (KIT) KIT.wind.amp.value = state.windOn ? 1.0 : 0.0; refreshKitUI(); });
    $('btn-glb').addEventListener('click', function () {
      downloadGLB();
    });
    $('btn-png').addEventListener('click', function () {
      renderFrame();
      const a = document.createElement('a');
      a.download = 'dark-salt-v4-' + state.cls + (state.lod ? '-lod' : '') + '.png';
      a.href = canvas.toDataURL('image/png');
      a.click();
    });
    // keyboard
    window.addEventListener('keydown', function (e) {
      if (e.key === 'm') { setMode(state.mode === 'kit' ? 'char' : 'kit'); return; }
      if (state.mode === 'kit') {
        const K = ['all', 'wall', 'gate', 'brazier', 'rock', 'pine', 'grass'];
        if (e.key >= '1' && e.key <= '7') { kitFocus(K[+e.key - 1]); return; }
        if (e.key === ' ') { e.preventDefault(); setPlaying(!state.playing); }
        return;
      }
      if (e.key === '1') setAnim('idle');
      else if (e.key === '2') setAnim('run');
      else if (e.key === '3') setAnim('attack');
      else if (e.key === 'q') setClass((state.gender === 'female' ? 'f' : '') + 'warrior');
      else if (e.key === 'w') setClass((state.gender === 'female' ? 'f' : '') + 'archer');
      else if (e.key === 'e') setClass((state.gender === 'female' ? 'f' : '') + 'mage');
      else if (e.key === 'r') setClass((state.gender === 'female' ? 'f' : '') + 'assassin');
      else if (e.key === 'g') setGender(state.gender === 'female' ? 'male' : 'female');
      else if (e.key === 'l') setLOD(!state.lod);
      else if (e.key === 'd') setEnvMode(ENVS.mode === 'dungeon' ? 'studio' : 'dungeon');
      else if (e.key === ' ') { e.preventDefault(); setPlaying(!state.playing); }
    });
    window.addEventListener('resize', onResize);
  }
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(DPR.cur);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function downloadGLB() {
    V4.exportGLB().then(function (res) {
      const bin = atob(res.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'model/gltf-binary' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'dark-salt-v4-' + state.cls + (state.lod ? '-lod' : '') + '.glb';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      setBlStatus('GLB 내보내기 완료 · ' + (res.bytes / 1024 / 1024).toFixed(2) + ' MB · ' + fmt(res.tris) + ' tris');
    }).catch(function (err) {
      setBlStatus('GLB 내보내기 실패: ' + err);
    });
  }
  function setBlStatus(txt) { const el = $('bl-status'); if (el) el.textContent = txt; }

  /* ─────────── main loop ─────────── */
  function tick() {
    requestAnimationFrame(tick);
    if (!state.ready) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - state.lastNow) / 1000));
    state.lastNow = now;
    if (state.playing) state.t += dt * state.speed;
    /* v5.0 — dungeon torch flicker */
    if (LIGHTS && ENVS.mode === 'dungeon') {
      const tt = now * 0.001;
      LIGHTS.torch.intensity = 2.3 + Math.sin(tt * 11.3) * 0.18 + Math.sin(tt * 23.7 + 1.3) * 0.10 + Math.sin(tt * 5.1) * 0.12;
    }
    /* v4.3 — kit wind · brazier flame flicker · rune pulse */
    if (KIT && state.windOn) KIT.wind.t.value += dt * (0.65 + state.speed * 0.45);
    if (KITDATA && state.mode === 'kit') {
      const tt = now * 0.001;
      if (LIGHTS) LIGHTS.kitTorch.intensity = 1.85 + Math.sin(tt * 9.7) * 0.22 + Math.sin(tt * 21.3 + 1.2) * 0.12;
      const br = KITDATA.items.filter(function (x) { return x.id === 'brazier'; })[0];
      if (br && br.obj.visible && br.obj.userData.flames) {
        const fl = br.obj.userData.flames;
        for (let i = 0; i < fl.length; i++) {
          const m = fl[i];
          if (m.userData.flame && m.userData.flame) {
            const s = m.userData.baseScale * (0.88 + 0.14 * Math.sin(tt * 13.0 + m.userData.phase) + 0.06 * Math.sin(tt * 29.0 + m.userData.phase * 2.3));
            m.scale.set(s * (0.92 + 0.10 * Math.sin(tt * 17.0 + m.userData.phase)), s * (0.92 + 0.22 * Math.sin(tt * 11.0 + m.userData.phase)), s * (0.92 + 0.10 * Math.cos(tt * 15.0 + m.userData.phase)));
            m.rotation.y = tt * 1.6 + m.userData.phase;
          } else if (m.userData.flameCore) {
            m.scale.set(1.0 + 0.08 * Math.sin(tt * 15.0), 1.0 + 0.14 * Math.sin(tt * 12.0 + 0.7), 1.0 + 0.08 * Math.cos(tt * 16.0));
          }
        }
        if (br.obj.userData.halo) br.obj.userData.halo.scale.setScalar(1.0 + 0.06 * Math.sin(tt * 8.0));
      }
      if (KITDATA.mats && KITDATA.mats.rune) {
        const base = (STD ? STD.codes.RUNE_GLOW.emissiveIntensity : 2.6);
        KITDATA.mats.rune.emissiveIntensity = base * (0.84 + 0.16 * Math.sin(tt * 2.3));
      }
    }
    CAPE.dt = state.playing ? dt * state.speed : 0;
    const lt = applyPose();
    CAPE.dt = 0;
    controls.update();
    dom.hudAz.textContent = pad3(currentAz()) + '°';
    dom.hudAnimT.textContent = lt.toFixed(2);
    /* v4.2 — item aura pulse + spinning rune / halo rings */
    const tsec = now / 1000;
    if (materialSet) {
      for (const k in materialSet) {
        const m = materialSet[k];
        if (m && m.userData && m.userData.baseOpacity !== undefined) m.opacity = m.userData.baseOpacity * (0.74 + 0.26 * Math.sin(tsec * 2.8));
      }
    }
    if (rig && rig._items) {
      for (const k in rig._items) {
        const g = rig._items[k];
        if (!g.visible) continue;
        const sp = g.userData.spinners;
        if (sp) for (let s = 0; s < sp.length; s++) sp[s].mesh.rotation.y += sp[s].speed * dt;
      }
    }
    /* while the clean capture mode is on, the interactive canvas is not re-rendered every frame
       (V4.capture renders explicitly) — saves SwiftShader GPU time/memory during capture batches */
    if (!document.body.classList.contains('clean')) {
      if (VFX && VFX.isActive(slash)) VFX.Bloom.renderToScreen(renderer, scene, camera);
      else renderer.render(scene, camera);
    }
  }

  /* ─────────── public API for capture / verification ─────────── */
  V4.setAnim = function (n) { setAnim(n); capeReset(); applyPose(); };
  V4.setTime = function (t) { state.t = t; state.playing = false; setPlaying(false); capeReset(); renderFrame(); };
  V4.perf = function () { return { dpr: DPR.cur, tier: V4.tier, env: ENVS.mode, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, skinned: CHAR.SKIN_BAKE }; };
  V4.setPlaying = setPlaying;
  V4.setSpeed = function (s) { state.speed = s; };
  V4.setCamera = setCamera;
  V4.setBones = function (b) { state.bones = !!b; if (helper) helper.visible = state.bones; const btn = $('btn-bones'); if (btn) btn.classList.toggle('on', state.bones); };
  V4.setClean = function (b) { document.body.classList.toggle('clean', !!b); };
  /* v4.2 — render-target capture: renders the scene into an offscreen MSAA target instead of resizing the
     WebGL canvas (repeated canvas resizes exhausted the SwiftShader context after ~10 shots).
     r147 applies ACES tone mapping to render targets but leaves the output linear, so we apply the sRGB OETF on readback. */
  const _srgbLUT = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    _srgbLUT[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
  }
  V4.capture = function (w, h, opts) {
    w = Math.round(w); h = Math.round(h);
    opts = opts || {};
    let rt = V4._capRT;
    if (!rt || rt.width !== w || rt.height !== h) {
      if (rt) rt.dispose();
      rt = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, stencilBuffer: false, depthBuffer: true });
      rt.samples = MOBILE_TIER ? 0 : 4;
      V4._capRT = rt;
    }
    const oldTarget = renderer.getRenderTarget();
    const oldAspect = camera.aspect;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    applyPose();
    let buf;
    if (VFX && VFX.isActive(slash)) {
      /* 검기 VFX 활성 순간: 경량 블룸 파이프라인으로 합성한 선형 RT를 읽는다 */
      VFX.viewportH = h;
      const outRT = VFX.Bloom.renderToRT(renderer, scene, camera, w, h);
      VFX.viewportH = null;
      buf = new Uint8Array(w * h * 4);
      renderer.readRenderTargetPixels(outRT, 0, 0, w, h, buf);
      renderer.setRenderTarget(oldTarget);
    } else {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      buf = new Uint8Array(w * h * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
      renderer.setRenderTarget(oldTarget);
    }
    // v4.2 — reuse ONE persistent 2D canvas for readback (fresh canvases per shot exhausted SwiftShader's memory after ~10 captures)
    let cv = V4._capCanvas2D;
    if (!cv) { cv = V4._capCanvas2D = document.createElement('canvas'); }
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const raw = !!opts.linear;
    for (let y = 0; y < h; y++) {
      const sy = h - 1 - y;
      for (let x = 0; x < w; x++) {
        const si = (sy * w + x) * 4, di = (y * w + x) * 4;
        if (raw) { d[di] = buf[si]; d[di + 1] = buf[si + 1]; d[di + 2] = buf[si + 2]; }
        else { d[di] = _srgbLUT[buf[si]]; d[di + 1] = _srgbLUT[buf[si + 1]]; d[di + 2] = _srgbLUT[buf[si + 2]]; }
        d[di + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    renderer.setRenderTarget(oldTarget);
    camera.aspect = oldAspect; camera.updateProjectionMatrix();
    renderFrame();
    return cv.toDataURL('image/png');
  };
  V4._captureCanvasLegacy = function (w, h) {
    const oldW = canvas.clientWidth || window.innerWidth, oldH = canvas.clientHeight || window.innerHeight;
    const oldRatio = renderer.getPixelRatio();
    const oldAspect = camera.aspect;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyPose();
    renderer.render(scene, camera);
    const url = canvas.toDataURL('image/png');
    renderer.setPixelRatio(oldRatio);
    renderer.setSize(oldW, oldH, false);
    camera.aspect = oldAspect;
    camera.updateProjectionMatrix();
    // restore display size via CSS
    canvas.style.width = '100%'; canvas.style.height = '100%';
    renderFrame();
    return url;
  };
  V4.setClass = function (c) { setClass(c); };
  V4.setLOD = function (b) { setLOD(b); };
  V4.setGender = function (g) { setGender(g); };
  V4.setEquip = function (sock, val) { setEquip(sock, val); };
  V4.setEquipBulk = function (map) {
    for (const k in map) { if (ITEMS.SOCKETS.indexOf(k) >= 0) state.equip[k] = map[k] || ''; }
    if (rig) applyEquip(rig, state.cls);
    syncEquipUI();
    applyPose();
    renderFrame();
  };
  V4.getEquip = function () { return JSON.parse(JSON.stringify(state.equip)); };
  V4.getItems = function () { return ITEMS.manifest(); };
  V4.getEquipInfo = function () {
    const out = { cls: state.cls, lod: state.lod, sockets: {} };
    if (rig) {
      for (let i = 0; i < ITEMS.SOCKETS.length; i++) {
        const s = ITEMS.SOCKETS[i]; const node = rig.nodes[s];
        let defVis = 0, itemVis = null, itemTris = 0;
        node.children.forEach(function (ch) {
          if (ch.isMesh && ch.name.indexOf('M_') === 0 && ch.visible) defVis++;
          if (ch.userData && ch.userData.itemGroup && ch.visible) { itemVis = ch.userData.itemId; itemTris = ch.userData.stats ? ch.userData.stats.tris : 0; }
        });
        out.sockets[s] = { choice: state.equip[s] || '', defaultMeshesVisible: defVis, visibleItem: itemVis, itemTris: itemTris, attached: Object.keys(rig._items || {}).length };
      }
    }
    return out;
  };
  V4.getState = function () { return { cls: state.cls, lod: state.lod, anim: state.anim, t: state.t }; };
  V4.exportGLB = function () {
    return new Promise(function (resolve, reject) {
      try {
        const r0 = activeRig(), st0 = activeStats();
        const hVis = helper ? helper.visible : false;
        if (helper) helper.visible = false;
        if (slash) slash.visible = false;
        if (burst) burst.visible = false;
        // reset to rest pose so the exported GLB is in bind/rest stance
        ANIM.apply(r0, 'rest', 0, state.cls);
        r0.root.updateMatrixWorld(true);
        // v4.2 — bake Idle / Run / Attack into standard THREE.AnimationClip tracks embedded in the GLB
        const clips = ANIM.bakeClips ? ANIM.bakeClips(r0, state.cls) : [];
        const clipMeta = clips.map(function (c) { return { name: c.name, duration: c.duration, tracks: c.tracks.length, samples: c.userData ? c.userData.samples : 0 }; });
        const exporter = new THREE.GLTFExporter();
        exporter.parse(r0.root, function (buf) {
          const bytes = new Uint8Array(buf);
          let bin = '';
          const chunk = 0x8000;
          for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(bytes.length, i + chunk)));
          }
          V4._glb = buf;
          if (helper) helper.visible = hVis;
          applyPose();
          const out = { base64: btoa(bin), bytes: bytes.length, cls: state.cls, lod: state.lod, tris: st0.tris, verts: st0.verts, meshes: st0.meshes, animations: clipMeta };
          V4._glbMeta = { cls: out.cls, lod: out.lod, tris: out.tris, verts: out.verts, meshes: out.meshes, bytes: out.bytes, animations: clipMeta };
          resolve(out);
        }, function (err) { if (helper) helper.visible = hVis; reject(err); }, { binary: true, onlyVisible: true, animations: clips });
      } catch (e) { reject(e); }
    });
  };
  V4.getStats = function () {
    const perClass = {};
    for (const k in RIGS) perClass[k] = { full: RIGS[k].statsFull.tris, lod: RIGS[k].statsLod.tris, fullVerts: RIGS[k].statsFull.verts, lodVerts: RIGS[k].statsLod.verts, fullMeshes: RIGS[k].statsFull.meshes, lodMeshes: RIGS[k].statsLod.meshes, fullParts: RIGS[k].statsFull.partGeoms, lodParts: RIGS[k].statsLod.partGeoms };
    return { 'class': state.cls, lod: state.lod, stats: activeStats(), perClass: perClass, joints: CHAR.JOINTS.length, sockets: CHAR.SOCKETS.length, textures: TexLib.order.map(function (k) { return { key: k, size: T[k].size }; }) };
  };
  V4.getTextureData = function (key, channel) {
    if (!T[key]) return null;
    return T[key][channel].toDataURL('image/png');
  };
  V4.state = state;
  window.__CHAR = CHAR;
  V4._getRig = function () { return rig; }; V4._getScene = function () { return scene; }; V4._materials = function () { return materialSet; };

  /* ─────────── boot sequence ─────────── */
  async function boot() {
    try {
      setLoad(4, '자체 프로시저럴 PBR 텍스처 생성 중…');
      await sleep(30);
      const keys = TexLib.order.slice();
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const p0 = 5 + Math.round(38 * i / keys.length);
        setLoad(p0, 'PBR 텍스처 ' + (i + 1) + '/' + keys.length + ' — ' + k + ' (Albedo·Normal·ORM)');
        await sleep(10);
        T[k] = TexLib[k]();
        setLoad(5 + Math.round(38 * (i + 1) / keys.length), 'PBR 텍스처 ' + (i + 1) + '/' + keys.length + ' 완료 — ' + k);
        await sleep(0);
      }
      setLoad(48, '재질 · PMREM 환경맵 · 3점 조명 구성…');
      await sleep(20);
      const M = buildMaterials();
      ENVS.studio = buildEnv();
      scene.environment = ENVS.studio;
      buildBackdrop();
      buildStage();
      LIGHTS = buildLights();

      setLoad(58, '남녀 8직업 공통 23관절 스켈레톤 · 직업별 소켓 5 생성…');
      await sleep(20);
      const classes = CHAR.ALL_CLASSES || CHAR.CLASS_ORDER;
      for (let ci = 0; ci < classes.length; ci++) {
        const cls = classes[ci];
        const C = CHAR.CLASSES[cls];
        setLoad(58 + Math.round(28 * ci / classes.length), C.kr + ' (' + C.en + ') — 자체 파츠 조형 · Lathe · Loft · Thick-Patch · Extrude…');
        await sleep(10);
        // full detail
        geoqReset();
        const rF = CHAR.buildRig(cls);
        const pF = CHAR.buildParts(rF, cls);
        const sF = CHAR.assemble(rF, pF, M);
        const mF = CHAR.meshList.slice();
        // lightweight LOD (8,000–15,000 tris target)
        geoqLod(GEO_LOD[cls]);
        const rL = CHAR.buildRig(cls);
        const pL = CHAR.buildParts(rL, cls);
        const sL = CHAR.assemble(rL, pL, M);
        const mL = CHAR.meshList.slice();
        geoqReset();
        rF.root.visible = false; rL.root.visible = false;
        scene.add(rF.root); scene.add(rL.root);
        RIGS[cls] = { full: rF, lod: rL, statsFull: sF, statsLod: sL, meshFull: mF, meshLod: mL };
        setLoad(58 + Math.round(28 * (ci + 1) / classes.length), C.kr + ' 완료 — 풀 ' + fmt(sF.tris) + ' tris · LOD ' + fmt(sL.tris) + ' tris');
        await sleep(0);
      }
      setLoad(88, '3D 슬래시 VFX · 스켈레톤 헬퍼 구성…');
      await sleep(10);
      slash = VFX ? VFX.makeSlash() : ANIM.makeSlash();
      scene.add(slash);
      burst = ANIM.makeBurst();
      scene.add(burst);
      helper = buildSkeletonHelper(RIGS.warrior.full);
      setLoad(91, '스탠다드 키트 — 4m 성벽 · 고딕 아치 · 화로 · 이끼 바위 · 소나무 · 풀덤불 조립…');
      await sleep(10);
      if (KIT) {
        KITDATA = KIT.build({ pbr: pbrFactory, M: M });
        KITDATA.root.visible = false;
        scene.add(KITDATA.root);
      }
      setLoad(92, 'UI · 파츠 인스펙터 구성…');
      await sleep(20);
      buildTexGrid();
      buildEquipUI();
      buildCodeButtons();
      refreshActive();
      refreshUI();
      wireUI();
      syncModeUI();
      document.body.classList.remove('kitmode');

      // initial camera & pose
      setCamera(18, 8, 5.0, 0.99);
      state.lastNow = performance.now();
      state.ready = true;
      applyPose();
      renderer.render(scene, camera);
      tick();
      const totF = (CHAR.ALL_CLASSES || CHAR.CLASS_ORDER).reduce(function (a, k) { return a + RIGS[k].statsFull.tris; }, 0);
      const totL = (CHAR.ALL_CLASSES || CHAR.CLASS_ORDER).reduce(function (a, k) { return a + RIGS[k].statsLod.tris; }, 0);
      setLoad(100, '완료 · 남녀 8직업 23관절 + 5소켓 · 풀 ' + fmt(totF) + ' tris · LOD ' + fmt(totL) + ' tris · PBR ' + TexLib.order.length + ' 세트');
      setBlStatus('남녀 8직업 파츠 조립 완료 · 풀 ' + fmt(totF) + ' tris · 장비 13종 · GLB 애니메이션 클립');
      await sleep(120);
      loadMask.classList.add('hide');
      V4.ready = true;
      V4.stats = CHAR.stats;
      if (window.__v4OnReady) window.__v4OnReady();
    } catch (e) {
      fail(e);
    }
  }

  boot();
})();
