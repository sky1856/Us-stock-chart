// GGG10 — Act I full contract (v4.8)
//
// Integration contract suite for GGG1~GGG9 plus the existing Act I datasets.
// The GGG1~GGG9 modules are built in parallel and are not imported here:
// the integrator supplies a manifest describing each module/dataset, and
// this pure module validates counts, file paths, id uniqueness, canonical
// boss/class ids, cross-links, affix spawn->trigger power consistency,
// shared-ledger receipts, and the ending settlement guard.
//
// Pure ES module: no DOM, no Math.random, no I/O. Contaminated input
// (accessors, sparse arrays, prototype keys, huge/non-finite numbers)
// fails closed via descriptor-only snapshots; getters are never executed.
// Numbers below are contract hypotheses from the assignment, not balance.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa',
  integration: 'main-integration-unverified',
  device: 'real-device-unverified',
});

export const CONTRACT_VERSION = 'v4.8';
export const ACT1_BOSS_ID = 'blood_lord'; // display name: 아즈고라스
export const ACT1_BOSS_ALIAS = 'azgorath'; // alias only, never a canonical id
export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const ENDING_RECEIPT_KEY = 'act1_ending:blood_lord';
export const LEDGER_CAP = 1000;
export const CURRENT_CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
// 'archer' is an engine alias for ranger; 'paladin' is a future class.
export const REJECTED_CLASSES = Object.freeze(['archer', 'paladin']);

// GGG1~GGG9 assignment specs. `count` in the manifest is the number of
// primary entries and must equal ids.length.
export const MODULE_SPECS = Object.freeze([
  Object.freeze({ key: 'ggg1', file: 'medieval-guild/src/act1_goddess_shrine_dialogue_v48.js', minCount: 6, label: '여신 성소 축복 선택지' }),
  Object.freeze({ key: 'ggg2', file: 'medieval-guild/src/act1_town_ambient_barks_v48.js', minCount: 48, label: '주민 말풍선 대사' }),
  Object.freeze({ key: 'ggg3', file: 'medieval-guild/src/act1_catacomb_puzzles_v48.js', minCount: 4, label: '카타콤 퍼즐' }),
  Object.freeze({ key: 'ggg4', file: 'medieval-guild/src/act1_elites_affixes_v48.js', minCount: 8, label: '정예 접두사' }),
  Object.freeze({ key: 'ggg5', file: 'medieval-guild/src/act1_boss_azgorath_phases_v48.js', minCount: 3, exactCount: 3, label: '보스 페이즈' }),
  Object.freeze({ key: 'ggg6', file: 'medieval-guild/src/act1_ending_epilogue_v48.js', minCount: 3, label: '엔딩 에필로그 카드' }),
  Object.freeze({ key: 'ggg7', file: 'medieval-guild/src/act1_skill_combos_v48.js', minCount: 9, label: '스킬 콤보' }),
  Object.freeze({ key: 'ggg8', file: 'medieval-guild/src/rpg/set_bonus_v48.js', minCount: 4, label: '장비 세트' }),
  Object.freeze({ key: 'ggg9', file: 'medieval-guild/src/act1_audio_cue_table_v48.js', minCount: 24, label: '오디오 큐' }),
]);

// Existing Act I datasets the GGG modules must line up with.
export const EXISTING_DATASET_SPECS = Object.freeze([
  Object.freeze({ key: 'act1_story_chapters', minCount: 10 }),
  Object.freeze({ key: 'act1_quest_chain', minCount: 15 }),
  Object.freeze({ key: 'act1_catacombs_waves', minCount: 14 }),
  Object.freeze({ key: 'act1_town_npcs', minCount: 12 }),
  Object.freeze({ key: 'ual_slots', minCount: 14 }),
  Object.freeze({ key: 'act1_goddess_blessings', minCount: 8 }),
  Object.freeze({ key: 'act1_achievements', minCount: 15 }),
  Object.freeze({ key: 'act1_tutorial_steps', minCount: 5 }),
  Object.freeze({ key: 'act1_companions', minCount: 3 }),
  Object.freeze({ key: 'act1_classes', minCount: 4, exactCount: 4 }),
]);

// Cross-links that must exist for the Act I integration to be coherent.
export const REQUIRED_LINKS = Object.freeze([
  Object.freeze(['ggg1', 'act1_goddess_blessings']),
  Object.freeze(['ggg2', 'act1_town_npcs']),
  Object.freeze(['ggg3', 'act1_catacombs_waves']),
  Object.freeze(['ggg4', 'act1_catacombs_waves']),
  Object.freeze(['ggg5', 'ggg6']),
  Object.freeze(['ggg6', 'act1_story_chapters']),
  Object.freeze(['ggg7', 'act1_classes']),
  Object.freeze(['ggg8', 'ual_slots']),
  Object.freeze(['ggg9', 'ggg1']),
]);

export const BOSS_PHASE_THRESHOLDS = Object.freeze([100, 60, 25]); // GGG5 spec
export const SET_BONUS_TIERS = Object.freeze([2, 3, 5]); // GGG8 (#355) actual tiers
export const BGM_ZONES = Object.freeze(['town', 'plains', 'catacombs', 'boss', 'goddess_shrine']); // GGG9
export const COMBO_CLASSES = Object.freeze(['warrior', 'ranger', 'mage']); // GGG7 (궁수 = ranger)

const ID_PATTERN = /^[a-z0-9][a-z0-9:_-]*$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_DEPTH = 8;
const MAX_ARRAY = 10000;
const MAX_STRING = 500;
const MAX_ABS_NUMBER = Number.MAX_SAFE_INTEGER;

// Descriptor-only deep snapshot. Returns { ok:true, value } or { ok:false }.
// Accessor properties (enumerable or not) are rejected without invoking
// them; sparse arrays, cycles, class instances and huge numbers fail.
function snapshot(value, depth = 0, seen = new Set()) {
  if (value === null) return { ok: true, value: null };
  const t = typeof value;
  if (t === 'string') {
    return value.length <= MAX_STRING ? { ok: true, value } : { ok: false };
  }
  if (t === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= MAX_ABS_NUMBER
      ? { ok: true, value }
      : { ok: false };
  }
  if (t === 'boolean') return { ok: true, value };
  if (t !== 'object' || depth > MAX_DEPTH || seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Object.keys(descriptors)) {
      if (FORBIDDEN_KEYS.has(key)) return { ok: false };
      const d = descriptors[key];
      if ('get' in d || 'set' in d) return { ok: false };
    }
    if (Array.isArray(value)) {
      if (value.length > MAX_ARRAY) return { ok: false };
      const out = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        const d = descriptors[String(i)];
        if (!d || !d.enumerable) return { ok: false }; // sparse / hidden slot
        const s = snapshot(d.value, depth + 1, seen);
        if (!s.ok) return { ok: false };
        out[i] = s.value;
      }
      // No extra own enumerable keys beyond the indices.
      for (const key of Object.keys(descriptors)) {
        if (key !== 'length' && !/^(0|[1-9][0-9]*)$/.test(key)) return { ok: false };
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.keys(descriptors)) {
      const d = descriptors[key];
      if (!d.enumerable) return { ok: false };
      const s = snapshot(d.value, depth + 1, seen);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function validId(id) {
  return typeof id === 'string' && ID_PATTERN.test(id) && !FORBIDDEN_KEYS.has(id);
}

function sameNumberArray(a, b) {
  return Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
}

function sameStringSet(a, b) {
  return Array.isArray(a) && a.length === b.length
    && a.every((v) => typeof v === 'string')
    && [...a].sort().join('\n') === [...b].sort().join('\n');
}

// Validate one manifest section (modules or existing datasets) against specs.
function validateSection(entries, specs, errors, seenIds) {
  const byKey = new Map();
  if (!Array.isArray(entries)) {
    errors.push('section-not-array');
    return byKey;
  }
  const specByKey = new Map(specs.map((s) => [s.key, s]));
  for (const entry of entries) {
    if (!isPlainObject(entry) || typeof entry.key !== 'string') {
      errors.push('entry-shape');
      continue;
    }
    const spec = specByKey.get(entry.key);
    if (!spec) {
      errors.push(`unknown-key:${entry.key}`);
      continue;
    }
    if (byKey.has(entry.key)) {
      errors.push(`duplicate-key:${entry.key}`);
      continue;
    }
    byKey.set(entry.key, entry);
    if (spec.file && entry.file !== spec.file) errors.push(`file-mismatch:${entry.key}`);
    if (!Number.isSafeInteger(entry.count) || entry.count < spec.minCount) {
      errors.push(`count-below-min:${entry.key}`);
    }
    if (spec.exactCount !== undefined && entry.count !== spec.exactCount) {
      errors.push(`count-not-exact:${entry.key}`);
    }
    if (entry.ids !== undefined) {
      if (!Array.isArray(entry.ids) || entry.ids.length !== entry.count) {
        errors.push(`ids-count-mismatch:${entry.key}`);
      } else {
        for (const id of entry.ids) {
          if (!validId(id)) errors.push(`bad-id:${entry.key}`);
          else if (seenIds.has(id)) errors.push(`duplicate-id:${id}`);
          else seenIds.add(id);
        }
      }
    }
    if (entry.bossId !== undefined && entry.bossId !== ACT1_BOSS_ID) {
      errors.push(`boss-id-not-canonical:${entry.key}`);
    }
    if (entry.classes !== undefined) {
      if (!Array.isArray(entry.classes)) {
        errors.push(`classes-shape:${entry.key}`);
      } else {
        for (const cls of entry.classes) {
          if (REJECTED_CLASSES.includes(cls)) errors.push(`rejected-class:${cls}`);
          else if (!CURRENT_CLASSES.includes(cls)) errors.push(`unknown-class:${String(cls)}`);
        }
      }
    }
  }
  for (const spec of specs) {
    if (!byKey.has(spec.key)) errors.push(`missing-key:${spec.key}`);
  }
  return byKey;
}

// Full Act I contract evaluation over an integrator-supplied manifest:
// {
//   modules:  [{ key:'ggg1'..'ggg9', file, count, ids, bossId?, classes?,
//                affixes? (ggg4), phaseThresholds? (ggg5), setTiers? (ggg8),
//                bgmZones? (ggg9) }],
//   existing: [{ key, count, ids? }],
//   links:    [{ from, to }],
//   records:  [canonical record strings],
//   receipts: [shared-ledger receipt strings],
// }
export function evaluateFullContract(input) {
  const snap = snapshot(input);
  if (!snap.ok || !isPlainObject(snap.value)) {
    return Object.freeze({
      ok: false, moduleReady: false, integrationReady: false, deviceReady: false,
      errors: Object.freeze(['input-contaminated']),
      checked: Object.freeze({ modules: 0, existing: 0, ids: 0 }),
      verification: VERIFICATION_LEVELS,
    });
  }
  const m = snap.value;
  const errors = [];
  const seenIds = new Set();
  const modules = validateSection(m.modules, MODULE_SPECS, errors, seenIds);
  const existing = validateSection(m.existing, EXISTING_DATASET_SPECS, errors, seenIds);

  // GGG4: spawn-planned affix power must be the power used on trigger
  // (the #337 regression: planned 42% must not fall back to 35%).
  const ggg4 = modules.get('ggg4');
  if (ggg4) {
    if (!Array.isArray(ggg4.affixes) || ggg4.affixes.length !== ggg4.count) {
      errors.push('ggg4-affixes-shape');
    } else {
      for (const affix of ggg4.affixes) {
        if (!isPlainObject(affix) || !validId(affix.id)
          || typeof affix.spawnPowerPct !== 'number'
          || typeof affix.triggerPowerPct !== 'number'
          || affix.spawnPowerPct < 0 || affix.spawnPowerPct > 100
          || affix.triggerPowerPct < 0 || affix.triggerPowerPct > 100) {
          errors.push('ggg4-affix-shape');
        } else if (affix.spawnPowerPct !== affix.triggerPowerPct) {
          errors.push(`ggg4-affix-power-mismatch:${affix.id}`);
        }
      }
    }
  }

  // GGG5: canonical boss + exact phase thresholds from the assignment.
  const ggg5 = modules.get('ggg5');
  if (ggg5) {
    if (ggg5.bossId !== ACT1_BOSS_ID) errors.push('ggg5-boss-id');
    if (!sameNumberArray(ggg5.phaseThresholds, BOSS_PHASE_THRESHOLDS)) {
      errors.push('ggg5-phase-thresholds');
    }
  }

  // GGG6: ending requires the canonical defeat record, never mints it.
  const ggg6 = modules.get('ggg6');
  if (ggg6) {
    if (ggg6.requiresRecord !== BOSS_DEFEAT_RECORD) errors.push('ggg6-requires-record');
    if (ggg6.grantsRecord !== null) errors.push('ggg6-grants-record');
    if (ggg6.receiptKey !== ENDING_RECEIPT_KEY) errors.push('ggg6-receipt-key');
  }

  // GGG7: exactly the three combo classes, archer mapped to ranger.
  const ggg7 = modules.get('ggg7');
  if (ggg7 && !sameStringSet(ggg7.classes, COMBO_CLASSES)) {
    errors.push('ggg7-classes');
  }

  // GGG8 / GGG9 structural constants.
  const ggg8 = modules.get('ggg8');
  if (ggg8 && !sameNumberArray(ggg8.setTiers, SET_BONUS_TIERS)) errors.push('ggg8-set-tiers');
  const ggg9 = modules.get('ggg9');
  if (ggg9 && !sameStringSet(ggg9.bgmZones, BGM_ZONES)) errors.push('ggg9-bgm-zones');

  // Cross-links: endpoints must be known keys; required links must exist.
  const knownKeys = new Set([...modules.keys(), ...existing.keys()]);
  const linkSet = new Set();
  if (!Array.isArray(m.links)) {
    errors.push('links-not-array');
  } else {
    for (const link of m.links) {
      if (!isPlainObject(link) || typeof link.from !== 'string' || typeof link.to !== 'string') {
        errors.push('link-shape');
        continue;
      }
      if (!knownKeys.has(link.from) || !knownKeys.has(link.to)) {
        errors.push(`link-unknown-endpoint:${link.from}->${link.to}`);
        continue;
      }
      if (link.from === link.to) errors.push(`link-self:${link.from}`);
      linkSet.add(`${link.from}->${link.to}`);
    }
  }
  for (const [from, to] of REQUIRED_LINKS) {
    if (!linkSet.has(`${from}->${to}`)) errors.push(`missing-link:${from}->${to}`);
  }

  // Canonical records: alias defeat record and duplicates are forged state.
  if (m.records !== undefined) {
    if (!Array.isArray(m.records)) {
      errors.push('records-not-array');
    } else {
      const seen = new Set();
      for (const record of m.records) {
        if (typeof record !== 'string' || !validId(record)) errors.push('bad-record');
        else if (record === `boss_defeat:${ACT1_BOSS_ALIAS}`) errors.push('alias-defeat-record');
        else if (seen.has(record)) errors.push(`duplicate-record:${record}`);
        else seen.add(record);
      }
    }
  }

  // Shared receipt ledger: foreign receipts are ignored, duplicates and
  // malformed own-namespace (act1_ending:) receipts fail closed.
  if (m.receipts !== undefined) {
    if (!Array.isArray(m.receipts)) {
      errors.push('receipts-not-array');
    } else {
      if (m.receipts.length > LEDGER_CAP) errors.push('receipts-over-cap');
      const seen = new Set();
      for (const receipt of m.receipts) {
        if (typeof receipt !== 'string' || receipt.length === 0) {
          errors.push('bad-receipt');
        } else if (receipt.startsWith('act1_ending:') && receipt !== ENDING_RECEIPT_KEY) {
          errors.push('forged-ending-receipt');
        } else if (seen.has(receipt)) {
          errors.push(`duplicate-receipt:${receipt}`);
        } else {
          seen.add(receipt);
        }
      }
    }
  }

  const ok = errors.length === 0;
  return Object.freeze({
    ok,
    moduleReady: ok,
    integrationReady: false, // manifest contract only; main wiring unverified
    deviceReady: false, // real-device checks are separate
    errors: Object.freeze(errors),
    checked: Object.freeze({
      modules: modules.size,
      existing: existing.size,
      ids: seenIds.size,
    }),
    verification: VERIFICATION_LEVELS,
  });
}

// Ending settlement guard (GGG6 contract): pays only with the canonical
// defeat record, exactly once per fixed receipt key, with save-capacity
// and safe-integer prechecks. Reward + receipt must be saved atomically.
export function planAct1EndingSettlement(input) {
  const snap = snapshot(input);
  if (!snap.ok || !isPlainObject(snap.value)) {
    return Object.freeze({ ok: false, reason: 'input-contaminated', silver: 0, xp: 0 });
  }
  const { records, receipts, silver, xp, balanceSilver, balanceXp } = snap.value;
  if (!Array.isArray(records) || !Array.isArray(receipts)
    || !Number.isSafeInteger(silver) || silver < 0
    || !Number.isSafeInteger(xp) || xp < 0
    || !Number.isSafeInteger(balanceSilver) || balanceSilver < 0
    || !Number.isSafeInteger(balanceXp) || balanceXp < 0) {
    return Object.freeze({ ok: false, reason: 'shape', silver: 0, xp: 0 });
  }
  if (records.includes(`boss_defeat:${ACT1_BOSS_ALIAS}`)) {
    return Object.freeze({ ok: false, reason: 'alias-defeat-record', silver: 0, xp: 0 });
  }
  if (!records.includes(BOSS_DEFEAT_RECORD)) {
    return Object.freeze({
      ok: false, reason: 'defeat-record-missing', silver: 0, xp: 0,
      requiresRecord: BOSS_DEFEAT_RECORD,
    });
  }
  if (receipts.includes(ENDING_RECEIPT_KEY)) {
    return Object.freeze({ ok: false, duplicate: true, reason: 'duplicate', silver: 0, xp: 0 });
  }
  if (receipts.length >= LEDGER_CAP
    || balanceSilver > Number.MAX_SAFE_INTEGER - silver
    || balanceXp > Number.MAX_SAFE_INTEGER - xp) {
    return Object.freeze({ ok: false, reason: 'save-capacity', silver: 0, xp: 0 });
  }
  return Object.freeze({
    ok: true,
    silver,
    xp,
    receiptKey: ENDING_RECEIPT_KEY,
    grantsRecord: null,
    atomicSave: Object.freeze(['balanceSilver', 'balanceXp', 'receipts']),
  });
}

// Release gate: module contract passing is not integration or device proof.
export function planContractGate(input, flags) {
  const contract = evaluateFullContract(input);
  const snap = snapshot(flags);
  const f = snap.ok && isPlainObject(snap.value) ? snap.value : {};
  const integrationVerified = f.integrationVerified === true;
  const deviceVerified = f.deviceVerified === true;
  return Object.freeze({
    moduleReady: contract.moduleReady,
    integrationReady: contract.moduleReady && integrationVerified,
    deviceReady: contract.moduleReady && deviceVerified,
    releaseReady: contract.moduleReady && integrationVerified && deviceVerified,
    errors: contract.errors,
    verification: VERIFICATION_LEVELS,
  });
}
