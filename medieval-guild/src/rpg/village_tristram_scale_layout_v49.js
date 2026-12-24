// OOO5: 마을 건물 스케일·광장 배치 데이터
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

export const PLAZA=Object.freeze({id:'central_plaza',labelKo:'중앙 광장',x:0,z:0,radiusM:14});
export const GROUND_ZONES=Object.freeze([
 Object.freeze({id:'stone',labelKo:'돌판',ratioPct:50}),
 Object.freeze({id:'dirt',labelKo:'흙길',ratioPct:30}),
 Object.freeze({id:'moss',labelKo:'이끼',ratioPct:20}),
]);
export const BUILDINGS=Object.freeze([
 ['inn','여관',-24,-18,12,10,2.8],['smithy','대장간',24,-16,11,9,2.6],['shrine','여신 성소',0,-34,14,12,3.0],
 ['market','시장',-26,14,13,10,2.5],['alchemist','연금술사',25,15,10,9,2.7],['guild_hall','길드 회관',-8,32,15,11,2.9],
 ['stable','마구간',18,34,12,9,2.5],['watchtower','망루',38,2,8,8,3.0],
].map(([id,labelKo,x,z,w,d,scale])=>Object.freeze({id,labelKo,x,z,widthM:w,depthM:d,scale,heightM:Math.round(4*scale*10)/10})));
export function validateVillageLayout(raw=BUILDINGS){
 const b=snap(raw);if(!Array.isArray(b)||b.length!==8)return fail('catalog-shape');
 if(GROUND_ZONES.reduce((s,z)=>s+z.ratioPct,0)!==100)return fail('ground-ratio');
 const ids=new Set();
 for(const x of b){
  if(!x||!isId(x.id)||!isKo(x.labelKo)||ids.has(x.id))return fail('building-id');ids.add(x.id);
  if(!finiteIn(x.scale,2.5,3.0)||!finiteIn(x.widthM,4,30)||!finiteIn(x.depthM,4,30)||!finiteIn(x.x,-80,80)||!finiteIn(x.z,-80,80))return fail('building-scale');
  if(Math.hypot(x.x-PLAZA.x,x.z-PLAZA.z)<PLAZA.radiusM+Math.max(x.widthM,x.depthM)/2)return fail('plaza-clearance');
 }
 for(let i=0;i<b.length;i++)for(let j=i+1;j<b.length;j++){
  const a=b[i],c=b[j];
  if(Math.abs(a.x-c.x)<(a.widthM+c.widthM)/2&&Math.abs(a.z-c.z)<(a.depthM+c.depthM)/2)return fail('building-overlap');
 }
 return Object.freeze({ok:true,buildings:8,plazaRadiusM:PLAZA.radiusM,groundTotalPct:100});
}
export function planLayoutSummary(){
 const v=validateVillageLayout();if(!v.ok)return v;
 return Object.freeze({ok:true,buildingCount:BUILDINGS.length,averageScale:Math.round(BUILDINGS.reduce((s,b)=>s+b.scale,0)/BUILDINGS.length*100)/100,plaza:PLAZA,groundZones:GROUND_ZONES});
}
export const listBuildings=()=>BUILDINGS;
