/**
 * DarkEngine Touch-Up Engine v1.1.0
 * ---------------------------------
 * Reusable, zero-dependency PBR material & painterly lighting touch-up pass
 * built from:
 *   - notes/darkengine-pbr-material-study.md
 *   - notes/darkengine-art-direction-study.md
 *   - notes/darkengine-graphics-upgrade-roadmap.md
 *
 * Designed for iPhone Safari WebGL (60 MB VRAM budget):
 *   - Fixes colorSpace (sRGB albedo vs NoColorSpace data maps)
 *   - Enforces physical metalness binary (0 dielectric / 1 conductor)
 *   - Rescues dead-black wrought iron (#111 -> #6c7075..#9aa0a6 luma lift)
 *   - Applies velvet sheen / oiled-oak clearcoat / honed-marble ranges
 *     (ranges are respected: already-tuned values above the minimum are kept,
 *      and scalar roughness is NOT re-clamped when a roughnessMap is present
 *      because the map already carries the 0..1 roughness and the scalar is
 *      only its multiplier)
 *   - Optional MeshStandard -> MeshPhysical upgrade for velvet / cloth / oiled oak
 *     (only when the material has no custom shader / alpha cutout)
 *   - Shared procedural PMREM environment map (256x128 equirect -> PMREM,
 *     generator disposed immediately; reused when the scene already has one
 *     unless overwriteEnvironment is set)
 *   - Tone mapping (AgX / ACESFilmic / …) + exposure guard
 *   - Warm Key vs Cool Fill lights, Exponential Fog aerial perspective
 *   - PointLight.castShadow guard (mobile GPU trap: 6-face cube shadow)
 *   - Fully reversible via `result.restore()` and auditable via `result.stats`.
 *
 * Usage:
 *   const res = window.DARKENGINE_TOUCHUP.apply({
 *     THREE, scene, renderer, preset: 'throne_royal',
 *     applyEnvironment: true, overwriteEnvironment: true, enableFog: true
 *   });
 *   console.log(res.stats);
 */
(function (global) {
  'use strict';

  var VERSION = '1.1.0';

  /**
   * Physical material priors from darkengine-pbr-material-study.md.
   *  - metalness : required binary value (0 dielectric / 1 conductor)
   *  - roughMin/Max : clamp range for the scalar roughness (only when no roughnessMap)
   *  - sheenMin : minimum sheen for cloth (never lowers a stronger tuned value)
   *  - clearcoatMin : minimum clearcoat (never lowers a stronger tuned value)
   *  - envMin : minimum envMapIntensity for conductors / polished surfaces
   *  - upgrade : MeshStandardMaterial may be upgraded to MeshPhysicalMaterial
   *              so that sheen / clearcoat can exist
   */
  var MATERIAL_RULES = {
    oak_raw:      { metalness: 0, roughMin: 0.68, roughMax: 0.88 },
    oak_oiled:    { metalness: 0, roughMin: 0.42, roughMax: 0.58, clearcoatMin: 0.45, clearcoatRoughness: 0.20, upgrade: true },
    velvet:       { metalness: 0, roughMin: 0.85, roughMax: 0.95, sheenMin: 0.70, sheenRoughness: 0.45, upgrade: true },
    linen_wool:   { metalness: 0, roughMin: 0.82, roughMax: 0.94, sheenMin: 0.55, sheenRoughness: 0.78 },
    marble:       { metalness: 0, roughMin: 0.16, roughMax: 0.30, clearcoatMin: 0.50, clearcoatRoughness: 0.12, envMin: 0.5 },
    stone_ashlar: { metalness: 0, roughMin: 0.72, roughMax: 0.90 },
    plaster:      { metalness: 0, roughMin: 0.84, roughMax: 0.95 },
    leather:      { metalness: 0, roughMin: 0.55, roughMax: 0.72, clearcoatMin: 0.08, clearcoatRoughness: 0.35, upgrade: true },
    iron:         { metalness: 1, roughMin: 0.38, roughMax: 0.58, minLumaHex: 0x6c7075, envMin: 0.95 },
    brass:        { metalness: 1, roughMin: 0.26, roughMax: 0.40, envMin: 1.0 },
    gold:         { metalness: 1, roughMin: 0.18, roughMax: 0.28, envMin: 1.25 },
    glass:        { metalness: 0, roughMin: 0.05, roughMax: 0.12 }
  };

  /**
   * Art-direction presets (Warm Key vs Cool Fill + 60-30-10 + Aerial Perspective).
   * `environment` describes the procedural equirect IBL (256x128) — top sky,
   * horizon, floor, warm window/candle glows and jewel bands.
   */
  var PRESETS = {
    castle_day: {
      label: '아덴성 외성(맑은 아침)',
      exposure: 1.02, toneMapping: 'ACESFilmic',
      hemiSky: 0xbfd4f2, hemiGround: 0x5c5346, hemiIntensity: 0.62,
      keyColor: 0xffe4bc, keyIntensity: 2.15,
      fillColor: 0x8ea9d8, fillIntensity: 0.38,
      fogColor: 0xcbd9eb, fogDensity: 0.0026,
      environmentIntensity: 0.55,
      maxAlbedoLuma: 0.92,
      environment: {
        stops: [[0, '#dfe9f7'], [0.32, '#c9dbf2'], [0.52, '#b8c4d6'], [0.70, '#9c927f'], [1, '#6f6657']],
        glows: [[180, 34, 40, 'rgba(255,244,214,0.95)'], [40, 60, 26, 'rgba(255,236,200,0.5)']],
        bands: [[128, 60, 62, 92, 'rgba(226,214,190,0.35)']]
      }
    },
    throne_royal: {
      label: '왕성 알현실(백금 창광)',
      exposure: 0.96, toneMapping: 'ACESFilmic',
      hemiSky: 0xdfe3ec, hemiGround: 0x56565c, hemiIntensity: 0.36,
      keyColor: 0xffd9a2, keyIntensity: 2.78,
      fillColor: 0x9aa8cc, fillIntensity: 0.25,
      fogColor: 0xc9cfdc, fogDensity: 0.0050,
      environmentIntensity: 0.36,
      maxAlbedoLuma: 0.91,
      environment: {
        stops: [[0, '#f6f1e8'], [0.28, '#f1e9da'], [0.50, '#d5c9b3'], [0.68, '#a9adba'], [0.84, '#878e9f'], [1, '#666c7a']],
        glows: [[58, 42, 34, 'rgba(255,246,222,0.95)'], [178, 46, 30, 'rgba(255,240,208,0.85)'], [128, 18, 46, 'rgba(212,228,250,0.60)']],
        bands: [[38, 20, 24, 78, 'rgba(232,242,255,0.30)'], [86, 14, 24, 78, 'rgba(255,248,232,0.34)'], [128, 22, 24, 78, 'rgba(255,246,226,0.42)'], [176, 16, 24, 78, 'rgba(232,242,255,0.28)'], [220, 18, 24, 78, 'rgba(255,248,234,0.30)'], [128, 256, 84, 104, 'rgba(232,222,204,0.35)']]
      }
    },
    cathedral_stained: {
      label: '대성당(장미창 명암)',
      exposure: 0.95, toneMapping: 'ACESFilmic',
      hemiSky: 0xd6d6e4, hemiGround: 0x4c4a52, hemiIntensity: 0.38,
      keyColor: 0xffc98a, keyIntensity: 3.50,
      fillColor: 0x8ea6d3, fillIntensity: 0.25,
      fogColor: 0x454b62, fogDensity: 0.0065,
      environmentIntensity: 0.38,
      maxAlbedoLuma: 0.90,
      environment: {
        stops: [[0, '#ece7dd'], [0.26, '#e2dacc'], [0.50, '#b8b4b8'], [0.70, '#787c8c'], [1, '#4f5466']],
        glows: [[40, 70, 26, 'rgba(255,196,120,0.80)'], [216, 72, 24, 'rgba(255,190,110,0.78)'], [128, 18, 40, 'rgba(196,210,238,0.55)'],
                [60, 44, 16, 'rgba(214,60,72,0.72)'], [96, 42, 14, 'rgba(68,110,220,0.72)'], [128, 38, 18, 'rgba(248,208,96,0.80)'],
                [160, 44, 14, 'rgba(76,168,96,0.68)'], [192, 46, 12, 'rgba(150,86,220,0.65)']],
        bands: [[128, 256, 86, 106, 'rgba(120,120,140,0.40)']]
      }
    },
    noble_hall: {
      label: '귀족 저택(연회 촛불)',
      exposure: 0.98, toneMapping: 'AgX',
      hemiSky: 0xaabbe0, hemiGround: 0x4a3d33, hemiIntensity: 0.42,
      keyColor: 0xffca84, keyIntensity: 1.80,
      fillColor: 0x7891bf, fillIntensity: 0.34,
      fogColor: 0x433b38, fogDensity: 0.0095,
      environmentIntensity: 0.40,
      maxAlbedoLuma: 0.90,
      environment: {
        stops: [[0, '#e8dcc8'], [0.30, '#d8c5a6'], [0.52, '#a58e6e'], [0.74, '#5d4c3a'], [1, '#3a2f24']],
        glows: [[70, 60, 28, 'rgba(255,196,110,0.85)'], [190, 58, 26, 'rgba(255,180,96,0.8)']],
        bands: [[128, 256, 88, 106, 'rgba(190,160,120,0.25)']]
      }
    },
    cozy_tavern: {
      label: '민가·여관·길드홀(등불 온광)',
      exposure: 0.96, toneMapping: 'AgX',
      hemiSky: 0x8ea3c9, hemiGround: 0x3d3024, hemiIntensity: 0.35,
      keyColor: 0xffb86c, keyIntensity: 1.75,
      fillColor: 0x6f85b0, fillIntensity: 0.30,
      fogColor: 0x3a322c, fogDensity: 0.0120,
      environmentIntensity: 0.34,
      maxAlbedoLuma: 0.89,
      environment: {
        stops: [[0, '#cbb692'], [0.34, '#a98f66'], [0.58, '#6d5940'], [0.80, '#3f3325'], [1, '#2a2118']],
        glows: [[96, 64, 26, 'rgba(255,170,84,0.85)'], [150, 30, 20, 'rgba(160,180,220,0.35)']],
        bands: []
      }
    },
    peasant_hearth: {
      label: '농가(화덕 렘브란트 톤)',
      exposure: 0.94, toneMapping: 'AgX',
      hemiSky: 0x7c8fb3, hemiGround: 0x33271d, hemiIntensity: 0.28,
      keyColor: 0xffa852, keyIntensity: 1.90,
      fillColor: 0x63769c, fillIntensity: 0.24,
      fogColor: 0x2b2520, fogDensity: 0.0145,
      environmentIntensity: 0.28,
      maxAlbedoLuma: 0.88,
      environment: {
        stops: [[0, '#6e5c46'], [0.40, '#4b3d2e'], [0.66, '#2e261d'], [1, '#1a1511']],
        glows: [[128, 74, 30, 'rgba(255,150,60,0.9)']],
        bands: []
      }
    }
  };

  var TONE_MAPPINGS = {
    ACESFilmic: 'ACESFilmicToneMapping',
    AgX: 'AgXToneMapping',
    Neutral: 'NeutralToneMapping',
    Reinhard: 'ReinhardToneMapping',
    Cineon: 'CineonToneMapping',
    Linear: 'LinearToneMapping'
  };

  /* Materials that are pure light / FX / sky cards — never touch (they are usually MeshBasic anyway). */
  var SKIP_NAME_RE = /(flame|glow|halo|backdrop|glass_sheen|shaft|sunpatch|glass_reflection|ao_decal|shadow_proxy|dust|beam|coal|sky_sheet|_sky$)/;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /** Classify a material by explicit userData.pbrKind or lowercase name/mesh clues */
  function classifyMaterial(mat, meshName) {
    if (mat && mat.userData && mat.userData.pbrKind && MATERIAL_RULES[mat.userData.pbrKind]) {
      return mat.userData.pbrKind;
    }
    var s = ((mat && mat.name) || '') + ' ' + (meshName || '');
    s = s.toLowerCase();
    if (/velvet|drape|curtain|canopy|cushion|cape|cloak|banner/.test(s)) return 'velvet';
    if (/linen|wool|rug|carpet|tapestry|bedding|pillow|quilt|fabric|cloth/.test(s)) return 'linen_wool';
    if (/marble|dais/.test(s)) return 'marble';
    if (/gold|gilt|crown|tiara|trim|ornament|chandelier_gold/.test(s)) return 'gold';
    if (/brass|bronze|copper|scale|lamp|candelabra|sconce|chalice/.test(s)) return 'brass';
    if (/iron|steel|chain|hinge|stud|grate|cauldron|anvil|metal|blade|armor|helmet/.test(s)) return 'iron';
    if (/glass|window|stained/.test(s)) return 'glass';
    if (/leather|belt|chest_strap|stool_pad/.test(s)) return 'leather';
    if (/ashlar|limestone|granite|stone|wall_ext|castle|pillar|column|arch|step|hearth_stone/.test(s)) return 'stone_ashlar';
    if (/plaster|daub|stucco|adobe|mud/.test(s)) return 'plaster';
    if (/pew|bench|table|wardrobe|desk|buffet|cabinet|throne_wood|varnish|oiled|mahogany|walnut|dark_oak/.test(s)) return 'oak_oiled';
    if (/wood|oak|beam|timber|crate|barrel|plank|door|floor_wood|chair/.test(s)) return 'oak_raw';
    return null;
  }

  function hexToRgb01(hex) {
    return { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 };
  }

  function srgbToLinear(c) {
    return c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  /* THREE.Color stores working-space (linear) values once color management is on — compare in that space */
  function hexToLinearLuma(hex) {
    var c = hexToRgb01(hex);
    return 0.2126 * srgbToLinear(c.r) + 0.7152 * srgbToLinear(c.g) + 0.0722 * srgbToLinear(c.b);
  }

  function luma01(c) {
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  }

  function brightenColorIfDeadBlack(color, minHex) {
    if (!color || typeof color.r !== 'number') return false;
    var target = hexToLinearLuma(minHex);
    var cur = luma01(color);
    if (cur < 0.02) {
      if (color.setHex) color.setHex(minHex);
      else { var m = hexToRgb01(minHex); color.r = srgbToLinear(m.r); color.g = srgbToLinear(m.g); color.b = srgbToLinear(m.b); }
      return true;
    }
    if (cur < target * 0.65) {
      var scale = (target * 0.85) / Math.max(cur, 0.0001);
      color.r = clamp(color.r * scale, 0, 1);
      color.g = clamp(color.g * scale, 0, 1);
      color.b = clamp(color.b * scale, 0, 1);
      return true;
    }
    return false;
  }

  function clampMaxLuma(color, maxLuma) {
    if (!color || typeof color.r !== 'number') return false;
    var cur = luma01(color);
    if (cur > maxLuma && cur > 0) {
      var s = maxLuma / cur;
      color.r *= s; color.g *= s; color.b *= s;
      return true;
    }
    return false;
  }

  /** Paint the 256x128 equirect environment described by a preset (procedural, Math.random 0). */
  function makeEnvironmentTexture(THREE, presetKey, doc) {
    var cfg = PRESETS[presetKey] || PRESETS.castle_day;
    var env = cfg.environment || PRESETS.castle_day.environment;
    var d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return null;
    var W = 256, H = 128, cv = d.createElement('canvas'); cv.width = W; cv.height = H;
    var x = cv.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, H);
    for (var i = 0; i < env.stops.length; i++) g.addColorStop(env.stops[i][0], env.stops[i][1]);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    var glows = env.glows || [];
    for (var j = 0; j < glows.length; j++) {
      var cx = glows[j][0], cy = glows[j][1], r = glows[j][2], col = glows[j][3];
      var rg = x.createRadialGradient(cx, cy, 1, cx, cy, r);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = rg; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    var bands = env.bands || [];
    for (var k = 0; k < bands.length; k++) {
      var b = bands[k];
      if (b[0] === 128 && b[1] === 256) { x.fillStyle = b[4]; x.fillRect(0, b[2], W, b[3] - b[2]); }
      else { x.fillStyle = b[4]; x.fillRect(b[0] - b[1] / 2, b[2], b[1], b[3] - b[2]); }
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.name = 'touchup_env_' + presetKey;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /** Create the PMREM texture from the preset equirect; disposes the source texture and the generator. */
  function buildPmremEnvironment(THREE, renderer, presetKey, doc) {
    if (!renderer || !THREE || !THREE.PMREMGenerator) return null;
    var tex = makeEnvironmentTexture(THREE, presetKey, doc);
    if (!tex) return null;
    var pmrem = new THREE.PMREMGenerator(renderer);
    if (pmrem.compileEquirectangularShader) pmrem.compileEquirectangularShader();
    var rt = pmrem.fromEquirectangular(tex);
    tex.dispose();
    pmrem.dispose();
    return rt;   // THREE.WebGLRenderTarget — caller keeps rt; rt.dispose() frees the cubemap
  }

  function fixTextureColorSpaces(THREE, mat, stats, undo) {
    var SRGB = (THREE && THREE.SRGBColorSpace) || 'srgb';
    var LINEAR = (THREE && THREE.NoColorSpace !== undefined) ? THREE.NoColorSpace : '';
    var colorSlots = ['map', 'emissiveMap', 'sheenColorMap'];
    var dataSlots = ['roughnessMap', 'metalnessMap', 'normalMap', 'bumpMap', 'aoMap', 'displacementMap', 'alphaMap'];
    var i, ct, dt;
    /* one texture object can be bound to both a color slot and a data slot (e.g. map === bumpMap):
       the color slot wins so the shared texture stays sRGB and never flips the albedo to linear. */
    var colorRefs = [];
    for (i = 0; i < colorSlots.length; i++) {
      ct = mat[colorSlots[i]];
      if (!ct) continue;
      colorRefs.push(ct);
      if (ct.colorSpace !== undefined && ct.colorSpace !== SRGB) {
        (function (t, p) { undo.push(function () { t.colorSpace = p; t.needsUpdate = true; }); })(ct, ct.colorSpace);
        ct.colorSpace = SRGB; ct.needsUpdate = true; stats.colorSpaceFixed++;
      }
    }
    for (i = 0; i < dataSlots.length; i++) {
      dt = mat[dataSlots[i]];
      if (!dt || colorRefs.indexOf(dt) >= 0) continue;
      if (dt.colorSpace !== undefined && dt.colorSpace !== LINEAR) {
        (function (t, p) { undo.push(function () { t.colorSpace = p; t.needsUpdate = true; }); })(dt, dt.colorSpace);
        dt.colorSpace = LINEAR; dt.needsUpdate = true; stats.colorSpaceFixed++;
      }
    }
  }

  /** MeshStandardMaterial -> MeshPhysicalMaterial (copy the surface properties we rely on). */
  function upgradeToPhysical(THREE, mat) {
    var P = new THREE.MeshPhysicalMaterial();
    var props = ['name', 'color', 'map', 'lightMap', 'lightMapIntensity', 'aoMap', 'aoMapIntensity', 'emissive', 'emissiveMap',
      'emissiveIntensity', 'bumpMap', 'bumpScale', 'normalMap', 'normalScale', 'displacementMap', 'displacementScale', 'displacementBias',
      'roughness', 'roughnessMap', 'metalness', 'metalnessMap', 'alphaMap', 'alphaTest', 'envMap', 'envMapIntensity', 'reflectivity',
      'wireframe', 'flatShading', 'fog', 'side', 'shadowSide', 'transparent', 'opacity', 'depthTest', 'depthWrite', 'blending',
      'vertexColors', 'visible', 'toneMapped'];
    for (var i = 0; i < props.length; i++) {
      var k = props[i];
      if (mat[k] === undefined) continue;
      if (mat[k] && mat[k].isColor) P[k].copy(mat[k]);
      else if (mat[k] && mat[k].isVector2) P[k].copy(mat[k]);
      else P[k] = mat[k];
    }
    P.name = mat.name;
    P.userData = mat.userData || {};
    P.userData.touchupUpgradedFrom = mat.type;
    return P;
  }

  /**
   * Apply DarkEngine PBR + painterly art-direction touch-up pass.
   */
  function apply(opts) {
    opts = opts || {};
    var THREE = opts.THREE || global.THREE;
    var scene = opts.scene;
    var renderer = opts.renderer || null;
    var presetKey = opts.preset || 'castle_day';
    var cfg = PRESETS[presetKey] || PRESETS.castle_day;
    var overrides = opts.overrides || {};
    var undo = [];
    var doc = opts.document || (typeof document !== 'undefined' ? document : null);

    var stats = {
      version: VERSION,
      preset: presetKey,
      label: cfg.label,
      materialsVisited: 0,
      materialsSkipped: 0,
      materialsTouched: 0,
      colorSpaceFixed: 0,
      metalnessSnapped: 0,
      ironRescued: 0,
      whiteoutClamped: 0,
      roughnessClamped: 0,
      physicalFeaturesApplied: 0,
      materialsUpgraded: 0,
      envIntensityRaised: 0,
      lightsTuned: 0,
      pointShadowGuards: 0,
      shadowDirectionalLights: 0,
      environment: { applied: false, mode: 'none' },
      fog: null,
      toneMapping: null,
      exposure: null,
      warnings: [],
      byKind: {}
    };

    /* ── 1. Shared PMREM environment map ─────────────────────────────────── */
    function applyEnvironment() {
      if (!scene || opts.applyEnvironment !== true) return;
      var wantIntensity = overrides.environmentIntensity !== undefined ? overrides.environmentIntensity : cfg.environmentIntensity;
      if (scene.environment && !opts.overwriteEnvironment) {
        if (wantIntensity !== undefined) {
          var prev = scene.environmentIntensity;
          scene.environmentIntensity = wantIntensity;
          undo.push(function () { scene.environmentIntensity = prev; });
        }
        stats.environment = { applied: false, mode: 'reused', intensity: scene.environmentIntensity };
        return;
      }
      var rt = buildPmremEnvironment(THREE, renderer, presetKey, doc);
      if (!rt) { stats.warnings.push('environment_skipped:no_renderer_or_pmrem'); return; }
      var prevEnv = scene.environment, prevInt = scene.environmentIntensity;
      scene.environment = rt.texture;
      if (wantIntensity !== undefined) scene.environmentIntensity = wantIntensity;
      stats.environment = { applied: true, mode: prevEnv ? 'replaced' : 'created', intensity: scene.environmentIntensity, source: 'equirect_256x128_pmrem', generatorDisposed: true };
      undo.push(function () {
        scene.environment = prevEnv;
        scene.environmentIntensity = prevInt;
        try { rt.dispose(); } catch (e) { /* noop */ }
      });
    }

    /* ── 2. Materials ────────────────────────────────────────────────────── */
    var seenMats = typeof Set === 'function' ? new Set() : null;
    var seenArr = [];
    var upgrades = [];   // { oldMat, newMat, meshes: [] }

    function shouldSkipMaterial(mat, objName) {
      if (!mat) return true;
      if (!mat.isMeshStandardMaterial) return true;                 // Basic / Lambert / Points / Sprite …
      if (mat.userData && mat.userData.touchupSkip === true) return true;
      var nm = (mat.name || '') + ' ' + (objName || '');
      if (SKIP_NAME_RE.test(nm)) return true;
      return false;
    }

    function visitMaterial(mat, meshName, holderMesh) {
      if (!mat) return;
      if (seenMats) { if (seenMats.has(mat)) return; seenMats.add(mat); }
      else { if (seenArr.indexOf(mat) >= 0) return; seenArr.push(mat); }

      stats.materialsVisited++;
      if (shouldSkipMaterial(mat, meshName)) { stats.materialsSkipped++; return; }

      var kind = classifyMaterial(mat, meshName);
      var rule = kind ? MATERIAL_RULES[kind] : null;

      /* Optional upgrade Standard -> Physical so sheen / clearcoat can exist.
         Skipped for alpha-cutout / transparent cards and materials with a custom vertex/fragment shader. */
      var protoObc = THREE && THREE.Material && THREE.Material.prototype ? THREE.Material.prototype.onBeforeCompile : null;
      var protoKey = THREE && THREE.Material && THREE.Material.prototype ? THREE.Material.prototype.customProgramCacheKey : null;
      var hasCustomShader = (mat.onBeforeCompile && mat.onBeforeCompile !== protoObc) || (mat.customProgramCacheKey && mat.customProgramCacheKey !== protoKey);
      if (rule && rule.upgrade && mat.type === 'MeshStandardMaterial' && opts.upgradePhysical !== false && !mat.alphaTest && !mat.transparent && !hasCustomShader) {
        {
          var phys = upgradeToPhysical(THREE, mat);
          upgrades.push({ oldMat: mat, newMat: phys, meshes: [] });
          if (holderMesh) { holderMesh.material = phys; upgrades[upgrades.length - 1].meshes.push(holderMesh); }
          mat = phys;
          stats.materialsUpgraded++;
        }
      }

      var snap = {
        mat: mat, metalness: mat.metalness, roughness: mat.roughness,
        sheen: mat.sheen, sheenRoughness: mat.sheenRoughness, sheenColor: mat.sheenColor ? { r: mat.sheenColor.r, g: mat.sheenColor.g, b: mat.sheenColor.b } : null,
        clearcoat: mat.clearcoat, clearcoatRoughness: mat.clearcoatRoughness,
        envMapIntensity: mat.envMapIntensity,
        color: mat.color ? { r: mat.color.r, g: mat.color.g, b: mat.color.b } : null
      };
      var changed = false;

      // a. texture color spaces
      var beforeCS = stats.colorSpaceFixed;
      fixTextureColorSpaces(THREE, mat, stats, undo);
      if (stats.colorSpaceFixed > beforeCS) changed = true;

      // b. binary metalness enforcement (no metalnessMap only)
      if (!mat.metalnessMap && typeof mat.metalness === 'number') {
        var m0 = mat.metalness;
        var snapped = m0;
        if (m0 > 0.05 && m0 < 0.95) { snapped = m0 >= 0.65 ? 1 : 0; }
        if (rule) snapped = rule.metalness;
        if (Math.abs(snapped - m0) > 0.001) { mat.metalness = snapped; stats.metalnessSnapped++; changed = true; }
      }

      if (rule) {
        stats.byKind[kind] = (stats.byKind[kind] || 0) + 1;

        // c. scalar roughness range — only when the map is absent (map carries 0..1 roughness)
        if (!mat.roughnessMap && typeof mat.roughness === 'number') {
          var nextR = clamp(mat.roughness, rule.roughMin, rule.roughMax);
          if (Math.abs(nextR - mat.roughness) > 0.001) { mat.roughness = nextR; stats.roughnessClamped++; changed = true; }
        }

        // d. dead-black iron rescue
        if (kind === 'iron' && rule.minLumaHex && brightenColorIfDeadBlack(mat.color, rule.minLumaHex)) { stats.ironRescued++; changed = true; }

        // e. whiteout clamp — only on true albedo colors (a mapped color is only a multiplier)
        if (!mat.map && kind !== 'iron' && kind !== 'gold' && kind !== 'brass' && clampMaxLuma(mat.color, cfg.maxAlbedoLuma)) { stats.whiteoutClamped++; changed = true; }

        // f. sheen (velvet / cloth) — raise only, never lower a tuned value
        if (rule.sheenMin !== undefined && 'sheen' in mat && (mat.sheen || 0) < rule.sheenMin) {
          mat.sheen = rule.sheenMin;
          if ('sheenRoughness' in mat && rule.sheenRoughness !== undefined) mat.sheenRoughness = rule.sheenRoughness;
          if ('sheenColor' in mat && mat.sheenColor && mat.color) {
            // lighter tone of the base color as the sheen tint (study: sheenColor is a brighter tone)
            mat.sheenColor.setRGB(clamp(mat.color.r * 0.6 + 0.35, 0, 1), clamp(mat.color.g * 0.6 + 0.35, 0, 1), clamp(mat.color.b * 0.6 + 0.35, 0, 1));
          }
          stats.physicalFeaturesApplied++; changed = true;
        }

        // g. clearcoat (oiled oak / marble / leather) — raise only
        if (rule.clearcoatMin !== undefined && 'clearcoat' in mat && (mat.clearcoat || 0) < rule.clearcoatMin) {
          mat.clearcoat = rule.clearcoatMin;
          if ('clearcoatRoughness' in mat && rule.clearcoatRoughness !== undefined) mat.clearcoatRoughness = Math.min(mat.clearcoatRoughness === undefined ? 1 : mat.clearcoatRoughness, rule.clearcoatRoughness);
          stats.physicalFeaturesApplied++; changed = true;
        }

        // h. environment reflection floor for conductors / polished surfaces
        if (rule.envMin !== undefined && typeof mat.envMapIntensity === 'number' && mat.envMapIntensity < rule.envMin) {
          mat.envMapIntensity = rule.envMin; stats.envIntensityRaised++; changed = true;
        }

        // i. mobile GPU guard: warn on expensive transmission glass
        if (kind === 'glass' && mat.transmission && mat.transmission > 0.2) {
          stats.warnings.push('transmission_glass:' + (mat.name || meshName || 'unnamed'));
        }
      } else if (!mat.map && clampMaxLuma(mat.color, cfg.maxAlbedoLuma)) {
        stats.whiteoutClamped++; changed = true;
      }

      if (changed) {
        mat.needsUpdate = true;
        stats.materialsTouched++;
        undo.push(function () {
          if (mat.metalness !== undefined) mat.metalness = snap.metalness;
          if (mat.roughness !== undefined) mat.roughness = snap.roughness;
          if (snap.sheen !== undefined && 'sheen' in mat) mat.sheen = snap.sheen;
          if (snap.sheenRoughness !== undefined && 'sheenRoughness' in mat) mat.sheenRoughness = snap.sheenRoughness;
          if (snap.sheenColor && mat.sheenColor) mat.sheenColor.setRGB(snap.sheenColor.r, snap.sheenColor.g, snap.sheenColor.b);
          if (snap.clearcoat !== undefined && 'clearcoat' in mat) mat.clearcoat = snap.clearcoat;
          if (snap.clearcoatRoughness !== undefined && 'clearcoatRoughness' in mat) mat.clearcoatRoughness = snap.clearcoatRoughness;
          if (snap.envMapIntensity !== undefined) mat.envMapIntensity = snap.envMapIntensity;
          if (snap.color && mat.color) mat.color.setRGB(snap.color.r, snap.color.g, snap.color.b);
          mat.needsUpdate = true;
        });
      }
    }

    function replaceMaterialRefs(root, oldMat, newMat, record) {
      if (!root || typeof root.traverse !== 'function') return;
      root.traverse(function (o) {
        if (!o.material) return;
        if (o.material === oldMat) { o.material = newMat; record.meshes.push(o); }
        else if (Array.isArray(o.material)) {
          for (var i = 0; i < o.material.length; i++) if (o.material[i] === oldMat) { o.material[i] = newMat; record.meshes.push(o); }
        }
      });
    }

    if (scene && typeof scene.traverse === 'function') {
      scene.traverse(function (obj) {
        if (obj.material) {
          if (Array.isArray(obj.material)) {
            for (var i = 0; i < obj.material.length; i++) visitMaterial(obj.material[i], obj.name, null);
          } else {
            visitMaterial(obj.material, obj.name, obj);
          }
        }
      });

      /* The handler above may have replaced mesh.material for an upgraded material before other meshes were
         visited — the Set of seen materials already contains the old one, so the rest keep the old reference.
         Sweep the scene once more: any remaining mesh still pointing at an upgraded old material gets the new one. */
      for (var u = 0; u < upgrades.length; u++) {
        var rec = upgrades[u];
        replaceMaterialRefs(scene, rec.oldMat, rec.newMat, rec);
        rec.oldMat.userData = rec.oldMat.userData || {};
        rec.oldMat.userData.touchupReplacedBy = rec.newMat.uuid;
        undo.push((function (r) {
          return function () {
            for (var j = 0; j < r.meshes.length; j++) {
              var mesh = r.meshes[j];
              if (mesh.material === r.newMat) mesh.material = r.oldMat;
              else if (Array.isArray(mesh.material)) {
                for (var k = 0; k < mesh.material.length; k++) if (mesh.material[k] === r.newMat) mesh.material[k] = r.oldMat;
              }
            }
            try { r.newMat.dispose(); } catch (e) { /* noop */ }
          };
        })(rec));
      }
    }

    /* ── 3. Lights (Warm Key vs Cool Fill + PointLight shadow guard) ─────── */
    if (scene && typeof scene.traverse === 'function') {
      scene.traverse(function (obj) {
        if (obj.isHemisphereLight) {
          var prevSky = obj.color && obj.color.getHex ? obj.color.getHex() : null;
          var prevGnd = obj.groundColor && obj.groundColor.getHex ? obj.groundColor.getHex() : null;
          var prevInt = obj.intensity;
          if (obj.color && obj.color.setHex) obj.color.setHex(overrides.hemiSky !== undefined ? overrides.hemiSky : cfg.hemiSky);
          if (obj.groundColor && obj.groundColor.setHex) obj.groundColor.setHex(overrides.hemiGround !== undefined ? overrides.hemiGround : cfg.hemiGround);
          obj.intensity = overrides.hemiIntensity !== undefined ? overrides.hemiIntensity : cfg.hemiIntensity;
          stats.lightsTuned++;
          undo.push((function (l, a, b, c) { return function () { if (a !== null && l.color && l.color.setHex) l.color.setHex(a); if (b !== null && l.groundColor && l.groundColor.setHex) l.groundColor.setHex(b); l.intensity = c; }; })(obj, prevSky, prevGnd, prevInt));
        } else if (obj.isDirectionalLight && !(obj.userData && obj.userData.touchupSkip)) {
          var isKey = obj.castShadow !== false;
          if (isKey) stats.shadowDirectionalLights += 1;
          var pCol = obj.color && obj.color.getHex ? obj.color.getHex() : null;
          var pInt = obj.intensity;
          if (obj.color && obj.color.setHex) obj.color.setHex(isKey ? (overrides.keyColor !== undefined ? overrides.keyColor : cfg.keyColor) : (overrides.fillColor !== undefined ? overrides.fillColor : cfg.fillColor));
          obj.intensity = isKey
            ? (overrides.keyIntensity !== undefined ? overrides.keyIntensity : cfg.keyIntensity)
            : (overrides.fillIntensity !== undefined ? overrides.fillIntensity : cfg.fillIntensity);
          stats.lightsTuned++;
          undo.push((function (l, a, b) { return function () { if (a !== null && l.color && l.color.setHex) l.color.setHex(a); l.intensity = b; }; })(obj, pCol, pInt));
        } else if (obj.isPointLight) {
          if (obj.castShadow) {
            var prevCS = obj.castShadow;
            obj.castShadow = false;
            stats.pointShadowGuards++;
            stats.warnings.push('point_shadow_guard:' + (obj.name || 'unnamed'));
            undo.push((function (l, p) { return function () { l.castShadow = p; }; })(obj, prevCS));
          }
        }
      });
      if (stats.shadowDirectionalLights > 1) stats.warnings.push('multiple_shadow_directional:' + stats.shadowDirectionalLights);
    }

    /* ── 4. Aerial perspective fog ───────────────────────────────────────── */
    if (scene && THREE && THREE.FogExp2 && (opts.enableFog === true || scene.fog)) {
      var prevFog = scene.fog;
      var fogColor = overrides.fogColor !== undefined ? overrides.fogColor : cfg.fogColor;
      var fogDensity = overrides.fogDensity !== undefined ? overrides.fogDensity : cfg.fogDensity;
      scene.fog = new THREE.FogExp2(fogColor, fogDensity);
      stats.fog = { color: fogColor, density: fogDensity };
      undo.push(function () { scene.fog = prevFog; });
    }

    /* ── 5. Tone mapping + exposure ──────────────────────────────────────── */
    if (renderer) {
      var tmKey = opts.toneMapping || cfg.toneMapping || null;
      if (tmKey && TONE_MAPPINGS[tmKey] && THREE && THREE[TONE_MAPPINGS[tmKey]] !== undefined && renderer.toneMapping !== THREE[TONE_MAPPINGS[tmKey]]) {
        var prevTM = renderer.toneMapping;
        renderer.toneMapping = THREE[TONE_MAPPINGS[tmKey]];
        stats.toneMapping = tmKey;
        undo.push(function () { renderer.toneMapping = prevTM; });
        // shader programs embed the tone mapping — flag every material once
        if (scene && typeof scene.traverse === 'function') {
          scene.traverse(function (o) {
            if (!o.material) return;
            var ml = Array.isArray(o.material) ? o.material : [o.material];
            for (var i = 0; i < ml.length; i++) if (ml[i]) ml[i].needsUpdate = true;
          });
        }
      } else if (tmKey) stats.toneMapping = tmKey;
      if (typeof renderer.toneMappingExposure === 'number') {
        var prevExp = renderer.toneMappingExposure;
        var nextExp = overrides.exposure !== undefined ? overrides.exposure : cfg.exposure;
        renderer.toneMappingExposure = nextExp;
        stats.exposure = { from: prevExp, to: nextExp };
        undo.push(function () { renderer.toneMappingExposure = prevExp; });
      }
    }

    applyEnvironment();

    return {
      version: VERSION,
      preset: presetKey,
      stats: stats,
      envIntensity: scene && scene.environmentIntensity,
      restore: function () {
        for (var k = undo.length - 1; k >= 0; k--) undo[k]();
        undo.length = 0;
      }
    };
  }

  var api = {
    VERSION: VERSION,
    MATERIAL_RULES: MATERIAL_RULES,
    PRESETS: PRESETS,
    classifyMaterial: classifyMaterial,
    makeEnvironmentTexture: makeEnvironmentTexture,
    buildPmremEnvironment: buildPmremEnvironment,
    apply: apply
  };

  global.DARKENGINE_TOUCHUP = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
