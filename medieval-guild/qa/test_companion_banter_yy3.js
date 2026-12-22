// YY3 QA — node --experimental-default-type=module medieval-guild/qa/test_companion_banter_yy3.js
import {
  COMPANION_IDS, CONTEXTS, TRIGGERS, BANTER_LINES, AFFINITY_MAX,
  validateCatalog, getCompanion, listCompanions, tierForAffinity, planBanter, planAffinityGain,
} from '../src/rpg/companion_banter_yy3.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
const v = validateCatalog();
ok('catalog ok', v.ok === true);
ok('companions 3', v.companionCount === 3);
ok('lines 48', v.lineCount === 48 && BANTER_LINES.length === 48);
ok('list 3', listCompanions().companions.length === 3);
for (const id of COMPANION_IDS) ok(`get ${id}`, getCompanion(id).ok);
ok('get constructor 거부', !getCompanion('constructor').ok);
ok('get 숫자 거부', !getCompanion(3).ok);

// 커버리지 전수: 동료×맥락×트리거 기본 대사 선택 가능
for (const id of COMPANION_IDS)
  for (const ctx of CONTEXTS)
    for (const tr of TRIGGERS[ctx]) {
      const r = planBanter({ companionId: id, context: ctx, trigger: tr, affinity: 0 });
      ok(`banter ${id}/${ctx}/${tr}`, r.ok && r.minTier === 0 && /[가-힣]/.test(r.text));
    }

// 호감도 등급 경계
ok('tier0', tierForAffinity(0).tier === 0 && tierForAffinity(49).tier === 0);
ok('tier1', tierForAffinity(50).tier === 1);
ok('tier2', tierForAffinity(150).tier === 2);
ok('tier3', tierForAffinity(300).tier === 3);
ok('tier4', tierForAffinity(500).tier === 4 && tierForAffinity(AFFINITY_MAX).tier === 4);
ok('tier 음수 거부', !tierForAffinity(-1).ok);
ok('tier 초과 거부', !tierForAffinity(AFFINITY_MAX + 1).ok);
ok('tier 거대 거부', !tierForAffinity(1e250).ok);
ok('tier NaN 거부', !tierForAffinity(NaN).ok);
ok('tier 소수 거부', !tierForAffinity(10.5).ok);

// 높은 등급 대사 우선
const hi = planBanter({ companionId: 'companion_sera', context: 'town', trigger: 'greet', affinity: 600 });
ok('tier4 대사 우선', hi.ok && hi.minTier === 4);
const mid = planBanter({ companionId: 'companion_sera', context: 'town', trigger: 'greet', affinity: 150 });
ok('tier2 대사 우선', mid.ok && mid.minTier === 2);
const low = planBanter({ companionId: 'companion_elin', context: 'battle', trigger: 'boss', affinity: 600 });
ok('전용 대사 없으면 기본', low.ok && low.minTier === 0);

// planBanter 반례
ok('미등록 동료', !planBanter({ companionId: 'companion_x', context: 'town', trigger: 'greet', affinity: 0 }).ok);
ok('프로토타입 키 동료', !planBanter({ companionId: 'constructor', context: 'town', trigger: 'greet', affinity: 0 }).ok);
ok('맥락-트리거 불일치', !planBanter({ companionId: 'companion_ria', context: 'town', trigger: 'boss', affinity: 0 }).ok);
ok('미등록 맥락', !planBanter({ companionId: 'companion_ria', context: 'dungeon', trigger: 'greet', affinity: 0 }).ok);
ok('affinity 거대', !planBanter({ companionId: 'companion_ria', context: 'town', trigger: 'greet', affinity: 1e250 }).ok);
ok('rotation 음수', !planBanter({ companionId: 'companion_ria', context: 'town', trigger: 'greet', affinity: 0, rotationIndex: -1 }).ok);
ok('입력 null', !planBanter(null).ok);
ok('입력 배열', !planBanter([]).ok);
let getterCalls = 0;
const evil = {}; Object.defineProperty(evil, 'companionId', { enumerable: true, get() { getterCalls++; throw new Error('x'); } });
ok('던지는 getter 거부·미실행', !planBanter(evil).ok && getterCalls === 0);

// 호감도 획득
const base = { companionId: 'companion_sera', source: 'quest_together', receiptId: 'rcpt-0001', claimedReceiptIds: [], currentAffinity: 140, gainedToday: 0 };
const g1 = planAffinityGain(base);
ok('획득 +10 등급상승', g1.ok && g1.applied === 10 && g1.affinity === 150 && g1.tierUp && g1.tier === 2);
ok('원자 저장 규격', Array.isArray(g1.atomicSaveWith) && g1.claimReceiptId === 'rcpt-0001');
const dup = planAffinityGain({ ...base, claimedReceiptIds: ['rcpt-0001'], currentAffinity: 150, gainedToday: 10 });
ok('중복 영수증 0', dup.ok && dup.duplicate && dup.applied === 0 && dup.affinity === 150);
const cap = planAffinityGain({ ...base, receiptId: 'rcpt-0002', gainedToday: 25 });
ok('일일 상한 클램프', cap.ok && cap.applied === 5);
const maxed = planAffinityGain({ ...base, receiptId: 'rcpt-0003', currentAffinity: 598 });
ok('최대치 클램프', maxed.ok && maxed.applied === 2 && maxed.affinity === AFFINITY_MAX);
const fav = planAffinityGain({ companionId: 'companion_ria', source: 'gift_favorite', giftId: 'gift_honey_cake', receiptId: 'rcpt-0004', claimedReceiptIds: [], currentAffinity: 0, gainedToday: 0 });
ok('좋아하는 선물 +15', fav.ok && fav.applied === 15);
ok('좋아하지 않는 선물 favorite 위조 거부', !planAffinityGain({ companionId: 'companion_ria', source: 'gift_favorite', giftId: 'gift_old_book', receiptId: 'rcpt-0005', claimedReceiptIds: [], currentAffinity: 0, gainedToday: 0 }).ok);
const dis = planAffinityGain({ companionId: 'companion_elin', source: 'gift_normal', giftId: 'gift_spiced_wine', receiptId: 'rcpt-0006', claimedReceiptIds: [], currentAffinity: 10, gainedToday: 0 });
ok('싫어하는 선물 0', dis.ok && dis.applied === 0 && dis.affinity === 10);
ok('미등록 출처', !planAffinityGain({ ...base, source: 'constructor' }).ok);
ok('미등록 선물', !planAffinityGain({ companionId: 'companion_sera', source: 'gift_normal', giftId: 'gift_x', receiptId: 'rcpt-0007', claimedReceiptIds: [], currentAffinity: 0, gainedToday: 0 }).ok);
ok('선물 아닌 출처에 giftId 거부', !planAffinityGain({ ...base, giftId: 'gift_ribbon' }).ok);
ok('영수증 짧음 거부', !planAffinityGain({ ...base, receiptId: 'x' }).ok);
ok('claimed sparse 거부', !planAffinityGain({ ...base, claimedReceiptIds: [,] }).ok);
ok('current 거대 거부', !planAffinityGain({ ...base, currentAffinity: 1e250 }).ok);
ok('gainedToday 초과 거부', !planAffinityGain({ ...base, gainedToday: 31 }).ok);
let gc2 = 0;
const evil2 = { ...base }; Object.defineProperty(evil2, 'receiptId', { enumerable: true, get() { gc2++; throw new Error('x'); } });
ok('획득 getter 거부·미실행', !planAffinityGain(evil2).ok && gc2 === 0);

// 카탈로그 오염 반례
import { COMPANIONS } from '../src/rpg/companion_banter_yy3.js';
const c1 = clone(COMPANIONS); c1.pop();
ok('동료 누락 거부', !validateCatalog(c1, BANTER_LINES).ok);
const l1 = clone(BANTER_LINES); l1.splice(0, 1);
ok('기본 대사 누락 거부', !validateCatalog(COMPANIONS, l1).ok);
const l2 = clone(BANTER_LINES); l2[0].text = 'Hello 123';
ok('영어 대사 거부', !validateCatalog(COMPANIONS, l2).ok);
const l3 = clone(BANTER_LINES); l3[1].text = l3[0].text;
ok('중복 대사 거부', !validateCatalog(COMPANIONS, l3).ok);
const l4 = clone(BANTER_LINES); l4[0].trigger = 'boss'; // town 맥락 아님(battle 트리거를 explore에)
l4[0].context = 'town';
ok('맥락-트리거 불일치 카탈로그 거부', !validateCatalog(COMPANIONS, l4).ok);
const l5 = clone(BANTER_LINES); l5[0].minTier = 9;
ok('minTier 범위 거부', !validateCatalog(COMPANIONS, l5).ok);
const c2 = clone(COMPANIONS); c2[0].favoriteGiftIds = ['gift_ribbon'];
ok('선호=비선호 겹침 거부', !validateCatalog(c2, BANTER_LINES).ok);
ok('빈 카탈로그 거부', !validateCatalog([], []).ok);
ok('sparse 카탈로그 거부', !validateCatalog([,], BANTER_LINES).ok);

console.log(`PASS ${pass} / FAIL ${fail}`);
if (fail) process.exit(1);
