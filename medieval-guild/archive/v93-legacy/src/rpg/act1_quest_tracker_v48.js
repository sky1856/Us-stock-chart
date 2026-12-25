// BBB7: 1막 튜토리얼~엔딩 장편 내비게이션 & 목표 추적 안내 데이터.
// 순수 데이터/계획 모듈: DOM·Math.random 없음. 숫자는 테스트 가설이며
// 본편 통합(실제 존/타깃 ID 대조·화면 표시·저장)은 별도 검증 대상이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

const ZONES = Object.freeze(['tutorial_field','arden_town','blood_wasteland','cursed_forest','catacomb','blood_corridor','abyss_altar']);
const TARGET_TYPES = Object.freeze(['move','talk','defeat','collect','reach','interact','boss']);
const MARKERS = Object.freeze(['exclamation','question','sword','flag','skull','star','none']);
const CHAPTERS = Object.freeze(['tutorial','town','field','dungeon','finale','ending']);

// order 단조, 선형 체인: 완료는 접두사만 허용(위조 완료 거부).
export const ACT1_QUEST_TRACKER = Object.freeze([
  {id:'tut_move',order:1,chapter:'tutorial',titleKo:'첫 발걸음',objectiveKo:'표시된 지점까지 이동하세요',hintKo:'화면 가장자리 화살표가 목표 방향을 가리킵니다',zoneId:'tutorial_field',targetType:'move',targetId:'tut_move_point',requiredCount:1,marker:'flag',priority:10,nextId:'tut_combat'},
  {id:'tut_combat',order:2,chapter:'tutorial',titleKo:'검을 드는 법',objectiveKo:'훈련용 허수아비를 쓰러뜨리세요',hintKo:'기본 공격으로 연속 타격하면 콤보가 쌓입니다',zoneId:'tutorial_field',targetType:'defeat',targetId:'training_dummy',requiredCount:3,marker:'sword',priority:10,nextId:'goddess_blessing'},
  {id:'goddess_blessing',order:3,chapter:'tutorial',titleKo:'여신의 강림',objectiveKo:'여신의 축복을 받으세요',hintKo:'컷신이 끝나면 아즈고라스의 이름이 기록됩니다',zoneId:'tutorial_field',targetType:'interact',targetId:'goddess_shrine',requiredCount:1,marker:'star',priority:20,nextId:'enter_arden'},
  {id:'enter_arden',order:4,chapter:'town',titleKo:'잿빛 성문',objectiveKo:'아르덴 성문으로 출정하세요',hintKo:'마을 종소리가 들리면 안전 구역입니다',zoneId:'arden_town',targetType:'reach',targetId:'arden_gate',requiredCount:1,marker:'flag',priority:10,nextId:'meet_captain'},
  {id:'meet_captain',order:5,chapter:'town',titleKo:'대장장이의 의뢰',objectiveKo:'대장장이와 대화하세요',hintKo:'느낌표 표시는 새 의뢰, 물음표는 보고를 뜻합니다',zoneId:'arden_town',targetType:'talk',targetId:'npc_blacksmith',requiredCount:1,marker:'exclamation',priority:10,nextId:'prepare_field'},
  {id:'prepare_field',order:6,chapter:'town',titleKo:'출정 준비',objectiveKo:'물약을 챙기세요',hintKo:'물약은 전투 중에도 사용할 수 있습니다',zoneId:'arden_town',targetType:'collect',targetId:'item_health_potion',requiredCount:2,marker:'question',priority:5,nextId:'wasteland_patrol'},
  {id:'wasteland_patrol',order:7,chapter:'field',titleKo:'피의 황무지 순찰',objectiveKo:'황무지의 오염된 짐승을 처치하세요',hintKo:'상단 상인 호위는 선택 목표입니다',zoneId:'blood_wasteland',targetType:'defeat',targetId:'tainted_beast',requiredCount:8,marker:'sword',priority:10,nextId:'forest_altar'},
  {id:'forest_altar',order:8,chapter:'field',titleKo:'저주받은 숲의 제단',objectiveKo:'오염된 제단을 정화하세요',hintKo:'제단 주변 매복에 주의하세요',zoneId:'cursed_forest',targetType:'interact',targetId:'tainted_altar',requiredCount:1,marker:'star',priority:15,nextId:'catacomb_seal'},
  {id:'catacomb_seal',order:9,chapter:'dungeon',titleKo:'카타콤 봉인 해제',objectiveKo:'카타콤 봉인을 해제하세요',hintKo:'숨겨진 방의 열쇠는 수집품 도감에 기록됩니다',zoneId:'catacomb',targetType:'interact',targetId:'catacomb_seal_stone',requiredCount:1,marker:'flag',priority:15,nextId:'corridor_elites'},
  {id:'corridor_elites',order:10,chapter:'dungeon',titleKo:'피의 회랑',objectiveKo:'회랑의 정예 수호자를 처치하세요',hintKo:'정예의 예고 장판을 보고 피하세요',zoneId:'blood_corridor',targetType:'defeat',targetId:'corridor_elite',requiredCount:4,marker:'sword',priority:15,nextId:'abyss_altar_reach'},
  {id:'abyss_altar_reach',order:11,chapter:'finale',titleKo:'심연 제단',objectiveKo:'심연 제단에 도달하세요',hintKo:'되돌아갈 수 없는 지점입니다. 정비를 마치세요',zoneId:'abyss_altar',targetType:'reach',targetId:'abyss_altar_gate',requiredCount:1,marker:'skull',priority:20,nextId:'azgorath_boss'},
  {id:'azgorath_boss',order:12,chapter:'finale',titleKo:'아즈고라스',objectiveKo:'아즈고라스를 쓰러뜨리세요',hintKo:'페이즈 전환 대사는 예고와 함께 표시됩니다',zoneId:'abyss_altar',targetType:'boss',targetId:'azgorath',requiredCount:1,marker:'skull',priority:30,nextId:'act1_ending'},
  {id:'act1_ending',order:13,chapter:'ending',titleKo:'잿빛 새벽',objectiveKo:'마을로 귀환해 보고하세요',hintKo:'클리어 통계와 2막 예고가 이어집니다',zoneId:'arden_town',targetType:'talk',targetId:'npc_captain',requiredCount:1,marker:'question',priority:20,nextId:null},
].map((s)=>Object.freeze({...s,completionRecord:`act1_tracker:${s.id}`})));

const byId = new Map(ACT1_QUEST_TRACKER.map((s)=>[s.id,s]));
const KO = /[가-힣]/;
const isObj=(v)=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// descriptor 스냅샷: getter 미실행, 접근자/비열거 접근자 거부.
function snap(v,depth=0){
  if(depth>6) return undefined;
  if(Array.isArray(v)){
    const out=[];
    for(let i=0;i<v.length;i++){
      const d=Object.getOwnPropertyDescriptor(v,i);
      if(!d||!('value'in d)) return undefined; // sparse/accessor
      const s=snap(d.value,depth+1); if(s===undefined&&d.value!==undefined) return undefined;
      out.push(s);
    }
    return out;
  }
  if(isObj(v)){
    const out={};
    for(const k of Object.getOwnPropertyNames(v)){
      const d=Object.getOwnPropertyDescriptor(v,k);
      if(!d||!('value'in d)) return undefined;
      const s=snap(d.value,depth+1); if(s===undefined&&d.value!==undefined) return undefined;
      out[k]=s;
    }
    return out;
  }
  return v;
}
const bad=(reason)=>({ok:false,reason});
const str=(v,max=80)=>typeof v==='string'&&v.length>0&&v.length<=max;
const intIn=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;

export function validateStage(raw){
  const s=snap(raw); if(!isObj(s)) return bad('invalid_stage');
  if(!str(s.id,48)||!/^[a-z][a-z0-9_]*$/.test(s.id)) return bad('invalid_id');
  if(!intIn(s.order,1,100)) return bad('invalid_order');
  if(!CHAPTERS.includes(s.chapter)) return bad('invalid_chapter');
  if(!str(s.titleKo,24)||!KO.test(s.titleKo)) return bad('invalid_title');
  if(!str(s.objectiveKo,60)||!KO.test(s.objectiveKo)) return bad('invalid_objective');
  if(!str(s.hintKo,80)||!KO.test(s.hintKo)) return bad('invalid_hint');
  if(!ZONES.includes(s.zoneId)) return bad('invalid_zone');
  if(!TARGET_TYPES.includes(s.targetType)) return bad('invalid_target_type');
  if(!str(s.targetId,48)||!/^[a-z][a-z0-9_]*$/.test(s.targetId)) return bad('invalid_target');
  if(s.targetType==='boss'&&s.targetId!=='azgorath') return bad('boss_id_mismatch');
  if(!intIn(s.requiredCount,1,999)) return bad('invalid_required_count');
  if(!MARKERS.includes(s.marker)) return bad('invalid_marker');
  if(!intIn(s.priority,0,100)) return bad('invalid_priority');
  if(s.nextId!==null&&!str(s.nextId,48)) return bad('invalid_next');
  if(s.completionRecord!==`act1_tracker:${s.id}`) return bad('invalid_completion_record');
  return {ok:true,stage:s};
}

export function validateCatalog(raw=ACT1_QUEST_TRACKER){
  const list=snap(raw); if(!Array.isArray(list)||list.length===0||list.length>64) return bad('invalid_catalog');
  const ids=new Set(); let prevOrder=0;
  for(let i=0;i<list.length;i++){
    const r=validateStage(list[i]); if(!r.ok) return r;
    const s=r.stage;
    if(ids.has(s.id)) return bad('duplicate_id'); ids.add(s.id);
    if(s.order!==prevOrder+1) return bad('order_not_sequential'); prevOrder=s.order;
    const expectNext=i+1<list.length?list[i+1].id:null;
    if(s.nextId!==expectNext) return bad('chain_broken');
  }
  const chapters=new Set(list.map((s)=>s.chapter));
  for(const c of CHAPTERS) if(!chapters.has(c)) return bad('chapter_missing');
  if(list.filter((s)=>s.targetType==='boss').length!==1) return bad('boss_count');
  return {ok:true,count:list.length};
}

export function getStage(id){ return typeof id==='string'&&byId.has(id)?{ok:true,stage:byId.get(id)}:bad('unknown_stage'); }
export function listStages(chapter){
  if(chapter!==undefined&&!CHAPTERS.includes(chapter)) return bad('invalid_chapter');
  return {ok:true,stages:ACT1_QUEST_TRACKER.filter((s)=>chapter===undefined||s.chapter===chapter)};
}

// 완료 목록은 선형 접두사만 허용. 진행도는 활성 단계에만, 상한 이내.
export function planTracker(raw){
  const input=snap(raw); if(!isObj(input)) return bad('invalid_input');
  const {completedStageIds=[],progressCount=0,currentZoneId=null}=input;
  if(!Array.isArray(completedStageIds)||completedStageIds.length>ACT1_QUEST_TRACKER.length) return bad('invalid_completed');
  for(let i=0;i<completedStageIds.length;i++){
    if(completedStageIds[i]!==ACT1_QUEST_TRACKER[i].id) return bad('completed_not_prefix');
  }
  if(currentZoneId!==null&&!ZONES.includes(currentZoneId)) return bad('invalid_current_zone');
  const active=ACT1_QUEST_TRACKER[completedStageIds.length]||null;
  if(!active){
    if(progressCount!==0) return bad('progress_after_ending');
    return {ok:true,state:'act1_complete',activeStage:null,completedCount:completedStageIds.length,totalCount:ACT1_QUEST_TRACKER.length,navigation:null};
  }
  if(!intIn(progressCount,0,active.requiredCount-1)) return bad('invalid_progress');
  return {ok:true,state:'tracking',activeStage:active,progressCount,requiredCount:active.requiredCount,
    remainingCount:active.requiredCount-progressCount,
    completedCount:completedStageIds.length,totalCount:ACT1_QUEST_TRACKER.length,
    navigation:{zoneId:active.zoneId,targetId:active.targetId,marker:active.marker,priority:active.priority,
      sameZone:currentZoneId===active.zoneId,showOffscreenArrow:true,showDistance:true,
      guidanceKo:currentZoneId===active.zoneId?active.objectiveKo:`${active.hintKo}`}};
}

// 목표 이벤트 1회 처리: eventId 멱등(중복 0), 대상 불일치 거부, 완료 시 기록 반환.
// 저장은 완료 기록+processedEventIds 원자 저장이 통합 조건.
export function planObjectiveEvent(raw){
  const input=snap(raw); if(!isObj(input)) return bad('invalid_input');
  const {completedStageIds=[],progressCount=0,eventId,targetId,amount=1,processedEventIds=[]}=input;
  if(!str(eventId,64)) return bad('invalid_event_id');
  if(!Array.isArray(processedEventIds)||processedEventIds.length>10000||processedEventIds.some((e)=>!str(e,64))) return bad('invalid_processed');
  if(new Set(processedEventIds).size!==processedEventIds.length) return bad('duplicate_processed');
  const plan=planTracker({completedStageIds,progressCount});
  if(!plan.ok) return plan;
  if(plan.state!=='tracking') return bad('no_active_stage');
  if(processedEventIds.includes(eventId)) return {ok:true,duplicate:true,progressCount,completed:false,stageId:plan.activeStage.id};
  if(targetId!==plan.activeStage.targetId) return bad('target_mismatch');
  if(!intIn(amount,1,999)) return bad('invalid_amount');
  const next=Math.min(plan.requiredCount,progressCount+amount);
  const completed=next>=plan.requiredCount;
  return {ok:true,duplicate:false,stageId:plan.activeStage.id,progressCount:completed?0:next,
    completed,completionRecord:completed?plan.activeStage.completionRecord:null,
    nextStageId:completed?plan.activeStage.nextId:null,
    processedEventIds:[...processedEventIds,eventId],
    atomicSaveRequired:true};
}
