export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN10 전체 게임 마스터 계약 — 순수 로직. 실제 모듈 로드·본편 통합·실기기는 별도 검증.
export const EXPECTED_BATCHES=Object.freeze({
 LLL:Object.freeze(['act2_regions_worldmap_v49.js','act2_story_chapters_v49.js','act2_monsters_elites_v49.js','act2_boss_sand_titan_v49.js','act2_desert_hazards_v49.js','act2_gear_sets_v49.js','act2_oasis_town_npcs_v49.js','act2_relic_excavation_v49.js','act2_companion_quests_v49.js','act2_contract_suite_v49.js']),
 MMM:Object.freeze(['act3_abyss_regions_v49.js','act3_story_finale_v49.js','act3_boss_void_emperor_v49.js','endgame_rift_100f_v49.js','endgame_mythic_craft_v49.js','endgame_paragon_board_v49.js','endgame_boss_rush_v49.js','endgame_rune_words_v49.js','endgame_leaderboard_local_v49.js','act3_endgame_contract_suite_v49.js']),
 NNN:Object.freeze(['guild_territory_upgrade_v49.js','guild_mercenary_dispatch_v49.js','season_pass_milestones_v49.js','monster_bestiary_mastery_v49.js','cosmetic_transmog_wardrobe_v49.js','pet_companion_system_v49.js','fishing_gathering_minigame_v49.js','auction_price_history_v49.js','build_preset_loadouts_v49.js','full_game_master_contract_v49.js']),
});
export const EXPECTED_MODULE_FILES=Object.freeze(Object.values(EXPECTED_BATCHES).flat());
export const CANONICAL_ACT1_BOSS='blood_lord';
export const SAVE_MAX_CHARS=100000;
const fail=(reason,extra={})=>({ok:false,reason,moduleReady:false,releaseReady:false,...extra});
export function validateCatalog(){
 const files=EXPECTED_MODULE_FILES;
 return{ok:files.length===30&&new Set(files).size===30&&files.every(f=>/^[a-z0-9_]+_v49\.js$/.test(f)),
  batches:Object.keys(EXPECTED_BATCHES),moduleCount:files.length};
}
export function evaluateMasterContract(raw){
 const x=snap(raw);
 if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if(!Array.isArray(x.modules)||x.modules.length>100)return fail('modules-shape');
 const expected=new Set(EXPECTED_MODULE_FILES),seen=new Map(),issues=[];
 for(const m of x.modules){
  if(!m||typeof m!=='object'||typeof m.file!=='string'||!isInt(m.qaPassed,0,100000)||!isInt(m.qaTotal,0,100000))
   return fail('module-shape');
  if(seen.has(m.file))issues.push(`duplicate:${m.file}`);
  seen.set(m.file,m);
  if(!expected.has(m.file))issues.push(`unexpected:${m.file}`);
  if(m.qaTotal===0||m.qaPassed!==m.qaTotal)issues.push(`qa-incomplete:${m.file}`);
 }
 for(const f of EXPECTED_MODULE_FILES)if(!seen.has(f))issues.push(`missing:${f}`);
 const save=x.save;
 if(!save||typeof save!=='object'||Array.isArray(save))return fail('save-shape',{issues});
 if(save.version!=='4.8')issues.push('save-version');
 if(!isInt(save.slotCount,0,100)||save.slotCount!==14)issues.push('slot-count');
 if(!isInt(save.serializedChars,0,10000000)||save.serializedChars>SAVE_MAX_CHARS)issues.push('save-size');
 if(!Array.isArray(save.receipts)||save.receipts.length>RECEIPT_LEDGER_CAP||save.receipts.some(r=>typeof r!=='string'))issues.push('receipt-ledger');
 else if(new Set(save.receipts).size!==save.receipts.length)issues.push('receipt-duplicate');
 if(!Array.isArray(save.records)||save.records.some(r=>typeof r!=='string'))issues.push('records-shape');
 else{
  if(save.records.includes('boss_defeat:azgorath'))issues.push('boss-alias-record');
  if(save.act1Complete===true&&!save.records.includes(`boss_defeat:${CANONICAL_ACT1_BOSS}`))issues.push('act1-record-missing');
 }
 if(save.capeIsEquipmentSlot===true)issues.push('cape-equipment-slot');
 const moduleReady=issues.length===0;
 const device=x.device&&typeof x.device==='object'?x.device:{};
 const deviceReady=device.iphoneSafari===true&&device.viewport390===true&&device.reconnectChecked===true;
 return{ok:moduleReady,moduleReady,releaseReady:moduleReady&&deviceReady,deviceReady,
  issues,moduleCount:seen.size,expectedModuleCount:30,
  note:moduleReady&&!deviceReady?'module contract passes; real-device release gate remains closed':null};
}
export function planReleaseGate(raw){
 const r=evaluateMasterContract(raw);
 return{...r,gate:r.releaseReady?'open':'closed',
  required:r.releaseReady?[]:['module-contract','iphone-safari','viewport-390','reconnect-check'].filter((_,i)=>
   i===0?!r.moduleReady:!r.deviceReady)};
}
export function expectedManifest(){
 return EXPECTED_MODULE_FILES.map(file=>({file,qaPassed:0,qaTotal:0}));
}
