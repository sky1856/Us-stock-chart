// CC1 item_3d_sockets 단위 QA — node medieval-guild/qa/rpg_item_3d_sockets_test.js
import assert from 'node:assert/strict';
import {
  SOCKETS, EMPTY_SOCKETS, CLASS_IDS, CLASS_PRESETS, RARITY_AURA, SLOT_TO_SOCKETS,
  ITEM_3D_SOCKETS_SOURCE, normalizeClassId, normalizeRarity,
  resolveSocketPreset, resolveItem3dSockets, resolveItem3dSocketsFromDungeon, resolveEquippedUids,
} from '../src/dungeon/item_3d_sockets.js';

let checks = 0;
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const ok = (v, msg) => { assert.ok(v, msg); checks++; };

// ── 카탈로그: 엔진 v4.1 소켓 5종 고정, 직업 4종 전 소켓 프리셋 존재 ──
eq(SOCKETS, ['HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket'], '소켓 5종 고정');
eq(CLASS_IDS, ['warrior', 'mage', 'rogue', 'ranger'], '본편 직업 4종');
for (const cls of CLASS_IDS) {
  for (const socket of SOCKETS) {
    const p = CLASS_PRESETS[cls].sockets[socket];
    ok(p && typeof p.meshId === 'string' && p.meshId.length > 0, `${cls}/${socket} 메시 존재`);
    ok(/^#[0-9a-f]{6}$/.test(p.baseTint), `${cls}/${socket} 색조 hex`);
    ok(p.scale > 0 && p.scale <= 2, `${cls}/${socket} 스케일 범위`);
  }
}
eq(new Set(CLASS_IDS.map((c) => CLASS_PRESETS[c].sockets.R_SwordSocket.meshId)).size, 4, '직업별 무기 메시 상이');
ok(CLASS_PRESETS.warrior.sockets.L_PauldronSocket.meshId !== CLASS_PRESETS.warrior.sockets.R_PauldronSocket.meshId, '좌우 견갑 메시 분리');

// ── 등급 오라 단조 증가 (일반<마법<희귀<전설<세트) ──
const order = ['normal', 'magic', 'rare', 'legendary', 'set'];
for (let i = 1; i < order.length; i++) {
  ok(RARITY_AURA[order[i]].auraIntensity > RARITY_AURA[order[i - 1]].auraIntensity, `오라 강도 ${order[i - 1]}<${order[i]}`);
  ok(RARITY_AURA[order[i]].auraRadius > RARITY_AURA[order[i - 1]].auraRadius, `오라 반경 ${order[i - 1]}<${order[i]}`);
}
eq(RARITY_AURA.normal.auraIntensity, 0, '일반 등급 오라 없음');
eq(RARITY_AURA.set.auraIntensity, 1, '세트 오라 최대');

// ── 별칭 정규화 (본편 표기 + 레거시) ──
eq(normalizeClassId('warrior'), 'warrior', 'warrior');
eq(normalizeClassId('ash_knight'), 'warrior', 'ash_knight→warrior');
eq(normalizeClassId('fire_mage'), 'mage', 'fire_mage→mage');
eq(normalizeClassId('flame_mage'), 'mage', 'flame_mage→mage');
eq(normalizeClassId('shadow_assassin'), 'rogue', 'shadow_assassin→rogue');
eq(normalizeClassId('archer'), 'ranger', 'archer→ranger');
eq(normalizeClassId('궁수'), 'ranger', '궁수→ranger');
eq(normalizeClassId('paladin'), null, '알 수 없는 직업 null');
eq(normalizeClassId(42), null, '비문자열 직업 null');
eq(normalizeRarity('common'), 'normal', 'common→normal');
eq(normalizeRarity('fine'), 'magic', 'fine→magic');
eq(normalizeRarity('전설'), 'legendary', '전설→legendary');
eq(normalizeRarity('mythic'), null, '알 수 없는 등급 null');

// ── 빈 장비: 전 소켓 null 명시, 예외 없음 ──
for (const empty of [{}, null, undefined, { helmet: null, weapon: null }]) {
  const r = resolveItem3dSockets(empty, { classId: 'warrior' });
  eq(r.ok, true, '빈 장비 ok');
  eq(r.sockets, EMPTY_SOCKETS, '빈 장비 전 소켓 null');
  eq(r.emptySockets, SOCKETS, '빈 소켓 목록 전체');
  eq(r.aura.intensity, 0, '빈 장비 오라 0');
  eq(r.aura.color, null, '빈 장비 오라 색상 null');
}
eq(resolveItem3dSockets({}).classId, 'warrior', '직업 생략 시 본편 기본 warrior');

// ── 기본 장착: 슬롯→소켓 매핑, armor 양쪽 견갑 미러링 ──
const full = resolveItem3dSockets({
  helmet: { id: 'h1', rarity: 'rare' },
  armor: { id: 'a1', rarity: 'magic' },
  weapon: { id: 'w1', rarity: 'legendary' },
  shield: { id: 's1', rarity: 'normal' },
}, { classId: 'warrior' });
eq(full.ok, true, '풀 장착 ok');
eq(full.emptySockets, [], '풀 장착 빈 소켓 없음');
eq(full.sockets.HelmetSocket.itemId, 'h1', '투구→HelmetSocket');
eq(full.sockets.L_PauldronSocket.itemId, 'a1', '갑옷→L 견갑');
eq(full.sockets.R_PauldronSocket.itemId, 'a1', '갑옷→R 견갑 미러링');
ok(full.sockets.L_PauldronSocket.meshId !== full.sockets.R_PauldronSocket.meshId, '미러링해도 좌우 메시 분리');
eq(full.sockets.R_SwordSocket.meshId, 'warrior_longsword', '전사 무기 메시');
eq(full.sockets.L_ShieldSocket.itemId, 's1', '방패→L_ShieldSocket');
eq(full.sockets.R_SwordSocket.trimTint, RARITY_AURA.legendary.color, '등급 색조 trim 반영');
eq(full.aura.intensity, RARITY_AURA.legendary.auraIntensity, '집계 오라=최대 등급');
eq(full.aura.contributors.length, 4, '견갑 미러링은 출처 1건으로 중복 제거');

// 본편 별칭 슬롯(helm) + uid 문자열 장비(세이브 스키마) 수용
const alias = resolveItem3dSockets({ helm: 'uid-123', mainhand: { uid: 'u2', grade: 'common' } }, { classId: 'mage' });
eq(alias.ok, true, '별칭 슬롯 ok');
eq(alias.sockets.HelmetSocket.itemId, 'uid-123', 'uid 문자열 아이템 수용');
eq(alias.sockets.HelmetSocket.rarityAssumed, true, '등급 미상 가정 명시');
eq(alias.sockets.R_SwordSocket.meshId, 'mage_flame_staff', '마법사 무기=지팡이(소켓명은 R_SwordSocket 유지)');

// 소켓 없는 본편 슬롯은 거부 아닌 분리 기록
const noSocket = resolveItem3dSockets({ gloves: { id: 'g1', rarity: 'rare' }, ring: { id: 'r1' } }, { classId: 'rogue' });
eq(noSocket.ok, true, '장갑/반지 ok');
eq(noSocket.knownNoSocket, ['gloves', 'ring'], '소켓 없는 슬롯 기록');
eq(noSocket.sockets, EMPTY_SOCKETS, '장갑/반지는 소켓 미점유');

// ── 양손무기: 방패 소켓 강제 null + suppressed 기록 ──
for (const flag of [{ twoHanded: true }, { twoHand: true }, { hands: 2 }]) {
  const r = resolveItem3dSockets({
    weapon: { id: 'gs', rarity: 'rare', ...flag },
    shield: { id: 'sh', rarity: 'legendary' },
  }, { classId: 'warrior' });
  eq(r.sockets.L_ShieldSocket, null, `양손(${JSON.stringify(flag)}) 방패 소켓 null`);
  eq(r.suppressed.length, 1, '양손 방패 suppressed 1건');
  eq(r.suppressed[0].reason, 'two_handed_weapon', 'suppressed 사유');
  eq(r.aura.intensity, RARITY_AURA.rare.auraIntensity, '억제된 방패 오라 미집계');
}
const oneHand = resolveItem3dSockets({
  weapon: { id: 'sw', rarity: 'rare', hands: 1 }, shield: { id: 'sh', rarity: 'rare' },
}, { classId: 'warrior' });
ok(oneHand.sockets.L_ShieldSocket !== null, '한손무기는 방패 유지');

// ── 세트 오라: setId 승격, 2피스 보너스 1회, 중복 장착 가산 차단 ──
const setTwo = resolveItem3dSockets({
  helmet: { id: 'sh1', rarity: 'legendary', setId: 'ash_warden' },
  armor: { id: 'sa1', rarity: 'legendary', setId: 'ash_warden' },
}, { classId: 'warrior' });
eq(setTwo.sockets.HelmetSocket.rarity, 'set', 'setId 있으면 세트 등급 승격');
eq(setTwo.aura.intensity, 1, '세트 오라 최대 강도');
eq(setTwo.aura.color, RARITY_AURA.set.color, '세트 오라 색상');
eq(setTwo.aura.setBonusApplied, true, '세트 2피스 보너스 적용 표시');
eq(setTwo.aura.contributors.length, 2, '세트 기여 출처 2건(견갑 중복 제외)');

const setOne = resolveItem3dSockets({
  helmet: { id: 'sh1', rarity: 'set', setId: 'ash_warden' },
}, { classId: 'warrior' });
eq(setOne.aura.setBonusApplied, false, '세트 1피스는 보너스 없음');
eq(setOne.aura.intensity, 1, '세트 1피스도 세트 오라');

// 같은 아이템 중복 참조를 여러 슬롯에 넣어도 오라는 합산되지 않는다(최대값)
const dupItem = { id: 'dup', rarity: 'magic' };
const dup = resolveItem3dSockets({ helmet: dupItem, armor: dupItem, weapon: dupItem }, { classId: 'warrior' });
eq(dup.aura.intensity, RARITY_AURA.magic.auraIntensity, '중복 아이템 오라 가산 없음');

// epic(본편 영웅) 수용: 희귀<영웅<전설
const epic = resolveItem3dSockets({ weapon: { id: 'e1', rarity: 'epic' } }, { classId: 'ranger' });
eq(epic.ok, true, 'epic 수용');
ok(epic.aura.intensity > RARITY_AURA.rare.auraIntensity, 'epic 오라 > rare');
ok(epic.aura.intensity < RARITY_AURA.legendary.auraIntensity, 'epic 오라 < legendary');
eq(epic.sockets.R_SwordSocket.meshId, 'ranger_longbow', '궁수 무기=장궁');

// ── 오염 입력: 예외 없이 거부(rejected), 정상 슬롯은 유지 ──
const polluted = JSON.parse('{"__proto__":{"polluted":true},"helmet":{"id":"h","rarity":"rare"}}');
const pr = resolveItem3dSockets(polluted, { classId: 'warrior' });
eq({}.polluted, undefined, '프로토타입 오염 없음');
ok(pr.rejected.some((x) => x.reason === 'polluted_key'), '오염 키 거부 기록');
ok(pr.sockets.HelmetSocket !== null, '오염 키 있어도 정상 슬롯 유지');

const badCases = [
  [{ cape: { id: 'c1' } }, 'unknown_slot'],
  [{ helmet: { id: 'h', rarity: 'mythic' } }, 'unknown_rarity'],
  [{ helmet: { id: 'h', slot: 'weapon', rarity: 'rare' } }, 'slot_mismatch'],
  [{ helmet: 42 }, 'item_not_object'],
  [{ helmet: ['x'] }, 'item_not_object'],
  [{ helmet: '' }, 'empty_item_id'],
  [{ helmet: { id: 'h' }, helm: { id: 'h2' } }, 'duplicate_socket'],
];
for (const [input, reason] of badCases) {
  const r = resolveItem3dSockets(input, { classId: 'warrior' });
  eq(r.ok, false, `${reason} ok=false`);
  ok(r.rejected.some((x) => x.reason === reason), `${reason} 거부 기록`);
}
for (const bad of ['warrior', 42, ['helmet'], true]) {
  const r = resolveItem3dSockets(bad, { classId: 'warrior' });
  eq(r.ok, false, '비객체 equipped 거부');
  eq(r.sockets, EMPTY_SOCKETS, '비객체 equipped 전 소켓 null');
}
const badClass = resolveItem3dSockets({ helmet: { id: 'h', rarity: 'set' } }, { classId: 'paladin' });
eq(badClass.ok, false, '알 수 없는 직업 전체 거부');
eq(badClass.classId, null, '알 수 없는 직업 classId null');
eq(badClass.sockets, EMPTY_SOCKETS, '알 수 없는 직업 전 소켓 null');

// 던지는 getter도 예외 없이 처리
const evil = {};
Object.defineProperty(evil, 'helmet', { enumerable: true, get() { throw new Error('boom'); } });
const evilR = resolveItem3dSockets(evil, { classId: 'warrior' });
eq(evilR.sockets.HelmetSocket, null, '던지는 getter는 빈 슬롯 처리');

// ── 입력 무변경 + 결정론 + 출력 동결 ──
const input = {
  weapon: { id: 'w1', rarity: 'legendary', setId: 'salt_wind' },
  armor: { id: 'a1', grade: '희귀' },
  shield: { id: 's1', rarity: 'magic' },
};
const snapshot = JSON.stringify(input);
const r1 = resolveItem3dSockets(input, { classId: 'shadow_assassin' });
const r2 = resolveItem3dSockets(input, { classId: 'rogue' });
eq(JSON.stringify(input), snapshot, '입력 무변경');
eq(r1, r2, '별칭 직업 포함 결정론(같은 입력 같은 출력)');
eq(r1.classId, 'rogue', '별칭 직업 정규화');
ok(Object.isFrozen(r1) && Object.isFrozen(r1.sockets) && Object.isFrozen(r1.sockets.R_SwordSocket), '출력 동결');
ok(r1.sockets.R_SwordSocket.aura.source === ITEM_3D_SOCKETS_SOURCE, '오라 출처 태그');
ok(r1.sockets.R_SwordSocket.aura.sourceKey.startsWith(`${ITEM_3D_SOCKETS_SOURCE}:weapon:`), '출처 키 형식');

// 키 순서가 달라도 같은 결과
const reordered = { shield: input.shield, armor: input.armor, weapon: input.weapon };
eq(resolveItem3dSockets(reordered, { classId: 'rogue' }), r1, '키 순서 무관 결정론');

// ── 단일 소켓 리졸버 ──
eq(resolveSocketPreset('HelmetSocket', { id: 'h', rarity: 'rare' }, 'archer').meshId,
  'ranger_wind_hood', '단일 소켓 프리셋');
eq(resolveSocketPreset('TailSocket', { id: 'h' }, 'warrior'), null, '알 수 없는 소켓 null');
eq(resolveSocketPreset('HelmetSocket', null, 'warrior'), null, '빈 아이템 null');
eq(resolveSocketPreset('HelmetSocket', { id: 'h', rarity: '???' }, 'warrior'), null, '알 수 없는 등급 null');
eq(resolveSocketPreset('HelmetSocket', { id: 'h' }, 'paladin'), null, '알 수 없는 직업 null');
ok(SLOT_TO_SOCKETS.armor.length === 2, 'armor는 2소켓 매핑');


// ── 본편 경계: equipped 슬롯→UID를 inventory 인스턴스로 해석 (DOT #158 보완) ──
const dungeon = {
  equipped: { weapon: 'u-w', helmet: 'u-h', armor: 'u-a', shield: 'u-s', gloves: 'u-g', ring: null, boots: null },
  inventory: [
    { uid: 'u-w', itemId: 'saltbrand', templateId: 'saltbrand', name: '소금불꽃 검', slot: 'weapon', rarity: 'legendary', level: 12, setId: null, base: { atk: 40 }, affixes: [{ id: 'a1', stat: 'atk', value: 9 }, { id: 'a2', stat: 'crit', value: 5 }], sockets: ['ruby'] },
    { uid: 'u-h', itemId: 'ash_helm', slot: 'helm', rarity: 'legendary', setId: 'ash_warden', base: { def: 12 }, affixes: [{ id: 'a3', stat: 'def', value: 4 }], sockets: [] },
    { uid: 'u-a', itemId: 'ash_armor', slot: 'armor', rarity: 'epic', setId: 'ash_warden', base: { def: 20 }, affixes: [], sockets: ['topaz', null], lv: 5, enchantLevel: 3, runes: ['rune_fire'] },
    { uid: 'u-s', itemId: 'orb_shield', slot: 'shield', base: { def: 6 }, orbs: { rarity: 'rare', mods: [{ id: 'm1', stat: 'def', value: 3 }] } },
    { uid: 'u-g', itemId: 'gloves1', slot: 'gloves', rarity: 'magic', base: {} },
  ],
};
const snapD = JSON.stringify(dungeon);
const fromDungeon = resolveItem3dSocketsFromDungeon(dungeon, { classId: 'warrior' });
eq(fromDungeon.ok, true, '본편 dungeon 해석 ok');
eq(fromDungeon.emptySockets, [], 'UID 해석으로 5소켓 전부 점유');
eq(fromDungeon.sockets.R_SwordSocket.rarity, 'legendary', '무기 UID→전설 등급 반영(일반 가정 아님)');
eq(fromDungeon.sockets.R_SwordSocket.rarityAssumed, false, '해석된 등급은 가정 아님');
eq(fromDungeon.sockets.R_SwordSocket.uid, 'u-w', '소켓에 uid 보존');
eq(fromDungeon.sockets.R_SwordSocket.visualOptions.affixes.length, 2, '접사 옵션 반영');
eq(fromDungeon.sockets.R_SwordSocket.visualOptions.gems, ['ruby'], '보석 소켓 옵션 반영');
ok(fromDungeon.sockets.R_SwordSocket.aura.intensity > RARITY_AURA.legendary.auraIntensity, '옵션 부스트로 오라 강화');
ok(fromDungeon.sockets.R_SwordSocket.aura.optionBoost > 0 && fromDungeon.sockets.R_SwordSocket.aura.optionBoost <= 0.12, '옵션 부스트 상한');
eq(fromDungeon.sockets.HelmetSocket.rarity, 'set', '투구 setId→세트 오라');
eq(fromDungeon.sockets.L_PauldronSocket.rarity, 'set', '갑옷 setId 승격(양쪽 견갑)');
eq(fromDungeon.sockets.L_PauldronSocket.visualOptions.enchantLevel, 3, '인챈트 옵션 반영');
eq(fromDungeon.sockets.L_PauldronSocket.visualOptions.runes, ['rune_fire'], '룬 옵션 반영');
eq(fromDungeon.sockets.L_ShieldSocket.rarity, 'rare', 'orbs.rarity 등급 반영');
eq(fromDungeon.sockets.L_ShieldSocket.visualOptions.orbMods.length, 1, '오브 모드 반영');
eq(fromDungeon.knownNoSocket, ['gloves'], '장갑 UID는 소켓 없음 분리');
eq(JSON.stringify(dungeon), snapD, 'dungeon 입력 무변경');
eq(resolveItem3dSocketsFromDungeon(JSON.parse(snapD), { classId: 'warrior' }), fromDungeon, '저장/복원 후 동일 결과');
eq(resolveEquippedUids(dungeon.equipped, dungeon.inventory, { classId: 'warrior' }), fromDungeon, 'resolveEquippedUids 동일 경계');

// 못 푸는 UID는 일반 등급 가정 없이 거부
const missing = resolveItem3dSocketsFromDungeon({ equipped: { weapon: 'ghost' }, inventory: [] }, { classId: 'warrior' });
eq(missing.ok, false, '미해석 UID ok=false');
eq(missing.sockets.R_SwordSocket, null, '미해석 UID 소켓 null');
ok(missing.rejected.some((x) => x.reason === 'unresolved_uid'), 'unresolved_uid 거부 기록');
// 중복 UID 사본은 임의 선택 없이 거부
const dupUid = resolveItem3dSocketsFromDungeon(
  { equipped: { weapon: 'u1' }, inventory: [{ uid: 'u1', itemId: 'a', rarity: 'rare', base: {} }, { uid: 'u1', itemId: 'b', rarity: 'legendary', base: {} }] },
  { classId: 'warrior' });
eq(dupUid.sockets.R_SwordSocket, null, '중복 UID 소켓 null');
ok(dupUid.rejected.some((x) => x.reason === 'duplicate_inventory_uid'), 'duplicate_inventory_uid 거부');
// 같은 UID를 두 슬롯에 장착하면 두 번째 거부(오라 이중 가산 차단)
const dupEquip = resolveItem3dSocketsFromDungeon(
  { equipped: { weapon: 'u1', helmet: 'u1' }, inventory: [{ uid: 'u1', itemId: 'a', slot: 'weapon', rarity: 'rare', base: {} }] },
  { classId: 'warrior' });
ok(dupEquip.rejected.some((x) => x.reason === 'duplicate_equipped_uid' || x.reason === 'slot_mismatch'), '중복 장착 UID 거부');
// 인스턴스 슬롯 불일치 거부
const mismatch = resolveItem3dSocketsFromDungeon(
  { equipped: { helmet: 'u1' }, inventory: [{ uid: 'u1', itemId: 'a', slot: 'weapon', rarity: 'rare', base: {} }] },
  { classId: 'warrior' });
eq(mismatch.sockets.HelmetSocket, null, '슬롯 불일치 인스턴스 소켓 null');
ok(mismatch.rejected.some((x) => x.reason === 'slot_mismatch'), 'slot_mismatch 거부');
// 양손무기 인스턴스면 방패 소켓 억제 유지
const twoHandInst = resolveItem3dSocketsFromDungeon(
  { equipped: { weapon: 'u1', shield: 'u2' }, inventory: [
    { uid: 'u1', itemId: 'gs', slot: 'weapon', rarity: 'rare', base: { twoHanded: true } },
    { uid: 'u2', itemId: 'sh', slot: 'shield', rarity: 'legendary', base: {} }] },
  { classId: 'warrior' });
eq(twoHandInst.sockets.L_ShieldSocket, null, '인스턴스 양손무기 방패 억제');
eq(twoHandInst.suppressed.length, 1, '양손 suppressed 기록');

console.log(`rpg_item_3d_sockets_test: ${checks} checks passed`);
