// test_armor_pack6_v44.js — PP2 방어구 팩6 QA (MUSE). node 로 실행.
import {
  VERIFICATION_LEVELS, MAIN_CLASS_IDS, FUTURE_CLASS_IDS, PACK_TO_MAIN_CLASS_ID,
  ARMOR_KINDS, ARMOR_LIMITS, validateItem, validateCatalog,
  listArmorPack6, getArmorItem, listByClass, validateLoadout, planEquip,
} from '../src/rpg/armor_pack6_v44.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

const catalog = listArmorPack6();

// 기본 구성
check('catalog 8종', catalog.length === 8);
check('catalog 검증 통과', validateCatalog(catalog).ok);
check('직업 4종', MAIN_CLASS_IDS.length === 4);
for (const c of MAIN_CLASS_IDS) {
  check(`직업당 2종 ${c}`, listByClass(c).length === 2);
}
check('archer 매핑 참조', PACK_TO_MAIN_CLASS_ID.archer === 'ranger');
check('본편 현행 4직업 정확 일치', JSON.stringify(MAIN_CLASS_IDS) === JSON.stringify(['warrior', 'mage', 'rogue', 'ranger']));
check('rogue 현행 포함·paladin 향후 분리', MAIN_CLASS_IDS.includes('rogue') && !MAIN_CLASS_IDS.includes('paladin') && FUTURE_CLASS_IDS.includes('paladin'));
check('rogue 매핑 현행', PACK_TO_MAIN_CLASS_ID.rogue === 'rogue' && !('paladin' in PACK_TO_MAIN_CLASS_ID));
check('listByClass rogue 2종', listByClass('rogue').length === 2);
check('listByClass paladin 거부', listByClass('paladin') === null);
check('listByClass archer 거부', listByClass('archer') === null);
check('listByClass 미지 거부', listByClass('necromancer') === null);
check('종류별 칸 매핑', ARMOR_KINDS.helm.equipSlot === 'helm'
  && ARMOR_KINDS.cape.equipSlot === 'cape'
  && ARMOR_KINDS.pauldron.equipSlot === 'chest');
check('견갑 양쪽 소켓', ARMOR_KINDS.pauldron.sockets.length === 2);
check('망토 소켓 제안 표기', ARMOR_KINDS.cape.socketProposed === true);
check('VERIFICATION_LEVELS 구분', VERIFICATION_LEVELS[0].verifiedByThisModule === true
  && VERIFICATION_LEVELS.slice(1).every((l) => l.verifiedByThisModule === false));

// 아이템별 정합
for (const item of catalog) {
  check(`validateItem ${item.id}`, validateItem(item).ok);
  const got = getArmorItem(item.id);
  check(`getArmorItem ${item.id}`, got && got.id === item.id && Object.isFrozen(got));
  check(`모바일<=데스크톱 ${item.id}`,
    item.budget.mobile.tris <= item.budget.desktop.tris
    && item.budget.mobile.verts <= item.budget.desktop.verts
    && item.budget.mobile.meshes <= item.budget.desktop.meshes);
  check(`파츠 합=desktop tris ${item.id}`,
    item.parts.reduce((s, p) => s + p.tris, 0) === item.budget.desktop.tris);
}
check('getArmorItem 미지 null', getArmorItem('nope') === null);
check('getArmorItem 숫자 null', getArmorItem(23) === null);
check('반환 동결', Object.isFrozen(catalog) && Object.isFrozen(catalog[0].parts));

// 장착 조합
check('정상 조합 warrior', validateLoadout('warrior', ['helm_warrior_ashen', 'pauldron_warrior_iron']).ok);
check('정상 조합 ranger', validateLoadout('ranger', ['helm_ranger_hood', 'cape_ranger_wind']).ok);
check('빈 조합 허용', validateLoadout('mage', []).ok);
check('archer 입력 거부', !validateLoadout('archer', ['cape_ranger_wind']).ok);
check('직업 불일치 거부', !validateLoadout('mage', ['helm_warrior_ashen']).ok);
check('중복 아이템 거부', !validateLoadout('warrior', ['helm_warrior_ashen', 'helm_warrior_ashen']).ok);
check('같은 칸 충돌 거부(투구2)', !validateLoadout('warrior', ['helm_warrior_ashen', 'helm_ranger_hood']).ok);
check('미지 아이템 거부', !validateLoadout('warrior', ['helm_nope']).ok);
check('sparse 거부', !validateLoadout('warrior', [, 'helm_warrior_ashen']).ok);
check('비배열 거부', !validateLoadout('warrior', 'helm_warrior_ashen').ok);
check('null 직업 거부', !validateLoadout(null, []).ok);
check('정상 조합 rogue', validateLoadout('rogue', ['pauldron_rogue_shadow', 'cape_rogue_night']).ok);
check('paladin 향후 직업 장착 거부', !validateLoadout('paladin', []).ok
  && validateLoadout('paladin', []).errors.includes('classId:future-class-not-in-current-pack'));
const plan = planEquip('rogue', ['pauldron_rogue_shadow', 'cape_rogue_night']);
check('planEquip 정상', plan && plan.plan.length === 2
  && plan.plan[0].socketPreset.length === 2
  && plan.plan[1].socketProposed === true);
check('planEquip 실패 null', planEquip('mage', ['helm_warrior_ashen']) === null);

// 오염 입력 반례
const base = clone(catalog[0]);
function bad(name, mutate) {
  const it = clone(base); mutate(it);
  let r; let threw = false;
  try { r = validateItem(it); } catch { threw = true; }
  check(name, !threw && r && !r.ok);
}
check('null 직접 거부', !validateItem(null).ok);
check('배열 직접 거부', !validateItem([]).ok);
bad('archer 직업', (it) => { it.classId = 'archer'; });
bad('paladin 향후 직업 아이템 거부', (it) => { it.classId = 'paladin'; });
bad('미지 직업', (it) => { it.classId = 'necromancer'; });
bad('미지 종류', (it) => { it.kind = 'shield'; });
bad('종류 위조(투구->망토 소켓 불일치)', (it) => { it.kind = 'cape'; });
bad('숫자 이름', (it) => { it.nameKo = 23; });
bad('빈 이름', (it) => { it.nameEn = '  '; });
bad('itemLv 초과', (it) => { it.itemLv = ARMOR_LIMITS.itemLvMax + 1; });
bad('itemLv 비정수', (it) => { it.itemLv = 1.5; });
bad('스탯 NaN', (it) => { it.stats.def = NaN; });
bad('스탯 Infinity', (it) => { it.stats.def = Infinity; });
bad('스탯 음수', (it) => { it.stats.def = -1; });
bad('허용 외 스탯 키', (it) => { it.stats.atk = 5; });
bad('오염 키', (it) => {
  Object.defineProperty(it, '__proto__', { enumerable: true, value: {} });
});
bad('허용 외 키', (it) => { it.hack = 1; });
bad('parts sparse', (it) => { it.parts = [, it.parts[0]]; });
bad('parts null 항목', (it) => { it.parts = [null]; });
bad('parts 중복 id', (it) => { it.parts[1].partId = it.parts[0].partId; });
bad('미지 stdCode', (it) => { it.parts[0].stdCode = 'PLASTIC'; });
bad('미지 smoothTag', (it) => { it.parts[0].smoothTag = 'spiky'; });
bad('파츠 tris 합 불일치', (it) => { it.parts[0].tris += 1; });
bad('소켓 누락', (it) => { it.socketPreset = []; });
bad('소켓 위조', (it) => { it.socketPreset[0].socket = 'R_SwordSocket'; });
bad('오프셋 비유한', (it) => { it.socketPreset[0].offset = [0, NaN, 0]; });
bad('오프셋 MAX_VALUE', (it) => { it.socketPreset[0].offset = [Number.MAX_VALUE, 0, 0]; });
bad('스케일 범위 밖', (it) => { it.socketPreset[0].scale = 10; });
bad('모바일 meshes 초과', (it) => { it.budget.mobile.meshes = 500; });
bad('모바일 tris>데스크톱', (it) => { it.budget.mobile.tris = it.budget.desktop.tris + 1; });
bad('데스크톱 상한 초과', (it) => { it.budget.desktop.verts = ARMOR_LIMITS.desktopVerts + 1; });
bad('emissive 초과', (it) => { it.emissive = 2; });

// getter 반례: 던지는 getter 가 예외로 전파되지 않는다
{
  const it = clone(base);
  Object.defineProperty(it, 'id', { enumerable: true, get() { throw new Error('boom'); } });
  let r; let threw = false;
  try { r = validateItem(it); } catch { threw = true; }
  check('던지는 id getter fail-closed', !threw && !r.ok);
}
{
  const list = clone(catalog);
  Object.defineProperty(list, '0', { enumerable: true, get() { throw new Error('boom'); } });
  let r; let threw = false;
  try { r = validateCatalog(list); } catch { threw = true; }
  check('카탈로그 접근자 슬롯 fail-closed', !threw && !r.ok);
}

// 카탈로그 반례
{
  const list = clone(catalog); list[1].id = list[0].id;
  check('중복 id 거부', !validateCatalog(list).ok);
}
{
  const list = clone(catalog); list[1].auraSource = list[0].auraSource;
  check('중복 aura 거부', !validateCatalog(list).ok);
}
{
  const list = clone(catalog); list.pop();
  check('7종 거부', !validateCatalog(list).ok);
}
check('카탈로그 비배열 거부', !validateCatalog({}).ok);
check('카탈로그 sparse 거부', !validateCatalog([, ...clone(catalog).slice(1)]).ok);

console.log(`PP2 QA: ${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
