/* Recording-only historical round: no leaderboard, wallet, or reset operations. */
(function(){
  'use strict';
  var hex=/^[a-f0-9]{64}$/;
  async function mount(panel){
    var auth=typeof LIVE!=='undefined'&&LIVE?.client?.auth;
    if(!panel||panel.querySelector('[data-competition-record]')||!auth)return;
    var session;
    try{session=(await auth.getSession())?.data?.session;}catch{return;}
    if(!panel.isConnected||panel.querySelector('[data-competition-record]')||
       session?.user?.is_anonymous!==false||session?.user?.app_metadata?.ckq_game_competition_admin!==true)return;
    var row=document.createElement('div');
    row.className='adm-row';row.dataset.competitionRecord='1';
    var action=document.createElement('button');action.className='adm-b1';
    action.type='button';action.textContent='기록형 시뮬 미리보기';
    var description=document.createElement('span');
    description.setAttribute('role','status');description.setAttribute('aria-live','polite');
    description.textContent='개별 체결을 게시판에 남깁니다. 순위와 지갑은 그대로 유지됩니다.';
    row.append(action,description);panel.append(row);
    var pending=null;
    action.addEventListener('click',async function(){
      action.disabled=true;
      try{
        var current=(await auth.getSession())?.data?.session;
        if(current?.user?.is_anonymous!==false||current?.user?.app_metadata?.ckq_game_competition_admin!==true)
          throw Error('admin_session_required');
        var payload=pending?{action:'publish',run_id:pending.run_id,manifest_sha256:pending.manifest_sha256}:{action:'preview'};
        var r=await fetch(SB_URL+'/functions/v1/ckq-competition-round',{method:'POST',cache:'no-store',
          headers:{apikey:SB_KEY,authorization:'Bearer '+current.access_token,'content-type':'application/json'},
          signal:AbortSignal.timeout(32000),body:JSON.stringify(payload)});
        var data=await r.json();
        if(!r.ok)throw Error(data.error||'unavailable');
        if(payload.action==='preview'&&data.status==='preview'&&hex.test(data.run_id)&&hex.test(data.manifest_sha256)&&
           Number.isSafeInteger(data.fill_count)&&data.fill_count>=0&&/^\d{4}-\d{2}-\d{2}$/.test(data.from)&&/^\d{4}-\d{2}-\d{2}$/.test(data.to)){
           if(data.fill_count&&data.publishable===true){
             pending=data;action.textContent='게시판 저장 승인';
             description.textContent=data.from+' ~ '+data.to+' · 가상 체결 '+data.fill_count+'건. 승인해야 게시됩니다.';
           }else description.textContent=data.fill_count?'체결 '+data.fill_count+'건 확인. 아직 게시할 수 없는 대회입니다.':'이 기간에 기록할 체결이 없습니다.';
        }else if(payload.action==='publish'&&data.status==='saved'&&Number.isSafeInteger(data.inserted)&&data.inserted>=0){
           pending=null;action.textContent='기록형 시뮬 다시 확인';
           description.textContent=data.inserted?'게시판에 '+data.inserted+'건 저장했습니다.':'이미 저장된 기록입니다. 중복 저장하지 않았습니다.';
        }else throw Error('unavailable');
      }catch(e){
        pending=null;action.textContent='기록형 시뮬 미리보기';
        description.textContent=e.message==='round_changed_preview_again'?'설정이 바뀌었습니다. 다시 미리보기를 눌러 주세요.':
          e.message==='admin_session_required'||e.message==='competition_admin_required'?'기록형 대회 관리자만 사용할 수 있습니다.':
          '기록을 확인하지 못했습니다. 게시판을 확인한 뒤 다시 시도해 주세요.';
      }finally{action.disabled=false;}
    });
  }
  window.hqMountCompetitionRound=mount;
})();
