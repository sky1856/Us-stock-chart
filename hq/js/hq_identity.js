/* ChoKo QUANT 가상사옥 — hq_identity
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   임직원 명단 · 이름/직함/호칭 규칙 · 게스트 고유번호
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 임직원 ───────────────────────────────────────────────────────── */
    var PEOPLE;

  /* ══ 🪪 캐릭터 이름 길이 = 5자 (2026-12-02 회장님 지시) ═══════════════════
     · 입장 배너 · 게스트 라운지 · 게스트 초대 · 이름 변경이 모두 이 한 곳을 본다.
     · 임직원 이름(초코 2 · 수석 고문 5 · QA 팀장 5 · 개발팀장 4 · 운영팀장 4 · 디자이너 4)과
       자동 생성 게스트 번호(게스트1 ~ 게스트99 = 5자)도 모두 5자 이내다. */
    var HQ_NAME_MAX;
  function hqNameMax() { return HQ_NAME_MAX; }
  function hqNameTrim(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function hqNameClean(v) { return hqNameTrim(v).slice(0, HQ_NAME_MAX); }
  function hqNameLong(v) { return hqNameTrim(v).length > HQ_NAME_MAX; }
  function hqNameRuleText() { return '이름은 ' + HQ_NAME_MAX + '자까지 쓸 수 있어요 (예: 김철수)'; }

  /* ── 이름 표기 규칙 — 이름은 순수 이름(박지훈)만, 직급(회장)은 배지로만 ─────
     · 회장님 지시: "이름만 남겨야 · 그럼 회의실도 수정"
     · 예전에 저장된 '박지훈 회장' 표기(hq_wallets·hq_messages)는 '박지훈'으로 읽어
       같은 사람으로 취급한다 — 잔액·수익·발언이 끊기지 않게. */
  /* 🪪 내 이름 — 저장된 이름이 있으면 그대로, 없으면 '게스트'. 기본값 '박지훈' 을 없앤 이유:
     이름 없이 들어온 게스트가 회장 행(hq_wallets '박지훈')을 덮어쓰던 P0-2 버그.
     실제 게스트 번호(게스트1·게스트2…)는 ensureGuestName() 이 서버 목록을 보고 붙인다. */
    var MY_NAME, MY_ROLE;
  /* ══ 🎖️ 직함 규칙 (2026-11-30 회장님 지시 #28426 — "회장은 나만 써야지") ══════════
     · '회장'은 오직 회장 본인 브라우저(chairPass — 메인 슬롯 + PIN 인증·회장 지갑·이름 '박지훈')만.
     · 그 밖의 참가자는 미창업 '사원', 창업 후 '대표'만 쓴다. 배지·명패·아바타 이니셜이 '회장'/'박'을
       상속받는 D1 4중 불일치(김철수인데 배지 회장·이니셜 박)를 여기 한 곳에서 막는다. ····· */
  function isChairUser() { try { return !!chairPass(); } catch (e) { return false; } }
  function myRoleLabel() {
    try { if (isChairUser()) return '회장'; } catch (e) {}
    /* 2026-12-01 #32505 — 회장 본인 기기(관리자 인증 이력 · 관리자 모드 ON · 이름 '박지훈')는
       화면·AI 호칭 어디서든 '회장'. (아이폰에서 이름이 '게스트1'로 남아 '박지훈 사원님'이 되던 문제) */
    try { if (adminMode() || admKnownDevice() || hqChairQuick()) return '회장'; } catch (e) {}
    try { if (SHOP && SHOP.company) return '대표'; } catch (e) {}
    return '사원';
  }
  function myInitial() { try { return String(MY_NAME || '나').charAt(0) || '나'; } catch (e) { return '나'; } }
  /* ══ 🗣️ 호칭 규칙 (2026-11-30 회장님 지시 #30892 · #30906) ═══════════════════
     · '회장님'은 박지훈 회장님 한 사람에게만 쓴다.
     · 게스트에게는 절대 '회장님'이라 부르지 않고 **'{이름} {직급}님'** (예: '윤성 사원님', '정우 대표님').
     · 프론트 문구(입력창·자동 답장 템플릿)와 hq-ai 프롬프트가 같은 규칙을 본다. */
  function hqChairName() { return '박지훈'; }
  function hqChairQuick() {
    try { if (localStorage.getItem('ckq-admin-pin-hash')) return true; } catch (e) {}
    var n = '';
    try { n = localStorage.getItem('ckq.my.name') || ''; } catch (e) { n = ''; }
    return /^박지훈$/.test(String(n).trim());
  }
  function hqChair() {
    try { if (isChairUser()) return true; } catch (e) {}
    /* 2026-12-01 #32505 — 회장 본인 기기면 게스트 호칭·'사원님'을 쓰지 않는다 */
    try { if (adminMode() || admKnownDevice()) return true; } catch (e) {}
    try { return hqChairQuick(); } catch (e2) { return false; }
  }
  function hqRankOf() {
    try { return String(myRoleLabel() || '사원'); } catch (e) { return '사원'; }
  }
  /* ══ 🎖️ 지금 이 순간의 직함 — 저장값(LIVE.myRole)이 아니라 매번 다시 계산한다 ═════
     2026-12-01 회장님 제보 #35733 "대회의실 대화방에서 나를 사원으로 인식"
     · 부팅 직후 LIVE.myRole 은 아직 '사원'이거나, 이름이 서버에서 되살아나기 전 값일 수 있다.
     · 대화방 전송·접속자 목록·AI 호칭은 이 함수 하나를 본다(회장 본인 = 무조건 '회장'). */
  function hqRoleNow() {
    try {
      if (isChairUser()) return '회장';
    } catch (e) {}
    try { if (typeof adminMode === 'function' && adminMode()) return '회장'; } catch (e) {}
    try { if (typeof admKnownDevice === 'function' && admKnownDevice()) return '회장'; } catch (e) {}
    try { if (hqChairQuick()) return '회장'; } catch (e) {}
    try { if (isMeName(lbName())) return '회장'; } catch (e) {}
    try { if (SHOP && SHOP.company) return '대표'; } catch (e) {}
    return '사원';
  }
  /* 🗣️ AI 답변 속 호칭 보정 — 회장 본인에게 '사원님'이라 부르면 '회장님'으로 바로잡는다 */
  function hqFixCallout(t) {
    var s = String(t == null ? '' : t);
    if (!s) return s;
    try { if (!hqChair()) return s; } catch (e) { return s; }
    return s.replace(/박지훈\s*사원님/g, '박지훈 회장님')
            .replace(/^사원님/g, '회장님')
            .replace(/([,.!?\n]\s*)사원님/g, '$1회장님');
  }
  function hqHonorName() {
    if (hqChair()) return '회장님';
    var nm = '';
    try { nm = lbName(); } catch (e) { nm = MY_NAME; }
    nm = String(nm || '').replace(/\s+/g, ' ').trim();
    if (!nm || nm === '게스트' || isGuestName(nm)) nm = nm && nm !== '게스트' ? nm : '게스트';
    var rk = hqRankOf();
    return nm + ' ' + rk + '님';
  }
  /* 문구 안의 '회장님'을 지금 보는 사람에 맞게 바꾼다(게스트는 '이름 직급님') */
  function hqTone(t) {
    var str = String(t == null ? '' : t);
    if (!str || hqChair()) return str;
    return str.split('회장님').join(hqHonorName());
  }
  /* 임직원 표(PEOPLE)의 'me' 행이 정적 '박지훈 · 회장 · 박' 으로 굳어 있으면 곳곳에 생기는 불일치를
     한 번에 끊는다 — 내 이름·이니셜로 맞춘다(직함은 paintMyIdentity 가 쓴다). */
  
    var LEGACY_ME_RE;
  function normName(n) {
    var s = String(n == null ? '' : n).replace(/\s+/g, ' ').trim();
    /* 옛 표기 '박지훈 회장' 은 언제나 '박지훈' — 게스트(게스트3 등)가 이 이름으로 바뀌면 안 된다 */
    return LEGACY_ME_RE.test(s) ? '박지훈' : s;
  }
  function isMeName(n) {
    return /^박지훈(\s*회장)?$/.test(String(n == null ? '' : n).replace(/\s+/g, ' ').trim());
  }
  /* ══ 🏛️ 2026-11-30 회장님 지시(#28204) — 회장(개발자 테스트) 계정은 공유 순위·방문에서 뺀다 ══
     · '박지훈'(옛 표기 '박지훈 회장') · rank/role '회장' · isChairman 인 행은
       실시간 자산 순위·전체 순위·회사 방문·시즌 챔피언·명예의 전당 집계에서 제외한다.
     · 회장 본인 브라우저의 지갑·상점·사무실·내 회의실·퀘스트 기능은 그대로 (표시만 빠진다).
     · 초코 대표 등 AI 임직원(NPC)은 그대로 순위에 남는다. */
    var CHAIR_ROW_NAMES;
  function isChairRow(r) {
    if (!r) return false;
    if (r.isChairman === true || r.is_chairman === true) return true;
    var rk = String(r.rank == null ? '' : r.rank).replace(/\s+/g, '');
    if (rk === '회장' || rk === '의장') return true;
    var nm = String(r.name == null ? '' : r.name).replace(/\s+/g, ' ').trim();
    return CHAIR_ROW_NAMES[nm] === 1;
  }
  /* 순위·방문 집계용 행 목록 — 회장 행은 통째로 빠진다(등수 다시 매김) */
  function lbRankRows(rows) {
    return (rows || []).filter(function (r) { return !isChairRow(r); });
  }
  /* ══ 🪪 게스트 고유 번호 (2026-11-30 회장님 결정) ══════════════════
     · 이름을 정하지 않고 들어온 사람은 '박지훈'/'게스트' 가 아니라 '게스트1', '게스트2', … 순번을 받는다.
     · 서버(hq_wallets)에 이미 있는 게스트N 과 겹치지 않는 다음 번호를 쓰고,
       서버 목록을 받기 전(오프라인)에는 임시 번호로 시작했다가 확인되면 빈 번호로 조정한다.
     · 피클 ID 는 2026-12-01 전부 제거했다 — 입장은 이름 + 캐릭터뿐이다. */
    var GUEST_SELF_KEY;
  function guestNo(n) { var m = /^게스트\s*(\d{1,3})$/.exec(String(n == null ? '' : n).trim()); return m ? Number(m[1]) : 0; }
  function isGuestName(n) { return guestNo(n) > 0; }
  function guestSelf() {
    try { var o = JSON.parse(localStorage.getItem(GUEST_SELF_KEY) || 'null'); return (o && typeof o === 'object') ? o : null; } catch (e) { return null; }
  }
  function guestSelfSave(o) {
    try { if (o) localStorage.setItem(GUEST_SELF_KEY, JSON.stringify(o)); else localStorage.removeItem(GUEST_SELF_KEY); } catch (e) {}
  }
  function guestTakenNos() {
    var used = {};
    try { (LB && Array.isArray(LB.rows) ? LB.rows : []).forEach(function (r) { var g = guestNo(r && r.name); if (g) used[g] = 1; }); } catch (e) {}
    return used;
  }
  function nextGuestName() {
    var used = guestTakenNos(), i = 1;
    while (used[i]) i++;
    return '게스트' + i;
  }
  /* 2026-12-01 회장님 지시 — 피클 ID 입력·표시는 전부 제거했다. 입장은 이름 + 캐릭터만. */
  /* 🛡️ 회장('박지훈') 본인 브라우저 판별 — ① 관리자 PIN 을 바꿔 둔 기록 ② **실제로 오래 플레이한 지갑**.
     · 2026-11-30 사고 교훈: '회사가 있거나 팀원이 있으면 회장' 은 너무 느슨했다(게스트도 금방 회사를 세운다).
       → 수익·일급 누적·예금·보유 아이템처럼 '쌓인 규모'로만 판별한다. 게스트 지갑(10,000 G)은 절대 통과하지 않는다. */
  function looksLikeOwner() {
    try {
      if (localStorage.getItem('ckq-admin-pin-hash')) return true;   /* PIN 을 직접 바꾼 브라우저 = 회장 */
    } catch (e) {}
    /* 👑 2026-12-01 회장님 지시(#32754·#32883) — 로고 2연속 클릭 → PIN 으로 한 번 인증한 기기
       (ckq.adm.known=1)는 재접속 때마다 회장 본인으로 인정한다.
       예전에는 이 기기가 회장 지갑(수익·보유) 조건을 못 채우면 '게스트1/2'로 되돌아갔다. */
    try { if (typeof admKnownDevice === 'function' && admKnownDevice()) return true; } catch (e) {}
    var o = null;
    try { o = shopLoad(); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') return false;
    var nm = String(o.name || '');
    if (nm !== '박지훈' && !/회장/.test(nm)) return false;
    var owned = Object.keys(o.owned || {}).length;
    return Math.abs(hqNum(o.prize)) >= 10000 || hqNum(o.earn) >= 1000
      || (o.bank && hqNum(o.bank.dep) >= 1000) || owned >= 5
      || (Array.isArray(o.crew) && o.crew.length >= 3)
      || (Array.isArray(o.people) && o.people.length >= 3);
  }
  /* 회장 본인으로 확정 — 관리자 PIN 을 통과했을 때 호출한다 */
  function setOwnerName() {
    MY_NAME = '박지훈';
    try { localStorage.setItem('ckq.my.name', '박지훈'); } catch (e) {}
    try { localStorage.removeItem('ckq.my.name.skip'); } catch (e) {}
    guestSelfSave(null);
    try { if (typeof LIVE !== 'undefined') LIVE.myName = '박지훈'; } catch (e) {}
    try { SHOP.name = '박지훈'; shopSave(); } catch (e) {}
    try { lbPush(true); } catch (e) {}
    try { paintGrRoom(); } catch (e) {}
  }
  /* 🪪 #31819 — "이름이 왜 계속 게스트냐"
     · 관리자 모드가 켜지는 순간(메인 캐릭터) 이 브라우저의 이름을 회장 본인 '박지훈'으로 되돌린다.
       옛 테스트 이름('게스트1' 등)이 localStorage 에 남아 있어도 ON 하자마자 '박지훈 회장'으로 보인다.
     · 보조 캐릭터 슬롯은 setAdminMode 가 먼저 막으므로 여기까지 오지 않는다.
     · 화면(이름·이니셜·아바타·지갑 이름)을 한 번에 다시 칠한다. */
  function restoreOwnerName() {
    var cur = '';
    try { cur = localStorage.getItem('ckq.my.name') || ''; } catch (e) { cur = ''; }
    if (isMeName(cur) && isMeName(MY_NAME)) return false;      /* 이미 회장 본인 이름 */
    MY_NAME = '박지훈';
    try { localStorage.setItem('ckq.my.name', '박지훈'); } catch (e) {}
    try { localStorage.removeItem('ckq.my.name.skip'); } catch (e) {}
    try { guestSelfSave(null); } catch (e) {}
    try { if (typeof LIVE !== 'undefined') LIVE.myName = '박지훈'; } catch (e) {}
    try { SHOP.name = '박지훈'; shopSave(); } catch (e) {}
    try { PEOPLE.me.name = '박지훈'; PEOPLE.me.mono = '박'; } catch (e) {}
    /* 상석 좌석(SEATS)은 화면을 만들 때 이름을 복사해 두므로, 여기서도 함께 바꿔야
       명패·좌석 이름이 옛 테스트 이름('게스트1')으로 남지 않는다. */
    try {
      if (typeof SEATS !== 'undefined' && SEATS) {
        SEATS.forEach(function (st) {
          if (st && st.boss) { st.name = '박지훈'; st.short = '박지훈'; st.mono = '박'; }
        });
      }
    } catch (e) {}
    try { paintMyIdentity(); } catch (e) {}
    try { paintGrRoom(); } catch (e) {}
    try { if (typeof paintWalletHead === 'function') paintWalletHead(); } catch (e) {}
    /* 좌석·명패 DOM 은 buildSeats() 가 SEATS 를 복사해 만들므로, 이름을 바꾼 뒤 한 번 다시 세운다 */
    try { if (typeof buildSeats === 'function') buildSeats(); } catch (e) {}
    try { if (typeof render3D === 'function' && typeof mode !== 'undefined' && mode === '3d') render3D(); } catch (e) {}
    return true;
  }
  
  /* 이 브라우저의 이름을 정한다 — 저장된 이름 > 회장 본인 > 게스트N */
  function ensureGuestName() {
    var saved = '';
    try { saved = localStorage.getItem('ckq.my.name') || ''; } catch (e) {}
    if (saved) {
      /* 🛡️ 이름만 '박지훈'으로 저장돼 있고 회장 지갑이 아니면(게스트가 적어 둔 경우) 회장으로 행세하지 않는다.
         게스트 번호로 되돌려 순위표·서버 행이 회장과 섞이지 않게 한다. */
      if (isMeName(saved) && !looksLikeOwner()) {
        var gn = nextGuestName();
        guestSelfSave({ name: gn, provisional: true, at: new Date().toISOString() });
        try { localStorage.setItem('ckq.my.name', gn); } catch (e) {}
        return gn;
      }
      guestSelfSave(null); return saved;
    }
    if (looksLikeOwner()) { try { localStorage.setItem('ckq.my.name', '박지훈'); } catch (e) {} return '박지훈'; }
    var self = guestSelf();
    if (self && self.name && guestNo(self.name)) return self.name;
    var nm = nextGuestName();
    guestSelfSave({ name: nm, provisional: true, at: new Date().toISOString() });
    return nm;
  }
  /* 서버 순위표를 받은 뒤 — 임시 게스트 번호가 남의 번호와 겹쳤으면 다음 빈 번호로 조정 */
  function resolveGuestName() {
    var me = lbName();
    if (!isGuestName(me)) return;
    var self = guestSelf();
    if (!self || !self.name || !self.provisional) return;
    if (LB.pushedAt) return;                       /* 이미 내 행을 올렸으면 내 번호다 */
    var hit = (LB.rows || []).some(function (r) { return String(r && r.name) === me; });
    if (!hit) {
      guestSelfSave({ name: me, provisional: false, at: new Date().toISOString() });
      try { lbPush(true); } catch (e) {}
      return;
    }
    /* 같은 번호가 서버에 이미 있다 = 다른 사람 번호 → 빈 번호로 다시 */
    var nm = nextGuestName();
    if (nm === me) return;
    MY_NAME = nm;
    try { if (typeof LIVE !== 'undefined') LIVE.myName = nm; } catch (e) {}
    try { SHOP.name = nm; shopSave(); } catch (e) {}
    guestSelfSave({ name: nm, provisional: true, at: new Date().toISOString() });
    try { lbPush(true); } catch (e) {}
    try { hqToast('🪪 게스트 번호가 겹쳐 ' + nm + '(으)로 정리했습니다', 'ok'); } catch (e) {}
  }



  /* ── 🎭 고정 임직원 6명의 **공식 초상화 한 기준** (2026-12-05 회장님 지시) ─────────
     초코 · 수석 고문 · 개발팀장 · 운영팀장 · QA 팀장 · 디자이너는 어느 목록(관리자 창 · 순위표 ·
     회사방문 · 지금 발언 · 무대)에서든 각자 다른 게스트 룩(왕관 드레스 등)이 아니라 **같은 공식 사진**을 쓴다.
     · 초코 = 최신 분홍 프로필(CHOKO_PINK.thumb) · 나머지 다섯 = PEOPLE[].img(assets/bank/*.jpeg)
     · 이름이 다르면 '' 을 돌려주고, 부르는 쪽이 기존 룩 사진으로 폴백한다. */
  /* Display only: preserve persisted staff names, stock records and ranking keys. */
  function hqDisplayPersonName(nm) {
    var value = String(nm == null ? '' : nm);
    if (value.trim() === '닷(시뮬)') return '닷';
    return /^(?:QA\s*팀장|ChatGPT\s*\((?:Dot|닷)\))(?:님)?$/i.test(value.trim())
      ? '닷(GPT)' : value;
  }
  function mountHqAdminDisplayAliases() {
    var host = document.querySelector('[data-adm-char-list]');
    if (!host || typeof MutationObserver !== 'function') return;
    function paint() {
      host.querySelectorAll('.cm-nm > b').forEach(function (node) {
        var current = node.textContent, display = hqDisplayPersonName(current);
        if (current !== display) node.textContent = display;
      });
    }
    new MutationObserver(paint).observe(host,{childList:true,subtree:true});
    paint();
  }
  document.addEventListener('DOMContentLoaded', mountHqAdminDisplayAliases, {once:true});
  function hqFaceSrc(nm) {
    var n = String(nm == null ? '' : nm).trim();
    if (!n) return '';
    try { var pk = (typeof chokoPinkSrc === 'function') ? chokoPinkSrc(n, 'thumb') : ''; if (pk) return pk; } catch (e0) {}
    try {
      for (var k in PEOPLE) {
        var p = PEOPLE[k];
        if (!p || p.guest) continue;
        if (String(p.name) === n && p.img && ASSETS[p.img]) return ASSETS[p.img];
      }
    } catch (e1) {}
    return '';
  }
  function hqFaceIsStaff(nm) { return !!hqFaceSrc(nm) && String(nm || '').trim() !== ''; }

/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  PEOPLE = {
    me:      { name: '박지훈', role: '회장', accent: '#F6CD7A', mono: '박' },
    choko:   { name: '초코', role: '대표 · 총괄', accent: '#7FD1FF', img: 'choko-pink-thumb' },
    advisor: { name: '수석 고문', role: '월가 퀀트 자문', accent: '#E7CC8E', img: 'advisor' },
    designer:{ name: '디자이너', role: '전담 UI/UX', accent: '#FF8CA6', img: 'designer' },
    qa:      { name: 'QA 팀장', role: '전담 품질 검수', accent: '#A98BFF', img: 'qa' },
    dev:     { name: '개발팀장', role: '수석 개발', accent: '#5FE3C9', img: 'dev' },
    ops:     { name: '운영팀장', role: '상점·리그·스카웃 총괄', accent: '#7FE0FF', img: 'ops' },
    alba1:   { name: '알바 1호', role: '모바일 생초보', accent: '#FFB37A', img: 'alba1' },
    alba2:   { name: '알바 2호', role: 'PC 데이터', accent: '#8FD9FF', img: 'alba2' },
    alba3:   { name: '알바 3호', role: '스윙 실전', accent: '#C7F08A', img: 'alba3' }
  };
  MY_NAME = (function () { try { return localStorage.getItem('ckq.my.name') || '게스트'; } catch (e) { return '게스트'; } })(); MY_ROLE = '회장';
try { PEOPLE.me.name = MY_NAME; PEOPLE.me.mono = myInitial(); PEOPLE.me.role = ''; } catch (e) {}
  LEGACY_ME_RE = /^박지훈\s*회장$/;
  CHAIR_ROW_NAMES = { '박지훈': 1, '박지훈 회장': 1 };
  GUEST_SELF_KEY = 'ckq.guest.self';
  HQ_NAME_MAX = 5;
try { window.restoreOwnerName = restoreOwnerName; } catch (e) {}
});
