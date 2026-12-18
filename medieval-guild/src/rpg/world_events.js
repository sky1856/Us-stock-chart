// 돌발 사건 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지.
// 보상 1회: claimedIds에 사건 id가 있으면 재지급 차단. 제한시간 경계는 <= 포함.
import {drawRng} from './hero_classes.js';
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));const num=(v,d=0)=>(typeof v==='number'&&Number.isFinite(v)?v:d);
export const GOBLIN=Object.freeze({id:'treasure_goblin',name:'보물 고블린',timeLimitSec:45,silverMin:300,silverMax:700,legendaryWeight:0.25});
export function spawnGoblin(rng,opts={}){const chance=clamp(num(opts.chance,0.08),0,1);return drawRng(rng)<chance?{spawned:true,eventId:opts.eventId||'goblin_1',timeLimitSec:GOBLIN.timeLimitSec}:{spawned:false,eventId:null};}
export function claimGoblinReward(opts={}){const claimed=opts.claimedIds||[];const eventId=opts.eventId||'goblin_1';
 if(claimed.includes(eventId))return{ok:false,reason:'already_claimed',silver:0,legendary:false,claimedIds:claimed};
 if(num(opts.elapsedSec,Infinity)>GOBLIN.timeLimitSec)return{ok:false,reason:'escaped',silver:0,legendary:false,claimedIds:claimed};
 const silver=Math.round(GOBLIN.silverMin+drawRng(opts.rng)*(GOBLIN.silverMax-GOBLIN.silverMin));
 const legendary=drawRng(opts.rng)<GOBLIN.legendaryWeight;
 return{ok:true,silver,legendary,claimedIds:[...claimed,eventId]};}
export const SHRINES=Object.freeze([
 {id:'berserker',name:'광전사 성소',buff:{atkPct:0.25},debuff:{defPct:-0.15},durationSec:90},
 {id:'wisdom',name:'지혜 성소',buff:{xpPct:0.3,cooldownReduction:0.1},debuff:{},durationSec:120},
 {id:'greed',name:'탐욕 성소',buff:{silverPct:0.4,dropPct:0.15},debuff:{maxHpPct:-0.1},durationSec:90},
 {id:'healing',name:'치유 성소',buff:{healPct:0.5},debuff:{},durationSec:0},
].map(s=>Object.freeze({...s,buff:Object.freeze(s.buff),debuff:Object.freeze(s.debuff)})));
const BY=new Map(SHRINES.map(s=>[s.id,s]));export const getShrine=id=>BY.get(id)||null;
export function shrineEffect(shrineId,elapsedSec=0){const s=getShrine(shrineId);if(!s)return null;const active=s.durationSec===0||num(elapsedSec)<=s.durationSec;return{shrine:s,active,effects:active?{...s.buff,...s.debuff}:{}};}
export function rollShrine(rng){return SHRINES[Math.floor(drawRng(rng)*SHRINES.length)];}
// 비밀 보물방/저주받은 궤짝: claimedIds로 1회 보장.
export function openChest(opts={}){const claimed=opts.claimedIds||[];const eventId=opts.eventId||'chest_1';
 if(claimed.includes(eventId))return{ok:false,reason:'already_claimed',silver:0,cursed:false,claimedIds:claimed};
 const cursed=drawRng(opts.rng)<clamp(num(opts.curseChance,0.3),0,1);
 const silver=cursed?Math.round(80+drawRng(opts.rng)*120):Math.round(200+drawRng(opts.rng)*400);
 return{ok:true,cursed,silver,curse:cursed?{maxHpPct:-0.1,durationSec:60}:null,claimedIds:[...claimed,eventId]};}
export function rollSecretRoom(rng,opts={}){return drawRng(rng)<clamp(num(opts.chance,0.05),0,1);}
