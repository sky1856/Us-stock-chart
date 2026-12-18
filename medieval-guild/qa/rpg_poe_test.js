// rpg_poe_test.js — poe_gems_orbs 순수 모듈 테스트 (node qa/rpg_poe_test.js)
import assert from 'node:assert';
import {SUPPORT_GEMS,ORBS,PASSIVE_NODES,MAX_LINKS,computeSkill,validateLink,
  applyOrb,validatePassiveGraph,createPassiveState,allocateNode,refundNode,
  resetPassives,passiveTotals} from '../src/rpg/poe_gems_orbs.js';

let n=0;const ok=(c,m)=>{assert.ok(c,m);n++;};
const seqRng=vals=>{let i=0;const f=()=>vals[i++%vals.length];f.calls=()=>i;return f;};

// 규모 요건
ok(SUPPORT_GEMS.length>=12,'보조 젬 12종+');
ok(ORBS.length===5,'오브 5종');
ok(PASSIVE_NODES.length>=18,'패시브 노드 18종+');
ok(PASSIVE_NODES.filter(x=>x.tier==='keystone').length===3,'키스톤 3종');
ok(PASSIVE_NODES.every(x=>Number.isFinite(x.x)&&Number.isFinite(x.y)&&x.edges.length&&x.tier),'x,y,edges,tier 존재');

// ── 젬 링크 ──
const skill={damage:100,manaCost:10,speed:1,critChance:0.05,critMult:1.5,aoe:2,tags:['attack','melee','aoe']};
const r=computeSkill(skill,['brutality','multistrike','concentrated']);
ok(r.ok&&r.hitDamage>100,'more 곱연산 적용');
ok(Math.abs(r.more-1.39*0.82*1.54)<1e-9,'more 배율 정확');
ok(r.manaCost===Math.ceil(10*1.4*1.5*1.4),'마나 배율');
ok(r.extraHits===2&&r.aoe<2,'연속타격/집중 범위 감소');
// 닷 반례: 중복 젬
ok(computeSkill(skill,['brutality','brutality']).reason==='duplicate_gem','중복 젬 차단');
// 닷 반례: 슬롯 초과 (스킬 포함 MAX_LINKS)
const six=['brutality','added_fire','multistrike','increased_aoe','concentrated','critical_strikes'];
ok(six.length+1>MAX_LINKS&&computeSkill(skill,six).reason==='too_many_links','슬롯 초과 차단');
ok(computeSkill(skill,six.slice(0,5)).ok,'5보조(6링크)는 허용');
ok(computeSkill(skill,['spell_echo']).reason==='incompatible_gem','태그 불일치 차단');
ok(computeSkill(skill,['nope']).reason==='unknown_gem','미지 젬 차단');
ok(validateLink(skill,['brutality'],2).ok&&!validateLink(skill,['brutality','added_fire'],2).ok,'maxLinks 파라미터');

// ── 오브 ──
const normal={rarity:'normal',mods:[]};
let out=applyOrb(normal,'alchemy',{alchemy:2},seqRng([0.1,0.5,0.2,0.9,0.3,0.4,0.6,0.7]));
ok(out.ok&&out.item.rarity==='rare'&&out.item.mods.length===4,'연금술: 희귀+4속성');
ok(out.wallet.alchemy===1&&normal.rarity==='normal'&&normal.mods.length===0,'원본 불변+재화 차감');
ok(new Set(out.item.mods.map(m=>m.id)).size===4,'속성 중복 없음');
out=applyOrb(normal,'transmutation',{transmutation:1},{next:()=>0.9}); // {next()} RNG 호환
ok(out.ok&&out.item.rarity==='magic'&&out.item.mods.length===2,'변화: 마법+1~2속성(next RNG)');
const rare={rarity:'rare',mods:out.item.mods.concat([{id:'x',stat:'hp',value:1}])};
out=applyOrb(rare,'chaos',{chaos:1},seqRng([0,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,0.15,0.25,0.35]));
ok(out.ok&&out.item.mods.length>=4&&out.item.mods.length<=6,'카오스 재굴림 4~6');
out=applyOrb({rarity:'magic',mods:[{id:'flat_hp',stat:'hp',value:30}]},'exalted',{exalted:1},seqRng([0.5,0.5]));
ok(out.ok&&out.item.mods.length===2&&out.item.mods[1].id!=='flat_hp','엑잘 추가+기존 속성 제외');
out=applyOrb({rarity:'rare',mods:[{id:'a',stat:'hp',value:1},{id:'b',stat:'mp',value:2}]},'annulment',{annulment:1},()=>0);
ok(out.ok&&out.item.mods.length===1&&out.item.mods[0].id==='b','소멸: 1개 제거');

// 닷 반례: 오브 실패 시 아이템·재화·난수 무변경
const failCases=[
 [{rarity:'rare',mods:[1,2,3,4,5,6].map(i=>({id:'m'+i,stat:'hp',value:i}))},'exalted',{exalted:1},'no_open_mod_slot'],
 [{rarity:'magic',mods:[]},'annulment',{annulment:1},'no_mod_to_remove'],
 [{rarity:'normal',mods:[]},'chaos',{chaos:1},'wrong_rarity'],
 [{rarity:'normal',mods:[]},'alchemy',{alchemy:0},'insufficient_currency'],
 [{rarity:'normal',mods:[]},'mirror',{mirror:9},'unknown_orb'],
];
for(const[item,orb,wallet,reason]of failCases){
  const rng=seqRng([0.42]);const snap=JSON.stringify({item,wallet});
  const f=applyOrb(item,orb,wallet,rng);
  ok(!f.ok&&f.reason===reason,`실패 사유 ${reason}`);
  ok(f.item===item&&f.wallet===wallet&&JSON.stringify({item,wallet})===snap,`실패 시 무변경 ${reason}`);
  ok(rng.calls()===0,`실패 시 난수 미소비 ${reason}`);
}
ok(applyOrb(normal,'alchemy',{alchemy:1},null).reason==='missing_rng','RNG 없으면 실패(무변경)');

// ── 패시브 ──
const graph=validatePassiveGraph();
ok(graph.ok&&graph.keystones.length===3,'edges 실노드 지시+대칭+연결: '+graph.errors.join(','));
let st=createPassiveState(5);
ok(st.availablePoints===5&&st.allocated.join()==='start','초기 상태');
// 닷 반례: 미연결 노드 투자 차단
let f=allocateNode(st,'keystone_blood');
ok(!f.ok&&f.reason==='not_connected'&&f.state===st,'미연결 노드 차단+상태 무변경');
ok(allocateNode(st,'nope').reason==='unknown_node','미지 노드 차단');
st=allocateNode(st,'might_1').state;
ok(allocateNode(st,'might_1').reason==='already_allocated','중복 투자 차단');
st=allocateNode(st,'might_2').state;
st=allocateNode(st,'guard_1').state;
ok(st.availablePoints===2,'포인트 차감');
// 환불 시 단절 차단: might_2를 빼면 guard_1이 끊긴다
ok(refundNode(st,'might_2').reason==='would_disconnect','단절 유발 환불 차단');
const rf=refundNode(st,'guard_1');
ok(rf.ok&&rf.state.availablePoints===3,'말단 환불+포인트 반환');
ok(refundNode(st,'start').reason==='cannot_refund_start','시작점 환불 차단');
// 포인트 부족
let poor=createPassiveState(1);poor=allocateNode(poor,'swift_1').state;
ok(allocateNode(poor,'swift_2').reason==='no_points','포인트 부족 차단');
// 닷 반례: 초기화 포인트 보존
const reset=resetPassives(st);
ok(reset.totalPoints===5&&reset.availablePoints===5&&reset.allocated.join()==='start','초기화 포인트 보존');
// 합산 + 키스톤
const path=['start','swift_1','swift_2','crit_1','crit_2','keystone_glass'];
const t=passiveTotals(path);
ok(t.totals.critChance===2+4+10&&t.totals.defPct===-30,'합산 정확(키스톤 대가 포함)');
ok(t.keystones.join()==='keystone_glass','키스톤 목록');
ok(passiveTotals(['ghost']).unknown.join()==='ghost','미지 노드 보고');

console.log(`rpg_poe_test: ${n} checks passed`);
