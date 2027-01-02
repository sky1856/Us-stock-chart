// daynight_schedule_bridge_v1 — pure bridge between two DIFFERENT phase systems.
//
// Source contracts (do not conflate — the boundaries intentionally differ):
//   * act1_daynight_cycle (PR #768): morning[6,10) day[10,16.5)
//     sunset[16.5,19.5) night[19.5,6) (wraps midnight).
//     isNightEventOpen === (daynightPhase === 'night').
//   * npc_daily_schedule_v1 (PR #761): morning[6,11) day[11,18)
//     evening[18,22) night[22,6) (wraps midnight).
//     e.g. 10:30 is daynight 'day' but npc 'morning'; 20:00 is daynight
//     'night' (events open) but npc 'evening'; 17:00 is daynight 'sunset'
//     but npc 'day'.
//
// This module only maps an hour to both phases, computes the lantern curve,
// and plans night-event spawn eligibility. It deliberately does NOT copy
// NPC location/action data: the host resolves those through
// npc_daily_schedule_v1 (#761) so the two modules cannot drift apart.
// Likewise it performs no actual spawn and records no completion — the
// host ledger owns spawning and persisting completedSpawnIds; this module
// only reads a snapshot of that ledger to block same-day respawns.
//
// Night identity (v1.1.0): a night is keyed by the dayIndex of its dusk
// (해질녘) start, not by the calendar day of completion. Night window
// [19.5, 24) on day D and [0, 6) on day D+1 are the SAME night:
// nightId 'night<D>', spawnId '<eventId>:night<D>'. So completing
// night_herald at day8 23:54 blocks regeneration at day9 00:06, and the
// legacy calendar-day id 'night_herald:day8' recorded by the old scheme
// blocks that same night too (migration check). One spawn per night.
// Host persists completedSpawnIds (new spawnIds) and re-enters with them;
// compactNightSpawnHistory checkpoints that history back under the
// max-1000 cap by dropping ids for nights that can no longer block.
//
// HUD clock boundary (#768): clockText uses floor-to-minute, shared via
// CLOCK_TEXT_RULE. 5.999 -> '05:59' and still night; 6.0 -> '06:00' and
// morning. A HUD rounding to the nearest minute (5.999 -> '06:00') would
// disagree with the phase; hosts must use this same floor rule/constants.
//
// Pure ESM: no DOM access, no randomness, no clock reads, no IO, no imports.
// Fail-closed: invalid input returns a frozen { ok:false, reason }.
// Inputs are read via descriptor snapshots (getters / throwing Proxies /
// sparse arrays / duplicate or extra keys are rejected), never mutated,
// and every return value is deep-frozen.

export const MODULE_ID = 'daynight_schedule_bridge_v1';
export const MODULE_VERSION = '1.1.0';

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Reflect.ownKeys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: ['act1_daynight_cycle', 'npc_daily_schedule_v1'],
});

// Shared boundary constants: HUD (#768) and this bridge must read the same
// values. DAWN_HOUR is both the night-window end and the 06:00 boundary.
export const DAWN_HOUR = 6;
export const NIGHT_START_HOUR = 19.5;
export const CLOCK_TEXT_RULE = deepFreeze({
  rounding: 'floor-minute',
  dawnHour: DAWN_HOUR,
  nightStartHour: NIGHT_START_HOUR,
  // Pinned boundary examples: floor, never round-to-nearest.
  examples: [
    { hour: 5.999, clockText: '05:59', daynightPhase: 'night' },
    { hour: 6, clockText: '06:00', daynightPhase: 'morning' },
  ],
});
export const MAX_COMPLETED_SPAWN_IDS = 1000;

// Window tables. `wrapsMidnight` marks the night window whose end hour is
// on the following day: [startHour, 24) union [0, endHour).
export const DAYNIGHT_PHASE_WINDOWS = deepFreeze([
  { phase: 'morning', startHour: DAWN_HOUR, endHour: 10, wrapsMidnight: false },
  { phase: 'day', startHour: 10, endHour: 16.5, wrapsMidnight: false },
  { phase: 'sunset', startHour: 16.5, endHour: NIGHT_START_HOUR, wrapsMidnight: false },
  { phase: 'night', startHour: NIGHT_START_HOUR, endHour: DAWN_HOUR, wrapsMidnight: true },
]);

export const NPC_PHASE_WINDOWS = deepFreeze([
  { phase: 'morning', startHour: 6, endHour: 11, wrapsMidnight: false },
  { phase: 'day', startHour: 11, endHour: 18, wrapsMidnight: false },
  { phase: 'evening', startHour: 18, endHour: 22, wrapsMidnight: false },
  { phase: 'night', startHour: 22, endHour: 6, wrapsMidnight: true },
]);

// Registered NPC ids from npc_daily_schedule_v1 (#761). Ids only — their
// per-phase locations/actions stay in #761 and are resolved by the host.
export const NPC_IDS = deepFreeze([
  'blacksmith_bran',
  'innkeeper_mira',
  'merchant_tomas',
  'campfire_dog',
]);

export const NIGHT_EVENT_IDS = deepFreeze(['night_herald', 'campfire_rumor']);

// Night-event catalogue with Korean display names and spawn location hints.
// locationHint is a hint for the host, not a position this module owns.
export const NIGHT_EVENT_CATALOG = deepFreeze([
  { eventId: 'night_herald', nameKo: '밤의 전령', locationHint: 'gate_or_watchtower' },
  { eventId: 'campfire_rumor', nameKo: '모닥불 뒷소문', locationHint: 'campfire' },
]);

export const NIGHT_EVENT_NAMES_KO = deepFreeze({
  night_herald: '밤의 전령',
  campfire_rumor: '모닥불 뒷소문',
});

const MAX_DAY_INDEX = 100000;
const MAX_HISTORY_INPUT_IDS = 100000;

function fail(reason) {
  return deepFreeze({ ok: false, reason });
}

// --- descriptor-snapshot input reading -------------------------------------
// Reads a plain object without invoking getters: every own key must be an
// allowed string key holding an enumerable data descriptor. Symbol keys,
// extra keys, accessor descriptors, non-plain prototypes and throwing
// Proxies are all rejected. Returns { ok:true, values:Map } or { ok:false }.
function snapshotObject(input, allowedKeys, requiredKeys) {
  try {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false };
    }
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const keys = Reflect.ownKeys(descriptors);
    const values = new Map();
    for (const key of keys) {
      if (typeof key !== 'string' || !allowedKeys.includes(key)) return { ok: false };
      const desc = descriptors[key];
      if (!('value' in desc) || desc.enumerable !== true) return { ok: false };
      values.set(key, desc.value);
    }
    for (const key of requiredKeys) {
      if (!values.has(key)) return { ok: false };
    }
    return { ok: true, values };
  } catch {
    return { ok: false };
  }
}

// Same discipline for arrays: dense (no holes), no extra keys besides
// 'length' and the indices, enumerable data descriptors only.
function snapshotArray(input) {
  try {
    if (!Array.isArray(input)) return { ok: false };
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const lengthDesc = descriptors.length;
    if (!lengthDesc || !('value' in lengthDesc)) return { ok: false };
    const length = lengthDesc.value;
    if (!Number.isInteger(length) || length < 0) return { ok: false };
    const values = new Array(length);
    let seen = 0;
    for (const key of Reflect.ownKeys(descriptors)) {
      if (key === 'length') continue;
      if (typeof key !== 'string') return { ok: false };
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || index >= length || String(index) !== key) {
        return { ok: false };
      }
      const desc = descriptors[key];
      if (!('value' in desc) || desc.enumerable !== true) return { ok: false };
      values[index] = desc.value;
      seen += 1;
    }
    if (seen !== length) return { ok: false }; // sparse array
    return { ok: true, values };
  } catch {
    return { ok: false };
  }
}

// --- hour / phase / lantern core --------------------------------------------
// Only a finite number in [0, 24) is an hour. No wrapping/normalising:
// 24, negatives, NaN, infinities and numeric strings are all rejected.
function isValidHour(hour) {
  return typeof hour === 'number' && Number.isFinite(hour) && hour >= 0 && hour < 24;
}

function phaseAt(windows, hour) {
  for (const w of windows) {
    if (w.wrapsMidnight) {
      if (hour >= w.startHour || hour < w.endHour) return w.phase;
    } else if (hour >= w.startHour && hour < w.endHour) {
      return w.phase;
    }
  }
  return null; // unreachable for a valid hour; tables tile [0, 24)
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

// Lantern curve from act1_daynight_cycle:
//   [6, 16.5] = 0; (16.5, 19] smoothstep 0 -> 0.65;
//   (19, 19.5) smoothstep 0.65 -> 1; [19.5, 5] = 1 (wraps midnight);
//   (5, 6) smoothstep 1 -> 0.
function lanternIntensityAt(hour) {
  if (hour >= 6 && hour <= 16.5) return 0;
  if (hour > 16.5 && hour <= 19) return 0.65 * smoothstep((hour - 16.5) / 2.5);
  if (hour > 19 && hour < 19.5) return 0.65 + 0.35 * smoothstep((hour - 19) / 0.5);
  if (hour >= 19.5 || hour <= 5) return 1;
  // Remaining interval is (5, 6).
  return 1 - smoothstep(hour - 5);
}

// Dusk-based night identity. Pre-dawn [0, DAWN) belongs to the night that
// started at the previous day's dusk; [DAWN, 24) belongs to (or, in daytime,
// is upcoming) the night starting that day. dayIndex 0 pre-dawn is night-1
// (the pre-game night), kept distinct rather than clamped onto night0.
function nightStartDayIndexAt(dayIndex, hour) {
  return hour < DAWN_HOUR ? dayIndex - 1 : dayIndex;
}

function clockTextAt(hour) {
  // CLOCK_TEXT_RULE.rounding === 'floor-minute' (shared with #768 HUD).
  const wholeHour = Math.floor(hour);
  const minute = Math.floor((hour - wholeHour) * 60);
  const hh = String(wholeHour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return `${hh}:${mm}`;
}

// --- public API --------------------------------------------------------------

export function bridgeHour(hour) {
  if (!isValidHour(hour)) return fail('invalid-hour');
  const daynightPhase = phaseAt(DAYNIGHT_PHASE_WINDOWS, hour);
  const npcPhase = phaseAt(NPC_PHASE_WINDOWS, hour);
  const isNightEventOpen = daynightPhase === 'night';
  return deepFreeze({
    ok: true,
    hour,
    clockText: clockTextAt(hour),
    daynightPhase,
    npcPhase,
    isNightEventOpen,
    // Offset from the calendar dayIndex to this night's dusk dayIndex:
    // -1 pre-dawn, 0 from dawn onward. Host adds it to dayIndex for nightId.
    nightStartDayOffset: hour < DAWN_HOUR ? -1 : 0,
    clockTextRounding: CLOCK_TEXT_RULE.rounding,
    lanternIntensity: lanternIntensityAt(hour),
    nightEventIds: isNightEventOpen ? [...NIGHT_EVENT_IDS] : [],
    applied: false,
    verified: false,
  });
}

export function planNightSpawns(input) {
  const snap = snapshotObject(
    input,
    ['hour', 'dayIndex', 'completedSpawnIds', 'context'],
    ['hour', 'dayIndex', 'completedSpawnIds'],
  );
  if (!snap.ok) return fail('invalid-input');

  const hour = snap.values.get('hour');
  if (!isValidHour(hour)) return fail('invalid-hour');

  const dayIndex = snap.values.get('dayIndex');
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > MAX_DAY_INDEX) {
    return fail('invalid-day-index');
  }

  const completedSnap = snapshotArray(snap.values.get('completedSpawnIds'));
  if (!completedSnap.ok) return fail('invalid-completed-spawn-ids');
  if (completedSnap.values.length > MAX_COMPLETED_SPAWN_IDS) {
    // Host must checkpoint first: compactNightSpawnHistory() -> <=1000 ids.
    return fail('completed-history-exceeds-max-compact-required');
  }
  const completed = new Set();
  for (const id of completedSnap.values) {
    if (typeof id !== 'string') return fail('invalid-completed-spawn-ids');
    if (completed.has(id)) return fail('duplicate-completed-spawn-id');
    completed.add(id);
  }

  // context is optional; when present it may only carry campfireLit:boolean.
  let campfireLit = false;
  if (snap.values.has('context')) {
    const ctx = snapshotObject(snap.values.get('context'), ['campfireLit'], []);
    if (!ctx.ok) return fail('invalid-context');
    if (ctx.values.has('campfireLit')) {
      const value = ctx.values.get('campfireLit');
      if (typeof value !== 'boolean') return fail('invalid-context');
      campfireLit = value;
    }
  }

  const isNightEventOpen = phaseAt(DAYNIGHT_PHASE_WINDOWS, hour) === 'night';
  const nightStartDayIndex = nightStartDayIndexAt(dayIndex, hour);
  const nightId = `night${nightStartDayIndex}`;

  const plans = NIGHT_EVENT_CATALOG.map((event) => {
    const spawnId = `${event.eventId}:${nightId}`;
    // Legacy calendar-day ids from the pre-v1.1.0 scheme: a completion
    // recorded on the dusk day, or (pre-dawn) on this calendar day, is the
    // same night and must block. E.g. 'night_herald:day8' at day9 00:06.
    const legacySpawnIds = hour < DAWN_HOUR
      ? [`${event.eventId}:day${nightStartDayIndex}`, `${event.eventId}:day${dayIndex}`]
      : [`${event.eventId}:day${nightStartDayIndex}`];
    let eligible = false;
    let reason;
    if (completed.has(spawnId) || legacySpawnIds.some((id) => completed.has(id))) {
      // Same-night respawn block (not same calendar day).
      reason = 'already-completed';
    } else if (!isNightEventOpen) {
      reason = 'night-event-closed';
    } else if (event.eventId === 'campfire_rumor' && campfireLit !== true) {
      reason = 'campfire-unlit';
    } else {
      eligible = true;
      reason = 'eligible';
    }
    return {
      eventId: event.eventId,
      nameKo: event.nameKo,
      eligible,
      reason,
      spawnId,
      nightId,
      nightStartDayIndex,
      legacySpawnIds,
      locationHint: event.locationHint,
    };
  });

  // Planning only: actually spawning an event and recording its completion
  // in the ledger are the host's job, not this module's.
  return deepFreeze({
    ok: true,
    hour,
    dayIndex,
    nightId,
    nightStartDayIndex,
    isNightEventOpen,
    plans,
    applied: false,
    verified: false,
  });
}

export function resolveNpcPhase(input) {
  const snap = snapshotObject(input, ['npcId', 'hour'], ['npcId', 'hour']);
  if (!snap.ok) return fail('invalid-input');

  const npcId = snap.values.get('npcId');
  if (typeof npcId !== 'string' || !NPC_IDS.includes(npcId)) {
    return fail('unknown-npc');
  }
  const hour = snap.values.get('hour');
  if (!isValidHour(hour)) return fail('invalid-hour');

  const daynightPhase = phaseAt(DAYNIGHT_PHASE_WINDOWS, hour);
  // Phase only: where the NPC is and what it does in this phase is resolved
  // by the host through npc_daily_schedule_v1 (#761), never copied here.
  return deepFreeze({
    ok: true,
    npcId,
    hour,
    npcPhase: phaseAt(NPC_PHASE_WINDOWS, hour),
    daynightPhase,
    isNightEventOpen: daynightPhase === 'night',
  });
}

// Host save/re-entry helper: the night identity for a (dayIndex, hour).
export function nightIdFor(input) {
  const snap = snapshotObject(input, ['dayIndex', 'hour'], ['dayIndex', 'hour']);
  if (!snap.ok) return fail('invalid-input');
  const dayIndex = snap.values.get('dayIndex');
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > MAX_DAY_INDEX) {
    return fail('invalid-day-index');
  }
  const hour = snap.values.get('hour');
  if (!isValidHour(hour)) return fail('invalid-hour');
  const nightStartDayIndex = nightStartDayIndexAt(dayIndex, hour);
  return deepFreeze({
    ok: true,
    dayIndex,
    hour,
    clockText: clockTextAt(hour),
    nightId: `night${nightStartDayIndex}`,
    nightStartDayIndex,
    isNightEventOpen: phaseAt(DAYNIGHT_PHASE_WINDOWS, hour) === 'night',
    applied: false,
    verified: false,
  });
}

const SPAWN_ID_PATTERN = /^([a-z][a-z0-9_]*):(night|day)(-?\d+)$/;

// Checkpoint-compress the host's completed-spawn history to <= maxEntries
// (default/cap MAX_COMPLETED_SPAWN_IDS=1000). Known-event ids for nights
// older than the previous night can never block again (one spawn per
// night, time only moves forward) and are dropped; current + previous
// night ids are always kept so save/re-entry across midnight still
// blocks. Unknown/unparseable ids are kept newest-first up to the cap
// (they may belong to other host systems), oldest dropped first.
// Accepts up to MAX_HISTORY_INPUT_IDS input ids precisely so an over-cap
// history can be compacted instead of rejected.
export function compactNightSpawnHistory(input) {
  const snap = snapshotObject(
    input,
    ['completedSpawnIds', 'dayIndex', 'hour', 'maxEntries'],
    ['completedSpawnIds', 'dayIndex', 'hour'],
  );
  if (!snap.ok) return fail('invalid-input');
  const dayIndex = snap.values.get('dayIndex');
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > MAX_DAY_INDEX) {
    return fail('invalid-day-index');
  }
  const hour = snap.values.get('hour');
  if (!isValidHour(hour)) return fail('invalid-hour');
  let maxEntries = MAX_COMPLETED_SPAWN_IDS;
  if (snap.values.has('maxEntries')) {
    maxEntries = snap.values.get('maxEntries');
    if (!Number.isInteger(maxEntries) || maxEntries < 1
      || maxEntries > MAX_COMPLETED_SPAWN_IDS) {
      return fail('invalid-max-entries');
    }
  }
  const completedSnap = snapshotArray(snap.values.get('completedSpawnIds'));
  if (!completedSnap.ok || completedSnap.values.length > MAX_HISTORY_INPUT_IDS) {
    return fail('invalid-completed-spawn-ids');
  }
  const seen = new Set();
  for (const id of completedSnap.values) {
    if (typeof id !== 'string') return fail('invalid-completed-spawn-ids');
    if (seen.has(id)) return fail('duplicate-completed-spawn-id');
    seen.add(id);
  }

  const nightStartDayIndex = nightStartDayIndexAt(dayIndex, hour);
  const keepFromNight = nightStartDayIndex - 1; // previous night retained
  const pinned = [];
  const unknown = [];
  let droppedCount = 0;
  for (const id of completedSnap.values) {
    const match = SPAWN_ID_PATTERN.exec(id);
    if (match !== null && NIGHT_EVENT_IDS.includes(match[1])) {
      const n = Number(match[3]);
      // Legacy dayN could be the post-midnight half of night N-1, so a
      // legacy id is only droppable once dayN-1 is older than keepFrom.
      const earliestNight = match[2] === 'night' ? n : n - 1;
      if (earliestNight >= keepFromNight && earliestNight <= nightStartDayIndex) {
        pinned.push(id);
      } else if (earliestNight > nightStartDayIndex) {
        // Future-night ids are anomalous; keep them only within the cap
        // (unknown bucket) so keptCount <= maxEntries always holds.
        unknown.push(id);
      } else droppedCount += 1;
    } else {
      unknown.push(id);
    }
  }
  // Pinned ids are bounded (2 events x current/previous x new/legacy),
  // so they always fit; unknown ids fill the remaining budget newest-last.
  const unknownBudget = Math.max(0, maxEntries - pinned.length);
  const keptUnknown = unknown.slice(Math.max(0, unknown.length - unknownBudget));
  droppedCount += unknown.length - keptUnknown.length;
  const keptSet = new Set([...pinned, ...keptUnknown]);
  const completedSpawnIds = completedSnap.values.filter((id) => keptSet.has(id));

  return deepFreeze({
    ok: true,
    completedSpawnIds,
    keptCount: completedSpawnIds.length,
    droppedCount,
    checkpoint: {
      nightId: `night${nightStartDayIndex}`,
      nightStartDayIndex,
      keepFromNightStartDayIndex: keepFromNight,
      maxEntries,
      rule: 'drop-known-older-than-previous-night; unknown-newest-up-to-cap',
    },
    applied: false,
    verified: false,
  });
}
