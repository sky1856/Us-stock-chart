// Advisory diagnosis of normalized host outcomes, not a policy evaluator.
export function diagnoseDeviceQa(input){
 const invalid=()=>Object.freeze({status:'invalid',reasons:Object.freeze(['invalid-input']),attested:false,authorized:false});
 try{
 const own=k=>{const d=Object.getOwnPropertyDescriptor(input,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field');return d.value;};
 const policy=own('policy'),crosscheck=own('crosscheck'),coverage=own('coverage'),render=own('render'),source=own('source');
 const sets=[['reported-pass','fail','incomplete','invalid','unverified-preview'],['consistent','consistent-incomplete','mismatch','invalid'],['complete','incomplete'],['observed','incomplete'],['physical-device','synthetic','emulated','unknown']];
 if(![policy,crosscheck,coverage,render,source].every((v,i)=>sets[i].includes(v)))return invalid();
 const reasons=[];
 if(policy==='invalid'||crosscheck==='invalid')reasons.push('invalid-evidence');
 if(policy==='fail')reasons.push('threshold-failure');
 if(crosscheck==='mismatch')reasons.push('capture-report-mismatch');
 if(policy==='incomplete')reasons.push('policy-incomplete');
 if(policy==='unverified-preview')reasons.push('preview-only');
 if(crosscheck==='consistent-incomplete')reasons.push('crosscheck-incomplete');
 if(coverage==='incomplete')reasons.push('coverage-incomplete');
 if(render==='incomplete')reasons.push('render-incomplete');
 if(source!=='physical-device')reasons.push('nonphysical-or-unknown-source');
 const status=policy==='invalid'||crosscheck==='invalid'?'invalid':policy==='fail'||crosscheck==='mismatch'?'blocked':reasons.length?'incomplete':'review-required';
 return Object.freeze({status,reasons:Object.freeze(reasons),attested:false,authorized:false});
 }catch{return invalid();}
}
