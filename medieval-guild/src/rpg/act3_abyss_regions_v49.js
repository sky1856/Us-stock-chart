// MMM1 — Act 3 abyss regions (v49). Pure ES module: no DOM, no randomness,
// no imports. All numbers below are TEST HYPOTHESES for module-level QA,
// not balanced game values and not verified in the main game or on device.
//
// Canonical Act 3 boss id is `abyss_avatar`; its canonical defeat record is
// `boss_defeat:abyss_avatar`. No alias substitutes for it. This module only
// REQUIRES that record (final-region completion / endgame unlock); it never
// creates or grants it. grantsRecords is always empty.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE: 'module', // this file + its QA only
  INTEGRATION: 'integration', // main-game wiring — NOT done here
  DEVICE: 'device', // real-device check — NOT done here
});
export const VERIFICATION_LEVEL = VERIFICATION_LEVELS.MODULE;

export const ACT3_BOSS_ID = 'abyss_avatar';
export const ACT3_BOSS_DEFEAT_RECORD = 'boss_defeat:abyss_avatar';
export const REGION_COUNT = 6;

const MAX_LEVEL = 100; // hypothesis cap; huge values fail closed
const MAX_COORD = 10000; // hypothesis bound
const MAX_LIST = 64;
const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
const RECORD_RE = /^[a-z][a-z0-9_]*:[a-z][a-z0-9_]*$/;
// Korean display names only: Hangul syllables separated by single spaces.
// Digits / Latin letters are rejected.
const NAME_RE = /^[\uAC00-\uD7A3]+(?: [\uAC00-\uD7A3]+)*$/;

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// Hypothesis catalog: coordinates / levels are placeholders for QA shape.
export const ACT3_ABYSS_REGIONS = deepFreeze([
  { id: 'obsidian_citadel', name: '흑요석 성채', order: 1, x: 0, y: 0, recommendedLevel: 45, minLevel: 42, prerequisiteRegionId: null, requiredRecords: [], bossId: null, completionRecord: 'region_clear:obsidian_citadel' },
  { id: 'soul_furnace', name: '영혼의 용광로', order: 2, x: 120, y: -40, recommendedLevel: 48, minLevel: 45, prerequisiteRegionId: 'obsidian_citadel', requiredRecords: ['region_clear:obsidian_citadel'], bossId: null, completionRecord: 'region_clear:soul_furnace' },
  { id: 'shattered_rift', name: '파열된 균열', order: 3, x: 240, y: 30, recommendedLevel: 51, minLevel: 48, prerequisiteRegionId: 'soul_furnace', requiredRecords: ['region_clear:soul_furnace'], bossId: null, completionRecord: 'region_clear:shattered_rift' },
  { id: 'drowned_cathedral', name: '침수된 대성당', order: 4, x: 360, y: -60, recommendedLevel: 54, minLevel: 51, prerequisiteRegionId: 'shattered_rift', requiredRecords: ['region_clear:shattered_rift'], bossId: null, completionRecord: 'region_clear:drowned_cathedral' },
  { id: 'throne_of_echoes', name: '메아리의 왕좌', order: 5, x: 480, y: 20, recommendedLevel: 57, minLevel: 54, prerequisiteRegionId: 'drowned_cathedral', requiredRecords: ['region_clear:drowned_cathedral'], bossId: null, completionRecord: 'region_clear:throne_of_echoes' },
  // Final region hosts the canonical boss. Entry does NOT require the boss
  // defeat record (that would be circular); completing it / unlocking the
  // endgame requires the canonical record, which only the real boss fight
  // (outside this module) may create.
  { id: 'abyss_heart', name: '심연의 심장', order: 6, x: 600, y: 0, recommendedLevel: 60, minLevel: 57, prerequisiteRegionId: 'throne_of_echoes', requiredRecords: ['region_clear:throne_of_echoes'], bossId: ACT3_BOSS_ID, completionRecord: ACT3_BOSS_DEFEAT_RECORD },
]);

const REGION_FIELDS = ['id', 'name', 'order', 'x', 'y', 'recommendedLevel', 'minLevel', 'prerequisiteRegionId', 'requiredRecords', 'bossId', 'completionRecord'];

// --- Fail-closed descriptor snapshots -------------------------------------
// Reads only own-property DESCRIPTORS, so accessor getters are never invoked
// (enumerable or not). Accessors, hidden (non-enumerable) fields, symbol
// keys, extra fields, sparse arrays and exotic prototypes all reject.

function snapshotObject(value, allowedFields) {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const out = Object.create(null);
    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key !== 'string') return null; // symbol key
      if (!allowedFields.includes(key)) return null; // extra / prototype-polluting key
      const d = descriptors[key];
      if (!('value' in d)) return null; // accessor: never invoke getter/setter
      if (!d.enumerable) return null; // hidden field
      out[key] = d.value;
    }
    return out;
  } catch {
    return null; // proxies / revoked objects etc.
  }
}

function snapshotArray(value, maxLength) {
  try {
    if (!Array.isArray(value)) return null;
    if (Object.getPrototypeOf(value) !== Array.prototype) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const lengthDesc = descriptors.length;
    if (!lengthDesc || !('value' in lengthDesc)) return null;
    const length = lengthDesc.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
    const out = new Array(length);
    let seen = 0;
    for (const key of Reflect.ownKeys(descriptors)) {
      if (key === 'length') continue;
      if (typeof key !== 'string') return null;
      if (!/^(0|[1-9][0-9]*)$/.test(key)) return null; // extra property
      const index = Number(key);
      if (index >= length) return null;
      const d = descriptors[key];
      if (!('value' in d) || !d.enumerable) return null; // accessor / hidden
      out[index] = d.value;
      seen += 1;
    }
    if (seen !== length) return null; // sparse array (holes)
    return out;
  } catch {
    return null;
  }
}

function isBoundedInt(v, min, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}
function isValidId(v) {
  return typeof v === 'string' && ID_RE.test(v) && v !== 'constructor' && v !== 'prototype';
}
function isValidName(v) {
  return typeof v === 'string' && v.length >= 2 && v.length <= 32 && NAME_RE.test(v);
}
function isValidRecord(v) {
  return typeof v === 'string' && v.length <= 80 && RECORD_RE.test(v);
}

// Snapshot a string list; duplicates reject. Returns null on contamination.
function snapshotStringList(value, isValidItem) {
  const arr = snapshotArray(value, MAX_LIST);
  if (arr === null) return null;
  const seen = new Set();
  for (const item of arr) {
    if (!isValidItem(item) || seen.has(item)) return null;
    seen.add(item);
  }
  return arr;
}

// --- Catalog validation ----------------------------------------------------

export function validateCatalog(catalog) {
  const errors = [];
  const fail = (code) => { errors.push(code); };
  const source = catalog === undefined ? ACT3_ABYSS_REGIONS : catalog;
  const rows = snapshotArray(source, REGION_COUNT);
  if (rows === null) return deepFreeze({ ok: false, errors: ['invalid_catalog'] });
  if (rows.length !== REGION_COUNT) fail('region_count');

  const ids = new Set();
  const names = new Set();
  const coords = new Set();
  let prev = null;
  rows.forEach((raw, i) => {
    const r = snapshotObject(raw, REGION_FIELDS);
    if (r === null) { fail(`invalid_region:${i}`); prev = null; return; }
    for (const f of REGION_FIELDS) if (!(f in r)) fail(`missing_field:${f}`);
    if (!isValidId(r.id)) fail(`invalid_id:${i}`);
    else if (ids.has(r.id)) fail(`duplicate_id:${r.id}`);
    else ids.add(r.id);
    if (!isValidName(r.name)) fail(`invalid_name:${i}`);
    else if (names.has(r.name)) fail(`duplicate_name:${r.name}`);
    else names.add(r.name);
    if (r.order !== i + 1) fail(`invalid_order:${i}`);
    if (!isBoundedInt(r.x, -MAX_COORD, MAX_COORD) || !isBoundedInt(r.y, -MAX_COORD, MAX_COORD)) fail(`invalid_coord:${i}`);
    else {
      const key = `${r.x},${r.y}`;
      if (coords.has(key)) fail(`duplicate_coord:${key}`);
      coords.add(key);
    }
    if (!isBoundedInt(r.minLevel, 1, MAX_LEVEL) || !isBoundedInt(r.recommendedLevel, 1, MAX_LEVEL)) fail(`invalid_level:${i}`);
    else if (r.minLevel > r.recommendedLevel) fail(`level_order:${i}`);
    if (prev !== null && isBoundedInt(r.minLevel, 1, MAX_LEVEL) && r.minLevel <= prev.minLevel) fail(`level_not_increasing:${i}`);

    const required = snapshotStringList(r.requiredRecords, isValidRecord);
    if (required === null) fail(`invalid_required_records:${i}`);
    if (i === 0) {
      if (r.prerequisiteRegionId !== null) fail('first_prerequisite');
      if (required !== null && required.length !== 0) fail('first_required_records');
    } else if (prev !== null) {
      if (r.prerequisiteRegionId !== prev.id) fail(`prerequisite_chain:${i}`);
      const expected = [`region_clear:${prev.id}`];
      if (required !== null && (required.length !== 1 || required[0] !== expected[0])) fail(`required_records_chain:${i}`);
    }
    const isFinal = i === REGION_COUNT - 1;
    if (isFinal) {
      if (r.bossId !== ACT3_BOSS_ID) fail('final_boss_id');
      if (r.completionRecord !== ACT3_BOSS_DEFEAT_RECORD) fail('final_completion_record');
    } else {
      if (r.bossId !== null) fail(`unexpected_boss:${i}`);
      if (isValidId(r.id) && r.completionRecord !== `region_clear:${r.id}`) fail(`completion_record:${i}`);
    }
    prev = isValidId(r.id) && isBoundedInt(r.minLevel, 1, MAX_LEVEL) ? r : null;
  });
  return deepFreeze({ ok: errors.length === 0, errors });
}

function copyRegion(r) {
  return deepFreeze({ ...r, requiredRecords: [...r.requiredRecords] });
}

export function listRegions() {
  return deepFreeze(ACT3_ABYSS_REGIONS.map(copyRegion));
}

export function getRegion(regionId) {
  if (!isValidId(regionId)) return null;
  const found = ACT3_ABYSS_REGIONS.find((r) => r.id === regionId);
  return found ? copyRegion(found) : null;
}

// --- Entry planning ---------------------------------------------------------
// input: { regionId, playerLevel, clearedRegionIds, records }
// Pure plan only: grants nothing, creates no record.

const PLAN_FIELDS = ['regionId', 'playerLevel', 'clearedRegionIds', 'records'];

function invalidPlan(reason) {
  return deepFreeze({
    ok: false, canEnter: false, regionId: null, reasons: [reason],
    missingRecords: [], requiredCanonicalRecord: null, grantsRecords: [],
    verificationLevel: VERIFICATION_LEVEL,
  });
}

export function planEntry(input) {
  const snap = snapshotObject(input, PLAN_FIELDS);
  if (snap === null) return invalidPlan('invalid_input');
  for (const f of PLAN_FIELDS) if (!(f in snap)) return invalidPlan('invalid_input');
  if (!isValidId(snap.regionId)) return invalidPlan('invalid_input');
  if (!isBoundedInt(snap.playerLevel, 1, MAX_LEVEL)) return invalidPlan('invalid_input');
  const cleared = snapshotStringList(snap.clearedRegionIds, isValidId);
  const records = snapshotStringList(snap.records, isValidRecord);
  if (cleared === null || records === null) return invalidPlan('invalid_input');
  const knownIds = new Set(ACT3_ABYSS_REGIONS.map((r) => r.id));
  if (cleared.some((id) => !knownIds.has(id))) return invalidPlan('invalid_input');

  const region = ACT3_ABYSS_REGIONS.find((r) => r.id === snap.regionId);
  if (!region) {
    return deepFreeze({
      ok: true, canEnter: false, regionId: snap.regionId, reasons: ['unknown_region'],
      missingRecords: [], requiredCanonicalRecord: null, grantsRecords: [],
      verificationLevel: VERIFICATION_LEVEL,
    });
  }

  const reasons = [];
  if (snap.playerLevel < region.minLevel) reasons.push('level_too_low');
  if (region.prerequisiteRegionId !== null && !cleared.includes(region.prerequisiteRegionId)) {
    reasons.push('prerequisite_not_cleared');
  }
  const missingRecords = region.requiredRecords.filter((rec) => !records.includes(rec));
  for (const rec of missingRecords) reasons.push(`missing_record:${rec}`);

  return deepFreeze({
    ok: true,
    canEnter: reasons.length === 0,
    regionId: region.id,
    reasons,
    missingRecords,
    // Final region: completion requires the canonical boss record. It is
    // required here, never granted/created by this plan.
    requiredCanonicalRecord: region.bossId === ACT3_BOSS_ID ? ACT3_BOSS_DEFEAT_RECORD : null,
    grantsRecords: [],
    verificationLevel: VERIFICATION_LEVEL,
  });
}

// Endgame unlock: requires the exact canonical boss defeat record.
export function planEndgameUnlock(input) {
  const snap = snapshotObject(input, ['records']);
  if (snap === null || !('records' in snap)) {
    return deepFreeze({
      ok: false, unlocked: false, reasons: ['invalid_input'],
      requiredCanonicalRecord: ACT3_BOSS_DEFEAT_RECORD, grantsRecords: [],
      verificationLevel: VERIFICATION_LEVEL,
    });
  }
  const records = snapshotStringList(snap.records, isValidRecord);
  if (records === null) {
    return deepFreeze({
      ok: false, unlocked: false, reasons: ['invalid_input'],
      requiredCanonicalRecord: ACT3_BOSS_DEFEAT_RECORD, grantsRecords: [],
      verificationLevel: VERIFICATION_LEVEL,
    });
  }
  const unlocked = records.includes(ACT3_BOSS_DEFEAT_RECORD);
  return deepFreeze({
    ok: true,
    unlocked,
    reasons: unlocked ? [] : [`missing_record:${ACT3_BOSS_DEFEAT_RECORD}`],
    requiredCanonicalRecord: ACT3_BOSS_DEFEAT_RECORD,
    grantsRecords: [],
    verificationLevel: VERIFICATION_LEVEL,
  });
}
