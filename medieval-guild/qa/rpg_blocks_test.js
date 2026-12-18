// 블록 3~7 통합 반례 테스트 — node qa/rpg_blocks_test.js
import {HERO_CLASSES,castSkill,tickCooldowns,classStats} from '../src/rpg/hero_classes.js';
import {BOSSES,applyBossDamage,createBossState,legendaryDrop,phaseFor} from '../src/rpg/boss_raids.js';
import {craft,enhance} from '../src/rpg/alchemy_craft.js';
import {LEGENDARY_ITEMS,rollAffixes,setCounts,socketGem,extractGem,totalStats} from '../src/rpg/items_legendary.js';
import {claimGoblinReward,openChest,shrineEffect,SHRINES} from '../src/rpg/world_events.js';
import {ACHIEVEMENTS,evaluateAchievements,achievementBonus,combinedBonus} from '../src/rpg/achievements.js';
import {riftScaling,recordRiftClear,clampRiftLevel} from '../src/rpg/endgame_abyss.js';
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
// world: 보상 1회·시간 경계
const g1=claimGoblinReward({elapsedSec:45,rng:createRng(1),claimedIds:[]});check('고블린 경계 시간 성공',g1.ok&&g1.silver>0);
check('고블린 보상 1회',claimGoblinReward({elapsedSec:1,rng:createRng(1),claimedIds:g1.claimedIds}).ok===false);
check('고블린 시간 초과 도주',claimGoblinReward({elapsedSec:46,rng:createRng(1)}).reason==='escaped');
const c1=openChest({rng:createRng(2),claimedIds:[]});check('궤짝 1회',c1.ok&&openChest({rng:createRng(2),claimedIds:c1.claimedIds}).ok===false);
check('성소 4종·만료',SHRINES.length===4&&shrineEffect('berserker',999).active===false);
// achievements: 30종, 중복 보너스 방지
check('업적 30종 이상',ACHIEVEMENTS.length>=30);
const ev=evaluateAchievements({kills:1000},[]);check('업적 달성',ev.newly.includes('kill_100')&&ev.newly.includes('kill_1000'));
check('업적 재평가 중복 없음',evaluateAchievements({kills:1000},ev.unlockedIds).newly.length===0);
check('보너스 중복 합산 방지',achievementBonus(['kill_100','kill_100']).atk===2);
check('합산 상한',combinedBonus({dropPct:0.9},['legend_15']).dropPct===0.5);
// endgame: 잠금·경계·중복 보상
check('균열 잠금',riftScaling(1,{}).locked===true);
check('균열 1/20 경계',clampRiftLevel(0)===1&&clampRiftLevel(99)===20&&riftScaling(20,{azgorasCleared:true}).level===20);
const rc=recordRiftClear({azgorasCleared:true,claimedLevels:[]},5,createRng(3));
check('균열 보상 지급',rc.ok&&rc.reward.silver>0);
check('균열 보상 중복 차단',recordRiftClear(rc.progress,5,createRng(3)).reward.silver===0);
console.log(`rpg_blocks_test: ${pass} pass, ${fail} fail`);
if(fail)process.exit(1);
