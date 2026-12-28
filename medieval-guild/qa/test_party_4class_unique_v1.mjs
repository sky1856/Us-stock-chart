// test_party_4class_unique_v1.mjs — Node 단독 실행:
//   node medieval-guild/qa/test_party_4class_unique_v1.mjs
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, CLASSES, CLASS_DEFS, PARTY_MAX,
  COMPANION_PLANS, APTITUDES, POST_DEFS, TROOP_TYPES, SQUAD_RULES,
  isClassId, companionPoolFor, planForPlayerClass,
  createParty, validateParty, availableClasses, joinNextCompanion,
  addMember, removeMember, replaceMember, changePlayerClass,
  gradeForScore, evaluatePlacement, recommendPost, validateAssignments,
  createSquad, validateSquadRoster,
} from '../src/rpg/party_4class_unique_v1.mjs';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL:', name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 메타/정의
check('MODULE_ID/VERSION', MODULE_ID === 'party_4class_unique_v1' && VERSION === '1.0.0');
check('BLOCK_META 동결+일치', Object.isFrozen(BLOCK_META) && BLOCK_META.id === MODULE_ID
  && BLOCK_META.deterministic && BLOCK_META.failClosed && !BLOCK_META.mutatesInput);
check('4직업 정규 순서', eq(CLASSES, ['warrior', 'mage', 'rogue', 'ranger']) && PARTY_MAX === 4);
check('외형 슬롯 8종 유일', new Set(CLASS_DEFS.flatMap((d) => d.appearanceSlots)).size === 8);
check('정의 동결', Object.isFrozen(CLASSES) && Object.isFrozen(CLASS_DEFS) && Object.isFrozen(COMPANION_PLANS));

// 합류 계획: 4직업 각각 — 플레이어 제외, 잔여 3직업 1·2·3장, 중복 0
for (const pc of CLASSES) {
  const plan = planForPlayerClass(pc);
  check(`계획 ${pc} ok`, plan.ok && plan.companions.length === 3);
  check(`계획 ${pc} 플레이어 제외`, !plan.companions.some((c) => c.classId === pc));
  check(`계획 ${pc} 장 순서`, eq(plan.companions.map((c) => c.chapter), [1, 2, 3]));
  check(`계획 ${pc} 4직업 전부·중복0`, new Set(plan.fullPartyClasses).size === 4
    && CLASSES.every((c) => plan.fullPartyClasses.includes(c)));
  check(`풀 ${pc}`, eq(companionPoolFor(pc).pool, plan.companions.map((c) => c.classId)));
}
check('계획 warrior 구체값', eq(planForPlayerClass('warrior').companions.map((c) => c.classId),
  ['mage', 'rogue', 'ranger']));
check('계획 ranger 구체값', eq(planForPlayerClass('ranger').companions.map((c) => c.classId),
  ['warrior', 'mage', 'rogue']));
check('미지 직업 거부', !planForPlayerClass('paladin').ok && !companionPoolFor('__proto__').ok
  && !isClassId('constructor') && !isClassId(null) && !isClassId(7));

// 파티 생성/합류/만석
let p = createParty('mage');
check('생성 mage', p.ok && p.size === 1 && eq(p.classes, ['mage']) && !p.isFull);
p = joinNextCompanion(p.party);
check('1장 합류 warrior', p.ok && eq(p.classes, ['mage', 'warrior']));
p = joinNextCompanion(p.party);
check('2장 합류 rogue', p.ok && eq(p.classes, ['mage', 'warrior', 'rogue']));
p = joinNextCompanion(p.party);
check('3장 합류 ranger 만석', p.ok && p.isFull && eq(p.missingClasses, []));
check('만석 추가 합류 거부', joinNextCompanion(p.party).reason === 'party_full');
check('만석 addMember 거부', !addMember(p.party, { classId: 'warrior', kind: 'companion', chapter: 1 }).ok);
check('빈 파티', createParty().ok && createParty().size === 0);
check('미지 직업 생성 거부', !createParty('bard').ok);
check('availableClasses', eq(availableClasses(createParty('warrior').party).available,
  ['mage', 'rogue', 'ranger']));

// 중복/순서/계획 위반 fail-closed
const dup = { version: 1, playerClass: 'warrior', members: [
  { classId: 'warrior', kind: 'player', chapter: 0 },
  { classId: 'warrior', kind: 'companion', chapter: 1 }] };
check('중복 직업 거부', validateParty(dup).reason === 'duplicate_class');
const skip = { version: 1, playerClass: 'warrior', members: [
  { classId: 'warrior', kind: 'player', chapter: 0 },
  { classId: 'rogue', kind: 'companion', chapter: 2 }] };
check('장 건너뛰기 거부', !validateParty(skip).ok);
const wrongOrder = { version: 1, playerClass: 'warrior', members: [
  { classId: 'warrior', kind: 'player', chapter: 0 },
  { classId: 'rogue', kind: 'companion', chapter: 1 }] };
check('계획 외 순서 거부', validateParty(wrongOrder).reason === 'join_plan_mismatch');
const overfull = { version: 1, playerClass: 'warrior', members: [
  { classId: 'warrior', kind: 'player', chapter: 0 },
  { classId: 'mage', kind: 'companion', chapter: 1 },
  { classId: 'rogue', kind: 'companion', chapter: 2 },
  { classId: 'ranger', kind: 'companion', chapter: 3 },
  { classId: 'mage', kind: 'companion', chapter: 3 }] };
check('5인 거부', validateParty(overfull).reason === 'party_overfull');
check('버전 오류 거부', !validateParty({ version: 2, playerClass: null, members: [] }).ok);
check('플레이어 불일치 거부', !validateParty({ version: 1, playerClass: 'mage', members: [
  { classId: 'warrior', kind: 'player', chapter: 0 }] }).ok);

// 추가/제거/교체/직업변경
const base = createParty('warrior').party;
check('계획대로 addMember', addMember(base, { classId: 'mage', kind: 'companion', chapter: 1 }).ok);
check('중복 addMember 거부', addMember(
  addMember(base, { classId: 'mage', kind: 'companion', chapter: 1 }).party,
  { classId: 'mage', kind: 'companion', chapter: 2 }).reason === 'duplicate_class');
const two = joinNextCompanion(joinNextCompanion(base).party).party; // warrior,mage,rogue
check('마지막 동료 제거', eq(removeMember(two, 'rogue').classes, ['warrior', 'mage']));
check('중간 동료 제거 거부(연속성)', !removeMember(two, 'mage').ok);
check('플레이어 제거 거부', removeMember(two, 'warrior').reason === 'player_immutable');
check('없는 멤버 제거 거부', removeMember(two, 'ranger').reason === 'member_not_found');
check('같은 직업 교체 멱등', replaceMember(two, 'mage', 'mage').ok);
check('계획 외 교체 거부', !replaceMember(two, 'mage', 'ranger').ok);
check('중복 교체 거부', replaceMember(two, 'mage', 'rogue').reason === 'duplicate_class');
check('플레이어 교체 거부', replaceMember(two, 'warrior', 'mage').reason === 'player_immutable');
check('합류 전 직업 변경', changePlayerClass(base, 'rogue').ok
  && eq(changePlayerClass(base, 'rogue').classes, ['rogue']));
check('합류 후 직업 변경 거부', changePlayerClass(two, 'rogue').reason === 'companions_already_joined');

// 입력 변조 방지/스냅샷/악성 입력
const frozenInput = Object.freeze({ version: 1, playerClass: 'warrior',
  members: Object.freeze([Object.freeze({ classId: 'warrior', kind: 'player', chapter: 0 })]) });
check('동결 입력 처리', joinNextCompanion(frozenInput).ok);
const mutable = { version: 1, playerClass: 'warrior',
  members: [{ classId: 'warrior', kind: 'player', chapter: 0 }] };
const before = JSON.stringify(mutable);
joinNextCompanion(mutable);
check('입력 무변형', JSON.stringify(mutable) === before);
check('반환 파티 동결', Object.isFrozen(joinNextCompanion(mutable).party)
  && Object.isFrozen(joinNextCompanion(mutable).party.members));
const evil = {};
Object.defineProperty(evil, 'version', { enumerable: true, get() { throw new Error('boom'); } });
check('throwing getter 거부', !validateParty(evil).ok);
const evilMember = { version: 1, playerClass: 'warrior', members: [
  { classId: 'warrior', kind: 'player', chapter: 0 },
  Object.defineProperty({}, 'classId', { enumerable: true, get() { throw new Error('boom'); } })] };
check('멤버 throwing getter 거부', !validateParty(evilMember).ok);
check('proto 키 거부', !validateParty(JSON.parse(
  '{"version":1,"playerClass":null,"members":[],"__proto__":{"x":1}}')).ok);
check('미지 키 거부', !validateParty({ version: 1, playerClass: null, members: [], hack: 1 }).ok);
check('구멍 배열 거부', !validateParty({ version: 1, playerClass: null, members: [,] }).ok);
check('null/원시값 거부', !validateParty(null).ok && !validateParty('warrior').ok
  && !addMember(null, null).ok && !removeMember(undefined, 'mage').ok);
check('클래스 인스턴스 거부', !validateParty(new (class { constructor() {
  this.version = 1; this.playerClass = null; this.members = []; } })()).ok);

// 결정론
check('결정론 계획', eq(planForPlayerClass('rogue'), planForPlayerClass('rogue')));
check('결정론 합류', eq(joinNextCompanion(base), joinNextCompanion(base)));

// ── 내정 4적성 ──
check('적성 4종', eq(APTITUDES, ['might', 'strategy', 'command', 'administration'])
  && POST_DEFS.length === 4);
const knight = { id: 'knight_a', kind: 'companion',
  aptitudes: { might: 92, strategy: 40, command: 70, administration: 30 } };
const clerk = { id: 'clerk_b', kind: 'citizen',
  aptitudes: { might: 20, strategy: 65, command: 35, administration: 88 } };
check('등급 경계', gradeForScore(90).grade === 'S' && gradeForScore(89).grade === 'A'
  && gradeForScore(60).grade === 'B' && gradeForScore(40).grade === 'C'
  && gradeForScore(39).grade === 'D' && !gradeForScore(101).ok && !gradeForScore(1.5).ok);
check('배치 평가 적격', evaluatePlacement(knight, 'guard_captain').eligible === true);
check('배치 평가 미달', evaluatePlacement(clerk, 'marshal').eligible === false);
check('미지 직책 거부', !evaluatePlacement(knight, 'king').ok);
check('추천 직책', recommendPost(knight).postId === 'guard_captain'
  && recommendPost(clerk).postId === 'steward');
const tie = { id: 'tie_c', kind: 'mercenary',
  aptitudes: { might: 50, strategy: 50, command: 50, administration: 50 } };
check('추천 동점 결정론', recommendPost(tie).postId === 'guard_captain');
check('배치표 정상', validateAssignments([knight, clerk], [
  { personId: 'knight_a', postId: 'guard_captain' },
  { personId: 'clerk_b', postId: 'steward' }]).ok);
check('배치표 사람 중복 거부', validateAssignments([knight, clerk], [
  { personId: 'knight_a', postId: 'guard_captain' },
  { personId: 'knight_a', postId: 'marshal' }]).reason === 'duplicate_person');
check('배치표 직책 중복 거부', validateAssignments([knight, clerk], [
  { personId: 'knight_a', postId: 'guard_captain' },
  { personId: 'clerk_b', postId: 'guard_captain' }]).reason === 'duplicate_post');
check('배치표 자격 미달 거부', validateAssignments([clerk], [
  { personId: 'clerk_b', postId: 'marshal' }]).reason === 'aptitude_below_minimum');
check('적성 범위 거부', !evaluatePlacement({ id: 'x', kind: 'citizen',
  aptitudes: { might: 101, strategy: 0, command: 0, administration: 0 } }, 'guard_captain').ok);
check('적성 누락 거부', !evaluatePlacement({ id: 'x', kind: 'citizen',
  aptitudes: { might: 50 } }, 'guard_captain').ok);
check('사람 id proto 거부', !evaluatePlacement({ id: '__proto__', kind: 'citizen',
  aptitudes: { might: 50, strategy: 50, command: 50, administration: 50 } }, 'guard_captain').ok);

// ── 부대 신설 ──
check('병종 4종', eq(TROOP_TYPES, ['shield', 'spear', 'longbow', 'heavy_cavalry']));
const commander = { id: 'cmd_a', kind: 'mercenary',
  aptitudes: { might: 80, strategy: 55, command: 85, administration: 45 } };
const squad = { name: '잿빛 등불대', banner: { color: 'ash', emblem: 'lantern' },
  commander, composition: { shield: 30, spear: 30, longbow: 20, heavy_cavalry: 10 } };
check('부대 신설 정상', createSquad(squad).ok && createSquad(squad).total === 90);
check('부대명 너무 짧음 거부', !createSquad({ ...squad, name: '가' }).ok);
check('부대명 너무 김 거부', !createSquad({ ...squad, name: '가'.repeat(25) }).ok);
check('부대명 제어문자 거부', !createSquad({ ...squad, name: '등불\u0007대' }).ok);
check('깃발 미지 값 거부', !createSquad({ ...squad, banner: { color: 'pink', emblem: 'lantern' } }).ok);
check('지휘관 자격 미달 거부', createSquad({ ...squad, commander: clerk }).reason
  === 'commander_not_qualified');
check('병종 누락 거부', !createSquad({ ...squad,
  composition: { shield: 30, spear: 30, longbow: 20 } }).ok);
check('병종 0 거부', !createSquad({ ...squad,
  composition: { shield: 0, spear: 30, longbow: 20, heavy_cavalry: 10 } }).ok);
check('총원 미달 거부', !createSquad({ ...squad,
  composition: { shield: 5, spear: 5, longbow: 5, heavy_cavalry: 1 } }).ok);
check('중기병 비율 초과 거부', createSquad({ ...squad,
  composition: { shield: 10, spear: 10, longbow: 10, heavy_cavalry: 20 } }).reason
  === 'heavy_cavalry_over_ratio');
check('소수 인원 거부', !createSquad({ ...squad,
  composition: { shield: 30.5, spear: 30, longbow: 20, heavy_cavalry: 10 } }).ok);
const squad2 = { name: '소금 늑대대', banner: { color: 'ivory', emblem: 'wolf' },
  commander: { id: 'cmd_b', kind: 'companion',
    aptitudes: { might: 75, strategy: 60, command: 90, administration: 50 } },
  composition: { shield: 25, spear: 25, longbow: 25, heavy_cavalry: 10 } };
check('명부 정상', validateSquadRoster([squad, squad2]).ok);
check('명부 부대명 중복 거부', validateSquadRoster([squad,
  { ...squad2, name: ' 잿빛  등불대 ' }]).reason === 'duplicate_squad_name');
check('명부 깃발 중복 거부', validateSquadRoster([squad,
  { ...squad2, banner: { color: 'ash', emblem: 'lantern' } }]).reason === 'duplicate_banner');
check('명부 지휘관 중복 거부', validateSquadRoster([squad,
  { ...squad2, commander }]).reason === 'duplicate_commander');
check('규칙 상수 노출', SQUAD_RULES.totalMax === 200 && SQUAD_RULES.commanderMinCommand === 60);

// 소스 스캔: 무작위/DOM 금지
const src = readFileSync(new URL('../src/rpg/party_4class_unique_v1.mjs', import.meta.url), 'utf8');
check('Math.random 없음', !src.includes('Math.random'));
check('DOM 없음', !/\b(document|window|localStorage)\b/.test(src));
check('Date 없음', !src.includes('Date.now') && !src.includes('new Date'));

console.log(`party_4class_unique_v1 QA: ${pass} pass / ${fail} fail`);
if (fail > 0) process.exit(1);
