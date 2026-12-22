// ZZ8 몬스터 도감 30종 QA (독립 실행: node medieval-guild/qa/test_monster_codex_zz8.js)
import {
  MONSTERS, ACT_BOSS_IDS, validateEntry, validateCatalog, getMonster, listMonsters,
  receiptIdFor, planMilestoneClaim, planCodexProgress,
} from '../src/rpg/monster_codex_zz8.js';

let pass = 0;
let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.error(`FAIL: ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
check('catalog ok', validateCatalog().ok === true);
check('30종', MONSTERS.length === 30);
for (const act of [1, 2, 3]) {
  check(`act${act} 10종`, listMonsters({ act }).monsters.length === 10);
  check(`act${act} 보스 정본`, getMonster(ACT_BOSS_IDS[act])?.grade === 'boss' && getMonster(ACT_BOSS_IDS[act])?.act === act);
}
check('등급 구성', listMonsters({ grade: 'normal' }).monsters.length === 18
  && listMonsters({ grade: 'elite' }).monsters.length === 6
  && listMonsters({ grade: 'miniboss' }).monsters.length === 3
  && listMonsters({ grade: 'boss' }).monsters.length === 3);
check('필터 조합', listMonsters({ act: 3, grade: 'boss' }).monsters[0].id === 'abyss_avatar');
check('필터 미등록 등급 거부', listMonsters({ grade: 'paladin' }).ok === false);
check('필터 미등록 구역 거부', listMonsters({ zone: 'constructor' }).ok === false);
check('프로토타입 키 미등록', getMonster('constructor') === null && getMonster('__proto__') === null);
check('숫자 id 미등록', getMonster(123) === null);
check('카탈로그 동결', Object.isFrozen(MONSTERS) && Object.isFrozen(MONSTERS[0]) && Object.isFrozen(MONSTERS[0].milestones));

// validateEntry 반례
const base = clone(MONSTERS[0]);
check('정상 항목', validateEntry(base).ok === true);
check('숫자 이름 거부', validateEntry({ ...base, nameKo: 123 }).ok === false);
check('영어 이름 거부', validateEntry({ ...base, nameKo: 'Salt Wolf' }).ok === false);
check('구역-막 불일치 거부', validateEntry({ ...base, zone: 'abyss_peak' }).ok === false);
check('미등록 속성 거부', validateEntry({ ...base, element: 'arcane' }).ok === false);
check('약점=속성 거부', validateEntry({ ...base, weakness: base.element }).ok === false);
check('저항=약점 거부', validateEntry({ ...base, resistance: base.weakness }).ok === false);
check('레벨 역행 거부', validateEntry({ ...base, levelMin: 50, levelMax: 10 }).ok === false);
check('거대 레벨 거부', validateEntry({ ...base, levelMax: 1e250 }).ok === false);
check('보스 ID 위조 거부', validateEntry({ ...clone(getMonster('blood_lord')), id: 'fake_lord' }).ok === false);
check('일반에 보스 ID 거부', validateEntry({ ...base, id: 'blood_lord' }).ok === false);
const tampered = clone(base); tampered.milestones[2].silver = 999999;
check('마일스톤 보상 변조 거부', validateEntry(tampered).ok === false);
const sparseMs = clone(base); sparseMs.milestones = [base.milestones[0], , base.milestones[2]];
check('sparse 마일스톤 거부', validateEntry(sparseMs).ok === false);
check('추가 키 거부', validateEntry({ ...base, extra: 1 }).ok === false);
check('null 항목 거부', validateEntry(null).ok === false);

// 던지는 getter 미실행
let getterCalls = 0;
const evil = { ...base };
Object.defineProperty(evil, 'nameKo', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('getter 항목 거부·미실행', validateEntry(evil).ok === false && getterCalls === 0);
const evilClaim = { monsterId: 'salt_wolf', claimedReceiptIds: [] };
Object.defineProperty(evilClaim, 'killCount', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('getter 입력 거부·미실행', planMilestoneClaim(evilClaim).ok === false && getterCalls === 0);
const evilReceipts = ['codex:salt_wolf:1'];
Object.defineProperty(evilReceipts, '1', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
evilReceipts.length = 2;
check('getter 영수증 거부·미실행',
  planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 10, claimedReceiptIds: evilReceipts }).ok === false && getterCalls === 0);

// 카탈로그 반례
const dup = clone(MONSTERS); dup[1].id = dup[0].id;
check('중복 ID 카탈로그 거부', validateCatalog(dup).ok === false);
check('29종 카탈로그 거부', validateCatalog(clone(MONSTERS).slice(0, 29)).ok === false);
const sparseCat = clone(MONSTERS); delete sparseCat[3];
check('sparse 카탈로그 거부', validateCatalog(sparseCat).ok === false);

// 마일스톤 수령
const c0 = planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 0, claimedReceiptIds: [] });
check('0처치 지급 0', c0.ok && c0.payable.length === 0 && c0.nextThreshold.kills === 10 && c0.nextThreshold.remaining === 10);
const c1 = planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 10, claimedReceiptIds: [] });
check('1단계 지급', c1.ok && c1.payable.length === 1 && c1.totalSilver === 50 && c1.totalGems === 0
  && c1.payable[0].receiptId === 'codex:salt_wolf:1' && c1.atomicSave.receipts[0] === 'codex:salt_wolf:1');
const cDup = planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 10, claimedReceiptIds: ['codex:salt_wolf:1'] });
check('중복 수령 0 지급', cDup.ok && cDup.payable.length === 0 && cDup.totalSilver === 0
  && cDup.alreadyClaimedTiers.join() === '1');
const cAll = planMilestoneClaim({ monsterId: 'blood_lord', killCount: 10, claimedReceiptIds: [] });
check('보스 전 단계 지급', cAll.ok && cAll.payable.length === 3 && cAll.totalSilver === 17000 && cAll.totalGems === 95 && cAll.completed);
const cShared = planMilestoneClaim({
  monsterId: 'salt_wolf', killCount: 50,
  claimedReceiptIds: ['act3_snow:s1', 'bounty:daily:2026-12-21', 'codex:salt_wolf:1'],
});
check('공통 장부 타 영수증 무시', cShared.ok && cShared.payable.length === 1 && cShared.payable[0].tier === 2);
check('위조 codex 영수증 거부',
  planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 50, claimedReceiptIds: ['codex:fake:1'] }).ok === false);
check('단계 위조 영수증 거부',
  planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 50, claimedReceiptIds: ['codex:salt_wolf:9'] }).ok === false);
check('처치 없는 영수증 거부',
  planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 0, claimedReceiptIds: ['codex:salt_wolf:1'] }).ok === false);
check('중복 영수증 거부',
  planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 50, claimedReceiptIds: ['codex:salt_wolf:1', 'codex:salt_wolf:1'] }).ok === false);
check('미등록 몬스터 거부', planMilestoneClaim({ monsterId: 'constructor', killCount: 1, claimedReceiptIds: [] }).ok === false);
check('거대 처치 수 거부', planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 1e250, claimedReceiptIds: [] }).ok === false);
check('MAX_VALUE 처치 수 거부', planMilestoneClaim({ monsterId: 'salt_wolf', killCount: Number.MAX_VALUE, claimedReceiptIds: [] }).ok === false);
check('음수·소수 처치 수 거부',
  planMilestoneClaim({ monsterId: 'salt_wolf', killCount: -1, claimedReceiptIds: [] }).ok === false
  && planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 1.5, claimedReceiptIds: [] }).ok === false);
check('sparse 영수증 거부',
  planMilestoneClaim({ monsterId: 'salt_wolf', killCount: 10, claimedReceiptIds: [,] }).ok === false);
check('receiptIdFor 경계', receiptIdFor('salt_wolf', 3) === 'codex:salt_wolf:3'
  && receiptIdFor('salt_wolf', 4) === null && receiptIdFor('fake', 1) === null);

// 전체 진행도
const p0 = planCodexProgress({ killCounts: {}, claimedReceiptIds: [] });
check('빈 진행도', p0.ok && p0.discovered === 0 && p0.completedCount === 0 && p0.claimableSilver === 0 && p0.total === 30);
const p1 = planCodexProgress({
  killCounts: { salt_wolf: 200, blood_lord: 1 },
  claimedReceiptIds: ['codex:salt_wolf:1', 'codex:salt_wolf:2', 'codex:salt_wolf:3', 'other:receipt'],
});
check('진행도 집계', p1.ok && p1.discovered === 2 && p1.completedCount === 1
  && p1.claimableSilver === 1000 && p1.claimableGems === 10);
check('미등록 처치 기록 거부', planCodexProgress({ killCounts: { fake_monster: 5 }, claimedReceiptIds: [] }).ok === false);
check('프로토타입 처치 기록 거부', planCodexProgress({ killCounts: { constructor: 5 }, claimedReceiptIds: [] }).ok === false);
check('거대 처치 기록 거부', planCodexProgress({ killCounts: { salt_wolf: 1e250 }, claimedReceiptIds: [] }).ok === false);
check('처치 없는 영수증 진행도 거부',
  planCodexProgress({ killCounts: {}, claimedReceiptIds: ['codex:salt_wolf:1'] }).ok === false);
let progressGetterCalls = 0;
const evilCounts = {};
Object.defineProperty(evilCounts, 'salt_wolf', { enumerable: true, get() { progressGetterCalls += 1; throw new Error('boom'); } });
check('getter 처치 기록 거부·미실행',
  planCodexProgress({ killCounts: evilCounts, claimedReceiptIds: [] }).ok === false && progressGetterCalls === 0);

console.log(`ZZ8 QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
