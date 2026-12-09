import {produceCompetition} from '../../../tools/board-ingest/competition-producer.mjs';
import {loadCompetitionBundle,connectCompetitionBundle} from '../../../tools/board-ingest/competition-source.mjs';
import {buildCompetitionScorecard} from '../../../tools/board-ingest/competition-scorecard.mjs';
const allowedRounds=new Set(['chart_crew','chart_crew_2y','chart_crew_3y','chart_crew_5y']);
const hex=/^[a-f0-9]{64}$/;
const origin='https://sky1856.github.io';
const headers={'content-type':'application/json','cache-control':'no-store','access-control-allow-origin':origin,
 'access-control-allow-headers':'authorization, apikey, content-type','access-control-allow-methods':'POST, OPTIONS','vary':'Origin'};
const reply=(content,status)=>new Response(JSON.stringify(content),{status,headers});
async function small(req){
 const reader=req.body?.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
 if(!reader)throw Error('invalid_request');
 let size=0, s='';
 try{
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>512){await reader.cancel();throw Error('invalid_request');}
   s+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(s+decoder.decode());
 }finally{reader.releaseLock();}
}
export function makeCompetitionHandler(deps){
 return async req=>{
  const o=req.headers.get('origin');
  if(o&&o!==origin)return reply({error:'forbidden'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply({error:'method_not_allowed'},405);
  if(!deps.enabled)return reply({error:'competition_not_enabled'},503);
  const auth=req.headers.get('authorization')||'';
  if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))return reply({error:'admin_session_required'},401);
  let user;
  try{user=await deps.verifyUser(auth);}catch{return reply({error:'authentication_unavailable'},503);}
  if(user?.is_anonymous!==false||user.app_metadata?.ckq_game_competition_admin!==true)
    return reply({error:'competition_admin_required'},403);
  let p;
  try{
   p=await small(req);
   const hasRound=Object.hasOwn(p,'round');
   if(hasRound&&!allowedRounds.has(p.round))throw Error('invalid_request');
   const keys=Object.keys(p).filter(k=>k!=='round').sort().join(',');
   if(!(p.action==='preview'&&keys==='action')&&
     !(p.action==='publish'&&keys==='action,manifest_sha256,run_id'&&hex.test(p.run_id)&&hex.test(p.manifest_sha256)))
    return reply({error:'invalid_request'},400);
  }catch{return reply({error:'invalid_request'},400);}
  try{
   const {scannerBytes,expectedScannerSha256,config,trustedEngineSha256}=await deps.loadPinnedRound(p.round);
   if(!hex.test(trustedEngineSha256??'')||!hex.test(expectedScannerSha256??''))throw Error('missing_source_pin');
   const x=await produceCompetition({scannerBytes,expectedScannerSha256,config,trustedEngineSha256});
   const preview={run_id:x.runId,manifest_sha256:x.manifestSha256,fill_count:x.fillCount,
      competition_id:config.competitionId,from:config.from,to:config.to,publishable:config.publicBoardApproved===true};
   if(p.action==='preview')return reply({...preview,status:'preview',scorecard:buildCompetitionScorecard(x,config)},200);
   if(p.run_id!==x.runId||p.manifest_sha256!==x.manifestSha256)return reply({error:'round_changed_preview_again'},409);
   if(!preview.publishable)return reply({error:'round_not_approved'},403);
   if(!x.fillCount)return reply({...preview,status:'no_fills'},200);
   const bundle={...x,trustedManifestSha256:p.manifest_sha256};
   const checked=loadCompetitionBundle(bundle);
   await deps.archive(x,checked.csv);
   const r=await connectCompetitionBundle(bundle,{authorizeAdmin:async k=>k===user,requestAuth:user,appendBatch:rows=>deps.appendBatch(rows,p.round),includeContext:deps.includeContext===true});
   return reply({...preview,status:'saved',inserted:r.receipt.inserted},200);
  }catch{return reply({error:'competition_unavailable'},503);}
 };
}
