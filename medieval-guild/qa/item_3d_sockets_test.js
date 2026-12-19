// item_3d_sockets.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/item_3d_sockets_test.js
import {
  ITEM_3D_SOCKETS_VERSION, SOCKETS, SOCKET_META, EQUIP_SLOTS, COMPAT_SLOTS,
  CLASSES, GRADES, RARITIES, SLOT_TO_SOCKETS, PRESETS,
  normalizeSlot, normalizeRarity, normalizeGrade, normalizeClass,
  socketsForSlot, listSockets, parseTint, auraForGrade,
  getPreset, listPresets, resolveItem, resolveEquipment,
} from '../src/dungeon/item_3d_sockets.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const deepFrozen = (v) => v === null || typeof v !== 'object'
  || (Object.isFrozen(v) && Object.values(v).every(deepFrozen));

/* ── 카탈로그 무결성 ── */
check('version', ITEM_3D_SOCKETS_VERSION === 1);
check('5 sockets exact', eq(SOCKETS,
  ['HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket']));
check('listSockets copy', eq(listSockets(), SOCKETS) && listSockets() !== SOCKETS);
check('socket meta all', SOCKETS.every((s) => SOCKET_META[s]
  && SOCKET_META[s].anchor.length === 3 && SOCKET_META[s].rotation.length === 3));
check('slots/grades/classes', eq(EQUIP_SLOTS, ['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots'])
  && eq(COMPAT_SLOTS, ['shield', 'offhand']) && eq(CLASSES, ['warrior', 'mage', 'rogue', 'ranger'])
  && eq(GRADES, ['common', 'rare', 'legendary']) && RARITIES.length === 7);
check('presets 60 unique', PRESETS.length === 60
  && new Set(PRESETS.map((p) => `${p.socket}|${p.classId}|${p.grade}`)).size === 60);
check('presets frozen deep', deepFrozen(PRESETS) && deepFrozen(SLOT_TO_SOCKETS));
check('every combo resolvable', SOCKETS.every((s) => CLASSES.every((c) => GRADES.every(
  (g) => getPreset(s, c, g) && getPreset(s, c, g).socket === s))));
check('listPresets filters', listPresets().length === 60
  && listPresets({ socket: 'HelmetSocket' }).length === 12
  && listPresets({ classId: 'mage' }).length === 15
  && listPresets({ grade: 'epic' }).length === 20
  && listPresets({ socket: 'HelmetSocket', classId: 'rogue', grade: 'rare' }).length === 1);

/* ── 정규화 ── */
check('slot aliases', normalizeSlot(' Weapon ') === 'weapon' && normalizeSlot('helm') === 'helmet'
  && normalizeSlot('off_hand') === 'offhand' && normalizeSlot('shield') === 'shield');
check('rarity->grade compat', normalizeGrade('magic') === 'common' && normalizeGrade('epic') === 'rare'
  && normalizeGrade('set') === 'legendary' && normalizeGrade('unique') === 'legendary'
  && normalizeGrade('common') === 'common' && normalizeRarity('EPIC') === 'epic');
check('class aliases', normalizeClass('knight') === 'warrior' && normalizeClass('archer') === 'ranger'
  && normalizeClass('assassin') === 'rogue' && normalizeClass('wizard') === 'mage');
// 반례: 알 수 없는 값은 null (엄격 조회)
check('unknown -> null', normalizeSlot('amulet') === null && normalizeGrade('mythic') === null
  && normalizeRarity('') === null && normalizeClass('paladin') === null
  && normalizeSlot(42) === null && normalizeGrade(null) === null && normalizeClass({}) === null);
check('getPreset strict null', getPreset('NoSocket', 'warrior', 'rare') === null
  && getPreset('HelmetSocket', 'paladin', 'rare') === null
  && getPreset('HelmetSocket', 'warrior', 'mythic') === null);
check('listPresets bad filter empty', listPresets({ socket: 'x' }).length === 0
  && listPresets({ classId: 'x' }).length === 0 && listPresets({ grade: 'x' }).length === 0
  && listPresets(null).length === 60);

/* ── 슬롯→소켓 매핑 ── */
check('weapon->R_Sword', eq(socketsForSlot('weapon'), ['R_SwordSocket']));
check('helmet->Helmet', eq(socketsForSlot('helmet'), ['HelmetSocket']));
check('armor->both pauldrons', eq(socketsForSlot('armor'), ['L_PauldronSocket', 'R_PauldronSocket']));
check('gloves->both pauldrons', eq(socketsForSlot('gloves'), ['L_PauldronSocket', 'R_PauldronSocket']));
check('shield/offhand->L_Shield', eq(socketsForSlot('shield'), ['L_ShieldSocket'])
  && eq(socketsForSlot('offhand'), ['L_ShieldSocket']));
check('ring/boots unmapped', socketsForSlot('ring').length === 0 && socketsForSlot('boots').length === 0
  && socketsForSlot('amulet').length === 0);

/* ── 색조 hex/숫자 양쪽 ── */
const t1 = parseTint('#c9a227');
check('tint hex', t1.hex === '#c9a227' && t1.value === 0xc9a227 && eq(t1.rgb, [201, 162, 39]));
check('tint number roundtrip', parseTint(0xc9a227).hex === '#c9a227'
  && parseTint(parseTint('#000001').value).hex === '#000001'
  && parseTint('E06A1B').value === 0xe06a1b);
check('tint invalid null', parseTint('#xyz') === null && parseTint(-1) === null
  && parseTint(0x1000000) === null && parseTint(NaN) === null && parseTint(null) === null
  && parseTint('#fff') === null);
check('preset tint both forms', PRESETS.every((p) => parseTint(p.tint.hex).value === p.tint.value
  && parseTint(p.trim.value).hex === p.trim.hex));

/* ── 오라 등급별 강도/반경/색 ── */
const auraOrder = RARITIES.map((r) => auraForGrade(r));
check('aura monotonic', auraOrder.every((a, i) => i === 0
  || (a.intensity > auraOrder[i - 1].intensity && a.radius > auraOrder[i - 1].radius)));
check('aura common off / legendary max', auraForGrade('common').enabled === false
  && auraForGrade('common').intensity === 0 && auraForGrade('legendary').intensity === 1
  && auraForGrade('legendary').enabled === true);
check('aura colors distinct', new Set(auraOrder.map((a) => a.color.hex)).size === 7);
check('aura unknown -> common', auraForGrade('mythic').intensity === 0
  && auraForGrade(undefined).rarity === 'common');

/* ── 직업별 형태 차이 ── */
const shapeOf = (socket, c) => getPreset(socket, c, 'rare').shape;
check('weapon shapes per class', shapeOf('R_SwordSocket', 'warrior') === 'sword'
  && shapeOf('R_SwordSocket', 'mage') === 'staff'
  && shapeOf('R_SwordSocket', 'rogue') === 'dagger'
  && shapeOf('R_SwordSocket', 'ranger') === 'bow');
check('helmet shapes per class', shapeOf('HelmetSocket', 'warrior') === 'great_helm'
  && shapeOf('HelmetSocket', 'mage') === 'hood'
  && shapeOf('HelmetSocket', 'rogue') === 'shadow_cowl'
  && shapeOf('HelmetSocket', 'ranger') === 'feather_hood');
check('shield shapes per class', shapeOf('L_ShieldSocket', 'warrior') === 'kite_shield'
  && shapeOf('L_ShieldSocket', 'mage') === 'spell_orb'
  && shapeOf('L_ShieldSocket', 'rogue') === 'offhand_dagger'
  && shapeOf('L_ShieldSocket', 'ranger') === 'buckler');
check('grade style escalates', GRADES.every((g, i) => i === 0
  || getPreset('HelmetSocket', 'warrior', g).scale > getPreset('HelmetSocket', 'warrior', GRADES[i - 1]).scale)
  && getPreset('HelmetSocket', 'warrior', 'legendary').detail === 2);

/* ── 단일 아이템 resolve ── */
const armorAtt = resolveItem({ id: 'a1', slot: 'armor', grade: 'rare', classId: 'warrior' });
check('armor two attachments', armorAtt.length === 2
  && eq(armorAtt.map((a) => a.socket), ['L_PauldronSocket', 'R_PauldronSocket'])
  && armorAtt.every((a) => a.shape === 'plate_pauldron' && a.itemId === 'a1' && a.mirrored === false));
const gloveAtt = resolveItem({ slot: 'gloves', grade: 'rare', classId: 'warrior' });
check('gloves smaller than armor', gloveAtt.length === 2
  && gloveAtt[0].scale < armorAtt[0].scale && gloveAtt[0].presetId === armorAtt[0].presetId);
check('compat rarity kept, tier normalized', (() => {
  const a = resolveItem({ slot: 'weapon', rarity: 'epic', classId: 'mage' })[0];
  return a.grade === 'rare' && a.rarity === 'epic' && a.shape === 'staff'
    && a.aura.intensity === auraForGrade('epic').intensity;
})());
check('opts class overrides item', resolveItem(
  { slot: 'weapon', grade: 'common', classId: 'warrior' }, { classId: 'ranger' })[0].shape === 'bow');
check('custom tint hex & number', resolveItem({ slot: 'helmet', tint: '#112233' })[0].tint.value === 0x112233
  && resolveItem({ slot: 'helmet', color: 0x445566 })[0].tint.hex === '#445566');
check('bad tint falls back to grade tint', resolveItem(
  { slot: 'helmet', grade: 'rare', tint: 'not-a-color' })[0].tint.hex === '#c9a227');
// 반례: 잘못된 입력은 빈 배열, 예외 없음
check('invalid item -> []', [null, undefined, 42, 'weapon', [], {}, { slot: 'amulet' },
  { slot: 'ring', grade: 'legendary' }, { slot: 'boots' }].every((v) => resolveItem(v).length === 0));
check('unknown grade/class absorbed', (() => {
  const a = resolveItem({ slot: 'weapon', grade: 'mythic', classId: 'paladin' })[0];
  return a.grade === 'common' && a.classId === 'warrior' && a.shape === 'sword' && a.aura.enabled === false;
})());

/* ── 장착 맵 전체 resolve ── */
const full = resolveEquipment({
  weapon: { id: 'w', grade: 'legendary' }, helmet: { grade: 'rare' },
  armor: { grade: 'rare' }, gloves: { grade: 'common' },
  ring: { grade: 'epic' }, boots: { grade: 'magic' }, shield: { grade: 'rare' },
}, { classId: 'warrior' });
check('full map all sockets filled', SOCKETS.every((s) => full.sockets[s])
  && full.attachments.length === 5 && full.classId === 'warrior');
check('full map shapes', full.sockets.R_SwordSocket.shape === 'sword'
  && full.sockets.L_ShieldSocket.shape === 'kite_shield'
  && full.sockets.HelmetSocket.shape === 'great_helm');
check('ring/boots reported unmapped', eq(full.unmapped, ['boots', 'ring']) && full.ignored.length === 0);
// 경합 반례: common armor vs legendary gloves → 오라 높은 gloves 승, 동률이면 armor 승
check('pauldron conflict by aura', resolveEquipment({
  armor: { grade: 'common' }, gloves: { grade: 'legendary' },
}, 'warrior').sockets.L_PauldronSocket.slot === 'gloves');
check('pauldron tie -> armor', resolveEquipment({
  gloves: { grade: 'rare' }, armor: { grade: 'rare' },
}, 'warrior').sockets.R_PauldronSocket.slot === 'armor');
check('shield tie -> shield over offhand', resolveEquipment({
  offhand: { grade: 'rare' }, shield: { grade: 'rare' },
}, 'warrior').sockets.L_ShieldSocket.slot === 'shield');
// rogue 쌍단검 미러링: 왼손 비면 미러, 방패 있으면 미러 없음
const rogue = resolveEquipment({ weapon: { grade: 'rare' } }, 'rogue');
check('rogue mirror dagger', rogue.sockets.L_ShieldSocket.shape === 'offhand_dagger'
  && rogue.sockets.L_ShieldSocket.mirrored === true
  && rogue.sockets.R_SwordSocket.shape === 'dagger');
check('rogue no mirror with shield', resolveEquipment({
  weapon: { grade: 'rare' }, shield: { grade: 'common' },
}, 'rogue').sockets.L_ShieldSocket.mirrored === false);
check('non-rogue no mirror', resolveEquipment({ weapon: { grade: 'rare' } }, 'mage')
  .sockets.L_ShieldSocket === null);
check('array form equipped', (() => {
  const r = resolveEquipment([{ slot: 'weapon', grade: 'rare' }, { slot: 'helmet', grade: 'common' }], 'ranger');
  return r.sockets.R_SwordSocket.shape === 'bow' && r.sockets.HelmetSocket.shape === 'feather_hood';
})());
check('empty/invalid equipped', [null, undefined, 42, 'x', {}, []].every((v) => {
  const r = resolveEquipment(v);
  return r.attachments.length === 0 && SOCKETS.every((s) => r.sockets[s] === null);
}));
check('unknown slot key ignored', (() => {
  const r = resolveEquipment({ amulet: { grade: 'rare' }, weapon: null }, 'warrior');
  return eq(r.ignored, ['amulet']) && r.attachments.length === 0;
})());

/* ── 결정론 · 입력 불변 · 동결 ── */
const equipA = { gloves: { grade: 'rare' }, armor: { grade: 'rare' }, weapon: { grade: 'epic' } };
const equipB = { weapon: { grade: 'epic' }, armor: { grade: 'rare' }, gloves: { grade: 'rare' } };
check('deterministic regardless of key order',
  eq(resolveEquipment(equipA, 'mage'), resolveEquipment(equipB, 'mage')));
check('deterministic repeat', eq(resolveItem({ slot: 'armor', grade: 'set' }),
  resolveItem({ slot: 'armor', grade: 'set' })));
const frozenInput = Object.freeze({
  weapon: Object.freeze({ slot: 'weapon', grade: 'rare', tint: '#123456' }),
  armor: Object.freeze({ grade: 'common' }),
});
const snapshot = JSON.stringify(frozenInput);
const frozenOut = resolveEquipment(frozenInput, 'warrior');
check('input not mutated (frozen input ok)', JSON.stringify(frozenInput) === snapshot
  && frozenOut.sockets.R_SwordSocket.tint.hex === '#123456');
check('outputs deep frozen', deepFrozen(frozenOut) && deepFrozen(armorAtt)
  && deepFrozen(resolveEquipment({ weapon: { grade: 'rare' } }, 'rogue')));
check('fresh objects each call', resolveItem({ slot: 'helmet' }) !== resolveItem({ slot: 'helmet' })
  && resolveItem({ slot: 'helmet' })[0] !== resolveItem({ slot: 'helmet' })[0]);

console.log(`item_3d_sockets: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
