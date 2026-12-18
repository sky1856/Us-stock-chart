// 잿빛 길드 — PoE식 보조 젬 링크 · 오브 크래프팅 · 패시브 트리 (뮤즈)
// 순수 함수만. DOM·Math.random 금지. RNG는 함수 rng() 또는 {next()} 양쪽 호환.
// 실패 경로는 입력(아이템·재화)을 변경하지 않고 RNG도 소비하지 않는다.
// 수치는 테스트 가설이며 닷 밸런스 기준표 확정 시 조정한다.
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const num=(v,d=0)=>(typeof v==='number'&&Number.isFinite(v)?v:d);
export function drawRng(rng){const v=typeof rng==='function'?rng():rng&&typeof rng.next==='function'?rng.next():NaN;return Number.isFinite(v)?clamp(v,0,0.999999):0;}
const hasRng=rng=>typeof rng==='function'||(rng&&typeof rng.next==='function');
const clone=o=>JSON.parse(JSON.stringify(o));

// ── 보조 젬 12종 ──────────────────────────────────────────────
// supportTags: 스킬 태그와 하나라도 겹쳐야 링크 가능 ('all'은 항상 가능)
// more: 곱연산 배율, increased: 합연산 %, manaMult: 마나 소모 배율
const G=(id,name,supportTags,more,manaMult,effects)=>Object.freeze({id,name,supportTags:Object.freeze([supportTags].flat()),more,manaMult,effects:Object.freeze(effects)});
export const SUPPORT_GEMS=Object.freeze([
 G('brutality','잔혹','attack',1.39,1.4,{physicalOnly:true}),
 G('elemental_damage','원소 피해','elemental',1.35,1.4,{}),
 G('added_fire','화염 추가','all',1.0,1.2,{addedDamagePct:0.35}),
 G('multistrike','연속 타격','melee',0.82,1.5,{attackSpeedPct:0.44,extraHits:2}),
 G('spell_echo','주문 메아리','spell',0.9,1.5,{castSpeedPct:0.52,extraHits:1}),
 G('greater_projectiles','다중 투사체','projectile',0.74,1.6,{projectiles:4}),
 G('chain','연쇄','projectile',0.69,1.5,{chains:2}),
 G('increased_aoe','범위 확대','aoe',1.0,1.4,{aoePct:0.39}),
 G('concentrated','집중 효과','aoe',1.54,1.4,{aoePct:-0.3}),
 G('critical_strikes','치명타 강화','all',1.0,1.3,{critChanceAdd:0.02,critMultAdd:0.4}),
 G('faster_attacks','신속 공격','attack',1.0,1.2,{attackSpeedPct:0.44}),
 G('lifesteal','생명력 흡수','attack',0.95,1.3,{lifeLeechPct:0.02}),
]);
export const GEM_BY_ID=Object.freeze(Object.fromEntries(SUPPORT_GEMS.map(g=>[g.id,g])));
export const MAX_LINKS=6; // 스킬 젬 포함 총 소켓 수

const skillTags=skill=>Array.isArray(skill&&skill.tags)?skill.tags:[];
export function gemCompatible(skill,gem){
  if(!gem)return false;
  return gem.supportTags.includes('all')||gem.supportTags.some(t=>skillTags(skill).includes(t));
}
// 링크 규칙 검증. 실패 시 reason 반환, 어떤 상태도 만들지 않는다.
export function validateLink(skill,gemIds,maxLinks=MAX_LINKS){
  if(!skill||typeof skill!=='object')return{ok:false,reason:'invalid_skill'};
  if(!Array.isArray(gemIds))return{ok:false,reason:'invalid_gems'};
  const cap=clamp(Math.floor(num(maxLinks,MAX_LINKS)),1,MAX_LINKS);
  if(gemIds.length+1>cap)return{ok:false,reason:'too_many_links',maxSupports:cap-1};
  const seen=new Set();
  for(const id of gemIds){
    if(seen.has(id))return{ok:false,reason:'duplicate_gem',gemId:id};
    seen.add(id);
    const gem=GEM_BY_ID[id];
    if(!gem)return{ok:false,reason:'unknown_gem',gemId:id};
    if(!gemCompatible(skill,gem))return{ok:false,reason:'incompatible_gem',gemId:id};
  }
  return{ok:true,maxSupports:cap-1};
}
// 최종 스킬 계산: more는 곱연산, 속도/범위는 합연산 후 적용.
export function computeSkill(skill,gemIds=[],maxLinks=MAX_LINKS){
  const chk=validateLink(skill,gemIds,maxLinks);
  if(!chk.ok)return{ok:false,reason:chk.reason,gemId:chk.gemId??null};
  const gems=gemIds.map(id=>GEM_BY_ID[id]);
  let more=1,manaMult=1,addedPct=0,speedPct=0,aoePct=0,critAdd=0,critMultAdd=0,leech=0;
  let projectiles=1,chains=0,extraHits=0,physicalOnly=false;
  for(const g of gems){
    more*=g.more;manaMult*=g.manaMult;
    const e=g.effects;
    addedPct+=num(e.addedDamagePct);aoePct+=num(e.aoePct);
    speedPct+=num(e.attackSpeedPct)+num(e.castSpeedPct);
    critAdd+=num(e.critChanceAdd);critMultAdd+=num(e.critMultAdd);
    leech+=num(e.lifeLeechPct);projectiles+=num(e.projectiles);
    chains+=num(e.chains);extraHits+=num(e.extraHits);
    if(e.physicalOnly)physicalOnly=true;
  }
  const baseDamage=num(skill.damage),baseSpeed=Math.max(0.01,num(skill.speed,1));
  const critChance=clamp(num(skill.critChance,0.05)+critAdd,0,1);
  const critMult=Math.max(1,num(skill.critMult,1.5)+critMultAdd);
  const hitDamage=baseDamage*(1+addedPct)*more;
  const speed=baseSpeed*(1+speedPct);
  const critFactor=1+critChance*(critMult-1);
  const dps=hitDamage*speed*critFactor*projectiles;
  return{ok:true,gemIds:gemIds.slice(),more,manaCost:Math.ceil(num(skill.manaCost)*manaMult),
    hitDamage,speed,critChance,critMult,projectiles,chains,extraHits,
    aoe:Math.max(0.1,num(skill.aoe,1)*(1+aoePct)),lifeLeechPct:leech,physicalOnly,dps};
}

// ── 오브 크래프팅 5종 ─────────────────────────────────────────
export const MOD_POOL=Object.freeze([
 {id:'flat_phys',stat:'atk',min:5,max:20},{id:'pct_phys',stat:'atkPct',min:10,max:60},
 {id:'flat_hp',stat:'hp',min:20,max:90},{id:'flat_def',stat:'def',min:10,max:50},
 {id:'crit_chance',stat:'critChance',min:1,max:5},{id:'speed',stat:'speedPct',min:3,max:12},
 {id:'res_fire',stat:'resFire',min:10,max:45},{id:'res_cold',stat:'resCold',min:10,max:45},
 {id:'flat_mp',stat:'mp',min:15,max:60},{id:'life_leech',stat:'lifeLeechPct',min:1,max:4},
].map(m=>Object.freeze(m)));
export const MAX_MODS={normal:0,magic:2,rare:6};
const O=(id,name,from,desc)=>Object.freeze({id,name,from:Object.freeze(from),desc});
export const ORBS=Object.freeze([
 O('transmutation','변화의 오브',['normal'],'일반 아이템을 마법으로, 속성 1~2개 부여'),
 O('alchemy','연금술의 오브',['normal'],'일반 아이템을 희귀로, 속성 4개 부여'),
 O('chaos','카오스 오브',['rare'],'희귀 아이템 속성 전부 재굴림(4~6개)'),
 O('exalted','엑잘티드 오브',['magic','rare'],'빈 자리에 속성 1개 추가'),
 O('annulment','소멸의 오브',['magic','rare'],'무작위 속성 1개 제거'),
]);
export const ORB_BY_ID=Object.freeze(Object.fromEntries(ORBS.map(o=>[o.id,o])));

function rollMods(rng,count,excludeIds=new Set()){
  const pool=MOD_POOL.filter(m=>!excludeIds.has(m.id));
  const mods=[];
  for(let i=0;i<count&&pool.length;i++){
    const idx=Math.floor(drawRng(rng)*pool.length);
    const m=pool.splice(idx,1)[0];
    const value=Math.round(m.min+drawRng(rng)*(m.max-m.min));
    mods.push({id:m.id,stat:m.stat,value});
  }
  return mods;
}
// 아이템: {rarity:'normal|magic|rare', mods:[{id,stat,value}]}, 재화: {orbId:개수}
// 실패(미지 오브/재화 부족/등급 불일치/자리 없음/제거할 속성 없음/RNG 없음) 시
// 원본 참조를 그대로 반환하고 RNG를 한 번도 소비하지 않는다.
export function applyOrb(item,orbId,wallet,rng){
  const fail=reason=>({ok:false,reason,item,wallet});
  const orb=ORB_BY_ID[orbId];
  if(!orb)return fail('unknown_orb');
  if(!item||typeof item!=='object'||!(item.rarity in MAX_MODS))return fail('invalid_item');
  if(!wallet||typeof wallet!=='object'||num(wallet[orbId])<1)return fail('insufficient_currency');
  if(!orb.from.includes(item.rarity))return fail('wrong_rarity');
  const mods=Array.isArray(item.mods)?item.mods:[];
  if(orbId==='exalted'&&mods.length>=MAX_MODS[item.rarity])return fail('no_open_mod_slot');
  if(orbId==='annulment'&&mods.length===0)return fail('no_mod_to_remove');
  if(!hasRng(rng))return fail('missing_rng');
  // 여기부터 성공 확정 — RNG 소비 시작
  const next=clone(item);next.mods=clone(mods);
  if(orbId==='transmutation'){next.rarity='magic';next.mods=rollMods(rng,1+Math.floor(drawRng(rng)*2));}
  else if(orbId==='alchemy'){next.rarity='rare';next.mods=rollMods(rng,4);}
  else if(orbId==='chaos'){next.mods=rollMods(rng,4+Math.floor(drawRng(rng)*3));}
  else if(orbId==='exalted'){next.mods=mods.concat(rollMods(rng,1,new Set(mods.map(m=>m.id))));}
  else if(orbId==='annulment'){const i=Math.floor(drawRng(rng)*mods.length);next.mods=mods.filter((_,j)=>j!==i);}
  return{ok:true,orbId,item:next,wallet:{...wallet,[orbId]:num(wallet[orbId])-1}};
}

// ── 패시브 트리 21노드 (키스톤 3종) ───────────────────────────
const N=(id,name,x,y,tier,edges,effects)=>Object.freeze({id,name,x,y,tier,edges:Object.freeze(edges),effects:Object.freeze(effects)});
export const PASSIVE_NODES=Object.freeze([
 N('start','잿빛 출발점',0,0,'start',['might_1','swift_1','mind_1'],{}),
 // 힘 가지 (좌)
 N('might_1','완력',-1,1,'minor',['start','might_2'],{atkPct:8}),
 N('might_2','근력',-2,2,'minor',['might_1','might_3','guard_1'],{atkPct:8}),
 N('might_3','파괴자',-3,3,'notable',['might_2','might_4'],{atkPct:20,critMult:0.2}),
 N('might_4','거인의 심장',-4,4,'minor',['might_3','keystone_blood'],{hp:40}),
 N('guard_1','수호',-2,1,'minor',['might_2','guard_2'],{defPct:10}),
 N('guard_2','철벽',-3,1,'notable',['guard_1','keystone_blood'],{defPct:20,hp:30}),
 N('keystone_blood','피의 계약',-4,2,'keystone',['might_4','guard_2'],{atkPct:40,hpPct:-25}),
 // 민첩 가지 (우)
 N('swift_1','민첩',1,1,'minor',['start','swift_2'],{speedPct:4}),
 N('swift_2','신속',2,2,'minor',['swift_1','swift_3','crit_1'],{speedPct:4}),
 N('swift_3','바람걸음',3,3,'notable',['swift_2','swift_4'],{speedPct:8,evasionPct:10}),
 N('swift_4','그림자 발걸음',4,4,'minor',['swift_3','keystone_glass'],{evasionPct:8}),
 N('crit_1','예리함',2,1,'minor',['swift_2','crit_2'],{critChance:2}),
 N('crit_2','암살자',3,1,'notable',['crit_1','keystone_glass'],{critChance:4,critMult:0.3}),
 N('keystone_glass','유리 대포',4,2,'keystone',['swift_4','crit_2'],{critChance:10,critMult:0.5,defPct:-30}),
 // 지능 가지 (상)
 N('mind_1','집중',0,2,'minor',['start','mind_2'],{mp:20}),
 N('mind_2','명상',0,3,'minor',['mind_1','mind_3','ward_1'],{mp:20,spellPct:8}),
 N('mind_3','대현자',0,4,'notable',['mind_2','mind_4'],{spellPct:20,mp:30}),
 N('mind_4','심연의 지혜',0,5,'minor',['mind_3','keystone_abyss'],{spellPct:10}),
 N('ward_1','결계',1,3,'minor',['mind_2','ward_2'],{resAll:5}),
 N('ward_2','수호 결계',1,4,'notable',['ward_1','keystone_abyss'],{resAll:10,hp:20}),
 N('keystone_abyss','심연 응시',0,6,'keystone',['mind_4','ward_2'],{spellPct:45,mpPct:-30}),
]);
export const NODE_BY_ID=Object.freeze(Object.fromEntries(PASSIVE_NODES.map(n=>[n.id,n])));
export const START_NODE='start';

// 그래프 무결성: edges가 실제 노드 ID를 가리키는지, 대칭인지, 전부 연결됐는지
export function validatePassiveGraph(nodes=PASSIVE_NODES){
  const byId=Object.fromEntries(nodes.map(n=>[n.id,n]));
  const errors=[];
  for(const n of nodes){
    for(const e of n.edges){
      if(!byId[e])errors.push(`dangling_edge:${n.id}->${e}`);
      else if(!byId[e].edges.includes(n.id))errors.push(`asymmetric_edge:${n.id}->${e}`);
    }
  }
  const seen=new Set([START_NODE]);const queue=[START_NODE];
  while(queue.length){const cur=byId[queue.shift()];if(!cur)continue;
    for(const e of cur.edges)if(byId[e]&&!seen.has(e)){seen.add(e);queue.push(e);}}
  for(const n of nodes)if(!seen.has(n.id))errors.push(`unreachable:${n.id}`);
  return{ok:errors.length===0,errors,nodeCount:nodes.length,
    keystones:nodes.filter(n=>n.tier==='keystone').map(n=>n.id)};
}

export function createPassiveState(points=0){
  const total=Math.max(0,Math.floor(num(points)));
  return{totalPoints:total,availablePoints:total,allocated:[START_NODE]};
}
// 투자: 시작점/기투자 노드에 인접해야만 가능. 실패 시 원본 상태 그대로 반환.
export function allocateNode(state,nodeId){
  const fail=reason=>({ok:false,reason,state});
  if(!state||!Array.isArray(state.allocated))return fail('invalid_state');
  const node=NODE_BY_ID[nodeId];
  if(!node)return fail('unknown_node');
  if(state.allocated.includes(nodeId))return fail('already_allocated');
  if(num(state.availablePoints)<1)return fail('no_points');
  const connected=node.edges.some(e=>state.allocated.includes(e));
  if(!connected)return fail('not_connected');
  return{ok:true,state:{...state,availablePoints:state.availablePoints-1,
    allocated:state.allocated.concat(nodeId)}};
}
// 환불: 제거 시 다른 투자 노드가 시작점과 끊기면 차단.
export function refundNode(state,nodeId){
  const fail=reason=>({ok:false,reason,state});
  if(!state||!Array.isArray(state.allocated))return fail('invalid_state');
  if(nodeId===START_NODE)return fail('cannot_refund_start');
  if(!state.allocated.includes(nodeId))return fail('not_allocated');
  const rest=state.allocated.filter(id=>id!==nodeId);
  const seen=new Set([START_NODE]);const queue=[START_NODE];
  while(queue.length){const cur=NODE_BY_ID[queue.shift()];if(!cur)continue;
    for(const e of cur.edges)if(rest.includes(e)&&!seen.has(e)){seen.add(e);queue.push(e);}}
  if(rest.some(id=>!seen.has(id)))return fail('would_disconnect');
  return{ok:true,state:{...state,availablePoints:num(state.availablePoints)+1,allocated:rest}};
}
// 초기화: 총 포인트 보존, 전부 가용 포인트로 반환.
export function resetPassives(state){
  const total=Math.max(0,Math.floor(num(state&&state.totalPoints)));
  return{totalPoints:total,availablePoints:total,allocated:[START_NODE]};
}
// 합산: 투자 노드 effects 합계 + 키스톤 목록. 미지 ID는 무시하지 않고 보고.
export function passiveTotals(allocated){
  const totals={};const keystones=[];const unknown=[];
  for(const id of Array.isArray(allocated)?allocated:[]){
    const node=NODE_BY_ID[id];
    if(!node){unknown.push(id);continue;}
    if(node.tier==='keystone')keystones.push(id);
    for(const[k,v]of Object.entries(node.effects))totals[k]=num(totals[k])+num(v);
  }
  return{totals,keystones,unknown};
}
