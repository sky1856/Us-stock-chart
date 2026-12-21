
import assert from 'node:assert/strict';
import {LIGHTING_ZONES,validateLightingCatalog,planLighting} from '../src/rpg/painterly_lighting_presets_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
t('catalog',()=>assert.equal(validateLightingCatalog().ok,true));
t('five zones',()=>assert.equal(LIGHTING_ZONES.length,5));
t('warm key cool shadow',()=>assert.equal(LIGHTING_ZONES.every(z=>z.keyTempK<z.shadowTempK),true));
t('palette 60 30 10',()=>assert.equal(LIGHTING_ZONES.every(z=>z.palette.dominantPct===60&&z.palette.accentPct===10),true));
t('town plan',()=>assert.equal(planLighting({zoneId:'arden_town',reducedFlash:false}).exposure,1.05));
t('reduced flash clamps',()=>{const r=planLighting({zoneId:'shrine',reducedFlash:true});assert.ok(r.exposure<=0.95);assert.equal(r.flashIntensity,0.35);});
t('unknown zone',()=>assert.equal(planLighting({zoneId:'moon',reducedFlash:false}).ok,false));
t('tampered palette',()=>{const c=LIGHTING_ZONES.map(z=>({...z,palette:{...z.palette}}));c[0].palette.dominantPct=50;assert.equal(validateLightingCatalog(c).ok,false);});
t('bad hex',()=>{const c=LIGHTING_ZONES.map(z=>({...z,palette:{...z.palette}}));c[0].keyColor='orange';assert.equal(validateLightingCatalog(c).ok,false);});
t('getter',()=>{let c=0;const o={};Object.defineProperty(o,'zoneId',{enumerable:true,get(){c++;throw 0;}});assert.equal(planLighting(o).ok,false);assert.equal(c,0);});
t('sparse',()=>assert.equal(validateLightingCatalog(new Array(5)).ok,false));
console.log(`PASS ${n}`);
