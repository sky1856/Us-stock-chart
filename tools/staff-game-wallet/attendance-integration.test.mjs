import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite();
const file=u=>readFile(new URL(u,import.meta.url),'utf8');
const guest='00000000-0000-4000-8000-000000000011';
const wallet='00000000-0000-4000-8000-000000000012';
async function get(sql,args=[]){return (await db.query(sql,args)).rows[0].result;}
const staff=(claim,key='qa')=>get('select public.ckq_hq_staff_attendance($1,$2) result',[key,claim]);
const device=(claim,key='fixture')=>get('select public.ckq_device_guest_attendance($1,$2,$3) result',[key,guest,claim]);
async function same(claim,paid,next,streak,balance,done){
  const a=await staff(claim), {character_id,...b}=await device(claim);
  assert.equal(character_id,guest);
  assert.deepEqual(a,b);
  assert.equal(a.status,'attendance');assert.equal(a.reward_cents,paid);assert.equal(a.next_cents,next);
  assert.equal(a.streak,streak);assert.equal(a.game_cents,balance);assert.equal(a.done,done);
  assert.match(a.day,/^\d{4}-\d{2}-\d{2}$/);
}
try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
    create schema ckq_replay_private;create schema ckq_game_round_private;
    create table ckq_replay_private.accounts(id uuid primary key,game_cents bigint not null check(game_cents>=0));
    create table ckq_game_round_private.device_guest_wallets(character_id uuid primary key,device_hash text,game_account_id uuid not null unique references ckq_replay_private.accounts(id));
    insert into ckq_replay_private.accounts values('${wallet}',0);
    insert into ckq_game_round_private.device_guest_wallets values('${guest}','fixture','${wallet}');`);
  await db.exec(await file('./enrollment.sql'));
  await get('select public.ckq_link_hq_staff_game_wallets() result');
  await db.exec(await file('../../supabase/migrations/20261206120923_ckq_guest_attendance_game_rewards.sql'));
  await db.exec(await file('../../supabase/migrations/20261207151707_ckq_shared_staff_guest_attendance.sql'));
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    await assert.rejects(staff(true),e=>e.code==='42501');
    await assert.rejects(device(true),e=>e.code==='42501');
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  assert.deepEqual(await staff(true,'unverified-staff'),{status:'unavailable'});
  assert.deepEqual(await device(true,'wrong-key'),{status:'unavailable'});
  await same(false,0,2000,0,0,false);
  await same(true,2000,3000,1,2000,true);
  await same(true,0,3000,1,2000,true);
  await db.exec('reset role');
  await db.exec('update ckq_game_round_private.device_attendance set kst_day=kst_day-1');
  await db.exec('set role service_role');
  await same(false,0,3000,1,2000,false);
  await same(true,3000,5000,2,5000,true);
  await same(true,0,5000,2,5000,true);
  await db.exec('reset role');
  await db.exec('update ckq_game_round_private.device_attendance set kst_day=kst_day-3');
  await db.exec('set role service_role');
  await same(true,2000,3000,1,7000,true);
  await db.exec('reset role');
  assert.equal(await get(`select count(*)::int result from ckq_game_round_private.hq_staff_wallet_bindings b
    join ckq_replay_private.accounts a on a.id=b.game_account_id where b.staff_key<>'qa' and a.game_cents=0`),5);
  assert.equal(await get("select has_function_privilege('service_role','ckq_game_round_private.attendance_core(uuid,boolean)','EXECUTE') result"),false);
  console.log('PASS: guest/staff same day-1 and day-2 rewards, KST missed-day reset, duplicate no credit, invalid identity and browser denied, five untouched staff');
}finally{await db.close();}
