/* ChoKo QUANT 가상사옥 — hq_talent_visit
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   인재가치/기업가치 · 방명록 · 스카우트 · 옷장 · 면담 · 교본 · 아이템 · 가구 · 캐릭터 삭제
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* 🧥 옷장 구경 — 지금 열린 옷장의 주인(성별·착장)과 '입어보는 중' 의상 (2026-12-01) */
    var WRD_CTX;
  /* 🩷 2026-12-01 IMG_3369 — 초코 대표 전신·프로필 썸네일을 새 분홍 정장 컷으로 교체.
     · 위쪽 회사방문 전신(#vstHero) = choko-pink-full · 아래쪽 프로필 정사각 썸네일(#vstAv) = choko-pink-thumb
     · 대회의실 배경(7인 보드룸 이미지)은 건드리지 않는다. */
    var CHOKO_PINK;
  function chokoPinkSrc(nm, kind) {
    if (!CHOKO_PINK) return '';
    if (String(nm == null ? '' : nm).trim() !== '초코') return '';
    return kind === 'thumb' ? CHOKO_PINK.thumb : CHOKO_PINK.full;
  }
  /* ══ 💼 인재가치 = 영입한 팀원 · 비서 · 고문 몸값(price) × 50% (#32329·#32345) ══════════ */
  function crewAssetMine() {
    var v = 0;
    (SHOP.crew || []).forEach(function (k) { v += crewValue(k); });
    return Math.round(v * 100) / 100;
  }
  function crewAssetOfRow(r) {
    /* 🧮 2026-12-01 — 팀원 몸값도 **한 기준표**(rowCrewValue): _crew(레벨 포함 공개값) → 시뮬 원장
       → 이름 기본가 순. 인재가치(50%)와 기업가치·총순자산이 모두 이 값을 본다. */
    var v = 0;
    if (typeof rowCrewValue === 'function') v = rowCrewValue(r);
    else String((r && r.crew_names) || '').split('|').forEach(function (n) { if (n) v += crewValueByName(n); });
    return Math.round(v * 100) / 100;
  }
  function secPriceById(id) {
    var p = 0;
    try { SEC.forEach(function (s) { if (String(s.id) === String(id)) p = hqNum(s.price); }); } catch (e) {}
    return p;
  }
  function advPriceById(id) {
    var p = 0;
    try { ADV.forEach(function (a) { if (String(a.id) === String(id)) p = hqNum(a.price); }); } catch (e) {}
    return p;
  }
  function talentValueMine() {
    var v = crewAssetMine();
    try {
      var secRoster = typeof hqSecRoster === 'function' ? hqSecRoster() : [mySec()].filter(Boolean);
      secRoster.forEach(function (s) { v += hqNum(s.price); });
    } catch (e) {}
    try { advHired().forEach(function (a) { v += hqNum(a.price); }); } catch (e) {}
    return Math.round(v * 50) / 100;
  }
  function talentValueOfRow(r) {
    var v = crewAssetOfRow(r), cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    if (cs._sec && cs._sec.id) v += secPriceById(cs._sec.id);
    if (cs._adv && typeof cs._adv === 'object') Object.keys(cs._adv).forEach(function (id) { v += advPriceById(id); });
    return Math.round(v * 50) / 100;
  }
  /* 기업가치 = 총순자산(사무실 70 · 회의실 70 · 차량 포함) − 팀원 자산(100%) + 인재가치(50%) */
  function companyValueOf(r) {
    if (!r) return 0;
    var v = rowNet(r) - crewAssetOfRow(r) + talentValueOfRow(r);
    return Math.max(5000, Math.round(v));
  }
  /* 🛠️ P0-5 (2026-11-30) — 타사 지분(5~49%·계열사) 평가액을 내 자산에 넣는다.
     · 5~49% 지분 = 기업가치 × 내 지분% (산 값과 같은 기준)
     · 51% 이상(계열사) = 기업가치 전액을 그룹 자산으로 편입 — 예전 ck6GroupNet() 이 따로 더하던 값이다.
     · 자기 회사는 살 수 없으므로 순환 계산(내 순자산 → 내 기업가치)은 일어나지 않는다. */
  function equityValueMine() {
    var v = 0, me = lbName();
    try {
      var m = (SHOP.equity && typeof SHOP.equity === 'object') ? SHOP.equity : {};
      Object.keys(m).forEach(function (n) {
        var e = m[n];
        var pct = hqNum(e && e.pct);
        if (!(pct > 0) || String(n) === me) return;
        var val = hqNum(e && e.val) || ck6Valuation(String(n));
        v += (pct >= 51) ? val : val * pct / 100;
      });
    } catch (e) {}
    return Math.round(v * 100) / 100;
  }
  /* 2026-12-01 — 매각 규칙과 총순자산을 맞춘다: 보유한 유료 사무실 **전부** + 보유한 전용 회의실을 자산으로 계상.
     (사무실을 사면 현금↓·자산↑로 총순자산이 그대로, 팔면 70%만 돌아와 30%만 줄어든다) */
  function officeAssetValueMine() {
    /* 사무실 자산 = 매각가(구매가 70%) — 팔면 이 값이 그대로 현금이 되므로 총순자산이 보존된다 */
    var v = 0;
    try {
      OFFICES.forEach(function (o) {
        if (o.k === 'default' || o.k === 'garage') return;
        if (officeOwned(o.k)) v += sell70(o.price);
      });
    } catch (e) {}
    return Math.round(v * 100) / 100;
  }
  function meetAssetValueMine() {
    var v = 0;
    try {
      if (typeof MEET_ROOMS !== 'undefined' && MEET_ROOMS) {
        MEET_ROOMS.forEach(function (r) { if (meetRoomOwned(r.k)) v += sell70(r.price); });
      }
    } catch (e) {}
    return Math.round(v * 100) / 100;
  }
  /* 다른 사람 화면(회사 방문)에 공개할 내 전용 회의실 정보 */
  function meetPublish() {
    var owned = [], v = 0;
    try {
      if (typeof MEET_ROOMS !== 'undefined' && MEET_ROOMS) {
        MEET_ROOMS.forEach(function (r) { if (meetRoomOwned(r.k)) { owned.push(r.k); v += sell70(r.price); } });
      }
    } catch (e) {}
    var cur = null;
    try { cur = meetRoom(); } catch (e) {}
    return { k: cur ? cur.k : (owned[owned.length - 1] || ''), nm: cur ? cur.nm : '', owned: owned,
             v: Math.round(v * 100) / 100 };
  }
  function assetValueMine() {
    var v = 0;
    v += officeAssetValueMine();
    v += meetAssetValueMine();
    (SHOP.crew || []).forEach(function (k) { v += crewValue(k); });
    FURN.forEach(function (f) { if (furnHave(f.k)) v += hqNum(f.price); });
    BOOKS.forEach(function (b) { if (bookHave(b.k)) v += hqNum(b.price); });
    try { v += motorsValue(); } catch (e) {}          /* 5차 — 보유 차량 잔존가(78%) */
    try { v += equityValueMine(); } catch (e) {}      /* P0-5 — 타사 지분·계열사 평가액 */
    return Math.round(v * 100) / 100;
  }
  /* 📈 주식평가액 — 검색기 '🏢 회의실 가상투자'(같은 오리진 ckq.hq.invest.v1)의 보유 평가액.
     · 회의실 지갑과 같은 사람(o.name)의 기록만 읽고, 가격은 배포된 스캔 스냅샷(CKQ_SCAN) → 없으면 매입가.
     · 읽기만 한다 — 검색기의 파일·저장소를 고치지 않는다. */
  function hqScanPrice(t) {
    /* 🛠️ 2026-11-30 — hq/ckq_market.js 가 최신 가격(CKQ_MARKET.tickers)을 주면 그걸 먼저 쓴다
       (검색기·회의실이 같은 종가로 평가되도록). 없으면 배포된 CKQ_SCAN 스냅샷 → 매입가. */
    try {
      var M = window.CKQ_MARKET;
      if (M && M.tickers && M.tickers[t]) {
        var mp = Number(String(M.tickers[t].p == null ? '' : M.tickers[t].p).replace(/,/g, ''));
        if (isFinite(mp) && mp > 0) return mp;
      }
    } catch (e) {}
    var S = window.CKQ_SCAN;
    if (!S || !S.tickers || !S.tickers[t]) return null;
    var p = Number(String(S.tickers[t].p == null ? '' : S.tickers[t].p).replace(/,/g, ''));
    return (isFinite(p) && p > 0) ? p : null;
  }
  function hqInvestVal(name) {
    var o = null;
    try { o = JSON.parse(localStorage.getItem('ckq.hq.invest.v1') || 'null'); } catch (e) { o = null; }
    if (!o || !o.positions || typeof o.positions !== 'object') return 0;
    var nm = String(name == null ? lbName() : name);
    if (o.name && String(o.name) !== nm) return 0;        /* 다른 사람 기록이면 계산하지 않는다 */
    var mv = 0;
    Object.keys(o.positions).forEach(function (t) {
      var p = o.positions[t] || {}, q = hqNum(p.q), avg = hqNum(p.avg);
      if (!(q > 0)) return;
      var px = hqScanPrice(t);
      if (px == null) px = avg;
      mv += q * px;
    });
    return Math.round(mv * 100) / 100;
  }
  /* 내 총순자산 — 현금 + 예금 − 대출 + 주식평가액 + 자산가치 (순위표와 같은 식) */
  function hqTotalNet() {
    return Math.round((bankNetWorth() + hqInvestVal() + assetValueMine()) * 100) / 100;
  }
  /* ── 📊 순위 기준 = 총순자산(현금 + 예금 − 대출 + 주식평가액 + 자산가치) ──────
     · 순위표·전광판·벽 TV·모바일 밴드·게스트룸·관리자 창이 모두 이 함수 하나를 쓴다.
     · 내 지갑은 예금·대출·투자평가까지 정확히, 다른 사람은 서버에 공개된 같은 칸으로 계산한다. */
  function rowNet(r) {
    if (!r) return 0;
    var nm = String(r.name == null ? '' : r.name);
    if (nm === lbName()) return hqTotalNet();
    var sd = hqStaffOf(nm);
    if (sd && sd.net != null) return hqNum(sd.net);
    return Math.round((hqNum(r.balance) + hqNum(r.deposit) - hqNum(r.loan)
      + hqNum(r.invest_val) + assetValueOf(r)) * 100) / 100;
  }
  function openVisit(nm) {
    var m = document.getElementById('vstModal');
    if (!m) return;
    vstName = nm;
    var hit = rankOf(nm);
    var r = hit ? hit.r : { name: nm, balance: 0, pnl: 0, outfits_count: 0 };
    var tier = nameTier(nm, r.pnl, r.company);
    var onm = String(r.office || 'default');
    var onmKo = '오션뷰 대회의실';
    for (var i = 0; i < OFFICES.length; i++) if (OFFICES[i].k === onm) onmKo = OFFICES[i].nm;
    document.getElementById('vstShot').src = officeAsset(onm);
    var av = document.getElementById('vstAv');
    av.src = chokoPinkSrc(nm, 'thumb') || ASSETS[r.look] || ASSETS.gm_black || ASSETS.room || '';
    /* 🧍 오른쪽 전신 실사 — 창업한 회사만 (미창업 사원은 없음). 현재 착장 그대로. */
    try {
      var heroEl = document.getElementById('vstHero');
      if (heroEl) {
        var hasCoHero = !!String(r.company || '');
        var pinkFull = chokoPinkSrc(nm, 'full');
        heroEl.innerHTML = !hasCoHero ? ''
          : (pinkFull
              ? '<span class="vst-hero"><span class="wear-box"><img class="vh-body" src="' + escAttr(pinkFull) + '" alt="' + escAttr(nm + ' 전신') + '"></span></span>'
              : holoFigureHTML(lookPartsOf(r), { cls: 'vst-hero', imgCls: 'vh-body', alt: nm + ' 전신' }));
        heroEl.hidden = !hasCoHero;
      }
    } catch (e) { try { console.error('vstHero', e); } catch (_) {} }
    /* 🏢 2026-11-30 — 회사가 없는 사람은 '대표'가 아니다. 초코퀀트(회장 박지훈) 소속 사원으로 표기한다. */
    var hasCoVst = !!String(r.company || '');
    var rankTxt = isChairRow(r) ? '순위 제외' : (hit ? (hit.i + 1) + '위' : '—');
    document.getElementById('vstName').textContent = hqDisplayPersonName(nm);
    document.getElementById('vstSub').textContent = hasCoVst
      ? ('🏢 ' + r.company + ' · ' + (tier === '회장' || tier === '대표' ? tier : tier + ' · ' + rankTxt))
      : ('초코퀀트 · ' + tier + ' · 미창업 · ' + rankTxt);
    document.getElementById('vstTier').textContent = (hasCoVst ? nameTier(nm, r.pnl, r.company) : '🏢 미창업 · 초코퀀트 소속')
      + (hit && hit.i === 0 ? ' · 👑 1위' : '');
    var sd = hqStaffOf(nm);
    var crewNames = String(r.crew_names || '') || (sd ? (sd.staff || []).join('·') : '');
    try { window.__vstCtx = { nm: nm, row: r }; } catch (e) {}   /* 9차-e — 팀원 상세 팝업이 '누구 회사'인지 안다 */
    var furnNames = String(r.furniture || '') || (sd ? (sd.furn || []).join('·') : '');
    var pnlNote = String(r.note || '') || (sd ? sd.note : '');
    /* 📊 2026-12-01 #34880 — note 의 '총순자산 $X' 는 **그 행을 쓴 시점**의 값이라, 지금 기준표로
       다시 계산한 총순자산(바로 위 카드·순위표)과 다르게 보였다. 저장 문자열은 그대로 두고
       화면에 보일 때만 현재 값으로 맞춘다 — 한 화면에 두 개의 총순자산이 뜨지 않게. */
    try {
      var netNow = hqUSD(rowNet(r));
      pnlNote = pnlNote.replace(/총순자산\s*\$[\d,\.]+/g, function () { return '총순자산 ' + netNow; });
    } catch (e) {}
    var playNote = sd ? sd.play : '';
    var oGrade = onm === 'garage' ? '🏚️ 창업 단칸방' : (onm === 'default' ? '🏛️ 대회의실' :
      (onm === 'salon' ? '🏛️ 최상급 살롱' : (onm === 'wall' ? '📈 월가 플로어' : (onm === 'cyber' ? '⚡ 사이버 커맨드' : '🌇 스카이'))));
    document.getElementById('vstCells').innerHTML =
      '<div class="vst-cell main vst-net"><span>📊 총순자산 <i class="vst-go-i">현금+예금−대출+주식+자산</i></span><b>'
      + hqSigned(rowNet(r)) + '</b></div>'
      + '<div class="vst-cell main"><span>총수익금</span><b>' + hqSigned(r.pnl) + '</b></div>'
      + '<div class="vst-cell main"><span>현재 잔액</span><b>' + hqUSD(r.balance) + '</b></div>'
      + '<div class="vst-cell"><span>🏦 예금 · 💳 대출</span><b>' + hqUSD(r.deposit) + ' · ' + hqUSD(r.loan) + '</b></div>'
      + '<div class="vst-cell main"><span>' + (hasCoVst ? '대표 직급' : '🎖️ 직급 · 소속') + '</span><b>'
      + (hasCoVst ? nameTier(nm, r.pnl, r.company) : nameTier(nm, r.pnl, '') + ' · 🏢 초코퀀트') + '</b></div>'
      + '<div class="vst-cell main vst-go' + (canScoutNow() ? '' : ' locked') + '" data-vst-scout="' + escAttr(nm) + '" role="button" tabindex="0"'
      + ' title="' + (canScoutNow() ? '고용 중인 AI 팀원 명단 · 스카웃 창 열기' : '회사 설립 후 스카우트할 수 있습니다') + '">'
      + '<span>AI 팀원 · 사무실 <i class="vst-go-i">' + (canScoutNow() ? '👥 스카웃 창 ›' : '🔒 스카우트 잠금') + '</i></span><b>'
      + (hqNum(r.staff_count) ? '👥' + hqNum(r.staff_count) + '명' : '👥0명') + ' · ' + oGrade + '</b></div>'
      + '<div class="vst-cell vst-go" data-vst-ward="' + escAttr(nm) + '" role="button" tabindex="0"'
      + ' title="상대 게스트룸 · 옷장 구경 열기"><span>보유 의상 <i class="vst-go-i">🧥 옷장 구경 ›</i></span><b>'
      + hqNum(r.outfits_count) + '벌</b></div>'
      + '<div class="vst-cell"><span>회사</span><b>' + esc(String(r.company || '미창업 · 초코퀀트 소속')) + '</b></div>'
      + '<div class="vst-cell vst-furn"><span>🛋️ 인테리어</span><b>'
      + (furnNames ? furnNames.split('|').map(function (x) { return '<span class="furn-chip">' + esc(x) + '</span>'; }).join('')
                   : (nm === lbName() ? furnBadges() : '<span class="furn-none">아직 구매한 가구가 없습니다</span>'))
      + '</b></div>'
      /* 📜 2026-12-01 #34892 — 팀원이 많아도 카드가 길어지지 않게 목록만 내부 세로 스크롤(.vst-crew-list) */
      + (crewNames ? '<div class="vst-cell main vst-crew"><span>👥 AI 팀원 구경 <i class="vst-go-i">🔍 칩을 누르면 상세</i></span><b><span class="vst-crew-list">'
          + crewNames.split('|').map(function (x) {
              var av = crewFaceByName(crewKeyOfName(x), '') || '';
              return '<span class="furn-chip chip-zoom" data-ck5zoom="crew:' + escAttr(x) + '" role="button" tabindex="0" title="' + escAttr(x) + ' 사진 · 전문 기법 · 성향 · 레벨 · 일급 · 몸값 보기">'
                + (av ? '<img class="chip-av" alt="" loading="lazy" src="' + av + '">' : '🤖') + ' ' + esc(x) + ' <i class="chip-z">🔍</i></span>';
            }).join(' ')
          + '</span></b></div>' : '')
      + (pnlNote ? '<div class="vst-cell main vst-note"><span>📊 수익 구성 · 플레이</span><b>' + esc(pnlNote)
          + (playNote ? '<i>' + esc(playNote) + '</i>' : '') + '</b></div>' : '')
      + (typeof ck6EqCellHTML === 'function' ? ck6EqCellHTML(nm, r) : '')
      /* 🏛️ 2026-12-01 — 전용 회의실(_meet) 보유 시 🏛️ 회의실 구경 · 비서·고문 고용 시 각각 구경 (#34916·#34921·#35022) */
      + (typeof visitRoomButtonsHTML === 'function' ? visitRoomButtonsHTML(nm, r) : '')
      + (typeof visitGarageHTML === 'function' ? visitGarageHTML(nm, r) : '')
      + (typeof visitSecAdvHTML === 'function' ? visitSecAdvHTML(nm, r) : '')
      + '<div class="vst-cell vst-loc"><span>📍 사무실 위치</span><b>' + esc(officeOf(onm).loc) + '</b>'
      + '<a class="vst-map" href="' + naverMap(officeOf(onm).loc) + '" data-map-office="' + onm + '" target="_blank" rel="noopener noreferrer" title="회의실 안 지도 팝업으로 보기">🗺️ 지도 보기</a></div>';
    /* 스카웃 제의 — 상대가 팀원이 있고 내가 회사를 세운 대표(또는 관리자)일 때만 */
    var so = document.getElementById('vstScout');
    if (so) {
      /* 🤝 스카웃 제의 — 인라인 45버튼 대신 '👥 스카웃 창'에서 1:1로 제의한다 */
      var can = hqNum(r.staff_count) > 0;
      so.hidden = !can;
      so.innerHTML = can ? ('<div class="vst-scout-line">💌 스카우트 <em>팀원·비서·고문을 한 창에서 — 사진·전문 기법·연봉을 보고 1:1로 제의합니다</em></div>'
        + (canScoutNow()
            ? '<button type="button" class="vst-scout-open" data-vst-scout="' + escAttr(nm) + '">💌 스카우트 창 열기 — 👥 AI 팀원 · 💼 전담 비서 · 🎯 전략 고문</button>'
            : '<button type="button" class="vst-scout-open locked" data-vst-scout="' + escAttr(nm) + '" aria-disabled="true">🔒 회사 설립 후 스카우트 가능</button>')) : '';
    }
    var inp = document.getElementById('vstNoteIn');
    if (inp) inp.value = '';
    try { paintVstNotes(); } catch (e) {}
    /* ⚔️ 친구 1:1 수익률 배틀 신청 — 내 회사 화면에서는 숨긴다 */
    var vb = document.getElementById('vstBattle');
    if (vb) {
      vb.innerHTML = (nm === lbName()) ? '' :
        '<div class="vb-h">⚔️ 1:1 수익률 배틀 <em>$500 · 7일 총수익률</em></div>'
        + '<button type="button" class="vb-b" data-battle="' + escAttr(nm) + '">⚔️ $500 수익률 배틀 신청</button>'
        + '<span class="vb-note">7일 뒤 총수익률이 높은 쪽이 상대 지갑에서 $500을 받습니다 · 회의실에 대결 카드가 등록됩니다</span>';
    }
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }
  function closeVisit() {
    var m = document.getElementById('vstModal');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
    try { hqSyncHist(); } catch (e) {}
  }
  function visitNote() {
    var el = document.getElementById('vstNoteIn');
    var txt = String((el && el.value) || '').replace(/\s+/g, ' ').trim();
    if (!txt) { hqToast('축하 메시지를 먼저 적어주세요', 'warn'); return; }
    /* 🛡️ 욕설·비방이 담긴 방명록은 남기지 않는다 */
    if (hqBadWordCheck(txt).blocked) {
      if (el) el.value = '';
      var gg = document.getElementById('vstGuard');
      if (gg) { gg.hidden = false; gg.innerHTML = '🛡️ 욕설·비방이 담긴 방명록은 남길 수 없어요 — 회의실 채팅에 초코가 게임 방법을 안내해 두었습니다.'; }
      hqGuardGuide(true);
      try { paintVstNotes(); } catch (e) {}
      return;
    }
    var me = lbName();
    var line = '[방명록 · ' + me + ' → ' + vstName + '] ' + txt.slice(0, 140);
    var key = (typeof livePerson === 'function') ? livePerson(me, '', (typeof liveLook === 'function' ? liveLook() : null)) : 'me';
    extra.push({ a: key, t: nowLabel(), tag: 'general', kind: 'chat', x: line });
    if (typeof liveInsertRow === 'function') liveInsertRow(line, 'question', me);
    if (typeof render === 'function') render();
    if (typeof updateCounts === 'function') updateCounts();
    if (el) el.value = '';
    try { paintVstNotes(); } catch (e) {}
    hqToast('💬 ' + vstName + ' 님에게 축하 방명록을 남겼습니다 ✓', 'ok');
    /* 🤖 AI 대표(초코·수석 고문·운영팀장 등 시드 회사)는 자기 말투로 한 줄 답글을 단다 */
    try { aiHostReply(vstName, txt.slice(0, 140)); } catch (e) {}
  }

  /* ── 💬 방명록 목록 · 답글 (회사 방문 창 입력창 바로 아래) ────────────────
     · hq_messages 의 '[방명록 · …]' / '[방명록 답글 · …]' 을 그대로 모아 보여 준다.
     · 답글은 원글(작성자+시각)을 키로 묶어 들여쓰기로 붙는다(SHOP.gbr 에 보관). */
  function gbKeyOf(m) { return String(m.a || '') + '|' + String(m.t || '') + '|' + String(m.x || '').slice(0, 40); }
  function gbParse(x) {
    var t = String(x || '');
    var m = t.match(/^\[방명록(?:\s*답글)?\s*·\s*([^\]→←]+?)\s*(?:→|←)\s*([^\]]+)\]\s*([\s\S]*)$/);
    if (!m) return null;
    return { from: m[1].trim(), to: m[2].trim(), text: m[3].trim(), reply: /^\[방명록\s*답글/.test(t) };
  }
  function guestbookEntries(nm) {
    var out = [];
    (extra || []).forEach(function (m) {
      if (!m || !m.x) return;
      var p = gbParse(m.x);
      if (!p) return;
      if (p.to !== nm) return;
      out.push({ from: p.from, to: p.to, text: p.text, t: m.t, key: gbKeyOf(m), reply: p.reply, mine: isMeName(p.from) });
    });
    return out;
  }
  function gbReplies(key) { return ((SHOP.gbr || {})[key] || []); }
  function paintVstNotes() {
    var host = document.getElementById('vstNotes');
    if (!host) return;
    var nm = vstName;
    if (!nm) { host.innerHTML = ''; return; }
    var list = guestbookEntries(nm);
    var head = '<div class="gb-h">💬 ' + esc(hqDisplayPersonName(nm)) + ' 님에게 남긴 방명록 <em>' + list.length + '건 · 실시간</em></div>';
    if (!list.length) {
      host.innerHTML = head + '<div class="gb-empty">아직 방명록이 없습니다 — 첫 축하 메시지를 남겨 보세요 👋</div>';
      return;
    }
    var html = list.slice().reverse().map(function (e) {
      var reps = gbReplies(e.key);
      return '<div class="gb-i' + (e.mine ? ' me' : '') + '">'
        + '<div class="gb-top"><b>' + esc(e.from) + '</b><span>' + esc(e.t || '') + '</span>'
        + '<button type="button" class="gb-reply" data-gbreply="' + escAttr(e.key) + '">💬 답글</button></div>'
        + '<div class="gb-x">' + esc(e.text) + '</div>'
        + (reps.length ? '<div class="gb-reps">' + reps.map(function (r) {
            return '<div class="gb-rep"><b>' + esc(r.from) + '</b>'
              + (r.tier ? '<i class="gb-tier">' + esc(r.tier) + '</i>' : '')
              + ' ' + esc(r.text) + '</div>';
          }).join('') + '</div>' : '')
        + '<div class="gb-form" data-gbform="' + escAttr(e.key) + '" hidden>'
        + '<input type="text" maxlength="120" placeholder="답글 남기기" data-gbin="' + escAttr(e.key) + '">'
        + '<button type="button" data-gbsend="' + escAttr(e.key) + '">등록</button></div>'
        + '</div>';
    }).join('');
    host.innerHTML = head + '<div class="gb-list">' + html + '</div>';
  }
  /* 🤖 그 회사의 AI 대표가 방명록에 답글 — hq-ai 협상 모드(실패 시 자기 말투 폴백) */
  function aiHostReply(host, msg) {
    if (!host || host === lbName()) return;                 /* 내(사람) 회사에는 자동 답글 없음 */
    var sd = hqStaffOf(host);
    if (!sd) return;                                        /* AI 시드 회사만 */
    var rec = guestbookEntries(host);
    var last = rec.length ? rec[rec.length - 1] : null;
    if (!last || last.replied) return;
    var key = last.key;
    var tone = (sd.play || '') + ' ' + (sd.note || '');
    var fb = '감사합니다, ' + lbName() + ' 대표님 — ' + (String(sd.company || host)) + '도 늘 문 열어 두겠습니다. 좋은 말씀 감사히 봤습니다.';
    SHOP.gbr = SHOP.gbr || {};
    SHOP.gbr[key] = (SHOP.gbr[key] || []).concat([{ from: host, tier: '대표', text: fb, t: nowLabel(), ai: 1 }]);
    last.replied = 1;
    shopSave();
    try { paintVstNotes(); } catch (e) {}
    hqNegotiate({
      kind: 'interview', crewName: host, crewSkill: '회사 대표', rank: '대표', lv: 1,
      pnl: hqNum(sd.pnl), loyal: 80, curSalary: 0, newSalary: 0,
      actionType: 'guestbook', companyName: String(sd.company || ''),
      message: '방문객 ' + lbName() + ' 님이 방명록에 이렇게 남겼습니다: "' + msg + '" — 대표님 말투로 1~2문장 답글을 남겨 주세요.',
      decision: null
    }).then(function (d) {
      if (!d || !d.reply) return;
      var arr = SHOP.gbr[key] || [];
      for (var i = arr.length - 1; i >= 0; i--) {
        if (arr[i].from === host && arr[i].ai) { arr[i].text = d.reply; break; }
      }
      shopSave();
      try { if (vstName === host) paintVstNotes(); } catch (e) {}
    });
  }
  function gbReplySend(key) {
    var inp = document.querySelector('[data-gbin="' + (window.CSS && CSS.escape ? CSS.escape(key) : key) + '"]');
    var txt = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim();
    if (!txt) { hqToast('답글 내용을 적어주세요', 'warn'); return; }
    /* 🛡️ 욕설·비방이 담긴 답글은 남기지 않는다 */
    if (hqBadWordCheck(txt).blocked) {
      if (inp) inp.value = '';
      var gg2 = document.getElementById('vstGuard');
      if (gg2) { gg2.hidden = false; gg2.innerHTML = '🛡️ 욕설·비방이 담긴 답글은 남길 수 없어요 — 회의실 채팅에 초코가 게임 방법을 안내해 두었습니다.'; }
      hqGuardGuide(true);
      return;
    }
    var me = lbName(), nm = vstName;
    SHOP.gbr = SHOP.gbr || {};
    SHOP.gbr[key] = (SHOP.gbr[key] || []).concat([{
      from: me, tier: nameTier(me, shopPnl(), SHOP.company),
      text: txt.slice(0, 120), t: nowLabel()
    }]);
    shopSave();
    var line = '[방명록 답글 · ' + me + ' → ' + nm + '] ' + txt.slice(0, 120);
    var k2 = (typeof livePerson === 'function') ? livePerson(me, '', (typeof liveLook === 'function' ? liveLook() : null)) : 'me';
    extra.push({ a: k2, t: nowLabel(), tag: 'general', kind: 'chat', x: line });
    if (typeof liveInsertRow === 'function') liveInsertRow(line, 'question', me);
    if (typeof render === 'function') render();
    paintVstNotes();
    hqToast('💬 답글을 남겼습니다', 'ok');
  }
  

  /* ── 👥 스카웃 창 — 그 회사가 고용 중인 AI 팀원 상세 명단 ──────────────── */
  function crewRowsOf(nm, r) {
    var names = String((r && r.crew_names) || '').split('|').filter(Boolean);
    var sd = hqStaffOf(nm);
    if (!names.length && sd) names = (sd.staff || []).slice();
    var mine = (nm === lbName());
    var out = [];
    if (mine) {
      (SHOP.crew || []).forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
    } else {
      names.forEach(function (n) {
        CREW.forEach(function (c) { if (c.nm === n && out.indexOf(c.k) < 0) out.push(c.k); });
      });
    }
    return out;
  }
  function openScout(nm) {
    var m = document.getElementById('scoutModal');
    if (!m) return;
    var hit = rankOf(nm), r = hit ? hit.r : (hqStaffOf(nm) ? hqStaffRow(hqStaffOf(nm)) : { name: nm, crew_names: '', staff_count: 0 });
    var list = crewRowsOf(nm, r);
    var mine = (nm === lbName());
    var title = document.getElementById('scTitle');
    var sub = document.getElementById('scSub');
    var hasCo = hasCompanyRow(nm);
    var secX = hasCo ? secOfCompany(nm) : null, advX = hasCo ? advOfCompany(nm) : [];
    if (title) title.textContent = nm + ' 님의 ' + (hasCo ? '회사 — 스카우트' : '프로필');
    if (sub) sub.textContent = hasCo
      ? ('👥 AI 팀원 ' + list.length + '명 · 💼 전담 비서 ' + (secX ? '1명' : '미고용') + ' · 🎯 전략 고문 ' + advX.length + '명'
         + ' · ' + (String(r.office || 'default') === 'garage' ? '단칸방' : officeOf(String(r.office || 'default')).nm))
      : ('🏢 회사 미설립 — 스카우트할 팀원·비서·고문이 없습니다');
    var body = document.getElementById('scBody');
    if (!body) return;
    if (!list.length) {
      body.innerHTML = '<div class="sc-sec-h">👥 AI 팀원</div>'
        + '<div class="sc-empty">아직 고용한 AI 팀원이 없습니다.<br><span>아래에서 비서·고문을 스카우트할 수 있습니다.</span></div>'
        + scoutStaffHTML(nm, mine);
    } else {
      var can = !mine;                     /* 회사가 없어도 제안 버튼은 보인다 — 누르면 창업 안내 */
      body.innerHTML =
        (can ? '<div class="sc-sal"><b>💌 스카웃 제의</b><span>연봉(일급) 선택</span>'
          + '<select id="vstSal" class="vst-salsel" aria-label="제시 연봉">'
          + [100, 150, 200, 300].map(function (v) { return '<option value="' + v + '">' + hqUSD(v) + '/일</option>'; }).join('')
          + '</select>'
          + '<input type="number" id="vstSalIn" min="10" step="10" inputmode="numeric" placeholder="$ 직접 입력" aria-label="제시 연봉 직접 입력">'
          + '<em>이적료 = 몸값 × 배율 · 충성도가 낮을수록 성사 · 거절당하면 금액을 올려 다시 제의</em></div>' : '')
        + '<div class="sc-list">' + (function () {
          /* 내 회사는 사람 수만큼 줄을 만들고, 남의 회사는 그 직종 인원(crew_stats.n)만큼 줄을 만든다 */
          var rowsOut = [];
          if (mine) {
            crewPeople().forEach(function (p) { rowsOut.push({ k: p.role, nm: personName(p), single: 0, pid: p.id }); });
          } else {
            list.forEach(function (k) {
              var st0 = crewStatOf(r, k);
              var cnt = Math.max(1, hqNum(st0 && st0.n) || 1);
              var nms = (st0 && Array.isArray(st0.names)) ? st0.names : [];
              for (var i = 0; i < cnt; i++) rowsOut.push({ k: k, nm: nms[i] || '', single: cnt });
            });
          }
          return rowsOut.map(function (row) {
          var k = row.k;
          var c = crewInfo(k) || { k: k, nm: k, em: '🤖', skill: '', price: 0, pay: 0 };
          /* 내 팀원 = 내 지갑 실적 · 남의 회사 = hq_wallets.crew_stats (서버에 저장된 63일 실적) */
          var st = mine ? null : crewStatOf(r, k);
          var pnl = mine ? hqNum((SHOP.crewPnl || {})[k]) : (st ? hqNum(st.pnl) : 0);
          var loy = mine ? Math.round(crewLoyal(k)) : (st ? Math.round(hqNum(st.loyal)) : 80);
          var lv = mine ? crewLevel(k) : (st ? Math.max(1, hqNum(st.lv) || 1) : 1);
          var sal = mine ? crewSalary(k) : (st && st.sal != null ? hqNum(st.sal) : Math.round(c.pay * CREW_PAY_BASE));
          var known = mine || !!st;
          var cls = pnl > 0 ? 'up' : (pnl < 0 ? 'dn' : 'zero');
          return '<div class="sc-row">'
            + personPhotoHTML('crew', c.nm, (row.nm || ''),
                { src: crewPhotoOf(c.k, row.nm, mine ? row.pid : ''),
                  cls: 'sc-ph', alt: (row.nm || c.nm) + ' 초상화', title: (row.nm ? row.nm + ' · ' : '') + c.nm + ' 전신 사진 · 상세 보기',
                  fallback: '<span class="sc-ph">' + c.em + '</span>' })
            + '<span class="sc-nm"><b>' + c.em + ' ' + (row.nm ? '👤 ' + esc(row.nm) + ' · ' : '') + c.nm
            + (row.single > 1 ? ' <i class="sc-lv">' + row.single + '명 중 1명</i>' : '')
            + (lv > 1 ? ' <i class="sc-lv">Lv.' + lv + '</i>' : '') + '</b>'
            + '<i>🎯 ' + (c.skill || '전문 기법 미공개') + '</i>'
            + (mine ? crewBookBadges(k, 'sc')
                    : ((st && ((st.bgs && st.bgs.length) || st.bg))
                        ? '<span class="crew-bks">' + ((st.bgs && st.bgs.length) ? st.bgs : [st.bg]).filter(function (b) { return bookInfo(b); })
                            .slice(0, CREW_BOOK_MAX).map(function (b) { return '<b class="crew-bk sc">📘 ' + esc(bookName(b)) + '</b>'; }).join('') + '</span>'
                        : ''))
            + '<i>몸값 ' + hqUSD(mine ? crewValue(k) : c.price) + ' · 연봉 ' + hqUSD(sal) + '/일</i>'
            + '<i class="sc-ret">' + crewTendText(row.pid || k) + ' · 📈 ' + (mine
                ? personRetText(personById(row.pid) || resolvePerson(k))
                : (st && st.ret && hqNum(st.ret.n)
                    ? ('최고 ' + pctTxt(st.ret.best) + ' · 평균 ' + pctTxt(st.ret.avg) + ' · 최하 ' + pctTxt(st.ret.worst))
                    : '최고 — · 평균 — · 최하 —')) + '</i></span>'
            + '<span class="sc-pnl"><em>누적 수익</em>'
            + '<b class="' + cls + '">' + (known ? hqSigned(pnl) : '<i>집계 전</i>') + '</b></span>'
            + scLoyCellHTML(loy)
            + (can ? '<span class="sc-b"><button type="button" class="sc-offer" data-scout="' + c.k + '" data-mult="1.5">💌 스카웃 제의</button></span>' : '')
            + '</div>';
          }).join('');
        })() + '</div>'
        + scoutStaffHTML(nm, mine);
    }
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }

  /* 💼 전담 비서 · 🎯 전략 고문 섹션 — 스카우트 창 안에서 팀원과 같은 창에서 제의한다(9차-c)
     ❤️ 12차 — AI 팀원과 **같은 충성심 게이지**(40% 이하 🔥 이직 유력)를 달고,
     충성심이 낮을수록 이적료가 싸고 스카우트 성사율이 올라간다(crew_stats._sec / _adv 공개값). */
  function scLoyCellHTML(loy) {
    var l = staffLoyClamp(loy);
    var cls = staffLoyFire(l) ? '' : (l < 60 ? 'mid' : 'cool');
    var fire = staffLoyFire(l) ? '<span class="sc-fire">🔥 이직 유력</span>' : '';
    return '<span class="sc-loy ' + cls + '"><em>충성심 ' + fire + '</em><b>' + l + '%</b>'
      + '<span class="sc-loy-g"><i style="width:' + Math.max(2, Math.min(100, l)) + '%"></i></span></span>';
  }
  function scoutStaffHTML(nm, mine) {
    if (!hasCompanyRow(nm)) return '';       /* 미창업 — 비서·고문 섹션 없음 */
    var ok = canScoutNow(), out = '';
    var hit0 = rankOf(nm), r0 = hit0 ? hit0.r : (hqStaffOf(nm) ? hqStaffRow(hqStaffOf(nm)) : null);
    var sec = mine ? mySec() : secOfCompany(nm);
    var advs = mine ? advHired() : advOfCompany(nm);
    out += '<div class="sc-sec-h">💼 전담 비서 <i>현재 근무 중 · ❤️ 충성심</i></div>';
    if (sec) {
      var mysec = mySec();
      var sLoy = mine ? secLoyal() : pubSecLoyal(r0, sec);
      var sMul = staffScoutFeeMul(1.5, sLoy);
      var sFee = Math.round(sec.price * sMul);
      out += '<div class="sc-row sc-row-staff">'
        + personPhotoHTML('sec', sec.id, '', { cls: 'sc-ph sc-ph-staff', alt: sec.nm + ' 실사',
            title: sec.nm + ' 전신 사진 · 등급 · 상세 보기', fallback: '<span class="sc-ph sc-ph-staff">💼</span>' })
        + '<span class="sc-nm"><b>' + esc(sec.nm) + ' <span class="g5 g5-' + esc(sec.grade) + '">' + esc(sec.grade) + '급</span></b>'
        + '<i>' + esc(sec.role) + '</i>'
        + '<i>🎀 ' + esc(sec.taste) + ' · ' + esc(sec.abil) + '</i>'
        + '<span class="hs-buff">' + esc(secBuffText(sec)) + '</span>'
        + '<i>고용가 ' + hqUSD(sec.price) + ' · 급여/일 ' + hqUSD(sec.pay) + '</i></span>'
        + '<span class="sc-pnl"><em>이적료</em><b>' + hqUSD(sFee) + '</b><i>×' + sMul.toFixed(2) + '</i></span>'
        + scLoyCellHTML(sLoy)
        + '<span class="sc-b">' + (mine || !ok
            ? '<button type="button" class="sc-offer ghost" disabled>' + (mine ? '내 비서' : '🔒 잠금') + '</button>'
            : '<button type="button" class="sc-offer" data-scout-sec="' + esc(nm) + '">💌 스카우트</button>') + '</span>'
        + '</div>';
    } else {
      out += '<div class="sc-empty">전담 비서가 없습니다.</div>';
    }
    out += '<div class="sc-sec-h">🎯 전략 고문 <i>' + advs.length + '명 전원 · ❤️ 충성심</i></div>';
    if (!advs.length) out += '<div class="sc-empty">모신 전략 고문이 없습니다.</div>';
    advs.forEach(function (a) {
      var hired = advState().list.indexOf(a.id) >= 0;
      var aLoy = mine ? advLoyal(a.id) : pubAdvLoyal(r0, a);
      var aMul = staffScoutFeeMul(1.3, aLoy);
      out += '<div class="sc-row sc-row-staff">'
        + personPhotoHTML('adv', a.id, '', { cls: 'sc-ph sc-ph-staff', alt: a.nm + ' 실사',
            title: a.nm + ' 전신 사진 · 등급 · 상세 보기', fallback: '<span class="sc-ph sc-ph-staff">🎯</span>' })
        + '<span class="sc-nm"><b>' + esc(a.nm) + ' <span class="g5 g5-' + esc(advGrade(a)) + '">' + esc(advGrade(a)) + '급</span></b>'
        + '<i>' + esc(a.role) + ' · ' + esc(a.field) + '</i>'
        + '<i>🎀 ' + esc(a.taste) + ' · ' + esc(a.pers) + '</i>'
        + '<span class="hs-buff">' + esc(advBuffText(a)) + '</span></span>'
        + '<span class="sc-pnl"><em>이적료</em><b>' + hqUSD(Math.round(a.price * aMul)) + '</b><i>×' + aMul.toFixed(2) + '</i></span>'
        + scLoyCellHTML(aLoy)
        + '<span class="sc-b">' + (hired || !ok
            ? '<button type="button" class="sc-offer ghost" disabled>' + (hired ? '재임 중' : '🔒 잠금') + '</button>'
            : '<button type="button" class="sc-offer" data-scout-adv="' + esc(nm) + ':' + esc(a.id) + '">💌 스카우트</button>') + '</span>'
        + '</div>';
    });
    return out;
  }

  /* ── 🧥 옷장 구경 — 상대 아바타가 오션뷰 홀로그램 단상 위에 + 내가 없는 의상 ── */
  function lookPartsOf(r) {
    /* 🧥 2026-11-29 — 대표가 옷을 갈아입으면 회사 방문 히어로 전신에도 그대로 반영된다.
       서버(crew_stats._outfit)에 공개된 현재 착장이 1순위, 없으면 옛 방식(look 문자열)으로 폴백. */
    var o = (r && r.crew_stats && r.crew_stats._outfit) || null;
    if (o && o.fit) {
      return { sex: lookSexOf(o), fit: outfitOf(o.fit) ? o.fit : 'black',
               acc: ACC_ART[o.acc] ? o.acc : 'none', face: String(o.face || '1') };
    }
    var lk = String((r && r.look) || '');
    var sex = lookSexOf({ look: lk });       /* gf- = 여 · gm- = 남 (#35064 — 내 성별로 덮지 않는다) */
    var fit = lk.replace(/^g[fm]-/, '') || 'black';
    if (!outfitOf(fit)) fit = 'black';
    return { sex: sex, fit: fit, acc: 'none', face: '1' };
  }
  function openWardrobe(nm) {
    var m = document.getElementById('wrdModal');
    if (!m) return;
    var hit = rankOf(nm), r = hit ? hit.r : (hqStaffOf(nm) ? hqStaffRow(hqStaffOf(nm)) : { name: nm, outfits_count: 0, look: '' });
    var look = lookPartsOf(r);
    var sexKey = lookSexOf(look);       /* 옷장 주인의 성별 그대로 (#34687 · #35064) */
    /* 🧥 2026-12-01 #34687·#34696·#34703 — 옷장 주인(초코 등)의 성별·착장을 기억해 둔다.
       예전에는 카드의 '미리 입어보기'가 상점 버튼(data-try → shopTry)까지 타서 **내 캐릭터**의
       옷을 바꿔 버렸다(내 성별 m 으로 렌더 → 여성 옷장에서 남자옷이 보임). */
    WRD_CTX = { nm: nm, look: { sex: sexKey, fit: look.fit, acc: look.acc, face: look.face }, try: '' };
    var t = document.getElementById('wrdTitle'), sub = document.getElementById('wrdSub');
    if (t) t.textContent = nm + ' 님의 옷장';
    if (sub) sub.textContent = '보유 의상 ' + hqNum(r.outfits_count) + '벌 · 게스트룸 오션뷰 단상';
    var mineMissing = OUTFITS.filter(function (o) { return !shopOwned(o.k); });
    var body = document.getElementById('wrdBody');
    if (!body) return;
    body.innerHTML =
      '<div class="wrd-top">'
      + '<div class="wrd-holo">' + holoBodyHTML(look, { tag: 'HOLO STAGE · ' + nm }) + '</div>'
      + '<div class="wrd-info">'
      + '<div class="wrd-who"><b>' + esc(hqDisplayPersonName(nm)) + '</b><span>' + outfitLabel(outfitOf(look.fit), sexKey) + ' 착장</span></div>'
      + '<div class="wrd-k"><span>보유 의상</span><b>' + hqNum(r.outfits_count) + '벌</b></div>'
      + '<div class="wrd-k"><span>지금 입은 옷</span><b>' + outfitLabel(outfitOf(look.fit), sexKey) + '</b></div>'
      + '<div class="wrd-k wrd-tryline" hidden><span>입어보는 중</span><b></b></div>'
      + '<p class="wrd-note">상대가 공개한 착장만 보입니다 · 상대 보유 목록 전체는 공개되지 않습니다.</p>'
      + '</div></div>'
      + '<div class="hq-sec">✨ 내가 없는 의상 <em>' + mineMissing.length + '벌 · 👨 남성용 · 👩 여성용 · 🤝 공용 · 미리 입어보기 / 바로 구매</em></div>'
      + '<div class="wrd-grid-host" id="wrdGridHost"></div>';
    paintWardGrid();
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }
  /* 🧥 옷장 의상 그리드 — 옷장 주인의 성별을 먼저(내 옷장이면 내 성별), 👨 · 👩 · 🤝 배지와 필터 탭
     (2026-12-01 #35183·#35189·#35201). 필터를 눌러도 **옷장 주인의 성별은 그대로** 쓴다. */
  function paintWardGrid() {
    var host = document.getElementById('wrdGridHost');
    if (!host || !WRD_CTX) return;
    var sexKey = WRD_CTX.look.sex;
    var mineMissing = OUTFITS.filter(function (o) { return !shopOwned(o.k); });
    var list = (typeof sexFilterList === 'function') ? sexFilterList(mineMissing, 'ward-fit', sexKey) : mineMissing;
    host.innerHTML = (typeof sexBarHTML === 'function' ? sexBarHTML('ward-fit', sexKey, mineMissing) : '')
      + (list.length ? '<div class="shop-grid wrd-grid">' + list.map(function (o) {
          return '<div class="shop-c">'
            + (typeof sexBadgeHTML === 'function' ? sexBadgeHTML(o) : '')
            + '<span class="shop-ph" data-fitzoom="' + o.k + ':' + sexKey + '" role="button" tabindex="0"'
            + ' aria-label="' + escAttr(outfitLabel(o, sexKey)) + ' 전신 크게 보기" title="전신 사진 크게 보기">'
            + '<img alt="" loading="lazy" src="' + (ASSETS[fullBodyKey({ sex: sexKey, fit: o.k })] || '') + '">'
            + '<span class="shop-ph-z">🔍 전신</span></span>'
            + '<span class="shop-nm">' + o.em + ' ' + outfitLabel(o, sexKey) + '</span>'
            + '<span class="shop-tag">' + hqUSD(o.price) + '</span>'
            + '<span class="ck6-cha-b">✨ 매력 +' + hqNum(o.cha) + '</span>'
            + '<button type="button" class="shop-b try" data-wrd-try="' + o.k + '" aria-pressed="false">✨ 입어보기</button>'
            + '<button type="button" class="shop-b buy" data-buy="' + o.k + '">🛍️ 나도 사기</button></div>';
        }).join('') + '</div>'
        : '<div class="gb-empty">' + (mineMissing.length ? '이 성별 필터에 맞는 의상이 없습니다 — 🧾 전체를 눌러 주세요' : '이미 모든 의상을 보유하고 있습니다 👑') + '</div>');
  }
  /* 🧥 옷장 '입어보기' — **옷장 주인의 성별·얼굴은 그대로** 두고 의상만 입혀 홀로그램에 보여 준다.
     내 캐릭터(meModel)는 건드리지 않는다 — 구매(data-buy)를 누를 때만 내 옷이 된다. */
  function wrdTryOn(k) {
    var m = document.getElementById('wrdModal');
    if (!m || !WRD_CTX) return;
    var ctx = WRD_CTX, base = ctx.look;
    var fit = (k && outfitOf(k)) ? k : '';
    ctx.try = fit;
    var look = { sex: base.sex, fit: fit || base.fit, acc: base.acc, face: base.face };
    var host = m.querySelector('.wrd-holo');
    if (host) {
      host.innerHTML = holoBodyHTML(look, { tag: 'HOLO STAGE · ' + ctx.nm + (fit ? ' · ' + outfitLabel(outfitOf(fit), base.sex) + ' 미리보기' : '') });
    }
    var line = m.querySelector('.wrd-tryline');
    if (line) {
      if (fit) {
        line.hidden = false;
        var b = line.querySelector('b');
        if (b) b.textContent = outfitLabel(outfitOf(fit), base.sex) + ' (내 캐릭터는 그대로)';
      } else line.hidden = true;
    }
    Array.prototype.forEach.call(m.querySelectorAll('[data-wrd-try]'), function (btn) {
      var on = btn.getAttribute('data-wrd-try') === fit;
      btn.classList.toggle('on', !!on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    hqToast(fit
      ? ('✨ ' + ctx.nm + ' 님의 ' + outfitLabel(outfitOf(fit), base.sex) + ' 착용 모습 — 상대 성별 그대로 미리보기 (내 캐릭터는 그대로입니다)')
      : ('🧥 ' + ctx.nm + ' 님의 실제 착장으로 돌아왔습니다'), 'ok');
  }

  function crewGift(k) {
    var c = crewInfo(k);
    var p0 = resolvePerson(k);
    if (!c || !p0) return;
    var cost = 100, bal = shopBalance();
    if (cost > bal + 1e-9) { hqToast('성과금이 부족합니다 — ' + hqUSD(cost) + ' 필요', 'warn'); return; }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + cost) * 100) / 100;
    setPersonLoyal(p0, 15);
    shopSave(); paintShop(); lbPush(true);
    hqToast('🎁 ' + personName(p0) + '에게 성과금 ' + hqUSD(cost) + ' — 충성도 ' + Math.round(personLoyal(p0)) + '%', 'ok');
  }
  /* ☕ 격려 — 2026-11-29 회장님 지시: 돈이 들지 않는 커피·칭찬 격려(팀원당 하루 1회 · 충성도 +5%) */
  function crewCare(k) { crewCareFree(k); }

  /* ── 💬 면담(연봉 협상) — 부진하면 삭감 수긍, 호조면 반발 ─────────────── */
  function crewTalk(k) {
    var c = crewInfo(k);
    if (!c) return;
    var pnl = hqNum((SHOP.crewPnl || {})[k]);
    var cur = crewSalary(k);
    var me = lbName(), line, ok = false;
    if (pnl < 0) {
      var cut = Math.max(10, Math.round(cur * 0.8));
      SHOP.salary = SHOP.salary || {};
      SHOP.salary[k] = cut;
      shopSave();
      ok = true;
      setLoyal(k, -8);
      shopSave(); try { lbPush(true); } catch (e) {}
      line = '[' + '면담 · ' + me + '] 💬 ' + c.nm + ': "이번 기간 손익 ' + hqSigned(pnl)
        + '이라 할 말이 없네요. 일급 ' + hqUSD(cur) + ' → ' + hqUSD(cut) + ' 삭감 받아들이겠습니다. 다음엔 만회하죠."';
      hqToast('💬 면담 성사 — ' + c.nm + ' 급여/일 ' + hqUSD(cur) + ' → ' + hqUSD(cut) + ' (20% 삭감)', 'ok');
    } else {
      setLoyal(k, -25);
      shopSave(); try { lbPush(true); } catch (e) {}
      var up = Math.round(crewValue(k) * 1.1);
      line = '[' + '면담 · ' + me + '] 💬 ' + c.nm + ': "대표님, 저 지금 누적 ' + hqSigned(pnl)
        + ' 벌어다 주고 있는데 삭감은 좀… 몸값도 ' + hqUSD(up) + '는 됩니다. 재고해 주세요."';
      hqToast('💬 ' + c.nm + '이(가) 삭감에 반발했습니다 — 실적이 좋아 협상이 어렵습니다', 'warn');
    }
    var key = (typeof livePerson === 'function') ? livePerson(me, '', (typeof liveLook === 'function' ? liveLook() : null)) : 'me';
    extra.push({ a: key, t: nowLabel(), tag: 'general', kind: 'chat', x: line });
    if (typeof liveInsertRow === 'function') liveInsertRow(line, 'question', me);
    if (typeof render === 'function') render();
    paintShop();
  }

  /* ── 🤖 hq-ai 협상 모드(mode:"negotiate") — AI 팀원이 자기 누적 수익·충성도를 근거로 실제 대사
     · 성공: { reply, accepted } · 실패·지연(9초): null → 부르는 쪽이 규칙 기반 대사로 즉시 폴백.
     · 서버도 200 + 실적 기반 폴백 대사를 주므로 UI 는 절대 멈추지 않는다. */
  function hqNegotiate(payload) {
    return new Promise(function (resolve) {
      if (!HQ_AI_OK || typeof fetch !== 'function') { resolve(null); return; }
      var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 9000) : null;
      var done = function (v) { if (timer) clearTimeout(timer); resolve(v || null); };
      try {
        fetch(hqAIUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
          body: JSON.stringify(Object.assign({ mode: 'negotiate' }, payload)),
          signal: ctl ? ctl.signal : undefined
        }).then(function (r) { if (!r.ok) throw new Error('hq-ai ' + r.status); return r.json(); })
          .then(function (d) {
            var t = d && typeof d.reply === 'string' ? d.reply.replace(/\s+/g, ' ').trim() : '';
            done(t ? { reply: t.slice(0, 400), accepted: d.accepted } : null);
          })
          .catch(function () { done(null); });
      } catch (e) { done(null); }
    });
  }
  /* ── 💬 1:1 면담 팝업 — 2026-11-29 2차 안건 ⑥⑦⑧⑨ ─────────────────────
     ① 📈 연봉 인상(+15% · 충성도 +10%)  ② 📉 연봉 삭감(−20% · 부진 수긍 / 흑자·불만·큰 폭은 반발·재협상)
     ③ 🎯 전략 피드백(무료 · 충성도 +5% · 팀원당 하루 1회)  ④ 🚪 계약 종료(해고)
     + ✍️ 팀원에게 한마디 → 전달(엔터) · 급여 변동 없이 hq-ai 가 실시간 대답 */
    var TALK_K, TALK_RES, TALK_ACT, TALK_NEGO;
  function talkMood(k) {
    var pnl = crewPnlOf(k), loy = crewLoyal(k);
    if (pnl > 0 && loy >= 60) return { k: 'good', say: '대표님 덕분에 좋은 성과 냈습니다 — 다음 목표도 기대해 주세요!' };
    if (pnl > 0) return { k: 'ok', say: '수익은 났지만 아직 부족합니다 — 조금만 더 밀어붙여 보겠습니다.' };
    if (pnl < 0 && loy < 40) return { k: 'bad', say: '솔직히 요즘 자신이 없습니다… 다른 회사에서도 연락이 오고 있어요.' };
    if (pnl < 0) return { k: 'down', say: '손실이 난 건 제 책임입니다 — 다음 기간엔 꼭 만회하겠습니다.' };
    return { k: 'flat', say: '아직 실적이 없습니다 — 오늘부터 다시 시작하겠습니다.' };
  }
  /* 연봉 조정 목표 — % (음수는 삭감) 또는 일급 금액을 직접 넣으면 그대로, 비우면 기본 +15%/−20% */
  function talkInputs(k) {
    var p = document.querySelector('[data-talk-pct="' + k + '"]');
    var a = document.querySelector('[data-talk-pay="' + k + '"]');
    return { pct: p ? p.value : '', pay: a ? a.value : '' };
  }
  function talkPlan(k, pct, pay) {
    var cur = crewSalary(k);
    var p = hqNum(pct), a = hqNum(pay), up, dn;
    if (a > 0) {
      if (a > cur) { up = Math.round(a); dn = Math.round(cur * 0.8); }
      else if (a < cur) { dn = Math.round(a); up = Math.round(cur * 1.15); }
      else { up = Math.round(cur * 1.15); dn = Math.round(cur * 0.8); }
    } else if (p !== 0) {
      var r = Math.abs(p) / 100;
      up = Math.round(cur * (1 + r));
      dn = Math.round(cur * (1 - r));
    } else { up = Math.round(cur * 1.15); dn = Math.round(cur * 0.8); }
    if (up <= cur) up = cur + 1;
    if (dn >= cur) dn = Math.max(1, cur - 1);
    if (dn < 1) dn = 1;
    if (up < 1) up = 1;
    var pctUp = cur ? Math.round((up / cur - 1) * 100) : 0;
    var pctDn = cur ? Math.round((1 - dn / cur) * 100) : 0;
    return { cur: cur, up: up, dn: dn, pctUp: pctUp, pctDn: pctDn };
  }
  /* 충성도 변동 — 입력한 폭에 비례 (인상 15% = +10 · 삭감 20% = −8 기준) */
  function loyalOfRaise(p) { return Math.min(40, Math.max(1, Math.round(10 * hqNum(p) / 15))); }
  function loyalOfCut(p) { return Math.min(45, Math.max(2, Math.round(8 * hqNum(p) / 20))); }
  function loyalOfRefuse(p) { return Math.min(45, Math.max(5, Math.round(25 * hqNum(p) / 20))); }
  /* ⑨ 삭감 반발 조건 — 흑자(pnl>0) · 충성도 60% 미만 · 삭감 폭 20% 이상이면 바로 깎지 않는다 */
  function talkPushback(k, pctDn) {
    var pnl = crewPnlOf(k), loy = crewLoyal(k);
    if (!(hqNum(pctDn) > 0)) return false;
    return (pnl > 0) || (loy < 60) || (hqNum(pctDn) >= 20);
  }
  /* 직원이 내미는 최소 희망 일급 — 흑자는 유지, 불만은 사실상 유지, 적자·충성 양호면 10%까지만 수용 */
  function negoAsk(k, dn) {
    var cur = crewSalary(k), pnl = crewPnlOf(k), loy = crewLoyal(k), base;
    if (pnl > 0) base = cur;
    else if (loy < 60) base = Math.round(cur * 0.97);
    else base = Math.round(cur * 0.9);
    var m = Math.max(Math.round(hqNum(dn)), base);
    if (m > cur) m = cur;
    if (m < 1) m = 1;
    return m;
  }
  function talkMoney(v) { var n = hqNum(v); return (n >= 0 ? '+' : '\u2212') + hqUSD(Math.abs(n)); }
  /* ⑧ 현재 → 변경 후 · ±금액 · ±% · 예상 충성도 · ⚠️ 이직 위험 미리보기 */
  function talkCmp(k, pct, pay) {
    var p = talkPlan(k, pct, pay), loy = Math.round(crewLoyal(k));
    var gUp = loyalOfRaise(p.pctUp), gCut = loyalOfCut(p.pctDn);
    var push = talkPushback(k, p.pctDn);
    var gForce = loyalOfRefuse(p.pctDn);
    var afterUp = Math.min(100, loy + gUp);
    var afterCut = Math.max(0, loy - gCut);
    var afterForce = Math.max(0, loy - gCut - gForce);
    return '<div class="tk-cmp">'
      + '<div class="tk-cmp-r"><span>📈 인상</span><span>현재 <b>' + hqUSD(p.cur) + '</b>/일 → 변경 후 <b>' + hqUSD(p.up) + '</b>/일</span>'
        + '<span class="up">(' + talkMoney(p.up - p.cur) + ', +' + p.pctUp + '%)</span>'
        + '<span>충성도 <b class="up">+' + gUp + '%</b> → ' + afterUp + '%</span>'
        + (afterUp < 40 ? '<span class="tk-warn">⚠️ 이직 위험</span>' : '') + '</div>'
      + '<div class="tk-cmp-r"><span>📉 삭감</span><span>현재 <b>' + hqUSD(p.cur) + '</b>/일 → 변경 후 <b>' + hqUSD(p.dn) + '</b>/일</span>'
        + '<span class="dn">(' + talkMoney(p.dn - p.cur) + ', −' + p.pctDn + '%)</span>'
        + (push
            ? '<span>충성도 <b class="dn">반발 · 재협상</b></span><span class="tk-warn">🤝 역제안</span>'
            : '<span>충성도 <b class="dn">−' + gCut + '%</b> → ' + afterCut + '%</span>')
        + (afterCut < 40 ? '<span class="tk-warn">⚠️ 이직 위험(타사 이력서 투척 가능)</span>' : '')
        + (push && afterForce < 40 ? '<span class="tk-warn">강행 시 ' + afterForce + '% ⚠️</span>' : '')
        + '</div>'
      + '</div>';
  }
  function talkSayRoom(k, line) {
    try {
      var me = lbName();
      if (typeof liveInsertRow === 'function') liveInsertRow(line, 'question', me);
      var key = (typeof livePerson === 'function') ? livePerson(me, '', (typeof liveLook === 'function' ? liveLook() : null)) : 'me';
      extra.push({ a: key, t: nowLabel(), tag: 'general', kind: 'chat', x: line });
      if (typeof render === 'function') render();
    } catch (e) {}
  }
  function talkHTML(k) {
    var c = crewInfo(k);
    if (!c) return '<div class="rs-none">팀원 정보를 찾을 수 없습니다.</div>';
    var plist = crewPeopleOf(k), p0 = plist[0] || c.nm;
    var pnl = crewPnlOf(k), loy = Math.round(crewLoyal(k));
    var tp0 = (peopleOfRole(k) || [])[0] || null;
    var cur = crewSalary(k), mood = talkMood(k), face = crewFaceOf(tp0 ? tp0.id : k);   /* 🖼️ 면담도 같은 사람 사진 */
    var fbDone = (SHOP.fbDay === quizToday()) && !!(SHOP.fbed && SHOP.fbed[k]);
    var res = talkConvoHTML(k);
    var neg = (TALK_NEGO && TALK_NEGO.k === k) ? talkNegoHTML(k) : '';
    return '<div class="tk-top">'
      + '<span class="tk-ph"' + (face ? ' data-ck5zoom="' + escAttr(personZoomKey('crew', c.nm, minePersonNameOf(k))) + '" role="button" tabindex="0" title="전신 사진 · 상세 보기"' : '')
      + '>' + (face ? '<img alt="' + esc(c.nm) + ' 실사 사진" src="' + face + '">' : '<span class="tk-em">' + c.em + '</span>') + '</span>'
      + '<div class="tk-who"><h3>' + c.em + ' 👤 ' + esc(p0) + ' <b class="rs-rank">' + esc(crewRank(k)) + '</b> <b class="crew-lv">Lv.' + crewLevel(k) + '</b>'
        + (plist.length > 1 ? ' <b class="crew-lv">' + c.nm + ' ×' + plist.length + '명</b>' : ' <b class="crew-lv">' + esc(c.nm) + '</b>') + '</h3>'
      + '<div class="tk-meta"><span>📈 누적 수익 <b>' + hqSigned(pnl) + '</b></span>'
        + '<span>📅 일급 ' + hqUSD(cur) + '/일</span>'
        + '<span>❤️ 충성심 ' + loy + '% ' + loyalWord(loy) + '</span>'
        + '<span>' + crewHave(k) + '명 고용</span></div>'
      + '</div></div>'
      + '<div class="tk-say"><b>💬 ' + esc(p0) + (plist.length > 1 ? ' (외 ' + (plist.length - 1) + '명)' : '') + '</b> — “' + esc(mood.say) + '”</div>'
      + res
      + neg
      + '<div class="tk-msg"><label for="tkMsgIn">✍️ 팀원에게 한마디 <em>적고 전달(또는 Enter) — 급여 변동 없이 AI 팀원이 바로 대답합니다</em></label>'
      + '<div class="tk-msg-row">'
      + '<input id="tkMsgIn" data-talk-msg="' + k + '" maxlength="160" placeholder="예: 실적은 아쉽지만 앞으로를 기대하며 30% 올려주겠네" aria-label="팀원에게 할 말">'
      + '<button type="button" class="tk-send" data-talk-send="' + k + '" title="한마디 전달 (Enter)">전달</button>'
      + '</div></div>'
      + '<div class="tk-pay">'
      + '<div class="tk-pay-h"><b>💵 연봉 조정</b><em>% 또는 일급 금액 — 바뀔 일급·충성도를 미리 보고 실행합니다 (음수 % = 삭감)</em></div>'
      + '<div class="tk-pay-row">'
      + '<input type="number" min="-90" max="300" step="1" inputmode="numeric" placeholder="% (예: 15, -20)" data-talk-pct="' + k + '" aria-label="연봉 조정 비율 퍼센트">'
      + '<button type="button" class="pay-q" data-talk-quick="p-20" data-talk-k="' + k + '" title="20% 삭감">−20%</button>'
      + '<button type="button" class="pay-q" data-talk-quick="p-10" data-talk-k="' + k + '" title="10% 삭감">−10%</button>'
      + '<button type="button" class="pay-q" data-talk-quick="amt+2" data-talk-k="' + k + '" title="일급 +$2">+$2</button>'
      + '<button type="button" class="pay-q" data-talk-quick="amt+5" data-talk-k="' + k + '" title="일급 +$5">+$5</button>'
      + '<span class="tk-or">또는</span>'
      + '<input type="number" min="1" step="1" inputmode="numeric" placeholder="변경 후 일급 $/일" data-talk-pay="' + k + '" aria-label="변경 후 일급 금액">'
      + '</div>'
      + '<div class="tk-prev" data-talk-prev="' + k + '">' + talkCmp(k, '', '') + '</div>'
      + '<div class="tk-pay-btns">'
      + '<button type="button" class="up" data-talk-act="up" data-talk-k="' + k + '">📈 인상 실행</button>'
      + '<button type="button" class="dn" data-talk-act="down" data-talk-k="' + k + '">📉 삭감 실행</button>'
      + '</div></div>'
      + '<div class="tk-opts" style="grid-template-columns:1fr 1fr">'
      + '<button type="button" data-talk-act="fb" data-talk-k="' + k + '"' + (fbDone ? ' aria-disabled="true"' : '') + '>'
        + '<b>🎯 전략 피드백</b><span>비용 없음 · 충성도 +5% (팀원당 하루 1회)</span><em>'
        + (fbDone ? '오늘 피드백 완료 — 내일 다시' : '전공 기법 목표를 다시 세웁니다') + '</em></button>'
      + '<button type="button" class="danger" data-talk-act="fire" data-talk-k="' + k + '"><b>🚪 계약 종료</b>'
        + '<span>1명 해고 · 채용비 환불 없음</span><em>되돌릴 수 없습니다</em></button>'
      + '</div>';
  }
  /* ⑨ 반발·역제안 패널 — 실적·기여도를 근거로 최소 희망 일급을 요구한다 */
  function talkNegoHTML(k) {
    var c = crewInfo(k), N = TALK_NEGO;
    if (!c || !N || N.k !== k) return '';
    var pnl = crewPnlOf(k), loy = Math.round(crewLoyal(k));
    var cur = N.plan.cur, ask = N.ask, pct = N.plan.pctDn;
    var why = pnl > 0
      ? '제가 누적 ' + hqSigned(pnl) + '을 벌어다 줬는데 ' + pct + '% 삭감은 받아들일 수 없습니다'
      : (loy < 60
        ? '요즘 충성도가 ' + loy + '%까지 떨어진 판에 ' + pct + '% 삭감은 더 힘듭니다'
        : '적자라 할 말은 없지만 ' + pct + '%는 너무 큽니다');
    return '<div class="tk-nego">'
      + '<b>🤝 ' + esc(c.nm) + ' — 삭감 반발 · 역제안</b>'
      + '<p>“' + esc(why) + '. 최소 <b>' + hqUSD(ask) + '/일</b>은 지켜 주셔야 합니다.”</p>'
      + '<em>근거 — 누적 수익 ' + hqSigned(pnl) + ' · 몸값 ' + hqUSD(crewValue(k)) + ' · 충성도 ' + loy + '% (' + loyalWord(loy) + ')'
      + ' · 요청 삭감 ' + pct + '% (' + hqUSD(cur) + ' → ' + hqUSD(N.plan.dn) + ')</em>'
      + '<div class="tk-nego-b">'
      + '<button type="button" data-talk-nego="accept" data-talk-k="' + k + '">역제안 수락 (' + hqUSD(ask) + ')</button>'
      + '<button type="button" class="keep" data-talk-nego="force" data-talk-k="' + k + '">강행 (추가 충성도 하락)</button>'
      + '<button type="button" class="cancel" data-talk-nego="cancel" data-talk-k="' + k + '">철회</button>'
      + '</div></div>';
  }
  function paintTalk(k) {
    var m = document.getElementById('talkModal'), body = document.getElementById('tkBody');
    if (!m || !body || !crewInfo(k)) return;
    TALK_K = k;
    body.innerHTML = talkHTML(k);
    var t = document.getElementById('tkTitle'), sub = document.getElementById('tkSub');
    var c = crewInfo(k);
    if (t) t.textContent = '💬 1:1 면담 — ' + c.nm;
    if (sub) sub.textContent = (SHOP.company ? '🏢 ' + SHOP.company + ' · ' : '') + crewRank(k) + ' Lv.' + crewLevel(k)
      + ' · 충성심 ' + Math.round(crewLoyal(k)) + '%';
  }
  function openTalk(k) {
    var m = document.getElementById('talkModal');
    if (!m || !crewInfo(k)) return;
    TALK_RES = null; TALK_NEGO = null;
    paintTalk(k);
    m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
    var b = m.querySelector('.hq-body');
    if (b) b.scrollTop = 0;
  }
  function closeTalk() {
    var m = document.getElementById('talkModal');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  /* ⑩ 면담 대화 카드 — 최신 질문 1건 + 최신 답변 1건만 한 장에 남는다(아래로 길어지지 않음) */
  function talkConvoHTML(k) {
    var c = crewInfo(k);
    var head = '<div class="tk-convo-h">💬 최근 대화 <em>최신 1건만 이 카드에서 교체됩니다</em></div>';
    if (!TALK_RES || TALK_RES.k !== k) {
      return '<div class="tk-convo" data-tk-convo>' + head
        + '<div class="tk-convo-e">아직 대화가 없습니다 — 아래에 한마디 적고 <b>전달</b>을 누르면 질문·답변이 이 카드에만 표시됩니다.</div></div>';
    }
    var q = TALK_RES.q ? '<div class="tk-q"><b>🙋 내 질문</b><span>' + esc(TALK_RES.q) + '</span></div>' : '';
    var body = '';
    if (TALK_RES.text && !TALK_RES.chat) body += '<div class="tk-a"><b>📋 처리 결과</b><span>' + TALK_RES.text + '</span></div>';
    if (TALK_RES.pending) {
      body += '<div class="tk-a pending"><b>💬 ' + esc(c ? c.nm : '') + ' · 생각 중</b>'
        + '<span class="tk-dots"><i></i><i></i><i></i></span></div>';
    } else if (TALK_RES.say) {
      body += '<div class="tk-a' + (TALK_RES.ai ? ' live' : '') + '"><b>💬 ' + esc(c ? c.nm : '')
        + (TALK_RES.ai ? ' · 🤖 실시간 대답' : ' · 기본 대사') + '</b><span>“' + esc(TALK_RES.say || '') + '”</span></div>';
    }
    return '<div class="tk-convo" data-tk-convo>' + head + q + body + '</div>';
  }
  /* 팀원 대사 말풍선 — AI 응답 대기(…) → 실제 대사 */
  function talkSayBubble(k) {
    var c = crewInfo(k);
    if (!TALK_RES || TALK_RES.k !== k) return '';
    if (TALK_RES.pending) {
      return '<div class="tk-ai pending"><b>💬 ' + esc(c ? c.nm : '') + ' · 생각 중</b>'
        + '<span class="tk-dots"><i></i><i></i><i></i></span></div>';
    }
    return '<div class="tk-ai' + (TALK_RES.ai ? ' live' : '') + '"><b>💬 ' + esc(c ? c.nm : '')
      + (TALK_RES.ai ? ' · 🤖 실시간 대답' : ' · 기본 대사') + '</b><span>“' + esc(TALK_RES.say || '') + '”</span></div>';
  }
  /* ⑥ 전달 — 급여 변동 없이 한마디만 hq-ai(kind: interview, actionType: chat)로 보내고 실시간 대답을 받는다 */
  function talkChat(k) {
    var c = crewInfo(k);
    if (!c) return;
    var inp = document.querySelector('[data-talk-msg="' + k + '"]');
    var msg = inp ? String(inp.value || '').trim().slice(0, 160) : '';
    if (!msg) {
      hqToast('✍️ 팀원에게 전할 말을 먼저 적어 주세요', 'warn');
      if (inp) { try { inp.focus(); } catch (e) {} }
      return;
    }
    var me = lbName(), pnl = crewPnlOf(k), loy = Math.round(crewLoyal(k));
    TALK_NEGO = null;
    TALK_RES = { k: k, q: msg, chat: true, text: '', say: '…', pending: true, ai: false };
    paintTalk(k);
    hqNegotiate({
      kind: 'interview', crewName: c.nm, crewSkill: c.skill || '', rank: crewRank(k), lv: crewLevel(k),
      pnl: Math.round(pnl * 100) / 100, loyal: loy, curSalary: crewSalary(k), newSalary: crewSalary(k),
      actionType: 'chat', companyName: SHOP.company || '', message: msg, decision: null
    }).then(function (d) {
      var reply = (d && d.reply) || ('“' + msg.slice(0, 24) + (msg.length > 24 ? '…' : '') + '” — 말씀 감사합니다. 오늘도 제 몫을 다하겠습니다.');
      if (TALK_RES && TALK_RES.k === k) {
        TALK_RES.say = reply; TALK_RES.ai = !!(d && d.reply); TALK_RES.pending = false;
        try { if (TALK_K === k && document.getElementById('talkModal').classList.contains('open')) paintTalk(k); } catch (e) {}
        talkSayRoom(k, '[면담 · ' + me + '] 💬 ' + c.nm + ': "' + reply + '"');
      }
    });
    hqToast('💬 ' + c.nm + '에게 한마디를 전달했습니다 — 급여 변동 없음', 'ok');
  }
  /* ⑨ 재협상 선택 — 수락 / 강행 / 철회 */
  function talkNegoPick(k, choice) {
    var N = TALK_NEGO, c = crewInfo(k);
    if (!N || N.k !== k || !c) return;
    var p = resolvePerson(k);
    if (!p) return;
    var cur = N.plan.cur, dn = N.plan.dn, ask = N.ask;
    TALK_NEGO = null;
    var me = lbName(), pnl = crewPnlOf(k);
    if (choice === 'cancel') {
      TALK_RES = { k: k, text: '<b>↩️ 연봉 삭감 철회</b><br>일급 <b>' + hqUSD(crewSalary(k)) + '/일</b> 그대로 · 충성도 변화 없음', say: '알겠습니다. 다음에 다시 차분히 이야기하죠.', pending: false, ai: false };
      paintTalk(k);
      hqToast('↩️ 연봉 삭감을 철회했습니다 — 일급 ' + hqUSD(crewSalary(k)) + '/일 유지', 'warn');
      return;
    }
    var target, g, txt, quote, label, decision;
    if (choice === 'accept') {
      target = Math.min(ask, cur);
      var pc = cur ? Math.round((cur - target) / cur * 100) : 0;
      g = (target >= cur) ? 2 : Math.max(1, Math.round(loyalOfCut(pc) * 0.6));
      setPersonSal(p, target);
      setLoyal(k, -g);
      decision = true;
      label = '역제안 수락';
      txt = target >= cur
        ? '<b>🤝 역제안 수락 — 일급 유지</b><br>일급 <b>' + hqUSD(cur) + '/일</b> 그대로 (삭감 철회) · 충성도 <b>−' + g + '% → ' + crewLoyal(k) + '%</b>'
        : '<b>🤝 역제안 수락</b><br>일급 <b>' + hqUSD(cur) + ' → ' + hqUSD(target) + '/일</b> (−' + pc + '%) · 충성도 <b>−' + g + '% → ' + crewLoyal(k) + '%</b>';
      quote = target >= cur
        ? '대표님, 제 말을 들어 주셔서 감사합니다. 이번 기간엔 꼭 성과로 보답하겠습니다.'
        : '대표님 배려에 감사합니다. ' + hqUSD(target) + '/일이면 다시 힘을 내 보겠습니다.';
    } else {
      target = dn;
      var pf = cur ? Math.round((cur - target) / cur * 100) : 0;
      g = loyalOfCut(pf) + loyalOfRefuse(pf);
      setPersonSal(p, target);
      setLoyal(k, -g);
      decision = false;
      label = '삭감 강행';
      txt = '<b>📉 삭감 강행</b><br>일급 <b>' + hqUSD(cur) + ' → ' + hqUSD(target) + '/일</b> (−' + pf + '%) · 충성도 <b>−' + g + '% → ' + crewLoyal(k) + '%</b>'
        + (crewLoyal(k) < 40 ? '<br><b>⚠️ 이직 위험 — 타사 이력서 투척 가능</b>' : '');
      quote = '…알겠습니다. 대표님 결정을 따르겠습니다.';
    }
    shopSave();
    afterBookChange(k);
    TALK_RES = { k: k, text: txt, say: quote, pending: true, ai: false };
    paintTalk(k);
    hqToast('💵 ' + c.nm + ' — ' + label + ' · 일급 ' + hqUSD(crewSalary(k)) + '/일 · 충성도 ' + crewLoyal(k) + '%', decision ? 'ok' : 'warn');
    hqNegotiate({
      kind: 'interview', crewName: c.nm, crewSkill: c.skill || '', rank: crewRank(k), lv: crewLevel(k),
      pnl: Math.round(pnl * 100) / 100, loyal: Math.round(crewLoyal(k)),
      curSalary: cur, newSalary: target, actionType: 'renegotiate', companyName: SHOP.company || '',
      message: label + ' — 일급 ' + hqUSD(cur) + ' → ' + hqUSD(target) + '/일', decision: decision
    }).then(function (d) {
      if (TALK_RES && TALK_RES.k === k) {
        if (d && d.reply) { TALK_RES.say = d.reply; TALK_RES.ai = true; }
        TALK_RES.pending = false;
        try { if (TALK_K === k && document.getElementById('talkModal').classList.contains('open')) paintTalk(k); } catch (e) {}
        talkSayRoom(k, '[면담 · ' + me + '] ' + (choice === 'accept' ? '🤝' : '📉') + ' ' + c.nm + ': "' + TALK_RES.say + '"');
      }
    });
  }
  function talkAct(k, act) {
    var c = crewInfo(k);
    if (!c) return;
    var cur = crewSalary(k), pnl = crewPnlOf(k);
    var me = lbName(), txt = '', quote = '', icon = '💬', actionType = act;
    var ppl = crewPeopleOf(k), who = ppl[0] || c.nm;
    var msgIn = document.querySelector('[data-talk-msg="' + k + '"]');
    var msgText = msgIn ? String(msgIn.value || '').trim().slice(0, 160) : '';
    var decision = null;
    if (act === 'up' || act === 'down') {
      var iv = talkInputs(k), plan = talkPlan(k, iv.pct, iv.pay);
      if (act === 'up') {
        var pUp = resolvePerson(k); if (pUp) setPersonSal(pUp, plan.up);
        var gUp = loyalOfRaise(plan.pctUp);
        setLoyal(k, gUp);
        decision = true;
        icon = '📈';
        txt = '<b>📈 연봉 인상 +' + plan.pctUp + '%</b><br>일급 <b>' + hqUSD(plan.cur) + ' → ' + hqUSD(plan.up)
          + '</b> · 충성도 <b>+' + gUp + '% → ' + crewLoyal(k) + '%</b>'
          + (crewLoyal(k) < 40 ? '<br><b>⚠️ 이직 위험 — 타사 이력서 투척 가능</b>' : '');
        quote = '감사합니다! ' + hqUSD(plan.up) + '/일이면 충분합니다. 다음 분기에 더 벌어오겠습니다.';
      } else if (talkPushback(k, plan.pctDn)) {
        /* ⑨ 흑자 · 충성도 60% 미만 · 삭감 20% 이상 → 즉시 깎지 않고 반발·역제안 패널 */
        TALK_NEGO = { k: k, plan: plan, ask: negoAsk(k, plan.dn) };
        TALK_RES = null;
        paintTalk(k);
        hqToast('🤝 ' + c.nm + '이(가) 삭감에 반발합니다 — 역제안을 확인하세요', 'warn');
        return;
      } else {
        var pDn = resolvePerson(k); if (pDn) setPersonSal(pDn, plan.dn);
        var gDn = loyalOfCut(plan.pctDn);
        setLoyal(k, -gDn);
        decision = true;
        icon = '📉';
        txt = '<b>📉 연봉 삭감 −' + plan.pctDn + '% · 수긍</b><br>일급 <b>' + hqUSD(plan.cur) + ' → ' + hqUSD(plan.dn)
          + '</b> · 충성도 <b>−' + gDn + '% → ' + crewLoyal(k) + '%</b>'
          + (crewLoyal(k) < 40 ? '<br><b>⚠️ 이직 위험 — 타사 이력서 투척 가능</b>' : '');
        quote = '이번 기간 손익 ' + hqSigned(pnl) + '이라 할 말이 없네요. 일급 ' + hqUSD(plan.cur) + ' → ' + hqUSD(plan.dn) + ' 삭감 받아들이겠습니다.';
      }
    } else if (act === 'fb') {
      if ((SHOP.fbDay === quizToday()) && !!(SHOP.fbed && SHOP.fbed[k])) {
        hqToast('🎯 ' + c.nm + '은(는) 오늘 전략 피드백을 이미 받았습니다 — 내일 다시', 'warn');
        return;
      }
      SHOP.fbDay = quizToday();
      SHOP.fbed = SHOP.fbed || {};
      SHOP.fbed[k] = 1;
      setLoyal(k, 5);
      icon = '🎯'; actionType = 'feedback';
      txt = '<b>🎯 전략 피드백</b><br>비용 없음 · 충성도 <b>+5% → ' + crewLoyal(k) + '%</b> · 하루 1회';
      quote = (c.skill || '전공 기법') + ' 기준으로 목표 재정비했습니다. 오늘부터 이 룰로 갑니다.';
    } else if (act === 'fire') {
      if (!window.confirm(c.nm + ' ' + crewHave(k) + '명 중 1명과의 계약을 종료할까요? 채용비는 돌려받지 못합니다.')) return;
      var firedP = removePerson(k);
      SHOP.at = new Date().toISOString();
      shopSave();
      afterBookChange('');
      hqToast('🚪 ' + (firedP ? personName(firedP) : c.nm) + '과(와)의 계약을 종료했습니다 — 남은 팀원 ' + crewPeople().length + '명', 'warn');
      TALK_RES = null; TALK_NEGO = null;
      var fireQuote = '짧은 시간이었지만 감사했습니다. 좋은 회사 만나길 바랍니다.';
      closeTalk();
      hqNegotiate({
        kind: 'interview', crewName: c.nm, crewSkill: c.skill || '', rank: crewRank(k), lv: crewLevel(k),
        pnl: Math.round(pnl * 100) / 100, loyal: Math.round(crewLoyal(k)),
        curSalary: cur, newSalary: 0, actionType: 'fire', companyName: SHOP.company || '',
        message: msgText || '계약 종료를 통보했습니다.', decision: false
      }).then(function (d) {
        talkSayRoom(k, '[면담 · ' + me + '] 🚪 ' + c.nm + ': "' + ((d && d.reply) || fireQuote) + '"');
      });
      return;
    }
    shopSave();
    afterBookChange(k);
    /* ① 규칙 결과를 먼저 보여 주고(멈추지 않게) ② AI 협상 대사를 비동기로 받아 교체한다 */
    TALK_RES = { k: k, text: txt, say: quote, pending: true, ai: false };
    paintTalk(k);
    hqToast('💬 면담 — ' + c.nm + ' · 충성도 ' + crewLoyal(k) + '% · 일급 ' + hqUSD(crewSalary(k)) + '/일', 'ok');
    var actName = act === 'up' ? '연봉 인상' : (act === 'down' ? '연봉 삭감' : '전략 피드백');
    hqNegotiate({
      kind: 'interview', crewName: c.nm, crewSkill: c.skill || '', rank: crewRank(k), lv: crewLevel(k),
      pnl: Math.round(pnl * 100) / 100, loyal: Math.round(crewLoyal(k)),
      curSalary: cur, newSalary: crewSalary(k), actionType: actionType, companyName: SHOP.company || '',
      message: msgText || (actName + ' — ' + (act === 'up' ? '일급 ' + hqUSD(crewSalary(k)) + '/일로 올려 준다'
        : act === 'down' ? '일급 ' + hqUSD(crewSalary(k)) + '/일로 조정한다' : '전공 기법 목표를 다시 세우자')),
      decision: decision
    }).then(function (d) {
      if (TALK_RES && TALK_RES.k === k) {
        if (d && d.reply) { TALK_RES.say = d.reply; TALK_RES.ai = true; }
        TALK_RES.pending = false;
        try { if (TALK_K === k && document.getElementById('talkModal').classList.contains('open')) paintTalk(k); } catch (e) {}
        talkSayRoom(k, '[면담 · ' + me + '] ' + icon + ' ' + c.nm + ': "' + TALK_RES.say + '"');
      }
    });
  }

  /* ── 📘 투자 기법 교본 — 사서 팀원에게 장착하면 운용 효율 +15% ─────────── */
    var BOOKS;
  function bookInfo(k) { for (var i = 0; i < BOOKS.length; i++) if (BOOKS[i].k === k) return BOOKS[i]; return null; }
  /* 📘 장착 교본 배지 — 내 회사·상점·스카우트 창·이력서가 같은 모양으로 보여 준다 (최대 3개) */
  function crewBookBadge(k, cls) {
    var nm = bookOfName(k);
    if (!nm) return '';
    return '<b class="crew-bk' + (cls ? ' ' + cls : '') + '">📘 ' + esc(nm) + '</b>';
  }
  function crewBookBadges(k, cls) {
    var arr = booksOf(k);
    if (!arr.length) return '';
    return '<span class="crew-bks">' + arr.map(function (b) {
      return '<b class="crew-bk' + (cls ? ' ' + cls : '') + '">📘 ' + esc(bookName(b)) + '</b>';
    }).join('') + '</span>';
  }
  function bookHave(k) { return bookOwn(k) > 0; }   /* 수량 기반 — 1권 = 1명 */
  /* 📘 교본 장착 — 팀원 1명당 최대 3권 (2026-11-29 회장님 지시)
     · 저장: SHOP.crewBooks[k] = ['ichimoku','rsi','atr'] (최대 3권)
     · 옛 단일 값(SHOP.books[k])도 그대로 읽어 준다 — 하위 호환. */
    var CREW_BOOK_MAX;
  function booksOf(k) {
    var p = personById(k) || peopleOfRole(k)[0];
    if (p) return personBooks(p);
    var arr = (SHOP.crewBooks || {})[k];
    if (Array.isArray(arr)) {
      return arr.filter(function (b) { return b && bookHave(b); }).slice(0, CREW_BOOK_MAX);
    }
    var one = (SHOP.books || {})[k];
    return (one && bookHave(one)) ? [one] : [];
  }
  function bookOf(k) { var a = booksOf(k); return a[0] || ''; }        /* 대표 교본(옛 코드 호환) */
  function bookName(b) { var i = bookInfo(b); return i ? String(i.nm).replace(/^[^\s]+\s/, '') : ''; }
  function bookOfName(k) { return booksOf(k).map(bookName).join(' · '); }
  function setBooks(k, arr) {
    var p = personById(k) || peopleOfRole(k)[0];
    if (p) {
      p.books = (arr || []).filter(function (b) { return b && bookHave(b); }).slice(0, CREW_BOOK_MAX);
      p.lv = lvOf(pXp(p), 'ai');
      shopSave();
      return;
    }
    SHOP.crewBooks = SHOP.crewBooks || {};
    SHOP.crewBooks[k] = (arr || []).filter(function (b) { return b && bookHave(b); }).slice(0, CREW_BOOK_MAX);
    if (SHOP.books && SHOP.books[k] != null) delete SHOP.books[k];      /* 옛 단일 값 정리 */
    shopSave();
  }
  function equipBook(k, b) {
    if (!b || !bookHave(b)) { hqToast('🔒 아직 보유하지 않은 교본입니다 — 상점에서 먼저 구매해 주세요', 'warn'); return false; }
    var p0 = resolvePerson(k), arr = booksOf(k);
    if (arr.indexOf(b) >= 0) { hqToast('📘 이미 장착한 교본입니다 — 장착 ' + arr.length + '/' + CREW_BOOK_MAX, 'warn'); return false; }
    if (bookFree(b) <= 0) {
      hqToast('📘 ' + bookName(b) + ' — 보유 ' + bookOwn(b) + '권을 이미 ' + bookInUse(b) + '명이 쓰고 있습니다 (사용 중 '
        + bookInUse(b) + '/보유 ' + bookOwn(b) + '). 다른 팀원에서 ✕ 해제하거나 상점에서 한 권 더 구매하세요', 'warn');
      return false;
    }
    if (arr.length >= CREW_BOOK_MAX) {
      hqToast('📘 교본은 팀원 1명당 최대 ' + CREW_BOOK_MAX + '권입니다 — 아래 ✕로 하나를 해제한 뒤 끼워 주세요 (장착 ' + arr.length + '/' + CREW_BOOK_MAX + ')', 'warn');
      return false;
    }
    arr.push(b);
    setBooks(k, arr);
    return true;
  }
  function unequipBook(k, b) { setBooks(k, booksOf(k).filter(function (x) { return x !== b; })); }
  /* 교본별 능력 보너스 설명 — 이력서 팝업에 그대로 보여 준다 */
  /* 🛠️ P1 (2026-11-30) — 설명을 실제 계산(crewBookTilt × crewCapture)과 일치시켰다.
     · 추세 교본 = 운용 폭 +4%(상승일·하락일 모두 확대) · 방어 교본 = −6%(양방향 축소)
     · 공포·탐욕 교본 = 공포 30↓ +3% / 탐욕 70↑ −2% · 약세장(200일선 아래)에서는 틸트가 절반 */
    var BOOK_EFF;
  function bookEffOf(b) { return BOOK_EFF[b] || '운용 폭 +4% (상승·하락 모두 확대 · 약세장 +2%)'; }
  /* 장착 교본을 바꾼 직후 — 이력서·내 회사·상점·게스트룸을 한 번에 다시 그리고 서버에도 알린다 */
  function afterBookChange(k) {
    try { paintShop(); } catch (e) {}
    try { paintOfficeTeam(); } catch (e) {}
    try { paintGrRoom(); } catch (e) {}
    try { paintAdminDash(); } catch (e) {}
    try { if (k) paintResume(k); } catch (e) {}
    try { lbPush(true); } catch (e) {}
  }
  function bookEff(k) { return crewBookMul(k); }
  function paintBooks() {
    var bal = shopBalance(), canBuy = !!SHOP.company;   /* 교본도 대표/관리자 모드만 */
    var html = '<div class="book-h">📘 투자 기법 교본 <em>1권 = 팀원 1명 장착 · 1명당 3칸</em>'
      + '' + '</div><div class="book-row">'
      + BOOKS.map(function (b) {
        var own = bookOwn(b.k), use = bookInUse(b.k), lack = !adminMode() && b.price > bal + 1e-9;
        var locked = !canBuy;
        return '<button type="button" class="book-b' + (own ? ' owned' : (locked ? ' locked' : '')) + '" data-book="' + b.k + '"'
          + ((lack || locked) ? ' aria-disabled="true" disabled' : '') + ' title="'
          + (locked ? '🔒 회사 설립 후 해금' : (lack ? '잔액 부족 · ' + hqUSD(b.price) + ' 필요 · ' : '') + esc(bookEffOf(b.k))) + '">'
          + b.nm + ' <b>' + (own ? ('사용 중 ' + use + '/보유 ' + own) : (locked ? '🔒 해금' : hqUSD(b.price))) + '</b></button>';
      }).join('') + '</div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-books]'), function (el) { el.innerHTML = html; });
    try { paintItems(); } catch (e) {}
    try { bumpTinyFonts(document.getElementById('shopModal')); } catch (e) {}
  }
  function bookBuy(k, conf) {
    var b = bookInfo(k);
    if (!b) return;
    if (!hqCan('book')) { hqToast('🔒 교본은 회사 설립 후 해금 — 먼저 창업해 대표가 되어 주세요', 'warn'); return; }
    var bal = shopBalance(), adm = adminMode(), price = adm ? 0 : hqNum(b.price);
    if (price > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + hqUSD(price) + ' 필요', 'warn'); return; }
    if (!conf) {
      ckConfirm('📘 <b>' + esc(b.nm) + '</b>' + josa(b.nm) + ' <b>' + hqUSD(price) + '</b>에 구매하시겠습니까?<br>'
        + '1권 = 팀원 1명 장착 · 현재 보유 <b>' + bookOwn(k) + '권</b> (사용 중 ' + bookInUse(k) + ')',
        function () { bookBuy(k, true); }, { ok: '구매' });
      return;
    }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + price) * 100) / 100;
    SHOP.booksOwn = SHOP.booksOwn || {};
    SHOP.booksOwn[k] = bookOwn(k) + 1;
    shopSave(); paintShop(); paintBooks(); lbPush(true);
    hqToast('📘 ' + b.nm + ' 구매 — ' + hqUSD(price) + ' 차감 · 보유 ' + bookOwn(k) + '권 (사용 중 '
      + bookInUse(k) + ') — 1권당 팀원 1명 장착', 'ok');
  }

  /* ── 🎒 보조 아이템 구매 · 장착 ───────────────────────────────────── */
  function itemBuy(k, conf) {
    var it = itemInfo(k);
    if (!it) return;
    if (!hqCan('item')) { hqToast('🔒 보조 아이템은 회사 설립 후 해금 — 먼저 창업해 대표가 되어 주세요', 'warn'); return; }
    var price = adminMode() ? 0 : hqNum(it.price), bal = shopBalance();
    if (price > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + it.nm + ' ' + hqUSD(price) + ' · 보유 ' + hqUSD(bal), 'warn'); return; }
    if (!conf) {
      ckConfirm(it.em + ' <b>' + esc(it.nm) + '</b>' + josa(it.nm) + ' <b>' + hqUSD(price) + '</b>에 구매하시겠습니까?<br>'
        + esc(it.note) + ' · 1개 = 팀원 1명 장착 (현재 보유 ' + itemOwn(k) + '개)', function () { itemBuy(k, true); }, { ok: '구매' });
      return;
    }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + price) * 100) / 100;
    itemsOwn()[k] = itemOwn(k) + 1;
    shopSave(); paintShop(); paintItems(); lbPush(true);
    hqToast(it.em + ' ' + it.nm + ' 구매 — ' + hqUSD(price) + ' 차감 · 보유 ' + itemOwn(k) + '개 — 이력서에서 팀원에게 장착하세요', 'ok');
  }
  function equipItem(pid, k) {
    var p = personById(pid), it = itemInfo(k);
    if (!p || !it) return;
    if (itemFree(k) <= 0) {
      hqToast(it.em + ' ' + it.nm + ' — 보유 ' + itemOwn(k) + '개를 이미 ' + itemInUse(k) + '명이 쓰고 있습니다 (사용 중 '
        + itemInUse(k) + '/보유 ' + itemOwn(k) + ')', 'warn'); return;
    }
    if (personItems(p).indexOf(k) >= 0) { hqToast('🎒 이미 장착한 아이템입니다', 'warn'); return; }
    if (personItems(p).length >= CREW_ITEM_SLOTS) {
      hqToast('🎒 보조아이템은 팀원 1명당 최대 ' + CREW_ITEM_SLOTS + '개입니다 — ✕로 하나를 해제하세요 (장착 ' + equipSlotText(p) + ')', 'warn'); return;
    }
    p.items = personItems(p).concat([k]);
    if (hqNum(it.loyal) > 0) setPersonLoyal(p, hqNum(it.loyal));   /* 방어형은 충성도도 함께 오른다 */
    shopSave(); afterBookChange(pid);
    hqToast(it.em + ' ' + it.nm + ' → ' + personName(p) + ' 장착 (' + equipSlotText(p) + ') · ' + it.note, 'ok');
  }
  function unequipItem(pid, k) {
    var p = personById(pid);
    if (!p) return;
    p.items = personItems(p).filter(function (x) { return x !== k; });
    shopSave(); afterBookChange(pid);
    hqToast('🎒 ' + itemName(k) + ' 해제 — 보유 ' + itemOwn(k) + '개 중 사용 중 ' + itemInUse(k), 'ok');
  }
  function itemCardHTML(it) {
    var bal = shopBalance(), own = itemOwn(it.k), use = itemInUse(it.k);
    var lack = !adminMode() && it.price > bal + 1e-9;
    return '<div class="item-c ' + (it.kind === 'def' ? 'def' : 'atk') + '">'
      + '<span class="ic-em" aria-hidden="true">' + it.em + '</span>'
      + '<b>' + esc(it.nm) + '</b><i>' + esc(it.note) + '</i>'
      + '<i class="it-use">사용 중 ' + use + ' / 보유 ' + own + '</i>'
      + '<button type="button" data-itembuy="' + it.k + '"' + ((lack || !hqCan('item')) ? ' aria-disabled="true" disabled' : '')
      + ' title="' + (!hqCan('item') ? '🔒 회사 설립 필요' : (lack ? '잔액 부족' : hqUSD(it.price) + ' 구매')) + '">'
      + (!hqCan('item') ? '🔒 회사 설립 필요' : hqUSD(it.price) + ' 구매') + '</button></div>';
  }
  function paintItems() {
    var host = document.querySelector('[data-items]');
    if (host) host.innerHTML = ITEMS.map(itemCardHTML).join('');
    var xh = document.querySelector('[data-xpbooks]');
    if (xh) {
      xh.innerHTML = XPBOOKS.map(function (b) {
        var price = adminMode() ? 0 : b.price, lack = !adminMode() && price > shopBalance() + 1e-9;
        var have = (typeof bagCount === 'function') ? bagCount(b.k) : 0;
        return '<div class="xp-c"><b>' + b.em + ' ' + esc(b.nm) + '</b><i>+' + b.xp.toLocaleString('en-US') + ' XP 적립</i>'
          + '<i>' + hqUSD(price) + ' · 구매하면 📦 보관함으로</i>'
          + (have ? '<i class="xp-baghave">📦 보관함 ' + have + '권</i>' : '')
          + '<button type="button" data-xpbook="' + b.k + '"' + (lack ? ' aria-disabled="true" disabled' : '') + ' title="'
          + (lack ? '잔액 부족 · ' + hqUSD(price) + ' 필요' : hqUSD(price) + ' 구매 · 📦 보관함에 넣기') + '">'
          + hqUSD(price) + ' 구매</button>'
          + (have ? '<button class="xp-use" type="button" data-xpuse="' + b.k + '" title="📦 보관함에서 꺼내 쓰기 (추가 비용 0원)">📦 사용하기</button>' : '')
          + '</div>';
      }).join('');
    }
    /* 📦 서적 보관함 — 상점·게스트룸 공용 목록 */
    Array.prototype.forEach.call(document.querySelectorAll('[data-bookbag]'), function (host) {
      var bag = (typeof bookBag === 'function') ? bookBag() : {};
      var rows = XPBOOKS.filter(function (b) { return hqNum(bag[b.k]) > 0; });
      var total = (typeof bagTotal === 'function') ? bagTotal() : 0;
      host.innerHTML = '<div class="bb-h">📦 서적 보관함 <em>보유 ' + total + '권 · 구매 시 여기로 들어옵니다</em></div>'
        + (rows.length ? rows.map(function (b) {
          return '<div class="bb-row"><b>' + b.em + ' ' + esc(b.nm) + '</b><i>+' + b.xp.toLocaleString('en-US') + ' XP</i>'
            + '<span class="bb-n">' + hqNum(bag[b.k]) + '권</span>'
            + '<button type="button" data-xpuse="' + b.k + '">📦 사용하기</button></div>';
        }).join('') : '<div class="bb-empty">보관 중인 서적이 없습니다 — 상점 📗 경험치 책에서 구매하면 여기로 들어옵니다</div>');
    });
  }

  /* ── 🛋️ 사무실 인테리어 가구 6종 — 대표(창업)·관리자 모드만 구매 ──────────
     · 수익형(kind:'profit')은 팀원 하루 손익을, 충성형(kind:'loyal')은 전원 충성도를 올린다. */
    var FURN;
  /* 사무실 등급별 해금 — 관리자 모드 ON 이면 무제한 */
    var FURN_MIN;
    var FURN_TIER_NM;
  function furnTierOk(k) {
    var need = FURN_MIN[k], g = OFFICE_GRADE[need];
    if (g == null) return true;
    return myOfficeGrade() >= g;
  }
  function furnNeedNm(k) { return FURN_TIER_NM[FURN_MIN[k]] || '사무실'; }
  function furnInfo(k) { for (var i = 0; i < FURN.length; i++) if (FURN[i].k === k) return FURN[i]; return null; }
  function furnHave(k) { return !!(SHOP.furn && SHOP.furn[k]); }
  function furnList() { return FURN.filter(function (f) { return furnHave(f.k); }); }
  function furnProfit() {
    var v = 0;
    FURN.forEach(function (f) { if (furnHave(f.k) && f.profit) v += f.profit; });
    /* 4차 ⑥⑦ — 모신 전략 고문의 고유 버프 + 전략실 소품을 팀원 수익에 반영 */
    try { v += advBuffProfit(); } catch (e) {}
    try { v += ck5Profit(); } catch (e) {}          /* 5차 — SS 비서·비서몰·대표 아이템 */
    return Math.round(v * 10) / 10;             /* % */
  }
  function furnLoyal() {
    var v = 0;
    FURN.forEach(function (f) { if (furnHave(f.k) && f.loyal) v += f.loyal; });
    /* 4차 ⑥⑦ — 전략 고문 충성 버프 + 전략실·비서실 소품 충성 보너스 */
    try { v += advBuffLoyal(); } catch (e) {}
    try { v += advRoomLoyal(); } catch (e) {}
    try { v += secRoomLoyal(); } catch (e) {}
    try { v += ck5Loyal(); } catch (e) {}           /* 5차 — SS 비서·대표/게스트 아이템 충성 */
    return Math.round(v * 10) / 10;
  }
  function furnBadges() {
    var l = furnList();
    if (!l.length) return '<span class="furn-none">아직 구매한 가구가 없습니다</span>';
    return l.map(function (f) { return '<span class="furn-chip">' + f.em + ' ' + f.nm + '</span>'; }).join('');
  }
  /* ── 개인 사무실 화면 위 가구 배치(좌·중앙·우 코너) ────────────────── */
    var FURN_AT;
    var FURN_POS_KEY;
  function furnPlaceOn() { try { return localStorage.getItem(FURN_POS_KEY) !== '0'; } catch (e) { return true; } }
  function paintFurnLayer() {
    var host = document.getElementById('furnLayer');
    if (!host) return;
    var l = furnList(), on = furnPlaceOn();
    host.innerHTML = l.map(function (f) {
      var p = FURN_AT[f.k] || [50, 50];
      return '<div class="furn-obj" style="left:' + p[0] + '%;top:' + p[1] + '%"><em>' + f.em + '</em>'
        + '<b>' + f.nm + '</b><i>' + f.note + '</i></div>';
    }).join('');
    try { document.body.classList.toggle('furn-off', !on); } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll('[data-furn-tgl]'), function (el) {
      el.textContent = on ? '가구 배치 ON' : '가구 배치 OFF';
    });
    Array.prototype.forEach.call(document.querySelectorAll('#furnToggle'), function (el) {
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  
  function paintFurn() {
    var canBuy = !!SHOP.company;
    var bal = shopBalance();
    var html = FURN.map(function (f) {
      var have = furnHave(f.k), lack = !adminMode() && f.price > bal + 1e-9;
      var tLock = !have && !furnTierOk(f.k);                 /* 사무실 등급 미달 */
      var locked = !have && (!canBuy || tLock);
      var why = (tLock && canBuy) ? ('🔒 ' + furnNeedNm(f.k) + ' 이상 해금') : '🔒 회사 설립 후 해금';
      return '<button type="button" class="furn-b' + (have ? ' owned' : '') + (locked ? ' locked' : '') + '"' + (have ? ' disabled' : ' data-furn-buy="' + f.k + '"' + ((lack || locked) ? ' aria-disabled="true" disabled' : '')) + ' title="' + f.note
        + (tLock ? ' · ' + furnNeedNm(f.k) + ' 이상 해금' : '') + ((!have && lack && !locked) ? ' · 잔액 부족' : '') + '">'
        + '<em>' + f.em + '</em><b>' + f.nm + '</b><i>' + f.note + '</i>'
        + '<u>' + (have ? '보유 중' : (locked ? why : hqUSD(f.price))) + '</u></button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-furn]'), function (el) { el.innerHTML = html; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-furn-cap]'), function (el) {
      el.textContent = furnList().length ? (furnList().length + '종 보유 · 수익 +' + furnProfit() + '% · 충성도 +' + furnLoyal() + '%') : '';
    });
    try { paintFurnLayer(); } catch (e) {}
    try { paintRoomFurn(); } catch (e) {}
  }
  function buyFurn(k, conf) {
    var f = furnInfo(k);
    if (!f || furnHave(k)) return;
    if (!SHOP.company) { hqToast('🔒 회사 설립 후 해금 — 먼저 창업해 대표가 되어 주세요', 'warn'); return; }
    if (!furnTierOk(k)) { hqToast('🔒 ' + f.nm + ' — ' + furnNeedNm(k) + ' 이상 사무실에서 해금됩니다', 'warn'); return; }
    var bal = shopBalance(), cost = adminMode() ? 0 : f.price;
    if (!conf) {
      ckConfirm('🛋️ <b>' + esc(f.nm) + '</b>' + josa(f.nm) + ' <b>' + hqUSD(cost) + '</b>에 구매하시겠습니까?<br>'
        + esc(f.note) + ' · 구매 후 잔액 <b>' + hqUSD(Math.max(0, bal - cost)) + '</b>',
        function () { buyFurn(k, true); }, { ok: '구매' });
      return;
    }
    if (cost > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + f.nm + ' ' + hqUSD(cost) + ' 필요', 'warn'); return; }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + cost) * 100) / 100;
    SHOP.furn = SHOP.furn || {};
    SHOP.furn[k] = 1;
    SHOP.at = new Date().toISOString();
    var lv = f.loyal || 0;
    if (lv) CREW.forEach(function (c) { if (crewHave(c.k) > 0) setLoyal(c.k, lv); });
    shopSave(); paintShop(); lbPush(true);
    hqToast('🛋️ ' + f.nm + ' 구매 완료 — ' + (cost ? hqUSD(cost) + ' 차감 · ' : '') + f.note, 'ok');
  }
  

  /* ── 🤝 스카웃 제의 — AI 팀원이 스스로 수락/거절을 결정한다 ───────────────
     판단: ① 이적료 배율(1.2~2.0배) ② 우리 회사 직급·사무실 등급 ③ 상대 회사와 비교 */
    var OFFICE_GRADE;
  function tierIdx(pnl) {
    var v = hqNum(pnl);
    for (var i = 0; i < TIERS.length; i++) if (v >= TIERS[i][0]) return TIERS.length - i;
    return 0;
  }
  function myOfficeGrade() { return OFFICE_GRADE[SHOP.office || 'default'] || 2; }
  function scoutOffer(k, mult) {
    var c = crewInfo(k);
    if (!c || !vstName || vstName === lbName()) return;
    if (!SHOP.company) { hqToast('먼저 🏢 내 회사를 설립해야 스카웃할 수 있습니다', 'warn'); return; }
    mult = Number(mult) || 1.2;
    var base = crewValue(k), fee = Math.round(base * mult), bal = shopBalance();
    if (fee > bal + 1e-9) { hqToast('이적료가 부족합니다 — ' + hqUSD(fee) + ' 필요 · 보유 ' + hqUSD(bal), 'warn'); return; }
    var hit = rankOf(vstName);
    var their = hit ? hit.r : {};
    var theirPnl = hqNum(their.pnl), myPnl = shopPnl();
    var theirGrade = OFFICE_GRADE[String(their.office || 'default')] || 2;
    var sel = document.getElementById('vstSal');
    var sin = document.getElementById('vstSalIn');
    var mySal = (sin && hqNum(sin.value) > 0) ? Math.round(hqNum(sin.value)) : (sel ? hqNum(sel.value) : 100);
    if (mySal < 10) mySal = 100;
    var theirSt = crewStatOf(their, k);
    /* 이제 충성심은 서버(crew_stats)에 저장돼 있다 — 없으면 예전처럼 80% 가정 */
    var theirLoyal = theirSt ? Math.max(0, Math.min(100, hqNum(theirSt.loyal))) : 80;
    var score = (mult - 1) * 100 + tierIdx(myPnl) * 6 + myOfficeGrade() * 6
      - tierIdx(theirPnl) * 6 - theirGrade * 6 + (myPnl > theirPnl ? 12 : -12)
      + ((mySal - 70) / 50) * 8 + (80 - theirLoyal) * 0.6
      + (typeof charismaBonus === 'function' ? charismaBonus().crew : 0);   /* ✨ 매력 — AI 팀원 스카우트 성공률(차량 옵션 미적용) */
    /* 충성도 85% 이상이면 잔류, 50% 미만이면 쉽게 이적 */
    if (theirLoyal >= 85) score -= 30;
    if (theirLoyal < 50) score += 25;
    var yes = score >= 42;
    if (yes && crewRoom() < 1) {
      hqToast('🏢 사무실 정원이 가득 찼습니다 (' + (crewCap() === Infinity ? '무제한' : crewCap() + '명') + ') — 🏛️ 더 큰 사무실로 이사하거나 한 명과 계약을 종료한 뒤 다시 제의해 주세요', 'warn');
      return;
    }
    var me = lbName();
    var newNm = '';
    if (yes) {
      SHOP.spent = Math.round((hqNum(SHOP.spent) + fee) * 100) / 100;
      /* 👤 새 독립 팀원 객체로 내 회사에 실제 합류 (같은 직종이 있어도 중복 차단하지 않는다) */
      newNm = crewNewName(crewUsedNames(), k);
      SHOP.people = crewPeople();
      SHOP.people.push({
        id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36) + '_' + SHOP.people.length,
        role: k, name: newNm, books: [], pnl: 0, loyal: 85, lv: 1, xp: 0, rank: '',
        sal: Math.round(mySal), careDay: '', fbDay: '', photo: 0,
        hiredAt: new Date().toISOString(), from: vstName || '',
        ret: { n: 0, best: null, worst: null, sum: 0 }
      });
      SHOP.crew = SHOP.people.map(function (p) { return p.role; });
      shopSave();
      try { poachEmit(vstName, k, c.nm); } catch (e) {}   /* 🩹 C2 — 당한 회사에 이적 통보 기록 */
      try { paintShop(); } catch (e) {}
      try { paintOfficeTeam(); } catch (e) {}
      try { paintGrRoom(); } catch (e) {}
      try { lbPush(true); } catch (e) {}
      /* 상대 회사 팀원 수 -1 (내 행은 이미 올렸다) */
      try {
        if (typeof SB_URL !== 'undefined' && hit) {
          fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?name=eq.' + encodeURIComponent(vstName), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                       Prefer: 'return=minimal' },
            body: JSON.stringify({ staff_count: Math.max(0, hqNum(their.staff_count) - 1), updated_at: new Date().toISOString() })
          }).then(function () { lbLoad(); }).catch(function () {});
        }
      } catch (e) {}
    }
    var quote = yes
      ? ('조건이 좋네요 — ' + c.em + ' ' + c.nm + '입니다. 이적료 ' + hqUSD(fee) + ' 확인했고, ' + me + ' 대표님 회사로 옮기겠습니다.'
          + (newNm ? ' (새 이름 ' + newNm + ')' : ''))
      : ('죄송합니다 — 지금 회사(' + (their.company || vstName) + ')에서 ' + (theirPnl >= myPnl ? '성과가 더 좋고' : '안정적이라')
        + ', 이적료 ' + hqUSD(fee) + '로는 옮기기 어렵습니다. 조금 더 얹어주시면 다시 생각해볼게요.');
    /* 🤖 hq-ai 협상 모드 — 실제 AI 팀원이 자기 누적 수익·충성도·제시 연봉을 보고 답한다.
       로딩 표시 → 응답(또는 지연 시 규칙 대사)으로 교체. 채팅 기록은 최종 대사로 한 번만 남긴다. */
    var scBody = document.getElementById('scBody');
    if (scBody) {
      var oldRes = document.getElementById('scResult');
      if (oldRes) oldRes.remove();
      scBody.insertAdjacentHTML('afterbegin', '<div class="sc-res pending" id="scResult">'
        + '<b>💬 ' + esc(c.nm) + ' · 🤖 협상 중</b><span class="tk-dots"><i></i><i></i><i></i></span></div>');
    }
    var offerMsg = '이적료 ' + hqUSD(fee) + ' · 제시 연봉 ' + hqUSD(mySal) + '/일 — ' + me + ' 대표 회사로 오시겠습니까?';
    hqNegotiate({
      kind: 'scout', crewName: c.nm, crewSkill: c.skill || '', rank: 'Lv.' + Math.max(1, hqNum(theirSt && theirSt.lv) || 1),
      lv: Math.max(1, hqNum(theirSt && theirSt.lv) || 1), pnl: theirPnl, loyal: Math.round(theirLoyal),
      curSalary: theirSt && theirSt.sal != null ? hqNum(theirSt.sal) : Math.round(c.pay * CREW_PAY_BASE),
      newSalary: mySal, actionType: yes ? 'scout-accept' : 'scout-reject',
      companyName: their.company || vstName || '', offerSalary: mySal, message: offerMsg,
      decision: yes
    }).then(function (d) {
      var finalQuote = (d && d.reply) ? d.reply : quote;
      var el2 = document.getElementById('scResult');
      if (el2) {
        el2.className = 'sc-res ' + (yes ? 'ok' : 'no') + (d && d.reply ? ' live' : '');
        el2.innerHTML = '<b>💬 ' + esc(c.nm) + (d && d.reply ? ' · 🤖 실시간 협상' : ' · 기본 대사') + '</b><span>“' + esc(finalQuote) + '”</span>';
      }
      var fin = (yes ? '[스카웃 성사 · ' + me + ' → ' + vstName + '] ' : '[스카웃 거절 · ' + me + ' → ' + vstName + '] ')
        + k + ' 1명 · 이적료 ' + hqUSD(fee) + ' · ' + c.em + ' ' + c.nm + ': "' + finalQuote + '"';
      var fkey = (typeof livePerson === 'function') ? livePerson(me, '', (typeof liveLook === 'function' ? liveLook() : null)) : 'me';
      extra.push({ a: fkey, t: nowLabel(), tag: 'general', kind: 'chat', x: fin });
      if (typeof liveInsertRow === 'function') liveInsertRow(fin, 'question', me);
      if (typeof render === 'function') render();
    });
    if (typeof updateCosts === 'function') updateCosts();
    hqToast(yes
      ? '🤝 ' + c.nm + ' 영입 성공! 이적료 ' + hqUSD(fee) + ' 지불 — ' + vstName + ' 대표 회사에서 옮겨왔습니다'
      : '🙅 ' + c.nm + '이(가) 제의를 정중히 거절했습니다 — 이적료를 높이거나 회사 등급을 올려보세요',
      yes ? 'ok' : 'warn');
  }
  
  /* ⑥ Enter 로 전달 — 한글 IME 조합 확정 Enter(isComposing)는 전송하지 않는다 */
  
  
  

  /* ── 🗑️ 캐릭터 삭제 — 지갑·의상·총수익금·직급 모두 초기화 ───────────── */
  function shopDelete() {
    var msg = '캐릭터를 삭제하면 가상화폐 잔액·구매한 의상·총수익금·직급 정보가 모두 삭제됩니다. 정말 삭제할까요?';
    if (!window.confirm(msg)) return;
    var my = lbName();
    var cut = shopPnl() + hqNum(SHOP.pnlCut);   /* 지금까지 누린 총수익금을 상쇄 */
    SHOP = {
      v: 1, granted: false, spent: 0, bonus: 0, prize: 0, pnlCut: cut,
      crew: [], crewDay: quizToday(), owned: shopFree(), offices: {}, office: 'default',
      quizLast: quizToday(), at: new Date().toISOString(),
      /* P1 (2026-11-29) — 초기화 시각을 지갑에 남겨 검색기 P0-2(회의실 가상투자)가
         '초기화로 사라진 원금'을 다시 더하지 않도록 맞춘다. */
      resetAt: Date.now()
    };
    shopSave();
    try { applyOffice('default'); } catch (e) {}
    try { guestModel = { sex: 'm', fit: 'black', acc: 'none', face: '1' }; } catch (e) {}
    try { if (typeof resetChairman === 'function') resetChairman(); } catch (e) {}
    try { syncCustomizer(); } catch (e) {}
    /* 순위 서버 행도 삭제(권한 없으면 0으로 덮어쓰기) */
    try {
      if (typeof SB_URL !== 'undefined') {
        fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?name=eq.' + encodeURIComponent(my), {
          method: 'DELETE', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }
        }).then(function (r) {
          if (r && r.ok) { lbLoad(); return; }
          return fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                       Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify({ name: my, balance: 0, pnl: 0, outfits_count: 0, updated_at: new Date().toISOString() })
          }).then(function () { lbLoad(); });
        }).catch(function () {});
      }
    } catch (e) {}
    paintShop();
    hqToast('🗑️ 캐릭터를 삭제했습니다 — 지갑·구매 의상·총수익금·직급이 모두 초기화됐습니다', 'warn');
  }

  



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
document.addEventListener('click', function (e) {
    var rb = e.target.closest('[data-gbreply]');
    if (rb) {
      e.preventDefault();
      var key = rb.getAttribute('data-gbreply');
      var form = rb.closest('.gb-i').querySelector('.gb-form');
      if (form) {
        form.hidden = !form.hidden;
        if (!form.hidden) { var i = form.querySelector('input'); if (i) setTimeout(function () { i.focus(); }, 30); }
      }
      return;
    }
    var sb = e.target.closest('[data-gbsend]');
    if (sb) { e.preventDefault(); gbReplySend(sb.getAttribute('data-gbsend')); return; }
    var go = e.target.closest('[data-vst-scout]');
    if (go) { e.preventDefault(); if (scoutBlocked()) return; openScout(go.getAttribute('data-vst-scout')); return; }
    var gw = e.target.closest('[data-vst-ward]');
    if (gw) { e.preventDefault(); openWardrobe(gw.getAttribute('data-vst-ward')); return; }
    var wt = e.target.closest('[data-wrd-try]');
    if (wt) { e.preventDefault(); wrdTryOn(wt.getAttribute('data-wrd-try')); return; }
    var wt0 = e.target.closest('[data-wrd-try-reset]');
    if (wt0) { e.preventDefault(); wrdTryOn(''); return; }
    if (e.target.closest('[data-scout-close]')) {
      var sm = document.getElementById('scoutModal');
      if (sm) { sm.classList.remove('open'); sm.setAttribute('aria-hidden', 'true'); }
      return;
    }
    if (e.target.closest('[data-wrd-close]')) {
      var wm = document.getElementById('wrdModal');
      if (wm) { wm.classList.remove('open'); wm.setAttribute('aria-hidden', 'true'); }
      return;
    }
  });
  CHOKO_PINK = { full: 'assets/crew/choko-pink-full.webp?v=20261201b',
                 thumb: 'assets/crew/choko-pink-thumb.webp?v=20261201b' };
  TALK_K = ''; TALK_RES = null; TALK_ACT = ''; TALK_NEGO = null;
  BOOKS = [
    { k: 'ma',       nm: '📘 이평선 정배열 교본',        price: 450, tag: '이평선 정배열' },
    { k: 'ichimoku', nm: '☁️ 일목균형표 구름돌파 비급',   price: 540, tag: '일목 구름돌파' },
    { k: 'volume',   nm: '📈 거래량 돌파 매수법',        price: 590, tag: '거래량 돌파' },
    { k: 'rsi',      nm: '📉 RSI 과매도 저점 포착',      price: 630, tag: 'RSI 과매도' },
    { k: 'vcp',      nm: '⚡ VCP 변동성 축소 비급',      price: 680, tag: 'VCP·쌍바닥' },
    { k: 'wb',       nm: '💎 W쌍바닥 반등 전략서',        price: 720, tag: 'W쌍바닥' },
    { k: 'elliott',  nm: '🌊 엘리어트 3파동 정석',       price: 810, tag: '엘리어트 3파' },
    { k: 'atr',      nm: '🛡️ ATR 트레일링 스탑 교본',    price: 900, tag: 'ATR 트레일링' },
    { k: 'fg',       nm: '😨 공포·탐욕 역발상 투자',     price: 990, tag: '공포탐욕 역발상' },
    { k: 'kelly',    nm: '👑 켈리 비중·리스크 마스터',    price: 1260, tag: '켈리·리스크' }
  ];
  CREW_BOOK_MAX = 3;
  BOOK_EFF = {
    ma: '운용 폭 +4% (상승·하락 모두 확대 · 약세장 +2%)', ichimoku: '운용 폭 +4% (상승·하락 모두 확대 · 약세장 +2%)',
    volume: '운용 폭 +4% (상승·하락 모두 확대 · 약세장 +2%)', vcp: '운용 폭 +4% (상승·하락 모두 확대 · 약세장 +2%)',
    wb: '운용 폭 +4% (상승·하락 모두 확대 · 약세장 +2%)',
    elliott: '운용 폭 +4% (상승·하락 모두 확대 · 약세장 +2%)', rsi: '운용 폭 +4% (상승·하락 모두 확대 · 약세장 +2%)',
    atr: '운용 폭 −6% (손실·이익 모두 축소 · 약세장 −3%)', kelly: '운용 폭 −6% (손실·이익 모두 축소 · 약세장 −3%)',
    fg: '공포 30 이하 +3% · 탐욕 70 이상 −2% (그 사이 0 · 약세장 절반)'
  };
  FURN = [
    { k: 'desk6',    em: '🖥️', nm: '6모니터 트레이딩 데스크', price: 540, profit: 8,  note: '팀원 수익 +8%' },
    { k: 'espresso', em: '☕', nm: '에스프레소 머신',         price: 360,  loyal: 8,   note: '전원 충성도 +8%' },
    { k: 'bull',     em: '🐂', nm: '황금 황소 트로피',        price: 680, loyal: 20, profit: 6,  note: '충성도 +20% · 수익 +6%' },
    { k: 'sofa',     em: '🛋️', nm: 'VIP 가죽 소파',           price: 990, loyal: 24,  note: '전원 충성도 +24%' },
    { k: 'aqua',     em: '🐠', nm: '오션 아쿠아리움',         price: 1580, loyal: 36, profit: 10,  note: '충성도 +36% · 수익 +10%' },
    { k: 'bar',      em: '🍾', nm: '샴페인 라운지 바',        price: 2250, loyal: 50, profit: 20, note: '충성도 +50% · 수익 +20%' }
  ];
  FURN_MIN = { espresso: 'garage', desk6: 'garage', bull: 'wall', sofa: 'wall', aqua: 'sky', bar: 'sky' };
  FURN_TIER_NM = { garage: '단칸방', default: '대회의실', sky: '스카이 라운지', wall: '월가 플로어', cyber: '사이버 커맨드', salon: '스위스 살롱' };
  FURN_AT = { desk6: [15, 60], espresso: [31, 45], bull: [50, 33],
                  sofa: [79, 60], aqua: [66, 33], bar: [21, 33] };
  FURN_POS_KEY = 'ckq-furn-place';
document.addEventListener('click', function (e) {
    if (!e.target.closest('#furnToggle')) return;
    e.preventDefault(); e.stopPropagation();
    var on = !furnPlaceOn();
    try { localStorage.setItem(FURN_POS_KEY, on ? '1' : '0'); } catch (err) {}
    paintFurnLayer();
    hqToast(on ? '🛋️ 가구 배치 ON — 사무실 화면에 인테리어가 표시됩니다' : '🛋️ 가구 배치 OFF — 화면을 비웠습니다', on ? 'ok' : 'warn');
  });
document.addEventListener('click', function (e) {
    var fb = e.target.closest('[data-furn-buy]');
    if (!fb) return;
    e.preventDefault();
    buyFurn(fb.getAttribute('data-furn-buy'));
  });
  OFFICE_GRADE = { garage: 1, default: 2, wall: 4, sky: 5, cyber: 6, salon: 7 };
document.addEventListener('input', function (e) {
    var tp2 = e.target.closest('[data-talk-pct]');
    var ta2 = e.target.closest('[data-talk-pay]');
    if (tp2 || ta2) {
      var tk2 = (tp2 || ta2).getAttribute(tp2 ? 'data-talk-pct' : 'data-talk-pay');
      if (tp2 && ta2) ta2.value = '';
      if (ta2 && !tp2) { var pp = document.querySelector('[data-talk-pct="' + tk2 + '"]'); if (pp) pp.value = ''; }
      var tv2 = document.querySelector('[data-talk-prev="' + tk2 + '"]');
      if (tv2) {
        var pI = document.querySelector('[data-talk-pct="' + tk2 + '"]');
        var aI = document.querySelector('[data-talk-pay="' + tk2 + '"]');
        tv2.innerHTML = talkCmp(tk2, pI ? pI.value : '', aI ? aI.value : '');
      }
      return;
    }
    var pi = e.target.closest('[data-pay-in]');
    if (pi) {
      var h = document.querySelector('[data-pay-hint="' + pi.getAttribute('data-pay-in') + '"]');
      if (h) h.innerHTML = payHint(pi.getAttribute('data-pay-in'), pi.value);
      return;
    }
    if (e.target.id === 'bulkPayIn') {
      var s2 = document.querySelector('[data-bulk-sum]');
      if (s2) s2.innerHTML = bulkSum(e.target.value);
    }
  });
document.addEventListener('keydown', function (e) {
    var mi = e.target.closest ? e.target.closest('[data-talk-msg]') : null;
    if (!mi) return;
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault(); e.stopPropagation();
    var mk = mi.getAttribute('data-talk-msg');
    if (mk) talkChat(mk);
  });
document.addEventListener('change', function (e) {
    var bs = e.target.closest('[data-bookof]');
    if (bs) {
      var bkK = bs.getAttribute('data-bookof'), bkNew = bs.value;
      if (bkNew) {
        if (!bookHave(bkNew)) { hqToast('🔒 아직 보유하지 않은 교본입니다', 'warn'); return; }
        if (!equipBook(bkK, bkNew)) { afterBookChange(bkK); return; }
      } else { setBooks(bkK, []); }
      afterBookChange(bkK);
      var cc = crewInfo(bkK);
      hqToast(bs.value ? ('📘 ' + (cc ? cc.nm : '') + '에게 ' + ((bookInfo(bs.value) || {}).nm || '') + ' 장착 — 운용 효율 +15%')
        : '📘 교본 장착을 해제했습니다', 'ok');
      return;
    }
    var sel = e.target.closest('[data-rank]');
    if (!sel) return;
    /* 2026-11-29 — 직급은 사람 객체(person.rank)에 저장하고, 바꾼 즉시
       요약 줄·이력서 배지·부서장(리더십)·회사 방문·면담·lbPush 서버 데이터까지 한 번에 다시 그린다. */
    var pid = sel.getAttribute('data-rank'), nm = sel.value;
    var p = personById(pid);
    if (p) {
      var need = rankNeedLv(nm);
      if (personLv(p) < need) {
        hqToast('🔒 ' + nm + ' 은(는) Lv.' + need + ' 부터 해금됩니다 — 지금은 Lv.' + personLv(p)
          + ' · 해금된 직급 중에서 골라 주세요', 'warn');
        try { sel.value = personRank(p); } catch (e) {}      /* 표시도 원래 직급으로 되돌린다 */
        try { paintOfficeTeam(); } catch (e) {}
        return;
      }
      p.rank = nm;
      shopSave();
    } else {
      SHOP.rank = SHOP.rank || {};
      SHOP.rank[pid] = nm;
      shopSave();
    }
    afterBookChange(pid);
    var c = crewInfo(pid);
    hqToast('🎖️ ' + (p ? personName(p) + ' · ' : '') + (c ? c.nm : pid) + ' 직급 → ' + nm
      + (deptLeaderOf(p && p.dept) ? ' · 부서장 리더십 반영' : ''), 'ok');
  });
document.addEventListener('click', function (e) {
    /* 📄 이력서 · 📘 교본 장착/해제 */
    var rs = e.target.closest('[data-resume]');
    if (rs) { e.preventDefault(); e.stopPropagation(); openResume(rs.getAttribute('data-resume')); return; }
    if (e.target.closest('[data-resume-close]') || e.target.id === 'resumeModal') { closeResume(); return; }
    var rmv = e.target.closest('[data-bkrm]');
    if (rmv) {
      e.preventDefault(); e.stopPropagation();
      var rk = rmv.getAttribute('data-bkcrew');
      var rb = rmv.getAttribute('data-bkrm');
      unequipBook(rk, rb);
      afterBookChange(rk);
      hqToast('📘 ' + bookName(rb) + ' 장착 해제 — 장착 ' + booksOf(rk).length + '/' + CREW_BOOK_MAX + '권', 'warn');
      return;
    }
    var mnt = e.target.closest('[data-bkmount]');
    if (mnt) {
      e.preventDefault(); e.stopPropagation();
      var mk = mnt.getAttribute('data-bkcrew'), mb = mnt.getAttribute('data-bkmount');
      if (equipBook(mk, mb)) hqToast('📘 ' + bookName(mb) + ' 장착 — ' + booksOf(mk).length + '/' + CREW_BOOK_MAX + '권 · 운용 배수 ×' + crewBookMul(mk).toFixed(2), 'ok');
      afterBookChange(mk);
      return;
    }
    /* 💰 성과금 — 금액 직접 지정 */
    var pt = e.target.closest('[data-pay-toggle]');
    if (pt) {
      e.preventDefault(); e.stopPropagation();
      var pk = pt.getAttribute('data-pay-toggle');
      var pn = document.querySelector('[data-pay-panel="' + pk + '"]');
      if (pn) {
        var show = pn.hidden;
        Array.prototype.forEach.call(document.querySelectorAll('.om-pay[data-pay-panel]'), function (x) { x.hidden = true; });
        pn.hidden = !show;
        if (show) { var pi = pn.querySelector('[data-pay-in]'); if (pi) setTimeout(function () { pi.focus(); }, 40); }
      }
      return;
    }
    /* ⑧ 빠른 증감 칩 — −20% · −10% · +$2 · +$5 (누르면 입력값에 바로 반영) */
    var tq = e.target.closest('[data-talk-quick]');
    if (tq) {
      e.preventDefault(); e.stopPropagation();
      var tqk = tq.getAttribute('data-talk-k'), mode = tq.getAttribute('data-talk-quick');
      var tp = document.querySelector('[data-talk-pct="' + tqk + '"]'), ta = document.querySelector('[data-talk-pay="' + tqk + '"]');
      if (mode === 'p-20' || mode === 'p-10') {
        if (tp) tp.value = (mode === 'p-20' ? '-20' : '-10');
        if (ta) ta.value = '';
      } else {
        var addAmt = (mode === 'amt+5') ? 5 : 2;
        if (ta) ta.value = String(Math.round(crewSalary(tqk) + addAmt));
        if (tp) tp.value = '';
      }
      var tv = document.querySelector('[data-talk-prev="' + tqk + '"]');
      if (tv) tv.innerHTML = talkCmp(tqk, tp ? tp.value : '', ta ? ta.value : '');
      return;
    }
    /* ⑥ 전달 버튼 — 급여 변동 없이 한마디만 보낸다 */
    var snd = e.target.closest('[data-talk-send]');
    if (snd) { e.preventDefault(); e.stopPropagation(); talkChat(snd.getAttribute('data-talk-send')); return; }
    /* ⑨ 역제안 수락 / 강행 / 철회 */
    var ng = e.target.closest('[data-talk-nego]');
    if (ng) { e.preventDefault(); e.stopPropagation(); talkNegoPick(ng.getAttribute('data-talk-k'), ng.getAttribute('data-talk-nego')); return; }
    var pq = e.target.closest('[data-pay-quick]');
    if (pq) {
      e.preventDefault(); e.stopPropagation();
      var qk = pq.getAttribute('data-pay-k'), qv = pq.getAttribute('data-pay-quick');
      var qp = document.querySelector('[data-pay-panel="' + qk + '"]'), qi = qp ? qp.querySelector('[data-pay-in]') : null;
      if (qi) { qi.value = qv; }
      var qh = document.querySelector('[data-pay-hint="' + qk + '"]');
      if (qh) qh.innerHTML = payHint(qk, qv);
      return;
    }
    var pg2 = e.target.closest('[data-pay-go]');
    if (pg2) {
      e.preventDefault(); e.stopPropagation();
      var gk = pg2.getAttribute('data-pay-go');
      var gp = document.querySelector('[data-pay-panel="' + gk + '"]'), gi = gp ? gp.querySelector('[data-pay-in]') : null;
      payCrew(gk, gi ? gi.value : 0);
      return;
    }
    var bq = e.target.closest('[data-bulk-quick]');
    if (bq) {
      e.preventDefault(); e.stopPropagation();
      var bi = document.getElementById('bulkPayIn');
      if (bi) bi.value = bq.getAttribute('data-bulk-quick');
      var bs2 = document.querySelector('[data-bulk-sum]');
      if (bs2) bs2.innerHTML = bulkSum(bq.getAttribute('data-bulk-quick'));
      return;
    }
    if (e.target.closest('[data-bulk-go]')) {
      e.preventDefault(); e.stopPropagation();
      var bi2 = document.getElementById('bulkPayIn');
      payCrewAll(bi2 ? bi2.value : 0);
      return;
    }
    var cr = e.target.closest('[data-care]');
    if (cr) { e.preventDefault(); crewCare(cr.getAttribute('data-care')); return; }
    var bk = e.target.closest('[data-book]');
    if (bk) { e.preventDefault(); bookBuy(bk.getAttribute('data-book')); return; }
    var gf = e.target.closest('[data-gift]');
    if (gf) { e.preventDefault(); crewGift(gf.getAttribute('data-gift')); return; }
    var tk = e.target.closest('[data-talk]');
    if (tk) { e.preventDefault(); e.stopPropagation(); openTalk(tk.getAttribute('data-talk')); return; }
    var ta = e.target.closest('[data-talk-act]');
    if (ta) { e.preventDefault(); e.stopPropagation(); talkAct(ta.getAttribute('data-talk-k'), ta.getAttribute('data-talk-act')); return; }
    if (e.target.closest('[data-talk-close]') || e.target.id === 'talkModal') { closeTalk(); return; }
    var sc = e.target.closest('[data-scout]');
    if (sc) { e.preventDefault(); scoutOffer(sc.getAttribute('data-scout'), sc.getAttribute('data-mult')); return; }
  });
document.addEventListener('click', function (e) {
    if (e.target.closest('[data-quiz]')) { e.preventDefault(); openQuiz(); return; }
    if (e.target.closest('#qzClose')) { closeQuiz(); return; }
    var qb = e.target.closest('[data-qz]');
    if (qb) { quizAnswer(Number(qb.getAttribute('data-qz'))); return; }
    var cb = e.target.closest('[data-crewbuy]');
    if (cb) { e.preventDefault(); crewBuy(cb.getAttribute('data-crewbuy'), cb.getAttribute('data-qty')); return; }
    var of = e.target.closest('[data-office]');
    if (of) { e.preventDefault(); officeBuy(of.getAttribute('data-office')); return; }
    var osl = e.target.closest('[data-officesell]');
    if (osl) { e.preventDefault(); officeSell(osl.getAttribute('data-officesell')); return; }
    var vrow = e.target.closest('[data-visit]');
    if (vrow && !e.target.closest('[data-lb] ~ *')) { e.preventDefault(); openVisit(vrow.getAttribute('data-visit')); return; }
    if (e.target.closest('#vstClose')) { closeVisit(); return; }
    if (e.target.closest('#vstBack')) {
      e.preventDefault();
      closeVisit();
      /* 상세를 순위표에서 바로 열었으면, 돌아갈 곳은 회사 목록(회사방문 창)이다 */
      var vm = document.getElementById('visitModal');
      if (vm && !vm.classList.contains('open')) openRoom('visit');
      return;
    }
    if (e.target.closest('[data-vnote]')) { e.preventDefault(); visitNote(); return; }
    var bt = e.target.closest('[data-battle]');
    if (bt) { e.preventDefault(); battleSend(bt.getAttribute('data-battle')); return; }
    if (e.target.closest('[data-cogoto]')) {
      e.preventDefault();
      /* 🛠️ P0-10 — 상점 안의 창업 카드(지금 보이는 것)로 바로 데려간다 */
      var cbx = null;
      Array.prototype.forEach.call(document.querySelectorAll('[data-company-box]'), function (b) { if (!cbx && b.offsetParent !== null) cbx = b; });
      if (!cbx) cbx = document.querySelector('[data-company-box]');
      if (cbx) { cbx.scrollIntoView({ block: 'center', behavior: 'smooth' }); var ci = cbx.querySelector('[data-co-in]'); if (ci) setTimeout(function () { ci.focus(); }, 420); }
      var cw = document.getElementById('wallet') || document.querySelector('.shop-wallet');
      hqToast('🏢 회사명을 적고 창업하면 AI 팀원을 채용할 수 있습니다', 'ok');
      return;
    }
    if (e.target.closest('[data-cofound]')) { e.preventDefault(); companyFound(); return; }
    if (e.target.closest('[data-coclear]')) {
      e.preventDefault();
      if (!window.confirm('회사명을 변경하면 지금 회사 이름이 순위표에서 사라집니다. 계속할까요?')) return;
      SHOP.company = ''; shopSave(); paintShop(); lbPush(true);
      hqToast('회사명을 비웠습니다 — 새 이름으로 다시 설립할 수 있어요', 'warn');
      return;
    }
    if (e.target.closest('[data-del]')) { e.preventDefault(); shopDelete(); return; }
  });
});
