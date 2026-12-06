// Trusted server/terminal only. No secret is accepted from a browser or printed.
import {readFile,lstat,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {timingSafeEqual} from 'node:crypto';
import {loadCompetitionBundle,connectCompetitionBundle} from './competition-source.mjs';

const endpoint='https://ysetufmhcimqtpwvewmw.supabase.co/rest/v1/rpc/ckq_import_verified_ai_historical_fills';
const hex=/^[a-f0-9]{64}$/;
const file=async(path,max)=>{
  const stat=await lstat(path);
  if(!stat.isFile()||stat.size<=0||stat.size>max)throw Error('invalid_bundle_file');
  const bytes=await readFile(path);
  if(bytes.length!==stat.size)throw Error('bundle_file_changed');
  return bytes;
};
export async function receiveRound(bundle,{publish=false,approvedRunId,serviceKey,fetcher=fetch,archive}={}){
  const checked=loadCompetitionBundle(bundle);
  const {runId,competitionId,fillCount}=checked.manifest;
  if(!publish)return {runId,competitionId,fillCount,published:false};
  if(!hex.test(approvedRunId??'')||!hex.test(runId)||!timingSafeEqual(Buffer.from(runId),Buffer.from(approvedRunId)))
    throw Error('approved_run_id_required');
  if(typeof serviceKey!=='string'||!serviceKey.trim()||typeof archive!=='function')throw Error('protected_operator_environment_required');
  const auth=Object.freeze({});
  // Preserve the decision and performance CSV before making the public projection visible.
  await archive(checked.csv);
  const r=await connectCompetitionBundle(bundle,{authorizeAdmin:async x=>x===auth,requestAuth:auth,
    appendBatch:async payload=>{
      const response=await fetcher(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
        headers:{apikey:serviceKey,authorization:'Bearer '+serviceKey,'content-type':'application/json'},
        body:JSON.stringify(payload)});
      if(!response.ok)throw Error('board_receiver_rejected_'+response.status);
      return await response.json();
    }});
  return {runId,competitionId,fillCount,published:true,inserted:r.receipt.inserted};
}

async function main(){
  const [mode,scanner,dir,trustedManifestSha256,approvedRunId]=process.argv.slice(2);
  if(!['check','publish'].includes(mode)||!scanner||!dir||!hex.test(trustedManifestSha256??''))
    throw Error('Usage: competition-operator.mjs check|publish SCANNER_JS PRIVATE_RUN_DIR TRUSTED_MANIFEST_SHA256 [APPROVED_RUN_ID]');
  if((await lstat(dir)).mode&0o077)throw Error('run_directory_not_private');
  const dest=resolve(dir,'strategy-review.csv');
  const bundle={scannerBytes:await file(scanner,18000000),
    manifestBytes:await file(join(dir,'manifest.json'),262144),
    fillBytes:await file(join(dir,'fills.json'),16777216),trustedManifestSha256};
  const result=await receiveRound(bundle,{publish:mode==='publish',approvedRunId,
    serviceKey:process.env.CKQ_BOARD_OPERATOR_KEY,
    archive:async csv=>{
      try{await writeFile(dest,csv,{flag:'wx',mode:0o600});}
      catch(e){
        if(e.code!=='EEXIST'||((await lstat(dest)).mode&0o077)||
          !(await file(dest,32000000)).equals(Buffer.from(csv)))throw Error('strategy_archive_conflict');
      }
    }});
  console.log(JSON.stringify(result));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main();
