import {createEngineReleaseBinding} from '../src/dungeon/astra_engine_release_binding_v1.mjs';
import assert from 'node:assert/strict';
let count=0;const eq=(a,b)=>{assert.equal(a,b);count++;};
for(let i=0;i<1000;i++){
 const build=i.toString(16).padStart(40,'0'),id='release-'+i;
 const requirements=['pc','ios','android'].map(target=>({id:target,target,scenario:'combat',source:'device'}));
 const gate=createEngineReleaseBinding({id,build,requirements});
 const records=requirements.map(r=>({...r,build,status:'pass',reference:'ref-'+r.id}));
 const run=records=>gate.evaluate({manifestId:id,build,records});
 eq(run(records).status,'reported-complete');eq(run(records).authorized,false);eq(run(records).attested,false);
 eq(run(records.slice(1)).status,'incomplete');
 for(const k of ['target','scenario','source','build','id'])eq(run([{...records[0],[k]:'wrong'},...records.slice(1)]).status,'invalid');
 eq(run([records[0],{...records[1],reference:records[0].reference},records[2]]).status,'invalid');
 eq(run([{...records[0],status:'fail'},...records.slice(1)]).status,'blocked');
 eq(run([{...records[0],status:'unknown',reference:null},...records.slice(1)]).status,'incomplete');
 requirements[0].target='changed';eq(run(records).status,'reported-complete');
}
console.log(count+' PASS');
