import { HARBOR_BESTIARY, VERIFICATION_LEVELS, validateCatalog, getCreature, listCreatures, planEncounter } from '../src/dungeon/harbor_bestiary_v44.js';
let pass = 0; let fail = 0;
function check(name, cond) { if (cond) pass += 1; else { fail += 1; console.error('FAIL', name); } }
const clone = () => JSON.parse(JSON.stringify(HARBOR_BESTIARY));
check('catalog valid', validateCatalog().ok);
check('9 creatures', HARBOR_BESTIARY.length === 9);
check('ranks 5/3/1', listCreatures({rank:'normal'}).length===5 && listCreatures({rank:'elite'}).length===3 && listCreatures({rank:'midboss'}).length===1);
check('verification levels', VERIFICATION_LEVELS.dataDefinition==='verified-by-qa' && VERIFICATION_LEVELS.render==='unverified');
check('get midboss', getCreature('harbor_warden')?.phases.join(',')==='70,40,15');
check('get unknown null', getCreature('nope')===null);
check('get non-string null', getCreature(42)===null && getCreature(null)===null && getCreature(Symbol('x'))===null);
check('get frozen copy', Object.isFrozen(getCreature('brine_crab')) && Object.isFrozen(getCreature('brine_crab').stats));
check('list habitat', listCreatures({habitat:'pier'}).length===2);
check('list bad filter', listCreatures({rank:'boss'})===null && listCreatures({bogus:1})===null && listCreatures(null)===null);
check('mobile<=desktop all', HARBOR_BESTIARY.every(c=>c.lod.mobile.tris<=c.lod.desktop.tris && c.lod.mobile.verts<=c.lod.desktop.verts && c.lod.mobile.meshes<=c.lod.desktop.meshes));
function rejects(name, mutate) { const cat=clone(); mutate(cat); let r; try{r=validateCatalog(cat);}catch{check(name,false);return;} check(name, r.ok===false && r.errors.length>0); }
rejects('duplicate id', c=>{c[1].id=c[0].id;});
rejects('duplicate aura', c=>{c[6].auraSource=c[5].auraSource;});
rejects('hp zero', c=>{c[0].stats.hp=0;});
rejects('hp NaN', c=>{c[0].stats.hp=NaN;});
rejects('hp Infinity', c=>{c[0].stats.hp=Infinity;});
rejects('hp huge', c=>{c[0].stats.hp=1e9;});
rejects('atk negative', c=>{c[0].stats.atk=-1;});
rejects('speed MAX_VALUE', c=>{c[0].stats.speedMps=Number.MAX_VALUE;});
rejects('elite hp too low', c=>{c[5].stats.hp=100;});
rejects('midboss hp too low', c=>{c[8].stats.hp=100;});
rejects('numeric name', c=>{c[0].nameKo=23;});
rejects('empty name', c=>{c[0].nameEn='  ';});
rejects('bad rank', c=>{c[0].rank='boss';});
rejects('bad habitat', c=>{c[0].habitat='constructor';});
rejects('unknown key', c=>{c[0].evil=1;});
rejects('missing key', c=>{delete c[0].level;});
rejects('parts null entry', c=>{c[0].parts=[null];});
rejects('parts sparse', c=>{c[0].parts=Array(2);});
rejects('duplicate part', c=>{c[0].parts[1].id=c[0].parts[0].id;});
rejects('bad stdCode', c=>{c[0].parts[0].stdCode='PLASTIC';});
rejects('bad smoothTag', c=>{c[0].parts[0].smoothTag='shiny';});
rejects('mobile meshes 500', c=>{c[0].lod.mobile.meshes=500;});
rejects('mobile tris over desktop', c=>{c[0].lod.mobile.tris=c[0].lod.desktop.tris+1;});
rejects('desktop tris mismatch', c=>{c[0].lod.desktop.tris+=1;});
rejects('phases ascending', c=>{c[8].phases=[15,40];});
rejects('normal with phases', c=>{c[0].phases=[50];});
rejects('normal with aura', c=>{c[0].auraSource='aura:x';});
rejects('elite without aura', c=>{c[5].auraSource=null;});
rejects('duplicate socket', c=>{c[5].sockets[1].socket=c[5].sockets[0].socket;});
rejects('bad socket', c=>{c[0].sockets[0].socket='TailSocket';});
rejects('originY nonzero', c=>{c[0].originY=0.5;});
rejects('catalog sparse', c=>{c[3]=undefined;});
check('catalog not array', validateCatalog('x').ok===false);
check('catalog null', validateCatalog(null).ok===false);
check('catalog empty', validateCatalog([]).ok===false);
{ const cat=clone(); let called=false;
  Object.defineProperty(cat[0],'id',{enumerable:true,get(){called=true;throw new Error('boom');}});
  let r; let threw=false; try{r=validateCatalog(cat);}catch{threw=true;}
  check('throwing id getter fail-closed', !threw && r.ok===false && called===false); }
{ const cat=clone();
  Object.defineProperty(cat,'0',{enumerable:true,get(){throw new Error('boom');}});
  let r; let threw=false; try{r=validateCatalog(cat);}catch{threw=true;}
  check('catalog accessor slot fail-closed', !threw && r.ok===false); }
{ const cat=clone(); cat[0].self=cat[0]; check('circular fail-closed', validateCatalog(cat).ok===false); }
check('encounter ok', planEncounter([{id:'brine_crab',count:4},{id:'anchor_brute',count:1}]).ok);
check('encounter midboss 1', planEncounter([{id:'harbor_warden',count:1}]).ok);
check('encounter midboss 2 rejected', !planEncounter([{id:'harbor_warden',count:2}]).ok);
check('encounter unknown rejected', !planEncounter([{id:'dragon',count:1}]).ok);
check('encounter duplicate rejected', !planEncounter([{id:'brine_crab',count:1},{id:'brine_crab',count:1}]).ok);
check('encounter count 0 rejected', !planEncounter([{id:'brine_crab',count:0}]).ok);
check('encounter count float rejected', !planEncounter([{id:'brine_crab',count:1.5}]).ok);
check('encounter over budget rejected', !planEncounter([{id:'harbor_warden',count:1},{id:'anchor_brute',count:20}]).ok);
check('encounter null rejected', !planEncounter(null).ok);
check('encounter sparse rejected', !planEncounter(Array(1)).ok);
check('encounter extra key rejected', !planEncounter([{id:'brine_crab',count:1,loot:999}]).ok);
console.log(`harbor_bestiary_v44 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
