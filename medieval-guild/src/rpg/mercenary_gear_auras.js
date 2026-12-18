// 용병 장비/오라 모듈 (뮤즈) — 《디아블로 2》 Act II 스타일 용병 시스템. 순수 함수만.
// DOM·Math.random 금지. 난수는 인자 RNG(함수형 () => [0,1) 또는 { next() }) 양쪽 호환.
//
// 독립 스키마/이중 가산 방지:
// - 이 모듈의 장비는 전용 카탈로그(MERCENARY_GEAR, id 접두사 'mg_')만 인정한다.
//   기존 gear.js('w_'/'a_' 등)·items_legendary.js 장비 id는 장착·합산 모두 거부/무시되므로
//   같은 장비가 두 모듈에서 이중 가산될 수 없다.
// - 모든 합산 결과에는 출처 태그(source)가 붙는다. 통합 측은 버킷별로 한 번씩만 더한다:
//   base='mercenary_base', gear='mercenary_gear', aura='mercenary_aura'.
//
// 공통 규칙:
// - 모든 상태 전이는 입력 state를 변경하지 않는다(원자성). 성공 시 새 state,
//   거부 시 { ok:false, reason, state: 입력 그대로 }를 반환한다.
// - NaN/음수/중복/오염 입력은 예외 없이 거부한다. 은화 잔액은 센트로 반올림하지 않고
//   소수를 완전히 보존한다(반올림은 표시 전용 formatSilverDisplay에서만 한다).

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// 스탯 합산 전용 반올림 (은화 잔액에는 절대 쓰지 않는다).
const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;

// 은화 표시 전용 헬퍼. 실제 잔액(state.silver)은 이 값으로 대체하지 않는다.
export function formatSilverDisplay(silver) {
  return isNum(silver) ? silver.toFixed(2) : null;
}
// 소수 정확 차감: 287.20896 - 180 = 107.20896 (부동소수 잡음·센트 반올림 없음).
// 두 수의 십진 표기를 BigInt로 맞춰 빼므로 잔액의 소수 자릿수가 그대로 남는다.
function parseDecimal(v) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(v));
  if (!m) return null;
  let digits = (m[2] + (m[3] || '')).replace(/^0+(?=\d)/, '');
  let scale = (m[3] || '').length - (m[4] ? Number(m[4]) : 0);
  if (scale < 0) { digits += '0'.repeat(-scale); scale = 0; }
  const n = BigInt(digits);
  return { value: m[1] === '-' ? -n : n, scale };
}
function subtractSilver(balance, cost) {
  const a = parseDecimal(balance); const b = parseDecimal(cost);
  if (!a || !b) return balance - cost;
  const scale = Math.max(a.scale, b.scale);
  const diff = a.value * 10n ** BigInt(scale - a.scale)
    - b.value * 10n ** BigInt(scale - b.scale);
  const neg = diff < 0n;
  let digits = (neg ? -diff : diff).toString().padStart(scale + 1, '0');
  if (scale > 0) digits = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  return Number(`${neg ? '-' : ''}${digits}`);
}

// RNG 한 번 뽑기. 함수형/엔진형({next()}) 양쪽 호환.
// 누락·예외·비숫자·NaN·Infinity·범위 [0,1) 밖 값은 null로 거부한다(0 등 대체값 없음).
export function drawRng(rng) {
  let v;
  try {
    v = typeof rng === 'function' ? rng()
      : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  } catch { return null; }
  return isNum(v) && v >= 0 && v < 1 ? v : null;
}
// 시드 RNG (mulberry32 계열). 같은 시드 → 같은 수열.
export function createRng(seed) {
  let s = (isNum(seed) ? seed >>> 0 : 0) || 0x9e3779b9;
  return {
    state() { return s >>> 0; },
    restore(v) { s = (isNum(v) ? v >>> 0 : 0) || 0x9e3779b9; },
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export const MERCENARY_SCHEMA = 'mercenary-gear-v1';
export const MERCENARY_SOURCE = 'mercenary_gear';
export const MAX_MERCENARY_LEVEL = 50;
export const MAX_AURA_LEVEL = 20;

// 용병 전용 3슬롯: 투구 · 갑옷 · 무기 (그 외 부위는 이 모듈에서 인정하지 않는다).
export const MERCENARY_SLOTS = Object.freeze([
  { id: 'helm', name: '투구' },
  { id: 'armor', name: '갑옷' },
  { id: 'weapon', name: '무기' },
].map(Object.freeze));
const SLOT_IDS = new Set(MERCENARY_SLOTS.map((s) => s.id));

// 오라 4종. perLevel은 오라 레벨 1당 파티 버프 증가량.
// 중복 규칙: 같은 오라는 가장 높은 레벨 하나만 적용(중첩 없음), 서로 다른 오라는 합산.
// 비활성 규칙: 사망·해고(없음)·auraActive=false 인 용병의 오라는 적용되지 않는다.
export const AURAS = Object.freeze([
  { id: 'guardian', name: '수호', perLevel: { def: 1, defPct: 0.015 } },
  { id: 'valor', name: '용맹', perLevel: { atkPct: 0.02 } },
  { id: 'meditation', name: '명상', perLevel: { mpRegen: 0.5, mpPct: 0.01 } },
  { id: 'flame', name: '화염', perLevel: { fireDmg: 2, fireResist: 0.01 } },
].map((a) => Object.freeze({ ...a, perLevel: Object.freeze({ ...a.perLevel }) })));
const AURA_BY = new Map(AURAS.map((a) => [a.id, a]));
export const getAura = (id) => AURA_BY.get(id) || null;

// 오라 레벨: 용병 레벨에서 파생. 레벨 1~2 → 1, 이후 2레벨마다 +1, 상한 20.
export function auraLevelFor(mercenaryLevel) {
  if (!isNum(mercenaryLevel) || mercenaryLevel < 1) return 0;
  const lv = Math.min(MAX_MERCENARY_LEVEL, Math.floor(mercenaryLevel));
  return clamp(1 + Math.floor((lv - 1) / 2), 1, MAX_AURA_LEVEL);
}

// 오라 단독 버프. 알 수 없는 오라/잘못된 레벨은 빈 버프(무증가).
export function auraBuffAt(auraId, auraLevel) {
  const aura = getAura(auraId);
  if (!aura || !isNum(auraLevel) || auraLevel < 1) return {};
  const lv = clamp(Math.floor(auraLevel), 1, MAX_AURA_LEVEL);
  const out = {};
  for (const [k, v] of Object.entries(aura.perLevel)) out[k] = round4(v * lv);
  return out;
}

// 용병 템플릿 4종 (오라 1종씩). base는 레벨 1 기준 스탯, growth는 레벨당 증가.
export const MERCENARY_TEMPLATES = Object.freeze([
  { id: 'merc_guardian', name: '사막 수호병', auraId: 'guardian', hireBase: 180, base: { hp: 140, atk: 12, def: 8, mp: 20, speed: 5 }, growth: { hp: 14, atk: 1.6, def: 0.9, mp: 1, speed: 0 } },
  { id: 'merc_valor', name: '용맹한 창병', auraId: 'valor', hireBase: 200, base: { hp: 120, atk: 16, def: 6, mp: 20, speed: 6 }, growth: { hp: 12, atk: 2.1, def: 0.7, mp: 1, speed: 0 } },
  { id: 'merc_meditation', name: '명상 수도승', auraId: 'meditation', hireBase: 220, base: { hp: 100, atk: 10, def: 5, mp: 60, speed: 5 }, growth: { hp: 10, atk: 1.3, def: 0.6, mp: 5, speed: 0 } },
  { id: 'merc_flame', name: '화염 술사', auraId: 'flame', hireBase: 240, base: { hp: 95, atk: 18, def: 4, mp: 50, speed: 6 }, growth: { hp: 9, atk: 2.4, def: 0.5, mp: 4, speed: 0 } },
].map((t) => Object.freeze({ ...t, base: Object.freeze({ ...t.base }), growth: Object.freeze({ ...t.growth }) })));
const TEMPLATE_BY = new Map(MERCENARY_TEMPLATES.map((t) => [t.id, t]));
export const getMercenaryTemplate = (id) => TEMPLATE_BY.get(id) || null;

// 용병 전용 장비 카탈로그 (3슬롯 × 3단계). source 태그로 출처를 고정한다.
export const MERCENARY_GEAR = Object.freeze([
  { id: 'mg_helm_leather', slot: 'helm', name: '가죽 투구', stats: { def: 2, hp: 10 } },
  { id: 'mg_helm_iron', slot: 'helm', name: '철 투구', stats: { def: 4, hp: 25 } },
  { id: 'mg_helm_salt', slot: 'helm', name: '소금결정 투구', stats: { def: 7, hp: 45, mp: 10 } },
  { id: 'mg_armor_padded', slot: 'armor', name: '누비 갑옷', stats: { def: 3, hp: 15 } },
  { id: 'mg_armor_chain', slot: 'armor', name: '사슬 갑옷', stats: { def: 6, hp: 35, speed: -1 } },
  { id: 'mg_armor_plate', slot: 'armor', name: '판금 갑옷', stats: { def: 10, hp: 60, speed: -1 } },
  { id: 'mg_weapon_spear', slot: 'weapon', name: '용병 창', stats: { atk: 4 } },
  { id: 'mg_weapon_halberd', slot: 'weapon', name: '미늘창', stats: { atk: 8, speed: -1 } },
  { id: 'mg_weapon_saltbrand', slot: 'weapon', name: '소금불꽃 미늘창', stats: { atk: 13, mp: 10 } },
].map((it) => Object.freeze({
  ...it, schema: MERCENARY_SCHEMA, source: MERCENARY_SOURCE,
  stats: Object.freeze({ ...it.stats }),
})));
const GEAR_BY = new Map(MERCENARY_GEAR.map((it) => [it.id, it]));
// 전용 카탈로그에 없는 id(gear.js·items_legendary.js 등 외부 장비 포함)는 null.
export const getMercenaryGear = (id) => GEAR_BY.get(id) || null;
export const mercenaryGearBySlot = (slot) => MERCENARY_GEAR.filter((it) => it.slot === slot);

export const STAT_KEYS = Object.freeze(['hp', 'atk', 'def', 'mp', 'speed']);
const zeroStats = () => ({ hp: 0, atk: 0, def: 0, mp: 0, speed: 0 });

// 고용 비용: 템플릿 기본가 + 레벨 비례. 잘못된 입력은 null.
export function hireCost(templateId, level = 1) {
  const t = getMercenaryTemplate(templateId);
  if (!t || !isNum(level) || level < 1 || level > MAX_MERCENARY_LEVEL
    || Math.floor(level) !== level) return null;
  return t.hireBase + (level - 1) * 12.5;
}

// 부활 비용: 레벨 비례(선형+제곱). 잔액 차감 시 소수를 완전히 보존한다.
export function reviveCost(level) {
  if (!isNum(level) || level < 1 || level > MAX_MERCENARY_LEVEL
    || Math.floor(level) !== level) return null;
  return 25 + 12.5 * level + 1.5 * level * level;
}

// 레벨 기준 기본 스탯. 알 수 없는 템플릿/잘못된 레벨은 null.
export function mercenaryBaseStats(templateId, level) {
  const t = getMercenaryTemplate(templateId);
  if (!t || !isNum(level) || level < 1) return null;
  const lv = clamp(Math.floor(level), 1, MAX_MERCENARY_LEVEL);
  const out = zeroStats();
  for (const k of STAT_KEYS) out[k] = round2(t.base[k] + t.growth[k] * (lv - 1));
  return out;
}

// --- 상태 ---------------------------------------------------------------
// state = {
//   schema, silver,
//   mercenary: null | { templateId, name, level, auraId, auraActive, alive, deathId },
//   gear: { helm: itemId|null, armor: itemId|null, weapon: itemId|null },
//   ownedGear: [itemId...] (중복 없음),
//   reviveLedger: [deathId...] (이미 부활한 사망 기록, 중복 없음),
//   deathSeq: number (사망 id 발급 카운터),
// }
export function createMercenaryState(opts = {}) {
  const o = isPlainObject(opts) ? opts : {};
  const silver = isNum(o.silver) && o.silver >= 0 ? o.silver : 0; // 반올림 없이 그대로 보존
  const owned = [];
  if (Array.isArray(o.ownedGear)) {
    for (const id of o.ownedGear) {
      if (getMercenaryGear(id) && !owned.includes(id)) owned.push(id);
    }
  }
  return {
    schema: MERCENARY_SCHEMA, silver, mercenary: null,
    gear: { helm: null, armor: null, weapon: null },
    ownedGear: owned, reviveLedger: [], deathSeq: 0,
  };
}

// 상태 무결성 검사. 오염 입력은 오류 목록으로 돌려주고 예외를 던지지 않는다.
export function validateMercenaryState(state) {
  const errors = [];
  try {
    if (!isPlainObject(state)) return ['state_not_object'];
    if (!isNum(state.silver) || state.silver < 0) errors.push('silver_invalid');
    if (!isPlainObject(state.gear)) errors.push('gear_not_object');
    else {
      const seen = new Set();
      for (const slot of SLOT_IDS) {
        const id = state.gear[slot];
        if (id === null || id === undefined) continue;
        const item = getMercenaryGear(id);
        if (!item) errors.push(`gear_foreign:${slot}`);
        else if (item.slot !== slot) errors.push(`gear_slot_mismatch:${slot}`);
        else if (seen.has(id)) errors.push(`gear_duplicate:${id}`);
        seen.add(id);
      }
      for (const k of Object.keys(state.gear)) {
        if (!SLOT_IDS.has(k)) errors.push(`gear_unknown_slot:${k}`);
      }
    }
    if (!Array.isArray(state.ownedGear)) errors.push('owned_not_array');
    else {
      const seen = new Set();
      for (const id of state.ownedGear) {
        if (!getMercenaryGear(id)) errors.push(`owned_foreign:${String(id)}`);
        else if (seen.has(id)) errors.push(`owned_duplicate:${id}`);
        seen.add(id);
      }
      // 장착 중인 장비는 반드시 보유 목록에 있어야 한다.
      if (isPlainObject(state.gear)) {
        for (const slot of SLOT_IDS) {
          const id = state.gear[slot];
          if (id && getMercenaryGear(id) && !seen.has(id)) {
            errors.push(`equipped_not_owned:${id}`);
          }
        }
      }
    }
    if (!Array.isArray(state.reviveLedger)) errors.push('ledger_not_array');
    else {
      const seen = new Set();
      for (const d of state.reviveLedger) {
        if (!isId(d)) errors.push('ledger_entry_invalid');
        else if (seen.has(d)) errors.push(`ledger_duplicate:${d}`);
        seen.add(d);
      }
    }
    if (!isNum(state.deathSeq) || state.deathSeq < 0
      || Math.floor(state.deathSeq) !== state.deathSeq) errors.push('death_seq_invalid');
    const m = state.mercenary;
    if (m !== null && m !== undefined) {
      if (!isPlainObject(m)) errors.push('mercenary_not_object');
      else {
        const t = getMercenaryTemplate(m.templateId);
        if (!t) errors.push('mercenary_template_unknown');
        else if (m.auraId !== t.auraId) errors.push('mercenary_aura_mismatch');
        if (!isNum(m.level) || m.level < 1 || m.level > MAX_MERCENARY_LEVEL
          || Math.floor(m.level) !== m.level) errors.push('mercenary_level_invalid');
        if (typeof m.alive !== 'boolean') errors.push('mercenary_alive_invalid');
        if (typeof m.auraActive !== 'boolean') errors.push('mercenary_aura_active_invalid');
        if (m.alive === true && m.deathId !== null && m.deathId !== undefined) {
          errors.push('alive_with_death_id');
        }
        if (m.alive === false && !isId(m.deathId)) errors.push('dead_without_death_id');
      }
    } else if (isPlainObject(state.gear)
      && [...SLOT_IDS].some((s) => state.gear[s])) {
      errors.push('gear_without_mercenary');
    }
  } catch { return ['state_unreadable']; }
  return errors;
}

const reject = (state, reason) => ({ ok: false, reason, state });
// 성공 전이용 깊은 복사 (알려진 필드만 복사해 오염 키를 들이지 않는다).
function cloneState(state) {
  return {
    schema: MERCENARY_SCHEMA,
    silver: state.silver, // 반올림 없이 그대로 보존
    mercenary: state.mercenary ? { ...state.mercenary } : null,
    gear: { helm: state.gear.helm ?? null, armor: state.gear.armor ?? null, weapon: state.gear.weapon ?? null },
    ownedGear: [...state.ownedGear],
    reviveLedger: [...state.reviveLedger],
    deathSeq: state.deathSeq,
  };
}
const validOrReject = (state) => (validateMercenaryState(state).length === 0
  ? null : reject(state, 'invalid_state'));

// --- 고용 / 해고 ---------------------------------------------------------
export function hireMercenary(state, templateId, opts = {}) {
  const bad = validOrReject(state); if (bad) return bad;
  const o = isPlainObject(opts) ? opts : {};
  const level = o.level === undefined ? 1 : o.level;
  const t = getMercenaryTemplate(templateId);
  if (!t) return reject(state, 'unknown_template');
  if (state.mercenary) return reject(state, 'already_hired');
  const cost = hireCost(templateId, level);
  if (cost === null) return reject(state, 'invalid_level');
  if (state.silver < cost) return reject(state, 'insufficient_silver');
  const next = cloneState(state);
  next.silver = subtractSilver(state.silver, cost); // 소수 완전 보존, 센트 반올림 없음
  next.mercenary = {
    templateId: t.id, name: t.name, level, auraId: t.auraId,
    auraActive: true, alive: true, deathId: null,
  };
  return { ok: true, cost, state: next };
}

// 해고: 용병·장착·오라 상태를 정리한다. 장착 장비는 보유 목록으로 돌아가고(소실 없음),
// 부활 원장과 은화는 그대로 유지된다. 사망 상태에서도 해고할 수 있다.
export function fireMercenary(state) {
  const bad = validOrReject(state); if (bad) return bad;
  if (!state.mercenary) return reject(state, 'no_mercenary');
  const returned = [...SLOT_IDS].map((s) => state.gear[s]).filter(Boolean);
  const next = cloneState(state);
  next.mercenary = null;
  next.gear = { helm: null, armor: null, weapon: null };
  return { ok: true, returnedGear: returned, state: next };
}

export function levelUpMercenary(state, levels = 1) {
  const bad = validOrReject(state); if (bad) return bad;
  if (!state.mercenary) return reject(state, 'no_mercenary');
  if (!state.mercenary.alive) return reject(state, 'mercenary_dead');
  if (!isNum(levels) || levels < 1 || Math.floor(levels) !== levels) {
    return reject(state, 'invalid_levels');
  }
  if (state.mercenary.level + levels > MAX_MERCENARY_LEVEL) {
    return reject(state, 'level_cap');
  }
  const next = cloneState(state);
  next.mercenary.level += levels;
  return { ok: true, level: next.mercenary.level, auraLevel: auraLevelFor(next.mercenary.level), state: next };
}

export function setAuraActive(state, active) {
  const bad = validOrReject(state); if (bad) return bad;
  if (!state.mercenary) return reject(state, 'no_mercenary');
  if (typeof active !== 'boolean') return reject(state, 'invalid_active');
  if (state.mercenary.auraActive === active) return reject(state, 'already_in_state');
  const next = cloneState(state);
  next.mercenary.auraActive = active;
  return { ok: true, state: next };
}

// --- 전용 장비 -----------------------------------------------------------
// 보유 등록 (전리품/구매 반영은 통합 측 몫). 외부 장비·이미 보유한 장비는 거부.
export function addOwnedGear(state, itemId) {
  const bad = validOrReject(state); if (bad) return bad;
  if (!getMercenaryGear(itemId)) return reject(state, 'foreign_or_unknown_gear');
  if (state.ownedGear.includes(itemId)) return reject(state, 'already_owned');
  const next = cloneState(state);
  next.ownedGear.push(itemId);
  return { ok: true, state: next };
}

// 장착: 보유한 전용 장비만, 자기 부위에만. 같은 부위에 다른 장비가 있으면 교체되며
// 기존 장비는 보유 목록에 남는다(합산은 현재 3슬롯만 세므로 중복 부위 이중 가산 없음).
export function equipMercenaryGear(state, itemId) {
  const bad = validOrReject(state); if (bad) return bad;
  const item = getMercenaryGear(itemId);
  if (!item) return reject(state, 'foreign_or_unknown_gear');
  if (!state.mercenary) return reject(state, 'no_mercenary');
  if (!state.mercenary.alive) return reject(state, 'mercenary_dead');
  if (!state.ownedGear.includes(itemId)) return reject(state, 'not_owned');
  if (state.gear[item.slot] === itemId) return reject(state, 'already_equipped');
  const replaced = state.gear[item.slot];
  const next = cloneState(state);
  next.gear[item.slot] = itemId;
  return { ok: true, slot: item.slot, replaced, state: next };
}

export function unequipMercenaryGear(state, slot) {
  const bad = validOrReject(state); if (bad) return bad;
  if (!SLOT_IDS.has(slot)) return reject(state, 'unknown_slot');
  if (!state.gear[slot]) return reject(state, 'slot_empty');
  const removed = state.gear[slot];
  const next = cloneState(state);
  next.gear[slot] = null; // 보유 목록에는 그대로 남는다
  return { ok: true, slot, removed, state: next };
}

// 장착 장비 스탯 합산. 현재 3슬롯의 전용 장비만, 같은 id가 오염으로 중복돼도 한 번만 센다.
// 미보유·외부 장비는 합산에 들어가지 않는다(무증가).
export function mercenaryGearStats(state) {
  const stats = zeroStats();
  const bySlot = { helm: null, armor: null, weapon: null };
  try {
    if (isPlainObject(state) && isPlainObject(state.gear) && Array.isArray(state.ownedGear)) {
      const counted = new Set();
      for (const slot of SLOT_IDS) {
        const item = getMercenaryGear(state.gear[slot]);
        if (!item || item.slot !== slot || counted.has(item.id)) continue;
        if (!state.ownedGear.includes(item.id)) continue;
        counted.add(item.id);
        bySlot[slot] = item.id;
        for (const k of STAT_KEYS) stats[k] = round2(stats[k] + (item.stats[k] || 0));
      }
    }
  } catch { /* 오염 입력은 빈 합산 */ }
  return { source: MERCENARY_SOURCE, schema: MERCENARY_SCHEMA, stats, bySlot };
}

// 출처별 스탯 분해. 오라 파티 버프는 여기 넣지 않는다(파티 버킷에서 한 번만 적용).
export function mercenaryStatBreakdown(state) {
  const gear = mercenaryGearStats(state);
  let base = zeroStats();
  try {
    if (isPlainObject(state) && isPlainObject(state.mercenary)) {
      base = mercenaryBaseStats(state.mercenary.templateId, state.mercenary.level) || zeroStats();
    }
  } catch { base = zeroStats(); }
  const total = zeroStats();
  for (const k of STAT_KEYS) total[k] = round2(base[k] + gear.stats[k]);
  return {
    base: { source: 'mercenary_base', stats: base },
    gear: { source: MERCENARY_SOURCE, stats: gear.stats, bySlot: gear.bySlot },
    total,
  };
}

// --- 오라 파티 버프 -------------------------------------------------------
// 입력: 단일 state, 용병 객체, 또는 그 배열(파티). 같은 오라는 최고 레벨만,
// 다른 오라는 합산. 사망·비활성·오염 항목은 제외한다(예외 없음).
function auraEntryOf(member) {
  try {
    const m = isPlainObject(member) && isPlainObject(member.mercenary)
      ? member.mercenary : member;
    if (!isPlainObject(m) || m.alive !== true || m.auraActive !== true) return null;
    if (!getAura(m.auraId)) return null;
    const lv = auraLevelFor(m.level);
    if (lv < 1) return null;
    // 템플릿과 오라가 어긋난 오염 항목은 제외
    const t = getMercenaryTemplate(m.templateId);
    if (t && t.auraId !== m.auraId) return null;
    return { auraId: m.auraId, level: lv };
  } catch { return null; }
}
export function partyAuraBuff(members) {
  const list = Array.isArray(members) ? members : [members];
  const best = new Map(); // auraId -> 최고 레벨
  for (const member of list) {
    const e = auraEntryOf(member);
    if (!e) continue;
    if (!best.has(e.auraId) || best.get(e.auraId) < e.level) best.set(e.auraId, e.level);
  }
  const buffs = {};
  const activeAuras = [];
  for (const aura of AURAS) {
    if (!best.has(aura.id)) continue;
    const level = best.get(aura.id);
    activeAuras.push({ auraId: aura.id, name: aura.name, level, source: 'mercenary_aura' });
    for (const [k, v] of Object.entries(auraBuffAt(aura.id, level))) {
      buffs[k] = round4((buffs[k] || 0) + v);
    }
  }
  return { source: 'mercenary_aura', buffs, activeAuras };
}

// --- 사망 / 부활 ----------------------------------------------------------
// 사망 처리. deathId를 지정하지 않으면 deathSeq로 발급한다. 이미 원장에 있는
// deathId(과거 사망 재사용)는 거부한다.
export function killMercenary(state, deathId) {
  const bad = validOrReject(state); if (bad) return bad;
  if (!state.mercenary) return reject(state, 'no_mercenary');
  if (!state.mercenary.alive) return reject(state, 'already_dead');
  let id = deathId;
  if (id === undefined || id === null) id = `death-${state.deathSeq + 1}`;
  if (!isId(id)) return reject(state, 'invalid_death_id');
  if (state.reviveLedger.includes(id)) return reject(state, 'death_id_reused');
  const next = cloneState(state);
  next.mercenary.alive = false;
  next.mercenary.deathId = id;
  next.deathSeq = state.deathSeq + 1;
  return { ok: true, deathId: id, state: next };
}

// 부활: 레벨 비례 은화 차감(소수 완전 보존). 같은 사망(deathId)은 원장에 기록되어
// 재부활이 차단된다. 은화 부족·이미 생존·원장 중복은 상태 무변경 거부.
export function reviveMercenary(state) {
  const bad = validOrReject(state); if (bad) return bad;
  if (!state.mercenary) return reject(state, 'no_mercenary');
  if (state.mercenary.alive) return reject(state, 'already_alive');
  const deathId = state.mercenary.deathId;
  if (state.reviveLedger.includes(deathId)) return reject(state, 'already_revived');
  const cost = reviveCost(state.mercenary.level);
  if (cost === null) return reject(state, 'invalid_level');
  if (state.silver < cost) return reject(state, 'insufficient_silver');
  const next = cloneState(state);
  next.silver = subtractSilver(state.silver, cost); // 소수 완전 보존, 센트 반올림 없음
  next.mercenary.alive = true;
  next.mercenary.deathId = null;
  next.reviveLedger.push(deathId);
  return { ok: true, cost, deathId, state: next };
}

// --- 주점 고용 제안 (RNG) --------------------------------------------------
// RNG로 제안 용병 1명을 뽑는다. 함수형/{next()} 어느 쪽이든 같은 수열이면 같은 결과.
export function rollHireOffer(rng, opts = {}) {
  let level;
  try {
    const o = isPlainObject(opts) ? opts : {};
    level = o.level === undefined ? 1 : o.level;
  } catch { return { ok: false, reason: 'invalid_opts' }; }
  const v = drawRng(rng);
  // 잘못된 RNG는 오류로 거부한다. 첫 용병 등 대체 제안·대체 지급을 만들지 않는다.
  if (v === null) return { ok: false, reason: 'invalid_rng' };
  const idx = Math.min(MERCENARY_TEMPLATES.length - 1,
    Math.floor(v * MERCENARY_TEMPLATES.length));
  const t = MERCENARY_TEMPLATES[idx];
  return {
    ok: true,
    templateId: t.id, name: t.name, auraId: t.auraId,
    level: isNum(level) ? clamp(Math.floor(level), 1, MAX_MERCENARY_LEVEL) : 1,
    cost: hireCost(t.id, isNum(level) ? clamp(Math.floor(level), 1, MAX_MERCENARY_LEVEL) : 1),
  };
}

// 카탈로그 데이터 무결성 (테스트/통합 점검용).
export function validateMercenaryData() {
  const errors = [];
  if (AURAS.length !== 4) errors.push('aura_count');
  if (MERCENARY_SLOTS.length !== 3) errors.push('slot_count');
  const gearIds = new Set();
  for (const it of MERCENARY_GEAR) {
    if (gearIds.has(it.id)) errors.push(`gear_dup:${it.id}`);
    gearIds.add(it.id);
    if (!SLOT_IDS.has(it.slot)) errors.push(`gear_slot:${it.id}`);
    if (it.source !== MERCENARY_SOURCE || it.schema !== MERCENARY_SCHEMA) {
      errors.push(`gear_source:${it.id}`);
    }
    for (const v of Object.values(it.stats)) {
      if (!isNum(v)) errors.push(`gear_stat:${it.id}`);
    }
  }
  for (const slot of SLOT_IDS) {
    if (mercenaryGearBySlot(slot).length === 0) errors.push(`slot_empty:${slot}`);
  }
  const auraIds = new Set(AURAS.map((a) => a.id));
  for (const t of MERCENARY_TEMPLATES) {
    if (!auraIds.has(t.auraId)) errors.push(`template_aura:${t.id}`);
    if (!(t.hireBase > 0)) errors.push(`template_cost:${t.id}`);
  }
  // 오라 4종이 템플릿에 모두 등장해야 한다
  for (const id of auraIds) {
    if (!MERCENARY_TEMPLATES.some((t) => t.auraId === id)) errors.push(`aura_unused:${id}`);
  }
  return errors;
}
