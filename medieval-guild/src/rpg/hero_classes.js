// 주인공 클래스 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지.
// 수치는 테스트 가설이며 닷 밸런스 기준표 확정 시 조정한다.
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const num=(v,d=0)=>(typeof v==='number'&&Number.isFinite(v)?v:d);
export function drawRng(rng){const v=typeof rng==='function'?rng():rng&&typeof rng.next==='function'?rng.next():NaN;return Number.isFinite(v)?clamp(v,0,0.999999):0;}
const S=(id,name,mana,cooldown,coef,range,kind)=>Object.freeze({id,name,mana,cooldown,coef,range,kind});
export const HERO_CLASSES=Object.freeze([
 {id:'ash_knight',name:'잿빛 기사',icon:'⚔️',base:{hp:180,mp:60,atk:16,def:14,speed:8,crit:0.05},growth:{hp:18,mp:4,atk:2.2,def:1.8,speed:0.2,crit:0.001},
  skills:[S('knight_slash','잿빛 베기',8,0,1.2,1.6,'melee'),S('knight_shield','심연 방벽',18,8,0,0,'guard'),S('knight_charge','재의 돌격',22,10,1.8,5,'melee'),S('knight_judgement','잿빛 심판',40,24,3.2,3,'melee')],
  traits:[{level:5,name:'불굴',effects:{def:4}},{level:10,name:'기사단장',effects:{hp:60,atk:4}}],
  titles:[[1,'잿빛 순례자'],[10,'심연의 기사'],[20,'잿빛 군주']],lines:{start:'재 속에서도 길은 있다.',victory:'심연은 물러났다.',lowHp:'아직 쓰러질 수 없다.'}},
 {id:'flame_mage',name:'화염 마법사',icon:'🔥',base:{hp:110,mp:140,atk:22,def:7,speed:9,crit:0.08},growth:{hp:10,mp:12,atk:3,def:0.9,speed:0.25,crit:0.002},
  skills:[S('mage_firebolt','화염 화살',10,0,1.3,8,'magic'),S('mage_nova','잿불 폭발',26,9,2.1,4,'magic'),S('mage_wall','화염 장벽',30,14,1.4,6,'magic'),S('mage_meteor','심연 유성',60,28,4,9,'magic')],
  traits:[{level:5,name:'잔불',effects:{mp:30}},{level:10,name:'과열',effects:{atk:6,crit:0.03}}],
  titles:[[1,'불씨 술사'],[10,'심연 화염술사'],[20,'잿빛 대마법사']],lines:{start:'불꽃이 길을 밝힌다.',victory:'재만 남았다.',lowHp:'불씨가 꺼져간다…'}},
 {id:'shadow_assassin',name:'그림자 암살자',icon:'🗡️',base:{hp:130,mp:90,atk:20,def:9,speed:15,crit:0.18},growth:{hp:12,mp:7,atk:2.7,def:1.1,speed:0.5,crit:0.004},
  skills:[S('shadow_stab','그림자 찌르기',9,0,1.35,1.5,'melee'),S('shadow_step','그림자 걸음',16,7,0,6,'mobility'),S('shadow_fan','단검 부채',24,11,2.2,5,'melee'),S('shadow_execute','심연 처형',45,26,3.8,2,'melee')],
  traits:[{level:5,name:'급소',effects:{crit:0.05}},{level:10,name:'무음',effects:{speed:4,atk:4}}],
  titles:[[1,'그림자 길드원'],[10,'심연의 칼날'],[20,'그림자 군주']],lines:{start:'보이지 않게, 빠르게.',victory:'그림자만 남았다.',lowHp:'숨을 곳이 필요해.'}},
].map(c=>Object.freeze({...c,base:Object.freeze(c.base),growth:Object.freeze(c.growth),skills:Object.freeze(c.skills),traits:Object.freeze(c.traits.map(t=>Object.freeze({...t,effects:Object.freeze(t.effects)}))),titles:Object.freeze(c.titles),lines:Object.freeze(c.lines)})));
const BY=new Map(HERO_CLASSES.map(c=>[c.id,c]));
export const getHeroClass=id=>BY.get(id)||null;
export function classStats(classId,level=1){const c=getHeroClass(classId);if(!c)return null;const lv=clamp(Math.floor(num(level,1)),1,99);const out={level:lv};for(const k of Object.keys(c.base))out[k]=Math.round((c.base[k]+c.growth[k]*(lv-1))*100)/100;for(const t of c.traits)if(lv>=t.level)for(const[k,v]of Object.entries(t.effects))out[k]=Math.round(((out[k]||0)+v)*100)/100;out.crit=clamp(out.crit,0,0.75);return out;}
export function titleFor(classId,level=1){const c=getHeroClass(classId);if(!c)return null;let t=c.titles[0][1];for(const[lv,name]of c.titles)if(level>=lv)t=name;return t;}
export function lineFor(classId,situation){const c=getHeroClass(classId);return c?(c.lines[situation]||null):null;}
export function getSkill(classId,skillId){const c=getHeroClass(classId);return c?c.skills.find(s=>s.id===skillId)||null:null;}
// state: {classId,level,mp,cooldowns:{skillId:남은초}} — 차단 시 입력 state를 그대로 반환(무변경).
export function canCast(state,skillId){if(!state)return{ok:false,reason:'no_state'};const sk=getSkill(state.classId,skillId);if(!sk)return{ok:false,reason:'unknown_skill'};const cd=num(state.cooldowns&&state.cooldowns[skillId]);if(cd>0)return{ok:false,reason:'cooldown',remaining:cd};if(num(state.mp)<sk.mana)return{ok:false,reason:'not_enough_mana',need:sk.mana,have:num(state.mp)};return{ok:true,skill:sk};}
export function castSkill(state,skillId,opts={}){const chk=canCast(state,skillId);if(!chk.ok)return{ok:false,reason:chk.reason,state,damage:0};const sk=chk.skill;const stats=classStats(state.classId,state.level);const crit=drawRng(opts.rng)<stats.crit;const damage=sk.coef>0?Math.round(stats.atk*sk.coef*(crit?1.8:1)):0;const next={...state,mp:num(state.mp)-sk.mana,cooldowns:{...(state.cooldowns||{}),[skillId]:sk.cooldown}};return{ok:true,state:next,skill:sk,damage,crit};}
export function tickCooldowns(state,seconds=1){if(!state)return state;const cds={};for(const[k,v]of Object.entries(state.cooldowns||{}))cds[k]=Math.max(0,num(v)-Math.max(0,num(seconds)));return{...state,cooldowns:cds};}
