// test_item_catalog_3d_hands.js — FF3 QA (node 실행, 실패 시 exit 1)
import {
  WEAPON_CATALOG_3D_HANDS, SHIELD_CATALOG_REF, SOCKET_PRESETS,
  WEAPON_SOCKET, SHIELD_SOCKET, SHIELD_BINDING_POLICY,
  classifyHands, validateWeaponCatalog, lookupWeapon,
  resolveShieldBinding, resolveShieldBindingById,
  simulateCatalogShieldBindings, weaponCatalogSnapshot,
} from '../src/item_catalog_3d_hands.js';

let pass = 0; let fail = 0;
function check(cond, label) {
  if (cond) { pass += 1; } else { fail += 1; console.error('FAIL:', label); }
}
const eq = (a, b, label) => check(a === b, `${label} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

/* 카탈로그 형태 */
eq(WEAPON_CATALOG_3D_HANDS.length, 5, '무기 5종');
eq(WEAPON_CATALOG_3D_HANDS.map((w) => w.id).join(','), 'dg_c_sword,dg_r_ember,dg_r_axe,dg_l_hellfire,dg_l_doom', '본편 DUNGEON_GEAR 무기 id 5종');
check(WEAPON_CATALOG_3D_HANDS.every((w) => w.hands === 1 || w.hands === 2), '전 항목 hands 1|2 명시');
check(WEAPON_CATALOG_3D_HANDS.every((w) => w.socket === WEAPON_SOCKET), '전 항목 R_SwordSocket');
check(WEAPON_CATALOG_3D_HANDS.every((w) => w.id && w.grade), '전 항목 id/grade 참조');
eq(new Set(WEAPON_CATALOG_3D_HANDS.map((w) => w.id)).size, 5, 'id 중복 없음');
eq(SHIELD_CATALOG_REF.socket, SHIELD_SOCKET, '방패 L_ShieldSocket');
eq(SOCKET_PRESETS[WEAPON_SOCKET].slot, 'weapon', '프리셋 무기 슬롯');
eq(SOCKET_PRESETS[SHIELD_SOCKET].slot, 'shield', '프리셋 방패 슬롯');
eq(validateWeaponCatalog(WEAPON_CATALOG_3D_HANDS).ok, true, '제안 카탈로그 검증 통과');
eq(validateWeaponCatalog(WEAPON_CATALOG_3D_HANDS).issues.length, 0, '제안 카탈로그 이슈 0');

/* hands 분류 fail-closed */
eq(classifyHands({ hands: 1 }).state, 'one', 'hands:1');
eq(classifyHands({ hands: 2 }).state, 'two', 'hands:2');
eq(classifyHands({}).state, 'missing', 'hands 누락');
eq(classifyHands({ hands: null }).state, 'missing', 'hands null');
for (const bad of [0, 3, '1', '2', 1.5, NaN, true, -1]) {
  eq(classifyHands({ hands: bad }).state, 'invalid', `hands 오류값 ${String(bad)}`);
}
eq(classifyHands({ twoHanded: false }).state, 'missing', 'twoHanded 플래그 단독은 명시 아님');
eq(classifyHands(null).state, 'missing', 'null 항목');

/* 닷 반례: hands 누락 무기 5종 시뮬레이션 → 전부 held */
const noHands = WEAPON_CATALOG_3D_HANDS.map(({ hands, ...rest }) => rest);
const simNoHands = simulateCatalogShieldBindings(noHands);
eq(simNoHands.rows.length, 5, 'hands 누락 시뮬레이션 5행');
check(simNoHands.rows.every((r) => r.held && !r.bound), 'hands 누락 5종 전부 held/bound:false');
eq(simNoHands.heldCount, 5, 'held 5');
eq(simNoHands.boundCount, 0, 'bound 0');
check(simNoHands.validation.issues.filter((i) => i.code === 'hands_missing_shield_held').length === 5,
  'hands 누락 warning 5건');
eq(simNoHands.mainVerified, false, '시뮬레이션 mainVerified:false');
eq(simNoHands.scope, 'engine_preview_only', '시뮬레이션 preview 범위');

/* 제안 카탈로그 시뮬레이션: 한손 2 bound, 양손 3 억제 */
const sim = simulateCatalogShieldBindings();
eq(sim.boundCount, 1, '뷰어 후보 한손(잿불 장검) bound 1');
eq(sim.suppressedCount, 2, '양손(도끼/지옥불) 억제 2');
eq(sim.heldCount, 2, '뷰어 미매핑 한손 held 2');

/* 결합 판정 */
const sword = lookupWeapon('dg_r_ember').entry;
const bow = lookupWeapon('dg_r_axe').entry;
eq(resolveShieldBinding(sword, true).bound, true, '한손+방패 허용');
eq(resolveShieldBinding(sword, true).status, 'allowed_one_handed', '한손 상태');
eq(resolveShieldBinding(bow, true).bound, false, '양손+방패 억제');
eq(resolveShieldBinding(bow, true).status, 'suppressed_two_handed', '양손 상태');
eq(resolveShieldBinding(bow, true).held, false, '양손은 held 아님(억제 확정)');
eq(resolveShieldBinding(null, true).bound, true, '방패만 장착 허용 정책');
eq(resolveShieldBinding(null, true).status, 'allowed_shield_only', '방패만 상태');
eq(resolveShieldBinding(sword, false).status, 'empty', '방패 없음 empty');
eq(resolveShieldBinding(sword, false).bound, false, '방패 없음 bound:false');
eq(resolveShieldBinding({}, true).held, true, 'hands 없는 무기 held');
eq(resolveShieldBinding({ id: 'x', hands: '1', socket: WEAPON_SOCKET }, true).held, true, "hands:'1' held");
eq(resolveShieldBinding({ id: 'x', hands: 0, socket: WEAPON_SOCKET }, true).bound, false, 'hands:0 bound:false');
eq(resolveShieldBinding({ id: 'x', hands: 3, socket: WEAPON_SOCKET }, true).held, true, 'hands:3 held');
eq(resolveShieldBinding('sword', true).held, true, '비객체 무기 held');
check([sword, bow, null].every((w) => resolveShieldBinding(w, true).mainVerified === false),
  '모든 결합 결과 mainVerified:false');

/* 소켓 불일치 */
const wrongSocket = { id: 'w', name: 'x', hands: 1, socket: SHIELD_SOCKET, grade: 'common' };
eq(resolveShieldBinding(wrongSocket, true).status, 'held_socket_mismatch', '무기 소켓 불일치 held');
eq(resolveShieldBinding(wrongSocket, true).bound, false, '소켓 불일치 bound:false');
const vWrong = validateWeaponCatalog([wrongSocket]);
eq(vWrong.ok, false, '소켓 불일치 카탈로그 검증 실패');
check(vWrong.issues.some((i) => i.code === 'socket_mismatch'), 'socket_mismatch 이슈');

/* 중복 id / 알 수 없는 무기 */
const dup = [...WEAPON_CATALOG_3D_HANDS, { ...WEAPON_CATALOG_3D_HANDS[0] }];
eq(validateWeaponCatalog(dup).ok, false, '중복 id 검증 실패');
check(validateWeaponCatalog(dup).issues.some((i) => i.code === 'duplicate_catalog_id'), 'duplicate 이슈');
eq(lookupWeapon('dg_c_sword', dup).duplicate, true, '중복 id 조회 fail-closed');
eq(resolveShieldBindingById('dg_c_sword', true, dup).held, true, '중복 id 결합 held');
eq(lookupWeapon('no_such_weapon').found, false, '알 수 없는 무기');
eq(resolveShieldBindingById('no_such_weapon', true).held, true, '알 수 없는 무기 held');
eq(resolveShieldBindingById('no_such_weapon', true).bound, false, '알 수 없는 무기 bound:false');
eq(resolveShieldBindingById(null, true).status, 'allowed_shield_only', 'id 없음+방패=방패만 허용');
eq(resolveShieldBindingById('dg_r_ember', true).bound, true, '잿불 장검+방패 프리뷰 허용');
eq(resolveShieldBindingById('dg_l_hellfire', true).bound, false, '지옥불+방패 억제');

/* 등급/형태 검증 */
eq(validateWeaponCatalog([{ id: 'a', name: 'x', hands: 1, socket: WEAPON_SOCKET, grade: 'mythic' }]).ok,
  false, '알 수 없는 등급 참조 거부');
eq(validateWeaponCatalog('nope').ok, false, '비배열 카탈로그 거부');
eq(validateWeaponCatalog([null, 42]).ok, false, '비객체 항목 거부');
eq(validateWeaponCatalog([{ name: 'x', hands: 1, socket: WEAPON_SOCKET }]).ok, false, 'id 누락 거부');

/* 깊은 복사 + 동결 / 입력 무변경 */
const snap = weaponCatalogSnapshot();
check(Object.isFrozen(snap) && Object.isFrozen(snap.weapons) && Object.isFrozen(snap.weapons[0]),
  '스냅샷 동결');
check(snap.weapons !== WEAPON_CATALOG_3D_HANDS && snap.weapons[0] !== WEAPON_CATALOG_3D_HANDS[0],
  '스냅샷 깊은 복사');
eq(snap.mainVerified, false, '스냅샷 mainVerified:false');
const binding = resolveShieldBinding(sword, true);
check(Object.isFrozen(binding) && Object.isFrozen(binding.policy), '결합 결과 동결');
const input = [{ id: 'a', name: 'x', hands: 1, socket: WEAPON_SOCKET, grade: 'rare' }];
const before = JSON.stringify(input);
simulateCatalogShieldBindings(input);
validateWeaponCatalog(input);
eq(JSON.stringify(input), before, '입력 무변경');
eq(SHIELD_BINDING_POLICY.unknownHands, 'held', '정책 unknownHands=held');
eq(SHIELD_BINDING_POLICY.shieldOnly, 'allowed', '정책 방패만 허용');


/* DOT 7860921181: 본편 id → 실제 뷰어 id 매핑/미매핑 fail-closed */
check(WEAPON_CATALOG_3D_HANDS.filter((w) => w.viewerId === 'flame_sword').length === 2,
  'flame_sword 후보 2종');
check(WEAPON_CATALOG_3D_HANDS.filter((w) => w.viewerId === null && w.viewerStatus === 'unmapped').length === 3,
  '미매핑 3종 viewerId:null');
eq(resolveShieldBindingById('dg_c_sword', true).status, 'held_viewer_unmapped', '미매핑 무기+방패 held');
eq(SHIELD_CATALOG_REF.mainId, null, '본편 방패 id 없음');
check(SHIELD_CATALOG_REF.viewerCandidates.join(',') === 'gold_kite_shield,thorn_round_shield',
  '방패 뷰어 후보 실제 id');
eq(validateWeaponCatalog([{ id: 'dg_r_ember', name: 'x', hands: 1, socket: WEAPON_SOCKET, grade: 'rare', viewerId: 'fake_sword' }]).ok,
  false, '39_items 밖 viewerId 거부');
eq(snap.verification.dataDefinitionChecked, true, '정의 대조 단계');
eq(snap.verification.loadVerified, false, '로드 미검증 구분');
eq(snap.verification.equipVerified, false, '장착 미검증 구분');
eq(snap.verification.judgementVerified, false, '판정 미검증 구분');
eq(snap.socketParentJoints.R_SwordSocket, 'R_Hand', '무기 소켓 부모 본');

console.log(`item_catalog_3d_hands: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
