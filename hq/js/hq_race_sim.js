/* ChoKo QUANT 가상사옥 — hq_race_sim
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   대회 초기화/시작 · 시즌 챔피언 · 임직원 시뮬 · 벽면 전광판 · 리그 결산
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ══ 🏁 대회 초기화 (2026-11-29 2차 안건 ②) ═══════════════════════════════════
     · 서버 순위표(hq_wallets)의 전원 행(게스트·임직원·내 계정 포함)을 지운다.
     · 내 로컬 지갑 $10,000 · 회사·직원·교본·아이템·부서·예금·대출까지 처음 상태로 되돌린다.
     · 두 번 눌러 실행(4초 안에 한 번 더) — 되돌릴 수 없다. */
  /* ══ 🏆 시즌 챔피언 트로피 ═════════════════════════════════════════════════
     · 대회 초기화 순간의 1위에게 '시즌 챔피언' 트로피를 수여한다(달성일 · 최종 총순자산).
     · 내가 1위였다면 SHOP.hall.champs 에 영구 소장하고, 동시에 서버(hq_messages)에
       '[🏆 시즌 우승 · 이름] 날짜 · $자산' 한 줄을 남겨 다른 기기에서도 본인 기록을 되살린다.
     · 명예의 전당 트로피(SHOP.ck6.hall)와 함께 대회 초기화에서도 지워지지 않는다. */
  function champHall() { var o = ck4Obj('hall'); ck4Arr(o, 'champs'); return o.champs; }
  function champCount() { return champHall().length; }
  function champAdd(rec) {
    if (!rec || !rec.name || !rec.date) return false;
    var l = champHall(), key = String(rec.name) + '|' + String(rec.date);
    if (l.some(function (x) { return String(x.name) + '|' + String(x.date) === key; })) return false;
    l.push({ name: String(rec.name), date: String(rec.date), net: hqNum(rec.net) });
    l.sort(function (a, b) { return String(a.date) < String(b.date) ? 1 : -1; });
    try { shopSave(); } catch (e) {}
    return true;
  }
  function champText(rec) { return '[🏆 시즌 우승 · ' + rec.name + '] ' + rec.date + ' · ' + hqUSD(rec.net); }
  function champParse(txt) {
    var m = String(txt || '').match(/^\[🏆\s*시즌\s*우승\s*·\s*([^\]]+?)\]\s*(\d{4}-\d{2}-\d{2})?\s*·?\s*\$?([\d,\.]+)?/);
    if (!m) return null;
    return { name: m[1].trim(), date: m[2] || '', net: hqNum(String(m[3] || '0').replace(/,/g, '')) };
  }
  /* 서버 회의 기록(extra) — 내 이름의 시즌 우승 줄을 찾아 명예의 전당에 되살린다 */
  function champSyncFromServer() {
    var n = 0;
    try {
      (extra || []).forEach(function (m) {
        var r = champParse(m && m.x);
        if (r && r.name === lbName() && r.date) { if (champAdd(r)) n++; }
      });
    } catch (e) {}
    return n;
  }
  /* 초기화 직전 1위 조회 → 트로피 수여 + 서버 아카이브 */
  function champAward() {
    if (typeof SB_URL === 'undefined' || typeof fetch !== 'function') return Promise.resolve(null);
    var url = SB_URL + '/rest/v1/' + LB_TABLE + '?select=name,balance,note&order=balance.desc&limit=8';
    return fetch(url, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        var top = (rows || []).filter(function (x) {
          return x && x.name && String(x.note || '').indexOf(RACE_MARK) < 0 && !isChairRow(x);
        })[0];
        if (!top) return null;
        var rec = { name: String(top.name), date: quizToday(), net: hqNum(top.balance) };
        try {
          var live = (LB.rows || []).filter(function (x) { return String(x.name) === rec.name; })[0];
          if (live && hqNum(live.net_worth)) rec.net = hqNum(live.net_worth);
        } catch (e) {}
        if (rec.name === lbName()) champAdd(rec);          /* 내가 1위였다면 내 명예의 전당에 */
        /* ✉️ 2026-12-01 — 시즌 정산은 대표 메일함에도 남긴다(우승·내 순위·최종 자산) */
        try {
          if (typeof mailNotify === 'function') {
            var mine = (LB.rows || []).filter(function (x) { return String(x.name) === lbName(); })[0];
            var meNet = mine ? hqNum(mine.net_worth || mine.balance) : 0;
            mailNotify('🏆 시즌 정산 — 우승 ' + hqDisplayPersonName(rec.name),
              '시즌 정산일 ' + rec.date + ' · 우승 ' + hqDisplayPersonName(rec.name) + ' (' + hqUSD(rec.net) + ')\n'
              + '내 최종 총순자산 ' + hqUSD(meNet) + (rec.name === lbName() ? ' — 🏆 시즌 챔피언 트로피를 받았습니다!' : '')
              + '\n새 시즌은 🏁 대회 시작을 누르면 전원 $10,000 에서 다시 출발합니다.',
              { from: '경영지원실 · 리그' });
          }
        } catch (e) {}
        try { liveInsertRow(champText(rec), 'question', 'system'); } catch (e) {}   /* 서버 아카이브 */
        return rec;
      })
      .catch(function () { return null; });
  }

  /* ⚖️ 2026-12-02 회장님 지시 — 대회 초기화 '범위' 상태.
     rank = 순위만 초기화(캐릭터·회사·아이템 유지 · 전원 $10,000)
     all  = 게스트 정보(지갑·회사·캐릭터·팀원)까지 모두 삭제 */
  var RACE_SCOPE;
  var RACE_SCOPE_KEY;
  function raceScope() { return RACE_SCOPE === 'all' ? 'all' : 'rank'; }
  function paintRaceScope() {
    var sc = raceScope();
    var box = document.querySelector('.adm-scope');
    if (box) box.setAttribute('data-scope', sc);
    /* 🗑️ 2026-12-02 회장님 확정(#37708) — 초기화 범위 = 토글 버튼 1개 (ON/OFF) */
    Array.prototype.forEach.call(document.querySelectorAll('[data-race-scope-tg]'), function (b) {
      var on = (sc === 'all');
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.innerHTML = '🗑️ 게스트 정보 삭제 <b>' + (on ? 'ON' : 'OFF') + '</b>';
    });
    var note = document.querySelector('[data-race-scope-note]');
    if (note) note.innerHTML = sc === 'all'
      ? '🗑️ <b>게스트 정보 삭제 ON</b> — 🏁 대회 초기화가 <b>지갑·회사·캐릭터·팀원까지</b> 지웁니다(되돌릴 수 없음).'
      : '🗑️ <b>게스트 정보 삭제 OFF</b> — 순위표만 <b>$10,000</b> 으로 되돌립니다(캐릭터·회사·아이템 유지).';
    var rb = document.querySelector('[data-race-reset]');
    if (rb) rb.title = sc === 'all'
      ? '서버 순위표 전원 + 게스트 정보(지갑·회사·캐릭터·팀원)까지 삭제 — 되돌릴 수 없습니다'
      : '서버 순위표 전원을 $10,000 로 되돌립니다 — 캐릭터·회사·아이템은 유지';
  }
  /* 🟢 순위만 초기화 — 행은 그대로 두고 돈(현금·예금·대출·투자·수익)만 $10,000 출발로 되돌린다.
     · hq_wallets 는 name PK 라 UPSERT(merge-duplicates)로 같은 행을 덮어쓴다 — 새 권한이 필요 없다.
     · 캐릭터(look·outfits)·회사·사무실·팀원·가구는 payload 에 그대로 실어 보존한다. */
  function raceRankResetPost() {
    if (typeof SB_URL === 'undefined' || typeof SB_KEY === 'undefined') return Promise.resolve(null);
    var rows = (LB.allRows || LB.rows || []).filter(function (r) {
      return r && r.name && String(r.name) !== RACE_ROW;
    }).map(function (r) {
      var o = {};
      ['name', 'outfits_count', 'staff_count', 'company', 'office', 'look', 'furniture', 'crew_names', 'crew_stats']
        .forEach(function (k) { if (r[k] != null) o[k] = r[k]; });
      o.balance = HQ_BASE; o.pnl = 0; o.deposit = 0; o.loan = 0; o.invest_val = 0; o.note = '';
      o.updated_at = new Date().toISOString();
      return o;
    });
    if (!rows.length) return Promise.resolve({ ok: true });
    return fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify(rows)
    });
  }
  function localRaceReset(keepProfile) {
    var nm = lbName();
    /* 🟢 순위만 초기화 — 돈만 처음으로. 캐릭터·회사·직원·교본·아이템·사무실·회의실·차고·명예의 전당은 그대로. */
    if (keepProfile) {
      try { if (!SHOP || typeof SHOP !== 'object') SHOP = {}; } catch (e) {}
      SHOP.v = 1; SHOP.granted = true;
      SHOP.spent = 0; SHOP.bonus = 0; SHOP.prize = 0; SHOP.pnlCut = 0; SHOP.earn = 0; SHOP.cashAdj = 0;
      SHOP.bank = { dep: 0, loan: 0, cash: 0, exempt: 0, hist: [] };
      SHOP.quizLast = quizToday(); SHOP.at = new Date().toISOString(); SHOP.name = nm;
      try { if (window.__ck6bal) window.__ck6bal = 0; } catch (e) {}
      try { shopSave(); } catch (e) {}
      try { paintShop(); } catch (e) {}
      try { paintBankSub(); } catch (e) {}
      try { ck6PaintToday(); } catch (e) {}
      try { paintAdminDash(); } catch (e) {}
      try { render(); } catch (e) {}
      return;
    }
    var nm = lbName();
    /* 🏆 명예의 전당(hall)과 시즌 챔피언(champs)은 누적 기록 — 대회 초기화에서도 영구 보존한다. */
    var keepHall = {};
    try { if (SHOP && SHOP.ck6 && SHOP.ck6.hall && typeof SHOP.ck6.hall === 'object') keepHall = JSON.parse(JSON.stringify(SHOP.ck6.hall)); } catch (e) { keepHall = {}; }
    var keepChamp = [];
    try { keepChamp = JSON.parse(JSON.stringify(champHall())); } catch (e) { keepChamp = []; }
    try { localStorage.removeItem(walletKeyOf(curSlot())); } catch (e) {}
    SHOP = { v: 1, granted: true, spent: 0, bonus: 0, prize: 0, pnlCut: 0, earn: 0, cashAdj: 0,
      crew: [], crewDay: quizToday(), owned: shopFree(), accs: shopFreeAcc(),
      offices: {}, office: 'default', furn: {}, books: {}, booksOwn: {}, items: {},
      people: [], depts: [], battles: [], bank: { dep: 0, loan: 0, cash: 0, exempt: 0, hist: [] },
      company: '', quizLast: quizToday(), at: new Date().toISOString(), name: nm };
    /* 8차 — 4차~8차 신규 상태(모터스 차고·차량·보험·점장 친분도 / 은행 정기예금·대출·PB 친분도 /
       비서실 업그레이드·의상·친분도 / 전략실 고문·친분도 / 지분·M&A / 거래일지 / 비서몰·대표·게스트
       아이템 / 보조 슬롯)는 SHOP 안에만 살기 때문에 위 재구성으로 전부 사라진다.
       다만 hall(명예의 전당)만은 누적 기록이므로 되살린다. 없어진 키는 각 화면이 다시 만든다. */
    SHOP.ck6 = { hall: keepHall };
    SHOP.hall = { champs: keepChamp };
    try { if (window.__ck6bal) window.__ck6bal = 0; } catch (e) {}
    try { if (typeof FIT !== 'undefined') FIT = null; } catch (e) {}
    try { if (typeof CK5_TRY !== 'undefined') CK5_TRY = null; } catch (e) {}
    try { applyOffice('default'); } catch (e) {}
    try { shopSave(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintOfficeTeam(); } catch (e) {}
    try { paintBankSub(); } catch (e) {}
    try { paintGarage(''); } catch (e) {}
    try { paintMotors && paintMotors(); } catch (e) {}
    try { paintSecRoom(); } catch (e) {}
    try { paintAdvRoom(); } catch (e) {}
    try { ck6PaintToday(); } catch (e) {}
    try { paintAdminDash(); } catch (e) {}
    try { render(); } catch (e) {}
  }
  function raceResetNow(scope) {
    var nm = lbName();
    var all = scope === 'all';
    var after = function (ok) {
      localRaceReset(!all);
      if (!ok) {
        hqToast(all
          ? '🏁 서버 순위표 삭제에 실패했습니다 — 내 지갑·회사는 초기화했습니다(RLS DELETE 권한 확인)'
          : '🟢 서버 순위표 되돌리기에 실패했습니다 — 내 지갑은 $10,000 로 초기화했습니다(서버 연결·RLS 확인)', 'warn');
        return;
      }
      /* 새 대회 기준 행 — 표식(note)을 남겨 다른 브라우저도 시드 6행을 되살리지 않게 한다.
         🏁 2026-12-01 #33769 — 회장 행(name='박지훈')은 쓰기 가드가 막으므로 **전용 표식 행(RACE_ROW)**
         에 남긴다. 이 행은 lbNormalizeRows 가 목록에서 숨기므로 참가자·순위는 0명으로 보인다. */
      try {
        lgRaceMarkPost(RACE_MARK + ' ' + quizToday() + ' 새 대회 시작').then(function () { try { lbLoad(); } catch (e) {} });
      } catch (e) { try { lbLoad(); } catch (e2) {} }
      hqToast(all
        ? '🏁 대회 초기화 완료 — 서버 순위표 전원과 게스트 정보(지갑·회사·캐릭터·팀원)를 모두 지웠습니다'
        : '🟢 순위만 초기화 완료 — 서버 순위표 전원과 내 지갑을 $10,000 출발로 되돌렸습니다(캐릭터·회사·아이템 유지)', 'ok');
    };
    if (typeof SB_URL === 'undefined') { after(false); return; }
    /* ① 먼저 직전 1위에게 시즌 챔피언 트로피를 수여(서버 삭제 전에 읽어야 한다) */
    champAward().then(function () {
      var p = all ? lbDelQuery('?name=not.is.null') : raceRankResetPost();
      p.then(function (r) { after(!!(r && r.ok)); })
        .catch(function () { after(false); });
    });
  }
  

  /* ══ 🏁 대회 시작 — 새 시즌 개시 + AI 참가자 선택 (2026-11-30 회장님 지시) ══════
     · 관리자 창의 [🏁 대회 관리] 카드에서 🏁 대회 초기화와 나란히 놓인다.
     · 누르면 ① 시즌 번호·시작일 기록 ② 선택한 AI 임직원 + 내 계정으로 순위표를 새로 열고
       ③ 전원 $10,000 출발 ④ 대회 공지를 자동 등록 — 네 가지를 한 번에 한다.
     · 직전 1위는 대회 초기화와 똑같이 🏆 시즌 챔피언으로 남긴다(시즌 승계).
     · 시즌 기록은 이 브라우저(localStorage)와 서버 순위표 note('[대회 시작] 시즌 N · 날짜 시작')
       두 곳에 남겨 다른 기기에서도 같은 시즌 번호를 읽는다. 명예의 전당·시즌 챔피언은 지우지 않는다.
     · AI 팀원(추세 애널리스트 등)은 임직원 회사에 속한 인력이라 순위표에 따로 서지 않고,
       소속 임직원 행의 crew_stats 로 함께 오른다 — 그래서 참가자 칸에는 AI 임직원 6명이 선다. */
    var SEASON_KEY;
    var START_MARK;
    var ADM_RACE;          /* null = 전원 선택 · {이름:true/false} */
    var SIM_BUY_BUFFER;    /* 시뮬 AI 구매 여유 현금 — 사무실과 같은 $1,500 운영 여유 (2026-12-01) */
  function racePicked(nm) { return !ADM_RACE.pick || ADM_RACE.pick[nm] !== false; }
  function racePickedList() { return HQ_SIM_ORDER.filter(racePicked); }
  function raceSeasonNote(n, start) { return START_MARK + ' 시즌 ' + n + ' · ' + start + ' 시작'; }
  function raceSeason() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(SEASON_KEY) || 'null'); } catch (e) { o = null; }
    if (o && hqNum(o.n) > 0) return { n: hqNum(o.n), start: String(o.start || ''), from: 'local' };
    /* 다른 기기에서 시작한 시즌 — 서버 순위표 note 의 표식에서 읽는다 */
    var best = 0, st = '';
    try {
      (LB.allRows || LB.rows || []).forEach(function (r) {
        var m = String((r || {}).note || '').match(/\[대회 시작\]\s*시즌\s*(\d+)\s*·\s*(\d{4}-\d{2}-\d{2})/);
        if (m && hqNum(m[1]) >= best) { best = hqNum(m[1]); st = m[2]; }
      });
    } catch (e) {}
    if (best > 0) return { n: best, start: st, from: 'server' };
    return { n: 0, start: '', from: 'none' };
  }
  function raceSeasonSave(rec) {
    try { localStorage.setItem(SEASON_KEY, JSON.stringify({ n: rec.n, start: rec.start, at: new Date().toISOString() })); } catch (e) {}
  }
  function raceStaffSim(nm) {
    var per = (typeof HQ_SIM !== 'undefined' && HQ_SIM['3'] && HQ_SIM['3'].staff) || {};
    return per[nm] || {};
  }
  function raceStaffPlay(nm) {
    return String(raceStaffSim(nm).play || '').split('(')[0].trim() || '균형';
  }
  /* 🎲 2026-11-30 회장님 지시(#30445) — 대회·시뮬레이션을 시작할 때마다 임직원 성향·능력을 **랜덤 배정**한다.
     · 출발 조건은 전원 똑같다: 사원 · $10,000 · 미창업(회사·사무실·직원 없음).
     · 다른 것은 판마다 새로 뽑는 성향(play)과 운용효율·판단력·운 수치뿐 — 매 판 전개가 달라진다. */
    var RACE_ABIL_KEY;
    var RACE_PLAYS;
  function raceAbilAll() {
    try { var o = JSON.parse(localStorage.getItem(RACE_ABIL_KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
  }
  function raceAbilOf(nm, seasonN) {
    var all = raceAbilAll(), per = all[String(seasonN)] || all;     /* 시즌 번호가 있으면 그 판, 없으면 최신 */
    var hit = per && per[nm];
    if (hit && hit.play) return hit;
    return { play: raceStaffPlay(nm), eff: 70, jud: 70, luck: 70 };   /* 아직 안 돌렸으면 기존 표시 */
  }
  function raceRollAbil(seasonN) {
    var all = raceAbilAll(), pick = {};
    HQ_SIM_ORDER.forEach(function (nm) {
      pick[nm] = {
        play: RACE_PLAYS[Math.floor(Math.random() * RACE_PLAYS.length)],
        eff: 60 + Math.floor(Math.random() * 41),     /* 운용 효율 60~100 */
        jud: 55 + Math.floor(Math.random() * 46),     /* 판단력 55~100 */
        luck: 50 + Math.floor(Math.random() * 51)     /* 운 50~100 */
      };
    });
    all[String(seasonN)] = pick;
    try { localStorage.setItem(RACE_ABIL_KEY, JSON.stringify(all)); } catch (e) {}
    return pick;
  }
  function paintAdmRace() {
    var cur = raceSeason(), on = racePickedList();
    try { paintRaceScope(); } catch (e) {}
    var set = function (k, v) { var t = document.querySelector('[data-race="' + k + '"]'); if (t) t.innerHTML = v; };
    set('season', cur.n > 0 ? '시즌 <b>' + cur.n + '</b>' + (cur.from === 'server' ? ' <em>(서버 기록)</em>' : '') : '아직 시작 전');
    set('start', cur.start ? esc(cur.start) + (cur.n > 0 ? ' 시작' : '') : '—');
    set('count', '<b>' + on.length + '</b>명 / ' + HQ_SIM_ORDER.length + '명 선택');
    var box = document.querySelector('[data-race-list]');
    if (box) {
      box.innerHTML = HQ_SIM_ORDER.map(function (nm) {
        var k = racePicked(nm);
        return '<label class="' + (k ? 'on' : '') + '"><input type="checkbox" data-race-emp="' + esc(nm) + '"'
          + (k ? ' checked' : '') + ' aria-label="' + esc(hqDisplayPersonName(nm)) + ' 대회 참가"><span class="tx">'
          + '<span class="nm">' + esc(hqDisplayPersonName(nm)) + '</span></span></label>';   /* 이름만 — 직급·금액 서브텍스트 제거(#30404 · #30433) */
      }).join('');
    }
  }
  /* 대회 공지 — 실시간 회의실(hq_messages)에 시스템 줄로 남기고, 오프라인이면 이 화면 기록에 남긴다 */
  function raceNotice(text) {
    var posted = false;
    try {
      if (typeof liveInsertRow === 'function' && typeof LIVE !== 'undefined' && LIVE.state === 'live' && LIVE.client) {
        liveInsertRow(text, 'system', 'system');
        posted = true;
      }
    } catch (e) {}
    try {
      if (typeof extra !== 'undefined' && extra && extra.push) {
        extra.push({ type: 'sys', a: 'sys', t: nowLabel(), tag: 'general', x: text });
        try { render(); } catch (e) {}
      }
    } catch (e) {}
    return posted;
  }
  function raceStartNow() {
    var nm = lbName();
    var prev = raceSeason();
    var season = { n: (prev.n || 0) + 1, start: quizToday() };
    var picked = racePickedList();
    var abil = raceRollAbil(season.n);      /* 🎲 판마다 성향·능력 새로 뽑기 — 출발 조건은 전원 동일 */
    var total = picked.length + 1;
    var note = raceSeasonNote(season.n, season.start) + ' · 참가 ' + total + '명';
    var myRow = { name: nm, balance: HQ_BASE, pnl: 0, outfits_count: 0, staff_count: 0,
      company: '', office: 'default', look: myLookKey(), note: note,
      deposit: 0, loan: 0, invest_val: 0, updated_at: new Date().toISOString() };
    var rows = [myRow].concat(picked.map(function (s) {
      /* 🏁 2026-11-30 회장님 지시(#30421 · #30433 "게임시작하면 다 사원이야")
         · AI 참가자도 나와 똑같이 **사원 · $10,000 · 미창업(회사·사무실·직원 없음)** 에서 출발한다.
         · 지난 시즌/시뮬에서 생긴 회사·사무실·직원 수는 가져오지 않는다 — 게임을 돌려 번 돈으로만 승격. */
      var st = hqStaffOf(s) || {};
      var ab = (abil && abil[s]) || { play: '균형' };
      return { name: s, balance: HQ_BASE, pnl: 0, outfits_count: 0, staff_count: 0,
        company: '', office: 'default', look: st.look || 'gm-black',
        furniture: '', crew_names: '', crew_stats: {}, note: note + ' · 성향 ' + ab.play,
        deposit: 0, loan: 0, invest_val: 0, updated_at: new Date().toISOString() };
    }));
    var finish = function (ok) {
      localRaceReset();                      /* 내 지갑 $10,000 · 회사·직원·교본·아이템·예금·대출 초기 */
      raceSeasonSave(season);
      try { paintAdmRace(); } catch (e) {}
      try { paintAdminDash(); } catch (e) {}
      var text = '🏁 시즌 ' + season.n + ' 개시 — ' + season.start + ' 시작 · 참가 ' + total + '명 ('
        + [nm].concat(picked).join(' · ') + ') · 전원 $10,000 출발로 순위표를 새로 열었습니다.';
      var posted = raceNotice(text);
      try { lbLoad(); } catch (e) {}
      if (!ok) {
        hqToast('🏁 시즌 ' + season.n + ' 시작 — 내 지갑·회사는 초기화했지만 서버 순위표 반영에 실패했습니다(RLS 확인). 공지는 '
          + (posted ? '서버에' : '이 화면에만') + ' 남겼습니다', 'warn');
        return;
      }
      hqToast('🏁 시즌 ' + season.n + ' 시작 완료 — ' + season.start + ' · 참가 ' + total + '명(나 + AI ' + picked.length
        + '명) · 전원 $10,000 출발 · 대회 공지 등록', 'ok');
    };
    if (typeof SB_URL === 'undefined' || typeof fetch !== 'function') { finish(false); return; }
    /* ① 직전 1위에게 시즌 챔피언 트로피(서버 삭제 전에 읽어야 한다) ② 순위표를 지우고 ③ 새 참가자만 올린다 */
    champAward().then(function () {
      return lbDelQuery('?name=not.is.null');
    }).then(function (r) {
      if (!r || !r.ok) return finish(false);
      return fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                   Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(rows)
      }).then(function (r2) {
        /* 🏁 고른 AI 가 0명이라도 표식은 남긴다 — 안 남기면 시드 6명이 다시 살아난다 */
        try { lgRaceMarkPost(note); } catch (e) {}
        finish(!!(r2 && r2.ok));
      });
    }).catch(function () { finish(false); });
  }
  
  

  /* ══ 🧪 임직원 시뮬레이션 (2026-11-29 2차 안건 ②) ═════════════════════════════
     · 게스트는 제외, 임직원 6명 중 체크한 사람만 · 기간(3/6/9/12개월)을 골라 실행
     · 그 결과를 서버 순위표(hq_wallets)에 UPSERT — 고르지 않은 임직원은 건드리지 않는다 */
  function simPicked(nm) { return !ADM_SIM.pick || ADM_SIM.pick[nm] !== false; }
  /* ══ 📈 팀원 일일 수익률 통계 (2026-12-01 #34589 · IMG_3368) ═══════════════
     회사방문 → 스카우트 창은 `st.ret`(최고·평균·최하)를 읽는데, 시뮬레이션 결과에는
     팀원별 **누적 손익(pnl)** 만 있고 일일 수익률 통계가 없어 전부 `— · — · —` 로 나왔다.
     → 게임과 같은 공식(베타 × QQQ 일변화 × 교본 배수 × 레벨 보너스)으로 최근 63거래일
       실제 QQQ 일봉(window.CKQ_MARKET.spark)을 다시 돌려 최고·평균·최하를 계산한다.
     · 퍼센트는 운용액과 무관하다(v/alloc = beta × chg × mul × 레벨) — 남의 회사 팀원도 같은 식. */
  function simCrewRet(key, lv, books) {
    var W = window.CKQ_MARKET || window.CKQ_WALL || {};
    var sp = (W.spark || []).slice(-64);
    if (sp.length < 8) return null;
    var c = null;
    try { c = crewInfo(String(key || '').replace(/^.*:/, '')) || null; } catch (e) { c = null; }
    if (!c || !(hqNum(c.beta) > 0)) return null;
    var lb = (typeof LV_BONUS !== 'undefined' && LV_BONUS.ai) ? (LV_BONUS.ai[Math.max(1, Math.min(10, hqNum(lv) || 1)) - 1] || 0) : 0;
    var n = 0, best = null, worst = null, sum = 0;
    for (var i = 1; i < sp.length; i++) {
      var a = hqNum(sp[i - 1]), b = hqNum(sp[i]);
      if (!(a > 0)) continue;
      var chg = (b - a) / a, mul = 1;
      try {
        (books || []).forEach(function (bk) { if (typeof bookMulOne === 'function') mul *= bookMulOne(bk, chg); });
      } catch (e) {}
      var pct = Math.round(hqNum(c.beta) * chg * mul * (1 + lb) * 1000) / 10;
      n++; sum += pct;
      if (best == null || pct > best) best = pct;
      if (worst == null || pct < worst) worst = pct;
    }
    return n ? { n: n, best: best, worst: worst, avg: Math.round((sum / n) * 10) / 10 } : null;
  }
  /* 시뮬 결과의 crew_stats 각 팀원에 ret 를 채워 순위표(crew_stats)와 함께 서버로 보낸다 */
  function simCrewStatsRet(cs) {
    Object.keys(cs || {}).forEach(function (k) {
      var st = cs[k];
      if (!st) return;
      if (!st.ret || !hqNum(st.ret.n)) {
        var rt = simCrewRet(k, st.lv, st.books);
        if (rt) st.ret = rt;
      }
    });
    return cs || {};
  }
  /* ══ 🧾 HQ_SIM 원장에서 그 사람의 시뮬 기록 — 서버 행에 자산 키가 없을 때(예전 행)의 폴백 ══
     · 어느 기간(3/6/9/12개월)인지는 행의 note '[12개월 시뮬]' 표식 → 관리자 시뮬 선택 순으로 찾는다. */
  function simRecOf(nm, note) {
    var name = String(nm == null ? '' : nm);
    if (!name || typeof HQ_SIM === 'undefined' || !HQ_SIM) return null;
    var m = String(note || '').match(/\[(\d+)개월\s*시뮬\]/);
    var i = void 0, keys;
    if (m) { i = String(Number(m[1])); if (HQ_SIM[i] && HQ_SIM[i].staff && HQ_SIM[i].staff[name]) return HQ_SIM[i].staff[name]; }
    try {
      var mon = (typeof ADM_SIM !== 'undefined' && ADM_SIM && hqNum(ADM_SIM.months)) ? String(hqNum(ADM_SIM.months)) : '3';
      if (HQ_SIM[mon] && HQ_SIM[mon].staff && HQ_SIM[mon].staff[name]) return HQ_SIM[mon].staff[name];
    } catch (e) {}
    keys = Object.keys(HQ_SIM || {});
    for (var k = keys.length - 1; k >= 0; k--) {
      var per = HQ_SIM[keys[k]];
      if (per && per.staff && per.staff[name]) return per.staff[name];
    }
    return null;
  }
  /* 시뮬과 같은 식의 팀원 몸값 합계 — 기본가 × (1 + 0.2×(레벨−1)) */
  function simCrewValue(sim) {
    var v = 0;
    if (!sim || !sim.cs) return 0;
    Object.keys(sim.cs).forEach(function (k) {
      var s2 = sim.cs[k];
      if (!s2 || !s2.nm) return;
      var p = 0;
      CREW.forEach(function (c) { if (c.nm === s2.nm) p = hqNum(c.price); });
      if (p > 0) v += Math.round(p * (1 + 0.2 * (Math.max(1, hqNum(s2.lv) || 1) - 1)));
    });
    return v;
  }
  /* 그 행의 팀원 몸값 — _crew(공개값) → 시뮬 원장 → 이름 기본가 순 */
  function rowCrewValue(r) {
    var cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    var v = hqNum(cs._crew);
    if (v > 0) return v;
    var sim = r ? simRecOf(r.name, r.note) : null;
    if (sim) { var sv = simCrewValue(sim); if (sv > 0) return sv; }
    var out = 0;
    String((r && r.crew_names) || '').split('|').forEach(function (n) { if (n) out += crewValueByName(n); });
    return out;
  }
  /* ══ 🏢 다른 회사의 자산 4종 — 회사방문·지분 투자·기업가치가 **같은 기준표**를 본다 ═══
     · 사무실 = 보유 유료 사무실의 매각가(70%) — 서버에 _off 가 없으면 r.office 로 계산한다.
       (2026-12-01 #34863 IMG_3370 — 시뮬 직원 행은 crew_stats._off 를 싣지 않아
        프라이빗 스위스 살롱($28,000)을 보유한 초코 알파 캐피탈이 '🏢 사무실 $0' 으로 보였다)
     · 전용 회의실 = _meet.v (매각가 70%) · 차량 = _car (잔존가) · 인재 = 팀원·비서·고문 몸값 50%
     · 인테리어(가구)는 지분 투자 줄에는 없지만 rowNet(총순자산)·기업가치에 그대로 포함된다. */
  function rowOfficeAsset(r) {
    var cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    var v = hqNum(cs._off);
    if (v > 0) return v;
    var k = String((r && r.office) || 'default');
    if (!k || k === 'default' || k === 'garage') return 0;
    var o = null;
    try { o = officeOf(k); } catch (e) { o = null; }
    return (o && hqNum(o.price) > 0) ? sell70(o.price) : 0;
  }
  /* 차량 잔존가 — 시뮬 행은 차량 **이름**만 공개하므로 보험·옵션 없는 기본 잔존율(책임 78%)로 계산한다 */
  function rowCarAsset(r) {
    var cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    var v = hqNum(cs._car);
    if (v > 0) return v;
    var out = 0;
    (r && r.cars ? r.cars : []).forEach(function (nm) {
      var c = null;
      try { CARS.forEach(function (x) { if (x.nm === nm) c = x; }); } catch (e) {}
      if (c) out += hqNum(carResaleVal({ price: c.price, ins: 'liab' }));
    });
    return Math.round(out * 100) / 100;
  }
  /* ══ 🧮 그 행의 자산 기준표 — 사무실(70%) · 전용 회의실(70%) · 차량(잔존) · 인재(몸값 50%) ═══
     · 회사방문 지분 투자 창(ck6AssetBreakdown)과 총순자산(rowNet)·기업가치가 **이 한 함수**를 본다.
     · 서버 행에 _meet/_car 가 없으면(2026-12-01 이전 시뮬 행) HQ_SIM 원장에서 같은 규칙으로 계산한다. */
  function rowAssetTable(r) {
    if (!r) return { off: 0, meet: 0, meetK: '', meetNm: '', car: 0, crew: 0, talent: 0, talentN: '' };
    var cs = (r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    var sim = simRecOf(r.name, r.note);
    /* ⚠️ 회의실은 **행이 공개한 _meet 만** 읽는다 — 사무실·차량·팀원은 그 값이 산 시점의 현금 지출이
       저장된 잔액에 이미 반영돼 있어 되살려도 맞지만(예전 행이 키만 안 실었을 뿐), 회의실은 이 기능이
       생기기 전 시뮬에서 산 적이 없어 현금이 줄지 않았다. 여기서 되살리면 자산만 늘어 가짜 수치가 된다.
       → 시뮬을 다시 반영(🧪)하면 simRow 가 _meet 를 실어 보내므로 그때 정확히 표시된다. */
    var meet = hqNum(cs._meet && cs._meet.v), meetK = (cs._meet && cs._meet.k) || '', meetNm = (cs._meet && cs._meet.nm) || '';
    var car = rowCarAsset(r);
    if (!(car > 0) && sim) car = rowCarAsset(sim);
    var talent = 0, talentN = [];
    try { talent = talentValueOfRow(r); } catch (e) { talent = 0; }
    try {
      var crewN = String(r.crew_names || '').split('|').filter(function (x) { return !!x; }).length;
      if (crewN) talentN.push('팀원 ' + crewN);
      if (cs._sec && cs._sec.nm) talentN.push('비서 ' + cs._sec.nm);
      if (cs._adv && typeof cs._adv === 'object') { var an = Object.keys(cs._adv).length; if (an) talentN.push('고문 ' + an); }
    } catch (e) {}
    return { off: rowOfficeAsset(r), meet: meet, meetK: meetK, meetNm: meetNm,
             car: Math.round(car * 100) / 100, crew: rowCrewValue(r), talent: talent,
             talentN: talentN.join('·') };
  }
  /* ══ 🏢 시뮬 AI 대표의 전용 회의실 자동 구매 (2026-12-01 #34663·#34673) ═══════
     · 회사를 세우고 사무실을 가진 AI 대표가 **여유 현금**(구매가 + $1,500 운영 여유)이 있으면
       자기 사무실 등급과 1:1 인 전용 회의실(MEET_ROOMS)을 산다 — 사람의 사무실 구매 판단과 같은 규칙.
       · 단칸방(garage) 사무실은 C(문현 소호 회의실 $2,500) 전용 — 게임의 meetNeedOk 와 같은 1:1 표.
     · 값은 그날 현금에서 빼고 자산은 **매각가 70%**(sell70)로 계상 — 총순자산은 30%만 줄어든다.
     · 산 회의실은 crew_stats._meet 로 공개 → 회사방문·지분 투자·기업가치가 함께 본다. */
  function simMeetBuy(r) {
    if (!r || !String(r.comp || '').trim()) return null;          /* 창업한 AI 대표만 */
    if (typeof MEET_ROOMS === 'undefined' || !MEET_ROOMS) return null;
    var off = String(r.off || 'default'), room = null;
    for (var i = 0; i < MEET_ROOMS.length; i++) if (meetRoomOffice(MEET_ROOMS[i]) === off) room = MEET_ROOMS[i];
    if (!room) return null;
    var price = hqNum(room.price);
    if (!(price > 0)) return null;
    /* 여유 자금 = 현금 + 예금 (예금은 필요하면 인출해 쓴다 — 시뮬의 withdraw 와 같다) */
    if (!(hqNum(r.bal) + hqNum(r.dep) >= price + hqNum(SIM_BUY_BUFFER))) return null;
    return { k: room.k, nm: room.nm, price: price, v: sell70(price), owned: [room.k] };
  }
  function simRow(nm, months) {
    var per = HQ_SIM[months] || HQ_SIM[3], r = per && per.staff && per.staff[nm];
    if (!r) return null;
    /* 🏁 2026-12-01 #34453 — 직급(nameTier)은 '누적 수익 pnl' 로 승진한다.
       예전에는 pnl 에 매매 손익만 담아(디자이너 +$59) 총순자산 $13,923(시작 $10,000 대비 +$3,923)인
       미창업 직원이 [사원]으로 남았다(일급·예금 이자가 빠져 있었다).
       → 저장할 때 pnl = 총순자산 − 시작자본($10,000) = 실제 시뮬 누적 손익으로 넣어
         +$3,000 이상 [수석] · +$5,000 이상 [팀장] 으로 정상 진급하게 한다. */
    var cs = simCrewStatsRet(r.cs || {});
    /* 🏢 2026-12-01 — 자산 3종(사무실 70% · 전용 회의실 70% · 차량 잔존)을 crew_stats 에 실어
       회사방문·지분 투자 창이 사람 대표와 **같은 기준표**로 읽게 한다. */
    var offFull = 0;
    try {
      var offK = String(r.off || 'default');
      if (offK && offK !== 'default' && offK !== 'garage') offFull = hqNum((officeOf(offK) || {}).price);
    } catch (e) { offFull = 0; }
    var offV = offFull > 0 ? sell70(offFull) : 0;
    if (offV > 0) cs._off = offV;
    var furnV = 0;
    (r.furn || []).forEach(function (n) { furnV += furnValueByName(n); });
    var carV = rowCarAsset(r);
    if (carV > 0) cs._car = carV;
    /* 팀원 몸값 — 시뮬과 같은 식(기본가 × (1 + 0.2×(레벨−1)))으로 계산해 인재가치 기준을 맞춘다 */
    var crewV = simCrewValue(r);
    /* 🏢 전용 회의실 — 새 원장(2026-12-01 재생성)은 r.meet 에 실제 구매한 회의실이 들어 있다.
       · 그 회의실 값은 이미 원장 현금에서 나갔으므로 현금을 또 빼지 않는다(자산 70%만 더한다).
       · 예전 원장(3·6·9개월)은 r.meet 이 없으므로 종료 현금으로 살 수 있으면 사는 기존 규칙을 쓴다. */
    var meet = null;
    if (r.meet) {
      var mroom = null;
      try { (MEET_ROOMS || []).forEach(function (x) { if (x.k === r.meet) mroom = x; }); } catch (e) {}
      meet = { k: String(r.meet), nm: (mroom && mroom.nm) || String(r.meetNm || (r.meet + ' 회의실')),
               price: mroom ? hqNum(mroom.price) : hqNum(r.meetVal) / 0.7, owned: [String(r.meet)],
               v: mroom ? sell70(mroom.price) : hqNum(r.meetVal), bought: true };
    } else {
      meet = simMeetBuy(r);
    }
    var meetV = meet ? hqNum(meet.v) : 0;
    var restAsset = hqNum(r.assets) - offFull - furnV - carV - (r.meet ? (meetV / 0.7) : 0);
    if (restAsset >= 0 && crewV > restAsset) crewV = restAsset;   /* 시뮬 원장보다 크게 부풀지 않게 */
    if (crewV > 0) cs._crew = Math.round(crewV * 100) / 100;
    var bal = hqNum(r.bal);
    if (meet) {
      cs._meet = { k: meet.k, nm: meet.nm, owned: meet.owned, v: meet.v };
      if (!meet.bought) bal = Math.round((bal - meet.price) * 100) / 100;   /* 예전 원장 — 구매가를 현금에서 */
    }
    /* 📊 총순자산 = 회사방문·순위표·지분 투자와 **같은 기준표**(사무실·회의실 70% · 차량 잔존 · 몸값)로 계산.
       (2026-12-01 #34863·#34880 — 예전에는 시뮬 원장의 사무실 100%·레벨 몸값이 그대로라
        같은 화면의 지분 투자 카드($49,423)와 note 총순자산($83,662)이 서로 다른 숫자로 보였다) */
    var rowTmp = { name: nm, balance: bal, deposit: r.dep || 0, loan: r.loan || 0, invest_val: 0,
      office: r.off || 'default', crew_names: (r.crew || []).join('|'), furniture: (r.furn || []).join('|'),
      note: '[' + months + '개월 시뮬]', crew_stats: cs };
    var net = Math.round((hqNum(bal) + hqNum(r.dep) - hqNum(r.loan) + assetValueOf(rowTmp)) * 100) / 100;
    var gain = Math.round(net - HQ_BASE);
    var parts = ['[' + months + '개월 시뮬]', '매매 ' + hqSigned(r.real)];
    if (hqNum(r.sal)) parts.push('일급 ' + hqSigned(r.sal));
    parts.push('AI 팀원 ' + hqSigned(r.cnet));
    if (hqNum(r.dint)) parts.push('예금 이자 ' + hqSigned(r.dint));
    if (meet) parts.push('전용 회의실 ' + meet.k + ' ' + hqUSD(meet.price));
    return { name: nm, balance: bal, pnl: gain, outfits_count: 3, staff_count: (r.crew || []).length,
      company: r.comp || '', office: r.off || 'default', look: r.look || 'gm-black',
      furniture: (r.furn || []).join('|'), crew_names: (r.crew || []).join('|'),
      note: parts.join(' · ') + ' · ' + nameTier(nm, gain, r.comp || '') + ' · ' + r.offNm
        + (meet ? ' · 🏢 ' + meet.nm : '') + ' · 총순자산 ' + hqUSD(net),
      crew_stats: cs, deposit: r.dep || 0, loan: r.loan || 0, invest_val: 0,
      updated_at: new Date().toISOString() };
  }
  function simSummary(months) {
    var per = HQ_SIM[months] || HQ_SIM[3];
    var on = HQ_SIM_ORDER.filter(simPicked);
    var q = hqNum(per.qqq);
    return '기간 <b>' + esc(per.start) + ' ~ ' + esc(per.asOf) + '</b> (' + per.days + '거래일 실제 시세) · QQQ <b class="'
      + (q >= 0 ? 'up' : 'dn') + '">' + (q >= 0 ? '+' : '−') + Math.abs(q).toFixed(2) + '%</b> · 선택 <b>'
      + on.length + '명</b> / 6명 · 누르면 순위표(hq_wallets)에 바로 반영됩니다.'
      + '<br>· 기간이 길수록 AI 팀원 급여·예금 이자가 누적돼 회사형 임직원의 총순자산이 크게 달라집니다.';
  }
  function paintAdmSim() {
    var box = document.querySelector('[data-sim-panel]');
    if (!box) return;
    var months = hqNum(ADM_SIM.months) || 3;
    var per = HQ_SIM[months] || HQ_SIM[3];
    var emp = HQ_SIM_ORDER.map(function (nm) {
      var on = simPicked(nm), r = (per.staff && per.staff[nm]) || {};
      return '<label class="' + (on ? 'on' : '') + '"><input type="checkbox" data-sim-emp="' + esc(nm) + '"' + (on ? ' checked' : '') + ' aria-label="' + esc(hqDisplayPersonName(nm)) + ' 시뮬레이션 포함">'
        + '<span class="tx"><span class="nm">' + esc(hqDisplayPersonName(nm)) + '</span></span></label>';   /* 이름만 — 직급·금액 서브텍스트 제거(#30404) */
    }).join('');
    box.innerHTML = '<div class="adm-sim-emp">' + emp + '</div>'
      + '<div class="adm-sim-per">' + [3, 6, 9, 12].map(function (m) {
          return '<button type="button" data-sim-months="' + m + '" class="' + (m === months ? 'on' : '') + '" aria-pressed="' + (m === months) + '">' + m + '개월</button>';
        }).join('') + '</div>'
      + '<div class="adm-sim-sum">' + simSummary(months) + '</div>'
      + '<div class="adm-row"><button class="adm-b1 gold" type="button" data-sim-run="1">🧪 선택한 임직원 시뮬레이션 반영</button></div>';
    if (typeof hqMountCompetitionRound === 'function') hqMountCompetitionRound(box);
  }
  // Research sample is a separate rules-based replay; never infer fills from leaderboard totals.
  async function archiveAdmResearch(months, names) {
    const auth = typeof LIVE !== 'undefined' && LIVE && LIVE.client && LIVE.client.auth;
    if (!auth || !crypto.randomUUID) return;
    const session = (await auth.getSession())?.data?.session;
    if (!session?.access_token || session.user?.app_metadata?.ckq_strategy_research_admin !== true) return;
    const crew = names.map(name => HQ_SIM_ORDER.indexOf(name) + 1).filter(i => i >= 1 && i <= 6).map(i => 'crew-' + i);
    if (!crew.length) return;
    const body = JSON.stringify({months, crew, request_id:crypto.randomUUID()});
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch(SB_URL + '/functions/v1/ckq-strategy-research', {
          method:'POST', headers:{apikey:SB_KEY, authorization:'Bearer ' + session.access_token,
            'content-type':'application/json'}, body, cache:'no-store', signal:AbortSignal.timeout(27000)
        });
        if (r.ok) {
          const receipt=await r.json();
          if (!['saved','unchanged'].includes(receipt?.status)) throw Error('unknown_receipt');
          return;
        }
        if (r.status<500) break;
      } catch (_) {}
      if (!attempt) await new Promise(resolve => setTimeout(resolve,600));
    }
    hqToast('순위는 반영됐지만 전략 검증 기록은 저장하지 못했습니다.', 'warn');
  }
  function runAdmSim() {
    /* 🛡️ P1 (2026-11-30) — 시뮬 결과를 서버 순위표에 쓰는 버튼도 관리자 재확인 */
    if (!shopIsAdmin()) { hqToast('👑 관리자 모드에서만 시뮬레이션을 반영할 수 있습니다', 'warn'); return; }
    if (typeof SB_URL === 'undefined') { hqToast('서버 주소가 없습니다', 'warn'); return; }
    var months = hqNum(ADM_SIM.months) || 3;
    var names = HQ_SIM_ORDER.filter(simPicked);
    if (!names.length) { hqToast('🧪 시뮬레이션할 임직원을 한 명 이상 체크해 주세요', 'warn'); return; }
    var rows = names.map(function (nm) { return simRow(nm, months); }).filter(Boolean);
    if (!rows.length) { hqToast('🧪 해당 기간 결과가 없습니다', 'warn'); return; }
    fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                 Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows)
    }).then(function (r) {
      if (!r || !r.ok) { hqToast('🧪 반영에 실패했습니다 — 서버 권한을 확인해 주세요', 'warn'); return; }
      hqToast('🧪 ' + months + '개월 시뮬레이션 반영 — ' + names.map(hqDisplayPersonName).join(' · ') + ' (' + rows.length + '명)', 'ok');
      try { lbLoad(); } catch (e) {}
      archiveAdmResearch(months, names).catch(function () { hqToast('순위는 반영됐지만 전략 검증 기록은 저장하지 못했습니다.', 'warn'); });
    }).catch(function () { hqToast('🧪 반영 중 네트워크 오류가 났습니다', 'warn'); });
  }
  
  

  /* ── 🏆 벽면 순위 전광판 — 2026-11-29 회장님 지시:
     복잡한 5줄 대신 '👑 1위' 이름과 직급만, 콤팩트한 크기로 또렷하게.
     ☕ 2026-11-30 회장님 지시(#28603·#28617·#28624) — 오른쪽 차트 위 좁은 TV 를
     왼쪽 창가 넓은 벽면으로 옮기고 카페 메뉴판(매트 다크 보드 + 샴페인 골드 테두리)으로
     LIVE 1위 · 자산 · 등락을 줄 맞춤으로 보여 준다. */
  function paintWallLive() {
    var el = document.getElementById('wallLive');
    if (!el) return;
    var top = (LB.rows || [])[0] || null;
    var head = '<span class="wl-bezel" aria-hidden="true"></span>'
      + '<span class="wl-scr"><span class="wl-h"><i></i><b>LIVE 1위</b><em>RANKING</em></span>';
    var body;
    if (top) {
      var nm = String(top.name == null ? '—' : top.name);
      var pnl = hqNum(top.pnl);
      body = '<span class="wl-hero">'
        + '<span class="wl-crown" aria-hidden="true">👑</span>'
        + '<b class="wl-name">' + esc(hqDisplayPersonName(nm)) + '</b>'
        + '</span>'
        + '<span class="wl-menu">'
        + '<span class="wl-row"><em>자산</em><i class="wl-dots" aria-hidden="true"></i><b>' + hqUSD(rowNet(top)) + '</b></span>'
        + '<span class="wl-row"><em>등락</em><i class="wl-dots" aria-hidden="true"></i><b class="' + (pnl < 0 ? 'down' : 'up') + '">'
        + (pnl < 0 ? '▼ ' : '▲ ') + hqUSD(Math.abs(pnl)) + '</b></span>'
        + '</span>'
        + '<span class="wl-foot">' + esc(nameTier(nm, top.pnl, top.company)) + ' · ChoKo QUANT</span>';
    } else {
      body = '<span class="wl-empty">' + (LB.fails ? '순위 서버 연결 대기' : '순위 집계 중…') + '</span>';
    }
    el.innerHTML = head + body + '</span>';
    /* 📱 모바일 — 중앙 로고 왼쪽(창문 오른쪽 끝 ~ CK 로고 왼쪽) 빈 대리석 벽면의 콤팩트 'LIVE 1위' TV
       2026-12-02 회장님 확정 — "초코 대표 이렇게만 남기자": LIVE 1위 + 이름·직급 두 줄만. 금액 없음. */
    var em = document.getElementById('wallLiveM');
    if (em) {
      var nmM = top ? String(top.name == null ? '—' : top.name) : '—';
      em.innerHTML = '<span class="wl-m-scr"><span class="wl-m-h"><i></i>LIVE 1위</span>'
        + '<b class="wl-m-nm">' + (top ? esc(hqDisplayPersonName(nmM)) + ' ' + esc(nameTier(nmM, top.pnl, top.company)) : '집계 중') + '</b></span>';
      /* 이름이 길면 **왼쪽으로 넓어지므로**(CSS width:auto · max 28%) 글자를 먼저 줄이지 않는다.
         카드가 최대 폭에 닿았을 때만 마지막 수단으로 폰트를 8 → 6.6px 까지 줄인다. */
      (function (nEl) {
        if (!nEl) return;
        var fs = 8;
        nEl.style.fontSize = fs + 'px';
        if (!nEl.clientWidth) return;
        for (var g = 0; g < 8 && fs > 6.6 && nEl.scrollWidth > nEl.clientWidth + 0.5; g++) {
          fs = Math.max(6.6, fs - 0.2);
          nEl.style.fontSize = fs.toFixed(2) + 'px';
        }
      })(em.querySelector('.wl-m-nm'));
      em.onclick = function () {
        lbLoad();
        try { openRoom('guest'); } catch (e) {}
        setTimeout(function () {
          var box = document.querySelector('#grModal .lb-box');
          if (box && box.scrollIntoView) box.scrollIntoView({ block: 'start' });
        }, 260);
      };
    }
    el.title = top
      ? '👑 1위 ' + String(top.name) + ' [' + nameTier(String(top.name), top.pnl, top.company) + ']'
        + ' · 총순자산 ' + hqUSD(rowNet(top)) + ' — 눌러서 순위표 열기'
      : '실시간 리그 순위 — 집계 중';
    paintBsLive();
  }

  /* 모바일 — 벽 TV가 작아 읽기 어려우므로 같은 순위를 바텀 스테이지에 한 번 더(읽을 수 있는 크기) */
  /* 모바일 LIVE TOP 5 — ▾ 접기 / ▸ 펼치기 (접으면 1위 1줄 요약으로 쏙) */
    var BSLIVE_MIN_KEY;
  function bsLiveMin() {
    try { return localStorage.getItem(BSLIVE_MIN_KEY) === '1'; } catch (e) { return false; }
  }
  function setBsLiveMin(v) {
    try { localStorage.setItem(BSLIVE_MIN_KEY, v ? '1' : '0'); } catch (e) {}
    paintBsLive();
  }
  function paintBsLive() {
    var el = document.getElementById('bsLive');
    if (!el) return;
    var rows = (LB.rows || []).slice(0, 5);
    /* 🪄 C안 — 게스트 첫 화면은 LIVE TOP 5 를 접은 상태로 시작(직접 고른 적이 없을 때만) */
    var min = bsLiveMin();
    try {
      if (!min && document.body.classList.contains('guest-first') && localStorage.getItem(BSLIVE_MIN_KEY) === null) min = true;
    } catch (e) {}
    var top = rows[0] || null;
    var tname = top ? String(top.name == null ? '—' : top.name) : '—';
    var sum = top
      ? '<div class="bl-sum r1"><em aria-hidden="true">👑</em><span>' + esc(hqDisplayPersonName(tname)) + '</span>'
        + '<i class="tier">' + nameTier(tname, top.pnl, top.company) + '</i>'
        + '<u>' + hqUSD(rowNet(top)) + '</u></div>'
      : '<div class="bl-sum ph"><em aria-hidden="true">👑</em><span>' + (LB.fails ? '순위 서버 연결 대기' : '순위 집계 중…') + '</span><u>—</u></div>';
    var list = '';
    if (!min) {
      for (var i = 0; i < 5; i++) {
        var r = rows[i];
        list += '<div class="bl-row' + (i === 0 ? ' r1' : '') + (r ? '' : ' ph') + '"><em>' + (i + 1) + '</em>'
          + '<span>' + (r ? esc(hqDisplayPersonName(r.name == null ? '—' : r.name)) : '—') + '</span>'
          + (r ? '<i class="tier">' + nameTier(String(r.name == null ? '—' : r.name), r.pnl, r.company) + '</i>' : '')
          + '<u>' + (r ? hqUSD(rowNet(r)) : '—') + '</u></div>';
      }
    }
    el.innerHTML = '<span class="bl-h"><i></i>LIVE TOP 5 · 실시간 자산'
      + '<button class="bl-tgl" type="button" data-bslive-tgl="1" aria-expanded="' + (min ? 'false' : 'true') + '"'
      + ' aria-label="LIVE TOP 5 ' + (min ? '펼치기' : '접기') + '">' + (min ? '▸ 펼치기' : '▾ 접기') + '</button></span>'
      + (min ? sum : '<div class="bl-body">' + list + '</div>');
    el.classList.toggle('min', min);
  }
  

  /* 🪄 C안 — 게스트 첫 화면에 '최근 대화'. 3D 대회의실은 채팅 로그가 숨겨져 있어(.chat display:none)
     첫 화면에 대화 맥락이 전혀 없었다 — 바텀 스테이지에 최근 대화를 작게 붙인다. */
  function paintBsRecent() {
    var host = document.querySelector('.room.is3d .bstage');
    if (!host) return;
    /* 무대 아래 결재 바·참여자 띠·LIVE TOP5 를 걷어낸 뒤(#30178 · #30234)에는 빈 공간이 남는다 —
       게스트 '처음 3분' 뿐 아니라 관리자 화면에서도 최근 대화로 그 자리를 채운다. */
    var show = document.body.classList.contains('guest-first') || document.body.classList.contains('adm-on');
    var maxRows = document.body.classList.contains('guest-first') ? 5 : 8;
    var el = host.querySelector('.bs-recent');
    if (!show) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
    if (!el) {
      el = document.createElement('div');
      el.className = 'bs-recent';
      host.appendChild(el);
    }
    var all = MSGS.concat(extra), rows = [];
    for (var i = all.length - 1; i >= 0 && rows.length < maxRows; i--) {
      var m = all[i];
      if (!m || m.type === 'divider' || m.type === 'sys' || !m.x) continue;
      rows.unshift(m);
    }
    /* 💬 2026-12-01 회장님 지시(IMG_3350) — 제목 줄은 고정, 목록(.bsr-body)만 스크롤한다.
       예전에는 .bs-recent 전체가 스크롤 상자라 스크롤할 때 대화 글자가 '💬 최근 대화' 위로
       겹쳐 보였다. 이제 헤더·푸터는 flex:0 0 auto, 가운데 목록만 overflow-y:auto. */
    el.innerHTML = '<div class="bsr-h">💬 최근 대화</div><div class="bsr-body">' + (rows.length ? rows.map(function (m) {
      var p = null; try { p = bsPersonOf(m.a); } catch (e) {}
      var nm = (p && p.name) || whoName(m.a);
      return '<div class="bsr-row"><b>' + esc(hqDisplayPersonName(nm)) + '</b><span>' + esc(String(m.x).replace(/\s+/g, ' ')) + '</span></div>';
    }).join('') : '<div class="bsr-row"><span>아직 대화가 없습니다 — 아래에 한마디 남겨 보세요</span></div>')
      + '</div>'
      + '<div class="bsr-foot">💬 입력창에 한마디 남기면 초코·고문·QA가 답합니다</div>';
    /* 💬 2026-12-02 회장님 지시 — 열 때마다 가장 최신 대화가 보이게(목록 맨 아래로) */
    try { bsLatestScroll(); } catch (e) {}
  }

  /* 명패·이름 옆 직급·왕관 배지 */
  function paintBadges() {
    var idx = {};
    (LB.rows || []).forEach(function (r, i) { idx[String(r.name)] = { i: i, r: r }; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-npname]'), function (el) {
      var nm = el.getAttribute('data-npname');
      var hit = idx[nm];
      var txt = (hit && hit.i === 0 ? '👑 ' : '') + nameTier(nm, hit ? hit.r.pnl : 0, hit ? hit.r.company : '')
        + (hit && hqNum(hit.r.staff_count) ? ' · 👥' + hqNum(hit.r.staff_count) : '')
        + (hit && hit.r.company ? ' · 🏢' + String(hit.r.company) : '');
      var b = el.querySelector('.nbdg');
      if (!b) { b = document.createElement('i'); b.className = 'nbdg'; el.appendChild(b); }
      b.textContent = txt;
      b.classList.toggle('gold', !!(hit && hit.i === 0));
    });
  }

  /* 상점 상단 내 프로필(직급) + 지갑 페인트 확장 */
    var _paintShop0;
  

  /* ── 📊 주간 회의실 리그 결산 슬라이드 ─────────────────────────────── */
  function leagueSlide() {
    var rows = (LB.rows || []).slice(0, 3);
    var body;
    if (!rows.length) {
      body = '<div class="ms-empty"><b>리그 기록을 불러오는 중…</b><span>참석자가 지갑을 열면 순위가 채워집니다.</span></div>';
    } else {
      body = '<div class="lgs">' + rows.map(function (r, i) {
        var nm = String(r.name == null ? '—' : r.name);
        var pnl = hqNum(r.pnl), ret = (pnl / HQ_BASE) * 100;
        return '<div class="lgs-row"><b>' + (i + 1) + '</b>'
          + '<span class="lgs-n">' + (i === 0 ? '👑 ' : '') + esc(hqDisplayPersonName(nm)) + '<i class="tier">' + nameTier(nm, pnl, r.company) + '</i></span>'
          + '<span class="lgs-b">' + hqUSD(rowNet(r)) + '</span>'
          + '<span class="lgs-p">' + hqSigned(pnl) + ' (' + (ret >= 0 ? '+' : '') + ret.toFixed(1) + '%)</span></div>';
      }).join('') + '</div>';
    }
    var best = rows.length ? String(rows[0].name == null ? '—' : rows[0].name) : '—';
    return '<div class="ms pm-league">'
      + '<div class="ms-top"><span class="ms-k">CHO KO QUANT · LEAGUE</span>'
      + '<span class="ms-date">실시간 회의실 리그</span></div>'
      + '<div class="ms-lbl" style="margin:12px 0 6px">📊 실시간 회의실 리그 결산 · TOP 3</div>'
      + body
      + '<div class="ms-foot"><span>최고 수익 게스트 · ' + esc(hqDisplayPersonName(best)) + '</span>'
      + '<span>기본 $10,000 + 총수익금 = 총자산</span></div></div>';
  }

  /* ── 🚪 회사 방문하기 — 순위에서 남의 사무실·캐릭터·직급 구경 + 방명록 ──── */
    var vstName;
  function officeAsset(k) {
    if (!k || k === 'default') return ASSETS.room || '';
    return ASSETS['office-' + k] || ASSETS.room || '';
  }
  function rankOf(nm) {
    var rows = LB.rows || [];
    for (var i = 0; i < rows.length; i++) if (String(rows[i].name) === nm) return { i: i, r: rows[i] };
    return null;
  }
  /* ── 🏆 순위 기준 = 총순자산(현금 + 예금 − 대출 + 보유 자산가치) ──────────
     · 창업비·사무실·AI 팀원·가구·교본은 '지출'이 아니라 '자산'으로 되돌려 계산한다.
     · 내 지갑은 예금·대출까지 정확히, 다른 사람은 서버에 공개된 값(현금·회사·사무실·
       팀원·가구)으로 계산한다. */
  function crewValueByName(nm) {
    var v = 0;
    CREW.forEach(function (c) { if (c.nm === nm) v += hqNum(c.price); });
    return v;
  }
  function furnValueByName(nm) {
    var v = 0;
    FURN.forEach(function (f) { if (f.nm === nm) v += hqNum(f.price); });
    return v;
  }
  function assetValueOf(r) {
    var v = 0;
    if (!r) return 0;
    /* 창업비(회사 설립비)는 무형 자산이라 계상하지 않는다 — 대신 사무실·AI 팀원·가구가 자산 */
    var t = rowAssetTable(r);
    v += t.off;                                        /* 사무실 매각가(70%) */
    v += t.crew;                                       /* 팀원 몸값(_crew 우선 · 없으면 이름 기본가) */
    String(r.furniture || '').split('|').forEach(function (n) { if (n) v += furnValueByName(n); });
    v += t.meet;                                       /* 전용 회의실 매각가(70%) */
    v += t.car;                                        /* 차량 잔존가 */
    return Math.round(v * 100) / 100;
  }


/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-race-reset]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    /* 🛡️ P1 (2026-11-30) — 서버·지갑을 지우는 버튼은 실행 직전에 관리자임을 다시 확인한다 */
    if (!shopIsAdmin()) { hqToast('👑 관리자 모드에서만 대회를 초기화할 수 있습니다', 'warn'); return; }
    if (b.getAttribute('data-armed') === '1') {
      b.removeAttribute('data-armed'); b.classList.remove('on');
      raceResetNow(raceScope());
      return;
    }
    b.setAttribute('data-armed', '1'); b.classList.add('on');
    hqToast(raceScope() === 'all'
      ? '🔴 한 번 더 누르면 실행 — 서버 순위표 전원과 게스트 정보(지갑·회사·캐릭터·팀원)까지 모두 삭제합니다. 되돌릴 수 없습니다'
      : '🟢 한 번 더 누르면 실행 — 서버 순위표 전원을 $10,000 로 되돌립니다(캐릭터·회사·아이템 유지)', 'warn');
    setTimeout(function () { b.removeAttribute('data-armed'); b.classList.remove('on'); }, 4000);
  });
  SEASON_KEY = 'ckq-hq-season-v1';
  START_MARK = '[대회 시작]';
  /* ⚖️ 대회 초기화 범위 — 이 기기에 기억한다(기본 = 순위만, 게스트 정보는 남긴다) */
  RACE_SCOPE_KEY = 'ckq.race.scope';
  try { RACE_SCOPE = localStorage.getItem(RACE_SCOPE_KEY) === 'all' ? 'all' : 'rank'; } catch (e) { RACE_SCOPE = 'rank'; }
  try { paintRaceScope(); } catch (e) {}
document.addEventListener('click', function (e) {
    var tg = e.target.closest ? e.target.closest('[data-race-scope-tg]') : null;
    if (!tg) return;
    e.preventDefault(); e.stopPropagation();
    if (!shopIsAdmin()) { hqToast('👑 관리자 모드에서만 초기화 범위를 고를 수 있습니다', 'warn'); return; }
    RACE_SCOPE = (raceScope() === 'all') ? 'rank' : 'all';
    try { localStorage.setItem(RACE_SCOPE_KEY, RACE_SCOPE); } catch (e2) {}
    paintRaceScope();
    hqToast(RACE_SCOPE === 'all'
      ? '🔴 게스트 정보까지 삭제 — 🏁 대회 초기화가 지갑·회사·캐릭터·팀원까지 지웁니다'
      : '🟢 순위만 초기화 — 캐릭터·회사·아이템은 그대로 두고 전원 $10,000 으로', RACE_SCOPE === 'all' ? 'warn' : 'ok');
  });
  ADM_RACE = { pick: null };
  SIM_BUY_BUFFER = 1500;
  RACE_ABIL_KEY = 'ckq.race.abil.v1';
  RACE_PLAYS = ['공격·추세', '공격·스윙', '균형 (분산)', '보수 (저점 매수)', '모멘텀 추종', '역추세 반등'];
document.addEventListener('change', function (e) {
    var cb = e.target.closest('[data-race-emp]');
    if (!cb) return;
    if (!ADM_RACE.pick) { ADM_RACE.pick = {}; HQ_SIM_ORDER.forEach(function (x) { ADM_RACE.pick[x] = true; }); }
    ADM_RACE.pick[cb.getAttribute('data-race-emp')] = !!cb.checked;
    var lab = cb.closest('label');
    if (lab) lab.classList.toggle('on', !!cb.checked);
    var c = document.querySelector('[data-race="count"]');
    if (c) c.innerHTML = '<b>' + racePickedList().length + '</b>명 / ' + HQ_SIM_ORDER.length + '명 선택';
  });
document.addEventListener('click', function (e) {
    var all = e.target.closest('[data-race-all]'), none = e.target.closest('[data-race-none]');
    if (all || none) {
      e.preventDefault(); e.stopPropagation();
      ADM_RACE.pick = {};
      HQ_SIM_ORDER.forEach(function (x) { ADM_RACE.pick[x] = !!all; });
      paintAdmRace();
      return;
    }
    var b = e.target.closest('[data-race-start]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (!adminMode()) { hqToast('👑 관리자 모드에서만 대회를 시작할 수 있습니다', 'warn'); return; }
    if (b.getAttribute('data-armed') === '1') {
      b.removeAttribute('data-armed'); b.classList.remove('on');
      raceStartNow();
      return;
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-race-start][data-armed],[data-race-reset][data-armed]'), function (x) {
      x.removeAttribute('data-armed'); x.classList.remove('on');
    });
    b.setAttribute('data-armed', '1'); b.classList.add('on');
    var cur = raceSeason(), on = racePickedList();
    hqToast('🏁 한 번 더 누르면 시즌 ' + (cur.n + 1) + ' 시작 — 참가 ' + (on.length + 1) + '명(나 포함) · 전원 $10,000 출발 · 순위표를 새로 엽니다', 'warn');
    setTimeout(function () { b.removeAttribute('data-armed'); b.classList.remove('on'); }, 4000);
  });
document.addEventListener('click', function (e) {
    var pm = e.target.closest('[data-sim-months]');
    if (pm) {
      e.preventDefault(); e.stopPropagation();
      ADM_SIM.months = hqNum(pm.getAttribute('data-sim-months')) || 3;
      paintAdmSim();
      return;
    }
    var run = e.target.closest('[data-sim-run]');
    if (run) { e.preventDefault(); e.stopPropagation(); runAdmSim(); return; }
  });
document.addEventListener('change', function (e) {
    var em = e.target.closest ? e.target.closest('[data-sim-emp]') : null;
    if (!em) return;
    var nm = em.getAttribute('data-sim-emp');
    ADM_SIM.pick = ADM_SIM.pick || {};
    HQ_SIM_ORDER.forEach(function (x) { if (!(x in ADM_SIM.pick)) ADM_SIM.pick[x] = true; });
    ADM_SIM.pick[nm] = !!em.checked;
    paintAdmSim();
  });
  BSLIVE_MIN_KEY = 'ckq.bslive.min';
document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-bslive-tgl]');
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    setBsLiveMin(!bsLiveMin());
  });
  _paintShop0 = paintShop;
paintShop = function () {
    _paintShop0.apply(null, arguments);
    var tier = nameTier(lbName(), shopPnl(), SHOP.company);
    Array.prototype.forEach.call(document.querySelectorAll('[data-tier]'), function (el) {
      var top = (LB.rows && LB.rows[0] && String(LB.rows[0].name) === lbName()) ? '👑 ' : '';
      el.innerHTML = top + '내 직급 <b>' + tier + '</b> · '
        + (tierFixed(lbName()) ? '관리자 · 일급 지급 제외'
            : (SHOP.company ? '대표 · 일급 지급 제외(회사 수익으로 보상)' : '일급 <b>' + hqUSD(myDailyPay()) + '</b>/일'))
        + (SHOP.company ? ' · 🏢 ' + esc(String(SHOP.company)) : '')
        + (crewCount() ? ' · 👥 ' + crewCount() + '명' : '');
    });
    try { paintCrew(); paintOffice(); paintCompany(); paintBooks(); paintFurn(); } catch (e) {}
    try { paintStaffRoomLocks(); } catch (e) {}      /* 🔒 비서·고문 미고용이면 비서실·전략실 잠금 표시 */
    try { paintBank(); } catch (e) {}
    try { paintAccessLog(); } catch (e) {}
    try { paintSlots(); } catch (e) {}
    try { paintGrRoom(); } catch (e) {}
    try { paintAdminDash(); } catch (e) {}
    try { paintShopPrev(); } catch (e) {}
  };
  vstName = '';
});
