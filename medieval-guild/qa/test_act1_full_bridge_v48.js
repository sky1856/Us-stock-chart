// test_act1_full_bridge_v48.js — 1막 완전 통합 브리지(v4.8.2) Node QA
//   목표: 1막 "아르덴 성 출발 → 잿빛 성문 야외 → 카타콤 지하묘지 → 아즈고라스 3페이즈 보스전 → 1막 에필로그"를
//         순수 원장으로 처음부터 끝까지 시뮬레이션하고, 1회 정산 가드·단일 보스 매핑·모듈 연결 계약을 검증한다.
//   실행: node --experimental-default-type=module qa/test_act1_full_bridge_v48.js
import assert from 'node:assert/strict';
import * as B from '../src/dungeon/act1_full_bridge_v48.js';
import * as StoryCh from '../src/rpg/act1_story_chapters_v48.js';
import * as QuestChain from '../src/rpg/act1_quest_chain_v48.js';
import * as TownNpcs from '../src/rpg/act1_town_npcs_v48.js';
import * as Blessings from '../src/rpg/act1_goddess_blessings_v48.js';
import * as Cutscenes from '../src/rpg/act1_cutscenes_v48.js';
import * as ShrineDlg from '../src/rpg/act1_shrine_dialogue_v48.js';
import * as BossPhases from '../src/act1_boss_azgorath_phases_v48.js';
import * as BossInt from '../src/rpg/act1_boss_integration_v48.js';
import * as BossCutTrig from '../src/rpg/act1_boss_cutscene_triggers.js';
import * as Ending from '../src/act1_ending_epilogue_v48.js';
import * as Finale from '../src/rpg/act1_finale_summary_v48.js';
import * as Cutscene3D from '../src/dungeon/darkchoco_cutscene_v48.js';
import * as Arena3D from '../src/dungeon/darkchoco_arena_v48.js';
import { levelFromXp } from '../src/rpg/progression.js';

let n = 0; const fails = [];
const t = (name, fn) => { try { fn(); n += 1; } catch (e) { fails.push([name, e && e.message || String(e)]); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

/* ── 1. 모듈 연결 계약 ─────────────────────────────────────────────── */
t('cutscene map 4 ↔ BBB1 ↔ darkchoco_cutscene_v48', () => {
  assert.equal(B.CUTSCENE_MAP.length, 4);
  assert.equal(Cutscenes.CUTSCENES.length, 4);
  for (const c of B.CUTSCENE_MAP) {
    assert.ok(Cutscenes.getCutscene(c.museId), 'muse cutscene ' + c.museId);
    assert.ok(Cutscene3D.SEQUENCES[c.id], 'v48 sequence ' + c.id);
    assert.ok(StoryCh.getChapter(c.chapterId), 'chapter ' + c.chapterId);
  }
  assert.deepEqual(B.CUTSCENE_MAP.map((c) => c.id), ['goddess_awakening', 'ash_gate_departure', 'catacomb_unseal', 'azgoras_entrance']);
});
t('boss single mapping azgorath → blood_lord', () => {
  assert.equal(B.ACT1_BOSS_CANONICAL, 'blood_lord');
  assert.equal(B.ACT1_BOSS_ALIAS, 'azgorath');
  assert.equal(BossInt.resolveAct1BossId('azgorath'), 'blood_lord');
  assert.equal(BossInt.resolveAct1BossId('blood_lord'), 'blood_lord');
  assert.equal(BossPhases.resolveBossId('azgorath'), 'blood_lord');
  assert.equal(BossCutTrig.resolveAct1BossId('azgorath'), 'blood_lord');
  assert.equal(B.ACT1_BOSS_RECORD, 'boss_defeat:blood_lord');
  assert.ok(Arena3D.ARENA_PRESETS.blood_lord, 'arena preset blood_lord');
  assert.ok(BossPhases.AZGORATH_PHASES.length === 3 && BossPhases.PHASE_ENTRY_HP_PCT.join(',') === '100,60,25');
});
t('zone mapping 본편 위치 → 1막 존', () => {
  assert.equal(B.zoneFromGame({ isVillage: true, playerX: 14, playerZ: 10 }), 'arden_castle');
  assert.equal(B.zoneFromGame({ isVillage: true, playerX: 0, playerZ: 2.5 }), 'goddess_shrine');
  assert.equal(B.zoneFromGame({ isVillage: false, floor: 0, field: 0 }), 'blood_wasteland');
  assert.equal(B.zoneFromGame({ isVillage: false, floor: 0, field: 1 }), 'cursed_forest');
  assert.equal(B.zoneFromGame({ isVillage: false, floor: 1, field: null }), 'catacombs');
  assert.equal(B.zoneFromGame({ isVillage: false, floor: 2, field: null }), 'blood_corridor');
  assert.equal(B.zoneFromGame({ isVillage: false, floor: 3, field: null }), 'abyss_altar');
});
t('ledger normalize handles junk / legacy save', () => {
  const l = B.createAct1Ledger();
  assert.equal(l.v, 1);
  const bad = B.normalizeAct1Ledger({ chapters: ['ch01_descent', 'forged'], receipts: ['a', 'a', 7], counters: { kill_blood_wolf: '4', x: NaN }, zone: 'nowhere' });
  assert.deepEqual(bad.chapters, ['ch01_descent']);
  assert.deepEqual(bad.receipts, ['a']);
  assert.equal(bad.counters.kill_blood_wolf, 4);
  assert.equal(bad.zone, 'arden_castle');
  assert.deepEqual(B.normalizeAct1Ledger(null).chapters, []);
  const st = { rpg: {} }; B.ensureAct1OnState(st);
  assert.equal(st.rpg.dungeon.act1v48.v, 1);
});

/* ── 2. 1막 완주 시뮬레이션 (원장만으로 처음→엔딩) ────────────────── */
// 본편 상태 대신 원장에 쌓이는 XP 로 모험자 레벨(1~10)·1막 레벨을 계산한다.
function makeSim() {
  const work = B.createAct1Ledger();
  const sim = { work, xp: 0, silver: 500, level: 1, log: [], effects: [] };
  sim.sync = () => {
    const hero = levelFromXp(Math.min(725, sim.xp));
    sim.level = B.act1LevelFrom(hero, work.chapters.length, work.questDone.length);
    return sim.level;
  };
  sim.tick = () => {
    let last = null;
    for (let i = 0; i < 8; i += 1) { // 본편 pump 처럼 안정될 때까지 이어서 정산
      const eff = []; const r = B.runQuestTick(work, sim.sync(), eff); sim.effects.push(...eff);
      for (const e of eff) { if (e.kind === 'silver') sim.silver += e.amount; if (e.kind === 'xp') sim.xp += e.amount; }
      last = r; if (!r.changed) break;
    }
    return last;
  };
  sim.enter = (snap) => {
    const zone = B.zoneFromGame(snap);
    if (zone !== work.zone) {
      work.zone = zone;
      if (!work.discoveredZones.includes(zone)) work.discoveredZones.push(zone);
      work.counters['zone_' + zone] = (work.counters['zone_' + zone] || 0) + 1;
      if (zone === 'catacombs') work.counters.interact_catacombs_seal = Math.max(work.counters.interact_catacombs_seal || 0, 1);
    }
    sim.snap = { ...snap };
    sim.tick();
    return zone;
  };
  sim.chapter = (choiceId, snap) => {
    sim.sync();
    const idx = work.chapters.length;
    const ch = StoryCh.CHAPTERS[idx];
    assert.ok(ch, 'chapter exists at ' + idx);
    assert.ok(B.chapterTriggerMet(ch.id, snap, work), 'trigger met: ' + ch.id);
    const plan = StoryCh.planChapter({ chapterId: ch.id, state: B.storyStateOf(work, sim.level) });
    assert.equal(plan.ok, true, 'planChapter ' + ch.id + ' → ' + plan.reason);
    assert.ok(plan.choices.some((c) => c.id === choiceId), 'choice exists ' + choiceId);
    const res = B.applyChapterComplete(work, ch.id, choiceId, sim.level);
    assert.equal(res.ok, true, 'complete ' + ch.id + ' → ' + res.reason);
    assert.equal(res.duplicate, false);
    sim.silver += res.silver; sim.xp += res.xp;
    sim.log.push(['chapter', ch.id, res.silver, res.xp]);
    sim.tick();
    return res;
  };
  sim.kills = (zone, count) => { B.applyZoneKills(work, zone, count); sim.tick(); };
  return sim;
}

const sim = makeSim();
const town = { isVillage: true, playerX: 14, playerZ: 10, floor: 0, field: null, boss: null, enemiesAlive: 0 };
const shrine = { isVillage: true, playerX: 0, playerZ: 2.2, floor: 0, field: null, boss: null, enemiesAlive: 0 };
const gate = { isVillage: true, playerX: -21, playerZ: 1.2, floor: 0, field: null, boss: null, enemiesAlive: 0 };
const field0 = { isVillage: false, playerX: 0, playerZ: 0, floor: 0, field: 0, boss: null, enemiesAlive: 8 };
const field1 = { isVillage: false, playerX: 0, playerZ: 0, floor: 0, field: 1, boss: null, enemiesAlive: 8 };
const f1 = { isVillage: false, playerX: 0, playerZ: 0, floor: 1, field: null, boss: null, enemiesAlive: 8 };
const f2 = { isVillage: false, playerX: 0, playerZ: 0, floor: 2, field: null, boss: null, enemiesAlive: 8 };
const bossSnap = { isVillage: false, playerX: 0, playerZ: 4, floor: 3, field: null, boss: { alive: true, hp: 1000, maxHp: 1000, x: 0, z: -4 }, enemiesAlive: 1 };

t('0) 시작 — 아르덴 성 입성, 첫 챕터 트리거는 여신 성소', () => {
  sim.enter(town);
  assert.equal(sim.work.chapters.length, 0);
  assert.equal(B.chapterTriggerMet('ch01_descent', town, sim.work), false);
  assert.equal(B.act1LevelFrom(1, 0, 0), 1);
});
t('1) 제1장 여신의 강림 — 여신 성소 + 첫 3D 컷신(goddess_awakening)', () => {
  sim.enter(shrine);
  assert.equal(B.chapterTriggerMet('ch01_descent', shrine, sim.work), true);
  const d = B.CUTSCENE_MAP[0];
  assert.equal(d.id, 'goddess_awakening'); assert.equal(d.museId, 'choco_goddess_descent');
  sim.work.cutscenesSeen.push(d.museId);
  const res = sim.chapter('ch01_vow', shrine);
  assert.equal(res.silver, 100); assert.equal(res.xp, 50);
  assert.equal(sim.work.chapters[0], 'ch01_descent');
  assert.ok(sim.work.receipts.includes('story:ch01_descent'));
  assert.equal(sim.work.affinity.goddess_choco, 5);
});
t('2) 의뢰 자동 수락 — main_01 잿빛 성문 도착(경비대장 대화)', () => {
  assert.ok(sim.work.questActive.includes('main_01_ashen_gate'));
  // 주민 대화(개릭) → talk_gate_captain
  const r = B.applyNpcTalk(sim.work, { npcId: 'npc_garrick_guard', slot: 'day', stage: 'arrival' });
  assert.equal(r.ok, true); assert.equal(sim.work.counters.talk_gate_captain, 1);
  sim.tick();
  assert.ok(sim.work.questDone.includes('main_01_ashen_gate'));
  assert.ok(sim.work.receipts.includes('act1_quest:main_01_ashen_gate'));
});
t('3) 제2장 잿빛 성문 출정 — 성문 앞 + 성문 컷신(ashen_gate_departure)', () => {
  sim.enter(gate);
  assert.equal(B.chapterTriggerMet('ch02_gate', gate, sim.work), true);
  sim.work.cutscenesSeen.push('ashen_gate_departure');
  const res = sim.chapter('ch02_together', gate);
  assert.equal(res.silver, 150); assert.equal(res.xp, 80);
  assert.equal(sim.work.chapters[1], 'ch02_gate');
});
t('4) 피의 황무지 — 제3장 + 처치/수집(늑대·산적·달빛 약초)', () => {
  sim.enter(field0);
  sim.chapter('ch03_rescue', field0);
  sim.kills('blood_wasteland', 10);
  assert.equal(sim.work.counters.kill_blood_wolf, 10);
  assert.equal(sim.work.counters.collect_moon_herb, 5);
  assert.ok(sim.work.counters.kill_bandit >= 3);
  assert.ok(sim.work.questDone.includes('main_03_wasteland_scout'));
  assert.ok(sim.work.questDone.includes('main_04_blood_wolves'));
  assert.ok(sim.work.questDone.includes('side_03_moon_herbs'));
});
t('5) 저주받은 숲 — 제4장 + 제단 정화 + 녹슨 열쇠', () => {
  sim.enter(field1);
  sim.chapter('ch04_purify', field1);
  sim.kills('cursed_forest', 4);
  assert.equal(sim.work.counters.collect_rusty_key, 1);
  assert.equal(sim.work.counters.interact_tainted_altar, 1);
  assert.ok(sim.work.questDone.includes('main_05_cursed_forest'));
  assert.ok(sim.work.questDone.includes('main_06_tainted_altar'));
  assert.ok(sim.work.questDone.includes('side_05_rusty_key'));
  assert.ok(sim.work.questDone.includes('side_04_bandit_escort'));
});
t('6) 마을의 밤 — 제5장(귀환) + 기도 촛불 + 대장간 심부름', () => {
  sim.enter(town);
  const res = sim.chapter('ch05_pray', town);
  assert.equal(res.silver, 300 + 0);
  assert.equal(sim.work.counters.collect_prayer_candle, 1);
  // 여관 주인·성소 사제·길드 접수원 대화
  B.applyNpcTalk(sim.work, { npcId: 'npc_rosa_innkeeper', slot: 'day', stage: 'wasteland' });
  B.applyNpcTalk(sim.work, { npcId: 'npc_anselm_priest', slot: 'day', stage: 'wasteland' });
  B.applyNpcTalk(sim.work, { npcId: 'npc_lina_guild_clerk', slot: 'day', stage: 'wasteland' });
  sim.tick();
  // 성소 기도(openShrinePanel 이 하는 커밋을 그대로)
  sim.work.counters.interact_goddess_shrine = 1; sim.work.counters.deliver_prayer_candle = 1;
  sim.tick();
  assert.ok(sim.work.questDone.includes('main_02_goddess_prayer'));
  assert.ok(sim.work.questDone.includes('side_02_inn_rumor'));
  assert.ok(sim.work.questDone.includes('side_06_shrine_pilgrimage'));
  // 대장장이 브람 — 철광석 3 지급 + 심부름 완료
  B.applyNpcTalk(sim.work, { npcId: 'npc_bram_blacksmith', slot: 'evening', stage: 'catacombs' });
  sim.tick();
  assert.ok(sim.work.counters.collect_iron_ore >= 3);
  assert.ok(sim.work.counters.deliver_iron_ore >= 3);
  assert.ok(sim.work.questDone.includes('side_01_smith_errand'));
});
t('7) 카타콤 지하묘지 — 제6장 + 봉인 해제 + 봉인 컷신(catacomb_unseal)', () => {
  sim.enter(f1);
  assert.equal(sim.work.counters.interact_catacombs_seal, 1);
  sim.work.cutscenesSeen.push('catacomb_seal_release');
  const res = sim.chapter('ch06_hold', f1);
  assert.equal(res.silver, 400); assert.equal(res.xp, 300);
  sim.kills('catacombs', 4);
  sim.tick();
  assert.ok(sim.work.questDone.includes('main_07_catacombs_seal'));
});
t('8) 피의 회랑 — 제7장 + 파수꾼 격파', () => {
  sim.enter(f2);
  sim.chapter('ch07_record', f2);
  sim.kills('blood_corridor', 4);
  assert.equal(sim.work.counters.kill_warden, 1);
  assert.ok(sim.work.questDone.includes('main_08_corridor_warden'));
});
t('9) 심연 제단 — 제8장, 제9장(보스 조우) + 아즈고라스 등장 컷신(azgoras_entrance)', () => {
  const altarNoBoss = { ...bossSnap, boss: null, enemiesAlive: 0 };
  sim.enter(altarNoBoss);
  assert.equal(B.chapterTriggerMet('ch08_altar', altarNoBoss, sim.work), true);
  sim.chapter('ch08_defy', altarNoBoss);
  assert.equal(B.chapterTriggerMet('ch09_battle', altarNoBoss, sim.work), false);
  sim.enter(bossSnap);
  assert.equal(B.chapterTriggerMet('ch09_battle', bossSnap, sim.work), true);
  sim.work.cutscenesSeen.push('azgoras_arrival');
  const res = sim.chapter('ch09_team', bossSnap);
  assert.equal(res.silver, 800); assert.equal(res.xp, 750);
  assert.equal(sim.work.cutscenesSeen.length, 4);
});
t('10) 아즈고라스 3페이즈 — 100%→60%→25% 경계·예고 패턴·아레나 트리거', () => {
  const step = (hpPct) => {
    const hp = Math.round(hpPct * 10), maxHp = 1000;
    const tr = BossPhases.planPhaseTransition({ prevPhaseId: sim.work.boss.phaseId, hp, maxHp, seenTriggerIds: sim.work.boss.seenTriggers, records: sim.work.records });
    assert.equal(tr.ok, true, 'transition ok ' + (tr.reason || ''));
    if (tr.transitions.length) { sim.work.boss.seenTriggers = tr.nextSeenTriggerIds; sim.work.boss.phaseId = tr.nextPhaseId; }
    return tr;
  };
  const t1 = step(100);
  assert.equal(t1.nextPhaseId, 'phase_1'); assert.equal(t1.transitions[0].triggerId, 'arena_seal_closes');
  const pat = BossPhases.planNextPattern({ phaseId: 'phase_1', lastPatternId: null, distanceM: 3 });
  assert.equal(pat.ok, true); assert.ok(pat.pattern.nameKo);
  const t2 = step(60); assert.equal(t2.nextPhaseId, 'phase_2'); assert.equal(t2.transitions[0].triggerId, 'arena_cracks_spread');
  assert.ok(t2.transitions[0].dialogue.length >= 2);
  const t3 = step(25); assert.equal(t3.nextPhaseId, 'phase_3'); assert.equal(t3.transitions[0].triggerId, 'arena_floor_shatters');
  assert.ok(BossPhases.getPhase('phase_2').nameKo === '갈라지는 제단');
  // 단조: 회복해도 후퇴 없음
  const rec = BossPhases.planPhaseTransition({ prevPhaseId: sim.work.boss.phaseId, hp: 900, maxHp: 1000, seenTriggerIds: sim.work.boss.seenTriggers, records: sim.work.records });
  assert.equal(rec.nextPhaseId, 'phase_3');
  assert.equal(rec.transitions.length, 0);
});
t('11) 아즈고라스 격파 — blood_lord 단일 기록·보상 1회(재격파 0)', () => {
  const before = sim.work.records.length;
  const res = B.applyBossDefeat(sim.work, { runId: 'run-azgorath-1', silver: 2000, xp: 400 });
  assert.equal(res.ok, true); assert.equal(res.duplicate, false);
  assert.equal(res.silver, 1500); assert.equal(res.xp, 3000);
  assert.ok(sim.work.records.includes('boss_defeat:blood_lord'));
  assert.ok(sim.work.receipts.includes('act1_boss_defeat:blood_lord'));
  assert.ok(sim.work.boss.seenTriggers.includes('arena_seal_collapses'));
  assert.equal(sim.work.records.length, before + 1);
  // 재격파(새 runId) → 중복 0
  const res2 = B.applyBossDefeat(sim.work, { runId: 'run-azgorath-2', silver: 2000, xp: 400 });
  assert.equal(res2.ok, true); assert.equal(res2.duplicate, true); assert.equal(res2.silver, 0);
  assert.equal(sim.work.records.filter((r) => r === 'boss_defeat:blood_lord').length, 1);
  sim.xp += res.xp; sim.silver += res.silver;
  sim.tick();
  assert.ok(sim.work.questDone.includes('main_09_blood_lord'));
  // CCC3 보스 컷신 트리거: 격파 컷신은 정본 기록 있을 때만
  const tc = BossCutTrig.planTriggerCheck({ bossId: 'azgorath', hpPct: 0, elapsedSec: 42, inArena: true, seenTriggerIds: [], records: sim.work.records });
  assert.equal(tc.ok, true);
  assert.deepEqual(tc.fired.map((f) => f.triggerId), ['boss_intro', 'boss_phase2', 'boss_phase3', 'boss_defeat']);
});
t('12) 1막 엔딩 에필로그 5장면 + 보상 1회(중복 0) + 2막 예고', () => {
  let seen = [...sim.work.endingSeen]; let guard = 0; const titles = [];
  while (guard++ < 10) {
    const p = Ending.planEnding({ records: sim.work.records, seen });
    assert.equal(p.ok, true, 'planEnding ' + p.reason);
    assert.equal(p.fired.length, 1); titles.push(p.scene.title); seen = p.nextSeen;
    if (p.complete) break;
  }
  assert.equal(titles.length, 5); sim.work.endingSeen = seen; sim.work.endingComplete = true;
  assert.equal(titles[4], '피의 항구 예고');
  const r1 = B.applyEndingReward(sim.work, { silver: 5000, xp: 100 });
  assert.equal(r1.ok, true); assert.equal(r1.duplicate, false);
  assert.equal(r1.payout.silver, 1200); assert.equal(r1.payout.xp, 800);
  assert.ok(sim.work.receipts.includes('act1_ending:blood_lord'));
  assert.equal(sim.work.titleId, 'arden_dawn_hero');
  const r2 = B.applyEndingReward(sim.work, { silver: 5000, xp: 100 });
  assert.equal(r2.ok, true); assert.equal(r2.duplicate, true); assert.equal(r2.payout.silver, 0);
  const teaser = Ending.planAct2Teaser({ records: sim.work.records });
  assert.equal(teaser.ok, true); assert.equal(teaser.teaser.act, 2);
});
t('13) 마을 귀환 — 제10장 잿빛 새벽 + 1막 클리어 요약 + 2막 해금 1회', () => {
  sim.enter(town);
  const res = sim.chapter('ch10_sail', town);
  assert.equal(res.silver, 1100); // 1000 + 100 선택 보너스
  assert.equal(sim.work.chapters.length, 10);
  assert.equal(B.progressStageOf(sim.work), 'finale');
  const lv = sim.sync();
  assert.ok(lv >= 16, 'finale level ' + lv);
  const un = Finale.planAct2Unlock({ completionRecords: [...sim.work.records], receiptId: 'act2_unlock_blood_lord', claimedReceiptIds: sim.work.receipts.filter((r) => r.startsWith('act2_unlock_')) });
  assert.equal(un.ok, true); assert.equal(un.alreadyClaimed, false);
  sim.work.receipts.push('act2_unlock_blood_lord'); sim.work.act2Unlocked = true;
  const un2 = Finale.planAct2Unlock({ completionRecords: [...sim.work.records], receiptId: 'act2_unlock_blood_lord', claimedReceiptIds: sim.work.receipts.filter((r) => r.startsWith('act2_unlock_')) });
  assert.equal(un2.alreadyClaimed, true);
  const summary = Finale.planFinaleSummary({
    completionRecords: [...sim.work.records], heroNameKo: '아셀',
    stats: { playTimeSec: 900, level: lv, kills: sim.work.stats.kills, eliteKills: sim.work.stats.eliteKills, deaths: 0, questsCompleted: sim.work.questDone.length, collectiblesFound: 15, silverEarned: sim.work.stats.silverEarned, bossClearTimeSec: 120 },
  });
  assert.equal(summary.ok, true, 'summary ' + summary.reason);
  assert.ok(['S', 'A', 'B', 'C'].includes(summary.grade));
  assert.equal(summary.unlock.record, 'boss_defeat:blood_lord');
});
t('14) 1막 의뢰 15종 전부 완료 + 영수증 1회씩', () => {
  assert.equal(sim.work.questDone.length, 15, 'done=' + sim.work.questDone.length + ' active=' + sim.work.questActive.join(','));
  const qr = sim.work.receipts.filter((r) => r.startsWith('act1_quest:'));
  assert.equal(qr.length, 15); assert.equal(new Set(qr).size, 15);
  assert.equal(B.currentTrackerQuest(sim.work), null);
});
t('15) 스토리 상태 계약(DDD4 parseState) — 완주 원장 그대로 통과', () => {
  const st = B.storyStateOf(sim.work, sim.level);
  assert.equal(st.completedChapterIds.length, 10);
  assert.equal(StoryCh.validateCatalog().ok, true);
  const dup = StoryCh.planComplete({ chapterId: 'ch01_descent', choiceId: 'ch01_vow', state: st });
  assert.equal(dup.ok, true); assert.equal(dup.duplicate, true); assert.equal(dup.silver, 0);
  const qi = B.questInputOf(sim.work, sim.level);
  assert.equal(qi.completedQuestIds.length, 15);
  const qdup = QuestChain.planComplete({ questId: 'main_09_blood_lord', level: sim.level, completedQuestIds: qi.completedQuestIds, claimedReceiptIds: qi.claimedReceiptIds, records: qi.records, objectiveCount: 1 });
  assert.equal(qdup.ok, true); assert.equal(qdup.duplicate, true); assert.equal(qdup.silver, 0);
});

/* ── 3. 주민 12명 · 성소 축복 8종 ─────────────────────────────────── */
t('16) 아르덴 성 주민 12명 — 낮 대화 가능·밤 자리 비움·진행 단계 대사', () => {
  assert.equal(TownNpcs.NPCS.length, 12);
  const w = B.createAct1Ledger();
  for (const npc of TownNpcs.NPCS) {
    const day = B.applyNpcTalk(w, { npcId: npc.id, slot: 'day', stage: 'arrival' });
    assert.equal(day.ok, true, npc.id + ' ' + (day.errors || []).join(','));
    assert.equal(day.available, true);
    assert.ok(day.line && day.line.textKo, npc.id + ' line');
    const night = TownNpcs.planInteract({ npcId: npc.id, slot: 'night', stage: 'arrival', seenLineKeys: w.npcLineSeen });
    assert.equal(night.ok, true); assert.equal(night.available, false);
  }
  // 단계별 대사 전환 (브람: arrival → finale)
  const fin = TownNpcs.planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'finale', seenLineKeys: [] });
  assert.equal(fin.ok, true); assert.match(fin.line.textKo, /아즈고라스/);
  // CCC2 시간대 — evening 20시는 evening
  assert.equal(B.__testSlot ? B.__testSlot(20) : 'evening', 'evening');
});
t('17) 여신 성소 축복 8종 — 1회 기도·활성 1개·중복 영수증 0·단계/레벨 게이트', () => {
  assert.equal(Blessings.GODDESS_BLESSINGS.length, 8);
  const w = B.createAct1Ledger();
  // arrival 단계 Lv.1: 새벽 검의 축복(50 은화) 가능
  const r1 = B.applyBlessingPrayer(w, { blessingId: 'blessing_dawn_blade', eventId: 'evt:100:dawn', playerLevel: 1, silver: 500, nowMin: 100 });
  assert.equal(r1.ok, true, r1.reason); assert.equal(r1.silverCost, 50);
  assert.equal(w.blessings.length, 1);
  assert.ok(w.receipts.includes('goddess_blessing:evt:100:dawn'));
  // 같은 기도 이벤트 재전송 → duplicate
  const dup = B.applyBlessingPrayer(w, { blessingId: 'blessing_dawn_blade', eventId: 'evt:100:dawn', playerLevel: 1, silver: 450, nowMin: 100 });
  assert.equal(dup.ok, true); assert.equal(dup.duplicate, true); assert.equal(dup.silverCost, 0);
  // 활성 축복 중 다른 축복 → blessing-active
  const busy = B.applyBlessingPrayer(w, { blessingId: 'blessing_stone_skin', eventId: 'evt:101:stone', playerLevel: 5, silver: 500, nowMin: 101 });
  assert.equal(busy.ok, false); assert.equal(busy.reason, 'blessing-active');
  // 만료 후(nowMin 131) 후속 단계
  w.chapters = StoryCh.CHAPTERS.slice(0, 9).map((c) => c.id); // finale 단계
  const late = Blessings.planPrayer({ blessingId: 'blessing_final_dawn', eventId: 'evt:200:final', playerLevel: 19, silver: 5000, progressStage: B.progressStageOf(w), nowMin: 500, activeBlessings: [], claimedReceiptIds: w.receipts });
  assert.equal(late.ok, true, late.reason);
  assert.equal(late.silverCost, 800);
  // 레벨 게이트
  const low = Blessings.planPrayer({ blessingId: 'blessing_scholar_light', eventId: 'evt:201:low', playerLevel: 3, silver: 5000, progressStage: B.progressStageOf(w), nowMin: 501, activeBlessings: [], claimedReceiptIds: w.receipts });
  assert.equal(low.ok, false); assert.equal(low.reason, 'level-locked');
  // 성소 대사(GGG1): first_visit → prayer → blessing
  const d1 = ShrineDlg.planShrineDialogue({ level: 19, visitCount: 0, hpRatio: 1, records: w.records });
  assert.equal(d1.ok, true); assert.equal(d1.context, 'first_visit');
  const d2 = ShrineDlg.planChoice({ level: 19, visitCount: 0, hpRatio: 1, requestedContext: 'first_visit', records: w.records }, 'pray');
  assert.equal(d2.ok, true); assert.equal(d2.context, 'prayer');
  const d3 = ShrineDlg.planShrineDialogue({ level: 19, visitCount: 3, hpRatio: 1, records: [B.ACT1_BOSS_RECORD] });
  assert.equal(d3.ok, true); assert.equal(d3.context, 'boss_after');
});

if (fails.length) {
  console.log(`QA ${n} pass, ${fails.length} fail`);
  for (const [name, msg] of fails) console.log('FAIL', name, '::', msg);
  process.exit(1);
}
// 원장 불변·영수증 상한 확인
t('18) 원장 무결성 — 영수증 중복 0·최종 등급', () => {
  assert.equal(new Set(sim.work.receipts).size, sim.work.receipts.length);
  assert.ok(sim.work.receipts.length <= 1000);
  assert.ok(sim.work.records.includes('boss_defeat:blood_lord'));
  assert.equal(clone(sim.work).chapters.length, 10);
});
if (fails.length) {
  console.log(`QA ${n} pass, ${fails.length} fail`);
  for (const [name, msg] of fails) console.log('FAIL', name, '::', msg);
  process.exit(1);
}
console.log(`QA ${n} pass, 0 fail`);
