/* Global auto mode is read from the HQ server; no local grant or automatic activation. */
(function(){
 'use strict';
 var key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZXR1Zm1oY2ltcXRwd3Zld213Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjEzOTcsImV4cCI6MjExMTQzNzM5N30.pxAOLoIZgfFhNfowz4Y0xgS5HbPJnKsxL-ydoI4ExOQ';
 var endpoint='https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-blind-auto-control';
 function credential(){
  try{
   var d=localStorage.getItem('ckq.game.blind-admin.device.v1');
   var c=localStorage.getItem('ckq.game.blind-admin.character.v1')?.toLowerCase();
   return /^[a-f0-9]{64}$/.test(d||'')&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(c||'')?{device_key:d,character_id:c}:null;
  }catch(_){return null;}
 }
 async function api(action){
  var auth=credential();if(!auth)return {status:'unavailable'};
  var r=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000),
   headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({...auth,action})});
  if(!r.ok)throw Error('request');return r.json();
 }
 function format(t){
  var date=new Date(t);if(Number.isNaN(date.getTime()))return '';
  return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
 }
 document.querySelectorAll('[data-ckq-blind-auto]').forEach(root=>{
  var note=root.querySelector('[data-blind-auto-status]'),off=root.querySelector('[data-blind-auto-off]');
  if(!note||!off)return;
  var busy=false,refreshAgain=false;
  function paint(r,justOff){
   root.hidden=r.status!=='ready';
   if(root.hidden){off.hidden=true;return;}
   off.hidden=!r.enabled;
   var fallback=['10:30','13:30','15:30','17:30','19:30','21:30'];
   var configured=Array.isArray(r.slots)&&r.slots.length===fallback.length&&
    new Set(r.slots).size===fallback.length&&r.slots.every(t=>typeof t==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t));
   var clock='한국시간 '+(configured?r.slots:fallback).join(' · ');
   if(!r.enabled){
    note.textContent=justOff?'자동 실행 OFF. 이미 예약되거나 시작한 회차는 그대로 진행합니다.':'자동 실행 OFF · '+clock+' · 블라인드 모의주식 실행을 확인하면 켜집니다.';
    return;
   }
   var left=r.remaining===0?'준비된 회차 없음. 데이터가 없으면 실행하지 않습니다.':'준비된 회차 '+r.remaining+'개.';
   var last=({skipped_overlap:'기존 회차와 겹쳐 건너뜀',no_candidate:'준비된 회차가 없어 건너뜀'})[r.last_outcome];
   note.textContent='자동 실행 ON · '+clock+' · '+left+(last&&r.last_planned_at?' 최근 '+format(r.last_planned_at)+' '+last+'.':'');
  }
  async function run(action){
   if(busy){if(action==='status')refreshAgain=true;return;}
   busy=true;off.disabled=true;
   try{paint(await api(action),action==='off');}
   catch(_){if(!root.hidden)note.textContent='자동 실행 상태를 확인하지 못했습니다. 다시 시도해 주세요.';}
   finally{busy=false;off.disabled=false;if(refreshAgain){refreshAgain=false;run('status');}}
  }
  off.addEventListener('click',()=>run('off'));
  window.addEventListener('ckq-blind-auto-change',()=>run('status'));
  window.addEventListener('ckq-admin-blind-wallet',()=>run('status'));
  window.addEventListener('storage',e=>{if(e.key?.startsWith('ckq.game.blind-admin.'))run('status');});
  if(credential())run('status');
 });
})();
