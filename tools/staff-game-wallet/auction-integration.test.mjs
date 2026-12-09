import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite();
const m=name=>new URL('../../supabase/migrations/'+name,import.meta.url);
const fixture=sql=>db.exec(sql);
const one=async(sql,args=[])=> (await db.query(sql,args)).rows[0];
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const firstFixtureLot=uuid(30), guest=uuid(11), guestAccount=uuid(12), signed=uuid(13), signedAccount=uuid(14), owner=uuid(15);
let lot=firstFixtureLot;
const staff=(key,request,amount,id=lot)=>one('select public.ckq_antique_staff_bid($1,$2,$3,$4) as r',[key,id,uuid(request),amount]).then(x=>x.r);
const device=(request,amount)=>one('select public.ckq_antique_device_bid($1,$2,$3,$4,$5) r',['fixture',guest,lot,uuid(request),amount]).then(x=>x.r);
const member=(request,amount)=>one('select public.ckq_antique_bid_game_money($1,$2,$3,$4,$5) r',[owner,signed,lot,uuid(request),amount]).then(x=>x.r);
const balance=key=>one('select a.game_cents from ckq_replay_private.accounts a join ckq_game_round_private.hq_staff_wallet_bindings b on b.game_account_id=a.id where b.staff_key=$1',[key]).then(x=>x.game_cents);
try{
  await fixture(`create role anon;create role authenticated;create role service_role;
    create schema ckq_replay_private; create schema ckq_game_round_private;create schema ckq_room_paper_private;
    create table ckq_replay_private.accounts(id uuid primary key,game_cents bigint not null check(game_cents>=0));
    create table ckq_room_paper_private.character_bindings(character_id uuid primary key,owner_id uuid not null);
    create table ckq_game_round_private.wallet_bindings(character_id uuid primary key,game_account_id uuid not null unique references ckq_replay_private.accounts(id));
    create table ckq_game_round_private.device_guest_wallets(character_id uuid primary key,device_hash text,game_account_id uuid not null unique references ckq_replay_private.accounts(id));
    insert into ckq_replay_private.accounts values('${guestAccount}',9000),('${signedAccount}',9000),('${uuid(901)}',12345);
    insert into ckq_room_paper_private.character_bindings values('${signed}','${owner}');
    insert into ckq_game_round_private.wallet_bindings values('${signed}','${signedAccount}');
    insert into ckq_game_round_private.device_guest_wallets values('${guest}','fixture','${guestAccount}');`);
  for(const name of ['20261206085400_antique_auction_shared_game_ledger.sql','20261206121902_ckq_antique_device_guest_payment_and_catalog.sql','20261206122950_ckq_antique_close_expired_auctions.sql','20261206124453_ckq_antique_featured_admin_publish.sql','20261206124815_ckq_antique_verified_guest_resale.sql'])await fixture(await readFile(m(name),'utf8'));
  await fixture(await readFile(m('20261207150827_ckq_hq_staff_auction_wallet_link.sql'),'utf8'));
  assert.deepEqual(await one('select count(*)::int n,count(distinct game_account_id)::int distinct_wallets, sum(game_cents)::int balance from ckq_game_round_private.hq_staff_wallet_bindings join ckq_replay_private.accounts a on a.id=game_account_id'),{n:6,distinct_wallets:6,balance:0});
  for (const role of ['anon','authenticated']){
    await fixture('set role '+role);
    await assert.rejects(staff('qa',101,2000),e=>e.code==='42501');
    await assert.rejects(one('select * from ckq_antique_private.staff_bid_receipts'),e=>e.code==='42501');
    await fixture('reset role');
  }
  const oldLot=uuid(29), code1='a'.repeat(64), code2='b'.repeat(64);
  await fixture(`insert into ckq_antique_private.lots(lot_id,item_key,starts_at,ends_at,opening_cents,increment_cents,published,settled_at)
    values('${oldLot}','founder-pocketwatch',clock_timestamp()-interval '2 hours',clock_timestamp()-interval '1 hour',2000,500,true,clock_timestamp()-interval '1 hour');
    insert into ckq_antique_private.featured_publish_codes(code_hash,expires_at) values
    ('${code1}',clock_timestamp()+interval '5 minutes'),('${code2}',clock_timestamp()+interval '5 minutes');`);
  const publish=code=>one('select public.ckq_antique_publish_featured($1,$2,$3,$4,null) r',[code,'founder-pocketwatch',2000,500]).then(x=>x.r);
  assert.equal((await publish(code1)).status,'already_listed');
  await fixture(await readFile(m('20261209120349_ckq_antique_featured_relist_unsold.sql'),'utf8'));
  const retry=await publish(code1);
  assert.equal(retry.status,'published');
  assert.notEqual(retry.lot_id,oldLot);
  assert.deepEqual(await publish(code1),retry);
  assert.equal((await publish(code2)).status,'already_listed');
  assert.equal((await one('select count(*)::int n from ckq_antique_private.lots where lot_id=$1 and published and settled_at is not null and top_cents=0',[oldLot])).n,1);
  lot=retry.lot_id;
  await fixture('set role service_role');
  assert.equal((await staff('qa',101,2000)).status,'insufficient_game_money');
  assert.equal((await staff('not-a-staff-key',101,2000)).status,'unavailable');
  assert.equal(await staff('qa',105,2000,uuid(999)),null);
  await fixture('reset role');
  await fixture("update ckq_replay_private.accounts set game_cents=7000 where id=(select game_account_id from ckq_game_round_private.hq_staff_wallet_bindings where staff_key='qa')");
  await fixture('set role service_role');
  assert.equal((await staff('qa',101,2000)).status,'accepted');
  assert.equal((await staff('qa',101,2000)).status,'accepted');
  assert.equal((await staff('qa',101,2500)).status,'request_conflict');
  await fixture('reset role');
  assert.equal(await balance('qa'),5000);
  await fixture('set role service_role');
  assert.equal((await device(102,2500)).status,'accepted');
  await fixture('reset role');assert.equal(await balance('qa'),7000);
  await fixture('set role service_role');
  assert.equal((await member(103,3000)).status,'accepted');
  assert.equal((await staff('qa',104,3500)).status,'accepted');
  assert.equal((await staff('qa',105,4000)).status,'accepted');
  await fixture('reset role');assert.equal(await balance('qa'),3000);
  assert.equal((await one('select game_cents from ckq_replay_private.accounts where id=$1',[guestAccount])).game_cents,9000);
  assert.equal((await one('select game_cents from ckq_replay_private.accounts where id=$1',[signedAccount])).game_cents,9000);
  assert.equal((await one('select game_cents from ckq_replay_private.accounts where id=$1',[uuid(901)])).game_cents,12345);
  await fixture(`update ckq_antique_private.lots set starts_at=clock_timestamp()-interval '2 minutes', ends_at=clock_timestamp()-interval '1 second' where lot_id='${lot}'`);
  assert.equal((await staff('qa',106,4500)).status,'closed');
  assert.equal((await staff('qa',105,4000)).status,'accepted');
  assert.equal((await one('select ckq_antique_private.settle_due() n')).n,1);
  assert.equal((await one('select ckq_antique_private.settle_due() n')).n,0);
  assert.deepEqual(await one('select staff_key,paid_cents from ckq_antique_private.staff_awards where lot_id=$1',[lot]),{staff_key:'qa',paid_cents:4000});
  assert.deepEqual(await one(`select count(*)::int n,bool_and(b.staff_key='qa') as right_owner from ckq_antique_private.owned_items i
   join ckq_game_round_private.hq_staff_wallet_bindings b on b.game_account_id=i.owner_account_id where first_lot_id=$1`,[lot]),{n:1,right_owner:true});
  assert.equal(await balance('qa'),3000);
  assert.equal((await publish(code2)).status,'already_listed');
  assert.deepEqual((await one('select public.ckq_link_hq_staff_game_wallets() r')).r,{status:'linked',count:6,created:0});
  assert.equal(await balance('qa'),3000);
  // Guest-owned ordinary collectible: one listing, one transfer, one seller payout.
  // Run this after the original premium lot scenario; it uses entirely isolated G accounts.
  const resaleItem=uuid(31), unsoldItem=uuid(32);
  const listing=(item,req,opening=3000)=>one(
   'select public.ckq_antique_device_list_owned($1,$2,$3,$4,$5,$6) r',
   ['fixture',guest,item,uuid(req),opening,500]).then(x=>x.r);
  const moneyId=id=>one('select game_cents from ckq_replay_private.accounts where id=$1',[id]).then(x=>x.game_cents);
  const ownerOf=id=>one('select owner_account_id, escrow_lot_id from ckq_antique_private.owned_items where item_id=$1',[id]);
  const expire=id=>db.query("update ckq_antique_private.lots set starts_at=clock_timestamp()-interval '2 minutes', ends_at=clock_timestamp()-interval '1 second' where lot_id=$1",[id]);
  const settle=()=>one('select ckq_antique_private.settle_due() as n').then(x=>x.n);
  await fixture(`insert into ckq_antique_private.owned_items(item_id,item_key,owner_account_id) values
    ('${resaleItem}','commemorative-postcard','${guestAccount}'),('${unsoldItem}','commemorative-postcard','${guestAccount}');`);
  await fixture('set role service_role');
  const sale=await listing(resaleItem,201);
  assert.equal(sale.status,'listed');
  assert.deepEqual(await listing(resaleItem,201),sale);
  assert.equal((await listing(resaleItem,201,3500)).status,'request_conflict');
  assert.equal((await listing(resaleItem,202)).status,'already_listed');
  const self=await one('select public.ckq_antique_device_bid($1,$2,$3,$4,$5) r',
   ['fixture',guest,sale.lot_id,uuid(203),3000]);
  assert.equal(self.r.status,'self_bid');
  const memberResaleBid=()=>one('select public.ckq_antique_bid_game_money($1,$2,$3,$4,$5) r',
   [owner,signed,sale.lot_id,uuid(204),3000]).then(x=>x.r);
  assert.equal((await memberResaleBid()).status,'accepted');
  assert.equal((await memberResaleBid()).status,'accepted');
  await fixture('reset role');
  assert.equal(await moneyId(guestAccount),9000);
  assert.equal(await moneyId(signedAccount),6000);
  assert.deepEqual(await ownerOf(resaleItem),{owner_account_id:guestAccount,escrow_lot_id:sale.lot_id});
  await expire(sale.lot_id);
  assert.equal(await settle(),1);
  assert.equal(await settle(),0);
  assert.equal(await moneyId(guestAccount),12000);
  assert.equal(await moneyId(signedAccount),6000);
  assert.deepEqual(await ownerOf(resaleItem),{owner_account_id:signedAccount,escrow_lot_id:null});
  assert.equal((await one("select count(*)::int n from ckq_antique_private.owned_items where item_key='commemorative-postcard'")).n,2);
  await fixture('set role service_role');
  assert.equal((await listing(resaleItem,205)).status,'not_owned');
  const unsold=await listing(unsoldItem,206);
  assert.equal(unsold.status,'listed');
  await fixture('reset role');
  await expire(unsold.lot_id);
  assert.equal(await settle(),1);
  assert.equal(await settle(),0);
  assert.deepEqual(await ownerOf(unsoldItem),{owner_account_id:guestAccount,escrow_lot_id:null});
  assert.equal(await moneyId(guestAccount),12000);
  assert.equal(await moneyId(uuid(901)),12345);
  console.log('PASS original staff award, guest resale transfer/payout once, unsold return, G wallet isolation');
}finally{await db.close();}
