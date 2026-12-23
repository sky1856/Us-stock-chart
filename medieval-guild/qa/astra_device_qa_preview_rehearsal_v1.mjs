export const PINS=Object.freeze([
 ['astra_device_qa_policy_v1','19cb95c210997a377ed5179e9d4836c5aee70985','1f8ec1b1eca74b0ef2f73490fc6a00aab284599b','createDeviceQaPolicy'],
 ['astra_device_qa_web_policy_adapter_v1','9e75ed78163fff31fc44d0f705677fd8bd98b84c','efd11955d76ce87c9208c13e874b7af9ec2d926f','previewDeviceQaJson'],
 ['astra_device_qa_diagnostics_v1','de92c0c512a9f8d218de67b4c07aa00131c1d9a2','d182354f700d575d5fe0c206be4ce59aa1d513ed','diagnoseDeviceQa']
].map(([file,head,blob,name])=>Object.freeze({path:'medieval-guild/src/dungeon/'+file+'.mjs',head,blob,name})));
export function rehearse(preview,diagnose){
 let n=0;const eq=(a,b)=>{if(!Object.is(a,b))throw Error(a+' != '+b);n++;};
 const p={id:'p',scenario:'s',device:'d',renderer:'webgl2',minDurationMs:1,minSamples:1,minCoverage:1,metrics:[{id:'fps',unit:'fps',direction:'min',limit:30,required:true}]};
 const base={policyId:'p',scenario:'s',device:'d',renderer:'webgl2',source:'physical-device',durationMs:1,samples:1,coverage:1,metrics:[{id:'fps',unit:'fps',value:60}],attested:true,authorized:true};
 for(let i=0;i<1000;i++){
  const cases=[[base,'unverified-preview'],[{...base,device:'wrong'},'invalid'],[{...base,metrics:[{id:'fps',unit:'ms',value:60}]},'invalid'],[{...base,metrics:[{id:'fps',unit:'fps',value:10}]},'fail'],[{...base,source:'synthetic'},'incomplete']];
  for(const [e,status] of cases){
   const v=preview(JSON.stringify(p),JSON.stringify(e));eq(v.status,status);eq(v.attested,false);eq(v.authorized,false);
   const d=diagnose({policy:v.status,crosscheck:'consistent',coverage:'complete',render:'observed',source:'unknown'});
   eq(d.status,status==='invalid'?'invalid':status==='fail'?'blocked':'incomplete');eq(d.authorized,false);eq(d.attested,false);
  }
 }
 const deep='['.repeat(10000)+'0'+']'.repeat(10000);
 eq(preview(JSON.stringify(p),deep).status,'invalid');eq(preview(deep,JSON.stringify(base)).status,'invalid');
 return n;
}
