const ORIGIN='https://sky1856.github.io';
const HEADERS={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
type Deps={url:string,key:string,fetcher:typeof fetch,now:()=>number};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const rev=/^[a-f0-9]{32}$/;
const enc=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const unhex=(s:string)=>Uint8Array.from(s.match(/../g)??[],x=>Number.parseInt(x,16));
const proofMessage=(hash:string,id:string,candidate:string,revision:string,expires:number)=>
 enc.encode(['ckq-blind-launch-v1',hash,id,candidate,revision,String(expires)].join('\n'));
async function readBody(req:Request){
 const reader=req.body?.getReader(); if(!reader)throw Error('body');
 let size=0;const chunks:Uint8Array[]=[];
 try{while(true){const x=await reader.read();if(x.done)break;
  size+=x.value.length;if(size>1024){await reader.cancel();throw Error('too_large');}chunks.push(x.value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let n=0;for(const c of chunks){bytes.set(c,n);n+=c.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
export async function handleBlindRoundControl(req:Request,d:Deps){
 if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
 let x;
 try{x=await readBody(req);}catch{return reply(400,{status:'invalid_input'});}
 if(!x||!['preview','launch'].includes(x.action)||typeof x.device_key!=='string'||!/^[a-f0-9]{64}$/.test(x.device_key)||
   typeof x.character_id!=='string'||!uuid.test(x.character_id))return reply(400,{status:'invalid_input'});
 if(x.action==='launch'&&(typeof x.candidate_id!=='string'||!uuid.test(x.candidate_id)||typeof x.revision!=='string'||!rev.test(x.revision)||
  typeof x.confirmation!=='string'||!/^\d{10}\.[a-f0-9]{64}$/.test(x.confirmation)))return reply(400,{status:'invalid_input'});
 if(!d.url||!d.key)return reply(503,{status:'unavailable'});
 try{
  const hash=hex(await crypto.subtle.digest('SHA-256',enc.encode(x.device_key)));
  const hmac=await crypto.subtle.importKey('raw',enc.encode('ckq-blind-v1:'+d.key),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  if(x.action==='launch'){
   const [expiry,signature]=x.confirmation.split('.');const expires=Number(expiry);const now=Math.floor(d.now()/1000);
   if(expires<now||expires>now+180||!await crypto.subtle.verify('HMAC',hmac,unhex(signature),proofMessage(hash,x.character_id,x.candidate_id,x.revision,expires)))
    return reply(200,{status:'preview_expired'});
  }
  const r=await d.fetcher(new URL('/rest/v1/rpc/ckq_blind_launch_control',d.url),{method:'POST',signal:AbortSignal.timeout(8000),
   headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},body:JSON.stringify({
    p_device_hash:hash,p_character:x.character_id,p_action:x.action,p_candidate:x.action==='launch'?x.candidate_id:null,
    p_revision:x.action==='launch'?x.revision:null
   })});
  if(!r.ok)return reply(503,{status:'unavailable'});
  const out=await r.json();
  if(!out||typeof out.status!=='string')return reply(503,{status:'unavailable'});
  if(x.action==='preview'&&out.status==='ready'){
   if(!uuid.test(out.candidate_id??'')||!rev.test(out.revision??''))return reply(503,{status:'unavailable'});
   const expires=Math.floor(d.now()/1000)+180;
   const sig=hex(await crypto.subtle.sign('HMAC',hmac,proofMessage(hash,x.character_id,out.candidate_id,out.revision,expires)));
   return reply(200,{status:'ready',candidate_id:out.candidate_id,revision:out.revision,confirmation:expires+'.'+sig,market_count:10,wait_seconds:60,duration_seconds:[600,1200].includes(out.duration_seconds)?out.duration_seconds:600});
  }
  if(['active','launched','already_launched'].includes(out.status))return reply(200,{status:out.status,
   ...(typeof out.season_id==='string'?{season_id:out.season_id}:{}),starts_at:out.starts_at,ends_at:out.ends_at});
  return reply(200,{status:out.status});
 }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleBlindRoundControl(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch,now:Date.now}));
