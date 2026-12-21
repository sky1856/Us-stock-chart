// DDD4: 1막 장편 스토리 10챕터 대사·선택지·보상 연결 데이터 (순수 로직)
// 숫자·보상은 테스트 가설. 본편 통합·실제 대사 재생·지급·실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'independent-data-qa',
  integration: 'unverified',
  device: 'unverified',
});
export const BOSS_ID = 'blood_lord';
export const BOSS_ALIAS = 'azgorath';
export const BOSS_RECORD = 'boss_defeat:blood_lord';
export const ZONES = Object.freeze(['arden_town','goddess_shrine','blood_wasteland','cursed_forest','catacombs','blood_corridor','abyss_altar']);
export const SPEAKERS = Object.freeze(['narrator','goddess_choco','hero','sera','ria','elin','guard_captain','priest','blacksmith','azgorath']);
const ZONE_SET = new Set(ZONES), SPEAKER_SET = new Set(SPEAKERS);
const KO = /^[가-힣0-9\s·…!?.,'“”‘’\-:()]+$/;
const ID = /^[a-z][a-z0-9_]{2,47}$/;
const MAX_LEDGER = 1000;

function snap(v, depth=0, seen=new Set()){
  if(depth>8) return undefined;
  if(v===null||typeof v==='string'||typeof v==='boolean') return v;
  if(typeof v==='number') return Number.isFinite(v)?v:undefined;
  if(typeof v!=='object'||seen.has(v)) return undefined;
  seen.add(v);
  const desc = Object.getOwnPropertyDescriptors(v);
  for(const k of Object.keys(desc)){ if(!('value' in desc[k])) { seen.delete(v); return undefined; } }
  let out;
  if(Array.isArray(v)){
    if(Object.keys(desc).some(k=>k!=='length'&&!/^(0|[1-9]\d*)$/.test(k))) {seen.delete(v);return undefined;}
    out=[];
    for(let i=0;i<v.length;i++){
      if(!(i in desc)) {seen.delete(v);return undefined;}
      const s=snap(desc[i].value,depth+1,seen); if(s===undefined){seen.delete(v);return undefined;} out.push(s);
    }
  } else {
    if(Object.getPrototypeOf(v)!==Object.prototype && Object.getPrototypeOf(v)!==null){seen.delete(v);return undefined;}
    out={};
    for(const k of Object.keys(desc)){
      if(k==='__proto__'||k==='constructor'||k==='prototype'){seen.delete(v);return undefined;}
      const s=snap(desc[k].value,depth+1,seen); if(s===undefined){seen.delete(v);return undefined;} out[k]=s;
    }
  }
  seen.delete(v); return out;
}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=(v,max)=>typeof v==='string'&&v.length>=1&&v.length<=max&&KO.test(v)&&/[가-힣]/.test(v);
function exactKeys(o,keys){ const k=Object.keys(o); return k.length===keys.length&&keys.every(x=>k.includes(x)); }

function ch(order,id,title,zone,minLevel,lines,choices,silver,xp){
  return Object.freeze({order,id,title,zone,minLevel,
    lines:Object.freeze(lines.map(([speaker,text])=>Object.freeze({speaker,text}))),
    choices:Object.freeze(choices.map(([cid,label,affinityNpc,affinityDelta,silverBonus])=>Object.freeze({id:cid,label,affinityNpc,affinityDelta,silverBonus}))),
    reward:Object.freeze({silver,xp}),
    requiresRecord: order===10?BOSS_RECORD:null, grantsRecord:null});
}
export const CHAPTERS = Object.freeze([
 ch(1,'ch01_descent','여신의 강림','goddess_shrine',1,
  [['narrator','잿빛 하늘 아래 성소의 종이 울렸다.'],['goddess_choco','용사여, 아르덴의 소금이 어둠에 물들고 있어요.'],['hero','무엇부터 해야 합니까.'],['goddess_choco','성문으로 가서 사람들을 지켜 주세요.']],
  [['ch01_vow','맹세한다','goddess_choco',5,0],['ch01_ask','대가를 묻는다','goddess_choco',-2,50]],100,50),
 ch(2,'ch02_gate','잿빛 성문 출정','arden_town',2,
  [['guard_captain','성문 밖 황무지에서 실종자가 늘고 있소.'],['sera','함께 가요. 혼자선 위험해요.'],['hero','길을 안내해 줘.']],
  [['ch02_together','함께 간다','sera',5,0],['ch02_solo','혼자 간다','sera',-3,80]],150,80),
 ch(3,'ch03_wasteland','피의 황무지','blood_wasteland',4,
  [['narrator','붉은 모래 위에 부서진 마차가 있었다.'],['ria','발자국이 숲 쪽으로 이어져요.'],['hero','생존자를 먼저 찾자.']],
  [['ch03_rescue','생존자를 찾는다','ria',5,0],['ch03_track','발자국을 쫓는다','ria',2,60]],200,120),
 ch(4,'ch04_forest','저주받은 숲','cursed_forest',6,
  [['elin','나무들이 속삭이고 있어요. 오염된 제단 때문이에요.'],['hero','제단을 부수면 길이 열리겠지.'],['narrator','검은 안개가 발목을 감쌌다.']],
  [['ch04_purify','정화 의식을 돕는다','elin',5,0],['ch04_break','제단을 부순다','elin',-2,100]],250,170),
 ch(5,'ch05_return','마을의 밤','arden_town',8,
  [['priest','돌아오셨군요. 성소가 당신을 기다렸습니다.'],['blacksmith','무기를 손봐 드리겠소. 카타콤은 만만치 않소.'],['hero','내일 새벽에 출발하겠다.']],
  [['ch05_pray','기도한다','priest',5,0],['ch05_forge','무기를 맡긴다','blacksmith',5,40]],300,220),
 ch(6,'ch06_catacombs','카타콤의 봉인','catacombs',10,
  [['narrator','봉인석이 갈라지며 차가운 바람이 새어 나왔다.'],['sera','뒤에서 뭔가 움직여요!'],['hero','진형을 유지해!']],
  [['ch06_hold','진형을 지킨다','sera',4,0],['ch06_charge','먼저 돌격한다','sera',1,120]],400,300),
 ch(7,'ch07_corridor','피의 회랑','blood_corridor',12,
  [['ria','벽의 문양이 보스전 기록과 같아요.'],['elin','아즈고라스의 이름이 새겨져 있어요.'],['hero','기록을 베껴 두자.']],
  [['ch07_record','기록을 남긴다','elin',5,0],['ch07_press','곧장 전진한다','ria',2,100]],500,400),
 ch(8,'ch08_altar','심연 제단 앞','abyss_altar',14,
  [['narrator','검은 금빛 마법진이 바닥에서 타올랐다.'],['azgorath','작은 용사여, 소금의 왕좌는 내 것이다.'],['hero','오늘 그 왕좌를 무너뜨리겠다.']],
  [['ch08_defy','맞서 선언한다','sera',5,0],['ch08_listen','말을 듣는다','azgorath',-5,150]],600,550),
 ch(9,'ch09_battle','아즈고라스전','abyss_altar',15,
  [['azgorath','피의 군주가 너를 심판하리라!'],['sera','지금이에요!'],['hero','모두, 마지막 일격을!']],
  [['ch09_team','동료와 합공한다','sera',6,0],['ch09_duel','홀로 맞선다','ria',-2,200]],800,750),
 ch(10,'ch10_dawn','잿빛 새벽','arden_town',16,
  [['narrator','새벽빛이 성문 위로 번졌다.'],['goddess_choco','아르덴에 아침이 돌아왔어요.'],['hero','하지만 항구의 그림자가 남아 있다.'],['goddess_choco','다음 여정은 항구 요새예요.']],
  [['ch10_stay','마을에 머문다','priest',5,0],['ch10_sail','항구로 떠난다','ria',5,100]],1000,1000),
]);

export function validateChapter(raw){
  const c=snap(raw); if(!c||typeof c!=='object'||Array.isArray(c)) return {ok:false,reason:'chapter'};
  if(!exactKeys(c,['order','id','title','zone','minLevel','lines','choices','reward','requiresRecord','grantsRecord'])) return {ok:false,reason:'keys'};
  if(!isInt(c.order,1,10)||typeof c.id!=='string'||!ID.test(c.id)||!isKo(c.title,30)) return {ok:false,reason:'identity'};
  if(!ZONE_SET.has(c.zone)||!isInt(c.minLevel,1,60)) return {ok:false,reason:'zone-level'};
  if(!Array.isArray(c.lines)||c.lines.length<3||c.lines.length>6) return {ok:false,reason:'lines'};
  for(const l of c.lines){
    if(!l||typeof l!=='object'||!exactKeys(l,['speaker','text'])||!SPEAKER_SET.has(l.speaker)||!isKo(l.text,90)) return {ok:false,reason:'line'};
  }
  if(!Array.isArray(c.choices)||c.choices.length<2||c.choices.length>3) return {ok:false,reason:'choices'};
  const cids=new Set();
  for(const x of c.choices){
    if(!x||typeof x!=='object'||!exactKeys(x,['id','label','affinityNpc','affinityDelta','silverBonus'])) return {ok:false,reason:'choice-keys'};
    if(typeof x.id!=='string'||!ID.test(x.id)||cids.has(x.id)||!isKo(x.label,40)) return {ok:false,reason:'choice-id'};
    cids.add(x.id);
    if(!SPEAKER_SET.has(x.affinityNpc)||x.affinityNpc==='narrator'||!isInt(x.affinityDelta,-5,10)||!isInt(x.silverBonus,0,200)) return {ok:false,reason:'choice-effect'};
  }
  if(!c.reward||typeof c.reward!=='object'||!exactKeys(c.reward,['silver','xp'])||!isInt(c.reward.silver,0,5000)||!isInt(c.reward.xp,0,5000)) return {ok:false,reason:'reward'};
  if(c.grantsRecord!==null) return {ok:false,reason:'grants-record'};
  if(c.order===10){ if(c.requiresRecord!==BOSS_RECORD) return {ok:false,reason:'finale-record'}; }
  else if(c.requiresRecord!==null) return {ok:false,reason:'requires-record'};
  return {ok:true,chapter:c};
}
export function validateCatalog(raw=CHAPTERS){
  const list=snap(raw); if(!Array.isArray(list)||list.length!==10) return {ok:false,reason:'count'};
  const ids=new Set(), choiceIds=new Set(); let prevLevel=0, prevSilver=-1, prevXp=-1;
  for(let i=0;i<list.length;i++){
    const v=validateChapter(list[i]); if(!v.ok) return {ok:false,reason:v.reason,index:i};
    const c=v.chapter;
    if(c.order!==i+1||ids.has(c.id)) return {ok:false,reason:'order-id',index:i};
    ids.add(c.id);
    if(c.minLevel<prevLevel||c.reward.silver<prevSilver||c.reward.xp<prevXp) return {ok:false,reason:'monotonic',index:i};
    prevLevel=c.minLevel; prevSilver=c.reward.silver; prevXp=c.reward.xp;
    for(const x of c.choices){ if(choiceIds.has(x.id)) return {ok:false,reason:'choice-duplicate'}; choiceIds.add(x.id); }
  }
  if(list[9].zone!=='arden_town') return {ok:false,reason:'finale-zone'};
  return {ok:true,count:10};
}
export function getChapter(id){ return CHAPTERS.find(c=>c.id===id)||null; }
export function listChapters(){ return CHAPTERS.map(c=>({id:c.id,order:c.order,title:c.title,zone:c.zone,minLevel:c.minLevel})); }
export function receiptIdFor(chapterId){ return getChapter(chapterId)?`story:${chapterId}`:null; }

function parseState(raw){
  const s=snap(raw); if(!s||typeof s!=='object'||Array.isArray(s)) return null;
  if(!exactKeys(s,['level','completedChapterIds','claimedReceiptIds','records'])) return null;
  if(!isInt(s.level,1,60)) return null;
  for(const k of ['completedChapterIds','claimedReceiptIds','records']){
    if(!Array.isArray(s[k])||s[k].length>MAX_LEDGER||s[k].some(x=>typeof x!=='string'||!x||x.length>120)) return null;
    if(new Set(s[k]).size!==s[k].length) return null;
  }
  // linear prefix
  for(let i=0;i<s.completedChapterIds.length;i++) if(s.completedChapterIds[i]!==CHAPTERS[i]?.id) return null;
  // own receipts must match completed chapters exactly (other-system receipts ignored)
  const own=s.claimedReceiptIds.filter(x=>x.startsWith('story:'));
  const expected=s.completedChapterIds.map(id=>`story:${id}`);
  if(own.length!==expected.length||own.some((x,i)=>x!==expected[i])) return null;
  return s;
}
export function planChapter(raw){
  const s=snap(raw); if(!s||typeof s!=='object'||!exactKeys(s,['chapterId','state'])) return {ok:false,reason:'input'};
  const c=getChapter(s.chapterId); if(!c) return {ok:false,reason:'unknown-chapter'};
  const state=parseState(s.state); if(!state) return {ok:false,reason:'state'};
  if(state.completedChapterIds.includes(c.id)) return {ok:false,reason:'already-completed',chapterId:c.id};
  if(state.completedChapterIds.length!==c.order-1) return {ok:false,reason:'locked',chapterId:c.id};
  if(state.level<c.minLevel) return {ok:false,reason:'level',requiredLevel:c.minLevel};
  if(c.requiresRecord&&!state.records.includes(c.requiresRecord)) return {ok:false,reason:'boss-record-missing',requiresRecord:c.requiresRecord,silver:0,xp:0};
  return {ok:true,chapterId:c.id,title:c.title,zone:c.zone,lines:c.lines,choices:c.choices.map(x=>({id:x.id,label:x.label})),requiresRecord:c.requiresRecord,grantsRecord:null};
}
export function planComplete(raw){
  const s=snap(raw); if(!s||typeof s!=='object'||!exactKeys(s,['chapterId','choiceId','state'])) return {ok:false,reason:'input',silver:0,xp:0};
  const c=getChapter(s.chapterId); if(!c) return {ok:false,reason:'unknown-chapter',silver:0,xp:0};
  const state=parseState(s.state); if(!state) return {ok:false,reason:'state',silver:0,xp:0};
  const receiptId=receiptIdFor(c.id);
  if(state.claimedReceiptIds.includes(receiptId)) return {ok:true,duplicate:true,chapterId:c.id,receiptId,silver:0,xp:0,affinityDelta:0};
  const gate=planChapter({chapterId:c.id,state}); if(!gate.ok) return {...gate,silver:0,xp:0};
  const choice=c.choices.find(x=>x.id===s.choiceId);
  if(!choice) return {ok:false,reason:'unknown-choice',silver:0,xp:0};
  if(state.claimedReceiptIds.length>=MAX_LEDGER||state.completedChapterIds.length>=MAX_LEDGER) return {ok:false,reason:'save-capacity',silver:0,xp:0};
  return {ok:true,duplicate:false,chapterId:c.id,choiceId:choice.id,receiptId,
    silver:c.reward.silver+choice.silverBonus,xp:c.reward.xp,
    affinityNpc:choice.affinityNpc,affinityDelta:choice.affinityDelta,
    requiresRecord:c.requiresRecord,grantsRecord:null,
    nextCompletedChapterIds:[...state.completedChapterIds,c.id],
    atomicSave:['completedChapterIds','claimedReceiptIds','silver','xp','affinity']};
}
