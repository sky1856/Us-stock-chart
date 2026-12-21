
import assert from 'node:assert/strict';
import {BUILDINGS,GROUND_ZONES,validateVillageLayout,planLayoutSummary} from '../src/rpg/village_tristram_scale_layout_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
t('layout valid',()=>assert.equal(validateVillageLayout().ok,true));
t('eight buildings',()=>assert.equal(BUILDINGS.length,8));
t('scale range',()=>assert.equal(BUILDINGS.every(b=>b.scale>=2.5&&b.scale<=3),true));
t('ground ratio',()=>assert.equal(GROUND_ZONES.reduce((s,z)=>s+z.ratioPct,0),100));
t('summary',()=>{const r=planLayoutSummary();assert.equal(r.buildingCount,8);assert.ok(r.averageScale>=2.5);});
t('overlap rejected',()=>{const b=BUILDINGS.map(x=>({...x}));b[1].x=b[0].x;b[1].z=b[0].z;assert.equal(validateVillageLayout(b).ok,false);});
t('small scale rejected',()=>{const b=BUILDINGS.map(x=>({...x}));b[0].scale=1.2;assert.equal(validateVillageLayout(b).ok,false);});
t('plaza intrusion rejected',()=>{const b=BUILDINGS.map(x=>({...x}));b[0].x=0;b[0].z=10;assert.equal(validateVillageLayout(b).ok,false);});
t('duplicate rejected',()=>{const b=BUILDINGS.map(x=>({...x}));b[1].id=b[0].id;assert.equal(validateVillageLayout(b).ok,false);});
t('sparse rejected',()=>assert.equal(validateVillageLayout(new Array(8)).ok,false));
t('getter not run',()=>{let c=0;const b=BUILDINGS.map(x=>({...x}));Object.defineProperty(b[0],'scale',{enumerable:true,get(){c++;throw 0;}});assert.equal(validateVillageLayout(b).ok,false);assert.equal(c,0);});
console.log(`PASS ${n}`);
