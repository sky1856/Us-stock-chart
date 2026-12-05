/* Game-only blind replay; loading this module does not create a launch control. */
(function (w) {
  'use strict';
  var mounts = new WeakMap();
  var svgNS = 'http://www.w3.org/2000/svg';
  var labels = { hold: '대기', buy: '매수', sell: '매도' };
  var uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var money = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'USD' });
  var price = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  function element(t, cls, value) {
    var el = document.createElement(t);
    if (cls) el.className = cls;
    if (value != null) el.textContent = value;
    return el;
  }
  function button(label, cls) {
    var el = element('button', cls, label);
    el.type = 'button';
    return el;
  }
  function svg(t, attrs) {
    var el = document.createElementNS(svgNS, t);
    Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  function numeric(v) {
    if ((typeof v !== 'number' && typeof v !== 'string') || String(v).trim() === '') return NaN;
    return Number(v);
  }
  function unwrap(data) {
    if (Array.isArray(data) && data.length === 1) return data[0];
    return data;
  }
  function parseState(data) {
    var d = unwrap(data);
    if (!d || !uuid.test(d.session_id) || !Number.isSafeInteger(d.cursor) || d.cursor < 0
        || !Number.isSafeInteger(d.total_bars) || d.total_bars < 1 || d.cursor > d.total_bars
        || typeof d.position_open !== 'boolean' || typeof d.done !== 'boolean'
        || !Number.isSafeInteger(d.trade_count) || d.trade_count < 0 || !d.bar) throw Error('state');
    var b = {}, vals = ['open', 'high', 'low', 'close'];
    vals.forEach(function (k) {
      b[k] = numeric(d.bar[k]);
      if (!Number.isFinite(b[k]) || b[k] <= 0) throw Error('bar');
    });
    if (b.low > Math.min(b.open, b.close) || b.high < Math.max(b.open, b.close)) throw Error('bar');
    return { id: d.session_id, cursor: d.cursor, total: d.total_bars, bar: b, position: d.position_open, trades: d.trade_count, done: d.done };
  }
  function parseSettlement(data, id) {
    var d = unwrap(data);
    if (!d || d.session_id !== id || !Number.isSafeInteger(d.credited_cents) || d.credited_cents < 0
        || !Number.isSafeInteger(d.wallet_balance_cents)) throw Error('settle');
    return { session_id: id, credited_cents: d.credited_cents, wallet_balance_cents: d.wallet_balance_cents };
  }
  function chartPaint(chart, history) {
    chart.replaceChildren();
    if (!history.length) return;
    var series = history.slice(-36), width = 420, height = 150, pad = 10;
    var hi = Math.max.apply(null, series.map(function (row) { return row.high; }));
    var lo = Math.min.apply(null, series.map(function (row) { return row.low; }));
    var span = hi - lo || hi * 0.01;
    var y = function (v) { return hi === lo ? height / 2 : pad + (hi - v) * ((height - 2 * pad) / span); };
    var step = (width - 2 * pad) / Math.max(series.length, 8);
    var cw = Math.min(13, step * 0.6);
    var title = svg('title', {});
    title.textContent = '이미 공개된 ' + series.length + '개 봉';
    chart.appendChild(title);
    [26, 54, 86, 116].forEach(function (gy) {
      chart.appendChild(svg('path', { d: 'M0 ' + gy + 'H420', class: 'gr-gridline' }));
    });
    series.forEach(function (b, i) {
      var x = pad + (i + 0.5) * step, top = Math.min(y(b.open), y(b.close)), h = Math.abs(y(b.open) - y(b.close));
      var cls = 'gr-candle ' + (b.close >= b.open ? 'up' : 'down');
      chart.appendChild(svg('line', { x1: x, x2: x, y1: y(b.high), y2: y(b.low), class: cls }));
      chart.appendChild(svg('rect', { x: x - cw / 2, y: top, width: cw, height: Math.max(1.5, h), rx: 0.8, class: cls }));
    });
  }
  function mount(host, opts) {
    if (!host || host.nodeType !== 1 || mounts.has(host)) return null;
    host.hidden = true;
    if (!opts || opts.ready !== true || typeof opts.getAccessToken !== 'function'
        || !opts.anonKey || !/^[a-z\d][a-z\d_-]{0,63}$/i.test(opts.challenge || '')) return null;
    var origin;
    try {
      var candidate = new URL(opts.supabaseUrl);
      if (candidate.protocol !== 'https:' || candidate.username || candidate.password || candidate.pathname !== '/' || candidate.search || candidate.hash) return null;
      origin = candidate.origin;
    } catch (e) { return null; }
    var game = element('section', 'hq-game-replay');
    game.setAttribute('aria-label', '게임 전용 블라인드 차트 리플레이');
    var header = element('header', 'gr-header');
    header.append(element('h2', '', '블라인드 차트 리플레이'), element('p', '', '사옥 게임 전용 · 검색기 모의투자와 별도'));
    var rules = element('p', 'gr-rules', '종목과 날짜는 공개하지 않아요. 매수·매도는 다음 봉의 시가로 처리됩니다.');
    var start = button('리플레이 시작', 'gr-primary');
    var status = element('p', 'gr-status');
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('role', 'status');
    var work = element('div', 'gr-work');
    work.hidden = true;
    var chart = svg('svg', { viewBox: '0 0 420 150', role: 'img', 'aria-label': '공개된 봉 차트' });
    var meta = element('p', 'gr-meta');
    var barInfo = element('p', 'gr-bar-info');
    var actions = element('div', 'gr-actions');
    var hold = button(labels.hold, 'gr-hold'), buy = button(labels.buy, 'gr-buy'), sell = button(labels.sell, 'gr-sell');
    var settle = button('정산하기', 'gr-primary');
    settle.hidden = true;
    actions.append(buy, sell, hold);
    work.append(meta, chart, barInfo, actions, settle);
    game.append(header, rules, work, start, status);
    host.replaceChildren(game);
    var state = null, history = [], busy = false, destroyed = false, result = null, ctrl = null;
    var uncertainAction = '';
    function render() {
      game.setAttribute('aria-busy', busy ? 'true' : 'false');
      start.hidden = !!state;
      start.disabled = busy;
      work.hidden = !state;
      if (!state) return;
      meta.textContent = '진행 ' + state.cursor + ' / ' + state.total + ' · ' + (state.position ? '보유 중' : '미보유') + ' · 체결 ' + state.trades + '회';
      barInfo.textContent = '시가 ' + price.format(state.bar.open) + ' · 고가 ' + price.format(state.bar.high)
        + ' · 저가 ' + price.format(state.bar.low) + ' · 종가 ' + price.format(state.bar.close);
      actions.hidden = state.done;
      buy.disabled = busy || state.position || (!!uncertainAction && uncertainAction !== 'buy');
      sell.disabled = busy || !state.position || (!!uncertainAction && uncertainAction !== 'sell');
      hold.disabled = busy || (!!uncertainAction && uncertainAction !== 'hold');
      settle.hidden = !state.done || !!result;
      settle.disabled = busy;
      chartPaint(chart, history);
    }
    async function run(op, body) {
      var accessToken = await opts.getAccessToken();
      if (destroyed) throw Error('closed');
      if (typeof accessToken !== 'string' || !accessToken.trim()) throw Error('auth');
      ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timeout = ctrl ? w.setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000) : null;
      try {
        var res = await w.fetch(origin + '/rest/v1/rpc/hq_replay_' + op, {
          method: 'POST', redirect: 'error', cache: 'no-store',
          headers: { apikey: opts.anonKey, Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined
        });
        if (res.status === 401 || res.status === 403) throw Error('auth');
        if (!res.ok) throw Error('server');
        return await res.json();
      } finally {
        if (timeout !== null) w.clearTimeout(timeout);
        ctrl = null;
      }
    }
    async function submit(op, action) {
      if (destroyed || busy || result) return;
      if (op === 'start' && state || op !== 'start' && !state || op === 'settle' && !state.done) return;
      if (op === 'step' && (state.done || (uncertainAction && uncertainAction !== action)
          || (action === 'buy' && state.position) || (action === 'sell' && !state.position)
          || !Object.prototype.hasOwnProperty.call(labels, action))) return;
      var prior = state;
      var body = op === 'start' ? { p_challenge: opts.challenge } : { p_session_id: prior.id };
      if (op === 'step') { body.p_expected_cursor = prior.cursor; body.p_action = action; }
      busy = true;
      status.textContent = '서버에서 확인 중…';
      render();
      try {
        var response = await run(op, body);
        if (destroyed) return;
        if (op === 'settle') {
          result = parseSettlement(response, prior.id);
          status.textContent = '정산 완료 · 적립 ' + money.format(result.credited_cents / 100)
            + ' · 리플레이 지갑 ' + money.format(result.wallet_balance_cents / 100);
          if (typeof opts.onSettled === 'function') { try { opts.onSettled(result); } catch (ignored) {} }
        } else {
          var next = parseState(response);
          if (prior && (next.id !== prior.id || next.cursor !== prior.cursor + 1 || next.total !== prior.total)) throw Error('step');
          state = next;
          history = history.concat([next.bar]).slice(-36);
          uncertainAction = '';
          status.textContent = next.done ? '마지막 봉입니다. 정산을 확인하세요.' : (prior ? '다음 봉을 확인했습니다.' : '처음 공개된 봉입니다.');
        }
      } catch (err) {
        if (destroyed) return;
        if (op === 'step') uncertainAction = action;
        if (err && err.message === 'auth') status.textContent = '로그인 상태를 확인한 뒤 다시 시도해 주세요.';
        else status.textContent = op === 'step'
          ? '응답을 확인하지 못했어요. 같은 ‘' + labels[action] + '’ 버튼으로 다시 확인해 주세요.'
          : '서버 응답을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.';
      } finally {
        busy = false;
        if (!destroyed) render();
      }
    }
    start.addEventListener('click', function () { return submit('start'); });
    hold.addEventListener('click', function () { return submit('step', 'hold'); });
    buy.addEventListener('click', function () { return submit('step', 'buy'); });
    sell.addEventListener('click', function () { return submit('step', 'sell'); });
    settle.addEventListener('click', function () { return submit('settle'); });
    var api = { destroy: function () {
      if (destroyed) return;
      destroyed = true;
      if (ctrl) ctrl.abort();
      host.hidden = true;
      if (game.parentNode === host) host.removeChild(game);
      mounts.delete(host);
    } };
    mounts.set(host, api);
    render();
    host.hidden = false;
    return api;
  }
  w.HQGameReplay = { mount: mount };
})(window);
