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
    lg.addColorStop(0, '#f0e7d6'); lg.addColorStop(0.34, '#ddd4c2'); lg.addColorStop(0.52, '#c4bcab');
    lg.addColorStop(0.62, '#8d8679'); lg.addColorStop(1, '#5c5750');
    g.fillStyle = lg; g.fillRect(0, 0, 512, 256);
    // recessed linear studio strips (bright reflections on PBR surfaces)
    g.fillStyle = '#ffffff';
    for (var i = 0; i < 5; i++) g.fillRect(40 + i * 100, 30 + (i % 2) * 14, 54, 10);
    g.fillStyle = 'rgba(140,205,255,.85)';
    g.fillRect(0, 118, 512, 8);
    g.fillStyle = 'rgba(255,220,160,.55)';
    g.fillRect(0, 150, 512, 5);
    var t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function canvasTex(c) {
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
    return t;
  }

  function addBox(w, h, d, mat, x, y, z, parent, opts) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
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

  function buildSpace() {
    scene.background = new THREE.Color(0x02040a);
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

    // 지구 그룹 (왼쪽 창밖) — NASA Blue Marble(퍼블릭 도메인) 실사 텍스처 · 로컬 번들
    earth = new THREE.Group(); earth.position.set(-28.0, 4.55, -10.5);
    var R_E = 5.0;
    var tloader = new THREE.TextureLoader();
    var earthTex = tloader.load('./assets/earth_atmos_2048.jpg');
    earthTex.encoding = THREE.sRGBEncoding; earthTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    var specTex = tloader.load('./assets/earth_specular_1024.jpg');
    var earthMat = new THREE.MeshPhongMaterial({ map: earthTex, specularMap: specTex, specular: new THREE.Color(0x3a4b5c), shininess: 18, emissive: new THREE.Color(0x081624), emissiveIntensity: 1.0 });
    var earthMesh = new THREE.Mesh(new THREE.SphereGeometry(R_E, 72, 48), earthMat);
    earthMesh.rotation.z = 0.41; // 23.4° 축 기울기
    earth.add(earthMesh);
    var cloudTex = tloader.load('./assets/earth_clouds_1024.png');
    cloudTex.encoding = THREE.sRGBEncoding;
    var cloudMat = new THREE.MeshPhongMaterial({ map: cloudTex, transparent: true, opacity: 0.92, depthWrite: false, shininess: 2, specular: new THREE.Color(0x111111), emissive: new THREE.Color(0x1b2530), emissiveIntensity: 0.5 });
    var cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(R_E * 1.012, 56, 36), cloudMat);
    cloudMesh.rotation.z = 0.41;
    earth.add(cloudMesh);
    // 대기권 림 글로우 (프레넬)
    var atmoMat = new THREE.ShaderMaterial({
      uniforms: { glowColor: { value: new THREE.Color(0x4fb2ff) }, power: { value: 2.4 }, strength: { value: 1.05 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 glowColor; uniform float power; uniform float strength; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), power); gl_FragColor = vec4(glowColor * rim * strength, rim); }',
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.BackSide
    });
    var atmo = new THREE.Mesh(new THREE.SphereGeometry(R_E * 1.045, 56, 36), atmoMat);
    earth.add(atmo);
    earth.userData = { mesh: earthMesh, cloud: cloudMesh };
    scene.add(earth);
    // 지구를 비추는 태양광
    var sun = new THREE.DirectionalLight(0xfff3e2, 1.15); sun.position.set(-10, 12, 10); scene.add(sun);
    sun.target.position.set(-24, 2.5, -4); scene.add(sun.target);

    // 옆방 먼 창밖 작은 푸른 행성
    var farPlanet = new THREE.Mesh(new THREE.SphereGeometry(2.4, 32, 24), new THREE.MeshStandardMaterial({ color: 0x6fa8e8, roughness: 0.8, emissive: 0x1b3f76, emissiveIntensity: 0.7 }));
    farPlanet.position.set(46, 5.5, -6); scene.add(farPlanet);
  }

  function buildMaterials() {
    var M = {};
    M.hull = new THREE.MeshPhysicalMaterial({ color: 0xd6cfc0, roughness: 0.45, metalness: 0.04, clearcoat: 0.4, clearcoatRoughness: 0.32, envMapIntensity: 0.26 });
    M.hullShade = new THREE.MeshPhysicalMaterial({ color: 0xc9c1b1, roughness: 0.5, metalness: 0.05, clearcoat: 0.28, envMapIntensity: 0.4 });
    M.hullDark = new THREE.MeshStandardMaterial({ color: 0xa9a294, roughness: 0.52, metalness: 0.12, envMapIntensity: 0.5 });
    M.titanium = new THREE.MeshPhysicalMaterial({ color: 0x5f5a53, metalness: 0.82, roughness: 0.36, clearcoat: 0.3, envMapIntensity: 0.8 });
    M.titaniumDark = new THREE.MeshStandardMaterial({ color: 0x4c4944, metalness: 0.82, roughness: 0.38, envMapIntensity: 0.85 });
    M.floor = new THREE.MeshPhysicalMaterial({ color: 0xa9a294, roughness: 0.34, metalness: 0.07, clearcoat: 0.55, clearcoatRoughness: 0.2, envMapIntensity: 0.28 });
    M.glass = new THREE.MeshPhysicalMaterial({ color: 0xbcd8ee, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.10, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    M.glassPane = new THREE.MeshPhysicalMaterial({ color: 0xa9cdea, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.075, clearcoat: 0.8, clearcoatRoughness: 0.05, envMapIntensity: 0.4, depthWrite: false, side: THREE.DoubleSide });
    M.doorGlass = new THREE.MeshPhysicalMaterial({ color: 0x8ccfff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.26, clearcoat: 0.9, clearcoatRoughness: 0.05, envMapIntensity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    M.dark = new THREE.MeshStandardMaterial({ color: 0x0b111a, roughness: 0.34, metalness: 0.6, envMapIntensity: 0.9 });
    M.darkMatte = new THREE.MeshStandardMaterial({ color: 0x0e151f, roughness: 0.75, metalness: 0.2, envMapIntensity: 0.4 });
    M.rack = new THREE.MeshStandardMaterial({ color: 0x121a26, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.8 });
    M.ledWhite = new THREE.MeshBasicMaterial({ color: 0xfff8ec, toneMapped: false });
    M.ledIce = new THREE.MeshBasicMaterial({ color: 0xcfeaff, toneMapped: false });
    M.ledWarm = new THREE.MeshBasicMaterial({ color: 0xffc46b, toneMapped: false });
    M.ledSoft = new THREE.MeshBasicMaterial({ color: 0xfff4e2, toneMapped: false, transparent: true, opacity: 0.85 });
    return M;
  }

  function buildRoomShell(M) {
    // 바닥 (두 방 공용 심리스 에폭시)
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 14.5), M.floor);
    floor.rotation.x = -Math.PI / 2; floor.position.set(1.75, 0, 0.25); floor.receiveShadow = true; scene.add(floor);

    // 천장 (두 방)
    var ceilMat = new THREE.MeshStandardMaterial({ color: 0xcfc8b9, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.35 });
    var ceil = new THREE.Mesh(new THREE.PlaneGeometry(24, 14.5), ceilMat);
    ceil.rotation.x = Math.PI / 2; ceil.position.set(1.75, ROOM.h, 0.25); scene.add(ceil);

    // 천장 매립 선형 LED 스트립 (메인)
    var zs = [-4.6, -3.0, -1.4, 0.2, 1.8, 3.4, 5.0];
    zs.forEach(function (z, i) {
      addBox(11.6, 0.035, 0.11, M.ledWhite, -2.6, ROOM.h - 0.03, z);
      // 옅은 리세스 홈
      addBox(11.9, 0.02, 0.28, M.hullShade, -2.6, ROOM.h - 0.012, z);
    });
    // 천장 LED (옆방)
    zs.forEach(function (z) {
      addBox(7.4, 0.035, 0.1, M.ledWhite, 8.35, ROOM.h - 0.03, z);
      addBox(7.6, 0.02, 0.26, M.hullShade, 8.35, ROOM.h - 0.012, z);
    });
    // 천장 코브 라인 (벽면 상단)
    addBox(0.07, 0.05, 12.4, M.ledSoft, ROOM.xMin + 0.12, ROOM.h - 0.14, 0.25);
    addBox(12.8, 0.05, 0.07, M.ledSoft, 8.35, ROOM.h - 0.14, ROOM.zMax - 0.12);
    addBox(12.8, 0.05, 0.07, M.ledSoft, -2.6, ROOM.h - 0.14, ROOM.zMin + 0.12);

    /* ── 서쪽 파노라마 창 (x = -9) ── */
    addBox(0.34, 0.85, 12.5, M.hull, ROOM.xMin - 0.05, 0.425, 0.25, scene, { recv: true });
    addBox(0.34, 0.55, 12.5, M.hull, ROOM.xMin - 0.05, ROOM.h - 0.275, 0.25);
    // 창 기둥 (라운드 실버)
    [-4.7, -1.6, 1.6, 4.7].forEach(function (z) {
      addBox(0.4, 3.1, 0.34, M.hull, ROOM.xMin + 0.02, 2.37, z);
      addBox(0.46, 3.0, 0.05, M.titanium, ROOM.xMin + 0.02, 2.37, z - 0.17);
      addBox(0.46, 3.0, 0.05, M.titanium, ROOM.xMin + 0.02, 2.37, z + 0.17);
    });
    // 창 유리 3장
    [[-3.15, 3.1], [0, 3.2], [3.15, 3.1]].forEach(function (p) {
      var pane = new THREE.Mesh(new THREE.PlaneGeometry(p[1], 3.0), M.glassPane);
      pane.rotation.y = Math.PI / 2; pane.position.set(ROOM.xMin - 0.06, 2.37, p[0]); scene.add(pane);
    });
    // 창 상·하단 슬림 프레임
    addBox(0.12, 0.08, 9.6, M.titanium, ROOM.xMin + 0.12, 3.88, 0);
    addBox(0.12, 0.08, 9.6, M.titanium, ROOM.xMin + 0.12, 0.86, 0);
    // 창 주변 모서리 벽 (뒤쪽/앞쪽)
    addBox(0.3, ROOM.h, 1.4, M.hull, ROOM.xMin, ROOM.h / 2, -5.3);
    addBox(0.3, ROOM.h, 1.9, M.hull, ROOM.xMin, ROOM.h / 2, 5.55);

    /* ── 북쪽 벽 (z = -6): 유리 GPU 서버랙 + 화이트 벽 ── */
    addBox(3.5, ROOM.h, 0.3, M.hull, -7.25, ROOM.h / 2, ROOM.zMin - 0.05);
    // 서버 니치 (어두운 리세스)
    addBox(9.2, ROOM.h, 0.2, M.darkMatte, -1.1, ROOM.h / 2, ROOM.zMin - 1.15);
    addBox(9.2, 0.3, 1.3, M.hullShade, -1.1, ROOM.h - 0.15, ROOM.zMin - 0.65);
    addBox(9.2, 0.2, 1.3, M.hullShade, -1.1, 0.1, ROOM.zMin - 0.65);
    addBox(0.25, ROOM.h, 1.3, M.hullShade, -5.72, ROOM.h / 2, ROOM.zMin - 0.65);
    addBox(0.25, ROOM.h, 1.3, M.hullShade, 3.52, ROOM.h / 2, ROOM.zMin - 0.65);
    // 서버랙 6대
    var rackMats = [];
    for (var r = 0; r < 6; r++) {
      var rx = -5.05 + r * 1.52;
      addBox(1.4, 3.15, 0.85, M.rack, rx, 1.9, ROOM.zMin - 0.62);
      // 상단 냉각 파이프
      addBox(1.24, 0.08, 0.06, M.titaniumDark, rx, 3.42, ROOM.zMin - 0.2);
      // LED 텔레메트리 스트립 + 점등
      for (var row = 0; row < 9; row++) {
        var ly = 0.62 + row * 0.3;
        var mm = new THREE.MeshBasicMaterial({ color: row % 3 === 1 ? 0xffc46b : 0xdff0ff, toneMapped: false, transparent: true, opacity: 0.9 });
        var strip = addBox(0.06, 0.14, 0.02, mm, rx - 0.52 + (row % 2) * 1.04, ly, ROOM.zMin - 0.185);
        ledBlinkers.push({ mat: mm, base: 0.9, sp: 1.2 + Math.random() * 3.2, ph: Math.random() * TAU });
        var m2 = new THREE.MeshBasicMaterial({ color: row % 4 === 0 ? 0x9fe6ff : 0xffffff, toneMapped: false, transparent: true, opacity: 0.8 });
        addBox(0.32, 0.035, 0.02, m2, rx + (row % 2 ? 0.2 : -0.2), ly + 0.06, ROOM.zMin - 0.185);
        ledBlinkers.push({ mat: m2, base: 0.8, sp: 0.8 + Math.random() * 2.4, ph: Math.random() * TAU });
      }
      // 랙 구분 티타늄 기둥
      addBox(0.05, 3.15, 0.9, M.titaniumDark, rx - 0.7, 1.9, ROOM.zMin - 0.62);
    }
    // 서버룸 유리 전면 + 프레임
    var sg = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 3.55), M.glass);
    sg.position.set(-1.1, 2.05, ROOM.zMin + 0.18); scene.add(sg);
    addBox(9.3, 0.1, 0.12, M.titanium, -1.1, 3.86, ROOM.zMin + 0.18);
    addBox(9.3, 0.12, 0.14, M.titaniumDark, -1.1, 0.2, ROOM.zMin + 0.18);
    for (var mv = 0; mv < 7; mv++) addBox(0.05, 3.6, 0.12, M.titanium, -5.55 + mv * 1.5, 2.02, ROOM.zMin + 0.18);
    // 서버룸 발광 앰비언트 라인
    addBox(8.8, 0.04, 0.04, M.ledIce, -1.1, 0.34, ROOM.zMin + 0.24);

    /* ── 남쪽 벽 (z = 6.5) — 카메라 뒤 ── */
    addBox(22.5, ROOM.h, 0.3, M.hull, 1.75, ROOM.h / 2, ROOM.zMax + 0.05);
    // 벽면 리세스 장식
    for (var w = 0; w < 5; w++) addBox(2.4, 2.6, 0.04, M.hullShade, -6.6 + w * 3.4, 2.0, ROOM.zMax - 0.14);
    addBox(14, 0.05, 0.05, M.ledSoft, -2.5, 1.05, ROOM.zMax - 0.18);
    addBox(8, 0.05, 0.05, M.ledSoft, 8.3, 1.05, ROOM.zMax - 0.18);

    /* ── 동쪽 파티션 x = 4 : 유리벽 + 슬라이딩 유리 도어 ── */
    // 상단 헤더 빔
    addBox(0.36, 0.62, 12.5, M.hull, DOOR.x, 3.16, 0.25);
    addBox(0.4, 0.07, 12.2, M.ledIce, DOOR.x - 0.19, 3.02, 0.25);
    // 도어 프레임 기둥
    addBox(0.26, DOOR.h, 0.22, M.titanium, DOOR.x, DOOR.h / 2, -DOOR.halfW - 0.11);
    addBox(0.26, DOOR.h, 0.22, M.titanium, DOOR.x, DOOR.h / 2, DOOR.halfW + 0.11);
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
    // 바닥 도어 트랙 + 발광 라인
    addBox(0.16, 0.025, 2.7, M.titaniumDark, DOOR.x, 0.014, 0);
    addBox(0.05, 0.03, 2.5, M.ledIce, DOOR.x, 0.03, 0);

    // 슬라이딩 도어 2짝 (유리 + 얇은 프레임 + 손잡이 발광선)
    function makeDoor(side) {
      var grp = new THREE.Group();
      var pane = new THREE.Mesh(new THREE.BoxGeometry(0.04, DOOR.h - 0.1, DOOR.halfW * 1.02), M.doorGlass);
      pane.position.y = DOOR.h / 2; grp.add(pane);
      addBox(0.06, 0.09, DOOR.halfW * 1.02, M.titanium, 0, 0.1, 0, grp);
      addBox(0.06, 0.09, DOOR.halfW * 1.02, M.titanium, 0, DOOR.h - 0.06, 0, grp);
      addBox(0.06, DOOR.h, 0.06, M.titanium, 0, DOOR.h / 2, side * (DOOR.halfW * 0.5 - 0.03), grp);
      addBox(0.065, DOOR.h, 0.035, M.ledIce, 0, DOOR.h / 2, side * 0.11, grp);
      addBox(0.05, 0.52, 0.05, M.titaniumDark, 0, 1.32, side * 0.16, grp);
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
    // 북쪽 벽 z=-6
    addBox(8.3, ROOM.h, 0.3, M.hull, 8.35, ROOM.h / 2, ROOM.zMin - 0.05);
    addBox(8.0, 0.05, 0.05, M.ledSoft, 8.35, 1.05, ROOM.zMin + 0.14);
    addBox(8.0, 0.05, 0.05, M.ledSoft, 8.35, 3.5, ROOM.zMin + 0.14);
    // 먼 벽 x=12.5 (메가 패널이 걸리는 벽)
    addBox(0.3, ROOM.h, 12.5, M.hull, ROOM.xDeepMax + 0.05, ROOM.h / 2, 0.25);
    // 먼 벽 좌우 LED 수직 스트립 (패널 옆 여백)
    [-4.95, 4.95].forEach(function (z) {
      addBox(0.06, 3.6, 0.08, M.ledSoft, ROOM.xDeepMax - 0.14, 2.2, z);
    });

    // 바닥 구역 링 — 메인 콘솔 주변 1개 + 옆방 1개
    function floorRing(x, z, radius, color, opacity, tube) {
      var m = new THREE.MeshBasicMaterial({ color: color, toneMapped: false, transparent: true, opacity: opacity });
      var ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube || 0.018, 6, 128), m);
      ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.012, z); scene.add(ring); return ring;
    }
    floorRing(TABLE.x, TABLE.z, 2.62, 0xf3f8ff, 0.95, 0.016);
    floorRing(TABLE.x, TABLE.z, 2.9, 0xa9d8ff, 0.35, 0.009);
    floorRing(8.6, 0, 2.75, 0xfff1d4, 0.9, 0.016);
    floorRing(8.6, 0, 3.05, 0xffd98a, 0.35, 0.009);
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
    // 상판 위 소형 상승 홀로그램 콘 (자비스 코어로)
    var coneMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    var cone = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 1.0, 1.0, 48, 1, true), coneMat); cone.position.y = 1.56; g.add(cone);
    var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.085, 1.05, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.position.y = 1.57; g.add(beam);
    // 바닥 소프트 글로우 디스크
    var glowDisc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false }));
    glowDisc.rotation.x = -Math.PI / 2; glowDisc.position.y = 1.03; g.add(glowDisc);

    /* ── J.A.R.V.I.S. 신경망 코어 ── */
    core = { group: new THREE.Group() }; core.group.position.set(TABLE.x, 2.14, TABLE.z); scene.add(core.group);
    var G = core.group;
    // 내부 발광 코어
    core.innerMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
    var inner = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), core.innerMat); G.add(inner); core.inner = inner;
    // 지오데식 신경 격자 (선 + 노드)
    core.lineMat = new THREE.LineBasicMaterial({ color: 0xf0a93a, transparent: true, opacity: 1.0, depthWrite: false, toneMapped: false });
    var geo = new THREE.IcosahedronGeometry(0.62, 2);
    var edges = new THREE.EdgesGeometry(geo);
    var lattice = new THREE.LineSegments(edges, core.lineMat); core.lattice = lattice; G.add(lattice);
    var geo2 = new THREE.IcosahedronGeometry(0.72, 1);
    core.lineMat2 = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false });
    var lattice2 = new THREE.LineSegments(new THREE.EdgesGeometry(geo2), core.lineMat2); core.lattice2 = lattice2; G.add(lattice2);
    // 노드 포인트
    core.pointMat = new THREE.PointsMaterial({ color: 0xfff4d0, size: 0.065, map: DOT_TEX, transparent: true, opacity: 1, depthWrite: false, sizeAttenuation: true, toneMapped: false });
    var pts = new THREE.Points(geo, core.pointMat); core.points = pts; G.add(pts);
    // 궤도 링 3개
    core.ringMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 1.0, depthWrite: false, toneMapped: false });
    core.ringMat2 = new THREE.MeshBasicMaterial({ color: 0xffdc94, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
    core.rings = [];
    var r1 = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.0075, 8, 128), core.ringMat); r1.rotation.set(1.15, 0.2, 0.3); G.add(r1);
    var r2 = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.006, 8, 128), core.ringMat2); r2.rotation.set(0.55, 1.2, -0.4); G.add(r2);
    var r3 = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.006, 8, 128), core.ringMat); r3.rotation.set(2.0, -0.5, 1.0); G.add(r3);
    core.rings.push({ m: r1, sx: 0.25, sy: 0.1, sz: 0.16 }, { m: r2, sx: -0.16, sy: 0.22, sz: 0.12 }, { m: r3, sx: 0.12, sy: -0.2, sz: -0.22 });
    // 글로우 스프라이트
    core.glowMat = new THREE.SpriteMaterial({ map: DOT_TEX, color: 0xffb347, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var sp = new THREE.Sprite(core.glowMat); sp.scale.set(1.35, 1.35, 1); G.add(sp); core.sprite = sp;
    // 코어 포인트 라이트
    core.light = new THREE.PointLight(0xffc46b, 0.5, 10, 2); core.light.position.set(0, 0, 0); G.add(core.light);
    // 클릭 판정용 투명 구체
    var hit = new THREE.Mesh(new THREE.SphereGeometry(0.82, 12, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.001, depthWrite: false }));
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
    core.glowMat.color.setHex(pal.glow); core.light.color.setHex(pal.light); core.innerMat.color.setHex(pal.inner);
  }

  /* ── 분석 워크스테이션 (곡면 화이트 데스크 + 다크 모니터) ── */
  function makeWorkstation(x, z, rotY) {
    var M = MAT;
    var g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; scene.add(g);
    var topM = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.07, 0.78), M.hull); topM.position.y = 0.84; topM.castShadow = true; g.add(topM);
    var edge = new THREE.Mesh(new THREE.BoxGeometry(2.37, 0.035, 0.06), M.titanium); edge.position.set(0, 0.84, 0.385); g.add(edge);
    var legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 0.68), M.hullShade); legL.position.set(-1.08, 0.42, 0); g.add(legL);
    var legR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 0.68), M.hullShade); legR.position.set(1.08, 0.42, 0); g.add(legR);
    var under = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.05, 0.06), M.ledIce); under.position.set(0, 0.76, 0.4); g.add(under);
    // 모니터 3대 (텔레메트리 화면)
    for (var i = 0; i < 3; i++) {
      var mx = -0.72 + i * 0.72;
      var stand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.06), M.dark); stand.position.set(mx, 0.98, -0.18); g.add(stand);
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.38, 0.035), M.dark); body.position.set(mx, 1.24, -0.16); body.rotation.x = -0.1; g.add(body);
      var c = document.createElement('canvas'); c.width = 256; c.height = 144; var ctx = c.getContext('2d');
      ctx.fillStyle = '#06101c'; ctx.fillRect(0, 0, 256, 144);
      ctx.strokeStyle = 'rgba(143,208,255,.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); for (var k = 0; k < 256; k += 6) { var yy = 92 - 30 * Math.sin(k * 0.06 + i * 1.7) - 14 * Math.sin(k * 0.21 + i); k ? ctx.lineTo(k, yy) : ctx.moveTo(k, yy); } ctx.stroke();
      ctx.fillStyle = 'rgba(255,217,138,.85)'; for (var b = 0; b < 6; b++) { var bh = 10 + ((b * 37 + i * 23) % 34); ctx.fillRect(160 + b * 14, 128 - bh, 9, bh); }
      ctx.fillStyle = 'rgba(127,227,168,.9)'; ctx.fillRect(14, 14, 62, 8); ctx.fillStyle = 'rgba(169,216,255,.8)'; ctx.fillRect(14, 28, 38, 6);
      var scr = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.32), new THREE.MeshBasicMaterial({ map: canvasTex(c), toneMapped: false }));
      scr.position.set(mx, 1.24, -0.14); scr.rotation.x = -0.1; g.add(scr);
    }
    var kb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.025, 0.18), M.dark); kb.position.set(0, 0.89, 0.14); g.add(kb);
    return g;
  }

  /* ── 부유 홀로그램 패널 ── */
  function makePanel(id, w, h, px, py, pz, cw, ch, lookAtVec, rotY) {
    var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    var tex = canvasTex(cv);
    var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0.97 });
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
    makePanel('market', 1.95, 1.24, -4.4, 2.78, 0.8, 1280, 800, look);
    makePanel('picks', 1.95, 1.24, 1.15, 2.6, 0.35, 1280, 800, look);
    makePanel('chart', 1.9, 1.2, 1.7, 3.18, -3.2, 1280, 800, look);
    makePanel('mega', 9.0, 3.8, ROOM.xDeepMax - 0.22, 2.35, 0, 2048, 864, null, -Math.PI / 2);
  }

  /* ── 조명 ── */
  function buildLights() {
    scene.add(new THREE.HemisphereLight(0xfff6e8, 0xa69e8e, 0.32));
    var key = new THREE.DirectionalLight(0xfff0d8, 0.76);
    key.position.set(-9, 9, 7); key.target.position.set(-0.5, 0.8, 0.5); scene.add(key); scene.add(key.target);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -9; key.shadow.camera.right = 8; key.shadow.camera.top = 8; key.shadow.camera.bottom = -8;
    key.shadow.camera.near = 1; key.shadow.camera.far = 30; key.shadow.bias = -0.0005;
    var fill = new THREE.PointLight(0xfff3e0, 0.26, 16, 2); fill.position.set(-3.5, 3.9, 2.5); scene.add(fill);
    var fill2 = new THREE.PointLight(0xe6eff8, 0.22, 16, 2); fill2.position.set(0.8, 3.9, -2.0); scene.add(fill2);
    var deep1 = new THREE.PointLight(0xfff3e0, 0.3, 16, 2); deep1.position.set(7.0, 3.9, 2.2); scene.add(deep1);
    var deep2 = new THREE.PointLight(0xe6eff8, 0.26, 16, 2); deep2.position.set(10.4, 3.9, -2.0); scene.add(deep2);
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
            if ('envMapIntensity' in m) m.envMapIntensity = 0.9;
            if ('roughness' in m) m.roughness = Math.max(0.04, Math.min(0.85, m.roughness));
            m.needsUpdate = true;
          });
        }
      });
      optimusGroup.add(root);
      optimus = root; optimusReady = true;
      window.__optimusInfo = { scale: s, height: 1.78, minY: 0, tris: countTris(root), groundY: root.position.y };
    }, undefined, function (err) {
      if (window.console) console.warn('Optimus GLB load failed, using fallback:', err && err.message);
      fallback();
    });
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
    g.clearRect(0, 0, W, H);
    g.save();
    roundRect(g, 1, 1, W - 2, H - 2, 26); g.clip();
    var bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, 'rgba(8,16,30,.93)'); bg.addColorStop(0.55, 'rgba(10,20,38,.90)'); bg.addColorStop(1, 'rgba(14,26,46,.92)');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // 상단 유리 하이라이트 + 스캔라인
    var hg = g.createLinearGradient(0, 0, 0, H * 0.35);
    hg.addColorStop(0, 'rgba(190,225,255,.16)'); hg.addColorStop(1, 'rgba(190,225,255,0)');
    g.fillStyle = hg; g.fillRect(0, 0, W, H * 0.35);
    g.fillStyle = 'rgba(255,255,255,.022)';
    for (var y = 0; y < H; y += 6) g.fillRect(0, y, W, 1.5);
    g.restore();
    // 테두리 + 코너 브래킷
    roundRect(g, 2, 2, W - 4, H - 4, 26); g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 3; g.stroke();
    g.strokeStyle = accent || 'rgba(255,217,138,.95)'; g.lineWidth = 5; g.lineCap = 'round';
    var b = 44, o = 16;
    [[o, o, 1, 1], [W - o, o, -1, 1], [o, H - o, 1, -1], [W - o, H - o, -1, -1]].forEach(function (c) {
      g.beginPath(); g.moveTo(c[0] + b * c[2], c[1]); g.lineTo(c[0], c[1]); g.lineTo(c[0], c[1] + b * c[3]); g.stroke();
    });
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
    function modelBar(label, val, isEns) {
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = pxFont(21, 900); g.fillStyle = '#eaf2ff'; g.fillText(label, rx0, by);
      var tx = rx0 + 118, tw = rw - 118 - 96;
      roundRect(g, tx, by - 10, tw, 20, 10); g.fillStyle = 'rgba(255,255,255,.10)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5; g.stroke();
      if (isNum(val)) {
        var wpx = Math.max(10, Math.min(tw, Math.abs(val) / 0.15 * tw));
        roundRect(g, tx, by - 10, wpx, 20, 10);
        g.fillStyle = val < 0 ? 'rgba(255,139,125,.92)' : (isEns ? 'rgba(255,217,138,.95)' : 'rgba(143,208,255,.95)'); g.fill();
      }
      g.textAlign = 'right'; g.font = pxFont(24, 900); g.fillStyle = isEns ? '#ffe1a8' : '#ffffff';
      g.fillText(isNum(val) ? signed(val * 100, 2) : '—', rx0 + rw, by + 1);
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
      if (ck) { modelBar('검색기 스윙점수', (parseFloat(ck.ws) || 0) / 100, true); modelBar('검색기 추세점수', (parseFloat(ck.ts) || 0) / 100, false); }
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
    refreshPanels();
    if (state.overlayOpen) renderOverlay();
  }
  function setStyle(s2, resetSel) {
    if (!STYLES[s2]) return;
    if (state.style !== s2 && speech.active) stopSpeak();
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
    renderOverlay();
    var ov = $('holoOverlay'); ov.classList.add('on'); ov.setAttribute('aria-hidden', 'false');
    var body = $('ovBody'); if (body) body.scrollTop = 0;
    updateVoiceUI();
  }
  function closeOverlay() {
    if (!state.overlayOpen) return;
    state.overlayOpen = false;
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
  var doorState = { open: 0 };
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
    var dxp = P.x - DOOR.x, dzp = P.z - 0;
    var near = (dxp * dxp + dzp * dzp) < 3.2 * 3.2;
    var target = (near || state.doorHold > 0) ? 1 : 0;
    doorState.open += (target - doorState.open) * Math.min(1, dt * 4.2);
    if (Math.abs(target - doorState.open) < 0.002) doorState.open = target;
    var e = easeInOut(clamp(doorState.open, 0, 1));
    var dctl = DOOR.halfW / 2 + 0.005, dslide = DOOR.halfW + 0.17;
    if (doorL) doorL.position.z = -dctl - dslide * e;
    if (doorR) doorR.position.z = dctl + dslide * e;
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
    var spd = sprint ? 4.0 : 2.75;
    var vx = 0, vz = 0;
    if (moving) {
      mag = Math.min(1, mag); ix /= (Math.hypot(ix, iz) || 1); iz /= (Math.hypot(ix, iz) || 1);
      // 카메라 기준 방향 (yaw)
      var fwdX = -Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw);
      var rightX = Math.cos(cam.yaw), rightZ = -Math.sin(cam.yaw);
      vx = (fwdX * iz + rightX * ix) * spd * mag;
      vz = (fwdZ * iz + rightZ * ix) * spd * mag;
      // 축 분리 충돌 (벽 미끄러짐)
      var nx = P.x + vx * dt, nz = P.z + vz * dt;
      if (canStand(nx, P.z)) P.x = nx;
      if (canStand(P.x, nz)) P.z = nz;
      var want = Math.atan2(vx, vz);
      P.heading = angLerp(P.heading, want, Math.min(1, dt * 10));
      P.phase += dt * (sprint ? 10.5 : 8.2) * mag;
    }
    P.speed += ((moving ? 1 : 0) - P.speed) * Math.min(1, dt * 8);
    if (optimusGroup) {
      optimusGroup.position.set(P.x, 0, P.z);
      optimusGroup.rotation.y = P.heading;
    }
    // 절차적 모션 (정적 단일 메시 GLB — 호흡·걸음 바운스·기울기·좌우 스웨이)
    if (optimus) {
      var t = performance.now() / 1000;
      var idleBob = Math.sin(t * 1.7) * 0.008;
      var walkBob = Math.abs(Math.sin(P.phase)) * 0.035 * P.speed;
      optimus.position.y = baseOptY + idleBob + walkBob;
      optimus.rotation.z = Math.sin(P.phase) * 0.045 * P.speed;
      optimus.rotation.x = 0.065 * P.speed;
      optimus.rotation.y = Math.sin(P.phase * 0.5) * 0.05 * P.speed;
    }
    if (blobShadow) { blobShadow.material.opacity = 0.9 - 0.15 * Math.sin(P.phase * 2) * P.speed; }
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
    // 자비스 코어: 회전 · 부유 · 발화 맥동
    if (core) {
      core.lattice.rotation.y += dt * 0.18; core.lattice.rotation.x += dt * 0.05;
      core.lattice2.rotation.y -= dt * 0.12; core.lattice2.rotation.z += dt * 0.08;
      core.points.rotation.y += dt * 0.18; core.points.rotation.x += dt * 0.05;
      for (var r = 0; r < core.rings.length; r++) {
        var rr = core.rings[r];
        rr.m.rotation.x += rr.sx * dt; rr.m.rotation.y += rr.sy * dt; rr.m.rotation.z += rr.sz * dt;
      }
      var pulse = 1 + 0.022 * Math.sin(t * 1.9);
      if (speech.active) pulse += 0.07 * (0.5 + 0.5 * Math.sin(t * 8.5));
      core.group.scale.setScalar(pulse);
      core.group.position.y = 2.14 + Math.sin(t * 1.25) * 0.035;
      core.glowMat.opacity = 0.14 + 0.04 * Math.sin(t * 1.6) + (speech.active ? 0.10 : 0);
      core.light.intensity = 0.42 + (speech.active ? 0.24 * (0.5 + 0.5 * Math.sin(t * 8.5)) : 0.05 * Math.sin(t * 1.6));
    }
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
    function setKnob(dx, dy) {
      joy.dx = dx; joy.dy = dy;
      if (knob) knob.style.transform = 'translate(' + (dx * 36) + 'px,' + (dy * 36) + 'px)';
    }
    joyEl.addEventListener('pointerdown', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      joy.active = true; joy.id = ev.pointerId;
      try { joyEl.setPointerCapture(ev.pointerId); } catch (e) { }
      var r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      setKnob(clamp((ev.clientX - cx) / 42, -1, 1), clamp((ev.clientY - cy) / 42, -1, 1));
    });
    joyEl.addEventListener('pointermove', function (ev) {
      if (!joy.active || joy.id !== ev.pointerId) return;
      ev.preventDefault(); ev.stopPropagation();
      var r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var dx = clamp((ev.clientX - cx) / 42, -1, 1), dy = clamp((ev.clientY - cy) / 42, -1, 1);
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

  function init() {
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
      state: state, panels: panels, cam: cam, player: P, door: doorState, keys: keys,
      selectStock: selectStock, setStyle: setStyle, focusPanel: focusPanel,
      openOverlay: openOverlay, closeOverlay: closeOverlay,
      toggleBriefingSpeech: toggleBriefingSpeech, toggleStockSpeech: toggleStockSpeech,
      renderer: renderer, scene: scene, camera: camera,
      step: function (code, down) { keys[code] = !!down; },
      teleport: function (x, z, heading) { P.x = x; P.z = z; if (heading !== undefined) P.heading = heading; },
      setDoorOpen: function (v) { doorState.open = v; state.doorHold = v > 0.5 ? 10 : 0; },
      stats: function () {
        var info = renderer.info;
        return {
          tris: info.render.triangles, calls: info.render.calls, geometries: info.memory.geometries, textures: info.memory.textures,
          optimus: window.__optimusInfo || null, optimusReady: optimusReady, frames: frameCount,
          player: { x: P.x, z: P.z, heading: P.heading }, door: doorState.open,
          yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist,
          camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          overlay: state.overlayOpen ? state.overlayMode : null, dolly: cam.dollyPanel,
          selected: state.selected, tone: state.tone, style: state.style,
          earth: !!earth, core: !!core, panels: Object.keys(panels), speech: speech.active, ctxLost: window.__ctxLost || 0
        };
      }
    };
  }

  /* 옵티머스 발 위치 기준 y=0 보정값 저장용 래퍼 */
  function buildOptimus() { setBaseOptY(0); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
