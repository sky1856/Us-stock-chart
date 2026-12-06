/* ChoKo QUANT 가상사옥 — hq_items_hall
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   실사 상품 사진 · 클릭 라우팅 · 매력 · 지분 투자/M&A · 거래일지 · 명예의 전당 · 부팅
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 🛍️ 실사 상품 사진 — assets/items/{id}-256(목록) / -512(확대) ───────── */
    var CK5_ITEM_GRP;
    var CK5_SLOT_KR;
  function ck5Img(id, size) { return 'assets/items/' + id + '-' + (size === 512 ? 512 : 256) + '.webp'; }
  function ck5ThumbHTML(it, cam) {
    return '<span class="m5-thwrap"><em aria-hidden="true">' + it.em + '</em>'
      + '<img alt="' + escAttr(it.nm) + ' 실사 상품 사진" loading="lazy" width="256" height="256" src="' + ck5Img(it.k) + '"'
      + ' onerror="this.classList.add(\'bad\')">'
      + (cam === false ? '' : '<span class="m5-cam" aria-hidden="true">🔍 확대</span>') + '</span>';
  }
  /* 보유 아이템 가로 스트립 — 비서실 · 게스트룸 · 내 차고 공용 */
  function ck5OwnStripHTML(groups, title, emptyNote) {
    var list = [];
    (groups || []).forEach(function (g) {
      (CK5_CAT[g] || []).forEach(function (it) { if (ck5Own(g, it.k)) list.push([g, it]); });
    });
    if (!list.length) return emptyNote ? '<p class="m5-note">' + emptyNote + '</p>' : '';
    return '<div class="ck5-own">'
      + '<div class="ck5-own-h"><b>' + (title || '🛍️ 보유 아이템') + '</b><span>' + list.length + '종 · 사진을 누르면 크게 보기</span></div>'
      + '<div class="ck5-own-g">' + list.map(function (p) {
          return '<button type="button" data-ck5item="' + p[0] + ':' + p[1].k + '" title="' + escAttr(p[1].nm) + ' 크게 보기">'
            + '<img alt="" loading="lazy" width="256" height="256" src="' + ck5Img(p[1].k) + '" onerror="this.style.visibility=\'hidden\'">'
            + '<span>' + esc(p[1].nm) + '</span></button>';
        }).join('') + '</div></div>';
  }
  function ck5ItemStats(k, it) {
    var out = [];
    if (it.rel) out.push(['💼 비서 친분도', '+' + it.rel]);
    if (it.profit) out.push(['📈 수익 버프', '+' + it.profit + '%']);
    if (it.loyal) out.push(['🤝 팀 충성', '+' + it.loyal + '%']);
    if (k !== 'mall' && it.loyal) out.push(['✨ 매력', '+' + (hqNum(it.loyal) * 2) + ' (착용 시)']);
    return out;
  }
  function ck5UnlockText(k, it) {
    if (k === 'ceo') {
      return carCeoOk() ? '👑 대표 직급 이상 — 지금 구매·착용할 수 있습니다'
        : '👑 대표 직급 이상 (현재 ' + myRank() + ') — 🏢 회사를 세우고 대표가 되면 열립니다';
    }
    if (k === 'guest') {
      var need = rankNeedLv(it.rank);
      var have = (myRank() === '대표' || myRank() === '회장') ? 10 : rankNeedLv(myRank());
      return '🔒 ' + it.rank + ' 이상 (현재 ' + myRank() + ')' + (have < need ? ' — 직급이 오르면 열립니다' : ' — 지금 구매할 수 있습니다');
    }
    var sexTxt = it.sex === 'f' ? '여성 비서 전용' : (it.sex === 'm' ? '남성 비서 전용' : '성별 무관');
    return '💼 전담 비서 고용 후 착용 · ' + sexTxt + (mySec() ? ' (현재 ' + mySec().nm + ' 님)' : ' (비서 미고용)');
  }
  function ck5ItemDesc(k, it) {
    var kind = it.kind || '아이템';
    if (k === 'ceo') return '대표 전용 ' + kind + '입니다. 착용하면 팀 수익과 충성이 함께 오르고 매력이 붙습니다. 매력은 스카우트 점수·이적료 할인·대출 한도·팀 충성 방어에 반영됩니다.';
    if (k === 'guest') return it.rank + ' 직급 이상이면 살 수 있는 ' + kind + '입니다. 착용하면 팀 충성과 매력이 오르고, 내 캐릭터의 품격으로 표시됩니다.';
    return '전담 비서에게 착용시키는 ' + kind + '입니다. 착용하면 비서 친분도와 비서 수익 버프가 오르고, 비서실 전신 사진에 스타일 배지가 붙습니다.';
  }
    var ck5ZoomKey, ck5ZoomFromShop;
  /* 클릭 확대 팝업 — 실사 512 사진 + 품목명·가격·해금조건·버프/매력·설명 + 구매/착용 */
  function ck5ItemZoom(k, id, fromShop) {
    var it = ck5Info(k, id);
    var m = document.getElementById('itemZoom');
    if (!it || !m) return;
    var s = ck5Set(k), own = ck5Own(k,id), worn = String(s.wear[it.slot || 'acc'] || '') === id;
    var g=window.ckqGShop?.active()?window.ckqGShop:null;
    var gate = g&&!own ? g.gate(k,id) : ck5ItemGate(k,it);
    var displayPrice = g ? (g.supports(k,id) ? g.fmt(g.price(k,id)) : 'G 결제 미연결') : (adminMode() ? '관리자 · 무료' : hqGold(it.price));
    var price = adminMode() ? 0 : hqNum(it.price);
    var bal = shopBalance();
    var lack = !g && !adminMode() && price > bal + 1e-9;
    if (own && fromShop) { ck5ItemClose(); return; }
    ck5ZoomKey = k + ':' + id;
    ck5ZoomFromShop = !!fromShop;
    var img = document.getElementById('izImg');
    if (img) { img.src = ck5Img(id, 512); img.alt = it.nm + ' 실사 상품 사진'; }
    var bg = document.getElementById('izBadge');
    if (bg) {
      bg.innerHTML = '<span class="iz-tag">' + CK5_ITEM_GRP[k] + '</span>'
        + (own ? '<span class="iz-tag ok">보유 중</span>' : '')
        + (worn ? '<span class="iz-tag on">착용 중</span>' : '');
    }
    var body = document.getElementById('izBody');
    if (body) {
      var st = ck5ItemStats(k, g?.supports(k,id) ? Object.assign({},it,{profit:0}) : it);
      body.innerHTML = '<b class="iz-name">' + esc(it.nm) + '</b>'
        + '<span class="iz-kind">' + (function () {
            var kk = it.kind || '', sl = it.slot ? (CK5_SLOT_KR[it.slot] || it.slot) : '';
            return esc(kk) + (sl && sl !== kk ? ' · ' + esc(sl) : '');
          })() + '</span>'
        + '<span class="iz-price"><b>' + displayPrice + '</b>'
        + (own ? '보유 중' : '보유 잔액 ' + (g ? (g.ready() ? g.fmt(g.balance()) : '확인 중') : hqGold(bal)) + (lack ? ' · <b style="font-size:10.5px;color:#FF9C86">잔액 부족</b>' : ''))
        + '</span>'
        + (st.length ? '<div class="iz-stats">' + st.map(function (r) {
            return '<div class="iz-st"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
          }).join('') + '</div>' : '')
        + '<p class="iz-desc">' + esc(ck5ItemDesc(k, it)) + '</p>'
        + (it.note ? '<p class="iz-quote">“' + esc(it.note) + '”</p>' : '')
        + '<p class="iz-unlock">해금 조건 — ' + esc(ck5UnlockText(k, it)) + '</p>';
    }
    var acts = document.getElementById('izActs');
    if (acts) {
      /* ✨ 미리보기 버튼은 **미보유** 아이템에서만 — 보유 중에는 착용하기/착용 해제 버튼 1개만 (2026-12-05 회장님 지시) */
      var tryBtn = (k === 'mall' && !own)
        ? '<button type="button" class="try' + (CK5_TRY && CK5_TRY.id === id ? ' on' : '') + '" data-ck5try="' + k + ':' + id + '">'
          + (CK5_TRY && CK5_TRY.id === id ? '✨ 미리보기 끄기' : '✨ 미리 입어보기') + '</button>' : '';
      if (own) {
        acts.innerHTML = '<button type="button" class="wear" data-ck5wear="' + k + ':' + id + '">' + (worn ? '착용 해제' : '착용하기') + '</button>'
          + '<button type="button" class="off" data-iz-close="1">닫기</button>';
      } else {
        acts.innerHTML = '<button type="button" class="buy" data-ck5buy="' + k + ':' + id + '"' + ((gate || lack) ? ' disabled' : '') + '>'
          + (gate ? '🔒 ' + esc(gate) : (lack ? '잔액 부족' : '바로 구매 · ' + (g ? displayPrice : adminMode() ? '무료' : hqGold(it.price))))
          + '</button>'
          + tryBtn
          + '<button type="button" class="off" data-iz-close="1">닫기</button>';
      }
    }
    var hint = document.getElementById('izHint');
    if (hint) {
      var blk = (k === 'mall') ? ck5TryBlock(it) : '';
      var pv2 = (k === 'mall' && CK5_TRY && CK5_TRY.id === id) ? ck5TryPreview(k) : null;
      hint.innerHTML = (k === 'mall' && blk)
        ? '🚫 ' + esc(blk) + ' — 지금 전담 비서(' + esc(mySec() ? mySec().nm : '미고용') + ')에게는 착용해 볼 수 없습니다.'
        : (pv2
          ? '✨ <b>착용 전 미리보기</b> — ' + esc(pv2.it.nm) + '을(를) 착용하면 <b>수익 ' + ck5Pct(pv2.dProfit) + ' · 친분 '
            + (pv2.dRel > 0 ? '+' : '') + pv2.dRel + (pv2.dLoyal ? ' · 충성 ' + ck5Pct(pv2.dLoyal) : '') + '</b>'
            + (pv2.replaced ? ' (' + esc(pv2.replaced.nm) + ' 대체)' : '') + ' · 착용 효과는 구매 후 직접 착용해야 적용됩니다.'
          : (own
            ? (worn ? '✅ 지금 착용 중 — 효과가 적용되고 있습니다. 다시 누르면 착용이 해제됩니다.'
                    : '✅ 보유 중 — <b>착용하기</b>를 누르면 효과가 바로 적용됩니다.')
            : (k === 'mall' ? '✨ <b>미리 입어보기</b>로 구매 전에 비서가 착용한 모습과 예상 버프를 미리 확인하세요 — 구매 후 착용하면 스타일 배지·버프가 적용됩니다.'
                            : '💡 구매하면 보유 목록에 추가됩니다. 착용은 별도이며, 구매 금액은 잔액에서 차감됩니다.')));
    }
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    try { var sc = m.querySelector('.iz-s'); if (sc) sc.scrollTop = 0; } catch (e) {}
  }
  function ck5ItemClose() {
    ck5ZoomKey = '';
    ck5ZoomFromShop = false;
    var m = document.getElementById('itemZoom');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  /* 구매·착용 뒤 팝업 내용을 같은 상품으로 다시 그린다 */
  function ck5ItemRefresh() {
    if (!ck5ZoomKey) return;
    var p = ck5ZoomKey.split(':');
    ck5ItemZoom(p[0], p[1], ck5ZoomFromShop);
  }
  
  function ck5ItemsHTML(k) {
    var s = ck5Set(k), list = CK5_CAT[k] || [];
    var bal = shopBalance(), g=window.ckqGShop?.active()?window.ckqGShop:null;
    return '<div class="m5-style">' + ck5StyleChips(k) + '</div>'
      + '<div class="m5-items" style="margin-top:6px">' + list.map(function (it) {
          var own = ck5Own(k,it.k);
          var hit = own ? ' style="cursor:default"' : ' role="button" tabindex="0" data-ck5item="' + k + ':' + it.k + '"'
            + ' title="' + escAttr(it.nm + ' 실사 사진 크게 보기') + '" aria-label="' + escAttr(it.nm + ' 실사 사진 크게 보기') + '"';
          var card = '<div class="m5-item' + (own ? ' own' : '') + '">'
            + '<div class="m5-hit"' + hit + '>'
            + ck5ThumbHTML(it, !own)
            + '<b>' + esc(it.nm) + '</b>'
            + '<div class="m5-item-k">' + (it.kind ? '<span style="font-size:8.6px;color:#8FA6C0">' + esc(it.kind) + '</span>' : '')
            + '</div></div>'
            + '<i class="m5-nt">' + esc(it.note || '') + '</i>'
            + (it.rel ? '<i>💼 친분도 +' + it.rel + '</i>' : '')
            + (it.profit && !g?.supports(k,it.k) ? '<i style="color:#7BE7B0">📈 수익 +' + it.profit + '%' + (it.loyal ? ' · 충성 +' + it.loyal + '%' : '') + '</i>' : '');
          var gate = own ? '' : g ? g.gate(k,it.k) : ck5ItemGate(k,it);
          var lack = !g && !own && !adminMode() && hqNum(it.price) > bal + 1e-9;
          var canBuy = !own && hqCan(k === 'mall' ? 'secItem' : (k === 'ceo' ? 'ceo' : 'guest'));
          var buttonText = own ? '보유 중' : (!canBuy ? '🔒 회사 설립 후 해금' : (gate ? (g ? esc(gate) : '🔒 해금 필요') : (lack ? '잔액 부족' : '구매')));
          return card
            + (own ? '' : '<u>' + (g ? (g.supports(k,it.k) ? g.fmt(g.price(k,it.k)) : 'G 결제 미연결') : hqGold(it.price)) + '</u>' + (gate ? '<span class="m5-lock">' + esc(gate) + '</span>' : ''))
            + '<button type="button"' + (own ? ' class="m5-owned" disabled' : ' data-ck5buy="' + k + ':' + it.k + '"'
              + (gate || lack || !canBuy ? ' aria-disabled="true" disabled' : '')) + '>' + buttonText + '</button>'
            + (!own && k === 'mall'
                ? '<button type="button" class="m5-try' + (CK5_TRY && CK5_TRY.id === it.k ? ' on' : '') + '" data-ck5try="' + k + ':' + it.k + '"'
                  + (ck5TryBlock(it) ? ' data-try-blocked="1"' : '') + '>✨ 미리 입어보기</button>'
                : '')
            + '</div>';
        }).join('') + '</div>';
  }
  function paintCk5Shop() {
    var hosts = document.querySelectorAll('[data-ck5-shop]');
    var g=window.ckqGShop?.active()?window.ckqGShop:null;
    if(g && hosts.length)g.load();
    Array.prototype.forEach.call(hosts, function (el) {
      var k = el.getAttribute('data-ck5-shop');
      if (k === 'mall') {
        var sec = mySec();
        el.innerHTML = '<div class="m5-note">' + (sec ? '👗 지금 <b>' + esc(sec.nm) + '</b> 님(' + (sec.sex === 'f' ? '여성' : '남성') + ')에게 착용시킬 수 있는 의상·소품입니다.' : '👗 전담 비서를 고용하면 의상·소품을 착용시킬 수 있습니다.')
          + ' 성별에 맞는 의상만 착용되며, 착용하면 <b>스타일 배지 + 수익 버프</b>가 붙습니다.</div>' + ck5ItemsHTML('mall');
      } else if (k === 'ceo') {
        el.innerHTML = '<div class="m5-note">👑 <b>대표 이상</b>만 구매·착용 · 하이엔드 시계 · 비스포크 수트 · 전용 집무실 아이템 — 착용하면 팀 수익·충성이 함께 오릅니다.</div>' + ck5ItemsHTML('ceo');
      } else {
        el.innerHTML = '<div class="m5-note">🧳 <b>사원~부사장</b> 직급별 착용·소지 아이템 — 직급이 오르면 다음 아이템이 열립니다. (현재 ' + esc(myRank()) + ')</div>' + (g ? '<div class="m5-note">게임머니 잔액 · ' + (g.ready() ? g.fmt(g.balance()) : '확인 중') + '</div>' : '') + ck5ItemsHTML('guest');
      }
    });
  }

  /* ── 클릭 라우팅 (5차) ─────────────────────────────────────────────────── */
  
  



  /* ══════════════════════════════════════════════════════════════════════════
     ✨ 6차 안건 (2026-11-29) — ✨매력 · 📈지분/M&A · 🧾직원 거래일지 · 🏆명예의 전당 · 🏢회사방문
     · 모든 상태는 SHOP 안(ck6/equity)에만 둔다 → shopSave() 로 로컬 + hq_wallets 동기화.
     · 매력은 저장값이 아니라 '지금 보유·착용한 것'에서 매번 계산한다(이중 집계 방지).
     · 새 현금 항: 지분 배당은 SHOP.earn(현금성 수입), 지분 매수는 SHOP.spent(지출).
     ══════════════════════════════════════════════════════════════════════════ */

  /* ── 📅 오늘 날짜 표기 (회의실 헤더 · 회의록 · 채팅 날짜 구분 공용) ─────────
     · CK6_DOW 는 부팅 시점(var mode 옆)에서 선언한다 — 여기 두면 2D 새로고침에서
       선언 전 호출로 멈춘다. 혹시 비어 있어도 오늘 날짜 표기가 깨지지 않게 폴백을 둔다. */
  function ck6Dow() {
    return (CK6_DOW && CK6_DOW.length === 7) ? CK6_DOW : ['일', '월', '화', '수', '목', '금', '토'];
  }
  function ck6TodayDot() {
    var d = new Date(), DOW = ck6Dow();
    return d.getFullYear() + '. ' + ('0' + (d.getMonth() + 1)).slice(-2) + '. ' + ('0' + d.getDate()).slice(-2)
      + ' (' + DOW[d.getDay()] + ')';
  }
  function ck6TodayKr() {
    var d = new Date(), DOW = ck6Dow();
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DOW[d.getDay()] + '요일';
  }
  function ck6TodayMd() {
    var d = new Date(), DOW = ck6Dow();
    return (d.getMonth() + 1) + '/' + d.getDate() + ' (' + DOW[d.getDay()] + ')';
  }
  function ck6Ago(k) {
    var d = new Date(); d.setDate(d.getDate() - Math.max(0, hqNum(k)));
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  /* ── 🏎️ 모터스 전시장 — 원형 턴테이블 위에 차량을 정확히 올린다 ───────────
     · 배경(showroom-bg.webp 1600×900)의 cover 매핑을 그대로 계산해
       턴테이블 중심 x=650 · 접지면 y=700 · 차량 폭 700 을 화면 좌표로 옮긴다.
     · 그래서 390 모바일·1440 데스크톱 어디서든 차량이 원형판 중앙에 앉는다. */
    var CK6_BG;
  function ck6PlaceCars(host) {
    var root = host || document;
    if (!root || !root.querySelectorAll) return;
    Array.prototype.forEach.call(root.querySelectorAll('img[data-ck6car]'), function (img) {
      var box = img.parentElement;
      if (!box) return;
      var W = box.clientWidth, H = box.clientHeight;
      if (!W || !H) return;
      var s = Math.max(W / CK6_BG.w, H / CK6_BG.h);          /* background-size:cover */
      var ox = (W - CK6_BG.w * s) / 2, oy = (H - CK6_BG.h * s) / 2;
      var w = CK6_BG.cw * s;
      var cx = CK6_BG.cx * s + ox;
      var by = CK6_BG.base * s + oy;                          /* 접지면(바퀴 밑동) y */
      img.style.width = Math.round(w) + 'px';
      img.style.height = 'auto';
      img.style.left = Math.round(cx - w / 2) + 'px';
      img.style.bottom = Math.round(H - by) + 'px';
      img.style.right = 'auto';
      img.style.transform = 'none';
    });
  }
    var ck6RzT;
  

  /* [data-ck6today] / [data-ck6md] 를 오늘 날짜로 채운다 — 하드코딩 날짜(P1-1) 제거 */
  function ck6PaintToday() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-ck6today]'), function (el) { el.textContent = ck6TodayDot(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-ck6md]'), function (el) { el.textContent = ck6TodayMd(); });
  }

  /* ── 상태 헬퍼 ─────────────────────────────────────────────────────────── */
  function ck6P() {
    var o = ck4Obj('ck6');
    if (!o.hall || typeof o.hall !== 'object') o.hall = {};
    if (!o.trades || typeof o.trades !== 'object') o.trades = {};
    return o;
  }
  function ck6EqMap() { var o = ck4Obj('equity'); return o; }

  /* ══ ✨ 매력(Charisma) ═════════════════════════════════════════════════════
     차량 · 대표 전용 아이템 · 게스트용 매력 아이템 · 선물 로 오른다.
     · 높을수록 스카우트 성공률·연봉 협상·차량/은행 우대·팀 충성도 방어가 좋아진다. */
    var CK6_CAR_CHA;
  function ck6CarCha() {
    var cars = [];
    try { cars = motorsState().cars || []; } catch (e) { cars = []; }
    if (!cars.length) return 0;
    var best = 0;
    /* 🎨 6차 — 차량 기본 매력 + 그 차에 고른 컬러·트림·패키지 매력 */
    cars.forEach(function (c) {
      var v = (CK6_CAR_CHA[c.id] || 2) + ((typeof carOptCha === 'function') ? carOptCha(c) : 0);
      if (v > best) best = v;
    });
    return best + Math.min(4, cars.length - 1);      /* 보유 대수마다 +1 (최대 +4) */
  }
  function ck6CeoCha() {
    var v = 0;
    try { ck5WornList('ceo').forEach(function (it) { v += hqNum(it.loyal) * 2; }); } catch (e) {}
    return v;
  }
  function ck6GuestCha() {
    var v = 0;
    try { ck5WornList('guest').forEach(function (it) { v += hqNum(it.loyal) * 2; }); } catch (e) {}
    return v;
  }
  function ck6GiftCha() { return Math.min(12, Math.floor(hqNum(ck6P().gifts) / 2)); }
  /* 👔 지금 착용한 의상·액세서리 매력 + 보유 세트 보너스(세트당 +1, 최대 +3) */
  function ck6SetOwn(st) {
    try {
      if (!st) return false;
      if (!shopOwned(st.fit)) return false;
      return st.accs.every(function (k) { return accOwned(k); });
    } catch (e) { return false; }
  }
  function ck6LookCha() {
    var v = 0;
    try {
      var m = (typeof meModel !== 'undefined' && meModel) ? meModel : null;
      if (m) {
        v += hqNum((outfitOf(m.fit) || {}).cha);
        v += hqNum((accOf(m.acc) || {}).cha);
      }
    } catch (e) {}
    var sets = 0;
    try { SETS.forEach(function (s) { if (ck6SetOwn(s)) sets++; }); } catch (e) {}
    return v + Math.min(3, sets);
  }
  function charismaParts() {
    var car = ck6CarCha(), ceo = ck6CeoCha(), guest = ck6GuestCha(), gift = ck6GiftCha();
    var look = ck6LookCha();
    return { car: car, ceo: ceo, guest: guest, gift: gift, look: look,
             total: car + ceo + guest + gift + look };
  }
  function charisma() { return Math.max(0, Math.min(100, charismaParts().total)); }
  function charismaTier() {
    var c = charisma();
    return c >= 80 ? '레전드' : (c >= 60 ? '스타' : (c >= 40 ? '프로' : (c >= 20 ? '주니어' : '견습')));
  }
  /* 매력이 실제로 주는 효과 — 한 곳에서만 계산해 화면·로직이 같은 값을 쓴다 */
  function charismaBonus() {
    var c = charisma();
    /* 🚗 차량 트림·패키지의 '스카우트' 옵션 — 🧠 고문 스카우트와 💼 비서 스카우트에만 붙는다.
       일반 AI 팀원 스카우트(crew)는 매력만 본다(2026-11-30 회장님 지시). */
    var carS = 0;
    try {
      motorsState().cars.forEach(function (x) { var s = carOptScout(x); if (s > carS) carS = s; });
    } catch (e) { carS = 0; }
    return {
      crew: Math.round(c * 0.35 * 10) / 10,            /* 🤝 일반 AI 팀원 스카우트 점수 — 매력만 */
      scout: Math.round((c * 0.35 + carS) * 10) / 10,  /* (옛 이름) 스카우트 점수 + 차량 옵션 */
      adv: Math.round((c * 0.25 + carS) * 10) / 10,    /* 🧠 고문 스카우트 — 매력 + 🚗 차량 옵션 */
      sec: Math.round((c * 0.25 + carS) * 10) / 10,    /* 💼 비서 스카우트 — 매력 + 🚗 차량 옵션 */
      disc: Math.round(Math.min(0.15, c / 800) * 1000) / 1000,  /* 이적료·고문 영입 할인 */
      car: Math.round(Math.min(0.08, c * 0.0008) * 1000) / 1000, /* 차량 추가 할인 */
      loan: Math.round(Math.min(0.40, c * 0.004) * 100) / 100,  /* 대출 한도 +% */
      rate: Math.round(Math.min(0.0025, c * 0.000025) * 1e6) / 1e6, /* 대출 금리 −(일) */
      loyal: Math.min(3, Math.round(c / 25))        /* 팀 충성도 자연 방어 +/일 */
    };
  }
  function ck6ChaMax() {
    var P = ck6P(), c = charisma();
    if (c > hqNum(P.chaMax)) { P.chaMax = c; }
    return hqNum(P.chaMax);
  }
  function ck6ChaEffectsHTML() {
    var b = charismaBonus();
    return '<div class="ck6-cha-eff">'
      + '<span>🧠 고문 스카우트 <b>+' + b.adv + '</b></span>'
      + '<span>💼 비서 스카우트 <b>+' + b.sec + '%p</b></span>'
      + '<span>🏎️ 차량 <b>−' + Math.round(b.car * 100) + '%</b></span>'
      + '<span>🏦 대출 한도 <b>+' + Math.round(b.loan * 100) + '%</b></span>'
      + '<span>💳 대출 금리 <b>−' + (b.rate * 100).toFixed(2) + '%p</b></span>'
      + '<span>❤️ 충성 방어 <b>+' + b.loyal + '/일</b></span>'
      + '</div>';
  }
  function paintCharisma() {
    var host = document.querySelector('[data-ck6-cha]');
    if (!host) return;
    var p = charismaParts(), c = charisma(), max = ck6ChaMax();
    var bonus = ck6Subs().length;
    host.innerHTML =
      '<div class="ck6-cha"><div class="ck6-cha-v"><b>✨ ' + c + '</b><i>/ 100</i>'
      + '<span class="ck6-cha-tier">' + charismaTier() + '</span>'
      + '<span class="ck6-cha-champ" role="button" tabindex="0" data-room-open="hall" title="시즌 챔피언 트로피 — 눌러서 명예의 전당 열기">🏆 우승 <b>' + champCount() + '회</b></span></div>'
      + '<div class="ck6-cha-bar"><i style="width:' + Math.max(2, Math.min(100, c)) + '%"></i></div>'
      + '<div class="ck6-cha-parts">'
      + '<span>👔 의상·액세서리 <b>+' + (p.look || 0) + '</b></span>'
      + '<span>🏎️ 차량 <b>+' + p.car + '</b></span>'
      + '<span>👑 대표 아이템 <b>+' + p.ceo + '</b></span>'
      + '<span>🧳 게스트 아이템 <b>+' + p.guest + '</b></span>'
      + '<span>🎁 선물 <b>+' + p.gift + '</b></span>'
      + '</div>'
      + ck6ChaEffectsHTML()
      + '<div class="ck6-cha-foot"><span>최고 기록 <b>' + max + '</b> · 🏢 계열사 <b>' + bonus + '</b>개</span>'
      + '<button type="button" class="ck6-go" data-room-open="hall">🏆 명예의 전당</button>'
      + '<button type="button" class="ck6-go" data-room-open="visit">🏢 회사방문</button></div></div>';
  }

  /* ══ 📈 타사 지분 투자 + 🤝 51% M&A ═══════════════════════════════════════
     · 기업가치 = 그 회사의 총순자산(현금+예금−대출+주식평가+자산) — 순위표와 같은 식.
     · 지분 매수 가격 = 기업가치 × 지분%.
     · 배당 = 상대 회사 하루 수익 × 내 지분% (일일 정산, 현금성 수입).
     · 51% 이상이면 자회사 편입 → 그룹 총자산·계열사 배지. */
  /* 9차 밸런스 — 기업가치 대비 하루 운용 수익 1.8% → 0.18%.
     · 1.8%면 지분 25%를 사면 원금의 1.8%/일(월 55%)이 상대 회사에서 빠져나가지도 않고 새로 찍혀 나왔다
       (배당이 상대 회사 지갑에서 차감되지 않는 구조 → 12개월 시뮬에서 무에서 돈이 생성됨).
     · 실제 배당의 본체는 아래 ck6CompanyDayIncome 의 '그 회사 팀원의 실제 하루 손익' 이다. */
    var CK6_YIELD;
  function ck6RowOf(name) {
    var hit = rankOf(name);
    if (hit) return hit.r;
    var s = hqStaffOf(name);
    if (s) return hqStaffRow(s);
    return null;
  }
  function ck6Valuation(x) {
    /* 2026-12-01 회장님 확정 — 기업가치 = 현금·운용자산 + 사무실(70% 잔존) + 전용 회의실(70% 잔존)
       + 보유 차량 + 인재가치(팀원·비서·고문 몸값 50%). 지분 투자금액과 51% 인수가가 모두 이 값을 쓴다. */
    var r = (typeof x === 'string') ? ck6RowOf(x) : x;
    return r ? companyValueOf(r) : 5000;
  }
  /* 기업가치 구성 — 인수가·투자 확인 창과 계열사 카드에 같은 값으로 보여 준다 */
  function ck6AssetBreakdown(name) {
    /* 🧮 2026-12-01 #34863·#34880 IMG_3370 — **한 기준표(rowAssetTable)** 만 쓴다.
       예전에는 crew_stats._off 만 읽어서, 그 키를 안 싣는 시뮬 직원 행(초코 알파 캐피탈 · 프라이빗
       스위스 살롱)이 '🏢 사무실 0 G' 으로 보였다. 이제 사무실 70% · 전용 회의실 70% · 차량 잔존 ·
       인재(팀원+비서+고문 몸값 50%)를 회사방문·총순자산·기업가치와 같은 식으로 계산한다. */
    var r = (typeof name === 'string') ? ck6RowOf(name) : name;
    if (typeof rowAssetTable === 'function') return rowAssetTable(r);
    var cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    return { off: hqNum(cs._off), meet: hqNum(cs._meet && cs._meet.v), meetK: '', meetNm: '',
             car: hqNum(cs._car), talent: talentValueOfRow(r), talentN: '' };
  }
  function ck6Eq(name) {
    var m = ck6EqMap(), e = m[String(name)];
    return (e && hqNum(e.pct) > 0) ? e : null;
  }
  function ck6EqPct(name) { var e = ck6Eq(name); return e ? hqNum(e.pct) : 0; }
  /* 📈 P1 (2026-11-30) — 회사별 지분 총합 100% 상한.
     · 내 지분은 이 브라우저 지갑(SHOP.equity), 다른 참여자 지분은 서버 순위표 crew_stats._eq(공개값)로 센다.
     · 서버에 지분 컬럼이 없어도, 이미 공개 중인 crew_stats(jsonb)에 작은 키 하나를 더해 총합을 맞춘다. */
  function ck6EqPub() {
    var m = ck6EqMap(), out = {};
    Object.keys(m).forEach(function (n) {
      var p = hqNum(m[n] && m[n].pct);
      if (p > 0) out[n] = Math.round(p * 100) / 100;
    });
    return out;
  }
  function ck6HeldAll(name) {
    var me = lbName(), tot = ck6EqPct(name);
    try {
      (LB.rows || []).forEach(function (r) {
        if (!r || String(r.name) === me) return;
        var eq = r.crew_stats && r.crew_stats._eq;
        if (eq && typeof eq === 'object') tot += hqNum(eq[String(name)]);
      });
    } catch (e) {}
    return Math.round(tot * 100) / 100;
  }
  // Only explicit majority ownership can provide an affiliation. No wallet writes.
  function ck6ParentCompany(name) {
    var target=String(name||'').trim(), self=String(lbName()||'').trim();
    if(!target || !hasCompanyRow(target)) return null;
    var own=(target!==self)?ck6EqPct(target):0;
    function parentResult(owner,pct,company) {
      return { owner:owner, pct:pct, company:typeof company==='string'?company.trim():'' };
    }
    // This viewer's wallet is current; their own public ranking row can be stale.
    if(Number.isFinite(own)&&own>=51&&own<=100) return parentResult(self,own,SHOP.company);
    var candidates = new Map();
    ((typeof LB!=='undefined'&&Array.isArray(LB.rows))?LB.rows:[]).forEach(function(r){
      if(!r || !r.name || typeof r.name!=='string') return;
      var owner=r.name.trim(), eq=r.crew_stats&&r.crew_stats._eq;
      if(!owner || owner===self || owner===target || !eq || typeof eq!=='object'
        || !Object.prototype.hasOwnProperty.call(eq,target)) return;
      var pct=eq[target];
      if(typeof pct!=='number' || !Number.isFinite(pct) || pct<51 || pct>100) return;
      var next=parentResult(owner,pct,r.company);
      var seen=candidates.get(owner);
      if(seen && (seen.pct!==next.pct || seen.company!==next.company)) { candidates.set(owner,{conflict:true});return; }
      candidates.set(owner,next);
    });
    if(candidates.size!==1)return null;
    var match=candidates.values().next().value;
    return match.conflict?null:match;
  }
  function ck6AffiliationHTML(name, inVisitCard) {
    var p=ck6ParentCompany(name);
    if(!p)return '';
    var tag=inVisitCard?'span':'div';
    return '<'+tag+' class="ck6-affiliation"><b>모회사</b> <span>'+esc(p.company||'회사명 확인 중')
      +'</span><small>자회사 · 모회사 지분 '+esc(String(p.pct))+'%</small></'+tag+'>';
  }
  function ck6CompanyDayIncome(name) {
    var r = ck6RowOf(name);
    var val = ck6Valuation(r || name);
    var office = String((r && r.office) || 'default');
    var grade = OFFICE_GRADE[office] || 2;
    var crewDay = 0;
    try {
      var st = (r && r.crew_stats) || {};
      Object.keys(st).forEach(function (k) {
        var x = st[k];
        if (!x || typeof x !== 'object') return;
        var days = Math.max(1, hqNum(x.days) || 1);
        crewDay += hqNum(x.pnl) / days;
      });
    } catch (e) {}
    return Math.round((val * CK6_YIELD + grade * 22 + Math.max(0, crewDay)) * 100) / 100;
  }
  function ck6Dividend(name) {
    var pct = ck6EqPct(name);
    if (pct <= 0) return 0;
    return Math.round(ck6CompanyDayIncome(name) * pct / 100 * 100) / 100;
  }
  function ck6Price(name, pct) { return Math.round(ck6Valuation(name) * hqNum(pct) / 100); }
  function ck6Subs() {
    var m = ck6EqMap(), out = [];
    Object.keys(m).forEach(function (n) {
      var e = m[n];
      if (e && hqNum(e.pct) >= 51) out.push({ name: n, e: e });
    });
    return out;
  }
  function ck6GroupNet() {
    /* 🛠️ P0-5 — 계열사(51%+) 평가액은 이제 hqTotalNet() 안(equityValueMine)에 이미 들어 있다.
       여기서 또 더하면 그룹 총자산이 두 번 계산되므로 그대로 돌려준다. */
    return hqTotalNet();
  }
  function ck6Buy(name, pct, conf) {
    var me = lbName();
    if (!name || name === me) { hqToast('내 회사 지분은 살 수 없습니다', 'warn'); return; }
    if (!hqCan('equity')) { hqToast('🏢 먼저 내 회사를 설립해야 지분 투자를 할 수 있습니다', 'warn'); return; }
    var cur = ck6EqPct(name), add = hqNum(pct);
    if (!(add > 0)) return;
    if (cur + add > 100) { hqToast('지분은 100%까지입니다 — 현재 ' + cur + '% · 요청 ' + add + '%', 'warn'); return; }
    /* 🛡️ P1 — 회사 하나의 지분은 나 + 다른 참여자를 합쳐 100%를 넘을 수 없다 */
    var heldAll = ck6HeldAll(name), roomLeft = Math.round((100 - heldAll) * 100) / 100;
    if (add > roomLeft + 1e-9) {
      hqToast('📈 ' + name + ' 지분은 총 100%까지만 보유할 수 있습니다 — 내 ' + cur + '% · 다른 참여자 '
        + (Math.round((heldAll - cur) * 100) / 100) + '% · 남은 지분 ' + Math.max(0, roomLeft) + '%', 'warn');
      return;
    }
    var r = ck6RowOf(name);
    if (!r) { hqToast('회사 정보를 불러오지 못했습니다 — 잠시 뒤 다시 시도해 주세요', 'warn'); return; }
    var price = ck6Price(name, add), bal = shopBalance(), val = ck6Valuation(r);
    if (price > bal + 1e-9) {
      hqToast('지분 매수 자금이 부족합니다 — ' + hqGold(price) + ' 필요 · 보유 ' + hqGold(bal), 'warn');
      return;
    }
    var after = cur + add, div = Math.round(ck6CompanyDayIncome(name) * after / 100 * 100) / 100;
    if (!conf) {
      var brk0 = ck6AssetBreakdown(name);
      ckConfirm('📈 <b>' + esc(r.company || name) + '</b> 지분 <b>' + add + '%</b>를 매수하시겠습니까?<br>'
        + '기업가치 <b>' + hqGold(val) + '</b> × ' + add + '% = <b>' + hqGold(price) + '</b> · 매수 후 잔액 <b>'
        + hqGold(Math.max(0, bal - price)) + '</b><br>내 지분 <b>' + cur + '% → ' + after + '%</b> · 하루 배당 <b>'
        + hqGold(div) + '</b> (상대 회사 하루 수익 ' + hqGold(ck6CompanyDayIncome(name)) + '의 ' + after + '%)'
        + '<br><span style="font-size:11px;opacity:.85">인수가에 포함 — 🏢 사무실 ' + hqGold(brk0.off)
        + ' · 🏢 전용 회의실 ' + hqGold(brk0.meet) + (brk0.meetK ? ' (' + esc(brk0.meetK) + (brk0.meetNm ? ' ' + esc(brk0.meetNm) : '') + ')' : '')
        + ' · 🏎️ 차량 ' + hqGold(brk0.car) + ' · 💼 인재 ' + hqGold(brk0.talent) + '</span>'
        + (after >= 51 ? '<br>🤝 <b>51% 이상 — 자회사로 편입됩니다(M&A)</b>' + (brk0.meet ? ' · 보유 회의실도 함께 승계' : '') : ''),
        function () { ck6Buy(name, add, true); }, { ok: '지분 매수' });
      return;
    }
    SHOP.spent = ck4Round(hqNum(SHOP.spent) + price);
    var m = ck6EqMap();
    var e = m[name] || (m[name] = { pct: 0, cost: 0, at: ck4Today(), sub: 0 });
    e.pct = ck4Round(hqNum(e.pct) + add);
    e.cost = ck4Round(hqNum(e.cost) + price);
    e.val = val;
    e.nm = String(r.company || name);
    var becameSub = false;
    if (e.pct >= 51 && !e.sub) { e.sub = 1; e.subAt = ck4Today(); becameSub = true; }
    shopSave();
    try { lbPush(true); } catch (err) {}
    /* ✉️ 2026-12-01 — 지분 투자·M&A 를 당한 대표의 메일함으로 통보(그 사람이 접속하면 도착) */
    try {
      if (typeof mailSendTo === 'function') {
        var became = (e.pct >= 51);
        mailSendTo(name, became ? '🤝 M&A 인수 통보 — ' + (e.nm || name) : '📈 지분 투자 통보 — ' + (e.nm || name),
          lbName() + ' 님이 ' + (e.nm || name) + ' 지분 ' + (became ? '51% 이상을 인수했습니다(M&A)' : add + '%를 매수했습니다') + '.\n'
          + '내 지분 ' + e.pct + '% · 투자금 ' + hqGold(price) + '.\n'
          + (became ? '51% 이상이면 자회사(계열사)로 편입됩니다.' : '배당은 상대 회사 하루 수익의 지분만큼 매일 정산됩니다.'),
          { kind: 'none' });
      }
    } catch (err) {}
    try { paintVisitHub(); } catch (err) {}
    try { paintCharisma(); } catch (err) {}
    if (becameSub) {
      hqToast('🤝 M&A 완료 — ' + (e.nm || name) + ' 지분 ' + e.pct + '% · 자회사로 편입했습니다 (그룹 계열사 ' + ck6Subs().length + '개)', 'ok');
      try {
        var line = '[M&A · ' + lbName() + ' → ' + name + '] ' + (e.nm || name) + ' 지분 ' + e.pct + '% 인수 — 초코퀀트 그룹 계열사로 편입';
        if (typeof liveInsertRow === 'function') liveInsertRow(line, 'decision', lbName());
        extra.push({ a: 'me', t: nowLabel(), tag: 'general', kind: 'chat', x: line });
        if (typeof render === 'function') render();
        if (typeof updateCounts === 'function') updateCounts();
      } catch (err) {}
      try { ck6HallTick(); } catch (err) {}
    } else {
      hqToast('📈 ' + (e.nm || name) + ' 지분 ' + add + '% 매수 — 내 지분 ' + e.pct + '% · 하루 배당 '
        + hqGold(ck6Dividend(name)) + ' (' + hqGold(price) + ' 지출)', 'ok');
    }
    try { if (typeof vstName !== 'undefined' && vstName === name) openVisit(name); } catch (err) {}
  }
  /* 일일 정산 — 보유 지분만큼 상대 회사 수익을 배당으로 받는다(하루 1회) */
  function ck6EquitySettle() {
    var today = ck4Today();
    if (SHOP.eqDay === today) return 0;
    var m = ck6EqMap(), names = Object.keys(m).filter(function (n) { return m[n] && hqNum(m[n].pct) > 0; });
    SHOP.eqDay = today;
    if (!names.length) { shopSave(); return 0; }
    var total = 0;
    names.forEach(function (n) {
      var e = m[n], r = ck6RowOf(n);
      if (r) e.val = ck6Valuation(r);
      total += Math.max(0, ck6CompanyDayIncome(n) * hqNum(e.pct) / 100);
    });
    total = ck4Round(total);
    if (total > 0) {
      SHOP.earn = ck4Round(hqNum(SHOP.earn) + total);
      SHOP.eqEarn = ck4Round(hqNum(SHOP.eqEarn) + total);
    }
    shopSave();
    return total;
  }

  /* ── 회사 방문 허브 (🏢 네비 바로가기) ─────────────────────────────────── */
  function ck6CompanyList() {
    var rows = (LB.rows && LB.rows.length) ? LB.rows.slice() : HQ_STAFF.map(hqStaffRow);
    var me = lbName(), out = [];
    rows.forEach(function (r) {
      if (!r || String(r.name) === me) return;
      out.push(r);
    });
    out.sort(function (a, b) { return rowNet(b) - rowNet(a); });
    return out;
  }
  function ck6EqCellHTML(name, r) {
    if (!hasCompanyRow(name)) {
      return '<div class="ck6-eq"><div class="ck6-eq-h"><b>📈 지분 투자</b><i>회사 미설립 — 지분 없음</i></div>'
        + '<div class="ck6-eq-now">🔒 <b>회사 설립 후</b> 지분 투자·51% M&amp;A 를 할 수 있습니다</div>'
        + '<p class="ck6-eq-note">' + esc(String(name)) + ' 님은 아직 회사를 세우지 않았습니다 — 초코퀀트 소속 사원이라 살 지분이 없습니다.</p></div>';
    }
    var val = ck6Valuation(r || name);
    var pct = ck6EqPct(name), day = ck6CompanyDayIncome(name), div = ck6Dividend(name);
    var e = ck6Eq(name);
    var hit = rankOf(name), rank = hit ? (hit.i + 1) : '—';
    var buttons = [[5, '5%'], [10, '10%'], [25, '25%']].map(function (x) {
      var price = ck6Price(name, x[0]);
      var dis = (pct + x[0] > 100) || !hqCan('equity');   /* 9차 — 미창업은 지분·M&A 잠금 */
      return '<button type="button" class="ck6-eq-b" data-eq-buy="' + escAttr(name) + ':' + x[0] + '"'
        + (dis ? ' aria-disabled="true" disabled' : '') + ' title="지분 ' + x[1] + ' 매수 · ' + hqGold(price) + '">'
        + x[1] + ' <b>' + hqGold(price) + '</b></button>';
    }).join('');
    var maPrice = ck6Price(name, 51);
    var maBtn = (pct >= 51)
      ? '<button type="button" class="ck6-eq-ma on" disabled>🤝 자회사 · 지분 ' + pct + '%</button>'
      : '<button type="button" class="ck6-eq-ma" data-eq-buy="' + escAttr(name) + ':' + (51 - pct) + '"' + (!hqCan('equity') ? ' aria-disabled="true" disabled' : '') + ' title="51%까지 채워 자회사로 편입 · ' + hqGold(maPrice) + '">🤝 51% 인수 <b>'
        + hqGold(maPrice) + '</b></button>';
    /* 이미 받은 행(r)이 있으면 그 행으로 계산 — 이름으로 다시 찾을 때와 값이 갈리지 않게 */
    var brk = ck6AssetBreakdown(r || name);
    return '<div class="ck6-eq"><div class="ck6-eq-h"><b>📈 지분 투자</b>'
      + '<i>기업가치 ' + hqGold(val) + ' · 하루 수익 ' + hqGold(day) + ' · 순위 ' + rank + '위</i></div>'
      + ck6AffiliationHTML(name)
      + '<div class="ck6-eq-now">내 지분 <b>' + (pct ? pct + '%' : '—') + '</b> · 하루 배당 <b>'
      + (pct ? hqGold(div) : '0 G') + '</b>'
      + (e ? ' · 투자원금 ' + hqGold(e.cost) : '') + '</div>'
      + '<div class="ck6-eq-assets">🏢 사무실 <b>' + hqGold(brk.off) + '</b> · 🏢 회의실 <b>' + hqGold(brk.meet)
      + '</b>' + (brk.meetK ? ' (' + esc(brk.meetK) + ')' : '') + ' · 🏎️ 차량 <b>' + hqGold(brk.car)
      + '</b> · 💼 인재 <b>' + hqGold(brk.talent) + '</b>' + (brk.talentN ? ' (' + esc(brk.talentN) + ')' : '') + '</div>'
      + '<div class="ck6-eq-bs">' + buttons + maBtn + '</div>'
      + '<p class="ck6-eq-note">배당은 매일 출근 정산 때 내 지갑으로 들어옵니다 · 51% 이상이면 자회사(계열사)로 편입됩니다</p></div>';
  }
  function paintVisitHub() {
    var host = document.querySelector('[data-visit-hub]');
    if (!host) return;
    var rows = ck6CompanyList();
    var subs = ck6Subs();
    /* 🏢 2026-11-30 — 미창업 직원도 목록에 있으므로 '회사 N개'가 아니라 회사/직원을 나눠 센다 */
    var coN = rows.filter(function (r) { return !!String((r && r.company) || ''); }).length;
    var head = '<div class="ck6-vh-top">'
      + '<div class="ck6-vh-k"><span>🏢 회사 방문</span><b>' + rows.length + '곳</b>'
      + '<em>회사 ' + coN + ' · 🏢 미창업 직원 ' + (rows.length - coN) + ' (초코퀀트 소속) · 기업가치 순</em></div>'
      + '<div class="ck6-vh-sum"><span>내 지분 <b>' + Object.keys(ck6EqMap()).filter(function (n) { return ck6EqPct(n) > 0; }).length + '곳</b></span>'
      + '<span>하루 배당 <b>' + hqGold(Object.keys(ck6EqMap()).reduce(function (s, n) { return s + ck6Dividend(n); }, 0)) + '</b></span>'
      + '<span>계열사 <b>' + subs.length + '개</b></span></div></div>';
    if (!rows.length) { host.innerHTML = head + '<div class="ck6-vh-empty">회사 목록을 불러오는 중입니다 — 잠시 뒤 다시 열어 주세요.</div>'; return; }
    var list = rows.map(function (r) {
      var nm = String(r.name);
      var pct = ck6EqPct(nm), div = ck6Dividend(nm), val = ck6Valuation(r);
      var e = ck6Eq(nm);
      /* 🏢 방문 전에 한눈에 — 팀원·비서/고문·누적 손익·예상 배당(5%)·차량 */
      var hasCoRow = hasCompanyRow(nm);
      var crewN = String(r.crew_names || '').split('|').filter(function (x) { return !!x; }).length;
      var secS = hasCoRow ? ((nm === lbName()) ? mySec() : secOfCompany(nm)) : null, secG = secS ? secGrade(secS) : '';
      var advN = hasCoRow ? advOfCompany(nm).length : 0;
      var carsN = (r.crew_stats && r.crew_stats._garage) ? hqNum(r.crew_stats._garage.n) : 0;
      var day5 = hasCoRow ? Math.round(ck6CompanyDayIncome(nm) * 5) / 100 : 0;
      /* 🏢 2026-11-30 — 회사가 없으면 '윤성 님의 회사 / 윤성 대표'가 아니라 초코퀀트 소속 직원이다.
         (처음 입장 = 초코퀀트 사원 · 창업하면 그 회사의 대표) */
      var tierN = nameTier(nm, r.pnl, r.company);
      var offN = officeOf(String(r.office || 'default')).em + ' ' + officeOf(String(r.office || 'default')).nm;
      return '<div class="ck6-vh-c' + (e ? ' mine' : '') + (hasCoRow ? '' : ' noco') + '">'
        /* 🩷 2026-12-02 — 초코는 옛 왕관 사진(r.look)이 아니라 최신 분홍 프로필
           🎭 2026-12-05 — 고정 임직원 6명 모두 공식 초상화 한 기준(hqFaceSrc) */
        + '<span class="ck6-vh-av">' + (function () {
            var pk = '';
            try { pk = (typeof hqFaceSrc === 'function') ? hqFaceSrc(nm) : ''; } catch (e0) { pk = ''; }
            var src = pk || ASSETS[r.look] || '';
            return src ? '<img alt="" src="' + src + '">' : '🏢';
          })() + '</span>'
        + '<span class="ck6-vh-who"><b>' + (hasCoRow
            ? esc(r.company)
            : esc(nm) + ' <span class="ck6-vh-bd">미창업 · 초코퀀트 소속</span>') + '</b>'
        + '<i>' + (hasCoRow
            ? esc(nm) + ' ' + esc(tierN) + ' · ' + esc(offN)
            : '초코퀀트 · ' + esc(tierN) + ' · ' + esc(offN)) + '</i>'
        + '<em class="ck6-vh-meta">'
        + '<span>👥 팀원 <b>' + crewN + '</b>명</span>'
        + (hasCoRow
            ? '<span>💼 비서 ' + (secG ? '<b>' + esc(secG) + '</b>급' : '미고용') + ' · 🎯 고문 <b>' + advN + '</b>명</span>'
            : '<span class="noco">🏢 회사 미설립 — 팀원·비서·고문·지분 없음</span>')
        + '<span>📈 누적 손익 <b class="' + (hqNum(r.pnl) >= 0 ? 'up' : 'dn') + '">' + hqSigned(r.pnl) + '</b></span>'
        + '<span>💰 배당 5% <b>' + hqGold(day5) + '</b>/일</span>'
        + '<span class="car' + (carsN ? '' : ' zero') + '">🏎️ <b>' + carsN + '</b>대</span>'
        + (function () { var mk = (r.crew_stats && r.crew_stats._meet && r.crew_stats._meet.k) || '';
            return '<span class="room' + (mk ? '' : ' zero') + '">🏢 회의실 <b>' + (mk || '—') + '</b></span>'; })()
        + '</em>'
        + (e ? '<em class="ck6-vh-eq">📈 내 지분 ' + pct + '%' + (pct >= 51 ? ' · 🤝 계열사' : '') + ' · 배당 ' + hqGold(div) + '/일' : '')
        + (hasCoRow ? ck6AffiliationHTML(nm, true) : '')
        + '</span>'
        + '<span class="ck6-vh-v"><em>기업가치</em><b>' + hqGold(val) + '</b></span>'
        + '<span class="ck6-vh-b">'
        + '<button type="button" class="ck6-vh-go" data-vst-go="' + escAttr(nm) + '">🚪 방문</button>'
        /* 🏛️ 2026-12-01 — 전용 회의실(_meet)·비서·고문이 있는 회사는 목록에서 바로 구경 */
        + (typeof visitRoomChipsHTML === 'function' ? visitRoomChipsHTML(nm) : '')
        + (hasCoRow
            ? '<button type="button" class="ck6-vh-eq-b" data-eq-buy="' + escAttr(nm) + ':5"' + (!hqCan('equity') ? ' aria-disabled="true" disabled title="🔒 회사 설립 필요"' : '') + '>📈 5% ' + hqGold(ck6Price(nm, 5)) + '</button>'
              + (pct >= 51 ? '' : '<button type="button" class="ck6-vh-ma" data-eq-buy="' + escAttr(nm) + ':' + (51 - pct) + '"' + (!hqCan('equity') ? ' aria-disabled="true" disabled title="🔒 회사 설립 필요"' : '') + '>🤝 51%</button>')
            : '<span class="ck6-vh-lock">🔒 회사 미설립 — 지분 없음</span>')
        + '</span></div>';
    }).join('');
    host.innerHTML = head + '<div class="ck6-vh-list">' + list + '</div>'
      + '<p class="ck6-vh-note">🚪 방문 = 그 회사 사무실·팀원·비서·고문을 구경하고 스카우트합니다 · 🏢 미창업 직원은 초코퀀트 소속이라 지분이 없습니다(회사를 세우면 대표) · 지분 매수·M&A는 회사를 설립한 대표만 가능합니다.</p>';
  }

  /* ══ 🧾 AI 직원 최근 거래내역 일지 ════════════════════════════════════════ */
  function ck6Hash(s) {
    var h = 2166136261, t = String(s);
    for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  function ck6ScanList() {
    var S = window.CKQ_SCAN, out = [];
    if (S && S.tickers) Object.keys(S.tickers).forEach(function (k) { out.push({ s: k, n: (S.tickers[k] && S.tickers[k].n) || k }); });
    if (!out.length) out = [{ s: 'HD', n: '홈디포' }, { s: 'MCD', n: '맥도날드' }, { s: 'NVDA', n: '엔비디아' }, { s: 'QQQ', n: 'QQQ' }];
    return out;
  }
  function ck6PickSym(seed) { var a = ck6ScanList(); return a[ck6Hash(seed) % a.length]; }
  function ck6TradesOf(p) {
    if (p && (crewIsResearchSupport(p.role) || crewIsAnalyst(p.role))) return [];
    var P = ck6P(), id = (p && p.id) ? p.id : '';
    return (id && Array.isArray(P.trades[id])) ? P.trades[id] : [];
  }
  /* 정산 1회 = 거래 1~2건 기록 (그날 실제 손익을 종목별로 나눠 담는다) */
  function ck6TradeTick(p, dayV, day) {
    if (!p || !p.id || (crewIsResearchSupport(p.role) || crewIsAnalyst(p.role))) return;
    day = day || ck4Today();
    var P = ck6P();
    var arr = P.trades[p.id] = Array.isArray(P.trades[p.id]) ? P.trades[p.id] : [];
    for (var i = 0; i < arr.length; i++) if (arr[i].d === day) return;
    var v = Math.round(hqNum(dayV) * 100) / 100;
    var two = Math.abs(v) >= 60;
    var a = ck6PickSym(p.id + '|' + day + '|a');
    arr.push({ d: day, s: a.s, n: a.n, side: v >= 0 ? '매수 → 익절' : '매수 → 손절', pnl: two ? Math.round(v * 0.62 * 100) / 100 : v });
    if (two) {
      var b = ck6PickSym(p.id + '|' + day + '|b');
      arr.push({ d: day, s: b.s, n: b.n, side: v >= 0 ? '매수 → 보유' : '매수 → 손절', pnl: Math.round((v - Math.round(v * 0.62 * 100) / 100) * 100) / 100 });
    }
    while (arr.length > 14) arr.shift();
    shopSave();
  }
  /* 기존 팀원 — 누적 손익이 이미 있는데 일지가 없으면, 그 실제 누적값을 최근 며칠로 나눠 채운다 */
  function ck6TradeBackfill() {
    var P = ck6P();
    if (P.tbDone) return;
    var ppl = [];
    try { ppl = crewPeople(); } catch (e) { return; }
    ppl.forEach(function (p) {
      if (!p || !p.id || (crewIsResearchSupport(p.role) || crewIsAnalyst(p.role))) return;
      if (ck6TradesOf(p).length) return;
      var pnl = hqNum(p.pnl);
      if (!pnl) return;
      var n = Math.max(1, Math.min(4, Math.round(Math.abs(pnl) / 120)));
      var left = Math.round(pnl * 100) / 100, rows = [];
      for (var i = 0; i < n; i++) {
        var d = (i === n - 1) ? left : Math.round(left / (n - i) * 100) / 100;
        left = Math.round((left - d) * 100) / 100;
        var day = ck6Ago(n - i);
        var sym = ck6PickSym(p.id + '|' + day + '|a');
        rows.push({ d: day, s: sym.s, n: sym.n, side: d >= 0 ? '매수 → 익절' : '매수 → 손절', pnl: d });
      }
      P.trades[p.id] = rows;
    });
    P.tbDone = 1;
    shopSave();
  }
  function ck6TradeLogHTML(k) {
    var p = null;
    try { p = personById(k) || resolvePerson(k); } catch (e) { p = null; }
    var arr = ck6TradesOf(p).slice().sort(function (a, b) { return String(b.d).localeCompare(String(a.d)); });
    var sum = 0, sum5 = 0;
    arr.forEach(function (t, i) { sum += hqNum(t.pnl); if (i < 5) sum5 += hqNum(t.pnl); });
    if (!arr.length) {
      return '<div class="rs-sec"><div class="rs-sec-h">🧾 최근 거래내역 일지 <em>미국주식 · 매일 정산 기록</em></div>'
        + '<div class="rs-none">아직 기록이 없습니다 — 오늘 출근 정산부터 매매 일지가 쌓입니다.</div>'
        + '<p class="rs-note">예상 오늘 손익 <b>' + hqSigned(crewOneDay(crewInfo(k) || {})) + '</b> 은 위 카드의 오늘 예상 손익과 같습니다.</p></div>';
    }
    var rows = arr.slice(0, 8).map(function (t) {
      var up = hqNum(t.pnl) >= 0;
      return '<div class="ck6-tl-r"><span class="ck6-tl-d">' + esc(String(t.d || '').slice(5).replace('-', '/')) + '</span>'
        + '<span class="ck6-tl-s"><b>' + esc(t.s) + '</b> ' + esc(t.n) + '</span>'
        + '<span class="ck6-tl-x">' + esc(t.side || '') + '</span>'
        + '<span class="ck6-tl-p ' + (up ? 'up' : 'dn') + '">' + hqSigned(t.pnl) + '</span></div>';
    }).join('');
    return '<div class="rs-sec"><div class="rs-sec-h">🧾 최근 거래내역 일지 <em>미국주식 · 매일 정산 기록</em></div>'
      + '<div class="ck6-tl-sum"><span>최근 5건 <b class="' + (sum5 >= 0 ? 'up' : 'dn') + '">' + hqSigned(sum5) + '</b></span>'
      + '<span>일지 합계 <b class="' + (sum >= 0 ? 'up' : 'dn') + '">' + hqSigned(sum) + '</b></span>'
      + '<span>누적 수익 <b class="' + (hqNum(p && p.pnl) >= 0 ? 'up' : 'dn') + '">' + hqSigned(hqNum(p && p.pnl)) + '</b></span></div>'
      + '<div class="ck6-tl">' + rows + '</div>'
      + '<p class="rs-note">🧾 매일 출근 정산 때 그날 운용 손익을 종목별로 기록합니다 · 최근 14건 보관</p></div>';
  }
  function ck6TradeLine(p) {
    var arr = ck6TradesOf(p);
    if (!arr.length) return '';
    var t = arr[arr.length - 1];
    return '<i class="om-tend">🧾 최근 매매 <b>' + esc(t.s) + '</b> ' + esc(t.n) + ' '
      + '<b class="' + (hqNum(t.pnl) >= 0 ? 'up' : 'dn') + '">' + hqSigned(t.pnl) + '</b> · ' + esc(String(t.d || '')) + '</i>';
  }

  /* ══ 🏆 명예의 전당 — 트로피 진열장 ═══════════════════════════════════════ */
  function ck6HasCar(ids) {
    var cars = [];
    try { cars = motorsState().cars || []; } catch (e) { cars = []; }
    for (var i = 0; i < cars.length; i++) if (ids.indexOf(cars[i].id) >= 0) return 1;
    return 0;
  }
    var CK6_TROPHY;
  function ck6HallTick() {
    var P = ck6P(), today = ck4Today(), got = 0;
    CK6_TROPHY.forEach(function (t) {
      var v = 0;
      try { v = hqNum(t.get()); } catch (e) { v = 0; }
      if (v >= t.need && !P.hall[t.k]) { P.hall[t.k] = today; got++; }
    });
    ck6ChaMax();
    if (got) { try { shopSave(); } catch (e) {} }
    return got;
  }
  function champBlock() {
    var l = champHall();
    if (!l.length) {
      return '<div class="ck6-hall-g"><div class="ck6-hall-h">🏆 시즌 챔피언</div>'
        + '<p class="ck6-champ-none">아직 우승 기록이 없습니다 — 🏁 대회 초기화 때 실시간 순위 1위가 시즌 챔피언 트로피를 받습니다.</p></div>';
    }
    return '<div class="ck6-hall-g"><div class="ck6-hall-h">🏆 시즌 챔피언 <em>' + l.length + '회</em></div>'
      + '<div class="ck6-champ-list">' + l.slice(0, 8).map(function (c, i) {
          return '<div class="ck6-champ"><span class="ck6-champ-em">🏆</span>'
            + '<span class="ck6-champ-t"><b>' + esc(c.name) + '</b>'
            + '<i>' + esc(String(c.date || '')) + ' · 최종 총순자산 ' + hqGold(c.net) + '</i></span>'
            + (i === 0 ? '<span class="ck6-champ-b">최신</span>' : '') + '</div>';
        }).join('') + '</div></div>';
  }
  function paintHall() {
    var host = document.querySelector('[data-hall-body]');
    if (!host) return;
    try { ck6HallTick(); } catch (e) {}
    var P = ck6P(), got = 0, total = CK6_TROPHY.length;
    CK6_TROPHY.forEach(function (t) { if (P.hall[t.k]) got++; });
    var groups = [];
    CK6_TROPHY.forEach(function (t) { if (groups.indexOf(t.g) < 0) groups.push(t.g); });
    var body = groups.map(function (g) {
      var list = CK6_TROPHY.filter(function (t) { return t.g === g; }).map(function (t) {
        var v = 0;
        try { v = hqNum(t.get()); } catch (e) { v = 0; }
        var on = v >= t.need;
        var pct = Math.max(0, Math.min(100, t.need > 0 ? (v / t.need) * 100 : 0));
        return '<div class="ck6-tr' + (on ? ' on' : '') + '">'
          + '<span class="ck6-tr-em">' + t.em + '</span>'
          + '<span class="ck6-tr-who"><b>' + esc(t.nm) + '</b><i>' + esc(t.note || '') + '</i>'
          + '<span class="ck6-tr-bar"><i style="width:' + (on ? 100 : pct).toFixed(0) + '%"></i></span>'
          + '<em>' + (on ? '🏅 ' + esc(String(P.hall[t.k] || '달성')) + ' 달성'
            : '진행 ' + (t.need > 1 ? (Math.round(v * 100) / 100) + ' / ' + t.need : Math.round(pct) + '%')) + '</em>'
          + '</span></div>';
      }).join('');
      return '<div class="ck6-hall-g"><div class="ck6-hall-h">' + esc(g) + '</div><div class="ck6-hall-grid">' + list + '</div></div>';
    }).join('');
    var subs = ck6Subs();
    host.innerHTML = '<div class="ck6-hall-top">'
      + '<div class="ck6-hall-k"><span>🏆 명예의 전당</span><b>' + got + ' / ' + total + ' 트로피</b>'
      + '<em>자산 · 레벨 · 수익 · 차량 · M&A · 스페셜 영입</em></div>'
      + '<div class="ck6-hall-sum"><span>🏆 우승 <b>' + champCount() + '회</b></span>'
      + '<span>🌐 그룹 총자산 <b>' + hqGold(ck6GroupNet()) + '</b></span>'
      + '<span>👑 계열사 <b>' + subs.length + '개</b></span>'
      + '<span>✨ 매력 <b>' + charisma() + ' · ' + charismaTier() + '</b></span></div></div>'
      + (subs.length ? '<div class="ck6-hall-subs">🌐 계열사 ' + subs.map(function (s) {
        var b = ck6AssetBreakdown(s.name);
        return '<span class="ck6-sub">🤝 ' + esc(s.e.nm || s.name) + ' · ' + hqNum(s.e.pct) + '%'
          + (b.meet ? ' · 🏢 회의실 ' + esc(b.meetK || '—') + ' ' + hqGold(b.meet) : '')
          + (b.car ? ' · 🏎️ ' + hqGold(b.car) : '') + '</span>';
      }).join(' ') + '</div>' : '')
      + champBlock()
      + body
      + '<p class="ck6-hall-note">트로피는 조건을 넘긴 날 자동으로 진열됩니다 · 계열사는 🏢 회사방문에서 지분 51%를 넘기면 늘어납니다 · 🏆 시즌 챔피언은 대회 초기화 때 1위에게 영구 수여됩니다.</p>';
  }

  /* ══ 부팅 — 오늘 날짜 · 배당 정산 · 거래일지 복원 · 트로피 ════════════════ */
  function ck6TradeToday() {
    var today = ck4Today();
    if (SHOP.crewDay !== today) return;
    try {
      crewPeople().forEach(function (p) {
        var d = personDayNet(p);
        var v = Math.round((d - personSal(p) * crewPayMul(d, crewDefense()) - crewFeeOf(p, d)) * 100) / 100;
        ck6TradeTick(p, v, today);
      });
    } catch (e) {}
  }
  /* 🏎️ 차량 일일 유지비 + 돌발 수리비 — 가입 보험의 보장률만큼 회사가 대신 낸다(하루 1회) */
  function ck6MaintSettle() {
    var today = ck4Today();
    if (SHOP.maintDay === today) return 0;
    var o = null;
    try { o = motorsState(); } catch (e) { return 0; }
    if (!o || !o.cars || !o.cars.length) { SHOP.maintDay = today; shopSave(); return 0; }
    SHOP.maintDay = today;
    var total = 0, acc = [];
    o.cars.forEach(function (c, i) {
      var price = hqNum(c.price);
      var base = Math.round(price * 0.0001 * 100) / 100;          /* 일일 유지비 0.01% */
      if (garageHas('climate')) base = Math.round(base * 0.7 * 100) / 100;   /* 🛡️ 항온·항습 — 유지비 30% 절감 */
      total += base;
      var h = ck6Hash(String(c.plate || ('car' + i)) + '|' + today) % 100;
      if (h < 8) {                                                /* 하루 8% 확률 돌발 수리 */
        var cost = Math.round(price * 0.008 * 100) / 100;         /* 차량가 0.8% */
        var cov = carInsOf(c.ins || 'liab').repair;
        var mine = Math.round(cost * (1 - cov) * 100) / 100;
        total += mine;
        acc.push({ nm: (carInfo(c.id) || {}).nm || c.id, cost: cost, mine: mine, cov: cov });
      }
    });
    total = Math.round(total * 100) / 100;
    SHOP.maint = { day: today, total: total, acc: acc };
    if (total > 0) SHOP.spent = ck4Round(hqNum(SHOP.spent) + total);
    shopSave();
    return total;
  }
  /* ══ 💰 2026-11-29 6차 — 전체 경제 밸런스 조정 ══════════════════════════
     성장 곡선(사원 10,000 G → 창업·일반 팀원 → 월가·스페셜·모터스·M&A)을 기준으로
     '회수 기간'이 지나치게 긴 항목만 아래 배율로 다듬는다. (데이터 원본은 그대로 두고
     화면에 로드될 때 한 번만 보정 → 모든 카드·견적·구매가 같은 가격을 쓴다)
       · ⭐ 고레벨 즉시전력 12종 : 정가의 1.9/3.2/5.0배 → ×0.65 (1.24/2.08/3.25배)
       · 👑 대표 전용 아이템 8종  : ×0.65 — 42~88k 는 후반에도 회수가 불가능했다
       · 💼 일반 비서 16명       : ×0.78 — 270~320일 회수 → 210~250일
     · 스페셜(SS) 비서·고문은 '레전드' 최종 목표라 가격을 유지한다. */
  function ck6Balance() {
    var S = window.__ck6bal;
    if (S) return;
    window.__ck6bal = 1;
    /* 8차 — 6차의 로드시 보정(고레벨 ×0.65 · 대표 ×0.65 · 일반 비서 ×0.78)은 폐지.
       이제 가격은 데이터(OFFICES·CARS·CREW·SEC·ADV·아이템)에 최종값으로 들어 있어
       화면·견적·구매가 모두 같은 값을 쓴다(이중 인하 방지). */
  }
  function ck6Boot() {
    try { ck6Balance(); } catch (e) {}
    try { champSyncFromServer(); } catch (e) {}
    try { ck6PaintToday(); } catch (e) {}
    try { ck6MaintSettle(); } catch (e) {}
    try { ck6EquitySettle(); } catch (e) {}
    try { ck6TradeBackfill(); } catch (e) {}
    try { ck6TradePatchSettle(); } catch (e) {}
    try { ck6TradeToday(); } catch (e) {}
    try { ck6HallTick(); } catch (e) {}
    try { ck6ChaMax(); } catch (e) {}
    try { paintShop(); } catch (e) {}      /* 보정된 가격으로 한 번 다시 그린다 */
  }
  /* crewSettle 을 감싸서 — 정산이 실제로 돈 날에만 거래일지를 남긴다 */
  function ck6TradePatchSettle() {
    if (window.__ck6s) return;
    window.__ck6s = 1;
    var orig = crewSettle;
    crewSettle = function () {
      var before = SHOP.crewDay;
      var gain = orig.apply(this, arguments);
      var today = ck4Today();
      if (SHOP.crewDay === today && before !== today) {
        try {
          crewPeople().forEach(function (p) {
            var v = Math.round((personDayNet(p) - personSal(p) * crewPayMul(personDayNet(p), crewDefense())
              - crewFeeOf(p, personDayNet(p))) * 100) / 100;
            ck6TradeTick(p, v, today);
          });
        } catch (e) {}
      }
      return gain;
    };
  }

  /* ══ 클릭 위임 — 지분 매수 · 회사 방문 · 명예의 전당 ═════════════════════ */
  

  /* ══ 🗣️ 9차 — 접속자 호칭 동적화 ═══════════════════════════════════════
     이 게임은 여러 사람이 같이 쓰는 멀티플레이 화면이다. '회장님'은 박지훈 회장 한 명의 호칭이므로,
     접속자에 따라  {회장} → '회장님' · 창업 대표 → '{이름} 대표님' · 미창업 사원 → '{이름} 님' 으로 부른다.
     · 화면에 이미 박힌 고정 문구(은행 PB 인사·비서실·전략실·모터스·입력창 placeholder)를
       한 번 훑어(sweep) 접속자 호칭으로 바꾸고, 새로 그려지는 화면도 MutationObserver 로 계속 맞춘다. */
  function hqChairName() { return '박지훈'; }
  function hqIsChair() {
    var nm = String(lbName() || '');
    if (nm.indexOf(hqChairName()) >= 0) return true;
    try { if (/회장/.test(String(tierFixed(nm) || ''))) return true; } catch (e) {}
    return false;
  }
  function hqHonor() {
    var nm = String(lbName() || '').trim();
    if (hqIsChair()) return '회장님';
    if (SHOP && SHOP.company) return (nm ? nm + ' ' : '') + '대표님';
    return nm ? nm + ' 님' : '고객님';
  }
  function hqHonorSweep(root) {
    try {
      if (!hqIsChair()) {
        var h = hqHonor(), nm = String(lbName() || '').trim();
        var walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT, null);
        var nodes = [], t;
        while ((t = walker.nextNode())) {
          if (!t.nodeValue || t.nodeValue.indexOf('회장님') < 0) continue;
          var par = t.parentNode && t.parentNode.nodeName;
          if (par === 'SCRIPT' || par === 'STYLE') continue;
          nodes.push(t);
        }
        nodes.forEach(function (n) {
          var v = n.nodeValue;
          /* '박지훈 회장님' 처럼 이미 이름이 붙은 문구는 그대로 둔다(그 사람을 가리키는 말) */
          v = v.replace(/(박지훈\s*)회장님/g, '$1회장님');
          v = v.replace(/(?<!박지훈\s)회장님/g, h);
          if (n.nodeValue !== v) n.nodeValue = v;
        });
      }
      Array.prototype.forEach.call((root || document).querySelectorAll ? (root || document).querySelectorAll('input[placeholder],textarea[placeholder]') : [], function (el) {
        var p = el.getAttribute('placeholder') || '';
        if (p.indexOf('회장님') < 0) return;
        if (hqIsChair()) return;
        /* 👑 2026-12-01 회장님 지시(#32674) — PIN 인증된 회장 기기(adm-known)의 입력창 문구는
           관리자 모드 ON/OFF·이름 저장값과 무관하게 '회장님' 그대로 둔다. */
        try { if (typeof admKnownDevice === 'function' && admKnownDevice()) return; } catch (e0) {}
        el.setAttribute('placeholder', p.replace(/회장님/g, hqHonor()));
      });
    } catch (e) {}
  }
  



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  CK5_ITEM_GRP = { mall: '🛍️ 비서 전용 몰', ceo: '👑 대표 전용 아이템', guest: '🧳 게스트용 아이템' };
  CK5_SLOT_KR = { fit: '의상', watch: '시계', bag: '가방', acc: '소품', room: '집무실' };
  ck5ZoomKey = '';
document.addEventListener('keydown', function (e) {
    if (!ck5ZoomKey) return;
    if (e.key === 'Escape') { e.preventDefault(); ck5ItemClose(); return; }
    var tg = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && tg && tg.getAttribute && tg.getAttribute('data-ck5item')) {
      e.preventDefault();
      var p = String(tg.getAttribute('data-ck5item')).split(':');
      ck5ItemZoom(p[0], p[1]);
    }
  });
document.addEventListener('click', function (e) {
    var t = e.target;
    if (e.target.id === 'itemZoom') { ck5ItemClose(); return; }
    if (t.closest('#izX') || t.closest('[data-iz-close]')) { e.preventDefault(); ck5ItemClose(); return; }
    var iz = t.closest('[data-ck5item]');
    if (iz) {
      e.preventDefault();
      var pz0 = String(iz.getAttribute('data-ck5item')).split(':');
      ck5ItemZoom(pz0[0], pz0[1], !!iz.closest('[data-ck5-shop]'));
      return;
    }
    var zm = t.closest('[data-ck5zoom]');
    if (zm) {
      e.preventDefault();
      var pz = String(zm.getAttribute('data-ck5zoom')).split(':');
      ck5Zoom(pz[0], pz[1]);
      return;
    }
    var sel = t.closest('[data-motor-sel]');
    if (sel) { e.preventDefault(); motorsState().cfg.car = sel.getAttribute('data-motor-sel'); shopSave(); paintMotors(); return; }
    var col = t.closest('[data-motor-color]');
    if (col) { e.preventDefault(); motorsState().cfg.color = col.getAttribute('data-motor-color'); shopSave(); paintMotors(); return; }
    var tr = t.closest('[data-motor-trim]');
    if (tr) { e.preventDefault(); motorsState().cfg.trim = tr.getAttribute('data-motor-trim'); shopSave(); paintMotors(); return; }
    var pk = t.closest('[data-motor-pkg]');
    if (pk) { e.preventDefault(); var o1 = motorsState(); o1.cfg.pkg = o1.cfg.pkg ? 0 : 1; shopSave(); paintMotors(); return; }
    var ins = t.closest('[data-motor-ins]');
    if (ins) { e.preventDefault(); motorsState().cfg.ins = ins.getAttribute('data-motor-ins'); shopSave(); paintMotors(); return; }
    var pay = t.closest('[data-motor-pay]');
    if (pay) { e.preventDefault(); motorsState().cfg.pay = pay.getAttribute('data-motor-pay'); shopSave(); paintMotors(); return; }
    var mon = t.closest('[data-motor-months]');
    if (mon) { e.preventDefault(); motorsState().cfg.months = hqNum(mon.getAttribute('data-motor-months')) || 36; shopSave(); paintMotors(); return; }
    if (t.closest('[data-motor-buy]')) { e.preventDefault(); motorBuy(false); return; }
    if (t.closest('[data-motor-resume]')) { e.preventDefault(); motorResumeShow = !motorResumeShow; paintMotors(); return; }
    if (t.closest('[data-motor-focus]')) {
      e.preventDefault();
      var qi = document.getElementById('motorQIn');
      if (qi) { try { qi.focus(); qi.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) {} }
      return;
    }
    var ask = t.closest('[data-motor-ask]');
    if (ask) { e.preventDefault(); motorAskAI(ask.getAttribute('data-motor-ask')); return; }
    if (t.closest('[data-motor-send]')) { e.preventDefault(); motorAskSend(); return; }
    var gv = t.closest('[data-garage-visit]');
    if (gv) { e.preventDefault(); garageView = gv.getAttribute('data-garage-visit'); paintGarage(garageView); openRoom('garage'); return; }
    if (t.closest('[data-garage-mine]')) { e.preventDefault(); garageView = ''; paintGarage(''); return; }
    var gupg = t.closest('[data-garage-upg]');
    if (gupg) { e.preventDefault(); garageUpgBuy(gupg.getAttribute('data-garage-upg'), false); return; }
    var gmode = t.closest('[data-garage-mode]');
    if (gmode) { e.preventDefault(); garageMode = gmode.getAttribute('data-garage-mode') === 'show' ? 'show' : 'grid'; garageIdx = 0; paintGarage(); return; }
    if (t.closest('[data-garage-prev]')) { e.preventDefault(); garageIdx -= 1; paintGarage(); return; }
    if (t.closest('[data-garage-next]')) { e.preventDefault(); garageIdx += 1; paintGarage(); return; }
    var gpick = t.closest('[data-garage-pick]');
    if (gpick) { e.preventDefault(); garageIdx = hqNum(gpick.getAttribute('data-garage-pick')); paintGarage(); return; }
    var msell = t.closest('[data-motor-sell]');
    if (msell) { e.preventDefault(); motorSellAt(hqNum(msell.getAttribute('data-motor-sell')), false); return; }
    var cbuy = t.closest('[data-ck5buy]');
    if (cbuy) {
      e.preventDefault();
      var p1 = String(cbuy.getAttribute('data-ck5buy')).split(':');
      ck5Buy(p1[0], p1[1], false);
      return;
    }
    var cwear = t.closest('[data-ck5wear]');
    if (cwear) {
      e.preventDefault();
      var p2 = String(cwear.getAttribute('data-ck5wear')).split(':');
      ck5Wear(p2[0], p2[1]);
      return;
    }
    var ctry = t.closest('[data-ck5try]');
    if (ctry) {
      e.preventDefault();
      var p3 = String(ctry.getAttribute('data-ck5try')).split(':');
      ck5TryItem(p3[0], p3[1]);
      fitOpen('mall', p3[1]);
      return;
    }
    if (t.closest('[data-fit-open]')) {
      e.preventDefault();
      var fo = String(t.getAttribute('data-fit-open') || 'mall').split(':');
      fitOpen(fo[0], fo[1]);
      return;
    }
    if (t.closest('[data-fit-nav]')) { e.preventDefault(); fitNav(Number(t.getAttribute('data-fit-nav')) || 1); return; }
    if (t.closest('[data-fit-apply]')) { e.preventDefault(); fitApply(); return; }
    if (t.closest('#fitX')) { e.preventDefault(); fitClose(); return; }
  });
document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var id = (e.target && e.target.id) || '';
    if (id === 'motorQIn') { e.preventDefault(); motorAskSend(); }
  });
  CK6_BG = { w: 1600, h: 900, cx: 648, base: 682, cw: 716 };
  ck6RzT = 0;
window.addEventListener('resize', function () {
    clearTimeout(ck6RzT);
    ck6RzT = setTimeout(function () { try { ck6PlaceCars(); } catch (e) {} }, 120);
  });
  CK6_CAR_CHA = { 'car-1': 2, 'car-2': 3, 'car-3': 5, 'car-4': 6, 'car-5': 8, 'car-6': 10, 'car-7': 11, 'car-8': 14 };
  CK6_YIELD = 0.0018;
  CK6_TROPHY = [
    { k: 'net3', g: '자산', em: '💰', nm: '총순자산 30,000 G', note: '현금+예금−대출+주식+자산', need: 30000, get: function () { return hqTotalNet(); } },
    { k: 'net6', g: '자산', em: '💎', nm: '총순자산 60,000 G', note: '한 단계 위 자산가', need: 60000, get: function () { return hqTotalNet(); } },
    { k: 'net12', g: '자산', em: '👑', nm: '총순자산 120,000 G', note: '초코퀀트 톱 자산', need: 120000, get: function () { return hqTotalNet(); } },
    { k: 'dep3', g: '자산', em: '🏦', nm: '예금 30,000 G', note: '은행에 맡긴 현금', need: 30000, get: function () { return bankDep(); } },
    { k: 'lv3', g: '레벨', em: '⭐', nm: '내 캐릭터 Lv.3', note: '누적수익 XP', need: 3, get: function () { return myLvInfo().lv; } },
    { k: 'lv5', g: '레벨', em: '🌟', nm: '내 캐릭터 Lv.5', note: '누적수익 XP', need: 5, get: function () { return myLvInfo().lv; } },
    { k: 'lv10', g: '레벨', em: '👑', nm: '내 캐릭터 Lv.10 MAX', note: '최고 레벨 · 월가 레전드', need: 10, get: function () { return myLvInfo().lv; } },
    { k: 'tlv7', g: '레벨', em: '🎖️', nm: '팀원 Lv.7 달성', note: '부서장급 성장', need: 7, get: function () { var m = 1; crewPeople().forEach(function (p) { if (personLv(p) > m) m = personLv(p); }); return m; } },
    { k: 'tlv10', g: '레벨', em: '🏅', nm: '팀원 Lv.10 MAX', note: '부사장급 성장', need: 10, get: function () { var m = 1; crewPeople().forEach(function (p) { if (personLv(p) > m) m = personLv(p); }); return m; } },
    { k: 'pnl1', g: '수익', em: '📈', nm: '총수익 1,000 G', note: '실현 손익', need: 1000, get: function () { return shopPnl(); } },
    { k: 'pnl5', g: '수익', em: '📊', nm: '총수익 5,000 G', note: '실현 손익', need: 5000, get: function () { return shopPnl(); } },
    { k: 'pnl20', g: '수익', em: '🚀', nm: '총수익 20,000 G', note: '실현 손익', need: 20000, get: function () { return shopPnl(); } },
    { k: 'car1', g: '차량', em: '🏎️', nm: '첫 차량', note: '모터스에서 인도', need: 1, get: function () { var n = 0; try { n = (motorsState().cars || []).length; } catch (e) {} return n; } },
    { k: 'car5', g: '차량', em: '🏁', nm: '슈퍼카 보유', note: '미드십·하이퍼·럭셔리', need: 1, get: function () { return ck6HasCar(['car-5', 'car-6', 'car-7']); } },
    { k: 'car8', g: '차량', em: '🏆', nm: '한정판 하이퍼 로드스터', note: '최고가 차량', need: 1, get: function () { return ck6HasCar(['car-8']); } },
    { k: 'ma1', g: 'M&A', em: '🤝', nm: '첫 M&A · 자회사 편입', note: '타사 지분 51%', need: 1, get: function () { return ck6Subs().length; } },
    { k: 'ma3', g: 'M&A', em: '🌐', nm: '계열사 3개', note: '초코퀀트 그룹', need: 3, get: function () { return ck6Subs().length; } },
    { k: 'eq5', g: 'M&A', em: '📈', nm: '지분 투자 5곳', note: '5% 이상 지분 보유', need: 5, get: function () { return Object.keys(ck6EqMap()).filter(function (n) { return ck6EqPct(n) >= 5; }).length; } },
    { k: 'spadv', g: '스페셜', em: '🎯', nm: 'SS급 고문 영입', note: 'SS 등급 고문', need: 1, get: function () { var n = 0; advHired().forEach(function (a) { if (a.grade === 'SS') n++; }); return n; } },
    { k: 'spsec', g: '스페셜', em: '💼', nm: '스페셜 비서 영입', note: 'SS 등급 비서', need: 1, get: function () { var s = mySec(); return (s && s.grade === 'SS') ? 1 : 0; } },
    { k: 'cha5', g: '스페셜', em: '✨', nm: '매력 50', note: '차량·아이템·선물', need: 50, get: function () { return ck6ChaMax(); } },
    { k: 'cha8', g: '스페셜', em: '💫', nm: '매력 80', note: '초코퀀트의 얼굴', need: 80, get: function () { return ck6ChaMax(); } },
    { k: 'office', g: '자산', em: '🏛️', nm: '스위스 살롱 사무실', note: '최고 등급 사무실', need: 1, get: function () { return String(SHOP.office || '') === 'salon' ? 1 : 0; } },
    { k: 'crew10', g: '자산', em: '👥', nm: 'AI 팀원 10명', note: '조직 확장', need: 10, get: function () { return crewPeople().length; } },
    { k: 'rank1', g: '수익', em: '🥇', nm: '실시간 순위 1위', note: '총순자산 1위', need: 1, get: function () { var r = lbCompetitionRows()[0]; return (r && String(r.name) === lbName()) ? 1 : 0; } }
  ];
document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var eq = t.closest('[data-eq-buy]');
    if (eq) {
      e.preventDefault();
      if (eq.getAttribute('aria-disabled') === 'true') return;
      var p = String(eq.getAttribute('data-eq-buy')).split(':');
      ck6Buy(p[0], hqNum(p[1]), false);
      return;
    }
    var go = t.closest('[data-vst-go]');
    if (go) { e.preventDefault(); openVisit(go.getAttribute('data-vst-go')); return; }
    if (t.closest('[data-hall-open]')) { e.preventDefault(); openRoom('hall'); return; }
  });
try {
    hqHonorSweep(document.body);
    var _hqHonorT = 0;
    new MutationObserver(function () {
      if (_hqHonorT) return;
      _hqHonorT = setTimeout(function () { _hqHonorT = 0; hqHonorSweep(document.body); }, 180);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  } catch (e) {}
});
