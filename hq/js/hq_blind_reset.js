(function(){
'use strict';
const area=document.querySelector('[data-ckq-blind-reset]');
if(!area)return;
const find=s=>area.querySelector('[data-blind-reset-'+s+']');
const open=find('preview'), panel=find('confirm-panel'), run=find('confirm'), cancel=find('cancel'), note=find('status');
const endpoint='https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-blind-reset';
let plan=null,busy=false;
const messages={not_authorized:'관리자 테스트 G 지갑을 연결했던 기기에서만 사용할 수 있습니다.',empty:'블라인드 데이터가 이미 비어 있습니다.',settling:'회차가 진행 중이거나 정산이 남아 있습니다. 정산이 끝난 뒤 다시 시도해 주세요.',shared_round:'다른 기능과 연결된 회차가 있어 초기화하지 않았습니다.',changed:'회차가 변경됐습니다. 지울 범위를 다시 확인해 주세요.',unavailable:'아직 결과를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.'};
const say=t=>{note.textContent=t;};
function clear(){plan=null;panel.hidden=true;open.setAttribute('aria-expanded','false');}
function auth(){
 try{
  if(typeof adminMode!=='function'||!adminMode())return null;
  const k=localStorage.getItem('ckq.game.blind-admin.device.v1'), c=localStorage.getItem('ckq.game.blind-admin.character.v1');
  return /^[0-9a-f]{64}$/.test(k||'')&&/^[0-9a-f-]{36}$/i.test(c||'')?{device_key:k,character_id:c}:null;
 }catch{return null;}
}
async function request(action){
 if(busy)return;
 const p=auth();if(!p){clear();say(messages.not_authorized);return;}
 if(action==='reset'&&!plan)return;
 busy=true;open.disabled=run.disabled=cancel.disabled=true;
 try{
  const r=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(11000),
   headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},
   body:JSON.stringify({...p,action,...(action==='reset'?{token:plan.token,request_id:plan.id}:{})})});
  const a=await r.json();
  if(a.status==='ready'&&action==='preview'&&/^[0-9a-f]{32}$/.test(a.token)&&Number.isSafeInteger(a.rounds)&&Number.isSafeInteger(a.orders)){
   plan={token:a.token,id:crypto.randomUUID()};panel.hidden=false;open.setAttribute('aria-expanded','true');
   say('블라인드 회차 '+a.rounds+'개, 주문 '+a.orders+'건을 지웁니다. 체결·보유·손익 기록도 삭제됩니다. G 잔액은 되돌리지 않습니다.');run.focus();
  }else if(a.status==='reset'){
   clear();say('블라인드 회차 '+a.rounds+'개와 주문 '+a.orders+'건을 초기화했습니다. 기존 G 잔액은 그대로입니다.');open.focus();
  }else if(a.status==='unavailable')say(messages.unavailable);
  else{clear();say(messages[a.status]||messages.unavailable);}
 }catch{say(messages.unavailable);}
 finally{busy=false;open.disabled=run.disabled=cancel.disabled=false;}
}
open.addEventListener('click',()=>{clear();request('preview');});
run.addEventListener('click',()=>request('reset'));
cancel.addEventListener('click',()=>{clear();say('초기화를 취소했습니다.');open.focus();});
})();
