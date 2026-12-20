// test_items_3d_weapons_pack2.js — GG2 무기 팩2 QA
// 실행: node medieval-guild/qa/test_items_3d_weapons_pack2.js
// 실패가 있으면 exit 1. 실제 렌더는 검증하지 않는다(정의/검증기만 검증).
import { readFileSync } from 'node:fs';
import {
  PACK_ID, ENGINE_VERSION, RENDER_VERIFIED, SOCKETS, PRIMARY_SOCKET,
  OFFHAND_SOCKET, MATERIAL_CODES, DUAL_WIELD_POLICY, WEAPON_IDS,
  VERIFICATION_LEVELS, VIEWER_WEAPON_CANDIDATES,
  listWeapons, getWeapon, validateWeapon, validatePack, buildSetEquipCatalog,
} from '../src/items_3d_weapons_pack2.js';

let pass = 0;
let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.error(`FAIL: ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const hasDetail = (result, needle) =>
  !result.ok && Array.isArray(result.details) && result.details.some((d) => d.includes(needle));

// ---- 팩 기본 형태
check('pack id', PACK_ID === 'GG2_WEAPONS_PACK2');
check('engine v4.2', ENGINE_VERSION === '4.2');
check('render unverified explicit', RENDER_VERIFIED === false);
check('5 sockets', SOCKETS.length === 5 && SOCKETS.includes('R_SwordSocket') && SOCKETS.includes('L_ShieldSocket'));
check('8 EE2 material codes', MATERIAL_CODES.length === 8
  && ['STEEL_BLADE', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD', 'DARK_IRON', 'GOLD_TRIM', 'RUNE_GLOW', 'LEATHER_WORN']
    .every((c) => MATERIAL_CODES.includes(c)));
check('6 weapons', WEAPON_IDS.length === 6);
check('ids unique', new Set(WEAPON_IDS).size === 6);
check('expected ids', JSON.stringify([...WEAPON_IDS]) === JSON.stringify([
  'hellfire_axe', 'frost_scythe', 'holy_light_mace',
  'dark_crossbow', 'lightning_staff', 'blood_pact_twin_swords',
]));

const listed = listWeapons();
check('list ok + 6', listed.ok && listed.weapons.length === 6);
check('list names', JSON.stringify(listed.weapons.map((w) => w.nameKo)) === JSON.stringify([
  '지옥불 도끼', '서리 낫', '성광 철퇴', '암흑 석궁', '번개 지팡이', '혈맹 쌍검',
]));
check('builtin pack validates', validatePack().ok && validatePack().count === 6);

// ---- 무기별 규격
const expectedHands = {
  hellfire_axe: 2, frost_scythe: 2, holy_light_mace: 1,
  dark_crossbow: 2, lightning_staff: 1, blood_pact_twin_swords: 2,
};
for (const id of WEAPON_IDS) {
  const got = getWeapon(id);
  check(`${id} get ok`, got.ok && got.renderVerified === false);
  const w = got.weapon;
  check(`${id} hands explicit`, w.hands === expectedHands[id]);
  check(`${id} suppressShield iff hands2`, w.suppressShield === (w.hands === 2));
  check(`${id} primary socket`, w.socket === PRIMARY_SOCKET && w.sockets[0] === PRIMARY_SOCKET);
  check(`${id} validates`, validateWeapon(clone(w)).ok);
  check(`${id} ratio sum 1`, Math.abs(w.parts.reduce((s, p) => s + p.ratio, 0) - 1) <= 1e-6);
  check(`${id} triangles within budget`,
    w.parts.reduce((s, p) => s + p.triangles, 0) === w.totalTriangles
    && w.totalTriangles <= w.triangleBudget);
  check(`${id} materials are EE2 codes only`,
    w.parts.every((p) => MATERIAL_CODES.includes(p.materialCode)));
  check(`${id} parts rigid socket children`,
    w.parts.every((p) => p.rigid === true && w.sockets.includes(p.parentSocket)));
  check(`${id} part ids unique`, new Set(w.parts.map((p) => p.id)).size === w.parts.length);
  check(`${id} glow core RUNE_GLOW + additive aura`,
    w.glowCores.length >= 1 && w.glowCores.every((g) =>
      g.materialCode === 'RUNE_GLOW' && g.aura.blending === 'additive'
      && w.parts.some((p) => p.id === g.partId && p.materialCode === 'RUNE_GLOW')));
  check(`${id} grip origin / floor offset`,
    w.coordinateFrame.origin === 'grip_center'
    && JSON.stringify(w.coordinateFrame.gripPoint) === '[0,0,0]'
    && w.coordinateFrame.floorOffsetY === -w.coordinateFrame.bounds.min[1]);
  const serialized = JSON.stringify(w);
  check(`${id} no PBR values copied`,
    !['roughness', 'metalness', 'wetMask', 'aoStrength', 'rimPower'].some((k) => serialized.includes(k)));
}

// ---- 쌍검 양손/쌍 소켓 정책
const twin = getWeapon('blood_pact_twin_swords').weapon;
check('twin hands2 + shield suppressed', twin.hands === 2 && twin.suppressShield === true);
check('twin dual sockets', JSON.stringify(twin.sockets) === JSON.stringify([PRIMARY_SOCKET, OFFHAND_SOCKET]));
check('twin policy name', twin.socketPolicy === 'dual_wield_both_hands_shield_suppressed');
check('twin parts on both sockets',
  twin.parts.some((p) => p.parentSocket === PRIMARY_SOCKET)
  && twin.parts.some((p) => p.parentSocket === OFFHAND_SOCKET));
check('twin offhand mirrored, main not',
  twin.parts.filter((p) => p.parentSocket === OFFHAND_SOCKET).every((p) => p.mirror === true)
  && twin.parts.filter((p) => p.parentSocket === PRIMARY_SOCKET).every((p) => p.mirror === false));
check('twin glow core per blade', twin.glowCores.length === 2);
check('dual wield policy explicit',
  DUAL_WIELD_POLICY.hands === 2 && DUAL_WIELD_POLICY.offhandReplacesShield === true
  && DUAL_WIELD_POLICY.partialEquipAllowed === false
  && DUAL_WIELD_POLICY.equipAsSingleItem === true);

// ---- V4.setEquip 카탈로그 형태
const catalogResult = buildSetEquipCatalog();
check('setEquip catalog ok', catalogResult.ok && catalogResult.renderVerified === false);
check('setEquip catalog keys = ids',
  JSON.stringify(Object.keys(catalogResult.catalog).sort()) === JSON.stringify([...WEAPON_IDS].sort()));
check('preview catalog entries shape (not registerable)',
  Object.values(catalogResult.catalog).every((e) =>
    e.slot === 'weapon' && (e.hands === 1 || e.hands === 2)
    && e.socket === PRIMARY_SOCKET && Array.isArray(e.parts) && Array.isArray(e.glowCores)));

// ---- 깊은 복사 + 동결
const a = getWeapon('hellfire_axe');
check('returned weapon deeply frozen',
  Object.isFrozen(a) && Object.isFrozen(a.weapon) && Object.isFrozen(a.weapon.parts)
  && Object.isFrozen(a.weapon.parts[0]) && Object.isFrozen(a.weapon.parts[0].position)
  && Object.isFrozen(a.weapon.glowCores[0].aura));
try { a.weapon.parts[0].ratio = 0.99; } catch { /* strict-mode throw is fine */ }
try { a.weapon.hands = 1; } catch { /* ditto */ }
const b = getWeapon('hellfire_axe');
check('mutation of returned copy does not leak',
  b.weapon.parts[0].ratio !== 0.99 && b.weapon.hands === 2 && a.weapon !== b.weapon);
check('list frozen', Object.isFrozen(listed) && Object.isFrozen(listed.weapons[0]));

// ---- 반례: fail-closed 검증기
const base = () => clone(getWeapon('hellfire_axe').weapon);

let bad = base(); bad.parts[0].materialCode = 'OBSIDIAN_X';
check('counterexample unregistered material', hasDetail(validateWeapon(bad), 'unregistered material'));

bad = base(); delete bad.hands;
check('counterexample hands missing', hasDetail(validateWeapon(bad), 'hands'));
bad = base(); bad.hands = 0;
check('counterexample hands 0', hasDetail(validateWeapon(bad), 'hands'));
bad = base(); bad.hands = 3;
check('counterexample hands 3', hasDetail(validateWeapon(bad), 'hands'));
bad = base(); bad.hands = '2';
check('counterexample hands string', hasDetail(validateWeapon(bad), 'hands'));
bad = base(); bad.suppressShield = false; // 양손인데 방패 억제 누락
check('counterexample two-hand without shield suppression', hasDetail(validateWeapon(bad), 'suppressShield'));

bad = base(); bad.triangleBudget = bad.totalTriangles - 1;
check('counterexample triangle budget exceeded', hasDetail(validateWeapon(bad), 'exceeded'));
bad = base(); bad.parts[0].triangles += 5000; bad.totalTriangles += 5000;
check('counterexample budget exceeded via parts', hasDetail(validateWeapon(bad), 'exceeded'));
bad = base(); bad.triangleBudget = 999999;
check('counterexample budget above cap', hasDetail(validateWeapon(bad), 'triangleBudget'));

const dupPack = [base(), base()];
check('counterexample duplicate id in pack', hasDetail(validatePack(dupPack), 'duplicate id'));
check('counterexample duplicate id catalog rejected', !buildSetEquipCatalog(dupPack).ok);

bad = base(); bad.parts[0].ratio = 0.5;
check('counterexample ratio sum != 1', hasDetail(validateWeapon(bad), 'ratio sum'));
bad = base(); bad.parts[1].id = bad.parts[0].id;
check('counterexample duplicate part id', hasDetail(validateWeapon(bad), 'duplicate part id'));
bad = base(); bad.socket = 'L_ShieldSocket';
check('counterexample wrong primary socket', hasDetail(validateWeapon(bad), 'primary socket'));
bad = base(); bad.glowCores[0].partId = 'no_such_part';
check('counterexample glow core part missing', hasDetail(validateWeapon(bad), 'glow core part'));
bad = base(); bad.glowCores[0].aura.blending = 'normal';
check('counterexample aura not additive', hasDetail(validateWeapon(bad), 'additive'));
bad = base(); bad.parts[0].roughness = 0.3;
check('counterexample PBR copy rejected', hasDetail(validateWeapon(bad), 'PBR'));
bad = base(); bad.coordinateFrame.floorOffsetY = 0;
check('counterexample floor offset mismatch', hasDetail(validateWeapon(bad), 'floorOffsetY'));
bad = base(); bad.parts[0].position = [0, Number.NaN, 0];
check('counterexample NaN position', !validateWeapon(bad).ok);
bad = base(); bad.extraField = true;
check('counterexample unknown key', hasDetail(validateWeapon(bad), 'unknown key'));

// 오염 입력: 접근자 / 프로토타입 오염 / 비객체 / 미등록 id
const getterWeapon = base();
Object.defineProperty(getterWeapon, 'hands', { enumerable: true, get: () => 2 });
check('counterexample accessor hands rejected', !validateWeapon(getterWeapon).ok);
const polluted = JSON.parse('{"__proto__":{"polluted":true}}');
check('counterexample proto key rejected', !validateWeapon(polluted).ok && {}.polluted === undefined);
check('counterexample null / array / string defs',
  !validateWeapon(null).ok && !validateWeapon([]).ok && !validateWeapon('hellfire_axe').ok);
check('counterexample unknown weapon id', !getWeapon('no_such_weapon').ok && !getWeapon(42).ok && !getWeapon().ok);
check('counterexample empty pack', !validatePack([]).ok && !validatePack('x').ok);

// 쌍검 정책 반례: 보조 소켓 누락 / mirror 누락
bad = clone(twin); bad.sockets = [PRIMARY_SOCKET];
check('counterexample twin missing offhand socket', !validateWeapon(bad).ok);
bad = clone(twin);
bad.parts = bad.parts.map((p) => (p.parentSocket === OFFHAND_SOCKET ? { ...p, mirror: false } : p));
check('counterexample twin offhand not mirrored', hasDetail(validateWeapon(bad), 'mirror'));

// ---- 순수성: 소스에 DOM/난수 없음
const src = readFileSync(new URL('../src/items_3d_weapons_pack2.js', import.meta.url), 'utf8');
check('src has no DOM / randomness',
  !/Math\.random|document\.|window\.|localStorage|setTimeout|setInterval/.test(src));
check('src states render unverified', src.includes('실제 렌더 미검증'));


check('DOT 7860921181: pack ids unregistered preview, mapping explicit',
  catalogResult.preview === true && catalogResult.registerable === false
  && Object.values(catalogResult.catalog).every((e) => e.viewerRegistered === false && e.preview === true)
  && catalogResult.catalog.hellfire_axe.viewerCandidateId === null
  && catalogResult.catalog.blood_pact_twin_swords.viewerCandidateId === 'shadow_daggers'
  && catalogResult.catalog.dark_crossbow.mainIds.join() === 'w_crossbow'
  && VIEWER_WEAPON_CANDIDATES.includes('flame_sword')
  && VERIFICATION_LEVELS.dataDefinitionChecked === true
  && VERIFICATION_LEVELS.loadVerified === false
  && VERIFICATION_LEVELS.equipVerified === false
  && VERIFICATION_LEVELS.judgementVerified === false);
bad = base(); bad.viewerCandidateId = 'fake_sword';
check('counterexample fake viewer candidate', hasDetail(validateWeapon(bad), 'viewerCandidateId'));
bad = base(); bad.viewerRegistered = true;
check('counterexample claimed viewer registration', hasDetail(validateWeapon(bad), 'viewerRegistered'));

console.log(`GG2 weapons pack2 QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
