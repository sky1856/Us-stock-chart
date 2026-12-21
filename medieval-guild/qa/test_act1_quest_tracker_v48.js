import assert from 'node:assert/strict';
import {ACT1_QUEST_TRACKER,validateCatalog,validateStage,getStage,listStages,planTracker,planObjectiveEvent} from '../src/rpg/act1_quest_tracker_v48.js';
let n=0; const ok=(c,m)=>{assert.ok(c,m);n++;};
const eq=(a,b,m)=>{assert.equal(a,b,m);n++;};

eq(validateCatalog().ok,true); eq(ACT1_QUEST_TRACKER.length,13);
for(const c of ['tutorial','town','field','dungeon','finale','ending']) ok(listStages(c).stages.length>0,c);
eq(listStages('constructor').ok,false); eq(getStage('constructor').ok,false);
eq(getStage('azgorath_boss').stage.targetId,'azgorath');
eq(ACT1_QUEST_TRACKER.at(-1).nextId,null);
// 변조 카탈로그
const clone=()=>JSON.parse(JSON.stringify(ACT1_QUEST_TRACKER));
let c=clone(); c[1].id=c[0].id; eq(validateCatalog(c).ok,false,'dup');
c=clone(); c[3].order=99; eq(validateCatalog(c).ok,false,'order');
c=clone(); c[0].nextId='azgorath_boss'; eq(validateCatalog(c).ok,false,'chain');
c=clone(); c[11].targetId='blood_lord'; eq(validateCatalog(c).ok,false,'boss id');
c=clone(); c[0].titleKo='Start'; eq(validateCatalog(c).ok,false,'english title');
c=clone(); c[0].requiredCount=1e250; eq(validateCatalog(c).ok,false,'huge');
c=clone(); c[0].zoneId='constructor'; eq(validateCatalog(c).ok,false,'proto zone');
c=clone(); delete c[2]; eq(validateCatalog(c).ok,false,'sparse');
// getter 미실행
let calls=0; const evil={...clone()[0]}; Object.defineProperty(evil,'titleKo',{enumerable:true,get(){calls++;throw new Error('x');}});
eq(validateStage(evil).ok,false); eq(calls,0,'getter not called');
let calls2=0; const evilIn={completedStageIds:[]}; Object.defineProperty(evilIn,'progressCount',{enumerable:false,get(){calls2++;throw new Error('x');}});
eq(planTracker(evilIn).ok,false); eq(calls2,0,'non-enum getter');
// 추적 계획
let p=planTracker({completedStageIds:[],currentZoneId:'tutorial_field'});
eq(p.ok,true); eq(p.activeStage.id,'tut_move'); eq(p.navigation.sameZone,true); eq(p.navigation.showOffscreenArrow,true);
p=planTracker({completedStageIds:['tut_move','tut_combat'],currentZoneId:'arden_town'});
eq(p.activeStage.id,'goddess_blessing'); eq(p.navigation.sameZone,false);
eq(planTracker({completedStageIds:['azgorath_boss']}).ok,false,'non-prefix forgery');
eq(planTracker({completedStageIds:['tut_move','tut_move']}).ok,false,'dup completed');
eq(planTracker({completedStageIds:[],progressCount:1}).ok,false,'progress>=required');
eq(planTracker({completedStageIds:[],progressCount:-1}).ok,false);
eq(planTracker({completedStageIds:[],progressCount:Number.MAX_VALUE}).ok,false);
eq(planTracker({completedStageIds:[],currentZoneId:'nowhere'}).ok,false);
const all=ACT1_QUEST_TRACKER.map((s)=>s.id);
p=planTracker({completedStageIds:all}); eq(p.state,'act1_complete'); eq(p.activeStage,null);
eq(planTracker({completedStageIds:all,progressCount:1}).ok,false);
// 이벤트 멱등/완료
let e=planObjectiveEvent({completedStageIds:['tut_move'],progressCount:0,eventId:'ev1',targetId:'training_dummy',amount:2,processedEventIds:[]});
eq(e.ok,true); eq(e.progressCount,2); eq(e.completed,false);
e=planObjectiveEvent({completedStageIds:['tut_move'],progressCount:2,eventId:'ev2',targetId:'training_dummy',amount:5,processedEventIds:['ev1']});
eq(e.completed,true); eq(e.completionRecord,'act1_tracker:tut_combat'); eq(e.nextStageId,'goddess_blessing'); eq(e.progressCount,0);
e=planObjectiveEvent({completedStageIds:['tut_move'],progressCount:2,eventId:'ev1',targetId:'training_dummy',processedEventIds:['ev1']});
eq(e.duplicate,true); eq(e.progressCount,2,'duplicate no progress');
eq(planObjectiveEvent({completedStageIds:[],eventId:'e',targetId:'azgorath'}).ok,false,'target mismatch');
eq(planObjectiveEvent({completedStageIds:[],eventId:'e',targetId:'tut_move_point',amount:0}).ok,false);
eq(planObjectiveEvent({completedStageIds:[],eventId:'e',targetId:'tut_move_point',amount:1e250}).ok,false);
eq(planObjectiveEvent({completedStageIds:all,eventId:'e',targetId:'npc_captain'}).ok,false,'after ending');
eq(planObjectiveEvent({completedStageIds:[],eventId:'e',targetId:'tut_move_point',processedEventIds:['x','x']}).ok,false,'dup processed');
console.log(`BBB7 QA ${n} pass, 0 fail`);
