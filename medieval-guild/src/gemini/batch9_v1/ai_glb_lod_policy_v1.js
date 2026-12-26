// ai_glb_lod_policy_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Per-scene .glb triangle budgets & LOD selection policy

export const MODULE_ID = 'ai_glb_lod_policy_v1';
export const MODULE_VERSION = '1.0.0';
export const MAX_SAFE_TRIS = 50000000;

export const ZERO_TRI_ACCESSORY_SLOTS = Object.freeze(['ring1', 'ring2', 'amulet', 'belt']);

export const SCENE_BUDGETS = Object.freeze({
  act1_small: Object.freeze({
    sceneId: 'act1_small',
    label: '1막 소규모 씬',
    textureTier: '2k_original',
    defaultLod: 'LOD0_ORIGINAL',
    maxTotalTris: 250000,
    armorLodMode: 'original_2k',
    maxTextureSize: 2048,
  }),
  act2_siege: Object.freeze({
    sceneId: 'act2_siege',
    label: '2막 공성전 대규모 씬',
    textureTier: '1k_compressed',
    defaultLod: 'LOD2_LIGHTWEIGHT',
    maxTotalTris: 120000,
    armorLodMode: 'lightweight_lod',
    maxTextureSize: 1024,
  }),
});

export const ASSET_LOD_PROFILES = Object.freeze({
  armor: Object.freeze({
    LOD0_ORIGINAL: 18000,
    LOD1_MEDIUM: 9000,
    LOD2_LIGHTWEIGHT: 4200,
  }),
  weapon: Object.freeze({
    LOD0_ORIGINAL: 6500,
    LOD1_MEDIUM: 3200,
    LOD2_LIGHTWEIGHT: 1800,
  }),
  shield: Object.freeze({
    LOD0_ORIGINAL: 4800,
    LOD1_MEDIUM: 2400,
    LOD2_LIGHTWEIGHT: 1200,
  }),
  prop: Object.freeze({
    LOD0_ORIGINAL: 3000,
    LOD1_MEDIUM: 1500,
    LOD2_LIGHTWEIGHT: 700,
  }),
});

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function readOwnData(obj, key) {
  if (!isPlainObject(obj)) return { ok: false, exists: false, value: undefined };
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { ok: true, exists: false, value: undefined };
  if ('get' in desc || 'set' in desc) return { ok: false, exists: true, value: undefined };
  return { ok: true, exists: true, value: desc.value };
}

function isSafeInt(v, min = 0, max = MAX_SAFE_TRIS) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= min && v <= max;
}

function isSafeString(v, maxLen = 64) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

export function getSceneBudget(sceneId) {
  if (!isSafeString(sceneId)) return null;
  return Object.prototype.hasOwnProperty.call(SCENE_BUDGETS, sceneId)
    ? SCENE_BUDGETS[sceneId]
    : null;
}

export function selectLodForAsset(request) {
  if (!isPlainObject(request)) {
    return deepFreeze({ ok: false, reason: 'INVALID_REQUEST_OBJECT' });
  }
  const sceneR = readOwnData(request, 'sceneId');
  const slotR = readOwnData(request, 'slotId');
  const catR = readOwnData(request, 'assetCategory');
  const distR = readOwnData(request, 'distanceMeters');

  if (!sceneR.ok || !slotR.ok || !catR.ok || !distR.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' });
  }
  const scene = getSceneBudget(sceneR.value);
  if (!scene) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_SCENE_ID' });
  }

  // Rule: ring1, ring2, amulet, belt ALWAYS resolve to 0 tris (bag/stat only)
  if (slotR.exists && isSafeString(slotR.value) && ZERO_TRI_ACCESSORY_SLOTS.includes(slotR.value)) {
    return deepFreeze({
      ok: true,
      sceneId: scene.sceneId,
      slotId: slotR.value,
      lodLevel: 'NONE_STAT_ONLY',
      triangles: 0,
      textureTier: 'none',
      attach3dVisual: false,
    });
  }

  if (!catR.exists || !isSafeString(catR.value) || !Object.prototype.hasOwnProperty.call(ASSET_LOD_PROFILES, catR.value)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_ASSET_CATEGORY' });
  }
  const dist = distR.exists ? distR.value : 0;
  if (typeof dist !== 'number' || !Number.isFinite(dist) || dist < 0 || dist > 10000) {
    return deepFreeze({ ok: false, reason: 'INVALID_DISTANCE' });
  }

  const profile = ASSET_LOD_PROFILES[catR.value];
  let lodLevel = scene.defaultLod;

  if (scene.sceneId === 'act1_small') {
    lodLevel = 'LOD0_ORIGINAL';
  } else if (scene.sceneId === 'act2_siege') {
    if (catR.value === 'armor') {
      lodLevel = 'LOD2_LIGHTWEIGHT';
    } else if (dist >= 30) {
      lodLevel = 'LOD2_LIGHTWEIGHT';
    } else if (dist >= 12) {
      lodLevel = 'LOD1_MEDIUM';
    } else {
      lodLevel = 'LOD1_MEDIUM';
    }
  }

  return deepFreeze({
    ok: true,
    sceneId: scene.sceneId,
    assetCategory: catR.value,
    lodLevel,
    triangles: profile[lodLevel],
    textureTier: scene.textureTier,
    maxTextureSize: scene.maxTextureSize,
    attach3dVisual: true,
  });
}

export function evaluateSceneBudget(sceneId, assets) {
  const scene = getSceneBudget(sceneId);
  if (!scene) return deepFreeze({ ok: false, reason: 'UNKNOWN_SCENE_ID' });
  if (!Array.isArray(assets)) {
    return deepFreeze({ ok: false, reason: 'INVALID_ASSET_LIST' });
  }
  let totalTris = 0;
  const resolved = [];
  for (const item of assets) {
    if (!isPlainObject(item)) {
      return deepFreeze({ ok: false, reason: 'INVALID_ASSET_ENTRY' });
    }
    const slotR = readOwnData(item, 'slotId');
    const catR = readOwnData(item, 'assetCategory');
    const distR = readOwnData(item, 'distanceMeters');
    if (!slotR.ok || !catR.ok || !distR.ok) {
      return deepFreeze({ ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' });
    }
    const pick = selectLodForAsset({
      sceneId,
      ...(slotR.exists ? { slotId: slotR.value } : {}),
      ...(catR.exists ? { assetCategory: catR.value } : {}),
      ...(distR.exists ? { distanceMeters: distR.value } : {}),
    });
    if (!pick.ok) {
      return deepFreeze({ ok: false, reason: pick.reason });
    }
    if (!isSafeInt(totalTris + pick.triangles, 0, MAX_SAFE_TRIS)) {
      return deepFreeze({ ok: false, reason: 'TRI_BUDGET_OVERFLOW' });
    }
    totalTris += pick.triangles;
    resolved.push(pick);
  }
  return deepFreeze({
    ok: true,
    sceneId: scene.sceneId,
    totalTris,
    budgetMaxTris: scene.maxTotalTris,
    withinBudget: totalTris <= scene.maxTotalTris,
    assetCount: resolved.length,
    resolved,
  });
}
