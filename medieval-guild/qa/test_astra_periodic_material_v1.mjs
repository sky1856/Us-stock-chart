import assert from 'node:assert/strict';
import {periodicMaterial} from '../src/dungeon/astra_periodic_material_v1.mjs';
let checks=0;
const near=(a,b,t=1e-7)=>{assert.ok(Math.abs(a-b)<=t);checks++};
for(let i=0;i<1000;i++){
 const p={u:(i%97)/97,v:(i%89)/89,cellsX:1+i%16,cellsY:1+i%13,seed:i};
 const a=periodicMaterial(p),b=periodicMaterial({...p,u:p.u+1,v:p.v-1});
 for(const k of ['value','du','dv'])near(a[k],b[k]);
 const h=1e-6;
 near(a.du,(periodicMaterial({...p,u:p.u+h}).value-periodicMaterial({...p,u:p.u-h}).value)/(2*h),1e-5);
 near(a.dv,(periodicMaterial({...p,v:p.v+h}).value-periodicMaterial({...p,v:p.v-h}).value)/(2*h),1e-5);
 assert.ok(a.value>=0&&a.value<=1);checks++;
}
assert.throws(()=>periodicMaterial({u:NaN,v:0}),RangeError);checks++;
assert.throws(()=>periodicMaterial({u:0,v:0,cellsX:0}),RangeError);checks++;
console.log('PASS '+checks);

let reads=0;assert.throws(()=>periodicMaterial({get u(){reads++;return .2},v:0}),RangeError);assert.equal(reads,0);
assert.throws(()=>periodicMaterial(Object.create({u:.2,v:0})),RangeError);assert.throws(()=>periodicMaterial(null),RangeError);
assert.throws(()=>periodicMaterial({u:0,v:0,get seed(){reads++;return 1}}),RangeError);assert.equal(reads,0);
assert.deepEqual(periodicMaterial(Object.assign(Object.create(null),{u:0,v:0})),periodicMaterial({u:0,v:0}));
console.log('PASS input defense');
