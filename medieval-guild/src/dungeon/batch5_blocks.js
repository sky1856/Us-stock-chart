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
    lastEnter: null,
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
  // Batch 6 — 성문 진입 기록(lastEnter)이 정규화 때 사라지지 않게 보존한다(D89 검수 항목).
  if (b5.lastEnter && typeof b5.lastEnter === 'object') out.lastEnter = clone(b5.lastEnter);
  return out;
}

/** 성문 진입 어댑터 — town_field_gates 단일 판정(enterViaGate). ok===true 일 때만 관문 상태를 바꾼다. */
export function batch5EnterField(guild, act, via = 'gate') {
  if (!guild || !guild.b5) return { ok: false, reason: 'no_state' };
  const fieldId = FIELD_TO_GATE_ID[Math.max(0, Math.min(2, Math.floor(Number(act) || 0)))];
  const cur = guild.b5.townField;
  // enterViaGate/enterViaPin은 options가 객체일 때만 via를 강제한다(옵션 없으면 pin 기본값 → entryCost 차감).
  // 성문 이동은 무료(via:'gate', cost 0) — 옵션 객체를 명시해서 호출한다.
  const res = via === 'pin' ? TownFieldGates.enterViaPin(cur, fieldId, {}) : TownFieldGates.enterViaGate(cur, fieldId, {});
  if (res && res.ok) guild.b5.townField = clone(res.state);
  return res || { ok: false, reason: 'no_result' };
}

/** 야외 필드(0..2) 관문 해금 정보 — fsm 진입 판정·성문 UI·액트 지도가 모두 이 한 곳(b5.townField)만 본다.
 *  unlocked = 그 액트가 열렸는가(진행도 원천: townField.defeatedBosses) · ok = 지금 성문으로 출정 가능한가(canEnter). */
export function batch5FieldGateStates(guild) {
  const tf = guild && guild.b5 ? TownFieldGates.normalizeTownFieldState(guild.b5.townField) : null;
  return FIELD_TO_GATE_ID.map((fieldId, act) => {
    const def = TownFieldGates.getField(fieldId);
    const gateAct = def ? def.act : 0;
    const actDef = TownFieldGates.ACTS.find((a) => a.act === gateAct) || null;
    const reqBoss = actDef && actDef.requiredBossId ? TownFieldGates.getActBoss(actDef.requiredBossId) : null;
    const unlocked = !!(tf && gateAct && TownFieldGates.isActUnlocked(tf, gateAct) === true);
    const verdict = tf && gateAct ? TownFieldGates.canEnter(tf, fieldId, { via: 'gate' }) : { ok: false, reason: 'invalid_state' };
    return {
      act, fieldId, gateAct,
      actName: actDef ? actDef.name : null,
      unlocked,
      ok: !!(verdict && verdict.ok),
      reason: verdict && verdict.ok ? null : ((verdict && verdict.reason) || 'invalid_state'),
      requiredBossId: reqBoss ? reqBoss.id : null,
      requiredBossName: reqBoss ? reqBoss.name : null,
    };
  });
}

export function batch5FieldGateState(guild, act) {
  const n = Math.max(0, Math.min(2, Math.floor(Number(act) || 0)));
  return batch5FieldGateStates(guild)[n];
}

/** 관문 액트 진행도(1~4막 해금·보스 격파) — 액트 지도가 fsm 과 같은 원천을 읽는다. */
export function batch5ActProgress(guild) {
  const tf = guild && guild.b5 ? TownFieldGates.normalizeTownFieldState(guild.b5.townField) : null;
  return tf ? TownFieldGates.getActProgress(tf) : null;
}

/** 게임 진행(던전 액트 정화)을 관문 액트 보스 격파로 기록한다 — 관문 해금의 유일한 원천. */
export function batch5RecordActBoss(guild, bossId) {
  if (!guild || !guild.b5) return { ok: false, reason: 'no_state' };
  const res = TownFieldGates.recordBossDefeat(guild.b5.townField, String(bossId || ''));
  if (res && res.ok && !res.duplicate) guild.b5.townField = clone(res.state);
  return res || { ok: false, reason: 'no_result' };
}

/** 야외 필드 → 거점 마을 귀환: 관문 상태를 같은 액트의 마을로 되돌린다(같은 필드 재출정 가능). */
export function batch5ReturnTown(guild, via = 'gate') {
  if (!guild || !guild.b5) return { ok: false, reason: 'no_state' };
  const cur = TownFieldGates.normalizeTownFieldState(guild.b5.townField);
  if (!cur) return { ok: false, reason: 'invalid_state' };
  const fieldIndex = FIELD_TO_GATE_ID.indexOf(cur.currentLocationId);
  if (fieldIndex < 0) return { ok: false, reason: 'not_in_field' };
  const def = TownFieldGates.getField(FIELD_TO_GATE_ID[fieldIndex]);
  const town = def ? TownFieldGates.TOWNS.find((t) => t.act === def.act) : null;
  if (!town) return { ok: false, reason: 'no_town' };
  const res = via === 'pin' ? TownFieldGates.enterViaPin(cur, town.id, {}) : TownFieldGates.enterViaGate(cur, town.id, {});
  if (res && res.ok) guild.b5.townField = clone(res.state);
  return res || { ok: false, reason: 'no_result' };
}

/** 구세이브 보정 — 이미 아즈고라스를 처치한(clears>0) 저장은 진행도에 맞춰 관문 보스 기록을 채운 뒤 해금한다.
 *  처치·클리어 기록이 없는 저장에는 아무것도 지급하지 않는다. */
export function batch5SyncTownProgress(guild, state) {
  if (!guild || !guild.b5) return [];
  const tf = TownFieldGates.normalizeTownFieldState(guild.b5.townField);
  if (!tf) return [];
  const dg = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon : null;
  const clears = dg ? Math.max(0, Math.floor(Number(dg.clears) || 0)) : 0;
  const abyss = Math.max(0, Math.floor(Number((guild.abyss && guild.abyss.highestCleared) || 0)));
  // v89(M10) — clears 가 없는 구세이브도 실제 층 정화 기록(floorClears[1]·[2])이 있으면 그 단계까지 확정 backfill 한다.
  // (floorClears[3] 은 누적되지 않고 3층 정화=승리 정산 clears>0 이므로 clears 로 판정한다. 기록 없는 저장에는 아무것도 지급하지 않는다.)
  const fc = dg && dg.floorClears && typeof dg.floorClears === 'object' ? dg.floorClears : {};
  const f1 = Math.max(0, Math.floor(Number(fc[1]) || 0));
  const f2 = Math.max(0, Math.floor(Number(fc[2]) || 0));
  const want = [];
  if (clears > 0) want.push('boss_andariel', 'boss_duriel', 'boss_mephisto');
  else if (f2 > 0) want.push('boss_andariel', 'boss_duriel');
  else if (f1 > 0) want.push('boss_andariel');
  if (abyss > 0) want.push('boss_diablo');
  if (!want.length) return [];
  let cur = tf;
  const added = [];
  for (const bossId of want) {
    if (cur.defeatedBosses.includes(bossId)) continue;
    const res = TownFieldGates.recordBossDefeat(cur, bossId);
    if (res && res.ok && !res.duplicate) { cur = res.state; added.push(bossId); }
  }
  if (added.length) guild.b5.townField = clone(cur);
  return added;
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
  // summarizeParagonRift() 는 { ok, paragonLevel, ... } 를 직접 반환한다(.state 없음).
  // 구버전/래퍼가 .state 를 감싸 돌려주는 경우까지 함께 허용한다.
  const parLevel = par && par.ok
    ? (Number.isFinite(par.paragonLevel) ? par.paragonLevel : (par.state && Number.isFinite(par.state.paragonLevel) ? par.state.paragonLevel : 0))
    : (b5.paragon && Number.isFinite(b5.paragon.paragonLevel) ? b5.paragon.paragonLevel : 0);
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
    paragonLevel: parLevel,
    pets: petsOwned,
    pacts: pacts.length,
    titles: (titles.title || []).length + (titles.aura || []).length + (titles.crest || []).length,
    masteryTop,
    projLive,
    npcDialogues: NpcServicesLore.DIALOGUES.length,
    encounter: b5.encounter ? b5.encounter.bossId || 'active' : null,
  };
}
