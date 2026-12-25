// 심연 던전 규칙 — 순수 모듈. DOM·전역 상태·Math.random 없음. 난수는 rng 인자(결정론).
// 3층 던전(고딕 지하묘지 → 피의 회랑 → 불타는 심연 제단) · 적 5종 · 스킬 4종 + 기본 공격 + 물약 ·
// 전설 장비 6슬롯·등급별 드롭·분해(은화+강화석) · state.rpg 연동 스탯.
import { createRng } from '../rng.js';
import { rpgOf, levelFromXp, equippedStats, lootLuck } from '../rpg/progression.js';
import { DUNGEON_SLOTS, SLOT_LABEL, MATERIAL_IDS, GEM_IDS, createDungeonState, createRun, normalizeDungeon, normalizeRun } from './schema.js';
// 뮤즈 검수 통과 블록(DOT/MUSE) — 본체는 어댑터로만 경계를 맞춘다.
import * as HeroClasses from '../rpg/hero_classes.js';
import * as BossRaids from '../rpg/boss_raids.js';
import * as AlchemyCraft from '../rpg/alchemy_craft.js';
import * as Legendary from '../rpg/items_legendary.js';
import * as WorldEvents from '../rpg/world_events.js';
// Batch 2 (블록 6~10) 뮤즈 모듈 — achievements·endgame_abyss·poe_gems_orbs·guild_base·monster_bestiary
import * as GuildModules from './guild_modules.js';
import * as Achievements from '../rpg/achievements.js';
import * as EndgameAbyss from '../rpg/endgame_abyss.js';
import * as PoeGems from '../rpg/poe_gems_orbs.js';
import * as GuildBase from '../rpg/guild_base.js';
import * as MonsterBestiary from '../rpg/monster_bestiary.js';
// Batch 3 (블록 11~15) 뮤즈 모듈 — 시즌 시련·세력 평판·용병 전술·전리품 필터·룬워드
import * as SeasonsTrials from '../rpg/seasons_trials.js';
import * as FactionReputation from '../rpg/faction_reputation.js';
import * as MercenaryTactics from '../rpg/mercenary_tactics.js';
import * as LootFilterCodex from '../rpg/loot_filter_codex.js';
import * as EnchantRunewords from '../rpg/enchant_runewords.js';
// Batch 4 — 정본 4차 블록 + 디아2 핵심(전직·타운포탈/벨트·난이도·호라드릭 큐브)
import * as PvpArena from '../rpg/pvp_arena.js';
import * as ExpeditionOffline from '../rpg/expedition_offline.js';
import * as RelicAppraisal from '../rpg/relic_appraisal.js';
import * as AbyssTalents from '../rpg/abyss_talents.js';
import * as GuildVaultLegacy from '../rpg/guild_vault_legacy.js';
import * as TownPortalBelt from '../rpg/town_portal_belt.js';
import * as DifficultyModes from '../rpg/difficulty_modes.js';
import * as HoradricCube from '../rpg/horadric_cube.js';
import * as ClassAdvancement from '../rpg/class_advancement.js';

export { DUNGEON_SLOTS, SLOT_LABEL, MATERIAL_IDS, GEM_IDS, createDungeonState, createRun, normalizeDungeon, normalizeRun };
export { GuildModules };
/** Batch 1~4로 흡수된 뮤즈 모듈 네임스페이스(테스트·검수·어댑터 확인용). */
export const MUSE = Object.freeze({ HeroClasses, BossRaids, AlchemyCraft, Legendary, WorldEvents, Achievements, EndgameAbyss, PoeGems, GuildBase, MonsterBestiary, SeasonsTrials, FactionReputation, MercenaryTactics, LootFilterCodex, EnchantRunewords, PvpArena, ExpeditionOffline, RelicAppraisal, AbyssTalents, GuildVaultLegacy, TownPortalBelt, DifficultyModes, HoradricCube, ClassAdvancement });

export const DUNGEON_VERSION = 1;
export const FLOOR_COUNT = 3;
export const GRADES = Object.freeze(['common', 'rare', 'legendary']);
export const GRADE_LABEL = Object.freeze({ common: '일반', rare: '희귀', legendary: '전설' });
export const GRADE_COLOR = Object.freeze({ common: '#c8d0d9', rare: '#e8b84a', legendary: '#ff8a2a' });
export const GRADE_EN = Object.freeze({ common: 'COMMON', rare: 'RARE', legendary: 'LEGENDARY' });

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rngValue = (rng) => {
  const v = rng && typeof rng.next === 'function' ? rng.next() : typeof rng === 'function' ? rng() : 0;
  return clamp(num(v), 0, 0.999999);
};

/* ── 심연 장비 6슬롯 (무기·투구·갑옷·장갑·반지·부츠) ───────────── */
// stats: atk(공격력) def(방어력) hp(생명력) mp(마나) crit(치명타 확률 0~1) speed(이동 속도)
const DUNGEON_GEAR_BASE = Object.freeze([
  // 일반 — 스켈레톤이 흘리는 묘지 장비
  { id: 'dg_c_sword', slot: 'weapon', grade: 'common', name: '녹슨 철검', en: 'RUSTED IRON SWORD', stats: { atk: 4 } },
  { id: 'dg_c_helm', slot: 'helmet', grade: 'common', name: '묘지 순찰 투구', en: 'CRYPT WARDEN HELM', stats: { def: 1, hp: 8 } },
  { id: 'dg_c_mail', slot: 'armor', grade: 'common', name: '낡은 사슬 갑옷', en: 'WORN CHAINMAIL', stats: { def: 3, hp: 12 } },
  { id: 'dg_c_gloves', slot: 'gloves', grade: 'common', name: '가죽 장갑', en: 'WORN LEATHER GLOVES', stats: { atk: 1, def: 1 } },
  { id: 'dg_c_ring', slot: 'ring', grade: 'common', name: '뼈 반지', en: 'BONE RING', stats: { crit: 0.02 } },
  { id: 'dg_c_boots', slot: 'boots', grade: 'common', name: '헤진 장화', en: 'TATTERED BOOTS', stats: { def: 1, speed: 0.2 } },
  // 희귀 — 챔피언·타락한 악마
  { id: 'dg_r_ember', slot: 'weapon', grade: 'rare', name: '잿불 장검', en: 'EMBER LONGSWORD', stats: { atk: 9, crit: 0.03 } },
  { id: 'dg_r_axe', slot: 'weapon', grade: 'rare', name: '핏빛 도끼', en: 'BLOOD AXE', stats: { atk: 11, hp: 10 } },
  { id: 'dg_r_helm', slot: 'helmet', grade: 'rare', name: '지하묘지 수호 투구', en: 'CRYPT GUARD HELM', stats: { def: 4, hp: 20 } },
  { id: 'dg_r_plate', slot: 'armor', grade: 'rare', name: '그림자판 흉갑', en: 'SHADOWPLATE CUIRASS', stats: { def: 8, hp: 30 } },
  { id: 'dg_r_pauldrons', slot: 'gloves', grade: 'rare', name: '그림자판 건틀릿', en: 'SHADOWPLATE PAULDRONS', stats: { atk: 2, def: 3 } },
  { id: 'dg_r_signet', slot: 'ring', grade: 'rare', name: '피의 인장', en: 'BLOOD SIGNET', stats: { crit: 0.05, atk: 2 } },
  { id: 'dg_r_striders', slot: 'boots', grade: 'rare', name: '심연의 발걸음', en: 'ABYSSAL STRIDERS', stats: { def: 2, hp: 15, speed: 0.5 } },
  // 전설 — 아즈고라스 레이드 확정 드롭
  { id: 'dg_l_hellfire', slot: 'weapon', grade: 'legendary', name: '지옥불 파괴자', en: 'HELLFIRE BREAKER', stats: { atk: 22, crit: 0.08, hp: 20 } },
  { id: 'dg_l_doom', slot: 'weapon', grade: 'legendary', name: '파멸의 절단자', en: 'DOOM EDGE', stats: { atk: 19, crit: 0.1, hp: 15 } },
  { id: 'dg_l_crown', slot: 'helmet', grade: 'legendary', name: '심연의 왕관 투구', en: 'CROWN OF THE ABYSS', stats: { def: 8, hp: 45, mp: 15 } },
  { id: 'dg_l_cuirass', slot: 'armor', grade: 'legendary', name: '불타는 심장 판금', en: 'BURNING HEART PLATE', stats: { def: 15, hp: 70, mp: 10 } },
  { id: 'dg_l_grip', slot: 'gloves', grade: 'legendary', name: '아즈고라스의 손아귀', en: "AZGORATH'S GRIP", stats: { atk: 7, def: 5, crit: 0.05 } },
  { id: 'dg_l_signet', slot: 'ring', grade: 'legendary', name: '잿빛 군주 인장', en: 'ASHEN LORD SIGNET', stats: { crit: 0.1, atk: 5, mp: 20 } },
  { id: 'dg_l_treads', slot: 'boots', grade: 'legendary', name: '심연의 군화', en: 'ABYSSAL WARBOOTS', stats: { def: 5, hp: 30, speed: 0.9 } },
].map((it) => Object.freeze({ ...it, stats: Object.freeze({ ...it.stats }) })));

/* ── v83 다종 3D 장비 (QQQ1~4 모양 6·6·4·4 + 무기팩2 6종) — 같은 슬롯·등급이라도 능력치가 다르다 ──
 *  · 모양 ↔ id 는 bag_hero_gear_presets.shapeOf 계열이 id/이름 접두로 찾고, 실제 3D 블록은
 *    gear_variety_v83.js 가 QQQ 데이터(투구·갑옷·방패·장갑/장화)와 무기팩2 파츠로 만든다.
 *  · 등급 어휘는 본편 3등급(common/rare/legendary)으로 매핑: QQQ uncommon→common, epic→rare. */
export const DUNGEON_GEAR_V83 = Object.freeze([
  // 투구 6종 (QQQ1 helm_shapes_v49)
  { id: 'dg_v83_helm_leather_hood', slot: 'helmet', grade: 'common', name: '가죽 두건', en: 'LEATHER HOOD', stats: { def: 1, hp: 10, speed: 0.2 } },
  { id: 'dg_v83_helm_iron_pot', slot: 'helmet', grade: 'common', name: '철제 냄비투구', en: 'IRON POT HELM', stats: { def: 3, hp: 6 } },
  { id: 'dg_v83_helm_viking_horn', slot: 'helmet', grade: 'rare', name: '바이킹 뿔투구', en: 'VIKING HORN HELM', stats: { def: 5, hp: 16, atk: 2 } },
  { id: 'dg_v83_helm_sanctuary_visor', slot: 'helmet', grade: 'rare', name: '성소 바이저 헬름', en: 'SANCTUARY VISOR HELM', stats: { def: 7, hp: 22, mp: 6 } },
  { id: 'dg_v83_helm_rune_circlet', slot: 'helmet', grade: 'rare', name: '룬 서클릿', en: 'RUNE CIRCLET', stats: { def: 2, mp: 20, crit: 0.03 } },
  { id: 'dg_v83_helm_legendary_crown', slot: 'helmet', grade: 'legendary', name: '전설 왕관', en: 'LEGENDARY CROWN', stats: { def: 10, hp: 40, mp: 20, crit: 0.02 } },
  // 갑옷 6종 (QQQ2 armor_shapes_v49)
  { id: 'dg_v83_armor_traveler_cloth', slot: 'armor', grade: 'common', name: '여행자 천옷', en: 'TRAVELER CLOTH', stats: { def: 2, hp: 8, speed: 0.4 } },
  { id: 'dg_v83_armor_leather_vest', slot: 'armor', grade: 'common', name: '가죽 조끼', en: 'LEATHER VEST', stats: { def: 5, hp: 10, atk: 1 } },
  { id: 'dg_v83_armor_chainmail', slot: 'armor', grade: 'rare', name: '사슬 갑옷', en: 'CHAINMAIL', stats: { def: 10, hp: 24, mp: 5 } },
  { id: 'dg_v83_armor_arden_plate', slot: 'armor', grade: 'rare', name: '아르덴 판금', en: 'ARDEN PLATE', stats: { def: 12, hp: 34 } },
  { id: 'dg_v83_armor_rune_light', slot: 'armor', grade: 'rare', name: '룬 경갑', en: 'RUNE LIGHT ARMOR', stats: { def: 9, hp: 20, mp: 16, crit: 0.03 } },
  { id: 'dg_v83_armor_sanctuary_gold', slot: 'armor', grade: 'legendary', name: '성소 황금 흉갑', en: 'SANCTUARY GOLDEN CUIRASS', stats: { def: 17, hp: 70, mp: 15, crit: 0.02 } },
  // 장갑 4종 (QQQ4 boots_gloves_shapes_v49)
  { id: 'dg_v83_gloves_cloth', slot: 'gloves', grade: 'common', name: '천 장갑', en: 'CLOTH GLOVES', stats: { atk: 1, crit: 0.01 } },
  { id: 'dg_v83_gloves_leather', slot: 'gloves', grade: 'rare', name: '가죽 장갑', en: 'LEATHER GLOVES', stats: { atk: 3, def: 1 } },
  { id: 'dg_v83_gloves_steel_gauntlet', slot: 'gloves', grade: 'rare', name: '강철 건틀릿', en: 'STEEL GAUNTLET', stats: { atk: 4, def: 4, crit: 0.03 } },
  { id: 'dg_v83_gloves_rune_gauntlet', slot: 'gloves', grade: 'legendary', name: '전설 룬 건틀릿', en: 'RUNE GAUNTLET', stats: { atk: 8, def: 5, mp: 20, crit: 0.05 } },
  // 장화 4종 (QQQ4 boots_gloves_shapes_v49)
  { id: 'dg_v83_boots_cloth', slot: 'boots', grade: 'common', name: '천 장화', en: 'CLOTH BOOTS', stats: { def: 1, speed: 0.4 } },
  { id: 'dg_v83_boots_leather', slot: 'boots', grade: 'rare', name: '가죽 장화', en: 'LEATHER BOOTS', stats: { def: 2, hp: 10, speed: 0.6 } },
  { id: 'dg_v83_boots_steel_greaves', slot: 'boots', grade: 'rare', name: '강철 그리브', en: 'STEEL GREAVES', stats: { def: 5, hp: 20, speed: 0.3 } },
  { id: 'dg_v83_boots_rune_greaves', slot: 'boots', grade: 'legendary', name: '전설 룬 그리브', en: 'RUNE GREAVES', stats: { def: 6, hp: 35, mp: 10, speed: 1.0 } },
  // 무기 6종 (GG2 items_3d_weapons_pack2)
  { id: 'dg_v83_w_hellfire_axe', slot: 'weapon', grade: 'rare', name: '지옥불 도끼', en: 'HELLFIRE AXE', stats: { atk: 13, hp: 12, crit: 0.03 } },
  { id: 'dg_v83_w_frost_scythe', slot: 'weapon', grade: 'rare', name: '서리 낫', en: 'FROST SCYTHE', stats: { atk: 12, mp: 10, crit: 0.06 } },
  { id: 'dg_v83_w_holy_light_mace', slot: 'weapon', grade: 'rare', name: '성광 철퇴', en: 'HOLY LIGHT MACE', stats: { atk: 10, def: 3, hp: 10, mp: 6 } },
  { id: 'dg_v83_w_dark_crossbow', slot: 'weapon', grade: 'rare', name: '암흑 석궁', en: 'DARK CROSSBOW', stats: { atk: 12, crit: 0.07 } },
  { id: 'dg_v83_w_lightning_staff', slot: 'weapon', grade: 'legendary', name: '번개 지팡이', en: 'LIGHTNING STAFF', stats: { atk: 18, mp: 30, crit: 0.06 } },
  { id: 'dg_v83_w_blood_pact_twin_swords', slot: 'weapon', grade: 'legendary', name: '혈맹 쌍검', en: 'BLOOD PACT TWIN SWORDS', stats: { atk: 19, crit: 0.10, speed: 0.6 } },
].map((it) => Object.freeze({ ...it, stats: Object.freeze({ ...it.stats }) })));

/* 방패 6종 (QQQ3 shield_shapes_v49) — 본편 저장 슬롯은 6부위(방패 슬롯 없음)라 장착 저장 대상이 아니라
 *  가방 8부위의 '방패' 표시 칸·3D 영웅 자동 방패가 등급·구성에 맞춰 고르는 표시용 카탈로그다. */
export const DUNGEON_SHIELD_GEAR_V83 = Object.freeze([
  { id: 'round_wooden', slot: 'shield', grade: 'common', name: '원형 나무방패', en: 'ROUND WOODEN SHIELD', stats: { def: 2 } },
  { id: 'iron_rim_buckler', slot: 'shield', grade: 'rare', name: '철테 버클러', en: 'IRON-RIM BUCKLER', stats: { def: 4, crit: 0.02 } },
  { id: 'infantry_tower', slot: 'shield', grade: 'rare', name: '보병 타워실드', en: 'INFANTRY TOWER SHIELD', stats: { def: 6, hp: 15 } },
  { id: 'sanctuary_kite', slot: 'shield', grade: 'rare', name: '성소 카이트 실드', en: 'SANCTUARY KITE SHIELD', stats: { def: 7, hp: 20, mp: 5 } },
  { id: 'spiked_rune', slot: 'shield', grade: 'rare', name: '가시 룬 방패', en: 'SPIKED RUNE SHIELD', stats: { def: 6, atk: 2, crit: 0.03 } },
  { id: 'immortal_aegis', slot: 'shield', grade: 'legendary', name: '불멸의 아이기스', en: 'IMMORTAL AEGIS', stats: { def: 10, hp: 40, mp: 15, crit: 0.03 } },
].map((it) => Object.freeze({ ...it, stats: Object.freeze({ ...it.stats }) })));

export const DUNGEON_GEAR = Object.freeze([...DUNGEON_GEAR_BASE, ...DUNGEON_GEAR_V83]);
const GEAR_BY_ID = new Map(DUNGEON_GEAR.map((it) => [it.id, it]));
const SHIELD_GEAR_BY_ID = new Map(DUNGEON_SHIELD_GEAR_V83.map((it) => [it.id, it]));
export function getDungeonShieldGear(id) { return SHIELD_GEAR_BY_ID.get(id) || null; }
export function getDungeonGear(id) { return GEAR_BY_ID.get(id) || null; }
export function dungeonGearByGrade(grade) { return DUNGEON_GEAR.filter((it) => it.grade === grade); }

const STAT_KEYS = ['atk', 'def', 'hp', 'mp', 'crit', 'speed'];
export function emptyStats() { return { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, speed: 0 }; }

export function itemScore(item) {
  const g = item && item.stats ? item.stats : {};
  return Math.round((num(g.atk) * 3 + num(g.def) * 2 + num(g.hp) * 0.25 + num(g.mp) * 0.15 + num(g.crit) * 120 + num(g.speed) * 6) * 10) / 10;
}

export function salvageValue(itemOrId) {
  const item = typeof itemOrId === 'string' ? getDungeonGear(itemOrId) : itemOrId;
  if (!item) return { silver: 0, stones: 0 };
  if (item.grade === 'legendary') return { silver: 260, stones: 10 };
  if (item.grade === 'rare') return { silver: 75, stones: 3 };
  return { silver: 18, stones: 1 };
}

/** 장착 uid 목록 → 합산 스탯. 알 수 없는 uid는 무시.
 *  본체 6슬롯은 그대로 두고, 뮤즈 items_legendary 인스턴스(등급5·접사·세트·소켓)는 같은 슬롯 맵으로 합산한다. */
export const LEGEND_SLOT_TO_BODY = Object.freeze({ weapon: 'weapon', helm: 'helmet', armor: 'armor', gloves: 'gloves', boots: 'boots', ring: 'ring', amulet: 'ring' });
export const MUSE_RARITY_TO_GRADE = Object.freeze({ common: 'common', magic: 'common', rare: 'rare', epic: 'rare', legendary: 'legendary' });
export const ENHANCE_STEP_PCT = 0.08; // 강화 1단계당 기본 능력치 +8%(최대 10단계)

/** 강화 레벨(lv)이 반영된 본체 장비 스탯 — crit 는 소수 유지, 나머지는 반올림. */
export function gearStatsAtLevel(gear, lv = 0) {
  const L = clamp(Math.floor(num(lv)), 0, AlchemyCraft.MAX_ENHANCE);
  const mult = 1 + ENHANCE_STEP_PCT * L;
  const src = (gear && gear.stats) || {};
  const out = {};
  for (const k of STAT_KEYS) {
    const v = num(src[k]);
    out[k] = k === 'crit' ? Math.round(v * (1 + 0.04 * L) * 1000) / 1000 : Math.round(v * mult * 100) / 100;
  }
  return out;
}

/** 인벤토리 인스턴스 → 뮤즈 item 객체(강화 레벨 반영). 뮤즈 인스턴스가 아니면 null. */
export function museItemOf(inst) {
  if (!inst || !inst.rarity || !inst.base) return null;
  const tpl = Legendary.getTemplate(inst.itemId);
  if (!tpl) return null;
  const mult = 1 + ENHANCE_STEP_PCT * clamp(Math.floor(num(inst.lv)), 0, AlchemyCraft.MAX_ENHANCE);
  const base = {};
  for (const [k, v] of Object.entries(inst.base)) base[k] = Math.abs(v) < 1 ? Math.round(v * mult * 10000) / 10000 : Math.round(v * mult);
  return Object.freeze({
    uid: inst.uid, contentKey: inst.contentKey || '', templateId: inst.itemId, name: inst.name || tpl.name, slot: tpl.slot,
    rarity: inst.rarity, level: inst.level || 1, setId: inst.setId || null, base: Object.freeze(base),
    affixes: Object.freeze((inst.affixes || []).map((a) => ({ ...a }))), sockets: Object.freeze([...(inst.sockets || [])]),
  });
}

/** 인스턴스 → 본체 장비 뷰(공통 접근자). 본체 DUNGEON_GEAR 또는 뮤즈 전설 아이템을 같은 모양으로 돌려준다. */
export function gearOfInstance(inst) {
  if (!inst) return null;
  if (inst.rarity) {
    const tpl = Legendary.getTemplate(inst.itemId);
    const item = museItemOf(inst);
    if (!tpl || !item) return null;
    const rarity = Legendary.getRarity(inst.rarity);
    const raw = Legendary.itemStats(item);
    const stats = {};
    for (const k of STAT_KEYS) stats[k] = k === 'crit' ? num(raw[k]) : Math.round(num(raw[k]));
    const grade = MUSE_RARITY_TO_GRADE[inst.rarity] || 'common';
    return Object.freeze({
      id: inst.itemId, slot: LEGEND_SLOT_TO_BODY[tpl.slot], grade, name: item.name, en: (rarity ? rarity.name : '') + ' ' + tpl.name,
      stats: Object.freeze(stats), muse: true, rarity: inst.rarity, setId: inst.setId || null, elite: Object.keys(raw).filter((k) => !STAT_KEYS.includes(k)),
    });
  }
  return getDungeonGear(inst.itemId);
}

export function equippedGearStats(dungeon) {
  const out = emptyStats();
  if (!dungeon || !Array.isArray(dungeon.inventory) || !dungeon.equipped) return out;
  const byUid = new Map(dungeon.inventory.map((it) => [it.uid, it]));
  const museEquipped = [];
  let orbAtkPct = 0;
  for (const slot of DUNGEON_SLOTS) {
    const uid = dungeon.equipped[slot];
    if (!uid) continue;
    const inst = byUid.get(uid);
    if (!inst) continue;
    if (inst.rarity) {
      const item = museItemOf(inst);
      const tpl = Legendary.getTemplate(inst.itemId);
      if (item && tpl && LEGEND_SLOT_TO_BODY[tpl.slot] === slot) museEquipped.push(item);
      continue;
    }
    const item = getDungeonGear(inst.itemId);
    if (!item || item.slot !== slot) continue;
    const gs = gearStatsAtLevel(item, num(inst.lv));
    for (const k of STAT_KEYS) out[k] += num(gs[k]);
    // Batch 2 #78 poe — 오브 크래프팅 속성(inst.orbs.mods)을 장비 스탯에 합산한다.
    if (inst.orbs && typeof inst.orbs === 'object') {
      const om = GuildModules.orbModsSum(inst.orbs.mods);
      orbAtkPct += num(om.atkPct);
      out.atk += num(om.atk); out.def += num(om.def); out.hp += num(om.hp); out.mp += num(om.mp);
      out.crit += num(om.crit); out.speed += num(om.speed);
    }
  }
  if (museEquipped.length) {
    const agg = Legendary.aggregateStats(museEquipped); // 접사·보석 소켓·세트(2·4) 포함 합산 + 상한
    for (const k of STAT_KEYS) out[k] += num(agg[k]);
  }
  // Batch 3 #92 룬워드 — 장착 장비에 박힌 룬(소켓 2개 상한) 보너스를 스탯에 합산한다.
  for (const slot of DUNGEON_SLOTS) {
    const uid = dungeon.equipped && dungeon.equipped[slot];
    if (!uid) continue;
    const inst = byUid.get(uid);
    if (!inst || inst.rarity) continue;
    const rb = GuildModules.runeStatsOfInstance(inst);
    out.atk += num(rb.atk); out.def += num(rb.def); out.hp += num(rb.hp); out.mp += num(rb.mp); out.crit += num(rb.crit); out.speed += num(rb.speed);
  }
  // Batch 6 #128 순서형 룬워드(룬워드 소켓 모듈 발동분) — 장착 슬롯만 합산한다.
  for (const slot of DUNGEON_SLOTS) {
    const uid = dungeon.equipped && dungeon.equipped[slot];
    if (!uid) continue;
    const inst = byUid.get(uid);
    if (!inst) continue;
    const rw = GuildModules.b6RuneWordStatsOf(inst);
    out.atk += num(rw.atk); out.def += num(rw.def); out.hp += num(rw.hp); out.mp += num(rw.mp); out.crit += num(rw.crit); out.speed += num(rw.speed);
  }
  if (orbAtkPct) out.atk = Math.round(out.atk * (1 + orbAtkPct / 100) * 100) / 100;
  out.crit = Math.round(out.crit * 1000) / 1000;
  return out;
}

/* ── 플레이어 스탯 — 성장(레벨)·무역 장비·심연 장비가 전부 반영된다 ── */
// 사용자 피드백(2026-12-20) — "주인공도 몇 대 맞으면 죽더라": 기본 HP 150→220(+47%) · 레벨당 HP +14→+24 · 기본 방어 4→7.
// (동료 축소·적 수/체력 2배 증가에 맞춘 생존력 보강. 레벨 성장은 item_compare_score.js 사본도 함께 갱신한다.)
export const PLAYER_BASE = Object.freeze({ hp: 220, mp: 90, atk: 16, def: 7, crit: 0.08, critMult: 1.75, moveSpeed: 7.4 });
export const PLAYER_HP_PER_LEVEL = 24;
export const PLAYER_DEF_PER_LEVEL = 1;
// Batch 5 — 실기기 피드백 '이동이 너무 빠르다': 플레이어 이동 속도만 기존의 68%로 낮춰 묵직한 디아블로 감각(패시브·부적 상한은 그대로).
export const PLAYER_SPEED_SCALE = 0.68;

export function playerStats(state) {
  const rpg = rpgOf(state);
  const lvl = levelFromXp(rpg.chars.asel ? rpg.chars.asel.xp : 0);
  const hc = HERO_CLASSES[heroClassOf(state)] || HERO_CLASSES.warrior;
  const trade = equippedStats(state);
  const dgState = normalizeDungeon(rpg.dungeon);
  const dg = equippedGearStats(dgState);
  const forge = dgState.forgeBonus || { atk: 0, def: 0 };
  const sm = WorldEvents.shrineModifiers(dgState.activeShrines || []);
  const run = dgState.activeRun;
  const guard = run && run.elixirGuardUsed ? 1.15 : 1;
  // Batch 2 (블록 6~10) — 업적·패시브·도감·거점 시설 보너스를 스탯에 합산한다(기본값 0 → 기존 밸런스 불변).
  const guild = GuildModules.guildOf(state);
  const achB = GuildModules.achievementBonusOf(guild);
  const pas = GuildModules.passiveTotalsOf(guild).totals || {};
  const beB = GuildModules.bestiaryClaimedBonus(guild);
  const buffs = GuildModules.guildBuffsOf(guild);
  // Batch 4 — 전직/각성 스탯 보너스 · 심연 부적 패시브 · 유물 감정 축복/저주
  const advB = GuildModules.advancementBonusesOf(guild);
  const charmS = GuildModules.charmStatsOf(guild);
  const relicT = GuildModules.appraisalTotalsOf(guild);
  const advCrit = num(advB.crit);
  // Batch 6 — 세트/유니크(#121) · 스킬 시너지 트리(#142) · 장착 태그 시너지(#113, 장착 슬롯만) · 부적 가방(#130)
  const b6su = (GuildModules.b6SuBonuses(guild) || {}).stats || {};
  const b6sk = (GuildModules.b6SkillBonuses(guild, state) || {});
  const b6sy = (GuildModules.b6SynergyView(state, guild) || {}).stats || {};
  const b6cp = GuildModules.b6CharmPassiveOf(guild) || { cow: {}, bag: {} };
  // Batch 6 — 초코 여신의 일일 축복(공격력 +10%) · dayKey('turn'+turn) 일치 시에만.
  const b6tut = guild && guild.b6 && guild.b6.tutorial;
  const b6bless = (b6tut && b6tut.blessDay === ('turn' + (state.turn || 1))) ? b6tut.blessBuff : null;
  const blessAtkPct = b6bless === 'atk10' ? 10 : 0;
  const bagLife = num(b6cp.bag && b6cp.bag.charmLife), bagMana = num(b6cp.bag && b6cp.bag.charmMana);
  const suHp = num(b6su.hp), suMp = num(b6su.mp), suAtk = num(b6su.atk), suDef = num(b6su.def), suCrit = num(b6su.crit), suSpeed = num(b6su.speed);
  const maxHp = Math.round((PLAYER_BASE.hp + hc.hp + (lvl - 1) * PLAYER_HP_PER_LEVEL + num(trade.def) * 2 + dg.hp + num(achB.hp) + num(pas.hp) + num(advB.hp) + num(charmS.life) + suHp + bagLife + num(b6sk.hp)) * (1 + num(sm.maxHpPct) + num(pas.hpPct) / 100 + num(b6sy.maxHpPct) / 100));
  const maxMp = Math.round((PLAYER_BASE.mp + hc.mp + (lvl - 1) * 6 + dg.mp + num(pas.mp) + num(charmS.mana) + suMp + bagMana + num(b6sk.mp)) * (1 + num(pas.mpPct) / 100));
  const atk = Math.round((PLAYER_BASE.atk + hc.atk + (lvl - 1) * 1.5 + num(trade.atk) * 0.6 + dg.atk + num(forge.atk) + num(achB.atk) + num(beB.dmgBonusPct) + num(advB.atk) + suAtk + num(b6sk.atk)) * (1 + num(sm.atkPct) + num(pas.atkPct) / 100 + num(relicT.attackPct) / 100 + num(b6sy.attackPct) / 100 + blessAtkPct / 100));
  const def = Math.round((PLAYER_BASE.def + hc.def + (lvl - 1) * PLAYER_DEF_PER_LEVEL + num(trade.def) * 0.5 + dg.def + num(forge.def) + num(achB.def) + num(advB.def) + suDef + num(b6sk.def)) * (1 + num(sm.defPct) + num(pas.defPct) / 100 + num(b6sy.defensePct) / 100) * guard * Math.max(0.5, 1 - num(relicT.curseDefPct) / 100));
  const crit = clamp(PLAYER_BASE.crit + hc.crit + dg.crit + num(sm.critPct) + num(achB.critRate) + num(pas.critChance) / 100 + advCrit + suCrit + num(b6sk.crit) + num(b6sy.critChancePct) / 100, 0, 0.75);
  const moveSpeed = (PLAYER_BASE.moveSpeed + hc.speed + Math.min(2.4, dg.speed * 0.55) + num(sm.spdPct) * 2 + num(advB.speed) * 0.35 + suSpeed + num(b6sk.speed)) * (1 + num(pas.speedPct) / 100 + num(charmS.moveSpeed) / 100 + num(b6sy.moveSpeedPct) / 100) * Math.max(0.6, 1 - num(relicT.curseSpeedPct) / 100);
  return {
    level: lvl, heroClass: heroClassOf(state), title: heroTitleOf(heroClassOf(state), lvl), maxHp, maxMp, atk, def, crit, blessing: b6bless,
    critMult: PLAYER_BASE.critMult + num(pas.critMult) + num(b6sy.critDamagePct) / 100, moveSpeed: moveSpeed * PLAYER_SPEED_SCALE, gear: dg, forge, shrines: sm, b6: { su: b6su, skill: b6sk, synergy: b6sy, charmBag: b6cp.bag || null },
    trade: { atk: num(trade.atk), def: num(trade.def) },
    guild: { achievementCount: guild.achievements.unlocked.length, achievementBonus: achB, passives: pas, bestiary: beB, buffs, advancement: advB, charms: charmS, relics: relicT },
    potionPotency: 1 + Math.max(0, num(buffs.potionPotencyPct)),
  };
}

/** Batch 4 — 현재 선택한 난이도 id ('normal'|'nightmare'|'hell'). */
export function difficultyOf(state) {
  const g = state && state.rpg && state.rpg.guild;
  const id = g && typeof g.difficultySelected === 'string' ? g.difficultySelected : 'normal';
  return DifficultyModes.isDifficultyId(id) ? id : 'normal';
}
/** Batch 4 — 난이도별 적 스탯(HP/ATK 스케일). 엔진·QA 공용. */
export function scaledEnemyStats(state, enemyType) {
  const enemy = ENEMIES[enemyType];
  if (!enemy) return null;
  return GuildModules.scaledEnemyStatsOf(enemy, difficultyOf(state));
}
/** Batch 4 — 현재 열려 있는 전직/각성 상태(레벨 동기화, 읽기 전용). */
export function advancementStatus(state) {
  const g = GuildModules.guildOf(state);
  const cls = heroClassOf(state);
  const level = GuildModules.heroLevelOf(state);
  const cur = g.advancement && g.advancement.classId === cls ? g.advancement : null;
  const st = cur ? { classId: cur.classId, level, branchId: cur.branchId, awakened: cur.awakened, awakeningId: cur.awakeningId } : { classId: cls, level, branchId: null, awakened: false };
  return ClassAdvancement.getAdvancementStatus(st);
}

/** state.rpg.guild 정규화 읽기(Batch 2). */
export function guildOf(state) { return GuildModules.guildOf(state); }
/** 업적·도감·거래소 시설·심연 부적의 드롭 운 가산(luck 1 = none −1%p). */
export function guildLuckBonus(state) { const g0 = GuildModules.guildOf(state); const cp0 = GuildModules.b6CharmPassiveOf(g0); return GuildModules.guildLuckBonusOf(g0) + Math.round(num((g0.charms && GuildModules.charmStatsOf(g0).magicFind) || 0)) + Math.round(num(GuildModules.appraisalTotalsOf(g0).dropPct)) + Math.round(num((cp0.bag && cp0.bag.charmMagicFindPct) || 0)) + 0; }
/** 스킬 젬 링크 'more' 배율(링크 없으면 1) — 3D 엔진 cast()가 피해 계수에 적용한다. */
export function skillGemPower(state, skillId) {
  const sk = SKILL_BY_ID.get(skillId);
  if (!sk) return 1;
  return GuildModules.skillGemMore(GuildModules.guildOf(state), sk);
}

/* ── 던전 스킬 4종 + 기본 공격 + 체력/마나 물약 ─────────────── */
export const DUNGEON_SKILLS = Object.freeze([
  Object.freeze({ id: 'attack', slot: 0, key: 'KeyF', keyLabel: '클릭/F', name: '기본 공격', en: 'CLEAVE', mp: 0, cd: 0.5, mult: 1.0, range: 2.7, cone: 1.15, tags: Object.freeze(['attack', 'melee']), desc: '전방 부채꼴 베기' }),
  Object.freeze({ id: 'whirlwind', slot: 1, key: '1', keyLabel: '1', name: '화염 휠윈드', en: 'FLAME WHIRLWIND', mp: 18, cd: 5, mult: 0.8, hits: 3, radius: 3.1, desc: '불꽃 회전 베기 — 주위 적 3회 타격' }),
  Object.freeze({ id: 'smash', slot: 2, key: '2', keyLabel: '2', name: '지옥불 강타', en: 'HELLFIRE SMASH', mp: 24, cd: 6, mult: 2.1, range: 4.4, cone: 1.2, desc: '전방 범위 지옥불 폭발' }),
  Object.freeze({ id: 'charge', slot: 3, key: '3', keyLabel: '3', name: '돌진 방패', en: 'SHIELD CHARGE', mp: 16, cd: 8, mult: 1.3, dist: 6.4, shield: 60, shieldTime: 4, desc: '전방 돌진 + 4초 보호막' }),
  Object.freeze({ id: 'roar', slot: 4, key: '4', keyLabel: '4', name: '피의 함성', en: 'BLOOD ROAR', mp: 20, cd: 12, buff: 0.35, buffTime: 8, desc: '8초간 공격력 +35%' }),
  Object.freeze({ id: 'potion_hp', slot: 5, key: 'Q', keyLabel: 'Q', name: '체력 물약', en: 'HEALTH POTION', mp: 0, cd: 2.5, heal: 0.45, charges: true, desc: '체력 45% 회복' }),
]);
export const MANA_POTION = Object.freeze({ id: 'potion_mp', slot: -1, key: 'E', keyLabel: 'E', name: '마나 물약', en: 'MANA POTION', mp: 0, cd: 2.5, restore: 0.5, charges: true, desc: '마나 50% 회복' });

/* ── 주인공 클래스 3종 — 뮤즈 hero_classes.js 정식 엔진(어댑터) ──────────────
   본체 저장값(state.rpg.heroClass: warrior|mage|rogue)과 3D 엔진 계약(스킬 id·fx 슬롯)은 유지하고,
   클래스 정체성·스킬 이름/마나/쿨다운/계수/사거리·칭호·대사는 뮤즈 모듈을 단일 원본으로 읽는다. */
export const HERO_CLASS_MUSE_ID = Object.freeze({ warrior: 'ash_knight', mage: 'flame_mage', rogue: 'shadow_assassin', ranger: 'ranger' });
export const HERO_MUSE_TO_BODY = Object.freeze({ ash_knight: 'warrior', flame_mage: 'mage', shadow_assassin: 'rogue', ranger: 'ranger' });
export function heroMuseId(cls) { return HERO_CLASS_MUSE_ID[cls] || 'ash_knight'; }
export function heroMuseToBody(museId) { return HERO_MUSE_TO_BODY[museId] || 'warrior'; }
export function heroTitleOf(cls, level = 1) { if (cls === 'ranger') return '잿빛 추적자 Lv.' + level; return HeroClasses.titleFor(heroMuseId(cls), level) || ''; }
export function heroLineOf(cls, situation) { if (cls === 'ranger') return ({ join: '바람이 소금 냄새를 실어온다. 활시위를 당겨.', battle: '그림자보다 화살이 빠르다.' }[situation] || ''); return HeroClasses.lineFor(heroMuseId(cls), situation) || ''; }
export function heroMuseStats(cls, level = 1) { if (cls === 'ranger') return { hp: 120, mp: 96, atk: 18, def: 3, crit: 0.14, speed: 7.7 }; return HeroClasses.classStats(heroMuseId(cls), level); }

const HERO_META = Object.freeze({
  warrior: Object.freeze({ role: '전사', desc: '대검 · 높은 체력·방어력 · 뮤즈 hero_classes 잿빛 기사' }),
  mage: Object.freeze({ role: '원거리 마법', desc: '룬 지팡이 · 높은 마나·광역 마법 · 뮤즈 hero_classes 화염 마법사' }),
  rogue: Object.freeze({ role: '쌍단검', desc: '쌍단검 · 빠른 이동·높은 치명타 · 뮤즈 hero_classes 그림자 암살자' }),
  ranger: Object.freeze({ role: '궁수', desc: '장궁(bow) · 원거리 관통 사격·높은 치명타·이동속도 · 화살 투사체' }),
});
const HERO_ICON = Object.freeze({ warrior: '⚔', mage: '🔥', rogue: '🗡', ranger: '🏹' });

// 3D 엔진 슬롯 계약(1 spin · 2 cone · 3 dash · 4 buff)에 뮤즈 스킬을 바인딩한다.
// id/fx 는 엔진 계약이라 유지하고, 이름·마나·쿨다운·계수·사거리는 뮤즈 hero_classes.js 에서 읽는다.
const HERO_SKILL_BINDINGS = Object.freeze({
  warrior: Object.freeze([
    Object.freeze({ id: 'whirlwind', fx: 'spin', muse: 'knight_slash', en: 'ASH SLASH', hits: 3, radius: 3.1, color: 0xff7a1a, tags: Object.freeze(['attack', 'melee', 'aoe']), desc: '잿빛 베기 — 주위 적 3회 타격' }),
    Object.freeze({ id: 'smash', fx: 'cone', muse: 'knight_judgement', en: 'ASHEN JUDGEMENT', cone: 1.2, color: 0xff6a1a, tags: Object.freeze(['attack', 'melee', 'aoe']), desc: '전방 범위 잿빛 심판' }),
    Object.freeze({ id: 'charge', fx: 'dash', muse: 'knight_charge', en: 'ASHEN CHARGE', dist: 6.4, shield: 60, shieldTime: 4, color: 0x7fd0ff, tags: Object.freeze(['attack', 'melee']), desc: '전방 돌진 + 4초 보호막' }),
    Object.freeze({ id: 'roar', fx: 'buff', muse: 'knight_shield', en: 'ABYSSAL WARD', buff: 0.35, buffTime: 8, shield: 40, shieldTime: 6, color: 0xff3a1a, tags: Object.freeze(['buff']), desc: '8초간 공격력 +35% · 심연 방벽' }),
  ]),
  mage: Object.freeze([
    Object.freeze({ id: 'meteor', fx: 'meteor', muse: 'mage_meteor', en: 'ABYSSAL METEOR', radius: 3.6, color: 0xff5a1a, tags: Object.freeze(['spell', 'elemental', 'aoe']), desc: '전방 지점에 거대 운석 낙하 — 광역 폭발' }),
    Object.freeze({ id: 'chain', fx: 'spin', muse: 'mage_nova', en: 'ASH EMBER NOVA', hits: 3, radius: 4.2, color: 0x7fb8ff, tags: Object.freeze(['spell', 'elemental', 'aoe']), desc: '주위 적에게 잿불 폭발 3회' }),
    Object.freeze({ id: 'flamewave', fx: 'cone', muse: 'mage_firebolt', en: 'FLAME BOLT', cone: 1.25, color: 0xff9a3a, tags: Object.freeze(['spell', 'elemental', 'projectile']), desc: '전방 부채꼴 화염 화살' }),
    Object.freeze({ id: 'manashield', fx: 'buff', muse: 'mage_wall', en: 'FLAME WALL', buff: 0.2, buffTime: 6, shield: 80, shieldTime: 6, color: 0x6ab8ff, tags: Object.freeze(['spell', 'buff']), desc: '화염 장벽 — 6초 보호막 80 + 공격력 +20%' }),
  ]),
  rogue: Object.freeze([
    Object.freeze({ id: 'shadowflurry', fx: 'spin', muse: 'shadow_stab', en: 'SHADOW STAB', hits: 5, radius: 2.5, color: 0x9a6bff, tags: Object.freeze(['attack', 'melee']), desc: '그림자 찌르기 — 5연타' }),
    Object.freeze({ id: 'bladefan', fx: 'cone', muse: 'shadow_fan', en: 'SHADOW FAN', cone: 1.35, color: 0xc0d0ff, tags: Object.freeze(['attack', 'melee', 'aoe']), desc: '전방 넓은 부채꼴 단검 부채' }),
    Object.freeze({ id: 'shadowdash', fx: 'dash', muse: 'shadow_step', en: 'SHADOW STEP', dist: 8.2, shield: 25, shieldTime: 2, color: 0x9a6bff, tags: Object.freeze(['attack', 'melee']), desc: '긴 거리 그림자 걸음 — 경로 적 타격' }),
    Object.freeze({ id: 'mark', fx: 'buff', muse: 'shadow_execute', en: 'ABYSSAL EXECUTE', buff: 0.4, buffTime: 8, mark: true, color: 0xff5a5a, tags: Object.freeze(['buff']), desc: '8초간 공격력 +40% · 심연 처형 표식' }),
  ]),
  // Batch 3 — 4번째 직업 궁수(ranger) + 무기 타입 bow. 뮤즈 hero_classes에 없는 추가 직업이라 본체 자체 계약(스킬 id·fx 슬롯)을 쓴다.
  ranger: Object.freeze([
    Object.freeze({ id: 'multishot', fx: 'cone', local: true, en: 'ARROW FAN', name: '화살 부채', mp: 14, cd: 3.2, mult: 1.35, range: 7.6, cone: 0.62, color: 0x8fe06a, weaponType: 'bow', tags: Object.freeze(['attack', 'ranged', 'aoe']), desc: '전방 부채꼴로 화살 5발을 쏟아낸다' }),
    Object.freeze({ id: 'pierce_shot', fx: 'shot', local: true, en: 'PIERCE SHOT', name: '관통 화살', mp: 20, cd: 5.5, mult: 2.3, range: 11.5, color: 0xa8f07a, weaponType: 'bow', tags: Object.freeze(['attack', 'ranged', 'pierce']), desc: '일직선의 적을 꿰뚫는 강력한 화살' }),
    Object.freeze({ id: 'evade', fx: 'dash', local: true, en: 'WIND STEP', name: '바람 걸음', mp: 14, cd: 7, mult: 1.05, dist: 7.4, shield: 30, shieldTime: 3, color: 0x9fe8c8, weaponType: 'bow', tags: Object.freeze(['attack', 'ranged']), desc: '전방으로 빠르게 벗어나며 화살을 쏜다' }),
    Object.freeze({ id: 'hawk_eye', fx: 'buff', local: true, en: 'HAWK EYE', name: '매의 눈', mp: 18, cd: 11, buff: 0.4, buffTime: 8, mark: true, color: 0x8fe06a, weaponType: 'bow', tags: Object.freeze(['buff']), desc: '8초간 공격력 +40% · 적 약점 표식' }),
  ]),
});

// 본체 PLAYER_BASE 위에 얹는 클래스 차이값 — 뮤즈 classStats(1레벨)에서 파생한다(전사 기준).
// hp/mp/atk/def 는 0.5배, 치명타는 원값 차이, 이동 속도는 0.14배(본체 3D 이동 균형).
function heroDelta(bodyId) {
  if (bodyId === 'ranger') return { hp: -6, mp: 6, atk: 2, def: -1, crit: 0.045, speed: 0.35 };
  const base = HeroClasses.classStats(HERO_CLASS_MUSE_ID[bodyId], 1);
  const ref = HeroClasses.classStats(HERO_CLASS_MUSE_ID.warrior, 1);
  const half = (k) => Math.round((base[k] - ref[k]) * 0.5 * 100) / 100;
  return {
    hp: half('hp'), mp: half('mp'), atk: half('atk'), def: half('def'),
    crit: Math.round((base.crit - ref.crit) * 1000) / 1000,
    speed: Math.round((base.speed - ref.speed) * 0.14 * 100) / 100,
  };
}
function buildHeroClass(bodyId) {
  const d = heroDelta(bodyId);
  if (bodyId === 'ranger') {
    return Object.freeze({
      id: 'ranger', museId: 'ranger', name: '궁수', role: HERO_META.ranger.role, icon: HERO_ICON.ranger, desc: HERO_META.ranger.desc,
      ...d, weaponType: 'bow', base: { hp: 120, mp: 96, atk: 18, def: 3, crit: 0.14, speed: 7.7 },
      growth: { hp: 14, mp: 6, atk: 1.5, def: 0.8 }, traits: ['ranged', 'bow'],
      titles: ['잿빛 추적자', '바람의 궁수', '심연의 명사수'], lines: ['바람이 소금 냄새를 실어온다. 활시위를 당겨.', '그림자보다 화살이 빠르다.'],
    });
  }
  const muse = HeroClasses.getHeroClass(HERO_CLASS_MUSE_ID[bodyId]);
  return Object.freeze({
    id: bodyId, museId: muse.id, name: muse.name, role: HERO_META[bodyId].role, icon: HERO_ICON[bodyId], desc: HERO_META[bodyId].desc,
    ...d, base: muse.base, growth: muse.growth, traits: muse.traits, titles: muse.titles, lines: muse.lines,
  });
}
export const HERO_CLASS_ORDER = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const HERO_CLASSES = Object.freeze(Object.fromEntries(HERO_CLASS_ORDER.map((id) => [id, buildHeroClass(id)])));
export function heroClassOf(state) {
  const h = state && state.rpg && state.rpg.heroClass;
  return HERO_CLASSES[h] ? h : 'warrior';
}
/** 주인공 성별 — state.rpg.heroGender('M'|'F'), 기본 남성 'M'(구세이브 안전). */
export function heroGenderOf(state) {
  const g = state && state.rpg && state.rpg.heroGender;
  return g === 'F' ? 'F' : 'M';
}
const HERO_SKILL_KEY = Object.freeze({ 1: 'Digit1', 2: 'Digit2', 3: 'Digit3', 4: 'Digit4' });
function buildClassSkills(bodyId) {
  return Object.freeze(HERO_SKILL_BINDINGS[bodyId].map((b, i) => {
    if (b.local) {
      return Object.freeze({
        ...b, museId: 'ranger', museKind: b.fx,
        slot: i + 1, key: HERO_SKILL_KEY[i + 1], keyLabel: String(i + 1),
      });
    }
    const m = HeroClasses.getSkill(HERO_CLASS_MUSE_ID[bodyId], b.muse);
    if (!m) return null;
    return Object.freeze({
      ...b, museId: m.id, museKind: m.kind,
      slot: i + 1, key: HERO_SKILL_KEY[i + 1], keyLabel: String(i + 1),
      name: m.name, mp: m.mana, cd: m.cooldown,
      ...(b.fx === 'buff' ? {} : { mult: m.coef }),
      ...(m.range ? { range: Math.max(m.range, b.fx === 'cone' ? 3.8 : 0) } : {}),
    });
  }).filter(Boolean));
}
export const CLASS_SKILLS = Object.freeze(Object.fromEntries(HERO_CLASS_ORDER.map((id) => [id, buildClassSkills(id)])));
export function classSkills(cls) { return CLASS_SKILLS[HERO_CLASSES[cls] ? cls : 'warrior']; }
export function classSkillBars(cls) { return [DUNGEON_SKILLS[0], ...classSkills(cls), DUNGEON_SKILLS[5]]; }
export const SKILL_BY_ID = new Map([...DUNGEON_SKILLS, MANA_POTION].map((s) => [s.id, s]));
for (const cls of Object.keys(CLASS_SKILLS)) for (const sk of CLASS_SKILLS[cls]) SKILL_BY_ID.set(sk.id, sk);
export const POTION_CHARGES = 4; // 물약 최대 충전(적 처치 시 POE식으로 자동 재충전)

export function createRuntime(stats) {
  return {
    hp: stats.maxHp, maxHp: stats.maxHp, mp: stats.maxMp, maxMp: stats.maxMp,
    cds: {}, buffUntil: 0, shield: 0, shieldUntil: 0,
    potions: { hp: POTION_CHARGES, mp: POTION_CHARGES },
    stats,
  };
}

export function refreshRuntimeStats(rt, stats) {
  const hpFrac = rt.maxHp ? rt.hp / rt.maxHp : 1;
  const mpFrac = rt.maxMp ? rt.mp / rt.maxMp : 1;
  rt.maxHp = stats.maxHp; rt.maxMp = stats.maxMp;
  rt.hp = Math.max(1, Math.min(stats.maxHp, Math.round(hpFrac * stats.maxHp)));
  rt.mp = Math.max(0, Math.min(stats.maxMp, Math.round(mpFrac * stats.maxMp)));
  rt.stats = stats;
  return rt;
}

/** 스킬 시전 가능 판정(순수). rt: createRuntime() 결과. now: 초 단위 시간. */
export function canCast(rt, skillId, now = 0) {
  const sk = SKILL_BY_ID.get(skillId);
  if (!sk) return { ok: false, reason: 'unknown' };
  if (num(rt.cds[skillId]) > now + 1e-6) return { ok: false, reason: 'cooldown', left: Math.round((rt.cds[skillId] - now) * 10) / 10 };
  if (sk.mp > 0 && rt.mp < sk.mp) return { ok: false, reason: 'mana' };
  if (sk.id === 'potion_hp' && rt.potions.hp <= 0) return { ok: false, reason: 'empty' };
  if (sk.id === 'potion_mp' && rt.potions.mp <= 0) return { ok: false, reason: 'empty' };
  if (sk.id === 'potion_hp' && rt.hp >= rt.maxHp) return { ok: false, reason: 'full' };
  if (sk.id === 'potion_mp' && rt.mp >= rt.maxMp) return { ok: false, reason: 'full' };
  return { ok: true, reason: null, skill: sk };
}

/** 스킬 시전 적용(입력 불변 — 새 runtime 반환). 성공 시 { ok, runtime, skill, effect }. */
export function castSkill(input, skillId, now = 0) {
  const chk = canCast(input, skillId, now);
  if (!chk.ok) return { ok: false, reason: chk.reason, runtime: input };
  const sk = chk.skill;
  const rt = { ...input, cds: { ...input.cds }, potions: { ...input.potions } };
  rt.cds[skillId] = now + sk.cd;
  if (sk.mp > 0) rt.mp = Math.max(0, rt.mp - sk.mp);
  if (sk.id === 'potion_hp') { rt.potions.hp -= 1; rt.hp = Math.min(rt.maxHp, Math.round(rt.hp + rt.maxHp * sk.heal)); }
  else if (sk.id === 'potion_mp') { rt.potions.mp -= 1; rt.mp = Math.min(rt.maxMp, Math.round(rt.mp + rt.maxMp * sk.restore)); }
  else {
    // 직업 공통 — 버프(공격력 상승) · 보호막은 스킬 정의의 buff/shield 값으로 결정된다.
    if (num(sk.buff) > 0) rt.buffUntil = now + num(sk.buffTime, 8);
    if (num(sk.shield) > 0) { rt.shield = sk.shield; rt.shieldUntil = now + num(sk.shieldTime, 4); }
  }
  return { ok: true, runtime: rt, skill: sk };
}

export function attackBuff(rt, now) {
  if (num(rt.buffUntil) <= now) return 1;
  const cls = rt.stats && rt.stats.heroClass ? rt.stats.heroClass : 'warrior';
  const sk = (CLASS_SKILLS[cls] || CLASS_SKILLS.warrior).find((x) => x.buff);
  return 1 + num(sk && sk.buff, 0.35);
}

/** 피해 산출 — 치명타 포함, rng 결정론. */
export function rollDamage(rng, atk, def, { crit = 0, critMult = 1.75, mult = 1, variance = 0.1 } = {}) {
  const v = 1 - variance + rngValue(rng) * variance * 2;
  const isCrit = rngValue(rng) < crit;
  let dmg = Math.max(atk * mult * v - def * 0.4, atk * mult * 0.25);
  if (isCrit) dmg *= critMult;
  return { dmg: Math.max(1, Math.round(dmg)), crit: isCrit };
}

/** 플레이어가 받는 피해 — 방어력·보호막 반영. */
export function incomingDamage(raw, rt, def = 0) {
  let dmg = Math.max(1, Math.round(raw - def * 0.5));
  if (rt && num(rt.shield) > 0 && num(rt.shieldUntil) > 0) {
    const absorbed = Math.min(rt.shield, dmg);
    rt.shield -= absorbed;
    dmg -= absorbed;
  }
  return dmg;
}

/* ── 적 5종 ───────────────────────────────────────────────
   사용자 피드백(2026-12-20) — "몹들이 금방 죽더라": 체력 위주로 약 2배 상향(공격력 dmg 는 유지). */
export const ENEMIES = Object.freeze({
  skeleton_warrior: Object.freeze({ type: 'skeleton_warrior', en: 'SKELETON WARRIOR', ko: '스켈레톤 전사', lvl: 12, hp: 90, dmg: 9, speed: 2.7, range: 1.9, atkCd: 1.45, xp: 12, radius: 0.55, drop: 'skeleton', ranged: false, elite: false, boss: false }),
  skeleton_archer: Object.freeze({ type: 'skeleton_archer', en: 'SKELETON ARCHER', ko: '스켈레톤 궁수', lvl: 12, hp: 66, dmg: 7, speed: 2.3, range: 9, keepDist: 6, atkCd: 2.1, xp: 12, radius: 0.5, drop: 'skeleton', ranged: true, elite: false, boss: false }),
  skeleton_champion: Object.freeze({ type: 'skeleton_champion', en: 'SKELETON CHAMPION', ko: '스켈레톤 챔피언', lvl: 24, hp: 280, dmg: 17, speed: 2.35, range: 2.6, atkCd: 1.8, xp: 35, radius: 0.8, drop: 'champion', ranged: false, elite: true, boss: false }),
  corrupted_demon: Object.freeze({ type: 'corrupted_demon', en: 'CORRUPTED DEMON', ko: '타락한 악마', lvl: 20, hp: 170, dmg: 14, speed: 3.3, range: 2.2, atkCd: 1.35, xp: 24, radius: 0.65, drop: 'demon', ranged: false, elite: false, boss: false }),
  azgorath: Object.freeze({ type: 'azgorath', en: 'AZGORATH, LORD OF THE BURNING ABYSS', ko: '불타는 심연의 군주 아즈고라스', lvl: 60, hp: 2500, dmg: 26, speed: 2.2, range: 4.8, atkCd: 2.3, xp: 220, radius: 1.9, drop: 'boss', ranged: false, elite: true, boss: true }),
});
export const ENEMY_ORDER = Object.freeze(['skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath']);

/* ── 3층 던전 — 경계·장애물·스폰·포탈 (3D·미니맵·QA가 같은 표를 본다) ──
   사용자 승인 개편(2026-12-20) — 던전을 "구역별 전투가 이어지는" 길이로 확장:
   1층 18마리 · 2층 24마리 · 3층 보스+호위 10마리. bounds 도 함께 넓히고, 적 스탯이 아니라 숫자·구간 밀도로 길이를 늘렸다. */
export const FLOORS = Object.freeze([
  Object.freeze({
    floor: 1, id: 'crypt', name: '고딕 지하묘지', en: 'GOTHIC CRYPT', sub: '잊힌 성자의 묘역', theme: 'crypt', clearOn: 'all', isBoss: false,
    // ?v=89 — 18×14 → 26×19 확장: 입구 안전존(반경 6.5) · 초입 → 중반 분대 → 안쪽/제단 정예 구역 분산.
    bounds: Object.freeze({ x: 26, z: 19 }), playerStart: Object.freeze({ x: 0, z: 15.5 }), portal: Object.freeze({ x: 0, z: -16.8 }),
    obstacles: Object.freeze([
      Object.freeze({ x: -13, z: -6, r: 1.0 }), Object.freeze({ x: 13, z: -6, r: 1.0 }),
      Object.freeze({ x: -13, z: 5, r: 1.0 }), Object.freeze({ x: 13, z: 5, r: 1.0 }),
      Object.freeze({ x: -22, z: 1, r: 0.9 }), Object.freeze({ x: 22, z: 1, r: 0.9 }),
    ]),
    // 18마리 — 구역 A 초입 4(전사 3·궁수 1) → 구역 B 중반 분대 8(전사 7·궁수 1) → 구역 C 안쪽 제단 정예 6(전사 2·궁수 2·챔피언 2)
    spawns: Object.freeze([
      Object.freeze({ type: 'skeleton_warrior', x: -5.8, z: 7.2 }), Object.freeze({ type: 'skeleton_warrior', x: 6.0, z: 6.8 }),
      Object.freeze({ type: 'skeleton_warrior', x: -11.5, z: 8.4 }), Object.freeze({ type: 'skeleton_archer', x: 12.5, z: 7.9 }),
      Object.freeze({ type: 'skeleton_warrior', x: -7.0, z: 2.4 }), Object.freeze({ type: 'skeleton_warrior', x: 7.2, z: 2.0 }),
      Object.freeze({ type: 'skeleton_warrior', x: -15.0, z: 2.6 }), Object.freeze({ type: 'skeleton_warrior', x: 15.0, z: 1.6 }),
      Object.freeze({ type: 'skeleton_archer', x: -10.0, z: -0.8 }), Object.freeze({ type: 'skeleton_warrior', x: 0.5, z: -1.5 }),
      Object.freeze({ type: 'skeleton_warrior', x: -5.0, z: -4.5 }), Object.freeze({ type: 'skeleton_warrior', x: 5.2, z: -4.8 }),
      Object.freeze({ type: 'skeleton_warrior', x: -14.5, z: -8.4 }), Object.freeze({ type: 'skeleton_warrior', x: 14.5, z: -8.2 }),
      Object.freeze({ type: 'skeleton_archer', x: 9.8, z: -11.4 }), Object.freeze({ type: 'skeleton_archer', x: 18.0, z: -5.0 }),
      Object.freeze({ type: 'skeleton_champion', x: -7.5, z: -12.6 }), Object.freeze({ type: 'skeleton_champion', x: 7.5, z: -12.6 }),
    ]),
  }),
  Object.freeze({
    floor: 2, id: 'corridor', name: '피의 회랑', en: 'HALL OF BLOOD', sub: '붉은 성찬의 복도', theme: 'corridor', clearOn: 'all', isBoss: false,
    // ?v=89 — 22×9.5 → 32×14 확장: 넓어진 서쪽·중앙·동쪽 3구역에 8마리씩 분산.
    bounds: Object.freeze({ x: 32, z: 14 }), playerStart: Object.freeze({ x: 0, z: 10.2 }), portal: Object.freeze({ x: 0, z: -11.8 }),
    obstacles: Object.freeze([
      Object.freeze({ x: -16, z: -6.5, r: 0.9 }), Object.freeze({ x: -16, z: 6.5, r: 0.9 }),
      Object.freeze({ x: 16, z: -6.5, r: 0.9 }), Object.freeze({ x: 16, z: 6.5, r: 0.9 }),
      Object.freeze({ x: -26, z: 0, r: 0.9 }), Object.freeze({ x: 26, z: 0, r: 0.9 }),
    ]),
    // 24마리 — 서쪽 8(전사 3·궁수 2·악마 2·챔피언 1) · 중앙 8(전사 4·궁수 1·악마 3) · 동쪽 8(전사 3·궁수 2·악마 2·챔피언 1)
    // 입구 안전존(playerStart 반경 6.5)은 비워 두고, 중앙 첫 분대도 z≤3(시작점 7.8m 밖)부터 배치.
    spawns: Object.freeze([
      // 서쪽 구역
      Object.freeze({ type: 'skeleton_warrior', x: -11.5, z: 2.0 }), Object.freeze({ type: 'skeleton_warrior', x: -19.5, z: 6.8 }),
      Object.freeze({ type: 'skeleton_warrior', x: -19.0, z: -6.5 }), Object.freeze({ type: 'skeleton_archer', x: -25.5, z: 2.2 }),
      Object.freeze({ type: 'skeleton_archer', x: -16.5, z: -10.2 }), Object.freeze({ type: 'corrupted_demon', x: -14.0, z: -3.0 }),
      Object.freeze({ type: 'corrupted_demon', x: -27.0, z: -4.0 }), Object.freeze({ type: 'skeleton_champion', x: -26.5, z: 9.8 }),
      // 중앙 구역
      Object.freeze({ type: 'skeleton_warrior', x: -3.0, z: 3.0 }), Object.freeze({ type: 'skeleton_warrior', x: 4.0, z: 2.6 }),
      Object.freeze({ type: 'skeleton_warrior', x: -6.0, z: -2.5 }), Object.freeze({ type: 'skeleton_warrior', x: 6.5, z: -4.0 }),
      Object.freeze({ type: 'skeleton_archer', x: 1.0, z: -6.0 }), Object.freeze({ type: 'corrupted_demon', x: 0.0, z: 0.2 }),
      Object.freeze({ type: 'corrupted_demon', x: 8.5, z: 1.0 }), Object.freeze({ type: 'corrupted_demon', x: -8.6, z: -7.2 }),
      // 동쪽 구역
      Object.freeze({ type: 'skeleton_warrior', x: 11.5, z: 2.0 }), Object.freeze({ type: 'skeleton_warrior', x: 19.5, z: 6.8 }),
      Object.freeze({ type: 'skeleton_warrior', x: 19.0, z: -6.5 }), Object.freeze({ type: 'skeleton_archer', x: 25.5, z: 2.2 }),
      Object.freeze({ type: 'skeleton_archer', x: 16.5, z: -10.2 }), Object.freeze({ type: 'corrupted_demon', x: 14.0, z: -3.0 }),
      Object.freeze({ type: 'corrupted_demon', x: 27.0, z: -4.0 }), Object.freeze({ type: 'skeleton_champion', x: 26.5, z: 9.8 }),
    ]),
  }),
  Object.freeze({
    floor: 3, id: 'abyss', name: '불타는 심연 제단', en: 'ALTAR OF THE BURNING ABYSS', sub: '아즈고라스의 옥좌', theme: 'abyss', clearOn: 'azgorath', isBoss: true,
    // ?v=89 — 17.5×15 → 26×21 확장: 넓은 제단 홀, 입구 안전존 뒤 초입 호위 → 안쪽 보스 전 정예.
    bounds: Object.freeze({ x: 26, z: 21 }), playerStart: Object.freeze({ x: 0, z: 16.8 }), portal: null,
    obstacles: Object.freeze([
      Object.freeze({ x: -16, z: -13, r: 1.1 }), Object.freeze({ x: 16, z: -13, r: 1.1 }),
      Object.freeze({ x: -16, z: 9, r: 1.1 }), Object.freeze({ x: 16, z: 9, r: 1.1 }),
      Object.freeze({ x: -23, z: 0, r: 1.0 }), Object.freeze({ x: 23, z: 0, r: 1.0 }),
    ]),
    // 보스 아즈고라스 + 호위 10마리(전사 4·궁수 3·악마 2·챔피언 1)
    // 초입 2전사(±8, 6) → 중반 2전사(±12.5, 1.5) → 안쪽 정예(궁수 3·악마 2·챔피언 1) → 옥좌 보스(0, -11.5).
    spawns: Object.freeze([
      Object.freeze({ type: 'azgorath', x: 0, z: -11.5 }),
      Object.freeze({ type: 'skeleton_warrior', x: -8.0, z: 6.0 }), Object.freeze({ type: 'skeleton_warrior', x: 8.0, z: 6.0 }),
      Object.freeze({ type: 'skeleton_warrior', x: -12.5, z: 1.5 }), Object.freeze({ type: 'skeleton_warrior', x: 12.5, z: 1.5 }),
      Object.freeze({ type: 'skeleton_archer', x: -9.5, z: -3.5 }), Object.freeze({ type: 'skeleton_archer', x: 9.5, z: -3.5 }),
      Object.freeze({ type: 'skeleton_archer', x: 0, z: -4.5 }),
      Object.freeze({ type: 'corrupted_demon', x: -14.0, z: -5.0 }), Object.freeze({ type: 'corrupted_demon', x: 14.0, z: -5.0 }),
      Object.freeze({ type: 'skeleton_champion', x: 6.5, z: -8.5 }),
    ]),
  }),
]);

export function floorConfig(floor) {
  const n = Math.floor(num(floor, 1));
  if (n === 0) return VILLAGE;
  return FLOORS[clamp(n, 1, FLOORS.length) - 1];
}

/* ── Batch 5 — 야외 사냥 필드 3종(Act I 피의 황야 · Act II~III 저주받은 숲 · Act IV 지옥 성채 황무지) ──
   거점 마을 성문(town_field_gates)으로 진입한다. 전투·드롭·처치 원장은 기존 층 규칙을 그대로 쓰고,
   렌더만 field_biomes.js 3D 바이옴(applyTo/animate)으로 갈아 끼운다. */
export const FIELDS = Object.freeze([
  Object.freeze({
    floor: 1, act: 0, id: 'field_moor', name: '피의 황야', en: 'BLOOD MOOR', sub: 'ACT I · 야외 사냥 필드', theme: 'field', fieldBiome: 0, isField: true, isBoss: false, clearOn: 'all',
    // ?v=89 — 15×11.5 → 20×15 확장 + 입구 안전존(반경 6.5) 확보 · 초입→중반→안쪽 분산.
    bounds: Object.freeze({ x: 20, z: 15 }), playerStart: Object.freeze({ x: 0, z: 11 }), portal: Object.freeze({ x: 0, z: -13 }),
    obstacles: Object.freeze([Object.freeze({ x: -12, z: -5, r: 0.95 }), Object.freeze({ x: 12, z: -5, r: 0.95 }), Object.freeze({ x: -11, z: 5, r: 0.95 }), Object.freeze({ x: 11, z: 5, r: 0.95 })]),
    // 14마리 — 전사 9 · 궁수 5
    spawns: Object.freeze([
      Object.freeze({ type: 'skeleton_warrior', x: -9.5, z: 4.0 }), Object.freeze({ type: 'skeleton_warrior', x: 9.5, z: 4.0 }),
      Object.freeze({ type: 'skeleton_warrior', x: -12.0, z: -1.5 }), Object.freeze({ type: 'skeleton_warrior', x: 12.0, z: -1.5 }),
      Object.freeze({ type: 'skeleton_warrior', x: 0, z: -3.0 }), Object.freeze({ type: 'skeleton_warrior', x: -6.0, z: -8.0 }),
      Object.freeze({ type: 'skeleton_warrior', x: 6.0, z: -8.0 }), Object.freeze({ type: 'skeleton_warrior', x: -15.5, z: 8.0 }),
      Object.freeze({ type: 'skeleton_warrior', x: 15.5, z: 8.0 }),
      Object.freeze({ type: 'skeleton_archer', x: -16.0, z: -8.5 }), Object.freeze({ type: 'skeleton_archer', x: 16.0, z: -8.5 }),
      Object.freeze({ type: 'skeleton_archer', x: 0, z: -10.0 }), Object.freeze({ type: 'skeleton_archer', x: -5.0, z: -12.0 }),
      Object.freeze({ type: 'skeleton_archer', x: 5.0, z: -12.0 }),
    ]),
  }),
  Object.freeze({
    floor: 2, act: 1, id: 'field_forest', name: '저주받은 숲', en: 'CURSED FOREST', sub: 'ACT II~III · 야외 사냥 필드', theme: 'field', fieldBiome: 1, isField: true, isBoss: false, clearOn: 'all',
    bounds: Object.freeze({ x: 20, z: 15 }), playerStart: Object.freeze({ x: 0, z: 11 }), portal: Object.freeze({ x: 0, z: -13 }),
    obstacles: Object.freeze([Object.freeze({ x: -13, z: -5, r: 0.95 }), Object.freeze({ x: 13, z: -5, r: 0.95 }), Object.freeze({ x: -12, z: 4.5, r: 0.95 }), Object.freeze({ x: 12, z: 4.5, r: 0.95 })]),
    // 16마리 — 전사 8 · 궁수 5 · 악마 3
    spawns: Object.freeze([
      Object.freeze({ type: 'skeleton_warrior', x: -9.0, z: 3.0 }), Object.freeze({ type: 'skeleton_warrior', x: 9.0, z: 3.0 }),
      Object.freeze({ type: 'skeleton_warrior', x: -13.5, z: 8.5 }), Object.freeze({ type: 'skeleton_warrior', x: 13.5, z: 8.5 }),
      Object.freeze({ type: 'skeleton_warrior', x: 0, z: 2.0 }), Object.freeze({ type: 'skeleton_warrior', x: -6.5, z: -5.0 }),
      Object.freeze({ type: 'skeleton_warrior', x: 6.5, z: -5.0 }), Object.freeze({ type: 'skeleton_warrior', x: 16.5, z: -0.5 }),
      Object.freeze({ type: 'skeleton_archer', x: -16.5, z: -7.0 }), Object.freeze({ type: 'skeleton_archer', x: 16.5, z: -7.5 }),
      Object.freeze({ type: 'skeleton_archer', x: 0, z: -8.0 }), Object.freeze({ type: 'skeleton_archer', x: -7.0, z: -11.0 }),
      Object.freeze({ type: 'skeleton_archer', x: 7.0, z: -11.0 }),
      Object.freeze({ type: 'corrupted_demon', x: -8.0, z: 0.5 }), Object.freeze({ type: 'corrupted_demon', x: 8.0, z: 0.5 }),
      Object.freeze({ type: 'corrupted_demon', x: 0, z: -3.0 }),
    ]),
  }),
  Object.freeze({
    floor: 3, act: 2, id: 'field_wastes', name: '지옥 성채 황무지', en: 'INFERNAL WASTES', sub: 'ACT IV · 야외 사냥 필드', theme: 'field', fieldBiome: 2, isField: true, isBoss: false, clearOn: 'all',
    bounds: Object.freeze({ x: 20, z: 15 }), playerStart: Object.freeze({ x: 0, z: 11 }), portal: Object.freeze({ x: 0, z: -13 }),
    obstacles: Object.freeze([Object.freeze({ x: -13, z: -5, r: 1.0 }), Object.freeze({ x: 13, z: -5, r: 1.0 }), Object.freeze({ x: -12, z: 5, r: 1.0 }), Object.freeze({ x: 12, z: 5, r: 1.0 })]),
    // 18마리 — 악마 7 · 챔피언 4 · 궁수 7
    spawns: Object.freeze([
      Object.freeze({ type: 'skeleton_archer', x: -9.5, z: 3.5 }), Object.freeze({ type: 'skeleton_archer', x: 9.5, z: 3.5 }),
      Object.freeze({ type: 'skeleton_archer', x: -14.0, z: -3.0 }), Object.freeze({ type: 'skeleton_archer', x: 14.0, z: -3.0 }),
      Object.freeze({ type: 'skeleton_archer', x: 0, z: -2.0 }), Object.freeze({ type: 'skeleton_archer', x: -6.0, z: -11.5 }),
      Object.freeze({ type: 'skeleton_archer', x: 6.0, z: -11.5 }),
      Object.freeze({ type: 'corrupted_demon', x: -16.0, z: 8.0 }), Object.freeze({ type: 'corrupted_demon', x: 16.0, z: 8.0 }),
      Object.freeze({ type: 'corrupted_demon', x: -3.5, z: -6.5 }), Object.freeze({ type: 'corrupted_demon', x: 3.5, z: -6.5 }),
      Object.freeze({ type: 'corrupted_demon', x: -12.0, z: -9.5 }), Object.freeze({ type: 'corrupted_demon', x: 12.0, z: -9.5 }),
      Object.freeze({ type: 'corrupted_demon', x: 0, z: -8.0 }),
      Object.freeze({ type: 'skeleton_champion', x: -17.0, z: 1.0 }), Object.freeze({ type: 'skeleton_champion', x: 17.0, z: 1.0 }),
      Object.freeze({ type: 'skeleton_champion', x: -7.5, z: 7.5 }), Object.freeze({ type: 'skeleton_champion', x: 7.5, z: 7.5 }),
    ]),
  }),
]);

export function fieldConfig(act) {
  const n = Math.floor(num(act, 0));
  return FIELDS[clamp(n, 0, FIELDS.length - 1)];
}

/** 현재 원정의 무대 설정 — field(야외 필드)면 필드 설정, 아니면 층 설정. */
export function runConfig(run) {
  if (run && run.field != null && Number.isFinite(Number(run.field))) return fieldConfig(run.field);
  return floorConfig(run ? run.floor : 1);
}
/** 원정 기준 처치 목표 수(야외 필드는 필드 스폰 기준). */
export function clearTargetForRun(run) {
  if (run && run.field != null && Number.isFinite(Number(run.field))) {
    const c = fieldConfig(run.field);
    return c.clearOn === 'azgorath' ? 1 : c.spawns.filter((s) => ENEMIES[s.type] && !ENEMIES[s.type].boss).length;
  }
  return floorClearTarget(run ? run.floor : 1);
}

/* ── 아르덴 성 거점 마을(floor 0) — 트리스트럼/로그 캠프식 3D 허브 ─────
   걸어 다가가거나 라벨을 클릭해 상호작용한다. ── */
export const VILLAGE_FACILITIES = Object.freeze([
  // v4.5 — 큰 실사 마을(성역 ±27×±21 · 고대 석판 광장 타원 ≈36×28m · 중심 초코 여신 성소(0,0)) 기준 재배치.
  //   모든 시설 id(forge/alchemist/merchant/board/campfire/merc/portal/arena/stash/cube/appraise/gate) 계약 유지.
  Object.freeze({ id: 'forge', name: '대장간', sub: '장비 · 분해', icon: '🔨', x: -10.8, z: -5.9, r: 1.5, hint: '장비 가방 · 장착 · 분해' }),
  Object.freeze({ id: 'alchemist', name: '연금술사', sub: '물약 노점', icon: '⚗', x: 9.0, z: 4.2, r: 1.3, hint: '물약 보충 · 전투 영약' }),
  Object.freeze({ id: 'merchant', name: '길드 보급소', sub: '길드 원정 · 보급', icon: '⚖', x: 11.2, z: 9.0, r: 1.7, hint: '길드 원정 지도 · 아즈고라스 토벌' }),
  Object.freeze({ id: 'board', name: '길드 의뢰 게시판', sub: '현상수배 · 유적 · 호위', icon: '📜', x: -13.2, z: 11.2, r: 1.2, hint: '길드 의뢰 수락 · 보상 정산' }),
  Object.freeze({ id: 'campfire', name: '모닥불 & 여관', sub: '휴식 · 동료 대화', icon: '🔥', x: -10.6, z: 5.6, r: 1.6, hint: '파티 회복 · 동료들의 조언' }),
  Object.freeze({ id: 'merc', name: '용병 길드', sub: '선술집 · 동료 영입', icon: '🛡', x: 8.0, z: -5.4, r: 1.5, hint: '용병 영입 · 동행 편성 (최대 3인)' }),
  Object.freeze({ id: 'portal', name: '심연의 규열 포탈', sub: '지하묘지 · 피의 회랑 · 보스 레이드', icon: '🌀', x: 19.5, z: 0.8, r: 2.0, hint: '1·2·3층 심연으로 진입 · 타운 포탈 복귀' }),
  // Batch 4 — 정본 4차 거점 신규 시설(투기장 · 마을 창고 · 호라드릭 큐브 · 유물 감정소)
  Object.freeze({ id: 'arena', name: '투기장', sub: '3:3 라이벌 결투', icon: '⚔', x: 7.5, z: -16.5, r: 1.5, hint: '투기장 — ELO 등급 · 연승 · 명예훈장' }),
  Object.freeze({ id: 'stash', name: '마을 창고', sub: '전설 장비 보관', icon: '🧰', x: 16.0, z: -16.8, r: 1.4, hint: '마을 창고 상자 — 전설 장비 보관·인출' }),
  Object.freeze({ id: 'cube', name: '호라드릭 큐브', sub: '룬 · 보석 · 물약 조합', icon: '🧊', x: 19.0, z: 10.2, r: 1.4, hint: '호라드릭 큐브 — 3→1 조합' }),
  Object.freeze({ id: 'appraise', name: '유물 감정소', sub: '미확인 유물 감정', icon: '🔍', x: -17.2, z: 13.0, r: 1.4, hint: '유물 감정 — 등급·축복 또는 저주' }),
  // Batch 5 — 잿빛 성문 & 웨이포인트: 야외 사냥 필드(3바이옴)로 출정(서쪽)
  Object.freeze({ id: 'gate', name: '잿빛 성문', sub: '야외 사냥 필드 · 웨이포인트', icon: '⛩', x: -22.0, z: 0.8, r: 2.0, hint: '성문 — 야외 사냥 필드(피의 황야 · 저주받은 숲 · 지옥 성채 황무지)로 출정' }),
]);

export const VILLAGE = Object.freeze({
  floor: 0, id: 'village', name: '아르덴 성 거점', en: 'ARDEN SAFEHAVEN', sub: '잿빛 길드의 캠프', theme: 'village', clearOn: 'none', isBoss: false, isVillage: true,
  bounds: Object.freeze({ x: 27.0, z: 21.0 }), playerStart: Object.freeze({ x: 0, z: 12.3 }), portal: null,
  obstacles: Object.freeze([
    Object.freeze({ x: 0, z: 0, r: 3.3 }), // 초코 여신 성소 단상
    Object.freeze({ x: -8.0, z: 1.4, r: 1.15 }), // 중세 돌 우물 (v4.9 뉴 트리스트람: -6.2,2.8 → -8.0,1.4)
    Object.freeze({ x: -12.5, z: -8.2, r: 3.6 }), // 대장간 건물 (v4.9 w7.2×d4.8에 맞춰 r 4.0 → 3.6)
    Object.freeze({ x: 14.08, z: -7.74, r: 3.24 }), // 주점/여관 동쪽 (v4.9 w9.4×d6.8: 중심·반지름 ×0.9)
    Object.freeze({ x: 11.92, z: -10.26, r: 3.24 }), // 주점/여관 서쪽
    Object.freeze({ x: -8.4, z: -17.6, r: 3.4 }), // 민가 A (v4.9 w6.0×d4.6)
    Object.freeze({ x: -24.8, z: -17.9, r: 3.2 }), // 민가 B (v4.9 w5.4×d4.4)
    Object.freeze({ x: 23.4, z: -14.2, r: 3.2 }), // 민가 C (v4.9 w5.4×d4.4)
    Object.freeze({ x: -23.4, z: 16.8, r: 3.5 }), // 민가 D (v4.9 w6.0×d4.6)
    Object.freeze({ x: -11.6, z: 18.8, r: 3.3 }), // 민가 E (v4.9 w5.8×d4.4)
    Object.freeze({ x: 24.4, z: 8.2, r: 3.2 }), // 민가 F (v4.9 w5.4×d4.4)
    Object.freeze({ x: 19.5, z: 0.8, r: 1.6 }), // 심연 규열 포탈(동쪽 석조 아치)
    Object.freeze({ x: 7.5, z: -16.5, r: 1.2 }), // 투기장
    Object.freeze({ x: 16.0, z: -16.8, r: 1.2 }), // 마을 창고
    Object.freeze({ x: 19.0, z: 10.2, r: 1.0 }), // 호라드릭 큐브
    Object.freeze({ x: -17.2, z: 13.0, r: 1.1 }), // 유물 감정소
    Object.freeze({ x: 11.2, z: 9.2, r: 1.2 }), // 보급 마차
    Object.freeze({ x: -13.2, z: 11.2, r: 0.6 }), // 의뢰 게시판
    // v95 — 5구역 마을 리모델링 고정 구조물(충돌 호환: 기존 18개 그대로 + 새 구역 구조물만 추가)
    Object.freeze({ x: 2.8, z: 3.4, r: 1.35 }), // 중앙 등불 기념비
    Object.freeze({ x: -25.3, z: -3.1, r: 1.3 }), // 성문 감시탑 — 남
    Object.freeze({ x: -25.3, z: 4.7, r: 1.3 }), // 성문 감시탑 — 북
    Object.freeze({ x: 17.5, z: 7.6, r: 1.45 }), // 시장 줄무늬 천막 노점 A
    Object.freeze({ x: 16.8, z: 4.6, r: 1.3 }), // 시장 줄무늬 천막 노점 B
    Object.freeze({ x: 22.5, z: 13.2, r: 1.45 }), // 시장 줄무늬 천막 노점 C
    Object.freeze({ x: 14.8, z: 8.8, r: 1.15 }), // 잡화점 · 만물상 입구
    Object.freeze({ x: 1.2, z: 6.4, r: 0.8 }), // 광장 나무 벤치 A
    Object.freeze({ x: -2.0, z: 3.9, r: 0.8 }), // 광장 나무 벤치 B
    Object.freeze({ x: -11.5, z: 3.2, r: 0.8 }), // 모닥불 나무 벤치
    Object.freeze({ x: 7.85, z: -9.69, r: 0.7 }), // 여관 앞 단서 게시판
    Object.freeze({ x: -9.9, z: -1.9, r: 0.3 }), // 방향 푯말 — 대장간 거리
    Object.freeze({ x: 4.6, z: -5.2, r: 0.3 }), // 방향 푯말 — 여관 · 모닥불
    Object.freeze({ x: 14.6, z: 4.6, r: 0.3 }), // 방향 푯말 — 시장 · 보급 거리
    Object.freeze({ x: -17.4, z: 3.4, r: 0.3 }), // 방향 푯말 — 성문 · 감시탑
    Object.freeze({ x: -12.6, z: 2.7, r: 0.3 }), // 동료 · 용병 모닥불 구역 표지
    Object.freeze({ x: -21.5, z: -1.4, r: 0.3 }), // 길목 안내 표지판
  ]),
  // v4.7 — 회전 박스(OBB) 장애물: town_v45 주점/여관(13,-9 · ry -0.965 · w×d + 기단) 회전 벽 모서리·뒤쪽 통과 방지
  // v4.9 — 뉴 트리스트람 비율 여관 w9.4×d6.8 + 기단 → hx 4.9 · hz 3.6 (기존 5.45×3.95)
  obbs: Object.freeze([
    Object.freeze({ x: 13.0, z: -9.0, hx: 4.9, hz: 3.6, ry: -0.965 }),
  ]),
  spawns: Object.freeze([]),
});
/** 그 층을 비우기 위해 처치해야 하는 적 수(3층은 보스만). */
export function floorClearTarget(floor) {
  const n = Math.floor(num(floor, 1));
  if (n === 0) return 0;
  const f = FLOORS[clamp(n, 1, FLOORS.length) - 1];
  if (f.clearOn === 'azgorath') return 1;
  return f.spawns.filter((s) => ENEMIES[s.type] && !ENEMIES[s.type].boss).length;
}
export function floorTotalEnemies(floor) {
  const n = Math.floor(num(floor, 1));
  if (n === 0) return 0;
  return FLOORS[clamp(n, 1, FLOORS.length) - 1].spawns.length;
}
/** 3층 광폭화 임계(남은 HP 비율) — 50% 이하에서 광폭화 페이즈. */
export const BOSS_ENRAGE_PCT = 0.5;
export const RAID_FLOOR = 3;
export const RAID_REWARD = Object.freeze({ silver: 600, trust: 8, awe: 8 });

/* ── 3인 파티 레이드 — 아셀(조작) · 리아(원거리/약점 간파) · 코르반(전위 탱커) ── */
export const ALLY_DEFS = Object.freeze({
  lia: Object.freeze({ id: 'lia', name: '리아', role: '소문상 · 원거리 은신 단검', hpBase: 70, range: 7.5, keepDist: 5.8, atkCd: 1.25, mult: 0.62, moveSpeed: 6.6, color: 0x6f8cff }),
  korban: Object.freeze({ id: 'korban', name: '코르반', role: '은빛 길드 · 전위 탱커', hpBase: 120, range: 2.2, keepDist: 1.6, atkCd: 1.5, mult: 0.8, moveSpeed: 5.8, color: 0xe0b04a }),
});

/* ── 원정대 편성 — 아셀 1인 솔로 출발 · 동행 최대 2명(원정대 최대 3인) ──
   사용자 승인 개편(2026-12-20): 기본 3인(아셀+리아+코르반) 고정 동행을 없애고,
   리아·코르반은 3층 보스 레이드의 빈 자리에만 합류한다. 스토리 동료·용병은 조건을 채워 영입하고
   동시 동행은 합쳐 최대 2명(아셀 포함 3인)이다. ── */
export const MAX_ACTIVE_EXTRA = 2; // 아셀 제외 동행 최대 2명 (스토리 동료·용병·3층 레이드 기본 동료 합산)
export const MAX_PARTY = 1 + MAX_ACTIVE_EXTRA; // 아셀 포함 원정대 최대 3인
export const MERCENARIES = Object.freeze({
  kael: Object.freeze({ id: 'kael', name: '카엘', role: '화염술사 · 광역 화염구', icon: '🔥', cost: 750, kind: 'fire', hpBase: 72, atk: 15, def: 2, range: 8.5, keepDist: 6.5, atkCd: 1.7, mult: 0.9, splash: 2.2, moveSpeed: 6.1, color: 0xff6a2a }),
  elise: Object.freeze({ id: 'elise', name: '엘리스', role: '성녀 · 파티 치유/보호막', icon: '✨', cost: 820, kind: 'holy', hpBase: 76, atk: 10, def: 3, range: 8, keepDist: 6.2, atkCd: 1.6, mult: 0.55, healCd: 6.5, moveSpeed: 6.2, color: 0xfff0a0 }),
  garrick: Object.freeze({ id: 'garrick', name: '개릭', role: '중갑 창병 · 관통 돌진', icon: '🛡', cost: 980, kind: 'spear', hpBase: 135, atk: 13, def: 6, range: 3.4, keepDist: 2.0, atkCd: 1.6, mult: 0.85, pierce: 3.6, moveSpeed: 5.7, color: 0x8fa8c8 }),
  raven: Object.freeze({ id: 'raven', name: '다크 레인저', role: '명사수 · 치명타 사격', icon: '🏹', cost: 880, kind: 'arrow', hpBase: 68, atk: 14, def: 2, range: 11, keepDist: 8.2, atkCd: 1.8, mult: 1.05, crit: 0.45, moveSpeed: 6.5, color: 0x6ac86a }),
});
export const MERC_ORDER = Object.freeze(['kael', 'elise', 'garrick', 'raven']);

/* ── 네임드 스토리 동료 3인 — 서사·전용 스킬·성장/호감도 ──────────
   합류(지연): 카엘라(1층 2회 정화 또는 누적 30처치) · 세라(2층 2회 정화) · 발렌(3층 돌파 후 재도전)
   조건은 STORY_RECRUIT, 판정은 fsm.maybeJoinStoryCompanions. ── */
export const STORY_COMPANIONS = Object.freeze({
  kaela: Object.freeze({ id: 'kaela', name: '카엘라', title: '불꽃의 추방 마법사', icon: '🔥', kind: 'fire', joinFloor: 1, joinText: '추방자 카엘라가 불꽃을 감싸고 합류했다 — “심연의 비밀을 먼저 본 자는 나뿐이야.”', skill: Object.freeze({ name: '용광로 폭발', desc: '광역 화염구 — 주변 적을 함께 태운다' }), persona: '냉소적이지만 동료를 감추지 않는 불꽃 마법사 카엘라. 말투가 직설적이고 비꼬는 듯 하지만 충고는 정확하다.', lines: Object.freeze(['심연은 기다려주지 않아. 발 부터 옮겨.', '이 불꽃, 300년 전에도 이 자리를 태웠지.']), hpBase: 74, atk: 17, def: 2, range: 8.5, keepDist: 6.5, atkCd: 1.65, mult: 1.0, splash: 2.4, moveSpeed: 6.1, color: 0xff5a2a }),
  sera: Object.freeze({ id: 'sera', name: '세라', title: '잿빛 성소의 치유사', icon: '✨', kind: 'holy', joinFloor: 2, joinText: '잿빛 성소에서 풀려난 치유사 세라가 성호를 그리며 합류했다 — “살아 있는 한, 다시 일으켜 드릴게요.”', skill: Object.freeze({ name: '재의 축복', desc: '파티 치유 + 보호막' }), persona: '다정하고 차분한 잿빛 성소의 치유사 세라. 모두를 무사히 살려 돌아가겠다고 다짐한다.', lines: Object.freeze(['피의 회랑은 치유사가 없으면 반드시 무너져요.', '아셀 님, 피가 너무 많이 빠졌어요. 제 뒤에 계세요.']), hpBase: 78, atk: 10, def: 3, range: 8, keepDist: 6.2, atkCd: 1.6, mult: 0.55, healCd: 5.5, moveSpeed: 6.2, color: 0xfff0a0 }),
  valen: Object.freeze({ id: 'valen', name: '발렌', title: '몰락한 기사단 창병', icon: '🛡', kind: 'spear', joinFloor: 3, joinText: '몰락한 기사단의 마지막 창병 발렌이 창을 높이 들었다 — “이 창은 아즈고라스를 찌르기 위해 남겨두었소.”', skill: Object.freeze({ name: '은빛 관통창', desc: '전방의 적을 꿰뚫는 관통 창술' }), persona: '무뚝뚝한 몰락 기사단의 마지막 창병 발렌. 기사도와 명예를 중시하며 보스 아즈고라스를 개인 원수로 여긴다.', lines: Object.freeze(['아즈고라스… 그 이름은 내 스승을 삼켰다.', '방패 뒤로 숨지 마라. 창은 앞으로 나가는 자의 것이다.']), hpBase: 140, atk: 14, def: 6, range: 3.4, keepDist: 2.0, atkCd: 1.55, mult: 0.9, pierce: 3.8, moveSpeed: 5.7, color: 0x9fb8d8 }),
});
export const COMPANION_ORDER = Object.freeze(['kaela', 'sera', 'valen']);
/* 스토리 동료 합류 조건 — 단순 1회 정화·진입만으로는 합류하지 않는다(지연 합류). */
export const STORY_RECRUIT = Object.freeze({
  kaela: Object.freeze({ floor: 1, floorClears: 2, totalKills: 30, text: '1층 고딕 지하묘지 2회 정화 또는 누적 30처치' }),
  sera: Object.freeze({ floor: 2, floorClears: 2, totalKills: 0, text: '2층 피의 회랑 2회 정화' }),
  valen: Object.freeze({ floor: 3, clearsBefore: 1, text: '3층 불타는 심연 제단 1회 돌파 후 재도전' }),
});
/** 3층 보스 레이드 전용 기본 동료(리아·코르반) — 일반 탐험·다른 층에서는 합류하지 않는다. */
export const RAID_BASE_ALLIES = Object.freeze(['lia', 'korban']);
const ALLY_SOURCE = { ...MERCENARIES, ...STORY_COMPANIONS };
export function allyDef(id) { return ALLY_SOURCE[id] || null; }

function buildAllyStats(state, def, isCompanion) {
  const ps = playerStats(state);
  const lvl = ps.level + (isCompanion ? companionLevel(state, def.id) - 1 : 0);
  return {
    id: def.id, name: def.name, icon: def.icon, kind: def.kind, color: def.color, role: def.role || def.title,
    joinText: def.joinText || '', persona: def.persona || '', lines: def.lines || [],
    maxHp: Math.round(def.hpBase + (lvl - 1) * 12 + ps.gear.hp * 0.3),
    atk: Math.round(def.atk + (lvl - 1) * 1.3 + ps.gear.atk * 0.35 + ps.trade.atk * 0.3),
    def: Math.round(def.def + (lvl - 1) * 0.6 + ps.gear.def * 0.3),
    range: def.range, keepDist: def.keepDist, atkCd: def.atkCd, mult: def.mult, splash: def.splash || 0,
    pierce: def.pierce || 0, crit: def.crit || 0, healCd: def.healCd || 0, moveSpeed: def.moveSpeed,
  };
}
export function mercStats(state, id) {
  const def = MERCENARIES[id];
  return def ? buildAllyStats(state, def, false) : null;
}
export function companionStats(state, id) {
  const def = STORY_COMPANIONS[id];
  return def ? buildAllyStats(state, def, true) : null;
}

/* 스토리 동료 성장 — XP 테이블은 기존 성장 모듈과 같은 곡선(25=2레벨 …). */
export const COMPANION_XP_TABLE = Object.freeze([0, 25, 60, 110, 175, 255, 350, 460, 585, 725]);
export function companionLevel(state, id) {
  const dgc = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon.comp : null;
  const xp = dgc && dgc.xp && dgc.xp[id] ? num(dgc.xp[id].xp) : 0;
  let lv = 1;
  for (let i = 1; i < COMPANION_XP_TABLE.length; i++) if (xp >= COMPANION_XP_TABLE[i]) lv = i + 1;
  return lv;
}
export function companionAffinity(state, id) {
  const dgc = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon.comp : null;
  return dgc && dgc.affinity && typeof dgc.affinity[id] === 'number' ? dgc.affinity[id] : 0;
}

/** 현재 원정이 3층 보스 레이드인지(리아·코르반은 이때만 기본 동행 후보). */
export function isRaidRunActive(state) {
  const run = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon.activeRun : null;
  return !!run && (run.floor === 3 || run.origin === 'raid');
}

/** 아셀 제외 지금 원정대에 동행하는 아군 스팩 목록 — 최대 MAX_ACTIVE_EXTRA명.
 *  ① 사용자가 편성한 스토리 동료 → ② 고용 용병 → ③ 3층 보스 레이드에서 빈 자리에 한해 기본 동료(리아·코르반). */
export function activeExtraAllies(state) {
  const dg = dungeonOf(state);
  const out = [];
  for (const id of dg.comp.active) {
    if (!dg.comp.joined[id]) continue;
    const st = companionStats(state, id);
    if (st) out.push({ ...st, story: true });
  }
  for (const id of dg.merc.active) {
    if (!dg.merc.roster.includes(id)) continue;
    const st = mercStats(state, id);
    if (st) out.push({ ...st, story: false });
  }
  if (out.length < MAX_ACTIVE_EXTRA && isRaidRunActive(state)) {
    const roster = guildOf(state).roster || {};
    const party = raidPartyStats(state);
    for (const id of RAID_BASE_ALLIES) {
      if (out.length >= MAX_ACTIVE_EXTRA) break;
      if (!roster[id] || !ALLY_DEFS[id] || !party[id]) continue;
      const def = ALLY_DEFS[id];
      const rp = party[id];
      out.push({
        id, name: def.name, icon: id === 'lia' ? '🗡' : '🛡', kind: id === 'lia' ? 'bolt' : 'hammer', color: def.color,
        role: def.role, joinText: '', persona: '', lines: [], story: false, base: true,
        maxHp: rp.maxHp, atk: rp.atk, def: rp.def, range: def.range, keepDist: def.keepDist, atkCd: def.atkCd,
        mult: def.mult, splash: 0, pierce: 0, crit: 0, healCd: 0, moveSpeed: def.moveSpeed,
      });
    }
  }
  return out.slice(0, MAX_ACTIVE_EXTRA);
}
export function raidPartyStats(state) {
  const ps = playerStats(state);
  const lvl = ps.level;
  const g = ps.gear;
  const lia = {
    id: 'lia', maxHp: Math.round(ALLY_DEFS.lia.hpBase + (lvl - 1) * 10 + g.hp * 0.25),
    atk: Math.round(12 + (lvl - 1) * 1.2 + ps.trade.atk * 0.4 + g.atk * 0.35),
    def: Math.round(2 + (lvl - 1) * 0.5 + g.def * 0.25),
  };
  const korban = {
    id: 'korban', maxHp: Math.round(ALLY_DEFS.korban.hpBase + (lvl - 1) * 14 + g.hp * 0.45),
    atk: Math.round(14 + (lvl - 1) * 1.4 + ps.trade.atk * 0.5 + g.atk * 0.4),
    def: Math.round(4 + (lvl - 1) * 0.8 + g.def * 0.5 + 2),
  };
  return { lia, korban };
}

/* ── 드롭 — 등급 확률 · 은화 · 강화석 · 전설(보스 첫 처치 보장 / 반복 18%) ─────────
   사용자 승인 개편(2026-12-20): 전설 확률을 정상화 — 해골 0.05% · 챔피언/악마 1.2% · 보스 18%(희귀 82%).
   보스 전설은 해당 세이브 최초 아즈고라스 처치 1회만 보장(fsm DUNGEON_KILL → guaranteeLegendary). */
export const DROP_TABLES = Object.freeze({
  skeleton: Object.freeze({ none: 0.70, common: 0.24, rare: 0.0595, legendary: 0.0005, silver: Object.freeze([4, 12]), stoneMin: 0, stoneMax: 1, stoneChance: 0.22 }),
  champion: Object.freeze({ none: 0.22, common: 0.32, rare: 0.448, legendary: 0.012, silver: Object.freeze([30, 60]), stoneMin: 1, stoneMax: 2, stoneChance: 1 }),
  demon: Object.freeze({ none: 0.33, common: 0.32, rare: 0.338, legendary: 0.012, silver: Object.freeze([18, 40]), stoneMin: 1, stoneMax: 2, stoneChance: 1 }),
  boss: Object.freeze({ none: 0, common: 0, rare: 0.82, legendary: 0.18, silver: Object.freeze([900, 1500]), stoneMin: 8, stoneMax: 12, stoneChance: 1 }),
});

/** 등급 주사위 — luck 1당 none을 1%p 줄여 상위 등급으로 돌린다(상한 luck 10).
 *  전설 전환 비율은 freed * 0.03(기존 0.15의 1/5) — 행운을 올려도 전설이 쏟아지지 않는다.
 *  opts.guaranteeLegendary === true → 1회성 보장(보스 최초 처치·이벤트 전설 확정)으로 전설을 돌려준다. */
export function rollDropGrade(rng, source = 'skeleton', luck = 0, opts = {}) {
  const t = DROP_TABLES[source] || DROP_TABLES.skeleton;
  const o = opts && typeof opts === 'object' ? opts : {};
  if (o.guaranteeLegendary === true && t.legendary > 0) return 'legendary';
  const lk = clamp(Math.floor(num(luck)), 0, 10);
  const none = t.none <= 0 ? 0 : Math.max(0.05, t.none - lk * 0.01);
  const freed = t.none - none;
  const w = { none, common: t.common + freed * 0.45, rare: t.rare + freed * 0.52, legendary: t.legendary + freed * 0.03 };
  let roll = rngValue(rng);
  for (const g of ['none', 'common', 'rare', 'legendary']) {
    if (roll < w[g]) return g;
    roll -= w[g];
  }
  return 'none';
}

export function rollDrop(rng, { source = 'skeleton', luck = 0, guaranteeLegendary = false } = {}) {
  const grade = rollDropGrade(rng, source, luck, { guaranteeLegendary });
  if (grade === 'none') return { grade: null, itemId: null };
  const pool = dungeonGearByGrade(grade);
  if (!pool.length) return { grade: null, itemId: null };
  const item = pool[Math.min(pool.length - 1, Math.floor(rngValue(rng) * pool.length))];
  return { grade, itemId: item.id };
}

/** 적 처치 1회의 전리품(결정론) — fsm DUNGEON_KILL이 호출하고 pendingDrops로 바닥에 떨어진다.
 *  전설 등급이면 뮤즈 items_legendary 로 등급5·접사·소켓 아이템을 드롭 고유 uid(dropId)와 함께 생성한다.
 *  guaranteeLegendary: 1회성 전설 보장(보스 최초 처치 · 이벤트 전설 등급 · 균열 전설 보상). */
export function rollKillLoot(rng, enemyType, { luck = 0, level = 1, dropId = null, guaranteeLegendary = false } = {}) {
  const enemy = ENEMIES[enemyType] || ENEMIES.skeleton_warrior;
  const t = DROP_TABLES[enemy.drop] || DROP_TABLES.skeleton;
  const silver = t.silver[0] + Math.floor(rngValue(rng) * (t.silver[1] - t.silver[0] + 1));
  let stones = 0;
  if (t.stoneChance >= 1 || rngValue(rng) < t.stoneChance) {
    stones = t.stoneMin + Math.floor(rngValue(rng) * (t.stoneMax - t.stoneMin + 1));
  }
  const drop = rollDrop(rng, { source: enemy.drop, luck, guaranteeLegendary });
  let legend = null;
  let gemId = null;
  if (drop.grade === 'legendary' && dropId) {
    const item = Legendary.generateItem(rng, { rarity: 'legendary', level: Math.max(1, Math.floor(num(level, 1))), dropId });
    if (Legendary.hasDropId(item)) legend = item;
    // 전설 드롭에는 보석 소켓용 보석 1개가 함께 나온다(결정론 rng).
    gemId = GEM_IDS[Math.min(GEM_IDS.length - 1, Math.floor(rngValue(rng) * GEM_IDS.length))];
  }
  return { silver, stones, grade: drop.grade, itemId: drop.itemId, legend, gemId };
}

/* ── 뮤즈 전설 아이템 인스턴스 어댑터 ─────────────────────── */
/** 뮤즈 generateItem 결과 → 본체 인벤토리 인스턴스(스키마 normalizeDungeon이 보존하는 필드). */
export function legendInstanceOf(item) {
  if (!item || !Legendary.hasDropId(item)) return null;
  const inst = {
    uid: item.uid, itemId: item.templateId, rarity: item.rarity, level: item.level || 1, setId: item.setId || null,
    base: { ...item.base }, affixes: (item.affixes || []).map((a) => ({ ...a })), sockets: [...(item.sockets || [])],
    contentKey: item.contentKey || '', name: item.name || '',
  };
  return inst;
}

/** 뮤즈 세트 효과 발동 현황(UI 표시용). */
export function equippedSetBonuses(dungeon) {
  const items = [];
  const byUid = new Map(((dungeon && dungeon.inventory) || []).map((it) => [it.uid, it]));
  for (const slot of DUNGEON_SLOTS) {
    const inst = dungeon && dungeon.equipped ? byUid.get(dungeon.equipped[slot]) : null;
    const item = inst && inst.rarity ? museItemOf(inst) : null;
    if (item) items.push(item);
  }
  return Legendary.setBonuses(items);
}

/* ── 상태 도우미 ──────────────────────────────────────────── */
export function dungeonOf(state) {
  const r = rpgOf(state);
  return normalizeDungeon(r.dungeon);
}

/** 아이템 uid 발급 — 상태의 seq를 소비한다(복제 상태 전용). */
export function nextUid(dungeon) {
  dungeon.seq = num(dungeon.seq) + 1;
  return 'dg-' + dungeon.seq;
}

export function findInstance(dungeon, uid) {
  return (dungeon.inventory || []).find((it) => it.uid === uid) || null;
}

export function equippedItemFor(dungeon, slot) {
  const uid = dungeon.equipped ? dungeon.equipped[slot] : null;
  if (!uid) return null;
  const inst = findInstance(dungeon, uid);
  return inst ? { uid: inst.uid, item: gearOfInstance(inst), lv: num(inst.lv) } : null;
}

export function isEquippedUid(dungeon, uid) {
  return DUNGEON_SLOTS.some((s) => dungeon.equipped[s] === uid);
}

/** 장착 비교 — 후보를 끼우면 스탯이 어떻게 바뀌는지(현재 장착 대비). 강화 레벨·전설 접사 반영. */
export function compareWithEquipped(dungeon, uid) {
  const inst = findInstance(dungeon, uid);
  const item = inst ? gearOfInstance(inst) : null;
  if (!item) return null;
  const cur = equippedItemFor(dungeon, item.slot);
  const curInst = cur ? findInstance(dungeon, cur.uid) : null;
  const a = cur && cur.item ? gearStatsAtLevel(cur.item, num(curInst && curInst.lv)) : {};
  const b = gearStatsAtLevel(item, num(inst.lv));
  const diff = {};
  for (const k of STAT_KEYS) diff[k] = Math.round((num(b[k]) - num(a[k])) * 1000) / 1000;
  return { slot: item.slot, current: cur ? cur.item : null, candidate: item, lv: num(inst.lv), diff, score: Math.round((itemScore({ stats: b }) - (cur && cur.item ? itemScore({ stats: a }) : 0)) * 10) / 10 };
}

/** 장비 분해 보상 합계(참고용). */
export function salvageSummary(dungeon) {
  let silver = 0, stones = 0, count = 0;
  for (const inst of dungeon.inventory || []) {
    const item = gearOfInstance(inst);
    if (!item || isEquippedUid(dungeon, inst.uid)) continue;
    const v = salvageValue(item);
    silver += v.silver; stones += v.stones; count += 1;
  }
  return { silver, stones, count };
}

/* ── 연금술·대장간 어댑터 (뮤즈 alchemy_craft.js) ───────────── */
export const MATERIAL_LABEL = Object.freeze({ herb: '약초', crystal: '수정', bone_dust: '뼈 가루', iron_scrap: '철 조각(강화석)', salt_shard: '소금 파편', ember: '불씨', abyss_essence: '심연 정수' });
export const ALCHEMY_RECIPES = AlchemyCraft.RECIPES;
export const MAX_ENHANCE = AlchemyCraft.MAX_ENHANCE;

/** 강화 재료 인벤토리 — 본체 강화석(stones)은 뮤즈 iron_scrap 재료와 함께 1:1로 소모된다. */
export function enhanceInventory(dg) {
  const m = (dg && dg.materials) || {};
  return { ...m, iron_scrap: Math.max(0, num(m.iron_scrap)) + Math.max(0, num(dg && dg.stones)) };
}

/** 거점 대장간 시설 버프(제작·강화 은화 할인) — 뮤즈 guild_base.craftDiscountPct. */
export function enhanceDiscountOf(state) {
  return Math.min(0.5, Math.max(0, num(GuildModules.guildBuffsOf(GuildModules.guildOf(state)).craftDiscountPct)));
}

/** 할인 적용된 강화 비용 사본(원본 cost 객체는 그대로 둔다). */
function discountedCost(cost, disc) {
  return { ...cost, silver: Math.max(0, Math.round(num(cost && cost.silver) * (1 - disc))) };
}

/** 장비 강화 견적 — 대장간/장비 탭 표시와 fsm.can(DUNGEON_ENHANCE) 판정이 같은 함수를 본다. */
export function enhanceQuote(state, uid) {
  const dg = dungeonOf(state);
  const inst = findInstance(dg, uid);
  const gear = gearOfInstance(inst);
  if (!gear) return { ok: false, reason: '보유하지 않은 심연 장비입니다.' };
  const lv = clamp(Math.floor(num(inst.lv)), 0, AlchemyCraft.MAX_ENHANCE);
  const disc = enhanceDiscountOf(state);
  const cost = discountedCost(AlchemyCraft.enhanceCost(lv), disc);
  const rate = AlchemyCraft.enhanceSuccessRate(lv);
  if (lv >= AlchemyCraft.MAX_ENHANCE) return { ok: false, reason: '이미 최대 강화(+' + AlchemyCraft.MAX_ENHANCE + ')입니다.', level: lv, cost, rate, gear };
  const missing = AlchemyCraft.missingMaterials(enhanceInventory(dg), cost);
  delete missing.silver;
  const lacks = Object.entries(missing).map(([k, n]) => (MATERIAL_LABEL[k] || k) + ' ' + n + '개 부족');
  if (num(state.silver) < cost.silver) lacks.push('은화 ' + Math.ceil(cost.silver - num(state.silver)) + ' 부족');
  return { ok: lacks.length === 0, reason: lacks.join(' · '), level: lv, cost, missing, rate, gear };
}

/** 강화 시도(순수) — rng 소비는 성공 가능한 시도에서만 1회. 실패해도 레벨 유지·재료와 은화는 소모. */
export function enhanceAttempt(state, uid, rng) {
  const quote = enhanceQuote(state, uid);
  if (!quote.ok) return { ok: false, reason: quote.reason, quote };
  const dg = dungeonOf(state);
  const inv = enhanceInventory(dg);
  // 대장간 시설 할인 반영: 모듈 성공 판정(원가 기준)을 통과하도록 할인분을 잔액에 더해 넘긴다.
  const rawCost = AlchemyCraft.enhanceCost(quote.level);
  const discountAdj = Math.max(0, num(rawCost.silver) - num(quote.cost.silver));
  const res = AlchemyCraft.enhance(inv, num(state.silver) + discountAdj, quote.level, rng);
  if (!res.ok) return { ok: false, reason: res.reason, quote };
  const matIron = Math.max(0, num(dg.materials.iron_scrap));
  const fromMat = Math.min(matIron, res.cost.iron_scrap);
  const newStones = Math.max(0, num(dg.stones) - (res.cost.iron_scrap - fromMat));
  const materials = { ...res.inventory, iron_scrap: matIron - fromMat };
  return {
    ok: true, success: res.success, level: res.level, cost: quote.cost, rate: quote.rate,
    silver: res.silver, materials, stones: newStones, gear: quote.gear,
  };
}

/** 제작 견적 — 부족 재료를 한국어로 돌려준다. */
export function craftQuote(state, recipeId) {
  const dg = dungeonOf(state);
  const recipe = AlchemyCraft.getRecipe(recipeId);
  if (!recipe) return { ok: false, reason: '없는 제작법입니다.' };
  if (recipe.id === 'elixir_power' && dg.elixir) return { ok: false, reason: '이미 전투 영약을 보유하고 있습니다.', recipe };
  if (recipe.id === 'elixir_guard' && dg.elixirGuard) return { ok: false, reason: '이미 수호 영약을 보유하고 있습니다.', recipe };
  const chk = AlchemyCraft.canCraft(dg.materials, recipeId);
  if (!chk.ok) {
    const lacks = Object.entries(chk.missing).map(([k, n]) => (MATERIAL_LABEL[k] || k) + ' ' + n + '개 부족');
    return { ok: false, reason: lacks.join(' · ') || '재료가 부족합니다.', missing: chk.missing, recipe };
  }
  return { ok: true, recipe };
}

/* ── 보스 레이드 어댑터 (뮤즈 boss_raids.js) ────────────────── */
export const BOSS_PHASE_THRESHOLDS = BossRaids.PHASE_THRESHOLDS;
export const BOSS_RAID_OF_ENEMY = Object.freeze({ azgorath: 'azgoras' });
export const RAID_BOSS_BY_FLOOR = (floor) => BossRaids.bossForFloor(floor);
export function raidBossFor(enemyType) { const id = BOSS_RAID_OF_ENEMY[enemyType]; return id ? BossRaids.getBoss(id) : null; }
/** 본체 적 이름 → 뮤즈 레이드 보스(1층 말라카·2층 카르밀라·3층 아즈고라스). */
export function raidBossOfFloor(floor) { return BossRaids.bossForFloor(floor); }
/** 현재 페이즈 1~4 (0=격파). 뮤즈 phaseFor 그대로. */
export function bossRaidPhase(enemyType, hpRatio, elapsedSec = 0) {
  const id = BOSS_RAID_OF_ENEMY[enemyType];
  return id ? BossRaids.phaseFor(id, hpRatio, elapsedSec) : null;
}
/** 다음 예고 패턴(결정론 turn 순환 또는 rng). 광폭화(4페이즈)면 전체 풀 + 계수 1.5배. */
export function bossRaidPattern(enemyType, phase = 1, turn = 0, rng) {
  const id = BOSS_RAID_OF_ENEMY[enemyType];
  return id ? BossRaids.nextPattern(id, phase, turn, rng) : null;
}
/** 패턴 피해 — 본체 적 공격력(dmg)을 기준으로 뮤즈 계수·광폭화 배율을 적용. */
export function bossRaidDamage(enemyType, patternId, phase = 1, atk) {
  const id = BOSS_RAID_OF_ENEMY[enemyType];
  if (!id) return 0;
  const base = num(atk, ENEMIES[enemyType] ? ENEMIES[enemyType].dmg : 0);
  const v = BossRaids.patternDamage(id, patternId, phase, base);
  return v == null ? 0 : Math.round(v * BOSS_DMG_ADAPTER);
}
/** 뮤즈 partyScaling 곡선을 본체 기준(3인 파티 = 1.0배)으로 정규화한 스케일. */
export function bossPartyScale(enemyType, partySize = 3) {
  const id = BOSS_RAID_OF_ENEMY[enemyType];
  if (!id) return { hp: 1, atk: 1 };
  const base = BossRaids.partyScaling(id, 3);
  const cur = BossRaids.partyScaling(id, partySize);
  return { hp: cur.hp / base.hp, atk: cur.atk / base.atk, partySize: cur.partySize };
}
export const BOSS_DMG_ADAPTER = 0.55; // 뮤즈 패턴 계수(2.2~2.8)를 본체 보스 공격력 스케일에 맞춘다

/* ── 월드 이벤트 어댑터 (뮤즈 world_events.js) ──────────────── */
export const WORLD_EVENT = Object.freeze({
  secretChanceBonus: 0,
  goblinChance: WorldEvents.TREASURE_GOBLIN.spawnChance,
});
export { WorldEvents };
