
import assert from 'node:assert/strict';
import {CAMP_LINEUP,validateCampLineup,planCampLineup} from '../src/rpg/character_camp_fire_lineup_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
t('catalog',()=>assert.equal(validateCampLineup().ok,true));
t('four classes',()=>assert.deepEqual(CAMP_LINEUP.map(x=>x.classId),['warrior','mage','rogue','ranger']));
t('plan members',()=>assert.equal(planCampLineup({timeMs:1000,reducedMotion:false}).members.length,4));
t('reduced motion smaller breath',()=>{const a=planCampLineup({timeMs:1000,reducedMotion:false}).members[0].breathOffsetM;const b=planCampLineup({timeMs:1000,reducedMotion:true}).members[0].breathOffsetM;assert.ok(Math.abs(b)<=Math.abs(a));});
t('deterministic',()=>assert.deepEqual(planCampLineup({timeMs:500,reducedMotion:false}),planCampLineup({timeMs:500,reducedMotion:false})));
t('archer tamper rejected',()=>{const c=CAMP_LINEUP.map(x=>({...x}));c[3].classId='archer';assert.equal(validateCampLineup(c).ok,false);});
t('spacing tamper rejected',()=>{const c=CAMP_LINEUP.map(x=>({...x}));c[1].angleDeg=c[0].angleDeg;assert.equal(validateCampLineup(c).ok,false);});
t('invalid time',()=>assert.equal(planCampLineup({timeMs:-1,reducedMotion:false}).ok,false));
t('getter',()=>{let c=0;const o={};Object.defineProperty(o,'timeMs',{enumerable:true,get(){c++;throw 0;}});assert.equal(planCampLineup(o).ok,false);assert.equal(c,0);});
t('sparse',()=>assert.equal(validateCampLineup(new Array(4)).ok,false));
console.log(`PASS ${n}`);
