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
export async function handleOrders(req:Request,d:Deps){
 if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
 let x;try{x=await smallBody(req);}catch{return reply(400,{status:'invalid_input'});}
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 if(!x||!['status','submit','cancel'].includes(x.action)||typeof x.device_key!=='string'||!/^[a-f0-9]{64}$/.test(x.device_key)||
 typeof x.character_id!=='string'||!uuid.test(x.character_id)||typeof x.season_id!=='string'||!uuid.test(x.season_id)||
 (x.action!=='status'&&(typeof x.request_id!=='string'||!uuid.test(x.request_id)))||
 (x.action==='submit'&&(typeof x.alias!=='string'||!/^[A-J]$/.test(x.alias)||!['buy','sell'].includes(x.side)||!Number.isInteger(x.qty)||x.qty<1||x.qty>100000)))
 return reply(400,{status:'invalid_input'});
 if(!d.url||!d.key)return reply(503,{status:'unavailable'});
 try {
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x.device_key)));
  const digest=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const p={p_digest:digest,p_character:x.character_id,p_season:x.season_id,p_action:x.action,p_req:x.action==='status'?null:x.request_id,
     p_alias:x.action==='submit'?x.alias:null,p_side:x.action==='submit'?x.side:null,p_qty:x.action==='submit'?x.qty:null};
  const r=await d.fetcher(new URL('/rest/v1/rpc/ckq_device_blind_orders',d.url),{method:'POST',signal:AbortSignal.timeout(6000),
     headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},body:JSON.stringify(p)});
  if(!r.ok)return reply(503,{status:'unavailable'});
  const out=await r.json();
  return reply(200,out??{status:'unavailable'});
 }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleOrders(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
