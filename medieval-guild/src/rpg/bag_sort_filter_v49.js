// PPP2: 가방 등급순·전투력순·부위별 정렬/필터 + 신규 획득 NEW 배지 상태관리 순수 로직.
// 순수 ES 모듈: DOM/Math.random/시간/네트워크 없음. 입력 무변경, 출력은 동결된 정규화 복사본.
// 모든 입력은 descriptor 스냅샷으로 읽어 getter를 실행하지 않고, 이상 입력은 fail-closed(ok:false).
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'unverified', device: 'unverified' });
export const MAX_ITEMS = 500;
export const MAX_NEW = 500;
export const MAX_POWER = 10000000;
export const MAX_QTY = 9999;
export const MAX_ACQUIRED_AT = 4102444800000; // 2100-01-01 UTC ms 상한(거대수치 거부)

export const GRADES = Object.freeze([
  Object.freeze({ id: 'common', label: '일반', rank: 0 }),
  Object.freeze({ id: 'uncommon', label: '고급', rank: 1 }),
  Object.freeze({ id: 'rare', label: '희귀', rank: 2 }),
  Object.freeze({ id: 'epic', label: '영웅', rank: 3 }),
  Object.freeze({ id: 'legendary', label: '전설', rank: 4 }),
  Object.freeze({ id: 'mythic', label: '신화', rank: 5 }),
]);
export const CATEGORIES = Object.freeze([
  Object.freeze({ id: 'weapon', label: '무기', order: 0 }),
  Object.freeze({ id: 'armor', label: '갑옷', order: 1 }),
  Object.freeze({ id: 'accessory', label: '장신구', order: 2 }),
  Object.freeze({ id: 'consumable', label: '소모품', order: 3 }),
]);
export const SORT_MODES = Object.freeze(['grade', 'power', 'category', 'acquired']);
export const NEW_BADGE = 'NEW';

const GRADE_RANK = new Map(GRADES.map((g) => [g.id, g.rank]));
const CATEGORY_ORDER = new Map(CATEGORIES.map((c) => [c.id, c.order]));
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;
const ITEM_KEYS = new Set(['id', 'name', 'grade', 'power', 'category', 'qty', 'acquiredAt']);
const QUERY_KEYS = new Set(['sortBy', 'category', 'minGrade', 'onlyNew', 'newState']);
const STATE_KEYS = new Set(['newIds']);

// descriptor 스냅샷: getter 미실행, sparse/추가키/심볼키/프로토타입 오염 키 거부.
function snap(v) {
  if (v === null || typeof v !== 'object') return null;
  let d; try { d = Object.getOwnPropertyDescriptors(v); } catch { return null; }
  if (Array.isArray(v)) {
    if (v.length > 10000) return null;
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const desc = d[String(i)];
      if (!desc || !('value' in desc)) return null; // sparse 또는 accessor
      out.push(desc.value);
    }
    for (const k of Reflect.ownKeys(d)) {
      if (k === 'length') continue;
      if (typeof k !== 'string' || !/^(0|[1-9][0-9]*)$/.test(k) || Number(k) >= v.length) return null;
      if (!('value' in d[k])) return null;
    }
    return out;
  }
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const k of Reflect.ownKeys(d)) {
    if (typeof k !== 'string') return null;
    const desc = d[k];
    if (!('value' in desc)) return null; // getter/setter 거부(미실행)
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') return null;
    if (desc.enumerable) out[k] = desc.value;
  }
  return out;
}
function isInt(v, lo, hi) { return Number.isSafeInteger(v) && v >= lo && v <= hi; }
function isId(v) { return typeof v === 'string' && ID_RE.test(v); }
function fail(reason) { return Object.freeze({ ok: false, reason }); }
function freezeList(list) { return Object.freeze(list.map((x) => Object.freeze(x))); }

// 아이템 1개 검증+정규화. 알 수 없는 키/타입/범위 밖 수치는 전부 거부.
function normItem(raw) {
  const o = snap(raw);
  if (!o || Array.isArray(o)) return null;
  for (const k of Object.keys(o)) if (!ITEM_KEYS.has(k)) return null;
  if (!isId(o.id)) return null;
  if (!GRADE_RANK.has(o.grade)) return null;
  if (!CATEGORY_ORDER.has(o.category)) return null;
  if (!isInt(o.power, 0, MAX_POWER)) return null;
  const qty = o.qty === undefined ? 1 : o.qty;
  if (!isInt(qty, 1, MAX_QTY)) return null;
  const acquiredAt = o.acquiredAt === undefined ? 0 : o.acquiredAt;
  if (!isInt(acquiredAt, 0, MAX_ACQUIRED_AT)) return null;
  let name = null;
  if (o.name !== undefined) {
    if (typeof o.name !== 'string' || o.name.length < 1 || o.name.length > 64) return null;
    name = o.name;
  }
  return { id: o.id, name, grade: o.grade, gradeRank: GRADE_RANK.get(o.grade), power: o.power, category: o.category, qty, acquiredAt };
}
// 가방 전체 검증: 배열·상한·중복 id 거부.
function normBag(items) {
  const arr = snap(items);
  if (!arr || !Array.isArray(arr) || arr.length > MAX_ITEMS) return null;
  const seen = new Set();
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const it = normItem(arr[i]);
    if (!it || seen.has(it.id)) return null;
    seen.add(it.id);
    out.push({ ...it, index: i });
  }
  return out;
}
// NEW 상태 검증: {newIds:[id...]} 중복·상한 거부.
function normState(state) {
  if (state === undefined) return [];
  const o = snap(state);
  if (!o || Array.isArray(o)) return null;
  for (const k of Object.keys(o)) if (!STATE_KEYS.has(k)) return null;
  const arr = snap(o.newIds);
  if (!arr || !Array.isArray(arr) || arr.length > MAX_NEW) return null;
  const seen = new Set();
  for (const id of arr) {
    if (!isId(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return arr.slice();
}
function normIdList(ids) {
  const arr = snap(ids);
  if (!arr || !Array.isArray(arr) || arr.length > MAX_NEW) return null;
  for (const id of arr) if (!isId(id)) return null;
  return arr.slice();
}
function stateOut(newIds) {
  return Object.freeze({ ok: true, state: Object.freeze({ newIds: Object.freeze(newIds.slice()) }), count: newIds.length });
}

// 결정론 비교기: 모드별 1차 키 → 등급/전투력/부위/획득시각 → id 사전순 → 원본 인덱스.
function comparator(sortBy) {
  const byGrade = (a, b) => b.gradeRank - a.gradeRank;
  const byPower = (a, b) => b.power - a.power;
  const byCategory = (a, b) => CATEGORY_ORDER.get(a.category) - CATEGORY_ORDER.get(b.category);
  const byAcquired = (a, b) => (a.acquiredAt === b.acquiredAt ? 0 : (a.acquiredAt > b.acquiredAt ? -1 : 1));
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const chains = {
    grade: [byGrade, byPower, byCategory, byAcquired, byId],
    power: [byPower, byGrade, byCategory, byAcquired, byId],
    category: [byCategory, byGrade, byPower, byAcquired, byId],
    acquired: [byAcquired, byGrade, byPower, byCategory, byId],
  };
  const chain = chains[sortBy];
  return (a, b) => {
    for (const f of chain) { const r = f(a, b); if (r !== 0) return r; }
    return a.index - b.index;
  };
}
function decorate(it, newSet) {
  const isNew = newSet.has(it.id);
  return {
    id: it.id, name: it.name, grade: it.grade, gradeRank: it.gradeRank,
    power: it.power, category: it.category, qty: it.qty, acquiredAt: it.acquiredAt,
    isNew, badge: isNew ? NEW_BADGE : null,
  };
}

// 통합 조회: 필터(부위/최소등급/NEW만) 후 정렬. query 생략 시 등급순 전체.
export function queryBag(items, query) {
  const bag = normBag(items);
  if (!bag) return fail('invalid-items');
  let q = {};
  if (query !== undefined) {
    q = snap(query);
    if (!q || Array.isArray(q)) return fail('invalid-query');
    for (const k of Object.keys(q)) if (!QUERY_KEYS.has(k)) return fail('invalid-query');
  }
  const sortBy = q.sortBy === undefined ? 'grade' : q.sortBy;
  if (!SORT_MODES.includes(sortBy)) return fail('invalid-sort');
  const category = q.category === undefined ? 'all' : q.category;
  if (category !== 'all' && !CATEGORY_ORDER.has(category)) return fail('invalid-category');
  let minRank = 0;
  if (q.minGrade !== undefined) {
    if (!GRADE_RANK.has(q.minGrade)) return fail('invalid-grade');
    minRank = GRADE_RANK.get(q.minGrade);
  }
  const onlyNew = q.onlyNew === undefined ? false : q.onlyNew;
  if (typeof onlyNew !== 'boolean') return fail('invalid-query');
  const newIds = normState(q.newState);
  if (!newIds) return fail('invalid-state');
  const newSet = new Set(newIds);
  const picked = bag.filter((it) =>
    (category === 'all' || it.category === category) &&
    it.gradeRank >= minRank &&
    (!onlyNew || newSet.has(it.id)));
  picked.sort(comparator(sortBy));
  const out = freezeList(picked.map((it) => decorate(it, newSet)));
  return Object.freeze({
    ok: true, sortBy, category, total: bag.length, count: out.length,
    newCount: bag.reduce((n, it) => n + (newSet.has(it.id) ? 1 : 0), 0),
    items: out, ids: Object.freeze(out.map((it) => it.id)),
  });
}
export function sortBag(items, sortBy = 'grade', newState) {
  return queryBag(items, { sortBy, newState });
}
export function filterBag(items, filter) {
  const f = filter === undefined ? {} : snap(filter);
  if (!f || Array.isArray(f)) return fail('invalid-query');
  for (const k of Object.keys(f)) if (!QUERY_KEYS.has(k) || k === 'sortBy') return fail('invalid-query');
  // 필터 전용: 원본 순서 유지(acquired 정렬이 아닌 입력 순서 복원을 위해 index 정렬)
  const bag = normBag(items);
  if (!bag) return fail('invalid-items');
  const category = f.category === undefined ? 'all' : f.category;
  if (category !== 'all' && !CATEGORY_ORDER.has(category)) return fail('invalid-category');
  let minRank = 0;
  if (f.minGrade !== undefined) {
    if (!GRADE_RANK.has(f.minGrade)) return fail('invalid-grade');
    minRank = GRADE_RANK.get(f.minGrade);
  }
  const onlyNew = f.onlyNew === undefined ? false : f.onlyNew;
  if (typeof onlyNew !== 'boolean') return fail('invalid-query');
  const newIds = normState(f.newState);
  if (!newIds) return fail('invalid-state');
  const newSet = new Set(newIds);
  const picked = bag.filter((it) =>
    (category === 'all' || it.category === category) &&
    it.gradeRank >= minRank &&
    (!onlyNew || newSet.has(it.id)));
  const out = freezeList(picked.map((it) => decorate(it, newSet)));
  return Object.freeze({ ok: true, category, total: bag.length, count: out.length, items: out, ids: Object.freeze(out.map((it) => it.id)) });
}
// 부위별 개수 요약(필터 탭 배지용).
export function categoryCounts(items, newState) {
  const bag = normBag(items);
  if (!bag) return fail('invalid-items');
  const newIds = normState(newState);
  if (!newIds) return fail('invalid-state');
  const newSet = new Set(newIds);
  const counts = {};
  for (const c of CATEGORIES) counts[c.id] = 0;
  let newTotal = 0;
  for (const it of bag) { counts[it.category]++; if (newSet.has(it.id)) newTotal++; }
  return Object.freeze({ ok: true, total: bag.length, newCount: newTotal, counts: Object.freeze(counts) });
}

// ---- NEW 배지 상태관리 (불변: 항상 새 상태 반환) ----
export function createNewState() { return stateOut([]); }
export function markNew(state, ids) {
  const cur = normState(state);
  if (!cur) return fail('invalid-state');
  const add = normIdList(ids);
  if (!add) return fail('invalid-ids');
  const set = new Set(cur);
  const next = cur.slice();
  for (const id of add) if (!set.has(id)) { set.add(id); next.push(id); }
  if (next.length > MAX_NEW) return fail('new-capacity');
  return stateOut(next);
}
export function markSeen(state, ids) {
  const cur = normState(state);
  if (!cur) return fail('invalid-state');
  const rm = normIdList(ids);
  if (!rm) return fail('invalid-ids');
  const rmSet = new Set(rm);
  return stateOut(cur.filter((id) => !rmSet.has(id)));
}
export function markAllSeen(state) {
  const cur = normState(state);
  if (!cur) return fail('invalid-state');
  return stateOut([]);
}
// 가방에 없는 id(판매/분해/소모됨)를 NEW 상태에서 제거.
export function pruneNew(state, items) {
  const cur = normState(state);
  if (!cur) return fail('invalid-state');
  const bag = normBag(items);
  if (!bag) return fail('invalid-items');
  const alive = new Set(bag.map((it) => it.id));
  return stateOut(cur.filter((id) => alive.has(id)));
}
export function isNew(state, id) {
  const cur = normState(state);
  if (!cur || !isId(id)) return fail('invalid-state');
  return Object.freeze({ ok: true, id, isNew: cur.includes(id), badge: cur.includes(id) ? NEW_BADGE : null });
}
export function countNew(state, items) {
  const cur = normState(state);
  if (!cur) return fail('invalid-state');
  if (items === undefined) return Object.freeze({ ok: true, count: cur.length });
  const bag = normBag(items);
  if (!bag) return fail('invalid-items');
  const alive = new Set(bag.map((it) => it.id));
  return Object.freeze({ ok: true, count: cur.filter((id) => alive.has(id)).length, stale: cur.filter((id) => !alive.has(id)).length });
}
export function validateCatalog() {
  return GRADES.length === 6 && CATEGORIES.length === 4 &&
    GRADES.every((g, i) => g.rank === i && /[가-힣]/.test(g.label)) &&
    CATEGORIES.every((c, i) => c.order === i && /[가-힣]/.test(c.label)) &&
    SORT_MODES.length === 4;
}
