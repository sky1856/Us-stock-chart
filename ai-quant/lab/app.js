/* ══════════════════════════════════════════════════════════════════════════
   초코퀀트 AI — 3D 우주선 연구소 (ai-quant/lab/)
   · Three.js r147(저장소 vendored) WebGL + PMREM 환경반사
   · 메인 연구실(화이트-실버 우주선 베이) + 창밖 자전하는 3D 지구
   · 옵티머스 AI 연구원 GLB 직접 조종(WASD/방향키/가상 조이스틱)
   · 유리 슬라이딩 도어를 실제로 걸어 넘어가는 옆방 '종목 심층분석실'
   · 실데이터(../data/rules_state.json · ../data/ai_latest.json · ../../hq/ckq_market.js · ../../scripts/data.js)
   · 음성 해설은 사용자가 누를 때만 speechSynthesis(ko-KR) — 자동 재생·MP3 없음
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ────────────────────────── 0. 유틸 ────────────────────────── */
  var $ = function (id) { return document.getElementById(id); };
  var TAU = Math.PI * 2;
  var DEG = Math.PI / 180;
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function num(v, d) { return isNum(v) ? v.toFixed(d === undefined ? 2 : d) : '—'; }
  function pct(v, d) { return isNum(v) ? (v * 100).toFixed(d === undefined ? 1 : d) + '%' : '—'; }
  function signed(v, d) { return isNum(v) ? (v >= 0 ? '+' : '') + v.toFixed(d === undefined ? 2 : d) + '%' : '—'; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function fmtDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[1] + '-' + m[2] + '-' + m[3] : '—'; }
  function shortDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[2] + '/' + m[3] : '—'; }
  function stamp(s) { var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || ''); return m ? m[2] + '/' + m[3] + ' ' + m[4] + ':' + m[5] : '—'; }
  function daysBetween(a, b) {
    function P(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; }
    var x = P(a), y = P(b); return (x === null || y === null) ? null : Math.round((y - x) / 86400000);
  }
  function firstNum(s) { var m = /(-?\d+(?:\.\d+)?)/.exec(String(s || '')); return m ? parseFloat(m[1]) : null; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function angLerp(a, b, t) { var d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; return a + d * t; }
  function safeGet() { try { return localStorage.getItem(LS_KEY); } catch (e) { return null; } }
  function safeSet(v) { try { localStorage.setItem(LS_KEY, v); } catch (e) { } }
  function pxFont(size, weight, mono) {
    return (weight || 700) + ' ' + size + 'px ' + (mono ? '"SF Mono",ui-monospace,SFMono-Regular,Menlo,monospace' : '"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif');
  }
  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function wrapText(g, text, x, y, maxW, lineH, maxLines, color) {
    var words = String(text || '').split(/\s+/).filter(Boolean), line = '', lines = [], i, test;
    for (i = 0; i < words.length; i++) {
      test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > maxW && line) { lines.push(line); line = words[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    if (maxLines && lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/, '…'); }
    if (color) g.fillStyle = color;
    for (i = 0; i < lines.length; i++) g.fillText(lines[i], x, y + i * lineH);
    return lines.length;
  }

  /* ────────────────────────── 1. 상수 · 상태 ────────────────────────── */
  var LS_KEY = 'ckq_aiquant_style_v3';
  var STYLES = {
    stable: { key: 'stable', name: '안정형', method: '장기 추세·방어 · 현금 비중 우선 · 분할 진입', short: '방어 우선 · 장기 추세', cashDelta: 15, color: '#7fe3a8' },
    balanced: { key: 'balanced', name: '균형형', method: '추세+스윙 혼합 · 20일 보유 표준 · 선별 진입', short: '추세+스윙 균형', cashDelta: 0, color: '#ffd98a' },
    aggressive: { key: 'aggressive', name: '공격형', method: '단기 스윙·반등 · 고변동 타점 · 빠른 회전', short: '단기 스윙·반등 회전', cashDelta: -15, color: '#ffb07a' }
  };
  var CATS = {
    trend: { key: 'trend', name: '추세·모멘텀 주도형', short: '추세·모멘텀', tag: 'AI 앙상블 상위 · 추세 주도', color: '#ffd98a' },
    rebound: { key: 'rebound', name: '낙폭 반등·스윙 대기형', short: '낙폭 반등·스윙 대기', tag: '검색기 매수대기 고득점', color: '#8fd0ff' },
    stable: { key: 'stable', name: '대형·유동성 안정형', short: '대형·유동성 안정', tag: '유동성 A · 거래대금 상위', color: '#8cebb4' }
  };

  var state = {
    rules: null, rulesById: {}, ai: null, ckq: null, ckqLoading: false, ckqFailed: false,
    marketLoading: false, marketFailed: false, marketLoaded: false,
    style: 'balanced', selected: null, categories: null, items: {}, tone: 'amber',
    overlayOpen: false, overlayMode: null, doorHold: 0, speaking: false, ready: false,
    chartData: null
  };

  /* ────────────────────────── 2. 규칙 · AI 결론 (v3와 같은 계산식) ────────────────────────── */
  function rule(id) { return state.rulesById ? state.rulesById[id] : null; }
  function marketTone() {
    var r = state.rules, s = r && r.summary;
    if (!s || !isNum(s.risk) || !isNum(s.total) || !s.total) return 'amber';
    var ratio = s.risk / s.total;
    if (ratio >= 0.7) return 'crimson';
    if (ratio >= 0.3) return 'amber';
    return 'emerald';
  }
  function toneCls(t) { return t === 'emerald' ? 'ok' : t === 'amber' ? 'warn' : t === 'crimson' ? 'risk' : 'unknown'; }
  function verdictData() {
    var st = STYLES[state.style], ai = state.ai;
    var tone = marketTone();
    var q100 = rule('qqq100'), q200 = rule('qqq200'), masam = rule('masam'), fg = rule('feargreed'), vix = rule('vix');
    var exposure = (ai && ai.market && isNum(ai.market.ai_recommended_exposure)) ? ai.market.ai_recommended_exposure : null;
    var baseCash = exposure !== null ? Math.round((1 - exposure) * 100) : null;
    var cash = baseCash !== null ? Math.max(15, Math.min(85, baseCash + st.cashDelta)) : null;
    var zone;
    if (q200 && q200.state === 'below') zone = (tone === 'crimson' ? '위험 방어 구간' : '하락 방어 구간');
    else if (q200 && q200.state === 'above') zone = (tone === 'emerald' ? '상승 추세 구간' : '혼조 경계 구간');
    else zone = (tone === 'crimson' ? '위험 방어 구간' : tone === 'amber' ? '혼조 경계 구간' : '중립 관망 구간');
    var cashLabel;
    if (state.style === 'stable') cashLabel = cash !== null ? '현금 비중 ' + cash + '% 우선' : '현금 비중 우선';
    else if (state.style === 'balanced') cashLabel = cash !== null ? '비중 ' + cash + '% 유지' : '비중 유지';
    else cashLabel = cash !== null ? '현금 ' + cash + '%로 분할 접근' : '분할 접근';
    var headline = 'AI 결론: ' + zone + ' · ' + cashLabel;
    var line1;
    if (q100 || q200 || masam) {
      var bits = [];
      if (q100 && q100.state !== 'unknown') { var m1 = /\(([-+]?\d+(?:\.\d+)?%)\)/.exec(q100.detail || ''); bits.push('QQQ 100일선 ' + q100.label + (m1 ? '(' + m1[1] + ')' : '')); }
      if (q200 && q200.state !== 'unknown') { var m2 = /\(([-+]?\d+(?:\.\d+)?%)\)/.exec(q200.detail || ''); bits.push('200일선 ' + q200.label + (m2 ? '(' + m2[1] + ')' : '')); }
      if (masam && masam.state !== 'unknown') {
        var rd = /재진입\s*(\d{4}-\d{2}-\d{2})/.exec(masam.detail || '');
        var dm = /(\d+)일 남음/.exec(masam.detail || '');
        var ex = rd ? ('재진입 ' + rd[1].replace(/-/g, '\u2011') + (dm ? ' D\u2011' + dm[1] : '')) : (masam.detail || '');
        bits.push('마삼룰은 ' + masam.label + ' 대기(' + ex + ')');
      }
      line1 = bits.length ? bits.join(' · ') + '입니다.' : '시장 규칙 데이터를 불러오지 못했습니다 — 숫자를 지어내지 않습니다.';
    } else line1 = '시장 규칙 데이터를 불러오지 못했습니다 — 숫자를 지어내지 않습니다.';
    var line2;
    var fgv = fg ? firstNum(fg.detail) : null;
    var vxv = vix ? firstNum(vix.detail) : null;
    if (fgv !== null || vxv !== null) {
      var p2 = [];
      if (fgv !== null) p2.push('공포·탐욕 ' + fgv.toFixed(1) + '(' + (fg.label || '—') + ')');
      if (vxv !== null) p2.push('VIX ' + vxv.toFixed(2) + '(' + (vix.label || '—') + ')');
      var advice;
      if (cash === null) advice = '시장 데이터가 일부 비어 있어 성향에 맞춘 비중 조언을 만들지 않았습니다.';
      else if (state.style === 'stable') advice = '방어 성향에 맞춰 신규 진입은 미루고 현금 ' + cash + '%로 나눠서만 접근하세요.';
      else if (state.style === 'balanced') advice = '지수 추세와 심리가 엇갈리므로 현금 ' + cash + '%를 유지하고 후보는 나눠서 선별 진입하세요.';
      else advice = '반등 탄력이 큰 후보 위주로 현금 ' + cash + '%만 나눠 담고 손절선을 먼저 정하세요.';
      line2 = p2.join(' · ') + ' — ' + advice;
    } else line2 = '심리·변동성 지표를 불러오지 못했습니다 — 숫자를 지어내지 않습니다.';
    return { headline: headline, line1: line1, line2: line2, zone: zone, cash: cash, tone: tone, fgv: fgv, vxv: vxv };
  }

  /* ────────────────────────── 3. 종류별 종목 카탈로그 ────────────────────────── */
  function buildCatalog() {
    var ai = state.ai, ckq = state.ckq;
    var picks = (ai && ai.picks) || [];
    var ckqT = (ckq && ckq.tickers) || {};
    var pickMap = {};
    picks.forEach(function (p) { if (p && p.ticker) pickMap[p.ticker] = p; });
    var items = {}, used = {};
    function baseItem(ticker) {
      var p = pickMap[ticker] || null, c = ckqT[ticker] || null;
      var name = (c && c.n) || (p && p.name) || ticker;
      var alt = (p && p.name && c && c.n && p.name !== c.n) ? p.name : '';
      var price = null, priceDate = null, priceSrc = null;
      var cp = c ? parseFloat(c.p) : NaN;
      if (isNum(cp)) { price = cp; priceDate = (ckq && ckq.asOf) || (ai && ai.as_of) || null; priceSrc = 'ckq'; }
      else if (p && isNum(p.price)) { price = p.price; priceDate = (ai && ai.as_of) || null; priceSrc = 'ai'; }
      return { key: ticker, ticker: ticker, name: name, altName: alt, price: price, priceDate: priceDate, priceSrc: priceSrc, pick: p, ckq: c, cat: null };
    }
    var trendKeys = picks.slice().sort(function (a, b) { return (b.expected_20d_excess_pct || 0) - (a.expected_20d_excess_pct || 0); })
      .slice(0, 4).map(function (p) { return p.ticker; });
    trendKeys.forEach(function (k) { used[k] = 1; var it = baseItem(k); it.cat = 'trend'; items[k] = it; });
    var reboundKeys = [];
    if (Object.keys(ckqT).length) {
      reboundKeys = Object.keys(ckqT).filter(function (k) { var v = ckqT[k]; return v && v.wst === '매수대기' && !used[k]; })
        .sort(function (a, b) { return (parseFloat(ckqT[b].ws) || 0) - (parseFloat(ckqT[a].ws) || 0); }).slice(0, 4);
      reboundKeys.forEach(function (k) { used[k] = 1; var it = baseItem(k); it.cat = 'rebound'; items[k] = it; });
    }
    var stableC = picks.filter(function (p) { return !used[p.ticker] && p.liqGrade === 'A'; })
      .sort(function (a, b) { return (b.dolvol20 || 0) - (a.dolvol20 || 0); });
    var stableKeys = stableC.slice(0, 4).map(function (p) { return p.ticker; });
    if (stableKeys.length < 4 && Object.keys(ckqT).length) {
      Object.keys(ckqT).filter(function (k) { return !used[k] && ckqT[k] && ckqT[k].tst === '보유시홀드' && stableKeys.indexOf(k) < 0; })
        .sort(function (a, b) { return (parseFloat(ckqT[b].ts) || 0) - (parseFloat(ckqT[a].ts) || 0); })
        .forEach(function (k) { if (stableKeys.length < 4) stableKeys.push(k); });
    }
    stableKeys.forEach(function (k) { used[k] = 1; var it = baseItem(k); it.cat = 'stable'; items[k] = it; });
    return { items: items, cats: { trend: trendKeys, rebound: reboundKeys, stable: stableKeys }, hasCkq: Object.keys(ckqT).length > 0 };
  }
  function rebuildCatalog(resetSel) {
    var cat = buildCatalog();
    state.categories = cat; state.items = cat.items;
    if (resetSel || !state.selected || !cat.items[state.selected]) {
      var order = state.style === 'stable' ? ['stable', 'trend', 'rebound'] : ['trend', 'rebound', 'stable'];
      var picked = null, i, j, keys;
      for (i = 0; i < order.length && !picked; i++) {
        keys = cat.cats[order[i]] || [];
        for (j = 0; j < keys.length; j++) { if (hasSeries(keys[j])) { picked = keys[j]; break; } }
        if (!picked && keys.length) picked = keys[0];
      }
      if (!picked) { for (var k in cat.items) { picked = k; break; } }
      state.selected = picked;
    }
  }
  function hasSeries(ticker) {
    var M = window.MARKET;
    return !!(M && M.series && M.series[ticker] && M.series[ticker].c && M.series[ticker].c.length > 10);
  }
  function scoreInfo(it) {
    var p = it.pick, c = it.ckq;
    if (p && c && c.ws) return { label: '스윙 ' + c.ws + '점', sub: 'AI ' + p.rank + '위' };
    if (p) return { label: '기대 ' + signed(p.expected_20d_excess_pct, 2), sub: 'AI ' + p.rank + '위' };
    if (c) return { label: '스윙 ' + (c.ws || '—') + '점', sub: (c.wst || '—') };
    return { label: '—', sub: '—' };
  }
  function reasonOf(it) {
    if (it.cat === 'trend') {
      var p = it.pick; if (!p) return '—';
      var ms = p.model_split || {};
      var pos = ['lgb', 'xgb', 'cat'].filter(function (k) { return isNum(ms[k]) && ms[k] > 0; }).length;
      var sec = (p.sector || '').replace('Information Technology', 'IT');
      return pos + '/3 모델 플러스 · 20일 기대 초과 ' + signed(p.expected_20d_excess_pct, 2) + (sec ? ' · ' + sec : '');
    }
    if (it.cat === 'rebound') {
      var c = it.ckq; if (!c) return '—';
      var s = '검색기 스윙점수 ' + (c.ws || '—') + '점 · ' + (c.wst || '—');
      if (c.tst) s += ' · 추세 ' + (c.ts || '—') + '점(' + c.tst + ')';
      if (it.pick) s += ' · AI 후보 ' + it.pick.rank + '위';
      return s;
    }
    if (it.pick) {
      var low = Math.round(it.pick.dolvol20 || 0).toLocaleString('en-US');
      return '유동성 ' + (it.pick.liqGrade || '—') + ' · 일평균 거래대금 $' + low + 'M · 기대 ' + signed(it.pick.expected_20d_excess_pct, 2);
    }
    if (it.ckq) return '검색기 추세 ' + (it.ckq.ts || '—') + '점 · ' + (it.ckq.tst || '—');
    return '—';
  }
  function cautionOf(it) {
    if (it.cat === 'trend') return '기대치가 큰 만큼 변동성도 큼 — 분할만, 추격 금지';
    if (it.cat === 'rebound') {
      var c = it.ckq;
      if (c && c.tst === '관망') return '추세는 관망 · 스윙만 매수대기 — 반등 확인 후 분할';
      return '반등 대기 종목 — 추세 회복 확인 전 추격 금지';
    }
    return '거래대금이 커도 지수 하락엔 동반 하락 — 손절선 사전 설정';
  }
  function priceStr(it) {
    return isNum(it.price) ? '$' + it.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
  }

  /* ────────────────────────── 4. 차트 데이터 · 드로잉 ────────────────────────── */
  function maSeries(arr, n) {
    var out = new Array(arr.length), s = 0;
    for (var i = 0; i < arr.length; i++) { s += arr[i]; if (i >= n) s -= arr[i - n]; out[i] = i >= n - 1 ? s / n : null; }
    return out;
  }
  function chartDataFor(it) {
    var M = window.MARKET;
    if (!M || !M.series) return { state: state.marketFailed ? 'failed' : 'loading', it: it };
    var ser = M.series[it.ticker], bench = false;
    if (!ser || !ser.c || ser.c.length < 10) { ser = M.series['QQQ']; bench = true; }
    if (!ser || !ser.c || ser.c.length < 10) return { state: 'none', it: it };
    return { state: 'ok', ser: ser, bench: bench, M: M, it: it };
  }
  /* 패널 캔버스·오버레이 캔버스 공용 캔들 차트. X,Y,W,H 는 픽셀 사각형 */
  function drawCandles(g, X, Y, W, H, it, o) {
    o = o || {};
    var d = chartDataFor(it);
    var fs = o.fs || 16;
    g.save();
    if (d.state !== 'ok') {
      g.fillStyle = 'rgba(6,12,22,.55)'; roundRect(g, X, Y, W, H, 12); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#dfeaf9'; g.font = pxFont(fs + 6, 800); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(d.state === 'loading' ? '차트 데이터를 불러오는 중…' : (d.state === 'failed' ? '차트 데이터를 불러오지 못했습니다' : '차트 데이터 없음'), X + W / 2, Y + H / 2 - fs);
      g.fillStyle = '#a9bdd6'; g.font = pxFont(fs, 600);
      g.fillText(d.state === 'loading' ? it.ticker + ' 최근 봉을 준비하고 있습니다' : '숫자를 지어내지 않습니다', X + W / 2, Y + H / 2 + fs);
      g.restore(); return null;
    }
    var ser = d.ser, M = d.M, bench = d.bench;
    var closes = ser.c, opens = ser.o || ser.c, highs = ser.h || ser.c, lows = ser.l || ser.c;
    var N = Math.min(o.bars || 120, closes.length), s0 = closes.length - N;
    var ma20 = maSeries(closes, 20), ma50 = maSeries(closes, 50), ma200 = maSeries(closes, 200);
    var padR = Math.round(fs * 3.7) + 8, padL = 6, padT = fs * 0.9, padB = fs * 1.5;
    var L = X + padL, R = X + W - padR, Tp = Y + padT, B = Y + H - padB;
    var hi = -Infinity, lo = Infinity, i;
    for (i = s0; i < closes.length; i++) { if (highs[i] > hi) hi = highs[i]; if (lows[i] < lo) lo = lows[i]; }
    [ma20, ma50, ma200].forEach(function (m) { for (var k = s0; k < closes.length; k++) { if (m[k] == null) continue; if (m[k] > hi) hi = m[k]; if (m[k] < lo) lo = m[k]; } });
    if (!isFinite(hi) || !isFinite(lo)) { g.restore(); return null; }
    var pad = (hi - lo) * 0.06 || Math.max(hi * 0.02, 0.5); hi += pad; lo -= pad;
    var Xf = function (idx) { return L + (idx - s0 + 0.5) * (R - L) / N; };
    var Yf = function (v) { return B - ((v - lo) / (hi - lo)) * (B - Tp); };
    g.save(); g.beginPath(); g.rect(X, Y, W, H); g.clip();
    // grid + y labels
    g.lineWidth = 1; g.font = pxFont(fs - 2, 700, true); g.textBaseline = 'middle';
    for (var k = 0; k <= 4; k++) {
      var gy = Tp + (B - Tp) * k / 4;
      g.strokeStyle = 'rgba(170,205,255,.13)'; g.beginPath(); g.moveTo(L, gy); g.lineTo(R, gy); g.stroke();
      g.fillStyle = '#b9cbe4'; g.textAlign = 'left'; g.fillText((hi - (hi - lo) * k / 4).toFixed(2), R + fs * 0.5, gy);
    }
    var dates = M.dates || [];
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = pxFont(fs - 3, 700, true);
    for (var k2 = 0; k2 <= 4; k2++) {
      var idx = Math.round(s0 + (N - 1) * k2 / 4), gx = Xf(idx);
      g.strokeStyle = 'rgba(170,205,255,.08)'; g.beginPath(); g.moveTo(gx, Tp); g.lineTo(gx, B); g.stroke();
      var ds = dates[idx] || '';
      g.fillStyle = '#a9bdd6';
      g.fillText(ds ? ds.slice(5) : '', clamp(gx, L + fs * 1.6, R - fs * 1.6), Y + H - fs * 0.35);
    }
    var step2 = (R - L) / N, bw = Math.max(1.4, Math.min(fs * 0.42, step2 * 0.62));
    for (i = s0; i < closes.length; i++) {
      var up = closes[i] >= opens[i], x = Xf(i);
      g.strokeStyle = up ? 'rgba(127,227,168,.90)' : 'rgba(255,122,107,.90)';
      g.fillStyle = up ? 'rgba(127,227,168,.80)' : 'rgba(255,122,107,.80)';
      g.lineWidth = Math.max(0.9, Math.min(fs * 0.10, step2 * 0.16));
      g.beginPath(); g.moveTo(x, Yf(highs[i])); g.lineTo(x, Yf(lows[i])); g.stroke();
      var y1 = Yf(Math.max(opens[i], closes[i])), y2 = Yf(Math.min(opens[i], closes[i]));
      g.fillRect(x - bw / 2, y1, bw, Math.max(1.2, y2 - y1));
    }
    function drawMA(m, color, lw) {
      g.beginPath(); var started = false;
      for (var j = s0; j < closes.length; j++) {
        if (m[j] == null) { started = false; continue; }
        var px = Xf(j), py = Yf(m[j]);
        if (!started) { g.moveTo(px, py); started = true; } else g.lineTo(px, py);
      }
      g.strokeStyle = color; g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
    }
    var lw = Math.max(1.3, fs * 0.085);
    drawMA(ma200, 'rgba(185,168,232,.95)', lw); drawMA(ma50, 'rgba(255,154,92,.97)', lw); drawMA(ma20, 'rgba(255,214,132,.98)', lw);
    var last = closes[closes.length - 1], ly = Yf(last);
    g.save(); g.setLineDash([3, 4]); g.strokeStyle = 'rgba(250,240,216,.4)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(L, ly); g.lineTo(R, ly); g.stroke(); g.restore();
    // price tag
    var lbl = last.toFixed(2);
    g.font = pxFont(fs - 2, 800, true);
    var tw = g.measureText(lbl).width, boxW = Math.min(padR - 4, tw + fs * 0.9), boxH = fs * 1.35;
    g.fillStyle = 'rgba(232,195,122,.24)'; g.fillRect(R + 3, ly - boxH / 2, boxW, boxH);
    g.strokeStyle = 'rgba(255,217,138,.7)'; g.lineWidth = 1.2; g.strokeRect(R + 3.5, ly - boxH / 2 + 0.5, boxW - 1, boxH - 1);
    g.fillStyle = '#fff3d6'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(lbl, R + 3 + fs * 0.4, ly + 1);
    // crosshair
    if (o.cross != null && o.cross >= s0 && o.cross < closes.length) {
      var cx = Xf(o.cross), cy = Yf(closes[o.cross]);
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.setLineDash([4, 4]); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(cx, Tp); g.lineTo(cx, B); g.stroke();
      g.beginPath(); g.moveTo(L, cy); g.lineTo(R, cy); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, Math.max(3, fs * 0.22), 0, TAU); g.fill();
    }
    g.restore();
    g.restore();
    return { d: d, s0: s0, N: N, Xf: Xf, L: L, R: R, Tp: Tp, B: B, last: last, ma20: ma20, ma50: ma50, ma200: ma200, dates: dates };
  }

  /* ══════════════════════════════════════════════════════════════════════
     5. THREE.JS 3D 우주선 연구소
     ══════════════════════════════════════════════════════════════════════ */
  var THREE = window.THREE;
  var ROOM = { xMin: -9, xMainMax: 4, xDeepMax: 12.5, zMin: -6, zMax: 6.5, h: 4.4 };
  var TABLE = { x: -1.5, z: 0, r: 1.55 };
  var DOOR = { x: 4.0, halfW: 1.25, h: 2.85 };
  var P = { x: 1.35, z: 2.55, y: 0, heading: -2.30, speed: 0, phase: 0 };
  var keys = {};
  var joy = { active: false, dx: 0, dy: 0, id: null };
  var cam = { yaw: 0.72, pitch: 0.145, dist: 4.5, look: new THREE.Vector3(1.35, 1.33, 2.55), tween: null, dollyPanel: null };
  var renderer, scene, camera, clock;
  var panels = {};
  var core = null, earth = null, doorL = null, doorR = null, doorSignMat = null;
  var optimus = null, optimusReady = false, optimusGroup = null, blobShadow = null;
  var ledBlinkers = [], panelTick = 0, frameCount = 0;
  var MAT = null;
  var raycaster = new THREE.Raycaster(), pointerNDC = new THREE.Vector2();
  var clickables = [];

  function makeEnvTexture() {
    var c = document.createElement('canvas'); c.width = 512; c.height = 256;
    var g = c.getContext('2d');
    var lg = g.createLinearGradient(0, 0, 0, 256);
    // (2차 마감) 보조 광원 제거 후 PBR 간접광(IBL)이 실내 바운스를 대신한다 — 천장·지구광 쪽을 한 단계 밝게
    lg.addColorStop(0, '#8d9bb0'); lg.addColorStop(0.30, '#5a677d'); lg.addColorStop(0.50, '#3c4553');
    lg.addColorStop(0.64, '#1e242d'); lg.addColorStop(1, '#0b0e14');
    g.fillStyle = lg; g.fillRect(0, 0, 512, 256);
    // recessed linear studio strips (subtle reflections on PBR surfaces — no blown white)
    g.fillStyle = 'rgba(236,228,212,.70)';
    for (var i = 0; i < 5; i++) g.fillRect(40 + i * 100, 30 + (i % 2) * 14, 54, 6);
    g.fillStyle = 'rgba(132,190,246,.55)';
    g.fillRect(0, 118, 512, 4);
    g.fillStyle = 'rgba(255,208,146,.40)';
    g.fillRect(0, 150, 512, 3);
    var t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* ══════════════════════════════════════════════════════════════════════
     프레넬 유리 (우주선 관측창) — notes/spaceship-architecture-study.md §7.4 · §7.7
     · Corning HPFS 7980 n=1.4584 → R0 3.5% 정면 / 25%(75°)·40%(80°) 사선 Schlick
     · MeshPhysicalMaterial transmission ❌ (r147: 매 프레임 불투명 씬 풀해상도 재렌더)
     · PMREM(scene.environment)은 CubeUV → textureCube() 불가. 별도 CubeTexture(6면 캔버스)만 사용
     · 커스텀 ShaderMaterial 은 톤매핑·sRGB 인코딩이 자동 적용되지 않음 → 두 include 필수
     ══════════════════════════════════════════════════════════════════════ */
  var GLASS_ENV_CUBE = null;
  function glassEnvCube() {
    if (GLASS_ENV_CUBE) return GLASS_ENV_CUBE;
    var S = 128, faces = [];
    function face(paint) {
      var c = document.createElement('canvas'); c.width = c.height = S;
      paint(c.getContext('2d'), S); faces.push(c);
    }
    // +x — 동쪽 실내: 어두운 선체 + 자비스 코어 앰버 글로우 + 쿨 슬릿 (서쪽 창에 비침)
    face(function (g, n) {
      var lg = g.createLinearGradient(0, 0, 0, n);
      lg.addColorStop(0, '#243349'); lg.addColorStop(0.45, '#33496a'); lg.addColorStop(0.72, '#44608a'); lg.addColorStop(1, '#1c2434');
      g.fillStyle = lg; g.fillRect(0, 0, n, n);
      var rg = g.createRadialGradient(n * 0.5, n * 0.46, 1, n * 0.5, n * 0.46, n * 0.40);
      rg.addColorStop(0, 'rgba(255,236,196,1)'); rg.addColorStop(0.35, 'rgba(255,202,124,.86)'); rg.addColorStop(1, 'rgba(255,170,70,0)');
      g.fillStyle = rg; g.fillRect(0, 0, n, n);
      g.fillStyle = 'rgba(196,228,255,.72)'; g.fillRect(0, n * 0.17, n, 2); g.fillRect(0, n * 0.80, n, 2);
      // 홀로그램 패널·계기 반사 (밝은 스크린 2개)
      g.fillStyle = 'rgba(206,230,255,.52)'; g.fillRect(n * 0.12, n * 0.34, n * 0.18, n * 0.09); g.fillRect(n * 0.70, n * 0.30, n * 0.16, n * 0.08);
    });
    // -x — 서쪽 지구광: 쿨 블루 밴드 + 스페큘러 하이라이트 (동쪽 유리 파티션에 비침)
    face(function (g, n) {
      var lg = g.createLinearGradient(0, 0, 0, n);
      lg.addColorStop(0, '#0a1220'); lg.addColorStop(0.30, '#123055'); lg.addColorStop(0.58, '#2f6aa8'); lg.addColorStop(0.78, '#7fb6e8'); lg.addColorStop(1, '#122238');
      g.fillStyle = lg; g.fillRect(0, 0, n, n);
      var rg = g.createRadialGradient(n * 0.42, n * 0.66, 1, n * 0.42, n * 0.66, n * 0.30);
      rg.addColorStop(0, 'rgba(226,244,255,.85)'); rg.addColorStop(0.4, 'rgba(150,205,255,.35)'); rg.addColorStop(1, 'rgba(120,180,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, n, n);
    });
    // +y — 천장: 다크 슬레이트 + 웜 슬릿 라인
    face(function (g, n) {
      var lg = g.createLinearGradient(0, 0, 0, n);
      lg.addColorStop(0, 'rgba(96,114,146,.95)'); lg.addColorStop(1, 'rgba(38,48,66,.95)');
      g.fillStyle = lg; g.fillRect(0, 0, n, n);
      g.fillStyle = 'rgba(255,238,212,.95)';
      for (var i = 0; i < 4; i++) g.fillRect(n * 0.10, n * (0.16 + i * 0.22), n * 0.80, 3);
      g.fillStyle = 'rgba(170,220,255,.62)'; g.fillRect(0, n * 0.07, n, 2); g.fillRect(0, n * 0.93, n, 2);
    });
    // -y — 바닥: 사틴 바살트 + 은은한 코어 앰버 반사
    face(function (g, n) {
      var lg = g.createLinearGradient(0, 0, 0, n);
      lg.addColorStop(0, '#3a4458'); lg.addColorStop(0.55, '#2a3140'); lg.addColorStop(1, '#181c26');
      g.fillStyle = lg; g.fillRect(0, 0, n, n);
      var rg = g.createRadialGradient(n * 0.5, n * 0.5, 1, n * 0.5, n * 0.5, n * 0.46);
      rg.addColorStop(0, 'rgba(255,210,136,.55)'); rg.addColorStop(1, 'rgba(255,196,107,0)');
      g.fillStyle = rg; g.fillRect(0, 0, n, n);
    });
    // +z — 남쪽 은하수 통유리: 어두운 별밭 + 옅은 은하 밴드
    face(function (g, n) {
      var lg = g.createLinearGradient(0, 0, 0, n);
      lg.addColorStop(0, '#121a2a'); lg.addColorStop(0.42, '#25344c'); lg.addColorStop(0.62, '#586480'); lg.addColorStop(0.78, '#28344a'); lg.addColorStop(1, '#121a26');
      g.fillStyle = lg; g.fillRect(0, 0, n, n);
      var rg = g.createRadialGradient(n * 0.62, n * 0.60, 1, n * 0.62, n * 0.60, n * 0.34);
      rg.addColorStop(0, 'rgba(226,208,178,.5)'); rg.addColorStop(1, 'rgba(180,170,160,0)');
      g.fillStyle = rg; g.fillRect(0, 0, n, n);
    });
    // -z — 북쪽 함교: 딥스페이스 별밭 + 콘솔 앰버/시안 글로우
    face(function (g, n) {
      var lg = g.createLinearGradient(0, 0, 0, n);
      lg.addColorStop(0, '#121a2a'); lg.addColorStop(0.5, '#20304e'); lg.addColorStop(0.72, '#36537f'); lg.addColorStop(1, '#161f2e');
      g.fillStyle = lg; g.fillRect(0, 0, n, n);
      g.fillStyle = 'rgba(255,208,136,.65)'; g.fillRect(n * 0.22, n * 0.64, n * 0.56, 4);
      g.fillStyle = 'rgba(160,226,255,.65)'; g.fillRect(n * 0.30, n * 0.56, n * 0.40, 2);
    });
    var t = new THREE.CubeTexture(faces);
    t.encoding = THREE.sRGBEncoding; t.needsUpdate = true;
    GLASS_ENV_CUBE = t; return t;
  }

  function makeFresnelGlass(cfg) {
    cfg = cfg || {};
    function uf(k, d) { return { value: cfg[k] !== undefined ? cfg[k] : d }; }
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide,
      uniforms: {
        uR0: uf('r0', 0.035), uTint: { value: new THREE.Color(cfg.tint || '#b9dce6') },
        uTintAmt: uf('tintAmt', 0.55), uAlphaBase: uf('alphaBase', 0.020), uAlphaGain: uf('alphaGain', 0.95), uAlphaMax: uf('alphaMax', 0.40),
        uRefl: uf('refl', 0.85), uEnv: { value: glassEnvCube() }, uReflectCard: uf('card', 0.016), uScratch: uf('scratch', 0.032),
        uSpecWarm: uf('specWarm', 0.85), uSpecCool: uf('specCool', 1.0), uSpecGain: uf('specGain', 3.6), uFrost: uf('frost', 0.0),
        uCorePos: { value: new THREE.Vector3(TABLE.x, 2.14, TABLE.z) },
        uWarmCol: { value: new THREE.Color(0xffd28a) }, uCoolCol: { value: new THREE.Color(0xd4f0ff) }
      },
      vertexShader: [
        'varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vW; varying vec3 vWN;',
        'void main(){',
        '  vUv = uv;',
        '  vN = normalize(normalMatrix * normal);',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vW = wp.xyz;',
        '  vWN = normalize(mat3(modelMatrix) * normal);',
        '  vec4 mv = viewMatrix * wp;',
        '  vV = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uR0, uTintAmt, uAlphaBase, uAlphaGain, uAlphaMax, uRefl, uReflectCard, uScratch, uSpecWarm, uSpecCool, uSpecGain, uFrost;',
        'uniform vec3 uTint, uWarmCol, uCoolCol, uCorePos;',
        'uniform samplerCube uEnv;',
        'varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vW; varying vec3 vWN;',
        'float ghash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'void main(){',
        '  vec3 N = normalize(vN); vec3 V = normalize(vV);',
        '  float ndv = abs(dot(N, V));',                                   // 양면 대응
        '  float fres = uR0 + (1.0 - uR0) * pow(1.0 - ndv, 5.0);',        // Schlick (정면 3.5% → 사선 25/40%)
        '  vec3 R = reflect(-V, N);',
        '  vec3 env = textureCube(uEnv, R).rgb;',                        // ✱ CubeTexture 만 (PMREM CubeUV ❌)
        '  float edge = pow(1.0 - ndv, 3.0);',
        '  vec3 tint = mix(vec3(1.0), uTint, edge * uTintAmt);',         // 두꺼운 유리 측면 광로 — 냉청록 에지 틴트
        '  float card = uReflectCard * smoothstep(0.15, 0.85, vUv.y + vUv.x * 0.25);',
        '  float scr = step(1.0 - uScratch, ghash(floor(vec2((vW.x + vW.z) * 26.0, vW.y * 150.0)))) * 0.5;',  // 미세 스크래치(월드 기준)
        '  vec3 Vw = normalize(cameraPosition - vW);',
        '  vec3 Nw = normalize(vWN);',
        '  vec3 Lc = normalize(uCorePos - vW);',
        '  float sc = pow(max(dot(Nw, normalize(Lc + Vw)), 0.0), 160.0) * smoothstep(-0.25, 0.55, dot(Nw, Lc));',
        '  vec3 Lk = normalize(vec3(-1.0, 0.40, 0.18));',
        '  float sk = pow(max(dot(Nw, normalize(Lk + Vw)), 0.0), 110.0) * smoothstep(-0.2, 0.5, dot(Nw, Lk));',
        '  vec3 col = env * (uRefl * (fres * 1.6 + 0.02)) * tint;',
        '  col += vec3(card) + vec3(scr * fres * 2.0);',
        '  col += (uWarmCol * (sc * uSpecWarm) + uCoolCol * (sk * uSpecCool)) * uSpecGain;',   // 코어·지구광 크리스프 하이라이트
        '  col += uTint * (uFrost * (0.45 + 0.55 * edge));',
        '  float a = clamp(uAlphaBase + fres * uAlphaGain + uFrost * 0.45, 0.0, uAlphaMax);',
        '  gl_FragColor = vec4(col, a);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n')
    });
  }

  function canvasTex(c) {
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
    return t;
  }

  function addBox(w, h, d, mat, x, y, z, parent, opts) {
    var geo = new THREE.BoxGeometry(w, h, d);
    var tile = mat && mat.userData && mat.userData.uvTile;
    if (tile) remapBoxUV(geo, w, h, d, tile);
    var m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (opts) { if (opts.rotY) m.rotation.y = opts.rotY; if (opts.rotX) m.rotation.x = opts.rotX; if (opts.rotZ) m.rotation.z = opts.rotZ; if (opts.cast) m.castShadow = true; if (opts.recv) m.receiveShadow = true; }
    (parent || scene).add(m); return m;
  }
  function dotTexture() {
    var c = document.createElement('canvas'); c.width = 64; c.height = 64; var g = c.getContext('2d');
    var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,255,255,.85)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  var DOT_TEX = null;

  /* ══════════════════════════════════════════════════════════════════════
     DarkEngine PBR 절차 텍스처 팩토리 (타일 가능 · 외부 에셋 0)
     · 아이보리 세라믹 패널(벽 인셋) · 다크 슬레이트 티타늄(천장/구조)
     · 다크 사틴 바살트 테라조(바닥) · 브러시드 티타늄(리브/프레임/트랙)
     · 고DPI 서버 블레이드 랙(알베도 + 이미시브 LED)
     ══════════════════════════════════════════════════════════════════════ */
  function mkRng(seed) { var s = (seed || 1) % 2147483647; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function fbmTile(size, octaves, seed) {
    var out = new Float32Array(size * size);
    var rnd = mkRng(seed || 1234);
    var amp = 1, tot = 0, o, i;
    for (o = 0; o < octaves; o++) {
      var n = 4 << o;
      var g = new Float32Array(n * n);
      for (i = 0; i < n * n; i++) g[i] = rnd() * 2 - 1;
      for (var y = 0; y < size; y++) {
        var fy = y / size * n, y0 = Math.floor(fy), ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
        var y0w = y0 % n, y1w = (y0w + 1) % n;
        for (var x = 0; x < size; x++) {
          var fx = x / size * n, x0 = Math.floor(fx), tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
          var x0w = x0 % n, x1w = (x0w + 1) % n;
          var a = g[y0w * n + x0w], b = g[y0w * n + x1w], c = g[y1w * n + x0w], d = g[y1w * n + x1w];
          var top = a + (b - a) * tx, bot = c + (d - c) * tx;
          out[y * size + x] += (top + (bot - top) * ty) * amp;
        }
      }
      tot += amp; amp *= 0.5;
    }
    for (i = 0; i < out.length; i++) out[i] /= tot;
    return out;
  }
  function pbrTex(c, isColor) {
    var t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    if (isColor) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    return t;
  }
  function remapBoxUV(geo, w, h, d, tile) {
    var uv = geo.attributes.uv; if (!uv) return;
    var dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x,-x,+y,-y,+z,-z
    for (var f = 0; f < 6; f++) {
      var su = dims[f][0] / tile, sv = dims[f][1] / tile;
      for (var i = 0; i < 4; i++) { var k = f * 4 + i; uv.setXY(k, uv.getX(k) * su, uv.getY(k) * sv); }
    }
    uv.needsUpdate = true;
  }
  function scalePlaneUV(geo, w, h, tile) {
    var uv = geo.attributes.uv; if (!uv) return;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (h / tile));
    uv.needsUpdate = true;
  }
  function scaleCylUV(geo, r, h, tile) {
    var uv = geo.attributes.uv; if (!uv) return;
    var su = (TAU * r) / tile, sv = h / tile;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    uv.needsUpdate = true;
  }
  function seamBevel(g, S, groove, hi) {
    g.fillStyle = groove; g.fillRect(0, 0, S, 2); g.fillRect(0, S - 2, S, 2); g.fillRect(0, 0, 2, S); g.fillRect(S - 2, 0, 2, S);
    g.fillStyle = hi; g.fillRect(0, 2, S, 1); g.fillRect(2, 0, 1, S);
    var lg;
    lg = g.createLinearGradient(0, 0, 0, 18); lg.addColorStop(0, 'rgba(0,0,0,.15)'); lg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lg; g.fillRect(0, 0, S, 18);
    lg = g.createLinearGradient(0, S, 0, S - 18); lg.addColorStop(0, 'rgba(0,0,0,.15)'); lg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lg; g.fillRect(0, S - 18, S, 18);
    lg = g.createLinearGradient(0, 0, 18, 0); lg.addColorStop(0, 'rgba(0,0,0,.15)'); lg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lg; g.fillRect(0, 0, 18, S);
    lg = g.createLinearGradient(S, 0, S - 18, 0); lg.addColorStop(0, 'rgba(0,0,0,.15)'); lg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lg; g.fillRect(S - 18, 0, 18, S);
  }
  function grayTexFrom(fn, S) {
    var c = document.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d');
    var id = g.createImageData(S, S), d = id.data;
    for (var i = 0; i < S * S; i++) { var v = Math.round(clamp(fn(i), 0, 1) * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    g.putImageData(id, 0, 0); return { c: c, g: g };
  }
  /* 아이보리 세라믹 패널 — 미세 그레인 + 모따기 패널 이음매(2.4m 타일) · 거칠기 0.58–0.78 */
  function makeIvoryPanelTextures() {
    var S = 512, low = fbmTile(S, 3, 771), fine = fbmTile(S, 4, 913);
    var c = document.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d');
    var id = g.createImageData(S, S), d = id.data;
    for (var i = 0; i < S * S; i++) {
      var v = low[i] * 6.5 + fine[i] * 3.8;
      d[i * 4] = clamp(214 + v, 0, 255); d[i * 4 + 1] = clamp(206 + v * 0.96, 0, 255); d[i * 4 + 2] = clamp(191 + v * 0.9, 0, 255); d[i * 4 + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    seamBevel(g, S, 'rgba(58,52,44,.46)', 'rgba(255,250,238,.55)');
    var rough = grayTexFrom(function (i) { return clamp(0.68 + low[i] * 0.06 + fine[i] * 0.035, 0.58, 0.78); }, S);
    rough.g.fillStyle = 'rgb(199,199,199)'; rough.g.fillRect(0, 0, S, 3); rough.g.fillRect(0, S - 3, S, 3); rough.g.fillRect(0, 0, 3, S); rough.g.fillRect(S - 3, 0, 3, S);
    var bump = grayTexFrom(function (i) { return (128 + fine[i] * 30 + low[i] * 12) / 255; }, S);
    bump.g.fillStyle = 'rgb(26,26,26)'; bump.g.fillRect(0, 0, S, 3); bump.g.fillRect(0, S - 3, S, 3); bump.g.fillRect(0, 0, 3, S); bump.g.fillRect(S - 3, 0, 3, S);
    return { map: pbrTex(c, true), rough: pbrTex(rough.c, false), bump: pbrTex(bump.c, false) };
  }
  /* 다크 슬레이트 티타늄 패널 (천장·구조 빔) — #2b313c–#3a414e · 거칠기 0.42–0.60 */
  function makeSlatePanelTextures() {
    var S = 512, low = fbmTile(S, 3, 331), fine = fbmTile(S, 4, 557);
    var c = document.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d');
    var id = g.createImageData(S, S), d = id.data;
    for (var i = 0; i < S * S; i++) {
      var v = low[i] * 4.5 + fine[i] * 2.8;
      d[i * 4] = clamp(47 + v, 0, 255); d[i * 4 + 1] = clamp(53 + v, 0, 255); d[i * 4 + 2] = clamp(64 + v * 1.1, 0, 255); d[i * 4 + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    // subtle cool micro-brushing
    g.strokeStyle = 'rgba(170,195,225,.045)'; g.lineWidth = 1;
    for (var y = 0; y < S; y += 4) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(S, y + 0.5); g.stroke(); }
    seamBevel(g, S, 'rgba(8,10,14,.62)', 'rgba(150,175,210,.20)');
    var rough = grayTexFrom(function (i) { return clamp(0.51 + low[i] * 0.05 + fine[i] * 0.03, 0.42, 0.60); }, S);
    rough.g.fillStyle = 'rgb(153,153,153)'; rough.g.fillRect(0, 0, S, 3); rough.g.fillRect(0, S - 3, S, 3); rough.g.fillRect(0, 0, 3, S); rough.g.fillRect(S - 3, 0, 3, S);
    var bump = grayTexFrom(function (i) { return (128 + fine[i] * 26 + low[i] * 10) / 255; }, S);
    bump.g.fillStyle = 'rgb(22,22,22)'; bump.g.fillRect(0, 0, S, 3); bump.g.fillRect(0, S - 3, S, 3); bump.g.fillRect(0, 0, 3, S); bump.g.fillRect(S - 3, 0, 3, S);
    return { map: pbrTex(c, true), rough: pbrTex(rough.c, false), bump: pbrTex(bump.c, false) };
  }
  /* 다크 사틴 바살트 테라조 바닥 — #2c313a–#383e48 · 거칠기 0.22–0.42 */
  function makeFloorTextures() {
    var S = 512, low = fbmTile(S, 3, 1229), fine = fbmTile(S, 4, 1877), rnd = mkRng(9001);
    var c = document.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d');
    var id = g.createImageData(S, S), d = id.data;
    for (var i = 0; i < S * S; i++) {
      var v = low[i] * 6 + fine[i] * 3;
      d[i * 4] = clamp(42 + v, 0, 255); d[i * 4 + 1] = clamp(47 + v, 0, 255); d[i * 4 + 2] = clamp(57 + v * 1.1, 0, 255); d[i * 4 + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    // basalt terrazzo chips (tile-wrapped)
    var pal = ['#3a414d', '#262b34', '#454c5a', '#1f242c', '#333944', '#525a68', '#2d333d'];
    for (var k = 0; k < 430; k++) {
      var cx = rnd() * S, cy = rnd() * S, rr = 1.0 + rnd() * 3.6, n = 4 + Math.floor(rnd() * 3);
      var al = 0.22 + rnd() * 0.4;
      g.fillStyle = pal[Math.floor(rnd() * pal.length)]; g.globalAlpha = al;
      for (var wx = -1; wx <= 1; wx++) for (var wy = -1; wy <= 1; wy++) {
        var px = cx + wx * S, py = cy + wy * S;
        if (px < -8 || px > S + 8 || py < -8 || py > S + 8) continue;
        g.beginPath();
        for (var q = 0; q < n; q++) { var an = q / n * TAU + rnd() * 0.5, rad = rr * (0.55 + rnd() * 0.6); var vx = px + Math.cos(an) * rad, vy = py + Math.sin(an) * rad; q ? g.lineTo(vx, vy) : g.moveTo(vx, vy); }
        g.closePath(); g.fill();
      }
    }
    g.globalAlpha = 1;
    // sparse warm pearl flecks
    for (k = 0; k < 40; k++) { g.fillStyle = k % 2 ? '#6e6759' : '#8a8273'; g.globalAlpha = 0.18 + rnd() * 0.16; var fx = rnd() * S, fy = rnd() * S; g.beginPath(); g.arc(fx, fy, 0.9 + rnd() * 1.5, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    // subtle tile joints (3m)
    g.fillStyle = 'rgba(6,8,12,.72)'; g.fillRect(0, 0, S, 2); g.fillRect(0, S - 2, S, 2); g.fillRect(0, 0, 2, S); g.fillRect(S - 2, 0, 2, S);
    g.fillStyle = 'rgba(150,175,210,.10)'; g.fillRect(0, 2, S, 1); g.fillRect(2, 0, 1, S);
    var lg = g.createLinearGradient(0, 0, 0, 14); lg.addColorStop(0, 'rgba(0,0,0,.28)'); lg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lg; g.fillRect(0, 0, S, 14);
    lg = g.createLinearGradient(0, S, 0, S - 14); lg.addColorStop(0, 'rgba(0,0,0,.28)'); lg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lg; g.fillRect(0, S - 14, S, 14);
    lg = g.createLinearGradient(0, 0, 14, 0); lg.addColorStop(0, 'rgba(0,0,0,.28)'); lg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lg; g.fillRect(0, 0, 14, S);
    lg = g.createLinearGradient(S, 0, S - 14, 0); lg.addColorStop(0, 'rgba(0,0,0,.28)'); lg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lg; g.fillRect(S - 14, 0, 14, S);
    var rough = grayTexFrom(function (i) { return clamp(0.32 + low[i] * 0.055 + fine[i] * 0.035, 0.22, 0.42); }, S);
    rough.g.fillStyle = 'rgb(107,107,107)'; rough.g.fillRect(0, 0, S, 3); rough.g.fillRect(0, S - 3, S, 3); rough.g.fillRect(0, 0, 3, S); rough.g.fillRect(S - 3, 0, 3, S);
    var bump = grayTexFrom(function (i) { return (128 + fine[i] * 26 + low[i] * 8) / 255; }, S);
    bump.g.fillStyle = 'rgb(24,24,24)'; bump.g.fillRect(0, 0, S, 3); bump.g.fillRect(0, S - 3, S, 3); bump.g.fillRect(0, 0, 3, S); bump.g.fillRect(S - 3, 0, 3, S);
    return { map: pbrTex(c, true), rough: pbrTex(rough.c, false), bump: pbrTex(bump.c, false) };
  }
  /* 브러시드 티타늄 — 방향성 스트리크 그레인 · 거칠기 기본 0.30–0.46 (프레임은 0.26–0.36 로 별도 지정) · vert=true 면 세로 그레인 */
  function makeBrushedTextures(baseR, baseG, baseB, seed, roughLo, roughHi, vert) {
    var S = 256, rnd = mkRng(seed || 7), y, x;
    var lo = roughLo === undefined ? 0.30 : roughLo, hi = roughHi === undefined ? 0.46 : roughHi, mid = (lo + hi) / 2;
    var rows = new Float32Array(S), rs = new Float32Array(S);
    for (y = 0; y < S; y++) rows[y] = rnd() * 2 - 1;
    for (y = 0; y < S; y++) rs[y] = rows[y] * 0.5 + rows[(y + S - 1) % S] * 0.25 + rows[(y + 1) % S] * 0.25;
    var slow = fbmTile(S, 2, seed + 31), fine = fbmTile(S, 3, seed + 77);
    var c = document.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d');
    var id = g.createImageData(S, S), d = id.data;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      var i = y * S + x, st = vert ? rs[x] : rs[y];
      var v = 1 + st * 0.052 + slow[i] * 0.035 + fine[i] * 0.03;
      d[i * 4] = clamp(baseR * v, 0, 255); d[i * 4 + 1] = clamp(baseG * v, 0, 255); d[i * 4 + 2] = clamp(baseB * v, 0, 255); d[i * 4 + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    var rc = document.createElement('canvas'); rc.width = rc.height = S; var rg = rc.getContext('2d');
    var rid = rg.createImageData(S, S), rd = rid.data;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      var j = y * S + x, st2 = vert ? rs[x] : rs[y], rr = clamp(mid + st2 * 0.05 + slow[j] * 0.03 + fine[j] * 0.02, lo, hi);
      rd[j * 4] = rd[j * 4 + 1] = rd[j * 4 + 2] = Math.round(rr * 255); rd[j * 4 + 3] = 255;
    }
    rg.putImageData(rid, 0, 0);
    var bc = document.createElement('canvas'); bc.width = bc.height = S; var bg = bc.getContext('2d');
    var bid = bg.createImageData(S, S), bd = bid.data;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      var m = y * S + x, st3 = vert ? rs[x] : rs[y], bv = clamp(128 + st3 * 17 + fine[m] * 11, 0, 255);
      bd[m * 4] = bd[m * 4 + 1] = bd[m * 4 + 2] = bv; bd[m * 4 + 3] = 255;
    }
    bg.putImageData(bid, 0, 0);
    return { map: pbrTex(c, true), rough: pbrTex(rc, false), bump: pbrTex(bc, false) };
  }
  /* 고DPI 서버 블레이드 랙 페이스 — 알베도 + 이미시브(미세 LED) */
  function makeRackTextures(seed) {
    var W = 512, H = 1024, rnd = mkRng(seed || 11);
    var c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d');
    var e = document.createElement('canvas'); e.width = W; e.height = H; var ge = e.getContext('2d');
    g.fillStyle = '#090d13'; g.fillRect(0, 0, W, H);
    ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
    var bg = g.createLinearGradient(0, 0, W, 0);
    bg.addColorStop(0, '#121822'); bg.addColorStop(0.5, '#0c1119'); bg.addColorStop(1, '#121822');
    g.fillStyle = bg; g.fillRect(14, 14, W - 28, H - 28);
    // braided vertical cooling conduits
    function conduit(x0, w) {
      g.fillStyle = '#121925'; g.fillRect(x0, 20, w, H - 40);
      g.strokeStyle = 'rgba(130,165,205,.17)'; g.lineWidth = 1.4;
      for (var yy = 24; yy < H - 20; yy += 8) { g.beginPath(); g.moveTo(x0 + 2, yy); g.lineTo(x0 + w - 2, yy + 5); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(x0, 20, 2, H - 40); g.fillRect(x0 + w - 2, 20, 2, H - 40);
      g.fillStyle = 'rgba(160,195,235,.12)'; g.fillRect(x0 + 3, 20, 1, H - 40);
    }
    conduit(16, 26); conduit(W - 42, 26);
    var top = 36, bottom = H - 36, rows = 15, rh = (bottom - top) / rows;
    for (var r = 0; r < rows; r++) {
      var y = top + r * rh;
      var tg = g.createLinearGradient(0, y + 2, 0, y + rh - 2);
      tg.addColorStop(0, '#1f2835'); tg.addColorStop(0.5, '#171e29'); tg.addColorStop(1, '#10161f');
      g.fillStyle = tg; g.fillRect(46, y + 3, W - 92, rh - 6);
      g.fillStyle = 'rgba(160,195,235,.22)'; g.fillRect(46, y + 3, W - 92, 1.4);
      g.fillStyle = 'rgba(0,0,0,.62)'; g.fillRect(46, y + rh - 5, W - 92, 2);
      // left latch block
      g.fillStyle = '#0a0f16'; roundRect(g, 52, y + 8, 22, rh - 16, 4); g.fill();
      g.strokeStyle = 'rgba(140,175,215,.30)'; g.lineWidth = 1; g.stroke();
      // drive sleds
      for (var k = 0; k < 3; k++) {
        var dx = 82 + k * 47;
        g.fillStyle = '#0d131c'; roundRect(g, dx, y + 8, 41, rh - 16, 3); g.fill();
        g.strokeStyle = 'rgba(130,165,205,.22)'; g.lineWidth = 1; g.stroke();
        g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(dx + 6, y + rh / 2 - 0.5, 29, 1.2);
        g.fillStyle = 'rgba(150,185,225,.16)'; g.fillRect(dx + 6, y + 11, 29, 1);
      }
      // perforated honeycomb vent grille (right)
      var vx = 232, vw = (W - 46) - vx;
      g.fillStyle = '#0a0f16'; g.fillRect(vx, y + 7, vw, rh - 14);
      g.fillStyle = 'rgba(74,96,124,.60)';
      var rowi = 0;
      for (var gy = y + 11; gy < y + rh - 10; gy += 5, rowi++) {
        for (var gx = vx + 5 + ((rowi % 2) * 4); gx < vx + vw - 4; gx += 9) {
          g.beginPath(); g.arc(gx, gy, 1.55, 0, TAU); g.fill();
        }
      }
      // tiny micro-LEDs (albedo + emissive)
      var n = 2 + Math.floor(rnd() * 2);
      for (var q = 0; q < n; q++) {
        var col = rnd() < 0.55 ? '#ffb24a' : (rnd() < 0.72 ? '#63e2ff' : '#74ffc0');
        var lx = 58 + rnd() * 150, ly = y + 10 + rnd() * (rh - 20);
        g.fillStyle = col; g.globalAlpha = 0.92; g.beginPath(); g.arc(lx, ly, 1.6, 0, TAU); g.fill(); g.globalAlpha = 1;
        ge.shadowColor = col; ge.shadowBlur = 7; ge.fillStyle = col; ge.beginPath(); ge.arc(lx, ly, 1.8, 0, TAU); ge.fill(); ge.shadowBlur = 0;
      }
    }
    // subtle glass reflection sheen across the rack front
    var sh = g.createLinearGradient(0, 0, W, H * 0.55);
    sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.44, 'rgba(190,220,255,.05)'); sh.addColorStop(0.52, 'rgba(200,228,255,.10)'); sh.addColorStop(0.60, 'rgba(255,255,255,0)');
    g.fillStyle = sh; g.fillRect(0, 0, W, H);
    // outer bezel
    g.strokeStyle = '#202838'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
    g.strokeStyle = 'rgba(150,185,225,.24)'; g.lineWidth = 2; g.strokeRect(11, 11, W - 22, H - 22);
    return { map: c, emissive: e };
  }
  function makeGlowTextures() {
    function radial(stops, size) {
      var c = document.createElement('canvas'); c.width = c.height = size || 256; var g = c.getContext('2d'), h = c.width / 2;
      var rg = g.createRadialGradient(h, h, 2, h, h, h);
      stops.forEach(function (s) { rg.addColorStop(s[0], s[1]); });
      g.fillStyle = rg; g.fillRect(0, 0, c.width, c.height); return c;
    }
    var aoStrip = document.createElement('canvas'); aoStrip.width = 8; aoStrip.height = 128;
    var sg = aoStrip.getContext('2d'); var lg = sg.createLinearGradient(0, 0, 0, 128);
    lg.addColorStop(0, 'rgba(0,0,0,0.62)'); lg.addColorStop(0.4, 'rgba(0,0,0,0.30)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = lg; sg.fillRect(0, 0, 8, 128);
    return {
      aoStrip: aoStrip,
      contact: radial([[0, 'rgba(0,0,0,0.86)'], [0.42, 'rgba(0,0,0,0.66)'], [0.72, 'rgba(0,0,0,0.22)'], [1, 'rgba(0,0,0,0)']]),
      warm: radial([[0, 'rgba(255,196,96,0.68)'], [0.30, 'rgba(255,178,82,0.36)'], [0.66, 'rgba(255,165,66,0.12)'], [1, 'rgba(255,160,60,0)']]),
      cool: radial([[0, 'rgba(96,160,255,0.30)'], [0.45, 'rgba(90,150,245,0.12)'], [1, 'rgba(80,140,240,0)']])
    };
  }

  function buildSpace() {
    scene.background = new THREE.Color(0x020308);
    DOT_TEX = dotTexture();
    // 별
    var N = 3200, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), sizes = new Float32Array(N);
    var sd = 13579; function rnd() { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }
    for (var i = 0; i < N; i++) {
      var th = rnd() * TAU, ph = Math.acos(2 * rnd() - 1), R = 55 + rnd() * 55;
      pos[i * 3] = R * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = R * Math.cos(ph); pos[i * 3 + 2] = R * Math.sin(ph) * Math.sin(th);
      var warm = rnd(), br = 0.55 + rnd() * 0.45;
      col[i * 3] = br * (0.85 + warm * 0.15); col[i * 3 + 1] = br * 0.9; col[i * 3 + 2] = br * (1.0 - warm * 0.15);
      sizes[i] = 0.25 + rnd() * 0.55;
    }
    var sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var sm = new THREE.PointsMaterial({ size: 0.62, map: DOT_TEX, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    var stars = new THREE.Points(sg, sm); stars.frustumCulled = false; scene.add(stars);

    // ── 지구 (서쪽 파노라마 통유리 창밖) — NASA Blue Marble + Black Marble 야간 도시 불빛 ──
    //  · IMG_3659/3660 벤치마크: 진한 사파이어 바다 · 선명한 대륙 · 바다 스페큘러 글린트 · 야간 골든 시티라이트 · 얇은 코발트 대기 림 + 에어글로우
    //  · 자체 ShaderMaterial 로 렌더해 실내 조명(방향광)에 흐려지지 않게 색·명암 경계·반짝임을 직접 제어한다.
    earth = new THREE.Group(); earth.position.set(-27.6, 2.60, -8.60);
    var R_E = 4.45;
    var tloader = new THREE.TextureLoader();
    var earthTex = tloader.load('./assets/earth_atmos_2048.jpg');
    earthTex.encoding = THREE.sRGBEncoding; earthTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    var specTex = tloader.load('./assets/earth_specular_1024.jpg');
    var lightsTex = tloader.load('./assets/earth_lights_2048.jpg');
    lightsTex.encoding = THREE.sRGBEncoding;
    var cloudTex = tloader.load('./assets/earth_clouds_crisp.png');
    cloudTex.encoding = THREE.sRGBEncoding; cloudTex.anisotropy = 4;
    var SUN_DIR = new THREE.Vector3(0.74, 0.30, -0.60).normalize();   // 지구 → 태양 (창에서 밝은 낮과 어두운 밤이 함께 걸치는 각도)
    var earthMat = new THREE.ShaderMaterial({
      uniforms: { dayMap: { value: earthTex }, specMap: { value: specTex }, lightsMap: { value: lightsTex }, sunDir: { value: SUN_DIR }, nightGain: { value: 2.2 } },
      vertexShader: [
        'varying vec2 vUv; varying vec3 vN; varying vec3 vP;',
        'void main(){',
        '  vUv = uv;',
        '  vN = normalize(mat3(modelMatrix) * normal);',
        '  vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D dayMap; uniform sampler2D specMap; uniform sampler2D lightsMap;',
        'uniform vec3 sunDir; uniform float nightGain;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vP;',
        'void main(){',
        '  vec3 N = normalize(vN);',
        '  vec3 L = normalize(sunDir);',
        '  vec3 V = normalize(cameraPosition - vP);',
        '  float ndl = dot(N, L);',
        '  float day = smoothstep(-0.06, 0.40, ndl);',                                  // 부드러운 명암 경계
        '  vec3 albedo = texture2D(dayMap, vUv).rgb;',
        '  albedo = pow(albedo, vec3(0.86));',                                          // 어두운 바다를 끌어올려 진한 사파이어로
        '  float lum = dot(albedo, vec3(0.299, 0.587, 0.114));',
        '  albedo = mix(vec3(lum), albedo, 1.45);',                                    // 채도 — 진한 사파이어 바다·선명한 대륙
        '  albedo = clamp((albedo - 0.26) * 1.06 + 0.28, 0.0, 1.0);',                  // 대비 — 뿌연 안개 제거
        '  albedo = albedo / (1.0 + albedo * 0.34) * 1.30;',                           // 하이라이트 숄더 — 사하라 사막이 하얗게 타지 않게
        '  albedo *= mix(vec3(1.0), vec3(1.07, 0.98, 0.88), smoothstep(0.42, 0.86, albedo.r) * (1.0 - smoothstep(0.30, 0.62, albedo.b)));   // 밝은 사막은 따뜻한 탠, 바다는 그대로',
        '  float ocean = texture2D(specMap, vUv).r;',
        '  vec3 H = normalize(L + V);',
        '  float nh = max(dot(N, H), 0.0);',
        '  float glare = pow(nh, 190.0) * 1.45 + pow(nh, 26.0) * 0.055 + pow(nh, 6.0) * 0.014;',   // 바다 스페큘러 글린트 — 태양 반사점 + 은은한 윤슬
        '  float spec = glare * smoothstep(0.05, 0.40, ocean) * smoothstep(-0.02, 0.30, ndl);',
        '  vec3 col = albedo * (day * 1.10 + 0.010);',
        '  col += vec3(0.86, 0.94, 1.00) * min(spec, 1.2);',
        '  vec3 lights = texture2D(lightsMap, vUv).rgb * 1.55;',                                 // 야간 도시 불빛 — 명암 경계 너머 어두운 쪽에서만
        '  float night = 1.0 - smoothstep(-0.18, 0.10, ndl);',
        '  col += lights * (night * nightGain);',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n')
    });
    var earthMesh = new THREE.Mesh(new THREE.SphereGeometry(R_E, 96, 64), earthMat);
    earthMesh.rotation.z = 0.41; // 23.4° 축 기울기
    earthMesh.rotation.y = -0.62; // 아프리카·유럽이 창 쪽으로 — 시작 위상
    earth.add(earthMesh);
    var cloudMat = new THREE.ShaderMaterial({
      uniforms: { cloudMap: { value: cloudTex }, sunDir: { value: SUN_DIR } },
      vertexShader: earthMat.vertexShader,
      fragmentShader: [
        'uniform sampler2D cloudMap; uniform vec3 sunDir;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vP;',
        'void main(){',
        '  vec4 c = texture2D(cloudMap, vUv);',
        '  float ndl = dot(normalize(vN), normalize(sunDir));',
        '  float day = smoothstep(-0.12, 0.30, ndl);',
        '  vec3 cc = mix(vec3(dot(c.rgb, vec3(0.333))), c.rgb, 1.25);',                 // 흰 구름 대비 강조
        '  cc = clamp((cc - 0.20) * 1.24 + 0.26, 0.0, 1.0);',
        '  vec3 col = cc * (day * 1.22 + 0.015);',
        '  float a = c.a * mix(0.42, 0.90, day);',
        '  gl_FragColor = vec4(col, a);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false
    });
    var cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(R_E * 1.012, 72, 48), cloudMat);
    cloudMesh.rotation.z = 0.41; cloudMesh.rotation.y = -0.62;
    cloudMesh.renderOrder = 2;
    earth.add(cloudMesh);
    // 대기권 림 — IMG_3659 의 얇고 쨍한 코발트/스카이 블루 림 (inner≈1.00R → outer≈1.085R 에서 정확히 0)
    //  · 프레넬(표면 노멀) 방식은 실루엣 경계에서 alpha가 1로 남아 딱딱한 링이 된다 →
    //    시선-지구중심 최단거리(임팩트 파라미터 b)로 대기 두께를 적분해 바깥 경계(outerR)에서 정확히 0으로 소멸
    //  · 공기광(airglow): 표면 바로 위 아주 얇은 청록/앰버그린 립 — 어두운(밤·명암경계) 쪽에서만 은은하게
    var ATMO_R = 1.085;
    var atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(0x3f92ff) },     // 전기 코발트/스카이 블루
        airglowColor: { value: new THREE.Color(0x8fe7b4) },  // ISS 지평선의 옅은 청록-그린 에어글로우
        strength: { value: 1.42 },
        innerR: { value: R_E * 1.002 },
        outerR: { value: R_E * ATMO_R },
        sunDir: { value: SUN_DIR }
      },
      vertexShader: [
        'varying vec3 vWorldPos;',
        'varying vec3 vCenter;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorldPos = wp.xyz;',
        '  vCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 glowColor;',
        'uniform vec3 airglowColor;',
        'uniform vec3 sunDir;',
        'uniform float innerR;',
        'uniform float outerR;',
        'uniform float strength;',
        'varying vec3 vWorldPos;',
        'varying vec3 vCenter;',
        'void main(){',
        '  vec3 rd = normalize(vWorldPos - cameraPosition);',
        '  vec3 oc = vCenter - cameraPosition;',
        '  float t = dot(oc, rd);',
        '  vec3 pNear = cameraPosition + rd * t;',
        '  float b = distance(pNear, vCenter);',
        '  float u = clamp((b - innerR) / (outerR - innerR), 0.0, 1.0);',
        '  float thin = pow(1.0 - u, 5.2);',              // 표면에 붙은 얇고 밝은 코발트 림
        '  float soft = pow(1.0 - u, 1.75) * 0.34;',       // 바깥으로 부드럽게 사라지는 스카이 블루 산란
        '  vec3 nrm = normalize(pNear - vCenter);',
        '  float lit = smoothstep(-0.30, 0.42, dot(nrm, normalize(sunDir)));',
        '  float a = (thin * 1.02 + soft) * (0.030 + 0.970 * lit) * strength;',
        '  float lip = exp(-pow((u - 0.15) / 0.075, 2.0)) * 0.20 * (0.30 + 0.70 * (1.0 - lit));',  // 얇은 에어글로우 띠
        '  gl_FragColor = vec4(glowColor * a + airglowColor * lip * strength, 1.0);',
        '}'
      ].join('\n'),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.BackSide
    });
    var atmo = new THREE.Mesh(new THREE.SphereGeometry(R_E * ATMO_R, 72, 48), atmoMat);
    earth.add(atmo);
    earth.userData = { mesh: earthMesh, cloud: cloudMesh, atmo: atmo, atmoMat: atmoMat };
    scene.add(earth);
    // (2차 마감) 보조 DirectionalLight 'sun' 제거 — 지구는 자체 셰이더로 계산 · 광원 리그는 지구광 키 1개만 (§3.3)

    // 옆방 먼 창밖 작은 푸른 행성
    var farPlanet = new THREE.Mesh(new THREE.SphereGeometry(2.4, 32, 24), new THREE.MeshStandardMaterial({ color: 0x6fa8e8, roughness: 0.8, emissive: 0x1b3f76, emissiveIntensity: 0.7 }));
    farPlanet.position.set(46, 5.5, -6); scene.add(farPlanet);
  }

  function buildMaterials() {
    var M = {};
    var ivory = makeIvoryPanelTextures();
    var slate = makeSlatePanelTextures();
    var basalt = makeFloorTextures();
    var tiWarm = makeBrushedTextures(132, 123, 107, 19);
    var tiSlate = makeBrushedTextures(62, 69, 82, 29);
    var tiDark = makeBrushedTextures(40, 45, 54, 41);

    // 아이보리 세라믹 인셋 패널 — 벽 인셋 / 콘솔 트림 (거칠기 0.58–0.78)
    M.hull = new THREE.MeshPhysicalMaterial({ map: ivory.map, roughnessMap: ivory.rough, bumpMap: ivory.bump, bumpScale: 0.014, color: 0xffffff, roughness: 1.0, metalness: 0.03, clearcoat: 0.10, clearcoatRoughness: 0.55, envMapIntensity: 0.30 });
    M.hull.userData.uvTile = 2.4;
    M.hullShade = new THREE.MeshPhysicalMaterial({ map: ivory.map, roughnessMap: ivory.rough, bumpMap: ivory.bump, bumpScale: 0.014, color: 0xbdb6a8, roughness: 1.0, metalness: 0.05, clearcoat: 0.08, clearcoatRoughness: 0.6, envMapIntensity: 0.34 });
    M.hullShade.userData.uvTile = 2.4;
    M.hullDark = new THREE.MeshStandardMaterial({ color: 0x3a414e, roughness: 0.55, metalness: 0.35, envMapIntensity: 0.6 });

    // 구조용 다크 슬레이트 티타늄 (#2b313c–#3a414e) — 천장 / 빔 / 리브 / 창 벌크헤드
    M.bulk = new THREE.MeshPhysicalMaterial({ map: slate.map, roughnessMap: slate.rough, bumpMap: slate.bump, bumpScale: 0.016, color: 0xffffff, roughness: 1.0, metalness: 0.42, clearcoat: 0.16, clearcoatRoughness: 0.45, envMapIntensity: 0.55 });
    M.bulk.userData.uvTile = 2.4;
    M.bulkDeep = new THREE.MeshPhysicalMaterial({ map: slate.map, roughnessMap: slate.rough, bumpMap: slate.bump, bumpScale: 0.016, color: 0xa6acb8, roughness: 1.0, metalness: 0.40, clearcoat: 0.10, clearcoatRoughness: 0.5, envMapIntensity: 0.42 });
    M.bulkDeep.userData.uvTile = 2.4;

    // 브러시드 티타늄 — 리브 / 창 프레임 / 도어 트랙 (metalness 0.55–0.70 · roughness 0.30–0.46)
    M.titanium = new THREE.MeshPhysicalMaterial({ map: tiWarm.map, roughnessMap: tiWarm.rough, bumpMap: tiWarm.bump, bumpScale: 0.008, color: 0xffffff, roughness: 1.0, metalness: 0.62, clearcoat: 0.18, clearcoatRoughness: 0.35, envMapIntensity: 0.95 });
    M.titanium.userData.uvTile = 0.8;
    M.titaniumDark = new THREE.MeshPhysicalMaterial({ map: tiSlate.map, roughnessMap: tiSlate.rough, bumpMap: tiSlate.bump, bumpScale: 0.008, color: 0xffffff, roughness: 1.0, metalness: 0.68, clearcoat: 0.12, clearcoatRoughness: 0.4, envMapIntensity: 0.9 });
    M.titaniumDark.userData.uvTile = 0.8;
    M.structureDark = new THREE.MeshPhysicalMaterial({ map: tiDark.map, roughnessMap: tiDark.rough, bumpMap: tiDark.bump, bumpScale: 0.008, color: 0xffffff, roughness: 1.0, metalness: 0.66, clearcoat: 0.08, clearcoatRoughness: 0.45, envMapIntensity: 0.8 });
    M.structureDark.userData.uvTile = 0.9;

    // ── 파노라마 통유리 프레임 — 브러시드 다크 티타늄 (금속 광택 · 거칠기 0.26–0.36 · 세로/가로 그레인 별도)
    //    UV 는 remapBoxUV 로 실제 치수/타일(0.9m) 기준 스케일 → 늘어난 텍스처(가로 줄무늬) 0
    var frH = makeBrushedTextures(80, 88, 102, 61, 0.26, 0.36, false);
    var frV = makeBrushedTextures(80, 88, 102, 67, 0.26, 0.36, true);
    M.frameH = new THREE.MeshPhysicalMaterial({ map: frH.map, roughnessMap: frH.rough, bumpMap: frH.bump, bumpScale: 0.012, color: 0xffffff, roughness: 1.0, metalness: 0.82, clearcoat: 0.25, clearcoatRoughness: 0.22, envMapIntensity: 1.4 });
    M.frameH.userData.uvTile = 0.9;
    M.frameV = new THREE.MeshPhysicalMaterial({ map: frV.map, roughnessMap: frV.rough, bumpMap: frV.bump, bumpScale: 0.012, color: 0xffffff, roughness: 1.0, metalness: 0.82, clearcoat: 0.25, clearcoatRoughness: 0.22, envMapIntensity: 1.4 });
    M.frameV.userData.uvTile = 0.9;
    // 파노라마 통유리 — Corning HPFS 7980(n=1.4584) 프레넬 ShaderMaterial (§7.4)
    //   · 정면 반사 ~3.5–5% → 사선 25%(75°)·40%(80°) 로 자연스럽게 상승 · 냉청록 #b9dce6 에지 틴트 · 코어/지구광 스페큘러
    //   · 2겹 압력 패널(4–6mm 오프셋) — 안쪽 패널은 더 투명(innerMat) → 평행 하이라이트 2줄로 '유리 두께'가 읽힌다
    M.panoGlass = makeFresnelGlass({ alphaBase: 0.008, alphaGain: 1.20, alphaMax: 0.44, refl: 1.30, card: 0.018, scratch: 0.030, specWarm: 1.10, specCool: 1.25, specGain: 5.2 });
    M.panoGlassInner = makeFresnelGlass({ alphaBase: 0.003, alphaGain: 0.22, alphaMax: 0.22, refl: 0.62, card: 0.008, scratch: 0.020, specWarm: 0.50, specCool: 0.55, specGain: 3.0, tintAmt: 0.65 });
    M.panoGlass.userData.innerMat = M.panoGlassInner;
    // 함교 콘솔 바디(다크 티타늄 패널 — 슬레이트 이음매 · 우드그레인 없음)
    M.consoleBody = new THREE.MeshPhysicalMaterial({ map: slate.map, roughnessMap: slate.rough, bumpMap: slate.bump, bumpScale: 0.012, color: 0x3c434f, roughness: 1.0, metalness: 0.58, clearcoat: 0.14, clearcoatRoughness: 0.34, envMapIntensity: 0.95 });
    M.consoleBody.userData.uvTile = 2.4;
    // 함교 시트 패드(매트 다크 레더) · 쉘(다크 티타늄 셀)
    //   · hex 는 '보이는 색(라틴 sRGB)' 기준 → convertSRGBToLinear 로 선형 변환해 어둡게 깔리게 한다
    M.seatPad = new THREE.MeshStandardMaterial({ color: 0x0e1218, roughness: 0.82, metalness: 0.06, envMapIntensity: 0.28 });
    M.seatPad.color.convertSRGBToLinear();
    M.seatShell = new THREE.MeshStandardMaterial({ color: 0x171c24, roughness: 0.54, metalness: 0.42, envMapIntensity: 0.65 });
    M.seatShell.color.convertSRGBToLinear();

    // 다크 사틴 바살트 테라조 바닥 (#2c313a–#383e48) — 거칠기 0.22–0.42 · 코어/지구광 반사
    //  · 클리어코트 광택은 살짝 낮춤(0.30 / 0.32) — 옵티머스 발밑의 과한 반사 핫스팟을 진정시키고 은은한 윤슬만 남긴다
    M.floor = new THREE.MeshPhysicalMaterial({ map: basalt.map, roughnessMap: basalt.rough, bumpMap: basalt.bump, bumpScale: 0.008, color: 0xffffff, roughness: 1.0, metalness: 0.10, clearcoat: 0.06, clearcoatRoughness: 0.55, envMapIntensity: 0.50 });
    M.floor.userData.uvTile = 3.0;

    // 유리 (도어 / 파티션 — 프레넬 ShaderMaterial, 정면 반사 ~4–6% → 사선 25%↑)
    M.glass = makeFresnelGlass({ alphaBase: 0.050, alphaGain: 0.90, alphaMax: 0.46, refl: 0.62, card: 0.012, scratch: 0.034, specWarm: 0.9, specCool: 1.0, specGain: 4.2 });
    // 동쪽 유리 파티션 — 뒤가 어두운 심층분석실이라 지구광 반사가 은은히 올라오는 판넬
    M.glassPane = makeFresnelGlass({ alphaBase: 0.030, alphaGain: 0.82, alphaMax: 0.40, refl: 0.68, card: 0.012, scratch: 0.028, specWarm: 0.7, specCool: 1.0, specGain: 4.0 });
    // 슬라이딩 도어 유리 — 살짝 프로스티드(문은 반투명 알파 + 은은한 프로스트 베일, 스캔라인 없음)
    M.doorGlass = makeFresnelGlass({ alphaBase: 0.115, alphaGain: 0.55, alphaMax: 0.56, refl: 0.46, card: 0.008, scratch: 0.014, specWarm: 0.6, specCool: 0.85, specGain: 3.4, frost: 0.075 });
    M.dark = new THREE.MeshStandardMaterial({ color: 0x0b111a, roughness: 0.34, metalness: 0.6, envMapIntensity: 0.9 });
    M.darkMatte = new THREE.MeshStandardMaterial({ color: 0x070b11, roughness: 0.80, metalness: 0.25, envMapIntensity: 0.35 });
    M.rack = new THREE.MeshStandardMaterial({ color: 0x11161f, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.8 });

    // 서버랙은 함교로 교체되어 랙 페이스 텍스처(3 × 512×1024)는 더 이상 만들지 않는다 — 시작 시간·VRAM 절약
    M.rackFaces = [];

    // 발광 액센트 — 톤매핑 유지로 눈부심 없는 은은한 슬릿/코브
    M.ledWhite = new THREE.MeshBasicMaterial({ color: 0xe8cda6, toneMapped: true });
    M.ledIce = new THREE.MeshBasicMaterial({ color: 0xbfe4ff, toneMapped: true });
    M.ledWarm = new THREE.MeshBasicMaterial({ color: 0xffc46b, toneMapped: true });
    M.ledSoft = new THREE.MeshBasicMaterial({ color: 0xffe2bd, toneMapped: true, transparent: true, opacity: 0.72 });
    M.ledCool = new THREE.MeshBasicMaterial({ color: 0x86c9ff, toneMapped: true });

    // ── (v5) 연구소 콘솔 — 아노다이즈드 다크 티타늄 (브러시드 · #1e232d–#2a313e · metalness 0.74–0.78 · roughness 0.30–0.42) ──
    //    · 상판 = tiAnod(#2a303d 브러시드) · 하부 구조/페시아 = tiAnodDeep(#1e232d) · 베벨 트림 = M.deskTrim/M.frameV(창 멀리언과 동일 계열의 마하이닝 브러시드)
    var tiAnod = makeBrushedTextures(47, 54, 67, 53, 0.30, 0.42);
    var tiAnodDeep = makeBrushedTextures(30, 35, 45, 71, 0.32, 0.42);
    var tiTrim = makeBrushedTextures(96, 106, 124, 83, 0.26, 0.36);
    M.anodTop = new THREE.MeshPhysicalMaterial({ map: tiAnod.map, roughnessMap: tiAnod.rough, bumpMap: tiAnod.bump, bumpScale: 0.007, color: 0xffffff, roughness: 1.0, metalness: 0.78, clearcoat: 0.24, clearcoatRoughness: 0.26, envMapIntensity: 1.35 });
    M.anodTop.userData.uvTile = 0.8;
    M.anodBody = new THREE.MeshPhysicalMaterial({ map: tiAnodDeep.map, roughnessMap: tiAnodDeep.rough, bumpMap: tiAnodDeep.bump, bumpScale: 0.007, color: 0xffffff, roughness: 1.0, metalness: 0.74, clearcoat: 0.10, clearcoatRoughness: 0.36, envMapIntensity: 1.15 });
    M.anodBody.userData.uvTile = 0.8;
    M.deskTrim = new THREE.MeshPhysicalMaterial({ map: tiTrim.map, roughnessMap: tiTrim.rough, bumpMap: tiTrim.bump, bumpScale: 0.008, color: 0xffffff, roughness: 1.0, metalness: 0.84, clearcoat: 0.22, clearcoatRoughness: 0.24, envMapIntensity: 1.55 });
    M.deskTrim.userData.uvTile = 0.8;
    return M;
  }

  /* ── 파노라마 통유리 벽 헬퍼 — 브러시드 다크 티타늄 실·헤더·슬림 멀리언 + 통유리 한 장 ──
     · inx/inz = 실내가 있는 쪽 부호 (프레임은 실내로 튀어나오고, 유리는 벽면 뒤로 살짝) */
  function mullionPositions(nM, a0, len) {
    if (Array.isArray(nM)) return nM;
    var out = []; for (var i = 1; i <= nM; i++) out.push(a0 + len * i / (nM + 1)); return out;
  }
  function addPanoX(M, x, z0, z1, yb, yt, nM, glass, inx) {
    var s = inx === undefined ? 1 : inx;
    var len = z1 - z0, zc = (z0 + z1) / 2, hh = yt - yb, yc = (yb + yt) / 2;
    addBox(0.20, 0.16, len, M.frameH, x + s * 0.05, yb - 0.08, zc);
    addBox(0.22, 0.26, len, M.frameH, x + s * 0.05, yt + 0.13, zc);
    addBox(0.035, 0.035, len, M.frameH, x + s * 0.14, yb + 0.018, zc);
    addBox(0.035, 0.035, len, M.frameH, x + s * 0.14, yt - 0.018, zc);
    mullionPositions(nM, z0, len).forEach(function (mz) {
      addBox(0.11, hh, 0.085, M.frameV, x + s * 0.05, yc, mz);
      addBox(0.035, hh, 0.115, M.frameV, x + s * 0.115, yc, mz);
    });
    var g = new THREE.Mesh(new THREE.PlaneGeometry(len, hh), glass);
    g.rotation.y = Math.PI / 2; g.position.set(x - s * 0.02, yc, zc); g.renderOrder = 2; scene.add(g);
    addInnerPane(g, x - s * 0.015, yc, zc, Math.PI / 2, glass);
    return g;
  }
  /* 2겹 압력 패널 — 바깥 패널에서 5mm 오프셋 안쪽 판 (renderOrder: 안쪽 1 → 바깥 2 순으로 그리기) */
  function addInnerPane(outer, x, y, z, rotY, glass) {
    var im = glass && glass.userData && glass.userData.innerMat;
    if (!im) return null;
    var gi = new THREE.Mesh(outer.geometry, im);
    gi.rotation.y = rotY; gi.position.set(x, y, z); gi.renderOrder = 1; scene.add(gi);
    return gi;
  }
  function addPanoZ(M, z, x0, x1, yb, yt, nM, glass, inz) {
    var s = inz === undefined ? -1 : inz;
    var len = x1 - x0, xc = (x0 + x1) / 2, hh = yt - yb, yc = (yb + yt) / 2;
    addBox(len, 0.16, 0.20, M.frameH, xc, yb - 0.08, z + s * 0.05);
    addBox(len, 0.26, 0.22, M.frameH, xc, yt + 0.13, z + s * 0.05);
    addBox(len, 0.035, 0.035, M.frameH, xc, yb + 0.018, z + s * 0.14);
    addBox(len, 0.035, 0.035, M.frameH, xc, yt - 0.018, z + s * 0.14);
    mullionPositions(nM, x0, len).forEach(function (mx) {
      addBox(0.085, hh, 0.11, M.frameV, mx, yc, z + s * 0.05);
      addBox(0.115, hh, 0.035, M.frameV, mx, yc, z + s * 0.115);
    });
    var g = new THREE.Mesh(new THREE.PlaneGeometry(len, hh), glass);
    g.position.set(xc, yc, z - s * 0.02); g.renderOrder = 2; scene.add(g);
    addInnerPane(g, xc, yc, z - s * 0.015, 0, glass);
    return g;
  }

  function buildRoomShell(M) {
    /* ── 바닥: 다크 사틴 바살트 테라조 (두 방 공용 심리스) — 통유리 밖으로 새지 않게 실내 외곽에 정확히 맞춤 ── */
    var floorGeo = new THREE.PlaneGeometry(21.5, 13.5);
    scalePlaneUV(floorGeo, 21.5, 13.5, M.floor.userData.uvTile);
    var floor = new THREE.Mesh(floorGeo, M.floor);
    floor.rotation.x = -Math.PI / 2; floor.position.set(1.75, 0, -0.25); floor.receiveShadow = true; scene.add(floor);

    /* ── 천장: 다크 슬레이트 티타늄 패널 ── */
    var ceilGeo = new THREE.PlaneGeometry(21.5, 13.5);
    scalePlaneUV(ceilGeo, 21.5, 13.5, M.bulk.userData.uvTile);
    var ceil = new THREE.Mesh(ceilGeo, M.bulkDeep);
    ceil.rotation.x = Math.PI / 2; ceil.position.set(1.75, ROOM.h, -0.25); scene.add(ceil);

    /* ── 천장 매립 아키텍처 슬릿 (눈부심 없는 은은한 웜 라인) ── */
    var zs = [-4.6, -3.0, -1.4, 0.2, 1.8, 3.4, 5.0];
    zs.forEach(function (z) {
      addBox(11.6, 0.05, 0.20, M.structureDark, -2.6, ROOM.h - 0.05, z);
      addBox(11.2, 0.02, 0.045, M.ledWhite, -2.6, ROOM.h - 0.022, z);
      addBox(7.4, 0.05, 0.18, M.structureDark, 8.35, ROOM.h - 0.05, z);
      addBox(7.1, 0.02, 0.04, M.ledWhite, 8.35, ROOM.h - 0.022, z);
    });
    // 천장 구조 리브 (다크 슬레이트 빔) — 유리 밖으로 삐져나오지 않게 실내 폭에 맞춤
    [-3.8, -0.6, 2.6].forEach(function (z) {
      addBox(21.4, 0.15, 0.20, M.bulk, 1.75, ROOM.h - 0.095, z);
    });
    // 천장 코브 라인 (쿨 블루 — 지구광과 호응)
    addBox(0.05, 0.04, 12.4, M.ledCool, ROOM.xMin + 0.14, ROOM.h - 0.14, 0.25);
    addBox(12.8, 0.04, 0.05, M.ledCool, 8.35, ROOM.h - 0.14, ROOM.zMax - 0.14);
    addBox(12.8, 0.04, 0.05, M.ledCool, -2.6, ROOM.h - 0.14, ROOM.zMin + 0.14);

    /* ── 서쪽 통유리 (x = -9) — 바닥에서 천장까지 이어지는 하나의 파노라마 지구 창 (통유리) ──
       · 3개의 작은 사각 창 + 두꺼운 늘어난 베벨(가로 줄무늬) → 슬림 브러시드 다크 티타늄 레일 + 멀리언 3개
       · 창 개구부 z ∈ [-4.59, 4.59] (9.18m) · 유리 높이 0.16~4.08m */
    addBox(0.30, ROOM.h, 1.15, M.bulk, ROOM.xMin, ROOM.h / 2, -5.425, scene, { recv: true });  // 북쪽 모서리 벽
    addBox(0.30, ROOM.h, 1.65, M.bulk, ROOM.xMin, ROOM.h / 2, 5.675);                         // 남쪽 모서리 벽
    addBox(0.26, ROOM.h, 0.26, M.frameV, ROOM.xMin + 0.04, ROOM.h / 2, -4.72);                 // 창 좌(북) 잼
    addBox(0.26, ROOM.h, 0.26, M.frameV, ROOM.xMin + 0.04, ROOM.h / 2, 4.72);                  // 창 우(남) 잼
    addPanoX(M, ROOM.xMin, -4.59, 4.59, 0.16, 4.08, [-3.04, 3.04], M.panoGlass, 1);

    /* ── 북쪽 벽 (z = -6) — 메인룸: 우주선 조종실 함교(브리지 콘솔 + 헬름 시트 2 + 딥스페이스 통유리) ──
       · 옛 서버랙 6대·유리 전면·벌크헤드를 걷어내고 함교로 교체 */
    addBox(3.5, ROOM.h, 0.3, M.bulk, -7.25, ROOM.h / 2, ROOM.zMin - 0.05);      // 서쪽 모서리 벽(x -9..-5.5)
    addBox(3.0, 0.045, 0.06, M.ledCool, -7.25, 3.62, ROOM.zMin + 0.14);
    addBox(0.045, 2.5, 0.06, M.ledCool, -8.6, 2.15, ROOM.zMin + 0.14);
    addBox(0.045, 2.5, 0.06, M.ledCool, -5.95, 2.15, ROOM.zMin + 0.14);
    buildCockpit(M);

    /* ── 남쪽 벽 (z = 6.5) — 은하수 파노라마 통유리 (메인룸 + 심층분석실 전체 21.5m) ──
       · 캐묻힌 베이지 롤스크린 인셋 5장 제거 → 딥스페이스 은하 통유리 */
    addPanoZ(M, ROOM.zMax, -8.85, 12.42, 0.16, 4.08, 6, M.panoGlass, -1);
    // 창밖: 사실적 은하수 배경 (깊은 잉크블랙 · 사파이어/인디고 먼지 레인 · 은은한 골드 은하핵 · 수천 개의 핀프릭 별)
    var mwTex = new THREE.TextureLoader().load('./assets/milkyway_backwall.jpg');
    mwTex.encoding = THREE.sRGBEncoding; mwTex.anisotropy = 4;
    var mw = new THREE.Mesh(new THREE.PlaneGeometry(24.6, 4.61), new THREE.MeshBasicMaterial({ map: mwTex, toneMapped: false, color: new THREE.Color(2.35, 2.35, 2.35) }));
    mw.rotation.y = Math.PI; mw.position.set(1.75, 2.12, 7.30); scene.add(mw);

    /* ── 동쪽 파티션 x = 4 : 다크 벌크헤드 + 유리벽 + 슬라이딩 유리 도어 ── */
    addBox(0.36, 0.62, 12.5, M.bulk, DOOR.x, 3.16, 0.25);
    addBox(0.40, 0.06, 12.2, M.ledCool, DOOR.x - 0.19, 3.02, 0.25);
    // 도어 프레임 기둥 (구조용 다크 + 브러시드 티타늄 트림)
    addBox(0.30, DOOR.h, 0.24, M.structureDark, DOOR.x, DOOR.h / 2, -DOOR.halfW - 0.12);
    addBox(0.30, DOOR.h, 0.24, M.structureDark, DOOR.x, DOOR.h / 2, DOOR.halfW + 0.12);
    addBox(0.06, DOOR.h, 0.05, M.titanium, DOOR.x - 0.17, DOOR.h / 2, -DOOR.halfW - 0.12);
    addBox(0.06, DOOR.h, 0.05, M.titanium, DOOR.x - 0.17, DOOR.h / 2, DOOR.halfW + 0.12);
    // 유리 파티션 (도어 좌우)
    function partitionGlass(z1, z2) {
      var len = Math.abs(z2 - z1), cz = (z1 + z2) / 2;
      var pg = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.82), M.glassPane);
      pg.rotation.y = Math.PI / 2; pg.position.set(DOOR.x, 1.44, cz); scene.add(pg);
      addBox(0.05, 2.86, 0.06, M.titanium, DOOR.x, 1.44, z1);
      addBox(0.05, 2.86, 0.06, M.titanium, DOOR.x, 1.44, z2);
      addBox(0.05, 0.06, len, M.titanium, DOOR.x, 0.07, cz);
    }
    partitionGlass(-5.9, -DOOR.halfW - 0.22);
    partitionGlass(DOOR.halfW + 0.22, 6.4);
    // 바닥 도어 트랙 + 상태 LED 라인 (닫힘 앰버 → 열림 소프트 민트)
    addBox(0.16, 0.025, 2.7, M.structureDark, DOOR.x, 0.014, 0);
    var trackLed = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
    doorLedMats.push(trackLed);
    addBox(0.05, 0.03, 2.5, trackLed, DOOR.x, 0.03, 0);
    // 도어 상단 상태 인디케이터 바 (양쪽)
    var statusLed = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
    doorLedMats.push(statusLed);
    addBox(0.05, 0.05, 1.9, statusLed, DOOR.x - 0.205, 2.92, 0);
    addBox(0.05, 0.05, 1.9, statusLed, DOOR.x + 0.205, 2.92, 0);

    // 슬라이딩 도어 2짝 (유리 + 티타늄 프레임 + 상태 LED 핸들)
    function makeDoor(side) {
      var grp = new THREE.Group();
      var pane = new THREE.Mesh(new THREE.BoxGeometry(0.04, DOOR.h - 0.1, DOOR.halfW * 1.02), M.doorGlass);
      pane.position.y = DOOR.h / 2; grp.add(pane);
      addBox(0.07, 0.10, DOOR.halfW * 1.02, M.titanium, 0, 0.10, 0, grp);
      addBox(0.07, 0.10, DOOR.halfW * 1.02, M.titanium, 0, DOOR.h - 0.07, 0, grp);
      addBox(0.07, DOOR.h, 0.07, M.structureDark, 0, DOOR.h / 2, side * (DOOR.halfW * 0.5 - 0.03), grp);
      var ledMat = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
      doorLedMats.push(ledMat);
      addBox(0.065, DOOR.h - 0.34, 0.032, ledMat, 0, DOOR.h / 2, side * 0.11, grp);
      addBox(0.055, 0.60, 0.055, M.titanium, 0, 1.32, side * 0.18, grp);
      grp.position.set(DOOR.x, 0, side * (DOOR.halfW / 2 + 0.005));
      scene.add(grp);
      return grp;
    }
    doorR = makeDoor(1); doorL = makeDoor(-1);

    // 도어 위 사인 (양쪽)
    function signLabel(text, x, rotY) {
      var c = document.createElement('canvas'); c.width = 1024; c.height = 128; var g = c.getContext('2d');
      g.fillStyle = 'rgba(8,15,28,.92)'; roundRect(g, 2, 2, 1020, 124, 26); g.fill();
      g.strokeStyle = 'rgba(255,217,138,.85)'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#fff3d6'; g.font = pxFont(54, 900); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 512, 66);
      var mat = new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true, toneMapped: false });
      var mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.34), mat);
      mesh.position.set(x, 3.18, 0); mesh.rotation.y = rotY; scene.add(mesh);
    }
    signLabel('STOCK DEEP-DIVE  →', DOOR.x - 0.25, -Math.PI / 2);
    signLabel('←  MAIN RESEARCH LAB', DOOR.x + 0.25, Math.PI / 2);

    /* ── 옆방 (종목 심층분석실) 벽체 x 4..12.5 ── */
    // 북쪽 벽 z=-6 (심층분석실) — 함교와 이어지는 딥스페이스 통유리 (아이보리 인셋 제거)
    addPanoZ(M, ROOM.zMin - 0.02, 4.14, 12.36, 0.16, 4.08, [6.2, 10.3], M.panoGlass, 1);
    var stTex2 = new THREE.TextureLoader().load('./assets/starfield_north.jpg');
    stTex2.encoding = THREE.sRGBEncoding; stTex2.anisotropy = 4; stTex2.wrapS = THREE.RepeatWrapping; stTex2.repeat.x = -1; stTex2.offset.x = 1;
    var stg2 = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 3.76), new THREE.MeshBasicMaterial({ map: stTex2, toneMapped: false, color: new THREE.Color(2.1, 2.1, 2.1) }));
    stg2.position.set(8.35, 2.12, -7.55); scene.add(stg2);
    // 남쪽 벽 z=6.5 — 위의 은하수 통유리(메인룸과 연속 21.5m)가 그대로 이어진다
    // 먼 벽 x=12.5 (메가 패널이 걸리는 벽) — 다크 벌크
    addBox(0.3, ROOM.h, 12.5, M.bulk, ROOM.xDeepMax + 0.05, ROOM.h / 2, 0.25);
    // 먼 벽 좌우 LED 수직 스트립 (패널 옆 여백)
    [-4.95, 4.95].forEach(function (z) {
      addBox(0.05, 3.6, 0.07, M.ledCool, ROOM.xDeepMax - 0.14, 2.2, z);
    });

    /* ── 바닥 둘레 리세스 코브 LED + 베이스보드 AO 그림자 ── */
    addBox(21.6, 0.028, 0.04, M.ledCool, 1.7, 0.085, ROOM.zMin + 0.16);
    addBox(21.6, 0.028, 0.04, M.ledCool, 1.7, 0.085, ROOM.zMax - 0.16);
    addBox(0.04, 0.028, 12.2, M.ledCool, ROOM.xMin + 0.16, 0.085, 0.25);
    addBox(0.04, 0.028, 12.2, M.ledCool, ROOM.xDeepMax - 0.16, 0.085, 0.25);

    var GT = makeGlowTextures();
    var aoTex = new THREE.CanvasTexture(GT.aoStrip); aoTex.magFilter = THREE.LinearFilter;
    var aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, toneMapped: false, color: 0x000000 });
    function aoStrip(x, z, len, dep, rotZ) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), aoMat);
      // rotZ 방향: 로컬 +y(어두운 쪽) → 북벽:-z(0) · 남벽:+z(π) · 서벽:-x(π/2) · 동벽:+x(-π/2)
      m.rotation.x = -Math.PI / 2; m.rotation.z = rotZ || 0;
      m.scale.set(len, dep, 1); m.position.set(x, 0.006, z); m.renderOrder = 1; scene.add(m);
    }
    // 북벽·남벽·서벽·먼벽
    aoStrip(1.75, ROOM.zMin + 0.30, 21.5, 0.60, 0);
    aoStrip(1.75, ROOM.zMax - 0.30, 21.5, 0.60, Math.PI);
    aoStrip(ROOM.xMin + 0.30, 0.25, 12.5, 0.60, Math.PI / 2);
    aoStrip(ROOM.xDeepMax - 0.30, 0.25, 12.5, 0.60, -Math.PI / 2);
    // 파티션 양쪽 (도어 개구부 제외)
    [[-6.0, -1.30], [1.30, 6.5]].forEach(function (seg) {
      var zc = (seg[0] + seg[1]) / 2, zl = Math.abs(seg[1] - seg[0]);
      aoStrip(3.54, zc, zl, 0.56, -Math.PI / 2);
      aoStrip(4.46, zc, zl, 0.56, Math.PI / 2);
    });

    // 콘솔 플린스 접지 그림자 + 코어 앰버 바운스 + 지구 쿨 바운스 (바닥 반사감)
    function floorDecal(canvas, size, x, z, additive, opacity) {
      var t = new THREE.CanvasTexture(canvas); t.magFilter = THREE.LinearFilter;
      var mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, opacity: opacity || 1, color: 0xffffff });
      if (additive) mat.blending = THREE.AdditiveBlending;
      var m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.0075, z); m.renderOrder = 2; scene.add(m); return m;
    }
    var contactTex = new THREE.CanvasTexture(GT.contact); contactTex.magFilter = THREE.LinearFilter;
    var contactMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, toneMapped: false, color: 0x000000 });
    var contact = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), contactMat);
    contact.rotation.x = -Math.PI / 2; contact.position.set(TABLE.x, 0.007, TABLE.z); contact.renderOrder = 1; scene.add(contact);
    floorDecal(GT.warm, 12.2, TABLE.x, TABLE.z, true, 1.0);
    floorDecal(GT.cool, 13.5, -5.2, 0.8, true, 0.42);

    // 바닥 구역 링 — 메인 콘솔 주변 + 옆방
    function floorRing(x, z, radius, color, opacity, tube) {
      var m = new THREE.MeshBasicMaterial({ color: color, toneMapped: false, transparent: true, opacity: opacity });
      var ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube || 0.018, 6, 128), m);
      ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.012, z); scene.add(ring); return ring;
    }
    floorRing(TABLE.x, TABLE.z, 2.62, 0xf3f8ff, 0.95, 0.016);
    floorRing(TABLE.x, TABLE.z, 2.9, 0xa9d8ff, 0.35, 0.009);
    floorRing(TABLE.x, TABLE.z, 3.34, 0xffc46b, 0.30, 0.008);   // 코어 앰버 반사가 번지는 골든 링
    floorRing(8.6, 0, 2.75, 0xfff1d4, 0.9, 0.016);
    floorRing(8.6, 0, 3.05, 0xffd98a, 0.35, 0.009);
  }

  /* ══════════════════════════════════════════════════════════════════════
     5.5 우주선 조종실 함교 (북쪽 베이) — 곡면 다크 티타늄 파일럿 콘솔 + 헬름 시트 2 + 딥스페이스 통유리
     ══════════════════════════════════════════════════════════════════════ */
  function canvasTexMip(c) {
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
    return t;
  }
  /* 고DPI 계기 디스플레이 페인터 — 궤도 궤적 · 지구 자세 지평선 · 항성 지도 레이더 · 추진/전력 게이지 */
  function helmDisplayCanvas(kind, seed) {
    var W = 640, H = 248, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), i, rnd = mkRng(seed || 1);
    var AMB = '#ffc46b', GOLD = '#ffd98a', CYAN = '#7fd8ff', ICE = '#a9d8ff', GRN = '#7fe3a8';
    // 유리 바탕
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(6,20,36,.96)'); bg.addColorStop(0.55, 'rgba(3,11,21,.96)'); bg.addColorStop(1, 'rgba(2,7,13,.97)');
    g.fillStyle = bg; roundRect(g, 1, 1, W - 2, H - 2, 16); g.fill();
    g.strokeStyle = 'rgba(127,216,255,.30)'; g.lineWidth = 1.5; roundRect(g, 1.5, 1.5, W - 3, H - 3, 16); g.stroke();
    g.fillStyle = 'rgba(140,200,255,.035)'; for (var sy = 2; sy < H; sy += 4) g.fillRect(2, sy, W - 4, 1);
    // 코너 마커
    g.strokeStyle = 'rgba(255,217,138,.55)'; g.lineWidth = 2;
    [[10, 10, 1, 1], [W - 10, 10, -1, 1], [10, H - 10, 1, -1], [W - 10, H - 10, -1, -1]].forEach(function (p) {
      g.beginPath(); g.moveTo(p[0], p[1] + 12 * p[3]); g.lineTo(p[0], p[1]); g.lineTo(p[0] + 12 * p[2], p[1]); g.stroke();
    });
    function head(t1, t2) {
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillStyle = GOLD; g.font = pxFont(21, 900, true); g.fillText(t1, 22, 34);
      if (t2) { g.fillStyle = 'rgba(169,216,255,.85)'; g.font = pxFont(13, 800, true); g.fillText(t2, 22, 54); }
    }
    function meter2(label, frac, color, x, y, w) {
      g.textBaseline = 'alphabetic'; g.font = pxFont(11.5, 800, true);
      g.textAlign = 'left'; g.fillStyle = 'rgba(190,215,240,.88)'; g.fillText(label, x, y - 6);
      g.textAlign = 'right'; g.fillStyle = 'rgba(255,240,215,.92)'; g.fillText(Math.round(frac * 100) + '', x + w, y - 6);
      g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x, y, w, 7);
      g.fillStyle = color; g.fillRect(x, y, w * clamp(frac, 0, 1), 7);
      g.textAlign = 'left';
    }
    if (kind === 'orbit') {
      head('ORBITAL TRAJECTORY', 'LEO 412 km · Δv 3.24 km/s · INC 51.6°');
      var px = 120, py = 150;
      var pg = g.createRadialGradient(px - 15, py - 17, 3, px, py, 44);
      pg.addColorStop(0, '#b8e0ff'); pg.addColorStop(0.42, '#2c6cb8'); pg.addColorStop(1, '#06182c');
      g.fillStyle = pg; g.beginPath(); g.arc(px, py, 40, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(127,216,255,.85)'; g.lineWidth = 1.8; g.beginPath(); g.arc(px, py, 40, 0, TAU); g.stroke();
      g.save(); g.translate(px, py); g.rotate(-0.30);
      g.setLineDash([6, 6]); g.strokeStyle = 'rgba(127,216,255,.55)'; g.lineWidth = 1.4;
      g.beginPath(); g.ellipse(0, 0, 236, 86, 0, 0, TAU); g.stroke(); g.setLineDash([]);
      g.strokeStyle = 'rgba(255,196,107,.95)'; g.lineWidth = 2.8; g.beginPath(); g.ellipse(0, 0, 164, 60, 0, 0.30, 2.55); g.stroke();
      g.strokeStyle = 'rgba(255,217,138,.55)'; g.lineWidth = 1.4; g.beginPath(); g.ellipse(0, 0, 112, 41, 0, 2.8, 4.4); g.stroke();
      var ha = 1.02, hx = Math.cos(ha) * 164, hy = Math.sin(ha) * 60;
      g.fillStyle = GOLD; g.save(); g.translate(hx, hy); g.rotate(ha + 1.57); g.fillRect(-3.4, -3.4, 6.8, 6.8); g.restore();
      g.strokeStyle = 'rgba(255,196,107,.55)'; g.lineWidth = 1.3; g.beginPath(); g.arc(hx, hy, 13, 0, TAU); g.stroke();
      var hb = Math.cos(ha) * 112, kb = Math.sin(ha) * 41;
      g.fillStyle = 'rgba(127,216,255,.9)'; g.beginPath(); g.arc(hb, kb, 4.2, 0, TAU); g.fill();
      g.restore();
      // 수직 기준선 + 거리 표시
      g.strokeStyle = 'rgba(169,216,255,.28)'; g.lineWidth = 1; g.setLineDash([3, 5]);
      g.beginPath(); g.moveTo(360, 70); g.lineTo(360, H - 18); g.stroke(); g.setLineDash([]);
      meter2('THRUST', 0.72, AMB, 384, 110, 226);
      meter2('PROPELLANT', 0.58, CYAN, 384, 160, 226);
      meter2('APOAPSIS', 0.83, GOLD, 384, 210, 226);
      g.fillStyle = 'rgba(127,227,168,.9)'; g.font = pxFont(11.5, 800, true); g.fillText('NOMINAL · AUTO', 384, 70);
    } else if (kind === 'attitude') {
      head('EARTH ATTITUDE', 'HORIZON LOCK · PITCH +02.4° · ROLL 000°');
      var R = 320, cx = 320, cy = H + R - 68;   // 지평선 호: 캔버스 아래 68px 지점이 꼭대기
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.clip();
      var eg = g.createLinearGradient(0, H - 70, 0, H);
      eg.addColorStop(0, 'rgba(36,96,170,.95)'); eg.addColorStop(0.35, 'rgba(14,46,90,.95)'); eg.addColorStop(1, 'rgba(4,16,32,.98)');
      g.fillStyle = eg; g.fillRect(0, 0, W, H);
      // 대륙 같은 밝은 결
      g.fillStyle = 'rgba(120,170,120,.20)';
      for (i = 0; i < 26; i++) { g.beginPath(); g.ellipse(40 + rnd() * (W - 80), H - 6 - rnd() * 46, 8 + rnd() * 22, 3 + rnd() * 5, rnd() * 3, 0, TAU); g.fill(); }
      g.restore();
      g.strokeStyle = 'rgba(150,220,255,.95)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(80,160,255,.35)'; g.lineWidth = 10; g.beginPath(); g.arc(cx, cy, R + 6, 0, TAU); g.stroke();
      // 피치 래더
      var hy0 = H - 68;
      g.lineWidth = 1.6;
      for (var p = -2; p <= 3; p++) {
        var yy = hy0 - p * 26;
        if (yy < 66 || yy > H - 8) continue;
        g.strokeStyle = p === 0 ? 'rgba(255,217,138,.95)' : 'rgba(169,216,255,.60)';
        g.lineWidth = p === 0 ? 2.2 : 1.4;
        g.beginPath(); g.moveTo(238, yy); g.lineTo(290, yy); g.moveTo(350, yy); g.lineTo(402, yy); g.stroke();
        g.fillStyle = 'rgba(255,240,215,.9)'; g.font = pxFont(11, 800, true); g.textAlign = 'center';
        if (p !== 0) g.fillText((p * 10 >= 0 ? '+' : '') + p * 10, 306, yy - 5);
      }
      // 중앙 고정 자세 마커
      g.strokeStyle = GOLD; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(320, hy0 - 16); g.lineTo(334, hy0); g.lineTo(320, hy0 + 16); g.lineTo(306, hy0); g.closePath(); g.stroke();
      g.beginPath(); g.moveTo(320, hy0 - 24); g.lineTo(320, hy0 - 17); g.moveTo(320, hy0 + 17); g.lineTo(320, hy0 + 24); g.stroke();
      // 롤 게이지 (상단 호)
      g.strokeStyle = 'rgba(169,216,255,.55)'; g.lineWidth = 1.6; g.beginPath(); g.arc(320, 96, 60, -2.5, -0.64); g.stroke();
      for (i = -3; i <= 3; i++) {
        var ra = -1.571 + i * 0.28;
        g.beginPath(); g.moveTo(320 + Math.cos(ra) * 54, 96 + Math.sin(ra) * 54); g.lineTo(320 + Math.cos(ra) * 66, 96 + Math.sin(ra) * 66); g.stroke();
      }
      g.fillStyle = GOLD; g.beginPath(); g.moveTo(320, 96 - 46); g.lineTo(314, 96 - 58); g.lineTo(326, 96 - 58); g.closePath(); g.fill();
      // 좌우 읽기
      g.textAlign = 'left'; g.font = pxFont(12, 800, true); g.fillStyle = 'rgba(127,227,168,.9)'; g.fillText('SUN · TRACKING', 22, 78);
      g.fillStyle = 'rgba(255,240,215,.92)'; g.font = pxFont(26, 900, true); g.fillText('+02.4°', 22, H - 22);
      g.textAlign = 'right'; g.fillStyle = 'rgba(169,216,255,.8)'; g.font = pxFont(11.5, 800, true); g.fillText('PITCH · ROLL 000°', W - 22, H - 22);
    } else if (kind === 'radar') {
      head('STAR-MAP RADAR', 'SECTOR 7G · 6 CONTACTS · RANGE 4.2 AU');
      var rx = 168, ry = 140, R2 = 88;
      g.strokeStyle = 'rgba(127,216,255,.5)'; g.lineWidth = 1.4;
      [1, 0.72, 0.44, 0.2].forEach(function (k) { g.beginPath(); g.arc(rx, ry, R2 * k, 0, TAU); g.stroke(); });
      g.beginPath(); g.moveTo(rx - R2 - 8, ry); g.lineTo(rx + R2 + 8, ry); g.moveTo(rx, ry - R2 - 8); g.lineTo(rx, ry + R2 + 8); g.stroke();
      // 스위프 웨지 (부채꼴 그라디언트 대신 얇은 부채 조각)
      var sw = 0.7 + rnd() * 0.8;
      for (i = 0; i < 22; i++) {
        var a0 = sw - i * 0.045, a1 = a0 - 0.05, al = (1 - i / 22) * 0.22;
        g.fillStyle = 'rgba(127,216,255,' + al.toFixed(3) + ')';
        g.beginPath(); g.moveTo(rx, ry); g.arc(rx, ry, R2, a1, a0); g.closePath(); g.fill();
      }
      // 별
      for (i = 0; i < 70; i++) {
        var sa = rnd() * TAU, sr = Math.sqrt(rnd()) * R2;
        g.fillStyle = i % 7 === 0 ? 'rgba(255,217,138,.85)' : 'rgba(210,230,255,.55)';
        g.beginPath(); g.arc(rx + Math.cos(sa) * sr, ry + Math.sin(sa) * sr, 0.8 + rnd() * 1.3, 0, TAU); g.fill();
      }
      // 목표 블립
      [[0.62, 0.44, 'TXN'], [1.9, 0.72, 'NVDA'], [3.4, 0.30, 'QQQ']].forEach(function (t) {
        var bx2 = rx + Math.cos(t[0]) * R2 * t[1], by2 = ry + Math.sin(t[0]) * R2 * t[1];
        g.fillStyle = AMB; g.beginPath(); g.arc(bx2, by2, 3.6, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,196,107,.7)'; g.lineWidth = 1.2; g.beginPath(); g.arc(bx2, by2, 8.5, 0, TAU); g.stroke();
        g.fillStyle = 'rgba(255,230,180,.95)'; g.font = pxFont(11, 800, true); g.textAlign = 'left'; g.fillText(t[2], bx2 + 11, by2 + 4);
      });
      meter2('SIGNAL LOCK', 0.91, GRN, 360, 102, 250);
      meter2('ORBIT SYNC', 0.77, CYAN, 360, 152, 250);
      meter2('RANGE 4.2 AU', 0.54, AMB, 360, 202, 250);
    } else {
      head('THRUSTER · POWER', 'ION DRIVE · REACTOR 91% · BUS NOMINAL');
      var bars = [['MAIN THRUST', 0.78, AMB], ['RCS JETS', 0.42, CYAN], ['REACTOR', 0.91, GOLD], ['O₂ SCRUB', 0.64, GRN], ['SHIELD', 0.55, ICE]];
      for (i = 0; i < bars.length; i++) {
        var bx3 = 34 + i * 64, bh = 132;
        g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(bx3, 86, 26, bh);
        var fh = bh * bars[i][1];
        var lg = g.createLinearGradient(0, 86 + bh, 0, 86);
        lg.addColorStop(0, bars[i][2] + '66'); lg.addColorStop(1, bars[i][2]);
        g.fillStyle = lg; g.fillRect(bx3, 86 + bh - fh, 26, fh);
        g.fillStyle = 'rgba(190,215,240,.85)'; g.font = pxFont(10.5, 800, true); g.textAlign = 'center'; g.fillText(bars[i][0], bx3 + 13, 78);
        g.fillStyle = 'rgba(255,240,215,.92)'; g.fillText(Math.round(bars[i][1] * 100) + '', bx3 + 13, 234);
      }
      // 추진 파형
      g.strokeStyle = 'rgba(255,196,107,.9)'; g.lineWidth = 2; g.beginPath();
      for (i = 0; i <= 130; i++) { var px2 = 368 + i * 2, py2 = 196 - 32 * (0.5 + 0.5 * Math.sin(i * 0.16 + seed)) * (0.55 + 0.45 * Math.sin(i * 0.031 + seed * 0.7)); i ? g.lineTo(px2, py2) : g.moveTo(px2, py2); }
      g.stroke();
      g.strokeStyle = 'rgba(169,216,255,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(368, 196); g.lineTo(628, 196); g.stroke();
      g.fillStyle = 'rgba(127,216,255,.8)'; g.font = pxFont(11, 800, true); g.textAlign = 'left'; g.fillText('THRUST TELEMETRY · 60 s', 368, 108);
    }
    return c;
  }
  function makeHelmDisplay(kind, seed, w, h) {
    var cv = helmDisplayCanvas(kind, seed);
    var mat = new THREE.MeshBasicMaterial({ map: canvasTexMip(cv), transparent: true, toneMapped: false, depthWrite: false });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.renderOrder = 4;
    return m;
  }
  /* 곡면 브리지 콘솔 모듈 — (x1,z1)→(x2,z2) 선분을 따라 놓이는 다크 티타늄 파일럿 데스크 + 경사 계기판 */
  function helmConsole(M, x1, z1, x2, z2, kinds) {
    var dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz);
    var g = new THREE.Group(); g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); g.rotation.y = Math.atan2(-dz, dx); scene.add(g);
    // 본체 · 상판 · 트림
    addBox(L, 0.84, 0.56, M.consoleBody, 0, 0.50, 0.00, g, { cast: true });
    addBox(L + 0.03, 0.05, 0.66, M.frameH, 0, 0.945, 0.00, g);
    addBox(L + 0.03, 0.048, 0.05, M.frameH, 0, 0.923, 0.345, g);
    addBox(L - 0.06, 0.012, 0.016, M.ledWarm, 0, 0.968, -0.318, g);   // 상판 뒤 모서리 골든 트림
    // 상판 터치 스트립 · 하단 토우킥 · 앰버 라인
    addBox(L - 0.34, 0.012, 0.11, M.darkMatte, 0, 0.974, 0.16, g);
    addBox(L - 0.10, 0.10, 0.30, M.darkMatte, 0, 0.07, -0.10, g);
    addBox(L - 0.40, 0.018, 0.02, M.ledWarm, 0, 0.132, 0.175, g);
    // 경사 계기판 (오퍼레이터 쪽으로 기울임)
    var fas = new THREE.Group(); fas.position.set(0, 1.150, -0.235); fas.rotation.x = -0.42; g.add(fas);
    addBox(L - 0.04, 0.46, 0.05, M.frameH, 0, 0, 0, fas);
    addBox(L - 0.02, 0.035, 0.075, M.frameH, 0, 0.235, 0.012, fas);
    addBox(L - 0.02, 0.030, 0.075, M.frameH, 0, -0.235, 0.012, fas);
    var n = kinds.length, gap = 0.07, dw = (L - 0.22 - (n - 1) * gap) / n, dh = dw * 248 / 640;
    for (var i = 0; i < n; i++) {
      var d = makeHelmDisplay(kinds[i], 3 + i * 5 + Math.round(L * 7), dw, Math.min(dh, 0.47));
      d.position.set((i - (n - 1) / 2) * (dw + gap), 0, 0.030); fas.add(d);
    }
    // 계기판 하단 앰버 앰비언트 라인 + 상태 LED 3점
    addBox(L - 0.16, 0.016, 0.02, M.ledWarm, 0, -0.262, 0.02, fas);
    for (var k = 0; k < 3; k++) {
      var lc = k === 0 ? 0xffb24a : (k === 1 ? 0x63e2ff : 0x74ffc0);
      var lm = new THREE.MeshBasicMaterial({ color: lc, transparent: true, opacity: 0.85, toneMapped: false });
      addBox(0.03, 0.03, 0.008, lm, -L / 2 + 0.15 + k * 0.075, 0.72, 0.284, g);
      ledBlinkers.push({ mat: lm, base: 0.85, sp: 0.8 + k * 0.55, phi: 0, ph: k * 2.1 + L });
    }
    return g;
  }
  /* 헬름 시트 — 스트림라인 다크 인체공학 파일럿 체어 (창/콘솔을 바라보는 방향 = -z) */
  function helmChair(M, x, z, yaw) {
    var g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw || 0; scene.add(g);
    var base = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.34, 0.045, 24), M.seatShell); base.position.y = 0.022; g.add(base);
    var col = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.36, 16), M.seatShell); col.position.y = 0.22; g.add(col);
    var foot = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.016, 8, 32), M.seatShell); foot.rotation.x = Math.PI / 2; foot.position.y = 0.19; g.add(foot);
    // 시트 팬
    addBox(0.56, 0.10, 0.52, M.seatPad, 0, 0.50, 0.03, g, { cast: true });
    addBox(0.56, 0.055, 0.12, M.seatPad, 0, 0.468, -0.255, g);
    addBox(0.58, 0.04, 0.54, M.seatShell, 0, 0.44, 0.03, g);
    // 등받이 + 헤드레스트 (뒤로 살짝 젖힘) — 슬림 스트림라인 원피스 셸
    var bk = new THREE.Group(); bk.position.set(0, 0.50, 0.26); bk.rotation.x = 0.20; g.add(bk);
    addBox(0.46, 0.82, 0.10, M.seatPad, 0, 0.40, 0, bk, { cast: true });
    addBox(0.43, 0.90, 0.032, M.seatShell, 0, 0.44, 0.056, bk);
    addBox(0.475, 0.12, 0.062, M.seatShell, 0, 0.80, 0.026, bk);
    addBox(0.075, 0.40, 0.10, M.seatPad, -0.225, 0.36, 0.015, bk);
    addBox(0.075, 0.40, 0.10, M.seatPad, 0.225, 0.36, 0.015, bk);
    addBox(0.13, 0.10, 0.10, M.seatShell, 0, 0.74, 0.03, bk);
    addBox(0.27, 0.17, 0.085, M.seatPad, 0, 0.845, 0.01, bk);
    addBox(0.29, 0.19, 0.030, M.seatPad, 0, 0.845, 0.055, bk);
    // 암레스트
    [-1, 1].forEach(function (s) {
      addBox(0.06, 0.035, 0.34, M.seatPad, s * 0.31, 0.685, 0.06, g);
      addBox(0.045, 0.17, 0.05, M.seatShell, s * 0.30, 0.60, 0.19, g);
    });
    return g;
  }
  function buildCockpit(M) {
    // 베이 개구부 x ∈ [-5.85, 3.65] · 유리면 z = -6.90 (1m 리세스)
    var BX0 = -5.85, BX1 = 3.65;
    addBox(0.30, ROOM.h, 1.42, M.bulk, BX0, ROOM.h / 2, ROOM.zMin - 0.62);
    addBox(0.30, ROOM.h, 1.42, M.bulk, BX1, ROOM.h / 2, ROOM.zMin - 0.62);
    addBox(0.10, 4.30, 0.14, M.frameV, BX0 + 0.20, 2.2, ROOM.zMin - 0.02);
    addBox(0.10, 4.30, 0.14, M.frameV, BX1 - 0.20, 2.2, ROOM.zMin - 0.02);
    // 함교 전면 딥스페이스 통유리 (바닥~천장)
    addPanoZ(M, -6.90, -5.70, 3.50, 0.16, 4.06, [-3.17, 0.97], M.panoGlass, 1);
    // 유리 뒤 딥스페이스 별밭 배경
    var stTex = new THREE.TextureLoader().load('./assets/starfield_north.jpg');
    stTex.encoding = THREE.sRGBEncoding; stTex.anisotropy = 4;
    var stg = new THREE.Mesh(new THREE.PlaneGeometry(9.8, 4.29), new THREE.MeshBasicMaterial({ map: stTex, toneMapped: false, color: new THREE.Color(2.1, 2.1, 2.1) }));
    stg.position.set(-1.1, 2.16, -7.62); scene.add(stg);
    // 함교 데크 (살짝 올라온 브리지 스텝 + 앞모서리 앰버 스트립)
    addBox(9.30, 0.07, 1.02, M.structureDark, -1.1, 0.035, -6.48);
    addBox(9.30, 0.035, 0.06, M.frameH, -1.1, 0.058, -5.985);
    addBox(8.90, 0.018, 0.025, M.ledWarm, -1.1, 0.079, -6.00);
    // 곡면 브리지 콘솔 — 중앙 모듈 + 좌우 앵글 윙
    helmConsole(M, -2.35, -5.82, 0.15, -5.82, ['orbit', 'radar']);
    helmConsole(M, -4.72, -6.50, -2.35, -5.82, ['attitude', 'power']);
    helmConsole(M, 0.15, -5.82, 2.52, -6.50, ['power', 'attitude']);
    // 헬름 시트 2개 (콘솔/창을 바라보며 앉음)
    helmChair(M, -1.82, -4.86, 0);
    helmChair(M, -0.38, -4.86, 0);
    // 충돌 — 함교 콘솔·시트 구역
    SOLIDS.push({ x1: -5.10, x2: 2.90, z1: -6.95, z2: -4.42 });
  }

  /* ── 중앙 원형 콘솔 테이블 + 자비스 신경망 코어 ── */
  function buildConsole(M) {
    var g = new THREE.Group(); g.position.set(TABLE.x, 0, TABLE.z); scene.add(g);
    // 바닥 원형 플린스
    var plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.56, 0.1, 64), M.hullShade); plinth.position.y = 0.05; plinth.receiveShadow = true; g.add(plinth);
    // 본체 드럼
    var drum = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.18, 0.86, 64), M.hull); drum.position.y = 0.52; drum.castShadow = true; g.add(drum);
    var drumRing = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.05, 64), M.titanium); drumRing.position.y = 0.12; g.add(drumRing);
    // 발광 링 2겹
    var glow1 = new THREE.Mesh(new THREE.TorusGeometry(1.19, 0.028, 8, 96), new THREE.MeshBasicMaterial({ color: 0xdff2ff, toneMapped: false }));
    glow1.rotation.x = Math.PI / 2; glow1.position.y = 0.2; g.add(glow1);
    var glow2 = new THREE.Mesh(new THREE.TorusGeometry(1.09, 0.022, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffe2ad, toneMapped: false }));
    glow2.rotation.x = Math.PI / 2; glow2.position.y = 0.94; g.add(glow2);
    // 티타늄 림 + 상판
    var rim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.045, 10, 96), M.titanium); rim.rotation.x = Math.PI / 2; rim.position.y = 1.0; g.add(rim);
    var top = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.07, 64), M.dark); top.position.y = 0.985; g.add(top);
    // 상판 홀로그램 HUD 텍스처 (원형 계기)
    var c = document.createElement('canvas'); c.width = 1024; c.height = 1024; var x = c.getContext('2d');
    var rg = x.createRadialGradient(512, 512, 20, 512, 512, 512);
    rg.addColorStop(0, 'rgba(70,140,220,.65)'); rg.addColorStop(0.32, 'rgba(14,34,62,.9)'); rg.addColorStop(1, 'rgba(6,12,22,.97)');
    x.fillStyle = rg; x.fillRect(0, 0, 1024, 1024);
    x.strokeStyle = 'rgba(169,216,255,.5)'; x.lineWidth = 2;
    [140, 220, 300, 380, 440, 480].forEach(function (r, i) {
      x.beginPath(); x.arc(512, 512, r, 0, TAU); x.stroke();
      x.strokeStyle = i % 2 ? 'rgba(255,217,138,.45)' : 'rgba(169,216,255,.38)';
    });
    for (var a = 0; a < 72; a++) {
      var an = a / 72 * TAU, l1 = a % 6 === 0 ? 44 : 22;
      x.beginPath(); x.moveTo(512 + Math.cos(an) * 478, 512 + Math.sin(an) * 478);
      x.lineTo(512 + Math.cos(an) * (478 - l1), 512 + Math.sin(478 * 0 + an) * (478 - l1)); x.stroke();
    }
    x.strokeStyle = 'rgba(255,217,138,.85)'; x.lineWidth = 5; x.beginPath(); x.arc(512, 512, 350, -1.1, 0.6); x.stroke();
    x.strokeStyle = 'rgba(143,208,255,.85)'; x.beginPath(); x.arc(512, 512, 410, 0.9, 2.4); x.stroke();
    x.beginPath(); x.arc(512, 512, 410, 3.0, 4.4); x.stroke();
    x.fillStyle = 'rgba(255,240,210,.9)'; x.beginPath(); x.arc(512, 512, 26, 0, TAU); x.fill();
    var topTex = canvasTex(c);
    var hudTop = new THREE.Mesh(new THREE.CircleGeometry(1.52, 64), new THREE.MeshBasicMaterial({ map: topTex, transparent: true, opacity: 0.96, toneMapped: false }));
    hudTop.rotation.x = -Math.PI / 2; hudTop.position.y = 1.024; g.add(hudTop);
    // 바닥 소프트 글로우 디스크
    var glowDisc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false }));
    glowDisc.rotation.x = -Math.PI / 2; glowDisc.position.y = 1.03; g.add(glowDisc);

    /* ── J.A.R.V.I.S. 체적 홀로그램 에너지 코어 ── */
    core = { group: new THREE.Group() }; core.group.position.set(TABLE.x, 2.14, TABLE.z); scene.add(core.group);
    var G = core.group;

    // 1) 백열 앰버-화이트 내핵 (다층 소프트 글로우 — 빈 와이어볼이 아니다) — 
    core.innerMat = new THREE.MeshBasicMaterial({ color: 0xfffaea, transparent: true, opacity: 0.98, depthWrite: false, toneMapped: false });
    var inner = new THREE.Mesh(new THREE.SphereGeometry(0.148, 24, 16), core.innerMat); G.add(inner); core.inner = inner;
    var innerGlow = new THREE.Mesh(new THREE.SphereGeometry(0.255, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd37e, transparent: true, opacity: 0.54, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); G.add(innerGlow);
    function coreSprite(color, size, opacity) {
      var sm = new THREE.SpriteMaterial({ map: DOT_TEX, color: color, transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      var s = new THREE.Sprite(sm); s.scale.set(size, size, 1); G.add(s); return { sprite: s, mat: sm, base: opacity };
    }
    core.halo1 = coreSprite(0xffc060, 1.16, 0.86);   // 내부 앰버 코어 글로우
    core.halo2 = coreSprite(0xffd98a, 2.05, 0.48);   // 중간 헤일로
    core.halo3 = coreSprite(0xffa347, 3.45, 0.21);   // 넓은 웜 블룸
    // 반투명 플라즈마 외피 (중심이 가장 밝고 가장자리로 부드럽게 사그라드는 소프트 셸)
    var shellMat = new THREE.ShaderMaterial({
      uniforms: { colA: { value: new THREE.Color(0xffb347) }, colB: { value: new THREE.Color(0xfff3cf) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 colA; uniform vec3 colB; varying vec3 vN; varying vec3 vV; void main(){ float ndv = max(dot(normalize(vN), normalize(vV)), 0.0); float coreI = pow(ndv, 1.7); float rim = pow(1.0 - ndv, 2.6); vec3 c = mix(colA, colB, coreI); float a = coreI * 0.46 + rim * 0.30; gl_FragColor = vec4(c * a, 1.0); }',
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.FrontSide
    });
    var plasma = new THREE.Mesh(new THREE.SphereGeometry(0.30, 32, 24), shellMat); G.add(plasma); core.plasma = plasma;

    // 2) 지오데식 신경 격자 (선 + 노드) — 코어 반짝임 강화
    core.lineMat = new THREE.LineBasicMaterial({ color: 0xf0a93a, transparent: true, opacity: 0.82, depthWrite: false, toneMapped: false });
    var geo = new THREE.IcosahedronGeometry(0.62, 2);
    core.lattice = new THREE.LineSegments(new THREE.EdgesGeometry(geo), core.lineMat); G.add(core.lattice);
    var geo2 = new THREE.IcosahedronGeometry(0.72, 1);
    core.lineMat2 = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
    core.lattice2 = new THREE.LineSegments(new THREE.EdgesGeometry(geo2), core.lineMat2); G.add(core.lattice2);
    core.pointMat = new THREE.PointsMaterial({ color: 0xfff6d8, size: 0.072, map: DOT_TEX, transparent: true, opacity: 1, depthWrite: false, sizeAttenuation: true, blending: THREE.AdditiveBlending, toneMapped: false });
    core.points = new THREE.Points(geo, core.pointMat); G.add(core.points);

    // 3) 촘촘한 궤도 신경 데이터 노드 + 희미하게 떠도는 골든 파티클
    var nodeGeo = new THREE.BufferGeometry(); var NN = 260; var npos = new Float32Array(NN * 3);
    var nsd = 4711; function nrnd() { nsd = (nsd * 16807) % 2147483647; return nsd / 2147483647; }
    for (var ni = 0; ni < NN; ni++) {
      var nth = nrnd() * TAU, nph = Math.acos(2 * nrnd() - 1), nR = 0.34 + nrnd() * 0.66;
      npos[ni * 3] = nR * Math.sin(nph) * Math.cos(nth); npos[ni * 3 + 1] = nR * Math.cos(nph) * 0.86; npos[ni * 3 + 2] = nR * Math.sin(nph) * Math.sin(nth);
    }
    nodeGeo.setAttribute('position', new THREE.BufferAttribute(npos, 3));
    core.nodeMat = new THREE.PointsMaterial({ color: 0xffd88f, size: 0.074, map: DOT_TEX, transparent: true, opacity: 0.86, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
    core.nodes = new THREE.Points(nodeGeo, core.nodeMat); core.nodes.rotation.x = 0.5; G.add(core.nodes);
    var dustGeo = new THREE.BufferGeometry(); var ND = 150; var dpos = new Float32Array(ND * 3);
    for (var di = 0; di < ND; di++) {
      var dth = nrnd() * TAU, dR = 0.55 + nrnd() * 1.0;
      dpos[di * 3] = Math.cos(dth) * dR; dpos[di * 3 + 1] = (nrnd() - 0.5) * 1.7; dpos[di * 3 + 2] = Math.sin(dth) * dR;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    core.dustMat = new THREE.PointsMaterial({ color: 0xffc46b, size: 0.048, map: DOT_TEX, transparent: true, opacity: 0.82, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
    core.dust = new THREE.Points(dustGeo, core.dustMat); G.add(core.dust);

    // 4) 층층이 반대로 회전하는 분절 아크 링 + 원거리 텔레메트리 눈금
    core.rings = [];
    core.ringMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 1.0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    core.ringMat2 = new THREE.MeshBasicMaterial({ color: 0xffdc94, transparent: true, opacity: 1.0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    function arcRing(radius, tube, mat, arcs, tilt, sx, sy, sz) {
      var grp = new THREE.Group(); grp.rotation.set(tilt[0], tilt[1], tilt[2]);
      for (var k = 0; k < arcs.length; k++) {
        var arc = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 48, arcs[k][1]), mat);
        arc.rotation.z = arcs[k][0]; grp.add(arc);
      }
      G.add(grp); core.rings.push({ m: grp, sx: sx, sy: sy, sz: sz }); return grp;
    }
    arcRing(0.86, 0.010, core.ringMat, [[0, 1.9], [2.45, 1.25], [4.3, 1.45]], [1.15, 0.2, 0.3], 0.22, 0.10, 0.16);
    arcRing(0.98, 0.008, core.ringMat2, [[0.3, 1.25], [2.2, 0.85], [3.6, 1.55], [5.55, 0.7]], [0.55, 1.2, -0.4], -0.16, 0.22, 0.12);
    arcRing(0.76, 0.008, core.ringMat, [[0.8, 1.1], [2.6, 1.3], [4.7, 0.95], [6.05, 0.5]], [2.0, -0.5, 1.0], 0.12, -0.2, -0.22);
    // 굵은 외곽 아크 (무게감)
    arcRing(1.16, 0.016, core.ringMat2, [[0.6, 1.15], [3.5, 0.9]], [1.45, -0.35, 0.55], -0.08, 0.06, 0.05);
    // 텔레메트리 눈금 (원형 점선 링)
    var tickGrp = new THREE.Group(); tickGrp.rotation.set(0.35, 0.1, 0.55);
    var tickMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    for (var tk = 0; tk < 48; tk++) {
      var ta = tk / 48 * TAU, tr = 1.06;
      var tick = new THREE.Mesh(new THREE.BoxGeometry(0.012, tk % 6 === 0 ? 0.075 : 0.036, 0.008), tickMat);
      tick.position.set(Math.cos(ta) * tr, Math.sin(ta) * tr, 0); tick.rotation.z = ta + Math.PI / 2; tickGrp.add(tick);
    }
    G.add(tickGrp); core.rings.push({ m: tickGrp, sx: 0.03, sy: 0.0, sz: 0.05 });

    // 5) 하단 홀로그램 이미터 + 체적 프로젝션 콘 (바닥에서 떠오르는 빛기둥)
    function coneGradTex() {
      // 가로 가장자리 페더 + 세로 그라디언트: 이미터(아래)가 밝고 위로 갈수록 부드럽게 소멸
      var cc = document.createElement('canvas'); cc.width = 64; cc.height = 128; var cg = cc.getContext('2d');
      var lg2 = cg.createLinearGradient(0, 0, 0, 128); // flipY=false: canvas 상단=원통 상단(투명), 하단=이미터(밝음)
      lg2.addColorStop(0, 'rgba(255,210,140,0)'); lg2.addColorStop(0.55, 'rgba(255,200,125,0.16)'); lg2.addColorStop(1, 'rgba(255,215,150,0.42)');
      cg.fillStyle = lg2; cg.fillRect(0, 0, 64, 128);
      var hg2 = cg.createLinearGradient(0, 0, 64, 0);
      hg2.addColorStop(0, 'rgba(0,0,0,0)'); hg2.addColorStop(0.28, 'rgba(0,0,0,0.65)'); hg2.addColorStop(0.5, 'rgba(0,0,0,1)'); hg2.addColorStop(0.72, 'rgba(0,0,0,0.65)'); hg2.addColorStop(1, 'rgba(0,0,0,0)');
      cg.globalCompositeOperation = 'destination-in'; cg.fillStyle = hg2; cg.fillRect(0, 0, 64, 128);
      cg.globalCompositeOperation = 'source-over';
      var ct = new THREE.CanvasTexture(cc); ct.flipY = false; return ct;
    }
    var coneTex = coneGradTex();
    var projConeMat = new THREE.MeshBasicMaterial({ map: coneTex, color: 0xffd9a0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    var projCone = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 1.02, 1.06, 56, 1, true), projConeMat);
    projCone.position.y = 1.56; g.add(projCone);
    var beamMat = new THREE.MeshBasicMaterial({ map: coneTex, color: 0xfff0d0, transparent: true, opacity: 0.40, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.12, 1.1, 24, 1, true), beamMat);
    beam.position.y = 1.57; g.add(beam);
    // 이미터 링 (상판 중앙 발광)
    var emitterMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var emitter = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 8, 64), emitterMat); emitter.rotation.x = Math.PI / 2; emitter.position.y = 1.045; g.add(emitter);
    core.emitMat = emitterMat;

    // 6) 실제 웜 앰버 포인트 라이트 — 다크 플린스·바닥·옵티머스에 코어 반사광 (강도·거리 상향 · 유일한 PointLight)
    core.light = new THREE.PointLight(0xffc46b, 2.50, 19, 2); core.light.position.set(0, -0.15, 0); G.add(core.light);

    // 6.5) 시네마틱 아나모픽 글린트 — 가장 밝은 자비스 코어 하이라이트에만, 수평 1줄 (notes §9.2 · opacity 0.10–0.16)
    core.streak = (function () {
      var sc = document.createElement('canvas'); sc.width = 256; sc.height = 48; var sg = sc.getContext('2d');
      var lg = sg.createLinearGradient(0, 0, 256, 0);
      lg.addColorStop(0, 'rgba(90,150,255,0)'); lg.addColorStop(0.20, 'rgba(110,165,255,.22)'); lg.addColorStop(0.36, 'rgba(196,214,240,.55)');
      lg.addColorStop(0.50, 'rgba(255,244,222,1)'); lg.addColorStop(0.64, 'rgba(196,214,240,.55)'); lg.addColorStop(0.80, 'rgba(110,165,255,.22)'); lg.addColorStop(1, 'rgba(90,150,255,0)');
      sg.fillStyle = lg; sg.fillRect(0, 0, 256, 48);
      var vg = sg.createLinearGradient(0, 0, 0, 48);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.42, 'rgba(0,0,0,.55)'); vg.addColorStop(0.5, 'rgba(0,0,0,1)'); vg.addColorStop(0.58, 'rgba(0,0,0,.55)'); vg.addColorStop(1, 'rgba(0,0,0,0)');
      sg.globalCompositeOperation = 'destination-in'; sg.fillStyle = vg; sg.fillRect(0, 0, 256, 48); sg.globalCompositeOperation = 'source-over';
      var sm = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(sc), color: 0xffffff, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false });
      var sp = new THREE.Sprite(sm); sp.scale.set(1.05, 0.095, 1); sp.position.set(0, 0.0, 0.0); G.add(sp);
      return { sprite: sp, mat: sm, base: 0.14 };
    })();

    // 클릭 판정용 투명 구체
    var hit = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.001, depthWrite: false }));
    hit.userData.coreId = 'core'; G.add(hit); core.hit = hit; clickables.push(hit);
    setCoreTone(marketTone());
  }
  function setCoreTone(tone) {
    if (!core) return;
    var pal = {
      emerald: { main: 0x3fd49a, accent: 0xffd27a, glow: 0x5fffc8, light: 0x8fffd8, inner: 0xf2fff8 },
      amber: { main: 0xf0a93a, accent: 0xffd27a, glow: 0xffb347, light: 0xffc46b, inner: 0xfff3cf },
      crimson: { main: 0xff7a5c, accent: 0xffc56e, glow: 0xff8a66, light: 0xff9d7a, inner: 0xfff0e4 }
    }[tone] || null;
    pal = pal || { main: 0xf0a93a, accent: 0xffd27a, glow: 0xffb347, light: 0xffc46b, inner: 0xfff3cf };
    core.lineMat.color.setHex(pal.main); core.pointMat.color.setHex(pal.main); core.ringMat2.color.setHex(pal.main);
    core.lineMat2.color.setHex(pal.accent); core.ringMat.color.setHex(pal.accent);
    core.light.color.setHex(pal.light); core.innerMat.color.setHex(pal.inner);
    if (core.halo1) core.halo1.mat.color.setHex(pal.glow);
    if (core.halo2) core.halo2.mat.color.setHex(pal.light);
    if (core.halo3) core.halo3.mat.color.setHex(pal.glow);
    if (core.nodeMat) core.nodeMat.color.setHex(pal.accent);
    if (core.dustMat) core.dustMat.color.setHex(pal.glow);
    if (core.emitMat) core.emitMat.color.setHex(pal.light);
    if (core.plasma) { core.plasma.material.uniforms.colA.value.setHex(pal.main); core.plasma.material.uniforms.colB.value.setHex(pal.inner); }
  }

  /* ── (v5) 챔퍼드 슬래브 지오메트리 — 45° 모따기 코너/엣지 (ExtrudeGeometry · 플랫 페싯 노멀) ── */
  function chamferSlabGeo(w, d, h, chPlan, chEdge, tile) {
    var hw = w / 2, hd = d / 2, s = new THREE.Shape();
    s.moveTo(-hw + chPlan, -hd); s.lineTo(hw - chPlan, -hd); s.lineTo(hw, -hd + chPlan);
    s.lineTo(hw, hd - chPlan); s.lineTo(hw - chPlan, hd); s.lineTo(-hw + chPlan, hd);
    s.lineTo(-hw, hd - chPlan); s.lineTo(-hw, -hd + chPlan); s.closePath();
    var depth = Math.max(0.002, h - chEdge * 2);
    var geo = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelSegments: 1, bevelSize: chEdge, bevelThickness: chEdge, curveSegments: 1, steps: 1 });
    geo.translate(0, 0, -depth / 2);
    geo.rotateX(-Math.PI / 2);           // 압출 z → 수직(y) : shape y → −z
    var k = 1 / (tile || 0.8), uv = geo.attributes.uv;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
    uv.needsUpdate = true;
    geo.computeVertexNormals();          // 비인덱스 → 페싯 플랫 노멀 (챔퍼 하이라이트 크리스프)
    return geo;
  }

  /* ── (v5) 콘솔 접지 AO 데칼 — 부드러운 풋프린트 섀도 + 풋 러너 접지 블롭 (1회 생성 캐시) ── */
  var DESK_AO_MAT = null;
  function deskAOMat() {
    if (DESK_AO_MAT) return DESK_AO_MAT;
    var W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d');
    // 상판 풋프린트 아래 앰비언트 섀도 (소프트 블러)
    g.save(); g.shadowColor = 'rgba(0,0,0,0.95)'; g.shadowBlur = 42; g.fillStyle = 'rgba(0,0,0,0.66)';
    roundRect(g, 96, 62, W - 192, H - 124, 28); g.fill(); g.restore();
    // 상판 바로 아래 코어 오클루전 한 겹 더
    g.save(); g.shadowColor = 'rgba(0,0,0,0.88)'; g.shadowBlur = 16; g.fillStyle = 'rgba(0,0,0,0.46)';
    roundRect(g, 126, 82, W - 252, H - 164, 18); g.fill(); g.restore();
    // 양끝 풋 러너 접지 (로컬 x = ±1.06 → u = 0.5 ± 1.06/2.95)
    [0.5 - 1.06 / 2.95, 0.5 + 1.06 / 2.95].forEach(function (u) {
      var cx = u * W, cy = H / 2;
      g.save(); g.translate(cx, cy); g.scale(1, 2.0);
      var rg = g.createRadialGradient(0, 0, 2, 0, 0, 46);
      rg.addColorStop(0, 'rgba(0,0,0,0.90)'); rg.addColorStop(0.5, 'rgba(0,0,0,0.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 46, 0, TAU); g.fill(); g.restore();
    });
    // 가장자리 완전 투명 페더 (데칼 경계 하드컷 방지)
    g.globalCompositeOperation = 'destination-out';
    var fade = 36;
    [[0, 0, fade, 0], [W, 0, W - fade, 0], [0, 0, 0, fade], [0, H, 0, H - fade]].forEach(function (q) {
      var lg = g.createLinearGradient(q[0], q[1], q[2], q[3]);
      lg.addColorStop(0, 'rgba(0,0,0,1)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg; g.fillRect(0, 0, W, H);
    });
    g.globalCompositeOperation = 'source-over';
    var t = new THREE.CanvasTexture(c); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    DESK_AO_MAT = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, color: 0x000000 });
    return DESK_AO_MAT;
  }

  /* ── (v5) 분석 워크스테이션 — 브러시드 다크 티타늄 챔퍼 콘솔 (아이보리 사무책상 교체) ──
     · 상판: 45° 챔퍼 익스트루전 아노다이즈드 티타늄 + 마하이닝 베벨 트림 레일(창 멀리언과 동일 브러시드) + 매트 인레이
     · 하부: 각진 블레이드 스트럿 + 대각 브레이스 + 풋 러너 + 후면 케이블 레일 (박스형 목재 다리 제거)
     · 전면 페시아: 리세스드 그루브 안 쿨 시안 헤어라인 LED + 앰버 상태 PIP
     · 바닥: 소프트 접지 AO 데칼 (무게감 있게 착지)
     · 모니터 3대 화면·배치·키보드·충돌 경계(SOLIDS)는 v4와 동일 ── */
  function makeWorkstation(x, z, rotY) {
    var M = MAT;
    var g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; scene.add(g);

    /* 1) 상판 — 챔퍼드 아노다이즈드 티타늄 슬래브 (2.36 × 0.80 × 0.072 · 상면 y 0.876) */
    var top = new THREE.Mesh(chamferSlabGeo(2.36, 0.80, 0.072, 0.052, 0.011, 0.8), M.anodTop);
    top.position.set(0, 0.840, 0); top.castShadow = true; top.receiveShadow = true; g.add(top);
    // 상면 매트 인레이 (모니터·키보드가 놓이는 작업면 — 살짝 들어앉은 다크 패널)
    var inlay = new THREE.Mesh(chamferSlabGeo(2.04, 0.52, 0.012, 0.040, 0.004, 0.8), M.anodBody);
    inlay.position.set(0, 0.8765, -0.02); inlay.receiveShadow = true; g.add(inlay);

    /* 2) 베벨 트림 레일 — 마하이닝 브러시드 티타늄 (창 멀리언·함교 프레임과 같은 계열의 결) */
    addBox(2.28, 0.024, 0.020, M.deskTrim, 0, 0.863, 0.393, g, { cast: true });     // 전면 리딩 엣지 레일
    addBox(0.020, 0.024, 0.70, M.frameV, -1.169, 0.863, 0.0, g, { cast: true });   // 좌측 엣지 레일
    addBox(0.020, 0.024, 0.70, M.frameV, 1.169, 0.863, 0.0, g, { cast: true });    // 우측 엣지 레일
    addBox(1.96, 0.020, 0.016, M.deskTrim, 0, 0.866, -0.396, g);                   // 후면 트림 레일

    /* 3) 전면 페시아 — 리세스드 그루브 안 쿨 시안 헤어라인 LED + 앰버 상태 PIP */
    addBox(2.16, 0.052, 0.042, M.anodBody, 0, 0.793, 0.379, g, { cast: true });    // 페시아 빔 (상판 하부 립)
    addBox(1.78, 0.032, 0.008, M.darkMatte, 0, 0.793, 0.401, g);                   // 그루브 배킹 (어두운 홈)
    addBox(1.70, 0.011, 0.010, M.ledIce, 0, 0.793, 0.4035, g);                     // 쿨 시안 헤어라인 스트립
    addBox(0.046, 0.011, 0.009, M.ledWarm, 0.925, 0.793, 0.4015, g);               // 앰버 상태 PIP

    /* 4) 하부 구조 — 각진 블레이드 스트럿 + 대각 브레이스 + 풋 러너 */
    [-1, 1].forEach(function (sx) {
      // 4a. 메인 블레이드 스트럿 (위 안쪽 → 아래 바깥쪽으로 벌어진 각도)
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.820, 0.36), M.anodBody);
      remapBoxUV(blade.geometry, 0.075, 0.820, 0.36, 0.8);
      blade.position.set(sx * 1.020, 0.412, 0.015); blade.rotation.z = sx * 0.185; blade.castShadow = true; g.add(blade);
      // 4b. 대각 브레이스 스트럿 (상판 안쪽 → 풋 러너) — A-프레임
      var brace = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.94, 0.055), M.anodBody);
      remapBoxUV(brace.geometry, 0.045, 0.94, 0.055, 0.8);
      brace.position.set(sx * 0.735, 0.415, -0.02); brace.rotation.z = sx * 0.63; brace.castShadow = true; g.add(brace);
      // 4c. 풋 러너 (바닥 접지판 + 마하이닝 상단 트림)
      addBox(0.24, 0.030, 0.64, M.anodBody, sx * 1.060, 0.015, 0.0, g, { cast: true });
      addBox(0.20, 0.010, 0.56, M.deskTrim, sx * 1.060, 0.033, 0.0, g);
    });
    // 4d. 후면 케이블 레일 (양쪽 스트럿 연결 빔 + 브래킷)
    addBox(1.98, 0.070, 0.075, M.anodBody, 0, 0.745, -0.315, g, { cast: true });
    addBox(0.06, 0.060, 0.080, M.anodBody, -0.60, 0.784, -0.315, g);
    addBox(0.06, 0.060, 0.080, M.anodBody, 0.60, 0.784, -0.315, g);

    /* 5) 접지 AO 데칼 — 바닥에 단단히 내려앉은 무게감 */
    var ao = new THREE.Mesh(new THREE.PlaneGeometry(2.95, 1.16), deskAOMat());
    ao.rotation.x = -Math.PI / 2; ao.position.set(0, 0.0068, 0.01); ao.renderOrder = 1; g.add(ao);

    /* 6) 모니터 3대 (텔레메트리 화면 — v4 화면·배치 유지, 스탠드 풋 + 티타늄 친 마감) */
    for (var i = 0; i < 3; i++) {
      var mx = -0.72 + i * 0.72;
      addBox(0.20, 0.016, 0.14, M.anodBody, mx, 0.890, -0.18, g);                  // 스탠드 풋
      var stand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.06), M.dark); stand.position.set(mx, 0.985, -0.18); g.add(stand);
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.38, 0.035), M.dark); body.position.set(mx, 1.24, -0.16); body.rotation.x = -0.1; body.castShadow = true; g.add(body);
      var chin = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.012, 0.012), M.deskTrim); chin.position.set(mx, 1.057, -0.1405); chin.rotation.x = -0.1; g.add(chin); // 하단 베젤 티타늄 친
      var c = document.createElement('canvas'); c.width = 256; c.height = 144; var ctx = c.getContext('2d');
      ctx.fillStyle = '#06101c'; ctx.fillRect(0, 0, 256, 144);
      ctx.strokeStyle = 'rgba(143,208,255,.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); for (var k = 0; k < 256; k += 6) { var yy = 92 - 30 * Math.sin(k * 0.06 + i * 1.7) - 14 * Math.sin(k * 0.21 + i); k ? ctx.lineTo(k, yy) : ctx.moveTo(k, yy); } ctx.stroke();
      ctx.fillStyle = 'rgba(255,217,138,.85)'; for (var b = 0; b < 6; b++) { var bh = 10 + ((b * 37 + i * 23) % 34); ctx.fillRect(160 + b * 14, 128 - bh, 9, bh); }
      ctx.fillStyle = 'rgba(127,227,168,.9)'; ctx.fillRect(14, 14, 62, 8); ctx.fillStyle = 'rgba(169,216,255,.8)'; ctx.fillRect(14, 28, 38, 6);
      var scr = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.32), new THREE.MeshBasicMaterial({ map: canvasTex(c), toneMapped: false }));
      scr.position.set(mx, 1.24, -0.14); scr.rotation.x = -0.1; g.add(scr);
    }
    var kb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.025, 0.18), M.dark); kb.position.set(0, 0.895, 0.14); g.add(kb);
    addBox(0.50, 0.006, 0.012, M.ledIce, 0, 0.908, 0.234, g);                        // 키보드 전면 마이크로 LED 라인
    return g;
  }

  /* ── 부유 홀로그램 패널 ── */
  var PANEL_BEAM_TEX = null;
  function addPanelMount(mesh, w, h, accentHex) {
    // 프로젝터 마운트 브래킷 + 은은한 상향 빔 (패널이 "공중에 붙은 JPEG"처럼 보이지 않게)
    var clampMat = (MAT && MAT.titaniumDark) || new THREE.MeshBasicMaterial({ color: 0x3a414e });
    var armMat = (MAT && MAT.structureDark) || clampMat;
    var clamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.075), clampMat);
    clamp.position.set(0, -h / 2 - 0.028, -0.012); mesh.add(clamp);
    var arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.30, 0.05), armMat);
    arm.position.set(0, -h / 2 - 0.20, -0.02); mesh.add(arm);
    var emMat = new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false, transparent: true, opacity: 0.85 });
    var em = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.022, 0.022), emMat);
    em.position.set(0, -h / 2 - 0.004, -0.03); mesh.add(em);
    if (!PANEL_BEAM_TEX) {
      var c = document.createElement('canvas'); c.width = 8; c.height = 64; var g = c.getContext('2d');
      var lg = g.createLinearGradient(0, 64, 0, 0); lg.addColorStop(0, 'rgba(255,255,255,.60)'); lg.addColorStop(0.5, 'rgba(255,255,255,.20)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.fillRect(0, 0, 8, 64); PANEL_BEAM_TEX = new THREE.CanvasTexture(c);
    }
    var beamMat = new THREE.MeshBasicMaterial({ map: PANEL_BEAM_TEX, color: accentHex, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    var beam = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.86, 0.42), beamMat);
    beam.position.set(0, -h / 2 - 0.235, -0.018); mesh.add(beam);
  }
  /* ── 홀로그램 패널 콘텐츠 머티리얼 (notes §8.1–8.2: 선명한 텍스트 + 미세 스캔라인·플리커·테두리 시머) ──
     · 캔버스 타이포는 원본 색 그대로 — 스캔라인은 RGB 만 3–4.5% 미세 변조(가독성 100% 유지)
     · 8–12Hz 미세 플리커 ≤2.5% · 프레넬 시머는 테두리 밴드에만(본문 무영향) · 톤매핑 없음(발광 그대로) ── */
  var HOLO_PANEL_MATS = [];
  function makeHoloPanelMat(tex, cfg) {
    cfg = cfg || {};
    var m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: tex }, uTime: { value: 0 }, uOpacity: { value: cfg.opacity !== undefined ? cfg.opacity : 0.97 },
        uScan: { value: cfg.scan !== undefined ? cfg.scan : 0.042 }, uScanFreq: { value: cfg.scanFreq !== undefined ? cfg.scanFreq : 210.0 },
        uFlicker: { value: cfg.flicker !== undefined ? cfg.flicker : 0.022 },
        uEdge: { value: cfg.edge !== undefined ? cfg.edge : 0.30 }, uEdgeCol: { value: new THREE.Color(cfg.edgeCol !== undefined ? cfg.edgeCol : 0xffd98a) }
      },
      vertexShader: [
        'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
        'void main(){',
        '  vUv = uv;',
        '  vN = normalize(normalMatrix * normal);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vV = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap; uniform float uTime, uOpacity, uScan, uScanFreq, uFlicker, uEdge; uniform vec3 uEdgeCol;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
        'float h11(float n){ return fract(sin(n) * 43758.5453); }',
        'void main(){',
        '  vec4 c = texture2D(uMap, vUv);',
        '  float scan = 0.5 + 0.5 * sin(vUv.y * uScanFreq + uTime * 0.9);',
        '  float fl = 1.0 - uFlicker * h11(floor(uTime * 10.0));',
        '  vec2 q = abs(vUv - 0.5) * 2.0;',
        '  float m = max(q.x, q.y);',
        '  float band = smoothstep(0.84, 0.97, m) * (1.0 - smoothstep(0.985, 1.0, m));',   // 테두리 밴드만(본문 제외)
        '  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);',
        '  vec3 rgb = c.rgb * fl * (1.0 - uScan * scan);',
        '  rgb += uEdgeCol * (band * (0.04 + rim * uEdge));',
        '  gl_FragColor = vec4(rgb, c.a * uOpacity);',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n')
    });
    HOLO_PANEL_MATS.push(m);
    return m;
  }
  function makePanel(id, w, h, px, py, pz, cw, ch, lookAtVec, rotY) {
    var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    var tex = canvasTex(cv);
    // 대형 메가 패널은 스캔라인·플리커를 더 절제(벽 전체 크기 — 멀리서도 깨진 무늬 없도록)
    var mat = id === 'mega'
      ? makeHoloPanelMat(tex, { scan: 0.018, scanFreq: 150.0, flicker: 0.012, edge: 0.12, opacity: 0.97 })
      : makeHoloPanelMat(tex, { scan: 0.042, scanFreq: 210.0, flicker: 0.022, edge: 0.30, opacity: 0.97 });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(px, py, pz);
    if (rotY !== undefined && rotY !== null) mesh.rotation.y = rotY;
    else if (lookAtVec) mesh.lookAt(lookAtVec);
    mesh.renderOrder = 8;
    mesh.userData.panelId = id;
    scene.add(mesh);
    panels[id] = { id: id, mesh: mesh, canvas: cv, ctx: cv.getContext('2d'), w: w, h: h, cw: cw, ch: ch, tex: tex, baseY: py, bob: Object.keys(panels).length * 1.7 };
    clickables.push(mesh);
    return mesh;
  }
  function buildPanels() {
    var look = new THREE.Vector3(3.7, 2.0, 5.9);
    var pM = makePanel('market', 1.95, 1.24, -2.5, 3.06, -0.25, 1280, 800, look);
    var pP = makePanel('picks', 1.95, 1.24, 1.15, 2.6, 0.35, 1280, 800, look);
    var pC = makePanel('chart', 1.9, 1.2, 1.7, 3.18, -3.2, 1280, 800, look);
    makePanel('mega', 9.0, 3.8, ROOM.xDeepMax - 0.22, 2.35, 0, 2048, 864, null, -Math.PI / 2);
    addPanelMount(pM, 1.95, 1.24, 0xffd27a);
    addPanelMount(pP, 1.95, 1.24, 0xa9d8ff);
    addPanelMount(pC, 1.9, 1.2, 0xffd27a);
  }

  /* ── 조명 — 우주 영화 톤 3광 리그 (notes/spaceship-architecture-study §3.3 · §9.5) ──
     · 쿨 지구광 Directional 키 1개(그림자 1개) + 웜 자비스 코어 PointLight 1개 + Hemisphere 바운스
     · 기존 보조 PointLight 7개(earthFill/fill/fill2/deep1/deep2/slitWarm/slitCool)와 보조 Directional 'sun' 제거
       → 발광면(천장 슬릿·코브 LED·계기 디스플레이) + PMREM 환경반사 + 바닥 바운스 데칼이 같은 일을 대신한다
       → 모바일 forward 렌더의 프래그먼트당 광원 루프 8 → 1 ── */
  function buildLights() {
    scene.add(new THREE.HemisphereLight(0x8fa9cc, 0x141922, 0.160));
    // 1) 지구광 쿨 키 — 유일한 DirectionalLight(그림자 1개). 남동 고도에서 서북으로 꿏는 쿨 스펙트럼
    //    · 옵티머스 장캑(metalness 1·roughness 0.85)·바닥 사틴·티타늄 프레임이 이 직사광의 GGX 스펙큘러로 읽힌다
    //    · 창문 쪽(서쪽)에서만 키를 넣으면 카메라를 등진 면이 56/255 잯빛 회색으로 죽는다 → 키 방향을 카메라 쪽 상단으로 재배치
    var earthKey = new THREE.DirectionalLight(0x93bdff, 1.02);
    earthKey.position.set(12, 12, 10); earthKey.target.position.set(0.8, 1.0, 0.4);
    scene.add(earthKey); scene.add(earthKey.target);
    earthKey.castShadow = true;
    earthKey.shadow.mapSize.set(1024, 1024);
    earthKey.shadow.camera.left = -11; earthKey.shadow.camera.right = 11; earthKey.shadow.camera.top = 9; earthKey.shadow.camera.bottom = -9;
    earthKey.shadow.camera.near = 1; earthKey.shadow.camera.far = 48; earthKey.shadow.bias = -0.0006;
  }

  /* ── 옵티머스 GLB 로드 ── */
  function loadOptimus() {
    optimusGroup = new THREE.Group(); optimusGroup.position.set(P.x, 0, P.z); optimusGroup.rotation.y = P.heading; scene.add(optimusGroup);
    // 접지 그림자 블롭
    var c = document.createElement('canvas'); c.width = 128; c.height = 128; var g = c.getContext('2d');
    var rg = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    rg.addColorStop(0, 'rgba(10,20,36,.55)'); rg.addColorStop(0.55, 'rgba(10,20,36,.22)'); rg.addColorStop(1, 'rgba(10,20,36,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    blobShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
    blobShadow.rotation.x = -Math.PI / 2; blobShadow.position.y = 0.012; optimusGroup.add(blobShadow);
    function fallback() {
      var mat = new THREE.MeshPhysicalMaterial({ color: 0xf2f4f8, roughness: 0.3, metalness: 0.15, clearcoat: 0.5 });
      var body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.7, 6, 16), mat); body.position.y = 1.05; optimusGroup.add(body);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 16), new THREE.MeshStandardMaterial({ color: 0x1a2230, metalness: 0.7, roughness: 0.25 })); head.position.y = 1.66; optimusGroup.add(head);
      optimus = optimusGroup; optimusReady = true;
    }
    if (!THREE.GLTFLoader) { fallback(); return; }
    var loader = new THREE.GLTFLoader();
    loader.load('./assets/optimus_researcher.glb', function (gltf) {
      var root = gltf.scene;
      var box = new THREE.Box3().setFromObject(root);
      var size = new THREE.Vector3(); box.getSize(size);
      var h = size.y || 1.78;
      var s = 1.78 / h;
      root.scale.setScalar(s);
      box.setFromObject(root);
      root.position.y -= box.min.y; // 발이 정확히 y=0.000 에 접지
      root.position.x -= (box.min.x + box.max.x) / 2;
      root.position.z -= (box.min.z + box.max.z) / 2;
      setBaseOptY(root.position.y); // 접지 오프셋 보존 (호흡·걸음 바운스는 이 위에 더한다)
      root.traverse(function (o) {
        if (o.isMesh) {
          o.castShadow = true;
          o.frustumCulled = false;
          var mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(function (m) {
            if (!m) return;
            if ('envMapIntensity' in m) m.envMapIntensity = 1.12;   // 3광 리그(보조광 제거) 보상 — PMREM 반사로 화이트 아머 가독성 유지
            if ('roughness' in m) m.roughness = Math.max(0.04, Math.min(0.85, m.roughness));
            m.needsUpdate = true;
          });
        }
      });
      optimusGroup.add(root);
      optimus = root; optimusReady = true;
      // ── (v5) 후면 디테일 — Spine2/Head 본에 기계 등판·후두 캡 직접 부착 (스킨 무수정) ──
      var dorsalCount = buildOptimusDorsal(root);
      // ── 리깅 v3: GLB 내장 인플레이스 클립 Idle(5.1s) / Walk(1.03s) / Run(0.70s) → THREE.AnimationMixer ──
      var clips = gltf.animations || [];
      if (clips.length) {
        var mixer = new THREE.AnimationMixer(root);
        optAnim = { mixer: mixer, actions: {}, current: null, clipLen: {}, stepIdx: -1 };
        clips.forEach(function (c) {
          var a = mixer.clipAction(c);
          a.enabled = true; a.clampWhenFinished = true; a.setLoop(THREE.LoopRepeat, Infinity);
          optAnim.actions[c.name] = a;
          optAnim.clipLen[c.name] = c.duration;
        });
        var first = optAnim.actions['Idle'] || optAnim.actions[clips[0].name];
        var firstName = optAnim.actions['Idle'] ? 'Idle' : clips[0].name;
        if (first) { first.setEffectiveWeight(1); first.play(); optAnim.current = firstName; }
      }
      window.__optimusInfo = {
        scale: s, height: 1.78, minY: 0, tris: countTris(root), groundY: root.position.y,
        anims: clips.map(function (c) { return c.name + ':' + c.duration.toFixed(2); }),
        mixer: !!(optAnim && optAnim.mixer), bones: (function () { var n = 0; root.traverse(function (o) { if (o.isBone) n++; }); return n; })(),
        dorsal: dorsalCount
      };
    }, undefined, function (err) {
      if (window.console) console.warn('Optimus GLB load failed, using fallback:', err && err.message);
      fallback();
    });
  }
  /* ── (v5) 옵티머스 v3 후면 디테일 — 리깅 본(Spine · Spine2 · Head)에 직접 부착 ──
     · 기본 추격 카메라가 바라보는 등·후두부를 정밀 기계 미학으로 마감 (과한 배낭·게이머 RGB 금지)
     · 스킨 메쉬·가중치는 무수정 — 본의 자식으로 붙어 Idle/Walk/Run 클립을 그대로 따라간다
     · 좌표 = GLB 모델 로컬(정면 +z · 후면 −z · 미터). 표면 z 는 GLB 버텍스 프로버 실측값을 따른다
     · 본 이름 실측: Hips > Spine > Spine1 > Spine2 > Neck > Head (Spine1 은 등 피부 가중치가 지배적이지 않아
       요추판은 Spine(등 피부 가중 0.72), 흥추 팩은 Spine2(1.0), 후두 캡은 Head(1.0)에 부착) ── */
  function buildOptimusDorsal(root) {
    var bones = {};
    root.traverse(function (o) { if (o.isBone) bones[o.name] = o; });
    var bSpine = bones.Spine, bSpine2 = bones.Spine2, bHead = bones.Head;
    if (!bSpine || !bSpine2 || !bHead) return 0;
    root.updateMatrixWorld(true);
    function boneOrigin(b) { var v = new THREE.Vector3(); b.getWorldPosition(v); root.worldToLocal(v); return v; }
    var oSpine = boneOrigin(bSpine), oSpine2 = boneOrigin(bSpine2), oHead = boneOrigin(bHead);

    // 마감재 — 아노다이즈드 다크 티타늄(#1e232d–#2a313e) · 마하이닝 티타늄 · 리세스드 그루브 · 마이크로 LED
    function mechMat(hex, metal, rough, env) {
      var m = new THREE.MeshStandardMaterial({ color: hex, metalness: metal, roughness: rough, envMapIntensity: env, side: THREE.DoubleSide });
      m.color.convertSRGBToLinear(); return m;
    }
    var matAnod = mechMat(0x2f3846, 0.74, 0.38, 1.40);
    var matAnodDeep = mechMat(0x222935, 0.70, 0.42, 1.20);
    var matMach = mechMat(0x6a778d, 0.82, 0.32, 1.60);
    var matMachMid = mechMat(0x4a5568, 0.80, 0.34, 1.50);
    var matGroove = mechMat(0x0a0e15, 0.45, 0.55, 0.50);
    var matLedAmber = new THREE.MeshBasicMaterial({ color: 0xffc46b, toneMapped: true });
    var matLedCyan = new THREE.MeshBasicMaterial({ color: 0x7fd0f5, toneMapped: true });
    var dorsalCount = 0;
    function addMesh(parent, mesh, cast) { mesh.frustumCulled = false; if (cast) mesh.castShadow = true; parent.add(mesh); dorsalCount++; return mesh; }

    /* 챔퍼드 플레이트 (x=폭, y=높이, z=두께 중심) — 평면 페싯 노멀 */
    function plateGeo(w, h, d, c, be) {
      var hw = w / 2, hh = h / 2, be0 = be === undefined ? 0.004 : be, s = new THREE.Shape();
      s.moveTo(-hw + c, -hh); s.lineTo(hw - c, -hh); s.lineTo(hw, -hh + c); s.lineTo(hw, hh - c);
      s.lineTo(hw - c, hh); s.lineTo(-hw + c, hh); s.lineTo(-hw, hh - c); s.lineTo(-hw, -hh + c); s.closePath();
      var depth = Math.max(0.0008, d - be0 * 2);
      var geo = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelSegments: 1, bevelSize: be0, bevelThickness: be0, curveSegments: 1, steps: 1 });
      geo.translate(0, 0, -depth / 2);
      geo.computeVertexNormals();
      return geo;
    }
    // 실측 등 정중선 표면 z(y) — GLB 버텍스 프로버 (|x|<0.05 · 1.04–1.48 m)
    var BACK = [[1.04, -0.0934], [1.06, -0.0822], [1.08, -0.0771], [1.10, -0.0816], [1.12, -0.0882], [1.14, -0.0978], [1.16, -0.1158], [1.18, -0.1256], [1.20, -0.1342], [1.22, -0.1416], [1.24, -0.1463], [1.26, -0.1506], [1.28, -0.1611], [1.30, -0.1690], [1.32, -0.1701], [1.36, -0.1713], [1.40, -0.1703], [1.42, -0.1660], [1.44, -0.1635], [1.46, -0.1520], [1.48, -0.1418]];
    function backZ(y) {
      if (y <= BACK[0][0]) return BACK[0][1];
      for (var i = 1; i < BACK.length; i++) {
        if (y <= BACK[i][0]) { var a = BACK[i - 1], b = BACK[i], t = (y - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; }
      }
      return BACK[BACK.length - 1][1];
    }

    /* 1) 척추 팩 — 챔퍼드 아노다이즈드 티타늄 추골 세그먼트 (요추 2 = Spine · 흥추 8 = Spine2) */
    function vertebra(bone, bo, o) {
      var h = o.h, t = o.t, slope = (backZ(o.y + h / 2) - backZ(o.y - h / 2)) / h;
      var tilt = Math.atan(slope);                       // 표면 기울기에 맞추어 x 축 회전
      var grp = new THREE.Group();
      // 본 원점(Spine2 는 z=+0.005) 기준 로컬 오프셋 — 모델 좌표에서 본 원점을 뺀다
      grp.position.set(-bo.x, o.y - bo.y, backZ(o.y) - (o.proud === undefined ? 0.004 : o.proud) + (t / 2) * Math.cos(tilt) - bo.z);
      grp.rotation.x = tilt;
      addMesh(grp, new THREE.Mesh(plateGeo(o.w, h, t, Math.min(0.007, h * 0.34), 0.0045), o.deep ? matAnodDeep : matAnod), true);
      // 외면 중앙: 리세스드 그루브 베젤 + 마이크로 LED 슬롯
      var zOut = -t / 2;
      var bez = new THREE.Mesh(new THREE.BoxGeometry(o.led + 0.018, 0.013, 0.006), matGroove);
      bez.position.set(0, 0, zOut + 0.0006); grp.add(bez);
      var led = new THREE.Mesh(new THREE.BoxGeometry(o.led, 0.0052, 0.006), o.cyan ? matLedCyan : matLedAmber);
      led.position.set(0, 0, zOut - 0.0004); grp.add(led);
      // 좌우 끝 마하이닝 스터드 (기계 체결 디테일)
      [-1, 1].forEach(function (sx) {
        var st = new THREE.Mesh(new THREE.BoxGeometry(0.007, Math.min(0.012, h * 0.34), 0.006), matMach);
        st.position.set(sx * (o.w / 2 - 0.011), 0, zOut - 0.0004); grp.add(st);
      });
      bone.add(grp);
      return grp;
    }
    // 요추 (Spine — y 1.043–1.107)
    vertebra(bSpine, oSpine, { y: 1.058, h: 0.032, w: 0.060, t: 0.034, led: 0.024, deep: true });
    vertebra(bSpine, oSpine, { y: 1.091, h: 0.032, w: 0.070, t: 0.036, led: 0.028, deep: true });
    // 흥추 (Spine2 — y 1.106–1.450) — 아래에서 위로 갈수록 넓고 도톱
    vertebra(bSpine2, oSpine2, { y: 1.124, h: 0.032, w: 0.066, t: 0.036, led: 0.024, cyan: true });
    vertebra(bSpine2, oSpine2, { y: 1.164, h: 0.034, w: 0.074, t: 0.040, led: 0.026 });
    vertebra(bSpine2, oSpine2, { y: 1.206, h: 0.034, w: 0.082, t: 0.042, led: 0.030 });
    vertebra(bSpine2, oSpine2, { y: 1.250, h: 0.034, w: 0.090, t: 0.044, led: 0.032 });
    vertebra(bSpine2, oSpine2, { y: 1.294, h: 0.036, w: 0.096, t: 0.046, led: 0.034 });
    vertebra(bSpine2, oSpine2, { y: 1.340, h: 0.038, w: 0.102, t: 0.048, led: 0.036 });
    vertebra(bSpine2, oSpine2, { y: 1.386, h: 0.038, w: 0.096, t: 0.048, led: 0.032 });
    vertebra(bSpine2, oSpine2, { y: 1.432, h: 0.036, w: 0.086, t: 0.046, led: 0.028, cyan: true });

    /* 2) 견갑골 벤트 트림 플레이트 (양쪽 · Spine2) — 체스트/숄더 세라믹·티타늄 미학 ── */
    [-1, 1].forEach(function (sx) {
      var plate = new THREE.Group();
      // 등 표면 실측(x>0): x 0.086 → z −0.170 · x 0.142 → z −0.156 (y 1.30–1.40) · x ≤ 0.142 로 팔 가중 영역(0.144+) 회피
      var x0 = 0.086, x1 = 0.142, z0 = -0.170, z1 = -0.156;
      var slope = (z1 - z0) / (x1 - x0);
      var nx = slope / Math.sqrt(1 + slope * slope), nz = -1 / Math.sqrt(1 + slope * slope); // 바깥(+x·−z) 노멸
      plate.position.set(sx * ((x0 + x1) / 2 + nx * 0.008) - oSpine2.x, 1.372 - oSpine2.y, (z0 + z1) / 2 + nz * 0.008 - oSpine2.z);
      plate.rotation.y = -sx * Math.atan(slope);
      bSpine2.add(plate);
      addMesh(plate, new THREE.Mesh(plateGeo(0.060, 0.150, 0.022, 0.011, 0.004), matAnodDeep), true);
      // 리세스드 벤트 슬롯 + 5개 쿨링 핀 (마하이닝 티타늄)
      var slot = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.112, 0.005), matGroove);
      slot.position.set(0, 0, -0.011 + 0.0012); plate.add(slot);
      for (var fi = 0; fi < 5; fi++) {
        var fin = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.010, 0.012), matMach);
        fin.position.set(0, -0.044 + fi * 0.022, -0.011 - 0.004); plate.add(fin); dorsalCount++;
      }
      // 상·하 체결 스터드
      [-1, 1].forEach(function (sy) {
        var sd = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.008, 0.008), matMach);
        sd.position.set(0, sy * 0.068, -0.011 - 0.002); plate.add(sd); dorsalCount++;
      });
    });

    /* 3) 후두부 센서 아크 / 심 캡 (Head) — 빈 횜 계란 → 정밀 공학 (타원체 피트: 중심 1.663, 0.0489 · 반지름 .1084/.1216/.1169) ── */
    var HC = { cy: 1.663, cz: 0.0489, rx: 0.1084, ry: 0.1216, rz: 0.1169 };
    function craniumShell(phiHalf, thStart, thLen, rAdd, mat, seg) {
      var geo = new THREE.SphereGeometry(1, seg || 40, 18, -Math.PI / 2 - phiHalf, phiHalf * 2, thStart, thLen);
      var m = new THREE.Mesh(geo, mat);
      m.scale.set(HC.rx + rAdd, HC.ry + rAdd, HC.rz + rAdd);
      m.position.set(-oHead.x, HC.cy - oHead.y, HC.cz - oHead.z);
      m.frustumCulled = false; m.castShadow = true;
      bHead.add(m); dorsalCount++;
      return m;
    }
    // 3a. 후두 센서 아크 밴드 — 다크 티타늄 (θ 78°–98.5°, φ ±46°) : 빈 흰 계란 후면에 정밀 센서 띠를 한 겹
    craniumShell(0.80, 1.36, 0.36, 0.0048, matAnod, 44);
    // 3b. 아크 상·하 마하이닝 티타늄 립 — 얇은 브라이트 엣지 프레임
    craniumShell(0.80, 1.322, 0.038, 0.0058, matMachMid, 44);
    craniumShell(0.80, 1.720, 0.038, 0.0058, matMachMid, 44);
    // 3c. 중앙 심 릿지 — 정수리에서 아크까지 이어지는 얇은 정밀 이음새 (아크와 맞물림)
    craniumShell(0.050, 0.98, 0.38, 0.0056, matMachMid, 8);
    // 3d. 센서 헤어라인 — 아크 밴드 안쪽의 가느다란 쿨 시안 마이크로 인디케이터
    craniumShell(0.40, 1.512, 0.030, 0.0062, matLedCyan, 20);

    return dorsalCount;
  }
  function countTris(root) {
    var tris = 0;
    root.traverse(function (o) {
      if (o.isMesh && o.geometry) {
        var g = o.geometry;
        if (g.index) tris += g.index.count / 3;
        else if (g.attributes && g.attributes.position) tris += g.attributes.position.count / 3;
      }
    });
    return Math.round(tris);
  }

  /* ══════════════════════════════════════════════════════════════════════
     6. 홀로그램 패널 페인터 (고해상 CanvasTexture · 고대비 가독성)
     ══════════════════════════════════════════════════════════════════════ */
  function panelShell(g, W, H, accent) {
    var ac = accent || 'rgba(255,217,138,.95)';
    g.clearRect(0, 0, W, H);
    g.save();
    roundRect(g, 2, 2, W - 4, H - 4, 24); g.clip();
    // 다크 반투명 글래스 백킹 ( rgba(8,14,24,0.62~0.74) ) — 어두운 선체 위에서도 숫자가 또렷
    var bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, 'rgba(8,14,24,.74)'); bg.addColorStop(0.5, 'rgba(8,14,24,.62)'); bg.addColorStop(1, 'rgba(10,18,30,.70)');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // 미세 그리드 + 스캔라인 마이크로 디테일
    g.strokeStyle = 'rgba(150,190,240,.045)'; g.lineWidth = 1;
    for (var gx = 0; gx < W; gx += 64) { g.beginPath(); g.moveTo(gx + 0.5, 0); g.lineTo(gx + 0.5, H); g.stroke(); }
    for (var gy = 0; gy < H; gy += 64) { g.beginPath(); g.moveTo(0, gy + 0.5); g.lineTo(W, gy + 0.5); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.016)';
    for (var y = 0; y < H; y += 6) g.fillRect(0, y, W, 1.5);
    // 상단 유리 하이라이트
    var hg = g.createLinearGradient(0, 0, 0, H * 0.30);
    hg.addColorStop(0, 'rgba(190,225,255,.14)'); hg.addColorStop(1, 'rgba(190,225,255,0)');
    g.fillStyle = hg; g.fillRect(0, 0, W, H * 0.30);
    // 가장자리 비네트 (가독성)
    var vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.30)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    g.restore();

    // 이중 헤어라인 발광 테두리
    roundRect(g, 2.5, 2.5, W - 5, H - 5, 24); g.strokeStyle = 'rgba(255,255,255,.34)'; g.lineWidth = 2.5; g.stroke();
    roundRect(g, 9.5, 9.5, W - 19, H - 19, 19); g.strokeStyle = ac; g.globalAlpha = 0.48; g.lineWidth = 1.6; g.stroke(); g.globalAlpha = 1;
    roundRect(g, 13.5, 13.5, W - 27, H - 27, 16); g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 1; g.stroke();

    // 샤프하게 모따기된 이중 헤어라인 티타늄 L-브래킷 코너 프레임 (바깥 3px 티타늄 + 안쪽 1.6px 액센트)
    var tiLite = 'rgba(224,234,246,.92)', b = 58, o = 15, ch = 13;
    g.lineJoin = 'miter'; g.lineCap = 'butt';
    [[o, o, 1, 1], [W - o, o, -1, 1], [o, H - o, 1, -1], [W - o, H - o, -1, -1]].forEach(function (c) {
      g.strokeStyle = tiLite; g.lineWidth = 3; g.globalAlpha = 0.94;
      g.beginPath(); g.moveTo(c[0] + b * c[2], c[1]); g.lineTo(c[0] + ch * c[2], c[1]); g.lineTo(c[0], c[1] + ch * c[3]); g.lineTo(c[0], c[1] + b * c[3]); g.stroke();
      var ix = c[0] - 7 * c[2], iy = c[1] - 7 * c[3];
      g.strokeStyle = ac; g.lineWidth = 1.6; g.globalAlpha = 0.80;
      g.beginPath(); g.moveTo(ix + (b - 13) * c[2], iy); g.lineTo(ix + (ch - 5) * c[2], iy); g.lineTo(ix, iy + (ch - 5) * c[3]); g.lineTo(ix, iy + (b - 13) * c[3]); g.stroke();
      g.globalAlpha = 1;
    });
    // 정밀 헤더 텔레메트리 눈금 + 상태 도트 (상단 우측)
    g.save();
    g.globalAlpha = 0.60; g.fillStyle = ac;
    var tx0 = W - 300, ty = 15;
    for (var k = 0; k < 22; k++) g.fillRect(tx0 + k * 9, ty, 2, (k % 5 === 0) ? 12 : 6);
    g.globalAlpha = 0.90; g.beginPath(); g.arc(tx0 - 16, ty + 5, 3.6, 0, TAU); g.fill();
    g.globalAlpha = 0.35;
    for (var k2 = 0; k2 < 26; k2++) g.fillRect(64 + k2 * 7, H - 18, 2, (k2 % 4 === 0) ? 8 : 4);
    g.restore();
  }
  function pillDraw(g, text, x, y, opt) {
    opt = opt || {};
    var size = opt.size || 22, padX = opt.padX || 16, h = opt.h || Math.round(size * 1.75);
    g.font = pxFont(size, 900);
    var w = g.measureText(text).width + padX * 2;
    var xx = opt.align === 'right' ? x - w : x;
    roundRect(g, xx, y - h / 2, w, h, h / 2);
    g.fillStyle = opt.bg || 'rgba(255,217,138,.16)'; g.fill();
    g.strokeStyle = opt.border || 'rgba(255,217,138,.8)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = opt.color || '#ffe9b8'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(text, xx + padX, y + 1);
    return w;
  }
  function kicker(g, text, x, y, color) {
    g.font = pxFont(20, 900); g.fillStyle = color || 'rgba(255,217,138,.95)'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText(text, x, y);
  }
  function kpiRow(g, x, y, w, label, valueTxt, frac, toneColor, sub) {
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = pxFont(26, 800); g.fillStyle = '#dbe7f8';
    g.fillText(label, x, y);
    if (sub) { g.font = pxFont(18, 800); g.fillStyle = toneColor || '#b9cbe4'; g.fillText(sub, x, y + 28); }
    var bx = x + w * 0.34, bw = w * 0.42, bh = 16, by = y - 8;
    roundRect(g, bx, by, bw, bh, 8); g.fillStyle = 'rgba(255,255,255,.10)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5; g.stroke();
    var f = clamp(isNum(frac) ? frac : 0, 0.03, 1);
    roundRect(g, bx, by, Math.max(14, bw * f), bh, 8); g.fillStyle = toneColor || '#9fd4ff'; g.fill();
    g.textAlign = 'right'; g.font = pxFont(28, 900); g.fillStyle = '#ffffff';
    g.fillText(valueTxt, x + w, y + 1);
  }

  function paintMarketPanel() {
    var p = panels.market; if (!p) return;
    var g = p.ctx, W = p.cw, H = p.ch;
    var vd = verdictData(), st = STYLES[state.style], ai = state.ai, r = state.rules;
    var sum = (r && r.summary) || {};
    var tone = vd.tone, tcol = tone === 'emerald' ? '#8cebb4' : tone === 'crimson' ? '#ff9d8f' : '#ffd27f';
    panelShell(g, W, H, 'rgba(255,217,138,.95)');
    kicker(g, 'MARKET REGIME · 초코퀀트 AI', 46, 42);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#ffffff';
    g.font = pxFont(50, 900);
    var riskTxt = (isNum(sum.risk) && isNum(sum.total)) ? sum.risk + ' / ' + sum.total : '—';
    g.fillText('시장 국면 · 경계 ' + riskTxt, 46, 98);
    pillDraw(g, st.name + ' · ' + st.short, W - 46, 62, { size: 22, align: 'right', bg: 'rgba(255,217,138,.18)', border: 'rgba(255,217,138,.85)', color: '#ffe9b8' });
    g.font = pxFont(19, 800); g.fillStyle = '#b9cbe4'; g.textAlign = 'right'; g.fillText('기준일 ' + fmtDate((r && r.asOf) || (ai && ai.as_of)), W - 46, 100);
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2; g.beginPath(); g.moveTo(46, 122); g.lineTo(W - 46, 122); g.stroke();

    // AI 한 줄 결론
    g.textAlign = 'left'; g.fillStyle = '#ffe1a8'; g.font = pxFont(31, 900);
    g.fillText(vd.headline, 46, 168);
    g.font = pxFont(21, 700); g.fillStyle = '#e6f0ff';
    wrapText(g, vd.line1, 46, 202, W - 92, 28, 2);
    g.fillStyle = '#cfe0f4'; g.font = pxFont(19, 700);
    wrapText(g, vd.line2, 46, 252, W - 92, 25, 1);

    // KPI 5종
    var fgv = vd.fgv, vxv = vd.vxv;
    var fg = rule('feargreed'), vix = rule('vix');
    var se = (ai && ai.validation && ai.validation.SEALED) || {}; var stt = se.trade || {}, spp = se.port || {};
    var rows = [
      ['공포·탐욕', fgv !== null ? fgv.toFixed(1) : '—', fgv !== null ? fgv / 100 : 0, fg && fg.tone === 'risk' ? '#ff9d8f' : fg && fg.tone === 'ok' ? '#8cebb4' : '#ffd27f', fg ? (fg.label || '') : ''],
      ['VIX 변동성', vxv !== null ? vxv.toFixed(2) : '—', vxv !== null ? vxv / 40 : 0, vix && vix.tone === 'risk' ? '#ff9d8f' : '#9fd4ff', vix ? (vix.label || '') : ''],
      ['권장 현금 비중', vd.cash !== null ? vd.cash + '%' : '—', vd.cash !== null ? vd.cash / 100 : 0, '#ffe1a8', st.name + ' 기준'],
      ['승률 · PF', (isNum(stt.hit) ? pct(stt.hit) : '—') + ' · ' + (isNum(stt.profit_factor) ? num(stt.profit_factor, 2) : '—'), isNum(stt.hit) ? stt.hit : 0, '#8cebb4', '봉인 표본외'],
      ['봉인 MDD', isNum(spp.mdd) ? signed(spp.mdd * 100, 1) : '—', isNum(spp.mdd) ? Math.abs(spp.mdd) / 0.6 : 0, '#ff9d8f', '최대 낙폭']
    ];
    var y0 = 322, gap = 82;
    rows.forEach(function (rw, i) { kpiRow(g, 46, y0 + i * gap, W - 92, rw[0], rw[1], rw[2], rw[3], rw[4]); });

    g.font = pxFont(18, 700); g.fillStyle = '#9fb3cd'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('참고 지표이며 투자 권유 아님 · AI 후보 ' + fmtDate(ai && ai.as_of) + ' · 규칙 ' + fmtDate(r && r.asOf), 46, H - 28);
    g.font = pxFont(18, 800); g.fillStyle = '#ffe9b8'; g.textAlign = 'right';
    g.fillText('탭하면 전체화면으로 확대 →', W - 46, H - 28);
    p.tex.needsUpdate = true;
  }

  function paintPicksPanel() {
    var p = panels.picks; if (!p) return;
    var g = p.ctx, W = p.cw, H = p.ch;
    var cat = state.categories || { cats: {}, items: {} };
    var st = STYLES[state.style], ai = state.ai;
    panelShell(g, W, H, 'rgba(159,212,255,.95)');
    kicker(g, 'CATEGORY PICKS · 종류별 종목 선정', 46, 42);
    g.fillStyle = '#ffffff'; g.font = pxFont(48, 900); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('종류별 종목 선정', 46, 96);
    pillDraw(g, st.name + ' 우선', W - 46, 60, { size: 22, align: 'right', bg: 'rgba(159,212,255,.16)', border: 'rgba(159,212,255,.85)', color: '#dff2ff' });
    g.font = pxFont(18, 800); g.fillStyle = '#b9cbe4'; g.textAlign = 'right'; g.fillText('총 ' + Object.keys(cat.items || {}).length + '종 · 탭하면 확대', W - 46, 96);
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2; g.beginPath(); g.moveTo(46, 116); g.lineTo(W - 46, 116); g.stroke();

    var order = state.style === 'stable' ? ['stable', 'trend', 'rebound'] : ['trend', 'rebound', 'stable'];
    var y = 150;
    order.forEach(function (ck) {
      var c = CATS[ck], keys = (cat.cats && cat.cats[ck]) || [];
      // 카테고리 헤더
      g.font = pxFont(24, 900); var tw = g.measureText(c.short).width;
      // 색 점
      g.fillStyle = c.color; g.beginPath(); g.arc(56, y - 7, 8, 0, TAU); g.fill();
      g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(c.short, 74, y - 5);
      g.font = pxFont(17, 800); g.fillStyle = '#b9cbe4'; g.textAlign = 'right'; g.fillText(c.tag + (keys.length ? ' · ' + keys.length + '종' : ''), W - 46, y - 5);
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(46, y + 14); g.lineTo(W - 46, y + 14); g.stroke();
      var ry = y + 38;
      if (!keys.length) {
        g.font = pxFont(19, 700); g.fillStyle = '#a9bdd6'; g.textAlign = 'left'; g.fillText(state.ai ? '해당 조건에 맞는 후보가 없습니다' : 'AI 후보 데이터를 불러오지 못했습니다', 62, ry); ry += 40;
      }
      keys.slice(0, 4).forEach(function (k) {
        var it = cat.items[k]; if (!it) return;
        var sel = state.selected === k;
        if (sel) {
          roundRect(g, 46, ry - 20, W - 92, 42, 11); g.fillStyle = 'rgba(255,217,138,.16)'; g.fill();
          g.strokeStyle = 'rgba(255,217,138,.85)'; g.lineWidth = 2; g.stroke();
          roundRect(g, 46, ry - 20, 7, 42, 3); g.fillStyle = '#ffd98a'; g.fill();
        }
        g.textBaseline = 'middle';
        g.textAlign = 'left'; g.font = pxFont(27, 900, true); g.fillStyle = sel ? '#fff3d6' : '#ffffff';
        g.fillText(it.ticker, 64, ry + 1);
        g.font = pxFont(19, 800); g.fillStyle = '#c7d6ea';
        var nm = it.name.length > 16 ? it.name.slice(0, 15) + '…' : it.name;
        g.fillText(nm, 188, ry + 1);
        g.textAlign = 'right'; g.font = pxFont(25, 900); g.fillStyle = '#ffe1a8';
        g.fillText(it.pick ? signed(it.pick.expected_20d_excess_pct, 2) : ('스윙 ' + ((it.ckq && it.ckq.ws) || '—') + '점'), 1040, ry + 1);
        g.font = pxFont(19, 800, true); g.fillStyle = '#cfe0f4';
        g.fillText(priceStr(it), W - 62, ry + 1);
        ry += 44;
      });
      y = ry + 12;
    });
    g.font = pxFont(17, 700); g.fillStyle = '#9fb3cd'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('실데이터 기준 분류 · 참고 지표이며 투자 권유 아님', 46, H - 26);
    p.tex.needsUpdate = true;
  }

  function paintChartPanel() {
    var p = panels.chart; if (!p) return;
    var g = p.ctx, W = p.cw, H = p.ch;
    var it = state.items[state.selected];
    panelShell(g, W, H, 'rgba(255,217,138,.95)');
    kicker(g, 'LIVE CHART · 실시간 캔들 차트', 46, 42);
    if (!it) {
      g.fillStyle = '#dfeaf9'; g.font = pxFont(36, 900); g.textAlign = 'left'; g.fillText('종목을 선택하세요', 46, 100);
      g.font = pxFont(19, 700); g.fillStyle = '#9fb3cd'; g.fillText('참고 지표이며 투자 권유 아님', 46, H - 26);
      p.tex.needsUpdate = true; return;
    }
    g.fillStyle = '#ffffff'; g.font = pxFont(46, 900); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText(it.ticker, 46, 100);
    var tkW = g.measureText(it.ticker).width;
    g.font = pxFont(25, 800); g.fillStyle = '#c7d6ea'; g.fillText(it.name, 46 + tkW + 16, 98);
    g.textAlign = 'right'; g.font = pxFont(40, 900, true); g.fillStyle = '#ffe1a8'; g.fillText(priceStr(it), W - 46, 98);
    g.font = pxFont(18, 800); g.fillStyle = '#b9cbe4';
    g.fillText(it.pick ? ('AI ' + it.pick.rank + '위 · 기대 초과 ' + signed(it.pick.expected_20d_excess_pct, 2)) : ('스윙 ' + ((it.ckq && it.ckq.ws) || '—') + '점'), W - 46, 128);
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2; g.beginPath(); g.moveTo(46, 140); g.lineTo(W - 46, 140); g.stroke();

    var meta = drawCandles(g, 46, 152, W - 92, 486, it, { fs: 18, bars: 108 });
    var caption = '', bench = false;
    if (meta) {
      bench = meta.d.bench;
      var last = meta.last, v20 = meta.ma20[meta.ma20.length - 1], v50 = meta.ma50[meta.ma50.length - 1], v200 = meta.ma200[meta.ma200.length - 1];
      // 범례
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = pxFont(19, 900);
      var lgx = 52;
      [['MA20', v20, '#FFD684'], ['MA50', v50, '#FF9A5C'], ['MA200', v200, '#B9A8E8']].forEach(function (m) {
        g.fillStyle = m[2]; g.fillRect(lgx, 660, 14, 14); lgx += 22;
        g.fillStyle = '#eaf2ff'; var t = m[0] + ' ' + (m[1] != null ? m[1].toFixed(2) : '—'); g.fillText(t, lgx, 668); lgx += g.measureText(t).width + 26;
      });
      var rel = function (v) { return v == null ? null : (last / v - 1) * 100; };
      var r20 = rel(v20), r50 = rel(v50), r200 = rel(v200), segs = [];
      if (r20 != null) segs.push('20일선 ' + (r20 >= 0 ? '위(+' : '아래(') + r20.toFixed(1) + '%)');
      if (r50 != null) segs.push('50일선 ' + (r50 >= 0 ? '위(+' : '아래(') + r50.toFixed(1) + '%)');
      if (r200 != null) segs.push('200일선 ' + (r200 >= 0 ? '위(+' : '아래(') + r200.toFixed(1) + '%)');
      caption = (bench
        ? it.ticker + ' 종목 일봉은 검색기 데이터에 없어 같은 기간 QQQ 벤치마크를 대신 표시합니다 — 종목 차트가 아닙니다. '
        : '') + '최근 108봉 종가가 ' + segs.join(' · ') + ' — ' + (r20 != null && r50 != null && r20 >= 0 && r50 >= 0 ? '단기·중기 추세가 모두 살아 있는 구간입니다.' : (r20 != null && r50 != null && r20 < 0 && r50 < 0 ? '20·50일선 모두 아래인 반등 확인 전 분할 대기 구간입니다.' : '추세가 엇갈리는 구간입니다.'));
      if (bench) {
        roundRect(g, 58, 596, W - 116, 42, 10); g.fillStyle = 'rgba(255,197,110,.16)'; g.fill();
        g.strokeStyle = 'rgba(255,197,110,.7)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#ffe1a8'; g.font = pxFont(18, 800); g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillText('⚠ ' + it.ticker + ' 종목 일봉 미수록 → QQQ 벤치마크 표시 (종목 차트 아님)', 72, 618);
      }
      g.font = pxFont(19, 700); g.fillStyle = '#dbe8f8'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      wrapText(g, caption, 48, 714, W - 96, 27, 2);
    }
    g.font = pxFont(17, 700); g.fillStyle = '#9fb3cd'; g.textAlign = 'left';
    g.fillText('참고 지표이며 투자 권유 아님 · 탭하면 전체화면으로 확대 →', 46, H - 22);
    p.tex.needsUpdate = true;
  }

  function paintMegaPanel() {
    var p = panels.mega; if (!p) return;
    var g = p.ctx, W = p.cw, H = p.ch; // 2048 x 864
    var it = state.items[state.selected];
    var ai = state.ai, st = STYLES[state.style];
    panelShell(g, W, H, 'rgba(255,217,138,.95)');
    if (!it) {
      g.fillStyle = '#fff'; g.font = pxFont(64, 900); g.textAlign = 'center'; g.fillText('종목을 선택하면 심층 분석이 표시됩니다', W / 2, H / 2);
      p.tex.needsUpdate = true; return;
    }
    var pick = it.pick, ck = it.ckq;
    // 헤더
    kicker(g, 'STOCK DEEP-DIVE · 옆방 종목 심층분석실', 44, 36);
    g.fillStyle = '#ffffff'; g.font = pxFont(44, 900); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText(it.ticker + ' · ' + it.name, 44, 82);
    g.textAlign = 'right'; g.font = pxFont(46, 900, true); g.fillStyle = '#ffe1a8'; g.fillText(priceStr(it), W - 44, 78);
    g.font = pxFont(19, 800); g.fillStyle = '#b9cbe4';
    g.fillText((it.priceDate ? '기준일 ' + fmtDate(it.priceDate) : '가격 —') + ' · ' + st.name + ' · AI 후보 ' + fmtDate(ai && ai.as_of), W - 44, 104);
    g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 2; g.beginPath(); g.moveTo(40, 112); g.lineTo(W - 40, 112); g.stroke();

    /* ── 좌측 존: 종목 · AI 판단 · 이유/주의 ── */
    var lx = 44, lw = 512;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#ffffff'; g.font = pxFont(78, 900, true); g.fillText(it.ticker, lx, 202);
    g.font = pxFont(27, 800); g.fillStyle = '#cfe0f4'; g.fillText(it.name + (it.altName ? ' · ' + it.altName : ''), lx, 240);
    g.font = pxFont(52, 900, true); g.fillStyle = '#ffe1a8'; g.fillText(priceStr(it), lx, 302);
    var cx = lx;
    if (pick) { cx += pillDraw(g, 'AI ' + pick.rank + '위', cx, 328, { size: 21 }) + 10; }
    cx += pillDraw(g, it.cat ? CATS[it.cat].short : '검색기', cx, 328, { size: 21, bg: 'rgba(159,212,255,.15)', border: 'rgba(159,212,255,.8)', color: '#dff2ff' }) + 10;
    if (pick && pick.liqGrade) pillDraw(g, '유동성 ' + pick.liqGrade, cx, 328, { size: 21, bg: 'rgba(140,235,180,.16)', border: 'rgba(140,235,180,.8)', color: '#c9ffe0' });
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.moveTo(lx, 356); g.lineTo(lx + lw, 356); g.stroke();

    // 좌측 KPI 4줄
    var ky = 392;
    function miniKpi(label, val, color) {
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = pxFont(22, 800); g.fillStyle = '#c7d6ea'; g.fillText(label, lx, ky);
      g.textAlign = 'right'; g.font = pxFont(29, 900); g.fillStyle = color || '#fff'; g.fillText(val, lx + lw, ky);
      ky += 48;
    }
    miniKpi('20일 기대 초과(vs SPY)', pick ? signed(pick.expected_20d_excess_pct, 2) : '—', '#ffe1a8');
    miniKpi('일평균 거래대금', pick && isNum(pick.dolvol20) ? '$' + Math.round(pick.dolvol20).toLocaleString('en-US') + 'M' : '—', '#fff');
    miniKpi('검색기 스윙 · 추세', ck ? ((ck.ws || '—') + '점 · ' + (ck.wst || '—') + (ck.ts ? ' / ' + ck.ts + '점' : '')) : '—', '#cfe0f4');
    miniKpi('과거 구간 적중률(vs SPY)', pick ? pct(pick.hist_hit_rate) : '—', '#cfe0f4');

    // 선정 이유 / 주의
    var ty = ky + 18;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = pxFont(25, 900); g.fillStyle = '#ffe1a8'; g.fillText('왜 이 종목인가', lx, ty);
    g.font = pxFont(22, 700); g.fillStyle = '#eaf2ff';
    var n1 = wrapText(g, reasonOf(it), lx, ty + 32, lw, 30, 2);
    var cy2 = ty + 32 + n1 * 30 + 30;
    g.font = pxFont(25, 900); g.fillStyle = '#ffc9a0'; g.fillText('주의할 점', lx, cy2);
    g.font = pxFont(21, 700); g.fillStyle = '#ffd9bd';
    wrapText(g, cautionOf(it), lx, cy2 + 30, lw, 29, 2);
    // AI 한 줄 결론 (성향 반영)
    var vd = verdictData();
    g.font = pxFont(20, 800); g.fillStyle = '#b9cbe4';
    wrapText(g, st.name + ' 기준 · ' + vd.headline.replace(/^AI 결론:\s*/, ''), lx, 822, lw, 26, 1);

    // 존 구분선
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(584, 126); g.lineTo(584, 830); g.stroke();
    g.beginPath(); g.moveTo(1462, 126); g.lineTo(1462, 830); g.stroke();

    /* ── 중앙 존: 대형 캔들 차트 ── */
    var mx = 606, mw = 834;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = pxFont(26, 900); g.fillStyle = '#ffffff';
    g.fillText('가격 추이 · 캔들 + MA20 / MA50 / MA200', mx, 146);
    g.textAlign = 'right'; g.font = pxFont(19, 800); g.fillStyle = '#b9cbe4';
    g.fillText('최근 130봉', mx + mw, 146);
    var meta = drawCandles(g, mx, 158, mw, 532, it, { fs: 20, bars: 130 });
    if (meta) {
      var last = meta.last, v20 = meta.ma20[meta.ma20.length - 1], v50 = meta.ma50[meta.ma50.length - 1], v200 = meta.ma200[meta.ma200.length - 1];
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = pxFont(21, 900);
      var lgx = mx;
      [['MA20', v20, '#FFD684'], ['MA50', v50, '#FF9A5C'], ['MA200', v200, '#B9A8E8']].forEach(function (m) {
        g.fillStyle = m[2]; g.fillRect(lgx, 706, 16, 16); lgx += 24;
        g.fillStyle = '#eaf2ff'; var t = m[0] + ' ' + (m[1] != null ? m[1].toFixed(2) : '—'); g.fillText(t, lgx, 715); lgx += g.measureText(t).width + 28;
      });
      if (meta.d.bench) {
        g.textAlign = 'right'; g.fillStyle = '#ffd98a'; g.font = pxFont(19, 900);
        g.fillText('⚠ ' + it.ticker + ' 종목 일봉 미수록 → QQQ 벤치마크 표시', mx + mw, 715);
      }
      var rel = function (v) { return v == null ? null : (last / v - 1) * 100; };
      var r20 = rel(v20), r50 = rel(v50), segs = [];
      if (r20 != null) segs.push('20일선 ' + (r20 >= 0 ? '위(+' : '아래(') + r20.toFixed(1) + '%)');
      if (r50 != null) segs.push('50일선 ' + (r50 >= 0 ? '위(+' : '아래(') + r50.toFixed(1) + '%)');
      var cap = (meta.d.bench ? (it.ticker + ' 종목 일봉은 검색기 데이터에 없어 같은 기간 QQQ를 대신 표시합니다. ') : '') + '최근 130봉 종가가 ' + segs.join(' · ') + ' — ' + (r20 != null && r50 != null && r20 >= 0 && r50 >= 0 ? '단기·중기 추세가 모두 살아 있는 구간입니다.' : (r20 != null && r50 != null && r20 < 0 && r50 < 0 ? '20·50일선 모두 아래인 반등 확인 전 분할 대기 구간입니다.' : '추세가 엇갈리는 구간입니다.'));
      g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = pxFont(20, 700); g.fillStyle = '#dbe8f8';
      wrapText(g, cap, mx, 760, mw, 27, 1);
    }

    /* ── 우측 존: 3종 모델 · 피처 · 성적표 ── */
    var rx0 = 1486, rw = W - 40 - rx0;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = pxFont(27, 900); g.fillStyle = '#ffffff';
    g.fillText('3종 모델 앙상블 예측', rx0, 146);
    g.font = pxFont(18, 800); g.fillStyle = '#b9cbe4'; g.fillText('20거래일 SPY 대비 초과수익', rx0, 172);
    var by = 206;
    function modelBar(label, val, isEns, asScore) {
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = pxFont(21, 900); g.fillStyle = '#eaf2ff'; g.fillText(label, rx0, by);
      var tx = rx0 + 118, tw = rw - 118 - 96;
      roundRect(g, tx, by - 10, tw, 20, 10); g.fillStyle = 'rgba(255,255,255,.10)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5; g.stroke();
      if (isNum(val)) {
        var wpx = Math.max(10, Math.min(tw, (asScore ? Math.abs(val) / 100 : Math.abs(val) / 0.15) * tw));
        roundRect(g, tx, by - 10, wpx, 20, 10);
        g.fillStyle = val < 0 ? 'rgba(255,139,125,.92)' : (isEns ? 'rgba(255,217,138,.95)' : 'rgba(143,208,255,.95)'); g.fill();
      }
      g.textAlign = 'right'; g.font = pxFont(24, 900); g.fillStyle = isEns ? '#ffe1a8' : '#ffffff';
      // asScore=true → 검색기 점수는 '80점' (점 단위), 기본 → AI 기대 초과수익 '+8.00%' (% 단위)
      g.fillText(isNum(val) ? (asScore ? Math.round(val) + '점' : signed(val * 100, 2)) : '—', rx0 + rw, by + 1);
      by += 46;
    }
    if (pick && pick.model_split) {
      var ms = pick.model_split;
      modelBar('LightGBM', ms.lgb, false); modelBar('XGBoost', ms.xgb, false); modelBar('CatBoost', ms.cat, false);
      modelBar('앙상블 기대', isNum(pick.expected_20d_excess_pct) ? pick.expected_20d_excess_pct / 100 : null, true);
    } else {
      // AI 후보 아님 — 정직하게 빈 안내 + 검색기 점수만
      roundRect(g, rx0, by - 14, rw, 92, 12); g.fillStyle = 'rgba(255,255,255,.07)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.24)'; g.setLineDash([7, 6]); g.lineWidth = 2; g.stroke(); g.setLineDash([]);
      g.textAlign = 'left'; g.font = pxFont(20, 700); g.fillStyle = '#dfeaf9';
      wrapText(g, '이 종목은 AI 앙상블 상위 10 후보가 아니어서 3종 모델 분해가 없습니다 — 숫자를 지어내지 않고 검색기 점수만 표시합니다.', rx0 + 16, by + 8, rw - 32, 27, 2);
      by += 102;
      if (ck) { modelBar('검색기 스윙점수', parseFloat(ck.ws), true, true); modelBar('검색기 추세점수', parseFloat(ck.ts), false, true); }
      by += 8;
    }
    // 핵심 피처 기여도
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(rx0, by + 2); g.lineTo(rx0 + rw, by + 2); g.stroke();
    by += 34;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = pxFont(25, 900); g.fillStyle = '#ffffff'; g.fillText('핵심 피처 기여도', rx0, by);
    by += 16;
    var tf = (ai && Array.isArray(ai.top_features)) ? ai.top_features : [];
    if (tf.length) {
      var parsed = tf.slice(0, 5).map(function (f) {
        if (Array.isArray(f)) return { n: String(f[0]), v: Math.abs(parseFloat(f[1]) || 0) };
        var nm2 = (f && (f.feature || f.name || f.key)) || '—';
        var raw = (f && f.importance !== undefined) ? f.importance : (f && f.value !== undefined ? f.value : (f && f.contribution !== undefined ? f.contribution : f.weight));
        return { n: String(nm2), v: Math.abs(parseFloat(raw) || 0) };
      });
      var fmx = Math.max.apply(null, parsed.map(function (q) { return q.v; }).concat([1e-9]));
      parsed.forEach(function (q) {
        by += 30; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = pxFont(19, 800); g.fillStyle = '#e6f0ff';
        g.fillText(q.n.length > 18 ? q.n.slice(0, 17) + '…' : q.n, rx0, by);
        g.textAlign = 'right'; g.font = pxFont(19, 900); g.fillStyle = '#cfe0f4'; g.fillText(q.v.toFixed(4), rx0 + rw, by);
      });
      by += 10;
    } else {
      roundRect(g, rx0, by, rw, 62, 12); g.fillStyle = 'rgba(255,255,255,.07)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.24)'; g.setLineDash([7, 6]); g.lineWidth = 2; g.stroke(); g.setLineDash([]);
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = pxFont(19, 700); g.fillStyle = '#dfeaf9';
      wrapText(g, '특성 기여도(top_features)는 이 스냅샷에서 비어 있습니다 — 숫자를 지어내지 않습니다.', rx0 + 16, by + 20, rw - 32, 26, 2);
      by += 76;
    }
    // 워크포워드 · 봉인 성적표
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(rx0, by); g.lineTo(rx0 + rw, by); g.stroke();
    by += 34;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = pxFont(25, 900); g.fillStyle = '#ffffff'; g.fillText('워크포워드 · 봉인 성적표', rx0, by);
    var val = (ai && ai.validation) || {}; var wf = val.WF || {}, se = val.SEALED || {};
    var wp = wf.port || {}, sp = se.port || {}, wt = wf.trade || {}, stt = se.trade || {};
    by += 30;
    g.font = pxFont(17, 800); g.fillStyle = '#b9cbe4';
    g.textAlign = 'left'; g.fillText('지표', rx0, by); g.textAlign = 'right'; g.fillText('WF', rx0 + rw - 128, by); g.fillText('SEALED', rx0 + rw, by);
    by += 12; g.strokeStyle = 'rgba(255,255,255,.13)'; g.beginPath(); g.moveTo(rx0, by); g.lineTo(rx0 + rw, by); g.stroke();
    var trs = [
      ['총수익 배수', isNum(wp.total) ? '×' + num(wp.total, 1) : '—', isNum(sp.total) ? '×' + num(sp.total, 1) : '—'],
      ['최대낙폭 MDD', isNum(wp.mdd) ? signed(wp.mdd * 100, 1) : '—', isNum(sp.mdd) ? signed(sp.mdd * 100, 1) : '—'],
      ['승률', isNum(wt.hit) ? pct(wt.hit) : '—', isNum(stt.hit) ? pct(stt.hit) : '—'],
      ['프로핏팩터', isNum(wt.profit_factor) ? num(wt.profit_factor, 2) : '—', isNum(stt.profit_factor) ? num(stt.profit_factor, 2) : '—']
    ];
    trs.forEach(function (tr, i) {
      by += 34; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = pxFont(21, 800); g.fillStyle = '#cfe0f4'; g.fillText(tr[0], rx0, by);
      g.textAlign = 'right'; g.font = pxFont(23, 900); g.fillStyle = '#eaf2ff'; g.fillText(tr[1], rx0 + rw - 128, by);
      g.fillStyle = i === 1 ? '#ffb3a6' : '#ffe1a8'; g.fillText(tr[2], rx0 + rw, by);
    });

    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = pxFont(18, 700); g.fillStyle = '#a9bdd6';
    g.fillText('참고 지표이며 투자 권유 아님 · 과거 백테스트(독립 재검증 전) 기준 · 탭하면 전체화면으로 확대 →', W / 2, H - 14);
    p.tex.needsUpdate = true;
  }

  function refreshPanels() {
    paintMarketPanel(); paintPicksPanel(); paintChartPanel(); paintMegaPanel();
    updateHud();
  }

  /* ══════════════════════════════════════════════════════════════════════
     7. 음성 해설 (수동 클릭 전용 · speechSynthesis ko-KR · 자동 재생 없음)
     ══════════════════════════════════════════════════════════════════════ */
  var speech = { active: false, kind: null, utter: null, supported: !!(window.speechSynthesis && window.SpeechSynthesisUtterance), flashTimer: 0 };
  function speechClean(s) {
    return String(s || '')
      .replace(/[\u2011]/g, '-').replace(/\(vs SPY\)/g, ' 에스피와이 대비 ')
      .replace(/(\d{4})-(\d{2})-(\d{2})/g, '$1년 $2월 $3일').replace(/D-(\d+)/g, '디 마이너스 $1')
      .replace(/\+(\d+(?:\.\d+)?)%/g, '플러스 $1퍼센트').replace(/-(\d+(?:\.\d+)?)%/g, '마이너스 $1퍼센트')
      .replace(/(\d+(?:\.\d+)?)%/g, '$1퍼센트').replace(/↓/g, ' 이하').replace(/↑/g, ' 이상')
      .replace(/[·]/g, ' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function buildBriefingText() {
    var st = STYLES[state.style], vd = verdictData();
    var t = '초코퀀트 AI 브리핑입니다. 오늘의 투자 성격은 ' + st.name + '이고, 투자 방법은 ' + st.method.replace(/·/g, ', ') + '입니다. ';
    if (state.rules && state.ai) {
      t += vd.headline.replace(/^AI 결론:\s*/, '') + '. ' + vd.line1 + ' ' + vd.line2 + ' ';
      var picks = state.ai.picks || [];
      if (picks.length) t += 'AI 후보 상위는 ' + picks.slice(0, 3).map(function (p) { return p.ticker + ' 기대 초과 ' + signed(p.expected_20d_excess_pct, 2); }).join(', ') + '입니다. ';
    } else t += '시장 데이터를 아직 불러오는 중입니다. ';
    t += '참고 지표이며 투자 권유는 아닙니다.';
    return speechClean(t);
  }
  function buildStockSpeech(it) {
    if (!it) return '선택한 종목이 없습니다.';
    var parts = [it.ticker + ', ' + it.name + ' 종목 해설입니다.'];
    parts.push('현재 가격은 ' + (isNum(it.price) ? it.price.toFixed(2) + '달러' : '확인 불가') + ', 기준일은 ' + (it.priceDate ? fmtDate(it.priceDate) : '확인 불가') + '입니다.');
    if (it.pick) parts.push('AI 앙상블 ' + it.pick.rank + '위 후보이고, 20거래일 기대 초과 수익은 ' + signed(it.pick.expected_20d_excess_pct, 2) + '입니다.');
    if (it.ckq) {
      var cs = '검색기 스윙 점수는 ' + (it.ckq.ws || '확인 불가') + '점 ' + (it.ckq.wst || '') + '입니다.';
      if (it.ckq.ts) cs += ' 추세 점수는 ' + it.ckq.ts + '점 ' + (it.ckq.tst || '') + '입니다.';
      parts.push(cs);
    }
    parts.push(reasonOf(it) + '. ' + cautionOf(it) + '.');
    parts.push('참고 지표이며 투자 권유는 아닙니다.');
    return speechClean(parts.join(' '));
  }
  function pickKoVoice() {
    try {
      var vs = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      for (var i = 0; i < vs.length; i++) { if (String(vs[i].lang || '').toLowerCase().indexOf('ko') === 0) return vs[i]; }
    } catch (e) { }
    return null;
  }
  function updateVoiceUI() {
    state.speaking = !!speech.active;
    var b = $('btnBrief');
    if (b) { b.classList.toggle('on', speech.active && speech.kind === 'briefing'); b.textContent = (speech.active && speech.kind === 'briefing') ? '⏹ 브리핑 정지' : '🔊 AI 브리핑'; }
    var vb = document.querySelectorAll('[data-act="voice-brief"]');
    for (var i = 0; i < vb.length; i++) vb[i].classList.toggle('on', speech.active && speech.kind === 'briefing');
    var vs2 = document.querySelectorAll('[data-act="voice-stock"]');
    for (var j = 0; j < vs2.length; j++) vs2[j].classList.toggle('on', speech.active && speech.kind === 'stock');
  }
  function stopSpeak() {
    speech.active = false; speech.kind = null;
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { }
    speech.utter = null; updateVoiceUI();
  }
  function speakText(text, kind) {
    if (!speech.supported) return;
    if (speech.active && speech.kind === kind) { stopSpeak(); return; }
    try { window.speechSynthesis.cancel(); } catch (e) { }
    var u = null; try { u = new window.SpeechSynthesisUtterance(text); } catch (e2) { u = null; }
    if (!u) return;
    u.lang = 'ko-KR'; u.rate = 1.03; u.pitch = 1.0; u.volume = 1.0;
    var v = pickKoVoice(); if (v) u.voice = v;
    u.onstart = function () { speech.active = true; speech.kind = kind; updateVoiceUI(); };
    u.onend = function () { if (speech.utter === u) { speech.active = false; speech.kind = null; speech.utter = null; updateVoiceUI(); } };
    u.onerror = function () { if (speech.utter === u) { speech.active = false; speech.kind = null; speech.utter = null; updateVoiceUI(); } };
    speech.utter = u; speech.active = true; speech.kind = kind; updateVoiceUI();
    try { window.speechSynthesis.speak(u); } catch (e3) { speech.active = false; speech.kind = null; speech.utter = null; updateVoiceUI(); }
  }
  function toggleBriefingSpeech() { if (speech.active && speech.kind === 'briefing') { stopSpeak(); return; } speakText(buildBriefingText(), 'briefing'); }
  function toggleStockSpeech() {
    if (speech.active && speech.kind === 'stock') { stopSpeak(); return; }
    var it = state.items[state.selected];
    if (!it) return;
    speakText(buildStockSpeech(it), 'stock');
  }

  /* ══════════════════════════════════════════════════════════════════════
     8. HUD · 전체화면 반투명 홀로그램 오버레이
     ══════════════════════════════════════════════════════════════════════ */
  function updateHud() {
    var btns = document.querySelectorAll('#styleSeg .stylebtn');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i].getAttribute('data-style') === state.style);
    var it = state.items[state.selected];
    var tk = $('tickerBadgeTk'); if (tk) tk.textContent = it ? it.ticker : '—';
    var ts = $('topStatus'); if (ts) ts.setAttribute('data-tone', state.tone);
    var tt = $('topStatusTxt');
    if (tt) {
      var r = state.rules, s = r && r.summary, ai = state.ai;
      if (s && isNum(s.risk)) tt.textContent = '경계 ' + s.risk + '/' + s.total + ' · ' + STYLES[state.style].name + ' · ' + shortDate((r && r.asOf) || (ai && ai.as_of));
      else tt.textContent = '데이터 연결 중…';
    }
  }
  function selectStock(key) {
    if (!state.items[key]) return;
    if (speech.active && speech.kind === 'stock') stopSpeak();
    state.selected = key;
    state.doorHold = 5;
    playSfx('tick');
    refreshPanels();
    if (state.overlayOpen) renderOverlay();
  }
  function setStyle(s2, resetSel) {
    if (!STYLES[s2]) return;
    if (state.style !== s2 && speech.active) stopSpeak();
    if (state.style !== s2) playSfx('tick');
    state.style = s2;
    safeSet(s2);
    rebuildCatalog(!!resetSel);
    refreshPanels();
    if (state.overlayOpen) renderOverlay();
  }

  /* 오버레이 DOM 렌더 */
  function catTabsHtml(activeKey) {
    var html = '<div class="selbar"><span class="hlbl" style="margin-right:4px">종목 선택</span>';
    var cat = state.categories || { cats: {}, items: {} };
    var order = ['trend', 'rebound', 'stable'];
    order.forEach(function (ck) {
      (cat.cats[ck] || []).forEach(function (k) {
        html += '<button type="button" class="selchip' + (k === activeKey ? ' on' : '') + '" data-act="pick" data-key="' + esc(k) + '">' + esc(k) + '</button>';
      });
    });
    html += '</div>';
    return html;
  }
  function kpiTilesHtml() {
    var r = state.rules, s = (r && r.summary) || {}, vd = verdictData(), ai = state.ai;
    var fg = rule('feargreed'), vix = rule('vix');
    var picks = (ai && ai.picks) || [];
    var exVals = picks.map(function (p) { return p.expected_20d_excess_pct; }).filter(isNum);
    var exMean = exVals.length ? exVals.reduce(function (a, b) { return a + b; }, 0) / exVals.length : null;
    var exMax = exVals.length ? Math.max.apply(null, exVals) : null;
    var se = (ai && ai.validation && ai.validation.SEALED) || {}; var st = se.trade || {}, sp = se.port || {};
    var am = (ai && ai.market) || {};
    var fgv = vd.fgv, vxv = vd.vxv;
    function tile(lbl, val, sub, cls) {
      return '<div class="kpi-tile"><span class="hlbl">' + lbl + '</span><span class="hnum ' + (cls || '') + '">' + val + '</span><span class="hsub">' + sub + '</span></div>';
    }
    var h = '';
    h += tile('경계 신호', (isNum(s.risk) && isNum(s.total)) ? s.risk + ' / ' + s.total : '—', isNum(s.risk) && isNum(s.total) ? '유효 ' + s.total + '개 중 ' + s.risk + '개 주의·위험' : '규칙 상태판', state.tone === 'emerald' ? 'ok' : state.tone === 'crimson' ? 'risk' : 'warn');
    h += tile('공포·탐욕', fgv !== null ? fgv.toFixed(1) : '—', fg ? ((fg.label || '—') + (fg.asOf ? ' · 관측 ' + shortDate(fg.asOf) : '')) : '—', fg && fg.tone === 'risk' ? 'risk' : fg && fg.tone === 'ok' ? 'ok' : 'warn');
    h += tile('VIX 변동성', vxv !== null ? vxv.toFixed(2) : '—', vix ? (vix.label || '—') + (vix.asOf ? ' · ' + shortDate(vix.asOf) : '') : '—', vix && vix.tone === 'risk' ? 'risk' : vix && vix.tone === 'ok' ? 'ok' : 'warn');
    h += tile('권장 현금 비중', vd.cash !== null ? vd.cash + '%' : '—', STYLES[state.style].name + ' · AI 권장 노출 ' + (isNum(am.ai_recommended_exposure) ? Math.round(am.ai_recommended_exposure * 100) + '%' : '—'), 'gold');
    h += tile('승률 · PF (봉인)', isNum(st.hit) ? pct(st.hit) + ' · ' + num(st.profit_factor, 2) : '—', '봉인 표본외 · 거래 ' + (isNum(st.n) ? Math.round(st.n).toLocaleString('en-US') + '건' : '—'), 'ok');
    h += tile('봉인 MDD', isNum(sp.mdd) ? signed(sp.mdd * 100, 1) : '—', '봉인 표본외 최대낙폭 · 총수익 ' + (isNum(sp.total) ? '×' + num(sp.total, 1) : '—'), 'risk');
    h += tile('후보 기대 초과 (20일)', exMean !== null ? signed(exMean, 2) : '—', exVals.length ? '후보 ' + exVals.length + ' 평균 · 최고 ' + signed(exMax, 2) : '후보 —', exMean !== null && exMean >= 0 ? 'gold' : 'risk');
    h += tile('AI 시장 국면', (am.ai_regime || '—'), '노출 ' + (isNum(am.ai_recommended_exposure) ? Math.round(am.ai_recommended_exposure * 100) + '%' : '—') + ' · ' + (am.ckq_regime || '—'), 'ice');
    return '<div class="kpi-grid">' + h + '</div>';
  }
  function rulesHtml() {
    var list = (state.rules && state.rules.rules) || [];
    if (!list.length) return '<div class="empty-note">규칙 상태판 데이터를 불러오지 못했습니다 — 숫자를 지어내지 않습니다.</div>';
    return list.map(function (r) {
      return '<div class="rulecard"><div class="rh"><span class="rn">' + esc(r.name) + '</span><span class="pill ' + esc(toneCls(r.tone)) + '">' + esc(r.label || '확인 불가') + '</span></div>'
        + '<div class="rd">' + esc(r.detail || '—') + '</div>'
        + '<div class="ra"><b>지금 할 일</b> · ' + esc(r.action || '—') + '</div>'
        + '<div class="rc"><b>주의</b> · ' + esc(r.caution || '—') + '</div>'
        + '<div class="rs">원천 기준일 ' + esc(r.asOf || '—') + (r.excluded ? ' · 집계 제외(' + esc(r.excludeReason || '') + ')' : '') + ' · ' + esc(r.source || '') + '</div></div>';
    }).join('');
  }
  function stockCardHtml(it) {
    var on = state.selected === it.key;
    var si = scoreInfo(it);
    return '<button type="button" class="stockcard' + (on ? ' on' : '') + '" data-act="pick" data-key="' + esc(it.key) + '" aria-pressed="' + (on ? 'true' : 'false') + '">'
      + '<div class="sc-top"><span class="sc-tk">' + esc(it.ticker) + '</span><span class="sc-nm">' + esc(it.name) + (it.altName ? ' · ' + esc(it.altName) : '') + '</span><span class="sc-px">' + priceStr(it) + '</span></div>'
      + '<div class="sc-chips"><span class="sc-chip gold">' + esc(si.label) + '</span>' + (si.sub && si.sub !== '—' ? '<span class="sc-chip">' + esc(si.sub) + '</span>' : '')
      + (it.pick && it.pick.liqGrade ? '<span class="sc-chip">유동성 ' + esc(it.pick.liqGrade) + '</span>' : '')
      + (it.ckq && it.ckq.c ? '<span class="sc-chip">등락 ' + esc(it.ckq.c) + '</span>' : '') + '</div>'
      + '<div class="sc-reason">' + esc(reasonOf(it)) + '</div>'
      + '<div class="sc-caution">주의 · ' + esc(cautionOf(it)) + '</div></button>';
  }
  function modelBarsHtml(it) {
    var p = it.pick, c = it.ckq;
    if (p && p.model_split) {
      var defs = [['lgb', 'LightGBM'], ['xgb', 'XGBoost'], ['cat', 'CatBoost']];
      var ms = p.model_split, mx = 0;
      defs.forEach(function (d) { if (isNum(ms[d[0]])) mx = Math.max(mx, Math.abs(ms[d[0]])); });
      if (isNum(p.expected_20d_excess_pct)) mx = Math.max(mx, Math.abs(p.expected_20d_excess_pct / 100));
      var h = '';
      defs.forEach(function (d) {
        var v = isNum(ms[d[0]]) ? ms[d[0]] : null;
        var w = (v !== null && mx > 0) ? Math.max(4, Math.round(Math.abs(v) / mx * 100)) : 0;
        h += '<div class="mrow"><span class="mk">' + d[1] + '</span><span class="mtrack"><i class="' + (v !== null && v < 0 ? 'neg' : '') + '" style="width:' + w + '%"></i></span><span class="mv">' + (v !== null ? signed(v * 100, 2) : '—') + '</span></div>';
      });
      if (isNum(p.expected_20d_excess_pct)) h += '<div class="mrow"><span class="mk">앙상블 기대</span><span class="mtrack"><i class="ensfill" style="width:100%"></i></span><span class="mv">' + signed(p.expected_20d_excess_pct, 2) + '</span></div>';
      return h;
    }
    var h2 = '<div class="empty-note">이 종목은 AI 앙상블 상위 10 후보가 아니어서 3종 모델 예측 분해가 없습니다 — 숫자를 지어내지 않고 검색기 점수만 표시합니다.</div>';
    if (c) {
      var ws = parseFloat(c.ws) || 0, ts = parseFloat(c.ts) || 0;
      h2 += '<div class="mrow"><span class="mk">검색기 스윙점수</span><span class="mtrack"><i style="width:' + Math.max(4, Math.min(100, ws)) + '%"></i></span><span class="mv">' + esc(c.ws || '—') + '<small>' + esc(c.wst || '') + '</small></span></div>';
      if (c.ts) h2 += '<div class="mrow"><span class="mk">검색기 추세점수</span><span class="mtrack"><i style="width:' + Math.max(4, Math.min(100, ts)) + '%"></i></span><span class="mv">' + esc(c.ts || '—') + '<small>' + esc(c.tst || '') + '</small></span></div>';
    }
    return h2;
  }
  function featuresHtml() {
    var ai = state.ai;
    var tf = (ai && Array.isArray(ai.top_features)) ? ai.top_features : [];
    if (!tf.length) return '<div class="empty-note">특성 기여도(top_features)는 이 스냅샷에서 비어 있습니다 — 숫자를 지어내지 않고 모델별 예측 분해로 대신 설명합니다.</div>';
    var parsed = tf.slice(0, 6).map(function (f) {
      if (Array.isArray(f)) return { n: String(f[0]), v: Math.abs(parseFloat(f[1]) || 0) };
      var nm = (f && (f.feature || f.name || f.key)) || '—';
      var raw = (f && f.importance !== undefined) ? f.importance : (f && f.value !== undefined ? f.value : (f && f.contribution !== undefined ? f.contribution : f.weight));
      return { n: String(nm), v: Math.abs(parseFloat(raw) || 0) };
    });
    var fmx = Math.max.apply(null, parsed.map(function (x) { return x.v; }).concat([1e-9]));
    return parsed.map(function (x) {
      return '<div class="mrow"><span class="mk">' + esc(x.n) + '</span><span class="mtrack"><i style="width:' + Math.max(4, Math.round(x.v / fmx * 100)) + '%"></i></span><span class="mv">' + (x.v ? x.v.toFixed(4) : '0') + '</span></div>';
    }).join('');
  }
  function validationTableHtml() {
    var ai = state.ai; var val = (ai && ai.validation) || {}; var wf = val.WF || {}, se = val.SEALED || {};
    if (!wf.port && !se.port) return '<div class="empty-note">성적표 데이터를 불러오지 못했습니다.</div>';
    var wp = wf.port || {}, sp = se.port || {}, wt = wf.trade || {}, st = se.trade || {};
    return '<table class="htable"><thead><tr><th>지표</th><th>WF (워크포워드)</th><th>SEALED (봉인)</th></tr></thead><tbody>'
      + '<tr><td>총수익 배수</td><td>' + (isNum(wp.total) ? '×' + num(wp.total, 1) : '—') + '</td><td>' + (isNum(sp.total) ? '×' + num(sp.total, 2) : '—') + '</td></tr>'
      + '<tr><td>최대낙폭 MDD</td><td>' + (isNum(wp.mdd) ? signed(wp.mdd * 100, 1) : '—') + '</td><td>' + (isNum(sp.mdd) ? signed(sp.mdd * 100, 1) : '—') + '</td></tr>'
      + '<tr><td>승률</td><td>' + (isNum(wt.hit) ? pct(wt.hit) : '—') + '</td><td>' + (isNum(st.hit) ? pct(st.hit) : '—') + '</td></tr>'
      + '<tr><td>프로핏팩터</td><td>' + (isNum(wt.profit_factor) ? num(wt.profit_factor, 2) : '—') + '</td><td>' + (isNum(st.profit_factor) ? num(st.profit_factor, 2) : '—') + '</td></tr>'
      + '<tr><td>거래당 초과수익</td><td>' + (isNum(wt.excess_mean) ? signed(wt.excess_mean * 100, 3) : '—') + '</td><td>' + (isNum(st.excess_mean) ? signed(st.excess_mean * 100, 3) : '—') + '</td></tr>'
      + '<tr><td>거래 수</td><td>' + (isNum(wt.n) ? Math.round(wt.n).toLocaleString('en-US') + '건' : '—') + '</td><td>' + (isNum(st.n) ? Math.round(st.n).toLocaleString('en-US') + '건' : '—') + '</td></tr>'
      + '</tbody></table>';
  }

  function renderOverlay() {
    var mode = state.overlayMode;
    var k = $('ovKicker'), t = $('ovTitle'), inner = $('ovInner');
    if (!inner) return;
    var st = STYLES[state.style];
    if (mode === 'market') {
      var vd = verdictData(), r = state.rules, s = (r && r.summary) || {};
      k.textContent = 'MARKET REGIME · 시장 국면';
      t.textContent = '시장 국면 · 경계 ' + ((isNum(s.risk) && isNum(s.total)) ? s.risk + ' / ' + s.total : '—') + ' — ' + st.name;
      var html = '<div class="hcard"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:10px">'
        + '<span class="hlbl">AI 오늘의 결론</span><span class="pill ' + toneCls(state.tone) + '">' + esc(vd.zone) + '</span></div>'
        + '<div class="hnum gold" style="font-size:30px;line-height:1.3">' + esc(vd.headline.replace(/^AI 결론:\s*/, '')) + '</div>'
        + '<div class="htext" style="margin-top:8px">' + esc(vd.line1) + '<br>' + esc(vd.line2) + '</div>'
        + '<div style="margin-top:10px"><span class="pill gold">' + esc(st.name) + '</span> <span class="pill">' + esc(st.method) + '</span></div>'
        + '<div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap">'
        + '<button type="button" class="voicebig" data-act="voice-brief">🔊 AI 브리핑 듣기</button>'
        + '<button type="button" class="hbtn" data-act="open-stock">선택 종목 상세 보기 →</button></div></div>'
        + '<div class="hcard"><span class="hlbl" style="display:block;margin-bottom:10px">핵심 지표</span>' + kpiTilesHtml() + '</div>'
        + '<div class="hcard"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px"><span class="hlbl">규칙 상태판 5종</span><span class="hsub">기준일 ' + fmtDate(r && r.asOf) + ' · 생성 ' + esc((r && (r.generatedAtKst || stamp(r.generatedAt))) || '—') + '</span></div>'
        + '<div class="stockgrid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">' + rulesHtml() + '</div>'
        + '<div class="hsub" style="margin-top:10px">' + esc((s && s.basis) || '') + '</div></div>'
        + '<div class="disclaimer">참고 지표이며 투자 권유 아님 · 매수/매도 방향 신호가 아닙니다</div>';
      inner.innerHTML = html;
    } else if (mode === 'picks') {
      k.textContent = 'CATEGORY PICKS · 종류별 종목 선정';
      t.textContent = '종류별 종목 선정 — ' + st.name + ' 우선';
      var cat = state.categories || { cats: {}, items: {} };
      var order = state.style === 'stable' ? ['stable', 'trend', 'rebound'] : ['trend', 'rebound', 'stable'];
      var h2 = '<div class="hcard"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center">'
        + '<div class="htext"><b>' + esc(st.name) + '</b> · ' + esc(st.method) + '</div>'
        + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="voicebig" data-act="voice-brief">🔊 AI 브리핑 듣기</button><button type="button" class="hbtn" data-act="open-stock">선택 종목 상세 보기 →</button></div></div>'
        + '<div class="hsub" style="margin-top:8px">종목을 누르면 3D 홀로그램 패널과 옆방 종목 심층분석실이 즉시 그 종목으로 바뀝니다.</div></div>';
      order.forEach(function (ck) {
        var c = CATS[ck], keys = (cat.cats && cat.cats[ck]) || [];
        h2 += '<div class="hcard catblock"><div class="cathead"><span class="pill" style="border-color:' + c.color + ';color:' + c.color + '">' + esc(c.name) + '</span><span class="hsub">' + esc(c.tag) + (keys.length ? ' · ' + keys.length + '종' : '') + '</span></div>';
        if (!keys.length) h2 += '<div class="empty-note">' + (state.ai ? '해당 조건에 맞는 후보가 없습니다.' : 'AI 후보 데이터를 불러오지 못했습니다 — 숫자를 지어내지 않습니다.') + '</div>';
        else h2 += '<div class="stockgrid">' + keys.map(function (kk) { return stockCardHtml(cat.items[kk]); }).join('') + '</div>';
        h2 += '</div>';
      });
      h2 += '<div class="disclaimer">실데이터 기준 분류 · 참고 지표이며 투자 권유 아님</div>';
      inner.innerHTML = h2;
    } else {
      // stock (3D 차트 패널 · 메가 패널 · HUD 종목 상세 공용)
      var it = state.items[state.selected];
      if (!it) { inner.innerHTML = '<div class="hcard"><div class="htext">표시할 종목이 없습니다.</div></div>'; return; }
      var pick = it.pick, ck = it.ckq;
      k.textContent = 'STOCK DEEP-DIVE · 종목 심층분석';
      t.textContent = it.ticker + ' · ' + it.name + '  ' + priceStr(it);
      var chips = '';
      if (pick) {
        chips += '<span class="pill gold">AI ' + pick.rank + '위</span>';
        chips += '<span class="pill">기대 초과(20일) ' + signed(pick.expected_20d_excess_pct, 2) + '</span>';
        chips += '<span class="pill">과거 구간 적중률(vs SPY) ' + pct(pick.hist_hit_rate) + '</span>';
        chips += '<span class="pill">유동성 ' + esc(pick.liqGrade || '—') + (isNum(pick.dolvol20) ? ' · $' + Math.round(pick.dolvol20).toLocaleString('en-US') + 'M' : '') + '</span>';
        chips += '<span class="pill">AI 점수 ' + num(pick.score, 4) + ' <small style="font-weight:800">보정 전 순위용</small></span>';
      } else chips += '<span class="pill">AI 앙상블 상위 10 후보 아님</span>';
      if (it.cat) chips += '<span class="pill" style="border-color:' + CATS[it.cat].color + ';color:' + CATS[it.cat].color + '">' + esc(CATS[it.cat].name) + '</span>';
      if (ck) {
        chips += '<span class="pill">검색기 스윙 ' + esc(ck.ws || '—') + '점 · ' + esc(ck.wst || '—') + '</span>';
        if (ck.ts) chips += '<span class="pill">추세 ' + esc(ck.ts) + '점 · ' + esc(ck.tst || '—') + '</span>';
        if (ck.c) chips += '<span class="pill">등락 ' + esc(ck.c) + '</span>';
      }
      var h3 = '<div class="hcard"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">'
        + '<div><div class="hnum gold" style="font-size:38px">' + priceStr(it) + '</div><div class="hsub">' + (it.priceDate ? '가격 기준 ' + fmtDate(it.priceDate) + (it.priceSrc === 'ckq' ? ' · 검색기 종가' : ' · AI 스냅샷') : '가격 —') + (it.altName ? ' · ' + esc(it.altName) : '') + '</div></div>'
        + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="voicebig" data-act="voice-stock">🔊 종목 해설 듣기</button><button type="button" class="hbtn" data-act="voice-brief">🔊 AI 브리핑</button></div></div>'
        + '<div class="sc-chips" style="margin-top:12px">' + chips + '</div>'
        + '<div style="margin-top:10px">' + catTabsHtml(state.selected) + '</div></div>'
        + '<div class="hcard"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:baseline;margin-bottom:6px"><span class="hlbl">가격 추이 · 캔들 + MA20 / MA50 / MA200 (최근 120봉)</span><span class="hsub" id="ovBenchNote"></span></div>'
        + '<div class="chartwrap"><canvas id="ovChart" aria-label="가격 차트"></canvas><div class="charttip" id="ovTip"></div></div>'
        + '<div class="legend" id="ovLegend"></div>'
        + '<div class="htext" id="ovChartCap" style="margin-top:10px;font-size:17px"></div></div>'
        + '<div class="hrow">'
        + '<div class="hcard grow"><span class="hlbl" style="display:block;margin-bottom:8px">3종 모델 앙상블 예측 — 20거래일 SPY 대비 초과수익</span>' + modelBarsHtml(it)
        + '<div class="htext" id="ovModelCap" style="margin-top:10px;font-size:17px">' + esc(modelCaption(it)) + '</div></div>'
        + '<div class="hcard grow"><span class="hlbl" style="display:block;margin-bottom:8px">AI 판단 — 왜 이 종목인가 / 주의할 점</span>'
        + '<div class="htext" style="font-size:18px"><b>선정 이유</b> · ' + esc(reasonOf(it)) + '</div>'
        + '<div class="htext" style="font-size:17px;color:#ffcf9a;margin-top:6px"><b>주의할 점</b> · ' + esc(cautionOf(it)) + '</div>'
        + '<div class="htext" style="font-size:17px;margin-top:8px;color:#cfe0f4"><b>AI 결론(' + esc(st.name) + ')</b> · ' + esc(verdictData().headline) + '</div></div></div>'
        + '<div class="hrow">'
        + '<div class="hcard grow"><span class="hlbl" style="display:block;margin-bottom:8px">핵심 피처 기여도 (top_features)</span>' + featuresHtml() + '</div>'
        + '<div class="hcard grow"><span class="hlbl" style="display:block;margin-bottom:8px">워크포워드 · 봉인 성적표 (전체 모델 기준)</span>' + validationTableHtml() + '</div></div>'
        + '<div class="disclaimer">' + esc((state.ai && state.ai.disclaimer) || '참고 지표이며 투자 권유 아님') + '</div>';
      inner.innerHTML = h3;
      requestAnimationFrame(function () { drawOverlayChart(it); });
    }
  }
  function modelCaption(it) {
    var p = it.pick, c = it.ckq;
    if (p && p.model_split) {
      var defs = [['lgb', 'LightGBM'], ['xgb', 'XGBoost'], ['cat', 'CatBoost']];
      var pos = 0, bestName = '—', bestV = -Infinity, worstName = '—', worstV = Infinity;
      defs.forEach(function (d) {
        var v = p.model_split[d[0]]; if (!isNum(v)) return;
        if (v > 0) pos++;
        if (v > bestV) { bestV = v; bestName = d[1]; }
        if (v < worstV) { worstV = v; worstName = d[1]; }
      });
      return '3모델 중 ' + pos + '개가 플러스(+) 예측 — 가장 낙관적인 ' + bestName + ' ' + signed(bestV * 100, 2) + ', 가장 보수적인 ' + worstName + ' ' + signed(worstV * 100, 2) + '. 앙상블 기대 초과 ' + signed(p.expected_20d_excess_pct, 2) + '는 20거래일 SPY 대비 기준입니다.';
    }
    if (c) return '검색기 스윙점수 ' + (c.ws || '—') + '점(' + (c.wst || '—') + ')' + (c.ts ? ' · 추세점수 ' + c.ts + '점(' + (c.tst || '—') + ')' : '') + ' — AI 앙상블 예측은 상위 10 후보에만 산출됩니다.';
    return '—';
  }

  /* 오버레이 차트 (DOM 캔버스 · 고DPI · 호버 크로스헤어) */
  var ovChart = { it: null, hover: null, meta: null, W: 0, H: 0 };
  function drawOverlayChart(it) {
    var cv = $('ovChart'); if (!cv) return;
    var wrap = cv.parentElement;
    var cw = cv.clientWidth, ch = cv.clientHeight;
    if (cw < 60 || ch < 60) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    ovChart.W = cw; ovChart.H = ch; ovChart.it = it; ovChart.hover = null;
    drawOverlayChartNow();
    if (!cv.__bound) {
      cv.__bound = true;
      cv.addEventListener('pointermove', function (ev) {
        if (!ovChart.it || !ovChart.meta) return;
        var rect = cv.getBoundingClientRect();
        var x = ev.clientX - rect.left;
        var m = ovChart.meta, s0 = m.s0, N = m.N;
        var idx = Math.round(s0 + ((x - m.L) / (m.R - m.L)) * N - 0.5);
        idx = clamp(idx, s0, s0 + N - 1);
        ovChart.hover = idx;
        drawOverlayChartNow();
        var tip = $('ovTip'); if (!tip) return;
        var d = m.d.d;
        var dates = m.dates, o = d.ser.o || d.ser.c, hgh = d.ser.h || d.ser.c, low = d.ser.l || d.ser.c;
        tip.innerHTML = '<b>' + esc(dates[idx] || '') + '</b><br>시 ' + o[idx].toFixed(2) + ' · 고 ' + hgh[idx].toFixed(2) + '<br>저 ' + low[idx].toFixed(2) + ' · 종 ' + d.ser.c[idx].toFixed(2)
          + '<br>MA20 ' + (m.ma20[idx] != null ? m.ma20[idx].toFixed(2) : '—') + ' · MA50 ' + (m.ma50[idx] != null ? m.ma50[idx].toFixed(2) : '—');
        tip.style.display = 'block';
        var tx = x + 16; if (tx + 180 > cw) tx = x - 176; tip.style.left = Math.max(6, tx) + 'px'; tip.style.top = Math.max(6, ev.clientY - rect.top - 76) + 'px';
      });
      cv.addEventListener('pointerleave', function () { ovChart.hover = null; var tip = $('ovTip'); if (tip) tip.style.display = 'none'; drawOverlayChartNow(); });
    }
  }
  function drawOverlayChartNow() {
    var cv = $('ovChart'); if (!cv || !ovChart.it) return;
    var g = cv.getContext('2d'); var cw = ovChart.W, ch = ovChart.H;
    if (cw < 60) return;
    g.clearRect(0, 0, cw, ch);
    var it = ovChart.it;
    var fs = cw < 560 ? 12 : 15;
    var m = drawCandles(g, 0, 0, cw, ch, it, { fs: fs, bars: 120, cross: ovChart.hover });
    ovChart.meta = m;
    var lg = $('ovLegend'), cap = $('ovChartCap'), bn = $('ovBenchNote');
    if (!m) { if (lg) lg.innerHTML = ''; if (cap) cap.textContent = '차트 데이터를 불러오는 중이거나 불러오지 못했습니다 — 숫자를 지어내지 않습니다.'; return; }
    var last = m.last, v20 = m.ma20[m.ma20.length - 1], v50 = m.ma50[m.ma50.length - 1], v200 = m.ma200[m.ma200.length - 1];
    if (lg) lg.innerHTML = '<span><i style="background:#FFD684"></i>MA20 ' + (v20 != null ? v20.toFixed(2) : '—') + '</span>'
      + '<span><i style="background:#FF9A5C"></i>MA50 ' + (v50 != null ? v50.toFixed(2) : '—') + '</span>'
      + '<span><i style="background:#B9A8E8"></i>MA200 ' + (v200 != null ? v200.toFixed(2) : '—') + '</span>'
      + '<span><i style="background:#7fe3a8"></i>상승</span><span><i style="background:#ff8b7d"></i>하락</span>'
      + (m.d.bench ? '<span class="pill warn">QQQ 벤치마크 · 종목 일봉 미수록</span>' : '');
    if (bn) bn.textContent = m.d.bench ? ('⚠ ' + it.ticker + ' 종목 일봉은 검색기 데이터에 없어 QQQ를 대신 표시 — 종목 차트가 아닙니다') : '호버하면 봉별 시·고·저·종 표시';
    var rel = function (v) { return v == null ? null : (last / v - 1) * 100; };
    var r20 = rel(v20), r50 = rel(v50), r200 = rel(v200), segs = [];
    if (r20 != null) segs.push('20일선 ' + (r20 >= 0 ? '위(+' : '아래(') + r20.toFixed(1) + '%)');
    if (r50 != null) segs.push('50일선 ' + (r50 >= 0 ? '위(+' : '아래(') + r50.toFixed(1) + '%)');
    if (r200 != null) segs.push('200일선 ' + (r200 >= 0 ? '위(+' : '아래(') + r200.toFixed(1) + '%)');
    var trend;
    if (r20 != null && r50 != null) {
      if (r20 >= 0 && r50 >= 0) trend = '단기·중기 추세가 모두 살아 있는 추세 동행 구간입니다.';
      else if (r20 < 0 && r50 < 0) trend = '20·50일선 모두 아래인 반등 확인 전 분할 대기 구간입니다.';
      else if (r20 >= 0) trend = '20일선은 회복했지만 50일선은 아직 아래인 반등 초입입니다.';
      else trend = '20일선은 눌렸지만 50일선은 지키는 조정 구간입니다.';
    } else trend = '추세 판단에 필요한 이동평균 봉수가 부족합니다.';
    if (cap) cap.textContent = (m.d.bench ? (it.ticker + ' 종목 일봉은 검색기 데이터에 없어 같은 기간 QQQ(나스닥100) 벤치마크를 대신 표시합니다 — 종목 차트가 아닙니다. ') : '')
      + '최근 120봉 종가가 ' + segs.join(' · ') + ' — ' + trend;
  }

  function openOverlay(mode, panelId) {
    state.overlayOpen = true; state.overlayMode = mode || 'stock';
    playSfx('panel');
    renderOverlay();
    var ov = $('holoOverlay'); ov.classList.add('on'); ov.setAttribute('aria-hidden', 'false');
    var body = $('ovBody'); if (body) body.scrollTop = 0;
    updateVoiceUI();
  }
  function closeOverlay() {
    if (!state.overlayOpen) return;
    state.overlayOpen = false;
    playSfx('close');
    var ov = $('holoOverlay'); ov.classList.remove('on'); ov.setAttribute('aria-hidden', 'true');
    var tip = $('ovTip'); if (tip) tip.style.display = 'none';
    if (cam.dollyPanel) { cam.dollyPanel = null; var pose = orbitPose(); startTween(pose.pos, pose.look, 0.55); }
    updateVoiceUI();
  }

  /* ══════════════════════════════════════════════════════════════════════
     9. 카메라 · 패널 포커스 돌리 · 시점 복귀
     ══════════════════════════════════════════════════════════════════════ */
  function orbitPose() {
    var tx = P.x, ty = 1.32, tz = P.z;
    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var pos = new THREE.Vector3(tx + Math.sin(cam.yaw) * cp * cam.dist, ty + sp * cam.dist, tz + Math.cos(cam.yaw) * cp * cam.dist);
    pos.y = Math.max(0.5, Math.min(ROOM.h - 0.3, pos.y));
    var inMain = P.x < DOOR.x;
    // 문턱을 걸어 넘는 동안에는 카메라가 문 뒤(메인 쪽)에 그대로 머문다 — 옆방 안에서는 방 내부로 제한
    pos.x = clamp(pos.x, ROOM.xMin + 0.5, inMain ? 3.86 : ROOM.xDeepMax - 0.6);
    pos.z = clamp(pos.z, ROOM.zMin + 0.45, ROOM.zMax - 0.35);
    if (P.x >= DOOR.x) return { pos: pos, look: new THREE.Vector3(tx, ty + 0.07, tz) };
    return { pos: pos, look: new THREE.Vector3(tx - 0.5, ty + 0.05, tz - 0.12) };
  }
  function startTween(toPos, toLook, dur) {
    cam.tween = { fromPos: camera.position.clone(), fromLook: cam.look.clone(), toPos: toPos.clone(), toLook: toLook.clone(), t: 0, dur: dur || 0.55 };
  }
  function focusPanel(id) {
    var p = panels[id]; if (!p) return;
    var center = new THREE.Vector3(); p.mesh.getWorldPosition(center);
    var q = new THREE.Quaternion(); p.mesh.getWorldQuaternion(q);
    var normal = new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize();
    var half = Math.tan((camera.fov / 2) * DEG);
    var aspect = camera.aspect || 1.6;
    var vh = (p.h / 2) / half, vw = (p.w / 2) / (half * aspect);
    var dist = Math.max(vh, vw) * 1.12 + 0.06;
    dist = Math.min(dist, id === 'mega' ? 4.6 : 3.1);
    var toPos = center.clone().add(normal.multiplyScalar(dist));
    var inDeep = (id === 'mega') || (center.x > ROOM.xMainMax);
    toPos.x = clamp(toPos.x, inDeep ? 4.7 : -8.3, inDeep ? 11.5 : 3.5);
    toPos.y = clamp(toPos.y, 0.95, 3.9);
    toPos.z = clamp(toPos.z, -5.3, 6.0);
    cam.dollyPanel = id;
    startTween(toPos, center, 0.55);
    openOverlay(p.mesh.userData.mode || (id === 'market' ? 'market' : id === 'picks' ? 'picks' : 'stock'), id);
  }

  /* ══════════════════════════════════════════════════════════════════════
     10. 이동 · 충돌 · 도어
     ══════════════════════════════════════════════════════════════════════ */
  var SOLIDS = [
    { x1: -8.8, x2: -7.35, z1: -3.55, z2: -1.05 },  // 좌측 워크스테이션 1
    { x1: -8.8, x2: -7.35, z1: 1.05, z2: 3.55 },    // 좌측 워크스테이션 2
    { x1: 2.05, x2: 3.75, z1: -5.8, z2: -3.3 }      // 우측 워크스테이션
  ];
  var doorState = { open: 0, target: 0, vel: 0 };
  var doorLedMats = [];
  var doorColClosed = new THREE.Color(0xffb347), doorColOpen = new THREE.Color(0x7fe9d0);
  function easeSmooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function canStand(x, z) {
    var r = 0.30;
    if (x < DOOR.x - r) { // 메인 연구실
      if (x < ROOM.xMin + r + 0.05 || z < ROOM.zMin + r + 0.05 || z > ROOM.zMax - r - 0.05) return false;
    } else if (x <= DOOR.x + r) { // 파티션 벽 두께 구간 — 도어 통과만 허용
      if (Math.abs(z) > (DOOR.halfW - 0.38) || doorState.open < 0.72) return false;
    } else { // 옆방 종목 심층분석실
      if (x > 11.35 || z < ROOM.zMin + r + 0.05 || z > ROOM.zMax - r - 0.05) return false;
    }
    var dx = x - TABLE.x, dz = z - TABLE.z;
    if (dx * dx + dz * dz < 1.98 * 1.98) return false; // 중앙 콘솔
    for (var i = 0; i < SOLIDS.length; i++) {
      var s = SOLIDS[i];
      if (x > s.x1 - r && x < s.x2 + r && z > s.z1 - r && z < s.z2 + r) return false;
    }
    return true;
  }
  function updateDoor(dt) {
    if (state.doorHold > 0) state.doorHold = Math.max(0, state.doorHold - dt);
    var dxp = P.x - DOOR.x, dzp = P.z;
    // 넓힌 근접 트리거(±4.0m · 문폭 대비 +0.8m 여유) + 히스테리시스(열림 4.0 / 유지 2.8 · 문 폭 ±2.1 → ±2.9)
    var wantOpen = (Math.abs(dxp) < 4.0 && Math.abs(dzp) < 2.1);
    var keepOpen = (Math.abs(dxp) < 2.8 && Math.abs(dzp) < 2.9);
    var prevTarget = doorState.target;
    if (state.doorHold > 0) doorState.target = 1;
    else if (doorState.target > 0.5) doorState.target = keepOpen ? 1 : 0;
    else doorState.target = wantOpen ? 1 : 0;
    if (doorState.target !== prevTarget) playSfx('door', { open: doorState.target > 0.5 });
    // 임계 감쇠 스프링 (오버슈트·스냅 없음) — 저프레임에서도 안정하도록 서브스텝 적분
    var omega = doorState.target > 0.5 ? 5.2 : 4.2;
    var steps = Math.max(1, Math.ceil(dt / 0.016)), h = dt / steps;
    for (var i = 0; i < steps; i++) {
      var acc = omega * omega * (doorState.target - doorState.open) - 2 * omega * doorState.vel;
      doorState.vel += acc * h;
      doorState.open += doorState.vel * h;
    }
    if (doorState.open > 1) { doorState.open = 1; if (doorState.vel > 0) doorState.vel = 0; }
    if (doorState.open < 0) { doorState.open = 0; if (doorState.vel < 0) doorState.vel = 0; }
    if (doorState.target > 0.5 && Math.abs(1 - doorState.open) < 0.0012 && Math.abs(doorState.vel) < 0.003) { doorState.open = 1; doorState.vel = 0; }
    if (doorState.target < 0.5 && doorState.open < 0.0012 && Math.abs(doorState.vel) < 0.003) { doorState.open = 0; doorState.vel = 0; }
    var e = easeInOut(clamp(doorState.open, 0, 1));
    var dctl = DOOR.halfW / 2 + 0.005, dslide = DOOR.halfW + 0.17;
    if (doorL) doorL.position.z = -dctl - dslide * e;
    if (doorR) doorR.position.z = dctl + dslide * e;
    // 도어 상태 LED: 닫힘 앰버 → 열림 소프트 사이안/민트 · 이동 중 은은한 숨쉬기
    var ledK = easeSmooth(doorState.open);
    var tsec = performance.now() / 1000;
    var moving = Math.abs(doorState.vel);
    for (var li = 0; li < doorLedMats.length; li++) {
      var lm = doorLedMats[li];
      lm.color.copy(doorColClosed).lerp(doorColOpen, ledK);
      lm.color.multiplyScalar(1 + 0.14 * Math.sin(tsec * 3.0) * Math.min(1, moving * 6 + 0.25));
    }
  }

  /* ── 리깅 v3 옵티머스 애니메이션 — Idle / Walk / Run 인플레이스 클립 + 0.2s 크로스페이드 ──
     · 클립 자체 속도(보폭)에 맞춰 이동 속도를 동기화 → 발 미끄러짐 0
       Walk 1.79 m/s (클립 1.033s) · Run 4.75 m/s (클립 0.70s) — Shift/조이스틱 풀은 Run 3.80 m/s 로 timeScale 0.80 */
  var WALK_CLIP_SPEED = 1.79, RUN_CLIP_SPEED = 4.75, WALK_SPEED = 1.79, RUN_SPEED = 3.80;
  var optAnim = null;
  function setOptAnim(name, fade) {
    var oa = optAnim; if (!oa || !oa.mixer || oa.current === name) return;
    var next = oa.actions[name]; if (!next) return;
    var prev = oa.actions[oa.current];
    next.enabled = true; next.setEffectiveTimeScale(1); next.setEffectiveWeight(1); next.time = 0; next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, fade || 0.2, false);
    else next.fadeIn(fade || 0.2);
    oa.current = name; oa.stepIdx = -1;
  }
  function updatePlayer(dt) {
    var ix = 0, iz = 0;
    if (!state.overlayOpen) {
      if (keys['KeyW'] || keys['ArrowUp']) iz += 1;
      if (keys['KeyS'] || keys['ArrowDown']) iz -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) ix += 1;
      if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
      if (joy.active) { ix += joy.dx; iz += -joy.dy; }
    }
    var mag = Math.hypot(ix, iz);
    var moving = mag > 0.08;
    var sprint = !!(keys['ShiftLeft'] || keys['ShiftRight'] || (joy.active && Math.hypot(joy.dx, joy.dy) > 0.92));
    var spd = sprint ? RUN_SPEED : WALK_SPEED;
    var vx = 0, vz = 0, actualSpeed = 0;
    if (moving) {
      mag = Math.min(1, mag); ix /= (Math.hypot(ix, iz) || 1); iz /= (Math.hypot(ix, iz) || 1);
      // 카메라 기준 방향 (yaw)
      var fwdX = -Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw);
      var rightX = Math.cos(cam.yaw), rightZ = -Math.sin(cam.yaw);
      vx = (fwdX * iz + rightX * ix) * spd * mag;
      vz = (fwdZ * iz + rightZ * ix) * spd * mag;
      // 축 분리 충돌 (벽 미끄러짐)
      var ox = P.x, oz = P.z;
      var nx = P.x + vx * dt, nz = P.z + vz * dt;
      if (canStand(nx, P.z)) P.x = nx;
      if (canStand(P.x, nz)) P.z = nz;
      actualSpeed = dt > 0 ? Math.hypot(P.x - ox, P.z - oz) / dt : 0;
      // 부드러운 회전 감김(턴 댐핑) — 모델이 실제로 걷는 방향을 향한다
      if (Math.hypot(vx, vz) > 0.001) {
        var want = Math.atan2(vx, vz);
        P.heading = angLerp(P.heading, want, Math.min(1, dt * (sprint ? 11 : 9)));
      }
    }
    P.speed += ((moving ? 1 : 0) - P.speed) * Math.min(1, dt * 8);
    if (optimusGroup) {
      optimusGroup.position.set(P.x, 0, P.z);
      optimusGroup.rotation.y = P.heading;
    }
    // 리깅 클립 상태 전이 (Idle ↔ Walk ↔ Run) — 실제 이동 속도로 timeScale 동기 → 발 미끄러짐 0
    if (optAnim && optAnim.mixer) {
      var wantClip = (moving && actualSpeed > 0.10) ? (sprint ? 'Run' : 'Walk') : 'Idle';
      setOptAnim(wantClip, wantClip === 'Idle' ? 0.24 : 0.20);
      var act = optAnim.actions[optAnim.current];
      if (act) {
        if (optAnim.current === 'Walk') act.setEffectiveTimeScale(clamp(actualSpeed / WALK_CLIP_SPEED, 0.30, 1.60));
        else if (optAnim.current === 'Run') act.setEffectiveTimeScale(clamp(actualSpeed / RUN_CLIP_SPEED, 0.30, 1.40));
        else act.setEffectiveTimeScale(1);
        // 발걸음 SFX — 클립의 반주기(한 발짝) 교차마다
        if (optAnim.current !== 'Idle') {
          var half = (optAnim.clipLen[optAnim.current] || 1) * 0.5;
          var stepIdx = Math.floor((act.time % (half * 2)) / half);
          if (optAnim.stepIdx !== undefined && optAnim.stepIdx >= 0 && stepIdx !== optAnim.stepIdx) playSfx('step', { sprint: optAnim.current === 'Run' });
          optAnim.stepIdx = stepIdx;
        }
      }
      P.phase += dt * (optAnim.current === 'Run' ? 9.0 : optAnim.current === 'Walk' ? 6.1 : 0) * Math.max(0.35, actualSpeed / (sprint ? RUN_SPEED : WALK_SPEED) || 0.35);
    } else if (optimus) {
      // 폴백 (클립이 없는 GLB 로딩 실패 시에만) — 아주 약한 호흡
      var t = performance.now() / 1000;
      optimus.position.y = baseOptY + Math.sin(t * 1.7) * 0.006 * P.speed;
    }
    if (blobShadow) { blobShadow.material.opacity = 0.9 - 0.10 * Math.sin(P.phase * 2) * P.speed; }
  }
  var baseOptY = 0;
  function setBaseOptY(v) { baseOptY = v; }

  function updateCamera(dt) {
    if (cam.tween) {
      var tw = cam.tween; tw.t += dt;
      var u = clamp(tw.t / tw.dur, 0, 1), e = easeOutCubic(u);
      camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
      cam.look.lerpVectors(tw.fromLook, tw.toLook, e);
      if (u >= 1) cam.tween = null;
      camera.lookAt(cam.look);
      return;
    }
    var pose = orbitPose();
    var k = 1 - Math.exp(-dt * 9);
    camera.position.lerp(pose.pos, k);
    cam.look.lerp(pose.look, k);
    camera.lookAt(cam.look);
  }

  function updateWorld(dt) {
    var t = performance.now() / 1000;
    // 지구 자전 + 구름층 독립 회전
    if (earth) {
      earth.userData.mesh.rotation.y += dt * 0.055;
      earth.userData.cloud.rotation.y += dt * 0.075;
    }
    // 서버 LED 점등
    for (var i = 0; i < ledBlinkers.length; i++) {
      var b = ledBlinkers[i];
      b.mat.opacity = b.base * (0.42 + 0.58 * (0.5 + 0.5 * Math.sin(t * b.sp + b.ph)));
    }
    // 옵티머스 리깅 클립 진행 (AnimationMixer)
    if (optAnim && optAnim.mixer) optAnim.mixer.update(dt);
    // 글리프/코어: 회전 · 부유 · 발화 맥동
    if (core) {
      core.lattice.rotation.y += dt * 0.18; core.lattice.rotation.x += dt * 0.05;
      core.lattice2.rotation.y -= dt * 0.12; core.lattice2.rotation.z += dt * 0.08;
      core.points.rotation.y += dt * 0.18; core.points.rotation.x += dt * 0.05;
      for (var r = 0; r < core.rings.length; r++) {
        var rr = core.rings[r];
        rr.m.rotation.x += rr.sx * dt; rr.m.rotation.y += rr.sy * dt; rr.m.rotation.z += rr.sz * dt;
      }
      if (core.nodes) { core.nodes.rotation.y -= dt * 0.16; core.nodes.rotation.z += dt * 0.05; }
      if (core.dust) { core.dust.rotation.y += dt * 0.09; core.dust.position.y = Math.sin(t * 0.6) * 0.06; }
      var pulse = 1 + 0.022 * Math.sin(t * 1.9);
      if (speech.active) pulse += 0.07 * (0.5 + 0.5 * Math.sin(t * 8.5));
      core.group.scale.setScalar(pulse);
      core.group.position.y = 2.14 + Math.sin(t * 1.25) * 0.035;
      var flick = 0.5 + 0.5 * Math.sin(t * 1.6);
      if (core.halo1) core.halo1.mat.opacity = core.halo1.base * (0.86 + 0.14 * flick) + (speech.active ? 0.08 : 0);
      if (core.halo2) core.halo2.mat.opacity = core.halo2.base * (0.84 + 0.16 * Math.sin(t * 1.1 + 1)) + (speech.active ? 0.06 : 0);
      if (core.halo3) core.halo3.mat.opacity = core.halo3.base * (0.85 + 0.15 * Math.sin(t * 0.8 + 2));
      core.light.intensity = 2.50 + (speech.active ? 0.55 * (0.5 + 0.5 * Math.sin(t * 8.5)) : 0.16 * Math.sin(t * 1.6));
      if (core.streak) core.streak.mat.opacity = core.streak.base * (0.88 + 0.12 * Math.sin(t * 1.25)) + (speech.active ? 0.03 : 0);
    }
    // 홀로그램 패널 마감: 미세 스캔라인·플리커·테두리 시머 시간
    for (var hm = 0; hm < HOLO_PANEL_MATS.length; hm++) HOLO_PANEL_MATS[hm].uniforms.uTime.value = t;
    // 패널 부유
    for (var id in panels) {
      var pn = panels[id];
      if (id !== 'mega') pn.mesh.position.y = pn.baseY + Math.sin(t * 0.85 + pn.bob) * 0.028;
    }
    // 주기적(1초) 저빈도 패널 텍스처 갱신 — 데이터가 없거나 로딩 중일 때만 상태 메시지 갱신
    panelTick += dt;
    if (panelTick > 1.6) { panelTick = 0; }
  }

  /* ══════════════════════════════════════════════════════════════════════
     10.5 Web Audio API 절차 사운드 엔진 (외부 MP3 0 · 첫 제스처 언락)
     · BGM: 딥 우주선 캐빈 드론 + 천천히 호흡하는 에어리 패드 + 미약한 공기 소음
     · SFX: 슬라이딩 도어 스우시 · 홀로그램 패널 차임 · 옵티머스 발걸음 · UI 틱
     ══════════════════════════════════════════════════════════════════════ */
  var audio = { ctx: null, master: null, bgm: null, sfx: null, bgmBus: null, noiseBuf: null, muted: true, unlocked: false, userSet: false };
  function audioLoadPref() {
    try { var v = localStorage.getItem('ckq_lab_audio'); if (v === '1') { audio.muted = false; audio.userSet = true; } else if (v === '0') { audio.muted = true; audio.userSet = true; } } catch (e) { }
  }
  function audioSavePref() { try { localStorage.setItem('ckq_lab_audio', audio.muted ? '0' : '1'); } catch (e) { } }
  function audioIcon() {
    var b = $('btnAudio'); if (!b) return;
    var on = audio.unlocked && !audio.muted;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', on ? '사운드 끄기' : '사운드 켜기');
    var ic = $('audioIcon'); if (ic) ic.textContent = on ? '🔊' : '🔇';
  }
  function audioApplyMute() {
    if (!audio.ctx || !audio.master) return;
    var t = audio.ctx.currentTime;
    audio.master.gain.cancelScheduledValues(t);
    audio.master.gain.setTargetAtTime(audio.muted ? 0.0001 : 1, t, 0.12);
  }
  function buildNoiseBuffer(ctx) {
    var len = Math.floor(ctx.sampleRate * 2), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) { var w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2 + w * 0.25; }
    return buf;
  }
  function startAmbient() {
    var ctx = audio.ctx, t = ctx.currentTime;
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(audio.bgm); audio.bgmBus = bus;
    audio.bgm.gain.setValueAtTime(0.0001, t);
    audio.bgm.gain.exponentialRampToValueAtTime(0.11, t + 3.0);
    // 1) 딥 캐빈 드론 (로우패스 + 느린 숨결 LFO)
    var droneLp = ctx.createBiquadFilter(); droneLp.type = 'lowpass'; droneLp.frequency.value = 190; droneLp.Q.value = 0.7;
    var droneMix = ctx.createGain(); droneMix.gain.value = 0.55;
    droneMix.connect(droneLp); droneLp.connect(bus);
    [[55, 'sine', 1.0, 0], [82.41, 'sine', 0.5, -5], [110, 'triangle', 0.22, 4], [164.81, 'sine', 0.12, -7]].forEach(function (d) {
      var o = ctx.createOscillator(); o.type = d[1]; o.frequency.value = d[0]; o.detune.value = d[3];
      var g = ctx.createGain(); g.gain.value = d[2];
      o.connect(g); g.connect(droneMix); o.start(t);
    });
    var lfo1 = ctx.createOscillator(); lfo1.frequency.value = 0.055;
    var lfo1g = ctx.createGain(); lfo1g.gain.value = 55;
    lfo1.connect(lfo1g); lfo1g.connect(droneLp.frequency); lfo1.start(t);
    // 2) 에어리 호흡 패드
    var padLp = ctx.createBiquadFilter(); padLp.type = 'lowpass'; padLp.frequency.value = 520; padLp.Q.value = 0.5;
    var padGain = ctx.createGain(); padGain.gain.value = 0.16;
    padLp.connect(padGain); padGain.connect(bus);
    [[220, 'sawtooth', -6], [277.18, 'sawtooth', 5], [329.63, 'triangle', 0]].forEach(function (p) {
      var o = ctx.createOscillator(); o.type = p[1]; o.frequency.value = p[0]; o.detune.value = p[2];
      var g = ctx.createGain(); g.gain.value = 0.18;
      o.connect(g); g.connect(padLp); o.start(t);
    });
    var padLfo = ctx.createOscillator(); padLfo.frequency.value = 0.07;
    var padLfoG = ctx.createGain(); padLfoG.gain.value = 0.085;
    padLfo.connect(padLfoG); padLfoG.connect(padGain.gain); padLfo.start(t);
    // 3) 미약한 캐빈 공기 소음
    var air = ctx.createBufferSource(); air.buffer = audio.noiseBuf; air.loop = true;
    var airBp = ctx.createBiquadFilter(); airBp.type = 'bandpass'; airBp.frequency.value = 380; airBp.Q.value = 0.5;
    var airG = ctx.createGain(); airG.gain.value = 0.06;
    air.connect(airBp); airBp.connect(airG); airG.connect(bus); air.start(t);
  }
  function audioUnlock() {
    if (audio.unlocked) { if (audio.ctx && audio.ctx.state === 'suspended') { try { audio.ctx.resume(); } catch (e) { } } return; }
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      var ctx = new AC();
      audio.ctx = ctx;
      audio.master = ctx.createGain(); audio.master.gain.value = audio.muted ? 0.0001 : 1; audio.master.connect(ctx.destination);
      audio.bgm = ctx.createGain(); audio.bgm.gain.value = 0.0001; audio.bgm.connect(audio.master);
      audio.sfx = ctx.createGain(); audio.sfx.gain.value = 0.9; audio.sfx.connect(audio.master);
      audio.noiseBuf = buildNoiseBuffer(ctx);
      startAmbient();
      audio.unlocked = true;
      if (!audio.userSet) audio.muted = false; // 첫 제스처 언락 — 사용자가 명시적으로 끈 적 없으면 조용히 켬
      audioApplyMute();
      audioIcon();
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { } }
    } catch (e) { if (window.console) console.warn('audio init skipped:', e && e.message); }
  }
  function playSfx(name, opt) {
    if (!audio.ctx || audio.muted || audio.ctx.state === 'suspended') return;
    var ctx = audio.ctx, t = ctx.currentTime, sfx = audio.sfx, o = opt || {};
    try {
      if (name === 'door') {
        var open = o.open !== false, dur = open ? 0.75 : 0.85;
        // 공압/자기 슬라이드 스우시 (필터드 노이즈 스윕)
        var n = ctx.createBufferSource(); n.buffer = audio.noiseBuf; n.loop = true;
        var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
        bp.frequency.setValueAtTime(open ? 320 : 1500, t);
        bp.frequency.exponentialRampToValueAtTime(open ? 1500 : 300, t + dur * 0.8);
        var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.09);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        n.connect(bp); bp.connect(g); g.connect(sfx); n.start(t); n.stop(t + dur + 0.05);
        // 저역 자기 스윕
        var so = ctx.createOscillator(); so.type = 'sine';
        so.frequency.setValueAtTime(open ? 74 : 150, t);
        so.frequency.exponentialRampToValueAtTime(open ? 140 : 70, t + dur * 0.7);
        var sg = ctx.createGain(); sg.gain.setValueAtTime(0.0001, t);
        sg.gain.exponentialRampToValueAtTime(0.10, t + 0.10); sg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9);
        so.connect(sg); sg.connect(sfx); so.start(t); so.stop(t + dur);
      } else if (name === 'panel' || name === 'close') {
        // 정제된 유리질 홀로그램 차임
        var base = name === 'panel' ? 1318.5 : 1174.7, up = name === 'panel';
        [[1, 0.10, 0], [1.5, 0.07, 0.05], [2.0, 0.05, 0.09]].forEach(function (p) {
          var osc = ctx.createOscillator(); osc.type = 'sine';
          osc.frequency.setValueAtTime(base * p[0], t + p[2]);
          if (!up) osc.frequency.exponentialRampToValueAtTime(base * p[0] * 0.75, t + p[2] + 0.18);
          var cg = ctx.createGain(); cg.gain.setValueAtTime(0.0001, t + p[2]);
          cg.gain.exponentialRampToValueAtTime(p[1], t + p[2] + 0.012);
          cg.gain.exponentialRampToValueAtTime(0.0001, t + p[2] + 0.28);
          osc.connect(cg); cg.connect(sfx); osc.start(t + p[2]); osc.stop(t + p[2] + 0.32);
        });
        var tn = ctx.createBufferSource(); tn.buffer = audio.noiseBuf;
        var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4200;
        var tg = ctx.createGain(); tg.gain.setValueAtTime(0.09, t); tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        tn.connect(hp); hp.connect(tg); tg.connect(sfx); tn.start(t); tn.stop(t + 0.08);
      } else if (name === 'step') {
        // 부드러운 감쇠 기계식/고무 발걸음
        var vol = o.sprint ? 0.075 : 0.055;
        var th = ctx.createOscillator(); th.type = 'sine';
        th.frequency.setValueAtTime(o.sprint ? 86 : 76, t); th.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        var thg = ctx.createGain(); thg.gain.setValueAtTime(0.0001, t); thg.gain.exponentialRampToValueAtTime(vol, t + 0.008); thg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        th.connect(thg); thg.connect(sfx); th.start(t); th.stop(t + 0.18);
        var sn = ctx.createBufferSource(); sn.buffer = audio.noiseBuf;
        var lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 260;
        var sg2 = ctx.createGain(); sg2.gain.setValueAtTime(vol * 0.7, t); sg2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
        sn.connect(lp2); lp2.connect(sg2); sg2.connect(sfx); sn.start(t); sn.stop(t + 0.1);
      } else if (name === 'tick') {
        var to = ctx.createOscillator(); to.type = 'sine'; to.frequency.setValueAtTime(1180, t);
        var tog = ctx.createGain(); tog.gain.setValueAtTime(0.0001, t); tog.gain.exponentialRampToValueAtTime(0.05, t + 0.004); tog.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        to.connect(tog); tog.connect(sfx); to.start(t); to.stop(t + 0.07);
      }
    } catch (e) { }
  }

  /* ══════════════════════════════════════════════════════════════════════
     11. 입력 · 레이캐스트 · 바인딩
     ══════════════════════════════════════════════════════════════════════ */
  function pointerToNDC(ev) {
    var rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }
  function pickAt(ev, list) {
    pointerToNDC(ev);
    raycaster.setFromCamera(pointerNDC, camera);
    var hits = raycaster.intersectObjects(list || clickables, false);
    return hits && hits.length ? hits[0].object : null;
  }
  var drag = { down: false, x: 0, y: 0, moved: 0, id: null, t: 0, tgt: null };
  function bindCanvasInput() {
    var el = renderer.domElement;
    el.addEventListener('pointerdown', function (ev) {
      if (state.overlayOpen) return;
      drag.down = true; drag.x = ev.clientX; drag.y = ev.clientY; drag.moved = 0; drag.id = ev.pointerId; drag.t = performance.now(); drag.tgt = null;
      if (ev.target && ev.target.setPointerCapture) { try { el.setPointerCapture(ev.pointerId); } catch (e) { } }
      drag.tgt = pickAt(ev);
    });
    el.addEventListener('pointermove', function (ev) {
      if (state.overlayOpen) return;
      if (drag.down && drag.id === ev.pointerId) {
        var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        drag.x = ev.clientX; drag.y = ev.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
        if (!cam.tween && !cam.dollyPanel) {
          cam.yaw -= dx * 0.0052;
          cam.pitch = clamp(cam.pitch + dy * 0.0038, 0.02, 1.05);
        }
      } else {
        var h = pickAt(ev);
        el.style.cursor = h ? 'pointer' : 'grab';
      }
    });
    function up(ev) {
      if (drag.id !== ev.pointerId) return;
      var wasDown = drag.down; drag.down = false;
      if (!wasDown || state.overlayOpen) return;
      var dtms = performance.now() - drag.t;
      if (drag.moved < 8 && dtms < 600) {
        var obj = pickAt(ev) || drag.tgt;
        if (obj && obj.userData) {
          if (obj.userData.coreId === 'core') { toggleBriefingSpeech(); }
          else if (obj.userData.panelId) { focusPanel(obj.userData.panelId); }
        }
      }
    }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', function () { drag.down = false; });
    el.addEventListener('wheel', function (ev) {
      if (state.overlayOpen) return;
      ev.preventDefault();
      cam.dist = clamp(cam.dist + ev.deltaY * 0.0022, 2.5, 6.0);
    }, { passive: false });
  }
  function bindJoystick() {
    var joyEl = $('joy'), knob = $('joyKnob');
    if (!joyEl) return;
    function joyR() { var rr = joyEl.getBoundingClientRect(); return Math.max(18, rr.width * 0.36); }
    function setKnob(dx, dy) {
      joy.dx = dx; joy.dy = dy;
      if (knob) knob.style.transform = 'translate(' + (dx * joyR()) + 'px,' + (dy * joyR()) + 'px)';
    }
    joyEl.addEventListener('pointerdown', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      joy.active = true; joy.id = ev.pointerId;
      try { joyEl.setPointerCapture(ev.pointerId); } catch (e) { }
      var r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = joyR();
      setKnob(clamp((ev.clientX - cx) / R, -1, 1), clamp((ev.clientY - cy) / R, -1, 1));
    });
    joyEl.addEventListener('pointermove', function (ev) {
      if (!joy.active || joy.id !== ev.pointerId) return;
      ev.preventDefault(); ev.stopPropagation();
      var r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = joyR();
      var dx = clamp((ev.clientX - cx) / R, -1, 1), dy = clamp((ev.clientY - cy) / R, -1, 1);
      var m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
      setKnob(dx, dy);
    });
    function end(ev) { if (joy.id === ev.pointerId) { joy.active = false; joy.id = null; setKnob(0, 0); } }
    joyEl.addEventListener('pointerup', end); joyEl.addEventListener('pointercancel', end);
    window.addEventListener('touchstart', function () { document.body.classList.add('touch'); }, { passive: true, once: true });
    function maybeTouch() { if (window.innerWidth <= 900 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) document.body.classList.add('touch'); else document.body.classList.remove('touch'); }
    maybeTouch();
    window.addEventListener('resize', maybeTouch);
  }
  function bindUI() {
    // 사운드 토글 + 첫 제스처 언락 (iPhone Safari 안전)
    var ab = $('btnAudio');
    if (ab) ab.addEventListener('click', function () {
      if (!audio.unlocked) { audio.userSet = true; audio.muted = false; audioUnlock(); }
      else { audio.muted = !audio.muted; audio.userSet = true; audioApplyMute(); }
      audioIcon(); audioSavePref(); playSfx('tick');
    });
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (evn) {
      window.addEventListener(evn, function (ev) {
        if (ev && ev.target && ev.target.closest && ev.target.closest('#btnAudio')) return;
        if (!audio.unlocked) { audioUnlock(); }
        else if (audio.ctx && audio.ctx.state === 'suspended') { try { audio.ctx.resume(); } catch (e) { } }
      }, { passive: true });
    });
    var seg = $('styleSeg');
    if (seg) seg.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.stylebtn') : null;
      if (!b) return; setStyle(b.getAttribute('data-style'), true);
    });
    var badge = $('tickerBadge'); if (badge) badge.addEventListener('click', function () { if (state.items[state.selected]) openOverlay('stock'); });
    var bd = $('btnDetail'); if (bd) bd.addEventListener('click', function () { openOverlay('stock'); });
    var bb = $('btnBrief'); if (bb) bb.addEventListener('click', function () { toggleBriefingSpeech(); });
    var oc = $('ovClose'); if (oc) oc.addEventListener('click', closeOverlay);
    var oe = $('ovEscHint'); if (oe) oe.addEventListener('click', closeOverlay);
    var inner = $('ovInner');
    if (inner) inner.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
      if (!t) return;
      var act = t.getAttribute('data-act');
      if (act === 'voice-brief') toggleBriefingSpeech();
      else if (act === 'voice-stock') toggleStockSpeech();
      else if (act === 'pick') { var k = t.getAttribute('data-key'); if (k) selectStock(k); }
      else if (act === 'open-stock') openOverlay('stock');
      else if (act === 'close') closeOverlay();
    });
    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { if (state.overlayOpen) { closeOverlay(); return; } }
      if (state.overlayOpen) return;
      keys[ev.code] = true;
      if (ev.code === 'Space') { ev.preventDefault(); }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(ev.code) >= 0) ev.preventDefault();
      if (ev.code === 'Space') toggleBriefingSpeech();
      if (ev.code === 'KeyE') { var it = state.items[state.selected]; if (it) speakText(buildStockSpeech(it), 'stock'); }
    });
    window.addEventListener('keyup', function (ev) { keys[ev.code] = false; });
    window.addEventListener('blur', function () { keys = {}; });
    window.addEventListener('pagehide', function () { try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { } });
    var rt = 0;
    window.addEventListener('resize', function () {
      clearTimeout(rt); rt = setTimeout(function () { resize(); if (state.overlayOpen) renderOverlay(); }, 140);
    });
  }

  /* ══════════════════════════════════════════════════════════════════════
     12. 데이터 로딩
     ══════════════════════════════════════════════════════════════════════ */
  function loadRules() {
    return fetch('../data/rules_state.json', { cache: 'no-store' })
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function (d) {
        if (!d || !Array.isArray(d.rules)) throw new Error('rules missing');
        state.rules = d; state.rulesById = {};
        d.rules.forEach(function (r) { state.rulesById[r.id] = r; });
        state.tone = marketTone(); setCoreTone(state.tone);
        refreshPanels(); if (state.overlayOpen) renderOverlay();
      })
      .catch(function () { state.rules = null; state.rulesById = {}; updateHud(); });
  }
  function loadAI() {
    return fetch('../data/ai_latest.json', { cache: 'no-store' })
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function (d) {
        if (!d || !Array.isArray(d.picks)) throw new Error('ai missing');
        state.ai = d;
        rebuildCatalog(false);
        refreshPanels(); if (state.overlayOpen) renderOverlay();
      })
      .catch(function () { state.ai = null; updateHud(); });
  }
  function ensureCkq() {
    if (state.ckq || state.ckqLoading || state.ckqFailed) return;
    state.ckqLoading = true;
    var sc = document.createElement('script'); sc.src = '../../hq/ckq_market.js'; sc.async = true;
    sc.onload = function () {
      state.ckqLoading = false;
      var m = window.CKQ_MARKET || {}, scan = window.CKQ_SCAN || {};
      var tickers = scan.tickers || m.tickers || {};
      if (!tickers || !Object.keys(tickers).length) { state.ckqFailed = true; refreshPanels(); return; }
      state.ckq = { asOf: m.asOf || scan.asOf || null, fg: m.fg || null, qqq: m.qqq || null, tickers: tickers };
      rebuildCatalog(false);
      refreshPanels(); if (state.overlayOpen) renderOverlay();
    };
    sc.onerror = function () { state.ckqLoading = false; state.ckqFailed = true; refreshPanels(); };
    document.head.appendChild(sc);
  }
  function ensureMarket() {
    if (state.marketLoaded || state.marketLoading || state.marketFailed) return;
    state.marketLoading = true;
    var sc = document.createElement('script'); sc.src = '../../scripts/data.js'; sc.async = true;
    sc.onload = function () {
      state.marketLoading = false; state.marketLoaded = true;
      // 기본 선택이 차트 없는 종목이면, 차트가 있는 종목으로 자동 전환 (AAI 후보 차트는 QQQ 폴백 안내)
      if (state.selected && !hasSeries(state.selected)) {
        var cat0 = state.categories || buildCatalog();
        var order0 = state.style === 'stable' ? ['stable', 'trend', 'rebound'] : ['trend', 'rebound', 'stable'];
        var done = false;
        for (var oi = 0; oi < order0.length && !done; oi++) {
          var ks = cat0.cats[order0[oi]] || [];
          for (var ki = 0; ki < ks.length; ki++) { if (hasSeries(ks[ki])) { state.selected = ks[ki]; done = true; break; } }
        }
      }
      rebuildCatalog(false);
      refreshPanels(); if (state.overlayOpen) renderOverlay();
    };
    sc.onerror = function () { state.marketLoading = false; state.marketFailed = true; refreshPanels(); };
    document.head.appendChild(sc);
  }

  /* ══════════════════════════════════════════════════════════════════════
     13. 초기화 · 렌더 루프
     ══════════════════════════════════════════════════════════════════════ */
  function resize() {
    if (!renderer || !camera) return;
    var w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    // 가로 우선 구도: 가로는 표준 50°, 세로는 시야를 넓혀 기능 유지
    camera.fov = (w / h < 0.9) ? 64 : 50;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    if (panelResize) panelResize(w, h);
  }
  var panelResize = null;
  var lastT = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    var t = now / 1000;
    var dt = Math.min(0.1, lastT ? t - lastT : 0.016); lastT = t;
    updateDoor(dt);
    updatePlayer(dt);
    updateCamera(dt);
    updateWorld(dt);
    renderer.render(scene, camera);
    frameCount++;
  }

  /* ── 시네마틱 피니싱: 128×128 필름 그레인을 CSS 변수로 1회 주입 (3D 패스 0 · GPU 텍스처 0) ── */
  function initGrade() {
    try {
      var c = document.createElement('canvas'); c.width = c.height = 128; var g = c.getContext('2d');
      var img = g.createImageData(128, 128), d = img.data, sd = 90210;
      for (var i = 0; i < d.length; i += 4) {
        sd = (sd * 16807) % 2147483647; var v = Math.floor((sd / 2147483647) * 255);
        d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      document.documentElement.style.setProperty('--grain', 'url(' + c.toDataURL('image/png') + ')');
      window.__gradeOn = true;
    } catch (e) { window.__gradeOn = false; }
  }

  function init() {
    initGrade();
    audioLoadPref(); audioIcon();
    var saved = safeGet(); if (saved && STYLES[saved]) state.style = saved;
    state.tone = 'amber';

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.80;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    var stage = $('stage'); stage.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('webglcontextlost', function (ev) {
      ev.preventDefault(); // 컨텍스트 복구 허용
      window.__ctxLost = (window.__ctxLost || 0) + 1;
    }, false);
    renderer.domElement.addEventListener('webglcontextrestored', function () {
      for (var pid2 in panels) panels[pid2].tex.needsUpdate = true;
      refreshPanels();
    }, false);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 220);
    camera.position.set(3.85, 1.95, 5.92);
    clock = new THREE.Clock();

    // PMREM 스튜디오 환경 반사
    try {
      var pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      var envTex = makeEnvTexture();
      var envRT = pmrem.fromEquirectangular(envTex);
      scene.environment = envRT.texture;
      envTex.dispose(); pmrem.dispose();
    } catch (e) { if (window.console) console.warn('PMREM env skipped:', e && e.message); }

    buildSpace();
    var M = buildMaterials(); MAT = M;
    buildLights();
    buildRoomShell(M);
    buildConsole(M);
    makeWorkstation(-8.15, -2.3, Math.PI / 2);
    makeWorkstation(-8.15, 2.3, Math.PI / 2);
    makeWorkstation(2.95, -4.55, -Math.PI / 2);
    buildPanels();
    buildOptimus();
    loadOptimus();
    bindCanvasInput(); bindJoystick(); bindUI();
    resize();

    rebuildCatalog(true);
    refreshPanels();
    updateHud();

    // 데이터 로딩 (실패해도 3D는 살아 있고 숫자를 지어내지 않는다)
    loadRules(); loadAI();
    setTimeout(function () { ensureCkq(); }, 60);
    setTimeout(function () { ensureMarket(); }, 240);

    // 세로 방향 안내 배너 (가로 우선 · 닫기 가능)
    var rotB = $('rotBanner'), rotC = $('rotClose'), rotDismissed = false;
    if (rotC) rotC.addEventListener('click', function () { rotDismissed = true; if (rotB) rotB.classList.remove('on'); });
    function checkPortrait() {
      if (!rotB) return;
      var portrait = window.innerHeight > window.innerWidth;
      var saved2 = false; try { saved2 = sessionStorage.getItem('ckq_lab_rot_dismiss') === '1'; } catch (e) { }
      if (rotDismissed || saved2) { rotB.classList.remove('on'); return; }
      if (portrait && window.innerWidth <= 900) rotB.classList.add('on'); else rotB.classList.remove('on');
    }
    if (rotC) rotC.addEventListener('click', function () { try { sessionStorage.setItem('ckq_lab_rot_dismiss', '1'); } catch (e) { } });
    window.addEventListener('resize', checkPortrait);
    checkPortrait();

    // 로딩 화면 페이드아웃
    setTimeout(function () {
      var ld = $('loading'); if (ld) ld.classList.add('off');
      state.ready = true;
      setTimeout(function () { if (ld && ld.parentNode) ld.parentNode.removeChild(ld); }, 650);
    }, 700);

    requestAnimationFrame(loop);

    // QA·디버그 핸들 — 상태 확인 및 자동 검증용
    window.__lab = {
      audio: audio, audioUnlock: audioUnlock, audioApplyMute: audioApplyMute, playSfx: playSfx,
      state: state, panels: panels, cam: cam, player: P, door: doorState, keys: keys,
      selectStock: selectStock, setStyle: setStyle, focusPanel: focusPanel,
      openOverlay: openOverlay, closeOverlay: closeOverlay,
      toggleBriefingSpeech: toggleBriefingSpeech, toggleStockSpeech: toggleStockSpeech,
      renderer: renderer, scene: scene, camera: camera,
      step: function (code, down) { keys[code] = !!down; },
      teleport: function (x, z, heading) { P.x = x; P.z = z; if (heading !== undefined) P.heading = heading; },
      setDoorOpen: function (v) { doorState.open = v; doorState.vel = 0; doorState.target = v > 0.5 ? 1 : 0; state.doorHold = v > 0.5 ? 10 : 0; },
      stats: function () {
        var info = renderer.info;
        return {
          tris: info.render.triangles, calls: info.render.calls, geometries: info.memory.geometries, textures: info.memory.textures,
          optimus: window.__optimusInfo || null, optimusReady: optimusReady, frames: frameCount,
          anim: optAnim ? { cur: optAnim.current, names: Object.keys(optAnim.actions), ts: optAnim.actions[optAnim.current] ? optAnim.actions[optAnim.current].getEffectiveTimeScale() : 0, time: optAnim.actions[optAnim.current] ? optAnim.actions[optAnim.current].time : 0, w: optAnim.actions[optAnim.current] ? optAnim.actions[optAnim.current].getEffectiveWeight() : 0 } : null,
          player: { x: P.x, z: P.z, heading: P.heading }, door: doorState.open,
          yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist,
          camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          overlay: state.overlayOpen ? state.overlayMode : null, dolly: cam.dollyPanel,
          selected: state.selected, tone: state.tone, style: state.style,
          earth: !!earth, core: !!core, panels: Object.keys(panels), speech: speech.active, ctxLost: window.__ctxLost || 0,
          lights: (function () { var L = { point: 0, directional: 0, hemisphere: 0, total: 0 }; scene.traverse(function (o) { if (o.isPointLight) L.point++; else if (o.isDirectionalLight) L.directional++; else if (o.isHemisphereLight) L.hemisphere++; if (o.isLight) L.total++; }); return L; })(), grade: !!window.__gradeOn
        };
      }
    };
  }

  /* 옵티머스 발 위치 기준 y=0 보정값 저장용 래퍼 */
  function buildOptimus() { setBaseOptY(0); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
