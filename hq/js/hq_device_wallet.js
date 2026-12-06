/* A device-only credential for the newly created server guest wallet.
   It is never derived from a nickname and only goes to the first-party game endpoint. */
(function (w) {
  'use strict';
  var DEVICE='ckq.game.device-wallet.v1', BOUND='ckq.game.device-character.v1';
  var project='https://ysetufmhcimqtpwvewmw.supabase.co';
  var running;
  function credential(create) {
    var old=localStorage.getItem(DEVICE);
    if (/^[a-f0-9]{64}$/.test(old||'')) return old;
    if(!create)return null;
    var bytes=w.crypto.getRandomValues(new Uint8Array(32));
    var token=Array.from(bytes,function(b){return b.toString(16).padStart(2,'0');}).join('');
    localStorage.setItem(DEVICE,token);
    if(localStorage.getItem(DEVICE)!==token) throw Error('storage');
    return token;
  }
  async function request(action, nickname) {
    if (typeof SB_KEY!=='string'||!SB_KEY) throw Error('unavailable');
    var token=credential(action==='create');
    if(!token)return null;
    var r=await fetch(project+'/functions/v1/ckq-device-guest',{
      method:'POST',signal:AbortSignal.timeout(8500),credentials:'omit',cache:'no-store',
      headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({action:action,nickname:nickname,device_key:token})
    });
    if(r.status===429)throw Error('try_again');
    if(!r.ok)throw Error('unavailable');
    var result=await r.json();
    if(result.status!=='linked')throw Error(result.status||'unavailable');
    if(typeof result.character_id!=='string'||!/^[0-9a-f-]{36}$/i.test(result.character_id)
      ||!Number.isSafeInteger(result.game_cents)||result.game_cents<0||typeof result.display_name!=='string')throw Error('unavailable');
    localStorage.setItem(BOUND,result.character_id);
    return result;
  }
  w.ckqDeviceWallet={
    isFirstEntry:function(){
      try{return !localStorage.getItem('ckq.my.name')
        && (typeof curSlot!=='function'||curSlot()==='main')&&
        !(typeof looksLikeOwner==='function'&&looksLikeOwner());}catch(_){return false;}
    },
    create:function(name){
      if(running)return running;
      running=request('create',name).finally(function(){running=null;});
      return running;
    }
  };
  var pushLegacyRank=w.lbPush;
  if(typeof pushLegacyRank==='function')w.lbPush=function(){
    if(w.ckqDeviceWallet.isFirstEntry())return;
    return pushLegacyRank.apply(this,arguments);
  };
  document.addEventListener('DOMContentLoaded',async function(){
    var info=document.querySelector('[data-ckq-device-wallet-status]');
    try{
      if(!info||!localStorage.getItem(BOUND)||(typeof curSlot==='function'&&curSlot()!=='main'))return;
      var answer=await request('wallet');if(!answer)return;
      var amount=function(cents){return (cents/100).toLocaleString('ko-KR',{maximumFractionDigits:2});};
      var investment=document.createElement('b'), game=document.createElement('b');
      investment.textContent=Number.isSafeInteger(answer.investment_cash_cents)?'실전투자금 $'+amount(answer.investment_cash_cents):'실전투자금 미연결';
      game.textContent='게임머니 '+amount(answer.game_cents)+' G';
      info.replaceChildren(investment,document.createTextNode(' · '),game);
      info.hidden=false;
    }catch(_){ /* Never display stale or fabricated balances. */ }
  },{once:true});
})(window);
