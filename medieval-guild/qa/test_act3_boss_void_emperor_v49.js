// test_act3_boss_void_emperor_v49.js — MMM3 모듈 QA (상대 import 독립 실행)
// 실행: node medieval-guild/qa/test_act3_boss_void_emperor_v49.js
// 검증 수준: MODULE_QA만. 본편 통합/실기기/밸런스는 미검증.
// 숫자 가설: HP경계 75/50/25%, 격노 600초, 보상 50000골드, 아레나 반경 100.
import {
  VERIFICATION_LEVELS, BOSS_IDENTITY, PHASES, PATTERNS, ENRAGE_SECONDS,
  LEDGER_LIMIT, CLEAR_RECEIPT_ID, CLEAR_REWARD,
  listPhases, listPatterns, getBossIdentity, getPhaseForHp, validateHpInput,
  planPhaseTransitions, getRiftState, evaluatePosition, planEnrage,
  validateClearInput, planClear,
} from '../src/rpg/act3_boss_void_emperor_v49.js';

let pass = 0; let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 정체성 매핑 한 곳 + 별칭 대체 불가
check('identity display', BOSS_IDENTITY.displayName === '공허 황제 말라코르');
check('identity canonical id', BOSS_IDENTITY.canonicalBossId === 'abyss_avatar');
check('identity canonical record', BOSS_IDENTITY.canonicalRecord === 'boss_defeat:abyss_avatar');
check('alias cannot substitute', BOSS_IDENTITY.aliasRecordSubstitutesCanonical === false);
check('getBossIdentity same', getBossIdentity() === BOSS_IDENTITY);
check('verification levels distinct',
  new Set(Object.values(VERIFICATION_LEVELS)).size === 3
  && VERIFICATION_LEVELS.MODULE_QA === 'module_qa');

// 4페이즈 단조 경계
check('4 phases', listPhases().length === 4 && PHASES.length === 4);
check('boundaries monotonic',
  PHASES[0].hpAboveFraction > PHASES[1].hpAboveFraction
  && PHASES[1].hpAboveFraction > PHASES[2].hpAboveFraction
  && PHASES[2].hpAboveFraction > PHASES[3].hpAboveFraction);
const hp = (c, m = 1000) => getPhaseForHp({ currentHp: c, maxHp: m });
check('full hp phase1', hp(1000).phase === 1);
check('751 phase1', hp(751).phase === 1);
check('750 boundary phase2', hp(750).phase === 2);
check('501 phase2', hp(501).phase === 2);
check('500 boundary phase3', hp(500).phase === 3);
check('251 phase3', hp(251).phase === 3);
check('250 boundary phase4', hp(250).phase === 4);
check('1 phase4', hp(1).phase === 4);
check('0 defeated', hp(0).defeated === true && hp(0).phase === 0);
check('validateHp ok', validateHpInput({ currentHp: 10, maxHp: 100 }).ok === true);
check('patterns per phase', [1, 2, 3, 4].every((p) => listPatterns(p).length >= 2));
check('patterns invalid phase', listPatterns(5).length === 0 && listPatterns('1').length === 0);
check('pattern ids unique', new Set(PATTERNS.map((p) => p.id)).size === PATTERNS.length);

// 전이: 다중 경계 1회씩, 재발화 없음, 회복 무전이
const t1 = planPhaseTransitions({ previousHp: 1000, currentHp: 100, maxHp: 1000, firedPhaseIds: [] });
check('multi-boundary once each', t1.ok && eq(t1.transitions, [2, 3, 4]));
const t2 = planPhaseTransitions({ previousHp: 100, currentHp: 50, maxHp: 1000, firedPhaseIds: t1.nextFiredPhaseIds });
check('no refire', t2.ok && eq(t2.transitions, []));
const t3 = planPhaseTransitions({ previousHp: 800, currentHp: 700, maxHp: 1000, firedPhaseIds: [] });
check('single transition', eq(t3.transitions, [2]));
const t4 = planPhaseTransitions({ previousHp: 700, currentHp: 900, maxHp: 1000, firedPhaseIds: [2] });
check('heal no transition', t4.ok && eq(t4.transitions, []));
const t5 = planPhaseTransitions({ previousHp: 900, currentHp: 600, maxHp: 1000, firedPhaseIds: [2] });
check('fired excluded', eq(t5.transitions, []));
const t6 = planPhaseTransitions({ previousHp: 100, currentHp: 0, maxHp: 1000, firedPhaseIds: [2, 3, 4] });
check('kill defeated', t6.ok && t6.defeated === true);
check('already defeated fail', planPhaseTransitions({ previousHp: 0, currentHp: 0, maxHp: 1000, firedPhaseIds: [] }).ok === false);
check('duplicate fired fail', planPhaseTransitions({ previousHp: 900, currentHp: 100, maxHp: 1000, firedPhaseIds: [2, 2] }).ok === false);
check('unknown fired fail', planPhaseTransitions({ previousHp: 900, currentHp: 100, maxHp: 1000, firedPhaseIds: [5] }).ok === false);
check('sparse fired fail', planPhaseTransitions({ previousHp: 900, currentHp: 100, maxHp: 1000, firedPhaseIds: [2, , 4] }).ok === false);

// 균열 개폐/안전지대 기하
const rOpen = getRiftState({ phase: 2, tick: 0 });
const rClosed = getRiftState({ phase: 2, tick: 20 });
check('rift open window', rOpen.riftOpen === true);
check('rift closed window', rClosed.riftOpen === false);
check('rift deterministic', eq(getRiftState({ phase: 2, tick: 0 }), rOpen));
check('safe zone rotates', !eq(getRiftState({ phase: 2, tick: 0 }).safeZone, getRiftState({ phase: 2, tick: 32 }).safeZone));
check('rift invalid', getRiftState({ phase: 9, tick: 0 }) === null && getRiftState({ phase: 1, tick: -1 }) === null);

// 위치 판정
const centerP2 = evaluatePosition({ phase: 2, tick: 0, x: 0, y: 0 });
check('rift line hazard at center', centerP2.inHazard === true && centerP2.hazards.includes('dimension_rifts'));
const centerClosed = evaluatePosition({ phase: 2, tick: 20, x: 0, y: 0 });
check('closed rift safe at center', centerClosed.safe === true && centerClosed.inHazard === false);
const safeSpot = evaluatePosition({ phase: 2, tick: 0, x: 60, y: 0 });
check('safe zone overrides', safeSpot.inSafeZone === true && safeSpot.safe === true && safeSpot.inHazard === false);
const ring = evaluatePosition({ phase: 3, tick: 20, x: 50, y: 30 });
check('collapsing ring hazard', ring.hazards.includes('collapsing_ring'));
const ringCenter = evaluatePosition({ phase: 3, tick: 20, x: 10, y: 10 });
check('ring center hole', !ringCenter.hazards.includes('collapsing_ring'));
const slash = evaluatePosition({ phase: 1, tick: 20, x: 40, y: 0 });
check('void slash cone', slash.hazards.includes('void_slash'));
const behind = evaluatePosition({ phase: 1, tick: 20, x: -40, y: 0 });
check('behind boss no slash', !behind.hazards.includes('void_slash'));
const outside = evaluatePosition({ phase: 1, tick: 0, x: 101, y: 0 });
check('outside arena', outside.inArena === false && outside.safe === false);
check('position huge reject', evaluatePosition({ phase: 1, tick: 0, x: 1e250, y: 0 }).ok === false);
check('position MAX_VALUE reject', evaluatePosition({ phase: 1, tick: 0, x: Number.MAX_VALUE, y: 0 }).ok === false);
check('position NaN reject', evaluatePosition({ phase: 1, tick: 0, x: NaN, y: 0 }).ok === false);

// 격노: 조건, 경고, 격노 없이 격파 가능
check('no enrage early', planEnrage({ elapsedSeconds: 0, currentHp: 1000, maxHp: 1000 }).enraged === false);
check('warning window', planEnrage({ elapsedSeconds: 540, currentHp: 1000, maxHp: 1000 }).warning === true);
check('enrage at limit', planEnrage({ elapsedSeconds: ENRAGE_SECONDS, currentHp: 100, maxHp: 1000 }).enraged === true);
check('enrage multiplier', planEnrage({ elapsedSeconds: 700, currentHp: 100, maxHp: 1000 }).damageMultiplier === 2);
check('kill before enrage no enrage',
  planEnrage({ elapsedSeconds: ENRAGE_SECONDS - 1, currentHp: 0, maxHp: 1000 }).enraged === false);
check('defeatable without enrage flag',
  planEnrage({ elapsedSeconds: 10, currentHp: 500, maxHp: 1000 }).defeatableWithoutEnrage === true);
check('enrage huge elapsed reject', planEnrage({ elapsedSeconds: 1e250, currentHp: 1, maxHp: 10 }).ok === false);

// 클리어 계획
const baseClear = {
  heroName: '지훈', bossId: 'abyss_avatar',
  records: ['boss_defeat:abyss_avatar'], ledgerReceipts: [], walletGold: 1000,
};
const c1 = planClear(baseClear);
check('claimable', c1.ok && c1.status === 'claimable' && c1.rewardGold === CLEAR_REWARD.gold);
check('grantsRecord null', c1.grantsRecord === null);
check('requires canonical', c1.requiresRecord === 'boss_defeat:abyss_avatar');
check('fixed receipt', c1.receiptId === CLEAR_RECEIPT_ID);
check('wallet after', c1.walletGoldAfter === 1000 + CLEAR_REWARD.gold);
const c2 = planClear({ ...baseClear, ledgerReceipts: [CLEAR_RECEIPT_ID] });
check('idempotent duplicate zero', c2.status === 'already_claimed' && c2.rewardGold === 0 && c2.rewardItemIds.length === 0);
const c3 = planClear({ ...baseClear, records: [] });
check('record required', c3.status === 'record_required' && c3.rewardGold === 0 && c3.grantsRecord === null);
const c4 = planClear({ ...baseClear, records: ['boss_defeat:malakor'] });
check('alias record not substitute', c4.status === 'record_required' && c4.aliasOnly === true && c4.rewardGold === 0);
const c5 = planClear({ ...baseClear, records: ['boss_defeat:void_emperor', 'boss_defeat:말라코르'] });
check('alias records not substitute', c5.status === 'record_required' && c5.aliasOnly === true);
check('display name as bossId reject', planClear({ ...baseClear, bossId: '말라코르' }).ok === false);
check('alias bossId reject', planClear({ ...baseClear, bossId: 'malakor' }).ok === false);
const fullLedger = Array.from({ length: LEDGER_LIMIT }, (_, i) => `receipt:${i}`);
check('ledger 1000 full reject', planClear({ ...baseClear, ledgerReceipts: fullLedger }).ok === false);
check('ledger 999 ok', planClear({ ...baseClear, ledgerReceipts: fullLedger.slice(0, 999) }).status === 'claimable');
check('ledger over limit reject', planClear({ ...baseClear, ledgerReceipts: [...fullLedger, 'receipt:x'] }).ok === false);
check('wallet overflow reject', planClear({ ...baseClear, walletGold: Number.MAX_SAFE_INTEGER }).ok === false);
check('wallet huge reject', planClear({ ...baseClear, walletGold: 1e250 }).ok === false);
check('wallet MAX_VALUE reject', planClear({ ...baseClear, walletGold: Number.MAX_VALUE }).ok === false);
check('duplicate records reject', planClear({ ...baseClear, records: ['boss_defeat:abyss_avatar', 'boss_defeat:abyss_avatar'] }).ok === false);
check('sparse records reject', planClear({ ...baseClear, records: ['boss_defeat:abyss_avatar', , 'x'] }).ok === false);
check('validateClear ok', validateClearInput(baseClear).ok === true);

// 이름 거부: 숫자/영어/혼합
for (const bad of ['123', 'hero', '지훈1', 'ji훈', '', '지', '지 훈']) {
  check(`name reject ${JSON.stringify(bad)}`, planClear({ ...baseClear, heroName: bad }).ok === false);
}

// 오염 입력 fail-closed: getter 미실행(비열거 포함), constructor/__proto__, 누락/미지
let getterRan = false;
const evil = { ...baseClear };
Object.defineProperty(evil, 'walletGold', { enumerable: true, get() { getterRan = true; return 0; } });
check('getter rejected', planClear(evil).ok === false);
check('getter not executed', getterRan === false);
const evilHidden = { ...baseClear };
Object.defineProperty(evilHidden, 'hidden', { enumerable: false, get() { getterRan = true; return 1; } });
check('non-enumerable getter rejected', planClear(evilHidden).ok === false && getterRan === false);
const evilRecords = ['boss_defeat:abyss_avatar'];
Object.defineProperty(evilRecords, '0', { enumerable: true, get() { getterRan = true; return 'x'; } });
check('array getter rejected not run', planClear({ ...baseClear, records: evilRecords }).ok === false && getterRan === false);
check('__proto__ key reject', planClear(JSON.parse('{"heroName":"지훈","bossId":"abyss_avatar","records":[],"ledgerReceipts":[],"walletGold":0,"__proto__":{}}')).ok === false);
check('constructor key reject', planClear({ ...baseClear, constructor: 1 }).ok === false);
check('missing key reject', planClear({ heroName: '지훈', bossId: 'abyss_avatar' }).ok === false);
check('unknown key reject', planClear({ ...baseClear, extra: 1 }).ok === false);
check('null reject', planClear(null).ok === false && getPhaseForHp(null) === null);
check('array as object reject', getPhaseForHp([100, 1000]) === null);
check('hp huge reject', hp(1e250, 1e250) === null && getPhaseForHp({ currentHp: 1, maxHp: Number.MAX_VALUE }) === null);
check('hp over max reject', hp(1001) === null);
check('hp float reject', hp(10.5) === null);
check('symbol key reject', (() => { const o = { currentHp: 1, maxHp: 10 }; o[Symbol('s')] = 1; return getPhaseForHp(o) === null; })());
check('class instance reject', getPhaseForHp(new (class { constructor() { this.currentHp = 1; this.maxHp = 10; } })()) === null);

console.log(`\n${pass} passed, ${failCount} failed`);
if (failCount > 0) process.exit(1);
console.log('ALL PASS');
