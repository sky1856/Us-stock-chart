(function () {
  'use strict';
  var root=document.querySelector('[data-ckq-auction-catalog]');
  if(!root)return;
  var anon="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZXR1Zm1oY2ltcXRwd3Zld213Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjEzOTcsImV4cCI6MjExMTQzNzM5N30.pxAOLoIZgfFhNfowz4Y0xgS5HbPJnKsxL-ydoI4ExOQ";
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
  var pending=null,busy=false,listPending=null,listBusy=false;
  function itemName(key){return key==='founder-pocketwatch'?'창립자의 황금 회중시계':'일반 골동품';}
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
          if(listPending&&listPending.item_id!==item.item_id){requestStatus.textContent='이전 출품 결과부터 확인해 주세요.';return;}
          var a=Number(opening.value),b=Number(step.value);
          if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||a>100000||b<1||b>a){requestStatus.textContent='인상폭은 시작가 이하의 양의 정수로 입력해 주세요.';return;}
          if(!listPending){
            if(!window.confirm(name+'을 시작가 '+g(a*100)+'로 24시간 경매에 올릴까요?'))return;
            listPending=Object.assign({},body,{action:'list_owned',item_id:item.item_id,request_id:crypto.randomUUID(),opening_cents:a*100,step_cents:b*100});
          }
          listBusy=true;submit.disabled=true;
          try {
            var result=await api(listPending);
            var msgs={listed:'경매에 등록됐습니다.',not_owned:'보유권을 확인하지 못했습니다.',exhibited:'진열장에서 내린 뒤 출품할 수 있습니다.',already_listed:'이미 경매에 등록된 물건입니다.',invalid_input:'가격을 다시 확인해 주세요.',request_conflict:'기존 등록 요청을 다시 확인해 주세요.'};
            if(!Object.hasOwn(msgs,result.status))throw Error('unavailable');
            listPending=null;requestStatus.textContent=msgs[result.status];await load();
          }catch(_){requestStatus.textContent='등록 결과를 확인하지 못했습니다. 같은 버튼으로 다시 확인해 주세요.';}
          finally{listBusy=false;submit.disabled=false;}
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
    var amount=lot.minimum_cents;
    // Before any new request, retry the exact same bid if its earlier response was lost.
    if(busy)return;
    var carry=pending&&pending.lot_id===lot.lot_id;
    if(pending&&!carry){requestStatus.textContent='이전 입찰 결과부터 확인해 주세요.';return;}
    if(!carry&&!window.confirm(title+'에 '+g(amount)+'를 입찰할까요? 더 높은 입찰이 들어오면 게임머니를 돌려받습니다.'))return;
    if(!carry)pending={...body,action:'bid',lot_id:lot.lot_id,request_id:crypto.randomUUID(),amount_cents:amount};
    busy=true;
    try{
      var result=await api(pending);
      const msg={accepted:'입찰이 접수됐습니다.',closed:'경매가 마감됐습니다.',bid_too_low:'최고가가 바뀌었습니다. 새 최소 입찰가를 확인해 주세요.',insufficient_game_money:'게임머니가 부족합니다.',request_conflict:'이 입찰 요청이 이미 처리됐습니다.',self_bid:'내가 등록한 골동품에는 입찰할 수 없습니다.'};
      if(!Object.hasOwn(msg,result.status))throw Error('unavailable');
      pending=null;requestStatus.textContent=msg[result.status];
      await load();
    }catch(_){
      requestStatus.textContent='입찰 결과를 확인하지 못했습니다. 같은 버튼으로 다시 확인해 주세요.';
    }finally{busy=false;}
  }
  async function load(){
    try{
      var result=await api(body);
      if(result.status!=='catalog'||!Array.isArray(result.lots))throw Error('unavailable');
      var card=document.createDocumentFragment(), owned=Number.isSafeInteger(result.game_cents)&&result.game_cents>=0;
      if(owned)card.append(element('p','내 게임머니 '+g(result.game_cents)));
      if(result.lots.length===0)card.append(element('p','현재 진행 중이거나 예정된 경매가 없습니다.'));
      for(const lot of result.lots){
        if(!Number.isSafeInteger(lot.minimum_cents)||lot.minimum_cents<1||!Number.isFinite(Date.parse(lot.starts_at))||!Number.isFinite(Date.parse(lot.ends_at)))continue;
        const title=lot.item_key==='founder-pocketwatch'?'창립자의 황금 회중시계':'골동품 경매';
        var box=element('article','');
        box.append(element('p',title+' · '+(lot.state==='scheduled'?'예정':'진행 중')+(lot.leading?' · 현재 내 입찰이 최고가':'')+' · 최소 '+g(lot.minimum_cents)+' · '+date(lot.starts_at)+' ~ '+date(lot.ends_at)+' (한국시간)'));
        if(owned&&lot.state==='open'&&!lot.leading&&typeof lot.lot_id==='string')box.append(button(g(lot.minimum_cents)+' 입찰',()=>bid(lot,title)));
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
      card.append(requestStatus);
      root.replaceChildren(card);
    }catch(_){root.replaceChildren(element('p','경매 일정을 불러오지 못했습니다.'),button('다시 확인',load));}
  }
  load();
})();
