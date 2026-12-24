// III10 — Act I v4.9 full bridge contract.
//
// Pure manifest validation for the III1~III9 modules and the v4.9
// part 1~5 engine-integration contract. III1~III9 are built in parallel
// (separate, unmerged PRs) and are NOT imported here; the integrator
// supplies a manifest describing each module (file, category, export
// names, spec flags, budgets) and each v4.9 part (role, inputs,
// outputs, budgets), and this module fails closed on any inconsistency
// with the expected-schema registry below.
//
// Registry file/category/part mapping follows the III assignment
// (PR #1 comment 7909131189) and the real III1~III9 module files /
// export names; counts are assignment-derived floors and budgets are
// still hypotheses to re-check at integration. Passing this check is
// module-level QA only — it never proves main-game integration or
// real-device readiness (see VERIFICATION_LEVELS / planBridgeGate).
//
// Canonical facts enforced (from prior DOT reviews):
// - Act I boss id is `blood_lord` (display 아즈고라스, alias `azgorath`
//   must never be used as the canonical id); defeat record is exactly
//   `boss_defeat:blood_lord` and no bridge module may mint it.
// - Current classes are warrior/mage/rogue/ranger. `archer` is only an
//   alias for ranger and `paladin` is a future class; neither may
//   appear as a current class.
// - Cape is cosmetic-only and must not become a saved equipment slot.
// - Save size limit 100,000 chars and receipt-ledger limit 1,000
//   entries must match on the serialize and restore sides.
// - Ending settlement uses the single receipt path `act1_ending`.
// - Set-item tiers are 2/3/5.
// - Every III module is a pure function pack: no DOM, no Math.random,
//   deterministic, fail-closed on hostile input, and its mobile
//   budget never exceeds its desktop budget.
//
// No DOM, no Math.random, no imports.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'main-integration-required',
  device: 'real-device-required',
});

export const CANONICAL = Object.freeze({
  bossId: 'blood_lord',
  bossRecord: 'boss_defeat:blood_lord',
  bossAlias: 'azgorath',
  classes: Object.freeze(['warrior', 'mage', 'rogue', 'ranger']),
  classAlias: Object.freeze({ archer: 'ranger' }),
  futureClasses: Object.freeze(['paladin']),
  capeCosmeticOnly: true,
  saveMaxChars: 100000,
  ledgerMax: 1000,
  endingReceipt: 'act1_ending',
  setTiers: Object.freeze([2, 3, 5]),
});

// Spec flags every III module must declare true. Unknown extra flags
// are rejected so a manifest cannot forge a capability this contract
// does not know about.
export const REQUIRED_FLAGS = Object.freeze([
  'pure',
  'domFree',
  'randomFree',
  'deterministic',
  'failClosed',
]);

// Expected-schema registry for III1~III9 (assignment mapping, see header).
// `part` is the v4.9 engine part the module bridges to; `budgetCap`
// bounds the desktop budget (mobile must be <= desktop <= cap);
// `bossBound` modules must declare the canonical boss id.
export const EXPECTED_MODULES = Object.freeze([
  Object.freeze({
    id: 'III1', file: 'act1_shore_magic_presets_v49.js', category: 'shore-magic', part: 2,
    exports: Object.freeze(['FOAM_ZONES', 'MAGIC_CIRCLE_PRESETS', 'planFoamZone', 'planMagicCircle']),
    minCount: 4, budgetCap: 32, bossBound: false,
  }),
  Object.freeze({
    id: 'III2', file: 'act1_foot_ik_terrain_v49.js', category: 'foot-ik-terrain', part: 2,
    exports: Object.freeze(['TERRAIN_SEGMENTS', 'sampleHeight', 'planFootIk']),
    minCount: 3, budgetCap: 16, bossBound: false,
  }),
  Object.freeze({
    id: 'III3', file: 'act1_destructible_props_v49.js', category: 'destructible-props', part: 3,
    exports: Object.freeze(['PROP_PLACEMENTS', 'DROP_TABLES', 'planBreak']),
    minCount: 4, budgetCap: 128, bossBound: false,
  }),
  Object.freeze({
    id: 'III4', file: 'act1_swept_projectiles_v49.js', category: 'swept-projectiles', part: 3,
    exports: Object.freeze(['PROJECTILE_PRESETS', 'segmentCircleSweep', 'planSubsteps']),
    minCount: 4, budgetCap: 64, bossBound: true,
  }),
  Object.freeze({
    id: 'III5', file: 'act1_fog_of_war_zones_v49.js', category: 'fog-of-war', part: 4,
    exports: Object.freeze(['ACT1_FOG_ZONES', 'INITIAL_REVEALED_ZONE_IDS', 'planVisibility']),
    minCount: 6, budgetCap: 32, bossBound: false,
  }),
  Object.freeze({
    id: 'III6', file: 'act1_combat_decals_presets_v49.js', category: 'combat-decals', part: 4,
    exports: Object.freeze(['DECAL_PRESETS', 'planDecalSpawn', 'planDecalExpiry']),
    minCount: 3, budgetCap: 64, bossBound: false,
  }),
  Object.freeze({
    id: 'III7', file: 'act1_crowd_formations_v49.js', category: 'crowd-formations', part: 4,
    exports: Object.freeze(['CROWD_FORMATIONS', 'planSlotAssignments', 'planRepulsionVectors']),
    minCount: 3, budgetCap: 50, bossBound: true,
  }),
  Object.freeze({
    id: 'III8', file: 'act1_weapon_enchants_v49.js', category: 'weapon-enchants', part: 5,
    exports: Object.freeze(['WEAPON_ENCHANTS', 'computeEnchantDamage', 'planGlow']),
    minCount: 4, budgetCap: 16, bossBound: false,
  }),
  Object.freeze({
    id: 'III9', file: 'act1_cinematic_cues_v49.js', category: 'cinematic-cues', part: 5,
    exports: Object.freeze(['CINEMATIC_CUES', 'sampleCinematicCue', 'planCinematicCue']),
    minCount: 3, budgetCap: 16, bossBound: true,
  }),
]);

// v4.9 part 1~5 integration contract. Part 2 = shore foam / magic
// circle / foot IK (III1~III2), part 3 = destructible props / swept
// projectiles (III3~III4), part 4 = fog of war / combat decals /
// crowd RVO (III5~III7), part 5 = weapon enchants / cinematic cues
// (III8~III9, plus engine-side AO). Part 5 integration is not yet
// verified, so it must declare `reserved-unverified` until separately
// verified — a manifest claiming part 5 is verified without the
// matching verification flag is rejected as forged, and release
// stays gated. Part 1 (terrain/lights/cloth) has no III module.
export const V49_PART_CONTRACTS = Object.freeze([
  Object.freeze({
    part: 1, role: 'terrain-lights-cloth',
    inputs: Object.freeze(['zoneId', 'splatWeights', 'lightAnchors', 'clothPreset']),
    outputs: Object.freeze(['normalizedSplatWeights', 'lightSlots', 'clothParams']),
    budgetCap: 128,
  }),
  Object.freeze({
    part: 2, role: 'foam-magiccircle-footik',
    inputs: Object.freeze(['foamZoneId', 'magicMode', 'terrainSegmentId', 'footTargets']),
    outputs: Object.freeze(['foamIntensity', 'magicCirclePlan', 'ikPose']),
    budgetCap: 64,
  }),
  Object.freeze({
    part: 3, role: 'destruction-sweep',
    inputs: Object.freeze(['propHits', 'projectilePresetId', 'sweepPath']),
    outputs: Object.freeze(['debrisPlan', 'dropPlan', 'sweepHits']),
    budgetCap: 256,
  }),
  Object.freeze({
    part: 4, role: 'fog-decals-crowd-rvo',
    inputs: Object.freeze(['playerPos', 'fogZoneId', 'decalEvents', 'agentStates']),
    outputs: Object.freeze(['exploredMask', 'decalSlots', 'steeringVelocities']),
    budgetCap: 128,
  }),
  Object.freeze({
    part: 5, role: 'enchant-ao-cinematic',
    inputs: Object.freeze(['enchantId', 'enchantGrade', 'cinematicCueId']),
    outputs: Object.freeze(['glowPlan', 'enchantDamage', 'cinematicPlan']),
    budgetCap: 32,
  }),
]);

export const OWN_RECEIPT_PREFIXES = Object.freeze(['act1_ending', 'boss_phase:', 'waypoint_first:']);

const MAX_DEPTH = 12;
const MAX_ARRAY = 10000;
const MAX_STRING = 500;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Descriptor-only deep snapshot. Accessor properties (including
// throwing getters) are rejected without ever being executed; sparse
// arrays, cycles, symbol keys, non-plain objects, functions and
// non-finite/huge numbers fail closed. Returns { ok, value? }.
function snapshot(value, depth, seen) {
  if (value === null || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'string') {
    return value.length <= MAX_STRING ? { ok: true, value } : { ok: false };
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= 1e12
      ? { ok: true, value }
      : { ok: false };
  }
  if (typeof value !== 'object' || depth > MAX_DEPTH) return { ok: false };
  if (seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > MAX_ARRAY) return { ok: false };
      const out = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !('value' in desc)) return { ok: false }; // hole or getter
        const child = snapshot(desc.value, depth + 1, seen);
        if (!child.ok) return { ok: false };
        out[i] = child.value;
      }
      // Extra own keys on an array (beyond indices/length) are forged
      // shape, not data this contract reads.
      for (const key of Object.keys(value)) {
        const n = Number(key);
        if (!Number.isSafeInteger(n) || n < 0 || n >= value.length || String(n) !== key) {
          return { ok: false };
        }
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    if (Object.getOwnPropertySymbols(value).length > 0) return { ok: false };
    const out = {};
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Object.keys(descriptors)) {
      if (FORBIDDEN_KEYS.has(key)) return { ok: false };
      const desc = descriptors[key];
      if (!('value' in desc)) return { ok: false }; // accessor: never executed
      const child = snapshot(desc.value, depth + 1, seen);
      if (!child.ok) return { ok: false };
      out[key] = child.value;
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function isIdString(v) {
  return typeof v === 'string' && /^[a-z][a-z0-9_:-]{0,63}$/.test(v) && !FORBIDDEN_KEYS.has(v);
}
function isExportName(v) {
  return typeof v === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(v)
    && v !== 'default' && !FORBIDDEN_KEYS.has(v);
}
function uniqueStrings(list, check) {
  return Array.isArray(list) && list.every(check) && new Set(list).size === list.length;
}
function sameSet(list, expected) {
  return Array.isArray(list) && list.length === expected.length
    && expected.every((item) => list.includes(item));
}
function coversAll(list, expected) {
  return Array.isArray(list) && expected.every((item) => list.includes(item));
}
function isIntInRange(v, lo, hi) {
  return Number.isSafeInteger(v) && v >= lo && v <= hi;
}

// Budgets: positive integers, mobile <= desktop <= cap. A mobile
// budget above desktop (or any non-integer/huge value) fails closed.
function validateBudgets(budgets, cap, label, errors) {
  if (!isPlainObject(budgets)) { errors.push(`${label}:budgets`); return; }
  if (!isIntInRange(budgets.mobile, 1, cap) || !isIntInRange(budgets.desktop, 1, cap)) {
    errors.push(`${label}:budget-range`);
    return;
  }
  if (budgets.mobile > budgets.desktop) errors.push(`${label}:mobile-exceeds-desktop`);
}

function validateModules(modules, errors) {
  if (!Array.isArray(modules)) { errors.push('modules:not-array'); return; }
  const byId = new Map();
  for (const entry of modules) {
    if (!isPlainObject(entry) || typeof entry.id !== 'string') {
      errors.push('modules:bad-entry');
      continue;
    }
    if (byId.has(entry.id)) errors.push(`modules:duplicate:${entry.id}`);
    byId.set(entry.id, entry);
  }
  const claimedExports = new Map();
  for (const expected of EXPECTED_MODULES) {
    const entry = byId.get(expected.id);
    if (!entry) { errors.push(`modules:missing:${expected.id}`); continue; }
    if (entry.file !== expected.file) errors.push(`modules:file:${expected.id}`);
    if (entry.category !== expected.category) errors.push(`modules:category:${expected.id}`);
    if (entry.part !== expected.part) errors.push(`modules:part:${expected.id}`);
    if (!isIntInRange(entry.count, expected.minCount, MAX_ARRAY)) {
      errors.push(`modules:count:${expected.id}`);
    }
    // Exports: every expected name present, no duplicates, valid
    // identifiers only, and no export claimed by two modules (an
    // ambiguous/forged claim the integrator cannot resolve).
    if (!uniqueStrings(entry.exports, isExportName)) {
      errors.push(`modules:exports-shape:${expected.id}`);
    } else {
      if (!coversAll(entry.exports, expected.exports)) {
        errors.push(`modules:exports-missing:${expected.id}`);
      }
      for (const name of entry.exports) {
        const owner = claimedExports.get(name);
        if (owner && owner !== expected.id) errors.push(`modules:exports-forged:${name}`);
        claimedExports.set(name, expected.id);
      }
    }
    // Spec flags: exactly the required set, all true.
    const flags = entry.flags;
    if (!isPlainObject(flags) || !sameSet(Object.keys(flags), REQUIRED_FLAGS)
        || !REQUIRED_FLAGS.every((f) => flags[f] === true)) {
      errors.push(`modules:flags:${expected.id}`);
    }
    validateBudgets(entry.budgets, expected.budgetCap, `modules:${expected.id}`, errors);
    // Boss-bound modules must name the canonical boss; any module
    // naming a boss must name blood_lord, never the azgorath alias,
    // and none may mint the defeat record.
    if (expected.bossBound && entry.bossId !== CANONICAL.bossId) {
      errors.push(`modules:boss-id:${expected.id}`);
    } else if (entry.bossId !== undefined && entry.bossId !== CANONICAL.bossId) {
      errors.push(`modules:boss-id:${expected.id}`);
    }
    if (entry.grantsBossRecord !== undefined && entry.grantsBossRecord !== false) {
      errors.push(`modules:mints-record:${expected.id}`);
    }
    if (entry.ids !== undefined) {
      if (!uniqueStrings(entry.ids, isIdString)) errors.push(`modules:ids:${expected.id}`);
      else if (Number.isSafeInteger(entry.count) && entry.ids.length > entry.count) {
        errors.push(`modules:ids-exceed-count:${expected.id}`);
      }
    }
  }
  for (const id of byId.keys()) {
    if (!EXPECTED_MODULES.some((m) => m.id === id)) errors.push(`modules:unknown:${id}`);
  }
}

function validateParts(parts, verification, errors) {
  if (!Array.isArray(parts)) { errors.push('parts:not-array'); return; }
  const byPart = new Map();
  for (const entry of parts) {
    if (!isPlainObject(entry) || !Number.isSafeInteger(entry.part)) {
      errors.push('parts:bad-entry');
      continue;
    }
    if (byPart.has(entry.part)) errors.push(`parts:duplicate:${entry.part}`);
    byPart.set(entry.part, entry);
  }
  for (const expected of V49_PART_CONTRACTS) {
    const entry = byPart.get(expected.part);
    if (!entry) { errors.push(`parts:missing:${expected.part}`); continue; }
    if (entry.role !== expected.role) errors.push(`parts:role:${expected.part}`);
    if (!uniqueStrings(entry.inputs, isExportName) || !coversAll(entry.inputs, expected.inputs)) {
      errors.push(`parts:inputs:${expected.part}`);
    }
    if (!uniqueStrings(entry.outputs, isExportName) || !coversAll(entry.outputs, expected.outputs)) {
      errors.push(`parts:outputs:${expected.part}`);
    }
    validateBudgets(entry.budgets, expected.budgetCap, `parts:${expected.part}`, errors);
    if (expected.part === 5) {
      // Part 5: only two honest states until verified. `verified` additionally
      // requires the verification flag, so the claim cannot be forged
      // inside the part entry alone.
      if (entry.status === 'verified') {
        if (!isPlainObject(verification) || verification.part5Verified !== true) {
          errors.push('parts:part5-forged-verified');
        }
      } else if (entry.status !== 'reserved-unverified') {
        errors.push('parts:part5-status');
      }
    } else if (entry.status !== undefined && entry.status !== 'contract' && entry.status !== 'verified') {
      errors.push(`parts:status:${expected.part}`);
    }
  }
  for (const part of byPart.keys()) {
    if (!V49_PART_CONTRACTS.some((p) => p.part === part)) errors.push(`parts:unknown:${part}`);
  }
}

function validateExisting(existing, errors) {
  if (!isPlainObject(existing)) { errors.push('existing:not-object'); return; }
  if (existing.bossId !== CANONICAL.bossId) errors.push('existing:boss-id');
  if (existing.bossRecord !== CANONICAL.bossRecord) errors.push('existing:boss-record');
  if (!sameSet(existing.classes, CANONICAL.classes)) errors.push('existing:classes');
  if (existing.capeCosmeticOnly !== true) errors.push('existing:cape-not-cosmetic');
  if (existing.saveMaxChars !== CANONICAL.saveMaxChars) errors.push('existing:save-max-chars');
  if (existing.ledgerMax !== CANONICAL.ledgerMax) errors.push('existing:ledger-max');
  if (existing.endingReceipt !== CANONICAL.endingReceipt) errors.push('existing:ending-receipt');
  const tiers = existing.setTiers;
  if (!Array.isArray(tiers) || tiers.length !== CANONICAL.setTiers.length
      || !CANONICAL.setTiers.every((t, i) => tiers[i] === t)) {
    errors.push('existing:set-tiers');
  }
}

function validateReceipts(receipts, errors) {
  if (receipts === undefined) return { own: 0, foreign: 0 };
  if (!Array.isArray(receipts) || receipts.length > CANONICAL.ledgerMax
      || !receipts.every((r) => typeof r === 'string' && r.length > 0 && r.length <= 128)) {
    errors.push('receipts:shape');
    return { own: 0, foreign: 0 };
  }
  // Shared ledger: foreign systems' receipts are ignored, never
  // treated as forged; our own prefixes must be unique (exactly-once).
  const own = receipts.filter((r) => OWN_RECEIPT_PREFIXES.some((p) => r === p || r.startsWith(p)));
  if (new Set(own).size !== own.length) errors.push('receipts:duplicate-own');
  const ending = receipts.filter((r) => r === CANONICAL.endingReceipt || r.startsWith('act1_ending:'));
  if (ending.length > 1) errors.push('receipts:ending-not-single');
  return { own: own.length, foreign: receipts.length - own.length };
}

// A fresh manifest matching the registry, for integrators
// and QA. Budgets/counts are starting hypotheses, not measurements;
// verification flags start false so the gate stays closed.
export function buildExpectedManifest() {
  return {
    modules: EXPECTED_MODULES.map((m) => ({
      id: m.id,
      file: m.file,
      category: m.category,
      part: m.part,
      exports: [...m.exports],
      count: m.minCount,
      flags: Object.fromEntries(REQUIRED_FLAGS.map((f) => [f, true])),
      budgets: { mobile: Math.max(1, Math.floor(m.budgetCap / 2)), desktop: m.budgetCap },
      ...(m.bossBound ? { bossId: CANONICAL.bossId, grantsBossRecord: false } : {}),
    })),
    parts: V49_PART_CONTRACTS.map((p) => ({
      part: p.part,
      role: p.role,
      inputs: [...p.inputs],
      outputs: [...p.outputs],
      budgets: { mobile: Math.max(1, Math.floor(p.budgetCap / 2)), desktop: p.budgetCap },
      status: p.part === 5 ? 'reserved-unverified' : 'contract',
    })),
    existing: {
      bossId: CANONICAL.bossId,
      bossRecord: CANONICAL.bossRecord,
      classes: [...CANONICAL.classes],
      capeCosmeticOnly: true,
      saveMaxChars: CANONICAL.saveMaxChars,
      ledgerMax: CANONICAL.ledgerMax,
      endingReceipt: CANONICAL.endingReceipt,
      setTiers: [...CANONICAL.setTiers],
    },
    receipts: [],
    verification: {
      moduleQaPassed: false,
      integrationVerified: false,
      deviceVerified: false,
      part5Verified: false,
    },
  };
}

// Validate a bridge manifest. Never throws on hostile input.
export function validateBridgeManifest(manifest) {
  const snap = snapshot(manifest, 0, new Set());
  if (!snap.ok || !isPlainObject(snap.value)) {
    return { ok: false, errors: ['manifest:shape'], ownReceipts: 0, foreignReceipts: 0 };
  }
  const errors = [];
  validateModules(snap.value.modules, errors);
  validateParts(snap.value.parts, snap.value.verification, errors);
  validateExisting(snap.value.existing, errors);
  const counts = validateReceipts(snap.value.receipts, errors);
  return {
    ok: errors.length === 0,
    errors,
    ownReceipts: counts.own,
    foreignReceipts: counts.foreign,
  };
}

// Readiness gate. Module readiness, main-game integration and
// real-device release are separate levels: a passing manifest alone
// never means bridge- or release-ready, and the reserved v4.9 part 5
// must be separately verified before release.
export function evaluateBridge(manifest) {
  const snap = snapshot(manifest, 0, new Set());
  const validation = validateBridgeManifest(manifest);
  const verification = snap.ok && isPlainObject(snap.value) && isPlainObject(snap.value.verification)
    ? snap.value.verification
    : {};
  const part5Verified = verification.part5Verified === true;
  const moduleReady = validation.ok && verification.moduleQaPassed === true;
  const bridgeReady = moduleReady && verification.integrationVerified === true;
  const releaseReady = bridgeReady && verification.deviceVerified === true && part5Verified;
  return {
    ok: validation.ok,
    errors: validation.errors,
    ownReceipts: validation.ownReceipts,
    foreignReceipts: validation.foreignReceipts,
    moduleReady,
    bridgeReady,
    releaseReady,
    part5Verified,
    verificationLevel: releaseReady
      ? VERIFICATION_LEVELS.device
      : bridgeReady
        ? VERIFICATION_LEVELS.integration
        : VERIFICATION_LEVELS.module,
  };
}

export function planBridgeGate(manifest) {
  const result = evaluateBridge(manifest);
  const blockers = [...result.errors];
  if (result.ok && !result.moduleReady) blockers.push('gate:module-qa-not-passed');
  if (result.moduleReady && !result.bridgeReady) blockers.push('gate:integration-unverified');
  if (result.bridgeReady && !result.part5Verified) blockers.push('gate:part5-unverified');
  if (result.bridgeReady && result.part5Verified && !result.releaseReady) {
    blockers.push('gate:device-unverified');
  }
  return { ...result, blockers, canRelease: result.releaseReady };
}
