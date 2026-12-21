// FFF2: 1막 NPC·동료 분기 선택지 및 평판/보상 판정 순수 로직
// 순수 ES module. DOM/Math.random 없음. 숫자·보상은 테스트 가설이며 본편 통합·실제 대사 재생·지급·실기기 미검증.
// NPC id/이름/역할은 BBB2·DDD3, 동료 id/이름은 DDD1과 동일 정본을 쓴다.
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'independent-data-qa',
  integration: 'unverified',
  device: 'unverified',
});
export const BOSS_ID = 'blood_lord';
export const BOSS_ALIAS = 'azgorath';
export const BOSS_RECORD = 'boss_defeat:blood_lord';
export const ZONES = Object.freeze(['arden_town','goddess_shrine','blood_wasteland','cursed_forest','catacombs','blood_corridor','abyss_altar']);
export const REPUTATION_MIN = -100;
export const REPUTATION_MAX = 100;
const ZONE_SET = new Set(ZONES);
const KO = /^[가-힣0-9\s·…!?.,'“”‘’\-:()]+$/;
const ID = /^[a-z][a-z0-9_]{2,47}$/;
const MAX_LEDGER = 1000;

export const SPEAKERS = Object.freeze([
  ['npc_bram_blacksmith','브람','npc','대장장이'],['npc_mira_alchemist','미라','npc','연금술사'],
  ['npc_tomas_merchant','토마스','npc','상인'],['npc_sera_merchant','세라','npc','상인'],
  ['npc_garrick_guard','개릭','npc','경비병'],['npc_hilda_guard','힐다','npc','경비병'],
  ['npc_rosa_innkeeper','로사','npc','여관 주인'],['npc_anselm_priest','안셀름','npc','사제'],
  ['npc_lina_guild_clerk','리나','npc','길드 서기'],['npc_piotr_stablehand','표트르','npc','마구간지기'],
  ['npc_yuna_herbalist','유나','npc','약초꾼'],['npc_old_fen_resident','펜 할아버지','npc','주민'],
  ['corvan','코르반','companion','방패 전사'],['ria','리아','companion','숲의 궁수'],
  ['asel','아셀','companion','잿빛 마법사'],
].map(([id,nameKo,kind,roleKo])=>Object.freeze({id,nameKo,kind,roleKo})));
const SPEAKER_MAP = new Map(SPEAKERS.map(s=>[s.id,s]));

function snap(v, depth=0, seen=new Set()){
  if(depth>8) return undefined;
  if(v===null||typeof v==='string'||typeof v==='boolean') return v;
  if(typeof v==='number') return Number.isFinite(v)?v:undefined;
  if(typeof v!=='object'||seen.has(v)) return undefined;
  if(Object.getOwnPropertySymbols(v).length) return undefined;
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
    const proto=Object.getPrototypeOf(v);
    if(proto!==Object.prototype && proto!==null){seen.delete(v);return undefined;}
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
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function exactKeys(o,keys){ const k=Object.keys(o); return k.length===keys.length&&keys.every(x=>k.includes(x)); }

function node(id,speakerId,zone,minLevel,promptKo,choices,requiresRecord=null){
  return Object.freeze({id,speakerId,zone,minLevel,promptKo,requiresRecord,grantsRecord:null,
    choices:Object.freeze(choices.map(([cid,labelKo,nextNodeId,reputationDelta,affinityDelta,silver,xp,minReputation,minAffinity])=>
      Object.freeze({id:cid,labelKo,nextNodeId,reputationDelta,affinityDelta,silver,xp,minReputation,minAffinity})))});
}
// 선택지: [id, 라벨, 다음 노드, 평판 변화, 호감도 변화, 은화, 경험치, 최소 평판, 최소 호감도]
export const NODES = Object.freeze([
 node('dlg_bram_forge','npc_bram_blacksmith','arden_town',1,'브람이 달궈진 검을 들어 보이며 값을 말했다.',[
  ['dlg_bram_fair','제값을 치른다','dlg_mira_herbs',3,4,0,10,-100,-100],
  ['dlg_bram_haggle','값을 깎아 달라고 한다','dlg_tomas_ledger',-2,-2,60,5,-100,-100],
  ['dlg_bram_help','풀무질을 돕는다','dlg_mira_herbs',5,6,0,20,-100,-100]]),
 node('dlg_mira_herbs','npc_mira_alchemist','arden_town',2,'미라가 빈 약초 바구니를 흔들며 부탁했다.',[
  ['dlg_mira_gather','약초를 모아 준다','dlg_tomas_ledger',4,5,0,25,-100,-100],
  ['dlg_mira_buy','완제품을 산다','dlg_garrick_watch',1,1,0,10,-100,-100],
  ['dlg_mira_refuse','바쁘다고 거절한다','dlg_tomas_ledger',-3,-3,30,5,-100,-100]]),
 node('dlg_tomas_ledger','npc_tomas_merchant','arden_town',3,'토마스가 장부의 빈칸을 손가락으로 짚었다.',[
  ['dlg_tomas_audit','장부를 함께 살핀다','dlg_garrick_watch',4,4,20,30,0,-100],
  ['dlg_tomas_bribe','눈감아 주는 대가를 받는다','dlg_corvan_oath',-6,-2,150,10,-100,-100],
  ['dlg_tomas_report','길드에 알린다','dlg_garrick_watch',6,-4,0,35,0,-100]]),
 node('dlg_garrick_watch','npc_garrick_guard','arden_town',4,'개릭이 성문 밖 실종자 명단을 보여 주었다.',[
  ['dlg_garrick_patrol','함께 순찰한다','dlg_corvan_oath',5,5,0,40,-100,-100],
  ['dlg_garrick_toll','통행료를 요구한다','dlg_rosa_inn',-5,-4,80,10,-100,-100],
  ['dlg_garrick_warn','실종자 소식을 전한다','dlg_corvan_oath',3,3,0,30,-100,-100]]),
 node('dlg_corvan_oath','corvan','arden_town',5,'코르반이 방패를 내려놓고 맹세를 청했다.',[
  ['dlg_corvan_swear','함께 맹세한다','dlg_rosa_inn',3,7,0,40,-100,0],
  ['dlg_corvan_doubt','실력을 시험한다','dlg_hilda_rumor',0,-3,0,50,-100,-100],
  ['dlg_corvan_share','전리품을 나눈다','dlg_rosa_inn',2,5,0,30,-100,-100]]),
 node('dlg_rosa_inn','npc_rosa_innkeeper','arden_town',6,'로사가 여관 손님들의 소문을 들려주었다.',[
  ['dlg_rosa_listen','손님 소문을 듣는다','dlg_hilda_rumor',2,4,0,35,-100,-100],
  ['dlg_rosa_pay_debt','외상값을 대신 갚는다','dlg_anselm_prayer',6,6,0,45,10,-100],
  ['dlg_rosa_gossip_sell','소문을 팔아먹는다','dlg_hilda_rumor',-4,-3,90,15,-100,-100]]),
 node('dlg_hilda_rumor','npc_hilda_guard','arden_town',7,'힐다가 성벽에서 본 검은 그림자를 말했다.',[
  ['dlg_hilda_investigate','소문을 확인하러 간다','dlg_anselm_prayer',4,4,0,50,-100,-100],
  ['dlg_hilda_spread','소문을 퍼뜨린다','dlg_ria_tracks',-6,-2,70,10,-100,-100],
  ['dlg_hilda_calm','사람들을 진정시킨다','dlg_anselm_prayer',5,5,0,45,20,-100]]),
 node('dlg_anselm_prayer','npc_anselm_priest','goddess_shrine',8,'안셀름이 여신 성소에서 함께 기도하자고 했다.',[
  ['dlg_anselm_pray','함께 기도한다','dlg_ria_tracks',4,6,0,55,-100,-100],
  ['dlg_anselm_donate','성소에 기부한다','dlg_ria_tracks',6,4,0,60,20,-100],
  ['dlg_anselm_mock','기도를 비웃는다','dlg_lina_guild',-7,-6,40,10,-100,-100]]),
 node('dlg_ria_tracks','ria','cursed_forest',9,'리아가 저주받은 숲의 발자국을 가리켰다.',[
  ['dlg_ria_follow','발자국을 함께 쫓는다','dlg_lina_guild',2,7,0,70,-100,20],
  ['dlg_ria_ambush','매복을 제안한다','dlg_lina_guild',0,3,60,60,-100,-100],
  ['dlg_ria_retreat','물러나자고 한다','dlg_asel_warning',-1,-4,0,30,-100,-100]]),
 node('dlg_lina_guild','npc_lina_guild_clerk','arden_town',11,'리나가 길드 의뢰서를 내밀며 등록 방식을 물었다.',[
  ['dlg_lina_register','의뢰를 정식 등록한다','dlg_asel_warning',5,4,50,80,20,-100],
  ['dlg_lina_backdoor','뒷거래 의뢰를 받는다','dlg_asel_warning',-6,-2,180,40,-100,-100],
  ['dlg_lina_mentor','신참을 가르친다','dlg_asel_warning',6,6,0,90,30,-100]]),
 node('dlg_asel_warning','asel','abyss_altar',14,'아셀이 심연 제단의 결계가 흔들린다고 경고했다.',[
  ['dlg_asel_trust','아셀의 경고를 믿는다','dlg_yuna_dawn',2,7,0,100,-100,20],
  ['dlg_asel_rush','곧장 제단으로 간다','dlg_yuna_dawn',0,-3,100,90,-100,-100],
  ['dlg_asel_ward','결계를 함께 친다','dlg_yuna_dawn',3,5,0,110,-100,-100]]),
 node('dlg_yuna_dawn','npc_yuna_herbalist','arden_town',16,'유나가 새벽 약초를 들고 마을 잔치를 준비했다.',[
  ['dlg_yuna_celebrate','마을 잔치를 돕는다',null,8,6,50,150,30,-100],
  ['dlg_yuna_quiet','조용히 떠날 준비를 한다',null,2,2,50,100,-100,-100],
  ['dlg_yuna_boast','공을 자랑한다',null,-4,-2,200,80,-100,-100]],BOSS_RECORD),
]);
const NODE_MAP = new Map(NODES.map(n=>[n.id,n]));

export function validateSpeaker(raw){
  const s=snap(raw); if(!s||typeof s!=='object'||Array.isArray(s)) return {ok:false,reason:'speaker'};
  if(!exactKeys(s,['id','nameKo','kind','roleKo'])) return {ok:false,reason:'keys'};
  const known=SPEAKER_MAP.get(s.id);
  if(!known||known.nameKo!==s.nameKo||known.kind!==s.kind||known.roleKo!==s.roleKo) return {ok:false,reason:'unknown-speaker'};
  return {ok:true,speaker:s};
}
export function validateNode(raw){
  const n=snap(raw); if(!n||typeof n!=='object'||Array.isArray(n)) return {ok:false,reason:'node'};
  if(!exactKeys(n,['id','speakerId','zone','minLevel','promptKo','requiresRecord','grantsRecord','choices'])) return {ok:false,reason:'keys'};
  if(typeof n.id!=='string'||!ID.test(n.id)||!SPEAKER_MAP.has(n.speakerId)) return {ok:false,reason:'identity'};
  if(!ZONE_SET.has(n.zone)||!isInt(n.minLevel,1,60)||!isKo(n.promptKo,90)) return {ok:false,reason:'zone-level-prompt'};
  if(n.grantsRecord!==null) return {ok:false,reason:'grants-record'};
  if(n.requiresRecord!==null&&n.requiresRecord!==BOSS_RECORD) return {ok:false,reason:'requires-record'};
  if(!Array.isArray(n.choices)||n.choices.length<2||n.choices.length>3) return {ok:false,reason:'choices'};
  const cids=new Set(), effects=new Set();
  for(const x of n.choices){
    if(!x||typeof x!=='object'||Array.isArray(x)) return {ok:false,reason:'choice'};
    if(!exactKeys(x,['id','labelKo','nextNodeId','reputationDelta','affinityDelta','silver','xp','minReputation','minAffinity'])) return {ok:false,reason:'choice-keys'};
    if(typeof x.id!=='string'||!ID.test(x.id)||cids.has(x.id)||!isKo(x.labelKo,40)) return {ok:false,reason:'choice-id'};
    cids.add(x.id);
    if(x.nextNodeId!==null&&(typeof x.nextNodeId!=='string'||!ID.test(x.nextNodeId))) return {ok:false,reason:'next-node'};
    if(!isInt(x.reputationDelta,-10,10)||!isInt(x.affinityDelta,-10,10)) return {ok:false,reason:'delta'};
    if(!isInt(x.silver,0,300)||!isInt(x.xp,0,300)) return {ok:false,reason:'reward'};
    if(!isInt(x.minReputation,REPUTATION_MIN,REPUTATION_MAX)||!isInt(x.minAffinity,-100,100)) return {ok:false,reason:'gate'};
    // 대가 규칙: 큰 은화는 평판을 깎고, 평판·호감도를 크게 올리는 선택은 은화를 거의 주지 않는다
    if(x.silver>100&&x.reputationDelta>0) return {ok:false,reason:'tradeoff-silver'};
    if(x.reputationDelta>=5&&x.silver>50) return {ok:false,reason:'tradeoff-reputation'};
    if(x.affinityDelta>=7&&x.silver>50) return {ok:false,reason:'tradeoff-affinity'};
    const key=[x.nextNodeId,x.reputationDelta,x.affinityDelta,x.silver,x.xp].join('|');
    if(effects.has(key)) return {ok:false,reason:'choice-duplicate-effect'};
    effects.add(key);
  }
  return {ok:true,node:n};
}
export function validateCatalog(raw=NODES){
  const list=snap(raw); if(!Array.isArray(list)||list.length!==12) return {ok:false,reason:'count'};
  const ids=new Set(), choiceIds=new Set(), speakers=new Set();
  const indexOf=new Map(list.map((n,i)=>[n&&n.id,i]));
  let prevLevel=0, gated=0;
  for(let i=0;i<list.length;i++){
    const v=validateNode(list[i]); if(!v.ok) return {ok:false,reason:v.reason,index:i};
    const n=v.node;
    if(ids.has(n.id)) return {ok:false,reason:'node-duplicate',index:i};
    ids.add(n.id); speakers.add(n.speakerId);
    if(n.minLevel<prevLevel) return {ok:false,reason:'level-monotonic',index:i};
    prevLevel=n.minLevel;
    const last=i===list.length-1;
    if(last){ if(n.requiresRecord!==BOSS_RECORD||n.minLevel!==16) return {ok:false,reason:'finale',index:i}; }
    else if(n.requiresRecord!==null) return {ok:false,reason:'requires-record',index:i};
    for(const x of n.choices){
      if(choiceIds.has(x.id)) return {ok:false,reason:'choice-duplicate'};
      choiceIds.add(x.id);
      if(x.minReputation>REPUTATION_MIN||x.minAffinity>-100) gated++;
      if(last){ if(x.nextNodeId!==null) return {ok:false,reason:'finale-next'}; }
      else {
        if(x.nextNodeId===null) return {ok:false,reason:'early-terminal',index:i};
        const j=indexOf.get(x.nextNodeId);
        if(j===undefined||j<=i) return {ok:false,reason:'next-not-forward',index:i};
      }
    }
  }
  for(const c of ['corvan','ria','asel']) if(!speakers.has(c)) return {ok:false,reason:'companion-missing'};
  const npcCount=[...speakers].filter(id=>SPEAKER_MAP.get(id).kind==='npc').length;
  if(npcCount<8) return {ok:false,reason:'npc-coverage'};
  if(gated<3) return {ok:false,reason:'gated-choices'};
  return {ok:true,count:12,choiceCount:choiceIds.size};
}
export function getNode(id){ return NODE_MAP.get(id)||null; }
export function listNodes(){ return NODES.map(n=>({id:n.id,speakerId:n.speakerId,zone:n.zone,minLevel:n.minLevel,choiceCount:n.choices.length})); }
export function listSpeakers(){ return SPEAKERS.map(s=>({...s})); }
export function receiptIdFor(nodeId){ return NODE_MAP.has(nodeId)?`dialogue:${nodeId}`:null; }

export function planReputationTier(raw){
  const s=snap(raw);
  const rep=(s&&typeof s==='object'&&!Array.isArray(s)&&exactKeys(s,['reputation']))?s.reputation:undefined;
  if(!isInt(rep,REPUTATION_MIN,REPUTATION_MAX)) return {ok:false,reason:'reputation'};
  const tier=rep>=60?['trusted','신뢰',10]:rep>=30?['friendly','우호',5]:rep>=0?['neutral','중립',0]:rep>=-30?['cold','냉담',-5]:['hostile','적대',-10];
  return {ok:true,reputation:rep,tier:tier[0],labelKo:tier[1],discountPct:tier[2]};
}

function parseState(raw){
  const s=snap(raw); if(!s||typeof s!=='object'||Array.isArray(s)) return null;
  if(!exactKeys(s,['level','reputation','silver','xp','affinityBySpeaker','claimedReceiptIds','records'])) return null;
  if(!isInt(s.level,1,60)||!isInt(s.reputation,REPUTATION_MIN,REPUTATION_MAX)) return null;
  if(!Number.isSafeInteger(s.silver)||s.silver<0||!Number.isSafeInteger(s.xp)||s.xp<0) return null;
  const aff=s.affinityBySpeaker;
  if(!aff||typeof aff!=='object'||Array.isArray(aff)) return null;
  for(const [k,v] of Object.entries(aff)){
    if(!SPEAKER_MAP.has(k)||!isInt(v,-100,100)) return null;
  }
  for(const k of ['claimedReceiptIds','records']){
    if(!Array.isArray(s[k])||s[k].length>MAX_LEDGER||s[k].some(x=>typeof x!=='string'||!x||x.length>120)) return null;
    if(new Set(s[k]).size!==s[k].length) return null;
  }
  // 자체 영수증은 정본 노드만 인정(위조 거부), 타 시스템 영수증은 무시
  for(const r of s.claimedReceiptIds){
    if(r.startsWith('dialogue:')&&!NODE_MAP.has(r.slice('dialogue:'.length))) return null;
  }
  return s;
}
function choiceGate(choice,node,state){
  if(state.reputation<choice.minReputation) return 'reputation';
  if((state.affinityBySpeaker[node.speakerId]||0)<choice.minAffinity) return 'affinity';
  return null;
}
export function planDialogue(raw){
  const s=snap(raw); if(!s||typeof s!=='object'||Array.isArray(s)||!exactKeys(s,['nodeId','state'])) return {ok:false,reason:'input'};
  const n=getNode(s.nodeId); if(!n) return {ok:false,reason:'unknown-node'};
  const state=parseState(s.state); if(!state) return {ok:false,reason:'state'};
  const receiptId=receiptIdFor(n.id);
  if(state.claimedReceiptIds.includes(receiptId)) return {ok:false,reason:'already-chosen',nodeId:n.id,receiptId};
  if(state.level<n.minLevel) return {ok:false,reason:'level',nodeId:n.id,requiredLevel:n.minLevel};
  if(n.requiresRecord&&!state.records.includes(n.requiresRecord)) return {ok:false,reason:'boss-record-missing',nodeId:n.id,requiresRecord:n.requiresRecord};
  const speaker=SPEAKER_MAP.get(n.speakerId);
  return {ok:true,nodeId:n.id,speakerId:n.speakerId,speakerNameKo:speaker.nameKo,zone:n.zone,
    promptKo:n.promptKo,requiresRecord:n.requiresRecord,grantsRecord:null,receiptId,
    choices:n.choices.map(x=>{
      const lock=choiceGate(x,n,state);
      return {id:x.id,labelKo:x.labelKo,nextNodeId:x.nextNodeId,available:lock===null,lockReason:lock,
        reputationDelta:x.reputationDelta,affinityDelta:x.affinityDelta,silver:x.silver,xp:x.xp};
    })};
}
export function planChoose(raw){
  const s=snap(raw);
  if(!s||typeof s!=='object'||Array.isArray(s)||!exactKeys(s,['nodeId','choiceId','state']))
    return {ok:false,reason:'input',silver:0,xp:0};
  const n=getNode(s.nodeId); if(!n) return {ok:false,reason:'unknown-node',silver:0,xp:0};
  const state=parseState(s.state); if(!state) return {ok:false,reason:'state',silver:0,xp:0};
  const choice=n.choices.find(x=>x.id===s.choiceId);
  if(!choice) return {ok:false,reason:'unknown-choice',silver:0,xp:0};
  const receiptId=receiptIdFor(n.id);
  // 같은 노드는 선택지를 바꿔 재전송해도 중복 지급·분기 변경 없음(재접속 포함)
  if(state.claimedReceiptIds.includes(receiptId))
    return {ok:true,duplicate:true,nodeId:n.id,choiceId:choice.id,receiptId,silver:0,xp:0,
      reputationDelta:0,affinityDelta:0,nextNodeId:null};
  if(state.level<n.minLevel) return {ok:false,reason:'level',requiredLevel:n.minLevel,silver:0,xp:0};
  if(n.requiresRecord&&!state.records.includes(n.requiresRecord))
    return {ok:false,reason:'boss-record-missing',requiresRecord:n.requiresRecord,silver:0,xp:0};
  const lock=choiceGate(choice,n,state);
  if(lock) return {ok:false,reason:lock,silver:0,xp:0};
  if(state.claimedReceiptIds.length>=MAX_LEDGER) return {ok:false,reason:'save-capacity',silver:0,xp:0};
  if(state.silver>Number.MAX_SAFE_INTEGER-choice.silver||state.xp>Number.MAX_SAFE_INTEGER-choice.xp)
    return {ok:false,reason:'save-capacity',silver:0,xp:0};
  const nextReputation=clamp(state.reputation+choice.reputationDelta,REPUTATION_MIN,REPUTATION_MAX);
  const nextAffinity=clamp((state.affinityBySpeaker[n.speakerId]||0)+choice.affinityDelta,-100,100);
  return {ok:true,duplicate:false,nodeId:n.id,choiceId:choice.id,receiptId,nextNodeId:choice.nextNodeId,
    speakerId:n.speakerId,silver:choice.silver,xp:choice.xp,
    reputationDelta:choice.reputationDelta,affinityDelta:choice.affinityDelta,
    nextReputation,nextAffinity,
    nextAffinityBySpeaker:{...state.affinityBySpeaker,[n.speakerId]:nextAffinity},
    nextSilver:state.silver+choice.silver,nextXp:state.xp+choice.xp,
    nextClaimedReceiptIds:[...state.claimedReceiptIds,receiptId],
    requiresRecord:n.requiresRecord,grantsRecord:null,
    atomicSave:['claimedReceiptIds','reputation','affinityBySpeaker','silver','xp']};
}
