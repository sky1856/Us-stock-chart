(function(w){'use strict';
 var registry=Object.freeze({g_1:5500,g_2:7200,fashion_tux:54000}),state=null,inflight=null,busy=false,attempt=0,serial=0;
 function active(){return !!w.ckqDeviceWallet?.hasAttendance();}
 function id(){return active()?localStorage.getItem('ckq.game.device-character.v1'):null;}
 function supports(k,sku){return Object.hasOwn(registry,sku)&&((k==='guest'&&sku!=='fashion_tux')||(k==='fashion'&&sku==='fashion_tux'));}
 function ready(){return !!state&&state.character_id===id();}
 function has(k,sku){return ready()&&supports(k,sku)&&state.owned.includes(sku);}
 function fmt(cents){return (cents/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G';}
 function refresh(){
  try{paintShop();}catch(_){}try{paintCk5Shop();}catch(_){}try{ck5ItemRefresh();}catch(_){}
 }
 async function rpc(action,sku){
  var actor=id();if(!actor)throw Error('unavailable');
  var key=localStorage.getItem('ckq.game.device-wallet.v1');if(!/^[a-f0-9]{64}$/.test(key||''))throw Error('unavailable');
  var res=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-device-shop',{method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8500),headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:action,device_key:key,character_id:actor,catalog_version:2,sku:sku,shown_cents:registry[sku]})});
  if(!res.ok)throw Error('unavailable');
  var v=await res.json();
  if(id()!==actor||v.character_id!==actor||!Number.isSafeInteger(v.game_cents)||v.game_cents<0||!Array.isArray(v.owned)||v.owned.some(function(x){return !Object.hasOwn(registry,x);}))throw Error('unavailable');
  if(!['ready','owned','insufficient','purchased'].includes(v.status))throw Error('unavailable');
  return v;
 }
 function load(){if(!active()||inflight||busy||Date.now()-attempt<15000)return;
   attempt=Date.now();var before=serial;
   inflight=rpc('list').then(function(v){if(!busy&&before===serial){state=v;refresh();}}).catch(function(){}).finally(function(){inflight=null;});
 }
 function gate(k,sku){return !supports(k,sku)?'G 지갑 미연결 상품':!ready()?'G 지갑 확인 중':'';}
 function buy(k,it,confirmed){
   if(busy)return;var block=gate(k,it.k);if(block){hqToast(block,'warn');load();return;}
   var p=registry[it.k];if(has(k,it.k))return;
   if(!confirmed){ckConfirm('🛍️ <b>'+esc(it.nm)+'</b> · '+fmt(p)+'에 구매하시겠습니까?',function(){buy(k,it,true);},{ok:'구매'});return;}
   busy=true;serial++;
   rpc('buy',it.k).then(function(v){
     state=v;
     if(w.ckqDeviceWallet.showGameBalance)w.ckqDeviceWallet.showGameBalance(v.game_cents);
     else{var el=document.querySelector('[data-ckq-device-game-balance]');if(el)el.textContent='게임머니 '+fmt(v.game_cents);}
     refresh();
     hqToast(v.status==='insufficient'?'게임머니가 부족합니다.':v.status==='owned'?'이미 보유 중입니다.':it.nm+' 구매 완료 · '+fmt(p),v.status==='insufficient'?'warn':'ok');
   }).catch(function(){hqToast('구매 결과를 확인하지 못했어요. 다시 눌러도 중복 결제되지 않습니다.','warn');}).finally(function(){busy=false;});
 }
 w.ckqGShop={active:active,supports:supports,ready:ready,has:has,fmt:fmt,gate:gate,load:load,buy:buy,balance:function(){return ready()?state.game_cents:0;},price:function(k,sku){return supports(k,sku)?registry[sku]:null;}};
})(window);
