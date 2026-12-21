// HHH10 — Act I v4.8/v4.9 bridge contract.
//
// Pure manifest validation for the HHH1~HHH9 modules plus the existing
// Act I contracts they must stay consistent with. HHH1~HHH9 are built in
// parallel and are NOT imported here; the integrator supplies a manifest
// describing them, and this module fails closed on any inconsistency.
//
// Canonical facts enforced (from prior DOT reviews):
// - Act I boss id is `blood_lord` (display 아즈고라스, alias `azgorath`
//   must never be used as the canonical id); defeat record is exactly
//   `boss_defeat:blood_lord` and no reward module may mint it.
// - Current classes are warrior/mage/rogue/ranger. `archer` is only an
//   alias for ranger and `paladin` is a future class; neither may appear
//   as a current class.
// - Cape is cosmetic-only and must not become a saved equipment slot.
// - Save size limit 100,000 chars and receipt-ledger limit 1,000 entries
//   must match on the serialize and restore sides.
// - Ending settlement uses the single receipt path `act1_ending`.
// - Set-item tiers are 2/3/5.
//
// Numbers below are test hypotheses until main-game integration and
// real-device verification. No DOM, no Math.random.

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

// HHH1~HHH3 target v4.9 (dynamic light pool / splat / cloth), the rest
// stay on the v4.8 Act I contract. minCount is a floor, not a target.
export const EXPECTED_MODULES = Object.freeze([
  Object.freeze({ id: 'HHH1', file: 'act1_torch_light_anchors_v49.js', version: 'v4.9', minCount: 12 }),
  Object.freeze({ id: 'HHH2', file: 'act1_terrain_splat_zones_v49.js', version: 'v4.9', minCount: 4 }),
  Object.freeze({ id: 'HHH3', file: 'act1_cloth_cape_presets_v49.js', version: 'v4.9', minCount: 6 }),
  Object.freeze({ id: 'HHH4', file: 'act1_boss_phase_rewards_v48.js', version: 'v4.8', minCount: 6 }),
  Object.freeze({ id: 'HHH5', file: 'act1_companion_banter_v48.js', version: 'v4.8', minCount: 36 }),
  Object.freeze({ id: 'HHH6', file: 'act1_vendor_restock_v48.js', version: 'v4.8', minCount: 9 }),
  Object.freeze({ id: 'HHH7', file: 'act1_waypoint_discovery_v48.js', version: 'v4.8', minCount: 6 }),
  Object.freeze({ id: 'HHH8', file: 'act1_combat_telemetry_v48.js', version: 'v4.8', minCount: 4 }),
  Object.freeze({ id: 'HHH9', file: 'act1_accessibility_hud_v48.js', version: 'v4.8', minCount: 3 }),
]);

export const LIGHT_ZONES = Object.freeze(['town', 'catacombs', 'shrine']);
export const SPLAT_CHANNELS = Object.freeze(['stone', 'grass', 'mud', 'water']);
export const TELEMETRY_METRICS = Object.freeze(['dps', 'damageTaken', 'dodgeRate', 'clearTimeSec']);
export const ACCESSIBILITY_PRESETS = Object.freeze(['one_hand', 'large_text', 'colorblind_outline']);
export const OWN_RECEIPT_PREFIXES = Object.freeze(['act1_ending', 'boss_phase:', 'waypoint_first:']);

const MAX_DEPTH = 12;
const MAX_ARRAY = 10000;
const MAX_STRING = 500;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Descriptor-only deep snapshot. Accessor properties (including throwing
// getters) are rejected without ever being executed; sparse arrays,
// cycles, symbol keys, non-plain objects and non-finite/huge numbers
// fail closed. Returns { ok:true, value } or { ok:false }.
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
function uniqueIds(list) {
  return Array.isArray(list) && list.every(isIdString) && new Set(list).size === list.length;
}
function sameSet(list, expected) {
  return Array.isArray(list) && list.length === expected.length
    && expected.every((item) => list.includes(item));
}
function inRange(v, lo, hi) {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
}
function isIntInRange(v, lo, hi) {
  return Number.isSafeInteger(v) && v >= lo && v <= hi;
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
  for (const expected of EXPECTED_MODULES) {
    const entry = byId.get(expected.id);
    if (!entry) { errors.push(`modules:missing:${expected.id}`); continue; }
    if (entry.file !== expected.file) errors.push(`modules:file:${expected.id}`);
    if (entry.version !== expected.version) errors.push(`modules:version:${expected.id}`);
    if (!isIntInRange(entry.count, expected.minCount, MAX_ARRAY)) {
      errors.push(`modules:count:${expected.id}`);
    }
    if (entry.ids !== undefined) {
      if (!uniqueIds(entry.ids)) errors.push(`modules:ids:${expected.id}`);
      else if (Number.isSafeInteger(entry.count) && entry.ids.length > entry.count) {
        errors.push(`modules:ids-exceed-count:${expected.id}`);
      }
    }
  }
  for (const id of byId.keys()) {
    if (!EXPECTED_MODULES.some((m) => m.id === id)) errors.push(`modules:unknown:${id}`);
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

function validateLinks(links, errors) {
  if (!isPlainObject(links)) { errors.push('links:not-object'); return; }

  // HHH1 light anchors: only the three canonical zones, each covered.
  if (!sameSet(links.lightZones, LIGHT_ZONES)) errors.push('links:light-zones');

  // HHH2 splat: exactly four channels, weights in [0,1] summing to 1.
  const splat = links.splatWeights;
  if (!isPlainObject(splat) || !sameSet(Object.keys(splat), SPLAT_CHANNELS)) {
    errors.push('links:splat-channels');
  } else {
    let sum = 0;
    let bad = false;
    for (const channel of SPLAT_CHANNELS) {
      if (!inRange(splat[channel], 0, 1)) bad = true;
      else sum += splat[channel];
    }
    if (bad) errors.push('links:splat-weight-range');
    else if (Math.abs(sum - 1) > 1e-9) errors.push('links:splat-sum');
  }

  // HHH3 cloth: cape stays cosmetic; spring-damper params bounded.
  const cloth = links.cloth;
  if (!isPlainObject(cloth)) errors.push('links:cloth');
  else {
    if (cloth.capeCosmeticOnly !== true) errors.push('links:cloth-cape');
    if (!inRange(cloth.springK, 1, 200)) errors.push('links:cloth-spring');
    if (!inRange(cloth.damping, 0, 2)) errors.push('links:cloth-damping');
    if (!inRange(cloth.maxAngleDeg, 10, 90)) errors.push('links:cloth-angle');
  }

  // HHH4 boss phase rewards: canonical boss, phases 1..3, fixed unique
  // receipt keys, and the module must not mint the defeat record.
  const rewards = links.bossRewards;
  if (!isPlainObject(rewards)) errors.push('links:boss-rewards');
  else {
    if (rewards.bossId !== CANONICAL.bossId) errors.push('links:boss-rewards-id');
    const phases = rewards.phases;
    if (!Array.isArray(phases) || phases.length !== 3
        || phases[0] !== 1 || phases[1] !== 2 || phases[2] !== 3) {
      errors.push('links:boss-rewards-phases');
    }
    if (!uniqueIds(rewards.receiptKeys)
        || !rewards.receiptKeys.every((k) => k.startsWith('boss_phase:'))) {
      errors.push('links:boss-rewards-receipts');
    }
    if (rewards.grantsBossRecord !== false) errors.push('links:boss-rewards-mints-record');
  }

  // HHH5 banter: 3 companions, exactly 36 lines, sane cooldown.
  const banter = links.banter;
  if (!isPlainObject(banter)) errors.push('links:banter');
  else {
    if (!uniqueIds(banter.companions) || banter.companions.length !== 3) {
      errors.push('links:banter-companions');
    }
    if (banter.lineCount !== 36) errors.push('links:banter-lines');
    if (!inRange(banter.cooldownSec, 5, 300)) errors.push('links:banter-cooldown');
  }

  // HHH6 vendors: 3 vendors, discount/restock bounded.
  const vendors = links.vendors;
  if (!isPlainObject(vendors)) errors.push('links:vendors');
  else {
    if (!uniqueIds(vendors.ids) || vendors.ids.length !== 3) errors.push('links:vendor-ids');
    if (!inRange(vendors.maxDiscountPct, 0, 30)) errors.push('links:vendor-discount');
    if (!inRange(vendors.restockHours, 1, 72)) errors.push('links:vendor-restock');
  }

  // HHH7 waypoints: exactly 6, first-discovery receipt prefix fixed.
  const waypoints = links.waypoints;
  if (!isPlainObject(waypoints)) errors.push('links:waypoints');
  else {
    if (!uniqueIds(waypoints.ids) || waypoints.ids.length !== 6) {
      errors.push('links:waypoint-ids');
    }
    if (waypoints.firstDiscoveryReceiptPrefix !== 'waypoint_first:') {
      errors.push('links:waypoint-receipt-prefix');
    }
  }

  // HHH8 telemetry: all four canonical metrics present.
  const telemetry = links.telemetry;
  if (!isPlainObject(telemetry) || !Array.isArray(telemetry.metrics)
      || !TELEMETRY_METRICS.every((m) => telemetry.metrics.includes(m))
      || !telemetry.metrics.every((m) => typeof m === 'string')) {
    errors.push('links:telemetry-metrics');
  }

  // HHH9 accessibility: three presets, touch target >= 44px, font scale
  // and outline width bounded.
  const a11y = links.accessibility;
  if (!isPlainObject(a11y)) errors.push('links:accessibility');
  else {
    if (!Array.isArray(a11y.presets)
        || !ACCESSIBILITY_PRESETS.every((p) => a11y.presets.includes(p))) {
      errors.push('links:a11y-presets');
    }
    if (!inRange(a11y.minTouchPx, 44, 200)) errors.push('links:a11y-touch');
    if (!inRange(a11y.fontScale, 1, 1.6)) errors.push('links:a11y-font-scale');
    if (!inRange(a11y.outlinePx, 2, 8)) errors.push('links:a11y-outline');
  }
}

function validateReceipts(receipts, errors) {
  if (receipts === undefined) return { own: 0, foreign: 0 };
  if (!Array.isArray(receipts) || receipts.length > CANONICAL.ledgerMax
      || !receipts.every((r) => typeof r === 'string' && r.length > 0 && r.length <= 128)) {
    errors.push('receipts:shape');
    return { own: 0, foreign: 0 };
  }
  // Shared ledger: foreign systems' receipts are ignored, never treated
  // as forged; our own prefixes must be unique (exactly-once payment).
  const own = receipts.filter((r) => OWN_RECEIPT_PREFIXES.some((p) => r === p || r.startsWith(p)));
  if (new Set(own).size !== own.length) errors.push('receipts:duplicate-own');
  const ending = receipts.filter((r) => r === CANONICAL.endingReceipt || r.startsWith('act1_ending:'));
  if (ending.length > 1) errors.push('receipts:ending-not-single');
  return { own: own.length, foreign: receipts.length - own.length };
}

// Validate a bridge manifest. Never throws on hostile input.
export function validateBridgeManifest(manifest) {
  const snap = snapshot(manifest, 0, new Set());
  if (!snap.ok || !isPlainObject(snap.value)) {
    return { ok: false, errors: ['manifest:shape'], ownReceipts: 0, foreignReceipts: 0 };
  }
  const errors = [];
  validateModules(snap.value.modules, errors);
  validateExisting(snap.value.existing, errors);
  validateLinks(snap.value.links, errors);
  const counts = validateReceipts(snap.value.receipts, errors);
  return {
    ok: errors.length === 0,
    errors,
    ownReceipts: counts.own,
    foreignReceipts: counts.foreign,
  };
}

// Readiness gate. Module QA, main integration and real-device checks are
// separate levels: a passing manifest alone never means release-ready.
export function evaluateBridge(manifest) {
  const snap = snapshot(manifest, 0, new Set());
  const validation = validateBridgeManifest(manifest);
  const verification = snap.ok && isPlainObject(snap.value) && isPlainObject(snap.value.verification)
    ? snap.value.verification
    : {};
  const moduleReady = validation.ok && verification.moduleQaPassed === true;
  const bridgeReady = moduleReady && verification.integrationVerified === true;
  const releaseReady = bridgeReady && verification.deviceVerified === true;
  return {
    ok: validation.ok,
    errors: validation.errors,
    ownReceipts: validation.ownReceipts,
    foreignReceipts: validation.foreignReceipts,
    moduleReady,
    bridgeReady,
    releaseReady,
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
  if (result.bridgeReady && !result.releaseReady) blockers.push('gate:device-unverified');
  return { ...result, blockers, canRelease: result.releaseReady };
}
