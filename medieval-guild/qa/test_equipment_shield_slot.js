// test_equipment_shield_slot.js — equipment_shield_slot.js 단위 테스트 (MUSE, 블록 DD3)
// 실행: node medieval-guild/qa/test_equipment_shield_slot.js
import {
  MAIN_EQUIP_SLOTS, EXTENDED_EQUIP_SLOTS, SHIELD_SLOT, SHIELD_SOCKET,
  normalizeEquipSlot, isMainEquipSlot, isShieldSlot, toCompareSlot, fromCompareSlot,
  resolveCatalogTemplate, resolveItemGrade, shieldAllowedWithWeapon,
  normalizeShieldEquipment, migrateLegacyDungeon, toLegacyEquipped,
  shieldSocketBinding, planEquip, planEquipShield, planUnequip,
  INTEGRATION_PROPOSAL, SHIELD_BINDING_POLICY,
} from '../src/equipment_shield_slot.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const hasIssue = (r, code) => r.issues.some((i) => i.code === code);

// 카탈로그 픽스처: 본편 DUNGEON_GEAR 형태 + 방패/양손 무기 제안 항목.
const CATALOG = [
  { id: 'dg_c_sword', slot: 'weapon', grade: 'common', hands: 1, stats: { atk: 4 } },
  { id: 'dg_r_axe', slot: 'weapon', grade: 'rare', hands: 2, stats: { atk: 11 } },
  { id: 'dg_l_doom', slot: 'weapon', grade: 'legendary', twoHanded: true, stats: { atk: 19 } },
  { id: 'dg_c_helm', slot: 'helmet', grade: 'common', stats: { def: 1 } },
  { id: 'dg_c_mail', slot: 'armor', grade: 'common', stats: { def: 3 } },
  { id: 'dg_sh_wood', slot: 'shield', grade: 'common', stats: { def: 2, hp: 10 } },
  { id: 'dg_sh_iron', slot: 'offhand', grade: 'rare', stats: { def: 5, hp: 24 } },
  { id: 'dg_sh_salt', slot: 'shield', grade: 'legendary', stats: { def: 9, hp: 50 } },
  { id: 'dg_sh_nograde', slot: 'shield', stats: { def: 1 } },
  { id: 'dg_sh_badgrade', slot: 'shield', grade: 'mythic', stats: { def: 1 } },
];
const inv = (...items) => items.map(([uid, itemId, lv]) => (
  lv === undefined ? { uid, itemId } : { uid, itemId, lv }
));
const dg = (equipped, inventory) => ({ equipped, inventory });
const EMPTY6 = {
  weapon: null, helmet: null, armor: null, gloves: null, ring: null, boots: null,
};

/* ── 슬롯 상수/정규화 ── */
check('본편 6슬롯 순서 보존', MAIN_EQUIP_SLOTS.join(',')
  === 'weapon,helmet,armor,gloves,ring,boots');
check('확장 7슬롯 shield 마지막', EXTENDED_EQUIP_SLOTS.length === 7
  && EXTENDED_EQUIP_SLOTS[6] === 'shield' && SHIELD_SLOT === 'shield');
check('offhand 별칭→shield', normalizeEquipSlot('offhand') === 'shield'
  && normalizeEquipSlot('shield') === 'shield' && isShieldSlot('offhand'));
check('helm 별칭→helmet', normalizeEquipSlot('helm') === 'helmet');
check('알 수 없는 슬롯 null', normalizeEquipSlot('tail') === null
  && normalizeEquipSlot(null) === null && normalizeEquipSlot(42) === null
  && normalizeEquipSlot('__proto__') === null);
check('본편 슬롯 판정', isMainEquipSlot('weapon') && !isMainEquipSlot('shield')
  && !isMainEquipSlot('offhand'));
check('compare 표기 변환 왕복', toCompareSlot('shield') === 'offhand'
  && fromCompareSlot('offhand') === 'shield'
  && toCompareSlot('weapon') === 'weapon' && fromCompareSlot('tail') === null);
check('소켓 이름', SHIELD_SOCKET === 'L_ShieldSocket');

/* ── 구세이브 마이그레이션 ── */
const legacy = dg(
  { ...EMPTY6, weapon: 'u1', helmet: 'u2' },
  inv(['u1', 'dg_c_sword'], ['u2', 'dg_c_helm']),
);
const legacyBefore = JSON.stringify(legacy);
const mig = migrateLegacyDungeon(legacy, { catalog: CATALOG });
check('구세이브 shield:null 채움', mig.ok && mig.migrated
  && mig.dungeon.equipped.shield === null);
check('구세이브 기존 6슬롯 보존', mig.dungeon.equipped.weapon === 'u1'
  && mig.dungeon.equipped.helmet === 'u2' && mig.dungeon.equipped.armor === null);
check('마이그레이션 입력 무변경', JSON.stringify(legacy) === legacyBefore
  && !('shield' in legacy.equipped));
check('빈 방패 소켓은 정상 empty', mig.report.shield.status === 'empty'
  && mig.report.shield.socketBound === false
  && shieldSocketBinding(mig.report).status === 'empty');
check('완전 빈 구세이브', (() => {
  const r = normalizeShieldEquipment(dg({ ...EMPTY6 }, []), { catalog: CATALOG });
  return r.ok && r.migrated && r.equipped.shield === null && r.issues.length === 0;
})());
check('dungeon 없음/오염 입력', (() => {
  const r = normalizeShieldEquipment(null, { catalog: CATALOG });
  return !r.ok && r.equipped.shield === null && hasIssue(r, 'invalid_dungeon');
})());
check('migrate 오염 입력 거부', migrateLegacyDungeon(null).ok === false
  && migrateLegacyDungeon('x').dungeon === null);

/* ── 한손+방패 허용 / 소켓 바인딩 ── */
const swordShield = dg(
  { ...EMPTY6, weapon: 'u1', shield: 'u3' },
  inv(['u1', 'dg_c_sword', 3], ['u3', 'dg_sh_iron', 5]),
);
const ss = normalizeShieldEquipment(swordShield, { catalog: CATALOG });
check('한손+방패 동시 장착 허용', ss.ok && ss.equipped.weapon === 'u1'
  && ss.equipped.shield === 'u3' && ss.shield.status === 'equipped');
check('offhand 카탈로그 슬롯도 방패로 인정', ss.shield.itemId === 'dg_sh_iron');
check('방패 등급 카탈로그 해석', ss.shield.grade === 'rare'
  && ss.shield.gradeSource === 'catalog' && ss.shield.lv === 5);
check('소켓 바인딩 프리뷰 범위 명시', (() => {
  const b = shieldSocketBinding(swordShield, { catalog: CATALOG });
  return b.bound && b.socket === 'L_ShieldSocket' && b.uid === 'u3'
    && b.scope === 'engine_preview_only' && b.mainVerified === false;
})());
check('검증 범위 미검증 명시', ss.verificationScope.mainShieldEquipVerified === false
  && ss.verificationScope.shieldSaveVerified === false
  && ss.verificationScope.shieldRender3dVerified === false);
check('offhand 키 입력도 shield 로 정규화', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, offhand: 'u3' }, inv(['u3', 'dg_sh_wood'])),
    { catalog: CATALOG },
  );
  return r.ok && !r.migrated && r.equipped.shield === 'u3'
    && !('offhand' in r.equipped);
})());
check('방패만 장착(무기 없음) 허용 정책 명시', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u3' }, inv(['u3', 'dg_sh_salt'])),
    { catalog: CATALOG },
  );
  const b = shieldSocketBinding(
    dg({ ...EMPTY6, shield: 'u3' }, inv(['u3', 'dg_sh_salt'])),
    { catalog: CATALOG },
  );
  return r.ok && r.shield.socketBound && r.shield.grade === 'legendary'
    && r.shield.bindingStatus === 'allowed_shield_only'
    && r.shield.bindingReason === 'no_weapon_other_hand_free'
    && r.shield.held === false
    && SHIELD_BINDING_POLICY.shieldOnly === 'allowed'
    && b.bound && b.bindingStatus === 'allowed_shield_only' && !b.held;
})());

/* ── 양손 무기 억제/해제 ── */
const axeShield = dg(
  { ...EMPTY6, weapon: 'u1', shield: 'u3' },
  inv(['u1', 'dg_r_axe'], ['u3', 'dg_sh_wood']),
);
const ax = normalizeShieldEquipment(axeShield, { catalog: CATALOG });
check('양손+방패: 방패 억제', ax.equipped.weapon === 'u1'
  && ax.equipped.shield === null && ax.shield.status === 'suppressed_two_handed'
  && ax.shield.socketBound === false);
check('억제된 방패 displaced 보고', ax.displaced.some(
  (d) => d.uid === 'u3' && d.reason === 'shield_suppressed_two_handed',
) && hasIssue(ax, 'shield_suppressed_two_handed'));
check('억제는 오류 아님(ok 유지)', ax.ok === true);
check('twoHanded 플래그도 억제', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, weapon: 'u1', shield: 'u3' },
      inv(['u1', 'dg_l_doom'], ['u3', 'dg_sh_wood'])),
    { catalog: CATALOG },
  );
  return r.equipped.shield === null && r.weapon.twoHanded === true;
})());
check('hands 표기 없는 무기+방패: held 보류(fail-closed)', (() => {
  const cat = [...CATALOG, { id: 'dg_x_blade', slot: 'weapon', grade: 'rare' }];
  const input = dg({ ...EMPTY6, weapon: 'u1', shield: 'u3' },
    inv(['u1', 'dg_x_blade'], ['u3', 'dg_sh_wood']));
  const r = normalizeShieldEquipment(input, { catalog: cat });
  const b = shieldSocketBinding(input, { catalog: cat });
  return r.equipped.weapon === 'u1' && r.equipped.shield === null
    && r.shield.status === 'held_hands_unknown'
    && r.shield.bindingStatus === 'held_hands_unknown'
    && r.shield.held === true && r.shield.socketBound === false
    && hasIssue(r, 'hands_unknown_shield_held')
    && !hasIssue(r, 'hands_unknown_assumed_one_handed')
    && r.displaced.some((d) => d.uid === 'u3'
      && d.reason === 'hands_unknown_shield_held')
    && r.weapon.handsKnown === false
    && b.bound === false && b.held === true && b.uid === null;
})());
check('인스턴스 hands 주장은 근거 아님(카탈로그만)', (() => {
  const cat = [...CATALOG, { id: 'dg_x_blade', slot: 'weapon', grade: 'rare' }];
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, weapon: 'u1', shield: 'u3' },
      [{ uid: 'u1', itemId: 'dg_x_blade', hands: 1 },
        { uid: 'u3', itemId: 'dg_sh_wood' }]),
    { catalog: cat },
  );
  const direct = shieldAllowedWithWeapon(
    { uid: 'u1', itemId: 'dg_x_blade', hands: 1 }, { catalog: cat },
  );
  return r.equipped.shield === null && r.shield.held === true
    && !direct.allowed && direct.held && !direct.handsKnown;
})());
check('shieldAllowedWithWeapon 정책 분기', (() => {
  const none = shieldAllowedWithWeapon(null);
  const one = shieldAllowedWithWeapon({ hands: 1 });
  const two = shieldAllowedWithWeapon({ hands: 2 });
  const unknown = shieldAllowedWithWeapon({});
  return none.allowed && none.status === 'allowed_shield_only'
    && none.reason === 'no_weapon_other_hand_free'
    && one.allowed && one.status === 'allowed_one_handed'
    && !two.allowed && !two.held && two.status === 'suppressed_two_handed'
    && !unknown.allowed && unknown.held
    && unknown.status === 'held_hands_unknown'
    && unknown.reason === 'hands_unknown_shield_held'
    && unknown.handsKnown === false;
})());

/* ── 본편 무기 카탈로그 5종 회귀 (DOT 7859976754) ── */
// 본편 src/dungeon/rules.js DUNGEON_GEAR 무기 5종 사본: 전부 hands/
// twoHanded 표기가 없다. 카탈로그에 손 수가 명시되기 전까지 어느
// 무기와도 방패가 bound 되면 안 된다(전부 held).
const MAIN_WEAPONS_NO_HANDS = [
  { id: 'dg_c_sword', slot: 'weapon', grade: 'common', stats: { atk: 4 } },
  { id: 'dg_r_ember', slot: 'weapon', grade: 'rare', stats: { atk: 9, crit: 0.03 } },
  { id: 'dg_r_axe', slot: 'weapon', grade: 'rare', stats: { atk: 11, hp: 10 } },
  { id: 'dg_l_hellfire', slot: 'weapon', grade: 'legendary', stats: { atk: 22, crit: 0.08, hp: 20 } },
  { id: 'dg_l_doom', slot: 'weapon', grade: 'legendary', stats: { atk: 19, crit: 0.1, hp: 15 } },
];
const MAIN_CATALOG = [...MAIN_WEAPONS_NO_HANDS,
  { id: 'dg_sh_wood', slot: 'shield', grade: 'common', stats: { def: 2 } }];
for (const w of MAIN_WEAPONS_NO_HANDS) {
  check(`본편 무기 ${w.id} 손 수 미확인 → 방패 held`, (() => {
    const input = dg({ ...EMPTY6, weapon: 'u1', shield: 'u3' },
      inv(['u1', w.id], ['u3', 'dg_sh_wood']));
    const r = normalizeShieldEquipment(input, { catalog: MAIN_CATALOG });
    const b = shieldSocketBinding(input, { catalog: MAIN_CATALOG });
    const allow = shieldAllowedWithWeapon(w, { catalog: MAIN_CATALOG });
    const plan = planEquipShield(
      dg({ ...EMPTY6, weapon: 'u1' },
        inv(['u1', w.id], ['u3', 'dg_sh_wood'])),
      'u3', { catalog: MAIN_CATALOG },
    );
    return r.equipped.weapon === 'u1' && r.equipped.shield === null
      && r.shield.status === 'held_hands_unknown' && r.shield.held === true
      && r.shield.socketBound === false
      && hasIssue(r, 'hands_unknown_shield_held')
      && b.bound === false && b.held === true
      && !allow.allowed && allow.held
      && !plan.ok && plan.held === true
      && plan.reason === 'hands_unknown_shield_held'
      && plan.shieldSocketBound === false;
  })());
}
check('본편 무기 hands 명시 후에만 한손+방패 허용', (() => {
  const cat = MAIN_CATALOG.map((t) => (t.id === 'dg_c_sword'
    ? { ...t, hands: 1 } : t));
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, weapon: 'u1', shield: 'u3' },
      inv(['u1', 'dg_c_sword'], ['u3', 'dg_sh_wood'])),
    { catalog: cat },
  );
  return r.equipped.shield === 'u3' && r.shield.socketBound
    && r.shield.bindingStatus === 'allowed_one_handed' && !r.shield.held;
})());
check('미확인 무기 장착 계획 시 방패 held displaced', (() => {
  const withShield = dg(
    { ...EMPTY6, shield: 'u3' },
    inv(['u1', 'dg_r_ember'], ['u3', 'dg_sh_wood']),
  );
  const p = planEquip(withShield, 'u1', { catalog: MAIN_CATALOG });
  return p.ok && p.equipped.weapon === 'u1' && p.equipped.shield === null
    && p.held === true && p.shieldSocketBound === false
    && p.displaced.some((d) => d.uid === 'u3'
      && d.reason === 'hands_unknown_shield_held')
    && p.warnings.includes('hands_unknown_shield_held');
})());
check('미확인 무기 명시 해제 옵션 시 방패만 허용으로 장착', (() => {
  const p = planEquipShield(
    dg({ ...EMPTY6, weapon: 'u1' },
      inv(['u1', 'dg_r_ember'], ['u3', 'dg_sh_wood'])),
    'u3', { catalog: MAIN_CATALOG, onTwoHandedConflict: 'displace_weapon' },
  );
  return p.ok && p.equipped.weapon === null && p.equipped.shield === 'u3'
    && p.shieldSocketBound === true;
})());

/* ── fail-closed: 중복/불일치/충돌 ── */
check('중복 UID 두 슬롯 전부 해제', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, weapon: 'u1', shield: 'u1' }, inv(['u1', 'dg_c_sword'])),
    { catalog: CATALOG },
  );
  return !r.ok && r.equipped.weapon === null && r.equipped.shield === null
    && hasIssue(r, 'duplicate_uid');
})());
check('인벤토리 중복 UID fail-closed', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u3' }, inv(['u3', 'dg_sh_wood'], ['u3', 'dg_sh_iron'])),
    { catalog: CATALOG },
  );
  return !r.ok && r.equipped.shield === null
    && hasIssue(r, 'duplicate_inventory_uid');
})());
check('shield/offhand 서로 다른 uid 충돌', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u3', offhand: 'u4' },
      inv(['u3', 'dg_sh_wood'], ['u4', 'dg_sh_iron'])),
    { catalog: CATALOG },
  );
  return !r.ok && r.equipped.shield === null
    && hasIssue(r, 'conflicting_slot_alias') && r.displaced.length === 2;
})());
check('shield/offhand 같은 uid 병합', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u3', offhand: 'u3' }, inv(['u3', 'dg_sh_wood'])),
    { catalog: CATALOG },
  );
  return r.ok && r.equipped.shield === 'u3';
})());
check('무기를 방패 슬롯에: 슬롯 불일치 해제', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u1' }, inv(['u1', 'dg_c_sword'])),
    { catalog: CATALOG },
  );
  return !r.ok && r.equipped.shield === null && hasIssue(r, 'slot_mismatch');
})());
check('방패를 무기 슬롯에: 슬롯 불일치 해제', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, weapon: 'u3' }, inv(['u3', 'dg_sh_wood'])),
    { catalog: CATALOG },
  );
  return !r.ok && r.equipped.weapon === null && hasIssue(r, 'slot_mismatch');
})());
check('갑옷을 방패 슬롯에: 불일치', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u5' }, inv(['u5', 'dg_c_mail'])),
    { catalog: CATALOG },
  );
  return r.equipped.shield === null && hasIssue(r, 'slot_mismatch');
})());
check('미존재 uid 해제', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'ghost' }, inv(['u3', 'dg_sh_wood'])),
    { catalog: CATALOG },
  );
  return !r.ok && r.equipped.shield === null
    && hasIssue(r, 'equipped_uid_not_found');
})());
check('숫자 uid 거부(본편 문자열 uid 규약)', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 42 }, inv(['u3', 'dg_sh_wood'])),
    { catalog: CATALOG },
  );
  return !r.ok && r.equipped.shield === null && hasIssue(r, 'invalid_uid');
})());
check('카탈로그에 없는 방패 후보 fail-closed', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u9' }, inv(['u9', 'dg_unknown_thing'])),
    { catalog: CATALOG },
  );
  return !r.ok && r.equipped.shield === null && hasIssue(r, 'unknown_item_slot');
})());
check('카탈로그에 없는 기존 슬롯은 보존+경고', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, weapon: 'u9' }, inv(['u9', 'dg_unknown_thing'])),
    { catalog: CATALOG },
  );
  return r.ok && r.equipped.weapon === 'u9'
    && hasIssue(r, 'unknown_item_slot') && r.weapon.grade === null;
})());
check('알 수 없는 equipped 키 무시+보고', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, tail: 'u1', shield: 'u3' },
      inv(['u1', 'dg_c_sword'], ['u3', 'dg_sh_wood'])),
    { catalog: CATALOG },
  );
  return r.equipped.shield === 'u3' && !('tail' in r.equipped)
    && hasIssue(r, 'unknown_slot_key');
})());
check('__proto__ 키 오염 방어', (() => {
  const equipped = JSON.parse('{"__proto__":{"polluted":true},"shield":"u3"}');
  const r = normalizeShieldEquipment(
    dg(equipped, inv(['u3', 'dg_sh_wood'])), { catalog: CATALOG },
  );
  return r.equipped.shield === 'u3' && ({}).polluted === undefined;
})());

/* ── 등급 해석 경계 ── */
check('uid/itemId/lv 만으로 카탈로그 등급 해석', (() => {
  const g = resolveItemGrade({ uid: 'u3', itemId: 'dg_sh_iron', lv: 2 }, CATALOG);
  return g.ok && g.grade === 'rare' && g.gradeSource === 'catalog'
    && g.gradeLabel === '희귀';
})());
check('카탈로그 없으면 일반 가정 안 함', (() => {
  const g = resolveItemGrade({ uid: 'u3', itemId: 'dg_sh_iron', lv: 2 }, []);
  return !g.ok && g.grade === null && g.gradeLabel === null;
})());
check('등급 없는 카탈로그 항목 null', (() => {
  const g = resolveItemGrade({ uid: 'u3', itemId: 'dg_sh_nograde' }, CATALOG);
  return g.grade === null && g.gradeSource === 'catalog_grade_missing';
})());
check('깨진 카탈로그 등급 null', (() => {
  const g = resolveItemGrade({ uid: 'u3', itemId: 'dg_sh_badgrade' }, CATALOG);
  return g.grade === null && g.gradeSource === 'invalid_catalog_grade';
})());
check('인스턴스 등급과 충돌 시 카탈로그 우선', (() => {
  const g = resolveItemGrade(
    { uid: 'u3', itemId: 'dg_sh_iron', grade: 'common' }, CATALOG,
  );
  return g.grade === 'rare' && g.warnings.includes('grade_conflict_catalog_wins');
})());
check('뮤즈 전설 인스턴스 rarity 매핑', (() => {
  const g = resolveItemGrade(
    { uid: 'u7', itemId: 'tpl_shield', rarity: 'epic', base: { def: 6 } }, CATALOG,
  );
  return g.grade === 'rare' && g.gradeSource === 'instance_rarity';
})());
check('등급 미상 방패는 장착 유지+경고(일반 표기 금지)', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u3' }, inv(['u3', 'dg_sh_nograde'])),
    { catalog: CATALOG },
  );
  return r.ok && r.equipped.shield === 'u3' && r.shield.grade === null
    && hasIssue(r, 'grade_unknown');
})());
check('카탈로그 형태: 맵/Map/함수', (() => {
  const asMap = Object.fromEntries(CATALOG.map((t) => [t.id, t]));
  return resolveCatalogTemplate('dg_sh_wood', asMap).slot === 'shield'
    && resolveCatalogTemplate('dg_sh_wood', new Map(Object.entries(asMap))).slot === 'shield'
    && resolveCatalogTemplate('dg_sh_wood', (id) => asMap[id]).slot === 'shield'
    && resolveCatalogTemplate('nope', CATALOG) === null
    && resolveCatalogTemplate('__proto__', asMap) === null;
})());

/* ── inventory 없는 호출 ── */
check('inventory 없으면 모양만 정규화+미검증 표시', (() => {
  const r = normalizeShieldEquipment({ weapon: 'u1', offhand: 'u3' });
  return r.equipped.shield === 'u3' && r.shield.status === 'unverified'
    && r.shield.socketBound === false
    && r.shield.bindingStatus === 'unverified_no_inventory'
    && r.inventoryProvided === false && hasIssue(r, 'inventory_not_provided');
})());

/* ── 장착/해제 계획 ── */
const planBase = dg(
  { ...EMPTY6, weapon: 'u1' },
  inv(['u1', 'dg_c_sword'], ['u3', 'dg_sh_wood'], ['u4', 'dg_sh_iron'],
    ['u5', 'dg_r_axe']),
);
check('방패 장착 계획(한손 무기)', (() => {
  const p = planEquipShield(planBase, 'u3', { catalog: CATALOG });
  return p.ok && p.equipped.shield === 'u3' && p.equipped.weapon === 'u1'
    && p.shieldSocketBound && p.grade === 'common';
})());
check('계획은 입력 무변경', planBase.equipped.shield === undefined
  && planBase.equipped.weapon === 'u1');
check('양손 무기 장착 계획 시 방패 해제 포함', (() => {
  const withShield = dg(
    { ...EMPTY6, weapon: 'u1', shield: 'u3' },
    inv(['u1', 'dg_c_sword'], ['u3', 'dg_sh_wood'], ['u5', 'dg_r_axe']),
  );
  const p = planEquip(withShield, 'u5', { catalog: CATALOG });
  return p.ok && p.equipped.weapon === 'u5' && p.equipped.shield === null
    && p.displaced.some((d) => d.uid === 'u3'
      && d.reason === 'shield_suppressed_two_handed')
    && p.displaced.some((d) => d.uid === 'u1' && d.reason === 'replaced');
})());
check('한손 무기 교체 시 방패 유지', (() => {
  const cat = [...CATALOG,
    { id: 'dg_c_spear', slot: 'weapon', grade: 'common', hands: 1 }];
  const withShield = dg(
    { ...EMPTY6, weapon: 'u1', shield: 'u3' },
    inv(['u1', 'dg_c_sword'], ['u2', 'dg_c_spear'], ['u3', 'dg_sh_wood']),
  );
  const p = planEquip(withShield, 'u2', { catalog: cat });
  return p.ok && p.equipped.weapon === 'u2' && p.equipped.shield === 'u3'
    && p.shieldSocketBound;
})());
check('억제된 방패는 한손 교체로 자동 복원 안 함', (() => {
  const withShield = dg(
    { ...EMPTY6, weapon: 'u5', shield: 'u3' },
    inv(['u1', 'dg_c_sword'], ['u3', 'dg_sh_wood'], ['u5', 'dg_r_axe']),
  );
  // 현재 상태는 양손+방패라 정규화에서 방패가 억제된 상태가 기준이다.
  const p = planEquip(withShield, 'u1', { catalog: CATALOG });
  return p.ok && p.equipped.weapon === 'u1' && p.equipped.shield === null;
})());
check('양손 장착 중 방패 장착 기본 거부', (() => {
  const twoHand = dg(
    { ...EMPTY6, weapon: 'u5' },
    inv(['u3', 'dg_sh_wood'], ['u5', 'dg_r_axe']),
  );
  const p = planEquipShield(twoHand, 'u3', { catalog: CATALOG });
  return !p.ok && p.reason === 'two_handed_weapon_equipped'
    && p.equipped === null && p.wouldDisplace[0].uid === 'u5';
})());
check('명시 옵션 시 무기 해제하고 방패 장착', (() => {
  const twoHand = dg(
    { ...EMPTY6, weapon: 'u5' },
    inv(['u3', 'dg_sh_wood'], ['u5', 'dg_r_axe']),
  );
  const p = planEquipShield(twoHand, 'u3',
    { catalog: CATALOG, onTwoHandedConflict: 'displace_weapon' });
  return p.ok && p.equipped.shield === 'u3' && p.equipped.weapon === null
    && p.displaced.some((d) => d.uid === 'u5');
})());
check('방패 교체 계획 displaced', (() => {
  const withShield = dg(
    { ...EMPTY6, shield: 'u3' },
    inv(['u3', 'dg_sh_wood'], ['u4', 'dg_sh_iron']),
  );
  const p = planEquipShield(withShield, 'u4', { catalog: CATALOG });
  return p.ok && p.equipped.shield === 'u4'
    && p.displaced.some((d) => d.uid === 'u3' && d.reason === 'replaced');
})());
check('이미 장착된 방패 noop', (() => {
  const withShield = dg(
    { ...EMPTY6, shield: 'u3' }, inv(['u3', 'dg_sh_wood']),
  );
  const p = planEquipShield(withShield, 'u3', { catalog: CATALOG });
  return p.ok && p.noop && p.reason === 'already_equipped';
})());
check('방패 아닌 아이템 거부', (() => {
  const p = planEquipShield(planBase, 'u1', { catalog: CATALOG });
  return !p.ok && p.reason === 'not_shield_item';
})());
check('미보유 후보 거부', planEquipShield(planBase, 'ghost',
  { catalog: CATALOG }).reason === 'candidate_not_found');
check('카탈로그 없는 후보 fail-closed', (() => {
  const d = dg({ ...EMPTY6 }, inv(['u9', 'dg_unknown_thing']));
  const p = planEquipShield(d, 'u9', { catalog: CATALOG });
  return !p.ok && p.reason === 'unknown_item_slot';
})());
check('inventory 없는 계획 거부', planEquipShield(
  { equipped: { ...EMPTY6 } }, 'u3', { catalog: CATALOG },
).reason === 'inventory_required');
check('방패 해제 계획', (() => {
  const withShield = dg(
    { ...EMPTY6, weapon: 'u1', shield: 'u3' },
    inv(['u1', 'dg_c_sword'], ['u3', 'dg_sh_wood']),
  );
  const p = planUnequip(withShield, 'offhand', { catalog: CATALOG });
  return p.ok && p.slot === 'shield' && p.equipped.shield === null
    && p.equipped.weapon === 'u1' && p.shieldSocketBound === false;
})());
check('빈 슬롯 해제 noop / 알 수 없는 슬롯 거부',
  planUnequip(planBase, 'shield', { catalog: CATALOG }).noop === true
  && planUnequip(planBase, 'tail', { catalog: CATALOG }).ok === false);

/* ── 레거시 내보내기 ── */
check('레거시 6슬롯 내보내기 방패 드롭 명시', (() => {
  const out = toLegacyEquipped(ss);
  return out.equipped.weapon === 'u1' && !('shield' in out.equipped)
    && out.droppedShieldUid === 'u3'
    && out.warning === 'shield_uid_dropped_by_legacy_slots';
})());
check('방패 없으면 레거시 경고 없음', (() => {
  const out = toLegacyEquipped(mig.report);
  return out.droppedShieldUid === null && out.warning === null;
})());
check('통합 제안에 미검증 항목 명시',
  INTEGRATION_PROPOSAL.unverifiedUntilIntegration.includes('shield_3d_render')
  && INTEGRATION_PROPOSAL.steps.length >= 5);

/* ── 오염 입력 내성 ── */
check('던지는 getter 내성', (() => {
  const evil = {};
  Object.defineProperty(evil, 'equipped', {
    get() { throw new Error('boom'); },
  });
  const r = normalizeShieldEquipment(evil, { catalog: CATALOG });
  return r.equipped.shield === null;
})());
check('lv 클램프', (() => {
  const r = normalizeShieldEquipment(
    dg({ ...EMPTY6, shield: 'u3' }, inv(['u3', 'dg_sh_wood', 99])),
    { catalog: CATALOG },
  );
  return r.shield.lv === 10;
})());
check('결정성: 같은 입력 같은 결과', JSON.stringify(
  normalizeShieldEquipment(swordShield, { catalog: CATALOG }),
) === JSON.stringify(
  normalizeShieldEquipment(swordShield, { catalog: CATALOG }),
));

console.log(`equipment_shield_slot: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
