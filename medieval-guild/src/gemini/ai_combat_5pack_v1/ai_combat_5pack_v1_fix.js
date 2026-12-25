// GEMINI #761 DOT-counterexample fix adapter — ai_combat_5pack_v1
// Pure logic, no deps, no I/O. Original pack was NOT present locally
// (2026-12-25), so this is a drop-in corrected core: GEMINI wires the
// original exports through these functions (or replaces their bodies).
// Every public function fails closed: { ok:false, reason } — never throws,
// including on Proxy/getter inputs that throw or change value between reads
// (each field is read exactly once into a snapshot).
//
// DOT fixes:
//  1 boss    forged phase2+purify2+window at full HP no longer wins;
//            phase is DERIVED from hp ratio, input flags are never trusted;
//            hp NaN rejected; Proxy throw -> ok:false;
//            PHASE2 threshold 0.55 -> 0.50;
//            Lv45 heirloom must map all 4 jobs (host-supplied job ids).
//  2 monster 'constructor' etc. rejected (own-key enum); hp undefined
//            rejected; aliases dog/slime/bandit -> wild_dog/ash_slime/
//            field_bandit; scout_captain is canonical (no short alias).
//  3 tactics hp0 (not dead) -> RETREAT with a real away-vector;
//            hazard getter throw -> ok:false; dead units never move.
//  4 balance defeat and TTK judged separately; a defeat is never SPONGE;
//            getter throw -> ok:false.
//  5 npc     'constructor' id -> ok:false (no throw); hour getter throw
//            -> ok:false; names via own-key registry; exactly 3 time slots.

export const VERSION = 'ai_combat_5pack_v1_fix-1.0.0';

// ---------- shared safe-snapshot helpers ----------
const fail = (reason) => Object.freeze({ ok: false, reason });
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Read each named field once; any throw (Proxy/getter) -> null.
function snap(input, fields) {
  if (!isObj(input)) return null;
  const out = {};
  try {
    for (const f of fields) out[f] = input[f];
  } catch { return null; }
  return out;
}
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const posFin = (v) => fin(v) && v > 0;
const nonNegInt = (v) => Number.isInteger(v) && v >= 0;

// ---------- 1. Boss: phase / purify victory / Lv45 heirloom ----------
export const BOSS_PHASE2_RATIO = 0.50; // was 0.55 (DOT)
export const PURIFY_REQUIRED = 2;

// input: { hp, maxHp, purifyCount, purifyWindowOpen, phase? (ignored) }
// Purify victory requires ALL of: valid hp, derived phase2 (ratio<=0.50),
// purifyCount>=2, window strictly true. Forged flags at full HP fail
// because phase is derived, not read from input.
export function evaluateBoss(input) {
  const s = snap(input, ['hp', 'maxHp', 'purifyCount', 'purifyWindowOpen']);
  if (!s) return fail('boss-input-unreadable');
  if (!posFin(s.maxHp)) return fail('boss-maxHp');
  if (!fin(s.hp) || s.hp < 0 || s.hp > s.maxHp) return fail('boss-hp'); // NaN rejected
  if (!nonNegInt(s.purifyCount)) return fail('boss-purifyCount');
  if (typeof s.purifyWindowOpen !== 'boolean') return fail('boss-window');
  const ratio = s.hp / s.maxHp;
  const phase = ratio <= BOSS_PHASE2_RATIO ? 2 : 1;
  const purifyVictory = phase === 2
    && s.purifyCount >= PURIFY_REQUIRED
    && s.purifyWindowOpen === true;
  return Object.freeze({
    ok: true, phase, hpRatio: ratio, purifyVictory,
    defeated: s.hp === 0,
    outcome: purifyVictory ? 'purify-victory' : (s.hp === 0 ? 'slain' : 'ongoing'),
  });
}

// Canonical father-heirloom stages (초코 table): Lv1/12/24/36/45,
// 0/150/600/2,000/5,000G. Lv45 stage must exist for every one of the
// 4 jobs. Job ids are host-supplied (not invented here); the map must
// have exactly those 4 own keys, each pointing at the Lv45 stage.
export const HEIRLOOM_STAGES = Object.freeze([
  Object.freeze({ level: 1, gold: 0 }),
  Object.freeze({ level: 12, gold: 150 }),
  Object.freeze({ level: 24, gold: 600 }),
  Object.freeze({ level: 36, gold: 2000 }),
  Object.freeze({ level: 45, gold: 5000 }),
]);

export function validateHeirloomLv45JobMap(map, jobIds) {
  if (!Array.isArray(jobIds) || jobIds.length !== 4
      || new Set(jobIds).size !== 4
      || jobIds.some((j) => typeof j !== 'string' || !j)) return fail('heirloom-jobs');
  if (!isObj(map)) return fail('heirloom-map');
  let keys;
  try { keys = Object.keys(map); } catch { return fail('heirloom-map-unreadable'); }
  if (keys.length !== 4) return fail('heirloom-map-size');
  for (const job of jobIds) {
    if (!own(map, job)) return fail(`heirloom-missing:${job}`);
    let entry;
    try { entry = map[job]; } catch { return fail('heirloom-entry-unreadable'); }
    const e = snap(entry, ['level', 'gold']);
    if (!e || e.level !== 45 || e.gold !== 5000) return fail(`heirloom-stage:${job}`);
  }
  return Object.freeze({ ok: true, jobs: Object.freeze([...jobIds]), level: 45, gold: 5000 });
}

// ---------- 2. Monster type enum + aliases ----------
export const MONSTER_TYPES = Object.freeze({
  wild_dog: 'wild_dog',
  ash_slime: 'ash_slime',
  field_bandit: 'field_bandit',
  scout_captain: 'scout_captain',
});
export const MONSTER_ALIASES = Object.freeze({
  dog: 'wild_dog',
  slime: 'ash_slime',
  bandit: 'field_bandit',
  // scout_captain: canonical only, deliberately no short alias
});

// input: { monsterType, hp, maxHp } — hp undefined/NaN rejected,
// 'constructor'/'__proto__'/'toString' rejected via own-key lookup.
export function resolveMonster(input) {
  const s = snap(input, ['monsterType', 'hp', 'maxHp']);
  if (!s) return fail('monster-input-unreadable');
  if (typeof s.monsterType !== 'string') return fail('monster-type');
  let canonical = null;
  if (own(MONSTER_TYPES, s.monsterType)) canonical = MONSTER_TYPES[s.monsterType];
  else if (own(MONSTER_ALIASES, s.monsterType)) canonical = MONSTER_ALIASES[s.monsterType];
  if (!canonical) return fail('monster-type-unknown');
  if (!posFin(s.maxHp)) return fail('monster-maxHp');
  if (!fin(s.hp) || s.hp < 0 || s.hp > s.maxHp) return fail('monster-hp');
  return Object.freeze({ ok: true, monsterType: canonical, hp: s.hp, maxHp: s.maxHp, alive: s.hp > 0 });
}

// ---------- 3. Party tactics ----------
// input: { hp, maxHp, dead, self:{x,y}, threat:{x,y}, hazard }
// dead===true  -> action NONE, move {0,0} (dead units never move)
// hp===0, not dead -> RETREAT with normalized vector away from threat
// hazard: boolean or finite >=0 level; getter throw -> ok:false.
// (hazard is read in the same single snapshot as everything else.)
export function decideTactics(input) {
  const s = snap(input, ['hp', 'maxHp', 'dead', 'self', 'threat', 'hazard']);
  if (!s) return fail('tactics-input-unreadable');
  if (!posFin(s.maxHp)) return fail('tactics-maxHp');
  if (!fin(s.hp) || s.hp < 0 || s.hp > s.maxHp) return fail('tactics-hp');
  if (typeof s.dead !== 'boolean') return fail('tactics-dead');
  const hazardOk = typeof s.hazard === 'boolean' || (fin(s.hazard) && s.hazard >= 0);
  if (!hazardOk) return fail('tactics-hazard');
  const self = snap(s.self, ['x', 'y']);
  const threat = snap(s.threat, ['x', 'y']);
  if (!self || !fin(self.x) || !fin(self.y)) return fail('tactics-self');
  if (!threat || !fin(threat.x) || !fin(threat.y)) return fail('tactics-threat');

  if (s.dead) {
    return Object.freeze({ ok: true, action: 'NONE', move: Object.freeze({ x: 0, y: 0 }), reason: 'dead' });
  }
  if (s.hp === 0) {
    let dx = self.x - threat.x;
    let dy = self.y - threat.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) { dx = -1; dy = 0; } else { dx /= len; dy /= len; }
    return Object.freeze({
      ok: true, action: 'RETREAT',
      move: Object.freeze({ x: dx, y: dy }), reason: 'hp0',
    });
  }
  const hazardHigh = s.hazard === true || (fin(s.hazard) && s.hazard >= 1);
  return Object.freeze({
    ok: true,
    action: hazardHigh ? 'REPOSITION' : 'ENGAGE',
    move: Object.freeze({ x: 0, y: 0 }),
    reason: hazardHigh ? 'hazard' : 'normal',
  });
}

// ---------- 4. Balance verdict: defeat vs TTK separated ----------
// input: { outcome:'victory'|'defeat', ttkSeconds, spongeTtkSeconds }
// A defeat is DEFEAT no matter how long it took — never SPONGE.
// SPONGE only for a victory whose TTK exceeds the sponge threshold.
export function evaluateBalance(input) {
  const s = snap(input, ['outcome', 'ttkSeconds', 'spongeTtkSeconds']);
  if (!s) return fail('balance-input-unreadable');
  if (s.outcome !== 'victory' && s.outcome !== 'defeat') return fail('balance-outcome');
  if (!fin(s.ttkSeconds) || s.ttkSeconds < 0) return fail('balance-ttk');
  if (!posFin(s.spongeTtkSeconds)) return fail('balance-sponge-threshold');
  if (s.outcome === 'defeat') {
    return Object.freeze({ ok: true, verdict: 'DEFEAT', ttkSeconds: s.ttkSeconds, sponge: false });
  }
  const sponge = s.ttkSeconds > s.spongeTtkSeconds;
  return Object.freeze({
    ok: true, verdict: sponge ? 'SPONGE' : 'OK',
    ttkSeconds: s.ttkSeconds, sponge,
  });
}

// ---------- 5. NPC names + 3 time slots ----------
// Exactly 3 slots covering 24h: morning [5,12), day [12,19), night [19,5).
// Boundaries are exported so DOT/GEMINI can confirm against the original.
export const NPC_TIME_SLOTS = Object.freeze([
  Object.freeze({ id: 'morning', fromHour: 5, toHour: 12 }),
  Object.freeze({ id: 'day', fromHour: 12, toHour: 19 }),
  Object.freeze({ id: 'night', fromHour: 19, toHour: 5 }),
]);

export function npcSlotForHour(hour) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 19) return 'day';
  return 'night';
}

// registry: host-supplied { npcId: { name, slots:{morning,day,night} } }
// input: { npcId, hour } — 'constructor' id -> ok:false (own-key, no
// throw); hour getter throw -> ok:false; every NPC must define a
// non-empty name and a location for all 3 slots.
export function resolveNpc(input, registry) {
  const s = snap(input, ['npcId', 'hour']);
  if (!s) return fail('npc-input-unreadable');
  if (!isObj(registry)) return fail('npc-registry');
  if (typeof s.npcId !== 'string' || !own(registry, s.npcId)) return fail('npc-unknown');
  const slot = npcSlotForHour(s.hour);
  if (!slot) return fail('npc-hour');
  let entry;
  try { entry = registry[s.npcId]; } catch { return fail('npc-entry-unreadable'); }
  const e = snap(entry, ['name', 'slots']);
  if (!e || typeof e.name !== 'string' || !e.name) return fail('npc-name');
  const slots = snap(e.slots, ['morning', 'day', 'night']);
  if (!slots) return fail('npc-slots');
  for (const k of ['morning', 'day', 'night']) {
    if (typeof slots[k] !== 'string' || !slots[k]) return fail(`npc-slot:${k}`);
  }
  return Object.freeze({ ok: true, npcId: s.npcId, name: e.name, slot, location: slots[slot] });
}
