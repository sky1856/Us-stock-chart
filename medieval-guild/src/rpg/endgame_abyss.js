// 무한 심연 균열 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지.
// 아즈고라스 처치 전 잠금. 단계는 1~20으로 클램프.
import {drawRng} from './hero_classes.js';
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));const num=(v,d=0)=>(typeof v==='number'&&Number.isFinite(v)?v:d);
export const RIFT_MIN=1,RIFT_MAX=20;
export const ELITE_AFFIXES=Object.freeze([
 {id:'vampiric',name:'흡혈',effects:{lifeSteal:0.08}},{id:'fire_chain',name:'화염 사슬',effects:{fireChain:1}},
 {id:'frost_nova',name:'냉기 폭발',effects:{frostNova:1}},{id:'shielded',name:'방어막',effects:{shieldPct:0.2}},
 {id:'swift',name:'신속',effects:{speedPct:0.25}},{id:'brutal',name:'잔혹',effects:{atkPct:0.2}},
].map(a=>Object.freeze({...a,effects:Object.freeze(a.effects)})));
export function riftUnlocked(progress){return !!(progress&&progress.azgorasCleared);}
export function clampRiftLevel(level){return clamp(Math.floor(num(level,RIFT_MIN)),RIFT_MIN,RIFT_MAX);}
export function riftScaling(level,progress){if(!riftUnlocked(progress))return{locked:true,reason:'azgoras_not_cleared'};const lv=clampRiftLevel(level);
 return{locked:false,level:lv,hpMul:Math.round((1+(lv-1)*0.35)*100)/100,atkMul:Math.round((1+(lv-1)*0.18)*100)/100,
 rewardMul:Math.round((1+(lv-1)*0.25)*100)/100,eliteAffixes:lv>=15?3:lv>=8?2:lv>=3?1:0,legendaryChance:Math.min(0.5,0.03+lv*0.015)};}
export function rollEliteAffixes(level,rng){const count=level>=15?3:level>=8?2:level>=3?1:0;const pool=[...ELITE_AFFIXES];const out=[];for(let i=0;i<count;i++)out.push(pool.splice(Math.floor(drawRng(rng)*pool.length),1)[0]);return out;}
export function riftReward(level,rng){const lv=clampRiftLevel(level);const silver=Math.round((150+lv*60)*(0.9+drawRng(rng)*0.2));const legendary=drawRng(rng)<Math.min(0.5,0.03+lv*0.015);return{level:lv,silver,legendary,essence:Math.floor(lv/4)};}
// 순차 해금: 클리어한 최고 단계(bestRift·claimedLevels 중 큰 값)의 다음 단계까지만 기록 가능.
// nextRiftLevel 초과 단계는 기록·보상 없이 원본 progress 그대로 반환하고, 이미 클리어한
// 단계(<=최고 단계 또는 claimedLevels 포함) 재기록도 보상 0으로 차단한다. 차단 시 RNG 미소비.
function clearedBest(progress){const claimed=Array.isArray(progress.claimedLevels)?progress.claimedLevels:[];
 const fromClaimed=claimed.reduce((m,v)=>Number.isInteger(v)&&v>=RIFT_MIN&&v<=RIFT_MAX?Math.max(m,v):m,0);
 return Math.max(clamp(Math.floor(num(progress.bestRift)),0,RIFT_MAX),fromClaimed);}
export function nextRiftLevel(progress){if(!riftUnlocked(progress))return null;return clampRiftLevel(clearedBest(progress)+1);}
export function recordRiftClear(progress,level,rng){if(!riftUnlocked(progress))return{ok:false,reason:'locked',progress,reward:null};const lv=clampRiftLevel(level);
 const best=clearedBest(progress),next=clampRiftLevel(best+1);
 if(lv>next)return{ok:false,reason:'rift_level_locked',progress,reward:null,nextRiftLevel:next};
 const claimed=Array.isArray(progress.claimedLevels)?progress.claimedLevels:[];
 if(lv<=best||claimed.includes(lv))return{ok:true,alreadyClaimed:true,progress,reward:{silver:0,legendary:false,essence:0}};
 return{ok:true,alreadyClaimed:false,progress:{...progress,bestRift:lv,claimedLevels:[...claimed,lv]},reward:riftReward(lv,rng)};}
