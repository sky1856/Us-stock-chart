const ORIGIN='https://sky1856.github.io';
const HEADERS={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
type Deps={url:string, key:string, fetcher:typeof fetch};
async function smallBody(req:Request){
  const reader=req.body?.getReader();if(!reader)throw Error('body');
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;
    if(size>512){await reader.cancel();throw Error('too_large');}chunks.push(x.value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let off=0;for(const x of chunks){bytes.set(x,off);off+=x.length;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
export async function handleLink(req:Request,d:Deps){
 if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'not_authorized'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
 let x;try{x=await smallBody(req);}catch{return reply(400,{status:'invalid_input'});}
 const topup=x?.action==='topup';
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 if(!x||typeof x.device_key!=='string'||!/^[a-f0-9]{64}$/.test(x.device_key)
  ||(topup?(!uuid.test(x.character_id||'')||!uuid.test(x.request_id||'')):(x.code!==null&&(typeof x.code!=='string'||!/^[a-f0-9]{40}$/.test(x.code)))))return reply(400,{status:'invalid_input'});
 if(!d.url||!d.key)return reply(503,{status:'unavailable'});
 try {
  const sha=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');
  const rpc=topup?'ckq_admin_blind_add_test_gold':'ckq_connect_admin_blind_wallet';
  const proof={p_device_hash:await sha(x.device_key)};
  const r=await d.fetcher(new URL('/rest/v1/rpc/'+rpc,d.url),{
    method:'POST',signal:AbortSignal.timeout(6500),headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},
    body:JSON.stringify(topup?{...proof,p_character:x.character_id,p_request:x.request_id}:{...proof,p_code_hash:x.code?await sha(x.code):null})
  });
  if(!r.ok)return reply(503,{status:'unavailable'});
  const a=await r.json();
  return reply(200,['linked','credited','balance_limit'].includes(a?.status)?a:{status:'not_authorized'});
 }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleLink(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
