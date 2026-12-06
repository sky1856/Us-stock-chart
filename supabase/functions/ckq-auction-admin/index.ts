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
export async function handleAuctionAdmin(req:Request,d:Deps){
  if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'not_authorized'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
  if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
  let x;try{x=await smallBody(req);}catch{return reply(400,{status:'invalid_terms'});}
  if(!x||typeof x.code!=='string'||!/^[a-f0-9]{40}$/.test(x.code))return reply(403,{status:'not_authorized'});
  if(x.item!=='founder-pocketwatch'||!Number.isSafeInteger(x.opening_g)||!Number.isSafeInteger(x.increment_g)||
     x.opening_g<1||x.opening_g>100000||x.increment_g<1||x.increment_g>x.opening_g||
     !(x.starts_at===null||(typeof x.starts_at==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x.starts_at)&&Number.isFinite(Date.parse(x.starts_at)))))return reply(400,{status:'invalid_terms'});
  if(!d.url||!d.key)return reply(503,{status:'unavailable'});
  try {
    const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x.code)));
    const hash=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    const r=await d.fetcher(new URL('/rest/v1/rpc/ckq_antique_publish_featured',d.url),{
      method:'POST',signal:AbortSignal.timeout(6000),
      headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},
      body:JSON.stringify({p_code_hash:hash,p_item:x.item,p_opening:x.opening_g*100,p_increment:x.increment_g*100,p_start:x.starts_at})
    });
    if(!r.ok)return reply(503,{status:'unavailable'});
    const out=await r.json();
    const statuses=['published','not_authorized','already_listed','invalid_terms'];
    return reply(200,statuses.includes(out?.status)?out:{status:'unavailable'});
  }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleAuctionAdmin(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
