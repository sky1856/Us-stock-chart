// EEE8 1막 업적·칭호 독립 QA
import {
  VERIFICATION_LEVELS, ACT1_ACHIEVEMENTS, BOSS_DEFEAT_RECORD, MAX_LEDGER_ENTRIES,
  validateAchievement, validateCatalog, getAchievement, listAchievements, receiptIdFor,
  createInitialState, validateState, validateEvidence,
  planProgress, planClaim, planClaimAll, planEquipTitle, activeTitleBuff,
} from '../src/rpg/act1_achievement_titles_v48.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
const ev = (counters = {}, records = []) => ({ counters, records });
const fullEv = () => ev({
  kills: 100, elite_kills: 10, zones_discovered: 6, hidden_keys_found: 3,
  dungeon_floors_cleared: 5, traps_disarmed: 10, silver_earned: 1000,
  items_crafted: 10, trades_completed: 20, npcs_met: 12, blessings_received: 5, boss_defeats: 1,
}, [BOSS_DEFEAT_RECORD]);

// 카탈로그
check('levels', VERIFICATION_LEVELS.integration === 'not-verified');
check('catalog 15', validateCatalog().ok && validateCatalog().count === 15);
check('catalog titles 15', validateCatalog().titles === 15);
check('categories 3 each', ['combat', 'explore', 'dungeon', 'economy', 'story']
  .every((c) => listAchievements(c).length === 3));
check('bad category list', listAchievements('constructor').length === 0);
check('get boss', getAchievement('azgorath_slayer').requiresRecord === BOSS_DEFEAT_RECORD);
check('get unknown', getAchievement('constructor') === null);
check('receipt key', receiptIdFor('first_blood') === 'act1_achievement:first_blood');
check('receipt unknown', receiptIdFor('nope') === null);
const clone = (a) => JSON.parse(JSON.stringify(a));
check('valid achievement', validateAchievement(clone(ACT1_ACHIEVEMENTS[0])).ok);
check('tampered silver', !validateAchievement({ ...clone(ACT1_ACHIEVEMENTS[0]), silver: 99999 }).ok);
check('tampered buff', !validateAchievement((() => { const a = clone(ACT1_ACHIEVEMENTS[0]); a.title.pct = 99; return a; })()).ok);
check('numeric name', !validateAchievement({ ...clone(ACT1_ACHIEVEMENTS[0]), nameKo: 123 }).ok);
check('english name', !validateAchievement({ ...clone(ACT1_ACHIEVEMENTS[0]), nameKo: 'First' }).ok);
check('prototype metric', !validateAchievement({ ...clone(ACT1_ACHIEVEMENTS[0]), metric: 'constructor' }).ok);
check('huge target', !validateAchievement({ ...clone(ACT1_ACHIEVEMENTS[0]), target: 1e250 }).ok);
check('extra key', !validateAchievement({ ...clone(ACT1_ACHIEVEMENTS[0]), hack: 1 }).ok);
check('catalog duplicate', !validateCatalog([...ACT1_ACHIEVEMENTS.slice(0, 14), ACT1_ACHIEVEMENTS[0]]).ok);
check('catalog short', !validateCatalog(ACT1_ACHIEVEMENTS.slice(0, 14)).ok);

// 증거 검증
check('evidence ok', validateEvidence(fullEv()).ok);
check('evidence unknown metric', !validateEvidence(ev({ constructor: 1 })).ok);
check('evidence counter over cap', !validateEvidence(ev({ zones_discovered: 7 })).ok);
check('evidence huge counter', !validateEvidence(ev({ kills: Number.MAX_VALUE })).ok);
check('evidence fraction', !validateEvidence(ev({ kills: 1.5 })).ok);
check('evidence dup record', !validateEvidence(ev({}, ['a_record', 'a_record'])).ok);
check('evidence extra key', !validateEvidence({ ...ev(), hack: 1 }).ok);

// 진행도·수령
const s0 = createInitialState();
check('initial state', validateState(s0).ok);
const prog0 = planProgress(s0, ev({ kills: 1 }));
check('progress claimable 1', prog0.ok && prog0.claimableCount === 1);
check('progress ratio cap', planProgress(s0, ev({ kills: 500 })).rows[0].current === 1);
const c1 = planClaim(s0, { achievementId: 'first_blood' }, ev({ kills: 1 }));
check('claim first', c1.ok && !c1.duplicate && c1.silver === 50 && c1.points === 10);
check('claim atomic keys', c1.atomicSave.receiptId === 'act1_achievement:first_blood');
check('claim state valid', validateState(c1.state).ok);
const dup = planClaim(c1.state, { achievementId: 'first_blood' }, ev({ kills: 1 }));
check('claim duplicate 0', dup.ok && dup.duplicate && dup.silver === 0 && dup.points === 0);
check('claim locked', !planClaim(s0, { achievementId: 'wasteland_hunter' }, ev({ kills: 99 })).ok);
check('claim external receipt rejected', !planClaim(s0, { achievementId: 'first_blood', receiptId: 'x' }, ev({ kills: 1 })).ok);
check('claim unknown', !planClaim(s0, { achievementId: '__proto__' }, fullEv()).ok);

// 보스: 카운터만으로는 해금 불가, 정본 기록 필요
check('boss counter only locked', planClaim(s0, { achievementId: 'azgorath_slayer' }, ev({ boss_defeats: 1 })).reason === 'achievement-record-missing');
check('boss alias record rejected', !planClaim(s0, { achievementId: 'azgorath_slayer' }, ev({ boss_defeats: 1 }, ['boss_defeat:azgorath'])).ok);
const boss = planClaim(s0, { achievementId: 'azgorath_slayer' }, ev({ boss_defeats: 1 }, [BOSS_DEFEAT_RECORD]));
check('boss claim with record', boss.ok && boss.silver === 1500 && boss.titleId === 'title_azgorath_slayer');
check('boss duplicate after reconnect', planClaim(JSON.parse(JSON.stringify(boss.state)),
  { achievementId: 'azgorath_slayer' }, ev({ boss_defeats: 1 }, [BOSS_DEFEAT_RECORD])).duplicate);

// 일괄 수령
const all = planClaimAll(s0, fullEv());
check('claim all 15', all.ok && all.claimedNow.length === 15);
check('claim all totals', all.silver === ACT1_ACHIEVEMENTS.reduce((n, a) => n + a.silver, 0)
  && all.points === ACT1_ACHIEVEMENTS.reduce((n, a) => n + a.points, 0));
check('claim all again 0', planClaimAll(all.state, fullEv()).claimedNow.length === 0);
check('progress after all', planProgress(all.state, fullEv()).claimedCount === 15);

// 칭호 장착·버프
check('equip not owned', !planEquipTitle(s0, { titleId: 'title_azgorath_slayer' }).ok);
check('equip unknown', !planEquipTitle(all.state, { titleId: 'constructor' }).ok);
const eq = planEquipTitle(all.state, { titleId: 'title_azgorath_slayer' });
check('equip boss title', eq.ok && eq.buff.stat === 'atk_pct' && eq.buff.pct === 5);
check('active buff', activeTitleBuff(eq.state).buff.pct === 5);
const uneq = planEquipTitle(eq.state, { titleId: null });
check('unequip', uneq.ok && activeTitleBuff(uneq.state).buff === null);
check('forged equipped state', !validateState({ ...s0, equippedTitleId: 'title_azgorath_slayer' }).ok);

// 위조 상태
check('claimed without receipt', !validateState({ ...s0, claimedIds: ['first_blood'], silver: 50, points: 10 }).ok);
check('receipt without claim', !validateState({ ...s0, receipts: ['act1_achievement:first_blood'] }).ok);
check('reward shortfall', !validateState({ ...c1.state, silver: 0 }).ok);
check('dup claimed', !validateState({ ...c1.state, claimedIds: ['first_blood', 'first_blood'] }).ok);
check('other ledger allowed', validateState({ ...c1.state, receipts: [...c1.state.receipts, 'act3_snow_clear:stage_1'] }).ok);

// 장부 용량 선검사: 1000건 상태에서 성공 반환 금지
const fullLedger = {
  ...s0,
  receipts: Array.from({ length: MAX_LEDGER_ENTRIES }, (_, i) => `other_system:${i}`),
};
check('ledger full claim rejected', planClaim(fullLedger, { achievementId: 'first_blood' }, ev({ kills: 1 })).reason === 'ledger-full');
const almostFull = { ...s0, receipts: fullLedger.receipts.slice(0, MAX_LEDGER_ENTRIES - 1) };
check('ledger boundary claim ok', planClaim(almostFull, { achievementId: 'first_blood' }, ev({ kills: 1 })).ok);
check('silver overflow rejected', !planClaim({ ...s0, silver: Number.MAX_SAFE_INTEGER },
  { achievementId: 'first_blood' }, ev({ kills: 1 })).ok);

// getter 미실행·sparse
let getterCalls = 0;
const evil = { achievementId: 'first_blood' };
Object.defineProperty(evil, 'hack', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('getter request rejected', !planClaim(s0, evil, ev({ kills: 1 })).ok && getterCalls === 0);
const evilEv = { counters: {}, records: [] };
Object.defineProperty(evilEv.counters, 'kills', { enumerable: true, get() { getterCalls++; return 1; } });
check('getter counter rejected', !validateEvidence(evilEv).ok && getterCalls === 0);
const sparse = { ...s0, receipts: new Array(3) };
check('sparse receipts rejected', !validateState(sparse).ok);
const sparseCatalog = [...ACT1_ACHIEVEMENTS]; delete sparseCatalog[2];
check('sparse catalog rejected', !validateCatalog(sparseCatalog).ok);

console.log(`EEE8 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
