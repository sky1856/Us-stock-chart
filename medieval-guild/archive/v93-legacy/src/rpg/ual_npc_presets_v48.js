// DDD3 — 아르덴 성 마을 NPC 12명 UAL 14슬롯 외형 블록 조합 데이터
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 렌더 검증을 대체하지 않는다.
// NPC id·이름·역할은 BBB2(act1_town_npcs_v48)와 동일 정본을 쓴다. cape는 외형 전용이며 저장 장비 슬롯으로 승격하지 않는다.
// 마을 NPC는 전설 등급·글로우를 쓰지 않는다(영웅 프리셋 CCC1과 구분).
export const VERIFICATION_LEVELS = Object.freeze({ data:'module-qa-only', integration:'not-verified', device:'not-verified' });
export const SLOTS = Object.freeze(['face','hair','helm','chest','shoulderL','shoulderR','gauntletL','gauntletR','belt','greaveL','greaveR','cape','weaponR','offhandL']);
export const SLOT_JOINTS = Object.freeze({ face:'head', hair:'head', helm:'head', chest:'spine', shoulderL:'shoulder_l', shoulderR:'shoulder_r', gauntletL:'hand_l', gauntletR:'hand_r', belt:'pelvis', greaveL:'shin_l', greaveR:'shin_r', cape:'spine_upper', weaponR:'hand_r', offhandL:'hand_l' });
export const MIRROR_PAIRS = Object.freeze([Object.freeze(['shoulderL','shoulderR']),Object.freeze(['gauntletL','gauntletR']),Object.freeze(['greaveL','greaveR'])]);
export const ROLES = Object.freeze(['blacksmith','alchemist','merchant','guard','innkeeper','priest','guild_clerk','stablehand','herbalist','resident']);
export const MATERIALS = Object.freeze(['cloth','leather','iron','steel','wood','brass']);
export const CAPS = Object.freeze({
  trisPerBlock: 1600, totalTrisDesktop: 12000, totalTrisMobile: 7000,
  townTrisMobile: 60000, glowIntensity: 0,
});
const SLOT_SET=new Set(SLOTS), ROLE_SET=new Set(ROLES), MAT_SET=new Set(MATERIALS);
const SLOT_KO={face:'얼굴',hair:'머리',helm:'모자',chest:'상의',shoulderL:'왼어깨',shoulderR:'오른어깨',gauntletL:'왼장갑',gauntletR:'오른장갑',belt:'허리띠',greaveL:'왼각반',greaveR:'오른각반',cape:'망토',weaponR:'손도구',offhandL:'보조도구'};
// 슬롯별 트라이 비중(합 100). 마을 NPC 총량 9000 기준, 모바일 55% 내림.
const SLOT_WEIGHT={face:6,hair:7,helm:8,chest:14,shoulderL:6,shoulderR:6,gauntletL:5,gauntletR:5,belt:5,greaveL:6,greaveR:6,cape:10,weaponR:10,offhandL:6};
const BASE_TRIS=9000;
// 역할별 팔레트·주 재질·손도구(weaponR)·보조도구(offhandL)·망토 착용 여부
const ROLE_STYLE={
  blacksmith:Object.freeze({primary:'#4a3226',accent:'#c86a2a',material:'leather',tool:'대장간 망치',offhand:'집게',cape:false}),
  alchemist:Object.freeze({primary:'#3a4a2e',accent:'#8ac86a',material:'cloth',tool:'약병',offhand:'절구',cape:false}),
  merchant:Object.freeze({primary:'#6a4a7a',accent:'#d8b84a',material:'cloth',tool:'장부',offhand:'동전 주머니',cape:false}),
  guard:Object.freeze({primary:'#3a4a6a',accent:'#b8c4d8',material:'iron',tool:'창',offhand:'방패',cape:true}),
  innkeeper:Object.freeze({primary:'#7a3a2e',accent:'#e8d8b8',material:'cloth',tool:'맥주잔',offhand:'행주',cape:false}),
  priest:Object.freeze({primary:'#e8e2d4',accent:'#c8a24a',material:'cloth',tool:'성서',offhand:'촛대',cape:true}),
  guild_clerk:Object.freeze({primary:'#2e5a5a',accent:'#d8c88a',material:'cloth',tool:'깃펜',offhand:'의뢰서',cape:false}),
  stablehand:Object.freeze({primary:'#5a4632',accent:'#a88a5a',material:'leather',tool:'솔',offhand:'고삐',cape:false}),
  herbalist:Object.freeze({primary:'#4a6a3a',accent:'#c8e8a8',material:'cloth',tool:'낫',offhand:'약초 바구니',cape:false}),
  resident:Object.freeze({primary:'#6a6258',accent:'#b8a888',material:'cloth',tool:'지팡이',offhand:'보따리',cape:false}),
};
// BBB2와 동일 id·이름·역할 12명
const NPC_DEFS=[
  ['npc_bram_blacksmith','브람','blacksmith'],['npc_mira_alchemist','미라','alchemist'],
  ['npc_tomas_merchant','토마스','merchant'],['npc_sera_merchant','세라','merchant'],
  ['npc_garrick_guard','개릭','guard'],['npc_hilda_guard','힐다','guard'],
  ['npc_rosa_innkeeper','로사','innkeeper'],['npc_anselm_priest','안셀름','priest'],
  ['npc_lina_guild_clerk','리나','guild_clerk'],['npc_piotr_stablehand','표트르','stablehand'],
  ['npc_yuna_herbalist','유나','herbalist'],['npc_old_fen_resident','펜 할아버지','resident'],
];
function blockFor(npcId,nameKo,role,slot){
  const st=ROLE_STYLE[role];
  const desktop=Math.round(BASE_TRIS*SLOT_WEIGHT[slot]/100);
  const labelKo = slot==='weaponR' ? `${nameKo} ${st.tool}` : slot==='offhandL' ? `${nameKo} ${st.offhand}` : `${nameKo} ${SLOT_KO[slot]}`;
  return Object.freeze({
    blockId:`ual_${npcId}_${slot}`, slot, joint:SLOT_JOINTS[slot], labelKo,
    material: slot==='cape'||slot==='hair' ? 'cloth' : (slot==='weaponR'||slot==='offhandL') ? 'wood' : st.material,
    primary:st.primary, accent:st.accent,
    trisDesktop:desktop, trisMobile:Math.floor(desktop*0.55), glowIntensity:0,
    cosmeticOnly: slot==='cape', equipped: slot!=='cape' || st.cape,
  });
}
function presetFor([npcId,nameKo,role]){
  const blocks={}; for(const s of SLOTS) blocks[s]=blockFor(npcId,nameKo,role,s);
  return Object.freeze({ id:`ual_preset_${npcId}`, npcId, nameKo, role,
    labelKo:`${nameKo} 마을 외형 프리셋`, blocks:Object.freeze(blocks) });
}
export const PRESETS=Object.freeze(NPC_DEFS.map(presetFor));
export const NPC_IDS=Object.freeze(NPC_DEFS.map(d=>d[0]));
const PRESET_BY_NPC=new Map(PRESETS.map(p=>[p.npcId,p]));

// ---- fail-closed descriptor snapshot (getter 미실행) ----
function isPlain(o){ if(!o||typeof o!=='object'||Array.isArray(o)) return false; const p=Object.getPrototypeOf(o); return p===Object.prototype||p===null; }
function snap(v,seen=new Set()){
  if(v===null||typeof v==='string'||typeof v==='boolean') return {ok:true,value:v};
  if(typeof v==='number') return Number.isFinite(v)?{ok:true,value:v}:{ok:false};
  if(Array.isArray(v)){
    if(seen.has(v)) return {ok:false}; seen.add(v);
    if(Object.getOwnPropertySymbols(v).length) return {ok:false};
    if(Object.getOwnPropertyNames(v).length!==v.length+1) return {ok:false};
    const out=[];
    for(let i=0;i<v.length;i++){ const d=Object.getOwnPropertyDescriptor(v,i); if(!d||!('value' in d)) return {ok:false}; const s=snap(d.value,seen); if(!s.ok) return {ok:false}; out.push(s.value); }
    seen.delete(v); return {ok:true,value:out};
  }
  if(isPlain(v)){
    if(seen.has(v)) return {ok:false}; seen.add(v);
    if(Object.getOwnPropertySymbols(v).length) return {ok:false};
    const out={};
    for(const k of Object.getOwnPropertyNames(v)){
      if(k==='__proto__'||k==='constructor'||k==='prototype') return {ok:false};
      const d=Object.getOwnPropertyDescriptor(v,k); if(!d||!('value' in d)) return {ok:false};
      const s=snap(d.value,seen); if(!s.ok) return {ok:false}; out[k]=s.value;
    }
    seen.delete(v); return {ok:true,value:out};
  }
  return {ok:false};
}
const fail=reason=>({ok:false,reason});
const exactKeys=(o,keys)=>{const ks=Object.keys(o);return ks.length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k));};
const isInt=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
const HEX=/^#[0-9a-f]{6}$/;
const KO=/^[가-힣]+(?: [가-힣]+)*$/;
const BLOCK_KEYS=['blockId','slot','joint','labelKo','material','primary','accent','trisDesktop','trisMobile','glowIntensity','cosmeticOnly','equipped'];

function validateBlock(b,npcId,role){
  if(!isPlain(b)||!exactKeys(b,BLOCK_KEYS)) return fail('block-shape');
  if(!SLOT_SET.has(b.slot)) return fail('slot-unregistered');
  if(b.blockId!==`ual_${npcId}_${b.slot}`) return fail('block-id-mismatch');
  if(b.joint!==SLOT_JOINTS[b.slot]) return fail('joint-mismatch');
  if(typeof b.labelKo!=='string'||!KO.test(b.labelKo)) return fail('label-ko');
  if(!MAT_SET.has(b.material)) return fail('material-unregistered');
  if(!HEX.test(b.primary)||!HEX.test(b.accent)) return fail('palette');
  const st=ROLE_STYLE[role];
  if(b.primary!==st.primary||b.accent!==st.accent) return fail('palette-role-mismatch');
  if(!isInt(b.trisDesktop,1,CAPS.trisPerBlock)||!isInt(b.trisMobile,0,CAPS.trisPerBlock)) return fail('tris-range');
  if(b.trisMobile>b.trisDesktop) return fail('mobile-over-desktop');
  if(b.glowIntensity!==0) return fail('npc-glow-forbidden');
  if(b.cosmeticOnly!==(b.slot==='cape')) return fail('cosmetic-only');
  if(typeof b.equipped!=='boolean') return fail('equipped');
  if(b.slot!=='cape'&&b.equipped!==true) return fail('slot-unequipped');
  if(b.slot==='cape'&&b.equipped!==st.cape) return fail('cape-role-mismatch');
  return {ok:true};
}
export function validatePreset(input){
  const s=snap(input); if(!s.ok) return fail('input-poisoned');
  const p=s.value;
  if(!isPlain(p)||!exactKeys(p,['id','npcId','nameKo','role','labelKo','blocks'])) return fail('preset-shape');
  const def=NPC_DEFS.find(d=>d[0]===p.npcId);
  if(!def) return fail('npc-unregistered');
  if(p.id!==`ual_preset_${p.npcId}`||p.nameKo!==def[1]||p.role!==def[2]) return fail('preset-identity');
  if(typeof p.labelKo!=='string'||!KO.test(p.labelKo)) return fail('label-ko');
  if(!isPlain(p.blocks)||!exactKeys(p.blocks,SLOTS)) return fail('blocks-shape');
  let td=0,tm=0;
  for(const slot of SLOTS){
    const b=p.blocks[slot];
    if(!isPlain(b)||b.slot!==slot) return fail('block-slot-mismatch');
    const v=validateBlock(b,p.npcId,p.role); if(!v.ok) return v;
    if(b.equipped){ td+=b.trisDesktop; tm+=b.trisMobile; }
  }
  for(const [l,r] of MIRROR_PAIRS){
    if(p.blocks[l].trisDesktop!==p.blocks[r].trisDesktop||p.blocks[l].material!==p.blocks[r].material) return fail('mirror-mismatch');
  }
  if(td>CAPS.totalTrisDesktop||tm>CAPS.totalTrisMobile) return fail('total-budget');
  return {ok:true,totalTrisDesktop:td,totalTrisMobile:tm};
}
export function validateCatalog(input){
  const s=snap(input); if(!s.ok) return fail('input-poisoned');
  const list=s.value;
  if(!Array.isArray(list)||list.length!==12) return fail('catalog-size');
  const seen=new Set(); let townMobile=0;
  for(const p of list){
    const v=validatePreset(p); if(!v.ok) return v;
    if(seen.has(p.npcId)) return fail('duplicate-npc');
    seen.add(p.npcId); townMobile+=v.totalTrisMobile;
  }
  for(const id of NPC_IDS) if(!seen.has(id)) return fail('npc-missing');
  if(townMobile>CAPS.townTrisMobile) return fail('town-budget');
  return {ok:true,count:12,townTrisMobile:townMobile};
}
export function getPreset(npcId){
  if(typeof npcId!=='string') return null;
  return PRESET_BY_NPC.get(npcId) ?? null;
}
export function listPresets(role){
  if(role===undefined) return PRESETS.slice();
  if(typeof role!=='string'||!ROLE_SET.has(role)) return null;
  return PRESETS.filter(p=>p.role===role);
}
// 조립 계획: 기본 프리셋에 슬롯별 equipped 토글(망토만)만 허용. 거울 쌍은 함께만 바뀐다.
export function planAssembly(input){
  const s=snap(input); if(!s.ok) return fail('input-poisoned');
  const q=s.value;
  if(!isPlain(q)||!exactKeys(q,['npcId','capeEquipped'])) return fail('request-shape');
  const preset=getPreset(q.npcId); if(!preset) return fail('npc-unregistered');
  if(typeof q.capeEquipped!=='boolean') return fail('cape-equipped');
  const blocks=SLOTS.map(slot=>{
    const b=preset.blocks[slot];
    return slot==='cape' ? {...b,equipped:q.capeEquipped} : {...b};
  });
  const totalTrisDesktop=blocks.filter(b=>b.equipped).reduce((a,b)=>a+b.trisDesktop,0);
  const totalTrisMobile=blocks.filter(b=>b.equipped).reduce((a,b)=>a+b.trisMobile,0);
  if(totalTrisDesktop>CAPS.totalTrisDesktop||totalTrisMobile>CAPS.totalTrisMobile) return fail('total-budget');
  return {ok:true,npcId:q.npcId,blocks,totalTrisDesktop,totalTrisMobile,
    saveSpec:Object.freeze({atomic:true,capeCosmeticOnly:true,note:'망토는 외형 전용, 저장 장비 슬롯 승격 금지'})};
}
// 마을 전체 동시 표시 예산(12명 모바일 합계)
export function planTownBudget(input){
  const s=snap(input); if(!s.ok) return fail('input-poisoned');
  const q=s.value;
  if(!isPlain(q)||!exactKeys(q,['npcIds'])) return fail('request-shape');
  if(!Array.isArray(q.npcIds)||q.npcIds.length===0||q.npcIds.length>12) return fail('npc-ids');
  const seen=new Set(); let tm=0,td=0;
  for(const id of q.npcIds){
    if(typeof id!=='string'||seen.has(id)) return fail('npc-duplicate');
    seen.add(id);
    const p=getPreset(id); if(!p) return fail('npc-unregistered');
    const v=validatePreset(p); td+=v.totalTrisDesktop; tm+=v.totalTrisMobile;
  }
  return {ok:true,count:seen.size,totalTrisDesktop:td,totalTrisMobile:tm,withinTownCap:tm<=CAPS.townTrisMobile};
}
