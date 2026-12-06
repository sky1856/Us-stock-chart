/* Game UI only: reuse the first-party simulator, wallet, registration checks and trade math. */
(function () {
  'use strict';
  var tradeURL = new URL('room-paper.html?mtab=room', window.location.href);
  var buttons = Array.from(document.querySelectorAll('[data-hq-paper-open]'));
  if (!buttons.length) return;
  var dialog = document.createElement('dialog'), frame = null, timer = null, opener = null;
  dialog.className = 'hq-paper-dialog';
  dialog.setAttribute('aria-labelledby', 'hqPaperDialogTitle');
  dialog.innerHTML = '<header class="hq-paper-head"><div><h2 id="hqPaperDialogTitle">게임 내 모의투자</h2><p>가상 거래 · 최신 종가 기준</p></div><button type="button">닫기</button></header><div class="hq-paper-state" role="status"></div>';
  var status = dialog.querySelector('[role="status"]');
  var close = dialog.querySelector('button');
  document.body.append(dialog);
  close.addEventListener('click', function () { dialog.close(); });
  dialog.addEventListener('close', function () {
    clearTimeout(timer);
    if (frame) { frame.remove(); frame = null; }
    if (opener && opener.isConnected) opener.focus();
  });
  function unavailable() {
    status.hidden = false;
    status.textContent = '모의투자 화면을 불러오지 못했어요. ';
    var direct = document.createElement('a');
    direct.href = tradeURL.href; direct.target = '_blank'; direct.rel = 'noopener';
    direct.textContent = '기존 모의투자 화면 열기';
    status.append(direct);
  }
  addEventListener('storage', function (event) {
    // The legacy main-slot listener already handles the default character.
    if (typeof curSlot !== 'function' || curSlot() === 'main' || event.key !== walletKeyOf(curSlot()) || !dialog.open) return;
    try {
      var wallet = shopLoad();
      if (!wallet) return;
      SHOP.spent = hqNum(wallet.spent);
      SHOP.prize = hqNum(wallet.prize);
      SHOP.pnlCut = hqNum(wallet.pnlCut);
      SHOP.invest_val = hqNum(wallet.invest_val);
      paintShop();
    } catch (e) {}
  });
  var embeddedCSS = [
    'html,body{margin:0!important;min-width:0!important;padding:0!important;overflow-x:hidden!important}',
    'body>:not(.shell):not(#bootLoad):not(#bootTip){display:none!important}',
    '.shell{display:block!important;min-width:0!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important}',
    '.shell>:not(main),main.workspace>:not(#hqPane){display:none!important}',
    'main.workspace{display:block!important;min-width:0!important;width:100%!important;max-width:none!important;margin:0!important;padding:10px!important;box-sizing:border-box!important}',
    '#hqPane{min-width:0!important;margin:0!important} #hqPane .hq-wallet-actions,#hqPane [data-hqchart]{display:none!important}',
    '#hqPane .hq-body{grid-template-columns:minmax(0,1fr)!important}',
    '#hqPane #hqOrderSym,#hqPane #hqQty{font-size:16px!important}',
    '#hqPane #hqSubmit{min-height:44px}',
    '#hqPane button,#hqPane a{touch-action:manipulation}'
  ].join('\n') + "\nhtml:root:has(#ckqPaperHero),html:root:has(#ckqPaperHero) body{background:#081320!important;color:#eef6ff!important}\n#hqPane{--pt:#eef6ff;--pm:#b4c5d9;color:var(--pt);background:#0c1726!important;border-color:#33465d!important;max-width:560px;margin:auto!important;box-shadow:0 14px 54px #0006;overflow:hidden}\n#ckqPaperHero{padding:15px 14px 16px;min-height:164px;display:flex;flex-direction:column;justify-content:space-between;color:#f4f7ff;background:linear-gradient(180deg,#081320a3,transparent 36%,#081320e8),url(\"__FLOOR__\") center 54%/cover,#142136;border-bottom:1px solid #997b52}\n#ckqPaperHero b{font-size:10px;font-weight:850;letter-spacing:.13em;color:#f7d99b;text-shadow:0 1px 6px #000}\n#ckqPaperHero h2{margin:0;color:#f4f7ff;font-size:24px;letter-spacing:-.05em;text-shadow:0 2px 9px #000}\n#ckqPaperHero p{margin:0;color:#ffdfa2;font-size:11px;text-shadow:0 1px 6px #000}\n#hqPane .hq-top,#hqPane .hq-order,#hqPane .hq-col,#hqPane .hq-sum .c,#ckqPaperChart{background:linear-gradient(153deg,#1c2a3c,#101c2b)!important;border-color:#51658072!important;color:var(--pt)!important;box-shadow:inset 0 1px 0 #e6f3ff12}\n#hqPane .hq-body{display:flex!important;flex-direction:column;gap:8px}\n#hqPane .hq-body .hq-order{order:1}\n#hqPane .hq-sum{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}\n#hqPane .hq-sum .k,#hqPane .hq-sum .s,#hqPane .hq-hrow .vv span,#hqPane .hq-state,#hqPane .hq-f span,#hqPane .hq-px,#hqPane #hqPx{color:var(--pm)!important}\n#hqPane .hq-hrow .tk,#hqPane .hq-hrow .vv b,#hqPane .hq-h,#hqPane #hqSym,#hqPane .hq-sum .v{color:var(--pt)}\n#hqPane .hq-hrow{grid-template-columns:minmax(0,.9fr) minmax(0,1.6fr) minmax(0,1fr) auto}\n#hqPane .hq-hrow button[data-hqsell],#ckqPaperFull{padding:3px 8px;min-height:40px;color:#dcecff;background:#234268;border:1px solid #668ab8;border-radius:8px;white-space:nowrap}\n#hqPane #hqSubmit.buy,#hqPane #hqSide [data-side=buy].on{color:white;background:#a2324a;border-color:#d46b80}\n#hqPane #hqSubmit.sell,#hqPane #hqSide [data-side=sell].on{color:white;background:#26578d;border-color:#71a7dd}\n#hqPane #hqQty,#hqPane #hqOrderSym{background:#0a1728!important;color:#f3f8ff!important}\n#hqPane .ckq-paper-qty{display:flex;align-items:end;gap:7px}\n#hqPane .ckq-paper-qty .hq-f{flex:1 1 auto;min-width:0;margin:0}\n#ckqPaperChart{margin:8px 0;padding:8px 8px 3px;border:1px solid;border-radius:10px;font-size:11px}\n#ckqPaperChart header,#ckqPaperChart .legend{display:flex;gap:8px;flex-wrap:wrap;align-items:center}\n#ckqPaperChart header{justify-content:space-between}\n#ckqPaperChart header span{color:var(--pm)}\n#ckqPaperChart canvas{display:block;width:100%;height:145px}\n#ckqPaperChart .legend span{white-space:nowrap}\n#ckqPaperChart p{margin:9px 0;color:var(--pm)}\n#hqPane .hq-col:has(#hqFills){order:2}\n#hqPane .hq-hrow button[data-hqsell],#ckqPaperFull{min-height:44px}\n#hqPane .hq-hrow .ac{min-width:0}\n#hqPane .hq-hrow .vv span{overflow-wrap:anywhere}\n#hqPane .hq-sum .c .v{overflow-wrap:anywhere}\n";
  function mountSymbolPicker(doc, chart, view) {
    var order = doc.getElementById('hqOrderSym');
    if (!order) return function () {};
    var box = doc.createElement('section');
    box.id = 'ckqPaperSymbols';
    box.innerHTML = '<div class="top"><b>투자 종목</b><span>종목을 고르면 차트가 바뀝니다</span></div><div class="picks" role="group" aria-label="빠른 종목 선택"></div><select aria-label="전체 투자 종목"></select><p role="status" hidden>종목 데이터를 불러오는 중입니다.</p>';
    chart.before(box);
    var select = box.querySelector('select'), picks = box.querySelector('.picks'), empty = box.querySelector('p'), rendered = [];
    function setSymbol(t) {
      if (rendered.indexOf(t) < 0) return;
      order.value = t;
      order.dispatchEvent(new view.Event('input', {bubbles:true}));
    }
    select.addEventListener('change', function () { setSymbol(select.value); });
    picks.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-symbol]');
      if (btn) setSymbol(btn.dataset.symbol);
    });
    function paint(ticker) {
      var m = view.MARKET, list = m && m.tickers, series = m && m.series;
      var rows = Array.isArray(list) && series ? list.filter(function (x) {
        return x && typeof x.t === 'string' && Object.prototype.hasOwnProperty.call(series,x.t)
          && Array.isArray(series[x.t].c) && series[x.t].c.length > 0;
      }) : [];
      var symbols = rows.map(function (x) { return x.t; });
      if (symbols.join('|') !== rendered.join('|')) {
        rendered = symbols;
        select.replaceChildren();
        picks.replaceChildren();
        var prompt = doc.createElement('option');prompt.value='';prompt.textContent='전체 종목 선택';prompt.disabled=true;select.append(prompt);
        rows.forEach(function (x) {
          var opt = doc.createElement('option'), name = x.nk || x.n || '';
          opt.value=x.t;opt.textContent=x.t+(name&&name!==x.t?' · '+name:'');select.append(opt);
        });
        ['QQQ','NVDA','AAPL','MSFT','TSLA'].filter(function (t) { return symbols.indexOf(t)>=0; }).forEach(function (t) {
          var b = doc.createElement('button');b.type='button';b.dataset.symbol=t;b.textContent=t;picks.append(b);
        });
      }
      select.hidden = !symbols.length; picks.hidden = !picks.childElementCount; empty.hidden = !!symbols.length;
      select.value = symbols.indexOf(ticker)>=0 ? ticker : '';
      picks.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.symbol===ticker));});
    }
    return paint;
  }
  function enhancePaper(doc, pane, view) {
    if (doc.getElementById('ckqPaperHero')) return;
    var hero = doc.createElement('header');
    hero.id = 'ckqPaperHero';
    hero.innerHTML = '<b>CHOKO QUANT · TRADING FLOOR</b><div><p>회의실 모의투자 · 최신 종가 기준</p><h2>모의투자실</h2></div>';
    pane.prepend(hero);
    var qty = doc.getElementById('hqQty'), originalFull = doc.querySelector('#hqAllocs [data-pct="1"]');
    if (qty && originalFull) {
      var label = qty.closest('label'), full = doc.createElement('button'), qtyRow = doc.createElement('div');
      if (label && label.parentNode) {
        qtyRow.className = 'ckq-paper-qty';
        full.id = 'ckqPaperFull'; full.type = 'button'; full.textContent = '전량';
        full.title = '매수: 가용 잔액 기준 · 매도: 보유 수량 기준';
        label.before(qtyRow); qtyRow.append(label, full);
        originalFull.hidden = true;
        function gateFull() { full.disabled = pane.classList.contains('locked'); }
        new view.MutationObserver(gateFull).observe(pane,{attributes:true,attributeFilter:['class']});
        gateFull();
        full.addEventListener('click', function () { originalFull.click(); });
      }
    }
    var hold = doc.getElementById('hqHoldings');
    if (hold) {
      var labelSell = function () {
        hold.querySelectorAll('[data-hqsell]').forEach(function (b) {
          if (b.textContent !== '매도') b.textContent = '매도';
          b.setAttribute('aria-label', b.getAttribute('data-hqsell') + ' 매도 주문 준비');
        });
      };
      new view.MutationObserver(labelSell).observe(hold, {childList:true,subtree:true});
      labelSell();
      hold.addEventListener('click', function (e) {
        if (!e.target.closest('button[data-hqsell]')) return;
        // The existing handler selects the symbol and side. It never submits.
        if (qty) {
          var old = Number(qty.value);
          if (old > 1) { qty.value = '1'; qty.dispatchEvent(new view.Event('input', {bubbles:true})); }
        }
        var msg = doc.getElementById('hqMsg');
        if (msg) msg.textContent = '매도할 수량을 확인해 주세요.';
        var order = pane.querySelector('.hq-order');
        if (order) order.scrollIntoView({block:'nearest'});
        if (qty) qty.focus({preventScroll:true});
      });
    }
    var anchor = doc.getElementById('hqSum'), sym = doc.getElementById('hqSym'), price = doc.getElementById('hqPx');
    if (!anchor || !sym) return;
    var chart = doc.createElement('section');
    chart.id = 'ckqPaperChart';
    chart.innerHTML = '<header><b></b><span></span></header><div class="legend"></div><canvas role="img" aria-label="선택 종목 일봉과 이동평균선"></canvas><p hidden>차트 데이터가 없습니다.</p>';
    anchor.after(chart);
    var paintSymbols = mountSymbolPicker(doc, chart, view);
    var cn = chart.querySelector('canvas'), ctx = cn.getContext('2d'), head = chart.querySelector('header'), legend = chart.querySelector('.legend'), note = chart.querySelector('p');
    if (!ctx) return;
    var periods = [5,20,60,120,240], colors = ['#f6c875','#92d4ff','#b3a5ff','#f5a5bd','#c7dd8b'];
    function draw() {
      var ticker = sym.textContent.trim(), market = view.MARKET, m = market && market.series && market.series[ticker];
      paintSymbols(ticker);
      head.firstChild.textContent = (ticker === '—' ? '종목' : ticker) + ' · 일봉';
      head.lastChild.textContent = price ? price.textContent : '';
      var valid = m && ['o','h','l','c'].every(function (k) { return Array.isArray(m[k]) && m[k].length === m.c.length; }) && m.c.length > 0;
      cn.hidden = !valid; note.hidden = !!valid; legend.hidden = !valid;
      if (!valid) return;
      var n = m.c.length, from = Math.max(0,n-27), lo = Infinity, hi = -Infinity, ma = periods.map(function (p) { return Array.from({length:n-from}, function (_,i) {
        var end = from+i+1;
        if (end < p) return null;
        var xs = m.c.slice(end-p,end);
        return xs.every(Number.isFinite) ? xs.reduce(function(a,b){return a+b;},0)/p : null;
      }); });
      legend.replaceChildren();
      ma.forEach(function(xs,j) { if (xs.every(function(v){return v===null;})) return;
        var x = doc.createElement('span'); x.style.color = colors[j]; x.textContent = '━ '+periods[j]+'일'; legend.append(x); });
      for(var i=from;i<n;i++) {
        if(Number.isFinite(m.l[i])) lo=Math.min(lo,m.l[i]);
        if(Number.isFinite(m.h[i])) hi=Math.max(hi,m.h[i]);
        ma.forEach(function(a){var v=a[i-from];if(v!==null){lo=Math.min(lo,v);hi=Math.max(hi,v);}});
      }
      if (!Number.isFinite(lo)||!Number.isFinite(hi)) return;
      var width = Math.max(100,cn.clientWidth), height = 145, dpr = Math.min(2,view.devicePixelRatio||1);
      cn.width = width*dpr; cn.height = height*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
      var y = function(v){return 12+(hi-v)/Math.max(hi-lo,.00001)*(height-24);}, step = (width-12)/(n-from), xOf = function(j){return 6+(j+.5)*step;};
      ctx.strokeStyle='#283d56';
      for(var j=0;j<4;j++){var gy=12+j*(height-24)/3;ctx.beginPath();ctx.moveTo(0,gy);ctx.lineTo(width,gy);ctx.stroke();}
      for(var k=from;k<n;k++){
        if(![m.o[k],m.h[k],m.l[k],m.c[k]].every(Number.isFinite))continue;
        var x=xOf(k-from), col=m.c[k]>=m.o[k]?'#ff8994':'#79b9ff';ctx.fillStyle=col;ctx.strokeStyle=col;
        ctx.beginPath();ctx.moveTo(x,y(m.h[k]));ctx.lineTo(x,y(m.l[k]));ctx.stroke();
        ctx.fillRect(x-step*.29,Math.min(y(m.o[k]),y(m.c[k])),step*.58,Math.max(1,Math.abs(y(m.o[k])-y(m.c[k]))));
      }
      ma.forEach(function(xs,j){ctx.strokeStyle=colors[j];ctx.beginPath();var begun=false;xs.forEach(function(v,k){if(v===null){begun=false;return;}if(begun)ctx.lineTo(xOf(k),y(v));else{ctx.moveTo(xOf(k),y(v));begun=true;}});ctx.stroke();});
    }
    var pending = false;
    function bump(){if(pending)return;pending=true;view.requestAnimationFrame(function(){pending=false;draw();});}
    var observer = new view.MutationObserver(bump);
    observer.observe(sym,{childList:true,subtree:true,characterData:true});
    if(price)observer.observe(price,{childList:true,subtree:true,characterData:true});
    if(view.ResizeObserver)new view.ResizeObserver(bump).observe(chart);
    bump();
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      if (dialog.open) return;
      opener = button;
      tradeURL.searchParams.set('gameSlot', typeof curSlot === 'function' ? curSlot() : 'main');
      if (typeof dialog.showModal !== 'function') { location.assign(tradeURL.href); return; }
      status.textContent = '기존 게임 지갑과 종가를 불러오는 중…'; status.hidden = false;
      var next = document.createElement('iframe');
      next.className = 'hq-paper-frame';
      next.title = '게임머니 모의 매수·매도';
      next.hidden = true;
      frame = next;
      next.addEventListener('load', function () {
        if (frame !== next || !dialog.open) return;
        try {
          var doc = next.contentDocument;
          if (!doc || next.contentWindow.location.origin !== tradeURL.origin || !doc.getElementById('hqPane')) {
            unavailable();
            return;
          }
          var style = doc.getElementById('ckqRoomPaperEmbedStyle');
          if (!style) {
            style = doc.createElement('style'); style.id = 'ckqRoomPaperEmbedStyle';
            style.textContent = embeddedCSS.replace('__FLOOR__', new URL('assets/game/paper-trading-floor-v1.webp', tradeURL).href) + "\n#ckqPaperSymbols{margin:8px 0;padding:8px;border:1px solid #51658072;border-radius:10px;background:linear-gradient(153deg,#1c2a3c,#101c2b);color:#eef6ff}\n#ckqPaperSymbols .top{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px}\n#ckqPaperSymbols .top span,#ckqPaperSymbols p{font-size:11px;color:#b4c5d9}\n#ckqPaperSymbols .picks{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;margin-bottom:6px}\n#ckqPaperSymbols .picks[hidden]{display:none}\n#ckqPaperSymbols button,#ckqPaperSymbols select{min-height:44px;border:1px solid #46617c;border-radius:7px;color:#eef6ff;background:#14243a}\n#ckqPaperSymbols button{font-size:clamp(10px,3vw,12px);font-weight:800;padding:0 2px;min-width:0;touch-action:manipulation}\n#ckqPaperSymbols button[aria-pressed=true]{color:#ffdfa2;border-color:#cba46f;background:#3c3340}\n#ckqPaperSymbols select{width:100%;font-size:16px;padding:1px 7px;color-scheme:dark}\n#ckqPaperSymbols select:focus-visible,#ckqPaperSymbols button:focus-visible{outline:2px solid #97c9ff;outline-offset:1px}\n"; doc.head.append(style);
          }
          var pane = doc.getElementById('hqPane');
          pane.removeAttribute('aria-labelledby');
          pane.setAttribute('aria-label', '게임 내 모의 매수·매도');
          enhancePaper(doc, pane, next.contentWindow);
          var gate = doc.getElementById('hqGateGo');
          if (gate) gate.addEventListener('click', function (event) { event.preventDefault(); dialog.close(); });
          clearTimeout(timer);
          next.hidden = false; status.hidden = true;
        } catch (e) { unavailable(); }
      });
      dialog.showModal();
      dialog.append(next);
      next.src = tradeURL.href;
      close.focus();
      timer = setTimeout(unavailable, 18000);
    });
  });
})();


