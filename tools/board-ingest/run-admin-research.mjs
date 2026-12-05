import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';

// Explicit, single-shot operator entry point. Never run on a rank refresh or reset.
export const endpoint='https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-strategy-research';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const jwt=/^[\w-]+\.[\w-]+\.[\w-]+$/;
function role(token){
  try{return JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))?.role;}
  catch{return null;}
}
const ids=new Set(['crew-1','crew-2','crew-3','crew-4','crew-5','crew-6']);
export async function requestResearch({session,apiKey,requestId,months,crew,confirm},transport=fetch){
  if(confirm!=='연구 시뮬 실행')throw Error('explicit_research_confirmation_required');
  if(!jwt.test(session??'')||role(session)!=='authenticated'||typeof apiKey!=='string'||
     (!(jwt.test(apiKey)&&role(apiKey)==='anon')&&!/^sb_publishable_[\w-]+$/.test(apiKey)))
    throw Error('research_session_required');
  if(!uuid.test(requestId??'')||![3,6,9,12].includes(months)||!Array.isArray(crew)||
      !crew.length||crew.length!==new Set(crew).size||crew.some(x=>!ids.has(x)))
    throw Error('invalid_research_request');
  let response;
  try {
    response=await transport(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),
      headers:{apikey:apiKey,authorization:'Bearer '+session,'content-type':'application/json'},
      body:JSON.stringify({request_id:requestId.toLowerCase(),months,crew:[...crew]})});
  } catch {throw Error('research_request_unconfirmed_reuse_request_id');}
  if(response.status===401||response.status===403)throw Error('research_admin_authorization_required');
  if(response.status===409)throw Error('research_request_conflict');
  if(!response.ok)throw Error('research_request_not_confirmed_reuse_request_id');
  let receipt;
  try{receipt=await response.json();}catch{throw Error('invalid_research_receipt_reuse_request_id');}
  if(!['saved','unchanged'].includes(receipt?.status)||!/^[a-f0-9]{64}$/.test(receipt?.run_id??''))
    throw Error('invalid_research_receipt_reuse_request_id');
  return {track:'별도 전략 연구 시뮬',status:receipt.status,runId:receipt.run_id};
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [requestId,month,crew,confirm]=process.argv.slice(2);
  try{
    const session=readFileSync(0,'utf8').trim();
    const out=await requestResearch({session,apiKey:process.env.CKQ_PUBLISHABLE_KEY,requestId,months:Number(month),crew:crew?.split(','),confirm});
    console.log(JSON.stringify(out));
  }catch(e){console.error(e?.code ? 'research_session_input_unavailable' : e.message);process.exitCode=1;}
}
