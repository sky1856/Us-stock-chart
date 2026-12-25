// VV3 — engine v4.7 field scatter + water standard (pure data + validation/planning).
// Per zone: wind-swayed grass tuft density, pebble/rock scatter spec, and a
// water preset mapping ('puddle' | 'stream' | 'harbor').
// Numbers are test hypotheses until integrated and device-verified in game.
// No DOM, no Math.random. All public entry points fail closed on polluted
// input (throwing getters, sparse arrays, prototype keys, huge numbers).

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-data-only',
  integration: 'not-integrated',
  render: 'unverified',
  device: 'unverified',
  balance: 'test-hypothesis',
});

export const ZONE_IDS = Object.freeze([
  'arden_village', 'blood_wilds', 'cursed_forest', 'catacombs', 'act2_harbor',
]);

export const WATER_PRESET_IDS = Object.freeze(['puddle', 'stream', 'harbor']);

// Water presets: puddle = still shallow, stream = flowing narrow,
// harbor = open wave water. flow/wave must grow puddle < stream < harbor
// in their own axis; validator enforces the ordering below.
export const WATER_PRESETS = Object.freeze({
  puddle: Object.freeze({
    id: 'puddle', flowSpeedMps: 0.02, rippleAmpM: 0.004, waveAmpM: 0,
    reflectivity: 0.55, opacity: 0.72, foam: 0.02, normalScale: 0.35,
  }),
  stream: Object.freeze({
    id: 'stream', flowSpeedMps: 0.65, rippleAmpM: 0.012, waveAmpM: 0.01,
    reflectivity: 0.45, opacity: 0.8, foam: 0.18, normalScale: 0.7,
  }),
  harbor: Object.freeze({
    id: 'harbor', flowSpeedMps: 0.18, rippleAmpM: 0.02, waveAmpM: 0.14,
    reflectivity: 0.62, opacity: 0.88, foam: 0.3, normalScale: 1.1,
  }),
});

export const SCATTER_CAPS = Object.freeze({
  grassPer100DesktopMax: 900,
  grassPer100MobileMax: 420,
  pebblePer100DesktopMax: 160,
  pebblePer100MobileMax: 80,
  rockPer100DesktopMax: 24,
  rockPer100MobileMax: 12,
  bladeHeightMMin: 0.08,
  bladeHeightMMax: 0.9,
  swayAmpMMax: 0.25,        // sway must stay below blade height (checked)
  swayFreqHzMax: 2.5,
  pebbleDiameterMMax: 0.35, // pebbles never collide
  rockDiameterMMax: 2.4,
  minSpacingMMax: 6,
  // instance budgets for a 100 m2 patch, tris are per-instance hypotheses
  grassTrisPerTuft: 24,
  pebbleTris: 20,
  rockTris: 180,
  patchTrisDesktopMax: 30000,
  patchTrisMobileMax: 14000,
  areaM2Max: 10000,
});

const zone = (zoneId, name, grass, scatter, waterPreset) => Object.freeze({
  zoneId, name,
  grass: Object.freeze(grass),
  scatter: Object.freeze(scatter),
  waterPreset,
});

// grass: tufts per 100 m2 (desktop/mobile), blade height range, wind sway.
// scatter: pebbles/rocks per 100 m2, diameter ranges (full width, metres),
// rock collision radius must be <= rock max diameter / 2.
export const ZONE_FIELD_SPECS = Object.freeze([
  zone('arden_village', '아르덴 마을',
    { per100Desktop: 520, per100Mobile: 260, bladeHeightMinM: 0.14, bladeHeightMaxM: 0.34, swayAmpM: 0.05, swayFreqHz: 0.7, colorTag: 'grass_village' },
    { pebblePer100Desktop: 70, pebblePer100Mobile: 36, rockPer100Desktop: 4, rockPer100Mobile: 2, pebbleDiameterMinM: 0.05, pebbleDiameterMaxM: 0.18, rockDiameterMinM: 0.35, rockDiameterMaxM: 0.9, rockCollisionRadiusM: 0.4, minSpacingM: 1.2 },
    'puddle'),
  zone('blood_wilds', '피의 황야',
    { per100Desktop: 300, per100Mobile: 150, bladeHeightMinM: 0.18, bladeHeightMaxM: 0.45, swayAmpM: 0.09, swayFreqHz: 1.0, colorTag: 'grass_blood_dry' },
    { pebblePer100Desktop: 120, pebblePer100Mobile: 60, rockPer100Desktop: 10, rockPer100Mobile: 5, pebbleDiameterMinM: 0.06, pebbleDiameterMaxM: 0.26, rockDiameterMinM: 0.45, rockDiameterMaxM: 1.5, rockCollisionRadiusM: 0.65, minSpacingM: 1.6 },
    'puddle'),
  zone('cursed_forest', '저주받은 숲',
    { per100Desktop: 780, per100Mobile: 380, bladeHeightMinM: 0.22, bladeHeightMaxM: 0.62, swayAmpM: 0.07, swayFreqHz: 0.55, colorTag: 'grass_cursed' },
    { pebblePer100Desktop: 90, pebblePer100Mobile: 45, rockPer100Desktop: 8, rockPer100Mobile: 4, pebbleDiameterMinM: 0.05, pebbleDiameterMaxM: 0.22, rockDiameterMinM: 0.5, rockDiameterMaxM: 1.8, rockCollisionRadiusM: 0.8, minSpacingM: 1.8 },
    'stream'),
  zone('catacombs', '카타콤',
    { per100Desktop: 60, per100Mobile: 30, bladeHeightMinM: 0.08, bladeHeightMaxM: 0.2, swayAmpM: 0.015, swayFreqHz: 0.3, colorTag: 'moss_catacomb' },
    { pebblePer100Desktop: 140, pebblePer100Mobile: 70, rockPer100Desktop: 14, rockPer100Mobile: 7, pebbleDiameterMinM: 0.04, pebbleDiameterMaxM: 0.3, rockDiameterMinM: 0.4, rockDiameterMaxM: 1.2, rockCollisionRadiusM: 0.55, minSpacingM: 1.3 },
    'puddle'),
  zone('act2_harbor', '2막 항구',
    { per100Desktop: 240, per100Mobile: 120, bladeHeightMinM: 0.12, bladeHeightMaxM: 0.3, swayAmpM: 0.08, swayFreqHz: 0.9, colorTag: 'grass_coastal' },
    { pebblePer100Desktop: 100, pebblePer100Mobile: 50, rockPer100Desktop: 6, rockPer100Mobile: 3, pebbleDiameterMinM: 0.05, pebbleDiameterMaxM: 0.24, rockDiameterMinM: 0.5, rockDiameterMaxM: 2.0, rockCollisionRadiusM: 0.9, minSpacingM: 2.2 },
    'harbor'),
]);

const ZONE_SET = new Set(ZONE_IDS);
const WATER_SET = new Set(WATER_PRESET_IDS);
const COLOR_TAGS = new Set(ZONE_FIELD_SPECS.map((z) => z.grass.colorTag));

// --- descriptor-only snapshot: never invokes getters -----------------------
function snapshot(value, depth = 0) {
  if (depth > 8) return { ok: false };
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false };
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return s;
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false };
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return s;
    out[key] = s.value;
  }
  return { ok: true, value: out };
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const exactKeys = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
};
const validName = (v) => typeof v === 'string' && v.length >= 2 && v.length <= 40;

export function patchTris(spec, platform) {
  const mobile = platform === 'mobile';
  const g = mobile ? spec.grass.per100Mobile : spec.grass.per100Desktop;
  const p = mobile ? spec.scatter.pebblePer100Mobile : spec.scatter.pebblePer100Desktop;
  const r = mobile ? spec.scatter.rockPer100Mobile : spec.scatter.rockPer100Desktop;
  return g * SCATTER_CAPS.grassTrisPerTuft + p * SCATTER_CAPS.pebbleTris + r * SCATTER_CAPS.rockTris;
}

function validateWaterPresets(presets, errors) {
  if (!presets || typeof presets !== 'object' || Array.isArray(presets)
      || !exactKeys(presets, WATER_PRESET_IDS)) {
    errors.push('waterPresets:keys');
    return;
  }
  for (const id of WATER_PRESET_IDS) {
    const w = presets[id];
    if (!w || typeof w !== 'object' || Array.isArray(w)
        || !exactKeys(w, ['id', 'flowSpeedMps', 'rippleAmpM', 'waveAmpM', 'reflectivity', 'opacity', 'foam', 'normalScale'])) {
      errors.push(`${id}:keys`); continue;
    }
    if (w.id !== id) errors.push(`${id}:id-mismatch`);
    if (!isNum(w.flowSpeedMps, 0, 2)) errors.push(`${id}:flowSpeedMps`);
    if (!isNum(w.rippleAmpM, 0, 0.1)) errors.push(`${id}:rippleAmpM`);
    if (!isNum(w.waveAmpM, 0, 0.5)) errors.push(`${id}:waveAmpM`);
    if (!isNum(w.reflectivity, 0, 1)) errors.push(`${id}:reflectivity`);
    if (!isNum(w.opacity, 0.05, 1)) errors.push(`${id}:opacity`);
    if (!isNum(w.foam, 0, 1)) errors.push(`${id}:foam`);
    if (!isNum(w.normalScale, 0, 3)) errors.push(`${id}:normalScale`);
  }
  const p = presets.puddle; const s = presets.stream; const h = presets.harbor;
  if ([p, s, h].every((w) => w && typeof w === 'object')) {
    if (!(p.flowSpeedMps < s.flowSpeedMps)) errors.push('water:stream-must-flow-faster-than-puddle');
    if (!(p.waveAmpM < h.waveAmpM)) errors.push('water:harbor-must-wave-more-than-puddle');
    if (!(s.waveAmpM < h.waveAmpM)) errors.push('water:harbor-must-wave-more-than-stream');
    if (!(p.foam <= s.foam && s.foam <= h.foam)) errors.push('water:foam-order');
  }
}

function validateSpec(spec, errors, seen) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)
      || !exactKeys(spec, ['zoneId', 'name', 'grass', 'scatter', 'waterPreset'])) {
    errors.push('spec:keys'); return;
  }
  if (!ZONE_SET.has(spec.zoneId)) { errors.push(`spec:unregistered-zone:${String(spec.zoneId)}`); return; }
  const z = spec.zoneId;
  if (seen.has(z)) errors.push(`${z}:duplicate-zone`);
  seen.add(z);
  if (!validName(spec.name)) errors.push(`${z}:name`);
  if (!WATER_SET.has(spec.waterPreset)) errors.push(`${z}:unregistered-water:${String(spec.waterPreset)}`);
  // harbor water only at the harbor; stream only in the forest
  if (spec.waterPreset === 'harbor' && z !== 'act2_harbor') errors.push(`${z}:harbor-water-outside-harbor`);
  if (z === 'act2_harbor' && spec.waterPreset !== 'harbor') errors.push(`${z}:harbor-zone-needs-harbor-water`);

  const g = spec.grass;
  if (!g || typeof g !== 'object' || Array.isArray(g)
      || !exactKeys(g, ['per100Desktop', 'per100Mobile', 'bladeHeightMinM', 'bladeHeightMaxM', 'swayAmpM', 'swayFreqHz', 'colorTag'])) {
    errors.push(`${z}:grass-keys`);
  } else {
    if (!isInt(g.per100Desktop, 0, SCATTER_CAPS.grassPer100DesktopMax)) errors.push(`${z}:grassDesktop`);
    if (!isInt(g.per100Mobile, 0, SCATTER_CAPS.grassPer100MobileMax)) errors.push(`${z}:grassMobile`);
    if (Number.isInteger(g.per100Desktop) && Number.isInteger(g.per100Mobile)
        && g.per100Mobile > g.per100Desktop) errors.push(`${z}:grass-mobile-exceeds-desktop`);
    if (!isNum(g.bladeHeightMinM, SCATTER_CAPS.bladeHeightMMin, SCATTER_CAPS.bladeHeightMMax)) errors.push(`${z}:bladeMin`);
    if (!isNum(g.bladeHeightMaxM, SCATTER_CAPS.bladeHeightMMin, SCATTER_CAPS.bladeHeightMMax)) errors.push(`${z}:bladeMax`);
    if (isNum(g.bladeHeightMinM, 0, 10) && isNum(g.bladeHeightMaxM, 0, 10)
        && g.bladeHeightMinM > g.bladeHeightMaxM) errors.push(`${z}:blade-range`);
    if (!isNum(g.swayAmpM, 0, SCATTER_CAPS.swayAmpMMax)) errors.push(`${z}:swayAmp`);
    else if (isNum(g.bladeHeightMaxM, 0, 10) && g.swayAmpM >= g.bladeHeightMaxM) errors.push(`${z}:sway-exceeds-blade`);
    if (!isNum(g.swayFreqHz, 0, SCATTER_CAPS.swayFreqHzMax)) errors.push(`${z}:swayFreq`);
    if (!COLOR_TAGS.has(g.colorTag)) errors.push(`${z}:unregistered-colorTag:${String(g.colorTag)}`);
  }

  const sc = spec.scatter;
  if (!sc || typeof sc !== 'object' || Array.isArray(sc)
      || !exactKeys(sc, ['pebblePer100Desktop', 'pebblePer100Mobile', 'rockPer100Desktop', 'rockPer100Mobile',
        'pebbleDiameterMinM', 'pebbleDiameterMaxM', 'rockDiameterMinM', 'rockDiameterMaxM',
        'rockCollisionRadiusM', 'minSpacingM'])) {
    errors.push(`${z}:scatter-keys`);
  } else {
    const pairs = [
      ['pebblePer100Desktop', 'pebblePer100Mobile', SCATTER_CAPS.pebblePer100DesktopMax, SCATTER_CAPS.pebblePer100MobileMax],
      ['rockPer100Desktop', 'rockPer100Mobile', SCATTER_CAPS.rockPer100DesktopMax, SCATTER_CAPS.rockPer100MobileMax],
    ];
    for (const [dk, mk, dCap, mCap] of pairs) {
      if (!isInt(sc[dk], 0, dCap)) errors.push(`${z}:${dk}`);
      if (!isInt(sc[mk], 0, mCap)) errors.push(`${z}:${mk}`);
      if (Number.isInteger(sc[dk]) && Number.isInteger(sc[mk]) && sc[mk] > sc[dk]) {
        errors.push(`${z}:${mk}-exceeds-desktop`);
      }
    }
    if (!isNum(sc.pebbleDiameterMinM, 0.01, SCATTER_CAPS.pebbleDiameterMMax)) errors.push(`${z}:pebbleDiaMin`);
    if (!isNum(sc.pebbleDiameterMaxM, 0.01, SCATTER_CAPS.pebbleDiameterMMax)) errors.push(`${z}:pebbleDiaMax`);
    if (isNum(sc.pebbleDiameterMinM, 0, 10) && isNum(sc.pebbleDiameterMaxM, 0, 10)
        && sc.pebbleDiameterMinM > sc.pebbleDiameterMaxM) errors.push(`${z}:pebble-range`);
    if (!isNum(sc.rockDiameterMinM, 0.1, SCATTER_CAPS.rockDiameterMMax)) errors.push(`${z}:rockDiaMin`);
    if (!isNum(sc.rockDiameterMaxM, 0.1, SCATTER_CAPS.rockDiameterMMax)) errors.push(`${z}:rockDiaMax`);
    if (isNum(sc.rockDiameterMinM, 0, 10) && isNum(sc.rockDiameterMaxM, 0, 10)) {
      if (sc.rockDiameterMinM > sc.rockDiameterMaxM) errors.push(`${z}:rock-range`);
      if (isNum(sc.pebbleDiameterMaxM, 0, 10) && sc.pebbleDiameterMaxM >= sc.rockDiameterMinM) {
        errors.push(`${z}:pebble-not-smaller-than-rock`);
      }
    }
    // collision radius is a radius: never beyond half the full rock width
    if (!isNum(sc.rockCollisionRadiusM, 0, SCATTER_CAPS.rockDiameterMMax / 2)) errors.push(`${z}:rockCollision`);
    else if (isNum(sc.rockDiameterMaxM, 0, 10) && sc.rockCollisionRadiusM > sc.rockDiameterMaxM / 2) {
      errors.push(`${z}:collision-exceeds-half-diameter`);
    }
    if (!isNum(sc.minSpacingM, 0.2, SCATTER_CAPS.minSpacingMMax)) errors.push(`${z}:minSpacing`);
    else if (isNum(sc.rockDiameterMaxM, 0, 10) && sc.minSpacingM < sc.rockDiameterMaxM) {
      errors.push(`${z}:spacing-below-rock-diameter`);
    }
  }

  if (g && sc && typeof g === 'object' && typeof sc === 'object'
      && [g.per100Desktop, g.per100Mobile, sc.pebblePer100Desktop, sc.pebblePer100Mobile,
        sc.rockPer100Desktop, sc.rockPer100Mobile].every((v) => Number.isInteger(v) && v >= 0)) {
    if (patchTris(spec, 'desktop') > SCATTER_CAPS.patchTrisDesktopMax) errors.push(`${z}:patch-tris-desktop`);
    if (patchTris(spec, 'mobile') > SCATTER_CAPS.patchTrisMobileMax) errors.push(`${z}:patch-tris-mobile`);
    if (patchTris(spec, 'mobile') > patchTris(spec, 'desktop')) errors.push(`${z}:patch-tris-mobile-exceeds-desktop`);
  }
}

export function validateCatalog(specs = ZONE_FIELD_SPECS, presets = WATER_PRESETS) {
  const s1 = snapshot(specs);
  const s2 = snapshot(presets);
  if (!s1.ok || !s2.ok) return { ok: false, errors: ['polluted-input'] };
  const errors = [];
  validateWaterPresets(s2.value, errors);
  if (!Array.isArray(s1.value) || s1.value.length === 0) {
    errors.push('specs:empty');
    return { ok: false, errors };
  }
  const seen = new Set();
  for (const spec of s1.value) validateSpec(spec, errors, seen);
  for (const id of ZONE_IDS) if (!seen.has(id)) errors.push(`missing-zone:${id}`);
  const usedWater = new Set(s1.value.map((s) => s && s.waterPreset));
  for (const id of WATER_PRESET_IDS) if (!usedWater.has(id)) errors.push(`unused-water-preset:${id}`);
  return { ok: errors.length === 0, errors };
}

export function getZoneSpec(zoneId) {
  if (!ZONE_SET.has(zoneId)) return null;
  return ZONE_FIELD_SPECS.find((s) => s.zoneId === zoneId) || null;
}

export function getWaterPreset(presetId) {
  if (!WATER_SET.has(presetId)) return null;
  return WATER_PRESETS[presetId];
}

export function listZones(filter) {
  if (filter === undefined) return [...ZONE_FIELD_SPECS];
  const s = snapshot(filter);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)
      || !exactKeys(s.value, ['waterPreset']) || !WATER_SET.has(s.value.waterPreset)) return null;
  return ZONE_FIELD_SPECS.filter((z) => z.waterPreset === s.value.waterPreset);
}

// Deterministic instance plan for an area. Counts floor from density;
// total tris scale linearly and are reported, never silently capped.
export function planZoneScatter(input) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)
      || !exactKeys(s.value, ['zoneId', 'areaM2', 'platform'])) {
    return { ok: false, errors: ['plan:keys'] };
  }
  const { zoneId, areaM2, platform } = s.value;
  const errors = [];
  const spec = getZoneSpec(zoneId);
  if (!spec) errors.push(`plan:unregistered-zone:${String(zoneId)}`);
  if (!isNum(areaM2, 1, SCATTER_CAPS.areaM2Max)) errors.push('plan:areaM2');
  if (platform !== 'desktop' && platform !== 'mobile') errors.push('plan:platform');
  if (errors.length) return { ok: false, errors };
  const mobile = platform === 'mobile';
  const per100 = (d, m) => (mobile ? m : d);
  const count = (density) => Math.floor((density * areaM2) / 100);
  const grassTufts = count(per100(spec.grass.per100Desktop, spec.grass.per100Mobile));
  const pebbles = count(per100(spec.scatter.pebblePer100Desktop, spec.scatter.pebblePer100Mobile));
  const rocks = count(per100(spec.scatter.rockPer100Desktop, spec.scatter.rockPer100Mobile));
  const tris = grassTufts * SCATTER_CAPS.grassTrisPerTuft
    + pebbles * SCATTER_CAPS.pebbleTris + rocks * SCATTER_CAPS.rockTris;
  return {
    ok: true,
    zoneId,
    platform,
    areaM2,
    grassTufts,
    pebbles,
    rocks,
    tris,
    waterPreset: spec.waterPreset,
    water: WATER_PRESETS[spec.waterPreset],
    verification: VERIFICATION_LEVELS,
  };
}
