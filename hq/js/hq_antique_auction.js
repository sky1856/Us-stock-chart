(function(){
 'use strict';
 // 🏛️ CKQ-11 — 본편 연결 단계입니다. Dot의 정산 검증(같은 자산 동시 입찰 · 이전 예약금 환불 ·
 // 마감 1회 낙찰 · 중복 요청 · 잔액 부족)이 끝나기 전에는 실제 입찰·구매를 열지 않습니다.
 // 화면·상점 진입 타일·유리 진열장·카탈로그(읽기)만 먼저 연결하고, 검증이 끝나면 이 값만 'open'으로 바꿉니다.
 const BID_GATE = 'settlement_review';
 const bidLocked = () => BID_GATE !== 'open';
 const api='https://ysetufmhcimqtpwvewmw.supabase.co', key='sb_publishable_eQ0nKLJQIjJ2ZKNukvex3A_uMWUDADA';
 const select=s=>document.querySelector(s);
 const status=select('[data-auction-status]'), form=select('[data-bid-form]'), dialog=select('[data-bid-dialog]');
 const confirm=select('[data-confirm-bid]'), input=select('#bidInput'), time=select('[data-time]');
 if(!form){
   const tile=select('[data-antique-teaser]'), shop=select('#shopModal');
   if(!tile||!shop)return;
   const clock=tile.querySelector('[data-antique-clock]');
   const cabinet=select('[data-antique-cabinet]'), company=select('#companyModal');
   if(cabinet&&company){
     const block=cabinet.querySelector('[data-cabinet-state]'), button=cabinet.querySelector('[data-cabinet-toggle]'), image=cabinet.querySelector('img');
     const picker=cabinet.querySelector('[data-cabinet-picked]'), gem=cabinet.querySelector('[data-cabinet-glyph]');
     let item=null, inventory=[], chosen='', cabinetBusy=false;
     const identify=x=>x.kind==='watch'?x.lot_id:x.key;
     function paint(){
       const displayed=inventory.find(x=>x.exhibited);
       item=inventory.find(x=>identify(x)===chosen)||displayed||inventory[0]||null;
       if(item)chosen=identify(item);
       button.hidden=!item;image.hidden=displayed?.kind!=='watch';
       if(gem)gem.textContent=displayed?.kind==='store'?({'old-postcard':'📜','brass-compass':'🧭','silver-inkwell':'✨'})[displayed.key]||'◇':'◇';
       block.textContent=displayed ? displayed.title+' 전시 중 · 매력 +'+displayed.charm :
         item?'소장품 보관 중 · 전시품을 선택하세요.':'아직 전시품이 없습니다.';
       button.textContent=item?.exhibited?'보관함으로 옮기기':'유리관에 전시하기';
       if(picker){
         picker.hidden=inventory.length<2;
         picker.replaceChildren(...inventory.map(x=>{const o=document.createElement('option');o.value=identify(x);o.textContent=x.title;return o;}));
         picker.value=chosen;
       }
     }
     const redraw=async()=>{
       if(cabinetBusy||!company.classList.contains('open'))return;
       cabinetBusy=true;
       try{
         const token=await session();if(!token){inventory=[];return;}
         const out=await Promise.allSettled([call('ckq_game_own_antique',{},token),call('ckq_game_own_store_antique',{},token)]);
         const arr=n=>out[n]?.status==='fulfilled'&&Array.isArray(out[n].value)?out[n].value:[];
         inventory=arr(0).filter(i=>i?.collectible==='founders-watch-001'&&typeof i.lot_id==='string')
           .map(i=>({...i,kind:'watch',title:'황금 회중시계 001',charm:8}))
           .concat(arr(1).filter(i=>i&&typeof i.key==='string'&&typeof i.title==='string'&&Number.isSafeInteger(i.charm)).map(i=>({...i,kind:'store'})));
       }catch(_){inventory=[];}finally{paint();cabinetBusy=false;}
     };
     if(picker)picker.addEventListener('change',()=>{chosen=picker.value;paint();});
     button.addEventListener('click',async()=>{
       if(!item||cabinetBusy)return;
       cabinetBusy=true;button.disabled=true;
       try{
         const token=await session();if(!token)throw Error('no_session');
         const action=item.kind==='watch'?'ckq_game_exhibit_antique':'ckq_game_exhibit_store_antique';
         const payload=item.kind==='watch'?{p_lot:item.lot_id,p_exhibit:!item.exhibited}:{p_key:item.key,p_show:!item.exhibited};
         if(await call(action,payload,token)!==true)throw Error('not_saved');
       }catch(_){block.textContent='전시 상태를 변경하지 못했어요.';return;}
       finally{cabinetBusy=false;button.disabled=false;}
       redraw();
     });
     new MutationObserver(redraw).observe(company,{attributes:true,attributeFilter:['class']});
     redraw();
   }

   let latest=0, requestInFlight=false, target=0;
   const update=()=>{
     const secs=Math.max(0,Math.ceil((target-Date.now())/1000));
     if(target&&secs)clock.textContent='마감까지 '+Math.floor(secs/3600)+'시간 '+('0'+Math.floor(secs%3600/60)).slice(-2)+'분';
     else if(target)clock.textContent='마감 확인 중';
   };
   const fetchTeaser=async()=>{
     if(!shop.classList.contains('open')||requestInFlight||Date.now()-latest<50000)return;
     requestInFlight=true;latest=Date.now();
     try{
       const rows=await call('ckq_game_read_antique',{}), x=Array.isArray(rows)&&rows[0];
       if(!x)return;
       if(x.status==='open'&&Number.isFinite(Date.parse(x.closes_at))&&Number.isFinite(Date.parse(x.server_now))){
         target=Date.now()+Date.parse(x.closes_at)-Date.parse(x.server_now);update();
       }else{target=0;clock.textContent=x.status==='scheduled'?'입찰 시작 전':x.status==='unsold'?'유찰':x.status==='awarded'?'낙찰 완료':'마감 확인 중';}
     }catch(_){}finally{requestInFlight=false;}
   };
   new MutationObserver(()=>{fetchTeaser();}).observe(shop,{attributes:true,attributeFilter:['class']});
   setInterval(()=>{if(shop.classList.contains('open')){update();fetchTeaser();}},15000);
   return;
 }
 const labels={scheduled:'시작 전',open:'입찰 중',settlement_pending:'낙찰 확인 중',awarded:'낙찰 완료',unsold:'유찰'};
 const safe=/^[a-f0-9-]{36}$/i;
 const money=x=>new Intl.NumberFormat('ko-KR',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(x/100);
 let lot=null, offer=null, pending=null, offset=0, busy=false;
 async function call(fn, body, token){
   const r=await fetch(api+'/rest/v1/rpc/'+fn,{method:'POST',cache:'no-store',credentials:'omit',
     headers:{apikey:key,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
     signal:AbortSignal.timeout(10000),body:JSON.stringify(body)});
   if(!r.ok){let code='';try{code=(await r.json()).message||'';}catch(_){}throw Error(code||'unavailable');}
   return r.json();
 }
 async function session(){
   // Set by trusted game-session integration only; never use a local nickname or public key to bid.
   if(typeof window.ckqGameAuctionSession!=='function')return null;
   try{const s=await window.ckqGameAuctionSession();return typeof s==='string'&&/^[\w-]+\.[\w-]+\.[\w-]+$/.test(s)?s:null;}catch(_){return null;}
 }
 function tick(){
   if(!lot||!['scheduled','open'].includes(lot.status)){time.textContent='—';return;}
   const until=Date.parse(lot.status==='scheduled'?lot.starts_at:lot.closes_at);
   let secs=Math.max(0,Math.ceil((until-Date.now()-offset)/1000));
   time.textContent=secs?Math.floor(secs/3600)+'시간 '+('0'+Math.floor(secs%3600/60)).slice(-2)+'분 '+('0'+secs%60).slice(-2)+'초':'시간 종료';
   if(!secs)form.hidden=true;
 }
 async function refresh(){
   if(busy)return;
   busy=true;
   try{
     const rows=await call('ckq_game_read_antique',{});
     const r=Array.isArray(rows)&&rows[0];
     if(!r||r.collectible!=='founders-watch-001'||!safe.test(r.lot_id)||!Object.hasOwn(labels,r.status)||
       !Number.isSafeInteger(r.min_game_cents)||r.min_game_cents<=0||!Number.isFinite(Date.parse(r.server_now)))throw Error('unavailable');
     lot=r;offset=Date.parse(r.server_now)-Date.now();
     select('[data-state]').textContent=labels[r.status];
     select('[data-high]').textContent=Number.isSafeInteger(r.top_game_cents)?money(r.top_game_cents):'첫 입찰 전';
     select('[data-min]').textContent=money(r.min_game_cents);
     input.min=String(r.min_game_cents/100); if(!input.value)input.value=input.min;
     form.hidden=r.status!=='open'||bidLocked()||!(await session());
     status.textContent=bidLocked()
       ?(r.status==='open'?'정산 검증 전이라 입찰이 잠겨 있어요. 최고가와 남은 시간만 보여 드립니다.':'')
       :r.status==='open'&&form.hidden?'게임 지갑 연결이 완료된 참가자만 입찰할 수 있어요.':'';
     tick();
   }catch(_){
     form.hidden=true;lot=null;tick();
     select('[data-state]').textContent='입찰 준비 중';status.textContent='첫 경매는 아직 열리지 않았어요. 미리보기만 할 수 있습니다.';
   }finally{busy=false;}
 }
 form.addEventListener('submit',function(e){
   e.preventDefault();
   if(bidLocked()||!lot||lot.status!=='open'||!form.reportValidity())return;
   const amount=Math.round(Number(input.value)*100);
   if(!Number.isSafeInteger(amount)||amount<lot.min_game_cents||amount>1000000000000)return;
   offer={lot:lot.lot_id,amount};
   if(!pending||pending.lot!==offer.lot||pending.amount!==offer.amount)pending={...offer,id:crypto.randomUUID()};
   select('[data-confirm-text]').textContent=money(amount)+'의 게임머니로 입찰하시겠어요? 최고가가 바뀌면 입찰금이 돌아옵니다.';
   dialog.showModal();
 });
 select('[data-cancel-bid]').addEventListener('click',()=>dialog.close());
 confirm.addEventListener('click',async function(){
   if(bidLocked()||!offer||!pending||confirm.disabled)return;
   confirm.disabled=true;
   const token=await session();
   if(!token){confirm.disabled=false;dialog.close();status.textContent='게임 지갑을 연결한 뒤 다시 확인해 주세요.';return;}
   try{
     await call('ckq_game_place_antique_bid',{p_lot:offer.lot,p_request:pending.id,p_amount:offer.amount},token);
     dialog.close();pending=null;offer=null;input.value='';await refresh();status.textContent='입찰이 등록됐어요.';
   }catch(err){
     dialog.close();await refresh();
     status.textContent=err.message==='insufficient_game_cash'?'입찰에 필요한 게임머니가 부족해요.':
       err.message==='below_minimum'||err.message==='auction_closed'?'경매 상태가 바뀌었어요. 금액과 시간을 다시 확인해 주세요.':
       '입찰이 등록됐는지 확인하지 못했어요. 같은 금액으로 다시 확인해 주세요.';
   }finally{confirm.disabled=false;}
 });
 const storeStatus=select('[data-store-status]'), reveal=select('[data-store-reveal]'), itemCard=select('[data-store-item]');
 const storeDialog=select('[data-store-dialog]'), buyConfirm=select('[data-store-confirm]');
 const icons={'old-postcard':'📜','brass-compass':'🧭','silver-inkwell':'✨'};
 const rarity={common:'일반',uncommon:'고급',rare:'희귀'};
 let dailyItem=null, purchase=null, storeBusy=false;
 async function updateStore(makeReveal){
   if(storeBusy||!storeStatus)return;
   storeBusy=true;reveal.disabled=true;
   try{
     const token=await session();
     if(!token){storeStatus.textContent='게임 지갑을 연결한 뒤 이용할 수 있어요.';return;}
     const value=await call('ckq_game_antique_store',{p_reveal:!!makeReveal},token);
     if(!value||!Number.isInteger(value.rare_bps)||!Number.isInteger(value.charm))throw Error('unavailable');
     select('[data-store-odds]').textContent='매력 '+value.charm+' · 오늘 희귀품 확률 '+(value.rare_bps/100).toFixed(1)+'%';
     dailyItem=value.offer||null;
     reveal.hidden=!!dailyItem;itemCard.hidden=!dailyItem;
     storeStatus.textContent='';
     if(!dailyItem)return;
     if(!Object.hasOwn(icons,dailyItem.key)||!safe.test(dailyItem.id)||!Number.isSafeInteger(dailyItem.game_cents))throw Error('unavailable');
     select('[data-store-icon]').textContent=icons[dailyItem.key];
     select('[data-store-title]').textContent=dailyItem.title+' · '+(rarity[dailyItem.rarity]||'');
     select('[data-store-effect]').textContent='전시 매력 +'+dailyItem.charm+' · '+money(dailyItem.game_cents)+' 게임머니';
     const b=select('[data-store-buy]');b.disabled=!!dailyItem.owned||bidLocked();
     b.textContent=dailyItem.owned?'보유 중':bidLocked()?'정산 검증 뒤 구매 가능':'구매 금액 확인';
   }catch(err){
     reveal.hidden=true;itemCard.hidden=true;
     storeStatus.textContent=err.message==='charm_not_verified'?'게임의 매력 점수를 아직 확인할 수 없어요.':'오늘 가게를 불러오지 못했어요.';
   }finally{storeBusy=false;reveal.disabled=false;}
 }
 if(reveal){
   reveal.addEventListener('click',()=>updateStore(true));
   select('[data-store-buy]').addEventListener('click',()=>{
     if(bidLocked()||!dailyItem||dailyItem.owned)return;
     purchase={id:dailyItem.id,price:dailyItem.game_cents};
     select('[data-store-confirm-text]').textContent=dailyItem.title+'을(를) '+money(purchase.price)+' 게임머니에 구매하시겠어요?';
     storeDialog.showModal();
   });
   select('[data-store-cancel]').addEventListener('click',()=>storeDialog.close());
   buyConfirm.addEventListener('click',async()=>{
     if(bidLocked()||!purchase||buyConfirm.disabled)return;
     buyConfirm.disabled=true;
     try{
       const token=await session();if(!token)throw Error('no_session');
       await call('ckq_game_buy_store_antique',{p_offer:purchase.id,p_price:purchase.price},token);
       storeDialog.close();purchase=null;await updateStore(false);storeStatus.textContent='구매한 전시품을 내 회사 유리관에 전시할 수 있어요.';
     }catch(e){storeDialog.close();storeStatus.textContent=e.message==='insufficient_game_cash'?'게임머니가 부족해요.':'구매 상태를 확인하지 못했어요.';}
     finally{buyConfirm.disabled=false;}
   });
   updateStore(false);
 }
 refresh();setInterval(tick,1000);setInterval(refresh,15000);
})();
