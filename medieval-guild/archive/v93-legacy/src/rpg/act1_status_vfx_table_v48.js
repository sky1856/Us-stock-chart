// FFF4 — 1막 상태이상 틱/해제/표기 테이블 (순수 로직, DOM/Math.random 없음)
// 출혈·화상·빙결·기절·여신 축복. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE: 'module-qa',
  INTEGRATION: 'main-integration-unverified',
  DEVICE: 'real-device-unverified',
});

const freezeDeep = (v) => {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) freezeDeep(v[k]);
    Object.freeze(v);
  }
  return v;
};

// tickPctOfMaxHp: 틱 1회당 최대 체력 대비 피해%(음수=회복). 스택당 값이며 총합 상한 적용.
export const STATUS_EFFECTS = freezeDeep([
  { id: 'bleed', nameKo: '출혈', kind: 'debuff', icon: '🩸', color: '#c0392b',
    defaultDurationSec: 6, maxDurationSec: 12, tickIntervalSec: 1, maxStacks: 5,
    tickPctOfMaxHpPerStack: 0.8, tickPctCap: 4, moveSpeedPct: 0, attackSpeedPct: 0,
    damageDealtPct: 0, damageTakenPct: 0, incapacitated: false, cleansePriority: 1,
    bossDurationScale: 1, descriptionKo: '상처에서 피가 흘러 초마다 피해를 입는다.' },
  { id: 'burn', nameKo: '화상', kind: 'debuff', icon: '🔥', color: '#e67e22',
    defaultDurationSec: 5, maxDurationSec: 10, tickIntervalSec: 0.5, maxStacks: 3,
    tickPctOfMaxHpPerStack: 0.6, tickPctCap: 1.8, moveSpeedPct: 0, attackSpeedPct: -10,
    damageDealtPct: 0, damageTakenPct: 5, incapacitated: false, cleansePriority: 2,
    bossDurationScale: 1, descriptionKo: '불길에 휩싸여 짧은 간격으로 피해를 입는다.' },
  { id: 'freeze', nameKo: '빙결', kind: 'debuff', icon: '❄️', color: '#5dade2',
    defaultDurationSec: 3, maxDurationSec: 6, tickIntervalSec: 1, maxStacks: 1,
    tickPctOfMaxHpPerStack: 0, tickPctCap: 0, moveSpeedPct: -50, attackSpeedPct: -30,
    damageDealtPct: 0, damageTakenPct: 10, incapacitated: false, cleansePriority: 3,
    bossDurationScale: 0.5, descriptionKo: '몸이 얼어붙어 이동과 공격이 느려진다.' },
  { id: 'stun', nameKo: '기절', kind: 'debuff', icon: '💫', color: '#f1c40f',
    defaultDurationSec: 2, maxDurationSec: 4, tickIntervalSec: 1, maxStacks: 1,
    tickPctOfMaxHpPerStack: 0, tickPctCap: 0, moveSpeedPct: -100, attackSpeedPct: -100,
    damageDealtPct: 0, damageTakenPct: 15, incapacitated: true, cleansePriority: 4,
    bossDurationScale: 0.5, descriptionKo: '정신을 잃어 아무 행동도 할 수 없다.' },
  { id: 'goddess_blessing', nameKo: '여신 축복', kind: 'buff', icon: '✨', color: '#f7dc6f',
    defaultDurationSec: 20, maxDurationSec: 30, tickIntervalSec: 1, maxStacks: 1,
    tickPctOfMaxHpPerStack: -1, tickPctCap: -1, moveSpeedPct: 10, attackSpeedPct: 10,
    damageDealtPct: 10, damageTakenPct: -10, incapacitated: false, cleansePriority: 0,
    bossDurationScale: 1, descriptionKo: '초코 여신의 축복으로 체력이 회복되고 능력이 오른다.' },
]);

const BY_ID = new Map(STATUS_EFFECTS.map((e) => [e.id, e]));
const EFFECT_KEYS = Object.keys(STATUS_EFFECTS[0]).sort();
const MAX_HP_CAP = 1e9;
const MAX_DT_SEC = 60;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// descriptor 스냅샷: 접근자(getter)는 실행하지 않고 거부, sparse·프로토타입 키·비유한 수치 거부.
function snap(value, depth = 0) {
  if (depth > 8) return { ok: false };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    // 배열에 붙은 추가 속성 거부
    for (const k of Object.keys(value)) {
      const n = Number(k);
      if (!Number.isInteger(n) || n < 0 || n >= value.length || String(n) !== k) return { ok: false };
    }
    return { ok: true, value: out };
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const k of Object.getOwnPropertyNames(value)) {
      if (BAD_KEYS.has(k)) return { ok: false };
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out[k] = s.value;
    }
    if (Object.getOwnPropertySymbols(value).length) return { ok: false };
    return { ok: true, value: out };
  }
  return { ok: false };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const exactKeys = (obj, allowed) => {
  const keys = Object.keys(obj).sort();
  return keys.length === allowed.length && keys.every((k, i) => k === [...allowed].sort()[i]);
};
const subsetKeys = (obj, allowed) => Object.keys(obj).every((k) => allowed.includes(k));
const round2 = (n) => Math.round(n * 100) / 100;
const fail = (reason) => ({ ok: false, reason });

export function validateEffect(effect) {
  const s = snap(effect);
  if (!s.ok || !isObj(s.value)) return fail('effect-shape');
  const e = s.value;
  if (!exactKeys(e, EFFECT_KEYS)) return fail('effect-keys');
  const canon = BY_ID.get(e.id);
  if (!canon) return fail('effect-unknown');
  for (const k of EFFECT_KEYS) if (e[k] !== canon[k]) return fail('effect-tampered');
  return { ok: true, effect: canon };
}

export function validateCatalog(catalog = STATUS_EFFECTS) {
  const s = snap(catalog);
  if (!s.ok || !Array.isArray(s.value)) return fail('catalog-shape');
  if (s.value.length !== STATUS_EFFECTS.length) return fail('catalog-size');
  const seen = new Set();
  for (const e of s.value) {
    const v = validateEffect(e);
    if (!v.ok) return v;
    if (seen.has(e.id)) return fail('catalog-duplicate');
    seen.add(e.id);
  }
  return { ok: true, count: seen.size };
}

export function getEffect(effectId) {
  if (typeof effectId !== 'string') return null;
  return BY_ID.get(effectId) ?? null;
}

export function listEffects(kind) {
  if (kind === undefined) return [...STATUS_EFFECTS];
  if (kind !== 'buff' && kind !== 'debuff') return [];
  return STATUS_EFFECTS.filter((e) => e.kind === kind);
}

// 활성 상태 항목: {effectId, stacks, remainingSec, tickAccSec}
function validateActive(active) {
  const s = snap(active);
  if (!s.ok || !Array.isArray(s.value)) return fail('active-shape');
  if (s.value.length > STATUS_EFFECTS.length) return fail('active-too-many');
  const seen = new Set();
  const out = [];
  for (const item of s.value) {
    if (!isObj(item) || !exactKeys(item, ['effectId', 'stacks', 'remainingSec', 'tickAccSec'])) return fail('active-keys');
    const eff = BY_ID.get(item.effectId);
    if (!eff) return fail('active-unknown');
    if (seen.has(item.effectId)) return fail('active-duplicate');
    seen.add(item.effectId);
    if (!Number.isInteger(item.stacks) || item.stacks < 1 || item.stacks > eff.maxStacks) return fail('active-stacks');
    if (typeof item.remainingSec !== 'number' || item.remainingSec <= 0 || item.remainingSec > eff.maxDurationSec) return fail('active-remaining');
    if (typeof item.tickAccSec !== 'number' || item.tickAccSec < 0 || item.tickAccSec >= eff.tickIntervalSec) return fail('active-tick-acc');
    out.push({ ...item });
  }
  return { ok: true, active: out };
}

export function planApply(input) {
  const s = snap(input);
  if (!s.ok || !isObj(s.value)) return fail('input-shape');
  const inp = s.value;
  if (!subsetKeys(inp, ['effectId', 'stacks', 'durationSec', 'active', 'isBoss', 'resistancePct'])) return fail('input-keys');
  const eff = BY_ID.get(inp.effectId);
  if (!eff) return fail('effect-unknown');
  const stacks = inp.stacks === undefined ? 1 : inp.stacks;
  if (!Number.isInteger(stacks) || stacks < 1 || stacks > eff.maxStacks) return fail('stacks-range');
  const duration = inp.durationSec === undefined ? eff.defaultDurationSec : inp.durationSec;
  if (typeof duration !== 'number' || duration <= 0 || duration > eff.maxDurationSec) return fail('duration-range');
  const isBoss = inp.isBoss === undefined ? false : inp.isBoss;
  if (typeof isBoss !== 'boolean') return fail('is-boss-shape');
  const resistance = inp.resistancePct === undefined ? 0 : inp.resistancePct;
  if (typeof resistance !== 'number' || resistance < 0 || resistance > 90) return fail('resistance-range');
  const cur = validateActive(inp.active === undefined ? [] : inp.active);
  if (!cur.ok) return cur;

  // 버프는 저항/보스 보정 없음. 디버프만 지속시간 감소.
  let appliedDuration = duration;
  if (eff.kind === 'debuff') {
    appliedDuration = duration * (isBoss ? eff.bossDurationScale : 1) * (1 - resistance / 100);
  }
  appliedDuration = round2(appliedDuration);
  if (appliedDuration <= 0) return { ok: true, applied: false, reason: 'resisted', active: cur.active };

  const next = cur.active.map((a) => ({ ...a }));
  const existing = next.find((a) => a.effectId === eff.id);
  if (existing) {
    existing.stacks = Math.min(eff.maxStacks, existing.stacks + stacks);
    existing.remainingSec = round2(Math.max(existing.remainingSec, appliedDuration));
  } else {
    next.push({ effectId: eff.id, stacks, remainingSec: appliedDuration, tickAccSec: 0 });
  }
  return { ok: true, applied: true, effectId: eff.id, appliedDurationSec: appliedDuration, active: next };
}

export function aggregateModifiers(active) {
  const cur = validateActive(active);
  if (!cur.ok) return cur;
  const m = { moveSpeedPct: 0, attackSpeedPct: 0, damageDealtPct: 0, damageTakenPct: 0, incapacitated: false };
  for (const a of cur.active) {
    const eff = BY_ID.get(a.effectId);
    m.moveSpeedPct += eff.moveSpeedPct;
    m.attackSpeedPct += eff.attackSpeedPct;
    m.damageDealtPct += eff.damageDealtPct;
    m.damageTakenPct += eff.damageTakenPct;
    if (eff.incapacitated) m.incapacitated = true;
  }
  m.moveSpeedPct = Math.max(-100, m.moveSpeedPct);
  m.attackSpeedPct = Math.max(-100, m.attackSpeedPct);
  return { ok: true, modifiers: m };
}

export function planTick(input) {
  const s = snap(input);
  if (!s.ok || !isObj(s.value)) return fail('input-shape');
  const inp = s.value;
  if (!subsetKeys(inp, ['active', 'dtSec', 'maxHp', 'hp'])) return fail('input-keys');
  if (typeof inp.dtSec !== 'number' || inp.dtSec < 0 || inp.dtSec > MAX_DT_SEC) return fail('dt-range');
  if (typeof inp.maxHp !== 'number' || inp.maxHp <= 0 || inp.maxHp > MAX_HP_CAP) return fail('max-hp-range');
  const hasHp = inp.hp !== undefined;
  if (hasHp && (typeof inp.hp !== 'number' || inp.hp < 0 || inp.hp > inp.maxHp)) return fail('hp-range');
  const cur = validateActive(inp.active === undefined ? [] : inp.active);
  if (!cur.ok) return cur;

  let damage = 0;
  let healing = 0;
  const events = [];
  const next = [];
  for (const a of cur.active) {
    const eff = BY_ID.get(a.effectId);
    const effective = Math.min(inp.dtSec, a.remainingSec);
    const totalAcc = a.tickAccSec + effective;
    const ticks = Math.floor(totalAcc / eff.tickIntervalSec + 1e-9);
    if (ticks > 0 && eff.tickPctOfMaxHpPerStack !== 0) {
      const perTickPct = eff.kind === 'buff'
        ? Math.max(eff.tickPctCap, eff.tickPctOfMaxHpPerStack * a.stacks)
        : Math.min(eff.tickPctCap, eff.tickPctOfMaxHpPerStack * a.stacks);
      const amount = round2((inp.maxHp * Math.abs(perTickPct) / 100) * ticks);
      if (perTickPct > 0) damage = round2(damage + amount); else healing = round2(healing + amount);
      events.push({ effectId: eff.id, ticks, amount, kind: perTickPct > 0 ? 'damage' : 'healing' });
    } else if (ticks > 0) {
      events.push({ effectId: eff.id, ticks, amount: 0, kind: 'none' });
    }
    const remaining = round2(a.remainingSec - effective);
    if (remaining > 0) {
      next.push({ effectId: eff.id, stacks: a.stacks, remainingSec: remaining,
        tickAccSec: round2(totalAcc - ticks * eff.tickIntervalSec) % eff.tickIntervalSec });
    } else {
      events.push({ effectId: eff.id, ticks: 0, amount: 0, kind: 'expired' });
    }
  }
  let nextHp = null;
  let lethal = false;
  if (hasHp) {
    nextHp = round2(Math.min(inp.maxHp, Math.max(0, inp.hp - damage + healing)));
    lethal = nextHp <= 0 && damage > 0;
  }
  const mods = aggregateModifiers(next);
  return { ok: true, damage, healing, events, active: next, nextHp, lethal, modifiers: mods.modifiers };
}

// 정화: 디버프만 우선순위 높은 순으로 count개 해제. 버프(여신 축복)는 유지.
export function planCleanse(input) {
  const s = snap(input);
  if (!s.ok || !isObj(s.value)) return fail('input-shape');
  const inp = s.value;
  if (!subsetKeys(inp, ['active', 'count'])) return fail('input-keys');
  const count = inp.count === undefined ? 1 : inp.count;
  if (!Number.isInteger(count) || count < 1 || count > STATUS_EFFECTS.length) return fail('count-range');
  const cur = validateActive(inp.active === undefined ? [] : inp.active);
  if (!cur.ok) return cur;
  const debuffs = cur.active
    .filter((a) => BY_ID.get(a.effectId).kind === 'debuff')
    .sort((x, y) => BY_ID.get(y.effectId).cleansePriority - BY_ID.get(x.effectId).cleansePriority);
  const removed = debuffs.slice(0, count).map((a) => a.effectId);
  const active = cur.active.filter((a) => !removed.includes(a.effectId));
  return { ok: true, removed, active };
}

// 적대적 해제: 버프만 제거.
export function planDispelBuff(input) {
  const s = snap(input);
  if (!s.ok || !isObj(s.value)) return fail('input-shape');
  if (!subsetKeys(s.value, ['active'])) return fail('input-keys');
  const cur = validateActive(s.value.active === undefined ? [] : s.value.active);
  if (!cur.ok) return cur;
  const removed = cur.active.filter((a) => BY_ID.get(a.effectId).kind === 'buff').map((a) => a.effectId);
  const active = cur.active.filter((a) => !removed.includes(a.effectId));
  return { ok: true, removed, active };
}

export function planDisplay(active) {
  const cur = validateActive(active);
  if (!cur.ok) return cur;
  const rows = cur.active.map((a) => {
    const eff = BY_ID.get(a.effectId);
    const sec = Math.ceil(a.remainingSec);
    const label = a.stacks > 1 ? `${eff.nameKo} x${a.stacks} · ${sec}초` : `${eff.nameKo} · ${sec}초`;
    return { effectId: eff.id, nameKo: eff.nameKo, kind: eff.kind, icon: eff.icon, color: eff.color,
      stacks: a.stacks, remainingSec: a.remainingSec, label,
      sortKey: eff.kind === 'debuff' ? eff.cleansePriority : -1 };
  }).sort((x, y) => y.sortKey - x.sortKey);
  return { ok: true, rows: rows.map(({ sortKey, ...r }) => r),
    compactText: rows.map((r) => `${r.icon} ${r.label}`).join('  ') };
}
