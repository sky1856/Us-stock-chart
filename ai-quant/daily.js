(function () {
  'use strict';
  const remote = 'https://raw.githubusercontent.com/sky1856/Us-stock-chart/refs/heads/ai-quant-data/';
  const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

  async function read(url, valid) {
    try {
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!response.ok) return null;
      const data = await response.json();
      return valid(data) ? data : null;
    } catch {
      return null;
    }
  }

  async function source(file, valid) {
    const online = location.protocol === 'https:' && await read(remote + file, valid);
    return online || read('data/' + file, valid);
  }

  function validDaily(value) {
    const d = value && value.snapshot;
    if (!d || value.schema !== 1 || !dayPattern.test(d.as_of) || !d.model || !d.market ||
        !Array.isArray(d.picks) || d.picks.length !== 10) return false;
    const generated = Date.parse(d.generated_at);
    const entry = Date.parse(d.entry_open_at);
    const deadline = Date.parse(d.valid_until);
    return generated > Date.parse(d.as_of) && generated < entry && entry < deadline &&
      generated <= Date.now() && new Set(d.picks.map(p => p.ticker)).size === 10 &&
      d.picks.every((p, i) => p.rank === i + 1 && typeof p.ticker === 'string' &&
        Number.isFinite(p.score) && Number.isFinite(p.expected_20d_excess_pct));
  }

  function validScorecard(d) {
    return d && d.schema === 1 && d.method === 'cash_and_shares_nav' && d.variant === 'h20_A' && d.horizon_days === 20 &&
      d.windows && ['WF', 'SEALED'].every(key => {
        const w = d.windows[key];
        return w && dayPattern.test(w.from) && dayPattern.test(w.to) && w.from <= w.to &&
          Number.isInteger(w.sessions) && w.sessions > 0 && w.trades && w.trades.count > 0 &&
          w.portfolios && ['strategy', 'spy', 'qqq'].every(s => {
            const p = w.portfolios[s];
            return p && Number.isFinite(p.total) && Number.isFinite(p.mdd);
          });
      });
  }

  function freshness(snapshot) {
    if (!snapshot) return 'missing';
    return snapshot.schema_version === '0.3' && Date.now() <= Date.parse(snapshot.valid_until)
      ? 'fresh' : 'delayed';
  }

  function badges(pick, snapshot) {
    const signal = pick.entry_signals;
    if (!signal || signal.as_of !== snapshot.as_of) return [];
    const vcp = {
      breakout: 'VCP 돌파', near: 'VCP 돌파 임박', recent: 'VCP 최근 돌파',
      base: 'VCP 돌파 대기', none: 'VCP 신호 없음', unknown: 'VCP 미확인'
    };
    const exposure = snapshot.market.ckq_recommended_exposure;
    const market = { 0: '시장 진입 제한', 0.5: '시장 부분 허용', 1: '시장 진입 허용' };
    const list = [
      [vcp[signal.vcp] || vcp.unknown, 'vcp'],
      [market[exposure] || '시장 상태 미확인', exposure === 0 ? 'warn' : 'market'],
    ];
    if (!signal.earnings_applicable) return list;
    const newYorkDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date());
    const today = Math.max(Date.parse(signal.as_of), Date.parse(newYorkDay));
    const dates = Array.isArray(signal.earnings) ? signal.earnings.filter(d => dayPattern.test(d)) : [];
    const days = dates.length && Math.round((Date.parse(dates[0]) - today) / 86400000);
    if (!dates.length || days < 0) list.push(['실적 일정 미확인', 'earn']);
    else if (dates.length > 1) list.push(['실적 ' + dates[0].slice(5) + '~' + dates.at(-1).slice(5), 'earn']);
    else list.push([days === 0 ? '실적 당일' : '실적 D-' + days, days <= 3 ? 'warn' : 'earn']);
    return list;
  }

  function cell(row, value, header = false) {
    const element = document.createElement(header ? 'th' : 'td');
    if (header) element.scope = 'col';
    element.textContent = value;
    row.append(element);
  }

  function createTable(container, columns, rows) {
    const table = document.createElement('table');
    const header = table.createTHead().insertRow();
    columns.forEach(value => cell(header, value, true));
    const body = table.createTBody();
    rows.forEach(values => {
      const row = body.insertRow();
      values.forEach(value => cell(row, value));
    });
    container.append(table);
  }

  const pct = (v, unit = '%') => Number.isFinite(v) ? (v * 100).toFixed(2) + unit : '—';
  const trackingStatus = { pending: '정산 대기', missing_prices: '시가 확인 중', settled: '정산 완료' };

  function renderTracking(tracking) {
    const element = document.getElementById('forward-summary');
    element.replaceChildren();
    const groups = tracking && tracking.groups;
    if (!groups) {
      element.textContent = '첫 장마감 후보가 기록되면 예측 이력이 표시됩니다.';
      return;
    }
    createTable(element, ['후보', '정산 표본', '평균 SPY 초과', 'SPY 초과율'], [1, 3, 10].map(size => {
      const g = groups[size] || {};
      return ['상위 ' + size, Number.isInteger(g.samples) ? g.samples + '회' : '—',
        pct(g.mean_excess, '%p'), pct(g.hit_rate)];
    }));
    if (tracking.recent && tracking.recent.length) {
      createTable(element, ['신호일', '1위', '예정 청산일', '1위 SPY 초과'], tracking.recent.map(r =>
        [r.as_of, r.ticker, r.exit, Number.isFinite(r.excess) ? pct(r.excess, '%p') :
          (trackingStatus[r.status] || '—')]));
    }
  }

  const portfolioNames = { strategy: 'AI 상위 10', spy: 'SPY 보유', qqq: 'QQQ 보유' };

  function renderScorecard(scorecard) {
    const element = document.getElementById('nav-summary');
    element.replaceChildren();
    if (!scorecard) {
      element.textContent = '성적표 재계산 중';
      return;
    }
    for (const key of ['WF', 'SEALED']) {
      const window = scorecard.windows[key];
      const caption = document.createElement('p');
      caption.textContent = (key === 'WF' ? '워크포워드' : '전략 선택에 사용된 기간') +
        ' · ' + window.from + ' ~ ' + window.to;
      element.append(caption);
      createTable(element, ['전략', '누적수익률', '최대낙폭'], Object.keys(portfolioNames).map(name => {
        const p = window.portfolios[name];
        return [portfolioNames[name], pct(p.total), pct(p.mdd)];
      }));
    }
  }

  window.AIQDaily = {
    load: () => Promise.all([source('daily.json', validDaily), source('scorecard.json', validScorecard)]),
    freshness, badges, renderTracking, renderScorecard
  };
})();
