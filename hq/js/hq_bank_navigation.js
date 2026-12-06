(function(w){'use strict';
 const legacy=document.querySelector('#bankModal .hq-body [data-ckq-old-bank]');
 if(!legacy)return;
 const modal=legacy.closest('#bankModal');
 function show(){modal.dataset.bankDesk='legacy';legacy.open=true;}
 w.ckqBankDesk={select:show,reset:show};
 show();
})(window);
