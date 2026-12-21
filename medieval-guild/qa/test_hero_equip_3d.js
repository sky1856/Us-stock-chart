// test_hero_equip_3d.js — ⚔️ v2 가방 3D 영웅 장비 리졸버 · v4.6 화염·오라 매핑 · 비율 리거 단위 QA
// 실행: node --experimental-default-type=module medieval-guild/qa/test_hero_equip_3d.js
//
// (v1 의 원시 파츠 디스크립터 테스트는 v2 에서 실제 3D 영웅 + v4.6 셰이더로 교체되며 이 테스트로 대체됐다.)
//
// 검증 범위:
//   1) 상수·소켓·스타일·속성 5종·등급 5단계 정규화
//   2) resolveHeroEquip — 일반/희귀/전설/속성 트리거 → hero3d setEquip 입력 + v4.6 화염(프리셋·소켓)·오라(element·강도)
//   3) 속성 우선순위(동급이면 무기 > 몸통 > 머리) · 전설+무속성 기본값 · 잘못된 입력 reject
//   4) resolveBagLoadout — 가방 6슬롯 장비(본편 DUNGEON_GEAR id) → 계획
//   5) flameFitFor — 무기 종류별 화염 소켓·배율(v4.6 FLAME_SCALE_RANGE 안)
//   6) hero_proportions_v48 — 6.5~7등신 비율 리거(머리 0.78배·다리/허리 연장·슬림화) 적용/원복(가짜 리그)
//   7) 기존 팩 데이터 매핑 회귀 — weapons_pack3 · armor_pack3 · offhand_pack4 · equipment_catalog · rules DUNGEON_GEAR

import {
  HERO_EQUIP_3D_SOURCE, HERO_EQUIP_3D_VERSION, SOCKET_IDS, SOCKET_ATTACH, SOCKET_LABEL_KO,
  HEAD_STYLES, SHOULDER_STYLES, TORSO_STYLES, BACK_STYLES, HAND_STYLES, ALLOWED_STYLES_FOR_TEST,
  RARITY_IDS, RARITY_TIER, ELEMENT_IDS, ELEMENT_VFX, LEGENDARY_DEFAULT_AURA_ELEMENT, LEGENDARY_DEFAULT_FLAME_PRESET,
  PACK_ITEM_LIST, PACK_ITEM_MAP, KNOWN_NO_3D_SOCKET_GEAR, FLAME_SOCKET_FIT,
  normalizeRarity, normalizeElement, normalizeClassId, mapPackItem, isKnownNo3dSocketGear, weaponStyleOf,
  resolveHeroEquip, resolveBagLoadout, flameFitFor, describePlan,
} from '../src/dungeon/hero_equip_3d.js';
import {
  HERO_PROPORTION_SOURCE, HERO_REST, HERO_PROPORTION_PRESET, applyHeroProportions, resetHeroProportions,
} from '../src/dungeon/hero_proportions_v48.js';
import { WEAPONS_PACK3 } from '../src/rpg/items_3d_weapons_pack3.js';
import { ITEMS as ARMOR_PACK3 } from '../src/rpg/items_3d_armor_pack3.js';
import { ITEMS as OFFHAND_PACK4 } from '../src/dungeon/offhand_pack4_v43.js';
import { EQUIPMENT_CATALOG } from '../src/dungeon/equipment_3d_v43_catalog.js';
import { DUNGEON_GEAR } from '../src/dungeon/rules.js';
import { helmShapeOf, armorShapeOf, glovesShapeOf, bootsShapeOf, weaponShapeOf } from '../src/dungeon/bag_hero_gear_presets.js';
import { V83_BLOCK } from '../src/dungeon/gear_variety_v83.js';

// v83 다종 장비 — bag_hero_gear_3d.js 가 부착하는 v83 블록으로 매핑되는지
function v83BlockOf(g) {
  if (!g || !String(g.id).startsWith('dg_v83_')) return null;
  if (g.slot === 'helmet') return V83_BLOCK.helm[helmShapeOf(g)] || null;
  if (g.slot === 'armor') return V83_BLOCK.armor[armorShapeOf(g)] || null;
  if (g.slot === 'gloves') return V83_BLOCK.glovesL[glovesShapeOf(g)] || null;
  if (g.slot === 'boots') return V83_BLOCK.bootsL[bootsShapeOf(g)] || null;
  if (g.slot === 'weapon') return weaponShapeOf(g) ? V83_BLOCK.weapon[weaponShapeOf(g)] : null;
  return null;
}

let pass = 0; let fail = 0; const failures = [];
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name); console.log('FAIL: ' + name); }
}
function eq(a, b, msg) { check(msg + ' (' + JSON.stringify(a) + ')', JSON.stringify(a) === JSON.stringify(b)); }

/* ════════════ 0. 상수/구조 ════════════ */
eq(SOCKET_IDS, ['head', 'shoulderL', 'shoulderR', 'torso', 'back', 'handR', 'handL'], '소켓 7종');
check('source tag', HERO_EQUIP_3D_SOURCE === 'hero_equip_3d' && /^2\./.test(HERO_EQUIP_3D_VERSION));
for (const s of SOCKET_IDS) {
  check(`attach ${s}`, !!SOCKET_ATTACH[s] && typeof SOCKET_ATTACH[s].joint === 'string' && typeof SOCKET_LABEL_KO[s] === 'string');
}
eq(RARITY_IDS, ['common', 'uncommon', 'rare', 'epic', 'legendary'], '등급 5단계');
eq(Object.keys(RARITY_TIER), RARITY_IDS, '등급 tier 키');
check('등급 tier 단조', RARITY_TIER.common < RARITY_TIER.uncommon && RARITY_TIER.uncommon < RARITY_TIER.rare && RARITY_TIER.rare < RARITY_TIER.epic && RARITY_TIER.epic < RARITY_TIER.legendary);
eq(ELEMENT_IDS, ['flame', 'frost', 'arcane', 'shadow', 'holy'], '속성 5종');
for (const e of ELEMENT_IDS) {
  check(`ELEMENT_VFX ${e}`, !!ELEMENT_VFX[e] && typeof ELEMENT_VFX[e].flamePreset === 'string' && ELEMENT_VFX[e].auraElement === e);
}
check('v4.6 화염 프리셋 4색 사용', new Set(ELEMENT_IDS.map((e) => ELEMENT_VFX[e].flamePreset)).size === 4
  && ['inferno', 'soul', 'cursed', 'holy'].every((p) => ELEMENT_IDS.some((e) => ELEMENT_VFX[e].flamePreset === p)));
for (const list of [HEAD_STYLES, SHOULDER_STYLES, TORSO_STYLES, BACK_STYLES, HAND_STYLES]) {
  check('스타일 목록 id 유일', new Set(list.map((s) => s.id)).size === list.length);
}
for (const s of HAND_STYLES) check(`hand kind ${s.id}`, s.kind === 'weapon' ? ['sword', 'greatsword', 'axe', 'daggers', 'bow', 'staff'].includes(s.weaponKind) : s.weaponKind === null);

/* ════════════ 1. 정규화 ════════════ */
eq(RARITY_IDS.map(normalizeRarity), RARITY_IDS, 'normalizeRarity 5단계');
eq(normalizeRarity('전설'), 'legendary', '한글 전설');
eq(normalizeRarity('magic'), 'uncommon', 'magic→uncommon');
eq(normalizeRarity('??'), null, '알 수 없는 등급 null');
eq(ELEMENT_IDS.map((e) => normalizeElement(e)), ELEMENT_IDS, 'normalizeElement 5종');
eq(normalizeElement('fire'), 'flame', 'fire→flame');
eq(normalizeElement('냉기'), 'frost', '냉기→frost');
eq(normalizeElement('번개'), 'arcane', '번개→arcane');
eq(normalizeElement('신성'), 'holy', '신성→holy');
eq(normalizeElement(''), null, '빈 속성 null');
eq(normalizeElement('plasma'), null, '알 수 없는 속성 null');
eq(['warrior', 'knight', 'ranger', 'rogue', 'mage', 'assassin'].map(normalizeClassId), ['warrior', 'warrior', 'archer', 'assassin', 'mage', 'assassin'], '직업 별칭 정규화');
eq(normalizeClassId('nope'), null, '알 수 없는 직업 null');
eq(mapPackItem('dg_l_hellfire').element, 'flame', 'mapPackItem hellfire flame');
check('mapPackItem 미존재 null', mapPackItem('zzz') === null);
check('no3d 목록 제외', isKnownNo3dSocketGear('dg_c_gloves') && !isKnownNo3dSocketGear('dg_l_hellfire'));
eq(PACK_ITEM_LIST.length, PACK_ITEM_MAP && Object.keys(PACK_ITEM_MAP).length, 'PACK 목록·맵 크기 일치');

/* ════════════ 2. resolveHeroEquip — 일반/전설/속성 ════════════ */
const plain = resolveHeroEquip({ classId: 'warrior', head: 'cap', torso: 'chainmail', handR: 'sword', handL: 'shield', back: 'short_cloak' });
check('일반: ok', plain.ok === true);
check('일반: 트리거 없음', plain.trigger.active === false && plain.trigger.auraElement === null && plain.trigger.intensity === 0);
check('일반: 무기 화염 없음', plain.flame.active === false && plain.flame.preset === null);
eq(plain.heroEquip, { weaponKind: 'sword', armorGrade: 'common', helmKind: 'leather', legendary: false, weaponStyle: 'sword', maxArmorTier: 0 }, '일반: hero3d setEquip 입력');

const legFlame = resolveHeroEquip({
  classId: 'warrior', gender: 'M',
  head: { style: 'crown', rarity: 'legendary', element: 'flame' },
  torso: { style: 'paladin', rarity: 'legendary', element: 'flame' },
  handR: { style: 'greatsword', rarity: 'legendary', element: 'flame' },
  handL: { style: 'shield', rarity: 'legendary', element: 'flame', auraTrigger: false },
});
check('전설+화염: 트리거', legFlame.trigger.active && legFlame.trigger.hasLegendary && legFlame.trigger.hasElement && legFlame.trigger.element === 'flame');
check('전설+화염: 오라 element', legFlame.trigger.auraElement === 'flame' && legFlame.trigger.intensity > 0.9 && legFlame.trigger.intensity <= 2);
check('전설+화염: 무기 화염', legFlame.flame.active === true && legFlame.flame.preset === 'inferno' && legFlame.flame.socket === 'R_SwordSocket' && legFlame.flame.intensity > 0.8);
eq(legFlame.heroEquip, { weaponKind: 'greatsword', armorGrade: 'legendary', helmKind: 'horn', legendary: true, weaponStyle: 'greatsword', maxArmorTier: 4 }, '전설+화염: hero3d setEquip 입력');
check('전설+화염: auraTrigger:false 손패는 트리거 소스에서 제외', !legFlame.trigger.sources.includes('handL'));

// 속성 5종 → v4.6 프리셋 매핑 (같은 spec 형태로 element 만 교체)
const expectPreset = { flame: 'inferno', frost: 'soul', arcane: 'cursed', shadow: 'cursed', holy: 'holy' };
for (const el of ELEMENT_IDS) {
  const p = resolveHeroEquip({ classId: 'warrior', handR: { style: 'sword', rarity: 'epic', element: el } });
  check(`속성 ${el}: 무기 화염 프리셋 ${expectPreset[el]}`, p.flame.active === true && p.flame.preset === expectPreset[el]);
  check(`속성 ${el}: 오라 element ${el}`, p.trigger.active === true && p.trigger.auraElement === el);
  check(`속성 ${el}: 영웅(epic) hero3d armorGrade rare 매핑`, p.heroEquip.legendary === false);
}
// 전설이지만 속성 없음 → 무기 화염 기본(지옥불), 오라 기본(성스러움)
const legNoEl = resolveHeroEquip({ classId: 'warrior', handR: { style: 'sword', rarity: 'legendary', element: null } });
check('전설 무속성: 무기 화염 기본', legNoEl.flame.active && legNoEl.flame.preset === LEGENDARY_DEFAULT_FLAME_PRESET && legNoEl.trigger.auraElement === LEGENDARY_DEFAULT_AURA_ELEMENT);
// 일반 장비는 무기 화염/오라 없음
const commonSword = resolveHeroEquip({ classId: 'warrior', handR: { style: 'sword', rarity: 'common', element: null } });
check('일반 무기: VFX 없음', commonSword.flame.active === false && commonSword.trigger.active === false);
// 희귀 속성 무기: 전설이 아니어도 속성이 있으면 화염·오라 활성
const rareFlame = resolveHeroEquip({ classId: 'warrior', handR: { style: 'sword', rarity: 'rare', element: 'flame' } });
check('희귀 속성 무기: 화염·오라 활성', rareFlame.flame.active && rareFlame.trigger.active && rareFlame.trigger.hasLegendary === false && rareFlame.trigger.element === 'flame');
// 속성 우선순위: 동급(legendary)이면 무기 속성이 머리/몸통 속성보다 우선
const prio = resolveHeroEquip({
  classId: 'warrior',
  head: { style: 'crown', rarity: 'legendary', element: 'shadow' },
  torso: { style: 'paladin', rarity: 'legendary', element: 'frost' },
  handR: { style: 'greatsword', rarity: 'legendary', element: 'flame' },
});
check('속성 우선순위: 무기(flame) > 몸통·머리', prio.trigger.element === 'flame' && prio.trigger.auraElement === 'flame' && prio.flame.preset === 'inferno');
// 등급이 높은 속성이 무기보다 우선 (epic 무기 vs legendary 몸통)
const prioTier = resolveHeroEquip({
  classId: 'warrior',
  torso: { style: 'paladin', rarity: 'legendary', element: 'frost' },
  handR: { style: 'sword', rarity: 'epic', element: 'flame' },
});
check('속성 우선순위: 등급 우선(legendary frost > epic flame)', prioTier.trigger.element === 'frost' && prioTier.flame.element === 'flame' && prioTier.flame.preset === 'inferno');
// 팩 아이템 items 경로
const byItems = resolveHeroEquip({ classId: 'warrior', items: ['dg_l_hellfire', 'dg_l_crown', 'dg_l_cuirass'] });
check('items 경로: 파괴자+왕관+판금', byItems.ok && byItems.slots.handR.style === 'greatsword' && byItems.slots.head.style === 'crown' && byItems.slots.torso.style === 'paladin');
check('items 경로: 전설+화염', byItems.trigger.hasLegendary && byItems.trigger.element === 'flame' && byItems.flame.preset === 'inferno');
// 잘못된 입력 → reject, ok:false
const bad = resolveHeroEquip({ head: 'xyz', handR: { style: 'sword', rarity: 'mythic' }, randomSlot: 'x', items: ['unknown_item', 'dg_c_gloves'] });
check('잘못된 입력: ok:false + rejected', bad.ok === false && bad.rejected.length >= 4);
check('잘못된 입력: rejected 사유 포함', bad.rejected.some((r) => /unknown_style/.test(r.reason)) && bad.rejected.some((r) => /unknown_rarity/.test(r.reason)) && bad.rejected.some((r) => r.reason === 'unknown_pack_item') && bad.rejected.some((r) => r.reason === 'no_3d_socket') && bad.rejected.some((r) => r.reason === 'unknown_slot'), bad.rejected);
const badEl = resolveHeroEquip({ handR: { style: 'sword', rarity: 'rare', element: 'plasma' } });
check('잘못된 입력: 알 수 없는 속성 reject', badEl.ok === false && badEl.rejected.some((r) => /unknown_element/.test(r.reason)) && badEl.flame.active === false && badEl.trigger.active === false, badEl.rejected);
check('null/비객체 spec 안전', resolveHeroEquip(null).ok === true && resolveHeroEquip(42).ok === true);
// 입력 무변경
const specIn = { classId: 'warrior', handR: { style: 'sword', rarity: 'rare', element: 'flame' } };
const snap = JSON.stringify(specIn); resolveHeroEquip(specIn); check('입력 무변경', JSON.stringify(specIn) === snap);
// 결과 동결
check('결과 Object.isFrozen', Object.isFrozen(legFlame) && Object.isFrozen(legFlame.trigger) && Object.isFrozen(legFlame.slots) && Object.isFrozen(legFlame.heroEquip));

/* ════════════ 3. resolveBagLoadout — 가방 6슬롯 장비 ════════════ */
const bagGear = {
  weapon: { id: 'dg_l_hellfire', grade: 'legendary', name: '지옥불 파괴자' },
  helmet: { id: 'dg_l_crown', grade: 'legendary', name: '심연의 왕관 투구' },
  armor: { id: 'dg_l_cuirass', grade: 'legendary', name: '불타는 심장 판금' },
  gloves: { id: 'dg_l_grip', grade: 'legendary', name: '아즈고라스의 손아귀' },
  ring: { id: 'dg_l_signet', grade: 'legendary', name: '잿빛 군주 인장' },
  boots: { id: 'dg_l_treads', grade: 'legendary', name: '심연의 군화' },
};
const bagPlan = resolveBagLoadout({ cls: 'warrior', gender: 'M', gear: bagGear });
check('가방 로드아웃: ok', bagPlan.ok === true && bagPlan.classId === 'warrior' && bagPlan.gender === 'M');
eq(bagPlan.heroEquip, { weaponKind: 'greatsword', armorGrade: 'legendary', helmKind: 'horn', legendary: true, weaponStyle: 'greatsword', maxArmorTier: 4 }, '가방 로드아웃: hero3d setEquip 입력');
check('가방 로드아웃: 무기 화염 inferno', bagPlan.flame.active && bagPlan.flame.preset === 'inferno' && bagPlan.flame.socket === 'R_SwordSocket');
check('가방 로드아웃: 오라 flame(무기 속성 우선)', bagPlan.trigger.auraElement === 'flame' && bagPlan.trigger.intensity > 0.9);
check('가방 로드아웃: 무기·머리·몸통 슬롯 스타일', bagPlan.slots.handR.style === 'greatsword' && bagPlan.slots.head.style === 'crown' && bagPlan.slots.torso.style === 'paladin');
check('describePlan 문자열', describePlan(bagPlan).includes('지옥불 파괴자') && describePlan(bagPlan).includes('심연의 왕관 투구'));
// 빈 가방(무기 없음) → 전사 기본 검, VFX 없음
const emptyBag = resolveBagLoadout({ cls: 'warrior', gender: 'F', gear: {} });
check('빈 가방: 전사 기본 검 · VFX 없음', emptyBag.heroEquip.weaponKind === 'sword' && emptyBag.heroEquip.armorGrade === 'common' && emptyBag.flame.active === false && emptyBag.trigger.active === false && emptyBag.gender === 'F');
// 직업 별칭(ranger → archer / rogue → assassin) 게임 표기
const rangerBag = resolveBagLoadout({ classId: 'ranger', gender: 'F', gear: { weapon: { id: 'gale_longbow', grade: 'legendary' } } });
check('궁수(ranger 별칭): bow · legendary · 무속성 기본 VFX', rangerBag.classId === 'archer' && rangerBag.heroEquip.weaponKind === 'bow' && rangerBag.heroEquip.legendary === true && rangerBag.flame.preset === LEGENDARY_DEFAULT_FLAME_PRESET);
const rogueBag = resolveBagLoadout({ classId: 'rogue', gear: { weapon: { id: 'twin_daggers_umbra', grade: 'legendary' } } });
check('암살자(rogue 별칭): 쌍단검 shadow · cursed · 오라 shadow', rogueBag.classId === 'assassin' && rogueBag.heroEquip.weaponKind === 'daggers' && rogueBag.flame.preset === 'cursed' && rogueBag.trigger.auraElement === 'shadow' && rogueBag.slots.handL && rogueBag.slots.handL.style === 'dagger');
const mageBag = resolveBagLoadout({ classId: 'mage', gear: { weapon: { id: 'rune_staff_azgorath', grade: 'legendary' } } });
check('마법사: staff · arcane · curse 프리셋', mageBag.heroEquip.weaponKind === 'staff' && mageBag.trigger.element === 'arcane' && mageBag.flame.preset === 'cursed');
// 희귀 무기(속성) + 일반 갑옷
const rareBag = resolveBagLoadout({ cls: 'warrior', gear: { weapon: { id: 'dg_r_ember', grade: 'rare' }, armor: { id: 'dg_c_mail', grade: 'common' } } });
check('희귀 화염 무기(잿불 장검): 화염·오라 활성, armorGrade common', rareBag.flame.active === true && rareBag.flame.preset === 'inferno' && rareBag.trigger.auraElement === 'flame' && rareBag.heroEquip.armorGrade === 'common');
// 장갑/장화 전설이 몸통보다 높은 등급 → armorGrade 반영
const bootsBag = resolveBagLoadout({ cls: 'warrior', gear: { weapon: { id: 'dg_c_sword', grade: 'common' }, armor: { id: 'dg_c_mail', grade: 'common' }, boots: { id: 'dg_l_treads', grade: 'legendary' } } });
check('전설 장화: legendary 승격', bootsBag.heroEquip.legendary === true && bootsBag.trigger.active === true);
// weaponStyleOf 추측
eq(weaponStyleOf({ id: 'x', name: '심연 대검' }, 'warrior'), 'greatsword', 'weaponStyleOf 대검');
eq(weaponStyleOf({ id: 'x', en: 'FROST LONGBOW' }, 'archer'), 'bow', 'weaponStyleOf bow');
eq(weaponStyleOf(null, 'mage'), 'staff', 'weaponStyleOf 직업 기본');
check('미지의 grade reject', resolveBagLoadout({ cls: 'warrior', gear: { weapon: { id: 'dg_c_sword', grade: 'weird' } } }).ok === false);

/* ════════════ 4. flameFitFor — v4.6 weapon 리본 배율·소켓 ════════════ */
for (const kind of ['sword', 'greatsword', 'axe', 'daggers', 'bow', 'staff']) {
  const fit = flameFitFor(kind);
  check(`flameFit ${kind}: R_SwordSocket · scale 0.25~4`, fit.socket === 'R_SwordSocket' && fit.scale >= 0.25 && fit.scale <= 4 && Number.isFinite(fit.guardY) && Number.isFinite(fit.roll) && Number.isFinite(fit.offsetX));
}
check('flameFit 미지 kind → sword 기본', JSON.stringify(flameFitFor('zzz')) === JSON.stringify(FLAME_SOCKET_FIT.sword));
check('검·대검은 칼끝이 아래(-Y)로 뒤집힘(roll=π)', Math.abs(FLAME_SOCKET_FIT.sword.roll - Math.PI) < 1e-9 && Math.abs(FLAME_SOCKET_FIT.greatsword.roll - Math.PI) < 1e-9);
check('활·지팡이는 세로(+Y) 유지(roll=0)', FLAME_SOCKET_FIT.bow.roll === 0 && FLAME_SOCKET_FIT.staff.roll === 0);

/* ════════════ 5. hero_proportions_v48 — 6.5~7등신 비율 리거 ════════════ */
class V3 {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s) { return this.set(s, s, s); }
  toArray() { return [this.x, this.y, this.z]; }
  fromArray(a) { return this.set(a[0], a[1], a[2]); }
}
function mockRig() {
  const mk = (px, py, pz) => ({ position: new V3(px, py, pz), scale: new V3(1, 1, 1), quaternion: { toArray: () => [0, 0, 0, 1], fromArray() {} }, userData: {} });
  return { nodes: {
    Pelvis: mk(0, 0.955, 0), Spine: mk(0, 0.135, 0), Chest: mk(0, 0.17, 0.005), Neck: mk(0, 0.325, 0), Head: mk(0, 0.07, 0.007),
    L_Thigh: mk(0.105, -0.015, 0), R_Thigh: mk(-0.105, -0.015, 0), L_Shin: mk(0, -0.44, 0), R_Shin: mk(0, -0.44, 0),
    L_UpperArm: mk(0.1, -0.055, 0.005), R_UpperArm: mk(-0.1, -0.055, 0.005), L_Forearm: mk(0, -0.3, 0), R_Forearm: mk(0, -0.3, 0),
  } };
}
check('비율 상수: 머리 0.78배', HERO_PROPORTION_PRESET.headScale === 0.78);
check('비율 상수: 다리·허리 연장', HERO_PROPORTION_PRESET.thighStretch > 1 && HERO_PROPORTION_PRESET.waistStretch > 1);
check('비율 상수: 상체·팔다리 슬림', HERO_PROPORTION_PRESET.torsoScaleXZ < 1 && HERO_PROPORTION_PRESET.limbSlim < 1);
check('source tag', HERO_PROPORTION_SOURCE === 'hero_proportions_v48');
const rig = mockRig();
const m = applyHeroProportions(rig);
check('비율 적용: applied', m.applied === true && m.nodesTouched.length >= 9);
check('비율 적용: 다리 Y 스트레치', Math.abs(rig.nodes.L_Thigh.scale.y - HERO_PROPORTION_PRESET.thighStretch) < 1e-9 && Math.abs(rig.nodes.R_Thigh.scale.y - HERO_PROPORTION_PRESET.thighStretch) < 1e-9);
check('비율 적용: 허리 Y 스트레치', Math.abs(rig.nodes.Spine.scale.y - HERO_PROPORTION_PRESET.waistStretch) < 1e-9);
// 실효 머리 스케일 = Spine.xz * Chest.xz * Head.xz = 0.78 (상속 상쇄 검증)
const effX = rig.nodes.Spine.scale.x * rig.nodes.Chest.scale.x * rig.nodes.Head.scale.x;
const effY = rig.nodes.Spine.scale.y * rig.nodes.Chest.scale.y * rig.nodes.Head.scale.y;
const effZ = rig.nodes.Spine.scale.z * rig.nodes.Chest.scale.z * rig.nodes.Head.scale.z;
check('비율 적용: 실효 머리 스케일 0.78 균일', Math.abs(effX - 0.78) < 1e-6 && Math.abs(effY - 0.78) < 1e-6 && Math.abs(effZ - 0.78) < 1e-6);
check('비율 적용: liftY > 0 (다리 연장 보정)', m.liftY > 0.05 && Math.abs(m.liftY - (HERO_REST.thighY + HERO_REST.shinY) * (HERO_PROPORTION_PRESET.thighStretch - 1)) < 1e-9);
check('비율 적용: 머리 높이 0.78배', Math.abs(m.headHeight - (HERO_REST.headTopY - HERO_REST.headChinY) * 0.78) < 1e-9);
check('비율 적용: 총신장 > 1.9m · headRatio 8~10', m.totalHeight > 1.9 && m.headRatio > 8 && m.headRatio < 10);
// 멱등 — 두 번 적용해도 같은 값(rest 스냅샷 기준 재계산)
const m2 = applyHeroProportions(rig);
check('비율 재적용 멱등', Math.abs(m2.liftY - m.liftY) < 1e-9 && Math.abs(rig.nodes.Head.scale.x - effX / (rig.nodes.Spine.scale.x * rig.nodes.Chest.scale.x)) < 1e-6);
// 원복
check('reset 후 원복', resetHeroProportions(rig) === true && rig.nodes.L_Thigh.scale.y === 1 && rig.nodes.Spine.scale.y === 1 && rig.nodes.Head.scale.x === 1 && rig.nodes.Spine.scale.x === 1);
// 잘못된 입력 안전
check('null 리그 안전', applyHeroProportions(null).applied === false && resetHeroProportions(null) === false);

/* ════════════ 6. 기존 팩 데이터 매핑 회귀 ════════════ */
const packIds = {
  weapons_pack3: (WEAPONS_PACK3.list || WEAPONS_PACK3 || []).map((w) => w.id),
  armor_pack3: (ARMOR_PACK3.list || ARMOR_PACK3 || []).map((w) => w.id),
  offhand_pack4: (OFFHAND_PACK4.list || OFFHAND_PACK4 || []).map((w) => w.id),
  equipment_catalog: (EQUIPMENT_CATALOG || []).map((w) => w.id),
  dungeon_gear: DUNGEON_GEAR.map((w) => w.id),
};
let mapped = 0; let unmapped = [];
for (const [src, ids] of Object.entries(packIds)) {
  for (const id of ids) {
    if (mapPackItem(id)) mapped += 1;
    else if (isKnownNo3dSocketGear(id)) { /* 기존 예외 9종 */ }
    else if (v83BlockOf(DUNGEON_GEAR.find((x) => x.id === id))) mapped += 1; // v83 다종 장비(QQQ1~4·무기팩2)
    else unmapped.push(src + ':' + id);
  }
}
check('기존 팩 전 품목(3D 소켓 대상) 매핑', unmapped.length === 0 && mapped >= 40);
const v83Ids = DUNGEON_GEAR.filter((g) => String(g.id).startsWith('dg_v83_')).map((g) => g.id);
check('v83 다종 장비 26종 전부 v83 3D 블록 매핑', v83Ids.length === 26 && v83Ids.every((id) => !!v83BlockOf(DUNGEON_GEAR.find((x) => x.id === id))));
check('KNOWN_NO_3D_SOCKET_GEAR 9종', KNOWN_NO_3D_SOCKET_GEAR.length === 9);
for (const row of PACK_ITEM_LIST) {
  for (const piece of row.pieces) {
    check(`pack ${row.id} 스타일 유효`, ALLOWED_STYLES_FOR_TEST[piece.socket].includes(piece.style));
  }
  check(`pack ${row.id} 등급 유효`, RARITY_IDS.includes(row.rarity));
  if (row.element !== null) check(`pack ${row.id} 속성 유효`, ELEMENT_IDS.includes(row.element));
}

console.log(`\nTOTAL ${pass}/${pass + fail} PASS` + (fail ? ` · FAIL ${fail}: ${failures.slice(0, 8).join(' | ')}` : ''));
if (typeof process !== 'undefined' && process.exitCode !== undefined) process.exitCode = fail ? 1 : 0;
