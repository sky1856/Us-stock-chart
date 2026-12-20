// XX10 — 3막 설산 고지대 도입부 미리보기 데이터 (순수 ES, DOM/Math.random 없음)
// 숫자는 테스트 가설이며 본편 통합·렌더·밸런스·실기기는 미검증이다.
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'qa-verified', integration: 'unverified', render: 'unverified', device: 'unverified',
});
export const BIOME = Object.freeze({
  id: 'act3_snow_highland_intro', act: 3, nameKo: '설산 고지대 초입',
  temperatureC: -12, windMps: 6, snowfallPerSec: 900, visibilityM: 55,
  fogColor: '#cfe3f2', groundMaterialId: 'snow_packed', wallMaterialId: 'ice_rock',
  ambientTags: Object.freeze(['wind_highland', 'snow_crunch', 'distant_avalanche']),
  particleBudget: Object.freeze({ desktop: 900, mobile: 420 }),
  entryFrom: 'act2_harbor', recommendedLevel: 24,
});
export const MONSTERS = Object.freeze([
  Object.freeze({ id:'snow_wolf', nameKo:'설원 늑대', tier:'normal', level:24, hp:420, atk:38, def:10, speedMps:5.2, aggroRadiusM:9, lod:Object.freeze({desktop:Object.freeze({tris:5200,verts:3900,meshes:4}),mobile:Object.freeze({tris:2600,verts:2000,meshes:3})}), tags:Object.freeze(['beast','cold']) }),
  Object.freeze({ id:'frost_golem', nameKo:'서리 골렘', tier:'elite', level:26, hp:1500, atk:62, def:34, speedMps:2.4, aggroRadiusM:8, lod:Object.freeze({desktop:Object.freeze({tris:9800,verts:7200,meshes:6}),mobile:Object.freeze({tris:4900,verts:3700,meshes:4})}), tags:Object.freeze(['construct','cold']) }),
  Object.freeze({ id:'ice_wraith', nameKo:'얼음 망령', tier:'normal', level:25, hp:560, atk:55, def:12, speedMps:4.1, aggroRadiusM:11, lod:Object.freeze({desktop:Object.freeze({tris:6100,verts:4500,meshes:5}),mobile:Object.freeze({tris:3100,verts:2300,meshes:3})}), tags:Object.freeze(['undead','cold','flying']) }),
  Object.freeze({ id:'avalanche_yeti', nameKo:'눈사태 예티', tier:'miniboss', level:28, hp:3400, atk:88, def:28, speedMps:3.6, aggroRadiusM:14, lod:Object.freeze({desktop:Object.freeze({tris:14000,verts:10200,meshes:7}),mobile:Object.freeze({tris:7000,verts:5200,meshes:5})}), tags:Object.freeze(['beast','cold','boss']) }),
]);
export const QUESTS = Object.freeze([
  Object.freeze({ id:'xx10_q1_first_snow', nameKo:'첫눈의 길', order:1, requires:null, objective:Object.freeze({type:'reach',targetId:'act3_snow_highland_intro',count:1}), reward:Object.freeze({silver:120,xp:600}) }),
  Object.freeze({ id:'xx10_q2_wolf_tracks', nameKo:'늑대 발자국', order:2, requires:'xx10_q1_first_snow', objective:Object.freeze({type:'defeat',targetId:'snow_wolf',count:5}), reward:Object.freeze({silver:180,xp:900}) }),
  Object.freeze({ id:'xx10_q3_yeti_warning', nameKo:'눈사태 경고', order:3, requires:'xx10_q2_wolf_tracks', objective:Object.freeze({type:'defeat',targetId:'avalanche_yeti',count:1}), reward:Object.freeze({silver:420,xp:2200}) }),
]);
export const CATALOG = Object.freeze({ biome: BIOME, monsters: MONSTERS, quests: QUESTS });
const MONSTER_IDS = new Set(MONSTERS.map(m=>m.id));
const QUEST_IDS = new Set(QUESTS.map(q=>q.id));
const TIERS = new Set(['normal','elite','miniboss']);
const OBJECTIVE_TYPES = new Set(['reach','defeat']);
const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function snapshot(v, seen=new Set()){
  if(v===null||typeof v!=='object') return v;
  if(seen.has(v)) throw new Error('cycle');
  seen.add(v);
  if(Array.isArray(v)){
    if(Object.keys(v).length!==v.length) throw new Error('sparse');
    const out=v.map(x=>snapshot(x,seen)); seen.delete(v); return out;
  }
  const proto=Object.getPrototypeOf(v);
  if(proto!==Object.prototype&&proto!==null) throw new Error('non-plain');
  const out={};
  for(const [k,d] of Object.entries(Object.getOwnPropertyDescriptors(v))){
    if(d.get||d.set) throw new Error('accessor');
    out[k]=snapshot(d.value,seen);
  }
  seen.delete(v); return out;
}
const isNum=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const isKo=s=>typeof s==='string'&&/[가-힣]/.test(s)&&s.length<=40;
export function validateCatalog(input=CATALOG){
  const errors=[];
  let c; try{ c=snapshot(input); }catch(e){ return {ok:false,errors:['snapshot:'+e.message]}; }
  if(!c||typeof c!=='object'||Array.isArray(c)) return {ok:false,errors:['catalog:not-object']};
  const b=c.biome;
  if(!b||b.id!=='act3_snow_highland_intro'||b.act!==3||!isKo(b.nameKo)) errors.push('biome:identity');
  if(b){
    if(!isNum(b.temperatureC,-40,0)) errors.push('biome:temperatureC');
    if(!isNum(b.windMps,0,20)) errors.push('biome:windMps');
    if(!isNum(b.snowfallPerSec,0,3000)) errors.push('biome:snowfall');
    if(!isNum(b.visibilityM,10,120)) errors.push('biome:visibility');
    if(!/^#[0-9a-f]{6}$/i.test(b.fogColor||'')) errors.push('biome:fogColor');
    if(b.groundMaterialId===b.wallMaterialId) errors.push('biome:material-same');
    if(!Array.isArray(b.ambientTags)||b.ambientTags.length===0||new Set(b.ambientTags).size!==b.ambientTags.length) errors.push('biome:ambientTags');
    const p=b.particleBudget||{};
    if(!isNum(p.desktop,0,4000)||!isNum(p.mobile,0,2000)||p.mobile>p.desktop) errors.push('biome:particleBudget');
    if(b.entryFrom!=='act2_harbor'||!isNum(b.recommendedLevel,1,99)) errors.push('biome:entry');
  }
  if(!Array.isArray(c.monsters)||c.monsters.length!==4) errors.push('monsters:count');
  else{
    const ids=new Set();
    for(const m of c.monsters){
      if(!m||!MONSTER_IDS.has(m.id)||ids.has(m.id)) errors.push('monster:id:'+(m&&m.id));
      ids.add(m&&m.id);
      if(!m) continue;
      if(!isKo(m.nameKo)||!TIERS.has(m.tier)) errors.push('monster:meta:'+m.id);
      if(!isNum(m.level,20,35)||!isNum(m.hp,1,20000)||!isNum(m.atk,1,500)||!isNum(m.def,0,200)) errors.push('monster:stats:'+m.id);
      if(!isNum(m.speedMps,0.1,10)||!isNum(m.aggroRadiusM,1,20)) errors.push('monster:move:'+m.id);
      const d=m.lod&&m.lod.desktop, mo=m.lod&&m.lod.mobile;
      if(!d||!mo) errors.push('monster:lod:'+m.id);
      else for(const k of ['tris','verts','meshes']){
        if(!isNum(d[k],0,30000)||!isNum(mo[k],0,30000)||mo[k]>d[k]) errors.push(`monster:lod-${k}:`+m.id);
      }
      if(mo&&mo.meshes>8) errors.push('monster:mobile-meshes:'+m.id);
      if(!Array.isArray(m.tags)||!m.tags.includes('cold')||new Set(m.tags).size!==m.tags.length) errors.push('monster:tags:'+m.id);
    }
    if(ids.size!==4) errors.push('monsters:unique');
  }
  if(!Array.isArray(c.quests)||c.quests.length!==3) errors.push('quests:count');
  else{
    let prev=null;
    c.quests.forEach((q,i)=>{
      if(!q||!QUEST_IDS.has(q.id)||q.order!==i+1||q.requires!==prev||!isKo(q.nameKo)){errors.push('quest:chain:'+i);return;}
      prev=q.id;
      const o=q.objective||{};
      if(!OBJECTIVE_TYPES.has(o.type)) errors.push('quest:objective-type:'+q.id);
      if(o.type==='defeat'&&!MONSTER_IDS.has(o.targetId)) errors.push('quest:target:'+q.id);
      if(o.type==='reach'&&o.targetId!=='act3_snow_highland_intro') errors.push('quest:reach-target:'+q.id);
      if(!Number.isInteger(o.count)||o.count<1||o.count>50) errors.push('quest:count:'+q.id);
      const r=q.reward||{};
      if(!isNum(r.silver,0,2000)||!isNum(r.xp,0,10000)) errors.push('quest:reward:'+q.id);
    });
  }
  return {ok:errors.length===0,errors};
}
export function getMonster(id){
  if(typeof id!=='string'||!MONSTER_IDS.has(id)) return null;
  return MONSTERS.find(m=>m.id===id);
}
export function listMonsters(tier){
  if(tier===undefined) return [...MONSTERS];
  if(!TIERS.has(tier)) return [];
  return MONSTERS.filter(m=>m.tier===tier);
}
export function planQuestReward(questId, claimedReceiptIds){
  let claimed; try{ claimed=snapshot(claimedReceiptIds); }catch{ return {ok:false,errors:['claimed:invalid']}; }
  if(typeof questId!=='string'||!QUEST_IDS.has(questId)) return {ok:false,errors:['quest:unknown']};
  if(!Array.isArray(claimed)||claimed.some(x=>typeof x!=='string')) return {ok:false,errors:['claimed:not-string-array']};
  const receiptId='xx10-reward:'+questId;
  if(claimed.includes(receiptId)) return {ok:true,alreadyClaimed:true,silver:0,xp:0,receiptId};
  const q=QUESTS.find(x=>x.id===questId);
  return {ok:true,alreadyClaimed:false,silver:q.reward.silver,xp:q.reward.xp,receiptId,
    atomicSaveWith:Object.freeze(['claimedReceiptIds','questState'])};
}
