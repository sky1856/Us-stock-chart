export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN6 펫 동료 — 순수 로직. 숫자는 테스트 가설, 본편·실기기 미검증.
export const PETS=Object.freeze([
 ['crow','잿빛 까마귀','gold_find',300,6],['mini_golem','소형 골렘','carry',120,14],
 ['ember_fox','불씨 여우','xp_find',180,8],['tide_sprite','물결 요정','heal',150,8],
 ['sand_beetle','모래 딱정벌레','material_find',220,10],['void_bat','공허 박쥐','crit',260,7],
].map(([id,name,buffKind,baseBuffBps,baseCapacity])=>Object.freeze({id,name,buffKind,baseBuffBps,baseCapacity})));
const BUFFS=new Set(['gold_find','carry','xp_find','heal','material_find','crit']);
export function validateCatalog(raw=PETS){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==6)return{ok:false,reason:'catalog-shape'};
 const ids=new Set();
 for(const x of c){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!BUFFS.has(x.buffKind)||!isInt(x.baseBuffBps,1,2000)||!isInt(x.baseCapacity,1,100))return{ok:false,reason:'pet'};ids.add(x.id);}
 return{ok:true,count:6};
}
export const getPet=id=>PETS.find(x=>x.id===id)||null;
export function petXpForLevel(level){return isInt(level,1,50)?level*level*20:null;}
export function petBuffBps(petId,level){const p=getPet(petId);if(!p||!isInt(level,1,50))return null;return p.baseBuffBps+(level-1)*20;}
export function petCapacity(petId,level){const p=getPet(petId);if(!p||!isInt(level,1,50))return null;return p.baseCapacity+Math.floor((level-1)/5)*2;}
const fail=(reason,extra={})=>({ok:false,reason,...extra});
export function planFeedPet(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const pet=getPet(x.petId);if(!pet)return fail('unknown-pet');
 if(!isInt(x.level,1,50)||!isInt(x.xp,0,10000000)||!isInt(x.feedCount,1,100)||!isInt(x.feedOwned,0,100000)||!EVENT.test(x.eventId||''))return fail('invalid-input');
 const own=ledger(x.receipts,'pet_feed:');if(!own)return fail('receipt-ledger');
 const receipt=`pet_feed:${x.eventId}:${pet.id}:${x.feedCount}`;
 for(const r of own){const m=/^pet_feed:([A-Za-z0-9_-]+):([a-z_]+):(\d+)$/.exec(r);if(!m)return fail('receipt-forged');
  if(m[1]===x.eventId)return r===receipt?{ok:true,duplicate:true,nextLevel:x.level,nextXp:x.xp,receiptId:receipt}:fail('event-reuse');}
 if(x.level>=50)return fail('max-level');
 if(x.feedOwned<x.feedCount)return fail('insufficient-feed');
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 let level=x.level,xp=x.xp+x.feedCount*25;
 while(level<50&&xp>=petXpForLevel(level)){xp-=petXpForLevel(level);level++;}
 if(level>=50)xp=0;
 return{ok:true,duplicate:false,petId:pet.id,nextLevel:level,nextXp:xp,feedConsumed:x.feedCount,
  nextFeedOwned:x.feedOwned-x.feedCount,buffBps:petBuffBps(pet.id,level),capacity:petCapacity(pet.id,level),
  receiptId:receipt,atomicSave:'pet growth, feed and receipt must be saved atomically'};
}
export function planPetLoot(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input',{pickedIds:[],totalValue:0});
 const pet=getPet(x.petId);if(!pet||!isInt(x.level,1,50)||!isInt(x.capacityUsed,0,1000))return fail('invalid-input',{pickedIds:[],totalValue:0});
 if(!Array.isArray(x.drops)||x.drops.length>200)return fail('drops-shape',{pickedIds:[],totalValue:0});
 const seen=new Set(),drops=[];
 for(const d of x.drops){
  if(!d||typeof d!=='object'||!ID.test(d.id)||seen.has(d.id)||!['gold','item','material'].includes(d.kind)||
     !isInt(d.value,0,1000000)||!isInt(d.weight,1,20))return fail('drop-shape',{pickedIds:[],totalValue:0});
  seen.add(d.id);drops.push(d);
 }
 const cap=petCapacity(pet.id,x.level);
 if(x.capacityUsed>cap)return fail('capacity-overflow',{pickedIds:[],totalValue:0});
 let remaining=cap-x.capacityUsed;
 const sorted=[...drops].sort((a,b)=>(b.value/b.weight-a.value/a.weight)||(b.value-a.value)||a.id.localeCompare(b.id));
 const picked=[];let totalValue=0,usedWeight=0;
 for(const d of sorted){if(d.weight<=remaining){picked.push(d.id);remaining-=d.weight;usedWeight+=d.weight;totalValue+=d.value;}}
 return{ok:true,petId:pet.id,capacity:cap,pickedIds:picked,usedWeight,totalValue,
  buffKind:pet.buffKind,buffBps:petBuffBps(pet.id,x.level)};
}
export function planPetBuff(raw){
 const x=snap(raw);if(!x||typeof x!=='object')return fail('invalid-input');
 const pet=getPet(x.petId);if(!pet||!isInt(x.level,1,50))return fail('invalid-input');
 return{ok:true,petId:pet.id,buffKind:pet.buffKind,buffBps:petBuffBps(pet.id,x.level),capacity:petCapacity(pet.id,x.level)};
}
