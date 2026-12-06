/* A device-only credential for the newly created server guest wallet.
   It is never derived from a nickname and only goes to the first-party game endpoint. */
(function (w) {
  'use strict';
  var DEVICE='ckq.game.device-wallet.v1', BOUND='ckq.game.device-character.v1';
  var project='https://ysetufmhcimqtpwvewmw.supabase.co';
  var running, attendance, statusRequest, lastStatus=0;
  var verified=null,pendingWallet=null,walletRevision=0;
  function getVerifiedBalances(){return verified&&verified.character_id===currentBinding()?Object.assign({},verified):null;}
  function publishVerified(id,game,invest){
    if(!id||id!==currentBinding()||!Number.isSafeInteger(game)||game<0)return null;
    verified={character_id:id,game_cents:game,investment_cash_cents:Number.isSafeInteger(invest)&&invest>=0?invest:null};
    w.dispatchEvent(new Event('ckq-device-wallet-updated'));
    return getVerifiedBalances();
  }
  async function refreshVerifiedBalances(){
    var id=currentBinding();if(!id)return null;
    if(pendingWallet&&pendingWallet.id===id)return pendingWallet.promise;
    var revision=walletRevision;
    var promise=request('wallet').then(function(a){
      if(!a||a.character_id!==id||currentBinding()!==id)return null;
      var newer=revision!==walletRevision?getVerifiedBalances():null;
      return publishVerified(id,newer?newer.game_cents:a.game_cents,a.investment_cash_cents);
    }).catch(function(){return null;}).finally(function(){
      if(pendingWallet&&pendingWallet.promise===promise)pendingWallet=null;
    });
    pendingWallet={id:id,promise:promise};return promise;
  }
  var rewards=[20,30,50,60,80,100,140];
  function currentBinding(){
    try{return typeof curSlot==='function'&&curSlot()!=='main'?null:localStorage.getItem(BOUND);}catch(_){return null;}
  }
  function showGameBalance(cents){
    var game=document.querySelector('[data-ckq-device-game-balance]');
    if(game)game.textContent='게임머니 '+(cents/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G';
    walletRevision++;
    var old=getVerifiedBalances();publishVerified(currentBinding(),cents,old?old.investment_cash_cents:null);
  }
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
  async function request(action, nickname, id) {
    if (typeof SB_KEY!=='string'||!SB_KEY) throw Error('unavailable');
    var token=credential(action==='create');
    if(!token)return null;
    var r=await fetch(project+'/functions/v1/ckq-device-guest',{
      method:'POST',signal:AbortSignal.timeout(8500),credentials:'omit',cache:'no-store',
      headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({action:action,nickname:nickname,character_id:id,device_key:token})
    });
    if(r.status===429)throw Error('try_again');
    if(!r.ok)throw Error('unavailable');
    var result=await r.json();
    if(action==='attendance_status'||action==='attendance_claim'){
      if(result.status!=='attendance'||result.character_id!==id||!/^\d{4}-\d{2}-\d{2}$/.test(result.day)
        ||typeof result.done!=='boolean'||!['streak','best','reward_cents','next_cents','game_cents'].every(function(k){
          return Number.isSafeInteger(result[k])&&result[k]>=0;
        }))throw Error('unavailable');
      return result;
    }
    if(result.status!=='linked')throw Error(result.status||'unavailable');
    if(typeof result.character_id!=='string'||!/^[0-9a-f-]{36}$/i.test(result.character_id)
      ||!Number.isSafeInteger(result.game_cents)||result.game_cents<0||typeof result.display_name!=='string')throw Error('unavailable');
    if(action==='create')localStorage.setItem(BOUND,result.character_id);
    return result;
  }
  async function manageAttendance(claim){
    var id=currentBinding();if(!id)return null;
    var result=await request(claim?'attendance_claim':'attendance_status',undefined,id);
    if(!result||id!==currentBinding())throw Error('unavailable');
    if(claim||!attendance||attendance.character_id!==id||result.day>attendance.day
       ||(result.day===attendance.day&&(!attendance.done||result.done))){
      // A delayed status read must not replace an already acknowledged same-day claim.
      if(claim||!attendance||result.day!==attendance.day||!attendance.done){
        attendance=result;showGameBalance(result.game_cents);
      }
    }
    return result;
  }
  w.ckqDeviceWallet={
    getVerifiedBalances:getVerifiedBalances,refreshVerifiedBalances:refreshVerifiedBalances,
    hasAttendance:function(){return !!currentBinding();},
    attendanceState:function(day){return attendance&&attendance.character_id===currentBinding()&&attendance.day===day?attendance:null;},
    attendanceRewards:rewards,
    showGameBalance:function(cents){
      if(attendance&&attendance.character_id===currentBinding())attendance.game_cents=cents;
      showGameBalance(cents);
    },
    attendanceStatus:function(){
      if(statusRequest||!currentBinding()||Date.now()-lastStatus<15000)return statusRequest;
      lastStatus=Date.now();statusRequest=manageAttendance(false).finally(function(){statusRequest=null;});return statusRequest;
    },
    claimAttendance:function(){return manageAttendance(true);},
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
  document.addEventListener('DOMContentLoaded',function(){
    var scopes=[{modal:'#grModal',target:'[data-ckq-device-wallet-status]'},
      {modal:'#shopModal',target:'[data-ckq-shop-wallet-status]'}];
    function paint(){
      var a=getVerifiedBalances();
      scopes.forEach(function(scope){
        var info=document.querySelector(scope.target),room=document.querySelector(scope.modal);
        if(!info||!room)return;
        if(!a||!room.classList.contains('open')){info.hidden=true;return;}
        var amount=function(c){return (c/100).toLocaleString('ko-KR',{maximumFractionDigits:2});};
        var game=document.createElement('b');
        game.textContent='게임머니 '+amount(a.game_cents)+' G';
        if(scope.modal==='#grModal'){
          var cash=document.createElement('b');
          cash.textContent=a.investment_cash_cents===null?'실전투자금 미확인':'실전투자금 $'+amount(a.investment_cash_cents);
          info.replaceChildren(cash,document.createTextNode(' · '),game);
        }else info.replaceChildren(game);
        info.hidden=false;
      });
    }
    function refresh(){
      paint();
      if(!scopes.some(scope=>document.querySelector(scope.modal)?.classList.contains('open')))return;
      refreshVerifiedBalances().then(function(a){
        if(a)paint();
        else scopes.forEach(function(scope){var info=document.querySelector(scope.target);if(info)info.hidden=true;});
      });
    }
    w.addEventListener('ckq-device-wallet-updated',paint);
    scopes.forEach(function(scope){var room=document.querySelector(scope.modal);if(room)new MutationObserver(refresh).observe(room,{attributes:true,attributeFilter:['class']});});
    window.addEventListener('focus',refresh);
    window.addEventListener('pageshow',refresh);
    window.addEventListener('storage',function(e){if(e.key===BOUND)refresh();});
    refresh();
  },{once:true});
})(window);
