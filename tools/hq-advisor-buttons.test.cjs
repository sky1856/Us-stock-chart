const assert=require('node:assert/strict'),{test}=require('node:test'),vm=require('node:vm'),{readFileSync}=require('node:fs');
const root=require('node:path').resolve(__dirname,'..');
const ui=readFileSync(root+'/hq/js/hq_staff_shop.js','utf8');
const crewSource=readFileSync(root+'/hq/js/hq_crew.js','utf8');
const crew=crewSource.slice(crewSource.indexOf('  function rankNeedLv('),crewSource.indexOf('  /* 레벨별 직급표'))
  +'\n'+crewSource.slice(crewSource.indexOf('  function hqTeamAutoSnapshot('),crewSource.indexOf('  function createDept('));
function fixture() {
  const ppl=[{id:'1',name:'윤설',rank:'선임',lv:3,dept:'d'},{id:'2',name:'민아',rank:'사원',lv:1},{id:'3',name:'최고',rank:'부사장',lv:10,dept:'d'}];
  const d=[{id:'d',nm:'1팀',tend:'bal'}], trace=[],buttons=[];
  const reset=()=>{buttons.splice(0).forEach(b=>b.isConnected=false)};
  const log={ querySelector:()=>buttons[0], querySelectorAll:()=>buttons,
    insertAdjacentHTML(_,html){ for(const m of html.matchAll(/data-adv-team-approval="([^"]+)"/g))buttons.push({isConnected:true,getAttribute:()=>m[1]}); },
  };
  const secLog={},sec={nm:'비서1'},secState={up:{order:true},orders:[{txt:'보고서 확인',done:false}],rel:0};
  const staff=[{id:'a',nm:'고문1',role:'인사'},{id:'b',nm:'고문2',role:'전략'}], ranks=['사원','선임','책임','수석','팀장','부서장','실장','부사장'];
  const ctx=vm.createContext({
    window:{}, document:{getElementById:id=>id==='advLog'?log:null}, advSel:0,
    SHOP:{company:'회사',people:ppl}, depts:()=>d, crewPeople:()=>ppl,
    canManageCrew:()=>true, hqCan:()=>true, hqNum:Number, esc:String, escAttr:String,
    CREW_RANKS:ranks, CREW_RANK_LV:Object.fromEntries(ranks.map((r,i)=>[r,[1,2,3,4,5,7,9,10][i]])),
    personRank:p=>p.rank,personLv:p=>p.lv,personName:p=>p.name,personLoyal:()=>80,
    deptTendOf:()=> 'bal', deptChemForMembers:()=>({tags:[],profit:0,guard:0,loyal:0}),
    itemProfitOf:()=>0,itemLoyalOf:()=>0,itemGuardOf:()=>0,paintOfficeTeam(){},paintAdvRoom(){},
    hqToast:text=>trace.push(text),advHired:()=>staff,advHireLimit:()=>2,
    paintPbLogInto(_,q,a){reset(); log.html=a; trace.push(q);},
    shopSave:()=>trace.push('save'),lbPush:()=>trace.push('push'),
    ck6AskAI:()=>{throw Error('should not ask market AI');},
  });
  // Actual module functions; don't start the game or contact the network.
  vm.runInContext(crew+'\n'+ui,ctx);
  Object.assign(ctx,{
    advSel:0,advHired:()=>staff,advHireLimit:()=>2,
    mySec:()=>sec,secState:()=>secState,
    paintPbLogInto(host,q,a,typing,who,next){if(host===log)reset();host.html=a;host.next=next;trace.push(q);},
    hqTotalNet:()=>900,bank:()=>({dep:120,loan:0}),hqUSD:x=>'$'+x,hqSigned:String,
    crewDaily:()=>123,insAct:()=>[],ck4Market:()=>({rating:'중립',qqq:500}),hqInvestVal:()=>10,shopBalance:()=>80,
    pbAddRel(){},paintSecRoom(){},paintAdvRoom(){},
    advBuffProfit:()=>3,BANK_RUIN:-500,ck4Round:Math.round,bankLoanRateNow:()=>0.01
  });
  ctx.document.getElementById=id=>id==='advLog'?log:id==='secLog'?secLog:null;
  function click(key){const b=buttons.find(b=>b.getAttribute()===key); assert.ok(b,key); ctx.advTeamApplyClick(b); return b;}
  return {ctx,ppl,log,trace,buttons,click,secLog};
}
test('team control shows only eligible next ranks; approval comes before actual placement',()=>{
  const {ctx,ppl,log,click,trace}=fixture();
  ctx.advAsk('team');
  assert.match(log.html,/윤설.*Lv.3.*선임 → <b>책임/);
  assert.doesNotMatch(log.html,/민아|최고/);
  assert.equal(trace.includes('save'),false);
  assert.equal(ppl[0].rank,'선임'); assert.equal(ppl[1].dept,undefined);
  click('promote');
  assert.equal(ppl[0].rank,'책임'); assert.equal(ppl[1].dept,undefined);
  assert.match(log.html,/1명 승진 완료/);
  click('team');
  assert.equal(ppl[1].dept,undefined);
  click('team');
  assert.equal(ppl[1].dept,'d');
});
test('skip leaves rank unchanged and still permits placement',()=>{
  const {ctx,ppl,click,log}=fixture();
  ctx.advAsk('team');click('skip');
  assert.match(log.html,/현재 직급으로 진행/);
  assert.equal(ppl[0].rank,'선임');
  click('team');click('team');
  assert.equal(ppl[1].dept,'d');
});
test('all staff already assigned still get eligible promotion recommendations',()=>{
  const {ctx,ppl,click,log,buttons}=fixture();
  ppl[1].dept='d'; ctx.advAsk('team'); click('promote');
  assert.equal(ppl[0].rank,'책임');
  assert.match(log.html,/미배치 팀원이 없어요/);
  assert.equal(buttons.length,0);
});
test('existing level and rank rules reject a stale proposal before mutation',()=>{
  const {ctx,ppl,click,trace}=fixture();
  ctx.advAsk('team'); ppl[0].lv=2; click('promote');
  assert.equal(ppl[0].rank,'선임');
  assert.equal(ppl[1].dept,undefined);
  assert.equal(trace.includes('save'),false);
  assert.ok(trace.some(x=>x.includes('상태가 바뀌어')));
});
test('different advisor and an active meeting reject obsolete approval',()=>{
  const {ctx,ppl,click}=fixture();
  ctx.advAsk('team');ctx.advSel=1;click('promote');
  assert.equal(ppl[0].rank,'선임');
  ctx.advSel=0;ctx.MEET_RUN={busy:true};click('promote');
  assert.equal(ppl[0].rank,'선임');
});
test('HR button uses local personnel advice and never calls market AI',()=>{
  const {ctx,log,trace}=fixture();
  ctx.advAsk('hr');
  assert.match(log.html,/인사 제안.*윤설.*승진 가능/);
  assert.doesNotMatch(log.html,/주식|QQQ|차트/);
  assert.equal(trace.includes('save'),false);
});
test('advisor risk and hiring quick buttons return the corresponding company facts',()=>{
  const {ctx,log}=fixture();
  ctx.advAsk('risk'); assert.match(log.html,/리스크 점검.*총순자산.*보험/);
  ctx.advAsk('hire'); assert.match(log.html,/고문 영입 의견.*정원이 찼습니다/);
});
test('secretary quick buttons use actual briefing, risk, orders and market/account data',()=>{
  const {ctx,secLog}=fixture();
  ctx.secAsk('morning'); assert.match(secLog.html,/오늘 브리핑.*중립.*팀.*보험/);assert.equal(secLog.next,false);
  ctx.secAsk('risk'); assert.match(secLog.html,/위험 점검.*큰 위험이 없습니다/);assert.equal(secLog.next,true);
  ctx.secAsk('order'); assert.match(secLog.html,/지시 수행.*보고서 확인/);assert.doesNotMatch(secLog.html,/QQQ|주식/);
  ctx.secAsk('market'); assert.match(secLog.html,/시장·계좌 요약.*QQQ.*500.*예금.*120/);assert.equal(secLog.next,false);
});
