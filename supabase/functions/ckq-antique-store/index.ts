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
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sku=/^[a-z][a-z0-9-]{2,47}$/;
const outcomes=['ready','quote','purchased','owned','not_sold','price_changed','insufficient','request_conflict','unavailable','stale_offer','daily_done','reroll_limit'];
export async function handleAntiqueStore(req:Request,d:Deps){
 if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
 let p;try{p=await smallBody(req)}catch{return reply(400,{status:'invalid_input'});}
 if(!p||typeof p!=='object'||Array.isArray(p)||!['inventory','reveal','buy','reroll'].includes(p.action)
  ||typeof p.device_key!=='string'||!/^[a-f0-9]{64}$/.test(p.device_key)
  ||typeof p.character_id!=='string'||!uuid.test(p.character_id)
  ||(p.wallet_scope!==undefined && p.wallet_scope!=='guest' && (p.wallet_scope!=='admin-test'||p.catalog_version!==2))
  ||(p.action==='buy'&&(typeof p.sku!=='string'||!sku.test(p.sku)))
  ||(['buy','reroll'].includes(p.action)&&(typeof p.offer_id!=='string'||!uuid.test(p.offer_id)
     ||typeof p.request_id!=='string'||!uuid.test(p.request_id)
     ||!Number.isSafeInteger(p.shown_cents)||p.shown_cents<=0||p.shown_cents>1000000000000)))return reply(400,{status:'invalid_input'});
 if(!d.url||!d.key)return reply(503,{status:'unavailable'});
 try{
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.device_key)));
  const hash=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const res=await d.fetcher(new URL('/rest/v1/rpc/'+(p.wallet_scope==='admin-test'?'ckq_admin_antique_store_test':('ckq_antique_store_device'+(p.catalog_version===2?'_v2':''))),d.url),{method:'POST',signal:AbortSignal.timeout(6000),
  headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},
  body:JSON.stringify({p_device_hash:hash,p_character_id:p.character_id,p_action:p.action,p_sku:p.action==='buy'?p.sku:null,
  p_revision:['buy','reroll'].includes(p.action)?p.offer_id:null,p_shown_cents:['buy','reroll'].includes(p.action)?p.shown_cents:null,p_request:['buy','reroll'].includes(p.action)?p.request_id:null})});
  if(!res.ok)return reply(503,{status:'unavailable'});
  const out=await res.json();
  return reply(200,outcomes.includes(out?.status)?out:{status:'unavailable'});
 }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleAntiqueStore(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
