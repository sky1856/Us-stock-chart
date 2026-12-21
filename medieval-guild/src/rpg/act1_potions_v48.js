// FFF3 — Act I potions (12 kinds), pure logic. Numbers are test hypotheses.
// No DOM, no Math.random. Main-game integration / real-device behaviour unverified.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-tested',
  integration: 'unverified',
  realDevice: 'unverified',
});

export const POTION_CATEGORIES = Object.freeze(['heal', 'mana', 'cure', 'restore', 'buff', 'revive']);
export const STATUS_EFFECTS = Object.freeze(['poison', 'burn', 'bleed', 'slow', 'stun']);
export const BUFF_STATS = Object.freeze(['attack', 'defense', 'speed']);
export const RECEIPT_LEDGER_CAP = 1000;
export const SILVER_CAP = 999999999;

function deepFreeze(v) {
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) deepFreeze(v[k]); Object.freeze(v); }
  return v;
}

// id, nameKo, category, tier, levelReq, price, sell, stackMax, cooldownSec, effect
const ROWS = [
  ['minor_healing_potion', '작은 치유 물약', 'heal', 1, 1, 30, 12, 20, 5, { type: 'heal', amount: 80, durationSec: 0 }],
  ['healing_potion', '치유 물약', 'heal', 2, 5, 80, 32, 20, 5, { type: 'heal', amount: 200, durationSec: 0 }],
  ['major_healing_potion', '큰 치유 물약', 'heal', 3, 10, 180, 72, 20, 5, { type: 'heal', amount: 450, durationSec: 0 }],
  ['minor_mana_potion', '작은 마나 물약', 'mana', 1, 1, 30, 12, 20, 5, { type: 'mana', amount: 50, durationSec: 0 }],
  ['mana_potion', '마나 물약', 'mana', 2, 5, 80, 32, 20, 5, { type: 'mana', amount: 120, durationSec: 0 }],
  ['major_mana_potion', '큰 마나 물약', 'mana', 3, 10, 180, 72, 20, 5, { type: 'mana', amount: 280, durationSec: 0 }],
  ['antidote', '해독제', 'cure', 1, 3, 40, 16, 20, 3, { type: 'cure', amount: 0, durationSec: 0, cures: 'poison' }],
  ['stamina_tonic', '활력 강장제', 'restore', 1, 3, 50, 20, 20, 5, { type: 'stamina', amount: 60, durationSec: 0 }],
  ['might_elixir', '힘의 비약', 'buff', 2, 8, 150, 60, 10, 30, { type: 'buff', amount: 15, durationSec: 60, stat: 'attack' }],
  ['guard_elixir', '수호의 비약', 'buff', 2, 8, 150, 60, 10, 30, { type: 'buff', amount: 15, durationSec: 60, stat: 'defense' }],
  ['swift_elixir', '신속의 비약', 'buff', 2, 6, 120, 48, 10, 30, { type: 'buff', amount: 20, durationSec: 45, stat: 'speed' }],
  ['phoenix_draught', '불사조 영약', 'revive', 3, 12, 600, 240, 5, 60, { type: 'revive', amount: 50, durationSec: 0 }],
];

export const POTIONS = deepFreeze(ROWS.map(([id, nameKo, category, tier, levelReq, priceSilver, sellSilver, stackMax, cooldownSec, effect]) => ({
  id, nameKo, category, tier, levelReq, priceSilver, sellSilver, stackMax, cooldownSec,
  usableInCombat: true,
  effect: { ...effect },
})));

const BY_ID = new Map(POTIONS.map((p) => [p.id, p]));
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;
const EVENT_RE = /^[A-Za-z0-9_-]{1,64}$/;
const KO_RE = /^[가-힣][가-힣 ]*$/;

// Descriptor-only deep snapshot: accessors (incl. non-enumerable) are never
// executed and fail closed; sparse arrays / symbols / cycles / class
// instances / prototype-polluting keys are rejected.
function snapshot(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  if (typeof value !== 'object' || depth > 8 || seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    const descs = Object.getOwnPropertyDescriptors(value);
    for (const key of Reflect.ownKeys(descs)) {
      if (typeof key === 'symbol') return { ok: false };
      const d = descs[key];
      if (!('value' in d)) return { ok: false }; // accessor: do not invoke
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return { ok: false };
    }
    if (Array.isArray(value)) {
      const len = descs.length && descs.length.value;
      if (!Number.isSafeInteger(len) || len < 0 || len > 100000) return { ok: false };
      if (Object.keys(descs).length !== len + 1) return { ok: false }; // sparse or extra keys
      const out = [];
      for (let i = 0; i < len; i++) {
        const d = descs[String(i)];
        if (!d || !d.enumerable) return { ok: false };
        const s = snapshot(d.value, depth + 1, seen);
        if (!s.ok) return { ok: false };
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.keys(descs)) {
      const d = descs[key];
      if (!d.enumerable) return { ok: false };
      const s = snapshot(d.value, depth + 1, seen);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

function exactKeys(obj, required, optional = []) {
  const keys = Object.keys(obj);
  return required.every((k) => keys.includes(k)) && keys.every((k) => required.includes(k) || optional.includes(k));
}
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const fail = (reason, extra = {}) => ({ ok: false, reason, consumed: 0, ...extra });

function deepEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a); const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

export function validatePotion(input) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return { ok: false, reason: 'shape' };
  const p = s.value;
  if (!exactKeys(p, ['id', 'nameKo', 'category', 'tier', 'levelReq', 'priceSilver', 'sellSilver', 'stackMax', 'cooldownSec', 'usableInCombat', 'effect'])) {
    return { ok: false, reason: 'shape' };
  }
  if (typeof p.id !== 'string' || !ID_RE.test(p.id) || !BY_ID.has(p.id)) return { ok: false, reason: 'unknown-potion' };
  if (typeof p.nameKo !== 'string' || !KO_RE.test(p.nameKo)) return { ok: false, reason: 'name' };
  // Canonical equality: any tampered price/effect/cooldown is rejected.
  if (!deepEqual(p, BY_ID.get(p.id))) return { ok: false, reason: 'tampered' };
  return { ok: true, potion: BY_ID.get(p.id) };
}

export function validateCatalog(input) {
  const s = snapshot(input);
  if (!s.ok || !Array.isArray(s.value)) return { ok: false, reason: 'shape' };
  if (s.value.length !== POTIONS.length) return { ok: false, reason: 'count' };
  const ids = new Set();
  for (const entry of s.value) {
    const v = validatePotion(entry);
    if (!v.ok) return v;
    if (ids.has(v.potion.id)) return { ok: false, reason: 'duplicate' };
    ids.add(v.potion.id);
  }
  for (const p of POTIONS) if (!ids.has(p.id)) return { ok: false, reason: 'missing' };
  // Tier monotonicity within heal/mana lines (canonical data invariant).
  for (const cat of ['heal', 'mana']) {
    const line = POTIONS.filter((p) => p.category === cat).sort((a, b) => a.tier - b.tier);
    for (let i = 1; i < line.length; i++) {
      if (!(line[i].effect.amount > line[i - 1].effect.amount && line[i].priceSilver > line[i - 1].priceSilver)) {
        return { ok: false, reason: 'monotonic' };
      }
    }
  }
  return { ok: true, count: POTIONS.length };
}

export function getPotion(id) {
  if (typeof id !== 'string' || !BY_ID.has(id)) return null;
  return JSON.parse(JSON.stringify(BY_ID.get(id)));
}

export function listPotions(category) {
  if (category === undefined) return POTIONS.map((p) => getPotion(p.id));
  if (!POTION_CATEGORIES.includes(category)) return null;
  return POTIONS.filter((p) => p.category === category).map((p) => getPotion(p.id));
}

// Receipt ledger: other systems' receipts are ignored; malformed own-namespace
// receipts fail closed. Returns {ok, duplicate, eventReuse} for a planned key.
function checkLedger(receipts, prefix, eventId, receiptId) {
  if (!Array.isArray(receipts)) return { ok: false, reason: 'receipts-shape' };
  let duplicate = false; let eventReuse = false;
  const seen = new Set();
  for (const r of receipts) {
    if (typeof r !== 'string' || r.length === 0 || r.length > 200) return { ok: false, reason: 'receipt-shape' };
    if (seen.has(r)) return { ok: false, reason: 'receipt-duplicate' };
    seen.add(r);
    if (r.startsWith('potion_')) {
      const m = /^potion_(use|buy|sell):([A-Za-z0-9_-]{1,64}):([a-z][a-z0-9_]{0,63})$/.exec(r);
      if (!m || !BY_ID.has(m[3])) return { ok: false, reason: 'receipt-forged' };
      if (r === receiptId) duplicate = true;
      else if (m[1] === prefix && m[2] === eventId) eventReuse = true;
    }
  }
  return { ok: true, duplicate, eventReuse };
}

function baseInput(input, required, optional) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return null;
  if (!exactKeys(s.value, required, optional)) return null;
  if (Object.prototype.hasOwnProperty.call(s.value, 'receiptId')) return null; // never trust external receipt id
  return s.value;
}

const ATOMIC = Object.freeze({ saveReceiptWithState: true, onSaveFailure: 'rollback-all' });

export function planUsePotion(input) {
  const v = baseInput(input,
    ['potionId', 'eventId', 'level', 'inventoryCount', 'hp', 'maxHp', 'mp', 'maxMp', 'receipts'],
    ['stamina', 'maxStamina', 'statusEffects', 'activeBuffStats', 'nowSec', 'lastUsedAtSec']);
  if (!v) return fail('shape');
  const potion = typeof v.potionId === 'string' ? BY_ID.get(v.potionId) : undefined;
  if (!potion) return fail('unknown-potion');
  if (typeof v.eventId !== 'string' || !EVENT_RE.test(v.eventId)) return fail('event-id');
  if (!isInt(v.level, 1, 100) || !isInt(v.inventoryCount, 0, potion.stackMax)) return fail('shape');
  if (!isInt(v.maxHp, 1, 10000000) || !isInt(v.hp, 0, v.maxHp)) return fail('shape');
  if (!isInt(v.maxMp, 0, 10000000) || !isInt(v.mp, 0, v.maxMp)) return fail('shape');
  const statusEffects = v.statusEffects === undefined ? [] : v.statusEffects;
  if (!Array.isArray(statusEffects) || statusEffects.length > STATUS_EFFECTS.length
    || new Set(statusEffects).size !== statusEffects.length
    || !statusEffects.every((e) => STATUS_EFFECTS.includes(e))) return fail('status-effects');
  const activeBuffStats = v.activeBuffStats === undefined ? [] : v.activeBuffStats;
  if (!Array.isArray(activeBuffStats) || new Set(activeBuffStats).size !== activeBuffStats.length
    || !activeBuffStats.every((e) => BUFF_STATS.includes(e))) return fail('active-buffs');
  const nowSec = v.nowSec === undefined ? null : v.nowSec;
  const lastUsedAtSec = v.lastUsedAtSec === undefined ? null : v.lastUsedAtSec;
  if ((nowSec !== null && !isInt(nowSec, 0, 4102444800)) || (lastUsedAtSec !== null && !isInt(lastUsedAtSec, 0, 4102444800))) return fail('time');
  if (nowSec !== null && lastUsedAtSec !== null && nowSec < lastUsedAtSec) return fail('clock');

  const receiptId = `potion_use:${v.eventId}:${potion.id}`;
  const ledger = checkLedger(v.receipts, 'use', v.eventId, receiptId);
  if (!ledger.ok) return fail(ledger.reason);
  const unchanged = {
    potionId: potion.id, receiptId, nextInventoryCount: v.inventoryCount,
    nextHp: v.hp, nextMp: v.mp, nextStatusEffects: [...statusEffects], atomicSave: ATOMIC,
  };
  if (ledger.duplicate) return { ok: true, duplicate: true, consumed: 0, ...unchanged };
  if (ledger.eventReuse) return fail('event-reuse');
  if (v.receipts.length >= RECEIPT_LEDGER_CAP) return fail('save-capacity');
  if (v.level < potion.levelReq) return fail('level');
  if (v.inventoryCount < 1) return fail('empty');
  if (nowSec !== null && lastUsedAtSec !== null && nowSec - lastUsedAtSec < potion.cooldownSec) {
    return fail('cooldown', { retryAfterSec: potion.cooldownSec - (nowSec - lastUsedAtSec) });
  }

  const e = potion.effect;
  let { hp, mp } = v;
  let nextStamina = v.stamina === undefined ? null : v.stamina;
  let nextStatus = [...statusEffects];
  let buff = null; let applied = 0;
  if (e.type === 'revive') {
    if (hp !== 0) return fail('not-dead');
    hp = Math.max(1, Math.ceil((v.maxHp * e.amount) / 100));
    applied = hp;
  } else {
    if (hp === 0) return fail('dead');
    if (e.type === 'heal') {
      if (hp >= v.maxHp) return fail('full-hp');
      applied = Math.min(e.amount, v.maxHp - hp); hp += applied;
    } else if (e.type === 'mana') {
      if (mp >= v.maxMp) return fail('full-mp');
      applied = Math.min(e.amount, v.maxMp - mp); mp += applied;
    } else if (e.type === 'stamina') {
      if (!isInt(v.maxStamina, 1, 1000000) || !isInt(v.stamina, 0, v.maxStamina)) return fail('shape');
      if (v.stamina >= v.maxStamina) return fail('full-stamina');
      applied = Math.min(e.amount, v.maxStamina - v.stamina); nextStamina = v.stamina + applied;
    } else if (e.type === 'cure') {
      if (!statusEffects.includes(e.cures)) return fail('nothing-to-cure');
      nextStatus = statusEffects.filter((x) => x !== e.cures); applied = 1;
    } else if (e.type === 'buff') {
      if (activeBuffStats.includes(e.stat)) return fail('buff-already-active');
      buff = { stat: e.stat, amountPct: e.amount, durationSec: e.durationSec, expiresAtSec: nowSec === null ? null : nowSec + e.durationSec };
      applied = e.amount;
    } else return fail('shape');
  }

  return {
    ok: true, duplicate: false, consumed: 1, potionId: potion.id, receiptId,
    nextInventoryCount: v.inventoryCount - 1, nextHp: hp, nextMp: mp, nextStamina,
    nextStatusEffects: nextStatus, buff, applied, atomicSave: ATOMIC,
  };
}

function planTrade(input, kind) {
  const v = baseInput(input, ['potionId', 'eventId', 'level', 'quantity', 'currentStack', 'silver', 'receipts']);
  if (!v) return fail('shape');
  const potion = typeof v.potionId === 'string' ? BY_ID.get(v.potionId) : undefined;
  if (!potion) return fail('unknown-potion');
  if (typeof v.eventId !== 'string' || !EVENT_RE.test(v.eventId)) return fail('event-id');
  if (!isInt(v.level, 1, 100) || !isInt(v.quantity, 1, potion.stackMax)
    || !isInt(v.currentStack, 0, potion.stackMax) || !isInt(v.silver, 0, SILVER_CAP)) return fail('shape');
  const receiptId = `potion_${kind}:${v.eventId}:${potion.id}`;
  const ledger = checkLedger(v.receipts, kind, v.eventId, receiptId);
  if (!ledger.ok) return fail(ledger.reason);
  if (ledger.duplicate) {
    return { ok: true, duplicate: true, consumed: 0, potionId: potion.id, receiptId, nextStack: v.currentStack, nextSilver: v.silver, silverDelta: 0, atomicSave: ATOMIC };
  }
  if (ledger.eventReuse) return fail('event-reuse');
  if (v.receipts.length >= RECEIPT_LEDGER_CAP) return fail('save-capacity');
  if (kind === 'buy') {
    if (v.level < potion.levelReq) return fail('level');
    if (v.currentStack + v.quantity > potion.stackMax) return fail('stack-full');
    const total = potion.priceSilver * v.quantity;
    if (!Number.isSafeInteger(total) || v.silver < total) return fail('silver');
    return { ok: true, duplicate: false, consumed: 0, potionId: potion.id, receiptId, quantity: v.quantity, nextStack: v.currentStack + v.quantity, nextSilver: v.silver - total, silverDelta: -total, atomicSave: ATOMIC };
  }
  if (v.quantity > v.currentStack) return fail('empty');
  const total = potion.sellSilver * v.quantity;
  if (!Number.isSafeInteger(total) || v.silver + total > SILVER_CAP) return fail('silver-capacity');
  return { ok: true, duplicate: false, consumed: 0, potionId: potion.id, receiptId, quantity: v.quantity, nextStack: v.currentStack - v.quantity, nextSilver: v.silver + total, silverDelta: total, atomicSave: ATOMIC };
}

export const planBuyPotion = (input) => planTrade(input, 'buy');
export const planSellPotion = (input) => planTrade(input, 'sell');
