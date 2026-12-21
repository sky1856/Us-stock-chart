export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN5 외형 투영·염색 — 순수 로직. 숫자는 테스트 가설, 본편·실기기 미검증.
export const WARDROBE_SLOTS=Object.freeze(['face','hair','helm','chest','shoulder','gauntlet','belt','greave','cape','weapon','offhand']);
const SLOT_SET=new Set(WARDROBE_SLOTS);
const COS_DEFS=[
 ['helm_ash','잿빛 투구','helm',1],['helm_crown','심연 왕관','helm',20],
 ['chest_knight','기사 흉갑','chest',5],['chest_abyss','심연 흉갑','chest',25],
 ['cape_traveler','여행자 망토','cape',1],['cape_blood','피의 망토','cape',15],
 ['weapon_oath','맹세의 검','weapon',10],['weapon_void','공허의 검','weapon',30],
 ['hair_wind','바람 머리','hair',1],['face_scar','흉터 얼굴','face',1],
 ['shoulder_wolf','늑대 견갑','shoulder',8],['gauntlet_iron','철 건틀릿','gauntlet',3],
 ['belt_guild','길드 벨트','belt',3],['greave_desert','사막 각반','greave',12],
 ['offhand_tome','고대 마도서','offhand',10],['offhand_shield','아르덴 방패','offhand',5],
 ['chest_oasis','오아시스 의복','chest',12],['cape_goddess','여신 망토','cape',20],
];
export const COSMETICS=Object.freeze(COS_DEFS.map(([id,name,slot,unlockLevel])=>Object.freeze({id,name,slot,unlockLevel,cosmeticOnly:true})));
const PALETTE_NAMES=['잿빛','피빛','황금빛','은빛','심연빛','숲빛','바다빛','모래빛','눈빛','불꽃빛','달빛','별빛','장미빛','청동빛','옥빛','자수정빛','흑요석빛','상아빛','진홍빛','청록빛','보랏빛','호박빛','백은빛','검은빛'];
export const DYE_PALETTES=Object.freeze(PALETTE_NAMES.map((name,i)=>Object.freeze({
 id:`dye_${String(i+1).padStart(2,'0')}`,name,
 hex:'#'+((0x3a2a1a+i*0x0b1c2d)%0xffffff).toString(16).padStart(6,'0'),
 unlockLevel:1+Math.floor(i/3),dyeCostSilver:20+i*5,
})));
export function validateCatalog(rawC=COSMETICS,rawP=DYE_PALETTES){
 const c=snap(rawC),p=snap(rawP);
 if(!Array.isArray(c)||c.length!==18||!Array.isArray(p)||p.length!==24)return{ok:false,reason:'catalog-shape'};
 const ids=new Set();
 for(const x of c){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!SLOT_SET.has(x.slot)||!isInt(x.unlockLevel,1,100)||x.cosmeticOnly!==true)return{ok:false,reason:'cosmetic'};ids.add(x.id);}
 ids.clear();
 for(const x of p){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!/^#[0-9a-f]{6}$/.test(x.hex)||!isInt(x.unlockLevel,1,100)||!isInt(x.dyeCostSilver,1,100000))return{ok:false,reason:'palette'};ids.add(x.id);}
 return{ok:true,cosmetics:18,palettes:24};
}
export const getCosmetic=id=>COSMETICS.find(x=>x.id===id)||null;
export const getPalette=id=>DYE_PALETTES.find(x=>x.id===id)||null;
function idList(raw,known){if(!Array.isArray(raw)||raw.length>1000)return null;const s=new Set();
 for(const v of raw){if(typeof v!=='string'||!known(v)||s.has(v))return null;s.add(v);}return s;}
const fail=(reason,extra={})=>({ok:false,reason,silverCost:0,...extra});
export function planUnlockCosmetic(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const cos=getCosmetic(x.cosmeticId);if(!cos)return fail('unknown-cosmetic');
 if(!isInt(x.level,1,100))return fail('invalid-input');
 const owned=idList(x.ownedCosmeticIds,getCosmetic);if(!owned)return fail('owned-shape');
 if(owned.has(cos.id))return{ok:true,duplicate:true,cosmeticId:cos.id,silverCost:0};
 if(x.level<cos.unlockLevel)return fail('level-locked',{requiredLevel:cos.unlockLevel});
 return{ok:true,duplicate:false,cosmeticId:cos.id,slot:cos.slot,silverCost:0,
  nextOwnedCosmeticIds:[...owned,cos.id],atomicSave:'unlock must be saved atomically with its source'};
}
export function planApplyTransmog(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 const cos=getCosmetic(x.cosmeticId);if(!cos)return fail('unknown-cosmetic');
 if(x.slot!==cos.slot)return fail('slot-mismatch',{expectedSlot:cos.slot});
 const owned=idList(x.ownedCosmeticIds,getCosmetic);if(!owned)return fail('owned-shape');
 if(!owned.has(cos.id))return fail('not-owned');
 const palette=x.paletteId===null?null:getPalette(x.paletteId);
 if(x.paletteId!==null&&!palette)return fail('unknown-palette');
 if(palette){const ownedP=idList(x.ownedPaletteIds,getPalette);if(!ownedP)return fail('owned-shape');
  if(!ownedP.has(palette.id))return fail('palette-not-owned');}
 return{ok:true,slot:cos.slot,cosmeticId:cos.id,paletteId:palette?palette.id:null,
  cosmeticOnly:true,affectsStats:false,silverCost:0,
  note:cos.slot==='cape'?'cape is cosmetic-only and must not become a saved equipment slot':null};
}
export function planDye(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const cos=getCosmetic(x.cosmeticId),pal=getPalette(x.paletteId);
 if(!cos||!pal)return fail('unknown-id');
 if(!isInt(x.level,1,100)||!isInt(x.silver,0,Number.MAX_SAFE_INTEGER)||!EVENT.test(x.eventId||''))return fail('invalid-input');
 const owned=idList(x.ownedCosmeticIds,getCosmetic);if(!owned||!owned.has(cos.id))return fail('not-owned');
 const own=ledger(x.receipts,'wardrobe_dye:');if(!own)return fail('receipt-ledger');
 const receipt=`wardrobe_dye:${x.eventId}:${cos.id}:${pal.id}`;
 for(const r of own){const m=/^wardrobe_dye:([A-Za-z0-9_-]+):([a-z_]+):([a-z0-9_]+)$/.exec(r);if(!m)return fail('receipt-forged');
  if(m[1]===x.eventId)return r===receipt?{ok:true,duplicate:true,silverCost:0,receiptId:receipt}:fail('event-reuse');}
 if(x.level<pal.unlockLevel)return fail('level-locked',{requiredLevel:pal.unlockLevel});
 if(x.silver<pal.dyeCostSilver)return fail('insufficient-silver',{silverCost:pal.dyeCostSilver});
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 return{ok:true,duplicate:false,cosmeticId:cos.id,paletteId:pal.id,hex:pal.hex,
  silverCost:pal.dyeCostSilver,nextSilver:x.silver-pal.dyeCostSilver,receiptId:receipt,
  atomicSave:'dye, silver and receipt must be saved atomically'};
}
