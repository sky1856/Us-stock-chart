(function(){
 'use strict';
 var status=document.getElementById('blind-status'),b=document.getElementById('blind-refresh');
 var key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZXR1Zm1oY2ltcXRwd3Zld213Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjEzOTcsImV4cCI6MjExMTQzNzM5N30.pxAOLoIZgfFhNfowz4Y0xgS5HbPJnKsxL-ydoI4ExOQ';
 var messages={
  unavailable:'현재 열린 블라인드 모의투자 회차가 없습니다.',
  waiting:'다음 회차가 시작되기 전입니다. 아직 주문할 수 없습니다.',
  open:'등록된 회차가 있습니다. 게임머니 주문 화면은 아직 연결되지 않았습니다.',
  ended:'이 회차는 종료됐습니다. 다음 회차를 기다려 주세요.'
 };
 async function load(){
  b.disabled=true;status.textContent='회차를 확인하고 있습니다.';
  try{
   var r=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-blind-market',{
    method:'GET',signal:AbortSignal.timeout(8500),credentials:'omit',cache:'no-store',headers:{apikey:key,Authorization:'Bearer '+key}
   });
   var x=await r.json();
   if(!r.ok||!Object.hasOwn(messages,x.status))throw Error('unavailable');
   status.textContent=messages[x.status];
  }catch(_){status.textContent='회차 상태를 불러오지 못했습니다. 다시 확인해 주세요.';}finally{b.disabled=false;}
 }
 b.addEventListener('click',load);
 load();
})();
