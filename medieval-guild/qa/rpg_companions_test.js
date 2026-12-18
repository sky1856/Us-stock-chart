// companions.js + chronicle.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_companions_test.js
import {
  NAMED_COMPANIONS, MERCENARIES, getCompanion, listCompanions,
  companionStatsAtLevel, affinityTier, applyAffinity, affinityDeltaForEvent,
  canJoin, partyPower, chooseAiAction, validateCompanionData,
} from '../src/rpg/companions.js';
import {
  ACTS, ENDINGS, getAct, actUnlocked, personalStoryUnlocked,
  availableEndings, resolveEnding, chronicleEntry, validateChronicleData,
} from '../src/rpg/chronicle.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}

// 데이터 무결성
check('companion data valid', validateCompanionData().length === 0);
check('chronicle data valid', validateChronicleData().length === 0);
check('named 3', NAMED_COMPANIONS.length === 3);
check('mercenaries 4-5', MERCENARIES.length >= 4 && MERCENARIES.length <= 5);
check('named names', ['카엘라', '세라', '발렌'].every((n) => NAMED_COMPANIONS.some((c) => c.name === n)));
check('merc roles', ['화염술사', '성녀', '창병', '명사수'].every((n) => MERCENARIES.some((c) => c.name === n)));
check('acts 3', ACTS.length === 3);
check('getCompanion unknown null', getCompanion('nope') === null);
check('listCompanions kind', listCompanions('named').length === 3 && listCompanions().length === 8);

// 스탯 성장
const k1 = companionStatsAtLevel('kaela', 1);
const k10 = companionStatsAtLevel('kaela', 10);
check('level1 = base', k1.hp === 120 && k1.atk === 18);
check('level growth', k10.hp > k1.hp && k10.atk > k1.atk);
check('level clamp high', companionStatsAtLevel('kaela', 999).level === 30);
check('level clamp low', companionStatsAtLevel('kaela', 0).level === 1);
check('stats unknown null', companionStatsAtLevel('nope', 5) === null);

// 호감도
check('affinity tiers', affinityTier(0) === 'stranger' && affinityTier(20) === 'friendly'
  && affinityTier(50) === 'trusted' && affinityTier(80) === 'bonded');
check('applyAffinity clamp max', applyAffinity(95, 20, 'kaela') === 100);
check('applyAffinity clamp min', applyAffinity(5, -20, 'kaela') === 0);
check('affinity like +', affinityDeltaForEvent('kaela', 'combat_win', 5) === 5);
check('affinity dislike -', affinityDeltaForEvent('kaela', 'bribe', 5) === -5);
check('affinity neutral 0', affinityDeltaForEvent('kaela', 'trade', 5) === 0);
check('affinity mercenary 0', affinityDeltaForEvent('lancer', 'combat_win', 5) === 0);

// 합류/고용 판정 (반례 포함)
check('merc hire ok', canJoin('lancer', { gold: 100, partySize: 1 }).ok === true);
check('merc hire gold 부족', canJoin('lancer', { gold: 10, partySize: 1 }).reason === 'not_enough_gold');
check('party full 차단', canJoin('lancer', { gold: 999, partySize: 5 }).reason === 'party_full');
check('named 미만남 차단', canJoin('kaela', { partySize: 1, flags: {} }).reason === 'not_met');
check('named 합류 ok', canJoin('kaela', { partySize: 1, flags: { act1_tavern_met: true } }).ok === true);
check('named 호감도 부족', canJoin('valen', { partySize: 1, flags: { act2_chapel_met: true }, affinityById: { valen: 5 } }).reason === 'affinity_low');
check('unknown 차단', canJoin('nope', {}).ok === false);

// 파티 전투력
check('partyPower empty 0', partyPower([]) === 0);
check('partyPower grows', partyPower([{ id: 'kaela', level: 10 }]) > partyPower([{ id: 'kaela', level: 1 }]));
check('partyPower unknown ignored', partyPower([{ id: 'nope', level: 5 }]) === 0);

// AI 행동 (결정론 rng)
const seq = [0.1, 0.9];
let i = 0;
const rng = () => seq[i++ % seq.length];
const a1 = chooseAiAction('kaela', { mp: 30, hpRatio: 1 }, () => 0);
check('ai action valid skill', !!a1 && typeof a1.skillId === 'string');
check('ai no mp -> basic', chooseAiAction('kaela', { mp: 0 }, rng).skillId === 'basic_attack');
check('ai cooldown 제외', chooseAiAction('kaela', { mp: 30, cooldowns: { kaela_ash_slash: 1, kaela_ember_step: 1, kaela_final_ember: 1 } }, rng).skillId === 'basic_attack');
check('ai deterministic', chooseAiAction('sera', { mp: 70, hpRatio: 0.3 }, () => 0.5).skillId
  === chooseAiAction('sera', { mp: 70, hpRatio: 0.3 }, () => 0.5).skillId);
check('ai unknown null', chooseAiAction('nope', {}, rng) === null);

// 닷 반례 회귀: 엔진 {next()} 형식 RNG도 함수형과 동일하게 추첨 1회.
// Kaela mp 100, 0.99 -> kaela_final_ember (기존엔 추첨 0회로 kaela_ash_slash).
let objDraws = 0;
const engineRng = { next() { objDraws += 1; return 0.99; } };
check('ai engine rng counterexample', chooseAiAction('kaela', { mp: 100 }, engineRng).skillId === 'kaela_final_ember');
check('ai engine rng draws once', objDraws === 1);
check('ai rng forms agree', [0, 0.25, 0.5, 0.75, 0.99].every((v) =>
  chooseAiAction('kaela', { mp: 100 }, () => v).skillId
  === chooseAiAction('kaela', { mp: 100 }, { next: () => v }).skillId));
check('ai invalid rng fallback 0', chooseAiAction('kaela', { mp: 100 }, {}).skillId
  === chooseAiAction('kaela', { mp: 100 }, () => 0).skillId
  && chooseAiAction('kaela', { mp: 100 }, { next: () => NaN }).skillId
  === chooseAiAction('kaela', { mp: 100 }, () => 0).skillId);

// 서사 해금
check('act1 always', actUnlocked(1, {}) === true);
check('act2 locked', actUnlocked(2, {}) === false);
check('act2 unlocked', actUnlocked(2, { flags: { act1_first_dungeon: true } }) === true);
check('act3 chain', actUnlocked(3, { flags: { act1_first_dungeon: true } }) === false
  && actUnlocked(3, { flags: { act2_portal_open: true } }) === true);
check('getAct unknown null', getAct(9) === null);
check('personal story locked', personalStoryUnlocked('kaela_ashen_oath', { affinityById: { kaela: 10 } }) === false);
check('personal story unlocked', personalStoryUnlocked('kaela_ashen_oath', { affinityById: { kaela: 50 } }) === true);

// 엔딩 판정 (반례/우선순위)
check('ending default cursed', resolveEnding({ debt: 3000 }).id === 'cursed_ledger');
check('ending debt free', resolveEnding({ debt: 0 }).id === 'debt_free_merchant');
check('ending bonded priority', resolveEnding({
  debt: 0, bossDefeated: { azgoras: true }, affinityById: { kaela: 80, sera: 90 },
}).id === 'bonded_legend');
check('ending abyss priority first', resolveEnding({
  debt: 0, dread: 70, flags: { accepted_abyss_deal: true },
  bossDefeated: { azgoras: true }, affinityById: { kaela: 80, sera: 90 },
}).id === 'abyss_merchant');
check('ending guild master', resolveEnding({ debt: 500, trust: 85 }).id === 'guild_master');
check('available endings includes default', availableEndings({ debt: 3000 }).includes('cursed_ledger'));
check('endings unique priority', new Set(ENDINGS.map((e) => e.priority)).size === ENDINGS.length);
check('chronicleEntry boss', chronicleEntry('azgoras').kind === 'boss');
check('chronicleEntry unknown null', chronicleEntry('nope') === null);

console.log(`rpg_companions_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
