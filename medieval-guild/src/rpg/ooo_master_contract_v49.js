// OOO10: OOO 전체 교차 무결성 계약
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

export const OOO_MODULES=Object.freeze([
 ['OOO1','town_portal_scroll_v49.js','portal'],['OOO2','d1_shortcut_gates_v49.js','shortcut'],
 ['OOO3','d1_ambush_room_boss_v49.js','ambush'],['OOO4','bag_field_3d_equip_sync_v49.js','equip-sync'],
 ['OOO5','village_tristram_scale_layout_v49.js','village-layout'],['OOO6','armor_tier_silhouette_v49.js','armor'],
 ['OOO7','painterly_lighting_presets_v49.js','lighting'],['OOO8','dungeon_doorway_chokepoint_v49.js','chokepoint'],
 ['OOO9','character_camp_fire_lineup_v49.js','camp-lineup'],
].map(([id,file,category])=>Object.freeze({id,file,category})));
export const OOO_LIMITS=Object.freeze({saveMaxChars:100000,ledgerMax:1000,classes:Object.freeze(['warrior','mage','rogue','ranger']),bossRecord:'boss_defeat:blood_lord',capeCosmeticOnly:true});
export function validateOooManifest(raw=OOO_MODULES){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==9)return fail('manifest-shape');
 const files=new Set();
 for(const [i,x] of c.entries()){const e=OOO_MODULES[i];if(!x||x.id!==e.id||x.file!==e.file||x.category!==e.category)return fail('manifest-entry');if(files.has(x.file))return fail('duplicate-file');files.add(x.file);}
 return Object.freeze({ok:true,count:9});
}
export function planOooContract(raw){
 const a=input(raw);if(!a)return fail('input-shape');
 const m=validateOooManifest(a.manifest);if(!m.ok)return m;
 if(!Number.isSafeInteger(a.saveChars)||a.saveChars<0||!Number.isSafeInteger(a.ledgerCount)||a.ledgerCount<0)return fail('input-shape');
 if(a.saveChars>OOO_LIMITS.saveMaxChars||a.ledgerCount>OOO_LIMITS.ledgerMax)return fail('save-capacity');
 const own=ownReceipts(a.receipts,'ambush_reward:',/^ambush_reward:[A-Za-z0-9:_-]+$/);if(!own)return fail('receipt-shape');
 if(new Set(own).size!==own.length)return fail('duplicate-receipt');
 return Object.freeze({ok:true,moduleCount:9,saveChars:a.saveChars,ledgerCount:a.ledgerCount,limits:OOO_LIMITS});
}
export function planOooGate(raw){
 const a=input(raw);if(!a||typeof a.moduleQaPassed!=='boolean'||typeof a.integrationVerified!=='boolean'||typeof a.deviceVerified!=='boolean')return fail('input-shape');
 return Object.freeze({ok:true,moduleReady:a.moduleQaPassed,integrationReady:a.moduleQaPassed&&a.integrationVerified,releaseReady:a.moduleQaPassed&&a.integrationVerified&&a.deviceVerified});
}
