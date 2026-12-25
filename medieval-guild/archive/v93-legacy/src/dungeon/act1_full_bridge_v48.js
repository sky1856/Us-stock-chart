// act1_full_bridge_v48.js — 《다크 솔트》 1막(Act I) 완전 통합 브리지 (v4.8.2)
//   아르덴 성 출발 → 잿빛 성문 야외 → 카타콤 지하묘지 → 아즈고라스(blood_lord) 3페이즈 보스전 → 1막 에필로그까지
//   뮤즈 1막 모듈(BBB~GGG, 56종)을 본편 밀월드에 연결한다.
//
//   ■ 이 파일이 하는 일
//     1) 1막 장편 스토리 10챕터(DDD4) + 메인·서브 퀘스트 15종(DDD6) 진행 — 존 진입·처치·대화·수집을 관찰해
//        목표를 갱신하고, 완료 시 은화·경험치를 1회만(영수증 가드) 정산한다.
//     2) 아르덴 성 주민 12명(BBB2/CCC2) 대화 + 초코 여신 성소 대사(GGG1)·축복 8종(DDD5) — 기존 36방향 여신 성소/모달은 그대로 두고,
//        좌하단 1막 트래커 칩에서 [성소 기도]·[주민 대화] 패널을 연다.
//     3) 실시간 3D 컷신 4종(BBB1 ↔ darkchoco_cutscene_v48 카메라 감독) + 아즈고라스 3페이즈(GGG5/BBB5) + 금빛 아레나 마법진(darkchoco_arena_v48)
//        + 격파 엔딩 에필로그(GGG6·BBB10) — `azgorath` 는 표시 별칭일 뿐 정본은 `blood_lord` 단일 매핑(act1_boss_integration_v48).
//     4) 콤팩트 HUD · 좌상단 시설 거리 마커 · 월드맵 한글 라벨(DDD7/FFF1) — v4.8 3D 마커와 같은 시설 데이터를 패널에 조화롭게 표시.
//
//   ■ 설계 원칙
//     · 모듈 로드 시 DOM/window 를 건드리지 않는다(Node QA 안전). 런타임은 initAct1FullBridge(opts) 한 번으로 붙는다.
//     · 모든 저장은 state.rpg.dungeon.act1v48 한 곳(세이브 포함). 원장은 뮤즈 모듈의 parseState 계약을 그대로 만족한다.
//     · 실패하면 조용히 폴백(기존 게임 플레이 무영향). 외부 서버·네트워크 호출 없음.
//
//   ■ 호출 (dungeon3d.js 한 줄 훅)
//     window.__ACT1_BRIDGE__ = initAct1FullBridge({ THREE, api, camera, scene, camClamp, getHud, getSnap, setFrozen });
'use strict';

import * as StoryCh from '../rpg/act1_story_chapters_v48.js';
import * as QuestChain from '../rpg/act1_quest_chain_v48.js';
import * as TownNpcs from '../rpg/act1_town_npcs_v48.js';
import * as Blessings from '../rpg/act1_goddess_blessings_v48.js';
import * as ShrineDlg from '../rpg/act1_shrine_dialogue_v48.js';
import * as Cutscenes from '../rpg/act1_cutscenes_v48.js';
import * as BossPatterns from '../rpg/act1_boss_patterns_v48.js';
import * as BossInt from '../rpg/act1_boss_integration_v48.js';
import * as BossPhases from '../act1_boss_azgorath_phases_v48.js';
import * as BossCutTrig from '../rpg/act1_boss_cutscene_triggers.js';
import * as Ending from '../act1_ending_epilogue_v48.js';
import * as Finale from '../rpg/act1_finale_summary_v48.js';
import * as HudData from '../rpg/act1_hud_compact_data_v48.js';
import * as WorldMap from '../rpg/act1_worldmap_regions_v48.js';
import * as Tutorial from '../rpg/act1_tutorial_onboarding_v48.js';
import * as NpcSched from '../rpg/act1_npc_schedules_v48.js';
import * as Barks from '../act1_town_ambient_barks_v48.js';
import * as Cutscene3D from './darkchoco_cutscene_v48.js';
import * as StoryCin from './act1_story_cinematics_v49.js';
import * as Arena3D from './darkchoco_arena_v48.js';
import { addXp, levelFromXp } from '../rpg/progression.js';
import * as Save from '../save.js';

export const BRIDGE_VERSION = '48.2.0';
export const ACT1_FIELD = 'act1v48';
export const ACT1_BOSS_CANONICAL = 'blood_lord';
export const ACT1_BOSS_ALIAS = 'azgorath';
export const ACT1_BOSS_RECORD = 'boss_defeat:blood_lord';

const WORLD_SCALE = 1.5;
const NOW_INJECTED = typeof Date !== 'undefined' ? Date : null;

/* ══════════════════════════════════════════════════════════════════════════
   1. 매핑 상수 (본편 밀월드 ↔ 뮤즈 1막 모듈)
   ══════════════════════════════════════════════════════════════════════════ */

/** 본편 존 7곳 — 1막 흐름 순서. mapId 는 DDD7 월드맵/시설 마커의 zoneId. */
export const ZONE_INFO = Object.freeze({
  arden_castle: Object.freeze({ ko: '아르덴 성', en: 'ARDEN CASTLE', mapId: 'arden_castle', order: 0 }),
  goddess_shrine: Object.freeze({ ko: '여신 성소', en: 'GODDESS SHRINE', mapId: 'arden_castle', order: 0 }),
  blood_wasteland: Object.freeze({ ko: '피의 황무지', en: 'BLOOD WASTELAND', mapId: 'blood_wasteland', order: 1 }),
  cursed_forest: Object.freeze({ ko: '저주받은 숲', en: 'CURSED FOREST', mapId: 'cursed_forest', order: 2 }),
  catacombs: Object.freeze({ ko: '카타콤 지하묘지', en: 'CATACOMBS', mapId: 'catacombs', order: 3 }),
  blood_corridor: Object.freeze({ ko: '피의 회랑', en: 'BLOOD CORRIDOR', mapId: 'blood_corridor', order: 4 }),
  abyss_altar: Object.freeze({ ko: '심연 제단', en: 'ABYSS ALTAR', mapId: 'abyss_altar', order: 5 }),
});

/** 실시간 3D 컷신 4종 — BBB1(뮤즈) ↔ darkchoco_cutscene_v48(본편 엔진) 1:1 매핑. */
export const CUTSCENE_MAP = Object.freeze([
  Object.freeze({ id: 'goddess_awakening', museId: 'choco_goddess_descent', ko: '초코 여신 강림', chapterId: 'ch01_descent', origin: Object.freeze([0, 3.0, 0]) }),
  Object.freeze({ id: 'ash_gate_departure', museId: 'ashen_gate_departure', ko: '잿빛 성문 출정', chapterId: 'ch02_gate', origin: Object.freeze([-33, 3.0, 1.2]) }),
  Object.freeze({ id: 'catacomb_unseal', museId: 'catacomb_seal_release', ko: '카타콤 봉인 해제', chapterId: 'ch06_catacombs', origin: Object.freeze([0, 2.6, 0]) }),
  Object.freeze({ id: 'azgoras_entrance', museId: 'azgoras_arrival', ko: '아즈고라스 등장', chapterId: 'ch09_battle', origin: Object.freeze([0, 2.6, -6]) }),
]);

/** 1막 스토리 시네마틱 6컷(v49) — 아르덴 출발 → 황무지 조우 → 카타콤 진입 → 보스 등장 → 격파 → 에필로그.
 *  ch02/ch06/ch09 는 기존 4컷을 대체(legacyMuseId 로 시청 기록을 그대로 남겨 컷신 4/4 유지), 나머지 3컷은 신규 연출. */
export const STORY_CINEMATIC_MAP = Object.freeze([
  Object.freeze({ id: 'arden_departure', chapterId: 'ch02_gate', museId: 'ashen_gate_departure', ko: '아르덴 성 출발' }),
  Object.freeze({ id: 'wasteland_encounter', chapterId: 'ch03_wasteland', museId: null, ko: '잿빛 황무지 조우' }),
  Object.freeze({ id: 'catacomb_entry', chapterId: 'ch06_catacombs', museId: 'catacomb_seal_release', ko: '성소/카타콤 진입' }),
  Object.freeze({ id: 'boss_appearance', chapterId: 'ch09_battle', museId: 'azgoras_arrival', ko: '아즈고라스 보스 등장' }),
  Object.freeze({ id: 'boss_defeat', chapterId: null, museId: null, ko: '아즈고라스 격파' }),
  Object.freeze({ id: 'epilogue', chapterId: 'ch10_dawn', museId: null, ko: '에필로그 — 잿빛 새벽' }),
]);
export function storyCinematicRecord(id) { return `cinematic:${id}:seen`; }

/** 스토리 챕터 대사 화자 → 한글 표기. */
export const SPEAKER_KO = Object.freeze({
  narrator: '나레이션', goddess_choco: '초코 여신', hero: '아셀', sera: '세라', ria: '리아',
  elin: '엘린', guard_captain: '경비대장', priest: '안셀름', blacksmith: '브람', azgorath: '아즈고라스',
});
const SHRINE_SPEAKER_KO = Object.freeze({ priestess: '안셀름', goddess: '초코 여신', hero: '아셀' });
const STAGE_KO = Object.freeze({ arrival: '출발', wasteland: '황무지', catacombs: '카타콤', finale: '결전' });
const STORY_ZONE_KO = Object.freeze({ arden_town: '아르덴 성', goddess_shrine: '여신 성소', blood_wasteland: '피의 황무지', cursed_forest: '저주받은 숲', catacombs: '카타콤', blood_corridor: '피의 회랑', abyss_altar: '심연 제단' });
const QUEST_ZONE_KO = Object.freeze({ arden_castle: '아르덴 성', goddess_shrine: '여신 성소', blood_wasteland: '피의 황무지', cursed_forest: '저주받은 숲', catacombs: '카타콤', blood_corridor: '피의 회랑', abyss_altar: '심연 제단' });
const OBJECTIVE_KO = Object.freeze({ talk: '대화', reach: '도달', defeat: '처치', collect: '수집', deliver: '전달', interact: '상호작용' });
const TARGET_KO = Object.freeze({ gate_captain: '경비대장', innkeeper: '여관 주인', guild_clerk: '길드 접수원', shrine_priest: '사제', blood_wasteland: '피의 황무지', cursed_forest: '저주받은 숲', catacombs: '카타콤', abyss_altar: '심연 제단', blood_wolf: '오염된 늑대', bandit: '산적', catacombs_warden: '카타콤 파수꾼', blood_lord: '아즈고라스', moon_herb: '달빛 약초', rusty_key: '녹슨 열쇠', iron_ore: '철광석', prayer_candle: '기도 촛불', goddess_shrine: '여신 성소', tainted_altar: '오염된 제단', catacombs_seal: '카타콤 봉인' });
const ROLE_KO = Object.freeze({
  blacksmith: '대장장이', alchemist: '연금술사', merchant: '상인', guard: '경비병', innkeeper: '여관 주인',
  priest: '사제', guild_clerk: '길드 접수원', stablehand: '마구간지기', herbalist: '약초상', resident: '주민',
});
const SERVICE_KO = Object.freeze({
  repair: '수리', enhance: '강화', sell: '판매', brew: '양조', buy: '구입', gather_info: '소문', rest: '휴식',
  heal: '치유', quest_board: '의뢰 게시판', mount: '탈것', none: '',
});

/** 시설 상호작용(본편 villageFacilities.id) → 퀘스트 목표/대화 연결. */
const GATE_POS = Object.freeze({ x: -22.0, z: 0.8 });
const SHRINE_POS = Object.freeze({ x: 0, z: 0 });

/** 퀘스트 talk 목표 → BBB2 주민 NPC id. */
const QUEST_TALK_NPC = Object.freeze({
  gate_captain: 'npc_garrick_guard', innkeeper: 'npc_rosa_innkeeper',
  guild_clerk: 'npc_lina_guild_clerk', shrine_priest: 'npc_anselm_priest',
});

/** 원정 킬 → 퀘스트 처치/수집 카운터 규칙 (순수). */
export function applyZoneKills(work, zone, count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n <= 0) return;
  const c = work.counters;
  const inc = (k, v) => { c[k] = (c[k] || 0) + v; };
  work.stats.kills += n;
  if (zone === 'blood_wasteland') {
    const prev = c.kill_blood_wasteland || 0;
    inc('kill_blood_wasteland', n); inc('kill_blood_wolf', n);
    inc('kill_bandit', Math.floor((prev + n) / 2) - Math.floor(prev / 2));
    inc('collect_moon_herb', Math.floor((prev + n) / 2) - Math.floor(prev / 2));
    // 본편 1막 야외 필드(피의 황무지 = field 0)는 저주받은 숲(field 1)이 관문 보스로 잠겨 있어
    // 깊은 구역(제단·녹슨 열쇠)을 황무지 사냥의 후반부에서도 열어 준다.
    if (prev + n >= 8 && !c.interact_tainted_altar) c.interact_tainted_altar = 1;
    if (prev + n >= 10) c.collect_rusty_key = Math.min(1, Math.max(c.collect_rusty_key || 0, 1));
  } else if (zone === 'cursed_forest') {
    const prev = c.kill_cursed_forest || 0;
    inc('kill_cursed_forest', n); inc('kill_bandit', n);
    const keyGain = Math.floor((prev + n) / 3) - Math.floor(prev / 3);
    if (keyGain > 0) c.collect_rusty_key = Math.min(1, (c.collect_rusty_key || 0) + keyGain);
    if (prev + n >= 3 && !c.interact_tainted_altar) c.interact_tainted_altar = 1; // 오염된 제단 정화
  } else if (zone === 'catacombs') {
    const prev = c.kill_catacombs || 0;
    inc('kill_catacombs', n);
    inc('collect_iron_ore', Math.floor((prev + n) / 4) - Math.floor(prev / 4));
  } else if (zone === 'blood_corridor') {
    const prev = c.kill_corridor || 0;
    inc('kill_corridor', n);
    if (prev + n >= 4) c.kill_warden = Math.max(c.kill_warden || 0, 1);
    work.stats.eliteKills += Math.min(n, 1);
  } else if (zone === 'abyss_altar') {
    inc('kill_abyss', n);
    work.stats.eliteKills += Math.min(n, 1);
  }
}

/** 퀘스트 목표 진행 수(현재 카운터 기준). */
export function questObjectiveCount(work, quest) {
  const q = quest && quest.objective ? quest.objective : null;
  if (!q) return 0;
  const t = q.targetId;
  const c = work.counters || {};
  switch (q.type) {
    case 'talk': return c['talk_' + t] || 0;
    case 'reach': return (c['zone_' + t] || 0) >= 1 ? q.quantity : 0;
    case 'interact': return c['interact_' + t] || 0;
    case 'collect': return c['collect_' + t] || 0;
    case 'deliver': return c['deliver_' + t] || 0;
    case 'defeat':
      if (t === 'blood_wolf') return c.kill_blood_wolf || 0;
      if (t === 'bandit') return c.kill_bandit || 0;
      if (t === 'catacombs_warden') return c.kill_warden || 0;
      if (t === 'blood_lord') return (work.records || []).includes(ACT1_BOSS_RECORD) ? 1 : 0;
      return 0;
    default: return 0;
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   2. 순수 원장 (state.rpg.dungeon.act1v48) — Node QA 대상
   ══════════════════════════════════════════════════════════════════════════ */

export function createAct1Ledger() {
  return {
    v: 1,
    started: false,
    chapters: [],
    receipts: [],
    records: [],
    questActive: [],
    questDone: [],
    counters: {},
    endingSeen: [],
    endingComplete: false,
    endingRewardClaimed: false,
    cutscenesSeen: [],
    zone: 'arden_castle',
    discoveredZones: ['arden_castle'],
    discoveredFacilities: [],
    talkCount: {},
    shrineVisits: 0,
    blessings: [],
    npcLineSeen: [],
    boss: { phaseId: 'phase_1', seenTriggers: [], defeated: false, defeatedAtSec: null },
    stats: { kills: 0, eliteKills: 0, deaths: 0, silverEarned: 0, questsDone: 0, playTimeSec: 0, bossClearTimeSec: 0, startedAtMs: null },
    affinity: {},
    titleId: null,
    act2Unlocked: false,
    completeAt: null,
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const intOf = (v, def = 0) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : def);
const strArr = (v, max = 1200) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x.length > 0 && x.length <= 200))].slice(0, max) : []);
const numMap = (v) => {
  const out = {};
  if (!isObj(v)) return out;
  for (const k of Object.keys(v)) { const n = Number(v[k]); if (Number.isFinite(n)) out[String(k).slice(0, 64)] = n; }
  return out;
};

/** 저장된 원장을 안전하게 정규화한다(구세이브·부분 손상 허용). 원본 불변. */
export function normalizeAct1Ledger(raw) {
  const base = createAct1Ledger();
  if (!isObj(raw)) return base;
  const out = { ...base, ...raw };
  out.v = 1;
  out.started = raw.started === true;
  out.chapters = strArr(raw.chapters, 10).filter((id, i) => StoryCh.CHAPTERS[i] && StoryCh.CHAPTERS[i].id === id);
  out.receipts = strArr(raw.receipts);
  out.records = strArr(raw.records);
  out.questDone = strArr(raw.questDone, 15);
  out.questActive = strArr(raw.questActive, 8).filter((id) => !out.questDone.includes(id));
  out.counters = numMap(raw.counters);
  out.endingSeen = strArr(raw.endingSeen, 10);
  out.endingComplete = raw.endingComplete === true;
  out.endingRewardClaimed = raw.endingRewardClaimed === true;
  out.cutscenesSeen = strArr(raw.cutscenesSeen, 16);
  out.zone = ZONE_INFO[raw.zone] ? raw.zone : 'arden_castle';
  out.discoveredZones = strArr(raw.discoveredZones, 16).filter((z) => !!ZONE_INFO[z]);
  if (!out.discoveredZones.length) out.discoveredZones = ['arden_castle'];
  out.discoveredFacilities = strArr(raw.discoveredFacilities, 32);
  out.talkCount = numMap(raw.talkCount);
  out.shrineVisits = intOf(raw.shrineVisits, 0);
  out.blessings = Array.isArray(raw.blessings) ? raw.blessings.filter((b) => isObj(b) && typeof b.id === 'string' && Number.isFinite(Number(b.expiresAtMin)) && Number.isFinite(Number(b.cooldownUntilMin))).slice(0, 1).map((b) => ({ id: b.id, expiresAtMin: Number(b.expiresAtMin), cooldownUntilMin: Number(b.cooldownUntilMin) })) : [];
  out.npcLineSeen = strArr(raw.npcLineSeen, 400);
  const rb = isObj(raw.boss) ? raw.boss : {};
  out.boss = {
    phaseId: ['phase_1', 'phase_2', 'phase_3'].includes(rb.phaseId) ? rb.phaseId : 'phase_1',
    seenTriggers: strArr(rb.seenTriggers, 8),
    defeated: rb.defeated === true,
    defeatedAtSec: rb.defeatedAtSec == null ? null : intOf(rb.defeatedAtSec, 0),
  };
  const rs = isObj(raw.stats) ? raw.stats : {};
  out.stats = {
    kills: intOf(rs.kills, 0), eliteKills: intOf(rs.eliteKills, 0), deaths: intOf(rs.deaths, 0),
    silverEarned: intOf(rs.silverEarned, 0), questsDone: intOf(rs.questsDone, 0),
    playTimeSec: intOf(rs.playTimeSec, 0), bossClearTimeSec: intOf(rs.bossClearTimeSec, 0),
    startedAtMs: rs.startedAtMs == null ? null : intOf(rs.startedAtMs, 0),
  };
  out.affinity = numMap(raw.affinity);
  out.titleId = typeof raw.titleId === 'string' ? raw.titleId : null;
  out.act2Unlocked = raw.act2Unlocked === true;
  out.completeAt = raw.completeAt == null ? null : intOf(raw.completeAt, 0);
  return out;
}

/** state 에 원장을 보장한다(원본 state 변형). */
export function ensureAct1OnState(state) {
  if (!isObj(state)) return null;
  if (!isObj(state.rpg)) state.rpg = {};
  if (!isObj(state.rpg.dungeon)) state.rpg.dungeon = {};
  const cur = state.rpg.dungeon[ACT1_FIELD];
  if (!isObj(cur) || cur.v !== 1) state.rpg.dungeon[ACT1_FIELD] = normalizeAct1Ledger(cur);
  return state.rpg.dungeon[ACT1_FIELD];
}

/** 본편 모험자 레벨(1~10) → 1막 챕터/축복 레벨(1~60). 챕터·퀘스트를 완주할수록 성장한다. */
export function act1LevelFrom(heroLevel, chapterCount, questCount) {
  const h = Math.max(1, Math.floor(Number(heroLevel) || 1));
  const c = Math.max(0, Math.floor(Number(chapterCount) || 0));
  const q = Math.max(0, Math.floor(Number(questCount) || 0));
  return Math.min(60, Math.max(1, h + c + Math.floor(q / 2)));
}

/** 뮤즈 DDD4 parseState 계약 형태. */
export function storyStateOf(ledger, level) {
  const l = normalizeAct1Ledger(ledger);
  return { level: Math.max(1, Math.floor(Number(level) || 1)), completedChapterIds: [...l.chapters], claimedReceiptIds: [...l.receipts], records: [...l.records] };
}
/** 뮤즈 DDD6 입력 계약 형태(공통 부분). */
export function questInputOf(ledger, level) {
  const l = normalizeAct1Ledger(ledger);
  return { level: Math.max(1, Math.floor(Number(level) || 1)), completedQuestIds: [...l.questDone], activeQuestIds: [...l.questActive], claimedReceiptIds: [...l.receipts], records: [...l.records] };
}

/** 본편 위치 → 1막 존. */
export function zoneFromGame(snap) {
  const s = snap || {};
  if (s.isVillage) {
    const dx = (Number(s.playerX) || 0) - SHRINE_POS.x, dz = (Number(s.playerZ) || 0) - SHRINE_POS.z;
    return Math.hypot(dx, dz) <= 5.2 ? 'goddess_shrine' : 'arden_castle';
  }
  if (s.field === 0 || s.field === 2) return 'blood_wasteland';
  if (s.field === 1) return 'cursed_forest';
  const f = Number(s.floor) || 0;
  if (f === 1) return 'catacombs';
  if (f === 2) return 'blood_corridor';
  if (f >= 3) return 'abyss_altar';
  return 'arden_castle';
}

/** 축복 진행 단계(DDD5 PROGRESS_STAGES). */
export function progressStageOf(ledger) {
  const n = ledger && ledger.chapters ? ledger.chapters.length : 0;
  if (n >= 9) return 'finale';
  if (n >= 5) return 'catacombs';
  if (n >= 2) return 'wasteland';
  return 'arrival';
}

/** 챕터 트리거 판정 — 챕터 id × 현재 관측값. */
export function chapterTriggerMet(chapterId, snap, ledger) {
  const s = snap || {};
  const zone = zoneFromGame(s);
  const deeper = (z) => ZONE_INFO[z] && ZONE_INFO[z].order > 0;
  const inTown = zone === 'arden_castle' || zone === 'goddess_shrine';
  const nearGate = Math.hypot((Number(s.playerX) || 0) - GATE_POS.x, (Number(s.playerZ) || 0) - GATE_POS.z) <= 5.0;
  const bossPresent = !!(s.boss && s.boss.alive) || Number(s.enemiesAlive || 0) > 0;
  switch (chapterId) {
    case 'ch01_descent': return zone === 'goddess_shrine';
    case 'ch02_gate': return inTown ? nearGate : deeper(zone);
    case 'ch03_wasteland': return zone === 'blood_wasteland' || zone === 'cursed_forest' || ['catacombs', 'blood_corridor', 'abyss_altar'].includes(zone);
    case 'ch04_forest': return zone === 'cursed_forest' || ['catacombs', 'blood_corridor', 'abyss_altar'].includes(zone) || (zone === 'blood_wasteland' && ((ledger.counters && ledger.counters.kill_blood_wasteland) || 0) >= 5);
    case 'ch05_return': return inTown || ZONE_INFO[zone].order >= 3;
    case 'ch06_catacombs': return ['catacombs', 'blood_corridor', 'abyss_altar'].includes(zone);
    case 'ch07_corridor': return ['blood_corridor', 'abyss_altar'].includes(zone);
    case 'ch08_altar': return zone === 'abyss_altar';
    case 'ch09_battle': return zone === 'abyss_altar' && bossPresent;
    case 'ch10_dawn': return inTown && (ledger.records || []).includes(ACT1_BOSS_RECORD);
    default: return false;
  }
}

/** 챕터 완료(원장 변형 + 결과 반환). 뮤즈 planComplete 가 단일 정산 가드. */
export function applyChapterComplete(work, chapterId, choiceId, level) {
  const res = StoryCh.planComplete({ chapterId, choiceId, state: storyStateOf(work, level) });
  if (!res.ok || res.duplicate) return res;
  work.chapters.push(chapterId);
  if (!work.receipts.includes(res.receiptId)) work.receipts.push(res.receiptId);
  if (res.affinityNpc) work.affinity[res.affinityNpc] = (work.affinity[res.affinityNpc] || 0) + (res.affinityDelta || 0);
  if (chapterId === 'ch01_descent') work.counters.interact_goddess_shrine = Math.max(work.counters.interact_goddess_shrine || 0, 1);
  if (chapterId === 'ch04_forest') work.counters.zone_cursed_forest = Math.max(work.counters.zone_cursed_forest || 0, 1);
  if (chapterId === 'ch05_return') work.counters.collect_prayer_candle = Math.max(work.counters.collect_prayer_candle || 0, 1);
  return res;
}

/** 보스 격파 1회 정산(원장 변형 + 결과). azgorath → blood_lord 단일 매핑. */
export function applyBossDefeat(work, { runId, silver, xp }) {
  if (work.records.includes(ACT1_BOSS_RECORD)) return { ok: true, duplicate: true, silver: 0, xp: 0, record: ACT1_BOSS_RECORD };
  const res = BossInt.planAct1BossDefeat({
    bossId: ACT1_BOSS_ALIAS, runId: String(runId || 'act1_run'),
    state: { records: [...work.records], claimedReceiptIds: [...work.receipts], silver: Math.max(0, Math.floor(Number(silver) || 0)), xp: Math.max(0, Math.floor(Number(xp) || 0)) },
  });
  if (!res.ok) return res;
  if (!res.duplicate) {
    work.records.push(res.record);
    if (!work.receipts.includes(res.receiptId)) work.receipts.push(res.receiptId);
  }
  work.boss.defeated = true;
  // 격파 트리거를 접두사 순서대로 정합화 (GGG5)
  const tr = BossPhases.planPhaseTransition({ prevPhaseId: work.boss.phaseId, hp: 0, maxHp: 1, seenTriggerIds: work.boss.seenTriggers, records: work.records });
  if (tr.ok) { work.boss.seenTriggers = tr.nextSeenTriggerIds; work.boss.phaseId = 'phase_3'; }
  return res;
}

/** 엔딩 에필로그 보상 1회 정산(GGG6). */
export function applyEndingReward(work, { silver, xp }) {
  const res = Ending.planEndingReward({
    records: [...work.records], ledger: [...work.receipts],
    silver: Math.max(0, Math.floor(Number(silver) || 0)), xp: Math.max(0, Math.floor(Number(xp) || 0)),
  });
  if (!res.ok) return res;
  if (!res.duplicate) {
    if (!work.receipts.includes(res.receiptKey)) work.receipts.push(res.receiptKey);
    work.endingRewardClaimed = true;
    work.titleId = res.payout.titleId;
  }
  return res;
}

/** 여신 성소 축복 기도 1회 계획/반영(원장 변형). */
export function applyBlessingPrayer(work, { blessingId, eventId, playerLevel, silver, nowMin }) {
  const res = Blessings.planPrayer({
    blessingId, eventId: String(eventId), playerLevel: Math.max(1, Math.min(100, Math.floor(Number(playerLevel) || 1))),
    silver: Math.max(0, Math.floor(Number(silver) || 0)), progressStage: progressStageOf(work),
    nowMin: Math.max(0, Math.floor(Number(nowMin) || 0)), activeBlessings: work.blessings.map((b) => ({ id: b.id, expiresAtMin: b.expiresAtMin, cooldownUntilMin: b.cooldownUntilMin })),
    claimedReceiptIds: [...work.receipts],
  });
  if (!res.ok) return res;
  if (res.duplicate) return res;
  work.receipts.push(res.receiptId);
  work.blessings = [{ id: res.blessing.id, expiresAtMin: res.blessing.expiresAtMin, cooldownUntilMin: res.blessing.cooldownUntilMin }];
  return res;
}

/** 주민 대화 1회(원장 변형). quest 카운터 연결 포함. */
export function applyNpcTalk(work, { npcId, slot, stage }) {
  const res = TownNpcs.planInteract({ npcId, slot, stage, seenLineKeys: work.npcLineSeen });
  if (!res.ok) return res;
  work.talkCount[npcId] = (work.talkCount[npcId] || 0) + 1;
  if (res.lineKey && !work.npcLineSeen.includes(res.lineKey)) work.npcLineSeen.push(res.lineKey);
  if (npcId === 'npc_bram_blacksmith') {
    work.counters.talk_blacksmith = (work.counters.talk_blacksmith || 0) + 1;
    if ((work.counters.collect_iron_ore || 0) < 3) work.counters.collect_iron_ore = 3; // 심부름 철광석 3
    if ((work.counters.collect_iron_ore || 0) >= 3) work.counters.deliver_iron_ore = Math.max(work.counters.deliver_iron_ore || 0, 3);
  } else if (npcId === 'npc_rosa_innkeeper') {
    work.counters.talk_innkeeper = (work.counters.talk_innkeeper || 0) + 1;
  } else if (npcId === 'npc_lina_guild_clerk') {
    work.counters.talk_guild_clerk = (work.counters.talk_guild_clerk || 0) + 1;
  } else if (npcId === 'npc_anselm_priest') {
    work.counters.talk_shrine_priest = (work.counters.talk_shrine_priest || 0) + 1;
  } else if (npcId === 'npc_garrick_guard') {
    work.counters.talk_gate_captain = (work.counters.talk_gate_captain || 0) + 1;
  }
  return res;
}

/** 퀘스트 자동 수락·완료(원장 변형). effects: [{kind:'silver'|'xp'|'toast', ...}] */
export function runQuestTick(work, level, effects = []) {
  const lv = Math.max(1, Math.min(60, Math.floor(Number(level) || 1)));
  let changed = false;
  // 1) 완료 판정 — 활성 퀘스트부터
  for (const id of [...work.questActive]) {
    const q = QuestChain.getQuest(id);
    if (!q) continue;
    const count = questObjectiveCount(work, q);
    if (count < q.objective.quantity) continue;
    const res = QuestChain.planComplete({
      questId: id, level: lv, completedQuestIds: [...work.questDone],
      claimedReceiptIds: [...work.receipts], records: [...work.records], objectiveCount: count,
    });
    if (res.ok && !res.duplicate) {
      work.questDone.push(id);
      work.questActive = work.questActive.filter((x) => x !== id);
      if (!work.receipts.includes(res.receiptId)) work.receipts.push(res.receiptId);
      work.stats.questsDone = work.questDone.length;
      effects.push({ kind: 'silver', amount: res.silver });
      effects.push({ kind: 'xp', amount: res.xp });
      effects.push({ kind: 'toast', text: `의뢰 완료 — ${q.titleKo} (+${res.silver} 은화 · +${res.xp} XP)` });
      changed = true;
    }
  }
  // 2) 수락 — 선행조건·레벨 충족·활성 5개 상한
  const avail = QuestChain.planAvailable({ level: lv, completedQuestIds: [...work.questDone], activeQuestIds: [...work.questActive] });
  if (avail.ok) {
    let accepted = 0;
    for (const id of avail.available) {
      if (work.questActive.length >= QuestChain.MAX_ACTIVE_QUESTS) break;
      const r = QuestChain.planAccept({ questId: id, level: lv, completedQuestIds: [...work.questDone], activeQuestIds: [...work.questActive] });
      if (r.ok) { work.questActive = r.nextActiveQuestIds; accepted += 1; changed = true; }
    }
    if (accepted > 0) effects.push({ kind: 'questsAccepted', count: accepted });
  }
  return { changed, active: [...work.questActive], done: [...work.questDone] };
}

/** 현재 트래커용 대표 퀘스트(메인 우선). */
export function currentTrackerQuest(work) {
  const active = (work.questActive || []).map((id) => QuestChain.getQuest(id)).filter(Boolean);
  if (!active.length) return null;
  active.sort((a, b) => (a.kind === 'main' ? 0 : 1) - (b.kind === 'main' ? 0 : 1) || (a.id < b.id ? -1 : 1));
  const q = active[0];
  return { quest: q, count: Math.min(q.objective.quantity, questObjectiveCount(work, q)), need: q.objective.quantity };
}

/* ══════════════════════════════════════════════════════════════════════════
   3. 런타임 브리지 (DOM + 엔진 훅)
   ══════════════════════════════════════════════════════════════════════════ */

const STYLE_ID = 'a1v48-style';
const CSS = `
.a1v48-root{position:absolute;inset:0;pointer-events:none;z-index:16;font-family:"Noto Serif KR","Noto Sans KR",serif;color:#f0e4cc;}
.a1v48-chip{position:absolute;left:10px;bottom:132px;width:236px;pointer-events:auto;display:flex;flex-direction:column;gap:3px;padding:6px 9px 7px;background:linear-gradient(180deg,rgba(16,14,12,.90),rgba(8,8,10,.82));border:1px solid #6a5632;border-left:2px solid #c9a54a;border-radius:4px;box-shadow:0 4px 14px rgba(0,0,0,.55);text-align:left;cursor:pointer;font:inherit;color:inherit;}
.a1v48-chip:hover{border-color:#c9a54a;background:linear-gradient(180deg,rgba(24,20,14,.94),rgba(10,10,12,.86));}
.a1v48-chip-mini{display:none;align-items:center;gap:4px;font:800 8.5px/1.25 "Noto Serif KR",serif;letter-spacing:.06em;color:#e8d8b2;white-space:nowrap;}
.a1v48-chip-mini b{color:#ffe0a0;font-weight:800;letter-spacing:0;}
.a1v48-chip-caret{font-style:normal;color:#c9a54a;font-size:8px;line-height:1;}
.a1v48-chip-more{display:none;}
.a1v48-chip-k{display:flex;justify-content:space-between;align-items:center;font:700 8.5px/1 "Noto Serif KR",serif;letter-spacing:.12em;color:#c9a54a;}
.a1v48-chip-k em{font-style:normal;color:#8f8674;letter-spacing:0;}
.a1v48-chip-t{font:800 12.5px/1.25 "Noto Serif KR",serif;color:#f6e8cc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.a1v48-chip-o{font:600 10px/1.35 "Noto Sans KR",sans-serif;color:#b9ad95;display:flex;justify-content:space-between;gap:6px;}
.a1v48-chip-o b{color:#ffe0a0;font-weight:700;white-space:nowrap;}
.a1v48-chip-bar{height:3px;border-radius:2px;background:#1c1812;overflow:hidden;}
.a1v48-chip-bar u{display:block;height:100%;background:linear-gradient(90deg,#8a6a1a,#f0c864);}
.a1v48-chip-bless{font:600 9px/1.3 "Noto Sans KR",sans-serif;color:#ffe0a0;display:flex;gap:4px;align-items:center;}
.a1v48-chip-bark{font:500 9px/1.3 "Noto Sans KR",sans-serif;color:#a9b6c9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.a1v48-banner{position:absolute;left:50%;top:94px;transform:translateX(-50%);pointer-events:none;padding:5px 18px;background:linear-gradient(180deg,rgba(28,10,8,.92),rgba(10,4,4,.9));border:1px solid #9a3a22;border-radius:3px;box-shadow:0 0 22px rgba(160,40,10,.45);text-align:center;opacity:0;transition:opacity .35s;}
.a1v48-banner.on{opacity:1;}
.a1v48-banner b{display:block;font:800 15px/1.25 "Noto Serif KR",serif;color:#ffd9a8;letter-spacing:.04em;}
.a1v48-banner span{display:block;font:600 10.5px/1.35 "Noto Sans KR",sans-serif;color:#e6b48c;}
.a1v48-banner.warn{border-color:#c9782a;}
.a1v48-cut{position:absolute;inset:0;pointer-events:none;z-index:42;}
.a1v48-cut[hidden]{display:none;}
/* v4.9 — 컷신 중 전투 조작 UI(조이스틱·스킬바·회피·벨트) 숨김 — 모바일 844×390 자막·스킵 버튼과 겹침 0 */
#dungeon.a1v48-cine .dg-joy,#dungeon.a1v48-cine .dg-skillbar,#dungeon.a1v48-cine .dg-dodge,#dungeon.a1v48-cine .dg-belt,#dungeon.a1v48-cine .dg-attack,#dungeon.a1v48-cine .dg-vact,#dungeon.a1v48-cine .dg-interact,#dungeon.a1v48-cine .dg-vlabels,#dungeon.a1v48-cine .dg-tut,#dungeon.a1v48-cine .dg-tut-reopen,#dungeon.a1v48-cine .dg-boss-clear{opacity:0 !important;pointer-events:none !important;}
.a1v48-cut i.bar{position:absolute;left:0;right:0;height:11%;background:#000;opacity:.92;}
.a1v48-cut i.bar.t{top:0;} .a1v48-cut i.bar.b{bottom:0;}
.a1v48-sub{position:absolute;left:50%;bottom:13.5%;transform:translateX(-50%);width:min(720px,84vw);text-align:center;background:linear-gradient(180deg,rgba(6,6,8,.78),rgba(4,4,6,.86));border:1px solid rgba(201,165,74,.45);border-radius:4px;padding:8px 16px 9px;box-shadow:0 6px 22px rgba(0,0,0,.6);}
.a1v48-sub b{display:block;font:700 11px/1 "Noto Serif KR",serif;color:#e0b354;letter-spacing:.08em;margin-bottom:3px;}
.a1v48-sub p{margin:0;font:600 15px/1.45 "Noto Serif KR",serif;color:#f6ecd8;text-shadow:0 1px 2px #000;}
.a1v48-skip{position:absolute;right:3%;bottom:2.6%;pointer-events:auto;padding:6px 14px;font:700 11px/1 "Noto Serif KR",serif;color:#ffe6b8;background:rgba(16,12,8,.82);border:1px solid #a8884a;border-radius:3px;cursor:pointer;}
.a1v48-skip:hover{border-color:#ffe2a8;background:rgba(30,22,12,.92);}
.a1v48-modal{position:absolute;inset:0;z-index:44;display:flex;align-items:center;justify-content:center;background:rgba(4,5,8,.72);backdrop-filter:blur(2px);padding:12px;pointer-events:auto;}
.a1v48-modal[hidden]{display:none;}
.a1v48-box{width:min(560px,94vw);max-height:86vh;overflow-y:auto;background:linear-gradient(180deg,#18171c 0%,#0b0c10 100%);border:2px solid #6a5632;border-radius:6px;padding:14px 18px 16px;box-shadow:0 0 0 1px #0a0b0e,0 12px 44px rgba(0,0,0,.85),inset 0 0 30px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:8px;}
.a1v48-k{font:700 9.5px/1 "Noto Serif KR",serif;letter-spacing:.16em;color:#c9a54a;}
.a1v48-box h2{margin:0;font:800 21px/1.25 "Noto Serif KR",serif;color:#f6e8cc;letter-spacing:.02em;}
.a1v48-box h3{margin:2px 0 0;font:700 13px/1.35 "Noto Serif KR",serif;color:#f0e0c0;}
.a1v48-box p{margin:0;font:500 12.5px/1.55 "Noto Sans KR",sans-serif;color:#d9cfba;}
.a1v48-lines{display:flex;flex-direction:column;gap:6px;padding:8px 10px;background:rgba(8,8,12,.55);border:1px solid #34302a;border-radius:4px;}
.a1v48-line{display:flex;gap:8px;align-items:baseline;font:500 12.5px/1.5 "Noto Sans KR",sans-serif;color:#e6dcc8;}
.a1v48-line b{flex:none;min-width:52px;font:700 11px/1.4 "Noto Serif KR",serif;color:#e0b354;}
.a1v48-choices{display:flex;flex-direction:column;gap:6px;}
.a1v48-btn{align-self:flex-start;min-height:38px;padding:7px 14px;font:700 12.5px/1.2 "Noto Serif KR",serif;color:#ffe6b8;background:linear-gradient(180deg,#2a2214,#14100a);border:1px solid #a8884a;border-radius:4px;cursor:pointer;}
.a1v48-btn:hover{border-color:#ffe2a8;background:linear-gradient(180deg,#3a2e1a,#191309);}
.a1v48-btn.ghost{color:#c9bfa8;border-color:#5a4e38;background:rgba(12,10,8,.6);}
.a1v48-btn.primary{background:linear-gradient(180deg,#5a3a18,#2a1808);border-color:#e0b354;color:#fff0cf;}
.a1v48-btn:disabled{opacity:.42;cursor:not-allowed;}
.a1v48-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:rgba(14,13,16,.66);border:1px solid #322e28;border-radius:4px;}
.a1v48-row main{display:flex;flex-direction:column;gap:2px;min-width:0;}
.a1v48-row main b{font:700 12.5px/1.3 "Noto Serif KR",serif;color:#f0e4cc;}
.a1v48-row main span{font:500 10px/1.35 "Noto Sans KR",sans-serif;color:#a99f8a;}
.a1v48-row small{font:600 9.5px/1.3 "Noto Sans KR",sans-serif;color:#c7b98a;}
.a1v48-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:5px;}
.a1v48-grid .a1v48-row{flex-direction:column;align-items:stretch;gap:3px;cursor:pointer;}
.a1v48-grid .a1v48-row:hover{border-color:#8a6a35;}
.a1v48-reward{display:flex;flex-wrap:wrap;gap:5px;}
.a1v48-pill{font:700 10px/1 "Noto Sans KR",sans-serif;color:#ffe0a0;border:1px solid #6a5632;border-radius:999px;padding:4px 8px;background:rgba(26,20,12,.8);}
.a1v48-pill.off{color:#7f7868;border-color:#33302a;background:rgba(12,12,14,.6);}
.a1v48-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid rgba(200,160,90,.22);padding-top:8px;}
.a1v48-fine{font:500 10px/1.4 "Noto Sans KR",sans-serif;color:#8f8674;}
.a1v48-toast{position:absolute;left:50%;top:8px;transform:translateX(-50%);pointer-events:none;padding:5px 14px;background:rgba(10,10,14,.9);border:1px solid #8a6a35;border-radius:3px;font:700 11.5px/1.3 "Noto Serif KR",serif;color:#ffe6b8;opacity:0;transition:opacity .25s;z-index:45;white-space:nowrap;max-width:86vw;overflow:hidden;text-overflow:ellipsis;}
.a1v48-toast.on{opacity:1;}
@media (max-width:1180px){ .a1v48-chip{left:10px;bottom:132px;width:214px;} }
@media (max-width:960px),(max-height:560px),(pointer:coarse){
  .a1v48-chip{left:auto;right:calc(4px + env(safe-area-inset-right,0px));top:calc(104px + env(safe-area-inset-top,0px));bottom:auto;width:auto;min-width:0;max-width:118px;padding:2px 6px 3px;gap:2px;border-left-width:1px;border-right:2px solid #c9a54a;border-left-color:rgba(180,150,80,.55);border-radius:10px;z-index:11;}
  .a1v48-chip.is-min{width:auto;padding:3px 8px;gap:0;border-radius:999px;}
  .a1v48-chip.is-min .a1v48-chip-k,.a1v48-chip.is-min .a1v48-chip-t,.a1v48-chip.is-min .a1v48-chip-o,.a1v48-chip.is-min .a1v48-chip-bar,.a1v48-chip.is-min .a1v48-chip-bless,.a1v48-chip.is-min .a1v48-chip-bark,.a1v48-chip.is-min .a1v48-chip-more{display:none;}
  .a1v48-chip.is-min .a1v48-chip-mini{display:flex;}
  .a1v48-chip:not(.is-min) .a1v48-chip-mini{display:none;}
  .a1v48-chip.is-open .a1v48-chip-more{display:block;margin-top:1px;padding-top:3px;border-top:1px solid rgba(200,160,90,.25);font:700 8px/1.3 "Noto Serif KR",serif;color:#ffe0a0;text-align:center;}
  .a1v48-chip-k{font-size:7px;letter-spacing:.06em;}
  .a1v48-chip-t{font-size:9.5px;}
  .a1v48-chip-o{font-size:8px;flex-direction:column;gap:1px;}
  .a1v48-chip-bark,.a1v48-chip-bless{display:none;}
  .a1v48-banner{top:72px;padding:4px 12px;} .a1v48-banner b{font-size:12px;} .a1v48-banner span{font-size:9px;}
  .a1v48-sub{padding:5px 10px 6px;bottom:15%;} .a1v48-sub p{font-size:12px;} .a1v48-sub b{font-size:9.5px;}
  .a1v48-skip{padding:5px 10px;font-size:10px;}
  .a1v48-box{padding:10px 12px 12px;gap:6px;max-height:92%;} .a1v48-box h2{font-size:16px;} .a1v48-box p{font-size:11px;}
  .a1v48-btn{min-height:34px;padding:6px 10px;font-size:11px;}
}
`;

const MODAL_KO = Object.freeze({
  chapter: '1막 스토리', ending: '1막 엔딩', finale: '1막 클리어', shrine: '초코 여신 성소', npc: '아르덴 성 주민',
  npcTalk: '주민 대화', map: '1막 지도 · 기록', blessing: '여신의 축복',
});

/**
 * 1막 완전 통합 브리지 초기화(멱등). 반드시 브라우저(DOM) 런타임에서 호출한다.
 * opts: { THREE, api, camera, scene, camClamp, getHud, getSnap, setFrozen }
 */
export function initAct1FullBridge(opts = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (window.__ACT1_BRIDGE__ && window.__ACT1_BRIDGE__.alive) return window.__ACT1_BRIDGE__;
  const rootHost = document.getElementById('dungeon');
  if (!rootHost) return null;

  const THREE = opts.THREE || null;
  const api = opts.api || null;
  const camera = opts.camera || null;
  const scene = opts.scene || null;
  const getSnap = typeof opts.getSnap === 'function' ? opts.getSnap : null;
  const getHud = typeof opts.getHud === 'function' ? opts.getHud : null;
  const setFrozenFn = typeof opts.setFrozen === 'function' ? opts.setFrozen : ((v) => { try { api && api.setFrozen && api.setFrozen(v); } catch (e) { /* */ } });
  const getActorsFn = typeof opts.getActors === 'function' ? opts.getActors : null;

  const dbg = {
    lastErr: null, cutscene: null, modal: null, frozenByUs: false, pumping: false, pumpTimer: 0, storyCut: null,
    cut: null, arena: null, arenaGroup: null, arenaCenter: null, arenaFloor: -1, lastBarkAt: 0, lastBarkNpc: 0,
    bossNote: null, bossNoteAt: 0, lastPatternId: null, patternT: 0, tickT: 0, lastFrame: 0, playAcc: 0, obsInit: false,
    destroyed: false, hud: null, snap: null, zone: 'arden_castle',
  };
  const obs = { runKey: '', runKilled: 0, bossKills: 0, lastReceiptCount: 0 };

  function sw() { return typeof window !== 'undefined' ? window.__SW : null; }
  function getState() { const s = sw(); return s && s.state ? s.state : null; }
  function ledgerOf(state) {
    try {
      const dg = state && state.rpg && state.rpg.dungeon;
      return dg && dg[ACT1_FIELD] ? normalizeAct1Ledger(dg[ACT1_FIELD]) : createAct1Ledger();
    } catch (e) { return createAct1Ledger(); }
  }
  function cloneLedger(l) { return JSON.parse(JSON.stringify(normalizeAct1Ledger(l))); }
  function heroLevelOfState(state) {
    try {
      const xp = state && state.rpg && state.rpg.chars && state.rpg.chars.asel ? state.rpg.chars.asel.xp : 0;
      return levelFromXp(xp);
    } catch (e) { return 1; }
  }
  function act1LevelOfState(state, ledger) {
    return act1LevelFrom(heroLevelOfState(state), ledger ? ledger.chapters.length : 0, ledger ? ledger.questDone.length : 0);
  }

  /* ── 상태 커밋(단일 트랜잭션: 원장 + 은화 + XP + 저장) ───────────────── */
  function commit(mutator) {
    const s = sw();
    if (!s || !s.store || typeof s.store.set !== 'function') return null;
    const cur = getState();
    if (!cur) return null;
    let next, res;
    try { next = JSON.parse(JSON.stringify(cur)); } catch (e) { return null; }
    const work = ensureAct1OnState(next);
    res = mutator ? mutator(next, work, next.rpg.dungeon) : null;
    if (res === false) return null;
    try { s.store.set(next); } catch (e) { dbg.lastErr = 'commit:set:' + String(e && e.message || e); }
    try { Save.save(next); } catch (e) { /* 저장 실패는 치명적이지 않다 */ }
    return res === undefined ? true : res;
  }

  /** 은화·XP·토스트 효과를 원장과 함께 한 번에 반영한다. */
  function applyEffects(next, work, effects) {
    for (const ef of effects || []) {
      if (!ef) continue;
      if (ef.kind === 'silver' && ef.amount) {
        const amt = Math.max(0, Math.floor(Number(ef.amount) || 0));
        if (amt > 0) {
          next.silver = Math.max(0, Math.round(((Number(next.silver) || 0) + amt) * 100) / 100);
          work.stats.silverEarned += amt;
        }
      } else if (ef.kind === 'xp' && ef.amount) {
        const amt = Math.max(0, Math.floor(Number(ef.amount) || 0));
        if (amt > 0) { try { addXp(next, 'asel', amt); } catch (e) { /* */ } }
      }
    }
  }

  /* ── DOM 구성 ─────────────────────────────────────────────────────── */
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style'); st.id = STYLE_ID; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  let host = document.getElementById('a1v48');
  if (host) host.remove();
  host = document.createElement('div');
  host.id = 'a1v48'; host.className = 'a1v48-root';
  host.innerHTML = `
    <button type="button" class="a1v48-chip is-min" id="a1v48Chip" aria-label="1막 진행 — 눌러서 펼치고, 자세히에서 스토리·의뢰·지도를 엽니다" aria-expanded="false">
      <span class="a1v48-chip-mini"><span>ACT I</span><b id="a1v48ChipMini">1/10</b><i class="a1v48-chip-caret" aria-hidden="true">▾</i></span>
      <span class="a1v48-chip-k"><span>ACT I · 1막</span><em id="a1v48ChipCh">1/10</em></span>
      <span class="a1v48-chip-t" id="a1v48ChipTitle">여신의 강림</span>
      <span class="a1v48-chip-o"><span id="a1v48ChipObj">여신 성소로 이동</span><b id="a1v48ChipProg"></b></span>
      <span class="a1v48-chip-bar"><u id="a1v48ChipBar" style="width:0%"></u></span>
      <span class="a1v48-chip-bless" id="a1v48ChipBless" hidden></span>
      <span class="a1v48-chip-bark" id="a1v48ChipBark" hidden></span>
      <span class="a1v48-chip-more" id="a1v48ChipMore">자세히 · 스토리/의뢰/지도 ▸</span>
    </button>
    <div class="a1v48-banner" id="a1v48Banner" hidden></div>
    <div class="a1v48-cut" id="a1v48Cut" hidden>
      <i class="bar t"></i><i class="bar b"></i>
      <div class="a1v48-sub"><b id="a1v48SubWho"></b><p id="a1v48SubText"></p></div>
      <button type="button" class="a1v48-skip" id="a1v48Skip">건너뛰기 ▸</button>
    </div>
    <div class="a1v48-modal" id="a1v48Modal" hidden><div class="a1v48-box" id="a1v48Box"></div></div>
    <div class="a1v48-toast" id="a1v48Toast"></div>`;
  rootHost.appendChild(host);
  const $ = (id) => document.getElementById(id);
  const ui = {
    host, chip: $('a1v48Chip'), chipCh: $('a1v48ChipCh'), chipTitle: $('a1v48ChipTitle'), chipObj: $('a1v48ChipObj'), chipProg: $('a1v48ChipProg'),
    chipBar: $('a1v48ChipBar'), chipBless: $('a1v48ChipBless'), chipBark: $('a1v48ChipBark'), chipMini: $('a1v48ChipMini'),
    banner: $('a1v48Banner'), cut: $('a1v48Cut'), subWho: $('a1v48SubWho'), subText: $('a1v48SubText'), skip: $('a1v48Skip'),
    modal: $('a1v48Modal'), box: $('a1v48Box'), toast: $('a1v48Toast'),
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let modalState = null; // { kind, ... }
  let coverPrevFrozen = false;
  let coverDepth = 0;

  function freezeForCover() {
    if (coverDepth === 0) {
      try {
        const sn = readSnap();
        coverPrevFrozen = !!(sn && sn.frozen);
        if (!coverPrevFrozen) setFrozenFn(true);
      } catch (e) { coverPrevFrozen = false; }
    }
    coverDepth += 1;
  }
  function unfreezeForCover() {
    if (coverDepth > 0) coverDepth -= 1;
    if (coverDepth === 0) {
      if (!coverPrevFrozen) { try { setFrozenFn(false); } catch (e) { /* */ } }
      coverPrevFrozen = false;
    }
  }

  // ?v=89 — 모바일 가로: 퀘스트 카드는 기본 '완전 접힘 1줄 미니 칩'(ACT I · 7/10 ▾)으로 시작해
  //   전투 화면·스킬 버튼을 1px도 가리지 않는다. 탭하면 펼침, 다시 탭하거나 바깥을 탭하면 즉시 접힘.
  let chipExpanded = false;
  function chipIsCompact() {
    try { return !!(window.matchMedia && window.matchMedia('(max-width: 960px), (max-height: 560px), (pointer: coarse)').matches); } catch (e) { return false; }
  }
  function applyChipMode() {
    if (!ui.chip) return;
    const compact = chipIsCompact();
    const collapsed = compact && !chipExpanded;
    ui.chip.classList.toggle('is-min', collapsed);
    ui.chip.classList.toggle('is-open', compact && chipExpanded);
    ui.chip.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }
  function collapseChip() { if (chipExpanded) { chipExpanded = false; applyChipMode(); } }

  let toastT = 0;
  function toast(text) {
    if (!text) return;
    ui.toast.textContent = String(text).slice(0, 120);
    ui.toast.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => ui.toast.classList.remove('on'), 2600);
  }
  let bannerT = 0;
  function banner(title, sub, warn) {
    ui.banner.innerHTML = `<b>${esc(title)}</b><span>${esc(sub || '')}</span>`;
    ui.banner.classList.toggle('warn', !!warn);
    ui.banner.hidden = false;
    requestAnimationFrame(() => ui.banner.classList.add('on'));
    clearTimeout(bannerT); bannerT = setTimeout(() => { ui.banner.classList.remove('on'); setTimeout(() => { if (!ui.banner.classList.contains('on')) ui.banner.hidden = true; }, 400); }, warn ? 2600 : 3800);
  }

  /* ── 관측(스냅샷/HUD) ─────────────────────────────────────────────── */
  function readSnap() {
    let sn = null;
    try { sn = getSnap ? getSnap() : null; } catch (e) { dbg.lastErr = 'snap:' + String(e && e.message || e); }
    if (!sn) {
      try { const d = api && api.debug ? api.debug() : null; if (d) sn = { floor: d.floor, field: (d.batch5 && d.batch5.field != null) ? d.batch5.field : null, isVillage: !!(d.isVillage || d.floor === 0 || d.theme === 'village'), isBoss: /abyss|boss/.test(String(d.theme || '')), playerX: d.player ? d.player.x : 0, playerZ: d.player ? d.player.z : 0, boss: d.boss ? { x: d.boss.x, z: d.boss.z, alive: !!d.boss.alive, hp: d.boss.hp, maxHp: d.boss.maxHp, hpPct: d.boss.maxHp ? d.boss.hp / d.boss.maxHp : 0 } : null, enemiesAlive: d.alive, frozen: d.frozen }; } catch (e) { /* */ }
    }
    if (!sn) return null;
    if (sn.field == null) {
      try { const st = getState(); const r = st && st.rpg && st.rpg.dungeon ? st.rpg.dungeon.activeRun : null; if (r && r.field != null) sn.field = r.field; } catch (e) { /* */ }
    }
    dbg.snap = sn;
    return sn;
  }

  /* ── 3D 컷신 (darkchoco_cutscene_v48) ─────────────────────────────── */
  let director = null;
  let camClamp = opts.camClamp || null;
  let camClampOrig = null;
  try {
    if (THREE && camera && Cutscene3D && typeof Cutscene3D.createCutsceneDirector === 'function') {
      director = Cutscene3D.createCutsceneDirector(THREE, { camera, reducedMotion: !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) });
    }
  } catch (e) { director = null; dbg.lastErr = 'director:' + String(e && e.message || e); }

  function lockEngineCamera(lock) {
    if (!camClamp) return;
    try {
      if (lock) { if (!camClampOrig) { camClampOrig = camClamp.update; camClamp.update = () => ({ ok: false }); } }
      else if (camClampOrig) { camClamp.update = camClampOrig; camClampOrig = null; }
    } catch (e) { /* */ }
  }

  function showSubtitle(payload) {
    if (!payload) { ui.subWho.textContent = ''; ui.subText.textContent = ''; return; }
    ui.subWho.textContent = payload.speaker || '';
    ui.subText.textContent = payload.text || '';
  }

  /* ── 1막 스토리 시네마틱 6컷 (v49) — 카메라 + 배우 모션 + 자막 ─────── */
  let storyPlayer = null;
  try {
    if (THREE && camera && StoryCin && typeof StoryCin.createStoryCinematicPlayer === 'function') {
      storyPlayer = StoryCin.createStoryCinematicPlayer(THREE, {
        camera, scene, getActors: getActorsFn,
        reducedMotion: !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches),
      });
    }
  } catch (e) { storyPlayer = null; dbg.lastErr = 'storyPlayer:' + String(e && e.message || e); }

  function isStoryCinematicSeen(L, id) {
    return !!(L && Array.isArray(L.records) && L.records.includes(storyCinematicRecord(id)));
  }
  function storyOrigin(def) {
    const sn = readSnap();
    const px = sn && sn.playerX != null ? sn.playerX * WORLD_SCALE : 0;
    const pz = sn && sn.playerZ != null ? sn.playerZ * WORLD_SCALE : 0;
    if (def.id === 'arden_departure') return [-33, 3.0, 1.2];
    if (def.id === 'catacomb_entry') return [0, 2.6, 0];
    if (def.id === 'boss_appearance' || def.id === 'boss_defeat') return (sn && sn.boss) ? [sn.boss.x * WORLD_SCALE, 2.6, sn.boss.z * WORLD_SCALE] : [px, 2.6, pz];
    if (def.id === 'wasteland_encounter') return [px, 3.0, pz];
    if (def.id === 'epilogue') return [px, 3.0, pz];
    return [px, 3.0, pz];
  }

  function startStoryCinematic(id) {
    if (dbg.cut || !storyPlayer) return false;
    const def = StoryCin.getCinematic(id);
    if (!def) return false;
    try {
      const res = storyPlayer.play(id, {
        origin: storyOrigin(def),
        onSubtitle: (p) => showSubtitle(p),
        onComplete: () => finishCutscene(def, false),
      });
      if (!res || !res.ok) return false;
    } catch (e) { dbg.lastErr = 'storyPlay:' + String(e && e.message || e); return false; }
    dbg.cut = { def, kind: 'story', t0: performance.now() };
    dbg.cutscene = def.id;
    dbg.storyCut = def.id;
    try { rootHost.classList.add('a1v48-cine'); } catch (e) { /* */ }
    freezeForCover();
    lockEngineCamera(true);
    ui.cut.hidden = false;
    ui.skip.hidden = false;
    showSubtitle(null);
    return true;
  }

  function startCutscene(def) {
    if (!def || !director || dbg.cut) return false;
    const sn = readSnap();
    let origin = [...def.origin];
    if (def.id === 'azgoras_entrance' && sn && sn.boss) origin = [sn.boss.x * WORLD_SCALE, 2.6, sn.boss.z * WORLD_SCALE];
    if (def.id === 'catacomb_unseal' && sn && sn.playerX != null) origin = [0, 2.6, 0];
    try {
      const ok = director.play(def.id, {
        origin,
        onSubtitle: (p) => showSubtitle(p),
        onComplete: () => finishCutscene(def, false),
      });
      if (!ok) return false;
    } catch (e) { dbg.lastErr = 'cutPlay:' + String(e && e.message || e); return false; }
    dbg.cut = { def, kind: 'legacy', t0: performance.now() };
    dbg.cutscene = def.id;
    try { rootHost.classList.add('a1v48-cine'); } catch (e) { /* */ }
    freezeForCover();
    lockEngineCamera(true);
    ui.cut.hidden = false;
    ui.skip.hidden = false;
    showSubtitle(null);
    return true;
  }

  function finishCutscene(def, skipped) {
    if (!dbg.cut) return;
    const d = dbg.cut.def || def;
    const kind = dbg.cut.kind || 'legacy';
    const museId = d.museId || d.legacyMuseId || null;
    dbg.cut = null; dbg.cutscene = null; dbg.storyCut = null;
    try {
      if (kind === 'story') { if (storyPlayer && storyPlayer.isPlaying()) storyPlayer.skip(); }
      else if (director && director.isPlaying()) director.skip();
    } catch (e) { /* */ }
    lockEngineCamera(false);
    try { rootHost.classList.remove('a1v48-cine'); } catch (e) { /* */ }
    ui.cut.hidden = true;
    showSubtitle(null);
    // 컷신 시청 기록(뮤즈 BBB1 completionRecord + 원장 + 스토리 시네마틱 기록)
    commit((next, work) => {
      if (museId && !work.cutscenesSeen.includes(museId)) work.cutscenesSeen.push(museId);
      const rec = museId ? `cutscene:${museId}:seen` : null;
      if (rec && !work.records.includes(rec)) work.records.push(rec);
      if (kind === 'story') {
        const r2 = storyCinematicRecord(d.id);
        if (!work.records.includes(r2)) work.records.push(r2);
      }
    });
    unfreezeForCover();
    // 아즈고라스 격파 컷신 → 1막 엔딩 모달로 이어 붙인다
    if (kind === 'story' && d.id === 'boss_defeat') {
      setTimeout(() => { try { openEndingModal(); } catch (e) { /* */ } }, 260);
      return;
    }
    setTimeout(() => { try { pump(); maybeAdvance(); } catch (e) { /* */ } }, 80);
  }

  /* ── 금빛 보스 아레나 (darkchoco_arena_v48) ────────────────────────── */
  function ensureArena(sn) {
    if (!THREE || !scene || !Arena3D || typeof Arena3D.createBossArena !== 'function') return null;
    if (dbg.arena) return dbg.arena;
    try {
      const bx = sn && sn.boss ? sn.boss.x * WORLD_SCALE : 0;
      const bz = sn && sn.boss ? sn.boss.z * WORLD_SCALE : 0;
      dbg.arenaCenter = { x: bx, z: bz };
      dbg.arena = Arena3D.createBossArena(THREE, { preset: 'blood_lord', radius: 8.5 * WORLD_SCALE, x: bx, y: 0.05, z: bz, intensity: 0.9, phase: 1 });
      dbg.arenaGroup = dbg.arena.group;
      scene.add(dbg.arenaGroup);
      dbg.arenaGroup.visible = false;
    } catch (e) { dbg.arena = null; dbg.arenaGroup = null; dbg.lastErr = 'arena:' + String(e && e.message || e); }
    return dbg.arena;
  }

  /* ── 모달 렌더 ────────────────────────────────────────────────────── */
  // ?v=89 — 엔딩 5컷 자동 넘김: 예전에는 수동 [계속]만 있었다. 대사 길이에 비례해 넉넉히(6.0~9.5초) 자동 진행하되
  //   [계속 ▸] 버튼은 그대로 두어 원하면 바로 넘길 수 있다. 모달이 열려 있는 동안 엔진은 일시정지된다.
  const ENDING_AUTO_MIN_MS = 6000, ENDING_AUTO_MAX_MS = 9500, ENDING_AUTO_PER_CHAR_MS = 55;
  function endingSceneAutoMs(scene) {
    const chars = ((scene && scene.lines) || []).join(' ').length;
    return Math.max(ENDING_AUTO_MIN_MS, Math.min(ENDING_AUTO_MAX_MS, ENDING_AUTO_MIN_MS + Math.round(chars * ENDING_AUTO_PER_CHAR_MS)));
  }
  let endingAutoT = 0;
  function scheduleEndingAuto() {
    clearTimeout(endingAutoT); endingAutoT = 0;
    if (!modalState || modalState.kind !== 'ending' || modalState.stage !== 'scene') return;
    const ms = endingSceneAutoMs(modalState.scene);
    dbg.endingAutoMs = ms;
    const scn = modalState.scene;
    endingAutoT = setTimeout(() => { if (modalState && modalState.kind === 'ending' && modalState.stage === 'scene' && modalState.scene === scn) { try { endingNext(); } catch (e) { /* */ } } }, ms);
  }

  function openModal(state) {
    modalState = state; dbg.modal = state ? state.kind : null;
    chipExpanded = false; applyChipMode();
    ui.modal.hidden = false;
    renderModal();
  }
  function closeModal(silent) {
    const wasOpen = !!modalState;
    clearTimeout(endingAutoT); endingAutoT = 0;
    modalState = null; dbg.modal = null;
    ui.modal.hidden = true; ui.box.innerHTML = '';
    if (wasOpen) unfreezeForCover();
    if (!silent) setTimeout(() => { try { pump(); maybeAdvance(); } catch (e) { /* */ } }, 60);
  }
  function speakName(id) {
    const st = getState();
    const hero = (st && st.rpg && st.rpg.heroName) || '아셀';
    if (id === 'hero') return hero;
    return SPEAKER_KO[id] || id || '';
  }

  function renderModal() {
    if (!modalState) return;
    const st = getState(); const L = ledgerOf(st); const lv = act1LevelOfState(st, L);
    const M = modalState;
    let html = '';
    if (M.kind === 'chapter') {
      const plan = M.plan; const ch = StoryCh.getChapter(M.chapterId);
      const lines = (plan.lines || []).map((l) => `<div class="a1v48-line"><b>${esc(speakName(l.speaker))}</b><span>${esc(l.text)}</span></div>`).join('');
      const choices = (plan.choices || []).map((c, i) => `<button type="button" class="a1v48-btn primary" data-a1="chapter-choice" data-idx="${i}">${esc(c.label)}</button>`).join('');
      html = `<div class="a1v48-k">1막 · 제${ch ? ch.order : L.chapters.length + 1}장 / 10</div>
        <h2>${esc(ch ? ch.title : '')}</h2>
        <div class="a1v48-lines">${lines}</div>
        <div class="a1v48-choices">${choices}</div>
        <div class="a1v48-foot"><span class="a1v48-fine">보상: 은화 ${ch ? ch.reward.silver : 0} · XP ${ch ? ch.reward.xp : 0} (선택에 따라 추가)</span></div>`;
    } else if (M.kind === 'ending') {
      html = renderEnding(M, L);
    } else if (M.kind === 'finale') {
      html = renderFinale(M);
    } else if (M.kind === 'shrine') {
      html = renderShrine(M, st, L, lv);
    } else if (M.kind === 'npc') {
      html = renderNpcList(st, L, lv);
    } else if (M.kind === 'npcTalk') {
      const r = M.result;
      html = `<div class="a1v48-k">${esc(MODAL_KO.npcTalk)} · ${esc(STAGE_KO[M.stage] || '')}</div>
        <h2>${esc(M.npcName)}</h2>
        <p class="a1v48-fine">${esc(ROLE_KO[M.role] || M.role || '')} · ${esc(M.locationKo || M.location || '')}${M.available ? '' : ' · 자리 비움'}</p>
        <div class="a1v48-lines"><div class="a1v48-line"><b>${esc(M.npcName)}</b><span>${esc(r && r.line ? r.line.textKo : '지금은 자리에 없습니다.')}</span></div></div>
        ${M.services && M.services.length ? `<div class="a1v48-reward">${M.services.map((s) => `<span class="a1v48-pill">${esc(SERVICE_KO[s] || s)}</span>`).join('')}</div>` : ''}
        <div class="a1v48-foot"><button type="button" class="a1v48-btn ghost" data-a1="npc-back">주민 목록으로</button><button type="button" class="a1v48-btn primary" data-a1="modal-close">계속</button></div>`;
    } else if (M.kind === 'map') {
      html = renderMapPanel(st, L, lv);
    } else if (M.kind === 'panel') {
      html = renderTrackerPanel(st, L, lv);
    }
    ui.box.innerHTML = html;
    scheduleEndingAuto();
  }

  function renderEnding(M, L) {
    if (M.stage === 'defeat') {
      const lines = (BossPhases.DEFEAT_DIALOGUE || []).map((t) => `<div class="a1v48-line"><b>아즈고라스</b><span>${esc(t)}</span></div>`).join('');
      return `<div class="a1v48-k">1막 엔딩 · 아즈고라스 격파</div><h2>심연의 군주가 쓰러졌다</h2>
        <div class="a1v48-lines">${lines}</div>
        <div class="a1v48-foot"><span class="a1v48-fine">보스 격파 기록 완료 · 보상 1회 정산</span><button type="button" class="a1v48-btn primary" data-a1="ending-next">계속</button></div>`;
    }
    if (M.stage === 'scene') {
      const sc = M.scene;
      const lines = (sc.lines || []).map((t) => `<div class="a1v48-line"><b>${esc(sc.speaker)}</b><span>${esc(t)}</span></div>`).join('');
      return `<div class="a1v48-k">1막 에필로그 · ${esc(sc.title)}</div><h2>${esc(sc.title)}</h2>
        <div class="a1v48-lines">${lines}</div>
        <div class="a1v48-foot"><span class="a1v48-fine">${L.endingSeen.length + 1} / ${Ending.ENDING_SCENES.length} · 자동 진행 ${(endingSceneAutoMs(M.scene) / 1000).toFixed(1)}초</span><button type="button" class="a1v48-btn primary" data-a1="ending-next">계속 ▸</button></div>`;
    }
    if (M.stage === 'reward') {
      const p = M.payout || {};
      const teaser = Ending.ACT2_TEASER;
      return `<div class="a1v48-k">1막 클리어 · 잿빛 새벽</div><h2>아르덴에 새벽이 돌아왔다</h2>
        <div class="a1v48-reward"><span class="a1v48-pill">은화 +${esc(p.silver || 0)}</span><span class="a1v48-pill">XP +${esc(p.xp || 0)}</span><span class="a1v48-pill">칭호 · 아르덴의 새벽 영웅</span></div>
        <div class="a1v48-lines"><div class="a1v48-line"><b>${esc(teaser.title)}</b><span>${esc((teaser.lines || []).join(' '))}</span></div></div>
        <div class="a1v48-foot"><span class="a1v48-fine">보상 지급 완료 · 중복 지급 없음</span><button type="button" class="a1v48-btn primary" data-a1="ending-close">마을로 돌아간다</button></div>`;
    }
    return '';
  }

  function renderFinale(M) {
    const sum = M.summary;
    if (!sum || !sum.ok) return `<div class="a1v48-k">1막 클리어</div><h2>1막을 완주했습니다</h2><p>클리어 요약을 준비하지 못했습니다.</p><div class="a1v48-foot"><button type="button" class="a1v48-btn primary" data-a1="modal-close">계속</button></div>`;
    const rows = sum.statRows.map((r) => `<div class="a1v48-row"><main><b>${esc(r.labelKo)}</b></main><small>${esc(r.value)} ${esc(r.unitKo)}</small></div>`).join('');
    const bridge = sum.bridgeLines.map((l) => `<div class="a1v48-line"><b>${esc(l.speakerKo)}</b><span>${esc(l.textKo)}</span></div>`).join('');
    const credits = sum.credits.map((c) => `<span class="a1v48-pill">${esc(c.roleKo)} · ${esc((c.namesKo || []).join(', '))}</span>`).join('');
    return `<div class="a1v48-k">1막 클리어 · 등급 ${esc(sum.grade)} (${esc(sum.score)}점)</div><h2>${esc(sum.heroNameKo)}, 잿빛 새벽의 영웅</h2>
      <div class="a1v48-grid">${rows}</div>
      <h3>2막으로 — 항구 도시</h3>
      <div class="a1v48-lines">${bridge}</div>
      <div class="a1v48-reward">${credits}</div>
      <div class="a1v48-foot"><span class="a1v48-fine">1막 완료 기록 저장 · 2막 해금</span><button type="button" class="a1v48-btn primary" data-a1="modal-close">닫기</button></div>`;
  }

  function renderShrine(M, st, L, lv) {
    const d = M.dialogue;
    const lines = d && d.ok ? d.lines.map((l) => `<div class="a1v48-line"><b>${esc(SHRINE_SPEAKER_KO[l.speaker] || l.speaker)}</b><span>${esc(l.text)}</span></div>`).join('') : `<p class="a1v48-fine">${esc((d && d.reason) || '기도를 준비하지 못했습니다.')}</p>`;
    const choices = d && d.ok ? d.choices.map((c) => `<button type="button" class="a1v48-btn" data-a1="shrine-choice" data-id="${esc(c.id)}">${esc(c.label)}</button>`).join('') : '';
    const nowMin = Math.floor((NOW_INJECTED ? NOW_INJECTED.now() : 0) / 60000);
    const stage = progressStageOf(L);
    const active = Blessings.planActiveEffects({ nowMin, activeBlessings: L.blessings.map((b) => ({ id: b.id, expiresAtMin: b.expiresAtMin, cooldownUntilMin: b.cooldownUntilMin })) });
    const activeName = active.ok && active.activeId ? (Blessings.getBlessing(active.activeId) || {}).nameKo : null;
    const stageIdx = Blessings.PROGRESS_STAGES.indexOf(stage);
    const rows = Blessings.GODDESS_BLESSINGS.map((b) => {
      const unlocked = Blessings.PROGRESS_STAGES.indexOf(b.unlockStage) <= stageIdx && lv >= b.minLevel;
      const eff = b.effects.map((e) => `${({ attack: '공격력', defense: '방어력', max_hp: '생명력', crit_rate: '치명타', move_speed: '이동속도', xp_gain: '경험치 획득', silver_gain: '은화 획득', drop_rate: '드롭률' })[e.stat] || e.stat} +${e.pct}%`).join(' · ');
      const reason = !unlocked ? (Blessings.PROGRESS_STAGES.indexOf(b.unlockStage) > stageIdx ? `${STAGE_KO[b.unlockStage]} 단계 개방` : `Lv.${b.minLevel} 필요`) : '';
      return `<div class="a1v48-row"><main><b>${esc(b.nameKo)}</b><span>${esc(eff)} · ${b.durationMin}분 · 은화 ${b.prayerSilver}</span><small>${esc(reason || b.dialogueKo)}</small></main>
        <button type="button" class="a1v48-btn ${unlocked ? 'primary' : ''}" data-a1="pray" data-id="${esc(b.id)}" ${unlocked ? '' : 'disabled'}>기도</button></div>`;
    }).join('');
    return `<div class="a1v48-k">${esc(MODAL_KO.shrine)} · ${esc(STAGE_KO[stage])} 단계 · Lv.${lv}</div>
      <h2>초코 여신 성소</h2>
      ${d && d.ok ? `<p class="a1v48-fine">${esc(d.mood ? ({ warm: '온화한', solemn: '엄숙한', urgent: '다급한', joyful: '기쁨에 찬' }[d.mood] || '') : '')} 기운이 감돌고 있다.</p>` : ''}
      <div class="a1v48-lines">${lines}</div>
      <div class="a1v48-choices">${choices}</div>
      <h3>여신의 축복 <small class="a1v48-fine">${activeName ? `활성: ${esc(activeName)} · ${active.remainingMin}분 남음` : '활성 축복 없음'}</small></h3>
      <div class="a1v48-choices">${rows}</div>
      <div class="a1v48-foot"><span class="a1v48-fine">은화 ${Math.floor(Number(st.silver) || 0)} · 기도는 하루 1회 · 재접속해도 중복 지급 없음</span><button type="button" class="a1v48-btn ghost" data-a1="modal-close">나가기</button></div>`;
  }

  function renderNpcList(st, L, lv) {
    const hour = nowHour();
    const slot = NpcSched.slotForHour(hour) || 'day';
    const stage = progressStageOf(L);
    const rows = TownNpcs.NPCS.map((n) => {
      const r = TownNpcs.planRoutine({ npcId: n.id, slot });
      const loc = r && r.ok ? r.location : n.homeLocation;
      const avail = r && r.ok ? !!r.available : true;
      const talked = (L.talkCount[n.id] || 0) > 0;
      return `<div class="a1v48-row" data-a1="npc-row" data-id="${esc(n.id)}" role="button" tabindex="0">
        <main><b>${esc(n.nameKo)}</b><span>${esc(ROLE_KO[n.role] || n.role)} · ${esc(String(loc || '').replace(/_/g, ' '))}</span><small>${avail ? (talked ? '다시 이야기' : '대화 가능') : '밤에는 자리에 없음'}</small></main>
        <span class="a1v48-pill ${avail ? '' : 'off'}">${esc(n.services.map((s) => SERVICE_KO[s] || s).filter(Boolean).slice(0, 2).join(' · '))}</span></div>`;
    }).join('');
    return `<div class="a1v48-k">${esc(MODAL_KO.npc)} 12명 · ${esc(STAGE_KO[stage])} 단계</div>
      <h2>아르덴 성 주민</h2>
      <p class="a1v48-fine">눌러서 대화하세요 — 진행 단계에 따라 대사가 바뀝니다. (BBB2 주민 12명 · CCC2 시간대)</p>
      <div class="a1v48-grid">${rows}</div>
      <div class="a1v48-foot"><span class="a1v48-fine">지금 시간대: ${esc({ morning: '아침', day: '낮', evening: '황혼', night: '밤' }[slot])}</span><button type="button" class="a1v48-btn ghost" data-a1="modal-close">닫기</button></div>`;
  }

  function renderMapPanel(st, L, lv) {
    const zone = dbg.zone || L.zone;
    const sn = readSnap() || {};
    const px = Number(sn.playerX) || 0, pz = Number(sn.playerZ) || 0;
    const discovered = L.discoveredFacilities.filter((id) => HudData.FACILITY_IDS.includes(id));
    const fm = HudData.planFacilityMarkers({ zoneId: 'arden_castle', playerX: px, playerZ: pz, discoveredIds: discovered, maxMarkers: 8 });
    const markers = fm.ok ? fm.markers.map((m) => `<span class="a1v48-pill">${esc(m.label || m.id)} ${esc(m.distanceText || '')}</span>`).join('') : '';
    const discZones = L.discoveredZones.map((z) => (ZONE_INFO[z] ? ZONE_INFO[z].mapId : z)).filter((v, i, a) => a.indexOf(v) === i);
    const wm = HudData.planWorldMapLabels({ zoom: 2, discoveredZoneIds: discZones });
    const labels = wm.ok ? wm.labels.filter((l) => l.kind !== 'facility' || l.known).map((l) => `<span class="a1v48-pill ${l.known ? '' : 'off'}">${esc(l.label)}</span>`).join('') : '';
    const regions = WorldMap.planUnlockState({ level: lv, clearedRegionIds: [], discoveredRegionIds: discZones }) || {};
    const chapters = StoryCh.CHAPTERS.map((c, i) => `<span class="a1v48-pill ${i < L.chapters.length ? '' : 'off'}">${i + 1}. ${esc(c.title)}</span>`).join('');
    const quests = QuestChain.ACT1_QUESTS.map((q) => {
      const done = L.questDone.includes(q.id); const act = L.questActive.includes(q.id);
      const cnt = Math.min(q.objective.quantity, questObjectiveCount(L, q));
      return `<div class="a1v48-row"><main><b>${done ? '✔ ' : act ? '◇ ' : '· '}${esc(q.titleKo)}</b><span>${esc(QUEST_ZONE_KO[q.zone] || q.zone)} · ${esc(OBJECTIVE_KO[q.objective.type] || q.objective.type)} ${esc(TARGET_KO[q.objective.targetId] || q.objective.targetId)} ${cnt}/${q.objective.quantity}</span></main><small>${q.kind === 'main' ? '메인' : '서브'}</small></div>`;
    }).join('');
    return `<div class="a1v48-k">${esc(MODAL_KO.map)} · ${esc(ZONE_INFO[zone] ? ZONE_INFO[zone].ko : zone)}</div>
      <h2>1막 지도 · 진행 기록</h2>
      <h3>1막 10챕터</h3><div class="a1v48-reward">${chapters}</div>
      <h3>시설 거리 마커 <small class="a1v48-fine">아르덴 성 발견 시설 ${discovered.length}/8 · v4.8 3D 마커와 같은 데이터</small></h3><div class="a1v48-reward">${markers || '<span class="a1v48-fine">발견한 시설이 없습니다 — 마을 시설에 가까이 가 보세요.</span>'}</div>
      <h3>월드맵 한글 라벨</h3><div class="a1v48-reward">${labels}</div>
      <h3>의뢰 15종</h3><div class="a1v48-lines">${quests}</div>
      <div class="a1v48-foot"><span class="a1v48-fine">발견 구역 ${L.discoveredZones.length}/7 · 1막 레벨 ${lv} (모험자 Lv.${heroLevelOfState(st)})</span><button type="button" class="a1v48-btn ghost" data-a1="modal-close">닫기</button></div>`;
  }

  function renderTrackerPanel(st, L, lv) {
    const zone = dbg.zone || L.zone;
    const idx = L.chapters.length;
    const nextCh = idx < 10 ? StoryCh.CHAPTERS[idx] : null;
    const tq = currentTrackerQuest(L);
    const questRows = (L.questActive || []).map((id) => {
      const q = QuestChain.getQuest(id); if (!q) return '';
      const cnt = Math.min(q.objective.quantity, questObjectiveCount(L, q));
      return `<div class="a1v48-row"><main><b>${q.kind === 'main' ? '◆ ' : '◇ '}${esc(q.titleKo)}</b><span>${esc(q.descKo)}</span><small>${esc(OBJECTIVE_KO[q.objective.type] || q.objective.type)} · ${esc(TARGET_KO[q.objective.targetId] || q.objective.targetId)} ${cnt}/${q.objective.quantity} · 보상 ${q.silver} 은화 / ${q.xp} XP</small></main></div>`;
    }).join('') || '<p class="a1v48-fine">진행 중인 의뢰가 없습니다.</p>';
    const doneRows = L.questDone.length ? `<div class="a1v48-reward">${L.questDone.map((id) => { const q = QuestChain.getQuest(id); return `<span class="a1v48-pill">✔ ${esc(q ? q.titleKo : id)}</span>`; }).join('')}</div>` : '';
    const isTown = zone === 'arden_castle' || zone === 'goddess_shrine';
    const rec = L.records.includes(ACT1_BOSS_RECORD);
    return `<div class="a1v48-k">1막 진행 · ${esc(ZONE_INFO[zone] ? ZONE_INFO[zone].ko : zone)} · 1막 Lv.${lv}</div>
      <h2>${nextCh ? `제${nextCh.order}장 · ${esc(nextCh.title)}` : '1막 완주 — 잿빛 새벽'}</h2>
      <p class="a1v48-fine">${nextCh ? `구역 ${esc(STORY_ZONE_KO[nextCh.zone] || nextCh.zone)} · 권장 Lv.${nextCh.minLevel} — ${nextCh.order === 10 ? '아즈고라스 격파 후 마을로 귀환하면 열립니다.' : '조건을 만족하면 자동으로 이어집니다.'}` : '1막의 모든 장이 끝났습니다. 2막 항구가 열렸습니다.'}</p>
      <h3>진행 중인 1막 의뢰 <small class="a1v48-fine">완료 ${L.questDone.length}/15 · 활성 ${L.questActive.length}/5</small></h3>
      <div class="a1v48-lines">${questRows}</div>
      ${doneRows}
      ${tq ? `<p class="a1v48-fine">현재 추적: ${esc(tq.quest.titleKo)} (${tq.count}/${tq.need})</p>` : ''}
      <h3>기록 <small class="a1v48-fine">보스 격파 ${rec ? '✔ 완료' : '미완료'} · 컷신 ${L.cutscenesSeen.length}/4 · 시네마틱 ${STORY_CINEMATIC_MAP.filter((s) => L.records.includes(storyCinematicRecord(s.id))).length}/6 · 에필로그 ${L.endingSeen.length}/${Ending.ENDING_SCENES.length} · 영수증 ${L.receipts.length}</small></h3>
      <div class="a1v48-choices">
        <button type="button" class="a1v48-btn primary" data-a1="open-shrine">✦ 여신 성소 기도 · 축복</button>
        <button type="button" class="a1v48-btn" data-a1="open-npc" ${isTown ? '' : 'disabled'}>주민 12명 대화${isTown ? '' : ' (마을 전용)'}</button>
        <button type="button" class="a1v48-btn ghost" data-a1="open-map">1막 지도 · 기록 · 의뢰 15종</button>
      </div>
      <div class="a1v48-foot"><span class="a1v48-fine">은화 ${Math.floor(Number(st.silver) || 0)} · 모험자 Lv.${heroLevelOfState(st)}</span><button type="button" class="a1v48-btn ghost" data-a1="modal-close">닫기</button></div>`;
  }

  function nowHour() { const d = NOW_INJECTED ? new Date(NOW_INJECTED.now()) : new Date(); return d.getHours(); }

  /* ── 패널 열기 ─────────────────────────────────────────────────────── */
  function openTrackerPanel() {
    if (dbg.cut) return;
    freezeForCover();
    openModal({ kind: 'panel' });
  }
  function openShrinePanel(requestedContext) {
    const st = getState(); if (!st) return;
    const L = ledgerOf(st);
    commit((next, work) => {
      work.shrineVisits += 1;
      work.counters.interact_goddess_shrine = Math.max(work.counters.interact_goddess_shrine || 0, 1);
      if ((work.counters.collect_prayer_candle || 0) >= 1) work.counters.deliver_prayer_candle = Math.max(work.counters.deliver_prayer_candle || 0, 1);
      work.started = true;
    });
    const st2 = getState(); const L2 = ledgerOf(st2); const lv = act1LevelOfState(st2, L2);
    const hud = readHudSafe();
    const hpRatio = hud && hud.maxHp ? Math.max(0, Math.min(1, hud.hp / hud.maxHp)) : 1;
    const dlg = ShrineDlg.planShrineDialogue({ level: lv, visitCount: L2.shrineVisits, hpRatio, requestedContext: requestedContext || null, records: L2.records });
    freezeForCover();
    openModal({ kind: 'shrine', context: dlg.ok ? dlg.context : 'first_visit', dialogue: dlg });
  }
  function openNpcPanel() {
    freezeForCover();
    openModal({ kind: 'npc' });
  }
  function talkToNpc(npcId) {
    const npc = TownNpcs.getNpc(npcId);
    if (!npc) return;
    const hour = nowHour();
    const slot = NpcSched.slotForHour(hour) || 'day';
    const stage = progressStageOf(ledgerOf(getState()));
    let result = null;
    commit((next, work) => { result = applyNpcTalk(work, { npcId, slot, stage }); });
    const r2 = TownNpcs.planRoutine({ npcId, slot });
    const loc = (result && result.location) || (r2 && r2.ok ? r2.location : npc.homeLocation);
    openModal({
      kind: 'npcTalk', npcId, npcName: npc.nameKo, role: npc.role, stage, result,
      available: !!(result && result.available), services: (result && result.services) || [],
      location: loc, locationKo: String(loc || '').replace(/_/g, ' '),
    });
  }
  function openMapPanel() { freezeForCover(); openModal({ kind: 'map' }); }

  /* ── 축복 기도 ─────────────────────────────────────────────────────── */
  function pray(blessingId) {
    const st = getState(); if (!st) return { ok: false, reason: 'no-state' };
    const L = ledgerOf(st); const lv = act1LevelOfState(st, L);
    const nowMin = Math.floor((NOW_INJECTED ? NOW_INJECTED.now() : 0) / 60000);
    const eventId = `evt:${nowMin}:${blessingId}`;
    let res = null;
    commit((next, work) => {
      res = applyBlessingPrayer(work, { blessingId, eventId, playerLevel: lv, silver: Math.floor(Number(next.silver) || 0), nowMin });
      if (!res.ok || res.duplicate) return false;
      next.silver = Math.max(0, Math.round(((Number(next.silver) || 0) - res.silverCost) * 100) / 100);
      return true;
    });
    if (res && res.ok && !res.duplicate) {
      try { api && api.applyBeltEffect && api.applyBeltEffect(24, 12, (Blessings.getBlessing(blessingId) || {}).nameKo || '축복'); } catch (e) { /* */ }
      toast(`✦ ${res.dialogueKo || '축복이 내렸다'}`);
      if (modalState && modalState.kind === 'shrine') {
        const st2 = getState(); const L2 = ledgerOf(st2);
        const hud = readHudSafe(); const hpRatio = hud && hud.maxHp ? Math.max(0, Math.min(1, hud.hp / hud.maxHp)) : 1;
        modalState.dialogue = ShrineDlg.planShrineDialogue({ level: act1LevelOfState(st2, L2), visitCount: L2.shrineVisits, hpRatio, requestedContext: 'blessing', records: L2.records });
        renderModal();
      }
    } else if (res && !res.ok) {
      const why = { 'insufficient-silver': '은화가 부족합니다', 'level-locked': '레벨이 부족합니다', 'stage-locked': '아직 열리지 않은 단계입니다', 'blessing-active': '이미 다른 축복이 활성 중입니다', 'cooldown': '쿨다운 중입니다', 'shape': '입력 오류' }[res.reason] || res.reason;
      toast('축복을 받지 못했습니다 — ' + why);
    } else if (res && res.duplicate) {
      toast('이미 받은 축복입니다 (중복 지급 0)');
    }
    return res;
  }

  /* ── 챕터/엔딩/피날레 흐름 ─────────────────────────────────────────── */
  function openChapterModal(chapterId) {
    const st = getState(); const L = ledgerOf(st); const lv = act1LevelOfState(st, L);
    const plan = StoryCh.planChapter({ chapterId, state: storyStateOf(L, lv) });
    if (!plan.ok) { dbg.lastErr = 'chapter:' + chapterId + ':' + plan.reason; return false; }
    freezeForCover();
    openModal({ kind: 'chapter', chapterId, plan });
    return true;
  }

  function onChapterChoice(idx) {
    if (!modalState || modalState.kind !== 'chapter') return;
    const chapterId = modalState.chapterId;
    const plan = modalState.plan;
    const ch = plan.choices[idx]; if (!ch) return;
    const st = getState(); const L = ledgerOf(st); const lv = act1LevelOfState(st, L);
    let res = null;
    commit((next, work) => {
      res = applyChapterComplete(work, chapterId, ch.id, lv);
      if (!res.ok || res.duplicate) return false;
      const effects = [{ kind: 'silver', amount: res.silver }, { kind: 'xp', amount: res.xp }];
      applyEffects(next, work, effects);
      return true;
    });
    if (!res || !res.ok) { toast('챕터를 완료하지 못했습니다: ' + ((res && res.reason) || '')); return; }
    const chDef = StoryCh.getChapter(chapterId);
    toast(`제${chDef.order}장 완료 — ${chDef.title} (+${res.silver} 은화 · +${res.xp} XP)`);
    if (chapterId === 'ch10_dawn') {
      // 2막 해금 영수증(1회) — BBB10
      commit((next, work) => {
        const un = Finale.planAct2Unlock({ completionRecords: [...work.records], receiptId: 'act2_unlock_blood_lord', claimedReceiptIds: work.receipts.filter((r) => r.startsWith('act2_unlock_')) });
        if (un && un.ok && !un.alreadyClaimed) { work.receipts.push('act2_unlock_blood_lord'); work.act2Unlocked = true; }
        work.completeAt = Math.floor(NOW_INJECTED ? NOW_INJECTED.now() : 0);
        return true;
      });
    }
    closeModal(true);
    setTimeout(() => {
      try { pump(); } catch (e) { /* */ }
      if (chapterId === 'ch10_dawn') openFinaleModal();
      else maybeAdvance();
    }, 90);
  }

  function openFinaleModal() {
    const st = getState(); const L = ledgerOf(st); if (!st) return;
    const lv = act1LevelOfState(st, L);
    const run = st.rpg && st.rpg.dungeon && st.rpg.dungeon.activeRun ? st.rpg.dungeon.activeRun : {};
    const bossTime = Math.max(1, Math.min(3600, Math.floor(Number(L.stats.bossClearTimeSec) || 120)));
    const playTime = Math.max(bossTime, Math.floor(Number(L.stats.playTimeSec) || 0));
    const kills = Math.max(0, Math.floor(L.stats.kills || 0));
    const elite = Math.min(kills, Math.max(0, Math.floor(L.stats.eliteKills || 0)));
    const collectibles = Math.min(15, Math.floor((L.counters.collect_moon_herb || 0) + (L.counters.collect_rusty_key || 0) + (L.counters.collect_iron_ore || 0) + L.questDone.length));
    const nameRaw = String((st.rpg && st.rpg.heroName) || '아셀').trim();
    const heroNameKo = /[가-힣]/.test(nameRaw) ? nameRaw.slice(0, 20) : '아셀';
    const summary = Finale.planFinaleSummary({
      completionRecords: [...L.records],
      heroNameKo,
      stats: {
        playTimeSec: Math.min(3600000, playTime), level: Math.min(99, lv), kills, eliteKills: elite,
        deaths: Math.min(100000, Math.floor(L.stats.deaths || 0)), questsCompleted: Math.min(10000, L.questDone.length),
        collectiblesFound: collectibles, silverEarned: Math.max(0, Math.floor(run && run.id ? L.stats.silverEarned : (L.stats.silverEarned || 0))),
        bossClearTimeSec: bossTime,
      },
    });
    freezeForCover();
    openModal({ kind: 'finale', summary });
  }

  function openEndingModal() {
    if (modalState || dbg.cut) return;
    freezeForCover();
    openModal({ kind: 'ending', stage: 'defeat' });
  }

  function endingNext() {
    if (!modalState || modalState.kind !== 'ending') return;
    const st = getState(); const L = ledgerOf(st);
    if (modalState.stage === 'defeat') {
      const plan = Ending.planEnding({ records: [...L.records], seen: [...L.endingSeen] });
      if (plan.ok && plan.fired && plan.fired.length) {
        modalState.stage = 'scene'; modalState.scene = plan.scene; modalState.nextSeen = plan.nextSeen; modalState.complete = !!plan.complete;
      } else if (plan.ok && plan.complete) {
        settleEndingReward();
      } else {
        modalState.stage = 'scene'; modalState.scene = Ending.ENDING_SCENES[0]; modalState.nextSeen = [Ending.ENDING_SCENES[0].id]; modalState.complete = Ending.ENDING_SCENES.length === 1;
      }
      renderModal(); return;
    }
    if (modalState.stage === 'scene') {
      const nextSeen = modalState.nextSeen || [...L.endingSeen];
      commit((next, work) => { work.endingSeen = [...nextSeen]; work.endingComplete = nextSeen.length >= Ending.ENDING_SCENES.length; });
      if (nextSeen.length >= Ending.ENDING_SCENES.length) { settleEndingReward(); return; }
      const plan = Ending.planEnding({ records: [...L.records], seen: [...nextSeen] });
      if (plan.ok && plan.fired && plan.fired.length) {
        modalState.stage = 'scene'; modalState.scene = plan.scene; modalState.nextSeen = plan.nextSeen; modalState.complete = !!plan.complete;
      } else { settleEndingReward(); }
      renderModal(); return;
    }
    if (modalState.stage === 'reward') { closeModal(); return; }
  }

  function settleEndingReward() {
    const st = getState(); const L = ledgerOf(st);
    let res = null;
    commit((next, work) => {
      res = applyEndingReward(work, { silver: Math.floor(Number(next.silver) || 0), xp: Math.floor((next.rpg && next.rpg.chars && next.rpg.chars.asel && next.rpg.chars.asel.xp) || 0) });
      if (!res.ok || res.duplicate) return false;
      applyEffects(next, work, [{ kind: 'silver', amount: res.payout.silver }, { kind: 'xp', amount: res.payout.xp }]);
      return true;
    });
    modalState.stage = 'reward';
    modalState.payout = res && res.ok && res.payout ? { ...res.payout } : { silver: 0, xp: 0 };
    if (res && res.ok && !res.duplicate) toast(`1막 엔딩 보상 — 은화 +${res.payout.silver} · XP +${res.payout.xp}`);
    renderModal();
  }

  /* ── 관찰 → 반영 (pump) ────────────────────────────────────────────── */
  function readHudSafe() {
    try { return getHud ? getHud() : null; } catch (e) { return null; }
  }

  function pump() {
    if (dbg.destroyed) return;
    if (dbg.pumping) return;
    const st = getState(); const swObj = sw();
    if (!st || !swObj || st.phase !== 'DUNGEON') { ui.chip.hidden = true; return; }
    ui.chip.hidden = false;
    dbg.pumping = true;
    try {
      const sn = readSnap(); const hud = readHudSafe(); dbg.hud = hud;
      if (!sn) { dbg.pumping = false; return; }
      const L0 = ledgerOf(st);
      const work = cloneLedger(L0);
      const effects = [];
      const events = [];
      const zone = zoneFromGame(sn);
      dbg.zone = zone;
      if (!work.started) { work.started = true; if (work.stats.startedAtMs == null) work.stats.startedAtMs = Math.floor(NOW_INJECTED.now()); }

      // (1) 존 진입
      if (zone !== work.zone) {
        work.zone = zone;
        if (!work.discoveredZones.includes(zone)) work.discoveredZones.push(zone);
        work.counters['zone_' + zone] = (work.counters['zone_' + zone] || 0) + 1;
        if (zone === 'catacombs') work.counters.interact_catacombs_seal = Math.max(work.counters.interact_catacombs_seal || 0, 1);
        events.push({ kind: 'zone', zone });
      } else if (!work.discoveredZones.includes(zone)) {
        work.discoveredZones.push(zone);
      }
      // 시설 발견(마을) — DDD7 시설 거리 마커 데이터용
      if (sn.isVillage && Array.isArray(hud && hud.village)) {
        const mapFac = { merchant: 'merchant', stash: 'warehouse', forge: 'blacksmith', choko: 'goddess_shrine', campfire: 'inn', board: 'guild', alchemist: 'alchemist', gate: 'stable' };
        for (const f of hud.village) {
          const id = mapFac[f.id];
          if (id && f.near && !work.discoveredFacilities.includes(id)) work.discoveredFacilities.push(id);
        }
        if (hud.villageNear === 'gate') work.counters.talk_gate_captain = Math.max(work.counters.talk_gate_captain || 0, 1);
      }

      // (2) 처치 수 델타 (원정 run.killed)
      const run = st.rpg && st.rpg.dungeon ? st.rpg.dungeon.activeRun : null;
      if (!dbg.obsInit) {
        dbg.obsInit = true;
        obs.bossKills = Number(st.rpg && st.rpg.dungeon ? st.rpg.dungeon.bossKills : 0) || 0;
        obs.runKilled = run ? (Number(run.killed) || 0) : 0;
        obs.runKey = run ? `${run.id}|${run.floor}|${run.field == null ? '' : run.field}` : '';
      }
      const inRun = !!(run && (run.floor >= 1 || (run.field != null && !sn.isVillage)));
      if (inRun) {
        const key = `${run.id}|${run.floor}|${run.field == null ? '' : run.field}`;
        if (key !== obs.runKey) { obs.runKey = key; obs.runKilled = Number(run.killed) || 0; }
        const dk = (Number(run.killed) || 0) - obs.runKilled;
        if (dk > 0) {
          obs.runKilled = Number(run.killed) || 0;
          applyZoneKills(work, zone, Math.min(dk, 30));
          work.started = true;
        }
      }

      // (3) 아즈고라스 3페이즈 (GGG5)
      if (sn.boss && sn.boss.alive && sn.boss.maxHp > 0 && (sn.floor >= 3 || sn.isBoss)) {
        const tr = BossPhases.planPhaseTransition({
          prevPhaseId: work.boss.phaseId, hp: Math.max(0, Math.floor(sn.boss.hp)), maxHp: Math.max(1, Math.floor(sn.boss.maxHp)),
          seenTriggerIds: work.boss.seenTriggers, records: work.records,
        });
        if (tr.ok && tr.transitions && tr.transitions.length) {
          work.boss.seenTriggers = tr.nextSeenTriggerIds;
          work.boss.phaseId = tr.nextPhaseId;
          for (const t of tr.transitions) events.push({ kind: 'bossPhase', phaseId: t.phaseId, triggerId: t.triggerId, dialogue: t.dialogue, arena: t.arena });
        }
      }

      // (4) 보스 격파 (누적 bossKills 델타 + 정본 기록 1회)
      const bk = Number(st.rpg && st.rpg.dungeon ? st.rpg.dungeon.bossKills : 0) || 0;
      if (bk > obs.bossKills) {
        obs.bossKills = bk;
        if (!work.records.includes(ACT1_BOSS_RECORD)) {
          const xp = Math.floor((st.rpg.chars && st.rpg.chars.asel && st.rpg.chars.asel.xp) || 0);
          const bres = applyBossDefeat(work, { runId: (run && run.id) || 'act1_run', silver: Math.floor(Number(st.silver) || 0), xp });
          if (bres && bres.ok && !bres.duplicate) {
            effects.push({ kind: 'silver', amount: bres.silver });
            effects.push({ kind: 'xp', amount: bres.xp });
            work.stats.bossClearTimeSec = Math.max(1, Math.min(3600, Math.floor(Number(run && run.elapsedSec) || 120)));
            if (work.stats.startedAtMs) work.stats.playTimeSec = Math.max(work.stats.playTimeSec, Math.floor((NOW_INJECTED.now() - work.stats.startedAtMs) / 1000));
            events.push({ kind: 'bossDefeated' });
          }
        }
      }

      // (5) 플레이 시간 누적(초) — 5초 단위 커밋(저장 리렌더 최소화)
      if (dbg.playAcc >= 5) { work.stats.playTimeSec += Math.floor(dbg.playAcc); dbg.playAcc = 0; }

      // (6) 퀘스트 자동 수락·완료 (DDD6)
      const lv = act1LevelFrom(heroLevelOfState(st), work.chapters.length, work.questDone.length);
      const qr = runQuestTick(work, lv, effects);

      // (7) 변경이 있으면 단일 커밋
      const changed = JSON.stringify(work) !== JSON.stringify(L0) || effects.some((e) => e.kind === 'silver' || e.kind === 'xp');
      if (changed) {
        commit((next, w2) => {
          // pump 계산본(work)으로 덮어쓴다 — 커밋 시점 최신 state 의 원장 필드를 보존.
          const cur = next.rpg.dungeon[ACT1_FIELD];
          next.rpg.dungeon[ACT1_FIELD] = work;
          applyEffects(next, work, effects);
          if (!cur) { /* noop */ }
          return true;
        });
      }
      // (8) 후처리(모달·컷신·배너·토스트)
      const toasts = effects.filter((e) => e.kind === 'toast').map((e) => e.text);
      for (const t of toasts) toast(t);
      for (const ev of events) {
        if (ev.kind === 'bossPhase') {
          const p = BossPhases.getPhase(ev.phaseId);
          banner(`${p ? p.index : ''}페이즈 — ${p ? p.nameKo : ev.phaseId}`, (ev.dialogue && ev.dialogue[0]) || '', false);
          if (dbg.arena && p) { try { dbg.arena.setPhase(p.index); } catch (e) { /* */ } }
        } else if (ev.kind === 'bossDefeated') {
          banner('아즈고라스 격파', '심연의 군주가 쓰러졌다 — 1막 에필로그', false);
          deferUntilOverlayFree(() => {
            const Lb = ledgerOf(getState());
            const playDefeat = storyPlayer && !isStoryCinematicSeen(Lb, 'boss_defeat') && startStoryCinematic('boss_defeat');
            if (!playDefeat) setTimeout(() => { try { openEndingModal(); } catch (e) { /* */ } }, 300);
          }, 30);
        } else if (ev.kind === 'zone' && ev.zone !== 'arden_castle' && ev.zone !== 'goddess_shrine') {
          toast(`1막 구역 — ${ZONE_INFO[ev.zone].ko}`);
        }
      }
    } catch (e) {
      dbg.lastErr = 'pump:' + String(e && e.message || e);
    } finally {
      dbg.pumping = false;
    }
    try { refreshChip(); } catch (e) { dbg.lastErr = 'chip:' + String(e && e.message || e); }
    try { maybeAdvance(); } catch (e) { dbg.lastErr = 'adv:' + String(e && e.message || e); }
  }

  /** 본편 자체 오버레이(MP4 컷신·일반 모달·트레일러)가 떠 있으면 브리지 컷신은 양보한다(동시 재생 방지). */
  function gameOverlayBusy() {
    try {
      const cut = document.getElementById('dgCutscene'); if (cut && !cut.hidden) return true;
      const dm = document.getElementById('dgModal'); if (dm && !dm.hidden) return true;
    } catch (e) { /* */ }
    return false;
  }
  function deferUntilOverlayFree(fn, tries) {
    let n = typeof tries === 'number' ? tries : 40;
    const go = () => {
      if (dbg.destroyed || dbg.cut) return;
      if (gameOverlayBusy() && n-- > 0) { setTimeout(go, 250); return; }
      try { fn(); } catch (e) { /* */ }
    };
    go();
  }

  let advanceBusy = false;
  function maybeAdvance() {
    if (advanceBusy || dbg.destroyed) return;
    if (modalState || dbg.cut) return;
    if (gameOverlayBusy()) return;
    const st = getState(); const sn = readSnap();
    if (!st || !sn) return;
    const L = ledgerOf(st);
    if (L.chapters.length >= 10) return;
    const ch = StoryCh.CHAPTERS[L.chapters.length];
    if (!chapterTriggerMet(ch.id, sn, L)) return;
    const lv = act1LevelOfState(st, L);
    const plan = StoryCh.planChapter({ chapterId: ch.id, state: storyStateOf(L, lv) });
    if (!plan.ok) { dbg.chapterBlock = plan.reason; return; }
    dbg.chapterBlock = null;
    // 1막 스토리 시네마틱 6컷(v49) 우선 — ch02·ch03·ch06·ch09·ch10 은 배우 모션이 붙은 새 연출로 재생
    const sc = STORY_CINEMATIC_MAP.find((c) => c.chapterId === ch.id);
    if (sc && storyPlayer && !isStoryCinematicSeen(L, sc.id)) {
      advanceBusy = true;
      const ok2 = startStoryCinematic(sc.id);
      advanceBusy = false;
      if (ok2) return;
    }
    const cut = CUTSCENE_MAP.find((c) => c.chapterId === ch.id);
    if (cut && !L.cutscenesSeen.includes(cut.museId) && director) {
      advanceBusy = true;
      const ok = startCutscene(cut);
      advanceBusy = false;
      if (ok) return;
    }
    advanceBusy = true;
    openChapterModal(ch.id);
    advanceBusy = false;
  }

  /* ── 칩 갱신 ───────────────────────────────────────────────────────── */
  let chipSig = '';
  function refreshChip() {
    const st = getState(); if (!st) return;
    const L = ledgerOf(st); const lv = act1LevelOfState(st, L);
    const idx = L.chapters.length;
    const next = idx < 10 ? StoryCh.CHAPTERS[idx] : null;
    const tq = currentTrackerQuest(L);
    const zone = dbg.zone || L.zone;
    let title, obj, prog, pct;
    if (!next) {
      title = '1막 완주 — 잿빛 새벽'; obj = L.act2Unlocked ? '2막 항구 개방' : '마을로 귀환'; prog = `퀘스트 ${L.questDone.length}/15`; pct = 100;
    } else {
      title = `제${next.order}장 · ${next.title}`;
      obj = tq ? `${tq.quest.titleKo} ${tq.count}/${tq.need}` : chapterHint(next, zone);
      prog = `${idx}/10`;
      pct = Math.round((idx + (tq && tq.count >= tq.need ? 1 : 0)) / 10 * 100);
    }
    const nowMin = Math.floor(NOW_INJECTED.now() / 60000);
    const act = Blessings.planActiveEffects({ nowMin, activeBlessings: L.blessings.map((b) => ({ id: b.id, expiresAtMin: b.expiresAtMin, cooldownUntilMin: b.cooldownUntilMin })) });
    const blessName = act.ok && act.activeId ? (Blessings.getBlessing(act.activeId) || {}).nameKo : '';
    let barkHtml = '';
    if (zone === 'arden_castle' || zone === 'goddess_shrine') {
      // 마을 말풍선 — GGG2 48종(시간대·진행도)에서 12초마다 순환
      const every = 12000;
      if (Date.now() - dbg.lastBarkAt > every) {
        dbg.lastBarkAt = Date.now();
        dbg.lastBarkNpc = (dbg.lastBarkNpc + 1) % Barks.TOWN_NPCS.length;
      }
      const npc = Barks.TOWN_NPCS[dbg.lastBarkNpc];
      const stageB = L.records.includes(ACT1_BOSS_RECORD) ? 'boss_defeated' : ((L.chapters.length || L.questDone.length) ? 'in_progress' : 'not_started');
      const b = Barks.planBark({ npcId: npc.id, hour: nowHour(), questStage: stageB, recentBarkIds: [], records: [...L.records] });
      if (b && b.ok && b.bark) barkHtml = `${npc.name}: ${b.bark.text || ''}`;
    }
    const sig = `${title}|${obj}|${prog}|${pct}|${blessName}|${barkHtml}`;
    if (sig === chipSig) return;
    chipSig = sig;
    ui.chipTitle.textContent = title;
    ui.chipObj.textContent = obj;
    ui.chipProg.textContent = prog;
    ui.chipCh.textContent = `${Math.min(idx, 10)}/10 · Lv.${lv}`;
    if (ui.chipMini) ui.chipMini.textContent = `${Math.min(idx, 10)}/10`;
    ui.chipBar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    ui.chipBless.hidden = !blessName;
    if (blessName) ui.chipBless.textContent = `✦ ${blessName}`;
    ui.chipBark.hidden = !barkHtml;
    if (barkHtml) ui.chipBark.textContent = barkHtml;
  }
  function chapterHint(ch, zone) {
    switch (ch.id) {
      case 'ch01_descent': return '여신 성소로 이동 (광장 중앙)';
      case 'ch02_gate': return '잿빛 성문(서쪽)으로 이동';
      case 'ch03_wasteland': return '성문을 지나 피의 황무지로';
      case 'ch04_forest': return '저주받은 숲으로 이동';
      case 'ch05_return': return '마을로 귀환';
      case 'ch06_catacombs': return '심연 포탈 → 1층 카타콤';
      case 'ch07_corridor': return '2층 피의 회랑으로';
      case 'ch08_altar': return '3층 심연 제단으로';
      case 'ch09_battle': return '아즈고라스와 조우';
      case 'ch10_dawn': return '아즈고라스 격파 후 마을로 귀환';
      default: return ZONE_INFO[zone] ? ZONE_INFO[zone].ko : '';
    }
  }

  /* ── 입력 이벤트 (칩/모달/컷신) ───────────────────────────────────── */
  ui.chip.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    const more = e.target && e.target.closest ? e.target.closest('#a1v48ChipMore') : null;
    if (more) { chipExpanded = false; applyChipMode(); openTrackerPanel(); return; }
    if (chipIsCompact()) { chipExpanded = !chipExpanded; applyChipMode(); return; }
    openTrackerPanel();
  });
  // 바깥 탭(캡처 단계) → 펼친 퀘스트 카드 즉시 접힘
  document.addEventListener('pointerdown', (e) => {
    if (!chipExpanded || !chipIsCompact()) return;
    if (e.target === ui.chip || (ui.chip.contains && ui.chip.contains(e.target))) return;
    collapseChip();
  }, true);
  window.addEventListener('resize', () => { if (!chipIsCompact() && chipExpanded) chipExpanded = false; applyChipMode(); });
  applyChipMode();
  ui.skip.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (dbg.cut) finishCutscene(dbg.cut.def, true); });
  ui.modal.addEventListener('click', (e) => {
    const card = e.target.closest('[data-a1]');
    if (!card) { if (e.target === ui.modal) { if (modalState && (modalState.kind === 'panel' || modalState.kind === 'map' || modalState.kind === 'npc' || modalState.kind === 'shrine')) closeModal(); } return; }
    e.preventDefault(); e.stopPropagation();
    const act = card.getAttribute('data-a1');
    if (act === 'chapter-choice') { onChapterChoice(Number(card.getAttribute('data-idx')) || 0); return; }
    if (act === 'ending-next') { endingNext(); return; }
    if (act === 'ending-close') { closeModal(); return; }
    if (act === 'modal-close') { closeModal(); return; }
    if (act === 'shrine-choice') {
      const st = getState(); const L = ledgerOf(st);
      const hud = readHudSafe(); const hpRatio = hud && hud.maxHp ? Math.max(0, Math.min(1, hud.hp / hud.maxHp)) : 1;
      const r = ShrineDlg.planChoice({ level: act1LevelOfState(st, L), visitCount: L.shrineVisits, hpRatio, requestedContext: modalState.context, records: L.records }, card.getAttribute('data-id'));
      if (r.ok && r.ended) { closeModal(); return; }
      if (r.ok) { modalState.context = r.context; modalState.dialogue = r; renderModal(); }
      return;
    }
    if (act === 'pray') { pray(card.getAttribute('data-id')); return; }
    if (act === 'open-shrine') { openShrinePanel(null); return; }
    if (act === 'open-npc') { openNpcPanel(); return; }
    if (act === 'open-map') { openMapPanel(); return; }
    if (act === 'npc-back') { openNpcPanel(); return; }
    if (act === 'npc-row') { talkToNpc(card.getAttribute('data-id')); return; }
  });
  // 키보드 캡처 — 모달·컷신 중 게임 키(스킬/가방) 입력 차단
  const onKeyCapture = (e) => {
    if (dbg.cut) { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); finishCutscene(dbg.cut.def, true); } else { e.stopPropagation(); } return; }
    if (modalState) { e.stopPropagation(); }
  };
  document.addEventListener('keydown', onKeyCapture, true);
  document.addEventListener('keyup', onKeyCapture, true);

  /* ── 프레임 루프 ───────────────────────────────────────────────────── */
  let rafId = 0, lastT = 0, lastPoll = 0;
  function tick(now) {
    if (dbg.destroyed) return;
    rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.1, Math.max(0, (now - (lastT || now)) / 1000)); lastT = now;
    if (document.visibilityState === 'hidden') return;
    // 컷신 진행 — 스토리 시네마틱(v49) 또는 카메라 감독(v48)
    if (dbg.cut && dbg.cut.kind === 'story' && storyPlayer) {
      try { storyPlayer.update(dt); } catch (e) { dbg.lastErr = 'storyUpd:' + String(e && e.message || e); }
      if (dbg.cut && !storyPlayer.isPlaying()) finishCutscene(dbg.cut.def, false);
    } else if (dbg.cut && director) {
      try { director.update(dt); } catch (e) { dbg.lastErr = 'dirUpd:' + String(e && e.message || e); }
      if (dbg.cut && director.getState && !director.isPlaying()) finishCutscene(dbg.cut.def, false);
    }
    // 아레나 마법진 — 3층 보스전에서만
    const sn = dbg.snap;
    if (sn) {
      if ((sn.floor >= 3 || sn.isBoss) && sn.boss) {
        ensureArena(sn);
        if (dbg.arena && dbg.arenaGroup) {
          dbg.arenaGroup.visible = true;
          try { dbg.arena.update(now / 1000); } catch (e) { /* */ }
        }
      } else if (dbg.arenaGroup && dbg.arenaGroup.visible) { dbg.arenaGroup.visible = false; }
    }
    dbg.playAcc += dt;
    if (now - lastPoll > 120) { lastPoll = now; try { pump(); } catch (e) { dbg.lastErr = 'poll:' + String(e && e.message || e); } }
  }
  rafId = requestAnimationFrame(tick);

  /* ── 구독 ─────────────────────────────────────────────────────────── */
  let unsub = null;
  try { const s = sw(); if (s && s.store && s.store.subscribe) unsub = s.store.subscribe(() => { schedulePump(); }); } catch (e) { /* */ }
  let pumpTimer = 0;
  function schedulePump() {
    if (pumpTimer || dbg.destroyed) return;
    pumpTimer = setTimeout(() => { pumpTimer = 0; try { pump(); } catch (e) { dbg.lastErr = 'subPump:' + String(e && e.message || e); } }, 0);
  }

  /* ── 핸들 ─────────────────────────────────────────────────────────── */
  const handle = {
    alive: true, version: BRIDGE_VERSION,
    openPanel: () => openTrackerPanel(),
    endingAutoMs: (scene) => endingSceneAutoMs(scene),
    openShrine: () => openShrinePanel(null),
    openNpc: () => openNpcPanel(),
    openMap: () => openMapPanel(),
    talk: (npcId) => talkToNpc(npcId),
    pray: (id) => pray(id),
    skipCutscene: () => { if (dbg.cut) finishCutscene(dbg.cut.def, true); },
    playCinematic: (id) => startStoryCinematic(id),
    storyCinematic: () => (storyPlayer ? storyPlayer.getState() : null),
    storySeek: (t) => (storyPlayer && storyPlayer.isPlaying() ? storyPlayer.seek(t) : false),
    forceAdvance: () => { try { pump(); maybeAdvance(); } catch (e) { /* */ } },
    debug() {
      const st = getState(); const L = st ? ledgerOf(st) : createAct1Ledger();
      return {
        alive: !dbg.destroyed, version: BRIDGE_VERSION, zone: dbg.zone, chapterIdx: L.chapters.length,
        nextChapter: L.chapters.length < 10 ? StoryCh.CHAPTERS[L.chapters.length].id : null,
        activeQuests: [...L.questActive], questDone: [...L.questDone], counters: { ...L.counters },
        receipts: L.receipts.length, records: [...L.records], cutscenesSeen: [...L.cutscenesSeen],
        endingSeen: [...L.endingSeen], endingComplete: L.endingComplete, endingRewardClaimed: L.endingRewardClaimed,
        bossPhase: L.boss.phaseId, bossSeen: [...L.boss.seenTriggers], bossDefeated: L.boss.defeated,
        modal: dbg.modal, cutscene: dbg.cutscene, storyCutscene: dbg.storyCut || null, chapterBlock: dbg.chapterBlock || null, lastErr: dbg.lastErr,
        cinematicsSeen: L.records.filter((r) => r.startsWith('cinematic:') && r.endsWith(':seen')).map((r) => r.slice(10, -5)),
        arena: dbg.arena ? dbg.arena.getState ? dbg.arena.getState() : true : null,
        chipSig: chipSig.length, frozenByUs: coverPrevFrozen, titleId: L.titleId, act2Unlocked: L.act2Unlocked,
        level: st ? act1LevelOfState(st, L) : 1,
      };
    },
    destroy() {
      dbg.destroyed = true; dbg.alive = false; handle.alive = false;
      cancelAnimationFrame(rafId); clearTimeout(pumpTimer); clearTimeout(toastT); clearTimeout(bannerT);
      try { if (unsub) unsub(); } catch (e) { /* */ }
      document.removeEventListener('keydown', onKeyCapture, true);
      document.removeEventListener('keyup', onKeyCapture, true);
      try { if (director) director.dispose(); } catch (e) { /* */ }
      try { if (storyPlayer) storyPlayer.dispose(); } catch (e) { /* */ }
      try { if (dbg.arena) dbg.arena.dispose(); } catch (e) { /* */ }
      lockEngineCamera(false);
      try { host.remove(); } catch (e) { /* */ }
    },
  };
  window.__ACT1_BRIDGE__ = handle;
  // 첫 관측
  setTimeout(() => { try { pump(); } catch (e) { /* */ } }, 0);
  return handle;
}

export default { BRIDGE_VERSION, ACT1_FIELD, initAct1FullBridge, createAct1Ledger, normalizeAct1Ledger, zoneFromGame };
