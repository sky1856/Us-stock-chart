// FF1 town props standard registry for 《다크 솔트》 (sky1856/Us-stock-chart).
//
// Scope: natural props (rock, pine tree, ancient tree, fence, stone path)
// and life props (campfire, tent stall, barrel, cart), defined as data only.
//
// Material linkage: EE2 material_code_registry codes are referenced as
// strings only. This module does not import EE2 and does not copy any PBR
// values (roughness/metalness/color/...); resolving a code to PBR parameters
// is EE2's job, not this registry's.
//
// Numbers: every dimension, hitbox, placement-scale range, LOD distance and
// polygon budget below is a TEST HYPOTHESIS for validation purposes, not a
// measured or art-approved value. Actual rendering is UNVERIFIED: nothing
// here has been rendered on screen, and hitbox/LOD suitability in the real
// town scene still needs in-engine checks.
//
// Rules: pure ES module. No DOM, no Math.random, no clock, no I/O.
// Input -> return only. Polluted input fails closed (unknown id, out-of-range
// value, prototype keys, extra/missing keys are rejected; nothing is clamped
// or guessed). Returned values are deep copies, deeply frozen.

export const MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE',
  'WET_COBBLE',
  'ANCIENT_STONE',
  'PINE_WOOD',
  'DARK_IRON',
  'GOLD_TRIM',
  'RUNE_GLOW',
  'LEATHER_WORN',
]);

export const TOWN_PROP_CATEGORIES = Object.freeze(['natural', 'life']);

export const HITBOX_KINDS = Object.freeze(['solid', 'trunk', 'walkable']);

export const TOWN_PROPS_STANDARD_META = Object.freeze({
  module: 'town_props_standard',
  version: 1,
  unit: 'meter',
  // Floor origin: origin is the centre of the prop's footprint on the ground.
  originRule: 'origin.x=0, origin.y=0 (floor), origin.z=0',
  // Authored at real-world size; placement variation goes through
  // placementScale, never by rescaling the authored standard.
  standardScaleRule: 'standardScale.x=standardScale.y=standardScale.z=1',
  materialReference: 'EE2 material codes by string only; no import, no PBR values copied',
  numbersAreTestHypotheses: true,
  renderVerified: false,
});

// Validation limits (also test hypotheses, chosen to fail closed on nonsense).
const LIMITS = Object.freeze({
  maxDimensionM: 20,
  maxHitboxExtentM: 20,
  maxLodDistanceM: 500,
  maxPolygonBudget: 100000,
  maxPlacementScale: 2,
  maxRegistrySize: 1000,
  maxLabelLength: 64,
});

const ID_PATTERN = /^[a-z][a-z0-9_]*$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MATERIAL_CODE_SET = new Set(MATERIAL_CODES);
const CATEGORY_SET = new Set(TOWN_PROP_CATEGORIES);
const HITBOX_KIND_SET = new Set(HITBOX_KINDS);

const PROP_KEYS = Object.freeze([
  'id', 'category', 'label', 'materialCodes', 'dimensionsM',
  'standardScale', 'origin', 'hitbox', 'placementScale', 'lod',
]);
const DIMENSION_KEYS = Object.freeze(['width', 'depth', 'height']);
const VEC3_KEYS = Object.freeze(['x', 'y', 'z']);
const HITBOX_KEYS = Object.freeze(['kind', 'min', 'max']);
const PLACEMENT_SCALE_KEYS = Object.freeze(['min', 'max']);
const LOD_KEYS = Object.freeze(['near', 'mid', 'far']);
const LOD_LEVEL_KEYS = Object.freeze(['maxDistanceM', 'polygonBudget']);

// ---------------------------------------------------------------------------
// Internal helpers (not exported)
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasForbiddenKeyDeep(value, seen) {
  if (value === null || typeof value !== 'object') return false;
  if (seen.has(value)) return true; // cyclic input is polluted input
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKeyDeep(value[key], seen)) return true;
  }
  seen.delete(value);
  return false;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function checkExactKeys(obj, allowedKeys, path, errors) {
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.includes(key)) errors.push(`${path}:unknown_key:${key}`);
  }
  for (const key of allowedKeys) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      errors.push(`${path}:missing_key:${key}`);
    }
  }
}

function deepCopyFreeze(value) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => deepCopyFreeze(item)));
  }
  if (isPlainObject(value)) {
    const copy = {};
    for (const key of Object.keys(value)) copy[key] = deepCopyFreeze(value[key]);
    return Object.freeze(copy);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Registry data (test-hypothesis numbers; see header)
// ---------------------------------------------------------------------------

function lod(nearDistance, nearBudget, midDistance, midBudget, farDistance, farBudget) {
  return {
    near: { maxDistanceM: nearDistance, polygonBudget: nearBudget },
    mid: { maxDistanceM: midDistance, polygonBudget: midBudget },
    far: { maxDistanceM: farDistance, polygonBudget: farBudget },
  };
}

function prop(def) {
  return {
    standardScale: { x: 1, y: 1, z: 1 },
    origin: { x: 0, y: 0, z: 0 },
    ...def,
  };
}

const REGISTRY = [
  // --- natural ---
  prop({
    id: 'rock',
    category: 'natural',
    label: '바위',
    materialCodes: ['ANCIENT_STONE'],
    dimensionsM: { width: 1.2, depth: 1.0, height: 0.9 },
    hitbox: { kind: 'solid', min: { x: -0.6, y: 0, z: -0.5 }, max: { x: 0.6, y: 0.9, z: 0.5 } },
    placementScale: { min: 0.7, max: 1.6 },
    lod: lod(15, 800, 40, 350, 100, 120),
  }),
  prop({
    id: 'pine_tree',
    category: 'natural',
    label: '소나무',
    materialCodes: ['PINE_WOOD'],
    dimensionsM: { width: 2.4, depth: 2.4, height: 7.5 },
    // Trunk collision only; the canopy is not solid.
    hitbox: { kind: 'trunk', min: { x: -0.35, y: 0, z: -0.35 }, max: { x: 0.35, y: 7.5, z: 0.35 } },
    placementScale: { min: 0.85, max: 1.25 },
    lod: lod(20, 2500, 60, 1000, 150, 300),
  }),
  prop({
    id: 'ancient_tree',
    category: 'natural',
    label: '고목',
    materialCodes: ['PINE_WOOD'],
    dimensionsM: { width: 4.5, depth: 4.5, height: 9.0 },
    hitbox: { kind: 'trunk', min: { x: -0.8, y: 0, z: -0.8 }, max: { x: 0.8, y: 9.0, z: 0.8 } },
    placementScale: { min: 0.9, max: 1.15 },
    lod: lod(20, 4000, 60, 1600, 150, 450),
  }),
  prop({
    id: 'fence',
    category: 'natural',
    label: '울타리',
    materialCodes: ['PINE_WOOD', 'DARK_IRON'],
    dimensionsM: { width: 2.0, depth: 0.3, height: 1.1 },
    hitbox: { kind: 'solid', min: { x: -1.0, y: 0, z: -0.15 }, max: { x: 1.0, y: 1.1, z: 0.15 } },
    placementScale: { min: 0.9, max: 1.1 },
    lod: lod(15, 600, 40, 250, 100, 80),
  }),
  prop({
    id: 'stone_path',
    category: 'natural',
    label: '돌길',
    materialCodes: ['WET_COBBLE', 'ANCIENT_STONE'],
    dimensionsM: { width: 2.0, depth: 3.0, height: 0.08 },
    // Walkable ground slab: thin hitbox sitting on the floor.
    hitbox: { kind: 'walkable', min: { x: -1.0, y: 0, z: -1.5 }, max: { x: 1.0, y: 0.08, z: 1.5 } },
    placementScale: { min: 0.8, max: 1.5 },
    lod: lod(15, 500, 40, 200, 100, 60),
  }),
  // --- life ---
  prop({
    id: 'campfire',
    category: 'life',
    label: '모닥불',
    materialCodes: ['ANCIENT_STONE', 'PINE_WOOD', 'DARK_IRON'],
    dimensionsM: { width: 1.2, depth: 1.2, height: 0.7 },
    hitbox: { kind: 'solid', min: { x: -0.6, y: 0, z: -0.6 }, max: { x: 0.6, y: 0.7, z: 0.6 } },
    placementScale: { min: 0.85, max: 1.2 },
    lod: lod(15, 900, 40, 380, 100, 120),
  }),
  prop({
    id: 'tent_stall',
    category: 'life',
    label: '천막 노점',
    materialCodes: ['LEATHER_WORN', 'PINE_WOOD'],
    dimensionsM: { width: 3.0, depth: 2.5, height: 2.6 },
    hitbox: { kind: 'solid', min: { x: -1.5, y: 0, z: -1.25 }, max: { x: 1.5, y: 2.6, z: 1.25 } },
    placementScale: { min: 0.9, max: 1.1 },
    lod: lod(20, 3000, 60, 1200, 150, 350),
  }),
  prop({
    id: 'barrel',
    category: 'life',
    label: '술통',
    materialCodes: ['PINE_WOOD', 'DARK_IRON'],
    dimensionsM: { width: 0.7, depth: 0.7, height: 0.95 },
    hitbox: { kind: 'solid', min: { x: -0.35, y: 0, z: -0.35 }, max: { x: 0.35, y: 0.95, z: 0.35 } },
    placementScale: { min: 0.85, max: 1.2 },
    lod: lod(12, 700, 35, 300, 90, 90),
  }),
  prop({
    id: 'cart',
    category: 'life',
    label: '수레',
    materialCodes: ['PINE_WOOD', 'DARK_IRON', 'LEATHER_WORN'],
    dimensionsM: { width: 1.6, depth: 2.6, height: 1.4 },
    hitbox: { kind: 'solid', min: { x: -0.8, y: 0, z: -1.3 }, max: { x: 0.8, y: 1.4, z: 1.3 } },
    placementScale: { min: 0.9, max: 1.1 },
    lod: lod(18, 2200, 50, 900, 120, 280),
  }),
];

export const TOWN_PROP_IDS = Object.freeze(REGISTRY.map((entry) => entry.id));

// ---------------------------------------------------------------------------
// Validation (fail-closed; returns errors instead of clamping or guessing)
// ---------------------------------------------------------------------------

export function isRegisteredMaterialCode(code) {
  return typeof code === 'string' && MATERIAL_CODE_SET.has(code);
}

function validateVec3(value, path, errors) {
  if (!isPlainObject(value)) {
    errors.push(`${path}:not_plain_object`);
    return false;
  }
  checkExactKeys(value, VEC3_KEYS, path, errors);
  let ok = true;
  for (const axis of VEC3_KEYS) {
    if (!isFiniteNumber(value[axis])) {
      errors.push(`${path}.${axis}:not_finite_number`);
      ok = false;
    }
  }
  return ok;
}

export function validateTownProp(def) {
  const errors = [];

  if (!isPlainObject(def)) {
    return deepCopyFreeze({ ok: false, errors: ['prop:not_plain_object'] });
  }
  if (hasForbiddenKeyDeep(def, new Set())) {
    return deepCopyFreeze({ ok: false, errors: ['prop:forbidden_key'] });
  }
  checkExactKeys(def, PROP_KEYS, 'prop', errors);

  // id / category / label
  if (typeof def.id !== 'string' || !ID_PATTERN.test(def.id)) {
    errors.push('prop.id:invalid_format');
  }
  if (typeof def.category !== 'string' || !CATEGORY_SET.has(def.category)) {
    errors.push('prop.category:unknown_category');
  }
  if (
    typeof def.label !== 'string' ||
    def.label.trim().length === 0 ||
    def.label.length > LIMITS.maxLabelLength
  ) {
    errors.push('prop.label:invalid');
  }

  // materialCodes: EE2 codes by string reference only.
  if (!Array.isArray(def.materialCodes) || def.materialCodes.length === 0) {
    errors.push('prop.materialCodes:empty_or_not_array');
  } else {
    const seen = new Set();
    for (const code of def.materialCodes) {
      if (!isRegisteredMaterialCode(code)) {
        errors.push(`prop.materialCodes:unregistered_code:${String(code)}`);
      } else if (seen.has(code)) {
        errors.push(`prop.materialCodes:duplicate_code:${code}`);
      }
      seen.add(code);
    }
  }

  // dimensionsM
  let dimensionsOk = false;
  if (!isPlainObject(def.dimensionsM)) {
    errors.push('prop.dimensionsM:not_plain_object');
  } else {
    checkExactKeys(def.dimensionsM, DIMENSION_KEYS, 'prop.dimensionsM', errors);
    dimensionsOk = true;
    for (const key of DIMENSION_KEYS) {
      const v = def.dimensionsM[key];
      if (!isFiniteNumber(v) || v <= 0 || v > LIMITS.maxDimensionM) {
        errors.push(`prop.dimensionsM.${key}:out_of_range`);
        dimensionsOk = false;
      }
    }
  }

  // standardScale: authored at real size, exactly 1 on every axis.
  if (validateVec3(def.standardScale, 'prop.standardScale', errors)) {
    for (const axis of VEC3_KEYS) {
      if (def.standardScale[axis] !== 1) {
        errors.push(`prop.standardScale.${axis}:must_be_1`);
      }
    }
  }

  // origin: floor centre. y must be exactly 0; x/z centred on the footprint.
  if (validateVec3(def.origin, 'prop.origin', errors)) {
    if (def.origin.y !== 0) errors.push('prop.origin.y:must_be_0_floor_origin');
    if (def.origin.x !== 0) errors.push('prop.origin.x:must_be_0');
    if (def.origin.z !== 0) errors.push('prop.origin.z:must_be_0');
  }

  // hitbox
  if (!isPlainObject(def.hitbox)) {
    errors.push('prop.hitbox:not_plain_object');
  } else {
    checkExactKeys(def.hitbox, HITBOX_KEYS, 'prop.hitbox', errors);
    if (typeof def.hitbox.kind !== 'string' || !HITBOX_KIND_SET.has(def.hitbox.kind)) {
      errors.push('prop.hitbox.kind:unknown_kind');
    }
    const minOk = validateVec3(def.hitbox.min, 'prop.hitbox.min', errors);
    const maxOk = validateVec3(def.hitbox.max, 'prop.hitbox.max', errors);
    if (minOk && maxOk) {
      const { min, max } = def.hitbox;
      if (min.y < 0) errors.push('prop.hitbox.min.y:below_floor');
      for (const axis of VEC3_KEYS) {
        if (!(max[axis] > min[axis])) {
          errors.push(`prop.hitbox.${axis}:inverted_or_zero_extent`);
        }
        if (max[axis] - min[axis] > LIMITS.maxHitboxExtentM) {
          errors.push(`prop.hitbox.${axis}:extent_out_of_range`);
        }
      }
      if (dimensionsOk) {
        // The hitbox may be narrower than the visual (e.g. tree trunk)
        // and need not be centred, but it must lie inside the footprint
        // around the origin (origin.x=origin.z=0 is the footprint centre).
        // Checking extents alone is not enough: a narrow hitbox offset
        // entirely outside the prop (e.g. rock width 1.2, x=3..3.5) has a
        // legal width yet collides where nothing is drawn. So check each
        // origin-relative bound: left (-x), right (+x), back (-z),
        // front (+z).
        const halfWidth = def.dimensionsM.width / 2;
        const halfDepth = def.dimensionsM.depth / 2;
        if (min.x < -halfWidth) {
          errors.push('prop.hitbox.min.x:outside_left_bound');
        }
        if (max.x > halfWidth) {
          errors.push('prop.hitbox.max.x:outside_right_bound');
        }
        if (min.z < -halfDepth) {
          errors.push('prop.hitbox.min.z:outside_back_bound');
        }
        if (max.z > halfDepth) {
          errors.push('prop.hitbox.max.z:outside_front_bound');
        }
        if (max.x - min.x > def.dimensionsM.width) {
          errors.push('prop.hitbox.x:exceeds_dimensions_width');
        }
        if (max.z - min.z > def.dimensionsM.depth) {
          errors.push('prop.hitbox.z:exceeds_dimensions_depth');
        }
        if (max.y > def.dimensionsM.height) {
          errors.push('prop.hitbox.max.y:exceeds_dimensions_height');
        }
      }
    }
  }

  // placementScale: allowed uniform variation around the standard (1).
  if (!isPlainObject(def.placementScale)) {
    errors.push('prop.placementScale:not_plain_object');
  } else {
    checkExactKeys(def.placementScale, PLACEMENT_SCALE_KEYS, 'prop.placementScale', errors);
    const { min, max } = def.placementScale;
    if (!isFiniteNumber(min) || !isFiniteNumber(max)) {
      errors.push('prop.placementScale:not_finite_number');
    } else {
      if (min <= 0 || max > LIMITS.maxPlacementScale) {
        errors.push('prop.placementScale:out_of_range');
      }
      if (!(min <= 1 && 1 <= max)) {
        errors.push('prop.placementScale:must_contain_1');
      }
      if (min > max) errors.push('prop.placementScale:inverted');
    }
  }

  // lod: distances strictly increase, polygon budgets strictly decrease.
  if (!isPlainObject(def.lod)) {
    errors.push('prop.lod:not_plain_object');
  } else {
    checkExactKeys(def.lod, LOD_KEYS, 'prop.lod', errors);
    let lodOk = true;
    for (const level of LOD_KEYS) {
      const entry = def.lod[level];
      if (!isPlainObject(entry)) {
        errors.push(`prop.lod.${level}:not_plain_object`);
        lodOk = false;
        continue;
      }
      checkExactKeys(entry, LOD_LEVEL_KEYS, `prop.lod.${level}`, errors);
      if (
        !isFiniteNumber(entry.maxDistanceM) ||
        entry.maxDistanceM <= 0 ||
        entry.maxDistanceM > LIMITS.maxLodDistanceM
      ) {
        errors.push(`prop.lod.${level}.maxDistanceM:out_of_range`);
        lodOk = false;
      }
      if (
        !Number.isInteger(entry.polygonBudget) ||
        entry.polygonBudget <= 0 ||
        entry.polygonBudget > LIMITS.maxPolygonBudget
      ) {
        errors.push(`prop.lod.${level}.polygonBudget:out_of_range`);
        lodOk = false;
      }
    }
    if (lodOk) {
      const { near, mid, far } = def.lod;
      if (!(near.maxDistanceM < mid.maxDistanceM && mid.maxDistanceM < far.maxDistanceM)) {
        errors.push('prop.lod:distance_not_strictly_increasing');
      }
      if (!(near.polygonBudget > mid.polygonBudget && mid.polygonBudget > far.polygonBudget)) {
        errors.push('prop.lod:polygon_budget_not_strictly_decreasing');
      }
    }
  }

  if (errors.length > 0) return deepCopyFreeze({ ok: false, errors });
  return deepCopyFreeze({ ok: true, errors: [], value: def });
}

export function validateTownPropRegistry(defs) {
  if (!Array.isArray(defs)) {
    return deepCopyFreeze({ ok: false, errors: ['registry:not_array'] });
  }
  if (defs.length === 0 || defs.length > LIMITS.maxRegistrySize) {
    return deepCopyFreeze({ ok: false, errors: ['registry:size_out_of_range'] });
  }
  if (hasForbiddenKeyDeep(defs, new Set())) {
    return deepCopyFreeze({ ok: false, errors: ['registry:forbidden_key'] });
  }
  const errors = [];
  const seenIds = new Set();
  defs.forEach((def, index) => {
    const result = validateTownProp(def);
    if (!result.ok) {
      for (const error of result.errors) errors.push(`registry[${index}]:${error}`);
    }
    if (isPlainObject(def) && typeof def.id === 'string') {
      if (seenIds.has(def.id)) errors.push(`registry:duplicate_id:${def.id}`);
      seenIds.add(def.id);
    }
  });
  if (errors.length > 0) return deepCopyFreeze({ ok: false, errors });
  return deepCopyFreeze({ ok: true, errors: [], value: defs });
}

// ---------------------------------------------------------------------------
// Accessors (throw on unknown/polluted input; return frozen deep copies)
// ---------------------------------------------------------------------------

export function listTownProps() {
  return deepCopyFreeze(REGISTRY);
}

export function getTownProp(id) {
  if (typeof id !== 'string' || FORBIDDEN_KEYS.has(id) || !ID_PATTERN.test(id)) {
    throw new TypeError(`town_props_standard: invalid prop id: ${String(id)}`);
  }
  const found = REGISTRY.find((entry) => entry.id === id);
  if (!found) throw new RangeError(`town_props_standard: unknown prop id: ${id}`);
  return deepCopyFreeze(found);
}

export function getTownPropsByCategory(category) {
  if (typeof category !== 'string' || !CATEGORY_SET.has(category)) {
    throw new RangeError(`town_props_standard: unknown category: ${String(category)}`);
  }
  return deepCopyFreeze(REGISTRY.filter((entry) => entry.category === category));
}
