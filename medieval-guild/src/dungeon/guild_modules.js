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
// Batch 4 — 정본 4차 블록(#93·#94·#95·#97·#108) + 디아2 핵심(#117·#118·#119·#120)
import * as PvpArena from '../rpg/pvp_arena.js';
import * as ExpeditionOffline from '../rpg/expedition_offline.js';
import * as RelicAppraisal from '../rpg/relic_appraisal.js';
import * as AbyssTalents from '../rpg/abyss_talents.js';
import * as GuildVaultLegacy from '../rpg/guild_vault_legacy.js';
import * as TownPortalBelt from '../rpg/town_portal_belt.js';
import * as DifficultyModes from '../rpg/difficulty_modes.js';
import * as HoradricCube from '../rpg/horadric_cube.js';
import * as ClassAdvancement from '../rpg/class_advancement.js';
// Batch 5 — 뮤즈 N~S 6블록 + 정본 5차 5블록 (batch5_blocks.js 어댑터)
import * as Batch5 from './batch5_blocks.js';
// Batch 6 — 정본 6차·보너스·디아2 정통·모듈 T~Y·Z2 (batch6_blocks.js 어댑터)
import * as Batch6 from './batch6_blocks.js';

export const GUILD_MODULES = Object.freeze({ Achievements, EndgameAbyss, PoeGems, GuildBase, MonsterBestiary, SeasonsTrials, FactionReputation, MercenaryTactics, LootFilterCodex, EnchantRunewords, PvpArena, ExpeditionOffline, RelicAppraisal, AbyssTalents, GuildVaultLegacy, TownPortalBelt, DifficultyModes, HoradricCube, ClassAdvancement });
export { Achievements, EndgameAbyss, PoeGems, GuildBase, MonsterBestiary, SeasonsTrials, FactionReputation, MercenaryTactics, LootFilterCodex, EnchantRunewords, PvpArena, ExpeditionOffline, RelicAppraisal, AbyssTalents, GuildVaultLegacy, TownPortalBelt, DifficultyModes, HoradricCube, ClassAdvancement };
export { Batch5 };
export const batch5EnterField = (guild, act, via) => Batch5.batch5EnterField(guild, act, via);
export const batch5FieldGateStates = (guild) => Batch5.batch5FieldGateStates(guild);
export const batch5FieldGateState = (guild, act) => Batch5.batch5FieldGateState(guild, act);
export const batch5ActProgress = (guild) => Batch5.batch5ActProgress(guild);
export const batch5RecordActBoss = (guild, bossId) => Batch5.batch5RecordActBoss(guild, bossId);
export const batch5ReturnTown = (guild, via) => Batch5.batch5ReturnTown(guild, via);
export const batch5SyncTownProgress = (guild, state) => Batch5.batch5SyncTownProgress(guild, state);
export const batch5Summary = (guild) => Batch5.batch5Summary(guild);
export const batch5Bounties = (guild, dateStr) => Batch5.batch5Bounties(guild, dateStr);
export const batch5NpcLine = (npcId, context) => Batch5.batch5NpcLine(npcId, context);
export { Batch6 };
export const batch6Summary = (guild) => Batch6.batch6Summary(guild);
export const b6SkillClassOf = (heroClass) => Batch6.skillClassOf(heroClass);
export const b6EquippedTags = (state, guild) => Batch6.b6EquippedTags(state, guild);
export const b6SynergyView = (state, guild) => Batch6.b6SynergyView(state, guild);
export const b6SuBonuses = (guild) => Batch6.b6SuBonuses(guild);
export const b6RuneWordStatsOf = (inst) => Batch6.b6RuneWordStatsOf(inst);
export const b6CharmPassiveOf = (guild) => {
  const b6 = guild && guild.b6;
  if (!b6) return null;
  const cow = Batch6.SecretCowMod.charmPassiveBonus(b6.secretCow) || { skillBonus: 0, allResist: 0 };
  let bag = null;
  try { bag = Batch6.CharmBagMod.sumCharmBagBonuses(b6.charmBag); } catch (e) { bag = null; }
  return { cow, bag };
};
export const b6SkillBonuses = (guild, state) => Batch6.b6SkillBonuses(guild, state);
export const b6CompareEquip = (state, uid, playerStatsFn, gearOfFn) => Batch6.b6CompareEquip(state, uid, playerStatsFn, gearOfFn);
export const b6AutoEquipPlan = (state, playerStatsFn, gearOfFn) => Batch6.b6AutoEquipPlan(state, playerStatsFn, gearOfFn);
export const b6CombatScoreOf = (state, playerStatsFn) => Batch6.b6CombatScoreOf(state, playerStatsFn);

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
    // ── Batch 4 ──────────────────────────────────────────────
    // #93 투기장 — ELO/티어/연승/명예훈장 프로필
    pvp: PvpArena.createArenaProfile(),
    // #94 대기 용병 파견·오프라인 정산 (게임 턴 = expeditionClock, 층 정화마다 +1)
    expedition: ExpeditionOffline.createExpeditionState(),
    expeditionClock: 0,
    // #95 미확인 유물 감정 (은화는 state.silver 를 그대로 사용 — 어댑터가 동기화)
    appraisal: { scrolls: 1, relics: [], appraisals: {} },
    // #97 심연 부적 격자(6×4) + 가방
    charms: { grid: AbyssTalents.createGrid(), bag: [] },
    // #108 마을 창고 상자(길드 금고 — guild_vault_legacy): 봉인된 전설 장비 보관
    vault: null,
    vaultApplied: [],
    vaultSeq: 0,
    // #117 타운 포탈 + 벨트 4슬롯 물약
    portalBelt: TownPortalBelt.createTownPortalBeltState(),
    // #118 노멀/나이트메어/헬 3단 난이도
    difficulty: DifficultyModes.createDifficultyProgress().progress,
    difficultySelected: 'normal',
    // #119 호라드릭 큐브(자체 재료 인벤토리 + 거래 원장)
    cube: HoradricCube.createCubeState({ inventory: { 'rune:el': 3, 'gem:ruby:chipped': 3, 'potion:health:minor': 3, 'potion:mana:minor': 1 } }),
    // #120 4직업 전직/각성 진행 (classId·level·branchId·awakened·awakeningId)
    advancement: null,
    seq4: { relic: 0, charm: 0, tx: 0, portal: 0, duel: 0 },
    // ── Batch 5 — 뮤즈 N~S + 정본 5차 5블록 (batch5_blocks.js) ──
    b5: Batch5.createBatch5State(),
    // ── Batch 6 — 정본 6차·보너스·디아2 정통·모듈 T~Y·Z2 (batch6_blocks.js) ──
    b6: Batch6.createBatch6State(),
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
      // Batch 6 #128 순서형 룬워드 — 같은 룬 지갑(guild.runes.inventory)을 공유한다(추가 룬 id 포함).
      for (const rune of Batch6.RuneWordMod.RUNES) {
        if (inv[rune.id]) continue;
        const n = Math.floor(num(ru.inventory[rune.id], 0));
        if (n > 0) inv[rune.id] = Math.min(9999, n);
      }
    }
    out.runes = { inventory: inv, log: Array.isArray(ru.log) ? ru.log.filter((x) => typeof x === 'string').slice(-40) : [] };
  }
  // ── Batch 4 구세이브·손상 저장본 정규화(모든 값 JSON 안전) ─────────────
  out.pvp = PvpArena.sanitizeProfile(src.pvp);
  {
    const ex = src.expedition && typeof src.expedition === 'object' ? src.expedition : null;
    out.expedition = ex && Array.isArray(ex.expeditions)
      ? {
        expeditions: ex.expeditions.filter((e) => e && typeof e === 'object' && typeof e.id === 'string').map((e) => ({ ...e })),
        settledClaimKeys: Array.isArray(ex.settledClaimKeys) ? ex.settledClaimKeys.filter((k) => typeof k === 'string') : [],
      }
      : ExpeditionOffline.createExpeditionState();
    out.expeditionClock = int(src.expeditionClock, 0);
  }
  {
    const ap = src.appraisal && typeof src.appraisal === 'object' ? src.appraisal : {};
    const relics = [];
    const seenIds = new Set();
    if (Array.isArray(ap.relics)) {
      for (const r of ap.relics) {
        if (!r || typeof r.id !== 'string' || seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        relics.push({ ...r });
      }
    }
    let appraisals = {};
    if (ap.appraisals && typeof ap.appraisals === 'object' && !Array.isArray(ap.appraisals)) appraisals = { ...ap.appraisals };
    out.appraisal = { scrolls: int(ap.scrolls == null ? 1 : ap.scrolls, 1), relics: relics.slice(-40), appraisals };
  }
  {
    const ch = src.charms && typeof src.charms === 'object' ? src.charms : {};
    out.charms = { grid: AbyssTalents.sanitizeGrid(ch.grid), bag: Array.isArray(ch.bag) ? ch.bag.filter((c) => c && typeof c.uid === 'string' && typeof c.templateId === 'string').slice(-60) : [] };
  }
  {
    const v = src.vault;
    out.vault = v && typeof v === 'object' && GuildVaultLegacy.validateLegacyVault(v).ok ? JSON.parse(JSON.stringify(v)) : null;
    out.vaultApplied = Array.isArray(src.vaultApplied) ? [...new Set(src.vaultApplied.filter((x) => typeof x === 'string'))] : [];
    out.vaultSeq = int(src.vaultSeq, 0);
  }
  {
    let pb = TownPortalBelt.createTownPortalBeltState();
    if (src.portalBelt && typeof src.portalBelt === 'object' && TownPortalBelt.validateTownPortalBeltState(src.portalBelt).ok) pb = JSON.parse(JSON.stringify(src.portalBelt));
    out.portalBelt = pb;
  }
  {
    const d0 = DifficultyModes.createDifficultyProgress().progress;
    const d = src.difficulty && typeof src.difficulty === 'object' ? src.difficulty : null;
    if (d && DifficultyModes.validateDifficultyProgress(d).ok) out.difficulty = JSON.parse(JSON.stringify(d));
    else out.difficulty = d0;
    out.difficultySelected = DifficultyModes.isDifficultyId(src.difficultySelected) && out.difficulty.unlocked.includes(src.difficultySelected) ? src.difficultySelected : 'normal';
  }
  {
    let cube = null;
    if (src.cube && typeof src.cube === 'object') cube = HoradricCube.restoreCubeState(JSON.parse(JSON.stringify(src.cube)));
    if (!cube) cube = HoradricCube.createCubeState({ inventory: { 'rune:el': 3, 'gem:ruby:chipped': 3, 'potion:health:minor': 3, 'potion:mana:minor': 1 } });
    out.cube = cube;
  }
  {
    const ad = src.advancement && typeof src.advancement === 'object' ? src.advancement : null;
    out.advancement = ad ? {
      classId: ClassAdvancement.normalizeClassId(ad.classId) || 'warrior',
      level: int(ad.level, 1, 1, 99),
      branchId: typeof ad.branchId === 'string' ? ad.branchId : null,
      awakened: ad.awakened === true,
      awakeningId: typeof ad.awakeningId === 'string' ? ad.awakeningId : null,
    } : null;
  }
  {
    const q = src.seq4 && typeof src.seq4 === 'object' ? src.seq4 : {};
    out.seq4 = { relic: int(q.relic, 0), charm: int(q.charm, 0), tx: int(q.tx, 0), portal: int(q.portal, 0), duel: int(q.duel, 0) };
  }
  // Batch 5 — 뮤즈 N~S + 정본 5차 5블록 상태 정규화(구세이브 b5 없음 → 기본값)
  out.b5 = Batch5.normalizeBatch5State(src.b5);
  // Batch 6 — 정본 6차·보너스·디아2 정통·모듈 T~Y·Z2 상태 정규화(구세이브 b6 없음 → 기본값)
  out.b6 = Batch6.normalizeBatch6State(src.b6);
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

/* ═══════════════════════════════════════════════════════════════
 * Batch 4 어댑터 — 투기장 · 대기 용병 파견 · 유물 감정 · 심연 부적 격자 · 마을 창고 · 타운 포탈/벨트 · 난이도 · 호라드릭 큐브 · 전직/각성
 * ═══════════════════════════════════════════════════════════════ */
const XP_TABLE_M4 = Object.freeze([0, 25, 60, 110, 175, 255, 350, 460, 585, 725]);
export function heroLevelOf(state) {
  const r = state && state.rpg && typeof state.rpg === 'object' ? state.rpg : {};
  const xp = r.chars && r.chars.asel ? num(r.chars.asel.xp) : 0;
  let lvl = 1;
  for (let i = 1; i < XP_TABLE_M4.length; i += 1) if (xp >= XP_TABLE_M4[i]) lvl = i + 1;
  return lvl;
}
/** 현재 직업·레벨 기준으로 전직/각성 상태를 동기화(state → guild.advancement, 복제 상태 전용). */
export function syncAdvancement(guild, state) {
  const cls = state && state.rpg && typeof state.rpg.heroClass === 'string' ? state.rpg.heroClass : 'warrior';
  const classId = ClassAdvancement.normalizeClassId(cls) || 'warrior';
  const level = heroLevelOf(state);
  const cur = guild.advancement && typeof guild.advancement === 'object' ? guild.advancement : null;
  if (cur && cur.classId === classId) {
    guild.advancement = { ...cur, level };
  } else {
    guild.advancement = { classId, level, branchId: null, awakened: false, awakeningId: null };
  }
  return guild.advancement;
}
/** 전직/각성 누적 스탯 보너스(실패·미전직 시 0). */
export function advancementBonusesOf(guild) {
  const zero = { hp: 0, atk: 0, def: 0, speed: 0, crit: 0 };
  const ad = guild && guild.advancement;
  if (!ad) return zero;
  const b = ClassAdvancement.statBonusesFor({ classId: ad.classId, level: ad.level, branchId: ad.branchId, awakened: ad.awakened, awakeningId: ad.awakeningId });
  return b || zero;
}
/** 전직/각성 상태 요약(UI·전투 공용). */
export function advancementStatusOf(guild) {
  const ad = guild && guild.advancement;
  if (!ad) return null;
  return ClassAdvancement.getAdvancementStatus({ classId: ad.classId, level: ad.level, branchId: ad.branchId, awakened: ad.awakened, awakeningId: ad.awakeningId });
}
/** 심연 부적 패시브 합산(격자 placements 에서 매번 새로 계산) — magicFind 는 기존 보너스 포함 상한 적용. */
export function charmStatsOf(guild, existingMagicFind = 0) {
  const grid = guild && guild.charms ? guild.charms.grid : null;
  return AbyssTalents.effectivePassiveStats(grid, existingMagicFind, AbyssTalents.MAGIC_FIND_CAP);
}
/** 부적 드랍(결정론 killId 시드 — state.rng 미소비). 발급 ID 는 저장 카운터로 만든다. */
export function rollKillCharm(guild, killId, enemyType = 'skeleton_warrior') {
  const table = { skeleton_warrior: 0.05, skeleton_archer: 0.05, skeleton_champion: 0.22, corrupted_demon: 0.14, azgorath: 1.0 }[enemyType] || 0.05;
  const rng = seededRng(hashStr('charm|' + String(killId)));
  if (rng() >= table) return null;
  const seq = int(guild.seq4 && guild.seq4.charm, 0) + 1;
  guild.seq4 = { ...(guild.seq4 || {}), charm: seq };
  const dropId = 'charm-' + seq;
  const rolled = AbyssTalents.rollCharm(rng, { dropId });
  if (!rolled.ok || !rolled.charm) return null;
  guild.charms = guild.charms || { grid: AbyssTalents.createGrid(), bag: [] };
  guild.charms.bag = [...(guild.charms.bag || []), rolled.charm].slice(-60);
  return rolled.charm;
}
/** 가방의 부적을 격자 빈 자리에 배치(원자적: 실패 시 가방·격자 무변경). */
export function placeBagCharm(guild, uid) {
  const id = String(uid || '');
  const state = { inventory: (guild.charms && guild.charms.bag) || [], grid: (guild.charms && guild.charms.grid) || AbyssTalents.createGrid() };
  const charm = state.inventory.find((c) => c && c.uid === id);
  if (!charm) return { ok: false, reason: 'not_in_bag' };
  const spot = AbyssTalents.findFirstFit(state.grid, charm.size);
  if (!spot) return { ok: false, reason: 'no_space' };
  const res = AbyssTalents.transferCharmToGrid(state, id, spot.x, spot.y);
  if (!res.ok) return res;
  guild.charms = { grid: res.state.grid, bag: res.state.inventory };
  return res;
}
/** 격자에 배치된 부적을 가방으로 되돌린다. */
export function returnGridCharm(guild, uid) {
  const state = { inventory: (guild.charms && guild.charms.bag) || [], grid: (guild.charms && guild.charms.grid) || AbyssTalents.createGrid() };
  const res = AbyssTalents.returnCharmToBag(state, String(uid || ''));
  if (!res.ok) return res;
  guild.charms = { grid: res.state.grid, bag: res.state.inventory };
  return res;
}
/** 다음 유물/거래 시퀀스. */
export function nextSeq4(guild, key) {
  const cur = int(guild.seq4 && guild.seq4[key], 0) + 1;
  guild.seq4 = { ...(guild.seq4 || {}), [key]: cur };
  return cur;
}
/** 유물 감정 어댑터용 state — 은화는 본체 state.silver 를 그대로 넘긴다. */
export function appraisalStateOf(state, guild) {
  const ap = (guild && guild.appraisal) || { scrolls: 0, relics: [], appraisals: {} };
  return { silver: Math.max(0, num(state && state.silver)), appraisalScrolls: int(ap.scrolls, 0), relics: Array.isArray(ap.relics) ? ap.relics : [], appraisals: ap.appraisals && typeof ap.appraisals === 'object' ? ap.appraisals : {} };
}
/** 감정 결과를 길드 원장으로 되돌린다(은화는 state.silver 로 별도 기록). */
export function applyAppraisalState(guild, next) {
  guild.appraisal = { scrolls: int(next.appraisalScrolls, 0), relics: Array.isArray(next.relics) ? next.relics : [], appraisals: next.appraisals && typeof next.appraisals === 'object' ? next.appraisals : {} };
  return guild.appraisal;
}
/** 감정된 유물의 축복/저주 합산(공격력%·드롭%·쿨감% 는 상태 계산에 참고). */
export function appraisalTotalsOf(guild) {
  const out = { attackPct: 0, dropPct: 0, cooldownPct: 0, curseDefPct: 0, curseSpeedPct: 0 };
  const relics = guild && guild.appraisal && Array.isArray(guild.appraisal.relics) ? guild.appraisal.relics : [];
  for (const r of relics) {
    if (!r || !r.identified) continue;
    const b = r.blessing; const c = r.curse;
    if (b && b.stat === 'attack') out.attackPct += num(b.value);
    if (b && b.stat === 'drop') out.dropPct += num(b.value);
    if (b && b.stat === 'cooldown') out.cooldownPct += num(b.value);
    if (c && c.downside) {
      if (c.downside.stat === 'defense') out.curseDefPct += Math.abs(num(c.downside.value));
      if (c.downside.stat === 'speed') out.curseSpeedPct += Math.abs(num(c.downside.value));
    }
  }
  return out;
}
/** 유물 등급표·축복/저주 정보(UI용). */
export const RELIC_GRADE_INFO = RelicAppraisal.RELIC_GRADES;
/** 벨트 물약 목록(UI용). */
export const BELT_POTIONS = TownPortalBelt.POTIONS;
/** 큐브 레시피 미리보기(재료 개수는 cub 인벤토리 기준). */
export function cubeInventoryView(guild) { return (guild && guild.cube && guild.cube.inventory) || {}; }
/** 난이도 선택 프로필. */
export function difficultyOf(guild) {
  const id = guild && guild.difficultySelected ? guild.difficultySelected : 'normal';
  return { id, profile: DifficultyModes.DIFFICULTY_PROFILES[id] || DifficultyModes.DIFFICULTY_PROFILES.normal };
}
/** 난이도 스케일 적 스탯(HP/ATK 배율) — 엔진·QA 공용. */
export function scaledEnemyStatsOf(enemy, difficultyId = 'normal') {
  if (!enemy) return null;
  const res = DifficultyModes.scaleMonsterStats({ hp: Math.max(1, num(enemy.hp, 1)), atk: Math.max(1, num(enemy.dmg, 1)) }, difficultyId);
  if (!res.ok) return { hp: enemy.hp, dmg: enemy.dmg, difficulty: 'normal' };
  return { hp: res.stats.hp, dmg: res.stats.atk, difficulty: res.stats.difficulty, hpMul: DifficultyModes.DIFFICULTY_PROFILES[res.stats.difficulty].hpMultiplier, atkMul: DifficultyModes.DIFFICULTY_PROFILES[res.stats.difficulty].atkMultiplier, resist: res.stats.elementalResist, dropRate: res.stats.dropRate, exclusiveDropCoefficient: res.stats.exclusiveDropCoefficient };
}
/** 데이터 무결성(테스트·검수용). */
export function validateBatch4Modules() {
  return {
    pvp: PvpArena.validateArenaData(),
    expedition: ExpeditionOffline.validateExpeditionData(),
    appraisal: RelicAppraisal.validateRelicAppraisalData(),
    charms: AbyssTalents.validateCharmData(),
  };
}
/** 처치 시 호라드릭 큐브 재료 드랍(룬·보석·물약 — 결정론 killId 시드, state.rng 미소비). */
export function rollKillCubeMaterials(guild, killId, enemyType = 'skeleton_warrior') {
  const out = [];
  const rng = seededRng(hashStr('cube|' + String(killId)));
  const boss = enemyType === 'azgorath';
  const elite = enemyType === 'skeleton_champion' || enemyType === 'corrupted_demon';
  const runeId = 'rune:' + HoradricCube.RUNES[Math.floor(rng() * 4)];
  const gemId = 'gem:' + HoradricCube.GEM_TYPES[Math.floor(rng() * 6)] + ':chipped';
  const potionId = 'potion:' + (rng() < 0.5 ? 'health' : 'mana') + ':minor';
  const table = [
    { id: runeId, chance: boss ? 1 : elite ? 0.35 : 0.18 },
    { id: gemId, chance: boss ? 1 : elite ? 0.25 : 0.12 },
    { id: potionId, chance: elite ? 0.3 : 0.16 },
  ];
  const inv = { ...((guild.cube && guild.cube.inventory) || {}) };
  for (const t of table) {
    if (rng() < t.chance) { inv[t.id] = (inv[t.id] || 0) + 1; out.push(t.id); }
  }
  if (boss) {
    const pg = 'gem:' + HoradricCube.GEM_TYPES[Math.floor(rng() * 6)] + ':perfect';
    inv[pg] = (inv[pg] || 0) + 1; out.push(pg);
  }
  guild.cube = { inventory: inv, silver: 0, ledger: (guild.cube && guild.cube.ledger) || {} };
  return out;
}
/** 미확인 유물 발급(유물 감정소 전용). */
export function addUnidentifiedRelic(guild, source = 'unknown_relic') {
  const seq = nextSeq4(guild, 'relic');
  const relic = { id: 'relic-' + seq, identified: false, source, name: '미확인 유물 #' + seq };
  guild.appraisal = guild.appraisal || { scrolls: 0, relics: [], appraisals: {} };
  guild.appraisal.relics = [...(guild.appraisal.relics || []), relic].slice(-40);
  return relic;
}
/** 처치 시 미확인 유물 드랍(결정론 killId 시드). */
export function rollKillRelic(guild, killId, enemyType = 'skeleton_warrior') {
  const chance = { skeleton_warrior: 0.015, skeleton_archer: 0.015, skeleton_champion: 0.12, corrupted_demon: 0.07, azgorath: 1 }[enemyType] || 0.015;
  const rng = seededRng(hashStr('relic|' + String(killId)));
  if (rng() >= chance) return null;
  return addUnidentifiedRelic(guild, enemyType === 'azgorath' ? 'azgorath_relic' : 'unknown_relic');
}

