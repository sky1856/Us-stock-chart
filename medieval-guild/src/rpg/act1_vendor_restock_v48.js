// HHH6 act1_vendor_restock_v48.js — 아르덴 성 상인/대장장이/연금술사 회전 재고·할인 이벤트 순수 로직 (신규, 본편 미연결)
// 배정: PR #1 댓글 7908226247 HHH6. 숫자·규격은 테스트 가설.
// DOM/Math.random 없음. 날짜는 dayIndex(개장일=0) 결정론 회전. 오염 입력 fail-closed(descriptor 스냅샷, getter 미실행).
// 은화는 정수만. 할인은 bp(1/100%) 정수 연산으로 계산해 소수 잔액이 생기지 않는다.
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'unverified', device: 'unverified' });
export const VENDOR_IDS = Object.freeze(['merchant', 'blacksmith', 'alchemist']);
export const GRADES = Object.freeze(['common', 'rare', 'epic', 'legendary']);
export const MAX_DISCOUNT_BP = 3000;          // 총 할인 상한 30%
export const LEGENDARY_MAX_DISCOUNT_BP = 1000; // 전설 등급 할인 상한 10%
export const LEDGER_CAP = 1000;
const MAX_DAY = 36500, MAX_PRICE = 1000000, MAX_STOCK = 99, MAX_SILVER = 100000000;
const CATEGORIES = Object.freeze(['weapon', 'armor', 'accessory', 'consumable', 'material']);
const VENDOR_CATEGORIES = Object.freeze({
  merchant: Object.freeze(['consumable', 'material', 'accessory']),
  blacksmith: Object.freeze(['weapon', 'armor', 'material']),
  alchemist: Object.freeze(['consumable', 'material']),
});

// rotation: {period, offset, window} — (dayIndex+offset)%period < window 인 날에만 진열. core는 매일 진열.
const item = (id, name, category, grade, basePrice, stockCap, levelReq, rotation) =>
  Object.freeze({ id, name, category, grade, basePrice, stockCap, levelReq, rotation: rotation ? Object.freeze(rotation) : null });

export const VENDORS = Object.freeze([
  Object.freeze({ id: 'merchant', name: '아르덴 상인', role: '잡화·소모품', items: Object.freeze([
    item('potion_hp', '체력 물약', 'consumable', 'common', 40, 20, 1, null),
    item('potion_mp', '마나 물약', 'consumable', 'common', 40, 20, 1, null),
    item('torch_bundle', '횃불 묶음', 'consumable', 'common', 25, 15, 1, null),
    item('silver_charm', '은 부적', 'accessory', 'rare', 480, 3, 6, { period: 4, offset: 0, window: 2 }),
    item('traveler_boots', '여행자의 장화', 'accessory', 'rare', 620, 2, 8, { period: 4, offset: 2, window: 2 }),
    item('abyss_pearl', '심연 진주', 'material', 'epic', 1500, 1, 12, { period: 7, offset: 3, window: 1 }),
  ]) }),
  Object.freeze({ id: 'blacksmith', name: '아르덴 대장장이', role: '무기·방어구', items: Object.freeze([
    item('iron_sword', '철검', 'weapon', 'common', 300, 4, 1, null),
    item('iron_shield', '철 방패', 'armor', 'common', 260, 4, 1, null),
    item('repair_kit', '수리 도구', 'material', 'common', 60, 10, 1, null),
    item('bloodsteel_blade', '혈강철 검', 'weapon', 'epic', 2400, 1, 12, { period: 5, offset: 1, window: 2 }),
    item('warden_plate', '수호병 판금갑', 'armor', 'rare', 1100, 2, 9, { period: 5, offset: 3, window: 2 }),
    item('azgorath_fang_blade', '아즈고라스의 송곳니검', 'weapon', 'legendary', 9000, 1, 16, { period: 14, offset: 6, window: 1 }),
  ]) }),
  Object.freeze({ id: 'alchemist', name: '아르덴 연금술사', role: '물약·재료', items: Object.freeze([
    item('antidote', '해독제', 'consumable', 'common', 55, 15, 1, null),
    item('herb_bundle', '약초 묶음', 'material', 'common', 30, 25, 1, null),
    item('elixir_hp', '상급 체력 비약', 'consumable', 'rare', 220, 6, 7, { period: 3, offset: 0, window: 2 }),
    item('elixir_mp', '상급 마나 비약', 'consumable', 'rare', 220, 6, 7, { period: 3, offset: 1, window: 2 }),
    item('goddess_tear', '여신의 눈물', 'material', 'epic', 1800, 1, 13, { period: 7, offset: 5, window: 1 }),
  ]) }),
]);

// 할인 이벤트: (dayIndex-offset) mod period < duration 인 날 활성. vendorId 'all'은 전 상점.
export const DISCOUNT_EVENTS = Object.freeze([
  Object.freeze({ id: 'market_day', name: '시장의 날', vendorId: 'all', period: 7, offset: 0, duration: 1, discountBp: 1000 }),
  Object.freeze({ id: 'smith_fair', name: '대장간 축제', vendorId: 'blacksmith', period: 10, offset: 4, duration: 2, discountBp: 1500 }),
  Object.freeze({ id: 'herb_season', name: '약초 제철', vendorId: 'alchemist', period: 9, offset: 2, duration: 3, discountBp: 1200 }),
  Object.freeze({ id: 'merchant_clearance', name: '상인 재고 정리', vendorId: 'merchant', period: 12, offset: 8, duration: 2, discountBp: 2000 }),
]);

// 평판 구간 할인(bp): [최소 평판, 할인]
export const REPUTATION_TIERS = Object.freeze([
  Object.freeze({ minReputation: 0, discountBp: 0 }),
  Object.freeze({ minReputation: 100, discountBp: 300 }),
  Object.freeze({ minReputation: 300, discountBp: 500 }),
  Object.freeze({ minReputation: 600, discountBp: 800 }),
]);

function snap(v, depth = 0) {
  if (depth > 6) return undefined;
  if (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) {
    if (v.length > LEDGER_CAP) return undefined;
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) return undefined; // sparse/accessor 거부
      const s = snap(d.value, depth + 1); if (s === undefined && d.value !== undefined) return undefined;
      out.push(s);
    }
    return out;
  }
  if (typeof v === 'object') {
    const out = {};
    for (const k of Object.getOwnPropertyNames(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return undefined; // getter 미실행 거부 (비열거 포함)
      const s = snap(d.value, depth + 1); if (s === undefined && d.value !== undefined) return undefined;
      out[k] = s;
    }
    return out;
  }
  return undefined;
}
const isInt = (n, a, b) => Number.isSafeInteger(n) && n >= a && n <= b;
const isId = s => typeof s === 'string' && /^[a-z][a-z0-9_]{1,40}$/.test(s);
const isKo = s => typeof s === 'string' && s.length >= 1 && s.length <= 30 && /[가-힣]/.test(s) && !/^[0-9]+$/.test(s);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const vendorById = id => VENDORS.find(v => v.id === id) || null;

// 공통 은화 처리(닷 검수): 기존 소수점 잔액을 거부하지 않는다.
// 저장은 센트(1/100) 정수 연산으로 정밀도를 보존하고, 화면 표시는 정수(내림)만 쓴다.
export function silverToCents(silver) {
  if (typeof silver !== 'number' || !Number.isFinite(silver) || silver < 0 || silver > MAX_SILVER) return null;
  const cents = Math.round(silver * 100);
  if (!Number.isSafeInteger(cents) || Math.abs(silver * 100 - cents) > 1e-6) return null; // 센트 미만 거부
  return cents;
}
export const centsToSilver = cents => cents / 100;
export function silverDisplay(silver) {
  const cents = silverToCents(silver);
  return cents === null ? null : Math.floor(cents / 100);
}

export function validateItem(raw, vendorId) {
  const it = snap(raw); if (!isObj(it)) return { ok: false, reason: 'shape' };
  if (!isId(it.id) || !isKo(it.name)) return { ok: false, reason: 'id-name' };
  if (!CATEGORIES.includes(it.category)) return { ok: false, reason: 'category' };
  if (vendorId !== undefined) {
    if (!VENDOR_IDS.includes(vendorId)) return { ok: false, reason: 'vendor' };
    if (!VENDOR_CATEGORIES[vendorId].includes(it.category)) return { ok: false, reason: 'vendor-category' };
  }
  if (!GRADES.includes(it.grade)) return { ok: false, reason: 'grade' };
  if (!isInt(it.basePrice, 1, MAX_PRICE) || !isInt(it.stockCap, 1, MAX_STOCK) || !isInt(it.levelReq, 1, 60))
    return { ok: false, reason: 'price-stock-level' };
  if (it.rotation !== null && it.rotation !== undefined) {
    const r = it.rotation;
    if (!isObj(r) || !isInt(r.period, 2, 31) || !isInt(r.offset, 0, 30) || !isInt(r.window, 1, 31) || r.window >= r.period || r.offset >= r.period)
      return { ok: false, reason: 'rotation' };
  }
  return { ok: true, item: it };
}

export function validateCatalog(rawVendors = VENDORS, rawEvents = DISCOUNT_EVENTS) {
  const vendors = snap(rawVendors), events = snap(rawEvents);
  if (!Array.isArray(vendors) || !Array.isArray(events)) return { ok: false, reason: 'shape' };
  if (vendors.length !== VENDOR_IDS.length) return { ok: false, reason: 'vendor-count' };
  const vendorIds = new Set(), itemIds = new Set();
  for (const v of vendors) {
    if (!isObj(v) || !VENDOR_IDS.includes(v.id) || vendorIds.has(v.id) || !isKo(v.name) || !isKo(v.role))
      return { ok: false, reason: 'vendor' };
    vendorIds.add(v.id);
    if (!Array.isArray(v.items) || v.items.length < 3 || v.items.length > 20) return { ok: false, reason: 'items' };
    let core = 0, rotating = 0;
    for (const raw of v.items) {
      const r = validateItem(raw, v.id); if (!r.ok) return { ok: false, reason: 'item:' + r.reason };
      if (itemIds.has(r.item.id)) return { ok: false, reason: 'duplicate-item' };
      itemIds.add(r.item.id);
      if (r.item.rotation) rotating++; else core++;
    }
    if (core < 1 || rotating < 1) return { ok: false, reason: 'core-rotating' };
  }
  const eventIds = new Set();
  for (const e of events) {
    if (!isObj(e) || !isId(e.id) || eventIds.has(e.id) || !isKo(e.name)) return { ok: false, reason: 'event' };
    eventIds.add(e.id);
    if (e.vendorId !== 'all' && !VENDOR_IDS.includes(e.vendorId)) return { ok: false, reason: 'event-vendor' };
    if (!isInt(e.period, 2, 31) || !isInt(e.offset, 0, 30) || !isInt(e.duration, 1, 31) ||
        e.duration >= e.period || e.offset >= e.period || !isInt(e.discountBp, 1, 2000))
      return { ok: false, reason: 'event-spec' };
  }
  return { ok: true, vendors: vendorIds.size, items: itemIds.size, events: eventIds.size };
}

export function getVendor(vendorId) {
  const v = vendorById(vendorId);
  return v ? { ok: true, vendor: v } : { ok: false, reason: 'unknown-vendor' };
}
export function listVendors() { return VENDORS.map(v => ({ id: v.id, name: v.name, role: v.role, itemCount: v.items.length })); }

const inRotation = (it, dayIndex) => !it.rotation || ((dayIndex + it.rotation.offset) % it.rotation.period) < it.rotation.window;
const eventActive = (e, dayIndex) => (((dayIndex - e.offset) % e.period) + e.period) % e.period < e.duration;

export function activeDiscountEvents(vendorId, dayIndex) {
  if (!VENDOR_IDS.includes(vendorId) || !isInt(dayIndex, 0, MAX_DAY)) return { ok: false, reason: 'vendor-day' };
  const active = DISCOUNT_EVENTS.filter(e => (e.vendorId === 'all' || e.vendorId === vendorId) && eventActive(e, dayIndex));
  // 이벤트끼리는 중첩하지 않고 가장 큰 할인 하나만 적용
  const best = active.reduce((a, e) => (!a || e.discountBp > a.discountBp ? e : a), null);
  return { ok: true, events: active.map(e => e.id), bestEventId: best ? best.id : null, eventBp: best ? best.discountBp : 0 };
}

export function reputationDiscountBp(reputation) {
  if (!isInt(reputation, 0, 100000)) return { ok: false, reason: 'reputation' };
  let bp = 0;
  for (const t of REPUTATION_TIERS) if (reputation >= t.minReputation) bp = t.discountBp;
  return { ok: true, discountBp: bp };
}

// 최종 단가: 이벤트(최대 1개)+평판 중첩, 총 상한·전설 상한 적용, 정수 내림, 최소 1은화
export function quotePrice(raw) {
  const input = snap(raw); if (!isObj(input)) return { ok: false, reason: 'shape' };
  const { vendorId, itemId, dayIndex, reputation = 0 } = input;
  const vendor = vendorById(vendorId);
  if (!vendor || !isInt(dayIndex, 0, MAX_DAY)) return { ok: false, reason: 'vendor-day' };
  const it = vendor.items.find(x => x.id === itemId);
  if (!it) return { ok: false, reason: 'unknown-item' };
  const rep = reputationDiscountBp(reputation); if (!rep.ok) return rep;
  const ev = activeDiscountEvents(vendorId, dayIndex);
  let discountBp = Math.min(MAX_DISCOUNT_BP, ev.eventBp + rep.discountBp);
  if (it.grade === 'legendary') discountBp = Math.min(LEGENDARY_MAX_DISCOUNT_BP, discountBp);
  const unitPrice = Math.max(1, Math.floor(it.basePrice * (10000 - discountBp) / 10000));
  return { ok: true, vendorId, itemId, dayIndex, basePrice: it.basePrice, eventBp: ev.eventBp, reputationBp: rep.discountBp,
    discountBp, unitPrice, bestEventId: ev.bestEventId, inRotation: inRotation(it, dayIndex) };
}

// 오늘 진열 목록. stock(선택): {itemId: 남은수량} — 미등록/범위 밖 수량은 거부. 없으면 상한 가득으로 표시.
export function planVendorStock(raw) {
  const input = snap(raw); if (!isObj(input)) return { ok: false, reason: 'shape' };
  const { vendorId, dayIndex, playerLevel = 1, reputation = 0, stock } = input;
  const vendor = vendorById(vendorId);
  if (!vendor || !isInt(dayIndex, 0, MAX_DAY) || !isInt(playerLevel, 1, 60)) return { ok: false, reason: 'vendor-day-level' };
  if (!reputationDiscountBp(reputation).ok) return { ok: false, reason: 'reputation' };
  let stockMap = null;
  if (stock !== undefined) {
    if (!isObj(stock)) return { ok: false, reason: 'stock' };
    stockMap = new Map();
    for (const [k, v] of Object.entries(stock)) {
      const it = vendor.items.find(x => x.id === k);
      if (!it || !isInt(v, 0, it.stockCap)) return { ok: false, reason: 'stock-entry' };
      stockMap.set(k, v);
    }
  }
  const ev = activeDiscountEvents(vendorId, dayIndex);
  const items = vendor.items.filter(it => inRotation(it, dayIndex)).map(it => {
    const q = quotePrice({ vendorId, itemId: it.id, dayIndex, reputation });
    return { itemId: it.id, name: it.name, category: it.category, grade: it.grade, core: !it.rotation,
      basePrice: it.basePrice, unitPrice: q.unitPrice, discountBp: q.discountBp,
      stock: stockMap ? (stockMap.get(it.id) ?? 0) : it.stockCap, stockCap: it.stockCap,
      levelReq: it.levelReq, locked: playerLevel < it.levelReq };
  });
  return { ok: true, vendorId, dayIndex, activeEvents: ev.events, bestEventId: ev.bestEventId, items };
}

// 재입고: 날짜가 바뀌면 오늘 진열 품목을 상한까지 채운다. 같은 날 재호출은 중복(채우지 않음), 날짜 역행 거부.
export function planRestock(raw) {
  const input = snap(raw); if (!isObj(input)) return { ok: false, reason: 'shape' };
  const { vendorId, lastRestockDay, currentDay, stock = {} } = input;
  const vendor = vendorById(vendorId);
  if (!vendor || !isInt(lastRestockDay, 0, MAX_DAY) || !isInt(currentDay, 0, MAX_DAY)) return { ok: false, reason: 'vendor-day' };
  if (currentDay < lastRestockDay) return { ok: false, reason: 'day-rollback' };
  if (!isObj(stock)) return { ok: false, reason: 'stock' };
  const current = new Map();
  for (const [k, v] of Object.entries(stock)) {
    const it = vendor.items.find(x => x.id === k);
    if (!it || !isInt(v, 0, it.stockCap)) return { ok: false, reason: 'stock-entry' };
    current.set(k, v);
  }
  const nextStock = {};
  for (const it of vendor.items) nextStock[it.id] = current.get(it.id) ?? 0;
  if (currentDay === lastRestockDay)
    return { ok: true, duplicate: true, vendorId, restockDay: lastRestockDay, nextStock, refilled: [] };
  const refilled = [];
  for (const it of vendor.items) {
    if (!inRotation(it, currentDay)) continue; // 진열 없는 날 품목은 재고 유지
    if (nextStock[it.id] < it.stockCap) refilled.push(it.id);
    nextStock[it.id] = it.stockCap;
  }
  return { ok: true, duplicate: false, vendorId, restockDay: currentDay, nextStock, refilled,
    atomicSave: { fields: ['vendorStock', 'vendorRestockDay'], note: '재입고 재고와 기준일 원자 저장' } };
}

const RECEIPT_RE = /^vendor_buy:[a-z][a-z0-9_]{1,40}:(merchant|blacksmith|alchemist):[a-z][a-z0-9_]{1,40}$/;
export const receiptIdFor = (eventId, vendorId, itemId) => `vendor_buy:${eventId}:${vendorId}:${itemId}`;

// 구매 계획: 오늘 진열·레벨·재고·은화 검증, eventId 기반 내부 영수증 멱등(중복 청구 0),
// 같은 이벤트를 다른 상점/품목으로 재사용하면 거부, 장부 용량 선검사, 외부 receiptId 주입 거부.
export function planPurchase(raw) {
  const input = snap(raw); if (!isObj(input)) return { ok: false, reason: 'shape' };
  if (input.receiptId !== undefined) return { ok: false, reason: 'external-receipt' };
  const { vendorId, itemId, dayIndex, qty = 1, silver, stock, playerLevel = 1, reputation = 0, eventId, claimedReceiptIds = [] } = input;
  const vendor = vendorById(vendorId);
  if (!vendor || !isInt(dayIndex, 0, MAX_DAY) || !isInt(playerLevel, 1, 60) || !isId(eventId)) return { ok: false, reason: 'vendor-day-event' };
  const it = vendor.items.find(x => x.id === itemId);
  if (!it) return { ok: false, reason: 'unknown-item' };
  const silverCents = silverToCents(silver);
  if (!isInt(qty, 1, MAX_STOCK) || silverCents === null) return { ok: false, reason: 'qty-silver' };
  if (!reputationDiscountBp(reputation).ok) return { ok: false, reason: 'reputation' };
  if (!Array.isArray(claimedReceiptIds) || claimedReceiptIds.length > LEDGER_CAP) return { ok: false, reason: 'ledger' };
  const seen = new Set();
  for (const r of claimedReceiptIds) {
    if (typeof r !== 'string' || !r) return { ok: false, reason: 'ledger-entry' };
    if (r.startsWith('vendor_buy:') && !RECEIPT_RE.test(r)) return { ok: false, reason: 'ledger-forged' };
    if (seen.has(r)) return { ok: false, reason: 'ledger-duplicate' };
    seen.add(r);
  }
  const receiptId = receiptIdFor(eventId, vendorId, itemId);
  if (seen.has(receiptId)) return { ok: true, duplicate: true, charged: 0, qty: 0, receiptId,
    silverAfter: centsToSilver(silverCents), silverDisplayAfter: silverDisplay(silver) };
  if (claimedReceiptIds.some(r => r.startsWith(`vendor_buy:${eventId}:`))) return { ok: false, reason: 'event-reuse' };
  if (!inRotation(it, dayIndex)) return { ok: false, reason: 'not-in-rotation' };
  if (playerLevel < it.levelReq) return { ok: false, reason: 'level-gate' };
  let remaining = it.stockCap;
  if (stock !== undefined) {
    if (!isObj(stock)) return { ok: false, reason: 'stock' };
    for (const [k, v] of Object.entries(stock)) {
      const e = vendor.items.find(x => x.id === k);
      if (!e || !isInt(v, 0, e.stockCap)) return { ok: false, reason: 'stock-entry' };
    }
    remaining = stock[itemId] ?? 0;
  }
  if (qty > remaining) return { ok: false, reason: 'out-of-stock' };
  const q = quotePrice({ vendorId, itemId, dayIndex, reputation });
  const total = q.unitPrice * qty;
  if (!Number.isSafeInteger(total) || total * 100 > silverCents) return { ok: false, reason: 'insufficient-silver' };
  if (claimedReceiptIds.length >= LEDGER_CAP) return { ok: false, reason: 'save-capacity', charged: 0 };
  return { ok: true, duplicate: false, vendorId, itemId, qty, unitPrice: q.unitPrice, discountBp: q.discountBp,
    charged: total, silverAfter: centsToSilver(silverCents - total * 100),
    silverDisplayAfter: Math.floor((silverCents - total * 100) / 100),
    stockAfter: remaining - qty, receiptId,
    atomicSave: { fields: ['silver', 'inventory', 'vendorStock', 'claimedReceiptIds'], note: '청구·지급·재고·영수증 원자 저장' } };
}
