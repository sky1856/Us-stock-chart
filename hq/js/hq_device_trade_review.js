(function(){
 'use strict';
 var shell=document.getElementById('questModal'),root=document.querySelector('[data-ckq-paper-review]');
 if(!shell||!root)return;
 var form=root.querySelector('form'),note=form.querySelector('textarea'),button=form.querySelector('button'),status=root.querySelector('[role=status]');
 var profit=document.querySelector('[data-ckq-paper-profit]');
 var profitStatus=profit.querySelector('[role=status]'),profitBtn=profit.querySelector('button');
 var loaded=null,pending=false,last=0;
 function device(){
  try{
   if(!window.ckqDeviceWallet?.hasAttendance())return null;
   var id=localStorage.getItem('ckq.game.device-character.v1'),key=localStorage.getItem('ckq.game.device-wallet.v1');
   return /^[0-9a-f-]{36}$/i.test(id||'')&&/^[a-f0-9]{64}$/.test(key||'')?{character_id:id,device_key:key}:null;
  }catch(_){return null;}
 }
 async function call(action,details){
  var d=device();if(!d)throw Error('unavailable');
  var r=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-device-review',{
   method:'POST',signal:AbortSignal.timeout(8000),cache:'no-store',credentials:'omit',
   headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},
   body:JSON.stringify(Object.assign({action:action},d,details))
  });
  var ans=await r.json();if(!r.ok||device()?.character_id!==d.character_id)throw Error('unavailable');
  return ans;
 }
 function paint(a){
  loaded=a&&a.status==='ready'&&typeof a.run_id==='string'?a:null;
  if(a?.status==='claimed'){
   form.hidden=true;root.hidden=false;
   status.textContent='오늘의 복기 보상 20 G 지급 완료';
   if(a.applied && Number.isSafeInteger(a.game_cents))window.ckqDeviceWallet.showGameBalance?.(a.game_cents);
  }else if(loaded){root.hidden=false;form.hidden=false;status.textContent='오늘 완료한 G 모의투자 결과로 복기할 수 있어요.';}
  else{form.hidden=true;root.hidden=true;}
 }
 function paintProfit(a){
  if(!a||!['tracking','ready','claimed'].includes(a.status)||!Number.isSafeInteger(a.wins)){
   profit.hidden=true;return;
  }
  profit.hidden=false;profitBtn.hidden=a.status!=='ready';
  profitStatus.textContent=a.status==='claimed'?'오늘의 일일 보너스 20 G 지급 완료':'오늘 '+Math.min(3,a.wins)+' / 3종목 완료';
  if(a.applied&&Number.isSafeInteger(a.game_cents))window.ckqDeviceWallet.showGameBalance?.(a.game_cents);
 }
 profitBtn.addEventListener('click',async function(){
  if(pending||profitBtn.hidden)return;
  pending=true;profitBtn.disabled=true;
  try{paintProfit(await call('profit_claim',{}));}
  catch(_){profitStatus.textContent='지급을 확인하지 못했어요. 다시 눌러도 중복 지급되지 않습니다.';}
  finally{pending=false;profitBtn.disabled=false;}
 });
 async function visit(){
  if(!shell.classList.contains('open')&&shell.getAttribute('aria-hidden')!=='false')return;
  if(!device()){paint(null);paintProfit(null);return;}
  if(pending||Date.now()-last<5000)return;
  last=Date.now();pending=true;
  try{
   var a=await Promise.allSettled([call('status',{}),call('profit_status',{})]);
   paint(a[0].value);paintProfit(a[1].value);
  }finally{pending=false;}
 }
 new MutationObserver(visit).observe(shell,{attributes:true,attributeFilter:['class','aria-hidden']});
 form.addEventListener('submit',async function(e){
  e.preventDefault();if(!loaded||pending)return;
  var review=note.value.trim();
  if(review.replace(/\s/g,'').length<10){status.textContent='다음 매매에 남길 교훈을 10자 이상 적어 주세요.';return;}
  pending=true;button.disabled=true;
  try{
   var a=await call('claim',{run_id:loaded.run_id,review:review});
   if(a.status==='claimed'){note.value='';paint(a);}
   else if(a.status==='invalid_review'){status.textContent='복기 내용은 공백을 빼고 10자 이상 적어 주세요.';}
   else{paint(a);}
  }catch(_){status.textContent='지급을 확인하지 못했어요. 다시 눌러도 중복 지급되지 않습니다.';}
  finally{pending=false;button.disabled=false;}
 });
 visit();
})();
