import assert from 'node:assert/strict';
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const pilot=process.env.CKQ_WALLET_PILOT_SQL;
assert.ok(pilot,'Set CKQ_WALLET_PILOT_SQL to tools/game-wallet/pilot.sql from c971b56e376df1bf331ef650c439c39b74817784');
const read=(path)=>readFileSync(new URL(path,import.meta.url),'utf8');
const u=n=>'cc730000-0000-4000-8000-'+String(n).padStart(12,'0');
const [a,b,wa,wb,sa,sb,lot,req,season,run]=Array.from({length:10},(_,i)=>u(i+1));
const key=randomBytes(32), issuer='isolated-antique-qa', audience='game-qa';
const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const header=encode({alg:'HS256',typ:'JWT'});
const signature=(message,k=key)=>createHmac('sha256',k).update(message).digest();
const now=()=>Math.floor(Date.now()/1000);
const token=(sub,session_id,overrides={},otherKey=key)=>{
 const message=header+'.'+encode({sub,session_id,role:'authenticated',is_anonymous:false,exp:now()+300,iss:issuer,aud:audience,...overrides});
 return message+'.'+signature(message,otherKey).toString('base64url');
};
// This small fixture models the JWT-verifying gateway that injects PostgREST claims.
// It never trusts an unsigned body field or dispatches arbitrary database call names.
function authenticate(jwt){
 const bits=jwt.split('.');assert.equal(bits.length,3);
 const [h,p,s]=bits;
 assert.equal(h,header,'bad jwt header');
 const got=Buffer.from(s,'base64url'),expected=signature(h+'.'+p);
 assert.ok(got.length===expected.length&&timingSafeEqual(got,expected),'invalid signature');
 const claims=JSON.parse(Buffer.from(p,'base64url'));
 assert.ok(claims.iss===issuer&&claims.aud===audience&&claims.role==='authenticated'&&
   Number.isSafeInteger(claims.exp)&&claims.exp>now(),'invalid claims');
 return claims;
}
const rpc={
 bid:{keys:['lot','request','amount'],sql:'select public.ckq_game_place_antique_bid($1,$2,$3) as v'},
 reveal:{keys:['reveal'],sql:'select public.ckq_game_antique_store($1) as v'},
 buy:{keys:['offer','price'],sql:'select public.ckq_game_buy_store_antique($1,$2) as v'},
 balance:{keys:[],sql:'select public.ckq_qa_game_wallet() as v'},
};
async function call(jwt,action,body={}){
 const claims=authenticate(jwt), op=rpc[action];
 assert.deepEqual(Object.keys(body).sort(),[...op.keys].sort(),'unexpected request fields');
 await db.exec('reset role; set role authenticated');
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(claims)]);
 return (await db.query(op.sql,op.keys.map(k=>body[k]))).rows[0].v;
}
const admin=()=>db.exec('reset role');
try{
 await db.exec(`
create role anon; create role authenticated; create role service_role; create schema auth;
create table auth.sessions(id uuid primary key,user_id uuid not null,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
`);
 for(const f of ['20261205181000_ckq_game_equity_funding_stage.sql','20261205190000_ckq_antique_auction_stage.sql','20261205200000_ckq_antique_store_stage.sql'])
  await db.exec(read('../../supabase/migrations/'+f));
 await db.exec(read('./shared-wallet-ledger-fixture.sql'));
 await db.exec(read('./shared-wallet-overlay.sql'));
 await db.exec(readFileSync(pilot,'utf8'));
 await db.exec(read('./qa-auth-gate.sql'));
 await db.query('insert into auth.sessions(id,user_id) values ($1,$2),($3,$4)',[sa,a,sb,b]);
 await db.query('insert into ckq_replay_private.accounts values ($1,200000),($2,200000)',[wa,wb]);
 await db.query('insert into ckq_replay_private.qa_identity values ($1,$2),($3,$4)',[a,wa,b,wb]);
 await db.query(`insert into ckq_game_funding_private.wallets(id,owner_uid,is_ai,active_company,cash_cents,
 withdrawable_cents,obligations_3d_cents,secretary_hired,advisor_hired,financials_verified_at)
 values($1,$2,false,true,0,0,0,false,false,now()),($3,$4,false,true,0,0,0,false,false,now())`,[wa,a,wb,b]);
 await db.query('insert into ckq_antique_private.store_charm_snapshots values($1,0,now()),($2,100,now())',[wa,wb]);
 const aJwt=token(a,sa),bJwt=token(b,sb);
 assert.equal(await call(aJwt,'balance'),200000);
 await admin();
 assert.equal((await db.query("select public.ckq_replay_reserve($1,$2,$3,500,now()+interval '10 minutes') v",[wa,season,run])).rows[0].v,true);
 await db.query("update ckq_replay_private.settlements set due_at=now()-interval '1 second' where run_id=$1",[run]);
 assert.equal((await db.query('select public.ckq_replay_finalize($1,$2,600) v',[wa,run])).rows[0].v.status,'paid');
 await db.query("select public.ckq_game_open_first_antique($1,now()-interval '1 hour',1000,100)",[lot]);
 const bid={lot,request:req,amount:1000};
 for(const invalid of [token(a,sb),token(a,sa,{is_anonymous:true})]){
  await assert.rejects(call(invalid,'bid',bid),/wallet_not_authorized/);
  await assert.rejects(call(invalid,'reveal',{reveal:true}),/wallet_not_authorized/);
 }
 await assert.rejects(call(token(a,sa,{},randomBytes(32)),'bid',bid),/invalid signature/);
 await assert.rejects(call(token(a,sa,{exp:now()-1}),'bid',bid),/invalid claims/);
 await assert.rejects(call(aJwt,'bid',{...bid,wallet_id:wb}),/unexpected request fields/);
 assert.equal(await call(aJwt,'balance'),200100);
 assert.equal((await call(aJwt,'bid',bid)).status,'accepted');
 assert.equal((await call(aJwt,'bid',bid)).status,'accepted');
 assert.equal(await call(aJwt,'balance'),199100);
 const offered=(await call(aJwt,'reveal',{reveal:true})).offer;
 const buy={offer:offered.id,price:offered.game_cents};
 await assert.rejects(call(bJwt,'buy',buy),/offer_unavailable/);
 await assert.rejects(call(aJwt,'buy',{...buy,wallet_id:wb}),/unexpected request fields/);
 assert.equal(await call(aJwt,'buy',buy),'purchased');
 assert.equal(await call(aJwt,'buy',buy),'already_purchased');
 assert.equal(await call(aJwt,'balance'),199100-buy.price);
 assert.equal(await call(bJwt,'balance'),200000);
 await admin();
 await db.query('delete from auth.sessions where id=$1',[sa]);
 await assert.rejects(call(aJwt,'bid',bid),/wallet_not_authorized/);
 await assert.rejects(call(aJwt,'buy',buy),/wallet_not_authorized/);
 await admin();
 const totals=(await db.query('select game_cents from ckq_replay_private.accounts order by id')).rows.map(x=>x.game_cents);
 assert.deepEqual(totals,[199100-buy.price,200000]);
 console.log('PASS: signed existing auction/store RPCs spend from the same replay balance once; anonymous, wrong, forged, expired and revoked sessions denied');
}finally{await db.close()}
