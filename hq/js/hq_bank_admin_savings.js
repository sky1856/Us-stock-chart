/* Bind the existing ordinary savings controls only for the verified owner's G wallet. */
(function(w){
'use strict';
const bank=document.getElementById('bankModal');if(!bank)return;
const acts=['dep','wd','depAll','wdAll'],cache=new WeakMap();
let active=null,pending=null,busy=false,ver=0,requesting=false;
const key=actor=>'ckq.game.bank.pending.v1.'+actor;
const labels={insufficient_game_money:'사용 가능한 G가 부족합니다.',insufficient_deposit:'G 예금 잔액이 부족합니다.',invalid_session:'관리자 G 지갑을 다시 연결해 주세요.',request_conflict:'요청이 일치하지 않습니다.',balance_limit:'G 지갑 한도를 초과합니다.',deposit_limit:'보통예금 한도 50,000 G에 도달했습니다.'};
const fmt=n=>(n/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G';
const admin=()=>typeof adminMode==='function'&&adminMode();
function owner(){
 try{
  if(!admin())return null;
  const character_id=localStorage.getItem('ckq.game.blind-admin.character.v1'),device_key=localStorage.getItem('ckq.game.blind-admin.device.v1');
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(character_id||'')&&/^[a-f0-9]{64}$/.test(device_key||'')?
   {character_id,device_key,wallet_scope:'admin'}:null;
 }catch{return null;}
}
function tell(t,kind){if(typeof hqToast==='function')hqToast(t,kind);}
function ui(){
 const p=bank.querySelector('[data-bank-in=dep]')?.closest('.bank-op');if(!p)return;
 const em=p.querySelector('.bo-h em'),input=p.querySelector('[data-bank-in=dep]');if(!em||!input)return;
 if(!cache.has(p))cache.set(p,{text:em.textContent,ph:input.placeholder,aria:input.getAttribute('aria-label'),step:input.step,mode:input.inputMode});
 const old=cache.get(p);
 if(!admin()){
  if(em.textContent!==old.text)em.textContent=old.text;
  if(input.placeholder!==old.ph)input.placeholder=old.ph;
  if(input.getAttribute('aria-label')!==old.aria)input.setAttribute('aria-label',old.aria);
  if(input.step!==old.step)input.step=old.step;
  if(input.inputMode!==old.mode)input.inputMode=old.mode;
  return;
 }
 const who=owner(),r=active?.character_id===who?.character_id?active:null;
 const hint=r?'사용 가능 '+fmt(r.game_cents)+' · 보통예금 '+fmt(r.deposited_cents)+' · 일 0.02% (세전)':who?'G 잔액 확인 중 · 일 0.02% (세전)':'관리자 G 지갑 연결 필요';
 if(em.textContent!==hint)em.textContent=hint;
 if(input.placeholder!=='금액 (G)')input.placeholder='금액 (G)';
 if(input.getAttribute('aria-label')!=='예금 금액 (G)')input.setAttribute('aria-label','예금 금액 (G)');
 if(input.step!=='0.01')input.step='0.01';if(input.inputMode!=='decimal')input.inputMode='decimal';
}
async function rpc(who,body){
 const res=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-device-bank',{
  method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(9000),
  headers:{'Content-Type':'application/json',apikey:SB_KEY,Authorization:'Bearer '+SB_KEY},
  body:JSON.stringify({...who,...body})
 });
 const x=await res.json(),live=owner();
 if(live?.character_id!==who.character_id||live?.device_key!==who.device_key)throw Error('scope');
 if(x.ok===true&&x.character_id===who.character_id&&x.wallet_scope==='admin'&&Number.isSafeInteger(x.game_cents)&&x.game_cents>=0&&Number.isSafeInteger(x.deposited_cents)&&x.deposited_cents>=0)return x;
 const code=x.status??x.error;if(Object.hasOwn(labels,code))return {error:code};
 throw Error('service');
}
function readPending(who){
 if(pending?.actor===who.character_id)return pending;
 pending=null;
 try{const row=JSON.parse(localStorage.getItem(key(who.character_id))||'null');
  if(row?.actor===who.character_id&&['deposit','withdraw'].includes(row.action)&&typeof row.request_id==='string'&&Number.isSafeInteger(row.amount_cents)&&row.amount_cents>0)pending=row;
 }catch{}
 return pending;
}
async function refresh(){
 if(!bank.classList.contains('open'))return;
 ui();const who=owner();if(!who||busy||requesting)return;
 if(active?.character_id!==who.character_id)active=null;
 readPending(who);
 const n=++ver;requesting=true;
 try{const x=await rpc(who,{action:'status'});if(n===ver&&!busy&&x.ok)active=x;}
 catch{}finally{requesting=false;ui();}
}
async function transact(act,input){
 if(busy)return;
 const who=owner();if(!who){tell('관리자 G 지갑을 연결한 기기에서 이용해 주세요.','warn');return;}
 if(!active||active.character_id!==who.character_id){await refresh();if(!active||active.character_id!==who.character_id){tell('G 지갑 잔액을 확인하지 못했습니다. 다시 시도해 주세요.','warn');return;}}
 if(busy)return;
 const action=act==='dep'||act==='depAll'?'deposit':'withdraw',all=act==='depAll'||act==='wdAll';
 const raw=input.value.trim(), prior=readPending(who);
 const cents=all?(action==='deposit'?active.game_cents:active.deposited_cents):/^\d{1,9}(?:\.\d{1,2})?$/.test(raw)?Math.round(Number(raw)*100):0;
 if(prior&&(action!==prior.action||(!all&&raw&&cents!==prior.amount_cents))){tell('이전과 같은 방향·금액으로 눌러 처리 결과를 먼저 확인해 주세요.','warn');return;}
 if(!prior){
  if(!Number.isSafeInteger(cents)||cents<1){tell('0 G보다 큰 금액을 입력해 주세요.','warn');return;}
  pending={actor:who.character_id,action,amount_cents:cents,request_id:crypto.randomUUID()};
  try{localStorage.setItem(key(who.character_id),JSON.stringify(pending));}catch{pending=null;tell('요청을 저장할 수 없어 이체하지 않았습니다.','warn');return;}
 }
 busy=true;++ver;
 try{
  const {actor,...body}=pending;const x=await rpc(who,body);
  if(x.ok){active=x;input.value='';tell(fmt(x.accepted_cents??body.amount_cents)+(action==='deposit'?' 입금':' 출금'));}
  else tell(labels[x.error]||'요청이 처리되지 않았습니다.','warn');
  try{localStorage.removeItem(key(who.character_id));}catch{}pending=null;
 }catch{tell('결과를 확인하지 못했습니다. 같은 방향·금액으로 다시 눌러 주세요.','warn');}
 finally{busy=false;ui();}
}
bank.addEventListener('click',e=>{
 const trigger=e.target.closest?.('[data-bank-act]');
 const a=trigger?.dataset.bankAct;
 if(!acts.includes(a)||!admin())return;
 const input=trigger.closest('.bank-op')?.querySelector('[data-bank-in=dep]');if(!input)return;
 e.preventDefault();e.stopImmediatePropagation();transact(a,input);
},true);
new MutationObserver(()=>{
 if(bank.classList.contains('open'))refresh();
}).observe(bank,{attributes:true,attributeFilter:['class']});
new MutationObserver(ui).observe(bank.querySelector('[data-bank]'),{childList:true,subtree:true});
w.addEventListener('ckq-admin-blind-wallet',refresh);
w.addEventListener('focus',refresh);
refresh();
})(window);
