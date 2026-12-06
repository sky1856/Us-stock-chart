(function(){
 'use strict';
 var modal=document.getElementById('admModal'), access=modal?.querySelector('[data-blind-admin-link]');
 var code=access?.querySelector('input'),linkBtn=access?.querySelector('button');
 var note=document.querySelector('[data-blind-admin-note]');
 var idKey='ckq.game.blind-admin.character.v1',devKey='ckq.game.blind-admin.device.v1';
 var apiKey='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZXR1Zm1oY2ltcXRwd3Zld213Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjEzOTcsImV4cCI6MjExMTQzNzM5N30.pxAOLoIZgfFhNfowz4Y0xgS5HbPJnKsxL-ydoI4ExOQ';
 var tasks=Array.from(modal?.querySelectorAll('[data-blind-admin-gold]')||[]);
 var busy=false, receipt=null;
 var guestRoom=document.getElementById('grModal');
 var guestGold=guestRoom?.querySelector('[data-ckq-admin-game-balance]');
 var guestDollars=guestRoom?.querySelector('[data-ckq-legacy-dollar-label]');
 function showGuestAdmin(a){
  if(!guestGold)return;
  var linked=!!a&&guestRoom.classList.contains('open')&&allow()&&token(false)&&get(idKey)===a.character_id;
  guestGold.hidden=!linked;
  guestGold.textContent=linked?'관리자 테스트 게임머니 '+fmt(a.game_cents):'';
  if(guestDollars){
    guestDollars.textContent='관리자 방 지갑 테스트 잔액';
    guestDollars.closest('[data-gr-wallet]')?.classList.toggle('ckq-hidden-legacy',!linked);
  }
 }
 function get(k){try{return localStorage.getItem(k);}catch(_){return null;}}
 function set(k,v){localStorage.setItem(k,v);if(localStorage.getItem(k)!==v)throw Error('storage');}
 function token(create){
  var d=get(devKey);if(/^[a-f0-9]{64}$/.test(d||''))return d;
  if(!create)return null;
  d=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  set(devKey,d);return d;
 }
 function allow(){return typeof adminMode==='function'&&adminMode();}
 function fmt(c){return (c/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G';}
 function say(s){if(note)note.textContent=s;}
 function showLink(on){if(access){access.hidden=!on;access.style.display=on?'':'none';}}
 function paint(a){
   if(!a||!['linked','credited'].includes(a.status)||!Number.isSafeInteger(a.game_cents)||!Number.isSafeInteger(a.remaining_cents)||typeof a.character_id!=='string')return false;
   set(idKey,a.character_id);
   showLink(false);
   say('관리자 테스트 잔액 '+fmt(a.game_cents)+' · 오늘 남은 매수 한도 '+fmt(a.remaining_cents)+(a.status==='credited'?' · 1,000,000 G 지급 완료':''));
   showGuestAdmin(a);
   window.dispatchEvent(new Event('ckq-admin-blind-wallet'));
   return true;
 }
 async function call(data){
   var r=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-blind-admin-link',{
    method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8500),
    headers:{apikey:apiKey,Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},body:JSON.stringify(data)
   });
   if(!r.ok)throw Error('request');return r.json();
 }
 function setBusy(v){busy=v;tasks.forEach(b=>b.disabled=v);if(linkBtn)linkBtn.disabled=v;}
 async function check(){
   if(!allow()){showGuestAdmin(null);showLink(false);return;} if(!token(false)){showGuestAdmin(null);showLink(true);return;} if(busy)return;
   setBusy(true);var dev=token(false);
   try{var a=await call({device_key:dev,code:null});if(!allow()||token(false)!==dev)return;if(!paint(a)){showGuestAdmin(null);showLink(true);say('일회용 연결 코드를 입력해 주세요.');}}
   catch(_){showGuestAdmin(null);say('테스트 지갑을 확인하지 못했어요. 다시 열어 주세요.');}
   finally{setBusy(false);}
 }
 async function topup(){
   if(busy||!allow()||!modal?.classList.contains('open'))return;
   var dev=token(false),id=get(idKey);
   if(!dev||!id){showLink(true);say('먼저 일회용 코드로 지갑을 연결해 주세요.');code?.focus();return;}
   if(!receipt)receipt=crypto.randomUUID();
   setBusy(true);
   try{
    var a=await call({action:'topup',device_key:dev,character_id:id,request_id:receipt});
    if(paint(a)){receipt=null;return;}
    if(a.status==='balance_limit'){receipt=null;return say('테스트 지갑의 최대 잔액을 초과합니다.');}
    say('이 기기의 관리자 테스트 지갑 연결을 다시 확인해 주세요.');
   }catch(_){say('지급 결과를 확인하지 못했어요. 다시 눌러도 같은 요청은 중복 지급되지 않습니다.');}
   finally{setBusy(false);}
 }
 if(guestRoom&&guestGold){
  var checkGuest=function(){if(!guestRoom.classList.contains('open')){showGuestAdmin(null);return;}check();};
  var observer=new MutationObserver(checkGuest);observer.observe(guestRoom,{attributes:true,attributeFilter:['class']});
  observer.observe(document.body,{attributes:true,attributeFilter:['class']});checkGuest();
  window.addEventListener('focus',checkGuest);
 }
 tasks.forEach(b=>b.addEventListener('click',topup));
 if(access){
   access.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||!allow()||!modal.classList.contains('open'))return;
    var c=code.value.trim().toLowerCase();if(!/^[a-f0-9]{40}$/.test(c)){say('일회용 연결 코드를 확인해 주세요.');return;}
    code.value='';setBusy(true);
    try{var a=await call({device_key:token(true),code:c});if(!paint(a))say('사용할 수 없는 코드입니다. 이미 다른 기기에 연결됐거나 만료됐는지 확인해 주세요.');}
    catch(_){say('연결을 확인하지 못했어요. 같은 코드로 다시 시도해 주세요.');}finally{setBusy(false);}
   });
 }
 if(modal){
   var checkAdmin=()=>{if(modal.classList.contains('open'))check();else showLink(false);};
   new MutationObserver(checkAdmin).observe(modal,{attributes:true,attributeFilter:['class']});checkAdmin();
 }
})();
