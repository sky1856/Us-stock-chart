/* Recording-only historical round: no leaderboard, wallet, or reset operations. */
(function(){
  'use strict';
  var hex=/^[a-f0-9]{64}$/;
  var adminAuth;
  function isOwner(account){
    return account?.is_anonymous===false&&account?.app_metadata?.ckq_game_competition_admin===true;
  }
  function ownerAuth(){
    if(!adminAuth)adminAuth=window.supabase?.createClient(SB_URL,SB_KEY,{auth:{
      storageKey:'ckq-hq-competition-owner-v1',storage:window.sessionStorage,
      persistSession:true,detectSessionInUrl:false
    }})?.auth;
    return adminAuth;
  }
  function showSignIn(panel,auth){
    if(!panel.isConnected||panel.querySelector('[data-competition-record]'))return;
    var box=document.createElement('details');box.dataset.competitionRecord='1';
    box.className='adm-row';
    var title=document.createElement('summary');title.textContent='기록형 시뮬 · 관리자 인증';
    var form=document.createElement('form');form.className='adm-row';
    var user=document.createElement('input');user.type='email';user.required=true;
    user.autocomplete='username';user.placeholder='기존 관리자 이메일';user.setAttribute('aria-label','기존 관리자 이메일');
    var password=document.createElement('input');password.type='password';password.required=true;
    password.autocomplete='current-password';password.placeholder='계정 비밀번호';password.setAttribute('aria-label','계정 비밀번호');
    var button=document.createElement('button');button.type='submit';button.className='adm-b1';button.textContent='관리자 확인';
    var result=document.createElement('span');result.setAttribute('role','status');
    form.append(user,password,button,result);box.append(title,form);panel.append(box);
    form.addEventListener('submit',async function(e){
      e.preventDefault();button.disabled=true;
      try{
        var r=await auth.signInWithPassword({email:user.value.trim(),password:password.value});
        if(r.error||!isOwner(r.data?.user)){
          if(r.data?.session)await auth.signOut({scope:'local'});
          throw Error('not_authorized');
        }
        box.remove();await mount(panel);
      }catch{result.textContent='인증에 실패했습니다. 기존 관리자 계정을 확인해 주세요.';}
      finally{password.value='';button.disabled=false;}
    });
  }
  async function mount(panel){
    var auth=typeof LIVE!=='undefined'&&LIVE?.client?.auth;
    if(!panel||panel.querySelector('[data-competition-record]'))return;
    var account;
    try {
      var existing=(await auth?.getSession?.())?.data?.session;
      if(existing?.access_token&&existing?.user?.is_anonymous===false)account=(await auth.getUser())?.data?.user;
      if(!isOwner(account)){
        if(typeof shopIsAdmin!=='function'||!shopIsAdmin())return;
        auth=ownerAuth();if(!auth)return;
        var ownerSession=(await auth.getSession())?.data?.session;
        if(ownerSession?.access_token)account=(await auth.getUser())?.data?.user;
        if(!isOwner(account)){showSignIn(panel,auth);return;}
      }
    }catch{return;}
    if(!panel.isConnected||panel.querySelector('[data-competition-record]'))return;
    var row=document.createElement('div');
    row.className='adm-row';row.dataset.competitionRecord='1';
    var action=document.createElement('button');action.className='adm-b1';
    action.type='button';action.textContent='기록형 시뮬 미리보기';
    var description=document.createElement('span');
    description.setAttribute('role','status');description.setAttribute('aria-live','polite');
    description.textContent='개별 체결을 게시판에 남깁니다. 순위와 지갑은 그대로 유지됩니다.';
    var picker=document.createElement('select');picker.setAttribute('aria-label','기록형 시뮬 참가 팀');
    var chart=document.createElement('option');chart.value='chart_crew';chart.textContent='단기·전설 AI 팀원 6인 · 12개월';
    var original=document.createElement('option');original.value='';original.textContent='기존 기록형 시뮬 · 임직원·AI 팀원';
    picker.append(chart,original);
    row.append(picker,action,description);panel.append(row);
    var pending=null;
    picker.addEventListener('change',function(){
      pending=null;action.textContent='기록형 시뮬 미리보기';
      description.textContent='선택한 참가 팀의 개별 체결을 미리 봅니다. 순위와 지갑은 그대로 유지됩니다.';
    });
    action.addEventListener('click',async function(){
      action.disabled=true;picker.disabled=true;
      try{
        var current=(await auth.getSession())?.data?.session;
        if(!current?.access_token||current?.user?.is_anonymous!==false)
          throw Error('admin_session_required');
        var payload=pending?{action:'publish',run_id:pending.run_id,manifest_sha256:pending.manifest_sha256}:{action:'preview'};
        if(picker.value==='chart_crew')payload.round=picker.value;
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
      }finally{action.disabled=false;picker.disabled=false;}
    });
  }
  window.hqMountCompetitionRound=mount;
})();
