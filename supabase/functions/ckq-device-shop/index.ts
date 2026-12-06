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
const BUNDLES=["set_trench","set_gala","set_pilot","set_quant","set_noble","set_emperor"];
const catalogFor=(v:unknown)=>v===4||v===3?["g_1","g_2","fashion_beige","fashion_tux","fashion_burgundy","fashion_silver","fashion_gold","acc_glasses","acc_sun","acc_goldrim","acc_headset","acc_aviator","acc_tiara","acc_crown"]:v===2?['g_1','g_2','fashion_tux']:['g_1','g_2'];
export async function handleGuestShop(req:Request,d:Deps){
 if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
 let p;try{p=await smallBody(req)}catch{return reply(400,{status:'invalid_input'});}
 if(!p||!['list','buy','bundle_quote','bundle_buy'].includes(p.action)||typeof p.device_key!=='string'||!/^[a-f0-9]{64}$/.test(p.device_key)||typeof p.character_id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(p.character_id)||
   ((p.action==='bundle_quote'||p.action==='bundle_buy')&&(p.catalog_version!==4||!BUNDLES.includes(p.sku)||(p.action==='bundle_buy'&&(!Number.isSafeInteger(p.shown_cents)||p.shown_cents<=0))))||
   (p.action==='buy'&&(!catalogFor(p.catalog_version).includes(p.sku)||!Number.isSafeInteger(p.shown_cents)||p.shown_cents<=0)))return reply(400,{status:'invalid_input'});
 if(!d.url||!d.key)return reply(503,{status:'unavailable'});
 try{
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.device_key)));
  const hash=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const bundle=p.action==='bundle_buy'||p.action==='bundle_quote',buy=p.action==='buy'||p.action==='bundle_buy';
  const res=await d.fetcher(new URL('/rest/v1/rpc/ckq_device_shop'+(bundle?'_bundle':''),d.url),{method:'POST',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},body:JSON.stringify({p_device_hash:hash,p_character_id:p.character_id,p_sku:buy||bundle?p.sku:null,p_shown_cents:buy?p.shown_cents:null})});
  if(!res.ok)return reply(503,{status:'unavailable'});
  const out=await res.json();
  if(Array.isArray(out?.owned))out.owned=out.owned.filter((sku:string)=>catalogFor(p.catalog_version).includes(sku));
  return reply(200,['ready','purchased','owned','insufficient','price_changed','not_sold','partial_owned'].includes(out?.status)?out:{status:'unavailable'});
 }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleGuestShop(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
