const ORIGIN='https://sky1856.github.io';
const HEADERS={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
type Deps={url:string, key:string, fetcher:typeof fetch};
async function smallBody(req:Request){
  const reader=req.body?.getReader();if(!reader)throw Error('body');
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;
    if(size>2048){await reader.cancel();throw Error('too_large');}chunks.push(x.value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let off=0;for(const x of chunks){bytes.set(x,off);off+=x.length;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
export async function handleReview(req:Request,d:Deps){
 if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:HEADERS});
 if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
 let x;try{x=await smallBody(req);}catch{return reply(400,{status:'invalid_input'});}
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 if(!x||!['status','claim','profit_status','profit_claim'].includes(x.action)||typeof x.device_key!=='string'||!/^[a-f0-9]{64}$/.test(x.device_key)||
 typeof x.character_id!=='string'||!uuid.test(x.character_id)||
 (x.action==='claim'&&(typeof x.run_id!=='string'||!uuid.test(x.run_id)||typeof x.review!=='string'||x.review.length>280)))
 return reply(400,{status:'invalid_input'});
 if(!d.url||!d.key)return reply(503,{status:'unavailable'});
 try {
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x.device_key)));
  const hash=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const profit=x.action.startsWith('profit_');
  const base={p_device_hash:hash,p_character:x.character_id};
  const p=profit?{...base,p_claim:x.action==='profit_claim'}:{...base,p_run:x.action==='claim'?x.run_id:null,p_review:x.action==='claim'?x.review:null};
  const rpc=profit?'ckq_device_daily_paper_profit_quest':'ckq_device_daily_paper_review';
  const r=await d.fetcher(new URL('/rest/v1/rpc/'+rpc,d.url),{method:'POST',signal:AbortSignal.timeout(6000),
   headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},body:JSON.stringify(p)});
  if(!r.ok)return reply(503,{status:'unavailable'});
  const out=await r.json();
  return reply(200,['ineligible','ready','tracking','claimed','invalid_review','unavailable'].includes(out?.status)?out:{status:'unavailable'});
 }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleReview(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
