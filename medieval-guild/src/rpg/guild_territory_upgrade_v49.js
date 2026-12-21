// NNN1 길드 영지 시설 업그레이드 — 순수 로직/데이터. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP = 1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/, EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){
  if(v===null||typeof v==='string'||typeof v==='boolean')return v;
  if(typeof v==='number')return Number.isFinite(v)?v:undefined;
  if(typeof v!=='object'||d>9||seen.has(v))return undefined;
  seen.add(v); let out;
  if(Array.isArray(v)){
    if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}
    out=[];
    for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);
      if(!ds||!('value'in ds)){seen.delete(v);return undefined;}
      const x=snap(ds.value,d+1,seen); if(x===undefined){seen.delete(v);return undefined;} out.push(x);}
  }else{
    const p=Object.getPrototypeOf(v); if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}
    out={};
    for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);
      if(!ds||!('value'in ds)){seen.delete(v);return undefined;}
      const x=snap(ds.value,d+1,seen); if(x===undefined){seen.delete(v);return undefined;} out[k]=x;}
  }
  seen.delete(v); return out;
}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const fail=(reason,extra={})=>({ok:false,reason,silverCost:0,materialCost:0,...extra});
function ledger(raw,prefix){
  if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;
  const own=[];
  for(const r of raw){if(typeof r!=='string'||r.length>160)return null;
    if(r.startsWith(prefix))own.push(r);}
  if(new Set(raw).size!==raw.length)return null;
  return own;
}
const FACILITY_DEFS=[
  ['forge','대장간','제작 비용 감소',120,4,180],
  ['shrine','여신 성소','축복 지속 증가',100,3,150],
  ['library','도서관','경험치 획득 증가',90,3,160],
  ['warehouse','창고','보관 칸 증가',80,5,100],
];
export const GUILD_FACILITIES=Object.freeze(FACILITY_DEFS.map(([id,name,effectLabel,baseSilver,baseMat,effectStep])=>Object.freeze({
  id,name,effectLabel,
  levels:Object.freeze(Array.from({length:10},(_,i)=>Object.freeze({
    level:i+1,
    silverCost:Math.round(baseSilver*Math.pow(1.65,i)),
    materialCost:baseMat+i*2,
    guildLevelReq:1+Math.floor(i/2),
    effectBps:(i+1)*effectStep,
  }))),
})));
export function validateCatalog(raw=GUILD_FACILITIES){
  const c=snap(raw); if(!Array.isArray(c)||c.length!==4)return{ok:false,reason:'catalog-shape'};
  const ids=new Set();
  for(const f of c){
    if(!f||typeof f!=='object'||!ID.test(f.id)||ids.has(f.id))return{ok:false,reason:'facility-id'};
    ids.add(f.id);
    if(typeof f.name!=='string'||!/[가-힣]/.test(f.name)||/\d/.test(f.name))return{ok:false,reason:'facility-name'};
    if(typeof f.effectLabel!=='string'||!/[가-힣]/.test(f.effectLabel))return{ok:false,reason:'effect-label'};
    if(!Array.isArray(f.levels)||f.levels.length!==10)return{ok:false,reason:'levels'};
    let ps=0,pm=0,pe=0;
    for(let i=0;i<10;i++){const l=f.levels[i];
      if(!l||l.level!==i+1||!isInt(l.silverCost,1,10000000)||!isInt(l.materialCost,1,10000)||
         !isInt(l.guildLevelReq,1,20)||!isInt(l.effectBps,1,10000))return{ok:false,reason:'level-shape'};
      if(l.silverCost<=ps||l.materialCost<=pm||l.effectBps<=pe)return{ok:false,reason:'not-monotonic'};
      ps=l.silverCost;pm=l.materialCost;pe=l.effectBps;}
  }
  for(const [id] of FACILITY_DEFS)if(!ids.has(id))return{ok:false,reason:'missing-facility'};
  return{ok:true,count:4,maxLevel:10};
}
export function getFacility(id){return GUILD_FACILITIES.find(f=>f.id===id)||null;}
export function listFacilities(){return GUILD_FACILITIES.map(f=>({id:f.id,name:f.name,effectLabel:f.effectLabel,maxLevel:10}));}
export function planUpgrade(raw){
  const x=snap(raw);
  if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
  if('receiptId'in x)return fail('external-receipt');
  const f=getFacility(x.facilityId); if(!f)return fail('unknown-facility');
  if(!isInt(x.currentLevel,0,10)||!isInt(x.guildLevel,1,50)||!isInt(x.silver,0,Number.MAX_SAFE_INTEGER)||
     !isInt(x.materials,0,1000000)||typeof x.eventId!=='string'||!EVENT.test(x.eventId))return fail('invalid-input');
  const own=ledger(x.receipts,'guild_upgrade:'); if(!own)return fail('receipt-ledger');
  const nextLevel=x.currentLevel+1;
  const receipt=`guild_upgrade:${x.eventId}:${f.id}:${nextLevel}`;
  for(const r of own){
    const m=/^guild_upgrade:([A-Za-z0-9_-]+):([a-z_]+):(\d+)$/.exec(r);
    if(!m)return fail('receipt-forged');
    if(m[1]===x.eventId)return r===receipt
      ?{ok:true,duplicate:true,facilityId:f.id,nextLevel,silverCost:0,materialCost:0,receiptId:receipt}
      :fail('event-reuse');
  }
  if(x.currentLevel>=10)return fail('max-level');
  const spec=f.levels[nextLevel-1];
  if(x.guildLevel<spec.guildLevelReq)return fail('guild-level',{requiredGuildLevel:spec.guildLevelReq});
  if(x.silver<spec.silverCost)return fail('insufficient-silver',{silverCost:spec.silverCost});
  if(x.materials<spec.materialCost)return fail('insufficient-materials',{materialCost:spec.materialCost});
  if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
  return{ok:true,duplicate:false,facilityId:f.id,fromLevel:x.currentLevel,nextLevel,
    silverCost:spec.silverCost,materialCost:spec.materialCost,
    nextSilver:x.silver-spec.silverCost,nextMaterials:x.materials-spec.materialCost,
    effectBps:spec.effectBps,receiptId:receipt,
    atomicSave:'facility level, silver, materials and receipt must be saved atomically'};
}
export function planFacilityEffects(raw){
  const x=snap(raw);
  if(!x||typeof x!=='object'||Array.isArray(x))return{ok:false,reason:'invalid-input',effects:{}};
  const effects={}; let totalBps=0;
  for(const f of GUILD_FACILITIES){
    const lv=x[f.id]===undefined?0:x[f.id];
    if(!isInt(lv,0,10))return{ok:false,reason:'invalid-level',effects:{}};
    const bps=lv===0?0:f.levels[lv-1].effectBps;
    effects[f.id]=bps; totalBps+=bps;
  }
  for(const k of Object.keys(x))if(!getFacility(k))return{ok:false,reason:'unknown-facility',effects:{}};
  return{ok:true,effects,totalBps};
}
