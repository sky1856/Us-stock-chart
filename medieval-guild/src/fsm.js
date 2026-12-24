// fsm.js — 코드의 유일한 흐름 정의. 표에 없는 인텐트는 어떤 상태에서도 실행 불가.
import { createRng } from './rng.js';
import { clone, pushLedger, applyRep } from './state.js';
import * as Econ from './economy.js';
import * as Rumors from './rumors.js';
import * as Events from './events.js';
import { recordVerdict, buildVerdict } from './verdict.js';
import { silverInt as fSilver, gradeName, choiceName } from './format.js';
import * as Gear from './rpg/gear.js';
import * as Quests from './rpg/quests.js';
import * as Combat from './rpg/combat.js';
import * as Prog from './rpg/progression.js';
import * as Dungeon from './dungeon/rules.js';
import * as Story from './dungeon/story.js';
import * as GuildModules from './dungeon/guild_modules.js';
import * as Act1FixV89 from './dungeon/act1_gameplay_fix_v89.js';

export const TRANSITIONS = Object.freeze({
  TITLE: { START_GAME: 'HUB' },
  HUB: {
    OPEN_MARKET: 'MARKET', CLOSE_MARKET: 'HUB', UPGRADE: 'HUB', ACCEPT_CONTRACT: 'HUB',
    REPAY: 'HUB', REST: 'HUB', OPEN_LEDGER: 'HUB', PLAN_ROUTE: 'ROUTE',
    BUY_GEAR: 'HUB', EQUIP_GEAR: 'HUB', SELL_GEAR: 'HUB',
    ACCEPT_QUEST: 'HUB', CLAIM_QUEST_REWARD: 'HUB', START_COMBAT: 'COMBAT',
    // 심연 던전 — 입장과 심연 장비 관리(장착·해제·분해) · 뮤즈 블록 어댑터(강화·제작·보석)
    ENTER_DUNGEON: 'DUNGEON', DUNGEON_EQUIP: 'HUB', DUNGEON_UNEQUIP: 'HUB', DUNGEON_SALVAGE: 'HUB',
    DUNGEON_HIRE: 'HUB', DUNGEON_TOGGLE_ALLY: 'HUB',
    DUNGEON_ENHANCE: 'HUB', DUNGEON_CRAFT: 'HUB', DUNGEON_SOCKET_GEM: 'HUB', DUNGEON_EXTRACT_GEM: 'HUB',
    // Batch 2 (블록 6~10) — 길드 어댑터: 거점·업적·심연균열·패시브/오브/젬
    GUILD_UPGRADE: 'HUB', GUILD_BESTIARY_CLAIM: 'HUB', GUILD_ORB_USE: 'HUB',
    GUILD_PASSIVE_ALLOCATE: 'HUB', GUILD_PASSIVE_REFUND: 'HUB', GUILD_PASSIVE_RESET: 'HUB',
    GUILD_GEM_LINK: 'HUB', GUILD_GEM_UNLINK: 'HUB',
    // Batch 3 (블록 11~15) — 시련·세력 평판·전술 스탠스·전리품 필터·룬워드
    GUILD_SET_STANCE: 'HUB', GUILD_LOOT_FILTER: 'HUB', GUILD_RUNE_SYNTHESIZE: 'HUB',
    GUILD_ENCHANT: 'HUB', GUILD_SOCKET_RUNE: 'HUB', GUILD_FACTION_UNLOCK: 'HUB',
    // Batch 4 — 정본 4차·디아2 핵심(투기장·파견·유물감정·부적·창고·벨트·타운포탈·난이도·큐브·전직/각성)
    GUILD_PVP_DUEL: 'HUB', GUILD_EXPEDITION_DISPATCH: 'HUB', GUILD_EXPEDITION_SETTLE: 'HUB', GUILD_EXPEDITION_RECALL: 'HUB',
    GUILD_RELIC_BUY: 'HUB', GUILD_APPRAISE: 'HUB', GUILD_CHARM_PLACE: 'HUB', GUILD_CHARM_RETURN: 'HUB',
    GUILD_VAULT_DEPOSIT: 'HUB', GUILD_VAULT_WITHDRAW: 'HUB', GUILD_BELT_STOCK: 'HUB', GUILD_BELT_USE: 'HUB',
    GUILD_TOWN_PORTAL: 'HUB', GUILD_PORTAL_REENTER: 'HUB', GUILD_DIFFICULTY_SET: 'HUB', GUILD_CUBE_TRANSMUTE: 'HUB',
    GUILD_ADVANCE: 'HUB', GUILD_AWAKEN: 'HUB',
    // Batch 6 — 완전체(정본 6차·보너스·디아2 정통·T~Y·Z1~Z3)
    B6_TAVERN_DICE: 'HUB', B6_TAVERN_GACHA: 'HUB', B6_STORY_ACCEPT: 'HUB', B6_STORY_COMPLETE: 'HUB',
    B6_RUNEWORD_INSERT: 'HUB', B6_RUNEWORD_RESET: 'HUB', B6_COW_UNLOCK: 'HUB', B6_UBER_UNLOCK: 'HUB', B6_UBER_FIGHT: 'HUB',
    B6_CHARM_PLACE: 'HUB', B6_CHARM_REMOVE: 'HUB', B6_CHARM_DISCARD: 'HUB', B6_CRAFT_RECIPE: 'HUB', B6_CRAFT_DISPOSE: 'HUB',
    B6_WAYPOINT_UNLOCK: 'HUB', B6_WAYPOINT_TRAVEL: 'HUB', B6_WAYPOINT_RELIC: 'HUB', B6_RECOVER_CORPSE: 'HUB',
    B6_SKILL_INVEST: 'HUB', B6_SKILL_RESPEC: 'HUB', B6_LOOT_TAKE: 'HUB', B6_MAP_EVENT_OPEN: 'HUB', B6_MAP_EVENT_SETTLE: 'HUB',
    B6_JOURNEY_CLAIM: 'HUB', B6_SU_EQUIP: 'HUB', B6_SU_UNEQUIP: 'HUB', B6_ENCOUNTER_RESOLVE: 'HUB', B6_WORLDBOSS_CLAIM: 'HUB',
    B6_NEMESIS_CLAIM: 'HUB', B6_HARDCORE_START: 'HUB', B6_HARDCORE_ABANDON: 'HUB', B6_HARDCORE_FINALIZE: 'HUB',
    B6_TUTORIAL_SKIP: 'HUB', B6_GODDESS_TALK: 'HUB', B6_GODDESS_BLESS: 'HUB', B6_GODDESS_RELAY_CLAIM: 'HUB',
  },
  MARKET: {
    BUY: 'MARKET', SELL: 'MARKET', BUY_RUMOR: 'MARKET',
    PLAN_ROUTE: 'ROUTE', CLOSE_MARKET: 'HUB',
    // v90(DOT ③) — 구 무역 단계에 남은 구세이브 → 거점 마을 명시적 마이그레이션
    LEGACY_TO_VILLAGE: 'DUNGEON',
  },
  // 목적지 화면에서도 다시 고를 수 있고(PLAN_ROUTE), 시장을 잠깐 열 수 있다(OPEN_MARKET).
  ROUTE: { PICK_ROUTE: 'TRANSIT', BACK: 'MARKET', PLAN_ROUTE: 'ROUTE', OPEN_MARKET: 'MARKET', LEGACY_TO_VILLAGE: 'DUNGEON' },
  TRANSIT: { ADVANCE: 'TRANSIT', RESOLVE_EVENT: 'TRANSIT', START_COMBAT: 'COMBAT', ENTER_DUNGEON: 'DUNGEON', LEGACY_TO_VILLAGE: 'DUNGEON' },
  // 위험 조우·유적 탐사 시 펼쳐지는 턴제 전술 전투. 종료되면 원래 단계(TRANSIT/HUB)로 돌아간다.
  COMBAT: { COMBAT_ACTION: 'COMBAT', LEGACY_TO_VILLAGE: 'DUNGEON' },
  SETTLE: { CONFIRM_SETTLEMENT: 'SETTLE', NEXT_TURN: 'HUB', LEGACY_TO_VILLAGE: 'DUNGEON' },
  // 심연 던전 — 3D 실시간 핵앤슬래시. 원정(run)이 끝나면 returnPhase(HUB/TRANSIT)로 돌아간다.
  DUNGEON: {
    DUNGEON_KILL: 'DUNGEON', DUNGEON_PICKUP: 'DUNGEON', DUNGEON_DESCEND: 'DUNGEON',
    DUNGEON_VICTORY: 'DUNGEON', DUNGEON_NEXT_RUN: 'DUNGEON', DUNGEON_DEFEAT: 'DUNGEON',
    DUNGEON_EXIT: 'HUB', DUNGEON_EQUIP: 'DUNGEON', DUNGEON_UNEQUIP: 'DUNGEON', DUNGEON_SALVAGE: 'DUNGEON',
    // 거점 마을 · 용병/스토리 동료 · 스토리 연대기
    DUNGEON_WARP: 'DUNGEON', DUNGEON_TO_VILLAGE: 'DUNGEON', DUNGEON_INN: 'DUNGEON', DUNGEON_BUY_POTION: 'DUNGEON',
    DUNGEON_ENTER_FIELD: 'DUNGEON',
    DUNGEON_HIRE: 'DUNGEON', DUNGEON_TOGGLE_ALLY: 'DUNGEON', DUNGEON_STORY_SEEN: 'DUNGEON', DUNGEON_STORY_CHOICE: 'DUNGEON',
    DUNGEON_ENHANCE: 'DUNGEON', DUNGEON_CRAFT: 'DUNGEON', DUNGEON_SOCKET_GEM: 'DUNGEON', DUNGEON_EXTRACT_GEM: 'DUNGEON',
    // Batch 2 (블록 6~10)
    GUILD_UPGRADE: 'DUNGEON', GUILD_BESTIARY_CLAIM: 'DUNGEON', GUILD_ORB_USE: 'DUNGEON',
    GUILD_PASSIVE_ALLOCATE: 'DUNGEON', GUILD_PASSIVE_REFUND: 'DUNGEON', GUILD_PASSIVE_RESET: 'DUNGEON',
    GUILD_GEM_LINK: 'DUNGEON', GUILD_GEM_UNLINK: 'DUNGEON', GUILD_ABYSS_RIFT: 'DUNGEON',
    // Batch 3 (블록 11~15)
    GUILD_SET_STANCE: 'DUNGEON', GUILD_LOOT_FILTER: 'DUNGEON', GUILD_RUNE_SYNTHESIZE: 'DUNGEON',
    GUILD_ENCHANT: 'DUNGEON', GUILD_SOCKET_RUNE: 'DUNGEON', GUILD_FACTION_UNLOCK: 'DUNGEON',
    DUNGEON_HIT: 'DUNGEON', DUNGEON_POTION_USED: 'DUNGEON', GUILD_TACTICS_COMBO: 'DUNGEON',
    // Batch 4 — 정본 4차·디아2 핵심
    GUILD_PVP_DUEL: 'DUNGEON', GUILD_EXPEDITION_DISPATCH: 'DUNGEON', GUILD_EXPEDITION_SETTLE: 'DUNGEON', GUILD_EXPEDITION_RECALL: 'DUNGEON',
    GUILD_RELIC_BUY: 'DUNGEON', GUILD_APPRAISE: 'DUNGEON', GUILD_CHARM_PLACE: 'DUNGEON', GUILD_CHARM_RETURN: 'DUNGEON',
    GUILD_VAULT_DEPOSIT: 'DUNGEON', GUILD_VAULT_WITHDRAW: 'DUNGEON', GUILD_BELT_STOCK: 'DUNGEON', GUILD_BELT_USE: 'DUNGEON',
    GUILD_TOWN_PORTAL: 'DUNGEON', GUILD_PORTAL_REENTER: 'DUNGEON', GUILD_DIFFICULTY_SET: 'DUNGEON', GUILD_CUBE_TRANSMUTE: 'DUNGEON',
    GUILD_ADVANCE: 'DUNGEON', GUILD_AWAKEN: 'DUNGEON',
    // Batch 6 — 완전체
    B6_TAVERN_DICE: 'DUNGEON', B6_TAVERN_GACHA: 'DUNGEON', B6_STORY_ACCEPT: 'DUNGEON', B6_STORY_COMPLETE: 'DUNGEON',
    B6_RUNEWORD_INSERT: 'DUNGEON', B6_RUNEWORD_RESET: 'DUNGEON', B6_COW_UNLOCK: 'DUNGEON', B6_UBER_UNLOCK: 'DUNGEON', B6_UBER_FIGHT: 'DUNGEON',
    B6_CHARM_PLACE: 'DUNGEON', B6_CHARM_REMOVE: 'DUNGEON', B6_CHARM_DISCARD: 'DUNGEON', B6_CRAFT_RECIPE: 'DUNGEON', B6_CRAFT_DISPOSE: 'DUNGEON',
    B6_WAYPOINT_UNLOCK: 'DUNGEON', B6_WAYPOINT_TRAVEL: 'DUNGEON', B6_WAYPOINT_RELIC: 'DUNGEON', B6_RECOVER_CORPSE: 'DUNGEON',
    B6_SKILL_INVEST: 'DUNGEON', B6_SKILL_RESPEC: 'DUNGEON', B6_LOOT_TAKE: 'DUNGEON', B6_MAP_EVENT_OPEN: 'DUNGEON', B6_MAP_EVENT_SETTLE: 'DUNGEON',
    B6_JOURNEY_CLAIM: 'DUNGEON', B6_SU_EQUIP: 'DUNGEON', B6_SU_UNEQUIP: 'DUNGEON', B6_ENCOUNTER_RESOLVE: 'DUNGEON', B6_WORLDBOSS_CLAIM: 'DUNGEON',
    B6_NEMESIS_CLAIM: 'DUNGEON', B6_HARDCORE_START: 'DUNGEON', B6_HARDCORE_ABANDON: 'DUNGEON', B6_HARDCORE_FINALIZE: 'DUNGEON',
    B6_TUTORIAL_SKIP: 'DUNGEON', B6_GODDESS_TALK: 'DUNGEON', B6_GODDESS_BLESS: 'DUNGEON', B6_GODDESS_RELAY_CLAIM: 'DUNGEON',
  },
  ENDING: {},
});

// 길 위에서 직접 싸울 수 있는 위험 조우
const RPG_INTENTS = new Set(['BUY_GEAR', 'SELL_GEAR', 'EQUIP_GEAR', 'ACCEPT_QUEST', 'CLAIM_QUEST_REWARD', 'START_COMBAT', 'COMBAT_ACTION',
  'ENTER_DUNGEON', 'DUNGEON_KILL', 'DUNGEON_PICKUP', 'DUNGEON_DESCEND', 'DUNGEON_VICTORY', 'DUNGEON_NEXT_RUN', 'DUNGEON_DEFEAT', 'DUNGEON_EXIT',
  'DUNGEON_EQUIP', 'DUNGEON_UNEQUIP', 'DUNGEON_SALVAGE', 'DUNGEON_WARP', 'DUNGEON_TO_VILLAGE', 'DUNGEON_INN', 'DUNGEON_BUY_POTION', 'DUNGEON_ENTER_FIELD',
  'DUNGEON_HIRE', 'DUNGEON_TOGGLE_ALLY', 'DUNGEON_STORY_SEEN', 'DUNGEON_STORY_CHOICE',
  'LEGACY_TO_VILLAGE',
  'DUNGEON_ENHANCE', 'DUNGEON_CRAFT', 'DUNGEON_SOCKET_GEM', 'DUNGEON_EXTRACT_GEM',
  'GUILD_UPGRADE', 'GUILD_BESTIARY_CLAIM', 'GUILD_ORB_USE', 'GUILD_PASSIVE_ALLOCATE', 'GUILD_PASSIVE_REFUND', 'GUILD_PASSIVE_RESET',
  'GUILD_GEM_LINK', 'GUILD_GEM_UNLINK', 'GUILD_ABYSS_RIFT',
  // Batch 3 (블록 11~15)
  'GUILD_SET_STANCE', 'GUILD_LOOT_FILTER', 'GUILD_RUNE_SYNTHESIZE', 'GUILD_ENCHANT', 'GUILD_SOCKET_RUNE', 'GUILD_FACTION_UNLOCK',
  'DUNGEON_HIT', 'DUNGEON_POTION_USED', 'GUILD_TACTICS_COMBO',
  // Batch 4 — 정본 4차·디아2 핵심
  'GUILD_PVP_DUEL', 'GUILD_EXPEDITION_DISPATCH', 'GUILD_EXPEDITION_SETTLE', 'GUILD_EXPEDITION_RECALL', 'GUILD_RELIC_BUY', 'GUILD_APPRAISE',
  'GUILD_CHARM_PLACE', 'GUILD_CHARM_RETURN', 'GUILD_VAULT_DEPOSIT', 'GUILD_VAULT_WITHDRAW', 'GUILD_BELT_STOCK', 'GUILD_BELT_USE',
  'GUILD_TOWN_PORTAL', 'GUILD_PORTAL_REENTER', 'GUILD_DIFFICULTY_SET', 'GUILD_CUBE_TRANSMUTE', 'GUILD_ADVANCE', 'GUILD_AWAKEN']);

/** state.rpg.dungeon·state.rpg.guild를 보장(구세이브 마이그레이션) — 복제 상태에서만 호출. */
function ensureDungeon(s) {
  if (!s.rpg) Prog.ensureRpg(s);
  s.rpg.dungeon = Dungeon.normalizeDungeon(s.rpg.dungeon);
  s.rpg.guild = GuildModules.normalizeGuildModules(s.rpg.guild);
  return s.rpg.dungeon;
}

/** 정규화된 guild 읽기 — s.rpg.guild에 바로 기록한다(복제 상태 전용). */
function guildOf(s) {
  if (!s.rpg || !s.rpg.chars) Prog.ensureRpg(s);
  const g = GuildModules.normalizeGuildModules(s.rpg && s.rpg.guild);
  if (s.rpg) s.rpg.guild = g;
  return g;
}

/** Batch 5 — 게임 진행(던전 액트 정화)을 관문 액트 보스 격파 기록(town_field_gates)에 남긴다. 관문 해금의 유일한 원천. */
function syncGateActBoss(s, bossId) {
  try {
    const g = guildOf(s);
    GuildModules.batch5RecordActBoss(g, bossId);
    s.rpg.guild = g;
  } catch (e) { /* 어댑터 실패는 진행에 무해 */ }
}

/** Batch 5 — 야외 필드 관문 거부 사유를 사용자 문구로 바꾼다(관문 모듈 reason 그대로 노출 금지). */
function fieldGateReasonText(act, reason, requiredBossName) {
  const name = (Dungeon.fieldConfig(act) || {}).name || '야외 필드';
  if (reason === 'act_locked') return '잠긴 야외 필드입니다 — ' + name + (requiredBossName ? ' · 「' + requiredBossName + '」 격파 후 해금' : ' · 이전 액트 보스 격파 후 해금');
  if (reason === 'already_there') return name + '에 이미 있습니다.';
  if (reason === 'insufficient_silver') return '은화가 부족합니다.';
  return '야외 사냥터로 출정할 수 없습니다.';
}

/** 업적 재평가 + 신규 해금 토스트(효과 push). */
/** 문자열 → 32bit 해시(결정론 시드 파생 — state.rng 소비 없음). */
function hashIntentId(str) {
  let h = 2166136261;
  const x = String(str || '');
  for (let i = 0; i < x.length; i += 1) { h ^= x.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function refreshAchievements(s, effects) {
  const newly = GuildModules.evaluateGuildAchievements(s);
  for (const id of newly) {
    const a = Dungeon.MUSE.Achievements.getAchievement(id);
    if (!a) continue;
    effects.push({ type: 'TOAST', text: '업적 달성 — ' + a.name });
    effects.push({ type: 'GUILD_ACHIEVEMENT', id, name: a.name });
  }
  return newly;
}

/** 기본 동료(리아·코르반) 합류 — 솔로 시작 후 1층 탐험/정화에서 순차 합류한다. */
function joinBaseAlly(s, id, effects) {
  const def = Dungeon.ALLY_DEFS[id];
  if (!def) return false;
  const guild = guildOf(s);
  if (guild.roster[id]) return false;
  guild.roster[id] = true;
  s.rpg.guild = guild;
  effects.push({ type: 'TOAST', text: def.name + ' 합류 — ' + def.role });
  effects.push({ type: 'DUNGEON_COMPANION_JOIN', id, name: def.name });
  pushLedger(s, '[심연] 동료 합류 · ' + def.name + ' — ' + def.role, { kind: 'dungeon', net: 0 });
  recordVerdict(s, { kind: 'dungeon', text: '동료 합류 — ' + def.name + ' (' + def.role + ')' });
  return true;
}

/** 누적 획득 은화 카운터(업적 지표). */
function noteSilverEarned(s, amount) {
  const v = typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : 0;
  if (v <= 0) return;
  const guild = guildOf(s);
  guild.counters.silverEarned = (Number(guild.counters.silverEarned) || 0) + v;
  s.rpg.guild = guild;
}

/** 길드 거점 5시설 업그레이드(뮤즈 guild_base) — 성공 시에만 은화·시설을 한 번에 반영. */
function tryGuildUpgrade(s, facilityId, effects) {
  const guild = guildOf(s);
  const ctx = { guildLevel: GuildModules.guildLevelOf(s), silver: typeof s.silver === 'number' && Number.isFinite(s.silver) && s.silver >= 0 ? s.silver : 0 };
  const res = GuildModules.GuildBase.upgradeFacility(guild.base, String(facilityId || ''), ctx);
  if (!res.ok) return { ok: false, reason: res.reason || 'upgrade_failed' };
  guild.base = res.base;
  s.silver = res.silver;
  s.rpg.guild = guild;
  const f = GuildModules.GuildBase.getFacility(String(facilityId));
  const label = (f ? f.name : facilityId) + ' ' + res.quote.toLevel + '단계 업그레이드';
  pushLedger(s, '[거점] ' + label + ' · −' + fSilver(res.quote.cost) + ' 은화', { kind: 'dungeon', net: -res.quote.cost });
  effects.push({ type: 'SFX', id: 'seal' });
  effects.push({ type: 'TOAST', text: label + ' — −' + fSilver(res.quote.cost) + ' 은화' });
  effects.push({ type: 'GUILD_UPGRADE_RESULT', facilityId: String(facilityId), level: res.quote.toLevel, cost: res.quote.cost });
  return { ok: true };
}

function activeRunOf(state) {
  return state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon.activeRun : null;
}

/** Batch 4 — 거점 마을(floor 0) 또는 HUB 에서만
 *  거점 시설·창고·벨트 보충·난이도 변경이 허용된다. */
function inVillageOrHub(state) {
  if (!state) return false;
  if (state.phase === 'HUB') return true;
  const run = activeRunOf(state);
  return state.phase === 'DUNGEON' && !!run && run.floor === 0;
}
/** Batch 4 — 투기장 3:3 플레이어 팀(주인공·리아·코르반 — 실제 스탯 기반, 스탯은 모두 양수). */
function pvpTeamOf(s) {
  const ps = Dungeon.playerStats(s);
  const rp = Dungeon.raidPartyStats(s);
  return [
    { id: 'asel', name: '아셀', hp: Math.max(1, Math.round(ps.maxHp)), atk: Math.max(1, Math.round(ps.atk)), def: Math.max(1, Math.round(ps.def)), spd: Math.max(1, Math.round(ps.moveSpeed)) },
    { id: 'lia', name: '리아', hp: Math.max(1, Math.round(rp.lia.maxHp)), atk: Math.max(1, Math.round(rp.lia.atk)), def: Math.max(1, Math.round(rp.lia.def)), spd: 8 },
    { id: 'korban', name: '코르반', hp: Math.max(1, Math.round(rp.korban.maxHp)), atk: Math.max(1, Math.round(rp.korban.atk)), def: Math.max(1, Math.round(rp.korban.def)), spd: 6 },
  ];
}

/** 보석 소켓 장착/추출 가능 판정(뮤즈 items_legendary 보석 트랜잭션 전 사전 검사). */
function gemQuote(state, intent, mode) {
  const dg = Dungeon.dungeonOf(state);
  const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
  if (!inst) return { ok: false, reason: '보유하지 않은 심연 장비입니다.' };
  if (!inst.rarity) return { ok: false, reason: '보석 소켓은 전설·접사 장비에만 있습니다.' };
  const L = Dungeon.MUSE.Legendary;
  if (mode === 'socket') {
    const gemId = String(intent.gemId || '');
    if (!L.getGem(gemId)) return { ok: false, reason: '없는 보석입니다.' };
    if (Math.max(0, Math.floor(Number(dg.gems && dg.gems[gemId]) || 0)) < 1) return { ok: false, reason: '보유한 보석이 없습니다.' };
    if ((inst.sockets || []).indexOf(null) < 0) return { ok: false, reason: '빈 소켓이 없습니다.' };
  } else {
    const idx = Number(intent.socketIndex);
    if (!Number.isInteger(idx) || !(inst.sockets || [])[idx]) return { ok: false, reason: '빈 소켓입니다.' };
  }
  return { ok: true };
}

/** 아직 보지 않은 스토리 이벤트를 큐에 넣는다(중복 무시). */
function unlockStory(s, id, effects) {
  if (!Story.getBeat(id)) return;
  const dg = ensureDungeon(s);
  if (dg.story.seen.includes(id) || dg.story.unseen.includes(id)) return;
  dg.story.unseen.push(id);
  effects.push({ type: 'STORY_BEAT', id });
}

/** 스토리 동료 합류 — joined 표시·여유 있으면 자동 동행·합류 서사 해금. */
function joinCompanion(s, id, effects) {
  const def = Dungeon.STORY_COMPANIONS[id];
  if (!def) return false;
  const dg = ensureDungeon(s);
  if (dg.comp.joined[id]) return false;
  dg.comp.joined[id] = true;
  if (dg.comp.active.length + dg.merc.active.length < Dungeon.MAX_ACTIVE_EXTRA) dg.comp.active.push(id);
  unlockStory(s, id === 'kaela' ? 'kaela_join' : id === 'sera' ? 'sera_join' : 'floor3_enter', effects);
  effects.push({ type: 'DUNGEON_COMPANION_JOIN', id, name: def.name });
  effects.push({ type: 'TOAST', text: '스토리 동료 합류 — ' + def.name + ' · ' + def.title });
  pushLedger(s, '[심연] 스토리 동료 합류 · ' + def.name + ' — ' + def.title, { kind: 'dungeon', net: 0 });
  recordVerdict(s, { kind: 'dungeon', text: '스토리 동료 합류 — ' + def.name + ' (' + def.title + ')' });
  return true;
}

/** 2026-12-20 밸런스 개편 — 스토리 동료 지연 합류 판정(조건은 rules.STORY_RECRUIT).
 *  카엘라: 1층 2회 정화 또는 누적 30처치 · 세라: 2층 2회 정화 · 발렌: 3층(아즈고라스) 1회 돌파 후 재도전(3층 재진입). */
function maybeJoinStoryCompanions(s, effects, opts = {}) {
  let dg = ensureDungeon(s);
  const fc = dg.floorClears || { 1: 0, 2: 0, 3: 0 };
  const rec = Dungeon.STORY_RECRUIT || {};
  if (!dg.comp.joined.kaela && ((fc[1] || 0) >= (rec.kaela ? rec.kaela.floorClears : 2) || (dg.kills || 0) >= (rec.kaela ? rec.kaela.totalKills : 30))) {
    joinCompanion(s, 'kaela', effects);
    dg = ensureDungeon(s);
  }
  if (!dg.comp.joined.sera && (fc[2] || 0) >= (rec.sera ? rec.sera.floorClears : 2)) {
    joinCompanion(s, 'sera', effects);
    dg = ensureDungeon(s);
  }
  if (!dg.comp.joined.valen && opts.floor3Entry === true && (dg.clears || 0) >= (rec.valen ? rec.valen.clearsBefore : 1)) {
    joinCompanion(s, 'valen', effects);
    dg = ensureDungeon(s);
  }
  return dg;
}

/** 3층 보스 레이드 기본 동료(리아·코르반) 합류 — 3층 진입에서만 부른다. */
function joinRaidBaseAllies(s, effects) {
  for (const id of Dungeon.RAID_BASE_ALLIES) {
    if (guildOf(s).roster[id]) continue;
    joinBaseAlly(s, id, effects);
  }
}

/** 3층 심연 제단 진입 — 3막 서사·보스 로어 해금 + 레이드 기본 동료 합류 + (돌파 후 재도전이면) 발렌 합류. */
function enterAbyssStory(s, effects) {
  unlockStory(s, 'floor3_enter', effects);
  unlockStory(s, 'azgorath_encounter', effects);
  joinRaidBaseAllies(s, effects);
  maybeJoinStoryCompanions(s, effects, { floor3Entry: true });
}

/** 동료·용병에게 경험치 — 스토리 동료 성장(레벨)에 반영. */
function grantCompanionXp(s, amount) {
  const dg = ensureDungeon(s);
  for (const id of Dungeon.COMPANION_ORDER) {
    if (!dg.comp.joined[id]) continue;
    const cur = dg.comp.xp[id] ? dg.comp.xp[id].xp : 0;
    dg.comp.xp[id] = { xp: Math.min(725, cur + Math.max(0, Math.round(amount))) };
  }
}

/** 전리품 1개를 상태에 반영(은화·강화석·장비 인스턴스·빈 슬롯 자동 장착).
 *  전설 등급은 뮤즈 items_legendary 인스턴스(접사·세트·소켓)를 고유 uid로 지급하고, 보석이 함께 나온다. */
function applyDropToState(s, dg, run, drop, effects) {
  let item = null;
  let gear = null;
  if (drop.silver > 0) { s.silver += drop.silver; run.loot.silver += drop.silver; noteSilverEarned(s, drop.silver); }
  if (drop.stones > 0) { dg.stones += drop.stones; run.loot.stones += drop.stones; }
  if (drop.gemId && dg.gems && Dungeon.GEM_IDS.includes(drop.gemId)) {
    dg.gems[drop.gemId] = Math.max(0, Math.floor(Number(dg.gems[drop.gemId]) || 0)) + 1;
    dg.gems[drop.gemId] = Math.min(99, dg.gems[drop.gemId]);
    if (effects) effects.push({ type: 'TOAST', text: '보석 획득 — ' + drop.gemId });
  }
  if (drop.legend) {
    const legInst = Dungeon.legendInstanceOf(drop.legend);
    if (legInst) {
      dg.inventory.push(legInst);
      gear = Dungeon.gearOfInstance(legInst);
      if (gear && !dg.equipped[gear.slot]) dg.equipped[gear.slot] = legInst.uid;
      run.loot.items += 1;
      if (legInst.rarity === 'legendary') {
        dg.legendary += 1; run.loot.legendary += 1;
        const g = guildOf(s);
        GuildModules.recordLegendModules(g, legInst.itemId);
        s.rpg.guild = g;
      }
      item = { uid: legInst.uid, gear, autoEquipped: dg.equipped[gear.slot] === legInst.uid, legend: true };
    }
  } else if (drop.itemId) {
    const g = Dungeon.getDungeonGear(drop.itemId);
    if (g) {
      const uid = Dungeon.nextUid(dg);
      dg.inventory.push({ uid, itemId: g.id });
      if (!dg.equipped[g.slot]) dg.equipped[g.slot] = uid;
      run.loot.items += 1;
      if (g.grade === 'legendary') {
        dg.legendary += 1; run.loot.legendary += 1;
        const gg = guildOf(s);
        GuildModules.recordLegendModules(gg, g.id);
        s.rpg.guild = gg;
      }
      gear = g;
      item = { uid, gear: g, autoEquipped: dg.equipped[g.slot] === uid };
    }
  }
  const parts = [];
  if (item && gear) parts.push(Dungeon.GRADE_LABEL[gear.grade] + ' ' + gear.name);
  if (drop.silver > 0) parts.push('+' + drop.silver + ' 은화');
  if (drop.stones > 0) parts.push('강화석 +' + drop.stones);
  if (drop.gemId) parts.push('보석 ' + drop.gemId);
  pushLedger(s, '[심연] 전리품 획득 · ' + (parts.join(' · ') || '빈 상자'), { kind: 'dungeon', net: drop.silver });
  if (item && gear) recordVerdict(s, { kind: 'dungeon', text: '심연 전리품 — ' + Dungeon.GRADE_LABEL[gear.grade] + ' ' + gear.name });
  if (effects) {
    const gradeNow = item && gear ? gear.grade : (drop.grade || null);
    effects.push({ type: 'DUNGEON_PICKUP_RESULT', dropId: drop.id, itemId: item && gear ? gear.id : (drop.itemId || null), grade: gradeNow, silver: drop.silver, stones: drop.stones, uid: item ? item.uid : null, autoEquipped: !!(item && item.autoEquipped), legend: !!drop.legend });
    effects.push({ type: 'SFX', id: gradeNow === 'legendary' ? 'legendary' : gradeNow === 'rare' ? 'rare' : 'coin' });
    if (item && gear) effects.push({ type: 'TOAST', text: Dungeon.GRADE_LABEL[gear.grade] + ' 획득 — ' + gear.name + (item.autoEquipped ? ' (장착)' : '') });
  }
  return item;
}

/** 핫픽스 — BOSS SLAIN 정산 창에 보여 줄 전리품 1건 기록(장비 uid 연결 포함).
 *  보스 격파 직후 바닥에서 직접 주운 드롭도 빠짐없이 남기기 위해 DUNGEON_PICKUP·DUNGEON_VICTORY가 같은 모양으로 기록한다. */
function victoryDropRecord(drop, got) {
  const rec = {
    dropId: drop && drop.id ? String(drop.id) : null,
    itemId: got && got.gear ? got.gear.id : (drop && drop.itemId ? String(drop.itemId) : null),
    grade: got && got.gear ? got.gear.grade : (drop && drop.grade ? String(drop.grade) : null),
    silver: Math.max(0, Math.floor(Number(drop && drop.silver) || 0)),
    stones: Math.max(0, Math.floor(Number(drop && drop.stones) || 0)),
    gemId: drop && typeof drop.gemId === 'string' ? drop.gemId : null,
    uid: got && got.uid ? String(got.uid) : null,
    legend: drop && drop.legend ? { name: String(drop.legend.name || drop.legend.itemId || '전설 장비'), rarity: String(drop.legend.rarity || 'legendary') } : null,
  };
  return rec;
}

/** 승리 정산 기록 누적(보스 격파 후 직접 줍거나 자동 회수한 전리품 포함) — dropId 기준 멱등, 최대 40건. */
function pushVictoryDrop(run, rec) {
  if (!run || !rec) return;
  const cur = Array.isArray(run.victoryDrops) ? run.victoryDrops : [];
  if (rec.dropId && cur.some((x) => x && x.dropId === rec.dropId)) return;
  cur.push(rec);
  run.victoryDrops = cur.slice(-40);
}

/** 바닥에 떨어지는 전리품 1개 추가(월드 이벤트 보상 등) — pendingDrops 상한 40 유지. */
function pushPendingDrop(run, drop) {
  run.dropSeq += 1;
  const d = { id: 'd' + run.dropSeq, killId: drop.killId || ('evt-' + run.dropSeq), enemyType: drop.enemyType || 'event', silver: drop.silver || 0, stones: drop.stones || 0, itemId: drop.itemId || null, grade: drop.grade || null, floor: run.floor, ...(drop.legend ? { legend: drop.legend } : {}), ...(drop.gemId ? { gemId: drop.gemId } : {}) };
  run.pendingDrops.push(d);
  if (run.pendingDrops.length > 40) run.pendingDrops.shift();
  return d;
}

/** 핫픽스(Dot #185 리뷰 1) — 승리 확정 정산 멱등 원장에 원정 id 기록(최근 50개). */
function recordSettledVictoryRun(dg, runId) {
  const id = runId != null ? String(runId) : '';
  if (!id) return;
  const cur = Array.isArray(dg.settledVictoryRunIds) ? dg.settledVictoryRunIds : [];
  if (!cur.includes(id)) cur.push(id);
  dg.settledVictoryRunIds = cur.slice(-50);
}

/** 핫픽스(Dot #185 리뷰 1 · 재검수 2) — 보스 승리 확정 정산(트랜잭션 공용).
 *  DUNGEON_VICTORY 와 이어하기 복구가 정확히 같은 규칙을 쓰도록 분리했다.
 *  호출 전 dg/run 정규화와 미수령 드롭 처리(run.victoryDrops)가 끝나 있어야 한다.
 *  멱등성: 승리 기록·은화·관문·완료 ID(dg.settledVictoryRunIds)를 한 트랜잭션으로 함께 확정한다.
 *  예외가 나면 호출 전 상태로 전부 롤백하고 미정산 승리 영수증(dg.pendingVictoryReceipts)을 보존해
 *  다음 재접속/재이어하기에서 정확히 1회 재시도한다.
 *  opts: { elapsedSecOverride: 전투가 실제로 기록한 값만(없으면 null — 시간 기록 추정 금지), rng, effects, B }
 *  반환: { ok: true } 또는 { ok: false, rolledBack: true, error } */
export function settleBossVictory(s, dg, run, opts = {}) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const effects = Array.isArray(options.effects) ? options.effects : [];
  const rng = options.rng;
  const B = options.B;
  if (!dg || !run || !rng || !B) throw new Error('settleBossVictory: 필요한 상태가 없습니다.');
  // 트랜잭션 스냅샷 — 승리 기록·은화·관문·완료 ID 를 함께 확정하거나 예외 시 전부 되돌린다.
  const snap = snapshotVictoryState(s);
  const effectsLen = effects.length;
  try {
    settleBossVictoryCore(s, dg, run, { ...options, effects, rng, B });
    return { ok: true };
  } catch (err) {
    restoreVictoryState(s, snap);
    effects.length = effectsLen;
    // 미정산 승리 영수증 보존 — 다음 재접속/재이어하기에서 정확히 1회 재시도한다.
    recordPendingVictoryReceipt(s, run, options.elapsedSecOverride);
    return { ok: false, rolledBack: true, error: String((err && err.message) || err) };
  }
}

function settleBossVictoryCore(s, dg, run, opts = {}) {
  const effects = Array.isArray(opts.effects) ? opts.effects : [];
  const rng = opts.rng;
  const B = opts.B;
  if (!dg || !run || !rng || !B) throw new Error('settleBossVictory: 필요한 상태가 없습니다.');
  recordSettledVictoryRun(dg, run.id);
  run.victory = true;
  run.floorCleared = true;
  // 시련 타임어택 — 검증된 양수 전투 타이머만 run에 기록한다(누락·비숫자·0 이하·비유한 값은 0초로 치환하지 않음).
  const elapsedSec = GuildModules.validBattleSeconds(opts.elapsedSecOverride);
  if (elapsedSec != null) run.elapsedSec = elapsedSec;
  dg.clears += 1;
  dg.bossKills += 1;
  dg.bestFloor = 3;
  s.rpg.totals.wins += 1;
  // Batch 5 — 아즈고라스 격파(Act III 정화)를 관문 액트 보스 격파로 기록(Act IV 관문 해금 원천).
  syncGateActBoss(s, 'boss_mephisto');
  // 레이드 격파 보상 — 대량 은화 + 신뢰/위압(상한 클램프는 applyRep)
  const reward = Dungeon.RAID_REWARD;
  s.silver += reward.silver;
  run.loot.silver += reward.silver;
  run.loot.raidSilver = reward.silver;
  noteSilverEarned(s, reward.silver);
  applyRep(s, reward.trust, reward.awe, B);
  // ── Batch 2 (블록 6~10) 승리 보상: 오브 1개 + 보조 젬 1개(결정론 rng) · 패시브 포인트 동기화.
  {
    const g = guildOf(s);
    const orb = Dungeon.MUSE.PoeGems.ORBS[rng.int(Dungeon.MUSE.PoeGems.ORBS.length)];
    if (orb) g.orbs[orb.id] = Math.max(0, Math.floor(Number(g.orbs[orb.id]) || 0)) + 1;
    const gem = rng.pick(Dungeon.MUSE.PoeGems.SUPPORT_GEMS);
    if (gem) g.supportGems[gem.id] = Math.max(0, Math.floor(Number(g.supportGems[gem.id]) || 0)) + 1;
    s.rpg.guild = g;
    GuildModules.syncPassivePoints(s.rpg.guild, s);
    effects.push({ type: 'TOAST', text: '승리 보상 — ' + (orb ? orb.name + ' +1' : '오브') + ' · ' + (gem ? gem.name + ' 보조 젬 +1' : '보조 젬') });
  }
  unlockStory(s, 'ending_cleanse', effects);
  for (const id of Dungeon.COMPANION_ORDER) if (dg.comp.joined[id]) dg.comp.affinity[id] = Math.min(100, (dg.comp.affinity[id] || 0) + 6);
  refreshAchievements(s, effects);
  // ── Batch 3 (블록 11~15): 시즌 시련 원자 정산(combat_direct 영수증) + 세력 평판 ──
  {
    const g = guildOf(s);
    const tr = GuildModules.settleVictoryTrials(g, run, elapsedSec);
    for (const r of tr.results) {
      if (r.passed && !r.alreadyProcessed && !r.alreadyCompleted && r.granted.length) {
        const names = r.granted.map((x) => x.name).join(', ');
        pushLedger(s, '[시련] ' + r.name + ' 돌파 — ' + names, { kind: 'dungeon', net: 0 });
        effects.push({ type: 'TOAST', text: '시즌 시련 돌파 — ' + r.name + ' · ' + names });
        effects.push({ type: 'SFX', id: 'seal' });
        effects.push({ type: 'GUILD_TRIAL_RESULT', trialId: r.trialId, name: r.name, granted: r.granted.map((x) => x.name) });
      }
    }
    GuildModules.repFaction(g, 'imperial_salt', 5);
    GuildModules.repFaction(g, 'abyss_watchers', 8);
    GuildModules.repFaction(g, 'ash_alliance', 4);
    s.rpg.guild = g;
  }
  // ── Batch 4 — 난이도 최종 보스 클리어 기록(발급 결과 객체만 인정) + 파견 턴 경과 ──
  {
    const g = guildOf(s);
    const DM = Dungeon.MUSE.DifficultyModes;
    const diff = Dungeon.difficultyOf(s);
    const made = DM.createFinalBossResult({ bossKind: 'final', isFinalBoss: true, difficulty: diff, bossId: 'azgorath', defeated: true });
    if (made.ok) {
      const rec = DM.recordFinalBossClear(g.difficulty, made.result);
      if (rec.ok) {
        g.difficulty = rec.progress;
        if (rec.newlyUnlocked) {
          const nd = DM.DIFFICULTY_PROFILES[rec.newlyUnlocked];
          effects.push({ type: 'TOAST', text: '난이도 해금 — ' + (nd ? nd.label : rec.newlyUnlocked) });
          pushLedger(s, '[난이도] ' + (nd ? nd.label : rec.newlyUnlocked) + ' 해금', { kind: 'dungeon', net: 0 });
        }
      }
    }
    g.expeditionClock = Math.max(0, Math.floor(Number(g.expeditionClock) || 0)) + 1;
    s.rpg.guild = g;
  }
  // ── Batch 6 훅 — 승리: 하드코어 확정(#102) · 관문 보스/근거(#132) · 모험 일지(#145) · 키/성물·세트/유니크·크래프트 재료·부적(#129/#121/#131/#130) · 스토리(#122) ──
  {
    const gg = guildOf(s);
    const B6 = GuildModules.Batch6;
    B6.b6WorldBossSync(gg, Math.max(1, Math.floor(Number(gg.expeditionClock) || 0)));
    if (gg.b6.hardcore.active) {
      B6.b6HardcoreEvent(gg, { type: 'clear', turnsUsed: 1 });
      const rid = gg.b6.hardcore.active && gg.b6.hardcore.active.runId;
      const fin = B6.b6HardcoreFinalize(gg, createRng(hashIntentId('hcfin|' + rid + '|' + (elapsedSec == null ? 90 : elapsedSec))));
      if (fin.ok && fin.receipt) {
        effects.push({ type: 'TOAST', text: '하드코어 클리어 — ' + fin.receipt.epithet + ' · 명예의 전당 등록' });
        pushLedger(s, '[하드코어] ' + fin.receipt.epithet + ' — 클리어 확정', { kind: 'dungeon', net: 0 });
      }
      gg.b6.hardcore.active = null;
    }
    const wpB = B6.b6WaypointBoss(gg, 'boss_mephisto', 'boss:victory:' + run.id);
    if (wpB.ok && !wpB.duplicate) B6.b6WaypointBasis(gg, 'act4_pandemonium_fortress', 'battle:' + run.id, 'battle');
    B6.b6JourneyPush(gg, 'bossDefeats', { bossId: 'act3_lightning_archbishop', receiptId: 'boss:victory:' + run.id });
    if (elapsedSec != null) B6.b6JourneyPush(gg, 'bossClearTimers', { timerRecordId: 'timer:' + run.id, kind: 'boss_clear_timer', bossId: 'act3_lightning_archbishop', receiptId: 'boss:victory:' + run.id, elapsedMs: Math.max(1000, Math.round(elapsedSec * 1000)) });
    // 키·성물 1개(6승리 회전 → 목장·우버 모두 해금 가능)
    const cyc = B6.B6_KEY_CYCLE[Math.max(0, Math.floor(Number(dg.clears) || 1) - 1) % B6.B6_KEY_CYCLE.length];
    if (B6.b6GrantCowItem(gg, cyc, 1)) effects.push({ type: 'TOAST', text: '우버 성물/열쇠 획득 — ' + (B6.B6_ITEM_LABEL[cyc] || cyc) });
    // 세트/유니크 1점 (미보유 순서대로)
    const suId = B6.b6GrantNextSu(gg, Math.floor(Number(dg.clears) || 0) + Math.floor(Number(dg.bossKills) || 0));
    if (suId) { const piece = B6.SetUniquesMod.getSuSetPiece(suId); const uniq = B6.SetUniquesMod.getSuUnique(suId); effects.push({ type: 'TOAST', text: '세트/유니크 획득 — ' + ((piece || uniq) || {}).name + ' ' + (piece ? '(세트)' : '(유니크)') }); }
    // 크래프트 재료 1묶음
    const kit = B6.b6GrantCraftKit(gg, createRng(hashIntentId('craftkit|' + run.id + '|' + (dg.clears || 0))));
    if (kit.ok) effects.push({ type: 'TOAST', text: '크래프트 재료 획득 — ' + kit.name + ' 재료 묶음 ([모험] 탭 제작)' });
    // 전용 부적(첫 승리: 애니히러스 / 2승리: 기드의 영혼) — 보상 경로에서만
    const uniqCharm = (dg.clears || 0) === 1 ? 'charm_annihilus' : ((dg.clears || 0) === 2 ? 'charm_gheeds_fortune' : null);
    if (uniqCharm) {
      const ucr = B6.b6CharmGrantUnique(gg, uniqCharm, 'uniq-' + uniqCharm, createRng(hashIntentId('uc|' + uniqCharm + '|' + run.id)));
      if (ucr.ok) {
        // v88 — 내부 charmId(charm_annihilus 등)가 토스트에 그대로 노출되지 않게 한글 이름 폴백을 둔다.
        let ucrName = ucr.charm && ucr.charm.name;
        if (!ucrName) { try { ucrName = (B6.CharmBagMod.getUniqueCharm(uniqCharm) || {}).name || null; } catch (e) { ucrName = null; } }
        if (!ucrName) ucrName = uniqCharm === 'charm_gheeds_fortune' ? '기드의 영혼' : '애니히러스';
        effects.push({ type: 'TOAST', text: '전용 부적 획득 — ' + ucrName + ' ([모험] 탭 부적 가방)' });
      }
    }
    s.rpg.guild = gg;
  }
  recordVerdict(s, { kind: 'dungeon', text: '심연 던전 정복 — 불타는 심연의 군주 아즈고라스 처치 · 은화 +' + reward.silver + ' · 신뢰 +' + reward.trust + ' · 위압 +' + reward.awe });
  pushLedger(s, '[심연] 아즈고라스 처치 — 심연의 제단 정복 · 전설 ' + run.loot.legendary + '점 · 처치 ' + run.killed + ' · 보상 은화 +' + fSilver(reward.silver) + ' · 신뢰 +' + reward.trust + ' · 위압 +' + reward.awe, { kind: 'dungeon', net: reward.silver });
  effects.push({ type: 'DUNGEON_VICTORY_RESULT', silver: reward.silver, trust: reward.trust, awe: reward.awe });
  effects.push({ type: 'SFX', id: 'victory' });
}

/** 핫픽스(Dot #185 재검수 2) — 승리 정산 트랜잭션 스냅샷(전체 상태 JSON 사본) · 롤백. */
function snapshotVictoryState(s) {
  return clone(s);
}

function restoreVictoryState(s, snap) {
  for (const k of Object.keys(s)) if (!Object.prototype.hasOwnProperty.call(snap, k)) delete s[k];
  for (const k of Object.keys(snap)) s[k] = snap[k];
}

/** 핫픽스(Dot #185 재검수 2) — 승리 정산이 예외로 롤백됐을 때 재시도용 미정산 승리 영수증 보존(원정별 1개 · 중복 무시). */
function recordPendingVictoryReceipt(s, run, elapsedOverride) {
  const dgNow = ensureDungeon(s);
  const runId = String((run && run.id) || '');
  if (!runId) return null;
  if (Array.isArray(dgNow.settledVictoryRunIds) && dgNow.settledVictoryRunIds.includes(runId)) return null;
  const list = Array.isArray(dgNow.pendingVictoryReceipts) ? [...dgNow.pendingVictoryReceipts] : [];
  if (list.some((r) => r && String(r.runId) === runId)) return list;
  // 현재 activeRun 이 같은 원정이면 그 복원본, 아니면(재시도 중 실패) 전달된 원정 스냅샷을 보존한다.
  const sourceRun = dgNow.activeRun && String(dgNow.activeRun.id || '') === runId ? dgNow.activeRun : run;
  let runSnap = null;
  try { runSnap = JSON.parse(JSON.stringify(sourceRun)); } catch (e) { runSnap = null; }
  if (!runSnap || typeof runSnap !== 'object') return list;
  runSnap.id = runId;
  runSnap.pendingDrops = [];
  runSnap.victory = false;
  runSnap.defeated = false;
  const elapsedSec = GuildModules.validBattleSeconds(elapsedOverride);
  list.push({ runId, run: runSnap, elapsedSec: elapsedSec == null ? null : elapsedSec, createdAtTurn: Math.max(0, Math.floor(Number(s.turn) || 0)) });
  // Dot #185 3차 리뷰 — 미정산 승리 영수증은 상한으로 자르지 않는다(전부 보존).
  ensureDungeon(s).pendingVictoryReceipts = list;
  return list;
}

/** 핫픽스(Dot #185 재검수 2) — 정산 완료된 원정의 미정산 승리 영수증 제거. */
function removePendingVictoryReceipt(s, runId) {
  const id = String(runId == null ? '' : runId);
  if (!id || !s || !s.rpg || !s.rpg.dungeon) return;
  const dgNow = ensureDungeon(s);
  dgNow.pendingVictoryReceipts = (Array.isArray(dgNow.pendingVictoryReceipts) ? dgNow.pendingVictoryReceipts : [])
    .filter((r) => !r || String(r.runId) !== id);
}

/** 핫픽스(Dot #185 재검수 1) — 원정별 드롭 지급 키(runId::dropId). d1 이 원정마다 다시 시작해도 충돌하지 않는다. */
function lootGrantKey(runId, dropId) {
  return String(runId == null ? '' : runId) + '::' + String(dropId == null ? '' : dropId);
}

/** 원정(runId)별 미수령 드롭 영수증 확보(없으면 생성). */
function ensureLootReceipt(dg, runId, turn) {
  const id = String(runId == null ? '' : runId);
  if (!Array.isArray(dg.pendingLootReceipts)) dg.pendingLootReceipts = [];
  let r = dg.pendingLootReceipts.find((x) => x && String(x.runId) === id);
  if (!r) {
    r = { runId: id, drops: [], grantedKeys: [], createdAtTurn: Math.max(0, Math.floor(Number(turn) || 0)) };
    dg.pendingLootReceipts.push(r);
  }
  if (!Array.isArray(r.drops)) r.drops = [];
  if (!Array.isArray(r.grantedKeys)) r.grantedKeys = [];
  return r;
}

/** 핫픽스(Dot #185 리뷰 2) — 드롭 1건 반영이 도중 예외로 끊겨도 부분 지급이 남지 않도록,
 *  applyDropToState 가 건드리는 필드만 복제해 두고 실패 시 되돌린다. */
function snapshotDropApply(s, dg, run) {
  return {
    silver: s.silver,
    ledgerLen: Array.isArray(s.ledger) ? s.ledger.length : -1,
    verdictLog: Array.isArray(s.verdictLog) ? s.verdictLog.slice() : null,
    stones: dg.stones,
    gems: dg.gems && typeof dg.gems === 'object' ? { ...dg.gems } : null,
    invLen: Array.isArray(dg.inventory) ? dg.inventory.length : -1,
    equipped: dg.equipped && typeof dg.equipped === 'object' ? { ...dg.equipped } : null,
    legendary: dg.legendary,
    seq: dg.seq,
    loot: run && run.loot && typeof run.loot === 'object' ? { ...run.loot } : null,
    guild: s.rpg && s.rpg.guild && typeof s.rpg.guild === 'object' ? JSON.parse(JSON.stringify(s.rpg.guild)) : null,
    victoryDrops: run && Array.isArray(run.victoryDrops) ? run.victoryDrops.slice() : null,
  };
}

function restoreDropApply(s, dg, run, snap) {
  s.silver = snap.silver;
  if (snap.ledgerLen >= 0 && Array.isArray(s.ledger)) s.ledger.length = snap.ledgerLen;
  if (snap.verdictLog) s.verdictLog = snap.verdictLog;
  dg.stones = snap.stones;
  if (snap.gems) dg.gems = snap.gems;
  if (snap.invLen >= 0 && Array.isArray(dg.inventory)) dg.inventory.length = snap.invLen;
  if (snap.equipped) dg.equipped = snap.equipped;
  dg.legendary = snap.legendary;
  dg.seq = snap.seq;
  if (snap.loot && run) run.loot = snap.loot;
  if (snap.guild) s.rpg.guild = snap.guild;
  if (snap.victoryDrops && run) run.victoryDrops = snap.victoryDrops;
}

/** 핫픽스(#169 후속 · Dot #185 리뷰 1·2 · 재검수 1·2) — '이어하기' 복구: 보스 격파 후 마을로 복귀하기 전에
 *  (1) 바닥에 남은 미수령 전리품(pendingDrops)을 원정(runId)별 재시도 가능한 영수증(dg.pendingLootReceipts)으로 옮겨
 *      DUNGEON_VICTORY 와 같은 applyDropToState 규칙으로 하나씩 정산한다. 서로 다른 원정의 d1 은 runId::dropId 키로
 *      분리되어 충돌·건너뛰기·덮어쓰기가 없다. 한 건이 실패해도 이미 반영한 드롭은 유지되고 남은 드롭은 영수증에
 *      보존되어 다음 재접속/재시도에서 마저 복구된다(이미 받은 runId::dropId·전설 uid 는 재지급 없음).
 *      구세이브의 단일 pendingLootReceipt 도 normalizeDungeon 이 pendingLootReceipts 로 이관해 그대로 복구한다.
 *  (2) 아직 승리 확정 전이면 settleBossVictory(DUNGEON_VICTORY 와 공용 · 트랜잭션)로 보스 승리 기록·레이드 보상·관문
 *      해금 근거를 정확히 1회 확정한다. 정산 중 예외가 나면 settleBossVictory 가 전부 롤백하고 미정산 승리 영수증
 *      (dg.pendingVictoryReceipts)을 남기며, 다음 재접속/재이어하기에서 영수증으로 재시도한다.
 *      전투가 run 에 실제로 기록한 양수 경과 초만 사용하고 없으면 추정하지 않는다.
 *  반환: { ok, recovered, skipped, failed, silver, stones, items, gems, victorySettled, victoryPending, settledAlready, lootPending } */
export function recoverUnclaimedBossLoot(s, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const out = { ok: false, recovered: 0, skipped: 0, failed: 0, silver: 0, stones: 0, items: 0, gems: 0, victorySettled: false, victoryPending: 0, settledAlready: false, lootPending: 0 };
  if (!s || typeof s !== 'object' || !s.rpg) return out;
  const rawDg = s.rpg.dungeon;
  if (!rawDg || typeof rawDg !== 'object') return out;
  const rawRun = rawDg.activeRun;
  const bossRunPending = !!(rawRun && rawRun.bossDefeated === true && rawRun.victory !== true && rawRun.defeated !== true);
  const legacyReceipt = rawDg.pendingLootReceipt && typeof rawDg.pendingLootReceipt === 'object' ? rawDg.pendingLootReceipt : null;
  const rawReceipts = Array.isArray(rawDg.pendingLootReceipts) ? rawDg.pendingLootReceipts : [];
  const hasReceipt = rawReceipts.some((r) => r && Array.isArray(r.drops) && r.drops.length > 0)
    || !!(legacyReceipt && Array.isArray(legacyReceipt.drops) && legacyReceipt.drops.length > 0);
  const hasPendingVictory = Array.isArray(rawDg.pendingVictoryReceipts) && rawDg.pendingVictoryReceipts.some((r) => r && r.runId);
  // 일반 원정·구세이브·이미 정산/수령 완료 → 무변경.
  if (!bossRunPending && !hasReceipt && !hasPendingVictory) { out.ok = true; return out; }

  const dg = ensureDungeon(s); // 구세이브 단일 pendingLootReceipt → pendingLootReceipts 이관 포함
  const run = dg.activeRun;
  const bossRun = !!(run && run.bossDefeated === true && run.victory !== true && run.defeated !== true);
  let ok = true;

  // 1) 현재 보스 원정의 바닥 미수령 드롭을 '이 원정의' 영수증(runId 키)으로 병합한다.
  //    다른 원정 영수증에 같은 id(d1 등)가 있어도 runId 가 달라 충돌·건너뛰기가 없다.
  if (bossRun) {
    const pending = Array.isArray(run.pendingDrops) ? [...run.pendingDrops] : [];
    if (pending.length > 0) {
      const receipt = ensureLootReceipt(dg, run.id, s.turn);
      const have = new Set(receipt.drops.map((d) => String(d.id)));
      const granted = new Set(receipt.grantedKeys.map(String));
      // 직접 수령 대조 — 이 원정(runId)의 victoryDrops 와 결합해 runId::dropId 로 비교한다.
      const picked = new Set((Array.isArray(run.victoryDrops) ? run.victoryDrops : [])
        .map((x) => (x && x.dropId != null ? lootGrantKey(run.id, x.dropId) : null)).filter(Boolean));
      for (const drop of pending) {
        if (!drop || drop.id == null) continue;
        const id = String(drop.id);
        if (have.has(id)) continue;
        const key = lootGrantKey(run.id, id);
        if (granted.has(key) || picked.has(key)) { granted.add(key); continue; }
        receipt.drops.push(drop);
        have.add(id);
      }
      receipt.grantedKeys = [...granted];
      // 원본 pendingDrops 는 영수증으로 이관 — 이어하기가 원정을 교체해도 소실되지 않는다.
      run.pendingDrops = [];
    }
  }

  // 2) 영수증 정산 — 원정별로 독립 처리(장부용 원정도 원정별로 분리해 다른 원정 victoryDrops 오염 금지).
  try {
    const receipts = Array.isArray(dg.pendingLootReceipts)
      ? dg.pendingLootReceipts.filter((r) => r && Array.isArray(r.drops) && r.drops.length > 0) : [];
    const kept = [];
    for (const receipt of receipts) {
      const rid = String(receipt.runId == null ? '' : receipt.runId);
      const active = rid && dg.activeRun && String(dg.activeRun.id || '') === rid ? dg.activeRun : null;
      const bookRun = active || { id: rid || 'resume-loot', loot: { silver: 0, stones: 0, items: 0, legendary: 0 }, victoryDrops: [] };
      const grantedKeys = new Set((Array.isArray(receipt.grantedKeys) ? receipt.grantedKeys : []).map(String));
      const pickedKeys = new Set(active && Array.isArray(active.victoryDrops)
        ? active.victoryDrops.map((x) => (x && x.dropId != null ? lootGrantKey(rid, x.dropId) : null)).filter(Boolean) : []);
      const queue = [...receipt.drops];
      const remaining = [];
      const invUids = new Set((Array.isArray(dg.inventory) ? dg.inventory : [])
        .map((it) => (it && it.uid != null ? String(it.uid) : null)).filter(Boolean));
      for (const drop of queue) {
        if (!drop || typeof drop !== 'object') { out.skipped += 1; continue; }
        const dropId = drop.id != null ? String(drop.id) : null;
        const key = dropId ? lootGrantKey(rid, dropId) : null;
        const legUid = drop.legend && typeof drop.legend.uid === 'string' ? String(drop.legend.uid) : null;
        // 이미 받은 보상(같은 runId::dropId 가 지급 원장/victoryDrops 에 남음 · 같은 전설 uid 가 인벤토리에 있음)은 다시 지급하지 않는다.
        if ((key && (grantedKeys.has(key) || pickedKeys.has(key))) || (legUid && invUids.has(legUid))) {
          out.skipped += 1;
          if (key) grantedKeys.add(key);
          continue;
        }
        const snap = snapshotDropApply(s, dg, bookRun);
        try {
          const got = applyDropToState(s, dg, bookRun, drop, null);
          // 직접 수령 대조 목록은 그 원정의 activeRun 에만 기록한다(다른 원정 victoryDrops 오염 금지).
          if (active) pushVictoryDrop(active, victoryDropRecord(drop, got));
          if (key) { grantedKeys.add(key); pickedKeys.add(key); }
          if (legUid) invUids.add(legUid);
          if (got && got.uid) invUids.add(String(got.uid));
          out.recovered += 1;
          out.silver += Math.max(0, Math.floor(Number(drop.silver) || 0));
          out.stones += Math.max(0, Math.floor(Number(drop.stones) || 0));
          if (got) out.items += 1;
          if (drop.gemId) out.gems += 1;
        } catch (e) {
          // 실패한 드롭의 부분 반영은 되돌리고 영수증에 남긴다(이미 반영한 다른 드롭은 그대로 유지).
          restoreDropApply(s, dg, bookRun, snap);
          out.failed += 1;
          remaining.push(drop);
        }
      }
      if (remaining.length > 0) {
        kept.push({ runId: rid, drops: remaining, grantedKeys: [...grantedKeys], createdAtTurn: Math.max(0, Math.floor(Number(receipt.createdAtTurn) || 0)) });
        out.lootPending += remaining.length;
      }
    }
    dg.pendingLootReceipts = kept;
  } catch (e) {
    // 영수증 처리 중 예상 밖 예외 — 영수증은 남아 있으므로 승리 정산은 계속 진행한다.
    ok = false;
  }

  // 3) 승리 확정 정산 — 트랜잭션으로 정확히 1회 확정. 예외 시 settleBossVictory 가 전부 롤백하고 영수증을 남긴다.
  let injectedRng = options.rng && typeof options.rng.int === 'function' && typeof options.rng.pick === 'function' && typeof options.rng.state === 'function'
    ? options.rng : null;
  const nextRng = () => {
    if (injectedRng) { const r = injectedRng; injectedRng = null; return r; }
    return createRng(s.rngState);
  };
  const bossRunId = bossRun ? String(run.id || '') : null;
  if (bossRun) {
    const dgNow = ensureDungeon(s);
    const runNow = dgNow.activeRun;
    const already = Array.isArray(dgNow.settledVictoryRunIds) && dgNow.settledVictoryRunIds.includes(bossRunId);
    if (already) {
      // 멱등 원장에 이미 정산된 원정 — 다시 지급하지 않고 승리 표시만 맞춘다.
      runNow.victory = true;
      runNow.floorCleared = true;
      out.settledAlready = true;
      removePendingVictoryReceipt(s, bossRunId);
    } else {
      const rng = nextRng();
      const res = settleBossVictory(s, dgNow, runNow, {
        // 기존 activeRun 에 전투가 실제로 기록한 양수 초만 쓴다(0/비숫자 → null, 시간 기록 추정 금지).
        elapsedSecOverride: runNow.elapsedSec,
        rng, effects: [], B: options.ctx ? options.ctx.B : null,
      });
      if (res && res.ok) {
        s.rngState = rng.state();
        removePendingVictoryReceipt(s, bossRunId);
        out.victorySettled = true;
      } else {
        out.victoryPending += 1;
        ok = false;
      }
    }
  }

  // 4) 이전에 실패한 미정산 승리 영수증 재시도 — 현재 원정이 아닌 원정만(현재 원정은 위 3)에서 처리).
  const pendingVictory = Array.isArray(s.rpg.dungeon && s.rpg.dungeon.pendingVictoryReceipts)
    ? [...s.rpg.dungeon.pendingVictoryReceipts] : [];
  for (const rec of pendingVictory) {
    if (!rec || !rec.runId) continue;
    const rid = String(rec.runId);
    const dgNow = ensureDungeon(s);
    if (Array.isArray(dgNow.settledVictoryRunIds) && dgNow.settledVictoryRunIds.includes(rid)) {
      removePendingVictoryReceipt(s, rid);
      continue;
    }
    if (bossRunId === rid) continue; // 위 3)에서 성공 제거 / 실패 시 영수증 유지
    const runCopy = Dungeon.normalizeRun({ ...(rec.run || {}), id: rid, victory: false, defeated: false, pendingDrops: [] });
    if (!runCopy) continue;
    const rng = nextRng();
    const res = settleBossVictory(s, dgNow, runCopy, {
      elapsedSecOverride: rec.elapsedSec != null ? rec.elapsedSec : null,
      rng, effects: [], B: options.ctx ? options.ctx.B : null,
    });
    if (res && res.ok) {
      s.rngState = rng.state();
      removePendingVictoryReceipt(s, rid);
      out.victorySettled = true;
    } else {
      out.victoryPending += 1;
      ok = false;
    }
  }

  out.ok = ok;
  return out;
}

/** 뮤즈 world_events.js — 층 진입 경 돌발 조우(비밀 보물방·보물 고블린·저주받은 궤적)를 결정론 rng로 정산한다.
 *  보상 은화는 settleWorldEventReward로 수령 원장(claimedEventIds)과 한 번에 반영해 중복 수령을 막는다. */
function resolveFloorWorldEvent(s, dg, run, rng, floor, effects) {
  if (floor < 1 || !run) return;
  const WE = Dungeon.WorldEvents;
  const settleSilver = (eventId, silver, kind, label) => {
    // 닷 리뷰(#82): 소수 은화 잔액(예: 287.20896)을 반올림하지 않고 그대로 더한다.
    // 닷 #112 리뷰: 오염된 잔액(문자열·음수·NaN)은 정산 자체를 거부한다(무변경).
    if (typeof s.silver !== 'number' || !Number.isFinite(s.silver) || s.silver < 0) return false;
    if (!Array.isArray(dg.claimedEventIds)) return false;
    const grant = typeof silver === 'number' && Number.isFinite(silver) && silver >= 0 ? silver : 0;
    const settle = WE.settleWorldEventReward({ silver: s.silver, claimedEventIds: dg.claimedEventIds }, eventId, { silver: grant });
    if (!settle.ok) return false;
    s.silver = settle.save.silver;
    dg.claimedEventIds = [...settle.save.claimedEventIds].slice(-200);
    effects.push({ type: 'TOAST', text: label + ' · +' + settle.silverGranted + ' 은화' });
    return true;
  };
  // 이미 수령한 같은 순번의 사건 id는 추첨부터 건너쳐 rng·상태를 건드리지 않는다(닷 #112 멱등).
  const claimedSet = new Set(Array.isArray(dg.claimedEventIds) ? dg.claimedEventIds.map(String) : []);
  const planEvent = (kind) => {
    const seq = Math.floor(Number(dg.eventSeq) || 0) + 1;
    const eventId = WE.makeEventId('dg', seq, kind);
    if (!eventId || claimedSet.has(eventId)) return null;
    return { seq, eventId };
  };
  // 1) 비밀 보물방 — 정산(원장) 성공 시에만 성소·장비·알림을 반영한다(닷 #112 반례).
  const ev1 = planEvent('secret');
  if (ev1 && WE.rollSecretRoom(rng, { discoveryBonus: Dungeon.WORLD_EVENT.secretChanceBonus })) {
    const claim = WE.claimSecretRoomLoot(WE.createSecretRoom({ eventId: ev1.eventId, floor }), rng);
    if (claim.ok && claim.loot) {
      const settled = settleSilver(ev1.eventId, claim.loot.silver, 'secret_room', '비밀 보물방 발견');
      if (settled) {
        dg.eventSeq = ev1.seq;
        claimedSet.add(ev1.eventId);
        if (claim.loot.shrineId) {
          const applied = WE.applyShrine(dg.activeShrines, claim.loot.shrineId);
          if (applied.ok) dg.activeShrines = applied.effects;
          const sh = WE.getShrine(claim.loot.shrineId);
          if (sh) effects.push({ type: 'TOAST', text: '성소의 힘 — ' + sh.name + ' (' + sh.durationTurns + '층)' });
        }
        if (claim.loot.itemTier) {
          const dropId = WE.makeEventId('dg', ++dg.seq, 'evt');
          const loot = Dungeon.rollKillLoot(rng, claim.loot.itemTier === 'legendary' ? 'azgorath' : 'skeleton_champion', { luck: 0, level: playerLevelOf(s), dropId, guaranteeLegendary: claim.loot.itemTier === 'legendary' });
          pushPendingDrop(run, { enemyType: 'secret_room', silver: 0, stones: 0, itemId: loot.itemId, grade: loot.grade, legend: loot.legend, gemId: loot.gemId });
        }
        effects.push({ type: 'DUNGEON_WORLD_EVENT', kind: 'secret_room', shrineId: claim.loot.shrineId || null, silver: claim.loot.silver });
      }
    }
  }
  // 2) 보물 고블린 — 제한 턴 안에 플레이어 공격력으로 처치하면 보상, 넘기면 도망
  const ev2 = planEvent('goblin');
  if (ev2 && WE.rollGoblinSpawn(rng)) {
    dg.eventSeq = ev2.seq;
    claimedSet.add(ev2.eventId);
    let g = WE.createGoblinEncounter({ eventId: ev2.eventId, floor });
    let reward = null;
    const atk = Math.max(1, Math.round(Dungeon.playerStats(s).atk));
    for (let t = 0; t < 8 && !g.defeated && !g.escaped; t += 1) {
      const hit = WE.applyGoblinDamage(g, atk, { rng });
      g = hit.state;
      if (hit.defeated) { reward = hit.reward; break; }
      g = WE.advanceGoblinTurn(g);
    }
    if (reward) {
      const loot = Dungeon.rollKillLoot(rng, g.defeated && reward.itemTier === 'legendary' ? 'azgorath' : reward.itemTier ? 'skeleton_champion' : 'skeleton_warrior', { luck: 0, level: playerLevelOf(s), dropId: reward.itemTier ? WE.makeEventId('dg', ++dg.seq, 'evt') : null, guaranteeLegendary: reward.itemTier === 'legendary' });
      pushPendingDrop(run, { enemyType: 'treasure_goblin', silver: reward.silver, stones: 0, itemId: reward.itemTier ? loot.itemId : null, grade: reward.itemTier || null, legend: reward.itemTier ? loot.legend : null, gemId: reward.itemTier ? loot.gemId : null });
      effects.push({ type: 'DUNGEON_WORLD_EVENT', kind: 'treasure_goblin', silver: reward.silver });
      pushLedger(s, '[심연] 돌발 조우 · 보물 고블린 처치 — 은화 +' + reward.silver, { kind: 'dungeon', net: 0 });
    } else {
      effects.push({ type: 'DUNGEON_WORLD_EVENT', kind: 'treasure_goblin_escaped', silver: 0 });
      effects.push({ type: 'TOAST', text: '보물 고블린이 도망쳤다…' });
    }
  }
  // 3) 저주받은 궤적 — 열면 저주(은화 적음) 또는 횡재. 정산 성공 시에만 저주·장비·알림을 반영한다.
  const ev3 = planEvent('chest');
  if (ev3 && WE.drawRng(rng) < 0.12) {
    const opened = WE.openCursedChest(WE.createCursedChest({ eventId: ev3.eventId, floor }), rng);
    if (opened.ok && opened.loot) {
      const settled = settleSilver(ev3.eventId, opened.loot.silver, 'cursed_chest', opened.cursed ? '저주받은 궤적 개봉(저주)' : '저주받은 궤적 개봉');
      if (settled) {
        dg.eventSeq = ev3.seq;
        claimedSet.add(ev3.eventId);
        if (opened.curse) {
          const applied = WE.applyShrine(dg.activeShrines, 'greed');
          dg.activeShrines = applied.ok ? applied.effects.map((e) => ({ ...e, remainingTurns: Math.min(e.remainingTurns, opened.curse.durationTurns) })) : dg.activeShrines;
        }
        if (opened.loot.itemTier) {
          const loot = Dungeon.rollKillLoot(rng, 'skeleton_champion', { luck: 0, level: playerLevelOf(s), dropId: WE.makeEventId('dg', ++dg.seq, 'evt') });
          pushPendingDrop(run, { enemyType: 'cursed_chest', silver: 0, stones: 0, itemId: loot.itemId, grade: loot.grade, legend: loot.legend, gemId: loot.gemId });
        }
        effects.push({ type: 'DUNGEON_WORLD_EVENT', kind: 'cursed_chest', cursed: !!opened.cursed, silver: opened.loot.silver });
      }
    }
  }
}
function playerLevelOf(s) {
  return Prog.levelFromXp(s.rpg && s.rpg.chars && s.rpg.chars.asel ? s.rpg.chars.asel.xp : 0);
}

/** 거점 포탈로 층에 들어갔을 때 원정 성격을 보정한다(3층은 보스 레이드). */
function originFixForWarp(run, floor) {
  if (floor === 3) run.origin = 'raid';
  else if (run.origin === 'village' || run.origin === 'raid') run.origin = 'city';
}
const FIGHTABLE_EVENTS = new Set(['ev-ambush', 'ev-bandits', 'ev-pirates', 'ev-guard']);
export function canFightEvent(ev) {
  return !!(ev && (ev.kind === 'ambush' || FIGHTABLE_EVENTS.has(ev.id)));
}

export function eventEnemies(ev) {
  if (!ev) return ['bandit'];
  if (ev.id === 'ev-pirates') return ['pirate', 'pirate'];
  if (ev.id === 'ev-guard') return ['bandit', 'bandit'];
  return ['bandit', 'bandit'];
}

function questFailReason(reason) {
  return ({
    not_done: '아직 의뢰 목표를 달성하지 못했습니다.',
    already_paid: '이미 보상을 받은 의뢰입니다.',
    already_claimed: '이미 보상을 받은 의뢰입니다.',
    unknown_instance: '사라졌거나 이미 정리된 의뢰입니다.',
    instance_mismatch: '의뢰 정보가 일치하지 않습니다.',
    cooldown: '아직 반복 수락 쿨다운이 끝나지 않았습니다.',
    invalid: '의뢰 정보가 올바르지 않습니다.',
  }[reason] || '보상을 받을 수 없습니다.');
}

function facilityFailReason(q) {
  if (!q) return '업그레이드할 수 없습니다.';
  return ({
    unknown_facility: '없는 거점 시설입니다.',
    invalid_input: '거점 정보를 확인할 수 없습니다.',
    max_level: '이미 최대 단계(5단계)입니다.',
    guild_level_too_low: '길드 레벨이 부족합니다 (필요 Lv.' + (q.requiredGuildLevel || 1) + ').',
    prerequisite_not_met: '선행 시설이 부족합니다' + (q.requires ? ' (' + q.requires.id + ' ' + q.requires.level + '단계 필요)' : '') + '.',
    not_enough_silver: '은화가 ' + fSilver(Math.max(1, Math.ceil(q.missingSilver || 0))) + ' 부족합니다.',
  }[q.reason] || '업그레이드할 수 없습니다.');
}

function passiveFailReason(reason) {
  return ({
    invalid_state: '패시브 상태가 올바르지 않습니다.',
    unknown_node: '없는 패시브 노드입니다.',
    already_allocated: '이미 투자한 노드입니다.',
    no_points: '가용 패시브 포인트가 없습니다.',
    not_connected: '연결된 노드에 먼저 투자해야 합니다.',
    cannot_refund_start: '시작 노드는 환불할 수 없습니다.',
    not_allocated: '투자하지 않은 노드입니다.',
    would_disconnect: '환불하면 다른 투자 노드가 시작점과 끊어집니다.',
  }[reason] || '패시브를 변경할 수 없습니다.');
}

/** Batch 6 — 정수 클램프 헬퍼. */
const int = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.floor(n) : d; };
/** Batch 6 — 온보딩 튜토리얼 2/3 → 3/3 (야외 필드·던전 첫 진입). */
function b6AdvanceTutorialEnter(s, effects) {
  const g0 = guildOf(s);
  if (GuildModules.Batch6.b6TutorialStep(g0) === 2) {
    GuildModules.Batch6.b6TutorialSet(g0, { step: 3 });
    effects.push({ type: 'TOAST', text: '📜 튜토리얼 3/3 — 첫 적을 처치하고 전리품을 획득하세요!' });
    effects.push({ type: 'B6_TUTORIAL', step: 3 });
  }
  s.rpg.guild = g0;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function routeTurns(state, route, B, from, to) {
  return Econ.routeTurnsFor(route, from || state.city, to || state.dest, B);
}

export function can(state, intent, ctx) {
  const { B, C } = ctx;
  const t = TRANSITIONS[state.phase];
  if (!t) return { ok: false, reason: '지금은 행동할 수 없습니다.' };
  if (!(intent.type in t) && intent.type !== 'OPEN_LEDGER') {
    return { ok: false, reason: '지금 단계에서는 할 수 없습니다.' };
  }
  switch (intent.type) {
    case 'BUY': {
      if (!C.goodOrder.includes(intent.good)) return { ok: false, reason: '없는 교역품입니다.' };
      const qty = Number(intent.qty);
      if (!Number.isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) return { ok: false, reason: '수량을 확인하세요.' };
      const affordable = Econ.maxAffordable(state, state.city, intent.good, ctx);
      const loadable = Econ.maxLoadable(state, state.city, intent.good, ctx);
      if (qty > affordable) return { ok: false, reason: '은화가 ' + fSilver(Econ.buyPrice(state, state.city, intent.good, ctx) * qty - state.silver) + ' 부족합니다.' };
      if (qty > loadable) return { ok: false, reason: '적재 ' + Econ.capacity(state, B) + '칸을 넘습니다 (남은 ' + fSilver(Econ.capacity(state, B) - Econ.cargoWeight(state, B)) + '칸).' };
      return { ok: true };
    }
    case 'SELL': {
      const qty = Number(intent.qty);
      if (!Number.isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) return { ok: false, reason: '수량을 확인하세요.' };
      if ((state.cargo[intent.good] || 0) < qty) return { ok: false, reason: '보유 수량이 부족합니다.' };
      return { ok: true };
    }
    case 'BUY_RUMOR': {
      const lock = Rumors.gradeLocked(state, intent.grade, B);
      if (lock) return { ok: false, reason: lock };
      const meta = Rumors.gradeMeta(intent.grade, B, state);
      if (state.silver < meta.price) return { ok: false, reason: '은화가 ' + fSilver(Math.max(1, Math.ceil(meta.price - state.silver))) + ' 부족합니다.' };
      if (!state.rumorShop.some((o) => o.id === intent.offerId)) return { ok: false, reason: '이미 사라진 소문입니다.' };
      return { ok: true };
    }
    case 'PLAN_ROUTE': {
      if (!C.cityOrder.includes(intent.to)) return { ok: false, reason: '없는 도시입니다.' };
      if (intent.to === state.city) return { ok: false, reason: '지금 있는 도시입니다.' };
      return { ok: true };
    }
    case 'PICK_ROUTE': {
      if (!state.dest) return { ok: false, reason: '목적지를 먼저 정하세요.' };
      if (intent.route !== 'sea' && !C.routeOrder.includes(intent.route)) return { ok: false, reason: '없는 경로입니다.' };
      if (intent.route === 'sea' && !Econ.isSeaPair(state.city, state.dest)) return { ok: false, reason: '이 두 도시 사이에는 해상 항로가 없습니다.' };
      if (intent.route === 'water' && Econ.seasonKey(state.turn, B) === 'winter') return { ok: false, reason: '겨울에는 수로가 폐쇄됩니다.' };
      if (![0, 1, 2, 3].includes(intent.escort)) return { ok: false, reason: '호위 편성이 잘못되었습니다.' };
      const load = Econ.cargoWeight(state, B, intent.route);
      if (load > Econ.capacity(state, B) + 1e-9) return { ok: false, reason: '적재가 마차 칸을 넘습니다.' };
      return { ok: true };
    }
    case 'ADVANCE': {
      if (state.event) return { ok: false, reason: '먼저 이벤트를 처리하세요.' };
      if (!state.trip) return { ok: false, reason: '여정이 없습니다.' };
      return { ok: true };
    }
    case 'RESOLVE_EVENT': {
      if (!state.event) return { ok: false, reason: '처리할 이벤트가 없습니다.' };
      const ch = state.event.choices.find((c) => c.id === intent.choiceId);
      if (!ch) return { ok: false, reason: '없는 선택입니다.' };
      const need = ch.effects && ch.effects.goods && ch.effects.goods.grain;
      if (need && (state.cargo.grain || 0) < -need) return { ok: false, reason: '나눌 곡물이 모자랍니다.' };
      if (ch.effects && ch.effects.tactic === 'toll') {
        const cost = ch.effects.tacticSilver != null ? ch.effects.tacticSilver : ((B.tactic && B.tactic.tollSilver) || 70);
        if (state.silver < cost) return { ok: false, reason: '은화가 ' + fSilver(Math.max(1, Math.ceil(cost - state.silver))) + ' 부족합니다.' };
      }
      return { ok: true };
    }
    case 'CONFIRM_SETTLEMENT': {
      if (state.settleResult) return { ok: false, reason: '이미 정산된 여정입니다.' };
      if (state.trip && state.trip.settled) return { ok: false, reason: '이미 정산된 여정입니다.' };
      const q = Econ.quoteSettlement(state, ctx, intent.choice);
      if (!q.ok) return { ok: false, reason: q.reason };
      return { ok: true };
    }
    case 'NEXT_TURN': {
      if (!state.settleResult) return { ok: false, reason: '정산을 먼저 확정하세요.' };
      return { ok: true };
    }
    case 'ACCEPT_CONTRACT': {
      if (state.contract) return { ok: false, reason: '이미 진행 중인 계약이 있습니다.' };
      if (!state.offers.some((o) => o.id === intent.id)) return { ok: false, reason: '이미 사라진 제안입니다.' };
      return { ok: true };
    }
    case 'REPAY': {
      if (state.debt <= 0) return { ok: false, reason: '갚을 빚이 없습니다.' };
      if (intent.amount !== 'all' && (!(Number(intent.amount) > 0))) return { ok: false, reason: '상환액을 확인하세요.' };
      const amount = intent.amount === 'all' ? Math.min(state.silver, state.debt) : Number(intent.amount);
      if (amount > state.silver) return { ok: false, reason: '은화가 부족합니다.' };
      if (amount > state.debt) return { ok: false, reason: '빚보다 많이 갚을 수 없습니다.' };
      return { ok: true };
    }
    case 'UPGRADE': {
      const u = C.upgrades.find((x) => x.id === intent.id);
      if (!u) return { ok: false, reason: '없는 설비입니다.' };
      if (state.upgrades.includes(u.id)) return { ok: false, reason: '이미 보유했습니다.' };
      if (u.need && !state.upgrades.includes(u.need)) return { ok: false, reason: '이전 단계가 필요합니다.' };
      if (state.silver < u.cost) return { ok: false, reason: '은화가 ' + fSilver(u.cost - state.silver) + ' 부족합니다.' };
      return { ok: true };
    }
    case 'BUY_GEAR': {
      const item = Gear.getGear(intent.itemId);
      if (!item) return { ok: false, reason: '없는 장비입니다.' };
      const price = Gear.shopPrice(item, { cityCoef: Prog.cityShopCoef(state.city), trust: Prog.shopTrust(state) });
      if (state.silver < price) return { ok: false, reason: '은화가 ' + fSilver(price - state.silver) + ' 부족합니다.' };
      return { ok: true };
    }
    case 'SELL_GEAR': {
      const item = Gear.getGear(intent.itemId);
      if (!item) return { ok: false, reason: '없는 장비입니다.' };
      if (!Prog.ownsGear(state, item.id)) return { ok: false, reason: '보유하지 않은 장비입니다.' };
      if (Prog.isEquipped(state, item.id)) return { ok: false, reason: '장착 중인 장비는 먼저 해제하세요.' };
      return { ok: true };
    }
    case 'EQUIP_GEAR': {
      const item = Gear.getGear(intent.itemId);
      if (!item) return { ok: false, reason: '없는 장비입니다.' };
      if (!Prog.ownsGear(state, item.id)) return { ok: false, reason: '보유하지 않은 장비입니다.' };
      return { ok: true };
    }
    case 'ACCEPT_QUEST': {
      const quest = Quests.getQuest(intent.questId);
      if (!quest) return { ok: false, reason: '없는 의뢰입니다.' };
      if (quest.city !== state.city) return { ok: false, reason: '이 도시 길드의 의뢰가 아닙니다.' };
      const rpg = Prog.rpgOf(state);
      if (rpg.activeQuests.length >= Prog.MAX_ACTIVE_QUESTS) return { ok: false, reason: '동시에 수행할 수 있는 의뢰는 ' + Prog.MAX_ACTIVE_QUESTS + '건까지입니다.' };
      const acc = Quests.canAccept(quest, Prog.questAcceptCtx(state));
      if (!acc.ok) {
        const why = { trust: '신뢰가 부족합니다.', awe: '위압이 부족합니다.', already_active: '이미 수행 중인 의뢰입니다.', cooldown: '반복 수락 대기 중입니다(턴 ' + acc.readyTurn + '부터).' }[acc.reason] || '지금은 수락할 수 없습니다.';
        return { ok: false, reason: why };
      }
      if (state.silver < (quest.cost || 0)) return { ok: false, reason: '착수금 ' + fSilver((quest.cost || 0) - state.silver) + ' 은화가 부족합니다.' };
      return { ok: true };
    }
    case 'CLAIM_QUEST_REWARD': {
      const inst = Prog.findActiveQuest(state, intent.instanceId);
      if (!inst) return { ok: false, reason: '사라졌거나 이미 정리된 의뢰입니다.' };
      const rpg = Prog.rpgOf(state);
      const claim = Quests.claimReward(inst.questId, inst.instanceId, rpg.claimedRewardIds, rpg.activeQuests);
      if (!claim.ok) return { ok: false, reason: questFailReason(claim.reason) };
      return { ok: true };
    }
    case 'START_COMBAT': {
      if (state.phase === 'HUB') {
        const inst = Prog.findActiveQuest(state, intent.instanceId);
        if (!inst) return { ok: false, reason: '출동할 의뢰가 없습니다.' };
        if (inst.done) return { ok: false, reason: '이미 달성한 의뢰입니다. 보상을 받으세요.' };
        const quest = Quests.getQuest(inst.questId);
        if (!quest) return { ok: false, reason: '없는 의뢰입니다.' };
        if (quest.type === 'escort' || !Prog.encounterFor(quest.id).length) return { ok: false, reason: '이 의뢰는 탐사 전투가 아니라 목적지 도착으로 완료됩니다.' };
        return { ok: true };
      }
      if (!state.event) return { ok: false, reason: '맞설 조우가 없습니다.' };
      if (!canFightEvent(state.event)) return { ok: false, reason: '이 조우는 전투로 풀 수 없습니다.' };
      return { ok: true };
    }
    case 'COMBAT_ACTION': {
      const c = state.rpg && state.rpg.combat;
      if (!c || !c.battle) return { ok: false, reason: '진행 중인 전투가 없습니다.' };
      if (c.battle.status !== 'ongoing') return { ok: false, reason: '이미 끝난 전투입니다.' };
      const act = intent.action || {};
      if (!Combat.COMBAT_ACTIONS.includes(act.type)) return { ok: false, reason: '알 수 없는 전투 행동입니다.' };
      if (act.type === 'bribe' && state.silver < c.battle.bribeCost) return { ok: false, reason: '은화가 ' + fSilver(Math.max(1, Math.ceil(c.battle.bribeCost - state.silver))) + ' 부족합니다.' };
      if (act.type === 'skill' && act.skill && !Combat.COMBAT_SKILLS.includes(act.skill)) return { ok: false, reason: '없는 파트너 스킬입니다.' };
      return { ok: true };
    }
    case 'LEGACY_TO_VILLAGE': {
      // 구 무역 단계(MARKET/ROUTE/TRANSIT/COMBAT/SETTLE)에서만 허용되는 명시적 마이그레이션.
      if (!['MARKET', 'ROUTE', 'TRANSIT', 'COMBAT', 'SETTLE'].includes(state.phase)) return { ok: false, reason: '이전 여정 단계의 저장이 아닙니다.' };
      return { ok: true };
    }
    case 'ENTER_DUNGEON': {
      // ?v=89 (M10) — 3층 보스 레이드 직행(ENTER_DUNGEON raid:true, 3층)도 같은 ACT 잠금 validator 로 차단한다(HUB·TRANSIT 어느 단계에서 보내도).
      // (거점·의뢰·조우 입장은 1층/0층이라 잠금 대상이 아니다. 해금 원천은 b5.townField 하나.)
      if (intent.raid === true) {
        const raidLock = Act1FixV89.floorLockState(GuildModules.batch5ActProgress(GuildModules.guildOf(state)), 3);
        if (raidLock.locked) return { ok: false, reason: raidLock.message };
      }
      if (state.phase === 'HUB') {
        if (intent.instanceId != null) {
          const inst = Prog.findActiveQuest(state, intent.instanceId);
          if (!inst) return { ok: false, reason: '출동할 의뢰가 없습니다.' };
          if (inst.done) return { ok: false, reason: '이미 달성한 의뢰입니다. 보상을 받으세요.' };
          const q = Quests.getQuest(inst.questId);
          if (!q || q.type === 'escort') return { ok: false, reason: '이 의뢰는 목적지 도착으로 완료됩니다.' };
        }
        return { ok: true };
      }
      if (state.phase === 'TRANSIT') {
        if (!state.event) return { ok: false, reason: '맞설 조우가 없습니다.' };
        if (!canFightEvent(state.event)) return { ok: false, reason: '이 조우는 심연 던전으로 맞설 수 없습니다.' };
        return { ok: true };
      }
      return { ok: false, reason: '지금은 심연 던전에 입장할 수 없습니다.' };
    }
    case 'DUNGEON_KILL': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (run.victory || run.defeated) return { ok: false, reason: '이미 끝난 원정입니다.' };
      if (!Dungeon.ENEMIES[intent.enemyType]) return { ok: false, reason: '알 수 없는 적입니다.' };
      if (!intent.killId) return { ok: false, reason: '처치 식별자가 없습니다.' };
      if (run.killedIds.includes(String(intent.killId))) return { ok: false, reason: '이미 기록한 처치입니다.' };
      return { ok: true };
    }
    case 'DUNGEON_PICKUP': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (run.victory || run.defeated) return { ok: false, reason: '이미 끝난 원정입니다.' };
      if (!run.pendingDrops.some((d) => d.id === String(intent.dropId))) return { ok: false, reason: '이미 줍거나 사라진 전리품입니다.' };
      return { ok: true };
    }
    case 'DUNGEON_DESCEND': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (run.victory || run.defeated) return { ok: false, reason: '이미 끝난 원정입니다.' };
      if (run.floor >= Dungeon.FLOOR_COUNT) return { ok: false, reason: '마지막 층입니다.' };
      if (!run.floorCleared) return { ok: false, reason: '이 층의 적을 모두 처치해야 심연의 포탈이 열립니다.' };
      return { ok: true };
    }
    case 'DUNGEON_VICTORY': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (!run.bossDefeated) return { ok: false, reason: '아즈고라스를 아직 쓰러뜨리지 못했습니다.' };
      if (run.victory) return { ok: false, reason: '이미 승리한 원정입니다.' };
      // 핫픽스(Dot #185 리뷰 1) — 정산 멱등 원장에 이미 기록된 원정은 승리 표시가 어긋나도 다시 지급하지 않는다.
      const dgV = state.rpg && state.rpg.dungeon;
      if (dgV && Array.isArray(dgV.settledVictoryRunIds) && dgV.settledVictoryRunIds.includes(String(run.id || ''))) return { ok: false, reason: '이미 승리 정산을 마친 원정입니다.' };
      return { ok: true };
    }
    case 'DUNGEON_NEXT_RUN': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (!run.victory) return { ok: false, reason: '승리한 뒤에만 다음 회차를 시작할 수 있습니다.' };
      return { ok: true };
    }
    case 'DUNGEON_DEFEAT': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (run.victory || run.defeated) return { ok: false, reason: '이미 끝난 원정입니다.' };
      return { ok: true };
    }
    case 'DUNGEON_EXIT': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      return { ok: true };
    }
    case 'DUNGEON_EQUIP': {
      const dg = Dungeon.dungeonOf(state);
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      if (!inst) return { ok: false, reason: '보유하지 않은 심연 장비입니다.' };
      // #660 — catalog 미등록(구세이브 잔존) 장비는 상태를 건드리지 않고 거부한다.
      if (!Dungeon.gearOfInstance(inst)) return { ok: false, reason: '알 수 없는 장비입니다 — 장착할 수 없습니다.' };
      return { ok: true };
    }
    case 'DUNGEON_UNEQUIP': {
      const dg = Dungeon.dungeonOf(state);
      if (!Dungeon.DUNGEON_SLOTS.includes(intent.slot)) return { ok: false, reason: '없는 장비 슬롯입니다.' };
      if (!dg.equipped[intent.slot]) return { ok: false, reason: '해제할 장비가 없습니다.' };
      return { ok: true };
    }
    case 'DUNGEON_SALVAGE': {
      const dg = Dungeon.dungeonOf(state);
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      if (!inst) return { ok: false, reason: '보유하지 않은 심연 장비입니다.' };
      // #660 — catalog 미등록(구세이브 잔존) 장비는 상태를 건드리지 않고 거부한다.
      if (!Dungeon.gearOfInstance(inst)) return { ok: false, reason: '알 수 없는 장비입니다 — 분해할 수 없습니다.' };
      if (Dungeon.isEquippedUid(dg, inst.uid)) return { ok: false, reason: '장착 중인 장비는 먼저 해제하세요.' };
      return { ok: true };
    }
    case 'DUNGEON_ENHANCE': {
      // 대장간 장비 강화(뮤즈 alchemy_craft.enhance) — 강화석·재료·은화를 소모한다.
      const q = Dungeon.enhanceQuote(state, String(intent.uid || ''));
      if (!q.ok) return { ok: false, reason: q.reason || '강화할 수 없습니다.' };
      return { ok: true };
    }
    case 'DUNGEON_CRAFT': {
      // 연금술사/대장간 제작(뮤즈 alchemy_craft.craft) — 거점 마을·HUB에서만.
      if (state.phase === 'DUNGEON') {
        const run = activeRunOf(state);
        if (!run || run.floor !== 0) return { ok: false, reason: '연금술·대장간 제작은 거점 마을에서만 할 수 있습니다.' };
      }
      const q = Dungeon.craftQuote(state, String(intent.recipeId || ''));
      if (!q.ok) return { ok: false, reason: q.reason || '제작할 수 없습니다.' };
      return { ok: true };
    }
    case 'DUNGEON_SOCKET_GEM': {
      const q = gemQuote(state, intent, 'socket');
      if (!q.ok) return { ok: false, reason: q.reason };
      return { ok: true };
    }
    case 'DUNGEON_EXTRACT_GEM': {
      const q = gemQuote(state, intent, 'extract');
      if (!q.ok) return { ok: false, reason: q.reason };
      return { ok: true };
    }
    case 'DUNGEON_WARP': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (run.floor !== 0) return { ok: false, reason: '심연의 규열 포탈은 거점 마을에서만 열립니다.' };
      if (![1, 2, 3].includes(Number(intent.floor))) return { ok: false, reason: '없는 층입니다.' };
      // ?v=89 (M10) — fsm 권위 상태 게이트: 1막 완료(1층 정화 → boss_andariel) 전 2막, 2막 완료(boss_duriel) 전 3막 직행을 콘솔·직접 dispatch 로도 차단한다.
      // UI(actMapGo·포탈)와 같은 ACT 잠금 validator(act1_gameplay_fix_v89.floorLockState) · 해금 원천은 b5.townField 하나.
      const floorLock = Act1FixV89.floorLockState(GuildModules.batch5ActProgress(GuildModules.guildOf(state)), Number(intent.floor));
      if (floorLock.locked) return { ok: false, reason: floorLock.message };
      return { ok: true };
    }
    case 'DUNGEON_ENTER_FIELD': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 원정이 없습니다.' };
      if (run.floor !== 0) return { ok: false, reason: '야외 사냥 필드는 거점 마을 성문에서만 출정합니다.' };
      const act = Number(intent.act);
      if (![0, 1, 2].includes(act)) return { ok: false, reason: '없는 야외 필드입니다.' };
      // Batch 5 — Dot #147 보완: 관문(town_field_gates) 판정이 유일한 진입 근거. 잠긴 필드는 상태를 바꾸지 않고 거부한다.
      // GuildModules.guildOf(state)는 순수 정규화(원본 state 불변) — fsm 내부 guildOf(s)와 달리 state에 쓰지 않는다.
      const gate = GuildModules.batch5FieldGateState(GuildModules.guildOf(state), act);
      if (!gate || gate.ok !== true) return { ok: false, reason: fieldGateReasonText(act, gate && gate.reason, gate && gate.requiredBossName) };
      return { ok: true };
    }
    case 'DUNGEON_TO_VILLAGE': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (run.floor === 0) return { ok: false, reason: '이미 거점 마을입니다.' };
      return { ok: true };
    }
    case 'DUNGEON_INN': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run || run.floor !== 0) return { ok: false, reason: '여관은 거점 마을에서만 쉴 수 있습니다.' };
      return { ok: true };
    }
    case 'DUNGEON_BUY_POTION': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run || run.floor !== 0) return { ok: false, reason: '연금술사는 거점 마을에 있습니다.' };
      const cost = { hp: 15, mp: 15, elixir: 40 }[intent.kind];
      if (!cost) return { ok: false, reason: '없는 물약입니다.' };
      if (state.silver < cost) return { ok: false, reason: '은화가 ' + fSilver(Math.max(1, Math.ceil(cost - state.silver))) + ' 부족합니다.' };
      if (intent.kind === 'elixir' && Dungeon.dungeonOf(state).elixir) return { ok: false, reason: '이미 전투 영약을 보유하고 있습니다.' };
      return { ok: true };
    }
    case 'DUNGEON_HIRE': {
      const def = Dungeon.MERCENARIES[intent.mercId];
      if (!def) return { ok: false, reason: '없는 용병입니다.' };
      if (state.phase !== 'DUNGEON' && state.phase !== 'HUB') return { ok: false, reason: '용병 길드는 거점 마을에서만 이용할 수 있습니다.' };
      if (state.phase === 'DUNGEON') {
        const run = activeRunOf(state);
        if (!run || run.floor !== 0) return { ok: false, reason: '용병 길드는 거점 마을에 있습니다.' };
      }
      const dg = Dungeon.dungeonOf(state);
      if (dg.merc.roster.includes(def.id)) return { ok: false, reason: '이미 영입한 용병입니다.' };
      const rosterCap = 4 + GuildModules.guildBuffsOf(GuildModules.guildOf(state)).mercenarySlots;
      if (dg.merc.roster.length >= rosterCap) return { ok: false, reason: '용병 고용·보관 슬롯이 가득 찼습니다 — 선술집 업그레이드로 슬롯이 늘어납니다.' };
      if (state.silver < def.cost) return { ok: false, reason: '은화가 ' + fSilver(Math.max(1, Math.ceil(def.cost - state.silver))) + ' 부족합니다.' };
      return { ok: true };
    }
    case 'DUNGEON_TOGGLE_ALLY': {
      const id = String(intent.id || '');
      const merc = Dungeon.MERCENARIES[id], comp = Dungeon.STORY_COMPANIONS[id];
      if (!merc && !comp) return { ok: false, reason: '없는 동료입니다.' };
      if (state.phase !== 'DUNGEON' && state.phase !== 'HUB') return { ok: false, reason: '지금은 편성할 수 없습니다.' };
      const dg = Dungeon.dungeonOf(state);
      if (merc && !dg.merc.roster.includes(id)) return { ok: false, reason: '아직 영입하지 않은 용병입니다.' };
      if (comp && !dg.comp.joined[id]) return { ok: false, reason: '아직 합류하지 않은 동료입니다.' };
      const activeAll = [...dg.comp.active, ...dg.merc.active];
      if (!activeAll.includes(id) && activeAll.length >= Dungeon.MAX_ACTIVE_EXTRA) {
        return { ok: false, reason: '동행은 아셀 외 최대 ' + Dungeon.MAX_ACTIVE_EXTRA + '명(원정대 최대 ' + Dungeon.MAX_PARTY + '인)까지입니다.' };
      }
      return { ok: true };
    }
    case 'DUNGEON_STORY_SEEN': {
      const dg = Dungeon.dungeonOf(state);
      if (!dg.story.unseen.includes(String(intent.beatId))) return { ok: false, reason: '이미 본 서사입니다.' };
      return { ok: true };
    }
    case 'DUNGEON_STORY_CHOICE': {
      const dg = Dungeon.dungeonOf(state);
      const beat = Story.getBeat(String(intent.beatId));
      if (!beat) return { ok: false, reason: '없는 서사입니다.' };
      if (!beat.choices || !beat.choices[Number(intent.choiceIndex)]) return { ok: false, reason: '없는 선택지입니다.' };
      if (!dg.story.seen.includes(beat.id) && !dg.story.unseen.includes(beat.id)) return { ok: false, reason: '아직 해금되지 않은 서사입니다.' };
      if (dg.story.choices[beat.id] != null) return { ok: false, reason: '이미 선택한 서사입니다.' };
      return { ok: true };
    }
    /* ── Batch 2 (블록 6~10) 길드 어댑터 ── */
    case 'GUILD_UPGRADE': {
      const guild = GuildModules.guildOf(state);
      const q = GuildModules.facilityQuote(state, guild, String(intent.facilityId || ''));
      if (!q.ok) return { ok: false, reason: facilityFailReason(q) };
      return { ok: true };
    }
    case 'GUILD_BESTIARY_CLAIM': {
      const guild = GuildModules.guildOf(state);
      const r = Dungeon.MUSE.MonsterBestiary.claimBestiaryBonus(guild.bestiary, String(intent.speciesId || ''));
      if (!r.ok) return { ok: false, reason: '없는 종족입니다.' };
      if (!(r.granted.dmgBonusPct || r.granted.dropBonusPct)) return { ok: false, reason: r.reason === 'already_claimed' ? '이미 수령한 도감 보상입니다.' : '아직 수령할 도감 보상이 없습니다.' };
      return { ok: true };
    }
    case 'GUILD_ORB_USE': {
      const guild = GuildModules.guildOf(state);
      const dg = Dungeon.dungeonOf(state);
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      const gear = inst ? Dungeon.gearOfInstance(inst) : null;
      const reason = GuildModules.orbUseReason(guild, inst, gear, String(intent.orbId || ''));
      if (reason) return { ok: false, reason };
      return { ok: true };
    }
    case 'GUILD_PASSIVE_ALLOCATE': {
      const guild = GuildModules.guildOf(state);
      GuildModules.syncPassivePoints(guild, state);
      const r = Dungeon.MUSE.PoeGems.allocateNode(guild.passives, String(intent.nodeId || ''));
      if (!r.ok) return { ok: false, reason: passiveFailReason(r.reason) };
      return { ok: true };
    }
    case 'GUILD_PASSIVE_REFUND': {
      const guild = GuildModules.guildOf(state);
      const r = Dungeon.MUSE.PoeGems.refundNode(guild.passives, String(intent.nodeId || ''));
      if (!r.ok) return { ok: false, reason: passiveFailReason(r.reason) };
      return { ok: true };
    }
    case 'GUILD_PASSIVE_RESET': return { ok: true };
    case 'GUILD_GEM_LINK': {
      const guild = GuildModules.guildOf(state);
      const sk = Dungeon.SKILL_BY_ID.get(String(intent.skillId || ''));
      const chk = GuildModules.gemLinkCheck(guild, sk, String(intent.gemId || ''));
      if (!chk.ok) return { ok: false, reason: chk.reason };
      return { ok: true };
    }
    case 'GUILD_GEM_UNLINK': {
      const guild = GuildModules.guildOf(state);
      const sk = Dungeon.SKILL_BY_ID.get(String(intent.skillId || ''));
      const chk = GuildModules.gemUnlinkCheck(guild, sk, String(intent.gemId || ''));
      if (!chk.ok) return { ok: false, reason: chk.reason };
      return { ok: true };
    }
    case 'GUILD_ABYSS_RIFT': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run) return { ok: false, reason: '진행 중인 심연 원정이 없습니다.' };
      if (run.floor !== 0) return { ok: false, reason: '심연 균열은 거점 마을의 심연의 규열 포탈에서만 열립니다.' };
      const stage = Number(intent.stage);
      if (!Number.isInteger(stage) || stage < 1 || stage > 20) return { ok: false, reason: '없는 균열 단계입니다.' };
      // ?v=89 (M10) — 4막(심연 균열)도 UI 와 같은 ACT 잠금 validator(actLockState)로 판정: 아즈고라스(boss_mephisto) 격파 전 직행 차단.
      const riftLock = Act1FixV89.actLockState(GuildModules.batch5ActProgress(GuildModules.guildOf(state)), 'act4', null);
      if (riftLock.locked) return { ok: false, reason: riftLock.message };
      const chk = GuildModules.riftEntryCheck(state, GuildModules.guildOf(state), stage);
      if (!chk.ok) {
        return { ok: false, reason: chk.reason === 'act3_boss_not_defeated' ? '아즈고라스를 처치하면 심연 균열이 열립니다.' : chk.reason === 'stage_locked' ? '이전 단계를 먼저 정화하세요 (최고 ' + chk.highestCleared + '단계).' : '없는 균열 단계입니다.' };
      }
      return { ok: true };
    }
    /* ── Batch 4 — 정본 4차·디아2 핵심 ── */
    case 'GUILD_PVP_DUEL': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '투기장은 거점 마을에서만 열립니다.' };
      if (intent.rivalId && !Dungeon.MUSE.PvpArena.getRivalTeam(String(intent.rivalId))) return { ok: false, reason: '없는 라이벌 팀입니다.' };
      return { ok: true };
    }
    case 'GUILD_EXPEDITION_DISPATCH': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '대기 용병 파견은 거점 마을에서만 보낼 수 있습니다.' };
      if (!intent.mercId || !intent.site) return { ok: false, reason: '파견할 용병과 파견지를 골라 주세요.' };
      const dg = Dungeon.dungeonOf(state);
      if (!dg.merc.roster.includes(String(intent.mercId))) return { ok: false, reason: '영입한 용병만 파견할 수 있습니다.' };
      if (dg.merc.active.includes(String(intent.mercId))) return { ok: false, reason: '출전 중인 용병은 파견할 수 없습니다.' };
      return { ok: true };
    }
    case 'GUILD_EXPEDITION_SETTLE':
    case 'GUILD_EXPEDITION_RECALL':
      return { ok: true };
    case 'GUILD_RELIC_BUY': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '유물은 거점 마을 감정소에서만 살 수 있습니다.' };
      if (state.silver < 120) return { ok: false, reason: '은화가 ' + fSilver(Math.max(1, Math.ceil(120 - state.silver))) + ' 부족합니다.' };
      return { ok: true };
    }
    case 'GUILD_APPRAISE':
    case 'GUILD_CHARM_PLACE':
    case 'GUILD_CHARM_RETURN':
    case 'GUILD_CUBE_TRANSMUTE':
    case 'GUILD_ADVANCE':
    case 'GUILD_AWAKEN':
      return { ok: true };
    case 'GUILD_BELT_USE': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run || run.floor < 1) return { ok: false, reason: '벨트 물약은 던전에서만 사용합니다.' };
      if (run.victory || run.defeated) return { ok: false, reason: '이미 끝난 원정입니다.' };
      return { ok: true };
    }
    case 'GUILD_TOWN_PORTAL': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run || run.floor < 1) return { ok: false, reason: '타운 포탈은 던전에서만 열 수 있습니다.' };
      if (run.victory || run.defeated) return { ok: false, reason: '이미 끝난 원정입니다.' };
      return { ok: true };
    }
    case 'GUILD_VAULT_DEPOSIT':
    case 'GUILD_VAULT_WITHDRAW': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '마을 창고는 거점 마을에서만 열 수 있습니다.' };
      return { ok: true };
    }
    case 'GUILD_BELT_STOCK': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '벨트 물약 보충은 거점 마을에서만 합니다.' };
      return { ok: true };
    }
    case 'GUILD_PORTAL_REENTER': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '마을에서만 타운 포탈로 복귀할 수 있습니다.' };
      const pb = state.rpg && state.rpg.guild && state.rpg.guild.portalBelt;
      if (!pb || !pb.portal || pb.portal.status !== 'returned') return { ok: false, reason: '돌아갈 타운 포탈이 없습니다.' };
      // #661 — 진행 중인 원정이 없거나 포탈의 원정 ID와 다르면 포탈을 소모하지 않고 거부한다.
      // DOT 재검수(2026-12-24): 불일치 데이터(HUB + 일치 activeRun, 종료된 원정, 던전 내부 floor>0)에서도
      // 재입장·종료 플래그 초기화가 일어나지 않도록 DUNGEON 귀환 대기 상태(run.floor===0)를 요구한다.
      const run = activeRunOf(state);
      if (!run) return { ok: false, reason: '진행 중인 심연 원정이 없어 타운 포탈로 돌아갈 수 없습니다.' };
      if (state.phase !== 'DUNGEON') return { ok: false, reason: '타운 포탈 재입장은 던전 귀환 대기 중에만 가능합니다.' };
      if (run.floor !== 0) return { ok: false, reason: '던전 안에서는 타운 포탈로 재입장할 수 없습니다.' };
      if (run.victory || run.defeated) return { ok: false, reason: '이미 끝난 원정입니다.' };
      if (String(run.id) !== String(pb.portal.dungeonId)) return { ok: false, reason: '다른 원정의 타운 포탈입니다.' };
      return { ok: true };
    }
    case 'GUILD_DIFFICULTY_SET': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '난이도는 거점 마을에서만 바꿀 수 있습니다.' };
      const g = GuildModules.guildOf(state);
      if (!g.difficulty.unlocked.includes(String(intent.difficulty || ''))) return { ok: false, reason: '아직 잠긴 난이도입니다.' };
      return { ok: true };
    }
    /* ── Batch 6 — 완전체 ── */
    case 'B6_TAVERN_DICE': case 'B6_TAVERN_GACHA': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '선술집은 거점 마을에서만 열립니다.' };
      return { ok: true };
    }
    case 'B6_RECOVER_CORPSE': {
      const run = activeRunOf(state);
      if (state.phase !== 'DUNGEON' || !run || run.field == null) return { ok: false, reason: '시체 회수는 야외 필드에서만 합니다.' };
      return { ok: true };
    }
    case 'B6_UBER_FIGHT': {
      const g = GuildModules.guildOf(state);
      if (!g.b6.secretCow.unlocked.uberTrial) return { ok: false, reason: '우버 3보스 트라이얼이 잠겨 있습니다 — 열쇠 3종이 필요합니다.' };
      return { ok: true };
    }
    case 'B6_MAP_EVENT_OPEN': case 'B6_MAP_EVENT_SETTLE': return { ok: true };
    case 'B6_HARDCORE_START': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '하드코어 런은 거점 마을에서 시작합니다.' };
      const g = GuildModules.guildOf(state);
      if (g.b6.hardcore.active) return { ok: false, reason: '이미 진행 중인 하드코어 런이 있습니다.' };
      return { ok: true };
    }
    case 'B6_WAYPOINT_TRAVEL': case 'B6_WAYPOINT_UNLOCK': case 'B6_WAYPOINT_RELIC':
      if (!inVillageOrHub(state)) return { ok: false, reason: '웨이포인트 이동은 거점 마을에서만 합니다.' };
      return { ok: true };
    case 'B6_ENCOUNTER_RESOLVE': {
      const g = GuildModules.guildOf(state);
      if (!g.b6.encounters.active) return { ok: false, reason: '진행 중인 돌발 인카운터가 없습니다.' };
      return { ok: true };
    }
    case 'B6_GODDESS_TALK': case 'B6_GODDESS_BLESS': case 'B6_GODDESS_RELAY_CLAIM': {
      if (!inVillageOrHub(state)) return { ok: false, reason: '초코 여신은 거점 마을 광장에서 만날 수 있습니다.' };
      return { ok: true };
    }
    default:
      return { ok: true };
  }
}

export function reduce(state, intent, ctx) {
  const { B, C } = ctx;
  const check = can(state, intent, ctx);
  if (!check.ok) return { ok: false, reason: check.reason, state };

  const s = clone(state);
  const rng = createRng(s.rngState);
  const effects = [];
  // RPG 전용 인텐트는 구세이브(state.rpg 없음)라도 기본 스키마를 갖춘 뒤 처리한다.
  if (RPG_INTENTS.has(intent.type) && (!s.rpg || !s.rpg.chars)) Prog.ensureRpg(s);

  switch (intent.type) {
    case 'START_GAME': {
      s.phase = 'HUB';
      s.startedAt = Date.now();
      s.rumorShop = Rumors.rollShop(s, ctx, rng);
      s.offers = rollOffers(s, ctx, rng);
      s.rumors.push(Events.grantRumor(s, 'fact', ctx, rng));
      pushLedger(s, '[턴 01] 잿빛 성소의 첫 기록 — 검은 소금의 저주가 깨어났다', { kind: 'story', net: 0 });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'LEGACY_TO_VILLAGE': {
      // v90 보완(DOT ③) — 구 무역 단계에 머문 구세이브를 원장(state.ledger)·자산(은화·화물·창고·장비·rpg)은
      //  그대로 보존한 채 실제 거점 마을(DUNGEON · village, 0층 아르덴 성 거점)로 안전 복귀시킨다.
      //  TITLE 전용 START_GAME(can=false)을 거치지 않는 명시적 마이그레이션 인텐트.
      s.phase = 'HUB';
      s.trip = null; s.event = null; s.dest = null; s.settleResult = null; s.settleChoice = null;
      const sub = reduce(s, { type: 'ENTER_DUNGEON', village: true }, ctx);
      if (!sub.ok) return { ok: false, reason: sub.reason, state };
      return { ok: true, state: sub.state, effects: [{ type: 'TOAST', text: '아르덴 성 거점으로 복귀했습니다 — 진행과 자산은 그대로 보존됩니다.' }, ...sub.effects] };
    }
    case 'OPEN_MARKET':
      s.phase = 'MARKET';
      break;
    case 'CLOSE_MARKET':
      s.phase = 'HUB';
      break;
    case 'BUY': {
      const unit = Econ.buyPrice(s, s.city, intent.good, ctx);
      const total = unit * intent.qty;
      s.silver -= total;
      s.cargo[intent.good] += intent.qty;
      { const g = guildOf(s); g.counters.tradesDone = (Number(g.counters.tradesDone) || 0) + 1; GuildModules.repFaction(g, 'silver_consortium', 1); s.rpg.guild = g; }
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + ' · ' + C.goods[intent.good].name + ' ' + intent.qty + '단위 매입 · ' + fSilver(total) + ' 은화', { kind: 'buy', net: -total });
      effects.push({ type: 'SFX', id: 'coin' });
      refreshAchievements(s, effects);
      break;
    }
    case 'SELL': {
      const unit = Econ.sellPrice(s, s.city, intent.good, ctx);
      const total = unit * intent.qty;
      s.silver += total;
      s.cargo[intent.good] -= intent.qty;
      const key = s.city + ':' + intent.good;
      s.depth[key] = (s.depth[key] || 0) + intent.qty;
      { const g = guildOf(s); g.counters.tradesDone = (Number(g.counters.tradesDone) || 0) + 1; GuildModules.repFaction(g, 'silver_consortium', 1); s.rpg.guild = g; noteSilverEarned(s, total); }
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + ' · ' + C.goods[intent.good].name + ' ' + intent.qty + '단위 매도 · +' + fSilver(total) + ' 은화', { kind: 'sell', net: total });
      effects.push({ type: 'SFX', id: 'coin' });
      refreshAchievements(s, effects);
      break;
    }
    case 'BUY_RUMOR': {
      const res = Rumors.buyRumor(s, intent.offerId, intent.grade, ctx, rng);
      if (!res.ok) return { ok: false, reason: res.reason, state };
      s.silver -= res.price;
      s.rumors.push(res.rumor);
      { const g = guildOf(s); g.counters.rumorsHeard = (Number(g.counters.rumorsHeard) || 0) + 1; s.rpg.guild = g; }
      s.rumorShop = s.rumorShop.filter((o) => o.id !== intent.offerId);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 소문 구입 · ' + gradeName(intent.grade) + ' · ' + C.cities[res.rumor.city].name + ' ' + C.goods[res.rumor.good].name + (res.warn ? ' · 리아의 경고' : ''), { kind: 'rumor', net: -res.price });
      effects.push({ type: 'SFX', id: 'rumor' });
      effects.push({ type: 'RIPPLE', city: res.rumor.city, good: res.rumor.good });
      break;
    }
    case 'PLAN_ROUTE':
      s.dest = intent.to;
      s.phase = 'ROUTE';
      break;
    case 'BACK':
      s.phase = 'MARKET';
      s.dest = null;
      break;
    case 'PICK_ROUTE': {
      const turns = routeTurns(s, intent.route, B);
      s.trip = {
        id: 'trip-' + s.seed + '-' + s.turn,
        settlementId: 'st-' + s.seed + '-' + s.turn + '-' + s.city + '-' + s.dest + '-' + intent.route,
        from: s.city,
        to: s.dest,
        route: intent.route,
        vessel: intent.route === 'sea' ? 'ship' : 'wagon',
        escort: intent.escort,
        turns: turns,
        turnsTotal: turns,
        turnsLeft: turns,
        settled: false,
        riskBonus: 0,
      };
      s.escort = intent.escort;
      s.eventsThisTrip = 0;
      s.event = null;
      s.phase = 'TRANSIT';
      if (intent.route === 'sea') {
        recordVerdict(s, {
          kind: 'sea',
          text: C.cities[s.trip.from].name + ' → ' + C.cities[s.trip.to].name + ' · 해상 항로 출항(범선) · 육로 두 계절을 한 계절로',
        });
      }
      s.event = Events.rollEvent(s, ctx, rng, intent.route);
      if (s.event) s.lastEventId = s.event.id;
      effects.push({ type: 'SFX', id: 'depart' });
      break;
    }
    case 'RESOLVE_EVENT': {
      const ch = s.event.choices.find((c) => c.id === intent.choiceId);
      const title = s.event.title;
      const plan = Events.resolveChoice(s, ch, ctx, rng);
      // 화물 손실
      for (const [g, q] of Object.entries(plan.lost)) {
        const take = Math.min(s.cargo[g] || 0, q);
        s.cargo[g] -= take;
        if (take > 0) plan.line = (plan.line ? plan.line + ' · ' : '') + C.goods[g].name + ' ' + take + '단위 손실';
      }
      s.silver = Math.max(0, s.silver + plan.silver);
      applyRep(s, plan.trust, plan.awe, B);
      s.trip.turnsLeft += plan.delay;
      s.trip.riskBonus += plan.risk;
      if (plan.rumorGrade) {
        s.rumors.push(Events.grantRumor(s, plan.rumorGrade, ctx, rng));
        s.rumorShop = s.rumorShop;
      }
      s.eventsThisTrip += 1;
      s.event = null;
      // 판결문 — 전술·해상 선택은 결과까지 한 줄로 남긴다.
      if (plan.verdict) recordVerdict(s, plan.verdict);
      else if (s.trip.route === 'sea') recordVerdict(s, { kind: 'wreck', text: title + ' — ' + ch.label + (plan.line ? ' · ' + plan.line : '') });
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.trip.from].name + '→' + C.cities[s.trip.to].name + ' · ' + ch.label + (plan.ledgerNote ? ' · ' + plan.ledgerNote : ''), { kind: 'event', net: plan.silver });
      effects.push({ type: 'SFX', id: plan.ledgerNote ? 'seal' : 'paper' });
      if (plan.line) effects.push({ type: 'TOAST', text: plan.line });
      break;
    }
    case 'ADVANCE': {
      s.trip.turnsLeft -= 1;
      if (s.trip.turnsLeft > 0) {
        s.event = Events.rollEvent(s, ctx, rng, s.trip.route);
        if (s.event) s.lastEventId = s.event.id;
      } else {
        s.city = s.trip.to;
        s.phase = 'SETTLE';
        s.settleChoice = null;
        s.settleResult = null;
        effects.push({ type: 'SFX', id: 'arrive' });
      }
      break;
    }
    case 'CONFIRM_SETTLEMENT': {
      const q = Econ.quoteSettlement(s, ctx, intent.choice);
      if (!q.ok) return { ok: false, reason: q.reason, state };
      if (s.settledIds.includes(s.trip.settlementId)) return { ok: false, reason: '이미 정산된 여정입니다.', state };
      const before = s.silver;
      let net = q.net;
      for (const g of Object.keys(q.sold)) {
        s.cargo[g] = Math.max(0, s.cargo[g] - q.sold[g]);
        const key = s.city + ':' + g;
        s.depth[key] = (s.depth[key] || 0) + q.sold[g];
      }
      // 지갑이 음수가 될 상황이면 실제 반영액으로 견적을 교정 — 장부·영수증·지갑이 같은 수를 말한다.
      if (before + net < 0) { net = -before; q.net = net; }
      s.silver = Math.max(0, before + net);
      applyRep(s, q.trust, q.awe, B);
      if (q.grudge) s.grudge[s.city] = s.turn + q.grudge - 1;
      const line = Econ.ledgerLine(q, s, ctx);
      pushLedger(s, line, { kind: 'settle', net, city: s.city });
      if (q.choice !== 'spot' || q.revenue > 0) {
        recordVerdict(s, {
          kind: q.choice,
          text: C.cities[s.city].name + ' 도착 — ' + choiceName(q.choice) + ' · ' + (net >= 0 ? '순이익 ' : '손실 ') + Math.abs(Math.round(net)) + ' 은화',
        });
      }
      s.settleResult = { ...q, net, line, silverBefore: before, silverAfter: s.silver };
      s.trip.settled = true;
      s.settledIds.push(s.trip.settlementId);
      if (q.choice === 'contract' || q.choice === 'delay' || q.choice === 'break') s.contract = null;
      // RPG 성장 — 무역 한 동이를 마치면 경험치. 정상 플레이 2턴 안에 첫 레벨업(아셀 25).
      if (s.rpg) {
        const bonus = net > 0 ? 5 : 0;
        const ups = Prog.grantXp(s, { asel: 15 + bonus, lia: 10 + bonus, korban: 10 + bonus });
        Prog.addAffinity(s, 'lia', 1);
        for (const up of ups) effects.push({ type: 'LEVEL_UP', id: up.id, lv: up.after, skills: up.newSkills });
        // 호위 의뢰 — 목적지 도착으로 완료
        for (const inst of s.rpg.activeQuests) {
          if (inst.done) continue;
          const quest = Quests.getQuest(inst.questId);
          if (quest && quest.type === 'escort' && quest.dest === s.city) {
            const idx = s.rpg.activeQuests.findIndex((x) => x.instanceId === inst.instanceId);
            if (idx >= 0) s.rpg.activeQuests[idx] = Quests.recordQuestProgress(inst, quest.target);
            effects.push({ type: 'TOAST', text: '호위 의뢰 목적지 도착 — ' + quest.name + ' · 길드 의뢰판에서 보상을 받으세요' });
          }
        }
      }
      effects.push({ type: 'SFX', id: q.greedy ? 'greed' : 'seal' });
      effects.push({ type: 'TOAST', text: line });
      break;
    }
    case 'NEXT_TURN': {
      endTurn(s, ctx, rng, effects);
      break;
    }
    case 'ACCEPT_CONTRACT': {
      const o = s.offers.find((x) => x.id === intent.id);
      s.contract = { ...o, acceptedTurn: s.turn, advance: o.advance };
      s.silver += o.advance;
      s.offers = s.offers.filter((x) => x.id !== o.id);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 계약 · ' + o.client.name + ' · ' + C.goods[o.good].name + ' ' + o.qty + '단위 → ' + C.cities[o.city].name + ' (계약금 +' + fSilver(o.advance) + ')', { kind: 'contract', net: o.advance });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'REPAY': {
      const amount = intent.amount === 'all' ? Math.min(s.silver, s.debt) : Number(intent.amount);
      s.silver -= amount;
      s.debt -= amount;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 채권자 도렌 · 상환 ' + fSilver(amount) + ' 은화 · 남은 빚 ' + fSilver(s.debt), { kind: 'repay', net: -amount });
      effects.push({ type: 'SFX', id: 'coin' });
      if (s.debt <= 0) {
        s.phase = 'ENDING';
        s.ending = {
          id: 'cleared',
          title: '심연의 저주가 잠들었다',
          body: '15번의 계절이 지나는 동안 검은 소금의 저주가 잦아들었다. 남은 것은 아버지가 남긴 기록 한 권과, 당신의 이름으로 새로 쓰인 잿빛 길드의 연대기다.',
          trust: s.trust,
        };
        s.ending.verdict = buildVerdict(s, ctx);
      }
      break;
    }
    case 'UPGRADE': {
      const u = C.upgrades.find((x) => x.id === intent.id);
      s.silver -= u.cost;
      s.upgrades.push(u.id);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 설비 · ' + u.name + ' · −' + fSilver(u.cost) + ' 은화', { kind: 'upgrade', net: -u.cost });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'BUY_GEAR': {
      const item = Gear.getGear(intent.itemId);
      const price = Gear.shopPrice(item, { cityCoef: Prog.cityShopCoef(s.city), trust: Prog.shopTrust(s) });
      s.silver -= price;
      s.rpg.inventory.push(item.id);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 장비 구입 · ' + item.name + ' · −' + fSilver(price) + ' 은화', { kind: 'gear', net: -price });
      effects.push({ type: 'SFX', id: 'coin' });
      effects.push({ type: 'TOAST', text: item.name + ' 구입 — 장비 탭에서 장착하세요' });
      break;
    }
    case 'SELL_GEAR': {
      const item = Gear.getGear(intent.itemId);
      const price = Gear.sellPrice(item);
      const idx = s.rpg.inventory.indexOf(item.id);
      if (idx >= 0) s.rpg.inventory.splice(idx, 1);
      s.silver += price;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 장비 되팔기 · ' + item.name + ' · +' + fSilver(price) + ' 은화', { kind: 'gear', net: price });
      effects.push({ type: 'SFX', id: 'coin' });
      break;
    }
    case 'EQUIP_GEAR': {
      const item = Gear.getGear(intent.itemId);
      const slot = item.slot;
      if (s.rpg.equipped[slot] === item.id) s.rpg.equipped[slot] = null;
      else s.rpg.equipped[slot] = item.id;
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'ACCEPT_QUEST': {
      const quest = Quests.getQuest(intent.questId);
      s.silver -= quest.cost || 0;
      s.rpg.seq = (s.rpg.seq || 0) + 1;
      const instId = 'q' + s.turn + '-' + s.rpg.seq;
      s.rpg.activeQuests.push(Quests.createQuestInstance(quest.id, instId, s.turn));
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 길드 의뢰 수락 · ' + quest.name + ' · 착수금 −' + fSilver(quest.cost || 0) + ' 은화', { kind: 'quest', net: -(quest.cost || 0) });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'CLAIM_QUEST_REWARD': {
      const inst = s.rpg.activeQuests.find((q) => String(q.instanceId) === String(intent.instanceId));
      if (!inst) return { ok: false, reason: '사라졌거나 이미 정리된 의뢰입니다.', state };
      const claim = Quests.claimReward(inst.questId, inst.instanceId, s.rpg.claimedRewardIds, s.rpg.activeQuests);
      if (!claim.ok) return { ok: false, reason: questFailReason(claim.reason), state };
      const quest = Quests.getQuest(inst.questId);
      // 원자적 반영 — 은화·명성(상한 클램프)·지급 ID·인스턴스 정리·쿨다운을 한 복제 상태에 한꺼번에.
      s.silver += claim.silver;
      applyRep(s, claim.trust, claim.awe, B);
      s.rpg.claimedRewardIds.push(claim.rewardId);
      s.rpg.activeQuests = s.rpg.activeQuests.filter((q) => String(q.instanceId) !== String(inst.instanceId));
      s.rpg.lastCompletedTurnByQuest[inst.questId] = s.turn;
      s.rpg.totals.quests += 1;
      { const g = guildOf(s); GuildModules.repFaction(g, 'imperial_salt', 3); GuildModules.repFaction(g, 'silver_consortium', 2); s.rpg.guild = g; }
      Prog.addAffinity(s, quest.type === 'ruin' ? 'asel' : 'korban', 5);
      const ups = Prog.grantXp(s, { asel: 15, lia: 10, korban: 15 });
      for (const up of ups) effects.push({ type: 'LEVEL_UP', id: up.id, lv: up.after, skills: up.newSkills });
      noteSilverEarned(s, claim.silver);
      refreshAchievements(s, effects);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 길드 의뢰 완수 · ' + quest.name + ' · +' + fSilver(claim.silver) + ' 은화 · 신뢰 +' + claim.trust, { kind: 'quest', net: claim.silver });
      recordVerdict(s, { kind: 'quest', text: '길드 의뢰 완수 — ' + quest.name + ' · +' + fSilver(claim.silver) + ' 은화' });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '의뢰 완수 — ' + quest.name + ' · +' + claim.silver + ' 은화' });
      break;
    }
    case 'START_COMBAT': {
      const party = Prog.partyStats(s);
      let enemies, battleCtx;
      if (s.phase === 'HUB') {
        const inst = s.rpg.activeQuests.find((q) => String(q.instanceId) === String(intent.instanceId));
        const quest = Quests.getQuest(inst.questId);
        enemies = [...Prog.encounterFor(quest.id)];
        battleCtx = { origin: 'quest', returnPhase: 'HUB', questId: quest.id, instanceId: inst.instanceId, title: quest.name, enemySource: enemies[0] };
      } else {
        const ev = s.event;
        enemies = eventEnemies(ev);
        battleCtx = { origin: 'event', returnPhase: 'TRANSIT', eventId: ev.id, title: ev.title, enemySource: enemies[0] };
      }
      const battle = Combat.createCombat({ party, enemies, bribeCost: B.tactic.bribeSilver != null ? B.tactic.bribeSilver : 45 });
      s.rpg.combat = { battle, ctx: battleCtx, rounds: 0 };
      s.rpg.totals.battles += 1;
      s.phase = 'COMBAT';
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'COMBAT_ACTION': {
      const c = s.rpg.combat;
      if (!c || !c.battle) return { ok: false, reason: '진행 중인 전투가 없습니다.', state };
      const act = { ...(intent.action || { type: 'attack' }) };
      if (act.type === 'skill' && !act.skill) act.skill = Prog.partnerSkillFor(c.battle).id;
      const res = Combat.applyAction(c.battle, { ...act, silver: s.silver }, rng);
      c.battle = res.state;
      c.rounds += 1;
      const note = combatEventNote(res.events);
      if (note) effects.push({ type: 'TOAST', text: note });
      if (c.battle.status !== 'ongoing') {
        resolveCombat(s, ctx, rng, c, effects);
      } else {
        effects.push({ type: 'SFX', id: 'tap' });
      }
      break;
    }
    case 'REST': {
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + '에서 하루를 묵었다 · 잡비 ' + fSilver(B.misc.perTrip), { kind: 'rest', net: -B.misc.perTrip });
      s.silver = Math.max(0, s.silver - B.misc.perTrip);
      endTurn(s, ctx, rng, effects, true);
      break;
    }
    /* ── 심연 던전(3D 핵앤슬래시) — 실시간 전투의 결과만 상태 전이로 반영한다 ── */
    case 'ENTER_DUNGEON': {
      const dg = ensureDungeon(s);
      let origin = 'city', returnPhase = 'HUB', questInstanceId = null, eventId = null, title = '심연 던전';
      const isRaid = intent.raid === true;
      const isVillage = intent.village === true;
      if (isVillage) {
        // 거점 마을(아르덴 성) — 다크 RPG의 메인 무대 입구.
        origin = 'village'; returnPhase = 'HUB'; title = '아르덴 성 거점';
      } else if (s.phase === 'TRANSIT' && s.event) {
        origin = 'event'; returnPhase = 'TRANSIT'; eventId = s.event.id; title = s.event.title || '위험 조우';
      } else if (intent.instanceId != null) {
        const inst = s.rpg.activeQuests.find((q) => String(q.instanceId) === String(intent.instanceId));
        const quest = inst ? Quests.getQuest(inst.questId) : null;
        origin = 'quest'; returnPhase = 'HUB'; questInstanceId = String(intent.instanceId); title = quest ? quest.name : '길드 의뢰';
      } else if (isRaid) {
        origin = 'raid'; returnPhase = 'HUB'; title = '심연 레이드';
      }
      dg.runs += 1;
      dg.activeRun = Dungeon.createRun({ id: 'run-' + s.seed + '-' + s.turn + '-' + dg.runs, origin, returnPhase, questInstanceId, eventId, startedTurn: s.turn });
      dg.activeRun.title = title;
      if (isVillage) {
        dg.activeRun.floor = 0;
        // Batch 6 — 새 캐릭터 첫 마을 입장: 온보딩 초보 장비 2점 지급(튜토리얼 1단계·미건너뜀)
        {
          const g0 = guildOf(s);
          if (GuildModules.Batch6.b6TutorialStep(g0) === 1 && !g0.b6.tutorial.noviceGranted) {
            const gr = GuildModules.Batch6.b6GrantNoviceGear(s, g0);
            if (gr.ok && gr.added) effects.push({ type: 'TOAST', text: '📜 튜토리얼 1/3 — [장비]를 열어 초보 장비를 장착해 보세요! (초보 장비 ' + gr.added + '점 지급)' });
          }
          s.rpg.guild = g0;
        }
      } else if (isRaid) {
        // 보스 레이드 직행 — 3층 불타는 심연 제단(아즈고라스)부터 시작한다.
        dg.activeRun.floor = Dungeon.RAID_FLOOR;
        dg.bestFloor = Math.max(dg.bestFloor, Dungeon.RAID_FLOOR);
        origin = 'raid';
      }
      s.phase = 'DUNGEON';
      const startCfg = Dungeon.floorConfig(dg.activeRun.floor);
      if (dg.activeRun.floor >= 1) {
        dg.activeRun.elixirUsed = dg.elixir === true; dg.elixir = false;
        dg.activeRun.elixirGuardUsed = dg.elixirGuard === true; dg.elixirGuard = false;
        resolveFloorWorldEvent(s, dg, dg.activeRun, rng, dg.activeRun.floor, effects);
      }
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + (isVillage ? '거점 마을 입장' : isRaid ? '심연 레이드 도전' : '심연 던전 입장') + ' · ' + dg.activeRun.floor + '층 ' + startCfg.name + ' · ' + title, { kind: 'dungeon', net: 0 });
      // 스토리 연출 — 1막부터 3막까지 자연스럽게 해금된다.
      if (isVillage) unlockStory(s, 'act1_arrival', effects);
      else if (dg.activeRun.floor === 3) enterAbyssStory(s, effects);
      else unlockStory(s, 'floor1_enter', effects);
      effects.push({ type: 'SFX', id: 'portal' });
      break;
    }
    case 'DUNGEON_KILL': {
      const dg = ensureDungeon(s);
      let run = dg.activeRun;
      const enemy = Dungeon.ENEMIES[intent.enemyType];
      const killId = String(intent.killId);
      const wasCleared = run.floorCleared;
      // 전설 아이템은 드롭 고유 uid(makeDropId)로 발급한다 — 재발급·중복 지급 방지.
      dg.seq = Math.max(0, Math.floor(Number(dg.seq) || 0)) + 1;
      const dropUid = Dungeon.MUSE.Legendary.makeDropId('dg', dg.seq);
      // 첫 아즈고라스 처치 1회만 전설 보장 — 이후 반복 파밍은 18% 확률(rules.DROP_TABLES.boss).
      const firstBossGuarantee = enemy.boss && !dg.bossFirstKillLegendary;
      const loot = Dungeon.rollKillLoot(rng, enemy.type, { luck: Prog.lootLuck(s), level: playerLevelOf(s), dropId: dropUid, guaranteeLegendary: firstBossGuarantee });
      if (firstBossGuarantee) dg.bossFirstKillLegendary = true;
      run.dropSeq += 1;
      const drop = {
        id: 'd' + run.dropSeq, killId, enemyType: enemy.type, silver: loot.silver, stones: loot.stones,
        itemId: loot.legend ? null : (loot.itemId || null), grade: loot.grade || null, floor: run.floor,
        ...(loot.legend ? { legend: loot.legend } : {}), ...(loot.gemId ? { gemId: loot.gemId } : {}),
      };
      run.pendingDrops.push(drop);
      if (run.pendingDrops.length > 40) run.pendingDrops.shift();
      run.killedIds.push(killId);
      if (run.killedIds.length > 200) run.killedIds.shift();
      run.killed += 1;
      run.kills[enemy.type] = (run.kills[enemy.type] || 0) + 1;
      dg.kills += 1;
      if (enemy.boss) {
        run.bossDefeated = true; run.floorCleared = true;
        // 핫픽스 — 보스 격파 순간부터 승리 정산 목록을 새로 쌓는다. 바닥을 주워도(자동 흡입 포함) 여기에 남는다.
        run.victoryDrops = [];
      }
      else if (run.floor > 0 && run.floor < Dungeon.FLOOR_COUNT && run.killed >= (run.field != null ? Dungeon.clearTargetForRun(run) : Dungeon.floorClearTarget(run.floor))) run.floorCleared = true;
      // 2026-12-20 밸런스 — 던전 층(1·2층)을 새로 정화한 순간 1회만 층별 정화 횟수를 누적한다(스토리 동료 지연 합류 조건).
      if (run.field == null && run.floorCleared && !wasCleared && run.floor >= 1 && run.floor <= 2) {
        dg.floorClears[run.floor] = Math.max(0, Math.floor(Number(dg.floorClears[run.floor]) || 0)) + 1;
      }
      // First Blood Moor clear: one class-appropriate common item per save (main af71835).
      // Apply it in the same reducer transition as the persistent receipt, not as a ground drop.
      if (run.field === 0 && !wasCleared && run.floorCleared && !dg.bloodMoorFirstClearRewarded) {
        const starterGear = { warrior: 'dg_c_sword', mage: 'dg_c_ring', rogue: 'dg_c_gloves', ranger: 'dg_c_boots' };
        const itemId = starterGear[Dungeon.heroClassOf(s)];
        const rewarded = applyDropToState(s, dg, run, { id: 'blood-moor-first-clear', itemId, grade: 'common', silver: 0, stones: 0 }, null);
        if (rewarded) {
          dg.bloodMoorFirstClearRewarded = true;
          effects.push({ type: 'TOAST', text: '피의 황야 첫 정화 보상 — ' + rewarded.gear.name + (rewarded.autoEquipped ? ' (장착)' : '') });
        }
      }
      // Batch 6 — 여신 축복(경험치 +15% · dayKey 일치) 반영
      const b6TutNow = s.rpg.guild && s.rpg.guild.b6 && s.rpg.guild.b6.tutorial;
      const b6XpBless = (b6TutNow && b6TutNow.blessDay === ('turn' + s.turn) && b6TutNow.blessBuff === 'xp15') ? 1.15 : 1;
      const xp = Math.round(enemy.xp * b6XpBless);
      const ups = Prog.grantXp(s, { asel: xp, lia: Math.round(xp * 0.6), korban: Math.round(xp * 0.6) });
      for (const up of ups) effects.push({ type: 'LEVEL_UP', id: up.id, lv: up.after, skills: up.newSkills });
      grantCompanionXp(s, xp * 0.8);
      // 스토리 동료 지연 합류 — 카엘라(1층 2회 정화/누적 30처치) · 세라(2층 2회 정화). 발렌은 3층 재도전(enterAbyssStory).
      maybeJoinStoryCompanions(s, effects);
      // grantCompanionXp·joinCompanion 내부 ensureDungeon 이 s.rpg.dungeon·activeRun 을 새 객체로 정규화하므로 최신 참조를 다시 잡는다.
      const dgNow = ensureDungeon(s);
      run = dgNow.activeRun;
      // ── Batch 2 (블록 6~10) ── 한 처치가 업적 도감·정예 도감에 각각 1회만 기록된다(killId 멱등).
      const guild = guildOf(s);
      GuildModules.recordKillModules(guild, enemy.type, killId);
      // Batch 3 #92 룬 드랍(결정론 killId 해시) · #90 잿빛 결사대 평판(정예 처치 +1)
      const runeDrop = GuildModules.rollKillRune(guild, killId, enemy.type);
      if (runeDrop) effects.push({ type: 'TOAST', text: '룬 획득 — ' + runeDrop.name + ' ×1' });
      if (enemy.elite && !enemy.boss) GuildModules.repFaction(guild, 'ash_alliance', 1);
      // Batch 4 — 심연 부적 · 미확인 유물 · 호라드릭 큐브 재료 · 난이도 전용 드랍 (모두 결정론 killId 시드, state.rng 미소비)
      const charmDrop = GuildModules.rollKillCharm(guild, killId, enemy.type);
      if (charmDrop) effects.push({ type: 'TOAST', text: '심연 부적 획득 — ' + charmDrop.name + ' [' + ({ small: '소형', medium: '중형', large: '대형' }[charmDrop.size] || '') + ']' });
      const relicDrop = GuildModules.rollKillRelic(guild, killId, enemy.type);
      if (relicDrop) effects.push({ type: 'TOAST', text: '미확인 유물 획득 — ' + relicDrop.name + ' (유물 감정소에서 감정)' });
      const cubeDrops = GuildModules.rollKillCubeMaterials(guild, killId, enemy.type);
      if (cubeDrops.length) effects.push({ type: 'TOAST', text: '큐브 재료 획득 — ' + cubeDrops.map((id) => id.split(':').slice(1).join(' ')).join(' · ') });
      {
        const diffId = Dungeon.difficultyOf(s);
        const exRng = createRng(hashIntentId('exdrop|' + killId + '|' + diffId));
        const ex = Dungeon.MUSE.DifficultyModes.rollExclusiveDrop(diffId, exRng);
        if (ex.ok && ex.dropped && ex.item) {
          if (ex.item === 'abyssal_relic') { const rr = GuildModules.addUnidentifiedRelic(guild, 'abyssal_relic'); effects.push({ type: 'TOAST', text: '난이도 전용 드랍 — 심연의 유물 (' + rr.name + ')' }); }
          else if (ex.item === 'nightmare_sigil') { dgNow.materials.salt_shard = (dgNow.materials.salt_shard || 0) + 1; effects.push({ type: 'TOAST', text: '난이도 전용 드랍 — 악몽의 인장' }); }
          else if (ex.item === 'hellfire_core') { dgNow.materials.ember = (dgNow.materials.ember || 0) + 1; effects.push({ type: 'TOAST', text: '난이도 전용 드랍 — 지옥불 핵' }); }
        }
      }
      // ── Batch 6 훅 — 처치 1건: TC 드롭(#143) · 월드보스 기여(#99) · 모험 일지(#145) · 정예 팩(#141) · 필드 이벤트 웨이브(#144) · 하드코어(#102) · 부적/세트 획득 ──
      {
        const B6 = GuildModules.Batch6;
        const actNow = run.field != null ? Math.floor(Number(run.field) || 0) + 1 : Math.max(1, Math.min(4, Math.floor(Number(run.floor) || 1)));
        const clockNow = Math.max(1, Math.floor(Number(guild.expeditionClock) || 0) + 1);
        const psNow = Dungeon.playerStats(s);
        B6.b6LootForKill(guild, { killId: 'tc:' + killId, rank: enemy.boss ? 'act_boss' : enemy.elite ? 'unique' : 'normal', act: actNow, magicFind: Dungeon.guildLuckBonus(s) });
        B6.b6WorldBossSync(guild, clockNow);
        if (guild.b6.worldBoss.current && guild.b6.worldBoss.current.status === 'active') {
          const hit = B6.b6WorldBossHit(guild, 'kill:' + killId, Math.max(10, Math.round((psNow.atk || 20) * (enemy.boss ? 24 : enemy.elite ? 4 : 1))), clockNow);
          if (hit.ok && hit.defeated) effects.push({ type: 'TOAST', text: '월드 보스 격파! — [모험] 탭에서 방어 보상 수령' });
        }
        B6.b6JourneyPush(guild, 'combatRecords', { recordId: 'combat:' + killId, act: actNow, kills: 1, maxCombo: 0 });
        // Z1(#148) 보스 로드 시네마틱 — 이번 배치는 모듈·단위 테스트 편입만(본체 실전투 타이머 연동은 후속 분리).
        // 실제 격파의 경과 시간·액트·사망 기록 없이 하드코딩 값으로 settleBossLoot를 호출하면 기존 보스 보상과
        // 다른 등급/첫 처치 보너스가 나오므로, 본체 보스 격파 자동 지급은 비활성화해 기존 보상을 그대로 유지한다.
        if (enemy.boss && run.floor === 1) B6.b6WaypointBoss(guild, 'boss_andariel', 'bossrun:' + run.id + ':' + killId);
        if (guild.b6.hardcore.active) B6.b6HardcoreEvent(guild, { type: 'hit', damage: Math.max(1, Math.round((psNow.atk || 16) * 1.75)), turnsUsed: 1 });
        // 정예 팩(#141) — 다음 살아 있는 개체 1체
        const packNow = B6.b6ActiveElitePack(guild);
        if (packNow) {
          const mon = packNow.monsters.find((m) => m.alive);
          if (mon) {
            const dr = B6.b6EliteDeath(guild, packNow.packId, mon.id, 'ed:' + killId);
            if (dr.ok && dr.reward) {
              const bonus = Math.max(0, Math.floor(Number(dr.reward.silver) || 0));
              if (bonus) { s.silver += bonus; run.loot.silver += bonus; }
              if (dr.clearReward && dr.clearReward.silver) effects.push({ type: 'TOAST', text: '정예 팩 격파 — 은화 +' + dr.clearReward.silver });
            }
          }
        }
        // 필드 이벤트 웨이브(#144) — 현재 필드의 활성 이벤트에 처치 ID 묶음으로 적립
        if (run.field != null && guild.b6.mapEvents) {
          const fieldId = B6.MAP_EVENT_FIELD_IDS[Math.max(0, Math.min(2, Math.floor(Number(run.field) || 0)))];
          const nowMs = 10000 + Math.floor(Number(guild.b6.seq.event) || 0) * 1000;
          for (const ev of Object.values(guild.b6.mapEvents.events || {})) {
            if (ev.status === 'active' && ev.fieldId === fieldId) {
              const kr = B6.b6MapEventKill(guild, ev.eventId, killId, nowMs);
              if (kr.ok && kr.descriptor) effects.push({ type: 'TOAST', text: '필드 이벤트 웨이브 완료 — [모험] 탭에서 정산' });
            }
          }
        }
        // 온보딩 튜토리얼 3/3 완료(첫 처치) + 여신 릴레이 퀘스트 진행
        if (GuildModules.Batch6.b6TutorialStep(guild) === 3) {
          GuildModules.Batch6.b6TutorialSet(guild, { step: 0, completed: true });
          s.silver += 50;
          run.loot.silver += 50;
          effects.push({ type: 'B6_TUTORIAL', step: 0, done: true });
          effects.push({ type: 'SFX', id: 'victory' });
          effects.push({ type: 'TOAST', text: '🎉 튜토리얼 완료! 첫 전리품 획득 — 은화 +50' });
          pushLedger(s, '[튜토리얼] 첫 사냥 완료 — 은화 +50', { kind: 'dungeon', net: 50 });
          // 초보 장비 확정 드롭(무기 1 + 방어구 1) → 가방 버튼 하이라이트 → 비교·장착 튜토리얼
          {
            const dgK = ensureDungeon(s); dgK.inventory = Array.isArray(dgK.inventory) ? dgK.inventory : [];
            const hasN = (tag) => dgK.inventory.some((it) => it && it.novice === tag);
            let sqK = Math.max(0, Math.floor(Number(dgK.seq) || 0));
            const dropN = (tag, itemId, name) => { if (hasN(tag)) return; sqK += 1; dgK.inventory.push({ uid: 'nv' + sqK, itemId, lv: 0, novice: tag, noviceName: name }); };
            dropN('sword', 'dg_c_sword', '수습 모험가의 철검');
            dropN('armor', 'dg_c_mail', '수습 모험가의 사슬갑옷');
            dgK.seq = sqK;
            effects.push({ type: 'TOAST', text: '🎁 초보 장비 획득 — 수습 모험가의 철검 · 사슬갑옷 ([장비]에서 비교·장착)' });
            // Act I 스토리 퀘스트 첫 장 자동 수락 — 마을 입성 후 본격 퀘스트 시작
            try {
              const listQ = GuildModules.Batch6.b6StoryList(guild) || [];
              const firstQ = listQ.find((q) => q.status === 'available');
              if (firstQ) { const acc = GuildModules.Batch6.b6StoryAccept(guild, firstQ.id); if (acc.ok) effects.push({ type: 'TOAST', text: '📜 Act I 메인 퀘스트 시작 — ' + firstQ.title }); }
            } catch (e) { /* */ }
          }
        }
        if (GuildModules.Batch6.b6TutorialStep(guild) === 0 && guild.b6.tutorial.completed) GuildModules.Batch6.b6GoddessRelayTick(guild, 'turn' + s.turn);
        // 부적 가방(#130) 일반 부적 드롭 — 결정론 killId 시드, 보스/정예 위주
        const h = hashIntentId('b6charm|' + killId);
        if ((h % 100) < (enemy.boss ? 100 : enemy.elite ? 35 : 6)) {
          const crng = createRng(hashIntentId('b6charmrng|' + killId));
          const cg = B6.b6CharmGrantGeneric(guild, 'cg' + killId.replace(/[^A-Za-z0-9_-]/g, '_'), crng);
          if (cg.ok) effects.push({ type: 'TOAST', text: '부적 획득 — ' + ((cg.charm && cg.charm.name) || '부적') + ' ([모험] 탭 부적 가방)' });
        }
      }
      s.rpg.guild = guild;
      // Batch 5 — 던전 액트 정화(1층·2층)를 관문 액트 보스 격파로 기록(관문 해금의 유일한 원천, 야외 필드 정화는 제외).
      if (run.floorCleared && run.field == null) {
        if (run.floor === 1) syncGateActBoss(s, 'boss_andariel');
        else if (run.floor === 2) syncGateActBoss(s, 'boss_duriel');
      }
      // 2026-12-20 밸런스 개편 — 기본 동료(리아·코르반)는 1층·2층에서 자동 합류하지 않는다(3층 보스 레이드 전용: enterAbyssStory).
      // 심연 균열 — 고른 단계의 1층을 정화하면 completionId 원장으로 1회만 정산한다.
      if (run.origin === 'rift' && run.riftStage && run.floorCleared && !run.riftCleared) {
        const gg = guildOf(s);
        const completionId = 'rift-' + run.id + '-' + run.riftStage;
        const rr = GuildModules.settleRiftClear(s, gg, run.riftStage, rng, completionId);
        if (rr.ok && !rr.alreadyProcessed) {
          run.riftCleared = true;
          if (rr.reward.silver > 0) { s.silver += rr.reward.silver; run.loot.silver += rr.reward.silver; noteSilverEarned(s, rr.reward.silver); }
          if (rr.reward.essence > 0) dgNow.materials.abyss_essence += rr.reward.essence;
          if (rr.reward.legendary) {
            const dropId = Dungeon.MUSE.Legendary.makeDropId('dg', ++dgNow.seq);
            const rl = Dungeon.rollKillLoot(rng, 'azgorath', { luck: Prog.lootLuck(s) + Dungeon.guildLuckBonus(s), level: playerLevelOf(s), dropId, guaranteeLegendary: true });
            pushPendingDrop(run, { enemyType: 'rift_milestone', silver: 0, stones: 0, itemId: rl.legend ? null : rl.itemId, grade: rl.grade, legend: rl.legend, gemId: rl.gemId });
          }
          s.rpg.guild = gg;
          // Batch 5 — 심연 균열(Act IV) 정화를 관문 액트 보스 격파로 기록.
          syncGateActBoss(s, 'boss_diablo');
          pushLedger(s, '[심연 균열] ' + run.riftStage + '단계 정화 — 은화 +' + fSilver(rr.reward.silver) + ' · 심연 정수 +' + rr.reward.essence + (rr.reward.legendary ? ' · 전설 보상' : ''), { kind: 'dungeon', net: rr.reward.silver });
          effects.push({ type: 'GUILD_RIFT_CLEAR', stage: run.riftStage, silver: rr.reward.silver, essence: rr.reward.essence, legendary: !!rr.reward.legendary });
          effects.push({ type: 'TOAST', text: '심연 균열 ' + run.riftStage + '단계 정화! — +' + fSilver(rr.reward.silver) + ' 은화 · 심연 정수 +' + rr.reward.essence });
        }
      }
      refreshAchievements(s, effects);
      // 길드 의뢰 연동 — 유적 탐사·현상수배 의뢰는 심연 던전 처치로 진행된다.
      if (run.origin === 'quest' && run.questInstanceId) {
        const idx = s.rpg.activeQuests.findIndex((q) => String(q.instanceId) === String(run.questInstanceId));
        if (idx >= 0 && !s.rpg.activeQuests[idx].done) {
          const inst = s.rpg.activeQuests[idx];
          const quest = Quests.getQuest(inst.questId);
          if (quest && quest.type !== 'escort') {
            const nextCount = Math.min(quest.target, (inst.progress ? inst.progress.count : 0) + 1);
            s.rpg.activeQuests[idx] = Quests.recordQuestProgress(inst, nextCount);
            if (s.rpg.activeQuests[idx].done) effects.push({ type: 'TOAST', text: '의뢰 목표 달성 — ' + quest.name + ' · 길드 의뢰판에서 보상을 받으세요' });
          }
        }
      }
      effects.push({ type: 'DUNGEON_KILL_RESULT', killId, dropId: drop.id, enemyType: enemy.type, grade: drop.grade, itemId: drop.itemId });
      effects.push({ type: 'SFX', id: enemy.boss ? 'boss_die' : enemy.elite ? 'die_elite' : 'die' });
      break;
    }
    case 'DUNGEON_PICKUP': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      const drop = run.pendingDrops.find((d) => d.id === String(intent.dropId));
      if (!drop) return { ok: false, reason: '이미 주운 전리품입니다.', state };
      // Batch 3 #91 전리품 필터 — 자동 분해가 명시적으로 켜진 경우에만(기본 꺼짐) 분해 정산을 원자적으로 반영한다.
      {
        const guild = guildOf(s);
        const lf = GuildModules.lootFilterSettingsOf(guild);
        const gear = drop.legend ? Dungeon.gearOfInstance(Dungeon.legendInstanceOf(drop.legend)) : (drop.itemId ? Dungeon.getDungeonGear(drop.itemId) : null);
        const view = GuildModules.lootViewOfDrop(drop, gear);
        if (view && lf.autoDismantle && !guild.processedDropIds.includes(drop.id)) {
          const Codex = Dungeon.MUSE.LootFilterCodex;
          const drng = createRng(hashIntentId('dismantle|' + drop.id + '|' + guild.seq.event));
          guild.seq.event = (Number(guild.seq.event) || 0) + 1;
          const silverNow = typeof s.silver === 'number' && Number.isFinite(s.silver) && s.silver >= 0 ? s.silver : 0;
          const stView = { loot: [view], silver: silverNow, stones: Math.max(0, Math.floor(Number(dg.stones) || 0)), processedDropIds: [...(guild.processedDropIds || [])] };
          const res = Codex.settleLootDismantles(stView, { preset: lf.preset, autoDismantle: true, rng: drng });
          if (res.ok && res.removedIds.length > 0) {
            s.silver = res.state.silver;
            dg.stones = res.state.stones;
            guild.processedDropIds = [...res.state.processedDropIds].slice(-300);
            run.pendingDrops = run.pendingDrops.filter((d) => d.id !== drop.id);
            s.rpg.guild = guild;
            const label = '자동 분해 — ' + (gear ? gear.name : '일반 장비') + ' → +' + res.reward.silver + ' 은화 · 강화석 +' + res.reward.stones;
            pushLedger(s, '[전리품 필터] ' + label, { kind: 'dungeon', net: res.reward.silver });
            effects.push({ type: 'SFX', id: 'coin' });
            effects.push({ type: 'TOAST', text: label });
            if (run.bossDefeated && !run.victory) pushVictoryDrop(run, { dropId: drop.id ? String(drop.id) : null, itemId: gear ? gear.id : (drop.itemId || null), grade: gear ? gear.grade : (drop.grade || null), silver: Math.max(0, Math.floor(Number(res.reward.silver) || 0)), stones: Math.max(0, Math.floor(Number(res.reward.stones) || 0)), gemId: drop.gemId || null, uid: null, legend: null });
            effects.push({ type: 'DUNGEON_PICKUP_RESULT', dropId: drop.id, itemId: gear ? gear.id : drop.itemId, grade: gear ? gear.grade : drop.grade, silver: res.reward.silver, stones: res.reward.stones, uid: null, autoEquipped: false, legend: false, autoDismantled: true });
            refreshAchievements(s, effects);
            break;
          }
        }
        if (!guild.processedDropIds.includes(drop.id)) {
          guild.processedDropIds = [...(guild.processedDropIds || []), drop.id].slice(-300);
          s.rpg.guild = guild;
        }
      }
      run.pendingDrops = run.pendingDrops.filter((d) => d.id !== drop.id);
      const got = applyDropToState(s, dg, run, drop, effects);
      // 핫픽스 — 보스 격파 후 바닥에서 주운(자동 자석 포함) 전리품도 BOSS SLAIN 정산 목록에 누적한다.
      if (run.bossDefeated && !run.victory) pushVictoryDrop(run, victoryDropRecord(drop, got));
      refreshAchievements(s, effects);
      break;
    }
    case 'DUNGEON_DESCEND': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      // Batch 4 — 층 정화가 1턴 경과(대기 용병 파견·오프라인 정산의 게임 턴)
      { const g = guildOf(s); g.expeditionClock = Math.max(0, Math.floor(Number(g.expeditionClock) || 0)) + 1; s.rpg.guild = g; }
      run.floor += 1; run.field = null;
      run.killed = 0;
      run.kills = {};
      run.killedIds = [];
      run.floorCleared = false;
      run.bossDefeated = false;
      dg.bestFloor = Math.max(dg.bestFloor, run.floor);
      const cfg = Dungeon.floorConfig(run.floor);
      if (run.floor === 2) unlockStory(s, 'floor2_enter', effects);
      else if (run.floor === 3) enterAbyssStory(s, effects);
      // 뮤즈 world_events — 성소 지속을 1층 내리고 돌발 조우를 굴린다.
      dg.activeShrines = Dungeon.MUSE.WorldEvents.tickShrineEffects(dg.activeShrines);
      resolveFloorWorldEvent(s, dg, run, rng, run.floor, effects);
      b6AdvanceTutorialEnter(s, effects);
      // ── Batch 6 훅 — 층 진입: 월드보스 시계 · 돌발 인카운터(#115) · 정예 팩(#141) · 하드코어 깊이(#102) ──
      {
        const gg = guildOf(s);
        const B6 = GuildModules.Batch6;
        B6.b6WorldBossSync(gg, Math.max(1, Math.floor(Number(gg.expeditionClock) || 0)));
        const encRng = createRng(hashIntentId('b6enc|' + run.id + '|' + run.floor + '|' + Math.floor(Number(gg.b6.seq.encounter) || 0)));
        const er = B6.b6RollEncounter(gg, run.floor, encRng);
        if (er.ok) {
          effects.push({ type: 'B6_ENCOUNTER', encounterId: er.event.encounterId, name: er.def.name });
          effects.push({ type: 'TOAST', text: '돌발 인카운터 — ' + er.def.name + ' ([모험] 탭에서 선택지 확인)' });
        }
        if (run.floor >= 2) {
          const edef = Dungeon.ENEMIES[run.floor === 3 ? 'azgorath' : 'corrupted_demon'];
          const pr = B6.b6SpawnElitePack(gg, {
            floor: run.floor, difficulty: Dungeon.difficultyOf(s), enemyType: edef.type,
            baseMonster: { maxHp: Math.round(edef.hp * 0.5), damage: Math.round(edef.dmg * 0.8), xp: Math.round(edef.xp * 0.5), silver: 12 },
            position: { x: 2.2, y: -3.2 }, seed: 'elite|' + run.id + '|' + run.floor,
            packId: 'pack-' + run.id + '-' + run.floor, kind: (run.floor % 2 === 0) ? 'champion' : 'unique',
          });
          if (pr.ok && !pr.duplicate) effects.push({ type: 'TOAST', text: '정예 팩 출현 — ' + pr.monsters.length + '체 (' + pr.pack.kind + ')' });
        }
        if (gg.b6.hardcore.active) B6.b6HardcoreEvent(gg, { type: 'advance', depth: Math.max(1, Math.floor(Number(run.floor) || 1)), turnsUsed: 1 });
        s.rpg.guild = gg;
      }
      // 2026-12-20 밸런스 — 2층 진입만으로 코르반이 자동 합류하지 않는다(기본 동료는 3층 보스 레이드 전용).
      pushLedger(s, '[심연] ' + run.floor + '층 진입 · ' + cfg.name + ' — ' + cfg.sub, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'DUNGEON_DESCEND_RESULT', floor: run.floor, name: cfg.name });
      effects.push({ type: 'SFX', id: 'descend' });
      effects.push({ type: 'TOAST', text: run.floor + '층 — ' + cfg.name });
      break;
    }
    case 'DUNGEON_VICTORY': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      // 보스 처치 순간 — 바닥에 남은 전리품(전설 포함)을 모두 자동 획득한다.
      // 핫픽스 — 이미 주워서 run.victoryDrops 에 쌓인 전리품 + 바닥에 남은 전리품을 합쳐 BOSS SLAIN 정산 목록을 완성한다(누락 0).
      for (const drop of [...run.pendingDrops]) {
        const got = applyDropToState(s, dg, run, drop, null);
        pushVictoryDrop(run, victoryDropRecord(drop, got));
      }
      run.pendingDrops = [];
      // 핫픽스(Dot #185 리뷰 1 · 재검수 2) — 승리 확정 정산 본체는 이어하기 복구와 공용(settleBossVictory).
      //   정산 예외 시 settleBossVictory 가 전부 롤백하고 미정산 승리 영수증을 남긴다 — 재시도에서 정확히 1회 확정.
      const settled = settleBossVictory(s, dg, run, { elapsedSecOverride: intent.elapsedSec, rng, effects, B });
      if (settled && settled.ok) {
        removePendingVictoryReceipt(s, String(run.id || ''));
      } else {
        rng.restore(s.rngState); // 롤백된 상태의 난수 상태와 맞춘다.
      }
      break;
    }
    case 'DUNGEON_NEXT_RUN': {
      const dg = ensureDungeon(s);
      const prev = dg.activeRun;
      dg.runs += 1;
      dg.activeRun = Dungeon.createRun({ id: 'run-' + s.seed + '-' + s.turn + '-' + dg.runs, origin: prev.origin, returnPhase: prev.returnPhase, questInstanceId: prev.questInstanceId, eventId: prev.eventId, startedTurn: s.turn });
      dg.activeRun.title = prev.title;
      pushLedger(s, '[심연] 다음 회차 시작 — 1층 ' + Dungeon.floorConfig(1).name, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'portal' });
      break;
    }
    case 'DUNGEON_DEFEAT': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      run.defeated = true;
      { const g = guildOf(s); g.counters.deaths = (Number(g.counters.deaths) || 0) + 1; s.rpg.guild = g; }
      // ── Batch 6 — 시체 회수·영혼석(#140) 단일 사망 패널티(소수 은화 보존) + 하드코어 사망(#102) + 네메시스 등록(#101) ──
      let loss = 0;
      {
        const gg = guildOf(s);
        const B6 = GuildModules.Batch6;
        const deathId = 'death:' + run.id + ':' + (Number(gg.counters.deaths) || 1);
        const turned = Math.max(1, Math.floor(Number(gg.expeditionClock) || 0) + 1);
        const eqIds = Object.values(dg.equipped || {}).filter(Boolean).map(String);
        const cres = B6.b6OnDeath(gg, s, { deathId, turn: turned, equipmentIds: eqIds, x: 0, y: 0 });
        if (cres && cres.ok) {
          const lostCents = Math.round((Number(cres.penalty.silverLost) || 0) * 100);
          const before = s.silver;
          s.silver = B6.subtractSilverCents(s.silver, lostCents);
          loss = Math.round((before - s.silver) * 100) / 100;
          effects.push({ type: 'TOAST', text: '시체가 필드에 남았다 — 은화 ' + cres.penalty.silverRecoverable + ' 회수 가능 ([모험] 탭 시체 회수)' });
        } else {
          loss = Math.min(s.silver, Math.floor(s.silver * 0.10));
          s.silver -= loss;
        }
        // 하드코어 1목숨 사망 → 확정·명예의 전당
        if (gg.b6.hardcore.active) {
          B6.b6HardcoreEvent(gg, { type: 'death', cause: 'field', turnsUsed: 1 });
          const rid = gg.b6.hardcore.active && gg.b6.hardcore.active.runId;
          const fin = B6.b6HardcoreFinalize(gg, createRng(hashIntentId('hcdeath|' + rid + '|' + deathId)));
          if (fin.ok && fin.receipt) {
            effects.push({ type: 'B6_HARDCORE_DEATH', runId: rid, epithet: fin.receipt.epithet });
            pushLedger(s, '[하드코어] ' + fin.receipt.epithet + ' — 사망 확정 · 명예의 전당', { kind: 'dungeon', net: 0 });
          }
          gg.b6.hardcore.active = null;
        }
        // 네메시스(#101) — 플레이어를 쓰러뜨린 정예가 네메시스로 각성
        const nid = 'nem:' + run.id + ':' + (Number(gg.counters.deaths) || 1);
        const nm = B6.b6NemesisDefeat(gg, { id: nid, enemyType: run.floor >= 3 ? 'corrupted_demon' : run.floor === 2 ? 'skeleton_champion' : 'skeleton_warrior', day: Math.floor(Number(gg.expeditionClock) || 0) }, createRng(hashIntentId('nem|' + nid)));
        if (nm && !nm.rejected && nm.nemesis) effects.push({ type: 'TOAST', text: '네메시스 각성 — ' + nm.nemesis.name + ' (' + nm.nemesis.title + ')' });
        s.rpg.guild = gg;
      }
      pushLedger(s, '[심연] 원정 실패 — 심연에 쓰러졌다 · 은화 ' + fSilver(loss) + ' 상실', { kind: 'dungeon', net: -loss });
      recordVerdict(s, { kind: 'dungeon', text: '심연 던전 패배 — 은화 ' + Math.round(loss) + ' 상실' });
      effects.push({ type: 'SFX', id: 'defeat' });
      effects.push({ type: 'TOAST', text: '심연에 쓰러졌다 · 은화 ' + fSilver(loss) + ' 상실' });
      refreshAchievements(s, effects);
      break;
    }
    case 'DUNGEON_EXIT': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      const back = run.returnPhase === 'TRANSIT' ? 'TRANSIT' : 'HUB';
      // Batch 5 — 야외 필드에서 길드로 나갈 때도 관문 상태를 마을로 되돌린다.
      if (run.field != null) {
        const gg = guildOf(s);
        try { GuildModules.batch5ReturnTown(gg, 'gate'); } catch (e) { /* 어댑터 실패는 귀환에 무해 */ }
        s.rpg.guild = gg;
      }
      if (!run.defeated) dg.bestFloor = Math.max(dg.bestFloor, run.floor);
      const summary = '은화 +' + run.loot.silver + ' · 강화석 +' + run.loot.stones + ' · 장비 ' + run.loot.items + '점' + (run.victory ? ' · 승리' : run.defeated ? ' · 패배' : ' · 귀환');
      pushLedger(s, '[심연] ' + (run.victory ? '승리 귀환' : run.defeated ? '패배 귀환' : '귀환') + ' — ' + summary, { kind: 'dungeon', net: run.loot.silver });
      if (run.origin === 'event' && back === 'TRANSIT') {
        s.event = null;
        s.eventsThisTrip += 1;
      }
      dg.activeRun = null;
      s.phase = back;
      effects.push({ type: 'SFX', id: 'arrive' });
      effects.push({ type: 'TOAST', text: '잿빛 길드로 귀환 — ' + summary });
      break;
    }
    case 'DUNGEON_EQUIP': {
      const dg = ensureDungeon(s);
      const inst = Dungeon.findInstance(dg, String(intent.uid));
      const g = Dungeon.gearOfInstance(inst);
      // #660 — 공통 catalog guard(can과 동일). 미등록 장비는 원본 상태 무변경 거부.
      if (!inst || !g) return { ok: false, reason: '알 수 없는 장비입니다 — 장착할 수 없습니다.', state };
      dg.equipped[g.slot] = inst.uid;
      effects.push({ type: 'SFX', id: 'paper' });
      // Batch 6 — 온보딩 튜토리얼 1/3 → 2/3 (첫 장착)
      {
        const g0 = guildOf(s);
        if (GuildModules.Batch6.b6TutorialStep(g0) === 1) {
          GuildModules.Batch6.b6TutorialSet(g0, { step: 2 });
          effects.push({ type: 'TOAST', text: '📜 튜토리얼 2/3 — 서쪽 성문으로 나가 ‘피의 황야’ 첫 사냥을 시작하세요!' });
          effects.push({ type: 'B6_TUTORIAL', step: 2 });
        }
        s.rpg.guild = g0;
      }
      break;
    }
    case 'DUNGEON_UNEQUIP': {
      const dg = ensureDungeon(s);
      dg.equipped[intent.slot] = null;
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'DUNGEON_SALVAGE': {
      const dg = ensureDungeon(s);
      const inst = Dungeon.findInstance(dg, String(intent.uid));
      const g = Dungeon.gearOfInstance(inst);
      // #660 — 공통 catalog guard(can과 동일). 미등록 장비는 원본 상태 무변경 거부.
      if (!inst || !g) return { ok: false, reason: '알 수 없는 장비입니다 — 분해할 수 없습니다.', state };
      const val = Dungeon.salvageValue(g);
      // 뮤즈 alchemy_craft.dismantle — 등급별 연금술·대장간 재료도 함께 나온다(구세이브 안전).
      const dis = Dungeon.MUSE.AlchemyCraft.dismantle(dg.materials, { grade: g.grade });
      if (dis.ok) dg.materials = { ...dg.materials, ...dis.inventory };
      dg.inventory = dg.inventory.filter((it) => it.uid !== inst.uid);
      s.silver += val.silver;
      dg.stones += val.stones;
      dg.salvaged += 1;
      const matTxt = dis.ok ? Object.entries(dis.gained).map(([k, n]) => (Dungeon.MATERIAL_LABEL[k] || k) + ' +' + n).join(' · ') : '';
      pushLedger(s, '[심연] 장비 분해 · ' + g.name + ' → +' + fSilver(val.silver) + ' 은화 · 강화석 +' + val.stones + (matTxt ? ' · ' + matTxt : ''), { kind: 'dungeon', net: val.silver });
      effects.push({ type: 'SFX', id: 'coin' });
      effects.push({ type: 'TOAST', text: g.name + ' 분해 — +' + val.silver + ' 은화 · 강화석 +' + val.stones + (matTxt ? ' · ' + matTxt : '') });
      break;
    }
    /* ── 뮤즈 블록 어댑터: 대장간 강화 · 연금술 제작 · 보석 소켓 ── */
    case 'DUNGEON_ENHANCE': {
      const res = Dungeon.enhanceAttempt(s, String(intent.uid), rng);
      if (!res.ok) return { ok: false, reason: res.reason || '강화할 수 없습니다.', state };
      const dg = ensureDungeon(s);
      const inst = Dungeon.findInstance(dg, String(intent.uid));
      if (res.success) inst.lv = Math.min(Dungeon.MAX_ENHANCE, res.level);
      s.silver = res.silver;
      dg.stones = res.stones;
      dg.materials = res.materials;
      dg.enhanceTries += 1;
      const txt = res.success ? res.gear.name + ' 강화 성공 — +' + res.level : res.gear.name + ' 강화 실패 — +' + res.level + ' 유지 (재료·은화 소모)';
      pushLedger(s, '[대장간] ' + txt, { kind: 'dungeon', net: -(res.cost ? res.cost.silver : 0) });
      effects.push({ type: 'SFX', id: res.success ? 'seal' : 'tap' });
      effects.push({ type: 'TOAST', text: txt });
      effects.push({ type: 'DUNGEON_FORGE_RESULT', kind: 'enhance', uid: inst.uid, success: res.success, level: res.level });
      break;
    }
    case 'DUNGEON_CRAFT': {
      const dg = ensureDungeon(s);
      const recipeId = String(intent.recipeId);
      const Craft = Dungeon.MUSE.AlchemyCraft;
      const recipe = Craft.getRecipe(recipeId);
      const res = Craft.craft(dg.materials, recipeId);
      if (!res.ok || !recipe) return { ok: false, reason: '재료가 부족합니다.', state };
      dg.materials = { ...res.inventory };
      let label = recipe.name + ' 제작';
      if (recipeId === 'hp_potion') { effects.push({ type: 'DUNGEON_BUY_RESULT', kind: 'hp', cost: 0, craft: true }); label = '체력 물약 양조 — 물약 충전'; }
      else if (recipeId === 'mp_potion') { effects.push({ type: 'DUNGEON_BUY_RESULT', kind: 'mp', cost: 0, craft: true }); label = '마나 물약 양조 — 물약 충전'; }
      else if (recipeId === 'elixir_power') { dg.elixir = true; label = '힘의 영약 제작 — 다음 원정 공격력 +15%'; }
      else if (recipeId === 'elixir_guard') { dg.elixirGuard = true; label = '수호 영약 제작 — 다음 원정 방어 +15%'; }
      else if (recipeId === 'elixir_vitality') { effects.push({ type: 'DUNGEON_REST' }); label = '활력 영약 양조 — 파티 전원 회복'; }
      else if (recipeId === 'sharpening_stone') { dg.forgeBonus.atk = Math.min(200, dg.forgeBonus.atk + Math.max(0, Math.floor(Number(recipe.effect.atk) || 0))); label = '숫돌 제작 — 영구 공격력 +' + recipe.effect.atk; }
      else if (recipeId === 'armor_patch') { dg.forgeBonus.def = Math.min(200, dg.forgeBonus.def + Math.max(0, Math.floor(Number(recipe.effect.def) || 0))); label = '갑옷 보강재 제작 — 영구 방어력 +' + recipe.effect.def; }
      pushLedger(s, '[연금술·대장간] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'potion' });
      effects.push({ type: 'TOAST', text: label });
      effects.push({ type: 'DUNGEON_FORGE_RESULT', kind: 'craft', recipeId });
      break;
    }
    case 'DUNGEON_SOCKET_GEM': {
      const dg = ensureDungeon(s);
      const L = Dungeon.MUSE.Legendary;
      const inst = Dungeon.findInstance(dg, String(intent.uid));
      const item = Dungeon.museItemOf(inst);
      const gemId = String(intent.gemId);
      const idx = (inst.sockets || []).indexOf(null);
      const requestId = L.makeGemTxId(inst.uid, idx, dg.gemTxSeq + 1);
      const res = L.insertGemWithInventory(item, dg.gems, gemId, idx, { requestId, processedGemTxIds: dg.processedGemTxIds });
      if (!res.ok) return { ok: false, reason: res.reason || '보석을 장착할 수 없습니다.', state };
      inst.sockets = [...res.item.sockets];
      dg.gems = { ...res.gemInventory };
      dg.gemTxSeq += 1;
      dg.processedGemTxIds = [...res.processedGemTxIds].slice(-200);
      const gm = L.getGem(gemId);
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: (gm ? gm.name : gemId) + ' 보석 장착 — ' + res.item.name });
      break;
    }
    case 'DUNGEON_EXTRACT_GEM': {
      const dg = ensureDungeon(s);
      const L = Dungeon.MUSE.Legendary;
      const inst = Dungeon.findInstance(dg, String(intent.uid));
      const item = Dungeon.museItemOf(inst);
      const idx = Number(intent.socketIndex);
      const requestId = L.makeGemTxId(inst.uid, idx, dg.gemTxSeq + 1);
      const res = L.extractGemToInventory(item, dg.gems, idx, { requestId, processedGemTxIds: dg.processedGemTxIds });
      if (!res.ok) return { ok: false, reason: res.reason || '보석을 추출할 수 없습니다.', state };
      inst.sockets = [...res.item.sockets];
      dg.gems = { ...res.gemInventory };
      dg.gemTxSeq += 1;
      dg.processedGemTxIds = [...res.processedGemTxIds].slice(-200);
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: '보석 추출 — ' + res.gemId });
      break;
    }
    /* ── 거점 마을 · 용병/스토리 동료 · 스토리 연대기 ── */
    case 'DUNGEON_WARP': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      const f = Number(intent.floor);
      // Batch 3 시련 지표 — 거점(0층)에서 심연(1층~)으로 내려가는 첫 진입에 초기화한다(원정 단위 누적).
      if (run.floor === 0 && f >= 1) { run.hitsTaken = 0; run.potionsUsed = 0; run.elapsedSec = 0; }
      run.floor = f; run.field = null;
      run.killed = 0; run.kills = {}; run.killedIds = [];
      run.floorCleared = false; run.bossDefeated = false; run.victory = false; run.defeated = false;
      if (f >= 1) {
        originFixForWarp(run, f);
        if (dg.elixir) { run.elixirUsed = true; dg.elixir = false; }
        if (dg.elixirGuard) { run.elixirGuardUsed = true; dg.elixirGuard = false; }
        dg.activeShrines = Dungeon.MUSE.WorldEvents.tickShrineEffects(dg.activeShrines);
        resolveFloorWorldEvent(s, dg, run, rng, f, effects);
      }
      dg.bestFloor = Math.max(dg.bestFloor, f);
      const cfg = Dungeon.floorConfig(f);
      if (f === 1) unlockStory(s, 'floor1_enter', effects);
      else if (f === 2) unlockStory(s, 'floor2_enter', effects);
      else if (f === 3) enterAbyssStory(s, effects);
      pushLedger(s, '[심연] 심연의 규열 포탈 → ' + f + '층 ' + cfg.name, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'DUNGEON_DESCEND_RESULT', floor: f, name: cfg.name });
      effects.push({ type: 'SFX', id: 'portal' });
      effects.push({ type: 'TOAST', text: f + '층 — ' + cfg.name });
      if (f >= 1) {
        b6AdvanceTutorialEnter(s, effects);
        // Batch 6 — 포탈 워프로 곧장 내려온 경우에도 층 진입 훅(인카운터·정예 팩·하드코어 깊이)을 적용한다.
        {
          const ggW = guildOf(s);
          const B6W = GuildModules.Batch6;
          const encR = createRng(hashIntentId('b6enc|' + run.id + '|' + f + '|warp|' + Math.floor(Number(ggW.b6.seq.encounter) || 0)));
          const erW = B6W.b6RollEncounter(ggW, f, encR);
          if (erW.ok) effects.push({ type: 'TOAST', text: '돌발 인카운터 — ' + erW.def.name + ' ([모험] 탭에서 선택지 확인)' });
          if (f >= 2) {
            const edefW = Dungeon.ENEMIES[f === 3 ? 'azgorath' : 'corrupted_demon'];
            B6W.b6SpawnElitePack(ggW, { floor: f, difficulty: Dungeon.difficultyOf(s), enemyType: edefW.type, baseMonster: { maxHp: Math.round(edefW.hp * 0.5), damage: Math.round(edefW.dmg * 0.8), xp: Math.round(edefW.xp * 0.5), silver: 12 }, position: { x: 2.2, y: -3.2 }, seed: 'elite|' + run.id + '|' + f, packId: 'pack-' + run.id + '-' + f, kind: (f % 2 === 0) ? 'champion' : 'unique' });
          }
          if (ggW.b6.hardcore.active) B6W.b6HardcoreEvent(ggW, { type: 'advance', depth: f, turnsUsed: 1 });
          s.rpg.guild = ggW;
        }
      }
      break;
    }
    /* Batch 5 — 야외 사냥 필드 출정(거점 마을 성문 · town_field_gates): Act I 피의 황야 / II~III 저주받은 숲 / IV 지옥 성채 황무지. */
    case 'DUNGEON_ENTER_FIELD': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      const act = Math.max(0, Math.min(2, Math.floor(Number(intent.act) || 0)));
      const fcfg = Dungeon.fieldConfig(act);
      // Batch 5 — Dot #147 보완: 관문(town_field_gates) 성공(ok === true)일 때만 원정·위치·층·연출을 바꾼다.
      // 실패(act_locked 등)는 can()에서 걸렀고, 여기서도 재확인해 상태·보상·원장 무변경으로 되돌린다.
      const gg = guildOf(s);
      let tfRes = null;
      try { tfRes = GuildModules.batch5EnterField(gg, act, 'gate'); } catch (e) { tfRes = { ok: false, reason: 'gate_error' }; }
      if (!tfRes || tfRes.ok !== true) {
        const gate = GuildModules.batch5FieldGateState(gg, act);
        return { ok: false, reason: fieldGateReasonText(act, tfRes && tfRes.reason, gate && gate.requiredBossName), state };
      }
      gg.b5.lastEnter = { ok: true, locationId: tfRes.locationId };
      s.rpg.guild = gg;
      // 마을에서 새 출정 — 시련 계측(타격·물약·시간) 초기화
      if (run.floor === 0) { run.hitsTaken = 0; run.potionsUsed = 0; run.elapsedSec = 0; }
      run.field = act; run.floor = fcfg.floor;
      run.killed = 0; run.kills = {}; run.killedIds = [];
      run.floorCleared = false; run.bossDefeated = false; run.victory = false; run.defeated = false;
      run.title = fcfg.name;
      dg.bestFloor = Math.max(dg.bestFloor, run.floor);
      pushLedger(s, '[야외] 잿빛 성문 → ' + fcfg.name + ' (' + fcfg.sub + ')', { kind: 'dungeon', net: 0 });
      effects.push({ type: 'DUNGEON_DESCEND_RESULT', floor: run.floor, field: act, name: fcfg.name });
      effects.push({ type: 'SFX', id: 'portal' });
      effects.push({ type: 'TOAST', text: '야외 사냥터 — ' + fcfg.name });
      b6AdvanceTutorialEnter(s, effects);
      // Batch 6 — 야외 필드 이벤트·상자(#144) 결정론 1회 스폰 + 시체 회수 위치 등록(#140)
      {
        const gg2 = guildOf(s);
        const B6 = GuildModules.Batch6;
        const nowMs = 10000 + Math.floor(Number(gg2.b6.seq.event) || 0) * 1000;
        const mrng = createRng(hashIntentId('b6mapevt|' + run.id + '|' + act + '|' + nowMs));
        const mev = B6.b6MapEventSpawn(gg2, act, nowMs, mrng, 'r' + Math.floor(Number(s.turn) || 0));
        if (mev.ok) effects.push({ type: 'TOAST', text: '필드 이벤트 — ' + B6.MapEventsMod.MAP_EVENT_KINDS[mev.event.kind].name });
        s.rpg.guild = gg2;
      }
      break;
    }
    case 'DUNGEON_TO_VILLAGE': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      // Batch 5 — 야외 필드에서 거점 귀환: 관문 상태를 같은 액트 마을로 되돌린다(같은 필드 재출정 가능).
      if (run.field != null) {
        const gg = guildOf(s);
        try { GuildModules.batch5ReturnTown(gg, 'gate'); } catch (e) { /* 어댑터 실패는 귀환에 무해 */ }
        try { GuildModules.Batch6.b6MapEventLeave(gg, run.field, 10000 + Math.floor(Number(gg.b6.seq.event) || 0) * 1000 + 900); } catch (e) { /* */ }
        s.rpg.guild = gg;
      }
      if (!run.defeated) dg.bestFloor = Math.max(dg.bestFloor, run.floor);
      pushLedger(s, '[심연] 거점 마을 귀환 — 은화 +' + run.loot.silver + ' · 장비 ' + run.loot.items + '점', { kind: 'dungeon', net: run.loot.silver });
      dg.activeRun = Dungeon.createRun({ id: 'town-' + s.seed + '-' + s.turn + '-' + (dg.runs + 1), origin: 'village', returnPhase: 'HUB', startedTurn: s.turn });
      dg.activeRun.floor = 0; dg.activeRun.title = '아르덴 성 거점';
      dg.runs += 1;
      effects.push({ type: 'SFX', id: 'portal' });
      effects.push({ type: 'TOAST', text: '아르덴 성 거점으로 귀환 — 은화 +' + run.loot.silver + ' · 장비 ' + run.loot.items + '점' });
      break;
    }
    case 'DUNGEON_INN': {
      pushLedger(s, '[거점] 모닥불 곁에서 쉬었다 — 파티 체력·마나 회복 · 물약 보충', { kind: 'dungeon', net: 0 });
      effects.push({ type: 'DUNGEON_REST' });
      effects.push({ type: 'SFX', id: 'potion' });
      effects.push({ type: 'TOAST', text: '모닥불 곁에서 쉬었다 — 파티 체력·마나 회복 · 물약 보충' });
      break;
    }
    case 'DUNGEON_BUY_POTION': {
      const dg = ensureDungeon(s);
      const cost = { hp: 15, mp: 15, elixir: 40 }[intent.kind];
      s.silver -= cost;
      if (intent.kind === 'elixir') dg.elixir = true;
      const label = { hp: '체력 물약 보충', mp: '마나 물약 보충', elixir: '전투 영약(다음 원정 공격력 +15%) 구매' }[intent.kind];
      pushLedger(s, '[거점] 연금술사 · ' + label + ' · −' + fSilver(cost) + ' 은화', { kind: 'dungeon', net: -cost });
      effects.push({ type: 'DUNGEON_BUY_RESULT', kind: intent.kind, cost });
      effects.push({ type: 'SFX', id: 'coin' });
      effects.push({ type: 'TOAST', text: label + ' — −' + cost + ' 은화' });
      break;
    }
    case 'DUNGEON_HIRE': {
      const dg = ensureDungeon(s);
      const def = Dungeon.MERCENARIES[intent.mercId];
      s.silver -= def.cost;
      dg.merc.roster.push(def.id);
      if (dg.comp.active.length + dg.merc.active.length < Dungeon.MAX_ACTIVE_EXTRA) dg.merc.active.push(def.id);
      pushLedger(s, '[용병 길드] 용병 영입 · ' + def.name + ' — ' + def.role + ' · −' + fSilver(def.cost) + ' 은화', { kind: 'dungeon', net: -def.cost });
      effects.push({ type: 'DUNGEON_HIRE_RESULT', id: def.id, name: def.name });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '용병 영입 — ' + def.name + ' (' + def.role + ')' });
      refreshAchievements(s, effects);
      break;
    }
    case 'DUNGEON_TOGGLE_ALLY': {
      const dg = ensureDungeon(s);
      const id = String(intent.id);
      const isMerc = !!Dungeon.MERCENARIES[id];
      const arr = isMerc ? dg.merc.active : dg.comp.active;
      const i = arr.indexOf(id);
      if (i >= 0) arr.splice(i, 1); else arr.push(id);
      const nm = Dungeon.allyDef(id).name;
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: nm + (i >= 0 ? ' 동행 해제' : ' 원정대 합류') });
      break;
    }
    case 'DUNGEON_STORY_CHOICE': {
      const dg = ensureDungeon(s);
      const beat = Story.getBeat(String(intent.beatId));
      const idx = Number(intent.choiceIndex);
      const choice = beat.choices[idx];
      dg.story.choices[beat.id] = idx;
      if (choice.affinity) {
        for (const [id, n] of Object.entries(choice.affinity)) {
          if (dg.comp.affinity[id] != null) dg.comp.affinity[id] = Math.max(0, Math.min(100, dg.comp.affinity[id] + n));
        }
      }
      effects.push({ type: 'STORY_REPLY', beatId: beat.id, reply: choice.reply || '' });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'DUNGEON_STORY_SEEN': {
      const dg = ensureDungeon(s);
      const id = String(intent.beatId);
      dg.story.unseen = dg.story.unseen.filter((x) => x !== id);
      if (!dg.story.seen.includes(id)) {
        dg.story.seen.push(id);
        const beat = Story.getBeat(id);
        if (beat) pushLedger(s, '[연대기] ' + beat.kicker + ' — ' + beat.title, { kind: 'story', net: 0 });
      }
      break;
    }
    /* ── Batch 2 (블록 6~10) 길드 어댑터: 거점 · 도감 · 오브 · 패시브 · 젬 · 심연 균열 ── */
    case 'GUILD_UPGRADE': {
      const res = tryGuildUpgrade(s, intent.facilityId, effects);
      if (!res.ok) return { ok: false, reason: facilityFailReason({ reason: res.reason }), state };
      break;
    }
    case 'GUILD_BESTIARY_CLAIM': {
      const guild = guildOf(s);
      const speciesId = String(intent.speciesId || '');
      const r = Dungeon.MUSE.MonsterBestiary.claimBestiaryBonus(guild.bestiary, speciesId);
      if (!r.ok || !(r.granted.dmgBonusPct || r.granted.dropBonusPct)) return { ok: false, reason: '수령할 도감 보상이 없습니다.', state };
      guild.bestiary = r.state;
      s.rpg.guild = guild;
      const sp = Dungeon.MUSE.MonsterBestiary.getSpecies(speciesId);
      const label = (sp ? sp.name : speciesId) + ' 도감 보상 수령 — 피해 +' + r.granted.dmgBonusPct + '% · 드롭 +' + r.granted.dropBonusPct + '%';
      pushLedger(s, '[도감] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'GUILD_ORB_USE': {
      const dg = ensureDungeon(s);
      const guild = guildOf(s);
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      const gear = inst ? Dungeon.gearOfInstance(inst) : null;
      const orbId = String(intent.orbId || '');
      const res = GuildModules.applyOrbToInstance(guild, inst, gear, orbId, rng);
      if (!res.ok) return { ok: false, reason: res.reason || '오브를 사용할 수 없습니다.', state };
      inst.orbs = res.orbs;
      guild.orbs = res.wallet;
      guild.orbSeq = (Number(guild.orbSeq) || 0) + 1;
      s.rpg.guild = guild;
      const orb = Dungeon.MUSE.PoeGems.ORB_BY_ID[orbId];
      const label = (orb ? orb.name : orbId) + ' 사용 — ' + (gear ? gear.name : inst.itemId) + ' (' + ({ normal: '일반', magic: '마법', rare: '희귀' }[res.orbs.rarity] || res.orbs.rarity) + ' · 속성 ' + res.orbs.mods.length + '개)';
      pushLedger(s, '[제작] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: label });
      effects.push({ type: 'GUILD_ORB_RESULT', uid: inst.uid, orbId, rarity: res.orbs.rarity, mods: res.orbs.mods });
      break;
    }
    case 'GUILD_PASSIVE_ALLOCATE': {
      const guild = guildOf(s);
      GuildModules.syncPassivePoints(guild, s);
      const nodeId = String(intent.nodeId || '');
      const r = Dungeon.MUSE.PoeGems.allocateNode(guild.passives, nodeId);
      if (!r.ok) return { ok: false, reason: passiveFailReason(r.reason), state };
      guild.passives = r.state;
      s.rpg.guild = guild;
      const node = Dungeon.MUSE.PoeGems.NODE_BY_ID[nodeId];
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: '패시브 투자 — ' + (node ? node.name : nodeId) + ' (남은 포인트 ' + r.state.availablePoints + ')' });
      break;
    }
    case 'GUILD_PASSIVE_REFUND': {
      const guild = guildOf(s);
      const nodeId = String(intent.nodeId || '');
      const r = Dungeon.MUSE.PoeGems.refundNode(guild.passives, nodeId);
      if (!r.ok) return { ok: false, reason: passiveFailReason(r.reason), state };
      guild.passives = r.state;
      s.rpg.guild = guild;
      const node = Dungeon.MUSE.PoeGems.NODE_BY_ID[nodeId];
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: '패시브 환불 — ' + (node ? node.name : nodeId) + ' (남은 포인트 ' + r.state.availablePoints + ')' });
      break;
    }
    case 'GUILD_PASSIVE_RESET': {
      const guild = guildOf(s);
      const spent = Math.max(0, (guild.passives.allocated || []).length - 1);
      guild.passives = Dungeon.MUSE.PoeGems.resetPassives(guild.passives);
      GuildModules.syncPassivePoints(guild, s);
      s.rpg.guild = guild;
      effects.push({ type: 'SFX', id: 'paper' });
      effects.push({ type: 'TOAST', text: '패시브 초기화 — 포인트 ' + spent + '개 반환' });
      break;
    }
    case 'GUILD_GEM_LINK': {
      const guild = guildOf(s);
      const skillId = String(intent.skillId || '');
      const gemId = String(intent.gemId || '');
      const sk = Dungeon.SKILL_BY_ID.get(skillId);
      const chk = GuildModules.gemLinkCheck(guild, sk, gemId);
      if (!chk.ok) return { ok: false, reason: chk.reason, state };
      guild.gemLinks[skillId] = chk.gems;
      s.rpg.guild = guild;
      const gem = Dungeon.MUSE.PoeGems.GEM_BY_ID[gemId];
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '스킬 젬 링크 — ' + (sk ? sk.name : skillId) + ' + ' + (gem ? gem.name : gemId) });
      break;
    }
    case 'GUILD_GEM_UNLINK': {
      const guild = guildOf(s);
      const skillId = String(intent.skillId || '');
      const gemId = String(intent.gemId || '');
      const sk = Dungeon.SKILL_BY_ID.get(skillId);
      const chk = GuildModules.gemUnlinkCheck(guild, sk, gemId);
      if (!chk.ok) return { ok: false, reason: chk.reason, state };
      if (chk.gems.length) guild.gemLinks[skillId] = chk.gems; else delete guild.gemLinks[skillId];
      s.rpg.guild = guild;
      const gem = Dungeon.MUSE.PoeGems.GEM_BY_ID[gemId];
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: '스킬 젬 링크 해제 — ' + (sk ? sk.name : skillId) + ' · ' + (gem ? gem.name : gemId) });
      break;
    }
    case 'GUILD_ABYSS_RIFT': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      const stage = Number(intent.stage);
      run.floor = 1;
      run.riftStage = stage;
      run.riftCleared = false;
      run.origin = 'rift';
      run.killed = 0; run.kills = {}; run.killedIds = [];
      run.floorCleared = false; run.bossDefeated = false; run.victory = false; run.defeated = false;
      run.title = '심연 균열 ' + stage + '단계';
      if (dg.elixir) { run.elixirUsed = true; dg.elixir = false; }
      if (dg.elixirGuard) { run.elixirGuardUsed = true; dg.elixirGuard = false; }
      dg.bestFloor = Math.max(dg.bestFloor, 1);
      const cfg = Dungeon.floorConfig(1);
      unlockStory(s, 'floor1_enter', effects);
      pushLedger(s, '[심연 균열] ' + stage + '단계 진입 — 무한 심연 쐐기 · 적 체력·공격 ' + (Dungeon.MUSE.EndgameAbyss.stageScaling(stage) || {}).hpMul + '배', { kind: 'dungeon', net: 0 });
      effects.push({ type: 'DUNGEON_DESCEND_RESULT', floor: 1, name: cfg.name, riftStage: stage });
      effects.push({ type: 'SFX', id: 'portal' });
      effects.push({ type: 'TOAST', text: '심연 균열 ' + stage + '단계 — ' + cfg.name });
      break;
    }
    /* ── Batch 3 (블록 11~15) 길드 어댑터: 시련 지표·전술 스탠스·전리품 필터·룬·인챈트·세력 의뢰 ── */
    case 'DUNGEON_HIT': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      if (run) run.hitsTaken = Math.max(0, Math.floor(Number(run.hitsTaken) || 0)) + Math.max(1, Math.floor(Number(intent.count) || 1));
      break;
    }
    case 'DUNGEON_POTION_USED': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      if (run) run.potionsUsed = Math.max(0, Math.floor(Number(run.potionsUsed) || 0)) + Math.max(1, Math.floor(Number(intent.count) || 1));
      break;
    }
    case 'GUILD_SET_STANCE': {
      const guild = guildOf(s);
      const res = GuildModules.setPartyStance(guild, String(intent.stance || ''));
      if (!res.ok) return { ok: false, reason: '없는 전술 스탠스입니다.', state };
      s.rpg.guild = guild;
      const stDef = Dungeon.MUSE.MercenaryTactics.getStance(intent.stance);
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: '파티 전술 — ' + stDef.name + ' · ' + stDef.desc });
      break;
    }
    case 'GUILD_LOOT_FILTER': {
      const guild = guildOf(s);
      const res = GuildModules.setLootFilter(guild, { preset: intent.preset, autoDismantle: intent.autoDismantle });
      if (!res.ok) return { ok: false, reason: '없는 전리품 필터 프리셋입니다.', state };
      s.rpg.guild = guild;
      const pr = Dungeon.MUSE.LootFilterCodex.getPreset(res.settings.preset);
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: '전리품 필터 — ' + pr.name + ' · 자동 분해 ' + (res.settings.autoDismantle ? '켜짐' : '꺼짐') });
      break;
    }
    case 'GUILD_RUNE_SYNTHESIZE': {
      const guild = guildOf(s);
      const res = GuildModules.synthesizeRune(guild, String(intent.runeId || ''));
      if (!res.ok) {
        const reason = res.reason === 'unknown_rune' ? '알 수 없는 룬입니다.' : res.reason === 'max_tier' ? '최고 티어 룬은 합성할 수 없습니다.' : res.reason === 'not_enough_runes' ? '같은 룬 3개가 필요합니다.' : '룬을 합성할 수 없습니다.';
        return { ok: false, reason, state };
      }
      s.rpg.guild = guild;
      const outRune = Dungeon.MUSE.EnchantRunewords.getRune(res.runeId);
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '룬 합성 — ' + (outRune ? outRune.name : res.runeId) + ' ×1' });
      break;
    }
    case 'GUILD_ENCHANT': {
      const dg = ensureDungeon(s);
      const guild = guildOf(s);
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      if (!inst) return { ok: false, reason: '보유하지 않은 장비입니다.', state };
      if (inst.rarity) return { ok: false, reason: '전설 장비는 인챈트 대신 룬/보석 소켓을 사용합니다.', state };
      const seq = (Number(guild.seq.event) || 0) + 1;
      guild.seq.event = seq;
      const erng = createRng(hashIntentId('enchant|' + inst.uid + '|' + seq + '|' + (inst.enchantLevel || 0)));
      const res = Dungeon.MUSE.EnchantRunewords.attemptEnchant({ enchantLevel: Number(inst.enchantLevel) || 0 }, erng);
      if (!res.ok) { s.rpg.guild = guild; return { ok: false, reason: res.reason === 'max_level' ? '이미 최대 인챈트(+10)입니다.' : '인챈트할 수 없습니다.', state }; }
      inst.enchantLevel = res.level;
      dg.enhanceTries += 1;
      s.rpg.guild = guild;
      const gear = Dungeon.gearOfInstance(inst);
      const label = (gear ? gear.name : inst.itemId) + ' 인챈트 ' + (res.success ? '성공 — +' + res.level : '실패 — +' + res.level + ' 유지 (성공률 ' + Math.round(res.successRate * 100) + '%)');
      pushLedger(s, '[제작] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: res.success ? 'seal' : 'tap' });
      effects.push({ type: 'TOAST', text: label });
      effects.push({ type: 'GUILD_ENCHANT_RESULT', uid: inst.uid, success: res.success, level: res.level });
      break;
    }
    case 'GUILD_SOCKET_RUNE': {
      const dg = ensureDungeon(s);
      const guild = guildOf(s);
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      if (!inst) return { ok: false, reason: '보유하지 않은 장비입니다.', state };
      if (inst.rarity) return { ok: false, reason: '전설 장비는 보석 소켓을 사용합니다(룬 소켓은 일반·희귀 장비).', state };
      const runeIds = Array.isArray(intent.runes) ? intent.runes.map(String) : [];
      const chk = GuildModules.socketRunesCheck(guild, inst, runeIds);
      if (!chk.ok) return { ok: false, reason: chk.reason, state };
      const inv = { ...(guild.runes.inventory || {}) };
      for (const [id, n] of Object.entries(chk.need)) { inv[id] = Math.max(0, (inv[id] || 0) - n); if (inv[id] <= 0) delete inv[id]; }
      guild.runes.inventory = inv;
      inst.socketCount = Math.max(1, Math.min(2, Math.floor(Number(inst.socketCount) || 2)));
      inst.runes = [...runeIds];
      if (chk.runeword) inst.runewordId = chk.runeword.id; else delete inst.runewordId;
      guild.runes.log = [...(guild.runes.log || []), '소켓 ' + inst.uid + ' ' + runeIds.join('>') + (chk.runeword ? ' → ' + chk.runeword.name : '')].slice(-40);
      s.rpg.guild = guild;
      const gear = Dungeon.gearOfInstance(inst);
      const label = (gear ? gear.name : inst.itemId) + ' 룬 소켓 — ' + runeIds.map((id) => (Dungeon.MUSE.EnchantRunewords.getRune(id) || {}).name || id).join(' → ') + (chk.runeword ? ' · 룬워드 발동: ' + chk.runeword.name : '');
      pushLedger(s, '[제작] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: label });
      effects.push({ type: 'GUILD_SOCKET_RUNE_RESULT', uid: inst.uid, runewordId: chk.runeword ? chk.runeword.id : null });
      break;
    }
    case 'GUILD_FACTION_UNLOCK': {
      const guild = guildOf(s);
      const res = GuildModules.unlockFactionQuest(guild, String(intent.questId || ''));
      if (!res.ok) {
        const reason = res.reason === 'unknown_quest' ? '없는 세력 의뢰입니다.' : res.reason === 'already_unlocked' ? '이미 해금한 의뢰입니다.' : res.reason === 'reputation_too_low' ? '세력 평판이 부족합니다 (' + res.reputation + '/' + res.requiredReputation + ').' : '해금할 수 없습니다.';
        return { ok: false, reason, state };
      }
      s.rpg.guild = guild;
      pushLedger(s, '[세력] 전용 의뢰 해금 — ' + res.quest.name + ' (' + res.quest.factionName + ')', { kind: 'quest', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '세력 의뢰 해금 — ' + res.quest.name });
      break;
    }
    case 'GUILD_TACTICS_COMBO': {
      const guild = guildOf(s);
      const event = { eventId: String(intent.eventId || ''), skillA: intent.skillA, skillB: intent.skillB, baseDamage: Number(intent.baseDamage), turn: Number(intent.turn) };
      if (!event.eventId || !Number.isFinite(event.baseDamage) || !Number.isFinite(event.turn)) return { ok: false, reason: '잘못된 콤보 요청입니다.', silent: true, state };
      const crng = createRng(hashIntentId('combo|' + event.eventId + '|' + (guild.seq.event || 0)));
      guild.seq.event = (Number(guild.seq.event) || 0) + 1;
      const res = GuildModules.resolvePartyCombo(guild, event, crng);
      // v88 — 합동 콤보는 자동 시도라 실패 시 플레이어에게 오류 토스트를 띄우지 않는다(silent).
      if (!res.ok && !res.alreadyProcessed) return { ok: false, reason: '지금은 합동 콤보가 발동하지 않았습니다.', silent: true, state };
      s.rpg.guild = guild;
      if (res.reason === 'combo_triggered' && res.bonusDamage > 0) {
        effects.push({ type: 'GUILD_COMBO_RESULT', comboId: res.combo.id, comboName: res.combo.name, bonusDamage: res.bonusDamage, eventId: event.eventId });
      }
      break;
    }
    /* ── Batch 4 — 정본 4차(투기장·파견·유물감정·부적·창고) + 디아2 핵심(벨트·타운포탈·난이도·큐브·전직/각성) ── */
    case 'GUILD_PVP_DUEL': {
      const g = guildOf(s);
      const PA = Dungeon.MUSE.PvpArena;
      const seq = GuildModules.nextSeq4(g, 'duel');
      const duelId = 'duel-' + seq;
      const drng = createRng(hashIntentId('pvp|' + duelId + '|' + s.seed));
      let rivalId = intent.rivalId ? String(intent.rivalId) : null;
      if (!rivalId) { const rv = PA.pickRival(g.pvp.rating, drng); rivalId = rv ? rv.id : null; }
      const rival = rivalId ? PA.getRivalTeam(rivalId) : null;
      if (!rival) { s.rpg.guild = g; return { ok: false, reason: '도전할 라이벌이 없습니다.', state }; }
      const duel = PA.simulateDuel({ duelId, playerTeam: pvpTeamOf(s), rivalId }, drng);
      if (!duel.ok) { s.rpg.guild = g; return { ok: false, reason: '결투를 진행할 수 없습니다.', state }; }
      const applied = PA.applyDuelResult(g.pvp, duel);
      if (!applied.ok) { s.rpg.guild = g; return { ok: false, reason: '결투 정산에 실패했습니다.', state }; }
      g.pvp = applied.profile;
      s.rpg.guild = g;
      const tier = PA.tierForRating(g.pvp.rating);
      const medalNames = applied.newMedals.map((id) => (PA.HONOR_MEDALS.find((m) => m.id === id) || {}).name || id);
      const outcomeKo = duel.outcome === 'win' ? '승리' : duel.outcome === 'loss' ? '패배' : '무승부';
      const label = '투기장 ' + rival.name + ' — ' + outcomeKo + ' · ' + (tier ? tier.name : '') + ' ' + g.pvp.rating + ' (' + (applied.ratingDelta >= 0 ? '+' : '') + applied.ratingDelta + ') · 명예 +' + applied.honorGained + (medalNames.length ? ' · 훈장 ' + medalNames.join(', ') : '');
      pushLedger(s, '[투기장] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: duel.outcome === 'win' ? 'victory' : 'tap' });
      effects.push({ type: 'TOAST', text: label });
      effects.push({ type: 'GUILD_PVP_RESULT', duelId, outcome: duel.outcome, rating: g.pvp.rating, tier: tier ? tier.name : '', honorGained: applied.honorGained, newMedals: applied.newMedals, rivalName: rival.name });
      break;
    }
    case 'GUILD_EXPEDITION_DISPATCH': {
      const dg = ensureDungeon(s);
      const g = guildOf(s);
      const EX = Dungeon.MUSE.ExpeditionOffline;
      const mercId = String(intent.mercId || '');
      const res = EX.dispatchExpedition(g.expedition, {
        mercenary: { id: mercId, power: Math.min(100, 10 + GuildModules.heroLevelOf(s) * 4) },
        site: intent.site, currentTurn: g.expeditionClock, durationTurns: intent.durationTurns,
        deployedIds: dg.merc.active, expeditionId: 'exp-' + g.expeditionClock + '-' + mercId + '-' + String(intent.site),
      });
      if (!res.ok) { s.rpg.guild = g; const reason = { unknown_site: '없는 파견지입니다.', already_dispatched: '이미 파견 중인 용병입니다.', mercenary_deployed: '출전 중인 용병입니다.', duplicate_expedition: '같은 파견이 이미 있습니다.' }[res.reason] || '파견할 수 없습니다.'; return { ok: false, reason, state }; }
      g.expedition = res.state; s.rpg.guild = g;
      const site = EX.getSite(res.expedition.siteId); const md = Dungeon.allyDef(mercId);
      const label = '대기 용병 파견 — ' + (md ? md.name : mercId) + ' → ' + (site ? site.name : '') + ' (' + res.expedition.durationTurns + '턴) · 턴 ' + g.expeditionClock + '/' + res.expedition.endTurn;
      pushLedger(s, '[파견] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' }); effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'GUILD_EXPEDITION_SETTLE':
    case 'GUILD_EXPEDITION_RECALL': {
      const dg = ensureDungeon(s);
      const g = guildOf(s);
      const EX = Dungeon.MUSE.ExpeditionOffline;
      const id = String(intent.expeditionId || '');
      const erng = createRng(hashIntentId('exp|' + id + '|' + g.expeditionClock));
      const opts = { currentTurn: g.expeditionClock, rng: erng };
      const res = intent.type === 'GUILD_EXPEDITION_RECALL' ? EX.recallExpedition(g.expedition, id, opts) : EX.settleExpedition(g.expedition, id, opts);
      if (!res.ok) { s.rpg.guild = g; const reason = { nothing_to_claim: '아직 정산할 턴이 지나지 않았습니다.', already_settled: '이미 정산을 마친 파견입니다.', expedition_not_found: '없는 파견입니다.', duplicate_claim: '이미 수령한 구간입니다.' }[res.reason] || '정산할 수 없습니다.'; return { ok: false, reason, state }; }
      g.expedition = res.state; s.rpg.guild = g;
      const rw = res.rewards || { silver: 0, resource: null, resourceAmount: 0 };
      if (rw.silver > 0) { s.silver += rw.silver; noteSilverEarned(s, rw.silver); }
      const matMap = { ore: 'iron_scrap', intel: 'crystal', artifact: 'abyss_essence' };
      const mat = matMap[rw.resource];
      if (mat && rw.resourceAmount > 0) dg.materials[mat] = (dg.materials[mat] || 0) + rw.resourceAmount;
      const label = '파견 정산 — 은화 +' + rw.silver + (mat && rw.resourceAmount ? ' · ' + (Dungeon.MATERIAL_LABEL[mat] || mat) + ' +' + rw.resourceAmount : '') + (rw.bonus ? ' · 보너스!' : '') + (intent.type === 'GUILD_EXPEDITION_RECALL' ? ' · 조기 귀환' : '');
      pushLedger(s, '[파견] ' + label, { kind: 'dungeon', net: rw.silver });
      effects.push({ type: 'SFX', id: 'coin' }); effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'GUILD_RELIC_BUY': {
      const g = guildOf(s);
      s.silver -= 120;
      const relic = GuildModules.addUnidentifiedRelic(g, 'bought');
      s.rpg.guild = g;
      pushLedger(s, '[유물] 미확인 유물 구매 — ' + relic.id + ' · −120 은화', { kind: 'dungeon', net: -120 });
      effects.push({ type: 'SFX', id: 'coin' }); effects.push({ type: 'TOAST', text: '미확인 유물 획득 — ' + relic.name });
      break;
    }
    case 'GUILD_APPRAISE': {
      const g = guildOf(s);
      const RA = Dungeon.MUSE.RelicAppraisal;
      const relicId = String(intent.relicId || '');
      const appState = GuildModules.appraisalStateOf(s, g);
      const cand = (Number(g.seq4 && g.seq4.relic) || 0) + 1;
      const processingId = 'appr-' + cand;
      const arng = createRng(hashIntentId('appraise|' + processingId + '|' + relicId + '|' + s.seed));
      const res = RA.settleAppraisal(appState, { processingId, relicId }, arng);
      if (!res.ok) { s.rpg.guild = g; const reason = { insufficient_funds: '은화·감정 스크롤이 부족합니다.', already_appraised: '이미 감정한 유물입니다.', relic_not_found: '없는 유물입니다.' }[res.reason] || '감정할 수 없습니다.'; return { ok: false, reason, state }; }
      s.silver = res.state.silver;
      g.seq4 = { ...(g.seq4 || {}), relic: cand };
      GuildModules.applyAppraisalState(g, res.state);
      s.rpg.guild = g;
      const result = res.result;
      const optTxt = result.curse ? result.curse.name + ' (축복 ' + result.curse.upside.name + ' +' + result.curse.upside.value + '% / 저주 ' + result.curse.downside.name + ' ' + result.curse.downside.value + '%)' : (result.blessing ? result.blessing.name + ' +' + result.blessing.value + '%' : '없음');
      const label = '유물 감정 — ' + result.gradeName + (result.curse ? ' · 저주 ' : ' · 축복 ') + optTxt + ' (−' + (res.cost.silver ? res.cost.silver + ' 은화' : res.cost.scrolls + ' 스크롤') + ')';
      pushLedger(s, '[유물] ' + label, { kind: 'dungeon', net: -res.cost.silver });
      effects.push({ type: 'SFX', id: 'seal' }); effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'GUILD_CHARM_PLACE': {
      const g = guildOf(s);
      const res = GuildModules.placeBagCharm(g, String(intent.uid || ''));
      if (!res.ok) { s.rpg.guild = g; const reason = { no_space: '부적 격자에 빈 자리가 없습니다.', not_in_bag: '가방에 없는 부적입니다.', duplicate_unique: '같은 고유 부적은 하나만 배치할 수 있습니다.' }[res.reason] || '배치할 수 없습니다.'; return { ok: false, reason, state }; }
      s.rpg.guild = g;
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: '심연 부적 배치 — ' + (res.placement ? res.placement.name : '') });
      break;
    }
    case 'GUILD_CHARM_RETURN': {
      const g = guildOf(s);
      const res = GuildModules.returnGridCharm(g, String(intent.uid || ''));
      if (!res.ok) { s.rpg.guild = g; return { ok: false, reason: '격자에 없는 부적입니다.', state }; }
      s.rpg.guild = g;
      effects.push({ type: 'SFX', id: 'tap' });
      effects.push({ type: 'TOAST', text: '심연 부적 회수 — ' + (res.charm ? res.charm.name : '') });
      break;
    }
    case 'GUILD_VAULT_DEPOSIT': {
      const dg = ensureDungeon(s);
      const g = guildOf(s);
      const GV = Dungeon.MUSE.GuildVaultLegacy;
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      if (!inst) { s.rpg.guild = g; return { ok: false, reason: '보유하지 않은 장비입니다.', state }; }
      if (Dungeon.isEquippedUid(dg, inst.uid)) { s.rpg.guild = g; return { ok: false, reason: '장착 중인 장비는 먼저 해제하세요.', state }; }
      const gear = Dungeon.gearOfInstance(inst);
      const isLegend = inst.rarity === 'legendary' || (gear && gear.grade === 'legendary');
      if (!isLegend) { s.rpg.guild = g; return { ok: false, reason: '마을 창고에는 전설 장비만 보관할 수 있습니다.', state }; }
      // Batch 5 — Dot #139 보완: 일반 전설(본체 장비 인스턴스)도 uid/itemId/lv 외 확장 필드(룬·소켓·인챈트 등)를
      // 손실 없이 보존한다. rarity/bodyGear/name 은 창고 검증·표시용 마커이며 인출 시 제거한다.
      const item = inst.rarity ? JSON.parse(JSON.stringify(inst)) : { ...JSON.parse(JSON.stringify(inst)), uid: inst.uid, itemId: inst.itemId, lv: inst.lv || 0, rarity: 'legendary', bodyGear: true, name: gear ? gear.name : inst.itemId };
      // Batch 5 — 보관 회차별 인출 ID(nonce): 같은 uid 를 다시 보관해도 인출 ID가 겹치지 않는다.
      const depositSeq = Math.max(0, Math.floor(Number(g.vaultSeq) || 0)) + 1;
      item.depositSeq = depositSeq;
      const prevItems = g.vault && Array.isArray(g.vault.items) ? g.vault.items.map((x) => ({ ...x })) : [];
      const vseq = GuildModules.nextSeq4(g, 'tx');
      const vaultId = g.vault ? g.vault.vaultId : 'vault-' + vseq;
      const made = GV.createLegacyVault({ runId: 'stash-' + vseq, silver: 0, items: [...prevItems, item], codex: [] }, { vaultId, slotCap: GV.LEGACY_RULES.slotCap, selectedUids: [...prevItems.map((x) => x.uid), item.uid] });
      if (!made.ok) { s.rpg.guild = g; return { ok: false, reason: '창고에 보관할 수 없습니다.', state }; }
      if ((made.overflow || []).length) { s.rpg.guild = g; return { ok: false, reason: '창고가 가득 찼습니다 (전설 ' + GV.LEGACY_RULES.slotCap + '개).', state }; }
      dg.inventory = dg.inventory.filter((x) => x.uid !== inst.uid);
      g.vault = made.vault;
      g.vaultSeq = depositSeq;
      s.rpg.guild = g;
      const label = '마을 창고 보관 — ' + (gear ? gear.name : inst.itemId) + ' (전설 ' + g.vault.items.length + '/' + GV.LEGACY_RULES.slotCap + ')';
      pushLedger(s, '[창고] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' }); effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'GUILD_VAULT_WITHDRAW': {
      const dg = ensureDungeon(s);
      const g = guildOf(s);
      const GV = Dungeon.MUSE.GuildVaultLegacy;
      if (!g.vault || !Array.isArray(g.vault.items)) { s.rpg.guild = g; return { ok: false, reason: '창고가 비어 있습니다.', state }; }
      const uid = String(intent.uid || '');
      const item = g.vault.items.find((x) => x && x.uid === uid);
      if (!item) { s.rpg.guild = g; return { ok: false, reason: '창고에 없는 장비입니다.', state }; }
      if (dg.inventory.length >= 24) { s.rpg.guild = g; return { ok: false, reason: '인벤토리가 가득 찼습니다 (24칸).', state }; }
      // Batch 5 — Dot #139 보완: 인출 ID는 보관 회차(depositSeq)+인출 순번으로 매번 새로 발급한다.
      // (기존 vaultId:uid 재사용 시 A 인출→재보관→재인출이 already_applied 로 거부되던 버그)
      const seq = Math.max(0, Math.floor(Number(g.vaultSeq) || 0)) + 1;
      const round = Math.max(0, Math.floor(Number(item.depositSeq) || 0));
      const subVault = { vaultId: g.vault.vaultId + ':' + uid + ':d' + round + ':w' + seq, sourceRunId: g.vault.sourceRunId || null, status: 'sealed', slotCap: g.vault.slotCap, items: [{ ...item }], silverCarried: 0, codex: [], sealedAt: g.vault.sealedAt };
      const saveView = { silver: 0, items: dg.inventory, codex: [], appliedLegacyVaultIds: g.vaultApplied || [] };
      const res = GV.applyLegacyVault(saveView, subVault);
      if (!res.ok) { s.rpg.guild = g; return { ok: false, reason: res.reason === 'uid_collision' ? '같은 장비를 이미 보유하고 있습니다.' : '꺼낼 수 없습니다.', state }; }
      g.vaultSeq = seq;
      dg.inventory = res.save.items.map((it) => { const c = { ...it }; delete c.legacy; delete c.depositSeq; if (c.bodyGear) { delete c.rarity; delete c.bodyGear; delete c.name; } return c; });
      g.vaultApplied = res.save.appliedLegacyVaultIds;
      g.vault.items = g.vault.items.filter((x) => !(x && x.uid === uid));
      if (!g.vault.items.length) { g.vaultApplied = [...new Set([...(g.vaultApplied || []), g.vault.vaultId])]; g.vault = null; }
      s.rpg.guild = g;
      const gear = Dungeon.gearOfInstance(dg.inventory.find((x) => x.uid === uid) || null);
      const label = '마을 창고 인출 — ' + (gear ? gear.name : uid);
      pushLedger(s, '[창고] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' }); effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'GUILD_BELT_STOCK': {
      const g = guildOf(s);
      const TB = Dungeon.MUSE.TownPortalBelt;
      const potionId = String(intent.potionId || '');
      const count = Math.max(1, Math.min(10, Math.floor(Number(intent.count) || 1)));
      const price = { minor_healing: 8, healing: 15, greater_healing: 30, minor_mana: 8, mana: 15, rejuvenation: 25 }[potionId];
      if (!price || !TB.POTIONS[potionId]) return { ok: false, reason: '없는 물약입니다.', state };
      const cost = price * count;
      if (s.silver < cost) { s.rpg.guild = g; return { ok: false, reason: '은화가 ' + fSilver(Math.max(1, Math.ceil(cost - s.silver))) + ' 부족합니다.', state }; }
      const res = TB.equipPotionAuto(g.portalBelt, { potionId, count });
      if (!res.ok) { s.rpg.guild = g; return { ok: false, reason: res.reason === 'belt_full' ? '벨트 4슬롯이 가득 찼습니다.' : '벨트에 넣을 수 없습니다.', state }; }
      s.silver -= cost;
      g.portalBelt = res.state; s.rpg.guild = g;
      const pot = TB.POTIONS[potionId];
      pushLedger(s, '[벨트] ' + pot.name + ' ×' + count + ' 충전 — −' + cost + ' 은화', { kind: 'dungeon', net: -cost });
      effects.push({ type: 'SFX', id: 'coin' }); effects.push({ type: 'TOAST', text: '벨트 충전 — ' + pot.name + ' ×' + count + ' (−' + cost + ' 은화)' });
      break;
    }
    case 'GUILD_BELT_USE': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      const g = guildOf(s);
      const TB = Dungeon.MUSE.TownPortalBelt;
      const seq = GuildModules.nextSeq4(g, 'tx');
      const hotkey = intent.hotkey !== undefined ? String(intent.hotkey) : null;
      const input = hotkey ? { hotkey, consumeId: 'belt-' + run.id + '-' + seq } : { slot: Number(intent.slot), consumeId: 'belt-' + run.id + '-' + seq };
      const res = TB.consumePotion(g.portalBelt, input);
      if (!res.ok) { s.rpg.guild = g; const reason = { empty_slot: '벨트 슬롯이 비어 있습니다.', duplicate_consume: '이미 사용한 물약입니다.', invalid_hotkey: '없는 벨트 단축키입니다.', invalid_slot: '없는 벨트 슬롯입니다.' }[res.reason] || '벨트 물약을 사용할 수 없습니다.'; return { ok: false, reason, state }; }
      g.portalBelt = res.state; s.rpg.guild = g;
      if (run) run.potionsUsed = Math.max(0, Math.floor(Number(run.potionsUsed) || 0)) + 1;
      const pot = TB.POTIONS[res.potionId];
      effects.push({ type: 'SFX', id: 'potion' });
      effects.push({ type: 'GUILD_BELT_EFFECT', potionId: res.potionId, name: pot ? pot.name : res.potionId, hp: res.effect.hp, mp: res.effect.mp, slot: res.slot, remaining: res.remaining });
      break;
    }
    case 'GUILD_TOWN_PORTAL': {
      const dg = ensureDungeon(s);
      const run = dg.activeRun;
      const g = guildOf(s);
      const TB = Dungeon.MUSE.TownPortalBelt;
      const seq = GuildModules.nextSeq4(g, 'portal');
      const portalId = 'portal-' + seq;
      const turn = g.expeditionClock;
      const px = Number.isFinite(Number(intent.x)) ? Number(intent.x) : 0;
      const pz = Number.isFinite(Number(intent.z)) ? Number(intent.z) : 0;
      const opened = TB.openTownPortal(g.portalBelt, { portalId, dungeonId: run.id, floor: run.floor, x: px, y: pz, turn });
      if (!opened.ok) { s.rpg.guild = g; return { ok: false, reason: '타운 포탈을 열 수 없습니다.', state }; }
      const back = TB.enterTownPortal(opened.state, { portalId, turn });
      if (!back.ok) { s.rpg.guild = g; return { ok: false, reason: '타운 포탈로 귀환할 수 없습니다.', state }; }
      g.portalBelt = back.state;
      // Batch 5 — 야외 필드에서 타운 포탈로 마을 귀환: 관문 상태도 마을로 되돌린다(복귀 후 재출정 가능).
      if (run.field != null) { try { GuildModules.batch5ReturnTown(g, 'gate'); } catch (e) { /* 어댑터 실패는 귀환에 무해 */ } }
      s.rpg.guild = g;
      run.floor = 0;
      const label = '타운 포탈 — 거점 마을로 귀환 (재진입 대기 · ' + back.portal.floor + '층)';
      pushLedger(s, '[타운 포탈] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'portal' }); effects.push({ type: 'TOAST', text: label });
      effects.push({ type: 'DUNGEON_TOWN_PORTAL', floor: back.portal.floor });
      break;
    }
    case 'GUILD_PORTAL_REENTER': {
      const dg = ensureDungeon(s);
      const g = guildOf(s);
      const TB = Dungeon.MUSE.TownPortalBelt;
      const run = dg.activeRun;
      // #661 — 무효 포탈 재입장 가드(can과 동일). activeRun 없음/ID 불일치/DUNGEON 귀환 대기 아님/종료 원정이면 포탈 소모 없이 원본 무변경.
      if (!run) return { ok: false, reason: '진행 중인 심연 원정이 없어 타운 포탈로 돌아갈 수 없습니다.', state };
      if (s.phase !== 'DUNGEON' || run.floor !== 0 || run.victory || run.defeated) return { ok: false, reason: '타운 포탈 재입장은 던전 귀환 대기 중인 원정에서만 가능합니다.', state };
      if (!g.portalBelt || !g.portalBelt.portal || String(run.id) !== String(g.portalBelt.portal.dungeonId)) return { ok: false, reason: '다른 원정의 타운 포탈입니다.', state };
      const turn = g.expeditionClock;
      const res = TB.reenterDungeon(g.portalBelt, { portalId: intent.portalId || undefined, turn });
      if (!res.ok) { s.rpg.guild = g; return { ok: false, reason: res.reason === 'portal_expired' ? '타운 포탈이 만료되었습니다.' : '타운 포탈로 다시 들어갈 수 없습니다.', state }; }
      g.portalBelt = res.state; s.rpg.guild = g;
      const dest = res.destination;
      if (run) { run.floor = dest.floor; run.field = null; run.killed = 0; run.kills = {}; run.killedIds = []; run.floorCleared = false; run.bossDefeated = false; run.victory = false; run.defeated = false; }
      const cfg = Dungeon.floorConfig(dest.floor);
      pushLedger(s, '[타운 포탈] 생성 지점 복귀 — ' + dest.floor + '층 ' + cfg.name, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'portal' }); effects.push({ type: 'TOAST', text: '타운 포탈 복귀 — ' + dest.floor + '층 ' + cfg.name });
      effects.push({ type: 'DUNGEON_DESCEND_RESULT', floor: dest.floor, name: cfg.name });
      break;
    }
    case 'GUILD_DIFFICULTY_SET': {
      const g = guildOf(s);
      g.difficultySelected = String(intent.difficulty);
      s.rpg.guild = g;
      const p = Dungeon.MUSE.DifficultyModes.DIFFICULTY_PROFILES[g.difficultySelected];
      pushLedger(s, '[난이도] ' + p.label + ' 선택 — 적 체력 ×' + p.hpMultiplier + ' · 공격 ×' + p.atkMultiplier, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'tap' }); effects.push({ type: 'TOAST', text: '난이도 — ' + p.label + ' (적 체력 ×' + p.hpMultiplier + ' · 공격 ×' + p.atkMultiplier + ')' });
      break;
    }
    case 'GUILD_CUBE_TRANSMUTE': {
      const g = guildOf(s);
      const HC = Dungeon.MUSE.HoradricCube;
      const cubeState = { inventory: { ...((g.cube && g.cube.inventory) || {}) }, silver: Math.max(0, Number.isFinite(s.silver) ? s.silver : 0), ledger: (g.cube && g.cube.ledger) || {} };
      const seq = (Number(g.seq4 && g.seq4.tx) || 0) + 1;
      const txId = intent.txId ? String(intent.txId) : 'cube-' + seq;
      const crng = createRng(hashIntentId('cube|' + txId + '|' + s.seed));
      const res = HC.transmute(cubeState, { txId, ingredients: intent.ingredients, equipment: intent.equipment }, crng);
      if (!res.ok) { s.rpg.guild = g; const reason = { insufficient_materials: '재료가 부족합니다.', insufficient_silver: '은화가 부족합니다.', unknown_recipe: '알 수 없는 조합입니다.', max_grade: '최고 등급은 더 조합할 수 없습니다.', invalid_input: '잘못된 조합 요청입니다.', tx_conflict: '거래 ID가 충돌했습니다.' }[res.error] || '조합할 수 없습니다.'; return { ok: false, reason, state }; }
      if (res.save) {
        s.silver = res.state.silver;
        g.cube = { inventory: res.save.inventory, silver: res.save.silver, ledger: res.save.ledger };
      }
      g.seq4 = { ...(g.seq4 || {}), tx: seq };
      s.rpg.guild = g;
      const prodTxt = Object.entries(res.produced || {}).map(([k, n]) => k + ' ×' + n).join(', ') || '장비 재연성';
      const label = '호라드릭 큐브 — ' + prodTxt + (res.silverCost ? ' · −' + res.silverCost + ' 은화' : '') + (res.duplicate ? ' (재생)' : '');
      pushLedger(s, '[큐브] ' + label, { kind: 'dungeon', net: -res.silverCost });
      effects.push({ type: 'SFX', id: 'seal' }); effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'GUILD_ADVANCE': {
      const g = guildOf(s);
      const CA = Dungeon.MUSE.ClassAdvancement;
      const ad = GuildModules.syncAdvancement(g, s);
      const res = CA.advanceClass({ classId: ad.classId, level: ad.level, branchId: ad.branchId, awakened: ad.awakened }, String(intent.branchId || ''));
      if (!res.ok) { s.rpg.guild = g; const reason = { level_too_low: 'Lv.' + CA.ADVANCEMENT_LEVEL + ' 이상에서 전직할 수 있습니다.', already_advanced: '이미 전직했습니다.', unknown_branch: '없는 전직 분기입니다.', branch_class_mismatch: '이 직업의 분기가 아닙니다.' }[res.reason] || '전직할 수 없습니다.'; return { ok: false, reason, state }; }
      g.advancement = { classId: ad.classId, level: ad.level, branchId: res.state.branchId, awakened: false, awakeningId: null };
      s.rpg.guild = g;
      const label = '1차 전직 — ' + res.branch.name + ' · 패시브 ' + res.passive.name;
      pushLedger(s, '[전직] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' }); effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'GUILD_AWAKEN': {
      const g = guildOf(s);
      const CA = Dungeon.MUSE.ClassAdvancement;
      const ad = GuildModules.syncAdvancement(g, s);
      const res = CA.awakenClass({ classId: ad.classId, level: ad.level, branchId: ad.branchId, awakened: ad.awakened });
      if (!res.ok) { s.rpg.guild = g; const reason = { level_too_low: 'Lv.' + CA.AWAKENING_LEVEL + ' 이상에서 각성할 수 있습니다.', not_advanced: '먼저 Lv.' + CA.ADVANCEMENT_LEVEL + '에서 1차 전직을 하세요.', already_awakened: '이미 각성했습니다.' }[res.reason] || '각성할 수 없습니다.'; return { ok: false, reason, state }; }
      g.advancement = { classId: ad.classId, level: ad.level, branchId: res.state.branchId, awakened: true, awakeningId: res.awakening.id };
      s.rpg.guild = g;
      const label = '최종 각성 — ' + res.awakening.title + ' · 궁극기 ' + res.ultimate.name + ' 해금';
      pushLedger(s, '[각성] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'victory' }); effects.push({ type: 'TOAST', text: label });
      break;
    }
    /* ══════════ Batch 6 — 《다크 솔트 1》 완전체 ══════════ */
    case 'B6_TAVERN_DICE': {
      const gg = guildOf(s);
      const B6 = GuildModules.Batch6;
      const bet = Number(intent.bet);
      if (!Number.isFinite(bet) || bet <= 0) return { ok: false, reason: '베팅액을 확인하세요.', state };
      if (s.silver < bet) return { ok: false, reason: '은화가 부족합니다.', state };
      const gameId = 'dice:' + int(gg.b6.seq.tavern, 0) + ':' + gg.b6.tavern.processedIds.length;
      const drng = createRng(hashIntentId('tavern|' + gameId + '|' + (s.rngState || 0)));
      const res = B6.b6TavernDice(gg, s.silver, bet, drng, { gameId, dayKey: 'turn' + s.turn });
      if (!res.ok) return { ok: false, reason: '주사위 대결을 할 수 없습니다 (' + (res.reason || '') + ').', state };
      gg.b6.seq.tavern = int(gg.b6.seq.tavern, 0) + 1;
      s.silver = res.state.silver;
      s.rpg.guild = gg;
      const outTxt = res.outcome === 'win' ? '승리!' : res.outcome === 'lose' ? '패배' : '무승부';
      const label = '선술집 주사위 — ' + outTxt + ' (나 ' + res.playerDice.join('+') + '=' + res.playerSum + ' vs 여관 ' + res.houseDice.join('+') + '=' + res.houseSum + ') · ' + (res.net >= 0 ? '+' : '') + Math.round(res.net * 100) / 100 + ' 은화 · 연승 ' + res.winStreakBefore + '배→' + B6.TavernMod.streakMultiplier(res.winStreak) + '배';
      pushLedger(s, '[선술집] ' + label, { kind: 'dungeon', net: Math.round(res.net) });
      effects.push({ type: 'SFX', id: res.outcome === 'win' ? 'coin' : 'tap' });
      effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'B6_TAVERN_GACHA': {
      const gg = guildOf(s);
      const B6 = GuildModules.Batch6;
      const pullId = 'gacha:' + int(gg.b6.seq.tavern, 0) + ':' + gg.b6.tavern.processedIds.length;
      const grng = createRng(hashIntentId('tavern|' + pullId + '|' + (s.rngState || 0)));
      const res = B6.b6TavernGacha(gg, s.silver, grng, { pullId, dayKey: 'turn' + s.turn });
      if (!res.ok) return { ok: false, reason: res.reason === 'insufficient_silver' ? '은화 80 이상이 필요합니다.' : res.reason === 'daily_limit' ? '오늘 뽑기 10회를 모두 썼습니다.' : '뽑기를 할 수 없습니다.', state };
      gg.b6.seq.tavern = int(gg.b6.seq.tavern, 0) + 1;
      s.silver = res.state.silver;
      s.rpg.guild = gg;
      const gLabel = { common: '일반', fine: '정교', rare: '희귀', relic: '유물' }[res.grade] || res.grade;
      const sLabel = { weapon: '무기', armor: '갑옷', wagon: '수레', relic: '유물' }[res.slot] || res.slot;
      const label = '선술집 미확인 장비 뽑기 — ' + gLabel + ' ' + sLabel + (res.pityTriggered ? ' (천장 확정!)' : '') + ' · −80 은화';
      pushLedger(s, '[선술집] ' + label, { kind: 'dungeon', net: -80 });
      effects.push({ type: 'SFX', id: res.grade === 'relic' ? 'seal' : 'coin' });
      effects.push({ type: 'TOAST', text: label });
      effects.push({ type: 'B6_GACHA', grade: res.grade, slot: res.slot });
      break;
    }
    case 'B6_STORY_ACCEPT': {
      const gg = guildOf(s);
      const B6 = GuildModules.Batch6;
      const st = Object.assign({}, gg.b6.story, { silver: s.silver });
      gg.b6.story = st;
      const res = B6.b6StoryAccept(gg, String(intent.questId || ''));
      s.rpg.guild = gg;
      if (!res.ok) {
        const rsn = { unknown_quest: '없는 퀘스트입니다.', already_active: '이미 수락한 퀘스트입니다.', already_completed: '이미 완료한 퀘스트입니다.', prerequisite_incomplete: '이전 스토리 퀘스트를 먼저 완료하세요.' }[res.error] || '수락할 수 없습니다.';
        return { ok: false, reason: rsn, state };
      }
      pushLedger(s, '[스토리] ' + res.quest.title + ' 수락 — ' + (res.dialogue || ''), { kind: 'quest', net: 0 });
      effects.push({ type: 'TOAST', text: '스토리 퀘스트 수락 — ' + res.quest.title + ' · “' + String(res.dialogue || '').slice(0, 60) + '”' });
      break;
    }
    case 'B6_STORY_COMPLETE': {
      const gg = guildOf(s);
      const B6 = GuildModules.Batch6;
      gg.b6.story.silver = s.silver;
      const res = B6.b6StoryComplete(gg, String(intent.questId || ''), s, null);
      s.rpg.guild = gg;
      if (!res.ok) {
        const rsn = { unknown_quest: '없는 퀘스트입니다.', not_active: '수락한 퀘스트만 완료할 수 있습니다.', objective_incomplete: '목표를 아직 달성하지 못했습니다.' }[res.error] || '완료할 수 없습니다.';
        return { ok: false, reason: rsn, state };
      }
      if (res.duplicate) { effects.push({ type: 'TOAST', text: '이미 완료한 퀘스트입니다.' }); break; }
      const rw = res.reward;
      if (rw.silver) { s.silver += rw.silver; gg.b6.story.silver = s.silver; }
      gg.b6.story.silver = s.silver;
      s.rpg.guild = gg;
      // 스토리 퀘스트 완료 → 스킬 트리 포인트 + 웨이포인트 해금 근거 등록
      if (rw.skillPoints) { const st = GuildModules.Batch6.b6SkillTreeSync(gg, s); if (st) { const gr = GuildModules.Batch6.SkillTreeMod.grantSkillPoints(st, { opId: 'story:' + res.quest.id, points: Math.min(100, rw.skillPoints), source: 'quest' }); if (gr.ok) gg.b6.skillTree = gr.state; } }
      if (rw.skillPoints) GuildModules.Batch6.b6JourneyPush(gg, 'waypointDiscoveries', { recordId: 'storywp:' + res.quest.id, waypointId: 'act1_cold_plains', act: 1 });
      if (s.phase === 'DUNGEON' && s.rpg.dungeon.activeRun && s.rpg.dungeon.activeRun.floor === 0) s.rpg.guild = gg;
      else s.rpg.guild = gg;
      const rwTxt = [rw.skillPoints ? '스킬 포인트 +' + rw.skillPoints : '', rw.statPoints ? '스탯 포인트 +' + rw.statPoints : '', rw.silver ? '은화 +' + fSilver(rw.silver) : '', rw.unlockZone ? '구역 해금 ' + rw.unlockZone : ''].filter(Boolean).join(' · ');
      pushLedger(s, '[스토리] ' + res.quest.title + ' 완료 — ' + rwTxt, { kind: 'quest', net: rw.silver || 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '스토리 완료 — ' + res.quest.title + ' · ' + rwTxt });
      break;
    }
    case 'B6_RUNEWORD_INSERT': {
      const dg = ensureDungeon(s);
      const gg = guildOf(s);
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      const gear = inst ? Dungeon.gearOfInstance(inst) : null;
      if (!inst || !gear) { s.rpg.guild = gg; return { ok: false, reason: '보유하지 않은 장비입니다.', state }; }
      const runes = Array.isArray(intent.runes) ? intent.runes.map(String) : [];
      const rrng = createRng(hashIntentId('rw|' + inst.uid + '|' + runes.join('>') + '|' + gg.b6.seq.tx));
      const res = GuildModules.Batch6.b6RuneWordInsert(gg, inst, gear, runes, rrng);
      s.rpg.guild = gg;
      if (!res.ok) {
        const rsn = { rarity_blocked: '일반·상급 장비에만 룬워드를 새길 수 있습니다.', socket_count_out_of_range: '이 장비는 룬워드 소켓(2~4)을 지원하지 않습니다.', socket_overflow: '소켓보다 룬이 많습니다.', incomplete_sockets: '소켓을 전부 채워야 룬워드가 발동합니다.', already_socketed: '이미 룬이 박혀 있습니다.', duplicate_source: '이미 순서형 룬워드가 발동 중입니다.', part_mismatch: '이 룬워드는 다른 부위용입니다.', order_mismatch: '룬 순서가 룬워드와 다릅니다.', no_runeword_match: '일치하는 룬워드가 없습니다.', insufficient_runes: '룬이 부족합니다.', unknown_rune: '알 수 없는 룬입니다.', invalid_part: '이 부위에는 룬워드를 새길 수 없습니다.' }[res.reason] || '룬워드를 새길 수 없습니다.';
        return { ok: false, reason: rsn, state };
      }
      const wd = GuildModules.Batch6.RuneWordMod.RUNE_WORD_BY_ID[res.runewordId];
      const label = gear.name + ' 순서형 룬워드 — ' + runes.join(' → ') + ' → ' + (wd ? wd.name : res.runewordId);
      pushLedger(s, '[제작] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'B6_RUNEWORD_RESET': {
      const dg = ensureDungeon(s);
      const gg = guildOf(s);
      const inst = Dungeon.findInstance(dg, String(intent.uid || ''));
      const gear = inst ? Dungeon.gearOfInstance(inst) : null;
      if (!inst || !gear) { s.rpg.guild = gg; return { ok: false, reason: '보유하지 않은 장비입니다.', state }; }
      const res = GuildModules.Batch6.b6RuneWordReset(gg, inst, gear);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'nothing_to_reset' ? '회수할 룬이 없습니다.' : '룬을 회수할 수 없습니다.', state };
      const label = gear.name + ' 순서형 룬워드 초기화 — 룬 ' + res.returnedRunes.join(', ');
      pushLedger(s, '[제작] ' + label, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'paper' });
      effects.push({ type: 'TOAST', text: label });
      break;
    }
    case 'B6_COW_UNLOCK': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6CowUnlock(gg);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'already_unlocked' ? '이미 열린 비밀 목장입니다.' : res.reason === 'missing_items' ? '성물 3종(소금 종·달빛 뿔·심연 발굽)이 각 1개 필요합니다.' : '열 수 없습니다.', state };
      pushLedger(s, '[비밀] 비밀 심연 목장이 열렸다', { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'portal' });
      effects.push({ type: 'TOAST', text: '비밀 심연 목장 해금 — 성물 3종 소모' });
      break;
    }
    case 'B6_UBER_UNLOCK': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6UberUnlock(gg);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'already_unlocked' ? '이미 열린 우버 트라이얼입니다.' : res.reason === 'missing_items' ? '열쇠 3종(공포·증오·파멸)이 각 1개 필요합니다.' : '열 수 없습니다.', state };
      pushLedger(s, '[비밀] 우버 3보스 트라이얼이 열렸다', { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'portal' });
      effects.push({ type: 'TOAST', text: '우버 트라이얼 해금 — 열쇠 3종 소모' });
      break;
    }
    case 'B6_UBER_FIGHT': {
      const gg = guildOf(s);
      const B6 = GuildModules.Batch6;
      const boss = B6.SecretCowMod.getUberBoss(String(intent.bossId || 'uber_salt_warden'));
      if (!boss) { s.rpg.guild = gg; return { ok: false, reason: '없는 우버 보스입니다.', state }; }
      const n = int(gg.b6.seq.uber, 0) + 1;
      const killId = 'uber:' + boss.id + ':' + s.seed + ':' + n;
      gg.b6.seq.uber = n;
      const ur = createRng(hashIntentId('uber|' + killId + '|' + (s.rngState || 0)));
      const res = B6.b6UberKill(gg, boss.id, ur, killId);
      if (!res.ok) { s.rpg.guild = gg; return { ok: false, reason: res.reason === 'trial_locked' ? '우버 트라이얼이 잠겨 있습니다.' : '우버 보스 처치를 기록할 수 없습니다.', state }; }
      s.rpg.guild = gg;
      if (res.rewarded && res.charm) {
        const cTxt = boss.charmName + ' (올스킬 +' + res.charm.skillBonus + ' · 모든 저항 +' + res.charm.allResist + ')';
        pushLedger(s, '[우버] ' + boss.name + ' 격파 — ' + cTxt, { kind: 'dungeon', net: 0 });
        effects.push({ type: 'SFX', id: 'seal' });
        effects.push({ type: 'TOAST', text: boss.name + ' 격파! — ' + cTxt });
      } else {
        effects.push({ type: 'TOAST', text: boss.name + ' 격파 — 이미 참을 보유 중' + (res.trial && res.trial.torchGranted ? ' · 지옥불 횃불 획득!' : '') });
      }
      if (res.trial && res.trial.torchGranted) {
        pushLedger(s, '[우버] 3보스 완료 — 지옥불 횃불 획득', { kind: 'dungeon', net: 0 });
        effects.push({ type: 'SFX', id: 'victory' });
        effects.push({ type: 'TOAST', text: '우버 3보스 완료 — 지옥불 횃불 지급!' });
      }
      break;
    }
    case 'B6_CHARM_PLACE': case 'B6_CHARM_REMOVE': case 'B6_CHARM_DISCARD': {
      const gg = guildOf(s);
      const B6 = GuildModules.Batch6;
      const id = String(intent.instanceId || '');
      const res = intent.type === 'B6_CHARM_PLACE' ? B6.b6CharmPlace(gg, id) : intent.type === 'B6_CHARM_REMOVE' ? B6.b6CharmRemove(gg, id) : B6.b6CharmDiscard(gg, id);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'bag_full' ? '부적 가방(40칸)이 가득 찼습니다.' : res.reason === 'duplicate_charm_placed' ? '같은 부적은 이미 배치돼 있습니다.' : res.reason === 'already_placed' ? '이미 배치된 부적입니다.' : res.reason === 'not_placed' ? '배치되지 않은 부적입니다.' : '부적을 변경할 수 없습니다.', state };
      effects.push({ type: 'SFX', id: 'paper' });
      effects.push({ type: 'TOAST', text: intent.type === 'B6_CHARM_PLACE' ? '부적 배치 — ' + (res.charm && res.charm.name || id) : intent.type === 'B6_CHARM_REMOVE' ? '부적 회수 — ' + (res.charm && res.charm.name || id) : '부적 폐기' });
      break;
    }
    case 'B6_CRAFT_RECIPE': {
      const gg = guildOf(s);
      const B6 = GuildModules.Batch6;
      const crng = createRng(hashIntentId('craft|' + String(intent.recipeId || '') + '|' + gg.b6.seq.craft + '|' + (s.rngState || 0)));
      const res = B6.b6CraftRecipe(gg, String(intent.recipeId || ''), crng);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'missing_material' ? '재료가 부족합니다 — ' + (res.missing || []).join(', ') : '제작할 수 없습니다.', state };
      const st = B6.CraftedMod.summarizeCraftedStats(res.result);
      const statTxt = st ? Object.entries(st.stats).map(([k, v]) => k + ' +' + v).join(' · ') : '';
      pushLedger(s, '[크래프트] ' + String(intent.recipeId) + ' 제작 — ' + statTxt, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '크래프트 완성 — ' + (String(intent.recipeId)) + (statTxt ? ' · ' + statTxt : '') });
      break;
    }
    case 'B6_CRAFT_DISPOSE': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6CraftDispose(gg, String(intent.instanceId || ''));
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: '처분할 수 없습니다.', state };
      effects.push({ type: 'TOAST', text: '크래프트 장비 처분 완료' });
      break;
    }
    case 'B6_WAYPOINT_UNLOCK': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6WaypointUnlock(gg, s.silver, String(intent.waypointId || ''), String(intent.basisId || ''));
      s.rpg.guild = gg;
      if (!res.ok) {
        const rsn = { unknown_waypoint: '없는 웨이포인트입니다.', already_unlocked: '이미 해금한 웨이포인트입니다.', act_locked: '이전 액트 보스를 먼저 격파하세요.', insufficient_silver: '은화가 부족합니다.', missing_basis: '해금 근거가 필요합니다.', unrelated_basis: '이 웨이포인트의 해금 근거가 아닙니다.' }[res.reason] || '해금할 수 없습니다.';
        return { ok: false, reason: rsn, state };
      }
      s.silver -= res.charged;
      pushLedger(s, '[웨이포인트] 해금 — ' + res.waypointId + ' (−' + res.charged + ' 은화)', { kind: 'dungeon', net: -res.charged });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '웨이포인트 해금 — ' + res.waypointId });
      break;
    }
    case 'B6_WAYPOINT_TRAVEL': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6WaypointTravel(gg, s.silver, String(intent.waypointId || ''), intent.moveId ? String(intent.moveId) : null);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'already_there' ? '이미 그곳에 있습니다.' : res.reason === 'insufficient_silver' ? '이동 비용이 부족합니다.' : res.reason === 'waypoint_locked' ? '해금되지 않은 웨이포인트입니다.' : '이동할 수 없습니다.', state };
      if (res.charged) s.silver -= res.charged;
      effects.push({ type: 'SFX', id: 'portal' });
      effects.push({ type: 'TOAST', text: '웨이포인트 이동 — ' + res.waypointId });
      break;
    }
    case 'B6_WAYPOINT_RELIC': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6WaypointRelic(gg, String(intent.relicId || ''));
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'already_assembled' ? '이미 조합한 유물입니다.' : res.reason === 'missing_parts' ? '부품이 부족합니다.' : '유물을 조합할 수 없습니다.', state };
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '관문 유물 조합 — ' + res.relicId });
      break;
    }
    case 'B6_RECOVER_CORPSE': {
      const dg = ensureDungeon(s);
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6RecoverCorpse(gg, s, dg.activeRun);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'corpse_not_here' ? '이 필드에 회수할 시체가 없습니다.' : '회수할 시체가 없습니다.', state };
      const rw = res.reward || {};
      if (rw.silver) s.silver = Math.round((s.silver + rw.silver) * 100) / 100;
      dg.activeRun.loot.silver += rw.silver || 0;
      pushLedger(s, '[시체 회수] 은화 +' + fSilver(rw.silver || 0) + ' 회수', { kind: 'dungeon', net: rw.silver || 0 });
      effects.push({ type: 'SFX', id: 'coin' });
      effects.push({ type: 'TOAST', text: '시체 회수 — 은화 +' + fSilver(rw.silver || 0) + ' 되찾음' });
      break;
    }
    case 'B6_SKILL_INVEST': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6SkillInvest(gg, s, String(intent.skillId || ''));
      s.rpg.guild = gg;
      if (!res.ok) {
        const rsn = { unknown_skill: '없는 스킬입니다.', wrong_class: '다른 직업 스킬입니다.', level_too_low: '레벨이 부족합니다.', missing_prerequisite: '선행 스킬이 필요합니다.', max_rank: '최대 랭크입니다.', not_enough_points: '남은 스킬 포인트가 없습니다.' }[res.reason] || '스킬에 투자할 수 없습니다.';
        return { ok: false, reason: rsn, state };
      }
      effects.push({ type: 'SFX', id: 'paper' });
      effects.push({ type: 'TOAST', text: '스킬 트리 투자 — ' + String(intent.skillId) + ' → 랭크 ' + res.rank });
      break;
    }
    case 'B6_SKILL_RESPEC': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6SkillRespec(gg, s);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'not_enough_silver' ? '은화가 부족합니다.' : '스킬을 초기화할 수 없습니다.', state };
      if (res.costCents) s.silver = GuildModules.Batch6.subtractSilverCents(s.silver, res.costCents);
      effects.push({ type: 'SFX', id: 'paper' });
      effects.push({ type: 'TOAST', text: '스킬 초기화 — 포인트 ' + res.refundedPoints + ' 환급' + (res.costCents ? ' · −' + (res.costCents / 100) + ' 은화' : '') });
      break;
    }
    case 'B6_LOOT_TAKE': {
      const dg = ensureDungeon(s);
      const gg = guildOf(s);
      const dropId = String(intent.dropId || '');
      const res = GuildModules.Batch6.b6LootTake(gg, dropId, String(intent.method || 'manual_pickup'));
      s.rpg.guild = gg;
      // #659 — 이미 소비된 dropId(duplicate)는 지급하지 않는다. box fallback으로 재지급하지 않는다.
      if (!res.ok) return { ok: false, reason: res.reason === 'already_consumed' ? '이미 획득한 드롭입니다.' : '드롭을 획득할 수 없습니다.', state };
      if (res.duplicate) return { ok: false, reason: '이미 획득한 드롭입니다.', state };
      const d = res.entry;
      let got = '';
      if (d && d.kind === 'rune') {
        const rid = GuildModules.Batch6.LOOT_RUNE_TIER ? GuildModules.Batch6.LOOT_RUNE_TIER[d.detail] : null;
        const rune = Dungeon.MUSE.EnchantRunewords.getRune(rid || 'ember');
        if (rune) { const inv = { ...(gg.runes.inventory || {}) }; inv[rune.id] = Math.min(9999, (inv[rune.id] || 0) + 1); gg.runes.inventory = inv; s.rpg.guild = gg; got = '룬 ' + rune.name; }
      } else if (d && d.kind === 'gem') {
        const gemId = Dungeon.GEM_IDS.includes(d.detail) ? d.detail : 'ruby';
        dg.gems[gemId] = Math.max(0, Math.floor(Number(dg.gems[gemId]) || 0)) + 1; got = '보석 ' + gemId;
      } else if (d && d.kind === 'charm') {
        got = (d.detail || 'small') + ' 부적';
      } else if (d && d.kind === 'potion') {
        dg.potions = Math.max(0, Math.floor(Number(dg.potions) || 0)) + 1; got = '물약';
      } else if (d) {
        const slotMap = { weapon: 'weapon', armor: 'armor', shield: 'armor', helm: 'helmet', gloves: 'gloves', boots: 'boots', belt: 'boots', amulet: 'ring', ring: 'ring' };
        const slot = slotMap[d.kind] || 'weapon';
        const grade = d.grade === 'rare' || d.grade === 'set' || d.grade === 'unique' ? 'rare' : 'common';
        const pool = Dungeon.DUNGEON_GEAR.filter((it) => it.slot === slot && it.grade === grade) || [];
        const pick = pool.length ? pool[(int(dg.seq, 0) + int(gg.b6.seq.tx, 0)) % pool.length] : null;
        if (pick && (dg.inventory || []).length < 24) {
          dg.seq = Math.max(0, Math.floor(Number(dg.seq) || 0)) + 1;
          const uid = 'tc' + dg.seq;
          dg.inventory.push({ uid, itemId: pick.id, lv: 0 });
          got = pick.name + ' (' + (d.grade || 'normal') + ')';
        } else if (pick) { got = pick.name + ' — 가방이 가득 차 분해 +' + (Dungeon.salvageValue(pick).silver || 0) + ' 은화'; s.silver += Dungeon.salvageValue(pick).silver || 0; }
      }
      effects.push({ type: 'SFX', id: 'coin' });
      effects.push({ type: 'TOAST', text: '전리품 획득 — ' + (got || dropId) });
      break;
    }
    case 'B6_MAP_EVENT_OPEN': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6MapEventOpen(gg, String(intent.eventId || ''), int(intent.nowMs, 0));
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'time_expired' ? '상자가 사라졌습니다.' : '열 수 없습니다.', state };
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: res.duplicate ? '이미 열린 상자입니다.' : res.curse ? '저주받은 궤짝 개봉 — 웨이브를 막아내세요!' : '황금 보물상자 개봉!' });
      break;
    }
    case 'B6_MAP_EVENT_SETTLE': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6MapEventSettle(gg, String(intent.eventId || ''));
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'not_completed' ? '아직 완료되지 않은 이벤트입니다.' : res.reason === 'already_claimed' ? '이미 정산된 이벤트입니다.' : '정산할 수 없습니다.', state };
      if (res.silverGranted) { s.silver += res.silverGranted; if (s.rpg.dungeon.activeRun) s.rpg.dungeon.activeRun.loot.silver += res.silverGranted; }
      if (res.equipmentGranted && res.equipmentGranted.tier) {
        const dg = ensureDungeon(s);
        const tier = res.equipmentGranted.tier;
        const slotPool = { rare: 'rare', epic: 'rare', legendary: 'legendary' }[tier] || 'rare';
        const pool = Dungeon.DUNGEON_GEAR.filter((it) => it.grade === slotPool);
        const pick = pool[int(dg.seq) % pool.length];
        dg.seq = Math.max(0, Math.floor(Number(dg.seq) || 0)) + 1;
        if (pick && (dg.inventory || []).length < 24) dg.inventory.push({ uid: 'me' + dg.seq, itemId: pick.id, lv: 0 });
      }
      pushLedger(s, '[필드 이벤트] 정산 — 은화 +' + fSilver(res.silverGranted || 0), { kind: 'dungeon', net: res.silverGranted || 0 });
      effects.push({ type: 'SFX', id: 'coin' });
      effects.push({ type: 'TOAST', text: '이벤트 정산 — 은화 +' + fSilver(res.silverGranted || 0) + (res.equipmentGranted ? ' · 장비 1점' : '') });
      break;
    }
    case 'B6_JOURNEY_CLAIM': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6JourneyClaim(gg, String(intent.milestoneId || ''));
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'milestone_not_reached' ? '아직 달성하지 못한 마일스톤입니다.' : '청구할 수 없습니다.', state };
      if (res.duplicate) { effects.push({ type: 'TOAST', text: '이미 청구한 마일스톤입니다.' }); break; }
      const g0 = res.grants && res.grants[0];
      if (g0 && g0.reward && g0.reward.silver) { s.silver += g0.reward.silver; gg.b6.journeySource ? null : null; }
      pushLedger(s, '[모험 일지] ' + (g0 ? g0.title : String(intent.milestoneId)) + ' 달성 — 은화 +' + fSilver(g0 && g0.reward ? g0.reward.silver : 0), { kind: 'quest', net: g0 && g0.reward ? g0.reward.silver : 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '모험 일지 마일스톤 — ' + (g0 ? g0.title : String(intent.milestoneId)) + (g0 ? ' · 은화 +' + fSilver(g0.reward.silver) : '') });
      break;
    }
    case 'B6_SU_EQUIP': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6SuEquip(gg, String(intent.id || ''));
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'not_owned' ? '보유하지 않은 세트/유니크입니다.' : '장착할 수 없습니다.', state };
      effects.push({ type: 'SFX', id: 'paper' });
      effects.push({ type: 'TOAST', text: '세트/유니크 장착 — ' + String(intent.id) });
      break;
    }
    case 'B6_SU_UNEQUIP': {
      const gg = guildOf(s);
      GuildModules.Batch6.b6SuUnequip(gg, String(intent.slot || ''));
      s.rpg.guild = gg;
      effects.push({ type: 'TOAST', text: '세트/유니크 해제 — ' + String(intent.slot || '') });
      break;
    }
    case 'B6_ENCOUNTER_RESOLVE': {
      const gg = guildOf(s);
      const ps = Dungeon.playerStats(s);
      const res = GuildModules.Batch6.b6ResolveEncounter(gg, String(intent.choiceId || ''), rng, { silver: s.silver, hp: ps.maxHp, maxHp: ps.maxHp });
      s.rpg.guild = gg;
      if (!res.ok) {
        const rsn = { insufficient_silver: '은화가 부족합니다.', already_claimed: '이미 해결한 인카운터입니다.', unknown_choice: '없는 선택지입니다.', invalid_rng: '선택지를 처리할 수 없습니다.' }[res.reason] || '선택지를 고를 수 없습니다.';
        return { ok: false, reason: rsn, state };
      }
      const o = res.outcome;
      if (o.silverDelta) { s.silver = Math.max(0, s.silver + o.silverDelta); }
      pushLedger(s, '[인카운터] ' + o.message, { kind: 'dungeon', net: o.silverDelta || 0 });
      effects.push({ type: 'SFX', id: o.success ? 'seal' : 'tap' });
      effects.push({ type: 'TOAST', text: (o.success ? '✔ ' : '✘ ') + o.message + (o.silverDelta ? ' (' + (o.silverDelta > 0 ? '+' : '') + o.silverDelta + ' 은화)' : '') });
      break;
    }
    case 'B6_WORLDBOSS_CLAIM': {
      const gg = guildOf(s);
      const wrng = createRng(hashIntentId('wbclaim|' + (gg.b6.worldBoss.current ? gg.b6.worldBoss.current.eventId : '') + '|' + (s.rngState || 0)));
      const res = GuildModules.Batch6.b6WorldBossClaim(gg, wrng);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'already_claimed' ? '이미 수령한 방어 보상입니다.' : res.reason === 'not_resolved' ? '아직 침공이 끝나지 않았습니다.' : res.reason === 'insufficient_contribution' ? '기여도가 부족합니다.' : '받을 보상이 없습니다.', state };
      if (res.reward && res.reward.silver) { s.silver += res.reward.silver; noteSilverEarned(s, res.reward.silver); }
      pushLedger(s, '[월드 보스] 방어 보상 — ' + res.reward.tierId + ' 등급 · 은화 +' + fSilver(res.reward.silver), { kind: 'dungeon', net: res.reward.silver });
      effects.push({ type: 'SFX', id: 'victory' });
      effects.push({ type: 'TOAST', text: '월드 보스 방어 보상 — ' + res.reward.tierId + ' · 은화 +' + fSilver(res.reward.silver) + (res.reward.itemTier ? ' · 장비 등급 ' + res.reward.itemTier : '') });
      break;
    }
    case 'B6_NEMESIS_CLAIM': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6NemesisClaim(gg, String(intent.rewardId || ''));
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'already_claimed' ? '이미 수령한 복수 보상입니다.' : '받을 복수 보상이 없습니다.', state };
      if (res.claimed) {
        if (res.reward && res.reward.silver) { s.silver += res.reward.silver; noteSilverEarned(s, res.reward.silver); }
        pushLedger(s, '[네메시스] 복수 보상 — 은화 +' + fSilver(res.reward ? res.reward.silver : 0), { kind: 'dungeon', net: res.reward ? res.reward.silver : 0 });
        effects.push({ type: 'SFX', id: 'coin' });
        effects.push({ type: 'TOAST', text: '네메시스 복수 보상 수령 — 은화 +' + fSilver(res.reward ? res.reward.silver : 0) });
      }
      break;
    }
    case 'B6_HARDCORE_START': {
      const gg = guildOf(s);
      const rpg = s.rpg;
      const cls = Dungeon.heroClassOf(s);
      const runId = 'hc:' + s.seed + ':' + int(gg.expeditionClock, 0) + ':' + int(s.turn, 1);
      const res = GuildModules.Batch6.b6HardcoreStart(gg, { runId, name: (rpg.heroName || '아셀'), classId: cls });
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'already_active' ? '이미 진행 중인 하드코어 런이 있습니다.' : '시작할 수 없습니다.', state };
      pushLedger(s, '[하드코어] 1목숨 런 시작 — ' + runId, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '하드코어 1목숨 시작 — 죽으면 명예의 전당에 오릅니다' });
      break;
    }
    case 'B6_HARDCORE_ABANDON': {
      const gg = guildOf(s);
      GuildModules.Batch6.b6HardcoreAbandon(gg);
      s.rpg.guild = gg;
      effects.push({ type: 'TOAST', text: '하드코어 런을 포기했습니다.' });
      break;
    }
    case 'B6_HARDCORE_FINALIZE': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6HardcoreFinalize(gg, createRng(hashIntentId('hcf|' + (gg.b6.hardcore.active ? gg.b6.hardcore.active.runId : ''))));
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: res.reason === 'run_not_finished' ? '아직 살아 있는 런입니다.' : '확정할 수 없습니다.', state };
      effects.push({ type: 'TOAST', text: '하드코어 확정 — ' + res.receipt.epithet });
      break;
    }
    case 'B6_TUTORIAL_SKIP': {
      const gg = guildOf(s);
      GuildModules.Batch6.b6TutorialSet(gg, { skipped: true, step: 0 });
      s.rpg.guild = gg;
      effects.push({ type: 'TOAST', text: '튜토리얼을 건너뛰었습니다 — ☰ 설정에서 다시 볼 수 있습니다.' });
      break;
    }
    case 'B6_GODDESS_TALK': {
      const gg = guildOf(s);
      const B6 = GuildModules.Batch6;
      const dk = 'turn' + s.turn;
      B6.b6TutorialSet(gg, { talked: true });
      const gear = B6.b6GrantNoviceGear(s, gg);
      const step = B6.b6TutorialStep(gg);
      let line = '';
      if (step === 1) line = '초코 여신: “어서 오세요, 수습 모험가님 ✨ 장비 가방에 초보 장비를 넣어 두었어요. [장비]에서 바로 착용해 보세요!”' + (gear.added ? ' (초보 장비 ' + gear.added + '점 지급)' : '');
      else if (step === 2) line = '초코 여신: “착용 완료! 이제 서쪽 성문으로 나가 ‘피의 황야’로 떠나 봐요 ✨ 아래 퀘스트 칩을 누르면 제가 길을 안내해 드릴게요!”';
      else if (step === 3) line = '초코 여신: “좋아요! 첫 적을 처치해 보세요. 제 축복이 함께합니다 ✨”';
      else {
        const bl = B6.b6GoddessBless(gg, dk);
        const bt = bl.buff === 'atk10' ? '공격력 +10%' : '경험치 +15%';
        line = bl.duplicate ? '초코 여신: “오늘의 축복(' + bt + ')은 이미 드렸어요. 일일 릴레이 퀘스트 — 적 3마리 처치를 기억해요 ✨”' : '초코 여신: “오늘의 축복 — ' + bt + ' 을 드릴게요! 릴레이 퀘스트로 적 3마리를 처치해 오세요 ✨”';
        if (!bl.duplicate) { effects.push({ type: 'SFX', id: 'seal' }); pushLedger(s, '[여신] 일일 축복 — ' + bt, { kind: 'dungeon', net: 0 }); }
      }
      s.rpg.guild = gg;
      effects.push({ type: 'TOAST', text: line });
      effects.push({ type: 'B6_GODDESS_LINE', line });
      break;
    }
    case 'B6_GODDESS_BLESS': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6GoddessBless(gg, 'turn' + s.turn);
      s.rpg.guild = gg;
      const bt = res.buff === 'atk10' ? '공격력 +10%' : '경험치 +15%';
      if (res.duplicate) { effects.push({ type: 'TOAST', text: '오늘의 여신 축복(' + bt + ')은 이미 받았습니다.' }); break; }
      pushLedger(s, '[여신] 일일 축복 — ' + bt, { kind: 'dungeon', net: 0 });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '✨ 초코 여신의 축복 — ' + bt + ' (오늘 하루)' });
      break;
    }
    case 'B6_GODDESS_RELAY_CLAIM': {
      const gg = guildOf(s);
      const res = GuildModules.Batch6.b6GoddessRelayClaim(gg, 'turn' + s.turn);
      s.rpg.guild = gg;
      if (!res.ok) return { ok: false, reason: '릴레이 퀘스트 — 적 3마리를 먼저 처치하세요.', state };
      if (res.duplicate) { effects.push({ type: 'TOAST', text: '오늘의 릴레이 보상은 이미 받았습니다.' }); break; }
      s.silver += res.silver;
      pushLedger(s, '[여신] 일일 릴레이 완료 — 은화 +' + res.silver, { kind: 'dungeon', net: res.silver });
      effects.push({ type: 'SFX', id: 'coin' });
      effects.push({ type: 'TOAST', text: '여신 릴레이 완료 — 은화 +' + res.silver });
      break;
    }
    default:
      return { ok: false, reason: '알 수 없는 명령입니다.', state };
  }

  s.rngState = rng.state();
  return { ok: true, state: s, effects };
}

export function rollOffers(state, ctx, rng) {
  const { B, C } = ctx;
  if (state.contract) return [];
  if (!rng.chance(B.contract.offerChance)) return [];
  const city = rng.pick(C.cityOrder.filter((c) => c !== state.city));
  const good = rng.pick(C.goodOrder);
  const qty = Math.max(3, Math.round(B.contract.baseQty + state.trust * B.contract.qtyPerTrust));
  const unit = Econ.priceOf(state, city, good, ctx) * (1 + B.contract.premium);
  const dueTurn = state.turn + 2 + rng.int(2);
  const advance = Math.round(unit * qty * B.contract.advance);
  const clientByCity = { arden: 'guild', saltmier: 'order', velkar: 'miners', miren: 'landlord', castel: 'free' };
  const client = C.clients.find((c) => c.id === clientByCity[city]) || rng.pick(C.clients);
  return [{
    id: 'ct-' + state.turn + '-' + city + '-' + good,
    client, city, good, qty,
    unitPrice: Math.round(unit * 10) / 10,
    dueTurn, advance,
  }];
}

function combatEventNote(events) {
  const list = events || [];
  const last = list[list.length - 1];
  if (!last) return '';
  if (last.type === 'skill_cooldown') return '파트너 스킬 쿨다운 ' + last.cd + '라운드';
  if (last.type === 'bribe_failed') return '뇌물로 줄 은화가 부족하다';
  if (last.type === 'flee_failed') return '후퇴 실패 — 적의 반격을 받았다';
  if (last.type === 'defend') return '방어 태세 — 이번 라운드 피해 절반';
  if (last.type === 'hit') {
    const ally = ['asel', 'lia', 'korban'].includes(last.from);
    const skillTxt = last.skill === 'cleave' ? ' · 파트너 스킬 회전 베기' : '';
    return (ally ? '아군 명중' : '적 명중') + ' — 피해 ' + last.dmg + skillTxt + ' (상대 HP ' + last.targetHp + ')';
  }
  if (last.type === 'heal') return '아군 회복 — +' + last.heal + ' (HP ' + last.targetHp + ')';
  if (last.type === 'hex') return '소문의 저주 — 적 방어 하락 (HP ' + last.targetHp + ')';
  return '';
}

/** 전투 종료 — 승리/패배/후퇴/뇌물 결과를 한 번에 정산하고 원래 단계로 돌아간다. */
function resolveCombat(s, ctx, rng, c, effects) {
  const { B, C } = ctx;
  const status = c.battle.status;
  const bctx = c.ctx || {};
  const title = bctx.title || '조우';
  const turnTag = '[턴 ' + String(s.turn).padStart(2, '0') + '] ';
  let summary = '';

  if (status === 'won') {
    const lootId = 'combat:' + s.seed + '-' + s.turn + '-' + s.rpg.totals.battles + '-' + c.rounds;
    const loot = Combat.combatLoot(c.battle, rng, { instanceId: lootId.replace(/^combat:/, ''), luck: Prog.lootLuck(s) });
    let dropTxt = '';
    let gain = 0;
    if (loot.ok && loot.lootId && !s.rpg.claimedLootIds.includes(loot.lootId)) {
      s.silver += loot.silver;
      gain = loot.silver;
      s.rpg.claimedLootIds.push(loot.lootId);
      if (s.rpg.claimedLootIds.length > 200) s.rpg.claimedLootIds.shift();
      if (loot.drop && loot.drop.itemId) {
        s.rpg.inventory.push(loot.drop.itemId);
        const g = Gear.getGear(loot.drop.itemId);
        dropTxt = g ? g.name : loot.drop.itemId;
      }
    }
    s.rpg.totals.wins += 1;
    const ups = Prog.grantXp(s, { asel: 10, lia: 10, korban: 10 });
    for (const up of ups) effects.push({ type: 'LEVEL_UP', id: up.id, lv: up.after, skills: up.newSkills });
    summary = title + ' 승리 · 전리품 +' + gain + ' 은화' + (dropTxt ? ' · ' + dropTxt + ' 획득' : '');

    if (bctx.origin === 'quest') {
      const idx = s.rpg.activeQuests.findIndex((q) => String(q.instanceId) === String(bctx.instanceId));
      if (idx >= 0) {
        const inst = s.rpg.activeQuests[idx];
        const quest = Quests.getQuest(inst.questId);
        const nextCount = Math.min(quest.target, (inst.progress ? inst.progress.count : 0) + 1);
        s.rpg.activeQuests[idx] = Quests.recordQuestProgress(inst, nextCount);
        if (s.rpg.activeQuests[idx].done) summary += ' · 목표 달성! 의뢰판에서 보상 수령';
        else summary += ' · 진행 ' + nextCount + '/' + quest.target;
      }
    }
    pushLedger(s, turnTag + '전투 승리 · ' + title + ' · +' + fSilver(gain) + ' 은화' + (dropTxt ? ' · ' + dropTxt : ''), { kind: 'battle', net: gain });
    recordVerdict(s, { kind: 'battle', text: title + ' 승리 — 전리품 ' + Math.round(gain) + ' 은화' });
  } else if (status === 'lost') {
    if (bctx.origin === 'event') {
      const lostTxt = [];
      for (const g of Object.keys(s.cargo)) {
        const q = s.cargo[g] || 0;
        if (q > 0) {
          const n = Math.min(q, Math.max(1, Math.round(q * 0.25)));
          s.cargo[g] -= n;
          lostTxt.push(C.goods[g].name + ' ' + n + '단위');
        }
      }
      applyRep(s, -2, 0, B);
      summary = title + ' 패배 · 화물 25% 상실' + (lostTxt.length ? ' (' + lostTxt.join(', ') + ')' : '') + ' · 신뢰 −2';
      pushLedger(s, turnTag + '전투 패배 · ' + title + ' · 화물 25% 상실 · 신뢰 −2', { kind: 'battle', net: 0 });
    } else {
      applyRep(s, -1, 0, B);
      summary = title + ' 패배 — 부상으로 후퇴 (신뢰 −1)';
      pushLedger(s, turnTag + '전투 패배 · ' + title + ' · 신뢰 −1', { kind: 'battle', net: 0 });
    }
    recordVerdict(s, { kind: 'battle', text: title + ' 패배 — 후퇴' });
  } else if (status === 'fled') {
    summary = title + ' · 전술 후퇴';
    pushLedger(s, turnTag + '전투 후퇴 · ' + title, { kind: 'battle', net: 0 });
    recordVerdict(s, { kind: 'battle', text: title + ' — 전술 후퇴' });
  } else if (status === 'bribed') {
    const cost = c.battle.bribeCost || 0;
    s.silver = Math.max(0, s.silver - cost);
    summary = title + ' · ' + cost + ' 은화로 통과';
    pushLedger(s, turnTag + '전투 회유 · ' + title + ' · −' + fSilver(cost) + ' 은화', { kind: 'battle', net: -cost });
    recordVerdict(s, { kind: 'battle', text: title + ' — 은화 ' + cost + '으로 통과' });
  }

  if (bctx.origin === 'event') {
    s.event = null;
    s.eventsThisTrip += 1;
  }
  s.phase = bctx.returnPhase || (bctx.origin === 'quest' ? 'HUB' : 'TRANSIT');
  s.rpg.combat = null;
  effects.push({ type: 'SFX', id: status === 'won' ? 'seal' : 'paper' });
  if (summary) effects.push({ type: 'TOAST', text: summary });
}

function endTurn(s, ctx, rng, effects, isRest) {
  const { B, C } = ctx;
  for (const k of Object.keys(s.depth)) s.depth[k] = s.depth[k] * (1 - B.demand.recover);
  s.rumors = s.rumors.filter((r) => r.expiresTurn >= s.turn);
  s.shocks = s.shocks.filter((x) => x.until >= s.turn + 1);
  for (const k of Object.keys(s.grudge)) if (s.grudge[k] < s.turn + 1) delete s.grudge[k];

  if (s.contract && s.turn >= s.contract.dueTurn) {
    s.contract = null;
    applyRep(s, -6, 0, B);
    pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 납기 초과 · ' + C.cities[s.city].name + ' 계약이 소멸했다 · 신뢰 −6', { kind: 'contract' });
  }

  s.turn += 1;
  s.trip = null;
  s.event = null;
  s.eventsThisTrip = 0;
  s.dest = null;
  s.settleResult = null;
  s.settleChoice = null;
  s.lastEventId = null;

  if (s.turn > B.chapter.turns) {
    s.phase = 'ENDING';
    s.ending = s.debt > 0
      ? {
          id: 'bankrupt',
          title: '열다섯 번째 계절',
          body: '저주는 끝나지 않았고, 잿빛 성소는 무너졌다. 아버지가 남긴 기록은 마지막 장에서 찢긴 채, 당신의 이름은 심연에 삼켜졌다.',
          trust: s.trust,
        }
      : { id: 'cleared', title: '심연의 저주가 잠들었다', body: '15번의 계절 안에 검은 소금의 저주가 잦아들었다.', trust: s.trust };
    s.ending.verdict = buildVerdict(s, ctx);
    effects.push({ type: 'SFX', id: 'ending' });
    return;
  }

  s.rumorShop = Rumors.rollShop(s, ctx, rng);
  s.offers = rollOffers(s, ctx, rng);
  s.escort = 0;
  s.phase = 'HUB';
  effects.push({ type: 'TURN_END' });
  // 야간 야영 — 턴을 넘기면 모닥불 곁에서 밤을 낸다(연출).
  effects.push({ type: 'CAMP', city: s.city });
  if (!isRest) effects.push({ type: 'SFX', id: 'turn' });
}
