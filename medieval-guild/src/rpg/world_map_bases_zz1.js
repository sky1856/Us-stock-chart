// ZZ1 월드맵/거점 데이터 팩 — 1~3막 거점 좌표·권장 레벨·이동 경로·즐겨찾기 메타
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});
export const MAP_BOUNDS = Object.freeze({ min: 0, max: 1000 });
export const MAX_FAVORITES = 5;
export const ACTS = Object.freeze([1, 2, 3]);
export const BASE_TYPES = Object.freeze(['town', 'camp', 'fortress', 'harbor', 'shrine', 'dungeon_gate']);
export const REGIONS = Object.freeze(['arden', 'bayrun_plains', 'harbor_fortress', 'snow_highland']);
export const SERVICES = Object.freeze(['inn', 'shop', 'blacksmith', 'warehouse', 'quest_board', 'shrine', 'ferry', 'stable']);
export const ROUTE_MODES = Object.freeze(['walk', 'carriage', 'ship', 'portal']);
export const ICON_KEYS = Object.freeze(['castle', 'village', 'camp', 'fort', 'anchor', 'shrine', 'gate', 'peak']);
export const PIN_COLORS = Object.freeze(['gold', 'silver', 'crimson', 'azure', 'emerald', 'violet']);
// 막 진입 정본 기록 (YY1/QQ3 공유 규격)
export const ACT_ENTRY_RECORDS = Object.freeze({
  1: null,
  2: 'boss_defeat:blood_lord',
  3: 'boss_defeat:fallen_archbishop',
});
export const START_BASE_ID = 'arden_castle_town';

const b = (id, nameKo, act, region, type, x, y, recMin, recMax, services, iconKey, pinColor, priority) =>
  Object.freeze({ id, nameKo, act, region, type, x, y, recLevelMin: recMin, recLevelMax: recMax,
    services: Object.freeze(services), favorite: Object.freeze({ iconKey, pinColor, priority }) });

export const BASES = Object.freeze([
  b('arden_castle_town', '아르덴 성마을', 1, 'arden', 'town', 320, 640, 1, 10, ['inn','shop','blacksmith','warehouse','quest_board','stable'], 'castle', 'gold', 100),
  b('arden_gate_camp', '아르덴 성문 야영지', 1, 'arden', 'camp', 300, 580, 3, 12, ['inn','stable'], 'camp', 'silver', 40),
  b('bayrun_village', '바이런 마을', 1, 'bayrun_plains', 'town', 430, 560, 5, 15, ['inn','shop','quest_board','stable'], 'village', 'emerald', 80),
  b('bayrun_windmill_camp', '풍차 언덕 야영지', 1, 'bayrun_plains', 'camp', 500, 500, 8, 18, ['inn'], 'camp', 'silver', 30),
  b('salt_road_shrine', '소금길 여신 성소', 1, 'bayrun_plains', 'shrine', 470, 620, 6, 16, ['shrine'], 'shrine', 'azure', 50),
  b('blood_keep_gate', '피의 성채 입구', 1, 'bayrun_plains', 'dungeon_gate', 580, 430, 12, 20, [], 'gate', 'crimson', 90),
  b('harbor_fortress_town', '항구 요새 마을', 2, 'harbor_fortress', 'harbor', 680, 660, 18, 28, ['inn','shop','blacksmith','warehouse','quest_board','ferry'], 'anchor', 'azure', 100),
  b('tide_market_camp', '조수 시장 야영지', 2, 'harbor_fortress', 'camp', 640, 600, 20, 30, ['shop','inn'], 'camp', 'silver', 40),
  b('deepsea_ruin_gate', '심해 유적 입구', 2, 'harbor_fortress', 'dungeon_gate', 760, 560, 24, 34, [], 'gate', 'violet', 85),
  b('pirate_cove_camp', '해적선 만 야영지', 2, 'harbor_fortress', 'camp', 800, 640, 26, 36, ['inn'], 'camp', 'silver', 35),
  b('archbishop_cathedral_gate', '대성당 입구', 2, 'harbor_fortress', 'dungeon_gate', 720, 470, 28, 38, ['shrine'], 'gate', 'crimson', 95),
  b('snow_foothill_camp', '설산 기슭 캠프', 3, 'snow_highland', 'camp', 360, 300, 30, 40, ['inn','shop','warehouse'], 'camp', 'azure', 90),
  b('frozen_ridge_camp', '얼어붙은 능선 야영지', 3, 'snow_highland', 'camp', 420, 230, 34, 44, ['inn'], 'camp', 'silver', 45),
  b('howling_pass_fort', '울부짖는 고개 요새', 3, 'snow_highland', 'fortress', 500, 180, 38, 48, ['inn','blacksmith','quest_board'], 'fort', 'silver', 80),
  b('glacier_shrine', '빙하 성소', 3, 'snow_highland', 'shrine', 570, 130, 42, 52, ['shrine'], 'shrine', 'azure', 60),
  b('abyss_peak_gate', '심연의 정상 입구', 3, 'snow_highland', 'dungeon_gate', 640, 80, 46, 60, [], 'peak', 'violet', 100),
]);

const r = (from, to, mode, minutes, minLevel) => Object.freeze({ from, to, mode, minutes, minLevel });
export const ROUTES = Object.freeze([
  r('arden_castle_town', 'arden_gate_camp', 'walk', 6, 1),
  r('arden_castle_town', 'bayrun_village', 'carriage', 18, 3),
  r('arden_gate_camp', 'bayrun_village', 'walk', 14, 3),
  r('bayrun_village', 'bayrun_windmill_camp', 'walk', 12, 6),
  r('bayrun_village', 'salt_road_shrine', 'walk', 10, 5),
  r('bayrun_windmill_camp', 'blood_keep_gate', 'walk', 16, 10),
  r('salt_road_shrine', 'blood_keep_gate', 'walk', 20, 10),
  r('bayrun_village', 'harbor_fortress_town', 'ship', 30, 15),
  r('harbor_fortress_town', 'tide_market_camp', 'walk', 8, 18),
  r('harbor_fortress_town', 'deepsea_ruin_gate', 'ship', 22, 22),
  r('deepsea_ruin_gate', 'pirate_cove_camp', 'ship', 14, 24),
  r('harbor_fortress_town', 'archbishop_cathedral_gate', 'walk', 18, 26),
  r('tide_market_camp', 'archbishop_cathedral_gate', 'walk', 16, 26),
  r('harbor_fortress_town', 'snow_foothill_camp', 'carriage', 40, 28),
  r('snow_foothill_camp', 'frozen_ridge_camp', 'walk', 18, 32),
  r('frozen_ridge_camp', 'howling_pass_fort', 'walk', 20, 36),
  r('howling_pass_fort', 'glacier_shrine', 'walk', 16, 40),
  r('glacier_shrine', 'abyss_peak_gate', 'walk', 18, 44),
  r('arden_castle_town', 'harbor_fortress_town', 'portal', 2, 20),
  r('harbor_fortress_town', 'snow_foothill_camp', 'portal', 2, 34),
]);

// ---- fail-closed descriptor snapshot (getter 미실행) ----
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (depth > 6) return { ok: false };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) return { ok: false }; // sparse/accessor 거부
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return s;
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false };
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return s;
    out[key] = s.value;
  }
  return { ok: true, value: out };
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isKo = (v) => typeof v === 'string' && v.length >= 2 && v.length <= 20 && /^[가-힣 ]+$/.test(v);
const isId = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]{2,40}$/.test(v);
const inList = (list, v) => typeof v === 'string' && list.includes(v);
const fail = (reason) => ({ ok: false, reason });

export function validateBase(input) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return fail('base_shape');
  const v = s.value;
  if (!isId(v.id) || !isKo(v.nameKo)) return fail('base_identity');
  if (!ACTS.includes(v.act) || !inList(REGIONS, v.region) || !inList(BASE_TYPES, v.type)) return fail('base_class');
  // 막-구역 대조
  const regionAct = { arden: 1, bayrun_plains: 1, harbor_fortress: 2, snow_highland: 3 };
  if (regionAct[v.region] !== v.act) return fail('base_region_act');
  if (!isInt(v.x, MAP_BOUNDS.min, MAP_BOUNDS.max) || !isInt(v.y, MAP_BOUNDS.min, MAP_BOUNDS.max)) return fail('base_coords');
  if (!isInt(v.recLevelMin, 1, 60) || !isInt(v.recLevelMax, 1, 60) || v.recLevelMin > v.recLevelMax) return fail('base_level');
  if (!Array.isArray(v.services) || v.services.length > SERVICES.length) return fail('base_services');
  const seen = new Set();
  for (const svc of v.services) {
    if (!inList(SERVICES, svc) || seen.has(svc)) return fail('base_services');
    seen.add(svc);
  }
  if (v.type === 'dungeon_gate' && v.services.some((x) => x === 'inn' || x === 'warehouse')) return fail('gate_services');
  if (v.type === 'harbor' && !v.services.includes('ferry')) return fail('harbor_ferry');
  const f = v.favorite;
  if (!f || typeof f !== 'object' || Array.isArray(f)) return fail('favorite_shape');
  if (!inList(ICON_KEYS, f.iconKey) || !inList(PIN_COLORS, f.pinColor) || !isInt(f.priority, 0, 100)) return fail('favorite_meta');
  return { ok: true, base: v };
}

export function validateRoute(input, baseIds) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return fail('route_shape');
  const v = s.value;
  if (!isId(v.from) || !isId(v.to) || v.from === v.to) return fail('route_endpoints');
  if (baseIds && (!baseIds.has(v.from) || !baseIds.has(v.to))) return fail('route_unknown_base');
  if (!inList(ROUTE_MODES, v.mode)) return fail('route_mode');
  if (!isInt(v.minutes, 1, 120) || !isInt(v.minLevel, 1, 60)) return fail('route_numbers');
  if (v.mode === 'portal' && v.minutes > 5) return fail('portal_minutes');
  return { ok: true, route: v };
}

export function validateCatalog(bases = BASES, routes = ROUTES) {
  const sb = snapshot(bases); const sr = snapshot(routes);
  if (!sb.ok || !sr.ok || !Array.isArray(sb.value) || !Array.isArray(sr.value)) return fail('catalog_shape');
  if (sb.value.length < 12 || sb.value.length > 64 || sr.value.length < 10 || sr.value.length > 128) return fail('catalog_size');
  const ids = new Set(); const names = new Set(); const coords = new Set();
  const byId = new Map();
  for (const base of sb.value) {
    const chk = validateBase(base);
    if (!chk.ok) return chk;
    if (ids.has(base.id) || names.has(base.nameKo)) return fail('base_duplicate');
    const ck = `${base.x},${base.y}`;
    if (coords.has(ck)) return fail('base_coord_duplicate');
    ids.add(base.id); names.add(base.nameKo); coords.add(ck); byId.set(base.id, base);
  }
  for (const act of ACTS) if (!sb.value.some((x) => x.act === act)) return fail('act_missing');
  if (!ids.has(START_BASE_ID)) return fail('start_missing');
  const routeKeys = new Set();
  for (const route of sr.value) {
    const chk = validateRoute(route, ids);
    if (!chk.ok) return chk;
    const key = [route.from, route.to].sort().join('|') + '|' + route.mode;
    if (routeKeys.has(key)) return fail('route_duplicate');
    routeKeys.add(key);
    // 막을 건너는 경로는 낮은 막→높은 막 방향의 게이트여야 하고 minLevel 하한
    const a = byId.get(route.from); const c = byId.get(route.to);
    if (Math.abs(a.act - c.act) > 1) return fail('route_act_skip');
    if (a.act !== c.act && route.minLevel < Math.min(a.recLevelMin, c.recLevelMin)) return fail('route_gate_level');
  }
  // 연결성: 시작 거점에서 전 거점 도달 가능 (레벨/기록 무시한 그래프)
  const adj = new Map([...ids].map((id) => [id, []]));
  for (const route of sr.value) { adj.get(route.from).push(route.to); adj.get(route.to).push(route.from); }
  const seen = new Set([START_BASE_ID]); const queue = [START_BASE_ID];
  while (queue.length) { const cur = queue.pop(); for (const n of adj.get(cur)) if (!seen.has(n)) { seen.add(n); queue.push(n); } }
  if (seen.size !== ids.size) return fail('catalog_disconnected');
  return { ok: true, baseCount: ids.size, routeCount: sr.value.length };
}

export function getBase(id) {
  if (!isId(id)) return null;
  return BASES.find((x) => x.id === id) ?? null;
}
export function listBases(filter = {}) {
  const s = snapshot(filter);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return [];
  const { act, type, region } = s.value;
  if (act !== undefined && !ACTS.includes(act)) return [];
  if (type !== undefined && !inList(BASE_TYPES, type)) return [];
  if (region !== undefined && !inList(REGIONS, region)) return [];
  return BASES.filter((x) => (act === undefined || x.act === act) &&
    (type === undefined || x.type === type) && (region === undefined || x.region === region))
    .slice().sort((a, c) => c.favorite.priority - a.favorite.priority || a.id.localeCompare(c.id));
}

// 최단 이동 계획: 레벨·막 진입 정본 기록·발견 여부 게이트. 미충족이면 경로 없음(대체 지급/이동 없음).
export function planRoute(input) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return fail('plan_shape');
  const { fromId, toId, level, records, discoveredIds } = s.value;
  const from = getBase(fromId); const to = getBase(toId);
  if (!from || !to) return fail('plan_unknown_base');
  if (!isInt(level, 1, 60)) return fail('plan_level');
  if (!Array.isArray(records) || records.some((x) => typeof x !== 'string')) return fail('plan_records');
  if (!Array.isArray(discoveredIds) || discoveredIds.some((x) => !isId(x))) return fail('plan_discovered');
  const discovered = new Set(discoveredIds);
  if (!discovered.has(fromId)) return fail('from_undiscovered');
  if (fromId === toId) return { ok: true, path: [fromId], totalMinutes: 0, modes: [] };
  const recordSet = new Set(records);
  const canEnter = (base) => {
    const need = ACT_ENTRY_RECORDS[base.act];
    return (!need || recordSet.has(need)) && level >= 1;
  };
  if (!canEnter(to)) return fail('act_record_missing');
  // Dijkstra (결정론: 동률 시 id 순)
  const dist = new Map([[fromId, 0]]); const prev = new Map(); const done = new Set();
  while (true) {
    let cur = null; let best = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && (d < best || (d === best && id < cur))) { cur = id; best = d; }
    if (cur === null) break;
    if (cur === toId) break;
    done.add(cur);
    for (const route of ROUTES) {
      let next = null;
      if (route.from === cur) next = route.to; else if (route.to === cur) next = route.from; else continue;
      if (level < route.minLevel) continue;
      const nextBase = getBase(next);
      if (!canEnter(nextBase)) continue;
      // 목적지 외 중간 거점은 발견돼 있어야 경유 가능
      if (next !== toId && !discovered.has(next)) continue;
      const nd = best + route.minutes;
      if (nd < (dist.get(next) ?? Infinity)) { dist.set(next, nd); prev.set(next, { from: cur, mode: route.mode }); }
    }
  }
  if (!dist.has(toId)) return fail('no_route');
  const path = [toId]; const modes = [];
  let cur = toId;
  while (cur !== fromId) { const p = prev.get(cur); if (!p) return fail('no_route'); modes.unshift(p.mode); cur = p.from; path.unshift(cur); }
  return { ok: true, path, totalMinutes: dist.get(toId), modes };
}

// 즐겨찾기 토글 계획: 발견한 거점만, 최대 5, 중복 없음. 저장은 호출측 원자 저장 규격.
export function planFavorite(input) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return fail('fav_shape');
  const { baseId, favoriteIds, discoveredIds } = s.value;
  if (!getBase(baseId)) return fail('fav_unknown_base');
  if (!Array.isArray(favoriteIds) || !Array.isArray(discoveredIds)) return fail('fav_lists');
  if (favoriteIds.some((x) => !getBase(x)) || discoveredIds.some((x) => !isId(x))) return fail('fav_lists');
  if (new Set(favoriteIds).size !== favoriteIds.length || favoriteIds.length > MAX_FAVORITES) return fail('fav_duplicate_or_over');
  if (!discoveredIds.includes(baseId)) return fail('fav_undiscovered');
  if (favoriteIds.includes(baseId)) {
    return { ok: true, action: 'remove', favoriteIds: favoriteIds.filter((x) => x !== baseId) };
  }
  if (favoriteIds.length >= MAX_FAVORITES) return fail('fav_full');
  const next = [...favoriteIds, baseId].sort((a, c) =>
    getBase(c).favorite.priority - getBase(a).favorite.priority || a.localeCompare(c));
  return { ok: true, action: 'add', favoriteIds: next };
}
