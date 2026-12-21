// FFF2 QA: act1_dialogue_choices_v48 순수 로직 검증 (로컬 node 실행)
import { NODES, SPEAKERS, BOSS_RECORD, validateCatalog, validateNode, validateSpeaker,
  getNode, listNodes, listSpeakers, receiptIdFor, planDialogue, planChoose, planReputationTier }
  from '../src/rpg/act1_dialogue_choices_v48.js';

let pass=0, fail=0;
const t=(name,cond)=>{ if(cond){pass++;} else {fail++; console.log('FAIL',name);} };
const clone=o=>JSON.parse(JSON.stringify(o));
const state=(over={})=>({level:16,reputation:50,silver:1000,xp:500,affinityBySpeaker:{},
  claimedReceiptIds:[],records:[BOSS_RECORD],...over});

t('catalog ok', validateCatalog().ok && validateCatalog().count===12 && validateCatalog().choiceCount===36);
t('speakers 15 (npc12+companion3)', SPEAKERS.length===15 && listSpeakers().filter(s=>s.kind==='companion').length===3);
t('listNodes 12', listNodes().length===12 && listNodes()[11].minLevel===16);
t('validateSpeaker canonical', validateSpeaker(SPEAKERS[0]).ok);
t('validateSpeaker forged name', !validateSpeaker({...SPEAKERS[0],nameKo:'위조'}).ok);
t('receiptIdFor', receiptIdFor('dlg_bram_forge')==='dialogue:dlg_bram_forge' && receiptIdFor('nope')===null);

const dlg=planDialogue({nodeId:'dlg_bram_forge',state:state({level:1,reputation:0,records:[]})});
t('planDialogue choices', dlg.ok && dlg.choices.length===3 && dlg.choices.every(c=>c.available) && dlg.speakerNameKo==='브람');
const fair=planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',state:state({level:1,reputation:0,silver:100,xp:0,records:[]})});
t('choose fair payout', fair.ok && !fair.duplicate && fair.silver===0 && fair.xp===10 && fair.nextReputation===3
  && fair.nextAffinity===4 && fair.nextNodeId==='dlg_mira_herbs' && fair.receiptId==='dialogue:dlg_bram_forge');
const haggle=planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_haggle',state:state({level:1,reputation:0,records:[]})});
t('branch skips node', haggle.ok && haggle.nextNodeId==='dlg_tomas_ledger' && haggle.silver===60 && haggle.nextReputation===-2);

const claimed=state({claimedReceiptIds:['dialogue:dlg_bram_forge','story:ch01_descent','act1_quest:x']});
const dup=planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_haggle',state:claimed});
t('duplicate different choice pays 0', dup.ok && dup.duplicate && dup.silver===0 && dup.xp===0 && dup.nextNodeId===null);
t('already-chosen dialogue', planDialogue({nodeId:'dlg_bram_forge',state:claimed}).reason==='already-chosen');
t('foreign receipts ignored', planChoose({nodeId:'dlg_mira_herbs',choiceId:'dlg_mira_gather',state:claimed}).ok);
t('forged own receipt rejected', planChoose({nodeId:'dlg_mira_herbs',choiceId:'dlg_mira_gather',
  state:state({claimedReceiptIds:['dialogue:dlg_forged']})}).reason==='state');
t('external receiptId injection rejected', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',
  receiptId:'dialogue:other',state:state()}).reason==='input');
t('unknown node/choice', planChoose({nodeId:'nope',choiceId:'x',state:state()}).reason==='unknown-node'
  && planChoose({nodeId:'dlg_bram_forge',choiceId:'nope',state:state()}).reason==='unknown-choice');
t('level gate', planChoose({nodeId:'dlg_lina_guild',choiceId:'dlg_lina_register',state:state({level:5})}).reason==='level');
t('finale needs boss record', planChoose({nodeId:'dlg_yuna_dawn',choiceId:'dlg_yuna_quiet',
  state:state({records:[]})}).reason==='boss-record-missing');
t('finale alias record rejected', planChoose({nodeId:'dlg_yuna_dawn',choiceId:'dlg_yuna_quiet',
  state:state({records:['boss_defeat:azgorath']})}).reason==='boss-record-missing');
const fin=planChoose({nodeId:'dlg_yuna_dawn',choiceId:'dlg_yuna_celebrate',state:state()});
t('finale with record terminal', fin.ok && fin.nextNodeId===null && fin.silver===50 && fin.grantsRecord===null);

const lockedDlg=planDialogue({nodeId:'dlg_lina_guild',state:state({reputation:0})});
t('reputation gate shown locked', lockedDlg.ok
  && lockedDlg.choices.find(c=>c.id==='dlg_lina_mentor').available===false
  && lockedDlg.choices.find(c=>c.id==='dlg_lina_mentor').lockReason==='reputation'
  && lockedDlg.choices.find(c=>c.id==='dlg_lina_backdoor').available===true);
t('reputation gate choose rejected', planChoose({nodeId:'dlg_lina_guild',choiceId:'dlg_lina_mentor',
  state:state({reputation:0})}).reason==='reputation');
t('affinity gate locked', planChoose({nodeId:'dlg_ria_tracks',choiceId:'dlg_ria_follow',state:state()}).reason==='affinity');
t('affinity gate unlocked', planChoose({nodeId:'dlg_ria_tracks',choiceId:'dlg_ria_follow',
  state:state({affinityBySpeaker:{ria:25}})}).ok);

const clampRep=planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_help',
  state:state({reputation:98,affinityBySpeaker:{npc_bram_blacksmith:98}})});
t('reputation/affinity clamp', clampRep.ok && clampRep.nextReputation===100 && clampRep.nextAffinity===100);
const inputState=state({affinityBySpeaker:{ria:25}});
planChoose({nodeId:'dlg_ria_tracks',choiceId:'dlg_ria_follow',state:inputState});
t('input state not mutated', inputState.affinityBySpeaker.ria===25 && inputState.claimedReceiptIds.length===0);

const full=Array.from({length:1000},(_,i)=>`other:${i}`);
t('ledger full save-capacity', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',
  state:state({claimedReceiptIds:full})}).reason==='save-capacity');
t('ledger 999 succeeds', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',
  state:state({claimedReceiptIds:full.slice(0,999)})}).ok);
t('silver overflow save-capacity', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_haggle',
  state:state({silver:Number.MAX_SAFE_INTEGER})}).reason==='save-capacity');

t('tier boundaries', planReputationTier({reputation:60}).tier==='trusted'
  && planReputationTier({reputation:30}).discountPct===5
  && planReputationTier({reputation:0}).tier==='neutral'
  && planReputationTier({reputation:-31}).tier==='hostile'
  && !planReputationTier({reputation:101}).ok && !planReputationTier({reputation:1e250}).ok);

// 오염 입력 반례: 던지는 getter 미실행, sparse, 프로토타입 키, 거대 수치
let getterCalls=0;
const evilState=state(); Object.defineProperty(evilState,'reputation',{enumerable:true,get(){getterCalls++; throw new Error('boom');}});
t('throwing getter not executed', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',state:evilState}).reason==='input' && getterCalls===0);
const evilAff=state(); Object.defineProperty(evilAff.affinityBySpeaker,'ria',{enumerable:false,get(){getterCalls++; throw new Error('boom');}});
t('non-enumerable getter not executed', planChoose({nodeId:'dlg_ria_tracks',choiceId:'dlg_ria_ambush',state:evilAff}).reason==='input' && getterCalls===0);
const sparse=state(); sparse.claimedReceiptIds=new Array(2);
t('sparse ledger rejected', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',state:sparse}).reason==='input');
t('prototype affinity key rejected', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',
  state:state({affinityBySpeaker:{constructor:5}})}).reason==='input');
t('huge reputation rejected', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',
  state:state({reputation:Number.MAX_VALUE})}).reason==='state');
t('unknown affinity speaker rejected', planChoose({nodeId:'dlg_bram_forge',choiceId:'dlg_bram_fair',
  state:state({affinityBySpeaker:{archer:5}})}).reason==='state');

// 카탈로그 변조 반례
const tamper1=clone(NODES); tamper1[0].choices[0].labelKo='12345';
t('numeric label rejected', !validateCatalog(tamper1).ok);
const tamper2=clone(NODES); tamper2[2].choices[0].nextNodeId='dlg_bram_forge';
t('backward branch rejected', !validateCatalog(tamper2).ok);
const tamper3=clone(NODES); tamper3[1].choices[0].id=tamper3[0].choices[0].id;
t('duplicate choice id rejected', !validateCatalog(tamper3).ok);
const tamper4=clone(NODES); tamper4[2].choices[1].reputationDelta=5;
t('big silver positive reputation rejected', !validateCatalog(tamper4).ok);
const tamper5=clone(NODES); tamper5[11].requiresRecord=null;
t('finale without record rejected', !validateCatalog(tamper5).ok);
const tamper6=clone(NODES); tamper6[0].grantsRecord=BOSS_RECORD;
t('grantsRecord rejected', !validateNode(tamper6[0]).ok);
t('getNode unknown null', getNode('constructor')===null);

console.log(`QA ${pass} pass, ${fail} fail`);
if(fail) process.exit(1);
