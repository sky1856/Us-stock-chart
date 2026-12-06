const origin='https://sky1856.github.io';
const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
const reply=(status:number,x:unknown)=>new Response(JSON.stringify(x),{status,headers:h});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const isUuid=(x:unknown)=>typeof x==='string'&&uuid.test(x);
async function readBody(req:Request){
  const read=req.body?.getReader(); if(!read)throw Error('body');
  const bytes=new Uint8Array(512); let offset=0;
  try{while(true){const x=await read.read(); if(x.done)break;
  if(offset+x.value.length>bytes.length){await read.cancel();throw Error('large');}
  bytes.set(x.value,offset); offset+=x.value.length;}}finally{read.releaseLock();}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,offset)));
}
export async function handleAntique(req:Request,url:string,key:string,fetcher=fetch){
  if(req.headers.get('origin')!==origin)return reply(403,{status:'unavailable'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
  if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
  let d;try{d=await readBody(req);}catch{return reply(400,{status:'invalid_input'});}
  if(!d||!['catalog','bid','owned_inventory','list_owned'].includes(d.action))return reply(400,{status:'invalid_input'});
  const privateCatalog=d.device_key!==undefined||d.character_id!==undefined;
  if(privateCatalog&&(!isUuid(d.character_id)||typeof d.device_key!=='string'||!/^[a-f0-9]{64}$/.test(d.device_key)))return reply(400,{status:'invalid_input'});
  const bid=d.action==='bid';
  const owned=d.action==='owned_inventory', listing=d.action==='list_owned';
  if((owned||listing)&&!privateCatalog)return reply(400,{status:'invalid_input'});
  if(listing&&(!isUuid(d.item_id)||!isUuid(d.request_id)||!Number.isSafeInteger(d.opening_cents)||!Number.isSafeInteger(d.step_cents)
    ||d.opening_cents<100||d.opening_cents>1000000000||d.step_cents<100||d.step_cents>d.opening_cents
    ||d.opening_cents%100!==0||d.step_cents%100!==0))return reply(400,{status:'invalid_input'});
  if(bid&&(!privateCatalog||!isUuid(d.lot_id)||!isUuid(d.request_id)||!Number.isSafeInteger(d.amount_cents)
    ||d.amount_cents<1||d.amount_cents>1000000000000))return reply(400,{status:'invalid_input'});
  if(!url||!key)return reply(503,{status:'unavailable'});
  try{
   let digest=null;
   if(privateCatalog)digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(d.device_key))),n=>n.toString(16).padStart(2,'0')).join('');
   const rpc=bid?'ckq_antique_device_bid':owned?'ckq_antique_device_inventory':listing?'ckq_antique_device_list_owned':'ckq_antique_device_catalog';
   const auth={p_device_hash:digest,p_character:d.character_id??null};
   const payload=bid?{...auth,p_lot:d.lot_id,p_request:d.request_id,p_amount:d.amount_cents}:listing?{...auth,p_item:d.item_id,p_request:d.request_id,p_opening:d.opening_cents,p_step:d.step_cents}:auth;
   const r=await fetcher(new URL('/rest/v1/rpc/'+rpc,url),{method:'POST',signal:AbortSignal.timeout(6000),
    headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},body:JSON.stringify(payload)});
   if(!r.ok)return reply(503,{status:'unavailable'});
   const x=await r.json();
   return reply(200,x??{status:'unavailable'});
  }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleAntique(req,Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||''));
