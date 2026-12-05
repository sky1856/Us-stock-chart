/* Private room composer. Casual rows stay in memory; only explicit local notes are persisted. */
var HQ_PRIVATE_SPACE = '', HQ_PRIVATE_DRAFT = Object.create(null), HQ_PRIVATE_STORE = Object.create(null), HQ_PRIVATE_PENDING = Object.create(null), HQ_PRIVATE_LAST = Object.create(null);
var HQ_PRIVATE_SCROLL = Object.create(null), HQ_PRIVATE_DRAW_KEY = '';
var HQ_PRIVATE_ROW_ORDER = new WeakMap(), HQ_PRIVATE_SEQUENCE = 0;
function hqPrivateRowOrder(row) {
  if (!HQ_PRIVATE_ROW_ORDER.has(row)) HQ_PRIVATE_ROW_ORDER.set(row, ++HQ_PRIVATE_SEQUENCE);
  return HQ_PRIVATE_ROW_ORDER.get(row);
}
function hqPrivateScrollState(key) {
  return HQ_PRIVATE_SCROLL[key] || (HQ_PRIVATE_SCROLL[key] = { follow:true, top:0, height:-1, extent:-1 });
}
function hqPrivatePosition(log, state, top) {
  if (!log.clientHeight) return;
  log.scrollTop = top;
  state.top = log.scrollTop; state.height = log.clientHeight; state.extent = log.scrollHeight;
}
function hqPrivateLayoutScroll(log) {
  if (!HQ_PRIVATE_DRAW_KEY || !log.clientHeight) return;
  var state = hqPrivateScrollState(HQ_PRIVATE_DRAW_KEY);
  hqPrivatePosition(log,state,state.follow ? log.scrollHeight : state.top);
}
function hqPrivateScope() {
  var cl = document.body.classList;
  return cl.contains('meet-alt') ? 'meeting' : cl.contains('office-alt') ? 'office' : '';
}
var HQ_OFFICE_VISITOR = null, HQ_OFFICE_PICKING = false;
function hqOfficeRoster() {
  if (typeof hqSecRoster === 'function') return hqSecRoster();
  var active = typeof mySec === 'function' ? mySec() : null;
  return active ? [active] : [];
}
function hqOfficeBase() {
  try { return walletKeyOf(curSlot()); } catch (e) { return 'main'; }
}
function hqOfficeVisitor() {
  if (hqPrivateScope() !== 'office' || !HQ_OFFICE_VISITOR || HQ_OFFICE_VISITOR.base !== hqOfficeBase()) return null;
  var sec = typeof mySec === 'function' ? mySec() : null;
  return sec && sec.id === HQ_OFFICE_VISITOR.id ? sec : null;
}
function hqOfficePaint() {
  var btn = document.getElementById('hqOfficeSecretaryToggle');
  var slot = document.getElementById('hqOfficeSecretary');
  if (!btn || !slot) return;
  var roster = hqPrivateScope() === 'office' ? hqOfficeRoster() : [];
  var ready = roster.length > 0;
  var sec = ready ? hqOfficeVisitor() : null;
  var picker = document.getElementById('hqOfficeSecretaryChoice');
  var choosing = !!(ready && !sec && HQ_OFFICE_PICKING && roster.length > 1);
  btn.setAttribute('aria-expanded',choosing ? 'true' : 'false');
  if (picker) {
    picker.hidden = !choosing;
    picker.textContent = '';
    if (choosing) roster.forEach(function (member) {
      var opt = document.createElement('button');
      opt.type = 'button'; opt.textContent = member.nm + ' 비서';
      opt.setAttribute('data-office-secretary',member.id); picker.appendChild(opt);
    });
  }
  var img = slot.querySelector('img'), label = slot.querySelector('b');
  btn.hidden = !ready;
  btn.textContent = sec ? '비서 보내기' : '비서 호출';
  btn.setAttribute('aria-pressed',sec ? 'true' : 'false');
  slot.hidden = !sec;
  if (!sec) { if (img) img.removeAttribute('src'); return; }
  var pic = '';
  try { pic = secEquippedFitSrc(sec,'full-transparent') || secFull(sec.id); }
  catch (e) { try { pic = secFull(sec.id); } catch (e2) {} }
  if (img && pic && img.getAttribute('src') !== pic) {
    var original = ''; try { original = secFull(sec.id); } catch (e) {}
    img.onerror = function () {
      img.onerror = null;
      if (original && img.getAttribute('src') !== original) img.src = original;
    };
    img.src = pic;
  } else if (img && !pic) img.removeAttribute('src');
  if (img) img.alt = sec.nm + ' 비서';
  if (label) label.textContent = sec.nm + ' 비서';
}
function hqOfficeCall(id) {
  if (hqPrivateScope() !== 'office' || !hqOfficeRoster().some(function (s) { return s.id === id; })) return;
  var sec = typeof mySec === 'function' ? mySec() : null;
  if (sec && sec.id !== id && typeof hqSecSelect === 'function') {
    hqSecSelect(id);
    sec = mySec();
  }
  if (!sec || sec.id !== id) return;
  HQ_OFFICE_VISITOR = {base:hqOfficeBase(), id:sec.id};
  HQ_OFFICE_PICKING = false;
  hqPrivateSync();
}
function hqOfficeToggleSecretary() {
  if (hqPrivateScope() !== 'office') return;
  if (hqOfficeVisitor()) { HQ_OFFICE_VISITOR = null; HQ_OFFICE_PICKING = false; hqPrivateSync(); return; }
  var roster = hqOfficeRoster();
  if (roster.length === 1) { hqOfficeCall(roster[0].id); return; }
  if (roster.length > 1) { HQ_OFFICE_PICKING = !HQ_OFFICE_PICKING; hqOfficePaint(); }
}
function hqPrivateKey(scope) {
  var base = hqOfficeBase();
  var room = null;
  if (scope === 'meeting') { try { room = meetRoom(); } catch (e) {} }
  var visitor = scope === 'office' ? hqOfficeVisitor() : null;
  return 'ckq.private-chat.v1:' + base + ':' + scope + (room ? ':' + room.k : visitor ? ':secretary:' + visitor.id : '');
}
var HQ_PRIVATE_MEMOS = Object.create(null);
function hqPrivateReadLocal(key) {
  try {
    var rows = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(rows) ? rows.slice(-50) : [];
  } catch (e) { return []; }
}
function hqPrivateRows(scope, key) {
  var k = key || hqPrivateKey(scope);
  if (!HQ_PRIVATE_STORE[k]) {
    // Keep previously stored notes visible without migrating or rewriting old conversations.
    var legacyNotes = hqPrivateReadLocal(k).filter(function(row) {
      return row && row.kind === 'me' && typeof row.text === 'string' &&
        (k.endsWith(':office') || /^(?:메모\s*[:：]|\/메모(?:\s|$))/.test(row.text));
    });
    HQ_PRIVATE_MEMOS[k] = hqPrivateReadLocal(k + ':memos').filter(function(row) {
      return row && row.kind === 'me' && typeof row.text === 'string';
    });
    HQ_PRIVATE_STORE[k] = legacyNotes.concat(HQ_PRIVATE_MEMOS[k]).slice(-50);
  }
  return HQ_PRIVATE_STORE[k];
}
function hqPrivateAdd(key, text, who, kind, saveMemo) {
  var rows = hqPrivateRows('', key);
  var row = {who:who || '나',text:text.slice(0, 800),kind:kind || 'me'};
  hqPrivateRowOrder(row);
  rows.push(row);
  while (rows.length > 50) rows.shift();
  if (saveMemo) {
    var memos = HQ_PRIVATE_MEMOS[key];
    memos.push(row);
    while (memos.length > 50) memos.shift();
    try { localStorage.setItem(key + ':memos', JSON.stringify(memos)); } catch (e) {}
  }
}
function hqPrivateDraw(followNew) {
  var scope = hqPrivateScope(), panel = document.getElementById('hqPrivateThread'), log = document.getElementById('hqPrivateRows');
  if (!panel || !log) return;
  panel.hidden = !scope;
  if (!scope) { HQ_PRIVATE_DRAW_KEY = ''; log.textContent = ''; return; }
  var key = hqPrivateKey(scope), sameRoom = HQ_PRIVATE_DRAW_KEY === key;
  var state = hqPrivateScrollState(key), anchor = null;
  if (followNew === true) state.follow = true;
  if (sameRoom && !state.follow && log.clientHeight) {
    var top = log.getBoundingClientRect().top, old = log.querySelectorAll('[data-private-row]');
    for (var i=0;i<old.length;i++) {
      var pos = old[i].getBoundingClientRect();
      if (pos.bottom > top) { anchor={id:old[i].getAttribute('data-private-row'),offset:pos.top-top}; break; }
    }
  }
  HQ_PRIVATE_DRAW_KEY = key;
  var title = document.getElementById('hqPrivateTitle');
  var visitor = scope === 'office' ? hqOfficeVisitor() : null;
  if (title) title.textContent = scope === 'office' ? (visitor ? visitor.nm + ' 비서 · 일상 대화' : '대표 메모 · 내 기기에 저장') : '내 회의실 · 비공개';
  var rows = hqPrivateRows(scope,key).slice(-15).filter(function(r){return r && typeof r==='object';});
  if (scope === 'meeting' && typeof meetState === 'function') {
    try { rows = (meetState().log || []).filter(function (row) { return row && typeof row==='object' && row.kind !== 'sys'; }).slice(-16).concat(rows); } catch (e) {}
  }
  rows.forEach(hqPrivateRowOrder);
  rows.sort(function(a,b) { return hqPrivateRowOrder(a)-hqPrivateRowOrder(b); });
  log.innerHTML = rows.map(function (r) {
    return '<div data-private-row="' + hqPrivateRowOrder(r) + '" class="hq-private-row'+ (r.kind === 'me' ? ' own' : '') +'"><b>' + esc(r.who || '') + '</b><span>' + esc(r.text || '') + '</span></div>';
  }).join('') || '<p>' + (scope === 'office' ? (visitor ? '비서와 일상 대화를 나눠 보세요. 대화는 Gemini로 연결돼요.' : '혼자 있을 때 쓴 메모는 내 기기에만 남아요. 비서와 이야기하려면 비서 호출을 누르세요.') : '참석한 비서·고문과 일상 대화를 할 수 있어요. 일상 대화는 화면에만 보여요. ‘메모:’로 시작한 글만 내 기기에 저장됩니다.') + '</p>';
  var pending = HQ_PRIVATE_PENDING[key];
  if (pending) log.insertAdjacentHTML('beforeend','<p role="status">' + esc(pending) + ' 답변 중…</p>');
  var saved = state.top;
  if (anchor) {
    var next = log.querySelector('[data-private-row="' + anchor.id + '"]');
    if (next) saved = log.scrollTop + next.getBoundingClientRect().top - log.getBoundingClientRect().top - anchor.offset;
  }
  hqPrivatePosition(log,state,state.follow ? log.scrollHeight : saved);
}
function hqPrivatePlaceholder() {
  var scope = hqPrivateScope(), box = document.getElementById('input');
  if (!scope || !box) return false;
  var notes = scope === 'office' && !hqOfficeVisitor();
  var label = notes ? '대표 메모 남기기 (기기에만 저장)' : '일상 대화 (저장 안 됨) · 메모: 기기에 저장';
  box.title = notes ? '이 메모는 내 기기에만 저장돼요.' : '일상 대화는 저장하지 않아요. Gemini가 답할 때는 방금 쓴 말만 전달됩니다. 메모:로 시작한 글은 내 기기에만 남아요.';
  if (box.placeholder !== label) box.placeholder = label;
  return true;
}
function hqPrivateSync() {
  var scope = hqPrivateScope(), box = document.getElementById('input');
  if (scope !== 'office') { HQ_OFFICE_VISITOR = null; HQ_OFFICE_PICKING = false; }
  var key = scope ? hqPrivateKey(scope) : 'hq';
  if (!box) return;
  var changed = key !== HQ_PRIVATE_SPACE;
  if (changed) {
    if (HQ_PRIVATE_SPACE) HQ_PRIVATE_DRAFT[HQ_PRIVATE_SPACE] = box.value;
    box.value = HQ_PRIVATE_DRAFT[key] || '';
    box.style.height = '';
    HQ_PRIVATE_SPACE = key;
    if (scope) {
      try { if (document.body.classList.contains('screen-open')) closeScreen(); } catch (e) {}
      try { dockChatToScreen(false); } catch (e) {}
    } else { try { paintComposerHint(); } catch (e) {} }
  }
  if (scope) document.body.setAttribute('data-ckq-private-chat',scope);
  else { document.body.removeAttribute('data-ckq-private-chat'); box.removeAttribute('title'); }
  if (changed) hqPrivateDraw();
  hqPrivatePlaceholder();
  hqOfficePaint();
}
function hqPrivateStaff(scope) {
  if (scope === 'meeting') {
    if (typeof meetInvited !== 'function') return [];
    return meetInvited().filter(function (m) { return m.kind === 'sec' || m.kind === 'adv'; });
  }
  var sec = hqOfficeVisitor();
  return sec ? [{id:sec.id,nm:sec.nm,kind:'sec'}] : [];
}
function hqPrivatePick(text, staff, previous) {
  var t = text.replace(/[\s@,.!?，。！？]/g,'');
  var hit = staff.find(function (p) {
    var name = String(p.nm || '').replace(/\s/g,'');
    return name && (t.indexOf(name) >= 0 || (name.length >= 3 && t.indexOf(name.slice(1) + '님') >= 0));
  });
  if (hit) return hit;
  if (/비서님|비서야|^비서/.test(t)) return staff.find(function (p) { return p.kind === 'sec'; }) || null;
  if (/고문님|고문아|^고문/.test(t)) return staff.find(function (p) { return p.kind === 'adv'; }) || null;
  return (previous && staff.find(function (p) { return p.id === previous; })) || staff.find(function (p) { return p.kind === 'sec'; }) || staff[0] || null;
}
function hqPrivateCasualReply(staff, text) {
  var clean = text.replace(/[\s,.!?，。！？@]/g,'').replace(/비서님|고문님|비서야|고문아/g,'');
  var name = String(staff.nm || '').replace(/\s/g,'');
  if (name) clean = clean.split(name + '님').join('').split(name).join('');
  if (!clean || /^(안녕|안녕하세요|반갑습니다|반가워요|좋은아침|좋은아침이에요|저왔어요)$/.test(clean)) {
    return Promise.resolve('안녕하세요! 오늘도 반갑습니다.');
  }
  if (/^(고마워요|고마워|감사합니다|수고했어요|수고했어)$/.test(clean)) return Promise.resolve('감사합니다. 편하게 말씀해 주세요.');
  if (/브리핑|자산\s*현황|업무\s*지시|일정\s*(등록|잡아)|리스크\s*점검|투자\s*전략|종목\s*추천|주문\s*넣|결론\s*카드/.test(text)) {
    return Promise.resolve(staff.kind === 'sec' ? '업무 이야기는 비서실에서 자세히 도와드릴게요.' : '전략이나 투자 분석은 전략실에서 자세히 이야기해요.');
  }
  if (typeof hqBadWordCheck === 'function' && hqBadWordCheck(text).blocked) {
    return Promise.resolve('서로 존중하는 말로 다시 이야기해 주세요.');
  }
  if (typeof fetch !== 'function' || typeof hqAIUrl !== 'function' || typeof SB_KEY === 'undefined' || !SB_KEY) return Promise.resolve(null);
  return new Promise(function (resolve) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); resolve(null); }, 12000);
    function finish(r) { clearTimeout(timer); resolve(r); }
    // Use casual staff, not the advisor research route. It must not forward this text to web search.
    var context = (staff.kind === 'sec' ? '전담 비서' : '전략 고문') + ' 캐릭터의 가벼운 일상 대화입니다. 한국어 존댓말 한두 문장으로 자연스럽게 답하고 업무 수행이나 투자를 약속하지 마세요.';
    try {
      fetch(hqAIUrl(), {
        method:'POST', headers:{'Content-Type':'application/json','apikey':SB_KEY,'Authorization':'Bearer ' + SB_KEY},
        signal:ctl ? ctl.signal : undefined,
        body:JSON.stringify({mode:'negotiate',kind:'consult',actionType:'chat',rank:'게임 동료',crewName:staff.nm,
          context:context,message:text.slice(0,300),debug:true})
      }).then(function (r) { if (!r.ok) throw new Error('reply'); return r.json(); })
        .then(function (d) { finish(d && d.model && d.model !== 'fallback' && typeof d.reply === 'string' ? d.reply.trim().slice(0,420) : null); }, function () { finish(null); });
    } catch (e) { finish(null); }
  });
}
function hqPrivateSubmit(value) {
  var scope = hqPrivateScope();
  if (!scope) return false;
  var text = String(value || '').trim(), box = document.getElementById('input');
  if (!text || !hqAcceptPlayerText(text,box)) return true;
  if (typeof MEET_GUEST !== 'undefined' && MEET_GUEST) { hqToast('참관 모드의 질문은 방문자 창을 이용해 주세요', 'warn'); return true; }
  var key = hqPrivateKey(scope);
  hqPrivateRows(scope);
  var note = (scope === 'office' && !hqOfficeVisitor()) || /^(?:메모\s*[:：]|\/메모(?:\s|$))/.test(text);
  var run = scope === 'meeting' && typeof MEET_RUN !== 'undefined' ? MEET_RUN : null;
  function clear() { if (box) { box.value = ''; box.style.height = ''; } }
  if (!note && run && run.paused && /^(계속|진행|이어|네[, ]?계속|ㄱㄱ)/.test(text)) {
    meetResume(); clear(); hqPrivateDraw(); return true;
  }
  if (!note && run && run.busy && !run.paused) {
    if (meetPauseByChat(text)) { clear(); hqPrivateDraw(true); } return true;
  }
  var staff = note ? null : hqPrivatePick(text, hqPrivateStaff(scope), HQ_PRIVATE_LAST[key]);
  var missing = !note && !staff && /비서님|고문님|^(?:비서|고문)(?:\s|$)/.test(text);
  if (staff && HQ_PRIVATE_PENDING[key]) {
    hqToast('앞선 답변을 기다리는 중이에요. 지금 입력은 그대로 남겨뒀습니다.', 'warn');
    return true;
  }
  if (note && scope === 'office' && hqOfficeVisitor()) {
    var noteKey = 'ckq.private-chat.v1:' + hqOfficeBase() + ':office';
    hqPrivateRows('office',noteKey);
    hqPrivateAdd(noteKey,text.replace(/^(?:메모\s*[:：]|\/메모(?:\s|$))\s*/,''),null,null,true);
    clear();
    hqToast('대표 메모에 저장했어요.','ok');
    return true;
  }
  hqPrivateAdd(key, text, null, null, note);
  clear();
  if (missing) hqPrivateAdd(key, '지금 이 방에는 부르신 비서나 고문이 없어요.', '방 안내', 'staff');
  if (staff) {
    HQ_PRIVATE_PENDING[key] = staff.nm;
    HQ_PRIVATE_LAST[key] = staff.id;
    hqPrivateCasualReply(staff,text).then(function (answer) {
      delete HQ_PRIVATE_PENDING[key];
      hqPrivateAdd(key, answer || '지금은 일상 대화 연결이 원활하지 않아요. 잠시 뒤 다시 말씀해 주세요.', staff.nm, 'staff');
      if (hqPrivateScope() === scope && hqPrivateKey(scope) === key) hqPrivateDraw();
    });
  }
  hqPrivateDraw(true);
  return true;
}
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  var box = document.getElementById('input'), file = document.getElementById('filePick');
  var log = document.getElementById('hqPrivateRows');
  if (log) {
    log.addEventListener('scroll',function () {
      if (!HQ_PRIVATE_DRAW_KEY || !log.clientHeight) return;
      var state = hqPrivateScrollState(HQ_PRIVATE_DRAW_KEY);
      if (state.height !== log.clientHeight || state.extent !== log.scrollHeight || state.top === log.scrollTop) return;
      state.top = log.scrollTop;
      state.follow = log.scrollHeight - log.clientHeight - log.scrollTop < 24;
    },{passive:true});
    if (typeof ResizeObserver === 'function') new ResizeObserver(function () { hqPrivateLayoutScroll(log); }).observe(log);
    else window.addEventListener('resize',function () { hqPrivateLayoutScroll(log); },{passive:true});
  }
  var caller = document.getElementById('hqOfficeSecretaryToggle');
  if (caller) caller.addEventListener('click',hqOfficeToggleSecretary);
  var choice = document.getElementById('hqOfficeSecretaryChoice');
  if (choice) choice.addEventListener('click',function (event) {
    var opt = event.target.closest('[data-office-secretary]');
    if (opt && choice.contains(opt)) hqOfficeCall(opt.getAttribute('data-office-secretary'));
  });
  if (typeof MutationObserver === 'function') {
    new MutationObserver(hqPrivateSync).observe(document.body,{attributes:true,attributeFilter:['class']});
    if (box) new MutationObserver(hqPrivatePlaceholder).observe(box,{attributes:true,attributeFilter:['placeholder']});
  }
  if (file) file.addEventListener('change', function (e) {
    if (!hqPrivateScope()) return;
    e.stopImmediatePropagation(); this.value = '';
  }, true);
  hqPrivateSync();
});
