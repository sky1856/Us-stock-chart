// RR1 QA — node medieval-guild/qa/test_act1_long_quests_v44.js
import { ACT1_LONG_CHAIN, ACT1_COMPLETION, MAIN_ACT1_BOSS_ID, validateChain, getStage, availableStages }
  from '../src/rpg/act1_long_quests_v44.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = () => JSON.parse(JSON.stringify(ACT1_LONG_CHAIN));
const bad = (name, mutate) => { const c = clone(); mutate(c); t(name, validateChain(c).ok === false); };

t('기본 체인 통과', validateChain(ACT1_LONG_CHAIN).ok === true);
t('8단계', ACT1_LONG_CHAIN.stages.length === 8);
t('getStage', getStage(ACT1_LONG_CHAIN, 'q5_blood_wasteland')?.stage === 5);
t('getStage 미등록 null', getStage(ACT1_LONG_CHAIN, 'constructor') === null);
t('available 처음', JSON.stringify(availableStages(ACT1_LONG_CHAIN, [])) === '["q1_board_notice"]');
t('available 2단계', JSON.stringify(availableStages(ACT1_LONG_CHAIN, ['q1_board_notice'])) === '["q2_bran_letter"]');
t('available 위조 완료 거부', availableStages(ACT1_LONG_CHAIN, ['q8_warlord_finale']).length === 0);
t('available 중복 거부', availableStages(ACT1_LONG_CHAIN, ['q1_board_notice', 'q1_board_notice']).length === 0);
t('available 미등록 거부', availableStages(ACT1_LONG_CHAIN, ['nope']).length === 0);
t('available 비배열 거부', availableStages(ACT1_LONG_CHAIN, 'q1').length === 0);

bad('빈 단계', (c) => { c.stages = []; });
bad('5단계 부족', (c) => { c.stages = c.stages.slice(0, 5); });
bad('중복 id', (c) => { c.stages[1].id = c.stages[0].id; });
bad('stage 비연속', (c) => { c.stages[2].stage = 9; });
bad('숫자 제목', (c) => { c.stages[0].title = 123; });
bad('미등록 구역', (c) => { c.stages[0].zone = 'moon'; });
bad('구역 역행', (c) => { c.stages[7].zone = 'arden_castle'; });
bad('미등록 giver', (c) => { c.stages[0].giver = 'constructor'; });
bad('레벨 역행', (c) => { c.stages[7].minLevel = 1; });
bad('레벨 거대', (c) => { c.stages[0].minLevel = 1e250; });
bad('목표 빈 배열', (c) => { c.stages[0].objectives = []; });
bad('미등록 목표 유형 fly', (c) => { c.stages[0].objectives[0].type = 'fly'; });
bad('목표 유형 constructor', (c) => { c.stages[0].objectives[0].type = 'constructor'; });
bad('talk 대상 아이템 불일치', (c) => { c.stages[0].objectives[0].target = 'hell_ember'; });
bad('defeat 대상 NPC 불일치', (c) => { c.stages[4].objectives[1].target = 'bran'; });
bad('collect 미등록 아이템', (c) => { c.stages[4].objectives[2].target = 'unknown_item'; });
bad('reach 미등록 구역', (c) => { c.stages[4].objectives[0].target = 'act2_harbor'; });
bad('수량 0', (c) => { c.stages[4].objectives[1].quantity = 0; });
bad('수량 거대', (c) => { c.stages[4].objectives[1].quantity = Number.MAX_VALUE; });
bad('수량 소수', (c) => { c.stages[4].objectives[1].quantity = 1.5; });
bad('talk 수량 2', (c) => { c.stages[0].objectives[0].quantity = 2; });
bad('목표 중복', (c) => { c.stages[1].objectives[1] = { ...c.stages[1].objectives[0] }; });
bad('보상 거대', (c) => { c.stages[0].reward.silver = 1e250; });
bad('보상 음수', (c) => { c.stages[0].reward.xp = -1; });
bad('보상 빈값', (c) => { c.stages[0].reward = { silver: 0, xp: 0 }; });
bad('선행 미등록', (c) => { c.stages[1].requires = ['ghost_quest']; });
bad('선행 자기참조', (c) => { c.stages[1].requires = ['q2_bran_letter']; });
bad('선행 순환', (c) => { c.stages[0].requires = ['q2_bran_letter']; });
bad('선행 누락', (c) => { c.stages[3].requires = []; });
bad('선행 중복', (c) => { c.stages[1].requires = ['q1_board_notice', 'q1_board_notice']; });
bad('NPC 사연 누락', (c) => { c.stages[3].giver = 'bran'; c.stages[7].objectives[1].target = 'bran'; });
bad('act 위조', (c) => { c.act = 2; });
// 닷 7885809340: QQ3 출항과 같은 본편 보스 ID/완료 기록 공유
t('본편 1막 보스 blood_lord', MAIN_ACT1_BOSS_ID === 'blood_lord');
t('최종 목표 blood_lord 1회', ACT1_LONG_CHAIN.stages[7].objectives[0].target === 'blood_lord'
  && ACT1_LONG_CHAIN.stages[7].objectives[0].quantity === 1);
t('공유 완료 기록', ACT1_COMPLETION.bossDefeatRecord === 'boss_defeat:blood_lord'
  && ACT1_LONG_CHAIN.completion.sharedWith === 'act1_to_act2_bridge_v44:defeat_act1_boss');
bad('가설 보스 arden_gate_warlord 거부', (c) => { c.stages[7].objectives[0].target = 'arden_gate_warlord'; });
bad('최종 보스 수량 2 거부', (c) => { c.stages[7].objectives[0].quantity = 2; });
bad('완료 기록 위조 거부', (c) => { c.completion.bossId = 'arden_gate_warlord'; });
bad('완료 기록 누락 거부', (c) => { delete c.completion; });
bad('공유 대상 위조 거부', (c) => { c.completion.sharedWith = 'elsewhere'; });

// sparse / 던지는 getter / null
{ const c = clone(); c.stages[1] = undefined; delete c.stages[1];
  t('sparse stages 거부', validateChain(c).ok === false); }
{ const c = clone(); const evil = {};
  Object.defineProperty(evil, 'id', { get() { throw new Error('boom'); } });
  c.stages[0] = evil; t('던지는 getter 거부(예외 없음)', validateChain(c).ok === false); }
t('null 거부', validateChain(null).ok === false);
t('배열 거부', validateChain([]).ok === false);
t('문자열 거부', validateChain('chain').ok === false);

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
