const ORIGIN='https://sky1856.github.io';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type'};
const reply=(status:number,x:unknown)=>new Response(JSON.stringify(x),{status,headers});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export async function handleQuiz(req:Request,d:{url:string,key:string,fetcher:typeof fetch}){
  if(req.headers.get('origin')!==ORIGIN)return reply(403,{status:'unavailable'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST'||new URL(req.url).searchParams.size)return reply(405,{status:'unavailable'});
  let x;try{
    const rd=req.body?.getReader();if(!rd)throw Error('body');
    const buf=new Uint8Array(512);let len=0;
    try{while(true){const r=await rd.read();if(r.done)break;if(len+r.value.length>512){await rd.cancel();throw Error('limit');}buf.set(r.value,len);len+=r.value.length;}}
    finally{rd.releaseLock();}
    x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.slice(0,len)));
  }catch{return reply(400,{status:'invalid_input'});}
  const submit=x?.action==='submit',mission=x?.action==='mission_bonus',check=x?.action==='chart_check_mark'||x?.action==='chart_check_claim';
  if(!x||typeof x.device_key!=='string'||!/^[a-f0-9]{64}$/.test(x.device_key)||
    typeof x.character_id!=='string'||!uuid.test(x.character_id)||(!submit&&!mission&&!check&&x.action!=='load')||
    (submit&&(!Number.isInteger(x.answer)||x.answer<0||x.answer>2||typeof x.quiz_id!=='string'||!uuid.test(x.quiz_id)||
      typeof x.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.day))))return reply(400,{status:'invalid_input'});
  try{
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x.device_key)));
    const h=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
    const r=await d.fetcher(new URL('/rest/v1/rpc/'+(check?'ckq_device_chart_check':mission?'ckq_device_quiz_mission_bonus':'ckq_device_guest_quiz'),d.url),{
      method:'POST',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json',apikey:d.key,Authorization:'Bearer '+d.key},
      body:JSON.stringify(check?{p_device_hash:h,p_character_id:x.character_id,p_claim:x.action==='chart_check_claim'}:mission?{p_device_hash:h,p_character_id:x.character_id}:{p_device_hash:h,p_character_id:x.character_id,p_day:submit?x.day:null,p_quiz_id:submit?x.quiz_id:null,p_answer:submit?x.answer:null})
    });
    if(!r.ok)return reply(503,{status:'unavailable'});
    const out=await r.json();
    return reply(out.status==='stale_or_invalid'?409:200,out);
  }catch{return reply(503,{status:'unavailable'});}
}
Deno.serve(req=>handleQuiz(req,{url:Deno.env.get('SUPABASE_URL')||'',key:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',fetcher:fetch}));
