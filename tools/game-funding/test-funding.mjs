import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
await db.exec(readFileSync(new URL('../../supabase/migrations/20261205181000_ckq_game_equity_funding_stage.sql',import.meta.url),'utf8'));
const u=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const A=u(1), G=u(2), H=u(3), go=u(12), ho=u(13);
await db.query(`insert into ckq_game_funding_private.wallets(id,owner_uid,is_ai,active_company,cash_cents,withdrawable_cents,obligations_3d_cents,staff_confirmed_at,secretary_hired,advisor_hired,financials_verified_at)
values ($1,null,true,true,40000,20000,90000,now(),false,false,now()),
($2,$4,false,true,60000,0,90000,now(),true,true,now()),
($3,$5,false,true,100000,0,90000,now(),true,false,now())`,[A,G,H,go,ho]);
const role=async (k,id='')=>{await db.exec('reset role; set role '+k);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
const present=(n,a,b,o,cash,bps,max=null)=>db.query('select public.ckq_game_present_funding($1,$2,$3,$4,$5,$6,$7) x',[u(n),a,b,o,cash,bps,max]);
const answer=(n,p,c=null,s=null)=>db.query('select public.ckq_game_respond_funding($1,$2,$3,$4) x',[u(n),p,c,s]);
const rows=async()=> (await db.query('select * from public.ckq_game_review_funding()')).rows;
await role('anon');await assert.rejects(answer(9,true),/permission denied/);
await role('authenticated',go);await assert.rejects(present(9,A,G,null,10000,500),/permission denied/);
await db.exec("reset role");
await db.query("update ckq_game_funding_private.wallets set day4_reserve_cents=30000 where id=$1",[A]);
await role('service_role');
await assert.rejects(present(9,A,G,null,60001,500),/not_in_distress/);
await assert.rejects(present(9,H,G,ho,10000,500),/both_staff_required/);
await present(9,A,G,null,52500,525,90000);
await assert.rejects(present(10,A,H,null,40000,500),/duplicate key/);
await role('authenticated',ho);assert.equal((await rows()).length,0);await assert.rejects(answer(9,true),/not_authorized/);
await role('authenticated',go);assert.equal((await rows())[0].amount_game_cents,52500);assert.equal((await rows())[0].operating_gap_cents,30000);assert.equal((await rows())[0].reserve_game_cents,22500);
assert.equal((await rows())[0].min_game_cents,30000);assert.equal((await rows())[0].max_game_cents,90000);
await assert.rejects(answer(9,true,29999,299),/amount_outside_offer/);
await assert.rejects(answer(9,true,60000,601),/stake_confirmation_mismatch/);
assert.equal((await answer(9,true,60000,600)).rows[0].x,'accepted');
assert.equal((await answer(9,true,60000,600)).rows[0].x,'already_accepted');assert.equal((await rows()).length,0);
await db.exec('reset role');
assert.deepEqual((await db.query('select cash_cents,issued_bps from ckq_game_funding_private.wallets order by id')).rows,
  [{cash_cents:100000,issued_bps:600},{cash_cents:0,issued_bps:0},{cash_cents:100000,issued_bps:0}]);
assert.equal((await db.query('select bps from ckq_game_funding_private.positions')).rows[0].bps,600);
await role('service_role');await assert.rejects(present(10,A,G,null,1,1),/not_in_distress/);
await present(11,G,H,go,50000,500);
await role('authenticated',ho);assert.equal((await answer(11,false)).rows[0].x,'declined');
await db.exec('reset role');
assert.deepEqual((await db.query('select cash_cents from ckq_game_funding_private.wallets order by id')).rows,[{cash_cents:100000},{cash_cents:0},{cash_cents:100000}]);
await role('service_role');await present(12,G,H,go,120000,500);
await role('authenticated',ho);await assert.rejects(answer(12,true,120000,500),/insufficient_game_cash/);
await db.exec('reset role');
assert.equal((await db.query('select count(*) n from ckq_game_funding_private.positions')).rows[0].n,1);
await db.close();
console.log('passed: staffing gate, verified 3-day shortfall, withdrawal reserve, anonymous protection, targeted review, same rules, decline, insufficient funds, atomic balances and equity, idempotency');
