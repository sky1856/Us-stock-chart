/* Company strategy results: read only, separate from the game's G settlement. */
(function () {
  'use strict';
  var modal = document.getElementById('companyModal');
  if (!modal) return;
  var toggle = modal.querySelector('[data-crew-results-toggle]');
  var panel = modal.querySelector('#crewResultsPanel');
  if (!toggle || !panel) return;
  var list = panel.querySelector('[data-crew-results-list]');
  var usd = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD',signDisplay:'exceptZero'});
  var price = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
  var units = new Intl.NumberFormat('en-US', {maximumFractionDigits:6});
  function node(tag, text, cls) {
    var el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function tone(cents) { return cents > 0 ? 'ckqr-profit' : cents < 0 ? 'ckqr-loss' : ''; }
  function clear() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded','false');
    list.replaceChildren();
  }
  function render() {
    list.replaceChildren();
    var P = window.CKQ_CREW_PAPER;
    if (!P || typeof P.settledSells !== 'function') {
      list.append(node('p','실적 기록을 불러올 수 없습니다.')); return;
    }
    var members = crewPeople();
    if (!members.length) { list.append(node('p','아직 채용한 AI팀원이 없습니다.')); return; }

    var table = node('table');
    table.setAttribute('aria-label','AI팀원별 달러 실현손익');
    var head = table.createTHead().insertRow();
    ['팀원 · 전략','매도 체결','실현손익'].forEach(function(label) {
      var th = node('th',label); th.scope = 'col'; head.append(th);
    });
    var body = table.createTBody();
    members.forEach(function(p, i) {
      if (!p || !p.id) return;
      var card = crewInfo(p.role), strategy = P.crewByKey(p.role);
      var fills = strategy ? P.settledSells(p.id,p.role) : [];
      var cents = fills.reduce(function(sum, x) { return sum + Math.round(x.netPnl * 100); },0);
      var row = body.insertRow(), who = node('th');
      who.scope = 'row'; row.append(who);
      var detail;
      if (fills.length) {
        detail = body.insertRow();
        detail.hidden = true;
        detail.id = 'crewResultsDetail'+i;
        var button = node('button',personName(p),'vip-back ckqr-member');
        button.type = 'button';
        button.setAttribute('aria-expanded','false');
        button.setAttribute('aria-controls',detail.id);
        button.addEventListener('click',function() {
          detail.hidden = !detail.hidden;
          button.setAttribute('aria-expanded',String(!detail.hidden));
        });
        who.append(button);
      } else who.append(node('b',personName(p)));
      who.append(node('small',card ? card.nm : p.role));
      var count = row.insertCell();
      count.textContent = fills.length ? fills.length+'건' : strategy ? '체결 없음' : '기록 대상 아님';
      var pnl = row.insertCell(); pnl.className = tone(cents);
      pnl.textContent = fills.length ? usd.format(cents/100) : '—';
      if (detail) {
        var cell = detail.insertCell(); cell.colSpan = 3;
        var history = node('ul',null,'ckqr-history');
        fills.forEach(function(f) {
          var item = node('li'), market = node('span'), result = node('b',usd.format(f.netPnl),tone(f.netPnl));
          market.append(node('b',f.symbol),node('small',f.date+' · '+price.format(f.price)+' × '+units.format(f.units)+'주'));
          item.append(market,result); history.append(item);
        });
        cell.append(history);
      }
    });
    list.append(table);
  }
  toggle.addEventListener('click',function() {
    if (!modal.classList.contains('open') || typeof SHOP !== 'object' || !SHOP || !SHOP.company) return;
    if (!panel.hidden) { clear(); return; }
    render(); panel.hidden = false;
    toggle.setAttribute('aria-expanded','true');
  });
  new MutationObserver(function() {
    if (!modal.classList.contains('open')) clear();
  }).observe(modal,{attributes:true,attributeFilter:['class']});
}());
