/* ChoKo QUANT 가상사옥 — hq_crew
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   리그 · 직급 · AI 팀원 15종 · 실적/충성 · 운용액 · 이력서 · 모닝 리포트
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ══ 🏆 리그 · 직급 · 🎓 퀴즈 · 👥 AI 팀원 · 🏛️ 사무실 · 🗑️ 캐릭터 삭제 ═══════
     · 직급은 **총수익금(pnl = 퀴즈·직급 일급·AI 팀원 운용·배틀 수입 − 초기화 차감)** 기준이라
       상점에서 옷을 사도 강등되지 않는다. (회장만 고정)
     · hq_wallets(name PK)와 실시간 순위를 맞추고, 잔액 수정은 관리자만. */
    var TIERS;
  function tierOf(pnl) {
    var v = hqNum(pnl);
    for (var i = 0; i < TIERS.length; i++) if (v >= TIERS[i][0]) return TIERS[i][1];
    return '사원';
  }
  function tierFixed(name) {
    var n = String(name || '');
    /* 🛠️ P0-2 — 게스트 고유 번호(게스트1·게스트2…)는 절대 고정 직급이 아니다.
       이름 사다리(사원~부사장)를 그대로 타고 일급 25 G/일부터 정상 지급된다. */
    if (isGuestName(n)) return '';
    if (/박지훈/.test(n)) return '회장';
    return '';
  }
  /* ── 직급 — 회장만 고정, 실제 회사(company)가 있으면 무조건 '대표',
     나머지는 운용 손익(pnl) 사다리(사원~부사장). 일급·퀴즈·이자는 승진에 쓰지 않는다. */
  function companyOf(name) {
    var nm = String(name == null ? '' : name);
    if (nm === lbName()) return String(SHOP.company || '');
    // The current game row is authoritative, including a deliberate empty company.
    // Staff portraits and historical rosters are not evidence of a founded company.
    var hit = rankOf(nm);
    return hit && hit.r ? String(hit.r.company || '') : '';
  }
  function nameTier(name, pnl, company) {
    var fix = tierFixed(name);
    if (fix) return fix;
    var c = (company == null) ? companyOf(name) : String(company || '');
    if (c) return '대표';
    return tierOf(pnl);
  }

  /* ── 👥 AI 팀원 (최대 5명 · 매일 1회 수입 정산) ─────────────────────── */
  /* 한 명이 굴리는 가상 자금(alloc) × 시장 등락 × 베타 = 그날 손익.
     · analyst: 추세·안정형(QQQ 1배) · scout: 스윙·공격형(QQQ 2배) · guard: 현금 4% + 헷지(0.35배) */
  /* 팀원 얼굴 — 신규 실사 초상화 8컷(20대 신입~40대 베테랑 · 여4·남4)과
     기존 게스트 의상 사진을 섞어 15종이 서로 다른 얼굴로 보이게 한다.
     · 각 팀원의 첫 얼굴(index 0)은 여성 8 / 남성 7 로 균형을 맞췄다. */
    var CREW_FACE;
  function crewFace(k, i) {
    var set = CREW_FACE[crewBaseKey(k)] || CREW_FACE.analyst;
    return ASSETS[set[(i || 0) % set.length]] || '';
  }
  /* 🖼️ 팀원 사진 단일 헬퍼 — 내 회사 목록 · 📄 이력서 · 면담/스카우트 · 방문이 모두 같은 사진을 쓴다.
     · x = 사람 id 또는 직종 키. 사람이면 그 사람의 photo 컷을, 아니면 i(기본 0) 컷을 쓴다.
     · 예전에는 이력서가 사람 id를 직종으로 착각해 analyst 사진으로 폴백 → 목록과 사진이 달랐다. */
  function crewFaceOf(x, i) {
    var p = personById(x);
    var k = p ? p.role : x;
    if (k && !CREW_FACE[k] && CREW_FACE[crewBaseKey(k)]) k = crewBaseKey(k);   /* 고레벨 라인업 → 원 직종 사진 */
    if (!k || !CREW_FACE[k]) { p = null; k = null; }
    if (!k) {
      var c = crewInfo(x) || crewByNm(x);      /* 직종 이름('추세 애널리스트')으로도 찾는다 */
      k = c ? c.k : null;
    }
    if (!k) return '';
    var set = CREW_FACE[k] || CREW_FACE.analyst;
    var idx = (p && p.photo != null) ? Math.abs(hqNum(p.photo)) : Math.abs(hqNum(i || 0));
    return ASSETS[set[idx % set.length]] || '';
  }
  function crewByNm(nm) { var o = null; CREW.forEach(function (c) { if (!o && String(c.nm) === String(nm)) o = c; }); return o; }
  function crewKeyOfName(nm) { var c = crewByNm(nm); return c ? c.k : ''; }
  /* 🔖 이름 해시 — 같은 이름이면 언제나 같은 사진 컷(사람 id가 없는 남의 회사용) */
  function crewHash(s) { var h = 0, t = String(s || ''); for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973; return h; }
  /* 내 회사에서 그 직종 첫 사람의 이름(없으면 '') — 팝업이 그 사람 사진을 고르게 */
  function minePersonNameOf(k) {
    var p = personById(k);                       /* 사람 id 로 불러도, 직종으로 불러도 같은 이름 */
    if (p) return personName(p);
    var ps = peopleOfRole(k) || [];
    return ps.length ? personName(ps[0]) : '';
  }
  /* 사람 id가 있으면 그 사람 컷, 없으면 이름 고정 컷 (같은 이름 = 같은 사진) */
  function crewPhotoOf(k, name, pid) {
    if (pid) return crewFaceOf(pid) || crewFaceByName(k, name);
    return crewFaceByName(k, name) || crewFaceOf(k);
  }
  function crewFaceByName(k, name) {
    var key = crewBaseKey(k) || k;
    var set = CREW_FACE[key] || CREW_FACE.analyst;
    var idx = name ? (crewHash(name) % set.length) : 0;
    return ASSETS[set[idx % set.length]] || '';
  }
  /* 🖼️ 인물 사진 **단일 창구** — 상점 · 이력서 · 팀구성 · 스카우트 · 회사 방문 · 면담 · 팝업이 모두 이 함수를 쓴다.
     · kind: 'crew'(AI 팀원) · 'sec'(전담 비서) · 'adv'(전략 고문)
     · 같은 사람은 어느 화면에서든 100% 같은 src — 비서 secImg(id) · 고문 advImg(id) · 팀원은 사람 고정 컷 */
  function personPhoto(kind, id, name) {
    var k = String(kind || '');
    if (k === 'sec') return secFace(id);
    if (k === 'adv') return advFace(id);
    if (k === 'crew') return (name ? crewFaceByName(id, name) : '') || crewFaceOf(id) || '';
    return '';
  }
  function personZoomKey(kind, id, name) {
    var k = String(kind || '');
    if (k === 'crew') return 'crew:' + String(id) + (name ? '|' + String(name) : '');
    return k + ':' + String(id);
  }
  /* 사진 + 클릭 팝업 한 벌 — 클래스·대체문구·폴백(이모지)만 주면 된다 */
  function personPhotoHTML(kind, id, name, o) {
    o = o || {};
    var src = o.src || personPhoto(kind, id, name);
    var cls = o.cls || '';
    if (!src) return o.fallback != null ? o.fallback : '';
    return '<span class="' + cls + ' pp-zoom" data-ck5zoom="' + escAttr(personZoomKey(kind, id, name)) + '"'
      + ' role="button" tabindex="0" title="' + escAttr(o.title || '전신 사진 · 등급 · 상세 보기') + '">'
      + '<img alt="' + escAttr(o.alt || '') + '"' + (o.lazy === false ? '' : ' loading="lazy"') + ' src="' + src + '">'
      + '</span>';
  }

  /* 그 직종 첫 사진의 성별 — 이름 풀을 남/여로 나눌 때 쓴다 */
  function crewFaceSex(k) {
    var set = CREW_FACE[crewBaseKey(k)] || CREW_FACE.analyst;
    return /^[cg]f-/.test(String(set[0])) ? 'f' : 'm';
  }
  /* ── AI 팀원 15종 전문가 라인업 (신입 3종 포함 · 매일 1회 정산) ────────
     · beta = 시장 등락에 대한 민감도(공격형일수록 큼, 가드·거시는 작음/방어)
     · alloc = 1명이 굴리는 가상 자금 · pay = 기본 일급 */
    var CREW;
  /* 시황 연동 — 차트분석기 스냅샷(QQQ 최근 종가 흐름)의 일간 등락
     🛠️ P0-7 (2026-11-30) — 시세가 과거 날짜(asOf)에 멈춰 있으면 그날 등락률을 **매일** 다시 더해
     AI 팀원 손익이 무한 복리로 불어나던 버그. asOf 가 오늘에서 3일을 넘기면 시장 반영을 멈춘다(0). */
    var MARKET_MAX_AGE;
  function marketAsOf() {
    try {
      var M = window.CKQ_MARKET || {};
      return String(M.asOf || (window.CKQ_WALL && window.CKQ_WALL.asOf) || '');
    } catch (e) { return ''; }
  }
  function marketAgeDays() {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(marketAsOf());
    if (!m) return -1;                                  /* 날짜를 모르면 신선도 판단 불가(막지 않는다) */
    var t = Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T00:00:00');
    if (!isFinite(t)) return -1;
    var d = (Date.parse(quizToday() + 'T00:00:00') - t) / 86400000;
    return isFinite(d) ? Math.round(d) : -1;
  }
  function marketFresh() { var d = marketAgeDays(); return d < 0 || d <= MARKET_MAX_AGE; }
  function marketChg() {
    if (!marketFresh()) return 0;
    var W = window.CKQ_MARKET || window.CKQ_WALL;
    if (W && W.qqq && W.qqq.chg != null) return Number(W.qqq.chg);
    if (W && Array.isArray(W.spark) && W.spark.length > 1) {
      var a = W.spark[W.spark.length - 2], b = W.spark[W.spark.length - 1];
      return a ? (b - a) / a : 0;
    }
    return 0;
  }
  /* 교본을 장착한 팀원은 그 기법이 '실제 하루 손익'에 반영된다.
     · 공포탐욕 역발상: 공포(≤30) 하락일엔 오히려 사서 손실을 이익으로 뒤집는다
     · ATR·켈리: 하락일 손실을 크게 줄인다(방어)
     · 돌파·파동·VCP·이평·일목: 상승·반등일 수익을 가속한다 */
  function bookMulOne(b, chg) {
    /* 8차 밸런스 — 교본 효과를 1.8배로 키웠다(수익 가속 + 손실 방어 모두).
       · 3권 상한도 1.45 → 2.6 으로 함께 올려 상한이 버프를 먹지 않게 했다. */
    var W = window.CKQ_WALL, score = (W && W.fg && W.fg.score != null) ? Number(W.fg.score) : null;
    if (b === 'fg') {
      if (score != null && score <= 30 && chg < 0) return -0.9;   /* 극단 공포 + 하락 = 역발상 매수 */
      return chg >= 0 ? 1.18 : 0.73;
    }
    if (b === 'atr' || b === 'kelly') return chg < 0 ? 0.19 : 1.14;
    if (b === 'ma' || b === 'ichimoku') return chg > 0 ? 1.32 : 0.82;
    if (b === 'volume' || b === 'vcp' || b === 'wb') return chg > 0 ? 1.40 : 0.86;
    if (b === 'elliott' || b === 'rsi') return chg > 0 ? 1.45 : 0.91;
    return 1.27;
  }
  /* 📘 최대 3권 합산 — 능력 보너스를 곱으로 쌓고 상한 +45%(1.45) · 방어 하한 0.4
     (역발상 교본이 만든 음수는 그대로 둔다 — 극단 공포 하락일 손실을 이익으로 뒤집는 효과) */
  /* 교본 표시용 — 지금 국면에서의 '노출 배수'(1 + 틸트). 부호와 무관하다. */
  function crewBookMul(k) {
    return Math.round((1 + crewBookTilt(booksOf(k), crewBull())) * 100) / 100;
  }
  /* 하락장 방어 — QQQ 가 200일선 아래면 팀원 운용을 45%만 노출(나머지는 자동 현금 대기) */
  function crewDefense() {
    var W = window.CKQ_WALL;
    if (!W || !W.qqq) return 1;
    var q = W.qqq, ma = Number(q.ma200), last = Number(q.last);
    if (!isFinite(ma) || !isFinite(last) || !ma) return 1;
    return last < ma ? 0.35 : 1;
  }
  function crewRegime() {
    var base = crewDefense() < 1 ? '🛡️ 하락장 방어(현금 65%)' : '📈 상승장 풀베팅';
    if (!marketFresh()) base += ' · ⏸️ 시세 ' + (marketAsOf() || '—') + ' 기준(오래되어 반영 중지)';
    return base;
  }
  function crewOneDay(c) {
    if (!c) return 0;
    if (c.strategy) return 0;       /* 🧭 전략 팀원 — 시장 등락 예측치 없음(실체결 정산만) */
    return crewAllocOf(c) * c.beta * marketChg() * crewCapture(booksOf(c.k))
      * (1 + furnProfit() / 100);   /* 지갑 연동 운용액 · 추세 캡처 · 가구 반영 (음수 가능) */
  }
  /* 성과 보수 — 2026-11-29 3차 ⑥
     · 신입·일반(Lv.1~2)은 0% — 기본 일급만 나간다.
     · 고경력·고레벨만 수익 난 날의 순이익에서 Lv.3 15% · Lv.5 18% · Lv.7+ 20% 를 뗀다. */
  function crewCommRate(p) {
    if (!p) return 0;
    var lv = personLv(p);
    if (lv >= 7) return 0.20;
    if (lv >= 5) return 0.18;
    if (lv >= 3) return 0.15;
    return 0;
  }
  function crewFeeOf(p, v) {
    var r = crewCommRate(p);
    return (hqNum(v) > 0 && r > 0) ? Math.round(hqNum(v) * r * 100) / 100 : 0;
  }
  function crewBonusFee(gross, parts) {
    if (parts && parts.length) {
      var f = 0;
      parts.forEach(function (x) { f += crewFeeOf(x.p, x.v); });
      return Math.round(f * 100) / 100;
    }
    return gross > 0 ? Math.round(gross * 0.15 * 100) / 100 : 0;
  }
  /* 카드·채용 확인창에 쓰는 성과 보수 문구 — 등급으로 미리 안내한다 */
  function crewCommText(c) {
    var g = hqNum(c && c.grade);
    if (g >= 7) return '성과 보수 20%';
    if (g >= 5) return '성과 보수 18%';
    if (g >= 3) return '성과 보수 15%';
    return '성과 보수 없음(고정 급여)';
  }
  /* QA 전용 훅 — ?qa3=1 로 열었을 때만 노출된다(일반 사용자 화면에는 아무 영향 없음) */
  
  function crewShield() { return crewHave('guard') > 0 ? 0.6 : 1; }   /* 가드가 있으면 하락일 손실 40% 감면 */
  function myLookKey() {
    var g = (typeof curModel === 'function') ? curModel() : null;
    var set = GUEST_PHOTOS[(g && g.sex === 'f') ? 'f' : 'm'] || GUEST_PHOTOS.m;
    return set[(g && g.fit) || 'black'] || '';
  }
  function crewCount() { return (SHOP.crew || []).length; }
  /* 레벨: 회사에서 번 누적 수익(양수 정산) 500마다 +1 · 최대 Lv.10
     · 운용 규모 +10%/Lv · 몸값 = 정가 × (1 + 0.2 × (Lv-1)) */
  function crewLevel(k) {
    var p = personById(k) || peopleOfRole(k)[0];
    if (p) return personLv(p);
    var xp = hqNum((SHOP.crewXp || {})[k]);
    return 1 + Math.min(4, Math.floor(xp / 500));
  }
  function crewValue(k) {
    var p = personById(k) || peopleOfRole(k)[0];
    if (p) return personValue(p);
    var c = crewInfo(k);
    if (!c) return 0;
    return Math.round(c.price * (1 + 0.2 * (crewLevel(k) - 1)));
  }
  function crewAlloc(k) {
    var c = crewInfo(k);
    if (!c) return 0;
    return c.alloc * (1 + 0.1 * (crewLevel(k) - 1));
  }
  function crewLoyal(k) {
    var p = personById(k);
    if (p) return Math.round(personLoyal(p));
    var ps = peopleOfRole(k);
    if (ps.length) {
      var sum = 0; ps.forEach(function (x) { sum += personLoyal(x); });
      return Math.round(sum / ps.length);
    }
    var v = (SHOP.loyal || {})[k];
    return (v == null) ? 80 : Math.max(0, Math.min(100, hqNum(v)));
  }
  function setLoyal(k, d) {
    var p0 = personById(k);
    if (p0) {
      setPersonLoyal(p0, d);
      return;
    }
    var ps0 = peopleOfRole(k);
    if (ps0.length) {
      ps0.forEach(function (x) { setPersonLoyal(x, d); });
      return;
    }
    SHOP.loyal = SHOP.loyal || {};
    SHOP.loyal[k] = Math.max(0, Math.min(100, crewLoyal(k) + d));
    /* P1 (2026-11-29) — 충성도는 면담·성과금·격려·사무실 보정에서 모두 바뀐다.
       바뀌는 즉시 저장하고 순위 서버(crew_stats)에도 올려, 새로고침해도 그대로 남게 한다. */
    shopSave();
    try { if (typeof lbPush === 'function') lbPush(false); } catch (e) {}
  }
  /* 팀원 직급 — 대표가 직접 승진/수정한다. 자동 승진은 하지 않는다(2026-11-29 회장님 지시).
     · 레벨이 오르면 그 레벨의 직급이 '해금'되고, 해금된 직급 중에서 대표가 직접 골라 승진시킨다.
     · Lv.1 사원 / Lv.2 선임 / Lv.3 책임 / Lv.4 수석 / Lv.5~6 팀장 / Lv.7~8 부서장 / Lv.9 실장 / Lv.10 MAX 부사장 */
    var CREW_RANKS;
    var CREW_RANK_LV;
    var CREW_RANK_RANGE;
  function rankNeedLv(r) { return hqNum(CREW_RANK_LV[r]) || 1; }
  function rankUnlocked(r, lv) { return hqNum(lv) >= rankNeedLv(r); }
  function rankForLv(lv) {
    var n = hqNum(lv);
    if (n >= 10) return '부사장';
    if (n >= 9) return '실장';
    if (n >= 7) return '부서장';
    if (n >= 5) return '팀장';
    if (n >= 4) return '수석';
    if (n >= 3) return '책임';
    if (n >= 2) return '선임';
    return '사원';
  }
  /* 레벨별 직급표 — 이력서·게임 설명서·내 회사 상단이 같은 표를 쓴다 */
  function rankTableHTML(cls) {
    return '<div class="rank-tbl' + (cls ? ' ' + cls : '') + '">'
      + '<b class="rank-tbl-h">🤖 AI 팀원 레벨별 직급 해금표 <em>내 직급과 다른 체계</em></b>'
      + CREW_RANKS.map(function (r) {
          return '<span class="rank-tbl-c"><i>' + esc(CREW_RANK_RANGE[r]) + '</i>' + esc(r) + '</span>';
        }).join('')
      + '<em>🤖 이 표는 <b>AI 팀원</b> 전용입니다 — <b>내 직급</b>(사원~부사장)은 <b>총수익</b>으로 자동 승진하고 퀴즈·일급은 총수익에 들어가지 않습니다. 팀원은 레벨이 오르면 직급이 <b>해금</b>되고 <b>대표가 직접</b> 지정하거나 고문 추천을 승인합니다(자동 승진 없음).</em>'
      + '</div>';
  }
  function crewRank(k) {
    var p = personById(k) || peopleOfRole(k)[0];
    if (p) return personRank(p);
    var v = (SHOP.rank || {})[k];
    if (v) return v;
    return rankForLv(crewLevel(k));
  }
  function loyalWord(v) { return v >= 85 ? '충성' : (v >= 60 ? '보통' : (v >= 40 ? '불만' : '이직 희망')); }
  /* 매일 1회 — 사무실 등급이 충성도에 영향(+높은 등급 / -단칸방) */
  function loyalOfficeTick() {
    if (!crewCount()) return;
    var g = myOfficeGrade(), d = g >= 7 ? 5 : (g >= 5 ? 4 : (g >= 4 ? 3 : (g <= 1 ? -2 : 0)));
    d += Math.round(furnLoyal() / 10);          /* 인테리어 가구 충성도 보너스(최대 +7/일) */
    try { d += charismaBonus().loyal; } catch (e) {}   /* ✨ 매력 — 팀 충성도 자연 방어 */
    /* 💞 부서 인연도 충성분 — 커플/황금 콤비는 하루 소폭(+1~2)만 쌓는다(폭주 방지) */
    crewPeople().forEach(function (p) {
      var dp = deptOfPerson(p), chem = dp ? deptChem(dp.id) : null;
      var add = d + (chem ? Math.min(2, Math.ceil(hqNum(chem.loyal) / 2)) : 0);
      if (add) setPersonLoyal(p, add);
    });
    shopSave();
  }
  /* 충성도 40% 미만 — 다른 대표들에게 이력서 투척(하루 1회) */
  function resumeTick() {
    if (!crewCount()) return;
    var today = quizToday();
    if (SHOP.cvDay === today) return;
    var low = CREW.filter(function (c) { return crewHave(c.k) > 0 && crewLoyal(c.k) < 40; });
    if (!low.length) return;
    SHOP.cvDay = today;
    shopSave();
    var c = low[0], me = lbName();
    var line = '[이력서 투척 · ' + c.em + ' ' + c.nm + '] ' + crewRank(c.k) + ' Lv.' + crewLevel(c.k) + ' ' + c.em + ' ' + c.nm
      + ' | 누적수익 ' + hqSigned((SHOP.crewPnl || {})[c.k]) + ' | 현재 일급 ' + hqGold(crewSalary(c.k))
      + ' | 전공: ' + c.skill + (booksOf(c.k).length ? ' + ' + bookOfName(c.k) : '') + ' | ' + me + ' 회사 충성도 ' + crewLoyal(c.k)
      + '% — 정가 ' + hqGold(crewValue(c.k)) + '에 프리미엄 없이 이적 가능합니다.';
    if (typeof liveInsertRow === 'function') liveInsertRow(line, 'question', me);
    var key = (typeof livePerson === 'function') ? livePerson(c.nm, 'AI 팀원') : 'me';
    extra.push({ a: key, t: nowLabel(), tag: 'general', kind: 'chat', x: line });
    if (typeof render === 'function') render();
    hqToast('📄 ' + c.nm + '이(가) 이력서를 뿌렸습니다 — 충성도 ' + crewLoyal(c.k) + '%', 'warn');
  }
  /* 기본 일급 — 2026-11-29 밸런스: 정가의 25%만 고정, 나머지는 수익 난 날의 성과 보수 15% */
    var CREW_PAY_BASE;
  function crewSalary(k) {
    var p = personById(k) || peopleOfRole(k)[0];
    if (p) return personSal(p);
    var c = crewInfo(k);
    var v = (SHOP.salary || {})[k];
    if (v == null || v === '') return c ? Math.round(c.pay * CREW_PAY_BASE) : 0;
    return hqNum(v);
  }
  function crewSalaryAll() {
    var sum = 0;
    crewPeople().forEach(function (p) { sum += personSal(p); });
    return Math.round(sum * 100) / 100;
  }
  /* ══ 🧡 내 AI 팀원 실적·충성심 → hq_wallets.crew_stats (jsonb) ══════════════
     채용 · 성과금 · 격려 · 연봉 삭감(면담) · 일일 정산 때마다 lbPush 가 이 값을 함께 올린다.
     스카우트 창은 상대 회사 것도 이 컬럼을 그대로 읽어 '누적 수익 / 충성심 %' 로 보여 준다.
       { analyst: { nm, pnl, loyal, lv, sal, days, word } } */
  function hqCrewStats() {
    try { crewPeopleInit(); } catch (e) {}
    var out = {};
    var g = {};
    crewPeople().forEach(function (p) {
      var c = crewInfo(p.role);
      if (!c) return;
      var x = g[p.role] = g[p.role] || { nm: c.nm, pnl: 0, loyal: 0, lv: 1, sal: 0, n: 0, names: [], bgs: [], retN: 0, retSum: 0, retBest: null, retWorst: null, rank: '', rankIdx: -1 };
      x.pnl += hqNum(p.pnl);
      x.loyal += personLoyal(p);
      x.lv = Math.max(x.lv, personLv(p));
      var ri = CREW_RANKS.indexOf(personRank(p));
      if (ri > x.rankIdx) { x.rankIdx = ri; x.rank = personRank(p); }
      x.sal += personSal(p);
      x.n += 1;
      x.names.push(personName(p));
      personBooks(p).forEach(function (b) { if (x.bgs.indexOf(b) < 0 && x.bgs.length < 3) x.bgs.push(b); });
      var rr = personRet(p);
      if (rr.n) {
        x.retN += rr.n; x.retSum += hqNum(rr.avg) * rr.n;
        if (rr.best != null && (x.retBest == null || hqNum(rr.best) > hqNum(x.retBest))) x.retBest = rr.best;
        if (rr.worst != null && (x.retWorst == null || hqNum(rr.worst) < hqNum(x.retWorst))) x.retWorst = rr.worst;
      }
    });
    Object.keys(g).forEach(function (k) {
      var x = g[k];
      var loy = Math.round(x.loyal / Math.max(1, x.n));
      out[k] = {
        nm: x.nm,
        pnl: Math.round(x.pnl * 100) / 100,
        loyal: loy, lv: x.lv, sal: Math.round((x.sal / Math.max(1, x.n)) * 100) / 100,
        n: x.n, names: x.names, bg: x.bgs[0] || '', bgs: x.bgs, rank: x.rank || '',
        ret: x.retN ? { n: x.retN, best: x.retBest, worst: x.retWorst, avg: Math.round((x.retSum / x.retN) * 10) / 10 } : null,
        word: loyalWord(loy)
      };
    });
    return out;
  }
  /* 내 사무실 가구 이름을 '|' 로 — 다른 사람의 순위 계산(자산가치)이 이 값을 읽는다 */
  function furnNamesStr() {
    return FURN.filter(function (f) { return furnHave(f.k); }).map(function (f) { return f.nm; }).join('|');
  }
  /* 내가 고용한 팀원 이름을 '|' 로 — 상대 스카우트 창이 명단을 그릴 때 쓴다 */
  function crewNamesStr() {
    return (SHOP.crew || []).map(function (k) { var c = crewInfo(k); return c ? c.nm : ''; })
      .filter(Boolean).join('|');
  }
  /* 상대 회사 행에서 팀원 한 명의 실적·충성심 (서버 crew_stats 우선 · 시드 폴백) */
  function crewStatOf(r, k) {
    var cs = (r && r.crew_stats) || null;
    if (cs && typeof cs === 'object' && cs[k]) return cs[k];
    return null;
  }
  function crewDaily() {          /* 하루 손익 합계 — 팀원 한 명 한 명의 손익을 더한다 */
    var sum = 0;
    crewPeople().forEach(function (p) {
      if (crewIsResearchSupport(p.role)) return;
      if (crewPayoutBlocked(p.role)) { sum += strategyPnlOf(p); return; }   /* 🧭 실체결 정산(기록된 거래일) */
      sum += personDayNet(p);
    });
    var m = SHOP.morning;
    if (m && m.day === quizToday()) sum += hqNum(m.crewSupport);
    return Math.round(sum * 100) / 100;
  }
  function scoutQuizBonus() { return Math.min(500, crewHave('scout') * 50); }
  function crewTotal() { return (SHOP.crew || []).length; }
  function crewInfo(k) {
    var p = personById(k);
    if (p) k = p.role;
    for (var i = 0; i < CREW.length; i++) if (CREW[i].k === k) return CREW[i];
    return null;
  }
  /* ══ 🧭 전략 체결 팀원 12장(레벨1 6인 + 고레벨 6인) — 실체결 정산 ══════════════
     2026-12-06 회장님 지시 — "팀원으로 만들어 넣어" · "레벨1 6명 고레벨 6명".
     이 12명은 상점에서 **정식 고용**되고, 하루 손익은 **실제 일봉 신호→다음 시가 체결**로만 잡힌다.
       · strategy: true 카드는 personDay() 의 `운용액 × beta × QQQ 등락` 식으로 **절대** 지급하지 않는다.
       · 정산 = hq/js/hq_crew_strategy_paper.js `settleDay()` — 그 거래일에 실제 체결된 매도 실현손익만,
         체결 없는 관망일은 0 G. QQQ 공통 등락 복사 · 대체 지급 금지(`registerFallback` = 예외). */
  function crewIsAnalyst(k) { return crewBaseKey(k) === 'analyst'; }
  function crewPaperOf(k) { var c = crewInfo(k); return (c && c.strategy) ? c : null; }
  function crewPayoutBlocked(k) { return !!crewPaperOf(k); }   /* true = QQQ 등락 지급 금지(실체결 정산으로만) */
  /* 그 사람의 마지막 정산 기록(거래일 기준) — 화면·일급 미리보기가 같은 값을 쓴다 */
  function strategyDayOf(p) {
    var P = window.CKQ_CREW_PAPER;
    if (!P || !p || !crewPayoutBlocked(p.role)) return null;
    try { return P.dayRecord(p.id, p.role); } catch (e) { return null; }
  }
  function strategyPnlOf(p) { var r = strategyDayOf(p); return r ? hqNum(r.realized) : 0; }
  /* 전략 팀원 일급 배율 — QQQ 방어 배율을 쓰지 않는다(그들의 돈 계산에 시장 등락이 섞이지 않게).
     손실 거래일에는 기존 팀원과 같은 40% 감면만 적용한다. */
  function strategyPayMul(dayPnl) { return hqNum(dayPnl) < 0 ? 0.4 : 1; }
  /* 오늘(그 거래일) 정산 실행 — 사람 id · 직종 · 실제 자본(운용액)을 넘긴다 */
  function crewStrategySettle(p) {
    var P = window.CKQ_CREW_PAPER;
    if (!P || !p) return null;
    try {
      var options={capital:personAlloc(p)};
      if(crewIsAnalyst(p.role)){
        var hired=String(p.hiredAt||'').slice(0,10);
        // Days are exchange sessions; use the market date of the actual hiring instant.
        if (p.hiredAt && Number.isFinite(Date.parse(p.hiredAt))) {
          var iso=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
          var d=Object.fromEntries(iso.formatToParts(new Date(p.hiredAt)).map(function(x){return [x.type,x.value];}));
          hired=d.year+'-'+d.month+'-'+d.day;
        }
        options.analystAfter=/^\d{4}-\d{2}-\d{2}$/.test(hired)&&hired>'2026-12-06' ? hired : '2026-12-06';
      }
      return P.settleDay(p.id, p.role, options);
    } catch (e) {
      try { console.error('strategySettle', e && (e.stack || e)); } catch (_) {}
      return null;
    }
  }
  /* 고레벨 라인업(hl_*)은 원 직종(base)의 사진·성향·기법을 그대로 쓴다 */
  function crewBaseKey(k) {
    var c = crewInfo(k);
    return (c && c.base) || k;
  }
  /* 카드 설명문(cap)의 '일급 N G' 를 실제 카드 급여(crewCardPay)와 같은 값으로 맞춘다.
     · P1-4 (2026-11-29) — 같은 카드에 '일급 40 G'과 '급여/일 10 G'이 4배 차이로 같이 찍히던 문제. */
  /* Research support earns an in-game contribution, never a trade or research-board fill. */
  function crewIsResearchSupport(k) {
    var base = crewBaseKey(k);
    return base === 'intern1' || base === 'intern2' || base === 'intern3';
  }
  function crewResearchAverages(parts, deptIds) {
    var teams = new Map(), total = 0, count = 0;
    parts.forEach(function(x) {
      if (x.support || x.available === false || !Number.isFinite(x.v)) return;
      total += x.v; count++;
      var dept = x.p.dept;
      if (!deptIds.has(dept)) return;
      var row = teams.get(dept) || {total:0, count:0};
      row.total += x.v; row.count++; teams.set(dept, row);
    });
    return function(p) {
      var row = deptIds.has(p.dept) ? teams.get(p.dept) : {total:total, count:count};
      return row && row.count ? Math.round(row.total / row.count * 100) / 100 : 0;
    };
  }
  function crewCapDesc(c) {
    if (!c) return '';
    var pay = hqGold(crewCardPay(c));
    if (crewIsResearchSupport(c.k)) return '리서치 지원 · 소속팀 평균, 미배정 시 회사 평균 · 일급 ' + pay;
    /* 8차 — 운용 단위(alloc)도 실제 값으로 다시 쓴다(카드 설명문 하드코딩 방지) */
    var g = Math.max(1, hqNum(c.grade) || 1);
    var alloc = hqGold((hqNum(c.alloc) || 0) * (1 + 0.1 * (g - 1)));
    return String(c.cap || '')
      .replace(/일급 [\d,]+ G/g, function () { return '일급 ' + pay; })
      .replace(/운용 [\d,]+ G/g, function () { return '운용 ' + alloc; });
  }
  /* 카드에 보여 줄 일급 — 레벨이 오르면 실제 personSal 과 같은 식으로 오른다 */
  function crewCardPay(c) {
    if (!c) return 0;
    var g = hqNum(c.grade) || 1;
    return Math.round(c.pay * CREW_PAY_BASE * (1 + 0.1 * (g - 1)));
  }
  /* 사무실 등급별 '총 채용 정원' — 더 큰 사무실로 이사하면 늘어난다 */
    var CREW_CAP;
  function crewCap() {
    var c = CREW_CAP[SHOP.office || 'default'];
    return (c == null) ? 5 : c;
  }
  /* ── 👤 AI 팀원 1인 1이름 (2026-11-29 회장님 지시) ─────────────────────
     · 상점에서 채용할 때 직종과 무관하게 **중복 없는 한국어 이름**을 한 명씩 붙인다.
       같은 직종 2명(리서치 인턴)도 '김서연 · 리서치 인턴', '박도현 · 리서치 인턴'으로 구분된다.
     · 저장: SHOP.crewNames[k] = ['김서연','박도현'] (직종별, 채용 순서대로)
     · 이미 고용된 팀원에게 이름이 없으면 화면을 그릴 때 한 번 자동으로 붙여 저장한다. */
  /* 2026-11-29 — 이름 풀을 남성/여성으로 나눈다. 그 직원 타입(CREW_FACE) 사진의 성별과
     같은 풀에서만 이름을 뽑아, 사진이 여성인데 남자 이름이 붙는 일이 없게 한다. */
    var CREW_NAME_M;
    var CREW_NAME_F;
    var CREW_NAME_POOL;   /* 옛 코드 호환 */
  function crewNamePool(role) {
    return (crewFaceSex(role) === 'f') ? CREW_NAME_F : CREW_NAME_M;
  }
  function crewNewName(used, role) {
    used = used || {};
    var all = crewNamePool(role);
    var pool = all.filter(function (x) { return !used[x]; });
    if (!pool.length) pool = all.slice();
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function crewUsedNames() {
    var used = {};
    Object.keys(SHOP.crewNames || {}).forEach(function (t) {
      (SHOP.crewNames[t] || []).forEach(function (nm) { if (nm) used[nm] = 1; });
    });
    return used;
  }
  function personName(p) { return p ? (p.name || '이름 미정') : ''; }
  function crewPeopleOf(k) {
    var p = personById(k);
    if (p) return [personName(p)];
    return peopleOfRole(k).map(personName);
  }
  function crewNamesText(k) { return crewPeopleOf(k).join(' · '); }
  /* 개인 단위 행 — 화면(내 회사·스카우트)이 '한 사람 = 한 줄'로 그릴 때 쓴다 */
  function crewPeopleRows() {
    var out = [];
    CREW.forEach(function (c) {
      if (crewHave(c.k) <= 0) return;
      crewPeopleOf(c.k).forEach(function (nm) { out.push({ k: c.k, nm: nm, c: c }); });
    });
    return out;
  }
  function crewHave_total() { return crewPeople().length; }

  /* ══ 👥 AI 팀원은 한 명 한 명이 독립 객체 (2026-11-29 회장님 지시) ═══════════════
     SHOP.people = [{ id, role, name, books[≤3], pnl, loyal, lv, xp, rank, sal, careDay, fbDay, photo, hiredAt }]
     · 같은 직종 2명을 뽑아도 이름·장착 교본·누적 수익·충성도·면담·이력서·스카우트가 각자 독립한다.
     · 옛 모델(SHOP.crew 배열 + 직종 단위 loyal/crewPnl/crewXp/rank/salary/crewBooks)은 자동 이관. */
  function crewPeople() { return Array.isArray(SHOP.people) ? SHOP.people : []; }
  function crewPeopleInit() {
    if (!Array.isArray(SHOP.people)) {
      var cnt = {}, ppl = [];
      (SHOP.crew || []).forEach(function (k) {
        cnt[k] = (cnt[k] || 0) + 1;
        var idx = cnt[k] - 1;
        var namesArr = (SHOP.crewNames || {})[k] || [];
        var rb = (SHOP.crewBooks || {})[k];
        var ob = (SHOP.books || {})[k];
        ppl.push({
          id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36) + '_' + ppl.length,
          role: k, name: namesArr[idx] || '',
          books: (Array.isArray(rb) ? rb.slice(0, 3) : (ob ? [ob] : [])),
          pnl: 0, loyal: 80, lv: 1, xp: 0, rank: '', sal: 0,
          careDay: '', fbDay: '', photo: idx, hiredAt: SHOP.at || new Date().toISOString()
        });
      });
      /* 직종 단위 옛 값 분배 — 누적수익은 인원수로 나누고, 레벨·직급·일급·교본은 첫 사람에게 */
      var byRole = {};
      ppl.forEach(function (p) { (byRole[p.role] = byRole[p.role] || []).push(p); });
      Object.keys(byRole).forEach(function (k) {
        var arr = byRole[k], m = arr.length;
        var rp = hqNum((SHOP.crewPnl || {})[k]) / m;
        var rl = (SHOP.loyal || {})[k];
        var rx = hqNum((SHOP.crewXp || {})[k]);
        var rr = (SHOP.rank || {})[k];
        var rs = (SHOP.salary || {})[k];
        arr.forEach(function (p, i) {
          p.pnl = Math.round(rp * 100) / 100;
          p.loyal = (rl == null) ? 80 : rl;
          p.xp = (i === 0) ? rx : 0;
          p.lv = 1 + Math.min(4, Math.floor(hqNum(p.xp) / 500));
          p.rank = (i === 0 && rr) ? rr : '';
          p.sal = (i === 0 && rs != null && rs !== '') ? hqNum(rs) : 0;
          if (i > 0) p.books = [];
        });
      });
      /* 이름이 없는 팀원에게 한 번만 이름을 붙인다 */
      var used = {};
      ppl.forEach(function (p) { if (p.name) used[p.name] = 1; });
      ppl.forEach(function (p) { if (!p.name) { var x = crewNewName(used, p.role); used[x] = 1; p.name = x; } });
      SHOP.people = ppl;
      SHOP.crew = ppl.map(function (p) { return p.role; });
      SHOP.crewNames = {};
      SHOP.crewPnl = {}; SHOP.crewXp = {}; SHOP.loyal = {}; SHOP.salary = {}; SHOP.rank = {}; SHOP.crewBooks = {};
      shopSave();
    }
    /* 옛 배열과 항상 같은 순서로 맞춰 둔다 (남은 옛 코드 호환) */
    SHOP.people = SHOP.people.filter(function (p) { return p && p.role && crewInfo(p.role); });
    SHOP.crew = SHOP.people.map(function (p) { return p.role; });
  }
  function peopleOfRole(k) { return crewPeople().filter(function (p) { return p.role === k; }); }
  function personById(id) {
    if (!id) return null;
    var a = crewPeople();
    for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
    return null;
  }
  function resolvePerson(x) { return personById(x) || peopleOfRole(x)[0] || null; }
  function personLv(p) { return p ? lvOf(pXp(p), 'ai') : 1; }   /* ⭐ 누적수익(XP) 기반 Lv.1~10 */
  function personSal(p) {
    if (!p) return 0;
    if (hqNum(p.sal) > 0) return hqNum(p.sal);
    var c = crewInfo(p.role);
    return c ? Math.round(c.pay * CREW_PAY_BASE * (1 + 0.1 * (personLv(p) - 1))) : 0;
  }
  function personLoyal(p) { return p ? Math.max(0, Math.min(100, hqNum(p.loyal == null ? 80 : p.loyal))) : 80; }
  function personRank(p) {
    if (p && p.rank) return p.rank;
    return rankForLv(personLv(p));
  }
  function personBooks(p) {
    return ((p && Array.isArray(p.books)) ? p.books : []).filter(function (b) { return b && bookHave(b); }).slice(0, CREW_BOOK_MAX);
  }
  function personValue(p) {
    var c = p ? crewInfo(p.role) : null;
    return c ? Math.round(c.price * (1 + 0.2 * (personLv(p) - 1))) : 0;
  }
  /* ══ 💹 9차 — 하루 손익 '캡처' (운용액 대비 %) ═══════════════════════════
     8차까지는 오늘 오른 날에만 ×1.45~2.6, 내린 날엔 ×0.19~0.91 을 곱했다.
     그러면 시장 방향과 무관하게 '변동성만으로' 하루 운용액의 0.5%가 공짜로 쌓였다.
     9차는 캡처를 **오늘의 부호가 아니라 추세 국면**에만 반응하게 바꾼다.
       · 상승추세(QQQ ≥ 200일선): 상승일 ×1.22 · 하락일 ×0.86 — 추세에 올라타고 손실은 줄인다
       · 하락추세            : 상승일 ×0.45 · 하락일 ×0.72 — 양쪽 노출을 모두 줄인다(방어)
       · 급락 방어          : QQQ 가 50일선 아래면 한 번 더 ×0.65
       · 교본 노출          : 추세 교본 1권 +4% · 방어 교본 −6% · 역발상은 공포/탐욕에 따라 ±3%
         (하락추세에서는 교본 효과도 절반 — 방어가 우선)
     → 같은 날 모든 팀원이 같은 방향 배율을 받으므로 '수익 난 날만 보너스'가 사라진다. */
  function crewBull() {
    var W = window.CKQ_WALL, q = W && W.qqq;
    if (!q) return true;
    var ma = Number(q.ma200), last = Number(q.last);
    if (!isFinite(ma) || !isFinite(last) || !ma) return true;
    return last >= ma;
  }
  /* 50일선 — 스냅샷에 없으므로 최근 종가(spark) 50개로 계산한다(같은 실데이터) */
  function crewMa50() {
    var W = window.CKQ_WALL;
    if (!W || !Array.isArray(W.spark) || W.spark.length < 50) return null;
    var a = W.spark.slice(-50), sum = 0;
    for (var i = 0; i < a.length; i++) sum += Number(a[i]) || 0;
    return sum / a.length;
  }
  function crewFastDef() {
    var W = window.CKQ_WALL, q = W && W.qqq;
    if (!q) return 1;
    var ma = crewMa50(), last = Number(q.last);
    if (!isFinite(last) || !ma) return 1;
    return last < ma ? 0.65 : 1;
  }
  function crewBookTilt(arr, bull) {
    var t = 0, W = window.CKQ_WALL, sc = (W && W.fg && W.fg.score != null) ? Number(W.fg.score) : null;
    for (var i = 0; i < (arr || []).length; i++) {
      var b = arr[i];
      if (b === 'atr' || b === 'kelly') t -= 0.06;                       /* 방어 교본 = 노출 축소 */
      else if (b === 'fg') t += (sc != null && sc <= 30) ? 0.03 : ((sc != null && sc >= 70) ? -0.02 : 0);
      else t += 0.04;                                                    /* 추세 교본 = 노출 확대 */
    }
    return t * (bull ? 1 : 0.5);
  }
  function crewCapture(arr) {
    var bull = crewBull(), chg = marketChg();
    var base = bull ? (chg >= 0 ? 1.22 : 0.86) : (chg >= 0 ? 0.45 : 0.72);
    return Math.round(base * (1 + crewBookTilt(arr, bull)) * crewFastDef() * 10000) / 10000;
  }
  function personBookMul(p) { return crewCapture(p ? personBooks(p) : []); }
  /* ══ 💰 9차 — 팀원 운용액을 '내 실제 총순자산'에 연동 ══════════════════════
     · 회사 전체 운용 = 총순자산 × (2.6 + 0.7 × (팀원수 − 1)) [최대 6.0배]
     · 그 풀을 팀원별 '√직종운용 × 베타' 비중으로 나눈다 — 큰 직종·높은 베타가 더 많이 굴린다
     · 🧪 #913 3안 — 비중은 합이 1 이므로 **한 번 더 β 로 나누지 않는다**. 예전엔 w 를 자기 β 로
       또 나눠 β 가 약분되고, 저베타(가드 0.3·밸류 0.6) 편성은 7~8배 · 고베타(모멘텀 2.0) 단독은
       1.3배로 밴드를 벗어났다. 이제 팀원 운용액 합계 = 총순자산 × 2.6~6.0배(개인 천장 전).
     · 각자 천장 = 그 직종의 설계 운용액 × 레벨배율 (8차 고정값) → 146배 폭주를 막는 상한
     · 지갑이 줄면 운용도 같이 줄어 파산 나선이 없다 (총순자산 0 이하 → 운용 0)
     · 사무실·팀원·가구를 사면 총순자산이 그대로라 운용도 유지된다(지출이 아니라 자산) */
    var CREW_LEV;
  /* 🛡️ P1 (2026-11-30) — AI 팀원이 하루에 벌거나 잃을 수 있는 최대치 = 총순자산의 6%.
     상한이 없으면 상승일마다 순자산의 10~20%가 새 돈으로 찍혀 3개월에 경제가 무너진다.
     🧪 #913 3안 — 3% 이익 전용 상한은 손실을 그대로 둬 팀원 손익이 4구간 전부 마이너스였고,
     하한 2.6배도 캡에 눌렸다. 이제 6%를 **이익·손실에 똑같이(대칭)** 적용한다. */
    var CREW_DAY_CAP;
  function crewLevNow() {
    var n = Math.max(1, crewPeople().filter(function(p) { return !crewIsResearchSupport(p.role); }).length);
    return Math.min(CREW_LEV.max, CREW_LEV.base + CREW_LEV.step * (n - 1));
  }
  function crewAllocW(c) { return Math.sqrt(hqNum(c.alloc) / 40000) * hqNum(c.beta); }
  function crewAllocOf(c) {
    if (!c || crewIsResearchSupport(c.k)) return 0;
    var nw = Math.max(0, hqTotalNet());
    if (!(nw > 0)) return 0;
    var capv = hqNum(c.alloc) * (1 + 0.1 * ((crewLevel(c.k) || 1) - 1));
    var tot = 0;
    crewPeople().forEach(function (p) { var cp = crewInfo(p.role); if (cp && !crewIsResearchSupport(cp.k)) tot += crewAllocW(cp); });
    if (!(tot > 0)) return 0;
    var a = nw * crewLevNow() * (crewAllocW(c) / tot);   /* 🧪 #913 — β 이중 나눗셈 제거(정규화) */
    return Math.max(0, Math.min(capv, Math.round(a * 100) / 100));
  }
  function personAlloc(p) {
    var c = p ? crewInfo(p.role) : null;
    if (!c || crewIsResearchSupport(c.k)) return 0;
    var nw = Math.max(0, hqTotalNet());
    if (!(nw > 0)) return 0;
    var capv = hqNum(c.alloc) * (1 + 0.1 * (personLv(p) - 1));
    var tot = 0;
    crewPeople().forEach(function (q) { var cq = crewInfo(q.role); if (cq && !crewIsResearchSupport(cq.k)) tot += crewAllocW(cq); });
    if (!(tot > 0)) return 0;
    var a = nw * crewLevNow() * (crewAllocW(c) / tot);   /* 🧪 #913 — β 이중 나눗셈 제거(정규화) */
    return Math.max(0, Math.min(capv, Math.round(a * 100) / 100));
  }
  function personDay(p) {
    var c = p ? crewInfo(p.role) : null;
    if (!c) return 0;
    if (crewIsResearchSupport(p.role)) return 0;
    if (c.strategy) return 0;          /* 🧭 전략 팀원 — QQQ 공통 등락 대체 지급 금지(settleDay 로만) */
    return personAlloc(p) * c.beta * marketChg() * personBookMul(p) * (1 + furnProfit() / 100);
  }
  function personDayNet(p) {
    if (p && crewIsResearchSupport(p.role)) return 0;
    if (p && crewPayoutBlocked(p.role)) return 0;   /* 🧭 가드 — 시장 등락을 읽지 않는다(실체결 정산) */
    var v = personDay(p), buf = equipBuff(p);
    v = v * (1 + hqNum(buf.profit) / 100);                       /* 🎒 보조템 · 💞 팀 케미 수익 가산 */
    v = v * (1 + aiLvBonus(p));      /* ⭐ 9차 — 레벨 보너스는 손익 양쪽에 똑같이(대칭)
                                        · 8차는 수익 난 날에만 붙어 변동성만으로 공짜 수익이 쌓였다. */
    if (marketChg() < 0 && p && p.role !== 'guard') {
      v = v * crewShield();
      if (v < 0) v = v * (1 - Math.min(60, hqNum(buf.guard)) / 100);   /* 🪑 방어템 손실 감면 */
    }
    return Math.round(v * 100) / 100;
  }
  function setPersonLoyal(p, d) {
    if (!p) return;
    p.loyal = Math.max(0, Math.min(100, personLoyal(p) + hqNum(d)));
    shopSave();
    try { if (typeof lbPush === 'function') lbPush(false); } catch (e) {}
  }
  function setPersonSal(p, v) {
    if (!p) return;
    p.sal = Math.round(hqNum(v) * 100) / 100;
    shopSave();
  }
  /* 📈 일일 수익률(최고·평균·최하) — 그날 손익 ÷ 운용 자금 × 100 */
  function personRet(p) {
    if (!p) return { n: 0, best: null, worst: null, avg: null };
    var r = p.ret || (p.ret = { n: 0, best: null, worst: null, sum: 0 });
    var m = hqNum(r.n);
    return { n: m, best: r.best, worst: r.worst, avg: m ? Math.round((hqNum(r.sum) / m) * 10) / 10 : null };
  }
  function pctTxt(v) { return (hqNum(v) >= 0 ? '+' : '−') + Math.abs(hqNum(v)).toFixed(1) + '%'; }
  function personRetText(p) {
    var r = personRet(p);
    if (!r.n) return '최고 — · 평균 — · 최하 —';
    return '최고 ' + pctTxt(r.best) + ' · 평균 ' + pctTxt(r.avg) + ' · 최하 ' + pctTxt(r.worst);
  }
  function personRetTick(p, dayV) {
    var c = p ? crewInfo(p.role) : null;
    if (!c) return;
    var cap = personAlloc(p);
    if (!(cap > 0)) return;
    var pct = Math.round((hqNum(dayV) / cap) * 1000) / 10;
    var r = p.ret || (p.ret = { n: 0, best: null, worst: null, sum: 0 });
    r.n = hqNum(r.n) + 1;
    r.sum = Math.round((hqNum(r.sum) + pct) * 10) / 10;
    if (r.best == null || pct > hqNum(r.best)) r.best = pct;
    if (r.worst == null || pct < hqNum(r.worst)) r.worst = pct;
  }
  /* 🎯 투자 성향 — 직종/성격에 맞춰 안정·균형·공격 3가지 */
    var CREW_TEND;
    var TEND_LABEL;
  function crewTend(k) { var p = personById(k); var role = p ? p.role : k; return CREW_TEND[role] || CREW_TEND[crewBaseKey(role)] || 'bal'; }
  function crewTendText(k) { return TEND_LABEL[crewTend(k)] || TEND_LABEL.bal; }
  function crewPnlOf(x) { var p = personById(x); return p ? hqNum(p.pnl) : hqNum((SHOP.crewPnl || {})[x]); }
  function addPeople(k, qty) {
    SHOP.people = crewPeople();
    var c = crewInfo(k); if (!c) return [];
    /* ⭐ 고레벨 즉시전력 — 그 등급의 시작 누적수익(XP)을 넣어 Lv.3·5·7 로 들어온다.
       → 레벨 보너스%(LV_BONUS)·몸값(personValue)·해금 직급(rankForLv)이 그대로 적용된다. */
    var g = Math.max(0, Math.min(10, hqNum(c.grade)));
    var startXp = g > 1 ? hqNum(LV_TBL.ai[g - 1]) : 0;
    var used = crewUsedNames(), got = [];
    for (var i = 0; i < qty; i++) {
      var nm = crewNewName(used, k); used[nm] = 1; got.push(nm);
      SHOP.people.push({
        id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36) + '_' + SHOP.people.length,
        role: k, name: nm, books: [], pnl: 0, loyal: g > 1 ? 88 : 80, lv: g > 1 ? g : 1, xp: startXp,
        rank: g > 1 ? rankForLv(g) : '', sal: 0,
        careDay: '', fbDay: '', photo: 0, hiredAt: new Date().toISOString()
      });
    }
    SHOP.crew = SHOP.people.map(function (p) { return p.role; });
    return got;
  }
  function removePerson(id) {
    var p = personById(id);
    if (!p) return null;
    SHOP.people = crewPeople().filter(function (x) { return x.id !== id; });
    SHOP.crew = SHOP.people.map(function (x) { return x.role; });
    return p;
  }
  function crewRoom() { return Math.max(0, crewCap() - (SHOP.crew || []).length); }

  /* ── 🖼️ AI 팀원 초상화 확대 라이트박스 — 상점 목록의 사진을 누르면 크게 ── */
  function openCrewZoom(k) {
    var pz = personById(k);                      /* 사람 id로 열면 그 사람 사진을 크게 */
    var c = null;
    CREW.forEach(function (x) { if (x.k === (pz ? pz.role : k)) c = x; });
    var m = document.getElementById('crewZoom');
    if (!c || !m) return;
    var sheet0 = m.querySelector('.cz-s'); if (sheet0) sheet0.classList.remove('full');
    var img = document.getElementById('czImg');
    var src = (typeof crewFaceOf === 'function') ? crewFaceOf(pz ? pz.id : c.k) : '';
    if (img && src) img.src = src;
    var nm = document.getElementById('czName');
    if (nm) nm.textContent = (pz ? personName(pz) + ' · ' : '') + c.nm;
    var cap = document.getElementById('czCap'); if (cap) cap.textContent = crewCapDesc(c);
    var info = document.getElementById('czInfo');
    if (info) {
      info.innerHTML = '고용 <b>' + hqGold(c.price) + '</b> · 급여/일 <b>' + hqGold(crewCardPay(c)) + '/일</b> · ' + crewCommText(c)
        + ((typeof crewHave === 'function' && crewHave(c.k)) ? ' · 현재 <b>' + crewHave(c.k) + '명</b>' : '')
        + ((typeof crewRoom === 'function') ? ' · 정원 ' + crewRoom() + '명' : '')
        + (c.skill ? '<br>🎯 ' + c.skill : '');
    }
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }
  function closeCrewZoom() {
    var m = document.getElementById('crewZoom');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  
  

  function crewCapText() {
    var cap = crewCap(), n = (SHOP.crew || []).length;
    return '현재 ' + n + ' / 정원 ' + (cap === Infinity ? '∞' : cap + '명')
      + (cap === Infinity ? '' : ' (더 큰 사무실로 이사 시 확장)');
  }
  function crewHave(k) {
    if (personById(k)) return 1;
    var ps = peopleOfRole(k);
    if (ps.length) return ps.length;
    return (SHOP.crew || []).filter(function (x) { return x === k; }).length;
  }
  /* ── 창업한 대표(company) 또는 관리자(회장·초코)만 인사·채용 권한을 가진다 ── */
  function canManageCrew() { return !!SHOP.company; }
  /* ── 직급별 일급 — 아직 회사를 세우지 않은 직원도 1일 1회 출근 급여 ── */
    var RANK_PAY;
  function myRank() { return nameTier(lbName(), shopPnl(), SHOP.company); }
  function myDailyPay() {
    var t = myRank();
    if (RANK_PAY[t]) return hqNum(RANK_PAY[t]);
    /* 회장·대표는 사다리 밖 — 대표급(부사장) 일급으로 본다 */
    return (/회장|대표/.test(t)) ? RANK_PAY['부사장'] : RANK_PAY['사원'];
  }

  /* 상점 — 의상 · 교본 · 사무실 · 창업 · (대표만) AI 팀원 채용.
     인사·보상(성과금·격려·면담·직급·교본 장착)은 🏢 내 사무실(paintOfficeTeam)에만 둔다. */
  /* ── 팀원 카드 한 장 — 기본 15 · 전략 6 · 고레벨 15 가 **같은 함수**로 그려진다 ──
     (화면마다 버튼 조건을 따로 걸지 않는다 — 회장님 "로직 기준을 정하고 만들어야해") */
  function crewCardHTML(c, owner, bal) {
    var have = crewHave(c.k);
    var room = crewRoom();                       /* 사무실 정원에서만 제한 (종류별 상한 없음) */
    var free = adminMode();
    var q1 = Math.min(1, room), q10 = Math.min(10, room);
    var canBuy = hqCan('crew');
    var b1 = q1 > 0 && canBuy && (free || c.price * q1 <= bal + 1e-9);
    var b10 = q10 > 0 && canBuy && (free || c.price * q10 <= bal + 1e-9);
    var cTag = free ? '무료' : hqGold(c.price);
    var lv = hqNum(c.grade) || 1;
    return '<div class="crew-c' + (c.grade ? ' hl' : '') + (owner ? '' : ' locked') + '"><span class="crew-em" title="' + c.nm + '">'
      + (crewFaceOf(c.k) ? '<img class="crew-ph" alt="' + c.nm + ' 초상화 확대" title="눌러서 크게 보기" data-crew-zoom="' + c.k + '" src="' + crewFaceOf(c.k) + '">' : c.em) + '</span>'
      + '<span class="crew-nm">' + c.nm
      + ' <b class="crew-lv' + (c.grade ? ' hl-lv' : '') + '">Lv.' + lv + '</b>'
      + '<em>' + crewCapDesc(c) + '</em>'
      + '<i class="crew-skill">🎯 ' + c.skill + '</i>'
      + (c.grade ? '<i class="crew-live">레벨 보너스 +' + Math.round((LV_BONUS.ai[lv - 1] || 0) * 100) + '%</i>' : '')
      + (c.strategy ? '<i class="crew-live">🧭 실체결 정산 · 관망일 0 G</i>' : '')
      + '<i class="crew-price">고용가 <b>' + hqGold(c.price) + '</b> · 급여/일 <b>' + hqGold(crewCardPay(c)) + '</b> · ' + crewCommText(c) + '</i>'
      + '</span>'
      + '<span class="crew-have">' + have + '명</span>'
      + (owner
        ? (room <= 0 ? '<button type="button" class="crew-b" disabled>🔒 정원 가득</button>'
        : '<button type="button" class="crew-b" data-crewbuy="' + c.k + '" data-qty="' + q1 + '"'
          + (b1 ? '' : ' aria-disabled="true" disabled') + ' title="1명 채용 · ' + cTag
          + (b1 ? '' : (canBuy ? ' · 잔액 부족' : ' · 회사 설립 후')) + '">+1 ' + cTag + '</button>'
          + '<button type="button" class="crew-b" data-crewbuy="' + c.k + '" data-qty="' + q10 + '"'
          + (b10 ? '' : ' aria-disabled="true" disabled') + ' title="10명 채용'
          + (b10 ? '' : (canBuy ? ' · 잔액 부족' : ' · 회사 설립 후')) + '">+10</button>')
        : '<span class="crew-lockf">🔒 회사 설립 후 해금</span>')
      + '</div>';
  }
  function paintCrew() {
    var n = crewCount(), bal = shopBalance(), owner = canManageCrew();
    /* ① 기본 15종(Lv.1) */
    var html = CREW.filter(function (c) { return !c.grade && !c.strategy; }).map(function (c) {
      return crewCardHTML(c, owner, bal);
    }).join('');
    if (!owner) {
      html = '<div class="crew-gate"><b>🏢 회사를 설립한 대표만 AI 팀원을 채용할 수 있습니다</b>'
        + '<span>창업하면 낡은 스타트업 단칸방을 선물로 드리고, 팀원 채용·인사·성과금까지 내 사무실에서 관리할 수 있습니다.</span>'
        + '<button type="button" class="crew-gate-b" data-cogoto="1">🏢 회사 설립하고 채용하기</button></div>' + html;
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-crew-cap]'), function (el) { el.textContent = crewCapText(); });
    var basePrices = CREW.filter(function (c) { return !c.grade; }).map(function (c) { return c.price; });
    html += '<div class="crew-sum">👥 내 팀원 ' + n + '명 · 정원 ' + (crewCap() === Infinity ? '∞' : crewCap() + '명')
      + ' · 1명당 ' + hqGold(Math.min.apply(null, basePrices))
      + '~' + hqGold(Math.max.apply(null, basePrices))
      + ' · 전문가 15종 + 전략 6종 + 고레벨 15종</div>';
    /* ② 🧭 전략 체결 팀원 6인(레벨1) — 회장님 지시로 **정식 고용**. 하루 손익 = 실제 체결 실현손익. */
    var strat = CREW.filter(function (c) { return c.strategy && !c.grade; }).map(function (c) {
      return crewCardHTML(c, owner, bal);
    }).join('');
    if (strat) {
      html += '<div class="crew-hl-h"><b>🧭 전략 체결 팀원 6인</b>'
        + '<em>닷 검증 룰 · 일봉 종가 판단 → 다음 시가 체결 · 그 거래일 실제 체결 손익만 정산(관망일 0 G)</em></div>' + strat;
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-crew-list]'), function (el) { el.innerHTML = html; });
    /* ③ ⭐ 고레벨 즉시전력 15종(기존 9 + 전략 6) — 같은 카드 모양, 등급(Lv.3·5·7)이 박혀 있다 */
    var hl = CREW.filter(function (c) { return !!c.grade; }).map(function (c) {
      return crewCardHTML(c, owner, bal);
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-crew-hl-list]'), function (el) {
      el.innerHTML = '<div class="crew-hl-h"><b>⭐ 고레벨 즉시전력</b><em>바로 데려오는 경력·시니어·마스터 — 시작 레벨의 보너스·직급이 그대로 적용 · 성과 보수 15~20%</em></div>' + hl;
    });
    /* hq-ai 컨텍스트 — 내가 채용한 팀원과 전공 기법 */
    var mine = CREW.filter(function (c) { return crewHave(c.k) > 0; }).map(function (c) {
      return c.em + ' ' + c.nm + ' ' + crewHave(c.k) + '명(' + c.skill + ') 직급 ' + crewRank(c.k)
        + ' 일급 ' + hqGold(crewSalary(c.k)) + (booksOf(c.k).length ? ' 교본 ' + bookOfName(c.k) : '');
    });
    window.CKQ_CREW = {
      count: n,
      roster: mine,
      context: mine.length
        ? ('이 게스트가 채용한 AI 팀원: ' + mine.join(' / ')
          + '. 이 팀원을 부르면 그 팀원의 전공 기법 관점으로 깊이 있게 답하세요.')
        : '이 게스트는 아직 AI 팀원이 없습니다.'
    };
    try { paintOfficeTeam(); } catch (e) {}
  }

  /* ── 🏢 내 사무실(내 회사 경영) — 창업한 대표에게만 열리는 팀원 인사·보상 패널 ──
     성과금·격려·면담·직급 조정·교본 장착은 여기서만 한다(상점에는 두지 않는다). */
  function paintOfficeTeam() {
    try { crewPeopleInit(); } catch (e) {}
    var owner = !!SHOP.company;
    var rankHost = document.querySelector('[data-office-rank-tbl]');
    if (rankHost && owner && !rankHost.firstElementChild) rankHost.innerHTML = rankTableHTML('om-rank');
    Array.prototype.forEach.call(document.querySelectorAll('[data-myoffice]'), function (el) {
      el.hidden = !owner;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-co-name]'), function (el) {
      el.textContent = owner ? ('🏢 ' + SHOP.company) : '';
    });
    if (!owner) return;
    var today = quizToday();
    var rows = crewPeople().map(function (p) {
      var c = crewInfo(p.role);
      if (!c) return '';
      var pid = p.id;
      var careDoneToday = (p.careDay === today);
      var loy = Math.round(personLoyal(p));
      return '<div class="om-item"><div class="om-row">'
        + '<span class="crew-em">'
        + (crewFaceOf(pid) ? '<img class="crew-ph" alt="' + esc(personName(p)) + ' 초상화 확대" title="눌러서 크게 보기" data-crew-zoom="' + pid + '" src="' + crewFaceOf(pid) + '">' : c.em) + '</span>'
        + '<span class="om-nm">👤 ' + esc(personName(p)) + ' <b class="om-xn">' + c.nm + '</b>'
        + '<i>Lv.' + personLv(p) + ' · ' + esc(personRank(p)) + ' · 급여/일 ' + hqGold(personSal(p)) + ' · ' + loy + '% '
        + (loy < 40 ? '📄 이적 희망' : loyalWord(loy)) + ' · 누적 ' + hqSigned(hqNum(p.pnl)) + '</i>'
        + '<i class="om-tend">' + (crewIsResearchSupport(p.role)
          ? '리서치 지원 · ' + (deptOfPerson(p) ? '소속팀' : '회사') + ' 평균 손익 · 게임머니 전용'
          : crewTendText(pid) + ' · 📈 ' + personRetText(p)) + '</i>'
        + (!crewIsResearchSupport(p.role) && typeof ck6TradeLine === 'function' ? ck6TradeLine(p) : '')
        + (coupleOf(p) ? '<i class="om-tend"><span class="couple-b">' + coupleText(p) + '</span></i>' : '')
        + equipBadges(p, 'om')
        + lvBarHTML(pXp(p), 'ai')
        + '<i class="om-eq"><span class="om-pair">직급 <select data-rank="' + pid + '" aria-label="' + esc(personName(p)) + ' 직급 — 레벨이 오르면 직급이 해금됩니다">'
        + CREW_RANKS.map(function (r) {
            var un = rankUnlocked(r, personLv(p));
            return '<option value="' + esc(r) + '"' + (personRank(p) === r ? ' selected' : '')
              + (un ? '' : ' disabled') + '>' + (un ? esc(r) : '🔒 ' + esc(r) + ' · Lv.' + rankNeedLv(r) + ' 필요') + '</option>';
          }).join('')
        + '</select></span>'
        + '<span class="om-pair"><b class="om-bkn">' + equipSlotText(p) + '</b></span>'
        + '<span class="om-pair">부서 <select class="dept-sel" data-dept-sel="' + pid + '" aria-label="' + esc(personName(p)) + ' 부서 인사이동">'
        + deptOptions(p) + '</select></span></i></span>'
        + '<span class="om-b">'
        + '<button type="button" class="crew-b gift" data-pay-toggle="' + pid + '" title="성과금 — 금액을 직접 정해 지급 · 충성도가 금액에 비례해 오릅니다">💰 성과금</button>'
        + (careDoneToday
            ? '<button type="button" class="crew-b free done" data-care="' + pid + '" aria-disabled="true" title="오늘 격려 완료 — 내일 다시 무료로 격려할 수 있습니다">☕ 격려 완료</button>'
            : '<button type="button" class="crew-b free" data-care="' + pid + '" title="☕ 무료 격려 — 하루 1회 · 충성도 +' + hqEncouragePoints() + '%p (돈 들지 않습니다)">☕ 격려 +' + hqEncouragePoints() + '%p</button>')
        + '<button type="button" class="crew-b talk" data-talk="' + pid + '" title="면담 · 연봉 협상">💬 면담</button>'
        + '<button type="button" class="crew-b res" data-resume="' + pid + '" title="이력서 — 사진 · 장착한 교본 · 능력 보너스 · 가구 버프">📄 이력서</button>'
        + '<button type="button" class="crew-b res" data-fire="' + pid + '" title="해고 — 정원 비우기 (되돌릴 수 없음)" style="color:#FFB4B4">🗑️ 해고</button>'
        + '</span></div>'
        + '<div class="om-pay" data-pay-panel="' + pid + '" hidden>'
        + '<span class="om-pay-h">💰 ' + esc(personName(p)) + ' 성과금 <em>이 팀원 1명에게 · 금액에 비례해 충성도가 오릅니다 · 보유 현금 이내</em></span>'
        + '<div class="om-pay-row">'
        + '<input type="number" min="10" step="10" inputmode="numeric" placeholder="금액 (예: 300)" data-pay-in="' + pid + '" aria-label="' + esc(personName(p)) + ' 성과금">'
        + [100, 300, 500, 1000].map(function (v) {
            return '<button type="button" class="pay-q" data-pay-quick="' + v + '" data-pay-k="' + pid + '">' + v.toLocaleString('en-US') + ' G</button>';
          }).join('')
        + '<button type="button" class="om-pay-go" data-pay-go="' + pid + '">💰 지급</button>'
        + '</div><span class="om-pay-h2" data-pay-hint="' + pid + '">' + payHint(pid, 0) + '</span></div>'
        + '</div>';
    }).join('');
    if (!rows) rows = '<div class="crew-empty">아직 채용한 팀원이 없습니다 — 위 상점에서 팀원을 채용하면 여기서 인사·보상을 관리합니다.</div>';
    try { rows = poachBoxHTML() + rows; } catch (e) {}
    var furnRow = furnList().length
      ? '<div class="om-furn"><b>🛋️ 보유 인테리어</b>' + furnBadges()
        + '<em>수익 +' + furnProfit() + '% · 충성도 +' + furnLoyal() + '%</em></div>' : '';
    var bulk = '<div class="om-bulk">'
      + '<b>💰 전 직원 성과금 일괄 지급</b><em>1인당 금액 × 전 인원 · 충성도가 금액에 비례해 오릅니다</em>'
      + '<div class="om-bulk-row">'
      + '<input type="number" min="10" step="10" inputmode="numeric" placeholder="1인당 금액 (예: 300)" id="bulkPayIn" value="'
        + (hqNum(SHOP.bulkPay) > 0 ? Math.round(hqNum(SHOP.bulkPay)) : '') + '" aria-label="일괄 지급 1인당 금액">'
      + [100, 300, 500, 1000].map(function (v) {
          return '<button type="button" class="pay-q" data-bulk-quick="' + v + '">' + v.toLocaleString('en-US') + ' G</button>';
        }).join('')
      + '<button type="button" class="om-bulk-go" data-bulk-go="1">💰 전원 지급</button>'
      + '</div><span class="om-bulk-sum" data-bulk-sum>' + bulkSum(hqNum(SHOP.bulkPay)) + '</span></div>';
    rows = deptPanelHTML() + bulk + '<div class="om-sum">👥 팀원 ' + crewHave_total() + '명 / 정원 ' + (crewCap() === Infinity ? '무제한' : crewCap() + '명')
      + ' · 하루 운용 손익 ' + hqSigned(crewDaily())
      + ' · 하루 급여 ' + hqGold(crewPayToday())
      + (crewPayToday() < crewSalaryAll() - 0.5 ? ' <em class="om-cut">(방어·손실일 감면)</em>' : '')
      + ' · 순 ' + hqSigned(crewDaily() - crewPayToday()) + '</div>' + furnRow + rows;
    Array.prototype.forEach.call(document.querySelectorAll('[data-crew-mgmt]'), function (el) { el.innerHTML = rows; });
    try { bumpTinyFonts(document.getElementById('grModal')); } catch (e) {}
  }
  /* ── 🏢 부서 신설 · 인사이동 · 💞 팀 케미 (2026-11-29 회장님 지시) ───────── */
  function deptOptions(p) {
    return '<option value="">미배정</option>' + depts().map(function (d) {
      return '<option value="' + d.id + '"' + ((p && p.dept === d.id) ? ' selected' : '') + '>'
        + esc(d.nm) + ' ' + (DEPT_TENDS[d.tend] || '') + '</option>';
    }).join('');
  }
  // Average each trading member's settled USD P/L; do not turn unrecorded members into zeroes.
  function deptSettledUsdAverage(members) {
    var paper=window.CKQ_CREW_PAPER, cents=0, count=0, trades=0, matched=0, basis=0;
    if(!paper||typeof paper.settledSells!=='function')return null;
    members.forEach(function(p){
      if(crewIsResearchSupport(p.role))return;
      var rows=paper.settledSells(p.id,p.role).filter(function(f){return Number.isFinite(f.netPnl);});
      if(!rows.length)return;
      count++;
      trades+=rows.length;
      rows.forEach(function(f){
        cents+=Math.round(f.netPnl*100);
        var cost=f.price*f.units-f.fee-f.netPnl;
        if(Number.isFinite(f.fee)&&f.fee>=0&&Number.isFinite(cost)&&cost>0){basis+=cost;matched++;}
      });
    });
    return count?{average:cents/(count*100),rate:matched===trades?cents/basis:null,count:count,trades:trades}:null;
  }
  var HQ_TEAM_USD_MEAN = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',signDisplay:'exceptZero'});
  function deptPanelHTML() {
    var list = depts().map(function (d) {
      var m = deptMembers(d.id), chem = deptChem(d.id), lead = deptLeaderOf(d.id), usd = deptSettledUsdAverage(m);
      return '<div class="dept-c"><div class="dept-c-h"><b>🏢 ' + esc(d.nm) + '</b>'
        + '<span class="dt dt-' + d.tend + '">' + (DEPT_TENDS[d.tend] || '⚖️ 균형') + '</span>'
        + (lead ? '<span class="dl">👑 부서장 ' + esc(personName(lead)) + '</span>' : '')
        + chem.tags.map(function (t) {
            return '<span class="chem-b' + (/황금/.test(t) ? ' up' : '') + '">💞 ' + esc(t) + '</span>';
          }).join('')
        + '<span style="margin-left:auto; font-size:9.5px; color:#B9A4FF">' + m.length + '명</span>'
        + '<button class="crew-b res" type="button" data-dept-auto-lock="' + escAttr(d.id) + '" aria-label="'
        + escAttr(d.nm + ' 자동 재편성 잠금') + '" aria-pressed="' + (d.autoLocked === true) + '">'
        + (d.autoLocked === true ? '🔒 잠금 해제' : '🔓 팀 잠금') + '</button></div>'
        + '<div class="dept-mem"><span title="현재 팀원 중 매도 체결이 있는 인원의 평균 실현손익. 수익률은 순손익 합계 ÷ 매도한 수량의 매입원가.">'
        + (usd ? '모의 USD 평균 실현손익 ' + HQ_TEAM_USD_MEAN.format(usd.average) + ' / 인' + (usd.rate===null?'':' · 수익률 '+pctTxt(usd.rate)) + ' · ' + usd.count + '명 · ' + usd.trades + '건'
          : '모의 USD 평균 실현손익 — 체결 기록 없음') + '</span></div>'
        + '<div class="dept-mem">' + (m.length ? m.map(function (p) {
            var q = coupleOf(p);
            return '<span class="' + deptTendOf(p) + '">' + (q ? '💘' : '') + (crewSex(p) === 'f' ? '👩' : '👨') + ' ' + esc(personName(p))
              + ' <i style="font-style:normal; color:#9FC2DC">' + esc(personRank(p)) + '</i>'
              + (q ? ' 💘' + esc(personName(q)) : '') + '</span>';
          }).join('') : '<span style="border-style:dashed">부서원 없음 — 팀원 행의 부서 칸에서 배정하세요</span>')
        + '</div></div>';
    }).join('');
    return '<div class="dept-wrap"><div class="dept-h">🏢 부서 · 인사이동 <em>부서장 이상(부서장·실장·부사장)이 있으면 같은 부서원 수익 +3%·충성 +2%</em></div>'
      + '<div class="dept-new"><input id="deptNameIn" maxlength="12" placeholder="부서명 (예: 1팀)" aria-label="새 부서명">'
      + '<select id="deptTendIn" aria-label="부서 성향"><option value="hot">🔥 공격</option><option value="bal" selected>⚖️ 균형</option><option value="safe">🛡️ 방어</option></select>'
      + '<button type="button" data-dept-new="1">＋ 부서 신설</button></div>'
      + (list || '<div class="dept-e">아직 만든 부서가 없습니다 — 부서명과 성향을 골라 첫 부서를 만들어 보세요. 같은 성향 2명 이상이면 🔥 동류 시너지, 공격+방어가 함께 있으면 ⚖️ 황금 콤비가 자동 적용됩니다.</div>')
      + '</div>';
  }
  // Preview on a copy; changing assignments is a separate, representative-confirmed step.
  function hqTeamAutoSnapshot() {
    var roster=crewPeople().slice().sort(function(a,b){return String(a.id).localeCompare(String(b.id));});
    var teams=depts().slice();
    function items(p) {
      return [Number(itemProfitOf(p))||0,Number(itemGuardOf(p))||0,Number(itemLoyalOf(p))||0];
    }
    function locked(p) {return !!(p.locked || p.deptLocked);}
    return {roster:roster,teams:teams,items:items,locked:locked,stamp:JSON.stringify([
      teams.map(function(d){return [d.id,d.nm,d.tend,d.autoLocked===true];}),
      roster.map(function(p){return [p.id,p.dept||'',p.love||'',deptTendOf(p),personRank(p),items(p),locked(p)];})
    ])};
  }
  // One planner for all advisors: profiles change scoring, never eligibility or locks.
  function hqTeamProfile(key) {
    if(key==='hot') return {key:'hot',label:'수익 우선',note:'팀 수익 시너지를 더 높게 평가합니다.',weights:[4,1,1]};
    if(key==='safe') return {key:'safe',label:'방어 우선',note:'팀 방어 시너지를 더 높게 평가합니다.',weights:[1,4,1]};
    return {key:'bal',label:'균형 편성',note:'팀 수익과 방어를 함께 평가합니다.',weights:[2,2,1]};
  }
  function hqTeamAutoPlan(profileKey) {
    if (!canManageCrew() || !SHOP.company) return null;
    var profile=hqTeamProfile(profileKey), w=profile.weights;
    var state=hqTeamAutoSnapshot(), roster=state.roster, byId=new Map(), seen=new Set();
    var teams=state.teams.map(function(d){
      var m=roster.filter(function(p){return p.dept===d.id;});
      return {id:d.id,nm:d.nm,tend:d.tend||'bal',locked:d.autoLocked===true,floor:Math.min(m.length,2),
        members:m,before:deptChemForMembers(m)};
    });
    var map=new Map(teams.map(function(t){return [t.id,t];}));
    roster.forEach(function(p){byId.set(p.id,p);});
    function origin(p){return map.get(p.dept)||null;}
    function fixed(p){var t=origin(p);return state.locked(p)||(t&&t.locked)||(!t&&!!p.dept);}
    var units=[], uncertain=new Set();
    roster.forEach(function(p){
      var q=byId.get(p.love);
      if(q&&(q===p||q.love!==p.id)){uncertain.add(p.id);uncertain.add(q.id);}
    });
    roster.forEach(function(p){
      if(seen.has(p.id))return;
      var q=byId.get(p.love);
      if(q===p)q=null;
      seen.add(p.id);
      if(q)seen.add(q.id);
      // Keep couples together; pre-existing splits and partners of locked people stay put.
      if(uncertain.has(p.id)||fixed(p)||(q&&(uncertain.has(q.id)||fixed(q)||origin(q)!==origin(p))))return;
      units.push({members:q?[p,q]:[p],team:origin(p)});
    });
    var names=new Set(teams.map(function(t){return t.nm;})), added=[], next=1;
    function synergy(c){return c.profit*w[0]+c.guard*w[1]+c.loyal*w[2];}
    function score(t,m){
      var n=m.length;
      if(!n)return 0;
      // Prefer useful, compact teams; four is a scoring threshold, not a hard roster cap.
      var overflow=Math.max(0,n-4), value=synergy(deptChemForMembers(m))*Math.min(n,4);
      var wanted=t.tend==='hot'?0:t.tend==='safe'?1:2;
      return n*40+value+(n>=2?3:0)-overflow*(overflow+6)-(t.isNew?4:0)
        +m.reduce(function(sum,p){return sum+Math.min(5,Math.max(0,itemScores.get(p.id)[wanted]))*.18
          +(deptTendOf(p)===t.tend?.15:0)-(p.dept&&p.dept!==t.id?1:0);},0);
    }
    var itemScores=new Map(roster.map(function(p){return [p.id,state.items(p)];}));
    function without(m,u){return m.filter(function(p){return u.members.indexOf(p)<0;});}
    for(var step=0;step<units.length*4+4;step++){
      var best=null, blank={id:'new:'+next,tend:'bal',members:[],before:deptChemForMembers([]),floor:2,isNew:true};
      var scores=new Map(teams.map(function(t){return [t,score(t,t.members)];}));
      var vacant=teams.filter(function(t){return !t.locked&&t.members.length===0;});
      function consider(delta, changes, assignments){
        if(delta>1e-7&&(!best||delta>best.delta+1e-7))best={delta:delta,changes:changes,assignments:assignments};
      }
      units.forEach(function(a,i){
        var src=a.team, left=src?without(src.members,a):[];
        var from=src?score(src,left)-scores.get(src):0;
        if(!src||left.length>=src.floor){
          teams.forEach(function(dst){
            if(dst===src||dst.locked)return;
            var joined=dst.members.concat(a.members);
            consider(from+score(dst,joined)-scores.get(dst),[[src,left],[dst,joined]],[[a,dst]]);
          });
          if(a.members.length>=2)
            consider(from+score(blank,a.members),[[src,left],[blank,a.members]],[[a,blank]]);
        }
        for(var j=i+1;j<units.length;j++){
          var b=units[j], other=b.team;
          if(src&&other&&src!==other){
            var am=left.concat(b.members), bm=without(other.members,b).concat(a.members);
            if(am.length>=src.floor&&bm.length>=other.floor)
              consider(score(src,am)+score(other,bm)-scores.get(src)-scores.get(other),
                [[src,am],[other,bm]],[[a,other],[b,src]]);
          }
          if(a.members.length!==1||b.members.length!==1)continue;
          var al=src&&src===other?without(left,b):left;
          var bl=other&&other!==src?without(other.members,b):[];
          if((src&&al.length<src.floor)||(other&&other!==src&&bl.length<other.floor))continue;
          var children=a.members.concat(b.members), changes=[[src,al],[blank,children]];
          var diff=src?score(src,al)-scores.get(src):0;
          if(other&&other!==src){diff+=score(other,bl)-scores.get(other);changes.push([other,bl]);}
          vacant.forEach(function(dst){
            if(dst!==src&&dst!==other)
              consider(diff+score(dst,children),changes.map(function(c){return c[0]===blank?[dst,children]:c;}),
                [[a,dst],[b,dst]]);
          });
          consider(diff+score(blank,children),changes,[[a,blank],[b,blank]]);
        }
      });
      if(!best)break;
      if(best.changes.some(function(c){return c[0]===blank;})){
        while(names.has(next+'팀')||map.has('new:'+next))next++;
        blank.id='new:'+next;blank.nm=next+'팀';next++;
        names.add(blank.nm);map.set(blank.id,blank);teams.push(blank);added.push(blank);
      }
      best.changes.forEach(function(c){if(c[0])c[0].members=c[1];});
      best.assignments.forEach(function(a){a[0].team=a[1];});
    }
    var moves=[];
    units.forEach(function(u){if(u.team)u.members.forEach(function(p){
      if(p.dept!==u.team.id)moves.push({person:p.id,team:u.team.id});
    });});
    var kindLabel={hot:'공격형',safe:'방어형',bal:'균형형'}, shortages=[];
    teams.forEach(function(t){
      if(t.locked||t.members.length>=2)return;
      var role=['hot','safe','bal'].map(function(k){
        var preview=t.members.concat([{id:'hiring-preview',role:'',_teamPreviewTend:k}]);
        return {kind:k,score:synergy(deptChemForMembers(preview))+(k===t.tend?.01:0)};
      }).sort(function(a,b){return b.score-a.score;})[0];
      shortages.push({team:t.nm,count:2-t.members.length,role:kindLabel[role.kind]});
    });
    return {wallet:SHOP,company:SHOP.company,stamp:state.stamp,profile:profile,newTeams:added,moves:moves,teams:teams,shortages:shortages,byId:byId,state:state};
  }
  function hqTeamAutoApply(plan) {
    if (!plan || plan.wallet!==SHOP || plan.company!==SHOP.company || !canManageCrew() ||
        (typeof MEET_RUN!=='undefined' && MEET_RUN && MEET_RUN.busy))return false;
    var now=hqTeamAutoPlan(plan.profile && plan.profile.key);
    if (!now || !plan.moves.length || now.stamp!==plan.stamp || JSON.stringify(now.moves)!==JSON.stringify(plan.moves))return false;
    var target=new Map(), oldIds=new Set(depts().map(function(d){return d.id;})), seed=Date.now().toString(36);
    var newRows=now.newTeams.map(function(t,i){
      var id='d-auto-'+seed+'-'+i;while(oldIds.has(id))id+='x';oldIds.add(id);target.set(t.id,id);
      return {id:id,nm:t.nm,tend:t.tend,at:new Date().toISOString()};
    });
    var crewMoves=now.moves.map(function(m){return {p:now.byId.get(m.person),dept:target.get(m.team)||m.team};});
    if(crewMoves.some(function(x){return !x.p||now.state.locked(x.p)||!oldIds.has(x.dept);}))return false;
    // Apply as a batch so that pairs placed together never trigger the manual split penalty mid-batch.
    Array.prototype.push.apply(depts(),newRows);
    crewMoves.forEach(function(x){x.p.dept=x.dept;});
    shopSave();
    try {paintOfficeTeam();} catch(e){}
    try {if(typeof lbPush==='function')lbPush(true);} catch(e){}
    return true;
  }
  function toggleDeptAutoLock(id) {
    if (!canManageCrew() || !SHOP.company) return;
    var d=deptById(id);
    if(!d)return;
    d.autoLocked=d.autoLocked!==true;
    shopSave();
    paintOfficeTeam();
    hqToast(d.nm+(d.autoLocked?' 자동 재편성 잠금':' 자동 재편성 잠금 해제'),'ok');
  }
  function createDept() {
    if (!canManageCrew()) { hqToast('🏢 회사 설립 후 부서를 만들 수 있습니다', 'warn'); return; }
    var nmIn = document.getElementById('deptNameIn'), tendIn = document.getElementById('deptTendIn');
    if (nmIn && !hqAcceptPlayerText(nmIn.value, nmIn)) return;
    var nm = String((nmIn && nmIn.value) || '').replace(/\s+/g, ' ').trim().slice(0, 12);
    var tend = (tendIn && tendIn.value) || 'bal';
    if (!nm) { hqToast('🏢 부서명을 적어 주세요 (예: 1팀)', 'warn'); return; }
    if (depts().some(function (d) { return d.nm === nm; })) { hqToast('🏢 같은 이름의 부서가 이미 있습니다', 'warn'); return; }
    depts().push({ id: 'd' + Date.now().toString(36), nm: nm, tend: tend, at: new Date().toISOString() });
    shopSave(); paintOfficeTeam();
    hqToast('🏢 부서 신설 — ' + nm + ' [' + (DEPT_TENDS[tend] || '') + '] · 팀원 행의 부서 칸에서 인사이동 발령하세요', 'ok');
  }

  /* ── 💰 성과금 — 대표가 금액을 직접 정한다 (2026-11-29 회장님 지시) ──────────
     · 1인당 금액 × 보유 인원이 실제로 나가는 돈 · 보유 현금 이내만 지급
     · 충성도 상승폭은 금액에 비례(루트 곡선 · 최대 +60%) — 큰 성과금일수록 더 오른다 */
  function bonusLoyalty(amount) {
    var a = hqNum(amount);
    if (!(a > 0)) return 0;
    return Math.min(60, Math.max(1, Math.round(15 * Math.sqrt(a / 100))));
  }
  function payHint(k, amount) {
    var p = resolvePerson(k), a = Math.round(hqNum(amount)), g = bonusLoyalty(a);
    var cost = adminMode() ? 0 : a;
    var now = p ? Math.round(personLoyal(p)) : 0;
    return '필요 <b>' + hqGold(cost) + '</b>'
      + (p ? ' · ' + esc(personName(p)) : '')
      + (a > 0 ? ' · 충성도 <b>+' + g + '%</b> → ' + Math.min(100, now + g) + '%' : '')
      + ' · 보유 <b>' + hqGold(shopBalance()) + '</b>'
      + (cost > shopBalance() + 1e-9 ? ' · <b class="dn">잔액 부족</b>' : '');
  }
  function bulkSum(amount) {
    var a = Math.round(hqNum(amount));
    var heads = crewPeople().length;
    var cost = adminMode() ? 0 : a * heads;
    var g = bonusLoyalty(a);
    if (!heads) return '지급할 AI 팀원이 없습니다';
    return '총 필요 <b>' + hqGold(cost) + '</b> (' + heads + '명 × ' + hqGold(a) + ')'
      + (heads ? ' · 전원 충성도 <b>+' + g + '%</b>' : '')
      + ' · 보유 <b>' + hqGold(shopBalance()) + '</b>'
      + (cost > shopBalance() + 1e-9 ? ' · <b class="dn">잔액 부족</b>' : '');
  }
  function payCrew(k, amount) {
    var p = resolvePerson(k);
    if (!p) return 0;
    var a = Math.round(hqNum(amount));
    if (!(a > 0)) { hqToast('💰 성과금 금액을 입력해 주세요', 'warn'); return 0; }
    var cost = adminMode() ? 0 : a;
    if (cost > shopBalance() + 1e-9) {
      hqToast('💰 잔액이 부족합니다 — 필요 ' + hqGold(cost) + ' · 보유 ' + hqGold(shopBalance()), 'warn');
      return 0;
    }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + cost) * 100) / 100;
    var gain = bonusLoyalty(a);
    setPersonLoyal(p, gain);
    SHOP.at = new Date().toISOString();
    afterBookChange(p.id);
    hqToast('💰 ' + personName(p) + '에게 성과금 ' + hqGold(a) + ' — 충성도 +' + gain + '% → ' + Math.round(personLoyal(p)) + '%', 'ok');
    return cost;
  }
  function payCrewAll(amount) {
    var a = Math.round(hqNum(amount));
    if (!(a > 0)) { hqToast('💰 1인당 지급 금액을 입력해 주세요', 'warn'); return 0; }
    var ppl = crewPeople();
    if (!ppl.length) { hqToast('👥 지급할 AI 팀원이 없습니다', 'warn'); return 0; }
    var heads = ppl.length;
    var cost = adminMode() ? 0 : a * heads;
    if (cost > shopBalance() + 1e-9) {
      hqToast('💰 잔액이 부족합니다 — 필요 ' + hqGold(cost) + ' (' + heads + '명 × ' + hqGold(a) + ') · 보유 ' + hqGold(shopBalance()), 'warn');
      return 0;
    }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + cost) * 100) / 100;
    SHOP.bulkPay = a;
    var gain = bonusLoyalty(a);
    ppl.forEach(function (p) { setPersonLoyal(p, gain); });
    SHOP.at = new Date().toISOString();
    afterBookChange('');
    hqToast('💰 전 직원 성과금 — ' + heads + '명에게 1인 ' + hqGold(a) + ' · 총 ' + hqGold(cost) + ' · 전원 충성도 +' + gain + '%', 'ok');
    return cost;
  }
  /* ── ☕ 무료 격려 — 팀원당 하루 1회 · 충성도 +5% (돈 들지 않음, 2026-11-29 회장님 지시) ── */
  function hqEncouragePoints() { return 5; }
  function careDone(k) { var p = resolvePerson(k); return !!(p && p.careDay === quizToday()); }
  function crewCareFree(k) {
    var p = resolvePerson(k);
    if (!p) return;
    if (p.careDay === quizToday()) { hqToast('☕ ' + personName(p) + '은(는) 오늘 이미 격려했습니다 — 내일 다시 무료로 격려할 수 있습니다', 'warn'); return; }
    p.careDay = quizToday();
    var before = personLoyal(p);
    setPersonLoyal(p, hqEncouragePoints());
    var added = Math.round((personLoyal(p) - before) * 100) / 100;
    SHOP.at = new Date().toISOString();
    afterBookChange(p.id);
    hqToast('☕ ' + personName(p) + '(' + (crewInfo(p.role) || {}).nm + ')에게 따뜻한 커피 한 잔과 칭찬을 — 충성도 +' + added + '%p → '
      + Math.round(personLoyal(p)) + '% (무료 · 하루 1회)', 'ok');
  }
  /* ── 📄 AI 팀원 이력서 — 사진 · 직급/Lv · 전공 · 장착한 교본/능력 보너스 · 가구 버프 ── */
  function resumeHTML(k) {
    var c = crewInfo(k);
    if (!c) return '<div class="rs-none">팀원 정보를 찾을 수 없습니다.</div>';
    var lv = crewLevel(k), rank = crewRank(k), loy = Math.round(crewLoyal(k));
    var pnl = crewPnlOf(k), val = crewValue(k), sal = crewSalary(k);
    var chg = marketChg(), def = crewDefense();
    var day = crewOneDay(c);
    if (chg < 0 && c.k !== 'guard') day = day * crewShield();
    var payToday = Math.round(sal * crewPayMul(day, def) * 100) / 100;
    var arr = booksOf(k);
    var rsP = resolvePerson(k);
    var itemArr = personItems(rsP);
    var dObj = deptOfPerson(rsP), dChem = dObj ? deptChem(dObj.id) : null, dLead = dObj ? deptLeaderOf(dObj.id) : null;
    var cp = coupleOf(rsP);
    var face = crewFaceOf(rsP ? rsP.id : k);      /* 🖼️ 목록·스카우트와 같은 사람 사진 */
    var cls = pnl > 0 ? 'up' : (pnl < 0 ? 'dn' : '');
    var bks = arr.length
      ? '<div class="rs-bks">' + arr.map(function (b) {
          return '<span class="rs-bk">📘 ' + esc(bookName(b))
            + ' <button type="button" data-bkrm="' + b + '" data-bkcrew="' + k + '" aria-label="' + esc(bookName(b)) + ' 장착 해제" title="장착 해제">✕</button></span>';
        }).join('') + '</div>'
      : '<div class="rs-none">장착한 교본이 없습니다 — 아래에서 골라 최대 ' + CREW_BOOK_MAX + '권까지 끼울 수 있습니다.</div>';
    var bookFull = arr.length >= CREW_BOOK_SLOTS;
    var owned = BOOKS.filter(function (b) { return bookHave(b.k) && bookFree(b.k) > 0 && arr.indexOf(b.k) < 0; });
    var adds = bookFull
      ? '<p class="rs-note">📘 교본 3칸이 모두 찼습니다 — 다른 교본을 끼우려면 위에서 ✕로 하나를 해제하세요.</p>'
      : (owned.length
        ? '<div class="rs-add">' + owned.map(function (b) {
            return '<button type="button" data-bkmount="' + b.k + '" data-bkcrew="' + k + '" title="' + esc(bookEffOf(b.k)) + '">+ ' + b.nm + '</button>';
          }).join('') + '</div>'
        : '<p class="rs-note">끼울 수 있는 여유 교본이 없습니다 — 🛍️ 상점에서 교본을 구매하세요.</p>');
    var mul = crewBookMul(k);
    var eff = arr.length
      ? '<p class="rs-note">교본 노출 배수 <b>×' + mul.toFixed(2) + '</b> (추세 국면 연동 · 하락추세엔 절반) · '
        + arr.map(function (b) { return esc(bookName(b)) + ' — ' + bookEffOf(b); }).join(' · ') + '</p>'
      : '';
    var fl = FURN.filter(function (f) { return furnHave(f.k); });
    var furn = (fl.length
      ? '<div class="rs-furn">' + fl.map(function (f) { return '<span>' + f.em + ' ' + f.nm + ' · ' + f.note + '</span>'; }).join('') + '</div>'
        + '<p class="rs-note">가구·고문·전략실 합산 — 팀원 수익 <b>+' + furnProfit() + '%</b> · 전원 충성도 <b>+' + furnLoyal() + '%</b></p>'
      : '<div class="rs-none">보유한 인테리어 가구가 없습니다 — 🛍️ 상점에서 사무실 가구를 구매하면 수익·충성도 버프가 붙습니다.</div>');
    return '<div class="rs-top">'
      + '<span class="rs-ph">' + (face ? '<img alt="' + esc(c.nm) + ' 실사 사진" src="' + face + '">' : '<span class="rs-em">' + c.em + '</span>') + '</span>'
      + '<div class="rs-who">'
      + '<h3>👤 ' + esc(personName(rsP)) + ' <b class="crew-lv">' + c.em + ' ' + esc(c.nm) + '</b>'
        + ' <b class="rs-rank">' + esc(rank) + '</b> <b class="crew-lv">Lv.' + lv + (lv >= 5 ? ' MAX' : '') + '</b>'
        + (canManageCrew() ? ' <button type="button" class="rs-ren" data-rn="' + (rsP ? rsP.id : '') + '" title="이름 수정" aria-label="이름 수정">✏️</button>' : '')
        + (canManageCrew() && rsP ? ' <button type="button" class="rs-fire" data-fire="' + rsP.id + '" title="해고 — 정원 비우기">🗑️ 해고</button>' : '')
        + '</h3>' + lvBarHTML(pXp(rsP), 'ai')
      + '<p class="rs-line">“' + esc(c.say || '') + '”</p>'
      + '<p class="rs-skill">🎯 ' + esc(c.skill || '전문 기법') + '</p>'
       + (typeof tasteLineHTML === 'function' ? tasteLineHTML(k) : '')
       + (rsP && typeof crewTaste === 'function' ? '<p class="rs-skill"><button type="button" class="vip-back" data-gift-open="crew:' + rsP.id + ':' + esc(crewTaste(k)) + '">🎁 선물 주기 (취향 +12)</button></p>' : '')
      + '<p class="rs-skill">🏢 ' + esc(SHOP.company || '내 회사') + ' · 충성심 <b>' + loy + '%</b> ' + loyalWord(loy)
        + (loy < 40 ? ' · 📄 이적 희망' : '') + '</p>'
      + '<p class="rs-skill">🏢 부서 <b>' + (dObj ? esc(dObj.nm) + ' [' + (DEPT_TENDS[dObj.tend] || '') + ']' : '미배정')
        + '</b>' + (dLead && rsP && dLead.id === rsP.id ? ' · 👑 부서장' : '') + '</p>'
      + (dChem && dChem.tags.length ? '<p class="rs-skill rs-chem">' + dChem.tags.map(function (t) {
          return '<span class="chem-b' + (/황금/.test(t) ? ' up' : '') + '">💞 ' + esc(t) + '</span>';
        }).join(' ') + '</p>' : '')
      + (cp ? '<p class="rs-skill"><span class="couple-b">' + coupleText(rsP) + '</span>'
        + (cp.dept === (rsP ? rsP.dept : '') ? ' <span class="chem-b up">💞 커플 시너지 충성+5%·수익+2%</span>' : ' <span class="chem-b">💔 다른 부서 — 충성도 −8% 적용</span>')
        + '</p>' : '')
      + '</div></div>'
      + rankTableHTML('rs-rank')
      + '<div class="rs-grid">'
      + '<div class="rs-k"><span>💰 몸값</span><b>' + hqGold(val) + '</b></div>'
      + '<div class="rs-k"><span>📅 급여/일</span><b>' + hqGold(sal) + '/일</b></div>'
      + '<div class="rs-k"><span>📈 누적 수익</span><b class="' + cls + '">' + hqSigned(pnl) + '</b></div>'
      + '<div class="rs-k"><span>❤️ 충성심</span><b>' + loy + '% · ' + loyalWord(loy) + '</b></div>'
      + '<div class="rs-k"><span>🌤️ 오늘 예상 손익</span><b class="' + (day >= 0 ? 'up' : 'dn') + '">' + hqSigned(day) + '</b></div>'
      + '<div class="rs-k"><span>⚡ 오늘 실제 일급</span><b>' + hqGold(payToday) + ' <em>(' + (crewPayMul(day, def) < 1 ? '감면 · ' + crewRegime() : '정상') + ')</em></b></div>'
      + '</div>'
      + '<div class="rs-sec"><div class="rs-sec-h">🎯 투자 성향 <em>직종·성격에 맞춘 운용 스타일</em></div>'
      + '<div class="rs-ret">' + crewTendText(k) + ' · <b>📈 ' + personRetText(rsP) + '</b></div></div>'
      + (typeof ck6TradeLogHTML === 'function' ? ck6TradeLogHTML(rsP ? rsP.id : k) : '')
      + '<div class="rs-sec"><div class="rs-sec-h">🎒 장착 현황 <em>' + equipSlotText(rsP)
        + ' · 교본과 보조아이템은 각각 3칸(총 6칸)</em></div>'
      + bks + adds + eff
      + '<div class="rs-bks" style="margin-top:7px">' + (itemArr.length ? itemArr.map(function (ik) {
          var it = itemInfo(ik) || {};
          return '<span class="rs-bk item-bk">' + (it.em || '🎒') + ' ' + esc(it.nm || '') + ' <b class="bk-pct">' + esc(it.note || '') + '</b>'
            + ' <button type="button" data-itemrm="' + ik + '" data-bkcrew="' + (rsP ? rsP.id : '') + '" aria-label="' + esc(it.nm || '') + ' 해제" title="장착 해제">✕</button></span>';
        }).join('') : '<span class="rs-none">장착한 보조 아이템이 없습니다 — 아래에서 골라 보조아이템 3칸까지 끼울 수 있습니다.</span>') + '</div>'
      + (itemArr.length >= CREW_ITEM_SLOTS
        ? '<p class="rs-note">🎒 보조아이템 3칸이 모두 찼습니다 — 다른 아이템을 끼우려면 위에서 ✕로 하나를 해제하세요.</p>'
        : (ITEMS.filter(function (it) { return itemFree(it.k) > 0; }).length
          ? '<div class="rs-add">' + ITEMS.filter(function (it) { return itemFree(it.k) > 0; }).map(function (it) {
              return '<button type="button" data-itemadd="' + it.k + '" data-bkcrew="' + (rsP ? rsP.id : '') + '" title="' + esc(it.note) + '">+ ' + it.em + ' ' + esc(it.nm)
                + ' <em style="font-style:normal;color:#7BE7B0">(여유 ' + itemFree(it.k) + ')</em></button>';
            }).join('') + '</div>'
          : '<p class="rs-note">여유 있는 보조아이템이 없습니다 — 🛍️ 상점에서 아이템을 구매하세요.</p>'))
      + (function () {
          if (bookFull) return '';
          var fr = BOOKS.filter(function (b) { return bookFree(b.k) > 0; });
          if (!fr.length) return '';                     /* 여유 0권이면 줄 자체를 숨긴다 */
          return '<p class="rs-note">📘 교본 여유 — ' + fr.map(function (b) {
            return esc(bookName(b.k)) + ' ' + bookFree(b.k) + '권';
          }).join(' · ') + '</p>';
        })() + '</div>'
      + '<div class="rs-sec"><div class="rs-sec-h">👥 팀 구성 <em>팀원 ' + crewPeople().length + '명 · 부서를 누르면 그 직원 이력서로 바로 전환</em></div>'
      + resumeTeamHTML(rsP) + '</div>'
      + '<div class="rs-sec"><div class="rs-sec-h">🛋️ 회사 가구 버프 <em>사무실 인테리어가 팀원 운용에 반영됩니다</em></div>' + furn + '</div>';
  }
  /* 👥 팀 구성 — 2026-11-29 2차 안건 ④: 부서별(1팀 [🛡️ 방어] · 2팀 … · 미배치)로 묶고,
     각 칩에 직종·부서를 표시하며 누르면 그 직원 이력서로 즉시 전환한다(모달 스크롤은 맨 위로). */
  function resumeTeamHTML(curP) {
    var meId = curP ? curP.id : '';
    var chip = function (q) {
      var qc = crewInfo(q.role) || {}, d = deptById(q.dept), on = (q.id === meId);
      return '<button type="button" class="rs-p' + (on ? ' on' : '') + '" data-resume="' + q.id + '"'
        + ' title="' + esc(personName(q) + ' · ' + (qc.nm || '') + ' · ' + (d ? d.nm : '미배치')) + '">'
        + (coupleOf(q) ? '💘' : '') + (crewSex(q) === 'f' ? '👩' : '👨') + ' ' + esc(personName(q))
        + ' <i>' + esc(qc.nm || '') + (d ? ' · ' + esc(d.nm) : '') + '</i></button>';
    };
    var grp = function (nm, tend, mem) {
      return '<div class="rs-tg"><div class="rs-tg-h">🏢 ' + esc(nm)
        + (tend ? ' <span class="dt dt-' + tend + '">' + (DEPT_TENDS[tend] || '') + '</span>' : '')
        + '<em class="cnt">' + mem.length + '명</em></div><div class="rs-tm">'
        + (mem.length ? mem.map(chip).join('') : '<span class="rs-none">부서원 없음 — 팀원 행의 부서 칸에서 배정하세요</span>')
        + '</div></div>';
    };
    if (!crewPeople().length) return '<div class="rs-none">아직 팀원이 없습니다 — 🛍️ 상점에서 채용하세요.</div>';
    var out = depts().map(function (d) { return grp(d.nm, d.tend, deptMembers(d.id)); }).join('');
    out += grp('미배치', '', crewPeople().filter(function (p) { return !deptById(p.dept); }));
    return '<div class="rs-team">' + out + '</div>';
  }
  function paintResume(k) {
    var m = document.getElementById('resumeModal'), body = document.getElementById('rsBody');
    if (!m || !body) return;
    var c = crewInfo(k);
    if (!c) return;
    m.setAttribute('data-crew', k);
    body.innerHTML = resumeHTML(k);
    var t = document.getElementById('rsTitle'), sub = document.getElementById('rsSub');
    if (t) t.textContent = c.em + ' ' + c.nm + ' 이력서';
    if (sub) sub.textContent = (SHOP.company ? '🏢 ' + SHOP.company + ' · ' : '') + crewRank(k) + ' Lv.' + crewLevel(k)
      + ' · 📘 ' + bookSlotText(resolvePerson(k)) + ' · 🎒 ' + itemSlotText(resolvePerson(k));
  }
  function openResume(k) {
    var m = document.getElementById('resumeModal');
    if (!m || !crewInfo(k)) return;
    paintResume(k);
    m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
    /* ④ 팀 구성에서 다른 직원을 누르면 그 이력서 첫 줄부터 보이게 스크롤을 맨 위로 */
    var b = m.querySelector('.hq-body');
    if (b) b.scrollTop = 0;
  }
  function closeResume() {
    var m = document.getElementById('resumeModal');
    if (!m) return;
    m.classList.remove('open'); m.setAttribute('aria-hidden', 'true');
  }
  function crewBuy(k, qty, conf) {
    var c = crewInfo(k);
    if (!c) return;
    if (!hqCan('crew')) { hqToast('👥 AI 팀원은 회사 설립 후 채용할 수 있습니다', 'warn'); return; }
    if (!conf) {
      var avail = crewRoom();
      if (avail <= 0) { hqToast('🔒 AI 팀원 고용 정원이 가득 찼습니다', 'warn'); return; }
      var q0 = Math.max(1, Math.min(Math.floor(Number(qty) || 1), avail)), cost0 = adminMode() ? 0 : c.price * q0, bal0 = shopBalance();
      ckConfirm('👥 <b>' + esc(c.nm) + '</b> ' + q0 + '명을 채용하시겠습니까?<br>'
        + (q0 > 1 ? '총 <b>' + hqGold(cost0) + '</b> (' + hqGold(c.price) + ' × ' + q0 + ') · ' : '총 <b>' + hqGold(cost0) + '</b> · ')
        + '채용 후 잔액 <b>' + hqGold(Math.max(0, bal0 - cost0)) + '</b><br>급여/일 <b>'
        + hqGold(crewCardPay(c) * q0) + '</b> · ' + crewCommText(c)
        + (c.strategy ? '<br>🧭 정산 — 그 거래일(일봉 종가 판단 → 다음 시가) <b>실제 체결 손익</b>만 · 관망일 <b>0 G</b>' : ''),
        function () { crewBuy(k, q0, true); }, { ok: '채용' });
      return;
    }
    if (!canManageCrew()) {
      hqToast('🏢 회사를 설립한 대표만 AI 팀원을 채용할 수 있습니다 — 먼저 창업하세요', 'warn');
      return;
    }
    var have = crewHave(k);
    var room = crewRoom();
    if (room <= 0) {
      hqToast('👥 사무실 정원(' + (crewCap() === Infinity ? '무제한' : crewCap() + '명') + ')이 가득 찼습니다 — 🏛️ 더 큰 사무실로 이사하면 정원이 늘어납니다', 'warn');
      return;
    }
    qty = Math.max(1, Math.min(Math.floor(Number(qty) || 1), room));
    var cost = adminMode() ? 0 : c.price * qty, bal = shopBalance();
    if (cost > bal + 1e-9) {
      hqToast('잔액이 부족합니다 — ' + c.nm + ' ' + qty + '명 ' + hqGold(cost) + ' · 보유 ' + hqGold(bal), 'warn');
      return;
    }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + cost) * 100) / 100;
    var add = [];
    for (var i = 0; i < qty; i++) add.push(c.k);
    /* 👤 새로 뽑은 사람마다 독립 객체 + 중복 없는 한국어 이름 */
    var got = addPeople(k, qty);
    SHOP.at = new Date().toISOString();
    shopSave(); paintShop(); lbPush(true);
    hqToast('👥 ' + (got.length === 1 ? '👤 ' + got[0] + ' · ' + c.nm + ' 채용'
        : got.join(' · ') + ' · ' + c.nm + ' ' + qty + '명 채용') + ' — ' + hqGold(cost) + ' 차감 · '
        + (c.strategy ? '🧭 실체결 정산(그 거래일 체결 손익 · 관망일 0 G)' : ('오늘 손익 ' + hqSigned(crewOneDay(c) * qty)))
        + ' · 보유 ' + crewHave(k) + '명 · 정원 ' + (crewCap() === Infinity ? '무제한' : crewCap() + '명'), 'ok');
  }
  /* 🛡️ P1 (2026-11-29) — 급여 감면 배율.
     · 하락장 방어(운용 35% 노출)인 날은 일급도 같은 비율로 줄인다.
     · 그날 마이너스를 낸 팀원은 일급을 40% 더 감면한다.
     → 방어 모드에서도 9종이 매일 무조건 적자로 고정되지 않게 균형을 맞춘다. */
  function crewPayMul(dayPnl, def) {
    def = (def == null) ? crewDefense() : def;
    var m = def < 1 ? Math.max(0.3, def) : 1;
    if (hqNum(dayPnl) < 0) m *= 0.4;
    return Math.round(m * 100) / 100;
  }
  /* 오늘 실제로 나갈 일급 합계 — 정산과 같은 식(방어·손실일 감면 반영) */
  function crewPayToday() {
    var def = crewDefense(), sum = 0;
    crewPeople().forEach(function (p) {
      if (crewIsResearchSupport(p.role)) {
        var m = SHOP.morning;
        var actual = (m && m.day === quizToday() && m.crewSupportPay) || {};
        sum += Object.hasOwn(actual, p.id) ? hqNum(actual[p.id]) : personSal(p);
        return;
      }
      if (crewPayoutBlocked(p.role)) {          /* 🧭 전략 팀원 — 시장 배율 없이 오늘 정산된 손익의 감면만 */
        sum += personSal(p) * strategyPayMul(strategyPnlOf(p));
        return;
      }
      sum += personSal(p) * crewPayMul(personDayNet(p), def);
    });
    return Math.round(sum * 100) / 100;
  }
  /* 매일 1회 — 팀원들이 벌어온 수입을 총수익금에 더한다 */
  function crewSettle() {
    try { crewPeopleInit(); } catch (e) { try { console.error('crewPeopleInit@settle', e && (e.stack || e)); } catch (_) {} }
    if (!crewPeople().length) return 0;
    var today = quizToday();
    if (SHOP.crewDay === today) return 0;
    var def = crewDefense();
    var gross = 0, pay = 0, base = 0, parts = [];
    crewPeople().forEach(function (p) {
      var v, rec = null, mul = null;
      if (crewIsResearchSupport(p.role)) {
        parts.push({p:p, v:0, pay:0, support:true});
        return;
      }
      if (crewPayoutBlocked(p.role)) {
        /* 🧭 전략 팀원 — 하루 손익 = 그 거래일 실제 체결 실현손익(settleDay). QQQ 등락을 읽지 않는다.
           · 같은 거래일을 두 번 정산하지 않는다(duplicate = 이미 지급된 봉 → 이 사람은 건너뛴다).
           · 체결이 없는 관망일·아직 봉이 없으면 realized 0 — 일급만 나간다(기존 팀원과 같은 급여 규칙). */
        rec = crewStrategySettle(p);
        if (rec && rec.duplicate) return;
        v = (rec && rec.ok) ? hqNum(rec.realized) : 0;
        mul = strategyPayMul(v);
      } else {
        v = personDayNet(p);
        mul = crewPayMul(v, def);
      }
      var sal = personSal(p), pp = Math.round(sal * mul * 100) / 100;
      gross += v; pay += pp; base += sal;
      parts.push({ p: p, v: v, pay: pp, strat: (rec && rec.ok) ? rec : null,
        available: !crewPayoutBlocked(p.role) || !!(rec && rec.ok) });
    });
    var researchAvg = crewResearchAverages(parts, new Set(depts().map(function(d) { return d.id; })));
    var supportPay = Object.create(null);
    parts.forEach(function(x) {
      if (!x.support) return;
      x.v = researchAvg(x.p);
      var sal = personSal(x.p);
      x.pay = Math.round(sal * strategyPayMul(x.v) * 100) / 100;
      supportPay[x.p.id] = x.pay;
      gross += x.v; pay += x.pay; base += sal;
    });
    gross = Math.round(gross * 100) / 100;
    pay = Math.round(pay * 100) / 100;
    var fee = crewBonusFee(gross, parts);
    var gain = Math.round((gross - pay - fee) * 100) / 100;
    /* 🛡️ P1 — 하루 손익 상한(총순자산 6% · 이익/손실 대칭). 걸리면 팀원별 순수익·경험치도 같은
       비율로 줄여 화면 숫자와 지갑이 어긋나지 않게 한다. */
    var capGain = Math.round(Math.max(0, hqTotalNet()) * CREW_DAY_CAP * 100) / 100;
    var capScale = 1;
    if (gain > capGain && gain > 0) {
      capScale = capGain / gain;
      parts.forEach(function (x) { x.v = Math.round(hqNum(x.v) * capScale * 100) / 100; });
      gross = Math.round(gross * capScale * 100) / 100;
      fee = crewBonusFee(gross, parts);
      gain = Math.min(capGain, Math.round((gross - pay - fee) * 100) / 100);
    } else if (gain < -capGain && gain < 0) {
      /* 🧪 #913 — 손실에도 같은 상한. 예전엔 이익만 깎아 손실일엔 캡이 아무 일도 하지 않았다. */
      capScale = -capGain / gain;
      parts.forEach(function (x) { x.v = Math.round(hqNum(x.v) * capScale * 100) / 100; });
      gross = Math.round(gross * capScale * 100) / 100;
      fee = crewBonusFee(gross, parts);
      gain = Math.max(-capGain, Math.round((gross - pay - fee) * 100) / 100);
    }
    SHOP.prize = Math.round((hqNum(SHOP.prize) + gain) * 100) / 100;
    /* 팀원 개인 누적 수익·경험치 — 한 명 한 명 따로 쌓인다 */
    parts.forEach(function (x) {
      if (!x.support) personRetTick(x.p, x.v);
      var v = Math.round((x.v - x.pay - crewFeeOf(x.p, x.v)) * 100) / 100;
      x.p.pnl = Math.round((hqNum(x.p.pnl) + v) * 100) / 100;
      if (v > 0) {
        x.p.xp = Math.round((hqNum(x.p.xp) + v) * 100) / 100;
        x.p.lv = lvOf(pXp(x.p), 'ai');
      }
    });
    SHOP.crewDay = today;
    /* 🧭 전략 팀원 오늘 정산 요약 — 거래일·실현손익·체결 수(정산 기록 그대로) */
    var strat = parts.filter(function (x) { return x.strat && x.strat.ok; }).map(function (x) {
      return { name: personName(x.p), crewKey: x.p.role, barDate: x.strat.barDate,
        realized: hqNum(x.strat.realized), fills: hqNum(x.strat.fillsCount), idle: !!x.strat.idle };
    });
    SHOP.morning = { day: today, crewGain: gain, crewCap: capScale < 1 ? 1 : 0, gross: gross, crewPay: pay,
      crewFee: fee, crewBase: Math.round(base * 100) / 100,
      crewCut: Math.round((base - pay) * 100) / 100, def: def,
      crewStrategy: strat,
      crewSupport: Math.round(parts.reduce(function(sum,x) { return sum + (x.support ? x.v : 0); }, 0) * 100) / 100,
      crewSupportPay: supportPay,
      pay: hqNum((SHOP.morning || {}).pay) };
    shopSave();
    loyalOfficeTick(); resumeTick();
    try { staffLoyalTick(); } catch (e) {}        /* ❤️ 12차 — 비서·고문 하루 충성심 정산 */
    setTimeout(function () {
      try { paintShop(); lbPush(true); } catch (e) {}
      var cutTxt = (base - pay) > 0.5 ? ' · 급여 감면 −' + hqGold(base - pay) : '';
      hqToast(gain >= 0
        ? '💼 내 팀원들이 오늘 리서치 수익 ' + hqSigned(gain) + '을 벌어왔습니다! (운용 ' + hqSigned(gross) + ' − 급여 ' + hqGold(pay) + cutTxt + ')'
        : '💼 오늘 장이 밀려 팀원 손익 ' + hqSigned(gain) + ' — 내일 만회하겠습니다 (운용 ' + hqSigned(gross) + ' − 급여 ' + hqGold(pay) + cutTxt + ')',
        gain >= 0 ? 'ok' : 'warn');
    }, 3200);
    return gain;
  }
  /* ── ☀️ 출근 정산 — 미창업 직급 일급(1일 1회) + AI 팀원 손익 → 모닝 리포트 1회 ── */
  function rankPaySettle() {
    var today = quizToday();
    if (SHOP.payDay === today) return 0;
    /* 회장·대표(관리자)는 사다리 밖 고정 직급 — 일급 대상이 아니다. 창업 후엔 회사 수익이 보수.
       🛠️ P0-2 — 이때는 payDay 를 적지 않는다. 예전에는 지급 없이 날짜만 적어서, 배너를 ✕ 로 닫은
       게스트가 회장 고정 직급에 걸린 첫날 일급이 영영 사라졌다. */
    if (SHOP.company || tierFixed(lbName())) { shopSave(); return 0; }   /* 대표·회장은 일급 없음 */
    var pay = myDailyPay();
    /* 2026-11-29 — 일급은 현금에만 더한다(승진 기준 pnl 은 건드리지 않는다) */
    if (!(pay > 0)) return 0;
    SHOP.payDay = today;                          /* 실제로 지급한 날에만 기록 */
    SHOP.earn = Math.round((hqNum(SHOP.earn) + pay) * 100) / 100;
    SHOP.salarySum = Math.round((hqNum(SHOP.salarySum) + pay) * 100) / 100;
    shopSave();
    return pay;
  }
  function showMorning(rep) {
    var m = document.getElementById('morningModal');
    if (!m || !rep) return;
    /* 🪄 B안(2026-11-30 사본 프리뷰) — 첫 진입 레이어는 1장만.
       ① 이름을 정하기 전(입장 창이 떠 있는 상태)에는 리포트를 열지 않는다.
       ② 첫 입장 직후 세션은 전면 리포트 대신 환영 토스트 1개로 대신한다(nameFirstWelcome). */
    try { if (window.__nameGate || window.__firstWelcome) return; } catch (e) {}
    SHOP.morningSeen = rep.day;
    shopSave();
    var tier = myRank(), gain = hqNum(rep.crewGain), pay = hqNum(rep.pay), sum = gain + pay;
    var body = document.getElementById('morningBody');
    if (!body) return;
    body.innerHTML =
      '<div class="mr-hero"><span class="mr-k">☀️ 출근 리포트</span>'
      + '<span class="mr-day">' + esc(String(rep.day || '')) + ' 정산</span>'
      + '<b class="mr-net ' + (sum >= 0 ? 'up' : 'down') + '">' + hqSigned(sum) + '</b>'
      + '<i class="mr-sub">오늘 정산으로 늘어난 내 총수익금</i></div>'
      + '<div class="mr-grid">'
      + '<div class="mr-c"><span>' + (SHOP.company ? '🏢 내 회사 수익' : '💼 내 직급 일급') + '</span>'
      + '<b class="' + (pay >= 0 ? 'up' : 'down') + '">' + hqSigned(pay) + '</b>'
      + '<i>' + esc(tier) + (SHOP.company ? ' · 🏢 ' + esc(SHOP.company) : ' · ' + hqGold(myDailyPay()) + '/일') + '</i></div>'
      + '<div class="mr-c"><span>👥 AI 팀원 손익</span>'
      + '<b class="' + (gain >= 0 ? 'up' : 'down') + '">' + hqSigned(gain) + '</b>'
      + '<i>운용 ' + hqSigned(hqNum(rep.gross)) + ' − 급여 ' + hqGold(hqNum(rep.crewPay)) + '</i></div>'
      + '<div class="mr-c"><span>🪙 지갑 잔액</span><b>' + hqGold(shopBalance()) + '</b>'
      + '<i>총수익 ' + hqSigned(shopPnl()) + '</i></div>'
      + '<div class="mr-c"><span>🎖️ 내 직급</span><b>' + esc(tier) + '</b>'
      + '<i>' + (SHOP.company ? '대표 · 팀원 ' + crewCount() + '명' : '일급 ' + hqGold(myDailyPay()) + '/일 · 창업하면 대표') + '</i></div>'
      + '</div>'
      + bankMorningHTML(rep)
      + '<p class="mr-foot">' + (SHOP.company
        ? '오늘도 팀원들과 좋은 하루 되세요 — 🏢 내 사무실에서 인사·보상을 관리할 수 있습니다.'
        : '직급이 오를수록 일급이 커집니다 — 승진은 <b>총수익</b>(주식·코인·AI 팀원의 확정 손익)으로만 오르고, 퀴즈 보상·일급은 총수익에 들어가지 않습니다.') + '</p>';
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }
  function closeMorning() {
    var m = document.getElementById('morningModal');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  TIERS = [[15000, '부사장'], [10000, '실장'], [7500, '부서장'],
               [5000, '팀장'], [3000, '수석'], [1500, '책임'], [500, '선임']];
  CREW_FACE = {
    analyst:  ['cf-quant', 'cm-data', 'gf-navy', 'gm-glasses'],
    value:    ['cm-data', 'cf-quant', 'gm-beige', 'gf-beige'],
    candle:   ['gf-black', 'gm-black', 'cf-swing', 'cm-fresh'],
    scout:    ['cf-swing', 'gm-tux', 'gf-gold', 'cm-macro'],
    elliott:  ['cf-wave', 'gm-burgundy', 'gf-burgundy', 'cm-risk'],
    ichimoku: ['cm-macro', 'cf-quant', 'gm-glasses', 'gf-glasses'],
    momentum: ['gm-tux', 'cf-swing', 'gf-tux', 'cm-fresh'],
    vcp:      ['gf-silver', 'gm-silver', 'cm-data', 'cf-fresh'],
    guard:    ['cm-risk', 'gf-crown', 'gm-silver', 'cf-wave'],
    macro:    ['gm-beige', 'cf-wave', 'gf-beige', 'cm-risk'],
    factor:   ['gm-glasses', 'cf-quant', 'cm-data', 'gf-glasses'],
    pm:       ['gf-crown', 'cm-risk', 'gm-crown', 'cf-quant'],
    intern1:  ['cf-fresh', 'cm-fresh', 'gf-navy', 'gm-navy'],
    intern2:  ['cm-fresh', 'cf-fresh', 'gm-navy', 'gf-navy'],
    intern3:  ['gf-navy', 'gm-navy', 'cf-fresh', 'cm-data'],
    /* 🧭 전략 체결 팀원 12장(레벨1 6 + 고레벨 6) — 초상화 세트(상점 카드·이력서·스카우트 공통) */
    sh_rebound:   ['cm-risk', 'gf-black', 'cf-swing', 'gm-navy'],
    sh_breakout:  ['gm-glasses', 'cf-quant', 'cm-data', 'gf-navy'],
    sh_engulfing: ['cf-swing', 'gm-black', 'gf-gold', 'cm-fresh'],
    sh_pullback:  ['cf-quant', 'gm-beige', 'cm-risk', 'gf-beige'],
    lg_turtle:    ['gm-silver', 'cf-wave', 'gf-silver', 'cm-macro'],
    lg_vcp:       ['gf-silver', 'cm-data', 'cf-fresh', 'gm-tux']
  };
  CREW = [
    { k: 'analyst', strategy: true, em: '📊', nm: '추세 애널리스트', price: 1100, alloc: 40000, beta: 1.0, pay: 32,
      cap: '운용 1,000 G · 안정 추세형 · 일급 40 G',
      skill: '20일선·60일선 위 진입 · 20일선 아래 청산 · 다음 일봉 시가 체결',
      say: '리서치 노트 정리해 뒀습니다 — 오늘은 거래량이 붙은 돌파 종목부터 보시죠.' },
    { k: 'value', em: '🔍', nm: '실적·밸류 리서처', price: 1400, alloc: 56000, beta: 0.6, pay: 40,
      cap: '운용 1,400 G · 저변동 가치주 · 일급 50 G',
      skill: '실적 서프라이즈 · PER/PBR 밸류 · 현금흐름',
      say: '실적이 좋은데 아직 싼 종목부터 추렸습니다 — 변동성이 낮아 마음이 편합니다.' },
    { k: 'candle', em: '🕯️', nm: '캔들 패턴 스캐너', price: 1550, alloc: 64000, beta: 1.3, pay: 44,
      cap: '운용 1,600 G · 단기 패턴 · 일급 55 G',
      skill: '망치형 · 장악형 · 적삼병 · 갭 패턴',
      say: '오늘 캔들 세 개가 장악형으로 잡혔습니다 — 다음 봉 시가가 관건입니다.' },
    { k: 'scout', em: '⚡', nm: '스윙 스카우터', price: 1950, alloc: 100000, beta: 1.8, pay: 56,
      cap: '운용 2,500 G · 공격 스윙 · 일급 70 G',
      skill: 'RSI(2) · VCP · W쌍바닥 · 다이버전스 단기 반등',
      say: '스윙 후보 3종 스캔했습니다 — 20일선 위, 거래량 1.5배 조건으로 추렸어요.' },
    { k: 'elliott', em: '🌊', nm: '엘리어트 파동가', price: 2200, alloc: 88000, beta: 1.6, pay: 64,
      cap: '운용 2,200 G · 3파 반등 포착 · 일급 80 G',
      skill: '엘리어트 1·3·5파 · ABC 조정 · 피보나치 되돌림',
      say: '지금 2파 조정 끝자리로 보입니다 — 3파 진입 자리를 노려볼 만합니다.' },
    { k: 'ichimoku', em: '☁️', nm: '일목균형표 마스터', price: 2300, alloc: 80000, beta: 1.2, pay: 68,
      cap: '운용 2,000 G · 구름대 추세 · 일급 85 G',
      skill: '구름대 돌파 · 기준선/전환선 교차 · 삼역신호',
      say: '구름대 위로 올라선 종목만 골랐습니다 — 삼역신호가 뜬 자리입니다.' },
    { k: 'momentum', em: '📈', nm: '모멘텀 트레이더', price: 2500, alloc: 104000, beta: 2.0, pay: 72,
      cap: '운용 2,600 G · 상승장 가속 · 일급 90 G',
      skill: '상대강도(RS) · 52주 신고가 · 거래량 폭발',
      say: '상승장에서는 강한 놈이 더 강합니다 — 상대강도 상위로만 갑니다.' },
    { k: 'vcp', em: '💎', nm: 'VCP·쌍바닥헌터', price: 2650, alloc: 96000, beta: 1.5, pay: 76,
      cap: '운용 2,400 G · 수축 돌파 · 일급 95 G',
      skill: 'VCP 변동성 수축 · W쌍바둑 · 넥라인 돌파',
      say: '변동성이 조여든 자리 세 곳 — 거래량 붙어 넥라인 넘으면 바로 갑니다.' },
    { k: 'guard', em: '🛡️', nm: '리스크 가드', price: 2750, alloc: 160000, beta: 0.3, pay: 80,
      cap: '운용 4,000 G · 현금4%+헷지 · 일급 100 G',
      skill: 'QQQ 100/200일선 · 패닉 70% 비중 · MDD 방어 · 헷지',
      say: '손절선과 비중 먼저 점검했습니다 — -10% 상한, 손절 후 10일 재진입 금지 유지 중입니다.' },
    { k: 'macro', em: '🌐', nm: '거시·공포탐욕 매니저', price: 3050, alloc: 120000, beta: 0.8, pay: 88,
      cap: '운용 3,000 G · 심리 역발상 · 일급 110 G',
      skill: 'CNN 공포탐욕 · 금리/연준 · 달러·원자재',
      say: '공포탐욕 24.9, 극단적 공포 구간입니다 — 이 자리는 사는 자리로 봅니다.' },
    { k: 'factor', em: '🤖', nm: '퀀트 팩터 엔지니어', price: 3300, alloc: 128000, beta: 1.1, pay: 96,
      cap: '운용 3,200 G · 팀 시너지 · 일급 120 G',
      skill: '모멘텀·밸류·퀄리티 팩터 · 워크포워드 검증',
      say: '팩터 조합을 다시 돌렸습니다 — 팀 전체 운용 효율이 올라갑니다.' },
    { k: 'pm', em: '👑', nm: '수석 AI 포트폴리오 매니저', price: 4400, alloc: 200000, beta: 1.4, pay: 128,
      cap: '운용 5,000 G · 전체 총괄 · 일급 160 G',
      skill: '자산배분 · 리밸런싱 · 팀 총괄 리스크',
      say: '팀 전체 포지션을 정리했습니다 — 오늘은 현금 비중을 조금 늘려 두겠습니다.' },
    /* ── 🌱 신입 3종 — 저렴한 입문용(작은 운용 자금 · 낮은 일급) ── */
    { k: 'intern1', em: '🌱', nm: '리서치 인턴', price: 450, alloc: 20000, beta: 0.7, pay: 12,
      cap: '운용 500 G · 리서치 보조 · 일급 15 G',
      skill: '뉴스·공시 요약 · 종목 기초 리서치 · 체크리스트',
      say: '회장님, 오늘 뉴스·공시 요약 정리해 왔습니다 — 확인해 보시겠어요?' },
    { k: 'intern2', em: '🐣', nm: '차트 루키', price: 660, alloc: 28000, beta: 0.9, pay: 20,
      cap: '운용 700 G · 차트 연습 · 일급 25 G',
      skill: '이평선·거래량 기초 · 지지/저항 표시 · 패턴 스캔',
      say: '차트 루키입니다! 20일선 위에 있는 종목 표시해 봤어요.' },
    { k: 'intern3', em: '📋', nm: '공시·뉴스 막내', price: 830, alloc: 36000, beta: 0.5, pay: 24,
      cap: '운용 900 G · 공시 모니터 · 일급 30 G',
      skill: 'DART 공시·실적 일정 · 뉴스 모니터 · 이벤트 캘린더',
      say: '공시·뉴스 막내입니다 — 이번 주 실적 발표 일정 정리했습니다.' },
    /* ── ⭐ 고레벨 즉시전력 9종 (2026-11-29 3차 ⑤) — 상점에서 바로 데려오는 경력·시니어·마스터
       · grade = 시작 레벨. 그 레벨의 시작 누적수익(XP)·레벨 보너스%·몸값·해금 직급이 그대로 적용된다.
       · base = 원 직종 — 사진·성향·기법은 원 직종을 그대로 쓰고, 고용가만 등급에 맞춰 올린다.
       · 성과 보수는 Lv.3 15% · Lv.5 18% · Lv.7 20% (신입·일반 Lv.1 은 0%). */
    { k: 'hl_analyst3', strategy: true, base: 'analyst', grade: 3, em: '📊', nm: '추세 애널리스트 · 경력', price: 2100, alloc: 40000, beta: 1.0, pay: 32,
      cap: 'Lv.3 경력 영입 · 운용 1,200 G · 일급 12 G', skill: '20일선·60일선 위 진입 · 20일선 아래 청산 · 다음 일봉 시가 체결',
      say: '3년 차 추세 애널리스트입니다 — 입사 첫날부터 전력에 넣으셔도 됩니다.' },
    { k: 'hl_analyst5', strategy: true, base: 'analyst', grade: 5, em: '📊', nm: '추세 애널리스트 · 시니어', price: 3500, alloc: 40000, beta: 1.0, pay: 32,
      cap: 'Lv.5 시니어 영입 · 운용 1,400 G · 일급 14 G', skill: '20일선·60일선 위 진입 · 20일선 아래 청산 · 다음 일봉 시가 체결',
      say: '시니어 추세 애널리스트입니다 — 팀장급으로 바로 일하겠습니다.' },
    { k: 'hl_analyst7', strategy: true, base: 'analyst', grade: 7, em: '📊', nm: '추세 애널리스트 · 마스터', price: 5500, alloc: 40000, beta: 1.0, pay: 32,
      cap: 'Lv.7 마스터 영입 · 운용 1,600 G · 일급 16 G', skill: '20일선·60일선 위 진입 · 20일선 아래 청산 · 다음 일봉 시가 체결',
      say: '마스터 추세 애널리스트입니다 — 부서장으로서 부서를 이끌겠습니다.' },
    { k: 'hl_scout3', base: 'scout', grade: 3, em: '⚡', nm: '스윙 스카우터 · 경력', price: 3650, alloc: 100000, beta: 1.8, pay: 56,
      cap: 'Lv.3 경력 영입 · 운용 3,000 G · 일급 21 G', skill: 'RSI(2) · VCP · W쌍바닥 · 다이버전스 단기 반등 · 3년 차',
      say: '스윙 3년 차입니다 — 오늘부터 후보를 올리겠습니다.' },
    { k: 'hl_scout5', base: 'scout', grade: 5, em: '⚡', nm: '스윙 스카우터 · 시니어', price: 6200, alloc: 100000, beta: 1.8, pay: 56,
      cap: 'Lv.5 시니어 영입 · 운용 3,500 G · 일급 24 G', skill: 'RSI(2) · VCP · W쌍바닥 · 다이버전스 단기 반등 · 스윙 팀 리드',
      say: '시니어 스윙 스카우터입니다 — 단기 반등 자리를 넓게 보겠습니다.' },
    { k: 'hl_scout7', base: 'scout', grade: 7, em: '⚡', nm: '스윙 스카우터 · 마스터', price: 9600, alloc: 100000, beta: 1.8, pay: 56,
      cap: 'Lv.7 마스터 영입 · 운용 4,000 G · 일급 28 G', skill: 'RSI(2) · VCP · W쌍바닥 · 다이버전스 단기 반등 · 부서장급 스윙',
      say: '스윙 마스터입니다 — 부서장으로 손실 관리까지 맡겠습니다.' },
    { k: 'hl_guard3', base: 'guard', grade: 3, em: '🛡️', nm: '리스크 가드 · 경력', price: 5200, alloc: 160000, beta: 0.3, pay: 80,
      cap: 'Lv.3 경력 영입 · 운용 4,800 G · 일급 30 G', skill: 'QQQ 100/200일선 · 패닉 비중 · MDD 방어 · 헷지 · 3년 차',
      say: '리스크 3년 차입니다 — 손절선부터 다시 세우겠습니다.' },
    { k: 'hl_guard5', base: 'guard', grade: 5, em: '🛡️', nm: '리스크 가드 · 시니어', price: 8800, alloc: 160000, beta: 0.3, pay: 80,
      cap: 'Lv.5 시니어 영입 · 운용 5,600 G · 일급 35 G', skill: 'QQQ 100/200일선 · 패닉 비중 · MDD 방어 · 헷지 · 팀 리스크 총괄',
      say: '시니어 리스크 가드입니다 — 팀 전체 위험 한도를 관리하겠습니다.' },
    { k: 'hl_guard7', base: 'guard', grade: 7, em: '🛡️', nm: '리스크 가드 · 마스터', price: 13800, alloc: 160000, beta: 0.3, pay: 80,
      cap: 'Lv.7 마스터 영입 · 운용 6,400 G · 일급 40 G', skill: 'QQQ 100/200일선 · 패닉 비중 · MDD 방어 · 헷지 · 부서장급 리스크',
      say: '리스크 마스터입니다 — 부서장으로 회사의 마지막 방어선을 맡겠습니다.' }
  ];
  /* 🧭 전략 체결 팀원 12장(단기 4 · 전설 2 → 레벨1 6 + 고레벨 6) — 식별자·전략 잠금·규칙 버전의 **단일 정의**는
     hq/js/hq_crew_strategy_paper.js 의 CREWS/HIGHS 이고, 여기서는 그 카드를 그대로 받아 붙인다.
     (strategy:true 카드는 personDay() 대신 settleDay() 실체결 실현손익으로만 정산된다 — QQQ 등락 금지) */
  try {
    if (window.CKQ_CREW_PAPER) window.CKQ_CREW_PAPER.roster().forEach(function (c) { CREW.push(c); });
  } catch (e) { try { console.error('strategyRoster@boot', e && (e.stack || e)); } catch (_) {} }
  MARKET_MAX_AGE = 3;
try {
    if (/[?&]qa3=1/.test(location.search)) {
      window.__qa3 = {
        deptChem: deptChem, deptLeaderOf: deptLeaderOf, crewCommRate: crewCommRate,
        crewFeeOf: crewFeeOf, crewBonusFee: crewBonusFee, personLv: personLv, personRank: personRank,
        crewValue: crewValue, crewInfo: crewInfo, addPeople: addPeople, crewBaseKey: crewBaseKey,
        crewFaceOf: crewFaceOf, crewTend: crewTend, crewCount: crewCount, crewHave: crewHave,
        adminMode: adminMode, adminVerified: adminVerified, curSlot: curSlot, slotCreate: slotCreate,
        pbContextText: pbContextText, hqTotalNet: hqTotalNet, bank: bank, bankLimit: bankLimit,
        crewSettle: crewSettle, quizToday: quizToday, crewPayToday: crewPayToday,
        crewDaily: crewDaily, personDayNet: personDayNet, personLv: personLv,
        personAlloc: personAlloc, strategyPnlOf: strategyPnlOf, strategyDayOf: strategyDayOf,
        crewStrategySettle: crewStrategySettle, crewPeople: crewPeople,
        charisma: function () { return (typeof charisma === 'function') ? charisma() : -1; },
        charismaParts: function () { return (typeof charismaParts === 'function') ? charismaParts() : null; },
        charismaBonus: function () { return (typeof charismaBonus === 'function') ? charismaBonus() : null; },
        ck6Buy: function (n, p) { return ck6Buy(n, p, true); },
        ck6EquitySettle: function () { return ck6EquitySettle(); },
        ck6EqPct: function (n) { return ck6EqPct(n); },
        ck6Dividend: function (n) { return ck6Dividend(n); },
        ck6Subs: function () { return ck6Subs(); },
        ck6GroupNet: function () { return ck6GroupNet(); },
        ck6TradesOf: function (p) { return ck6TradesOf(p); },
        ck6PlaceCars: function (h) { return ck6PlaceCars(h); },
        paintVisitHub: function () { paintVisitHub(); },
        paintHall: function () { paintHall(); },
        paintCharisma: function () { paintCharisma(); },
        crewCapText: function (c) { return crewCapDesc(c); },
        slotDelete: function (id) { return slotDelete(id); },
        ck6EqReset: function () { SHOP.eqDay = ''; return 1; },
        slotList: function () { return slotList(); },
        slotSaveList: function (a) { return slotSaveList(a); },
        carIns: function () { return (typeof CAR_INS !== 'undefined') ? CAR_INS : null; },
        motorsValue: function () { return motorsValue(); },
        /* 🛠️ 2026-11-30 P0 검수용 훅 */
        shop: function () { return SHOP; }, pnl: function () { return shopPnl(); },
        bal: function () { return shopBalance(); }, myName: function () { return lbName(); },
        tierFixed: function (n) { return tierFixed(n); }, rankPaySettle: function () { return rankPaySettle(); },
        bankDeclare: function (m) { return bankDeclare(m || 'test'); },
        bankTdValue: function () { return bankTdValue(); }, bankDepAll: function () { return bankDepAll(); },
        bankNetWorth: function () { return bankNetWorth(); },
        assetValueMine: function () { return assetValueMine(); }, equityValueMine: function () { return equityValueMine(); },
        investVal: function () { return hqInvestVal(); },
        marketChg: function () { return marketChg(); }, marketFresh: function () { return marketFresh(); },
        battleSend: function (n) { return battleSend(n, true); }, battleSettle: function () { return battleSettle(); },
        battleList: function () { return battleList(); }, aiBattlePnl: function (n, a, d) { return aiBattlePnl(n, a, d); },
        secFitSrc: function (k, id) { return secFitSrc(k, id); }, fitOpen: function (k, id) { return fitOpen(k, id); },
        guestSelf: function () { return guestSelf(); }, ensureGuestName: function () { return ensureGuestName(); },
        pinHash: function (p) { return pinHash(p); }, adminPinCheck: function (p) { return adminPinCheck(p); },
        save: function () { return shopSave(); },
        nameBanner: function () { showNameBanner(false); },
        looks: function () { return NB_LOOK; },
        pickLook: function (v) { return nbPickLook(v); },
        applyName: function (v) { return applyMyName(v); },
        openRoom: function (k) { try { if (typeof openRoom === 'function') return openRoom(k); } catch (e) {} try { document.querySelector('[data-room-open="' + k + '"]').click(); } catch (e) {} },
        carApr: function () { return carApr(); },
        maint: function () { return { day: SHOP.maintDay, m: SHOP.maint || null }; },
        ck6AskAI: function (o) { return ck6AskAI(o); }
      };
    }
  } catch (e) {}
  CREW_RANKS = ['사원', '선임', '책임', '수석', '팀장', '부서장', '실장', '부사장'];
  CREW_RANK_LV = { '사원': 1, '선임': 2, '책임': 3, '수석': 4, '팀장': 5, '부서장': 7, '실장': 9, '부사장': 10 };
  CREW_RANK_RANGE = {
    '사원': 'Lv.1', '선임': 'Lv.2', '책임': 'Lv.3', '수석': 'Lv.4',
    '팀장': 'Lv.5~6', '부서장': 'Lv.7~8', '실장': 'Lv.9', '부사장': 'Lv.10 MAX'
  };
  CREW_PAY_BASE = 0.25;
  CREW_CAP = HQ_RULES.crewCap;
  CREW_NAME_M = [
    '박도현', '최준혁', '강민재', '한지우', '오승현', '임도윤', '서지호', '문가온', '전태오', '고은찬',
    '남기범', '노현우', '권도경', '황시우', '차은결', '구본재', '마세훈', '탁예준', '편서우', '석민규'
  ];
  CREW_NAME_F = [
    '김서연', '이하은', '정유진', '윤서아', '송채원', '백하린', '신예린', '홍수빈', '류시아', '심아라',
    '조미르', '장세아', '안라희', '진소율', '여다인', '추하람', '원지안', '길나윤', '감도현', '석하린'
  ];
  CREW_NAME_POOL = CREW_NAME_M.concat(CREW_NAME_F);
  CREW_LEV = { base: 2.6, step: 0.7, max: 6.0 };
  CREW_DAY_CAP = 0.06;      /* 🧪 #913 3안 — 3% 이익 전용 → 6% 손익 대칭 */
  CREW_TEND = {
    analyst: 'bal', value: 'safe', candle: 'hot', scout: 'hot', elliott: 'hot', ichimoku: 'bal',
    momentum: 'hot', vcp: 'hot', guard: 'safe', macro: 'bal', factor: 'bal', pm: 'bal',
    intern1: 'safe', intern2: 'bal', intern3: 'safe',
    sh_rebound: 'hot', sh_breakout: 'hot', sh_engulfing: 'hot', sh_pullback: 'bal',
    lg_turtle: 'bal', lg_vcp: 'hot'
  };
  TEND_LABEL = { safe: '🛡️ 안정·방어형', bal: '⚖️ 균형·추세형', hot: '🔥 공격·모멘텀형' };
document.addEventListener('click', function (e) {
    var z = e.target.closest('[data-crew-zoom]');
    if (z) { e.preventDefault(); e.stopPropagation(); openCrewZoom(z.getAttribute('data-crew-zoom')); return; }
    if (e.target.closest('#czX') || e.target.id === 'crewZoom') { e.preventDefault(); closeCrewZoom(); }
  });
document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeCrewZoom();
  });
  RANK_PAY = { '사원': 25, '선임': 50, '책임': 90, '수석': 150,
                   '팀장': 225, '부서장': 325, '실장': 450, '부사장': 600 };
});
