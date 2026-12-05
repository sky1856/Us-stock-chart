import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
try {
await db.exec(`
create role anon; create role authenticated; create role service_role; create schema auth;
create table auth.sessions(id uuid primary key,user_id uuid not null,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
create schema ckq_replay_private;
create table ckq_replay_private.accounts(id uuid primary key,game_cents bigint not null check(game_cents>=0));
`);
await db.exec(readFileSync(new URL('./pilot.sql',import.meta.url),'utf8'));
const u=n=>'e0000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [a,b,unknown,wa,wb,sa,sb,sx,subject,r1,r2,r3,r4]=Array.from({length:13},(_,n)=>u(n+1));
await db.query('insert into auth.sessions(id,user_id) values ($1,$2),($3,$4),($5,$6)',[sa,a,sb,b,sx,unknown]);
await db.query('insert into ckq_replay_private.accounts values($1,1000),($2,1500)',[wa,wb]);
await db.query('insert into ckq_replay_private.qa_identity values($1,$2),($3,$4)',[a,wa,b,wb]);
await db.exec(`
create schema qa_fixture;
create table qa_fixture.module_effects(request_id uuid primary key);
create function public.qa_fixture_action(p_feature text,p_subject uuid,p_request uuid,p_fail boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt jsonb; cents bigint;
begin
 cents:=case p_feature when 'replay' then 300 when 'auction' then 400 when 'funding' then 500 end;
 receipt:=ckq_replay_private.qa_spend(p_feature,p_subject,p_request,cents);
 if receipt->>'status'='paid' then insert into qa_fixture.module_effects values(p_request);end if;
 if p_fail then raise exception 'module_failure';end if;
 return receipt;
end$$;
revoke all on function public.qa_fixture_action(text,uuid,uuid,boolean) from public,anon;
grant execute on function public.qa_fixture_action(text,uuid,uuid,boolean) to authenticated;
`);
const role=async(k,sub,session_id,is_anonymous=false)=>{
  await db.exec('reset role; set role '+k);
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub,session_id,is_anonymous})]);
};
const wallet=async()=> (await db.query('select public.ckq_qa_game_wallet() x')).rows[0].x;
const fixture=async(feature,id,fail=false)=> (await db.query('select public.qa_fixture_action($1,$2,$3,$4) x',[feature,subject,id,fail])).rows[0].x;
await role('anon'); await assert.rejects(wallet(),/permission denied/);
await role('authenticated',a,sa,true); assert.equal(await wallet(),null);
await assert.rejects(fixture('replay',r1),/wallet_not_authorized/);
await role('authenticated',a,sb); assert.equal(await wallet(),null);
await assert.rejects(fixture('replay',r1),/wallet_not_authorized/);
await role('authenticated',unknown,sx); assert.equal(await wallet(),null);
await role('authenticated',a,sa); assert.equal(await wallet(),1000);
await assert.rejects(db.query('select ckq_replay_private.qa_spend(null,null,null,null)'),/permission denied/);
const spent=await Promise.all([fixture('replay',r1),fixture('replay',r1)]);
assert.deepEqual(spent.map(x=>x.status).sort(),['already_paid','paid']);
assert.equal(await wallet(),700);
await assert.rejects(fixture('auction',r1),/wallet_request_conflict/);
assert.equal((await fixture('auction',r2)).receipt_balance_after,300);
await assert.rejects(fixture('funding',r3),/insufficient_game_cash/);
assert.equal(await wallet(),300);
await role('authenticated',b,sb); assert.equal(await wallet(),1500);
await assert.rejects(fixture('funding',r4,true),/module_failure/);
assert.equal(await wallet(),1500);
assert.equal((await fixture('funding',r4)).receipt_balance_after,1000);
await db.exec('reset role');
assert.equal((await db.query('select count(*) n from qa_fixture.module_effects')).rows[0].n,3);
assert.equal((await db.query('select count(*) n from ckq_replay_private.qa_spends')).rows[0].n,3);
await db.query('delete from auth.sessions where id=$1',[sb]);
await role('authenticated',b,sb);assert.equal(await wallet(),null);
await assert.rejects(fixture('auction',r3),/wallet_not_authorized/);
console.log('PASS shared wallet: anonymous, wrong or revoked identity denied; exact-once balance and module rollback');
} finally { await db.close(); }
