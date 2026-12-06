(function(){
'use strict';
const API='https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-antique-store', KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZXR1Zm1oY2ltcXRwd3Zld213Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjEzOTcsImV4cCI6MjExMTQzNzM5N30.pxAOLoIZgfFhNfowz4Y0xgS5HbPJnKsxL-ydoI4ExOQ";
const id=s=>document.getElementById(s), notice=id('storeNotice'), reveal=id('storeReveal'), buy=id('storeBuy'), reroll=id('storeReroll'), retry=id('storeRetry'), dialog=id('storeConfirm'), offerBox=id('storeOffer');
const info=Object.freeze({'old-postcard':{p:9000,title:'초대 사옥 기념엽서',icon:'✉'},'brass-compass':{p:24000,title:'황동 나침반',icon:'✥'},'silver-inkwell':{p:65000,title:'은제 잉크병',icon:'✒'}});
const validUUID=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
let offer=null,done=false,busy=false,authenticated=false,pending=null,walletOwner=null,confirmAction=null;
const fmt=n=>(n/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G';
function auth(){
 try{const character_id=localStorage.getItem('ckq.game.device-character.v1'),device_key=localStorage.getItem('ckq.game.device-wallet.v1');if(validUUID(character_id)&&/^[a-f0-9]{64}$/.test(device_key||''))return {character_id,device_key};}catch(_){}return null;
}
function pendingKey(){return 'ckq.game.antique-store.pending.v1:'+walletOwner.character_id;}
function restorePending(){
 try{const x=JSON.parse(localStorage.getItem(pendingKey())||'null');
 if(!x||!['buy','reroll'].includes(x.action)||!validUUID(x.offer_id)||!validUUID(x.request_id)||!Number.isSafeInteger(x.shown_cents)||x.shown_cents<=0)return null;
 if(x.action==='buy'&&Object.hasOwn(info,x.sku)&&x.shown_cents===info[x.sku].p)return x;
 if(x.action==='reroll'&&[2000,3500].includes(x.shown_cents))return x;
 }catch(_){}return null;
}
function setPending(x){try{localStorage.setItem(pendingKey(),JSON.stringify(x));pending=x;return true;}catch(_){return false;}}
function clearPending(){try{localStorage.removeItem(pendingKey());}catch(_){}pending=null;}
function refreshButtons(){
 offerBox.hidden=!offer;
 reveal.hidden=!!offer||done;reveal.disabled=!authenticated||busy||!!pending;
 buy.hidden=!offer||done;buy.disabled=!authenticated||busy||!!pending;
 reroll.hidden=!offer||done||!offer.next_reroll_fee_cents;reroll.disabled=!authenticated||busy||!!pending;
 retry.hidden=!pending;retry.disabled=busy||!authenticated;
}
function refreshGold(n){if(Number.isSafeInteger(n)&&n>=0)id('storeBalance').textContent='내 게임머니 '+fmt(n);}
async function api(body){
 if(auth()?.character_id!==walletOwner?.character_id||auth()?.device_key!==walletOwner?.device_key)throw Error('session');
 const r=await fetch(API,{method:'POST',signal:AbortSignal.timeout(9000),credentials:'omit',cache:'no-store',
 headers:{'Content-Type':'application/json',apikey:KEY,Authorization:'Bearer '+KEY},body:JSON.stringify({...walletOwner,...body})});
 const v=await r.json();if(!r.ok||typeof v?.status!=='string')throw Error('network');
 if(auth()?.character_id!==walletOwner.character_id||auth()?.device_key!==walletOwner.device_key)throw Error('changed');
 return v;
}
function changeOffer(v){
 if(v.status!=='quote'||!Object.hasOwn(info,v.sku)||info[v.sku].p!==v.shown_cents||!validUUID(v.offer_id)||![1,2,3].includes(v.roll)||v.next_reroll_fee_cents!==[2000,3500,null][v.roll-1]||v.odds_bps?.common!==7000||v.odds_bps?.uncommon!==2500||v.odds_bps?.rare!==500 )throw Error('offer');
 offer=v;id('storeIcon').textContent=info[v.sku].icon;id('storeTitle').textContent=info[v.sku].title;
 id('storeRoll').textContent='오늘 '+v.roll+' / 3회';id('storePrice').textContent=fmt(v.shown_cents);
 buy.textContent=fmt(v.shown_cents)+' 구매';
 reroll.textContent=v.next_reroll_fee_cents?'다시 탐색 · '+fmt(v.next_reroll_fee_cents):'';
 refreshGold(v.game_cents);
}
async function loadInventory(){
 const v=await api({action:'inventory'});if(v.status!=='ready'||!Array.isArray(v.owned))throw Error('inventory');
 authenticated=true;refreshGold(v.game_cents);
 const list=id('storeOwned');list.replaceChildren();
 for(const x of v.owned.slice(0,100)){
   if(!Object.hasOwn(info,x.sku)||!validUUID(x.item_id))continue;
   const row=document.createElement('li');
   row.textContent=info[x.sku].title+(x.exhibited?' · 전시 중':x.listed_lot_id?' · 경매 출품 중':' · 보유 중');
   list.append(row);
 }
 if(!list.children.length){const row=document.createElement('li');row.textContent='아직 보유한 일반 골동품이 없습니다.';list.append(row);}
}
const messages={not_sold:'가게 운영 판매를 아직 열지 않았습니다. G는 차감되지 않습니다.',stale_offer:'제안이 바뀌었습니다. 오늘의 제안을 다시 확인해 주세요.',daily_done:'오늘은 이미 한 점을 구매했습니다. 다음 발견은 내일 열립니다.',reroll_limit:'오늘의 탐색은 3회 모두 사용했습니다.',price_changed:'가격이나 진행 상태가 바뀌었습니다. 다시 확인해 주세요.',insufficient:'게임머니가 부족합니다. 차감하지 않았습니다.',request_conflict:'이전 요청 내용과 달라 차감하지 않았습니다.',invalid_input:'요청이 잘못되어 차감하지 않았습니다.'};
function renderError(a){
 notice.textContent=messages[a.status]||'가게를 확인하지 못했습니다.';
 if(a.status==='daily_done'){offer=null;done=true;}
 if(['not_sold','stale_offer','reroll_limit','price_changed'].includes(a.status))offer=null;
}
async function openOffer(){
 if(!authenticated||pending||busy)return;busy=true;refreshButtons();
 try{const v=await api({action:'reveal'});if(v.status==='quote'){changeOffer(v);notice.textContent='구매하거나 다음 탐색을 선택하세요.';}else renderError(v);}
 catch(_){notice.textContent='오늘의 제안을 확인하지 못했습니다.';}
 finally{busy=false;refreshButtons();}
}
async function runPending(){
 if(!pending||busy)return;
 busy=true;refreshButtons();
 try{
   const v=await api(pending);
   if(v.status==='quote'){
     if(pending.action!=='reroll'||v.reroll_fee_cents!==pending.shown_cents)throw Error('receipt');
     changeOffer(v);notice.textContent='같은 요청은 한 번만 처리됩니다. 오늘의 제안을 확인하세요.';clearPending();
   }else if(v.status==='purchased'){
     if(pending.action!=='buy'||v.sku!==pending.sku||!validUUID(v.item_id)||v.charged_cents!==pending.shown_cents)throw Error('receipt');
     offer=null;done=true;refreshGold(v.game_cents);notice.textContent=info[v.sku].title+' 구매 완료 · '+fmt(v.charged_cents);
     clearPending();try{await loadInventory();}catch(_){}
   }else if(Object.hasOwn(messages,v.status)){clearPending();renderError(v);}
   else throw Error('unavailable');
 }catch(_){notice.textContent='결과를 확인하지 못했습니다. 저장된 같은 요청만 다시 보낼 수 있습니다.';}
 finally{busy=false;refreshButtons();}
}
function ask(action){
 if(!offer||busy||pending||done||!authenticated||!dialog.showModal)return;
 const v=offer,amount=action==='buy'?v.shown_cents:v.next_reroll_fee_cents;
 if(!amount)return;
 id('confirmTitle').textContent=action==='buy'?'이 골동품 구매':'같은 확률로 다시 탐색';
 id('confirmBody').textContent=action==='buy'?info[v.sku].title+'을 '+fmt(amount)+'에 구매합니다. 오늘은 이 한 점만 구매할 수 있습니다.':fmt(amount)+'를 쓰면 지금 제안이 사라지고 새 제안을 받습니다.';
 confirmAction=()=>{
   if(offer?.offer_id!==v.offer_id||pending||busy||done)return;
   const next={action,offer_id:v.offer_id,shown_cents:amount,request_id:crypto.randomUUID()};
   if(action==='buy')next.sku=v.sku;
   if(!setPending(next)){notice.textContent='이 기기에 요청을 저장할 수 없어 차감하지 않았습니다.';return;}
   runPending();
 };
 dialog.returnValue='cancel';dialog.showModal();
}
dialog.addEventListener('close',()=>{const fn=confirmAction;confirmAction=null;if(dialog.returnValue==='yes')fn?.();});
reveal.addEventListener('click',openOffer);buy.addEventListener('click',()=>ask('buy'));reroll.addEventListener('click',()=>ask('reroll'));retry.addEventListener('click',runPending);
walletOwner=auth();
if(walletOwner){pending=restorePending();loadInventory().then(()=>{if(pending)notice.textContent='처리를 확인하지 못한 요청이 남아 있습니다.';}).catch(()=>{notice.textContent='G 지갑을 확인하지 못했습니다. 기존 잔액은 바뀌지 않습니다.';}).finally(refreshButtons);}
else{id('storeBalance').textContent='캐릭터 G 지갑 연결 필요';id('storeOwned').replaceChildren();notice.textContent='가상사옥에서 캐릭터 지갑을 연결한 뒤 돌아오세요.';refreshButtons();}
})();