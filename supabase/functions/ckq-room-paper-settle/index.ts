// Authoritative, separate USD-equity paper wallet. No legacy wallet, real trading or game expenditure.
const ORDER_ORIGIN='https://sky1856.github.io';
const ORDER_SOURCE='https://raw.githubusercontent.com/sky1856/Us-stock-chart/';
const ORDER_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_TICKER=/^[A-Z0-9.-]{1,15}$/;
const ORDER_COMMIT=/^[a-f0-9]{40}$/, ORDER_SHA=/^[a-f0-9]{64}$/;
const ORDER_HEADERS={'access-control-allow-origin':ORDER_ORIGIN,'access-control-allow-methods':'POST, OPTIONS',
  'access-control-allow-headers':'authorization, apikey, content-type','cache-control':'no-store','vary':'Origin'};
function opReply(value:any,status:number) {
  return new Response(JSON.stringify(value),{status,headers:{...ORDER_HEADERS,'content-type':'application/json'}});
}
async function opRead(r:any,limit:number) {
  if(Number(r.headers.get('content-length'))>limit||!r.body) throw Error('payload_too_large');
  const reader=r.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  const pieces=[]; let bytes=0;
  try {
    while(true) {
      const part=await reader.read(); if(part.done)break;
      bytes+=part.value.length;
      if(bytes>limit){await reader.cancel();throw Error('payload_too_large');}
      pieces.push(decoder.decode(part.value,{stream:true}));
    }
    pieces.push(decoder.decode());
  } finally {reader.releaseLock();}
  return pieces.join('');
}
function opOrder(p:any) {
  const fields=['request_id','ticker','side','units_4dp','publish_public'];
  if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==fields.length||
     fields.some(k=>!Object.hasOwn(p,k))||typeof p.request_id!=='string'||!ORDER_UUID.test(p.request_id)||
     typeof p.ticker!=='string'||!ORDER_TICKER.test(p.ticker)||!['buy','sell'].includes(p.side)||
     !Number.isSafeInteger(p.units_4dp)||p.units_4dp<1||p.units_4dp>10000000000||
     typeof p.publish_public!=='boolean') throw Error('invalid_order');
  return p;
}
function opQuote(m:any,ticker:string,now:number) {
  if(!m||!Array.isArray(m.dates)||!Array.isArray(m.tickers)||!m.series||
     typeof m.asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(m.asOf)||m.dates.at(-1)!==m.asOf)
     throw Error('market_unavailable');
  const stamp=Date.parse(m.asOf+'T00:00:00Z'), today=new Date(now).toISOString().slice(0,10);
  if(!Number.isFinite(stamp)||m.asOf>today||stamp<Date.parse(today+'T00:00:00Z')-5*86400000)
     throw Error('market_stale');
  const meta=m.tickers.find((t:any)=>t&&t.t===ticker), s=m.series[ticker];
  if(!meta||meta.kind==='crypto'||s?.cal==='crypto'||
     !((Number.isInteger(meta.r)&&meta.r>=1&&meta.r<=150)||['NKE','QQQ'].includes(ticker)))
     throw Error('unsupported_ticker');
  if(!s||s.lastReal!==m.asOf||!Array.isArray(s.c)||!Number.isInteger(s.off)||s.off<0) throw Error('market_unavailable');
  const n=m.dates.length-1-s.off,p=s.c[n];
  if(typeof p!=='number'||!Number.isFinite(p)||p<=0||p>10000000) throw Error('market_unavailable');
  return {date:m.asOf, price:p};
}
export function buildRoomPaperSettlement(deps:any) {
  let market:any=null;
  const enc=new TextEncoder();
  async function opMarket() {
    if(!market) market=(async()=>{
      const r=await deps.fetch(ORDER_SOURCE+deps.commit+'/scripts/data.js',{redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!r.ok) throw Error('market_unavailable');
      const raw=await opRead(r,18000000);
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(raw))),
        b=>b.toString(16).padStart(2,'0')).join('');
      if(digest!==deps.hash||!raw.startsWith('window.MARKET=')) throw Error('market_unavailable');
      return JSON.parse(raw.slice('window.MARKET='.length).trim().replace(/;$/,''));
    })().catch((err:any)=>{market=null;throw err;});
    return market;
  }
  return async function roomPaperSettlement(req:Request) {
    const origin=req.headers.get('origin');
    if(origin&&origin!==ORDER_ORIGIN) return opReply({error:'not_allowed'},403);
    if(req.method==='OPTIONS') return new Response(null,{status:204,headers:ORDER_HEADERS});
    if(req.method!=='POST') return opReply({error:'method_not_allowed'},405);
    if(typeof deps.commit!=='string'||!ORDER_COMMIT.test(deps.commit)||
       typeof deps.hash!=='string'||!ORDER_SHA.test(deps.hash)) return opReply({error:'settlement_disabled'},503);
    const bearer=req.headers.get('authorization')||'';
    if(!/^Bearer [A-Za-z0-9._-]{30,}$/.test(bearer)) return opReply({error:'sign_in'},401);
    let user:any;
    try { user=await deps.authenticate(bearer); } catch (_) { return opReply({error:'auth_unavailable'},503); }
    if(!user||typeof user.id!=='string'||!ORDER_UUID.test(user.id)||
       user.is_anonymous!==false||user.app_metadata?.ckq_room_paper_enabled!==true)
      return opReply({error:'not_allowed'},403);
    const role=user.app_metadata.ckq_room_paper_role==='employee'?'employee':'guest';
    let order:any;
    try { order=opOrder(JSON.parse(await opRead(req,1024))); } catch (_) { return opReply({error:'invalid_order'},400); }
    try {
      const q=opQuote(await opMarket(),order.ticker,deps.now());
      const result=await deps.settle({p_actor:user.id,p_request:order.request_id,p_ticker:order.ticker,
        p_side:order.side,p_units:order.units_4dp,p_price:q.price,p_market_date:q.date,p_source_hash:deps.hash,
        p_role:role,p_publish:order.publish_public});
      if(!result||typeof result!=='object'||!ORDER_UUID.test(result.fill_id||'')) throw Error('settlement_unavailable');
      return opReply({receipt:result},200);
    } catch(err:any) {
      const error=String(err?.message||'');
      if(['insufficient_cash','insufficient_units','request_conflict'].includes(error)) return opReply({error},409);
      if(error==='order_limit') return opReply({error},429);
      if(['invalid_amount','invalid_order','unsupported_ticker'].includes(error)) return opReply({error},422);
      if(['market_stale','market_unavailable'].includes(error)) return opReply({error},503);
      return opReply({error:'settlement_unavailable'},503);
    }
  };
}
if(typeof Deno!=='undefined'&&import.meta.main) {
  const base=Deno.env.get('SUPABASE_URL'), anon=Deno.env.get('SUPABASE_ANON_KEY'), svc=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const commit=Deno.env.get('CKQ_ROOM_PAPER_MARKET_COMMIT'), hash=Deno.env.get('CKQ_ROOM_PAPER_MARKET_SHA256');
  Deno.serve(buildRoomPaperSettlement({
    commit:base&&anon&&svc?commit:null, hash, fetch, now:()=>Date.now(),
    async authenticate(authorization:string) {
      const r=await fetch(base+'/auth/v1/user',{headers:{authorization,apikey:anon||''},signal:AbortSignal.timeout(6000)});
      if(r.status===401||r.status===403||r.status===404)return null;
      if(!r.ok)throw Error('auth_unavailable');
      return await r.json();
    },
    async settle(data:any) {
      const r=await fetch(base+'/rest/v1/rpc/ckq_room_settle_paper_order',{method:'POST',
        headers:{apikey:svc||'',authorization:'Bearer '+svc,'content-type':'application/json'},
        body:JSON.stringify(data),signal:AbortSignal.timeout(8000)});
      const out=await r.json();
      if(!r.ok)throw Error(out?.message||'settlement_unavailable');
      return out;
    }
  }));
}
