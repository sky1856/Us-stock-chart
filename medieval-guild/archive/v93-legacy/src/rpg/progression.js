// RPG 성장 모듈 — 캐릭터(아셀·리아·코르반) 레벨·스킬·호감도와 state.rpg 스키마.
// 순수 함수만: DOM·난수·전역 상태 없음. state 변경은 fsm이 복제본에만 적용한다.
// 구세이브(state.rpg 없음)에도 기본값으로 안전하게 동작한다.
import { GEAR_SLOTS, equipStats, getGear } from './gear.js';

export const RPG_VERSION = 1;
export const CHAR_IDS = Object.freeze(['asel', 'lia', 'korban']);
export const MAX_LEVEL = 10;
export const MAX_ACTIVE_QUESTS = 2;

// 누적 경험치 → 레벨. Lv2=25(정상 무역 2턴), Lv3=60, Lv4=110, Lv5=175 …
export const XP_TABLE = Object.freeze([0, 25, 60, 110, 175, 255, 350, 460, 585, 725]);

export const CHAR_BASE = Object.freeze({
  asel: Object.freeze({ name: '아셀', role: '주인공 상인 · 장부', hp: 28, atk: 7, def: 2, speed: 4 }),
  lia: Object.freeze({ name: '리아', role: '소문상 · 시세', hp: 18, atk: 4, def: 1, speed: 5 }),
  korban: Object.freeze({ name: '코르반', role: '은빛 길드 · 호위', hp: 32, atk: 8, def: 3, speed: 3 }),
});

// 스킬은 레벨 도달 시 자동 습득. 모든 효과는 아래 선택자에서 실제 수치에 반영된다.
export const SKILLS = Object.freeze({
  asel: Object.freeze([
    Object.freeze({ id: 'bargain', lv: 2, name: '흥정의 혀', desc: '모든 매입가 −3%' }),
    Object.freeze({ id: 'quartermaster', lv: 3, name: '수레지기', desc: '적재 +2칸' }),
    Object.freeze({ id: 'ledger_eye', lv: 5, name: '장부의 눈', desc: '모든 매도가 +2%' }),
  ]),
  lia: Object.freeze([
    Object.freeze({ id: 'market_eye', lv: 2, name: '시세 꿰뚫기', desc: '모든 매도가 +3%' }),
    Object.freeze({ id: 'rumor_net', lv: 3, name: '소문망', desc: '소문 구입가 −10%' }),
    Object.freeze({ id: 'lucky_charm', lv: 5, name: '행운의 부적', desc: '전리품 드롭 운 +1' }),
  ]),
  korban: Object.freeze([
    Object.freeze({ id: 'guard_stance', lv: 2, name: '철벽 방패', desc: '코르반 방어 +2 · 최대 체력 +6' }),
    Object.freeze({ id: 'intimidate', lv: 3, name: '위압', desc: '코르반 공격 +2' }),
    Object.freeze({ id: 'vanguard', lv: 5, name: '선봉', desc: '코르반 속도 +1 (도주 유리)' }),
  ]),
});

export const SKILL_BY_ID = new Map();
for (const id of CHAR_IDS) for (const sk of SKILLS[id]) SKILL_BY_ID.set(sk.id, { ...sk, owner: id });

export const PARTNER_SKILLS = Object.freeze({
  cleave: Object.freeze({ id: 'cleave', owner: 'korban', name: '회전 베기', desc: '적 전체에 코르반 공격력의 90% 피해' }),
  rally: Object.freeze({ id: 'rally', owner: 'asel', name: '장부의 외침', desc: '아군 전체 최대 체력의 25% 회복' }),
  hex: Object.freeze({ id: 'hex', owner: 'lia', name: '소문의 저주', desc: '적 전체 방어 −2, 고정 2 피해' }),
});

/* ── 스키마 ─────────────────────────────────────────────── */

export function createCharState() {
  return { xp: 0, affinity: 0, skills: [] };
}

/** 심연 던전 기본값 — dungeon/schema.js의 createDungeonState와 같은 형태(폴더 경계 유지: rpg는 다른 폴더를 import하지 않는다). */
export function createDungeonDefaults() {
  return {
    version: 1,
    equipped: { weapon: null, helmet: null, armor: null, gloves: null, ring: null, boots: null },
    inventory: [], stones: 0, seq: 0, bestFloor: 0, runs: 0, clears: 0, kills: 0, bossKills: 0, legendary: 0, salvaged: 0,
    materials: { herb: 0, crystal: 0, bone_dust: 0, iron_scrap: 0, salt_shard: 0, ember: 0, abyss_essence: 0 },
    gems: { ruby: 0, sapphire: 0, emerald: 0, topaz: 0, amethyst: 0, diamond: 0 },
    gemTxSeq: 0, processedGemTxIds: [], eventSeq: 0, claimedEventIds: [], activeShrines: [], enhanceTries: 0,
    elixirGuard: false, forgeBonus: { atk: 0, def: 0 },
    merc: { roster: [], active: [] },
    comp: { joined: { kaela: false, sera: false, valen: false }, active: [], xp: { kaela: { xp: 0 }, sera: { xp: 0 }, valen: { xp: 0 } }, affinity: { kaela: 0, sera: 0, valen: 0 } },
    story: { seen: [], choices: {}, unseen: [] },
    elixir: false, activeRun: null,
  };
}

export function createRpgState() {
  return {
    version: RPG_VERSION,
    chars: { asel: createCharState(), lia: createCharState(), korban: createCharState() },
    inventory: [],                 // 보유 장비 id 목록(중복 허용)
    equipped: { weapon: null, armor: null, wagon: null, relic: null },
    activeQuests: [],              // [{ instanceId, questId, progress:{count}, done, claimed, acceptedTurn }] (뮤즈 quests.js 스키마)
    claimedRewardIds: [],          // 지급 완료 보상 id (`${questId}:${instId}`)
    lastCompletedTurnByQuest: {},  // 의뢰별 반복 쿨다운 기준 턴
    combat: null,                  // 진행 중 전투 { battle, ctx, ... }
    claimedLootIds: [],            // 전투 전리품 멱등 키
    seq: 0,                        // 의뢰 인스턴스 id 시퀀스
    totals: { quests: 0, battles: 0, wins: 0 },
    dungeon: createDungeonDefaults(), // 심연 던전 — 장비 6슬롯 인벤토리·강화석·원정 기록(구세이브엔 없어도 기본값)
    heroClass: 'warrior',           // 주인공 클래스: warrior(잿빛 기사) · mage(화염 마법사) · rogue(그림자 암살자) · ranger(궁수·활 bow)
    heroGender: 'M',                // 주인공 성별: 'M' | 'F' (2.5D 실사 스프라이트 선택 — Batch 3)
    heroName: '아셀',               // Batch 5 — 모닥불 캐릭터 선택 화면에서 입력한 모험자 이름
    guild: null,                    // Batch 2~3 — 업적·심연균열·패시브/오브/젬·거점 시설·정예 도감·시련·세력·전술·전리품 필터·룬워드 (dungeon/guild_modules.js가 정규화)
  };
}

/** 읽기용 — state.rpg가 없거나 일부만 있어도(구세이브) 기본값을 채워 돌려준다. 원본 불변. */
export function rpgOf(state) {
  const base = createRpgState();
  const r = state && state.rpg;
  if (!r || typeof r !== 'object') return base;
  const out = { ...base, ...r };
  out.chars = { ...base.chars };
  for (const id of CHAR_IDS) {
    const c = (r.chars && r.chars[id]) || {};
    out.chars[id] = {
      xp: num(c.xp), affinity: clamp(num(c.affinity), 0, 100),
      skills: Array.isArray(c.skills) ? [...c.skills] : [],
    };
  }
  out.inventory = Array.isArray(r.inventory) ? [...r.inventory] : [];
  out.equipped = { ...base.equipped, ...(r.equipped || {}) };
  out.activeQuests = Array.isArray(r.activeQuests) ? r.activeQuests.map((q) => ({
    ...q,
    progress: { count: num(q.progress && q.progress.count, num(q.progress, 0)) },
    done: q.done === true,
    claimed: q.claimed === true,
  })) : [];
  out.claimedRewardIds = Array.isArray(r.claimedRewardIds) ? [...r.claimedRewardIds] : [];
  out.lastCompletedTurnByQuest = { ...(r.lastCompletedTurnByQuest || {}) };
  out.claimedLootIds = Array.isArray(r.claimedLootIds) ? [...r.claimedLootIds] : [];
  out.totals = { ...base.totals, ...(r.totals || {}) };
  out.seq = num(r.seq);
  out.dungeon = r.dungeon && typeof r.dungeon === 'object' ? r.dungeon : createDungeonDefaults(); // 상세 정규화는 fsm.ensureDungeon(dungeon/schema.js)이 수행
  out.heroClass = ['warrior', 'mage', 'rogue', 'ranger'].includes(r.heroClass) ? r.heroClass : 'warrior';
  out.heroGender = r.heroGender === 'F' ? 'F' : 'M'; // Batch 3 — 구세이브(없음)는 남성 'M'
  out.heroName = typeof r.heroName === 'string' && r.heroName.trim() ? r.heroName.trim().slice(0, 12) : '아셀';
  out.guild = r.guild && typeof r.guild === 'object' ? r.guild : null; // 상세 정규화는 fsm.ensureDungeon / dungeon/guild_modules.js
  out.version = RPG_VERSION;
  return out;
}

/** state에 rpg를 보장(구세이브 마이그레이션). 원본을 고쳐 돌려준다. */
export function ensureRpg(state) {
  if (!state || typeof state !== 'object') return state;
  const cur = state.rpg && typeof state.rpg === 'object' ? state.rpg : {};
  state.rpg = rpgOf({ rpg: cur });
  // 저장된 skills가 레벨과 어긋나면 레벨 기준으로 보정한다.
  for (const id of CHAR_IDS) {
    const lv = levelFromXp(state.rpg.chars[id].xp);
    state.rpg.chars[id].skills = skillsUpTo(id, lv).map((sk) => sk.id);
  }
  if (!state.partners || typeof state.partners !== 'object') state.partners = {};
  return state;
}

/* ── 레벨 ───────────────────────────────────────────────── */

export function xpForLevel(lv) {
  const L = clamp(Math.floor(num(lv, 1)), 1, MAX_LEVEL);
  return XP_TABLE[L - 1];
}

export function levelFromXp(xp) {
  const v = Math.max(0, num(xp));
  let lv = 1;
  for (let i = 1; i < XP_TABLE.length; i++) if (v >= XP_TABLE[i]) lv = i + 1;
  return lv;
}

export function xpProgress(xp) {
  const v = Math.max(0, num(xp));
  const level = levelFromXp(v);
  if (level >= MAX_LEVEL) return { level, into: v - xpForLevel(MAX_LEVEL), need: 0, pct: 1 };
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, into: v - base, need: next - base, pct: (v - base) / Math.max(1, next - base) };
}

export function levelOf(state, id) {
  const r = rpgOf(state);
  return levelFromXp(r.chars[id] ? r.chars[id].xp : 0);
}

export function xpOf(state, id) {
  const r = rpgOf(state);
  return r.chars[id] ? r.chars[id].xp : 0;
}

export function affinityOf(state, id) {
  const r = rpgOf(state);
  return r.chars[id] ? r.chars[id].affinity : 0;
}

/* ── 스킬 ───────────────────────────────────────────────── */

export function skillsUpTo(id, level) {
  return (SKILLS[id] || []).filter((sk) => level >= sk.lv);
}

export function skillsOf(state, id) {
  const lv = levelOf(state, id);
  return (SKILLS[id] || []).map((sk) => ({ ...sk, unlocked: lv >= sk.lv }));
}

export function hasSkill(state, skillId) {
  const meta = SKILL_BY_ID.get(skillId);
  if (!meta) return false;
  return levelOf(state, meta.owner) >= meta.lv;
}

/** 레벨업 시 새로 열린 스킬을 char.skills에 기록. fsm이 복제 상태에 호출. */
export function syncSkills(state, id) {
  const r = state.rpg && state.rpg.chars[id];
  if (!r) return [];
  const lv = levelFromXp(r.xp);
  const unlocked = skillsUpTo(id, lv).map((sk) => sk.id);
  const before = new Set(r.skills || []);
  r.skills = unlocked;
  return unlocked.filter((x) => !before.has(x));
}

/** 경험치 지급(복제 상태 전용). state.rpg가 없으면 아무것도 하지 않는다(시뮬 기준선). */
export function addXp(state, id, amount) {
  const n = Math.max(0, num(amount));
  if (!state || !state.rpg || !state.rpg.chars[id] || n <= 0) return { before: null, after: null, leveled: false, newSkills: [] };
  const c = state.rpg.chars[id];
  const before = levelFromXp(c.xp);
  const cap = XP_TABLE[XP_TABLE.length - 1];
  c.xp = Math.min(cap, Math.max(0, num(c.xp)) + n);
  const after = levelFromXp(c.xp);
  const newSkills = syncSkills(state, id);
  return { before, after, leveled: after > before, newSkills };
}

/** 모든 캐릭터에게 경험치. 반환: 레벨업 목록 [{id, before, after, newSkills}]. */
export function grantXp(state, gains) {
  const ups = [];
  for (const id of CHAR_IDS) {
    const g = typeof gains === 'number' ? gains : (gains && gains[id]) || 0;
    const r = addXp(state, id, g);
    if (r.leveled) ups.push({ id, ...r });
  }
  return ups;
}

export function addAffinity(state, id, amount) {
  if (!state || !state.rpg || !state.rpg.chars[id]) return;
  const c = state.rpg.chars[id];
  c.affinity = clamp(num(c.affinity) + num(amount), 0, 100);
}

/* ── 장비·스킬 효과 → 실제 수치 ─────────────────────────── */

export function equippedIds(state) {
  const r = rpgOf(state);
  return GEAR_SLOTS.map((s) => r.equipped[s]).filter(Boolean);
}

export function equippedStats(state) {
  return equipStats(equippedIds(state));
}

/** 매입가 배율 — 아셀 '흥정의 혀'(Lv2): −3% */
export function buyPriceMult(state) {
  return hasSkill(state, 'bargain') ? 0.97 : 1;
}

/** 매도가 배율 — 리아 '시세 꿰뚫기'(Lv2): +3%, 아셀 '장부의 눈'(Lv5): +2% */
export function sellPriceMult(state) {
  let m = 1;
  if (hasSkill(state, 'market_eye')) m += 0.03;
  if (hasSkill(state, 'ledger_eye')) m += 0.02;
  return m;
}

/** 소문 구입가 배율 — 리아 '소문망'(Lv3): −10% */
export function rumorPriceMult(state) {
  return hasSkill(state, 'rumor_net') ? 0.9 : 1;
}

/** 적재 가산 칸 — 아셀 '수레지기'(+2) + 장착 마차 파츠 cargo */
export function capacityBonus(state) {
  let b = 0;
  if (hasSkill(state, 'quartermaster')) b += 2;
  b += equippedStats(state).cargo;
  return b;
}

/** 드롭 운 — 장착 유물 luck + 리아 '행운의 부적'(+1) */
export function lootLuck(state) {
  let l = equippedStats(state).luck;
  if (hasSkill(state, 'lucky_charm')) l += 1;
  return l;
}

/** 상점 신뢰 할인용 신뢰 — 장착 유물 trust 가산 */
export function shopTrust(state) {
  return num(state && state.trust) + equippedStats(state).trust;
}

/** 전투 파티 스탯 — 기본 + 레벨 + 스킬 + 장비(주인공 아셀에게 atk/def/speed 합산) */
export function partyStats(state) {
  const gs = equippedStats(state);
  return CHAR_IDS.map((id) => {
    const base = CHAR_BASE[id];
    const L = levelOf(state, id);
    let hp = base.hp + 2 * (L - 1);
    let atk = base.atk + Math.floor((L - 1) / 2);
    let def = base.def + Math.floor((L - 1) / 3);
    let speed = base.speed + Math.floor((L - 1) / 4);
    if (id === 'korban') {
      if (hasSkill(state, 'guard_stance')) { def += 2; hp += 6; }
      if (hasSkill(state, 'intimidate')) atk += 2;
      if (hasSkill(state, 'vanguard')) speed += 1;
    }
    if (id === 'asel') { atk += gs.atk; def += gs.def; speed += gs.speed; }
    return { id, name: base.name, hp, maxHp: hp, atk, def, speed };
  });
}

/** 전투에서 쓸 파트너 스킬 — 코르반(생존 시) → 아셀 → 리아 순. */
export function partnerSkillFor(battle) {
  const alive = new Set((battle && battle.party || []).filter((u) => u.hp > 0).map((u) => u.id));
  if (alive.has('korban')) return PARTNER_SKILLS.cleave;
  if (alive.has('asel')) return PARTNER_SKILLS.rally;
  if (alive.has('lia')) return PARTNER_SKILLS.hex;
  return PARTNER_SKILLS.cleave;
}

/* ── 장비 상점·장착 도우미(읽기 전용) ───────────────────── */

export const CITY_SHOP_COEF = Object.freeze({ arden: 1.0, saltmier: 0.95, velkar: 0.9, miren: 1.05, castel: 1.15 });

export function cityShopCoef(city) {
  return CITY_SHOP_COEF[city] || 1;
}

export function ownsGear(state, itemId) {
  return rpgOf(state).inventory.includes(itemId);
}

export function isEquipped(state, itemId) {
  const r = rpgOf(state);
  return GEAR_SLOTS.some((s) => r.equipped[s] === itemId);
}

export function gearCount(state, itemId) {
  return rpgOf(state).inventory.filter((x) => x === itemId).length;
}

export function equippedList(state) {
  const r = rpgOf(state);
  return GEAR_SLOTS.map((slot) => ({ slot, item: r.equipped[slot] ? getGear(r.equipped[slot]) : null }));
}

/* ── 의뢰 도우미 ────────────────────────────────────────── */

// 도시 의뢰 → 전투 조우(뮤즈 combat ENEMY_TEMPLATES 키). 탐사·현상수배는 전투로 진행된다.
export const QUEST_ENCOUNTERS = Object.freeze({
  q_bounty_miren_1: Object.freeze(['bandit']),
  q_bounty_velkar_1: Object.freeze(['bandit', 'bandit']),
  q_bounty_castel_1: Object.freeze(['bandit_chief']),
  q_ruin_arden_1: Object.freeze(['bandit']),
  q_ruin_saltmier_1: Object.freeze(['pirate']),
  q_ruin_velkar_1: Object.freeze(['bandit_chief', 'bandit']),
  q_escort_miren_1: Object.freeze([]),
  q_escort_arden_1: Object.freeze([]),
  q_escort_castel_1: Object.freeze([]),
  q_escort_saltmier_1: Object.freeze([]),
});

export function encounterFor(questId) {
  return QUEST_ENCOUNTERS[questId] || Object.freeze(['bandit']);
}

export function questAcceptCtx(state) {
  const r = rpgOf(state);
  return {
    trust: num(state && state.trust),
    awe: num(state && state.awe),
    turn: num(state && state.turn),
    activeQuestIds: r.activeQuests.map((q) => q.questId),
    lastCompletedTurnByQuest: r.lastCompletedTurnByQuest,
  };
}

export function findActiveQuest(state, instanceId) {
  return rpgOf(state).activeQuests.find((q) => String(q.instanceId) === String(instanceId)) || null;
}

function num(v, d = 0) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
