// OOO7: 회화적 조명·안개 프리셋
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

export const LIGHTING_ZONES=Object.freeze([
 ['arden_town','아르덴 성',3400,6500,'#ffb45c','#5f7fa6',0.018,1.05],
 ['field','들판',3800,6800,'#ffc978','#6d87a8',0.012,1.0],
 ['catacombs','카타콤',3000,7200,'#ff9a3c','#465f7d',0.045,0.82],
 ['shrine','여신 성소',3600,6200,'#ffd9a0','#7d92b5',0.02,1.08],
 ['boss_arena','보스 아레나',3200,7600,'#ff8f4d','#3f5878',0.038,0.9],
].map(([id,labelKo,keyTempK,shadowTempK,keyColor,shadowColor,fogDensity,exposure])=>Object.freeze({id,labelKo,keyTempK,shadowTempK,keyColor,shadowColor,fogDensity,exposure,palette:Object.freeze({dominantPct:60,secondaryPct:30,accentPct:10})})));
const hex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
export function validateLightingCatalog(raw=LIGHTING_ZONES){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==5)return fail('catalog-shape');
 for(const [i,z] of c.entries()){const e=LIGHTING_ZONES[i];if(!z||z.id!==e.id||!isKo(z.labelKo)||!hex(z.keyColor)||!hex(z.shadowColor)||z.keyTempK>=z.shadowTempK||!finiteIn(z.fogDensity,0,0.08)||!finiteIn(z.exposure,0.5,1.3))return fail('catalog-entry');const p=z.palette;if(!p||p.dominantPct+p.secondaryPct+p.accentPct!==100||p.dominantPct!==60||p.secondaryPct!==30||p.accentPct!==10)return fail('palette-ratio');}
 return Object.freeze({ok:true,count:5});
}
export const getLightingZone=id=>LIGHTING_ZONES.find(z=>z.id===id)||null;
export function planLighting(raw){
 const a=input(raw);const z=a&&getLightingZone(a.zoneId);
 if(!z||typeof a.reducedFlash!=='boolean')return fail('input-shape');
 return Object.freeze({ok:true,zone:z,exposure:a.reducedFlash?Math.min(z.exposure,0.95):z.exposure,flashIntensity:a.reducedFlash?0.35:1});
}
