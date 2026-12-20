// test_offhand_pack4_v43.js — NN2 QA (node, 실패 시 exit 1)
import {
  PACK_ID, ITEMS, STD_CODES, CLASSES, MAIN_CLASS_IDS, PACK_TO_MAIN_CLASS_ID,
  MAIN_TO_PACK_CLASS_ID, QUIVER_EQUIP_RULE, CATEGORIES, CATEGORY_RULES,
  VERIFICATION_LEVELS, validateItem, validatePack, listItems, resolveItem,
  resolveMainClassId, collectGlowSources, validateCombo, packSummary,
} from '../src/dungeon/offhand_pack4_v43.js';

let pass = 0; let failCount = 0;
function check(name, cond, extra = '') {
  if (cond) { pass += 1; console.log(`PASS ${name}`); }
  else { failCount += 1; console.log(`FAIL ${name} ${extra}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const bad = (name, mutate, idx = 0) => {
  const d = clone(ITEMS[idx]); mutate(d);
  const r = validateItem(d);
  check(name, r.ok === false && r.errors.length > 0, JSON.stringify(r));
};
const badCombo = (name, combo) => {
  const r = validateCombo(combo);
  check(name, r.ok === false && r.errors.length > 0, JSON.stringify(r));
};
const byClass = (c) => ITEMS.filter((i) => i.classId === c);

check('pack id', PACK_ID === 'nn2_offhand_pack4');
check('8 items', ITEMS.length === 8);
check('ids unique', new Set(ITEMS.map((i) => i.id)).size === 8);
for (const c of CLASSES) check(`class ${c} = 2`, byClass(c).length === 2);
check('shields = 4', ITEMS.filter((i) => i.category === 'shield').length === 4);
check('quivers = 2', ITEMS.filter((i) => i.category === 'quiver').length === 2);
check('orb+tome = 2', ITEMS.filter((i) => i.category === 'orb' || i.category === 'tome').length === 2);
check('built-in pack validates', validatePack().ok === true, JSON.stringify(validatePack()));
check('summary ok, unverified', packSummary().ok && !packSummary().renderVerified && !packSummary().mainVerified);
check('verification levels', VERIFICATION_LEVELS.dataDefinitionChecked === true
  && VERIFICATION_LEVELS.loadVerified === false && VERIFICATION_LEVELS.equipVerified === false
  && VERIFICATION_LEVELS.judgementVerified === false && VERIFICATION_LEVELS.renderVerified === false);
check('all preview', ITEMS.every((i) => i.preview && !i.mainVerified && !i.renderVerified));
check('shields on L_ShieldSocket', ITEMS.filter((i) => i.category === 'shield')
  .every((i) => i.socket === 'L_ShieldSocket' && i.hand === 'left' && i.occupiesHand));
check('quiver back, no hand', ITEMS.filter((i) => i.category === 'quiver')
  .every((i) => i.socket === null && i.hand === 'back' && !i.occupiesHand));
check('orb/tome left hand preview', ITEMS.filter((i) => i.category === 'orb' || i.category === 'tome')
  .every((i) => i.socket === null && i.hand === 'left' && i.occupiesHand && i.scope === 'joint_anchor_preview'));
check('category rules match items', ITEMS.every((i) => CATEGORY_RULES[i.category].classes.includes(i.classId)));
check('floor minY=0', ITEMS.every((i) => i.floorOrigin.minY === 0));
check('std codes valid', ITEMS.every((i) => i.parts.every((p) => STD_CODES.includes(p.stdCode))));
check('tris sum', ITEMS.every((i) => i.parts.reduce((n, p) => n + p.tris, 0) === i.desktopTris));
check('mobile <= desktop', ITEMS.every((i) => i.mobileTris <= i.desktopTris && i.mobileTris > 0));
check('glow is RUNE_GLOW', ITEMS.every((i) => i.parts.every((p) => !p.glow || p.stdCode === 'RUNE_GLOW')));
check('listItems', listItems().ok && listItems().items.length === 8);
check('resolve ok', resolveItem(ITEMS[0].id).ok === true);
for (const v of ['nn2_nope', '__proto__', 'constructor', null, undefined, 42, {}, [], '']) {
  check(`resolve fail-closed ${String(v)}`, resolveItem(v).ok === false);
}
const glowIds = ITEMS.filter((i) => i.glowSourceTag).map((i) => i.id);
check('glow dedupe once', collectGlowSources([...glowIds, ...glowIds]).sources.length === glowIds.length);
check('glow unknown', collectGlowSources(['nn2_nope']).ok === false);
check('glow non-array', collectGlowSources('x').ok === false);
check('glow sparse', collectGlowSources([glowIds[0], , glowIds[1]]).ok === false);
check('glow empty ok', collectGlowSources([]).ok === true);

// ---- 조합 검증 정상
const war = byClass('warrior')[0].id; const pal = byClass('paladin')[0].id;
const arc = byClass('archer')[0].id; const orb = ITEMS.find((i) => i.category === 'orb').id;
const tome = ITEMS.find((i) => i.category === 'tome').id;
check('combo warrior shield 1h', validateCombo({ classId: 'warrior', mainHandKind: 'one_handed', offhandIds: [war] }).ok);
check('combo paladin shield 1h', validateCombo({ classId: 'paladin', mainHandKind: 'one_handed', offhandIds: [pal] }).ok);
check('combo ranger quiver + 2h bow', validateCombo({ classId: 'ranger', mainHandKind: 'bow_two_handed', offhandIds: [arc] }).ok);
check('combo mage orb 1h', validateCombo({ classId: 'mage', mainHandKind: 'one_handed', offhandIds: [orb] }).ok);
check('combo mage tome 1h', validateCombo({ classId: 'mage', mainHandKind: 'one_handed', offhandIds: [tome] }).ok);
check('combo empty offhand', validateCombo({ classId: 'warrior', mainHandKind: 'two_handed', offhandIds: [] }).ok);

// ---- 닷 보완: 본편 궁수 ID ranger 매핑 (archer와 구분)
check('pack classes keep archer, no ranger', CLASSES.includes('archer') && !CLASSES.includes('ranger'));
check('main class ids ranger, no archer', MAIN_CLASS_IDS.includes('ranger') && !MAIN_CLASS_IDS.includes('archer'));
check('mapping archer->ranger explicit', PACK_TO_MAIN_CLASS_ID.archer === 'ranger' && MAIN_TO_PACK_CLASS_ID.ranger === 'archer');
check('quiver items classId archer / mainClassId ranger',
  ITEMS.filter((i) => i.category === 'quiver').every((i) => i.classId === 'archer' && i.mainClassId === 'ranger'));
check('no item claims mainClassId archer', ITEMS.every((i) => i.mainClassId !== 'archer'));
check('all items mainClassId mapped', ITEMS.every((i) => i.mainClassId === PACK_TO_MAIN_CLASS_ID[i.classId]));
check('resolveMainClassId ranger', resolveMainClassId('ranger').ok
  && resolveMainClassId('ranger').packClassId === 'archer');
check('resolveMainClassId warrior', resolveMainClassId('warrior').ok
  && resolveMainClassId('warrior').packClassId === 'warrior');
for (const v of ['archer', 'assassin', null, undefined, 42, {}, [], '']) {
  check(`resolveMainClassId fail-closed ${String(v)}`, resolveMainClassId(v).ok === false);
}
badCombo('combo archer is not main class id', { classId: 'archer', mainHandKind: 'bow_two_handed', offhandIds: [arc] });
badCombo('combo archer empty offhand still rejected', { classId: 'archer', mainHandKind: 'none', offhandIds: [] });

// ---- 닷 보완: 활 없이 화살통 착용 규칙 (등 슬롯, 활 불필요, 1개만)
check('quiver rule explicit', QUIVER_EQUIP_RULE.requiresBow === false
  && QUIVER_EQUIP_RULE.slot === 'back' && QUIVER_EQUIP_RULE.occupiesHand === false
  && QUIVER_EQUIP_RULE.maxEquipped === 1 && QUIVER_EQUIP_RULE.mainClassId === 'ranger'
  && QUIVER_EQUIP_RULE.packClassId === 'archer');
const quivers = ITEMS.filter((i) => i.category === 'quiver').map((i) => i.id);
for (const kind of ['none', 'one_handed', 'two_handed', 'bow_two_handed']) {
  for (const q of quivers) {
    check(`combo ranger quiver without bow (${kind})`, validateCombo(
      { classId: 'ranger', mainHandKind: kind, offhandIds: [q] }).ok);
  }
}
badCombo('combo two quivers back slot conflict', { classId: 'ranger', mainHandKind: 'bow_two_handed', offhandIds: quivers });
badCombo('combo quiver without bow but warrior', { classId: 'warrior', mainHandKind: 'none', offhandIds: [arc] });
badCombo('combo ranger shield mismatch', { classId: 'ranger', mainHandKind: 'one_handed', offhandIds: [war] });

// ---- 닷 반례 선제: 조합
badCombo('combo null', null);
badCombo('combo array', []);
badCombo('combo bad class', { classId: 'assassin', mainHandKind: 'one_handed', offhandIds: [war] });
badCombo('combo bad mainHandKind', { classId: 'warrior', mainHandKind: 'dual', offhandIds: [war] });
badCombo('combo offhandIds non-array', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: war });
badCombo('combo offhandIds sparse', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: [war, , war] });
badCombo('combo duplicate', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: [war, war] });
badCombo('combo unknown id', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: ['nn2_nope'] });
badCombo('combo null id', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: [null] });
badCombo('combo class mismatch shield->mage', { classId: 'mage', mainHandKind: 'one_handed', offhandIds: [war] });
badCombo('combo quiver->warrior', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: [arc] });
badCombo('combo two shields socket+hand', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: [byClass('warrior')[0].id, byClass('warrior')[1].id] });
badCombo('combo orb+tome two hands', { classId: 'mage', mainHandKind: 'one_handed', offhandIds: [orb, tome] });
badCombo('combo 2h main + shield', { classId: 'warrior', mainHandKind: 'two_handed', offhandIds: [war] });
badCombo('combo 2h main + orb', { classId: 'mage', mainHandKind: 'two_handed', offhandIds: [orb] });
badCombo('combo extra key', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: [war], bonus: 1 });
badCombo('combo pbr key', { classId: 'warrior', mainHandKind: 'one_handed', offhandIds: [war], roughness: 0.5 });
badCombo('combo missing fields', {});

// ---- 닷 반례 선제: 아이템/팩
check('validate null', validateItem(null).ok === false);
check('validate array', validateItem([]).ok === false);
check('validate string', validateItem('x').ok === false);
check('pack null', validatePack(null).ok === false);
check('pack non-array', validatePack({}).ok === false);
check('pack sparse', validatePack([ITEMS[0], , ITEMS[1]]).ok === false);
check('pack duplicate', validatePack([ITEMS[0], ITEMS[0], ...ITEMS.slice(2)]).ok === false);
check('pack wrong count', validatePack(ITEMS.slice(0, 7)).ok === false);
bad('parts null', (d) => { d.parts = null; });
bad('parts [null]', (d) => { d.parts = [null]; });
bad('parts [undefined-like]', (d) => { d.parts = [42]; });
bad('parts sparse', (d) => { d.parts = [d.parts[0], , d.parts[1]]; });
bad('parts empty', (d) => { d.parts = []; });
bad('parts non-array', (d) => { d.parts = {}; });
bad('duplicate part name', (d) => { d.parts[1].name = d.parts[0].name; });
bad('bad stdCode', (d) => { d.parts[0].stdCode = 'PLASTIC'; });
bad('tris NaN', (d) => { d.parts[0].tris = NaN; });
bad('tris Infinity', (d) => { d.parts[0].tris = Infinity; });
bad('tris MAX_VALUE', (d) => { d.parts[0].tris = Number.MAX_VALUE; });
bad('tris string', (d) => { d.parts[0].tris = '980'; });
bad('tris float', (d) => { d.parts[0].tris = 1.5; });
bad('tris zero', (d) => { d.parts[0].tris = 0; });
bad('tris negative', (d) => { d.parts[0].tris = -5; });
bad('desktopTris mismatch', (d) => { d.desktopTris += 1; });
bad('mobile > desktop', (d) => { d.mobileTris = d.desktopTris + 1; });
bad('mobile NaN', (d) => { d.mobileTris = NaN; });
bad('bad smoothTag', (d) => { d.parts[0].smoothTag = 'sparkle'; });
bad('smoothTag non-string', (d) => { d.parts[0].smoothTag = 1; });
bad('glow non-bool', (d) => { d.parts[0].glow = 'yes'; });
bad('glow on non-rune', (d) => { d.parts[0].glow = true; });
bad('anisotropic mismatch', (d) => { d.parts[0].anisotropic = false; });
bad('glow tag forged', (d) => { d.glowSourceTag = 'nn2:other:glow'; });
bad('glow tag missing', (d) => { d.glowSourceTag = null; });
bad('class-category mismatch', (d) => { d.classId = 'mage'; });
bad('socket forged', (d) => { d.socket = 'R_SwordSocket'; });
bad('hand forged', (d) => { d.hand = 'right'; });
bad('occupiesHand forged', (d) => { d.occupiesHand = false; });
bad('preview false', (d) => { d.preview = false; });
bad('mainVerified true', (d) => { d.mainVerified = true; });
bad('renderVerified true', (d) => { d.renderVerified = true; });
bad('floorOrigin minY', (d) => { d.floorOrigin.minY = -1; });
bad('extra key', (d) => { d.bonusAtk = 999; });
bad('pbr key', (d) => { d.roughness = 0.5; });
bad('part pbr key', (d) => { d.parts[0].metalness = 1; });
bad('bad id prefix', (d) => { d.id = 'mm2_x'; d.glowSourceTag = 'nn2:mm2_x:glow'; });
bad('bad grade', (d) => { d.grade = 'mythic'; });
bad('quiver hand forged', (d) => { d.hand = 'left'; }, 4);
bad('quiver mainClassId archer forged', (d) => { d.mainClassId = 'archer'; }, 4);
bad('quiver mainClassId missing', (d) => { delete d.mainClassId; }, 4);
bad('quiver classId ranger forged', (d) => { d.classId = 'ranger'; }, 4);
bad('shield mainClassId ranger forged', (d) => { d.mainClassId = 'ranger'; }, 0);
bad('orb socket forged', (d) => { d.socket = 'L_ShieldSocket'; }, 6);
check('categories exported', CATEGORIES.length === 4);

console.log(`\n${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
