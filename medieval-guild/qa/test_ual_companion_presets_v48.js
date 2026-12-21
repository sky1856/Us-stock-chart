// DDD1 QA — 동료 UAL 프리셋 모듈 독립 검증 (node 실행)
import assert from 'node:assert/strict';
import * as M from '../src/rpg/ual_companion_presets_v48.js';

let pass=0, fail=0;
function check(name,fn){ try{ fn(); pass++; }catch(e){ fail++; console.error('FAIL',name,e.message); } }
const clone=v=>JSON.parse(JSON.stringify(v));

// 카탈로그 기본
check('catalog ok 9 presets 14 slots',()=>{
  const r=M.validateCatalog(); assert.equal(r.ok,true); assert.equal(r.count,9); assert.equal(r.slotsPerPreset,14);
  assert.deepEqual(r.companions,['corvan','ria','asel']);
});
check('companion class mapping fixed',()=>{
  assert.equal(M.getPreset('corvan','common').classId,'warrior');
  assert.equal(M.getPreset('ria','rare').classId,'ranger');
  assert.equal(M.getPreset('asel','legendary').classId,'mage');
});
check('unknown companion/grade null',()=>{
  assert.equal(M.getPreset('sera','common'),null);
  assert.equal(M.getPreset('corvan','epic'),null);
  assert.equal(M.getPreset('constructor','common'),null);
});
check('grade tris monotonic + mobile<desktop',()=>{
  for(const id of M.COMPANION_IDS){
    const t=M.GRADES.map(g=>M.validatePreset(M.getPreset(id,g)));
    assert.ok(t.every(r=>r.ok));
    assert.ok(t[0].totalTrisDesktop<t[1].totalTrisDesktop&&t[1].totalTrisDesktop<t[2].totalTrisDesktop);
    for(const r of t) assert.ok(r.totalTrisMobile<r.totalTrisDesktop);
  }
});
check('cape cosmeticOnly, others not',()=>{
  const p=M.getPreset('ria','legendary');
  assert.equal(p.blocks.cape.cosmeticOnly,true);
  for(const s of M.SLOTS) if(s!=='cape') assert.equal(p.blocks[s].cosmeticOnly,false);
});
check('mirror pairs equal tris/material',()=>{
  for(const p of M.PRESETS) for(const [l,r] of M.MIRROR_PAIRS){
    assert.equal(p.blocks[l].trisDesktop,p.blocks[r].trisDesktop);
    assert.equal(p.blocks[l].material,p.blocks[r].material);
  }
});
check('listPresets filters',()=>{
  assert.equal(M.listPresets().presets.length,9);
  assert.equal(M.listPresets({companionId:'asel'}).presets.length,3);
  assert.equal(M.listPresets({classId:'ranger'}).presets.length,3);
  assert.equal(M.listPresets({grade:'rare'}).presets.length,3);
  assert.equal(M.listPresets({classId:'archer'}).ok,false);
  assert.equal(M.listPresets({classId:'paladin'}).ok,false);
  assert.equal(M.listPresets({foo:1}).ok,false);
});

// 위조 반례
check('forged class/weapon/height rejected',()=>{
  const p=clone(M.getPreset('corvan','rare')); p.classId='mage';
  assert.equal(M.validatePreset(p).ok,false);
  const q=clone(M.getPreset('ria','rare')); q.weaponKind='sword_shield';
  assert.equal(M.validatePreset(q).ok,false);
  const h=clone(M.getPreset('asel','rare')); h.heightScale=1.05;
  assert.equal(M.validatePreset(h).ok,false);
  const h2=clone(M.getPreset('asel','rare')); h2.heightScale=1e250;
  assert.equal(M.validatePreset(h2).ok,false);
});
check('huge tris / mobile>desktop rejected',()=>{
  const p=clone(M.getPreset('corvan','common')); p.blocks.chest.trisDesktop=1e250;
  assert.equal(M.validatePreset(p).ok,false);
  const q=clone(M.getPreset('corvan','common')); q.blocks.chest.trisMobile=q.blocks.chest.trisDesktop+1;
  assert.equal(M.validatePreset(q).ok,false);
  const m=clone(M.getPreset('corvan','common')); m.blocks.weaponR.trisMobile=5000;
  assert.equal(M.validatePreset(m).ok,false);
});
check('common glow / palette forgery rejected',()=>{
  const p=clone(M.getPreset('ria','common')); p.blocks.weaponR.glowIntensity=0.5;
  assert.equal(M.validatePreset(p).ok,false);
  const q=clone(M.getPreset('ria','rare')); q.blocks.chest.primary='#000000';
  assert.equal(M.validatePreset(q).ok,false);
  const b=clone(M.getPreset('ria','rare')); b.blocks.chest.blockId='ual_comp_corvan_rare_chest';
  assert.equal(M.validatePreset(b).ok,false);
});
check('duplicate/missing catalog rejected',()=>{
  const list=clone(M.PRESETS); list[8]=clone(list[0]);
  assert.equal(M.validateCatalog(list).ok,false);
  assert.equal(M.validateCatalog(clone(M.PRESETS).slice(0,8)).ok,false);
});
check('sparse + throwing getter not executed',()=>{
  const sparse=new Array(9); sparse[0]=clone(M.PRESETS[0]);
  assert.equal(M.validateCatalog(sparse).ok,false);
  let calls=0;
  const evil={}; Object.defineProperty(evil,'companionId',{enumerable:true,get(){calls++;throw new Error('boom');}});
  assert.equal(M.validatePreset(evil).ok,false); assert.equal(calls,0);
  const evil2={companionId:'corvan',slotGrades:{}};
  Object.defineProperty(evil2.slotGrades,'chest',{enumerable:false,get(){calls++;throw new Error('boom');}});
  assert.equal(M.planAssembly(evil2).ok,false); assert.equal(calls,0);
});
check('prototype keys rejected',()=>{
  assert.equal(M.planAssembly(JSON.parse('{"companionId":"corvan","slotGrades":{"constructor":"rare"}}')).ok,false);
  assert.equal(M.listPresets(JSON.parse('{"companionId":"constructor"}')).ok,false);
});

// 조립/교체/파티
check('planAssembly fills common + atomic save',()=>{
  const r=M.planAssembly({companionId:'asel',slotGrades:{chest:'legendary',weaponR:'rare'}});
  assert.equal(r.ok,true); assert.equal(r.filledSlots.length,12);
  assert.equal(r.blocks.chest,'ual_comp_asel_legendary_chest');
  assert.equal(r.atomicSave.required,true);
  assert.ok(r.totalTrisMobile<r.totalTrisDesktop);
});
check('planAssembly unknown slot/grade/companion rejected',()=>{
  assert.equal(M.planAssembly({companionId:'asel',slotGrades:{ring:'rare'}}).ok,false);
  assert.equal(M.planAssembly({companionId:'asel',slotGrades:{chest:'epic'}}).ok,false);
  assert.equal(M.planAssembly({companionId:'elin',slotGrades:{}}).ok,false);
});
check('planSwap mirror grade enforced',()=>{
  assert.equal(M.planSwap({companionId:'corvan',slot:'shoulderL',grade:'rare',currentSlotGrades:{shoulderR:'common'}}).ok,false);
  const ok=M.planSwap({companionId:'corvan',slot:'shoulderL',grade:'rare',currentSlotGrades:{shoulderR:'rare'}});
  assert.equal(ok.ok,true); assert.equal(ok.joint,'shoulder_l');
  const cape=M.planSwap({companionId:'ria',slot:'cape',grade:'legendary',currentSlotGrades:{}});
  assert.equal(cape.ok,true); assert.equal(cape.cosmeticOnly,true);
});
check('planParty totals + caps',()=>{
  const r=M.planParty({grades:{corvan:'rare',ria:'rare',asel:'rare'}});
  assert.equal(r.ok,true);
  assert.ok(r.totalTrisDesktop<=M.CAPS.partyTrisDesktop);
  assert.ok(r.totalTrisMobile<=M.CAPS.partyTrisMobile);
  assert.equal(Object.keys(r.members).length,3);
  // 전원 전설은 파티 예산 초과로 거부 (모바일 우선 축소 필요)
  assert.equal(M.planParty({grades:{corvan:'legendary',ria:'legendary',asel:'legendary'}}).ok,false);
  assert.equal(M.planParty({grades:{corvan:'rare',ria:'rare'}}).ok,false);
  assert.equal(M.planParty({grades:{corvan:'rare',ria:'rare',asel:'epic'}}).ok,false);
});
check('verification levels separated',()=>{
  assert.equal(M.VERIFICATION_LEVELS.integration,'not-verified');
  assert.equal(M.VERIFICATION_LEVELS.device,'not-verified');
});

console.log(`DDD1 QA: ${pass} pass, ${fail} fail`);
if(fail) process.exit(1);
