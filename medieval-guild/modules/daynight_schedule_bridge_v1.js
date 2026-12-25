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
// Pure ESM: no DOM access, no randomness, no clock reads, no IO, no imports.
// Fail-closed: invalid input returns a frozen { ok:false, reason }.
// Inputs are read via descriptor snapshots (getters / throwing Proxies /
// sparse arrays / duplicate or extra keys are rejected), never mutated,
// and every return value is deep-frozen.

export const MODULE_ID = 'daynight_schedule_bridge_v1';
export const MODULE_VERSION = '1.0.0';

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

// Window tables. `wrapsMidnight` marks the night window whose end hour is
// on the following day: [startHour, 24) union [0, endHour).
export const DAYNIGHT_PHASE_WINDOWS = deepFreeze([
  { phase: 'morning', startHour: 6, endHour: 10, wrapsMidnight: false },
  { phase: 'day', startHour: 10, endHour: 16.5, wrapsMidnight: false },
  { phase: 'sunset', startHour: 16.5, endHour: 19.5, wrapsMidnight: false },
  { phase: 'night', startHour: 19.5, endHour: 6, wrapsMidnight: true },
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
const MAX_COMPLETED_SPAWN_IDS = 1000;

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

function clockTextAt(hour) {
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
    return fail('invalid-completed-spawn-ids');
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

  const plans = NIGHT_EVENT_CATALOG.map((event) => {
    const spawnId = `${event.eventId}:day${dayIndex}`;
    let eligible = false;
    let reason;
    if (completed.has(spawnId)) {
      // Same-day respawn block: the host ledger already recorded this spawn.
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
      locationHint: event.locationHint,
    };
  });

  // Planning only: actually spawning an event and recording its completion
  // in the ledger are the host's job, not this module's.
  return deepFreeze({
    ok: true,
    hour,
    dayIndex,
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
