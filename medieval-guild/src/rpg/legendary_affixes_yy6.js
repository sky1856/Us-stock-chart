// YY6 legendary/ancient affixes. Pure data + validation. Numbers are test hypotheses.
export const VERIFICATION_LEVELS={data:'module-tested',integration:'unverified',render:'unverified',device:'unverified'};
export const CATEGORIES=['offense','defense','sustain','mobility','utility'];
export const SLOTS=['weapon','helmet','armor','gloves','boots','ring','amulet'];
export const GRADES=['legendary','ancient'];
export const TRIGGERS=['passive','on_hit','on_crit','on_kill','on_damaged','on_dodge','on_skill','on_low_hp','on_death','on_land'];
export const STAT_CAPS={atkPct:20,critPct:10,critDmgPct:30,slowPct:40,dotPct:15,movePct:20,dmgReducePct:25,defPct:25,reviveHpPct:50,lifestealPct:10,manaRegenPct:25,goldPct:25,xpPct:20,shieldPct:30,reflectPct:25,stunChancePct:25,healPct:40,skillDmgPct:25,allStatPct:10,hpPct:25};
export const AFFIXES=[
  {id:'blood_oath',nameKo:'피의 맹세',descKo:'피의 맹세 고유 효과',category:'offense',slot:'weapon',grade:'legendary',trigger:'on_hit',procChancePct:12,cooldownSec:3,maxStacks:3,stats:{"atkPct": 8},iconTag:'affix_blood_oath'},
  {id:'storm_brand',nameKo:'폭풍의 낙인',descKo:'폭풍의 낙인 고유 효과',category:'offense',slot:'weapon',grade:'legendary',trigger:'on_crit',procChancePct:20,cooldownSec:2,maxStacks:1,stats:{"critDmgPct": 15},iconTag:'affix_storm_brand'},
  {id:'ember_heart',nameKo:'잿불 심장',descKo:'잿불 심장 고유 효과',category:'offense',slot:'amulet',grade:'legendary',trigger:'on_kill',procChancePct:25,cooldownSec:5,maxStacks:5,stats:{"atkPct": 5},iconTag:'affix_ember_heart'},
  {id:'frostbite_edge',nameKo:'서리 물린 날',descKo:'서리 물린 날 고유 효과',category:'offense',slot:'weapon',grade:'ancient',trigger:'on_hit',procChancePct:15,cooldownSec:4,maxStacks:3,stats:{"slowPct": 20},iconTag:'affix_frostbite_edge'},
  {id:'venom_fang',nameKo:'맹독 송곳니',descKo:'맹독 송곳니 고유 효과',category:'offense',slot:'weapon',grade:'legendary',trigger:'on_hit',procChancePct:18,cooldownSec:4,maxStacks:5,stats:{"dotPct": 6},iconTag:'affix_venom_fang'},
  {id:'thunder_step',nameKo:'천둥 걸음',descKo:'천둥 걸음 고유 효과',category:'mobility',slot:'boots',grade:'legendary',trigger:'on_dodge',procChancePct:30,cooldownSec:6,maxStacks:1,stats:{"movePct": 12},iconTag:'affix_thunder_step'},
  {id:'shadow_veil',nameKo:'그림자 장막',descKo:'그림자 장막 고유 효과',category:'defense',slot:'armor',grade:'legendary',trigger:'on_damaged',procChancePct:10,cooldownSec:8,maxStacks:1,stats:{"dmgReducePct": 10},iconTag:'affix_shadow_veil'},
  {id:'stone_skin',nameKo:'돌가죽',descKo:'돌가죽 고유 효과',category:'defense',slot:'armor',grade:'ancient',trigger:'passive',procChancePct:100,cooldownSec:0,maxStacks:1,stats:{"defPct": 10},iconTag:'affix_stone_skin'},
  {id:'iron_will',nameKo:'강철 의지',descKo:'강철 의지 고유 효과',category:'defense',slot:'helmet',grade:'legendary',trigger:'on_low_hp',procChancePct:100,cooldownSec:20,maxStacks:1,stats:{"defPct": 15},iconTag:'affix_iron_will'},
  {id:'phoenix_plume',nameKo:'불사조 깃털',descKo:'불사조 깃털 고유 효과',category:'defense',slot:'amulet',grade:'legendary',trigger:'on_death',procChancePct:100,cooldownSec:60,maxStacks:1,stats:{"reviveHpPct": 30},iconTag:'affix_phoenix_plume'},
  {id:'vampire_touch',nameKo:'흡혈 손길',descKo:'흡혈 손길 고유 효과',category:'sustain',slot:'gloves',grade:'legendary',trigger:'on_hit',procChancePct:8,cooldownSec:2,maxStacks:1,stats:{"lifestealPct": 4},iconTag:'affix_vampire_touch'},
  {id:'mana_spring',nameKo:'마나 샘',descKo:'마나 샘 고유 효과',category:'sustain',slot:'ring',grade:'ancient',trigger:'passive',procChancePct:100,cooldownSec:0,maxStacks:1,stats:{"manaRegenPct": 10},iconTag:'affix_mana_spring'},
  {id:'golden_greed',nameKo:'황금 탐욕',descKo:'황금 탐욕 고유 효과',category:'utility',slot:'ring',grade:'legendary',trigger:'on_kill',procChancePct:20,cooldownSec:1,maxStacks:1,stats:{"goldPct": 10},iconTag:'affix_golden_greed'},
  {id:'sage_insight',nameKo:'현자의 통찰',descKo:'현자의 통찰 고유 효과',category:'utility',slot:'helmet',grade:'legendary',trigger:'passive',procChancePct:100,cooldownSec:0,maxStacks:1,stats:{"xpPct": 8},iconTag:'affix_sage_insight'},
  {id:'hunter_mark',nameKo:'사냥꾼 표식',descKo:'사냥꾼 표식 고유 효과',category:'offense',slot:'gloves',grade:'legendary',trigger:'on_crit',procChancePct:25,cooldownSec:6,maxStacks:3,stats:{"atkPct": 6},iconTag:'affix_hunter_mark'},
  {id:'glacial_guard',nameKo:'빙하 수호',descKo:'빙하 수호 고유 효과',category:'defense',slot:'armor',grade:'ancient',trigger:'on_damaged',procChancePct:15,cooldownSec:10,maxStacks:1,stats:{"shieldPct": 12},iconTag:'affix_glacial_guard'},
  {id:'flame_cloak',nameKo:'화염 망토',descKo:'화염 망토 고유 효과',category:'offense',slot:'armor',grade:'legendary',trigger:'on_damaged',procChancePct:20,cooldownSec:5,maxStacks:1,stats:{"reflectPct": 10},iconTag:'affix_flame_cloak'},
  {id:'wind_dancer',nameKo:'바람 무희',descKo:'바람 무희 고유 효과',category:'mobility',slot:'boots',grade:'legendary',trigger:'passive',procChancePct:100,cooldownSec:0,maxStacks:1,stats:{"movePct": 8},iconTag:'affix_wind_dancer'},
  {id:'earth_shaker',nameKo:'대지 진동',descKo:'대지 진동 고유 효과',category:'offense',slot:'boots',grade:'legendary',trigger:'on_land',procChancePct:20,cooldownSec:8,maxStacks:1,stats:{"stunChancePct": 10},iconTag:'affix_earth_shaker'},
  {id:'moon_blessing',nameKo:'달의 축복',descKo:'달의 축복 고유 효과',category:'sustain',slot:'amulet',grade:'ancient',trigger:'on_low_hp',procChancePct:100,cooldownSec:30,maxStacks:1,stats:{"healPct": 20},iconTag:'affix_moon_blessing'},
  {id:'star_fall',nameKo:'별똥별',descKo:'별똥별 고유 효과',category:'offense',slot:'ring',grade:'legendary',trigger:'on_skill',procChancePct:10,cooldownSec:10,maxStacks:1,stats:{"skillDmgPct": 12},iconTag:'affix_star_fall'},
  {id:'ancient_rune',nameKo:'고대 룬',descKo:'고대 룬 고유 효과',category:'utility',slot:'weapon',grade:'legendary',trigger:'passive',procChancePct:100,cooldownSec:0,maxStacks:1,stats:{"allStatPct": 5},iconTag:'affix_ancient_rune'},
  {id:'dragon_blood',nameKo:'용의 피',descKo:'용의 피 고유 효과',category:'sustain',slot:'armor',grade:'legendary',trigger:'passive',procChancePct:100,cooldownSec:0,maxStacks:1,stats:{"hpPct": 12},iconTag:'affix_dragon_blood'},
  {id:'abyss_gaze',nameKo:'심연 응시',descKo:'심연 응시 고유 효과',category:'offense',slot:'helmet',grade:'ancient',trigger:'on_skill',procChancePct:15,cooldownSec:12,maxStacks:1,stats:{"critPct": 5},iconTag:'affix_abyss_gaze'},
];
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function snap(v,depth=0){
  if(depth>6) throw new Error('deep');
  if(v===null||typeof v!=='object') return v;
  if(Array.isArray(v)){const out=[];for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!has(d,'value'))throw new Error('sparse/accessor');out.push(snap(d.value,depth+1));}return out;}
  const proto=Object.getPrototypeOf(v); if(proto!==Object.prototype&&proto!==null) throw new Error('class');
  const out={}; for(const k of Object.keys(v)){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!has(d,'value'))throw new Error('accessor');out[k]=snap(d.value,depth+1);} return out;
}
const isKo=s=>typeof s==='string'&&/[\uAC00-\uD7A3]/.test(s)&&s.length<=40;
export function validateAffix(input){
  let a; try{a=snap(input);}catch{return {ok:false,errors:['polluted-input']};}
  const e=[];
  if(!a||typeof a!=='object'||Array.isArray(a)) return {ok:false,errors:['not-object']};
  const keys=['id','nameKo','descKo','category','slot','grade','trigger','procChancePct','cooldownSec','maxStacks','stats','iconTag'];
  if(Object.keys(a).sort().join()!==[...keys].sort().join()) e.push('keys');
  if(typeof a.id!=='string'||!/^[a-z][a-z0-9_]*$/.test(a.id)) e.push('id');
  if(!isKo(a.nameKo)) e.push('nameKo'); if(!isKo(a.descKo)) e.push('descKo');
  if(!CATEGORIES.includes(a.category)) e.push('category');
  if(!SLOTS.includes(a.slot)) e.push('slot');
  if(!GRADES.includes(a.grade)) e.push('grade');
  if(!TRIGGERS.includes(a.trigger)) e.push('trigger');
  if(!Number.isFinite(a.procChancePct)||a.procChancePct<=0||a.procChancePct>100) e.push('procChancePct');
  if(a.trigger==='passive'&&a.procChancePct!==100) e.push('passive-chance');
  if(!Number.isFinite(a.cooldownSec)||a.cooldownSec<0||a.cooldownSec>120) e.push('cooldownSec');
  if(!Number.isInteger(a.maxStacks)||a.maxStacks<1||a.maxStacks>5) e.push('maxStacks');
  if(typeof a.iconTag!=='string'||!/^affix_[a-z0-9_]+$/.test(a.iconTag)) e.push('iconTag');
  if(!a.stats||typeof a.stats!=='object'||Array.isArray(a.stats)||Object.keys(a.stats).length<1||Object.keys(a.stats).length>3) e.push('stats');
  else for(const [k,v] of Object.entries(a.stats)){ if(!has(STAT_CAPS,k)) e.push('stat:'+k); else if(!Number.isFinite(v)||v<=0||v>STAT_CAPS[k]) e.push('stat-cap:'+k); }
  return {ok:e.length===0,errors:e};
}
export function validateCatalog(input=AFFIXES){
  let list; try{list=snap(input);}catch{return {ok:false,errors:['polluted-input']};}
  const e=[]; if(!Array.isArray(list)) return {ok:false,errors:['not-array']};
  if(list.length!==24) e.push('count:'+list.length);
  const ids=new Set(),icons=new Set(),names=new Set();
  for(const a of list){const r=validateAffix(a); if(!r.ok)e.push(...r.errors);
    if(a&&typeof a==='object'){if(ids.has(a.id))e.push('dup-id');ids.add(a.id);if(icons.has(a.iconTag))e.push('dup-icon');icons.add(a.iconTag);if(names.has(a.nameKo))e.push('dup-name');names.add(a.nameKo);}}
  for(const c of CATEGORIES) if(!list.some(a=>a&&a.category===c)) e.push('missing-category:'+c);
  for(const g of GRADES) if(!list.some(a=>a&&a.grade===g)) e.push('missing-grade:'+g);
  return {ok:e.length===0,errors:e};
}
export function getAffix(id){ if(typeof id!=='string') return null; return AFFIXES.find(a=>a.id===id)||null; }
export function listAffixes(filter={}){
  let f; try{f=snap(filter);}catch{return [];}
  if(!f||typeof f!=='object'||Array.isArray(f)) return [];
  for(const k of Object.keys(f)) if(!['category','slot','grade','trigger'].includes(k)) return [];
  if(f.category!==undefined&&!CATEGORIES.includes(f.category)) return [];
  if(f.slot!==undefined&&!SLOTS.includes(f.slot)) return [];
  if(f.grade!==undefined&&!GRADES.includes(f.grade)) return [];
  if(f.trigger!==undefined&&!TRIGGERS.includes(f.trigger)) return [];
  return AFFIXES.filter(a=>Object.entries(f).every(([k,v])=>a[k]===v));
}
// Plan equipping affixes: max 1 ancient, no duplicate id/category cap 2, same trigger cap 2.
export function planEquip(ids){
  let list; try{list=snap(ids);}catch{return {ok:false,errors:['polluted-input']};}
  if(!Array.isArray(list)||list.length<1||list.length>4) return {ok:false,errors:['count']};
  const seen=new Set(),cats={},trigs={}; let ancient=0; const picked=[];
  for(const id of list){const a=getAffix(id); if(!a) return {ok:false,errors:['unregistered:'+String(id)]};
    if(seen.has(id)) return {ok:false,errors:['dup']}; seen.add(id);
    if(a.grade==='ancient') ancient++;
    cats[a.category]=(cats[a.category]||0)+1; trigs[a.trigger]=(trigs[a.trigger]||0)+1;
    if(cats[a.category]>2) return {ok:false,errors:['category-cap']};
    if(trigs[a.trigger]>2) return {ok:false,errors:['trigger-cap']};
    picked.push(a);}
  if(ancient>1) return {ok:false,errors:['ancient-cap']};
  return {ok:true,affixes:picked.map(a=>a.id),ancient};
}
