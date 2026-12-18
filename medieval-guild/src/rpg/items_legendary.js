// 전설·세트·랜덤 옵션 아이템 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지.
// 쿨감/흡혈 상한은 옵션+세트+보석 합산 최종값에 적용한다.
import {drawRng} from './hero_classes.js';
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));const num=(v,d=0)=>(typeof v==='number'&&Number.isFinite(v)?v:d);
export const GRADES=Object.freeze({common:{name:'일반',color:'gray',affixes:0},magic:{name:'마법',color:'blue',affixes:2},rare:{name:'희귀',color:'yellow',affixes:4},legendary:{name:'전설',color:'orange',affixes:5},set:{name:'세트',color:'green',affixes:4}});
export const SLOTS=Object.freeze(['weapon','helm','armor','gloves','ring','boots','relic']);
const I=(id,name,slot,grade,setId)=>Object.freeze({id,name,slot,grade,setId:setId||null,sockets:grade==='legendary'||grade==='set'?2:grade==='rare'?1:0});
export const LEGENDARY_ITEMS=Object.freeze([
 I('leg_bishop_crozier','말라카의 주교 지팡이','weapon','legendary'),I('leg_blood_chalice','카르밀라의 피의 성배','relic','legendary'),I('leg_abyss_crown','아즈고라스의 심연 왕관','helm','legendary'),
 I('leg_ash_blade','잿빛 군주의 검','weapon','legendary'),I('leg_ember_heart','잔불 심장','relic','legendary'),I('leg_shadow_boots','그림자 춤 장화','boots','legendary'),
 I('set_knight_helm','잿빛 기사단 투구','helm','set','ash_knight_set'),I('set_knight_armor','잿빛 기사단 갑옷','armor','set','ash_knight_set'),I('set_knight_gloves','잿빛 기사단 장갑','gloves','set','ash_knight_set'),I('set_knight_boots','잿빛 기사단 부츠','boots','set','ash_knight_set'),
 I('set_flame_ring','심연의 불꽃 반지','ring','set','abyss_flame_set'),I('set_flame_armor','심연의 불꽃 로브','armor','set','abyss_flame_set'),I('set_flame_gloves','심연의 불꽃 장갑','gloves','set','abyss_flame_set'),I('set_flame_relic','심연의 불꽃 성물','relic','set','abyss_flame_set'),
 I('set_shadow_helm','그림자 길드 후드','helm','set','shadow_guild_set'),I('set_shadow_gloves','그림자 길드 장갑','gloves','set','shadow_guild_set'),I('set_shadow_boots','그림자 길드 부츠','boots','set','shadow_guild_set'),I('set_shadow_ring','그림자 길드 반지','ring','set','shadow_guild_set'),
 I('rare_salt_sword','소금강철 검','weapon','rare'),I('rare_tide_armor','조수 갑옷','armor','rare'),I('magic_ember_ring','잔불 반지','ring','magic'),I('magic_wind_boots','바람 부츠','boots','magic'),
 I('common_rusty_dagger','녹슨 단검','weapon','common'),I('common_cloth_helm','천 두건','helm','common'),I('rare_bone_gloves','뼈 장갑','gloves','rare'),I('rare_salt_relic','소금 성물','relic','rare'),
]);
const BY=new Map(LEGENDARY_ITEMS.map(i=>[i.id,i]));export const getItem=id=>BY.get(id)||null;
export const AFFIX_POOL=Object.freeze([
 {key:'atk',min:2,max:12},{key:'critChance',min:0.01,max:0.06},{key:'critDamage',min:0.05,max:0.35},
 {key:'lifeSteal',min:0.01,max:0.05},{key:'cooldownReduction',min:0.02,max:0.1},{key:'moveSpeed',min:0.02,max:0.08},
 {key:'def',min:2,max:10},{key:'maxHp',min:10,max:60},
].map(a=>Object.freeze(a)));
// 같은 시드 RNG를 넘기면 같은 옵션 재현. 접사 키 중복 없음.
export function rollAffixes(grade,rng){const g=GRADES[grade];if(!g)return[];const pool=[...AFFIX_POOL];const out=[];for(let n=0;n<g.affixes&&pool.length;n++){const idx=Math.floor(drawRng(rng)*pool.length);const a=pool.splice(idx,1)[0];const v=a.min+drawRng(rng)*(a.max-a.min);out.push({key:a.key,value:Math.round(v*1000)/1000});}return out;}
export function rollItem(itemId,rng){const base=getItem(itemId);if(!base)return null;return{...base,affixes:rollAffixes(base.grade,rng),gems:[]};}
export const SET_BONUSES=Object.freeze({
 ash_knight_set:Object.freeze({2:Object.freeze({def:8,maxHp:50}),4:Object.freeze({def:16,lifeSteal:0.04})}),
 abyss_flame_set:Object.freeze({2:Object.freeze({atk:10,cooldownReduction:0.08}),4:Object.freeze({atk:22,cooldownReduction:0.15})}),
 shadow_guild_set:Object.freeze({2:Object.freeze({critChance:0.05,moveSpeed:0.06}),4:Object.freeze({critChance:0.1,critDamage:0.3})}),
});
// 같은 장비 중복 참조(instanceId 동일 또는 id 동일)는 1개로만 센다.
export function setCounts(equipped){const seen=new Set();const counts={};for(const it of equipped||[]){if(!it||!it.setId)continue;const key=it.instanceId||it.id;if(seen.has(key))continue;seen.add(key);counts[it.setId]=(counts[it.setId]||0)+1;}return counts;}
export function setBonusStats(equipped){const out={};for(const[setId,count]of Object.entries(setCounts(equipped))){const table=SET_BONUSES[setId];if(!table)continue;for(const need of[2,4])if(count>=need)for(const[k,v]of Object.entries(table[need]))out[k]=(out[k]||0)+v;}return out;}
export const GEMS=Object.freeze({ruby:Object.freeze({name:'루비',effects:Object.freeze({atk:8})}),sapphire:Object.freeze({name:'사파이어',effects:Object.freeze({maxMp:30,cooldownReduction:0.05})}),emerald:Object.freeze({name:'에메랄드',effects:Object.freeze({critChance:0.03,moveSpeed:0.04})}),diamond:Object.freeze({name:'다이아몬드',effects:Object.freeze({def:6,lifeSteal:0.02})})});
// 장착/추출은 새 item 반환. 실패 시 입력 item 그대로(보석 무증가).
export function socketGem(item,gemId){if(!item||!GEMS[gemId])return{ok:false,reason:'unknown_gem',item};const gems=item.gems||[];if(gems.length>=(item.sockets||0))return{ok:false,reason:'no_socket',item};return{ok:true,item:{...item,gems:[...gems,gemId]}};}
export function extractGem(item,index){const gems=(item&&item.gems)||[];if(!item||index<0||index>=gems.length)return{ok:false,reason:'no_gem',item,gemId:null};const next=[...gems];const[gemId]=next.splice(index,1);return{ok:true,item:{...item,gems:next},gemId};}
export const STAT_CAPS=Object.freeze({cooldownReduction:0.4,lifeSteal:0.12,critChance:0.75,moveSpeed:0.5});
export function totalStats(equipped){const out={};const add=(k,v)=>{out[k]=(out[k]||0)+num(v);};const seen=new Set();
 for(const it of equipped||[]){if(!it)continue;const key=it.instanceId||it.id;if(seen.has(key))continue;seen.add(key);for(const a of it.affixes||[])add(a.key,a.value);for(const g of it.gems||[])if(GEMS[g])for(const[k,v]of Object.entries(GEMS[g].effects))add(k,v);}
 for(const[k,v]of Object.entries(setBonusStats(equipped)))add(k,v);
 for(const[k,cap]of Object.entries(STAT_CAPS))if(out[k]!==undefined)out[k]=Math.min(out[k],cap);
 for(const k of Object.keys(out))out[k]=Math.round(out[k]*1000)/1000;return out;}
