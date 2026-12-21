export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN9 빌드 프리셋 — 순수 로직. 숫자는 테스트 가설, 본편·실기기 미검증.
export const PRESET_SLOT_COUNT=5;
export const PRESET_CLASSES=Object.freeze(['warrior','mage','rogue','ranger']);
export const EQUIPMENT_SLOTS=Object.freeze(['face','hair','helm','chest','shoulderL','shoulderR','gauntletL','gauntletR','belt','greaveL','greaveR','weaponR','offhandL']);
const CLASS_SET=new Set(PRESET_CLASSES),SLOT_SET=new Set(EQUIPMENT_SLOTS);
const fail=(reason,extra={})=>({ok:false,reason,...extra});
function idArray(raw,max,pattern=ID){
 if(!Array.isArray(raw)||raw.length>max)return null;
 const s=new Set();for(const v of raw){if(typeof v!=='string'||!pattern.test(v)||s.has(v))return null;s.add(v);}
 return s;
}
export function validatePreset(raw){
 const x=snap(raw);
 if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if(typeof x.name!=='string'||x.name.length<1||x.name.length>24||!/[가-힣A-Za-z]/.test(x.name))return fail('preset-name');
 if(!CLASS_SET.has(x.classId))return fail('unknown-class');
 if(!x.equipment||typeof x.equipment!=='object'||Array.isArray(x.equipment))return fail('equipment-shape');
 for(const k of Object.keys(x.equipment)){
  if(k==='cape')return fail('cape-cosmetic-only');
  if(!SLOT_SET.has(k))return fail('unknown-slot');
  const v=x.equipment[k];
  if(v!==null&&(typeof v!=='string'||!ID.test(v)))return fail('equipment-id');
 }
 const skills=idArray(x.skillIds,6);if(!skills)return fail('skill-shape');
 const paragon=idArray(x.paragonNodeIds,36,/^paragon_\d{1,2}$/);if(!paragon)return fail('paragon-shape');
 for(const id of paragon){const num=+id.slice(8);if(num<1||num>36)return fail('paragon-range');}
 if(x.appearanceCapeId!==null&&x.appearanceCapeId!==undefined&&(typeof x.appearanceCapeId!=='string'||!ID.test(x.appearanceCapeId)))return fail('cape-id');
 return{ok:true,classId:x.classId,equipmentCount:Object.values(x.equipment).filter(v=>v!==null).length,
  skillCount:skills.size,paragonCount:paragon.size};
}
function presetList(raw){
 if(!Array.isArray(raw)||raw.length!==PRESET_SLOT_COUNT)return null;
 const out=[];
 for(const p of raw){if(p===null){out.push(null);continue;}
  if(!validatePreset(p).ok)return null;out.push(p);}
 return out;
}
export function planSavePreset(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 if(!isInt(x.slotIndex,0,4)||!EVENT.test(x.eventId||''))return fail('invalid-input');
 const v=validatePreset(x.preset);if(!v.ok)return v;
 const list=presetList(x.existingPresets);if(!list)return fail('preset-list');
 const own=ledger(x.receipts,'build_preset_save:');if(!own)return fail('receipt-ledger');
 const receipt=`build_preset_save:${x.eventId}:${x.slotIndex}:${x.preset.classId}`;
 for(const r of own){const m=/^build_preset_save:([A-Za-z0-9_-]+):(\d):([a-z]+)$/.exec(r);if(!m)return fail('receipt-forged');
  if(m[1]===x.eventId)return r===receipt?{ok:true,duplicate:true,slotIndex:x.slotIndex,receiptId:receipt}:fail('event-reuse');}
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 const next=[...list];next[x.slotIndex]=x.preset;
 return{ok:true,duplicate:false,slotIndex:x.slotIndex,nextPresets:next,receiptId:receipt,
  atomicSave:'preset and receipt must be saved atomically'};
}
export function planSwapPreset(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if(!isInt(x.slotIndex,0,4)||!CLASS_SET.has(x.currentClass))return fail('invalid-input');
 const list=presetList(x.presets);if(!list)return fail('preset-list');
 const preset=list[x.slotIndex];if(!preset)return fail('empty-slot');
 if(preset.classId!==x.currentClass)return fail('class-mismatch',{presetClass:preset.classId});
 const owned=idArray(x.ownedEquipmentIds,1000);if(!owned)return fail('owned-shape');
 for(const [slot,id] of Object.entries(preset.equipment)){
  if(id!==null&&!owned.has(id))return fail('equipment-not-owned',{slot,equipmentId:id});
 }
 const unlocked=idArray(x.unlockedSkillIds,1000);if(!unlocked)return fail('unlocked-shape');
 for(const id of preset.skillIds)if(!unlocked.has(id))return fail('skill-locked',{skillId:id});
 const paragonPoints=x.paragonPoints===undefined?36:x.paragonPoints;
 if(!isInt(paragonPoints,0,36))return fail('invalid-input');
 if(preset.paragonNodeIds.length>paragonPoints)return fail('paragon-points');
 return{ok:true,slotIndex:x.slotIndex,preset,equipment:preset.equipment,skillIds:[...preset.skillIds],
  paragonNodeIds:[...preset.paragonNodeIds],appearanceCapeId:preset.appearanceCapeId||null};
}
export function planDeletePreset(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||!isInt(x.slotIndex,0,4))return fail('invalid-input');
 const list=presetList(x.presets);if(!list)return fail('preset-list');
 if(!list[x.slotIndex])return{ok:true,duplicate:true,slotIndex:x.slotIndex,nextPresets:list};
 const next=[...list];next[x.slotIndex]=null;
 return{ok:true,duplicate:false,slotIndex:x.slotIndex,nextPresets:next};
}
export function validateCatalog(){
 return{ok:PRESET_SLOT_COUNT===5&&EQUIPMENT_SLOTS.length===13&&PRESET_CLASSES.length===4,
  slots:PRESET_SLOT_COUNT,equipmentSlots:EQUIPMENT_SLOTS.length,classes:[...PRESET_CLASSES]};
}
