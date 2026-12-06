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
  var pending=null,busy=false;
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
      const msg={accepted:'입찰이 접수됐습니다.',closed:'경매가 마감됐습니다.',bid_too_low:'최고가가 바뀌었습니다. 새 최소 입찰가를 확인해 주세요.',insufficient_game_money:'게임머니가 부족합니다.',request_conflict:'이 입찰 요청이 이미 처리됐습니다.'};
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
        card.append(element('h3','내 낙찰품'));
        for(const item of result.my_awards)if(Number.isSafeInteger(item.paid_cents))card.append(element('p',(item.item_key==='founder-pocketwatch'?'창립자의 황금 회중시계':'골동품')+' · '+g(item.paid_cents)));
      }
      card.append(requestStatus);
      root.replaceChildren(card);
    }catch(_){root.replaceChildren(element('p','경매 일정을 불러오지 못했습니다.'),button('다시 확인',load));}
  }
  load();
})();
