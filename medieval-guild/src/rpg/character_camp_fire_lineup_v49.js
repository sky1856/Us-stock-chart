// OOO9: 모닥불 4직업 스탠딩 라인업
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

export const CAMP_LINEUP=Object.freeze([
 Object.freeze({classId:'warrior',labelKo:'전사',angleDeg:-42,radiusM:2.2,poseKo:'검을 무릎에 얹고 앉음',weaponHold:'resting_on_knee',breathPhase:0,gazeOffsetDeg:-4}),
 Object.freeze({classId:'mage',labelKo:'마법사',angleDeg:-14,radiusM:2.3,poseKo:'지팡이를 세워 기대앉음',weaponHold:'staff_upright',breathPhase:1.4,gazeOffsetDeg:3}),
 Object.freeze({classId:'rogue',labelKo:'도적',angleDeg:14,radiusM:2.2,poseKo:'단검을 돌리며 쪼그려 앉음',weaponHold:'dagger_idle',breathPhase:2.8,gazeOffsetDeg:-2}),
 Object.freeze({classId:'ranger',labelKo:'레인저',angleDeg:42,radiusM:2.3,poseKo:'활을 어깨에 걸치고 앉음',weaponHold:'bow_on_shoulder',breathPhase:4.2,gazeOffsetDeg:5}),
]);
const point=x=>{const r=x.angleDeg*Math.PI/180;return{x:Math.sin(r)*x.radiusM,z:Math.cos(r)*x.radiusM};};
export function validateCampLineup(raw=CAMP_LINEUP){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==4)return fail('catalog-shape');
 const classes=new Set();
 for(const [i,x] of c.entries()){const e=CAMP_LINEUP[i];if(!x||x.classId!==e.classId||!isKo(x.labelKo)||!isKo(x.poseKo)||!finiteIn(x.radiusM,1.5,3.5))return fail('catalog-entry');classes.add(x.classId);}
 if(classes.size!==4)return fail('class-coverage');
 for(let i=0;i<c.length;i++)for(let j=i+1;j<c.length;j++){const a=point(c[i]),b=point(c[j]);if(Math.hypot(a.x-b.x,a.z-b.z)<0.8)return fail('spacing');}
 return Object.freeze({ok:true,count:4});
}
export function planCampLineup(raw){
 const a=input(raw);if(!a||!finiteIn(a.timeMs,0,Number.MAX_SAFE_INTEGER)||typeof a.reducedMotion!=='boolean')return fail('input-shape');
 const amp=a.reducedMotion?0.01:0.03;
 const members=CAMP_LINEUP.map(x=>Object.freeze({...x,...point(x),breathOffsetM:Math.round(Math.sin(a.timeMs/900+x.breathPhase)*amp*1000)/1000}));
 return Object.freeze({ok:true,members:Object.freeze(members),fireAt:Object.freeze({x:0,z:0})});
}
