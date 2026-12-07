/* ChoKo QUANT 가상사옥 — hq_meetroom
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   내 회의실(시세·결론카드·무대·구매·회의 실행·hq-ai 회의·방 전환) · AI 대표 시뮬 · 초기화 · 이벤트 연결
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ══════════════════════════════════════════════════════════════════════════
     🏢 내 회사 전용 회의실 (2026-11-30 · 라이브)
     · 본사 대회의실(main)과 역할을 분리한다: 본사는 본사 직원·게스트의 광장,
       내 회의실은 내가 고용한 AI 팀원 · 💼 비서 · 🎯 고문만 소집한다.
     · 상점 5종(C/B/A/S/SS)을 **사무실 1:1 전용**으로 팔고(내 사무실과 짝지어진 것만 구매),
       사무실을 옮기면 이전 회의실은 💸 매각(구매가 70% 회수)하고 새 사무실의 회의실을 정가로 산다.
       관리자(올오픈) 모드에서도 이 1:1 규칙은 예외가 아니다(#35136·#35147).
       실제 소집 인원은 `min(사무실 정원, 회의실 소집 상한)` 을 지킨다.
     · 회의실의 값은 % 버프가 아니라 **결론 카드 · 규칙 고정 · 회의록** 이다.
     · 결론 카드와 발언은 hq-ai Edge Function(mode:'meeting' · Gemini)이 만든다 —
       안건·소집 명단(전공·아이템 버프)·실시간 시세(CKQ_WALL·CKQ_SCAN)·보유·규칙 초안을 보내고,
       인물별 발언 + 교차검증 반대 의견 + 구조화된 결론 카드를 돌려받는다.
     · 네트워크·서버가 실패했을 때만 이 기기의 규칙 엔진(CKQ_SCAN·CKQ_WALL)으로 폴백하고,
       화면 카드에 그 사실을 표시한다.
     ══════════════════════════════════════════════════════════════════════════ */
    var MEET_ROOMS;
    var MEET_TOPICS;
  /* 😄 회의실 농담 — 인물 성격별 한 마디. 결론 카드의 수치·손절 규칙과는 완전히 분리한다.
     (2026-11-30 회장님 추가 요청: "회의시간에 딱딱하지 않게 약간의 농담도 추가") */
    var MEET_QUIPS;
    var MEET_SEC_QUIPS;
    var MEET_ADV_QUIPS;
  function meetPick(arr, seed) {
    if (!arr || !arr.length) return '';
    var h = 0, s = String(seed || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
    return arr[h % arr.length];
  }
    var MEET_TROPHY;
    var MEET_RUN;
    var MEET_BUYING;
    var MEET_GUEST;

  function meetState() {
    if (!SHOP.meet || typeof SHOP.meet !== 'object') SHOP.meet = {};
    var s = SHOP.meet;
    if (typeof s.grade !== 'string') s.grade = '';
    /* 2026-12-01 — 회의실 '보유'를 따로 기록한다(매각·중복 회수 방지). 옛 지갑은 지금 등급을 보유로 이관. */
    if (!s.owned || typeof s.owned !== 'object') { s.owned = {}; if (s.grade) s.owned[s.grade] = 1; }
    if (typeof s.topic !== 'string' || !MEET_TOPICS[s.topic]) s.topic = 'hold';
    if (typeof s.sym !== 'string') s.sym = '';
    if (!Array.isArray(s.invite)) s.invite = [];
    if (typeof s.inviteTouched !== 'boolean') s.inviteTouched = false;
    if (!Array.isArray(s.minutes)) s.minutes = [];
    if (!Array.isArray(s.watch)) s.watch = [];
    if (!Array.isArray(s.guestbook)) s.guestbook = [];
    if (!s.trophies || typeof s.trophies !== 'object') s.trophies = {};
    if (typeof s.pub !== 'string' || ['private', 'observe', 'public'].indexOf(s.pub) < 0) s.pub = 'private';
    if (typeof s.day !== 'string') s.day = '';
    if (!s.used || typeof s.used !== 'object') s.used = {};
    if (typeof s.meets !== 'number') s.meets = hqNum(s.meets);
    if (typeof s.hits !== 'number') s.hits = hqNum(s.hits);
    if (typeof s.streak !== 'number') s.streak = hqNum(s.streak);
    if (typeof s.best !== 'number') s.best = hqNum(s.best);
    if (!s.card || typeof s.card !== 'object') s.card = null;
    if (typeof s.applied !== 'string') s.applied = '';
    if (!s.pin || typeof s.pin !== 'object') s.pin = null;
    if (!Array.isArray(s.log)) s.log = [];
    return s;
  }
  function meetToday() { try { return ck4Today(); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  function meetRoomBy(k) {
    for (var i = 0; i < MEET_ROOMS.length; i++) if (MEET_ROOMS[i].k === k) return MEET_ROOMS[i];
    return null;
  }
  /* 🏢 회의실 5종 = 사무실 5단계 1:1 (2026-12-01 회장님 확정 #32197 · #32209)
     · 내 사무실에 짝지어진 전용 회의실 **1개만** 구매·사용할 수 있다.
     · 사무실을 업그레이드하면 이전 사무실의 회의실은 이월되지 않는다 — 새 사무실의 회의실을 새로 산다.
     · 관리자 모드는 기존 규칙대로 모든 회의실을 열어 준다(검수·시뮬용). */
  function meetOfficeKey() { var k = String(SHOP.office || ''); return (k && k !== 'default') ? k : 'garage'; }
  function meetRoomOffice(r) { return (r && r.off) || 'garage'; }
  function meetOfficeNmOf(k) {
    for (var i = 0; i < OFFICES.length; i++) if (OFFICES[i].k === k) return OFFICES[i].em + ' ' + OFFICES[i].nm;
    return k;
  }
  function meetOfficeNm(r) { return meetOfficeNmOf(meetRoomOffice(r)); }
  function meetOwnRoom() {
    var k = meetOfficeKey();
    for (var i = 0; i < MEET_ROOMS.length; i++) if (meetRoomOffice(MEET_ROOMS[i]) === k) return MEET_ROOMS[i];
    return null;
  }
  function meetRoom() {
    if (!SHOP.company) return null;
    var r = meetOwnRoom();
    return r && meetRoomOwned(r.k) ? r : null;
  }
  function meetOfficeGrade() {
    var g = HQ_RULES && HQ_RULES.grade && HQ_RULES.grade.office ? HQ_RULES.grade.office[SHOP.office || 'default'] : null;
    return g == null ? 1 : g;
  }
  function meetNeedOk(r) {
    if (!r) return true;
    /* 🏛️ 2026-12-01 #35136·#35147 — 관리자(올오픈) 모드의 자동 우회를 없앴다.
       예전에는 adminMode() 면 상위 등급 회의실(B·A·S·SS)이 잠기지 않고 그대로 사져서,
       ‘내 사무실 1:1 전용’ 규칙이 관리자 기기에서만 깨졌다.
       이제 누구든(관리자 포함) **내 사무실과 짝지어진 전용 회의실만** 살 수 있다.
       관리자 테스트는 사무실을 먼저 그 등급으로 옮겨서 한다(올오픈 → 사무실 전부 보유 상태). */
    return meetRoomOffice(r) === meetOfficeKey();
  }
  function meetCap() {
    var r = meetRoom();
    if (!r) return 0;
    return Math.max(0, Math.min(crewCap(), r.cap));
  }
  var MEET_DAILY_CARDS = 3;
  function meetUsedToday() {
    var s = meetState(), d = meetToday();
    return hqNum(s.used && s.used[d]);
  }
  function meetCardsLeft() {
    var r = meetRoom();
    if (!r) return 0;
    return Math.max(0, r.cards - meetUsedToday());
  }
  function meetCrewAll() {
    return crewPeople().map(function (p) {
      var c = crewInfo(p.role) || {};
      return { kind: 'crew', id: p.id, nm: personName(p), role: c.nm || p.role, img: crewFaceOf(p.id), p: p };
    });
  }
  function meetStaffFixed() {
    var out = [], st = secState();
    if (st.emp && secInfo(st.emp)) {
      var s = secInfo(st.emp);
      out.push({ kind: 'sec', id: st.emp, nm: s.nm, role: '💼 전담 비서', img: secFace(st.emp) });
    }
    advHired().forEach(function (a) {
      out.push({ kind: 'adv', id: a.id, nm: a.nm, role: '🎯 전략 고문', img: advFace(a.id) });
    });
    return out;
  }
  function meetAllMembers() { return meetStaffFixed().concat(meetCrewAll()); }
  /* 👥 2026-12-02 회장님 지시 — 비서·고문의 '항상 참석' 강제를 없애고 **전원 개별 선택**.
     · s.invite = 선택된 멤버 id 목록(비서·고문·팀원 공통), s.inviteTouched = 사용자가 직접 고른 뒤 true.
     · 고르기 전(기본)에는 예전과 같게 비서·고문부터 정원까지 자동으로 앉힌다. */
  function meetInviteIds() {
    var s = meetState(), all = meetAllMembers(), ids = {}, out = [];
    (s.invite || []).forEach(function (id) { ids[id] = 1; });
    all.forEach(function (m) { if (ids[m.id]) out.push(m.id); });
    return out;
  }
  function meetAdvisorInviteMax() { return 3; }
  function meetLimitInvited(members, cap) {
    if (cap <= 0) return [];
    var out=[],advisors=0;
    for (var i=0; i<members.length && out.length<cap; i++) {
      var m=members[i];
      if (m.kind==='adv' && advisors>=meetAdvisorInviteMax()) continue;
      if (m.kind==='adv') advisors++;
      out.push(m);
    }
    return out;
  }
  function meetDefaultInvite() {
    return meetLimitInvited(meetAllMembers(),meetCap()).map(function (m) { return m.id; });
  }
  function meetInvited() {
    var s = meetState(), cap = meetCap();
    if (!cap) return [];
    var all = meetAllMembers();
    if (s.inviteTouched) {
      var selected = new Set(meetInviteIds());
      all = all.filter(function (m) { return selected.has(m.id); });
    }
    return meetLimitInvited(all,cap);
  }

  /* ── 시세·보유 데이터 (검색기와 같은 오리진의 로컬 스냅샷) ─────────────── */
  function meetScanMap() {
    var x = window.CKQ_SCAN;
    return (x && x.tickers) ? x.tickers : {};
  }
  function meetWall() { return window.CKQ_WALL || {}; }
  function meetPct(v) {
    var n = hqNum(v);
    return (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function meetTick(t) {
    t = String(t || '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 6);
    if (!t) return null;
    var sc = meetScanMap()[t], wall = meetWall(), q = wall.qqq || {}, fg = wall.fg || {};
    if (sc) {
      return { sym: t, nm: sc.n || t, price: hqNum(sc.p), chg: String(sc.c || ''),
        trend: hqNum(sc.ts), tst: String(sc.tst || ''), swing: hqNum(sc.ws), wst: String(sc.wst || ''),
        src: '스캐너', fg: hqNum(fg.score), rating: String(fg.rating || ''), regime: String(q.regime || ''),
        above100: !!q.above100 };
    }
    if (t === 'QQQ' && hqNum(q.last)) {
      return { sym: 'QQQ', nm: 'QQQ (나스닥100 ETF)', price: hqNum(q.last),
        chg: q.chg != null ? meetPct(hqNum(q.chg) * 100) : '',
        trend: q.above100 ? 58 : 44, tst: q.above100 ? '100일선 위' : '100일선 아래',
        swing: q.above200 ? 54 : 40, wst: q.above200 ? '200일선 위' : '200일선 아래',
        src: '시장', fg: hqNum(fg.score), rating: String(fg.rating || ''), regime: String(q.regime || ''),
        above100: !!q.above100 };
    }
    return null;
  }
  function meetCandidates(n) {
    var sc = meetScanMap(), arr = [];
    Object.keys(sc).forEach(function (t) {
      var x = sc[t] || {};
      arr.push({ sym: t, nm: x.n || t, price: hqNum(x.p), ts: hqNum(x.ts), ws: hqNum(x.ws) });
    });
    arr.sort(function (a, b) { return (b.ts + b.ws) - (a.ts + a.ws); });
    return arr.slice(0, n || 6);
  }
  function meetHolds() { try { return ck4Snap() || {}; } catch (e) { return {}; } }
  function meetAgenda() {
    var s = meetState(), topic = s.topic, out = { topic: topic, title: MEET_TOPICS[topic] || '자유 주제', syms: [], note: '' };
    var holds = Object.keys(meetHolds());
    var cands = meetCandidates(6);
    if (topic === 'hold') {
      if (holds.length) { out.syms = holds.slice(0, 3); }
      else if (cands.length) { out.syms = [cands[0].sym]; out.note = '검색기 모의투자에 보유 종목이 없어 대표 후보로 대체했습니다.'; }
    } else if (topic === 'scan') {
      out.syms = cands.slice(0, 3).map(function (x) { return x.sym; });
    } else if (topic === 'rebalance') {
      out.syms = holds.slice(0, 3);
      cands.forEach(function (x) {
        if (out.syms.length < 3 && out.syms.indexOf(x.sym) < 0) out.syms.push(x.sym);
      });
      if (!holds.length) out.note = '보유 종목이 없어 신규 후보 비교로 진행합니다.';
    } else {
      out.syms = [String(s.sym || 'QQQ').toUpperCase()];
    }
    return out;
  }

  /* ── 결론 카드 계산 — 규칙 엔진 (hq-ai 실패 시 폴백 · AI 카드의 수치 초안) ── */
  function meetClamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function meetBuildCard() {
    var room = meetRoom();
    if (!room) return null;
    var ag = meetAgenda();
    var picks = [];
    ag.syms.forEach(function (t) {
      var x = meetTick(t);
      if (x && x.price > 0) picks.push(x);
    });
    if (!picks.length) return null;
    var holds = meetHolds();
    picks.sort(function (a, b) {
      var sa = a.trend * 0.6 + a.swing * 0.4 + (holds[a.sym] ? 4 : 0);
      var sb = b.trend * 0.6 + b.swing * 0.4 + (holds[b.sym] ? 4 : 0);
      return sb - sa;
    });
    var t = picks[0], held = holds[t.sym] || null;
    var score = Math.round(t.trend * 0.6 + t.swing * 0.4);
    var fgPull = t.fg ? (50 - t.fg) * 0.16 : 0;
    var conf = meetClamp(Math.round(44 + (score - 48) * 0.95 + fgPull), 38, 86);
    var action, weight, note = ag.note;
    if (held) {
      if (score >= 62) { action = '추가'; }
      else if (score >= 45) { action = '보유'; }
      else { action = '축소'; }
    } else {
      if (score >= 58) { action = '매수'; }
      else { action = '보유'; note = (note ? note + ' ' : '') + '점수가 진입 기준(58) 아래라 비중 0%로 관찰합니다.'; }
    }
    if (action === '보유' && !held) weight = 0;
    else if (action === '축소') weight = 5;
    else weight = meetClamp(Math.round((score - 38) / 4) * 5, 5, 25);
    var chgPct = Math.abs(parseFloat(String(t.chg).replace(/[^0-9.\-]/g, '')) || 0);
    var vol = meetClamp(0.044 + chgPct / 100 * 1.9, 0.045, 0.095);
    var entry = Math.round(t.price * 100) / 100;
    var stop = Math.round(t.price * (1 - vol) * 100) / 100;
    var target = Math.round(t.price * (1 + vol * 2.2) * 100) / 100;
    var marketLine = '공포·탐욕 ' + (t.fg ? t.fg.toFixed(1) : '—') + ' (' + (t.rating || '—') + ') · QQQ '
      + (t.above100 ? '100일선 위' : '100일선 아래') + (t.regime ? ' · ' + t.regime : '');
    var tickLine = t.sym + ' 추세 ' + t.trend + ' (' + (t.tst || '—') + ') · 스윙 ' + t.swing + ' (' + (t.wst || '—') + ')'
      + (t.chg ? ' · 오늘 ' + t.chg : '');
    var posLine;
    if (held) {
      var q = hqNum(held.q), avg = hqNum(held.avg);
      var roi = avg > 0 ? (t.price / avg - 1) * 100 : 0;
      posLine = '보유 ' + q + '주 · 평단 ' + hqUSD(avg) + ' · 평가 ' + (roi >= 0 ? '+' : '') + roi.toFixed(1) + '%';
    } else {
      posLine = '모의투자 보유 없음 — 회장님 기준대로 분할 없이 단일 진입/청산으로 검증';
    }
    var dissent;
    if (!t.above100) dissent = '지수가 100일선 아래입니다. 반등 확인 전 추격 매수는 금지 — 손절가 이탈 시 바로 청산해야 합니다.';
    else if (held && score < 55) dissent = '평단 대비 힘이 약합니다. 물타기 금지 — 비중을 늘리지 말고 손절가부터 지키십시오.';
    else if (t.fg && t.fg < 35) dissent = '공포 구간의 반등은 되돌림이 잦습니다. 진입은 하되 비중을 절반으로 줄이는 쪽이 안전합니다.';
    else dissent = '점수는 과거 데이터입니다. 실적 발표·거시 이벤트 전이라면 진입을 하루 미루는 것도 방법입니다.';
    var reasons = [marketLine, tickLine, posLine];
    var roster = meetInvited().map(function (m) { return m.nm; });
    var card = {
      id: 'mc' + Date.now().toString(36), day: meetToday(), ts: new Date().toISOString(),
      topic: ag.topic, title: ag.title, sym: t.sym, nm: t.nm, action: action, weight: weight,
      entry: entry, stop: stop, target: target, conf: conf, reasons: reasons, dissent: dissent,
      roster: roster, cross: room.cross, srcs: room.src, note: note || '', score: score,
      market: { fg: t.fg, rating: t.rating, above100: t.above100, regime: t.regime },
      brief: [
        '시장: ' + marketLine,
        '종목: ' + tickLine,
        '판단: ' + action + ' · 비중 ' + weight + '% · 손절 ' + hqUSD(stop) + ' · 목표 ' + hqUSD(target)
      ],
      acts: [
        '다음 정산에서 ' + hqUSD(stop) + ' 이탈 여부 점검',
        action === '보유' && !held ? '점수 58 회복 시 재상정' : '목표 ' + hqUSD(target) + ' 도달 시 익절 검토'
      ]
    };
    return card;
  }

  function meetStatements(card) {
    /* 👥 2026-12-02 — 소집된 사람만 발언한다(비서·고문도 선택에서 빠지면 말하지 않는다) */
    var out = [], invited = meetInvited();
    var crew = invited.filter(function (m) { return m.kind === 'crew'; });
    var sec = null, adv = null;
    invited.forEach(function (m) { if (m.kind === 'sec' && !sec) sec = m; if (m.kind === 'adv' && !adv) adv = m; });
    var held = !!meetHolds()[card.sym];
    if (sec) out.push({
      who: sec.nm, kind: 'sec', seat: sec.id,
      role: '비서 · 안건 정리',
      text: '안건 「' + card.title + '」 정리했습니다 — ' + card.sym + ' ' + card.nm + '. 참석 ' + card.roster.length
        + '명 · 근거 ' + card.srcs + '건 · 교차검증 ' + card.cross + '회로 진행합니다.'
        + (card.note ? ' ' + card.note : '') + '  ' + meetPick(MEET_SEC_QUIPS, card.id + 'sec')
    });
    var linesByRole = {
      analyst: '이평선·일목 기준 ' + card.sym + ' 추세 ' + card.score + '점 — ' + (card.action === '축소' ? '추세가 꺾여 비중 축소가 맞습니다.' : '정배열이면 눌림에서 담는 쪽입니다.'),
      value: '실적·밸류로 보면 오늘 가격은 ' + (card.market.above100 ? '추세 구간' : '조정 구간') + ' — 손절가를 먼저 정하고 들어가야 합니다.',
      candle: '캔들로는 ' + (card.action === '매수' ? '장악형 자리가 나왔습니다. 다음 봉 시가가 관건입니다.' : '윗꼬리 부담이 있어 추격은 피하겠습니다.'),
      scout: 'RSI·VCP 스윙 관점 ' + card.sym + ' — 목표 ' + hqUSD(card.target) + '까지 열려 있지만 손절 ' + hqUSD(card.stop) + '가 먼저입니다.',
      macro: '거시는 공포·탐욕 ' + (card.market.fg ? card.market.fg.toFixed(1) : '—') + ' — 지수 방향이 확인될 때까지 비중을 줄이는 게 맞습니다.',
      factor: '팩터 점수는 ' + card.score + '점. 같은 섹터에서 더 싼 종목이 있으면 교체가 낫습니다.',
      risk: '리스크 한도부터 — 비중 ' + card.weight + '%, 손절 ' + hqUSD(card.stop) + '. 이 선을 넘으면 기계적으로 자릅니다.',
      data: '데이터상 ' + card.sym + ' 거래량은 평균 수준입니다. 급등 추격 근거는 약합니다.',
      pm: '포트폴리오 관점에서 ' + (held ? '이미 보유 중이니 추가는 한 번만' : '신규 진입은 한 종목만') + ' 가져가십시오.',
      intern1: '선배들 말씀대로 손절선만 지키면 크게 다칠 일은 없어 보입니다.',
      intern2: '차트 화면에서 ' + card.sym + '가 아직 20일선 위라 추세는 살아 있습니다.',
      intern3: '저는 반대입니다 — 오늘 변동폭이 커서 시가 진입은 위험해 보입니다.'
    };
    var used = {};
    crew.forEach(function (m) {
      if (out.length >= 7) return;
      var base = crewBaseKey(m.p && m.p.role) || (m.p && m.p.role) || '';
      var txt = linesByRole[base] || (linesByRole[m.p && m.p.role]) || (crewInfo(m.p && m.p.role) || {}).say
        || '제 전공 기준으로는 ' + card.sym + ' ' + card.action + ' 의견에 동의합니다.';
      if (used[base]) txt = '같은 팀 관점에서 한 번 더 — ' + txt;
      used[base] = 1;
      var quip = meetPick(MEET_QUIPS[base] || MEET_QUIPS[m.p && m.p.role] || [], card.id + m.id);
      if (quip) txt += '  ' + quip;
      out.push({ who: m.nm, kind: 'crew', seat: m.id, role: m.role, text: txt });
    });
    if (adv) out.push({
      who: adv.nm, kind: 'adv', seat: adv.id,
      role: '고문 · 교차검증 (반대 의견 필수)',
      text: '교차검증했습니다. ' + card.action + ' 방향은 데이터와 맞습니다. ' + meetPick(MEET_ADV_QUIPS, card.id + 'adv')
        + ' 반대 의견 — ' + card.dissent
    });
    return out;
  }

  /* ── 화면 그리기 ─────────────────────────────────────────────────────── */
  function meetOtherOwned(k) {
    return MEET_ROOMS.filter(function (r) { return r.k !== k && meetRoomOwned(r.k); });
  }
  function meetRoomNames(rooms) {
    return rooms.map(function (r) { return r.nm; }).join(', ');
  }
  function meetPurchaseStatus(r) {
    var adm = adminMode(), cost = adm ? 0 : hqNum(r.price);
    var owned = meetRoomOwned(r.k), mine = meetNeedOk(r);
    var company = !!SHOP.company;
    var others = company && mine && !owned ? meetOtherOwned(r.k) : [];
    var balance = shopBalance();
    var lack = !owned && company && mine && !others.length && !adm && cost > balance + 1e-9;
    return { owned: owned, mine: mine, company: company, others: others, lack: lack, cost: cost, balance: balance,
      ok: company && mine && !owned && !others.length && !lack };
  }
  function meetRoomCardHTML(r) {
    var st = meetPurchaseStatus(r), on = st.company && st.mine && st.owned;
    var label, cls = '', tip = r.feat;
    if (on) { label = '사용 중'; cls = ' on'; }
    else if (st.owned) {
      label = '보유 중'; cls = ' on';
      tip = '매각하지 않고 해당 사무실로 돌아가면 추가 결제 없이 사용할 수 있습니다. · ' + r.feat;
    } else if (!st.company) { label = '🔒 회사 설립 후 해금'; cls = ' lock'; }
    else if (!st.mine) {
      label = '🔒 사무실 전용'; cls = ' lock';
      tip = meetOfficeNm(r) + '(으)로 이사하면 열립니다(사무실 1:1 전용) · ' + r.feat;
    } else if (st.others.length) {
      label = '🔒 기존 회의실 매각 필요'; cls = ' lock';
      tip = '보유 중인 ' + meetRoomNames(st.others) + '의 카드에서 ‘매각’을 완료한 뒤 구매하세요. · ' + r.feat;
    } else if (st.lack) { label = '잔액 부족 · ' + hqGold(st.cost) + ' 필요'; cls = ' lack'; }
    else { label = hqGold(st.cost) + ' 구매'; }
    var buffs = [];
    var off = meetRoomOffice(r);
    var advisorCap = advHireLimit(off);
    if (r.profit) buffs.push('수익 +' + r.profit + '%');
    if (r.def) buffs.push('손실방어 +' + r.def + '%');
    buffs.push('충성 +' + r.loyal);
    return '<div class="mrc' + (on ? ' cur' : '') + '" data-mrc="' + r.k + '">'
      + '<div class="mrc-ph"><img alt="" src="' + (ASSETS[r.asset] || '') + '">'
      + '<span class="mrc-badge ' + r.k + '">' + r.k + ' · ' + esc(r.em) + '</span>'
      + (!on && st.mine ? '<span class="mrc-mine">현재 사무실 전용</span>' : '')
      + '<span class="mrc-nm">' + esc(r.nm) + '</span></div>'
      + '<div class="mrc-loc">📍 ' + esc(r.loc) + '</div>'
      + '<div class="mrc-rows">'
      + '<span>소집 <b>' + r.cap + '명</b></span>'
      + '<span>최대 고용 <b>비서 ' + (typeof hqSecHireLimit === 'function' ? hqSecHireLimit(off) : 1) + '명 · 고문 ' + advisorCap + '명</b></span>'
      + '<span>게스트석 <b>' + r.guest + '석</b></span>'
      + '<span>상시 버프 <em>' + esc(buffs.join(' · ')) + '</em></span>'
      + '<span>결론 카드 <b>1일 ' + r.cards + '회</b></span>'
      + '<span>자문 정밀도 <b>' + r.cap + '·' + r.src + '·' + r.cross + '</b></span>'
      + '</div>'
      + (st.owned ? '' : '<div class="mrc-p"><b>' + hqGold(r.price) + '</b></div>')
      + '<button type="button" class="mrc-b' + cls + '"' + (st.ok ? ' data-meetbuy="' + r.k + '"' : ' disabled')
      + ' title="' + escAttr(label + ' — ' + r.nm) + '">'
      + label + '</button>'
      + (st.owned ? '<button type="button" class="mrc-sell" data-meetsell="' + r.k + '" title="구매가 70% 현금 회수">💸 매각 ' + hqGold(meetRoomSellValue(r.k)) + '</button>' : '')
      + '<p class="mrc-tip' + (!st.owned && !st.ok ? ' warn' : '') + '">' + esc(tip) + '</p>'
      + '</div>';
  }
  function paintMeetShop() {
    var grid = document.querySelector('[data-meet-grid]');
    if (!grid) return;
    var cur = meetRoom(), mineR = meetOwnRoom(), offNm = meetOfficeNmOf(meetOfficeKey());
    /* 2026-12-01 — 지금 내 사무실의 전용 회의실이 무엇인지 머리말에서 바로 보이게 한다 */
    var capTxt = cur
      ? '현재 사무실 ' + offNm + ' → 전용 <b>' + cur.k + ' ' + esc(cur.nm) + '</b> · 소집 <b>' + meetCap() + '명</b> = min(사무실 ' + (crewCap() === Infinity ? '∞' : crewCap()) + ', 회의실 ' + cur.cap + ')'
      : '현재 사무실 ' + offNm + ' → 전용 회의실 <b>' + (mineR ? mineR.k + ' · ' + esc(mineR.nm) + ' ' + hqGold(mineR.price) : '—') + '</b>를 사면 열립니다';
    var head = document.getElementById('meetShopSec');
    if (head) {
      var em = head.querySelector('em');
      if (em) em.innerHTML = capTxt;
    }
    grid.innerHTML = MEET_ROOMS.map(meetRoomCardHTML).join('');
  }

  function meetSeatHTML(m, extra) {
    var av = m.img
      ? '<span class="ms-av"><img alt="" src="' + escAttr(m.img) + '" onerror="this.style.display=\'none\'"></span>'
      : '<span class="ms-av ph">' + esc(String(m.nm || '?').slice(0, 1)) + '</span>';
    return '<div class="ms-seat' + (extra || '') + '" data-mseat="' + escAttr(m.id || m.kind) + '">'
      + av + '<b class="ms-nm">' + esc(m.nm) + '</b><i class="ms-rl">' + esc(m.role || '') + '</i></div>';
  }
  function meetSeatPos(i, n) {
    if (n <= 1) return { x: 50, y: 52 };
    var t = i / (n - 1);
    var ang = Math.PI * (1.055 + 0.89 * t);
    return { x: 50 + 41 * Math.cos(ang), y: 58 + 13.5 * Math.sin(ang) };
  }
  /* 📏 2026-12-05 — 하단 띠(dock)의 실제 높이를 재서 전신·이름표의 바닥선(--ms-floor)을 맞춘다.
     띠는 화면 폭에 따라 한 줄/두 줄로 바뀌므로 고정 px 을 쓰지 않는다. */
  function meetSyncFloor() {
    try {
      var st = document.getElementById('meetStage');
      if (!st) return;
      var dk = st.querySelector('.ms-dock');
      if (dk && dk.offsetHeight) st.style.setProperty('--ms-dock-h', Math.round(dk.offsetHeight) + 'px');
    } catch (e) {}
  }
  function meetHireSummary() {
    var secCount = typeof hqSecRoster === 'function' ? hqSecRoster().length : (mySec() ? 1 : 0);
    var secMax = typeof hqSecHireLimit === 'function' ? hqSecHireLimit() : 1;
    return '고용 비서 ' + secCount + '/' + secMax + ' · 고문 ' + advHired().length + '/' + advHireLimit();
  }
  function paintMeetHireSummary() {
    var ppl = document.getElementById('msPeople');
    if (ppl) {
      ppl.textContent = meetHireSummary();
      ppl.title = '비서와 고문의 현재 고용 인원 / 최대 정원';
    }
  }
  function paintMeetStage() {
    var st = document.getElementById('meetStage');
    if (!st) return;
    meetSyncFloor();
    var s = meetState(), room = meetRoom(), lock = document.getElementById('msLock');
    var on = !!room;
    meetStopIfRoomChanged(room);
    if (typeof hqSyncStaffRoomLock === 'function') hqSyncStaffRoomLock(!on);
    if (lock) lock.classList.toggle('on', !on);
    var staffNav = document.getElementById('msStaffNav');
    if (staffNav) staffNav.hidden = !on;
    if (!on) {
      var t = document.getElementById('msLockT'), p = document.getElementById('msLockS'), b = document.getElementById('msLockB');
      if (!SHOP.company) {
        if (t) t.textContent = '회사가 없습니다';
        if (p) p.textContent = '본사 대회의실에서는 개인 팀원을 부를 수 없습니다. 창업 후 상점에서 내 회의실을 사면 내 팀원을 불러 결론 카드를 뽑을 수 있습니다.';
        if (b) b.textContent = '🛍️ 상점에서 창업·회의실 보기';
      } else {
        var mineR0 = meetOwnRoom(), offNm0 = meetOfficeNmOf(meetOfficeKey());
        if (t) t.textContent = mineR0 ? (mineR0.k + ' · ' + mineR0.nm + '을 먼저 구매해 주세요') : '내 회의실을 먼저 준비해 주세요';
        if (p) p.textContent = '현재 사무실 ' + offNm0 + '의 전용 회의실은 '
          + (mineR0 ? mineR0.k + ' · ' + mineR0.nm + ' (' + hqGold(mineR0.price) + ')' : '—')
          + '입니다. 다른 회의실을 보유 중이라면 먼저 매각한 뒤 구매할 수 있습니다.';
        if (b) b.textContent = '🛍️ 상점에서 회의실 보기';
      }
      var bg0 = document.getElementById('msBg');
      if (bg0) bg0.src = ASSETS['office-' + (SHOP.office || 'garage')] || ASSETS.room || '';
      var fgL0 = document.getElementById('msFg');
      if (fgL0 && bg0) fgL0.src = bg0.src;
      var fg0 = document.getElementById('msFigure');
      if (fg0) fg0.hidden = true;
      var ld0 = document.getElementById('msLead');
      if (ld0) ld0.hidden = true;
      var ln0 = document.getElementById('msLeadNm');
      if (ln0) ln0.hidden = true;
      MEET_LEAD_SIG = '';
      paintMeetCompanion(st, null);
      if (window.hqMeetCast) window.hqMeetCast.paint(st,[],null);
      var wh0 = document.getElementById('msWho'); if (wh0) wh0.hidden = true;
      var other0 = document.getElementById('msOtherNm'); if (other0) other0.hidden = true;
      return;
    }
    var bg = ASSETS[room.asset] || ASSETS.room || '';
    var bgEl = document.getElementById('msBg');
    if (bgEl && bgEl.getAttribute('src') !== bg) bgEl.src = bg;
    var fgEl = document.getElementById('msFg');
    if (fgEl && fgEl.getAttribute('src') !== bg) fgEl.src = bg;
    var gEl = document.getElementById('msGrade');
    if (gEl) { gEl.className = 'ms-grade ' + room.k; gEl.textContent = room.k + ' · ' + room.em; }
    var nEl = document.getElementById('msNm');
    if (nEl) nEl.textContent = room.nm;
    var hint = document.getElementById('msHint');
    var list = meetInvited();
    var crewN = list.filter(function (m) { return m.kind === 'crew'; }).length;
    paintMeetHireSummary();
    if (hint) hint.innerHTML = '소집 <b>' + list.length + '/' + meetCap() + '명</b> · 팀원 ' + crewN + ' · 오늘 결론 카드 <b>' + meetCardsLeft() + '/' + room.cards + '</b>';
    paintMeetFigure();
    try { paintMeetLead(); } catch (e) {}
    meetSyncFloor();
  }
  try {
    window.addEventListener('resize', meetSyncFloor, { passive: true });
  } catch (e4) {}

  /* ── 🧍 무대 전신 누끼 ──────────────────────────────────────────────────
     · 💼 비서 · 🎯 고문 = 전용 누끼(secFull/advFull → *-full-transparent.webp)를 그대로 쓴다.
     · AI 팀원 = 2026-11-30 회장님 지시로 만든 **공용 전신 누끼 2종**
       (./assets/crew/crew-m-full-transparent.webp · crew-f-full-transparent.webp)을 쓴다.
       회의실에 들어올 때 사람마다 한 벌을 정해 입장 세션(페이지) 동안 고정한다.
       · 성별은 그 팀원 얼굴 컷(gf-·cf- = 여 / gm-·cm- = 남)에 맞춰 배정한다 —
         얼굴 사진과 서 있는 전신의 성별이 엇갈리면 같은 사람으로 보이지 않는다.
         얼굴 성별을 알 수 없을 때만 동전을 던져 고른다.
       · 공용 컷이 없거나 깨지면 같은 사람의 게스트 의상 전신 컷(FULL_*)으로, 그것도 없으면
         전신 없이(명패만) 둔다.
     · 대표·게스트가 직접 말할 때(seat 없음)는 진행자 전신을 유지한다. */
    var MEET_FULL_FIT;
  /* 팀원의 얼굴 컷 키 — crewFaceOf() 와 똑같은 선택 규칙으로 키만 돌려준다 */
  function meetCrewFaceKey(id) {
    var p = personById(id), k = p ? p.role : id;
    if (k && !CREW_FACE[k] && CREW_FACE[crewBaseKey(k)]) k = crewBaseKey(k);
    if (!k || !CREW_FACE[k]) { p = null; k = null; }
    if (!k) { var c = crewInfo(id) || crewByNm(id); k = c ? c.k : null; }
    if (!k) return '';
    var set = CREW_FACE[k] || CREW_FACE.analyst;
    var idx = (p && p.photo != null) ? Math.abs(hqNum(p.photo)) : 0;
    return set[idx % set.length] || '';
  }
  function meetCrewFull(id) {
    var m = /^g([fm])-([a-z]+)$/.exec(meetCrewFaceKey(id));
    if (!m) return '';
    var map = MEET_FULL_FIT[m[1]] || MEET_FULL_FIT.m;
    return ASSETS[map[m[2]] || ''] || '';
  }
  /* 팀원 공용 전신 — 입장 세션 동안 사람마다 고정
     · 여성은 바지('f') · 스커트('f2') · 미니스커트('f3') 3종 중 입장할 때 하나를 골라 그 세션 내내 유지한다.
     · 남성은 'm' 한 종. 사람마다 달라서 회의실에 여러 명이 서도 같은 옷이 겹치지 않는다. */
    var MEET_CREW_SEX;
    var MEET_CREW_IMG;
    var MEET_F_LOOKS;
  function meetCrewSex(id) {
    var k = 'p:' + String(id || '?');
    if (!MEET_CREW_SEX[k]) {
      var fk = meetCrewFaceKey(id), m = /^([gc])([fm])-/.exec(fk);
      var sex = m ? m[2] : (Math.random() < 0.5 ? 'f' : 'm');
      if (sex === 'f') sex = MEET_F_LOOKS[Math.floor(Math.random() * MEET_F_LOOKS.length)];
      MEET_CREW_SEX[k] = sex;
    }
    return MEET_CREW_SEX[k];
  }
  /* 회의실에 들어올 때 팀원 전원의 전신을 미리 정해 둔다 */
  function meetAssignCrewSex() {
    meetCrewAll().forEach(function (m) { meetCrewSex(m.id); });
  }
  function hqOwnEquippedSecStageSrc(id) {
    try {
      var sec = mySec();
      return sec && sec.id === id ? secEquippedFitSrc(sec, 'full-transparent') : '';
    } catch (e) { return ''; }
  }
  function meetFullList(kind, id) {
    var out = [];
    try {
      if (kind === 'sec' && id) {
        var equipped = !MEET_GUEST && hqOwnEquippedSecStageSrc(id);
        if (equipped) out.push(equipped);
        out.push(secFull(id));
      }
      else if (kind === 'adv' && id) out.push(advFull(id));
      else if (kind === 'crew' && id) {
        out.push(MEET_CREW_IMG + 'crew-' + meetCrewSex(id) + '-full-transparent.webp');
        var fit = meetCrewFull(id);
        if (fit) out.push(fit);
      }
    } catch (e) {}
    return out.filter(function (x) { return !!x; });
  }
  /* 무대와 채팅의 참석 기준을 맞추되 기존 참석 상태는 건드리지 않는다. */
  function meetStageStaff() {
    var invited = meetInvited();
    return { sec: invited.find(function (m) { return m.kind === 'sec'; }) || null,
      adv: invited.find(function (m) { return m.kind === 'adv'; }) || null };
  }
  function meetStageFigure(m, role, live) {
    if (!m) return null;
    var cutouts = meetFullList(m.kind, m.id);
    if (!cutouts.length) return null;
    return { id: m.id, src: cutouts[0], alt: cutouts.slice(1), nm: m.nm,
      role: role || m.role || '', kind: m.kind, live: !!live };
  }
  /* 발언자 교체는 기존대로 유지한다. 대기 중에는 참석 비서 → 참석 고문 → 팀원 순서. */
  function meetFigure(staff) {
    var run = MEET_RUN || {}, shown = run.shown || [];
    var cur = shown.length ? shown[shown.length - 1] : null;
    if (cur && cur.seat && (run.busy || run.finished)) {
      var live = meetStageFigure({ id: cur.seat, nm: cur.who, kind: cur.kind }, cur.role, true);
      if (live) return live;
    }
    staff = staff || meetStageStaff();
    var fixed = meetStageFigure(staff.sec, '💼 전담 비서 · 회의 진행')
      || meetStageFigure(staff.adv, '🎯 전략 고문 · 교차검증');
    if (fixed) return fixed;
    var crew = meetCrewAll();
    for (var j = 0; j < crew.length; j++) {
      var f = meetStageFigure(crew[j]);
      if (f) return f;
    }
    return null;
  }
  function meetStageCompanion(staff, speaker) {
    if (!speaker) return null;
    var pick = speaker.kind === 'adv' ? staff.sec : speaker.kind === 'sec' ? staff.adv : (staff.sec || staff.adv);
    return pick && pick.id !== speaker.id ? meetStageFigure(pick) : null;
  }
  function paintMeetCompanion(stage, f, speaker) {
    if (!stage) return;
    var box = document.getElementById('msCompanion'), plate = document.getElementById('msCompanionNm');
    if (!f) {
      stage.classList.remove('ms-group', 'ms-group-primary-adv');
      if (box) { box.hidden = true; box.removeAttribute('data-ms-kind'); }
      if (plate) plate.hidden = true;
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.className = 'ms-figure ms-stage-companion';
      box.id = 'msCompanion';
      box.innerHTML = '<div class="ms-figwrap"><span class="ms-fighalo" aria-hidden="true"></span>'
        + '<span class="ms-figpool" aria-hidden="true"></span><span class="ms-figshadow" aria-hidden="true"></span>'
        + '<img class="ms-fig" alt=""></div>';
      stage.appendChild(box);
      plate = document.createElement('span');
      plate.className = 'ms-leadplate ms-stage-companion-nm';
      plate.id = 'msCompanionNm';
      stage.appendChild(plate);
    }
    box.setAttribute('data-ms-kind', f.kind);
    var img = box.querySelector('img'), key = [f.id, f.nm, f.src].join('|');
    if (box.getAttribute('data-ms-person') !== key) {
      box.setAttribute('data-ms-person', key);
      box.removeAttribute('data-ms-missing');
      var alts = f.alt.slice();
      img.onerror = function () {
        if (box.getAttribute('data-ms-person') !== key) return;
        if (alts.length) { img.src = alts.shift(); return; }
        box.setAttribute('data-ms-missing', '1');
        paintMeetCompanion(stage, null);
      };
      img.alt = f.nm + ' 전신';
      img.src = f.src;
      plate.innerHTML = '<b>' + esc(f.nm) + '</b><i>' + (f.kind === 'sec' ? '비서' : '고문') + '</i>';
    }
    if (box.hasAttribute('data-ms-missing')) return;
    box.hidden = false;
    plate.hidden = false;
    stage.classList.add('ms-group');
    stage.classList.toggle('ms-group-primary-adv', speaker.kind === 'adv' || (speaker.kind !== 'sec' && f.kind === 'sec'));
  }
    var MEET_FIG_SRC;
  /* 🧍 2026-11-30 회장님 지시 "같이 세우자" — 왼쪽에 대표(내 캐릭터) 전신을 세운다.
     오른쪽 .ms-figure 는 지금 발언자(비서·고문·팀원) — 두 전신은 x좌표 24% / 78% 로
     각각 무대 폭의 1/4 근처에서 서로 겹치지 않고, 발언 카드(중앙 하단)와도 분리된다. */
    var MEET_LEAD_SIG;
  function paintMeetLead() {
    var box = document.getElementById('msLead'), nmEl = document.getElementById('msLeadNm');
    if (!box) return;
    var off = !meetRoom();
    var g = off ? null : meFitLook(), src = off ? '' : (ASSETS[fullBodyKey(g)] || '');
    if (!src) {
      box.hidden = true; if (nmEl) nmEl.hidden = true;
      MEET_LEAD_SIG = ''; return;
    }
    var sig = [src.slice(-24), g.acc, g.sex, lbName(), meTitle()].join('|');
    box.hidden = false;
    if (nmEl) {
      nmEl.hidden = false;
      if (sig !== MEET_LEAD_SIG) nmEl.innerHTML = '<b>' + esc(lbName()) + '</b><i>' + esc(meTitle()) + '</i>';
    }
    if (sig === MEET_LEAD_SIG) return;
    MEET_LEAD_SIG = sig;
    box.innerHTML = '<div class="ms-figwrap"><span class="ms-fighalo" aria-hidden="true"></span>'
      + '<span class="ms-figpool" aria-hidden="true"></span><span class="ms-figshadow" aria-hidden="true"></span>'
      + '<span class="ms-leadfig"><span class="wear-box"><img class="ms-fig" id="msLeadFig" src="' + src + '" alt="' + escAttr(lbName() + ' 전신') + '">' + accWearHTML(g) + '</span>'
      + '</span></div>';
  }
  function meetPaintStableCast(activeLine) {
    var st = document.getElementById('meetStage'), layout=window.hqMeetCast, room=meetRoom();
    if (!st || !layout) return false;
    if (!room || MEET_GUEST) { layout.paint(st,[],null);return false; }
    var g = meFitLook(), src=ASSETS[fullBodyKey(g)] || '';
    var roster=[{key:'owner',kind:'owner',name:lbName(),shortRole:meTitle(),src:src,wear:src?accWearHTML(g):''}];
    var invited=meetInvited(), keys=String(SHOP.company)+'|'+String(room.k)+'|'+String(lbName());
    var member=layout.crewRep(keys,invited.filter(function(m){return m.kind==='crew';}));
    invited.filter(function(m){return m.kind==='sec'||m.kind==='adv';}).concat(member?[member]:[]).forEach(function(m){
      var assets=meetFullList(m.kind,m.id);
      if(m.kind==='sec' && typeof secEquippedFitSrc==='function'){
        try { var hired=mySec(), fit=hired&&hired.id===m.id&&secEquippedFitSrc(hired,'full-transparent');
          if(fit && fit!==assets[0])assets.unshift(fit);
        }catch(e){}
      }
      roster.push({key:m.kind+':'+m.id,kind:m.kind,name:m.nm,src:assets[0]||'',fallback:assets.slice(1)});
    });
    var run=MEET_RUN||{}, shown=run.shown||[], current=activeLine || shown[shown.length-1];
    var live=!!(current && (run.busy || run.paused));
    var key=live?(current.seat?current.kind+':'+current.seat:current.kind==='me'?'owner':null):null;
    layout.paint(st,roster,key);
    var who=document.getElementById('msWho'), nm=document.getElementById('msPlateNm'),
      role=document.getElementById('msPlateRl'), dot=document.getElementById('msWhoLive');
    if(who)who.hidden=!(live||roster.length>1);
    if(nm)nm.textContent=live?current.who:(roster[1]?roster[1].name:roster[0].name);
    if(role)role.textContent=live?current.role:(roster[1]?({sec:'비서',adv:'고문',crew:'팀원'})[roster[1].kind]:'');
    if(dot)dot.hidden=!live;
    return true;
  }
  function paintMeetFigure(activeLine) {
    if (meetPaintStableCast(activeLine)) return;
    var box = document.getElementById('msFigure');
    if (!box) return;
    meetAssignCrewSex();
    var staff = meetStageStaff(), f = meetFigure(staff), other = document.getElementById('msOtherNm');
    paintMeetCompanion(document.getElementById('meetStage'), meetStageCompanion(staff, f), f);
    if (other) {
      other.hidden = !(f && f.nm);
      other.innerHTML = f && f.nm ? '<b>' + esc(f.nm) + '</b><i>' + (f.kind === 'sec' ? '비서' : (f.kind === 'adv' ? '고문' : '팀원')) + '</i>' : '';
    }
    if (!f) {
      box.removeAttribute('data-ms-kind');
      box.hidden = true; MEET_FIG_SRC = '';
      var w0 = document.getElementById('msWho'); if (w0) w0.hidden = true;
      return;
    }
    box.setAttribute('data-ms-kind', f.kind);
    box.hidden = false;
    box.classList.toggle('live', !!f.live);
    var img = document.getElementById('msFig');
    if (img && MEET_FIG_SRC !== f.src) {
      MEET_FIG_SRC = f.src;
      var alts = (f.alt || []).slice();
      img.onerror = function () {
        if (alts.length) { var nx = alts.shift(); try { img.src = nx; } catch (e) {} return; }
        try { box.hidden = true; if (other) other.hidden = true; } catch (e) {}
      };
      img.src = f.src;
    }
    var nm = document.getElementById('msPlateNm'), rl = document.getElementById('msPlateRl'), who = document.getElementById('msWho');
    if (nm) nm.textContent = f.nm || '';
    if (rl) rl.textContent = f.role || '';
    if (who) who.hidden = false;
    var live = document.getElementById('msWhoLive');
    if (live) live.hidden = !f.live;
    try { paintMeetLead(); } catch (e) {}
  }
  function meetSeatChip(m) {
    return '<span class="mt-hs">' + (m.img ? '<img alt="" src="' + escAttr(m.img) + '">' : '<span class="ph">' + esc(String(m.nm || '?').slice(0, 1)) + '</span>')
      + esc(m.nm) + '</span>';
  }
  function paintMeetHero() {
    var room = meetRoom(), s = meetState();
    var bg = document.getElementById('mtHeroBg');
    var badge = document.getElementById('mtHeroGrade');
    var nm = document.getElementById('mtHeroNm');
    var loc = document.getElementById('mtHeroLoc');
    var seats = document.getElementById('mtHeroSeats');
    var cap = document.getElementById('mtHeroCap');
    var lock = document.getElementById('mtLockBox');
    var start = document.getElementById('mtStart');
    if (!room) {
      if (bg) bg.src = ASSETS['office-' + (SHOP.office || 'garage')] || ASSETS.room || '';
      if (badge) { badge.className = 'mt-gbadge'; badge.textContent = '—'; }
      if (nm) nm.textContent = '회의실 없음';
      if (loc) loc.textContent = '상점에서 회의실을 구매하면 열립니다';
      if (seats) seats.innerHTML = '';
      if (cap) cap.textContent = '';
      if (lock) lock.hidden = false;
      if (start) start.disabled = true;
      return;
    }
    if (lock) lock.hidden = true;
    if (bg) bg.src = ASSETS[room.asset] || ASSETS.room || '';
    if (badge) { badge.className = 'mt-gbadge ' + room.k; badge.textContent = room.k; }
    if (nm) nm.textContent = room.em + ' ' + room.nm;
    if (loc) loc.textContent = '📍 ' + room.loc + ' · ' + room.feat;
    var list = meetInvited();
    var crewN = list.filter(function (m) { return m.kind === 'crew'; }).length;
    var secN = list.filter(function (m) { return m.kind === 'sec'; }).length;
    var advN = list.filter(function (m) { return m.kind === 'adv'; }).length;
    if (seats) {
      seats.innerHTML = '<span class="mt-hs">👥 소집 ' + list.length + '명'
        + (list.length ? ' · 비서 ' + secN + ' · 팀원 ' + crewN + ' · 고문 ' + advN : ' — 팀원을 먼저 채용해 주세요') + '</span>';
    }
    if (cap) cap.innerHTML = '참석 <b>' + list.length + '</b> / 소집 <b>' + meetCap() + '명</b>';
    if (start) start.disabled = !!MEET_RUN.busy || MEET_GUEST !== '';
  }
  function paintMeetAgenda() {
    var s = meetState();
    Array.prototype.forEach.call(document.querySelectorAll('#mtAgenda [data-mtopic]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-mtopic') === s.topic);
    });
    var cands = meetCandidates(4);
    var host = document.getElementById('mtCand');
    if (host) {
      host.innerHTML = cands.map(function (x) {
        return '<button type="button" data-msym="' + escAttr(x.sym) + '">' + esc(x.sym) + '</button>';
      }).join('');
    }
    var inp = document.getElementById('mtSymIn');
    if (inp && document.activeElement !== inp) inp.value = String(s.sym || (meetAgenda().syms[0] || 'QQQ'));
    var left = meetCardsLeft(), room = meetRoom();
    var today = document.getElementById('mtToday');
    if (today) today.innerHTML = '오늘 카드 <b>' + (room ? left : 0) + '</b>/' + (room ? room.cards : 0) + ' 남음';
    var gt = document.getElementById('mtGradeTxt');
    if (gt) gt.textContent = room ? ('참석 ' + meetInvited().length + '명 · 근거 ' + room.src + '건 · 교차검증 ' + room.cross + '회') : '회의실 없음';
    var cap = document.getElementById('mtCapTxt');
    if (cap) cap.innerHTML = room ? ('실제 소집 <b>' + meetCap() + '명</b> = min(사무실 ' + (crewCap() === Infinity ? '∞' : crewCap()) + ', 회의실 ' + room.cap + ')') : '';
    var start = document.getElementById('mtStart');
    if (start) {
      start.disabled = !!MEET_RUN.busy || !room || MEET_GUEST !== '' || left <= 0;
      start.textContent = MEET_RUN.busy ? '🗣️ 회의 진행 중…' : (left > 0 ? '🗣️ 회의 소집' : '🗣️ 오늘 카드 사용 완료');
    }
    var pb = document.getElementById('mtProg');
    if (pb) pb.hidden = !MEET_RUN.busy && !MEET_RUN.finished;
  }
  function paintMeetRoster() {
    var host = document.getElementById('mtRoster');
    if (!host) return;
    var room = meetRoom();
    if (!room) { host.innerHTML = '<div class="mt-empty">회의실을 구매하면 내 팀원·비서·고문을 여기에 소집할 수 있습니다.</div>'; return; }
    var all = meetAllMembers();
    var cap = meetCap(), ids = meetInviteIds();
    var chosen = meetInvited();
    var isOn = function (m) { return chosen.some(function (x) { return x.id === m.id; }); };
    var html = '';
    if (!all.length) {
      html = '<div class="mt-empty">아직 소집할 팀원이 없습니다 — 🛍️ 상점의 AI 팀원을 먼저 채용해 주세요.</div>';
    } else {
      /* 👥 2026-12-02 — 비서·고문도 '항상 참석'이 아니라 **개별 클릭으로 선택**, 전체 선택·해제 버튼 제공 */
      html += '<div class="mt-inv-bar"><span class="mt-inv-n">👥 소집 <b>' + chosen.length + '</b> / ' + (cap || 0) + '명 · 고문 최대 ' + meetAdvisorInviteMax() + '명</span>'
        + '<button type="button" class="mt-inv-all" data-minv-all="1">✅ 정원까지 선택</button>'
        + '<button type="button" class="mt-inv-all" data-minv-none="1">⬜ 전체 해제</button></div>';
      all.forEach(function (m) {
        var on = isOn(m);
        html += '<button type="button" class="mt-p ' + m.kind + (on ? '' : ' off') + '" data-minvite="' + escAttr(m.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '"'
          + ' title="' + escAttr((m.kind === 'sec' ? '💼 전담 비서' : (m.kind === 'adv' ? '🎯 전략 고문' : '🤖 AI 팀원')) + ' · 클릭해서 소집/제외') + '">'
          + (m.img ? '<img alt="" src="' + escAttr(m.img) + '">' : '<span class="ph">' + esc(String(m.nm).slice(0, 1)) + '</span>')
          + '<b>' + esc(m.nm) + '</b><i>' + esc(m.role) + (on ? ' · 참석' : ' · 제외') + '</i></button>';
      });
      if (all.length > cap) {
        html += '<div class="mt-empty" style="flex:1 1 100%">정원 ' + cap + '명 — 초과분은 소집되지 않습니다(사무실을 올리면 늘어납니다).</div>';
      }
    }
    host.innerHTML = html;
  }
  function paintMeetLog() {
    if (typeof hqPrivateScope === 'function' && hqPrivateScope() === 'meeting') hqPrivateDraw();
    var host = document.getElementById('mtLog');
    if (!host) return;
    var s = meetState();
    if (!s.log || !s.log.length) {
      host.innerHTML = '<div class="mt-empty">안건을 고르고 🗣️ 회의 소집을 누르면 회의가 시작됩니다.</div>';
      return;
    }
    host.innerHTML = s.log.slice(-14).map(function (l) {
      return '<div class="mt-ln ' + (l.kind || '') + '"><b>' + esc(l.who || '') + '</b><span>' + esc(l.text || '') + '</span></div>';
    }).join('');
    try { host.scrollTop = host.scrollHeight; } catch (e) {}
  }
  function meetCardSymbolHTML(symbol) {
    var sym = typeof symbol === 'string' ? symbol : '';
    var safe = /^[A-Z0-9][A-Z0-9.-]{0,5}$/.test(sym);
    var listed = safe && (Object.prototype.hasOwnProperty.call(meetScanMap(), sym) || (sym === 'QQQ' && meetTick(sym)));
    if (!listed) return '<b class="mcc-sym">' + esc(sym) + '</b>';
    return '<a class="mcc-sym mcc-chart" href="../?t=' + encodeURIComponent(sym) + '" target="_blank" rel="noopener"'
      + ' aria-label="' + escAttr(sym + ' 검색기 차트 (새 탭)') + '">' + esc(sym) + '</a>';
  }
  function meetCardHTML(c, interactive) {
    var badge = c.action === '축소' ? 'trim' : (c.action === '청산' ? 'exit' : (c.action === '보유' ? 'hold' : ''));
    var icon = c.action === '매수' ? '🟢' : (c.action === '추가' ? '➕' : (c.action === '축소' ? '🔻' : (c.action === '청산' ? '⛔' : '✋')));
    var applied = interactive && meetState().applied === c.id;
    var canApply = interactive && MEET_GUEST === '' && !applied;
    var reasons = Array.isArray(c.reasons) ? c.reasons : [];
    var roster = Array.isArray(c.roster) ? c.roster : [];
    return '<div class="mcc"' + (interactive ? ' data-mcc="' + escAttr(c.id) + '"' : '') + '>'
      + '<div class="mcc-h"><span class="mcc-badge ' + badge + '">' + icon + ' ' + esc(c.action) + '</span>'
      + meetCardSymbolHTML(c.sym) + '<span class="mcc-nm">' + esc(c.nm) + '</span>'
      + '<span class="mcc-conf"><span class="g"><i style="width:' + c.conf + '%"></i></span><em>확신 ' + c.conf + '%</em></span></div>'
      + '<div class="mcc-grid">'
      + '<span><i>비중</i><b>' + c.weight + '%</b></span>'
      + '<span><i>진입</i><b>' + hqUSD(c.entry) + '</b></span>'
      + '<span><i>손절</i><b>' + hqUSD(c.stop) + '</b></span>'
      + '<span><i>목표</i><b>' + hqUSD(c.target) + '</b></span>'
      + '</div>'
      + '<ol class="mcc-why">' + reasons.map(function (r, i) {
        var src = i === 0 ? '시장' : (i === 1 ? '스캐너' : '보유');
        return '<li>' + esc(r) + '<em>· ' + src + '</em></li>';
      }).join('') + '</ol>'
      + '<div class="mcc-dis"><b>🎯 반대 의견 (교차검증 ' + c.cross + '회)</b><br>' + esc(c.dissent) + '</div>'
      + '<div class="mcc-foot">참석 <b>' + (roster.length ? roster.map(function (x) { return esc(x); }).join(' · ') : '—') + '</b>'
      + ' · 근거 ' + c.srcs + '건 · ' + c.day + (c.note ? ' · ' + esc(c.note) : '') + '</div>'
      + '<div class="mcc-note">' + (c.src === 'ai'
        ? '🤖 hq-ai AI 회의(Gemini)가 실제 시세·지표로 검증해 확정한 카드입니다 · 이 기기에만 저장'
        : '🧩 hq-ai 연결이 지연되어 로컬 규칙 엔진으로 확정했습니다 — 다시 상정하면 AI 회의 카드로 갱신됩니다') + '</div>'
      + (interactive ? '<div class="mcc-acts">'
      + '<button type="button" data-mcwatch="1"' + (MEET_GUEST ? ' disabled' : '') + '>📌 워치리스트</button>'
      + '<button type="button" class="pri" data-mcapply="1"' + (canApply ? '' : ' disabled') + '>'
      + (applied ? '✅ 적용됨' : '✅ 결론 적용') + '</button>'
      + '<button type="button" data-mcagain="1"' + (MEET_GUEST || meetCardsLeft() <= 0 ? ' disabled' : '') + '>🔁 재상정</button>'
      + '<button type="button" data-mcsave="1"' + (MEET_GUEST ? ' disabled' : '') + '>🗄️ 회의록 저장</button>'
      + '</div>' : '') + '</div>';
  }
  function paintMeetCard() {
    var c = meetState().card, host = document.getElementById('mtCardHost');
    if (!host) return;
    host.innerHTML = c ? meetCardHTML(c, true) : '';
    paintMeetWatch();
  }
  function paintMeetWatch() {
    var host = document.getElementById('mtWatch');
    if (!host) return;
    var s = meetState();
    if (!s.watch.length && !s.pin) { host.hidden = true; host.innerHTML = ''; return; }
    host.hidden = false;
    var html = '';
    if (s.pin) {
      var t = meetTick(s.pin.sym);
      var stt = '구간 유지', cls = '';
      if (t && t.price) {
        if (t.price <= s.pin.stop) { stt = '손절가 이탈 · 청산 제안'; cls = ' out'; }
        else if (t.price >= s.pin.target) { stt = '목표가 도달 · 익절 검토'; }
        else stt = '구간 유지 · ' + hqUSD(t.price);
      }
      html += '<div class="mt-w"><b>📌 규칙 고정</b> ' + esc(s.pin.sym) + ' · 손절 ' + hqUSD(s.pin.stop) + ' / 목표 ' + hqUSD(s.pin.target)
        + '<span class="st' + cls + '">' + esc(stt) + '</span></div>';
    }
    s.watch.slice(0, 6).forEach(function (w) {
      var tk = meetTick(w.sym), px = tk && tk.price ? hqUSD(tk.price) : '—';
      var st = '—';
      if (tk && tk.price) st = (tk.price <= w.stop ? '손절 이탈' : (tk.price >= w.target ? '목표 도달' : '관찰' + ' · ' + px));
      html += '<div class="mt-w"><b>👁️ ' + esc(w.sym) + '</b> 손절 ' + hqUSD(w.stop) + ' / 목표 ' + hqUSD(w.target)
        + '<span class="st">' + esc(st) + '</span></div>';
    });
    host.innerHTML = html;
  }
  var MEET_ARCHIVE_KEEP = 90;
  function meetArchiveCards(s, added) {
    var found = Object.create(null), cards = [];
    var collected = (added ? [added] : []).concat(
      Array.isArray(s.cardArchive) ? s.cardArchive : [],
      (s.minutes || []).map(function (m) {
        return m && m.card && { id: m.cid || m.card.id, day: m.day, time: m.time, card: m.card };
      }));
    collected.forEach(function (entry, index) {
      if (!entry || !entry.card || typeof entry.card !== 'object' || !entry.id) return;
      var id = String(entry.id);
      if (found[id]) return;
      found[id] = true;
      cards.push({ id: id, day: entry.day || entry.card.day || '', time: entry.time || '', card: entry.card, index: index });
    });
    return cards.sort(function (x, y) {
      return (String(y.day) + ' ' + y.time).localeCompare(String(x.day) + ' ' + x.time) || x.index - y.index;
    }).slice(0, MEET_ARCHIVE_KEEP).map(function (x) { delete x.index; return x; });
  }
  function paintMeetCardArchive() {
    var box = document.getElementById('mtCardArchive'), host = document.getElementById('mtCardArchiveList');
    if (!box || !host) return;
    box.hidden = MEET_GUEST !== '';
    if (box.hidden) { host.textContent = ''; return; }
    var rows = meetArchiveCards(meetState());
    var openIds = Array.prototype.map.call(host.querySelectorAll('details[data-meet-archive-item][open]'), function (el) {
      return el.getAttribute('data-meet-archive-item');
    });
    var n = document.getElementById('mtCardArchiveCount');
    if (n) n.textContent = rows.length + '장';
    if (!rows.length) { host.innerHTML = '<div class="mt-empty">회의를 마치면 결론 카드가 자동으로 보관됩니다.</div>'; return; }
    host.innerHTML = rows.map(function (m) {
      var c = m.card;
      return '<details class="mt-min" data-meet-archive-item="' + escAttr(m.id) + '"' + (openIds.indexOf(m.id) >= 0 ? ' open' : '')
        + '><summary style="cursor:pointer;padding:8px 0;overflow-wrap:anywhere"><b>' + esc(m.day) + '</b>'
        + (m.time ? ' ' + esc(m.time) : '') + ' · ' + esc(c.sym || '—') + ' · ' + esc(c.action || '—') + '</summary>'
        + meetCardHTML(c, false) + '</details>';
    }).join('');
  }
  function paintMeetMinutes() {
    paintMeetCardArchive();
    var host = document.getElementById('mtMins');
    if (!host) return;
    var s = meetState();
    if (!s.minutes.length) { host.innerHTML = '<div class="mt-empty">아직 저장된 회의록이 없습니다 — 회의를 마치면 자동 저장됩니다.</div>'; return; }
    host.innerHTML = s.minutes.slice(0, 6).map(function (m) {
      return '<div class="mt-min"><div class="mt-min-h"><b>' + esc(m.day) + '</b> · ' + esc(m.topic || '회의')
        + ' <span class="sym">' + esc(m.sym || '—') + '</span><span class="tag">' + esc(m.action || '') + '</span></div>'
        + '<ol class="mt-min-lines">' + (m.lines || []).map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ol>'
        + '<div class="mt-min-acts">' + (m.acts || []).map(function (a) { return '<span>' + esc(a) + '</span>'; }).join('') + '</div></div>';
    }).join('');
  }
  function paintMeetTrophy() {
    var host = document.getElementById('mtTrophies');
    if (!host) return;
    var s = meetState();
    host.innerHTML = MEET_TROPHY.map(function (t) {
      var on = !!s.trophies[t.k];
      return '<div class="mt-tr' + (on ? ' on' : '') + '"><em>' + t.em + '</em><div><b>' + esc(t.nm) + '</b><span>'
        + (on ? esc(String(s.trophies[t.k])) : esc(t.note)) + '</span></div></div>';
    }).join('') + '<div class="mt-tr' + (hqNum(s.streak) >= 1 ? ' on' : '') + '"><em>📈</em><div><b>연속 적중 ' + hqNum(s.streak) + '</b><span>최고 ' + hqNum(s.best) + ' · 총 적중 ' + hqNum(s.hits) + '</span></div></div>';
  }
  function meetInviteLink() {
    var co = String(SHOP.company || '내회사');
    var base = String(location.origin || '') + String(location.pathname || '');
    return base + '?meet=' + encodeURIComponent(co);
  }
  function paintMeetPublic() {
    var s = meetState(), host = document.getElementById('mtPub');
    if (!host) return;
    Array.prototype.forEach.call(host.querySelectorAll('[data-mpub]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-mpub') === s.pub);
    });
    var box = document.getElementById('mtLinkBox');
    if (box) {
      box.hidden = s.pub === 'private';
      var inp = document.getElementById('mtLinkIn');
      if (inp) inp.value = meetInviteLink();
    }
    var row = document.getElementById('mtGbRow');
    if (row) row.hidden = !(s.pub === 'public' || (MEET_GUEST && s.pub === 'observe'));
    var gb = document.getElementById('mtGbook');
    if (gb) {
      if (s.pub === 'private') {
        gb.innerHTML = '<div class="mt-empty">🔒 비공개 — 초대 링크가 없습니다. 대표가 참관·공개로 바꾸면 손님이 볼 수 있습니다.</div>';
      } else if (!s.guestbook.length) {
        gb.innerHTML = '<div class="mt-empty">아직 방명록이 없습니다. ' + (s.pub === 'public' ? '첫 한 줄을 남겨 보세요.' : '참관 손님은 질문 3개까지 남길 수 있습니다.') + '</div>';
      } else {
        gb.innerHTML = s.guestbook.slice(-8).reverse().map(function (g) {
          return '<div class="mt-gb"><b>' + esc(g.nm) + '</b><span>' + esc(g.txt) + '</span><em>' + esc(g.day || '') + '</em></div>';
        }).join('');
      }
    }
  }
  function paintMeetGuest() {
    var go = document.querySelector('#meetModal [data-meet-office-shortcut]');
    if (go) go.hidden = !!MEET_GUEST || !SHOP.company;
    var bar = document.getElementById('mtGuestBar');
    if (bar) bar.hidden = MEET_GUEST === '';
    var sheet = document.querySelector('#meetModal .meet-sheet');
    if (sheet) sheet.classList.toggle('guest-mode', MEET_GUEST !== '');
    var start = document.getElementById('mtStart');
    if (start && MEET_GUEST) start.disabled = true;
  }
  function paintMeetAll() {
    if (MEET_SIM_ON) return;  /* Keep rendering bound to the real wallet. */
    paintMeetShop();
    paintMeetHero();
    paintMeetAgenda();
    paintMeetRoster();
    paintMeetLog();
    paintMeetCard();
    paintMeetMinutes();
    paintMeetTrophy();
    paintMeetPublic();
    paintMeetGuest();
    paintMeetStage();
  }

  /* ── 🔒 회의실 구매 — 사무실 1:1 전용 · 정가(차액 업그레이드 없음) ────
     2026-12-01 #35147 — 이전 사무실의 회의실은 💸 매각(70%)으로 회수하고,
     지금 사무실과 짝지어진 회의실만 정가로 산다. */
  function meetPurchaseWarn(r, st) {
    if (!st.company) hqToast('🔒 내 회의실은 회사 설립 후 해금됩니다', 'warn');
    else if (st.owned) hqToast('🏢 ' + r.nm + '을(를) 이미 보유 중입니다', 'ok');
    else if (!st.mine) hqToast('🔒 ' + r.nm + '은(는) ' + meetOfficeNm(r) + ' 사무실 전용입니다', 'warn');
    else if (st.others.length) hqToast('🔒 ' + meetRoomNames(st.others) + ' 매각 후 구매할 수 있습니다', 'warn');
    else if (st.lack) hqToast('잔액이 부족합니다 — ' + hqGold(st.cost) + ' 필요 · 보유 ' + hqGold(st.balance), 'warn');
  }
  function meetBuy(k) {
    var r = meetRoomBy(k);
    if (!r) return;
    var st = meetPurchaseStatus(r);
    if (!st.ok) { meetPurchaseWarn(r, st); return; }
    var cost = st.cost, bal = st.balance;
    if (MEET_BUYING) return;
    /* 이전 사무실의 회의실은 그대로 보유(자산 70%로 계상) — 쓰지 않으면 카드의 💸 매각으로 70% 회수한다.
       (여기서 owned 를 지우면 회수 없이 자산만 사라져 회계가 틀어진다) */
    var msg = '🏢 <b>' + esc(r.nm) + '</b> 구매<br>'
      + '가격 <b>' + hqGold(cost) + '</b> (' + meetOfficeNm(r) + ' 사무실 전용)<br>'
      + '소집 ' + r.cap + '명 · 게스트석 ' + r.guest + '석 · 결론 카드 1일 ' + r.cards + '회<br>'
      + '실제 소집은 min(사무실 정원 ' + (crewCap() === Infinity ? '∞' : crewCap()) + ', 회의실 ' + r.cap + ')명입니다.<br>'
      + '구매 후 잔액 <b>' + hqGold(Math.max(0, bal - cost)) + '</b>'
      + '<br><span style="font-size:11px;opacity:.85">사무실을 옮겨도 회의실은 보유됩니다. 다른 회의실을 사려면 기존 회의실을 먼저 매각해야 합니다 (구매가 70% 회수).</span>';
    MEET_BUYING = true;
    ckConfirm(msg, function () {
      try { meetBuyFinal(k, cost); } finally { MEET_BUYING = false; }
    }, { ok: '구매' });
    setTimeout(function () { MEET_BUYING = false; }, 800);
  }
  function meetBuyFinal(k, cost) {
    var r = meetRoomBy(k);
    if (!r) return;
    var st = meetPurchaseStatus(r);
    if (!st.ok) { meetPurchaseWarn(r, st); return; }
    if (cost !== st.cost) { hqToast('구매 조건이 바뀌었습니다 — 다시 확인해 주세요', 'warn'); return; }
    var s = meetState();
    if (cost > 0) SHOP.spent = Math.round((hqNum(SHOP.spent) + cost) * 100) / 100;
    s.grade = k;
    meetOwnedMap()[k] = 1;                    /* 보유 기록 — 매각 회수의 근거 */
    s.paid = s.paid || {};
    s.paid[k] = cost;
    s.lastBuy = meetToday();
    SHOP.at = new Date().toISOString();
    if (MEET_SIM_ON) return;  /* Simulated purchases must not open or repaint the real room. */
    shopSave();
    try { paintShop(); } catch (e) {}
    try { lbPush(true); } catch (e) {}
    paintMeetAll();
    hqToast('🛍️ 내 회의실을 샀습니다 — ' + r.nm + ' (' + meetOfficeNm(r) + ' 사무실 전용). 내 회의실에서 팀원을 불러 회의할 수 있습니다. 하루 결론 카드는 ' + r.cards + '장입니다.', 'ok');
    try { meetEnter(); } catch (e) {}
  }

  /* ── 회의 실행 ───────────────────────────────────────────────────────── */
  function meetClearTimers() {
    MEET_RUN.timers.forEach(function (t) { clearTimeout(t); });
    MEET_RUN.timers = [];
  }
  function meetStopIfRoomChanged(room) {
    if (!MEET_RUN || !MEET_RUN.busy || (room && room.k === MEET_RUN.roomKey)) return false;
    meetClearTimers();
    MEET_RUN.busy = false; MEET_RUN.paused = false; MEET_RUN.finished = false;
    MEET_RUN.ticket = null; MEET_RUN.roomKey = ''; MEET_RUN.card = null;
    MEET_RUN.lines = []; MEET_RUN.shown = []; MEET_RUN.idx = 0;
    var resume = document.getElementById('mtResume');
    if (resume) resume.hidden = true;
    meetRenderTalk();
    paintMeetAgenda();
    hqToast('🔒 사용할 수 있는 회의실이 바뀌어 진행 중인 회의를 종료했습니다', 'warn');
    return true;
  }
  function meetAppendLog(line) {
    var s = meetState();
    s.log.push(line);
    if (s.log.length > 40) s.log = s.log.slice(-40);
    paintMeetLog();
  }
  function meetHost() {
    var sec = meetSecretary();
    if (sec) return { nm: sec.nm, role: '💼 전담 비서 · 회의 진행', img: sec.img };
    return { nm: '한시온', role: '🎙️ AI 진행자 · 회의 사회', img: '' };
  }
  /* A speech row owns its portrait; never reuse the host photo for other speakers. */
  function meetSpeechMember(l, members) {
    if (!l || !l.seat || !l.kind) return null;
    var key = String(l.seat), name = String(l.who || '').trim();
    return members.find(function (m) {
      return m.kind === l.kind && String(m.id) === key && String(m.nm || '').trim() === name;
    }) || null;
  }
  function meetTalkRow(l, cls, prep, members) {
    var m = meetSpeechMember(l, members);
    var initial = String(l.who || '?').trim().slice(0, 1) || '?';
    var av = '<span class="mt-tl-av">' + (m && m.img
      ? '<img alt="" src="' + escAttr(m.img) + '" data-meet-face="' + escAttr(initial) + '">'
      : esc(initial)) + '</span>';
    var status = prep ? '💬 발언 준비 중' : cls === 'prev' || MEET_RUN.finished ? '발언 완료' : '● 발언 중';
    return '<div class="mt-tl ' + cls + (prep ? ' prepping' : '') + '">' + av
      + '<div class="mt-tl-b"><div class="nm"><b>' + esc(l.who) + '</b><i>' + esc(l.role || '') + '</i>'
      + '<span class="live">' + status + '</span></div>'
      + '<p>' + esc(l.text) + '</p></div></div>';
  }
  function meetRenderTalkInto(host, html) {
    if (!host) return;
    host.innerHTML = html;
    host.querySelectorAll('img[data-meet-face]').forEach(function (img) {
      function fallback() {
        if (img.parentNode) img.parentNode.textContent = img.getAttribute('data-meet-face') || '?';
      }
      img.addEventListener('error', fallback, {once: true});
      if (img.complete && !img.naturalWidth) fallback();
    });
  }
  var MEET_TALK_IDS = new WeakMap(), MEET_TALK_ID = 0;
  function meetTalkKey(line) {
    if (!MEET_TALK_IDS.has(line)) MEET_TALK_IDS.set(line, ++MEET_TALK_ID);
    return MEET_TALK_IDS.get(line);
  }
  function meetRenderTalkHistory(host, shown, prepLine, members) {
    if (!host) return;
    var oldTop = host.scrollTop;
    var follow = !host.clientHeight || host.scrollHeight - host.clientHeight - oldTop <= 18;
    var top = host.getBoundingClientRect().top, anchor = null;
    if (!follow) {
      Array.prototype.some.call(host.children, function (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom <= top) return false;
        anchor = { id: el.getAttribute('data-meet-turn'), offset: r.top - top };
        return true;
      });
    }
    var rows = prepLine ? shown.concat([prepLine]) : shown;
    var html = rows.map(function (line, i) {
      var current = i === rows.length - 1;
      var key = meetTalkKey(line);
      return '<div class="mt-talk-entry" data-meet-turn="' + key + '">'
        + meetTalkRow(line, current ? 'now' : 'prev', line === prepLine, members) + '</div>';
    }).join('');
    if (host.meetTalkHTML === html) return;
    host.meetTalkHTML = html;
    meetRenderTalkInto(host, html);
    if (follow) { host.scrollTop = host.scrollHeight; return; }
    var same = anchor && host.querySelector('[data-meet-turn="' + anchor.id + '"]');
    host.scrollTop = same ? host.scrollTop + same.getBoundingClientRect().top - host.getBoundingClientRect().top - anchor.offset : oldTop;
  }
  function meetRenderTalk(prepLine) {
    var shown = MEET_RUN.shown || [];
    var prev = (prepLine ? shown.slice(-1)[0] : shown.slice(-2, -1)[0]);
    var cur = prepLine || shown[shown.length - 1];
    var html = '', members = cur ? meetAllMembers() : [];
    if (prev) html += meetTalkRow(prev, 'prev', false, members);
    if (cur) html += meetTalkRow(cur, 'now', !!prepLine, members);
    var card = document.getElementById('mtNowCard'); if (card) card.hidden = !cur;
    meetRenderTalkHistory(document.getElementById('mtTalk'), shown, prepLine, members);
    meetRenderTalkInto(document.getElementById('msTalk'), html);
    var sc = document.getElementById('msCard'); if (sc) sc.hidden = !cur;
    try { paintMeetFigure(cur); } catch (e) {}
  }
  function meetPrep(l) { meetRenderTalk(l); }
  function meetSay(seat, who, role, text, kind) {
    var l = { who: who, role: role, text: text, seat: seat, kind: kind || '' };
    MEET_RUN.shown = (MEET_RUN.shown || []).concat([l]);
    meetRenderTalk(null);
  }
  /* ── 🤖 hq-ai 실제 AI 회의 (mode:'meeting') ─────────────────────────────── */
  function meetAIUrl() { return SB_URL + '/functions/v1/hq-ai'; }
  function meetAIContext(card) {
    var W = meetWall(), ag = meetAgenda(), out = [];
    var q = W.qqq || {}, fg = W.fg || {};
    out.push('[시장] 기준일 ' + (W.asOf || card.day || '') +
      ' · 공포탐욕 ' + (fg.score != null ? fg.score + '(' + (fg.rating || '') + ')' : '-') +
      ' · QQQ ' + (q.last != null ? q.last + (q.chg != null ? ' (' + meetPct(hqNum(q.chg) * 100) + ')' : '') +
        ', 100일선 ' + (q.above100 ? '위' : '아래') + ', 200일선 ' + (q.above200 ? '위' : '아래') + ', ' + (q.regime || '') : '-') +
      (W.macro ? ' · 미10년 ' + (W.macro.us10y || '-') + '% · 연방금리 ' + (W.macro.fed || '-') + '%' : ''));
    if (W.picks) {
      var p1 = W.picks.trend || {}, p2 = W.picks.swing || {};
      out.push('[검색기 1위] 추세 ' + (p1.sym || '-') + ' ' + (p1.name || '') + ' / 스윙 ' + (p2.sym || '-') + ' ' + (p2.name || ''));
    }
    (ag.syms || []).forEach(function (t) {
      var x = meetTick(t); if (!x) return;
      out.push('[안건 종목] ' + x.sym + ' ' + (x.nm || '') + ': 현재가 ' + (x.price || '-') + ', 등락 ' + (x.chg || '-') +
        ', 추세점수 ' + (x.trend || '-') + ' ' + (x.tst || '') + ', 스윙점수 ' + (x.swing || '-') + ' ' + (x.wst || ''));
    });
    var holds = meetHolds();
    Object.keys(holds).slice(0, 4).forEach(function (t) {
      var h = holds[t] || {}, px = meetTick(t), qn = hqNum(h.q), avg = hqNum(h.avg);
      var pl = (px && px.price && avg > 0) ? ((px.price / avg - 1) * 100) : null;
      out.push('[내 보유] ' + t + ': ' + qn + '주, 평균 ' + (avg ? hqUSD(avg) : '-') +
        (px && px.price ? ', 현재 ' + hqUSD(px.price) : '') + (pl != null ? ', 평가 ' + meetPct(pl) : ''));
    });
    out.push('[규칙 초안] ' + card.sym + ' ' + card.action + ' · 비중 ' + card.weight + '% · 진입 ' + hqUSD(card.entry) +
      ' · 손절 ' + hqUSD(card.stop) + ' · 목표 ' + hqUSD(card.target) + ' (손절 6 ATR · 트레일링 10 ATR · 단일 진입·청산 기준)');
    if (card.note) out.push('[참고] ' + card.note);
    return out.join('\n').slice(0, 4000);
  }
  function meetAIPayload(card) {
    var room = meetRoom() || {};
    return {
      mode: 'meeting',
      agenda: { topic: meetState().topic, title: card.title, syms: (meetAgenda().syms || []), note: card.note || '' },
      room: { k: room.k || '', nm: room.nm || '', cap: meetCap(), src: room.src || 0, cross: room.cross || 0 },
      members: meetInvited().map(function (m) {
        var c = m.kind === 'crew' ? (crewInfo(m.p && m.p.role) || {}) : {};
        var books = (m.p && Array.isArray(m.p.books)) ? m.p.books : [];
        return {
          name: m.nm, role: m.role, kind: m.kind,
          skill: String(c.skill || (m.kind === 'sec' ? '안건 정리 · 회의 진행 · 일정' :
            (m.kind === 'adv' ? '교차검증 · 리스크 반대 의견' : '미국주식 분석'))).slice(0, 120),
          buff: books.join('·').slice(0, 80)
        };
      }),
      draft: { sym: card.sym, nm: card.nm, action: card.action, weight: card.weight,
        entry: card.entry, stop: card.stop, target: card.target, conf: card.conf },
      context: meetAIContext(card),
      day: card.day
    };
  }
  function meetAINum(v) { var n = hqNum(v); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
  /* 서버 응답 → 발언 줄 + 결론 카드. 형식이 어긋나면 null(→ 로컬 폴백) */
  function meetAIPack(data, base) {
    if (!data || !data.card || !Array.isArray(data.speeches)) return null;
    var a = data.card, mem = meetInvited(), used = [], lines = [];
    function find(s) {
      var n = String(s || '').replace(/\s+/g, '');
      if (!n) return null;
      for (var i = 0; i < mem.length; i++) {
        var m = mem[i];
        if (used.indexOf(m.id) >= 0) continue;
        if (String(m.nm).replace(/\s+/g, '') === n) return m;
      }
      for (var j = 0; j < mem.length; j++) {
        var x = mem[j];
        if (used.indexOf(x.id) >= 0) continue;
        if (n.indexOf(String(x.nm).replace(/\s+/g, '')) >= 0 || String(x.nm).replace(/\s+/g, '').indexOf(n) >= 0) return x;
      }
      return null;
    }
    data.speeches.forEach(function (s) {
      var txt = String((s && s.text) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!txt) return;
      var m = find(s && s.who);
      if (!m) return;
      used.push(m.id);
      lines.push({ who: m.nm, kind: m.kind, seat: m.id, role: m.role, text: txt });
    });
    if (lines.length < 2) return null;
    var act = String(a.action || base.action);
    if (['매수', '추가', '보유', '축소', '청산', '관망'].indexOf(act) < 0) act = base.action;
    var slotW = /매수|추가/.test(act) ? [10, 50] : (/청산|관망/.test(act) ? [0, 0] : [5, 100]);
    var w = Math.max(slotW[0], Math.min(slotW[1], meetAINum(a.weight != null ? a.weight : base.weight)));
    var entry = meetAINum(a.entry) || base.entry, stop = meetAINum(a.stop) || base.stop, target = meetAINum(a.target) || base.target;
    if (entry > 0 && stop > 0 && stop >= entry * 0.985) stop = Math.round(entry * 0.92 * 100) / 100;   /* 손절 ≥ 진입이면 규칙 위반 — 8% 아래로 보정 */
    if (entry > 0 && target > 0 && target <= entry * 1.015) target = Math.round(entry * 1.08 * 100) / 100;
    var sym = String(a.sym || base.sym).toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 6) || base.sym;
    var card = {
      id: base.id, day: base.day, topic: base.topic, title: base.title, sym: sym, nm: String(a.nm || base.nm).slice(0, 40),
      action: act, weight: Math.round(w), entry: entry, stop: stop, target: target,
      conf: Math.max(40, Math.min(96, Math.round(meetAINum(a.conf) || base.conf))),
      reasons: (Array.isArray(a.reasons) ? a.reasons : base.reasons).map(function (r) { return String(r || '').slice(0, 120); }).filter(Boolean).slice(0, 3),
      dissent: String(a.dissent || base.dissent).slice(0, 240),
      roster: base.roster, cross: base.cross, srcs: base.srcs, score: base.score,
      market: base.market, acts: base.acts, src: 'ai', note: base.note || ''
    };
    if (card.reasons.length < 3) card.reasons = base.reasons;
    if (!card.dissent) card.dissent = base.dissent;
    card.brief = ['시장: ' + (base.market ? (base.market.regime || '') + ' · 공포탐욕 ' + (base.market.fg != null ? base.market.fg : '-') : '-'),
      '종목: ' + card.sym + ' ' + card.nm + ' · 추세 ' + (base.score || '-') + '점',
      '판단: ' + card.action + ' · 비중 ' + card.weight + '% · 손절 ' + hqUSD(card.stop) + ' · 목표 ' + hqUSD(card.target)];
    card.acts = ['다음 정산에서 ' + hqUSD(card.stop) + ' 이탈 여부 점검',
      '목표 ' + hqUSD(card.target) + ' 도달 시 익절 검토'];
    return { card: card, lines: lines.slice(0, 9), model: String(data.model || '') };
  }
  /* hq-ai 회의 호출 — 성공하면 {card, lines, model}, 실패·시간초과면 null */
  function meetAskAI(card) {
    if (typeof fetch !== 'function' || typeof SB_URL === 'undefined' || typeof SB_KEY === 'undefined') return Promise.resolve(null);
    var body = meetAIPayload(card);
    var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 20000) : null;
    return fetch(meetAIUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SB_KEY, 'Authorization': 'Bearer ' + SB_KEY },
      body: JSON.stringify(body),
      signal: ctl ? ctl.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error('hq-ai ' + res.status);
      return res.json();
    }).then(function (data) {
      if (timer) clearTimeout(timer);
      return meetAIPack(data, card);
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return null;
    });
  }

  function meetRun() {
    if (MEET_RUN.busy) return;
    if (MEET_GUEST) { hqToast('👀 참관 모드입니다 — 읽기만 할 수 있습니다', 'warn'); return; }
    var s = meetState(), room = meetRoom();
    if (!room) { hqToast('🏢 내 회의실을 먼저 구매해 주세요', 'warn'); return; }
    if (!SHOP.company) { hqToast('🏢 회사 설립 후 내 회의실을 열 수 있습니다', 'warn'); return; }
    if (!meetCrewAll().length) { hqToast('👥 팀원을 먼저 채용해 주세요 — 🛍️ 상점 · AI 팀원', 'warn'); return; }
    if (meetCardsLeft() <= 0) { hqToast('🗓️ 오늘 결론 카드를 모두 사용했습니다 — 내일 다시 상정해 주세요', 'warn'); return; }
    var card = meetBuildCard();
    if (!card) { hqToast('📋 안건에 쓸 종목 데이터가 없습니다 — 티커를 확인해 주세요', 'warn'); return; }
    s.log = [];
    var ticket = {};
    MEET_RUN.ticket = ticket; MEET_RUN.roomKey = room.k;
    MEET_RUN.busy = true; MEET_RUN.finished = false; MEET_RUN.paused = false;
    MEET_RUN.lines = []; MEET_RUN.idx = 0; MEET_RUN.card = card; MEET_RUN.shown = []; MEET_RUN.ai = '';
    meetClearTimers();
    paintMeetAgenda();
    var prog = document.getElementById('mtProg');
    if (prog) prog.hidden = false;
    var res = document.getElementById('mtResume'); if (res) res.hidden = true;
    meetAppendLog({ who: '📋', kind: 'sys', text: '회의 시작 — ' + card.title + ' · 참석 ' + card.roster.length + '명 · 교차검증 ' + card.cross + '회' });
    var pt0 = document.getElementById('mtProgTxt'), bar0 = document.getElementById('mtProgBar');
    if (pt0) pt0.textContent = '🤖 hq-ai AI 회의 연결 중… (인물별 발언 · 교차검증 · 결론 카드 생성)';
    if (bar0) bar0.style.width = '4%';
    /* ① 안건·명단·실시간 데이터를 hq-ai 로 보내 회의 발언과 결론 카드를 받는다.
       ② 응답이 오면 그 발언으로 3초 릴레이를 진행하고, 네트워크 실패일 때만 로컬 규칙 카드로 폴백한다. */
    meetAskAI(card).then(function (ai) {
      if (!MEET_RUN.busy || MEET_RUN.ticket !== ticket || meetStopIfRoomChanged(meetRoom())) return;
      if (ai) {
        MEET_RUN.card = ai.card;
        MEET_RUN.lines = ai.lines;
        MEET_RUN.ai = 'hq-ai' + (ai.model ? ' · ' + ai.model : '');
        meetAppendLog({ who: '🤖', kind: 'sys', text: 'AI 회의 연결 — 발언 ' + ai.lines.length + '명 · 교차검증 반대 의견 포함 · 결론 카드 ' + ai.card.sym + ' ' + ai.card.action });
      } else {
        MEET_RUN.card = card;
        MEET_RUN.lines = meetStatements(card);
        MEET_RUN.ai = 'local';
        card.src = 'local';
        card.note = 'hq-ai 연결 지연 — 로컬 규칙 엔진 확정';
        meetAppendLog({ who: '🧩', kind: 'sys', text: 'hq-ai 연결이 지연되어 로컬 규칙 엔진으로 진행합니다 — 다시 상정하면 AI 회의로 갱신됩니다' });
      }
      meetBeginRelay();
    });
  }
  /* ⏱️ 발언자 사이 3초 틈 — ① 1.2초 '발언 준비 중' → ② 발언 표시 → ③ 1.8초 호흡 → 다음 발언자
     (2026-11-30 회장님 지시: "서로 너무 빨리 말하면 글이 넘어가버리니깐 약간의 틈을 주자" → 3초)
     · 대표·게스트가 채팅으로 말을 걸면 즉시 멈추고(meetPauseByChat) 답한 뒤
       '▶ 네, 계속 진행해 주세요' 확인을 받아 이어간다. */
  function meetBeginRelay() {
    if (!MEET_RUN.busy) return;
    MEET_RUN.timers.push(setTimeout(meetRunTurn, 260));
  }
  function meetRunTurn() {
    if (meetStopIfRoomChanged(meetRoom())) return;
    var card = MEET_RUN.card;
    if (!MEET_RUN.busy || MEET_RUN.paused || !card) return;
    var pt = document.getElementById('mtProgTxt'), bar = document.getElementById('mtProgBar');
    if (MEET_RUN.idx >= MEET_RUN.lines.length) {
      if (pt) pt.textContent = '회의 진행 완료 · 결론 카드 정리';
      MEET_RUN.timers.push(setTimeout(function () { if (MEET_RUN.busy && !MEET_RUN.paused) meetFinish(card); }, 900));
      return;
    }
    var l = MEET_RUN.lines[MEET_RUN.idx];
    meetPrep(l);
    if (pt) pt.textContent = '회의 진행 ' + (MEET_RUN.idx + 1) + '/' + MEET_RUN.lines.length + ' · ' + l.who + ' 발언 준비';
    MEET_RUN.timers.push(setTimeout(function () {
      if (!MEET_RUN.busy || MEET_RUN.paused) return;
      MEET_RUN.idx++;
      meetAppendLog({ who: l.who, kind: l.kind, text: l.text });
      meetSay(l.seat, l.who, l.role, l.text, l.kind);
      if (bar) bar.style.width = Math.round((MEET_RUN.idx / MEET_RUN.lines.length) * 100) + '%';
      var nxt = MEET_RUN.lines[MEET_RUN.idx];
      if (pt) pt.textContent = nxt
        ? ('회의 진행 ' + MEET_RUN.idx + '/' + MEET_RUN.lines.length + ' · 다음은 ' + nxt.who)
        : ('회의 진행 ' + MEET_RUN.idx + '/' + MEET_RUN.lines.length + ' · 결론 카드 정리');
      if (MEET_RUN.idx >= MEET_RUN.lines.length) {
        MEET_RUN.timers.push(setTimeout(function () { if (MEET_RUN.busy && !MEET_RUN.paused) meetFinish(card); }, 3000));
        return;
      }
      MEET_RUN.timers.push(setTimeout(meetRunTurn, 1800));
    }, 1200));
  }
  function meetNextLine() { return MEET_RUN.lines[MEET_RUN.idx] || null; }
  function meetSecretary() {
    var f = meetInvited().filter(function (x) { return x.kind === 'sec'; })[0];
    return f || null;
  }
  function meetReplyFor(txt) {
    var card = MEET_RUN.card, t = String(txt || ''), up = t.toUpperCase();
    var sec = meetSecretary();
    var who = sec ? sec.nm : '비서';
    var m = /(?:^|[^A-Z])([A-Z]{1,5})(?:[^A-Z]|$)/.exec(up), sym = m ? m[1] : '';
    var text;
    if (/농담|웃|재밌|ㅋㅋ|유머/.test(t)) text = '😄 네, 회의실 분위기 살짝 풀고 갑니다 — 결론은 다시 숫자로 조이겠습니다.';
    else if (/손절|리스크|위험|방어/.test(t)) text = '🛡️ 손절가는 ' + (card ? hqUSD(card.stop) : '—') + ' 그대로 고정입니다 — 이탈하면 다음 정산에서 청산 제안을 올립니다.';
    else if (/카드|결론|비중/.test(t)) text = '🧾 결론 카드는 ' + (card ? (card.sym + ' ' + card.action + ' · 비중 ' + card.weight + '%') : '아직 정리 중') + '입니다 — 남은 발언이 끝나면 확정해 드립니다.';
    else if (sym && sym.length >= 2) text = '📌 ' + sym + ' 말씀 접수했습니다 — 스캐너 점수와 함께 보고 남은 발언에 반영하겠습니다.';
    else text = '📝 "' + t.slice(0, 40) + '" 메모했습니다 — 남은 발언에 반영해서 정리하겠습니다.';
    return { who: who, kind: 'sec', seat: sec ? sec.id : '', text: text };
  }
  function meetGuardBlocked(txt) {
    try {
      var g = HQ_GUARD.check(txt);
      if (g && g.blocked) {
        try { hqGuardGuide(true); } catch (e) { hqToast('🛡️ 욕설·비방은 전송되지 않았어요', 'warn'); }
        return true;
      }
    } catch (e) {}
    return false;
  }
  function meetPauseByChat(txt) {
    if (!MEET_RUN.busy || MEET_RUN.paused) return false;
    var t = String(txt || '').trim();
    if (!t) return false;
    if (meetGuardBlocked(t)) return false;
    var ticket = MEET_RUN.ticket;
    MEET_RUN.paused = true;
    meetClearTimers();
    var whoNm = MEET_GUEST ? '참관 손님' : lbName();
    meetAppendLog({ who: whoNm, kind: 'me', text: t });
    meetSay('', whoNm, '발언', t, 'me');
    setTimeout(function () {
      if (!MEET_RUN.paused || MEET_RUN.ticket !== ticket || meetStopIfRoomChanged(meetRoom())) return;
      var rep = meetReplyFor(t);
      meetAppendLog(rep);
      meetSay(rep.seat, rep.who, '비서 · 답변', rep.text, 'sec');
      setTimeout(function () {
        if (!MEET_RUN.paused || MEET_RUN.ticket !== ticket || meetStopIfRoomChanged(meetRoom())) return;
        var nx = meetNextLine();
        var followSec = nx ? null : meetSecretary();
        var askWho = nx ? nx.who : (followSec ? followSec.nm : '비서');
        var ask = (MEET_GUEST ? '게스트님' : '대표님') + ', '
          + (nx ? ('다음은 ' + nx.who + ' 차례입니다. ') : '이제 결론 카드를 정리할 차례입니다. ')
          + '이제 다음 발언 이어가도 될까요?';
        meetAppendLog({ who: askWho, kind: 'sec', text: ask });
        meetSay(nx ? nx.seat : (followSec ? followSec.id : ''), askWho, '진행 확인', ask, nx ? nx.kind : 'sec');
        var box = document.getElementById('mtResume');
        var tx = document.getElementById('mtResumeTxt');
        if (tx) tx.textContent = ask;
        if (box) box.hidden = false;
        paintMeetAgenda();
      }, 1100);
    }, 700);
    return true;
  }
  function meetResume() {
    if (!MEET_RUN.paused || meetStopIfRoomChanged(meetRoom())) return;
    MEET_RUN.paused = false;
    var box = document.getElementById('mtResume');
    if (box) box.hidden = true;
    var nx = meetNextLine();
    meetAppendLog({ who: '▶', kind: 'sys', text: '회의를 이어갑니다 — ' + (nx ? (nx.who + ' 발언부터') : '결론 카드 정리') });
    paintMeetAgenda();
    hqToast('▶ 회의를 이어갑니다 — ' + (nx ? nx.who + ' 발언부터' : '결론 카드 정리'), 'ok');
    MEET_RUN.timers.push(setTimeout(meetRunTurn, 240));
  }
  function meetFinish(card) {
    var s = meetState(), room = meetRoom();
    if (meetStopIfRoomChanged(room) || !room || !MEET_RUN.busy) return;
    if (!card) card = s.card;
    if (!card) return;
    MEET_RUN.busy = false; MEET_RUN.finished = true; MEET_RUN.ticket = null;
    meetRenderTalk();
    var d = meetToday();
    s.used[d] = meetUsedToday() + 1;
    s.meets = hqNum(s.meets) + 1;
    s.card = card;
    s.log.push({ who: '🧾', kind: 'sys', text: '결론 카드 발행 — ' + card.action + ' ' + card.sym + ' · 비중 ' + card.weight + '% · 손절 ' + hqUSD(card.stop) + ' / 목표 ' + hqUSD(card.target) });
    shopSave();
    meetSaveMinutes(true, card);
    var got = meetTrophyCheck();
    paintMeetAll();
    var prog = document.getElementById('mtProg'), pt = document.getElementById('mtProgTxt');
    if (pt) pt.textContent = '회의 완료 · 오늘 결론 카드 ' + Math.min(room.cards, meetUsedToday()) + '/' + room.cards + '장 발행';
    if (prog) prog.hidden = false;
    paintMeetAgenda();
    hqToast('🧾 결론 카드가 나왔습니다 — ' + card.action + ' ' + card.sym + ' · 확신 ' + card.conf + '%'
      + (got.length ? ' · 🏆 ' + got.map(function (t) { return t.nm; }).join(' · ') : ''), 'ok');
  }
  function meetSaveMinutes(silent, cardArg) {
    var s = meetState(), c = cardArg || s.card;
    if (!c) return;
    var exists = s.minutes.some(function (m) { return m.cid === c.id; });
    if (exists) { if (!silent) hqToast('🗄️ 이미 저장된 회의록입니다', 'ok'); return; }
    var d = new Date(), cardTime = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    s.cardArchive = meetArchiveCards(s, { id: c.id, day: c.day, time: cardTime, card: c });
    s.minutes.unshift({
      cid: c.id, day: c.day, time: cardTime,
      topic: c.title, sym: c.sym, action: c.action, lines: c.brief, acts: c.acts, roster: c.roster, card: c
    });
    s.minutes = s.minutes.slice(0, 30);
    shopSave();
    paintMeetMinutes();
    if (!silent) hqToast('🗄️ 회의록을 저장했습니다 — 이 기기에만 남고 텍스트로 내보낼 수 있습니다', 'ok');
  }
  function meetExport() {
    var s = meetState();
    if (!s.minutes.length) { hqToast('🗄️ 내보낼 회의록이 없습니다', 'warn'); return; }
    var m = s.minutes[0], c = m.card || {};
    var txt = [];
    txt.push('초코퀀트 — 내 회의실 회의록');
    txt.push('일시: ' + m.day + ' ' + (m.time || ''));
    txt.push('안건: ' + (m.topic || '') + ' (' + (c.sym || '') + ')');
    txt.push('참석: ' + (m.roster || []).join(', '));
    txt.push('');
    txt.push('[결론 카드]');
    txt.push('- 종목: ' + (c.sym || '') + ' ' + (c.nm || ''));
    txt.push('- 액션: ' + (c.action || '') + ' / 비중: ' + (c.weight != null ? c.weight + '%' : '—'));
    txt.push('- 진입: ' + (c.entry != null ? hqUSD(c.entry) : '—') + ' · 손절: ' + (c.stop != null ? hqUSD(c.stop) : '—')
      + ' · 목표: ' + (c.target != null ? hqUSD(c.target) : '—'));
    txt.push('- 근거:');
    (c.reasons || []).forEach(function (r) { txt.push('  · ' + r); });
    txt.push('- 반대 의견: ' + (c.dissent || ''));
    txt.push('- 확신도: ' + (c.conf != null ? c.conf + '%' : '—'));
    txt.push('');
    txt.push('[액션 아이템]');
    (m.acts || []).forEach(function (a) { txt.push('- ' + a); });
    txt.push('');
    txt.push('※ ' + ((c && c.src === 'ai') ? 'hq-ai AI 회의 카드' : '로컬 규칙 엔진 카드') + ' · 이 기기에만 저장 · 서버에 올리지 않습니다.');
    var text = txt.join('\n');
    try {
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '초코퀀트-회의록-' + m.day + '.txt';
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 1200);
      hqToast('⬇️ 회의록 텍스트를 내보냈습니다', 'ok');
    } catch (e) {
      try { if (navigator.clipboard) navigator.clipboard.writeText(text); hqToast('📋 회의록을 클립보드에 복사했습니다', 'ok'); }
      catch (e2) { hqToast('내보내기를 지원하지 않는 브라우저입니다', 'warn'); }
    }
  }
  function meetTrophyCheck() {
    var s = meetState(), got = [];
    MEET_TROPHY.forEach(function (t) {
      if (!s.trophies[t.k] && t.ok(s)) { s.trophies[t.k] = meetToday(); got.push(t); }
    });
    if (got.length) {
      shopSave();
      setTimeout(function () { try { hqToast('🏆 트로피 획득 — ' + got.map(function (t) { return t.em + ' ' + t.nm; }).join(' · '), 'ok'); } catch (e) {} }, 400);
    }
    return got;
  }

  /* ── 결론 적용 · 규칙 고정 · 다음 정산 점검 ───────────────────────────── */
  function meetApplyCard() {
    if (MEET_GUEST) { hqToast('👀 참관 모드에서는 적용할 수 없습니다', 'warn'); return; }
    var s = meetState(), c = s.card;
    if (!c) return;
    if (s.applied === c.id) { hqToast('✅ 이미 적용된 카드입니다', 'ok'); return; }
    var released = s.applied && s.applied !== c.id ? s.applied : '';
    s.applied = c.id;
    s.pin = { id: c.id, sym: c.sym, entry: c.entry, stop: c.stop, target: c.target, day: c.day, appliedDay: meetToday() };
    var room = meetRoom(), add = room ? room.loyal : 3;
    meetInvited().forEach(function (m) {
      if (m.kind === 'crew') {
        var p = personById(m.id);
        if (p) { p.loyal = Math.min(100, personLoyal(p) + add); p.xp = Math.max(0, hqNum(p.xp)); }
      }
    });
    try {
      var st = secState();
      if (st.emp) st.loyal = Math.min(100, hqNum(st.loyal == null ? 80 : st.loyal) + add);
      var ad = advState();
      if (!ad.loyals || typeof ad.loyals !== 'object') ad.loyals = {};
      ad.list.forEach(function (id) {
        var cur = (ad.loyals[id] == null) ? 70 : hqNum(ad.loyals[id]);
        ad.loyals[id] = Math.min(100, cur + Math.max(1, Math.round(add / 2)));
      });
    } catch (e) {}
    shopSave();
    paintMeetAll();
    hqToast('✅ 결론 카드를 적용했습니다 — ' + c.sym + ' 목표 ' + hqUSD(c.target) + ' · 손절 ' + hqUSD(c.stop)
      + ' 규칙 고정 · 충성 +' + add + (released ? ' · 이전 카드 효과 해제' : ''), 'ok');
  }
  function meetSettle() {
    var s = meetState(), pin = s.pin;
    if (!pin || typeof pin !== 'object') return;
    var d = meetToday();
    if (s.settleDay === d) return;
    s.settleDay = d;
    var t = meetTick(pin.sym);
    if (!t || !t.price) { shopSave(); return; }
    var stt, msg, hit = false;
    if (t.price <= pin.stop) { stt = '손절가 이탈'; msg = '청산 제안 — 손절가를 지켰습니다'; hit = true; }
    else if (t.price >= pin.target) { stt = '목표가 도달'; msg = '익절 검토 — 목표가에 닿았습니다'; hit = true; }
    else { stt = '구간 유지'; msg = '보유 유지 — ' + hqUSD(t.price); }
    s.lastCheck = { d: d, sym: pin.sym, price: t.price, stt: stt, msg: msg };
    if (hit) {
      s.hits = hqNum(s.hits) + 1; s.streak = hqNum(s.streak) + 1;
      if (s.streak > hqNum(s.best)) s.best = s.streak;
      try {
        meetInvited().forEach(function (m) {
          if (m.kind === 'crew') { var p = personById(m.id); if (p) p.loyal = Math.min(100, personLoyal(p) + 6); }
        });
      } catch (e) {}
      meetTrophyCheck();
    } else { s.streak = 0; }
    s.minutes.unshift({
      cid: 'chk' + Date.now().toString(36), day: d, time: '', topic: '규칙 점검', sym: pin.sym, action: stt,
      lines: ['규칙 고정 카드 점검 — ' + pin.sym + ' 현재 ' + hqUSD(t.price), msg], acts: [msg], roster: [], card: null
    });
    s.minutes = s.minutes.slice(0, 30);
    shopSave();
    if (hit) setTimeout(function () { try { hqToast('🏁 ' + pin.sym + ' ' + stt + ' — ' + msg + ' · 충성 +6 · 연속 ' + hqNum(s.streak) + '회', 'ok'); } catch (e) {} }, 3600);
    try { paintMeetAll(); } catch (e) {}
  }

  /* ── 방 전환 · 초대 · 공개범위 ───────────────────────────────────────── */
  function meetEnter() {
    if (MEET_SIM_ON) return;
    if (!meetRoom() || (!SHOP.company)) {
      hqToast(!SHOP.company ? '🔒 회사 설립 후 내 회의실을 열 수 있습니다 — 🛍️ 상점에서 창업해 주세요'
        : '🏢 상점에서 내 회의실을 먼저 구매해 주세요', 'warn');
      try { hqOpenLockShop(true, false, document.activeElement); } catch (e) {}
      return;
    }
    try {
      if (!document.body.classList.contains('meet-alt') && window.hqMeetCast) window.hqMeetCast.reset();
      document.body.classList.add('meet-alt');
    } catch (e) {}
    paintMeetStage();
    try { hqRoomBg(); } catch (e) {}
    hqToast('🏢 ' + meetRoom().nm + ' — 내 팀원만 소집합니다 · 📋 회의 열기로 안건을 올리세요', 'ok');
  }
  function meetLeaveStage() {
    try { document.body.classList.remove('meet-alt'); } catch (e) {}
  }
  /* ✕ (2026-12-01 #34518) — 하위 창을 닫을 때 메인으로 빠지지 않고
     직전 화면(내 회사 = 내 사무실 무대)으로 돌아간다. */
  function meetBackToCompany() {
    try { meetLeaveStage(); } catch (e) {}
    try { meetView(window.__HQ_MEET_BACK || 'office'); } catch (e2) {}
  }
  var MEET_MODAL_OPEN_REVISION = 0;
  function meetGoOffice(shortcut) {
    if (!SHOP.company || MEET_GUEST) return;
    var modal = shortcut.closest('#meetModal');
    if (modal) {
      if (!modal.classList.contains('open') || modal.classList.contains('ckq-dinner-active')) return;
      MEET_MODAL_OPEN_REVISION++;
      // This is an explicit destination, not Back to a previous modal.
      if (typeof HQ_ROOM_STACK !== 'undefined') HQ_ROOM_STACK.length = 0;
      closeRoomEl(modal);
    }
    meetView('office');
  }
  function meetView(which) {
    if (which === 'meet') { meetEnter(); return; }
    meetLeaveStage();
    if (which === 'main') {
      try { applyOffice('default'); } catch (e) {}
      hqToast('🏛️ 본사 대회의실 — 본사 직원 10인과 게스트가 함께합니다', 'ok');
    } else {
      if (!SHOP.company) { hqToast('🔒 내 사무실은 창업 후 열립니다', 'warn'); return; }
      try { applyOffice(officeReturnKey()); } catch (e) {}
      hqToast('🏢 내 사무실 — 가구 배치와 회사 경영은 🛍️ 상점 · 🛏️ 게스트룸에서', 'ok');
    }
    try { paintMeetStage(); } catch (e) {}
  }
  function meetInvite(id) {
    if (MEET_GUEST) return;
    var s = meetState(), cap = meetCap();
    var current = meetInvited(), ids = current.map(function (m) { return m.id; });
    var person = meetAllMembers().find(function (m) { return m.id === id; });
    if (!person) return;
    var at = ids.indexOf(id);
    if (at >= 0) ids.splice(at, 1);
    else {
      if (person.kind==='adv' && current.filter(function (m) { return m.kind==='adv'; }).length>=meetAdvisorInviteMax()) {
        hqToast('이번 회의에는 고문을 최대 '+meetAdvisorInviteMax()+'명까지 부를 수 있어요. 다른 고문을 제외한 뒤 선택해 주세요.','warn');
        return;
      }
      if (ids.length >= cap) {
        hqToast('👥 소집 상한 ' + cap + '명 — 사무실이나 회의실을 올리면 더 부를 수 있습니다', 'warn');
        return;
      }
      ids.push(id);
    }
    s.invite = ids;
    s.inviteTouched = true;
    shopSave();
    paintMeetRoster();
    paintMeetHero();
    paintMeetStage();
  }
  /* ✅ 전체 선택 / ⬜ 전체 해제 (정원까지) */
  function meetInviteAll() {
    if (MEET_GUEST) return;
    var s = meetState(), cap = meetCap();
    s.invite = meetLimitInvited(meetAllMembers(),cap).map(function (m) { return m.id; });
    s.inviteTouched = true;
    shopSave();
    paintMeetRoster(); paintMeetHero(); paintMeetStage();
  }
  function meetInviteNone() {
    if (MEET_GUEST) return;
    var s = meetState();
    s.invite = [];
    s.inviteTouched = true;
    shopSave();
    paintMeetRoster(); paintMeetHero(); paintMeetStage();
  }
  function meetSetPublic(p) {
    var s = meetState();
    s.pub = p;
    shopSave();
    paintMeetPublic();
    hqToast(p === 'private' ? '🔒 회의를 비공개로 바꿨습니다 — 초대 링크가 없습니다'
      : (p === 'observe' ? '👀 참관 모드 — 링크를 가진 손님은 읽기만 하고 질문 3개를 남길 수 있습니다'
        : '🌐 공개 — 질문·방명록·👏 반응을 받습니다'), 'ok');
  }
  function meetGuestbook() {
    var inp = document.getElementById('mtGbIn');
    if (!inp) return;
    var txt = String(inp.value || '').trim().slice(0, 60);
    if (!txt) { hqToast('한 줄을 적어 주세요', 'warn'); return; }
    if (meetGuardBlocked(txt)) return;
    var s = meetState(), d = meetToday();
    if (MEET_GUEST) {
      if (s.gqDay !== d) { s.gqDay = d; s.gq = 0; }
      if (hqNum(s.gq) >= 3) { hqToast('👀 참관 손님은 질문 3개까지 남길 수 있습니다', 'warn'); return; }
      s.gq = hqNum(s.gq) + 1;
    }
    s.guestbook.push({ nm: MEET_GUEST ? '참관 손님' : lbName(), txt: txt, day: d, guest: !!MEET_GUEST });
    s.guestbook = s.guestbook.slice(-30);
    inp.value = '';
    shopSave();
    paintMeetPublic();
    hqToast(MEET_GUEST ? '👀 질문을 남겼습니다 — 대표가 회의에서 확인합니다' : '💬 방명록을 남겼습니다', 'ok');
  }


  /* ══ 🧪 AI 대표 회의실 시뮬레이션 ═══════════════════════════════════════
     · 새 기능 원칙(2026-11-30 회장님): "새로 업데이트 되는 기능은 AI 시뮬 돌릴 때
       같이 써볼 수 있도록 반영" → 창업한 AI 대표가 내 회의실 C→B→A→S를 실제로
       구매·업그레이드하고, 안건 회의 → 결론 카드 → 규칙 고정 → 다음 날 정산까지
       이 화면의 진짜 함수(meetBuyFinal·meetBuildCard·meetApplyCard·meetSettle)로 돌린다.
     · 내 지갑·회의록·회의실 상태는 절대 건드리지 않는다(SHOP 스냅샷 후 복원,
       shopSave 는 시뮬 중 잠시 무력화). 결과는 수익·밸런스·적중·에러로 보고한다. */
    var MEET_SIM_ON;
  function meetSimHash(str) {
    var h = 2166136261, s = String(str || '');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  /* ══ 🇺🇸 미국 증시 휴장일 (NYSE·NASDAQ 전일 휴장) 2025~2027 ══
     · 시뮬레이션 거래일 역산에서 **공휴일을 빼야** 실데이터(HQ_SIM)와 정확히 맞는다
       (2026-11-30 회장님 지시 #29059 "공휴일 포함").
     · 예) asOf=2026-11-27 · 63거래일 → 2026-08-31 (9/7 노동절 · 11/26 추수감사절 제외).
       같은 세트로 126·189·252거래일을 역산하면 2026-06-01 · 2026-03-02 · 2025-11-26 으로
       HQ_SIM 의 실제 네 구간 시작일과 모두 일치한다(검증 완료).
     · 반일장(추수감사절 다음 날 등)은 **거래일**이므로 넣지 않는다 — 2026-11-27 asOf 그대로.
     · 연말 데이터 갱신 때 다음 해 세트를 보태 3년 치를 유지한다. */
    var US_MKT_HOLIDAYS;
  function simIsMarketDay(iso) {
    var d = new Date(String(iso) + 'T00:00:00Z');
    if (isNaN(d.getTime())) return false;
    var w = d.getUTCDay();
    return w !== 0 && w !== 6 && !US_MKT_HOLIDAYS[String(iso)];
  }
  /* ══ 🗓️ 시뮬레이션 기간 — 최신 시장일(asOf)에서 끝나도록 역산 (2026-11-30 회장님 지시 #28951·#28969·#29059) ══
     · 최신 시장 기준일: CKQ_MARKET.asOf → CKQ_WALL.asOf → 오늘(UTC) 순.
     · 예) asOf=2026-11-27, 3개월(63거래일)이면 시작 = 최신일에서 63거래일 전, 종료 = 최신일.
     · 거래일은 월~금 − US_MKT_HOLIDAYS(미국 증시 휴장일) — asOf 가 휴장일·주말이면 직전 거래일로 내린다.
     · 카드 5일 정산용으로 최신일 뒤 여유 8칸을 더 만든다(역시 휴장일은 건너뛴다). */
  function simMarketAsOf() {
    var s = '';
    try { s = String((window.CKQ_MARKET && window.CKQ_MARKET.asOf) || (window.CKQ_WALL && window.CKQ_WALL.asOf) || ''); } catch (e) { s = ''; }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    try { return new Date().toISOString().slice(0, 10); } catch (e) { return '2026-11-27'; }
  }
  function simDateTable(asOfIso, days) {
    var end = new Date(String(asOfIso) + 'T00:00:00Z');
    if (isNaN(end.getTime())) end = new Date('2026-11-27T00:00:00Z');
    /* asOf 가 주말·휴장일이면 직전 거래일이 구간의 끝 — 휴장일을 asOf 로 받아도 하루씩 어긋나지 않게 */
    while (!simIsMarketDay(end.toISOString().slice(0, 10))) end.setUTCDate(end.getUTCDate() - 1);
    var cur = new Date(end.getTime()), back = 0;
    while (back < Math.max(0, days - 1)) {
      cur.setUTCDate(cur.getUTCDate() - 1);
      if (simIsMarketDay(cur.toISOString().slice(0, 10))) back++;
    }
    var out = [];
    while (out.length < days + 8) {
      var iso = cur.toISOString().slice(0, 10);
      if (simIsMarketDay(iso)) out.push(iso);
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return out;
  }
  function meetSimPrice(sym, day, basePrice) {
    var base = basePrice > 0 ? basePrice : 100;
    var seed = meetSimHash(sym) % 2147483647;
    var p = base;
    for (var i = 0; i <= day; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      var r = (seed / 2147483648 - 0.48) * 0.085;      /* 하루 ±4% 안팎 — 손절·목표가 닿는지 보려고 */
      p = Math.max(1, p * (1 + r));
    }
    return Math.round(p * 100) / 100;
  }
  function meetSimWallet() {
    var roles = ['analyst', 'scout', 'value', 'guard', 'macro'];
    var names = ['김서연', '박도현', '정유진', '최준혁', '한지우'];
    var people = roles.map(function (r, i) {
      return { id: 'sim' + i, role: r, name: names[i], books: [], pnl: 0, loyal: 70,
        lv: 1 + i, xp: 800 * i, rank: '', sal: 0, careDay: '', fbDay: '', photo: i };
    });
    return {
      v: 1, name: 'AI 대표', granted: true, spent: 0, bonus: 0, prize: 0, pnlCut: 0, earn: 0, cashAdj: 0,
      /* 🏁 2026-11-30 회장님 지시(#30421 "시작하면 다같은 조건에서 시작해야지")
         · 시뮬도 실제 참가자와 똑같이 **현금 10,000 G · 빈 손**에서 출발한다(prize 0).
         · 차이는 성향·전략(play)뿐 — 예전의 prize 80,000(90,000 G 시드)은 조건이 달랐다. */
      company: 'AI 시뮬 회사', office: 'garage',
      owned: { black: 1, navy: 1, hood: 1 }, accs: { none: 1 },
      crew: roles.slice(), crewDay: '', people: people,
      bank: { dep: 0, loan: 0, cash: 0, hist: [] },
      books: [], booksOwn: {}, items: {}, furn: { adv: {}, sec: {} }, gbr: {},
      sec: { emp: 'f4', rel: 60, loyal: 80, gifts: 0, up: {}, orders: [] },
      adv: { list: ['f1', 'f3'], rel: { f1: 55, f3: 50 }, loyals: { f1: 80, f3: 75 } },
      motors: { rel: 0, gifts: 0, cars: [], cfg: {}, log: [] },
      ck6: { hall: {}, trades: {} }, ck5: {}, insure: { act: [], hist: [], cd: {} },
      room: { adv: {}, sec: {} }, equity: {}, depts: [], battles: [],
      meet: { grade: '', topic: 'scan', sym: '', invite: [], inviteTouched: false, pub: 'private',
        minutes: [], watch: [], guestbook: [], trophies: {}, meets: 0, hits: 0, streak: 0, best: 0,
        used: {}, log: [], card: null, applied: '', pin: null }
    };
  }
  function runFullSim(days) {
    days = Math.max(10, Math.min(90, hqNum(days) || 40));
    if (MEET_SIM_ON) return { ok: false, error: '이미 시뮬레이션이 실행 중입니다' };
    MEET_SIM_ON = true;
    var wasInMeeting = document.body.classList.contains('meet-alt');
    var out = document.getElementById('mtSimOut');
    var snapSHOP = null;
    try { snapSHOP = JSON.parse(JSON.stringify(SHOP)); } catch (e) { snapSHOP = null; }
    var realToday = meetToday, realTick = meetTick, realSave = shopSave, realToast = hqToast, realLb = lbPush;
    var simDay = 0;
    /* 🗓️ 시뮬 날짜표 — 최신 시장일(asOf)에 **끝나는** 구간(최신일 - (days-1)거래일 ~ 최신일) */
    var simAsOf = simMarketAsOf(), simDates = simDateTable(simAsOf, days);
    var rep = { ok: true, days: days, rooms: [], meetings: 0, cards: 0, hits: 0, errors: [],
      balances: [], start: 0, end: 0, spend: 0, loyalty: [], notes: [], cardPnlUsd: 0,
      basis: { asOf: simAsOf, start: simDates[0], end: simDates[days - 1], days: days } };
    try {
      SHOP = meetSimWallet();
      shopSave = function () {};
      hqToast = function () {};
      lbPush = function () {};
      meetToday = function () { return simDates[Math.min(simDates.length - 1, Math.max(0, simDay))]; };
      meetTick = function (t) {
        var rt = null;
        try { rt = realTick(t); } catch (e) { rt = null; }
        var sc = window.CKQ_SCAN && window.CKQ_SCAN.tickers ? window.CKQ_SCAN.tickers[String(t).toUpperCase()] : null;
        var base = null;
        if (sc) base = { sym: String(t).toUpperCase(), nm: sc.n || t, chg: String(sc.c || ''), trend: hqNum(sc.ts), tst: sc.tst || '',
          swing: hqNum(sc.ws), wst: sc.wst || '', src: '스캐너', fg: hqNum((window.CKQ_WALL || {}).fg && window.CKQ_WALL.fg.score),
          rating: String(((window.CKQ_WALL || {}).fg || {}).rating || ''), regime: String(((window.CKQ_WALL || {}).qqq || {}).regime || ''),
          above100: !!(((window.CKQ_WALL || {}).qqq || {}).above100) };
        else base = { sym: String(t).toUpperCase(), nm: String(t).toUpperCase(), chg: '', trend: 50, tst: '', swing: 50, wst: '', src: '시장', fg: 50, rating: '', regime: '', above100: false };
        base.price = meetSimPrice(base.sym, simDay, rt && rt.price ? rt.price : 100);
        return base;
      };
      var st0 = meetState();
      try { qstSimReset(); } catch (e) {}
      rep.start = shopBalance();
      for (var d = 0; d < days; d++) {
        simDay = d;
        try {
          var grade = meetState().grade;
          var room = meetRoom();
          /* 사무실 성장 — 회의실 5종이 사무실과 1:1 이므로 시뮬 안에서도 사무실을 함께 올린다 */
          var offPrev = SHOP.office;
          if (d >= 4 && SHOP.office === 'garage') SHOP.office = 'wall';
          if (d >= 10 && SHOP.office === 'wall') SHOP.office = 'sky';
          if (d >= 18 && SHOP.office === 'sky') SHOP.office = 'cyber';
          if (d >= 28 && SHOP.office === 'cyber') SHOP.office = 'salon';
          /* 🔒 사무실을 옮기면 이전 사무실의 회의실은 쓰지 않는다 → 70% 매각(#35147 1:1 규칙) */
          if (offPrev !== SHOP.office) {
            MEET_ROOMS.forEach(function (rr) {
              if (meetRoomOwned(rr.k) && meetRoomOffice(rr) !== meetOfficeKey()) {
                try { meetSellRoom(rr.k, true); } catch (e) {}
              }
            });
            if (meetState().grade && meetRoomOffice(meetRoomBy(meetState().grade)) !== meetOfficeKey()) meetState().grade = '';
          }
          /* 회의실 구매 — 사무실 1:1 · 정가(차액 업그레이드 없음) */
          function tryBuy(k) {
            var r = meetRoomBy(k); if (!r) return;
            var cur = meetRoom();
            if (cur && cur.k === k) return;
            if (!meetNeedOk(r)) return;
            var cost = meetPurchaseStatus(r).cost;
            var before = meetState().grade;
            if (cost > shopBalance()) return;
            meetBuyFinal(k, cost);
            var after = meetState().grade;
            if (after === k && after !== before) {
              rep.rooms.push({ day: d, k: k, cost: cost, up: false });
              rep.spend += cost;
            }
          }
          if (d >= 1) tryBuy('C');
          if (d >= 6) tryBuy('B');
          if (d >= 14) tryBuy('A');
          if (d >= 24) tryBuy('S');
          if (d >= 30) tryBuy('SS');
          /* 회의 → 결론 카드 → 규칙 고정 */
          var roomNow = meetRoom();
          if (roomNow && meetCrewAll().length && meetCardsLeft() > 0) {
            meetState().topic = ['scan', 'hold', 'rebalance', 'scan'][d % 4];
            var card = meetBuildCard();
            if (card) {
              meetState().card = card;
              meetState().used[meetToday()] = meetUsedToday() + 1;
              meetState().meets = hqNum(meetState().meets) + 1;
              rep.meetings++; rep.cards++;
              meetApplyCard();
              rep.loyalty.push(Math.round(meetInvited().reduce(function (s2, m) {
                return s2 + (m.kind === 'crew' && m.p ? personLoyal(m.p) : 70);
              }, 0) / Math.max(1, meetInvited().length)));
            }
          }
          /* 결론 카드 → 이후 5일 정산 — 손절/목표 판정(시뮬 가격 경로) · 가상 손익도 계산 */
          var horizon = 5, step = 1, exitPx = null;
          var beforeHits = hqNum(meetState().hits);
          var cardNow = meetState().card;
          if (cardNow && (cardNow.action === '매수' || cardNow.action === '추가')) {
            var entryPx = cardNow.entry, stopPx = cardNow.stop, tgtPx = cardNow.target, w = hqNum(cardNow.weight);
            for (var k = 1; k <= horizon; k++) {
              simDay = d + k; step = k;
              try { exitPx = meetTick(cardNow.sym).price; } catch (e) { exitPx = entryPx; }
              meetSettle();
              if (hqNum(meetState().hits) > beforeHits) break;
              if (exitPx <= stopPx || exitPx >= tgtPx) break;
            }
            var pct = 0;
            if (hqNum(meetState().hits) > beforeHits) pct = (exitPx >= tgtPx ? (tgtPx / entryPx - 1) : (stopPx / entryPx - 1)) * 100;
            else if (exitPx && entryPx) pct = (exitPx / entryPx - 1) * 100;
            rep.cardPnlUsd += Math.round(shopBalance() * (w / 100) * (pct / 100));
          } else {
            simDay = d + 1; meetSettle();
            if (hqNum(meetState().hits) > beforeHits) rep.hits++;
          }
          if (hqNum(meetState().hits) > beforeHits) rep.hits++;
          d += (step - 1);
          rep.balances.push(Math.round(shopBalance()));
          try { qstSimDay(d, rep); } catch (e) { rep.errors.push('quest day ' + d + ': ' + (e && e.message || e)); }
        } catch (err) {
          rep.errors.push('day ' + d + ': ' + String(err && err.message || err));
          if (rep.errors.length > 8) break;
        }
      }
      rep.end = shopBalance();
      rep.ok = rep.errors.length === 0;
      rep.note = 'AI 대표가 실제 규칙으로 회의실을 사고·올리고·회의해 본 결과입니다.';
    } catch (e) {
      rep.ok = false;
      rep.errors.push(String(e && e.message || e));
    } finally {
      try { SHOP = snapSHOP || SHOP; } catch (e) {}
      meetToday = realToday; meetTick = realTick; shopSave = realSave; hqToast = realToast; lbPush = realLb;
      MEET_SIM_ON = false;
      try {
        document.body.classList.toggle('meet-alt', wasInMeeting);
        syncOfficeScene();
        hqRoomBg();
      } catch (e) {}
      try { shopSave(); } catch (e) {}
      try { paintShop(); } catch (e) {}
      try { paintMeetAll(); } catch (e) {}
    }
    try {
      var lastRoom = null;
      rep.rooms.forEach(function (x) { lastRoom = x.k; });
      var html = '🗓️ <b>' + esc(rep.basis.start) + ' ~ ' + esc(rep.basis.end) + '</b>'
        + ' <span class="ok">(' + rep.days + '거래일 · 최신 시장일 ' + esc(rep.basis.asOf) + ' 까지)</span>\n'
        + '<b>' + (rep.ok ? '✅ 정상 완료' : '⚠️ 에러 ' + rep.errors.length + '건') + '</b> · ' + rep.days + '일 · '
        + '회의 <b>' + rep.meetings + '</b>회 · 카드 <b>' + rep.cards + '</b>장 · 적중 <b>' + rep.hits + '</b>건'
        + (rep.cards ? ' (' + Math.round(rep.hits / Math.max(1, rep.cards) * 100) + '%)' : '') + ' · '
        + '회의실 지출 <b>' + hqGold(rep.spend) + '</b> · 카드 가상손익 <b>' + hqSigned(rep.cardPnlUsd) + '</b>\n'
        + '경로: ' + (rep.rooms.length ? rep.rooms.map(function (x) { return 'D+' + x.day + ' ' + x.k + '(' + hqGold(x.cost) + ')'; }).join(' → ') : '구매 없음')
        + '\n잔액: ' + hqGold(rep.start) + ' → <b>' + hqGold(rep.end) + '</b> · 평균 충성 '
        + (rep.loyalty.length ? Math.round(rep.loyalty.reduce(function (a, b) { return a + b; }, 0) / rep.loyalty.length) + '%' : '—')
        + (typeof qstSimReportHTML === 'function' ? qstSimReportHTML(rep) : '')
        + (rep.errors.length ? '\n<span class="bad">' + esc(rep.errors.slice(0, 3).join(' · ')) + '</span>' : '')
        + '\n<span class="ok">내 지갑·회의록은 그대로 — 시뮬 상태는 복원했습니다.</span>';
      if (out) out.innerHTML = html;
    } catch (e) {}
    return rep;
  }

  /* ── 초기화 · 이벤트 연결 ─────────────────────────────────────────────── */
  function meetInit() {
    try { HQ_ROOMS.meet = 'meetModal'; } catch (e) {}
    /* 본사 대회의실(main)에서 내 직원 소집을 누르면 안내만 — 실제 소집은 내 회의실에서 */
    document.addEventListener('click', function (e) {
      if (e.target.closest('#msX')) { e.preventDefault(); meetBackToCompany(); return; }
      var toOffice = e.target.closest('[data-meet-office-shortcut]');
      if (toOffice) { e.preventDefault(); meetGoOffice(toOffice); return; }
      var v = e.target.closest('[data-hqview]');
      if (v) { e.preventDefault(); meetView(v.getAttribute('data-hqview')); return; }
      var b = e.target.closest('[data-meetbuy]');
      if (b) { e.preventDefault(); meetBuy(b.getAttribute('data-meetbuy')); return; }
      var msl = e.target.closest('[data-meetsell]');
      if (msl) { e.preventDefault(); meetSellRoom(msl.getAttribute('data-meetsell')); return; }
      var tp = e.target.closest('[data-mtopic]');
      if (tp) {
        e.preventDefault();
        if (MEET_GUEST) return;
        var s = meetState();
        s.topic = tp.getAttribute('data-mtopic');
        if (s.topic !== 'free') { var ag = meetAgenda(); s.sym = ag.syms[0] || s.sym; }
        shopSave(); paintMeetAgenda(); return;
      }
      var sy = e.target.closest('[data-msym]');
      if (sy) {
        e.preventDefault();
        if (MEET_GUEST) return;
        var st = meetState(); st.sym = sy.getAttribute('data-msym'); if (st.topic !== 'free') st.topic = 'free';
        shopSave(); paintMeetAgenda(); return;
      }
      var iv = e.target.closest('[data-minvite]');
      if (iv) { e.preventDefault(); meetInvite(iv.getAttribute('data-minvite')); return; }
      if (e.target.closest('[data-minv-all]')) { e.preventDefault(); meetInviteAll(); return; }
      if (e.target.closest('[data-minv-none]')) { e.preventDefault(); meetInviteNone(); return; }
      var pb = e.target.closest('[data-mpub]');
      if (pb) { e.preventDefault(); if (MEET_GUEST) return; meetSetPublic(pb.getAttribute('data-mpub')); return; }
      if (e.target.closest('#mtStart')) { e.preventDefault(); meetRun(); return; }
      if (e.target.closest('#mtResumeGo')) { e.preventDefault(); meetResume(); return; }
      if (e.target.closest('#mtSimBtn')) {
        e.preventDefault();
        var o = document.getElementById('mtSimOut');
        if (o) o.textContent = '⏳ 40일 시뮬레이션 실행 중…';
        setTimeout(function () { try { runFullSim(40); } catch (err) { if (o) o.textContent = '⚠️ ' + String(err && err.message || err); } }, 60);
        return;
      }
      if (e.target.closest('[data-mcapply]')) { e.preventDefault(); meetApplyCard(); return; }
      if (e.target.closest('[data-mcwatch]')) {
        e.preventDefault();
        var c = meetState().card; if (!c) return;
        var w = meetState().watch;
        if (!w.some(function (x) { return x.sym === c.sym && x.target === c.target; })) {
          w.unshift({ sym: c.sym, entry: c.entry, stop: c.stop, target: c.target, day: c.day });
          meetState().watch = w.slice(0, 12); shopSave(); paintMeetWatch();
          hqToast('📌 워치리스트에 담았습니다 — ' + c.sym + ' 손절 ' + hqUSD(c.stop), 'ok');
        } else hqToast('📌 이미 담긴 카드입니다', 'ok');
        return;
      }
      if (e.target.closest('[data-mcagain]')) {
        e.preventDefault();
        if (MEET_GUEST) return;
        if (meetCardsLeft() <= 0) { hqToast('🗓️ 오늘 카드를 모두 사용했습니다', 'warn'); return; }
        meetRun(); return;
      }
      if (e.target.closest('[data-mcsave]')) { e.preventDefault(); meetSaveMinutes(false); return; }
      if (e.target.closest('#mtExport')) { e.preventDefault(); meetExport(); return; }
      if (e.target.closest('#mtLinkCopy')) {
        e.preventDefault();
        var inp = document.getElementById('mtLinkIn');
        try {
          if (navigator.clipboard) navigator.clipboard.writeText(inp.value);
          else { inp.select(); document.execCommand('copy'); }
          hqToast('🔗 참관 링크를 복사했습니다', 'ok');
        } catch (err) { hqToast('링크를 길게 눌러 복사해 주세요', 'warn'); }
        return;
      }
      if (e.target.closest('#mtGbGo')) { e.preventDefault(); meetGuestbook(); return; }
      if (e.target.closest('#mtLogTog')) {
        e.preventDefault();
        var lg = document.getElementById('mtLog'), tg = document.getElementById('mtLogTog');
        if (lg) { lg.hidden = !lg.hidden; }
        if (tg) tg.setAttribute('aria-expanded', lg && !lg.hidden ? 'true' : 'false');
        return;
      }
      if (e.target.closest('[data-meet-summon]')) {
        e.preventDefault();
        hqToast('🏛️ 본사 대회의실에서는 개인 팀원을 부를 수 없습니다 — 내 회의실에서 소집해 주세요', 'warn');
        try { openRoom('meet'); paintMeetAll(); } catch (e2) {}
        return;
      }
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var t = e.target;
      if (!t) return;
      if (t.id === 'mtSymIn') {
        e.preventDefault();
        var rawSym = String(t.value || '');
        if (meetGuardBlocked(rawSym)) { try { t.value = ''; } catch (x) {} return; }
        var st = meetState(); st.sym = rawSym.toUpperCase(); st.topic = 'free';
        shopSave(); paintMeetAgenda();
      } else if (t.id === 'mtGbIn') { e.preventDefault(); meetGuestbook(); }
    });
    /* paintShop 확장 — 상점을 다시 그릴 때 회의실 카드도 같이 그린다 */
    var _paintShopM = paintShop;
    paintShop = function () {
      var r = _paintShopM.apply(null, arguments);
      try { paintMeetShop(); } catch (e) {}
      try { if (hqRoomEl('meet') && hqRoomEl('meet').classList.contains('open')) paintMeetAll(); } catch (e) {}
      return r;
    };
    /* openRoom 확장 — 회의실 창을 열 때 데이터를 채운다 */
    var _openRoomM = openRoom;
    openRoom = function (k) {
      var r = _openRoomM.apply(null, arguments);
      if (k === 'meet') {
        var revision = ++MEET_MODAL_OPEN_REVISION;
        try { paintMeetAll(); } catch (e) {}
        /* 🐛 상점 → 내 회의실로 바로 넘어갈 때, 상점을 닫는 순간의 history.back() 이
           popstate 로 회의실 창까지 닫아버리는 문제 — 한 박자 뒤에 확실히 다시 연다. */
        setTimeout(function () {
          try {
            if (revision !== MEET_MODAL_OPEN_REVISION) return;
            var el = hqRoomEl('meet');
            if (el && !el.classList.contains('open')) { _openRoomM('meet'); paintMeetAll(); }
          } catch (e) {}
        }, 140);
      }
      return r;
    };
    /* 사무실 이사/본사 복귀 시 회의실 무대는 닫는다 */
    var _applyOfficeM = applyOffice;
    applyOffice = function (k) {
      try { meetLeaveStage(); } catch (e) {}
      return _applyOfficeM.apply(null, arguments);
    };
    /* 파산 청산 시 회의실·회의록·카드도 초기화 (설계서 QA #5) */
    var _bankDeclareM = bankDeclare;
    bankDeclare = function (mode) {
      try { SHOP.meet = {}; } catch (e) {}
      try { meetLeaveStage(); } catch (e) {}
      return _bankDeclareM.apply(null, arguments);
    };


    meetState();
    if (MEET_GUEST) {
      try {
        setTimeout(function () {
          if (SHOP.company && String(SHOP.company) !== MEET_GUEST) {
            hqToast('👀 ' + MEET_GUEST + ' 회의실을 찾을 수 없습니다', 'warn');
            return;
          }
          if (meetState().pub === 'private') { hqToast('🔒 이 회의는 비공개입니다 — 대표가 공개 범위를 열어야 참관할 수 있습니다', 'warn'); }
          try { openRoom('meet'); } catch (e) {}
          paintMeetAll();
        }, 2600);
      } catch (e) {}
    }
    setTimeout(function () { try { meetSettle(); } catch (e) {} }, 4200);
    setTimeout(function () { try { paintMeetStage(); } catch (e) {} }, 1200);
    window.runFullSim = runFullSim;
    window.__MEET = {
      state: meetState, room: meetRoom, rooms: MEET_ROOMS, cap: meetCap, invited: meetInvited,
      buy: meetBuy, run: meetRun, card: meetBuildCard, apply: meetApplyCard, settle: meetSettle,
      enter: meetEnter, leave: meetLeaveStage, paint: paintMeetAll, export: meetExport, sim: runFullSim,
      pause: meetPauseByChat, resume: meetResume, runState: function () { return MEET_RUN; },
      minutes: function () { return meetState().minutes; }, guest: function () { return MEET_GUEST; },
      open: function () { try { openRoom('meet'); } catch (e) {} }, shop: function () { return SHOP; }, set: function (o) { o = o || {}; if (o.office) SHOP.office = o.office; if (o.grade) { meetState().grade = o.grade; meetOwnedMap()[o.grade] = 1; } try { shopSave(); } catch (e) {} paintMeetAll(); },
      owned: meetRoomOwned, offOwned: officeOwned, sellRoom: meetSellRoom, sellOffice: officeSell,
      sellValue: function (k) { return meetRoomSellValue(k); }, officeSellValue: officeSellValue,
      office: function () { return SHOP.office; }, net: function () { return (typeof hqTotalNet === 'function') ? hqTotalNet() : null; }
    };
  }
  

  /* 부팅 — 오늘 날짜 표기 · 지분 배당 정산 · 거래일지 복원 · 트로피 판정 */
  


  
  /* ══ 🪄 2026-11-30 사본 프리뷰 — 게스트 '처음 3분' 모드 초기화 ═══════════════ */
  
  
  


/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  MEET_ROOMS = [
    { k: 'C', em: '🪑', nm: '문현 소호 회의실', price: 2500, cap: 3, guest: 1, profit: 0, def: 0, loyal: 3, cards: MEET_DAILY_CARDS,
      asset: 'meet-c', off: 'garage', loc: '부산 문현동 소호 오피스', need: 0, needNm: '🏚️ 낡은 스타트업 단칸방',
      feat: '4인 월넛 원형 테이블 · 앰버 펜던트 · 부산 야경', src: 3, cross: 1 },
    { k: 'B', em: '🏢', nm: 'BIFC 오피스 회의실', price: 6000, cap: 5, guest: 2, profit: 0.8, def: 0, loyal: 6, cards: MEET_DAILY_CARDS,
      asset: 'meet-b', off: 'wall', loc: '부산 문현동 금융단지(BIFC)', need: 1, needNm: '📈 월가 트레이딩 플로어',
      feat: '8인 다크오크 테이블 · 유리 파티션 · BIFC 야경', src: 5, cross: 1 },
    { k: 'A', em: '🌇', nm: '센텀 스카이 보드룸', price: 12000, cap: 8, guest: 4, profit: 1.5, def: 2, loyal: 10, cards: MEET_DAILY_CARDS,
      asset: 'meet-a', off: 'sky', loc: '부산 센텀시티 스카이타워', need: 2, needNm: '🌇 오션뷰 스카이 라운지',
      feat: '12인 대리석 타원 테이블 · 광안대교 오션뷰 · 선형 펜던트', src: 8, cross: 2 },
    { k: 'S', em: '🏛️', nm: 'LCT 오션 이사회실', price: 26000, cap: 12, guest: 6, profit: 2.5, def: 4, loyal: 14, cards: MEET_DAILY_CARDS,
      asset: 'meet-s', off: 'cyber', loc: '부산 해운대 LCT 65F', need: 3, needNm: '⚡ 사이버 퀀트 커맨드',
      feat: '14인 다크 마블 테이블 · 황동 샹들리에 · 파노라마 오션뷰', src: 10, cross: 3 },
    { k: 'SS', em: '💎', nm: '광안리 오션 펜트하우스 이사회실', price: 50000, cap: 14, guest: 8, profit: 3.2, def: 5, loyal: 18, cards: MEET_DAILY_CARDS,
      asset: 'meet-ss', off: 'salon', loc: '부산 광안리 오션 펜트하우스', need: 4, needNm: '🏛️ 프라이빗 스위스 살롱',
      feat: '16인 다크 마블 테이블 · 크리스털 샹들리에 · 광안대교 파노라마', src: 12, cross: 4 }
  ];
  MEET_TOPICS = { hold: '내 보유 종목 점검', scan: '스캐너 후보 3종', rebalance: '이번 주 리밸런싱', free: '자유 주제' };
  MEET_QUIPS = {
    analyst: ['이평선은 거짓말을 안 합니다 — 사람만 합니다.',
      '차트는 정직한데 제 눈이 문제일 때가 있죠.',
      '추세는 친구라는데, 오늘은 좀 츤데레네요.'],
    value: ['싸게 사서 비싸게 파는 겁니다 — 말은 쉽죠.',
      'PER이 낮다고 다 보석은 아니더군요. 유리조각도 있으니까요.',
      '실적은 좋은데 제 지갑 실적은 별로입니다.'],
    candle: ['오늘 캔들이 제 마음을 닮았습니다 — 윗꼬리가 길어요.',
      '장악형이 나왔는데 제 지갑은 아직 관망입니다.',
      '망치형인지 제 머리를 맞은 건지 모르겠네요.'],
    scout: ['스윙은 짧게, 후회는 길게 하지 맙시다.',
      'RSI가 과매수라는데 제 커피는 과소비입니다.',
      'VCP는 보이는데 제 집중력은 안 보이네요.'],
    macro: ['거시는 늘 맞습니다 — 다만 조금 늦게요.',
      '금리 인하한다더니 제 통장만 인하됐습니다.',
      '경기 사이클은 도는데 제 머리는 안 돌아요.'],
    factor: ['팩터 점수는 좋은데 제 운은 팩터에서 빠졌나 봅니다.',
      '같은 섹터에서 더 싼 종목이 있으면 갈아타는 게 예의죠.'],
    risk: ['리스크 관리는 우산 챙기기와 같습니다 — 비 안 오면 아깝죠.',
      '손절은 약속입니다. 저와의 약속이요.',
      '저는 낙관론자입니다. 그래서 늘 손절가부터 봅니다.'],
    data: ['데이터는 거짓말을 안 합니다 — 해석하는 제가 문제죠.',
      '표본이 작으면 제 자신감도 작아집니다.'],
    pm: ['포트폴리오는 식단과 같습니다 — 한 종목만 먹으면 탈 납니다.',
      '분산은 샐러드, 집중은 치킨입니다. 오늘은 치킨 쪽이네요.'],
    intern1: ['선배님들 말씀 다 맞는데… 제 통장은 아직 동의를 안 하네요.',
      '열심히 메모했는데 알아들은 건 커피 주문뿐입니다.'],
    intern2: ['20일선은 살아 있는데 제 집중력이 먼저 죽었습니다.',
      '화면은 잘 보이는데 제 판단이 흐리네요.'],
    intern3: ['저는 반대입니다 — 커피값도 손절 못 하는데 주식은요.',
      '일단 질문: 여기서 웃어도 되는 분위기인가요?']
  };
  MEET_SEC_QUIPS = ['회의실 커피는 제가 먼저 맛봤습니다 — 오늘은 쓴맛이네요.',
    '자료는 다 준비됐습니다. 잊으신 건 제가 챙기겠습니다.',
    '회의는 짧게, 손절은 빠르게 — 오늘도 부탁드립니다.'];
  MEET_ADV_QUIPS = ['제가 틀리면 좋겠습니다. 그러면 다들 돈을 법니다.',
    '오늘도 미움받을 준비는 되어 있습니다.',
    '웃으면서 말하지만, 이건 진심입니다.'];
  MEET_TROPHY = [
    { k: 'meet1', em: '🗣️', nm: '첫 회의', note: '회의 1회 개최', ok: function (s) { return hqNum(s.meets) >= 1; } },
    { k: 'meet10', em: '🏅', nm: '회의 10회', note: '회의 10회 개최', ok: function (s) { return hqNum(s.meets) >= 10; } },
    { k: 'meet3', em: '🔥', nm: '3연속 적중', note: '카드 3연속 목표·손절 판정', ok: function (s) { return hqNum(s.streak) >= 3; } }
  ];
  MEET_RUN = { busy: false, finished: false, paused: false, timers: [], lines: [], idx: 0, card: null, shown: [] };
  MEET_BUYING = false;
  MEET_GUEST = (function () {
    try {
      var q = String(location.search || '');
      var m = /(?:^|[?&])meet=([^&]*)/.exec(q);
      return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
    } catch (e) { return ''; }
  })();
  MEET_FULL_FIT = {
    f: { black: 'FULL_F_BLACK', navy: 'FULL_F_NAVY', hood: 'FULL_F_HOOD', beige: 'FULL_F_TRENCH',
         tux: 'FULL_F_TUX', burgundy: 'FULL_F_GOWN', silver: 'FULL_F_SILVER', gold: 'FULL_F_GOLD',
         crown: 'FULL_F_CROWN', glasses: 'FULL_F_BLACK' },
    m: { black: 'FULL_M_BLACK', navy: 'FULL_M_NAVY', hood: 'FULL_M_HOOD', beige: 'FULL_M_TRENCH',
         tux: 'FULL_M_TUX', burgundy: 'FULL_M_BURGUNDY', silver: 'FULL_M_SILVER', gold: 'FULL_M_GOLD',
         crown: 'FULL_M_CROWN', glasses: 'FULL_M_BLACK' }
  };
  MEET_CREW_SEX = {};
  MEET_CREW_IMG = './assets/crew/';
  MEET_F_LOOKS = ['f', 'f2', 'f3'];
  MEET_FIG_SRC = '';
  MEET_LEAD_SIG = '';
  MEET_SIM_ON = false;
  US_MKT_HOLIDAYS = (function () {
    var byYear = {
      2025: ['01-01', '01-09', '01-20', '02-17', '04-18', '05-26', '06-19', '07-04', '09-01', '11-27', '12-25'],
      2026: ['01-01', '01-19', '02-16', '04-03', '05-25', '06-19', '07-03', '09-07', '11-26', '12-25'],
      2027: ['01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24']
    };
    var m = {};
    for (var y in byYear) {
      if (!byYear.hasOwnProperty(y)) continue;
      byYear[y].forEach(function (md) { m[y + '-' + md] = 1; });
    }
    return m;
  })();
try { meetInit(); } catch (e) { try { console.error('meetInit', e && (e.stack || e)); } catch (_) {} }
try { ck6Boot(); } catch (e) {}
try { paintBankSub(); } catch (e) {}
(function guestFirstBoot() {
    /* ① 페이지 로드 직후 이미 이름을 정한 재방문자는 '첫 발언 후' 상태로 복원(내 말풍선 유지) */
    try { if (localStorage.getItem('ckq.spoke')) document.body.classList.add('me-spoke'); } catch (e) {}
    /* ② 모바일 회의실 메뉴 — 핵심 4개 + 더보기 시트 */
    var nav = document.querySelector('.mroom');
    function buildMore() {
      if (!nav || document.getElementById('mroomMorePanel')) return;
      var panel = document.createElement('div');
      panel.className = 'mroom-more-panel'; panel.id = 'mroomMorePanel';
      var KEEP = { quest: 1, guest: 1, shop: 1, company: 1 };
      var LABELS = { screenBtnM: '스크린', minutesBtnM: '회의록' };
      var moved = [];
      Array.prototype.slice.call(nav.children).forEach(function (b) {
        if (!b.classList || !b.classList.contains('rm')) return;
        if (b.hasAttribute('data-side-open')) return;          /* ☰ 참여자는 핵심 4개 중 하나 */
        if (b.hasAttribute('data-hq-mail')) return;            /* ✉️ 메일은 항상 상단에 남긴다(2026-12-01) */
        if (!KEEP[b.getAttribute('data-room-open') || '']) moved.push(b);
      });
      ['screenBtnM', 'minutesBtnM'].forEach(function (id) {
        var b = document.getElementById(id);
        if (!b) return;
        if (!b.querySelector('span')) b.insertAdjacentHTML('beforeend', '<span>' + LABELS[id] + '</span>');
        moved.push(b);
      });
      var back = document.querySelector('.mbar .gmbtn-back');
      if (back) {
        if (!back.querySelector('span')) back.insertAdjacentHTML('beforeend', '<span>검색기</span>');
        moved.push(back);
      }
      if (!moved.length) return;
      /* Keep the existing investing shortcut on the same compact menu as the room buttons. */
      var invest = document.querySelector('.mbar .gmbtn-invest');
      if (invest) { invest.classList.add('rm'); nav.insertBefore(invest, nav.firstChild); }
      moved.forEach(function (b) { b.classList.add('rm-in-more'); panel.appendChild(b); });
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'rm rm-more'; btn.setAttribute('data-mroom-more', '1');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', panel.id);
      btn.innerHTML = '<em aria-hidden="true">⋯</em><span>더보기</span>';
      nav.appendChild(btn);
      nav.appendChild(panel);
    }
    window.__mroomBuild = buildMore;
    try { buildMore(); } catch (e) {}
    if (nav) document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-mroom-more]');
      if (t) {
        e.preventDefault();
        var open = nav.classList.toggle('more-open');
        t.setAttribute('aria-expanded', open ? 'true' : 'false');
        return;
      }
      if (!nav.classList.contains('more-open')) return;
      if (e.target.closest('#mroomMorePanel') && !e.target.closest('#mroomMorePanel button, #mroomMorePanel a')) return;
      nav.classList.remove('more-open');
      var mb = nav.querySelector('[data-mroom-more]');
      if (mb) mb.setAttribute('aria-expanded', 'false');
    });
    try { paintMyIdentity(); } catch (e) {}
    try { paintHqNext(); } catch (e) {}
    window.addEventListener('storage', function (e) {
      if (e.key === investKeyOf(curSlot())) { try { paintHqNext(); } catch (err) {} }
    });
    try { paintBsRecent(); } catch (e) {}
  })();
try { maybeNameBanner(); } catch (e) {}
liveBoot();
});

/* Personnel changes in the room dialogs are reflected on return to the stage. */
if (typeof MutationObserver === 'function') {
  ['shopModal', 'secModal', 'advModal'].forEach(function (id) {
    var modal = document.getElementById(id);
    if (!modal) return;
    new MutationObserver(function () {
      if (modal.getAttribute('aria-hidden') === 'true' && document.body.classList.contains('meet-alt')) {
        try { paintMeetStage(); } catch (e) {}
      }
    }).observe(modal, {attributes: true, attributeFilter: ['aria-hidden']});
  });
}
