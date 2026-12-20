// ZZ7 세트 아이템 8종 (전사·궁수·마법사·성기사 각 2세트) 2/4피스 효과 데이터
// 순수 ES module: DOM 없음, Math.random 없음. 숫자는 테스트 가설이며 본편 통합·밸런스 미검증.
// 현행 직업은 warrior/mage/rogue/ranger. 궁수는 ranger 정본 ID를 쓰고 archer 별칭은 거부한다.
// 성기사(paladin)는 미래 직업이라 카탈로그에는 두되 availability='future'로 분리하고
// 현행 착용 계획(planSetBonuses)에서는 거부한다. 본편 직업 개방 시점에 다시 대조해야 한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

export const CURRENT_CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const FUTURE_CLASSES = Object.freeze(['paladin']);
export const SET_CLASSES = Object.freeze(['warrior', 'ranger', 'mage', 'paladin']);
export const SET_SLOTS = Object.freeze(['helm', 'chest', 'gloves', 'boots']);
export const REGISTERED_STATS = Object.freeze([
  'attack', 'defense', 'max_hp', 'max_mp', 'crit_chance', 'crit_damage',
  'attack_speed', 'move_speed', 'cooldown_reduction', 'hp_regen', 'mp_regen',
  'elemental_damage', 'healing_power', 'block_chance', 'dodge_chance',
]);
export const REGISTERED_TRIGGERS = Object.freeze([
  'on_hit', 'on_crit', 'on_kill', 'on_block', 'on_cast', 'low_hp',
]);

export const CAPS = Object.freeze({
  pieceStatMax: 200,
  itemLevelMin: 1,
  itemLevelMax: 60,
  statPctMax: 30,
  statFlatMax: 500,
  triggerChanceMax: 50,
  triggerCooldownMax: 60,
  triggerValueMax: 300,
  setsPerClass: 2,
  piecesPerSet: 4,
});

const ID_RE = /^[a-z][a-z0-9_]*$/;
const KO_RE = /^[가-힣][가-힣 ]*$/;

// ---- descriptor 전용 스냅샷 (getter 미실행, sparse/접근자/순환 거부) ----
function snapshot(value, depth = 0, seen = new Set()) {
  if (depth > 8) return { ok: false, reason: 'too_deep' };
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (seen.has(value)) return { ok: false, reason: 'cycle' };
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return { ok: false, reason: 'sparse_or_accessor' };
        const s = snapshot(d.value, depth + 1, seen);
        if (!s.ok) return s;
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false, reason: 'non_plain_object' };
    const out = {};
    for (const key of Object.keys(Object.getOwnPropertyDescriptors(value))) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return { ok: false, reason: 'accessor_property' };
      if (!d.enumerable) return { ok: false, reason: 'non_enumerable' };
      const s = snapshot(d.value, depth + 1, seen);
      if (!s.ok) return s;
      out[key] = s.value;
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const isKo = (v) => typeof v === 'string' && v.length >= 2 && v.length <= 20 && KO_RE.test(v);
const isNum = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const fail = (reason) => ({ ok: false, reason });

function validateEffect(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return fail('effect_not_object');
  if (e.type === 'stat_pct' || e.type === 'stat_flat') {
    if (!REGISTERED_STATS.includes(e.stat)) return fail('unregistered_stat');
    const max = e.type === 'stat_pct' ? CAPS.statPctMax : CAPS.statFlatMax;
    if (!isNum(e.value, 0.1, max)) return fail('effect_value_out_of_range');
    return { ok: true };
  }
  if (e.type === 'trigger') {
    if (!REGISTERED_TRIGGERS.includes(e.trigger)) return fail('unregistered_trigger');
    if (!REGISTERED_STATS.includes(e.stat)) return fail('unregistered_stat');
    if (!isNum(e.value, 0.1, CAPS.triggerValueMax)) return fail('effect_value_out_of_range');
    if (!isNum(e.chancePct, 1, CAPS.triggerChanceMax)) return fail('trigger_chance_out_of_range');
    if (!isNum(e.cooldownSec, 1, CAPS.triggerCooldownMax)) return fail('trigger_cooldown_out_of_range');
    return { ok: true };
  }
  return fail('unregistered_effect_type');
}

function validateSetRaw(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('set_not_object');
  if (!isId(s.id)) return fail('bad_set_id');
  if (!isKo(s.nameKo)) return fail('bad_set_name');
  if (!SET_CLASSES.includes(s.classId)) return fail('unregistered_class');
  const expectedAvailability = FUTURE_CLASSES.includes(s.classId) ? 'future' : 'current';
  if (s.availability !== expectedAvailability) return fail('availability_mismatch');
  if (!Array.isArray(s.pieces) || s.pieces.length !== CAPS.piecesPerSet) return fail('piece_count');
  const slots = new Set();
  const pieceIds = new Set();
  for (const p of s.pieces) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return fail('piece_not_object');
    if (!isId(p.id) || !p.id.startsWith(s.id + '_')) return fail('bad_piece_id');
    if (pieceIds.has(p.id)) return fail('duplicate_piece_id');
    pieceIds.add(p.id);
    if (!SET_SLOTS.includes(p.slot)) return fail('unregistered_slot');
    if (slots.has(p.slot)) return fail('duplicate_slot');
    slots.add(p.slot);
    if (!isKo(p.nameKo)) return fail('bad_piece_name');
    if (!isNum(p.itemLevel, CAPS.itemLevelMin, CAPS.itemLevelMax) || !Number.isInteger(p.itemLevel)) {
      return fail('item_level_out_of_range');
    }
    if (!p.stats || typeof p.stats !== 'object' || Array.isArray(p.stats)) return fail('stats_not_object');
    const statKeys = Object.keys(p.stats);
    if (statKeys.length < 1 || statKeys.length > 4) return fail('stat_count');
    for (const k of statKeys) {
      if (!REGISTERED_STATS.includes(k)) return fail('unregistered_stat');
      if (!isNum(p.stats[k], 0.1, CAPS.pieceStatMax)) return fail('piece_stat_out_of_range');
    }
  }
  if (slots.size !== SET_SLOTS.length) return fail('slot_coverage');
  if (!Array.isArray(s.bonuses) || s.bonuses.length !== 2) return fail('bonus_count');
  const tiers = s.bonuses.map((b) => b && b.pieces);
  if (tiers[0] !== 2 || tiers[1] !== 4) return fail('bonus_tiers_must_be_2_4');
  for (const b of s.bonuses) {
    if (!Array.isArray(b.effects) || b.effects.length < 1 || b.effects.length > 3) return fail('effect_count');
    for (const e of b.effects) {
      const v = validateEffect(e);
      if (!v.ok) return v;
    }
  }
  return { ok: true };
}

export function validateSet(input) {
  const s = snapshot(input);
  if (!s.ok) return fail(s.reason);
  return validateSetRaw(s.value);
}

export function validateCatalog(input = SETS) {
  const s = snapshot(input);
  if (!s.ok) return fail(s.reason);
  const catalog = s.value;
  if (!Array.isArray(catalog) || catalog.length !== 8) return fail('catalog_must_have_8_sets');
  const ids = new Set();
  const pieceIds = new Set();
  const perClass = {};
  for (const set of catalog) {
    const v = validateSetRaw(set);
    if (!v.ok) return v;
    if (ids.has(set.id)) return fail('duplicate_set_id');
    ids.add(set.id);
    perClass[set.classId] = (perClass[set.classId] || 0) + 1;
    for (const p of set.pieces) {
      if (pieceIds.has(p.id)) return fail('duplicate_piece_id');
      pieceIds.add(p.id);
    }
  }
  for (const c of SET_CLASSES) {
    if (perClass[c] !== CAPS.setsPerClass) return fail('sets_per_class_must_be_2');
  }
  return { ok: true, setCount: catalog.length, pieceCount: pieceIds.size };
}

function piece(setId, slot, nameKo, itemLevel, stats) {
  return { id: `${setId}_${slot}`, slot, nameKo, itemLevel, stats };
}

export const SETS = Object.freeze([
  {
    id: 'iron_oath', nameKo: '철의 맹세', classId: 'warrior', availability: 'current',
    pieces: [
      piece('iron_oath', 'helm', '철의 맹세 투구', 30, { defense: 42, max_hp: 120 }),
      piece('iron_oath', 'chest', '철의 맹세 흉갑', 30, { defense: 68, max_hp: 180 }),
      piece('iron_oath', 'gloves', '철의 맹세 건틀릿', 30, { attack: 24, defense: 28 }),
      piece('iron_oath', 'boots', '철의 맹세 장화', 30, { defense: 34, move_speed: 4 }),
    ],
    bonuses: [
      { pieces: 2, effects: [{ type: 'stat_flat', stat: 'defense', value: 60 }, { type: 'stat_flat', stat: 'max_hp', value: 200 }] },
      { pieces: 4, effects: [{ type: 'stat_pct', stat: 'defense', value: 12 }, { type: 'trigger', trigger: 'on_block', stat: 'hp_regen', value: 40, chancePct: 25, cooldownSec: 8 }] },
    ],
  },
  {
    id: 'crimson_warlord', nameKo: '붉은 군주', classId: 'warrior', availability: 'current',
    pieces: [
      piece('crimson_warlord', 'helm', '붉은 군주 투구', 36, { attack: 30, crit_chance: 3 }),
      piece('crimson_warlord', 'chest', '붉은 군주 흉갑', 36, { attack: 38, defense: 52 }),
      piece('crimson_warlord', 'gloves', '붉은 군주 건틀릿', 36, { attack: 34, attack_speed: 5 }),
      piece('crimson_warlord', 'boots', '붉은 군주 장화', 36, { attack: 22, move_speed: 5 }),
    ],
    bonuses: [
      { pieces: 2, effects: [{ type: 'stat_pct', stat: 'attack', value: 8 }] },
      { pieces: 4, effects: [{ type: 'stat_pct', stat: 'crit_damage', value: 20 }, { type: 'trigger', trigger: 'on_kill', stat: 'attack_speed', value: 15, chancePct: 50, cooldownSec: 10 }] },
    ],
  },
  {
    id: 'wind_hunter', nameKo: '바람 사냥꾼', classId: 'ranger', availability: 'current',
    pieces: [
      piece('wind_hunter', 'helm', '바람 사냥꾼 후드', 30, { attack: 26, crit_chance: 4 }),
      piece('wind_hunter', 'chest', '바람 사냥꾼 가죽갑옷', 30, { attack: 30, defense: 40 }),
      piece('wind_hunter', 'gloves', '바람 사냥꾼 장갑', 30, { attack: 24, attack_speed: 6 }),
      piece('wind_hunter', 'boots', '바람 사냥꾼 장화', 30, { move_speed: 8, dodge_chance: 3 }),
    ],
    bonuses: [
      { pieces: 2, effects: [{ type: 'stat_pct', stat: 'attack_speed', value: 10 }, { type: 'stat_flat', stat: 'move_speed', value: 5 }] },
      { pieces: 4, effects: [{ type: 'stat_pct', stat: 'crit_chance', value: 12 }, { type: 'trigger', trigger: 'on_crit', stat: 'move_speed', value: 12, chancePct: 30, cooldownSec: 6 }] },
    ],
  },
  {
    id: 'thorn_shadow', nameKo: '가시 그림자', classId: 'ranger', availability: 'current',
    pieces: [
      piece('thorn_shadow', 'helm', '가시 그림자 후드', 36, { attack: 32, dodge_chance: 4 }),
      piece('thorn_shadow', 'chest', '가시 그림자 가죽갑옷', 36, { attack: 36, defense: 44 }),
      piece('thorn_shadow', 'gloves', '가시 그림자 장갑', 36, { attack: 30, crit_damage: 8 }),
      piece('thorn_shadow', 'boots', '가시 그림자 장화', 36, { move_speed: 7, attack: 20 }),
    ],
    bonuses: [
      { pieces: 2, effects: [{ type: 'stat_pct', stat: 'crit_damage', value: 15 }] },
      { pieces: 4, effects: [{ type: 'stat_pct', stat: 'attack', value: 10 }, { type: 'trigger', trigger: 'on_hit', stat: 'elemental_damage', value: 45, chancePct: 20, cooldownSec: 5 }] },
    ],
  },
  {
    id: 'arcane_star', nameKo: '비전의 별', classId: 'mage', availability: 'current',
    pieces: [
      piece('arcane_star', 'helm', '비전의 별 모자', 30, { attack: 34, max_mp: 140 }),
      piece('arcane_star', 'chest', '비전의 별 로브', 30, { attack: 40, defense: 30 }),
      piece('arcane_star', 'gloves', '비전의 별 장갑', 30, { attack: 28, cooldown_reduction: 4 }),
      piece('arcane_star', 'boots', '비전의 별 장화', 30, { move_speed: 5, max_mp: 90 }),
    ],
    bonuses: [
      { pieces: 2, effects: [{ type: 'stat_flat', stat: 'max_mp', value: 250 }, { type: 'stat_flat', stat: 'mp_regen', value: 8 }] },
      { pieces: 4, effects: [{ type: 'stat_pct', stat: 'attack', value: 12 }, { type: 'trigger', trigger: 'on_cast', stat: 'cooldown_reduction', value: 10, chancePct: 25, cooldownSec: 12 }] },
    ],
  },
  {
    id: 'frost_abyss', nameKo: '서리 심연', classId: 'mage', availability: 'current',
    pieces: [
      piece('frost_abyss', 'helm', '서리 심연 모자', 36, { attack: 38, elemental_damage: 20 }),
      piece('frost_abyss', 'chest', '서리 심연 로브', 36, { attack: 44, defense: 36 }),
      piece('frost_abyss', 'gloves', '서리 심연 장갑', 36, { attack: 32, crit_chance: 3 }),
      piece('frost_abyss', 'boots', '서리 심연 장화', 36, { move_speed: 5, defense: 24 }),
    ],
    bonuses: [
      { pieces: 2, effects: [{ type: 'stat_pct', stat: 'elemental_damage', value: 15 }] },
      { pieces: 4, effects: [{ type: 'stat_pct', stat: 'crit_damage', value: 18 }, { type: 'trigger', trigger: 'on_crit', stat: 'elemental_damage', value: 70, chancePct: 30, cooldownSec: 7 }] },
    ],
  },
  {
    id: 'dawn_judgment', nameKo: '새벽의 심판', classId: 'paladin', availability: 'future',
    pieces: [
      piece('dawn_judgment', 'helm', '새벽의 심판 투구', 36, { attack: 32, defense: 46 }),
      piece('dawn_judgment', 'chest', '새벽의 심판 흉갑', 36, { attack: 36, defense: 62 }),
      piece('dawn_judgment', 'gloves', '새벽의 심판 건틀릿', 36, { attack: 28, healing_power: 18 }),
      piece('dawn_judgment', 'boots', '새벽의 심판 장화', 36, { defense: 36, move_speed: 4 }),
    ],
    bonuses: [
      { pieces: 2, effects: [{ type: 'stat_pct', stat: 'healing_power', value: 15 }] },
      { pieces: 4, effects: [{ type: 'stat_pct', stat: 'attack', value: 10 }, { type: 'trigger', trigger: 'on_hit', stat: 'healing_power', value: 50, chancePct: 20, cooldownSec: 9 }] },
    ],
  },
  {
    id: 'holy_aegis', nameKo: '성스러운 방벽', classId: 'paladin', availability: 'future',
    pieces: [
      piece('holy_aegis', 'helm', '성스러운 방벽 투구', 36, { defense: 50, max_hp: 140 }),
      piece('holy_aegis', 'chest', '성스러운 방벽 흉갑', 36, { defense: 72, max_hp: 200 }),
      piece('holy_aegis', 'gloves', '성스러운 방벽 건틀릿', 36, { defense: 36, block_chance: 4 }),
      piece('holy_aegis', 'boots', '성스러운 방벽 장화', 36, { defense: 40, move_speed: 3 }),
    ],
    bonuses: [
      { pieces: 2, effects: [{ type: 'stat_flat', stat: 'block_chance', value: 6 }, { type: 'stat_flat', stat: 'max_hp', value: 250 }] },
      { pieces: 4, effects: [{ type: 'stat_pct', stat: 'defense', value: 15 }, { type: 'trigger', trigger: 'low_hp', stat: 'hp_regen', value: 80, chancePct: 50, cooldownSec: 30 }] },
    ],
  },
]);

const SET_BY_ID = new Map(SETS.map((s) => [s.id, s]));
const PIECE_TO_SET = new Map();
for (const s of SETS) for (const p of s.pieces) PIECE_TO_SET.set(p.id, s);

export function getSet(id) {
  if (!isId(id)) return null;
  return SET_BY_ID.get(id) || null;
}

export function listSets(filter = {}) {
  const s = snapshot(filter);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return fail('bad_filter');
  const { classId, availability } = s.value;
  if (classId !== undefined && !SET_CLASSES.includes(classId)) return fail('unregistered_class');
  if (availability !== undefined && availability !== 'current' && availability !== 'future') {
    return fail('bad_availability');
  }
  const sets = SETS.filter(
    (set) => (classId === undefined || set.classId === classId)
      && (availability === undefined || set.availability === availability),
  );
  return { ok: true, sets: sets.map((set) => set.id) };
}

// 착용 계획: 현행 직업만, 중복/미등록/직업 불일치/미래 직업 세트는 fail-closed.
// 반환 집계는 세트 보너스만이며 피스 자체 스탯·본편 판정과 합산하는 단계는 통합 조건이다.
export function planSetBonuses(input) {
  const s = snapshot(input);
  if (!s.ok) return fail(s.reason);
  const req = s.value;
  if (!req || typeof req !== 'object' || Array.isArray(req)) return fail('request_not_object');
  if (FUTURE_CLASSES.includes(req.classId)) return fail('future_class_not_open');
  if (!CURRENT_CLASSES.includes(req.classId)) return fail('unregistered_class');
  if (!Array.isArray(req.equippedPieceIds) || req.equippedPieceIds.length > 4) return fail('equipped_count');
  const seen = new Set();
  const counts = new Map();
  for (const pieceId of req.equippedPieceIds) {
    if (!isId(pieceId)) return fail('bad_piece_id');
    if (seen.has(pieceId)) return fail('duplicate_equipped_piece');
    seen.add(pieceId);
    const set = PIECE_TO_SET.get(pieceId);
    if (!set) return fail('unknown_piece');
    if (set.availability !== 'current') return fail('future_set_not_open');
    if (set.classId !== req.classId) return fail('class_mismatch');
    counts.set(set.id, (counts.get(set.id) || 0) + 1);
  }
  const activeBonuses = [];
  const flat = {};
  const pct = {};
  const triggers = [];
  for (const [setId, count] of counts) {
    const set = SET_BY_ID.get(setId);
    for (const bonus of set.bonuses) {
      if (count < bonus.pieces) continue;
      activeBonuses.push({ setId, pieces: bonus.pieces, equipped: count });
      for (const e of bonus.effects) {
        if (e.type === 'stat_flat') flat[e.stat] = (flat[e.stat] || 0) + e.value;
        else if (e.type === 'stat_pct') pct[e.stat] = (pct[e.stat] || 0) + e.value;
        else triggers.push({ setId, ...e });
      }
    }
  }
  return {
    ok: true,
    classId: req.classId,
    counts: Object.fromEntries(counts),
    activeBonuses,
    aggregated: { flat, pct },
    triggers,
    verification: VERIFICATION_LEVELS.module,
  };
}
