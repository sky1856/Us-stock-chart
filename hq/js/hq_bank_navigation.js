(function(w){'use strict';
 const modal=document.getElementById('bankModal');
 const sheet=modal?.querySelector('.hqsheet');
 const body=sheet?.querySelector('.hq-body');
 const pane=body?.querySelector('[data-ckq-g-bank]');
 const legacy=body?.querySelector('[data-ckq-old-bank]');
 if(!body||!pane||!legacy)return;
 const nav=document.createElement('section');
 nav.setAttribute('data-ckq-bank-desk','');
 nav.innerHTML='<h2>은행 창구</h2><p>이용할 창구를 선택해 주세요.</p><div class="ckq-bank-choices"><button type="button" data-ckq-bank-to="gold"><b>게임머니(G) 보통예금</b><span>새 G 지갑 · 입금과 출금</span></button><button type="button" data-ckq-bank-to="legacy"><b>기존 은행 기록과 기능</b><span>기존 달러($) · G 지갑과 별도</span></button><button type="button" data-pb-open="1"><b>VIP 상담실</b><span>김서연 수석 PB</span></button></div>';
 body.insertBefore(nav,pane);
 const unavailable=document.createElement('p');
 unavailable.setAttribute('data-ckq-bank-no-proof',''); unavailable.setAttribute('role','status');
 unavailable.textContent='연결된 G 지갑이 없습니다. 지갑을 연결한 뒤 이용해 주세요.'; pane.after(unavailable);
 const selectors=[...nav.querySelectorAll('[data-ckq-bank-to]')];
 function select(view){
  if(!['lobby','gold','legacy'].includes(view))return;
  modal.dataset.bankDesk=view;
  if(view==='legacy')legacy.open=true;
  for(const btn of selectors)btn.setAttribute('aria-pressed',String(btn.dataset.ckqBankTo===view));
 }
 for(const btn of selectors)btn.addEventListener('click',()=>{
  select(btn.dataset.ckqBankTo);
  const selected=btn.dataset.ckqBankTo==='gold'?(pane.hidden?unavailable:pane):legacy;
  selected.setAttribute('tabindex','-1'); try{selected.focus({preventScroll:true});}catch(_){}
  selected.scrollIntoView?.({block:'nearest'});
 });
 w.ckqBankDesk={select:select,reset:()=>select('lobby')}; select('lobby');
})(window);
