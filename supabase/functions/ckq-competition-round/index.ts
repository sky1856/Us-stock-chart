import {makeCompetitionHandler} from './handler.mjs';
import {release,crewRound,crewLongRounds,crewEngineSha256,crewLongEngineSha256} from './release-config.ts';

const base=Deno.env.get('SUPABASE_URL'), anon=Deno.env.get('SUPABASE_ANON_KEY');
const serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const settings=Deno.env.get('CKQ_GAME_COMPETITION_CONFIG') ?? JSON.stringify(release.round);
const pin=Deno.env.get('CKQ_GAME_COMPETITION_SCANNER_SHA256') ?? release.scannerSha256;
const commit=Deno.env.get('CKQ_GAME_COMPETITION_SCANNER_COMMIT') ?? release.scannerCommit;
const enginePin=Deno.env.get('CKQ_GAME_COMPETITION_ENGINE_SHA256') ?? release.engineSha256;
const headers={apikey:serviceKey||'',authorization:'Bearer '+serviceKey};
const bucket='ckq-strategy-source-private';
const enc=new TextEncoder(), max=18000000;
type Bytes=Uint8Array<ArrayBuffer>;
type RoundFiles={runId:string;scannerBytes:Bytes;manifestBytes:Bytes;fillBytes:Bytes;
 decisions:unknown[];skipped:unknown[];summary:unknown[]};
const hash=async (data:Bytes)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
async function bounded(r:Response){
 if(!r.ok||!r.body||Number(r.headers.get('content-length'))>max)throw Error('source_unavailable');
 const reader=r.body.getReader();let size=0; const parts=[];
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>max){await reader.cancel();throw Error('source_too_large');}parts.push(value);}
 }finally{reader.releaseLock();}
 const data=new Uint8Array(size);let i=0;
 for(const x of parts){data.set(x,i);i+=x.byteLength;}
 return data;
}
async function preserve(path:string,bytes:Bytes){
 if(bytes.length>max)throw Error('archive_too_large');
 const prefix=base+'/storage/v1/object/';
 const r=await fetch(prefix+bucket+'/'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{...headers,'content-type':'application/octet-stream','x-upsert':'false'},body:bytes});
 if(r.ok)return;
 if(r.status!==400&&r.status!==409)throw Error('archive_not_saved');
 const existing=await bounded(await fetch(prefix+'authenticated/'+bucket+'/'+path,{headers,redirect:'error',signal:AbortSignal.timeout(12000)}));
 if(existing.length!==bytes.length||await hash(existing)!==await hash(bytes))throw Error('archive_conflict');
}
type CrewSelection='chart_crew'|keyof typeof crewLongRounds;
const pinned=new Map<string,ReturnType<typeof load>>();
const snapshots=new Map<string,Promise<Bytes>>();
function snapshot(ref:string,sha:string){
 const key=ref+':'+sha;
 let hit=snapshots.get(key);
 if(!hit){
  hit=(async()=>{
   const bytes=await bounded(await fetch('https://raw.githubusercontent.com/sky1856/Us-stock-chart/'+ref+'/scripts/data.js',
    {redirect:'error',signal:AbortSignal.timeout(12000)}));
   if(await hash(bytes)!==sha)throw Error('scanner_hash_mismatch');
   return bytes;
  })().catch(err=>{snapshots.delete(key);throw err;});
  snapshots.set(key,hit);
 }
 return hit;
}
async function load(selection?:CrewSelection){
 const chart=selection!==undefined;
 const selectedPin=chart?release.scannerSha256:pin, selectedCommit=chart?release.scannerCommit:commit;
 if(!settings||settings.length>10000||!selectedPin||!selectedCommit||!/^[a-f0-9]{40}$/.test(selectedCommit))throw Error('configured_round_unavailable');
 const config=selection===undefined?JSON.parse(settings):selection==='chart_crew'?crewRound:crewLongRounds[selection];
 const scannerBytes=await snapshot(selectedCommit,selectedPin);
 return {scannerBytes,expectedScannerSha256:selectedPin,trustedEngineSha256:!chart?enginePin:selection==='chart_crew'?crewEngineSha256:crewLongEngineSha256,config};
}
Deno.serve(makeCompetitionHandler({
 includeContext:true,
 enabled:!!(base&&anon&&serviceKey)&&Deno.env.get('CKQ_GAME_COMPETITION_ENABLED')!=='false',
 async verifyUser(authorization:string){
  const r=await fetch(base+'/auth/v1/user',{redirect:'error',signal:AbortSignal.timeout(5000),headers:{apikey:anon||'',authorization}});
  if([401,403,404].includes(r.status))return null;
  if(!r.ok)throw Error('auth_unavailable');
  return r.json();
 },
 async loadPinnedRound(selection?:string){
  const key=selection??'legacy';
  let result=pinned.get(key);
  if(!result){
   result=load(selection as CrewSelection|undefined).catch(err=>{pinned.delete(key);throw err;});
   pinned.set(key,result);
  }
  return result;
 },
 async archive(x:RoundFiles,csv:string){
  const prefix='competition/'+x.runId+'/';
  const data=enc.encode(JSON.stringify({decisions:x.decisions,skipped:x.skipped,summary:x.summary}));
  await Promise.all([
   preserve('competition/snapshots/'+await hash(x.scannerBytes)+'.js',x.scannerBytes),
   preserve(prefix+'manifest.json',x.manifestBytes),preserve(prefix+'fills.json',x.fillBytes),
   preserve(prefix+'analysis.json',data),preserve(prefix+'strategy-review.csv',enc.encode(csv))
  ]);
 },
 async appendBatch(payload:Record<string,unknown>,selection?:string){
  const years=selection==='chart_crew_2y'?2:selection==='chart_crew_3y'?3:selection==='chart_crew_5y'?5:0;
  const rpc=years?'ckq_import_verified_ai_historical_fills_years':'ckq_import_verified_ai_historical_fills';
  const r=await fetch(base+'/rest/v1/rpc/'+rpc,{method:'POST',redirect:'error',
    headers:{...headers,'content-type':'application/json'},signal:AbortSignal.timeout(12000),body:JSON.stringify(years?{...payload,p_years:years}:payload)});
  if(!r.ok)throw Error('board_receiver_rejected');
  return r.json();
 }
}));
