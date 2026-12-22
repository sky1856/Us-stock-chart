export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN7 낚시·채집·채광 — 순수 로직. 숫자는 테스트 가설, 본편·실기기 미검증.
export const GATHER_SPOTS=Object.freeze([
 ['arden_river','아르덴 강가','fishing',1,5,'river_fish'],['oasis_pool','오아시스 연못','fishing',12,8,'oasis_fish'],
 ['abyss_lake','심연 호수','fishing',30,12,'abyss_fish'],
 ['herb_meadow','약초 들판','herbalism',1,4,'healing_herb'],['desert_bloom','사막 꽃밭','herbalism',12,7,'desert_bloom'],
 ['void_garden','공허 정원','herbalism',30,11,'void_petal'],
 ['copper_vein','구리 광맥','mining',1,6,'copper_ore'],['obsidian_vein','흑요석 광맥','mining',18,10,'obsidian_ore'],
 ['starmetal_vein','별철 광맥','mining',35,14,'starmetal_ore'],
].map(([id,name,kind,unlockLevel,staminaCost,itemId])=>Object.freeze({id,name,kind,unlockLevel,staminaCost,itemId})));
const KINDS=new Set(['fishing','herbalism','mining']);
export function validateCatalog(raw=GATHER_SPOTS){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==9)return{ok:false,reason:'catalog-shape'};
 const ids=new Set(),counts={};
 for(const x of c){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!KINDS.has(x.kind)||!isInt(x.unlockLevel,1,100)||!isInt(x.staminaCost,1,100)||!ID.test(x.itemId))return{ok:false,reason:'spot'};ids.add(x.id);counts[x.kind]=(counts[x.kind]||0)+1;}
 if(counts.fishing!==3||counts.herbalism!==3||counts.mining!==3)return{ok:false,reason:'kind-count'};
 return{ok:true,count:9};
}
export const getSpot=id=>GATHER_SPOTS.find(x=>x.id===id)||null;
const fail=(reason,extra={})=>({ok:false,reason,itemId:null,quantity:0,staminaCost:0,...extra});
export function planGather(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const spot=getSpot(x.spotId);if(!spot)return fail('unknown-spot');
 if(!isInt(x.level,1,100)||!isInt(x.toolTier,0,5)||!isInt(x.stamina,0,10000)||!EVENT.test(x.eventId||''))return fail('invalid-input');
 if(typeof x.rngValue!=='number'||!(x.rngValue>=0&&x.rngValue<1))return fail('invalid-rng');
 const own=ledger(x.receipts,'gather:');if(!own)return fail('receipt-ledger');
 const receipt=`gather:${x.eventId}:${spot.id}`;
 for(const r of own){const m=/^gather:([A-Za-z0-9_-]+):([a-z_]+)$/.exec(r);if(!m)return fail('receipt-forged');
  if(m[1]===x.eventId)return r===receipt?{ok:true,duplicate:true,itemId:null,quantity:0,staminaCost:0,receiptId:receipt}:fail('event-reuse');}
 if(x.level<spot.unlockLevel)return fail('level-locked',{requiredLevel:spot.unlockLevel});
 if(x.stamina<spot.staminaCost)return fail('insufficient-stamina',{staminaCost:spot.staminaCost});
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 const qualityBps=Math.min(9500,3000+x.toolTier*800+Math.min(2000,(x.level-spot.unlockLevel)*50));
 const rollBps=Math.floor(x.rngValue*10000);
 const success=rollBps<qualityBps;
 const rare=success&&rollBps<500;
 const quantity=success?(rare?3:(rollBps<qualityBps/2?2:1)):0;
 return{ok:true,duplicate:false,spotId:spot.id,kind:spot.kind,success,rare,qualityBps,
  itemId:success?spot.itemId:null,quantity,staminaCost:spot.staminaCost,
  nextStamina:x.stamina-spot.staminaCost,receiptId:receipt,
  atomicSave:'yield, stamina and receipt must be saved atomically'};
}
export function planSpotAccess(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||!isInt(x.level,1,100))return{ok:false,reason:'invalid-input',spots:[]};
 return{ok:true,spots:GATHER_SPOTS.map(s=>({id:s.id,name:s.name,kind:s.kind,unlocked:x.level>=s.unlockLevel,unlockLevel:s.unlockLevel}))};
}
