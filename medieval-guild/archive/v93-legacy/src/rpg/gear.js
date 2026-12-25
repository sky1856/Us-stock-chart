// RPG 장비 모듈 (뮤즈) — 순수 함수만. DOM·state·무작위 직접 호출 금지, 난수는 rng 인자.
// 수치는 테스트 가설: 입문(common) 장비는 기본 무역 순익 1회분(아르덴 보석 3단위 → 살트미어 ≈ 34.74 은화)의
// 1~2배(35~68 은화)로 맞췄다. 되팔기 가격은 항상 구매가보다 낮아 되팔기 무한 생성이 불가능하다.

export const STARTER_TRADE_NET = 34.74; // 기준: 아르덴→살트미어 보석 3단위 대로 순익

export const GEAR_SLOTS = Object.freeze(['weapon', 'armor', 'wagon', 'relic']);
export const GEAR_GRADES = Object.freeze(['common', 'fine', 'rare', 'relic']);

// effects: atk(공격) def(방어) cargo(적재) speed(도주/선공) luck(드롭) trust(신뢰 보정)
export const GEAR_ITEMS = Object.freeze([
  // 무기
  { id: 'w_rusty_sword', slot: 'weapon', grade: 'common', name: '녹슨 단검', price: 35, effects: { atk: 2 } },
  { id: 'w_guard_spear', slot: 'weapon', grade: 'common', name: '호위용 창', price: 55, effects: { atk: 3 } },
  { id: 'w_steel_blade', slot: 'weapon', grade: 'fine', name: '강철 장검', price: 180, effects: { atk: 5 } },
  { id: 'w_crossbow', slot: 'weapon', grade: 'fine', name: '길드 석궁', price: 240, effects: { atk: 6, speed: 1 } },
  { id: 'w_saltbrand', slot: 'weapon', grade: 'rare', name: '소금불꽃 검', price: 520, effects: { atk: 9, awe: 2 } },
  // 방어구
  { id: 'a_padded_coat', slot: 'armor', grade: 'common', name: '누비 외투', price: 35, effects: { def: 2 } },
  { id: 'a_leather_armor', slot: 'armor', grade: 'common', name: '가죽 갑옷', price: 60, effects: { def: 3 } },
  { id: 'a_chainmail', slot: 'armor', grade: 'fine', name: '사슬 갑옷', price: 210, effects: { def: 5 } },
  { id: 'a_plate_cuirass', slot: 'armor', grade: 'rare', name: '판금 흉갑', price: 480, effects: { def: 8, speed: -1 } },
  // 마차 파츠
  { id: 'c_oak_wheel', slot: 'wagon', grade: 'common', name: '참나무 바퀴', price: 40, effects: { speed: 1 } },
  { id: 'c_cargo_rack', slot: 'wagon', grade: 'common', name: '화물 선반', price: 65, effects: { cargo: 2 } },
  { id: 'c_iron_axle', slot: 'wagon', grade: 'fine', name: '철제 차축', price: 200, effects: { cargo: 2, speed: 1 } },
  { id: 'c_hidden_box', slot: 'wagon', grade: 'fine', name: '숨은 상자', price: 260, effects: { cargo: 1, luck: 1 } },
  { id: 'c_spring_carriage', slot: 'wagon', grade: 'rare', name: '판스프링 마차', price: 560, effects: { cargo: 4, speed: 2 } },
  // 유물
  { id: 'r_lucky_coin', slot: 'relic', grade: 'fine', name: '행운의 은화', price: 150, effects: { luck: 2 } },
  { id: 'r_whisper_earring', slot: 'relic', grade: 'rare', name: '소문 귀걸이', price: 420, effects: { luck: 2, trust: 2 } },
  { id: 'r_salt_crown_shard', slot: 'relic', grade: 'relic', name: '소금왕관 파편', price: 900, effects: { atk: 3, def: 3, luck: 3, awe: 5 } },
].map((it) => Object.freeze({ ...it, effects: Object.freeze({ ...it.effects }) })));

const BY_ID = new Map(GEAR_ITEMS.map((it) => [it.id, it]));
export function getGear(id) { return BY_ID.get(id) || null; }
export function gearBySlot(slot) { return GEAR_ITEMS.filter((it) => it.slot === slot); }

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// 상점 구매가: 도시 계수(0.8~1.3)와 신뢰 할인(최대 10%)만 반영. 최소 1 은화.
export function shopPrice(itemOrId, opts = {}) {
  const item = typeof itemOrId === 'string' ? getGear(itemOrId) : itemOrId;
  if (!item || !(item.price > 0)) return null;
  const cityCoef = clamp(num(opts.cityCoef, 1), 0.8, 1.3);
  const trustDiscount = clamp(num(opts.trust) / 1000, 0, 0.1); // 신뢰 100 → 10%
  return Math.max(1, Math.round(item.price * cityCoef * (1 - trustDiscount)));
}

// 되팔기 가격: 기준가의 40% 고정. 어떤 도시/신뢰 조합에서도 최저 구매가
// (기준가×0.8×0.9=0.72배)보다 낮으므로 사서 되팔아 은화를 만들 수 없다.
export const SELLBACK_RATIO = 0.4;
export function sellPrice(itemOrId) {
  const item = typeof itemOrId === 'string' ? getGear(itemOrId) : itemOrId;
  if (!item || !(item.price > 0)) return null;
  return Math.max(1, Math.floor(item.price * SELLBACK_RATIO));
}

// rng: () => [0,1) 함수 또는 { next() } 객체 (src/rng.js createRng 호환)
export function rngValue(rng) {
  const v = typeof rng === 'function' ? rng() : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}

const DROP_TABLE = Object.freeze({
  bandit: Object.freeze({ none: 0.55, common: 0.32, fine: 0.11, rare: 0.02, relic: 0 }),
  pirate: Object.freeze({ none: 0.45, common: 0.34, fine: 0.16, rare: 0.045, relic: 0.005 }),
  ruin: Object.freeze({ none: 0.35, common: 0.3, fine: 0.24, rare: 0.09, relic: 0.02 }),
});

// 드롭 판정: luck 1당 none 확률을 1%p씩 줄여 상위 등급으로 이동(상한 luck 10).
// 반환: { itemId|null, grade|null } — 인벤토리 반영은 통합 측 몫.
export function rollDrop(rng, opts = {}) {
  const table = DROP_TABLE[opts.source] || DROP_TABLE.bandit;
  const luck = clamp(Math.floor(num(opts.luck)), 0, 10);
  const none = Math.max(0.05, table.none - luck * 0.01);
  const freed = table.none - none;
  const weights = {
    none,
    common: table.common + freed * 0.5,
    fine: table.fine + freed * 0.3,
    rare: table.rare + freed * 0.15,
    relic: table.relic + freed * 0.05,
  };
  let roll = rngValue(rng);
  let grade = 'none';
  for (const g of ['none', 'common', 'fine', 'rare', 'relic']) {
    if (roll < weights[g]) { grade = g; break; }
    roll -= weights[g];
  }
  if (grade === 'none') return { itemId: null, grade: null };
  const pool = GEAR_ITEMS.filter((it) => it.grade === grade);
  if (!pool.length) return { itemId: null, grade: null };
  const idx = Math.min(pool.length - 1, Math.floor(rngValue(rng) * pool.length));
  return { itemId: pool[idx].id, grade };
}

// 장착 장비 합산 스탯. 슬롯 중복은 마지막 것만 유효(통합 측 스키마와 무관한 방어).
export function equipStats(equippedIds = []) {
  const stats = { atk: 0, def: 0, cargo: 0, speed: 0, luck: 0, trust: 0, awe: 0 };
  const seenSlot = new Set();
  for (const id of [...equippedIds].reverse()) {
    const item = getGear(id);
    if (!item || seenSlot.has(item.slot)) continue;
    seenSlot.add(item.slot);
    for (const [k, v] of Object.entries(item.effects)) stats[k] = (stats[k] || 0) + v;
  }
  return stats;
}
