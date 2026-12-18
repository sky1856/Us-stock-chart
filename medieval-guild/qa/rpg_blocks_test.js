// 블록 3~7 통합 반례 테스트 — node qa/rpg_blocks_test.js
import {HERO_CLASSES,castSkill,tickCooldowns,classStats} from '../src/rpg/hero_classes.js';
import {BOSSES,applyBossDamage,createBossState,legendaryDrop,phaseFor} from '../src/rpg/boss_raids.js';
import {craft,enhance} from '../src/rpg/alchemy_craft.js';
import {LEGENDARY_ITEMS,rollAffixes,setCounts,socketGem,extractGem,totalStats} from '../src/rpg/items_legendary.js';
import {createGoblinEncounter,applyGoblinDamage,createCursedChest,openCursedChest,applyShrine,tickShrineEffects,SHRINES,makeEventId,settleWorldEventReward,validateWorldEventSave} from '../src/rpg/world_events.js'; // #82 API 단일화
import {ACHIEVEMENTS,evaluateAchievements,achievementBonus,combinedBonus} from '../src/rpg/achievements.js';
import {riftScaling,recordRiftClear,clampRiftLevel,nextRiftLevel} from '../src/rpg/endgame_abyss.js';
import {createRng} from '../src/rng.js';
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL',n);}};
// hero: 마나/쿨다운 차단 무변경
check('클래스 3종·스킬 4종',HERO_CLASSES.length===3&&HERO_CLASSES.every(c=>c.skills.length===4));
const st={classId:'ash_knight',level:10,mp:5,cooldowns:{}};
const blocked=castSkill(st,'knight_charge');check('마나 부족 차단 무변경',!blocked.ok&&blocked.state===st);
const st2={classId:'ash_knight',level:10,mp:60,cooldowns:{knight_charge:3}};
check('쿨다운 차단 무변경',castSkill(st2,'knight_charge').state===st2);
const casted=castSkill({...st2,cooldowns:{}},'knight_charge',{rng:()=>0.99});
check('시전 마나/쿨다운 반영',casted.ok&&casted.state.mp===38&&casted.state.cooldowns.knight_charge===10);
check('쿨다운 틱',tickCooldowns(casted.state,10).cooldowns.knight_charge===0);
check('레벨 스탯 성장',classStats('flame_mage',20).atk>classStats('flame_mage',1).atk);
// boss: 페이즈 다중 넘김, 전설 첫/반복
check('보스 3종',BOSSES.length===3);
const hit=applyBossDamage(createBossState('malaka'),99999);
check('큰 피해 패배',hit.defeated&&hit.state.hp===0);
const hit2=applyBossDamage(createBossState('azgoras'),12800*0.9);
check('페이즈 다중 넘김 기록',JSON.stringify(hit2.crossedPhases)==='[2,3,4]');
check('광폭화 시간',phaseFor('malaka',0.9,999)===4);
check('전설 첫 클리어 확정',legendaryDrop('malaka',{firstClear:true}).granted===true);
check('전설 반복 실패 가능',legendaryDrop('malaka',{firstClear:false,rng:()=>0.99}).granted===false);
check('전설 반복 성공 가능',legendaryDrop('malaka',{firstClear:false,rng:{next:()=>0.01}}).granted===true);
// alchemy: 재료 부족 무변경
const inv={herb:1};check('재료 부족 무변경',craft(inv,'hp_potion').inventory===inv);
check('제작 성공 차감',craft({herb:2,crystal:1},'hp_potion').inventory.herb===0);
const inv2={iron_scrap:0};check('강화 재료 부족 무변경',enhance(inv2,999,0,()=>0).inventory===inv2);
// items: 24종+, 시드 재현, 세트 중복, 보석 무증가, 상한
check('아이템 24종 이상',LEGENDARY_ITEMS.length>=24);
check('같은 시드 옵션 재현',JSON.stringify(rollAffixes('rare',createRng(42)))===JSON.stringify(rollAffixes('rare',createRng(42))));
const piece={id:'set_knight_helm',setId:'ash_knight_set',instanceId:'a'};
check('세트 중복 참조 1개',setCounts([piece,piece,{...piece}]).ash_knight_set===1);
let item={id:'x',sockets:1,gems:[]};const s1=socketGem(item,'ruby');check('보석 장착',s1.ok&&s1.item.gems.length===1);
check('소켓 초과 차단 무변경',socketGem(s1.item,'ruby').item===s1.item);
const ex=extractGem(s1.item,0);check('보석 추출 회수',ex.ok&&ex.gemId==='ruby'&&ex.item.gems.length===0);
const capped=totalStats([{id:'a',instanceId:'1',affixes:[{key:'cooldownReduction',value:0.9},{key:'lifeSteal',value:0.9}],gems:['sapphire','diamond']}]);
check('쿨감/흡혈 상한',capped.cooldownReduction===0.4&&capped.lifeSteal===0.12);
// world (#82 API 단일화): 보상 1회·제한 턴 경계·보상+수령 상태 함께 저장
const goblinId=makeEventId('save1',1,'goblin');
const gKill=applyGoblinDamage(createGoblinEncounter({eventId:goblinId,turnLimit:3}),99999,{rng:createRng(1)});
check('고블린 처치 보상',gKill.defeated&&gKill.reward.silver>0&&gKill.state.rewardClaimed);
check('고블린 보상 1회',applyGoblinDamage(gKill.state,99999).reason==='already_claimed');
const gLate=applyGoblinDamage({...createGoblinEncounter({turnLimit:3}),turn:4},99999);
check('고블린 제한 턴 초과 도주',gLate.reason==='escaped'&&gLate.reward===null);
const chestId=makeEventId('save1',2,'cursed_chest');
const c1=openCursedChest(createCursedChest({eventId:chestId}),createRng(2));
check('궤짝 1회',c1.ok&&openCursedChest(c1.state,createRng(2)).ok===false);
check('성소 4종·만료',SHRINES.length===4&&tickShrineEffects(applyShrine([],'berserker').effects).length===1);
// 보상 정산: 은화와 claimedEventIds를 한 번에 저장, 재로딩 후 재 정산 차단
const save0={silver:0,claimedEventIds:[]};
const settled=settleWorldEventReward(save0,goblinId,gKill.reward);
check('보상+수령 상태 동시 정산',settled.ok&&settled.save.silver===gKill.reward.silver&&settled.save.claimedEventIds.includes(goblinId));
const reloadedSave=JSON.parse(JSON.stringify(settled.save));
check('재로딩 후 재 정산 차단',validateWorldEventSave(reloadedSave).ok&&settleWorldEventReward(reloadedSave,goblinId,gKill.reward).save===reloadedSave);
check('eventId 없는 정산 거부',settleWorldEventReward(reloadedSave,'',{silver:10}).save===reloadedSave);
// 닷 정정 7835072450: 소수 잔액 0/내림 취급 금지 (#96·#108 기준)
const fracSave={silver:287.20896,claimedEventIds:[]};
const fracSettled=settleWorldEventReward(fracSave,'frac_1',{silver:18});
check('소수 잔액 287.20896+18=305.20896',fracSettled.ok&&fracSettled.save.silver===305.20896&&fracSettled.silverGranted===18&&fracSettled.save.claimedEventIds.includes('frac_1')&&fracSave.silver===287.20896&&validateWorldEventSave(fracSettled.save).ok);
const fracZero=settleWorldEventReward(fracSave,'frac_zero',{silver:0});
check('소수 잔액 보상 0 보존',fracZero.ok&&fracZero.save.silver===287.20896&&fracZero.silverGranted===0);
const fracReward=settleWorldEventReward(fracSave,'frac_reward',{silver:1.5});
check('소수 보상 287.20896+1.5=288.70896',fracReward.ok&&fracReward.save.silver===288.70896&&fracReward.silverGranted===1.5);
const fracReloaded=JSON.parse(JSON.stringify(fracSettled.save));
const fracReplay=settleWorldEventReward(fracReloaded,'frac_1',{silver:18});
check('소수 잔액 재로딩 재 정산 멱등',!fracReplay.ok&&fracReplay.reason==='already_claimed'&&fracReplay.silverGranted===0&&fracReplay.save===fracReloaded&&fracReloaded.silver===305.20896);
for(const bad of [-1,NaN,Infinity,-Infinity,'287.20896',null,undefined]){
 const badSave={silver:bad,claimedEventIds:[]};
 const rejected=settleWorldEventReward(badSave,'frac_bad',{silver:18});
 check(`오염 잔액 거부 무변경 ${String(bad)}`,!rejected.ok&&rejected.reason==='invalid_silver'&&rejected.silverGranted===0&&rejected.save===badSave&&badSave.claimedEventIds.length===0&&!validateWorldEventSave(badSave).ok);
}
check('음수/NaN/Infinity/문자열 보상 거부',settleWorldEventReward(fracSave,'frac_bad_reward',{silver:-5}).reason==='invalid_reward'&&settleWorldEventReward(fracSave,'frac_bad_reward',{silver:NaN}).save===fracSave&&settleWorldEventReward(fracSave,'frac_bad_reward',{silver:Infinity}).save===fracSave&&settleWorldEventReward(fracSave,'frac_bad_reward',{silver:'18'}).save===fracSave);
// achievements: 30종, 중복 보너스 방지
check('업적 30종 이상',ACHIEVEMENTS.length>=30);
const ev=evaluateAchievements({kills:1000},[]);check('업적 달성',ev.newly.includes('kill_100')&&ev.newly.includes('kill_1000'));
check('업적 재평가 중복 없음',evaluateAchievements({kills:1000},ev.unlockedIds).newly.length===0);
check('보너스 중복 합산 방지',achievementBonus(['kill_100','kill_100']).atk===2);
check('합산 상한',combinedBonus({dropPct:0.9},['legend_15']).dropPct===0.5);
// endgame: 잠금·경계·중복 보상·순차 해금(nextRiftLevel 초과 기록/보상 차단)
check('균열 잠금',riftScaling(1,{}).locked===true&&nextRiftLevel({})===null);
check('균열 1/20 경계',clampRiftLevel(0)===1&&clampRiftLevel(99)===20&&riftScaling(20,{azgorasCleared:true}).level===20);
const lockedP={claimedLevels:[]};const lockedRc=recordRiftClear(lockedP,1,createRng(3));
check('균열 잠금 기록 무변경',!lockedRc.ok&&lockedRc.progress===lockedP&&lockedRc.reward===null);
// 닷 반례: 아즈고라스 처치 직후 next=1인데 20단계 기록 시 20단계+1350은화가 나가면 안 됨
let rngCalls=0;const countingRng=()=>{rngCalls++;return 0.5;};
const fresh={azgorasCleared:true,claimedLevels:[]};
check('처치 직후 다음 단계 1',nextRiftLevel(fresh)===1);
const skip20=recordRiftClear(fresh,20,countingRng);
check('20단계 건너뛰기 차단 무변경',!skip20.ok&&skip20.reason==='rift_level_locked'&&skip20.progress===fresh
 &&skip20.reward===null&&skip20.nextRiftLevel===1&&fresh.claimedLevels.length===0&&rngCalls===0);
check('다음+1 단계 차단',!recordRiftClear(fresh,2,countingRng).ok&&recordRiftClear(fresh,99,countingRng).progress===fresh&&rngCalls===0);
const rc1=recordRiftClear(fresh,1,createRng(3));
check('1단계 기록·보상',rc1.ok&&!rc1.alreadyClaimed&&rc1.progress.bestRift===1&&rc1.reward.silver>0&&nextRiftLevel(rc1.progress)===2);
check('1단계 후 3단계 차단',!recordRiftClear(rc1.progress,3,countingRng).ok&&rngCalls===0);
const dup1=recordRiftClear(rc1.progress,1,countingRng);
check('클리어 단계 재기록 보상 0 무변경',dup1.alreadyClaimed&&dup1.progress===rc1.progress&&dup1.reward.silver===0&&rngCalls===0);
const rc=recordRiftClear({azgorasCleared:true,bestRift:4,claimedLevels:[1,2,3,4]},5,createRng(3));
check('균열 보상 지급',rc.ok&&rc.reward.silver>0&&rc.progress.bestRift===5);
check('균열 보상 중복 차단',recordRiftClear(rc.progress,5,createRng(3)).reward.silver===0);
check('하위 단계 재기록 차단',recordRiftClear(rc.progress,3,countingRng).reward.silver===0&&rngCalls===0);
// bestRift만 있고 claimedLevels가 비어도 이미 클리어한 단계는 재지급 금지, 다음 단계만 허용
const bestOnly={azgorasCleared:true,bestRift:5,claimedLevels:[]};
check('bestRift 기준 중복 차단',recordRiftClear(bestOnly,5,countingRng).alreadyClaimed&&nextRiftLevel(bestOnly)===6&&rngCalls===0);
check('bestRift 다음 단계 허용',recordRiftClear(bestOnly,6,createRng(3)).ok);
// claimedLevels만 있어도 순차 해금 기준에 반영
const claimedOnly={azgorasCleared:true,claimedLevels:[1]};
check('claimedLevels 기준 순차 해금',nextRiftLevel(claimedOnly)===2&&!recordRiftClear(claimedOnly,3,countingRng).ok
 &&recordRiftClear(claimedOnly,1,countingRng).alreadyClaimed&&recordRiftClear(claimedOnly,2,createRng(3)).ok&&rngCalls===0);
// 경계: 19→20 허용, 20 완료 후 재기록(21 클램프 포함) 보상 0
const rc20=recordRiftClear({azgorasCleared:true,bestRift:19,claimedLevels:[19]},20,createRng(3));
check('19에서 20단계 허용',rc20.ok&&rc20.progress.bestRift===20&&nextRiftLevel(rc20.progress)===20);
check('20 완료 후 재기록 차단',recordRiftClear(rc20.progress,20,countingRng).reward.silver===0
 &&recordRiftClear(rc20.progress,21,countingRng).progress===rc20.progress&&rngCalls===0);
// 1→20 순차 완주: 매 단계 next와 일치할 때만 기록
let seq={azgorasCleared:true,claimedLevels:[]},seqOk=true;
for(let lv=1;lv<=20;lv++){if(nextRiftLevel(seq)!==lv)seqOk=false;const r=recordRiftClear(seq,lv,createRng(lv));if(!r.ok||r.reward.silver<=0)seqOk=false;seq=r.progress;}
check('1→20 순차 완주',seqOk&&seq.bestRift===20&&seq.claimedLevels.length===20);
console.log(`rpg_blocks_test: ${pass} pass, ${fail} fail`);
if(fail)process.exit(1);
