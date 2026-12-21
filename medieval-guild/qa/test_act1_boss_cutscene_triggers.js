// CCC3 QA: node medieval-guild/qa/test_act1_boss_cutscene_triggers.js
import {
  ACT1_BOSS_CUTSCENE_TRIGGERS, ACT1_BOSS_DEFEAT_RECORD, validateTrigger, validateCatalog,
  getTrigger, listTriggers, receiptIdFor, resolveAct1BossId,
  planTriggerCheck, planMarkSeen, planSkip,
} from '../src/rpg/act1_boss_cutscene_triggers.js';

let pass = 0, fail = 0;
const eq = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const base = { bossId: 'blood_lord', hpPct: 100, elapsedSec: 0, inArena: true, seenTriggerIds: [], records: [] };

// 카탈로그/조회
eq('catalog ok', validateCatalog().ok && validateCatalog().count === 5);
eq('list order', listTriggers().map((t) => t.id).join(',') === 'boss_intro,boss_phase2,boss_phase3,boss_enrage,boss_defeat');
eq('alias azgorath', resolveAct1BossId('azgorath') === 'blood_lord');
eq('alias canonical', resolveAct1BossId('blood_lord') === 'blood_lord');
eq('alias constructor 거부', resolveAct1BossId('constructor') === null);
eq('alias 숫자 거부', resolveAct1BossId(123) === null);
eq('getTrigger 미등록', getTrigger('constructor') === null && getTrigger(null) === null);
eq('receipt 고정키', receiptIdFor('boss_intro') === 'act1_boss_cutscene:boss_intro' && receiptIdFor('x') === null);

// validateTrigger 반례
const good = { ...ACT1_BOSS_CUTSCENE_TRIGGERS[1] };
eq('validate good', validateTrigger(good).ok);
eq('거대 hpThreshold', !validateTrigger({ ...good, hpThreshold: 1e250 }).ok);
eq('MAX_VALUE priority', !validateTrigger({ ...good, priority: Number.MAX_VALUE }).ok);
eq('미등록 kind', !validateTrigger({ ...good, kind: 'constructor' }).ok);
eq('영어 label', !validateTrigger({ ...good, label: 'phase2' }).ok);
eq('숫자 label', !validateTrigger({ ...good, label: 42 }).ok);
eq('defeat threshold 위조', !validateTrigger({ ...ACT1_BOSS_CUTSCENE_TRIGGERS[4], hpThreshold: 5 }).ok);
eq('enrage 시간 누락', !validateTrigger({ ...ACT1_BOSS_CUTSCENE_TRIGGERS[3], enrageAfterSec: undefined }).ok);
let getterCalls = 0;
const evil = { ...good };
Object.defineProperty(evil, 'hpThreshold', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('던지는 getter 미실행', !validateTrigger(evil).ok && getterCalls === 0);

// 카탈로그 변조
eq('중복 카탈로그', !validateCatalog([...ACT1_BOSS_CUTSCENE_TRIGGERS.slice(0, 4), ACT1_BOSS_CUTSCENE_TRIGGERS[3]]).ok);
const sparse = [...ACT1_BOSS_CUTSCENE_TRIGGERS]; delete sparse[2];
eq('sparse 카탈로그', !validateCatalog(sparse).ok);
eq('순서 역행 카탈로그', !validateCatalog([...ACT1_BOSS_CUTSCENE_TRIGGERS].reverse()).ok);

// 발동 순서/한 번씩
eq('아레나 밖 무발동', planTriggerCheck({ ...base, inArena: false }).fired.length === 0);
eq('입장 시 intro만', planTriggerCheck(base).fired.map((f) => f.triggerId).join() === 'boss_intro');
eq('HP 70 경계 phase2', planTriggerCheck({ ...base, hpPct: 70, seenTriggerIds: ['boss_intro'] }).fired[0]?.triggerId === 'boss_phase2');
eq('HP 71 phase2 없음', planTriggerCheck({ ...base, hpPct: 71, seenTriggerIds: ['boss_intro'] }).fired.length === 0);
// 한 프레임 다중 경계: 100→10이면 intro~enrage 순서대로 각각 1회
const multi = planTriggerCheck({ ...base, hpPct: 10 });
eq('다중 경계 순서 발동', multi.fired.map((f) => f.triggerId).join() === 'boss_intro,boss_phase2,boss_phase3,boss_enrage');
eq('nextSeen 누적', multi.nextSeenTriggerIds.length === 4);
// 재접속(저장→복원) 후 같은 상태 재검사: 중복 발동 0
const restored = JSON.parse(JSON.stringify(multi.nextSeenTriggerIds));
eq('재접속 중복 0', planTriggerCheck({ ...base, hpPct: 10, seenTriggerIds: restored }).fired.length === 0);
// HP 회복해도 재발동 없음
eq('HP 회복 재발동 없음', planTriggerCheck({ ...base, hpPct: 100, seenTriggerIds: restored }).fired.length === 0);
// 격노 시간 조건
eq('격노 시간 발동', planTriggerCheck({ ...base, hpPct: 35, elapsedSec: 300, seenTriggerIds: ['boss_intro', 'boss_phase2'] }).fired.some((f) => f.triggerId === 'boss_enrage'));
eq('격노 시간 전 HP35는 phase3만', planTriggerCheck({ ...base, hpPct: 35, elapsedSec: 299, seenTriggerIds: ['boss_intro', 'boss_phase2'] }).fired.map((f) => f.triggerId).join() === 'boss_phase3');
// 순서 보장: intro 미시청 + 아레나 밖이면 뒤 트리거도 없음
eq('앞 트리거 대기 시 뒤 차단', planTriggerCheck({ ...base, hpPct: 10, inArena: false }).fired.length === 0);

// 격파: 정본 기록 없으면 발동 안 함, 기록 생성도 안 함
const seen4 = ['boss_intro', 'boss_phase2', 'boss_phase3', 'boss_enrage'];
const noRecord = planTriggerCheck({ ...base, hpPct: 0, seenTriggerIds: seen4, records: [] });
eq('기록 없는 격파 무발동', noRecord.ok && noRecord.fired.length === 0 && noRecord.grantsRecord === null);
const withRecord = planTriggerCheck({ ...base, hpPct: 0, seenTriggerIds: seen4, records: [ACT1_BOSS_DEFEAT_RECORD] });
eq('정본 기록 격파 발동', withRecord.fired[0]?.triggerId === 'boss_defeat');
eq('별칭 bossId 허용', planTriggerCheck({ ...base, bossId: 'azgorath' }).ok);
eq('위조 bossId 거부', !planTriggerCheck({ ...base, bossId: 'fallen_archbishop' }).ok);

// 입력 오염
eq('거대 hpPct 거부', !planTriggerCheck({ ...base, hpPct: 1e250 }).ok);
eq('음수 hpPct 거부', !planTriggerCheck({ ...base, hpPct: -1 }).ok);
eq('소수 hpPct 거부', !planTriggerCheck({ ...base, hpPct: 69.5 }).ok);
eq('거대 elapsed 거부', !planTriggerCheck({ ...base, elapsedSec: Number.MAX_VALUE }).ok);
const sparseSeen = ['boss_intro']; sparseSeen.length = 3;
eq('sparse seen 거부', !planTriggerCheck({ ...base, seenTriggerIds: sparseSeen }).ok);
eq('중복 seen 거부', !planTriggerCheck({ ...base, seenTriggerIds: ['boss_intro', 'boss_intro'] }).ok);
eq('미등록 seen 거부', !planTriggerCheck({ ...base, seenTriggerIds: ['constructor'] }).ok);
eq('비접두사 seen 위조 거부', !planTriggerCheck({ ...base, seenTriggerIds: ['boss_phase2'] }).ok);
let g2 = 0; const evilInput = { ...base };
Object.defineProperty(evilInput, 'hpPct', { enumerable: false, get() { g2++; throw new Error('x'); } });
eq('입력 getter 미실행', !planTriggerCheck(evilInput).ok && g2 === 0);
const evilSeen = ['boss_intro'];
Object.defineProperty(evilSeen, '0', { enumerable: true, get() { g2++; throw new Error('x'); } });
eq('seen 원소 getter 미실행', !planTriggerCheck({ ...base, seenTriggerIds: evilSeen }).ok && g2 === 0);

// planMarkSeen 멱등/순서
eq('markSeen 정상', planMarkSeen({ triggerId: 'boss_intro', seenTriggerIds: [] }).duplicate === false);
eq('markSeen 중복 0', planMarkSeen({ triggerId: 'boss_intro', seenTriggerIds: ['boss_intro'] }).duplicate === true);
eq('markSeen 순서 건너뜀 거부', !planMarkSeen({ triggerId: 'boss_phase3', seenTriggerIds: ['boss_intro'] }).ok);
eq('markSeen 미등록 거부', !planMarkSeen({ triggerId: 'constructor', seenTriggerIds: [] }).ok);

// 스킵 정책
eq('intro 첫 시청 스킵 불가', planSkip({ triggerId: 'boss_intro', viewCount: 0 }).canSkip === false);
eq('defeat 첫 시청 스킵 불가', planSkip({ triggerId: 'boss_defeat', viewCount: 0 }).canSkip === false);
eq('enrage 첫 시청 스킵 가능', planSkip({ triggerId: 'boss_enrage', viewCount: 0 }).canSkip === true);
eq('재시청 스킵 가능', planSkip({ triggerId: 'boss_intro', viewCount: 1 }).canSkip === true);
eq('거대 viewCount 거부', !planSkip({ triggerId: 'boss_intro', viewCount: 1e250 }).ok);

// 격노 없이 격파 (닷 보완): 격노 전 처치해도 엔딩 컷신이 빠지면 안 된다
const seen3 = ['boss_intro', 'boss_phase2', 'boss_phase3'];
const noEnrageKill = planTriggerCheck({ ...base, hpPct: 0, elapsedSec: 120, seenTriggerIds: seen3, records: [ACT1_BOSS_DEFEAT_RECORD] });
eq('격노 없이 격파 엔딩 발동', noEnrageKill.ok && noEnrageKill.fired.map((f) => f.triggerId).join() === 'boss_defeat');
eq('격노 없이 격파 nextSeen', noEnrageKill.nextSeenTriggerIds.join() === 'boss_intro,boss_phase2,boss_phase3,boss_defeat');
// 한 프레임 전멸(미시청→격파): 격노만 건너뛰고 나머지 순서대로
const oneFrameKill = planTriggerCheck({ ...base, hpPct: 0, elapsedSec: 60, records: [ACT1_BOSS_DEFEAT_RECORD] });
eq('한 프레임 격파 격노만 스킵', oneFrameKill.fired.map((f) => f.triggerId).join() === 'boss_intro,boss_phase2,boss_phase3,boss_defeat');
// 격노 없이 격파 후 저장→재접속: 상태 정상 인정, 중복 발동 0
const restoredNoEnrage = JSON.parse(JSON.stringify(noEnrageKill.nextSeenTriggerIds));
const recheck = planTriggerCheck({ ...base, hpPct: 0, elapsedSec: 120, seenTriggerIds: restoredNoEnrage, records: [ACT1_BOSS_DEFEAT_RECORD] });
eq('격노 없는 격파 재접속 중복 0', recheck.ok && recheck.fired.length === 0);
// 기록 없으면 격노 스킵으로 엔딩이 열리지도 않는다
eq('기록 없으면 격노 스킵해도 엔딩 없음', planTriggerCheck({ ...base, hpPct: 0, elapsedSec: 120, seenTriggerIds: seen3, records: [] }).fired.length === 0);
// 격파 seen인데 phase3까지 없으면 여전히 위조
eq('격파만 있는 seen 위조 거부', !planTriggerCheck({ ...base, hpPct: 0, seenTriggerIds: ['boss_intro', 'boss_defeat'], records: [ACT1_BOSS_DEFEAT_RECORD] }).ok);
// markSeen: 격노 없이 격파 기록 가능, 격파 후 격노 기록 거부
eq('markSeen 격노 없이 격파', planMarkSeen({ triggerId: 'boss_defeat', seenTriggerIds: seen3 }).duplicate === false);
eq('markSeen 격파 후 격노 거부', !planMarkSeen({ triggerId: 'boss_enrage', seenTriggerIds: restoredNoEnrage }).ok);
eq('markSeen 격파 중복 0', planMarkSeen({ triggerId: 'boss_defeat', seenTriggerIds: restoredNoEnrage }).duplicate === true);

console.log(`QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
