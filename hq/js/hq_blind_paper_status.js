(function(){
 'use strict';
 var get=id=>document.getElementById(id);
 var key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZXR1Zm1oY2ltcXRwd3Zld213Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjEzOTcsImV4cCI6MjExMTQzNzM5N30.pxAOLoIZgfFhNfowz4Y0xgS5HbPJnKsxL-ydoI4ExOQ';
 var endpoint='https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/';
 var adminView=new URLSearchParams(location.search).get('admin')==='1';
 var market=null, own=null, alias='A', side='buy', busy=false, refreshing=false, retry=null, marketFailed=false;
 var quick=Array.from(document.querySelectorAll('[data-blind-pct]'));
 var ma=['#f2c952','#60bef7','#f88c90','#be9cf1','#65d9a9'];
 var texts={unavailable:'현재 열린 블라인드 모의투자 회차가 없습니다.',waiting:'다음 회차가 시작되기 전입니다.',ended:'이 회차는 종료됐습니다. 종목명과 전체 차트를 확인할 수 있어요.'};
 var outcomes={submitted:'다음 시가 주문이 접수됐어요.',cancelled:'주문을 취소했습니다.',daily_limit:'하루 매수 한도를 초과했습니다.',round_limit:'이 회차의 매수 한도를 초과했습니다.',day_changed:'한국시간 날짜가 바뀌어 매수가 취소됐습니다.',orders_closed:'이 회차의 주문 접수가 끝났어요.',insufficient_shares:'매도할 보유 수량이 부족합니다.',insufficient_g:'게임머니가 부족합니다.',balance_limit:'잔액 상한을 넘는 주문입니다.',order_limit:'이 회차의 주문 횟수 한도에 도달했습니다.',cannot_cancel:'이미 체결됐거나 취소할 수 없는 주문입니다.'};
 function g(c){return typeof c==='number'?(c/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G':'—';}
 function h(){try{var d=localStorage.getItem(adminView?'ckq.game.blind-admin.device.v1':'ckq.game.device-wallet.v1'),c=localStorage.getItem(adminView?'ckq.game.blind-admin.character.v1':'ckq.game.device-character.v1');return /^[a-f0-9]{64}$/.test(d||'')&&/^[a-f0-9-]{36}$/i.test(c||'')?{device_key:d,character_id:c}:null;}catch(_){return null;}}
 async function api(path,data){
  var heads={apikey:key,Authorization:'Bearer '+key};
  if(data)heads['Content-Type']='application/json';
  var r=await fetch(endpoint+path,{method:data?'POST':'GET',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8500),headers:heads,body:data?JSON.stringify(data):undefined});
  if(!r.ok)throw Error('request');
  return r.json();
 }
 function message(s){get('blind-order-status').textContent=s;}
 function node(tag,t){var n=document.createElement(tag);n.textContent=t;return n;}
 function button(t,click){var n=node('button',t);n.type='button';n.className='btn';n.addEventListener('click',click);return n;}
 function pick(){return market?.symbols?.find(row=>row.alias===alias);}
 function money(s,v){var base=s?.history?.[0]?.open??s?.open;return Number.isFinite(v)&&Number.isFinite(base)&&base>0?Math.max(1,Math.round(1000*v/base)):null;}
 function holdingText(hold){
  if(!hold)return '보유 종목이 없습니다.';
  var item=market.symbols.find(x=>x.alias===hold.alias);
  var mark=item?money(item,market.status==='open'?item.open:item.history?.at(-1)?.close):null;
  var t='매입 '+g(hold.basis);
  if(!Number.isSafeInteger(mark)||!Number.isSafeInteger(hold.qty)||hold.qty<1||
     !Number.isSafeInteger(hold.basis)||hold.basis<1)return t+' · 평가손익 —';
  var value=mark*hold.qty, diff=value-hold.basis;
  if(!Number.isSafeInteger(value)||!Number.isSafeInteger(diff))return t+' · 평가손익 —';
  var sign=diff>0?'+':diff<0?'−':'';
  var pct=(Math.abs(diff)/hold.basis*100).toLocaleString('ko-KR',{maximumFractionDigits:2});
  return t+' · 평가액 '+g(value)+' · 평가손익 '+sign+g(Math.abs(diff))+' ('+sign+pct+'%)';
 }
  function held(){return own?.holdings?.find(x=>x.alias===alias)?.qty??0;}
 function available(){
  var price=money(pick(),pick()?.open),hold=held();
  if(side==='sell')return Math.max(0,hold-(own?.orders||[]).filter(o=>o.alias===alias&&o.state==='queued'&&o.side==='sell').reduce((s,o)=>s+o.qty,0));
  return price>0&&own?Math.max(0,Math.floor(Math.min(own.game_cents,own.remaining_cents)/price)):0;
 }
 function quickQty(p){return Math.min(100000,Math.floor(available()*p/100));}
 function renderEstimate(){
  const box=get('blind-estimate'),label=get('blind-estimate-label'),value=get('blind-estimate-value');
  box.hidden=!orderAllowed();
  const title=side==='buy'?'예상 매수금액':'예상 매도금액';
  if(label.textContent!==title)label.textContent=title;
  const qty=Number(get('blind-qty').value),price=money(pick(),pick()?.open),total=price*qty;
  const display=!box.hidden&&Number.isSafeInteger(qty)&&qty>=1&&qty<=100000&&Number.isSafeInteger(price)&&price>0&&Number.isSafeInteger(total)?g(total):'—';
  if(value.textContent!==display)value.textContent=display;
 }
 function draw(s){
  var cv=get('blind-candles'),ctx=cv.getContext('2d'),all=s?.history??[];
  var curr=market.status==='open'&&Number.isFinite(s.open)?[{open:s.open,high:s.open,low:s.open,close:s.open,current:true}]:[];
  var lead=Array.isArray(s?.prehistory)?s.prehistory.slice(-10):[];
  var bars=lead.concat(all,curr);
  var note=get('blind-history-note');
  note.hidden=!lead.length;
  note.textContent=lead.length?'왼쪽 '+lead.length+'개: 회차 시작 전 거래일':'';
  cv.setAttribute('aria-label',(lead.length?'시작 전 '+lead.length+'거래일과 ':'')+'종목 캔들, 5·20·60·120·240일 이동평균선');
  ctx.clearRect(0,0,cv.width,cv.height);
  if(!bars.length)return;
  var vals=bars.flatMap(x=>[x.high,x.low,...(Array.isArray(x.averages)?x.averages:[])]).filter(Number.isFinite);
  var lo=Math.min(...vals),hi=Math.max(...vals);if(hi===lo){hi+=.01;lo-=.01;}
  var x=i=>25+(i+.5)*560/Math.max(6,bars.length),y=v=>220-(v-lo)*180/(hi-lo);
  ctx.lineWidth=1;
  for(var line=0;line<4;line++){ctx.strokeStyle='#2b415b';ctx.beginPath();ctx.moveTo(23,48+line*54);ctx.lineTo(590,48+line*54);ctx.stroke();}
  if(lead.length){ctx.save();ctx.setLineDash([5,5]);ctx.strokeStyle='#8197af';ctx.beginPath();var divider=(x(lead.length-1)+x(lead.length))/2;ctx.moveTo(divider,24);ctx.lineTo(divider,228);ctx.stroke();ctx.restore();}
  for(var k=0;k<5;k++){
   ctx.strokeStyle=ma[k];ctx.beginPath();var started=false;
   bars.forEach((row,i)=>{var v=row.averages?.[k];if(Number.isFinite(v)){if(started)ctx.lineTo(x(i),y(v));else{ctx.moveTo(x(i),y(v));started=true;}}});ctx.stroke();
  }
  bars.forEach((row,i)=>{
   var up=row.close>=row.open;
   ctx.strokeStyle=ctx.fillStyle=row.current?'#def4ff':up?'#f68f9d':'#82b5fb';
   ctx.beginPath();ctx.moveTo(x(i),y(row.high));ctx.lineTo(x(i),y(row.low));ctx.stroke();
   if(row.current){ctx.beginPath();ctx.arc(x(i),y(row.open),4,0,Math.PI*2);ctx.fill();}
   else{ctx.fillRect(x(i)-4,Math.min(y(row.close),y(row.open)),8,Math.max(2,Math.abs(y(row.close)-y(row.open))));}
  });
 }
 function priceText(s){return market.status==='open'?'현재 시가 '+g(money(s,s.open)):'마감 가격 '+g(money(s,s.history?.at(-1)?.close));}
 function signedG(c){return (c>0?'+':c<0?'−':'')+g(Math.abs(c));}
 function renderRealized(){
  var box=get('blind-realized'),total=get('blind-realized-total'),note=get('blind-realized-note'),list=get('blind-realized-auto');
  var r=own?.realized;
  box.hidden=!r||!['tracked','legacy_partial'].includes(r.coverage);
  total.hidden=true;note.textContent='';list.hidden=true;list.replaceChildren();
  if(box.hidden)return;
  var ended=market.status==='ended';
  if(r.coverage==='legacy_partial'){note.textContent='이전 회차는 일부 손익 기록만 확인할 수 있습니다.';}
  else if(ended&&!r.settlement_complete){note.textContent='자동 매도 정산이 끝나면 최종 손익을 표시합니다.';}
  else if(Number.isSafeInteger(r.net_cents)){
    total.textContent=(ended?'최종 확정 손익 ':'현재까지 ')+signedG(r.net_cents);
    total.hidden=false;
    if(Number.isSafeInteger(r.manual_net_cents)&&Number.isSafeInteger(r.auto_net_cents))
      note.textContent='직접 매도 '+signedG(r.manual_net_cents)+' · 자동 매도 '+signedG(r.auto_net_cents);
  }
  var rows=Array.isArray(r.auto_liquidations)?r.auto_liquidations.filter(x=>/^[A-J]$/.test(x?.alias)&&Number.isSafeInteger(x.qty)&&x.qty>0&&[x.unit_cents,x.proceeds_cents,x.basis_cents,x.net_cents].every(Number.isSafeInteger)):[];
  if(ended&&rows.length){
    list.hidden=false;
    list.replaceChildren(...rows.map(x=>node('li',x.alias+' · 자동 매도 '+x.qty+'주 · 주당 '+g(x.unit_cents)+' · 매입 '+g(x.basis_cents)+' → 매도 '+g(x.proceeds_cents)+' · '+signedG(x.net_cents))));
  }
 }
 function walletStat(label,value){var n=node('span','');n.className='stat';if(value==null){n.textContent=label;return n;}var l=node('span',label+' '),v=node('strong',value);l.className='stat-label';v.className='stat-value';n.append(l,v);return n;}
 function orderAllowed(){return !marketFailed&&market?.status==='open'&&!!own?.order_open&&!!h();}
 function roundQuota(){return (own?.quota_scope??market?.quota_scope??'round')==='round';}
 function renderRules(){
  var local=roundQuota();
  get('blind-budget-title').textContent=local?'회차당 매수 한도':'하루 매수 한도 (이 회차)';
  get('blind-budget-rule').textContent=local?'회차 시작 시 G 잔액의 30%까지 모든 종목을 합쳐 살 수 있습니다. 매도해도 그 회차 한도는 돌아오지 않습니다.':'이 회차는 한국시간 자정 G 잔액의 30%를 모든 종목에 합산 적용합니다. 매도해도 당일 한도는 돌아오지 않습니다.';
  get('blind-duration-rule').textContent=(market?.duration_seconds===600?'이 회차는 기존 규칙대로 10분입니다. 새 회차는 20분입니다.':'한 회차는 20분입니다.')+' 자동모드가 켜져 있으면 한국시간 10:30·13:30·15:30·17:30·19:30·21:30에 열립니다.';
 }
 function nextRoundText(){
  const when=market?.next_starts_at??(market?.status==='waiting'?market.starts_at:null);
  if(when){
   const d=new Date(when);
   if(Number.isFinite(d.getTime())){
    const msg=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:market?.next_state==='automatic'?undefined:'2-digit',hourCycle:'h23'}).format(d);
    return (market?.next_state==='automatic'?'다음 자동 개설 예정: ':'다음 회차 시작: ')+msg+' (한국시간)';
   }
  }
  if(market?.next_state==='no_data')return '다음 회차 미예약 · 준비된 회차 데이터가 없습니다.';
  return '다음 회차 미예약';
 }
 function render(){
  renderRules();
  var show=['open','ended'].includes(market?.status)&&Array.isArray(market?.symbols)&&market.symbols.length>0;
  const area=get('blind-trading');
  const status=market?.status;
  area.hidden=false;
  area.dataset.orderOnly=String(!show);
  get('blind-market-panel').hidden=!show;
  get('blind-wallet').hidden=!show;
  get('blind-records').hidden=!show;
  get('blind-status').textContent=marketFailed?'회차 상태를 확인하지 못했습니다. 다시 확인해 주세요.':status==='open'?'진행 중 · '+market.day+' / 20 거래일':texts[status]??'회차를 확인할 수 없어요.';
  const locked=!orderAllowed();
  area.dataset.orderLocked=String(locked);
  const why=get('blind-order-lock');
  why.hidden=!locked;
  why.textContent=locked?(marketFailed?'회차 연결을 확인하는 중이라 주문할 수 없습니다.':({ended:'회차가 끝나 주문할 수 없습니다.',waiting:'회차가 시작되면 주문할 수 있습니다.',unavailable:'열린 회차가 없어 주문할 수 없습니다.'}[status]||
    (market?.day>=20?'마지막 거래일에는 다음 시가 주문을 받지 않습니다.':!h()?'G 지갑을 연결하면 주문할 수 있습니다.':!own?'G 지갑 확인 후 주문할 수 있습니다.':'이 회차의 주문 접수가 끝났습니다.'))):'';
  const next=get('blind-next-round');
  next.hidden=!locked;
  const nextText=locked?nextRoundText():'';
  if(next.textContent!==nextText)next.textContent=nextText;
  if(locked)get('blind-order').setAttribute('aria-describedby','blind-order-lock blind-next-round');
  else get('blind-order').removeAttribute('aria-describedby');
  for(const id of ['blind-buy-mode','blind-sell-mode','blind-qty'])get(id).disabled=locked||busy;
  quick.forEach(n=>{n.disabled=locked||busy||!quickQty(Number(n.dataset.blindPct));});
  get('blind-submit').disabled=locked||busy;
  if(!show){renderEstimate();return;}
  var s=pick()??market.symbols[0];alias=s.alias;renderEstimate();
  get('blind-aliases').replaceChildren(...market.symbols.map(x=>{
    var n=button(x.alias,()=>{alias=x.alias;render();});n.setAttribute('aria-pressed',String(x.alias===alias));return n;
  }));
  get('blind-asset-title').textContent='종목 '+alias+(market.status==='ended'&&s.ticker?' · '+s.ticker+' '+(s.name??''):'');
  get('blind-quote').textContent=priceText(s);draw(s);get('blind-ma').hidden=false;
  get('blind-ma').replaceChildren(...[5,20,60,120,240].map((day,i)=>{var n=node('span',day+'일선');n.style.color=ma[i];return n;}));
  get('blind-wallet').replaceChildren(...(own&&Number.isSafeInteger(own.game_cents)
    ?[walletStat('게임머니',g(own.game_cents)),walletStat(roundQuota()?'이 회차 남은 매수 한도':'오늘 남은 매수 한도',g(own.remaining_cents))]
    :[walletStat(h()?'지갑을 확인하는 중입니다.':adminView?'관리자창에서 지갑을 연결해 주세요.':'게임 캐릭터를 등록하면 G로 주문할 수 있어요.')]));
  renderRealized();
  get('blind-buy-mode').setAttribute('aria-pressed',String(side==='buy'));
  get('blind-sell-mode').setAttribute('aria-pressed',String(side==='sell'));
  var list=get('blind-holdings');
  const positions=(own?.holdings??[]).filter(row=>/^[A-J]$/.test(row.alias)&&Number.isSafeInteger(row.qty)&&row.qty>0);
  const count=get('blind-holdings-count');
  count.hidden=!positions.length;
  const countText=positions.length?positions.length+'종목':'';
  if(count.textContent!==countText)count.textContent=countText;
  const pendingBuy=own?.orders?.some(o=>o.state==='queued'&&o.side==='buy');
  const emptyText=!own?(h()?'보유 종목을 확인 중입니다.':'G 지갑을 연결하면 보유 종목이 표시됩니다.'):pendingBuy?'매수 체결 대기 중입니다. 체결되면 보유 종목에 표시됩니다.':'보유 종목이 없습니다.';
  list.replaceChildren(...((positions.length?positions:[null]).map(hold=>{
   if(!hold)return node('li',emptyText);
   var n=node('li',''),body=node('div',''),head=node('strong',hold.alias+' · '+hold.qty+'주'),details=node('small',holdingText(hold));
   n.className='desk-position';body.append(head,details);n.append(body);
   if(own.order_open&&/^[A-J]$/.test(hold.alias)){var sell=button('매도',()=>{
    alias=hold.alias;side='sell';render();var input=get('blind-qty');input.value=available()||'';renderEstimate();
    get('blind-order').scrollIntoView({block:'nearest'});get('blind-sell-mode').focus({preventScroll:true});
   });sell.setAttribute('aria-label',hold.alias+' 매도');n.append(sell);}
   return n;
  })));
  var log=get('blind-orders');var states={queued:'대기',filled:'체결',rejected:'거절',cancelled:'취소'};
  log.replaceChildren(...((own?.orders?.length?own.orders:[null]).map(o=>{
    var n=node('li',o?o.alias+' · '+(o.side==='buy'?'매수':'매도')+' '+o.qty+'주 · '+(states[o.state]??o.state)+(o.fill_cents?' '+g(o.fill_cents):'')+(o.reason?' · '+(outcomes[o.reason]??o.reason):''):'주문 기록이 없습니다.');
    if(o?.state==='queued')n.append(button('취소',()=>send('cancel',{request_id:o.id})));
    return n;
  })));
 }
 async function refresh(){
  if(refreshing||busy||document.hidden)return;refreshing=true;
  try{
   const m=await api('ckq-blind-market');
   if(m.status!==market?.status||m.season_id!==market?.season_id){own=null;retry=null;}
   market=m;marketFailed=false;
   var credential=h();
   if(credential&&m.season_id&&['open','ended'].includes(m.status)){
     try{var a=await api('ckq-device-blind-orders',{...credential,season_id:m.season_id,action:'status'});own=Number.isSafeInteger(a.game_cents)?a:null;}
     catch(_){own=null;}
   }
   render();
  }catch(_){marketFailed=true;render();}
  finally{refreshing=false;}
 }
 async function send(action,details){
  if(busy||!h()||!market?.season_id||(action==='submit'&&!orderAllowed()))return;
  busy=true;render();
  try{
   var a=await api('ckq-device-blind-orders',{...h(),season_id:market.season_id,action,...details});
   if(Number.isSafeInteger(a.game_cents))own=a;
   if(action==='submit')retry=null;
   message(outcomes[a.status]??'주문 상태를 확인하지 못했습니다.');
  }catch(_){message('주문 결과를 확인하지 못했어요. 같은 수량과 방향으로 다시 누르면 중복되지 않습니다.');}
  finally{busy=false;render();}
 }
 window.addEventListener('ckq-admin-blind-wallet',refresh);
 get('blind-refresh').addEventListener('click',refresh);
 get('blind-buy-mode').addEventListener('click',()=>{side='buy';render();});
 get('blind-sell-mode').addEventListener('click',()=>{side='sell';render();});
 quick.forEach(n=>n.addEventListener('click',()=>{if(!orderAllowed()||busy)return;var qty=quickQty(Number(n.dataset.blindPct));if(qty){get('blind-qty').value=qty;renderEstimate();}}));
 get('blind-qty').addEventListener('input',renderEstimate);
 get('blind-submit').addEventListener('click',()=>{
  if(!orderAllowed())return;
  var q=Number(get('blind-qty').value);
  if(!Number.isSafeInteger(q)||q<1||q>100000){message('수량은 1주 이상 정수로 적어 주세요.');return;}
  if(!(retry&&retry.alias===alias&&retry.side===side&&retry.qty===q)){
    if(q>available()){message(side==='buy'?(roundQuota()?'현재 잔액 또는 회차 한도를 넘어요.':'현재 잔액 또는 하루 한도를 넘어요.'):'매도 가능한 수량을 넘어요.');return;}
    retry={alias,side,qty:q,request_id:crypto.randomUUID()};
  }
  send('submit',retry);
 });
 refresh();
 setInterval(()=>{if(market?.status==='open'||market?.status==='waiting'||(market?.status==='ended'&&own?.realized?.coverage==='tracked'&&!own.realized.settlement_complete))refresh();},4000);
 setInterval(()=>{if(!market||market.status==='unavailable'||market.status==='ended')refresh();},20000);
})();

