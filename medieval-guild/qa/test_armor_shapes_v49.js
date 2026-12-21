// test_armor_shapes_v49.js — QQQ2 갑옷 모양 6종 QA (MUSE). node 로 실행.
import {
  VERIFICATION_LEVELS, ARMOR_SOCKETS, SOCKET_ORDER, RARITY_LABELS_KO,
  WEIGHT_CLASS_LABELS_KO, MATERIAL_LABELS_KO, SILHOUETTE_LABELS_KO,
  ARMOR_SHAPE_LIMITS, validateArmorShape, validateCatalog,
  listArmorShapes, getArmorShape, getComponent,
  validateArmorCombination, planArmorCombination,
} from '../src/rpg/armor_shapes_v49.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

const catalog = listArmorShapes();
const EXPECTED = [
  ['traveler_cloth', '여행자 천옷'], ['leather_vest', '가죽 조끼'],
  ['chainmail', '사슬 갑옷'], ['arden_plate', '아르덴 판금'],
  ['rune_light', '룬 경갑'], ['sanctuary_gold', '성소 황금 흉갑'],
];

// 기본 구성
check('catalog 6종', catalog.length === 6);
check('catalog 검증 통과', validateCatalog(catalog).ok);
EXPECTED.forEach(([id, nameKo], i) => {
  check(`순서/이름 ${id}`, catalog[i].id === id && catalog[i].nameKo === nameKo);
  check(`tier ${id}`, catalog[i].tier === i + 1);
});
check('소켓 3종 순서', SOCKET_ORDER.join(',') === 'torso,shoulders,back');
check('소켓 한국어 라벨', ARMOR_SOCKETS.torso.nameKo === '흉갑'
  && ARMOR_SOCKETS.shoulders.nameKo === '견갑' && ARMOR_SOCKETS.back.nameKo === '망토');
check('소켓-종류 매핑', ARMOR_SOCKETS.torso.componentKind === 'chestplate'
  && ARMOR_SOCKETS.shoulders.componentKind === 'pauldrons'
  && ARMOR_SOCKETS.back.componentKind === 'cape');
check('한국어 라벨 표 존재', RARITY_LABELS_KO.legendary === '전설'
  && WEIGHT_CLASS_LABELS_KO.heavy === '중갑'
  && MATERIAL_LABELS_KO['gilded-steel'] === '금박 강철'
  && SILHOUETTE_LABELS_KO.ceremonial === '의전용');
check('VERIFICATION_LEVELS 구분', VERIFICATION_LEVELS[0].verifiedByThisModule === true
  && VERIFICATION_LEVELS.slice(1).every((l) => l.verifiedByThisModule === false));
check('반환 동결', Object.isFrozen(catalog) && Object.isFrozen(catalog[0].components)
  && Object.isFrozen(catalog[0].components[0].parts));

// 갑옷별 정합
for (const armor of catalog) {
  check(`validateArmorShape ${armor.id}`, validateArmorShape(armor).ok);
  const got = getArmorShape(armor.id);
  check(`getArmorShape ${armor.id}`, got && got.id === armor.id && Object.isFrozen(got));
  check(`컴포넌트 3종 소켓 순서 ${armor.id}`,
    armor.components.map((c) => c.socket).join(',') === 'torso,shoulders,back');
  for (const [i, socket] of SOCKET_ORDER.entries()) {
    const comp = getComponent(armor.id, socket);
    check(`getComponent ${armor.id}/${socket}`,
      comp && comp.socket === socket && comp === comp && Object.isFrozen(comp)
      && comp.nameKo === armor.components[i].nameKo);
    check(`모바일<=데스크톱 ${armor.id}/${socket}`,
      comp.budget.mobile.tris <= comp.budget.desktop.tris
      && comp.budget.mobile.verts <= comp.budget.desktop.verts
      && comp.budget.mobile.meshes <= comp.budget.desktop.meshes
      && comp.segments.mobile <= comp.segments.desktop);
    check(`파츠 합=desktop tris ${armor.id}/${socket}`,
      comp.parts.reduce((s, p) => s + p.tris, 0) === comp.budget.desktop.tris);
  }
  check(`총예산=컴포넌트 합 ${armor.id}`,
    armor.budget.desktop.tris
      === armor.components.reduce((s, c) => s + c.budget.desktop.tris, 0)
    && armor.budget.mobile.tris
      === armor.components.reduce((s, c) => s + c.budget.mobile.tris, 0));
  check(`총 모바일<=데스크톱 ${armor.id}`,
    armor.budget.mobile.tris <= armor.budget.desktop.tris
    && armor.budget.mobile.verts <= armor.budget.desktop.verts
    && armor.budget.mobile.meshes <= armor.budget.desktop.meshes);
  check(`세트 망토 여유 ${armor.id}`,
    armor.components[1].clearance >= armor.components[2].requiredClearance);
}
check('getArmorShape 미지 null', getArmorShape('nope') === null);
check('getArmorShape 숫자 null', getArmorShape(23) === null);
check('getComponent 미지 소켓 null', getComponent('chainmail', 'head') === null);
check('getComponent 미지 갑옷 null', getComponent('nope', 'torso') === null);

// 조합 검증: 세트 완성 / 인접 혼합 / 규칙 위반
for (const armor of catalog) {
  const v = validateArmorCombination(
    { torso: armor.id, shoulders: armor.id, back: armor.id });
  check(`세트 조합 ${armor.id}`, v.ok && v.setComplete === true);
}
check('인접 혼합 허용', validateArmorCombination(
  { torso: 'chainmail', shoulders: 'arden_plate', back: 'rune_light' }).ok);
check('혼합은 세트 아님', validateArmorCombination(
  { torso: 'chainmail', shoulders: 'arden_plate', back: 'rune_light' }).setComplete === false);
check('tier 격차 거부', !validateArmorCombination(
  { torso: 'traveler_cloth', shoulders: 'traveler_cloth', back: 'sanctuary_gold' }).ok);
check('무게 등급 격차 거부', !validateArmorCombination(
  { torso: 'leather_vest', shoulders: 'arden_plate', back: 'leather_vest' }).ok);
check('망토 여유 부족 거부(사슬 망토+가죽 견갑)', !validateArmorCombination(
  { torso: 'chainmail', shoulders: 'leather_vest', back: 'chainmail' }).ok);
check('망토 여유 부족 거부(성소 망토+룬 견갑)', !validateArmorCombination(
  { torso: 'sanctuary_gold', shoulders: 'rune_light', back: 'sanctuary_gold' }).ok);
check('미지 id 거부', !validateArmorCombination(
  { torso: 'nope', shoulders: 'chainmail', back: 'chainmail' }).ok);
check('소켓 누락 거부', !validateArmorCombination(
  { torso: 'chainmail', shoulders: 'chainmail' }).ok);
check('허용 외 키 거부', !validateArmorCombination(
  { torso: 'chainmail', shoulders: 'chainmail', back: 'chainmail', head: 'chainmail' }).ok);
check('null 조합 거부', !validateArmorCombination(null).ok);
check('배열 조합 거부', !validateArmorCombination(['chainmail']).ok);
check('숫자 id 거부', !validateArmorCombination(
  { torso: 3, shoulders: 'chainmail', back: 'chainmail' }).ok);
{
  const combo = { torso: 'chainmail', shoulders: 'chainmail', back: 'chainmail' };
  Object.defineProperty(combo, '__proto__', { enumerable: true, value: {} });
  check('조합 오염 키 거부', !validateArmorCombination(combo).ok);
}
{
  const combo = { shoulders: 'chainmail', back: 'chainmail' };
  Object.defineProperty(combo, 'torso', { enumerable: true, get() { throw new Error('boom'); } });
  let r; let threw = false;
  try { r = validateArmorCombination(combo); } catch { threw = true; }
  check('조합 던지는 getter fail-closed', !threw && !r.ok);
}
const plan = planArmorCombination(
  { torso: 'arden_plate', shoulders: 'arden_plate', back: 'arden_plate' });
check('plan 세트', plan && plan.setComplete === true && plan.plan.length === 3
  && plan.plan.map((p) => p.socket).join(',') === 'torso,shoulders,back'
  && plan.plan[0].socketNameKo === '흉갑');
check('plan 합산 예산', plan.totals.desktop.tris === 6750
  && plan.totals.mobile.tris === 3400 && plan.totalWeightKg === 13.4);
check('plan 동결', Object.isFrozen(plan) && Object.isFrozen(plan.plan[0].component));
check('plan 실패 null', planArmorCombination(
  { torso: 'traveler_cloth', shoulders: 'traveler_cloth', back: 'sanctuary_gold' }) === null);

// 오염/변조 입력 반례
const base = clone(catalog[3]); // arden_plate
function bad(name, mutate) {
  const it = clone(base); mutate(it);
  let r; let threw = false;
  try { r = validateArmorShape(it); } catch { threw = true; }
  check(name, !threw && r && !r.ok);
}
check('null 직접 거부', !validateArmorShape(null).ok);
check('배열 직접 거부', !validateArmorShape([]).ok);
check('문자열 직접 거부', !validateArmorShape('arden_plate').ok);
bad('미지 등급', (it) => { it.rarity = 'mythic'; });
bad('미지 무게 등급', (it) => { it.weightClass = 'ultra'; });
bad('tier 초과', (it) => { it.tier = ARMOR_SHAPE_LIMITS.tierMax + 1; });
bad('tier 거대수치', (it) => { it.tier = Number.MAX_VALUE; });
bad('숫자 이름', (it) => { it.nameKo = 23; });
bad('빈 이름', (it) => { it.nameEn = '  '; });
bad('스탯 NaN', (it) => { it.stats.def = NaN; });
bad('스탯 Infinity', (it) => { it.stats.def = Infinity; });
bad('스탯 거대수치', (it) => { it.stats.def = 1e308; });
bad('이동속도 범위 밖', (it) => { it.stats.mobilityPct = 99; });
bad('허용 외 스탯 키', (it) => { it.stats.atk = 5; });
bad('스탯 키 누락', (it) => { delete it.stats.def; });
bad('오염 키', (it) => {
  Object.defineProperty(it, '__proto__', { enumerable: true, value: {} });
});
bad('constructor 키', (it) => {
  Object.defineProperty(it, 'constructor', { enumerable: true, value: {} });
});
bad('허용 외 키', (it) => { it.hack = 1; });
bad('키 누락', (it) => { delete it.emissive; });
bad('emissive 초과', (it) => { it.emissive = 2; });
bad('components sparse', (it) => { it.components = [it.components[0], , it.components[2]]; });
bad('components 2종', (it) => { it.components = it.components.slice(0, 2); });
bad('components null 항목', (it) => { it.components[1] = null; });
bad('소켓 순서 변조', (it) => {
  const t = it.components[0]; it.components[0] = it.components[1]; it.components[1] = t;
});
bad('소켓 위조', (it) => { it.components[2].socket = 'head'; });
bad('종류-소켓 불일치', (it) => { it.components[0].kind = 'cape'; });
bad('미지 실루엣', (it) => { it.components[0].silhouette = 'spiky'; });
bad('미지 재질', (it) => { it.components[0].material = 'plastic'; });
bad('색상 형식 오류', (it) => { it.components[0].colorHex = 'red'; });
bad('치수 거대수치', (it) => { it.components[0].dimensionsM.width = Number.MAX_VALUE; });
bad('치수 음수', (it) => { it.components[0].dimensionsM.height = -1; });
bad('곡률 범위 밖', (it) => { it.components[0].curvature = 2; });
bad('세그먼트 모바일>데스크톱', (it) => { it.components[0].segments.mobile = 99; });
bad('무게 거대수치', (it) => { it.components[0].weightKg = 1e9; });
bad('bulk 범위 밖', (it) => { it.components[0].bulk = 99; });
bad('흉갑에 clearance 변조', (it) => { it.components[0].clearance = 3; });
bad('견갑에 requiredClearance 변조', (it) => { it.components[1].requiredClearance = 3; });
bad('세트 망토 여유 부족 변조', (it) => { it.components[2].requiredClearance = 9; });
bad('parts sparse', (it) => { it.components[0].parts = [, it.components[0].parts[0]]; });
bad('parts 중복 partId', (it) => {
  it.components[1].parts[0].partId = it.components[0].parts[0].partId;
});
bad('미지 primitive', (it) => { it.components[0].parts[0].primitive = 'sphere'; });
bad('파츠 tris 합 불일치', (it) => { it.components[0].parts[0].tris += 1; });
bad('모바일 tris>데스크톱', (it) => {
  it.components[0].budget.mobile.tris = it.components[0].budget.desktop.tris + 1;
});
bad('모바일 상한 초과', (it) => { it.components[0].budget.mobile.meshes = 500; });
bad('총예산 변조', (it) => { it.budget.desktop.tris += 1; });
bad('총예산 모바일 변조', (it) => { it.budget.mobile.verts -= 1; });
bad('순환 참조', (it) => { it.stats.self = it.stats; });
bad('숨은 키 변조', (it) => {
  Object.defineProperty(it, 'hidden', { enumerable: false, value: 1 });
});
bad('심볼 키 변조', (it) => { it[Symbol('x')] = 1; });

// getter 반례: 던지는 getter 가 예외로 전파되지 않는다
{
  const it = clone(base);
  Object.defineProperty(it, 'id', { enumerable: true, get() { throw new Error('boom'); } });
  let r; let threw = false;
  try { r = validateArmorShape(it); } catch { threw = true; }
  check('던지는 id getter fail-closed', !threw && !r.ok);
}
{
  const it = clone(base);
  Object.defineProperty(it.components, '1', { enumerable: true, get() { throw new Error('boom'); } });
  let r; let threw = false;
  try { r = validateArmorShape(it); } catch { threw = true; }
  check('components 접근자 슬롯 fail-closed', !threw && !r.ok);
}

// 카탈로그 반례
{
  const list = clone(catalog); list[1].id = list[0].id;
  check('중복 id 거부', !validateCatalog(list).ok);
}
{
  const list = clone(catalog); list[1].nameKo = list[0].nameKo;
  check('중복 이름 거부', !validateCatalog(list).ok);
}
{
  const list = clone(catalog); list[1].tier = list[0].tier;
  check('중복 tier 거부', !validateCatalog(list).ok);
}
{
  const list = clone(catalog); list.pop();
  check('5종 거부', !validateCatalog(list).ok);
}
{
  const list = clone(catalog); list.push(clone(catalog[0]));
  check('7종 거부', !validateCatalog(list).ok);
}
check('카탈로그 비배열 거부', !validateCatalog({}).ok);
check('카탈로그 sparse 거부', !validateCatalog([, ...clone(catalog).slice(1)]).ok);
{
  const list = clone(catalog);
  Object.defineProperty(list, '0', { enumerable: true, get() { throw new Error('boom'); } });
  let r; let threw = false;
  try { r = validateCatalog(list); } catch { threw = true; }
  check('카탈로그 접근자 슬롯 fail-closed', !threw && !r.ok);
}

console.log(`QQQ2 QA: ${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
