// CCC1 QA — node medieval-guild/qa/test_ual_slot_presets_v48.js
import assert from 'node:assert/strict';
import { SLOTS, GRADES, CLASSES, PRESETS, CAPS, validatePreset, validateCatalog, getPreset, listPresets, planAssembly, planSwap } from '../src/rpg/ual_slot_presets_v48.js';
let pass=0; const t=(name,fn)=>{ fn(); pass++; console.log('ok -',name); };
const clone=o=>JSON.parse(JSON.stringify(o));

t('catalog 9 presets x 14 slots',()=>{ assert.equal(PRESETS.length,9); assert.equal(SLOTS.length,14); assert.equal(validateCatalog().ok,true); });
t('every preset validates and respects caps',()=>{
  for(const p of PRESETS){ const r=validatePreset(p); assert.equal(r.ok,true,p.id);
    assert.ok(r.totalTrisDesktop<=CAPS.totalTrisDesktop[p.grade]);
    assert.ok(r.totalTrisMobile<=CAPS.totalTrisMobile[p.grade]);
    assert.ok(r.totalTrisMobile<r.totalTrisDesktop); }
});
t('grade tris monotonic per class',()=>{
  for(const c of CLASSES){ const totals=GRADES.map(g=>validatePreset(getPreset(c,g)).totalTrisDesktop);
    assert.ok(totals[0]<totals[1]&&totals[1]<totals[2],c); }
});
t('cape cosmeticOnly, others not',()=>{
  for(const p of PRESETS) for(const s of SLOTS) assert.equal(p.blocks[s].cosmeticOnly, s==='cape');
});
t('mirror pairs equal tris/material',()=>{
  for(const p of PRESETS) for(const [l,r] of [['shoulderL','shoulderR'],['gauntletL','gauntletR'],['greaveL','greaveR']]){
    assert.equal(p.blocks[l].trisDesktop,p.blocks[r].trisDesktop);
    assert.equal(p.blocks[l].material,p.blocks[r].material); }
});
t('getPreset rejects alias/future class and bad grade',()=>{
  assert.equal(getPreset('archer','common'),null);
  assert.equal(getPreset('paladin','common'),null);
  assert.equal(getPreset('warrior','epic'),null);
  assert.equal(getPreset('constructor','common'),null);
});
t('listPresets filters',()=>{
  assert.equal(listPresets().presets.length,9);
  assert.equal(listPresets({classId:'mage'}).presets.length,3);
  assert.equal(listPresets({grade:'legendary'}).presets.length,3);
  assert.equal(listPresets({classId:'archer'}).ok,false);
  assert.equal(listPresets({bogus:1}).ok,false);
});
t('tampered block id/joint/palette rejected',()=>{
  const a=clone(getPreset('warrior','rare')); a.blocks.helm.blockId='ual_warrior_rare_chest';
  assert.equal(validatePreset(a).ok,false);
  const b=clone(getPreset('warrior','rare')); b.blocks.weaponR.joint='hand_l';
  assert.equal(validatePreset(b).ok,false);
  const c=clone(getPreset('mage','common')); c.blocks.chest.primary='#000000';
  assert.equal(validatePreset(c).ok,false);
});
t('mobile>desktop and huge tris rejected',()=>{
  const a=clone(getPreset('ranger','common')); a.blocks.cape.trisMobile=a.blocks.cape.trisDesktop+1;
  assert.equal(validatePreset(a).ok,false);
  const b=clone(getPreset('ranger','legendary')); b.blocks.chest.trisDesktop=1e250;
  assert.equal(validatePreset(b).ok,false);
  const c=clone(getPreset('ranger','legendary')); c.blocks.chest.trisDesktop=Number.MAX_VALUE;
  assert.equal(validatePreset(c).ok,false);
});
t('common glow and missing slot rejected',()=>{
  const a=clone(getPreset('warrior','common')); a.blocks.weaponR.glowIntensity=0.5;
  assert.equal(validatePreset(a).ok,false);
  const b=clone(getPreset('warrior','common')); delete b.blocks.cape;
  assert.equal(validatePreset(b).ok,false);
});
t('duplicate/missing catalog combo rejected',()=>{
  const dup=clone(PRESETS); dup[8]=clone(dup[0]); assert.equal(validateCatalog(dup).ok,false);
  assert.equal(validateCatalog(clone(PRESETS).slice(0,8)).ok,false);
});
t('throwing getter never runs',()=>{
  let calls=0; const evil={}; Object.defineProperty(evil,'classId',{enumerable:true,get(){calls++;throw new Error('x');}});
  assert.equal(planAssembly(evil).ok,false); assert.equal(calls,0);
  const evil2=clone(getPreset('mage','rare'));
  Object.defineProperty(evil2,'grade',{enumerable:false,get(){calls++;throw new Error('y');}});
  assert.equal(validatePreset(evil2).ok,false); assert.equal(calls,0);
});
t('sparse array catalog rejected',()=>{
  const sparse=new Array(9); sparse[0]=clone(PRESETS[0]);
  assert.equal(validateCatalog(sparse).ok,false);
});
t('planAssembly fills unspecified with common and reports',()=>{
  const r=planAssembly({classId:'mage',slotGrades:{weaponR:'legendary',helm:'rare'}});
  assert.equal(r.ok,true); assert.equal(r.blocks.weaponR,'ual_mage_legendary_weaponR');
  assert.equal(r.blocks.chest,'ual_mage_common_chest');
  assert.equal(r.filledSlots.length,12); assert.ok(!r.filledSlots.includes('weaponR'));
  assert.ok(r.totalTrisMobile<r.totalTrisDesktop);
});
t('planAssembly rejects unknown slot/grade/class',()=>{
  assert.equal(planAssembly({classId:'mage',slotGrades:{ring:'rare'}}).ok,false);
  assert.equal(planAssembly({classId:'mage',slotGrades:{helm:'epic'}}).ok,false);
  assert.equal(planAssembly({classId:'rogue',slotGrades:{}}).ok,false);
  assert.equal(planAssembly({classId:'mage',slotGrades:{constructor:'rare'}}).ok,false);
});
t('planSwap mirror grade must match',()=>{
  assert.equal(planSwap({classId:'warrior',slot:'shoulderL',grade:'rare',currentSlotGrades:{shoulderR:'common'}}).ok,false);
  const ok=planSwap({classId:'warrior',slot:'shoulderL',grade:'rare',currentSlotGrades:{shoulderR:'rare'}});
  assert.equal(ok.ok,true); assert.equal(ok.blockId,'ual_warrior_rare_shoulderL');
  assert.equal(planSwap({classId:'warrior',slot:'cape',grade:'legendary',currentSlotGrades:{}}).cosmeticOnly,true);
  assert.equal(planSwap({classId:'warrior',slot:'ring',grade:'rare',currentSlotGrades:{}}).ok,false);
});
console.log(`\n${pass} pass, 0 fail`);
