// CCC4 QA — 1막 드롭 밸런스
import {
  DROP_PROFILES, GRADES, validateProfile, validateCatalog, getProfile, listProfiles,
  expectedValue, planDrop, ACT1_BOSS_ID,
} from '../src/rpg/act1_drop_balance_ccc4.js';

let pass = 0, failCount = 0;
const ok = (cond, label) => { if (cond) pass++; else { failCount++; console.error('FAIL', label); } };
const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const base = { sourceId: 'wasteland_normal', zoneId: 'blood_wasteland', playerLevel: 5, enemyLevel: 5, runId: 'run-1' };

// 카탈로그
ok(validateCatalog().ok, 'catalog ok');
ok(DROP_PROFILES.length === 10, 'profiles 10');
ok(getProfile(ACT1_BOSS_ID).sourceType === 'boss', 'boss id');
ok(getProfile('azgorath') === null, 'alias not canonical');
ok(getProfile('constructor') === null, 'prototype key');
ok(listProfiles('elite').length === 2, 'elite list');
ok(listProfiles('nope').length === 0, 'bad type list');
for (const p of DROP_PROFILES) ok(validateProfile(p).ok, `profile ${p.id}`);

// 기대값: 확률 합 100, 전설 0 출처는 보정으로도 전설 없음
for (const p of DROP_PROFILES) {
  const ev = expectedValue({ sourceId: p.id, magicFindPct: 200, partySize: 4 });
  const sum = ev.grades.reduce((s, g) => s + g.pct, 0);
  ok(ev.ok && Math.abs(sum - 100) < 1e-9, `ev sum ${p.id}`);
  if (p.weights.legendary === 0) ok(ev.grades.find((g) => g.grade === 'legendary').pct === 0, `no legendary ${p.id}`);
}
const evBoss = expectedValue({ sourceId: 'blood_lord' });
ok(evBoss.gearChancePct === 100 && evBoss.expectedSilver === 1150, 'boss ev');
ok(!expectedValue({ sourceId: 'wasteland_normal', magicFindPct: 1e250 }).ok, 'huge mf');
ok(!expectedValue({ sourceId: 'wasteland_normal', partySize: 5 }).ok, 'party cap');
ok(!expectedValue({ sourceId: 42 }).ok, 'numeric source');

// 기본 추첨: 장비 성공/실패, 은화·경험치 범위
const hit = planDrop({ ...base, rng: seq([0.01, 0.01, 0, 0]) });
ok(hit.ok && hit.gear.grade === 'common' && hit.silver === 4 && hit.xp === 12, 'hit common min');
ok(hit.receiptId === 'act1_drop:run-1:wasteland_normal', 'receipt internal');
ok(hit.pityCount === 1, 'pity increments');
const miss = planDrop({ ...base, rng: seq([0.99, 0.999, 0.999]) });
ok(miss.ok && miss.gear === null && miss.silver === 18 && miss.xp === 30, 'miss max silver/xp');
const rare = planDrop({ ...base, pityCount: 7, rng: seq([0.01, 0.96, 0.5, 0.5]) });
ok(rare.gear.grade === 'rare' && rare.pityCount === 0, 'rare resets pity');

// 천장: 확률 실패 롤이어도 희귀 이상 보장
const pity = planDrop({ ...base, pityCount: 40, rng: seq([0.99, 0.01, 0.5, 0.5]) });
ok(pity.ok && pity.gear.pity === true && GRADES.indexOf(pity.gear.grade) >= 2, 'pity guarantee');
ok(pity.pityCount === 0, 'pity consumed');

// 보스: 항상 장비, 전설 가능, 레벨 패널티 없음
const boss = planDrop({ sourceId: 'blood_lord', zoneId: 'abyss_altar', playerLevel: 30, enemyLevel: 18, runId: 'run-b', rng: seq([0.99, 0.99, 0.5, 0.5]) });
ok(boss.ok && boss.gear.grade === 'legendary' && boss.gearChancePct === 100, 'boss legendary');
ok(!planDrop({ sourceId: 'blood_lord', zoneId: 'catacombs', playerLevel: 18, enemyLevel: 18, runId: 'r2', rng: seq([0]) }).ok, 'boss zone mismatch');

// 레벨 패널티
const over5 = planDrop({ ...base, playerLevel: 10, rng: seq([0.99, 0, 0]) });
ok(Math.abs(over5.gearChancePct - 9) < 1e-9, 'overlevel half');
const over10 = planDrop({ ...base, playerLevel: 15, rng: seq([0.99, 0, 0]) });
ok(Math.abs(over10.gearChancePct - 4.5) < 1e-9, 'overlevel quarter');

// 영수증 멱등: 중복 0 지급, 타 시스템 영수증 무시, 위조/중복 장부 거부
const dup = planDrop({ ...base, claimedReceiptIds: ['act1_drop:run-1:wasteland_normal'], rng: seq([0]) });
ok(dup.ok && dup.duplicate && dup.silver === 0 && dup.gear === null, 'duplicate zero');
const other = planDrop({ ...base, claimedReceiptIds: ['boss_defeat:blood_lord', 'act3_snow:s1'], rng: seq([0.99, 0, 0]) });
ok(other.ok && !other.duplicate, 'foreign receipts ignored');
ok(!planDrop({ ...base, claimedReceiptIds: ['act1_drop:bad'], rng: seq([0]) }).ok, 'forged own receipt');
ok(!planDrop({ ...base, claimedReceiptIds: ['act1_drop:run-9:wasteland_normal', 'act1_drop:run-9:wasteland_normal'], rng: seq([0]) }).ok, 'duplicate ledger');
ok(!planDrop({ ...base, claimedReceiptIds: [42], rng: seq([0]) }).ok, 'numeric receipt');

// rng: 무효 출력 대체 지급 없음, {next()} 형식, 던지는 rng
for (const bad of [1, -0.1, NaN, Infinity, '0.5', undefined]) {
  const r = planDrop({ ...base, rng: () => bad });
  ok(!r.ok && r.silver === 0 && r.gear === null, `bad rng ${String(bad)}`);
}
ok(planDrop({ ...base, rng: { next: seq([0.99, 0, 0]) } }).ok, 'next() rng');
ok(!planDrop({ ...base, rng: () => { throw new Error('x'); } }).ok, 'throwing rng');
ok(!planDrop({ ...base, rng: 42 }).ok, 'rng shape');

// 오염 입력: getter 미실행, sparse, 프로토타입 키, 거대 수치, 외부 receiptId 주입 거부
let getterCalls = 0;
const evil = { ...base, rng: seq([0]) };
Object.defineProperty(evil, 'sourceId', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!planDrop(evil).ok && getterCalls === 0, 'getter not executed');
const evilNext = {};
Object.defineProperty(evilNext, 'next', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!planDrop({ ...base, rng: evilNext }).ok && getterCalls === 0, 'next getter not executed');
const sparse = []; sparse.length = 2; sparse[1] = 'boss_defeat:blood_lord';
ok(!planDrop({ ...base, claimedReceiptIds: sparse, rng: seq([0]) }).ok, 'sparse claimed');
ok(!planDrop({ ...base, receiptId: 'act1_drop:other:wasteland_normal', rng: seq([0]) }).ok, 'external receiptId rejected');
ok(!planDrop({ ...base, playerLevel: Number.MAX_VALUE, rng: seq([0]) }).ok, 'huge level');
ok(!planDrop({ ...base, enemyLevel: 20, rng: seq([0]) }).ok, 'enemy out of band');
ok(!planDrop({ ...base, zoneId: 'constructor', rng: seq([0]) }).ok, 'prototype zone');
ok(!planDrop(null).ok && !planDrop([]).ok, 'null/array request');

// 프로필 변조 반례
const clone = (p) => JSON.parse(JSON.stringify(p));
const normal = clone(getProfile('wasteland_normal'));
ok(!validateProfile({ ...normal, weights: { ...normal.weights, legendary: 1 } }).ok, 'normal legendary forged');
ok(!validateProfile({ ...normal, nameKo: 'drop123' }).ok, 'non-korean name');
ok(!validateProfile({ ...normal, gearChancePct: 101 }).ok, 'chance cap');
ok(!validateProfile({ ...normal, silver: { min: 50, max: 10 } }).ok, 'range inverted');
const bossP = clone(getProfile('blood_lord'));
ok(!validateProfile({ ...bossP, weights: { ...bossP.weights, common: 10 } }).ok, 'boss common forged');
ok(!validateCatalog([normal, normal]).ok, 'catalog duplicate');
ok(!validateCatalog([normal]).ok, 'catalog incomplete');

console.log(`QA ${pass} pass, ${failCount} fail`);
if (failCount) process.exit(1);
