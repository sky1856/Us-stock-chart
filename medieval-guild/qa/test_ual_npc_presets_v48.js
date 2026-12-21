// DDD3 QA — 마을 NPC 12명 UAL 프리셋
import { PRESETS, NPC_IDS, SLOTS, CAPS, validatePreset, validateCatalog, getPreset, listPresets, planAssembly, planTownBudget } from '../src/rpg/ual_npc_presets_v48.js';
let pass=0, fail=0;
const t=(name,cond)=>{ if(cond){pass++;} else {fail++; console.log('FAIL',name);} };
const clone=o=>JSON.parse(JSON.stringify(o));

t('catalog 12 ok', validateCatalog(clone(PRESETS)).ok===true);
t('npc ids 12 unique', NPC_IDS.length===12 && new Set(NPC_IDS).size===12);
t('each preset 14 slots', PRESETS.every(p=>Object.keys(p.blocks).length===14 && SLOTS.every(s=>p.blocks[s].slot===s)));
t('no glow', PRESETS.every(p=>SLOTS.every(s=>p.blocks[s].glowIntensity===0)));
t('mobile<desktop', PRESETS.every(p=>SLOTS.every(s=>p.blocks[s].trisMobile<p.blocks[s].trisDesktop)));
t('cape cosmeticOnly', PRESETS.every(p=>p.blocks.cape.cosmeticOnly===true));
t('guard+priest cape on, others off', PRESETS.every(p=>p.blocks.cape.equipped===(p.role==='guard'||p.role==='priest')));
t('getPreset', getPreset('npc_bram_blacksmith')?.nameKo==='브람');
t('getPreset unknown null', getPreset('npc_nope')===null && getPreset('constructor')===null && getPreset(42)===null);
t('listPresets role', listPresets('guard').length===2 && listPresets('merchant').length===2);
t('listPresets bad role null', listPresets('warrior')===null && listPresets('constructor')===null);
t('town budget all', (()=>{const r=planTownBudget({npcIds:[...NPC_IDS]}); return r.ok&&r.count===12&&r.withinTownCap&&r.totalTrisMobile<=CAPS.townTrisMobile;})());
t('town budget dup rejected', planTownBudget({npcIds:['npc_bram_blacksmith','npc_bram_blacksmith']}).ok===false);
t('assembly cape toggle', (()=>{const r=planAssembly({npcId:'npc_rosa_innkeeper',capeEquipped:true}); return r.ok&&r.blocks.find(b=>b.slot==='cape').equipped===true;})());
t('assembly unknown npc', planAssembly({npcId:'npc_nope',capeEquipped:true}).ok===false);

// counterexamples
const mut=(fn)=>{const p=clone(PRESETS[0]); fn(p); return validatePreset(p).ok===false;};
t('glow forged rejected', mut(p=>{p.blocks.chest.glowIntensity=0.5;}));
t('mobile>desktop rejected', mut(p=>{p.blocks.chest.trisMobile=p.blocks.chest.trisDesktop+1;}));
t('huge tris rejected', mut(p=>{p.blocks.chest.trisDesktop=1e250;}));
t('MAX_VALUE rejected', mut(p=>{p.blocks.chest.trisDesktop=Number.MAX_VALUE;}));
t('joint forged rejected', mut(p=>{p.blocks.weaponR.joint='head';}));
t('palette forged rejected', mut(p=>{p.blocks.chest.primary='#000000';}));
t('material unregistered rejected', mut(p=>{p.blocks.chest.material='obsidian';}));
t('mirror mismatch rejected', mut(p=>{p.blocks.shoulderL.trisDesktop+=10;}));
t('cape equipped forged rejected', mut(p=>{p.blocks.cape.equipped=true;})); // bram cape off
t('slot unequipped rejected', mut(p=>{p.blocks.chest.equipped=false;}));
t('identity forged rejected', mut(p=>{p.nameKo='가짜';}));
t('numeric label rejected', mut(p=>{p.blocks.chest.labelKo='123';}));
t('extra key rejected', mut(p=>{p.extra=1;}));
t('duplicate catalog rejected', (()=>{const c=clone(PRESETS); c[1]=clone(c[0]); return validateCatalog(c).ok===false;})());
t('sparse catalog rejected', (()=>{const c=clone(PRESETS); delete c[3]; return validateCatalog(c).ok===false;})());
t('throwing getter not executed', (()=>{
  let calls=0; const p=clone(PRESETS[0]);
  Object.defineProperty(p,'npcId',{enumerable:true,get(){calls++; throw new Error('boom');}});
  const r=validatePreset(p); return r.ok===false && calls===0;
})());
t('non-enumerable getter rejected', (()=>{
  const q={npcId:'npc_bram_blacksmith'};
  Object.defineProperty(q,'capeEquipped',{enumerable:false,get(){throw new Error('boom');}});
  return planAssembly(q).ok===false;
})());
t('prototype key rejected', planAssembly(JSON.parse('{"npcId":"npc_bram_blacksmith","capeEquipped":true,"constructor":1}')).ok===false);

console.log(`DDD3 QA ${pass} pass, ${fail} fail`);
process.exit(fail?1:0);
