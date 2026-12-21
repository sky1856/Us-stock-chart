// FFF8: 1막 비문 12종 순수 로직 (신규 파일)
// 숫자·보상은 테스트 가설. 본편 통합·실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze({ MODULE: 'module', INTEGRATION: 'integration', DEVICE: 'device' });
export const VERIFICATION_LEVEL = VERIFICATION_LEVELS.MODULE;
export const BOSS_ID = 'blood_lord';
export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const RECEIPT_LIMIT = 1000;
export const ZONES = Object.freeze(['arden_town','ash_gate','blood_wasteland','cursed_forest','catacombs','blood_corridor','abyss_altar']);
const ZONE_SET = new Set(ZONES);
// id, zone, title, text, level, silver, xp, clue
const RAW = [
 ['insc_town_foundation','arden_town','건국의 비문','잿빛 성벽 아래 첫 돌을 놓은 날, 아르덴은 소금과 맹세로 일어섰다.',1,10,20,'town'],
 ['insc_goddess_oath','arden_town','여신의 맹세','성소의 종이 울리면 길 잃은 자도 돌아올 길을 찾으리라.',1,10,20,'goddess'],
 ['insc_ash_gate_warning','ash_gate','성문의 경고','성문을 나서는 자는 그림자를 세어라. 하나가 늘면 돌아서라.',2,15,30,'gate'],
 ['insc_wasteland_salt','blood_wasteland','소금 황무지의 기록','피의 황무지 소금은 눈물보다 짜고, 탐욕보다 오래 남는다.',4,20,45,'salt'],
 ['insc_bandit_grave','blood_wasteland','산적의 무덤비','이름 없는 산적이 묻힌 자리. 칼은 녹슬어도 빚은 남았다.',5,20,45,'grave'],
 ['insc_forest_roots','cursed_forest','저주받은 뿌리','뿌리가 속삭이는 밤에는 길을 묻지 마라. 숲이 먼저 대답한다.',7,30,70,'forest'],
 ['insc_forest_moon','cursed_forest','달빛 사냥꾼의 비문','달이 두 개로 보이면 활을 내려라. 하나는 심연의 눈이다.',8,30,70,'moon'],
 ['insc_catacombs_names','catacombs','카타콤의 이름들','여기 잠든 이름들을 소리 내어 읽으면, 어둠이 한 걸음 물러난다.',10,45,110,'names'],
 ['insc_catacombs_seal','catacombs','봉인의 비문','네 기둥의 봉인은 피가 아니라 약속으로 묶여 있다.',11,45,110,'seal'],
 ['insc_corridor_blood','blood_corridor','피의 회랑 기록','회랑의 벽은 마르지 않는다. 아즈고라스의 웃음이 스며 있기 때문이다.',13,65,160,'corridor'],
 ['insc_altar_throne','abyss_altar','심연 제단의 비문','제단 너머 왕좌는 비어 있으나, 앉으려는 자마다 피의 군주가 된다.',15,90,240,'altar'],
 ['insc_dawn_after','abyss_altar','잿빛 새벽의 비문','피의 군주가 쓰러진 새벽, 소금은 다시 하얗게 빛나리라.',16,120,320,'dawn'],
];
export const INSCRIPTIONS = Object.freeze(RAW.map(r=>Object.freeze({
  id:r[0], zoneId:r[1], title:r[2], text:r[3], requiredLevel:r[4], silver:r[5], xp:r[6], clueTag:r[7],
  requiresRecord: r[0]==='insc_dawn_after' ? BOSS_DEFEAT_RECORD : null,
})));
const BY_ID = new Map(INSCRIPTIONS.map(x=>[x.id,x]));
export function receiptIdFor(id){ return BY_ID.has(id) ? `inscription:${id}` : null; }

function snap(input, allowed){
  if(!input || typeof input!=='object' || Array.isArray(input)) return null;
  let desc; try{ desc=Object.getOwnPropertyDescriptors(input); }catch{ return null; }
  const out={};
  for(const k of Object.keys(desc)){
    if(!allowed.includes(k)) return null;
    const d=desc[k];
    if(!('value' in d)) return null; // getter 미실행
    out[k]=d.value;
  }
  return out;
}
function snapArray(a, max=10000){
  if(!Array.isArray(a) || a.length>max) return null;
  let desc; try{ desc=Object.getOwnPropertyDescriptors(a); }catch{ return null; }
  const out=[];
  for(let i=0;i<a.length;i++){
    const d=desc[String(i)];
    if(!d || !('value' in d)) return null; // sparse/accessor 거부
    out.push(d.value);
  }
  return out;
}
const isKorean = s=>typeof s==='string' && s.length>=2 && s.length<=200 && /[가-힣]/.test(s) && !/[A-Za-z]/.test(s);
const isId = s=>typeof s==='string' && /^[a-z][a-z0-9_]{2,60}$/.test(s);
const isInt = (n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;

export function validateInscription(input){
  const x=snap(input,['id','zoneId','title','text','requiredLevel','silver','xp','clueTag','requiresRecord']);
  if(!x) return {ok:false,reason:'shape'};
  const canon=BY_ID.get(x.id);
  if(!canon) return {ok:false,reason:'unknown-id'};
  if(x.zoneId!==canon.zoneId||x.title!==canon.title||x.text!==canon.text||x.requiredLevel!==canon.requiredLevel||x.silver!==canon.silver||x.xp!==canon.xp||x.clueTag!==canon.clueTag||x.requiresRecord!==canon.requiresRecord)
    return {ok:false,reason:'spec-mismatch'};
  if(!ZONE_SET.has(x.zoneId)||!isKorean(x.title)||!isKorean(x.text)||!isInt(x.requiredLevel,1,30)||!isInt(x.silver,0,10000)||!isInt(x.xp,0,100000))
    return {ok:false,reason:'field'};
  return {ok:true,id:x.id};
}
export function validateCatalog(input=INSCRIPTIONS){
  const arr=snapArray(input,100);
  if(!arr||arr.length!==12) return {ok:false,reason:'count'};
  const seen=new Set(); let prevLevel=0;
  for(const item of arr){
    const v=validateInscription(item);
    if(!v.ok) return v;
    if(seen.has(v.id)) return {ok:false,reason:'duplicate'};
    seen.add(v.id);
    const c=BY_ID.get(v.id);
    if(c.requiredLevel<prevLevel) return {ok:false,reason:'level-order'};
    prevLevel=c.requiredLevel;
  }
  if(seen.size!==12) return {ok:false,reason:'missing'};
  return {ok:true,count:12};
}
export function getInscription(id){ const x=BY_ID.get(id); return x?{...x}:null; }
export function listInscriptions(zoneId){
  if(zoneId!==undefined && !ZONE_SET.has(zoneId)) return [];
  return INSCRIPTIONS.filter(x=>!zoneId||x.zoneId===zoneId).map(x=>({...x}));
}
// 영수증 장부 검사: 타 시스템 무시, inscription: 네임스페이스 위조는 fail-closed
function checkReceipts(receipts){
  const arr=snapArray(receipts,RECEIPT_LIMIT+100);
  if(!arr) return null;
  for(const r of arr){
    if(typeof r!=='string'||r.length>200) return null;
    if(r.startsWith('inscription:') && !BY_ID.has(r.slice('inscription:'.length))) return null;
  }
  return arr;
}
export function planRead(input){
  const x=snap(input,['inscriptionId','level','zoneId','records','receipts','silver','xp']);
  if(!x) return {ok:false,reason:'shape',silver:0,xp:0};
  const c=BY_ID.get(x.inscriptionId);
  if(!c) return {ok:false,reason:'unknown-id',silver:0,xp:0};
  if(!isInt(x.level,1,100)||!ZONE_SET.has(x.zoneId)||!isInt(x.silver,0,Number.MAX_SAFE_INTEGER)||!isInt(x.xp,0,Number.MAX_SAFE_INTEGER))
    return {ok:false,reason:'field',silver:0,xp:0};
  const records=snapArray(x.records??[],RECEIPT_LIMIT+100);
  const receipts=checkReceipts(x.receipts??[]);
  if(!records||records.some(r=>typeof r!=='string'||r.length>200)||!receipts)
    return {ok:false,reason:'ledger-shape',silver:0,xp:0};
  if(x.zoneId!==c.zoneId) return {ok:false,reason:'wrong-zone',silver:0,xp:0,requiredZone:c.zoneId};
  if(x.level<c.requiredLevel) return {ok:false,reason:'level-gate',silver:0,xp:0,requiredLevel:c.requiredLevel};
  if(c.requiresRecord && !records.includes(c.requiresRecord))
    return {ok:false,reason:'record-missing',silver:0,xp:0,requiresRecord:c.requiresRecord,grantsRecord:null};
  const receiptId=receiptIdFor(c.id);
  if(receipts.includes(receiptId))
    return {ok:true,duplicate:true,inscriptionId:c.id,title:c.title,text:c.text,silver:0,xp:0,receiptId,grantsRecord:null};
  if(receipts.length>=RECEIPT_LIMIT)
    return {ok:false,reason:'save-capacity',silver:0,xp:0};
  if(x.silver+c.silver>Number.MAX_SAFE_INTEGER||x.xp+c.xp>Number.MAX_SAFE_INTEGER)
    return {ok:false,reason:'save-capacity',silver:0,xp:0};
  return {ok:true,duplicate:false,inscriptionId:c.id,title:c.title,text:c.text,clueTag:c.clueTag,
    silver:c.silver,xp:c.xp,receiptId,grantsRecord:null,
    nextSilver:x.silver+c.silver,nextXp:x.xp+c.xp,nextReceipts:[...receipts,receiptId],
    atomicSave:'reward+receipt must be saved atomically'};
}
export function planProgress(input){
  const x=snap(input,['receipts']);
  if(!x) return {ok:false,reason:'shape'};
  const receipts=checkReceipts(x.receipts??[]);
  if(!receipts) return {ok:false,reason:'ledger-shape'};
  const read=INSCRIPTIONS.filter(c=>receipts.includes(receiptIdFor(c.id))).map(c=>c.id);
  return {ok:true,readCount:read.length,total:12,read,complete:read.length===12,
    next:INSCRIPTIONS.find(c=>!read.includes(c.id))?.id??null};
}
