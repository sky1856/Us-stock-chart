/* ============================================================
   ChoKo QUANT — 전역 검색 개선 (scripts/search-enhance.js)

   왜 별도 파일인가: ui.js 는 IIFE 클로저라서 searchResults /
   renderSearchPop / select / A(종목 분석)가 밖에서 보이지 않는다.
   그래서 이 파일은 ui.js 를 직접 고치지 않고, build.py 가 ui.js
   <script> 바로 뒤에 붙이는 DOM 레벨 확장으로 동작한다.
   전역 검색 입력(#globalSearch)의 프로퍼티 핸들러(oninput /
   onfocus / onkeydown)를 교체해 같은 #searchPop 에 직접 그린다.
   문서 단위 클릭-닫기, ⌘K 포커스, 모바일 relocateSearch() 는
   ui.js 쪽 addEventListener라 그대로 유지된다.

   데이터 출처 (새 필드 없음):
   - 종목 메타: window.MARKET.tickers (t/n/nk/sk/s/r)
   - 가격·등락률: window.MARKET.series[t].c 마지막 두 종가
   - 신호 칩: 현재 렌더된 스캐너 행(.srow)의 점수(.sg2 .sc)를
     window.QE.labelOf() 로 변환 — 앱 자체 라벨만 쓴다.
     해당 종목 행이 목록에 없으면(프리셋·상태 탭 필터) 칩은 생략한다.

   동작:
   1. 초성 검색 — "ㅌㅅㄹ"→테슬라, "ㅇㅍ"→애플 (한글명 nk 기준)
   2. 오타 허용 — 티커 1글자 편집 거리까지 (예: NVD→NVDA)
   3. 드롭다운에 종가·등락률·신호 칩 표시
   4. 전역 검색어가 사이드바 목록(#listSearch)도 함께 거른다
   5. 최근 검색(localStorage, 최대 5개) — 입력이 비었을 때 포커스 시 표시
   6. 빈 결과 — "검색 결과가 없습니다" + 비슷한 종목 제안

   알려진 한계: 종목 선택은 스캐너 행 클릭(select())을 빌려서
   하므로, 프리셋·상태 탭 필터에 가려져 목록에 없는 종목은
   바로 열 수 없고 안내 문구를 보여준다. ui.js 안의 select()를
   직접 부르는 정식 패치가 후속 작업이다.
   ============================================================ */
(function () {
  'use strict';

  var RECENT_KEY = 'apex.searchRecent.v1';
  var MAX_RESULTS = 8, MAX_RECENT = 5;
  var CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  var CHO_RE = /^[ㄱ-ㅎ]+$/;
  var SIGNAL_CLS = { strongbuy: 'sb', buy: 'b', watch: 'w', sell: 's', strongsell: 'ss' };

  /* 현재 드롭다운에 뜬 선택 가능 종목 (키보드 이동·Enter 선택용) */
  var items = [], hiIndex = -1;
  /* 전역 검색을 시작하기 직전의 목록 검색어 — 선택 후 목록을 원상복구하는 기준 */
  var preListQ = null;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------------- 초성 ---------------- */
  function choseongOf(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xAC00 && c <= 0xD7A3) out += CHO[Math.floor((c - 0xAC00) / 588)];
      else out += s[i];
    }
    return out;
  }

  /* 편집 거리 1 이하인지 (티커 오타 허용용) */
  function editDist1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; }
      else {
        edits++;
        if (edits > 1) return false;
        if (a.length > b.length) i++;
        else if (b.length > a.length) j++;
        else { i++; j++; }
      }
    }
    if (i < a.length || j < b.length) edits++;
    return edits === 1;
  }

  /* ---------------- 데이터 (window.MARKET / window.QE 만 사용) ---------------- */
  function tickers() {
    var M = window.MARKET;
    return (M && M.tickers) || [];
  }
  function bySymbol(t) {
    var list = tickers();
    for (var i = 0; i < list.length; i++) if (list[i].t === t) return list[i];
    return null;
  }
  function priceOf(t) {
    try {
      var M = window.MARKET;
      if (!M || !M.series) return null;
      var s = M.series[t];
      if (!s || !s.c || !s.c.length) return null;
      var n = s.c.length, last = s.c[n - 1], prev = n > 1 ? s.c[n - 2] : null;
      if (last == null || isNaN(last)) return null;
      return { price: last, change: (prev != null && prev) ? last / prev - 1 : 0 };
    } catch (e) { return null; }
  }
  function fmtPrice(v) {
    if (v == null || isNaN(v)) return '—';
    return Math.abs(v) >= 1000 ? v.toFixed(0) : v.toFixed(2);
  }
  function fmtPct(v) {
    if (v == null || isNaN(v)) return '—';
    return (v > 0 ? '+' : '') + (v * 100).toFixed(2) + '%';
  }
  /* 신호 칩: 렌더된 스캐너 행의 점수를 앱 자체 QE.labelOf 로 변환 */
  function signalOf(t) {
    try {
      var row = $('#scanList .srow[data-t="' + t + '"]');
      if (!row) return null;
      var sc = $('.sg2 .sc', row);
      if (!sc) return null;
      var score = parseFloat(sc.textContent);
      if (isNaN(score) || !window.QE || !window.QE.labelOf) return null;
      var lab = window.QE.labelOf(score);
      return lab ? { key: lab.key, ko: lab.ko } : null;
    } catch (e) { return null; }
  }

  /* ---------------- 검색 (기존 점수 체계 유지 + 초성·오타 추가) ---------------- */
  function scoreTicker(x, q, qCho) {
    var t = (x.t || '').toLowerCase(), n = (x.n || '').toLowerCase();
    var nk = (x.nk || '').toLowerCase(), sk = (x.sk || '').toLowerCase();
    if (t === q) return 100;
    if (t.indexOf(q) === 0) return 90;
    if (nk.indexOf(q) === 0) return 80;
    if (n.indexOf(q) === 0) return 70;
    if (qCho) {
      var nkCho = choseongOf(x.nk || '');
      if (nkCho.indexOf(q) === 0) return 75;
      if (nkCho.indexOf(q) >= 0) return 45;
    }
    if (q.length >= 3 && editDist1(t, q)) return 60;
    if ((t + ' ' + n + ' ' + nk + ' ' + sk).indexOf(q) >= 0) return 40;
    return 0;
  }
  function searchEnhanced(q) {
    q = (q || '').trim().toLowerCase();
    if (!q) return [];
    var qCho = CHO_RE.test(q);
    var out = tickers().map(function (x) { return { x: x, s: scoreTicker(x, q, qCho) }; })
      .filter(function (r) { return r.s > 0; });
    out.sort(function (a, b) { return b.s - a.s || (a.x.r || 999) - (b.x.r || 999); });
    return out.slice(0, MAX_RESULTS).map(function (r) { return r.x; });
  }
  function suggestionsFor(q) {
    q = (q || '').trim().toLowerCase();
    var c = q.charAt(0), list = [];
    tickers().filter(function (x) {
      return (x.t || '').toLowerCase().indexOf(c) === 0 || (x.nk || '').indexOf(q.charAt(0)) === 0;
    }).sort(function (a, b) { return (a.r || 999) - (b.r || 999); }).slice(0, 3).forEach(function (x) { list.push(x); });
    if (list.length < 3) {
      tickers().slice().sort(function (a, b) { return (a.r || 999) - (b.r || 999); }).forEach(function (x) {
        if (list.length < 3 && list.indexOf(x) < 0) list.push(x);
      });
    }
    return list;
  }

  /* ---------------- 최근 검색 ---------------- */
  function recentLoad() {
    try {
      var o = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(o) ? o.filter(function (t) { return typeof t === 'string' && bySymbol(t); }) : [];
    } catch (e) { return []; }
  }
  function recentSave(list) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT))); } catch (e) { /* 저장 실패 시 무시 */ }
  }
  function recentAdd(t) {
    var list = recentLoad().filter(function (x) { return x !== t; });
    list.unshift(t);
    recentSave(list);
  }

  /* ---------------- 렌더링 ---------------- */
  function hitHtml(x) {
    var p = priceOf(x.t), sig = signalOf(x.t);
    var px = p ? '<span style="flex:0 0 auto;text-align:right;font-variant-numeric:tabular-nums;">$' + fmtPrice(p.price) +
      ' <i style="font-style:normal" class="' + (p.change > 0 ? 'pos' : p.change < 0 ? 'neg' : '') + '">' + fmtPct(p.change) + '</i></span>' : '';
    var chip = sig ? '<span class="chip ' + (SIGNAL_CLS[sig.key] || '') + '" style="flex:0 0 auto;">' + esc(sig.ko) + '</span>' : '';
    return '<div class="hit" data-t="' + esc(x.t) + '"><b>' + esc(x.t) + '</b><span>' + esc(x.nk) + ' · ' + esc(x.n) + '</span>' + px + chip + '</div>';
  }
  function bindHits(pop) {
    $$('.hit', pop).forEach(function (h, i) {
      h.onclick = function () { pick(h.dataset.t); };
      h.onmouseenter = function () {
        hiIndex = i;
        $$('.hit', pop).forEach(function (o, j) { o.classList.toggle('act', j === i); });
      };
    });
  }
  function render(q) {
    var pop = $('#searchPop');
    if (!pop) return;
    var query = (q == null ? $('#globalSearch').value : q);
    if (!query.trim()) { renderRecent(); return; }
    var res = searchEnhanced(query);
    items = res; hiIndex = -1;
    if (!res.length) { renderEmpty(query); return; }
    pop.innerHTML = res.map(hitHtml).join('');
    pop.classList.add('on');
    bindHits(pop);
  }
  function renderRecent() {
    var pop = $('#searchPop');
    if (!pop) return;
    items = recentLoad().map(bySymbol).filter(function (x) { return !!x; });
    hiIndex = -1;
    if (!items.length) { pop.classList.remove('on'); pop.innerHTML = ''; return; }
    pop.innerHTML = '<div style="padding:6px 10px 2px;font-size:12px;color:var(--txt2);">최근 검색</div>' +
      items.map(hitHtml).join('');
    pop.classList.add('on');
    bindHits(pop);
  }
  function renderEmpty(q) {
    var pop = $('#searchPop');
    if (!pop) return;
    var sug = suggestionsFor(q);
    items = sug; hiIndex = -1;
    pop.innerHTML = '<div style="padding:10px 12px 4px;font-size:13px;">검색 결과가 없습니다</div>' +
      (sug.length ? '<div style="padding:0 12px 4px;font-size:12px;color:var(--txt2);">비슷한 종목을 확인해 보세요</div>' +
        sug.map(hitHtml).join('') : '');
    pop.classList.add('on');
    bindHits(pop);
  }

  /* ---------------- 선택: 스캐너 행 클릭으로 ui.js 의 select()를 빌린다 ---------------- */
  function selectViaRow(t) {
    var ls = $('#listSearch');
    if (ls) {
      ls.value = t;
      ls.dispatchEvent(new Event('input', { bubbles: true }));
    }
    var row = $('#scanList .srow[data-t="' + t + '"]');
    if (row) { row.click(); return true; }
    return false;
  }
  function pick(t) {
    var gs = $('#globalSearch'), pop = $('#searchPop'), ls = $('#listSearch');
    /* 검색 세션 시작 전 목록 검색어로 되돌린다 (onInput 이 덮어쓰기 전 값) */
    var prevListQ = preListQ != null ? preListQ : (ls ? ls.value : '');
    preListQ = null;
    recentAdd(t);
    if (pop) pop.classList.remove('on');
    if (gs) gs.value = '';
    if (selectViaRow(t)) {
      /* 목록 필터를 검색 전 상태로 되돌린다 */
      if (ls && ls.value !== prevListQ) {
        ls.value = prevListQ;
        ls.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    /* 프리셋·상태 탭 필터에 가려져 행이 없을 때: 필터는 건드리지 않고 안내만 한다 */
    if (ls && ls.value !== prevListQ) {
      ls.value = prevListQ;
      ls.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (pop) {
      pop.innerHTML = '<div style="padding:10px 12px;font-size:13px;line-height:1.6;">' + esc(t) +
        ' 종목이 현재 목록 필터(프리셋·상태 탭)에 가려져 있어 바로 열 수 없습니다.<br>' +
        '필터를 전체로 바꾸고 다시 선택해 주세요.</div>';
      pop.classList.add('on');
    }
  }

  /* ---------------- 핸들러 (ui.js wire() 가 단 프로퍼티 핸들러를 교체) ---------------- */
  function onInput() {
    var gs = $('#globalSearch'), ls = $('#listSearch'), q = gs.value;
    if (!q.trim()) preListQ = null;
    else if (preListQ == null) preListQ = ls ? ls.value : '';
    /* 전역 검색 → 사이드바 목록도 함께 거른다 (통합 검색) */
    if (ls && ls.value !== q) {
      ls.value = q;
      ls.dispatchEvent(new Event('input', { bubbles: true }));
    }
    render(q);
  }
  function onFocus() {
    if (this.value) render(this.value);
    else renderRecent();
  }
  function onKey(e) {
    var pop = $('#searchPop');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      hiIndex = hiIndex < 0 ? (e.key === 'ArrowDown' ? 0 : items.length - 1) : (hiIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      $$('.hit', pop).forEach(function (h, i) { h.classList.toggle('act', i === hiIndex); });
    } else if (e.key === 'Enter') {
      if (items.length) pick(items[hiIndex >= 0 ? hiIndex : 0].t);
    } else if (e.key === 'Escape') {
      pop.classList.remove('on');
      this.blur();
    }
  }

  function init() {
    var gs = $('#globalSearch');
    /* MARKET 이 없으면 원래 검색을 그대로 둔다 */
    if (!gs || !window.MARKET || !window.MARKET.tickers) return;
    gs.oninput = onInput;
    gs.onfocus = onFocus;
    gs.onkeydown = onKey;
  }
  /* ui.js 의 start()가 DOMContentLoaded 에 wire() 를 하므로, 그 뒤에 등록돼야 한다 */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
