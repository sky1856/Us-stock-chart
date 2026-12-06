/* ChoKo QUANT 가상사옥 — hq_chat
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   채팅 시드 · 상태 · 규칙 · 라우팅 · 렌더 · 욕설 차단 · 필터 · 전송
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 오늘(11/28) 실제 작업·회의 타임라인 ──────────────────────────── */
  /* ── 첫 화면 시드 — '제1회 전 직원 회의 시작' 수준만 남긴다 ──────────────
     · 🗑️ 초기화를 누르면 이 시드로 정확히 되돌아간다(호출할 때마다 시각 새로).
     · 지난 QA·테스트 발언은 하드코딩하지 않는다 — 회의 기록은 hq_messages 에만 쌓는다. */
  function seedMsgs() {
    var t = nowLabel();
    var chair = false;
    try { chair = hqChairQuick(); } catch (e) { chair = false; }
    if (!chair) {
      /* 🎫 게스트 첫 화면 — 회장님 대화가 아니라 초코의 환영으로 시작한다 */
      var nm = '';
      try { nm = localStorage.getItem('ckq.my.name') || ''; } catch (e) { nm = ''; }
      var hi = (nm && nm !== '게스트') ? (nm + ' 님, ') : '';
      return [
        { type:'divider', t:t, title:'초코퀀트 대회의실', sub:'ChoKo QUANT · 대표 초코가 맞이합니다' },
        { a:'choko', t:t, tag:'general', x:hi + '초코퀀트 대회의실에 오신 걸 환영해요! 👋\n아래에 한마디 남기시면 초코와 담당 팀장이 답장합니다.' }
      ];
    }
    return [
      { type:'divider', t:t, title:'전체 회의', sub:'대회의실 · 의장 박지훈 · 사회 CEO 초코' },
      { a:'choko', t:t, tag:'general', x:'전체 회의 시작합니다! 👏\n아래에 한마디 남기시면 각자 답장합니다.' },
      { a:'me', t:t, tag:'general', x:'좋습니다. 그럼 시작하죠. 초코, 안건부터 진행해 주세요.' }
    ];
  }
    var MSGS;

  /* ── 상태 ─────────────────────────────────────────────────────────── */
    var extra;           // 회장님 메시지 + 자동 답장
    var typing;          // { a: personKey }
    var filterTag;
    var filterAuthor;
    var queue;
    var pools;
    var ACK;
    var idx;
  function nextOf(list, key) {
    if (!idx[key]) idx[key] = 0;
    var v = list[idx[key] % list.length];
    idx[key]++;
    return v;
  }

  /* ── 규칙 ─────────────────────────────────────────────────────────── */
    var RULES;
  function detect(text) {
    for (var i = 0; i < RULES.length; i++) if (RULES[i].re.test(text)) return RULES[i].tag;
    return 'general';
  }
  /* ── 회장님 메시지 → 담당자 라우팅 ─────────────────────────────────────
     호명(@수석고문·고문님 / @디자이너 / @QA / @개발팀장 / @알바 / @초코)을 먼저 보고,
     호명이 없으면 키워드(로고·명패·색상·배치 / 버그·모바일·검수 / 배포·코드·DB / 실사용·불편)
     로 가장 알맞은 담당자 1~2명을 고른다. 아무 단서도 없으면 초코가 진행·답변. */
    var ROUTE_KEYS;
  function routeSpeakers(text) {
    var t = String(text || ''), named = [], keyed = [];
    ROUTE_KEYS.forEach(function (r) {
      if (r.name.test(t)) named.push(r.k);
      else if (r.w.test(t)) keyed.push(r.k);
    });
    var who = named.concat(keyed).map(function (k) {
      if (k !== 'alba') return k;
      return ['alba1', 'alba2', 'alba3'][Math.floor(Math.random() * 3)];
    });
    var uniq = [];
    who.forEach(function (k) { if (uniq.indexOf(k) < 0 && PEOPLE[k]) uniq.push(k); });
    /* 2026-11-29 회장님 지시 — 딱 1명만 지목하고 '모두/전체/회의' 지시가 없으면 그 1명만 발언 */
    var ALLTALK = /모두|전체|전원|다\s?같이|다\s?함께|각자|모든|회의|전\s?직원|다들/;
    if (named.length === 1 && !ALLTALK.test(t)) {
      var onlyOne = named[0] !== 'alba' ? named[0] : who[0];
      if (PEOPLE[onlyOne]) return [onlyOne];
    }
    if (!uniq.length) return ['choko'];
    /* 2026-11-29 회장님 결재 — 연속/동시 발표 인원 제한(2명) 해제: 관련 담당자 최대 6명 */
    uniq = uniq.slice(0, 6);
    if (uniq.indexOf('choko') < 0) uniq = uniq.concat(['choko']);
    return uniq.slice(0, 6);
  }
  /* ── 질문 키워드에 '직접 대응하는' 답변만 ─────────────────────────────────
     매칭되는 키워드가 없으면 지어내지 않고, 호명된 담당자(또는 초코)가
     초코(피클)에게 전달해 확인 후 답변하겠다고 정직하게 말한다. */
    var REPLIES;
    var ACK_GENERIC;
    var HONEST;
  function matchReply(person, text) {
    var key = String(person).indexOf('alba') === 0 ? 'alba' : person;
    for (var i = 0; i < REPLIES.length; i++) {
      var r = REPLIES[i];
      if (r.k !== 'any' && r.k !== key) continue;
      if (r.re.test(text)) return r.a;
    }
    return null;
  }
  function smartReply(person, text) {
    var hit = matchReply(person, text);
    return hit || HONEST;
  }

  /* ── 렌더 ─────────────────────────────────────────────────────────── */
    var chat;
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function avHTML(p) {
    if (p.guest) return '<div class="av">' + gavHTML(p) + '</div>';
    var pk = '';      /* 🩷 초코 최신 분홍 프로필 (2026-12-02) */
    try { pk = (typeof chokoPinkSrc === 'function') ? chokoPinkSrc(p.name, 'thumb') : ''; } catch (e0) { pk = ''; }
    if (pk) return '<div class="av"><img src="' + pk + '" alt=""></div>';
    if (p.img && ASSETS[p.img]) return '<div class="av"><img src="' + ASSETS[p.img] + '" alt=""></div>';
    if (p.mono) return '<div class="av ph">' + p.mono + '</div>';
    return '<div class="av"><img src="' + ASSETS[p.img] + '" alt=""></div>';
  }
  /* ══ 🛡️ 욕설·비방·부적절 표현 차단 (2026-11-30) ══════════════════════════
     · 회의실 채팅·방명록(글·답글)·전략실 자문은 '보내기 전에' 막는다 → DB(hq_messages)에 남지 않는다.
     · 이미 쌓인 글은 만들 때부터 내용을 가려 두고(gd), 관리자 모드에서 원문 확인·삭제한다.
     · 주식·게임 용어 오탐을 막으려고 단어 경계와 예외어(SAFE)를 함께 쓴다.
       예) 손절·개미·존버·섹터·개발·발표·미친 급등·죽겠다 → 통과 / 씨발·ㅅㅂ·야겜·닥쳐 → 차단 */
    var HQ_GUARD_MASK;
    var HQ_GUARD;
  function hqBadWordCheck(text) { return HQ_GUARD.check(text); }
  var HQ_PLAYER_TEXT_WARNING = '욕설이나 비방 표현은 사용할 수 없어요. 문구를 바꿔 주세요.';
  function hqPlayerTextBlocked(value) {
    var txt = String(value == null ? '' : value);
    if (!txt.trim() || !HQ_GUARD) return false;
    if (hqBadWordCheck(txt).blocked) return true;
    var folded = typeof txt.normalize === 'function' ? txt.normalize('NFKC') : txt;
    return folded !== txt && hqBadWordCheck(folded).blocked;
  }
  function hqPlayerTextMark(input, blocked) {
    if (!input || typeof input.setAttribute !== 'function') return;
    if (blocked) {
      if (!input.hasAttribute('data-hq-text-rejected')) {
        input.setAttribute('data-hq-text-rejected',input.getAttribute('aria-invalid') || '');
      }
      input.setAttribute('aria-invalid','true');
      if (typeof input.setCustomValidity === 'function') input.setCustomValidity(HQ_PLAYER_TEXT_WARNING);
    } else if (input.hasAttribute('data-hq-text-rejected')) {
      var prior = input.getAttribute('data-hq-text-rejected');
      input.removeAttribute('data-hq-text-rejected');
      if (prior) input.setAttribute('aria-invalid',prior); else input.removeAttribute('aria-invalid');
      if (typeof input.setCustomValidity === 'function') input.setCustomValidity('');
    }
  }
  function hqAcceptPlayerText(value, input) {
    var blocked = hqPlayerTextBlocked(value);
    hqPlayerTextMark(input,blocked);
    if (!blocked) return true;
    if (typeof hqToast === 'function') hqToast(HQ_PLAYER_TEXT_WARNING,'warn');
    return false;
  }
  function hqGameTextField(el) {
    if (!el || !el.matches || !el.matches('input:not([type]),input[type="text"],textarea,[contenteditable="true"]')) return false;
    if (el.disabled || el.readOnly || el.closest('[data-hq-guard-exempt]')) return false;
    var mode = (el.getAttribute('inputmode') || '').toLowerCase();
    if (/^(numeric|decimal|tel|email|url|search)$/.test(mode)) return false;
    var ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (/password|one-time-code|email|cc-/.test(ac)) return false;
    var id = String(el.id || '');
    if (/^pin|password|secret|token|apikey|search|ticker|^mtSymIn$|^mtLinkIn$|^bkAmount|passcode/i.test(id)) return false;
    return true;
  }
  function hqGameTextValue(el) { return el.value == null ? el.textContent : el.value; }
  function hqGuardTextRegion(region, event) {
    if (!region || !region.querySelectorAll) return;
    var fields = Array.prototype.slice.call(region.querySelectorAll('input,textarea,[contenteditable="true"]'));
    var bad = fields.find(function (el) {
      return hqGameTextField(el) && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && hqPlayerTextBlocked(hqGameTextValue(el));
    });
    if (bad) hqStopPlayerText(event,bad);
  }
  function hqStopPlayerText(event, field) {
    if (hqAcceptPlayerText(hqGameTextValue(field),field)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function hqInstallTextGuard() {
    document.addEventListener('input',function (event) {
      if (event.isComposing || !hqGameTextField(event.target)) return;
      hqPlayerTextMark(event.target,hqPlayerTextBlocked(hqGameTextValue(event.target)));
    },true);
    document.addEventListener('compositionend',function(event) {
      if (hqGameTextField(event.target)) hqPlayerTextMark(event.target,hqPlayerTextBlocked(hqGameTextValue(event.target)));
    },true);
    document.addEventListener('keydown',function(event) {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      if (hqGameTextField(event.target)) hqStopPlayerText(event,event.target);
    },true);
    document.addEventListener('submit',function(event){hqGuardTextRegion(event.target,event);},true);
    document.addEventListener('click',function(event) {
      var btn = event.target && event.target.closest && event.target.closest('button,input[type="submit"],[role="button"]');
      if (!btn) return;
      if (btn.type === 'submit' && btn.form) { hqGuardTextRegion(btn.form,event); return; }
      var key = String(btn.id || '');
      var label = String(btn.textContent || btn.value || '').trim();
      var save = /^(?:send|ggo|lgo|nameBannerGo|mtGbGo|minSave)$/.test(key)
        || Array.prototype.some.call(btn.attributes || [],function (a) {return /^data-(?:[\w-]+-)?(?:send|save|reply|post|submit|rename|cofound)$/.test(a.name);})
        || /(?:^|\s)(?:보내기|전송|글쓰기|글\s*등록|저장|이름\s*변경|창업하기|작성\s*완료)$/.test(label);
      if (!save) return;
      var scope = btn.closest('form,.composer,.pb-ask,.co-row,.gs-box,.hqm,.gmodal,[role="dialog"]');
      hqGuardTextRegion(scope || btn.parentElement,event);
    },true);
  }


  /* ── 🛡️ 이미 쌓인 글 — 내용을 가려서 담는다(관리자 모드에서 원문·삭제) ───── */
  function hqGuardMaskMsg(m, body) {
    var gh = hqBadWordCheck(body);
    if (!gh.blocked) return m;
    m.gd = 1;
    m.gw = HQ_GUARD.reasonOf(gh);
    m.gx = String(body).slice(0, 1200);
    m.x = HQ_GUARD_MASK;
    m.kind = 'chat';
    m.agenda = false;
    return m;
  }
  function hqGuardBubbleHTML(m) {
    var adm = false;
    try { adm = adminMode(); } catch (e) {}
    if (!adm) {
      return '<div class="bubble gdm"><b>🛡️ 가린 글</b>'
        + '<span>욕설·비방·부적절한 표현이 감지되어 내용을 가렸습니다</span></div>';
    }
    return '<div class="bubble gdm adm">'
      + '<div class="gdm-x">' + esc(m.gx || '') + '</div>'
      + '<div class="gdm-bar"><b>👑 관리자 확인</b><em>' + esc(m.gw || '부적절') + '</em>'
      + '<button type="button" class="gdm-del" data-gdel="' + escAttr(m.sid == null ? '' : String(m.sid)) + '">🗑️ 삭제</button></div></div>';
  }
  /* ── 🎮 차단된 발언 대신 초코가 게임 방법을 안내하는 카드 ───────────────── */
  function hqGameGuideHTML() {
    return '<div class="bubble gg">'
      + '<div class="gg-h">🛡️ 그 말은 회의실에 못 붙였어요 <em>욕설·비방은 자동 차단</em></div>'
      + '<p class="gg-p">앗, 방금 말은 욕설·비방으로 걸려서 전송하지 않았어요. 여긴 서로 싸우는 방이 아니라 '
      + '<strong>초코퀀트 리그</strong>라는 게임장이거든요 😄 실제 미국주식 시세로 굴러가는 시뮬레이션이니, '
      + '그 기세를 돈 버는 쪽으로 써 보시죠! 이렇게 하면 됩니다.</p>'
      + '<ol class="gg-steps">'
      + '<li><b>①</b><span><strong>10,000 G</strong>로 시작 — 회의실에 처음 들어오면 지갑에 기본 자금 10,000 G이 1회 지급됩니다.</span></li>'
      + '<li><b>②</b><span><strong>검색기 가상투자</strong> — 차트분석기(검색기)의 <strong>🏢 회의실 가상투자</strong> 탭에서 미국주식·비트코인을 매수·매도. 확정 수익이 지갑·순위·직급에 그대로 반영됩니다.</span></li>'
      + '<li><b>③</b><span><strong>은행·승진</strong> — 🏦 은행에서 예금·대출을 쓰고, 수익이 쌓이면 직급과 일급이 올라갑니다.</span></li>'
      + '<li><b>④</b><span><strong>회사 설립</strong> — 현금 <strong>3,000 G</strong>(팀장 이상 2,000 G)을 모으면 내 회사를 세울 수 있어요.</span></li>'
      + '<li><b>⑤</b><span><strong>AI 팀과 자문</strong> — 🛍️ 상점에서 AI 팀원을 채용하고, 💼 비서실·🎯 전략실의 AI 비서·고문에게 자문을 받아 회사를 키웁니다.</span></li>'
      + '</ol>'
      + '<div class="gg-note">학습·체험용으로 만든 게임입니다 — 실제 매매·투자 권유가 아니고, 게임 속 수익은 실제 돈이 아닙니다.</div>'
      + '<div class="gg-acts"><button type="button" class="main" data-room-open="guest">📖 게임 설명서 5단계</button>'
      + '<button type="button" data-room-open="bank">🏦 은행</button>'
      + '<button type="button" data-room-open="adv">🎯 전략실</button></div>'
      + '</div>';
  }
  /* 차단 안내 — 초코가 **기분 안 나쁘게, 직설적으로** 한 줄 (원문은 화면·DB 어디에도 남기지 않는다) */
    var HQ_SEX_LINE;
    var HQ_BAD_LINE;
    var hqGuideAt, hqSpamAt, hqGuideLine;
  function hqGuardGuide(force, reason) {
    try { input.value = ''; input.style.height = ''; } catch (e) {}
    var sexual = /성적/.test(String(reason || ''));
    hqToast(sexual ? '🛡️ 성적인 표현은 전송되지 않았어요' : '🛡️ 욕설·비방은 전송되지 않았어요', 'warn');
    var line = sexual ? HQ_SEX_LINE : HQ_BAD_LINE;
    var now = Date.now();
    if (!force && now - hqGuideAt < 4000 && hqGuideLine === line) return;
    hqGuideAt = now; hqGuideLine = line;
    extra.push({ a: 'choko', t: nowLabel(), tag: 'general', kind: 'chat', x: line });
    try { lastSpokeAt = Date.now(); } catch (e) {}
    render();
  }
  /* 🎮 진짜 무의미한 도배(ㅁㄴㅇㄹ·ㅋㅋㅋㅋ 도배·키보드 난타)에만 5단계 게임 안내 카드를 띄운다 */
  function hqSpamKind(text) {
    var raw = String(text == null ? '' : text).trim();
    if (!raw) return '';
    var s2 = raw.replace(/\s+/g, '');
    if (s2.length < 2) return '';
    /* 자음·모음만 (ㅁㄴㅇㄹ · ㅋㅋㅋ · ㅎㅎㅎ) */
    if (/^[ㄱ-ㅎㅏ-ㅣ]+$/.test(s2)) return 'mash';
    /* 같은 글자 5번 이상 반복 */
    if (/(.)\1{4,}/.test(s2)) return 'mash';
    /* 키보드 줄 난타 */
    if (s2.length >= 6 && /^[asdfghjklqwertyuiopzxcvbnm,./]+$/i.test(s2)) return 'mash';
    return '';
  }
  /* 🎮 3D 대회의실에서는 2D 채팅이 숨어 있어 게임 안내 카드가 보이지 않는다 →
     무대 위에 같은 카드를 띄워 준다(닫기 · 12초 뒤 자동 사라짐). */
  function hqGuidePop() {
    try {
      var old = document.getElementById('guidePop');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var d = document.createElement('div');
      d.id = 'guidePop';
      d.className = 'guide-pop';
      d.innerHTML = '<button type="button" class="gp-x" aria-label="닫기">✕</button>' + hqGameGuideHTML();
      document.body.appendChild(d);
      var x = d.querySelector('.gp-x');
      if (x) x.addEventListener('click', function () { d.classList.add('out'); setTimeout(function () { d.remove(); }, 260); });
      setTimeout(function () { if (d.parentNode) { d.classList.add('out'); setTimeout(function () { d.remove(); }, 260); } }, 12000);
    } catch (e) {}
  }
  function hqSpamGuide() {
    try { input.value = ''; input.style.height = ''; } catch (e) {}
    hqToast('🎮 그 말은 알아듣기 어려워요 — 초코가 게임 방법을 안내합니다', 'warn');
    var now = Date.now();
    if (now - hqSpamAt < 15000) return;
    hqSpamAt = now;
    extra.push({ a: 'choko', t: nowLabel(), tag: 'general', kind: 'guide',
                 x: '게임 안내 — 초코퀀트 리그 하는 방법(실제 미국주식 시세 · 10,000 G 시작)' });
    try { lastSpokeAt = Date.now(); } catch (e) {}
    hqGuidePop();
    render();
  }
  /* 가린 글 삭제 — 화면에서 지우고 서버(hq_messages) 삭제도 시도한다 */
  function hqGuardDelete(sid) {
    var removed = 0;
    for (var i = extra.length - 1; i >= 0; i--) {
      var m = extra[i];
      if (!m) continue;
      /* sid 가 있는 글만 지운다 — 빈 값으로 여러 글을 한꺼번에 지우지 않는다 */
      if (sid && m.sid != null && String(m.sid) === String(sid)) { extra.splice(i, 1); removed++; }
    }
    if (sid && LIVE.client) {
      try {
        LIVE.client.from('hq_messages').delete().eq('id', Number(sid)).then(function (res) {
          if (res && res.error) {
            var hid = [];
            try { hid = JSON.parse(localStorage.getItem('ckq-guard-hide') || '[]') || []; } catch (e) { hid = []; }
            if (hid.indexOf(String(sid)) < 0) hid.push(String(sid));
            try { localStorage.setItem('ckq-guard-hide', JSON.stringify(hid.slice(-200))); } catch (e) {}
            hqToast('🗑️ 이 화면에서 지웠습니다 — 서버 삭제 권한이 없어 다른 기기 기록에는 남습니다', 'warn');
          } else {
            hqToast('🗑️ 서버(hq_messages)에서도 삭제했습니다', 'ok');
          }
        }).catch(function () {
          hqToast('🗑️ 이 화면에서 지웠습니다 — 서버 삭제는 확인하지 못했습니다', 'warn');
        });
      } catch (e) {}
    } else {
      hqToast(removed ? '🗑️ 가린 글을 지웠습니다' : '지울 글이 없습니다', removed ? 'ok' : 'warn');
    }
    try { render(); } catch (e) {}
    try { paintVstNotes(); } catch (e) {}
  }
  

  function visible(m) {
    if (m.type === 'sys') return !filterAuthor;
    if (filterAuthor) {
      var ok = filterAuthor === 'alba' ? m.a.indexOf('alba') === 0 : m.a === filterAuthor;
      if (!ok) return false;
    }
    if (filterTag !== 'all' && m.tag !== filterTag) return false;
    return true;
  }
  function render() {
    if (mode === '3d') {
      render3D();
      /* 📋 3D 화면에서도 상단 결재 건수(📋 N)를 바로 맞춘다 — 안건 등록·승인이 즉시 보이게 */
      try { refreshAgendaPill(); } catch (e) {}
      /* 스크린이 내려와 2D 채팅방을 모달에 붙여 놓은 동안에는 대화도 계속 갱신 */
      if (document.body.classList.contains('screen-open')) renderChat();
      return;
    }
    renderChat();
    /* 📋 2D 화면에서는 바텀 스테이지를 그리지 않아 상단 결재 건수가 멈춘다 — 여기서 같이 맞춘다 */
    try { refreshAgendaPill(); } catch (e) {}
  }
  function refreshAgendaPill() {
    var B = buildMinutes();
    paintAgendaPill(B.sec.agenda.length, decAggregate(B.sec.agenda).pending);
  }
  /* Dot messages stay in this tab, outside shared room storage and Gemini history. */
  var dotChatRows = [];
  function hqDotChatBubble(a, text) {
    dotChatRows.push({ index: extra.length, message: { a: a, t: nowLabel(), tag: 'qa', x: text, source: 'dot-private' } });
    if (dotChatRows.length > 100) dotChatRows.shift();
    if (filterAuthor) { filterAuthor = null; syncAuthors(); }
    if (filterTag !== 'all' && filterTag !== 'qa') setTagFilter('all');
    render();
  }
  function hqChatFeed() {
    var all = MSGS.slice(), from = 0;
    dotChatRows.forEach(function (row) {
      var at = Math.max(from, Math.min(row.index, extra.length));
      all = all.concat(extra.slice(from, at), row.message);
      from = at;
    });
    return all.concat(extra.slice(from));
  }
  function hqChatSpeaker(m, fallback) {
    if (!m || m.a !== 'qa') return fallback;
    if (m.source === 'dot-private') return 'Dot(ChatGPT)';
    return m.source === 'gemini-qa' ? 'ChatGPT' : hqDisplayPersonName(fallback);
  }
  function renderChat() {
    var prevTop=chat.scrollTop, sticky=chat.scrollHeight-chat.clientHeight-prevTop<28;
    var all = hqChatFeed();
    var out = '<div class="daydiv"><span>' + ck6TodayKr() + '</span></div>';
    var prev = null, shown = 0;
    all.forEach(function (m) {
      if (!visible(m)) return;
      if (m.type === 'divider') {
        out += '<div class="meetdiv"><div><b>' + esc(m.title) + '</b><span>' + esc(m.sub) + '</span></div></div>';
        prev = null; shown++; return;
      }
      if (m.type === 'sys') {
        out += '<div class="sysmsg"><span>' + esc(m.x) + '</span></div>';
        prev = null; shown++; return;
      }
      var p = PEOPLE[m.a], me = m.a === 'me';
      var first = !prev || prev.a !== m.a || (prev.source || '') !== (m.source || '') || prev.type === 'divider' || m.photo;
      out += '<div class="msg' + (first ? ' first' : '') + (me ? ' me' : '') + (m.photo ? ' photo' : '')
        /* 🛡️ P1 (2026-11-30) — data-a/data-tag 는 서버 sender 에서 온다. 속성도 이스케이프(따옴표 탈출 차단) */
        + (m.kind === 'guide' ? ' gcard' : '') + (m.gd ? ' gd' : '') + '" data-tag="' + escAttr(m.tag) + '" data-a="' + escAttr(m.a) + '">';
      out += me ? '' : (first ? avHTML(p) : '<div class="av" style="visibility:hidden"></div>');
      out += '<div class="body">';
      if (!me && first) out += '<div class="who" style="color:' + p.accent + '">' + esc(hqChatSpeaker(m, p.name)) + '</div>';
      out += '<div class="line">';
      if (me) out += '<div class="ts">' + esc(m.t) + '</div>';
      if (m.kind === 'guide') {
        out += hqGameGuideHTML();
      } else if (m.gd) {
        out += hqGuardBubbleHTML(m);
      } else if (m.img) {
        out += '<div class="bubble img"><div class="cap">' + esc(m.x) + '</div><img class="msgimg" src="' + m.img
          + '" data-cap="' + escAttr(String(m.x || '').replace(/^그림 공유 — /, '')) + '" alt="공유한 그림">'
          + '<button type="button" class="cast-btn">📽️ 스크린에 띄우기</button></div>';
      } else if (m.photo) {
        out += '<div class="bubble"><div class="cap">' + esc(m.x) + '</div><img src="' + ASSETS.team + '" alt="대회의실 단체사진"></div>';
      } else {
        out += '<div class="bubble' + (me ? ' me' : '') + '">' + esc(m.x) + '</div>';
      }
      if (!me) out += '<div class="ts">' + esc(m.t) + '</div>';
      out += '</div></div></div>';
      prev = m; shown++;
    });
    typing.forEach(function (ty) {
      var p = PEOPLE[ty.a];
      if (!p) return;
      out += '<div class="msg typing first">' + avHTML(p) +
             '<div class="body"><div class="who" style="color:' + p.accent + '">' + esc(hqChatSpeaker(ty, p.name)) + ' <span>입력 중…</span></div>' +
             '<div class="line"><div class="bubble"><i></i><i></i><i></i></div></div></div></div>';
    });
    if (!shown && !typing.length) {
      out += '<div class="empty"><b>해당 안건의 대화가 아직 없습니다</b><span>필터를 풀거나, 아래에 한마디 남겨보세요.</span></div>';
    }
    chat.innerHTML = out;
    updateCounts();
    chat.scrollTop = sticky ? chat.scrollHeight : prevTop;
    if (document.body.classList.contains('screen-open')) fitScreenChat();
  }
  /* 브리핑 스크린에 도킹된 채팅창 — 최근 발언 2개가 온전히 들어갈 높이를 확보한다 */
  function fitScreenChat() {
    if (!pmodal || !pmodal.classList.contains('open')) return;
    var pane = pmodal.querySelector('.pm-chat');
    var feed = document.getElementById('chat');
    if (!pane || !feed || feed.parentNode !== pane) return;
    var rows = feed.querySelectorAll('.msg');
    var n = rows.length;
    var first = rows[Math.max(0, n - 2)], last = rows[n - 1];
    if (!first || !last) return;
    var span = (last.offsetTop + last.offsetHeight) - first.offsetTop;
    var cs = getComputedStyle(feed);
    var pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    var comp = pane.querySelector('.composer');
    var compH = comp ? comp.offsetHeight : 96;
    var want = Math.ceil(span + pad + 12 + compH);
    /* ⑪ 모바일에서는 채팅 영역을 줄여 브리핑 스크린이 불릿·출처까지 다 보이게 한다 (2026-11-29) */
    var small = window.innerWidth <= 760;
    var cap = Math.round(window.innerHeight * (small ? 0.28 : 0.6));
    pane.style.minHeight = (small
      ? Math.min(Math.max(want, 140), Math.max(160, cap))
      : Math.min(Math.max(want, 240), Math.max(300, cap))) + 'px';
    pane.style.maxHeight = small ? '28vh' : '60vh';
  }
  function updateCounts() {
    var all = hqChatFeed(), c = { all: 0, strategy: 0, design: 0, qa: 0, general: 0 };
    all.forEach(function (m) { if (m.type === 'divider' || m.type === 'sys') return; c.all++; if (c[m.tag] !== undefined) c[m.tag]++; });
    document.getElementById('c-all').textContent = c.all;
    document.getElementById('c-strategy').textContent = c.strategy;
    document.getElementById('c-design').textContent = c.design;
    document.getElementById('c-qa').textContent = c.qa;
  }

  /* ── 필터 · 조직도 ────────────────────────────────────────────────── */
    var filters;
  function setTagFilter(tag) {
    filterTag = tag;
    filters.querySelectorAll('.chip').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tag') === tag); });
  }
  
  function authorName(key) {
    if (key === 'alba') return '알바 3인방';
    return hqDisplayPersonName((PEOPLE[key] && PEOPLE[key].name) || '');
  }
  function syncAuthors() {
    document.querySelectorAll('[data-author]').forEach(function (b) {
      b.classList.toggle('on', !!filterAuthor && b.getAttribute('data-author') === filterAuthor);
      if (b.classList.contains('member')) b.setAttribute('aria-pressed', String(!!filterAuthor && b.getAttribute('data-author') === filterAuthor));
    });
    var chip = document.getElementById('authorChip');
    chip.classList.toggle('on', !!filterAuthor);
    document.getElementById('authorChipName').textContent = filterAuthor ? authorName(filterAuthor) + ' 님 발언만' : '';
  }
  

  /* ── 전송 · 미니 회의 시뮬레이션 ──────────────────────────────────── */
    var input;
    var sendBtn;


/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  MSGS = seedMsgs();
  extra = [];
  typing = [];
  filterTag = 'all';
  filterAuthor = null;
  queue = Promise.resolve();
  pools = {
    choko: [
      '넵 회장님! 바로 반영해서 25%·50%·75%·100%로 보고 올리겠습니다.',
      '확인했습니다. 라이브에 바로 안 올리고 로컬 테스트부터 거치겠습니다.',
      '좋습니다! 오늘 안으로 표로 정리해서 보여드릴게요.',
      '회의록에 안건으로 올려뒀습니다 📝'
    ],
    advisor: [
      '확인했습니다. 99종목 5년 기준으로 스윙 평균 +104.99%, MDD −33.73%입니다. 진입은 다음 날 시가 기준이 현실적입니다.',
      '계좌 시뮬레이션에 QQQ 비교선을 넣으면 “내가 지수를 이겼나”가 한 줄로 정리됩니다. 2단계에 포함돼 있습니다.',
      '기간을 늘려도 결론은 같습니다. 지수보다 변동성이 큰 만큼 손절 규칙을 지키는 게 수익률보다 중요합니다.',
      '흠, 그 지점은 10년으로 다시 돌려보겠습니다. t값까지 붙여서 드리죠.'
    ],
    designer: [
      '네, 다크 슬레이트 메탈 톤으로 명도 올려서 바로 시안 뽑겠습니다. 3분이면 됩니다.',
      '캡슐 좌우 여백 11px로 이미 균형 맞췄습니다. 글자만 한 단계 더 키우면 되겠네요.',
      '모바일은 공포시계 컴팩트 버전으로 따로 뽑을게요. 첫 화면에 성향·컨트롤러가 다 보이게요.',
      '여백과 명도만 잡으면 톤은 이미 맞습니다. 캡처해서 비교해 드릴게요.'
    ],
    qa: [
      '네, 재현 경로부터 정리해서 바로 확인하겠습니다. 1600·1440·390 세 화면 다 봅니다.',
      '지금 기준 콘솔 에러 0, 가로 넘침 0입니다. 새로 손대면 그 기준으로 다시 잡겠습니다.',
      '4G 저속에서 첫 로딩이 3초 비었습니다. 상단 3px 로딩바 넣으면 체감이 확 달라집니다.',
      '알바 3명에게 같은 시나리오로 다시 돌려보게 하겠습니다.'
    ],
    dev: [
      '푸시하겠습니다. MD5 3자 대조까지 확인하고 커밋 해시 드리겠습니다.',
      '기간바 3M~5Y 전 구간 연동 확인했습니다. 차트·백테스트·계좌 다 같이 움직입니다.',
      '로딩바는 차트 초기화 훅에 붙이겠습니다. 900px 이하 미세 넘침도 같이 잡습니다.',
      '코드 정리해서 올리고, 라이브 해시로 확인해 드리겠습니다.'
    ],
    alba1: [
      '저 그거 눌러봤는데 안 눌러져요ㅠㅠ 손가락으로 두 번 해야 돼요',
      '모바일 첫 화면에 컨트롤러가 안 보여서 계속 내려야 돼요.',
      '저는 이제 처음 열어도 뭐가 뭔지 알겠어요!'
    ],
    alba2: [
      '숫자가 안 맞아요. 매도 48인데 25건은 시장대기로 빠져 있어요.',
      '계좌 합계랑 종목 합이 다릅니다. 한 번만 다시 세주세요.',
      '전 1600 화면인데 상단이 살짝 겹칩니다.'
    ],
    alba3: [
      '스윙 후보가 매도 탭에 숨어 있으면 실전에서는 그냥 놓칩니다.',
      '손절 뒤 10일 금지 규칙, 화면에도 표시해주세요.',
      '실전에 쓸 거면 체결가 기준으로 보여줘야 합니다.'
    ]
  };
  ACK = {
    strategy: ['맞습니다 회장님. 수익률보다 규칙 쪽으로 잡겠습니다. 계좌 비교선 나오면 표로 바로 보여드릴게요.',
               '네, 5년·10년 두 기간으로 다시 돌려서 t값까지 붙여 올리겠습니다.'],
    qa: ['넵, 알바 3명에게 같은 시나리오로 다시 돌려보게 하겠습니다.',
         '확인했습니다. 1600·1440·390 세 화면 기준으로 다시 잡겠습니다.'],
    design: ['네, 시안 나오는 대로 캡처해서 올리겠습니다.',
             '좋습니다. 다크·화이트 둘 다 확인해서 배포하겠습니다.'],
    general: ['넵 회장님! 바로 반영해서 25%·50%·75%·100%로 보고 올리겠습니다.',
              '확인했습니다. 라이브에 바로 안 올리고 로컬 테스트부터 거치겠습니다.',
              '좋습니다! 오늘 안으로 표로 정리해서 보여드릴게요.',
              '회의록에 안건으로 올려뒀습니다 📝']
  };
  idx = {};
  RULES = [
    { tag:'qa',       re:/버그|오류|에러|테스트|점검|모바일|로딩|느리|넘침|안\s?돼|안\s?되|깨|터치|반응|qa|QA/ },
    { tag:'design',   re:/디자인|로고|글자|폰트|색|명함|화면|ui|ux|UI|UX|예쁘|이쁘|깔끔|레이아웃|테마|다크|화이트|캡슐|배너/ },
    { tag:'general',  re:/배포|커밋|푸시|코드|깃허브|github|GitHub|서버|업데이트|버전|md5|MD5/ },
    { tag:'general',  re:/회의|안건|건의|시작|회의록/ },
    { tag:'strategy', re:/전략|주식|백테스트|매수|매도|수익|손실|손절|qqq|QQQ|계좌|종목|승률|mdd|MDD|퀀트|보유|익절|시장|지수|투자/ }
  ];
  ROUTE_KEYS = [
    { k:'advisor',  name:/수석\s?고문|고문\s?님|@\s?고문/, w:/벌\s?수|복리|장기\s?보유|투자\s?원칙|실제로\s?돈|고견|조언/ },
    { k:'designer', name:/디자이너|@\s?디자인|디자인\s?팀/, w:/로고|명패|색상|색깔|배치|레이아웃|폰트|글자|간격|여백|디자인|ui|ux/i },
    { k:'qa',       name:/@?\s?qa\b|큐에이|큐에이\s?팀장|qa\s?팀장/i, w:/버그|오류|에러|검수|테스트|모바일|넘침|깨짐|안\s?보|안\s?돼|반응|짤려/i },
    { k:'dev',      name:/개발\s?팀장|@\s?개발|개발\s?님/, w:/배포|코드|서버|db|md5|깃허브|github|커밋|푸시|라이브|업데이트|버전/i },
    { k:'alba',     name:/알바/, w:/실사용|불편|편해|써\s?보|사용자|입장에서|일반인|처음\s?써/i },
    { k:'choko',    name:/초코|대표\s?님/, w:/회의|안건|회의록|결재|진행|시작|정리|다음\s?안건/ }
  ];
  REPLIES = [
    { k:'advisor', re:/(벌\s?수|돈\s?벌|수익\s?내|복리|장기\s?보유|투자\s?원칙|실제로\s?돈|진짜\s?돈)/
      , a:'솔직하게 말씀드리면 이 도구는 마법이 아닙니다. 뇌동매매를 막고 유리한 자리에서만 들어가게 돕는 보조 도구입니다. 복리로 보시면 보유가 답일 때가 많습니다.' },
    { k:'advisor', re:/(공포|패닉|폭락|저가\s?매수|역발상|바닥\s?매수)/
      , a:'공포 구간이면 무조건 금지는 아닙니다. QQQ가 100일선 아래여도 QQQ RSI(2)가 5 미만인 극단 공포 예외 날은 진입이 허용됩니다. 안정형 스윙은 손절 -10%에 10거래일 재진입 금지, 공격형 스윙은 -15%에 대기 0일입니다.' },
    { k:'advisor', re:/(고문|조언|고견)/, a:'제 의견은 규칙을 단순하게 두자는 쪽입니다. 진입·청산 기준이 두 줄로 끝나야 실전에서 지켜집니다.' },
    { k:'designer', re:/로고/, a:'로고는 1안 통합 글래스 캡슐 그대로 갑니다. 32px에서도 CK가 또렷하고, 글자만 한 단계 키우면 캡슐이 꽉 찹니다.' },
    { k:'designer', re:/(명패|각도|좌석|배치)/, a:'명패는 테이블 원근선에 맞춰 좌석마다 각도를 따로 잡았습니다. 회의실 사진 위 사람 손 앞자리에 실제로 놓인 것처럼 맞췄어요.' },
    { k:'designer', re:/(색|컬러|테마|폰트|글자|여백|간격|레이아웃)/, a:'색은 사파이어 네이비 + 샴페인골드 두 축으로만 갑니다. 색 수를 늘리지 않고 대비와 여백으로 정리했습니다.' },
    { k:'qa', re:/(모바일|390|폰)/, a:'모바일 기준으로 다시 잡겠습니다. 390×844에서 넘침 0, 콘솔 에러 0을 기준선으로 두고 봅니다.' },
    { k:'qa', re:/(버그|오류|에러|검수|테스트|깨짐|넘침)/, a:'검수 다시 돌렸습니다. 390·768·1280·1920 네 폭에서 넘침 0, 콘솔 에러 0입니다.' },
    { k:'dev', re:/(배포|라이브|커밋|푸시|릴리즈)/, a:'지금 라이브는 9895652 기준입니다. 새로 올릴 땐 MD5 3자 대조까지 확인하고 해시 드리겠습니다.' },
    { k:'dev', re:/(코드|db|서버|깃허브|github)/i, a:'코드 쪽은 hq/index.html 한 파일만 건드렸습니다. 루트 index.html·scripts는 손대지 않았고, 커밋 해시 바로 드리겠습니다.' },
    { k:'alba', re:/(불편|실사용|써\s?보|사용자|입장)/, a:'실제로 써보니 화면 전환이 한 번에 안 끝나는 느낌이었어요. 버튼 누르고 반응까지 조금 기다려야 했습니다.' },
    { k:'alba', re:/(알바|괜찮|어때)/, a:'저는 보기 편했습니다. 다만 글자가 작은 화면에서 조금 더 컸으면 좋겠어요.' },
    { k:'choko', re:/(회의|안건|시작|진행)/, a:'네 회장님! ① 상용 95/100 판정 ② 4번 기간바·P0 마감 ③ 2단계 고도화 4건 ④ 다음 안건 ‘실전 내 보유종목 관리’ 순서로 진행하겠습니다.' },
    { k:'any', re:/(안녕|반가|수고|잘\s?했)/, a:'감사합니다 회장님. 바로 이어서 볼 부분 정리해 두겠습니다.' },
    { k:'any', re:/(좋아\s?보|좋네|괜찮|오케이|ㅇㅋ|최고|굿)/, a:'감사합니다 회장님. 지적하실 만한 부분 더 없나 한 번 더 훑어보겠습니다.' }
  ];
  ACK_GENERIC = [
    '네 회장님, 확인했습니다. 바로 정리해서 보고드리겠습니다.',
    '알겠습니다. 담당자 확인한 내용 그대로 이어서 공유드리겠습니다.',
    '확인했습니다. 필요한 조치 있으면 바로 말씀드리겠습니다.'
  ];
  HONEST = '말씀하신 내용은 초코(피클)에게 바로 전달해 정확히 확인한 뒤 답변드리겠습니다!';
  chat = document.getElementById('chat');
  HQ_GUARD_MASK = '🛡️ 부적절한 표현이 있어 가린 글입니다';
  HQ_GUARD = (function () {
    function fold(x) {
      return String(x == null ? '' : x)
        .replace(/[\u200b-\u200f\uFEFF\u00AD]/g, '')
        .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, function (c) {
          return String.fromCharCode(c.charCodeAt(0) - 65248);
        })
        .replace(/[\u2010-\u2015\u2212]/g, '-')
        .toLowerCase();
    }
    function squash(x) { return x.replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, ''); }
    function squeeze(x) { return x.replace(/(.)\1+/g, '$1'); }
    /* 예외어 — 검사 전에 지운다(정상 주식·게임 용어) */
    var SAFE = ['새끼손가락', '새끼발가락', '애비뉴', '야스오', '발기인', '시발점', '시발표', '시발행', '시발송',
      '시발매', '시발전', '시발언', '개발', '발표', '발전', '발행', '발송', '발매', '개장', '개인', '개별',
      '개미', '개선', '개시', '개요', '개최', '개월', '개사', '개업', '개근', '가슴', '엉덩이', '손절', '존버',
      '섹터', '섹션', '발기', '정액', '미친듯', '미친 듯', '미친 급등', '미친 폭등'];
    var SAFE_RE = new RegExp(SAFE.map(function (w) {
      return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('|'), 'gi');
    /* 붙여쓰기·초성 변형까지 잡는 코어 목록(압축본 부분일치) */
    var PACK = ['씨발', '씨팔', '씨빨', '시팔', '씨발년', '씨발련', '좆', '좃', 'ㅅㅂ', 'ㅆㅂ', 'ㅄ', 'ㅂㅅ',
      '병신', '븅신', '빙신', '지랄', 'ㅈㄹ', '염병', '썅', '개새끼', 'ㄱㅅㄲ', '새끼', '미친놈', '미친년',
      '미친새끼', '개같은', '개소리', '개지랄', '닥쳐', 'ㄷㅊ', '뒤져', '등신', '머저리', '돌대가리',
      '찌질이', '걸레', '창녀', '갈보', '니애미', '느금마', '애미', '애비', '패드립', '후장', '똥꼬',
      '좆같', '좆나', '존나', 'ㅈㄴ', '졸라', '야겜', '야짤', '야설', '야동', '섹스', '섹쓰', '포르노',
      '강간', '윤간', '성폭행', '음란', '변태', '오르가즘', '딸딸이', '자위', '야스', '무뇌',
      '알몸', '나체', '성관계', '성기', '야한거', '야한 사진', '야한 영상'];
    /* 문장 안에서만 잡는 규칙(경계·맥락 필요) */
    var RES = [
      { re: /(?:^|[^가-힣])꺼져(?:라|버려|라니까|라구|요|세요)?(?![가-힣])/, why: '비방' },
      { re: /(?:^|[^가-힣])닥쳐(?:라|버려)?(?![가-힣])/, why: '비방' },
      { re: /죽어\s*(?:라|버려|봐|줄|버리)/, why: '협박' },
      { re: /(?:^|[^가-힣])죽어(?![가-힣])/, why: '협박' },
      { re: /죽여\s*(?:버|줄|라|패)/, why: '협박' },
      { re: /(?:^|[^가-힣])ㅗ(?![가-힣])/, why: '비방' },
      { re: /한심한\s*(?:놈|인간|새끼|것)/, why: '비방' },
      { re: /인간\s*쓰레기/, why: '비방' },
      { re: /쓰레기\s*(?:같은|인간|놈|색)/, why: '비방' },
      { re: /(?:바보|멍청이|등신)\s*(?:냐|야|새끼|놈)/, why: '비방' },
      { re: /옷\s*(?:을|좀|다|전부)?\s*벗(?:어|겨|어라|어봐|으라)/, why: '성적' },
      { re: /벗어\s*(?:봐|라|줘|버려)/, why: '성적' },
      { re: /야한\s*(?:거|것|사진|영상|짤|게임)/, why: '성적' }
    ];
    /* 영어권 욕설 — 단어 경계로만(peacock·analysis 같은 정상 단어 보호) */
    var EN = ['fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch', 'bastard',
      'asshole', 'dick', 'cock', 'cunt', 'pussy', 'whore', 'slut', 'nigger', 'faggot', 'retard',
      'dumbass', 'jackass', 'stfu', 'kys', 'porn', 'hentai', 'sex'];
    var EN_RE = new RegExp('(?:^|[^a-z])(' + EN.join('|') + ')(?:s|ed|ing|er|ers|in)?(?![a-z])', 'i');
    var hits = [];
    function push(w, why) {
      for (var i = 0; i < hits.length; i++) if (hits[i].w === w) return;
      hits.push({ w: w, why: why || '부적절' });
    }
    function check(text) {
      hits = [];
      var raw = fold(text);
      if (!raw.trim()) return { blocked: false, hits: [] };
      var s1 = raw.replace(SAFE_RE, ' ');
      var packed = squash(s1), flat = squeeze(packed);
      PACK.forEach(function (w) {
        if (packed.indexOf(w) >= 0 || flat.indexOf(w) >= 0) push(w, '욕설·비속어');
      });
      RES.forEach(function (r) { if (r.re.test(s1)) push(String(r.re), r.why); });
      var m = EN_RE.exec(s1);
      if (m) push(m[1], '욕설·비속어');
      return { blocked: hits.length > 0, hits: hits };
    }
    function reasonOf(res) {
      if (!res || !res.blocked) return '';
      var kinds = [];
      res.hits.forEach(function (h) { if (kinds.indexOf(h.why) < 0) kinds.push(h.why); });
      return kinds.join(' · ');
    }
    return { check: check, reasonOf: reasonOf, fold: fold, squash: squash, SAFE: SAFE, PACK: PACK };
  })();
  hqInstallTextGuard();
  HQ_SEX_LINE = '앗, 성적인 농담은 하시면 안 돼요! 여긴 주식 이야기하는 회의실이니까 우리 편하게 다른 이야기 해요 😊';
  HQ_BAD_LINE = '앗, 욕설이나 비방은 하시면 안 돼요! 기분 좋게 이야기 나눠요 😊';
  hqGuideAt = 0; hqSpamAt = 0; hqGuideLine = '';
document.addEventListener('click', function (e) {
    var d = e.target.closest('[data-gdel]');
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    if (!adminMode()) { hqToast('👑 관리자 모드에서만 삭제할 수 있습니다', 'warn'); return; }
    hqGuardDelete(d.getAttribute('data-gdel'));
  });
  filters = document.getElementById('filters');
filters.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip');
    if (chip) {
      setTagFilter(chip.getAttribute('data-tag'));
      render(); return;
    }
    if (e.target.closest('#authorChip')) {
      filterAuthor = null; syncAuthors(); render();
    }
  });
document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-author]');
    if (!b) return;
    var key = b.getAttribute('data-author');
    filterAuthor = (filterAuthor === key) ? null : key;
    syncAuthors(); render();
  });
  input = document.getElementById('input');
  sendBtn = document.getElementById('send');
});
