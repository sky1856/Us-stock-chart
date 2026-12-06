/* Admin launcher only: private price snapshots and launch policy stay on the server. */
(function(){
 'use strict';
 var key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZXR1Zm1oY2ltcXRwd3Zld213Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjEzOTcsImV4cCI6MjExMTQzNzM5N30.pxAOLoIZgfFhNfowz4Y0xgS5HbPJnKsxL-ydoI4ExOQ';
 var endpoint='https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-blind-round-control';
 function credential(){
  try{
   var d=localStorage.getItem('ckq.game.blind-admin.device.v1');
   var c=localStorage.getItem('ckq.game.blind-admin.character.v1')?.toLowerCase();
   return /^[a-f0-9]{64}$/.test(d||'')&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(c||'')?{device_key:d,character_id:c}:null;
  }catch(_){return null;}
 }
 async function api(action,extra){
  var auth=credential();if(!auth)return {status:'unavailable'};
  var res=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000),
   headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({...auth,action,...extra})});
  if(!res.ok)throw Error('request');
  return res.json();
 }
 function times(value){
  if(!value)return '';
  var d=new Date(value);if(Number.isNaN(d.getTime()))return '';
  return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(d);
 }
 document.querySelectorAll('[data-ckq-blind-launch]').forEach(root=>{
  var preview=root.querySelector('[data-blind-launch-preview]');
  var panel=root.querySelector('[data-blind-launch-confirm-panel]');
  var confirm=root.querySelector('[data-blind-launch-confirm]');
  var cancel=root.querySelector('[data-blind-launch-cancel]');
  var note=root.querySelector('[data-blind-launch-status]');
  if(!preview||!panel||!confirm||!cancel||!note)return;
  var draft=null,busy=false;
  function paint(r,explain){
   root.hidden=r.status==='unavailable';
   if(root.hidden){draft=null;panel.hidden=true;return;}
   if(r.status==='ready'){
    draft=explain?{candidate_id:r.candidate_id,revision:r.revision,confirmation:r.confirmation}:null;
    panel.hidden=!draft;
    note.textContent=draft?'확인하면 1분 뒤 A–J 10종목이 '+([600,1200].includes(r.duration_seconds)?r.duration_seconds/60:20)+'분간 열립니다. 게임머니(G) 전용입니다. 첫 회차를 예약하면서 자동모드가 켜집니다 (한국시간 10:30·13:30·15:30·17:30·19:30·21:30).':'실행할 회차 데이터가 준비됐습니다.';
    return;
   }
   draft=null;panel.hidden=true;
   var msg={
    no_candidate:'아직 준비된 회차 데이터가 없습니다.',
    active:'진행 중이거나 예정된 회차가 있어 새로 열 수 없습니다.',
    launched:'블라인드 회차를 예약했습니다. 약 1분 뒤 시작합니다.',
    already_launched:'이미 해당 회차를 열었습니다. 중복 실행하지 않았습니다.',
    already_consumed:'이미 사용한 데이터는 다시 열 수 없습니다.',
    candidate_changed:'준비된 회차가 바뀌었습니다. 다시 확인해 주세요.',
    preview_expired:'확인 시간이 지났습니다. 다시 확인해 주세요.'
   };
   note.textContent=(msg[r.status]??'회차 상태를 확인할 수 없습니다.')+
     (r.starts_at&&r.ends_at?' 한국시간 '+times(r.starts_at)+' ~ '+times(r.ends_at):'');
  }
  async function run(action,explain){
   if(busy||(action==='launch'&&!draft))return;
   busy=true;preview.disabled=confirm.disabled=cancel.disabled=true;
   try{var r=await api(action,action==='launch'?draft:null);paint(r,explain);if(action==='launch'&&['launched','already_launched'].includes(r.status))window.dispatchEvent(new Event('ckq-blind-auto-change'));}
   catch(_){if(!root.hidden)note.textContent=action==='launch'?'실행 결과를 확인하지 못했습니다. 다시 확인해도 같은 회차는 중복 실행되지 않습니다.':'상태를 불러오지 못했습니다. 다시 확인해 주세요.';}
   finally{busy=false;preview.disabled=confirm.disabled=cancel.disabled=false;if(action==='preview'&&explain&&draft)confirm.focus();}
  }
  preview.addEventListener('click',()=>run('preview',true));
  confirm.addEventListener('click',()=>run('launch',true));
  cancel.addEventListener('click',()=>{draft=null;panel.hidden=true;note.textContent='실행하지 않았습니다.';preview.focus();});
  window.addEventListener('ckq-admin-blind-wallet',()=>run('preview',false));
  window.addEventListener('storage',e=>{if(e.key?.startsWith('ckq.game.blind-admin.'))run('preview',false);});
  if(credential())run('preview',false);
 });
})();
