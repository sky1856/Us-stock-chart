// FFF1 — Act I worldmap regions v4.8 (pure data + pure logic, no DOM, no Math.random)
// 6 regions: coordinates (map u/v + world x/z meters), recommended level,
// unlock conditions. Numbers are test hypotheses until main-game integration.
// Unlock/clear records are canonical strings the main game must supply;
// this module never mints a clear record and never pays a reward.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

export const REGION_CLEAR_PREFIX = 'region_clear:';
export const MAX_LEVEL = 30;
export const TRAVEL_SPEED_MPS = 6;

const REGIONS = [
  { id: 'arden_town', name: '아르덴 성 마을', shortLabel: '아르덴', kind: 'town',
    u: 0.50, v: 0.78, x: 0, z: 0, levelMin: 1, levelMax: 5,
    unlockLevel: 1, requiresRegion: null, requiresRecord: null, bossId: null },
  { id: 'blood_wasteland', name: '피의 황무지', shortLabel: '황무지', kind: 'field',
    u: 0.38, v: 0.60, x: -420, z: -650, levelMin: 3, levelMax: 7,
    unlockLevel: 2, requiresRegion: 'arden_town', requiresRecord: null, bossId: null },
  { id: 'cursed_forest', name: '저주받은 숲', shortLabel: '숲', kind: 'field',
    u: 0.62, v: 0.45, x: 520, z: -1180, levelMin: 6, levelMax: 10,
    unlockLevel: 5, requiresRegion: 'blood_wasteland',
    requiresRecord: 'region_clear:blood_wasteland', bossId: null },
  { id: 'catacombs', name: '카타콤', shortLabel: '카타콤', kind: 'dungeon',
    u: 0.45, v: 0.32, x: -180, z: -1720, levelMin: 9, levelMax: 13,
    unlockLevel: 8, requiresRegion: 'cursed_forest',
    requiresRecord: 'region_clear:cursed_forest', bossId: null },
  { id: 'blood_corridor', name: '피의 회랑', shortLabel: '회랑', kind: 'dungeon',
    u: 0.55, v: 0.20, x: 240, z: -2260, levelMin: 12, levelMax: 16,
    unlockLevel: 11, requiresRegion: 'catacombs',
    requiresRecord: 'region_clear:catacombs', bossId: null },
  { id: 'abyss_altar', name: '심연 제단', shortLabel: '제단', kind: 'boss',
    u: 0.50, v: 0.08, x: 0, z: -2800, levelMin: 15, levelMax: 18,
    unlockLevel: 14, requiresRegion: 'blood_corridor',
    requiresRecord: 'region_clear:blood_corridor', bossId: 'blood_lord' },
];
for (const r of REGIONS) Object.freeze(r);
Object.freeze(REGIONS);
export const ACT1_REGIONS = REGIONS;

const BY_ID = new Map(REGIONS.map((r) => [r.id, r]));
const INDEX = new Map(REGIONS.map((r, i) => [r.id, i]));
const REGION_KEYS = ['id', 'name', 'shortLabel', 'kind', 'u', 'v', 'x', 'z',
  'levelMin', 'levelMax', 'unlockLevel', 'requiresRegion', 'requiresRecord', 'bossId'];
const KINDS = new Set(['town', 'field', 'dungeon', 'boss']);
const KOREAN = /^[가-힣][가-힣 ]*$/;

// --- descriptor snapshot: getters (incl. non-enumerable) are never executed ---
function snapshotObject(value, allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  let descs;
  try { descs = Object.getOwnPropertyDescriptors(value); } catch { return null; }
  const keys = Reflect.ownKeys(descs);
  if (keys.some((k) => typeof k !== 'string')) return null;
  const out = {};
  for (const k of keys) {
    if (!allowedKeys.includes(k)) return null;
    const d = descs[k];
    if (!('value' in d) || d.enumerable !== true) return null;
    out[k] = d.value;
  }
  return out;
}
function snapshotArray(value, maxLen) {
  if (!Array.isArray(value)) return null;
  let descs;
  try { descs = Object.getOwnPropertyDescriptors(value); } catch { return null; }
  const lenDesc = descs.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return null;
  for (const k of Reflect.ownKeys(descs)) {
    if (typeof k !== 'string') return null;
    if (k === 'length') continue;
    if (!/^(0|[1-9]\d*)$/.test(k) || Number(k) >= len) return null;
    const d = descs[k];
    if (!('value' in d) || d.enumerable !== true) return null;
  }
  const out = [];
  for (let i = 0; i < len; i++) {
    const d = descs[String(i)];
    if (!d) return null; // sparse hole
    out.push(d.value);
  }
  return out;
}
const isFiniteNum = (n) => typeof n === 'number' && Number.isFinite(n);
const isLevel = (n) => Number.isSafeInteger(n) && n >= 1 && n <= MAX_LEVEL;

export function validateRegion(region) {
  const r = snapshotObject(region, REGION_KEYS);
  if (!r) return { ok: false, reason: 'shape' };
  if (Object.keys(r).length !== REGION_KEYS.length) return { ok: false, reason: 'shape' };
  const canon = BY_ID.get(r.id);
  if (!canon) return { ok: false, reason: 'unknown-region' };
  if (typeof r.name !== 'string' || !KOREAN.test(r.name)) return { ok: false, reason: 'name' };
  if (typeof r.shortLabel !== 'string' || !KOREAN.test(r.shortLabel)) return { ok: false, reason: 'label' };
  if (!KINDS.has(r.kind)) return { ok: false, reason: 'kind' };
  if (!isFiniteNum(r.u) || r.u < 0 || r.u > 1 || !isFiniteNum(r.v) || r.v < 0 || r.v > 1) {
    return { ok: false, reason: 'map-coord' };
  }
  if (!isFiniteNum(r.x) || Math.abs(r.x) > 100000 || !isFiniteNum(r.z) || Math.abs(r.z) > 100000) {
    return { ok: false, reason: 'world-coord' };
  }
  if (!isLevel(r.levelMin) || !isLevel(r.levelMax) || r.levelMin > r.levelMax) {
    return { ok: false, reason: 'level-range' };
  }
  if (!isLevel(r.unlockLevel) || r.unlockLevel > r.levelMin + 1) return { ok: false, reason: 'unlock-level' };
  // Exact canonical spec: any tampered field is rejected, not silently used.
  for (const k of REGION_KEYS) {
    if (r[k] !== canon[k]) return { ok: false, reason: 'spec-mismatch', field: k };
  }
  return { ok: true, id: r.id };
}

export function validateCatalog(catalog = REGIONS) {
  const arr = snapshotArray(catalog, 64);
  if (!arr) return { ok: false, reason: 'shape' };
  if (arr.length !== REGIONS.length) return { ok: false, reason: 'count' };
  const seen = new Set();
  for (let i = 0; i < arr.length; i++) {
    const v = validateRegion(arr[i]);
    if (!v.ok) return { ok: false, reason: v.reason, index: i };
    if (seen.has(v.id)) return { ok: false, reason: 'duplicate', index: i };
    seen.add(v.id);
    if (v.id !== REGIONS[i].id) return { ok: false, reason: 'order', index: i };
    if (i > 0) {
      const prev = REGIONS[i - 1]; const cur = REGIONS[i];
      if (cur.levelMin < prev.levelMin || cur.unlockLevel <= prev.unlockLevel) {
        return { ok: false, reason: 'level-monotonic', index: i };
      }
      if (cur.requiresRegion !== prev.id) return { ok: false, reason: 'chain', index: i };
    }
  }
  return { ok: true, count: arr.length };
}

export function getRegion(id) {
  if (typeof id !== 'string') return null;
  const r = BY_ID.get(id);
  return r ? { ...r } : null;
}
export function listRegions() { return REGIONS.map((r) => ({ ...r })); }
export function clearRecordFor(id) {
  return BY_ID.has(id) && id !== 'arden_town' ? REGION_CLEAR_PREFIX + id : null;
}

// Parse shared ledger: foreign records ignored; malformed own-namespace
// records and non-prefix clear chains fail closed.
function parseRecords(records) {
  const arr = snapshotArray(records, 1000);
  if (!arr) return null;
  const cleared = new Set();
  const seenAll = new Set();
  for (const rec of arr) {
    if (typeof rec !== 'string' || rec.length === 0 || rec.length > 128) return null;
    if (seenAll.has(rec)) return null;
    seenAll.add(rec);
    if (!rec.startsWith(REGION_CLEAR_PREFIX)) continue; // other systems
    const id = rec.slice(REGION_CLEAR_PREFIX.length);
    if (!BY_ID.has(id) || id === 'arden_town' || id === 'abyss_altar') return null;
    cleared.add(id);
  }
  // Prefix closure: clearing region i requires every earlier clearable region.
  for (const id of cleared) {
    for (let i = 1; i < INDEX.get(id); i++) {
      if (!cleared.has(REGIONS[i].id)) return null;
    }
  }
  return cleared;
}
function parseDiscovered(discovered) {
  if (discovered === undefined) return new Set(['arden_town']);
  const arr = snapshotArray(discovered, 64);
  if (!arr) return null;
  const set = new Set();
  for (const id of arr) {
    if (typeof id !== 'string' || !BY_ID.has(id) || set.has(id)) return null;
    set.add(id);
  }
  if (!set.has('arden_town')) return null;
  for (const id of set) {
    for (let i = 0; i < INDEX.get(id); i++) {
      if (!set.has(REGIONS[i].id)) return null; // discovered must be a prefix
    }
  }
  return set;
}
function parseState(input, extraKeys) {
  const s = snapshotObject(input, ['level', 'records', 'discovered', ...extraKeys]);
  if (!s || !isLevel(s.level)) return null;
  const cleared = parseRecords(s.records === undefined ? [] : s.records);
  if (!cleared) return null;
  const discovered = parseDiscovered(s.discovered);
  if (!discovered) return null;
  // A cleared region must have been discovered (and its successor reachable).
  for (const id of cleared) if (!discovered.has(id)) return null;
  return { ...s, cleared, discovered };
}
function unlockOf(region, level, cleared) {
  const reasons = [];
  if (level < region.unlockLevel) reasons.push('level');
  if (region.requiresRecord && !cleared.has(region.requiresRegion)) reasons.push('record');
  return { unlocked: reasons.length === 0, reasons };
}

export function planUnlockState(input) {
  const s = parseState(input, []);
  if (!s) return { ok: false, reason: 'invalid-state', regions: [] };
  const regions = REGIONS.map((r) => {
    const u = unlockOf(r, s.level, s.cleared);
    return {
      id: r.id, unlocked: u.unlocked, reasons: u.reasons,
      discovered: s.discovered.has(r.id), cleared: s.cleared.has(r.id),
      recommendedLevel: [r.levelMin, r.levelMax],
      requiresRecord: r.requiresRecord,
    };
  });
  return { ok: true, regions, grantsRecord: null };
}

export function planMapMarkers(input) {
  const s = parseState(input, ['zoom']);
  if (!s || !Number.isSafeInteger(s.zoom) || s.zoom < 0 || s.zoom > 2) {
    return { ok: false, reason: 'invalid-state', markers: [] };
  }
  const markers = REGIONS.map((r) => {
    const discovered = s.discovered.has(r.id);
    const u = unlockOf(r, s.level, s.cleared);
    return {
      id: r.id, u: r.u, v: r.v, kind: r.kind,
      label: discovered ? (s.zoom === 0 ? r.shortLabel : r.name) : '미발견 지역',
      discovered, unlocked: u.unlocked,
      recommendedLevel: discovered ? [r.levelMin, r.levelMax] : null,
    };
  });
  return { ok: true, markers };
}

export function planTravel(input) {
  const s = parseState(input, ['fromId', 'toId', 'inCombat']);
  if (!s) return { ok: false, reason: 'invalid-state' };
  const from = BY_ID.get(s.fromId); const to = BY_ID.get(s.toId);
  if (!from || !to) return { ok: false, reason: 'unknown-region' };
  if (s.inCombat !== undefined && typeof s.inCombat !== 'boolean') {
    return { ok: false, reason: 'invalid-state' };
  }
  if (from.id === to.id) return { ok: false, reason: 'same-region', distanceM: 0, etaSec: 0 };
  if (s.inCombat) return { ok: false, reason: 'in-combat' };
  if (!s.discovered.has(from.id)) return { ok: false, reason: 'from-undiscovered' };
  // Adjacent chain only; longer trips must hop region by region.
  if (Math.abs(INDEX.get(from.id) - INDEX.get(to.id)) !== 1) {
    return { ok: false, reason: 'not-adjacent' };
  }
  const u = unlockOf(to, s.level, s.cleared);
  if (!u.unlocked) return { ok: false, reason: 'locked', reasons: u.reasons, requiresRecord: to.requiresRecord };
  const distanceM = Math.round(Math.hypot(to.x - from.x, to.z - from.z));
  return {
    ok: true, fromId: from.id, toId: to.id, distanceM,
    etaSec: Math.ceil(distanceM / TRAVEL_SPEED_MPS),
    discovers: !s.discovered.has(to.id), grantsRecord: null,
  };
}
