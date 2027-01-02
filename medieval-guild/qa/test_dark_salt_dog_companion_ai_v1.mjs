import{createDogCompanionAI}from'../modules/dark_salt_dog_companion_ai_v1.js';
import{createHash}from'node:crypto';
let p=0,f=0;const t=(n,c)=>{c?p++:(f++,console.log('FAIL',n));};
const base=(tick,o={})=>({tick,dt:0.016,player:{x:0,z:0,alive:true},dog:{x:1,z:0,hp:1},threats:[],treasure:null,command:'none',inCombat:false,safeZone:false,...o});
const a=createDogCompanionAI();
t('idle near',a.update(base(0)).intent.action==='idle');
t('follow',a.update(base(1,{dog:{x:5,z:0,hp:1}})).intent.action==='follow');
t('catchup far',a.update(base(2,{dog:{x:20,z:0,hp:1}})).intent.action==='teleport_catchup');
t('treasure bark',a.update(base(3,{treasure:{id:'chest1',x:3,z:0,hidden:true}})).intent.action==='bark_treasure');
t('treasure once',a.update(base(400,{treasure:{id:'chest1',x:3,z:0,hidden:true}})).intent.action!=='bark_treasure');
t('flee danger low hp',a.update(base(401,{dog:{x:1,z:0,hp:0.2},threats:[{id:'m1',x:2,z:0,power:1,alive:true}]})).intent.action==='flee_to_player');
t('safezone no flee',a.update(base(402,{safeZone:true,dog:{x:1,z:0,hp:0.2},threats:[{id:'m1',x:2,z:0,power:9,alive:true}]})).intent.action!=='flee_to_player');
t('stay command',a.update(base(403,{command:'stay'})).intent.action==='stay');
t('stay persists',a.update(base(404,{dog:{x:9,z:0,hp:1}})).intent.action==='stay');
t('come overrides',a.update(base(405,{command:'come'})).intent.action==='come');
const pet=a.update(base(406,{command:'pet'}));t('pet affection',pet.intent.action==='wag'&&pet.affection>0.3);
t('exact replay',a.update(base(406,{command:'pet'})).replay===true);
t('variant conflict',a.update(base(406,{command:'come'})).reason==='TICK_CONFLICT');
t('regression',a.update(base(100)).reason==='TICK_REGRESSION');
t('hostile getter',a.update(Object.defineProperty(base(500),'command',{get(){throw 0}})).ok===false);
t('proto key',a.update(JSON.parse('{"tick":501,"__proto__":{}}')).ok===false);
t('nan',a.update(base(502,{dt:NaN})).ok===false);
t('dead player wait',a.update(base(503,{player:{x:0,z:0,alive:false}})).intent.action==='wait');
const s=a.serialize();t('serialize',s.ok);
const b=createDogCompanionAI();
t('restore',b.restore(s.snapshot,{revision:s.snapshot.revision,anchor:s.anchor}).ok);
t('restore same tick replay blocked variant',b.update(base(503,{command:'come'})).reason==='TICK_CONFLICT');
t('restore rollback',b.restore({...s.snapshot,revision:s.snapshot.revision-1},{revision:s.snapshot.revision-1}).ok===false);
t('restore atomic bad',(()=>{const before=b.serialize().snapshot.revision;const r=b.restore({v:1,affection:9},{revision:0});return !r.ok&&b.serialize().snapshot.revision===before;})());
t('dispose idempotent',b.dispose().ok&&b.dispose().already===true);
t('after dispose',b.update(base(999)).reason==='DISPOSED');
// receipt cap: 4097 ticks serialize/restore
const c=createDogCompanionAI();for(let i=0;i<4097;i++)c.update(base(i));
const cs=c.serialize();t('cap serialize ok',cs.ok&&cs.snapshot.receipts.length<=512);
const d=createDogCompanionAI();t('cap restore',d.restore(cs.snapshot,{revision:cs.snapshot.revision,anchor:cs.anchor}).ok);
t('cap next tick',d.update(base(4097)).ok);


// --- 닷 HOLD 8174428385 regressions ---
const clone=v=>JSON.parse(JSON.stringify(v));
// anchor를 위조 snapshot 기준으로 재계산한 경우에도 내부 일관성 검증이 거부해야 한다.
const sha256hex=x=>createHash('sha256').update(x).digest('hex');
const isPlainT=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const canonT=v=>JSON.stringify(v,(k,val)=>isPlainT(val)?Object.fromEntries(Object.keys(val).sort().map(x=>[x,val[x]])):val);
const forgedAnchor=snap=>{const last=snap.receipts[snap.receipts.length-1];return{
  chain:last?last.chain:'genesis',discDigest:last?last.discDigest:sha256hex('disc-genesis'),
  checkpointChain:snap.checkpoint.chain,checkpointDiscDigest:snap.checkpoint.discDigest,
  snapshotDigest:sha256hex(canonT(snap))};};
const expForged=snap=>({revision:snap.revision,anchor:forgedAnchor(snap)});
// 1 serialize alias: snapshot/result 변조가 내부 상태를 바꾸지 못한다 (deep copy+freeze)
{
  const m=createDogCompanionAI();const r0=m.update(base(0));
  const snap1=m.serialize().snapshot;
  try{snap1.receipts[0].result.intent.action='grant_antique';}catch{}
  try{snap1.discoveries.push('x');}catch{}
  try{r0.intent.action='grant_antique';}catch{}
  t('alias snapshot frozen',Object.isFrozen(snap1)&&Object.isFrozen(snap1.receipts[0].result.intent));
  const rep=m.update(base(0));
  t('alias replay unchanged',rep.intent.action==='idle'&&rep.replay===true&&rep.sideEffect===false);
  t('fresh sideEffect true',r0.sideEffect===true);
}
// 2 restore 위조 receipt 완전검증 (atomic 포함)
{
  const m=createDogCompanionAI();m.update(base(0));m.update(base(1,{command:'pet'}));
  const goodSer=m.serialize();const good=clone(goodSer.snapshot);
  const cases={
    'grant action':s=>{s.receipts[0].result.intent.action='grant_antique';},
    'verified true':s=>{s.receipts[0].result.verified=true;},
    'applied true':s=>{s.receipts[0].result.applied=true;},
    'sideEffect false stored':s=>{s.receipts[0].result.sideEffect=false;},
    'reason pairing':s=>{s.receipts[0].result.reason='treasure';},
    'target non-null idle':s=>{s.receipts[0].result.intent.targetId='chest1';},
    'bark target missing':s=>{s.receipts[0].result.intent={action:'bark_treasure',targetId:null};s.receipts[0].result.reason='treasure';},
    'receipt revision seq':s=>{s.receipts[1].result.revision=99;},
    'tick order':s=>{s.receipts.reverse();},
    'lastTick mismatch':s=>{s.lastTick=7;},
    'sig format':s=>{s.receipts[0].sig='whatever';},
    'sig duplicate':s=>{s.receipts[1].sig=s.receipts[0].sig;},
    'extra snapshot key':s=>{s.extra=1;},
    'extra result key':s=>{s.receipts[0].result.item='antique';},
    'affection mismatch':s=>{s.affection=0.9;},
    'affection jump':s=>{s.receipts[1].result.affection=0.9;s.affection=0.9;},
    'barkCd bound':s=>{s.barkCd=99999;},
    'stayUntil bound':s=>{s.stayUntil=99999;},
    'discovery without barkCd':s=>{s.discoveries=['chest1'];},
    'receipt count vs revision':s=>{s.receipts.pop();},
    'v1 snapshot':s=>{s.v=1;},
  };
  for(const[name,mut]of Object.entries(cases)){
    const bad=clone(good);mut(bad);
    const inst=createDogCompanionAI();
    t('forged reject: '+name,inst.restore(bad,expForged(bad)).ok===false);
  }
  // atomic: 기존 상태 있는 인스턴스에 위조 restore -> 상태 byte 동일
  const before=JSON.stringify(m.serialize().snapshot);
  const bad=clone(good);bad.receipts[0].result.intent.action='grant_antique';bad.revision=good.revision+5;bad.receipts.forEach((r,i)=>r.result.revision=bad.revision-1+i);
  t('forged atomic',m.restore(bad,expForged(bad)).ok===false&&JSON.stringify(m.serialize().snapshot)===before);
  // 같은 revision 다른 계보 교체 거부, 동일 snapshot 재복구는 허용
  const other=createDogCompanionAI();other.update(base(0,{command:'pet'}));other.update(base(1));
  const otherSer=other.serialize();
  t('same revision conflict',m.restore(clone(otherSer.snapshot),{revision:2,anchor:otherSer.anchor}).reason==='REVISION_CONFLICT');
  t('same snapshot idempotent restore',m.restore(clone(good),{revision:2,anchor:goodSer.anchor}).ok===true);
}
// 3 threats64: 저장/복구 동일 한계, 512 tick 보존
{
  const threats=Array.from({length:64},(_,i)=>({id:('threat-'+i+'-').padEnd(60,'x'),x:100+i,z:-100-i,power:1.5,alive:true}));
  const m=createDogCompanionAI();
  for(let i=0;i<512;i++)m.update(base(i,{threats}));
  const ser=m.serialize();
  t('threats64 512tick serialize',ser.ok&&ser.snapshot.receipts.length===512);
  const inst=createDogCompanionAI();
  t('threats64 512tick restore',inst.restore(clone(ser.snapshot),{revision:ser.snapshot.revision,anchor:ser.anchor}).ok===true);
  const rep=inst.update(base(511,{threats}));
  t('threats64 exact replay no side effect',rep.replay===true&&rep.sideEffect===false);
  t('threats64 variant conflict',inst.update(base(511,{threats:threats.slice(1)})).reason==='TICK_CONFLICT');
  t('threats64 next tick',inst.update(base(512,{threats})).ok===true);
  t('evicted tick regression no re-run',inst.update(base(0,{threats})).reason==='TICK_REGRESSION');
}
// 4 treasure513: 발견 원장 무축출 bounded 정책, 재짖음 없음, 직접 획득 없음
{
  const m=createDogCompanionAI();let barks=0;
  for(let i=0;i<513;i++){const r=m.update(base(i*301,{treasure:{id:'t'+i,x:3,z:0,hidden:true}}));if(r.intent.action==='bark_treasure')barks++;}
  t('discovery cap 512 barks',barks===512);
  t('513th no bark when ledger full',m.update(base(513*301,{treasure:{id:'t513',x:3,z:0,hidden:true}})).intent.action!=='bark_treasure');
  t('first treasure never re-barks',m.update(base(514*301,{treasure:{id:'t0',x:3,z:0,hidden:true}})).intent.action!=='bark_treasure');
  const ser=m.serialize();
  t('discoveries preserved 512',ser.ok&&ser.snapshot.discoveries.length===512&&ser.snapshot.discoveries[0]==='t0');
  const inst=createDogCompanionAI();
  t('discovery restore',inst.restore(clone(ser.snapshot),{revision:ser.snapshot.revision,anchor:ser.anchor}).ok===true);
  t('restored no re-bark',inst.update(base(515*301,{treasure:{id:'t0',x:3,z:0,hidden:true}})).intent.action!=='bark_treasure');
  const fetch=inst.update(base(516*301,{command:'fetch',treasure:{id:'t0',x:3,z:0,hidden:false}}));
  t('fetch intent only no grant fields',fetch.intent.action==='fetch'&&fetch.verified===false&&fetch.applied===false&&!('item'in fetch)&&!('grant'in fetch));
  const fetchRep=inst.update(base(516*301,{command:'fetch',treasure:{id:'t0',x:3,z:0,hidden:false}}));
  t('fetch replay no side effect',fetchRep.replay===true&&fetchRep.sideEffect===false);
}

// --- 닷 HOLD 8188330728 regressions ---
// 1 worst-case escaping IDs 512: serialize/restore always possible (incl. near tick max)
for(const[ch,start]of[['"',0],['\\',999999800000]]){
  const m=createDogCompanionAI();let ok=0;
  for(let i=0;i<512;i++){const id=(ch.repeat(60)+i).padEnd(64,ch);const r=m.update(base(start+i*301,{treasure:{id,x:3,z:0,hidden:true}}));if(r.ok&&r.intent.action==='bark_treasure')ok++;}
  t('worst-id 512 barks '+ch,ok===512);
  const ser=m.serialize();
  t('worst-id serialize ok '+ch,ser.ok===true&&JSON.stringify(ser.snapshot).length<=524288);
  const inst=createDogCompanionAI();
  t('worst-id restore ok '+ch,inst.restore(clone(ser.snapshot),{revision:ser.snapshot.revision,anchor:ser.anchor}).ok===true);
  t('worst-id restored serialize ok '+ch,inst.serialize().ok===true);
}
// 2 fake discovery / forged action in full history
{
  const m=createDogCompanionAI();m.update(base(0,{treasure:{id:'real',x:3,z:0,hidden:true}}));
  const goodSer=m.serialize();const good=clone(goodSer.snapshot);
  const fake=clone(good);fake.discoveries.push('fake');
  t('fake discovery exact-set reject',createDogCompanionAI().restore(fake,expForged(fake)).ok===false);
  const missing=clone(good);missing.discoveries=[];
  t('missing discovery exact-set reject',createDogCompanionAI().restore(missing,expForged(missing)).ok===false);
  const idle=createDogCompanionAI();idle.update(base(0));
  const forged=clone(idle.serialize().snapshot);
  forged.receipts[0].result.intent={action:'come',targetId:null};forged.receipts[0].result.reason='command';
  t('forged come chain reject',createDogCompanionAI().restore(forged,expForged(forged)).ok===false);
  const forged2=clone(good);forged2.receipts[0].result.intent.targetId='other';
  t('forged bark target chain/set reject',createDogCompanionAI().restore(forged2,expForged(forged2)).ok===false);
  // legit full-history restore still ok
  t('legit bark restore ok',createDogCompanionAI().restore(clone(good),{revision:1,anchor:goodSer.anchor}).ok===true);
}
// 3 restore Proxy trap dispose blocks commit
{
  const src=createDogCompanionAI();src.update(base(0));
  const snap=clone(src.serialize().snapshot);
  const m=createDogCompanionAI();
  const prox=new Proxy(snap,{getOwnPropertyDescriptor(t,k){m.dispose();return Object.getOwnPropertyDescriptor(t,k);}});
  const r=m.restore(prox,{revision:1});
  t('restore dispose trap blocked',r.ok===false&&r.reason==='DISPOSED');
  t('restore dispose trap serialize disposed',m.serialize().reason==='DISPOSED');
  // expected-object trap too
  const m2=createDogCompanionAI();
  const expProx=new Proxy({revision:1},{getOwnPropertyDescriptor(t,k){m2.dispose();return Object.getOwnPropertyDescriptor(t,k);}});
  t('restore expected dispose trap blocked',m2.restore(clone(snap),expProx).reason==='DISPOSED');
}

// --- 닷 HOLD 8188935917 regressions: 장기 이력 checkpoint/digest + anchor + 성능 ---
{
  // 첫 발견 receipt가 축출된 뒤(revision 601) 원장 위조는 전부 거부되어야 한다.
  const m=createDogCompanionAI();
  m.update(base(0,{treasure:{id:'A',x:3,z:0,hidden:true}}));
  for(let i=1;i<=600;i++)m.update(base(i));
  const ser=m.serialize();const good=clone(ser.snapshot);
  t('checkpoint at eviction boundary',good.checkpoint.revision===good.revision-512&&good.checkpoint.discCount===1);
  t('anchor required',createDogCompanionAI().restore(clone(good),{revision:good.revision}).reason==='ANCHOR_REQUIRED');
  const wrongAnchor={...ser.anchor,snapshotDigest:'0'.repeat(64)};
  t('anchor mismatch',createDogCompanionAI().restore(clone(good),{revision:good.revision,anchor:wrongAnchor}).reason==='ANCHOR_MISMATCH');
  const legit=createDogCompanionAI();
  const lr=legit.restore(clone(good),{revision:good.revision,anchor:ser.anchor});
  t('legit long-history restore anchorChecked',lr.ok===true&&lr.anchorChecked===true&&lr.authorityVerified===false&&lr.verified===false&&lr.applied===false);
  t('legit restored A no re-bark',legit.update(base(1000,{treasure:{id:'A',x:3,z:0,hidden:true}})).intent.action!=='bark_treasure');
  t('legit restored fake first bark allowed',legit.update(base(1301,{treasure:{id:'fake',x:3,z:0,hidden:true}})).intent.action==='bark_treasure');
  const forgeries={
    'evicted discovery swapped':s=>{s.discoveries=['forged'];},
    'fake discovery added':s=>{s.discoveries=['A','fake'];},
    'evicted discovery removed':s=>{s.discoveries=[];},
    'checkpoint discCount up':s=>{s.checkpoint.discCount=2;},
    'checkpoint discCount down':s=>{s.checkpoint.discCount=0;},
    'checkpoint revision shift':s=>{s.checkpoint.revision+=1;},
    'checkpoint chain flipped':s=>{s.checkpoint.chain='0'.repeat(64);},
    'checkpoint discDigest flipped':s=>{s.checkpoint.discDigest='0'.repeat(64);},
    'receipt discDigest flipped':s=>{s.receipts[0].discDigest='0'.repeat(64);},
    'receipt discCount up':s=>{s.receipts[0].discCount=2;},
    'first retained chain flipped':s=>{s.receipts[0].chain='0'.repeat(64);},
    // swap + checkpoint digest까지 재계산해도 보존 receipt 전이/chain과 어긋난다
    'swap+checkpoint digest recomputed':s=>{s.discoveries=['forged'];
      s.checkpoint.discDigest=sha256hex(sha256hex('disc-genesis')+'forged');},
  };
  for(const[name,mut]of Object.entries(forgeries)){
    const bad=clone(good);mut(bad);
    t('long-history forged reject (host anchor): '+name,
      createDogCompanionAI().restore(clone(bad),{revision:bad.revision,anchor:ser.anchor}).ok===false);
    t('long-history forged reject (recomputed anchor): '+name,
      createDogCompanionAI().restore(clone(bad),expForged(bad)).ok===false);
  }
  // 축출된 발견 2건 순서 교체도 prefix digest로 거부
  const m2=createDogCompanionAI();
  m2.update(base(0,{treasure:{id:'A',x:3,z:0,hidden:true}}));
  m2.update(base(301,{treasure:{id:'B',x:3,z:0,hidden:true}}));
  for(let i=302;i<=900;i++)m2.update(base(i));
  const ser2=m2.serialize();const swapped=clone(ser2.snapshot);
  swapped.discoveries=['B','A'];
  t('evicted discovery order swap reject',createDogCompanionAI().restore(swapped,expForged(swapped)).ok===false);
  t('two evicted discoveries checkpoint',ser2.snapshot.checkpoint.discCount===2);
  // 발견 512건 전부 축출된 뒤 첫 항목 교체/순서 교체 거부
  const m3=createDogCompanionAI();
  for(let i=0;i<512;i++)m3.update(base(i*301,{treasure:{id:'t'+i,x:3,z:0,hidden:true}}));
  for(let i=0;i<600;i++)m3.update(base(200000+i));
  const ser3=m3.serialize();
  t('all discoveries in checkpoint prefix',ser3.snapshot.checkpoint.discCount===512&&ser3.snapshot.discoveries.length===512);
  const swapFirst=clone(ser3.snapshot);swapFirst.discoveries[0]='forged';
  t('512-ledger first swap reject',createDogCompanionAI().restore(swapFirst,expForged(swapFirst)).ok===false);
  const orderSwap=clone(ser3.snapshot);
  [orderSwap.discoveries[0],orderSwap.discoveries[1]]=[orderSwap.discoveries[1],orderSwap.discoveries[0]];
  t('512-ledger order swap reject',createDogCompanionAI().restore(orderSwap,expForged(orderSwap)).ok===false);
  const inst3=createDogCompanionAI();
  t('512-ledger legit restore',inst3.restore(clone(ser3.snapshot),{revision:ser3.snapshot.revision,anchor:ser3.anchor}).ok===true);
  t('512-ledger restored no re-bark',inst3.update(base(300000,{treasure:{id:'t0',x:3,z:0,hidden:true}})).intent.action!=='bark_treasure');
}
{
  // checkpoint prefix(A) + 보존 suffix bark(B) 동시 검증, genesis anchor 규칙
  const m=createDogCompanionAI();
  m.update(base(0,{treasure:{id:'A',x:3,z:0,hidden:true}}));
  for(let i=1;i<=600;i++)m.update(base(i));
  m.update(base(1000,{treasure:{id:'B',x:3,z:0,hidden:true}}));
  const ser=m.serialize();
  const inst=createDogCompanionAI();
  t('prefix+suffix restore',inst.restore(clone(ser.snapshot),{revision:ser.snapshot.revision,anchor:ser.anchor}).ok===true);
  t('suffix B no re-bark',inst.update(base(2000,{treasure:{id:'B',x:3,z:0,hidden:true}})).intent.action!=='bark_treasure');
  const bad=clone(ser.snapshot);bad.discoveries=['A','forged'];
  t('suffix swap reject',createDogCompanionAI().restore(bad,expForged(bad)).ok===false);
  const g=createDogCompanionAI();const gs=g.serialize();
  t('genesis restore no anchor',createDogCompanionAI().restore(clone(gs.snapshot),{revision:0}).ok===true);
  t('genesis restore with anchor reject',createDogCompanionAI().restore(clone(gs.snapshot),{revision:0,anchor:gs.anchor}).ok===false);
}
// 성능: receipt 512 가득 찬 장기 이력에서 update가 전체 snapshot을 복사/직렬화하지 않는다.
{
  const m=createDogCompanionAI();
  m.update(base(0,{treasure:{id:'A',x:3,z:0,hidden:true}}));
  for(let i=1;i<600;i++)m.update(base(i));
  const t0=performance.now();
  for(let i=600;i<2600;i++)m.update(base(i));
  const elapsed=performance.now()-t0;
  console.log(`bench 2000 long-history ticks ${elapsed.toFixed(1)}ms avg ${(elapsed/2000).toFixed(3)}ms`);
  t('long-history update avg <0.5ms',elapsed/2000<0.5);
  const ser=m.serialize();
  t('post-bench serialize bounded',ser.ok&&JSON.stringify(ser.snapshot).length<=524288&&ser.snapshot.receipts.length===512);
  const inst=createDogCompanionAI();
  t('post-bench restore',inst.restore(clone(ser.snapshot),{revision:ser.snapshot.revision,anchor:ser.anchor}).ok===true);
  t('post-bench next tick',inst.update(base(2600)).ok===true);
  t('post-bench evicted tick regression',inst.update(base(0)).reason==='TICK_REGRESSION');
}

console.log(`QA ${p}/${p+f}`);if(f)process.exit(1);
