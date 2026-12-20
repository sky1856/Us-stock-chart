// XX6 — 대장간 제작·강화 레시피 & 장비 분해 재료 반환 테이블
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 경제 검증을 대체하지 않는다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});
export const CAPS = Object.freeze({ qty: 999, silver: 1000000, level: 60, itemLevel: 60, inventoryPerMaterial: 9999 });
export const GRADES = Object.freeze(['common','uncommon','rare','epic','legendary','mythic']);
export const CATEGORIES = Object.freeze(['weapon','armor','accessory','consumable']);
const GRADE_SET = new Set(GRADES), CAT_SET = new Set(CATEGORIES);

export const MATERIALS = Object.freeze([
  ['iron_ore','철광석',1],['steel_ingot','강철 주괴',2],['mithril','미스릴',4],
  ['leather','가죽',1],['oak_wood','참나무 목재',1],['salt_crystal','소금 결정',2],
  ['ember_core','잿불 핵',3],['frost_shard','서리 파편',3],['venom_gland','독샘',3],
  ['holy_relic_fragment','성물 파편',4],['arcane_dust','비전 가루',3],['dragon_scale','용 비늘',5],
].map(([id,nameKo,tier])=>Object.freeze({id,nameKo,tier,stackCap:999})));
export const MATERIAL_IDS = Object.freeze(MATERIALS.map(m=>m.id));
const MAT_SET = new Set(MATERIAL_IDS);

const R=(id,nameKo,category,grade,requiredLevel,silverCost,inputs)=>Object.freeze({
  id,nameKo,category,grade,requiredLevel,silverCost,station:'blacksmith',
  output:Object.freeze({itemId:id,qty:1}),
  inputs:Object.freeze(inputs.map(([materialId,qty])=>Object.freeze({materialId,qty}))),
});
export const RECIPES = Object.freeze([
  R('craft_iron_sword','철 검','weapon','common',1,50,[['iron_ore',5],['oak_wood',2]]),
  R('craft_steel_blade','강철 칼날','weapon','uncommon',8,180,[['steel_ingot',4],['leather',2]]),
  R('craft_saltbrand','소금불꽃 검','weapon','rare',16,600,[['steel_ingot',6],['salt_crystal',4],['ember_core',2]]),
  R('craft_mithril_bow','미스릴 활','weapon','epic',28,1800,[['mithril',5],['oak_wood',6],['arcane_dust',3]]),
  R('craft_leather_armor','가죽 갑옷','armor','common',1,40,[['leather',8]]),
  R('craft_steel_plate','강철 판금','armor','rare',18,750,[['steel_ingot',10],['leather',4]]),
  R('craft_frostguard','서리수호 갑옷','armor','epic',30,2200,[['mithril',6],['frost_shard',5]]),
  R('craft_dragonscale_armor','용비늘 갑옷','armor','legendary',42,6000,[['dragon_scale',6],['mithril',8],['ember_core',4]]),
  R('craft_salt_amulet','소금 목걸이','accessory','uncommon',10,250,[['salt_crystal',3],['arcane_dust',2]]),
  R('craft_holy_ring','성물 반지','accessory','epic',32,2500,[['holy_relic_fragment',3],['mithril',3]]),
  R('craft_venom_dagger','독 단검','weapon','rare',20,800,[['steel_ingot',3],['venom_gland',4]]),
  R('craft_elixir','회복 영약','consumable','uncommon',6,120,[['salt_crystal',2],['arcane_dust',1]]),
]);
export const RECIPE_IDS = Object.freeze(RECIPES.map(r=>r.id));

// 강화 +1..+10: 성공률 단조 감소, 실패 시 파괴/하락 없음(유지) — 세이브 안전 규격
export const ENHANCE_TABLE = Object.freeze(Array.from({length:10},(_,i)=>{
  const toLevel=i+1;
  return Object.freeze({
    toLevel,
    successRatePct: Math.max(30, 100 - i*8), // 100,92,...,28->30 하한? i=9 =>28 =>30
    silverCost: 100*toLevel*toLevel,
    inputs: Object.freeze([Object.freeze({materialId: toLevel<=5?'steel_ingot':(toLevel<=8?'mithril':'dragon_scale'), qty: toLevel})]),
    statMultiplierPct: 100 + toLevel*5,
    failEffect:'keep',
  });
}));
export const MAX_ENHANCE_LEVEL = 10;

// 분해 반환: 등급별 재료/은화 범위 (min<=max, 등급 오를수록 단조 증가)
const D=(grade,materialId,minQty,maxQty,silverMin,silverMax)=>Object.freeze({grade,materialId,minQty,maxQty,silverMin,silverMax});
export const DISMANTLE_TABLE = Object.freeze([
  D('common','iron_ore',1,3,5,15),
  D('uncommon','steel_ingot',1,3,20,50),
  D('rare','salt_crystal',2,5,80,180),
  D('epic','mithril',2,5,300,650),
  D('legendary','dragon_scale',1,3,1200,2500),
  D('mythic','holy_relic_fragment',2,4,4000,8000),
]);

// ---- fail-closed snapshot helpers ----
function isPlain(o){ if(!o||typeof o!=='object'||Array.isArray(o)) return false; const p=Object.getPrototypeOf(o); return p===Object.prototype||p===null; }
function snap(v, seen=new Set()){
  if(v===null||typeof v==='string'||typeof v==='boolean') return {ok:true,value:v};
  if(typeof v==='number') return Number.isFinite(v)?{ok:true,value:v}:{ok:false};
  if(Array.isArray(v)){
    if(seen.has(v)) return {ok:false}; seen.add(v);
    if(Object.keys(v).length!==v.length) return {ok:false}; // sparse/extra
    const out=[];
    for(let i=0;i<v.length;i++){ const d=Object.getOwnPropertyDescriptor(v,i); if(!d||!('value' in d)) return {ok:false}; const s=snap(d.value,seen); if(!s.ok) return {ok:false}; out.push(s.value); }
    seen.delete(v); return {ok:true,value:out};
  }
  if(isPlain(v)){
    if(seen.has(v)) return {ok:false}; seen.add(v);
    const out={};
    for(const k of Object.keys(v)){
      if(k==='__proto__'||k==='constructor'||k==='prototype') return {ok:false};
      const d=Object.getOwnPropertyDescriptor(v,k); if(!d||!('value' in d)) return {ok:false};
      const s=snap(d.value,seen); if(!s.ok) return {ok:false}; out[k]=s.value;
    }
    seen.delete(v); return {ok:true,value:out};
  }
  return {ok:false};
}
const isInt=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
const hasKorean=s=>typeof s==='string'&&/[가-힣]/.test(s)&&s.length<=40;

export function validateRecipe(input){
  const s=snap(input); if(!s.ok) return {ok:false,errors:['polluted-input']};
  const r=s.value, e=[];
  if(!isPlain(r)) return {ok:false,errors:['not-object']};
  if(typeof r.id!=='string'||!/^[a-z][a-z0-9_]{2,40}$/.test(r.id)) e.push('id');
  if(!hasKorean(r.nameKo)) e.push('nameKo');
  if(!CAT_SET.has(r.category)) e.push('category');
  if(!GRADE_SET.has(r.grade)) e.push('grade');
  if(!isInt(r.requiredLevel,1,CAPS.level)) e.push('requiredLevel');
  if(!isInt(r.silverCost,0,CAPS.silver)) e.push('silverCost');
  if(r.station!=='blacksmith') e.push('station');
  if(!isPlain(r.output)||r.output.itemId!==r.id||r.output.qty!==1) e.push('output');
  if(!Array.isArray(r.inputs)||r.inputs.length<1||r.inputs.length>6) e.push('inputs');
  else{
    const seen=new Set();
    for(const inp of r.inputs){
      if(!isPlain(inp)||!MAT_SET.has(inp.materialId)||!isInt(inp.qty,1,CAPS.qty)) e.push('input-entry');
      else if(seen.has(inp.materialId)) e.push('input-duplicate');
      else seen.add(inp.materialId);
    }
  }
  return {ok:e.length===0,errors:e};
}
export function validateCatalog(recipes=RECIPES, materials=MATERIALS){
  const s=snap(recipes), sm=snap(materials);
  if(!s.ok||!sm.ok||!Array.isArray(s.value)||!Array.isArray(sm.value)) return {ok:false,errors:['polluted-input']};
  const e=[];
  if(s.value.length===0) e.push('empty-recipes');
  if(sm.value.length!==MATERIAL_IDS.length) e.push('materials-count');
  const mids=new Set();
  for(const m of sm.value){
    if(!isPlain(m)||!MAT_SET.has(m.id)||!hasKorean(m.nameKo)||!isInt(m.tier,1,5)||m.stackCap!==999) e.push('material-entry');
    else if(mids.has(m.id)) e.push('material-duplicate'); else mids.add(m.id);
  }
  const ids=new Set();
  for(const r of s.value){
    const v=validateRecipe(r); if(!v.ok) e.push(...v.errors);
    else if(ids.has(r.id)) e.push('recipe-duplicate'); else ids.add(r.id);
  }
  // 강화/분해 표 규격
  for(let i=0;i<ENHANCE_TABLE.length;i++){
    const t=ENHANCE_TABLE[i];
    if(t.toLevel!==i+1||t.failEffect!=='keep'||t.successRatePct<30||t.successRatePct>100) e.push('enhance-entry');
    if(i>0&&(t.successRatePct>ENHANCE_TABLE[i-1].successRatePct||t.silverCost<=ENHANCE_TABLE[i-1].silverCost)) e.push('enhance-monotonic');
  }
  if(DISMANTLE_TABLE.length!==GRADES.length) e.push('dismantle-count');
  DISMANTLE_TABLE.forEach((d,i)=>{
    if(d.grade!==GRADES[i]||!MAT_SET.has(d.materialId)||d.minQty<1||d.maxQty<d.minQty||d.silverMax<d.silverMin) e.push('dismantle-entry');
    if(i>0&&d.silverMin<=DISMANTLE_TABLE[i-1].silverMin) e.push('dismantle-monotonic');
  });
  return {ok:e.length===0,errors:e,recipeCount:s.value.length,materialCount:sm.value.length};
}
export function getRecipe(id){ return typeof id==='string'?RECIPES.find(r=>r.id===id)??null:null; }
export function listRecipes(filter){
  if(filter===undefined) return [...RECIPES];
  const s=snap(filter); if(!s.ok||!isPlain(s.value)) return null;
  const f=s.value;
  if(f.category!==undefined&&!CAT_SET.has(f.category)) return null;
  if(f.grade!==undefined&&!GRADE_SET.has(f.grade)) return null;
  return RECIPES.filter(r=>(f.category===undefined||r.category===f.category)&&(f.grade===undefined||r.grade===f.grade));
}
function validInventory(inv){
  const s=snap(inv); if(!s.ok||!isPlain(s.value)) return null;
  for(const [k,v] of Object.entries(s.value)){
    if(!MAT_SET.has(k)||!isInt(v,0,CAPS.inventoryPerMaterial)) return null;
  }
  return s.value;
}
function validReceipt(receiptId, claimed){
  if(typeof receiptId!=='string'||!/^[A-Za-z0-9:_-]{2,80}$/.test(receiptId)) return null;
  const s=snap(claimed??[]); if(!s.ok||!Array.isArray(s.value)) return null;
  if(s.value.some(x=>typeof x!=='string')) return null;
  return {receiptId, already:s.value.includes(receiptId)};
}
function roll(rng){
  let v;
  try{ v = typeof rng==='function'?rng():(rng&&typeof rng==='object'&&typeof rng.next==='function'?rng.next():undefined); }
  catch{ return null; }
  return (typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<1)?v:null;
}
function consume(inv, inputs){
  const missing=[];
  for(const inp of inputs){ const have=inv[inp.materialId]??0; if(have<inp.qty) missing.push({materialId:inp.materialId,need:inp.qty,have}); }
  if(missing.length) return {ok:false,missing};
  const next={...inv};
  for(const inp of inputs) next[inp.materialId]-=inp.qty;
  return {ok:true,nextInventory:next};
}
const atomic=(receiptId)=>({claimReceiptId:receiptId,idempotencyKey:`xx6:${receiptId}`,atomicSaveWith:['inventory','silver','claimedReceiptIds']});

export function planCraft(input){
  const s=snap(input); if(!s.ok||!isPlain(s.value)) return {ok:false,errors:['polluted-input']};
  const {recipeId,inventory,silver,level,receiptId,claimedReceiptIds}=s.value;
  const recipe=getRecipe(recipeId); if(!recipe) return {ok:false,errors:['unregistered-recipe']};
  const inv=validInventory(inventory); if(!inv) return {ok:false,errors:['inventory']};
  if(!isInt(silver,0,CAPS.silver*10)) return {ok:false,errors:['silver']};
  if(!isInt(level,1,CAPS.level)) return {ok:false,errors:['level']};
  const rc=validReceipt(receiptId,claimedReceiptIds); if(!rc) return {ok:false,errors:['receipt']};
  if(rc.already) return {ok:false,errors:['already-claimed'],consumeNothing:true};
  if(level<recipe.requiredLevel) return {ok:false,errors:['level-too-low'],consumeNothing:true};
  if(silver<recipe.silverCost) return {ok:false,errors:['silver-insufficient'],consumeNothing:true};
  const c=consume(inv,recipe.inputs);
  if(!c.ok) return {ok:false,errors:['materials-insufficient'],missing:c.missing,consumeNothing:true};
  return {ok:true,recipeId,output:{...recipe.output},nextInventory:c.nextInventory,nextSilver:silver-recipe.silverCost,...atomic(receiptId)};
}
function extractFields(input, keys){
  if(!isPlain(input)) return null;
  const out={};
  for(const k of keys){
    const d=Object.getOwnPropertyDescriptor(input,k);
    if(d===undefined){ out[k]=undefined; continue; }
    if(!('value' in d)) return null; // accessor: never invoke getter
    out[k]=d.value;
  }
  return out;
}
export function planEnhance(input){
  const f=extractFields(input,['currentLevel','inventory','silver','receiptId','claimedReceiptIds','rng']);
  if(!f) return {ok:false,errors:['polluted-input']};
  const s=snap({currentLevel:f.currentLevel,inventory:f.inventory,silver:f.silver,receiptId:f.receiptId,claimedReceiptIds:f.claimedReceiptIds??[]});
  if(!s.ok) return {ok:false,errors:['polluted-input']};
  const {currentLevel,inventory,silver,receiptId,claimedReceiptIds}=s.value;
  const rng=f.rng;
  if(!isInt(currentLevel,0,MAX_ENHANCE_LEVEL)) return {ok:false,errors:['currentLevel']};
  if(currentLevel>=MAX_ENHANCE_LEVEL) return {ok:false,errors:['max-level'],consumeNothing:true};
  const inv=validInventory(inventory); if(!inv) return {ok:false,errors:['inventory']};
  if(!isInt(silver,0,CAPS.silver*10)) return {ok:false,errors:['silver']};
  const rc=validReceipt(receiptId,claimedReceiptIds); if(!rc) return {ok:false,errors:['receipt']};
  if(rc.already) return {ok:false,errors:['already-claimed'],consumeNothing:true};
  const t=ENHANCE_TABLE[currentLevel];
  if(silver<t.silverCost) return {ok:false,errors:['silver-insufficient'],consumeNothing:true};
  const c=consume(inv,t.inputs);
  if(!c.ok) return {ok:false,errors:['materials-insufficient'],missing:c.missing,consumeNothing:true};
  const v=roll(rng); if(v===null) return {ok:false,errors:['invalid-rng'],consumeNothing:true};
  const success=v*100<t.successRatePct;
  return {ok:true,success,toLevel:success?t.toLevel:currentLevel,failEffect:success?null:'keep',
    statMultiplierPct:success?t.statMultiplierPct:100+currentLevel*5,
    nextInventory:c.nextInventory,nextSilver:silver-t.silverCost,...atomic(receiptId)};
}
export function planDismantle(input){
  const f=extractFields(input,['grade','itemLevel','receiptId','claimedReceiptIds','rng']);
  if(!f) return {ok:false,errors:['polluted-input']};
  const s=snap({grade:f.grade,itemLevel:f.itemLevel,receiptId:f.receiptId,claimedReceiptIds:f.claimedReceiptIds??[]});
  if(!s.ok) return {ok:false,errors:['polluted-input']};
  const {grade,itemLevel,receiptId,claimedReceiptIds}=s.value;
  const rng=f.rng;
  if(!GRADE_SET.has(grade)) return {ok:false,errors:['grade']};
  if(!isInt(itemLevel,1,CAPS.itemLevel)) return {ok:false,errors:['itemLevel']};
  const rc=validReceipt(receiptId,claimedReceiptIds); if(!rc) return {ok:false,errors:['receipt']};
  if(rc.already) return {ok:false,errors:['already-claimed'],consumeNothing:true};
  const d=DISMANTLE_TABLE.find(x=>x.grade===grade);
  const v1=roll(rng); if(v1===null) return {ok:false,errors:['invalid-rng'],consumeNothing:true};
  const v2=roll(rng); if(v2===null) return {ok:false,errors:['invalid-rng'],consumeNothing:true};
  const qty=d.minQty+Math.floor(v1*(d.maxQty-d.minQty+1));
  const silver=d.silverMin+Math.floor(v2*(d.silverMax-d.silverMin+1));
  return {ok:true,grade,returns:[{materialId:d.materialId,qty}],silver,...atomic(receiptId)};
}
