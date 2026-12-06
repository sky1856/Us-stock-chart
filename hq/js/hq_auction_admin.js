(function(){
 'use strict';
 var root=document.querySelector('[data-auction-admin]');if(!root)return;
 var open=root.querySelector('[data-auction-form-open]'), panel=root.querySelector('#ckqAuctionAdminPanel');
 var form=root.querySelector('[data-auction-terms]'), preview=root.querySelector('[data-auction-preview]');
 var status=root.querySelector('[data-auction-admin-status]'), summary=root.querySelector('[data-auction-summary]');
 var publish=root.querySelector('[data-auction-publish]'), code=root.querySelector('#ckqAuctionCode');
 var terms=null,busy=false;
 function admin(){return typeof adminMode==='function'&&adminMode();}
 function msg(s){status.textContent=s;}
 function clear(){terms=null;preview.hidden=true;code.value='';}
 function time(iso){return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(new Date(iso));}
 function number(n){return n.toLocaleString('ko-KR')+' G';}
 open.addEventListener('click',function(){
  if(!admin())return;
  panel.hidden=!panel.hidden;
  open.setAttribute('aria-expanded',String(!panel.hidden));
  if(panel.hidden){clear();msg('');}
 });
 form.addEventListener('input',function(){if(!busy){clear();msg('');}});
 form.addEventListener('submit',function(e){
  e.preventDefault();if(!admin()||busy)return;
  clear();
  var opening=Number(form.elements.opening.value),increment=Number(form.elements.step.value);
  var entered=form.elements.starts.value, starts=entered?Date.parse(entered+':00+09:00'):null;
  if(!Number.isInteger(opening)||!Number.isInteger(increment)||opening<1||opening>100000||increment<1||increment>opening){
   msg('시작가와 인상폭은 1 G 이상 정수로, 인상폭은 시작가 이하로 입력해 주세요.');return;
  }
  if(entered&&(!Number.isFinite(starts)||starts<Date.now()-60000||starts>Date.now()+30*86400000)){
   msg('시작 시간은 지금부터 30일 이내로 입력해 주세요.');return;
  }
  terms={item:form.elements.namedItem('item').value,opening_g:opening,increment_g:increment,starts_at:entered?new Date(starts).toISOString():null};
  summary.textContent='창립자의 황금 회중시계 · 시작가 '+number(opening)+' · 최소 인상폭 '+number(increment)+' · '+(entered?time(terms.starts_at)+' 시작':'공개 즉시 시작')+' · 24시간';
  preview.hidden=false;msg('조건을 확인한 뒤 일회용 코드로 공개해 주세요.');
 });
 publish.addEventListener('click',async function(){
  if(!admin()||!terms||busy)return;
  var key=code.value.trim().toLowerCase();
  if(!/^[a-f0-9]{40}$/.test(key)){msg('관리자 일회용 공개 코드를 확인해 주세요.');return;}
  busy=true;publish.disabled=true;
  try{
   msg('공개 여부를 확인하고 있습니다…');
   var r=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-auction-admin',{
    method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000),
    headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},
    body:JSON.stringify(Object.assign({code:key},terms))
   });
   var a=await r.json();
   if(a.status==='published'&&a.starts_at&&a.ends_at){
    clear();form.reset();
    msg('등록됐습니다. '+time(a.starts_at)+' ~ '+time(a.ends_at)+' (한국시간)');
   }else if(a.status==='not_authorized'){code.value='';msg('사용할 수 없는 코드입니다. 새 코드를 확인해 주세요.');}
   else if(a.status==='already_listed'){clear();msg('이 특별품의 최초 경매가 이미 등록됐습니다.');}
   else if(a.status==='invalid_terms'){clear();msg('등록 조건이 맞지 않습니다. 수정 후 미리보기부터 다시 진행해 주세요.');}
   else throw Error('unavailable');
  }catch(_){msg('공개 결과를 확인하지 못했어요. 같은 코드로 다시 확인해도 중복 등록되지 않습니다.');}
  finally{busy=false;publish.disabled=false;}
 });
})();
