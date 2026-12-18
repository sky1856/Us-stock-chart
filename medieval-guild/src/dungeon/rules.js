// 심연 던전 규칙 — 순수 모듈. DOM·전역 상태·Math.random 없음. 난수는 rng 인자(결정론).
// 3층 던전(고딕 지하묘지 → 피의 회랑 → 불타는 심연 제단) · 적 5종 · 스킬 4종 + 기본 공격 + 물약 ·
// 전설 장비 6슬롯·등급별 드롭·분해(은화+강화석) · state.rpg 연동 스탯.
import { createRng } from '../rng.js';
import { rpgOf, levelFromXp, equippedStats, lootLuck } from '../rpg/progression.js';
import { DUNGEON_SLOTS, SLOT_LABEL, createDungeonState, createRun, normalizeDungeon, normalizeRun } from './schema.js';

export { DUNGEON_SLOTS, SLOT_LABEL, createDungeonState, createRun, normalizeDungeon, normalizeRun };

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
export const DUNGEON_GEAR = Object.freeze([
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

const GEAR_BY_ID = new Map(DUNGEON_GEAR.map((it) => [it.id, it]));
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

/** 장착 uid 목록 → 합산 스탯. 알 수 없는 uid는 무시. */
export function equippedGearStats(dungeon) {
  const out = emptyStats();
  if (!dungeon || !Array.isArray(dungeon.inventory) || !dungeon.equipped) return out;
  const byUid = new Map(dungeon.inventory.map((it) => [it.uid, it]));
  for (const slot of DUNGEON_SLOTS) {
    const uid = dungeon.equipped[slot];
    if (!uid) continue;
    const inst = byUid.get(uid);
    const item = inst ? getDungeonGear(inst.itemId) : null;
    if (!item || item.slot !== slot) continue;
    for (const k of STAT_KEYS) out[k] += num(item.stats[k]);
  }
  out.crit = Math.round(out.crit * 1000) / 1000;
  return out;
}

/* ── 플레이어 스탯 — 성장(레벨)·무역 장비·심연 장비가 전부 반영된다 ── */
export const PLAYER_BASE = Object.freeze({ hp: 150, mp: 90, atk: 16, def: 4, crit: 0.08, critMult: 1.75, moveSpeed: 7.4 });

export function playerStats(state) {
  const rpg = rpgOf(state);
  const lvl = levelFromXp(rpg.chars.asel ? rpg.chars.asel.xp : 0);
  const hc = HERO_CLASSES[heroClassOf(state)] || HERO_CLASSES.warrior;
  const trade = equippedStats(state);
  const dg = equippedGearStats(rpg.dungeon || createDungeonState());
  const maxHp = Math.round(PLAYER_BASE.hp + hc.hp + (lvl - 1) * 14 + num(trade.def) * 2 + dg.hp);
  const maxMp = Math.round(PLAYER_BASE.mp + hc.mp + (lvl - 1) * 6 + dg.mp);
  const atk = Math.round(PLAYER_BASE.atk + hc.atk + (lvl - 1) * 1.5 + num(trade.atk) * 0.6 + dg.atk);
  const def = Math.round(PLAYER_BASE.def + hc.def + (lvl - 1) * 0.8 + num(trade.def) * 0.5 + dg.def);
  const crit = clamp(PLAYER_BASE.crit + hc.crit + dg.crit, 0, 0.75);
  const moveSpeed = PLAYER_BASE.moveSpeed + hc.speed + Math.min(2.4, dg.speed * 0.55);
  return { level: lvl, heroClass: heroClassOf(state), maxHp, maxMp, atk, def, crit, critMult: PLAYER_BASE.critMult, moveSpeed, gear: dg, trade: { atk: num(trade.atk), def: num(trade.def) } };
}

/* ── 던전 스킬 4종 + 기본 공격 + 체력/마나 물약 ─────────────── */
export const DUNGEON_SKILLS = Object.freeze([
  Object.freeze({ id: 'attack', slot: 0, key: 'KeyF', keyLabel: '클릭/F', name: '기본 공격', en: 'CLEAVE', mp: 0, cd: 0.5, mult: 1.0, range: 2.7, cone: 1.15, desc: '전방 부채꼴 베기' }),
  Object.freeze({ id: 'whirlwind', slot: 1, key: '1', keyLabel: '1', name: '화염 휠윈드', en: 'FLAME WHIRLWIND', mp: 18, cd: 5, mult: 0.8, hits: 3, radius: 3.1, desc: '불꽃 회전 베기 — 주위 적 3회 타격' }),
  Object.freeze({ id: 'smash', slot: 2, key: '2', keyLabel: '2', name: '지옥불 강타', en: 'HELLFIRE SMASH', mp: 24, cd: 6, mult: 2.1, range: 4.4, cone: 1.2, desc: '전방 범위 지옥불 폭발' }),
  Object.freeze({ id: 'charge', slot: 3, key: '3', keyLabel: '3', name: '돌진 방패', en: 'SHIELD CHARGE', mp: 16, cd: 8, mult: 1.3, dist: 6.4, shield: 60, shieldTime: 4, desc: '전방 돌진 + 4초 보호막' }),
  Object.freeze({ id: 'roar', slot: 4, key: '4', keyLabel: '4', name: '피의 함성', en: 'BLOOD ROAR', mp: 20, cd: 12, buff: 0.35, buffTime: 8, desc: '8초간 공격력 +35%' }),
  Object.freeze({ id: 'potion_hp', slot: 5, key: 'Q', keyLabel: 'Q', name: '체력 물약', en: 'HEALTH POTION', mp: 0, cd: 2.5, heal: 0.45, charges: true, desc: '체력 45% 회복' }),
]);
export const MANA_POTION = Object.freeze({ id: 'potion_mp', slot: -1, key: 'E', keyLabel: 'E', name: '마나 물약', en: 'MANA POTION', mp: 0, cd: 2.5, restore: 0.5, charges: true, desc: '마나 50% 회복' });

/* ── 주인공 클래스 3종 — 잿빛 기사(전사) · 화염 마법사 · 그림자 암살자 ──────────── */
export const HERO_CLASSES = Object.freeze({
  warrior: Object.freeze({ id: 'warrior', name: '잿빛 기사', role: '전사', icon: '⚔', desc: '대검 · 높은 체력·방어력 · 화염 휠윈드·지옥불 강타·돌진 방패·피의 함성', hp: 30, mp: 0, atk: 2, def: 2, crit: 0, speed: 0 }),
  mage: Object.freeze({ id: 'mage', name: '화염 마법사', role: '원거리 마법', icon: '🔥', desc: '룬 지팡이 · 높은 마나·광역 마법 · 메테오 폭격·연쇄 번개·화염 파동·마나 보호막', hp: -22, mp: 70, atk: 4, def: 0, crit: 0.02, speed: 0 }),
  rogue: Object.freeze({ id: 'rogue', name: '그림자 암살자', role: '쌍단검', icon: '🗡', desc: '쌍단검 · 빠른 이동·높은 치명타 · 그림자 난무·칼날 부채·은신 돌진·약점 표식', hp: -14, mp: 10, atk: 1, def: -1, crit: 0.14, speed: 1.0 }),
});
export const HERO_CLASS_ORDER = Object.freeze(['warrior', 'mage', 'rogue']);
export function heroClassOf(state) {
  const h = state && state.rpg && state.rpg.heroClass;
  return HERO_CLASSES[h] ? h : 'warrior';
}
export const CLASS_SKILLS = Object.freeze({
  warrior: Object.freeze([
    Object.freeze({ id: 'whirlwind', fx: 'spin', slot: 1, key: 'Digit1', keyLabel: '1', name: '화염 휠윈드', en: 'FLAME WHIRLWIND', mp: 18, cd: 5, mult: 0.8, hits: 3, radius: 3.1, color: 0xff7a1a, desc: '불꽃 회전 베기 — 주위 적 3회 타격' }),
    Object.freeze({ id: 'smash', fx: 'cone', slot: 2, key: 'Digit2', keyLabel: '2', name: '지옥불 강타', en: 'HELLFIRE SMASH', mp: 24, cd: 6, mult: 2.1, range: 4.4, cone: 1.2, color: 0xff6a1a, desc: '전방 범위 지옥불 폭발' }),
    Object.freeze({ id: 'charge', fx: 'dash', slot: 3, key: 'Digit3', keyLabel: '3', name: '돌진 방패', en: 'SHIELD CHARGE', mp: 16, cd: 8, mult: 1.3, dist: 6.4, shield: 60, shieldTime: 4, color: 0x7fd0ff, desc: '전방 돌진 + 4초 보호막' }),
    Object.freeze({ id: 'roar', fx: 'buff', slot: 4, key: 'Digit4', keyLabel: '4', name: '피의 함성', en: 'BLOOD ROAR', mp: 20, cd: 12, buff: 0.35, buffTime: 8, color: 0xff3a1a, desc: '8초간 공격력 +35%' }),
  ]),
  mage: Object.freeze([
    Object.freeze({ id: 'meteor', fx: 'meteor', slot: 1, key: 'Digit1', keyLabel: '1', name: '메테오 폭격', en: 'METEOR STRIKE', mp: 26, cd: 6, mult: 2.4, range: 7.5, radius: 3.6, color: 0xff5a1a, desc: '전방 지점에 거대 운석 낙하 — 광역 폭발' }),
    Object.freeze({ id: 'chain', fx: 'spin', slot: 2, key: 'Digit2', keyLabel: '2', name: '연쇄 번개', en: 'CHAIN LIGHTNING', mp: 22, cd: 5, mult: 0.95, hits: 3, radius: 4.2, color: 0x7fb8ff, desc: '주위 적에게 연쇄 번개 3회' }),
    Object.freeze({ id: 'flamewave', fx: 'cone', slot: 3, key: 'Digit3', keyLabel: '3', name: '화염 파동', en: 'FLAME WAVE', mp: 18, cd: 4.5, mult: 1.5, range: 5.2, cone: 1.25, color: 0xff9a3a, desc: '전방 넓은 화염 파동' }),
    Object.freeze({ id: 'manashield', fx: 'buff', slot: 4, key: 'Digit4', keyLabel: '4', name: '마나 보호막', en: 'MANA SHIELD', mp: 14, cd: 12, buff: 0.2, buffTime: 6, shield: 80, shieldTime: 6, color: 0x6ab8ff, desc: '6초 보호막 80 + 공격력 +20%' }),
  ]),
  rogue: Object.freeze([
    Object.freeze({ id: 'shadowflurry', fx: 'spin', slot: 1, key: 'Digit1', keyLabel: '1', name: '그림자 난무', en: 'SHADOW FLURRY', mp: 15, cd: 4.5, mult: 0.68, hits: 5, radius: 2.5, color: 0x9a6bff, desc: '그림자 쌍단검 난무 — 5연타' }),
    Object.freeze({ id: 'bladefan', fx: 'cone', slot: 2, key: 'Digit2', keyLabel: '2', name: '칼날 부채', en: 'BLADE FAN', mp: 18, cd: 5, mult: 1.7, range: 3.8, cone: 1.35, color: 0xc0d0ff, desc: '전방 넓은 부채꼴 칼날 난사' }),
    Object.freeze({ id: 'shadowdash', fx: 'dash', slot: 3, key: 'Digit3', keyLabel: '3', name: '은신 돌진', en: 'SHADOW DASH', mp: 14, cd: 6, mult: 1.4, dist: 8.2, shield: 25, shieldTime: 2, color: 0x9a6bff, desc: '긴 거리 은신 돌진 — 경로 적 타격' }),
    Object.freeze({ id: 'mark', fx: 'buff', slot: 4, key: 'Digit4', keyLabel: '4', name: '약점 표식', en: 'WEAKNESS MARK', mp: 16, cd: 11, buff: 0.4, buffTime: 8, mark: true, color: 0xff5a5a, desc: '8초간 공격력 +40% · 적 약점 표식' }),
  ]),
});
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

/* ── 적 5종 ─────────────────────────────────────────────── */
export const ENEMIES = Object.freeze({
  skeleton_warrior: Object.freeze({ type: 'skeleton_warrior', en: 'SKELETON WARRIOR', ko: '스켈레톤 전사', lvl: 12, hp: 46, dmg: 9, speed: 2.7, range: 1.9, atkCd: 1.45, xp: 12, radius: 0.55, drop: 'skeleton', ranged: false, elite: false, boss: false }),
  skeleton_archer: Object.freeze({ type: 'skeleton_archer', en: 'SKELETON ARCHER', ko: '스켈레톤 궁수', lvl: 12, hp: 34, dmg: 7, speed: 2.3, range: 9, keepDist: 6, atkCd: 2.1, xp: 12, radius: 0.5, drop: 'skeleton', ranged: true, elite: false, boss: false }),
  skeleton_champion: Object.freeze({ type: 'skeleton_champion', en: 'SKELETON CHAMPION', ko: '스켈레톤 챔피언', lvl: 24, hp: 140, dmg: 17, speed: 2.35, range: 2.6, atkCd: 1.8, xp: 35, radius: 0.8, drop: 'champion', ranged: false, elite: true, boss: false }),
  corrupted_demon: Object.freeze({ type: 'corrupted_demon', en: 'CORRUPTED DEMON', ko: '타락한 악마', lvl: 20, hp: 88, dmg: 14, speed: 3.3, range: 2.2, atkCd: 1.35, xp: 24, radius: 0.65, drop: 'demon', ranged: false, elite: false, boss: false }),
  azgorath: Object.freeze({ type: 'azgorath', en: 'AZGORATH, LORD OF THE BURNING ABYSS', ko: '불타는 심연의 군주 아즈고라스', lvl: 60, hp: 1250, dmg: 26, speed: 2.2, range: 4.8, atkCd: 2.3, xp: 220, radius: 1.9, drop: 'boss', ranged: false, elite: true, boss: true }),
});
export const ENEMY_ORDER = Object.freeze(['skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath']);

/* ── 3층 던전 — 경계·장애물·스폰·포탈 (3D·미니맵·QA가 같은 표를 본다) ── */
export const FLOORS = Object.freeze([
  Object.freeze({
    floor: 1, id: 'crypt', name: '고딕 지하묘지', en: 'GOTHIC CRYPT', sub: '잊힌 성자의 묘역', theme: 'crypt', clearOn: 'all', isBoss: false,
    bounds: Object.freeze({ x: 14.5, z: 11.5 }), playerStart: Object.freeze({ x: 0, z: 8 }), portal: Object.freeze({ x: 0, z: -9.4 }),
    obstacles: Object.freeze([
      Object.freeze({ x: -8, z: -4.5, r: 0.95 }), Object.freeze({ x: 8, z: -4.5, r: 0.95 }),
      Object.freeze({ x: -8, z: 4.5, r: 0.95 }), Object.freeze({ x: 8, z: 4.5, r: 0.95 }),
    ]),
    spawns: Object.freeze([
      Object.freeze({ type: 'skeleton_warrior', x: -9, z: -6 }), Object.freeze({ type: 'skeleton_warrior', x: 7, z: -7 }),
      Object.freeze({ type: 'skeleton_warrior', x: -6, z: 1.5 }), Object.freeze({ type: 'skeleton_warrior', x: 9.5, z: 2.5 }),
      Object.freeze({ type: 'skeleton_archer', x: -11.5, z: -1 }), Object.freeze({ type: 'skeleton_archer', x: 11.5, z: -1 }),
      Object.freeze({ type: 'skeleton_archer', x: 2.5, z: -8.5 }), Object.freeze({ type: 'skeleton_champion', x: 0, z: -5.5 }),
    ]),
  }),
  Object.freeze({
    floor: 2, id: 'corridor', name: '피의 회랑', en: 'HALL OF BLOOD', sub: '붉은 성찬의 복도', theme: 'corridor', clearOn: 'all', isBoss: false,
    bounds: Object.freeze({ x: 17.5, z: 7.5 }), playerStart: Object.freeze({ x: 0, z: 5 }), portal: Object.freeze({ x: 0, z: -6.2 }),
    obstacles: Object.freeze([
      Object.freeze({ x: -10, z: -4.2, r: 0.85 }), Object.freeze({ x: -10, z: 4.2, r: 0.85 }),
      Object.freeze({ x: 10, z: -4.2, r: 0.85 }), Object.freeze({ x: 10, z: 4.2, r: 0.85 }),
    ]),
    spawns: Object.freeze([
      Object.freeze({ type: 'skeleton_warrior', x: -12, z: -2 }), Object.freeze({ type: 'skeleton_warrior', x: -8, z: 3.5 }),
      Object.freeze({ type: 'skeleton_warrior', x: 4, z: -3.5 }), Object.freeze({ type: 'skeleton_warrior', x: 10, z: 2 }),
      Object.freeze({ type: 'skeleton_warrior', x: 13, z: -3 }),
      Object.freeze({ type: 'skeleton_archer', x: -15, z: 2.5 }), Object.freeze({ type: 'skeleton_archer', x: 0, z: -5 }),
      Object.freeze({ type: 'skeleton_archer', x: 15, z: 3.5 }),
      Object.freeze({ type: 'corrupted_demon', x: -4, z: -2.5 }), Object.freeze({ type: 'corrupted_demon', x: 7, z: 3.5 }),
      Object.freeze({ type: 'skeleton_champion', x: -13, z: -4.5 }),
    ]),
  }),
  Object.freeze({
    floor: 3, id: 'abyss', name: '불타는 심연 제단', en: 'ALTAR OF THE BURNING ABYSS', sub: '아즈고라스의 옥좌', theme: 'abyss', clearOn: 'azgorath', isBoss: true,
    bounds: Object.freeze({ x: 14.5, z: 13 }), playerStart: Object.freeze({ x: 0, z: 10 }), portal: null,
    obstacles: Object.freeze([
      Object.freeze({ x: -11, z: -10.5, r: 1.1 }), Object.freeze({ x: 11, z: -10.5, r: 1.1 }),
      Object.freeze({ x: -11, z: 10.5, r: 1.1 }), Object.freeze({ x: 11, z: 10.5, r: 1.1 }),
    ]),
    spawns: Object.freeze([
      Object.freeze({ type: 'azgorath', x: 0, z: -6 }),
      Object.freeze({ type: 'skeleton_warrior', x: -9, z: 2 }), Object.freeze({ type: 'skeleton_warrior', x: 9, z: 2 }),
      Object.freeze({ type: 'skeleton_warrior', x: -8, z: 8 }), Object.freeze({ type: 'skeleton_warrior', x: 8, z: 8 }),
    ]),
  }),
]);

export function floorConfig(floor) {
  const n = Math.floor(num(floor, 1));
  if (n === 0) return VILLAGE;
  return FLOORS[clamp(n, 1, FLOORS.length) - 1];
}

/* ── 아르덴 성 거점 마을(floor 0) — 트리스트럼/로그 캠프식 3D 허브 ─────
   걸어 다가가거나 라벨을 클릭해 상호작용한다. ── */
export const VILLAGE_FACILITIES = Object.freeze([
  Object.freeze({ id: 'forge', name: '대장간', sub: '장비 · 분해', icon: '🔨', x: -9.5, z: -4.5, r: 1.5, hint: '장비 상점 · 장착 · 분해' }),
  Object.freeze({ id: 'alchemist', name: '연금술사', sub: '물약 노점', icon: '⚗', x: 8.5, z: -5, r: 1.3, hint: '물약 보충 · 전투 영약' }),
  Object.freeze({ id: 'merchant', name: '상인 거래소', sub: '세계지도 무역', icon: '⚖', x: 10.5, z: 4.5, r: 1.7, hint: '세계지도 · 시세 · 빚 상환' }),
  Object.freeze({ id: 'board', name: '길드 의뢰 게시판', sub: '현상수배 · 유적 · 호위', icon: '📜', x: -10, z: 5.5, r: 1.2, hint: '길드 의뢰 수락 · 보상 정산' }),
  Object.freeze({ id: 'campfire', name: '모닥불 & 여관', sub: '휴식 · 동료 대화', icon: '🔥', x: -3.5, z: 6.5, r: 1.4, hint: '파티 회복 · 동료들의 조언' }),
  Object.freeze({ id: 'merc', name: '용병 길드', sub: '선술집 · 동료 영입', icon: '🛡', x: -5.5, z: -7.2, r: 1.4, hint: '용병 영입 · 동행 편성 (최대 5인)' }),
  Object.freeze({ id: 'portal', name: '심연의 규열 포탈', sub: '지하묘지 · 피의 회랑 · 보스 레이드', icon: '🌀', x: 0, z: -8.5, r: 2.0, hint: '1·2·3층 심연으로 진입' }),
]);

export const VILLAGE = Object.freeze({
  floor: 0, id: 'village', name: '아르덴 성 거점', en: 'ARDEN SAFEHAVEN', sub: '잿빛 길드의 캠프', theme: 'village', clearOn: 'none', isBoss: false, isVillage: true,
  bounds: Object.freeze({ x: 16, z: 12.5 }), playerStart: Object.freeze({ x: 0, z: 10.5 }), portal: null,
  obstacles: Object.freeze([
    Object.freeze({ x: 0, z: 0.5, r: 2.1 }), // 분수대
    Object.freeze({ x: -9.5, z: -4.5, r: 1.4 }), // 대장jalgan
    Object.freeze({ x: 8.5, z: -5, r: 1.2 }), // 연금술사
    Object.freeze({ x: 10.5, z: 4.5, r: 1.6 }), // 상인 마차
    Object.freeze({ x: -10, z: 5.5, r: 1.0 }), // 의뢰 게시판
    Object.freeze({ x: -3.5, z: 6.5, r: 1.1 }), // 모닥불
    Object.freeze({ x: -5.5, z: -7.2, r: 1.3 }), // 용병 길드 선술집
    Object.freeze({ x: 0, z: -8.5, r: 1.9 }), // 심연 포탈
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

/* ── 용병 길드(선술집) — 은화로 영입하는 일반 용병 4종 ────────── */
export const MAX_ACTIVE_EXTRA = 2; // 기본 3인 + 추가 최대 2명 = 원정대 최대 5인
export const MAX_PARTY = 5;
export const MERCENARIES = Object.freeze({
  kael: Object.freeze({ id: 'kael', name: '카엘', role: '화염술사 · 광역 화염구', icon: '🔥', cost: 220, kind: 'fire', hpBase: 72, atk: 15, def: 2, range: 8.5, keepDist: 6.5, atkCd: 1.7, mult: 0.9, splash: 2.2, moveSpeed: 6.1, color: 0xff6a2a }),
  elise: Object.freeze({ id: 'elise', name: '엘리스', role: '성녀 · 파티 치유/보호막', icon: '✨', cost: 240, kind: 'holy', hpBase: 76, atk: 10, def: 3, range: 8, keepDist: 6.2, atkCd: 1.6, mult: 0.55, healCd: 6.5, moveSpeed: 6.2, color: 0xfff0a0 }),
  garrick: Object.freeze({ id: 'garrick', name: '개릭', role: '중갑 창병 · 관통 돌진', icon: '🛡', cost: 260, kind: 'spear', hpBase: 135, atk: 13, def: 6, range: 3.4, keepDist: 2.0, atkCd: 1.6, mult: 0.85, pierce: 3.6, moveSpeed: 5.7, color: 0x8fa8c8 }),
  raven: Object.freeze({ id: 'raven', name: '다크 레인저', role: '명사수 · 치명타 사격', icon: '🏹', cost: 250, kind: 'arrow', hpBase: 68, atk: 14, def: 2, range: 11, keepDist: 8.2, atkCd: 1.8, mult: 1.05, crit: 0.45, moveSpeed: 6.5, color: 0x6ac86a }),
});
export const MERC_ORDER = Object.freeze(['kael', 'elise', 'garrick', 'raven']);

/* ── 네임드 스토리 동료 3인 — 서사·전용 스킬·성장/호감도 ──────────
   합류: 카엘라(1층 지하묘지 첫 정화) · 세라(2층 피의 회랑 첫 정화) · 발렌(3층 심연 제단 첫 진입) ── */
export const STORY_COMPANIONS = Object.freeze({
  kaela: Object.freeze({ id: 'kaela', name: '카엘라', title: '불꽃의 추방 마법사', icon: '🔥', kind: 'fire', joinFloor: 1, joinText: '추방자 카엘라가 불꽃을 감싸고 합류했다 — “심연의 비밀을 먼저 본 자는 나뿐이야.”', skill: Object.freeze({ name: '용광로 폭발', desc: '광역 화염구 — 주변 적을 함께 태운다' }), persona: '냉소적이지만 동료를 감추지 않는 불꽃 마법사 카엘라. 말투가 직설적이고 비꼬는 듯 하지만 충고는 정확하다.', lines: Object.freeze(['심연은 기다려주지 않아. 발 부터 옮겨.', '이 불꽃, 300년 전에도 이 자리를 태웠지.']), hpBase: 74, atk: 17, def: 2, range: 8.5, keepDist: 6.5, atkCd: 1.65, mult: 1.0, splash: 2.4, moveSpeed: 6.1, color: 0xff5a2a }),
  sera: Object.freeze({ id: 'sera', name: '세라', title: '잿빛 성소의 치유사', icon: '✨', kind: 'holy', joinFloor: 2, joinText: '잿빛 성소에서 풀려난 치유사 세라가 성호를 그리며 합류했다 — “살아 있는 한, 다시 일으켜 드릴게요.”', skill: Object.freeze({ name: '재의 축복', desc: '파티 치유 + 보호막' }), persona: '다정하고 차분한 잿빛 성소의 치유사 세라. 모두를 무사히 살려 돌아가겠다고 다짐한다.', lines: Object.freeze(['피의 회랑은 치유사가 없으면 반드시 무너져요.', '아셀 님, 피가 너무 많이 빠졌어요. 제 뒤에 계세요.']), hpBase: 78, atk: 10, def: 3, range: 8, keepDist: 6.2, atkCd: 1.6, mult: 0.55, healCd: 5.5, moveSpeed: 6.2, color: 0xfff0a0 }),
  valen: Object.freeze({ id: 'valen', name: '발렌', title: '몰락한 기사단 창병', icon: '🛡', kind: 'spear', joinFloor: 3, joinText: '몰락한 기사단의 마지막 창병 발렌이 창을 높이 들었다 — “이 창은 아즈고라스를 찌르기 위해 남겨두었소.”', skill: Object.freeze({ name: '은빛 관통창', desc: '전방의 적을 꿰뚫는 관통 창술' }), persona: '무뚝뚝한 몰락 기사단의 마지막 창병 발렌. 기사도와 명예를 중시하며 보스 아즈고라스를 개인 원수로 여긴다.', lines: Object.freeze(['아즈고라스… 그 이름은 내 스승을 삼켰다.', '방패 뒤로 숨지 마라. 창은 앞으로 나가는 자의 것이다.']), hpBase: 140, atk: 14, def: 6, range: 3.4, keepDist: 2.0, atkCd: 1.55, mult: 0.9, pierce: 3.8, moveSpeed: 5.7, color: 0x9fb8d8 }),
});
export const COMPANION_ORDER = Object.freeze(['kaela', 'sera', 'valen']);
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

/** 지금 원정대에 동행하는 추가 아군(스토리 동료 + 고용 용병) 스팩 목록. */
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

/* ── 드롭 — 등급 확률 · 은화 · 강화석 · 전설 확정(보스) ───────── */
export const DROP_TABLES = Object.freeze({
  skeleton: Object.freeze({ none: 0.70, common: 0.24, rare: 0.055, legendary: 0.005, silver: Object.freeze([4, 12]), stoneMin: 0, stoneMax: 1, stoneChance: 0.22 }),
  champion: Object.freeze({ none: 0.22, common: 0.32, rare: 0.39, legendary: 0.07, silver: Object.freeze([30, 60]), stoneMin: 1, stoneMax: 2, stoneChance: 1 }),
  demon: Object.freeze({ none: 0.33, common: 0.32, rare: 0.28, legendary: 0.07, silver: Object.freeze([18, 40]), stoneMin: 1, stoneMax: 2, stoneChance: 1 }),
  boss: Object.freeze({ none: 0, common: 0, rare: 0, legendary: 1, silver: Object.freeze([900, 1500]), stoneMin: 8, stoneMax: 12, stoneChance: 1 }),
});

/** 등급 주사위 — luck 1당 none을 1%p 줄여 상위 등급으로 돌린다(상한 luck 10). */
export function rollDropGrade(rng, source = 'skeleton', luck = 0) {
  const t = DROP_TABLES[source] || DROP_TABLES.skeleton;
  if (t.legendary >= 1) return 'legendary';  const lk = clamp(Math.floor(num(luck)), 0, 10);
  const none = Math.max(0.05, t.none - lk * 0.01);
  const freed = t.none - none;
  const w = { none, common: t.common + freed * 0.45, rare: t.rare + freed * 0.4, legendary: t.legendary + freed * 0.15 };
  let roll = rngValue(rng);
  for (const g of ['none', 'common', 'rare', 'legendary']) {
    if (roll < w[g]) return g;
    roll -= w[g];
  }
  return 'none';
}

export function rollDrop(rng, { source = 'skeleton', luck = 0 } = {}) {
  const grade = rollDropGrade(rng, source, luck);
  if (grade === 'none') return { grade: null, itemId: null };
  const pool = dungeonGearByGrade(grade);
  if (!pool.length) return { grade: null, itemId: null };
  const item = pool[Math.min(pool.length - 1, Math.floor(rngValue(rng) * pool.length))];
  return { grade, itemId: item.id };
}

/** 적 처치 1회의 전리품(결정론) — fsm DUNGEON_KILL이 호출하고 pendingDrops로 바닥에 떨어진다. */
export function rollKillLoot(rng, enemyType, { luck = 0 } = {}) {
  const enemy = ENEMIES[enemyType] || ENEMIES.skeleton_warrior;
  const t = DROP_TABLES[enemy.drop] || DROP_TABLES.skeleton;
  const silver = t.silver[0] + Math.floor(rngValue(rng) * (t.silver[1] - t.silver[0] + 1));
  let stones = 0;
  if (t.stoneChance >= 1 || rngValue(rng) < t.stoneChance) {
    stones = t.stoneMin + Math.floor(rngValue(rng) * (t.stoneMax - t.stoneMin + 1));
  }
  const drop = rollDrop(rng, { source: enemy.drop, luck });
  return { silver, stones, grade: drop.grade, itemId: drop.itemId };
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
  return inst ? { uid: inst.uid, item: getDungeonGear(inst.itemId) } : null;
}

export function isEquippedUid(dungeon, uid) {
  return DUNGEON_SLOTS.some((s) => dungeon.equipped[s] === uid);
}

/** 장착 비교 — 후보를 끼우면 스탯이 어떻게 바뀌는지(현재 장착 대비). */
export function compareWithEquipped(dungeon, uid) {
  const inst = findInstance(dungeon, uid);
  const item = inst ? getDungeonGear(inst.itemId) : null;
  if (!item) return null;
  const cur = equippedItemFor(dungeon, item.slot);
  const a = cur && cur.item ? cur.item.stats : {};
  const b = item.stats || {};
  const diff = {};
  for (const k of STAT_KEYS) diff[k] = Math.round((num(b[k]) - num(a[k])) * 1000) / 1000;
  return { slot: item.slot, current: cur ? cur.item : null, candidate: item, diff, score: Math.round((itemScore(item) - (cur && cur.item ? itemScore(cur.item) : 0)) * 10) / 10 };
}

/** 장비 분해 보상 합계(참고용). */
export function salvageSummary(dungeon) {
  let silver = 0, stones = 0, count = 0;
  for (const inst of dungeon.inventory || []) {
    const item = getDungeonGear(inst.itemId);
    if (!item || isEquippedUid(dungeon, inst.uid)) continue;
    const v = salvageValue(item);
    silver += v.silver; stones += v.stones; count += 1;
  }
  return { silver, stones, count };
}
