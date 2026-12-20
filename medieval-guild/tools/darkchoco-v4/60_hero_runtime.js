/* ══════════ 60_hero_runtime ══════════ */
/* 다크초코 3D 엔진 v4.3 히어로 런타임 — 《다크 솔트》 본편(src/dungeon3d.js · three r169 ES 모듈)용.
   엔진 50_app.js의 재질(patchORM)·PMREM 환경·리그 조립·5소켓 장비·검기 VFX 구동부를
   r169 셰이더 청크(lights_fragment_begin의 RE_Direct 시그니처, v*MapUv)에 맞춰 이식했다.
   · 텍스처(TexLib 19세트)는 실제로 쓰는 재질만 지연 생성한다 (heroTex).
   · Device Tier: 본편 DEVICE_TIER(mobile)를 setHeroTier()로 받아 TQ(1024→512)·블룸 경량에 반영.
   · 모든 GPU 자원은 소유 단위(리그 지오메트리·장비 그룹·검기 VFX·전역 재질/텍스처/PMREM)로
     추적되어 클래스 교체·엔진 dispose()에서 정확히 1회 해제된다. */

/* per-class LOD quality tuning — v4.3 경량 LOD(8,000–15,000 tris/캐릭터) */
const HERO_GEO_LOD = {
  warrior: { seg: 0.41, patch: 0.37, rad: 0.46 },
  archer: { seg: 0.45, patch: 0.38, rad: 0.46 },
  mage: { seg: 0.50, patch: 0.46, rad: 0.50 },
  assassin: { seg: 0.50, patch: 0.46, rad: 0.50 },
  fwarrior: { seg: 0.37, patch: 0.33, rad: 0.43 },
  farcher: { seg: 0.41, patch: 0.34, rad: 0.42 },
  fmage: { seg: 0.47, patch: 0.43, rad: 0.47 },
  fassassin: { seg: 0.46, patch: 0.41, rad: 0.46 }
};
if (CHAR.FEMALE_ORDER) CHAR.FEMALE_ORDER.forEach(function (fk) { if (!HERO_GEO_LOD[fk]) HERO_GEO_LOD[fk] = HERO_GEO_LOD[CHAR.FEMALE_DEFS[fk].base]; });

/* ─────────── 전역 GPU 자원 캐시(프로세스 1회 생성 · disposeHeroAssets에서 전부 해제) ─────────── */
const HERO_T = {};          /* TexLib 캔버스 세트 key → { albedo, normal, orm } (CPU 캔버스) */
const HERO_TEX = {};        /* texKey → { map, normalMap, orm } THREE.CanvasTexture */
const HERO_MAT = {};        /* 재질 key → THREE.Material */
let HERO_MAX_ANISO = 4;
let HERO_ENV = null;        /* PMREM 환경 텍스처 (금속 반사용) */
let HERO_ENV_RT = null;
let HERO_ENV_FAILED = false;
let HERO_DISPOSED_COUNT = 0;

/* ─────────── 지연 텍스처 ─────────── */
function heroTex(key) {
  if (!HERO_T[key]) {
    if (typeof TexLib[key] !== 'function') throw new Error('hero tex missing: ' + key);
    HERO_T[key] = TexLib[key]();
  }
  return HERO_T[key];
}

function heroTexFromCanvas(c, srgb) {
  const tx = new THREE.CanvasTexture(c);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.anisotropy = HERO_MAX_ANISO;
  if (THREE.SRGBColorSpace !== undefined) tx.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  else tx.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
  tx.userData.mimeType = 'image/jpeg';
  tx.needsUpdate = true;
  return tx;
}

function heroMaps(texKey) {
  if (HERO_TEX[texKey]) return HERO_TEX[texKey];
  const t = heroTex(texKey);
  HERO_TEX[texKey] = {
    map: heroTexFromCanvas(t.albedo, true),
    normalMap: heroTexFromCanvas(t.normal, false),
    orm: heroTexFromCanvas(t.orm, false)
  };
  return HERO_TEX[texKey];
}

/* ─────────── PMREM 환경 (엔진 buildEnv 스튜디오 패널 → 금속 이방성 반사) ─────────── */
function heroEnsureEnv(renderer) {
  if (HERO_ENV || HERO_ENV_FAILED) return HERO_ENV;
  try {
    const prevTarget = renderer.getRenderTarget ? renderer.getRenderTarget() : null;
    const pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    const es = new THREE.Scene();
    es.background = new THREE.Color(0x0a0c12);
    const panel = function (color, intensity, w, h, pos, look) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide
      }));
      m.position.set(pos[0], pos[1], pos[2]);
      m.lookAt(look ? look[0] : 0, look ? look[1] : 0, look ? look[2] : 0);
      es.add(m);
      return m;
    };
    panel(0xfff0e0, 2.6, 3.4, 3.4, [-3.0, 4.4, 3.4]);
    panel(0xc8d6ee, 1.15, 2.0, 3.4, [4.6, 1.6, 1.8]);
    panel(0xff8a55, 1.35, 1.0, 2.6, [-2.6, 2.4, -4.4]);
    panel(0xc8d8f4, 1.30, 1.3, 2.8, [3.2, 2.6, -4.0]);
    panel(0xffffff, 1.05, 3.6, 0.9, [0, 6.2, 0.4]);
    panel(0x3a2a1c, 0.6, 6.0, 6.0, [0, -1.4, 0], [0, 0, 0]);
    HERO_ENV_RT = pm.fromScene(es, 0.035);
    HERO_ENV = HERO_ENV_RT.texture;
    pm.dispose();
    es.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    if (renderer.setRenderTarget) renderer.setRenderTarget(prevTarget || null);
  } catch (e) {
    HERO_ENV_FAILED = true;
    HERO_ENV = null;
  }
  return HERO_ENV;
}

/* ─────────── v4.3 patchORM — r169 청크 어댑터 (이방성 금속 밴드 · 프레넬 림 · 피부 SSS · 이끼/습기) ─────────── */
const HERO_RIMU = { value: 0.10 };
const HERO_AO_CHUNK = [
  'float ambientOcclusion = ( ormT.r - 1.0 ) * aoMapIntensity + 1.0;',
  'reflectedLight.indirectDiffuse *= ambientOcclusion;',
  '#if defined( USE_ENVMAP ) && defined( STANDARD )',
  '  float dotNVao = saturate( dot( geometryNormal, geometryViewDir ) );',
  '  reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNVao, ambientOcclusion, material.roughness );',
  '#endif'].join('\n');
const HERO_RIM_CHUNK = 'totalEmissiveRadiance += vec3( 0.55, 0.70, 1.0 ) * uRim * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );';
const HERO_MOSS_COLOR_CHUNK = [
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
const HERO_ORM_CHUNK = [
  'vec4 ormT = vec4( 1.0 );',
  '#ifdef USE_ROUGHNESSMAP',
  '  ormT = texture2D( roughnessMap, vRoughnessMapUv );',
  '#endif',
  'float roughnessFactor = roughness * ormT.g;',
  'roughnessFactor = mix( roughnessFactor, 0.16, kitWetMask * 0.85 );',
  'roughnessFactor = mix( roughnessFactor, 0.97, kitMossMask * 0.85 );'
].join('\n');
const HERO_METAL_CHUNK = [
  '#ifdef USE_METALNESSMAP',
  '  ormT.b *= texture2D( metalnessMap, vMetalnessMapUv ).b;',
  '#endif',
  'float metalnessFactor = metalness * ormT.b * ( 1.0 - kitMossMask * 0.92 );'
].join('\n');
const HERO_FRAG_UNIFORMS = 'uniform float uRim; uniform float uAniso; uniform float uAnisoPow; uniform float uAnisoRim; uniform float uAnisoShift; uniform vec3 uAnisoTint; uniform float uMossY0; uniform float uMossY1; uniform float uMossAmt; uniform float uMossWet; uniform vec3 uMossColor; varying vec3 vKitPosW;\n';

/* r169 directional loop (geometryPosition / geometryNormal / geometryViewDir / geometryClearcoatNormal 시그니처) */
function heroApplyAniso(f) {
  const tag = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  const i0 = f.indexOf(tag);
  if (i0 < 0) return f;
  const iEnd = f.indexOf('#pragma unroll_loop_end', i0);
  if (iEnd < 0) return f;
  const block = f.slice(i0, iEnd);
  const call169 = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const pos = block.indexOf(call169);
  if (pos < 0) return f;
  const EXTRA = [
    call169,
    '{',
    '  vec3 aN = normalize( geometryNormal );',
    '  vec3 aV = geometryViewDir;',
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
  const nb = block.slice(0, pos) + EXTRA + block.slice(pos + call169.length);
  return f.slice(0, i0) + nb + f.slice(iEnd);
}
const HERO_LIGHTS_BEGIN = heroApplyAniso(THREE.ShaderChunk.lights_fragment_begin || '');
const HERO_ANISO_OK = HERO_LIGHTS_BEGIN !== (THREE.ShaderChunk.lights_fragment_begin || '');

function heroSssChunk() {
  const src = THREE.ShaderChunk.lights_physical_pars_fragment || '';
  const key = 'vec3 irradiance = dotNL * directLight.color;';
  if (src.indexOf(key) < 0) return src;
  return src.replace(key, key + '\n  float wrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + 0.5 ) / 1.5 );' +
    '\n  reflectedLight.directDiffuse += ( wrapNL - dotNL ) * directLight.color * vec3( 1.0, 0.30, 0.18 ) * BRDF_Lambert( material.diffuseColor );');
}

function heroPatchORM(mat) {
  if (!mat.userData._profileKey) {
    mat.userData._profileKey = 'base';
    mat.userData.U = STD.profileU['base'] || (STD.profileU['base'] = STD.makeProfileU());
  }
  mat.onBeforeCompile = function (sh) {
    const U = mat.userData.U;
    sh.uniforms.uRim = HERO_RIMU;
    for (const k in U) sh.uniforms[k] = U[k];
    sh.vertexShader = 'varying vec3 vKitPosW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKitPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    let f = sh.fragmentShader
      .replace('#include <color_fragment>', HERO_MOSS_COLOR_CHUNK)
      .replace('#include <roughnessmap_fragment>', HERO_ORM_CHUNK)
      .replace('#include <metalnessmap_fragment>', HERO_METAL_CHUNK)
      .replace('#include <aomap_fragment>', HERO_AO_CHUNK)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + HERO_RIM_CHUNK);
    if (mat.userData.sss) f = f.replace('#include <lights_physical_pars_fragment>', heroSssChunk());
    if (HERO_ANISO_OK) f = f.replace('#include <lights_fragment_begin>', HERO_LIGHTS_BEGIN);
    sh.fragmentShader = HERO_FRAG_UNIFORMS + f;
  };
  mat.customProgramCacheKey = function () { return 'dc43h-' + (mat.userData._profileKey || 'base') + (mat.userData.sss ? '-sss' : ''); };
  return mat;
}

/* ─────────── 재질 (50_app.buildMaterials 이식 — 지연 생성) ─────────── */
function heroPbr(texKey, opt) {
  opt = opt || {};
  const mp = heroMaps(texKey);
  return heroPatchORM(new THREE.MeshStandardMaterial({
    name: texKey + (opt.name ? '_' + opt.name : ''),
    map: mp.map,
    normalMap: mp.normalMap,
    aoMap: mp.orm, roughnessMap: mp.orm, metalnessMap: mp.orm,
    roughness: 1.0, metalness: 1.0,
    normalScale: new THREE.Vector2(opt.ns === undefined ? 1.0 : opt.ns, opt.ns === undefined ? 1.0 : opt.ns),
    aoMapIntensity: opt.ao === undefined ? 0.9 : opt.ao,
    envMapIntensity: opt.env === undefined ? 1.0 : opt.env,
    envMap: HERO_ENV || null,
    color: opt.color === undefined ? 0xffffff : opt.color,
    side: opt.side === undefined ? THREE.DoubleSide : opt.side
  }));
}
function heroGlowMat(color) { return new THREE.MeshBasicMaterial({ name: 'glow', color: color, toneMapped: false }); }
function heroHaloMat(color, op) {
  const m = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, toneMapped: false });
  m.userData.baseOpacity = op;
  return m;
}
function heroBasicMat(o) { return new THREE.MeshStandardMaterial(o); }

/* PBR 재질 정의 — [texKey, options, STD code, STD mult] */
const HERO_PBR_DEFS = {
  steel: ['steel', { env: 0.92, ns: 1.4 }, 'STEEL_BLADE'],
  brass: ['brass', { env: 1.1, ns: 1.0 }, 'GOLD_TRIM'],
  leather: ['leather', { env: 0.28, ns: 1.0 }],
  clothRed: ['clothRed', { env: 0.12, ns: 1.0 }],
  clothNavy: ['clothNavy', { env: 0.15, ns: 1.0 }],
  wood: ['wood', { env: 0.15, ns: 1.0 }, 'PINE_WOOD'],
  mail: ['mail', { env: 0.8, ns: 1.05 }, 'DARK_IRON', 0xc8ccd4],
  skin: ['skin', { env: 0.20, ns: 0.85 }],
  hair: ['hair', { env: 0.20, ns: 1.0 }],
  sole: ['leather', { env: 0.2, color: 0x5a544e, name: 'sole' }],
  clothGreen: ['clothGreen', { env: 0.14, ns: 1.05 }],
  clothArcane: ['clothArcane', { env: 0.20, ns: 1.0 }],
  clothBlack: ['clothBlack', { env: 0.10, ns: 1.0 }],
  linen: ['linen', { env: 0.10, ns: 1.0 }],
  leatherDark: ['leatherDark', { env: 0.30, ns: 1.0 }],
  steelDark: ['steelDark', { env: 0.95, ns: 1.35 }, 'DARK_IRON'],
  yew: ['yew', { env: 0.16, ns: 1.0 }, 'PINE_WOOD', 0xc8b48c],
  hairWhite: ['hairWhite', { env: 0.20, ns: 1.0 }],
  hairGrey: ['hairGrey', { env: 0.20, ns: 1.0 }],
  feather: ['linen', { env: 0.02, ns: 0.2, color: 0xf4eddc, name: 'fletch' }],
  gold: ['brass', { env: 1.45, ns: 1.0, color: 0xffd88a, name: 'gold' }, 'GOLD_TRIM'],
  obsidian: ['steelDark', { env: 1.0, ns: 1.25, color: 0x51447a, name: 'obsidian' }, 'DARK_IRON', 0x8a78c8],
  dragonScale: ['mail', { env: 0.72, ns: 1.15, color: 0x3f9c68, name: 'dragonScale' }],
  thornWood: ['wood', { env: 0.2, ns: 1.0, color: 0x93a574, name: 'thornWood' }, 'PINE_WOOD', 0x93a574],
  frostSteel: ['steel', { env: 1.15, ns: 1.25, color: 0xc6e8ff, name: 'frostSteel' }, 'STEEL_BLADE', 0xc6e8ff],
  stormSteel: ['steelDark', { env: 1.05, ns: 1.3, color: 0x9cc4f2, name: 'stormSteel' }, 'STEEL_BLADE', 0x9cc4f2]
};

function heroMaterial(key) {
  if (HERO_MAT[key]) return HERO_MAT[key];
  let m = null;
  const pdef = HERO_PBR_DEFS[key];
  if (pdef) {
    m = heroPbr(pdef[0], pdef[1]);
    if (pdef[2] && STD && STD.codes[pdef[2]]) STD.bind('M.' + key, m, pdef[2], pdef[3]);
    if (key === 'skin') m.userData.sss = true;
    HERO_MAT[key] = m;
    return m;
  }
  switch (key) {
    case 'dark': m = heroBasicMat({ name: 'dark', color: 0x08080a, roughness: 0.85, metalness: 0.15, side: THREE.DoubleSide }); break;
    case 'eyeWhite': m = heroBasicMat({ name: 'eyeWhite', color: 0x746a5c, roughness: 0.55, metalness: 0.0 }); break;
    case 'iris': m = heroBasicMat({ name: 'iris', color: 0x2a1b11, roughness: 0.22, metalness: 0.0 }); break;
    case 'string': m = heroBasicMat({ name: 'string', color: 0xc9bda2, roughness: 0.82, metalness: 0.0 }); break;
    case 'glint': m = new THREE.MeshBasicMaterial({ name: 'glint', color: 0xdfe6ee, toneMapped: false }); break;
    case 'darkSoft': m = heroBasicMat({ name: 'darkSoft', color: 0x15110e, roughness: 0.85, metalness: 0.0 }); break;
    case 'irisArcane': m = heroBasicMat({ name: 'irisArcane', color: 0x1a5f9c, emissive: 0x2aa0ff, emissiveIntensity: 0.62, roughness: 0.18, metalness: 0.0 }); break;
    case 'irisGreen': m = heroBasicMat({ name: 'irisGreen', color: 0x2c4a28, roughness: 0.20, metalness: 0.0 }); break;
    case 'arcaneCore': m = new THREE.MeshBasicMaterial({ name: 'arcaneCore', color: 0xd9f4ff, toneMapped: false }); break;
    case 'arcaneHalo': m = new THREE.MeshBasicMaterial({ name: 'arcaneHalo', color: 0x54b8ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, toneMapped: false }); m.userData.baseOpacity = 0.16; break;
    case 'arcane': {
      m = heroPbr('arcane', { env: 1.2, ns: 0.5 });
      m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 2.3;
      break;
    }
    case 'flameCore': m = heroGlowMat(0xff7a26); break;
    case 'flameHalo': m = heroHaloMat(0xff5416, 0.17); break;
    case 'frostCore': m = heroGlowMat(0xcff4ff); break;
    case 'frostHalo': m = heroHaloMat(0x5cc8ff, 0.16); break;
    case 'shadowCore': m = heroGlowMat(0xc07bff); break;
    case 'shadowHalo': m = heroHaloMat(0x7a2cff, 0.18); break;
    case 'stormCore': m = heroGlowMat(0xd6efff); break;
    case 'stormHalo': m = heroHaloMat(0x4a9dff, 0.18); break;
    case 'thornCore': m = heroGlowMat(0xa4ff70); break;
    case 'thornHalo': m = heroHaloMat(0x46e060, 0.16); break;
    case 'dragonCore': m = heroGlowMat(0x84ffb8); break;
    case 'dragonHalo': m = heroHaloMat(0x2ee58a, 0.15); break;
    case 'goldHalo': m = heroHaloMat(0xffc85a, 0.14); break;
    case 'runeOrb': m = heroBasicMat({ name: 'runeOrb', color: 0x2f6fd0, emissive: 0x56b8ff, emissiveIntensity: 1.25, roughness: 0.14, metalness: 0.1 }); break;
    case 'runeRing': m = heroBasicMat({ name: 'runeRing', color: 0x2a6c9c, emissive: 0x86dcff, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.55 }); break;
    case 'runeCrystal': m = heroGlowMat(0xaee8ff); break;
    case 'gemRed': m = heroBasicMat({ name: 'gemRed', color: 0x9c1a26, emissive: 0xff2d40, emissiveIntensity: 1.25, roughness: 0.15, metalness: 0.2 }); break;
    case 'gemGreen': m = heroBasicMat({ name: 'gemGreen', color: 0x1e8a4c, emissive: 0x2ad878, emissiveIntensity: 0.85, roughness: 0.15, metalness: 0.2 }); break;
    case 'gemPurple': m = heroBasicMat({ name: 'gemPurple', color: 0x5a2a9c, emissive: 0xb45cff, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.2 }); break;
    case 'lip': m = heroBasicMat({ name: 'lip', color: 0xb45a5c, roughness: 0.42, metalness: 0.0 }); m.userData.sss = true; break;
    case 'eyeWhiteF': m = heroBasicMat({ name: 'eyeWhiteF', color: 0xd6cfc3, roughness: 0.50, metalness: 0.0 }); break;
    default: m = null;
  }
  HERO_MAT[key] = m;
  return m;
}

/* 리그 조립이 재질을 key로 조회하는 지연 프록시 (CHAR.assemble · ITEMS.buildGroup 공용) */
const HERO_MAT_PROXY = new Proxy({}, {
  get: function (t, k) {
    if (typeof k !== 'string') return undefined;
    if (k in HERO_MAT) return HERO_MAT[k];
    if (!(k in HERO_PBR_DEFS) && ['dark', 'eyeWhite', 'iris', 'string', 'glint', 'darkSoft', 'irisArcane', 'irisGreen', 'arcaneCore', 'arcaneHalo', 'arcane', 'flameCore', 'flameHalo', 'frostCore', 'frostHalo', 'shadowCore', 'shadowHalo', 'stormCore', 'stormHalo', 'thornCore', 'thornHalo', 'dragonCore', 'dragonHalo', 'goldHalo', 'runeOrb', 'runeRing', 'runeCrystal', 'gemRed', 'gemGreen', 'gemPurple', 'lip', 'eyeWhiteF'].indexOf(k) < 0) return undefined;
    return heroMaterial(k);
  }
});

/* ─────────── 장비 소켓 장착 (50_app.attachItem / applyEquip 이식) ─────────── */
function heroAttachItem(rig, cls, sockName, itemId) {
  const key = sockName + '|' + itemId;
  if (!rig._items) rig._items = {};
  if (rig._items[key]) return rig._items[key];
  const def = ITEMS.byId[itemId];
  if (!def || def.slots.indexOf(sockName) < 0) return null;
  const sockDef = (rig.sockets || CHAR.SOCKETS_BY_CLASS[cls] || []).filter(function (s) { return s.name === sockName; })[0] || { name: sockName };
  const res = ITEMS.buildGroup(def, sockName, cls, HERO_MAT_PROXY, rig.JW);
  const g = res.group;
  const base = ANIM.baseClass(cls);
  const restW = sockDef.worldQuat ? CHAR.worldQuatFor(sockDef.worldQuat, base) : new THREE.Quaternion();
  const itemFrame = (def.frames && def.frames[sockName]) || def.frame || null;
  const target = itemFrame ? CHAR.worldQuatFor(itemFrame, base) : new THREE.Quaternion();
  g.quaternion.copy(restW.clone().invert()).multiply(target);
  if (cls.charAt(0) === 'f') g.scale.setScalar(def.slotKind === 'helmet' ? 0.94 : (def.slotKind === 'pauldron' ? 0.90 : 0.97));
  rig.nodes[sockName].add(g);
  rig._items[key] = g;
  heroSanitizeNormals(g);
  return g;
}
function heroApplyEquip(rig, cls, equip) {
  if (!rig || !rig.nodes) return;
  equip = equip || {};
  if (!rig._items) rig._items = {};
  for (let i = 0; i < ITEMS.SOCKETS.length; i++) {
    const sockName = ITEMS.SOCKETS[i];
    const node = rig.nodes[sockName];
    if (!node) continue;
    const choice = equip[sockName] || '';
    for (let c = 0; c < node.children.length; c++) {
      const ch = node.children[c];
      if (ch.isMesh && ch.name.indexOf('M_') === 0) ch.visible = (choice === '');
      else if (ch.userData && ch.userData.itemGroup) ch.visible = false;
    }
    if (choice && choice !== 'none') {
      const g = heroAttachItem(rig, cls, sockName, choice);
      if (g) g.visible = true;
    }
  }
}

/* ─────────── 길이 0 노멀 정리 (v4.3 지오메트리 85개) ───────────
 * 스무딩·병합 과정에서 생긴 0길이 노멀 정점은 프래그먼트 normalize(0)=NaN → HDR 반사광 RT에서
 * NaN 픽셀을 만들고, 본편 UnrealBloomPass 블러가 NaN을 화면 전체로 퍼뜨려 장면을 검게 만든다.
 * 해당 정점만 삼각형 면 노멀(또는 동일 위치 정상 노멀)로 메운다. 정점·삼각형 수는 변하지 않는다. */
function heroSanitizeNormals(root) {
  let fixed = 0;
  root.traverse(function (o) {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes) return;
    const g = o.geometry;
    const n = g.attributes.normal, p = g.attributes.position;
    if (!n || !p) return;
    const a = n.array, pa = p.array;
    const count = n.count;
    const idx = g.index ? g.index.array : null;
    const badIdx = [];
    for (let i = 0; i < count; i++) {
      const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
      if (!isFinite(x) || !isFinite(y) || !isFinite(z) || (x * x + y * y + z * z) < 0.04) badIdx.push(i);
    }
    if (!badIdx.length) return;
    const isBad = new Set(badIdx);
    const acc = new Map();
    const tryAcc = function (i0, i1, i2) {
      const ax = pa[i0 * 3], ay = pa[i0 * 3 + 1], az = pa[i0 * 3 + 2];
      const ux = pa[i1 * 3] - ax, uy = pa[i1 * 3 + 1] - ay, uz = pa[i1 * 3 + 2] - az;
      const vx = pa[i2 * 3] - ax, vy = pa[i2 * 3 + 1] - ay, vz = pa[i2 * 3 + 2] - az;
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const l = Math.hypot(fx, fy, fz);
      if (l < 1e-10) return;
      for (const vi of [i0, i1, i2]) {
        if (!isBad.has(vi)) continue;
        const e = acc.get(vi) || [0, 0, 0];
        e[0] += fx / l; e[1] += fy / l; e[2] += fz / l;
        acc.set(vi, e);
      }
    };
    if (idx) {
      for (let t = 0; t + 2 < idx.length; t += 3) {
        const i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
        if (isBad.has(i0) || isBad.has(i1) || isBad.has(i2)) tryAcc(i0, i1, i2);
      }
    } else {
      for (let t = 0; t + 2 < count; t += 3) {
        if (isBad.has(t) || isBad.has(t + 1) || isBad.has(t + 2)) tryAcc(t, t + 1, t + 2);
      }
    }
    for (const vi of badIdx) {
      let e = acc.get(vi);
      if (!e || (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]) < 1e-8) {
        e = null;
        const px = pa[vi * 3], py = pa[vi * 3 + 1], pz = pa[vi * 3 + 2];
        for (let j = 0; j < count; j++) {
          if (isBad.has(j)) continue;
          const dx = pa[j * 3] - px, dy = pa[j * 3 + 1] - py, dz = pa[j * 3 + 2] - pz;
          if (dx * dx + dy * dy + dz * dz < 1e-8) { e = [a[j * 3], a[j * 3 + 1], a[j * 3 + 2]]; break; }
        }
      }
      if (!e) e = [0, 1, 0];
      const l = Math.hypot(e[0], e[1], e[2]) || 1;
      a[vi * 3] = e[0] / l; a[vi * 3 + 1] = e[1] / l; a[vi * 3 + 2] = e[2] / l;
      fixed++;
    }
    n.needsUpdate = true;
  });
  return fixed;
}

function heroDisposeRig(rig) {
  if (!rig || !rig.root) return;
  const geos = new Set();
  rig.root.traverse(function (o) {
    if (o.isMesh && o.geometry) geos.add(o.geometry);
  });
  geos.forEach(function (g) { try { g.dispose(); } catch (e) { /* noop */ } });
  if (rig.root.parent) rig.root.parent.remove(rig.root);
  rig._items = {};
}

/* ─────────── 검기 VFX · 마법 버스트 (인스턴스 소유) ─────────── */
function heroDisposeVfx(group) {
  if (!group) return;
  const geos = new Set(), mats = new Set(), texs = new Set();
  group.traverse(function (o) {
    if (o.geometry) geos.add(o.geometry);
    const ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of ms) {
      if (!m) continue;
      mats.add(m);
      for (const k of ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) { const t = m[k]; if (t && t.isTexture) texs.add(t); }
    }
  });
  geos.forEach(function (g) { try { g.dispose(); } catch (e) { /* noop */ } });
  mats.forEach(function (m) { try { m.dispose(); } catch (e) { /* noop */ } });
  texs.forEach(function (t) { try { t.dispose(); } catch (e) { /* noop */ } });
  if (group.parent) group.parent.remove(group);
}

/* ─────────── 생성자: createHero3D(opts) ───────────
   opts: { renderer, scene, tier: 'mobile'|'desktop', camera? } */
function createHero3D(opts) {
  opts = opts || {};
  const renderer = opts.renderer || null;
  const scene = opts.scene || null;
  setHeroTier(opts.tier === 'mobile' || (opts.tier === undefined && MOBILE_TIER));
  if (renderer) {
    try { HERO_MAX_ANISO = renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? Math.min(MOBILE_TIER ? 4 : 8, renderer.capabilities.getMaxAnisotropy()) : 4; } catch (e) { HERO_MAX_ANISO = 4; }
    heroEnsureEnv(renderer);
  }

  const group = new THREE.Group();
  group.name = 'Hero3D_v43';

  const inst = {
    group: group,
    active: false,           /* 3D 리그가 붙어 있는지 */
    cls: null, gender: 'M', baseCls: 'warrior',
    rig: null, stats: null,
    anim: 'idle', animT: 0,
    attackOn: false, attackT: 0, attackDur: 0.60, attackClipDur: 1.05, attackKind: 'attack',
    equip: {},
    slash: null, burst: null,
    time: 0, texturesBuilt: [], buildMs: 0,
    lastMoving: false
  };

  function ensureVfx() {
    if (!inst.slash) {
      inst.slash = VFX.makeSlash();
      inst.slash.visible = false;
      if (scene) scene.add(inst.slash);
    }
    if (!inst.burst) {
      inst.burst = ANIM.makeBurst();
      inst.burst.visible = false;
      if (scene) scene.add(inst.burst);
    }
  }

  /* 현재 클래스·성별의 LOD 리그를 조립한다(이전 리그는 지오메트리까지 해제). */
  function setHeroClass(engineCls, gender) {
    engineCls = engineCls || 'warrior';
    if (gender === 'M' || gender === 'F') inst.gender = gender;
    const cls = (inst.gender === 'F' && CHAR.CLASSES['f' + engineCls]) || CHAR.CLASSES[engineCls] ? ((inst.gender === 'F' && CHAR.FEMALE_DEFS && CHAR.FEMALE_DEFS['f' + engineCls]) ? 'f' + engineCls : engineCls) : 'warrior';
    if (inst.rig && inst.cls === cls) return inst;
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
    if (inst.rig) {
      heroDisposeRig(inst.rig);
      inst.rig = null; inst.stats = null;
    }
    inst.cls = cls; inst.baseCls = ANIM.baseClass(cls);
    geoqReset();
    geoqLod(HERO_GEO_LOD[cls] || HERO_GEO_LOD.warrior);
    const rig = CHAR.buildRig(cls);
    const parts = CHAR.buildParts(rig, cls);
    geoqReset();
    const stats = CHAR.assemble(rig, parts, HERO_MAT_PROXY);
    rig.root.visible = true;
    rig._items = {};
    CHAR.SOCKETS = CHAR.SOCKETS_BY_CLASS[cls] || CHAR.SOCKETS_BY_CLASS[ANIM.baseClass(cls)];
    inst.rig = rig; inst.stats = stats;
    inst.active = true;
    inst.normalsFixed = heroSanitizeNormals(rig.root);
    group.add(rig.root);
    /* 클래스별 공격 클립 길이(v4.3 ANIM.DUR) */
    inst.attackClipDur = (ANIM.durFor(cls) && ANIM.durFor(cls).attack) || 1.05;
    inst.anim = 'idle'; inst.animT = 0; inst.attackOn = false; inst.attackT = 0;
    heroApplyEquip(rig, cls, inst.equip);
    ensureVfx();
    inst.buildMs = Math.round((((typeof performance !== 'undefined' && performance.now) ? performance.now() : 0) - t0) * 100) / 100;
    return inst;
  }

  /* 게임 장비(무기 종류·등급·투구 종류·전설) → v4.3 5소켓 장비 프리셋 매핑 */
  function equipMapFor(spec) {
    spec = spec || {};
    const cls = inst.baseCls;
    const weaponKind = spec.weaponKind || 'sword';
    const armorGrade = spec.armorGrade || 'common';
    const legendary = !!spec.legendary;
    const rare = armorGrade === 'rare';
    const map = { HelmetSocket: '', L_PauldronSocket: '', R_PauldronSocket: '', R_SwordSocket: '', L_ShieldSocket: '' };
    if (legendary) {
      if (cls === 'warrior') map.R_SwordSocket = 'flame_sword';
      else if (cls === 'archer') map.R_SwordSocket = 'frost_bow';
      else if (cls === 'mage') map.R_SwordSocket = 'rune_staff';
      else if (cls === 'assassin') { map.R_SwordSocket = 'shadow_daggers'; map.L_ShieldSocket = 'shadow_daggers'; }
    } else if (rare) {
      if (cls === 'warrior' && weaponKind === 'greatsword') map.R_SwordSocket = 'storm_spear';
    }
    if (cls === 'warrior') {
      if (legendary) { map.L_ShieldSocket = 'gold_kite_shield'; map.HelmetSocket = 'crown_helm'; }
      else if (rare) { map.L_ShieldSocket = 'thorn_round_shield'; }
    } else if (cls === 'assassin') {
      if (rare || legendary) map.HelmetSocket = 'hood_mask';
    } else if (cls === 'mage') {
      if (rare) map.HelmetSocket = 'frost_circlet';
    }
    if (legendary) {
      const pd = (cls === 'warrior' || cls === 'assassin') ? 'dragon_pauldron' : 'gold_pauldron';
      map.L_PauldronSocket = pd; map.R_PauldronSocket = pd;
    } else if (rare) {
      map.L_PauldronSocket = 'obsidian_pauldron'; map.R_PauldronSocket = 'obsidian_pauldron';
    }
    if (weaponKind === 'bow' && cls !== 'archer') map.R_SwordSocket = legendary ? 'frost_bow' : map.R_SwordSocket;
    if (weaponKind === 'staff' && cls !== 'mage') map.R_SwordSocket = legendary ? 'rune_staff' : map.R_SwordSocket;
    if (weaponKind === 'daggers' && cls !== 'assassin') { map.R_SwordSocket = legendary ? 'shadow_daggers' : map.R_SwordSocket; map.L_ShieldSocket = legendary ? 'shadow_daggers' : map.L_ShieldSocket; }
    return map;
  }

  function setEquip(spec) {
    const map = equipMapFor(spec);
    inst.equip = map;
    if (inst.rig) heroApplyEquip(inst.rig, inst.cls, map);
    return map;
  }

  /* 공격 모션 + 3D 검기 VFX 시작 (kind: attack|smash|whirl|dash|shot) */
  function triggerAttack(durSec, kind) {
    if (!inst.rig) return;
    ensureVfx();
    inst.attackOn = true;
    inst.attackT = 0;
    inst.attackKind = kind || 'attack';
    inst.attackDur = Math.max(0.28, Math.min(1.1, durSec || 0.58));
    inst.anim = 'attack';
  }

  /* 매 프레임 호출: 이동 여부·시간 진행·포즈(Idle/Run/Attack)·검기 VFX·망토 스프링 */
  const HERO_CAPE = { on: true, rig: null, prev: new THREE.Vector3(), has: false, a: [0, 0, 0], av: [0, 0, 0], b: [0, 0, 0], bv: [0, 0, 0], dt: 0, tmp: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler() };
  function capeReset() { HERO_CAPE.has = false; for (let i = 0; i < 3; i++) HERO_CAPE.a[i] = HERO_CAPE.av[i] = HERO_CAPE.b[i] = HERO_CAPE.bv[i] = 0; }
  function capeStep(rig, dt) {
    if (!HERO_CAPE.on || !rig || !rig.nodes.Cape_0) return;
    if (HERO_CAPE.rig !== rig) { HERO_CAPE.rig = rig; capeReset(); }
    const d = Math.min(dt, 0.05);
    if (d > 0) {
      rig.nodes.Chest.getWorldPosition(HERO_CAPE.tmp);
      // 순간이동(setPlayerPos)·씬 전환으로 위치가 크게 점프하면 망토 스프링을 리셋한다
      if (HERO_CAPE.has) {
        const jx = HERO_CAPE.tmp.x - HERO_CAPE.prev.x, jz = HERO_CAPE.tmp.z - HERO_CAPE.prev.z;
        if (jx * jx + jz * jz > 2.25) capeReset();
      }
      if (HERO_CAPE.has) {
        const vx = (HERO_CAPE.tmp.x - HERO_CAPE.prev.x) / d, vy = (HERO_CAPE.tmp.y - HERO_CAPE.prev.y) / d, vz = (HERO_CAPE.tmp.z - HERO_CAPE.prev.z) / d;
        const sp = Math.hypot(vx, vz);
        for (let i = 0; i < 3; i++) {
          const w = 1 + i * 0.55;
          const tp = Math.max(-0.5, Math.min(0.8, vz * 0.30 * w - vy * 0.10 * w)) + Math.sin(inst.time * 1.9 + i * 0.8) * 0.02 * (1 + sp);
          const tr = Math.max(-0.4, Math.min(0.4, -vx * 0.22 * w));
          HERO_CAPE.av[i] += ((tp - HERO_CAPE.a[i]) * 70 - HERO_CAPE.av[i] * 7.5) * d; HERO_CAPE.a[i] += HERO_CAPE.av[i] * d;
          HERO_CAPE.bv[i] += ((tr - HERO_CAPE.b[i]) * 70 - HERO_CAPE.bv[i] * 7.5) * d; HERO_CAPE.b[i] += HERO_CAPE.bv[i] * d;
        }
      }
      HERO_CAPE.prev.copy(HERO_CAPE.tmp); HERO_CAPE.has = true;
    }
    for (let i = 0; i < 3; i++) {
      const bn = rig.nodes['Cape_' + i];
      HERO_CAPE.e.set(HERO_CAPE.a[i], 0, HERO_CAPE.b[i]);
      bn.quaternion.multiply(HERO_CAPE.q.setFromEuler(HERO_CAPE.e));
    }
  }

  function update(dt, o) {
    o = o || {};
    dt = Math.max(0, Math.min(0.1, +dt || 0));
    inst.time += dt;
    const rig = inst.rig;
    if (!rig) return;
    const moving = !!o.moving;
    inst.lastMoving = moving;
    const camera = o.camera || null;
    if (renderer && renderer.domElement) VFX.viewportH = renderer.domElement.height || VFX.viewportH;
    const dur = inst.attackClipDur;
    if (inst.attackOn) {
      inst.attackT += dt / inst.attackDur;
      if (inst.attackT >= 1) { inst.attackOn = false; inst.attackT = 0; inst.anim = moving ? 'run' : 'idle'; }
    }
    if (!inst.attackOn) {
      inst.anim = moving ? 'run' : 'idle';
      const ad = ANIM.durFor(inst.cls)[inst.anim] || 1;
      inst.animT = (inst.animT + dt) % ad;
    }
    if (inst.attackOn) {
      const t = Math.min(1, inst.attackT);
      ANIM.apply(rig, 'attack', t * dur, inst.cls);
      capeStep(rig, dt);
      if (inst.slash) {
        if (ANIM.slashFor(inst.cls)) VFX.update(inst.slash, { rig: rig, cls: inst.cls, attackT: t, dur: dur, camera: camera, playing: true });
        else VFX.hide(inst.slash);
      }
      if (inst.burst) {
        if (inst.baseCls === 'mage') { inst.burst.userData.cam = camera; ANIM.updateBurst(inst.burst, rig, t, true); }
        else inst.burst.visible = false;
      }
    } else {
      ANIM.apply(rig, inst.anim, inst.animT, inst.cls);
      capeStep(rig, dt);
      if (inst.slash) VFX.hide(inst.slash);
      if (inst.burst) inst.burst.visible = false;
    }
  }

  function dispose() {
    if (inst.rig) { heroDisposeRig(inst.rig); inst.rig = null; }
    inst.active = false;
    if (inst.slash) { heroDisposeVfx(inst.slash); inst.slash = null; }
    if (inst.burst) { heroDisposeVfx(inst.burst); inst.burst = null; }
    inst.stats = null;
    if (group.parent) group.parent.remove(group);
  }

  function debug() {
    let wp = [0, 0, 0], ws = 0;
    try { const v = new THREE.Vector3(); group.getWorldPosition(v); wp = [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]; ws = +group.getWorldScale(new THREE.Vector3()).x.toFixed(3); } catch (e) { /* noop */ }
    return {
      active: !!inst.rig, cls: inst.cls, baseCls: inst.baseCls, gender: inst.gender, lod: true,
      world: wp, worldScale: ws, visible: !!(group.visible && inst.rig && inst.rig.root.visible),
      anim: inst.anim, moving: inst.lastMoving, attackOn: inst.attackOn, attackT: +inst.attackT.toFixed(3),
      tris: inst.stats ? inst.stats.tris : 0, verts: inst.stats ? inst.stats.verts : 0, meshes: inst.stats ? inst.stats.meshes : 0, skinned: inst.stats ? inst.stats.skinned : 0,
      buildMs: inst.buildMs, normalsFixed: inst.normalsFixed || 0, equip: Object.assign({}, inst.equip),
      items: inst.rig && inst.rig._items ? Object.keys(inst.rig._items) : [],
      slashVisible: !!(inst.slash && inst.slash.visible), burstVisible: !!(inst.burst && inst.burst.visible),
      textures: Object.keys(HERO_TEX), aniso: HERO_ANISO_OK, env: !!HERO_ENV, tier: MOBILE_TIER ? 'mobile' : 'desktop'
    };
  }

  return { group: group, inst: inst, setHeroClass: setHeroClass, setEquip: setEquip, triggerAttack: triggerAttack, update: update, dispose: dispose, debug: debug };
}

/* 전역 캐시 해제 — createDungeon.dispose()(엔진 종료)에서 호출. 재생성 시 캐시가 다시 채워진다. */
function disposeHeroAssets() {
  let n = 0;
  for (const k in HERO_MAT) { const m = HERO_MAT[k]; try { if (m && m.dispose) { m.dispose(); n++; } } catch (e) { /* noop */ } delete HERO_MAT[k]; }
  for (const k in HERO_TEX) { const t = HERO_TEX[k]; for (const c of ['map', 'normalMap', 'orm']) { try { if (t[c] && t[c].dispose) { t[c].dispose(); n++; } } catch (e) { /* noop */ } } delete HERO_TEX[k]; }
  for (const k in HERO_T) delete HERO_T[k];
  try { if (HERO_ENV_RT) { HERO_ENV_RT.dispose(); n++; } } catch (e) { /* noop */ }
  HERO_ENV_RT = null; HERO_ENV = null; HERO_ENV_FAILED = false;
  for (const k in STD.profileU) delete STD.profileU[k];
  STD.bindings = {};
  HERO_DISPOSED_COUNT++;
  return n;
}

/* QA: 전역 캐시 상태(미해제 자원 확인용) */
function heroDebugAssets() {
  return { mats: Object.keys(HERO_MAT), texs: Object.keys(HERO_TEX), canvasSets: Object.keys(HERO_T), env: !!HERO_ENV, disposedCount: HERO_DISPOSED_COUNT, anisoOk: HERO_ANISO_OK };
}
