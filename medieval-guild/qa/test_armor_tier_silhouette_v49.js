
import assert from 'node:assert/strict';
import {ARMOR_TIERS,validateArmorCatalog,getArmorTier,planSilhouette} from '../src/rpg/armor_tier_silhouette_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
t('catalog',()=>assert.equal(validateArmorCatalog().ok,true));
t('three tiers',()=>assert.equal(ARMOR_TIERS.length,3));
t('silhouette grows',()=>assert.ok(ARMOR_TIERS[2].shoulderScale>ARMOR_TIERS[0].shoulderScale));
t('mobile verts lower',()=>assert.equal(ARMOR_TIERS.every(x=>x.mobileVerts<=x.desktopVerts),true));
t('warrior plate',()=>assert.equal(planSilhouette({tierId:'full_plate',classId:'warrior',quality:'desktop'}).ok,true));
t('mage plate blocked',()=>assert.equal(planSilhouette({tierId:'full_plate',classId:'mage',quality:'desktop'}).ok,false));
t('mage cloth',()=>assert.equal(planSilhouette({tierId:'cloth',classId:'mage',quality:'mobile'}).verts,2100));
t('archer rejected',()=>assert.equal(planSilhouette({tierId:'cloth',classId:'archer',quality:'mobile'}).ok,false));
t('cape cosmetic',()=>assert.equal(planSilhouette({tierId:'leather_chain',classId:'rogue',quality:'mobile'}).blocks.capeCosmeticOnly,true));
t('get tier',()=>assert.equal(getArmorTier('leather_chain').order,2));
t('tampered mobile verts',()=>{const c=ARMOR_TIERS.map(x=>({...x,classes:[...x.classes]}));c[0].mobileVerts=99999;assert.equal(validateArmorCatalog(c).ok,false);});
t('getter',()=>{let c=0;const o={};Object.defineProperty(o,'tierId',{enumerable:true,get(){c++;throw 0;}});assert.equal(planSilhouette(o).ok,false);assert.equal(c,0);});
console.log(`PASS ${n}`);
