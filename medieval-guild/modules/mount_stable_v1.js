// mount_stable_v1 — mounts and stable management, pure logic only.
//
// Contract:
// - Deterministic integer arithmetic: same inputs, deep-equal outputs.
//   No randomness, no clock reads, no browser globals, no I/O.
// - Fail-closed: invalid input or an unaffordable/insufficient operation
//   returns { ok:false, error:{code,message} } with the valid input state
//   returned by exact reference, untouched. No partial application, ever
//   (e.g. upkeep for several days either fully charges or charges nothing).
// - Immutable: inputs are never mutated; returned states are deeply frozen.
// - Act gating: a fresh stable starts in Act 1 with the stable LOCKED.
//   In Act 1 the scout captain grants exactly one warhorse (군마) via
//   grantScoutWarhorse — once only, free, never purchasable, and the claim
//   flag stays set even after the horse is later sold, so it cannot be
//   farmed. The granted horse can be ridden (setActiveMount/travel) in
//   Act 1, but every stable service (buy/sell/feed purchase & feeding,
//   rest, train, capacity upgrade, upkeep) is refused with STABLE_LOCKED
//   until unlockStable moves the state to Act 2 (2막 마구간 해금).
//   validateState enforces the matching invariants (Act 1 holds at most
//   the granted warhorse; a warhorse implies the claim; stableUnlocked
//   iff act >= 2), so hand-built states cannot quietly skip the gate.
// - Ledger binding (원장결합): both one-way gates are recorded in the
//   state's append-only `ledger`, and the flags are not trusted alone.
//   grantScoutWarhorse appends exactly one
//   { seq, kind:'scout_warhorse_grant', act:1, giverId, speciesId,
//     instanceId } entry; unlockStable appends exactly one
//   { seq, kind:'stable_unlock', act:2 } entry. seq is contiguous from 1,
//   a grant entry always precedes an unlock entry, and validateState
//   requires scoutGrantClaimed iff a grant entry exists, stableUnlocked
//   (and act >= 2) iff an unlock entry exists, and a present warhorse's
//   instanceId to equal the grant entry's. Flipping a flag, deleting or
//   duplicating an entry, reordering entries, or substituting a different
//   warhorse therefore makes the whole state INVALID_STATE; the grant
//   entry also survives selling the horse, so the once-only grant cannot
//   be re-farmed. Every other transition carries the ledger through
//   unchanged. A wholly forged-but-consistent state (ledger included) is
//   still the host/save layer's concern — pair this with the save
//   envelope's checksum and required minRevision so an old pre-grant /
//   pre-unlock save cannot be rolled back over a newer one.

export const VERSION = 1;
export const MAX_CAPACITY = 12;
export const MAX_FEED = 999;
export const FEED_PRICE = 3;
export const LEVEL_XP_THRESHOLDS = Object.freeze([0, 100, 250, 450, 700]);

const INSTANCE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const SPECIES_ID_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasExactKeys(value, keys) {
  const actual = Object.keys(value);
  if (actual.length !== keys.length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function isIntIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function clamp100(value) {
  return Math.max(0, Math.min(100, value));
}

function fail(code, message, state, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  const result = { ok: false, error };
  if (state !== undefined) result.state = state;
  return deepFreeze(result);
}

function succeed(fields) {
  return deepFreeze({ ok: true, ...fields });
}

// ---------------------------------------------------------------------------
// Species catalog (static, deeply frozen)
// staminaPer10Km: base stamina cost per 10 km at zero load.
// ---------------------------------------------------------------------------

export const SPECIES = deepFreeze([
  {
    id: 'pack_mule', name: '짐 노새', price: 120, speedKmh: 6, carryKg: 90,
    upkeepPerDay: 2, staminaPer10Km: 8, trainXp: 20, trainBond: 1, purchasable: true,
  },
  {
    id: 'lantern_pony', name: '등불 조랑말', price: 260, speedKmh: 8, carryKg: 70,
    upkeepPerDay: 3, staminaPer10Km: 10, trainXp: 25, trainBond: 2, purchasable: true,
  },
  {
    id: 'road_courser', name: '길잡이 준마', price: 450, speedKmh: 11, carryKg: 60,
    upkeepPerDay: 4, staminaPer10Km: 12, trainXp: 30, trainBond: 2, purchasable: true,
  },
  {
    id: 'destrier', name: '전투마', price: 900, speedKmh: 10, carryKg: 110,
    upkeepPerDay: 7, staminaPer10Km: 14, trainXp: 35, trainBond: 1, purchasable: true,
  },
  {
    // 군마: Act 1 scout-captain grant only. price is its resale value basis;
    // purchasable:false makes buyMount refuse it at any price.
    id: 'warhorse', name: '군마', price: 700, speedKmh: 11, carryKg: 90,
    upkeepPerDay: 5, staminaPer10Km: 12, trainXp: 30, trainBond: 2, purchasable: false,
  },
]);

export const WARHORSE_SPECIES_ID = 'warhorse';
export const SCOUT_CAPTAIN_ID = 'scout_captain';
export const LEDGER_KIND_SCOUT_GRANT = 'scout_warhorse_grant';
export const LEDGER_KIND_STABLE_UNLOCK = 'stable_unlock';

const SPECIES_BY_ID = new Map(SPECIES.map((species) => [species.id, species]));

export function listSpecies() {
  return SPECIES;
}

export function getSpecies(speciesId) {
  if (typeof speciesId !== 'string') return null;
  return SPECIES_BY_ID.get(speciesId) ?? null;
}

export function levelForXp(xp) {
  if (!isIntIn(xp, 0, 999999)) return null;
  let level = 1;
  for (let i = 0; i < LEVEL_XP_THRESHOLDS.length; i += 1) {
    if (xp >= LEVEL_XP_THRESHOLDS[i]) level = i + 1;
  }
  return level;
}

function validName(name) {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 24) return null;
  // Reject control characters; allow any printable script.
  for (const ch of trimmed) {
    const code = ch.codePointAt(0);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return trimmed;
}

// ---------------------------------------------------------------------------
// State creation and validation
// ---------------------------------------------------------------------------

export function createStable(options) {
  if (!isPlainObject(options) || !hasExactKeys(options, ['capacity', 'gold', 'feed'])) {
    return fail('INVALID_OPTIONS', 'options must have exactly capacity, gold, feed');
  }
  if (!isIntIn(options.capacity, 1, MAX_CAPACITY)) return fail('INVALID_OPTIONS', 'capacity out of range');
  if (!isIntIn(options.gold, 0, 999999999)) return fail('INVALID_OPTIONS', 'gold out of range');
  if (!isIntIn(options.feed, 0, MAX_FEED)) return fail('INVALID_OPTIONS', 'feed out of range');
  return succeed({
    state: deepFreeze({
      version: VERSION,
      capacity: options.capacity,
      gold: options.gold,
      feed: options.feed,
      mounts: [],
      activeMountId: null,
      act: 1,
      stableUnlocked: false,
      scoutGrantClaimed: false,
      ledger: [],
    }),
  });
}

function mountError(mount) {
  if (!isPlainObject(mount)) return 'mount must be a plain object';
  if (!hasExactKeys(mount, ['instanceId', 'speciesId', 'name', 'bond', 'stamina', 'health', 'xp', 'level'])) {
    return 'mount has missing or unknown fields';
  }
  if (typeof mount.instanceId !== 'string' || !INSTANCE_ID_PATTERN.test(mount.instanceId)) {
    return 'invalid instanceId';
  }
  if (typeof mount.speciesId !== 'string' || !SPECIES_ID_PATTERN.test(mount.speciesId) || !getSpecies(mount.speciesId)) {
    return 'unknown speciesId';
  }
  if (validName(mount.name) !== mount.name) return 'invalid name';
  if (!isIntIn(mount.bond, 0, 100)) return 'bond out of range';
  if (!isIntIn(mount.stamina, 0, 100)) return 'stamina out of range';
  if (!isIntIn(mount.health, 0, 100)) return 'health out of range';
  if (!isIntIn(mount.xp, 0, 999999)) return 'xp out of range';
  if (mount.level !== levelForXp(mount.xp)) return 'level inconsistent with xp';
  return null;
}

// Validates the append-only gate ledger. Returns { problem } or
// { grant, unlock } with each entry (or null). Only two entries can ever
// exist — one scout grant, one stable unlock — in that order, with seq
// contiguous from 1, so any deletion/duplication/reorder is detectable.
function ledgerCheck(ledger) {
  if (!Array.isArray(ledger)) return { problem: 'ledger must be an array' };
  if (ledger.length > 2) return { problem: 'ledger holds at most the grant and unlock entries' };
  let grant = null;
  let unlock = null;
  for (let i = 0; i < ledger.length; i += 1) {
    const entry = ledger[i];
    if (!isPlainObject(entry)) return { problem: 'ledger entry must be a plain object' };
    if (entry.kind === LEDGER_KIND_SCOUT_GRANT) {
      if (grant) return { problem: 'duplicate scout grant ledger entry' };
      if (!hasExactKeys(entry, ['seq', 'kind', 'act', 'giverId', 'speciesId', 'instanceId'])) {
        return { problem: 'scout grant ledger entry has missing or unknown fields' };
      }
      if (entry.act !== 1 || entry.giverId !== SCOUT_CAPTAIN_ID || entry.speciesId !== WARHORSE_SPECIES_ID) {
        return { problem: 'scout grant ledger entry does not match the Act 1 grant terms' };
      }
      if (typeof entry.instanceId !== 'string' || !INSTANCE_ID_PATTERN.test(entry.instanceId)) {
        return { problem: 'scout grant ledger entry has an invalid instanceId' };
      }
      grant = entry;
    } else if (entry.kind === LEDGER_KIND_STABLE_UNLOCK) {
      if (unlock) return { problem: 'duplicate stable unlock ledger entry' };
      if (!hasExactKeys(entry, ['seq', 'kind', 'act'])) {
        return { problem: 'stable unlock ledger entry has missing or unknown fields' };
      }
      if (entry.act !== 2) return { problem: 'stable unlock ledger entry must record Act 2' };
      unlock = entry;
    } else {
      return { problem: `unknown ledger entry kind: ${String(entry.kind)}` };
    }
    if (entry.seq !== i + 1) return { problem: 'ledger seq must be contiguous from 1' };
  }
  if (grant && unlock && grant.seq > unlock.seq) {
    return { problem: 'scout grant ledger entry must precede the stable unlock entry' };
  }
  return { grant, unlock };
}

export function validateState(state) {
  if (!isPlainObject(state)) return fail('INVALID_STATE', 'state must be a plain object');
  if (!hasExactKeys(state, ['version', 'capacity', 'gold', 'feed', 'mounts', 'activeMountId', 'act', 'stableUnlocked', 'scoutGrantClaimed', 'ledger'])) {
    return fail('INVALID_STATE', 'state has missing or unknown fields');
  }
  if (state.version !== VERSION) return fail('INVALID_STATE', 'unsupported state version');
  if (!isIntIn(state.capacity, 1, MAX_CAPACITY)) return fail('INVALID_STATE', 'capacity out of range');
  if (!isIntIn(state.gold, 0, 999999999)) return fail('INVALID_STATE', 'gold out of range');
  if (!isIntIn(state.feed, 0, MAX_FEED)) return fail('INVALID_STATE', 'feed out of range');
  if (!Array.isArray(state.mounts)) return fail('INVALID_STATE', 'mounts must be an array');
  if (state.mounts.length > state.capacity) return fail('INVALID_STATE', 'mounts exceed capacity');
  const seen = new Set();
  for (const mount of state.mounts) {
    const problem = mountError(mount);
    if (problem) return fail('INVALID_STATE', problem);
    if (seen.has(mount.instanceId)) return fail('INVALID_STATE', `duplicate instanceId: ${mount.instanceId}`);
    seen.add(mount.instanceId);
  }
  if (state.activeMountId !== null && !seen.has(state.activeMountId)) {
    return fail('INVALID_STATE', 'activeMountId does not reference an owned mount');
  }
  if (!isIntIn(state.act, 1, 99)) return fail('INVALID_STATE', 'act out of range');
  if (typeof state.stableUnlocked !== 'boolean') return fail('INVALID_STATE', 'stableUnlocked must be a boolean');
  if (typeof state.scoutGrantClaimed !== 'boolean') return fail('INVALID_STATE', 'scoutGrantClaimed must be a boolean');
  if (state.stableUnlocked !== (state.act >= 2)) {
    return fail('INVALID_STATE', 'stableUnlocked must hold exactly from Act 2');
  }
  // Ledger binding: the flags must agree with the append-only ledger, so
  // neither gate can be opened/closed by flipping a boolean alone.
  const ledger = ledgerCheck(state.ledger);
  if (ledger.problem) return fail('INVALID_STATE', ledger.problem);
  if (state.scoutGrantClaimed !== (ledger.grant !== null)) {
    return fail('INVALID_STATE', 'scoutGrantClaimed must match the scout grant ledger entry');
  }
  if (state.stableUnlocked !== (ledger.unlock !== null)) {
    return fail('INVALID_STATE', 'stableUnlocked must match the stable unlock ledger entry');
  }
  const warhorses = state.mounts.filter((mount) => mount.speciesId === WARHORSE_SPECIES_ID).length;
  if (warhorses > 1) return fail('INVALID_STATE', 'at most one granted warhorse may exist');
  if (warhorses === 1 && !state.scoutGrantClaimed) {
    return fail('INVALID_STATE', 'warhorse present without scout grant claim');
  }
  if (warhorses === 1
    && state.mounts.find((mount) => mount.speciesId === WARHORSE_SPECIES_ID).instanceId !== ledger.grant.instanceId) {
    return fail('INVALID_STATE', 'warhorse instanceId must match the scout grant ledger entry');
  }
  if (state.act === 1) {
    // Before the Act 2 stable unlock the only mount that can exist is the
    // scout captain's granted warhorse: no purchases, no other species.
    if (state.mounts.length > 1 || (state.mounts.length === 1 && warhorses !== 1)) {
      return fail('INVALID_STATE', 'Act 1 may hold only the granted warhorse');
    }
    if (state.scoutGrantClaimed && warhorses !== 1) {
      return fail('INVALID_STATE', 'claimed Act 1 grant must still hold its warhorse');
    }
  }
  return succeed({});
}

function cloneState(state) {
  return {
    version: VERSION,
    capacity: state.capacity,
    gold: state.gold,
    feed: state.feed,
    mounts: state.mounts.map((mount) => ({ ...mount })),
    activeMountId: state.activeMountId,
    act: state.act,
    stableUnlocked: state.stableUnlocked,
    scoutGrantClaimed: state.scoutGrantClaimed,
    ledger: state.ledger.map((entry) => ({ ...entry })),
  };
}

function finish(next, extra = {}) {
  return succeed({ state: deepFreeze(next), ...extra });
}

function findMount(state, instanceId) {
  if (typeof instanceId !== 'string') return null;
  return state.mounts.find((mount) => mount.instanceId === instanceId) ?? null;
}

// Derived stats: level and bond raise carry; poor health slows the mount.
export function derivedStats(mount) {
  const species = getSpecies(mount?.speciesId);
  if (!species || mountError(mount) !== null) return null;
  const healthPenalty = mount.health < 40 ? 2 : mount.health < 70 ? 1 : 0;
  return deepFreeze({
    effectiveCarryKg: species.carryKg + (mount.level - 1) * 5 + Math.floor(mount.bond / 25) * 2,
    effectiveSpeedKmh: Math.max(1, species.speedKmh + Math.floor((mount.level - 1) / 2) - healthPenalty),
    upkeepPerDay: species.upkeepPerDay,
    sellPrice: Math.floor((species.price * (50 + mount.health + mount.bond)) / 200),
  });
}

export function getMountView(state, instanceId) {
  const check = validateState(state);
  if (!check.ok) return check;
  const mount = findMount(state, instanceId);
  if (!mount) return fail('UNKNOWN_MOUNT', `unknown mount: ${String(instanceId)}`, state);
  return succeed({ state, mount: deepFreeze({ ...mount }), derived: derivedStats(mount) });
}

// ---------------------------------------------------------------------------
// Transitions (all fail-closed, all immutable)
// ---------------------------------------------------------------------------

function stableLocked(state) {
  return state.stableUnlocked
    ? null
    : fail('STABLE_LOCKED', 'stable services unlock in Act 2', state);
}

// Act 1, once: the scout captain grants one warhorse (군마), free of charge.
// The claim flag is permanent, so selling the horse after the Act 2 unlock
// never makes a second grant available.
export function grantScoutWarhorse(state, options) {
  const check = validateState(state);
  if (!check.ok) return check;
  if (!isPlainObject(options) || !hasExactKeys(options, ['act', 'giverId', 'instanceId', 'name'])) {
    return fail('INVALID_OPTIONS', 'options must have exactly act, giverId, instanceId, name', state);
  }
  if (options.act !== 1 || state.act !== 1) {
    return fail('WRONG_ACT', 'the scout warhorse is granted in Act 1 only', state);
  }
  if (options.giverId !== SCOUT_CAPTAIN_ID) {
    return fail('WRONG_GIVER', 'only the scout captain grants the warhorse', state);
  }
  if (state.scoutGrantClaimed
    || state.ledger.some((entry) => entry.kind === LEDGER_KIND_SCOUT_GRANT)) {
    return fail('GRANT_ALREADY_CLAIMED', 'scout warhorse already granted once', state);
  }
  if (typeof options.instanceId !== 'string' || !INSTANCE_ID_PATTERN.test(options.instanceId)) {
    return fail('INVALID_INSTANCE_ID', 'instanceId must match [a-z0-9][a-z0-9_-]{0,31}', state);
  }
  const cleanName = validName(options.name);
  if (cleanName === null) return fail('INVALID_NAME', 'name must be 1..24 printable characters', state);
  if (findMount(state, options.instanceId)) {
    return fail('DUPLICATE_INSTANCE_ID', `already owned: ${options.instanceId}`, state);
  }
  if (state.mounts.length >= state.capacity) return fail('STABLE_FULL', 'no free stall', state);
  const next = cloneState(state);
  next.scoutGrantClaimed = true;
  const ledgerEntry = {
    seq: next.ledger.length + 1,
    kind: LEDGER_KIND_SCOUT_GRANT,
    act: 1,
    giverId: SCOUT_CAPTAIN_ID,
    speciesId: WARHORSE_SPECIES_ID,
    instanceId: options.instanceId,
  };
  next.ledger.push(ledgerEntry);
  next.mounts.push({
    instanceId: options.instanceId, speciesId: WARHORSE_SPECIES_ID, name: cleanName,
    bond: 20, stamina: 100, health: 100, xp: 0, level: 1,
  });
  next.activeMountId = options.instanceId;
  return finish(next, {
    instanceId: options.instanceId, speciesId: WARHORSE_SPECIES_ID, price: 0,
    ledgerEntry: { ...ledgerEntry },
  });
}

// Act 2: unlock the stable (마구간 해금). One-way; a missed Act 1 grant stays
// missed, because grantScoutWarhorse refuses every act except Act 1.
export function unlockStable(state, options) {
  const check = validateState(state);
  if (!check.ok) return check;
  if (!isPlainObject(options) || !hasExactKeys(options, ['act'])) {
    return fail('INVALID_OPTIONS', 'options must have exactly act', state);
  }
  if (state.stableUnlocked
    || state.ledger.some((entry) => entry.kind === LEDGER_KIND_STABLE_UNLOCK)) {
    return fail('ALREADY_UNLOCKED', 'stable is already unlocked', state);
  }
  if (options.act !== 2) return fail('WRONG_ACT', 'the stable unlocks in Act 2', state);
  const next = cloneState(state);
  next.act = 2;
  next.stableUnlocked = true;
  const ledgerEntry = { seq: next.ledger.length + 1, kind: LEDGER_KIND_STABLE_UNLOCK, act: 2 };
  next.ledger.push(ledgerEntry);
  return finish(next, { act: 2, stableUnlocked: true, ledgerEntry: { ...ledgerEntry } });
}

export function buyMount(state, speciesId, instanceId, name) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  const species = getSpecies(speciesId);
  if (!species) return fail('UNKNOWN_SPECIES', `unknown species: ${String(speciesId)}`, state);
  if (!species.purchasable) {
    return fail('NOT_PURCHASABLE', `${speciesId} is grant-only and cannot be bought`, state);
  }
  if (typeof instanceId !== 'string' || !INSTANCE_ID_PATTERN.test(instanceId)) {
    return fail('INVALID_INSTANCE_ID', 'instanceId must match [a-z0-9][a-z0-9_-]{0,31}', state);
  }
  const cleanName = validName(name);
  if (cleanName === null) return fail('INVALID_NAME', 'name must be 1..24 printable characters', state);
  if (findMount(state, instanceId)) return fail('DUPLICATE_INSTANCE_ID', `already owned: ${instanceId}`, state);
  if (state.mounts.length >= state.capacity) return fail('STABLE_FULL', 'no free stall', state);
  if (state.gold < species.price) {
    return fail('INSUFFICIENT_GOLD', 'cannot afford mount', state, { required: species.price, gold: state.gold });
  }
  const next = cloneState(state);
  next.gold -= species.price;
  next.mounts.push({
    instanceId, speciesId, name: cleanName,
    bond: 10, stamina: 100, health: 100, xp: 0, level: 1,
  });
  return finish(next, { instanceId, price: species.price });
}

export function sellMount(state, instanceId) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  const mount = findMount(state, instanceId);
  if (!mount) return fail('UNKNOWN_MOUNT', `unknown mount: ${String(instanceId)}`, state);
  if (state.activeMountId === instanceId) {
    return fail('MOUNT_ACTIVE', 'clear the active mount before selling it', state);
  }
  const price = derivedStats(mount).sellPrice;
  const next = cloneState(state);
  next.gold += price;
  next.mounts = next.mounts.filter((m) => m.instanceId !== instanceId);
  return finish(next, { instanceId, price });
}

export function setActiveMount(state, instanceId) {
  const check = validateState(state);
  if (!check.ok) return check;
  const mount = findMount(state, instanceId);
  if (!mount) return fail('UNKNOWN_MOUNT', `unknown mount: ${String(instanceId)}`, state);
  if (mount.health <= 0) return fail('MOUNT_UNFIT', 'mount health is zero', state);
  if (mount.stamina <= 0) return fail('MOUNT_EXHAUSTED', 'mount stamina is zero', state);
  const next = cloneState(state);
  next.activeMountId = instanceId;
  return finish(next, { instanceId });
}

export function clearActiveMount(state) {
  const check = validateState(state);
  if (!check.ok) return check;
  if (state.activeMountId === null) return fail('NO_ACTIVE_MOUNT', 'no active mount to clear', state);
  const next = cloneState(state);
  next.activeMountId = null;
  return finish(next, {});
}

export function renameMount(state, instanceId, name) {
  const check = validateState(state);
  if (!check.ok) return check;
  if (!findMount(state, instanceId)) return fail('UNKNOWN_MOUNT', `unknown mount: ${String(instanceId)}`, state);
  const cleanName = validName(name);
  if (cleanName === null) return fail('INVALID_NAME', 'name must be 1..24 printable characters', state);
  const next = cloneState(state);
  next.mounts.find((m) => m.instanceId === instanceId).name = cleanName;
  return finish(next, { instanceId, name: cleanName });
}

export function buyFeed(state, units) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  if (!isIntIn(units, 1, MAX_FEED)) return fail('INVALID_UNITS', 'units must be an integer 1..999', state);
  if (state.feed + units > MAX_FEED) return fail('FEED_OVERFLOW', 'feed stock would exceed maximum', state);
  const cost = units * FEED_PRICE;
  if (state.gold < cost) {
    return fail('INSUFFICIENT_GOLD', 'cannot afford feed', state, { required: cost, gold: state.gold });
  }
  const next = cloneState(state);
  next.gold -= cost;
  next.feed += units;
  return finish(next, { units, cost });
}

export function feedMount(state, instanceId, units) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  const mount = findMount(state, instanceId);
  if (!mount) return fail('UNKNOWN_MOUNT', `unknown mount: ${String(instanceId)}`, state);
  if (!isIntIn(units, 1, 5)) return fail('INVALID_UNITS', 'units must be an integer 1..5', state);
  if (state.feed < units) {
    return fail('INSUFFICIENT_FEED', 'not enough feed in stock', state, { required: units, feed: state.feed });
  }
  if (mount.stamina >= 100 && mount.health >= 100) {
    return fail('ALREADY_FULL', 'mount is already at full stamina and health', state);
  }
  const next = cloneState(state);
  next.feed -= units;
  const target = next.mounts.find((m) => m.instanceId === instanceId);
  target.stamina = clamp100(target.stamina + units * 18);
  target.health = clamp100(target.health + units * 4);
  target.bond = clamp100(target.bond + units);
  return finish(next, { instanceId, units });
}

export function restMount(state, instanceId) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  const mount = findMount(state, instanceId);
  if (!mount) return fail('UNKNOWN_MOUNT', `unknown mount: ${String(instanceId)}`, state);
  if (mount.stamina >= 100 && mount.health >= 100) {
    return fail('ALREADY_RESTED', 'mount is already fully rested', state);
  }
  const next = cloneState(state);
  const target = next.mounts.find((m) => m.instanceId === instanceId);
  target.stamina = clamp100(target.stamina + 40);
  target.health = clamp100(target.health + 10);
  target.bond = clamp100(target.bond + 1);
  return finish(next, { instanceId });
}

export function restAll(state) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  if (state.mounts.length === 0) return fail('STABLE_EMPTY', 'no mounts to rest', state);
  const rested = state.mounts.filter((m) => m.stamina < 100 || m.health < 100).length;
  if (rested === 0) return fail('ALREADY_RESTED', 'every mount is already fully rested', state);
  const next = cloneState(state);
  for (const mount of next.mounts) {
    mount.stamina = clamp100(mount.stamina + 35);
    mount.health = clamp100(mount.health + 8);
  }
  return finish(next, { rested });
}

export function trainMount(state, instanceId) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  const mount = findMount(state, instanceId);
  if (!mount) return fail('UNKNOWN_MOUNT', `unknown mount: ${String(instanceId)}`, state);
  if (mount.health <= 0) return fail('MOUNT_UNFIT', 'mount health is zero', state);
  if (mount.stamina < 15) {
    return fail('INSUFFICIENT_STAMINA', 'training needs 15 stamina', state, { required: 15, stamina: mount.stamina });
  }
  const species = getSpecies(mount.speciesId);
  const next = cloneState(state);
  const target = next.mounts.find((m) => m.instanceId === instanceId);
  target.stamina -= 15;
  target.xp = Math.min(999999, target.xp + species.trainXp);
  target.bond = clamp100(target.bond + species.trainBond);
  const previousLevel = target.level;
  target.level = levelForXp(target.xp);
  return finish(next, { instanceId, xpGained: species.trainXp, levelUp: target.level > previousLevel, level: target.level });
}

// Travel uses the active mount only. Stamina cost scales with load:
//   ceil(distanceKm * staminaPer10Km * (carry + load) / (10 * carry))
// Travel time is reported in whole minutes, rounded up.
export function travel(state, distanceKm, loadKg) {
  const check = validateState(state);
  if (!check.ok) return check;
  if (!isIntIn(distanceKm, 1, 500)) return fail('INVALID_DISTANCE', 'distanceKm must be an integer 1..500', state);
  if (!isIntIn(loadKg, 0, 999)) return fail('INVALID_LOAD', 'loadKg must be an integer 0..999', state);
  if (state.activeMountId === null) return fail('NO_ACTIVE_MOUNT', 'set an active mount before travelling', state);
  const mount = findMount(state, state.activeMountId);
  const species = getSpecies(mount.speciesId);
  const derived = derivedStats(mount);
  if (loadKg > derived.effectiveCarryKg) {
    return fail('OVERLOADED', 'load exceeds effective carry capacity', state, {
      loadKg, effectiveCarryKg: derived.effectiveCarryKg,
    });
  }
  if (mount.health <= 0) return fail('MOUNT_UNFIT', 'mount health is zero', state);
  const staminaCost = Math.ceil(
    (distanceKm * species.staminaPer10Km * (derived.effectiveCarryKg + loadKg)) / (10 * derived.effectiveCarryKg),
  );
  if (staminaCost > mount.stamina) {
    return fail('INSUFFICIENT_STAMINA', 'mount cannot cover this distance', state, {
      required: staminaCost, stamina: mount.stamina,
    });
  }
  const minutes = Math.ceil((distanceKm * 60) / derived.effectiveSpeedKmh);
  const xpGained = Math.floor(distanceKm / 5);
  const next = cloneState(state);
  const target = next.mounts.find((m) => m.instanceId === mount.instanceId);
  target.stamina -= staminaCost;
  target.xp = Math.min(999999, target.xp + xpGained);
  target.level = levelForXp(target.xp);
  if (distanceKm >= 10) target.bond = clamp100(target.bond + 1);
  return finish(next, {
    instanceId: mount.instanceId, distanceKm, loadKg, minutes, staminaCost, xpGained,
  });
}

export function upgradeCapacity(state) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  if (state.capacity >= MAX_CAPACITY) return fail('CAPACITY_MAX', 'stable is already at maximum capacity', state);
  const cost = 150 * state.capacity;
  if (state.gold < cost) {
    return fail('INSUFFICIENT_GOLD', 'cannot afford expansion', state, { required: cost, gold: state.gold });
  }
  const next = cloneState(state);
  next.gold -= cost;
  next.capacity += 1;
  return finish(next, { capacity: next.capacity, cost });
}

// Upkeep covers feed and boarding, so no stat decay is applied here.
// The whole multi-day charge is atomic: insufficient gold charges nothing.
export function payUpkeep(state, days) {
  const check = validateState(state);
  if (!check.ok) return check;
  const locked = stableLocked(state);
  if (locked) return locked;
  if (!isIntIn(days, 1, 30)) return fail('INVALID_DAYS', 'days must be an integer 1..30', state);
  const perDay = state.mounts.reduce((sum, mount) => sum + getSpecies(mount.speciesId).upkeepPerDay, 0);
  const totalCost = perDay * days;
  if (state.gold < totalCost) {
    return fail('INSUFFICIENT_GOLD', 'cannot afford upkeep', state, { required: totalCost, gold: state.gold });
  }
  const next = cloneState(state);
  next.gold -= totalCost;
  return finish(next, { days, perDay, totalCost });
}

export function summarize(state) {
  const check = validateState(state);
  if (!check.ok) return check;
  return succeed({
    state,
    capacity: state.capacity,
    occupied: state.mounts.length,
    freeStalls: state.capacity - state.mounts.length,
    gold: state.gold,
    feed: state.feed,
    activeMountId: state.activeMountId,
    act: state.act,
    stableUnlocked: state.stableUnlocked,
    scoutGrantClaimed: state.scoutGrantClaimed,
    ledger: state.ledger.map((entry) => ({ ...entry })),
    upkeepPerDay: state.mounts.reduce((sum, mount) => sum + getSpecies(mount.speciesId).upkeepPerDay, 0),
  });
}
