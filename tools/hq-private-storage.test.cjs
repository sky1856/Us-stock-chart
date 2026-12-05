const assert=require('node:assert/strict'), {test}=require('node:test'), vm=require('node:vm'), fs=require('node:fs');
const src=fs.readFileSync(require('node:path').join(__dirname,'../hq/js/hq_private_chat.js'),'utf8');
const base='ckq.private-chat.v1:main:', visitor={id:'s1',nm:'비서'};
function fixture({scope='meeting', sec=null, storage=new Map()}={}) {
  const writes=[],sent=[];
  const c=vm.createContext({window:{},document:{getElementById:()=>null},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>{storage.set(k,v);writes.push(k);}},
    hqAcceptPlayerText:()=>true,hqToast(){},walletKeyOf:()=> 'main',curSlot:()=> 'main',
    meetRoom:()=>({k:'room1'}),meetInvited:()=>[{...visitor,kind:'sec'}],MEET_GUEST:false,
  });
  vm.runInContext(src,c);
  Object.assign(c,{hqPrivateScope:()=>scope,hqOfficeVisitor:()=>sec,hqPrivateDraw(){},
    hqPrivateCasualReply:(_,t)=>{sent.push(t);return Promise.resolve('잠깐만 남기는 답변');}});
  return {c,writes,sent,storage};
}
test('meeting casual send and AI reply only live in this tab and disappear on reload',async()=>{
  const f=fixture(); f.c.hqPrivateSubmit('오늘도 수고했어');await Promise.resolve();
  assert.deepEqual(Array.from(f.c.hqPrivateRows('meeting'),r=>r.text),['오늘도 수고했어','잠깐만 남기는 답변']);
  assert.deepEqual(f.writes,[]);
  assert.deepEqual(f.sent,['오늘도 수고했어']);
  const reload=fixture({storage:f.storage});assert.equal(reload.c.hqPrivateRows('meeting').length,0);
});
test('manual memo persists independently without persisting earlier or later chat',async()=>{
  const f=fixture();f.c.hqPrivateSubmit('잡담');await Promise.resolve();
  f.c.hqPrivateSubmit('메모: 회의 일정 확인');
  assert.deepEqual(f.writes,[base+'meeting:room1:memos']);
  assert.deepEqual(f.sent,['잡담']);
  const reload=fixture({storage:f.storage});
  assert.deepEqual(Array.from(reload.c.hqPrivateRows('meeting'),r=>r.text),['메모: 회의 일정 확인']);
});
test('legacy conversations stay untouched; only old local notes are loaded',()=>{
  const k=base+'meeting:room1', raw=JSON.stringify([{kind:'me',text:'예전 잡담'},{kind:'staff',text:'예전 답변'},{kind:'me',text:'메모: 예전 기록'}]);
  const f=fixture({storage:new Map([[k,raw]])});
  assert.deepEqual(Array.from(f.c.hqPrivateRows('meeting'),r=>r.text),['메모: 예전 기록']);
  f.c.hqPrivateSubmit('메모: 새 기록');
  assert.equal(f.storage.get(k),raw);
  assert.equal(JSON.parse(f.storage.get(k+':memos')).length,1);
});
test('secretary chats do not persist; a deliberate office note goes to representative memo',async()=>{
  const f=fixture({scope:'office',sec:visitor});
  f.c.hqPrivateSubmit('안녕 비서님');await Promise.resolve();
  assert.equal(f.writes.length,0);
  f.c.hqPrivateSubmit('메모: 내일 회식');
  assert.deepEqual(f.writes,[base+'office:memos']);
  const reload=fixture({scope:'office',storage:f.storage});
  assert.deepEqual(Array.from(reload.c.hqPrivateRows('office'),r=>r.text),['내일 회식']);
});
test('office notepad saves text when no secretary is present; never sends it to AI',()=>{
  const f=fixture({scope:'office'});
  f.c.hqPrivateSubmit('팀 보고서 확인');
  assert.deepEqual(f.writes,[base+'office:memos']);
  assert.deepEqual(f.sent,[]);
});
test('secretary with order upgrade does not store casual messages; only explicit orders persist',async()=>{
  const secretary=fs.readFileSync(require('node:path').join(__dirname,'../hq/js/hq_staff_shop.js'),'utf8');
  const inp={value:''}, log={}, notices=[],state={up:{order:true},orders:[]};
  let saved=0;
  const c=vm.createContext({window:{},HQ_AI_OK:false,SHOP:{company:'회사'},
    document:{getElementById:k=>k==='secQIn'?inp:k==='secLog'?log:null},hqAcceptPlayerText:()=>true,
    crewPeople:()=>[],bank:()=>({}),insAct:()=>[],hqTotalNet:()=>0,hqUSD:String,hqSigned:String,esc:String,hqToast(){},ck4Today:()=> 'today',shopSave(){++saved;}});
  vm.runInContext(secretary,c);
  Object.assign(c,{mySec:()=>({nm:'비서'}),secState:()=>state,secScoutRecommendation:()=>false,paintSecRoom(){},insAct:()=>[],paintPbLogInto(_,q,a){notices.push(a);}});
  inp.value='안녕하세요';c.secFreeAsk();await Promise.resolve();
  assert.equal(saved,0);assert.equal(state.orders.length,0);assert.match(notices.at(-1),/저장하지 않았어요/);
  inp.value='지시: 회의 일정 확인';c.secFreeAsk();assert.equal(saved,1);
  assert.equal(state.orders[0].txt,'회의 일정 확인');assert.equal(state.orders[0].done,0);
  inp.value='지시:';c.secFreeAsk();assert.equal(saved,1);
  state.up.order=false;inp.value='지시: 저장하지 않기';c.secFreeAsk();assert.equal(saved,1);
});
