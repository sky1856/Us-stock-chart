// DDD8: 1막 카타콤 층별 몬스터 웨이브·함정·상자 배치 테이블 (순수 로직, 숫자 테스트 가설)
export const VERIFICATION_LEVELS = Object.freeze({ module: 'qa-passed', integration: 'unverified', device: 'unverified' });
export const BOSS_ID = 'blood_lord';
export const BOSS_ALIAS = 'azgorath';
export const BOSS_RECORD = 'boss_defeat:blood_lord';
const ZONES = { catacombs:[1,2], blood_corridor:[3,4], abyss_altar:[5,5] };
export const MONSTERS = Object.freeze({
  skeleton:{nameKo:'해골 병사',grade:'normal'}, ghoul:{nameKo:'시체 포식자',grade:'normal'},
  cultist:{nameKo:'잿빛 신도',grade:'normal'}, wraith:{nameKo:'울부짖는 망령',grade:'elite'},
  blood_knight:{nameKo:'피투성이 기사',grade:'elite'}, catacomb_warden:{nameKo:'카타콤 파수꾼',grade:'miniboss'},
  blood_lord:{nameKo:'아즈고라스',grade:'boss'}
});
export const TRAPS = Object.freeze({
  spike:{nameKo:'가시 함정',warnSec:0.8,damagePct:12}, poison_dart:{nameKo:'독침 함정',warnSec:1.0,damagePct:10},
  flame_vent:{nameKo:'화염 분출구',warnSec:1.2,damagePct:18}, curse_rune:{nameKo:'저주 룬',warnSec:1.5,damagePct:15}
});
export const CHESTS = Object.freeze({
  wooden:{nameKo:'낡은 상자',silver:[20,60]}, iron:{nameKo:'철제 상자',silver:[80,160]},
  gilded:{nameKo:'금장 상자',silver:[200,400]}
});
function snap(v,depth=0){
  if(depth>8) return undefined;
  if(v===null||typeof v==='string'||typeof v==='boolean') return v;
  if(typeof v==='number') return Number.isFinite(v)?v:undefined;
  if(Array.isArray(v)){
    if(Object.keys(v).length!==v.length) return undefined;
    const out=[];
    for(let i=0;i<v.length;i++){ const d=Object.getOwnPropertyDescriptor(v,String(i)); if(!d||!('value'in d)) return undefined; const s=snap(d.value,depth+1); if(s===undefined&&d.value!==undefined) return undefined; out.push(s); }
    return out;
  }
  if(typeof v==='object'){
    const out={};
    for(const k of Object.getOwnPropertyNames(v)){ const d=Object.getOwnPropertyDescriptor(v,k); if(!d||!('value'in d)) return undefined; const s=snap(d.value,depth+1); if(s===undefined&&d.value!==undefined) return undefined; out[k]=s; }
    return out;
  }
  return undefined;
}
const isInt=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const ko=s=>typeof s==='string'&&/[가-힣]/.test(s)&&!/^[0-9]+$/.test(s);
function wave(id,monsters,traps,chests,silver,xp){return Object.freeze({waveId:id,monsters:Object.freeze(monsters.map(m=>Object.freeze(m))),trapIds:Object.freeze(traps),chestIds:Object.freeze(chests),silver,xp});}
export const FLOORS = Object.freeze([
 {floor:1,zone:'catacombs',nameKo:'카타콤 입구',recommendedLevel:6,waves:[wave('f1w1',[{monsterId:'skeleton',count:3}],['spike'],['wooden'],40,60),wave('f1w2',[{monsterId:'skeleton',count:2},{monsterId:'ghoul',count:2}],[],[],55,80),wave('f1w3',[{monsterId:'ghoul',count:3}],['poison_dart'],['wooden'],70,100)]},
 {floor:2,zone:'catacombs',nameKo:'카타콤 심층',recommendedLevel:8,waves:[wave('f2w1',[{monsterId:'ghoul',count:4}],['spike','poison_dart'],[],80,120),wave('f2w2',[{monsterId:'cultist',count:3},{monsterId:'skeleton',count:2}],[],['iron'],100,150),wave('f2w3',[{monsterId:'wraith',count:1},{monsterId:'skeleton',count:3}],['curse_rune'],[],130,190)]},
 {floor:3,zone:'blood_corridor',nameKo:'피의 회랑',recommendedLevel:10,waves:[wave('f3w1',[{monsterId:'cultist',count:4}],['flame_vent'],['iron'],150,220),wave('f3w2',[{monsterId:'blood_knight',count:1},{monsterId:'cultist',count:2}],['spike'],[],180,260),wave('f3w3',[{monsterId:'wraith',count:2},{monsterId:'ghoul',count:2}],['curse_rune'],['iron'],210,300)]},
 {floor:4,zone:'blood_corridor',nameKo:'피의 회랑 심층',recommendedLevel:12,waves:[wave('f4w1',[{monsterId:'blood_knight',count:2}],['flame_vent','spike'],[],240,340),wave('f4w2',[{monsterId:'catacomb_warden',count:1},{monsterId:'cultist',count:2}],[],['gilded'],300,420),wave('f4w3',[{monsterId:'wraith',count:2},{monsterId:'blood_knight',count:1}],['curse_rune','flame_vent'],[],330,460)]},
 {floor:5,zone:'abyss_altar',nameKo:'심연 제단',recommendedLevel:14,waves:[wave('f5w1',[{monsterId:'cultist',count:3},{monsterId:'wraith',count:1}],['curse_rune'],['gilded'],380,520),wave('f5w2',[{monsterId:'blood_lord',count:1}],[],[],1000,1500)]}
].map(f=>Object.freeze({...f,waves:Object.freeze(f.waves)})));

export function validateWave(raw,floor){
  const w=snap(raw); if(!w||typeof w!=='object'||Array.isArray(w)) return {ok:false,reason:'invalid'};
  if(typeof w.waveId!=='string'||!/^f[1-5]w[1-3]$/.test(w.waveId)) return {ok:false,reason:'wave-id'};
  if(floor!==undefined&&Number(w.waveId[1])!==floor) return {ok:false,reason:'floor-mismatch'};
  if(!Array.isArray(w.monsters)||w.monsters.length<1||w.monsters.length>4) return {ok:false,reason:'monsters'};
  let total=0,bosses=0;
  for(const m of w.monsters){ if(!m||!Object.hasOwn(MONSTERS,m.monsterId)||!isInt(m.count,1,8)) return {ok:false,reason:'monster'}; total+=m.count; if(m.monsterId===BOSS_ID)bosses+=m.count; }
  if(total>10||bosses>1) return {ok:false,reason:'count-cap'};
  if(bosses&&floor!==5) return {ok:false,reason:'boss-floor'};
  if(!Array.isArray(w.trapIds)||w.trapIds.some(t=>!Object.hasOwn(TRAPS,t))||new Set(w.trapIds).size!==w.trapIds.length) return {ok:false,reason:'traps'};
  if(!Array.isArray(w.chestIds)||w.chestIds.some(c=>!Object.hasOwn(CHESTS,c))) return {ok:false,reason:'chests'};
  if(!isInt(w.silver,0,5000)||!isInt(w.xp,0,5000)) return {ok:false,reason:'reward'};
  return {ok:true};
}
export function validateCatalog(raw=FLOORS){
  const c=snap(raw); if(!Array.isArray(c)||c.length!==5) return {ok:false,reason:'floors'};
  const ids=new Set(); let prevLevel=0;
  for(let i=0;i<5;i++){ const f=c[i];
    if(!f||f.floor!==i+1||!ko(f.nameKo)||!Object.hasOwn(ZONES,f.zone)) return {ok:false,reason:'floor'};
    const [lo,hi]=ZONES[f.zone]; if(f.floor<lo||f.floor>hi) return {ok:false,reason:'zone-floor'};
    if(!isInt(f.recommendedLevel,1,30)||f.recommendedLevel<prevLevel) return {ok:false,reason:'level'}; prevLevel=f.recommendedLevel;
    if(!Array.isArray(f.waves)||f.waves.length<2||f.waves.length>3) return {ok:false,reason:'waves'};
    for(const w of f.waves){ const v=validateWave(w,f.floor); if(!v.ok) return v; if(ids.has(w.waveId)) return {ok:false,reason:'duplicate'}; ids.add(w.waveId); }
  }
  const bossWaves=c.flatMap(f=>f.waves).filter(w=>w.monsters.some(m=>m.monsterId===BOSS_ID));
  if(bossWaves.length!==1||bossWaves[0].waveId!=='f5w2') return {ok:false,reason:'boss-wave'};
  return {ok:true,floors:5,waves:ids.size};
}
export function getFloor(n){ return FLOORS.find(f=>f.floor===n)||null; }
export function listFloors(){ return FLOORS.map(f=>({floor:f.floor,zone:f.zone,nameKo:f.nameKo,recommendedLevel:f.recommendedLevel,waveIds:f.waves.map(w=>w.waveId)})); }
const allWaves=()=>FLOORS.flatMap(f=>f.waves.map(w=>({...w,floor:f.floor})));
export function planWaveEntry(raw){
  const inp=snap(raw); if(!inp||typeof inp!=='object') return {ok:false,reason:'invalid'};
  const waves=allWaves(); const idx=waves.findIndex(w=>w.waveId===inp.waveId);
  if(idx<0) return {ok:false,reason:'unknown-wave'};
  if(!Array.isArray(inp.clearedWaveIds)) return {ok:false,reason:'cleared'};
  const cleared=inp.clearedWaveIds;
  // 접두사 강제: cleared는 waves 순서의 앞부분과 정확히 일치해야 함
  if(cleared.length!==idx||cleared.some((id,i)=>id!==waves[i].waveId)) return {ok:false,reason:'prefix'};
  if(cleared.includes(inp.waveId)) return {ok:false,reason:'already-cleared'};
  if(!isInt(inp.level,1,60)) return {ok:false,reason:'level'};
  const f=getFloor(waves[idx].floor);
  if(inp.level<f.recommendedLevel-2) return {ok:false,reason:'level-gate',recommendedLevel:f.recommendedLevel};
  const w=waves[idx];
  return {ok:true,waveId:w.waveId,floor:w.floor,monsters:w.monsters,trapIds:w.trapIds,chestIds:w.chestIds,isBossWave:w.monsters.some(m=>m.monsterId===BOSS_ID)};
}
export function defeatRecordFor(waveId){
  const w=allWaves().find(x=>x.waveId===waveId); if(!w) return null;
  return w.monsters.some(m=>m.monsterId===BOSS_ID)?BOSS_RECORD:`catacombs_defeat:${waveId}`;
}
export function planClearReward(raw){
  const inp=snap(raw); if(!inp||typeof inp!=='object') return {ok:false,silver:0,xp:0,reason:'invalid'};
  const waves=allWaves(); const idx=waves.findIndex(w=>w.waveId===inp.waveId);
  if(idx<0) return {ok:false,silver:0,xp:0,reason:'unknown-wave'};
  if(!Array.isArray(inp.claimedReceiptIds)||inp.claimedReceiptIds.some(r=>typeof r!=='string'||!r)) return {ok:false,silver:0,xp:0,reason:'receipts'};
  const key=`catacombs_clear:${inp.waveId}`; // 고정 키: 새 runId로 우회 불가
  const own=inp.claimedReceiptIds.filter(r=>r.startsWith('catacombs_clear:'));
  if(own.some(r=>!waves.some(w=>`catacombs_clear:${w.waveId}`===r))) return {ok:false,silver:0,xp:0,reason:'receipt-forged'};
  if(inp.claimedReceiptIds.includes(key)) return {ok:true,duplicate:true,silver:0,xp:0,receiptId:key};
  const w=waves[idx];
  // 실제 격파 기록 검증: 일반 웨이브도 정본 전투 기록 없이는 보상 계산 금지
  const required=defeatRecordFor(inp.waveId);
  if(!Array.isArray(inp.records)||inp.records.some(r=>typeof r!=='string'||!r)) return {ok:false,silver:0,xp:0,reason:'defeat-record-missing',requiresRecord:required};
  const ownRecords=inp.records.filter(r=>r.startsWith('catacombs_defeat:'));
  if(ownRecords.some(r=>!waves.some(x=>`catacombs_defeat:${x.waveId}`===r))) return {ok:false,silver:0,xp:0,reason:'record-forged',requiresRecord:required};
  if(!inp.records.includes(required)) return {ok:false,silver:0,xp:0,reason:w.monsters.some(m=>m.monsterId===BOSS_ID)?'boss-record-missing':'defeat-record-missing',requiresRecord:required};
  return {ok:true,duplicate:false,silver:w.silver,xp:w.xp,receiptId:key,requiresRecord:required,atomicSave:['silver','xp','claimedReceiptIds']};
}
export function planChestOpen(raw){
  const inp=snap(raw); if(!inp||!Object.hasOwn(CHESTS,inp.chestId)||typeof inp.instanceId!=='string'||!/^[a-z0-9_-]{1,40}$/.test(inp.instanceId)) return {ok:false,silver:0,reason:'invalid'};
  if(!Array.isArray(inp.claimedReceiptIds)) return {ok:false,silver:0,reason:'receipts'};
  const key=`catacombs_chest:${inp.instanceId}`;
  if(inp.claimedReceiptIds.includes(key)) return {ok:true,duplicate:true,silver:0,receiptId:key};
  const [lo,hi]=CHESTS[inp.chestId].silver;
  let roll=inp.roll; if(typeof roll!=='number'||!(roll>=0&&roll<1)) return {ok:false,silver:0,reason:'roll'};
  return {ok:true,duplicate:false,silver:lo+Math.floor(roll*(hi-lo+1)),receiptId:key,atomicSave:['silver','claimedReceiptIds']};
}
