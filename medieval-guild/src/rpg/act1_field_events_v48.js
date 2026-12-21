// BBB3 · 1막 필드(피의 황무지·저주받은 숲) 돌발 이벤트 12종 로직/데이터
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·밸런스 미검증.
export const VERIFICATION_LEVELS = Object.freeze({
  DATA: 'data-module-only',
  INTEGRATION: 'main-integration-unverified',
  DEVICE: 'real-device-unverified',
});
export const ZONES = Object.freeze(['blood_wasteland', 'cursed_forest']);
export const EVENT_TYPES = Object.freeze(['ambush', 'caravan_guard', 'corrupted_altar', 'treasure_chest']);
const ENEMY_PACKS = Object.freeze([
  'blood_raider_pack', 'wasteland_hyena_pack', 'salt_cultist_pack',
  'forest_wraith_pack', 'thorn_wolf_pack', 'grave_robber_pack', 'none',
]);
const CAPS = Object.freeze({
  minLevel: 30, weight: 100, cooldownSec: 86400, durationSec: 1800,
  triggerRadiusM: 60, silver: 5000, xp: 5000, itemChancePct: 100,
});
const EVENT_KEYS = ['id','nameKo','descKo','zone','type','minLevel','weight','cooldownSec','durationSec','triggerRadiusM','enemyPack','silverMin','silverMax','xp','itemChancePct'];

function snap(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const own = Reflect.ownKeys(obj);
  if (own.length !== keys.length) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (!d || !('value' in d)) return null; // accessor(getter) 미실행 fail-closed
    out[k] = d.value;
  }
  return out;
}
function snapArray(arr, max) {
  if (!Array.isArray(arr) || arr.length > max) return null;
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const d = Object.getOwnPropertyDescriptor(arr, String(i));
    if (!d || !('value' in d)) return null; // sparse/accessor 거부
    out.push(d.value);
  }
  return out;
}
const isKo = (s, max) => typeof s === 'string' && s.length >= 1 && s.length <= max && /[가-힣]/.test(s) && !/[A-Za-z0-9]/.test(s);
const isInt = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;

export function validateEvent(input) {
  const e = snap(input, EVENT_KEYS);
  if (!e) return { ok: false, reason: 'shape' };
  if (typeof e.id !== 'string' || !/^[a-z][a-z0-9_]{2,47}$/.test(e.id)) return { ok: false, reason: 'id' };
  if (!isKo(e.nameKo, 24) || !isKo(e.descKo, 90)) return { ok: false, reason: 'ko' };
  if (!ZONES.includes(e.zone)) return { ok: false, reason: 'zone' };
  if (!EVENT_TYPES.includes(e.type)) return { ok: false, reason: 'type' };
  if (!ENEMY_PACKS.includes(e.enemyPack)) return { ok: false, reason: 'enemyPack' };
  // 보물 상자는 전투 없음, 나머지는 적 팩 필수
  if (e.type === 'treasure_chest' ? e.enemyPack !== 'none' : e.enemyPack === 'none') return { ok: false, reason: 'pack-type' };
  if (!isInt(e.minLevel, 1, CAPS.minLevel)) return { ok: false, reason: 'minLevel' };
  if (!isInt(e.weight, 1, CAPS.weight)) return { ok: false, reason: 'weight' };
  if (!isInt(e.cooldownSec, 60, CAPS.cooldownSec)) return { ok: false, reason: 'cooldownSec' };
  if (!isInt(e.durationSec, 30, CAPS.durationSec)) return { ok: false, reason: 'durationSec' };
  if (!isInt(e.triggerRadiusM, 3, CAPS.triggerRadiusM)) return { ok: false, reason: 'triggerRadiusM' };
  if (!isInt(e.silverMin, 0, CAPS.silver) || !isInt(e.silverMax, 0, CAPS.silver) || e.silverMin > e.silverMax) return { ok: false, reason: 'silver' };
  if (!isInt(e.xp, 0, CAPS.xp)) return { ok: false, reason: 'xp' };
  if (!isInt(e.itemChancePct, 0, CAPS.itemChancePct)) return { ok: false, reason: 'itemChancePct' };
  return { ok: true, event: Object.freeze({ ...e }) };
}

const RAW = [
  ['bw_ambush_raiders','핏빛 매복','황무지 바위 뒤에서 약탈자가 튀어나온다.','blood_wasteland','ambush',3,30,900,240,18,'blood_raider_pack',40,120,90,15],
  ['bw_ambush_hyenas','굶주린 하이에나 떼','피 냄새를 맡은 하이에나 떼가 몰려든다.','blood_wasteland','ambush',5,24,1200,240,20,'wasteland_hyena_pack',20,80,130,10],
  ['bw_caravan_salt','소금 상단 호위','소금 수레를 노리는 무리로부터 상단을 지킨다.','blood_wasteland','caravan_guard',6,18,3600,420,30,'blood_raider_pack',150,320,220,25],
  ['bw_altar_salt_cult','오염된 소금 제단','검게 굳은 소금 제단에서 광신도가 의식을 치른다.','blood_wasteland','corrupted_altar',9,14,7200,360,22,'salt_cultist_pack',120,300,340,40],
  ['bw_chest_buried','묻힌 보물 상자','모래에 반쯤 묻힌 낡은 상자가 반짝인다.','blood_wasteland','treasure_chest',4,16,5400,180,8,'none',80,260,60,55],
  ['bw_chest_caravan_wreck','부서진 수레의 궤짝','버려진 수레 아래 숨겨진 궤짝이 있다.','blood_wasteland','treasure_chest',7,12,7200,180,8,'none',140,380,90,65],
  ['cf_ambush_wolves','가시늑대 매복','안개 속에서 가시늑대가 사방을 에워싼다.','cursed_forest','ambush',8,28,900,240,18,'thorn_wolf_pack',30,100,240,15],
  ['cf_ambush_robbers','도굴꾼의 습격','무덤을 파던 도굴꾼이 목격자를 없애려 든다.','cursed_forest','ambush',10,22,1200,300,20,'grave_robber_pack',90,220,320,30],
  ['cf_caravan_herb','약초 상단 호위','약초 짐수레가 숲길을 무사히 지나도록 돕는다.','cursed_forest','caravan_guard',11,16,3600,480,30,'thorn_wolf_pack',180,380,420,30],
  ['cf_altar_wraith','저주받은 숲의 제단','원혼이 깃든 제단이 숲의 저주를 퍼뜨린다.','cursed_forest','corrupted_altar',13,12,7200,420,24,'forest_wraith_pack',160,400,560,50],
  ['cf_chest_hollow_tree','속 빈 고목의 상자','고목 구멍 속에 누군가 상자를 숨겨 두었다.','cursed_forest','treasure_chest',9,15,5400,180,8,'none',120,340,120,60],
  ['cf_chest_grave_offering','무덤 공물의 궤','이름 없는 무덤 앞 공물 궤가 열리길 기다린다.','cursed_forest','treasure_chest',12,11,9000,180,8,'none',200,520,160,70],
];
export const FIELD_EVENTS = Object.freeze(RAW.map((r) => {
  const v = validateEvent(Object.fromEntries(EVENT_KEYS.map((k, i) => [k, r[i]])));
  if (!v.ok) throw new Error('catalog invalid: ' + r[0]);
  return v.event;
}));

export function validateCatalog(input) {
  const arr = snapArray(input, 64);
  if (!arr || arr.length !== 12) return { ok: false, reason: 'count' };
  const ids = new Set(); const perZone = {}; const perType = {};
  for (const item of arr) {
    const v = validateEvent(item);
    if (!v.ok) return v;
    if (ids.has(v.event.id)) return { ok: false, reason: 'dup' };
    ids.add(v.event.id);
    perZone[v.event.zone] = (perZone[v.event.zone] || 0) + 1;
    perType[v.event.type] = (perType[v.event.type] || 0) + 1;
  }
  if (ZONES.some((z) => perZone[z] !== 6)) return { ok: false, reason: 'zone-balance' };
  const want = { ambush: 4, caravan_guard: 2, corrupted_altar: 2, treasure_chest: 4 };
  if (EVENT_TYPES.some((t) => perType[t] !== want[t])) return { ok: false, reason: 'type-balance' };
  return { ok: true, count: 12 };
}
export function getEvent(id) {
  return typeof id === 'string' ? FIELD_EVENTS.find((e) => e.id === id) || null : null;
}
export function listEvents(filter) {
  const f = filter === undefined ? {} : snap(filter, ['zone', 'type']);
  if (!f) return null;
  if (f.zone !== undefined && !ZONES.includes(f.zone)) return null;
  if (f.type !== undefined && !EVENT_TYPES.includes(f.type)) return null;
  return FIELD_EVENTS.filter((e) =>
    (f.zone === undefined || e.zone === f.zone) && (f.type === undefined || e.type === f.type));
}

// 스폰 추첨과 보상 추첨 분리: rngValue는 호출자가 주입(0<=x<1), 무효면 대체 지급 없음
export function planSpawn(input) {
  const s = snap(input, ['zone', 'level', 'rngValue', 'cooldownEventIds']);
  if (!s || !ZONES.includes(s.zone) || !isInt(s.level, 1, 99)) return { ok: false, reason: 'input' };
  if (typeof s.rngValue !== 'number' || !Number.isFinite(s.rngValue) || s.rngValue < 0 || s.rngValue >= 1) return { ok: false, reason: 'rng' };
  const cd = snapArray(s.cooldownEventIds, 64);
  if (!cd || cd.some((x) => typeof x !== 'string' || !getEvent(x))) return { ok: false, reason: 'cooldown' };
  if (new Set(cd).size !== cd.length) return { ok: false, reason: 'cooldown-dup' };
  const pool = FIELD_EVENTS.filter((e) => e.zone === s.zone && s.level >= e.minLevel && !cd.includes(e.id));
  if (!pool.length) return { ok: true, eventId: null, reason: 'empty-pool' };
  const total = pool.reduce((a, e) => a + e.weight, 0);
  let pick = s.rngValue * total;
  for (const e of pool) { pick -= e.weight; if (pick < 0) return { ok: true, eventId: e.id, poolSize: pool.length }; }
  return { ok: true, eventId: pool[pool.length - 1].id, poolSize: pool.length };
}

// 완료 정산: 영수증 1회 지급·중복 0, 보상+영수증 원자 저장 규격(호출자 책임 명시)
export function planResolve(input) {
  const s = snap(input, ['eventId', 'outcome', 'receiptId', 'claimedReceiptIds', 'rngValue']);
  if (!s) return { ok: false, reason: 'shape' };
  const e = getEvent(s.eventId);
  if (!e) return { ok: false, reason: 'event' };
  if (s.outcome !== 'success' && s.outcome !== 'fail') return { ok: false, reason: 'outcome' };
  if (typeof s.receiptId !== 'string' || !/^[A-Za-z0-9:_-]{4,80}$/.test(s.receiptId)) return { ok: false, reason: 'receipt' };
  const claimed = snapArray(s.claimedReceiptIds, 4096);
  if (!claimed || claimed.some((x) => typeof x !== 'string')) return { ok: false, reason: 'claimed' };
  if (typeof s.rngValue !== 'number' || !Number.isFinite(s.rngValue) || s.rngValue < 0 || s.rngValue >= 1) return { ok: false, reason: 'rng' };
  if (claimed.includes(s.receiptId)) {
    return { ok: true, duplicate: true, silver: 0, xp: 0, itemRollPct: null, receiptId: s.receiptId };
  }
  if (s.outcome === 'fail') {
    return { ok: true, duplicate: false, silver: 0, xp: 0, itemRollPct: null, receiptId: s.receiptId,
      saveAtomically: ['receiptId'], cooldownSec: e.cooldownSec };
  }
  const silver = e.silverMin + Math.floor(s.rngValue * (e.silverMax - e.silverMin + 1));
  return { ok: true, duplicate: false, silver, xp: e.xp,
    itemRollPct: e.itemChancePct, receiptId: s.receiptId,
    saveAtomically: ['silver', 'xp', 'item', 'receiptId'], cooldownSec: e.cooldownSec };
}
