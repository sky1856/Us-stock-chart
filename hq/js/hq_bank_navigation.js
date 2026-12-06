(function(w){'use strict';
 const modal=document.getElementById('bankModal');
 const body=modal?.querySelector('.hqsheet .hq-body');
 const pane=body?.querySelector('[data-ckq-g-bank]');
 const legacy=body?.querySelector('[data-ckq-old-bank]');
 const primary=legacy?.querySelector('[data-bank]');
 if(!body||!pane||!legacy||!primary)return;
 const action=document.createElement('button');
 action.type='button'; action.className='alt';
 action.setAttribute('data-ckq-bank-g-toggle',''); action.textContent='G 보통예금';
 if(!pane.id)pane.id='ckqBankGoldSavings';
 action.setAttribute('aria-controls',pane.id);
 const unavailable=document.createElement('p');
 unavailable.setAttribute('data-ckq-bank-no-proof',''); unavailable.setAttribute('role','status');
 unavailable.textContent='연결된 G 지갑이 없습니다. 지갑을 연결한 뒤 이용해 주세요.'; pane.after(unavailable);
 function mount(){const services=primary.querySelector('.pb-acts');if(services&&action.parentNode!==services)services.appendChild(action);}
 function select(view){
  if(view!=='gold'&&view!=='legacy'&&view!=='lobby')return;
  const open=view==='gold'; modal.dataset.bankDesk=open?'gold':'legacy'; legacy.open=true;
  action.setAttribute('aria-expanded',String(open));
 }
 action.addEventListener('click',()=>{
  const open=modal.dataset.bankDesk!=='gold'; select(open?'gold':'legacy'); if(!open)return;
  const target=pane.hidden?unavailable:pane; target.setAttribute('tabindex','-1');
  target.focus({preventScroll:true}); target.scrollIntoView({block:'nearest'});
 });
 new MutationObserver(mount).observe(primary,{childList:true,subtree:true});
 w.ckqBankDesk={select:select,reset:()=>select('legacy')}; mount(); select('legacy');
})(window);
