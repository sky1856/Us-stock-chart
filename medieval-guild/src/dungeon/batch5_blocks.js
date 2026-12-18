// batch5_blocks.js — 《다크 솔트》 Batch 5 어댑터: 뮤즈 N~S 6블록 + 정본 5차 5블록을 state.rpg.guild.b5 한 곳에 격리한다.
// 원천 모듈은 순수 함수(입력 불변)이며 수정하지 않았다(원천 PR은 머지/닫지 않음 — 파일만 복사).
// DOM·Math.random 없음. 날짜·난수는 호출자가 넘긴 값만 사용한다.
import * as TownFieldGates from '../rpg/town_field_gates.js';
import * as ShrinesCurses from '../rpg/shrines_curses.js';
import * as ParagonRift from '../rpg/paragon_endless_rift.js';
import * as ProjectileSkills from '../rpg/projectile_skills.js';
import * as ActBossMechanics from '../rpg/act_boss_mechanics.js';
import * as NpcServicesLore from '../rpg/npc_services_lore.js';
import * as SkillMastery from '../rpg/skill_mastery.js';
import * as PetCompanions from '../rpg/pet_companions.js';
import * as CursedPacts from '../rpg/cursed_pacts.js';
import * as DailyBountiesMod from '../rpg/daily_bounties.js';
import * as TransmogTitlesMod from '../rpg/transmog_titles.js';

const DailyBounties = DailyBountiesMod.GuildDailyBounties || DailyBountiesMod;
const TransmogTitles = TransmogTitlesMod.GuildTransmogTitles || TransmogTitlesMod;

export const BATCH5_MODULES = Object.freeze({
  TownFieldGates, ShrinesCurses, ParagonRift, ProjectileSkills, ActBossMechanics, NpcServicesLore,
  SkillMastery, PetCompanions, CursedPacts, DailyBounties, TransmogTitles,
});
export {
  TownFieldGates, ShrinesCurses, ParagonRift, ProjectileSkills, ActBossMechanics, NpcServicesLore,
  SkillMastery, PetCompanions, CursedPacts, DailyBounties, TransmogTitles,
};

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

// 야외 필드 3바이옴 ↔ town_field_gates 필드 id 매핑(Act I / Act III / Act IV)
export const FIELD_TO_GATE_ID = Object.freeze(['field_act1_cold_plains', 'field_act3_flayer_jungle', 'field_act4_city_of_damned']);

export function createBatch5State() {
  const par = ParagonRift.createParagonRiftState();
  const proj = ProjectileSkills.createState();
  const shrine = ShrinesCurses.createShrineCurseState();
  return {
    townField: TownFieldGates.createTownFieldState(),
    shrines: shrine && shrine.ok ? clone(shrine.state) : null,
    paragon: par && par.ok ? clone(par.state) : null,
    projectiles: proj && proj.ok ? clone(proj.state) : null,
    encounter: null,
    npcServices: NpcServicesLore.createNpcServiceState({ silver: '0' }),
    mastery: SkillMastery.createMasteryState(),
    pets: PetCompanions.createPetState(),
    pacts: CursedPacts.createPactState(),
    bounties: DailyBounties.createState(),
    titles: TransmogTitles.createState(),
  };
}

/** 저장본·구세이브 정규화 — 손상된 하위 상태는 기본값으로 되돌린다(구세이브 b5 없음 안전). */
export function normalizeBatch5State(b5) {
  const base = createBatch5State();
  if (!b5 || typeof b5 !== 'object') return base;
  const out = { ...base };
  const tf = TownFieldGates.normalizeTownFieldState(b5.townField);
  if (tf) out.townField = clone(tf);
  if (b5.shrines && ShrinesCurses.validateShrineCurseState(b5.shrines).ok) out.shrines = clone(b5.shrines);
  if (b5.paragon && ParagonRift.validateParagonRiftState(b5.paragon).ok) out.paragon = clone(b5.paragon);
  if (b5.projectiles && ProjectileSkills.validateState(b5.projectiles).ok) out.projectiles = clone(b5.projectiles);
  if (b5.encounter && ActBossMechanics.validateEncounterState(b5.encounter).ok) out.encounter = clone(b5.encounter);
  if (b5.npcServices && typeof b5.npcServices === 'object' && b5.npcServices.version === NpcServicesLore.NPC_SERVICES_VERSION) out.npcServices = clone(b5.npcServices);
  if (b5.mastery && typeof b5.mastery === 'object' && b5.mastery.families) {
    const norm = SkillMastery.normalizeMasteryState(b5.mastery);
    if (norm) out.mastery = clone(norm);
  }
  if (b5.pets && typeof b5.pets === 'object' && b5.pets.pets) {
    const norm = PetCompanions.normalizePetState(b5.pets);
    if (norm) out.pets = clone(norm);
  }
  if (b5.pacts && typeof b5.pacts === 'object') {
    out.pacts = clone(CursedPacts.createPactState(b5.pacts.activeIds));
  }
  try { out.bounties = clone(DailyBounties.normalizeState(b5.bounties)); } catch (e) { /* 기본값 유지 */ }
  try { out.titles = clone(TransmogTitles.normalizeState(b5.titles)); } catch (e) { /* 기본값 유지 */ }
  return out;
}

/** 성문 진입 어댑터 — town_field_gates 단일 판정(enterViaGate). 실패해도 본편 진입은 유지한다. */
export function batch5EnterField(guild, act, via = 'gate') {
  if (!guild || !guild.b5) return { ok: false, reason: 'no_state' };
  const fieldId = FIELD_TO_GATE_ID[Math.max(0, Math.min(2, Math.floor(Number(act) || 0)))];
  const cur = guild.b5.townField;
  const res = via === 'pin' ? TownFieldGates.enterViaPin(cur, fieldId) : TownFieldGates.enterViaGate(cur, fieldId);
  if (res && res.ok) guild.b5.townField = clone(res.state);
  return res || { ok: false, reason: 'no_result' };
}

/** 오늘의 일일 현상금 3종 + 주간 1종(결정론). */
export function batch5Bounties(guild, dateStr) {
  const st = guild && guild.b5 ? guild.b5.bounties : DailyBounties.createState();
  const daily = DailyBounties.generateDaily(dateStr || '2026-12-19');
  const weekly = DailyBounties.generateWeekly(dateStr || '2026-12-19');
  const list = weekly ? [...daily, weekly] : daily;
  return DailyBounties.listWithStatus(st, list);
}

/** 마을 NPC 대사(S 블록) — npcId 기본 무작위 문맥 greeting. */
export function batch5NpcLine(npcId, context = 'greeting') {
  const res = NpcServicesLore.getDialogue(npcId, context);
  return res && res.dialogue ? res.dialogue : null;
}

/** [모험] 드로어 표시용 요약. */
export function batch5Summary(guild) {
  const b5 = (guild && guild.b5) || createBatch5State();
  const par = ParagonRift.summarizeParagonRift(b5.paragon);
  const petsOwned = Object.keys((b5.pets && b5.pets.pets) || {}).length;
  const pacts = (b5.pacts && b5.pacts.activeIds) || [];
  const titles = (b5.titles && b5.titles.unlocked) || { title: [], aura: [], crest: [] };
  const shr = (b5.shrines && b5.shrines.shrines) || [];
  const mf = (b5.mastery && b5.mastery.families) || {};
  const masteryTop = Object.keys(mf).map((k) => ({ id: k, level: mf[k] && mf[k].level ? mf[k].level : 0 })).sort((a, b) => b.level - a.level)[0] || null;
  const projLive = b5.projectiles ? (ProjectileSkills.listLiveProjectiles(b5.projectiles) || []).length : 0;
  return {
    townField: b5.townField ? b5.townField.currentLocationId : null,
    shrinesActive: shr.length,
    paragonLevel: par && par.ok ? par.state.paragonLevel : (b5.paragon ? b5.paragon.paragonLevel : 0),
    pets: petsOwned,
    pacts: pacts.length,
    titles: (titles.title || []).length + (titles.aura || []).length + (titles.crest || []).length,
    masteryTop,
    projLive,
    npcDialogues: NpcServicesLore.DIALOGUES.length,
    encounter: b5.encounter ? b5.encounter.bossId || 'active' : null,
  };
}
