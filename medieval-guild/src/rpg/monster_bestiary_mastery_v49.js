export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN4 몬스터 도감 숙련도 — 순수 로직. 숫자는 테스트 가설, 본편·실기기 미검증.
export const BESTIARY_THRESHOLDS=Object.freeze([10,50,200]);
export const BESTIARY_MONSTERS=Object.freeze([
 ['ash_wolf','잿빛 늑대','beast'],['blood_bandit','피투성이 산적','humanoid'],
 ['fallen_guard','타락한 수호병','humanoid'],['grave_skeleton','무덤 해골','undead'],
 ['crypt_wraith','카타콤 망령','undead'],['sand_scorpion','모래 전갈','beast'],
 ['dune_raider','사구 약탈자','humanoid'],['relic_golem','유물 골렘','construct'],
 ['abyss_acolyte','심연 신도','humanoid'],['void_hound','공허 사냥개','demon'],
 ['obsidian_knight','흑요석 기사','demon'],['soul_eater','영혼 포식자','demon'],
].map(([id,name,species])=>Object.freeze({id,name,species,bonusBpsPerTier:species==='demon'?60:40})));
const SPECIES=new Set(['beast','humanoid','undead','construct','demon']);
export const MAX_TOTAL_BONUS_BPS=1500;
export function validateCatalog(raw=BESTIARY_MONSTERS){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==12)return{ok:false,reason:'catalog-shape'};
 const ids=new Set();
 for(const x of c){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!SPECIES.has(x.species)||!isInt(x.bonusBpsPerTier,1,200))return{ok:false,reason:'monster'};ids.add(x.id);}
 return{ok:true,count:12,thresholds:[...BESTIARY_THRESHOLDS]};
}
export const getMonster=id=>BESTIARY_MONSTERS.find(x=>x.id===id)||null;
export function masteryTierForKills(kills){
 if(!isInt(kills,0,1000000))return null;
 return BESTIARY_THRESHOLDS.filter(t=>kills>=t).length;
}
const fail=(reason,extra={})=>({ok:false,reason,...extra});
export function planRecordKill(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const mon=getMonster(x.monsterId);if(!mon)return fail('unknown-monster');
 if(!isInt(x.currentKills,0,999999)||!EVENT.test(x.defeatEventId||''))return fail('invalid-input');
 const own=ledger(x.receipts,'bestiary_kill:');if(!own)return fail('receipt-ledger');
 const receipt=`bestiary_kill:${x.defeatEventId}:${mon.id}`;
 for(const r of own){const m=/^bestiary_kill:([A-Za-z0-9_-]+):([a-z_]+)$/.exec(r);if(!m)return fail('receipt-forged');
  if(m[1]===x.defeatEventId)return r===receipt
   ?{ok:true,duplicate:true,monsterId:mon.id,nextKills:x.currentKills,tier:masteryTierForKills(x.currentKills),receiptId:receipt}
   :fail('event-reuse');}
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 const nextKills=x.currentKills+1;
 return{ok:true,duplicate:false,monsterId:mon.id,nextKills,
  tierBefore:masteryTierForKills(x.currentKills),tier:masteryTierForKills(nextKills),
  tierUp:masteryTierForKills(nextKills)>masteryTierForKills(x.currentKills),receiptId:receipt,
  atomicSave:'kill count and receipt must be saved atomically'};
}
export function planMastery(raw){
 const x=snap(raw);
 if(!x||typeof x!=='object'||Array.isArray(x))return{ok:false,reason:'invalid-input',totalBonusBps:0};
 const perMonster={},perSpecies={};let total=0;
 for(const k of Object.keys(x))if(!getMonster(k))return{ok:false,reason:'unknown-monster',totalBonusBps:0};
 for(const mon of BESTIARY_MONSTERS){
  const kills=x[mon.id]===undefined?0:x[mon.id];
  if(!isInt(kills,0,1000000))return{ok:false,reason:'invalid-kills',totalBonusBps:0};
  const tier=masteryTierForKills(kills),bonus=tier*mon.bonusBpsPerTier;
  perMonster[mon.id]={kills,tier,bonusBps:bonus};
  perSpecies[mon.species]=(perSpecies[mon.species]||0)+bonus;
  total+=bonus;
 }
 return{ok:true,perMonster,perSpecies,rawTotalBonusBps:total,totalBonusBps:Math.min(MAX_TOTAL_BONUS_BPS,total),capped:total>MAX_TOTAL_BONUS_BPS};
}
export function planNextThreshold(raw){
 const x=snap(raw);if(!x||typeof x!=='object')return fail('invalid-input');
 const mon=getMonster(x.monsterId);if(!mon||!isInt(x.currentKills,0,1000000))return fail('invalid-input');
 const next=BESTIARY_THRESHOLDS.find(t=>x.currentKills<t)||null;
 return{ok:true,monsterId:mon.id,tier:masteryTierForKills(x.currentKills),nextThreshold:next,
  killsToNext:next===null?0:next-x.currentKills};
}
