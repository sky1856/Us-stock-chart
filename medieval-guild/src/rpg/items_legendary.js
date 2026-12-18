// 전설 아이템 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지.
// 등급 5단계 / 부위 7종 / 랜덤 접사 / 세트 효과(2·4) / 보석 소켓(1~2).
// RNG는 함수형 (()=>0..1) 과 엔진형 ({next()}) 양쪽을 모두 받는다.
// 수치는 테스트 가설이며 닷 밸런스 기준표 확정 시 조정한다.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;

// RNG 한 번 뽑기. 함수형/엔진형({next()}) 양쪽 호환. 잘못된 RNG는 0으로 고정(결정적).
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}
// 시드 RNG (src/rng.js와 같은 mulberry32 계열). 같은 시드 → 같은 수열 → 같은 옵션 재현.
export function createRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return {
    state() { return s >>> 0; },
    restore(v) { s = (v >>> 0) || 0x9e3779b9; },
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

// 합산 상한: 쿨감/흡혈/치명타는 장비·접사·보석·세트를 모두 합쳐도 이 값을 넘지 않는다.
export const STAT_CAPS = Object.freeze({
  crit: 0.75, cooldownReduction: 0.40, lifesteal: 0.25,
});
export const STAT_KEYS = Object.freeze([
  'atk', 'def', 'hp', 'mp', 'speed', 'crit', 'critDmg',
  'cooldownReduction', 'lifesteal', 'goldFind', 'luck',
]);

// 등급 5단계. affixCount=접사 개수, statMult=기본 스탯 배율, weight=기본 드랍 가중치,
// twoSocketChance=소켓 2개 확률(템플릿 maxSockets가 2일 때만 적용).
export const RARITIES = Object.freeze([
  { id: 'common', name: '일반', color: '#b8b8b8', affixCount: 1, statMult: 1.0, weight: 55, twoSocketChance: 0.10 },
  { id: 'magic', name: '마법', color: '#4da3ff', affixCount: 2, statMult: 1.15, weight: 27, twoSocketChance: 0.25 },
  { id: 'rare', name: '희귀', color: '#ffd94d', affixCount: 3, statMult: 1.35, weight: 12, twoSocketChance: 0.45 },
  { id: 'epic', name: '영웅', color: '#c05cff', affixCount: 4, statMult: 1.6, weight: 5, twoSocketChance: 0.65 },
  { id: 'legendary', name: '전설', color: '#ff8c2e', affixCount: 5, statMult: 2.0, weight: 1, twoSocketChance: 0.85 },
].map(Object.freeze));
const RARITY_BY = new Map(RARITIES.map((r) => [r.id, r]));
export const getRarity = (id) => RARITY_BY.get(id) || null;

// 부위 7종.
export const SLOTS = Object.freeze([
  { id: 'weapon', name: '무기' }, { id: 'helm', name: '투구' },
  { id: 'armor', name: '갑옷' }, { id: 'gloves', name: '장갑' },
  { id: 'boots', name: '장화' }, { id: 'amulet', name: '목걸이' },
  { id: 'ring', name: '반지' },
].map(Object.freeze));
const SLOT_IDS = new Set(SLOTS.map((s) => s.id));
export const isSlot = (id) => SLOT_IDS.has(id);

// 세트 효과: 같은 세트를 서로 다른 부위로 2개/4개 착용 시 발동.
// 같은 장비 중복 참조·같은 부위 중복은 개수를 늘리지 않는다(countSetPieces 참조).
export const SETS = Object.freeze([
  {
    id: 'ash_warden', name: '잿빛 수호자',
    bonus2: { def: 8, hp: 40 }, bonus4: { def: 14, hp: 90, cooldownReduction: 0.08 },
    desc2: '방어 +8, 체력 +40', desc4: '방어 +14, 체력 +90, 쿨타임 감소 +8%',
  },
  {
    id: 'abyss_merchant', name: '심연의 상인',
    bonus2: { goldFind: 0.15, luck: 5 }, bonus4: { goldFind: 0.30, luck: 12, lifesteal: 0.05 },
    desc2: '골드 획득 +15%, 행운 +5', desc4: '골드 획득 +30%, 행운 +12, 흡혈 +5%',
  },
  {
    id: 'salt_wind', name: '소금바람',
    bonus2: { speed: 3, crit: 0.04 }, bonus4: { speed: 6, crit: 0.08, critDmg: 0.25 },
    desc2: '속도 +3, 치명타 +4%', desc4: '속도 +6, 치명타 +8%, 치명타 피해 +25%',
  },
].map((s) => Object.freeze({ ...s, bonus2: Object.freeze(s.bonus2), bonus4: Object.freeze(s.bonus4) })));
const SET_BY = new Map(SETS.map((s) => [s.id, s]));
export const getSet = (id) => SET_BY.get(id) || null;

// 아이템 템플릿 28종 (부위당 4종). base=기본 스탯, maxSockets=1~2.
const T = (id, name, slot, rarity, base, maxSockets, setId = null) =>
  Object.freeze({ id, name, slot, rarity, base: Object.freeze(base), maxSockets, setId });
export const ITEM_TEMPLATES = Object.freeze([
  // 무기
  T('rusty_sword', '녹슨 검', 'weapon', 'common', { atk: 6 }, 1),
  T('salt_cutlass', '소금바람 커틀러스', 'weapon', 'rare', { atk: 14, speed: 1 }, 2, 'salt_wind'),
  T('abyss_ledger_blade', '심연 장부검', 'weapon', 'epic', { atk: 20, goldFind: 0.05 }, 2, 'abyss_merchant'),
  T('ashfall_greatsword', '재낙하 대검', 'weapon', 'legendary', { atk: 30, critDmg: 0.20 }, 2),
  // 투구
  T('cloth_hood', '천 후드', 'helm', 'common', { def: 2, hp: 10 }, 1),
  T('ash_warden_helm', '잿빛 수호자 투구', 'helm', 'rare', { def: 7, hp: 35 }, 2, 'ash_warden'),
  T('seer_circlet', '예언자의 서클릿', 'helm', 'epic', { def: 6, mp: 40, cooldownReduction: 0.05 }, 2),
  T('crown_of_embers', '잔불의 왕관', 'helm', 'legendary', { def: 10, hp: 60, mp: 30 }, 2),
  // 갑옷
  T('patched_leather', '기운 가죽갑옷', 'armor', 'common', { def: 5, hp: 20 }, 1),
  T('ash_warden_plate', '잿빛 수호자 흉갑', 'armor', 'rare', { def: 14, hp: 70 }, 2, 'ash_warden'),
  T('merchant_silk_robe', '상인의 비단로브', 'armor', 'magic', { def: 7, mp: 35, luck: 3 }, 1),
  T('abyss_scale_mail', '심연 비늘갑옷', 'armor', 'legendary', { def: 22, hp: 110, lifesteal: 0.04 }, 2),
  // 장갑
  T('worn_gloves', '닳은 장갑', 'gloves', 'common', { def: 2, atk: 1 }, 1),
  T('ash_warden_gauntlets', '잿빛 수호자 건틀릿', 'gloves', 'rare', { def: 6, atk: 3 }, 2, 'ash_warden'),
  T('abyss_merchant_gloves', '심연 상인의 장갑', 'gloves', 'epic', { atk: 6, goldFind: 0.06, luck: 4 }, 2, 'abyss_merchant'),
  T('duelist_gloves', '결투가의 장갑', 'gloves', 'magic', { atk: 4, crit: 0.03 }, 1),
  // 장화
  T('muddy_boots', '진흙 장화', 'boots', 'common', { def: 2, speed: 1 }, 1),
  T('ash_warden_greaves', '잿빛 수호자 각반', 'boots', 'rare', { def: 6, hp: 30, speed: 1 }, 2, 'ash_warden'),
  T('salt_wind_boots', '소금바람 장화', 'boots', 'epic', { def: 5, speed: 4 }, 2, 'salt_wind'),
  T('phantom_treads', '환영의 발걸음', 'boots', 'legendary', { def: 8, speed: 6, crit: 0.05 }, 2),
  // 목걸이
  T('wooden_pendant', '나무 펜던트', 'amulet', 'common', { hp: 15 }, 1),
  T('abyss_merchant_amulet', '심연 상인의 목걸이', 'amulet', 'epic', { mp: 30, goldFind: 0.08 }, 2, 'abyss_merchant'),
  T('salt_wind_amulet', '소금바람 목걸이', 'amulet', 'rare', { speed: 2, crit: 0.03 }, 2, 'salt_wind'),
  T('heart_of_the_guild', '길드의 심장', 'amulet', 'legendary', { hp: 80, mp: 50, cooldownReduction: 0.06 }, 2),
  // 반지
  T('copper_ring', '구리 반지', 'ring', 'common', { atk: 1 }, 1),
  T('abyss_merchant_ring', '심연 상인의 반지', 'ring', 'rare', { goldFind: 0.07, luck: 5 }, 2, 'abyss_merchant'),
  T('salt_wind_ring', '소금바람 반지', 'ring', 'magic', { speed: 2, crit: 0.02 }, 1, 'salt_wind'),
  T('ring_of_the_deep', '심해의 반지', 'ring', 'legendary', { atk: 8, lifesteal: 0.06, critDmg: 0.15 }, 2),
]);
const TEMPLATE_BY = new Map(ITEM_TEMPLATES.map((t) => [t.id, t]));
export const getTemplate = (id) => TEMPLATE_BY.get(id) || null;

// 보석: 소켓에 장착하면 stats를 더한다. 추출하면 그대로 돌아온다(누적 없음).
export const GEMS = Object.freeze([
  { id: 'ruby', name: '루비', stats: { atk: 4 } },
  { id: 'sapphire', name: '사파이어', stats: { mp: 25, cooldownReduction: 0.03 } },
  { id: 'emerald', name: '에메랄드', stats: { lifesteal: 0.03, hp: 20 } },
  { id: 'topaz', name: '토파즈', stats: { goldFind: 0.06, luck: 3 } },
  { id: 'amethyst', name: '자수정', stats: { crit: 0.03, critDmg: 0.10 } },
  { id: 'diamond', name: '다이아몬드', stats: { def: 5, hp: 30 } },
].map((g) => Object.freeze({ ...g, stats: Object.freeze(g.stats) })));
const GEM_BY = new Map(GEMS.map((g) => [g.id, g]));
export const getGem = (id) => GEM_BY.get(id) || null;

// 접사 풀: prefix/suffix, 스탯 범위 [min,max]. 한 아이템 안에서는 같은 스탯 접사를
// 중복으로 뽑지 않는다(접사끼리 무한 합산 방지). 값은 등급 배율로 스케일된다.
const A = (id, kind, label, stat, min, max) => Object.freeze({ id, kind, label, stat, min, max });
export const AFFIXES = Object.freeze([
  A('sharp', 'prefix', '날카로운', 'atk', 2, 6),
  A('sturdy', 'prefix', '튼튼한', 'def', 2, 5),
  A('vital', 'prefix', '활력의', 'hp', 15, 45),
  A('arcane', 'prefix', '비전의', 'mp', 12, 35),
  A('swift', 'prefix', '신속한', 'speed', 1, 3),
  A('deadly', 'prefix', '치명적인', 'crit', 0.02, 0.06),
  A('greedy', 'prefix', '탐욕스러운', 'goldFind', 0.03, 0.10),
  A('lucky', 'prefix', '행운의', 'luck', 2, 7),
  A('of_the_bear', 'suffix', '곰의', 'hp', 20, 50),
  A('of_focus', 'suffix', '집중의', 'cooldownReduction', 0.02, 0.07),
  A('of_leeching', 'suffix', '흡혈의', 'lifesteal', 0.01, 0.05),
  A('of_ruin', 'suffix', '파멸의', 'critDmg', 0.08, 0.22),
  A('of_power', 'suffix', '힘의', 'atk', 3, 8),
  A('of_warding', 'suffix', '수호의', 'def', 3, 7),
  A('of_winds', 'suffix', '바람의', 'speed', 1, 4),
  A('of_fortune', 'suffix', '재물의', 'goldFind', 0.04, 0.12),
]);
const AFFIX_BY = new Map(AFFIXES.map((a) => [a.id, a]));
export const getAffix = (id) => AFFIX_BY.get(id) || null;

// 등급 뽑기. luck(행운)은 상위 등급 가중치를 살짝 올린다.
export function rollRarity(rng, luck = 0) {
  const bonus = clamp(num(luck), 0, 100) / 100;
  const weights = RARITIES.map((r, i) => r.weight * (1 + bonus * i * 0.5));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = drawRng(rng) * total;
  for (let i = 0; i < RARITIES.length; i++) {
    roll -= weights[i];
    if (roll < 0) return RARITIES[i].id;
  }
  return RARITIES[RARITIES.length - 1].id;
}

// 접사 생성기: 등급만큼, 스탯 중복 없이 뽑는다. 같은 시드 RNG → 같은 접사/수치 재현.
export function rollAffixes(rng, rarityId) {
  const rarity = getRarity(rarityId) || RARITIES[0];
  const pool = [...AFFIXES];
  const usedStats = new Set();
  const out = [];
  while (out.length < rarity.affixCount && pool.length > 0) {
    const idx = Math.floor(drawRng(rng) * pool.length);
    const [affix] = pool.splice(idx, 1);
    if (usedStats.has(affix.stat)) continue; // 같은 스탯 접사 중복 금지
    usedStats.add(affix.stat);
    const raw = affix.min + drawRng(rng) * (affix.max - affix.min);
    const scaled = raw * rarity.statMult;
    const value = affix.max < 1 ? round4(scaled) : Math.max(1, Math.round(scaled));
    out.push(Object.freeze({ affixId: affix.id, kind: affix.kind, label: affix.label, stat: affix.stat, value }));
  }
  return out;
}

// 고유 드롭 ID: 본체가 저장 상태의 단조 증가 카운터로 만든다.
// 카운터는 드롭 확정과 같은 저장 트랜잭션에서 증가시켜 재접속 후에도 재사용하지 않는다.
export function makeDropId(saveId, counter) {
  const sid = typeof saveId === 'string' || typeof saveId === 'number' ? String(saveId) : '';
  if (!/^[A-Za-z0-9_-]+$/.test(sid)) return null;
  if (!Number.isSafeInteger(counter) || counter < 0) return null;
  return `drop_${sid}_${counter}`;
}
const validDropId = (v) => (typeof v === 'string' && v.length > 0 ? v : null);

// 아이템 생성: {uid, contentKey, templateId, name, slot, rarity, level, setId, base, affixes, sockets}
// opts: {templateId} 또는 {slot, rarity} 필터, {level=1, dropId} (uid는 dropId 별칭).
// uid는 개별 드롭 식별자라 옵션 조합으로 만들지 않는다: dropId 미지정 시 uid=null,
// 옵션 조합 지문은 contentKey에만 남긴다(같은 시드 → 같은 contentKey·옵션 재현).
// 닷 기준(7833239914): uid:null은 미리보기·테스트 전용이다. 본체에서 지급·장착·
// 분해·저장하는 아이템은 고유 ID가 필수이며, 아래 grantItem/equipItem/dismantleItem/
// validatePersistableItems와 보석 인벤토리 트랜잭션이 uid:null을 거부한다.
export function generateItem(rng, opts = {}) {
  let template = opts.templateId ? getTemplate(opts.templateId) : null;
  if (!template) {
    let pool = ITEM_TEMPLATES.filter((t) =>
      (!opts.slot || t.slot === opts.slot) && (!opts.rarity || t.rarity === opts.rarity));
    if (pool.length === 0) pool = [...ITEM_TEMPLATES];
    template = pool[Math.floor(drawRng(rng) * pool.length)];
  }
  const rarity = getRarity(opts.rarity) || getRarity(template.rarity) || RARITIES[0];
  const level = clamp(Math.floor(num(opts.level, 1)), 1, 99);
  const levelMult = 1 + (level - 1) * 0.06;
  const base = {};
  for (const [k, v] of Object.entries(template.base)) {
    const scaled = v * rarity.statMult * levelMult;
    base[k] = Math.abs(v) < 1 ? round4(scaled) : Math.max(1, Math.round(scaled));
  }
  const affixes = rollAffixes(rng, rarity.id);
  // 소켓 1~2개: 기본 1개, 템플릿이 허용하고 등급 확률을 통과하면 2개.
  const socketCount = template.maxSockets >= 2 && drawRng(rng) < rarity.twoSocketChance ? 2 : 1;
  const prefix = affixes.find((a) => a.kind === 'prefix');
  const suffix = affixes.find((a) => a.kind === 'suffix');
  const name = `${prefix ? prefix.label + ' ' : ''}${template.name}${suffix ? ' ' + suffix.label : ''}`;
  const contentKey = `itm_${template.id}_${rarity.id}_lv${level}_` +
    affixes.map((a) => `${a.affixId}${a.value}`).join('-') + `_s${socketCount}`;
  const uid = validDropId(opts.dropId) || validDropId(opts.uid);
  return Object.freeze({
    uid, contentKey, templateId: template.id, name, slot: template.slot, rarity: rarity.id,
    level, setId: template.setId, base: Object.freeze(base),
    affixes: Object.freeze(affixes), sockets: Object.freeze(Array(socketCount).fill(null)),
  });
}

// 스탯 합산 + 상한 적용. 쿨감/흡혈/치명타는 여기서 반드시 캡을 씌운다.
export function applyCaps(stats) {
  const out = { ...stats };
  for (const [k, cap] of Object.entries(STAT_CAPS)) {
    if (typeof out[k] === 'number') out[k] = round4(clamp(out[k], 0, cap));
  }
  return out;
}
function addInto(out, stats) {
  if (!stats) return;
  for (const [k, v] of Object.entries(stats)) {
    if (STAT_KEYS.includes(k) && Number.isFinite(v)) out[k] = round4((out[k] || 0) + v);
  }
}

// 장비 1개의 총 스탯 = 기본 + 접사 + 장착 보석. 현재 소켓 상태만 보므로
// 장착/추출을 반복해도 스탯이 누적되지 않는다.
export function itemStats(item) {
  if (!item) return {};
  const out = {};
  addInto(out, item.base);
  for (const a of item.affixes || []) addInto(out, { [a.stat]: a.value });
  for (const gemId of item.sockets || []) {
    const gem = gemId ? getGem(gemId) : null;
    if (gem) addInto(out, gem.stats);
  }
  return applyCaps(out);
}

// 같은 장비 중복 제거: 같은 참조이거나 같은 uid면 하나로 센다.
function dedupeItems(items) {
  const seenRefs = new Set();
  const seenUids = new Set();
  const out = [];
  for (const item of items || []) {
    if (!item || seenRefs.has(item)) continue;
    if (item.uid && seenUids.has(item.uid)) continue;
    seenRefs.add(item);
    if (item.uid) seenUids.add(item.uid);
    out.push(item);
  }
  return out;
}

// 세트 개수: 세트별로 서로 다른 부위 수만 센다.
// 같은 장비 중복 참조, 같은 부위 2개는 개수를 늘리지 않는다.
export function countSetPieces(items) {
  const bySet = {};
  for (const item of dedupeItems(items)) {
    if (!item.setId || !getSet(item.setId) || !isSlot(item.slot)) continue;
    if (!bySet[item.setId]) bySet[item.setId] = new Set();
    bySet[item.setId].add(item.slot);
  }
  const counts = {};
  for (const [setId, slots] of Object.entries(bySet)) counts[setId] = slots.size;
  return counts;
}

// 발동 중인 세트 효과: {setId: {count, active:[2,4], bonus:{...}}}
export function setBonuses(items) {
  const counts = countSetPieces(items);
  const out = {};
  for (const [setId, count] of Object.entries(counts)) {
    const set = getSet(setId);
    const active = [];
    const bonus = {};
    if (count >= 2) { active.push(2); addInto(bonus, set.bonus2); }
    if (count >= 4) { active.push(4); addInto(bonus, set.bonus4); }
    out[setId] = { count, active, bonus: applyCaps(bonus) };
  }
  return out;
}

// 착용 장비 전체 합산 = 각 장비 스탯 + 세트 보너스, 마지막에 상한 적용.
// 쿨감/흡혈은 아무리 쌓아도 STAT_CAPS를 넘지 않는다.
export function aggregateStats(items) {
  const unique = dedupeItems(items);
  const out = {};
  for (const item of unique) addInto(out, itemStats(item));
  for (const entry of Object.values(setBonuses(unique))) addInto(out, entry.bonus);
  return applyCaps(out);
}

// 보석 장착: 새 아이템을 반환하고 원본은 바꾸지 않는다.
// 소켓이 없거나(범위 밖) 이미 차 있으면 {ok:false, item:원본 그대로}.
export function insertGem(item, gemId, socketIndex = null) {
  if (!item || !getGem(gemId)) return { ok: false, reason: 'unknown_gem', item };
  const sockets = [...(item.sockets || [])];
  const idx = socketIndex === null ? sockets.indexOf(null) : socketIndex;
  if (!Number.isInteger(idx) || idx < 0 || idx >= sockets.length) {
    return { ok: false, reason: 'no_socket', item };
  }
  if (sockets[idx]) return { ok: false, reason: 'socket_occupied', item };
  sockets[idx] = gemId;
  return { ok: true, item: Object.freeze({ ...item, sockets: Object.freeze(sockets) }) };
}

// 보석 추출: {ok, item:새 아이템, gemId:꺼낸 보석}. 빈 소켓이면 원본 그대로 반환.
export function extractGem(item, socketIndex) {
  if (!item) return { ok: false, reason: 'no_item', item, gemId: null };
  const sockets = [...(item.sockets || [])];
  if (!Number.isInteger(socketIndex) || socketIndex < 0 || socketIndex >= sockets.length) {
    return { ok: false, reason: 'no_socket', item, gemId: null };
  }
  const gemId = sockets[socketIndex];
  if (!gemId) return { ok: false, reason: 'socket_empty', item, gemId: null };
  sockets[socketIndex] = null;
  return { ok: true, gemId, item: Object.freeze({ ...item, sockets: Object.freeze(sockets) }) };
}

// 이미 생성된 드롭에 고유 ID 부여. 다른 ID가 이미 있으면 덮어쓰지 않는다(저장본 식별자 보호).
export function assignDropId(item, dropId) {
  const id = validDropId(dropId);
  if (!item || !id) return { ok: false, reason: 'invalid_drop_id', item };
  if (item.uid && item.uid !== id) return { ok: false, reason: 'already_identified', item };
  if (item.uid === id) return { ok: true, item };
  return { ok: true, item: Object.freeze({ ...item, uid: id }) };
}

// uid:null 제한(닷 7833239914): 미리보기·테스트 전용, 본체 지급/장착/분해/저장 금지.
export const DROP_ID_REQUIRED_ACTIONS = Object.freeze(['grant', 'equip', 'dismantle', 'persist']);
export const hasDropId = (item) => !!(item && validDropId(item.uid));
export const isPreviewItem = (item) => !!item && !hasDropId(item);
export function requireDropId(item, action = 'persist') {
  if (!DROP_ID_REQUIRED_ACTIONS.includes(action)) {
    return { ok: false, reason: 'unknown_action', action, item };
  }
  if (!hasDropId(item)) return { ok: false, reason: 'missing_drop_id', action, item };
  return { ok: true, reason: null, action, item };
}
// 저장본 검증: uid:null·빈 uid·중복 uid가 하나라도 있으면 저장/재로딩을 거부한다.
export function validatePersistableItems(items) {
  const errors = [];
  const seen = new Set();
  (Array.isArray(items) ? items : []).forEach((item, index) => {
    if (!hasDropId(item)) errors.push({ index, uid: item ? item.uid ?? null : null, reason: 'missing_drop_id' });
    else if (seen.has(item.uid)) errors.push({ index, uid: item.uid, reason: 'duplicate_drop_id' });
    else seen.add(item.uid);
  });
  return { ok: errors.length === 0, errors };
}
// 지급: uid 필수 + 같은 uid 재지급(같은 요청 재도착) 차단. 실패 시 원본 배열 그대로.
export function grantItem(items, item) {
  const list = Array.isArray(items) ? items : [];
  const guard = requireDropId(item, 'grant');
  if (!guard.ok) return { ok: false, reason: guard.reason, items: list, item };
  if (list.some((it) => it && it.uid === item.uid)) {
    return { ok: false, reason: 'already_granted', items: list, item };
  }
  return { ok: true, reason: null, items: Object.freeze([...list, item]), item };
}
// 장착: uid 필수. equipment는 {slot: item} 맵, 같은 uid를 다른 부위에 중복 장착 불가.
export function equipItem(equipment, item) {
  const eq = equipment && typeof equipment === 'object' ? equipment : {};
  const guard = requireDropId(item, 'equip');
  if (!guard.ok) return { ok: false, reason: guard.reason, equipment: eq, item };
  if (!isSlot(item.slot)) return { ok: false, reason: 'unknown_slot', equipment: eq, item };
  const dupSlot = Object.entries(eq).find(([slot, it]) => it && it.uid === item.uid && slot !== item.slot);
  if (dupSlot) return { ok: false, reason: 'already_equipped', equipment: eq, item };
  if (eq[item.slot] && eq[item.slot].uid === item.uid) {
    return { ok: true, reason: null, equipment: eq, item }; // 같은 요청 재도착은 멱등
  }
  return { ok: true, reason: null, equipment: Object.freeze({ ...eq, [item.slot]: item }), item };
}
// 분해: 고유 ID로 원래 장비를 정확히 1개만 제거한다(닷: 분해 재료 수령과 함께 한 번에 저장).
// uid:null·없는 uid는 무변경이라 같은 요청이 다시 와도 재료가 다시 나오지 않는다.
export function dismantleItem(items, uid) {
  const list = Array.isArray(items) ? items : [];
  if (!validDropId(uid)) return { ok: false, reason: 'missing_drop_id', items: list, removed: null };
  const idx = list.findIndex((it) => it && it.uid === uid);
  if (idx < 0) return { ok: false, reason: 'not_found', items: list, removed: null };
  return {
    ok: true, reason: null, removed: list[idx],
    items: Object.freeze(list.filter((_, i) => i !== idx)),
  };
}

// 보석 인벤토리: {gemId: 보유 개수} 맵. 장착/추출과 인벤토리 차감/반환을 한 번에
// 반환해 본체가 item+inventory를 한 번에 저장하게 한다. 실패 시 원본 참조 그대로.
const gemCount = (inv, gemId) => {
  const v = inv && typeof inv === 'object' ? inv[gemId] : 0;
  return Number.isSafeInteger(v) && v > 0 ? v : 0;
};
// 보석 트랜잭션 ID: 같은 요청 재도착·저장 재로딩 후 재시도를 구분한다.
// 본체는 반환된 item+gemInventory+processedGemTxIds를 한 번에 저장해야 하며,
// 그 저장본을 불러온 뒤 같은 requestId가 다시 오면 아래 함수들이 무변경으로 막는다.
export function makeGemTxId(itemUid, socketIndex, counter) {
  if (!validDropId(itemUid)) return null;
  if (!Number.isSafeInteger(socketIndex) || socketIndex < 0) return null;
  if (!Number.isSafeInteger(counter) || counter < 0) return null;
  return `gemtx_${itemUid}_${socketIndex}_${counter}`;
}
const validTxId = (v) => (typeof v === 'string' && v.length > 0 ? v : null);
// opts: {requestId, processedGemTxIds}. requestId가 있으면 원장(processedGemTxIds)에
// 이미 있는 요청은 already_processed로 무변경, 성공 시 원장에 ID를 함께 반환한다.
function gemTxGuard(opts) {
  const processed = Array.isArray(opts && opts.processedGemTxIds)
    ? opts.processedGemTxIds : [];
  if (!opts || opts.requestId === undefined || opts.requestId === null) {
    return { ok: true, requestId: null, processedGemTxIds: processed };
  }
  const requestId = validTxId(opts.requestId);
  if (!requestId) return { ok: false, reason: 'invalid_request_id', processedGemTxIds: processed };
  if (processed.includes(requestId)) {
    return { ok: false, reason: 'already_processed', requestId, processedGemTxIds: processed };
  }
  return { ok: true, requestId, processedGemTxIds: processed };
}
const gemTxCommit = (guard) => (guard.requestId
  ? Object.freeze([...guard.processedGemTxIds, guard.requestId])
  : guard.processedGemTxIds);

export function insertGemWithInventory(item, gemInventory, gemId, socketIndex = null, opts = {}) {
  const guard = gemTxGuard(opts);
  if (!guard.ok) {
    return { ok: false, reason: guard.reason, item, gemInventory,
      processedGemTxIds: guard.processedGemTxIds };
  }
  const fail = (reason) => ({ ok: false, reason, item, gemInventory,
    processedGemTxIds: guard.processedGemTxIds });
  if (!hasDropId(item)) return fail('missing_drop_id'); // uid:null 미리보기는 인벤토리 거래 불가
  if (!getGem(gemId)) return fail('unknown_gem');
  if (gemCount(gemInventory, gemId) < 1) return fail('not_enough_gems');
  const ins = insertGem(item, gemId, socketIndex);
  if (!ins.ok) return fail(ins.reason);
  return {
    ok: true, item: ins.item,
    gemInventory: Object.freeze({ ...gemInventory, [gemId]: gemCount(gemInventory, gemId) - 1 }),
    processedGemTxIds: gemTxCommit(guard),
  };
}
export function extractGemToInventory(item, gemInventory, socketIndex, opts = {}) {
  const guard = gemTxGuard(opts);
  if (!guard.ok) {
    return { ok: false, reason: guard.reason, item, gemInventory, gemId: null,
      processedGemTxIds: guard.processedGemTxIds };
  }
  const fail = (reason) => ({ ok: false, reason, item, gemInventory, gemId: null,
    processedGemTxIds: guard.processedGemTxIds });
  if (!hasDropId(item)) return fail('missing_drop_id');
  const ext = extractGem(item, socketIndex);
  if (!ext.ok) return fail(ext.reason);
  const inv = gemInventory && typeof gemInventory === 'object' ? gemInventory : {};
  return {
    ok: true, item: ext.item, gemId: ext.gemId,
    gemInventory: Object.freeze({ ...inv, [ext.gemId]: gemCount(inv, ext.gemId) + 1 }),
    processedGemTxIds: gemTxCommit(guard),
  };
}
