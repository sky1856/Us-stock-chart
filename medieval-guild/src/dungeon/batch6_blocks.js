// batch6_blocks.js — 《다크 솔트 1》 Batch 6(완전체) 어댑터: 정본 6차 블록 + 보너스·꿀잼 3종 + 디아블로2 정통 시스템 + 모듈 T~Y·Z2 를
// state.rpg.guild.b6 한 곳에 격리한다. 원천 모듈(뮤즈 PR #99·#101·#102·#110·#111·#113~#115·#121·#122·#128~#132·#140~#146)은
// 순수 함수라 수정하지 않았고, 이 파일은 그 결과를 state.rpg.guild.b6 에 어떻게 저장·해석할지만 정한다.
// DOT 리뷰 지적(PR #1) 보완은 모듈을 고치지 않고 어댑터의 호출 규약으로 막는다:
//  · #99 완료된 전투/지원 행동 ID + 게임 시계, 보상 원장 1회
//  · #102 실제 확정 기록만 랭킹 입력
//  · #113 장착 슬롯만 태그 전달(가방 제외)
//  · #128 기존 #92 룬 지갑(guild.runes.inventory) 하나를 공유, 실제 소켓 수까지만
//  · #129/#130 전투가 발급한 고유 killId, rewarded/3보스 완료 정산만 지급
//  · #131 처분은 disposeCraftedItem 경로만
//  · #132 기존 저장을 거부하지 않고, 퀘스트·전투가 발급한 근거만 등록
//  · #140/#142 소수 은화 보존(센트 손실만 반영, 나머지 소수 유지), null 요청 무변경 거부
//  · #144 한 처치가 다른 이벤트에 재사용되지 않도록 eventId+killId 묶음 원장
//  · #146 장비 비교는 공용 playerStats 복제 상태로 전/후 계산, 모듈은 점수·표시
// DOM·Math.random 없음. 난수는 호출자가 넘긴 시드 rng만 사용한다.
import * as WorldBossMod from '../rpg/world_boss_schedule.js';
import * as NemesisMod from '../rpg/nemesis_rivals.js';
import * as HardcoreMod from '../rpg/hardcore_ladder.js';
import * as AudioCues from '../rpg/audio_cues_subtitles.js';
import * as LorePack from '../rpg/lore_dialogue_pack.js';
import * as SynergyMod from '../rpg/codex_synergies.js';
import * as TavernMod from '../rpg/tavern_gamble.js';
import * as EncountersMod from '../rpg/dungeon_encounters.js';
import * as SetUniquesMod from '../rpg/set_uniques.js';
import * as StoryQuestsMod from '../rpg/act_story_quests.js';
import * as RuneWordMod from '../rpg/rune_word_sockets.js';
import * as SecretCowMod from '../rpg/secret_cow_ubers.js';
import * as CharmBagMod from '../rpg/charm_bag_torches.js';
import * as CraftedMod from '../rpg/crafted_recipes.js';
import * as WaypointsMod from '../rpg/act_waypoints_relics.js';
import * as CorpseMod from '../rpg/corpse_recovery_soulstone.js';
import * as ElitesMod from '../rpg/monster_elites_minions.js';
import * as SkillTreeMod from '../rpg/skill_synergy_tree.js';
import * as LootMod from '../rpg/loot_drop_table.js';
import * as MapEventsMod from '../rpg/map_events_chests.js';
import * as JourneyMod from '../rpg/act_journey_log.js';
import * as ItemCompareMod from '../rpg/item_compare_score.js';
import * as EnchantRunewords from '../rpg/enchant_runewords.js';
import * as BossLootMod from '../rpg/boss_loot_cinematic.js';

export {
  BossLootMod, WorldBossMod, NemesisMod, HardcoreMod, AudioCues, LorePack, SynergyMod, TavernMod, EncountersMod,
  SetUniquesMod, StoryQuestsMod, RuneWordMod, SecretCowMod, CharmBagMod, CraftedMod, WaypointsMod,
  CorpseMod, ElitesMod, SkillTreeMod, LootMod, MapEventsMod, JourneyMod, ItemCompareMod,
};

export const BATCH6_MODULES = Object.freeze({
  WorldBossMod, NemesisMod, HardcoreMod, AudioCues, LorePack, SynergyMod, TavernMod, EncountersMod,
  SetUniquesMod, StoryQuestsMod, RuneWordMod, SecretCowMod, CharmBagMod, CraftedMod, WaypointsMod,
  CorpseMod, ElitesMod, SkillTreeMod, LootMod, MapEventsMod, JourneyMod, ItemCompareMod,
});

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const int = (v, d = 0, lo = 0, hi = Number.MAX_SAFE_INTEGER) => Math.min(hi, Math.max(lo, Math.floor(num(v, d))));

/* ── 클래스 매핑: 본체 heroClass ↔ 모듈 classId ───────────────────────────── */
export const BODY_TO_SKILL_CLASS = Object.freeze({ warrior: 'warrior', mage: 'fire_mage', rogue: 'shadow_assassin', ranger: 'archer' });
export const BODY_TO_COMPARE_CLASS = Object.freeze({ warrior: 'warrior', mage: 'mage', rogue: 'rogue', ranger: 'ranger' });
export function skillClassOf(heroClass) { return BODY_TO_SKILL_CLASS[heroClass] || 'warrior'; }
export function compareClassOf(heroClass) { return BODY_TO_COMPARE_CLASS[heroClass] || 'warrior'; }

/* ── 상태 생성 ──────────────────────────────────────────────────────────── */
export function createBatch6State() {
  const rw = RuneWordMod.createState({});
  const st = SkillTreeMod.createState({ classId: 'warrior', level: 1, silver: 0 });
  const me = MapEventsMod.createMapEventState();
  const ta = TavernMod.initialTavernState(0);
  return {
    worldBoss: { current: null, history: [], rewardLog: [] },
    nemesis: NemesisMod.createState(),
    hardcore: { active: null, receipts: [], records: {}, finalizations: [] },
    tavern: ta || { silver: 0, winStreak: 0, pity: 0, daily: {}, processedIds: [] },
    encounters: { active: null, seq: 0, log: [], buffs: [] },
    story: StoryQuestsMod.createStoryState() || null,
    runeWords: rw && rw.ok ? clone(rw.state) : null,
    secretCow: SecretCowMod.createSecretCowState(),
    charmBag: CharmBagMod.createCharmBagState(),
    crafted: CraftedMod.createCraftedState(),
    waypoints: WaypointsMod.createActWaypointState(),
    corpse: null,
    elites: ElitesMod.createElitePackState(),
    skillTree: st && st.ok ? clone(st.state) : null,
    loot: clone(LootMod.createLootState()),
    lootBox: [],
    mapEvents: me && me.ok ? clone(me.state) : null,
    journey: JourneyMod.createJourneyLogState(),
    journeySource: { combatRecords: [], bossDefeats: [], defeatRecords: [], waypointDiscoveries: [], uniqueAcquisitions: [], bossClearTimers: [] },
    su: { owned: [], equipped: {} },
    bossLoot: BossLootMod.createBossLootState(),
    audio: { preset: 'epic', subtitles: true },
    seq: { tx: 0, encounter: 0, tavern: 0, uber: 0, craft: 0, wb: 0, event: 0 },
    lastEncounterResult: null,
    lastWorldBoss: null,
  };
}

/** 저장본·구세이브 정규화 — 손상된 하위 상태는 기본값으로 되돌린다(구세이브 b6 없음 안전). */
export function normalizeBatch6State(b6) {
  const base = createBatch6State();
  if (!b6 || typeof b6 !== 'object') return base;
  const out = { ...base };
  try {
    if (b6.worldBoss && typeof b6.worldBoss === 'object') {
      const cur = b6.worldBoss.current && typeof b6.worldBoss.current === 'object' ? clone(b6.worldBoss.current) : null;
      out.worldBoss = {
        current: cur && typeof cur.eventId === 'string' ? cur : null,
        history: Array.isArray(b6.worldBoss.history) ? b6.worldBoss.history.slice(-12).map((x) => clone(x)) : [],
        rewardLog: Array.isArray(b6.worldBoss.rewardLog) ? b6.worldBoss.rewardLog.slice(-30).map(String) : [],
      };
    }
  } catch (e) { out.worldBoss = base.worldBoss; }
  try { out.nemesis = clone(NemesisMod.normalizeState(b6.nemesis)); } catch (e) { out.nemesis = base.nemesis; }
  try {
    const h = b6.hardcore && typeof b6.hardcore === 'object' ? b6.hardcore : {};
    out.hardcore = {
      active: h.active && typeof h.active === 'object' ? clone(h.active) : null,
      receipts: Array.isArray(h.receipts) ? h.receipts.filter((r) => HardcoreMod.isValidReceipt(r)).slice(-40).map(clone) : [],
      records: h.records && typeof h.records === 'object' && !Array.isArray(h.records) ? clone(h.records) : {},
      finalizations: Array.isArray(h.finalizations) ? h.finalizations.slice(-40).map(clone) : [],
    };
  } catch (e) { out.hardcore = base.hardcore; }
  try {
    if (b6.tavern && typeof b6.tavern === 'object' && num(b6.tavern.silver, -1) >= 0) out.tavern = clone(b6.tavern);
  } catch (e) { out.tavern = base.tavern; }
  try {
    const en = b6.encounters && typeof b6.encounters === 'object' ? b6.encounters : {};
    out.encounters = {
      active: en.active && typeof en.active === 'object' ? clone(en.active) : null,
      seq: int(en.seq, 0),
      log: Array.isArray(en.log) ? en.log.slice(-30).map(clone) : [],
      buffs: Array.isArray(en.buffs) ? en.buffs.slice(-8).map(clone) : [],
    };
  } catch (e) { out.encounters = base.encounters; }
  try {
    const st = StoryQuestsMod.restoreStoryState(b6.story);
    out.story = st || StoryQuestsMod.createStoryState();
  } catch (e) { out.story = base.story; }
  try {
    const rw = RuneWordMod.deserializeState(JSON.stringify(b6.runeWords));
    out.runeWords = rw && rw.ok ? rw.state : base.runeWords;
  } catch (e) { out.runeWords = base.runeWords; }
  try { out.secretCow = SecretCowMod.normalizeSecretCowState(b6.secretCow) || base.secretCow; } catch (e) { out.secretCow = base.secretCow; }
  try {
    const cb = CharmBagMod.normalizeCharmBagState(b6.charmBag);
    if (cb) out.charmBag = cb;
    else { const mig = CharmBagMod.migrateLegacyTorchGrant(b6.charmBag); out.charmBag = mig && mig.ok ? mig.state : base.charmBag; }
  } catch (e) { out.charmBag = base.charmBag; }
  try { out.crafted = CraftedMod.deserializeCraftedState(JSON.stringify(b6.crafted)) || base.crafted; } catch (e) { out.crafted = base.crafted; }
  try { out.waypoints = WaypointsMod.deserializeActWaypointState(JSON.stringify(b6.waypoints)) || base.waypoints; } catch (e) { out.waypoints = base.waypoints; }
  try {
    if (b6.corpse && CorpseMod.validateCorpseRecoveryState(b6.corpse).ok) out.corpse = clone(b6.corpse);
    else out.corpse = null;
  } catch (e) { out.corpse = null; }
  try { out.elites = ElitesMod.restoreElitePackState(b6.elites) || base.elites; } catch (e) { out.elites = base.elites; }
  try {
    const imp = SkillTreeMod.importState(b6.skillTree);
    out.skillTree = imp && imp.ok ? imp.state : null;
  } catch (e) { out.skillTree = null; }
  try {
    if (b6.loot && Array.isArray(b6.loot.drops) && Array.isArray(b6.loot.generatedKillIds) && Array.isArray(b6.loot.consumedDropIds)) out.loot = clone(b6.loot);
  } catch (e) { out.loot = base.loot; }
  try { out.lootBox = Array.isArray(b6.lootBox) ? b6.lootBox.slice(-60).map(clone) : []; } catch (e) { out.lootBox = []; }
  try {
    const ms = b6.mapEvents && typeof b6.mapEvents === 'object' ? b6.mapEvents : null;
    if (ms && MapEventsMod.validateMapEventState(ms).ok) out.mapEvents = clone(ms);
  } catch (e) { out.mapEvents = base.mapEvents; }
  try {
    const j = JourneyMod.normalizeJourneyLogState(b6.journey);
    if (j) out.journey = j;
  } catch (e) { out.journey = base.journey; }
  try {
    const js = b6.journeySource && typeof b6.journeySource === 'object' ? b6.journeySource : {};
    const arr = (v) => (Array.isArray(v) ? v.slice(-300).map(clone) : []);
    out.journeySource = {
      combatRecords: arr(js.combatRecords), bossDefeats: arr(js.bossDefeats), defeatRecords: arr(js.defeatRecords),
      waypointDiscoveries: arr(js.waypointDiscoveries), uniqueAcquisitions: arr(js.uniqueAcquisitions), bossClearTimers: arr(js.bossClearTimers),
    };
  } catch (e) { out.journeySource = base.journeySource; }
  try {
    const su = b6.su && typeof b6.su === 'object' ? b6.su : {};
    const owned = Array.isArray(su.owned) ? [...new Set(su.owned.filter((id) => typeof id === 'string' && (SetUniquesMod.getSuSetPiece(id) || SetUniquesMod.getSuUnique(id))))] : [];
    const equipped = {};
    if (su.equipped && typeof su.equipped === 'object') {
      for (const [slot, id] of Object.entries(su.equipped)) {
        if (SetUniquesMod.isSuSlot(slot) && owned.includes(id)) equipped[slot] = id;
      }
    }
    out.su = { owned, equipped };
  } catch (e) { out.su = base.su; }
  try { if (b6.audio && typeof b6.audio === 'object') out.audio = { preset: typeof b6.audio.preset === 'string' ? b6.audio.preset : 'epic', subtitles: b6.audio.subtitles !== false }; } catch (e) { out.audio = base.audio; }
  try {
    const q = b6.seq && typeof b6.seq === 'object' ? b6.seq : {};
    out.seq = Object.fromEntries(Object.keys(base.seq).map((k) => [k, int(q[k], 0)]));
  } catch (e) { out.seq = base.seq; }
  // Batch 6 — tutorial 정규화(손상 시 1단계부터 복구)
  try {
    const t = b6.tutorial && typeof b6.tutorial === 'object' ? b6.tutorial : {};
    const stp = Math.max(0, Math.min(3, int(t.step, 1)));
    out.tutorial = {
      step: (stp === 0 && !t.completed) ? 1 : stp,
      skipped: !!t.skipped, completed: !!t.completed, talked: !!t.talked,
      blessDay: typeof t.blessDay === 'string' ? t.blessDay : null,
      blessBuff: (t.blessBuff === 'atk10' || t.blessBuff === 'xp15') ? t.blessBuff : null,
      relayDay: typeof t.relayDay === 'string' ? t.relayDay : null,
      relayKills: Math.max(0, Math.min(9999, int(t.relayKills, 0))),
      relayClaimed: !!t.relayClaimed,
      noviceGranted: !!t.noviceGranted,
    };
  } catch (e) { out.tutorial = base.tutorial; }
  // Batch 6 — Z1 보스 로드 시네마틱 정산 상태(구세이브 안전)
  if (b6.bossLoot && typeof b6.bossLoot === 'object' && b6.bossLoot.schema === base.bossLoot.schema && b6.bossLoot.entries && typeof b6.bossLoot.entries === 'object') {
    out.bossLoot = { schema: base.bossLoot.schema, version: base.bossLoot.version, settledReceiptIds: Array.isArray(b6.bossLoot.settledReceiptIds) ? b6.bossLoot.settledReceiptIds.filter((x) => typeof x === 'string').slice(0, 200) : [], firstKillBossKeys: Array.isArray(b6.bossLoot.firstKillBossKeys) ? b6.bossLoot.firstKillBossKeys.filter((x) => typeof x === 'string').slice(0, 200) : [], entries: clone(b6.bossLoot.entries) };
  } else { try { out.bossLoot = BossLootMod.createBossLootState(); } catch (e) { out.bossLoot = base.bossLoot; } }
  return out;
}
/** Z1(#148) — 보스 격파 정산 어댑터. 모듈·단위 QA 편입용이며, 본체 실전투 타이머(경과 시간·액트·사망) 연동은 후속 분리.
 *  현재 fsm.js 보스 격파 훅에서는 호출하지 않는다(기존 보스 보상 밸런스 유지). */
export function b6BossLootSettle(guild, input) {
  const cur = (guild.b6.bossLoot && typeof guild.b6.bossLoot === 'object') ? guild.b6.bossLoot : BossLootMod.createBossLootState();
  const res = BossLootMod.settleBossLoot(cur, input);
  if (res && res.ok && res.state) guild.b6.bossLoot = clone(res.state);
  return res;
}

export function nextSeq(b6, key) {
  b6.seq = b6.seq || {};
  b6.seq[key] = int(b6.seq[key], 0) + 1;
  return b6.seq[key] + '-' + int(b6.seq[key], 0);
}

/* ── 소수 은화 정확 차감(센트 부분만) ───────────────────────────────────── */
/** body 잔액에서 정수 센트 손실을 십진 보존으로 뺀다. 예: 287.2089609 - 28.72 = 258.4889609 */
export function subtractSilverCents(balance, lossCents) {
  const bal = num(balance, 0);
  const cents = Math.floor(Math.round(bal * 100) / 100 * 100 + 1e-6);
  const whole = Math.floor(cents / 100);
  const rem = bal - whole + (cents - whole * 100) / 100; // 소수점 아래(센트 포함) 전체
  const afterCents = cents - Math.max(0, Math.floor(num(lossCents, 0)));
  const after = Math.floor(afterCents / 100) + (afterCents % 100) / 100;
  const subCent = Math.round((bal - cents / 100) * 1e9) / 1e9; // 센트 미만 나머지
  return Math.round((after + subCent) * 1e9) / 1e9;
}
export function floorCentsSilver(silver) { return Math.floor(Math.round(num(silver, 0) * 100) / 100 * 100 + 1e-6); }

/* ── 월드 보스(#99) ─────────────────────────────────────────────────────── */
/** 게임 시계(원정 턴) 기준 침공 일정 동기화. 진행 중 침공이 끝났으면 생존 종료한다. */
export function b6WorldBossSync(guild, turn) {
  const wb = guild && guild.b6 ? guild.b6.worldBoss : null;
  if (!wb) return null;
  const t = int(turn, 1, 1);
  const sched = WorldBossMod.invasionSchedule({ turn: t });
  let cur = wb.current;
  if (cur && cur.status === 'active') {
    const exp = WorldBossMod.expireInvasion(cur, { turn: t });
    if (exp.ok && exp.state !== cur) {
      wb.current = exp.state;
      cur = exp.state;
    } else if (!exp.ok && exp.reason === 'not_ended') {
      // 아직 진행 중 — 같은 이벤트면 유지, 다른 주기면 새로 만든다
      if (cur.eventId !== sched.eventId && sched.active) cur = null;
    }
  }
  if ((!cur || cur.status !== 'active') && sched && sched.active) {
    if (!cur || cur.eventId !== sched.eventId) {
      const created = WorldBossMod.createInvasion(sched);
      if (created) {
        if (cur && cur.status !== 'active') wb.history = [...wb.history, cur].slice(-12);
        wb.current = created;
        cur = created;
      }
    }
  }
  return { schedule: sched, invasion: wb.current, turn: t };
}
/** 실제 처치에서 발급한 actionId(killId)와 게임 시계로만 보스 피해를 기록한다. */
export function b6WorldBossHit(guild, actionId, damage, turn) {
  const wb = guild && guild.b6 ? guild.b6.worldBoss : null;
  if (!wb || !wb.current || wb.current.status !== 'active') return { ok: false, reason: 'not_active' };
  const res = WorldBossMod.applyInvasionHit(wb.current, damage, { actionId: String(actionId), turn: int(turn, 1, 1), playerId: 'guild' });
  if (res.ok) {
    wb.current = clone(res.state);
    if (res.defeated) wb.history = [...wb.history, clone(res.state)].slice(-12);
    return { ok: true, dealt: res.dealt, defeated: res.defeated, contribution: res.state.contribution, hp: res.state.hp };
  }
  return { ok: false, reason: res.reason };
}
/** 방어 보상 청구(원장 1회). rng 없으면 은화만. */
export function b6WorldBossClaim(guild, rng) {
  const wb = guild && guild.b6 ? guild.b6.worldBoss : null;
  if (!wb || !wb.current) return { ok: false, reason: 'not_spawned' };
  const res = WorldBossMod.claimDefenseReward(wb.current, rng ? { rng } : {});
  if (!res.ok) return res;
  wb.current = clone(res.state);
  wb.rewardLog = [...wb.rewardLog, res.state.eventId].slice(-30);
  return res;
}

/* ── 네메시스(#101) ─────────────────────────────────────────────────────── */
const NEMESIS_ARCH_FOR_ENEMY = Object.freeze({
  skeleton_warrior: 'bandit_captain', skeleton_archer: 'ash_assassin', skeleton_champion: 'iron_executioner',
  corrupted_demon: 'abyss_herald', azgorath: 'abyss_herald',
});
export function b6NemesisDefeat(guild, { id, enemyType, day }, rng) {
  const nem = guild.b6.nemesis;
  const res = NemesisMod.registerDefeat(nem, { id: String(id), archetypeId: NEMESIS_ARCH_FOR_ENEMY[enemyType] || 'salt_reaver', day: int(day, 0) }, rng);
  if (res && !res.rejected) guild.b6.nemesis = clone(res.state);
  return res;
}
export function b6NemesisAvenge(guild, id, rng) {
  const res = NemesisMod.avenge(guild.b6.nemesis, String(id), rng);
  if (res && res.avenged) guild.b6.nemesis = clone(res.state);
  return res;
}
export function b6NemesisClaim(guild, rewardId) {
  const res = NemesisMod.claimReward(guild.b6.nemesis, String(rewardId));
  if (res && res.ok && res.claimed) guild.b6.nemesis = clone(res.state);
  return res;
}
export function b6NemesisList(guild) {
  const st = guild.b6.nemesis;
  const s = NemesisMod.summary(st);
  const list = NemesisMod.activeNemeses(st).map((n) => ({ ...n, stats: NemesisMod.scaledStats(st, n.id) }));
  const rewards = NemesisMod.pendingRewards(st);
  return { summary: s, list, rewards };
}

/* ── 하드코어(#102) ─────────────────────────────────────────────────────── */
export function b6HardcoreStart(guild, { runId, name, classId }) {
  const hc = guild.b6.hardcore;
  if (hc.active) return { ok: false, reason: 'already_active' };
  const res = HardcoreMod.createHardcoreRun({ runId, name, classId });
  if (!res.ok) return res;
  hc.active = clone(res.state);
  return { ok: true, state: hc.active };
}
export function b6HardcoreEvent(guild, event) {
  const hc = guild.b6.hardcore;
  if (!hc.active) return { ok: false, reason: 'no_active' };
  const res = HardcoreMod.applyHardcoreEvent(hc.active, event);
  if (res.ok) hc.active = clone(res.state);
  return res;
}
/** 종료 런 확정(최초 1회 영수증) → 명예의 전당 갱신. rng 없으면 rng 미소비 경로만 쓴다. */
export function b6HardcoreFinalize(guild, rng) {
  const hc = guild.b6.hardcore;
  if (!hc.active) return { ok: false, reason: 'no_active' };
  const res = HardcoreMod.finalizeRun(hc.active, rng || (() => 0), hc.receipts);
  if (!res.ok) return res;
  hc.active = clone(res.state);
  if (res.status !== 'already_finalized' && res.receipt) {
    hc.receipts = [...hc.receipts.filter((r) => r.runId !== res.receipt.runId), clone(res.receipt)].slice(-40);
    hc.finalizations = [...hc.finalizations, { runId: res.receipt.runId, status: res.receipt.status, epithet: res.receipt.epithet, at: res.receipt.finalizedAtTurn }].slice(-40);
    const upd = HardcoreMod.updateHallFromReceipt(hc.records, res.receipt);
    if (upd.ok) hc.records = clone(upd.records);
  }
  return res;
}
export function b6HardcoreAbandon(guild) { guild.b6.hardcore.active = null; }
export function b6HardcoreHall(guild) {
  const hc = guild.b6.hardcore;
  return { active: hc.active, ladder: HardcoreMod.rankLadder(hc.receipts), records: hc.records, receipts: hc.receipts };
}

/* ── 선술집 도박(#114) ───────────────────────────────────────────────────── */
/** 주사위 1판 — 잔액은 s.silver 와 동기화한다(소수 보존). rng 무효면 모듈이 무변경 거부. */
export function b6TavernDice(guild, silver, bet, rng, { gameId, dayKey }) {
  const st = clone(guild.b6.tavern);
  st.silver = num(silver, 0);
  const res = TavernMod.playDice(st, bet, rng, { gameId, dayKey });
  if (!res.ok) return res;
  guild.b6.tavern = clone(res.state);
  return res;
}
export function b6TavernGacha(guild, silver, rng, { pullId, dayKey }) {
  const st = clone(guild.b6.tavern);
  st.silver = num(silver, 0);
  const res = TavernMod.pullGacha(st, rng, { pullId, dayKey });
  if (!res.ok) return res;
  guild.b6.tavern = clone(res.state);
  return res;
}

/* ── 던전 돌발 인카운터(#115) ───────────────────────────────────────────── */
export function b6RollEncounter(guild, floor, rng) {
  const enc = guild.b6.encounters;
  const def = EncountersMod.rollEncounter(floor, rng);
  if (!def) return { ok: false, reason: 'no_encounter' };
  const eventId = 'enc-' + int(guild.b6.seq.encounter, 0) + '-' + floor;
  guild.b6.seq.encounter = int(guild.b6.seq.encounter, 0) + 1;
  const ev = EncountersMod.createEncounterEvent({ eventId, encounterId: def.id, floor });
  if (!ev) return { ok: false, reason: 'invalid_event' };
  enc.active = clone(ev);
  return { ok: true, event: enc.active, def };
}
/** 선택지 정산 — 성공 결과에서만 은화·HP·효과를 반환한다(모듈 원자 판정). */
export function b6ResolveEncounter(guild, choiceId, rng, { silver, hp, maxHp }) {
  const enc = guild.b6.encounters;
  if (!enc.active) return { ok: false, reason: 'no_encounter' };
  const save = { silver: num(silver, 0), hp: num(hp, 0), maxHp: num(maxHp, 1), claimedEventIds: (enc.log || []).map((x) => x.eventId).filter(Boolean) };
  const res = EncountersMod.resolveEncounterChoice(enc.active, save, String(choiceId), rng);
  if (!res.ok) return res;
  guild.b6.encounters.active = clone(res.state);
  guild.b6.encounters.log = [...(enc.log || []), { eventId: res.state.eventId, encounterId: res.state.encounterId, choiceId, success: res.outcome.success, message: res.outcome.message }].slice(-30);
  guild.b6.encounters.lastResult = clone(res.outcome);
  if (res.outcome.effect) {
    guild.b6.encounters.buffs = [...(enc.buffs || []), { ...res.outcome.effect, eventId: res.state.eventId }].slice(-8);
  }
  return res;
}

/* ── Act 스토리 퀘스트(#122) ────────────────────────────────────────────── */
export function b6StoryList(guild) {
  const st = guild.b6.story;
  if (!st) return [];
  return StoryQuestsMod.QUESTS.map((q) => ({
    id: q.id, act: q.act, order: q.order, title: q.title, giver: q.giver, zone: q.zone,
    objective: q.objective, reward: q.reward,
    status: StoryQuestsMod.getQuestStatus(st, q.id),
  }));
}
/** 퀘스트 목표 판정에 넘길 진행도 — 전투·구역 기록(journeySource)에서만 파생한다. */
export function b6StoryProgress(guild, state) {
  const rpg = state && state.rpg ? state.rpg : {};
  const dg = rpg.dungeon || {};
  const run = dg.activeRun;
  const zones = [];
  const clearedZones = [];
  const bosses = [];
  for (const b of guild.b6.journeySource.bossDefeats || []) {
    const id = typeof b === 'string' ? b : b && b.bossId;
    if (id) bosses.push(id);
  }
  const floor = run ? int(run.floor, 0) : 0;
  const field = run && run.field != null ? int(run.field, 0) : null;
  if (run) {
    if (field != null) { zones.push(['blood_wastes', 'cursed_forest', 'hell_wasteland'][field] || 'blood_wastes'); if (field === 0) zones.push('arden_monastery'); } // Act I 필드 방문은 수도원 구역 도달로 인정(#122 목표 판정)
    else if (floor >= 1) zones.push(['', 'monastery_crypt', 'ashen_desert', 'cursed_swamp'][Math.min(3, floor)]);
    if (run.floorCleared) clearedZones.push(['', 'monastery_crypt', 'ashen_desert', 'cursed_swamp'][Math.min(3, floor)] || 'crypt_depths');
  }
  const slain = {};
  for (const k of run && Array.isArray(run.killedIds) ? run.killedIds : []) { /* ids are kill ids, not enemy types */ }
  for (const [t, n] of Object.entries((run && run.kills) || {})) slain[t] = int(n, 0);
  const items = { ...(guild.b6.secretCow.inventory || {}) };
  return { zones, clearedZones, bosses, items, slain };
}
export function b6StoryAccept(guild, questId) {
  const res = StoryQuestsMod.acceptQuest(guild.b6.story, String(questId));
  if (res.ok) guild.b6.story = clone(res.state);
  return res;
}
/** 완료 — 보상 은화는 어댑터가 반환하고 호출자(fsm)가 s.silver 에 반영한다. */
export function b6StoryComplete(guild, questId, state, rng) {
  const st = clone(guild.b6.story);
  const cur = StoryQuestsMod.getQuestStatus(st, String(questId));
  if (cur === 'completed') return { ok: true, duplicate: true, reward: null, state: st };
  const res = StoryQuestsMod.completeQuest(st, String(questId), b6StoryProgress(guild, state), rng);
  if (!res.ok) return res;
  guild.b6.story = clone(res.state);
  return res;
}

/* ── 순서형 룬워드 소켓(#128) — #92 룬 지갑(guild.runes.inventory) 하나를 공유 ── */
const RW_PART_OF_SLOT = Object.freeze({ weapon: 'weapon', armor: 'armor', helmet: 'helm', helm: 'helm' });
const RW_RARITY_OF_GRADE = Object.freeze({ common: 'normal', rare: 'magic', legendary: 'legacy' });
const RW_RUNE_IDS = new Set(RuneWordMod.RUNES.map((r) => r.id));
const RW_STAT_MAP = Object.freeze({ atk: 'atk', def: 'def', hp: 'hp', mp: 'mp', critChance: 'crit' });

/** 본체 장비 인스턴스 → 룬워드 모듈 장비(실제 소켓 수: inst.socketCount, 최대 4 — 본체는 2). */
export function rwEquipOf(inst) {
  if (!inst) return null;
  const gear = inst.rarity ? null : null; // 전설 인스턴스는 호출자가 판별
  return gear;
}
function rwPartOf(inst, gear) {
  const slot = gear ? gear.slot : null;
  return RW_PART_OF_SLOT[slot] || null;
}
function rwEquipmentFor(inst, gear) {
  const part = rwPartOf(inst, gear);
  if (!part) return null;
  const rarity = RW_RARITY_OF_GRADE[gear.grade] || 'normal';
  const socketCount = Math.max(0, Math.min(4, Math.floor(Number(inst.socketCount) || 0)));
  return { id: String(inst.uid), part, rarity, socketCount, baseStats: {}, mods: [], socketed: Array.isArray(inst.b6Socketed) ? inst.b6Socketed.slice() : [], ...(inst.b6RuneWord ? { runeWord: clone(inst.b6RuneWord) } : {}) };
}
/** 룬 인벤토리(#92 지갑)에서 #128 룬만 뽑아 모듈 state.inventory.runes 로 복사한다. */
function rwSyncWallet(guild, dst) {
  const wallet = (guild.runes && guild.runes.inventory) || {};
  const runes = {};
  for (const id of RW_RUNE_IDS) { const n = Math.floor(num(wallet[id], 0)); if (n > 0) runes[id] = n; }
  return { ...dst, inventory: { runes, silver: 0 } };
}
function rwWriteWallet(guild, rwState) {
  const wallet = { ...((guild.runes && guild.runes.inventory) || {}) };
  const runes = (rwState.inventory && rwState.inventory.runes) || {};
  for (const id of RW_RUNE_IDS) {
    const n = Math.floor(num(runes[id], 0));
    if (n > 0) wallet[id] = n; else delete wallet[id];
  }
  if (!guild.runes) guild.runes = { inventory: {}, log: [] };
  guild.runes.inventory = wallet;
}
/** 장비 1개에 삽입 가능한 룬워드 후보(부위·소켓 수·희귀도 일치). UI 안내용. */
export function b6RuneWordCandidates(guild, inst, gear) {
  if (!inst || !gear) return [];
  const part = rwPartOf(inst, gear);
  const socketCount = Math.max(0, Math.min(4, Math.floor(Number(inst.socketCount) || 0)));
  const rarity = RW_RARITY_OF_GRADE[gear.grade] || 'normal';
  if (!part || !['normal', 'superior'].includes(rarity) || socketCount < 2) return [];
  const wallet = (guild.runes && guild.runes.inventory) || {};
  return RuneWordMod.RUNE_WORDS.filter((w) => w.part === part && w.sockets === socketCount)
    .map((w) => {
      const need = {}; for (const r of w.runes) need[r] = (need[r] || 0) + 1;
      const missing = Object.entries(need).filter(([id, n]) => Math.floor(num(wallet[id], 0)) < n).map(([id]) => id);
      return { id: w.id, name: w.name, runes: w.runes.slice(), can: missing.length === 0 && !(inst.b6RuneWord) && !(inst.b6Socketed && inst.b6Socketed.length), missing };
    });
}
export function b6RuneWordInsert(guild, inst, gear, runeIds, rng) {
  if (!guild.b6.runeWords) return { ok: false, reason: 'invalid_state' };
  const eq = rwEquipmentFor(inst, gear);
  if (!eq) return { ok: false, reason: 'invalid_part' };
  let rw = clone(guild.b6.runeWords);
  rw.equipment = { ...(rw.equipment || {}), [eq.id]: eq };
  rw = rwSyncWallet(guild, rw);
  const txId = 'rw:' + int(guild.b6.seq.tx, 0) + ':' + inst.uid;
  const res = RuneWordMod.insertRunes(rw, { txId, equipId: eq.id, runeIds: runeIds.map(String), rng });
  if (!res.ok) return res;
  guild.b6.seq.tx = int(guild.b6.seq.tx, 0) + 1;
  const nextRw = clone(res.state);
  // 모듈 장비 상태를 본체 인스턴스로 되돌린다(원장·지갑은 모듈 state에 유지)
  const saved = nextRw.equipment[eq.id];
  inst.b6Socketed = Array.isArray(saved.socketed) ? saved.socketed.slice() : [];
  inst.b6RuneWord = clone(saved.runeWord || null);
  guild.b6.runeWords = rwSyncWallet(guild, { ...nextRw, inventory: { runes: {}, silver: 0 } });
  rwWriteWallet(guild, nextRw);
  if (guild.runes) guild.runes.log = [...(guild.runes.log || []), '순서형 룬워드 ' + inst.uid + ' ' + runeIds.join('>') + (res.runewordId ? ' → ' + res.runewordId : '')].slice(-40);
  return { ...res, txId };
}
export function b6RuneWordReset(guild, inst, gear) {
  if (!guild.b6.runeWords) return { ok: false, reason: 'invalid_state' };
  const eq = rwEquipmentFor(inst, gear);
  if (!eq) return { ok: false, reason: 'invalid_part' };
  let rw = clone(guild.b6.runeWords);
  rw.equipment = { ...(rw.equipment || {}), [eq.id]: eq };
  rw = rwSyncWallet(guild, rw);
  const txId = 'rwx:' + int(guild.b6.seq.tx, 0) + ':' + inst.uid;
  const res = RuneWordMod.resetSockets(rw, { txId, equipId: eq.id });
  if (!res.ok) return res;
  guild.b6.seq.tx = int(guild.b6.seq.tx, 0) + 1;
  const nextRw = clone(res.state);
  const saved = nextRw.equipment[eq.id];
  inst.b6Socketed = Array.isArray(saved.socketed) ? saved.socketed.slice() : [];
  delete inst.b6RuneWord;
  guild.b6.runeWords = rwSyncWallet(guild, { ...nextRw, inventory: { runes: {}, silver: 0 } });
  rwWriteWallet(guild, nextRw);
  return res;
}
/** 장착 장비의 순서형 룬워드 보너스(스탯 키: atk/def/hp/mp/crit). */
export function b6RuneWordStatsOf(inst) {
  const out = { atk: 0, def: 0, hp: 0, mp: 0, crit: 0 };
  if (!inst || !inst.b6RuneWord || inst.b6RuneWord.source !== RuneWordMod.SOURCE) return out;
  const b = RuneWordMod.computeRunewordBonuses(inst.b6RuneWord.id, { roll: num(inst.b6RuneWord.roll, 0.5), level: Math.max(1, Math.min(50, int(inst.lv, 0) + 1)) });
  if (!b || !b.ok) return out;
  for (const [k, v] of Object.entries(b.stats || {})) {
    const target = RW_STAT_MAP[k];
    if (target) out[target] += num(v, 0);
  }
  return out;
}

/* ── 비밀 심연 목장 · 우버 보스(#129) + 부적 가방 · 횃불(#130) ─────────────── */
export const B6_ITEM_LABEL = Object.freeze({
  relic_salt_bell: '소금 종', relic_moon_horn: '달빛 뿔', relic_abyss_hoof: '심연 발굽',
  key_of_dread: '공포의 열쇠', key_of_hate: '증오의 열쇠', key_of_ruin: '파멸의 열쇠',
});
export function b6GrantCowItem(guild, id, n = 1) {
  const st = clone(guild.b6.secretCow);
  st.inventory = { ...(st.inventory || {}) };
  st.inventory[id] = Math.floor(num(st.inventory[id], 0)) + Math.max(1, Math.floor(n));
  const norm = SecretCowMod.normalizeSecretCowState(st);
  if (!norm) return false;
  guild.b6.secretCow = norm;
  return true;
}
export function b6CowUnlock(guild) {
  const res = SecretCowMod.unlockSecretCow(clone(guild.b6.secretCow));
  if (res.ok) guild.b6.secretCow = clone(res.state);
  return res;
}
export function b6UberUnlock(guild) {
  const res = SecretCowMod.unlockUberTrial(clone(guild.b6.secretCow));
  if (res.ok) guild.b6.secretCow = clone(res.state);
  return res;
}
/** 우버 보스 처치 — 실제 fsm 처치 ID(killId)로만. #129 참 + #130 3보스 완료 횃불 정산. */
export function b6UberKill(guild, bossId, rng, killId) {
  const cow = SecretCowMod.recordUberKill(clone(guild.b6.secretCow), bossId, rng, { killId });
  if (!cow.ok) return cow;
  guild.b6.secretCow = clone(cow.state);
  // #130 3보스 완료 정산(별도 보상 ID) — 같은 killId 원장
  const trial = CharmBagMod.recordUberTrialBossKill(clone(guild.b6.charmBag), { trialId: 'uber_trial_1', bossId, killId }, rng);
  let torch = false;
  if (trial.ok) { guild.b6.charmBag = clone(trial.state); torch = !!trial.torchGranted; }
  return { ...cow, trial: trial.ok ? { completed: trial.completed, torchGranted: torch, duplicate: trial.duplicate } : null };
}
export function b6CharmPlace(guild, instanceId) {
  const res = CharmBagMod.placeCharmInBag(clone(guild.b6.charmBag), String(instanceId));
  if (res.ok) guild.b6.charmBag = clone(res.state);
  return res;
}
export function b6CharmRemove(guild, instanceId) {
  const res = CharmBagMod.removeCharmFromBag(clone(guild.b6.charmBag), String(instanceId));
  if (res.ok) guild.b6.charmBag = clone(res.state);
  return res;
}
export function b6CharmDiscard(guild, instanceId) {
  const res = CharmBagMod.discardCharm(clone(guild.b6.charmBag), String(instanceId));
  if (res.ok) guild.b6.charmBag = clone(res.state);
  return res;
}
/** 전용 부적 지급(보스/업적 경로에서만 호출). instanceId 는 고유해야 한다. */
export function b6CharmGrantUnique(guild, charmId, instanceId, rng) {
  const res = CharmBagMod.grantUniqueCharm(clone(guild.b6.charmBag), String(charmId), String(instanceId), rng);
  if (res.ok) guild.b6.charmBag = clone(res.state);
  return res;
}
/** 일반 부적(소/중/대) 획득 — killId 결정론 시드로 굴린다. */
export function b6CharmGrantGeneric(guild, instanceId, rng) {
  const r = typeof rng === 'function' ? rng() : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  const sizes = ['small', 'large', 'grand'];
  const size = sizes[Math.min(2, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * 3)))];
  const spec = CharmBagMod.makeCharmInstance({ instanceId: String(instanceId), charmId: 'charm_' + size + '_' + instanceId, name: (size === 'small' ? '소형' : size === 'large' ? '대형' : '거대') + ' 부적', size, rarity: 'magic', ...genericCharmRoll(rng) });
  if (!spec) return { ok: false, reason: 'invalid_charm' };
  const res = CharmBagMod.addCharm(clone(guild.b6.charmBag), spec);
  if (res.ok) guild.b6.charmBag = clone(res.state);
  return res;
}
function genericCharmRoll(rng) {
  const d = (fallback) => { const v = typeof rng === 'function' ? rng() : rng && typeof rng.next === 'function' ? rng.next() : NaN; return Number.isFinite(v) ? Math.min(0.999999, Math.max(0, v)) : fallback; };
  return {
    charmAllSkills: 0, charmStrength: Math.floor(d(0.2) * 8), charmDexterity: Math.floor(d(0.2) * 8),
    charmVitality: Math.floor(d(0.2) * 8), charmEnergy: Math.floor(d(0.2) * 8), charmAllResist: Math.floor(d(0.2) * 16),
    charmLife: Math.floor(d(0.3) * 46), charmMana: Math.floor(d(0.3) * 60), charmExperienceBonusPct: 0,
    charmMagicFindPct: Math.floor(d(0.2) * 16), charmGoldFindPct: Math.floor(d(0.2) * 41),
  };
}

/* ── 크래프트(#131) ─────────────────────────────────────────────────────── */
/** 승리·층 정산에서 나오는 크래프트 재료(매직 장비·룬·최상급 보석·주얼)를 1묶음 지급한다. */
export function b6GrantCraftKit(guild, rng) {
  const recipes = CraftedMod.CRAFTED_RECIPES;
  const d = () => { const v = typeof rng === 'function' ? rng() : rng && typeof rng.next === 'function' ? rng.next() : 0.5; return Number.isFinite(v) ? Math.min(0.999999, Math.max(0, v)) : 0.5; };
  const recipe = recipes[Math.floor(d() * recipes.length)] || recipes[0];
  const st = clone(guild.b6.crafted);
  const seq = int(guild.b6.seq.craft, 0) + 1;
  guild.b6.seq.craft = seq;
  const items = [
    ...(st.items || []),
    { instanceId: 'mat_eq_' + seq, kind: 'equipment', slot: recipe.slot === 'helm' ? 'helm' : recipe.slot, grade: 'magic', itemLevel: 24 },
    { instanceId: 'mat_rune_' + seq, kind: 'rune', runeId: recipe.runeId },
    { instanceId: 'mat_gem_' + seq, kind: 'gem', gemId: recipe.gemId },
    { instanceId: 'mat_jewel_' + seq, kind: 'jewel', jewelId: 'jewel_salt_' + seq },
  ];
  st.items = items.slice(-80);
  const norm = CraftedMod.normalizeCraftedState(st);
  if (!norm) return { ok: false, reason: 'invalid_state' };
  guild.b6.crafted = norm;
  return { ok: true, recipeId: recipe.id, name: recipe.name, items: items.slice(-4) };
}
export function b6CraftRecipe(guild, recipeId, rng) {
  const clean = CraftedMod.normalizeCraftedState(clone(guild.b6.crafted));
  if (!clean) return { ok: false, reason: 'invalid_state' };
  const recipe = CraftedMod.getRecipe(String(recipeId));
  if (!recipe) return { ok: false, reason: 'unknown_recipe' };
  // 이 레시피와 같은 구성의 미소비 재료 묶음을 찾는다.
  const pick = (pred) => clean.items.find((it) => pred(it) && !CraftedMod.isInstanceConsumed(clean, it.instanceId));
  const equipment = pick((it) => it.kind === 'equipment' && it.slot === recipe.slot && it.grade === 'magic');
  const rune = pick((it) => it.kind === 'rune' && it.runeId === recipe.runeId);
  const gem = pick((it) => it.kind === 'gem' && it.gemId === recipe.gemId);
  const jewel = pick((it) => it.kind === 'jewel');
  if (!equipment || !rune || !gem || !jewel) {
    return { ok: false, reason: 'missing_material', missing: [!equipment && 'magic 장비', !rune && '룬', !gem && '최상급 보석', !jewel && '주얼'].filter(Boolean) };
  }
  const craftId = 'craft-' + int(guild.b6.seq.craft, 0) + 1;
  const res = CraftedMod.craftItem(clean, recipe.id, { equipmentInstanceId: equipment.instanceId, runeInstanceId: rune.instanceId, gemInstanceId: gem.instanceId, jewelInstanceId: jewel.instanceId }, rng, { craftId });
  if (!res.ok) return res;
  guild.b6.seq.craft = int(guild.b6.seq.craft, 0) + 1;
  guild.b6.crafted = clone(res.state);
  return res;
}
export function b6CraftDispose(guild, instanceId) {
  const res = CraftedMod.disposeCraftedItem(clone(guild.b6.crafted), String(instanceId));
  if (res.ok) guild.b6.crafted = clone(res.state);
  return res;
}

/* ── 웨이포인트 · 관문 유물(#132) ─────────────────────────────────────────── */
/** 보스 처치 기록을 웨이포인트 원장에 남긴다(단일 원천). recordId 는 'boss:...' 고유 ID. */
export function b6WaypointBoss(guild, bossId, recordId) {
  const res = WaypointsMod.recordBossDefeat(clone(guild.b6.waypoints), bossId, { recordId: recordId || ('boss:' + bossId) });
  if (res.ok) guild.b6.waypoints = clone(res.state);
  return res;
}
/** 퀘스트 완료·구역 정화가 발급한 근거 기록을 등록한다(지어낸 문자열 불가). */
export function b6WaypointBasis(guild, waypointId, basisId, kind) {
  const res = WaypointsMod.recordUnlockBasis(clone(guild.b6.waypoints), waypointId, { basisId: String(basisId), kind: kind === 'quest' ? 'quest' : 'battle' });
  if (res.ok) guild.b6.waypoints = clone(res.state);
  return res;
}
export function b6WaypointUnlock(guild, silver, waypointId, basisId) {
  const st = clone(guild.b6.waypoints);
  st.silver = num(silver, 0);
  const res = WaypointsMod.unlockWaypoint(st, waypointId, { basisId: String(basisId) });
  if (!res.ok) return res;
  guild.b6.waypoints = clone(res.state);
  return res;
}
export function b6WaypointTravel(guild, silver, waypointId, moveId) {
  const st = clone(guild.b6.waypoints);
  st.silver = num(silver, 0);
  const res = WaypointsMod.travelToWaypoint(st, waypointId, moveId ? { moveId } : {});
  if (!res.ok) return res;
  guild.b6.waypoints = clone(res.state);
  return res;
}
export function b6WaypointRelic(guild, relicId) {
  const res = WaypointsMod.assembleRelic(clone(guild.b6.waypoints), relicId);
  if (res.ok) guild.b6.waypoints = clone(res.state);
  return res;
}

/* ── 시체 회수 · 영혼석(#140) ────────────────────────────────────────────── */
function corpseZoneOf(run) {
  if (!run) return { act: 1, zoneId: 'field_0' };
  if (run.field != null) return { act: Math.max(1, Math.min(4, int(run.field, 0) + 1)), zoneId: 'field_' + int(run.field, 0) };
  const act = Math.max(1, Math.min(4, int(run.floor, 1)));
  return { act, zoneId: 'floor_' + act };
}
/** DUNGEON_DEFEAT — 소수 은화를 보존하며 센트 단위 10% 패널티만 반영한다(DOT #140). */
export function b6OnDeath(guild, state, { deathId, turn, equipmentIds, x, y }) {
  const rpg = state.rpg || {};
  const dg = rpg.dungeon || {};
  const run = dg.activeRun || {};
  const silver = num(state.silver, 0);
  const { act, zoneId } = corpseZoneOf(run);
  const exp = int(rpg.chars && rpg.chars.asel ? rpg.chars.asel.xp : 0, 0);
  const prev = guild.b6.corpse;
  let cur = prev;
  if (!cur) cur = CorpseMod.createCorpseRecoveryState({ level: 1, exp, levelFloorExp: 0, silver: floorCentsSilver(silver) / 100, locationKind: 'town', act, zoneId: null });
  // 모듈 상태의 은화를 현재 잔액의 센트 부분과 맞춘다(센트 미만 나머지는 본체에 그대로 남는다).
  cur = clone(cur);
  cur.player.exp = Math.max(cur.player.exp, exp);
  cur.player.silverCents = floorCentsSilver(silver);
  if (!cur.alive) {
    const rs = CorpseMod.respawnInTown(cur, { eventId: 'respawn:' + deathId, turn: int(cur.lastTurn, 0) + 1 });
    if (rs.ok) cur = clone(rs.state);
  }
  if (cur.location.kind !== 'field' || cur.location.act !== act || cur.location.zoneId !== zoneId) {
    const en = CorpseMod.enterField(cur, { eventId: 'enter:' + deathId, act, zoneId, turn: int(cur.lastTurn, 0) });
    if (en.ok) cur = clone(en.state);
  }
  const res = CorpseMod.applyDeath(cur, { deathId, act, zoneId, x: num(x, 0), y: num(y, 0), turn: Math.max(1, int(turn, 1)), equipmentIds: Array.isArray(equipmentIds) ? equipmentIds : [] });
  if (!res.ok) return { ok: false, reason: res.reason };
  guild.b6.corpse = clone(res.state);
  return { ok: true, penalty: res.penalty, corpse: res.corpse, deathId };
}
/** 시체 회수 — 현재 필드의 미회수 시체에서 손실 은화의 75%를 되찾는다. */
export function b6RecoverCorpse(guild, state, run) {
  const cur = guild.b6.corpse;
  if (!cur) return { ok: false, reason: 'no_corpse' };
  const corpse = Object.values(cur.corpses || {}).find((c) => c.status === 'unrecovered');
  if (!corpse) return { ok: false, reason: 'no_corpse' };
  if (!run || run.field == null) return { ok: false, reason: 'corpse_not_here' };
  const { act, zoneId } = corpseZoneOf(run);
  if (corpse.act !== act || corpse.zoneId !== zoneId) return { ok: false, reason: 'corpse_not_here' };
  let me = clone(cur);
  if (!me.alive) { const rs = CorpseMod.respawnInTown(me, { eventId: 'respawn-r:' + corpse.deathId, turn: int(me.lastTurn, 0) + 1 }); if (rs.ok) me = clone(rs.state); }
  if (me.location.kind !== 'field' || me.location.act !== act || me.location.zoneId !== zoneId) {
    const en = CorpseMod.enterField(me, { eventId: 'enter-r:' + corpse.deathId, act, zoneId, turn: int(me.lastTurn, 0) });
    if (en.ok) me = clone(en.state);
  }
  const res = CorpseMod.recoverCorpse(me, { corpseId: corpse.corpseId, recoveryId: 'recover:' + corpse.deathId, turn: int(me.lastTurn, 0) + 1 });
  if (!res.ok) return res;
  guild.b6.corpse = clone(res.state);
  return { ok: true, reward: res.reward, corpse: res.corpse };
}
/** 레벨업 동기화(단조 증가만). */
export function b6CorpseSyncLevel(guild, level, levelFloorExp) {
  if (!guild.b6.corpse) return { ok: false, reason: 'no_state' };
  const res = CorpseMod.syncLevel(guild.b6.corpse, { level: int(level, 1, 1), levelFloorExp: int(levelFloorExp, 0) });
  if (res.ok) guild.b6.corpse = clone(res.state);
  return res;
}

/* ── 정예 팩(#141) ───────────────────────────────────────────────────────── */
/** 층 진입 시 정예 팩 1개를 결정론 시드로 소환한다(층 2 이상). */
export function b6SpawnElitePack(guild, { floor, difficulty, enemyType, baseMonster, position, seed, packId, kind }) {
  const res = ElitesMod.spawnElitePack(clone(guild.b6.elites), {
    packId: String(packId), kind: kind || 'champion', floor: int(floor, 2, 1), difficulty: difficulty || 'normal', zoneId: null,
    baseMonster: { typeId: String(enemyType), maxHp: num(baseMonster && baseMonster.maxHp, 90), damage: num(baseMonster && baseMonster.damage, 8), xp: int(baseMonster && baseMonster.xp, 10), silver: int(baseMonster && baseMonster.silver, 5) },
    position: { x: num(position && position.x, 0), y: num(position && position.y, 0) }, seed: String(seed), affixIds: [],
  });
  if (res.ok && !res.duplicate) guild.b6.elites = clone(res.state);
  return res;
}
/** 정예 개체 처치 정산(처치 ID 멱등). */
export function b6EliteDeath(guild, packId, monsterId, deathId) {
  const res = ElitesMod.recordMonsterDeath(clone(guild.b6.elites), { packId: String(packId), monsterId: String(monsterId), deathId: String(deathId) });
  if (res.ok) guild.b6.elites = clone(res.state);
  return res;
}
export function b6ActiveElitePack(guild) {
  const packs = (guild.b6.elites && guild.b6.elites.packs) || [];
  for (let i = packs.length - 1; i >= 0; i -= 1) {
    const p = packs[i];
    if (p.monsters.some((m) => m.alive)) return p;
  }
  return null;
}

/* ── 스킬 시너지 트리(#142) ──────────────────────────────────────────────── */
/** 본체 레벨·직업·은화에 맞춰 상태를 동기화(센트 부분만)하고 돌려준다. */
export function b6SkillTreeSync(guild, state) {
  const rpg = state.rpg || {};
  const cls = skillClassOf(rpg.heroClass);
  const exp = int(rpg.chars && rpg.chars.asel ? rpg.chars.asel.xp : 0, 0);
  const table = [0, 25, 60, 110, 175, 255, 350, 460, 585, 725];
  let level = 1; for (let i = 1; i < table.length; i += 1) if (exp >= table[i]) level = i + 1;
  const silverCents = floorCentsSilver(state.silver);
  const cur = guild.b6.skillTree;
  if (!cur) {
    const made = SkillTreeMod.createState({ classId: cls, level, skillPoints: Math.max(1, level - 1), silver: silverCents / 100 });
    guild.b6.skillTree = made.ok ? clone(made.state) : null;
    if (!made.ok) return null;
  }
  let st = clone(guild.b6.skillTree);
  // 레벨 1 첫 캐릭터도 최소 1포인트로 스킬 트리를 체험할 수 있게 한다(투자 내역 없을 때만 1회 보정).
  if (st.level === 1 && st.grantedPoints === 0 && Object.keys(st.invested || {}).length === 0) {
    const made0 = SkillTreeMod.createState({ classId: st.classId, level: 1, skillPoints: 1, silver: silverCents / 100 });
    if (made0.ok) st = clone(made0.state);
  }
  if (st.classId !== cls) {
    // 직업이 바뀐 저장은 새 직업 트리로 다시 연다(레벨·지급 포인트는 승계)
    const made = SkillTreeMod.createState({ classId: cls, level, skillPoints: Math.min(200, Math.max(0, level - 1)), silver: silverCents / 100 });
    st = made.ok ? clone(made.state) : st;
  }
  if (level > st.level) { const g = SkillTreeMod.gainLevels(st, { opId: 'lvl:' + cls + ':' + level, levels: level - st.level }); if (g.ok) st = clone(g.state); }
  // DOT #142 계약: 스킬 트리 state 는 스키마 외 키를 허용하지 않는다(validateState unknown_key) → silverCents 를 붙이지 않는다.
  guild.b6.skillTree = st;
  return st;
}
export function b6SkillInvest(guild, state, skillId) {
  const st = b6SkillTreeSync(guild, state);
  if (!st) return { ok: false, reason: 'invalid_state' };
  const res = SkillTreeMod.investPoint(st, { opId: 'inv:' + int(guild.b6.seq.tx, 0), skillId: String(skillId), points: 1 });
  if (res.ok) { guild.b6.seq.tx = int(guild.b6.seq.tx, 0) + 1; guild.b6.skillTree = clone(res.state); }
  return res;
}
export function b6SkillRespec(guild, state) {
  const st = b6SkillTreeSync(guild, state);
  if (!st) return { ok: false, reason: 'invalid_state' };
  const res = SkillTreeMod.respec(st, { opId: 'respec:' + int(guild.b6.seq.tx, 0) });
  if (res.ok) { guild.b6.seq.tx = int(guild.b6.seq.tx, 0) + 1; guild.b6.skillTree = clone(res.state); }
  return res;
}
export function b6SkillBonuses(guild, state) {
  const st = guild.b6.skillTree;
  if (!st) return { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, speed: 0 };
  let pb = null; try { pb = SkillTreeMod.passiveBonuses(st, {}); } catch (e) { pb = null; }
  const t = (pb && pb.totals) || {};
  return { atk: num(t.atk), def: num(t.def), hp: num(t.hp), mp: num(t.mp), crit: num(t.crit), speed: num(t.speed) };
}

/* ── TC/MF 드롭 테이블(#143) ─────────────────────────────────────────────── */
const LOOT_TIER_GRADE = Object.freeze({ normal: 'common', magic: 'common', rare: 'rare', set: 'legendary', unique: 'legendary' });
const LOOT_KIND_SLOT = Object.freeze({ weapon: 'weapon', armor: 'armor', shield: 'armor', helm: 'helmet', gloves: 'gloves', boots: 'boots', belt: 'boots', amulet: 'ring', ring: 'ring' });
export const LOOT_RUNE_TIER = Object.freeze({ el: 'ember', eld: 'salt', tir: 'wind', nef: 'stone', eth: 'tide', ith: 'grove', tal: 'iron', ral: 'silver', ort: 'gold', thul: 'moon', amn: 'star', sol: 'abyss', shael: 'dawn', dol: 'fate', hel: 'crown', io: 'crown', lum: 'crown', ko: 'crown' });
/** 처치 1건의 TC 드롭을 결정론 시드로 생성해 보너스 상자(b6.lootBox)에 쌓는다. 본체 드롭과 분리되어 기존 밸런스를 흔들지 않는다. */
export function b6LootForKill(guild, { killId, rank, act, magicFind }) {
  const res = LootMod.generateDropForKill(clone(guild.b6.loot), { killId: String(killId), rank, act: int(act, 1, 1, 4), magicFind: num(magicFind, 0) }, { seed: 'tc|' + killId });
  if (!res.ok || res.duplicate) return res;
  guild.b6.loot = clone(res.state);
  const box = [...(guild.b6.lootBox || [])];
  for (const d of res.drops) box.push({ dropId: d.dropId, kind: d.kind, grade: d.grade, detail: d.detail || null, itemLevel: d.itemLevel, treasureClassId: d.treasureClassId, monsterRank: d.monsterRank, status: 'available' });
  guild.b6.lootBox = box.slice(-60);
  return res;
}
/** 보너스 상자에서 드롭 1개 획득 — consumeDrop 1회 멱등 원장. 획득 결과(장비/룬)를 돌려준다. */
export function b6LootTake(guild, dropId, method) {
  const res = LootMod.consumeDrop(clone(guild.b6.loot), { dropId: String(dropId), method: method || 'manual_pickup' });
  if (!res.ok) return res;
  // #659 — 이미 소비된 dropId는 지급 근거(entry) 없이 그대로 돌려준다(재지급·box fallback 금지).
  if (res.duplicate) return { ...res, entry: null };
  guild.b6.loot = clone(res.state);
  const box = [...(guild.b6.lootBox || [])];
  const i = box.findIndex((d) => d.dropId === dropId);
  let entry = i >= 0 ? box[i] : null;
  if (i >= 0) box[i] = { ...box[i], status: 'consumed' };
  guild.b6.lootBox = box.slice(-60);
  if (!entry && res.item) entry = res.item;
  return { ...res, entry };
}

/* ── 야외 필드 이벤트 · 상자(#144) ───────────────────────────────────────── */
export const MAP_EVENT_FIELD_IDS = Object.freeze(['blood_wastes', 'cursed_forest', 'hell_wasteland']);
/** 승리·층 정산에서 발급하는 키/성물 회전 목록(6승리로 목장·우버 모두 열림). */
export const B6_KEY_CYCLE = Object.freeze(['relic_salt_bell', 'key_of_dread','relic_moon_horn', 'key_of_hate', 'relic_abyss_hoof', 'key_of_ruin']);
/** 세트/유니크 승리 보상 후보. */
export function b6GrantNextSu(guild, seedNum) {
  const all = [...SetUniquesMod.SU_UNIQUES.map((u) => u.id), ...SetUniquesMod.SU_SET_PIECES.map((p) => p.id)];
  const owned = guild.b6.su.owned || [];
  const un = all.filter((id) => !owned.includes(id));
  if (!un.length) return null;
  const id = un[int(seedNum, 0) % un.length];
  guild.b6.su.owned = [...owned, id].slice(-40);
  return id;
}
export function b6MapEventSpawn(guild, fieldIndex, nowMs, rng, seedKey) {
  if (!guild.b6.mapEvents) return { ok: false, reason: 'invalid_state' };
  const fieldId = MAP_EVENT_FIELD_IDS[Math.max(0, Math.min(2, int(fieldIndex, 0)))];
  const kind = MapEventsMod.rollMapEventKind(fieldId, rng);
  if (!kind) return { ok: false, reason: 'invalid_rng' };
  const n = int(guild.b6.seq.event, 0) + 1;
  const eventId = 'map_' + (seedKey || 'evt') + '_' + n;
  const res = MapEventsMod.spawnMapEvent(clone(guild.b6.mapEvents), { eventId, fieldId, kind, nowMs: int(nowMs, 0), rng });
  if (!res.ok) return res;
  guild.b6.seq.event = n;
  guild.b6.mapEvents = clone(res.state);
  return res;
}
export function b6MapEventOpen(guild, eventId, nowMs) {
  const res = MapEventsMod.openMapChest(clone(guild.b6.mapEvents), String(eventId), int(nowMs, 0));
  if (res.ok && res.state) guild.b6.mapEvents = clone(res.state);
  return res;
}
/** 웨이브 처치 기록 — eventId+killId 묶음으로 한 처치가 다른 이벤트에 재사용되지 않게 한다(#144 DOT 보완). */
export function b6MapEventKill(guild, eventId, killId, nowMs) {
  const used = guild.b6.mapEventKills || {};
  const key = String(eventId) + '|' + String(killId);
  if (used[key]) return { ok: false, reason: 'kill_already_used', duplicate: true };
  const res = MapEventsMod.recordMapEventKill(clone(guild.b6.mapEvents), String(eventId), { killId: String(killId), nowMs: int(nowMs, 0) });
  if (res.ok && res.state) {
    guild.b6.mapEvents = clone(res.state);
    guild.b6.mapEventKills = { ...used, [key]: true };
  }
  return res;
}
export function b6MapEventSettle(guild, eventId) {
  const desc = MapEventsMod.getMapEventDescriptor(guild.b6.mapEvents, String(eventId));
  if (!desc) return { ok: false, reason: 'no_descriptor' };
  const res = MapEventsMod.settleMapEventDescriptor(clone(guild.b6.mapEvents), desc);
  if (res.ok) guild.b6.mapEvents = clone(res.state);
  return res;
}
export function b6MapEventLeave(guild, fieldIndex, nowMs) {
  if (!guild.b6.mapEvents) return { ok: false, reason: 'invalid_state' };
  const fieldId = MAP_EVENT_FIELD_IDS[Math.max(0, Math.min(2, int(fieldIndex, 0)))];
  const res = MapEventsMod.leaveMapField(clone(guild.b6.mapEvents), fieldId, int(nowMs, 0));
  if (res.ok && res.state) guild.b6.mapEvents = clone(res.state);
  return res;
}
export function b6ActiveMapEvents(guild) {
  const ev = (guild.b6.mapEvents && guild.b6.mapEvents.events) || {};
  return Object.values(ev).filter((e) => e.status === 'spawned' || e.status === 'active' || e.status === 'completed');
}

/* ── Act 모험 일지(#145) ─────────────────────────────────────────────────── */
export function b6JourneyPush(guild, kind, record) {
  const src = guild.b6.journeySource;
  if (!src || !Array.isArray(src[kind])) return;
  const rid = record && (record.recordId || record.receiptId || record.timerRecordId || record.dropId);
  if (rid && src[kind].some((x) => x && (x.recordId === rid || x.receiptId === rid || x.timerRecordId === rid || x.dropId === rid))) return;
  src[kind] = [...src[kind], record].slice(-300);
}
export function b6JourneyView(guild) {
  const res = JourneyMod.getJourneyLog(guild.b6.journey, guild.b6.journeySource);
  return res && res.ok ? res.view : null;
}
export function b6JourneyClaim(guild, milestoneId) {
  const res = JourneyMod.claimJourneyMilestone(guild.b6.journey, guild.b6.journeySource, String(milestoneId));
  if (res.ok && !res.duplicate) guild.b6.journey = clone(res.state);
  return res;
}

/* ── 세트/유니크(#121) ───────────────────────────────────────────────────── */
export function b6SuGrant(guild, id) {
  const piece = SetUniquesMod.getSuSetPiece(id); const uniq = SetUniquesMod.getSuUnique(id);
  if (!piece && !uniq) return { ok: false, reason: 'unknown_id' };
  if (!guild.b6.su.owned.includes(id)) guild.b6.su.owned = [...guild.b6.su.owned, id].slice(-40);
  if (uniq) b6JourneyPush(guild, 'uniqueAcquisitions', { dropId: 'su:' + id, uniqueId: id, act: 1 });
  return { ok: true, id };
}
export function b6SuEquip(guild, id) {
  const piece = SetUniquesMod.getSuSetPiece(id); const uniq = SetUniquesMod.getSuUnique(id);
  const def = piece || uniq;
  if (!def) return { ok: false, reason: 'unknown_id' };
  if (!guild.b6.su.owned.includes(id)) return { ok: false, reason: 'not_owned' };
  guild.b6.su.equipped = { ...guild.b6.su.equipped, [def.slot]: id };
  return { ok: true, slot: def.slot, id };
}
export function b6SuUnequip(guild, slot) { const e = { ...guild.b6.su.equipped }; delete e[slot]; guild.b6.su.equipped = e; return { ok: true }; }
export function b6SuBonuses(guild) {
  const eq = Object.values(guild.b6.su.equipped || {});
  if (!eq.length) return { stats: {}, active: [], sets: [], uniques: [] };
  const b = SetUniquesMod.computeSuBonuses(eq);
  return { stats: b.stats, active: b.sourceKeys, sets: b.sets, uniques: b.uniques, auras: b.auras };
}

/* ── 코덱스 태그 시너지(#113) — 장착 슬롯만 ───────────────────────────────── */
/** 장착 슬롯(6칸) + 세트/유니크 착용분에서만 태그를 모은다(가방 제외 — DOT #113). */
export function b6EquippedTags(state, guild) {
  const tags = [];
  const rpg = (state && state.rpg) || {};
  const dg = rpg.dungeon || {};
  const eq = dg.equipped || {};
  const inv = dg.inventory || [];
  const byUid = new Map(inv.map((it) => [it.uid, it]));
  const cls = (state && state.rpg && state.rpg.heroClass) || 'warrior';
  if (cls === 'warrior') tags.push('knight'); else if (cls === 'rogue') tags.push('rogue'); else if (cls === 'mage') tags.push('arcane'); else tags.push('nature');
  let anyLegend = false;
  for (const slot of Object.keys(eq)) {
    const uid = eq[slot]; if (!uid) continue;
    const inst = byUid.get(uid); if (!inst) continue;
    if (inst.rarity) {
      anyLegend = true; tags.push('legendary_set');
      const nm = String(inst.itemId || '').toLowerCase();
      if (/hell|ember|fire|flame/.test(nm)) tags.push('fire');
      if (/frost|ice|cold/.test(nm)) tags.push('frost');
      if (/storm|thunder|light/.test(nm)) tags.push('lightning');
      if (/poison|venom|plague/.test(nm)) tags.push('poison');
      if (/shadow|doom|dark|abyss/.test(nm)) tags.push('shadow');
      if (/holy|dawn|light/.test(nm)) tags.push('holy');
      if (/ring|signet|bell/.test(nm)) tags.push('crit');
      if (/cuirass|armor|grip|treads|crown/.test(nm)) tags.push('shield');
      if (/crown|vital/.test(nm)) tags.push('regen');
    } else if (Array.isArray(inst.runes) && inst.runes.length) {
      tags.push('runeword');
      for (const r of inst.runes) { if (r === 'ember') tags.push('fire'); if (r === 'salt') tags.push('nature'); if (r === 'moon' || r === 'star') tags.push('arcane'); if (r === 'abyss') tags.push('shadow'); }
    }
    if (inst.b6RuneWord) { tags.push('runeword'); }
    if (Array.isArray(inst.sockets) && inst.sockets.some(Boolean)) tags.push('gem');
  }
  for (const id of Object.values((guild.b6.su && guild.b6.su.equipped) || {})) {
    anyLegend = true; tags.push('legendary_set');
    const uniq = SetUniquesMod.getSuUnique(id);
    if (uniq) { if (uniq.slot === 'armor') tags.push('shield'); if (/ember/.test(id)) tags.push('fire'); if (/frost/.test(id)) tags.push('frost'); if (/blood/.test(id)) tags.push('blood'); if (/tide/.test(id)) tags.push('arcane'); if (/wind/.test(id)) tags.push('speed'); if (/warden/.test(id)) tags.push('shield'); }
    if (uniq && uniq.effect) { if (uniq.effect.kind === 'lifesteal' || uniq.effect.kind === 'bleed_on_crit') tags.push('lifesteal'); if (uniq.effect.kind === 'thorns') tags.push('thorns'); if (uniq.effect.kind === 'burn_on_hit') tags.push('fire'); if (uniq.effect.kind === 'move_speed') tags.push('speed'); }
    b6JourneyPush(guild, 'uniqueAcquisitions', { dropId: 'su:' + id, uniqueId: id, act: 1 });
  }
  if (anyLegend) tags.push('legendary_set');
  return tags;
}
export function b6SynergyView(state, guild) {
  const tags = b6EquippedTags(state, guild);
  const r = SynergyMod.computeSynergies(tags);
  return { tags: r.tags, active: r.active, activeSynergies: r.activeSynergies, stats: r.stats };
}

/* ── 장비 비교(#146) — 공용 playerStats 복제 상태로 전/후 계산 ─────────────── */
/** 반환: { ok, before, after, deltas, scoreBefore, scoreAfter, deltaScore, isUpgrade, label } — 점수만으로 자동 장착하지 않는다. */
export function b6CompareEquip(state, uid, RulesPlayerStats, RulesGearOf) {
  const dg = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon : null;
  if (!dg || !uid) return { ok: false, reason: 'no_state' };
  const inv = dg.inventory || [];
  const inst = inv.find((it) => it.uid === uid);
  if (!inst) return { ok: false, reason: 'not_owned' };
  const gear = RulesGearOf(inst);
  if (!gear) return { ok: false, reason: 'no_gear' };
  const before = RulesPlayerStats(state);
  const cloneState = JSON.parse(JSON.stringify(state));
  cloneState.rpg.dungeon.equipped[gear.slot] = uid;
  const after = RulesPlayerStats(cloneState);
  const cls = compareClassOf(state.rpg.heroClass);
  const scoreBefore = ItemCompareMod.combatScore(before, cls);
  const scoreAfter = ItemCompareMod.combatScore(after, cls);
  const deltaScore = Math.round((scoreAfter - scoreBefore) * 10) / 10;
  const d = (k) => Math.round((num(after[k]) - num(before[k])) * 1000) / 1000;
  const deltas = { atk: d('atk'), def: d('def'), maxHp: d('maxHp'), maxMp: d('maxMp'), crit: d('crit'), moveSpeed: d('moveSpeed') };
  const already = dg.equipped[gear.slot] === uid;
  const isUpgrade = !already && deltaScore > 0.05;
  const label = already ? '' : (isUpgrade ? '▲ 실제 스탯 기준 추천 · 전투력 ' + (deltaScore >= 0 ? '+' : '') + deltaScore + '점' : (deltaScore < -0.05 ? '▼ 실제 스탯 기준 현 장비가 더 좋음 · 전투력 ' + deltaScore + '점' : '± 실제 스탯 기준 동등 · 전투력 ' + deltaScore + '점'));
  return { ok: true, before, after, deltas, scoreBefore, scoreAfter, deltaScore, isUpgrade, label, slot: gear.slot };
}

/* ── 현재 장착 상태의 실제 전투력 점수(교체 전후 비교·토스트 표시용) ──────────────── */
export function b6CombatScoreOf(state, RulesPlayerStats) {
  if (!state || !state.rpg || typeof RulesPlayerStats !== 'function') return null;
  const cls = compareClassOf(state.rpg.heroClass);
  return Math.round(ItemCompareMod.combatScore(RulesPlayerStats(state), cls) * 10) / 10;
}

/* ── 보유 장비 일괄 자동장착 계획 — 공용 playerStats·item_compare_score(Z2) 기준 ──────────
 * 사용자가 [⚡ 자동장착]을 누를 때만 호출한다(비교 패널 표시만으로 자동 장착하지 않는 #146 표시 규칙 유지).
 * 후보를 가상 상태에 순차 반영하며 매 단계 실제 combatScore(RulesPlayerStats)가 직전보다 오를 때만
 * 채택한다. 한 부위씩 바꾸면 올라도 세트 2·4단계 해체나 태그 시너지 상실로 둘 다 바꾸면 전체
 * 점수가 떨어지는 조합은 채택하지 않는다. 세트 2부위 동시 완성처럼 함께 바꿔야 오르는 조합은
 * 같은 세트 후보 쌍을 별도로 검토한다. 최종 finalScore - initialScore 가 실제로 양수일 때만
 * picks 를 돌려주며, scoreAfter/deltaScore 는 교체 전후 전체 실제 점수 차이다.
 * 상태는 바꾸지 않는다. 호출자(dungeon_ui)가 기존 DUNGEON_EQUIP 규칙을 uid별로 그대로 적용한다.
 * 반환: { ok, classId, scoreBefore, scoreAfter, deltaScore, picks:[{ slot, uid, itemId, name, grade, fromUid, deltaScore, scoreAfter }] } */
export function b6AutoEquipPlan(state, RulesPlayerStats, RulesGearOf) {
  const dg = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon : null;
  if (!dg || typeof RulesPlayerStats !== 'function' || typeof RulesGearOf !== 'function') return { ok: false, reason: 'no_state', picks: [] };
  const inv = Array.isArray(dg.inventory) ? dg.inventory : [];
  const equipped = dg.equipped || {};
  const slots = ['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots'];
  const cls = compareClassOf(state.rpg && state.rpg.heroClass);
  const round1 = (v) => Math.round(v * 10) / 10;
  const eps = ItemCompareMod.UPGRADE_EPSILON;
  const scoreOf = (st) => ItemCompareMod.combatScore(RulesPlayerStats(st), cls);
  const initialScore = scoreOf(state);
  const scoreBefore = round1(initialScore);
  const cloneState = (src) => {
    const c = JSON.parse(JSON.stringify(src));
    if (!c.rpg.dungeon) c.rpg.dungeon = {};
    if (!c.rpg.dungeon.equipped) c.rpg.dungeon.equipped = {};
    return c;
  };
  const tryEquip = (baseState, entries) => {
    const trial = cloneState(baseState);
    for (const { slot, uid } of entries) trial.rpg.dungeon.equipped[slot] = uid;
    return { trial, score: scoreOf(trial) };
  };

  // 현재 장착 중이 아닌 보유 장비 후보를 슬롯별로 모은다(원본 상태는 건드리지 않는다).
  const equippedUids = new Set(slots.map((sl) => equipped[sl]).filter(Boolean));
  const itemsBySlot = new Map(slots.map((sl) => [sl, []]));
  const uniqueCands = [];
  for (const inst of inv) {
    if (!inst || !inst.uid || equippedUids.has(inst.uid)) continue;
    const gear = RulesGearOf(inst);
    if (!gear || !slots.includes(gear.slot)) continue;
    itemsBySlot.get(gear.slot).push(inst);
    uniqueCands.push({ inst, slot: gear.slot, setId: gear.setId || null });
  }

  let applied = cloneState(state);
  for (const sl of slots) if (applied.rpg.dungeon.equipped[sl] === undefined) applied.rpg.dungeon.equipped[sl] = null;
  let currentScore = initialScore;

  // 1) 슬롯 하나씩 순차 반영(좌표 상승) — 매 단계 appliedState 전체 점수가 실제로 오를 때만 채택.
  const sweepSlots = () => {
    let changed = true, guard = 0;
    while (changed && guard++ < 12) {
      changed = false;
      for (const slot of slots) {
        const curUid = applied.rpg.dungeon.equipped[slot] ?? null;
        const initUid = equipped[slot] ?? null;
        const optionUids = [];
        if (initUid !== curUid) optionUids.push(initUid);
        for (const inst of itemsBySlot.get(slot)) if (inst.uid !== curUid) optionUids.push(inst.uid);
        let bestScore = currentScore, bestTrial = null;
        for (const uid of optionUids) {
          const { trial, score } = tryEquip(applied, [{ slot, uid }]);
          if (score > bestScore + eps) { bestScore = score; bestTrial = trial; }
        }
        if (bestTrial) { applied = bestTrial; currentScore = bestScore; changed = true; }
      }
    }
  };
  sweepSlots();

  // 2) 세트 2부위 동시 교체 검토 — 한 부위씩은 내려가도 함께 바꾸면 세트가 완성되어 오르는 쌍.
  let pairChanged = true, pairGuard = 0;
  while (pairChanged && pairGuard++ < 4) {
    pairChanged = false;
    const bySet = new Map();
    for (const c of uniqueCands) {
      if (!c.setId) continue;
      if (!bySet.has(c.setId)) bySet.set(c.setId, []);
      bySet.get(c.setId).push(c);
    }
    let bestPair = null;
    for (const list of bySet.values()) {
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i], b = list[j];
          if (a.slot === b.slot) continue;
          if (applied.rpg.dungeon.equipped[a.slot] === a.inst.uid || applied.rpg.dungeon.equipped[b.slot] === b.inst.uid) continue;
          const { trial, score } = tryEquip(applied, [{ slot: a.slot, uid: a.inst.uid }, { slot: b.slot, uid: b.inst.uid }]);
          if (score > currentScore + eps && (!bestPair || score > bestPair.score)) bestPair = { trial, score };
        }
      }
    }
    if (bestPair) {
      applied = bestPair.trial;
      currentScore = bestPair.score;
      pairChanged = true;
      sweepSlots();
    }
  }

  const scoreAfter = round1(currentScore);
  const deltaScore = round1(currentScore - initialScore);
  if (!(deltaScore > eps)) return { ok: true, classId: cls, scoreBefore, scoreAfter: scoreBefore, deltaScore: 0, picks: [] };

  // 최종 장착 상태에서 실제로 바뀐 슬롯만 picks 로 만든다. 단계별 deltaScore 는
  // 초기 상태에서 picks 를 차례로 적용하며 잰 실제 점수 변화이고 합은 전체 차이와 같다.
  const finalBySlot = {};
  for (const slot of slots) {
    const f = applied.rpg.dungeon.equipped[slot] ?? null;
    const i = equipped[slot] ?? null;
    if (f !== i) finalBySlot[slot] = f;
  }
  const picks = [];
  const remaining = Object.keys(finalBySlot);
  let replay = cloneState(state);
  let prevScore = initialScore;
  while (remaining.length) {
    let bestIdx = 0, bestSc = -Infinity, bestTrial = null;
    for (let k = 0; k < remaining.length; k += 1) {
      const slot = remaining[k];
      const { trial, score } = tryEquip(replay, [{ slot, uid: finalBySlot[slot] }]);
      if (score > bestSc) { bestSc = score; bestIdx = k; bestTrial = trial; }
    }
    const slot = remaining.splice(bestIdx, 1)[0];
    const uid = finalBySlot[slot];
    const inst = inv.find((it) => it && it.uid === uid) || null;
    const gear = inst ? RulesGearOf(inst) : null;
    if (!inst || !gear) continue;
    picks.push({
      slot, uid, itemId: inst.itemId || '',
      name: inst.noviceName || gear.name || inst.itemId || inst.uid,
      grade: gear.grade || 'common', fromUid: equipped[slot] ?? null,
      deltaScore: round1(bestSc - prevScore), scoreAfter: round1(bestSc),
    });
    replay = bestTrial;
    prevScore = bestSc;
  }
  return { ok: true, classId: cls, scoreBefore, scoreAfter, deltaScore, picks };
}

/* ── 오디오 큐 · 자막(#110) / 오프라인 대사 팩(#111) ───────────────────────── */
/** 자막 타임라인에서 시각 t의 활성 자막(음소거여도 자막은 별도로 표시한다). */
export function b6SubtitleAt(scene, t) { return AudioCues.getActiveSubtitle(scene, num(t, 0)); }
/** 로컬 대사 폴백(키 없이 AI 없이도 플레이 가능). */
export function b6LoreLine(query, rng) { const r = LorePack.pickLine(query || {}); return r; }

/* ── 요약(UI·검수용) ─────────────────────────────────────────────────────── */
export function batch6Summary(guild) {
  const b6 = (guild && guild.b6) || createBatch6State();
  const nem = NemesisMod.summary(b6.nemesis);
  const hcHall = HardcoreMod.rankLadder(b6.hardcore.receipts || []);
  const wbCur = b6.worldBoss.current;
  const enc = b6.encounters.active;
  const storyDone = b6.story ? (b6.story.claimedQuestIds || []).length : 0;
  const charmOwned = (b6.charmBag.owned || []).length;
  const cowCharms = (b6.secretCow.charms || []).length;
  const craftedHeld = (b6.crafted.items || []).filter((it) => it.kind === 'equipment' && it.grade === 'crafted').length;
  const wp = b6.waypoints;
  const mapEv = b6ActiveMapEvents({ b6 });
  return {
    worldBoss: wbCur ? { eventId: wbCur.eventId, bossId: wbCur.bossId, status: wbCur.status, outcome: wbCur.outcome, hp: wbCur.hp, maxHp: wbCur.maxHp, gateHp: wbCur.gateHp, contribution: wbCur.contribution } : null,
    nemesis: { active: nem.activeCount, pending: nem.pendingRewards, highest: nem.highest ? nem.highest.title + ' Lv.' + nem.highest.level : null },
    hardcore: { active: !!b6.hardcore.active, ladder: hcHall.ranking ? hcHall.ranking.length : 0, records: Object.keys(b6.hardcore.records || {}).length },
    tavern: { winStreak: b6.tavern.winStreak || 0, pity: b6.tavern.pity || 0 },
    encounter: enc ? enc.encounterId : null,
    story: { done: storyDone, total: StoryQuestsMod.QUESTS.length },
    runeWords: { entries: b6.runeWords ? b6.runeWords.ledger.entries.length : 0 },
    secretCow: { unlocked: !!b6.secretCow.unlocked.secretCow, uber: !!b6.secretCow.unlocked.uberTrial, charms: cowCharms },
    charmBag: { owned: charmOwned, placed: (b6.charmBag.placedInstanceIds || []).length, torch: CharmBagMod.ownsCharm(b6.charmBag, CharmBagMod.TORCH_CHARM_ID) },
    crafted: { held: craftedHeld },
    waypoints: { unlocked: wp.unlockedWaypoints.length, bosses: wp.defeatedBosses.length, relics: wp.assembledRelics.length },
    mapEvents: mapEv.length,
    corpse: b6.corpse ? Object.values(b6.corpse.corpses || {}).filter((c) => c.status === 'unrecovered').length : 0,
    elites: b6ActiveElitePack({ b6 }) ? true : false,
    su: { owned: (b6.su.owned || []).length, equipped: Object.keys(b6.su.equipped || {}).length },
    lootBox: (b6.lootBox || []).filter((d) => d.status === 'available').length,
    journeyTitles: (b6.journey && b6.journey.claimed ? b6.journey.claimed.length : 0),
  };
}

/* ── Batch 6 온보딩 튜토리얼 · 초코 여신 ──────────────────────────── */
/** 현재 튜토리얼 단계(0 = 종료·건너뜀·완료). */
export function b6TutorialStep(guild) {
  const t = guild && guild.b6 && guild.b6.tutorial;
  if (!t || t.skipped || t.completed) return 0;
  return Math.max(1, Math.min(3, int(t.step, 1)));
}
export function b6TutorialSet(guild, patch) {
  if (!guild.b6.tutorial) guild.b6.tutorial = { step: 1, skipped: false, completed: false, talked: false, blessDay: null, blessBuff: null, relayDay: null, relayKills: 0, relayClaimed: false, noviceGranted: false };
  guild.b6.tutorial = { ...guild.b6.tutorial, ...patch };
  return guild.b6.tutorial;
}
/** 새 캐릭터 초보 장비 2점(수습 모험가의 투구 · 가죽 보호대)을 가방에 지급. 중복 지급 없음. */
export function b6GrantNoviceGear(state, guild) {
  const dg = state && state.rpg && state.rpg.dungeon;
  if (!dg) return { ok: false, added: 0 };
  dg.inventory = Array.isArray(dg.inventory) ? dg.inventory : [];
  const has = (tag) => dg.inventory.some((it) => it && it.novice === tag);
  let seq = Math.max(0, Math.floor(Number(dg.seq) || 0));
  let added = 0;
  const add = (tag, itemId, name) => {
    if (has(tag)) return;
    seq += 1; added += 1;
    dg.inventory.push({ uid: 'nv' + seq, itemId, lv: 0, novice: tag, noviceName: name });
  };
  add('helm', 'dg_c_helm', '수습 모험가의 투구');
  add('gloves', 'dg_c_gloves', '가죽 보호대');
  dg.seq = seq;
  if (guild && guild.b6 && guild.b6.tutorial) guild.b6.tutorial.noviceGranted = true;
  return { ok: true, added };
}
/** 초코 여신의 일일 축복 — dayKey당 1회 멱등. 홀수 날 공격력 +10%, 짝수 날 경험치 +15%. */
export function b6GoddessBless(guild, dayKey) {
  const t = guild.b6.tutorial;
  if (t.blessDay === dayKey) return { ok: true, duplicate: true, buff: t.blessBuff, dayKey };
  let n = 0;
  for (const ch of String(dayKey)) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  const buff = (n % 2 === 0) ? 'atk10' : 'xp15';
  b6TutorialSet(guild, { blessDay: dayKey, blessBuff: buff });
  return { ok: true, duplicate: false, buff, dayKey };
}
/** 오늘의 축복이 살아 있는지(dayKey 일치) — playerStats·XP 훅이 읽는다. */
export function b6BlessingOf(guild, dayKey) {
  const t = guild && guild.b6 && guild.b6.tutorial;
  if (!t || !t.blessDay || !t.blessBuff) return null;
  if (dayKey != null && t.blessDay !== dayKey) return null;
  return t.blessBuff;
}
/** 여신 릴레이 퀘스트 — 처치 3마리 (일일) */
export function b6GoddessRelayTick(guild, dayKey) {
  const t = guild.b6.tutorial;
  if (t.relayDay !== dayKey) b6TutorialSet(guild, { relayDay: dayKey, relayKills: 0, relayClaimed: false });
  if (!guild.b6.tutorial.relayClaimed) guild.b6.tutorial.relayKills = Math.min(3, int(guild.b6.tutorial.relayKills, 0) + 1);
  return guild.b6.tutorial;
}
export function b6GoddessRelayClaim(guild, dayKey) {
  const t = guild.b6.tutorial;
  if (t.relayDay !== dayKey || t.relayKills < 3) return { ok: false, reason: 'not_completed' };
  if (t.relayClaimed) return { ok: true, duplicate: true };
  b6TutorialSet(guild, { relayClaimed: true });
  return { ok: true, duplicate: false, silver: 30 };
}

export default {
  createBatch6State, normalizeBatch6State, nextSeq, batch6Summary, BATCH6_MODULES,
};
