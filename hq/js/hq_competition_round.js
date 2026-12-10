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
    var row=document.createElement('section');
    row.className='adm-scope';row.dataset.competitionRecord='1';
    var title=document.createElement('h4');title.textContent='📒 체결 기록';
    var picker=document.createElement('div');picker.className='adm-sim-per';
    picker.setAttribute('role','group');picker.setAttribute('aria-label','기록형 시뮬 참가 팀');
    var actionRow=document.createElement('div');actionRow.className='adm-row';
    var action=document.createElement('button');action.className='adm-b1';
    action.type='button';action.textContent='체결 미리보기';
    var description=document.createElement('p');description.className='adm-note';
    description.setAttribute('role','status');description.setAttribute('aria-live','polite');
    var score=document.createElement('div');score.className='adm-note';score.hidden=true;
    var PREV_KEY='ckq-round-prev-v1:';
    function readPrevRanks(roundKey){
      try{
        var raw=sessionStorage.getItem(PREV_KEY+roundKey);
        if(!raw)return null;
        var o=JSON.parse(raw);
        return o&&typeof o==='object'?o:null;
      }catch(e){return null;}
    }
    function savePrevRanks(roundKey,ranked){
      try{
        var o={};
        ranked.forEach(function(t,i){o[t.team_name]=i+1;});
        sessionStorage.setItem(PREV_KEY+roundKey,JSON.stringify(o));
      }catch(e){}
    }
    function el(tag,text,cls){
      var n=document.createElement(tag);
      if(text!=null)n.textContent=text;
      if(cls)n.className=cls;
      return n;
    }
    function renderScore(card,roundLabel){
      score.replaceChildren();score.hidden=true;
      if(card?.kind!=='same_run_usd_preview'||!Array.isArray(card.teams)||!card.teams.length||card.teams.length>20)return;
      var marks=card.teams.filter(function(t){
        return t&&typeof t.team_name==='string'&&t.team_name.length>0&&t.team_name.length<=60&&
          Number.isSafeInteger(t.buys)&&t.buys>=0&&Number.isSafeInteger(t.sells)&&t.sells>=0&&
          Number.isFinite(t.realized_usd)&&(t.return_pct===null||Number.isFinite(t.return_pct));
      });
      if(marks.length!==card.teams.length)return;
      var ranked=marks.slice().sort(function(a,b){
        if(a.return_pct===null&&b.return_pct===null)return a.team_name<b.team_name?-1:1;
        if(a.return_pct===null)return 1;
        if(b.return_pct===null)return -1;
        if(b.return_pct!==a.return_pct)return b.return_pct-a.return_pct;
        return a.team_name<b.team_name?-1:1;
      });
      var prev=readPrevRanks(selected);
      var maxAbs=0;
      ranked.forEach(function(t){if(t.return_pct!==null)maxAbs=Math.max(maxAbs,Math.abs(t.return_pct));});
      if(maxAbs<=0)maxAbs=1;
      var rets=ranked.filter(function(t){return t.return_pct!==null;}).map(function(t){return t.return_pct;});
      var best=rets.length?Math.max.apply(null,rets):null;
      var avg=rets.length?rets.reduce(function(s,v){return s+v;},0)/rets.length:null;
      var fills=ranked.reduce(function(s,t){return s+t.buys+t.sells;},0);
      var usd=new Intl.NumberFormat('ko-KR',{style:'currency',currency:'USD',maximumFractionDigits:2});
      var wrap=el('div',null,'ckq-rr');
      var head=el('div',null,'ckq-rr-head');
      head.append(el('b','같은 회차의 팀별 달러 모의 성적 · 게임 순위에는 미반영'));
      if(roundLabel)head.append(el('span','회차: '+roundLabel,'ckq-rr-tag'));
      wrap.append(head);
      var sum=el('div',null,'ckq-rr-summary');
      sum.append(el('span','참가 팀 '+ranked.length+'팀','ckq-rr-stat'));
      sum.append(el('span',best===null?'최고 수익률 —':'최고 수익률 '+(best>0?'+':'')+best.toFixed(2)+'%','ckq-rr-stat'));
      sum.append(el('span',avg===null?'평균 수익률 —':'평균 수익률 '+(avg>0?'+':'')+avg.toFixed(2)+'%','ckq-rr-stat'));
      sum.append(el('span','총 체결 '+fills+'건','ckq-rr-stat'));
      wrap.append(sum);
      var podiumTops=ranked.filter(function(t){return t.return_pct!==null;}).slice(0,3);
      if(podiumTops.length){
        var podium=el('div',null,'ckq-rr-podium');
        [1,0,2].forEach(function(idx){
          var t=podiumTops[idx];if(!t)return;
          var item=el('article',null,'ckq-rr-podium-item ckq-rr-p'+(idx+1));
          item.append(el('span',String(idx+1),'ckq-rr-p-rank'));
          item.append(el('b',t.team_name,'ckq-rr-p-name'));
          item.append(el('span',(t.return_pct>0?'+':'')+t.return_pct.toFixed(2)+'%','ckq-rr-p-ret'+(t.return_pct>0?' ckq-rr-profit':t.return_pct<0?' ckq-rr-loss':'')));
          podium.append(item);
        });
        wrap.append(podium);
      }
      var list=el('ol',null,'ckq-rr-list');
      ranked.forEach(function(t,i){
        var item=el('li',null,'ckq-rr-card');
        item.append(el('span',String(i+1),'ckq-rr-rank'));
        var who=el('span',null,'ckq-rr-who');
        who.append(el('b',t.team_name,'ckq-rr-name'));
        who.append(el('small','매수 '+t.buys+' / 매도 '+t.sells+' · 실현 '+usd.format(t.realized_usd),'ckq-rr-fills'));
        item.append(who);
        var move='—';
        if(prev&&prev[t.team_name]!=null){
          var d=prev[t.team_name]-(i+1);
          move=d>0?'▲'+d:d<0?'▼'+(-d):'—';
        }
        item.append(el('span',move,'ckq-rr-move'));
        var ret=el('span',t.return_pct===null?'시세 미확인':(t.return_pct>0?'+':'')+t.return_pct.toFixed(2)+'%','ckq-rr-ret'+(t.return_pct===null?'':t.return_pct>0?' ckq-rr-profit':t.return_pct<0?' ckq-rr-loss':''));
        item.append(ret);
        var bar=el('span',null,'ckq-rr-bar');
        var fill=el('i',null,t.return_pct===null?'':t.return_pct>0?'ckq-rr-bar-fill ckq-rr-profit':t.return_pct<0?'ckq-rr-bar-fill ckq-rr-loss':'ckq-rr-bar-fill');
        if(t.return_pct!==null)fill.style.width=Math.max(4,Math.round(Math.abs(t.return_pct)/maxAbs*100))+'%';
        bar.append(fill);bar.title='종료 수익률';
        item.append(bar);
        list.append(item);
      });
      wrap.append(list);
      score.append(wrap);score.hidden=false;
      savePrevRanks(selected,ranked);
    }
    var selected='chart_crew', pending=null;
    function roundLabel(){var f=selections.filter(function(p){return p[0]===selected;})[0];return f?f[1]:'';}
    var selections=[['chart_crew','1년'],['chart_crew_2y','2년'],['chart_crew_3y','3년'],['chart_crew_5y','5년'],['','기존 기록형']];
    var buttons=selections.map(function(pair){
      var button=document.createElement('button');button.type='button';button.textContent=pair[1];
      button.addEventListener('click',function(){
        if(action.disabled||selected===pair[0])return;
        selected=pair[0];resetSelection();
      });
      picker.append(button);
      return button;
    });
    function resetSelection(){
      pending=null;renderScore(null,roundLabel());action.className='adm-b1';action.textContent='체결 미리보기';
      buttons.forEach(function(b,i){
        var on=selections[i][0]===selected;b.className=on?'on':'';
        b.setAttribute('aria-pressed',String(on));
      });
      description.textContent='AI 팀원 6인 기준. 저장 승인 후 게시판에 표시되며 순위·지갑은 변경되지 않아요.';
    }
    actionRow.append(action);row.append(title,picker,actionRow,description,score);panel.append(row);
    resetSelection();
    action.addEventListener('click',async function(){
      var saving=!!pending;
      action.disabled=true;buttons.forEach(function(b){b.disabled=true;});
      description.textContent=saving?'게시판에 저장하는 중…':'가상 체결을 확인하는 중…';
      try{
        var current=(await auth.getSession())?.data?.session;
        if(!current?.access_token||current?.user?.is_anonymous!==false)
          throw Error('admin_session_required');
        var payload=pending?{action:'publish',run_id:pending.run_id,manifest_sha256:pending.manifest_sha256}:{action:'preview'};
        if(selected)payload.round=selected;
        var r=await fetch(SB_URL+'/functions/v1/ckq-competition-round',{method:'POST',cache:'no-store',
          headers:{apikey:SB_KEY,authorization:'Bearer '+current.access_token,'content-type':'application/json'},
          signal:AbortSignal.timeout(32000),body:JSON.stringify(payload)});
        var data=await r.json();
        if(!r.ok)throw Error(data.error||'unavailable');
        if(payload.action==='preview'&&data.status==='preview'&&hex.test(data.run_id)&&hex.test(data.manifest_sha256)&&
           Number.isSafeInteger(data.fill_count)&&data.fill_count>=0&&/^\d{4}-\d{2}-\d{2}$/.test(data.from)&&/^\d{4}-\d{2}-\d{2}$/.test(data.to)){
           renderScore(data.scorecard,roundLabel());
           if(data.fill_count&&data.publishable===true){
             pending=data;action.className='adm-b1 gold';action.textContent='게시판 저장 승인';
             description.textContent=data.from+' ~ '+data.to+' · 가상 체결 '+data.fill_count+'건. 승인해야 게시됩니다.';
           }else description.textContent=data.fill_count?'체결 '+data.fill_count+'건 확인. 아직 게시할 수 없는 대회입니다.':'이 기간에 기록할 체결이 없습니다.';
        }else if(payload.action==='publish'&&data.status==='saved'&&Number.isSafeInteger(data.inserted)&&data.inserted>=0){
           pending=null;action.className='adm-b1';action.textContent='체결 다시 확인';
           description.textContent=data.inserted?'게시판에 '+data.inserted+'건 저장했습니다.':'이미 저장된 기록입니다. 중복 저장하지 않았습니다.';
        }else throw Error('unavailable');
      }catch(e){
        resetSelection();
        description.textContent=e.message==='round_changed_preview_again'?'설정이 바뀌었습니다. 다시 미리보기를 눌러 주세요.':
          e.message==='admin_session_required'||e.message==='competition_admin_required'?'기록형 대회 관리자만 사용할 수 있습니다.':
          saving?'저장 결과를 확인하지 못했어요. 게시판을 먼저 확인해 주세요.':'미리보기에 실패했어요. 아직 저장되지 않았습니다.';
      }finally{action.disabled=false;buttons.forEach(function(b){b.disabled=false;});}
    });
  }
  window.hqMountCompetitionRound=mount;
})();
