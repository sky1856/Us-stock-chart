// SS2 — Act I zone pack standard v4.5 (pure data + validation/planning).
// Per zone: small 3-5 mob packs, narrow aggro radius, one mid elite, and the
// floor-3 boss blood_lord (single unified ID) cleared sequentially.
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

export const ACT1_BOSS_ID = 'blood_lord';
export const ACT1_BOSS_FLOOR = 3;
// Shared Act I completion record (same ID/record as RR1 finale + QQ3 bridge).
export const ACT1_COMPLETION = Object.freeze({
  bossId: ACT1_BOSS_ID,
  bossDefeatRecord: 'boss_defeat:blood_lord',
  sharedWith: 'act1_long_quests_v44:q8_warlord_finale+act1_to_act2_bridge_v44:defeat_act1_boss',
});

export const ZONE_IDS = Object.freeze([
  'arden_outskirts', 'blood_wilds', 'cursed_forest', 'hell_wasteland',
]);

// Registered normal enemies per zone (main-game ID alignment still required).
export const ZONE_ENEMY_IDS = Object.freeze({
  arden_outskirts: Object.freeze(['salt_bandit', 'grave_skeleton', 'ash_hound']),
  blood_wilds: Object.freeze(['blood_wolf', 'cursed_cultist', 'grave_skeleton']),
  cursed_forest: Object.freeze(['forest_wraith', 'thorn_brute', 'cursed_cultist']),
  hell_wasteland: Object.freeze(['hell_imp', 'ash_hound', 'thorn_brute']),
});
export const ENEMY_IDS = Object.freeze([...new Set(Object.values(ZONE_ENEMY_IDS).flat())]);
export const ELITE_IDS = Object.freeze([
  'elite_bandit_captain', 'elite_blood_alpha', 'elite_thorn_warden', 'elite_ash_overlord',
]);

export const PACK_CAPS = Object.freeze({
  packSizeMin: 3,          // small packs only: 3-5 mobs
  packSizeMax: 5,
  packsPerZoneMin: 2,
  packsPerZoneMax: 4,
  aggroRadiusMMax: 8,      // narrow aggro: no chain-pulling whole zone
  aggroRadiusMMin: 2,
  spacingMMax: 60,
  levelMin: 1,
  levelMax: 15,
  mobHpMax: 900,
  mobAtkMax: 30,
  mobDefMax: 20,
  mobXpMax: 120,
  mobSilverMax: 60,
  eliteHpMax: 2600,
  eliteAtkMax: 45,
  bossHpMin: 2000,
  bossHpMax: 9000,
  bossAtkMax: 60,
  zoneTotalHpMax: 9000,    // packs + elite, boss excluded
  zoneTotalXpMax: 1600,
  zoneTotalSilverMax: 800,
  actTotalHpMax: 30000,    // all zones + boss
  actTotalXpMax: 6000,
  actTotalSilverMax: 3000,
});

// Per-mob base stats (test hypotheses). Elite/boss carry their own stats.
export const ENEMY_STATS = Object.freeze({
  salt_bandit: Object.freeze({ hp: 55, atk: 5, def: 1, xp: 14, silver: 6 }),
  grave_skeleton: Object.freeze({ hp: 48, atk: 6, def: 2, xp: 15, silver: 4 }),
  ash_hound: Object.freeze({ hp: 70, atk: 8, def: 1, xp: 20, silver: 5 }),
  blood_wolf: Object.freeze({ hp: 95, atk: 10, def: 2, xp: 26, silver: 7 }),
  cursed_cultist: Object.freeze({ hp: 85, atk: 12, def: 1, xp: 30, silver: 10 }),
  forest_wraith: Object.freeze({ hp: 140, atk: 15, def: 3, xp: 42, silver: 12 }),
  thorn_brute: Object.freeze({ hp: 230, atk: 16, def: 6, xp: 55, silver: 14 }),
  hell_imp: Object.freeze({ hp: 175, atk: 19, def: 3, xp: 60, silver: 16 }),
});

const pack = (id, composition, aggroRadiusM, spacingM) => Object.freeze({
  id,
  composition: Object.freeze(composition.map(([enemyId, count]) => Object.freeze({ enemyId, count }))),
  aggroRadiusM,
  spacingM,
});

export const ACT1_ZONE_PACKS = Object.freeze([
  Object.freeze({
    zoneId: 'arden_outskirts', name: '아르덴 외곽', floor: 1, order: 1,
    minLevel: 1, maxLevel: 4,
    packs: Object.freeze([
      pack('arden_pack_1', [['salt_bandit', 3]], 5, 18),
      pack('arden_pack_2', [['grave_skeleton', 2], ['salt_bandit', 2]], 5, 20),
      pack('arden_pack_3', [['ash_hound', 2], ['grave_skeleton', 2]], 6, 22),
    ]),
    elite: Object.freeze({ id: 'elite_bandit_captain', name: '도적 대장', hp: 420, atk: 11, def: 4, xp: 120, silver: 60, aggroRadiusM: 7 }),
    boss: null,
  }),
  Object.freeze({
    zoneId: 'blood_wilds', name: '피의 황야', floor: 1, order: 2,
    minLevel: 4, maxLevel: 7,
    packs: Object.freeze([
      pack('blood_pack_1', [['blood_wolf', 4]], 6, 20),
      pack('blood_pack_2', [['cursed_cultist', 2], ['blood_wolf', 2]], 6, 22),
      pack('blood_pack_3', [['grave_skeleton', 3], ['cursed_cultist', 2]], 7, 24),
    ]),
    elite: Object.freeze({ id: 'elite_blood_alpha', name: '피의 우두머리 늑대', hp: 780, atk: 17, def: 5, xp: 200, silver: 90, aggroRadiusM: 7 }),
    boss: null,
  }),
  Object.freeze({
    zoneId: 'cursed_forest', name: '저주받은 숲', floor: 2, order: 3,
    minLevel: 7, maxLevel: 10,
    packs: Object.freeze([
      pack('forest_pack_1', [['forest_wraith', 3], ['cursed_cultist', 1]], 6, 22),
      pack('forest_pack_2', [['thorn_brute', 2], ['forest_wraith', 2]], 7, 26),
      pack('forest_pack_3', [['forest_wraith', 3], ['thorn_brute', 2]], 7, 28),
    ]),
    elite: Object.freeze({ id: 'elite_thorn_warden', name: '가시 감시자', hp: 1350, atk: 23, def: 9, xp: 320, silver: 130, aggroRadiusM: 8 }),
    boss: null,
  }),
  Object.freeze({
    zoneId: 'hell_wasteland', name: '지옥 황무지', floor: 3, order: 4,
    minLevel: 10, maxLevel: 13,
    packs: Object.freeze([
      pack('hell_pack_1', [['hell_imp', 4]], 7, 24),
      pack('hell_pack_2', [['ash_hound', 2], ['hell_imp', 3]], 7, 26),
      pack('hell_pack_3', [['thorn_brute', 2], ['hell_imp', 3]], 8, 30),
    ]),
    elite: Object.freeze({ id: 'elite_ash_overlord', name: '재의 군주 대행자', hp: 2100, atk: 30, def: 11, xp: 480, silver: 190, aggroRadiusM: 8 }),
    boss: Object.freeze({
      id: ACT1_BOSS_ID, name: '피의 군주', floor: ACT1_BOSS_FLOOR,
      hp: 5200, atk: 38, def: 14, xp: 900, silver: 500, aggroRadiusM: 8,
      defeatRecord: ACT1_COMPLETION.bossDefeatRecord,
    }),
  }),
]);

const ZONE_SET = new Set(ZONE_IDS);
const ENEMY_SET = new Set(ENEMY_IDS);
const ELITE_SET = new Set(ELITE_IDS);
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
const exactKeys = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
};
const validName = (v) => typeof v === 'string' && v.length >= 2 && v.length <= 40;

function packTotals(p) {
  const t = { mobs: 0, hp: 0, xp: 0, silver: 0, maxAtk: 0 };
  for (const c of p.composition) {
    const s = ENEMY_STATS[c.enemyId];
    t.mobs += c.count;
    t.hp += s.hp * c.count;
    t.xp += s.xp * c.count;
    t.silver += s.silver * c.count;
    t.maxAtk = Math.max(t.maxAtk, s.atk);
  }
  return t;
}

export function zoneTotals(zone) {
  const t = { mobs: 0, hp: 0, xp: 0, silver: 0 };
  for (const p of zone.packs) {
    const pt = packTotals(p);
    t.mobs += pt.mobs; t.hp += pt.hp; t.xp += pt.xp; t.silver += pt.silver;
  }
  t.hp += zone.elite.hp; t.xp += zone.elite.xp; t.silver += zone.elite.silver;
  return t;
}

function validateStatsBlock(b, errors, label, caps) {
  if (!isInt(b.hp, 1, caps.hp)) errors.push(`${label}:hp`);
  if (!isInt(b.atk, 1, caps.atk)) errors.push(`${label}:atk`);
  if (!isInt(b.def, 0, 30)) errors.push(`${label}:def`);
  if (!isInt(b.xp, 0, 2000)) errors.push(`${label}:xp`);
  if (!isInt(b.silver, 0, 1000)) errors.push(`${label}:silver`);
  if (!isNum(b.aggroRadiusM, PACK_CAPS.aggroRadiusMMin, PACK_CAPS.aggroRadiusMMax)) {
    errors.push(`${label}:aggroRadiusM`);
  }
}

function validateZone(zone, errors, seenPackIds) {
  if (!zone || typeof zone !== 'object' || Array.isArray(zone)) { errors.push('zone:not-object'); return null; }
  if (!exactKeys(zone, ['zoneId', 'name', 'floor', 'order', 'minLevel', 'maxLevel', 'packs', 'elite', 'boss'])) {
    errors.push('zone:keys'); return null;
  }
  if (!ZONE_SET.has(zone.zoneId)) { errors.push(`zone:unregistered:${String(zone.zoneId)}`); return null; }
  const z = zone.zoneId;
  if (!validName(zone.name)) errors.push(`${z}:name`);
  if (!isInt(zone.floor, 1, ACT1_BOSS_FLOOR)) errors.push(`${z}:floor`);
  if (!isInt(zone.order, 1, ZONE_IDS.length)) errors.push(`${z}:order`);
  if (ZONE_IDS[zone.order - 1] !== z) errors.push(`${z}:order-mismatch`);
  if (!isInt(zone.minLevel, PACK_CAPS.levelMin, PACK_CAPS.levelMax)) errors.push(`${z}:minLevel`);
  if (!isInt(zone.maxLevel, PACK_CAPS.levelMin, PACK_CAPS.levelMax)) errors.push(`${z}:maxLevel`);
  if (Number.isInteger(zone.minLevel) && Number.isInteger(zone.maxLevel) && zone.minLevel > zone.maxLevel) {
    errors.push(`${z}:level-range`);
  }

  const allowed = new Set(ZONE_ENEMY_IDS[z]);
  if (!Array.isArray(zone.packs) || zone.packs.length < PACK_CAPS.packsPerZoneMin
      || zone.packs.length > PACK_CAPS.packsPerZoneMax) {
    errors.push(`${z}:packs`);
  } else {
    for (const p of zone.packs) {
      if (!p || typeof p !== 'object' || Array.isArray(p)
          || !exactKeys(p, ['id', 'composition', 'aggroRadiusM', 'spacingM'])) {
        errors.push(`${z}:pack-keys`); continue;
      }
      if (typeof p.id !== 'string' || !ID_RE.test(p.id)) { errors.push(`${z}:pack-id`); continue; }
      if (seenPackIds.has(p.id)) errors.push(`${p.id}:duplicate-pack`);
      seenPackIds.add(p.id);
      if (!isNum(p.aggroRadiusM, PACK_CAPS.aggroRadiusMMin, PACK_CAPS.aggroRadiusMMax)) {
        errors.push(`${p.id}:aggroRadiusM`);
      }
      // spacing must exceed two aggro radii so packs cannot chain-pull
      if (!isNum(p.spacingM, 1, PACK_CAPS.spacingMMax)) errors.push(`${p.id}:spacingM`);
      else if (isNum(p.aggroRadiusM, 0, 1e9) && p.spacingM <= p.aggroRadiusM * 2) {
        errors.push(`${p.id}:spacing-chain-pull`);
      }
      if (!Array.isArray(p.composition) || p.composition.length < 1 || p.composition.length > 3) {
        errors.push(`${p.id}:composition`); continue;
      }
      let size = 0;
      const seenEnemy = new Set();
      for (const c of p.composition) {
        if (!c || typeof c !== 'object' || !exactKeys(c, ['enemyId', 'count'])) {
          errors.push(`${p.id}:composition-keys`); continue;
        }
        if (!ENEMY_SET.has(c.enemyId)) errors.push(`${p.id}:unregistered-enemy:${String(c.enemyId)}`);
        else if (!allowed.has(c.enemyId)) errors.push(`${p.id}:enemy-not-in-zone:${c.enemyId}`);
        if (seenEnemy.has(c.enemyId)) errors.push(`${p.id}:duplicate-enemy`);
        seenEnemy.add(c.enemyId);
        if (!isInt(c.count, 1, PACK_CAPS.packSizeMax)) errors.push(`${p.id}:count`);
        else size += c.count;
      }
      if (size < PACK_CAPS.packSizeMin || size > PACK_CAPS.packSizeMax) {
        errors.push(`${p.id}:pack-size:${size}`);
      }
    }
  }

  // exactly one mid elite per zone, stronger than any single pack mob
  const e = zone.elite;
  if (!e || typeof e !== 'object' || Array.isArray(e)
      || !exactKeys(e, ['id', 'name', 'hp', 'atk', 'def', 'xp', 'silver', 'aggroRadiusM'])) {
    errors.push(`${z}:elite-keys`);
  } else {
    if (!ELITE_SET.has(e.id)) errors.push(`${z}:unregistered-elite:${String(e.id)}`);
    if (!validName(e.name)) errors.push(`${z}:elite-name`);
    validateStatsBlock(e, errors, `${z}:elite`, { hp: PACK_CAPS.eliteHpMax, atk: PACK_CAPS.eliteAtkMax });
    const maxMobHp = Math.max(...ZONE_ENEMY_IDS[z].map((id) => ENEMY_STATS[id].hp));
    if (Number.isInteger(e.hp) && e.hp <= maxMobHp) errors.push(`${z}:elite-not-stronger`);
  }

  // boss: only in the final zone, single unified blood_lord on floor 3
  const isFinal = z === ZONE_IDS[ZONE_IDS.length - 1];
  if (!isFinal && zone.boss !== null) errors.push(`${z}:boss-only-final-zone`);
  if (isFinal) {
    const b = zone.boss;
    if (!b || typeof b !== 'object' || Array.isArray(b)
        || !exactKeys(b, ['id', 'name', 'floor', 'hp', 'atk', 'def', 'xp', 'silver', 'aggroRadiusM', 'defeatRecord'])) {
      errors.push(`${z}:boss-keys`);
    } else {
      if (b.id !== ACT1_BOSS_ID) errors.push(`${z}:boss-id-must-be-${ACT1_BOSS_ID}`);
      if (!validName(b.name)) errors.push(`${z}:boss-name`);
      if (b.floor !== ACT1_BOSS_FLOOR || zone.floor !== ACT1_BOSS_FLOOR) errors.push(`${z}:boss-floor`);
      if (!isInt(b.hp, PACK_CAPS.bossHpMin, PACK_CAPS.bossHpMax)) errors.push(`${z}:boss-hp`);
      validateStatsBlock(b, errors, `${z}:boss`, { hp: PACK_CAPS.bossHpMax, atk: PACK_CAPS.bossAtkMax });
      if (b.defeatRecord !== ACT1_COMPLETION.bossDefeatRecord) errors.push(`${z}:boss-defeat-record`);
      if (e && Number.isInteger(b.hp) && Number.isInteger(e.hp) && b.hp <= e.hp) {
        errors.push(`${z}:boss-not-stronger-than-elite`);
      }
    }
  }
  return zone;
}

export function validateCatalog(catalog = ACT1_ZONE_PACKS) {
  const snap = snapshot(catalog);
  if (!snap.ok) return { ok: false, errors: ['catalog:polluted-input'], count: 0 };
  const zones = snap.value;
  const errors = [];
  if (!Array.isArray(zones) || zones.length !== ZONE_IDS.length) {
    return { ok: false, errors: ['catalog:zone-count'], count: 0 };
  }
  // enemy stat registry sanity (caps)
  for (const id of ENEMY_IDS) {
    const s = ENEMY_STATS[id];
    if (!isInt(s.hp, 1, PACK_CAPS.mobHpMax) || !isInt(s.atk, 1, PACK_CAPS.mobAtkMax)
        || !isInt(s.def, 0, PACK_CAPS.mobDefMax) || !isInt(s.xp, 0, PACK_CAPS.mobXpMax)
        || !isInt(s.silver, 0, PACK_CAPS.mobSilverMax)) errors.push(`stats:${id}`);
  }
  const seenPackIds = new Set();
  const seenZones = new Set();
  const valid = [];
  for (const zone of zones) {
    const before = errors.length;
    const v = validateZone(zone, errors, seenPackIds);
    if (v) {
      if (seenZones.has(v.zoneId)) errors.push(`${v.zoneId}:duplicate-zone`);
      seenZones.add(v.zoneId);
      if (errors.length === before) valid.push(v);
    }
  }
  for (const id of ZONE_IDS) if (!seenZones.has(id)) errors.push(`catalog:missing-zone:${id}`);

  // sequential order + difficulty/balance totals (only on fully valid zones)
  let totals = null;
  if (valid.length === ZONE_IDS.length) {
    const ordered = [...valid].sort((a, b) => a.order - b.order);
    totals = { hp: 0, xp: 0, silver: 0, mobs: 0, zones: [] };
    let prev = null;
    for (const zone of ordered) {
      const t = zoneTotals(zone);
      totals.zones.push({ zoneId: zone.zoneId, ...t });
      totals.hp += t.hp; totals.xp += t.xp; totals.silver += t.silver; totals.mobs += t.mobs;
      if (t.hp > PACK_CAPS.zoneTotalHpMax) errors.push(`${zone.zoneId}:zone-hp-cap`);
      if (t.xp > PACK_CAPS.zoneTotalXpMax) errors.push(`${zone.zoneId}:zone-xp-cap`);
      if (t.silver > PACK_CAPS.zoneTotalSilverMax) errors.push(`${zone.zoneId}:zone-silver-cap`);
      if (prev) {
        if (zone.floor < prev.floor) errors.push(`${zone.zoneId}:floor-regress`);
        if (zone.minLevel < prev.minLevel || zone.maxLevel < prev.maxLevel) {
          errors.push(`${zone.zoneId}:level-regress`);
        }
        if (t.hp <= prev.t.hp) errors.push(`${zone.zoneId}:difficulty-not-increasing`);
        if (t.xp <= prev.t.xp) errors.push(`${zone.zoneId}:xp-not-increasing`);
        if (zone.elite.hp <= prev.eliteHp) errors.push(`${zone.zoneId}:elite-not-increasing`);
      }
      prev = { floor: zone.floor, minLevel: zone.minLevel, maxLevel: zone.maxLevel, t, eliteHp: zone.elite.hp };
    }
    const boss = ordered[ordered.length - 1].boss;
    totals.hp += boss.hp; totals.xp += boss.xp; totals.silver += boss.silver;
    if (totals.hp > PACK_CAPS.actTotalHpMax) errors.push('catalog:act-hp-cap');
    if (totals.xp > PACK_CAPS.actTotalXpMax) errors.push('catalog:act-xp-cap');
    if (totals.silver > PACK_CAPS.actTotalSilverMax) errors.push('catalog:act-silver-cap');
  }
  return { ok: errors.length === 0, errors, count: zones.length, totals };
}

export function getZone(zoneId) {
  if (typeof zoneId !== 'string' || !ZONE_SET.has(zoneId)) return { ok: false, errors: ['zone:unregistered'] };
  const zone = ACT1_ZONE_PACKS.find((z) => z.zoneId === zoneId);
  return { ok: true, zone, totals: zoneTotals(zone) };
}

export function listZones() {
  return {
    ok: true,
    zones: ACT1_ZONE_PACKS.map((z) => ({
      zoneId: z.zoneId, floor: z.floor, order: z.order,
      minLevel: z.minLevel, maxLevel: z.maxLevel,
      packCount: z.packs.length, eliteId: z.elite.id,
      bossId: z.boss ? z.boss.id : null, totals: zoneTotals(z),
    })),
  };
}

// Sequential progression: a zone unlocks only after every earlier zone's
// packs + elite are cleared; the boss needs the final zone cleared first.
// Forged progress (later zone cleared before earlier, unknown/duplicate IDs,
// boss defeated before unlock) fails closed.
export function planProgression(input) {
  const snap = snapshot(input);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, errors: ['input:polluted'] };
  }
  const { clearedPackIds, clearedEliteZoneIds, bossDefeated } = snap.value;
  if (!exactKeys(snap.value, ['clearedPackIds', 'clearedEliteZoneIds', 'bossDefeated'])) {
    return { ok: false, errors: ['input:keys'] };
  }
  const errors = [];
  const allPackIds = new Set(ACT1_ZONE_PACKS.flatMap((z) => z.packs.map((p) => p.id)));
  const checkIds = (list, allowed, label) => {
    if (!Array.isArray(list)) { errors.push(`${label}:not-array`); return new Set(); }
    const seen = new Set();
    for (const id of list) {
      if (typeof id !== 'string' || !allowed.has(id)) errors.push(`${label}:unregistered:${String(id)}`);
      if (seen.has(id)) errors.push(`${label}:duplicate:${String(id)}`);
      seen.add(id);
    }
    return seen;
  };
  const packs = checkIds(clearedPackIds, allPackIds, 'clearedPackIds');
  const elites = checkIds(clearedEliteZoneIds, ZONE_SET, 'clearedEliteZoneIds');
  if (typeof bossDefeated !== 'boolean') errors.push('bossDefeated:not-boolean');
  if (errors.length) return { ok: false, errors };

  const zoneCleared = ACT1_ZONE_PACKS.map((z) =>
    z.packs.every((p) => packs.has(p.id)) && elites.has(z.zoneId));
  // no skipping: a cleared later zone requires all earlier zones cleared
  for (let i = 1; i < zoneCleared.length; i++) {
    if (zoneCleared[i] && !zoneCleared[i - 1]) errors.push(`progression:skip:${ZONE_IDS[i]}`);
  }
  // partial progress in a later zone while earlier zone uncleared is forged
  for (let i = 1; i < ACT1_ZONE_PACKS.length; i++) {
    const touched = ACT1_ZONE_PACKS[i].packs.some((p) => packs.has(p.id)) || elites.has(ZONE_IDS[i]);
    if (touched && !zoneCleared[i - 1]) errors.push(`progression:locked-zone-progress:${ZONE_IDS[i]}`);
  }
  const bossReady = zoneCleared.every(Boolean);
  if (bossDefeated && !bossReady) errors.push('progression:boss-before-unlock');
  if (errors.length) return { ok: false, errors };

  const nextIdx = zoneCleared.findIndex((c) => !c);
  return {
    ok: true,
    clearedZoneIds: ZONE_IDS.filter((_, i) => zoneCleared[i]),
    nextZoneId: nextIdx === -1 ? null : ZONE_IDS[nextIdx],
    bossReady,
    bossId: ACT1_BOSS_ID,
    bossFloor: ACT1_BOSS_FLOOR,
    actComplete: bossReady && bossDefeated,
    defeatRecord: bossReady && bossDefeated ? ACT1_COMPLETION.bossDefeatRecord : null,
  };
}
