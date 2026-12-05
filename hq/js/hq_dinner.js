/* Private, optional company dinner; no public chat or trading-data writes. */
(function () {
  'use strict';
  var TOASTS = [
    ['nochart','오늘은 차트 대신 접시를 봅시다!'], ['thanks','오늘도 고생 많았습니다. 다들 고마워요!'],
    ['steady','급등보다 꾸준함! 우리 팀 오래 갑시다.'], ['laugh','오늘 목표는 전원 웃고 퇴근하기!'],
    ['team','혼자보다 같이, 우리 팀을 위하여!'], ['food','수익률은 몰라도 오늘 고기는 잘 익혀 봅시다!'],
    ['future','내일은 내일의 우리에게. 오늘은 맛있게!'], ['rest','손절은 차트에서만. 오늘은 일 얘기 여기까지!'],
    ['new','처음 온 분도 편하게, 우리 팀에 오신 걸 환영해요!'], ['brave','틀려도 배우고, 잘되면 함께 기뻐합시다!'],
    ['calm','주문은 느긋하게, 계산은 대표가!'], ['tiny','오늘의 작은 승리에도 한 잔!'],
    ['change','다음 회의보다 오늘 메뉴부터 토론합시다!'], ['cheers','집에 갈 때 오늘 잘 왔다 싶으면 성공입니다!'],
    ['safe','우리 팀의 안전자산은 서로 챙기는 마음!'], ['next','다음 한 걸음도 같이 갑시다. 건배!']
  ];
  var STORIES = [
    ['grill','불판 앞 작전 회의','제가 굽겠습니다. 오늘은 차트보다 타는 냄새를 먼저 볼게요.','그럼 저는 뒤집을 때 알려 드릴게요. 늦게 손절하면 곤란하니까요.','food','laugh'],
    ['menu','사이드 메뉴 표결','메뉴 한 가지 더 시킨다면요? 저는 계란찜에 한 표요.','저는 주먹밥이요. 오늘만큼은 한 종목에 집중하겠습니다.','calm','change'],
    ['off','오늘만큼은 무장 해제','오늘은 화면을 안 보니까 옆자리 표정이 처음 보이네요.','그러게요. 다들 집중할 때만 무서운 줄 알았는데요.','nochart','rest'],
    ['rival','뜻밖의 역할 교대','내일 하루만 서로 역할을 바꾸면 어때요? 제가 신중한 척은 해볼 수 있어요.','그럼 제가 한 번 질러 보죠. 일단 후식부터요.','brave','laugh'],
    ['minute','회의가 끝난 뒤','지난 회의는 결론부터 말하니 편했어요. 다음엔 저도 한 줄 요약을 준비해 볼까요?','좋죠. 길어지면 제가 옆에서 손으로 숫자 1을 보여 드릴게요.','tiny','team','meeting'],
    ['welcome','새 얼굴이 있는 테이블','들어온 지 얼마 안 됐는데, 처음으로 긴장이 좀 풀리네요.','모르는 건 물어봐요. 처음엔 저도 어디 앉아야 할지 몰랐어요.','new','thanks','newcomer'],
    ['shout','조용한 수훈상','오늘은 대표님이 상 하나만 준다면 누구한테 어떤 상을 주고 싶으세요?','저는 말없이 물 채워준 분이요. 이런 건 회의록에 안 남잖아요.','thanks','safe'],
    ['fail','실수 자랑 대회','저는 중요한 말 하려다가 물 한 모금에 타이밍을 놓친 적 있어요. 이런 것도 실패 사례인가요?','충분하죠. 저는 준비한 메모를 끝나고 열었습니다.','brave','steady'],
    ['seat','자리 추첨의 날','일할 때는 늘 같은 사람 옆에 앉잖아요. 오늘만 자리 바꿔 볼까요?','좋아요. 대신 음식이 멀어지는 자리는 재추첨입니다.','change','future'],
    ['silence','빈 접시가 말하는 것','갑자기 조용하네요. 다들 어색한 게 아니라 맛있는 거죠?','네. 이럴 때는 말 시키지 않는 것도 배려입니다.','food','cheers'],
    ['future','우리 팀 1년 뒤','나중에 오늘을 떠올리면 어떤 팀이었다고 기억할까요?','의견 달라도 다음 날 다시 인사하는 팀이면 좋겠어요.','future','next'],
    ['photo','오늘의 단체사진','단체사진 찍으면 다들 무슨 표정 지을 거예요? 회의할 때 표정은 금지예요.','그럼 메뉴판을 처음 본 표정으로 할게요.','laugh','cheers'],
    ['ritual','작은 팀 전통','다음에 한 사람씩 고마웠던 일을 말하고 시작하면 어때요? 길게 말하진 않고요.','한 문장이면 저도 좋죠. 고맙다는 말은 짧아도 되잖아요.','team','steady'],
    ['dessert','마지막 한 입','후식 한 입 남았는데, 다들 왜 눈치를 봐요?','회의 땐 결론이 빠른데 이런 데서는 다들 보수적이네요.','calm','safe']
  ];
  var DETAIL = {
    grill:'근데 불판 옆 자리라 연기가 제 쪽으로 오네요. 집 가면 오늘 메뉴 바로 들키겠어요.',
    menu:'계란찜은 가운데 두고 주먹밥은 반으로 나누면 되죠. 오늘은 이걸로 합의합시다.',
    off:'업무 채팅에서 느낌표 세 개 쓰는 분이 실제로는 제일 조용해서 신기했어요.',
    rival:'역할을 바꾸면 제가 왜 확인을 그렇게 많이 하는지도 아실 거예요.',
    minute:'첫 문장에 결론만 말하고 나머지는 질문 받을 때 풀어 볼게요.',
    welcome:'처음엔 누구한테 물어봐야 할지도 몰랐는데, 오늘 얼굴 보고 나니 좀 낫네요.',
    shout:'그럼 다음에는 각자 다른 사람 한 명씩 추천해 봐요. 자기 자신은 제외하고요.',
    fail:'그 뒤로는 메모 첫 줄에 ‘열고 시작할 것’이라고 써 둡니다.',
    seat:'오늘은 말 많이 하는 사람과 조용한 사람을 번갈아 앉혀 봐요.',
    silence:'오히려 이런 순간이 좋아요. 한창 먹다가 누가 먼저 웃나 보는 거죠.',
    future:'큰일보다 이렇게 사소한 얘기 떠오르면 잘 지낸 거 아닐까요?',
    photo:'하나, 둘, 셋에 웃지 말라고 하면 꼭 한 명은 먼저 웃더라고요.',
    ritual:'업무 말고 사소한 것도 좋겠어요. 예를 들면 오늘 반찬 접시 건네 준 일처럼요.',
    dessert:'그럼 반으로 나눠요. 나누는 사람이 마지막에 고르기!'
  };
  var REPLY = {
    food: ['좋아요. 이 테이블에선 맛있는 게 정답이죠.','오늘은 접시부터 비우고 생각합시다.'],
    praise: ['그렇게 말해 주시면 다음에도 해볼 용기가 나요.','알아봐 주셔서 고마워요. 기억해 둘게요.'],
    joke: ['이건 다음 회식까지 놀려도 되나요?','대표님, 그 한마디는 오늘의 명대사로 정하겠습니다.'],
    plan: ['좋아요. 부담 없이 작은 것부터 해볼게요.','다음엔 제가 먼저 손 들어 보겠습니다.'],
    listen: ['이런 얘기를 들어주시니 편하네요.','회의 중이었으면 못 했을 얘기인데요.'],
    rest: ['좋아요. 오늘은 그 정도가 딱 좋네요.','나머지는 내일 이야기해도 괜찮죠.']
  };
  var ROLE = {
    attack: ['오늘은 제가 먼저 건배할 뻔했어요.','분위기만큼은 제가 먼저 띄워 보겠습니다.'],
    guard: ['따뜻한 것부터 드세요. 급할 건 없잖아요.','오늘 리스크는 반찬이 먼저 떨어지는 거네요.'],
    balance: ['다들 한마디씩 들어보면 재밌겠네요.','오늘은 듣는 순서도 돌아가면서 해요.']
  };
  function pick(a, rng) { return a[Math.floor(rng() * a.length)]; }
  function draw(previous, rng) {
    var a = TOASTS.filter(function(t){ return previous.indexOf(t[0]) < 0; }), out = [];
    while (out.length < 3) out.push(a.splice(Math.floor(rng() * a.length), 1)[0]);
    return out;
  }
  function choose(used, ctx, hint, rng) {
    var queue = [];
    STORIES.forEach(function(s) {
      if (used.slice(0,3).indexOf(s[0]) >= 0 || (s[6] && !ctx[s[6]])) return;
      queue.push(s);
      if (s[4] === hint || s[5] === hint) queue.push(s,s,s,s);
      if (s[6]) queue.push(s,s);
    });
    return pick(queue,rng);
  }
  function intent(t, fallback) {
    if (/고기|불판|메뉴|먹|후식|맛있/.test(t)) return 'food';
    if (/고마|수고|고생|멋지|좋았|축하/.test(t)) return 'praise';
    if (/ㅋㅋ|ㅎㅎ|농담|웃|재밌/.test(t)) return 'joke';
    if (/다음|해보|초대|연습|준비/.test(t)) return 'plan';
    if (/쉬|패스|나중|그만/.test(t)) return 'rest';
    return fallback || 'listen';
  }
  function toastHint(t) {
    if (/새 팀|처음|환영/.test(t)) return 'new';
    if (/고기|불판/.test(t)) return 'food';
    if (/차트|일 얘기/.test(t)) return 'nochart';
    if (/고마|수고|고생/.test(t)) return 'thanks';
    if (/다음|내일/.test(t)) return 'future';
    return '';
  }
  function kday(t){ return Math.floor((t+32400000)/86400000); }
  function settlePlan(x){
    if (!x.company || !x.room || x.guest || x.busy || !x.people.length) return '현재 회사 회식에 참여할 수 없어요.';
    if (Number.isFinite(x.last) && x.day-x.last<7) return '다음 회식까지 '+(7-(x.day-x.last))+'일 남았어요.';
    if (x.balance < x.people.length*20) return '회식에 쓸 게임돈이 부족해요.';
    return '';
  }
  if (typeof document === 'undefined') return;
  var g = function(id){return document.getElementById(id);}, session = null;
  var panel=g('ckqDinner'), modal=g('meetModal'), open=g('ckqDinnerOpen');
  if(!panel || !modal || !open) return;
  var log=g('ckqDinnerLog'), tip=g('ckqDinnerStatus'), opt=g('ckqDinnerChoices'), form=g('ckqDinnerForm'), input=g('ckqDinnerInput');
  function node(tag,cl,t){var el=document.createElement(tag); if(cl)el.className=cl;if(t!=null)el.textContent=t;return el;}
  function state(){
    var company=String(SHOP.company||''), room=meetRoom(), people=crewPeople().filter(function(p){return p&&p.id;});
    var book=SHOP.dinner&&typeof SHOP.dinner==='object'?SHOP.dinner:{};
    var day=kday(Date.now());
    return {company:company,room:room,people:people,book:book,last:book.last,day:day,balance:shopBalance(),
      guest:!!MEET_GUEST,busy:!!(MEET_RUN&&MEET_RUN.busy),
      key:JSON.stringify([walletKeyOf(curSlot()),lbName(),company,room&&room.k,people.map(function(p){return p.id;}).sort()])};
  }
  function focus(id){try{g(id).focus({preventScroll:true});}catch(e){}}
  function say(who,text,me){
    var b=node('div','ckq-dn-line'+(me?' ckq-dn-you':''));
    b.append(node('b','',who),node('p','',text));log.append(b);log.scrollTop=log.scrollHeight;
  }
  function buttons(rows,fn){
    opt.replaceChildren();
    rows.forEach(function(r){var el=node('button','ckq-dn-choice',r[1]);el.type='button';el.addEventListener('click',function(){fn(r);});opt.append(el);});
  }
  function clear(){
    session=null;panel.hidden=true;modal.classList.remove('ckq-dinner-active');
    g('ckqDinnerNormal').inert=false;g('meetTitle').textContent='내 회의실';
    input.value='';form.hidden=true;g('ckqDinnerTopic').textContent='오늘의 건배';log.replaceChildren();opt.replaceChildren();g('ckqDinnerActions').replaceChildren();
  }
  function go(next){
    if(!session)return;clear();
    if(next==='meet'){var roster=g('mtRoster');if(roster)roster.scrollIntoView({block:'nearest'});return;}
    var close=modal.querySelector('[data-room-close]');
    if(close)close.click();else openRoom('company');
  }
  function cast(people){
    return people.slice().sort(function(a,b){return String(b.hiredAt||'').localeCompare(String(a.hiredAt||''));}).map(function(p){
      var c=crewInfo(p.role)||{};
      return {name:personName(p),photo:personPhoto('crew',p.role,personName(p)),kind:c.k==='guard'||c.k==='macro'?'guard':Number(c.beta)>1.15?'attack':'balance',fresh:Date.now()-Date.parse(p.hiredAt)>=0&&Date.now()-Date.parse(p.hiredAt)<7*86400000};
    });
  }
  function start(){
    var x=state(), error=settlePlan(x);
    if(!x.room&&!x.guest)error='내 회의실을 먼저 마련하면 회식을 열 수 있어요.';
    else if(!x.people.length)error='AI 팀원을 한 명 이상 채용하면 회식을 열 수 있어요.';
    else if(x.busy)error='진행 중인 회의를 끝내고 회식을 열어 주세요.';
    if(error){hqToast(error,'warn');return;}
    if(session)clear();
    var roster=cast(x.people);
    session={key:x.key,cost:x.people.length*20,cast:roster,phase:'toast',draw:[],recent:Array.isArray(x.book.recent)?x.book.recent.slice(0,3):[],
      events:{meeting:meetState().minutes.some(function(m){return m&&m.day===meetToday();}),newcomer:roster.some(function(p){return p.fresh;})}};
    openRoom('meet',{trigger:open});
    modal.classList.add('ckq-dinner-active');g('ckqDinnerNormal').inert=true;
    panel.hidden=false;g('meetTitle').textContent='우리 팀 회식';
    g('ckqDinnerFinish').hidden=true;g('ckqDinnerDraw').hidden=false;g('ckqDinnerCustom').hidden=false;
    g('ckqDinnerLeave').textContent='나가기';
    g('ckqDinnerMeta').textContent=x.company+' · 참석 '+x.people.length+'명';
    g('ckqDinnerCost').textContent='마칠 때 게임돈 '+hqUSD(session.cost)+' · 참석자 충성도 최대 +5%p · 7일에 한 번';
    var faces=g('ckqDinnerFaces');faces.replaceChildren();
    roster.slice(0,6).forEach(function(p){var chip=node('span','ckq-dn-face'); if(p.photo){var im=node('img');im.src=p.photo;im.alt='';chip.append(im);}else chip.append(node('i','','👤'));
      chip.append(node('b','',p.name));faces.append(chip);});
    if(roster.length>6)faces.append(node('span','ckq-dn-more','+'+(roster.length-6)+'명'));
    var hero=g('mtHeroBg'), bg=g('ckqDinnerBg');
    if(hero&&hero.getAttribute('src'))bg.src=hero.getAttribute('src');else bg.removeAttribute('src');
    refreshDraw();focus('ckqDinnerDraw');
  }
  function refreshDraw(){
    if(!session || session.phase!=='toast')return;
    var a=draw(session.draw,Math.random);session.draw=a.map(function(x){return x[0];});
    tip.textContent='건배사 하나를 고르면 회식이 시작돼요.';
    buttons(a,function(t){send(t[1],t[0]);});
  }
  function maybeProposal(story){
    if(story[0]==='minute')return ['다음 회의에서 저도 한마디 해보고 싶어요.',true];
    if(story[0]==='welcome')return ['다음 회의는 다른 팀원이 진행하는 것도 한번 보고 싶어요.',true];
    if(story[0]==='ritual')return ['다음에도 이렇게 한마디씩 들어주는 시간 있으면 좋겠어요.',false];
    return null;
  }
  function send(t,hint){
    if(!session||session.phase==='done'||(session.turn||0)>=2)return;
    t=String(t||'').trim().slice(0,90);if(!t)return;
    if(hqPlayerTextBlocked(t)){tip.textContent=HQ_PLAYER_TEXT_WARNING;return;}
    var s=session;form.hidden=true;input.value='';say('나',t,true);
    if(s.phase==='toast'){
      s.story=choose(s.recent,s.events,hint||toastHint(t),Math.random);
      var pool=s.cast.slice(), p=s.story[0]==='welcome'?pool.find(function(x){return x.fresh;}):pick(pool,Math.random);
      var others=pool.filter(function(x){return x!==p;});
      s.lead=p;s.other=others.length?pick(others,Math.random):null;
      say(p.name,pick(ROLE[p.kind],Math.random));
      say(p.name,s.story[2]);
      if(s.other)say(s.other.name,s.story[3]);
      s.phase='reply';g('ckqDinnerDraw').hidden=true;
      g('ckqDinnerTopic').textContent=s.story[1];
      var prop=maybeProposal(s.story);s.proposal=prop;
      if(prop)say(p.name,prop[0]);
      tip.textContent=prop?'팀원에게 어떤 말을 해줄까요?':'한마디 더 나누거나 회식을 마칠 수 있어요.';
      var choices=prop?[['plan','좋아요. 다음에 한 번 해봐요.'],['praise','먼저 말해 줘서 고마워요.'],['rest','오늘은 편하게 쉬어요.']]
        :[['listen','그 얘기 좀 더 들려줘요.'],['joke','이 얘기는 회의록에 남기지 맙시다!'],['praise','오늘도 같이해 줘서 고마워요.']];
      buttons(choices,function(r){send(r[1],r[0]);});g('ckqDinnerFinish').hidden=false;
      if(opt.firstChild)opt.firstChild.focus({preventScroll:true});
    }else{
      var how=hint||intent(t), person=(s.turn||0)%2&&s.other?s.other:s.lead;
      var candidates=(REPLY[how]||REPLY.listen).filter(function(line){return line!==s.lastReply;});
      s.lastReply=how==='listen'&&!s.turn?DETAIL[s.story[0]]:pick(candidates,Math.random);say(person.name,s.lastReply);
      s.turn=(s.turn||0)+1;if(how==='plan'&&s.proposal&&s.proposal[1])s.meetingLink=true;
      s.phase='after';
      if(s.turn<2){
        buttons([['praise','이런 얘기는 자주 나눠요.'],['rest','오늘은 이쯤에서 마무리할까요?']],function(r){send(r[1],r[0]);});
      }else{opt.replaceChildren();g('ckqDinnerCustom').hidden=true;}
      tip.textContent='좋은 이야기는 여기까지. 회식을 마치면 보상이 반영돼요.';
      focus('ckqDinnerFinish');
    }
  }
  function finish(){
    if(!session || ['reply','after'].indexOf(session.phase)<0)return;
    var x=state(), s=session, error=settlePlan(x);
    if(x.key!==s.key)error='회사나 참석자가 달라졌어요. 나간 뒤 다시 시작해 주세요.';
    if(error){tip.textContent=error;return;}
    s.phase='done';
    SHOP.spent=Math.round((hqNum(SHOP.spent)+s.cost)*100)/100;
    SHOP.dinner={last:x.day,recent:[s.story[0]].concat(s.recent.filter(function(k){return k!==s.story[0];})).slice(0,3)};
    var changed=x.people.reduce(function(n,p){
      var before=personLoyal(p);p.loyal=Math.min(100,before+hqEncouragePoints());return n+(p.loyal>before?1:0);
    },0);
    shopSave();try{lbPush(false);}catch(e){}
    opt.replaceChildren();form.hidden=true;g('ckqDinnerCustom').hidden=true;g('ckqDinnerFinish').hidden=true;
    tip.textContent='회식 완료 · '+hqUSD(s.cost)+' 사용 · '+changed+'명 충성도 상승 (최대 +5%p)';
    g('ckqDinnerLeave').textContent='내 회사로';
    if(s.meetingLink){var b=node('button','ckq-dn-choice','내 회의실에서 합석 설정 보기');b.type='button';b.addEventListener('click',function(){go('meet');});g('ckqDinnerActions').append(b);}
    focus('ckqDinnerLeave');
  }
  open.addEventListener('click',start);
  g('ckqDinnerDraw').addEventListener('click',refreshDraw);
  g('ckqDinnerCustom').addEventListener('click',function(){if(!session||session.phase==='done')return;form.hidden=!form.hidden;if(!form.hidden)focus('ckqDinnerInput');});
  g('ckqDinnerLeave').addEventListener('click',function(){go('company');});
  g('ckqDinnerFinish').addEventListener('click',finish);
  form.addEventListener('submit',function(e){e.preventDefault();send(input.value);});
  new MutationObserver(function(){if(session&&!modal.classList.contains('open'))clear();}).observe(modal,{attributes:true,attributeFilter:['class']});
}());
