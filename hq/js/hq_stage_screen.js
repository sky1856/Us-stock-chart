/* ChoKo QUANT 가상사옥 — hq_stage_screen
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   무대 명패 · 브리핑 스크린 · 자막 · 첨부 · 타이핑 · 회의록 결재 · Supabase 실시간 · 초기화 · PIN
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ══════════════════════════════════════════════════════════════════
     📋 회의록 & 결재안 — 지금 회의실 대화를 4갈래로 자동 분류
     ══════════════════════════════════════════════════════════════════ */
    var STAFF;   /* 2026-11-30 — 운영팀장(ops) 누락: 그의 보고·결재안건이 회의록에서 빠졌다 */
  /* 건의·권고·부탁 = 결재 올릴 안건 / 완료·배포 보고는 안건에서 뺀다 */
    var PROP_RE;
    var DONE_RE;
    var ASK_RE;

  /* 👋 환영 인사·일반 잡담 — "반갑습니다, 게스트1 사원님! … 환영합니다" 같은 인사말은
     건의·결재안건이 아니다(2026-11-30 회장님 지시). */
    var HELLO_RE;
  function staffKind(m) {
    var t = String((m && m.x) || '');
    if (HELLO_RE.test(t) && !/[?？]\s*$/.test(t) && t.length <= 160) return 'report';
    if (PROP_RE.test(t) && !DONE_RE.test(t)) return 'proposal';
    if (ASK_RE.test(t)) return 'question';
    return 'report';
  }
  function whoName(k) {
    if (k === 'me') return MY_NAME;
    if (k === 'sys') return '시스템';
    return hqDisplayPersonName((PEOPLE[k] && PEOPLE[k].name) || k);
  }
  function whoRole(k) {
    if (k === 'me') return myRoleLabel();
    var p = PEOPLE[k];
    return p ? (p.role || (p.guest ? '게스트' : '')) : '';
  }
  function avMini(k) {
    var p = PEOPLE[k];
    if (!p) return '<div class="av">' + esc(whoName(k).charAt(0)) + '</div>';
    var pk = '';      /* 🩷 초코는 최신 분홍 프로필로 통일 (2026-12-02) */
    try { pk = (typeof chokoPinkSrc === 'function') ? chokoPinkSrc(whoName(k), 'thumb') : ''; } catch (e0) { pk = ''; }
    if (pk && !p.guest) return '<div class="av"><img src="' + pk + '" alt=""></div>';
    if (p.img && ASSETS[p.img] && !p.guest) return '<div class="av"><img src="' + ASSETS[p.img] + '" alt=""></div>';
    return '<div class="av" style="background:linear-gradient(160deg,#8E63E8,#5B34B5);color:#fff">' + esc(String(whoName(k)).charAt(0)) + '</div>';
  }
  function oneLine(s, n) {
    var t = String(s || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n - 1) + '…' : t;
  }

  /* 대화 → 5분류 (지시 · 보고/건의 · 결재안건 · 시스템 공지 · 게스트) */
  function collectMinutes() {
    var all = MSGS.concat(extra), sec = { direct: [], report: [], guest: [], agenda: [], sys: [] };
    var props = [], guestsSeen = 0;
    all.forEach(function (m) {
      if (!m || m.type === 'divider' || !m.x) return;
      /* 🏆 시스템 공지·알림 — 게스트 칸이 아니라 별도 '5. 시스템 공지 · 알림' 칸에 모은다.
         (연결 안내 '⚡ … 불러왔습니다' 같은 자동 메모는 뺀다) */
      if (m.type === 'sys' || m.a === 'sys') {
        if (/^⚡/.test(String(m.x)) && /불러왔/.test(String(m.x))) return;
        sec.sys.push(m); return;
      }
      if (m.a === 'me') { sec.direct.push(m); return; }
      var p = PEOPLE[m.a];
      if (p && p.guest) { sec.guest.push(m); guestsSeen++; return; }
      if (STAFF.indexOf(m.a) >= 0) {
            /* 2026-11-30 회장님 지시 — 📋 결재함에는 **회장님이 승인해 [결재안건]으로 등록된 글만** 올린다.
           예전에는 '주세요/필요합니다' 같은 말투만으로 자동 '건의'가 되어, 게스트 인사에 답한
           "무엇이 필요하시면 말씀해 주세요" 한 줄이 '📋 결재 1' 주황불을 켰다(오탐). */
        sec.report.push({ m: m, kind: staffKind(m) });
        if (m.agenda) props.push(m);
      }
    });
    sec.agenda = props;
    return sec;
  }

  function buildMinutes() {
    var sec = collectMinutes();
    var total = sec.direct.length + sec.report.length + sec.guest.length + (sec.sys ? sec.sys.length : 0);
    var reps = sec.report.filter(function (r) { return r.kind === 'report'; }).length;
    var pros = sec.report.filter(function (r) { return r.kind === 'proposal'; }).length;
    var qs = sec.report.filter(function (r) { return r.kind === 'question'; }).length;
    return { sec: sec, total: total, reps: reps, pros: pros, qs: qs, gcount: crewCount() };
  }

    var KIND_TXT;

  function minItemHTML(m, kind) {
    var kt = KIND_TXT[kind];
    return '<div class="min-item">' + avMini(m.a) + '<div class="tx"><div class="who">' + esc(whoName(m.a)) +
      (whoRole(m.a) ? '<em>' + esc(whoRole(m.a)) + '</em>' : '') +
      (kt ? '<span class="kind ' + kt[1] + '">' + kt[0] + '</span>' : '') +
      '<em style="margin-left:auto">' + esc(m.t) + '</em></div>' +
      '<div class="bd clamp">' + esc(oneLine(m.x, 180)) + '</div></div></div>';
  }

  function decAggregate(list) {
    var a = { approved: 0, resubmit: 0, rejected: 0, pending: 0 };
    (list || []).forEach(function (m) { a[decStateOf(m)]++; });
    return a;
  }
  function renderDecChips(agg) {
    var el = document.getElementById('minDecChips');
    if (!el) return;
    var chip = function (cls, label, n) { return '<span class="mdc ' + cls + '"><b>' + n + '</b>' + label + '</span>'; };
    el.innerHTML = chip('approved', '승인', agg.approved) + chip('resubmit', '재상정', agg.resubmit) +
      chip('rejected', '반려', agg.rejected) + chip('pending', '대기', agg.pending);
    el.title = '승인 ' + agg.approved + ' · 수정 재상정 ' + agg.resubmit + ' · 반려 ' + agg.rejected + ' · 대기 ' + agg.pending;
  }

  /* keepScroll: 결재·코멘트 저장처럼 같은 자리에서 갱신할 때는 스크롤을 튀게 하지 않는다 */
  function renderMinutes(keepScroll) {
    var B = buildMinutes(), s = B.sec, body = document.getElementById('minBody');
    var prevTop = body ? body.scrollTop : 0;
    var maxShow = 14;
    var agg = decAggregate(s.agenda);
    renderDecChips(agg);
    var html = '';
    /* ① 결재 대기 안건 — 회장님이 가장 먼저 결재하도록 최상단 */
    html += '<div class="min-sec s4"><div class="min-sec-h"><span class="num">1</span><b>결재 대기 안건</b><span class="cnt">' + s.agenda.length + '</span><span class="hint">승인 ' + agg.approved + ' · 재상정 ' + agg.resubmit + ' · 반려 ' + agg.rejected + ' · 대기 ' + agg.pending + '</span></div>';
    if (!s.agenda.length) html += '<div class="min-empty">결재 올릴 안건이 없습니다.</div>';
    s.agenda.forEach(function (m, i) {
      var st = decStateOf(m);
      html += '<div class="min-item agenda st-' + st + '"><span class="no">' + (i + 1) + '</span>' + avMini(m.a) +
        '<div class="tx"><div class="who">' + esc(whoName(m.a)) +
        (whoRole(m.a) ? '<em>' + esc(whoRole(m.a)) + '</em>' : '') +
        '<em style="margin-left:auto">' + esc(m.t) + '</em></div>' +
        '<div class="bd">' + esc(oneLine(m.x, 220)) + '</div>' + decUI(m) + '</div></div>';
    });
    html += '</div>';
    /* ② 회장님 지시사항 (게스트 화면에서는 내 발언) */
    var isChairNow = false;
    try { isChairNow = hqChair(); } catch (e) { isChairNow = false; }
    html += '<div class="min-sec s1"><div class="min-sec-h"><span class="num">2</span><b>' + (isChairNow ? '회장님 지시사항' : '내 발언') + '</b><span class="cnt">' + s.direct.length + '</span><span class="hint">' + (isChairNow ? '회장님 발언 그대로' : '내가 남긴 말 그대로 — 지시·결재는 회장님만') + '</span></div>';
    if (!s.direct.length) html += '<div class="min-empty">' + (isChairNow ? '아직 회장님 발언이 없습니다 — 아래 입력창에 한마디 남기면 여기에 쌓입니다.' : '아직 남긴 말이 없습니다 — 아래 입력창에 한마디 남겨 보세요.') + '</div>';
    s.direct.slice(0, maxShow).forEach(function (m) { html += minItemHTML(m, null); });
    if (s.direct.length > maxShow) html += '<div class="min-empty">+ ' + (s.direct.length - maxShow) + '건 더 (복사하면 전부 포함됩니다)</div>';
    html += '</div>';
    /* ③ 임직원·고문 보고·건의 */
    html += '<div class="min-sec s2"><div class="min-sec-h"><span class="num">3</span><b>임직원 · 고문 보고·건의</b><span class="cnt">' + s.report.length + '</span><span class="hint">보고 ' + B.reps + ' · 건의 ' + B.pros + ' · 질문 ' + B.qs + '</span></div>';
    if (!s.report.length) html += '<div class="min-empty">보고된 내용이 없습니다.</div>';
    s.report.slice(-maxShow).forEach(function (r) { html += minItemHTML(r.m, r.kind); });
    if (s.report.length > maxShow) html += '<div class="min-empty">앞선 ' + (s.report.length - maxShow) + '건은 접혀 있습니다 (복사하면 전부 포함)</div>';
    html += '</div>';
    /* ④ 시스템 공지·알림 (게스트 위) — "🏆 시즌 우승" 같은 공지가 게스트 의견에 섞이지 않게 분리 */
    var sysList = s.sys || [];
    html += '<div class="min-sec s5"><div class="min-sec-h"><span class="num">4</span><b>시스템 공지 · 알림</b><span class="cnt">' + sysList.length + '</span><span class="hint">리그·시즌·입장 안내</span></div>';
    if (!sysList.length) html += '<div class="min-empty">시스템 공지가 없습니다.</div>';
    sysList.slice(-maxShow).reverse().forEach(function (m) { html += minItemHTML(m, null); });
    if (sysList.length > maxShow) html += '<div class="min-empty">앞선 ' + (sysList.length - maxShow) + '건은 접혀 있습니다 (복사하면 전부 포함)</div>';
    html += '</div>';
    /* ⑤ 게스트 의견·질문 */
    html += '<div class="min-sec s3"><div class="min-sec-h"><span class="num">5</span><b>게스트 의견 · 질문</b><span class="cnt">' + s.guest.length + '</span><span class="hint">참석 ' + B.gcount + '명</span></div>';
    if (!s.guest.length) html += '<div class="min-empty">게스트 발언 없음 — 게스트 초대 후 오간 이야기가 자동으로 이 칸에 정리됩니다.</div>';
    s.guest.forEach(function (m) { html += minItemHTML(m, null); });
    html += '</div>';
    body.innerHTML = html;
    body.scrollTop = keepScroll ? prevTop : 0;
    /* 📋 결재 알약 — 회의록을 다시 그릴 때(=승인·반려·재상정 직후) 대기 건수도 같이 갱신 (#37528·#37545) */
    try { paintAgendaPill(s.agenda.length, agg.pending); } catch (e0) {}
    document.getElementById('minStat').textContent = '대화 ' + B.total + '건 · 지시 ' + s.direct.length + ' · 보고·건의 ' + s.report.length + ' · 결재안건 ' + s.agenda.length + ' · 시스템 ' + (s.sys || []).length + ' · 게스트 ' + s.guest.length + ' · 참석 ' + B.gcount + '명';
    return B;
  }

  function minutesText(B) {
    var s = B.sec, L = [];
    L.push('📋 ChoKo QUANT 회의록 — ' + ck6TodayDot() + ' 대회의실');
    L.push('참석 ' + B.gcount + '명 · 대화 ' + B.total + '건 · 지시 ' + s.direct.length + ' · 보고·건의 ' + s.report.length + ' · 시스템 ' + (s.sys || []).length + ' · 게스트 ' + s.guest.length + ' · 결재안건 ' + s.agenda.length);
    L.push('');
    L.push('■ 1. 회장님 지시사항');
    if (!s.direct.length) L.push('- (없음)');
    s.direct.forEach(function (m) { L.push('- [' + m.t + '] ' + String(m.x).replace(/\n/g, ' / ')); });
    L.push('');
    L.push('■ 2. 임직원 · 고문 보고·건의');
    if (!s.report.length) L.push('- (없음)');
    s.report.forEach(function (r) {
      L.push('- [' + KIND_TXT[r.kind][0] + ' · ' + r.m.t + '] ' + whoName(r.m.a) + ': ' + String(r.m.x).replace(/\n/g, ' / '));
    });
    L.push('');
    L.push('■ 3. 시스템 공지 · 알림 (' + (s.sys || []).length + '건)');
    if (!(s.sys || []).length) L.push('- (없음)');
    (s.sys || []).forEach(function (m) { L.push('- [' + m.t + '] ' + String(m.x).replace(/\n/g, ' / ')); });
    L.push('');
    L.push('■ 4. 게스트 의견 · 질문');
    if (!s.guest.length) L.push('- (없음)');
    s.guest.forEach(function (m) { L.push('- [' + m.t + '] ' + whoName(m.a) + ': ' + String(m.x).replace(/\n/g, ' / ')); });
    L.push('');
    L.push('■ 5. 결재 대기 안건 (' + s.agenda.length + '건)');
    if (!s.agenda.length) L.push('- (없음)');
    s.agenda.forEach(function (m, i) {
      L.push(decTag(m) + ' ' + (i + 1) + ') ' + whoName(m.a) + ' (' + whoRole(m.a) + ') — ' + String(m.x).replace(/\n/g, ' / '));
    });
    L.push('');
    L.push('— 이상 보고 드립니다. 결재 부탁드립니다. (ChoKo QUANT 대회의실 자동 정리)');
    return L.join('\n');
  }

  function minutesMarkdown(B) {
    var s = B.sec, L = [];
    L.push('# 📋 ChoKo QUANT 회의록 — ' + ck6TodayDot());
    L.push('');
    L.push('> 대회의실 · 참석 ' + B.gcount + '명 · 대화 ' + B.total + '건 · 지시 ' + s.direct.length + ' · 보고·건의 ' + s.report.length + ' · 게스트 ' + s.guest.length + ' · 결재안건 ' + s.agenda.length);
    L.push('');
    L.push('## 1. 회장님 지시사항');
    L.push('');
    if (!s.direct.length) L.push('_없음_');
    s.direct.forEach(function (m) { L.push('- **' + m.t + '** — ' + String(m.x).replace(/\n/g, '  \n  ')); });
    L.push('');
    L.push('## 2. 임직원 · 고문 보고·건의');
    L.push('');
    if (!s.report.length) L.push('_없음_');
    s.report.forEach(function (r) {
      L.push('- **[' + KIND_TXT[r.kind][0] + ']** ' + whoName(r.m.a) + ' (' + r.m.t + ') — ' + String(r.m.x).replace(/\n/g, '  \n  '));
    });
    L.push('');
    L.push('## 3. 시스템 공지 · 알림');
    L.push('');
    if (!(s.sys || []).length) L.push('_없음_');
    (s.sys || []).forEach(function (m) { L.push('- ' + m.t + ' — ' + String(m.x).replace(/\n/g, '  \n  ')); });
    L.push('');
    L.push('## 4. 게스트 의견 · 질문');
    L.push('');
    if (!s.guest.length) L.push('_없음_');
    s.guest.forEach(function (m) { L.push('- **' + whoName(m.a) + '** (' + m.t + ') — ' + String(m.x).replace(/\n/g, '  \n  ')); });
    L.push('');
    L.push('## 5. 결재 대기 안건');
    L.push('');
    if (!s.agenda.length) L.push('_없음_');
    s.agenda.forEach(function (m, i) {
      L.push((i + 1) + '. **' + decTag(m) + '** ' + whoName(m.a) + ' (' + whoRole(m.a) + ') — ' + String(m.x).replace(/\n/g, '  \n   '));
    });
    L.push('');
    L.push('---');
    L.push('_ChoKo QUANT 대회의실 자동 정리 · ' + new Date().toLocaleString('ko-KR') + '_');
    return L.join('\n');
  }

    var minm;
    var lastMin;
  function openMinutes() {
    lastMin = renderMinutes();
    minm.classList.add('open'); minm.setAttribute('aria-hidden', 'false');
    document.getElementById('minCopy').classList.remove('done');
    document.getElementById('minCopy').textContent = '📋 텍스트 복사';
    document.getElementById('minCopy').focus({ preventScroll: true });
  }
  function closeMinutes() { minm.classList.remove('open'); minm.setAttribute('aria-hidden', 'true'); }

  function flashBtn(btn, txt) {
    var old = btn.textContent;
    btn.classList.add('done'); btn.textContent = txt;
    setTimeout(function () { btn.classList.remove('done'); btn.textContent = old; }, 1600);
  }
  function copyText(txt, btn) {
    var done = function () { flashBtn(btn, '✓ 복사됨'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done).catch(function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; ta.style.top = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { flashBtn(btn, '복사 실패'); }
      document.body.removeChild(ta);
    }
  }

    var minutesBtns;
  
  
  
  
  
  



  /* ── 테이블 명패 — 좌석 앞 대리석 위 작은 옵시디언 명패 ──────────────── */
  /* 좌석별 명패 자리 — 테이블 사진(1672×941)에서 참석자마다 손이 놓인 앞자리를
     한 명씩 직접 재서 넣은 좌표(%).  py 는 손끝에서 카메라 쪽으로 조금 내려
     테이블 가장자리에 얹힌 높이, rz 는 그 자리의 테이블 가장자리 원근선 각도다.
     (좌측 좌석은 오른쪽 위로 사라지는 선을 따라 반시계, 우측 좌석은 그 반대) */
  /* 🏛️ 구운 명패 방(테마 4종 공통) 명패 중심 · 기울기 · 폭(%) — 구운 사진에서 직접 잰 값.
     gen='baked' 인 자리는 사진에 이미 명패가 있어 글자·유리를 다시 그리지 않고 발언 글로우만 얹는다. */
  /* 2026-11-30 최신 좌표(빈 의자 삭제·상석 인물 이동 반영) — penthouse·viplounge·gallery·wallstreet·swiss 공통 */
    var PLATE_SPOT_THEME;
    var PLATE_SPOT;
  function platePos(s) {
    var spot = PLATE_SPOT_THEME[s.k] || PLATE_SPOT[s.k];
    if (spot) return { px: spot[0], py: spot[1] };
    /* 게스트(동적 좌석)는 테이블 안쪽 상석 쪽에 자동 배치 */
    var px = s.x + (53.45 - s.x) * 0.05;
    var py = s.y + 4.6;
    return { px: +Math.max(3, Math.min(97, px)).toFixed(2), py: +Math.max(3, Math.min(97, py)).toFixed(2) };
  }
  function plateLabel(s) {
    /* 🪪 #31846 — "내 명패도 살려" · 상석 유리 명패에는 회장 본인이면 '박지훈 회장',
       게스트(본인 캐릭터)면 그 사람 이름이 또렷하게 선다. */
    if (s.boss) {
      var bn = String(s.short || s.name || '');
      try { if (isChairUser()) return '박지훈 회장'; } catch (e) {}
      return bn || '회장';
    }
    if (s.k === 'qa') return hqDisplayPersonName(s.name);
    if (s.guest) return String(s.short || s.name || s.k).slice(0, 6);
    /* 명패에는 이름(직함)을 그대로 — '개발 · 개발' 같은 중복 표기 금지 */
    return String(s.name || s.short || s.k).slice(0, 7);
  }
  /* 좌석 위치에 따라 명패가 놓인 타원 테이블 방향으로 살짝 돌아가게 —
     좌측 좌석은 오른쪽 모서리가 멀어지며 왼쪽으로, 우측 좌석은 그 반대로. */
  function plateTilt(s) {
    var dx = s.x - 53.45;
    var th = PLATE_SPOT_THEME[s.k];
    if (th) return { rz: th[2], flip: 1 };
    var spot = PLATE_SPOT[s.k];
    /* 좌석별로 잰 테이블 가장자리 원근선 각도를 그대로 쓴다 */
    var rz = spot ? spot[2] : -dx * 0.075;
    /* 우측 좌석은 유리 측면이 안쪽을 보게 반전 */
    var flip = (dx > 0.8) ? -1 : 1;
    return { rz: +rz.toFixed(2), flip: flip };
  }
  /* 명패 폭(%) — 기본 4.5%(회장석 5.0%)에 깊이 보정을 곱한다. 테이블 뒤쪽(작은 py)일수록 더 콤팩트. */
  function plateWidth(s) {
    var th = PLATE_SPOT_THEME[s.k];
    if (th) return th[3];
    var p = platePos(s);
    var base = s.boss ? 7.6 : 5.7;
    var f = 0.84 + (p.py - 50) * 0.0042;
    f = Math.max(0.80, Math.min(1.06, f));
    return +(base * f).toFixed(2);
  }
  function plateMarkup(s) {
    /* 🏛️ 구운 방: 알바 3인 자리 없음 · 게스트는 홀로그램 명패가 이름을 낸다 */
    if (!s.boss && (s.guest || !PLATE_SPOT_THEME[s.k])) return '';
    /* 👑 2026-12-01 회장님 지시(#32674) — 상석 명패(.tplate.bossb)는 모바일·데스크톱 전 화면에서
       완전히 없앤다. 상석에는 금빛 테두리 실루엣만 남긴다. */
    if (s.boss) return '';
    var p = platePos(s), t = plateTilt(s);
    var nm = plateLabel(s).slice(0, 10);
    /* 상석도 구운 빈 명패 위에 **이름만** 얹는다 — 유리판을 다시 그리면 명패가 두 겹이 된다 */
    var baked = !!PLATE_SPOT_THEME[s.k];
    /* 이름은 순수 이름만 각인하고 직급은 작은 배지로 — '박지훈 회장' 중복 표기 금지 */
    var bdg = s.boss ? '<i class="tpb">' + esc(myRoleLabel()) + '</i>' : '';
    var img = (s.boss ? ASSETS.plateGold : ASSETS.plateSilver) || (ASSETS.plateSilver || '');
    return '<button type="button" class="tplate' + (s.boss ? ' boss' : '') + (baked ? ' baked' : '') + (s.boss ? ' bossb' : '') + (s.guest ? ' guest' : '') + '" data-tp="' + s.k + '"'
      + ' style="--px:' + p.px + '%;--py:' + p.py + '%;--pw:' + plateWidth(s) + '%;--rz:' + t.rz + 'deg;--flip:' + t.flip + '"'
      + ' aria-label="' + escAttr(hqDisplayPersonName(s.name || s.k) + (s.boss ? ' · ' + myRoleLabel() : '')) + ' 명패 — 발언 보기">'
      + '<span class="tpr" aria-hidden="true"></span>'
      + '<img class="tpi" alt="" src="' + img + '">'
      + '<span class="tpl">' + esc(nm) + bdg + '</span>'
      + '</button>';
  }

  /* 명패가 커진 만큼 서로 겹치지 않게 좌우로만 살짝 밀어 배치 (좌표 % 는 그대로 두고 --dx 픽셀 보정) */
  function layoutPlates() {
    var host = document.getElementById('plates');
    if (!host) return;
    var HW = host.getBoundingClientRect().width, HH = host.getBoundingClientRect().height;
    if (!HW || !HH) return;
    var items = [];
    Array.prototype.forEach.call(host.querySelectorAll('.tplate'), function (el) {
      /* 구운 명패 자리는 사진에 이미 박혀 있다 — 흔들지 않고, 글자 크기만 사진에 맞춘다 */
      if (el.classList.contains('baked')) {
        var isQa = el.getAttribute('data-tp') === 'qa';
        el.style.setProperty('--fs', Math.max(isQa ? 5.5 : 9, Math.round((el.offsetWidth || 100) * (isQa ? 0.105 : 0.155))) + 'px');
        return;
      }
      var px = parseFloat(el.style.getPropertyValue('--px')) || 50;
      var py = parseFloat(el.style.getPropertyValue('--py')) || 50;
      items.push({ el: el, px: px, py: py, dx: 0,
                   w: el.offsetWidth || 60, h: (el.offsetHeight || 20) * 0.86 });
    });
    for (var it = 0; it < 10; it++) {
      var changed = false;
      for (var i = 0; i < items.length; i++) {
        for (var j = i + 1; j < items.length; j++) {
          var A = items[i], B = items[j];
          var ax = A.px / 100 * HW + A.dx, bx = B.px / 100 * HW + B.dx;
          var ay = A.py / 100 * HH, by = B.py / 100 * HH;
          var needX = (A.w + B.w) / 2 + 12, needY = (A.h + B.h) / 2 + 3;
          if (Math.abs(ax - bx) < needX && Math.abs(ay - by) < needY) {
            var dir = ax <= bx ? -1 : 1;
            var push = (needX - Math.abs(ax - bx)) / 2 + 0.5;
            A.dx += dir * push; B.dx -= dir * push;
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    items.forEach(function (o) {
      /* 테이블 밖으로 밀리지 않게 px 좌표를 2~98% 안으로 제한 */
      var minDx = (2 - o.px) / 100 * HW, maxDx = (98 - o.px) / 100 * HW;
      var dx = Math.max(minDx, Math.min(maxDx, o.dx));
      o.el.style.setProperty('--dx', dx.toFixed(1) + 'px');
    });
  }
    var tpK;
  function openTPop(k) {
    var p = bsPersonOf(k);
    if (!p) return;
    tpK = k;
    var m = null, count = 0;
    MSGS.concat(extra).forEach(function (x) {
      if (x && x.a === k && x.x && x.type !== 'sys') { m = x; count++; }
    });
    document.getElementById('tpName').textContent = hqDisplayPersonName(p.name);
    document.getElementById('tpRole').textContent = p.role || '';
    document.getElementById('tpMsg').textContent = m ? m.x : '아직 발언이 없습니다';
    document.getElementById('tpMeta').textContent = (count ? count + '건 발언 · ' : '') + (m ? m.t : '');
    var meBtn = document.getElementById('tpMe');
    if (meBtn) meBtn.style.display = (k === 'me') ? '' : 'none';
    var pop = document.getElementById('tpop');
    if (pop) { pop.classList.add('on'); pop.setAttribute('aria-hidden', 'false'); }
    var el = seatEls[k];
    if (el && mode === '3d') { el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1900); }
  }
  function closeTPop() {
    var pop = document.getElementById('tpop');
    if (pop) { pop.classList.remove('on'); pop.setAttribute('aria-hidden', 'true'); }
    tpK = null;
  }
  

  /* ══════════════════════════════════════════════════════════════════════
     📱 모바일 바텀 스테이지 — 참석자 아바타 독 + 지금 발언 + 결재 진행
     ══════════════════════════════════════════════════════════════════════ */
    var bsDockEl;

  function bsPersonOf(k) {
    var s = seatOf(k), p = PEOPLE[k];
    if (!s) return null;
    /* 🪪 D1 수정 — 내 자리(me)는 PEOPLE 의 정적 '박지훈 · 회장' 이 아니라 내 실제 이름·직함을 쓴다 */
    var nm = (k === 'me') ? (MY_NAME || s.name || k) : ((p && p.name) || s.name || k);
    return {
      k: k, name: nm, short: s.short || nm.slice(0, 4),
      img: s.img || (p && p.img) || null,
      mono: s.mono || nm.charAt(0),
      guest: !!s.guest, boss: !!s.boss,
      role: s.boss ? myRoleLabel() : ((p && p.role) || (s.guest ? '게스트' : ''))
    };
  }
  function buildBStageDock() {
    if (!bsDockEl) return;
    var html = '<button type="button" class="bs-side" data-bs-side="1" aria-label="참여자 · 조직도 패널 열기" title="참여자 · 조직도 (≡)">☰</button>';
    seatList().forEach(function (s) {
      var p = bsPersonOf(s.k);
      if (!p) return;
      var vis = (p.img && ASSETS[p.img]) ? '<img src="' + ASSETS[p.img] + '" alt="">'
        : '<span class="ph">' + esc(p.mono) + '</span>';
      html += '<button type="button"' + (p.boss ? ' class="on"' : (p.guest ? ' class="guest"' : ''))
        + ' data-bs="' + p.k + '" aria-label="' + escAttr(p.name) + '">' + vis
        + '<span class="dn">' + esc(p.short) + '</span></button>';
    });
    bsDockEl.innerHTML = html;
  }
  /* ── 🗣️ 지금 발언 피드 (2026-12-01 #33932·#33937·#33940) ─────────────────────
     · 회장님 지시: "글자만 스크롤된다 → 사진이랑 같이 넘어가야지"
     · 최근 발언 10건을 [사진 + 이름 + 직책 + 본문] 한 세트로 쌓고, 카드 안에서 함께 스크롤한다.
     · 배지 머리('지금 발언')만 고정, 가장 최신 발언이 보이게 자동으로 아래로 붙인다. */
    var BS_FEED;
  var BS_FEED_KEYS = new WeakMap(), BS_FEED_SEQ=0;
  function bsFeedKey(row) {
    if(!BS_FEED_KEYS.has(row))BS_FEED_KEYS.set(row,++BS_FEED_SEQ);
    return BS_FEED_KEYS.get(row);
  }
  function bsMobilePublic() {
    return typeof matchMedia==='function' && matchMedia('(max-width:900px)').matches
      && document.body.matches('body.mode3d:not(.meet-alt):not(.office-alt):not(.screen-open)');
  }
  function bsFeedPaint(forceLatest) {
    var host = document.getElementById('bsFeed');
    if (!host) return;
    var top=host.scrollTop, last=host.lastElementChild;
    var sticky=!last || host.scrollHeight-host.clientHeight-top<28 || Math.abs(last.getBoundingClientRect().top-host.getBoundingClientRect().top)<8;
    var mobile=bsMobilePublic(), anchor=null, origin=host.getBoundingClientRect().top;
    if(mobile && forceLatest)sticky=true;
    if(mobile && !sticky) {
      var old=host.querySelectorAll('[data-bs-row]');
      for(var i=0;i<old.length;i++) {
        var rect=old[i].getBoundingClientRect();
        if(rect.bottom>origin) {anchor={id:old[i].dataset.bsRow,dy:rect.top-origin};break;}
      }
    }
    host.innerHTML = (BS_FEED || []).map(function (x) {
      var av = x.img
        ? '<img src="' + x.img + '" alt="">'
        : '<i>' + esc(String(x.mono || '?')) + '</i>';
      return '<div class="bs-it' + (x.k === 'me' ? ' me' : '') + '" data-bs-row="' + bsFeedKey(x) + '">'
        + '<span class="av">' + av + '</span>'
        + '<span class="tx"><b>' + esc(hqDisplayPersonName(x.name)) + '</b>' + (x.role ? '<em>' + esc(x.role) + '</em>' : '')
        + '<span>' + esc(x.txt || '') + '</span></span></div>';
    }).join('');
    var n = document.getElementById('bsLiveN');
    if (n) n.textContent = String((BS_FEED || []).length);
    if(sticky) { try { bsLatestScroll(); } catch (e) {} }
    else {
      var row=anchor&&host.querySelector('[data-bs-row="'+anchor.id+'"]');
      host.scrollTop=row?host.scrollTop+row.getBoundingClientRect().top-host.getBoundingClientRect().top-anchor.dy:top;
    }
  }
  // Show the beginning of the latest card; do not force-scroll after keyboard or image timers.
  function bsLatestScroll() {
    var feed=document.getElementById('bsFeed');
    if(!feed || !feed.lastElementChild || !feed.clientHeight)return;
    var a=feed.lastElementChild.getBoundingClientRect(), b=feed.getBoundingClientRect();
    feed.scrollTop=Math.max(0, Math.min(a.top-b.top+feed.scrollTop-2,feed.scrollHeight-feed.clientHeight));
  }
  function bsFeedPush(k, m) {
    var p = bsPersonOf(k);
    if (!p) return;
    var txt = (m && m.x) ? String(m.x) : '';
    if (!txt) return;
    var last = (BS_FEED || [])[BS_FEED.length - 1];
    if (last && last.k === k && last.txt === txt) return;      /* 같은 발언을 여러 번 그리지 않는다 */
    BS_FEED = (BS_FEED || []).concat([{
      k: k, name: hqChatSpeaker(m, p.name), role: p.role || '', mono: p.mono,
      img: (p.img && ASSETS[p.img]) ? ASSETS[p.img] : '', txt: txt
    }]).slice(-10);
    bsFeedPaint(k==='me');
  }
  /* 첫 화면 — 최근 대화 몇 건으로 피드를 채워 둔다(빈 카드 방지) */
  function bsFeedSeed() {
    if ((BS_FEED || []).length) return;
    // Display-only feed: includes this tab’s Dot messages, without sharing them with other players.
    var all = hqChatFeed(), pick = [];
    all.forEach(function (m) { if (m && m.type !== 'divider' && m.type !== 'sys' && m.x && m.a) pick.push(m); });
    pick.slice(-6).forEach(function (m) { bsFeedPush(m.a, m); });
  }
  function bsShowNow(k, m) {
    var p = bsPersonOf(k);
    if (!p) return;
    bsFeedPush(k, m);
    var av = document.getElementById('bsAv');
    if (av) {
      av.innerHTML = (p.img && ASSETS[p.img])
        ? '<img src="' + ASSETS[p.img] + '" alt="">'
        : '<span style="display:grid;place-items:center;width:100%;height:100%;font-size:11px;font-weight:800;color:#2A1A02;background:linear-gradient(160deg,#F9D68C,#D99B3C)">' + esc(p.mono) + '</span>';
    }
    var who = document.getElementById('bsWho'); if (who) who.textContent = hqChatSpeaker(m, p.name);
    var role = document.getElementById('bsRole'); if (role) role.textContent = p.role || '';
    var msg = document.getElementById('bsMsg');
    if (msg) msg.textContent = (m && m.x) ? String(m.x) : '아직 발언이 없습니다';
  }
  /* 📋 상단 '결재' 알약 — **결재 대기(미결) 건수**를 보여 준다 (#37528)
     · 전체 안건 수(total)가 아니라 아직 결정되지 않은 pending 만 센다 — 승인·반려·수정 재상정으로
       회장님이 결정을 내리면 그 안건은 대기에서 빠지므로 0 이 될 수 있다(#37545).
     · 1건 이상 대기면 주황으로 점등, 누르면 회의록·결재 창이 결재 대기 안건부터 열린다. */
  function paintAgendaPill(total, pending) {
    var n = Math.max(0, total || 0), pend = Math.max(0, pending || 0);
    [['agendaBtnN', 'agendaBtn'], ['agendaBtnMN', 'agendaBtnM']].forEach(function (p) {
      var num = document.getElementById(p[0]), btn = document.getElementById(p[1]);
      if (num) num.textContent = String(pend);
      if (!btn) return;
      btn.classList.toggle('has', pend > 0);
      btn.setAttribute('aria-label', '결재 대기 ' + pend + '건' + (n ? ' · 등록 안건 ' + n + '건' : '') + ' — 눌러서 결재 창 열기');
      btn.title = '📋 결재 대기 ' + pend + '건' + (n ? ' · 등록 안건 ' + n + '건' : '') + ' — 결재 창이 열립니다';
    });
  }
  function updateBStage() {
    if (!bsDockEl) return;
    buildBStageDock();
    var all = hqChatFeed(), last = null, lastK = null;
    all.forEach(function (m) {
      if (!m || m.type === 'divider' || m.type === 'sys' || !m.x) return;
      last = m; lastK = m.a;
    });
    if (lastK) bsShowNow(lastK, last);
    var agg = { approved: 0, resubmit: 0, rejected: 0, pending: 0 }, total = 0;
    try { var B = buildMinutes(); total = B.sec.agenda.length; agg = decAggregate(B.sec.agenda); } catch (e) {}
    var done = agg.approved + agg.rejected;
    var t = document.getElementById('bsProgTxt');
    if (t) t.innerHTML = total ? '결재 진행 <b>' + done + ' / ' + total + '</b>' : '결재 안건 <b>0</b>';
    /* 🪄 C안 — 0건이면 반 칸짜리 빈 진행 바를 그리지 않는다(게스트 '처음 3분' 모드에서만 숨김 처리) */
    var progEl = t && t.parentNode;
    if (progEl && progEl.classList && progEl.classList.contains('bs-prog')) progEl.setAttribute('data-empty', total ? '0' : '1');
    var bar = document.getElementById('bsBar');
    if (bar) bar.style.width = (total ? Math.round(done / total * 100) : 0) + '%';
    try { paintAgendaPill(total, agg.pending); } catch (e) {}
    try { paintBsRecent(); } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll('.tplate'), function (pl) {
      pl.classList.toggle('speaking', pl.getAttribute('data-tp') === lastK);
    });
  }
  

  /* ══════════════════════════════════════════════════════════════════════
     📺 브리핑 스크린 — 천장에서 내려오는 전동 스크린 · 그림 공유
     ══════════════════════════════════════════════════════════════════════ */
    var pmodal;
    var pmScreenEl;
    var SHOTS;
    var pmIdx;

  function marketSlide() {
    var W = window.CKQ_WALL;
    if (!W) {
      return '<div class="ms-empty"><b>시황 데이터가 아직 없습니다</b>'
        + '<span>build.py 가 분석기 data.js 를 읽지 못했습니다 · 그림을 첨부해 브리핑할 수 있습니다.</span></div>';
    }
    var q = W.qqq || {}, fg = W.fg || {}, picks = W.picks || {};
    var chg = (q.chg == null ? 0 : q.chg) * 100;
    var chgCls = chg >= 0 ? 'up' : 'dn';
    var pick = function (p) {
      if (!p) return '<span class="ms-pick-none">—</span>';
      var sym = p.symbol || p.ticker || p.t || '';
      var nm = p.name || p.company || '';
      return '<b>' + esc(sym) + '</b>' + (nm ? '<em>' + esc(nm) + '</em>' : '');
    };
    var spark = '';
    if (Array.isArray(W.spark) && W.spark.length > 5) {
      var vals = W.spark, mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
      var pts = vals.map(function (v, i) {
        return (i / (vals.length - 1) * 100).toFixed(2) + ',' + (100 - (v - mn) / (mx - mn || 1) * 96).toFixed(2);
      }).join(' ');
      spark = '<svg class="ms-spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
        + '<defs><linearGradient id="msSparkFill" x1="0" y1="0" x2="0" y2="1">'
        + '<stop offset="0" stop-color="#63C8FF" stop-opacity=".32"/><stop offset="1" stop-color="#63C8FF" stop-opacity="0"/>'
        + '</linearGradient></defs>'
        + '<polygon points="0,100 ' + pts + ' 100,100" fill="url(#msSparkFill)"/>'
        + '<polyline points="' + pts + '" fill="none" stroke="#8FDEFB" stroke-width="1.1" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>'
        + '</svg>';
    }
    return '<div class="ms">'
      + '<div class="ms-top"><span class="ms-k">CHO KO QUANT · BRIEFING</span><span class="ms-date">기준일 ' + esc(W.asOf || '—') + '</span></div>'
      + '<div class="ms-main">'
      +   '<div class="ms-hero"><span class="ms-lbl">QQQ · 나스닥 100</span>'
      +     '<b class="ms-px">' + (q.last != null ? '$' + Number(q.last).toFixed(2) : '—') + '</b>'
      +     '<span class="ms-chg ' + chgCls + '">' + (chg >= 0 ? '▲' : '▼') + ' ' + Math.abs(chg).toFixed(2) + '%</span>'
      +     '<div class="ms-ma"><span class="' + (q.above100 ? 'on' : '') + '">100일선 ' + (q.above100 ? '위' : '아래') + '</span>'
      +       '<span class="' + (q.above200 ? 'on' : '') + '">200일선 ' + (q.above200 ? '위' : '아래') + '</span>'
      +       '<span class="ms-reg">' + esc(q.regime || '—') + '</span></div>' + spark + '</div>'
      +   '<div class="ms-fg"><span class="ms-lbl">공포 · 탐욕 지수</span>'
      +     '<b>' + (fg.score != null ? fg.score : '—') + '</b><em>' + esc(fg.rating || '') + '</em>'
      +     '<div class="ms-gauge"><i style="left:' + Math.max(1, Math.min(99, fg.score || 0)) + '%"></i></div></div>'
      + '</div>'
      + '<div class="ms-picks"><div><span class="ms-lbl">추세 1위</span>' + pick(picks.trend) + '</div>'
      +   '<div><span class="ms-lbl">스윙 1위</span>' + pick(picks.swing) + '</div></div>'
      + '<div class="ms-foot"><span>대회의실 브리핑 스크린</span><span>출처 · ChoKo QUANT 차트분석기 실시간 데이터</span></div>'
      + '</div>';
  }
    var AI_BRIEF;      /* hq-ai 가 마지막으로 내린 브리핑(title·subtitle·bullets) */
  function screenSlides() {
    var list = [];
    if (AI_BRIEF) list.push(AI_BRIEF);
    list.push({ k: 'market' }, { k: 'league' });
    Object.keys(BRIEFS).forEach(function (k) { list.push(BRIEFS[k]); });
    SHOTS.forEach(function (s, i) { list.push({ k: 'img', s: s, i: i }); });
    return list;
  }
  /* AI 브리핑 슬라이드 — 제목·부제·핵심 불릿·한 줄 설명 */
  function aiSlideHTML(b) {
    var bl = (b.bullets || []).map(function (x, i) {
      return '<li><i>' + (i < 9 ? '0' : '') + (i + 1) + '</i><span>' + esc(x) + '</span></li>';
    }).join('');
    return '<div class="ms pm-ai">'
      + '<div class="ms-top"><span class="ms-k">CHO KO QUANT · AI BRIEFING</span>'
      + '<span class="ms-date">' + esc(b.t || '') + '</span></div>'
      + '<div class="ai-h"><b>' + esc(b.title || 'AI 브리핑') + '</b>'
      + (b.sub ? '<em>' + esc(b.sub) + '</em>' : '') + '</div>'
      + (bl ? '<ul class="ai-bul">' + bl + '</ul>' : '')
      + ((b.sources && b.sources.length) ? '<div class="ai-src">📎 출처 · ' + b.sources.map(function (x) { return esc(x); }).join(' · ') + '</div>' : '')
      + '<div class="ai-note"><b>대회의실 브리핑 스크린</b>' + (b.note ? ' · ' + esc(b.note) : '') + '</div>'
      + '</div>';
  }
  /* 직원·게스트 설명용 기본 슬라이드 — 최근 발언을 큼직하게 띄운다 */
    var BRIEFS;
  function castBrief(k) {
    var p = bsPersonOf(k);
    if (!p) return;
    var m = null;
    MSGS.concat(extra).forEach(function (x) {
      if (x && x.a === k && x.x && x.type !== 'sys' && x.type !== 'divider' && !x.photo) m = x;
    });
    BRIEFS[k] = { k: 'brief', who: k, name: p.name, role: p.role || (p.boss ? '회장' : '직원'),
                  msg: (m && m.x) || '아직 발언이 없습니다', t: (m && m.t) || '' };
    openScreen();
    var list = screenSlides();
    for (var i = 0; i < list.length; i++) {
      if (list[i].k === 'brief' && list[i].who === k) { pmIdx = i; break; }
    }
    renderScreen();
  }
  function renderScreen() {
    if (!pmScreenEl) return;
    var list = screenSlides();
    if (pmIdx >= list.length) pmIdx = list.length - 1;
    if (pmIdx < 0) pmIdx = 0;
    var it = list[pmIdx];
    if (it.k === 'ai') {
      pmScreenEl.innerHTML = aiSlideHTML(it);
      document.getElementById('pmCap').textContent = '📺 AI 브리핑 · ' + oneLine(it.title || '검색 정리', 28);
      document.getElementById('pmMeta').textContent = '대회의실 프레젠테이션 · AI 브리핑' + (it.sub ? ' · ' + it.sub : '');
    } else if (it.k === 'market') {
      pmScreenEl.innerHTML = marketSlide();
      document.getElementById('pmCap').textContent = '오늘의 시황 요약';
      document.getElementById('pmMeta').textContent = '대회의실 프레젠테이션 · 시황';
    } else if (it.k === 'league') {
      if (typeof lbLoad === 'function') lbLoad();
      pmScreenEl.innerHTML = leagueSlide();
      document.getElementById('pmCap').textContent = '📊 실시간 회의실 리그 결산';
      document.getElementById('pmMeta').textContent = '대회의실 프레젠테이션 · 리그';
    } else if (it.k === 'brief') {
      pmScreenEl.innerHTML = '<div class="ms pm-brief">'
        + '<div class="ms-top"><span class="ms-k">CHO KO QUANT · ' + esc(it.role || '설명') + '</span>'
        + '<span class="ms-date">' + esc(it.t || '') + '</span></div>'
        + '<div class="brf"><b>' + esc(hqDisplayPersonName(it.name)) + '</b><em>' + esc(it.role || '') + '</em>'
        + '<p>' + esc(it.msg) + '</p></div></div>';
      document.getElementById('pmCap').textContent = hqDisplayPersonName(it.name) + ' 발표';
      document.getElementById('pmMeta').textContent = '대회의실 프레젠테이션 · 직원 설명';
    } else {
      var s = it.s;
      pmScreenEl.innerHTML = '<div class="pm-img"><img src="' + s.src + '" alt="' + escAttr(s.cap || '공유한 그림') + '"></div>';
      document.getElementById('pmCap').textContent = (s.cap || '공유한 그림') + (s.by ? ' · ' + s.by : '');
      document.getElementById('pmMeta').textContent = '대회의실 프레젠테이션 · 공유 그림';
    }
    document.getElementById('pmCount').textContent = (pmIdx + 1) + ' / ' + list.length;
    document.getElementById('pmPrev').disabled = list.length < 2;
    document.getElementById('pmNext').disabled = list.length < 2;
    pmRedraw();
  }

  /* ══════════════════════════════════════════════════════════════════════
     ✏️ 브리핑 스크린 판서 — 슬라이드 위 투명 캔버스(펜·화살표·네모·원)
     ══════════════════════════════════════════════════════════════════════ */
    var pmCanvas;
    var pmToolsEl;
    var pmCtx;
    var pmTool, pmColor;
    var pmStrokes, pmLiveStroke;
    var PM_DPR;

  function pmRedraw() {
    if (!pmCtx || !pmCanvas) return;
    var w = pmCanvas.width / PM_DPR, h = pmCanvas.height / PM_DPR;
    pmCtx.setTransform(PM_DPR, 0, 0, PM_DPR, 0, 0);
    pmCtx.clearRect(0, 0, w, h);
    if (!pmodal || !pmodal.classList.contains('open')) return;
    var list = pmStrokes[pmIdx] || [];
    for (var i = 0; i < list.length; i++) pmStroke(list[i]);
    if (pmLiveStroke) pmStroke(pmLiveStroke);
  }

  function pmStroke(st) {
    var p = st.pts || [];
    if (!p.length || !pmCtx) return;
    var ctx = pmCtx;
    ctx.save();
    ctx.strokeStyle = st.color;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = st.color;
    ctx.shadowBlur = 7;
    ctx.beginPath();
    if (st.tool === 'pen') {
      ctx.moveTo(p[0].x, p[0].y);
      for (var i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
      ctx.stroke();
    } else if (p.length > 1) {
      var a = p[0], b = p[p.length - 1];
      if (st.tool === 'rect') {
        ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
      } else if (st.tool === 'ellipse') {
        var cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        var rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2;
        ctx.ellipse(cx, cy, Math.max(rx, 1), Math.max(ry, 1), 0, 0, Math.PI * 2);
      } else if (st.tool === 'arrow') {
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      if (st.tool === 'arrow') {
        var ang = Math.atan2(b.y - a.y, b.x - a.x);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - 11 * Math.cos(ang - 0.42), b.y - 11 * Math.sin(ang - 0.42));
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - 11 * Math.cos(ang + 0.42), b.y - 11 * Math.sin(ang + 0.42));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function pmSize() {
    if (!pmCanvas) return;
    var r = pmCanvas.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    var w = Math.round(r.width * PM_DPR), h = Math.round(r.height * PM_DPR);
    if (pmCanvas.width !== w) pmCanvas.width = w;
    if (pmCanvas.height !== h) pmCanvas.height = h;
    pmRedraw();
  }

  function pmSetTool(t) {
    pmTool = t;
    if (pmCanvas) pmCanvas.classList.toggle('on', t !== 'off');
    if (pmToolsEl) {
      Array.prototype.forEach.call(pmToolsEl.querySelectorAll('[data-tool]'), function (b) {
        b.classList.toggle('on', b.getAttribute('data-tool') === t);
      });
    }
  }

  

  

  /* ── 스크린 자막 바 — 자료를 보면서도 최신 발언이 계속 보인다 ──────────── */
  /* 최근 3줄 자막 — 스크린에 가려 말풍선을 못 띄운 발언자의 말이 쌓인다 */
  function lvRow(m, isNew) {
    var p = bsPersonOf(m.a);
    var vis = (p && p.img && ASSETS[p.img]) ? '<img src="' + ASSETS[p.img] + '" alt="">'
      : '<span class="ph">' + esc((p && p.boss ? myInitial() : (p && p.mono)) || (m.a === 'me' ? myInitial() : '?')) + '</span>';
    return '<div class="lv-row' + (isNew ? ' new' : '') + '"><span class="av">' + vis + '</span>'
      + '<b>' + esc(hqChatSpeaker(m, (p && p.name) || whoName(m.a))) + '</b><em>' + esc(m.t || '') + '</em>'
      + '<span>' + esc(oneLine(m.x, 400)) + '</span></div>';
  }
  function updateScreenLive() {
    var host = document.getElementById('pmLiveRows');
    if (!host) return;
    var all = MSGS.concat(extra), latest = null;
    all.forEach(function (x) {
      if (!x || x.type === 'divider' || x.type === 'sys' || !x.x) return;
      latest = x;
    });
    var list = (screenHidden && screenHidden.length) ? screenHidden.slice(-3) : (latest ? [latest] : []);
    if (!list.length) { host.innerHTML = '<div class="lv-row new">회의가 시작되면 발언이 여기에 표시됩니다</div>'; return; }
    host.innerHTML = list.map(function (m, i) { return lvRow(m, i === list.length - 1); }).join('');
  }

  function openScreen(dataUrl, cap, by) {
    if (!pmodal) return;
    syncCompH();
    if (dataUrl) {
      var found = -1;
      SHOTS.forEach(function (s, i) { if (s.src === dataUrl) found = i; });
      if (found < 0) { SHOTS.push({ src: dataUrl, cap: cap || '공유한 그림', by: by || MY_NAME }); found = SHOTS.length - 1; }
      /* 슬라이드 순서는 [시황][리그][직원설명…][SHOTS…] 이므로 SHOTS 인덱스를 그대로 쓰면 안 된다.
         실제 목록에서 이 그림의 위치를 찾아 그 슬라이드를 띄운다. */
      pmIdx = found + 2;
      var listNow = screenSlides();
      for (var li = 0; li < listNow.length; li++) {
        if (listNow[li].k === 'img' && listNow[li].s && listNow[li].s.src === dataUrl) { pmIdx = li; break; }
      }
    } else if (!pmodal.classList.contains('open')) {
      pmIdx = 0;
    }
    renderScreen();
    pmodal.classList.remove('closing');
    pmodal.classList.add('open');
    pmodal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('screen-open');
    dockChatToScreen(true);
    setTimeout(pmSize, 80);
    setTimeout(pmSize, 620);
    updateScreenLive();
    if (mode === '3d') setTimeout(function () { render3D(); updateScreenLive(); }, 560);
  }
  function closeScreen() {
    if (!pmodal || !pmodal.classList.contains('open')) return;
    pmodal.classList.add('closing');
    var done = function () {
      pmodal.classList.remove('open', 'closing');
      pmodal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('screen-open');
      dockChatToScreen(false);
      if (mode === '3d') render3D();
    };
    setTimeout(done, 350);
  }
  /* 🏛️ 테마 선택 — 회장님(관리자 ON)만. 고른 테마는 서버에 남겨 게스트 화면도 함께 바뀐다. */
  
  
  

  /* ── 그림 첨부: 480px 썸네일로 줄여 말풍선 + 스크린에 올린다 ─────────── */
  function shrinkImage(file, max, cb) {
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var sc = Math.min(1, max / Math.max(im.width, im.height));
        var w = Math.max(1, Math.round(im.width * sc)), h = Math.max(1, Math.round(im.height * sc));
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#0b1526'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(im, 0, 0, w, h);
        var out;
        try { out = cv.toDataURL('image/jpeg', 0.82); } catch (e) { out = String(fr.result); }
        cb(out, w, h);
      };
      im.onerror = function () { cb(String(fr.result), 0, 0); };
      im.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  }
  function shareImage(dataUrl, name, w, h) {
    /* 회장님 지시 — 대화창(말풍선·2D 피드)에는 그림을 직접 그리지 않고 글자만 남긴다.
       실제 그림은 위쪽 📺 브리핑 스크린에만 띄우고(판서 도구 바로 사용), DB(hq_messages.img)에는
       경량 JPEG dataURL 로 저장해 다른 접속자·5분 수거 스케줄이 같은 그림을 볼 수 있게 한다. */
    var line = '📺 브리핑 스크린에 자료를 띄웠습니다 — ' + name;
    extra.push({ a: 'me', t: nowLabel(), tag: 'general', x: line });
    SHOTS.push({ src: dataUrl, cap: name, by: MY_NAME, at: nowLabel(), w: w, h: h });
    render();
    compactDataUrl(dataUrl, function (dbUrl) { liveInsertRow(line, 'image', null, dbUrl); });
    setTimeout(function () { openScreen(dataUrl, name, MY_NAME); }, 150);
  }
  /* DB 저장용 경량 사본 — 폭 480px·JPEG q0.6(≈20~35KB). 실패하면 원본을 그대로 쓴다. */
  function compactDataUrl(url, cb) {
    try {
      var im = new Image();
      im.onload = function () {
        try {
          var sc = Math.min(1, 480 / Math.max(im.width, im.height));
          var cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(im.width * sc));
          cv.height = Math.max(1, Math.round(im.height * sc));
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#0b1526'; ctx.fillRect(0, 0, cv.width, cv.height);
          ctx.drawImage(im, 0, 0, cv.width, cv.height);
          var out = cv.toDataURL('image/jpeg', 0.6);
          cb(String(out).length < String(url).length ? out : url);
        } catch (e) { cb(url); }
      };
      im.onerror = function () { cb(url); };
      im.src = url;
    } catch (e) { cb(url); }
  }
  /* 다른 접속자가 올린 그림도 스크린에서 볼 수 있도록 SHOTS 에 등록(대화창에는 안 그린다) */
  function registerShot(src, cap) {
    if (!src || String(src).slice(0, 5) !== 'data:') return;
    for (var i = 0; i < SHOTS.length; i++) { if (SHOTS[i].src === src) return; }
    SHOTS.push({ src: String(src), cap: cap || '공유한 그림', by: '회의실', at: nowLabel() });
  }
    var attachBtn;
    var filePick;
  
  /* ── 📋 클립보드 그림 붙여넣기 — 🖼️ 첨부 버튼과 같은 압축·미리보기 파이프라인 ──
     · 입력창에 image/* 가 섞인 붙여넣기가 오면 글자 대신 그림으로 첨부한다.
     · 텍스트만 붙여넣을 때는 브라우저 기본 동작 그대로 둔다. */
  
  

  /* ── 입력 중 표시 (Supabase broadcast typing) ─────────────────────────── */
    var typeNote;
    var liveTypers;
  function showTypers() {
    if (!typeNote) return;
    var now = Date.now(), names = [];
    Object.keys(liveTypers).forEach(function (n) {
      if (now - liveTypers[n] < 3000) names.push(n);
    });
    if (!names.length) {
      if (typeof hqBusy !== 'undefined' && hqBusy) return;      /* hq-ai 응답 대기 중 표시 유지 */
      typeNote.classList.remove('on'); typeNote.innerHTML = ''; return;
    }
    typeNote.innerHTML = '<svg class="ic"><use href="#ic-chat"/></svg><b>' + esc(names.slice(0, 2).join(', ')) + '</b>님이 입력 중…';
    typeNote.classList.add('on');
  }
  function liveTypingReceived(p) {
    if (!p || !p.name) return;
    if (p.name === LIVE.myName) return;
    liveTypers[p.name] = Date.now();
    showTypers();
  }
  
  

  /* ── 시작 ─────────────────────────────────────────────────────────── */
  
  
  
  
  
  

  /* ══ 📋 회의록 결재 — ✅ 승인 · 🔄 수정 재상정 · ❌ 반려 + 회장님 코멘트 ═══════
     · 상태는 localStorage 에 남겨 다시 열어도 유지된다.
     · 결정하면 회의실 2D/3D 에 결재 알림이 뜨고, Supabase 연결 시 hq_messages 에
       sender='박지훈 회장', role='decision' 으로 기록되어 접속자 모두에게 실시간 공유된다.
     · 재상정 요청 안건은 📥 버튼으로 채팅에 재상정 문구를 바로 채워 다시 올릴 수 있다. */
    var DEC_KEY_LS;
    var DECISIONS;
  
    var DEC_TXT;
    var DEC_TAG;

  function decKeyOf(m) { return 'd:' + (m.a || '') + '|' + String(m.x || '').slice(0, 120); }
  function decEntryOf(m) { return DECISIONS[decKeyOf(m)] || null; }
  function decStateOf(m) { var d = decEntryOf(m); return (d && d.state) || 'pending'; }
  function decSaveLS() { try { localStorage.setItem(DEC_KEY_LS, JSON.stringify(DECISIONS)); } catch (e) {} }
  function escAttr(s) { return esc(s).replace(/"/g, '&quot;'); }

  function decUI(m) {
    var key = decKeyOf(m), d = DECISIONS[key] || {}, st = d.state || 'pending';
    var label = oneLine(m.x, 200);
    /* 👑 2026-11-30 회장님 지시 — 승인·재상정·반려·코멘트는 **관리자 모드 ON(회장님)** 에서만.
       게스트 화면에는 결재 결과(상태)만 읽기 전용으로 보여 준다. */
    var canDec = false;
    try { canDec = adminMode(); } catch (e) { canDec = false; }
    if (!canDec) {
      return '<div class="dec-bar ro"><span class="dec-state ' + st + '">' + DEC_TXT[st] + '</span>'
        + '<span class="dec-ro">👑 결재는 회장님(관리자 모드 ON)만 할 수 있습니다</span></div>';
    }
    var btn = function (state, cls, txt) {
      return '<button type="button" class="dec-btn ' + cls + (st === state ? ' on' : '') + '" data-dec="' + state +
        '" data-k="' + escAttr(key) + '" data-l="' + escAttr(label) + '" aria-pressed="' + (st === state) + '">' + txt + '</button>';
    };
    return '<div class="dec-bar">' + btn('approved', 'ok', '✅ 승인') + btn('resubmit', 're', '🔄 수정 재상정') +
      btn('rejected', 'rj', '❌ 반려') +
      '<span class="dec-state ' + st + '">' + DEC_TXT[st] + '</span></div>' +
      '<div class="dec-row"><input class="dec-note" type="text" data-k="' + escAttr(key) +
      '" placeholder="회장님 코멘트 입력..." value="' + escAttr(d.comment || '') + '" aria-label="회장님 코멘트">' +
      '<button type="button" class="dec-save" data-save="' + escAttr(key) + '">저장</button></div>' +
      (st === 'resubmit'
        ? '<button type="button" class="dec-resub" data-resub="' + escAttr(key) + '" data-l="' + escAttr(label) +
          '">📥 수정안 다시 올리기 — 채팅에 재상정 문구 채우기</button>'
        : '');
  }

  /* 결재 상태를 바꾼다. 같은 버튼을 다시 누르면 대기로 되돌린다. */
  function decideAgenda(key, label, state, comment, input) {
    try { if (typeof adminMode === 'function' && !adminMode()) { hqToast('👑 결재(승인·재상정·반려)는 회장님(관리자 모드 ON)만 할 수 있습니다', 'warn'); return; } } catch (e) {}
    if (comment !== undefined && !hqAcceptPlayerText(comment, input)) return;
    var d = DECISIONS[key] || {};
    if (label) d.label = label;
    d.state = state;
    if (comment !== undefined) d.comment = comment;
    d.at = new Date().toISOString();
    DECISIONS[key] = d;
    decSaveLS();
    renderMinutes(true);
    if (state === 'pending') return;                    // 되돌리기는 조용히
    var head = state === 'approved' ? '[결재 ✅ 승인] '
             : state === 'rejected' ? '[결재 ❌ 반려] '
             : '[재상정 요청 🔄] ';
    var txt = head + (d.label || label || '');
    if (d.comment) txt += state === 'resubmit' ? ' — 회장님 코멘트: ' + d.comment : ' — 코멘트: ' + d.comment;
    else if (state === 'resubmit') txt += ' — 회장님 코멘트: (수정 반영해서 다시 올려주세요)';
    extra.push({ a: 'me', t: nowLabel(), tag: 'general', x: txt, dec: true });
    render();
    liveInsertRow(txt, 'decision');                     // 회의실 접속자 모두에게 실시간
  }

  function decTag(m) {
    var st = decStateOf(m), d = decEntryOf(m);
    return DEC_TAG[st] + (d && d.comment ? ' 코멘트: ' + d.comment : '');
  }

  /* 모달 본문 위임 — 승인/재상정/반려 · 코멘트 저장 · 수정안 다시 올리기 */
  

  /* ══ ⚡ Supabase 실시간 다중 접속 (Realtime · Presence) ══════════════════
     · 발언은 hq_messages 에 남기고 postgres_changes(INSERT) 로 모든 접속자의
       3D 말풍선 + 2D 톡방에 즉시 반영한다(내 발언은 낙관적 반영분과 중복 방지).
     · 접속한 사람(이름·역할·캐릭터 룩)은 Realtime Presence 로 공유해 상단 인원 수와
       상석 좌우 빈 의자 4석에 실시간으로 앉힌다.
     · @초코 또는 ? 가 들어간 발언은 role='question' 으로 저장하고 초코가 1차 접수 안내를 띄운다.
     · 라이브러리·네트워크·테이블이 없으면 로컬 체험 그대로 '로컬 모드'로 남는다.
     ⚠ 공개(publishable/anon) 키만 쓴다 — sb_secret_ 키는 절대 넣지 않는다. */
    var SB_URL;
    var SB_KEY;
    var SB_CDN;
  /* 실제 테이블(hq_messages) 컬럼: id · room · sender · role · text · created_at
     · role = 보낸 사람 역할, @초코·? 질문은 role='question' 으로 저장한다.
     · 기본 방은 room='main' / 채널 'hq-room-main'.  ?room=qa 처럼 방을 바꿔 따로 시험할 수 있다. */
    var LIVE_ROOM;
    var LIVE_CH;
    var LIVE;

  /* ── 🏛️ 대회의실 테마 서버 공유 (hq_messages room='theme') ─────────────────
     · 회장님이 고른 테마만 기록한다(게스트는 읽기 전용).
     · 채팅 방과 분리된 room='theme' 이라 대화·결재 목록에는 절대 섞이지 않는다. */
    var ROOM_THEME_ROOM;
  function roomThemeTag(k) { return 'theme:' + String(k || ''); }
  function roomThemeFromRow(row) {
    if (!row) return '';
    var k = String(row.text || '').replace(/^\s*theme\s*:\s*/, '').trim();
    if (!k || roomTheme(k).k !== k) return '';
    if (k !== ROOM_THEME) applyRoomTheme(k, { silent: false, remote: true });
    return k;
  }
  function roomThemePush(k) {
    try { if (!isChairUser()) return; } catch (e) {}
    var row = { room: ROOM_THEME_ROOM, sender: '시스템', role: 'theme', text: roomThemeTag(k) };
    try {
      if (LIVE && LIVE.client) {
        LIVE.client.from('hq_messages').insert(row).then(function () {}).catch(function () {});
        return;
      }
    } catch (e) {}
    try { if (typeof hqRestPost === 'function') hqRestPost('/rest/v1/hq_messages', [row]); } catch (e) {}
  }
  function roomThemePull() {
    if (typeof fetch !== 'function' || typeof SB_URL === 'undefined' || typeof SB_KEY === 'undefined') return;
    var url = SB_URL + '/rest/v1/hq_messages?select=text,created_at&room=eq.' + ROOM_THEME_ROOM
      + '&role=eq.theme&order=created_at.desc&limit=1';
    try {
      fetch(url, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Cache-Control': 'no-cache' } })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (rows) { if (Array.isArray(rows) && rows[0]) roomThemeFromRow(rows[0]); })
        .catch(function () {});
    } catch (e) {}
  }
  function liveKey() {
    var k = '';
    try { k = localStorage.getItem('ckq-live-key') || ''; } catch (e) {}
    if (!k) {
      k = 'u-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
      try { localStorage.setItem('ckq-live-key', k); } catch (e) {}
    }
    return k;
  }

  /* 모바일 상단 바(좁은 폭)에서 잘리지 않도록 앞머리에 붙는 짧은 표기 */
  function livePrefix() {
    if (typeof LIVE === 'undefined' || !LIVE || LIVE.state === 'idle') return '';
    return LIVE.state === 'live' ? '⚡ ' : '로컬 · ';
  }

  function liveBadge(state, why, peers) {
    var el = document.getElementById('liveBadge');
    var txt;
    if (state === 'live') {
      txt = 'LIVE · 회의 중';
      if (peers) txt += ' · ' + (peers + 1) + '명';
    } else if (state === 'local') {
      txt = '로컬 · 회의 중';
    } else {
      txt = '연결 중…';
    }
    if (el) {
      el.setAttribute('data-state', state);
      el.title = why || (state === 'live'
        ? '실시간 다중 접속 중 — 접속한 모든 사람의 발언이 3D 말풍선과 2D 톡방에 즉시 표시됩니다'
        : state === 'local'
          ? '실시간 서버에 연결하지 못했습니다 — 이 브라우저에서만 대화가 이어집니다(로컬 체험은 그대로)'
          : '실시간 서버에 연결하는 중입니다');
      var b = el.querySelector('b');
      if (b) b.textContent = txt;
    }
  }

  function liveFail(why) {
    LIVE.state = 'local';
    LIVE.why = why || '';
    liveBadge('local', why ? why + ' — 로컬 모드로 계속합니다' : '');
    updateCrew();
  }

  /* ── 라이브러리 로드(CDN) ─────────────────────────────────────────── */
  function liveLoadCdn(cb) {
    if (window.supabase && window.supabase.createClient) { cb(true); return; }
    var done = false;
    var finish = function (ok) { if (done) return; done = true; cb(ok); };
    var s = document.createElement('script');
    s.src = SB_CDN;
    s.async = true;
    s.onload = function () { finish(!!(window.supabase && window.supabase.createClient)); };
    s.onerror = function () { finish(false); };
    document.head.appendChild(s);
    setTimeout(function () { finish(!!(window.supabase && window.supabase.createClient)); }, 9000);
  }

  /* ── 사람(발화자) 보장 — 모르는 접속자도 말풍선·명단에 안전하게 표시 ──
     sender 컬럼에는 화면에 보일 이름이 들어간다. 같은 이름이면 같은 사람으로 본다. */
  function livePerson(name, roleText, look) {
    var nm = normName(String(name || '게스트')).slice(0, 14);
    if (!nm) nm = '게스트';
    if (isMeName(nm) || nm === LIVE.myName) return 'me';   /* '박지훈 회장' 예전 표기도 내 발언으로 */
    if (hqStaffKey(nm)) return hqStaffKey(nm);           // AI 임직원 이름(변형 포함)은 원래 좌석 캐릭터로
    var key = 'n:' + nm;
    var p = PEOPLE[key];
    if (!p) {
      p = {
        key: key, name: nm, role: String(roleText || '외부 손님').slice(0, 20),
        guest: true, mono: nm.charAt(0), accent: GUEST_TONE, seated: true, remote: true,
        img: 'guestM', sex: 'm', fit: 'black', acc: 'none', face: '1'
      };
      PEOPLE[key] = p;
    }
    if (roleText && roleText !== 'question') p.role = String(roleText).slice(0, 20);
    if (look) {
      p.sex = look.sex === 'f' ? 'f' : 'm';
      p.fit = look.fit || 'black';
      p.acc = look.acc || 'none';
      p.face = look.face || '1';
      p.img = p.sex === 'f' ? 'guestF' : 'guestM';
    }
    return key;
  }

  function liveLook() {
    return { sex: meModel.sex, fit: meModel.fit, acc: meModel.acc, face: meModel.face };
  }

  function liveClock(iso) {
    var d = null;
    try { d = iso ? new Date(iso) : new Date(); } catch (e) { d = new Date(); }
    if (!d || isNaN(d.getTime())) return nowLabel();
    var h = d.getHours(), m = ('0' + d.getMinutes()).slice(-2);
    var ap = h < 12 ? '오전' : '오후';
    h = h % 12; if (h === 0) h = 12;
    return ap + ' ' + h + ':' + m;
  }
  /* 서버 행의 날짜(YYYY-MM-DD) — 결재 안건이 '오늘' 것인지 판단하는 단일 표식(하루 1건 규칙) */
  function liveDay(iso) {
    var d = null;
    try { d = iso ? new Date(iso) : new Date(); } catch (e) { d = null; }
    if (!d || isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function liveRowMsg(row) {
    var isQ = row.role === 'question';
    var body = String(row.text == null ? '' : row.text);
    /* 🏆 2026-11-30 회장님 지시 — sender 'system'/'시스템' 이거나 role sys·system 인 공지
       (예: "[🏆 시즌 우승 · QA 팀장] …")는 **게스트가 아니라 시스템 공지**로 담는다.
       예전에는 이름이 이상한 외부 손님으로 처리돼 '게스트 의견 · 질문' 칸에 섞였다. */
    var _snd = String(row.sender == null ? '' : row.sender).trim();
    var _rl = String(row.role == null ? '' : row.role).trim().toLowerCase();
    var isSysRow = (_rl === 'sys' || _rl === 'system' || /^(system|시스템|sys)$/i.test(_snd));
    /* AI가 상정한 결재안건(role='decision' + '[결재안건] ' 접두어)은 결재함에 그대로 올린다.
       회장님 결재 결과(‘[결재 ✅ 승인] …’)와 구분하려고 접두어까지 확인한다. */
    var isAg = row.role === 'decision' && /^\s*\[결재안건/.test(body);
    if (row.img) registerShot(row.img, String(row.sender || '') + ' 님 자료');   /* 스크린 보기용으로만 보관 */
    var geminiQa = _rl === 'staff' && _snd === 'ChatGPT';
    var m = {
      a: isSysRow ? 'sys' : (geminiQa ? 'qa' : livePerson(row.sender, row.role, row.look)),
      source: geminiQa ? 'gemini-qa' : '',
      t: liveClock(row.created_at),
      tag: detect(body),
      kind: isQ ? 'question' : 'chat',
      x: body,
      agenda: isAg,
      day: isAg ? liveDay(row.created_at) : '',
      sid: row.id
    };
    if (isSysRow) { m.type = 'sys'; m.name = '시스템'; if (!m.tag || m.tag === 'all') m.tag = 'general'; }
    /* 🛡️ 이미 쌓인 욕설·비방 글 — 내용은 가리고 표시만 남긴다(관리자 모드에서 원문·삭제) */
    return hqGuardMaskMsg(m, body);
  }

  /* 같은 사람이 같은 말을 두 번(초기 로드 + 실시간) 그리지 않도록 */
  function liveDuplicate(m) {
    var all = MSGS.concat(extra);
    for (var i = all.length - 1; i >= 0 && i >= all.length - 80; i--) {
      var o = all[i];
      if (!o || o.type) continue;
      if (m.sid != null && o.sid === m.sid) return true;
      if (m.gd) continue;                    /* 가린 글은 sid 로만 중복 판단 — 다른 욕설까지 합치지 않는다 */
      if (o.a === m.a && o.x === m.x) return true;
    }
    return false;
  }

  function liveAsk(text) {
    return /@\s*(초코|choko|ココ)/i.test(text) || /초코야/.test(text) || /[?？]/.test(text);
  }

  /* ── 초기 로드: 최근 50건을 시드 회의록 뒤에 시간순으로 합친다 ─────── */
  function liveHistory() {
    var c = LIVE.client;
    /* 🛠️ 2026-11-30 — 실시간 클라이언트가 없어도(CDN 실패·‘로컬’ 모드) 서버 기록을 REST 로 읽는다.
       그래야 상단 📋 결재 건수와 회의록이 실제 서버 상태와 맞는다. */
    if (!c) {
      hqRestGet('/rest/v1/hq_messages?select=id,room,sender,role,text,created_at,img'
        + '&room=eq.' + encodeURIComponent(LIVE_ROOM) + '&role=neq.access_log'
        + '&created_at=gte.' + encodeURIComponent(liveFloor())
        + '&order=created_at.desc&limit=100')
        .then(function (rows) {
          if (!rows) { liveFail('메시지 테이블 조회 실패'); return; }
          handleRows(rows, true);
        });
      return;
    }
    var q;
    try {
      /* 🛠️ 2026-11-30 — 예전에는 오름차순 limit(50) 이라 '가장 오래된 50건'만 왔고, 접속 로그가
         그 50건을 다 차지하면 게스트 채팅이 새로고침 뒤 아예 사라졌다.
         → 최신 100건을 역순으로 받아 뒤집어 그리고, 접속 로그는 애초에 빼고 받는다. */
      q = c.from('hq_messages')
        .select('id,room,sender,role,text,created_at,img')
        .eq('room', LIVE_ROOM)
        .neq('role', 'access_log')
        .gte('created_at', liveFloor())          // 초기화 이전(테스트·지난 회의) 행은 불러오지 않는다
        .order('created_at', { ascending: false })
        .limit(100);
    } catch (e) { liveFail('메시지 테이블 조회 실패'); return; }
    var handleRows = function (raw, viaRest) {
      var added = 0;
      var rows = (raw || []).slice().reverse();   /* 최신순으로 받았으니 시간순으로 */
      rows.forEach(function (row) {
        if (!row || row.id == null || LIVE.seen[row.id] || !afterFloor(row.created_at)) return;
        LIVE.seen[row.id] = 1;
        if (row.role === 'access_log' || row.role === 'battle') return;   // 🔐 접속 로그·⚔️ 배틀 정산은 대화창에 그리지 않는다
        if (row.sender === LIVE.myName || isMeName(row.sender)) return;          // 내 발언은 화면에 이미 있다
        var m = liveRowMsg(row);
        if (!m.x || liveDuplicate(m)) return;
        extra.push(m);
        added++;
      });
      if (!viaRest) { LIVE.state = 'live'; liveBadge('live'); }
      if (added) {
        extra.push({ type: 'sys', a: 'sys', t: nowLabel(), tag: 'general',
                     x: (viaRest ? '⚡ 서버 기록 — 최근 대화 ' : '⚡ 실시간 연결 — 최근 대화 ') + added + '건을 불러왔습니다' });
      }
      updateCrew();
      render();
      try { paintAccessLog(true); } catch (e) {}   /* 관리자 창이 열려 있으면 접속 로그도 같이 새로고침 */
      if (viaRest) return;                         /* REST 로 읽은 경우엔 실시간 채널을 새로 열지 않는다 */
      liveChannel();
      liveBattleIncoming();
    };
    q.then(function (res) {
      if (res && res.error) { liveFail('hq_messages 테이블 없음/권한 부족'); return; }
      handleRows((res && res.data) || [], false);
    }).catch(function (e) { try { console.error('liveHistory', e && (e.stack || e)); } catch (_) {} liveFail('메시지 테이블 조회 실패'); });
  }

  /* ⚔️ 내 앞으로 온 배틀 정산(전용 채널)을 한 번만 지갑에 반영한다 */
  function liveBattleIncoming() {
    if (LIVE.state !== 'live' || !LIVE.client) return;
    try {
      LIVE.client.from('hq_messages')
        .select('id,sender,role,text,created_at')
        .eq('room', ACCESS_ROOM).eq('role', 'battle')
        .order('created_at', { ascending: false }).limit(100)
        .then(function (res) {
          var rows = (res && res.data) || [];
          if (rows.length) { try { battleIncoming(rows); } catch (e) {} }
        }).catch(function () {});
    } catch (e) {}
  }

  /* ── 실시간 채널: postgres_changes + presence ─────────────────────── */
  function liveChannel() {
    var c = LIVE.client;
    if (!c) return;
    var ch;
    try {
      ch = c.channel(LIVE_CH, { config: { presence: { key: LIVE.myKey } } });
    } catch (e) { liveFail('실시간 채널 생성 실패'); return; }
    LIVE.ch = ch;
    ch.on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'hq_messages', filter: 'room=eq.' + LIVE_ROOM },
      function (payload) { liveInsert(payload && payload.new); });
    ch.on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'hq_messages', filter: 'room=eq.theme' },
      function (payload) { roomThemeFromRow(payload && payload.new); });
    ch.on('presence', { event: 'sync' }, function () { livePresence(); });
    ch.on('broadcast', { event: 'typing' }, function (msg) { liveTypingReceived(msg && msg.payload); });
    ch.subscribe(function (status) {
      if (status === 'SUBSCRIBED') {
        LIVE.state = 'live';
        liveBadge('live');
        liveTrack();
        try { flushAccess(); } catch (e) {}
        try { paintAccessLog(true); } catch (e) {}
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        if (LIVE.state === 'live') {
          LIVE.state = 'local';
          liveBadge('local', '실시간 채널이 끊겼습니다 — 불러온 기록은 그대로 남습니다');
          updateCrew();
        }
      }
    });
  }

  function liveTrack() {
    if (!LIVE.ch) return;
    try {
      LIVE.ch.track({ key: LIVE.myKey, name: LIVE.myName, role: LIVE.myRole, look: liveLook(),
        dev: deviceTag().dev, cls: deviceTag().cls, at: LIVE.joinedAt || Date.now() });
    } catch (e) {}
  }

  function liveSetMe(name, role) {
    LIVE.myName = String(name || '').slice(0, 14) || LIVE.myName;
    LIVE.myRole = String(role || '외부 손님').slice(0, 20);
    try { shopSave(); } catch (e) {}      /* 지갑 이름 동기화 — 검색기 회의실 가상투자 자동 연결 */
    liveTrack();
    try { logVisit('이름 정하기'); } catch (e) {}
  }

  /* ── 🔐 게스트 접속 로그 — hq_messages 에 role='access_log' 로만 남긴다.
     · 대화창·말풍선·회의록·지금 발언에는 절대 그리지 않는다(liveHistory/liveInsert 에서 제외).
     · 관리자 모드(PIN 인증)일 때만 상점 관리자 패널의 🔐 목록에 보인다. */
  function accessStamp(d) {
    var p = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
      + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  /* 📱 기기 요약 — navigator.userAgent 기반 짧은 태그 (iPhone/Safari 등) */
  function deviceTag() {
    var ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    var os = /iPhone/.test(ua) ? 'iPhone' : (/iPad/.test(ua) ? 'iPad' : (/Android/.test(ua) ? 'Android'
      : (/Windows/.test(ua) ? 'Windows' : (/Mac OS X|Macintosh/.test(ua) ? 'Mac' : (/Linux/.test(ua) ? 'Linux' : '기타')))));
    var br = /Edg\//.test(ua) ? 'Edge' : (/OPR\//.test(ua) ? 'Opera' : (/SamsungBrowser/.test(ua) ? 'Samsung'
      : (/Chrome\//.test(ua) ? 'Chrome' : (/Firefox\//.test(ua) ? 'Firefox' : (/Safari\//.test(ua) ? 'Safari' : '기타')))));
    var cls = (window.innerWidth <= 760 || /Mobile|Android|iPhone/.test(ua)) ? '모바일' : 'PC';
    return { dev: os + '/' + br, cls: cls };
  }
  /* 🔐 2026-12-01 회장님 지시 — '진짜 게스트'만 잡히게 거르는 기준 한 곳.
     · 회장(개발자) = 이름 '박지훈'(옛 '박지훈 회장')
     · 자동검수·리눅스 브라우저 = 기기 태그 Linux · HeadlessChrome · webdriver(navigator.webdriver)
     실시간 접속 중·최근 접속 기록·접속 로그 적재(logVisit)가 모두 이 함수를 거친다. */
  function visitorHidden(name, dev) {
    var nm = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
    if (/^박지훈(\s*회장)?$/.test(nm)) return true;
    var d = String(dev || '');
    if (!d) return false;
    if (/linux/i.test(d)) return true;
    if (/headless/i.test(d)) return true;
    if (/webdriver|phantomjs|python-requests/i.test(d)) return true;
    return false;
  }
  function visitorHiddenMeta(p) {
    if (!p) return false;
    if (p.hd) return true;                       /* navigator.webdriver 로 접속한 자동 브라우저 */
    return visitorHidden(p.name, p.dev);
  }
  /* 🔐 접속 로그는 회의실 채팅과 섞지 않는다 — 전용 room('__access_log__')으로 저장. */
    var ACCESS_ROOM;
  function logAccess(name, role) {
    LIVE.accessQueue = LIVE.accessQueue || [];
    var dt = deviceTag();
    /* 🔐 2026-12-01 회장님 지시 — 회장(개발자)과 자동검수 브라우저는 접속 기록에서 제외한다.
       (박지훈 이외의 게스트는 그대로 기록) */
    if (visitorHidden(name, dt.dev)) return;
    LIVE.accessQueue.push({
      nm: String(name || '게스트').slice(0, 14),
      tier: String(role || '외부 손님').slice(0, 20),
      dev: dt.dev, cls: dt.cls,
      at: accessStamp(new Date()),
      size: window.innerWidth + '×' + window.innerHeight
    });
    flushAccess();
    try { paintAccessLog(true); } catch (e) {}
  }
  /* ── 🌐 Supabase REST 직접 호출 — 실시간 클라이언트가 없거나 '로컬' 모드여도 읽고 쓴다.
     · 2026-11-30 회장님 제보(#30317 접속 로그 누락 · #30344 게스트룸도 기록) 대응.
     · 읽기 전용 GET · 접속 로그 전용 POST 만 쓴다(공개 publishable 키). */
  function hqRestGet(path) {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    return fetch(SB_URL + path, {
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Accept: 'application/json' }
    }).then(function (r) { return (r && r.ok) ? r.json() : null; })
      .then(function (j) { return Array.isArray(j) ? j : null; })
      .catch(function () { return null; });
  }
  function hqRestPost(path, rows) {
    if (typeof fetch !== 'function') return Promise.resolve(false);
    return fetch(SB_URL + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                 Prefer: 'return=minimal' },
      body: JSON.stringify(rows)
    }).then(function (r) { return !!r && r.ok; }).catch(function () { return false; });
  }
  function flushAccess() {
    var q = LIVE.accessQueue || [];
    LIVE.accessQueue = [];
    if (!q.length) return;
    var viaClient = (LIVE.state === 'live' && LIVE.client);
    q.forEach(function (r) {
      var line = '입장 ' + r.at + ' · 직급 ' + r.tier + ' · 기기 ' + (r.dev || '기타') + ' · ' + (r.cls || '')
        + ' · ' + (r.size || '');
      var row = { room: ACCESS_ROOM, sender: r.nm, role: 'access_log', text: line };
      if (viaClient) {
        try {
          LIVE.client.from('hq_messages').insert(row).then(function () {}).catch(function () {});
          return;
        } catch (e) {}
      }
      /* 실시간 연결 전(로컬 모드·CDN 실패)이어도 접속 기록은 남긴다 — REST 직접 POST */
      hqRestPost('/rest/v1/hq_messages', [row]).then(function (ok) {
        if (!ok) LIVE.accessQueue = (LIVE.accessQueue || []).concat([r]).slice(-20);
      });
    });
  }
  /* 📝 이번 방문 1회 기록 — 같은 이름으로는 한 세션에 한 번만 남긴다(중복 도배 방지).
     · 첫 입장(이름 정하기) · 재방문 부팅 · 게스트룸/개인실 입장에서 모두 이 함수를 부른다. */
    var VISIT_KEY;
  function visitLogged(name) {
    try {
      var o = JSON.parse(sessionStorage.getItem(VISIT_KEY) || 'null');
      return !!(o && String(o.name) === String(name));
    } catch (e) { return false; }
  }
  function logVisit(where) {
    var nm = String((typeof LIVE !== 'undefined' && LIVE.myName) || MY_NAME || '').slice(0, 14) || '게스트';
    if (visitLogged(nm)) return false;
    try { sessionStorage.setItem(VISIT_KEY, JSON.stringify({ name: nm, at: new Date().toISOString(), where: where || '' })); } catch (e) {}
    var tier = '외부 손님';
    try { tier = nameTier(nm, shopPnl()); } catch (e) {}
    logAccess(nm, tier);
    return true;
  }
  /* ── 🔐 관리자 접속자 패널 ──────────────────────────────────────────────
     · 사람별 요약: 이름(별칭) · 기기 · 접속 횟수 · 최근 접속 · 회사 · 총자산 · 최근 한마디
     · 아래에 최근 접속 기록 — 화면에는 최신 10건(#30356), 조회는 200건까지(연속 새로고침으로 남이 밀려나지 않게)
     · 관리자 메모(별칭)는 이 브라우저(localStorage)에 남겨 다음에도 바로 알아본다. */
    var ALIAS_KEY;
  function aliasMap() {
    try { var o = JSON.parse(localStorage.getItem(ALIAS_KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
  }
  function aliasOf(nm) { return String(aliasMap()[String(nm)] || ''); }
  function setAlias(nm, v, input) {
    if (!hqAcceptPlayerText(v, input)) return;
    var m = aliasMap();
    var t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 16);
    if (t) m[String(nm)] = t; else delete m[String(nm)];
    try { localStorage.setItem(ALIAS_KEY, JSON.stringify(m)); } catch (e) {}
  }
  function alParse(r) {
    var t = String((r && r.text) || ''), out = { at: '', tier: '', dev: '', cls: '', size: '' };
    t.split(' · ').forEach(function (p) {
      if (/^입장 /.test(p)) out.at = p.replace(/^입장 /, '');
      else if (/^직급 /.test(p)) out.tier = p.slice(3);
      else if (/^기기 /.test(p)) out.dev = p.slice(3);
      else if (p === '모바일' || p === 'PC') out.cls = p;
      else if (/^\d+×\d+$/.test(p)) out.size = p;
      else if (/^(모바일|PC)/.test(p) && !out.cls) { out.cls = p.slice(0, 2); out.size = out.size || p.slice(3).trim(); }
    });
    return out;
  }
  function alEsc(v) { return String(v == null ? '' : v).replace(/[<>&"]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]; }); }
  /* ── 🟢 실시간 접속 중 (최대 10명) ────────────────────────────────────────
     · 2026-11-30 회장님 정정(#30368 "최근이 아니고 실시간 접속중 10건만 관리")
       과거 이력(access_log 나열)은 화면에서 뺀다 — 입장 기록 자체는 서버(hq_messages)에 계속 쌓인다.
     · 보여 주는 사람 = 지금 실시간 채널(presence)에 붙어 있는 나 + 다른 접속자, 최대 10명. */
  function liveNowList() {
    var out = [], seen = {};
    var me = String(LIVE.myName || MY_NAME || '게스트').slice(0, 14);
    var dt = deviceTag();
    var role = '사원';
    try { role = (typeof hqRoleNow === 'function') ? hqRoleNow() : myRoleLabel(); } catch (e) {}
    /* 🔐 회장(개발자)·자동검수 브라우저는 실시간 접속 목록에서도 뺐다 */
    var selfHidden = visitorHidden(me, dt.dev);
    try { if (typeof navigator !== 'undefined' && navigator.webdriver) selfHidden = true; } catch (e) {}
    if (!selfHidden) {
      out.push({ key: LIVE.myKey || 'me', name: me, role: role,
        dev: dt.dev, cls: dt.cls, at: LIVE.joinedAt || 0, me: true });
    }
    seen['n:' + me] = 1;
    var peers = LIVE.peers || {};
    Object.keys(peers).forEach(function (k) {
      var p = peers[k];
      if (!p) return;
      var nm = String(p.name || '게스트').slice(0, 14);
      if (seen['n:' + nm] || isMeName(nm)) return;
      seen['n:' + nm] = 1;
      if (visitorHiddenMeta(p)) return;
      out.push({ key: k, name: nm, role: p.role || '외부 손님',
        dev: p.dev || '', cls: p.cls || '', at: p.at || 0 });
    });
    return out.slice(0, 10);
  }
  function accessSince(at) {
    if (!at) return '접속 중';
    var m = Math.floor((Date.now() - at) / 60000);
    if (!isFinite(m) || m < 0) return '접속 중';
    if (m < 1) return '방금 입장';
    if (m < 60) return m + '분째 접속 중';
    var hh = Math.floor(m / 60);
    return (hh < 24 ? hh + '시간째 접속 중' : Math.floor(hh / 24) + '일째 접속 중');
  }
  function paintAccessLog(force) {
    var els = document.querySelectorAll('[data-access-log]');
    if (!els.length) return;
    var on = shopIsAdmin();
    Array.prototype.forEach.call(els, function (el) { el.hidden = !on; });
    if (!on) return;
    if (!force && Date.now() - (LIVE.accessAt || 0) < 15000) return;
    LIVE.accessAt = Date.now();
    var fill = function (sel, html) {
      Array.prototype.forEach.call(document.querySelectorAll(sel), function (el) { el.innerHTML = html; el.setAttribute('data-filled', '1'); });
    };
    /* ① 🟢 실시간 접속 중 — 실시간 채널(presence)에 붙어 있는 사람만, 최대 10명 */
    var liveq = (LIVE.state === 'live' && LIVE.client);
    if (!liveq) {
      fill('[data-al-live]', '<li class="empty">현재 접속 중인 게스트가 없습니다</li>');
      fill('[data-al-live-note]', '실시간 연결 전이라 지금 접속 중인 사람은 확인할 수 없습니다 · 입장 기록은 서버에 따로 남습니다.');
    } else {
      var live = liveNowList();
      fill('[data-al-live]', live.length ? live.map(function (p) {
        var al = aliasOf(p.name);
        return '<li class="al-lv' + (p.me ? ' me' : '') + '">'
          + '<b>' + alEsc(p.name) + (p.me ? ' <i class="al-me">나</i>' : '') + '</b>'
          + (al ? '<em class="al-alias">' + alEsc(al) + '</em>' : '')
          + '<span class="al-lv-r">' + alEsc(p.role || '—') + '</span>'
          + '<span class="al-lv-d">' + alEsc(p.dev || '기기?') + (p.cls ? ' · ' + alEsc(p.cls) : '') + '</span>'
          + '<u>' + alEsc(accessSince(p.at)) + '</u></li>';
      }).join('') : '<li class="empty">현재 접속 중인 게스트가 없습니다</li>');
      fill('[data-al-live-note]', '🟢 실시간 채널에 붙어 있는 사람만 보입니다(최대 10명, 회장·자동검수 제외) · 입장 기록은 서버(hq_messages)에 따로 남습니다.');
    }
    /* ② 🕒 최근 접속 기록 — 실시간 연결이 ‘로컬’이어도 서버에서 직접 읽어 최신 200건 */
    var pLog;
    if (liveq) {
      pLog = LIVE.client.from('hq_messages').select('id,sender,role,text,created_at')
        .eq('role', 'access_log').in('room', [ACCESS_ROOM, LIVE_ROOM])
        .order('created_at', { ascending: false }).limit(200)
        .then(function (r) { return (r && !r.error && r.data) || null; }, function () { return null; });
    } else {
      pLog = hqRestGet('/rest/v1/hq_messages?select=id,sender,role,text,created_at&role=eq.access_log&order=created_at.desc&limit=200');
    }
    pLog.then(function (rows) {
      if (rows == null) {
        fill('[data-al-list]', '<li class="empty">접속 기록을 불러오지 못했습니다 — 🔄 새로고침으로 다시 시도하세요.</li>');
        try { paintAdmWallets(); } catch (e) {}
        return;
      }
      /* 🔐 회장(개발자)·자동검수(Linux·HeadlessChrome·webdriver) 행은 최근 기록에서도 뺀다 */
      var real = rows.filter(function (r) {
        var a = alParse(r);
        return !visitorHidden(String(r.sender || ''), a.dev);
      });
      fill('[data-al-list]', real.length ? real.map(function (r) {
        var a = alParse(r);
        return '<li><b>' + alEsc(String(r.sender || '게스트')) + '</b>'
          + '<span>' + alEsc((a.dev || '기기?') + ' · ' + (a.cls || '') + ' · ' + (a.at || '')) + '</span></li>';
      }).join('') : '<li class="empty">아직 기록된 게스트 접속이 없습니다.</li>');
      try { paintAdmWallets(); } catch (e) {}
    }).catch(function () {
      fill('[data-al-list]', '<li class="empty">접속 기록을 불러오지 못했습니다.</li>');
    });
  }
  /* 🏦 hq_wallets 전체 참가자 — 회사·총자산·최근 갱신 (빠짐없이) */
  function paintAdmWallets() {
    var host = document.querySelector('[data-adm-wallet-list]');
    if (!host) return;
    var rows = (LB.allRows || LB.rows || []).slice();
    rows.sort(function (a, b) { return rowNet(b) - rowNet(a); });
    if (!rows.length) { host.innerHTML = '<p class="adm-note">아직 등록된 참가자가 없습니다.</p>'; return; }
    host.innerHTML = '<div class="aw-h"><span>참가자 <b>' + rows.length + '명</b></span><span>총순자산 순</span></div>'
      + '<ul class="aw-list">' + rows.map(function (r) {
        var nm = String(r.name || '—');
        var upd = String(r.updated_at || '').replace('T', ' ').slice(0, 16);
        return '<li><b>' + alEsc(hqDisplayPersonName(nm)) + (isChairRow(r) ? ' 🏛️' : '') + '</b>'
          + '<i>' + alEsc(String(r.company || '미창업')) + '</i>'
          + '<span>' + hqGold(rowNet(r)) + '</span>'
          + '<em>' + alEsc(upd || '—') + '</em></li>';
      }).join('') + '</ul>';
  }
  
  /* 🔄 새로고침 — 접속 중 목록(presence)과 최근 접속 기록(서버)을 다시 읽는다 */
  
  /* 🔐 게스트룸·개인실에 들어와도 접속 기록을 남긴다(#30344) — 세션당 같은 이름 1건 */
  

  /* 다른 접속자의 새 발언 */
  function liveInsert(row) {
    if (!row || row.text == null) return;
    if (row.role === 'access_log' || row.role === 'battle') return;   // 🔐 접속 로그·⚔️ 배틀 정산은 대화·말풍선에 그리지 않는다
    /* 🏛️ 2026-12-01 — 타사 회의실 방문 질문(visit_ping)·대표 답장(visit_reply)은
       채팅이 아니라 방문 창·대표 답장 데스크에서 다룬다(hq_visit_room.js). */
    if (row.role === 'visit_ping' || row.role === 'visit_reply') {
      try { if (typeof hqVisitLiveRow === 'function') hqVisitLiveRow(row); } catch (e) {}
      return;
    }
    if (row.room && row.room !== LIVE_ROOM) return;
    if (row.created_at && !afterFloor(row.created_at)) return;   // 초기화 이전 발언은 새로 그리지 않는다
    if (row.id != null) {
      if (LIVE.seen[row.id]) return;
      LIVE.seen[row.id] = 1;
    }
    if (row.sender === LIVE.myName || isMeName(row.sender)) return;             // 내 낙관적 반영분과 중복 방지
    var m = liveRowMsg(row);
    if (!m.x || liveDuplicate(m)) return;
    extra.push(m);
    render();
  }

  /* ── Presence: 접속자 → 인원 수 + 상석 좌우 빈 의자 4석 ───────────── */
  function livePresence() {
    var ch = LIVE.ch;
    if (!ch) return;
    var st = {};
    try { st = ch.presenceState() || {}; } catch (e) { st = {}; }
    var next = {}, seen = {};
    Object.keys(st).forEach(function (pk) {
      if (pk === LIVE.myKey) return;
      var metas = st[pk] || [];
      var meta = metas[metas.length - 1] || {};
      var name = String(meta.name || '게스트').slice(0, 14) || '게스트';
      if (isMeName(name) || name === LIVE.myName) return;                 // 내 다른 탭은 한 사람으로
      /* 🔐 회장·자동검수 브라우저는 접속자 목록·좌석·인원 수에서 제외 (2026-12-01) */
      if (visitorHidden(name, meta.dev)) return;
      if (meta.hd) return;
      var key = 'n:' + name;
      if (seen[key]) return;
      seen[key] = 1;
      next[key] = { key: key, name: name, role: meta.role || '외부 손님', look: meta.look,
        dev: String(meta.dev || ''), cls: String(meta.cls || ''), at: Number(meta.at) || 0 };
    });
    LIVE.peers = next;
    Object.keys(next).forEach(function (k) { if (!LIVE.seats[k]) liveSeat(next[k]); });
    Object.keys(LIVE.seats).forEach(function (k) { if (!next[k]) liveUnseat(k); });
    liveBadge(LIVE.state === 'live' ? 'live' : LIVE.state, '', Object.keys(next).length);
    updateCrew();
    render();
    try { paintAccessLog(true); } catch (e) {}   /* 관리자 창의 🟢 실시간 접속 중 목록 즉시 갱신 */
  }

  function liveSeat(p) {
    var key = livePerson(p.name, p.role, p.look);
    if (key === 'me') return;
    LIVE.seats[key] = 1;
    var g = PEOPLE[key];
    if (seatOf(key)) return;                            // 이미 자리 있음
    g.live = true;                                      // 🟢 지금 실시간 접속 중인 게스트
    guests.push(g);
    addGuestRow(g);
    addGuestSeat(g);
    var s = seatOf(key);
    if (s) {
      s.seated = true;
      setTimeout(function () { swapFigure(s); if (mode === '3d') render3D(); }, 90);
    }
    extra.push({ type: 'sys', a: 'sys', t: nowLabel(), tag: 'general',
                 x: '⚡ ' + g.name + ' 님이 실시간 접속했습니다' });
    updateCrew();
    render();
  }

  function liveUnseat(key) {
    delete LIVE.seats[key];
    var p = PEOPLE[key];
    var el = seatEls[key];
    if (el && el.parentNode) el.parentNode.removeChild(el);
    delete seatEls[key];
    var a = planeEl.querySelector('[data-ha="' + key + '"]');
    if (a && a.parentNode) a.parentNode.removeChild(a);
    var h = holoEl(key);
    if (h && h.parentNode) h.parentNode.removeChild(h);
    guestSeats = guestSeats.filter(function (s) { return s.k !== key; });
    guests = guests.filter(function (g) { return g.key !== key; });
    var row = document.querySelector('#guestRows [data-author="' + key + '"]');
    if (row && row.parentNode) row.parentNode.removeChild(row);
    Object.keys(lastSig).forEach(function (k) { if (k === key) delete lastSig[k]; });
    planeW = 0;
    if (p) {
      extra.push({ type: 'sys', a: 'sys', t: nowLabel(), tag: 'general',
                   x: '· ' + p.name + ' 님이 나갔습니다' });
      p.seated = false;                                 // 지난 발언은 그대로 남긴다
    }
    updateCrew();
    render();
  }

  /* ── 전송: hq_messages insert + @초코/? 질문 1차 접수 안내 ─────────── */
  /* 한 줄을 hq_messages 에 남긴다. role: 회장 역할 | 'question' | 'decision' | 'staff'
     sender 를 비우면 내 이름으로 저장된다(AI 임직원 답변은 그 직원 이름으로 저장). */
  function liveInsertRow(text, role, sender, img) {
    if (LIVE.state !== 'live' || !LIVE.client) return;
    /* 🛡️ 부적절한 글은 어떤 경로로 들어와도 서버에 쓰지 않는다 */
    if (hqBadWordCheck(String(text == null ? '' : text)).blocked) return;
    /* 🔐 접속 로그·⚔️ 배틀 정산은 회의실 채팅과 다른 방(전용 채널)에 쓴다 */
    var row = {
      room: (role === 'battle' || role === 'access_log') ? ACCESS_ROOM : LIVE_ROOM,
      sender: String(sender || LIVE.myName).slice(0, 14),
      role: role || (typeof hqRoleNow === 'function' ? hqRoleNow() : LIVE.myRole),
      text: String(text).slice(0, 2000)
    };
    if (img) row.img = String(img);        /* 경량 JPEG dataURL — 대화창에는 안 그리고 스크린·수거용 */
    LIVE.pending++;
    try {
      LIVE.client.from('hq_messages').insert(row).then(function (res) {
        LIVE.pending = Math.max(0, LIVE.pending - 1);
        if (res && res.error) {
          LIVE.state = 'local';
          liveBadge('local', '발언 저장 실패 — 이 화면에만 남았습니다');
        }
      }).catch(function () {
        LIVE.pending = Math.max(0, LIVE.pending - 1);
        LIVE.state = 'local';
        liveBadge('local', '네트워크 오류 — 이 화면에만 남았습니다');
      });
    } catch (e) { LIVE.pending = 0; }
  }

  function liveEmit(text, tag) {
    if (LIVE.state !== 'live' || !LIVE.client) return;
    var isQ = liveAsk(text);
    liveInsertRow(text, isQ ? 'question' : ((typeof hqRoleNow === 'function') ? hqRoleNow() : LIVE.myRole));
    /* 이제 hq-ai(실시간 Gemini)가 바로 답하므로, 예전 '접수했습니다' 1차 안내는 띄우지 않는다 */
  }

  function liveAck(text) {
    var resub = /재상정/.test(text);
    extra.push({
      a: 'choko', t: nowLabel(), tag: 'general', kind: 'question',
      x: resub
        ? '재상정 접수했습니다 — 회장님 코멘트 그대로 반영해서 수정안을 안건으로 다시 올리겠습니다. 25%·50%·75%·100%로 보고드릴게요.'
        : '접수했습니다 — 「' + oneLine(text, 42) + '」 질문은 회의록 질문 칸에 올려뒀어요. 회장님 결재가 필요하면 바로 보고드릴게요.'
    });
    render();
  }

  /* 기존 send() 를 감싸 실시간 전송을 얹는다(로컬 체험은 그대로) */
    var _sendLocal;
  

  /* 🧪 QA 훅 — ?guard=1 로 열었을 때만 노출(일반 화면에는 영향 없음) */
  

  /* 🛡️ 욕설·비방·부적절한 표현 — 화면에도 DB에도 남기지 않고 여기서 막는다.
     막은 자리에는 초코가 초코퀀트 리그 게임 방법을 안내하는 카드를 띄운다. */
    var _sendChecked;
  

  /* 게스트 라운지로 '내 이름'을 넣고 들어오면 그 이름·역할로 접속 표시 */
  

  function liveBoot() {
    if (LIVE.booted) return;
    LIVE.booted = true;
    LIVE.myKey = liveKey();
    liveBadge('idle');
    liveLoadCdn(function (ok) {
      if (!ok) {
        liveFail('실시간 라이브러리(CDN)를 불러오지 못했습니다');
        try { liveHistory(); } catch (e) {}   /* 🛠️ CDN 이 없어도 서버 기록은 REST 로 읽어 온다 */
        return;
      }
      try {
        LIVE.client = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
      } catch (e) { liveFail('실시간 클라이언트 생성 실패'); return; }
      liveHistory();
    });
  }


  /* ══ 🗑️ 초기화 — 회의록·채팅을 첫 화면(제1회 회의 시작)으로 되돌린다 ══════
     · 이 브라우저의 결재·안건(localStorage)과 채팅 화면을 비우고 시드만 남긴다.
     · Supabase hq_messages 삭제도 시도한다. 공개(anon/publishable) 키에는 DELETE
       권한이 없어 실패하면(HTTP 401 · code 42501) 서버 행은 그대로 두고, 이 화면에서는
       초기화 시각 이후에 쌓인 발언만 보이도록 기준시각을 남긴다(정직하게 안내).
     · 서버 행까지 지우려면 관리자(service_role) 키 또는 대시보드 SQL 이 필요하다:
         delete from public.hq_messages;
     ⚠ sb_secret_ 키는 페이지에 절대 넣지 않는다. */
    var LIVE_FLOOR_BUILD;   // 빌드 시점 — 이전 QA·테스트 발언은 화면에서 숨긴다
    var RESET_LS;

  function liveFloor() {
    var f = LIVE_FLOOR_BUILD;
    try {
      var r = localStorage.getItem(RESET_LS);
      if (r && Date.parse(r) > Date.parse(f)) f = r;
    } catch (e) {}
    return f;
  }
  function afterFloor(iso) {
    var t = Date.parse(iso), f = Date.parse(liveFloor());
    if (!t || !f) return true;
    return t >= f;
  }

    var toastEl, toastTimer;
  function hqToast(msg, kind) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.className = 'toast on' + (kind ? ' ' + kind : '');
    toastEl.textContent = msg;
    clearTimeout(toastTimer);
    var ms = (window.innerWidth <= 760) ? 3200 : 4800;
    toastTimer = setTimeout(function () {
      toastEl.className = 'toast' + (kind ? ' ' + kind : '');
    }, ms);
  }

  function resetRoom(allowServer) {
    var go = true;
    try {
      go = window.confirm(allowServer
        ? '현재 대회의실의 공유 채팅·회의 기록을 삭제할까요?\n\n'
          + '서버 삭제를 시도하고, 이 기기의 결재·안건 상태도 초기화합니다.\n'
          + '순위·지갑·내 회의실 기록은 건드리지 않습니다.\n\n되돌릴 수 없습니다.'
        : '이 기기의 대회의실 화면만 초기화할까요?\n\n'
          + '이전 발언을 숨기고 이 기기의 결재·안건 상태를 초기화합니다. 서버 기록은 지우지 않습니다.');
    } catch (e) { go = false; }
    if (!go) return;

    /* ① 이 브라우저 기록 — 결재·안건 상태 */
    DECISIONS = {};
    try { localStorage.removeItem(DEC_KEY_LS); } catch (e) {}
    /* ② 초기화 기준시각 — 이 화면에서는 지금부터 쌓이는 발언만 보인다 */
    try { localStorage.setItem(RESET_LS, new Date().toISOString()); } catch (e) {}

    /* ③ 화면 상태 → 첫 화면 */
    MSGS = seedMsgs();
    extra.length = 0;
    typing.length = 0;
    LIVE.seen = {};
    filterTag = 'all'; filterAuthor = null;
    setTagFilter('all'); syncAuthors();
    if (minm.classList.contains('open')) closeMinutes();
    var pin = document.getElementById('pinned');
    if (pin) {
      var pt = pin.querySelector('.ptxt');
      if (pt) pt.textContent = '대회의실 · 회의록 보기';
    }
    render();
    renderMinutes(true);
    try { chat.scrollTop = 0; } catch (e) {}
    updateCounts();
    extra.push({ type: 'sys', a: 'sys', t: nowLabel(), tag: 'general',
                 x: '🗑️ 초기화 — 회의록·채팅을 첫 화면으로 되돌렸습니다.' });
    render();
    updateCounts();

    /* ④ 서버 기록 삭제 시도 — 회장님 PIN을 통과한 관리자만(일반 게스트는 화면만) */
    if (!allowServer) {
      hqToast('내 화면을 초기화했습니다 · 서버 기록은 그대로입니다(회장님 PIN 초기화 전용)', 'warn');
      return;
    }
    if (!LIVE.client || LIVE.state !== 'live') {
      hqToast('화면 기록을 초기화했습니다 · 실시간 서버 미연결(로컬 모드)이라 서버 기록은 그대로입니다', 'warn');
      return;
    }
    LIVE.client.from('hq_messages').delete().eq('room', LIVE_ROOM).select('id').then(function (res) {
      if (!res || res.error || !Array.isArray(res.data) || !res.data.length) {
        hqToast('내 화면 초기화 완료 · 서버에서 삭제된 기록은 확인되지 않았습니다', 'warn');
      } else {
        hqToast('현재 대회의실의 서버 기록 삭제를 확인했습니다', 'ok');
      }
    }).catch(function () {
      hqToast('화면 초기화 완료 · 서버 삭제는 네트워크 오류로 실패했습니다', 'warn');
    });
  }

  /* ── 🔒 서버 초기화 PIN — 회장님만 서버(hq_messages)까지 지울 수 있다 ────
     · 기본 PIN 은 코드에만 있고 화면에는 어떤 힌트도 노출하지 않는다.
     · 일반 게스트는 PIN 창이 뜨지 않고 자기 화면만 비운다. */
  /* 🛠️ P0-4 (2026-11-30) — 소스에 평문 PIN 을 남기지 않는다. FNV-1a 해시로만 보관·비교.
     · 5회 틀리면 60초 잠금 — 무차별 대입을 막고, 화면에는 어떤 힌트도 노출하지 않는다. */
    var PIN_HASH_DEFAULT;        /* 기본 PIN 의 해시 — 숫자 자체는 코드에 없다 */
    var PIN_KEY;
    var PIN_OLD_KEY;        /* 옛 평문 키 — 있으면 해시로 옮기고 지운다 */
    var PIN_TRY_MAX, PIN_LOCK_MS;
    var PIN_TRY;
  function pinHash(p) {
    var s = 'ckq-adm-v1|' + String(p == null ? '' : p).replace(/\s+/g, ''), h = 0x811c9dc5;
    /* Math.imul — 일반 곱셈은 2^53 을 넘어 정밀도를 잃는다(해시가 플랫폼마다 달라짐) */
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function adminPinHash() {
    var h = '';
    try { h = localStorage.getItem(PIN_KEY) || ''; } catch (e) { h = ''; }
    if (h) return h;
    /* 옛 버전의 평문 PIN 이 남아 있으면 해시로 옮기고 평문은 지운다 */
    try {
      var old = localStorage.getItem(PIN_OLD_KEY) || '';
      if (old) { localStorage.setItem(PIN_KEY, pinHash(old)); localStorage.removeItem(PIN_OLD_KEY); return pinHash(old); }
    } catch (e) {}
    return PIN_HASH_DEFAULT;
  }
  function adminPinSet(p) { try { localStorage.setItem(PIN_KEY, pinHash(p)); localStorage.removeItem(PIN_OLD_KEY); } catch (e) {} }
  function adminPinCheck(p) { return pinHash(p) === adminPinHash(); }
  function pinLockLeft() {
    var ms = PIN_TRY.until - Date.now();
    return ms > 0 ? Math.ceil(ms / 1000) : 0;
  }
    var pinCb;
  function openPinModal(cb, title, okLabel) {
    var m = document.getElementById('pinModal');
    if (!m) { if (cb) cb(); return; }
    pinCb = cb;
    var tt = document.getElementById('pinTitle');
    if (tt) tt.textContent = title || '서버 초기화';
    /* 🛠️ P0-4 — 관리자 창을 열 때는 '서버 기록까지 삭제' 경고를 띄우지 않는다(오노출 제거).
       초기화 목적으로 열었을 때만 삭제 경고를 보여 준다. */
    var ps = document.querySelector('[data-pin-sub]');
    if (ps) {
      var reset = /초기화|삭제/.test(String(title || '') + ' ' + String(okLabel || ''));
      ps.innerHTML = reset
        ? '회장님 PIN 4자리를 입력하면 <b>현재 대회의실의 서버 기록 삭제</b>를 시도합니다. 삭제된 기록은 되돌릴 수 없습니다.'
        : '회장님 PIN 4자리를 입력해 주세요. 통과하면 이 브라우저에서 관리자 패널이 열립니다.';
    }
    /* 👑 관리자 창을 열 때는 '🔓 관리자 창 열기', 🗑️ 초기화로 열 때만 '🗑️ 초기화 실행' */
    var ok = document.getElementById('pinGo');
    if (ok) ok.textContent = okLabel || '🔓 관리자 창 열기';
    var inp = document.getElementById('pinIn'), err = document.getElementById('pinErr');
    if (inp) inp.value = '';
    if (err) err.textContent = '';
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    setTimeout(function () { if (inp) inp.focus(); }, 60);
  }
  /* 🔐 2026-11-30 — 이 IIFE 밖(게스트룸 [data-adm-auth] 핸들러)에서 typeof 로 찾기 때문에
     전역에 노출하지 않으면 '🔐 관리자 인증' 버튼이 아무 반응이 없었다. */
  
  
  /* 🗑️ 초기화는 PIN 창을 거친다 — 이때만 확인 버튼이 '🗑️ 초기화 실행' */
  function askReset(allowServer, title) {
    openPinModal(function () { resetRoom(allowServer); },
      title || '서버 초기화', '🗑️ 초기화 실행');
  }
  function closePinModal() {
    var m = document.getElementById('pinModal');
    pinCb = null;
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  function pinSubmit() {
    var inp = document.getElementById('pinIn'), err = document.getElementById('pinErr');
    var wait = pinLockLeft();
    if (wait > 0) { if (err) err.textContent = 'PIN 시도가 너무 많았습니다 — ' + wait + '초 뒤 다시 시도해 주세요'; return; }
    var v = String((inp && inp.value) || '').replace(/\s+/g, '');
    if (!v) { if (err) err.textContent = 'PIN을 입력해 주세요'; return; }
    if (!adminPinCheck(v)) {
      PIN_TRY.n++;
      if (PIN_TRY.n >= PIN_TRY_MAX) { PIN_TRY.n = 0; PIN_TRY.until = Date.now() + PIN_LOCK_MS; }
      var left = pinLockLeft();
      if (err) err.textContent = left > 0
        ? 'PIN을 ' + PIN_TRY_MAX + '번 틀렸습니다 — ' + left + '초 뒤 다시 시도해 주세요'
        : 'PIN이 맞지 않습니다 — 다시 확인해 주세요 (' + (PIN_TRY_MAX - PIN_TRY.n) + '번 남음)';
      if (inp) { inp.value = ''; inp.focus(); }
      return;
    }
    PIN_TRY = { n: 0, until: 0 };
    var cb = pinCb;
    setAdminVerified();                 /* PIN 통과 = 이 브라우저에서 관리자 모드 허용 */
    /* 👑 2026-12-01 회장님 확정(#32845·#32883) — PIN 통과 = 이 기기를 회장 기기로 저장하고
       '박지훈 회장'으로 전환한다(로고 2연속 클릭 → PIN 7301 한 번이면 끝).
       hq_wallets 회장 행 제외 규칙은 그대로라 서버 순위에는 올라가지 않는다. */
    try { if (typeof devChairApply === 'function') devChairApply(); } catch (e) {}
    /* ⚠️ PIN 통과만으로 이름을 '박지훈'으로 바꾸지 않는다.
       (2026-11-30 QA에서 PIN 통과가 곧바로 이름을 회장으로 덮어써 서버의 회장 행을 지운 사고가 있었다)
       회장 본인은 ① 이 브라우저가 회장 지갑으로 판별되면 자동으로 '박지훈'이고,
       ② 아니라면 ✏️ 이름 변경에서 직접 '박지훈'으로 적으면 된다(이 세션은 PIN 인증을 통과해 허용됨). */
    try { paintShop(); } catch (e) {}
    closePinModal();
    if (cb) cb();
  }

  /* ── 🔑 관리자 PIN 변경 — 관리자 모드 ON 일 때 관리자 패널 안 버튼으로 연다 ────
     · 기본 PIN 외에 원하는 숫자 4자리로 바꾸고 localStorage('ckq-admin-pin')에 저장한다.
     · 현재 PIN을 한 번 더 확인하고, 새 PIN은 두 번 입력해 오타를 막는다. */
  function openPinChange() {
    var m = document.getElementById('pinChg');
    if (!m) return;
    if (!adminMode()) { hqToast('👑 관리자 모드 ON에서만 PIN을 바꿀 수 있습니다', 'warn'); return; }
    ['pinOld', 'pinNew', 'pinNew2'].forEach(function (id) { var e = document.getElementById(id); if (e) e.value = ''; });
    var err = document.getElementById('pinChgErr');
    if (err) err.textContent = '';
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    setTimeout(function () { var e = document.getElementById('pinOld'); if (e) e.focus(); }, 60);
  }
  function closePinChange() {
    var m = document.getElementById('pinChg');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  function pinChangeSubmit() {
    var v = function (id) { var e = document.getElementById(id); return String((e && e.value) || '').replace(/\s+/g, ''); };
    var err = document.getElementById('pinChgErr');
    var setErr = function (t) { if (err) err.textContent = t; };
    var o = v('pinOld'), n = v('pinNew'), n2 = v('pinNew2');
    if (!o) { setErr('현재 PIN을 입력해 주세요'); return; }
    if (!adminPinCheck(o)) { setErr('현재 PIN이 맞지 않습니다 — 다시 확인해 주세요'); return; }
    if (!/^[0-9]{4}$/.test(n)) { setErr('새 PIN은 숫자 4자리로 정해 주세요'); return; }
    if (n !== n2) { setErr('새 PIN 확인이 일치하지 않습니다'); return; }
    if (n === o) { setErr('지금 쓰는 PIN과 같습니다 — 다른 번호로 정해 주세요'); return; }
    adminPinSet(n);
    setAdminVerified();
    closePinChange();
    hqToast('🔑 관리자 PIN을 바꿨습니다 — 다음부터 바뀐 4자리로 인증하세요', 'ok');
  }
  
  
  /* PIN·모닝 모달은 스크립트 블록 뒤 HTML 에 있으므로 위임(delegation)으로 연결한다 */
  
  

  

  /* 상점 지갑 초기화 — 첫 입장 10,000 G 1회 지급(이미 받았으면 유지) */
  /* '지금 발언' 바를 회의실 사진(.scene) 바깥, 입력창 바로 위로 옮긴다 —
     사진 속 명패를 절대 가리지 않게(회장님 지시). */
  

  

  /* 🏛️ 대회의실 테마 — 서버에 남은 마지막 테마를 읽어 모든 접속자가 같은 방을 본다 */
  
  /* 🗣️ 입력창 안내 문구(호칭) + 🎫 게스트 환영 인사(세션당 1회) */
  
  
  

  /* ☀️ 출근 정산(미창업 직급 일급 + AI 팀원 손익) → 모닝 리포트 1회 · ⚔️ 배틀 정산 */
  


  /* 📱 입력창 placeholder — 모바일은 한 줄로 짧게(2줄 잘림 방지) */
  




/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  STAFF = ['choko', 'advisor', 'designer', 'qa', 'dev', 'ops', 'alba1', 'alba2', 'alba3'];
  PROP_RE = /건의|권고|제안|부탁|해주세요|주세요|올립시다|닫읍시다|합시다|추천합니다|추천드|추천하는|해야 합니다|정리해야|필요합니다|필요가 있|낫습니다|권합니다|순위는|바꾸시죠|교체하면/;
  DONE_RE = /반영했습니다|반영 완료|반영하겠|배포|푸시|커밋|마감|확정!|끝났|통과|맞췄|통일했|합쳤|복구했|줄여서|나왔습니다|올렸습니다|완료했습니다|완료!/;
  ASK_RE = /궁금|물어|질문|될까요|맞나요|인가요|나요\?|까요\?|신기|기대/;
  HELLO_RE = /반갑|환영|어서\s?오|오신\s?걸|안녕하세요|좋은\s?하루|처음\s?뵙|만나서\s?반가/;
  KIND_TXT = { report: ['보고', 'rep'], proposal: ['건의', 'pro'], question: ['질문', 'ask'] };
  minm = document.getElementById('minm');
  lastMin = null;
  minutesBtns = [document.getElementById('minutesBtn'), document.getElementById('minutesBtnM'),
                      document.getElementById('agendaBtn'), document.getElementById('agendaBtnM')];
minutesBtns.forEach(function (b) {
    if (!b) return;
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); openMinutes(); });
  });
document.getElementById('minClose').addEventListener('click', closeMinutes);
minm.addEventListener('click', function (e) { if (e.target === minm) closeMinutes(); });
document.getElementById('minCopy').addEventListener('click', function () {
    var B = lastMin || renderMinutes();
    copyText(minutesText(B), this);
  });
document.getElementById('minSave').addEventListener('click', function () {
    var B = lastMin || renderMinutes();
    var md = minutesMarkdown(B);
    try {
      var blob = new Blob(['\ufeff' + md], { type: 'text/markdown;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '초코퀀트-회의록-2026-11-28.md';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      flashBtn(this, '✓ 저장됨');
    } catch (e) { copyText(md, this); }
  });
document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (minm.classList.contains('open')) closeMinutes();
  });
  PLATE_SPOT_THEME = {
    ops:      [20.87, 80.45, -16, 8.0],
    dev:      [30.62, 69.50, -14, 6.7],
    choko:    [37.20, 65.25,  -8, 6.0],
    me:       [53.35, 50.00,   0, 7.9],   /* 회장 상석 — 이름이 유리면 한가운데 오게 텍스트 기준 보정(명패 좌표 52.28 −2.28) */
    advisor:  [65.73, 61.32,  14, 5.9],
    qa:       [71.41, 73.01,  16, 6.3],
    designer: [79.67, 78.10,  18, 7.1]   /* 2026-12-01 — 새 6방 배경 실측: 디자이너 명패 윗변 76.2% · 아랫변 80.1%(중심 78.1%). 글로우도 같은 자리 */
  };
  PLATE_SPOT = {
    /* 회장님 — 상석 정면(황금 황소상 바로 앞 테이블 중앙선) */
    me:       [53.7, 52.4,   0],
    /* 초코 — 연분홍 재킷 앞자리(왼쪽 맨 안쪽) */
    choko:    [41.6, 57.0, -20],
    qa:       [70.9, 70.6,  21],
    ops:      [64.2, 59.2,  23],
    advisor:  [68.9, 62.4,  22],
    designer: [75.2, 79.4,  20],
    dev:      [38.0, 61.6, -23],
    alba3:    [35.6, 66.9, -24],
    alba2:    [28.6, 75.0, -22],
    alba1:    [25.4, 81.4, -22]
  };
  tpK = null;
(function () {
    var hosts = [document.getElementById('plates'), document.getElementById('seats')];
    hosts.forEach(function (host) {
      if (!host) return;
      host.addEventListener('click', function (e) {
        var b = e.target.closest('[data-tp]');
        if (!b) return;
        e.preventDefault(); e.stopPropagation();
        openTPop(b.getAttribute('data-tp'));
      });
    });
    var x = document.getElementById('tpClose');
    if (x) x.addEventListener('click', closeTPop);
    var castBtn = document.getElementById('tpCast');
    if (castBtn) castBtn.addEventListener('click', function () { if (tpK) { var kk = tpK; closeTPop(); castBrief(kk); } });
    var meBtn2 = document.getElementById('tpMe');
    if (meBtn2) meBtn2.addEventListener('click', function () { closeTPop(); openGuestModal('me'); });
    var go = document.getElementById('tpGo');
    if (go) go.addEventListener('click', function () {
      if (!tpK) return;
      filterAuthor = (tpK.indexOf('alba') === 0) ? 'alba' : tpK;
      closeTPop();
      syncAuthors();
      setMode('2d');
    });
  })();
  bsDockEl = document.getElementById('bsDock');
  BS_FEED = [];
  try { bsFeedSeed(); } catch (e) {}
  setTimeout(function () { try { bsFeedSeed(); bsFeedPaint(); } catch (e) {} }, 1500);
if (bsDockEl) bsDockEl.addEventListener('click', function (e) {
    var sb = e.target.closest('[data-bs-side]');
    if (sb) { e.preventDefault(); setSide(true); return; }
    var b = e.target.closest('[data-bs]');
    if (!b) return;
    var k = b.getAttribute('data-bs');
    Array.prototype.forEach.call(bsDockEl.children, function (x) { x.classList.toggle('on', x === b); });
    var all = MSGS.concat(extra), m = null;
    all.forEach(function (x) { if (x && x.a === k && x.x && x.type !== 'sys') m = x; });
    bsShowNow(k, m);
    var el = seatEls[k];
    if (el && mode === '3d') {
      el.classList.add('flash');
      setTimeout(function () { el.classList.remove('flash'); }, 1900);
    }
  });
  pmodal = document.getElementById('pmodal');
  pmScreenEl = document.getElementById('pmScreen');
  SHOTS = [];
  pmIdx = 0;
  AI_BRIEF = null;
  BRIEFS = {};
  pmCanvas = document.getElementById('pmDraw');
  pmToolsEl = document.getElementById('pmTools');
  pmCtx = (pmCanvas && pmCanvas.getContext) ? pmCanvas.getContext('2d') : null;
  pmTool = 'off'; pmColor = '#6CE6FF';
  pmStrokes = {}; pmLiveStroke = null;
  PM_DPR = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
(function () {
    if (!pmCanvas) return;
    function pt(e) {
      var r = pmCanvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    pmCanvas.addEventListener('pointerdown', function (e) {
      if (pmTool === 'off') return;
      e.preventDefault();
      try { pmCanvas.setPointerCapture(e.pointerId); } catch (err) {}
      pmLiveStroke = { tool: pmTool, color: pmColor, pts: [pt(e)] };
      pmRedraw();
    });
    pmCanvas.addEventListener('pointermove', function (e) {
      if (!pmLiveStroke) return;
      e.preventDefault();
      var q = pt(e);
      if (pmLiveStroke.tool === 'pen') pmLiveStroke.pts.push(q);
      else pmLiveStroke.pts[1] = q;
      pmRedraw();
    });
    function endStroke() {
      if (!pmLiveStroke) return;
      var arr = pmStrokes[pmIdx] || (pmStrokes[pmIdx] = []);
      var st = pmLiveStroke;
      pmLiveStroke = null;
      var a = st.pts[0], b = st.pts[st.pts.length - 1];
      var far = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 4;
      if (st.tool === 'pen' ? st.pts.length > 1 : far) arr.push(st);
      pmRedraw();
    }
    pmCanvas.addEventListener('pointerup', endStroke);
    pmCanvas.addEventListener('pointercancel', endStroke);
    pmCanvas.addEventListener('pointerleave', endStroke);
  })();
if (pmToolsEl) {
    pmToolsEl.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      var t = b.getAttribute('data-tool');
      if (t) { pmSetTool(t); return; }
      var c = b.getAttribute('data-color');
      if (c) {
        pmColor = c;
        Array.prototype.forEach.call(pmToolsEl.querySelectorAll('[data-color]'), function (x) {
          x.classList.toggle('on', x === b);
        });
        if (pmTool === 'off') pmSetTool('pen');
        return;
      }
      var act = b.getAttribute('data-act');
      if (act === 'undo') {
        var arr = pmStrokes[pmIdx];
        if (arr && arr.length) arr.pop();
        pmRedraw();
      } else if (act === 'clear') {
        pmStrokes[pmIdx] = [];
        pmLiveStroke = null;
        pmRedraw();
      }
    });
    pmToolsEl.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  }
document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-room-theme]') : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var k = b.getAttribute('data-room-theme');
    if (!k) return;
    if (!adminMode()) { hqToast('👑 회장님(관리자 모드)만 대회의실 테마를 바꿀 수 있습니다', 'warn'); return; }
    if (k === ROOM_THEME) { hqToast('이미 이 테마입니다 — ' + roomTheme(k).nm, 'warn'); return; }
    applyRoomTheme(k, { push: true });
    /* 🏛️ 고른 순간 자동으로 다시 버튼 1개로 접는다 (#34478·#34493·#34498) */
    try { roomThemeCloseDd(); } catch (e2) {}
  });
['screenBtn', 'screenBtnM', 'wallTv', 'wallChip'].forEach(function (id) {
    var b = document.getElementById(id);
    if (!b) return;
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); openScreen(); });
  });
if (pmodal) {
    document.getElementById('pmClose').addEventListener('click', closeScreen);
    document.getElementById('pmPrev').addEventListener('click', function () { pmIdx = Math.max(0, pmIdx - 1); renderScreen(); });
    document.getElementById('pmNext').addEventListener('click', function () {
      pmIdx = Math.min(screenSlides().length - 1, pmIdx + 1); renderScreen();
    });
    pmodal.addEventListener('click', function (e) {
      if (e.target === pmodal || (e.target.classList && e.target.classList.contains('pm-stage'))) closeScreen();
    });
    document.addEventListener('keydown', function (e) {
      if (!pmodal.classList.contains('open')) return;
      if (e.key === 'Escape') closeScreen();
      if (e.key === 'ArrowLeft') { pmIdx = Math.max(0, pmIdx - 1); renderScreen(); }
      if (e.key === 'ArrowRight') { pmIdx = Math.min(screenSlides().length - 1, pmIdx + 1); renderScreen(); }
    });
  }
  attachBtn = document.getElementById('attachBtn');
  filePick = document.getElementById('filePick');
if (attachBtn && filePick) {
    attachBtn.addEventListener('click', function (e) { e.preventDefault(); filePick.click(); });
    filePick.addEventListener('change', function () {
      var f = filePick.files && filePick.files[0];
      filePick.value = '';
      if (!f) return;
      if (!/^image\//.test(f.type)) return;
      var nm = (f.name || '그림').replace(/\.[A-Za-z0-9]+$/, '').slice(0, 40) || '그림';
      shrinkImage(f, 480, function (url, w, h) { shareImage(url, nm, w, h); });
    });
  }
(function pasteImage() {
    var ta = document.getElementById('input');
    if (!ta) return;
    ta.addEventListener('paste', function (e) {
      var dt = e.clipboardData || window.clipboardData;
      if (!dt) return;
      var img = null;
      var list = dt.files ? Array.prototype.slice.call(dt.files) : [];
      for (var i = 0; i < list.length; i++) { if (/^image\//.test(list[i].type)) { img = list[i]; break; } }
      if (!img && dt.items) {
        for (var j = 0; j < dt.items.length; j++) {
          var it = dt.items[j];
          if (it && it.kind === 'file' && /^image\//.test(it.type)) { img = it.getAsFile(); break; }
        }
      }
      if (!img) return;
      e.preventDefault();
      var base = String(img.name || '').replace(/\.[A-Za-z0-9]+$/, '').trim();
      if (!base || /^image$/i.test(base)) {
        var d = new Date();
        base = '붙여넣은 그림 ' + d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2);
      }
      shrinkImage(img, 480, function (url, w, h) { shareImage(url, base.slice(0, 40), w, h); });
    });
  })();
document.addEventListener('click', function (e) {
    var cb = e.target.closest('.cast-btn');
    if (cb) {
      var bub = cb.closest('.bubble');
      var mi = bub ? bub.querySelector('img.msgimg') : null;
      if (mi) { e.preventDefault(); e.stopPropagation(); openScreen(mi.getAttribute('src'), mi.getAttribute('data-cap') || '공유한 그림'); }
      return;
    }
    var im = e.target.closest('img.msgimg');
    if (!im) return;
    openScreen(im.getAttribute('src'), im.getAttribute('data-cap') || '공유한 그림');
  });
  typeNote = document.getElementById('typingNote');
  liveTypers = {};
setInterval(showTypers, 800);
(function () {
    var inp = document.getElementById('input');
    if (!inp) return;
    inp.addEventListener('input', function () {
      if (LIVE.state !== 'live' || !LIVE.ch) return;
      var now = Date.now();
      if (now - (LIVE.lastTyping || 0) < 1500) return;
      LIVE.lastTyping = now;
      try { LIVE.ch.send({ type: 'broadcast', event: 'typing', payload: { name: LIVE.myName } }); } catch (e) {}
    });
  })();
buildSeats();
buildDust();
measureCards();
try {
    var saved = localStorage.getItem('choko-hq-mode');
    if (saved === '2d' || saved === '3d') mode = saved;
  } catch (e) {}
setMode(mode, true);
syncAuthors();
  DEC_KEY_LS = 'ckq-decisions';
  DECISIONS = {};
try { DECISIONS = JSON.parse(localStorage.getItem(DEC_KEY_LS) || '{}') || {}; } catch (e) { DECISIONS = {}; }
  DEC_TXT = {
    approved: '승인됨', rejected: '반려됨', resubmit: '코멘트 반영 재상정 요청', pending: '대기'
  };
  DEC_TAG = { approved: '[승인]', rejected: '[반려]', resubmit: '[재상정]', pending: '[대기]' };
(function () {
    var body = document.getElementById('minBody');
    if (!body) return;
    body.addEventListener('click', function (e) {
      var item = e.target.closest('.min-item');
      var note = item ? item.querySelector('.dec-note') : null;
      var b = e.target.closest('[data-dec]');
      if (b) {
        var k = b.getAttribute('data-k'), label = b.getAttribute('data-l');
        var want = b.getAttribute('data-dec');
        var cur = (DECISIONS[k] || {}).state || 'pending';
        decideAgenda(k, label, cur === want ? 'pending' : want, note ? note.value.trim() : undefined, note);
        return;
      }
      var sv = e.target.closest('[data-save]');
      if (sv) {
        try { if (typeof adminMode === 'function' && !adminMode()) { hqToast('👑 결재 코멘트는 회장님(관리자 모드 ON)만 저장할 수 있습니다', 'warn'); return; } } catch (e2) {}
        var comment = note ? note.value.trim() : '';
        if (!hqAcceptPlayerText(comment, note)) return;
        var k2 = sv.getAttribute('data-save');
        var d2 = DECISIONS[k2] || { state: 'pending' };
        d2.comment = comment;
        d2.at = new Date().toISOString();
        DECISIONS[k2] = d2;
        decSaveLS();
        renderMinutes(true);
        flashBtn(sv, '✓ 저장됨');
        return;
      }
      var rs = e.target.closest('[data-resub]');
      if (rs) {
        try { if (typeof adminMode === 'function' && !adminMode()) { hqToast('👑 재상정 요청은 회장님(관리자 모드 ON)만 할 수 있습니다', 'warn'); return; } } catch (e3) {}
        var l3 = rs.getAttribute('data-l') || '';
        var inp = document.getElementById('input');
        if (inp) {
          inp.value = '@초코 재상정 — ' + l3 + ' : ';
          closeMinutes();
          inp.focus();
          try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (err) {}
          inp.dispatchEvent(new Event('input'));
        }
        return;
      }
    });
    body.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
      var note = e.target.closest('.dec-note');
      if (!note) return;
      e.preventDefault();
      try { if (typeof adminMode === 'function' && !adminMode()) { hqToast('👑 결재 코멘트는 회장님(관리자 모드 ON)만 저장할 수 있습니다', 'warn'); return; } } catch (e4) {}
      var comment = note.value.trim();
      if (!hqAcceptPlayerText(comment, note)) return;
      var k = note.getAttribute('data-k');
      var d = DECISIONS[k] || { state: 'pending' };
      d.comment = comment;
      d.at = new Date().toISOString();
      DECISIONS[k] = d;
      decSaveLS();
      renderMinutes(true);
    });
  })();
  SB_URL = 'https://ysetufmhcimqtpwvewmw.supabase.co';
  SB_KEY = 'sb_publishable_eQ0nKLJQIjJ2ZKNukvex3A_uMWUDADA';
  SB_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
  LIVE_ROOM = (function () {
    try {
      var m = /[?&]room=([A-Za-z0-9_-]{1,24})/.exec(location.search);
      if (m) return m[1];
    } catch (e) {}
    return 'main';
  })();
  LIVE_CH = 'hq-room-' + LIVE_ROOM;
  LIVE = {
    booted: false,
    state: 'idle',            // idle(연결 중) | live | local
    why: '',
    client: null,
    ch: null,
    myKey: '',
    myName: MY_NAME,
    myRole: myRoleLabel(),
    peers: {},                // 'n:이름' -> { key, name, role, look, pid, dev, cls, at } 지금 접속 중인 사람
    joinedAt: Date.now(),     // 내가 이 화면에 붙은 시각 — 🟢 실시간 접속 중 표시용
    seats: {},                // 원격 접속자 좌석 배치 여부
    seen: {},                 // 서버 행 id — 초기 로드/실시간 중복 방지
    pending: 0
  };
  ROOM_THEME_ROOM = 'theme';
  ACCESS_ROOM = '__access_log__';
  VISIT_KEY = 'ckq.access.v1';
  ALIAS_KEY = 'ckq.adm.alias.v1';
document.addEventListener('change', function (e) {
    var inp = e.target.closest('[data-al-alias]');
    if (!inp) return;
    setAlias(inp.getAttribute('data-al-alias'), inp.value, inp);
    LIVE.accessAt = 0;
    try { paintAccessLog(true); } catch (err) {}
    try { hqToast('📝 메모를 저장했습니다', 'ok'); } catch (err) {}
  });
document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-al-refresh]');
    if (!b) return;
    e.preventDefault();
    LIVE.accessAt = 0;
    try { livePresence(); } catch (err) {}
    try { paintAccessLog(true); } catch (err) {}
    try { hqToast('🔄 접속자·접속 기록을 새로고침했습니다', 'ok'); } catch (err) {}
  });
document.addEventListener('click', function (e) {
    var g = e.target.closest('[data-room-open="guest"]');
    if (!g) return;
    try { logVisit('게스트룸'); } catch (err) {}
  });
  _sendLocal = send;
send = function (text) {
    var t = (text || '').trim();
    _sendLocal(text);
    if (!t) return;
    liveEmit(t, detect(t));
  };
try {
    if (/[?&]guard=1/.test(location.search)) {
      window.__guard = {
        check: function (t) { return hqBadWordCheck(t); },
        why: function (t) { return HQ_GUARD.reasonOf(hqBadWordCheck(t)); },
        inject: function (t, who) {
          var row = { id: 900000 + Math.floor(Math.random() * 9999), room: LIVE_ROOM,
                      sender: who || '윤성', role: '게스트', text: String(t),
                      created_at: new Date().toISOString() };
          var m = liveRowMsg(row);
          if (!m || !m.x) return false;
          extra.push(m); render(); return true;
        },
        guide: function () { hqGuardGuide(true); },
        count: function () { return extra.length; },
        last: function () { var m = extra[extra.length - 1]; return m ? { a: m.a, x: m.x, gd: !!m.gd } : null; },
        admin: function (on) { setAdminMode(!!on); },
        del: function (sid) { hqGuardDelete(sid); }
      };
    }
  } catch (e) {}
  _sendChecked = send;
send = function (text) {
    var t = String(text == null ? '' : text).trim();
    if (!t) { _sendChecked(text); return; }
    var gh = hqBadWordCheck(t);
    if (gh.blocked) { hqGuardGuide(false, HQ_GUARD.reasonOf(gh)); return; }
    if (hqSpamKind(t)) { hqSpamGuide(); return; }
    _sendChecked(text);
  };
(function () {
    var lgo = document.getElementById('lgo');
    if (!lgo) return;
    lgo.addEventListener('click', function () {
      var n = (typeof hqNameClean === 'function') ? hqNameClean((document.getElementById('lname').value || ''))
        : (document.getElementById('lname').value || '').trim().slice(0, 5);
      if (n) liveSetMe(n, nameTier(n, (typeof shopPnl === 'function' ? shopPnl() : 0)));
    });
  })();
  LIVE_FLOOR_BUILD = '2026-11-28T14:09:00Z';
  RESET_LS = 'ckq-reset-at';
  toastEl = null; toastTimer = 0;
  PIN_HASH_DEFAULT = 'dd223df8';   /* 2026-12-01 — 회장님 PIN 7301 (평문은 코드에 두지 않는다) */
  PIN_KEY = 'ckq-admin-pin-hash';
  PIN_OLD_KEY = 'ckq-admin-pin';
  PIN_TRY_MAX = 5; PIN_LOCK_MS = 60000;
  PIN_TRY = { n: 0, until: 0 };
  pinCb = null;
try { window.openPinModal = openPinModal; } catch (e) {}
document.addEventListener('click', function (e) {
    var sr = e.target.closest('[data-srv-reset]');
    if (!sr) return;
    e.preventDefault(); e.stopPropagation();
    if (!adminMode()) { hqToast('👑 관리자 모드 ON에서만 서버 초기화가 열립니다', 'warn'); return; }
    askReset(true, '🗑️ 현재 대회의실 기록 삭제');
  });
document.addEventListener('click', function (e) {
    if (e.target.closest('[data-pin-change]')) { e.preventDefault(); e.stopPropagation(); openPinChange(); return; }
    if (e.target.closest('#pinChgX') || e.target.closest('#pinChgCancel')) { e.preventDefault(); closePinChange(); return; }
    if (e.target.closest('#pinChgGo')) { e.preventDefault(); pinChangeSubmit(); return; }
    if (e.target.id === 'pinChg') { closePinChange(); return; }
  });
document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var a = document.activeElement;
    if (!a || !a.id) return;
    if (a.id === 'pinOld' || a.id === 'pinNew' || a.id === 'pinNew2') { e.preventDefault(); pinChangeSubmit(); }
  });
document.addEventListener('click', function (e) {
    if (e.target.closest('#pinGo')) { e.preventDefault(); pinSubmit(); return; }
    if (e.target.closest('#pinClose') || e.target.closest('#pinCancel')) { e.preventDefault(); closePinModal(); return; }
    if (e.target.closest('#mrClose')) { e.preventDefault(); closeMorning(); return; }
    if (e.target.id === 'pinModal') { closePinModal(); return; }
    if (e.target.id === 'morningModal') { closeMorning(); return; }
  });
document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var a = document.activeElement;
    if (a && a.id === 'pinIn') { e.preventDefault(); pinSubmit(); }
  });
['resetBtn', 'resetBtnM', 'minReset'].forEach(function (id) {
    var b = document.getElementById(id);
    if (!b) return;
    b.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      resetRoom(false);  /* 회의록 창은 관리자도 내 화면만. 공유 기록 삭제는 관리창 한 곳에서만. */
    });
  });
(function moveBStage() {
    var bs = document.getElementById('bstage');
    var comp = document.querySelector('.composer');
    var room = document.querySelector('.room');
    if (bs && comp && room && comp.parentNode === room) {
      room.insertBefore(bs, comp);
    }
  })();
(function shopBoot() {
    var first = shopInit();
    try { window.__ckFirst = !!first; } catch (e) {}   /* 🪪 첫 방문 판정 — 이름 배너용 */
    /* 🪪 내 이름 — 'ckq.my.name'(직접 정한 이름)이 지갑 이름보다 우선한다. 첫 방문 게스트가
       '박지훈 회장'으로 고정되지 않도록, 정한 이름을 지갑에도 함께 옮긴다. */
    try {
      /* 🆔 피클 ID 입력·자동인식(?pid=)은 2026-12-01 전부 제거했다 */
      /* 🪪 이름이 없으면 게스트 고유 번호를 붙인다 — '박지훈'(회장) 으로 시작하지 않는다(P0-2). */
      var _sn = ensureGuestName();
      if (_sn) {
        MY_NAME = _sn;
        if (SHOP.name !== _sn) { SHOP.name = _sn; shopSave(); }
        if (typeof LIVE !== 'undefined') LIVE.myName = String(_sn).slice(0, 14);
      } else if (SHOP.name && typeof LIVE !== 'undefined') {
        LIVE.myName = String(SHOP.name).slice(0, 14);
      }
      /* 🔐 접속 로그 — 재방문 부팅에서도 남긴다(#30344). 세션당 같은 이름 1건.
         · 이름을 아직 정하지 않은 첫 방문은 입장하기(이름 정하기)에서 1건만 남긴다. */
      try {
        var _savedNm = '';
        try { _savedNm = localStorage.getItem('ckq.my.name') || ''; } catch (e4) {}
        if (_savedNm) setTimeout(function () { try { logVisit('재방문'); } catch (e) {} }, 600);
      } catch (e) {}
    } catch (e) {}
    /* 저장된 사무실 배경을 새로고침 후에도 그대로 복원(이미지까지) */
    try { applyOffice(SHOP.office || 'default'); } catch (e) {}
    try { syncOfficeScene(); } catch (e) {}
    try { paintAdminMode(); } catch (e) {}
    paintShop();
    lbLoad();
    lbPush(true);
    setInterval(function () { if (!document.hidden) { lbLoad(); lbPush(false); } }, 15000);
    if (first) {
      /* 🪄 B안 — 습관적인 '🎁 첫 입장 기념' 토스트는 입장 창 뒤에 겹치므로,
         이름을 정하기 전에는 띄우지 않고 입장 완료 후 환영 토스트(nameFirstWelcome)로 합친다. */
      var _hasNm = '';
      try { _hasNm = localStorage.getItem('ckq.my.name') || ''; } catch (e) {}
      if (_hasNm) setTimeout(function () {
        hqToast('🎁 첫 입장 기념 — 지갑에 ' + hqGold(HQ_BASE) + ' 지급! 상점에서 의상을 구매해 보세요', 'ok');
      }, 1400);
    }
    ['lname', 'gname'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', function () { try { paintShop(); } catch (e) {} });
    });
  })();
setTimeout(function () { try { roomThemePull(); } catch (e) {} }, 900);
setTimeout(function () { try { paintComposerHint(); } catch (e) {} }, 1200);
setTimeout(function () { try { paintComposerHint(); } catch (e) {} }, 2600);
setTimeout(function () { try { maybeGuestWelcome(); } catch (e) {} }, 3000);
(function crewBoot() {
    try {
      var o = shopLoad();
      if (o) { SHOP.crew = Array.isArray(o.crew) ? o.crew : []; SHOP.crewDay = o.crewDay || ''; }
    } catch (e) {}
    var pay = 0;
    try { pay = rankPaySettle(); } catch (e) {}
    var gain = 0;
    try { if (typeof crewSettle === 'function') gain = crewSettle(); } catch (e) {}
    try { loveTick(); } catch (e) {}
    try { myLevelSettle(); } catch (e) {}
    try { bankSettle(); } catch (e) {}
    var today = quizToday();
    if (!SHOP.morning || SHOP.morning.day !== today) {
      SHOP.morning = { day: today, pay: pay, crewGain: gain, gross: 0, crewPay: 0 };
      if (pay || gain) shopSave();
    }
    var ruined = false;
    try { ruined = bankRuinCheck(); } catch (e) {}
    if (ruined) {
      /* 💀 파산이면 모닝 리포트 대신 파산 선고 → 전액 청산 · 사원 회생 */
      setTimeout(function () { try { bankDeclare('auto'); } catch (e) {} }, 1800);
    } else if (SHOP.morning && SHOP.morning.day === today && SHOP.morningSeen !== today
        && (pay || gain || crewCount() || bankDep() > 0 || bankLoan() > 0)) {
      setTimeout(function () { showMorning(SHOP.morning); }, 2600);
    }
    try { paintBattles(); } catch (e) {}
    setTimeout(function () { try { battleSettle(); } catch (e) {} }, 4200);
    var prevSend = send;
    send = function (text) {
      prevSend(text);
      /* 🪄 C안 — 첫 발언을 하면 내 말풍선이 무대에 복귀한다(그 전까지는 인사 말풍선 1개만) */
      try { if (String(text == null ? '' : text).trim()) { document.body.classList.add('me-spoke'); localStorage.setItem('ckq.spoke', '1'); } } catch (e) {}
      try { crewSpeak(text); } catch (e) {}
    };
  })();
(function () {
    var el = document.getElementById('input');
    if (!el) return;
    var LONG = '회장님, 대회의실에 한마디 남겨보세요 (Enter 전송 · Shift+Enter 줄바꿈)';
    var SHORT = '회장님, 한마디 남겨보세요';
    var sync = function () { el.placeholder = (window.innerWidth <= 900) ? SHORT : LONG; };
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', function () { setTimeout(sync, 220); });
  })();
});
