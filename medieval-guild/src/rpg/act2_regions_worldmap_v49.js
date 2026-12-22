// LLL1: 2막 6개 구역 월드맵
// 순수 로직/데이터 모듈. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.

export const VERIFICATION_LEVELS=Object.freeze({module:'module-qa-only',integration:'not-verified',device:'not-verified'});
const BAD=new Set(['__proto__','constructor','prototype']);
function snap(v,d=0){
 if(d>8) return {ok:false};
 if(v===null||typeof v==='string'||typeof v==='boolean') return {ok:true,value:v};
 if(typeof v==='number') return Number.isFinite(v)?{ok:true,value:v}:{ok:false};
 if(Array.isArray(v)){
   const keys=Reflect.ownKeys(v);
   if(keys.length!==v.length+1) return {ok:false};
   const out=[];
   for(let i=0;i<v.length;i++){
     const desc=Object.getOwnPropertyDescriptor(v,String(i));
     if(!desc||!('value' in desc)||!desc.enumerable) return {ok:false};
     const s=snap(desc.value,d+1); if(!s.ok) return {ok:false}; out.push(s.value);
   }
   return {ok:true,value:out};
 }
 if(typeof v==='object'){
   const proto=Object.getPrototypeOf(v);
   if(proto!==Object.prototype&&proto!==null) return {ok:false};
   const out={};
   for(const k of Reflect.ownKeys(v)){
     if(typeof k!=='string'||BAD.has(k)) return {ok:false};
     const desc=Object.getOwnPropertyDescriptor(v,k);
     if(!desc||!('value' in desc)||!desc.enumerable) return {ok:false};
     const s=snap(desc.value,d+1); if(!s.ok) return {ok:false}; out[k]=s.value;
   }
   return {ok:true,value:out};
 }
 return {ok:false};
}
const isId=v=>typeof v==='string'&&/^[a-z][a-z0-9_:-]{1,63}$/.test(v)&&!BAD.has(v);
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&v.length>=2&&v.length<=80;
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const fail=reason=>({ok:false,reason});
function deepFreeze(v){ if(v&&typeof v==='object'){ for(const x of Object.values(v)) deepFreeze(x); Object.freeze(v);} return v; }
function ledgerCheck(receipts,receiptId){
 if(!Array.isArray(receipts)||receipts.length>1000||receipts.some(x=>typeof x!=='string'||x.length>128)) return {ok:false,reason:'ledger-shape'};
 if(new Set(receipts).size!==receipts.length) return {ok:false,reason:'ledger-duplicate'};
 if(receipts.includes(receiptId)) return {ok:true,duplicate:true};
 if(receipts.length>=1000) return {ok:false,reason:'save-capacity'};
 return {ok:true,duplicate:false};
}

export const ACT2_REGIONS=deepFreeze([
 {id:'sandstorm_gate',name:'모래 폭풍 관문',x:0,y:0,levelMin:17,levelMax:20,unlock:{kind:'record',record:'boss_defeat:blood_lord'},neighbors:['oasis_outpost','forgotten_obelisk']},
 {id:'oasis_outpost',name:'오아시스 전초기지',x:18,y:-8,levelMin:18,levelMax:21,unlock:{kind:'region',region:'sandstorm_gate'},neighbors:['sandstorm_gate','red_wasteland']},
 {id:'forgotten_obelisk',name:'잊힌 오벨리스크',x:-22,y:14,levelMin:20,levelMax:24,unlock:{kind:'region',region:'sandstorm_gate'},neighbors:['sandstorm_gate','sunken_temple']},
 {id:'red_wasteland',name:'붉은 황무지',x:42,y:6,levelMin:22,levelMax:26,unlock:{kind:'region',region:'oasis_outpost'},neighbors:['oasis_outpost','scorpion_canyon']},
 {id:'sunken_temple',name:'가라앉은 태양신전',x:-38,y:34,levelMin:25,levelMax:29,unlock:{kind:'region',region:'forgotten_obelisk'},neighbors:['forgotten_obelisk','titan_arena']},
 {id:'scorpion_canyon',name:'전갈 협곡',x:66,y:28,levelMin:27,levelMax:31,unlock:{kind:'region',region:'red_wasteland'},neighbors:['red_wasteland','titan_arena']},
]);
export const TITAN_ARENA=deepFreeze({id:'titan_arena',name:'모래 거신 투기장',x:20,y:58,levelMin:30,levelMax:34,unlock:{kind:'all',regions:['sunken_temple','scorpion_canyon']},neighbors:['sunken_temple','scorpion_canyon']});
const ALL=[...ACT2_REGIONS,TITAN_ARENA];
export function validateCatalog(catalog=ACT2_REGIONS){
 const s=snap(catalog); if(!s.ok||!Array.isArray(s.value)||s.value.length!==6) return fail('catalog-shape');
 const ids=new Set(); let prev=0;
 for(const r of s.value){
  if(!r||typeof r!=='object'||Array.isArray(r)||!isId(r.id)||ids.has(r.id)||!isKo(r.name)) return fail('region-shape');
  if(!isInt(r.x,-1000,1000)||!isInt(r.y,-1000,1000)||!isInt(r.levelMin,1,100)||!isInt(r.levelMax,r.levelMin,100)) return fail('region-range');
  if(r.levelMin<prev) return fail('level-order'); prev=r.levelMin; ids.add(r.id);
  if(!Array.isArray(r.neighbors)||r.neighbors.length<1||r.neighbors.some(n=>!isId(n)||n===r.id)) return fail('neighbors');
  if(!r.unlock||typeof r.unlock!=='object') return fail('unlock');
 }
 return {ok:true,count:6};
}
export function getRegion(id){ if(!isId(id)) return null; const r=ALL.find(x=>x.id===id); return r?structuredClone(r):null; }
export function listRegions(){ return structuredClone(ACT2_REGIONS); }
export function planEnter(input){
 const s=snap(input); if(!s.ok||!s.value||typeof s.value!=='object'||Array.isArray(s.value)) return fail('input-shape');
 const {regionId,level,records=[],visited=[]}=s.value;
 const region=ALL.find(x=>x.id===regionId);
 if(!region) return fail('unknown-region');
 if(!isInt(level,1,100)) return fail('level-range');
 if(!Array.isArray(records)||records.some(x=>typeof x!=='string')||!Array.isArray(visited)||visited.some(x=>!isId(x))) return fail('state-shape');
 if(new Set(records).size!==records.length||new Set(visited).size!==visited.length) return fail('state-duplicate');
 const u=region.unlock; let unlocked=false;
 if(u.kind==='record') unlocked=records.includes(u.record);
 else if(u.kind==='region') unlocked=visited.includes(u.region);
 else if(u.kind==='all') unlocked=u.regions.every(x=>visited.includes(x));
 if(!unlocked) return {ok:false,reason:'locked',regionId};
 return {ok:true,regionId,recommended:level>=region.levelMin&&level<=region.levelMax,underLevel:level<region.levelMin};
}
export function regionDistance(a,b){
 const ra=ALL.find(x=>x.id===a),rb=ALL.find(x=>x.id===b);
 if(!ra||!rb) return null;
 return Math.round(Math.hypot(ra.x-rb.x,ra.y-rb.y)*10)/10;
}

