// CCC1 — UAL 7등신 조립형 영웅 14슬롯 외형 블록 프리셋 (일반·희귀·전설 × 3직업)
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 렌더 검증을 대체하지 않는다.
// cape는 UAL 외형 슬롯이며 현행 저장 장비 슬롯으로 승격하지 않는다(외형 전용).
export const VERIFICATION_LEVELS = Object.freeze({ data:'module-qa-only', integration:'not-verified', device:'not-verified' });
export const SLOTS = Object.freeze(['face','hair','helm','chest','shoulderL','shoulderR','gauntletL','gauntletR','belt','greaveL','greaveR','cape','weaponR','offhandL']);
export const SLOT_JOINTS = Object.freeze({ face:'head', hair:'head', helm:'head', chest:'spine', shoulderL:'shoulder_l', shoulderR:'shoulder_r', gauntletL:'hand_l', gauntletR:'hand_r', belt:'pelvis', greaveL:'shin_l', greaveR:'shin_r', cape:'spine_upper', weaponR:'hand_r', offhandL:'hand_l' });
export const MIRROR_PAIRS = Object.freeze([Object.freeze(['shoulderL','shoulderR']),Object.freeze(['gauntletL','gauntletR']),Object.freeze(['greaveL','greaveR'])]);
export const GRADES = Object.freeze(['common','rare','legendary']);
export const CLASSES = Object.freeze(['warrior','mage','ranger']);
export const MATERIALS = Object.freeze(['cloth','leather','iron','steel','obsidian','crystal','gold_trim']);
export const CAPS = Object.freeze({
  trisPerBlock: Object.freeze({ common:1400, rare:2800, legendary:4800 }),
  totalTrisDesktop: Object.freeze({ common:14000, rare:26000, legendary:48000 }),
  totalTrisMobile: Object.freeze({ common:8000, rare:15000, legendary:24000 }),
  glowIntensity: Object.freeze({ common:0, rare:0.35, legendary:0.8 }),
});
const SLOT_SET=new Set(SLOTS), GRADE_SET=new Set(GRADES), CLASS_SET=new Set(CLASSES), MAT_SET=new Set(MATERIALS);
const CLASS_KO={warrior:'전사',mage:'마법사',ranger:'궁수'};
const GRADE_KO={common:'일반',rare:'희귀',legendary:'전설'};
const SLOT_KO={face:'얼굴',hair:'머리',helm:'투구',chest:'흉갑',shoulderL:'왼견갑',shoulderR:'오른견갑',gauntletL:'왼건틀릿',gauntletR:'오른건틀릿',belt:'허리띠',greaveL:'왼각반',greaveR:'오른각반',cape:'망토',weaponR:'주무기',offhandL:'보조무기'};
// 슬롯별 기본 트라이 비중(합 100)과 등급 배율로 결정론 산출. 모바일은 데스크톱의 55% 내림.
const SLOT_WEIGHT={face:6,hair:7,helm:8,chest:14,shoulderL:6,shoulderR:6,gauntletL:5,gauntletR:5,belt:5,greaveL:6,greaveR:6,cape:10,weaponR:10,offhandL:6};
const GRADE_BASE={common:9000,rare:18000,legendary:32000};
const GRADE_MATERIAL={common:'leather',rare:'steel',legendary:'obsidian'};
const CLASS_PALETTE={warrior:Object.freeze({primary:'#7a2e22',accent:'#c8a24a'}),mage:Object.freeze({primary:'#2e3a7a',accent:'#7ad0e8'}),ranger:Object.freeze({primary:'#2e5a34',accent:'#d8c88a'})};
const GLOW={common:0,rare:0.25,legendary:0.7};
function blockFor(classId,grade,slot){
  const desktop=Math.round(GRADE_BASE[grade]*SLOT_WEIGHT[slot]/100);
  const mobile=Math.floor(desktop*0.55);
  return Object.freeze({
    blockId:`ual_${classId}_${grade}_${slot}`, slot, joint:SLOT_JOINTS[slot],
    labelKo:`${CLASS_KO[classId]} ${GRADE_KO[grade]} ${SLOT_KO[slot]}`,
    material: slot==='cape'||slot==='hair' ? 'cloth' : GRADE_MATERIAL[grade],
    primary:CLASS_PALETTE[classId].primary, accent:CLASS_PALETTE[classId].accent,
    trisDesktop:desktop, trisMobile:mobile, glowIntensity:GLOW[grade],
    cosmeticOnly: slot==='cape',
  });
}
function presetFor(classId,grade){
  const blocks={}; for(const s of SLOTS) blocks[s]=blockFor(classId,grade,s);
  return Object.freeze({ id:`ual_preset_${classId}_${grade}`, classId, grade,
    labelKo:`${CLASS_KO[classId]} ${GRADE_KO[grade]} 조립 프리셋`, blocks:Object.freeze(blocks) });
}
export const PRESETS=Object.freeze(CLASSES.flatMap(c=>GRADES.map(g=>presetFor(c,g))));
export const PRESET_IDS=Object.freeze(PRESETS.map(p=>p.id));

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

function validateBlockSnap(b,classId,grade,slot){
  if(!isPlain(b)||!exactKeys(b,['blockId','slot','joint','labelKo','material','primary','accent','trisDesktop','trisMobile','glowIntensity','cosmeticOnly'])) return fail('block_shape');
  if(b.slot!==slot) return fail('block_slot_mismatch');
  if(b.blockId!==`ual_${classId}_${grade}_${slot}`) return fail('block_id_mismatch');
  if(b.joint!==SLOT_JOINTS[slot]) return fail('block_joint_mismatch');
  if(typeof b.labelKo!=='string'||!KO.test(b.labelKo)) return fail('block_label');
  if(!MAT_SET.has(b.material)) return fail('block_material');
  if(!HEX.test(b.primary)||!HEX.test(b.accent)) return fail('block_color');
  if(b.primary!==CLASS_PALETTE[classId].primary||b.accent!==CLASS_PALETTE[classId].accent) return fail('block_palette_mismatch');
  if(!isInt(b.trisDesktop,1,CAPS.trisPerBlock[grade])) return fail('block_tris_desktop');
  if(!isInt(b.trisMobile,1,CAPS.trisPerBlock[grade])||b.trisMobile>b.trisDesktop) return fail('block_tris_mobile');
  if(typeof b.glowIntensity!=='number'||!(b.glowIntensity>=0)||b.glowIntensity>CAPS.glowIntensity[grade]) return fail('block_glow');
  if(b.cosmeticOnly!==(slot==='cape')) return fail('block_cosmetic_flag');
  return {ok:true};
}
function validatePresetSnap(p){
  if(!isPlain(p)||!exactKeys(p,['id','classId','grade','labelKo','blocks'])) return fail('preset_shape');
  if(!CLASS_SET.has(p.classId)) return fail('preset_class');
  if(!GRADE_SET.has(p.grade)) return fail('preset_grade');
  if(p.id!==`ual_preset_${p.classId}_${p.grade}`) return fail('preset_id_mismatch');
  if(typeof p.labelKo!=='string'||!KO.test(p.labelKo)) return fail('preset_label');
  if(!isPlain(p.blocks)||!exactKeys(p.blocks,SLOTS)) return fail('preset_blocks_shape');
  let td=0,tm=0;
  for(const s of SLOTS){ const r=validateBlockSnap(p.blocks[s],p.classId,p.grade,s); if(!r.ok) return r; td+=p.blocks[s].trisDesktop; tm+=p.blocks[s].trisMobile; }
  if(td>CAPS.totalTrisDesktop[p.grade]) return fail('preset_total_tris_desktop');
  if(tm>CAPS.totalTrisMobile[p.grade]) return fail('preset_total_tris_mobile');
  for(const [l,r] of MIRROR_PAIRS){
    if(p.blocks[l].trisDesktop!==p.blocks[r].trisDesktop||p.blocks[l].material!==p.blocks[r].material) return fail('preset_mirror_mismatch');
  }
  return {ok:true,totalTrisDesktop:td,totalTrisMobile:tm};
}
export function validatePreset(input){ const s=snap(input); if(!s.ok) return fail('input_snapshot'); return validatePresetSnap(s.value); }
export function validateCatalog(input){
  const s=snap(input===undefined?PRESETS:input); if(!s.ok) return fail('input_snapshot');
  const list=s.value;
  if(!Array.isArray(list)||list.length!==CLASSES.length*GRADES.length) return fail('catalog_size');
  const seen=new Set(), combos=new Set();
  for(const p of list){
    const r=validatePresetSnap(p); if(!r.ok) return r;
    if(seen.has(p.id)) return fail('catalog_duplicate_id'); seen.add(p.id);
    const combo=`${p.classId}:${p.grade}`; if(combos.has(combo)) return fail('catalog_duplicate_combo'); combos.add(combo);
  }
  for(const c of CLASSES) for(const g of GRADES) if(!combos.has(`${c}:${g}`)) return fail('catalog_missing_combo');
  return {ok:true,count:list.length,slotsPerPreset:SLOTS.length};
}
export function getPreset(classId,grade){
  if(!CLASS_SET.has(classId)||!GRADE_SET.has(grade)) return null;
  return PRESETS.find(p=>p.classId===classId&&p.grade===grade)||null;
}
export function listPresets(filter){
  const s=snap(filter===undefined?{}:filter); if(!s.ok||!isPlain(s.value)) return fail('input_snapshot');
  const f=s.value;
  if(!Object.keys(f).every(k=>k==='classId'||k==='grade')) return fail('filter_keys');
  if(f.classId!==undefined&&!CLASS_SET.has(f.classId)) return fail('filter_class');
  if(f.grade!==undefined&&!GRADE_SET.has(f.grade)) return fail('filter_grade');
  return {ok:true,presets:PRESETS.filter(p=>(f.classId===undefined||p.classId===f.classId)&&(f.grade===undefined||p.grade===f.grade)).map(p=>p.id)};
}
// 슬롯별 등급 지정으로 조립 계획. 미지정 슬롯은 common으로 채우되 filledSlots에 명시.
export function planAssembly(input){
  const s=snap(input); if(!s.ok||!isPlain(s.value)) return fail('input_snapshot');
  const v=s.value;
  if(!exactKeys(v,['classId','slotGrades'])) return fail('assembly_shape');
  if(!CLASS_SET.has(v.classId)) return fail('assembly_class');
  if(!isPlain(v.slotGrades)) return fail('assembly_slot_grades');
  for(const k of Object.keys(v.slotGrades)){
    if(!SLOT_SET.has(k)) return fail('assembly_unknown_slot');
    if(!GRADE_SET.has(v.slotGrades[k])) return fail('assembly_unknown_grade');
  }
  const blocks={}, filledSlots=[]; let td=0,tm=0;
  for(const slot of SLOTS){
    const grade=v.slotGrades[slot]===undefined?'common':v.slotGrades[slot];
    if(v.slotGrades[slot]===undefined) filledSlots.push(slot);
    const b=getPreset(v.classId,grade).blocks[slot];
    blocks[slot]=b.blockId; td+=b.trisDesktop; tm+=b.trisMobile;
  }
  if(td>CAPS.totalTrisDesktop.legendary||tm>CAPS.totalTrisMobile.legendary) return fail('assembly_tris_cap');
  return {ok:true,classId:v.classId,blocks,filledSlots,totalTrisDesktop:td,totalTrisMobile:tm,
    atomicSave:{required:true,fields:['classId','slotGrades','blocks']}};
}
// 단일 슬롯 교체 검증: 블록이 직업·슬롯과 맞고 거울 쌍이면 반대쪽 등급과 같아야 한다.
export function planSwap(input){
  const s=snap(input); if(!s.ok||!isPlain(s.value)) return fail('input_snapshot');
  const v=s.value;
  if(!exactKeys(v,['classId','slot','grade','currentSlotGrades'])) return fail('swap_shape');
  if(!CLASS_SET.has(v.classId)) return fail('swap_class');
  if(!SLOT_SET.has(v.slot)) return fail('swap_slot');
  if(!GRADE_SET.has(v.grade)) return fail('swap_grade');
  if(!isPlain(v.currentSlotGrades)) return fail('swap_current');
  for(const k of Object.keys(v.currentSlotGrades)){
    if(!SLOT_SET.has(k)||!GRADE_SET.has(v.currentSlotGrades[k])) return fail('swap_current_entry');
  }
  for(const [l,r] of MIRROR_PAIRS){
    if(v.slot===l||v.slot===r){
      const other=v.slot===l?r:l;
      const otherGrade=v.currentSlotGrades[other]===undefined?'common':v.currentSlotGrades[other];
      if(otherGrade!==v.grade) return fail('swap_mirror_grade_mismatch');
    }
  }
  const b=getPreset(v.classId,v.grade).blocks[v.slot];
  return {ok:true,slot:v.slot,blockId:b.blockId,joint:b.joint,cosmeticOnly:b.cosmeticOnly};
}
