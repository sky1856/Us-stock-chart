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
export async function handleGuestBank(req:Request,d:Deps){
 if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
 let p;try{p=await smallBody(req)}catch{return reply(400,{status:'invalid_input'});}
 if(!p||(p.wallet_scope!==undefined&&p.wallet_scope!=='guest'&&p.wallet_scope!=='admin'))return reply(400,{ok:false,status:'invalid_input'});
 const scope=p.wallet_scope==='admin'?'admin':'guest', rpc=scope==='admin'?'ckq_admin_device_bank':'ckq_device_bank';
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
 if(!p||!['status','deposit','withdraw'].includes(p.action)||typeof p.device_key!=='string'||!/^[a-f0-9]{64}$/.test(p.device_key)||typeof p.character_id!=='string'||!uuid.test(p.character_id)||
   (p.action==='status' ? p.amount_cents!=null||p.request_id!=null : !Number.isSafeInteger(p.amount_cents)||p.amount_cents<=0||typeof p.request_id!=='string'||!uuid.test(p.request_id)))return reply(400,{ok:false,status:'invalid_input'});
 if(!d.url||!d.key)return reply(503,{ok:false,status:'unavailable'});
 try{
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.device_key)));
  const hash=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const res=await d.fetcher(new URL('/rest/v1/rpc/'+rpc,d.url),{method:'POST',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},body:JSON.stringify({p_device_hash:hash,p_character_id:p.character_id,p_action:p.action,p_amount_cents:p.amount_cents??null,p_request_id:p.request_id??null})});
  if(!res.ok)return reply(503,{ok:false,status:'unavailable'});
  const out=await res.json();
  if(out?.ok===false&&out.status==='invalid_session')return reply(403,out);
  if(out?.ok===false&&out.status==='invalid_input')return reply(400,out);
  if(out?.ok===false&&out.status==='balance_limit'&&out.character_id==null)return reply(409,out);
  if(!['ok','insufficient_game_money','insufficient_deposit','request_conflict','balance_limit','deposit_limit'].includes(out?.status)||out?.wallet_scope!==scope||out?.character_id!==p.character_id||out.ok!==(out.status==='ok')||typeof out.applied!=='boolean'||!Number.isSafeInteger(out.game_cents)||out.game_cents<0||!Number.isSafeInteger(out.deposited_cents)||out.deposited_cents<0)return reply(503,{ok:false,status:'unavailable'});
  if(out.accepted_cents!=null&&(!Number.isSafeInteger(out.accepted_cents)||out.accepted_cents<=0||out.accepted_cents>(p.amount_cents??0)))return reply(503,{ok:false,status:'unavailable'});
  return reply(200,out);
 }catch{return reply(503,{ok:false,status:'unavailable'});}
}
Deno.serve(req=>handleGuestBank(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));