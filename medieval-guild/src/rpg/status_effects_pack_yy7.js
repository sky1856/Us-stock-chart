// YY7 상태이상 12종 데이터 팩. 순수 ES module, DOM/Math.random 없음. 숫자는 테스트 가설.
export const VERIFICATION_LEVELS={data:'module-qa-only',integration:'unverified',device:'unverified'};
export const EFFECT_IDS=['bleed','burn','freeze','shock','poison','stun','silence','slow','blind','weaken','curse','fear'];
export const CATEGORIES=['damage_over_time','control','debuff'];
export const LIMITS={durationSec:30,tickIntervalSec:5,damagePctPerTick:10,maxStacks:10,applyChancePct:100,statPenaltyPct:60,moveSlowPct:100};
const E=(id,nameKo,category,durationSec,tickIntervalSec,damagePctPerTick,maxStacks,applyChancePct,statPenaltyPct,moveSlowPct,control,shape,color,tooltipKo)=>({id,nameKo,category,durationSec,tickIntervalSec,damagePctPerTick,maxStacks,applyChancePct,statPenaltyPct,moveSlowPct,control,icon:{shape,color},tooltipKo});
export const STATUS_EFFECTS=[
E('bleed','출혈','damage_over_time',6,1,1.2,5,35,0,0,'none','droplet','#c0392b','매초 최대 체력 비례 출혈 피해를 입습니다. 중첩될수록 강해집니다.'),
E('burn','화상','damage_over_time',5,0.5,0.8,3,30,0,0,'none','flame','#e67e22','짧은 간격으로 화염 피해를 입습니다.'),
E('freeze','빙결','control',2.5,0,0,1,20,0,100,'immobilize','snowflake','#5dade2','얼어붙어 이동과 행동이 멈춥니다.'),
E('shock','감전','damage_over_time',4,1,1.5,3,25,10,0,'none','bolt','#f1c40f','감전 피해와 함께 공격력이 감소합니다.'),
E('poison','중독','damage_over_time',10,1,0.6,5,40,0,0,'none','skull','#27ae60','오래 지속되는 독 피해를 입습니다.'),
E('stun','기절','control',1.8,0,0,1,18,0,100,'stun','stars','#f39c12','기절해 잠시 행동할 수 없습니다.'),
E('silence','침묵','control',4,0,0,1,25,0,0,'silence','mute','#8e44ad','스킬을 사용할 수 없습니다.'),
E('slow','둔화','debuff',5,0,0,3,45,0,35,'none','snail','#3498db','이동 속도가 감소합니다.'),
E('blind','실명','debuff',4,0,0,1,25,40,0,'none','eye','#7f8c8d','명중률이 크게 감소합니다.'),
E('weaken','약화','debuff',6,0,0,3,35,25,0,'none','crack','#95a5a6','공격력이 감소합니다.'),
E('curse','저주','debuff',8,2,0.5,2,20,20,10,'none','moon','#6c3483','받는 피해가 늘고 주기적으로 저주 피해를 입습니다.'),
E('fear','공포','control',2.2,0,0,1,15,0,50,'fear','ghost','#bdc3c7','공포에 질려 도망칩니다.'),
];
const CONTROLS=['none','immobilize','stun','silence','fear'];
const SHAPES=['droplet','flame','snowflake','bolt','skull','stars','mute','snail','eye','crack','moon','ghost'];
function snap(v,depth=0){
 if(depth>6) throw new Error('deep');
 if(Array.isArray(v)){ if(Object.keys(v).length!==v.length) throw new Error('sparse'); return v.map(x=>snap(x,depth+1)); }
 if(v&&typeof v==='object'){ const o={}; for(const k of Object.keys(v)){ const d=Object.getOwnPropertyDescriptor(v,k); if(!d||!('value' in d)) throw new Error('accessor'); o[k]=snap(d.value,depth+1);} return o; }
 return v;
}
const isNum=n=>typeof n==='number'&&Number.isFinite(n);
const hasKo=s=>typeof s==='string'&&/[가-힣]/.test(s)&&s.length<=120;
export function validateEffect(input){
 let e; try{e=snap(input);}catch{return{ok:false,errors:['snapshot']};}
 const errors=[]; if(!e||typeof e!=='object'||Array.isArray(e)) return{ok:false,errors:['not-object']};
 if(!EFFECT_IDS.includes(e.id))errors.push('id:unregistered');
 if(!hasKo(e.nameKo))errors.push('nameKo');
 if(!hasKo(e.tooltipKo))errors.push('tooltipKo');
 if(!CATEGORIES.includes(e.category))errors.push('category');
 if(!CONTROLS.includes(e.control))errors.push('control');
 const range=(k,min,max)=>{if(!isNum(e[k])||e[k]<min||e[k]>max)errors.push(k);};
 range('durationSec',0.1,LIMITS.durationSec); range('tickIntervalSec',0,LIMITS.tickIntervalSec);
 range('damagePctPerTick',0,LIMITS.damagePctPerTick); range('applyChancePct',0.1,LIMITS.applyChancePct);
 range('statPenaltyPct',0,LIMITS.statPenaltyPct); range('moveSlowPct',0,LIMITS.moveSlowPct);
 if(!Number.isInteger(e.maxStacks)||e.maxStacks<1||e.maxStacks>LIMITS.maxStacks)errors.push('maxStacks');
 if(e.category==='damage_over_time'&&!(e.tickIntervalSec>0&&e.damagePctPerTick>0))errors.push('dot:tick');
 if(e.damagePctPerTick>0&&!(e.tickIntervalSec>0))errors.push('damage:needs-tick');
 if(e.category==='control'&&e.control==='none')errors.push('control:required');
 if(e.category!=='control'&&e.control!=='none')errors.push('control:only-control');
 if(!e.icon||!SHAPES.includes(e.icon.shape)||!/^#[0-9a-f]{6}$/i.test(e.icon.color||''))errors.push('icon');
 return{ok:errors.length===0,errors};
}
export function validateCatalog(input=STATUS_EFFECTS){
 let list; try{list=snap(input);}catch{return{ok:false,errors:['snapshot']};}
 const errors=[]; if(!Array.isArray(list))return{ok:false,errors:['not-array']};
 if(list.length!==12)errors.push('count:12');
 const ids=new Set(),names=new Set(),shapes=new Set();
 for(const e of list){ const r=validateEffect(e); if(!r.ok)errors.push(...r.errors.map(x=>`${e&&e.id}:${x}`));
  if(ids.has(e.id))errors.push('dup:id'); ids.add(e.id);
  if(names.has(e.nameKo))errors.push('dup:name'); names.add(e.nameKo);
  if(e.icon){ if(shapes.has(e.icon.shape))errors.push('dup:shape'); shapes.add(e.icon.shape);} }
 for(const id of EFFECT_IDS) if(!ids.has(id))errors.push('missing:'+id);
 return{ok:errors.length===0,errors};
}
export function getEffect(id){ if(!EFFECT_IDS.includes(id))return null; const e=STATUS_EFFECTS.find(x=>x.id===id); return e?snap(e):null; }
export function listEffects(category){ if(category!==undefined&&!CATEGORIES.includes(category))return[]; return STATUS_EFFECTS.filter(e=>!category||e.category===category).map(e=>snap(e)); }
export function planApply(input){
 let a; try{a=snap(input);}catch{return{ok:false,errors:['snapshot']};}
 if(!a||typeof a!=='object')return{ok:false,errors:['not-object']};
 const e=getEffect(a.effectId); if(!e)return{ok:false,errors:['effect:unregistered']};
 const errors=[];
 if(!Number.isInteger(a.currentStacks)||a.currentStacks<0||a.currentStacks>e.maxStacks)errors.push('currentStacks');
 if(!isNum(a.resistPct)||a.resistPct<0||a.resistPct>90)errors.push('resistPct');
 if(a.immune!==undefined&&typeof a.immune!=='boolean')errors.push('immune');
 if(errors.length)return{ok:false,errors};
 if(a.immune)return{ok:true,applied:false,reason:'immune',stacks:a.currentStacks,durationSec:0};
 const stacks=Math.min(e.maxStacks,a.currentStacks+1);
 return{ok:true,applied:true,effectId:e.id,stacks,refreshed:a.currentStacks>=e.maxStacks,durationSec:+(e.durationSec*(1-a.resistPct/100)).toFixed(3),applyChancePct:e.applyChancePct,control:e.control};
}
export function planTick(input){
 let a; try{a=snap(input);}catch{return{ok:false,errors:['snapshot']};}
 const e=a&&getEffect(a.effectId); if(!e)return{ok:false,errors:['effect:unregistered']};
 if(!Number.isInteger(a.stacks)||a.stacks<1||a.stacks>e.maxStacks)return{ok:false,errors:['stacks']};
 if(!isNum(a.maxHp)||a.maxHp<=0||a.maxHp>1e9)return{ok:false,errors:['maxHp']};
 const damage=Math.floor(a.maxHp*e.damagePctPerTick/100*a.stacks);
 return{ok:true,effectId:e.id,damage,tickIntervalSec:e.tickIntervalSec,totalTicks:e.tickIntervalSec?Math.floor(e.durationSec/e.tickIntervalSec):0};
}
let iconSeq=0;
export function getStatusIconSvg(id,options={}){
 const e=getEffect(id); if(!e)return null;
 let o; try{o=snap(options);}catch{return null;}
 const size=o.size===undefined?48:o.size; if(!isNum(size)||size<=0||size>512)return null;
 const prefix=o.idPrefix===undefined?`yy7-${++iconSeq}`:o.idPrefix;
 if(typeof prefix!=='string'||!/^[A-Za-z][\w-]*$/.test(prefix))return null;
 const sizeStr=String(size);
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizeStr}" height="${sizeStr}" viewBox="0 0 48 48" role="img" aria-label="${e.nameKo}"><defs><radialGradient id="${prefix}-g"><stop offset="0%" stop-color="${e.icon.color}"/><stop offset="100%" stop-color="#111111"/></radialGradient></defs><rect x="2" y="2" width="44" height="44" rx="8" fill="url(#${prefix}-g)" stroke="${e.icon.color}"/><text x="24" y="30" text-anchor="middle" font-size="16" fill="#ffffff">${e.nameKo.slice(0,1)}</text></svg>`;
}
