/* ChoKo QUANT 가상사옥 — hq_visit_room
   🏛️ 타사 회의실 · 💎 비서실 · 🎯 전략실 구경 + 방문 질문 3회 (2026-12-01 회장님 지시)

   · 회사방문(🏢) 창에서 **상대가 전용 회의실(_meet)을 가진 회사**면 `🏛️ 회의실 구경`,
     전담 비서가 있으면 `💎 비서실 구경`, 고문이 있으면 `🎯 전략실 구경` 버튼이 열린다.
   · 구경 화면은 그 회사의 무대(회의실 사진 또는 사무실 사진) 위에
     대표 · 비서 · 고문 · AI 팀원을 세우고, **앞쪽 빈 자리**에 내 방문객 홀로그램을 세운다.
     (앞/뒤 두 줄로 나눠 그리므로 캐릭터·명패가 0px도 겹치지 않는다 — QA 가 bbox 로 확인)
   · 질문은 **그 회사 방문 1회당 통합 3회**. 회의실·비서실·전략실을 오가도 같은 카운터를 본다.
     내 회사(내 회의실·비서실·전략실)에서는 무제한.
   · 상대 대표가 🟢 실시간 접속 중이면 대표 자리에 대표 전신을 세우고, 질문을 서버(hq_messages
     role='visit_ping')로 보내 **대표가 직접 답장**한다(role='visit_reply' → 양방향 실시간).
   · ⚫ 자리비움이면 대표 자리는 비어 있고(`자리비움`), 그 회사의 전담 비서 → 고문 → 팀원이
     순서로 **대리 답변**한다. 대리 답변 뒤에는 ✉️ 메일함에 **방문 보고**(방문자·질문·대리 답변)를 남긴다.
   · 접속 중 방문이 오면 대표 화면에 `🚪 ○○님이 우리 회사에 방문했습니다 [회의실 열기]` 토스트가 뜨고,
     누르면 🏛️ 내 회의실로 들어가 손님 질문 카드에서 바로 답장한다.

   · 이 파일은 '선언'만 담는다 — 실행문은 파일 끝 __HQ_BOOT 큐(hq_boot.js 가 순서대로 실행). */
'use strict';

  /* ── 방문 세션 상태 ─────────────────────────────────────────────────────── */
  var VR_QMAX = 3;                 /* 남의 회사 방문 1회당 통합 질문 3회 (단일 기준) */
  var VR, VR_TIMER;

  /* ── 이름·행 helpers ───────────────────────────────────────────────────── */
  function vrMe() { try { return String(lbName() || ''); } catch (e) { return ''; } }
  function vrMine(nm) { return !!nm && (nm === vrMe() || (typeof isMeName === 'function' && isMeName(nm))); }
  function vrRowOf(nm) {
    try { var hit = rankOf(nm); if (hit && hit.r) return hit.r; } catch (e) {}
    try { var s = hqStaffOf(nm); if (s) return hqStaffRow(s); } catch (e) {}
    return { name: nm, company: '', balance: 0, pnl: 0, crew_stats: {} };
  }
  function vrCrewNames(r) {
    var a = String((r && r.crew_names) || '').split('|').filter(function (x) { return !!x; });
    if (a.length) return a;
    try {
      var s = hqStaffOf(String((r && r.name) || ''));
      if (s && s.staff) return s.staff.slice();
    } catch (e) {}
    return [];
  }

  /* ── 🏛️ 그 회사의 전용 회의실 — crew_stats._meet (공개값) ───────────────── */
  function vrMeetRoomBy(k) {
    var out = null;
    try { (MEET_ROOMS || []).forEach(function (x) { if (x.k === k) out = x; }); } catch (e) {}
    return out;
  }
  function vrMeetOf(r) {
    var cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    var m = cs._meet;
    if (!m || typeof m !== 'object') return null;
    var k = String(m.k || '');
    if (!k && m.owned && m.owned.length) k = String(m.owned[m.owned.length - 1]);
    if (!k) return null;
    var room = vrMeetRoomBy(k);
    return { k: k, nm: (room && room.nm) || String(m.nm || (k + ' 회의실')),
             asset: (room && room.asset) || '', cap: (room && room.cap) || 0, v: hqNum(m.v) };
  }

  /* ── 💼 전담 비서 · 🎯 고문 — 공개값(_sec·_adv) 우선, 없으면 그 회사 기본값 ── */
  function vrSecOf(r, nm) {
    var cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    var pub = cs._sec, sec = null, mine = vrMine(nm);
    if (mine) {
      try { sec = mySec(); } catch (e) {}
    } else try {
      if (pub && pub.id && typeof secInfo === 'function') sec = secInfo(pub.id);
      if (!sec && pub && pub.nm) {
        (SEC || []).forEach(function (s) { if (s && s.nm === pub.nm) sec = s; });
      }
      if (!sec) sec = secOfCompany(nm);
    } catch (e) { try { sec = secOfCompany(nm); } catch (e2) { sec = null; } }
    if (!sec) return null;
    var loy = 0;
    try { loy = pubSecLoyal(r, sec); } catch (e) {}
    var img = '';
    try { img = secFull(sec.id); } catch (e) { img = ''; }
    var equipped = mine && typeof hqOwnEquippedSecStageSrc === 'function' ? hqOwnEquippedSecStageSrc(sec.id) : '';
    var g = '';
    try { g = secGrade(sec); } catch (e) {}
    return { id: sec.id, nm: sec.nm, role: sec.role || '전담 비서', grade: g, abil: sec.abil || '',
             pers: sec.pers || '', loyal: Math.round(hqNum(loy)), img: equipped || img, fallback: equipped ? img : '' };
  }
  function vrAdvOf(r, nm) {
    var cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    var pub = cs._adv, out = [], seen = {};
    try {
      if (pub && typeof pub === 'object') {
        Object.keys(pub).forEach(function (id) {
          var a = null; try { a = advInfo(id); } catch (e) {}
          if (a) { seen[a.id] = 1; out.push(a); }
        });
      }
      (advOfCompany(nm) || []).forEach(function (a) { if (a && !seen[a.id]) { seen[a.id] = 1; out.push(a); } });
    } catch (e) {}
    return out.slice(0, 3).map(function (a) {
      var loy = 0;
      try { loy = pubAdvLoyal(r, a); } catch (e) {}
      var img = '';
      try { img = advFull(a.id); } catch (e) {}
      return { id: a.id, nm: a.nm, role: a.field || '전략 고문', grade: a.grade || '', field: a.field || '',
               loyal: Math.round(hqNum(loy)), img: img };
    });
  }

  /* ── 🧍 AI 팀원 전신 — 얼굴 컷의 성별을 그대로 따른다(공용 누끼 3종) ─────── */
  function vrCrewFaceKey(name) {
    var k = '', base = '', set = null;
    try { k = crewKeyOfName(name); } catch (e) { k = ''; }
    try { base = (k && !CREW_FACE[k]) ? crewBaseKey(k) : k; } catch (e) { base = k; }
    try { set = CREW_FACE[base] || CREW_FACE.analyst; } catch (e) { set = null; }
    if (!set || !set.length) return '';
    return set[crewHash(name) % set.length] || '';
  }
  function vrCrewFigure(name) {
    var fk = vrCrewFaceKey(name), m = /^([gc])([fm])-/.exec(fk);
    var sx = m ? m[2] : 'm';
    if (sx === 'f') sx = ['f', 'f2', 'f3'][crewHash(name) % 3];
    return MEET_CREW_IMG + 'crew-' + sx + '-full-transparent.webp';
  }

  /* 🤖 AI 대표 — 내 회사가 아닌 AI 대표들도 항상 집무 중(참석)으로 본다.
     · 2026-12-02 회장님 지시 — 초코·운영팀장·개발팀장·QA 팀장·수석 고문·디자이너는
       실제 웹소켓 접속(presence)과 무관하게 🟢 집무 중이므로 대표 자리에 전신이 서야 한다.
     · 실제 사람 유저(윤성·정우 등)는 기존 실시간 접속 판정 그대로다. */
  var VR_AI_HOSTS = ['초코', '운영팀장', '개발팀장', 'QA 팀장', '수석 고문', '디자이너'];
  function vrIsAIHost(nm) {
    var n = String(nm == null ? '' : nm).trim();
    if (!n) return false;
    try { if (typeof HQ_SIM_ORDER !== 'undefined' && HQ_SIM_ORDER && HQ_SIM_ORDER.indexOf(n) >= 0) return true; } catch (e) {}
    if (VR_AI_HOSTS.indexOf(n) >= 0) return true;
    try {
      if (typeof HQ_STAFF !== 'undefined' && HQ_STAFF) {
        for (var i = 0; i < HQ_STAFF.length; i++) if (String((HQ_STAFF[i] || {}).name || '') === n) return true;
      }
    } catch (e2) {}
    return false;
  }

  /* ── 🟢 실시간 접속 중 여부 — presence(내 이름 제외) 와 같은 기준 ────────── */
  function vrHostOnline(nm) {
    if (!nm) return false;
    if (vrMine(nm)) return true;
    if (vrIsAIHost(nm)) return true;      /* 🤖 AI 대표는 항상 🟢 집무 중 */
    try {
      if (typeof LIVE === 'undefined' || !LIVE || LIVE.state !== 'live') return false;
      var peers = LIVE.peers || {}, hit = false;
      Object.keys(peers).forEach(function (k) { if (String((peers[k] || {}).name || '') === String(nm)) hit = true; });
      if (hit) return true;
      if (LIVE.ch) {
        var st = {}; try { st = LIVE.ch.presenceState() || {}; } catch (e) { st = {}; }
        Object.keys(st).forEach(function (k) {
          (st[k] || []).forEach(function (meta) { if (String((meta || {}).name || '') === String(nm)) hit = true; });
        });
      }
      return hit;
    } catch (e) { return false; }
  }

  /* ── 회사방문 창의 구경 버튼 — 무엇이 열려 있는지 한 곳에서 판단 ─────────── */
  function vrRoomsOf(nm) {
    var r = vrRowOf(nm);
    var hasCo = false;
    try { hasCo = hasCompanyRow(nm); } catch (e) { hasCo = !!String(r.company || ''); }
    var meet = hasCo ? vrMeetOf(r) : null;
    var sec = hasCo ? vrSecOf(r, nm) : null;
    var advs = hasCo ? vrAdvOf(r, nm) : [];
    return { row: r, hasCo: hasCo, meet: meet, sec: sec, adv: advs, crew: vrCrewNames(r) };
  }
  function vrBtnHTML(nm, tab, label, on, title) {
    if (!on) return '';
    return '<button type="button" class="vr-go" data-vr-open="' + escAttr(nm + '|' + tab) + '" title="' + escAttr(title || label) + '">' + label + '</button>';
  }
  /* 📄 회사방문 상세(vstModal) 안의 한 줄 — 회의실 · 비서실 · 전략실 */
  function visitRoomButtonsHTML(nm, r) {
    if (!nm) return '';
    var o = vrRoomsOf(nm);
    var mine = vrMine(nm);
    if (!mine && !o.hasCo) return '';
    var b = '';
    b += o.meet ? vrBtnHTML(nm, 'meet', '🏛️ 회의실 구경', true, (o.meet.k + ' ' + o.meet.nm) + ' — 대표·비서·고문·팀원이 있는 회의실')
                : '<span class="vr-lock" title="이 회사는 아직 전용 회의실이 없습니다">🏛️ 회의실 없음</span>';
    b += o.sec ? vrBtnHTML(nm, 'sec', '💎 비서실 구경', true, o.sec.nm + ' · ' + o.sec.role + ' — 비서실')
               : '<span class="vr-lock" title="이 회사는 아직 전담 비서를 채용하지 않았습니다 — 비서실 잠김">🔒 미고용 — 비서실 잠김</span>';
    b += o.adv.length ? vrBtnHTML(nm, 'adv', '🎯 전략실 구경', true, o.adv.map(function (a) { return a.nm; }).join(' · ') + ' — 전략실')
                      : '<span class="vr-lock" title="이 회사는 아직 전략 고문을 영입하지 않았습니다 — 전략실 잠김">🔒 미고용 — 전략실 잠김</span>';
    return '<div class="vst-cell main vr-cell"><span>🏛️ 회의실 · 💎 비서실 · 🎯 전략실'
      + ' <i class="vst-go-i">구경하기 · 방문 질문 3회</i></span>'
      + '<b class="vr-btns">' + b + '</b></div>';
  }
  /* 🏢 회사방문 목록(회사 한 줄)의 작은 칩 — 방문 버튼 옆 */
  function visitRoomChipsHTML(nm) {
    var o = vrRoomsOf(nm);
    if (!o.hasCo) return '';
    var out = '';
    if (o.meet) out += '<button type="button" class="ck6-vh-vr" data-vr-open="' + escAttr(nm + '|meet') + '" title="' + escAttr(o.meet.k + ' ' + o.meet.nm + ' 구경') + '">🏛️ 회의실</button>';
    if (o.sec) out += '<button type="button" class="ck6-vh-vr" data-vr-open="' + escAttr(nm + '|sec') + '" title="' + escAttr(o.sec.nm + ' 비서실 구경') + '">💎 비서실</button>';
    else out += '<span class="ck6-vh-vr lock" title="아직 전담 비서를 채용하지 않았습니다 — 비서실 잠김">🔒 비서실</span>';
    if (o.adv.length) out += '<button type="button" class="ck6-vh-vr" data-vr-open="' + escAttr(nm + '|adv') + '" title="' + escAttr(o.adv.map(function (a) { return a.nm; }).join(' · ') + ' 전략실 구경') + '">🎯 전략실</button>';
    else out += '<span class="ck6-vh-vr lock" title="아직 전략 고문을 영입하지 않았습니다 — 전략실 잠김">🔒 전략실</span>';
    return out;
  }

  /* ── 방문 세션 — 창을 열어 둔 동안이 '방문 1회' (탭을 오가도 같은 카운터) ── */
  function vrSessionOf(host) {
    if (VR.session !== host) { VR.session = host; VR.q[host] = 0; VR.log[host] = VR.log[host] || []; }
    return VR.q[host] || 0;
  }
  function vrLeft(host) { return vrMine(host) ? Infinity : Math.max(0, VR_QMAX - (VR.q[host] || 0)); }
  function vrLeftText(host) {
    if (vrMine(host)) return '내 회사 · 질문 무제한';
    return '남은 질문 ' + vrLeft(host) + '/' + VR_QMAX + '회';
  }

  /* ── 화면 그리기 ───────────────────────────────────────────────────────── */
  function vrTabBtn(tab, em, nm, on) {
    return '<button type="button" data-vr-tab="' + tab + '"' + (VR.tab === tab ? ' class="on"' : '')
      + (on ? '' : ' disabled title="이 회사에는 없습니다"') + '>' + (on ? em : '🔒') + ' ' + esc(nm) + '</button>';
  }
  function vrPlate(nm, role, me, tip) {
    return '<span class="ct-plate' + (me ? ' me' : '') + '"' + (tip ? ' title="' + escAttr(tip) + '"' : '') + '><b>' + esc(nm) + '</b>'
      + (role ? '<i>' + esc(role) + '</i>' : '') + '</span>';
  }
  function vrSlotHTML(o) {
    o = o || {};
    return '<div class="ct-slot' + (o.me ? ' me' : '') + (o.cls ? ' ' + o.cls : '') + '"' + (o.attr || '') + '>'
      + (o.src
          ? '<span class="ct-figwrap"><span class="ct-fig"><span class="wear-box"><img class="ct-body" src="' + escAttr(o.src) + '" alt="' + escAttr(o.alt || o.nm || '전신') + '" decoding="async"' + (o.fallback ? ' data-fallback-src="' + escAttr(o.fallback) + '"' : '')
            + ' onerror="const fallback=this.getAttribute(\'data-fallback-src\');if(fallback){this.removeAttribute(\'data-fallback-src\');this.src=fallback}else this.style.display=\'none\'">' + (o.acc || '') + '</span></span></span>'
          : '<span class="ct-figwrap">' + (o.empty || '') + '</span>')
      + (o.nm ? vrPlate(o.nm, o.role, o.me, o.tip) : '')
      + '</div>';
  }
  /* 🤖 방문 무대의 AI 팀원 칸 — 이름표 큰 제목은 `AI 팀원`만, 세부 직무(추세 애널리스트 등)는
     이름표에 쓰지 않는다(2026-12-02 회장님 지시). 직무는 hover title 로만 남긴다. */
  function vrCrewSlot(c) {
    return { src: vrCrewFigure(c), nm: 'AI 팀원', role: '', tip: c, alt: c + ' 전신' };
  }
  function vrStageHTML() {
    var host = VR.host, r = VR.row || vrRowOf(host), o = vrRoomsOf(host);
    var mine = vrMine(host), online = vrHostOnline(host);
    var bg = '';
    if (VR.tab === 'meet' && o.meet && ASSETS[o.meet.asset]) bg = ASSETS[o.meet.asset];
    /* 🖼️ 2026-12-02 회장님 지시 — 비서실·전략실은 **그 방 전용 배경**을 쓴다.
       (예전에는 둘 다 사무실 배경으로 폴백되어 방을 옮겨도 그림이 같았다) */
    if (!bg && VR.tab === 'sec') bg = (typeof SEC_IMG !== 'undefined' && SEC_IMG ? SEC_IMG : './assets/sec/') + 'sec-office-bg.webp';
    if (!bg && VR.tab === 'adv') bg = (typeof ADV_IMG !== 'undefined' && ADV_IMG ? ADV_IMG : './assets/adv/') + 'adv-room-bg.webp';
    if (!bg) { try { bg = officeAsset(String(r.office || 'default')); } catch (e) { bg = ASSETS.room || ''; } }
    var look = null;
    try { look = mine ? meFitLook() : lookPartsOf(r); } catch (e) { look = { sex: 'm', fit: 'black', acc: 'none', face: '1' }; }
    var hero = '';
    if (!mine) try { hero = chokoPinkSrc(host, 'full') || ''; } catch (e) { hero = ''; }
    if (!hero && typeof fullBodyKey === 'function') hero = ASSETS[fullBodyKey(look)] || '';
    var acc = '';
    try { acc = (typeof accWearHTML === 'function') ? accWearHTML(look) : ''; } catch (e) {}

    /* ── 뒤 줄: 대표 자리 + 비서 + 고문 + 팀원 ──
       · 좁은 화면(390px)은 이름표가 읽히도록 인원을 줄인다: 4칸 + `+N명` 칩.
         7명을 한 줄에 세우면 칸이 44px 라 이름이 `대…` 로 잘린다. */
    var narrow = false;
    try { narrow = window.innerWidth <= 760; } catch (e) {}
    var mem = [];
    if (mine || online) {
      /* 🤖 AI 대표는 웹소켓 접속이 아니라 **상주 집무**(항상 참석) — 문구를 구분한다 */
      mem.push({ src: hero, acc: acc, nm: host + (mine ? ' (나)' : ''), alt: host + ' 대표 전신',
                 role: '대표 · 🟢 ' + (vrIsAIHost(host) && !mine ? '집무 중' : '접속 중') });
    } else {
      mem.push({ cls: 'vr-empty', nm: '대표 자리', role: '⚫ 자리비움',
        empty: '<span class="vr-chair" aria-label="대표 자리 — 자리비움"><i>🪑</i><b>자리비움</b></span>' });
    }
    if (VR.tab === 'meet') {
      if (o.sec) mem.push({ src: o.sec.img, fallback: o.sec.fallback, nm: o.sec.nm, role: '💼 ' + o.sec.role + ' · ' + o.sec.grade + '급', alt: o.sec.nm + ' 전신' });
      o.adv.forEach(function (a) { mem.push({ src: a.img, nm: a.nm, role: '🎯 ' + a.role, alt: a.nm + ' 전신' }); });
      o.crew.forEach(function (c) { mem.push(vrCrewSlot(c)); });
    } else if (VR.tab === 'sec') {
      /* 💼 비서실은 **대표 + 전담 비서**만 참석한다(2026-12-02 회장님 지시 — 억지로 세우던 AI 팀원 제거) */
      if (o.sec) mem.push({ src: o.sec.img, fallback: o.sec.fallback, nm: o.sec.nm, role: '💼 ' + o.sec.role + ' · ' + o.sec.grade + '급', alt: o.sec.nm + ' 전신' });
    } else {
      /* 🎯 전략실 기본 = 대표 + 고문. `👥 팀원 합석`을 켜면 AI 팀원이 함께 선다 */
      o.adv.forEach(function (a) { mem.push({ src: a.img, nm: a.nm, role: '🎯 ' + a.role + ' · ' + a.grade + '급', alt: a.nm + ' 전신' }); });
      if (VR.join) o.crew.forEach(function (c) { mem.push(vrCrewSlot(c)); });
    }
    var cap = narrow ? 4 : 8;
    var more = Math.max(0, mem.length - cap);
    var back = mem.slice(0, cap).map(vrSlotHTML).join('');
    if (more > 0) back += '<div class="ct-slot vr-more"><span class="ct-figwrap"><span class="vr-morechip">+<b>' + more + '</b><i>명 더</i></span></span>'
      + '<span class="ct-plate"><b>+' + more + '명</b><i>구성원</i></span></div>';

    /* ── 앞 줄: 방문객 홀로그램 — 기존 캐릭터와 줄이 분리된 앞쪽 빈 자리 ── */
    var me = null, meAcc = '';
    try { me = meFitLook(); } catch (e) { me = { sex: 'm', fit: 'black', acc: 'none', face: '1' }; }
    try { meAcc = (typeof accWearHTML === 'function') ? accWearHTML(me) : ''; } catch (e) {}
    var meSrc = '';
    try { meSrc = ASSETS[fullBodyKey(me)] || ''; } catch (e) {}
    var front = mine ? '' : vrSlotHTML({ me: true, cls: 'vr-guest', src: meSrc, acc: meAcc,
      nm: vrMe(), role: '방문객 · HOLOGRAM', alt: '내 방문객 홀로그램' });

    var tabNm = { meet: '회의실', sec: '비서실', adv: '전략실' }[VR.tab] || '회의실';
    var where = VR.tab === 'meet'
      ? (o.meet ? (o.meet.k + ' · ' + o.meet.nm) : '전용 회의실 없음')
      : (VR.tab === 'sec' ? ((o.sec ? o.sec.nm + ' · ' + o.sec.role : '전담 비서 없음'))
                          : (o.adv.length ? o.adv.map(function (a) { return a.nm; }).join(' · ') + ' · 전략 고문' : '전략 고문 없음'));
    return '<div class="vr-stage" id="vrStage">'
      + '<img class="vr-bg" id="vrBg" alt="' + escAttr(host + ' ' + tabNm) + '" src="' + escAttr(bg) + '">'
      + '<span class="vr-veil" aria-hidden="true"></span>'
      + '<span class="vr-cap">' + (mine ? '🏛️ 내 ' : '🏛️ ') + tabNm + ' · ' + esc(where) + '</span>'
      + '<span class="vr-badge" data-vr-badge="1">🚪 방문자 질문 3회 가능' + (mine ? ' · 내 회사 무제한' : '') + '</span>'
      /* 👥 팀원 합석 — 전략실에서만. 기본 OFF(대표+고문), 켜면 AI 팀원이 함께 선다 */
      + (VR.tab === 'adv' ? '<button type="button" class="vr-join' + (VR.join ? ' on' : '') + '" data-vr-join="1"'
          + ' aria-pressed="' + (VR.join ? 'true' : 'false') + '" title="' + escAttr(o.crew.length ? 'AI 팀원 ' + o.crew.length + '명을 전략실에 함께 부릅니다' : '합석할 AI 팀원이 없습니다') + '"'
          + (o.crew.length ? '' : ' disabled') + '>👥 팀원 합석 ' + (VR.join ? 'ON' : 'OFF') + '</button>' : '')
      + '<div class="vr-back" id="vrBack">' + back + '</div>'
      + (mine ? '' : '<div class="vr-front" id="vrFront">' + front + '</div>')
      + '</div>';
  }

  /* 대리 응대자 문구 — 받침에 맞춰 '비서가 / 고문이 / 팀원이' (어색한 '비서이' 방지) */
  function vrProxyWho(o) {
    if (o && o.sec) return '💼 ' + esc(o.sec.nm) + ' 비서가';
    if (o && o.adv && o.adv.length) return '🎯 ' + esc(o.adv[0].nm) + ' 고문이';
    if (o && o.crew && o.crew.length) return '🤖 AI 팀원이';
    return '🏢 회사 담당자가';
  }
  function vrInfoHTML() {
    var host = VR.host, r = VR.row || vrRowOf(host), o = vrRoomsOf(host), mine = vrMine(host);
    var online = vrHostOnline(host);
    var net = '';
    try { net = hqSigned(rowNet(r)); } catch (e) { net = hqGold(0); }
    var secLine = o.sec ? ('💼 ' + esc(o.sec.nm) + ' · ' + esc(o.sec.role) + ' · ' + esc(o.sec.grade) + '급 · ❤️ ' + o.sec.loyal + '%') : '💼 전담 비서 없음';
    var advLine = o.adv.length ? o.adv.map(function (a) { return '🎯 ' + esc(a.nm) + '(' + esc(a.field) + ' · ' + esc(a.grade) + '급)'; }).join(' · ') : '🎯 전략 고문 없음';
    return '<div class="vr-info">'
      + '<div class="vr-status ' + (online ? 'on' : 'off') + '">'
      + (mine ? '🏛️ 내 회사 — 언제든 질문할 수 있습니다'
              : (online ? (vrIsAIHost(host)
                  ? '🟢 <b>' + esc(hqDisplayPersonName(host)) + '</b> 대표님이 <b>집무 중</b>입니다 — 질문은 ' + vrProxyWho(o) + ' 바로 정리합니다'
                  : '🟢 <b>' + esc(hqDisplayPersonName(host)) + '</b> 대표님이 <b>접속 중</b>입니다 — 질문을 보내면 대표가 직접 답장합니다')
                        : '⚫ <b>' + esc(hqDisplayPersonName(host)) + '</b> 대표님은 <b>자리비움</b>입니다 — ' + vrProxyWho(o) + ' 대신 답합니다'))
      + '</div>'
      + '<div class="vr-rows">'
      + '<span>🏢 회사 <b>' + esc(String(r.company || '미창업 · 초코퀀트 소속')) + '</b></span>'
      + '<span>📊 총순자산 <b>' + esc(net) + '</b></span>'
      + '<span>👥 AI 팀원 <b>' + o.crew.length + '명</b></span>'
      + '<span>🏛️ 회의실 <b>' + (o.meet ? esc(o.meet.k + ' · ' + o.meet.nm) : '—') + '</b></span>'
      + '</div>'
      + '<div class="vr-staff"><span>' + secLine + '</span><span>' + advLine + '</span></div>'
      + '<div class="vr-left">🚪 ' + (mine ? '내 회사 · 질문 무제한' : ('방문 질문 <b>' + (VR.q[host] || 0) + '</b>/' + VR_QMAX + ' 사용 · ' + esc(vrLeftText(host)))) + '</div>'
      + '</div>';
  }

  function vrLogHTML() {
    var host = VR.host, list = (VR.log[host] || []).slice(-8);
    var hint = vrMine(host)
      ? '내 회사입니다 — 질문은 무제한, 답은 내 비서·고문이 합니다.'
      : ('남의 회사 방문 — 이 방문에서 ' + VR_QMAX + '회까지 질문할 수 있습니다(회의실·비서실·전략실 통합).');
    if (!list.length) return '<div class="vr-log-empty">아직 질문이 없습니다 — ' + hint + '</div>';
    return '<div class="vr-log">' + list.map(function (m) {
      return '<div class="vr-msg' + (m.mine ? ' mine' : '') + '">'
        + '<div class="vr-q"><b>🙋 ' + esc(m.by || vrMe()) + '</b><span>' + esc(m.t || '') + '</span></div>'
        + '<div class="vr-qt">' + esc(m.q) + '</div>'
        + (m.a ? '<div class="vr-a"><b>' + esc(m.who || '답변') + '</b>' + esc(m.a) + '</div>'
               : (m.st === 'done'
                 ? '<div class="vr-a"><b>' + esc(m.who || '🏛️ 지난 방문 기록') + '</b>답변이 남아 있지 않습니다</div>'
                 : '<div class="vr-a wait"><span class="tk-dots"><i></i><i></i><i></i></span>' + esc(m.wait || '답변을 기다리는 중…') + '</div>'))
        + '</div>';
    }).join('') + '</div>';
  }

  function vrPaint() {
    var m = document.getElementById('vrModal');
    if (!m || !VR || !VR.host) return;
    var host = VR.host, o = vrRoomsOf(host);
    var t = document.getElementById('vrTitle'), sub = document.getElementById('vrSub');
    var mine = vrMine(host);
    if (t) t.textContent = (mine ? '🏛️ 내 ' : '🏛️ ') + ({ meet: '회의실', sec: '비서실', adv: '전략실' }[VR.tab] || '회의실') + ' 구경';
    if (sub) sub.textContent = hqDisplayPersonName(host) + (mine ? ' · 내 회사' : ' 님의 회사') + ' · 방문 질문 ' + (mine ? '무제한' : VR_QMAX + '회');
    var tabs = document.getElementById('vrTabs');
    if (tabs) tabs.innerHTML = vrTabBtn('meet', '🏛️', '회의실', !!o.meet || mine)
      + vrTabBtn('sec', '💎', '비서실', !!o.sec)
      + vrTabBtn('adv', '🎯', '전략실', o.adv.length > 0);
    var body = document.getElementById('vrBody');
    if (!body) return;
    /* ⚠️ 다시 그릴 때 입력창에 적던 글·커서를 잃지 않게 보존한다
       (대리 답변이 늦게 도착해도 적던 질문이 지워지지 않는다) */
    var prevIn = document.getElementById('vrQIn');
    var typed = prevIn ? prevIn.value : '';
    var focused = !!(prevIn && document.activeElement === prevIn);
    var caret = focused ? prevIn.selectionStart : 0;
    var msg = '';
    if (VR.tab === 'meet' && !o.meet && !mine) msg = '<div class="vr-none">🏛️ 이 회사는 아직 전용 회의실이 없습니다 — 💎 비서실 · 🎯 전략실은 볼 수 있습니다.</div>';
    if (VR.tab === 'sec' && !o.sec) msg = '<div class="vr-none">💎 이 회사는 전담 비서가 없습니다.</div>';
    if (VR.tab === 'adv' && !o.adv.length) msg = '<div class="vr-none">🎯 이 회사는 전략 고문이 없습니다.</div>';
    var canAsk = (VR.tab === 'meet' ? (!!o.meet || mine) : (VR.tab === 'sec' ? !!o.sec : o.adv.length > 0));
    /* 방문 3회를 다 쓰면 입력창을 잠근다 — 누를 때마다 토스트로 막는 대신 미리 보이게 */
    var askNow = canAsk && (mine || vrLeft(host) > 0);
    var affiliation = typeof ck6AffiliationHTML === 'function' ? ck6AffiliationHTML(host) : '';
    body.innerHTML = affiliation + msg + vrStageHTML() + vrInfoHTML()
      + '<div class="vr-qa">'
      + '<div class="vr-qa-h"><b>💬 방문 질문</b>'
      + '<span class="vr-qleft' + (vrLeft(host) <= 0 ? ' zero' : '') + '">' + esc(vrLeftText(host)) + '</span>'
      + '<span class="vr-badge2">방문자 질문 3회 가능</span></div>'
      + vrLogHTML()
      + '<div class="vr-ask"><input id="vrQIn" type="text" maxlength="120" autocomplete="off"'
      + ' placeholder="' + (askNow ? (mine ? '내 비서·고문에게 질문 (무제한)' : '이 회사에 질문 — 방문당 3회')
                                    : (canAsk ? '이 방문의 질문 3회를 다 썼습니다 — 다시 방문하면 새로 3회' : '이 방에는 질문할 수 없습니다')) + '"'
      + (askNow ? '' : ' disabled') + ' aria-label="방문 질문">'
      + '<button type="button" data-vr-send="1"' + (askNow ? '' : ' disabled') + '>질문</button></div>'
      + '<p class="vr-foot">🚪 회의실·비서실·전략실 질문은 <b>방문 1회당 통합 3회</b>입니다 · 내 회사에서는 무제한 · 자리비움 회사는 메일함으로 방문 보고가 갑니다.</p>'
      + '</div>';
    var ni = document.getElementById('vrQIn');
    if (ni) {
      if (typed) ni.value = typed;
      if (focused) { try { ni.focus(); ni.setSelectionRange(caret, caret); } catch (e) {} }
    }
  }

  /* ── 열기 · 닫기 · 탭 ─────────────────────────────────────────────────── */
  function vrOpen(nm, tab) {
    if (!nm) return;
    var m = document.getElementById('vrModal');
    if (!m) return;
    VR = VR || { q: {}, log: {}, pend: {}, inbox: [], seen: {}, timer: {} };
    VR.q = VR.q || {}; VR.log = VR.log || {}; VR.pend = VR.pend || {}; VR.timer = VR.timer || {};
    VR.inbox = VR.inbox || []; VR.seen = VR.seen || {};
    VR.join = !!VR.join;                      /* 👥 전략실 팀원 합석 — 창을 닫을 때까지 유지 */
    VR.host = nm;
    VR.row = vrRowOf(nm);
    vrSessionOf(nm);                          /* 방문 1회 = 창을 열어 둔 동안 */
    var o = vrRoomsOf(nm);
    VR.tab = tab || 'meet';
    if (VR.tab === 'meet' && !o.meet && !vrMine(nm)) VR.tab = o.sec ? 'sec' : (o.adv.length ? 'adv' : 'meet');
    /* 방문 상세(vstModal)가 떠 있으면 **history 를 건드리지 않고** 바로 닫는다.
       closeVisit() 는 hqSyncHist 로 history.back() 을 걸어, 그 popstate 가 방금 연 구경 창까지 닫았다. */
    try {
      var vm = document.getElementById('vstModal');
      if (vm) { vm.classList.remove('open'); vm.setAttribute('aria-hidden', 'true'); }
    } catch (e) {}
    try { openRoom('vroom'); } catch (e) { m.classList.add('open'); m.setAttribute('aria-hidden', 'false'); }
    vrPaint();
    try { vrFetchThread(nm); } catch (e) {}
  }
  function vrClose() {
    var m = document.getElementById('vrModal');
    if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
    if (VR) { VR.host = ''; VR.session = ''; }
    /* 구경을 닫으면 회사방문 목록으로 돌아간다 (history 는 openRoom 이 한 번에 맞춘다) */
    setTimeout(function () { try { if (!VR || !VR.host) openRoom('visit'); } catch (e) {} }, 40);
  }
  function vrTab(tab) {
    if (!VR || !VR.host) return;
    VR.tab = tab;
    vrPaint();
  }

  /* ── 질문 → 대리 답변 / 실시간 답장 ───────────────────────────────────── */
  function vrPost(role, obj) {
    var txt = JSON.stringify(obj || {});
    try {
      if (typeof hqBadWordCheck === 'function' && hqBadWordCheck(String((obj || {}).q || '')).blocked) return false;
    } catch (e) {}
    try {
      if (typeof hqRestPost === 'function') {
        hqRestPost('/rest/v1/hq_messages', [{ room: LIVE_ROOM, sender: vrMe() || '게스트', role: role, text: txt }])
          .catch(function () {});
        return true;
      }
    } catch (e) {}
    return false;
  }
  function vrResponder(host, r) {
    var o = vrRoomsOf(host);
    if (o.sec) return { nm: o.sec.nm, role: o.sec.role || '전담 비서', who: '💼 ' + o.sec.nm + ' · 전담 비서', abil: o.sec.abil || '비서', grade: o.sec.grade || '' };
    if (o.adv.length) { var a = o.adv[0]; return { nm: a.nm, role: a.role || '전략 고문', who: '🎯 ' + a.nm + ' · 전략 고문', abil: a.field || '전략', grade: a.grade || '' }; }
    if (o.crew.length) return { nm: o.crew[0], role: 'AI 팀원', who: '🤖 ' + o.crew[0] + ' · AI 팀원', abil: '팀원', grade: '' };
    return null;
  }
  /* 받침 조사 — '전담 비서가 / 전략 고문이' (2026-12-01 #697 '전담 비서이 대신 답했습니다' 수정) */
  function vrJosa(word, withJong, noJong) {
    var s = String(word == null ? '' : word).replace(/\s+$/, '');
    if (!s) return noJong;
    var c = s.charCodeAt(s.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return noJong;
    return ((c - 0xAC00) % 28) ? withJong : noJong;
  }
  /* 메일 본문에 넣을 대리 응대자 이름 — 표시 문구의 ' · 대리 답변' 꼬리는 떼어 낸다 */
  function vrWhoBare(who) {
    return String(who || '').replace(/\s*·\s*(대리 답변|대표 응답 전 우선 정리)\s*$/, '').trim();
  }
  function vrLocalAnswer(host, r, q, who) {
    var net = ''; try { net = hqSigned(rowNet(r)); } catch (e) { net = hqGold(0); }
    var n = vrCrewNames(r).length;
    return (who ? who + '입니다. ' : '')
      + host + ' 대표님은 지금 자리에 없어 제가 먼저 정리해 드립니다. '
      + '회사 현황 — AI 팀원 ' + n + '명 · 총순자산 ' + net + ' · 사무실 ' + (function () { try { return officeOf(String(r.office || 'default')).nm; } catch (e) { return '—'; } })() + '. '
      + '질문 "' + q + '" 는 ✉️ 메일함으로 방문 보고를 남겨 두었습니다 — 대표님이 접속하면 직접 확인합니다.';
  }
  function vrProxyAnswer(host, item, why) {
    if (!item || item.st === 'done') return;
    var r = VR.row || vrRowOf(host);
    var who = vrResponder(host, r);
    item.wait = '💼 비서·고문이 답변을 준비하고 있습니다…';
    vrPaint();
    var ctx = String(r.company || host) + ' 회사 · AI 팀원 ' + vrCrewNames(r).length + '명 · 총순자산 '
      + (function () { try { return hqSigned(rowNet(r)); } catch (e) { return '—'; } })()
      + ' · 사무실 ' + (function () { try { return officeOf(String(r.office || 'default')).nm; } catch (e) { return '—'; } })()
      + ' · 방문객은 ' + vrMe() + ' 님(회사 ' + (String(SHOP.company || '') || '미창업') + ')';
    var qline = '방문객 ' + vrMe() + ' 님이 우리 회사 ' + vrTabName() + '에서 이렇게 물었습니다: "' + item.q
      + '". 대표님이 자리를 비운 사이 ' + (who ? who.role : '담당자') + '로서 2~3문장으로 정중히 답해 주세요.';
    var done = function (txt) {
      if (item.st === 'done') return;
      item.a = txt || vrLocalAnswer(host, r, item.q, who ? who.who : '');
      item.who = (who ? who.who : '🏢 회사 안내') + (why === 'timeout' ? ' · 대표 응답 전 우선 정리' : ' · 대리 답변');
      item.st = 'done';
      vrPaint();
      /* ⚫ 자리비움 중 질문 → ✉️ 메일함에 방문 보고 (방문자 · 질문 · 대리 답변) */
      if (why === 'offline') vrMailReport(host, item, item.a);
    };
    var p = null;
    try {
      if (typeof ck6AskAI === 'function' && who) {
        p = ck6AskAI({ who: who.nm + ' · ' + who.role, skill: who.abil, rank: who.role, ctx: ctx, q: qline });
      }
    } catch (e) { p = null; }
    if (p && p.then) p.then(function (t) { done(t); });
    else done('');
  }
  function vrTabName() { return ({ meet: '회의실', sec: '비서실', adv: '전략실' }[VR.tab] || '회의실'); }

  function vrMailReport(host, item, ans) {
    try {
      if (typeof mailSendTo !== 'function') return;
      var body = vrMailBody(host, item, ans);
      mailSendTo(host, '🏛️ 방문 보고 — ' + vrMe() + ' 님이 ' + vrTabName() + '에 다녀갔습니다', body, { kind: 'none' });
      hqToast('✉️ ' + host + ' 님 메일함에 방문 보고를 남겼습니다', 'ok');
    } catch (e) {}
  }
  /* 방문 보고 본문 — QA(window.__HQ_VR.body)도 같은 문장을 본다 */
  function vrMailBody(host, item, ans) {
    var r = VR.row || vrRowOf(host);
    var who = vrResponder(host, r), whoNm = who ? who.who : '🏢 회사 안내';
    return '방문자: ' + vrMe() + ' (' + (String(SHOP.company || '') || '미창업') + ')\n'
      + '방문 시각: ' + (item.t || nowLabel()) + ' · 구경한 방: ' + vrTabName() + '\n'
      + '질문: ' + item.q + '\n'
      + '대리 답변(' + vrWhoBare(whoNm) + '): ' + String(ans || '').slice(0, 400) + '\n\n'
      + '대표님이 자리에 없어 ' + whoNm + vrJosa(whoNm, '이', '가') + ' 대신 답했습니다. '
      + '접속하시면 ✉️ 메일함에서 확인하실 수 있습니다.';
  }

  function vrAsk() {
    if (!VR || !VR.host) return;
    var host = VR.host;
    var inp = document.getElementById('vrQIn');
    var q = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!q) { hqToast('질문을 먼저 적어 주세요', 'warn'); return; }
    try {
      if (hqBadWordCheck(q).blocked) {
        if (inp) inp.value = '';
        hqToast('🛡️ 욕설·비방이 담긴 질문은 보낼 수 없어요', 'warn');
        try { hqGuardGuide(true); } catch (e) {}
        return;
      }
    } catch (e) {}
    var mine = vrMine(host);
    if (!mine && vrLeft(host) <= 0) {
      hqToast('🚪 ' + host + ' 님 회사 방문에서는 질문 ' + VR_QMAX + '회까지입니다 — 회사방문에서 다시 방문하면 새로 ' + VR_QMAX + '회', 'warn');
      return;
    }
    if (inp) inp.value = '';
    if (!mine) VR.q[host] = (VR.q[host] || 0) + 1;
    var item = { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
                 q: q, t: (typeof nowLabel === 'function' ? nowLabel() : ''), by: vrMe(), mine: true, st: 'wait' };
    VR.log[host] = (VR.log[host] || []).concat([item]);
    VR.pend[item.id] = item;
    if (mine) { item.wait = '내 비서·고문이 답변을 준비하고 있습니다…'; vrPaint(); vrProxyAnswer(host, item, 'mine'); return; }
    /* 🤖 AI 대표는 대표 자리에 서 있지만(🟢 집무 중) 실시간 소켓 답장 주체가 아니다 →
       15초 대기 없이 그 회사의 비서·고문이 바로 정리한다. */
    var online = vrHostOnline(host) && !vrIsAIHost(host);
    item.st = online ? 'live' : 'wait';
    item.wait = online ? '🟢 ' + host + ' 대표님께 전달했습니다 — 답장을 기다리는 중…'
      : (vrIsAIHost(host) ? '🤖 ' + host + ' 대표는 집무 중 — 비서·고문이 바로 정리합니다…' : '⚫ 자리비움 — 비서·고문이 대신 답변합니다…');
    vrPaint();
    vrPost('visit_ping', { id: item.id, to: host, from: vrMe(), q: q, room: vrTabName(), company: String(SHOP.company || ''), at: Date.now() });
    if (online) {
      /* 접속 중 — 대표 직접 답장을 15초 기다리고, 오지 않으면 비서가 먼저 정리 */
      VR.timer[item.id] = setTimeout(function () { VR.timer[item.id] = null; vrProxyAnswer(host, item, 'timeout'); }, 15000);
    } else {
      vrProxyAnswer(host, item, 'offline');
    }
  }

  /* ── 실시간 행 처리 (hq_stage_screen.liveInsert → hqVisitLiveRow) ───────── */
  function hqVisitLiveRow(row) {
    if (!row || !row.text) return;
    if (row.id != null) { VR.seen = VR.seen || {}; if (VR.seen[row.id]) return; VR.seen[row.id] = 1; }
    var p = null;
    try { p = JSON.parse(String(row.text)); } catch (e) { return; }
    if (!p || typeof p !== 'object') return;
    var me = vrMe();
    if (row.role === 'visit_ping' && p.to && p.to === me && p.from !== me) vrInboxPush(p);
    if (row.role === 'visit_reply' && p.to && (p.to === me || isMeName(p.to))) {
      var item = VR.pend && VR.pend[p.rid];
      if (item) { vrApplyReply(item, p); return; }
      /* 다른 기기에서 열어 둔 방문 — 로그에서 찾아 채운다 */
      var host = String(p.from || '');
      if (VR.log && VR.log[host]) {
        (VR.log[host] || []).forEach(function (x) { if (x.id === p.rid) vrApplyReply(x, p); });
      }
    }
  }
  function vrApplyReply(item, p) {
    if (!item || !p) return;
    item.a = String(p.a || '');
    item.who = '🟢 ' + String(p.from || '대표') + ' · 대표 직접 답장';
    item.st = 'done';
    if (VR.timer && VR.timer[item.id]) { clearTimeout(VR.timer[item.id]); VR.timer[item.id] = null; }
    try { vrPaint(); } catch (e) {}
    try { hqToast('💬 ' + String(p.from || '대표') + ' 님의 답장이 도착했습니다', 'ok'); } catch (e) {}
  }

  /* ── 대표 쪽: 방문 손님 알림 · 답장 데스크 ─────────────────────────────── */
  function vrInboxPush(p) {
    VR.inbox = VR.inbox || [];
    if (VR.inbox.some(function (x) { return x.id === p.id; })) return;
    VR.inbox.push({ id: p.id, from: p.from, q: p.q, room: p.room || '회의실', company: p.company || '', at: p.at || Date.now(), done: 0 });
    if (VR.inbox.length > 20) VR.inbox = VR.inbox.slice(-20);
    vrPing(p.from, p.q);
    vrDeskPaint();
  }
  function vrPing(from, q) {
    var el = document.getElementById('vrPing');
    if (!el) return;
    el.innerHTML = '<b>🚪 ' + esc(from) + ' 님이 우리 회사에 방문했습니다</b>'
      + '<em>' + esc(String(q || '').slice(0, 60)) + '</em>'
      + '<button type="button" data-vr-desk-open="1">🏛️ 회의실 열기</button>'
      + '<button type="button" class="vr-ping-x" data-vr-ping-close="1" aria-label="닫기">✕</button>';
    el.hidden = false; el.classList.add('on');
    clearTimeout(VR.pingT);
    VR.pingT = setTimeout(function () { el.classList.remove('on'); setTimeout(function () { el.hidden = true; }, 260); }, 12000);
  }
  function vrPingClose() {
    var el = document.getElementById('vrPing');
    if (el) { el.classList.remove('on'); el.hidden = true; }
  }
  function vrDeskOpen() {
    try { if (typeof meetEnter === 'function') meetEnter(); } catch (e) {}
    vrDeskShow();
  }
  function vrDeskShow() {
    var el = document.getElementById('vrDesk');
    if (!el) return;
    el.hidden = false;
    vrDeskPaint();
    vrPingClose();
  }
  function vrDeskHide() {
    var el = document.getElementById('vrDesk');
    if (el) el.hidden = true;
  }
  function vrDeskPaint() {
    var el = document.getElementById('vrDesk');
    if (!el || el.hidden) return;
    var list = document.getElementById('vrDeskList');
    var cnt = document.getElementById('vrDeskCnt');
    var open = (VR.inbox || []).filter(function (x) { return !x.done; });
    if (cnt) cnt.textContent = open.length + '건';
    if (!list) return;
    if (!(VR.inbox || []).length) { list.innerHTML = '<div class="vrd-empty">아직 방문 손님이 없습니다 — 손님이 질문하면 여기로 옵니다.</div>'; return; }
    list.innerHTML = VR.inbox.slice().reverse().map(function (x) {
      return '<div class="vrd-i' + (x.done ? ' done' : '') + '" data-vrd-item="' + escAttr(x.id) + '">'
        + '<div class="vrd-top"><b>👤 ' + esc(x.from) + '</b><span>' + esc(x.company || '미창업') + ' · ' + esc(x.room) + '</span>'
        + (x.done ? '<i>✅ 답장 완료</i>' : '') + '</div>'
        + '<div class="vrd-q">' + esc(x.q) + '</div>'
        + (x.a ? '<div class="vrd-a"><b>내 답장</b>' + esc(x.a) + '</div>' : '')
        + (x.done ? '' : '<div class="vrd-form"><input type="text" maxlength="120" data-vrd-in="' + escAttr(x.id) + '" placeholder="손님 질문에 답장 — 손님 화면에 바로 표시됩니다">'
          + '<button type="button" data-vrd-send="' + escAttr(x.id) + '">답장</button></div>')
        + '</div>';
    }).join('');
  }
  function vrDeskReply(id) {
    var x = (VR.inbox || []).filter(function (y) { return y.id === id; })[0];
    if (!x) return;
    var inp = document.querySelector('[data-vrd-in="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
    var txt = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!txt) { hqToast('답장 내용을 적어 주세요', 'warn'); return; }
    try {
      if (hqBadWordCheck(txt).blocked) { hqToast('🛡️ 욕설·비방이 담긴 답장은 보낼 수 없어요', 'warn'); return; }
    } catch (e) {}
    x.a = txt; x.done = 1;
    vrPost('visit_reply', { rid: id, to: x.from, from: vrMe(), a: txt, at: Date.now() });
    vrDeskPaint();
    hqToast('💬 ' + x.from + ' 님에게 답장을 보냈습니다', 'ok');
  }

  /* ── 서버에 남은 방문 질문/답장 불러오기 (다시 접속해도 이어짐) ─────────── */
  function vrFetchThread(host) {
    if (typeof hqRestGet !== 'function' || typeof LIVE_ROOM === 'undefined') return;
    hqRestGet('/rest/v1/hq_messages?select=id,sender,role,text,created_at&room=eq.' + encodeURIComponent(LIVE_ROOM)
      + '&role=in.(visit_ping,visit_reply)&order=created_at.desc&limit=60')
      .then(function (rows) {
        if (!Array.isArray(rows)) return;
        var me = vrMe(), pings = {}, replies = [];
        rows.forEach(function (row) {
          var p = null; try { p = JSON.parse(String(row.text || '')); } catch (e) { return; }
          if (!p) return;
          if (row.role === 'visit_reply') replies.push({ p: p, id: row.id });
          else if (p.from === me && p.to === host) pings[p.id] = p;
        });
        var changed = false;
        Object.keys(pings).forEach(function (id) {
          var cur = (VR.log[host] || []).filter(function (x) { return x.id === id; })[0];
          if (cur) return;
          /* 지난 방문(창을 새로 열기 전) 기록은 이번 방문 카운터에 넣지 않는다 */
          var it = { id: id, q: pings[id].q, t: '', by: me, mine: true, st: 'done', a: '', who: '🏛️ 지난 방문 기록' };
          VR.log[host] = (VR.log[host] || []).concat([it]);
          changed = true;
        });
        replies.forEach(function (x) {
          if (x.p.to !== me && !isMeName(x.p.to)) return;
          (VR.log[host] || []).forEach(function (it) { if (it.id === x.p.rid && !it.a) { vrApplyReply(it, x.p); changed = true; } });
        });
        if (changed) vrPaint();
      }).catch(function () {});
  }
  function vrFetchInbox() {
    if (typeof hqRestGet !== 'function' || typeof LIVE_ROOM === 'undefined') return;
    var me = vrMe();
    if (!me) return;
    hqRestGet('/rest/v1/hq_messages?select=id,sender,role,text,created_at&room=eq.' + encodeURIComponent(LIVE_ROOM)
      + '&role=in.(visit_ping,visit_reply)&order=created_at.desc&limit=40')
      .then(function (rows) {
        if (!Array.isArray(rows)) return;
        var replied = {};
        rows.forEach(function (row) {
          var p = null; try { p = JSON.parse(String(row.text || '')); } catch (e) { return; }
          if (!p) return;
          if (row.role === 'visit_reply') replied[p.rid] = 1;
        });
        var fresh = [];
        rows.forEach(function (row) {
          if (row.role !== 'visit_ping') return;
          var p = null; try { p = JSON.parse(String(row.text || '')); } catch (e) { return; }
          if (!p || p.to !== me || p.from === me) return;
          if (replied[p.id]) return;
          if ((VR.inbox || []).some(function (x) { return x.id === p.id; })) return;
          fresh.push(p);
        });
        if (fresh.length) {
          fresh.reverse().forEach(function (p) { vrInboxPush(p); });
          hqToast('🚪 안 읽은 방문 손님 질문 ' + fresh.length + '건 — 🏛️ 회의실 열기로 확인하세요', 'ok');
        }
      }).catch(function () {});
  }

  /* ── 이벤트 위임 · 부팅 ───────────────────────────────────────────────── */
  (window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
    try { HQ_ROOMS = HQ_ROOMS || {}; HQ_ROOMS.vroom = 'vrModal'; } catch (e) {}
    try { window.__HQ_VR = { body: vrMailBody, josa: vrJosa, secOf: vrSecOf }; } catch (e0) {}
    VR = { host: '', tab: 'meet', session: '', q: {}, log: {}, pend: {}, inbox: [], seen: {}, timer: {}, pingT: null, join: false };
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var go = t.closest('[data-vr-open]');
      if (go) {
        e.preventDefault();
        var p = String(go.getAttribute('data-vr-open') || '').split('|');
        vrOpen(p[0], p[1] || 'meet');
        return;
      }
      var tb = t.closest('[data-vr-tab]');
      if (tb) { e.preventDefault(); vrTab(tb.getAttribute('data-vr-tab')); return; }
      /* 👥 전략실 팀원 합석 토글 */
      if (t.closest('[data-vr-join]')) { e.preventDefault(); VR.join = !VR.join; vrPaint(); return; }
      if (t.closest('[data-vr-close]') || t.closest('#vrModal .hq-x')) { e.preventDefault(); vrClose(); return; }
      if (t.closest('[data-vr-send]')) { e.preventDefault(); vrAsk(); return; }
      if (t.closest('[data-vr-desk-open]')) { e.preventDefault(); vrDeskOpen(); return; }
      if (t.closest('[data-vr-desk-close]')) { e.preventDefault(); vrDeskHide(); return; }
      if (t.closest('[data-vr-ping-close]')) { e.preventDefault(); vrPingClose(); return; }
      var ds = t.closest('[data-vrd-send]');
      if (ds) { e.preventDefault(); vrDeskReply(ds.getAttribute('data-vrd-send')); return; }
      /* 👨 남성용 · 👩 여성용 · 🤝 공용 — 상점·옷장 성별 필터 탭 (#35189·#35201) */
      var sf = t.closest('[data-sexfilter]');
      if (sf) {
        e.preventDefault();
        var sp = String(sf.getAttribute('data-sexfilter') || '').split(':');
        if (typeof SEX_FILTER !== 'object' || !SEX_FILTER) SEX_FILTER = {};
        SEX_FILTER[sp[0]] = sp[1] || 'all';
        if (String(sp[0]).indexOf('ward') === 0) { try { paintWardGrid(); } catch (e1) {} }
        else { try { paintShop(); } catch (e2) {} }
        return;
      }
    });
    document.addEventListener('keydown', function (e) {
      if (!e || e.key !== 'Enter' || e.isComposing) return;
      var t = e.target;
      if (!t || !t.id) return;
      if (t.id === 'vrQIn') { e.preventDefault(); vrAsk(); return; }
      if (t.getAttribute && t.getAttribute('data-vrd-in')) { e.preventDefault(); vrDeskReply(t.getAttribute('data-vrd-in')); return; }
    });
    document.addEventListener('keyup', function (e) {
      if (e && e.key === 'Escape') { var m = document.getElementById('vrModal'); if (m && m.classList.contains('open')) vrClose(); }
    });
    /* 부팅 후 — 내 앞으로 온 방문 질문이 서버에 남아 있으면 알린다 */
    setTimeout(function () { try { vrFetchInbox(); } catch (e) {} }, 6200);
    /* 대표 답장 대기 타이머가 남아 있지 않게 페이지를 떠날 때 정리 */
    window.addEventListener('pagehide', function () {
      try { Object.keys((VR && VR.timer) || {}).forEach(function (k) { if (VR.timer[k]) clearTimeout(VR.timer[k]); }); } catch (e) {}
    });
  });
