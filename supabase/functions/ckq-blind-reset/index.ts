const site='https://sky1856.github.io';
const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':site,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type'};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Deps={url:string;key:string;fetcher:typeof fetch};
export async function handle(req:Request,d:Deps){
 if(req.headers.get('origin')!==site)return reply(403,{status:'not_authorized'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'invalid'});
 let x;try{
  const reader=req.body?.getReader();if(!reader)throw Error();
  const decoder=new TextDecoder('utf-8',{fatal:true});let n=0,raw='';
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>700){await reader.cancel();throw Error();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
  finally{reader.releaseLock();}
  x=JSON.parse(raw);
 }catch{return reply(400,{status:'invalid'});}
 const act=x?.action;
 if(!x||!['preview','reset'].includes(act)||typeof x.device_key!=='string'||!/^[0-9a-f]{64}$/.test(x.device_key)
  ||typeof x.character_id!=='string'||!uuid.test(x.character_id)
  ||(act==='reset'&&(typeof x.token!=='string'||!/^[0-9a-f]{32}$/.test(x.token)||typeof x.request_id!=='string'||!uuid.test(x.request_id))))
  return reply(400,{status:'invalid'});
 if(!d.url||!d.key)return reply(503,{status:'unavailable'});
 try{
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x.device_key))),c=>c.toString(16).padStart(2,'0')).join('');
  const out=await d.fetcher(new URL('/rest/v1/rpc/ckq_blind_admin_reset',d.url),{
   method:'POST',signal:AbortSignal.timeout(9000),
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+d.key,apikey:d.key},
   body:JSON.stringify({p_digest:digest,p_character:x.character_id,p_action:act,p_token:act==='reset'?x.token:null,p_request:act==='reset'?x.request_id:null})
  });
  if(!out.ok)return reply(503,{status:'unavailable'});
  const a=await out.json();
  if(!['not_authorized','empty','invalid','settling','shared_round','changed','ready','reset'].includes(a?.status))return reply(503,{status:'unavailable'});
  return reply(a.status==='not_authorized'?403:200,a);
 }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handle(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
