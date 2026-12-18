// 세트/유니크 아이템 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지, 입력 무변경.
// 독립 스키마: items_legendary.js / codex_synergies.js를 import·수정하지 않는다.
// 이중 가산 방지: 모든 보너스는 출처 태그(source='set_uniques' + sourceKey)를 달고
// 반환되며, 같은 sourceKey는 merge/apply 단계에서 두 번 더해지지 않는다.
// 부분 중복: computeSu* 결과는 출처별 항목(entries: [{sourceKey, stats, rawStats}])으로
// 쪼개져 있어, A를 먼저 합산한 뒤 [A,B] 묶음을 넣어도 A만 건너뛰고 B만 적용된다.
// entries 없이 부분 중복된 묶음은 쪼갤 수 없으므로 조용히 버리지 않고
// errors에 'partial_overlap_undecomposable:<keys>'를 명시해 돌려준다(ok=false).
// applySuBonuses 계약: 반환 stats는 적용 대상 필드(SU_STAT_KEYS)만 담는다.
// 본체 스탯 전체(maxHp/maxMp 등)를 이 결과로 치환하면 안 되며, 전체 보존이
// 필요하면 mergeSuBonusesIntoStats를 쓴다.
// 다른 모듈 출처(source가 items_legendary/codex_synergies 등)로 표시된 장비는
// 이 모듈에서 세지 않는다. 합산 캡은 기존 기준과 동일: 치명타 0.75 /
// 쿨다운 감소 0.40 / 흡혈 0.25 (items_legendary STAT_CAPS와 같은 값, 복제 상수).
// 수치는 테스트 가설이며 닷 밸런스 기준표 확정 시 조정한다.

export const SET_UNIQUES_SOURCE = 'set_uniques';

// 기존 합산 캡과 동일 기준. 이 모듈 단독 합산에서도, 외부 스탯에 적용할 때도
// 이 값을 넘기지 않는다.
export const SU_STAT_CAPS = Object.freeze({
  crit: 0.75, cooldownReduction: 0.40, lifesteal: 0.25,
});
export const SU_STAT_KEYS = Object.freeze([
  'atk', 'def', 'hp', 'mp', 'speed', 'crit', 'critDmg',
  'cooldownReduction', 'lifesteal', 'goldFind', 'luck',
]);
const STAT_KEY_SET = new Set(SU_STAT_KEYS);

// 부위 7종 (기존 장비 부위와 같은 id 체계 — 어댑터 연결용, 스키마는 독립).
export const SU_SLOTS = Object.freeze([
  { id: 'weapon', name: '무기' }, { id: 'helm', name: '투구' },
  { id: 'armor', name: '갑옷' }, { id: 'gloves', name: '장갑' },
  { id: 'boots', name: '장화' }, { id: 'amulet', name: '목걸이' },
  { id: 'ring', name: '반지' },
].map(Object.freeze));
const SLOT_IDS = new Set(SU_SLOTS.map((s) => s.id));
export const isSuSlot = (id) => SLOT_IDS.has(id);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const safeGet = (obj, key) => {
  try { return obj == null ? undefined : obj[key]; } catch { return undefined; }
};
const freezeStats = (stats) => Object.freeze({ ...stats });

// ── 세트 6종 (각 2~4부위) ──────────────────────────────────────────────
// tiers: 장착 부위 수 2/3/4 단계 보너스(세트 총 부위 수까지만 정의).
// aura: unlockTier 이상에서 켜지는 오라/특수 효과. stats는 오라 스탯(합산 포함),
// effect는 본체가 해석할 비스탯 효과 기술자.
const P = (id, name, slot, stats, valueSilver) =>
  Object.freeze({ id, name, slot, stats: freezeStats(stats), valueSilver });
const S = (id, name, theme, pieces, tiers, aura) => Object.freeze({
  id, name, theme,
  pieces: Object.freeze(pieces),
  tiers: Object.freeze(Object.fromEntries(
    Object.entries(tiers).map(([k, v]) => [k, freezeStats(v)]))),
  aura: Object.freeze({ ...aura, stats: freezeStats(aura.stats || {}) }),
});

export const SU_SETS = Object.freeze([
  S('su_ashen_oath', '잿빛 맹세', '방어·체력', [
    P('su_ashen_oath_helm', '잿빛 맹세 투구', 'helm', { def: 7, hp: 35 }, 820.5),
    P('su_ashen_oath_armor', '잿빛 맹세 갑옷', 'armor', { def: 16, hp: 80 }, 1640.25),
    P('su_ashen_oath_gloves', '잿빛 맹세 장갑', 'gloves', { def: 5, atk: 4 }, 610.75),
    P('su_ashen_oath_boots', '잿빛 맹세 장화', 'boots', { def: 5, speed: 2 }, 590.5),
  ], {
    2: { def: 8, hp: 40 },
    3: { def: 6, hp: 35 },
    4: { def: 10, hp: 60, cooldownReduction: 0.05 },
  }, {
    id: 'aura_ashen_guard', name: '잿빛 수호 오라', unlockTier: 4, radius: 4,
    stats: { def: 4 }, effect: { kind: 'damage_reduction', value: 0.06 },
    desc: '반경 4 내 아군 받는 피해 -6%, 방어 +4',
  }),
  S('su_salt_reaver', '소금 약탈자', '공격·흡혈', [
    P('su_salt_reaver_weapon', '소금 약탈자 검', 'weapon', { atk: 18, lifesteal: 0.03 }, 1980.5),
    P('su_salt_reaver_gloves', '소금 약탈자 장갑', 'gloves', { atk: 6, crit: 0.03 }, 720.25),
    P('su_salt_reaver_ring', '소금 약탈자 반지', 'ring', { atk: 5, lifesteal: 0.02 }, 845.75),
    P('su_salt_reaver_amulet', '소금 약탈자 목걸이', 'amulet', { atk: 6, hp: 30 }, 910.5),
  ], {
    2: { atk: 8, lifesteal: 0.03 },
    3: { atk: 6, crit: 0.04 },
    4: { atk: 10, lifesteal: 0.05, critDmg: 0.20 },
  }, {
    id: 'aura_salt_hunger', name: '소금 굶주림 오라', unlockTier: 4, radius: 3,
    stats: { lifesteal: 0.02 }, effect: { kind: 'on_kill_heal', value: 12 },
    desc: '반경 3 내 처치 시 체력 +12, 흡혈 +2%',
  }),
  S('su_tide_oracle', '조수 예언자', '마나·쿨감', [
    P('su_tide_oracle_helm', '조수 예언자 서클릿', 'helm', { mp: 45, cooldownReduction: 0.04 }, 880.5),
    P('su_tide_oracle_amulet', '조수 예언자 목걸이', 'amulet', { mp: 40, cooldownReduction: 0.04 }, 940.25),
    P('su_tide_oracle_ring', '조수 예언자 반지', 'ring', { mp: 25, crit: 0.03 }, 760.75),
  ], {
    2: { mp: 50, cooldownReduction: 0.05 },
    3: { mp: 40, cooldownReduction: 0.06, critDmg: 0.15 },
  }, {
    id: 'aura_tide_flow', name: '조수 흐름 오라', unlockTier: 3, radius: 5,
    stats: { cooldownReduction: 0.03 }, effect: { kind: 'mana_regen', value: 2 },
    desc: '반경 5 내 마나 재생 +2/초, 쿨타임 감소 +3%',
  }),
  S('su_gilded_ledger', '금박 원장', '골드·행운', [
    P('su_gilded_ledger_gloves', '금박 원장 장갑', 'gloves', { goldFind: 0.08, luck: 4 }, 690.5),
    P('su_gilded_ledger_boots', '금박 원장 장화', 'boots', { speed: 3, goldFind: 0.06 }, 640.25),
    P('su_gilded_ledger_amulet', '금박 원장 목걸이', 'amulet', { luck: 6, hp: 25 }, 870.75),
  ], {
    2: { goldFind: 0.12, luck: 5 },
    3: { goldFind: 0.15, luck: 8, speed: 2 },
  }, {
    id: 'aura_gilded_fortune', name: '금박 행운 오라', unlockTier: 3, radius: 4,
    stats: { luck: 4 }, effect: { kind: 'drop_chance', value: 0.05 },
    desc: '반경 4 내 드랍 확률 +5%, 행운 +4',
  }),
  S('su_thorn_duelist', '가시 결투가', '치명타·속도', [
    P('su_thorn_duelist_weapon', '가시 결투가 레이피어', 'weapon', { atk: 15, crit: 0.05, speed: 2 }, 1750.5),
    P('su_thorn_duelist_boots', '가시 결투가 장화', 'boots', { speed: 4, crit: 0.03 }, 660.25),
  ], {
    2: { crit: 0.06, speed: 3, critDmg: 0.15 },
  }, {
    id: 'aura_thorn_stance', name: '가시 자세 오라', unlockTier: 2, radius: 2,
    stats: { crit: 0.02 }, effect: { kind: 'riposte_chance', value: 0.10 },
    desc: '피격 시 10% 반격, 치명타 +2%',
  }),
  S('su_abyss_cartographer', '심연 지도제작자', '균형·탐험', [
    P('su_abyss_cartographer_helm', '심연 지도제작자 후드', 'helm', { def: 6, mp: 30, luck: 3 }, 790.5),
    P('su_abyss_cartographer_armor', '심연 지도제작자 외투', 'armor', { def: 13, hp: 65 }, 1420.25),
    P('su_abyss_cartographer_boots', '심연 지도제작자 장화', 'boots', { speed: 3, def: 4 }, 620.75),
    P('su_abyss_cartographer_ring', '심연 지도제작자 나침반 반지', 'ring', { atk: 5, mp: 20, goldFind: 0.05 }, 810.5),
  ], {
    2: { def: 6, luck: 4 },
    3: { hp: 45, mp: 30 },
    4: { atk: 8, def: 8, cooldownReduction: 0.05, lifesteal: 0.03 },
  }, {
    id: 'aura_abyss_chart', name: '심연 해도 오라', unlockTier: 4, radius: 6,
    stats: { speed: 2 }, effect: { kind: 'reveal_radius', value: 2 },
    desc: '탐지 반경 +2, 이동 속도 +2',
  }),
]);

const SET_BY = new Map(SU_SETS.map((s) => [s.id, s]));
export const getSuSet = (id) => SET_BY.get(id) || null;

export const SU_SET_PIECES = Object.freeze(SU_SETS.flatMap((s) =>
  s.pieces.map((p) => Object.freeze({ ...p, setId: s.id }))));
const PIECE_BY = new Map(SU_SET_PIECES.map((p) => [p.id, p]));
export const getSuSetPiece = (id) => PIECE_BY.get(id) || null;

// ── 유니크 18종 ─────────────────────────────────────────────────────────
// 고정 스탯 + 특수 효과 기술자(effect). 오라형 유니크는 aura 필드를 가진다.
const U = (id, name, slot, stats, effect, valueSilver, aura = null) => Object.freeze({
  id, name, slot, stats: freezeStats(stats),
  effect: Object.freeze({ ...effect }), valueSilver,
  aura: aura ? Object.freeze({ ...aura, stats: freezeStats(aura.stats || {}) }) : null,
});

export const SU_UNIQUES = Object.freeze([
  U('uq_saltfang', '소금 송곳니', 'weapon', { atk: 22, crit: 0.06 },
    { kind: 'bleed_on_crit', value: 0.30, desc: '치명타 시 30% 출혈' }, 3200.5),
  U('uq_emberbrand', '잿불 낙인검', 'weapon', { atk: 20, critDmg: 0.25 },
    { kind: 'burn_on_hit', value: 8, desc: '타격 시 화상 8/초' }, 3050.25),
  U('uq_tidecaller', '조수 부름 지팡이', 'weapon', { atk: 14, mp: 60, cooldownReduction: 0.06 },
    { kind: 'mana_on_kill', value: 10, desc: '처치 시 마나 +10' }, 2980.75),
  U('uq_gravekeeper_helm', '묘지기 투구', 'helm', { def: 10, hp: 55 },
    { kind: 'undead_damage', value: 0.20, desc: '언데드에게 피해 +20%' }, 2100.5),
  U('uq_oracle_veil', '예언자의 베일', 'helm', { def: 6, mp: 50, cooldownReduction: 0.05 },
    { kind: 'dodge_chance', value: 0.08, desc: '회피 확률 +8%' }, 2250.25),
  U('uq_abyss_plate', '심연 판금갑옷', 'armor', { def: 24, hp: 120 },
    { kind: 'thorns', value: 0.15, desc: '받은 피해 15% 반사' }, 3600.5),
  U('uq_merchant_vest', '상인의 조끼', 'armor', { def: 12, goldFind: 0.15, luck: 6 },
    { kind: 'silver_discount', value: 0.10, desc: '상점 가격 -10%' }, 2400.75),
  U('uq_leech_gloves', '거머리 장갑', 'gloves', { atk: 7, lifesteal: 0.06 },
    { kind: 'heal_on_crit', value: 6, desc: '치명타 시 체력 +6' }, 2300.5),
  U('uq_quickdraw_gloves', '속사 장갑', 'gloves', { atk: 6, speed: 3, cooldownReduction: 0.04 },
    { kind: 'attack_speed', value: 0.12, desc: '공격 속도 +12%' }, 2150.25),
  U('uq_windwalker_boots', '바람걸음 장화', 'boots', { speed: 6, crit: 0.04 },
    { kind: 'move_speed', value: 0.15, desc: '이동 속도 +15%' }, 2050.5,
    { id: 'aura_windwalker', name: '바람걸음 오라', unlockTier: 1, radius: 3,
      stats: { speed: 1 }, effect: { kind: 'ally_speed', value: 0.05 },
      desc: '반경 3 내 아군 이동 속도 +5%' }),
  U('uq_stonepath_boots', '돌길 장화', 'boots', { def: 8, hp: 45, speed: 1 },
    { kind: 'knockback_resist', value: 0.50, desc: '넉백 저항 +50%' }, 1900.75),
  U('uq_heart_of_salt', '소금의 심장', 'amulet', { hp: 90, mp: 40 },
    { kind: 'hp_regen', value: 3, desc: '체력 재생 +3/초' }, 2750.5,
    { id: 'aura_salt_heart', name: '소금 심장 오라', unlockTier: 1, radius: 4,
      stats: { hp: 20 }, effect: { kind: 'ally_hp_regen', value: 1 },
      desc: '반경 4 내 아군 체력 재생 +1/초' }),
  U('uq_void_pendant', '공허 펜던트', 'amulet', { atk: 8, cooldownReduction: 0.07 },
    { kind: 'cooldown_reset_chance', value: 0.05, desc: '스킬 사용 시 5% 쿨타임 초기화' }, 2900.25),
  U('uq_gilded_eye', '금박 눈', 'amulet', { luck: 10, goldFind: 0.10 },
    { kind: 'rare_drop_chance', value: 0.04, desc: '희귀 드랍 확률 +4%' }, 2600.75),
  U('uq_blood_ring', '피의 반지', 'ring', { atk: 9, lifesteal: 0.07 },
    { kind: 'low_hp_damage', value: 0.25, desc: '체력 30% 이하에서 피해 +25%' }, 2850.5),
  U('uq_frost_ring', '서리 반지', 'ring', { atk: 7, mp: 30, crit: 0.04 },
    { kind: 'slow_on_hit', value: 0.20, desc: '타격 시 이동 속도 -20% 둔화' }, 2350.25),
  U('uq_signet_of_debt', '빚의 인장', 'ring', { goldFind: 0.20, luck: 5 },
    { kind: 'silver_on_kill', value: 2.5, desc: '처치 시 은화 +2.5' }, 2200.5),
  U('uq_warden_signet', '수호자 인장', 'ring', { def: 6, hp: 60 },
    { kind: 'shield_on_low_hp', value: 80, desc: '체력 25% 이하 시 보호막 80' }, 2450.75),
]);
const UNIQUE_BY = new Map(SU_UNIQUES.map((u) => [u.id, u]));
export const getSuUnique = (id) => UNIQUE_BY.get(id) || null;

// ── 입력 정규화 ─────────────────────────────────────────────────────────
// 허용 입력: id 문자열 배열 / 장비 객체 배열 / {slot: 장비} 맵.
// 장비 객체는 {id|pieceId|uniqueId|templateId, slot?, setId?, source?}.
// 규칙: 부위당 1개만 인정(중복 부위 무증가, 먼저 온 유효 장비가 부위를 차지),
// 같은 id 중복 무증가, 다른 모듈 출처(source가 set_uniques가 아님)는 제외,
// 오염/이상 입력은 예외 없이 rejected로 보고. 입력은 절대 변경하지 않는다.
function resolveEntry(raw, slotHint) {
  if (typeof raw === 'string') raw = { id: raw };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'invalid_entry' };
  }
  const source = safeGet(raw, 'source');
  if (source !== undefined && source !== null && source !== SET_UNIQUES_SOURCE) {
    return { ok: false, reason: 'foreign_source' };
  }
  const id = safeGet(raw, 'id') ?? safeGet(raw, 'pieceId')
    ?? safeGet(raw, 'uniqueId') ?? safeGet(raw, 'templateId');
  if (typeof id !== 'string' || !id) return { ok: false, reason: 'missing_id' };
  const piece = PIECE_BY.get(id);
  const unique = piece ? null : UNIQUE_BY.get(id);
  if (!piece && !unique) return { ok: false, reason: 'unknown_id' };
  const def = piece || unique;
  const claimedSlot = safeGet(raw, 'slot') ?? slotHint;
  if (claimedSlot !== undefined && claimedSlot !== null && claimedSlot !== def.slot) {
    return { ok: false, reason: 'slot_mismatch' };
  }
  if (piece) {
    const claimedSet = safeGet(raw, 'setId');
    if (claimedSet !== undefined && claimedSet !== null && claimedSet !== piece.setId) {
      return { ok: false, reason: 'set_mismatch' };
    }
  }
  return {
    ok: true,
    item: Object.freeze({
      kind: piece ? 'set_piece' : 'unique',
      id, slot: def.slot, setId: piece ? piece.setId : null,
      source: SET_UNIQUES_SOURCE,
    }),
  };
}

export function normalizeEquipped(input) {
  const items = [];
  const rejected = [];
  const usedSlots = new Set();
  const usedIds = new Set();
  let entries = [];
  try {
    if (Array.isArray(input)) {
      entries = input.map((raw) => [raw, undefined]);
    } else if (input && typeof input === 'object') {
      entries = Object.keys(input)
        .filter((k) => SLOT_IDS.has(k))
        .map((k) => [safeGet(input, k), k]);
      // 부위가 아닌 키(__proto__·constructor 등 오염 키 포함)는 조용히 무시한다.
    } else if (input !== null && input !== undefined) {
      rejected.push(Object.freeze({ reason: 'invalid_input' }));
    }
  } catch {
    return Object.freeze({
      items: Object.freeze([]),
      rejected: Object.freeze([Object.freeze({ reason: 'invalid_input' })]),
    });
  }
  for (const [raw, slotHint] of entries) {
    if (raw === null || raw === undefined) continue; // 빈 부위
    const r = resolveEntry(raw, slotHint);
    if (!r.ok) { rejected.push(Object.freeze({ reason: r.reason })); continue; }
    if (usedIds.has(r.item.id)) {
      rejected.push(Object.freeze({ reason: 'duplicate_id', id: r.item.id })); continue;
    }
    if (usedSlots.has(r.item.slot)) {
      rejected.push(Object.freeze({ reason: 'duplicate_slot', id: r.item.id, slot: r.item.slot }));
      continue;
    }
    usedIds.add(r.item.id);
    usedSlots.add(r.item.slot);
    items.push(r.item);
  }
  return Object.freeze({
    items: Object.freeze(items), rejected: Object.freeze(rejected),
  });
}

// ── 스탯 합산 + 캡 ──────────────────────────────────────────────────────
function sanitizeStats(stats) {
  const out = {};
  if (!stats || typeof stats !== 'object') return out;
  for (const k of SU_STAT_KEYS) {
    const v = safeGet(stats, k);
    if (isFiniteNum(v) && v > 0) out[k] = v;
  }
  return out;
}
function addInto(out, stats) {
  for (const [k, v] of Object.entries(sanitizeStats(stats))) {
    out[k] = (out[k] || 0) + v;
  }
  return out;
}
// 캡 적용: 쿨감/흡혈/치명타는 합산 후에도 상한을 넘지 않고, 음수/NaN은 제거.
export function applySuCaps(stats) {
  const out = {};
  for (const [k, v] of Object.entries(sanitizeStats(stats))) {
    const cap = SU_STAT_CAPS[k];
    out[k] = round4(cap !== undefined ? clamp(v, 0, cap) : v);
  }
  return Object.freeze(out);
}

const sourceKey = (kind, id, tier) =>
  `${SET_UNIQUES_SOURCE}:${kind}:${id}${tier ? `:tier${tier}` : ''}`;

// 출처 1개분의 보너스 항목. 묶음(computeSu* 결과)이 부분 중복돼도 이 항목
// 단위로 쪼개 적용할 수 있게 하는 최소 단위다.
const bonusEntry = (key, stats) => Object.freeze({
  source: SET_UNIQUES_SOURCE, sourceKey: key,
  stats: applySuCaps(stats), rawStats: Object.freeze({ ...sanitizeStats(stats) }),
});

// 세트별 장착 부위 수 (서로 다른 부위만, 중복 부위/중복 id 무증가).
export function countSuSetPieces(equipped) {
  const { items } = normalizeEquipped(equipped);
  const counts = Object.create(null);
  for (const it of items) {
    if (it.kind === 'set_piece') counts[it.setId] = (counts[it.setId] || 0) + 1;
  }
  return Object.freeze({ ...counts });
}

// 세트 보너스 산출 (순수 함수). 단계 보너스는 누적 적용(2+3+4), 오라는
// unlockTier 도달 시 1회만. 반환 stats는 캡 적용 후, rawStats는 캡 전.
export function computeSuSetBonuses(equipped) {
  const { items, rejected } = normalizeEquipped(equipped);
  const bySet = new Map();
  for (const it of items) {
    if (it.kind !== 'set_piece') continue;
    if (!bySet.has(it.setId)) bySet.set(it.setId, []);
    bySet.get(it.setId).push(it);
  }
  const sets = Object.create(null);
  const raw = {};
  const auras = [];
  const sources = [];
  const entries = [];
  for (const set of SU_SETS) {
    const worn = bySet.get(set.id) || [];
    if (!worn.length) continue;
    const count = worn.length;
    const activeTiers = [2, 3, 4].filter((t) => count >= t && set.tiers[t]);
    const setRaw = {};
    const setSources = [];
    const setEntries = [];
    for (const t of activeTiers) {
      addInto(setRaw, set.tiers[t]);
      const key = sourceKey('set', set.id, t);
      setSources.push(key);
      setEntries.push(bonusEntry(key, set.tiers[t]));
    }
    let aura = null;
    if (count >= set.aura.unlockTier) {
      aura = Object.freeze({
        ...set.aura, source: SET_UNIQUES_SOURCE,
        sourceKey: sourceKey('aura', set.aura.id),
        setId: set.id,
      });
      addInto(setRaw, set.aura.stats);
      setSources.push(aura.sourceKey);
      setEntries.push(bonusEntry(aura.sourceKey, set.aura.stats));
      auras.push(aura);
    }
    addInto(raw, setRaw);
    sources.push(...setSources);
    entries.push(...setEntries);
    sets[set.id] = Object.freeze({
      setId: set.id, name: set.name, count,
      totalPieces: set.pieces.length,
      wornPieceIds: Object.freeze(worn.map((w) => w.id)),
      activeTiers: Object.freeze(activeTiers),
      stats: applySuCaps(setRaw), rawStats: Object.freeze({ ...setRaw }),
      aura, source: SET_UNIQUES_SOURCE,
      sourceKeys: Object.freeze(setSources),
      entries: Object.freeze(setEntries),
    });
  }
  return Object.freeze({
    source: SET_UNIQUES_SOURCE,
    sets: Object.freeze({ ...sets }),
    stats: applySuCaps(raw), rawStats: Object.freeze({ ...raw }),
    auras: Object.freeze(auras),
    sourceKeys: Object.freeze(sources),
    entries: Object.freeze(entries),
    rejected,
  });
}

// 유니크 효과 산출 (순수 함수). 같은 유니크/같은 부위 중복은 1회만.
export function computeSuUniqueEffects(equipped) {
  const { items, rejected } = normalizeEquipped(equipped);
  const uniques = [];
  const raw = {};
  const auras = [];
  const sources = [];
  const entries = [];
  for (const it of items) {
    if (it.kind !== 'unique') continue;
    const def = UNIQUE_BY.get(it.id);
    const key = sourceKey('unique', def.id);
    addInto(raw, def.stats);
    sources.push(key);
    entries.push(bonusEntry(key, def.stats));
    let aura = null;
    if (def.aura) {
      aura = Object.freeze({
        ...def.aura, source: SET_UNIQUES_SOURCE,
        sourceKey: sourceKey('aura', def.aura.id), uniqueId: def.id,
      });
      addInto(raw, def.aura.stats);
      sources.push(aura.sourceKey);
      entries.push(bonusEntry(aura.sourceKey, def.aura.stats));
      auras.push(aura);
    }
    uniques.push(Object.freeze({
      id: def.id, name: def.name, slot: def.slot,
      stats: def.stats, effect: def.effect, aura,
      source: SET_UNIQUES_SOURCE, sourceKey: key,
    }));
  }
  return Object.freeze({
    source: SET_UNIQUES_SOURCE,
    uniques: Object.freeze(uniques),
    stats: applySuCaps(raw), rawStats: Object.freeze({ ...raw }),
    auras: Object.freeze(auras),
    sourceKeys: Object.freeze(sources),
    entries: Object.freeze(entries),
    rejected,
  });
}

// 세트+유니크 통합 보너스. 세트 단계/오라 보너스와 유니크 고정 스탯·오라를
// 출처 태그를 달고 반환한다(본체 장비 합산과 분리해 이중 가산을 막는다).
// 세트 부위 자체 스탯은 기본 미포함이며, includeItemStats=true면 착용 장비
// 고정 스탯까지 같은 출처로 합산한다(이때 유니크 고정 스탯은 1회만 센다).
export function computeSuBonuses(equipped, opts = {}) {
  const setResult = computeSuSetBonuses(equipped);
  const uniqueResult = computeSuUniqueEffects(equipped);
  const raw = {};
  addInto(raw, setResult.rawStats);
  addInto(raw, uniqueResult.rawStats);
  const sources = [...setResult.sourceKeys, ...uniqueResult.sourceKeys];
  const entries = [...setResult.entries, ...uniqueResult.entries];
  if (safeGet(opts, 'includeItemStats') === true) {
    const { items } = normalizeEquipped(equipped);
    for (const it of items) {
      // 유니크 고정 스탯은 uniqueResult에 이미 포함 — 여기서 또 더하지 않는다.
      // 유니크 item 항목은 빈 스탯 표식으로만 남겨 부분 적용 시에도
      // unique 항목과 이중 가산되지 않게 한다.
      const itemStats = it.kind === 'set_piece' ? PIECE_BY.get(it.id).stats : {};
      addInto(raw, itemStats);
      const key = sourceKey('item', it.id);
      sources.push(key);
      entries.push(bonusEntry(key, itemStats));
    }
  }
  return Object.freeze({
    source: SET_UNIQUES_SOURCE,
    sets: setResult.sets,
    uniques: uniqueResult.uniques,
    stats: applySuCaps(raw), rawStats: Object.freeze({ ...raw }),
    auras: Object.freeze([...setResult.auras, ...uniqueResult.auras]),
    sourceKeys: Object.freeze([...new Set(sources)]),
    entries: Object.freeze(entries),
    rejected: setResult.rejected,
  });
}

// 보너스 1묶음을 이미 적용된 출처(seen) 기준으로 쪼개는 계획 수립.
// entries가 있으면 출처별로 나눠 unseen 항목만 적용하고(부분 적용),
// entries 없이 부분 중복이면 쪼갤 수 없어 명시 오류로 돌려준다.
function planBonusApplication(bonus, seen) {
  const declared = Array.isArray(safeGet(bonus, 'sourceKeys'))
    ? safeGet(bonus, 'sourceKeys').filter((k) => typeof k === 'string')
    : typeof safeGet(bonus, 'sourceKey') === 'string'
      ? [safeGet(bonus, 'sourceKey')] : [];
  const keys = [...new Set(declared)];
  const rawEntries = safeGet(bonus, 'entries');
  const entries = (Array.isArray(rawEntries) ? rawEntries : [])
    .filter((e) => e && typeof e === 'object'
      && typeof safeGet(e, 'sourceKey') === 'string');
  const plan = { statsList: [], applied: [], skipped: [], errors: [] };
  if (!keys.length && !entries.length) return plan;
  if (entries.length) {
    const entryKeys = new Set(entries.map((e) => safeGet(e, 'sourceKey')));
    const allowed = keys.length ? new Set(keys) : entryKeys;
    const planned = new Set();
    for (const entry of entries) {
      const key = safeGet(entry, 'sourceKey');
      if (!allowed.has(key)) {
        plan.errors.push(`undeclared_entry_key:${key}`);
        continue;
      }
      if (seen.has(key) || planned.has(key)) { plan.skipped.push(key); continue; }
      planned.add(key);
      plan.applied.push(key);
      plan.statsList.push(safeGet(entry, 'rawStats') ?? safeGet(entry, 'stats'));
    }
    // entries로 덮이지 않은 선언 출처는 스탯 내역을 알 수 없다.
    const uncovered = keys.filter((k) => !entryKeys.has(k));
    if (uncovered.length) {
      if (uncovered.every((k) => seen.has(k))) plan.skipped.push(...uncovered);
      else {
        plan.errors.push(`partial_overlap_undecomposable:${uncovered.join(',')}`);
        plan.skipped.push(...uncovered);
      }
    }
    return plan;
  }
  const overlap = keys.filter((k) => seen.has(k));
  if (!overlap.length) {
    plan.applied.push(...keys);
    plan.statsList.push(safeGet(bonus, 'rawStats') ?? safeGet(bonus, 'stats'));
  } else if (overlap.length === keys.length) {
    plan.skipped.push(...keys);
  } else {
    // A(+5) 합산 후 entries 없는 [A,B](+12): B 몫을 알 수 없어 통째로
    // 버리는 대신 명시 오류로 알린다. 이 묶음에서는 아무것도 적용하지 않는다.
    plan.errors.push(`partial_overlap_undecomposable:${keys.join(',')}`);
    plan.skipped.push(...keys);
  }
  return plan;
}

// 출처 태그 보너스 병합: 같은 sourceKey를 가진 항목은 한 번만 더한다.
// entries: [{sourceKey, stats}] 또는 computeSu* 결과({sourceKeys, entries, ...}).
// 부분 중복 묶음은 entries 단위로 쪼개 unseen 출처만 적용한다.
// 쪼갤 수 없는 부분 중복은 errors + ok=false로 명시한다.
export function mergeSuTaggedBonuses(entries) {
  const raw = {};
  const applied = [];
  const skipped = [];
  const errors = [];
  const seen = new Set();
  const list = Array.isArray(entries) ? entries : [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const plan = planBonusApplication(entry, seen);
    if (!plan.applied.length && !plan.skipped.length && !plan.errors.length) {
      skipped.push(null); continue;
    }
    plan.statsList.forEach((stats) => addInto(raw, stats));
    plan.applied.forEach((k) => { seen.add(k); applied.push(k); });
    skipped.push(...plan.skipped);
    errors.push(...plan.errors);
  }
  return Object.freeze({
    source: SET_UNIQUES_SOURCE,
    stats: applySuCaps(raw), rawStats: Object.freeze({ ...raw }),
    appliedSourceKeys: Object.freeze(applied),
    skippedSourceKeys: Object.freeze(skipped),
    errors: Object.freeze(errors),
    ok: errors.length === 0,
  });
}

// 외부 스탯(본체 합산 결과 등)에 출처 태그 보너스를 적용한다.
// 계약: 반환 stats는 적용 대상 필드(SU_STAT_KEYS, targetStatKeys로 명시)만
// 담는다. maxHp/maxMp 같은 비대상 필드는 포함되지 않으므로 이 결과를
// 본체 스탯 전체로 치환하면 안 된다 — 전체 보존은 mergeSuBonusesIntoStats.
// appliedSourceKeys에 이미 있는 출처는 건너뛰고, 부분 중복 묶음은
// entries 단위로 쪼개 unseen 출처만 적용한다(이중 가산 방지).
// 쪼갤 수 없는 부분 중복은 errors + ok=false로 명시한다.
// 최종 합산에도 캡을 씌운다.
export function applySuBonuses(baseStats, bonus, appliedSourceKeys = []) {
  const already = new Set(
    (Array.isArray(appliedSourceKeys) ? appliedSourceKeys : [])
      .filter((k) => typeof k === 'string'));
  const plan = bonus && typeof bonus === 'object'
    ? planBonusApplication(bonus, already)
    : { statsList: [], applied: [], skipped: [], errors: [] };
  const raw = {};
  addInto(raw, baseStats);
  plan.statsList.forEach((stats) => addInto(raw, stats));
  plan.applied.forEach((k) => already.add(k));
  return Object.freeze({
    stats: applySuCaps(raw),
    targetStatKeys: SU_STAT_KEYS,
    appliedSourceKeys: Object.freeze([...already]),
    applied: plan.applied.length > 0,
    skippedSourceKeys: Object.freeze(plan.skipped),
    errors: Object.freeze(plan.errors),
    ok: plan.errors.length === 0,
  });
}

// 본체 스탯 전체에 보너스를 병합하는 헬퍼: 비대상 필드(maxHp/maxMp/level 등)는
// 그대로 보존하고, 적용 대상 필드(SU_STAT_KEYS)만 캡 적용 값으로 교체한다.
// 입력 무변경, 오염 키(__proto__ 등)는 복사하지 않는다.
export function mergeSuBonusesIntoStats(baseStats, bonus, appliedSourceKeys = []) {
  const preserved = {};
  if (baseStats && typeof baseStats === 'object') {
    let baseKeys = [];
    try { baseKeys = Object.keys(baseStats); } catch { baseKeys = []; }
    for (const k of baseKeys) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (STAT_KEY_SET.has(k)) continue; // 대상 필드는 apply 결과로 교체
      preserved[k] = safeGet(baseStats, k);
    }
  }
  const result = applySuBonuses(baseStats, bonus, appliedSourceKeys);
  return Object.freeze({
    stats: Object.freeze({ ...preserved, ...result.stats }),
    targetStatKeys: SU_STAT_KEYS,
    appliedSourceKeys: result.appliedSourceKeys,
    applied: result.applied,
    skippedSourceKeys: result.skippedSourceKeys,
    errors: result.errors,
    ok: result.ok,
  });
}

// 착용 장비 가치 합계 (소수 은화 보존: 0.5 단위 등 그대로 합산, 중복 부위 제외).
export function totalSuValueSilver(equipped) {
  const { items } = normalizeEquipped(equipped);
  let total = 0;
  for (const it of items) {
    const def = it.kind === 'set_piece' ? PIECE_BY.get(it.id) : UNIQUE_BY.get(it.id);
    if (isFiniteNum(def.valueSilver) && def.valueSilver > 0) total += def.valueSilver;
  }
  return round2(total);
}

// 카탈로그 무결성 자체 점검 (닷 검수용): 세트 6+·각 2~4부위·부위 중복 없음·
// 유니크 15+·id 전역 유일·스탯 키/값 정상·단계 정의가 부위 수와 일치.
export function validateSuCatalog() {
  const errors = [];
  if (SU_SETS.length < 6) errors.push(`sets<6:${SU_SETS.length}`);
  if (SU_UNIQUES.length < 15) errors.push(`uniques<15:${SU_UNIQUES.length}`);
  const ids = new Set();
  const checkStats = (owner, stats) => {
    for (const [k, v] of Object.entries(stats || {})) {
      if (!STAT_KEY_SET.has(k)) errors.push(`${owner}:unknown_stat:${k}`);
      if (!isFiniteNum(v) || v <= 0) errors.push(`${owner}:bad_value:${k}`);
    }
  };
  for (const set of SU_SETS) {
    if (ids.has(set.id)) errors.push(`dup_id:${set.id}`);
    ids.add(set.id);
    if (set.pieces.length < 2 || set.pieces.length > 4) {
      errors.push(`${set.id}:pieces:${set.pieces.length}`);
    }
    const slots = new Set(set.pieces.map((p) => p.slot));
    if (slots.size !== set.pieces.length) errors.push(`${set.id}:dup_slot`);
    for (const p of set.pieces) {
      if (ids.has(p.id)) errors.push(`dup_id:${p.id}`);
      ids.add(p.id);
      if (!isSuSlot(p.slot)) errors.push(`${p.id}:bad_slot`);
      checkStats(p.id, p.stats);
      if (!isFiniteNum(p.valueSilver) || p.valueSilver <= 0) {
        errors.push(`${p.id}:bad_value_silver`);
      }
    }
    for (let t = 2; t <= set.pieces.length; t++) {
      if (!set.tiers[t]) errors.push(`${set.id}:missing_tier:${t}`);
      else checkStats(`${set.id}:tier${t}`, set.tiers[t]);
    }
    for (const t of Object.keys(set.tiers)) {
      if (Number(t) > set.pieces.length || Number(t) < 2) {
        errors.push(`${set.id}:tier_out_of_range:${t}`);
      }
    }
    if (!set.aura || set.aura.unlockTier < 2
      || set.aura.unlockTier > set.pieces.length) {
      errors.push(`${set.id}:bad_aura_unlock`);
    } else checkStats(`${set.id}:aura`, set.aura.stats);
  }
  for (const u of SU_UNIQUES) {
    if (ids.has(u.id)) errors.push(`dup_id:${u.id}`);
    ids.add(u.id);
    if (!isSuSlot(u.slot)) errors.push(`${u.id}:bad_slot`);
    checkStats(u.id, u.stats);
    if (!u.effect || typeof u.effect.kind !== 'string' || !u.effect.kind) {
      errors.push(`${u.id}:bad_effect`);
    }
    if (!isFiniteNum(u.valueSilver) || u.valueSilver <= 0) {
      errors.push(`${u.id}:bad_value_silver`);
    }
    if (u.aura) checkStats(`${u.id}:aura`, u.aura.stats);
  }
  return Object.freeze({
    ok: errors.length === 0,
    errors: Object.freeze(errors),
    setCount: SU_SETS.length,
    pieceCount: SU_SET_PIECES.length,
    uniqueCount: SU_UNIQUES.length,
  });
}
