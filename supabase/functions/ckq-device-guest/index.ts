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
export async function handleGuestWallet(req:Request,d:Deps){
  if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
  if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
  let data;try{data=await smallBody(req);}catch{return reply(400,{status:'invalid_input'});}
  const attendance=['attendance_status','attendance_claim'].includes(data?.action);
  if(!data||typeof data.device_key!=='string'||!/^[a-f0-9]{64}$/.test(data.device_key)||
    (!attendance&&!['create','wallet'].includes(data.action))||
    (attendance&&(typeof data.character_id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(data.character_id)))||
    (data.action==='create'&&(typeof data.nickname!=='string'||[...data.nickname.trim()].length<2||[...data.nickname.trim()].length>5)))return reply(400,{status:'invalid_input'});
  if(!d.url||!d.key)return reply(503,{status:'unavailable'});
  try{
    const bytes=new TextEncoder().encode(data.device_key);
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const h=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
    const rpc=attendance?'ckq_device_guest_attendance':'ckq_device_guest_balances';
    const payload=attendance?{p_device_hash:h,p_character_id:data.character_id,p_claim:data.action==='attendance_claim'}
      :{p_device_hash:h,p_create_name:data.action==='create'?data.nickname.trim():null};
    const r=await d.fetcher(new URL('/rest/v1/rpc/'+rpc,d.url),{
      method:'POST',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},
      body:JSON.stringify(payload)});
    if(!r.ok)return reply(503,{status:'unavailable'});
    const x=await r.json();
    if(attendance)return reply(200,x?.status==='attendance'?x:{status:'unavailable'});
    if(x?.status==='linked'&&typeof x.character_id==='string'&&typeof x.display_name==='string'&&Number.isSafeInteger(x.game_cents)){
      return reply(200,{status:x.status,character_id:x.character_id,display_name:x.display_name,game_cents:x.game_cents,investment_cash_cents:Number.isSafeInteger(x.investment_cash_cents)&&x.investment_cash_cents>=0?x.investment_cash_cents:null});
    }
    if(x?.status==='try_again')return reply(429,{status:'try_again'});
    return reply(200,{status:['name_unavailable','invalid_name','device_already_bound','unavailable'].includes(x?.status)?x.status:'unavailable'});
  }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleGuestWallet(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
