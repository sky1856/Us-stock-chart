const ORIGIN='https://sky1856.github.io';
const HEADERS={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
type Deps={url:string,key:string,fetcher:typeof fetch};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const enc=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
async function readBody(req:Request){
 const reader=req.body?.getReader(); if(!reader)throw Error('body');
 let size=0;const chunks:Uint8Array[]=[];
 try{while(true){const x=await reader.read();if(x.done)break;
  size+=x.value.length;if(size>512){await reader.cancel();throw Error('too_large');}chunks.push(x.value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let n=0;for(const c of chunks){bytes.set(c,n);n+=c.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
export async function handleBlindAutoControl(req:Request,d:Deps){
 if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
 let x;
 try{x=await readBody(req);}catch{return reply(400,{status:'invalid_input'});}
 if(!x||!['status','off'].includes(x.action)||typeof x.device_key!=='string'||!/^[a-f0-9]{64}$/.test(x.device_key)||
   typeof x.character_id!=='string'||!uuid.test(x.character_id))return reply(400,{status:'invalid_input'});
 if(!d.url||!d.key)return reply(503,{status:'unavailable'});
 try{
  const hash=hex(await crypto.subtle.digest('SHA-256',enc.encode(x.device_key)));
  const r=await d.fetcher(new URL('/rest/v1/rpc/ckq_blind_auto_admin',d.url),{method:'POST',signal:AbortSignal.timeout(8000),
   headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},body:JSON.stringify({
    p_device_hash:hash,p_character:x.character_id,p_action:x.action
   })});
  if(!r.ok)return reply(503,{status:'unavailable'});
  const out=await r.json();
  if(out?.status==='unavailable')return reply(200,{status:'unavailable'});
  if(out?.status!=='ready'||typeof out.enabled!=='boolean'||!Number.isSafeInteger(out.remaining)||out.remaining<0)
   return reply(503,{status:'unavailable'});
  return reply(200,{status:'ready',enabled:out.enabled,remaining:out.remaining,timezone:'Asia/Seoul',slots:Array.isArray(out.slots)&&out.slots.length<=6?out.slots.filter((s:unknown)=>typeof s==='string'&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(s)):[],
   last_outcome:['launched','skipped_overlap','no_candidate'].includes(out.last_outcome)?out.last_outcome:null,
   last_planned_at:typeof out.last_planned_at==='string'?out.last_planned_at:null});
 }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleBlindAutoControl(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
