// 업적·도감 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지.
// 같은 기록을 다시 읽어도 보너스는 중복되지 않는다(unlocked 집합 기준 합산).
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));const num=(v,d=0)=>(typeof v==='number'&&Number.isFinite(v)?v:d);
const A=(id,name,metric,goal,bonus)=>Object.freeze({id,name,metric,goal,bonus:Object.freeze(bonus)});
export const ACHIEVEMENTS=Object.freeze([
 A('kill_100','심연의 청소부','kills',100,{atk:2}),A('kill_1000','심연의 도살자','kills',1000,{atk:5}),A('kill_5000','잿빛 전설','kills',5000,{atk:10,critChance:0.02}),
 A('legend_1','첫 전설','legendaries',1,{dropPct:0.02}),A('legend_5','전설 수집가','legendaries',5,{dropPct:0.03}),A('legend_15','심연의 보물고','legendaries',15,{dropPct:0.05,silverPct:0.05}),
 A('boss_malaka','말라카 토벌','bossMalaka',1,{def:3}),A('boss_carmilla','카르밀라 토벌','bossCarmilla',1,{maxHp:40}),A('boss_azgoras','아즈고라스 토벌','bossAzgoras',1,{atk:6,def:4}),
 A('trade_10000','은화 상인','tradeSilver',10000,{silverPct:0.03}),A('trade_100000','심연의 대상인','tradeSilver',100000,{silverPct:0.07}),A('debt_free','빚 청산','debtPaid',3000,{silverPct:0.05,dropPct:0.02}),
 A('affection_50','동료의 신뢰','maxAffection',50,{maxHp:30}),A('affection_100','영혼의 동료','maxAffection',100,{atk:4,maxHp:50}),
 A('rift_5','균열 탐험가','riftClear',5,{dropPct:0.03}),A('rift_10','균열 정복자','riftClear',10,{atk:5,dropPct:0.03}),A('rift_20','심연의 끝','riftClear',20,{atk:10,critChance:0.03}),
 A('goblin_1','고블린 사냥꾼','goblins',1,{silverPct:0.02}),A('goblin_10','황금 추적자','goblins',10,{silverPct:0.05}),
 A('craft_50','장인의 손','crafts',50,{def:3}),A('enhance_10','완벽한 강화','maxEnhance',10,{atk:5}),
 A('set_4','세트 완성','setPieces',4,{maxHp:60}),A('gem_8','보석 장인','gemsSocketed',8,{critChance:0.02}),
 A('level_20','숙련자','level',20,{atk:4,def:3}),A('level_40','심연의 영웅','level',40,{atk:8,maxHp:80}),
 A('rumor_50','소문상','rumors',50,{silverPct:0.03}),A('trust_100','길드의 신뢰','trust',100,{silverPct:0.04}),
 A('awe_100','심연의 위압','awe',100,{atk:5}),A('deathless_boss','무결점 토벌','deathlessBoss',1,{def:5,maxHp:50}),
 A('collection_50','도감 반절','collectionPct',50,{dropPct:0.03}),A('collection_100','도감 완성','collectionPct',100,{dropPct:0.06,silverPct:0.06}),
]);
const BY=new Map(ACHIEVEMENTS.map(a=>[a.id,a]));export const getAchievement=id=>BY.get(id)||null;
// stats: {kills,...} → 새로 달성한 id와 전체 unlocked(중복 제거).
export function evaluateAchievements(stats,unlockedIds=[]){const unlocked=new Set(unlockedIds||[]);const newly=[];for(const a of ACHIEVEMENTS){if(unlocked.has(a.id))continue;if(num(stats&&stats[a.metric])>=a.goal){unlocked.add(a.id);newly.push(a.id);}}return{newly,unlockedIds:[...unlocked]};}
export function achievementBonus(unlockedIds=[]){const out={};for(const id of new Set(unlockedIds||[])){const a=getAchievement(id);if(!a)continue;for(const[k,v]of Object.entries(a.bonus))out[k]=Math.round(((out[k]||0)+v)*1000)/1000;}return out;}
export function collectionRate(collectedIds,totalIds){const total=new Set(totalIds||[]);if(!total.size)return{pct:0,collected:0,total:0};const got=new Set((collectedIds||[]).filter(id=>total.has(id)));return{pct:Math.round(got.size/total.size*1000)/10,collected:got.size,total:total.size};}
// 장비+업적 합산 상한(드롭/은화 보너스).
export const BONUS_CAPS=Object.freeze({dropPct:0.5,silverPct:0.75});
export function combinedBonus(equipBonus,unlockedIds){const out={...(equipBonus||{})};for(const[k,v]of Object.entries(achievementBonus(unlockedIds)))out[k]=(out[k]||0)+v;for(const[k,cap]of Object.entries(BONUS_CAPS))if(out[k]!==undefined)out[k]=clamp(Math.round(out[k]*1000)/1000,0,cap);return out;}
