export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN3 시즌 패스 — 순수 로직. 숫자는 테스트 가설, 본편·실기기 미검증.
export const SEASON_MILESTONES=Object.freeze(Array.from({length:30},(_,i)=>Object.freeze({
 tier:i+1,requiredXp:(i+1)*100,
 freeSilver:50+(i+1)*10,premiumSilver:150+(i+1)*30,
 freeItemId:i%5===4?`season_free_${i+1}`:null,
 premiumItemId:i%3===2?`season_premium_${i+1}`:null,
})));
export const SEASON_MISSIONS=Object.freeze([
 ['daily_login','일일 접속','daily',20,1],['daily_hunt','일일 사냥','daily',40,20],
 ['daily_craft','일일 제작','daily',30,3],['weekly_dungeon','주간 던전','weekly',150,5],
 ['weekly_boss','주간 보스','weekly',250,1],['weekly_guild','주간 길드','weekly',180,10],
].map(([id,name,cadence,xpReward,target])=>Object.freeze({id,name,cadence,xpReward,target})));
export function validateCatalog(rawM=SEASON_MILESTONES,rawQ=SEASON_MISSIONS){
 const m=snap(rawM),q=snap(rawQ);
 if(!Array.isArray(m)||m.length!==30||!Array.isArray(q)||q.length!==6)return{ok:false,reason:'catalog-shape'};
 let px=0,pf=0,pp=0;
 for(let i=0;i<30;i++){const x=m[i];
  if(!x||x.tier!==i+1||!isInt(x.requiredXp,1,1000000)||!isInt(x.freeSilver,0,1000000)||!isInt(x.premiumSilver,0,1000000))return{ok:false,reason:'milestone'};
  if(x.requiredXp<=px||x.freeSilver<=pf||x.premiumSilver<=pp||x.premiumSilver<x.freeSilver)return{ok:false,reason:'not-monotonic'};
  if(x.freeItemId!==null&&!ID.test(x.freeItemId))return{ok:false,reason:'item-id'};
  if(x.premiumItemId!==null&&!ID.test(x.premiumItemId))return{ok:false,reason:'item-id'};
  px=x.requiredXp;pf=x.freeSilver;pp=x.premiumSilver;}
 const ids=new Set();
 for(const x of q){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!['daily','weekly'].includes(x.cadence)||!isInt(x.xpReward,1,10000)||!isInt(x.target,1,10000))return{ok:false,reason:'mission'};ids.add(x.id);}
 return{ok:true,tiers:30,missions:6};
}
export function seasonTierForXp(xp){
 if(!isInt(xp,0,10000000))return null;
 let tier=0;for(const m of SEASON_MILESTONES)if(xp>=m.requiredXp)tier=m.tier;
 return tier;
}
const fail=(reason,extra={})=>({ok:false,reason,silverReward:0,xpReward:0,itemId:null,...extra});
export function planClaimMilestone(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 if(!['free','premium'].includes(x.track)||!isInt(x.tier,1,30)||!isInt(x.seasonXp,0,10000000)||typeof x.premiumOwned!=='boolean')return fail('invalid-input');
 const own=ledger(x.receipts,'season_pass:');if(!own)return fail('receipt-ledger');
 const receipt=`season_pass:${x.track}:${x.tier}`;
 for(const r of own){if(!/^season_pass:(free|premium):(\d+)$/.test(r))return fail('receipt-forged');
  if(r===receipt)return{ok:true,duplicate:true,silverReward:0,xpReward:0,itemId:null,receiptId:receipt};}
 const spec=SEASON_MILESTONES[x.tier-1];
 if(x.seasonXp<spec.requiredXp)return fail('xp-locked',{requiredXp:spec.requiredXp});
 if(x.track==='premium'&&!x.premiumOwned)return fail('premium-locked');
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 return{ok:true,duplicate:false,track:x.track,tier:x.tier,
  silverReward:x.track==='free'?spec.freeSilver:spec.premiumSilver,xpReward:0,
  itemId:x.track==='free'?spec.freeItemId:spec.premiumItemId,receiptId:receipt,
  atomicSave:'reward and receipt must be saved atomically'};
}
function isoWeeksInYear(y){const jan1=new Date(Date.UTC(y,0,1)).getUTCDay();const leap=(y%4===0&&y%100!==0)||y%400===0;return jan1===4||(leap&&jan1===3)?53:52;}
export function isValidPeriodKey(cadence,key){
 if(typeof key!=='string')return false;
 if(cadence==='daily'){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(key);if(!m)return false;
  const y=+m[1],mo=+m[2],d=+m[3],dt=new Date(Date.UTC(y,mo-1,d));
  return dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d;}
 if(cadence==='weekly'){const m=/^(\d{4})-W(\d{2})$/.exec(key);if(!m)return false;
  const y=+m[1],w=+m[2];return w>=1&&w<=isoWeeksInYear(y);}
 return false;
}
export function planClaimMission(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const mission=SEASON_MISSIONS.find(q=>q.id===x.missionId);
 if(!mission)return fail('unknown-mission');
 if(!isInt(x.progress,0,1000000)||!isValidPeriodKey(mission.cadence,x.periodKey))return fail('invalid-period');
 const own=ledger(x.receipts,'season_mission:');if(!own)return fail('receipt-ledger');
 const receipt=`season_mission:${mission.id}:${x.periodKey}`;
 for(const r of own){if(!/^season_mission:[a-z_]+:(\d{4}-\d{2}-\d{2}|\d{4}-W\d{2})$/.test(r))return fail('receipt-forged');
  if(r===receipt)return{ok:true,duplicate:true,silverReward:0,xpReward:0,itemId:null,receiptId:receipt};}
 if(x.progress<mission.target)return fail('incomplete',{target:mission.target});
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 return{ok:true,duplicate:false,missionId:mission.id,periodKey:x.periodKey,silverReward:0,
  xpReward:mission.xpReward,itemId:null,receiptId:receipt,atomicSave:'xp and receipt must be saved atomically'};
}
export function planSeasonProgress(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||!isInt(x.seasonXp,0,10000000))return{ok:false,reason:'invalid-input'};
 const tier=seasonTierForXp(x.seasonXp);
 const next=SEASON_MILESTONES.find(m=>m.requiredXp>x.seasonXp)||null;
 return{ok:true,tier,nextTier:next?next.tier:null,xpToNext:next?next.requiredXp-x.seasonXp:0,silverReward:0};
}
