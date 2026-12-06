(function(w){
 'use strict';
 const bank=document.getElementById('bankModal');
 const pane=bank?.querySelector('[data-ckq-g-bank]');
 if(!pane)return;
 const detail=bank.querySelector('[data-ckq-old-bank]');
 const amount=pane.querySelector('input'), info=pane.querySelector('[data-ckq-g-bank-info]'), notice=pane.querySelector('[data-ckq-g-bank-notice]');
 const showRetry=pane.querySelector('[data-g-bank-retry]');
 const buttons=[...pane.querySelectorAll('[data-g-bank-do]')];
 let active=null,busy=false,pending=null,seq=0;
 const pendingKey=actor=>'ckq.game.bank.pending.v1.'+actor;
 function clearPending(){if(pending)try{localStorage.removeItem(pendingKey(pending.actor));}catch(_){}pending=null;}
 const fmt=n=>(n/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G';
 const say=s=>{notice.textContent=s;};
 function scope(){
   try{
     const wallet_scope=typeof adminMode==='function'&&adminMode()?'admin':'guest';
     if(wallet_scope==='guest'&&!w.ckqDeviceWallet?.hasAttendance())return null;
     const character_id=localStorage.getItem(wallet_scope==='admin'?'ckq.game.blind-admin.character.v1':'ckq.game.device-character.v1');
     const device_key=localStorage.getItem(wallet_scope==='admin'?'ckq.game.blind-admin.device.v1':'ckq.game.device-wallet.v1');
     if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(character_id||'')||!/^[a-f0-9]{64}$/.test(device_key||''))return null;
     return {character_id,device_key,wallet_scope};
   }catch(_){return null;}
 }
 function controls(){
   for(const b of buttons)b.disabled=!active||busy||!!pending;
   amount.disabled=!active||busy||!!pending;
   showRetry.hidden=!pending;
   showRetry.disabled=busy;
 }
 async function rpc(owner,payload){
   const response=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-device-bank',{
     method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(9000),
     headers:{'Content-Type':'application/json',apikey:SB_KEY,Authorization:'Bearer '+SB_KEY},
     body:JSON.stringify({...owner,...payload})
   });
   const result=await response.json();
   if(scope()?.character_id!==owner.character_id||scope()?.wallet_scope!==owner.wallet_scope)throw Error('scope');
   if(result.ok===true&&result.character_id===owner.character_id&&result.wallet_scope===owner.wallet_scope&&Number.isSafeInteger(result.game_cents)&&result.game_cents>=0&&Number.isSafeInteger(result.deposited_cents)&&result.deposited_cents>=0)return result;
   if(['insufficient_game_money','insufficient_deposit','request_conflict','invalid_session','balance_limit','deposit_limit'].includes(result.status??result.error))return {...result,error:result.status??result.error};
   throw Error('network');
 }
 function draw(r){
   active=r;
   pane.querySelector('strong').textContent=r.wallet_scope==='admin'?'🏦 관리자 테스트 G 보통예금':'🏦 게임머니(G) 보통예금';
   info.textContent='사용 가능 '+fmt(r.game_cents)+' · 보통예금 '+fmt(r.deposited_cents);
   if(r.wallet_scope==='guest')w.ckqDeviceWallet.showGameBalance(r.game_cents);
   if(detail&&!detail.dataset.gReady){detail.dataset.gReady='1';detail.open=false;}
 }
 async function refresh(){
   if(!bank.classList.contains('open')||busy)return;
   const owner=scope(),since=++seq;
   pane.hidden=!owner;
   if(!owner){active=null;pending=null;if(detail){delete detail.dataset.gReady;detail.open=true;}controls();return;}
   if(active?.character_id!==owner.character_id||active?.wallet_scope!==owner.wallet_scope){active=null;info.textContent='잔액 확인 중';say('');}
   if(pending?.actor!==owner.character_id){
     pending=null;
     try{const prior=JSON.parse(localStorage.getItem(pendingKey(owner.character_id))||'null');if(prior?.actor===owner.character_id&&['deposit','withdraw'].includes(prior.action)&&typeof prior.request_id==='string'&&Number.isSafeInteger(prior.amount_cents)&&prior.amount_cents>0){pending=prior;say('이전 요청의 처리 결과를 확인해 주세요.');}}catch(_){}
   }
   controls();
   try{
     const r=await rpc(owner,{action:'status'});
     if(since===seq&&!busy&&r.ok===true){draw(r);if(!pending&&r.interest_gross_cents>0)say('세후 이자 '+fmt(r.interest_gross_cents-r.interest_tax_cents)+'가 예금에 반영됐습니다.');}
   }catch(_){if(since===seq&&!busy&&!active)info.textContent='잔액을 확인하지 못했습니다. 은행을 다시 열어 주세요.';}
   finally{controls();}
 }
 async function transact(action,retry){
   const owner=scope();
   if(busy||!owner)return;
   if(!retry){
     const raw=amount.value.trim();
     if(!active||pending||!/^\d{1,9}(?:\.\d{1,2})?$/.test(raw)||Number(raw)<=0){say('입출금할 G 금액을 입력해 주세요.');return;}
     pending={actor:owner.character_id,request_id:crypto.randomUUID(),action,amount_cents:Math.round(Number(raw)*100)};
     try{localStorage.setItem(pendingKey(owner.character_id),JSON.stringify(pending));}catch(_){pending=null;say('이 기기에 요청을 저장할 수 없어 이체하지 않았습니다.');return;}
   }
   if(!pending||owner.character_id!==pending.actor)return;
   busy=true;++seq;controls();
   try{
     const {actor,...payload}=pending;
     const r=await rpc(owner,payload);
     if(r.ok===true){
       draw(r);clearPending();amount.value='';
       var accepted=r.accepted_cents??payload.amount_cents;
       say(fmt(accepted)+(payload.action==='deposit'?' 입금 완료':' 출금 완료')+(accepted<payload.amount_cents?' · 예금 한도까지만 입금':''));
     }else{
       clearPending();
       say(({insufficient_game_money:'사용 가능한 게임머니가 부족합니다.',insufficient_deposit:'예금 잔액이 부족합니다.',invalid_session:'G 지갑을 다시 연결해 주세요.',request_conflict:'이 요청을 처리할 수 없습니다.',balance_limit:'보관할 수 있는 금액 한도를 초과했습니다.',deposit_limit:'보통예금 입금 한도 50,000 G에 도달했습니다.'})[r.error]);
     }
   }catch(_){say('처리 결과를 확인하지 못했습니다. 아래 버튼으로 같은 요청을 확인해 주세요.');}
   finally{busy=false;controls();}
 }
 buttons.forEach(b=>b.addEventListener('click',()=>transact(b.dataset.gBankDo,false)));
 showRetry.addEventListener('click',()=>transact(null,true));
 new MutationObserver(refresh).observe(bank,{attributes:true,attributeFilter:['class']});
 w.addEventListener('focus',refresh);
 w.addEventListener('ckq-admin-blind-wallet',refresh);
 refresh();
})(window);