/* ChoKo QUANT 가상사옥 — hq_chat_ai
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   hq-ai(Gemini) 실시간 · 결재 안건 등록 · 브리핑 지시
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── hq-ai 실시간 Gemini 두뇌 — 호출·상황 요약 ────────────────────────
     · 초코퀀트 임직원 1~2명이 각자의 전문 관점으로 답한다(서버 시스템 프롬프트).
     · 프론트는 최근 대화 8건 + 현재 시황·스캐너 수치(context)를 함께 보낸다.
     · 서버·네트워크가 안 되면 null 을 돌려주고, 부르는 쪽이 기존 스마트 답변으로 폴백한다. */
  function hqAIUrl() { return SB_URL + '/functions/v1/hq-ai'; }   /* SB_URL 은 아래 라이브 섹션에서 채워진다 */
    var HQ_AI_OK;                 // 한 번 완전히 실패하면 이 세션에서는 다시 시도하지 않는다
    var HQ_STAFF_N;                 /* 본사 대회의실 정규 인원 7명(회장 1 + 임원 6) — 2026-12-01 #33672 */
  /* hq-ai sender 이름 → 좌석 id. 공백·호칭 변형('수석고문'·'QA팀장'·'알바1'·'알바 1호' 등)을
     모두 같은 사람으로 정규화한다 — 이름이 어긋나 다른 사람 머리에 지시선이 꽂히는 일을 막는다. */
    var HQ_STAFF_KEY;
    var HQ_STAFF_NORM;
  
  function hqStaffKey(name) {
    var raw = String(name || '').trim();
    if (!raw) return '';
    if (HQ_STAFF_KEY[raw]) return HQ_STAFF_KEY[raw];
    var n = raw.replace(/\s+/g, '');
    return HQ_STAFF_NORM[n] || HQ_STAFF_NORM[n.replace(/님$/, '')] || '';
  }

  function hqPickText(p) {
    if (!p) return '-';
    return (p.name || p.sym || '') + '(' + (p.sym || '') + ') ' + (p.price || '') +
      (p.change ? ' ' + p.change : '') + (p.score ? ' 점수 ' + p.score : '') +
      (p.state ? ' ' + p.state : '');
  }

  /* ── 🎯 검색기 전체 기준표 · 역할 범위 — 2026-12-01 안건 #1 (회장님 지시 #36117·#36145)
     · 대회의실 AI 임직원은 각자 역할 안에서 답한다 — 그중 **수석 고문만** 검색기의 모든 전략·성향·예외
       경우의 수(안정/공격 × 추세/스윙 · 극단 공포 예외 · 계좌 슬롯 · 보조 타점)를 종합해 설명할 수 있다.
     · 윤성 님처럼 "공포 구간에 사도 되나"를 물으면 "100일선 아래라 무조건 안 된다"로 끝내지 않고
       극단 공포 예외(QQQ RSI(2) < 5)와 성향·전략별 기준까지 함께 짚게 한다(2026-11-30 23:34 대회의실 답변 보정).
     · hq-ai 는 이 값을 [실시간 데이터](context)로 받는다. 서버가 context 를 4000자로 자르므로 **맨 앞**에 붙인다. */
  function hqScopeNote() {
    return '[검색기 기준표 · 2026-12-01 갱신 · 답변에 우선 적용] '
      + '① 안정형×추세형: QQQ 100일선 위 정상 진입 · 극단 공포 예외 QQQ RSI(2) < 5 면 진입 허용 · 청산일 RSI(2) < 15 는 하루 보류 · 샹들리에 트레일 청산. '
      + '② 안정형×스윙형: QQQ 200일선 위 또는 같은 극단 공포 예외에서 저가 눌림 매수 · 손절 -10% · 손절 후 10거래일 재진입 금지 · +5% 이상 뒤 20일선 2일 연속 이탈 청산. '
      + '③ 공격형×추세형: 추세형 규칙 + 6M 모멘텀 Top 5 를 50:50 블렌드. '
      + '④ 공격형×스윙형: 손절 -15% · 재진입 대기 0일 · 시장 필터와 극단 공포 예외는 ②와 같다. '
      + '⑤ 계좌 슬롯: 집중 1 · 분산 3 · 분산 10종목(이 3가지가 전부) / 보조 타점: W쌍바닥 · VCP · 삼각수렴 · 다이버전스 · 거래량 돌파 · 6M 모멘텀 · 승률 70%+. '
      + '[역할 범위] ①~⑤를 넘나들며 검색기 전체 경우의 수를 종합해 설명하는 사람은 대회의실 "수석 고문" 한 명뿐이다. '
      + '다른 AI 직원(운영팀장·개발팀장·디자이너·알바)과 전략실 개별 고문은 자기 담당만 답한다. 대회의실 QA 담당은 외부 Dot이며, Gemini는 QA 팀장·ChatGPT·Dot을 대신해 발언하거나 안건을 내지 않는다. '
      + '[답변 지침] 공포 구간 매수처럼 시장 필터가 걸린 질문에 "QQQ 100일선 아래라 무조건 안 된다"로만 답하지 말고, 극단 공포 예외(QQQ RSI(2) < 5)와 ①~④ 중 질문에 해당하는 기준을 함께 짚어 설명한다(전부 나열하지는 않는다).';
  }

  /* 지금 시황·스캐너 수치를 프롬프트용 텍스트로 압축한다 */
  function hqContext(text) {
    var out = [];
    var W = window.CKQ_WALL;
    if (W) {
      var q = W.qqq || {}, fg = W.fg || {};
      out.push('기준일 ' + (W.asOf || '') + ' · 공포탐욕 ' + (fg.score != null ? fg.score + '(' + (fg.rating || '') + ')' : '-') +
        ' · QQQ ' + (q.last != null ? q.last + ' (' + (q.chg >= 0 ? '+' : '') + ((q.chg * 100) || 0).toFixed(2) + '%), 100일선 ' +
          (q.above100 ? '위' : '아래') + ', 200일선 ' + (q.above200 ? '위' : '아래') + ', ' + (q.regime || '') : '-') +
        (W.macro ? ' · 미10년 ' + (W.macro.us10y || '-') + '% · 연방금리 ' + (W.macro.fed || '-') + '%' : ''));
      if (W.picks) {
        out.push('추세 1위 ' + hqPickText(W.picks.trend) + ' / 스윙 1위 ' + hqPickText(W.picks.swing));
      }
    }
    var S = window.CKQ_SCAN;
    if (S && S.tickers) {
      var up = String(text || '').toUpperCase();
      var hit = [];
      Object.keys(S.tickers).forEach(function (t) {
        var d = S.tickers[t];
        if (hit.length >= 4) return;
        if (up.indexOf(t) >= 0 || (d.n && String(text).indexOf(d.n) >= 0)) hit.push(t);
      });
      if (!hit.length) {
        hit = Object.keys(S.tickers)
          .filter(function (t) { return S.tickers[t].ts != null; })
          .sort(function (a, b) { return (parseFloat(S.tickers[b].ts) || 0) - (parseFloat(S.tickers[a].ts) || 0); })
          .slice(0, 8);
        if (hit.length) out.push('[스캐너 상위(추세점수순)]');
      } else {
        out.push('[질문에 나온 종목 스캐너값]');
      }
      hit.forEach(function (t) {
        var d = S.tickers[t];
        out.push('- ' + t + ' ' + (d.n || '') + ': 현재가 ' + (d.p || '-') + ', 등락 ' + (d.c || '-') +
          ', 추세점수 ' + (d.ts || '-') + ' ' + (d.tst || '') + ', 스윙점수 ' + (d.ws || '-') + ' ' + (d.wst || ''));
      });
      if (S.asOf) out.push('(스캐너 기준일 ' + S.asOf + ')');
    }
    return out.join('\n').slice(0, 5000);
  }

  /* 최근 대화 8건 — 화면에 보이는 순서대로 이름·본문만 */
  function hqHistory() {
    var all = MSGS.concat(extra), out = [];
    for (var i = all.length - 1; i >= 0 && out.length < 8; i--) {
      var m = all[i];
      if (!m || m.type) continue;
      var p = PEOPLE[m.a];
      var who = m.a === 'me' ? MY_NAME : (p ? p.name : '');
      if (!who || !m.x) continue;
      out.unshift({ sender: who, text: String(m.x).slice(0, 220) });
    }
    return out;
  }

  /* hq-ai 호출 — 성공하면 [{ a(key), x(text), name }] 배열, 실패하면 null */
    var hqBusy;
  function hqBusyNote(on) {
    hqBusy = !!on;
    var el = document.getElementById('typingNote');
    if (!el) return;
    if (on) {
      el.innerHTML = '<svg class="ic"><use href="#ic-chat"/></svg><b>직원들이 답변 정리 중…</b>';
      el.classList.add('on');
    } else if (!el.querySelector('.typing-note b')) {
      el.classList.remove('on'); el.innerHTML = '';
    }
  }
  function hqAskAI(text) {
    if (!HQ_AI_OK || typeof fetch !== 'function') return Promise.resolve(null);
    try { hqBusyNote(true); } catch (e) {}
    var body = {
      message: String(text).slice(0, 1200),
      /* 🎖️ 2026-12-01 #35733 — 저장된 LIVE.myRole 대신 **지금 계산한 직함**을 보낸다
         (회장 본인은 '회장' — AI 가 '박지훈 사원님'으로 부르지 않는다) */
      roleHint: (typeof hqRoleNow === 'function') ? hqRoleNow() : (LIVE.myRole || '사원'),
      /* 🗣️ 호칭 규칙 — 박지훈 회장님만 '회장님', 게스트는 '{이름} {직급}님' */
      guest: !hqChair(),
      userName: String(lbName() || MY_NAME || '게스트').slice(0, 14),
      userRank: String((typeof hqRoleNow === 'function') ? hqRoleNow() : hqRankOf()).slice(0, 8),
      history: hqHistory(),
      /* 채용한 AI 팀원·전공 기법 — hq-ai 시스템 컨텍스트에 실제로 반영된다 */
      crew: (window.CKQ_CREW && window.CKQ_CREW.count) ? window.CKQ_CREW : null,
      context: hqScopeNote() + '\n' + hqContext(text) + ' ' + ((window.CKQ_CREW && window.CKQ_CREW.context) || '')
    };
    var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 26000) : null;
    var done = function () { if (timer) clearTimeout(timer); try { hqBusyNote(false); } catch (e) {} };
    return fetch(hqAIUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SB_KEY, 'Authorization': 'Bearer ' + SB_KEY },
      body: JSON.stringify(body),
      signal: ctl ? ctl.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error('hq-ai ' + res.status);
      return res.json();
    }).then(function (data) {
      /* 응답은 배열(구버전) 또는 { replies, agenda, screen }(신버전) 둘 다 받는다 */
      var arr = Array.isArray(data) ? data : (data && Array.isArray(data.replies) ? data.replies : []);
      var out = [], agenda = [], screen = null;
      arr.slice(0, 6).forEach(function (r) {   /* 발표 인원 2명 제한 해제 */
        var name = String(r && r.sender || '').trim();
        var key = hqStaffKey(name);
        var tg = aiTags(r && r.text);
        var txt = tg.text.replace(/\s+/g, ' ').trim();
        try { if (typeof hqFixCallout === 'function') txt = hqFixCallout(txt); } catch (eF) {}
        tg.agenda.forEach(function (a) { if (!a.owner) a.owner = name; agenda.push(a); });
        if (tg.screen) screen = tg.screen;
        if (key && txt) out.push({ a: key, name: name, x: txt.slice(0, 400) });
      });
      if (data && !Array.isArray(data)) {
        (Array.isArray(data.agenda) ? data.agenda : []).forEach(function (a) {
          var t = String(a && a.title || '').replace(/\s+/g, ' ').trim();
          if (t) agenda.push({ title: t.slice(0, 90), summary: String(a.summary || '').slice(0, 240), owner: String(a.owner || '').trim() });
        });
        if (data.screen && data.screen.open) {
          /* 서버(hq-ai v11)가 내려준 브리핑 제목·부제·핵심 불릿·출처를 그대로 살린다 */
          screen = {
            open: true,
            title: String(data.screen.title || '').replace(/\s+/g, ' ').trim().slice(0, 60),
            subtitle: String(data.screen.subtitle || '').replace(/\s+/g, ' ').trim().slice(0, 120),
            bullets: (Array.isArray(data.screen.bullets) ? data.screen.bullets : [])
              .map(function (x) { return String(x || '').replace(/\s+/g, ' ').trim(); }).filter(Boolean).slice(0, 5),
            sources: (Array.isArray(data.sources) ? data.sources : (Array.isArray(data.screen.sources) ? data.screen.sources : []))
              .map(function (x) { return String((x && (x.title || x.uri)) || x || '').replace(/\s+/g, ' ').trim(); }).filter(Boolean).slice(0, 4),
            slide: Number(data.screen.slide) || 0,
            note: String(data.screen.note || '').replace(/\s+/g, ' ').trim().slice(0, 200)
          };
        }
      }
      /* 같은 제목 안건은 한 번만 */
      var seenAg = {}, uniq = [];
      agenda.forEach(function (a) {
        var k = String(a.title || '').replace(/\s+/g, '');
        if (!k || seenAg[k]) return;
        seenAg[k] = 1; uniq.push(a);
      });
      agenda = uniq.slice(0, 3);
      if (!out.length && !agenda.length && !screen) return null;
      out.agenda = agenda;
      out.screen = screen;
      return out;
    }).then(function (v) { done(); return v; }).catch(function () { done(); return null; });
  }

  /* AI 답변 본문에 섞인 [결재안건: 제목 | 요약] · [스크린: 0|1] 태그를 뽑아낸다.
     구조화 JSON(agenda·screen)이 없어도 태그만으로 결재 안건·브리핑 스크린이 동작하게 하는 안전망. */
  function aiTags(txt) {
    var s = String(txt || ''), agenda = [], screen = null;
    var re = /\[\s*결재\s*안건\s*[:：]?\s*([^\]|｜]+?)\s*(?:[|｜]\s*([^\]]+?))?\s*\]/g;
    var m;
    while ((m = re.exec(s))) {
      var title = String(m[1] || '').trim(), sum = String(m[2] || '').trim();
      if (title) agenda.push({ title: title, summary: sum });
    }
    if (agenda.length) s = s.replace(re, ' ');
    var rs = /\[\s*스크린\s*(?:[:：]\s*([0-9]+))?\s*\]/g;
    var ms = rs.exec(s);
    if (ms) {
      screen = { open: true, slide: ms[1] ? Number(ms[1]) : 0, note: '' };
      s = s.replace(rs, ' ');
    }
    return { text: s.replace(/\s{2,}/g, ' ').trim(), agenda: agenda, screen: screen };
  }

  /* AI 답변이 늦거나 실패하면 쓰는 기존 로컬 답변(키워드 라우팅) */
  function hqLocalTurns(text) {
    var who = routeSpeakers(text).filter(function (k) { return k !== 'qa'; }), out = [];
    if (!who.length) who = ['choko'];
    who.forEach(function (k, i) {
      var msg = (i === 0) ? smartReply(k, text)
              : (matchReply(k, text) || (k === 'choko' ? nextOf(ACK_GENERIC, 'ack-gen') : HONEST));
      out.push({ a: k, name: (PEOPLE[k] && PEOPLE[k].name) || '초코', x: hqTone(msg) });
    });
    return albaProxyTurns(out);
  }

  function nowLabel() {
    var d = new Date(), h = d.getHours(), m = ('0' + d.getMinutes()).slice(-2);
    var ap = h < 12 ? '오전' : '오후';
    h = h % 12; if (h === 0) h = 12;
    return ap + ' ' + h + ':' + m;
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* 연달아 답할 때 앞사람 말풍선이 바로 사라지지 않도록 — 발언 사이 최소 3.5초 텀(큐 순차 출력) */
    var lastSpokeAt;
  async function holdSpeechGap() {
    if (!lastSpokeAt) return;
    var left = 3500 - (Date.now() - lastSpokeAt);
    if (left > 0) await sleep(left);
  }

  /* Dot 호명은 같은 대화창에서만 처리하고, 일반 채팅 또는 Gemini 답변에 섞지 않는다. */
  var dotBridgeBusy = false;
  function dotAddressed(text) {
    var x = String(text || '').trim();
    var qaAddress = /^@?(?:닷\s*\(gpt\)|chatgpt\s*\((?:닷|dot)\)|dot|qa(?:\s*팀장)?|큐에이(?:\s*팀장)?)(?:님)?(?=$|[\s,.;!?：:])[\s,.;!?：:]*/i;
    if (qaAddress.test(x)) return x.replace(qaAddress, '').trim();
    if (!/(?:^|[\s@,.;!?：:])닷(?:님)?(?=$|[\s,.;!?：:])/.test(x)) return null;
    return x.replace(/^@?닷(?:님)?[\s,.;!?：:]*/, '').trim();
  }
  function dotBridgeLine(text) {
    var el = document.getElementById('dotBridgeLine');
    if (el) { el.hidden = !text; el.classList.toggle('on', !!text); el.textContent = text || ''; }
  }
  var DOT_ACCESS_STORAGE = 'ckq.dot.invite-access.v1';
  var dotAccessMemo = null, dotInviteReady = null, dotChecking = false;
  var dotInviteRejected = false, dotInviteUnavailable = false;
  function dotAccessValid(record) {
    return !!(record && /^ds1_[a-f0-9]{64}$/.test(record.access || '') && Date.parse(record.expires_at) > Date.now());
  }
  function dotReadAccess() {
    if (dotAccessValid(dotAccessMemo)) return dotAccessMemo.access;
    try {
      var rec = JSON.parse(localStorage.getItem(DOT_ACCESS_STORAGE) || 'null');
      if (dotAccessValid(rec)) { dotAccessMemo = rec; return rec.access; }
    } catch (e) {}
    return '';
  }
  function dotForgetAccess() {
    dotAccessMemo = null;
    try { localStorage.removeItem(DOT_ACCESS_STORAGE); } catch (e) {}
  }
  function dotAcceptInvite() {
    if (dotInviteReady) return dotInviteReady;
    dotInviteReady = (async function () {
      // The shared Supabase URL/key are assigned by a later callback in __HQ_BOOT.
      // Wait for the synchronous boot queue before consuming the one-time URL token.
      await Promise.resolve();
      var token = typeof window.ckqTakeDotInvite === 'function' ? window.ckqTakeDotInvite() : '';
      if (!token) return;
      try {
        var grant = await dotBridgeCall(null, {action:'redeem_invite',invite:token});
        if (!dotAccessValid(grant)) throw new Error('invalid');
        dotAccessMemo = {access:grant.access,expires_at:grant.expires_at};
        try { localStorage.setItem(DOT_ACCESS_STORAGE, JSON.stringify(dotAccessMemo)); } catch (e) {}
        dotBridgeLine('닷이 연결됐어요. 이제 같은 기기에서 로그인 없이 부를 수 있어요.');
      } catch (e) {
        dotInviteRejected = !!(e && e.message === 'invite_invalid');
        dotInviteUnavailable = !dotInviteRejected;
        if (!dotReadAccess()) dotBridgeLine(dotInviteRejected
          ? '이 초대 링크는 만료됐거나 이미 사용됐어요. 유효한 초대 링크가 필요해요.'
          : '닷 연결을 시작하지 못했어요. 잠시 뒤 원래 초대 링크를 다시 열어 주세요.');
      } finally { token = ''; }
    })();
    return dotInviteReady;
  }
  async function dotBridgeCredential() {
    await dotAcceptInvite();
    var access = dotReadAccess();
    if (access) return {access:access};
    /* Already-authorized devices remain usable; no form or new sign-in call. */
    try {
      var auth = LIVE && LIVE.client && LIVE.client.auth;
      var holder = auth ? await auth.getSession() : null;
      var session = holder && holder.data && holder.data.session;
      if (session && session.access_token) return {jwt:session.access_token};
    } catch (e) {}
    return null;
  }
  async function dotBridgeCall(cred, data) {
    var headers = {apikey:SB_KEY,'Content-Type':'application/json'}, payload = Object.assign({}, data);
    if (cred && cred.access) payload.access = cred.access;
    else if (cred && cred.jwt) headers.authorization = 'Bearer ' + cred.jwt;
    var res = await fetch(SB_URL + '/functions/v1/dot-qa-bridge', {
      method:'POST', headers:headers, body:JSON.stringify(payload), cache:'no-store'
    });
    var reply = await res.json();
    if (!res.ok) throw new Error(reply.error || 'unavailable');
    return reply;
  }
  function dotBridgeSubmit(value) {
    var text = dotAddressed(value);
    if (text === null) return false;
    var bridge = document.getElementById('dotBridgeLine');
    if (!bridge || bridge.getAttribute('data-dot-bridge') !== 'on') {
      dotBridgeLine('Dot 직접 연결은 준비 중입니다. 이 메시지는 GitHub이나 Gemini로 보내지 않았어요.');
      return true;
    }
    if (!text) { dotBridgeLine('Dot에게 건넬 말도 같이 적어 주세요. 예: 닷님 안녕하세요'); return true; }
    if (text.length > 600) { dotBridgeLine('Dot에게 보내는 내용은 600자 이내로 적어 주세요.'); return true; }
    if (dotBridgeBusy || dotChecking) { dotBridgeLine('앞서 보낸 말의 답을 확인하고 있어요.'); return true; }
    dotChecking = true;
    dotBridgeCredential().then(function (cred) {
      dotChecking = false;
      if (!cred) {
        dotBridgeLine(dotInviteRejected ? '이 초대 링크는 만료됐거나 이미 사용됐어요. 유효한 초대 링크가 필요해요.'
          : dotInviteUnavailable ? '닷 연결을 시작하지 못했어요. 잠시 뒤 원래 초대 링크를 다시 열어 주세요.'
          : '이 기기는 아직 닷과 연결되지 않았어요. 닷 초대 링크를 한 번 열어 주세요.');
        return;
      }
      ckConfirm('아래 내용은 기존 <b>공개 GitHub PR #11</b>을 거쳐 Dot에게 전달됩니다. 개인정보나 인증정보는 보내지 마세요.<br><br>'
      + esc(text).replace(/\n/g, '<br>'), async function () {
      if (dotBridgeBusy) return;
      dotBridgeBusy = true;
      try {
        var sent = await dotBridgeCall(cred, {action:'submit', text:text, public_confirmed:true});
        if (input.value.trim() === String(value).trim()) { input.value = ''; input.style.height = ''; }
        if (typeof hqDotChatBubble === 'function') hqDotChatBubble('me', String(value).trim());
        dotBridgeLine('Dot에게 전달했어요. 답을 기다리는 중입니다.');
        for (var i = 0; i < 18; i++) {
          await new Promise(function (resolve) { setTimeout(resolve, 8500); });
          var result = await dotBridgeCall(cred, {action:'status', request_id:sent.request_id, comment_id:sent.comment_id, ticket:sent.ticket});
          if (result.status === 'answered') {
            if (typeof hqDotChatBubble === 'function') {
              hqDotChatBubble('qa', result.reply);
              dotBridgeLine('');
            } else dotBridgeLine('Dot: ' + result.reply);
            return;
          }
        }
        dotBridgeLine('아직 Dot의 답이 오지 않았어요. 요청은 GitHub에 남아 있습니다.');
      } catch (err) {
        var reason = String(err && err.message || '');
        if (reason === 'unsafe_or_unconfirmed') dotBridgeLine('민감한 내용이 감지되어 전송하지 않았어요. 개인정보나 링크를 빼고 다시 적어 주세요.');
        else if (reason === 'rate_limit') dotBridgeLine('게스트 질문은 5분 간격, 하루 3회까지 가능해요.');
        else if (reason === 'not_allowed' || reason === 'sign_in' || reason === 'invite_required') {
          if (cred.access) dotForgetAccess();
          dotBridgeLine('이 기기의 닷 연결이 만료됐거나 승인되지 않았어요. 새 초대 링크가 필요합니다.');
        } else if (reason === 'setup_required') dotBridgeLine('닷 전달 경로가 잠시 닫혀 있어요. 이번 질문은 게시하지 않았어요.');
        else dotBridgeLine('연결 상태를 확인하지 못했어요. 중복을 막기 위해 같은 내용은 바로 다시 보내지 마세요.');
      } finally { dotBridgeBusy = false; }
      }, {ok:'공개 테스트 전송', warn:true});
    }).catch(function () {
      dotChecking = false;
      dotBridgeLine('닷 연결을 확인하지 못했어요. 이번 질문은 보내지 않았어요.');
    });
    return true;
  }
  function submitHQComposer(text) {
    if (!hqAcceptPlayerText(text, input)) return;
    if (typeof hqPrivateSubmit === 'function' && hqPrivateSubmit(text)) return;
    if (!dotBridgeSubmit(text)) send(text);
  }
  function send(text) {
    text = (text || '').trim();
    if (!text || !hqAcceptPlayerText(text)) return;
    if (typeof hqPrivateSubmit === 'function' && hqPrivateSubmit(text)) return;
    var tag = detect(text);
    extra.push({ a:'me', t:nowLabel(), tag:tag, x:text });
    input.value = '';
    input.style.height = '';
    if (filterAuthor) { filterAuthor = null; syncAuthors(); }
    if (filterTag !== 'all' && filterTag !== tag) setTagFilter('all');
    render();
    /* 📱 2026-12-05 — 전송 직후 모바일에서 화면이 위로 튕기지 않게 스크롤만 정리(강제 0 금지) */
    try { if (window.__ckqSettleScroll) window.__ckqSettleScroll(); } catch (e0) {}
    queue = queue.then(function () { return simulate(text, tag); }).catch(function () {});
  }
  async function simulate(text, tag) {
    /* ① 실시간 Gemini(hq-ai)에게 묻는다 — 가장 알맞은 담당 1~2명이 각자 관점으로 답
       ② 서버·네트워크가 안 되면 기존 키워드 라우팅 답변으로 폴백
       ③ 답변과 함께 온 결재안건·브리핑 스크린 지시를 실제 화면에 반영한다 */
    var raw = await hqAskAI(text);
    var aiAgenda = ((raw && raw.agenda) || []).filter(function (item) {
      var owner = String(item && item.owner || '').trim();
      return hqStaffKey(owner) !== 'qa' && !/^(?:닷|Dot|ChatGPT)(?:님)?$/i.test(owner);
    });
    var aiScreen = (raw && raw.screen) ? raw.screen : null;
    var turns = (raw || []).filter(function (turn) { return turn && turn.a !== 'qa'; });
    if (!turns.length && !aiAgenda.length) turns = hqLocalTurns(text);
    /* 🎫 게스트 발언은 결재 안건·실행으로 절대 올리지 않는다(회장님 전용) */
    if (!hqChair()) aiAgenda = [];
    /* 알바 3인 답변 → 담당 팀장이 대리 발표 */
    turns = albaProxyTurns(turns).filter(function (turn) { return turn && turn.a !== 'qa'; });
    for (var k = 0; k < turns.length; k++) {
      var person = turns[k].a, msg = hqTone(turns[k].x);
      typing.push({ a: person });
      render();
      var wait = k ? 420 : (620 + Math.min(msg.length * 14, 1100));
      await sleep(wait);
      await holdSpeechGap();
      typing = typing.filter(function (t) { return t.a !== person; });
      extra.push({ a: person, t: nowLabel(), tag: tag, x: msg });
      lastSpokeAt = Date.now();
      render();
      /* 회의실 접속자 모두에게 같은 답변이 보이도록 hq_messages에도 남긴다 */
      liveInsertRow(msg, 'staff', turns[k].name || (PEOPLE[person] && PEOPLE[person].name));
      await sleep(160);
    }
    /* ④ 결재 안건 — 2026-11-30 회장님 지시(#31416)
       "안건 올릴게 있으면 나한테 안건말하고 올려도 되는지 승인받아"
       → AI 가 스스로 [결재안건]을 붙여 등록하지 않는다. 먼저 채팅으로 제안하고,
         회장님이 "안건 올려"라고 답했거나 직접 지시했을 때만 결재함에 등록한다. */
    if (agendaAskedYes(text) && hqChair()) {
      await sleep(240);
      AGENDA_PROP.forEach(function (a) { registerAgenda(a); });
      AGENDA_PROP = [];
    } else if (aiAgenda.length && hqChair()) {
      await sleep(260);
      agendaPropose(aiAgenda);
    }
    /* ⑤ 직원이 브리핑을 설명하겠다고 하면 → 브리핑 스크린을 실제로 내린다 */
    if (aiScreen && aiScreen.open) { await sleep(220); aiShowScreen(aiScreen); }
    if (guests.length && Math.random() < 0.7) {
      var g = guests[Math.floor(Math.random() * guests.length)];
      await sleep(420);
      typing.push({ a: g.key });
      render();
      await sleep(1150);
      await holdSpeechGap();
      typing = typing.filter(function (t) { return t.a !== g.key; });
      extra.push({ a: g.key, t: nowLabel(), tag: tag, x: nextOf(GUEST_LINES, 'guest-' + g.key) });
      lastSpokeAt = Date.now();
      render();
    }
  }

  /* ── 📋 AI "안건 올려" → 실제 결재 안건 등록 ─────────────────══════
     · 회의록 결재함에 agenda 플래그로 바로 뜨고 ✅ 승인 / ❌ 반려 버튼이 붙는다.
     · hq_messages 에 role='decision' 으로 남겨 다른 접속자 화면에도 실시간 전파된다.
     · 같은 제목·같은 본문 안건은 두 번 올리지 않는다. */
  /* 알바 3인의 답은 좌우 3:3 임원(팀장)이 대리 발표한다 — 대회의실에서 알바 자리는 없다 */
    var ALBA_PROXY;
  function albaProxyTurns(turns) {
    if (!turns || !turns.length) return turns;
    return turns.map(function (t) {
      var p = t && ALBA_PROXY[t.a];
      if (!p) return t;
      var nm = (PEOPLE[p.k] && PEOPLE[p.k].name) || p.nm;
      var who = '알바 ' + String(t.a).slice(-1) + '호';
      var x = String(t.x || '');
      var lead = x.indexOf('대신') >= 0 ? '' : who + '가 살펴본 내용, 제가 대신 말씀드립니다. ';
      return { a: p.k, name: nm, x: lead + x };
    });
  }
  /* 📋 안건 제안 보관함 — AI 가 제안만 하고 아직 결재함에 올리지 않은 안건 */
    var AGENDA_PROP;
  /* 회장님 발언이 '안건을 올려도 된다'는 승인인지 — 명시적 지시/승인만 true */
  function agendaAskedYes(text) {
    var s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s) return false;
    if (/안\s*올려|올리지\s*마|하지\s*마|취소|반려|나중에|보류/.test(s)) return false;
    if (!/(안건|결재|상정|품의)/.test(s)) return false;
    return /(올려|올리|상정|등록|승인|오케이|ㅇㅋ|그래|해줘|해 줘|진행|좋아)/.test(s);
  }
  /* AI 가 찾은 안건을 결재함에 바로 올리지 않고, 채팅으로 '올릴까요?' 승인 요청만 남긴다 */  function agendaPropose(items) {
    AGENDA_PROP = (items || []).slice(0, 3).map(function (a) {
      return { title: String(a && a.title || '').replace(/\s+/g, ' ').trim().slice(0, 90),
               summary: String(a && a.summary || '').replace(/\s+/g, ' ').trim().slice(0, 240),
               owner: String(a && a.owner || '').trim() };
    }).filter(function (a) { return !!a.title; });
    if (!AGENDA_PROP.length) return;
    AGENDA_PROP.forEach(function (a, i) {
      var who = hqStaffKey(a.owner) || 'choko';
      var line = '회장님, ' + (AGENDA_PROP.length > 1 ? '(' + (i + 1) + ') ' : '')
        + '이 내용을 결재 안건으로 올릴까요? — '
        + oneLine(a.title, 60) + (a.summary ? ' (' + oneLine(a.summary, 70) + ')' : '')
        + ' 올려 주시면 결재함에 올리겠습니다.';
      extra.push({ a: who, t: nowLabel(), tag: 'general', kind: 'chat', x: line });
      liveInsertRow(line, 'staff', (PEOPLE[who] && PEOPLE[who].name) || '초코');
    });
    lastSpokeAt = Date.now();
    try { render(); } catch (e) {}
    hqToast('📋 결재 안건은 회장님 승인 후에만 올라갑니다 — "안건 올려"라고 답해 주세요', 'ok');
  }
  /* 🧪 검증용 내부 훅 — 승인 판정·대기 안건 수 (화면에는 영향 없음) */
  
  /* ══ 📋 2026-12-02 회장님 지시 — 임직원이 하루 1건씩 결재함에 안건을 올린다 ══════
     · 예전에는 회장님이 직접 시켜야만 [결재안건] 이 올라와, 평소 결재함이 `📋 0` 으로 비어 있었다.
     · 지금은 **KST 하루 1회** 임직원 4명(수석 고문 · 개발팀장 · 운영팀장 · 디자이너)이
       날짜 순번대로 돌아가며 실제 업무 안건(시황 리스크 · 개발 · 운영 · 디자인)을 하나 상정한다.
     · 같은 날 중복 상정 금지 — ① 이 기기 localStorage 날짜표 ② 오늘 자 안건(수동 포함) 존재
       ③ 서버 hq_messages(role=decision)에 오늘 [결재안건] 이 이미 있음(다른 기기) — 세 겹으로 막는다.
     · 회장님이 직접 올리는 기존 안건 기능과 충돌하지 않는다(같은 결재함·같은 카운터를 쓴다). */
    var DAILY_AG_KEY, DAILY_AG_LAST;
  function dailyAgendaDay() {
    try { if (typeof quizToday === 'function') return quizToday(); } catch (e) {}
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  /* 오늘 시황을 안건 요약에 그대로 인용한다 — '의미 있는' 안건이 되도록 실제 수치를 쓴다 */
  function dailyAgendaMarket() {
    try {
      var W = window.CKQ_WALL;
      if (!W) return '';
      var q = W.qqq || {}, fg = W.fg || {};
      var s = 'QQQ ' + (q.last != null ? q.last : '-') + ' · 100일선 ' + (q.above100 ? '위' : '아래')
        + ' · 200일선 ' + (q.above200 ? '위' : '아래');
      if (fg.score != null) s += ' · 공포탐욕 ' + fg.score + (fg.rating ? '(' + fg.rating + ')' : '');
      return s;
    } catch (e) { return ''; }
  }
  /* 결재 안건 로테이션 8종 — AI가 Dot 명의로 자동 상정하지 않는다. */
  function dailyAgendaTemplates() {
    var mkt = dailyAgendaMarket();
    var m = mkt ? mkt + ' — ' : '';
    return [
      { owner: '수석 고문', title: '시황 리스크 점검 — QQQ 100·200일선 구간 대응',
        summary: m + '안정형 추세 진입 여부와 극단 공포 예외(QQQ RSI(2) < 5) 적용 기준을 오늘도 같은 기준표로 확인합니다.' },
      { owner: '개발팀장', title: '개발 — 대회의실 LIVE 1위 TV 와이드 모니터 교체',
        summary: '모바일 벽면 TV를 검은 베젤 와이드 모니터로 바꾸고, 이름이 길면 왼쪽으로만 확장되는지 3개 CSS 파일에서 대조합니다.' },
      { owner: '운영팀장', title: '운영 — 미창업 사원 일급 · 퀴즈 리워드 밸런스 조정',
        summary: '일급 25 G/일 · 퀴즈 300 G 기준으로 창업(팀장 · 5,000 G)까지 걸리는 일수를 실측해 조정안을 올립니다.' },
      { owner: '디자이너', title: '디자인 — 명패 · 아바타 실사 톤 2차 통일 시안',
        summary: '명패 금테와 실사 아바타의 조도·명암을 6개 방에서 같은 톤으로 맞춘 시안 3종을 준비했습니다.' },
      { owner: '수석 고문', title: '전략실 — 스윙 손절 -10% · 재진입 10거래일 유지 검증',
        summary: '최근 6개월 구간에서 손절폭·재진입 대기 규칙을 바꿨을 때 승률과 MDD가 어떻게 달라지는지 비교합니다.' },
      { owner: '개발팀장', title: '개발 — 시뮬 1·3·6·12개월 최신 시세 재생성',
        summary: '시세 기준일과 시뮬 종료일이 어긋나면 순위표 수익이 틀어집니다 — 재생성 후 네 구간 종료일을 대조합니다.' },
      { owner: '운영팀장', title: '운영 — AI 팀원 운용액(총순자산 2.6~6배) 점검',
        summary: '팀원 손익이 회사 총순자산과 어긋나지 않는지 시뮬 4구간에서 대조하고 보정치를 제안합니다.' },
      { owner: '디자이너', title: '디자인 — 게스트룸 첫 3분 화면 밀도 정리',
        summary: '입장 직후 꼭 보여야 할 4개 버튼과 최근 대화 높이를 겹침 없이 다시 맞추는 시안을 올립니다.' }
    ];
  }
  /* 날짜 순번으로 오늘의 안건 1건을 고른다(같은 날 = 같은 사람·같은 안건) */
  function dailyAgendaPick(day) {
    var T = dailyAgendaTemplates();
    if (!T.length) return null;
    var t = Date.parse(day + 'T00:00:00');
    var n = isFinite(t) ? Math.floor(t / 86400000) : 0;
    var idx = ((n % T.length) + T.length) % T.length;
    var it = T[idx];
    return { title: it.title, summary: it.summary, owner: it.owner, day: day, daily: true };
  }
  /* 오늘 안건이 이미 있나 — 이 기기 날짜표 + 오늘 자 안건(수동 등록 포함) */
  function dailyAgendaDone(day) {
    try { if (localStorage.getItem(DAILY_AG_KEY) === day) return true; } catch (e) {}
    var hit = false;
    MSGS.concat(extra).forEach(function (m) { if (m && m.agenda && m.day === day) hit = true; });
    return hit;
  }
  function dailyAgendaStamp(day) { DAILY_AG_LAST = day; try { localStorage.setItem(DAILY_AG_KEY, day); } catch (e) {} }
  /* 다른 기기(회장님 PC·폰)에서 이미 오늘 안건을 올렸으면 중복 상정하지 않는다 — 읽기 전용 GET */
  function dailyAgendaServerHas(day, cb) {
    cb = cb || function () {};
    try {
      if (typeof fetch !== 'function' || typeof SB_URL === 'undefined' || !SB_URL) return cb(false);
      fetch(SB_URL + '/rest/v1/hq_messages?select=text,created_at&role=eq.decision&order=created_at.desc&limit=24',
        { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Cache-Control': 'no-cache' } })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (rows) {
          var has = false;
          (rows || []).forEach(function (row) {
            var txt = String(row && row.text || '');
            if (txt.indexOf('[결재안건]') < 0) return;
            var d = null;
            try { d = new Date(row.created_at); } catch (e) { d = null; }
            if (!d || isNaN(d.getTime())) return;
            var k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
            if (k === day) has = true;
          });
          cb(has);
        })
        .catch(function () { cb(false); });
    } catch (e) { cb(false); }
  }
  /* 하루 1회 상정 — 회장님 기기에서만 돈다(안건·결재는 회장님 전용 규칙 그대로) */
  function dailyAgendaTick() {
    var chair = false;
    try { chair = hqChair(); } catch (e) { chair = false; }
    if (!chair) return false;
    var day = dailyAgendaDay();
    if (dailyAgendaDone(day)) { dailyAgendaStamp(day); return false; }
    var item = dailyAgendaPick(day);
    if (!item) return false;
    dailyAgendaServerHas(day, function (has) {
      if (has) { dailyAgendaStamp(day); return; }
      if (dailyAgendaDone(day)) return;
      var wk = hqStaffKey(item.owner);
      var who = (PEOPLE[wk] && PEOPLE[wk].name) || item.owner;
      if (registerAgenda(item)) {
        dailyAgendaStamp(day);
        hqToast('📋 ' + who + ' — 오늘의 결재 안건이 올라왔습니다 · 회의록 결재함에서 확인하세요', 'ok');
        try { refreshAgendaPill(); } catch (e) {}
        try { updateBStage(); } catch (e) {}
      }
    });
    return true;
  }

  function registerAgenda(item) {
    /* 📋 안건·결재·실행은 **박지훈 회장님 전용** — 게스트 발언은 절대 안건이 되지 않는다 */
    if (!hqChair()) return false;
    var title = String(item && item.title || '').replace(/\s+/g, ' ').trim().slice(0, 90);
    if (!title) return false;
    var sum = String(item && item.summary || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    var who = hqStaffKey(item && item.owner) || 'choko';
    var nm = (PEOPLE[who] && PEOPLE[who].name) || '초코';
    var line = '[결재안건] ' + title + (sum ? ' — ' + sum : '');
    /* 🗓️ 안건이 올라온 날짜 — 오늘 자 안건이 있으면 임직원 자동 상정을 건너뛰는 단일 표식.
       수동(회장님 직접) 안건도 날짜를 남겨 '하루 1건' 규칙이 한 곳에서 지켜진다. */
    var day = String(item && item.day || '');
    if (!day) { try { day = (typeof quizToday === 'function') ? quizToday() : ''; } catch (e) { day = ''; } }
    var dup = false;
    MSGS.concat(extra).forEach(function (m) {
      if (!m || !m.agenda) return;
      if (String(m.x || '').indexOf(title) < 0) return;
      /* 날짜가 붙은 안건은 같은 날 것끼리만 중복 — 로테이션 제목이 다른 날 또 나올 수 있다 */
      if (item && item.day && m.day && m.day !== item.day) return;
      dup = true;
    });
    if (dup) return false;
    extra.push({ a: who, t: nowLabel(), tag: 'general', kind: 'chat', x: line, agenda: true,
                 day: day, daily: !!(item && item.daily) });
    lastSpokeAt = Date.now();
    render();
    try { if (typeof updateCounts === 'function') updateCounts(); } catch (e) {}
    liveInsertRow(line, 'decision', nm);
    hqToast('📋 결재 안건 등록 — ' + oneLine(title, 34) + ' · 회의록 결재함에서 ✅ 승인 / ❌ 반려', 'ok');
    return true;
  }

  /* ── 📺 직원·고문의 브리핑 지시 → 프론트 브리핑 스크린 자동 오픈 ─────────
     · hq-ai v11 이 screen:{open,title,subtitle,bullets,note} 를 내리면 →
       AI 가 검색·정리한 제목·부제·핵심 불릿을 'AI 브리핑' 슬라이드(맨 앞)로 그린다.
     · title·bullets 가 없는 옛 응답은 기존대로 slide(0=시황, 1=리그) + note 만 쓴다. */
  /* 브리핑 스크린 공개 훅 — 회의실 안 도구·검증에서 같은 화면을 띄울 때 쓴다 */
  
  function aiShowScreen(spec) {
    if (typeof hqPrivateScope === 'function' && hqPrivateScope()) return;
    if (typeof openScreen !== 'function') return;
    var b = aiBriefOf(spec);
    if (b) {
      AI_BRIEF = b;
      try {
        openScreen();
        pmIdx = 0;
        renderScreen();
      } catch (e) {}
      return;
    }
    var i = Number(spec && spec.slide);
    if (!isFinite(i) || i < 0) i = 0;
    try {
      openScreen();
      var list = screenSlides();
      pmIdx = Math.max(0, Math.min(i, list.length - 1));
      renderScreen();
      var note = String(spec && spec.note || '').replace(/\s+/g, ' ').trim();
      if (note) {
        var meta = document.getElementById('pmMeta');
        if (meta) meta.textContent = '대회의실 프레젠테이션 · ' + oneLine(note, 120);
      }
    } catch (e) {}
  }
  /* hq-ai screen → 슬라이드 객체 (제목·불릿이 하나도 없으면 null) */
  function aiBriefOf(spec) {
    var clean = function (v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); };
    var title = clean(spec && spec.title, 48);
    var sub = clean(spec && spec.subtitle, 90);
    var bullets = (spec && Array.isArray(spec.bullets) ? spec.bullets : [])
      .map(function (x) { return clean(x, 150); }).filter(Boolean).slice(0, 5);
    var note = clean(spec && spec.note, 200);
    var sources = (spec && Array.isArray(spec.sources) ? spec.sources : [])
      .map(function (x) { return clean(x, 90); }).filter(Boolean).slice(0, 4);
    if (!title && !bullets.length) return null;
    return { k: 'ai', title: title, sub: sub, bullets: bullets, note: note, sources: sources, t: nowLabel() };
  }

  
  
  
  
  



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  HQ_AI_OK = true;
  HQ_STAFF_N = 7;   /* 🏛️ 2026-12-01 #33672 — 대회의실은 회장 1 + 임원 6 = 7명. 참석 표시 = 7 + 접속 게스트 */
  HQ_STAFF_KEY = {
    '초코': 'choko', '수석 고문': 'advisor', '디자이너': 'designer', 'QA 팀장': 'qa', 'ChatGPT(닷)': 'qa', 'ChatGPT(닷)님': 'qa', '닷(GPT)': 'qa', '닷(GPT)님': 'qa',
    '개발팀장': 'dev', '운영팀장': 'ops', '알바 1호': 'alba1', '알바 2호': 'alba2', '알바 3호': 'alba3'
  };
  HQ_STAFF_NORM = (function () {
    var m = {};
    Object.keys(HQ_STAFF_KEY).forEach(function (k) { m[k.replace(/\s+/g, '')] = HQ_STAFF_KEY[k]; });
    /* 흔한 호칭·축약 변형까지 같은 좌석으로 */
    m['고문'] = 'advisor'; m['수석고문님'] = 'advisor'; m['고문님'] = 'advisor';
    m['QA'] = 'qa'; m['qa'] = 'qa'; m['큐에이'] = 'qa'; m['QA팀장님'] = 'qa';
    m['개발'] = 'dev'; m['개발팀장님'] = 'dev'; m['개발자'] = 'dev';
    m['운영'] = 'ops'; m['운영팀장님'] = 'ops';
    m['초코대표'] = 'choko'; m['대표'] = 'choko';
    m['디자인'] = 'designer'; m['디자이너님'] = 'designer';
    m['알바1'] = 'alba1'; m['알바일호'] = 'alba1';
    m['알바2'] = 'alba2'; m['알바이호'] = 'alba2';
    m['알바3'] = 'alba3'; m['알바삼호'] = 'alba3';
    return m;
  })();
try { window.__ckqStaffKey = function (n) { return hqStaffKey(n); }; } catch (e) {}
  hqBusy = false;
  lastSpokeAt = 0;
  ALBA_PROXY = {
    alba1: { k: 'designer', nm: '디자이너' },
    alba2: { k: 'dev', nm: '개발팀장' },
    alba3: { k: 'advisor', nm: '수석 고문' }
  };
  AGENDA_PROP = [];
  DAILY_AG_KEY = 'ckq.hq.daily.agenda.v1';
  DAILY_AG_LAST = '';
  /* 하루 1건 임직원 결재 안건 — 부팅 직후 1회 + 5분마다(날짜가 바뀌면 그 날 1건) */
  setTimeout(function () { try { dailyAgendaTick(); } catch (e) {} }, 2400);
  setInterval(function () { try { dailyAgendaTick(); } catch (e) {} }, 300000);
  try {
    window.ckqDailyAgenda = {
      day: function () { return dailyAgendaDay(); },
      pick: function (d) { return dailyAgendaPick(d || dailyAgendaDay()); },
      done: function (d) { return dailyAgendaDone(d || dailyAgendaDay()); },
      tick: function () { return dailyAgendaTick(); },
      reset: function () { try { localStorage.removeItem(DAILY_AG_KEY); } catch (e) {} }
    };
  } catch (e) {}
try {
    window.ckqAgenda = {
      asked: function (t) { return agendaAskedYes(t); },
      pending: function () { return AGENDA_PROP.slice(); }
    };
  } catch (e) {}
try { window.ckqShowScreen = function (spec) { return aiShowScreen(spec); }; } catch (e) {}
try { dotAcceptInvite(); } catch (e) {}
// A send tap in the mobile office must not take focus away from the keyboard.
function keepOfficeComposerFocus(e) {
  if (!e.cancelable || (typeof e.button === 'number' && e.button !== 0)) return;
  if (document.activeElement !== input || !window.matchMedia('(max-width: 900px)').matches) return;
  if (typeof hqPrivateScope === 'function' && hqPrivateScope() === 'office') e.preventDefault();
}
sendBtn.addEventListener('pointerdown', keepOfficeComposerFocus, { passive: false });
sendBtn.addEventListener('mousedown', keepOfficeComposerFocus);
sendBtn.addEventListener('click', function () { submitHQComposer(input.value); });
input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitHQComposer(input.value); }
  });
input.addEventListener('input', function () {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 132) + 'px';
  });
document.getElementById('quick').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-say]');
    if (!b) return;
    var text = b.getAttribute('data-say');
    if (typeof hqPrivateScope === 'function' && hqPrivateScope()) return;
    submitHQComposer(text);
  });
document.getElementById('pinned').addEventListener('click', function () {
    var d = document.querySelector('.meetdiv');
    if (!d) return;
    var cr = chat.getBoundingClientRect(), dr = d.getBoundingClientRect();
    chat.scrollTo({ top: chat.scrollTop + dr.top - cr.top - 8, behavior: 'smooth' });
  });
});
