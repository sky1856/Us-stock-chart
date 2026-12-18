// guild_modules.js — 《다크 솔트 1》 Batch 2 (블록 6~10) 뮤즈 모듈 어댑터.
// state.rpg.guild 하나에 업적(#83)·심연 균열(#84)·패시브/오브/젬(#78 poe)·거점 시설(#86)·정예 도감(#88)을 격리한다.
// 모든 뮤즈 모듈은 순수 함수(입력 불변)이고, 이 파일은 그 결과를 state.rpg.guild에 어떻게 저장·해석할지만 정한다.
// DOM·Math.random 없음. 난수는 호출자가 넘긴 시드 rng만 사용한다.
import * as Achievements from '../rpg/achievements.js';
import * as EndgameAbyss from '../rpg/endgame_abyss.js';
import * as PoeGems from '../rpg/poe_gems_orbs.js';
import * as GuildBase from '../rpg/guild_base.js';
import * as MonsterBestiary from '../rpg/monster_bestiary.js';
// Batch 3 (블록 11~15) 뮤즈 모듈 — seasons_trials·faction_reputation·mercenary_tactics·loot_filter_codex·enchant_runewords
import * as SeasonsTrials from '../rpg/seasons_trials.js';
import * as FactionReputation from '../rpg/faction_reputation.js';
import * as MercenaryTactics from '../rpg/mercenary_tactics.js';
import * as LootFilterCodex from '../rpg/loot_filter_codex.js';
import * as EnchantRunewords from '../rpg/enchant_runewords.js';

export const GUILD_MODULES = Object.freeze({ Achievements, EndgameAbyss, PoeGems, GuildBase, MonsterBestiary, SeasonsTrials, FactionReputation, MercenaryTactics, LootFilterCodex, EnchantRunewords });
export { Achievements, EndgameAbyss, PoeGems, GuildBase, MonsterBestiary, SeasonsTrials, FactionReputation, MercenaryTactics, LootFilterCodex, EnchantRunewords };

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const int = (v, d = 0, lo = 0, hi = Number.MAX_SAFE_INTEGER) => Math.min(hi, Math.max(lo, Math.floor(num(v, d))));

/* ── 본체 적 ↔ 뮤즈 도감/종족 매핑 ─────────────────────────────── */
// achievements.js MONSTERS 카탈로그(20종)로 본체 적 5종을 대표 매핑한다.
export const ENEMY_TO_CODEX = Object.freeze({
  skeleton_warrior: 'crypt_skeleton',
  skeleton_archer: 'crypt_skeleton',
  skeleton_champion: 'bandit_brute',
  corrupted_demon: 'ash_wraith',
  azgorath: 'gray_dragon',
});
// monster_bestiary.js SPECIES(4종) — 한 처치가 업적 도감과 정예 도감에 각각 1회만 기록된다.
export const ENEMY_TO_SPECIES = Object.freeze({
  skeleton_warrior: 'undead',
  skeleton_archer: 'undead',
  skeleton_champion: 'undead',
  corrupted_demon: 'demon',
  azgorath: 'abyssal',
});
// 본체 전설 장비 id → achievements.js LEGENDS 카탈로그 id
export const LEGEND_TO_CODEX = Object.freeze({
  dg_l_hellfire: 'legend_ember_throne',
  dg_l_doom: 'legend_broken_oath',
  dg_l_crown: 'legend_salt_crown',
  dg_l_cuirass: 'legend_ash_ledger',
  dg_l_grip: 'legend_first_coin',
  dg_l_signet: 'legend_silent_bell',
  dg_l_treads: 'legend_gray_map',
});
const LEGEND_IDS = Achievements.LEGENDS.map((l) => l.id);
export function legendCodexIdOf(itemId) {
  if (!itemId) return null;
  if (LEGEND_TO_CODEX[itemId]) return LEGEND_TO_CODEX[itemId];
  let h = 7;
  for (let i = 0; i < itemId.length; i += 1) h = (h * 31 + itemId.charCodeAt(i)) >>> 0;
  return LEGEND_IDS[h % LEGEND_IDS.length] || null;
}

/* ── state.rpg.guild 기본형 ───────────────────────────────────── */
// 시작 보조 젬 4종(길드 창고 지급분) — 스킬 젬 링크 UI에서 바로 쓸 수 있다.
const STARTER_SUPPORT_GEMS = Object.freeze({ added_fire: 1, faster_attacks: 1, elemental_damage: 1, spell_echo: 1 });

export function createGuildModulesState() {
  const base = GuildBase.createGuildBase();
  return {
    version: 1,
    seq: { drop: 0, kill: 0, battle: 0, action: 0, event: 0, duel: 0, charm: 0 },
    processedDropIds: [],
    counters: { deaths: 0, escapes: 0, escortDone: 0, rumorsHeard: 0, tradesDone: 0, silverEarned: 0, maxCombo: 0 },
    // #83 업적·도감·영구 패시브
    achievements: Achievements.createState(),
    // #84 무한 심연 균열(아즈고라스 처치 후 해금, 1~20단계)
    abyss: EndgameAbyss.emptyAbyssProgress(),
    // #78 poe — 패시브 트리·오브 지갑·스킬 젬 링크
    passives: PoeGems.createPassiveState(0),
    orbs: Object.fromEntries(PoeGems.ORBS.map((o) => [o.id, 0])),
    orbSeq: 0,
    supportGems: { ...STARTER_SUPPORT_GEMS },
    gemLinks: {},
    // #86 거점 5시설(0~5단계)
    base,
    // #88 정예 어픽스·종족·도감
    bestiary: MonsterBestiary.createBestiaryState(),
    // 솔로 시작 → 순차 합류하는 기본 동료(리아·코르반)
    roster: { lia: false, korban: false },
    // ── Batch 3 (블록 11~15) ──────────────────────────────────
    // #87 시즌 시련 — 전투 직접 기록 영수증(combat_direct)만 인정, 완료·칭호·유물·영수증 원장 원자 저장
    trials: SeasonsTrials.createTrialState(),
    // #90 세력 평판·길드 계급 — 4대 세력(-1000~1000) · 해금 의뢰
    factions: FactionReputation.createFactionState(),
    // #89 용병 전술 스탠스·합동 콤보 — eventId당 1회 멱등
    tactics: MercenaryTactics.createTacticsState('vanguard'),
    // #91 전리품 필터·자동 분해 — 자동 분해 기본 꺼짐(autoDismantle:false)
    lootFilter: { settings: { ...LootFilterCodex.DEFAULT_LOOT_SETTINGS } },
    // #92 룬 인벤토리(개수) · 처리 기록 (소켓은 장비 인스턴스의 socketCount/runes)
    runes: { inventory: {}, log: [] },
  };
}

/** 저장본·구세이브(state.rpg.guild 없음) 정규화 — 항상 JSON 직렬화 가능한 새 객체. */
export function normalizeGuildModules(g) {
  const base = createGuildModulesState();
  const src = g && typeof g === 'object' ? g : {};
  const out = { ...base, ...src };
  out.version = 1;
  out.seq = { ...base.seq, ...(src.seq && typeof src.seq === 'object' ? src.seq : {}) };
  for (const k of Object.keys(out.seq)) out.seq[k] = int(out.seq[k], 0);
  out.processedDropIds = Array.isArray(src.processedDropIds) ? [...new Set(src.processedDropIds.map(String))].slice(-300) : [];
  out.counters = { ...base.counters };
  const c = src.counters && typeof src.counters === 'object' ? src.counters : {};
  for (const k of Object.keys(out.counters)) out.counters[k] = Math.max(0, num(c[k], 0));
  out.achievements = Achievements.normalizeState(src.achievements);
  // #84 심연 균열
  const ab = src.abyss && typeof src.abyss === 'object' ? src.abyss : {};
  const cleared = Array.isArray(ab.clearedStages) ? ab.clearedStages.filter((s) => EndgameAbyss.validStage(s)) : [];
  const counts = {};
  if (ab.clearCounts && typeof ab.clearCounts === 'object') {
    for (const [k, v] of Object.entries(ab.clearCounts)) if (EndgameAbyss.validStage(Number(k))) counts[String(Number(k))] = int(v, 0);
  }
  out.abyss = {
    highestCleared: int(ab.highestCleared, 0, 0, EndgameAbyss.ABYSS_MAX_STAGE),
    clearedStages: [...new Set(cleared)].sort((a, b) => a - b),
    clearCounts: counts,
    totalClears: int(ab.totalClears, 0),
    claimedMilestones: Array.isArray(ab.claimedMilestones) ? [...new Set(ab.claimedMilestones.map(String))] : [],
    processedCompletionIds: Array.isArray(ab.processedCompletionIds) ? [...new Set(ab.processedCompletionIds.map(String))].slice(-150) : [],
  };
  // #78 패시브
  const ps = src.passives && typeof src.passives === 'object' ? src.passives : null;
  if (ps && Array.isArray(ps.allocated)) {
    const allocated = [...new Set([PoeGems.START_NODE, ...ps.allocated.filter((id) => typeof id === 'string' && PoeGems.NODE_BY_ID[id])])];
    const total = int(ps.totalPoints, 0);
    out.passives = { totalPoints: Math.max(total, allocated.length - 1), availablePoints: Math.max(0, total - (allocated.length - 1)), allocated };
  } else out.passives = PoeGems.createPassiveState(0);
  // #78 오브 지갑
  out.orbs = {};
  for (const o of PoeGems.ORBS) out.orbs[o.id] = int(src.orbs && src.orbs[o.id], 0);
  out.orbSeq = int(src.orbSeq, 0);
  // #78 보조 젬 · 스킬 젬 링크
  const sg = src.supportGems && typeof src.supportGems === 'object' ? src.supportGems : base.supportGems;
  out.supportGems = {};
  for (const gd of PoeGems.SUPPORT_GEMS) out.supportGems[gd.id] = int(sg[gd.id], 0);
  out.gemLinks = {};
  if (src.gemLinks && typeof src.gemLinks === 'object') {
    for (const [skillId, list] of Object.entries(src.gemLinks)) {
      if (!Array.isArray(list)) continue;
      const clean = list.filter((id) => PoeGems.GEM_BY_ID[id]).slice(0, PoeGems.MAX_LINKS - 1);
      if (clean.length) out.gemLinks[String(skillId)] = [...new Set(clean)];
    }
  }
  // #86 거점
  out.base = GuildBase.normalizeBase(src.base);
  // #88 도감
  out.bestiary = MonsterBestiary.createBestiaryState();
  const be = src.bestiary && typeof src.bestiary === 'object' ? src.bestiary : null;
  if (be) {
    if (be.kills && typeof be.kills === 'object') {
      for (const sp of MonsterBestiary.SPECIES) if (be.kills[sp.id] != null) out.bestiary.kills[sp.id] = int(be.kills[sp.id], 0, 0, 1000000);
    }
    if (be.seenKillIds && typeof be.seenKillIds === 'object') out.bestiary.seenKillIds = { ...be.seenKillIds };
    if (be.claimedTier && typeof be.claimedTier === 'object') {
      for (const sp of MonsterBestiary.SPECIES) if (Number.isFinite(Number(be.claimedTier[sp.id]))) out.bestiary.claimedTier[sp.id] = int(be.claimedTier[sp.id], -1, -1, MonsterBestiary.BESTIARY_TIERS.length - 1);
    }
  }
  // 솔로 시작 → 순차 합류 기본 동료
  out.roster = { lia: !!(src.roster && src.roster.lia), korban: !!(src.roster && src.roster.korban) };
  // ── Batch 3 (블록 11~15) 구세이브·손상 저장본 정규화 ────────────────
  // #87 시즌 시련 상태 — 배열·문자열만 허용, 깨진 값은 기본값으로
  {
    const tr = src.trials && typeof src.trials === 'object' ? src.trials : {};
    out.trials = {
      completedTrials: Array.isArray(tr.completedTrials)
        ? tr.completedTrials.filter((e) => typeof e === 'string' || (e && typeof e.trialId === 'string')).map((e) => (typeof e === 'string' ? { trialId: e, seasonId: null } : { trialId: e.trialId, seasonId: e.seasonId || null })).slice(-60)
        : [],
      titles: Array.isArray(tr.titles) ? [...new Set(tr.titles.filter((x) => typeof x === 'string'))] : [],
      relics: Array.isArray(tr.relics) ? [...new Set(tr.relics.filter((x) => typeof x === 'string'))] : [],
      processedReceiptIds: Array.isArray(tr.processedReceiptIds) ? [...new Set(tr.processedReceiptIds.filter((x) => typeof x === 'string'))].slice(-120) : [],
    };
  }
  // #90 세력 평판 — 모듈 기본형(4대 세력, -1000~1000 클램프) + 해금 의뢰 원장
  {
    const fs = src.factions && typeof src.factions === 'object' ? src.factions : {};
    const baseF = FactionReputation.createFactionState(fs.reputation && typeof fs.reputation === 'object' ? fs.reputation : {});
    const known = new Set(FactionReputation.FACTION_QUESTS.map((q) => q.id));
    baseF.unlockedQuestIds = Array.isArray(fs.unlockedQuestIds) ? [...new Set(fs.unlockedQuestIds.filter((id) => known.has(id)))] : [];
    out.factions = baseF;
  }
  // #89 용병 전술 — normalizeTacticsState(중복 eventId·미지 쿨다운 제거)
  out.tactics = MercenaryTactics.normalizeTacticsState(src.tactics);
  // #91 전리품 필터 — 프리셋 유효성 검증, 자동 분해는 명시적 true일 때만 유지(기본 꺼짐)
  {
    const lf = src.lootFilter && typeof src.lootFilter === 'object' ? src.lootFilter : {};
    const st0 = lf.settings && typeof lf.settings === 'object' ? lf.settings : {};
    const preset = LootFilterCodex.getPreset(st0.preset) ? st0.preset : LootFilterCodex.DEFAULT_LOOT_SETTINGS.preset;
    out.lootFilter = { settings: { preset, autoDismantle: st0.autoDismantle === true } };
  }
  // #92 룬 인벤토리 — 룬 15종 id별 음이 아닌 정수 개수 · 처리 기록 최근 40건
  {
    const ru = src.runes && typeof src.runes === 'object' ? src.runes : {};
    const inv = {};
    if (ru.inventory && typeof ru.inventory === 'object') {
      for (const rune of EnchantRunewords.RUNES) {
        const n = Math.floor(num(ru.inventory[rune.id], 0));
        if (n > 0) inv[rune.id] = Math.min(9999, n);
      }
    }
    out.runes = { inventory: inv, log: Array.isArray(ru.log) ? ru.log.filter((x) => typeof x === 'string').slice(-40) : [] };
  }
  return out;
}

/* ── 읽기 도우미 ─────────────────────────────────────────────── */
/** state → 정규화된 guild (원본 불변). */
export function guildOf(state) {
  const r = state && state.rpg && typeof state.rpg === 'object' ? state.rpg : null;
  return normalizeGuildModules(r ? r.guild : null);
}

export function guildLevelOf(state) {
  const r = state && state.rpg && typeof state.rpg === 'object' ? state.rpg : {};
  const xp = r.chars && r.chars.asel ? num(r.chars.asel.xp) : 0;
  let lvl = 1;
  const table = [0, 25, 60, 110, 175, 255, 350, 460, 585, 725];
  for (let i = 1; i < table.length; i += 1) if (xp >= table[i]) lvl = i + 1;
  const dg = r.dungeon || {};
  return Math.max(1, lvl + int(dg.clears, 0) * 2 + Math.floor(int(dg.bossKills, 0) / 3));
}

/** 업적 평가에 넘길 누적 지표(본체 상태에서 파생). */
export function achievementStatsOf(state) {
  const r = state && state.rpg && typeof state.rpg === 'object' ? state.rpg : {};
  const dg = r.dungeon || {};
  const g = normalizeGuildModules(r.guild);
  const c = g.counters;
  const joined = dg.comp && dg.comp.joined ? Object.values(dg.comp.joined).filter(Boolean).length : 0;
  const mercs = dg.merc && Array.isArray(dg.merc.roster) ? dg.merc.roster.length : 0;
  return {
    kills: int(dg.kills, 0),
    bossKills: int(dg.bossKills, 0),
    questsDone: int(r.totals && r.totals.quests, 0),
    tradesDone: Math.floor(num(c.tradesDone)),
    silverEarned: Math.max(0, num(c.silverEarned)),
    silverHeld: Math.max(0, num(state && state.silver)),
    daysSurvived: int(state && state.turn, 0),
    companions: joined + mercs + (g.roster.lia ? 1 : 0) + (g.roster.korban ? 1 : 0),
    legendItems: int(dg.legendary, 0),
    maxCombo: Math.floor(num(c.maxCombo)),
    deaths: Math.floor(num(c.deaths)),
    escapes: Math.floor(num(c.escapes)),
    escortDone: Math.floor(num(c.escortDone)),
    rumorsHeard: Math.floor(num(c.rumorsHeard)),
  };
}

/** 업적 재평가 — 새로 해금된 id 배열을 돌려준다(state의 guild.achievements 갱신). */
export function evaluateGuildAchievements(state) {
  const g = normalizeGuildModules(state.rpg && state.rpg.guild);
  const res = Achievements.evaluate(g.achievements, achievementStatsOf(state));
  g.achievements = res.state;
  if (state.rpg) state.rpg.guild = g;
  return res.newlyUnlocked;
}

export function achievementBonusOf(guild) {
  return Achievements.passiveBonuses(guild && guild.achievements);
}

/** 도감에서 수령한 정예 보너스 합계(claimBestiaryBonus로 올린 claimedTier에서 파생). */
export function bestiaryClaimedBonus(guild) {
  const claimed = (guild && guild.bestiary && guild.bestiary.claimedTier) || {};
  let dmgBonusPct = 0, dropBonusPct = 0;
  for (const sp of MonsterBestiary.SPECIES) {
    const t = claimed[sp.id];
    if (Number.isInteger(t) && t >= 0 && MonsterBestiary.BESTIARY_TIERS[t]) {
      dmgBonusPct += MonsterBestiary.BESTIARY_TIERS[t].dmgBonusPct;
      dropBonusPct += MonsterBestiary.BESTIARY_TIERS[t].dropBonusPct;
    }
  }
  return { dmgBonusPct, dropBonusPct };
}

export function passiveTotalsOf(guild) {
  return PoeGems.passiveTotals((guild && guild.passives && guild.passives.allocated) || []);
}

/** 패시브 포인트 예산 = (레벨-1) + 보스 처치 + 심연 클리어×2. */
export function passiveBudgetOf(state) {
  const r = state && state.rpg && typeof state.rpg === 'object' ? state.rpg : {};
  const xp = r.chars && r.chars.asel ? num(r.chars.asel.xp) : 0;
  let lvl = 1;
  const table = [0, 25, 60, 110, 175, 255, 350, 460, 585, 725];
  for (let i = 1; i < table.length; i += 1) if (xp >= table[i]) lvl = i + 1;
  const dg = r.dungeon || {};
  return Math.max(0, (lvl - 1) + int(dg.bossKills, 0) + int(dg.clears, 0) * 2);
}

/** 패시브 가용 포인트를 예산과 동기화(할당분은 유지). */
export function syncPassivePoints(guild, state) {
  const budget = passiveBudgetOf(state);
  const p = guild.passives || PoeGems.createPassiveState(0);
  const spent = Math.max(0, (Array.isArray(p.allocated) ? p.allocated.length : 1) - 1);
  guild.passives = { totalPoints: Math.max(budget, spent), availablePoints: Math.max(0, Math.max(budget, spent) - spent), allocated: Array.isArray(p.allocated) ? p.allocated.slice() : [PoeGems.START_NODE] };
  return guild.passives;
}

/** 심연 균열 해금 상태 — 3막 보스 아즈고라스 처치(dg.clears>0) 후. */
export function abyssUnlockStateOf(state) {
  const dg = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon : {};
  return { bossDefeated: { azgoras: int(dg.clears, 0) > 0 } };
}

export function guildBuffsOf(guild) {
  return GuildBase.guildBuffs((guild && guild.base) || GuildBase.createGuildBase());
}

/** 드롭 운 가산(업적 dropRate·도감 dropBonus·거래소 시설 dropBonusPct → luck 1 = 1%p). */
export function guildLuckBonusOf(guild) {
  const ach = achievementBonusOf(guild);
  const be = bestiaryClaimedBonus(guild);
  const buffs = guildBuffsOf(guild);
  return Math.round(num(ach.dropRate) * 100 + num(be.dropBonusPct) + num(buffs.dropBonusPct) * 100);
}

/* ── #78 오브 크래프팅 어댑터 ─────────────────────────────────── */
// 본체 인벤토리 인스턴스의 오브 표현: { rarity:'normal|magic|rare', mods:[{id,stat,value}] }
export function orbViewOf(inst) {
  if (inst && inst.orbs && typeof inst.orbs === 'object' && typeof inst.orbs.rarity === 'string' && PoeGems.MAX_MODS[inst.orbs.rarity] != null) {
    return {
      rarity: inst.orbs.rarity,
      mods: Array.isArray(inst.orbs.mods) ? inst.orbs.mods.filter((m) => m && typeof m.id === 'string' && typeof m.stat === 'string').map((m) => ({ id: m.id, stat: m.stat, value: num(m.value) })) : [],
    };
  }
  if (inst && inst.rarity) return null; // 뮤즈 전설·접사 인스턴스는 오브 대상이 아니다(자체 접사 체계)
  const grade = inst && inst.grade ? inst.grade : null;
  if (grade === 'common') return { rarity: 'normal', mods: [] };
  if (grade === 'rare') return { rarity: 'rare', mods: [] };
  return null;
}

/** 인스턴스(또는 gear 뷰) 기준 오브 대상 판정. */
export function orbTargetOf(inst, gear) {
  if (!inst) return null;
  if (inst.rarity) return null;
  const grade = gear ? gear.grade : (inst.grade || null);
  if (grade === 'common') return inst.orbs && typeof inst.orbs === 'object' ? orbViewOf(inst) : { rarity: 'normal', mods: [] };
  if (grade === 'rare') return inst.orbs && typeof inst.orbs === 'object' ? orbViewOf(inst) : { rarity: 'rare', mods: [] };
  return null;
}

export function orbModsSum(mods) {
  const out = { atk: 0, atkPct: 0, hp: 0, def: 0, mp: 0, crit: 0, speed: 0 };
  for (const m of Array.isArray(mods) ? mods : []) {
    const v = m && Number.isFinite(m.value) ? m.value : 0;
    if (m.stat === 'atk') out.atk += v;
    else if (m.stat === 'atkPct') out.atkPct += v;
    else if (m.stat === 'hp') out.hp += v;
    else if (m.stat === 'def') out.def += v;
    else if (m.stat === 'mp') out.mp += v;
    else if (m.stat === 'critChance') out.crit += v / 100;
    else if (m.stat === 'speedPct') out.speed += v * 0.02;
  }
  out.crit = Math.round(out.crit * 10000) / 10000;
  out.speed = Math.round(out.speed * 100) / 100;
  return out;
}

/** 오브 사용 가능 사유 — 부족·등급 불일치 등(UI 버튼 비활성화 근거). */
export function orbUseReason(guild, inst, gear, orbId) {
  const orb = PoeGems.ORB_BY_ID[orbId];
  if (!orb) return '없는 오브입니다.';
  if (!inst) return '보유하지 않은 장비입니다.';
  const target = orbTargetOf(inst, gear);
  if (!target) return '이 장비에는 오브를 사용할 수 없습니다(일반·희귀 장비 전용).';
  if (num(guild && guild.orbs && guild.orbs[orbId]) < 1) return orb.name + ' 부족';
  if (!orb.from.includes(target.rarity)) return orb.name + '은 ' + ({ normal: '일반', magic: '마법', rare: '희귀' }[target.rarity] || target.rarity) + ' 등급 전용 규칙에 맞지 않습니다.';
  if (orbId === 'exalted' && target.mods.length >= PoeGems.MAX_MODS[target.rarity]) return '속성 자리가 없습니다.';
  if (orbId === 'annulment' && target.mods.length === 0) return '제거할 속성이 없습니다.';
  return null;
}

/** 오브 적용(순수) — fsm GUILD_ORB_USE가 결과를 state에 반영한다. rng는 성공 시에만 소비된다. */
export function applyOrbToInstance(guild, inst, gear, orbId, rng) {
  const reason = orbUseReason(guild, inst, gear, orbId);
  if (reason) return { ok: false, reason };
  const target = orbTargetOf(inst, gear);
  const res = PoeGems.applyOrb({ rarity: target.rarity, mods: target.mods }, orbId, guild.orbs, rng);
  if (!res.ok) return { ok: false, reason: res.reason || 'orb_failed' };
  return { ok: true, orbId, orbs: { rarity: res.item.rarity, mods: res.item.mods }, wallet: res.wallet };
}

/* ── #78 스킬 젬 링크 어댑터 ─────────────────────────────────── */
export function gemSkillShape(skillDef) {
  const sk = skillDef || {};
  const mult = Number.isFinite(sk.mult) ? sk.mult : (Number.isFinite(sk.buff) ? 0 : 1);
  const dmg = mult > 0 ? Math.max(1, mult * 100) : 10;
  return {
    id: sk.id, name: sk.name || sk.id,
    tags: Array.isArray(sk.tags) ? sk.tags : ['attack'],
    damage: dmg,
    speed: sk.cd ? 1 / Math.max(0.4, sk.cd) : 1.5,
    critChance: 0.08, critMult: 1.75,
    manaCost: Number.isFinite(sk.mp) ? sk.mp : 0,
    aoe: sk.radius || 1.8,
  };
}

export function linkedGemCount(guild, gemId, exceptSkill = null) {
  let n = 0;
  for (const [sid, list] of Object.entries((guild && guild.gemLinks) || {})) {
    if (exceptSkill && sid === exceptSkill) continue;
    if (Array.isArray(list)) n += list.filter((g) => g === gemId).length;
  }
  return n;
}

/** 스킬에 보조 젬 링크 추가/교체 검증. 보유 수량(다른 스킬 링크 포함)도 확인한다. */
export function gemLinkCheck(guild, skillDef, gemId) {
  if (!skillDef) return { ok: false, reason: '없는 스킬입니다.' };
  const gem = PoeGems.GEM_BY_ID[gemId];
  if (!gem) return { ok: false, reason: '없는 보조 젬입니다.' };
  const cur = (guild.gemLinks && guild.gemLinks[skillDef.id]) || [];
  if (cur.includes(gemId)) return { ok: false, reason: '이미 연결된 젬입니다.' };
  if (cur.length + 1 > PoeGems.MAX_LINKS - 1) return { ok: false, reason: '링크 상한(' + PoeGems.MAX_LINKS + '소켓)에 도달했습니다.' };
  if (PoeGems.gemCompatible(gemSkillShape(skillDef), gem) === false) return { ok: false, reason: '이 스킬의 태그(' + (skillDef.tags || []).join('/') + ')와 맞지 않는 보조 젬입니다.' };
  const owned = num(guild.supportGems && guild.supportGems[gemId]);
  if (owned - linkedGemCount(guild, gemId) < 1) return { ok: false, reason: gem.name + ' 보조 젬을 더 보유하고 있지 않습니다.' };
  const next = cur.concat(gemId);
  const chk = PoeGems.validateLink(gemSkillShape(skillDef), next, PoeGems.MAX_LINKS);
  if (!chk.ok) return { ok: false, reason: chk.reason };
  return { ok: true, gems: next };
}

export function gemUnlinkCheck(guild, skillDef, gemId) {
  const cur = (guild.gemLinks && guild.gemLinks[skillDef.id]) || [];
  if (!cur.includes(gemId)) return { ok: false, reason: '연결되지 않은 젬입니다.' };
  return { ok: true, gems: cur.filter((g) => g !== gemId) };
}

/** 스킬 하나의 젬 링크 계산 결과(UI·전투 계수 공용). 링크 없으면 null. */
export function computeGemSkill(guild, skillDef) {
  const gems = guild.gemLinks && guild.gemLinks[skillDef.id];
  if (!Array.isArray(gems) || !gems.length) return null;
  return PoeGems.computeSkill(gemSkillShape(skillDef), gems, PoeGems.MAX_LINKS);
}

/** 젬 'more' 배율 — 전투 피해 계수에 적용(링크 없으면 1). */
export function skillGemMore(guild, skillDef) {
  const res = computeGemSkill(guild, skillDef);
  return res && res.ok ? res.more : 1;
}

/* ── #84 심연 균열 단계 ─────────────────────────────────────── */
export function riftEntryCheck(state, guild, stage) {
  return EndgameAbyss.canEnterAbyss(abyssUnlockStateOf(state), Number(stage), guild.abyss);
}

/** 심연 균열 클리어 정산(원자) — 같은 completionId는 재처리해도 1회만 보상한다.
 *  본체의 해금 근거는 dg.clears(아즈고라스 처치)이므로 canEnterAbyss(state)를 만족하는 해금 상태를 넘겨
 *  recordClear 로 정산한다(모듈의 recordRiftClear 는 progress.azgorasCleared 플래그 전용이라 우회). */
export function settleRiftClear(state, guild, stage, rng, completionId) {
  const unlock = abyssUnlockStateOf(state);
  const r = EndgameAbyss.recordClear(unlock, guild.abyss, Number(stage), { completionId });
  if (!r.ok) return r;
  if (r.alreadyProcessed) {
    return { ok: true, alreadyClaimed: true, alreadyProcessed: true, completionId: r.completionId, stage: r.stage, progress: r.progress, reward: { silver: 0, legendary: false, essence: 0 } };
  }
  guild.abyss = r.progress;
  return {
    ok: true, alreadyClaimed: false, alreadyProcessed: false, completionId: r.completionId, stage: r.stage,
    firstClear: r.firstClear, progress: r.progress,
    reward: { silver: r.reward.gold, legendary: !!r.reward.milestoneItem, essence: r.reward.abyssShards, xp: r.reward.xp, milestoneItem: r.reward.milestoneItem },
  };
}

/* ── #86 거점 시설 ─────────────────────────────────────────── */
export function facilityQuote(state, guild, facilityId) {
  return GuildBase.upgradeQuote(guild.base, facilityId, { guildLevel: guildLevelOf(state), silver: Math.max(0, num(state && state.silver)) });
}

/* ── #83/#88 처치·전설 기록 ─────────────────────────────────── */
export function recordKillModules(guild, enemyType, killId) {
  const out = { codexMonsterId: null, speciesId: null, bestiary: null };
  const codexId = ENEMY_TO_CODEX[enemyType];
  if (codexId) {
    guild.achievements = Achievements.recordMonster(guild.achievements, codexId, 1);
    out.codexMonsterId = codexId;
  }
  const speciesId = ENEMY_TO_SPECIES[enemyType];
  if (speciesId && killId) {
    const r = MonsterBestiary.recordKill(guild.bestiary, speciesId, String(killId));
    if (r.ok) guild.bestiary = r.state;
    out.speciesId = speciesId;
    out.bestiary = r;
  }
  return out;
}

export function recordLegendModules(guild, itemId) {
  const legendId = legendCodexIdOf(itemId);
  if (!legendId) return null;
  guild.achievements = Achievements.recordLegend(guild.achievements, legendId);
  return legendId;
}

/* ═══════════════════════════════════════════════════════════════
 * Batch 3 (블록 11~15) 어댑터 — 시즌 시련 · 세력 평판 · 용병 전술 · 전리품 필터 · 룬워드
 * ═══════════════════════════════════════════════════════════════ */
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function seededRng(key) {
  // 엔진 createRng 와 동일한 결정론 PRNG(같은 시드 → 같은 수열). state.rng 를 소비하지 않아 기존 드롭 순서를 바꾸지 않는다.
  let state = (Number.isFinite(key) ? Math.floor(key) : 0) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.next = next;
  return next;
}

/* ── #87 시즌 시련 ─────────────────────────────────────────────
 * 전투가 직접 기록한 run 지표(hitsTaken·potionsUsed·elapsedSec·bossDefeated·cleared)로만
 * createCombatReceipt('combat_direct')를 만들어 settleTrialReward 로 원자 정산한다.
 * 완료 기록·칭호·유물·처리 영수증 ID 가 하나의 state 로 함께 저장된다(재접속 재처리 차단).
 * 시간 제한 시련은 검증된 양수 전투 타이머(Number.isFinite(sec) && sec > 0)가 있을 때만 정산한다.
 * 누락·비숫자·0 이하·비유한 값은 0초로 치환하지 않고 그 시간 시련만 미정산(건너뛰기)한다.
 * (Dot PR #126 리뷰 7840498705 — 180초 시련 오지급 핫픽스) */
export function validBattleSeconds(sec) {
  return typeof sec === 'number' && Number.isFinite(sec) && sec > 0 ? sec : null;
}
export function settleVictoryTrials(guild, run, elapsedSecOverride = null) {
  if (!guild || !run) return { results: [], trial: guild ? guild.trials : SeasonsTrials.createTrialState() };
  const elapsedRaw = elapsedSecOverride != null ? elapsedSecOverride : run.elapsedSec;
  const elapsedSec = validBattleSeconds(elapsedRaw);
  const runRecord = {
    cleared: true,
    bossDefeated: true,
    hitsTaken: int(run.hitsTaken, 0),
    potionsUsed: int(run.potionsUsed, 0),
    seasonId: 'season_1',
  };
  if (elapsedSec != null) runRecord.elapsedSec = elapsedSec;
  let trialState = guild.trials || SeasonsTrials.createTrialState();
  const results = [];
  for (const trial of SeasonsTrials.TRIALS) {
    const needsTimer = (trial.conditions || []).some((c) => c.kind === 'time_limit');
    if (needsTimer && elapsedSec == null) {
      // 기록이 없거나 유효하지 않으면 시간 시련만 미정산(건너뛴다) — 다른 시련은 그대로 정산한다.
      results.push({
        trialId: trial.id, name: trial.name, passed: false, skipped: true, reason: 'invalid_battle_timer',
        alreadyCompleted: false, alreadyProcessed: false, granted: [], duplicateRewards: [],
        failures: [{ conditionKind: 'time_limit', code: 'elapsed_invalid' }], receiptId: null,
      });
      continue;
    }
    const receiptId = 'trial-' + String(run.id) + '-' + trial.id;
    const receipt = SeasonsTrials.createCombatReceipt(receiptId, trial.id, runRecord);
    if (!receipt) continue;
    const res = SeasonsTrials.settleTrialReward(trialState, receipt);
    trialState = res.state;
    results.push({
      trialId: trial.id, name: trial.name, passed: !!res.passed, alreadyCompleted: !!res.alreadyCompleted,
      alreadyProcessed: !!res.alreadyProcessed, granted: res.granted || [], duplicateRewards: res.duplicateRewards || [],
      failures: res.failures || [], receiptId,
    });
  }
  guild.trials = trialState;
  return { results, trial: trialState };
}

/** 시련 목록 + 현재 완료 현황(UI·검수 공용). */
export function trialStatusOf(guild) {
  const state = (guild && guild.trials) || SeasonsTrials.createTrialState();
  const done = new Set((state.completedTrials || []).map((e) => (typeof e === 'string' ? e : e.trialId)));
  return SeasonsTrials.TRIALS.map((t) => ({
    id: t.id, name: t.name, description: t.description, seasonId: t.seasonId,
    completed: done.has(t.id), rewards: t.rewards,
    ownedTitles: (t.rewards || []).filter((r) => r.kind === 'title' && state.titles.includes(r.id)).map((r) => r.name),
    ownedRelics: (t.rewards || []).filter((r) => r.kind === 'relic' && state.relics.includes(r.id)).map((r) => r.name),
  }));
}

/* ── #90 세력 평판·길드 계급 ────────────────────────────────── */
export function repFaction(guild, factionId, delta) {
  const res = FactionReputation.applyReputation(guild.factions, factionId, delta);
  if (res.ok) guild.factions = res.state;
  return res;
}
export function guildRankOf(guild) {
  return FactionReputation.guildRank(guild && guild.factions);
}
export function factionDiscountRateOf(guild, factionId) {
  return FactionReputation.factionDiscountRate(guild && guild.factions, factionId);
}
/** 세력 할인 견적(합산 상한 30%·결제액 0 하한·중복 할인 차단은 모듈이 보장). basePrice 는 정수 은화. */
export function factionQuote(guild, factionId, basePrice, extraDiscounts = []) {
  return FactionReputation.quotePrice(guild && guild.factions, factionId, Math.max(0, Math.round(num(basePrice))), extraDiscounts);
}
export function factionDiscountPct(guild, factionId, basePrice) {
  const q = factionQuote(guild, factionId, basePrice);
  return q.ok ? { rate: q.rate, payable: q.payable, discountAmount: q.discountAmount, capped: q.capped } : null;
}
export function unlockFactionQuest(guild, questId) {
  const res = FactionReputation.unlockQuest(guild.factions, String(questId || ''));
  if (res.ok) guild.factions = res.state;
  return res;
}

/* ── #89 용병 전술 스탠스·합동 콤보 ─────────────────────────── */
export function setPartyStance(guild, stanceKey) {
  const next = MercenaryTactics.setStance(guild.tactics, stanceKey);
  const changed = next !== guild.tactics;
  guild.tactics = next;
  return { ok: MercenaryTactics.getStance(stanceKey) != null, changed, state: next };
}
export function partyStanceOf(guild) {
  return (guild && guild.tactics && guild.tactics.stance) || 'vanguard';
}
/** 합동 콤보 정산 — 같은 eventId 는 1회만 소비(모듈 멱등). guild.tactics 갱신 후 결과 반환. */
export function resolvePartyCombo(guild, event, rng) {
  const res = MercenaryTactics.resolveCombo(guild.tactics, event, rng);
  if (res.ok || res.alreadyProcessed) {
    // state 를 돌려주지 않은 실패(입력 오류)에서는 원본 유지
    if (res.reason !== 'already_processed' && res.state && res.state !== guild.tactics) guild.tactics = res.state;
  }
  return res;
}

/* ── #91 전리품 필터·자동 분해 ─────────────────────────────── */
export function setLootFilter(guild, patch = {}) {
  const cur = (guild.lootFilter && guild.lootFilter.settings) || { ...LootFilterCodex.DEFAULT_LOOT_SETTINGS };
  const preset = patch.preset !== undefined ? patch.preset : cur.preset;
  if (!LootFilterCodex.getPreset(preset)) return { ok: false, reason: 'unknown_preset' };
  const autoDismantle = patch.autoDismantle !== undefined ? patch.autoDismantle === true : cur.autoDismantle === true;
  guild.lootFilter = { settings: { preset, autoDismantle } };
  return { ok: true, settings: guild.lootFilter.settings };
}
export function lootFilterSettingsOf(guild) {
  const st0 = guild && guild.lootFilter && guild.lootFilter.settings;
  return { preset: st0 && LootFilterCodex.getPreset(st0.preset) ? st0.preset : LootFilterCodex.DEFAULT_LOOT_SETTINGS.preset, autoDismantle: !!(st0 && st0.autoDismantle === true) };
}
/** pendingDrop → 전리품 필터 판정용 아이템 뷰. 장비가 아니면 null. gear 는 호출측(rules.gearOfInstance)이 넘긴다. */
export function lootViewOfDrop(drop, gear = null) {
  if (!drop) return null;
  if (drop.legend) {
    return { uid: drop.id, dropId: drop.id, grade: 'legendary', rarity: 'legendary', stats: gear && gear.stats ? { ...gear.stats } : {}, tags: ['legendary'] };
  }
  if (!drop.itemId) return null;
  return { uid: drop.id, dropId: drop.id, grade: drop.grade || 'common', stats: gear && gear.stats ? { ...gear.stats } : {}, price: gear && Number.isFinite(Number(gear.price)) ? Number(gear.price) : 0 };
}

/* ── #92 룬·인챈트·룬워드 ──────────────────────────────────── */
/** 적 처치 시 룬 드랍(결정론, killId 해시 시드) — state.rng 를 소비하지 않는다. */
export function rollKillRune(guild, killId, enemyType = 'skeleton_warrior') {
  const table = {
    skeleton_warrior: { chance: 0.18, maxTier: 2 },
    skeleton_archer: { chance: 0.18, maxTier: 2 },
    skeleton_champion: { chance: 0.58, maxTier: 5 },
    corrupted_demon: { chance: 0.46, maxTier: 4 },
    azgorath: { chance: 1.0, maxTier: 8 },
  }[enemyType] || { chance: 0.18, maxTier: 2 };
  const rng = seededRng(hashStr('rune|' + String(killId)));
  const roll = rng.next();
  if (roll >= table.chance) return null;
  const rune = EnchantRunewords.rollRuneDrop(rng, { maxTier: table.maxTier, luck: 0 });
  if (!rune) return null;
  guild.runes.inventory = { ...(guild.runes.inventory || {}), [rune.id]: Math.min(9999, num(guild.runes.inventory && guild.runes.inventory[rune.id], 0) + 1) };
  guild.runes.log = [...(guild.runes.log || []), '+ ' + rune.id].slice(-40);
  return rune;
}
/** 장비 인스턴스의 룬 스탯(소켓 룬 보너스+발동 룬워드). 인스턴스가 일반/희귀(비 전설 인스턴스)가 아니면 빈 값. */
export function runeStatsOfInstance(inst) {
  const out = { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, speed: 0, moveSpeed: 0, hpRegen: 0, goldFind: 0, cooldownReduction: 0, lifeSteal: 0 };
  if (!inst || !Array.isArray(inst.runes) || inst.runes.length === 0) return out;
  const b = EnchantRunewords.runeBonuses(inst.runes, { maxSockets: Math.max(EnchantRunewords.CURRENT_MAX_SOCKETS, Math.floor(num(inst.socketCount, 2))) });
  out.atk = num(b.atk); out.def = num(b.def); out.hp = num(b.hp); out.mp = num(b.mp);
  out.crit = Math.round(num(b.critChance) / 100 * 1000) / 1000;
  out.moveSpeed = num(b.moveSpeed); out.speed = Math.round(num(b.moveSpeed) * 0.05 * 100) / 100;
  out.hpRegen = num(b.hpRegen); out.goldFind = num(b.goldFind);
  out.cooldownReduction = num(b.cooldownReduction); out.lifeSteal = num(b.lifeSteal);
  return out;
}
/** 장비에 룬 장착 가능 여부·결과(원본 불변). runeIds 는 순서까지 정확해야 룬워드가 발동한다. */
export function socketRunesCheck(guild, inst, runeIds) {
  if (!inst) return { ok: false, reason: '장비 인스턴스가 없습니다.' };
  const ids = Array.isArray(runeIds) ? runeIds : [];
  if (!ids.length) return { ok: false, reason: '룬을 하나 이상 선택하세요.' };
  const socketCount = Math.min(EnchantRunewords.CURRENT_MAX_SOCKETS, Math.max(1, Math.floor(num(inst.socketCount, 2))));
  if (ids.length > socketCount) return { ok: false, reason: '이 장비의 소켓(' + socketCount + ')보다 룬이 많습니다.' };
  const need = {};
  for (const id of ids) { if (!EnchantRunewords.getRune(id)) return { ok: false, reason: '알 수 없는 룬입니다.' }; need[id] = (need[id] || 0) + 1; }
  for (const [id, n] of Object.entries(need)) {
    if (num(guild.runes.inventory && guild.runes.inventory[id], 0) < n) return { ok: false, reason: (EnchantRunewords.getRune(id).name || id) + ' 룬이 부족합니다.' };
  }
  const item = { ...inst, socketCount, runes: [...(inst.runes || [])] };
  const res = EnchantRunewords.socketRunes(item, ids, { maxSockets: EnchantRunewords.CURRENT_MAX_SOCKETS });
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, item: res.item, runeword: res.runeword, need, runes: ids };
}

/** 룬 합성(3→1) — 원본 불변 결과를 guild.runes 에 반영한다. */
export function synthesizeRune(guild, runeId) {
  const res = EnchantRunewords.synthesizeFromInventory(guild.runes.inventory || {}, String(runeId || ''));
  if (!res.ok) return { ok: false, reason: res.reason };
  guild.runes.inventory = { ...res.inventory };
  guild.runes.log = [...(guild.runes.log || []), '합성 ' + runeId + '×3 → ' + res.runeId].slice(-40);
  return res;
}

/** 룬 데이터·필터 데이터 무결성(테스트·검수용). */
export function validateBatch3Modules() {
  return {
    trials: SeasonsTrials.validateTrialData(),
    factions: FactionReputation.validateFactionData(),
    loot: LootFilterCodex.validateLootFilterData(),
    runes: EnchantRunewords.validateEnchantRunewordData(),
  };
}

