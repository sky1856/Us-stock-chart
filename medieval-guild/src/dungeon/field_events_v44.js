// RR2 — Act I field random-encounter pack v4.4 (pure data + planning).
// Altar waves, treasure goblin, lost-adventurer escort, ambush waves.
// Numbers are test hypotheses until integrated and balance-verified in game.
// No DOM, no Math.random. All public entry points fail closed on polluted
// input (throwing getters, sparse arrays, prototype keys, huge numbers).

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-data-only',
  integration: 'not-integrated',
  render: 'unverified',
  device: 'unverified',
  balance: 'test-hypothesis',
});

export const EVENT_TYPES = Object.freeze(['altar_wave', 'treasure_goblin', 'escort', 'ambush']);
export const ZONE_IDS = Object.freeze(['arden_outskirts', 'blood_wilds', 'cursed_forest', 'hell_wasteland']);
export const ENEMY_IDS = Object.freeze([
  'cursed_cultist', 'blood_wolf', 'forest_wraith', 'hell_imp', 'salt_bandit',
  'grave_skeleton', 'thorn_brute', 'ash_hound',
]);
export const ITEM_IDS = Object.freeze([
  'salt_pouch', 'healing_draught', 'mana_draught', 'iron_scrap', 'rune_shard', 'goblin_coin',
]);
export const NPC_IDS = Object.freeze(['lost_adventurer_mira', 'lost_adventurer_tom', 'pilgrim_sella']);

export const EVENT_CAPS = Object.freeze({
  spawnChancePct: 20,          // per event
  zoneSpawnChancePct: 35,      // sum of chances of events eligible in one zone
  cooldownSecMin: 60,
  cooldownSecMax: 3600,
  wavesMax: 5,
  enemiesPerWaveMax: 12,
  totalEnemiesMax: 30,
  levelMin: 1,
  levelMax: 30,
  silverMax: 500,
  xpMax: 2000,
  itemChancePctMax: 60,
  fleeAfterSecMin: 5,
  fleeAfterSecMax: 60,
});

const TYPE_SET = new Set(EVENT_TYPES);
const ZONE_SET = new Set(ZONE_IDS);
const ENEMY_SET = new Set(ENEMY_IDS);
const ITEM_SET = new Set(ITEM_IDS);
const NPC_SET = new Set(NPC_IDS);
const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;

// --- descriptor-only snapshot: never invokes getters -----------------------
function snapshot(value, depth = 0) {
  if (depth > 8) return { ok: false };
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false }; // hole or accessor
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return s;
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false };
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return s;
    out[key] = s.value;
  }
  return { ok: true, value: out };
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

function validateWaves(ev, errors) {
  const waves = ev.waves;
  if (!Array.isArray(waves) || waves.length < 1 || waves.length > EVENT_CAPS.wavesMax) {
    errors.push(`${ev.id}:waves`); return;
  }
  let total = 0;
  waves.forEach((w, i) => {
    if (!w || typeof w !== 'object') { errors.push(`${ev.id}:wave${i}`); return; }
    if (w.wave !== i + 1) errors.push(`${ev.id}:wave-order`);
    if (!Array.isArray(w.enemyIds) || w.enemyIds.length < 1) errors.push(`${ev.id}:wave-enemies`);
    else for (const e of w.enemyIds) if (!ENEMY_SET.has(e)) errors.push(`${ev.id}:unregistered-enemy:${String(e)}`);
    if (!isInt(w.count, 1, EVENT_CAPS.enemiesPerWaveMax)) errors.push(`${ev.id}:wave-count`);
    else total += w.count;
    if (!isInt(w.levelOffset, -3, 5)) errors.push(`${ev.id}:wave-level-offset`);
  });
  if (total > EVENT_CAPS.totalEnemiesMax) errors.push(`${ev.id}:total-enemies`);
}

function validateEvent(raw, errors) {
  const ev = raw;
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) { errors.push('event:not-object'); return null; }
  if (typeof ev.id !== 'string' || !ID_RE.test(ev.id)) { errors.push('event:id'); return null; }
  if (typeof ev.name !== 'string' || ev.name.length < 2 || ev.name.length > 40) errors.push(`${ev.id}:name`);
  if (!TYPE_SET.has(ev.type)) errors.push(`${ev.id}:unregistered-type:${String(ev.type)}`);
  if (!Array.isArray(ev.zoneIds) || ev.zoneIds.length < 1) errors.push(`${ev.id}:zones`);
  else {
    const seen = new Set();
    for (const z of ev.zoneIds) {
      if (!ZONE_SET.has(z)) errors.push(`${ev.id}:unregistered-zone:${String(z)}`);
      if (seen.has(z)) errors.push(`${ev.id}:duplicate-zone`);
      seen.add(z);
    }
  }
  if (!isInt(ev.minLevel, EVENT_CAPS.levelMin, EVENT_CAPS.levelMax)) errors.push(`${ev.id}:minLevel`);
  if (!isInt(ev.maxLevel, EVENT_CAPS.levelMin, EVENT_CAPS.levelMax)) errors.push(`${ev.id}:maxLevel`);
  if (Number.isInteger(ev.minLevel) && Number.isInteger(ev.maxLevel) && ev.minLevel > ev.maxLevel) {
    errors.push(`${ev.id}:level-range`);
  }
  if (!isNum(ev.spawnChancePct, 0.1, EVENT_CAPS.spawnChancePct)) errors.push(`${ev.id}:spawnChancePct`);
  if (!isInt(ev.cooldownSec, EVENT_CAPS.cooldownSecMin, EVENT_CAPS.cooldownSecMax)) errors.push(`${ev.id}:cooldownSec`);

  const r = ev.reward;
  if (!r || typeof r !== 'object') errors.push(`${ev.id}:reward`);
  else {
    if (!isInt(r.silverMin, 0, EVENT_CAPS.silverMax)) errors.push(`${ev.id}:silverMin`);
    if (!isInt(r.silverMax, 0, EVENT_CAPS.silverMax)) errors.push(`${ev.id}:silverMax`);
    if (Number.isInteger(r.silverMin) && Number.isInteger(r.silverMax) && r.silverMin > r.silverMax) {
      errors.push(`${ev.id}:silver-range`);
    }
    if (!isInt(r.xp, 0, EVENT_CAPS.xpMax)) errors.push(`${ev.id}:xp`);
    if (!isNum(r.itemChancePct, 0, EVENT_CAPS.itemChancePctMax)) errors.push(`${ev.id}:itemChancePct`);
    if (!Array.isArray(r.itemIds)) errors.push(`${ev.id}:itemIds`);
    else {
      for (const it of r.itemIds) if (!ITEM_SET.has(it)) errors.push(`${ev.id}:unregistered-item:${String(it)}`);
      if (r.itemChancePct > 0 && r.itemIds.length < 1) errors.push(`${ev.id}:item-chance-without-items`);
    }
  }

  if (ev.type === 'altar_wave' || ev.type === 'ambush') validateWaves(ev, errors);
  if (ev.type === 'treasure_goblin') {
    const g = ev.goblin;
    if (!g || typeof g !== 'object') errors.push(`${ev.id}:goblin`);
    else {
      if (!isNum(g.fleeHpPct, 1, 90)) errors.push(`${ev.id}:fleeHpPct`);
      if (!isInt(g.fleeAfterSec, EVENT_CAPS.fleeAfterSecMin, EVENT_CAPS.fleeAfterSecMax)) errors.push(`${ev.id}:fleeAfterSec`);
      if (!isInt(g.dropSilverMax, 0, EVENT_CAPS.silverMax)) errors.push(`${ev.id}:dropSilverMax`);
      if (r && Number.isInteger(g.dropSilverMax) && Number.isInteger(r.silverMax) && g.dropSilverMax > r.silverMax) {
        errors.push(`${ev.id}:drop-exceeds-reward`);
      }
    }
    validateWaves(ev, errors); // goblin itself is one wave of 1
  }
  if (ev.type === 'escort') {
    const e = ev.escort;
    if (!e || typeof e !== 'object') errors.push(`${ev.id}:escort`);
    else {
      if (!NPC_SET.has(e.npcId)) errors.push(`${ev.id}:unregistered-npc:${String(e.npcId)}`);
      if (!ZONE_SET.has(e.destinationZoneId)) errors.push(`${ev.id}:unregistered-destination`);
      if (Array.isArray(ev.zoneIds) && !ev.zoneIds.includes(e.destinationZoneId)) {
        errors.push(`${ev.id}:destination-outside-zones`);
      }
      if (!isInt(e.distanceM, 50, 2000)) errors.push(`${ev.id}:distanceM`);
    }
    validateWaves(ev, errors); // ambushers along the route
  }
  return ev;
}

export function validateCatalog(catalog = FIELD_EVENTS) {
  const snap = snapshot(catalog);
  if (!snap.ok || !Array.isArray(snap.value)) return { ok: false, errors: ['catalog:not-plain-array'] };
  const list = snap.value;
  const errors = [];
  if (list.length < EVENT_TYPES.length) errors.push('catalog:too-few');
  const ids = new Set();
  const typeCount = new Map(EVENT_TYPES.map((t) => [t, 0]));
  const zoneChance = new Map(ZONE_IDS.map((z) => [z, 0]));
  for (const raw of list) {
    const ev = validateEvent(raw, errors);
    if (!ev) continue;
    if (ids.has(ev.id)) errors.push(`duplicate-id:${ev.id}`);
    ids.add(ev.id);
    if (typeCount.has(ev.type)) typeCount.set(ev.type, typeCount.get(ev.type) + 1);
    if (Array.isArray(ev.zoneIds) && isNum(ev.spawnChancePct, 0, EVENT_CAPS.spawnChancePct)) {
      for (const z of ev.zoneIds) if (zoneChance.has(z)) zoneChance.set(z, zoneChance.get(z) + ev.spawnChancePct);
    }
  }
  for (const [t, n] of typeCount) if (n < 1) errors.push(`catalog:missing-type:${t}`);
  for (const [z, sum] of zoneChance) {
    if (sum > EVENT_CAPS.zoneSpawnChancePct) errors.push(`catalog:zone-chance-over-cap:${z}`);
  }
  return { ok: errors.length === 0, errors, count: list.length };
}

export const FIELD_EVENTS = Object.freeze([
  Object.freeze({
    id: 'altar_of_cursed_salt', name: '저주받은 제단', type: 'altar_wave',
    zoneIds: ['cursed_forest', 'hell_wasteland'], minLevel: 5, maxLevel: 30,
    spawnChancePct: 6, cooldownSec: 900,
    waves: [
      { wave: 1, enemyIds: ['cursed_cultist'], count: 4, levelOffset: 0 },
      { wave: 2, enemyIds: ['cursed_cultist', 'grave_skeleton'], count: 6, levelOffset: 1 },
      { wave: 3, enemyIds: ['thorn_brute', 'cursed_cultist'], count: 5, levelOffset: 2 },
    ],
    reward: { silverMin: 40, silverMax: 90, xp: 220, itemChancePct: 25, itemIds: ['rune_shard', 'salt_pouch'] },
  }),
  Object.freeze({
    id: 'altar_of_blood_moon', name: '피의 달 제단', type: 'altar_wave',
    zoneIds: ['blood_wilds'], minLevel: 8, maxLevel: 30,
    spawnChancePct: 5, cooldownSec: 1200,
    waves: [
      { wave: 1, enemyIds: ['blood_wolf'], count: 6, levelOffset: 0 },
      { wave: 2, enemyIds: ['blood_wolf', 'ash_hound'], count: 8, levelOffset: 1 },
    ],
    reward: { silverMin: 50, silverMax: 110, xp: 280, itemChancePct: 30, itemIds: ['rune_shard', 'healing_draught'] },
  }),
  Object.freeze({
    id: 'treasure_goblin_field', name: '보물 고블린', type: 'treasure_goblin',
    zoneIds: ['arden_outskirts', 'blood_wilds', 'cursed_forest', 'hell_wasteland'],
    minLevel: 3, maxLevel: 30, spawnChancePct: 3, cooldownSec: 1800,
    waves: [{ wave: 1, enemyIds: ['salt_bandit'], count: 1, levelOffset: 0 }],
    goblin: { fleeHpPct: 30, fleeAfterSec: 20, dropSilverMax: 150 },
    reward: { silverMin: 80, silverMax: 150, xp: 120, itemChancePct: 40, itemIds: ['goblin_coin', 'rune_shard'] },
  }),
  Object.freeze({
    id: 'escort_lost_mira', name: '길 잃은 모험가 미라', type: 'escort',
    zoneIds: ['blood_wilds', 'cursed_forest'], minLevel: 4, maxLevel: 30,
    spawnChancePct: 5, cooldownSec: 900,
    waves: [
      { wave: 1, enemyIds: ['blood_wolf'], count: 3, levelOffset: 0 },
      { wave: 2, enemyIds: ['salt_bandit'], count: 4, levelOffset: 1 },
    ],
    escort: { npcId: 'lost_adventurer_mira', destinationZoneId: 'blood_wilds', distanceM: 600 },
    reward: { silverMin: 30, silverMax: 60, xp: 180, itemChancePct: 15, itemIds: ['healing_draught', 'salt_pouch'] },
  }),
  Object.freeze({
    id: 'escort_pilgrim_sella', name: '순례자 셀라 호위', type: 'escort',
    zoneIds: ['arden_outskirts', 'blood_wilds'], minLevel: 2, maxLevel: 30,
    spawnChancePct: 5, cooldownSec: 900,
    waves: [{ wave: 1, enemyIds: ['salt_bandit'], count: 3, levelOffset: 0 }],
    escort: { npcId: 'pilgrim_sella', destinationZoneId: 'arden_outskirts', distanceM: 450 },
    reward: { silverMin: 20, silverMax: 45, xp: 140, itemChancePct: 10, itemIds: ['mana_draught'] },
  }),
  Object.freeze({
    id: 'ambush_salt_bandits', name: '소금 강도 기습', type: 'ambush',
    zoneIds: ['arden_outskirts', 'blood_wilds'], minLevel: 3, maxLevel: 30,
    spawnChancePct: 8, cooldownSec: 600,
    waves: [
      { wave: 1, enemyIds: ['salt_bandit'], count: 4, levelOffset: 0 },
      { wave: 2, enemyIds: ['salt_bandit', 'blood_wolf'], count: 5, levelOffset: 1 },
    ],
    reward: { silverMin: 25, silverMax: 70, xp: 160, itemChancePct: 20, itemIds: ['iron_scrap', 'salt_pouch'] },
  }),
  Object.freeze({
    id: 'ambush_hell_pack', name: '지옥 사냥개 무리', type: 'ambush',
    zoneIds: ['hell_wasteland'], minLevel: 10, maxLevel: 30,
    spawnChancePct: 7, cooldownSec: 900,
    waves: [
      { wave: 1, enemyIds: ['ash_hound', 'hell_imp'], count: 6, levelOffset: 1 },
      { wave: 2, enemyIds: ['hell_imp', 'forest_wraith'], count: 6, levelOffset: 2 },
    ],
    reward: { silverMin: 60, silverMax: 130, xp: 340, itemChancePct: 35, itemIds: ['rune_shard', 'iron_scrap'] },
  }),
]);

function readRng(rng) {
  // Accept a function or { next() }; anything else / non-finite / out of
  // [0,1) fails closed with no substitute roll.
  try {
    let v;
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng === 'object') {
      const d = Object.getOwnPropertyDescriptor(rng, 'next');
      if (!d || !('value' in d) || typeof d.value !== 'function') return null;
      v = d.value.call(rng);
    } else return null;
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1 ? v : null;
  } catch { return null; }
}

// Plan one encounter roll. Pure: caller persists receiptId atomically with
// any reward; a receiptId already in processedReceiptIds pays nothing again
// (reconnect / double-click / retransmission safe).
export function planEncounter(input) {
  const snap = snapshot(input);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, errors: ['input:not-plain-object'] };
  }
  // rng is a function/object-with-method: read it from the raw input, not snapshot.
  const { eventId, zoneId, playerLevel, receiptId, processedReceiptIds } = snap.value;
  const errors = [];
  const ev = FIELD_EVENTS.find((e) => e.id === eventId);
  if (!ev) errors.push('event:unregistered');
  if (!ZONE_SET.has(zoneId)) errors.push('zone:unregistered');
  if (ev && ZONE_SET.has(zoneId) && !ev.zoneIds.includes(zoneId)) errors.push('zone:not-eligible');
  if (!isInt(playerLevel, EVENT_CAPS.levelMin, EVENT_CAPS.levelMax)) errors.push('playerLevel');
  else if (ev && (playerLevel < ev.minLevel || playerLevel > ev.maxLevel)) errors.push('level:not-eligible');
  if (typeof receiptId !== 'string' || receiptId.length < 4 || receiptId.length > 80) errors.push('receiptId');
  if (!Array.isArray(processedReceiptIds) || processedReceiptIds.some((x) => typeof x !== 'string')) {
    errors.push('processedReceiptIds');
  }
  if (errors.length) return { ok: false, errors };

  if (processedReceiptIds.includes(receiptId)) {
    return { ok: true, triggered: false, duplicate: true, reward: null, receiptId };
  }
  const roll = readRng(input && typeof input === 'object'
    ? Object.getOwnPropertyDescriptor(input, 'rng')?.value : undefined);
  if (roll === null) return { ok: false, errors: ['rng:invalid'] };

  const triggered = roll * 100 < ev.spawnChancePct;
  if (!triggered) return { ok: true, triggered: false, duplicate: false, reward: null, receiptId };

  // Reward draw is separated from the trigger draw by normalizing the
  // triggered interval [0, spawnChancePct/100) back to [0, 1). Using the raw
  // roll here would compress rewards to the bottom of the range (e.g. a 6%
  // event could only ever pay silverMin..silverMin+3 of a 40..90 range).
  // roll=0 pays silverMin; roll just below the trigger bound pays silverMax.
  const rewardRoll = Math.min(roll / (ev.spawnChancePct / 100), 1 - Number.EPSILON);
  const span = ev.reward.silverMax - ev.reward.silverMin;
  const silver = ev.reward.silverMin + Math.floor(rewardRoll * (span + 1));
  return {
    ok: true, triggered: true, duplicate: false, receiptId,
    eventId: ev.id, type: ev.type, zoneId,
    waves: ev.waves.map((w) => ({ ...w, enemyIds: [...w.enemyIds] })),
    reward: {
      silver: Math.min(silver, EVENT_CAPS.silverMax),
      xp: ev.reward.xp,
      itemChancePct: ev.reward.itemChancePct,
      itemIds: [...ev.reward.itemIds],
    },
    cooldownSec: ev.cooldownSec,
    verification: VERIFICATION_LEVELS,
  };
}

export function listEvents(filter) {
  const snap = snapshot(filter ?? {});
  if (!snap.ok || typeof snap.value !== 'object' || Array.isArray(snap.value)) return { ok: false, errors: ['filter'] };
  const { type, zoneId } = snap.value;
  if (type !== undefined && !TYPE_SET.has(type)) return { ok: false, errors: ['type:unregistered'] };
  if (zoneId !== undefined && !ZONE_SET.has(zoneId)) return { ok: false, errors: ['zone:unregistered'] };
  const events = FIELD_EVENTS
    .filter((e) => (type === undefined || e.type === type) && (zoneId === undefined || e.zoneIds.includes(zoneId)))
    .map((e) => e.id);
  return { ok: true, events };
}
