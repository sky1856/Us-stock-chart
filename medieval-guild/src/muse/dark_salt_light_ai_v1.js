// dark_salt_light_ai_v1.js
//
// Dark Salt lightweight character AI — transplantable pure-logic module.
// NOT an LLM, no network, no DOM, zero imports (host injects ctx/deps).
//
// Design: utility AI + behaviour-tree/state-machine hybrid, deterministic
// (seeded hash jitter, Math.random is never used), tick-budget capped for
// web / iPhone. The module only DECIDES and returns intents; the host
// executes movement/combat. Character state stays host-owned; per-
// character AI state (profile, think stagger) is isolated inside.
//
// Transplant lifecycle (DarkChoco block spec):
//   const ai = createLightAiModule({ seed, difficulty, tickBudget, maxActors });
//   ai.init(ctx);            // ctx = { hostId, emitIntent? } injected
//   ai.attach(id, profile);  // per character, personality/tactic weights
//   ai.update(dt, state);    // -> { ok, intents:[...] } host executes
//   ai.swapProfile(id, p);   // hot-swap, validated before replacing
//   ai.detach(id);
//   ai.dispose();            // idempotent
//
// All inputs are hostile: snapshotted through own-property descriptors
// (getters never invoked), exact fields only, bounded finite numbers,
// duplicate IDs rejected, Proxy/revoked-proxy fail closed, and every
// rejection leaves module state unchanged. verified/applied stay false:
// nothing here proves main-game wiring or real-device FPS.

export const BLOCK_META = Object.freeze({
  blockId: 'dark-salt-light-ai-v1',
  version: '1.1.0',
  kind: 'lifecycle',
  deps: Object.freeze([]),
  isLlm: false,
  verified: false,
  applied: false,
  mergeAllowed: false,
  baseMain: '8bdcc7b7',
  note: 'Pure decision module returning intents. Host wiring, balance and real-device FPS are unverified.',
});

export const DIFFICULTY = Object.freeze(['easy', 'normal', 'hard', 'nightmare']);
export const PROFILE_KIND = Object.freeze(['monster', 'companion']);
export const ROLE = Object.freeze(['melee', 'ranger', 'mage', 'support', 'brute', 'skirmisher']);
export const TACTIC = Object.freeze(['balanced', 'focus', 'heal', 'protect', 'retreat']);
export const SKILL_KIND = Object.freeze(['damage', 'heal', 'shield']);
export const ACTION = Object.freeze(['idle', 'chase', 'attack', 'skill', 'heal', 'protect', 'retreat', 'hold', 'dead']);
export const TRAIT = Object.freeze(['none', 'shadow_guard', 'kill_stealer', 'heal_obsessed', 'berserk', 'radius_guard', 'assassin', 'coward', 'greedy', 'duelist',
  'vengeful', 'opportunist', 'executioner', 'bully', 'sniper', 'brawler', 'tactician', 'bodyguard', 'medic', 'shieldbearer',
  'looter', 'gambler', 'stoic', 'hothead', 'cautious', 'reckless', 'loyalist', 'mercenary_pragmatist', 'zealot', 'sadist',
  'protector_of_weak', 'giant_slayer', 'pack_hunter', 'lone_wolf', 'ambusher', 'skirmish_kiter', 'anchor', 'avenger_ward',
  'treasure_hunter', 'bloodthirsty', 'disciplined', 'wild_card', 'sentinel', 'raider', 'duelist_weak', 'oathkeeper']);

// Extreme personality presets: each trait visibly changes intent choice
// (proven in QA), not just weight nudges.
const preset = (kind, role, tactic, trait, aggression, retreatHpRatio, weights) =>
  Object.freeze({ kind, role, tactic, trait, aggression, retreatHpRatio, weights: Object.freeze(weights) });
export const PROFILE_PRESETS = Object.freeze({
  shield_shadow: preset('companion', 'melee', 'protect', 'shadow_guard', 0.5, 0.1, { threat: 3, lowHp: 0, proximity: 1, heal: 0, protect: 10, focus: 10 }),
  archer_kill_stealer: preset('companion', 'ranger', 'focus', 'kill_stealer', 0.9, 0.35, { threat: 0, lowHp: 10, proximity: 0, heal: 0, protect: 0, focus: 0 }),
  mage_heal_obsessed: preset('companion', 'mage', 'heal', 'heal_obsessed', 0.2, 0.4, { threat: 0, lowHp: 1, proximity: 0, heal: 10, protect: 1, focus: 0 }),
  berserker: preset('companion', 'brute', 'balanced', 'berserk', 1, 0, { threat: 1, lowHp: 3, proximity: 3, heal: 0, protect: 0, focus: 0 }),
  radius_guardian: preset('companion', 'melee', 'protect', 'radius_guard', 0.4, 0.15, { threat: 2, lowHp: 0, proximity: 5, heal: 0, protect: 5, focus: 5 }),
  assassin: preset('companion', 'skirmisher', 'focus', 'assassin', 0.8, 0.3, { threat: 0, lowHp: 10, proximity: 0, heal: 0, protect: 0, focus: 0 }),
  coward_recruit: preset('companion', 'melee', 'balanced', 'coward', 0.1, 0.55, { threat: 0, lowHp: 1, proximity: 5, heal: 1, protect: 0, focus: 0 }),
  greedy_mercenary: preset('companion', 'skirmisher', 'balanced', 'greedy', 0.6, 0.3, { threat: 1, lowHp: 2, proximity: 1, heal: 0, protect: 0, focus: 0 }),
  honor_duelist: preset('companion', 'melee', 'focus', 'duelist', 0.85, 0.05, { threat: 5, lowHp: 0, proximity: 0, heal: 0, protect: 0, focus: 10 }),
});

// Mercenary roster: 36 unique personalities (name + one-line character +
// hard-branch trait). Mercenaries are numerous, so variety scales with
// headcount: roster presets plus the axis-combination generator below.
const rosterEntry = (id, nameKo, oneLine, role, tactic, trait, aggression, retreatHpRatio, weights) =>
  Object.freeze({ id, nameKo, oneLine, profile: preset('companion', role, tactic, trait, aggression, retreatHpRatio, weights) });
const RW = (threat, lowHp, proximity, heal, protect, focus) => ({ threat, lowHp, proximity, heal, protect, focus });
export const MERCENARY_ROSTER = Object.freeze([
  rosterEntry('shield_shadow','그림자 방패','주인공 대신 맞는 그림자','melee','protect','shadow_guard',0.5,0.1,RW(3,0,1,0,10,10)),
  rosterEntry('archer_kill_stealer','킬 스틸러 궁수','다 죽어가는 적만 마무리','ranger','focus','kill_stealer',0.9,0.35,RW(0,10,0,0,0,0)),
  rosterEntry('mage_heal_obsessed','힐 집착 마법사','HP 조금만 빠져도 힐부터','mage','heal','heal_obsessed',0.2,0.4,RW(0,1,0,10,1,0)),
  rosterEntry('berserker','광전사','피 흘릴수록 폭주','brute','balanced','berserk',1,0,RW(1,3,3,0,0,0)),
  rosterEntry('radius_guardian','반경 수호자','아군 반경을 절대 안 떠남','melee','protect','radius_guard',0.4,0.15,RW(2,0,5,0,5,5)),
  rosterEntry('assassin','암살자','최약체와 등 뒤만 노림','skirmisher','focus','assassin',0.8,0.3,RW(0,10,0,0,0,0)),
  rosterEntry('coward_recruit','겁쟁이 신병','도망갔다 눈치 보고 복귀','melee','balanced','coward',0.1,0.55,RW(0,1,5,1,0,0)),
  rosterEntry('greedy_mercenary','탐욕 용병','싸움보다 전리품 먼저','skirmisher','balanced','greedy',0.6,0.3,RW(1,2,1,0,0,0)),
  rosterEntry('honor_duelist','명예 기사','최강자와 1대1만','melee','focus','duelist',0.85,0.05,RW(5,0,0,0,0,10)),
  rosterEntry('vengeful','복수귀','자기를 때린 놈부터 갚음','melee','focus','vengeful',0.9,0.1,RW(10,0,1,0,0,5)),
  rosterEntry('opportunist','기회주의자','빈틈 보이는 적만 침','skirmisher','focus','opportunist',0.7,0.35,RW(0,8,2,0,0,0)),
  rosterEntry('executioner','처형인','약해진 적을 스킬로 처형','brute','focus','executioner',0.8,0.2,RW(0,10,0,0,0,0)),
  rosterEntry('bully','약자 사냥꾼','약한 놈만 괴롭히고 강한 놈은 피함','brute','balanced','bully',0.6,0.4,RW(0,10,1,0,0,0)),
  rosterEntry('sniper','저격수','가장 먼 적부터, 붙으면 후퇴','ranger','focus','sniper',0.7,0.4,RW(2,2,0,0,0,5)),
  rosterEntry('brawler','난투꾼','가장 가까운 놈과 몸싸움','brute','balanced','brawler',0.95,0.05,RW(1,0,10,0,0,0)),
  rosterEntry('tactician','전술가','위협도 가장 높은 적부터 제거','mage','focus','tactician',0.5,0.3,RW(10,2,0,2,2,5)),
  rosterEntry('bodyguard','호위무사','주인공 곁에서 안 떨어짐','melee','protect','bodyguard',0.5,0.15,RW(3,0,3,0,8,8)),
  rosterEntry('medic','전장 의무병','싸움보다 치료가 먼저','support','heal','medic',0.15,0.45,RW(0,0,0,10,3,0)),
  rosterEntry('shieldbearer','방패병','위협받는 아군에게 방패부터','melee','protect','shieldbearer',0.4,0.2,RW(2,0,1,0,10,3)),
  rosterEntry('looter','전리품 수집가','전리품 보이면 전투 중단','skirmisher','balanced','looter',0.5,0.35,RW(0,2,1,0,0,0)),
  rosterEntry('gambler','도박꾼','강한 적에게 스킬 올인','mage','balanced','gambler',0.9,0.25,RW(5,0,0,0,0,5)),
  rosterEntry('stoic','금욕 수행자','맞아도 자리 지키며 버팀','melee','protect','stoic',0.3,0.02,RW(2,0,5,2,5,0)),
  rosterEntry('hothead','다혈질','가까운 적에게 무조건 돌진','brute','balanced','hothead',1,0.1,RW(0,0,10,0,0,0)),
  rosterEntry('cautious','신중파','거리 유지하며 약해진 적만','ranger','balanced','cautious',0.35,0.45,RW(1,6,0,2,0,0)),
  rosterEntry('reckless','무모한 돌격병','HP와 상관없이 돌격','brute','balanced','reckless',1,0,RW(1,1,8,0,0,0)),
  rosterEntry('loyalist','충성파','주인공이 노리는 적만 함께 침','melee','focus','loyalist',0.7,0.15,RW(1,1,1,0,3,10)),
  rosterEntry('pragmatist','실리 용병','이길 싸움만 골라 붙음','skirmisher','balanced','mercenary_pragmatist',0.55,0.4,RW(0,7,2,0,0,0)),
  rosterEntry('zealot','광신도','가장 강한 적에게 순교하듯 돌진','melee','focus','zealot',1,0,RW(8,0,2,0,0,5)),
  rosterEntry('sadist','가학자','약한 적을 천천히 괴롭힘','skirmisher','focus','sadist',0.75,0.25,RW(0,10,3,0,0,0)),
  rosterEntry('weak_protector','약자 수호자','가장 약한 아군 곁을 지킴','melee','protect','protector_of_weak',0.5,0.15,RW(3,0,2,3,10,3)),
  rosterEntry('giant_slayer','거인 학살자','덩치 큰 적만 골라 침','melee','focus','giant_slayer',0.85,0.1,RW(6,0,0,0,0,8)),
  rosterEntry('pack_hunter','무리 사냥꾼','아군과 같은 적을 집중 공격','skirmisher','focus','pack_hunter',0.7,0.25,RW(2,3,2,0,0,10)),
  rosterEntry('lone_wolf','고독한 늑대','무리에서 떨어진 적만 사냥','skirmisher','focus','lone_wolf',0.8,0.3,RW(0,4,0,0,0,0)),
  rosterEntry('ambusher','매복자','적이 가까이 올 때까지 잠복','skirmisher','balanced','ambusher',0.65,0.3,RW(0,5,5,0,0,0)),
  rosterEntry('kiter','카이팅 달인','붙으면 빠지고 멀면 침','ranger','balanced','skirmish_kiter',0.65,0.4,RW(1,4,0,0,0,0)),
  rosterEntry('anchor','닻','한자리를 지키며 오는 적만 침','melee','protect','anchor',0.35,0.05,RW(2,0,8,0,6,0)),
  rosterEntry('ward_avenger','주인공 복수자','주인공을 위협하는 적부터 제거','melee','protect','avenger_ward',0.85,0.1,RW(5,0,1,0,8,8)),
  rosterEntry('treasure_hunter','보물 사냥꾼','전리품이 킬보다 우선','ranger','balanced','treasure_hunter',0.55,0.35,RW(0,3,1,0,0,0)),
  rosterEntry('bloodthirsty','피에 굶주린 자','피 냄새 나는 약한 적에게 돌진','brute','balanced','bloodthirsty',0.95,0.05,RW(0,10,5,0,0,0)),
  rosterEntry('disciplined','규율 병사','지정 목표만 정확히 수행','melee','focus','disciplined',0.6,0.2,RW(2,2,2,1,2,10)),
  rosterEntry('wild_card','와일드카드','가장 먼 적에게 예측 불가 돌진','skirmisher','balanced','wild_card',0.9,0.2,RW(0,0,0,0,0,0)),
  rosterEntry('sentinel','파수꾼','아군 반경 안 침입자만 응징','ranger','protect','sentinel',0.5,0.2,RW(4,0,2,0,8,5)),
  rosterEntry('raider','약탈자','전리품과 약한 적을 번갈아 노림','skirmisher','balanced','raider',0.7,0.3,RW(0,6,2,0,0,0)),
  rosterEntry('weak_duelist','약자 결투가','이길 수 있는 상대와만 결투','melee','focus','duelist_weak',0.6,0.35,RW(0,8,0,0,0,5)),
  rosterEntry('oathkeeper','맹세 지킴이','주인공 보호 맹세를 최우선','melee','protect','oathkeeper',0.55,0.05,RW(3,0,2,2,10,10)),
]);


const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const MAX_ID = 64;
const MAX_ENTITIES = 32;
const MAX_SKILLS = 16;
const MAX_COORD = 100000;
const MAX_HP = 1000000000;
const OPS_PER_ENTITY = 4;
const OPS_PER_SKILL = 2;
const OPS_BASE = 8;

const DIFFICULTY_PROFILE = Object.freeze({
  easy: Object.freeze({ aggressionBonus: -0.15, skillThreshold: 0.75, reactionTicks: 18, retreatBonus: 0.1, damageScale: 0.8 }),
  normal: Object.freeze({ aggressionBonus: 0, skillThreshold: 0.55, reactionTicks: 12, retreatBonus: 0, damageScale: 1 }),
  hard: Object.freeze({ aggressionBonus: 0.12, skillThreshold: 0.4, reactionTicks: 8, retreatBonus: -0.05, damageScale: 1.15 }),
  nightmare: Object.freeze({ aggressionBonus: 0.25, skillThreshold: 0.28, reactionTicks: 5, retreatBonus: -0.1, damageScale: 1.35 }),
});

export function difficultyProfile(level) {
  if (typeof level !== 'string' || !DIFFICULTY.includes(level)) return fail('INVALID_DIFFICULTY');
  return freeze({ ok: true, level, ...DIFFICULTY_PROFILE[level], verified: false, applied: false });
}

// ---------- hostile-input snapshot helpers ----------

function fail(reason) {
  return freeze({ ok: false, reason, verified: false, applied: false });
}
function freeze(o) {
  if (o && typeof o === 'object') {
    for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v);
    Object.freeze(o);
  }
  return o;
}
function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try {
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
  } catch { return false; }
}
// Snapshot exact fields through descriptors; null on any anomaly.
function snap(obj, fields) {
  try {
    if (!isPlainObject(obj)) return null;
    const keys = Reflect.ownKeys(obj);
    if (keys.length !== fields.length) return null;
    const out = {};
    for (const f of fields) {
      const d = Object.getOwnPropertyDescriptor(obj, f);
      if (!d || !('value' in d) || !d.enumerable) return null;
      out[f] = d.value;
    }
    return out;
  } catch { return null; }
}
function snapArray(arr, max) {
  try {
    if (!Array.isArray(arr) || arr.length > max) return null;
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const d = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!d || !('value' in d)) return null; // holes / accessors rejected
      out.push(d.value);
    }
    return out;
  } catch { return null; }
}
const isId = (v) => typeof v === 'string' && v.length <= MAX_ID && ID_RE.test(v);
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Deterministic hash jitter in [0,1): seed+tick+ids, no Math.random.
function jitter(seed, tick, a, b) {
  let h = (seed ^ Math.imul(tick + 1, 2654435761)) >>> 0;
  const s = a + '|' + b;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export function createSeededRng(seed) {
  if (!isInt(seed, 0, 4294967295)) return fail('INVALID_SEED');
  let s = seed >>> 0;
  return freeze({
    ok: true,
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  });
}

// ---------- schema validators ----------

const PROFILE_FIELDS = ['kind', 'role', 'tactic', 'trait', 'aggression', 'retreatHpRatio', 'weights'];
const WEIGHT_FIELDS = ['threat', 'lowHp', 'proximity', 'heal', 'protect', 'focus'];
function validProfile(p) {
  const s = snap(p, PROFILE_FIELDS);
  if (!s) return null;
  if (!PROFILE_KIND.includes(s.kind) || !ROLE.includes(s.role) || !TACTIC.includes(s.tactic) || !TRAIT.includes(s.trait)) return null;
  if (!isNum(s.aggression, 0, 1) || !isNum(s.retreatHpRatio, 0, 0.95)) return null;
  const w = snap(s.weights, WEIGHT_FIELDS);
  if (!w) return null;
  for (const f of WEIGHT_FIELDS) if (!isNum(w[f], 0, 10)) return null;
  return { ...s, weights: w };
}
// Axis-combination generator: courage/greed/loyalty/cruelty/caution/honor
// each 0..3 => 4096 combinations. Deterministic permutation (coprime
// step) yields count-many unique profiles for any headcount, no repeats.
export const PERSONALITY_AXES = Object.freeze(['courage', 'greed', 'loyalty', 'cruelty', 'caution', 'honor']);
const AXIS_TRAITS = Object.freeze({
  courage: ['hothead', 'brawler', 'berserk', 'reckless', 'giant_slayer', 'zealot'],
  greed: ['opportunist', 'gambler', 'greedy', 'raider', 'looter', 'treasure_hunter'],
  loyalty: ['loyalist', 'pack_hunter', 'bodyguard', 'avenger_ward', 'shadow_guard', 'oathkeeper'],
  cruelty: ['duelist_weak', 'vengeful', 'bully', 'bloodthirsty', 'sadist', 'executioner'],
  caution: ['mercenary_pragmatist', 'ambusher', 'cautious', 'sniper', 'coward', 'skirmish_kiter'],
  honor: ['disciplined', 'sentinel', 'stoic', 'anchor', 'radius_guard', 'duelist'],
});
export function generateMercenaryProfiles(input) {
  const s = snap(input, ['seed', 'count']);
  if (!s || !isInt(s.seed, 0, 4294967295) || !isInt(s.count, 1, 512)) return fail('INVALID_INPUT');
  const total = 4096; // 4^6 axis combinations
  const step = 1021; // coprime with 4096: full-cycle permutation
  const start = (s.seed % total + total) % total;
  const seen = new Set();
  const profiles = [];
  for (let i = 0; i < s.count; i++) {
    const combo = (start + i * step) % total;
    if (seen.has(combo)) return fail('DUPLICATE_COMBINATION');
    seen.add(combo);
    const axes = {};
    let rest = combo;
    for (const axis of PERSONALITY_AXES) { axes[axis] = rest % 4; rest = Math.floor(rest / 4); }
    // Dominant axis (ties broken by axis order) picks the hard-branch trait;
    // strength 1..3 picks which variant. All-zero combo is the pragmatist.
    let dominant = null;
    for (const axis of PERSONALITY_AXES) {
      if (axes[axis] > 0 && (!dominant || axes[axis] > axes[dominant])) dominant = axis;
    }
    const trait = dominant ? AXIS_TRAITS[dominant][((axes[dominant] - 1) * 2 + ((combo >> 3) % 2)) % 6] : 'mercenary_pragmatist';
    const roles = ['melee', 'ranger', 'mage', 'support', 'brute', 'skirmisher'];
    const role = roles[combo % roles.length];
    const profile = {
      kind: 'companion', role,
      tactic: axes.loyalty >= 2 ? 'protect' : axes.cruelty >= 2 ? 'focus' : 'balanced',
      trait,
      aggression: round(Math.min(1, Math.max(0, 0.3 + axes.courage * 0.2 + axes.cruelty * 0.08 - axes.caution * 0.15))),
      retreatHpRatio: round(Math.min(0.9, Math.max(0, 0.15 + axes.caution * 0.13 - axes.courage * 0.06 - axes.honor * 0.03))),
      weights: {
        threat: axes.honor * 2 + axes.loyalty,
        lowHp: Math.min(10, axes.cruelty * 3 + axes.greed),
        proximity: axes.courage * 2,
        heal: axes.loyalty >= 2 ? 4 : 0,
        protect: axes.loyalty * 3,
        focus: Math.min(10, axes.honor * 2 + axes.loyalty * 2),
      },
    };
    if (!validProfile(profile)) return fail('GENERATED_INVALID');
    profiles.push(freeze({ id: 'merc_' + combo, combo, axes: freeze({ ...axes }), profile: freeze(profile) }));
  }
  return freeze({ ok: true, count: profiles.length, profiles: freeze(profiles), verified: false, applied: false });
}

const ENTITY_FIELDS = ['id', 'hp', 'maxHp', 'x', 'y', 'threat'];
function validEntity(e) {
  const s = snap(e, ENTITY_FIELDS);
  if (!s || !isId(s.id)) return null;
  if (!isNum(s.maxHp, 1, MAX_HP) || !isNum(s.hp, 0, s.maxHp)) return null;
  if (!isNum(s.x, -MAX_COORD, MAX_COORD) || !isNum(s.y, -MAX_COORD, MAX_COORD)) return null;
  if (!isNum(s.threat, 0, 1000000)) return null;
  return s;
}
const SKILL_FIELDS = ['id', 'kind', 'range', 'power', 'ready'];
function validSkill(k) {
  const s = snap(k, SKILL_FIELDS);
  if (!s || !isId(s.id) || !SKILL_KIND.includes(s.kind)) return null;
  if (!isNum(s.range, 0, 1000) || !isNum(s.power, 0, 1000000) || typeof s.ready !== 'boolean') return null;
  return s;
}
function validEntityList(list) {
  const arr = snapArray(list, MAX_ENTITIES);
  if (!arr) return null;
  const seen = new Set(); const out = [];
  for (const e of arr) {
    const v = validEntity(e);
    if (!v || seen.has(v.id)) return null;
    seen.add(v.id); out.push(v);
  }
  return out;
}
function validSkillList(list) {
  const arr = snapArray(list, MAX_SKILLS);
  if (!arr) return null;
  const seen = new Set(); const out = [];
  for (const k of arr) {
    const v = validSkill(k);
    if (!v || seen.has(v.id)) return null;
    seen.add(v.id); out.push(v);
  }
  return out;
}
const CHAR_FIELDS = ['id', 'hp', 'maxHp', 'x', 'y', 'hostiles', 'allies', 'skills', 'focusTargetId', 'loot'];
function validCharacter(c) {
  const s = snap(c, CHAR_FIELDS);
  if (!s || !isId(s.id)) return null;
  if (!isNum(s.maxHp, 1, MAX_HP) || !isNum(s.hp, 0, s.maxHp)) return null;
  if (!isNum(s.x, -MAX_COORD, MAX_COORD) || !isNum(s.y, -MAX_COORD, MAX_COORD)) return null;
  if (!(s.focusTargetId === null || isId(s.focusTargetId))) return null;
  const hostiles = validEntityList(s.hostiles);
  const allies = validEntityList(s.allies);
  const skills = validSkillList(s.skills);
  if (!hostiles || !allies || !skills) return null;
  if (hostiles.some((h) => h.id === s.id) || allies.some((a) => a.id === s.id)) return null;
  const loot = s.loot === null ? null : validEntity(s.loot);
  if (s.loot !== null && !loot) return null;
  return { ...s, hostiles, allies, skills, loot };
}

// ---------- core decision (pure) ----------

function decideOne(cfg, profile, ch, tick) {
  const diff = DIFFICULTY_PROFILE[cfg.difficulty];
  const hpRatio = ch.hp / ch.maxHp;
  const base = { characterId: ch.id, targetId: null, skillId: null, move: null };
  if (ch.hp <= 0) return { ...base, action: 'dead', state: 'dead', score: 0 };
  const living = ch.hostiles.filter((h) => h.hp > 0);
  const aggression = clamp01(profile.aggression + diff.aggressionBonus);
  const retreatAt = Math.min(0.95, Math.max(0, profile.retreatHpRatio + diff.retreatBonus - aggression * 0.05));
  const wantsRetreat = profile.trait === 'berserk' ? false
    : profile.tactic === 'retreat' || hpRatio <= retreatAt;

  // --- extreme personality traits: hard branches, not weight nudges ---
  const trait = profile.trait;
  const ward = ch.allies.find((a) => a.id === ch.focusTargetId && a.hp > 0)
    || [...ch.allies].filter((a) => a.hp > 0).sort((a, b) => b.threat - a.threat || (a.id < b.id ? -1 : 1))[0] || null;
  const weakest = [...living].sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || a.hp - b.hp || (a.id < b.id ? -1 : 1))[0] || null;
  const nearest = [...living].sort((a, b) => dist(ch, a) - dist(ch, b) || (a.id < b.id ? -1 : 1))[0] || null;
  const strike = (t, state) => {
    const dmg = bestSkill(ch.skills, 'damage');
    const d = dist(ch, t);
    const reach = dmg && dmg.range > 2.2 ? dmg.range : 1.6;
    if (d > reach) return { ...base, action: 'chase', state, targetId: t.id, move: dir(ch, t), score: 1 };
    if (dmg && d <= dmg.range && (trait === 'kill_stealer' || trait === 'heal_obsessed'
      ? dmg.power >= t.hp // kill-shot only: MP miser / steal the last hit
      : trait === 'berserk' ? hpRatio < 0.6 : dmg.power >= 80)) {
      return { ...base, action: 'skill', state, targetId: t.id, skillId: dmg.id, score: 1 };
    }
    return { ...base, action: 'attack', state, targetId: t.id, score: 1 };
  };
  if (trait === 'greedy' && ch.loot && hpRatio > 0.3) {
    // Loot first, combat later — even with a killable enemy beside it.
    if (dist(ch, ch.loot) > 0.8) return { ...base, action: 'chase', state: 'loot', targetId: ch.loot.id, move: dir(ch, ch.loot), score: 1 };
    return { ...base, action: 'hold', state: 'loot_pickup', targetId: ch.loot.id, score: 1 };
  }
  if (trait === 'shadow_guard' && ward) {
    const threatToWard = [...living].sort((a, b) => dist(ward, a) - dist(ward, b) || (a.id < b.id ? -1 : 1))[0];
    if (dist(ch, ward) > 2) return { ...base, action: 'chase', state: 'shadow', targetId: ward.id, move: dir(ch, ward), score: 1 };
    const shield = bestSkill(ch.skills, 'shield');
    if (shield && threatToWard && dist(ward, threatToWard) <= 4) {
      return { ...base, action: 'protect', state: 'body_block', targetId: ward.id, skillId: shield.id, score: 1 };
    }
    if (threatToWard) return strike(threatToWard, 'shadow');
    return { ...base, action: 'hold', state: 'shadow', targetId: ward.id, score: 0 };
  }
  if (trait === 'radius_guard' && ward) {
    if (dist(ch, ward) > 6) return { ...base, action: 'chase', state: 'return_to_radius', targetId: ward.id, move: dir(ch, ward), score: 1 };
    const inside = living.filter((h) => dist(ward, h) <= 6);
    if (!inside.length) return { ...base, action: 'hold', state: 'guard_radius', targetId: ward.id, score: 0 };
    return strike(inside.sort((a, b) => dist(ward, a) - dist(ward, b))[0], 'guard_radius');
  }
  if (trait === 'coward') {
    if (nearest && dist(ch, nearest) <= 6 && hpRatio < 0.85) {
      return { ...base, action: 'retreat', state: 'flee', targetId: nearest.id, move: dir(nearest, ch), score: 1 };
    }
    if (ward && dist(ch, ward) > 2) return { ...base, action: 'chase', state: 'return', targetId: ward.id, move: dir(ch, ward), score: 0 };
    if (nearest && hpRatio >= 0.85) return strike(nearest, 'brave_moment');
    return { ...base, action: 'idle', state: 'return', score: 0 };
  }
  if (living.length && trait === 'kill_stealer') {
    if (nearest && dist(ch, nearest) < 3) {
      return { ...base, action: 'retreat', state: 'keep_distance', targetId: nearest.id, move: dir(nearest, ch), score: 1 };
    }
    return strike(weakest, 'kill_steal');
  }
  if (living.length && trait === 'assassin') {
    const isolated = living.every((h) => h.id === weakest.id || dist(weakest, h) > 4);
    if (weakest.hp / weakest.maxHp > 0.4 && !isolated) {
      return { ...base, action: 'hold', state: 'stalk', targetId: weakest.id, move: dir(ch, weakest), score: 0 };
    }
    return strike(weakest, 'assassinate');
  }
  if (living.length && trait === 'duelist') {
    const opponent = [...living].sort((a, b) => b.hp - a.hp || b.threat - a.threat || (a.id < b.id ? -1 : 1))[0];
    return strike(opponent, 'duel'); // strongest only, ignores the weak
  }
  if (living.length && trait === 'berserk') {
    return strike(nearest, hpRatio < 0.35 ? 'rampage' : 'berserk');
  }

  // --- mercenary roster traits: hard branches per personality ---
  if (living.length) {
    const byThreat = [...living].sort((a, b) => b.threat - a.threat || (a.id < b.id ? -1 : 1))[0];
    const strongest = [...living].sort((a, b) => b.hp - a.hp || (a.id < b.id ? -1 : 1))[0];
    const farthest = [...living].sort((a, b) => dist(ch, b) - dist(ch, a) || (a.id < b.id ? -1 : 1))[0];
    const focusTarget = living.find((h) => h.id === ch.focusTargetId) || null;
    const wardThreat = ward ? [...living].sort((a, b) => dist(ward, a) - dist(ward, b) || (a.id < b.id ? -1 : 1))[0] : null;
    const weakAlly = [...ch.allies].filter((a) => a.hp > 0).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || (a.id < b.id ? -1 : 1))[0] || null;
    const kite = (t, state) => (nearest && dist(ch, nearest) < 3
      ? { ...base, action: 'retreat', state: 'keep_distance', targetId: nearest.id, move: dir(nearest, ch), score: 1 }
      : strike(t, state));
    switch (trait) {
      case 'vengeful': return strike(byThreat, 'revenge');
      case 'opportunist': return weakest.hp / weakest.maxHp < 0.5 ? strike(weakest, 'opportunist') : { ...base, action: 'hold', state: 'wait_opening', targetId: weakest.id, move: dir(ch, weakest), score: 0 };
      case 'executioner': return strike(weakest, 'execute');
      case 'bully': return strongest.hp > ch.hp * 2 && dist(ch, strongest) <= 4
        ? { ...base, action: 'retreat', state: 'flee_strong', targetId: strongest.id, move: dir(strongest, ch), score: 1 }
        : strike(weakest, 'bully_weak');
      case 'sniper': return kite(farthest, 'snipe');
      case 'brawler': return strike(nearest, 'brawl');
      case 'tactician': return strike(byThreat, 'tactical_removal');
      case 'bodyguard': case 'oathkeeper': {
        if (ward && dist(ch, ward) > 2.5) return { ...base, action: 'chase', state: 'guard_ward', targetId: ward.id, move: dir(ch, ward), score: 1 };
        const shield = bestSkill(ch.skills, 'shield');
        if (shield && ward && wardThreat && dist(ward, wardThreat) <= 4) return { ...base, action: 'protect', state: 'guard_ward', targetId: ward.id, skillId: shield.id, score: 1 };
        return wardThreat ? strike(wardThreat, 'guard_ward') : { ...base, action: 'hold', state: 'guard_ward', targetId: ward ? ward.id : null, score: 0 };
      }
      case 'medic': {
        const healSkill = bestSkill(ch.skills, 'heal');
        const hurt = [...ch.allies].filter((a) => a.hp > 0 && a.hp / a.maxHp < 0.9).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
        if (healSkill && hurt) {
          return dist(ch, hurt) <= healSkill.range
            ? { ...base, action: 'heal', state: 'medic', targetId: hurt.id, skillId: healSkill.id, score: 1 }
            : { ...base, action: 'chase', state: 'medic', targetId: hurt.id, move: dir(ch, hurt), score: 0 };
        }
        return { ...base, action: 'hold', state: 'medic_wait', targetId: ward ? ward.id : null, score: 0 };
      }
      case 'shieldbearer': {
        const shield = bestSkill(ch.skills, 'shield');
        const threatened = [...ch.allies].filter((a) => a.hp > 0 && a.threat > 0).sort((a, b) => b.threat - a.threat)[0];
        if (shield && threatened) {
          return dist(ch, threatened) <= shield.range
            ? { ...base, action: 'protect', state: 'shield_ally', targetId: threatened.id, skillId: shield.id, score: 1 }
            : { ...base, action: 'chase', state: 'shield_ally', targetId: threatened.id, move: dir(ch, threatened), score: 0 };
        }
        return strike(nearest, 'shield_ally');
      }
      case 'looter': case 'treasure_hunter': case 'raider': {
        if (ch.loot) {
          return dist(ch, ch.loot) > 0.8
            ? { ...base, action: 'chase', state: 'loot', targetId: ch.loot.id, move: dir(ch, ch.loot), score: 1 }
            : { ...base, action: 'hold', state: 'loot_pickup', targetId: ch.loot.id, score: 1 };
        }
        return strike(weakest, trait === 'raider' ? 'raid' : 'loot_hunt');
      }
      case 'gambler': return strike(strongest, 'all_in');
      case 'stoic': case 'anchor': {
        if (nearest && dist(ch, nearest) <= 2.2) return strike(nearest, trait === 'anchor' ? 'hold_ground' : 'stoic_hold');
        return { ...base, action: 'hold', state: trait === 'anchor' ? 'hold_ground' : 'stoic_hold', targetId: nearest ? nearest.id : null, score: 0 };
      }
      case 'hothead': case 'reckless': return strike(nearest, trait === 'hothead' ? 'charge' : 'reckless_charge');
      case 'cautious': return kite(weakest, 'cautious');
      case 'loyalist': case 'pack_hunter': case 'disciplined': return strike(focusTarget || weakest, trait === 'loyalist' ? 'follow_focus' : trait === 'pack_hunter' ? 'pack_focus' : 'ordered_focus');
      case 'mercenary_pragmatist': return weakest.hp / weakest.maxHp < 0.6 ? strike(weakest, 'pragmatic') : { ...base, action: 'hold', state: 'wait_winning', targetId: weakest.id, move: dir(ch, weakest), score: 0 };
      case 'zealot': return strike(strongest, 'martyrdom');
      case 'sadist': return strike(weakest, 'torment');
      case 'protector_of_weak': {
        if (weakAlly && dist(ch, weakAlly) > 2.5) return { ...base, action: 'chase', state: 'protect_weak', targetId: weakAlly.id, move: dir(ch, weakAlly), score: 1 };
        return wardThreat ? strike(wardThreat, 'protect_weak') : { ...base, action: 'hold', state: 'protect_weak', targetId: weakAlly ? weakAlly.id : null, score: 0 };
      }
      case 'giant_slayer': return strike(strongest, 'giant_slay');
      case 'lone_wolf': {
        const isolated = [...living].sort((a, b) => {
          const da = Math.min(...living.filter((h) => h.id !== a.id).map((h) => dist(a, h)), 999);
          const db = Math.min(...living.filter((h) => h.id !== b.id).map((h) => dist(b, h)), 999);
          return db - da || (a.id < b.id ? -1 : 1);
        })[0];
        return strike(isolated, 'lone_hunt');
      }
      case 'ambusher': return nearest && dist(ch, nearest) <= 3 ? strike(nearest, 'ambush') : { ...base, action: 'hold', state: 'ambush_wait', targetId: nearest ? nearest.id : null, score: 0 };
      case 'skirmish_kiter': return kite(nearest, 'kite');
      case 'avenger_ward': return strike(wardThreat || byThreat, 'ward_revenge');
      case 'bloodthirsty': return strike(weakest, 'blood_hunt');
      case 'wild_card': return strike(farthest, 'wild_charge');
      case 'sentinel': {
        const inside = ward ? living.filter((h) => dist(ward, h) <= 6) : [];
        if (!inside.length) return { ...base, action: 'hold', state: 'sentinel_watch', targetId: ward ? ward.id : null, score: 0 };
        return strike(inside.sort((a, b) => dist(ward, a) - dist(ward, b))[0], 'sentinel_watch');
      }
      case 'duelist_weak': return strike(weakest, 'weak_duel');
      default: break;
    }
  }

  // Companion support branches outrank offence unless retreating.
  if (profile.kind === 'companion' && !wantsRetreat) {
    const healSkill = bestSkill(ch.skills, 'heal');
    const hurt = ch.allies.filter((a) => a.hp > 0 && a.hp / a.maxHp < (trait === 'heal_obsessed' ? 0.85 : 0.55))
      .sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || (a.id < b.id ? -1 : 1))[0];
    const selfHurt = hpRatio < 0.4;
    if (healSkill && (hurt || selfHurt) &&
        (profile.tactic === 'heal' || profile.weights.heal >= 1 || (hurt && hurt.hp / hurt.maxHp < 0.3))) {
      const target = hurt || { id: ch.id, x: ch.x, y: ch.y };
      const d = dist(ch, target);
      if (d <= healSkill.range) return { ...base, action: 'heal', state: 'support', targetId: target.id, skillId: healSkill.id, score: round(profile.weights.heal * (1 - (hurt ? hurt.hp / hurt.maxHp : hpRatio))) };
      return { ...base, action: 'chase', state: 'support', targetId: target.id, move: dir(ch, target), score: 0 };
    }
    const shieldSkill = bestSkill(ch.skills, 'shield');
    const threatened = ch.allies.filter((a) => a.hp > 0 && a.threat > 0)
      .sort((a, b) => b.threat - a.threat || (a.id < b.id ? -1 : 1))[0];
    if (shieldSkill && threatened && (profile.tactic === 'protect' || profile.weights.protect >= 2)) {
      const d = dist(ch, threatened);
      if (d <= shieldSkill.range) return { ...base, action: 'protect', state: 'support', targetId: threatened.id, skillId: shieldSkill.id, score: round(profile.weights.protect) };
      return { ...base, action: 'chase', state: 'support', targetId: threatened.id, move: dir(ch, threatened), score: 0 };
    }
  }

  if (!living.length) return { ...base, action: 'idle', state: 'idle', score: 0 };

  // Utility target scoring (aggro): threat + low-hp finish + proximity
  // + focus order, tiny deterministic jitter only breaks near-ties.
  const w = profile.weights;
  let best = null;
  for (const h of living) {
    const d = dist(ch, h);
    let score = w.threat * Math.min(1, h.threat / 100)
      + w.lowHp * (1 - h.hp / h.maxHp)
      + w.proximity * (1 / (1 + d / 10))
      + (profile.tactic === 'focus' && ch.focusTargetId === h.id ? w.focus + 2 : 0)
      + jitter(cfg.seed, tick, ch.id, h.id) * 0.001;
    if (!best || score > best.score || (score === best.score && h.id < best.h.id)) best = { h, d, score };
  }
  const target = best.h;

  if (wantsRetreat && aggression < 0.95) {
    return { ...base, action: 'retreat', state: 'retreat', targetId: target.id, move: dir(target, ch), score: round(best.score) };
  }

  const dmg = bestSkill(ch.skills, 'damage');
  const attackRange = dmg ? Math.max(1.6, Math.min(dmg.range, 2.2)) : 1.6;
  if (best.d > attackRange && !(dmg && best.d <= dmg.range && dmg.range > 2.2)) {
    return { ...base, action: 'chase', state: 'chase', targetId: target.id, move: dir(ch, target), score: round(best.score) };
  }
  if (dmg && best.d <= dmg.range) {
    const utility = clamp01(dmg.power / 200 + (1 - target.hp / target.maxHp) * 0.3 + aggression * 0.2);
    if (utility >= diff.skillThreshold && (trait !== 'heal_obsessed' || dmg.power >= target.hp)) {
      return { ...base, action: 'skill', state: 'attack', targetId: target.id, skillId: dmg.id, score: round(utility) };
    }
  }
  return { ...base, action: 'attack', state: 'attack', targetId: target.id, score: round(best.score) };
}
function bestSkill(skills, kind) {
  let best = null;
  for (const k of skills) {
    if (k.kind !== kind || !k.ready) continue;
    if (!best || k.power > best.power || (k.power === best.power && k.id < best.id)) best = k;
  }
  return best;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function dir(from, to) {
  const dx = to.x - from.x; const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: 0, y: 0 };
  return { x: round(dx / len), y: round(dy / len) };
}
const round = (v) => Math.round(v * 1000000) / 1000000;
const opsFor = (ch) => OPS_BASE + (ch.hostiles.length + ch.allies.length) * OPS_PER_ENTITY + ch.skills.length * OPS_PER_SKILL;

// Dynamic difficulty: bounded step, hysteresis band so it cannot flap.
export function adjustDifficulty(input) {
  const s = snap(input, ['current', 'playerDeaths', 'clearTimeRatio', 'hpRemainingRatio', 'ticksSinceChange']);
  if (!s || !DIFFICULTY.includes(s.current)) return fail('INVALID_INPUT');
  if (!isInt(s.playerDeaths, 0, 1000) || !isNum(s.clearTimeRatio, 0, 100) ||
      !isNum(s.hpRemainingRatio, 0, 1) || !isInt(s.ticksSinceChange, 0, 1000000000)) return fail('INVALID_INPUT');
  const idx = DIFFICULTY.indexOf(s.current);
  const pressure = (1 - s.hpRemainingRatio) + Math.min(1, s.playerDeaths / 3) + Math.min(1, Math.max(0, s.clearTimeRatio - 1));
  let next = idx; let reason = 'hold';
  if (s.ticksSinceChange < 600) reason = 'cooldown';
  else if (pressure < 0.35 && idx < 3) { next = idx + 1; reason = 'too_easy'; }
  else if (pressure > 1.6 && idx > 0) { next = idx - 1; reason = 'too_hard'; }
  return freeze({ ok: true, current: s.current, next: DIFFICULTY[next], changed: next !== idx, reason, pressure: round(pressure), verified: false, applied: false });
}

// ---------- transplantable module ----------

const CONFIG_FIELDS = ['seed', 'difficulty', 'tickBudget', 'maxActors'];
export function createLightAiModule(config) {
  const cfg = snap(config, CONFIG_FIELDS);
  if (!cfg) return fail('INVALID_CONFIG');
  if (!isInt(cfg.seed, 0, 4294967295) || !DIFFICULTY.includes(cfg.difficulty) ||
      !isInt(cfg.tickBudget, 16, 100000) || !isInt(cfg.maxActors, 1, 128)) return fail('INVALID_CONFIG');

  let phase = 'created'; // created -> ready -> disposed
  let ctx = null;
  let cursor = 0;
  let busy = false; // reentry guard for host emitIntent callback
  const attached = new Map(); // id -> { profile, thinkEvery, offset }

  const guard = () => (phase === 'disposed' ? 'DISPOSED' : phase !== 'ready' ? 'NOT_INITIALIZED' : busy ? 'REENTRANT' : null);

  const api = {
    meta: BLOCK_META,
    init(hostCtx) {
      if (phase === 'disposed') return fail('DISPOSED');
      if (phase === 'ready') return freeze({ ok: true, alreadyInitialized: true, verified: false, applied: false });
      // ctx is host-injected (import 0): { hostId, emitIntent? }
      let hostId = null; let emitIntent = null;
      try {
        if (!isPlainObject(hostCtx)) return fail('INVALID_CTX');
        const keys = Reflect.ownKeys(hostCtx);
        if (keys.some((k) => k !== 'hostId' && k !== 'emitIntent')) return fail('INVALID_CTX');
        const dId = Object.getOwnPropertyDescriptor(hostCtx, 'hostId');
        if (!dId || !('value' in dId) || !isId(dId.value)) return fail('INVALID_CTX');
        hostId = dId.value;
        const dEmit = Object.getOwnPropertyDescriptor(hostCtx, 'emitIntent');
        if (dEmit) {
          if (!('value' in dEmit) || typeof dEmit.value !== 'function') return fail('INVALID_CTX');
          emitIntent = dEmit.value;
        }
      } catch { return fail('INVALID_CTX'); }
      ctx = { hostId, emitIntent };
      phase = 'ready';
      return freeze({ ok: true, hostId, verified: false, applied: false });
    },
    attach(characterId, profile) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId)) return fail('INVALID_CHARACTER_ID');
      if (attached.has(characterId)) return fail('ALREADY_ATTACHED');
      if (attached.size >= cfg.maxActors) return fail('MAX_ACTORS');
      const p = validProfile(profile);
      if (!p) return fail('INVALID_PROFILE');
      const thinkEvery = DIFFICULTY_PROFILE[cfg.difficulty].reactionTicks;
      attached.set(characterId, { profile: p, thinkEvery, offset: attached.size % thinkEvery });
      return freeze({ ok: true, characterId, attachedCount: attached.size, verified: false, applied: false });
    },
    detach(characterId) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId) || !attached.has(characterId)) return fail('NOT_ATTACHED');
      attached.delete(characterId);
      return freeze({ ok: true, characterId, attachedCount: attached.size, verified: false, applied: false });
    },
    swapProfile(characterId, profile) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId) || !attached.has(characterId)) return fail('NOT_ATTACHED');
      const p = validProfile(profile); // validate fully before replacing: atomic
      if (!p) return fail('INVALID_PROFILE');
      attached.get(characterId).profile = p;
      return freeze({ ok: true, characterId, verified: false, applied: false });
    },
    attachedIds() {
      if (phase === 'disposed') return fail('DISPOSED');
      return freeze({ ok: true, ids: [...attached.keys()].sort(), verified: false, applied: false });
    },
    // state: { tick, characters:[character...] } — only attached ids decide;
    // unattached rows are ignored, attached-but-missing rows hold.
    update(dt, state) {
      const g = guard(); if (g) return fail(g);
      if (!isNum(dt, 0.0001, 0.25)) return fail('INVALID_DT');
      const s = snap(state, ['tick', 'characters']);
      if (!s || !isInt(s.tick, 0, 1000000000)) return fail('INVALID_STATE');
      const rows = snapArray(s.characters, cfg.maxActors);
      if (!rows) return fail('INVALID_STATE');
      const seen = new Set(); const byId = new Map();
      for (const r of rows) {
        const c = validCharacter(r);
        if (!c || seen.has(c.id)) return fail('INVALID_STATE');
        seen.add(c.id); byId.set(c.id, c);
      }
      // Decide within tick budget, round-robin stagger across ticks.
      const ids = [...attached.keys()].sort();
      const intents = [];
      let opsUsed = 0; let deferred = 0;
      const start = ids.length ? cursor % ids.length : 0;
      const ordered = ids.slice(start).concat(ids.slice(0, start));
      let decided = 0;
      for (const id of ordered) {
        const slot = attached.get(id);
        const ch = byId.get(id);
        if (!ch) { intents.push({ characterId: id, action: 'hold', state: 'hold', targetId: null, skillId: null, move: null, score: 0, reason: 'MISSING_STATE' }); continue; }
        const due = (s.tick + slot.offset) % slot.thinkEvery === 0 || ch.hp <= 0;
        if (!due) { intents.push({ characterId: id, action: 'hold', state: 'think_wait', targetId: null, skillId: null, move: null, score: 0 }); continue; }
        const ops = opsFor(ch);
        if (opsUsed + ops > cfg.tickBudget) {
          deferred += 1;
          intents.push({ characterId: id, action: 'hold', state: 'budget_deferred', targetId: null, skillId: null, move: null, score: 0 });
          continue;
        }
        opsUsed += ops; decided += 1;
        intents.push(decideOne(cfg, slot.profile, ch, s.tick));
      }
      cursor = ids.length ? (start + Math.max(1, decided)) % ids.length : 0;
      intents.sort((a, b) => (a.characterId < b.characterId ? -1 : 1));
      const result = freeze({ ok: true, tick: s.tick, intents, opsUsed, tickBudget: cfg.tickBudget, deferred, verified: false, applied: false });
      if (ctx.emitIntent) {
        busy = true;
        try { for (const intent of intents) ctx.emitIntent(intent); }
        catch { return fail('HOST_EMIT_FAILED'); }
        finally { busy = false; }
      }
      return result;
    },
    dispose() {
      if (phase === 'disposed') return freeze({ ok: true, alreadyDisposed: true, verified: false, applied: false });
      phase = 'disposed';
      attached.clear();
      ctx = null;
      return freeze({ ok: true, verified: false, applied: false });
    },
  };
  return freeze({ ok: true, ai: Object.freeze(api), verified: false, applied: false });
}
