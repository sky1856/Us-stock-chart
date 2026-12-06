/* Game UI only: reuse the first-party simulator, wallet, registration checks and trade math. */
(function () {
  'use strict';
  var tradeURL = new URL('room-paper.html?mtab=room', window.location.href);
  var buttons = Array.from(document.querySelectorAll('[data-hq-paper-open]'));
  if (!buttons.length) return;
  var dialog = document.createElement('dialog'), frame = null, timer = null, opener = null;
  dialog.className = 'hq-paper-dialog';
  dialog.setAttribute('aria-labelledby', 'hqPaperDialogTitle');
  dialog.innerHTML = '<header class="hq-paper-head"><div><h2 id="hqPaperDialogTitle">게임 내 모의투자</h2><p>실제 종가 · 게임머니만 사용</p></div><button type="button">닫기</button></header><div class="hq-paper-state" role="status"></div>';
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
  ].join('\n');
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
            style.textContent = embeddedCSS; doc.head.append(style);
          }
          var pane = doc.getElementById('hqPane');
          pane.removeAttribute('aria-labelledby');
          pane.setAttribute('aria-label', '게임 지갑 모의 매수·매도');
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
