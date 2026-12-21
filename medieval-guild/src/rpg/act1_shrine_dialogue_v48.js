// GGG1 — 1막 여신 성소 대사 (순수 로직, DOM/Math.random 없음)
// 숫자·대사는 테스트 가설. 본편 통합·실제 재생·실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-tested', integration: 'unverified', device: 'unverified' });
export const BOSS_RECORD = 'boss_defeat:blood_lord';
export const SHRINE_CONTEXTS = Object.freeze(['first_visit','prayer','blessing','low_hp','boss_before','boss_after','return_visit']);
const SPEAKERS = Object.freeze(['goddess','priestess','hero']);
const MOODS = Object.freeze(['warm','solemn','urgent','joyful']);
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const HANGUL_RE = /[가-힣]/;

function snap(v, depth=0){
  if(depth>6) return undefined;
  if(v===null||typeof v==='string'||typeof v==='boolean') return v;
  if(typeof v==='number') return Number.isFinite(v)?v:undefined;
  if(Array.isArray(v)){
    const out=[];
    for(let i=0;i<v.length;i++){
      const d=Object.getOwnPropertyDescriptor(v,String(i));
      if(!d||!('value' in d)) return undefined; // sparse/accessor 거부
      const s=snap(d.value,depth+1); if(s===undefined&&d.value!==undefined) return undefined;
      out.push(s);
    }
    return out;
  }
  if(typeof v==='object'){
    const proto=Object.getPrototypeOf(v);
    if(proto!==Object.prototype&&proto!==null) return undefined;
    const out={};
    for(const k of Object.getOwnPropertyNames(v)){
      if(k==='__proto__'||k==='constructor'||k==='prototype') return undefined;
      const d=Object.getOwnPropertyDescriptor(v,k);
      if(!d||!('value' in d)) return undefined; // getter 미실행
      const s=snap(d.value,depth+1); if(s===undefined&&d.value!==undefined) return undefined;
      out[k]=s;
    }
    return out;
  }
  return undefined;
}
const isInt=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const isText=(v,max=120)=>typeof v==='string'&&v.length>=2&&v.length<=max&&HANGUL_RE.test(v)&&!/^\d+$/.test(v.trim());

// 맥락별 대사 세트. boss_after는 정본 기록이 있을 때만 열린다(기록 생성 안 함).
export const SHRINE_DIALOGUES = Object.freeze([
  {id:'shrine_first',context:'first_visit',mood:'warm',minLevel:1,requiresRecord:null,lines:[
    {speaker:'priestess',text:'잿빛 성문에 오신 것을 환영합니다, 순례자님.'},
    {speaker:'goddess',text:'두려워 마라. 네 검에 새벽의 빛을 얹어 주마.'},
    {speaker:'hero',text:'…이 목소리, 꿈에서 들은 적 있어.'}],choices:[
    {id:'pray',label:'조용히 기도한다',nextContext:'prayer'},
    {id:'ask',label:'아즈고라스에 대해 묻는다',nextContext:'boss_before'}]},
  {id:'shrine_prayer',context:'prayer',mood:'solemn',minLevel:1,requiresRecord:null,lines:[
    {speaker:'priestess',text:'눈을 감고, 잃은 이들의 이름을 떠올려 보세요.'},
    {speaker:'goddess',text:'네 기도는 닿았다. 상처보다 마음이 먼저 아물리라.'}],choices:[
    {id:'bless',label:'축복을 청한다',nextContext:'blessing'},
    {id:'leave',label:'성소를 나선다',nextContext:null}]},
  {id:'shrine_blessing',context:'blessing',mood:'warm',minLevel:1,requiresRecord:null,lines:[
    {speaker:'goddess',text:'빛은 빌려주는 것이 아니라, 네 안에서 깨우는 것이다.'},
    {speaker:'priestess',text:'축복이 몸에 스며들었어요. 무리하지 마세요.'}],choices:[
    {id:'thanks',label:'감사 인사를 한다',nextContext:'return_visit'},
    {id:'leave',label:'성소를 나선다',nextContext:null}]},
  {id:'shrine_low_hp',context:'low_hp',mood:'urgent',minLevel:1,requiresRecord:null,lines:[
    {speaker:'priestess',text:'피가 많이 나요! 어서 이쪽으로 누우세요.'},
    {speaker:'goddess',text:'아직 네 이야기는 끝나지 않았다. 숨을 고르라.'}],choices:[
    {id:'rest',label:'잠시 쉬어 간다',nextContext:'prayer'},
    {id:'leave',label:'괜찮다고 말한다',nextContext:null}]},
  {id:'shrine_boss_before',context:'boss_before',mood:'solemn',minLevel:10,requiresRecord:null,lines:[
    {speaker:'priestess',text:'카타콤 아래, 피의 군주가 잠들어 있어요.'},
    {speaker:'goddess',text:'아즈고라스의 격노에 맞서지 마라. 기둥 뒤에서 숨을 끊어라.'},
    {speaker:'hero',text:'알겠어. 반드시 돌아올게.'}],choices:[
    {id:'pray',label:'결전 전 기도한다',nextContext:'prayer'},
    {id:'leave',label:'성소를 나선다',nextContext:null}]},
  {id:'shrine_boss_after',context:'boss_after',mood:'joyful',minLevel:10,requiresRecord:BOSS_RECORD,lines:[
    {speaker:'priestess',text:'종이 울렸어요… 정말로 해내셨군요!'},
    {speaker:'goddess',text:'잿빛 새벽이 왔다. 그러나 바다는 아직 너를 부른다.'},
    {speaker:'hero',text:'다음 막이 기다리고 있겠지.'}],choices:[
    {id:'pray',label:'감사의 기도를 올린다',nextContext:'prayer'},
    {id:'leave',label:'성소를 나선다',nextContext:null}]},
  {id:'shrine_return',context:'return_visit',mood:'warm',minLevel:1,requiresRecord:null,lines:[
    {speaker:'priestess',text:'다시 오셨네요. 오늘은 어떤 기도를 올릴까요?'},
    {speaker:'goddess',text:'돌아온 발걸음에도 빛은 머문다.'}],choices:[
    {id:'pray',label:'기도한다',nextContext:'prayer'},
    {id:'leave',label:'성소를 나선다',nextContext:null}]},
].map(d=>Object.freeze({...d,lines:Object.freeze(d.lines.map(l=>Object.freeze({...l}))),choices:Object.freeze(d.choices.map(c=>Object.freeze({...c})))})));

export function validateDialogue(raw){
  const d=snap(raw); if(!d||typeof d!=='object'||Array.isArray(d)) return {ok:false,reason:'shape'};
  if(!ID_RE.test(d.id||'')) return {ok:false,reason:'id'};
  if(!SHRINE_CONTEXTS.includes(d.context)) return {ok:false,reason:'context'};
  if(!MOODS.includes(d.mood)) return {ok:false,reason:'mood'};
  if(!isInt(d.minLevel,1,99)) return {ok:false,reason:'minLevel'};
  if(d.requiresRecord!==null&&d.requiresRecord!==BOSS_RECORD) return {ok:false,reason:'requiresRecord'};
  if(d.context==='boss_after'&&d.requiresRecord!==BOSS_RECORD) return {ok:false,reason:'boss-record-required'};
  if(!Array.isArray(d.lines)||d.lines.length<2||d.lines.length>5) return {ok:false,reason:'lines'};
  for(const l of d.lines){ if(!l||!SPEAKERS.includes(l.speaker)||!isText(l.text)) return {ok:false,reason:'line'}; }
  if(!Array.isArray(d.choices)||d.choices.length<1||d.choices.length>3) return {ok:false,reason:'choices'};
  const seen=new Set();
  for(const c of d.choices){
    if(!c||!ID_RE.test(c.id||'')||seen.has(c.id)||!isText(c.label,40)) return {ok:false,reason:'choice'};
    if(c.nextContext!==null&&!SHRINE_CONTEXTS.includes(c.nextContext)) return {ok:false,reason:'nextContext'};
    seen.add(c.id);
  }
  return {ok:true,dialogue:d};
}
export function validateCatalog(raw=SHRINE_DIALOGUES){
  const list=snap(raw); if(!Array.isArray(list)) return {ok:false,reason:'shape'};
  const ids=new Set(), contexts=new Set();
  for(const d of list){
    const v=validateDialogue(d); if(!v.ok) return v;
    if(ids.has(d.id)||contexts.has(d.context)) return {ok:false,reason:'duplicate'};
    ids.add(d.id); contexts.add(d.context);
  }
  for(const c of SHRINE_CONTEXTS) if(!contexts.has(c)) return {ok:false,reason:'missing-context',context:c};
  return {ok:true,count:list.length};
}
export function getDialogue(context){
  if(!SHRINE_CONTEXTS.includes(context)) return null;
  return SHRINE_DIALOGUES.find(d=>d.context===context)||null;
}
export function listDialogues(){ return SHRINE_DIALOGUES.map(d=>({id:d.id,context:d.context,mood:d.mood,minLevel:d.minLevel})); }
// 레벨 게이트 UI 안내: 잠긴 맥락/선택지를 화면이 그대로 표시·비활성화할 수 있게 한다.
export function levelGateUi(level,minLevel){
  if(!isInt(level,1,99)||!isInt(minLevel,1,99)) return null;
  const locked=level<minLevel;
  return {locked,minLevel,level,levelsNeeded:locked?minLevel-level:0,
    labelKo:locked?`레벨 ${minLevel}부터 열립니다`:'이용할 수 있습니다',
    messageKo:locked?`레벨 ${minLevel}부터 열립니다 (현재 레벨 ${level}, ${minLevel-level}레벨 부족)`:'이용할 수 있습니다'};
}
function annotateChoices(choices,level){
  return choices.map(c=>{
    if(c.nextContext===null) return {...c,locked:false,minLevel:null,levelsNeeded:0,labelKo:null};
    const next=getDialogue(c.nextContext); const ui=next?levelGateUi(level,next.minLevel):null;
    return {...c,locked:!!(ui&&ui.locked),minLevel:next?next.minLevel:null,
      levelsNeeded:ui?ui.levelsNeeded:0,labelKo:ui&&ui.locked?ui.labelKo:null};
  });
}

// 상태로 맥락 결정: 기록 없으면 boss_after 불가, 저체력이 우선.
export function planShrineDialogue(rawState){
  const s=snap(rawState); if(!s||typeof s!=='object'||Array.isArray(s)) return {ok:false,reason:'shape',lines:[]};
  if(!isInt(s.level,1,99)) return {ok:false,reason:'level',lines:[]};
  if(!isInt(s.visitCount,0,100000)) return {ok:false,reason:'visitCount',lines:[]};
  if(!(typeof s.hpRatio==='number'&&s.hpRatio>=0&&s.hpRatio<=1)) return {ok:false,reason:'hpRatio',lines:[]};
  if(s.requestedContext!==undefined&&s.requestedContext!==null&&!SHRINE_CONTEXTS.includes(s.requestedContext))
    return {ok:false,reason:'context',lines:[]};
  const records=Array.isArray(s.records)?s.records:[];
  if(s.records!==undefined&&!Array.isArray(s.records)) return {ok:false,reason:'records',lines:[]};
  for(const r of records) if(typeof r!=='string'||r.length>80) return {ok:false,reason:'records',lines:[]};
  const hasBoss=records.includes(BOSS_RECORD);
  let context=s.requestedContext||null;
  if(!context){
    if(s.hpRatio<=0.3) context='low_hp';
    else if(s.visitCount===0) context='first_visit';
    else if(hasBoss) context='boss_after';
    else context='return_visit';
  }
  const d=getDialogue(context);
  if(!d) return {ok:false,reason:'unknown-context',lines:[]};
  if(s.level<d.minLevel){ const ui=levelGateUi(s.level,d.minLevel);
    return {ok:false,reason:'level-gate',context,lines:[],choices:[],
      minLevel:d.minLevel,level:s.level,levelsNeeded:ui.levelsNeeded,
      labelKo:ui.labelKo,messageKo:ui.messageKo,gate:ui}; }
  if(d.requiresRecord&&!hasBoss) return {ok:false,reason:'record-missing',context,requiresRecord:d.requiresRecord,grantsRecord:null,lines:[]};
  return {ok:true,context,dialogueId:d.id,mood:d.mood,
    lines:d.lines.map(l=>({...l})),choices:annotateChoices(d.choices,s.level),
    grantsRecord:null,verification:VERIFICATION_LEVELS.module};
}
export function planChoice(rawState,choiceId){
  const cur=planShrineDialogue(rawState);
  if(!cur.ok) return cur;
  if(typeof choiceId!=='string') return {ok:false,reason:'choice',lines:[]};
  const c=cur.choices.find(x=>x.id===choiceId);
  if(!c) return {ok:false,reason:'choice-unknown',lines:[]};
  if(c.nextContext===null) return {ok:true,ended:true,context:cur.context,lines:[],choices:[]};
  const s=snap(rawState);
  return planShrineDialogue({...s,requestedContext:c.nextContext});
}

// v77 성소 버튼 연결 계약(닷 검수): 본편 버튼은 이 상태를 그대로 써서
// disabled/aria-disabled와 안내 문구를 표시해야 한다. 잠긴 버튼을 눌러도 대사가 열리지 않는다.
export const SHRINE_BUTTON_CONTRACT =
  'v77 성소 버튼은 planShrineButtonState의 disabled를 버튼 disabled·aria-disabled에, messageKo를 안내 문구에 그대로 연결한다';
export function planShrineButtonState(rawState){
  const s=snap(rawState);
  if(!s||typeof s!=='object'||Array.isArray(s)) return {ok:false,reason:'shape',buttons:[]};
  if(!isInt(s.level,1,99)) return {ok:false,reason:'level',buttons:[]};
  const records=s.records===undefined?[]:s.records;
  if(!Array.isArray(records)||records.some(r=>typeof r!=='string'||r.length>80))
    return {ok:false,reason:'records',buttons:[]};
  const hasBoss=records.includes(BOSS_RECORD);
  const buttons=SHRINE_DIALOGUES.map(d=>{
    const ui=levelGateUi(s.level,d.minLevel);
    const recordLocked=!!d.requiresRecord&&!hasBoss;
    const disabled=ui.locked||recordLocked;
    return {
      context:d.context, dialogueId:d.id, minLevel:d.minLevel, level:s.level,
      locked:disabled, disabled, ariaDisabled:disabled,
      levelsNeeded:ui.levelsNeeded,
      requiresRecord:d.requiresRecord, hasRecord:d.requiresRecord?hasBoss:true,
      labelKo:recordLocked?'아즈고라스 격파 후 열립니다':ui.labelKo,
      messageKo:recordLocked
        ? '아즈고라스 격파 기록이 있어야 열립니다'
        : ui.messageKo,
    };
  });
  return {ok:true,level:s.level,buttons,contract:SHRINE_BUTTON_CONTRACT,
    verification:VERIFICATION_LEVELS.module};
}
