// test_items_3d_armor_pack2.js — GG3 QA (node 실행, 실패 시 exit 1)
// 실행: node medieval-guild/qa/test_items_3d_armor_pack2.js
import {
  PACK_ID, SOCKETS, CATEGORY_SOCKETS, EE2_MATERIAL_CODES, TRIANGLE_BUDGETS,
  PAULDRON_PAIR_POLICY, SHIELD_STAGE_POLICY, VERIFICATION_LEVELS, VIEWER_CANDIDATES,
  validatePartDefinition, validateArmorPack, validateSocketAssignment,
  listParts, resolvePart, resolvePauldronPair, collectGlowSources, packSummary,
} from '../src/items_3d_armor_pack2.js';

let pass = 0;
let failCount = 0;
function check(name, cond, extra = '') {
  if (cond) { pass += 1; console.log(`PASS ${name}`); }
  else { failCount += 1; console.log(`FAIL ${name} ${extra}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const all = listParts().parts;
const byCat = (c) => all.filter((p) => p.category === c);

// ---- 구성 수량
check('pack id', PACK_ID === 'gg3_armor_pack2');
check('5 sockets exact', JSON.stringify(SOCKETS) === JSON.stringify([
  'HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket',
]));
check('helmets = 4', byCat('helmet').length === 4);
check('pauldrons = 4 designs', byCat('pauldron').length === 4);
check('pauldron side parts = 8', byCat('pauldron').reduce((n, p) => n + p.sides.length, 0) === 8);
check('shields = 3', byCat('shield').length === 3);
check('total = 11', all.length === 11);
check('ids unique', new Set(all.map((p) => p.id)).size === 11);
check('built-in catalog validates', validateArmorPack().ok === true, JSON.stringify(validateArmorPack()));
check('summary ok + render unverified', packSummary().ok && packSummary().renderVerified === false);
check('pack triangles within budget', validateArmorPack().totalTriangles <= TRIANGLE_BUDGETS.packTotal,
  `${validateArmorPack().totalTriangles}/${TRIANGLE_BUDGETS.packTotal}`);

// ---- 소켓 정렬 / 바닥 원점 / 재질 코드 참조
check('helmets on HelmetSocket', byCat('helmet').every((p) => p.sockets[0] === 'HelmetSocket' && p.alignment.socket === 'HelmetSocket'));
check('shields on L_ShieldSocket', byCat('shield').every((p) => p.sockets[0] === 'L_ShieldSocket' && p.alignment.socket === 'L_ShieldSocket'));
check('no part uses R_SwordSocket', all.every((p) => !p.sockets.includes('R_SwordSocket')));
check('floor origin minY=0 everywhere', all.every((p) => (p.category === 'pauldron'
  ? p.sides.every((s) => s.floorOrigin.minY === 0 && s.floorOrigin.previewOrigin === 'floor_center')
  : p.floorOrigin.minY === 0 && p.floorOrigin.previewOrigin === 'floor_center')));
check('local origin is socket_anchor', all.every((p) => (p.category === 'pauldron'
  ? p.sides.every((s) => s.alignment.localOrigin === 'socket_anchor')
  : p.alignment.localOrigin === 'socket_anchor')));
const allMaterials = all.flatMap((p) => (p.category === 'pauldron' ? p.sides.flatMap((s) => s.materials) : p.materials));
check('materials are EE2 code strings only', allMaterials.every((m) => EE2_MATERIAL_CODES.includes(m.materialCode)
  && Object.keys(m).sort().join(',') === 'materialCode,part'));
check('no PBR values duplicated', !JSON.stringify(all).match(/roughness|metalness|wetMask|aoStrength|rimPower/));
check('triangle budgets respected', all.every((p) => (p.category === 'pauldron'
  ? p.geometry.triangleEstimatePair <= TRIANGLE_BUDGETS.pauldronPair
    && p.sides.every((s) => s.geometry.triangleEstimate <= TRIANGLE_BUDGETS.pauldronPerSide)
  : p.geometry.triangleEstimate <= p.geometry.triangleBudget)));

// ---- 견갑 좌/우 쌍 정책
check('pair policy explicit', PAULDRON_PAIR_POLICY.pairRequired === true
  && PAULDRON_PAIR_POLICY.singleSideAllowed === false
  && PAULDRON_PAIR_POLICY.missingSide === 'fail_closed');
check('each pauldron has left+right sockets', byCat('pauldron').every((p) => {
  const l = p.sides.find((s) => s.side === 'left');
  const r = p.sides.find((s) => s.side === 'right');
  return l.socket === 'L_PauldronSocket' && r.socket === 'R_PauldronSocket' && r.mirrorX === true;
}));
check('resolvePauldronPair returns both sides', (() => {
  const r = resolvePauldronPair(byCat('pauldron')[0].id);
  return r.ok && r.left.side === 'left' && r.right.side === 'right';
})());
check('single-side resolution rejected', resolvePauldronPair(byCat('pauldron')[0].id, 'left').ok === false);
check('resolvePauldronPair rejects helmet', resolvePauldronPair(byCat('helmet')[0].id).ok === false);

// ---- 방패 preview 단계
check('shield stage policy', SHIELD_STAGE_POLICY.preview === true && SHIELD_STAGE_POLICY.mainVerified === false
  && SHIELD_STAGE_POLICY.mainSaveConnected === false && SHIELD_STAGE_POLICY.handRigConnected === false);
check('every shield preview/mainVerified:false', byCat('shield').every((p) => p.preview === true
  && p.mainVerified === false && p.stage === 'engine_preview_only'
  && p.mainSaveConnected === false && p.handRigConnected === false && p.renderVerified === false));
check('all parts renderVerified:false', all.every((p) => p.renderVerified === false));

// ---- 발광 출처 태그 / 중복 가산 방지
check('glow tags unique + patterned', new Set(all.map((p) => p.glow.sourceTag)).size === 11
  && all.every((p) => p.glow.sourceTag === `gg3:${p.id}:glow`));
check('pauldron glow scope is pair (one tag)', byCat('pauldron').every((p) => p.glow.scope === 'pair'));
check('duplicate selection counted once', (() => {
  const id = 'gg3_rune_veil_helm';
  const once = collectGlowSources([id]);
  const thrice = collectGlowSources([id, id, id]);
  return once.ok && thrice.ok && thrice.sourceCount === 1 && thrice.totalIntensity === once.totalIntensity;
})());
check('glow sum over distinct parts', (() => {
  const r = collectGlowSources(['gg3_rune_veil_helm', 'gg3_rune_ward_pauldron', 'gg3_rune_ward_pauldron']);
  return r.ok && r.sourceCount === 2 && Math.abs(r.totalIntensity - 1.1) < 1e-9;
})());
check('collectGlowSources unknown id rejected', collectGlowSources(['nope']).ok === false);
check('collectGlowSources polluted rejected', collectGlowSources('gg3_rune_veil_helm').ok === false);

// ---- 반례: 소켓 불일치 (투구를 방패 소켓에)
check('counterexample: helmet -> L_ShieldSocket rejected',
  validateSocketAssignment('gg3_salt_crown_helm', 'L_ShieldSocket').ok === false
  && validateSocketAssignment('gg3_salt_crown_helm', 'L_ShieldSocket').reason === 'socket_mismatch');
check('counterexample: shield -> HelmetSocket rejected',
  validateSocketAssignment('gg3_ash_round_shield', 'HelmetSocket').ok === false);
check('counterexample: pauldron -> R_SwordSocket rejected',
  validateSocketAssignment('gg3_salt_plate_pauldron', 'R_SwordSocket').ok === false);
check('valid assignments pass', validateSocketAssignment('gg3_salt_crown_helm', 'HelmetSocket').ok
  && validateSocketAssignment('gg3_salt_plate_pauldron', 'L_PauldronSocket').ok
  && validateSocketAssignment('gg3_salt_plate_pauldron', 'R_PauldronSocket').ok
  && validateSocketAssignment('gg3_ash_round_shield', 'L_ShieldSocket').ok);
check('tampered helmet socket in definition rejected', (() => {
  const p = clone(byCat('helmet')[0]); p.sockets = ['L_ShieldSocket']; p.alignment.socket = 'L_ShieldSocket';
  return validatePartDefinition(p).ok === false;
})());
check('unknown socket rejected', validateSocketAssignment('gg3_salt_crown_helm', 'HeadSocket').ok === false);

// ---- 반례: 견갑 좌우 누락
check('counterexample: pauldron missing right side rejected', (() => {
  const p = clone(byCat('pauldron')[0]); p.sides = p.sides.filter((s) => s.side === 'left');
  const r = validatePartDefinition(p);
  return r.ok === false && r.details.some((d) => d.includes('missing right'));
})());
check('counterexample: pauldron missing left side rejected', (() => {
  const p = clone(byCat('pauldron')[0]); p.sides = p.sides.filter((s) => s.side === 'right');
  return validatePartDefinition(p).ok === false;
})());
check('counterexample: pauldron duplicate left rejected', (() => {
  const p = clone(byCat('pauldron')[0]); p.sides = [p.sides[0], clone(p.sides[0])];
  return validatePartDefinition(p).ok === false;
})());
check('counterexample: pauldron side on wrong socket rejected', (() => {
  const p = clone(byCat('pauldron')[0]);
  p.sides[1].socket = 'L_PauldronSocket'; p.sides[1].alignment.socket = 'L_PauldronSocket';
  return validatePartDefinition(p).ok === false;
})());

// ---- 반례: 미등록 재질 / PBR 복제
check('counterexample: unregistered material rejected', (() => {
  const p = clone(byCat('helmet')[0]); p.materials[0].materialCode = 'MITHRIL_X';
  const r = validatePartDefinition(p);
  return r.ok === false && r.details.some((d) => d.includes('unregistered'));
})());
check('counterexample: lowercase material code rejected (exact codes)', (() => {
  const p = clone(byCat('shield')[0]); p.materials[0].materialCode = 'dark_iron';
  return validatePartDefinition(p).ok === false;
})());
check('counterexample: PBR value duplication rejected', (() => {
  const p = clone(byCat('helmet')[0]); p.materials[0].roughness = 0.5;
  return validatePartDefinition(p).ok === false;
})());

// ---- 반례: 중복 id / 발광 태그 공유
check('counterexample: duplicate id in pack rejected', (() => {
  const list = clone(all); list.push(clone(all[0]));
  const r = validateArmorPack(list);
  return r.ok === false && r.details.some((d) => d.includes('duplicate id'));
})());
check('counterexample: shared glow tag rejected', (() => {
  const list = clone(all);
  list[1].glow.sourceTag = list[0].glow.sourceTag; // also breaks its own pattern
  return validateArmorPack(list).ok === false;
})());
check('counterexample: missing glow tag rejected', (() => {
  const p = clone(byCat('helmet')[0]); delete p.glow.sourceTag;
  return validatePartDefinition(p).ok === false;
})());

// ---- 반례: 예산 초과 / 바닥 원점 / 방패 단계 위조
check('counterexample: triangle budget exceeded rejected', (() => {
  const p = clone(byCat('helmet')[0]); p.geometry.triangleEstimate = TRIANGLE_BUDGETS.helmet + 1;
  return validatePartDefinition(p).ok === false;
})());
check('counterexample: floor minY != 0 rejected', (() => {
  const p = clone(byCat('shield')[0]); p.floorOrigin.minY = 0.5;
  return validatePartDefinition(p).ok === false;
})());
check('counterexample: shield mainVerified:true rejected', (() => {
  const p = clone(byCat('shield')[0]); p.mainVerified = true; p.preview = false;
  return validatePartDefinition(p).ok === false;
})());
check('counterexample: renderVerified:true rejected', (() => {
  const p = clone(byCat('helmet')[0]); p.renderVerified = true;
  return validatePartDefinition(p).ok === false;
})());

// ---- 오염 입력 fail-closed
check('polluted: null/array/string part rejected',
  !validatePartDefinition(null).ok && !validatePartDefinition([]).ok && !validatePartDefinition('x').ok);
check('polluted: getter rejected', (() => {
  const p = clone(byCat('helmet')[0]);
  Object.defineProperty(p, 'id', { enumerable: true, get: () => 'gg3_salt_crown_helm' });
  return validatePartDefinition(p).ok === false;
})());
check('polluted: __proto__ key rejected', (() => {
  const p = JSON.parse('{"__proto__":{"polluted":true}}');
  return validatePartDefinition(p).ok === false && {}.polluted === undefined;
})());
check('polluted: unknown filter key rejected', listParts({ category: 'helmet', evil: 1 }).ok === false);
check('unknown category filter rejected', listParts({ category: 'sword' }).ok === false);
check('category filter works', listParts({ category: 'shield' }).parts.length === 3
  && CATEGORY_SOCKETS.shield[0] === 'L_ShieldSocket');
check('unknown part id rejected', resolvePart('gg3_nope').ok === false && resolvePart(42).ok === false);

// ---- 깊은 복사 + 동결
check('returned parts deeply frozen', Object.isFrozen(all) && Object.isFrozen(all[0])
  && Object.isFrozen(all[0].materials) && Object.isFrozen(all[0].glow));
check('mutation of returned copy does not pollute catalog', (() => {
  const first = resolvePart('gg3_salt_crown_helm').part;
  try { first.nameKo = 'HACKED'; } catch { /* frozen in strict mode */ }
  try { first.materials[0].materialCode = 'HACKED'; } catch { /* frozen */ }
  const again = resolvePart('gg3_salt_crown_helm').part;
  return again.nameKo !== 'HACKED' && again.materials[0].materialCode === 'DARK_IRON' && again !== first;
})());
check('deterministic listing', JSON.stringify(listParts().parts) === JSON.stringify(listParts().parts));


check('DOT 7860921181: all gg3 ids preview unregistered with mapping',
  all.every((p) => p.preview === true && p.mainVerified === false && p.viewerRegistered === false)
  && resolvePart('gg3_salt_crown_helm').part.viewerCandidateId === 'crown_helm'
  && resolvePart('gg3_ash_horn_helm').part.viewerCandidateId === null
  && VIEWER_CANDIDATES.pauldron.includes('dragon_pauldron')
  && packSummary().preview === true
  && VERIFICATION_LEVELS.dataDefinitionChecked === true
  && VERIFICATION_LEVELS.loadVerified === false
  && VERIFICATION_LEVELS.equipVerified === false
  && VERIFICATION_LEVELS.judgementVerified === false);
check('counterexample: claimed mainVerified on helmet rejected', (() => {
  const p = clone(byCat('helmet')[0]); p.mainVerified = true; p.preview = false;
  return validatePartDefinition(p).ok === false;
})());
check('counterexample: fake viewer candidate rejected', (() => {
  const p = clone(byCat('helmet')[0]); p.viewerCandidateId = 'fake_helm';
  return validatePartDefinition(p).ok === false;
})());

console.log(`\n${pass} pass, ${failCount} fail, ${pass + failCount} total`);
process.exit(failCount === 0 ? 0 : 1);
