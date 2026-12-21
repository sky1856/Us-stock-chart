// OOO6: 방어구 3단계 실루엣 프리셋
// 순수 로직/데이터 모듈. DOM·Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.

export const VERIFICATION_LEVELS=Object.freeze({module:'module-qa',integration:'unverified',device:'unverified'});
const fail=(reason,extra={})=>Object.freeze({ok:false,reason,...extra});
function snap(v,d=0,seen=new Set()){
 if(v===null||typeof v==='string'||typeof v==='boolean')return v;
 if(typeof v==='number')return Number.isFinite(v)?v:undefined;
 if(typeof v!=='object'||d>8||seen.has(v))return undefined;
 seen.add(v);
 if(Array.isArray(v)){
  if(Object.keys(v).length!==v.length)return undefined;
  const out=[];
  for(let i=0;i<v.length;i++){const desc=Object.getOwnPropertyDescriptor(v,i);if(!desc||!('value'in desc))return undefined;const s=snap(desc.value,d+1,seen);if(s===undefined)return undefined;out.push(s);}
  seen.delete(v);return out;
 }
 const proto=Object.getPrototypeOf(v);if(proto!==Object.prototype&&proto!==null)return undefined;
 const out={};
 for(const k of Object.keys(v)){
  if(['__proto__','constructor','prototype'].includes(k))return undefined;
  const desc=Object.getOwnPropertyDescriptor(v,k);if(!desc||!('value'in desc))return undefined;
  const s=snap(desc.value,d+1,seen);if(s===undefined)return undefined;out[k]=s;
 }
 seen.delete(v);return out;
}
const input=v=>{const s=snap(v);return s&&typeof s==='object'&&!Array.isArray(s)?s:null;};
const isId=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,80}$/.test(v);
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&v.length<=80;
const finiteIn=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
function ownReceipts(receipts,prefix,pattern){
 if(!Array.isArray(receipts)||receipts.length>1000)return null;
 const own=[];
 for(const r of receipts){if(typeof r!=='string'||r.length>120)return null;if(r.startsWith(prefix)){if(!pattern.test(r))return null;own.push(r);}}
 return own;
}

export const ARMOR_TIERS=Object.freeze([
 Object.freeze({id:'cloth',labelKo:'천 누더기',order:1,classes:Object.freeze(['warrior','mage','rogue','ranger']),shoulderScale:0.85,capeLengthM:0.7,helmStyle:'hood',desktopVerts:4200,mobileVerts:2100}),
 Object.freeze({id:'leather_chain',labelKo:'가죽·사슬',order:2,classes:Object.freeze(['warrior','rogue','ranger']),shoulderScale:1.05,capeLengthM:0.95,helmStyle:'cap',desktopVerts:6800,mobileVerts:3400}),
 Object.freeze({id:'full_plate',labelKo:'중갑 풀 플레이트',order:3,classes:Object.freeze(['warrior']),shoulderScale:1.35,capeLengthM:1.2,helmStyle:'great_helm',desktopVerts:9800,mobileVerts:4900}),
]);
export function validateArmorCatalog(raw=ARMOR_TIERS){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==3)return fail('catalog-shape');
 for(const [i,x] of c.entries()){const e=ARMOR_TIERS[i];if(!x||x.id!==e.id||x.order!==i+1||!isKo(x.labelKo)||x.mobileVerts>x.desktopVerts||!finiteIn(x.shoulderScale,0.5,1.6))return fail('catalog-entry');}
 if(!(c[0].shoulderScale<c[1].shoulderScale&&c[1].shoulderScale<c[2].shoulderScale))return fail('silhouette-order');
 return Object.freeze({ok:true,count:3});
}
export const getArmorTier=id=>ARMOR_TIERS.find(x=>x.id===id)||null;
export function planSilhouette(raw){
 const a=input(raw);const tier=a&&getArmorTier(a.tierId);
 if(!tier||!['warrior','mage','rogue','ranger'].includes(a.classId)||!['desktop','mobile'].includes(a.quality))return fail('input-shape');
 if(!tier.classes.includes(a.classId))return fail('class-not-allowed');
 return Object.freeze({ok:true,tierId:tier.id,classId:a.classId,quality:a.quality,verts:a.quality==='mobile'?tier.mobileVerts:tier.desktopVerts,blocks:Object.freeze({shoulderScale:tier.shoulderScale,capeLengthM:tier.capeLengthM,capeCosmeticOnly:true,helmStyle:tier.helmStyle})});
}
