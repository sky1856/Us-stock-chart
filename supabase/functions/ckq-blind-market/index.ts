// Market view only. The shared season clock and response redaction live in Postgres.
const APP_ORIGIN = 'https://sky1856.github.io';
const safeHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Vary': 'Origin',
  'Access-Control-Allow-Origin': APP_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info'
};
const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {status, headers:safeHeaders});
type Deps = {url: string; role: string; fetcher: typeof fetch};
export async function handleMarket(req: Request, deps: Deps): Promise<Response> {
  const origin = req.headers.get('origin');
  if (origin && origin !== APP_ORIGIN) return respond(403,{status:'unavailable'});
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers:safeHeaders});
  if (req.method !== 'GET') return respond(405,{status:'method_not_allowed'});
  if (new URL(req.url).searchParams.size) return respond(400,{status:'bad_request'});
  if (!deps.url || !deps.role) return respond(503,{status:'unavailable'});
  try {
    const rpc = await deps.fetcher(new URL('/rest/v1/rpc/ckq_blind_game_market_view',deps.url), {
      method:'POST', signal:AbortSignal.timeout(5000), body:'{}',
      headers:{Authorization:'Bearer '+deps.role,apikey:deps.role,'Content-Type':'application/json'}
    });
    if (!rpc.ok) return respond(503,{status:'unavailable'});
    const market = await rpc.json();
    if (!market || !['unavailable','waiting','open','ended'].includes(market.status)) return respond(503,{status:'unavailable'});
    return respond(200,market);
  } catch { return respond(503,{status:'unavailable'}); }
}
Deno.serve(req=>handleMarket(req,{
  url:Deno.env.get('SUPABASE_URL')||'',
  role:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',
  fetcher:fetch
}));
