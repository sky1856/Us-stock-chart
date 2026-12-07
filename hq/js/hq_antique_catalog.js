(function () {
  'use strict';
  var root=document.querySelector('[data-ckq-auction-catalog]');
  if(!root)return;
  var anon="sb_publishable_eQ0nKLJQIjJ2ZKNukvex3A_uMWUDADA";
  var body={action:'catalog'};
  try{
    var key=localStorage.getItem('ckq.game.device-wallet.v1');
    var character=localStorage.getItem('ckq.game.device-character.v1');
    if(/^[a-f0-9]{64}$/.test(key||'')&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(character||'')){
      body.device_key=key;body.character_id=character;
    }
  }catch(_){}
  function element(tag,content){var n=document.createElement(tag);n.textContent=content;return n;}
  function g(cents){return (cents/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G';}
  function date(value){return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'numeric',minute:'numeric'}).format(new Date(value));}

  var requestStatus=element('p','');
  requestStatus.setAttribute('role','status');
  var idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  function pendingKey(kind){return body.character_id?'ckq.game.auction.pending.v1:'+body.character_id+':'+kind:null;}
  function readPending(kind){
    var key=pendingKey(kind);if(!key)return null;
    try{
      var x=JSON.parse(localStorage.getItem(key)||'null');
      if(!x||x.action!==kind||!idPattern.test(x.request_id||''))return null;
      if(kind==='bid'&&idPattern.test(x.lot_id||'')&&Number.isSafeInteger(x.amount_cents)&&x.amount_cents>=1&&x.amount_cents<=1e12)
        return Object.assign({},body,{action:kind,request_id:x.request_id,lot_id:x.lot_id,amount_cents:x.amount_cents});
      if(kind==='list_owned'&&idPattern.test(x.item_id||'')&&Number.isSafeInteger(x.opening_cents)&&x.opening_cents>=100&&x.opening_cents<=1e7&&x.opening_cents%100===0&&Number.isSafeInteger(x.step_cents)&&x.step_cents>=100&&x.step_cents<=x.opening_cents&&x.step_cents%100===0)
        return Object.assign({},body,{action:kind,request_id:x.request_id,item_id:x.item_id,opening_cents:x.opening_cents,step_cents:x.step_cents});
    }catch(_){}
    return null;
  }
  function writePending(p){
    var key=pendingKey(p.action);if(!key)return false;
    try{
      var record=p.action==='bid'?{action:p.action,request_id:p.request_id,lot_id:p.lot_id,amount_cents:p.amount_cents}
       :{action:p.action,request_id:p.request_id,item_id:p.item_id,opening_cents:p.opening_cents,step_cents:p.step_cents};
      localStorage.setItem(key,JSON.stringify(record));return true;
    }catch(_){return false;}
  }
  function clearPending(p){
    var key=pendingKey(p.action);if(!key)return;
    try{var latest=readPending(p.action);if(latest&&latest.request_id===p.request_id)localStorage.removeItem(key);}catch(_){}
  }
  var pending=readPending('bid'),busy=false,listPending=readPending('list_owned'),listBusy=false;
  async function sendListing(submit){
    if(!listPending||listBusy)return;
    listBusy=true;if(submit)submit.disabled=true;
    const p=listPending;
    try{
      var result=await api(p);
      var msgs={listed:'경매에 등록됐습니다.',not_owned:'보유권을 확인하지 못했습니다.',exhibited:'진열장에서 내린 뒤 출품할 수 있습니다.',already_listed:'이미 경매에 등록된 물건입니다.',invalid_input:'가격을 다시 확인해 주세요.',request_conflict:'기존 등록 요청을 다시 확인해 주세요.'};
      if(!Object.hasOwn(msgs,result.status))throw Error('unavailable');
      clearPending(p);listPending=null;requestStatus.textContent=msgs[result.status];await load();
    }catch(_){requestStatus.textContent='등록 결과를 확인하지 못했습니다. 저장된 같은 요청을 다시 보낼 수 있습니다.';await load();}
    finally{listBusy=false;if(submit)submit.disabled=false;}
  }
  function addRetries(parent){
    if(pending)parent.append(button('같은 입찰 요청 다시 보내기',()=>sendBid()));
    if(listPending)parent.append(button('같은 출품 요청 다시 보내기',()=>sendListing()));
  }
  function itemName(key){var names={"old-postcard":"초대 사옥 기념엽서 · 일반","seal-stamp":"봉인 인장 · 일반","brass-bookmark":"황동 책갈피 · 일반","wood-card-case":"나무 명함함 · 일반","ceramic-desk-tray":"도자기 문구 받침 · 일반","linen-guestbook":"린넨 방명록 · 일반","brass-paper-clip":"황동 서류 집게 · 일반","oak-letter-opener":"참나무 편지개봉기 · 일반","vintage-ink-blotter":"빈티지 잉크 흡수지 · 일반","retro-key-tag":"옛 사옥 열쇠표 · 일반","wooden-coaster":"자작나무 컵받침 · 일반","pressed-flower-frame":"압화 액자 · 일반","leather-ticket-holder":"가죽 승차권 지갑 · 일반","antique-calling-bell":"옛날 안내 데스크 종 · 일반","ledger-pencil-box":"회계실 나무 필통 · 일반","brass-compass":"황동 나침반 · 고급","brass-telescope":"황동 단안 망원경 · 고급","ceramic-desk-clock":"청화 도자기 탁상시계 · 고급","old-market-map":"구시가지 상권 지도 · 고급","walnut-document-box":"호두나무 문서함 · 고급","leaded-glass-card-holder":"스테인드글라스 카드꽂이 · 고급","leather-visitor-ledger":"가죽 표지 방문자 명부 · 고급","engine-turn-lighter-box":"기하 무늬 황동 소품함 · 고급","railway-pocket-calendar":"철도 회사 포켓 달력 · 고급","enamel-office-sign":"법랑 사무실 명패 · 고급","silver-inkwell":"은제 잉크병 · 희귀","silver-fountain-pen":"은제 만년필 · 희귀","art-deco-desk-clock":"아르데코 탁상시계 · 희귀","crystal-compass":"수정 덮개 나침반 · 희귀","mother-of-pearl-case":"자개 문서함 · 희귀","founder-pocketwatch":"창립자의 황금 회중시계 · 특별품"};return Object.hasOwn(names,key)?names[key]:'일반 골동품';}
  function addInventory(parent,items){
    parent.append(element('h3','내 골동품'));
    if(!items.length){parent.append(element('p','아직 경매에 올릴 골동품이 없습니다.'));return;}
    for(const item of items){
      if(typeof item.item_id!=='string')continue;
      const box=element('article',''),name=itemName(item.item_key);
      box.append(element('p',name+(item.exhibited?' · 전시 중':item.listed_lot_id?' · 출품 중':'')));
      if(!item.exhibited&&!item.listed_lot_id)box.append(button('경매에 올리기',function(){
        if(box.querySelector('form'))return;
        var form=document.createElement('form');
        form.className='antique-resale-form';
        const makeField=function(label){
          var l=element('label',label);
          var input=document.createElement('input');input.type='number';input.min='1';input.max='100000';input.step='1';input.required=true;input.inputMode='numeric';l.append(input);form.append(l);return input;
        };
        var opening=makeField('시작가 (G)'), step=makeField('최소 인상폭 (G)');
        var submit=element('button','24시간 경매 등록');submit.className='auction-action';submit.type='submit';form.append(submit);
        form.addEventListener('submit',async function(ev){
          ev.preventDefault();if(listBusy)return;
          listPending=listPending||readPending('list_owned');
          if(listPending){requestStatus.textContent='먼저 이전 출품 결과를 확인해 주세요.';return;}
          var a=Number(opening.value),b=Number(step.value);
          if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||a>100000||b<1||b>a){requestStatus.textContent='인상폭은 시작가 이하의 양의 정수로 입력해 주세요.';return;}
          if(!window.confirm(name+'을 시작가 '+g(a*100)+'로 24시간 경매에 올릴까요?'))return;
          var draft=Object.assign({},body,{action:'list_owned',item_id:item.item_id,request_id:crypto.randomUUID(),opening_cents:a*100,step_cents:b*100});
          if(!writePending(draft)){requestStatus.textContent='이 기기에 요청을 저장할 수 없어 출품하지 않았습니다.';return;}
          listPending=draft;await sendListing(submit);
        });
        box.append(form);
      }));
      parent.append(box);
    }
  }
  async function api(payload){
    var r=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-antique-catalog',{
      method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8500),
      headers:{apikey:anon,Authorization:'Bearer '+anon,'Content-Type':'application/json'},body:JSON.stringify(payload)
    });
    if(!r.ok)throw Error('unavailable');
    return r.json();
  }
  function button(text,run){
    var n=element('button',text);n.type='button';n.className='auction-action';
    n.addEventListener('click',run);return n;
  }
  async function bid(lot,title){
    if(busy)return;
    pending=pending||readPending('bid');
    if(pending){requestStatus.textContent='먼저 이전 입찰 결과를 확인해 주세요.';await load();return;}
    var amount=lot.minimum_cents;
    if(!window.confirm(title+'에 '+g(amount)+'를 입찰할까요? 더 높은 입찰이 들어오면 게임머니를 돌려받습니다.'))return;
    var draft=Object.assign({},body,{action:'bid',lot_id:lot.lot_id,request_id:crypto.randomUUID(),amount_cents:amount});
    if(!writePending(draft)){requestStatus.textContent='이 기기에 요청을 저장할 수 없어 입찰하지 않았습니다.';return;}
    pending=draft;await sendBid();
  }
  async function sendBid(){
    if(!pending||busy)return;
    busy=true;
    const p=pending;
    try{
      var result=await api(p);
      const msg={accepted:'입찰이 접수됐습니다.',closed:'경매가 마감됐습니다.',bid_too_low:'최고가가 바뀌었습니다. 새 최소 입찰가를 확인해 주세요.',insufficient_game_money:'게임머니가 부족합니다.',request_conflict:'이 입찰 요청이 이미 처리됐습니다.',self_bid:'내가 등록한 골동품에는 입찰할 수 없습니다.'};
      if(!Object.hasOwn(msg,result.status))throw Error('unavailable');
      clearPending(p);pending=null;requestStatus.textContent=msg[result.status];await load();
    }catch(_){
      requestStatus.textContent='입찰 결과를 확인하지 못했습니다. 저장된 같은 요청을 다시 보낼 수 있습니다.';await load();
    }finally{busy=false;}
  }
  var watch=null, observedLot='', history=[];
  var field=function(id){return document.getElementById('watch-'+id);};
  function watchText(id,value){var n=field(id);if(n&&n.textContent!==value)n.textContent=value;}
  function setWatchStatus(state,label){var n=field('status');if(n)n.dataset.state=state;watchText('state',label);}
  function paintClock(){
    if(!watch||!Number.isFinite(watch.server))return;
    var elapsed=performance.now()-watch.stamp, now=watch.server+elapsed;
    var end=watch.state==='scheduled'?watch.opens:watch.ends;
    var remain=Math.max(0,Math.ceil((end-now)/1000));
    var h=String(Math.floor(remain/3600)).padStart(2,'0'),m=String(Math.floor(remain/60)%60).padStart(2,'0'),s=String(remain%60).padStart(2,'0');
    watchText('clock',h+':'+m+':'+s);
    if(!remain&&watch.state==='open')setWatchStatus('idle','마감 · 정산 확인 중');
    else if(!remain&&watch.state==='scheduled')setWatchStatus('idle','개장 상태 확인 중');
    else if(elapsed>45000)setWatchStatus('idle','최근 상태 · 갱신 대기');
  }
  function paintWatch(result){
    if(!field('status'))return;
    var lot=result.lots.find(x=>x.item_key==='founder-pocketwatch'&&idPattern.test(x.lot_id||'')
      &&['open','scheduled'].includes(x.state)&&Number.isFinite(Date.parse(x.starts_at))&&Number.isFinite(Date.parse(x.ends_at)));
    if(!lot){
      if(watch&&watch.state==='open')setWatchStatus('idle','마감 · 목록 확인');
      else if(watch||!observedLot)setWatchStatus('idle','현재 진행 중인 출품 없음');
      watch=null;
      watchText('clock','—');field('min').hidden=field('link').hidden=true;
      return;
    }
    if(lot.lot_id!==observedLot){history=[];observedLot=lot.lot_id;}
    var server=Date.parse(result.server_time);
    watch={state:lot.state,server:server,stamp:performance.now(),opens:Date.parse(lot.starts_at),ends:Date.parse(lot.ends_at)};
    setWatchStatus(lot.state,lot.state==='open'?'경매 진행 중':'개장 예정');
    watchText('ends',(lot.state==='open'?'마감 ':'개장 ')+date(lot.state==='open'?lot.ends_at:lot.starts_at));
    var hasTop=Number.isSafeInteger(lot.top_cents)&&lot.top_cents>=0;
    watchText('top',hasTop&&lot.top_cents>0?g(lot.top_cents):hasTop?'입찰 없음':'—');
    watchText('time-label',lot.state==='open'?'남은 시간':'개장까지');
    if(!Number.isFinite(server))watchText('clock','—');
    else paintClock();
    var validMin=Number.isSafeInteger(lot.minimum_cents)&&lot.minimum_cents>0;
    field('min').hidden=!validMin;
    watchText('next',validMin?g(lot.minimum_cents):'—');
    field('link').hidden=lot.state!=='open';field('flow').hidden=false;
    if(hasTop&&lot.top_cents>0&&Number.isFinite(server)&&(!history.length||history[0].top!==lot.top_cents)){
      history.unshift({top:lot.top_cents,stamp:new Date(server)}); if(history.length>5)history.pop();
      field('record').replaceChildren(...history.map(x=>{
        var li=element('li','');li.append(element('time',date(x.stamp)),element('b',g(x.top)));return li;
      }));
    }
    if(!history.length)field('record').replaceChildren();
    field('empty').hidden=!!history.length;
    if(!history.length)watchText('empty',hasTop&&lot.top_cents===0?'아직 입찰이 없습니다.':'가격 변화가 확인되면 표시됩니다.');
  }
  var loadVersion=0, lastCatalog='';
  function canRefresh(){return document.visibilityState==='visible'&&!busy&&!listBusy&&!pending&&!listPending
    &&!root.querySelector('form')&&!root.contains(document.activeElement);}
  function refreshVisible(){if(canRefresh())void load(true);}
  async function load(passive){
    passive=passive===true;
    if(passive&&!canRefresh())return;
    var version=++loadVersion;
    try{
      var result=await api(body);
      if(result.status!=='catalog'||!Array.isArray(result.lots))throw Error('unavailable');
      if(version!==loadVersion || (passive&&!canRefresh()))return;
      paintWatch(result);
      var fingerprint=JSON.stringify([result.lots,result.my_awards,result.game_cents]);
      if(passive&&lastCatalog===fingerprint)return;
      var card=document.createDocumentFragment(), owned=Number.isSafeInteger(result.game_cents)&&result.game_cents>=0;
      if(owned)card.append(element('p','내 게임머니 '+g(result.game_cents)));
      if(result.lots.length===0)card.append(element('p','현재 진행 중이거나 예정된 경매가 없습니다.'));
      for(const lot of result.lots){
        if(!Number.isSafeInteger(lot.minimum_cents)||lot.minimum_cents<1||!Number.isFinite(Date.parse(lot.starts_at))||!Number.isFinite(Date.parse(lot.ends_at)))continue;
        const title=itemName(lot.item_key);
        var box=element('article','');
        box.append(element('p',title+' · '+(lot.state==='scheduled'?'예정':'진행 중')+(lot.leading?' · 현재 내 입찰이 최고가':'')+' · 최소 '+g(lot.minimum_cents)+' · '+date(lot.starts_at)+' ~ '+date(lot.ends_at)+' (한국시간)'));
        if(lot.state==='open'&&idPattern.test(lot.lot_id||'')){
          var bidLabel=g(lot.minimum_cents)+' 입찰';
          if(owned&&!lot.leading)box.append(button(bidLabel,()=>bid(lot,title)));
          else {
            var control=element('button',lot.leading?'내 입찰이 최고가':bidLabel);
            control.type='button';control.className='auction-action';control.disabled=true;
            box.append(control);
            if(!owned)box.append(element('p','입찰은 이 브라우저에 연결된 일반 캐릭터 G 지갑으로 가능합니다. 관리자 테스트 G는 사용할 수 없습니다.'));
          }
        }
        card.append(box);
      }
      if(Array.isArray(result.my_awards)&&result.my_awards.length){
        card.append(element('h3','내 낙찰 기록'));
        for(const item of result.my_awards)if(Number.isSafeInteger(item.paid_cents))card.append(element('p',(item.item_key==='founder-pocketwatch'?'창립자의 황금 회중시계':'골동품')+' · '+g(item.paid_cents)));
      }
      if(owned){
        try{
          var own=await api(Object.assign({},body,{action:'owned_inventory'}));
          if(own.status==='inventory'&&Array.isArray(own.items))addInventory(card,own.items);
        }catch(_){card.append(element('p','내 골동품을 확인하지 못했습니다. 새로고침해 주세요.'));}
      }
      if(version!==loadVersion || (passive&&!canRefresh()))return;
      addRetries(card);
      card.append(button('경매 새로고침',()=>load()),requestStatus);
      root.replaceChildren(card);
      lastCatalog=fingerprint;
    }catch(_){
      if(version!==loadVersion || passive)return;
      lastCatalog='';
      if(!watch)setWatchStatus('idle','경매 정보를 불러오지 못했습니다');
      var card=document.createDocumentFragment();card.append(element('p','경매 일정을 불러오지 못했습니다.'),button('다시 확인',load));
      addRetries(card);card.append(requestStatus);root.replaceChildren(card);
    }
  }
  load();
  window.setInterval(refreshVisible,15000);
  window.setInterval(paintClock,1000);
  document.addEventListener('visibilitychange',refreshVisible);
})();
