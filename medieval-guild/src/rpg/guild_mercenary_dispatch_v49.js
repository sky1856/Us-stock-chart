export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN2 용병 원정 파견 — 순수 로직. 숫자는 테스트 가설, 본편·실기기 미검증.
export const MERCENARIES=Object.freeze([
 ['korban','코르반','warrior',120],['ria','리아','ranger',110],['asel','아셀','mage',115],
 ['bram','브람','warrior',80],['sera','세라','mage',75],['garrick','개릭','rogue',85],
].map(([id,name,classId,basePower])=>Object.freeze({id,name,classId,basePower})));
export const DISPATCH_MISSIONS=Object.freeze([
 ['patrol_road','성문 순찰',1,20,120,60],['escort_cart','상단 호위',2,35,260,130],
 ['clear_cellar','지하실 토벌',4,55,520,260],['relic_scout','유적 정찰',8,80,980,480],
 ['abyss_probe','심연 탐사',12,120,1700,850],['dragon_watch','용의 둥지 감시',24,180,3600,1800],
].map(([id,name,hours,requiredPower,silverReward,xpReward])=>Object.freeze({id,name,hours,requiredPower,silverReward,xpReward})));
const CLASSES=new Set(['warrior','mage','rogue','ranger']);
export function validateCatalog(rawM=MERCENARIES,rawQ=DISPATCH_MISSIONS){
 const m=snap(rawM),q=snap(rawQ);
 if(!Array.isArray(m)||m.length!==6||!Array.isArray(q)||q.length!==6)return{ok:false,reason:'catalog-shape'};
 const ids=new Set();
 for(const x of m){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!CLASSES.has(x.classId)||!isInt(x.basePower,1,10000))return{ok:false,reason:'mercenary'};ids.add(x.id);}
 ids.clear();let ph=0,pr=0;
 for(const x of q){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!isInt(x.hours,1,72)||!isInt(x.requiredPower,1,100000)||!isInt(x.silverReward,1,1000000)||!isInt(x.xpReward,1,1000000))return{ok:false,reason:'mission'};if(x.hours<=ph||x.silverReward<=pr)return{ok:false,reason:'not-monotonic'};ids.add(x.id);ph=x.hours;pr=x.silverReward;}
 return{ok:true,mercenaries:6,missions:6};
}
export const getMercenary=id=>MERCENARIES.find(x=>x.id===id)||null;
export const getMission=id=>DISPATCH_MISSIONS.find(x=>x.id===id)||null;
export function successBpsFor(power,requiredPower){
 if(!isInt(power,0,1000000)||!isInt(requiredPower,1,1000000))return null;
 return Math.max(500,Math.min(9800,5000+Math.floor((power-requiredPower)*40)));
}
const fail=(reason,extra={})=>({ok:false,reason,silverReward:0,xpReward:0,...extra});
export function planDispatch(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const merc=getMercenary(x.mercenaryId),mission=getMission(x.missionId);
 if(!merc||!mission)return fail('unknown-id');
 if(!isInt(x.level,1,100)||!isInt(x.bonusPower,0,100000)||!isInt(x.startedAtMs,0,Number.MAX_SAFE_INTEGER)||!EVENT.test(x.eventId||''))return fail('invalid-input');
 const own=ledger(x.receipts,'mercenary_dispatch:');if(!own)return fail('receipt-ledger');
 const receipt=`mercenary_dispatch:${x.eventId}:${merc.id}:${mission.id}`;
 for(const r of own){const m=/^mercenary_dispatch:([A-Za-z0-9_-]+):([a-z_]+):([a-z_]+)$/.exec(r);if(!m)return fail('receipt-forged');
   if(m[1]===x.eventId)return r===receipt?{ok:true,duplicate:true,receiptId:receipt,silverReward:0,xpReward:0}:fail('event-reuse');}
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 const power=merc.basePower+x.level*5+x.bonusPower;
 const completesAtMs=x.startedAtMs+mission.hours*3600000;
 if(!Number.isSafeInteger(completesAtMs))return fail('time-overflow');
 return{ok:true,duplicate:false,mercenaryId:merc.id,missionId:mission.id,power,requiredPower:mission.requiredPower,
  successBps:successBpsFor(power,mission.requiredPower),startedAtMs:x.startedAtMs,completesAtMs,receiptId:receipt,
  completionRecord:`dispatch_complete:${x.eventId}:${merc.id}:${mission.id}`,
  atomicSave:'dispatch state and receipt must be saved atomically'};
}
export function planDispatchStatus(raw){
 const x=snap(raw);if(!x||typeof x!=='object')return{ok:false,reason:'invalid-input'};
 const mission=getMission(x.missionId);
 if(!mission||!isInt(x.startedAtMs,0,Number.MAX_SAFE_INTEGER)||!isInt(x.nowMs,0,Number.MAX_SAFE_INTEGER))return{ok:false,reason:'invalid-input'};
 const completesAtMs=x.startedAtMs+mission.hours*3600000;
 return{ok:true,complete:x.nowMs>=completesAtMs,completesAtMs,remainingMs:Math.max(0,completesAtMs-x.nowMs),silverReward:0,xpReward:0};
}
export function planClaimDispatch(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const merc=getMercenary(x.mercenaryId),mission=getMission(x.missionId);
 if(!merc||!mission||!EVENT.test(x.eventId||'')||!isInt(x.level,1,100)||!isInt(x.bonusPower,0,100000))return fail('invalid-input');
 if(typeof x.rngValue!=='number'||!(x.rngValue>=0&&x.rngValue<1))return fail('invalid-rng');
 if(!Array.isArray(x.records)||x.records.some(r=>typeof r!=='string'))return fail('invalid-records');
 const need=`dispatch_complete:${x.eventId}:${merc.id}:${mission.id}`;
 if(!x.records.includes(need))return fail('completion-record-missing',{requiresRecord:need});
 const own=ledger(x.receipts,'mercenary_claim:');if(!own)return fail('receipt-ledger');
 const receipt=`mercenary_claim:${x.eventId}:${merc.id}:${mission.id}`;
 for(const r of own){const m=/^mercenary_claim:([A-Za-z0-9_-]+):([a-z_]+):([a-z_]+)$/.exec(r);if(!m)return fail('receipt-forged');
   if(m[1]===x.eventId)return r===receipt?{ok:true,duplicate:true,silverReward:0,xpReward:0,receiptId:receipt}:fail('event-reuse');}
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 const power=merc.basePower+x.level*5+x.bonusPower, bps=successBpsFor(power,mission.requiredPower);
 const success=x.rngValue*10000<bps;
 return{ok:true,duplicate:false,success,successBps:bps,
  silverReward:success?mission.silverReward:Math.floor(mission.silverReward/4),
  xpReward:success?mission.xpReward:Math.floor(mission.xpReward/4),receiptId:receipt,grantsRecord:null,
  atomicSave:'reward and receipt must be saved atomically'};
}
