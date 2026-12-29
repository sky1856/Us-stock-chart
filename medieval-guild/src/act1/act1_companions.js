/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_companions.js
 *   🤝 1막 1번 동료 합류(정찰대장 토벌 직후) · 실전 동행 AI · 좌상단 미니 파티 초상화 칩
 *   🏠 2막 2번 동료 데이터 · 용병 고용소 v2 UI 패널 — 상단 파티 슬롯 3칸·명패·골드 / 좌측 실제 .glb 3D 360° 쇼케이스
 *      + 핵심 능력치 칩 4개·보조 스킬·가격·금장 버튼 / 우측 2×2 입체 포트레이트 카드 (고용·해제·골드·저장은 v1 그대로)
 *
 * 설계 원칙
 *  · 100% 로컬 · 0원 · 지연 0ms — 대사는 정본 상황별 짧은 로컬 대사 풀(전투·위기·보스·마을 휴식·사냥터 진입).
 *    향후 Gemini Flash 연동 확장 훅만 예약: Act1Companions.setDialogueProvider(fn) → 문자열 반환 시 우선 사용, 실패 시 로컬 폴백.
 *  · 기존 고퀄리티 .glb 재사용(왕실 기사 · 장궁 용병 · 연금술사 · 용병 4종) · 2D 누끼 0건 · 새 .glb 생성 0.
 *  · 신규 독립 모듈(클래식 스크립트 · act1_combat.js 뒤 로드) — 기존 코드 수정은 act1_combat.js 의 최소 훅 3곳뿐.
 *     ① A1.companionMobs() — 활성 존 몹 경량 목록
 *     ② A1.companionHitMob(aiId, dmg, opts) — 동료 전용 타격 경로(플레이어 필살기 게이지·히트스톱과 분리)
 *     ③ onMobStrike(mob, x, z, atk) — 몹 공격이 동료에게도 스칠 때 피해(HP 관리 → 쓰러짐 → 전투 종료/안전 구역 회복, 영구 사망 0)
 *  · 좌상단 미니 파티 칩: 미니맵 오른편 2열 그리드(반투명 다크 글래스 + 앤틱 골드 · HP 미니 바 · 숫자 텍스트 없음)
 *    HUD 실측 getMetrics() 로 배치 → 🐾 강아지 배지 · 《등불의 가호》 링 · 미니맵과 겹침 0.
 *  · 저장(전용 안전 키): `darksalt_act1.companions_v1` — 합류 여부 · 고용 상태 · 명령(집중/방어/대기) · 클래스 배정.
 *    `?mode=new`(새로 시작하기) 이면 초기화.
 *  · QA/디버그: window.Act1Companions (state · party · chips · qaOpenJoin · qaOpenHall · qaSetGold · hire · dismiss · setStance …)
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1Companions) return;

  var MODULE_ID = 'act1_companions';
  var MODULE_VERSION = '2.0.0';
  var STORAGE_KEY = 'darksalt_act1.companions_v1';
  var MAX_SLOTS = 3;

  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function dist2(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function A1() { return window.A1 || null; }
  function S0() { var a = A1(); return a ? a.S : null; }
  function player0() { var a = A1(); return a ? a.player : null; }
  function ext0() { return window.__A1EXT || null; }
  function hudApi() { return window.A1Hud || null; }
  function world0() { return window.Act1World || null; }

  /* ══════════════════════════════════════════════════════════════════════════
   * 단일 기준표 — 직업별 동료 전투 성향
   *   · 근접(전사) 전방 어그로 · 원거리(궁수/도적) 측면 지원 · 마법(광역) · 지원(플레이어 HP < 55% 회복)
   * ══════════════════════════════════════════════════════════════════════════ */
  var CLASS_INFO = {
    warrior: { key: 'warrior', label: '전사', baseRange: 2.05, basicCd: 1.05, basicMul: 1.00, atkMul: 1.00, element: 'steel', defBase: 6, defGrowth: 1.15,
      skillName: '방패 밀치기', skillDesc: '대상 주변 적을 1.7배로 후려치고 밀어낸다', skillKind: 'aoe', skillMul: 1.70, skillCd: 7.0, skillRange: 3.2 },
    ranger: { key: 'ranger', label: '궁수', baseRange: 8.5, basicCd: 1.20, basicMul: 0.95, atkMul: 0.95, element: 'steel', defBase: 4, defGrowth: 0.85,
      skillName: '연속 사격', skillDesc: '가장 가까운 적에게 3연타(0.62배 ×3)를 꽂는다', skillKind: 'volley', skillMul: 0.62, skillHits: 3, skillCd: 6.5, skillRange: 10.0 },
    mage: { key: 'mage', label: '마법사', baseRange: 8.0, basicCd: 1.35, basicMul: 1.00, atkMul: 1.05, element: 'flame', defBase: 3, defGrowth: 0.7,
      skillName: '불꽃 작렬', skillDesc: '대상 주변 2.6m에 1.6배 광역 불꽃을 터뜨린다', skillKind: 'blast', skillMul: 1.60, skillCd: 7.5, skillRange: 9.0 },
    rogue: { key: 'rogue', label: '도적', baseRange: 1.90, basicCd: 0.72, basicMul: 0.72, atkMul: 0.92, element: 'steel', defBase: 4, defGrowth: 0.85,
      skillName: '그림자 연격', skillDesc: '대상을 3연타(0.70배 ×3)로 파고든다', skillKind: 'volley', skillMul: 0.70, skillHits: 3, skillCd: 6.0, skillRange: 2.8 },
    support: { key: 'support', label: '지원가', baseRange: 7.5, basicCd: 1.45, basicMul: 0.85, atkMul: 0.80, element: 'radiant', defBase: 4, defGrowth: 0.85,
      skillName: '등불의 잔향', skillDesc: '플레이어 HP가 55% 아래일 때 최대 HP의 16%를 회복한다', skillKind: 'heal', skillMul: 0, skillCd: 8.0, skillRange: 8.0, healPct: 0.16 }
  };

  /* ══════════════════════════════════════════════════════════════════════════
   * 1막 1번 동료 · 2막 2번 동료 정본 정의
   *   · 1막 1번: 1막 9단계「잿빛 깃발 · 정찰대장」토벌 직후 합류 (4막 구도표 §7 — 1막 후반 9~10단계)
   *   · 2막 2번: 2막 02「잿빛 여관의 세 번째 약속」· 아덴 외성 여관 「잿빛 멧돼지」에서 합류 (데이터/UI 기반 선행)
   * ══════════════════════════════════════════════════════════════════════════ */
  var STORY = {
    c1: {
      id: 'c1', joinOrder: 1, name: '리센', role: '왕실 정찰대 출신 추적자', title: '망루의 추적자',
      joinAct: 1, joinWhen: '1막 9단계 · 잿빛 깃발 정찰대장 토벌 직후',
      quote: '나는 끌려간 사람들의 흔적을 쫓아왔어. 성에서 온 명령서가 여기 있다. 나도 함께 가겠다.',
      joinScene: '정찰대장이 쓰러진 망루 폐허 — 어둠 속에서 한 사람이 걸어 나온다.',
      preferClass: 'warrior', altClass: 'ranger',
      models: {
        warrior: { glb: './assets/models/batch17/b17-npc-royal-knight-sf3d.glb', icon: './assets/icons/glb/b17-npc-royal-knight.png', height: 1.84 },
        ranger: { glb: './assets/glb/merc-longbow-archer.glb', icon: './assets/icons/glb/merc-longbow-archer.png', height: 1.80 }
      }
    },
    c2: {
      id: 'c2', joinOrder: 2, name: '세린', role: '아덴의 문장 해독가 · 지원가', title: '잿빛 여관의 해독가',
      joinAct: 2, joinWhen: '2막 02 · 아덴 외성 여관 「잿빛 멧돼지」',
      quote: '그 표식을 해독할 수 있어. 혼자서는 밝혀내지 못했으니 이번에는 함께 가지.',
      joinScene: '여관의 따뜻한 불빛 아래 — 지도 위에 흩어진 표식 조각을 손짓으로 모은다.',
      preferClass: 'support',
      model: { glb: './assets/models/batch16/b16-npc-alchemist-sf3d.glb', icon: './assets/icons/glb/b16-npc-alchemist.png', height: 1.76 }
    }
  };

  var MERCS = [
    { id: 'merc_warrior', name: '베르크', short: '방패', role: '방패 용병 · 전사', classId: 'warrior', cost: 280,
      glb: './assets/glb/merc-shield-warrior.glb', icon: './assets/icons/glb/merc-shield-warrior.png', height: 1.86,
      portrait: './assets/mercenaries/berk.png',
      desc: '아덴 외성의 오래된 방패를 메고 다니는 노련한 용병. 앞줄에서 적의 시선을 붙든다.' },
    { id: 'merc_archer', name: '리브', short: '장궁', role: '장궁 용병 · 궁수', classId: 'ranger', cost: 240,
      glb: './assets/glb/merc-longbow-archer.glb', icon: './assets/icons/glb/merc-longbow-archer.png', height: 1.80,
      portrait: './assets/mercenaries/liv.png',
      desc: '운하 다리 위에서 이름을 날린 장궁 사수. 멀리서 정확히 약점을 노린다.' },
    { id: 'merc_mage', name: '카일', short: '화염', role: '화염 용병 · 마법사', classId: 'mage', cost: 320,
      glb: './assets/glb/merc-flame-mage.glb', icon: './assets/icons/glb/merc-flame-mage.png', height: 1.82,
      portrait: './assets/mercenaries/kyle.png',
      desc: '붉은 로브의 화염술사. 무리 지은 적 한가운데에 불꽃을 떨어뜨린다.' },
    { id: 'merc_healer', name: '마렌', short: '치유', role: '치유 용병 · 사제', classId: 'support', cost: 260,
      glb: './assets/glb/merc-healer-priest.glb', icon: './assets/icons/glb/merc-healer-priest.png', height: 1.79,
      portrait: './assets/mercenaries/maren.png',
      desc: '성채 대성당에서 내려온 순례 사제. 위태로워진 이의 숨을 등불처럼 붙들어 준다.' }
  ];

  function mercById(id) { for (var i = 0; i < MERCS.length; i++) if (MERCS[i].id === id) return MERCS[i]; return null; }
  function storyById(id) { return STORY[id] || null; }
  function defById(id) { return STORY[id] || mercById(id); }

  /* ══════════════════════════════════════════════════════════════════════════
   * 로컬 대사 풀 (AI/네트워크 비용 0) — 전투 · 위기 · 보스 · 마을 휴식 · 사냥터 진입
   * ══════════════════════════════════════════════════════════════════════════ */
  var LINES = {
    c1: {
      join: '나는 끌려간 사람들의 흔적을 쫓아왔어. 성에서 온 명령서가 여기 있다. 나도 함께 가겠다.',
      combatStart: ['적이다. 내가 앞을 막겠다.', '흔적은 여기서 끊겼군. 조심해.', '거리를 두고 싸우자 — 내가 받쳐 줄게.'],
      lowHp: ['숨 좀 고르게. 내가 시간을 벌겠다.', '물러서! 아직 버틸 수 있어.', '상처가 깊어 — 약을 챙겨.'],
      boss: ['저 잿빛 깃발… 정찰대장이다. 방심하지 마라.', '단단하다. 빈틈을 노려라.'],
      huntEnter: ['발자국이 이어진다. 따라가 보자.', '여기서부터는 조심해야 해. 망루 쪽 흔적과 닮았어.'],
      rest: ['불 곁은 오래간만이군. 숨 좀 돌리지.', '아덴성까지는 아직 멀다. 천천히 가자.'],
      skill: ['받아라!', '어디 한번 막아 봐라.'],
      down: ['으윽… 미안하다. 잠시만 쉬어야겠다.'],
      revive: ['숨이 돌아왔다. 다시 가자.']
    },
    c2: {
      join: '그 표식을 해독할 수 있어. 혼자서는 밝혀내지 못했으니 이번에는 함께 가지.',
      combatStart: ['표식의 주인들이군. 뒤는 맡겨.', '내가 받쳐 줄게 — 무리하지 마.'],
      lowHp: ['상처가 깊어! 잠시 물러서.', '숨을 고르게 — 등불이 아직 네 곁에 있어.'],
      boss: ['이건… 왕실 봉랍과 다른 문양이야. 조심해.'],
      huntEnter: ['이 길의 흔적이 명령서와 닮았어.', '등불을 가까이 둬. 길을 잃지 않게.'],
      rest: ['따뜻한 불이야. 잠시 지도를 펴 보지.', '서두르지 않아도 돼. 준비가 됐으니 출발하자.'],
      skill: ['등불의 잔향 — 숨을 고르게!'],
      down: ['미안해… 잠시 쓰러져 있을게.'],
      revive: ['괜찮아. 다시 일어섰어.']
    },
    merc: {
      join: '값은 셈 쳤으니, 제 몫은 하겠습니다.',
      combatStart: ['좋아, 내가 맡지.', '한 방에 끝내 주지.', '값어치는 하겠다.'],
      lowHp: ['물러서시오! 내가 막겠소.', '숨을 돌리시오 — 아직 죽을 때가 아니오.'],
      boss: ['저 녀석은 한 방이 무겁소. 조심하시오.'],
      huntEnter: ['좋은 사냥터군. 준비됐소?', '발밑을 조심하시오.'],
      rest: ['한숨 돌리시오. 내가 망을 보겠소.', '불 곁이 제일 편하군.'],
      skill: ['받아라!', '내 차례다!'],
      down: ['크윽… 여기까지인가…'],
      revive: ['아직 쓸모는 남았군. 다시 가겠소.']
    }
  };
  var LINE_CD = { combatStart: 14000, lowHp: 22000, boss: 30000, huntEnter: 20000, rest: 45000, skill: 26000, down: 8000, revive: 8000 };

  /* ══════════════════════════════════════════════════════════════════════════
   * 존 경계(동료 이동 클램프)
   * ══════════════════════════════════════════════════════════════════════════ */
  var ZONE_BOUNDS = {
    east: { minX: 2.6, maxX: 133, minZ: -30, maxZ: 28 },
    dungeon_wolf: { minX: -25.6, maxX: 9.2, minZ: -33.8, maxZ: 14.6 },
    dungeon_ore: { minX: -12, maxX: 22.4, minZ: -34.2, maxZ: 14.2 },
    dungeon_crypt: { minX: -17.2, maxX: 9.8, minZ: -43.6, maxZ: 13.2 },
    well_secret: { minX: -8.35, maxX: 8.35, minZ: -5.85, maxZ: 5.85 },
    sunset_road: { minX: 2.6, maxX: 173, minZ: -30, maxZ: 30 },
    gate_hill_road: { minX: 2.6, maxX: 163.6, minZ: -30, maxZ: 26 },
    inn: { minX: -5.05, maxX: 5.05, minZ: -4.05, maxZ: 4.05 }
  };
  var VILLAGE_BOUNDS = { minX: -33, maxX: 48.5, minZ: -46, maxZ: 26 };

  /* ══════════════════════════════════════════════════════════════════════════
   * 상태 · 저장
   * ══════════════════════════════════════════════════════════════════════════ */
  function freshState() {
    return { v: 1, joined: { c1: false, c2: false }, c1Class: null, c2Class: null, hired: [], stance: 'focus', updatedAt: 0 };
  }
  function sanitize(raw) {
    var st = freshState();
    if (!raw || typeof raw !== 'object') return st;
    if (raw.joined && typeof raw.joined === 'object') { st.joined.c1 = !!raw.joined.c1; st.joined.c2 = !!raw.joined.c2; }
    st.c1Class = (raw.c1Class === 'warrior' || raw.c1Class === 'ranger') ? raw.c1Class : null;
    st.c2Class = raw.c2Class === 'support' ? 'support' : null;
    if (Array.isArray(raw.hired)) {
      for (var i = 0; i < raw.hired.length && st.hired.length < MAX_SLOTS; i++) {
        var id = String(raw.hired[i]); if (mercById(id) && st.hired.indexOf(id) < 0) st.hired.push(id);
      }
    }
    st.stance = (raw.stance === 'defend' || raw.stance === 'wait') ? raw.stance : 'focus';
    st.updatedAt = Number(raw.updatedAt) || 0;
    return st;
  }
  function loadState() {
    try {
      var raw = null, s = window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
      if (s) { raw = JSON.parse(s); }
      ST = sanitize(raw);
    } catch (e) { ST = freshState(); }
    return ST;
  }
  function save() {
    ST.updatedAt = Date.now();
    try { if (window.localStorage) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ST)); } catch (e) {}
  }
  function clearSaved() {
    try { if (window.localStorage) window.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  var ST = freshState();
  var inited = false;
  var lastTs = 0, simT = 0;
  var lastZoneKey = null;
  var calmT = 0, combatActive = false;
  var lastSpeechAt = 0, lastRestSpeakAt = 0, lastLowSpeakAt = 0, lastBossSpeakAt = 0, lastCombatSpeakAt = 0, lastHuntSpeakAt = 0;
  var joinPending = false, joinShownFor = null, joinHiddenAt = 0;
  var hallOpen = false, hallPreviewUnlock = false, hallNoteMsg = null, hallNoteKind = '';
  var popOpenFor = null;
  var chipSig = '';
  var ERR = { count: 0, last: null, at: 0 };
  var STATS = { strikes: 0, hits: 0, kills: 0, skills: 0, heals: 0, revives: 0, downs: 0, hitsTaken: 0 };

  /* ══════════════════════════════════════════════════════════════════════════
   * DOM
   * ══════════════════════════════════════════════════════════════════════════ */
  var dom = { party: null, speech: null, pop: null, join: null, hall: null };

  var SPEECH_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M4 5.5h16v10.2H11.2L6.6 19v-3.3H4z" fill="none" stroke="#f6dca0" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 9.4h8M8 12.4h5.4" stroke="#f6dca0" stroke-width="1.4" stroke-linecap="round"/></svg>';

  function buildDom() {
    if (dom.party) return;
    var body = document.body; if (!body) return;

    dom.party = document.createElement('div');
    dom.party.id = 'cpParty'; dom.party.className = 'cp-party'; dom.party.setAttribute('aria-label', '파티 동료');
    body.appendChild(dom.party);

    dom.speech = document.createElement('div');
    dom.speech.id = 'cpSpeech'; dom.speech.className = 'cp-speech cp-hidden'; dom.speech.setAttribute('role', 'status'); dom.speech.setAttribute('aria-live', 'polite');
    body.appendChild(dom.speech);

    dom.pop = document.createElement('div');
    dom.pop.id = 'cpPop'; dom.pop.className = 'cp-pop cp-hidden'; dom.pop.setAttribute('role', 'dialog'); dom.pop.setAttribute('aria-label', '동료 명령');
    body.appendChild(dom.pop);

    dom.join = document.createElement('div');
    dom.join.id = 'cpJoin'; dom.join.className = 'cp-modal cp-hidden';
    dom.join.innerHTML = '<div class="cp-card cp-join-card" role="dialog" aria-modal="true" aria-label="동료 합류">' +
      '<div class="cp-kicker" id="cpJoinKicker">1막 · 첫 번째 동료 합류</div>' +
      '<div class="cp-join__medal"><img id="cpJoinPic" src="" alt=""></div>' +
      '<h2 id="cpJoinName">리센</h2>' +
      '<p class="cp-join__role" id="cpJoinRole">왕실 정찰대 출신 추적자 · 전사</p>' +
      '<blockquote class="cp-join__quote" id="cpJoinQuote"></blockquote>' +
      '<p class="cp-join__meta" id="cpJoinMeta"></p>' +
      '<div class="cp-join__actions"><button type="button" class="cp-btn primary" id="cpJoinOk">동행을 시작한다</button></div>' +
      '</div>';
    body.appendChild(dom.join);

    dom.hall = document.createElement('div');
    dom.hall.id = 'cpHall'; dom.hall.className = 'cp-modal cp-hall cp-hidden';
    body.appendChild(dom.hall);

    dom.party.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.cp-chip') : null; if (!b) return;
      var cid = b.getAttribute('data-cid');
      if (!cid) { openHall(); return; }
      togglePop(cid);
    });
    dom.pop.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.cp-pop__cmd') : null; if (!b) return;
      setStance(b.getAttribute('data-cmd'));
    });
    dom.join.addEventListener('click', function (ev) {
      if (ev.target && ev.target.id === 'cpJoinOk') confirmJoin();
      else if (ev.target === dom.join) { /* 뒤로가기 닫기 금지 — 합류는 확인 후에만 */ }
    });
    dom.hall.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t) return;
      if (t === dom.hall) { closeHall(); return; }
      var closeBtn = t.closest ? t.closest('#cpHallClose') : null; if (closeBtn) { closeHall(); return; }
      var pickBtn = t.closest ? t.closest('[data-pick]') : null; if (pickBtn) { selectMerc(pickBtn.getAttribute('data-pick')); return; }
      var hireBtn = t.closest ? t.closest('[data-hire]') : null; if (hireBtn) { hire(hireBtn.getAttribute('data-hire')); return; }
      var disBtn = t.closest ? t.closest('[data-dismiss]') : null; if (disBtn) { dismiss(disBtn.getAttribute('data-dismiss')); return; }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (hallOpen) { closeHall(); return; }
      if (popOpenFor) { closePop(); return; }
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 파티 · 액터
   * ══════════════════════════════════════════════════════════════════════════ */
  var actors = {};   /* id → actor */

  function partyIds() {
    var out = [];
    if (ST.joined.c1) out.push('c1');
    if (ST.joined.c2) out.push('c2');
    for (var i = 0; i < ST.hired.length; i++) { var id = ST.hired[i]; if (mercById(id) && out.indexOf(id) < 0) out.push(id); if (out.length >= MAX_SLOTS) break; }
    return out.slice(0, MAX_SLOTS);
  }
  function resolveC1Class() {
    if (ST.c1Class === 'warrior' || ST.c1Class === 'ranger') return ST.c1Class;
    var pc = (S0() && S0().classId) || 'warrior';
    /* 근접 역할 우선 · 플레이어 직업과 중복 금지(전사 플레이어만 궁수 추적자로 전환) */
    ST.c1Class = (pc === 'warrior') ? 'ranger' : 'warrior';
    return ST.c1Class;
  }
  function resolveC2Class() {
    /* 2막 2번 동료: 아덴의 문장 해독가 — 지원가(치유). 기본 4직업과 겹치지 않는 지원 직군 */
    ST.c2Class = 'support';
    return 'support';
  }
  function classOf(id) { return id === 'c1' ? resolveC1Class() : (id === 'c2' ? resolveC2Class() : (mercById(id) ? mercById(id).classId : 'warrior')); }
  function modelOf(id) {
    if (id === 'c1') { var d1 = STORY.c1; return d1.models[resolveC1Class()] || d1.models.warrior; }
    if (id === 'c2') return STORY.c2.model;
    var m = mercById(id); return m ? { glb: m.glb, icon: m.icon, height: m.height } : null;
  }
  function nameOf(id) { var d = defById(id); return d ? d.name : id; }
  function roleOf(id) {
    var d = defById(id); if (!d) return '';
    if (id === 'c1') return d.role + ' · ' + CLASS_INFO[classOf(id)].label;
    if (id === 'c2') return d.role;
    return d.role;
  }
  function maxHpFor(lvl, cls) {
    var base = 92 + lvl * 17;
    if (cls === 'support') base = Math.round(base * 0.86);
    if (cls === 'warrior') base = Math.round(base * 1.08);
    return Math.round(base);
  }
  function atkFor(lvl, cls, isMerc) {
    var info = CLASS_INFO[cls] || CLASS_INFO.warrior;
    var base = (7.2 + lvl * 2.35) * info.atkMul * (isMerc ? 1.04 : 1.0);
    return Math.round(base * 10) / 10;
  }

  function ensureActor(id) {
    if (actors[id]) return actors[id];
    var def = defById(id); if (!def) return null;
    var cls = classOf(id);
    var lvl = Math.max(1, (S0() && S0().level) || 1);
    var isMerc = id.indexOf('merc_') === 0;
    var a = {
      id: id, def: def, cls: cls, isMerc: isMerc, lvl: lvl,
      maxHp: maxHpFor(lvl, cls), hp: maxHpFor(lvl, cls), atk: atkFor(lvl, cls, isMerc),
      x: 0, z: 0, yaw: 0, visible: false, moving: false, walkT: Math.random() * 6,
      atkCd: 0.4 + Math.random() * 0.4, skillCd: 2.5 + Math.random() * 2, hitCd: 0, lungeT: 0, lungeDx: 0, lungeDz: 0,
      castT: 0, tintT: 0, down: false, downT: 0, targetId: null, targetT: 0, targetCache: null,
      group: null, glb: null, glbState: 'none', glbErr: null, label: null,
      said: {}, stats: { hits: 0, dmg: 0, kills: 0, skills: 0, heals: 0, downs: 0 }
    };
    actors[id] = a;
    return a;
  }
  function dropActor(id) {
    var a = actors[id]; if (!a) return;
    if (a.group && a.group.parent) a.group.parent.remove(a.group);
    delete actors[id];
  }
  function syncActors() {
    var ids = partyIds();
    for (var i = 0; i < ids.length; i++) ensureActor(ids[i]);
    Object.keys(actors).forEach(function (id) { if (ids.indexOf(id) < 0) dropActor(id); });
  }

  /* ── 3D 비주얼 (r147 WORLD.scene · 기존 .glb 재사용) ── */
  function normalizeCharacter(srcScene, height) {
    var T = window.THREE; if (!T) return null;
    var obj = srcScene.clone(true);
    obj.rotation.y = Math.PI;   /* SF3D 정면(−Z) → 게임 +Z 정면 (강아지 .glb 와 동일 규약) */
    obj.updateMatrixWorld(true);
    var bb = new T.Box3().setFromObject(obj), size = new T.Vector3(); bb.getSize(size);
    var s = size.y > 1e-6 ? height / size.y : 1;
    obj.scale.multiplyScalar(s); obj.updateMatrixWorld(true);
    bb.setFromObject(obj); var c = new T.Vector3(); bb.getCenter(c);
    obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
    obj.updateMatrixWorld(true);
    obj.traverse(function (n) { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; if (n.frustumCulled === false) n.frustumCulled = true; } });
    return obj;
  }
  function makeNameLabel(T, name) {
    try {
      var cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
      var g = cv.getContext('2d');
      g.clearRect(0, 0, 256, 64);
      g.font = '800 32px "Noto Serif KR", "Apple SD Gothic Neo", serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,.95)'; g.shadowBlur = 9;
      g.fillStyle = '#f6dca0'; g.fillText(name, 128, 34);
      var tex = new T.CanvasTexture(cv); tex.minFilter = T.LinearFilter; tex.needsUpdate = true;
      var mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
      var sp = new T.Sprite(mat); sp.scale.set(1.42, 0.355, 1); sp.renderOrder = 8;
      return sp;
    } catch (e) { return null; }
  }
  function ensureVisual(a) {
    var T = window.THREE, W = world0(); if (!T || !W || !W.scene) return;
    if (!a.group) {
      a.group = new T.Group(); a.group.name = 'A1Companion_' + a.id; a.group.visible = false;
      var sh = new T.Mesh(new T.CircleGeometry(0.46, 18), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; sh.name = 'cpShadow'; a.group.add(sh);
      var m = modelOf(a.id);
      if (m && m.height) { a.label = makeNameLabel(T, a.def.name); if (a.label) { a.label.position.set(0, m.height + 0.32, 0); a.group.add(a.label); } }
      W.scene.add(a.group);
    }
    if (a.glbState === 'loading' || a.glbState === 'ok') return;
    var model = modelOf(a.id); if (!model || !model.glb || !T.GLTFLoader) return;
    a.glbState = 'loading';
    try {
      var loader = new T.GLTFLoader();
      loader.load(model.glb, function (gltf) {
        try {
          var sc = gltf.scene || (gltf.scenes && gltf.scenes[0]); if (!sc) { a.glbState = 'err'; return; }
          var obj = normalizeCharacter(sc, model.height || 1.82); if (!obj) { a.glbState = 'err'; return; }
          if (a.glb && a.glb.parent) a.glb.parent.remove(a.glb);
          a.glb = obj; a.group.add(obj); a.glbState = 'ok';
          if (a.label) { a.label.position.set(0, (model.height || 1.82) + 0.28, 0); }
        } catch (e) { a.glbState = 'err'; a.glbErr = String(e && e.message || e); }
      }, undefined, function () { a.glbState = 'err'; });
    } catch (e) { a.glbState = 'err'; a.glbErr = String(e && e.message || e); }
  }

  /* ── 이동 · 자세 ── */
  function zoneKeyNow() {
    var A = A1(); if (!A) return '';
    var ext = ext0();
    return String(A.mode || '') + '|' + String((ext && ext.zoneId) || '');
  }
  function visibleModeNow() {
    var A = A1(); if (!A) return false;
    var m = A.mode;
    return m === 'outdoor' || m === 'east' || m === 'road' || m === 'inn' || m === 'well' || m === 'dungeon';
  }
  function boundsNow() {
    var A = A1(); var ext = ext0(); if (!A) return null;
    if (A.mode === 'east') return ZONE_BOUNDS.east;
    if (A.mode === 'road') return ZONE_BOUNDS[(ext && ext.zoneId) || 'sunset_road'] || ZONE_BOUNDS.sunset_road;
    if (A.mode === 'dungeon') return ZONE_BOUNDS[(ext && ext.zoneId) || 'dungeon_crypt'] || ZONE_BOUNDS.dungeon_crypt;
    if (A.mode === 'well') return ZONE_BOUNDS.well_secret;
    if (A.mode === 'inn') return ZONE_BOUNDS.inn;
    if (A.mode === 'outdoor') return VILLAGE_BOUNDS;
    return null;
  }
  function clampZone(x, z) {
    var b = boundsNow(); if (!b) return { x: x, z: z };
    return { x: clamp(x, b.minX + 0.4, b.maxX - 0.4), z: clamp(z, b.minZ + 0.4, b.maxZ - 0.4) };
  }
  function groundYAt(x, z) {
    var W = world0();
    try { if (W && typeof W.groundY === 'function' && visibleModeNow()) return W.groundY(x, z) || 0; } catch (e) {}
    return 0;
  }
  function formationAnchor(slot, p) {
    var fx = Math.sin(p.yaw || 0), fz = Math.cos(p.yaw || 0);
    var rx = Math.cos(p.yaw || 0), rz = -Math.sin(p.yaw || 0);
    /* 강아지(오른쪽 뒤 r+0.92 f−0.62)와 겹치지 않는 왼쪽/뒤 형성 */
    var offs = [{ r: -1.12, f: -0.55 }, { r: -0.35, f: -1.55 }, { r: 1.92, f: -1.62 }];
    var o = offs[slot % offs.length];
    var c = clampZone(p.x + rx * o.r + fx * o.f, p.z + rz * o.r + fz * o.f);
    return c;
  }
  function snapActor(a, slot, p) {
    var an = formationAnchor(slot, p);
    a.x = an.x; a.z = an.z; a.yaw = p.yaw || 0; a.moving = false; a.targetId = null; a.targetCache = null;
    if (a.group) { a.group.position.set(a.x, groundYAt(a.x, a.z), a.z); a.group.rotation.set(0, a.yaw, 0); a.group.visible = false; }
    a.visible = false;
  }
  function faceTo(a, yaw, dt, k) {
    var dy = yaw - a.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    a.yaw += dy * Math.min(1, dt * (k || 10));
  }
  function moveToward(a, tx, tz, speed, dt, stop) {
    var dx = tx - a.x, dz = tz - a.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d <= (stop || 0.12)) { a.moving = false; return d; }
    var step = Math.min(d - (stop || 0.12), speed * dt);
    if (step <= 0) { a.moving = false; return d; }
    var nx = a.x + dx / d * step, nz = a.z + dz / d * step;
    var c = clampZone(nx, nz); a.x = c.x; a.z = c.z;
    faceTo(a, Math.atan2(dx, dz), dt, 11);
    a.moving = true; a.walkT += dt * 9.5;
    return d;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 몹 목록 · 타격
   * ══════════════════════════════════════════════════════════════════════════ */
  function scanMobs() {
    var A = A1(); if (!A) return [];
    try { if (typeof A.companionMobs === 'function') return A.companionMobs() || []; } catch (e) {}
    try {
      var st = A.debugState ? A.debugState() : null;
      var list = (st && st.ai && st.ai.mobs) || [];
      return list.filter(function (m) { return m.state !== 'dead'; });
    } catch (e2) { return []; }
  }
  function hitMobByCompanion(a, mob, dmg, mul, tag) {
    var A = A1(); if (!A || !mob || !A.companionHitMob) return null;
    var opts = { fromX: a.x, fromZ: a.z, attackerLevel: a.lvl, critRate: 0.08, critDmgPct: 150, element: (CLASS_INFO[a.cls] || CLASS_INFO.warrior).element };
    var res = null;
    try { res = A.companionHitMob(mob.aiId, Math.max(1, Math.round(dmg * mul)), opts); } catch (e) { res = null; }
    if (res) {
      a.stats.hits++; a.stats.dmg += res.dmg; if (res.killed) a.stats.kills++;
      STATS.hits++; if (res.killed) STATS.kills++;
    }
    return res;
  }

  function basicAttack(a, tgt, ctx) {
    var info = CLASS_INFO[a.cls] || CLASS_INFO.warrior;
    a.atkCd = info.basicCd * (0.9 + Math.random() * 0.2);
    var dx = tgt.x - a.x, dz = tgt.z - a.z, dl = Math.sqrt(dx * dx + dz * dz) || 1;
    a.lungeDx = dx / dl; a.lungeDz = dz / dl; a.lungeT = 0.17;
    STATS.strikes++;
    var res = hitMobByCompanion(a, tgt, a.atk, info.basicMul, 'basic');
    if (res && res.killed) a.targetId = null;
  }
  function trySkill(a, tgt, ctx) {
    var info = CLASS_INFO[a.cls] || CLASS_INFO.warrior;
    if (info.skillKind === 'heal' || a.skillCd > 0) return false;
    var mobs = ctx.mobs, i, m, hitN = 0;
    a.skillCd = info.skillCd; a.castT = 0.34; a.stats.skills++; STATS.skills++;
    if (info.skillKind === 'aoe' || info.skillKind === 'blast') {
      var rad = info.skillKind === 'blast' ? 2.6 : 3.2;
      for (i = 0; i < mobs.length; i++) {
        m = mobs[i]; if (!m || m.state === 'dead' || m.state === 'return') continue;
        if (dist2(m.x, m.z, tgt.x, tgt.z) > rad && m.aiId !== tgt.aiId) continue;
        var r = hitMobByCompanion(a, m, a.atk, info.skillMul, 'skill');
        if (r) hitN++;
      }
      speak(a, 'skill');
    } else if (info.skillKind === 'volley') {
      var hits = info.skillHits || 3;
      for (i = 0; i < hits; i++) {
        if (tgt.state === 'dead' || tgt.hp <= 0) break;
        var rv = hitMobByCompanion(a, tgt, a.atk, info.skillMul, 'skill');
        if (rv && rv.killed) { tgt = null; break; }
      }
      speak(a, 'skill');
    }
    a.lungeT = 0.2; a.lungeDx = 0; a.lungeDz = 0;
    return hitN >= 0;
  }
  function tryHeal(a, ctx) {
    var info = CLASS_INFO[a.cls]; if (!info || info.skillKind !== 'heal' || a.skillCd > 0) return false;
    var S = ctx.S, p = ctx.p; if (!S) return false;
    var frac = S.maxHp > 0 ? S.hp / S.maxHp : 1;
    var needPlayer = frac > 0 && frac < 0.55;
    var downMate = null, ids = partyIds();
    for (var i = 0; i < ids.length; i++) { var o = actors[ids[i]]; if (o && o.down) { downMate = o; break; } }
    if (!needPlayer && !downMate) return false;
    a.skillCd = info.skillCd; a.castT = 0.4; a.stats.skills++; STATS.skills++;
    if (downMate) {
      reviveActor(downMate, 0.35);
      speak(a, 'skill', '등불의 잔향 — 일어서, 함께 가야지.');
      return true;
    }
    var heal = Math.round(S.maxHp * info.healPct);
    S.hp = Math.min(S.maxHp, S.hp + heal);
    a.stats.heals++; STATS.heals++;
    try { if (A1() && A1().updateHud) A1().updateHud(); } catch (e) {}
    speak(a, 'skill');
    return true;
  }

  /* 몹 공격이 동료에게 스칠 때 (act1_combat.js → onMobStrike) */
  function onMobStrike(mob, mx, mz, atk) {
    if (!inited) return;
    var ids = partyIds(), n = 0;
    for (var i = 0; i < ids.length; i++) {
      var a = actors[ids[i]]; if (!a || a.down || !a.visible || a.hitCd > 0) continue;
      if (dist2(a.x, a.z, mx, mz) > 2.7) continue;
      var dmg = Math.max(1, Math.round((Number(atk) || 10) * 0.55));
      a.hitCd = 0.55; a.tintT = 0.16;
      a.hp = Math.max(0, a.hp - dmg);
      STATS.hitsTaken++;
      if (a.hp <= 0) {
        a.down = true; a.downT = 0; a.moving = false; a.targetId = null;
        a.stats.downs++; STATS.downs++;
        speak(a, 'down', null, true);
      } else if (Math.random() < 0.35) {
        speak(a, 'lowHp');
      }
      n++;
    }
    return n;
  }
  function reviveActor(a, pct) {
    if (!a.down) return;
    a.down = false; a.downT = 0; a.hp = Math.max(1, Math.round(a.maxHp * (pct != null ? pct : 1)));
    a.skillCd = Math.min(a.skillCd, 2.0);
    STATS.revives++;
    if (a.group) a.group.rotation.z = 0;
    speak(a, 'revive', null, true);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * AI 갱신
   * ══════════════════════════════════════════════════════════════════════════ */
  function pickTarget(a, mobs, p, stance) {
    var best = null, bestScore = 1e9;
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i]; if (!m || m.state === 'dead' || m.state === 'return') continue;
      var dp = dist2(m.x, m.z, p.x, p.z), da = dist2(m.x, m.z, a.x, a.z);
      if (stance === 'defend' && dp > 4.2) continue;
      var aggro = (m.state === 'chase' || m.state === 'attack');
      if (!aggro && da > 5.2 && dp > 5.2) continue;
      if (da > 15.5 && dp > 15.5) continue;
      if (dp > 16) continue;   /* 플레이어 곁을 떠나 혼자 싸우지 않는다 */
      var score = da + (aggro ? 0 : 4.5) - (m.boss ? 1.6 : 0);
      if (m.aiId && m.aiId === a.targetId) score -= 0.6;
      if (score < bestScore) { bestScore = score; best = m; }
    }
    return best;
  }

  function updateActor(a, idx, ctx) {
    var S = ctx.S, p = ctx.p, dt = ctx.dt, now = Date.now();
    /* 레벨 스케일 */
    var lvl = Math.max(1, S.level || 1);
    if (a.lvl !== lvl) {
      var ratio = a.maxHp > 0 ? a.hp / a.maxHp : 1;
      a.lvl = lvl; a.maxHp = maxHpFor(lvl, a.cls); a.atk = atkFor(lvl, a.cls, a.isMerc);
      if (!a.down) a.hp = Math.max(1, Math.round(a.maxHp * ratio));
    }
    a.atkCd = Math.max(0, a.atkCd - dt); a.skillCd = Math.max(0, a.skillCd - dt);
    a.hitCd = Math.max(0, a.hitCd - dt); a.lungeT = Math.max(0, a.lungeT - dt);
    a.castT = Math.max(0, a.castT - dt); a.tintT = Math.max(0, a.tintT - dt);
    a.targetT = Math.max(0, a.targetT - dt);

    ensureVisual(a);
    if (!a.group) return;
    if (!ctx.visible) {
      if (a.group.visible) a.group.visible = false;
      a.visible = false; return;
    }
    if (!a.visible) {
      snapActor(a, idx, p);
      a.visible = true;
    }
    a.group.visible = true;

    var info = CLASS_INFO[a.cls] || CLASS_INFO.warrior;

    /* ── 쓰러짐 → 전투 종료/안전 구역에서 자동 회복 (영구 사망 0) ── */
    if (a.down) {
      a.downT += dt;
      if ((!ctx.combatActive && ctx.calmT > 1.1) || (ctx.playerSafe && ctx.calmT > 0.4)) reviveActor(a, 1);
      else if (a.downT > 14) reviveActor(a, 0.4);
      if (!a.down) return;
      a.group.position.set(a.x, groundYAt(a.x, a.z) + 0.06, a.z);
      a.group.rotation.y = a.yaw;
      a.group.rotation.z = Math.min(1.36, a.group.rotation.z + dt * 4.2);
      a.group.rotation.x = 0;
      return;
    }

    /* 전투 종료 · 안전 구역 — HP 회복 (영구 상처 0) */
    if (!ctx.combatActive && ctx.calmT > 1.2 && a.hp < a.maxHp) {
      a.hp = Math.min(a.maxHp, a.hp + a.maxHp * (ctx.playerSafe ? 0.25 : 0.09) * dt);
    }

    /* 지원가 — 플레이어/동료가 위태로우면 먼저 회복 */
    if (info.skillKind === 'heal') tryHeal(a, ctx);

    var stance = ST.stance || 'focus';
    var tgt = null;
    if (stance !== 'wait') tgt = pickTarget(a, ctx.mobs, p, stance);
    a.targetId = tgt ? tgt.aiId : null;

    if (stance === 'wait') {
      /* 대기 — 제자리에서 주인공 쪽을 바라본다 (플레이어가 멀어지면 합류) */
      if (dist2(a.x, a.z, p.x, p.z) > 17) snapActor(a, idx, p);
      faceTo(a, Math.atan2(p.x - a.x, p.z - a.z), dt, 5);
      a.moving = false;
    } else if (tgt) {
      var dx = tgt.x - a.x, dz = tgt.z - a.z, dT = Math.sqrt(dx * dx + dz * dz) || 0.001;
      var dP = dist2(tgt.x, tgt.z, p.x, p.z);
      var range = info.baseRange;
      /* 리쉬 — 플레이어에게서 14m 넘게 떨어지면 합류로 복귀 */
      var dToPlayer = dist2(a.x, a.z, p.x, p.z);
      if (dToPlayer > 14.5 || dP > 16) {
        var an = formationAnchor(idx, p);
        moveToward(a, an.x, an.z, Math.max(4.4, (S.speed || 4.5) * 1.28), dt, 0.15);
      } else if (info.key === 'warrior' || info.key === 'rogue') {
        /* 근접 — 대상 1.75m까지 접근 후 공격 */
        if (dT > 1.75) moveToward(a, tgt.x, tgt.z, Math.max(4.4, (S.speed || 4.5) * 1.18), dt, 1.7);
        else { a.moving = false; faceTo(a, Math.atan2(dx, dz), dt, 12); }
        if (dT <= range + 0.25 && a.atkCd <= 0) basicAttack(a, tgt, ctx);
        if (dT <= range + 0.4 && a.skillCd <= 0) trySkill(a, tgt, ctx);
      } else {
        /* 원거리 — 5.5~range 사이 유지 */
        if (dT > range * 0.92) moveToward(a, tgt.x, tgt.z, Math.max(4.4, (S.speed || 4.5) * 1.12), dt, range * 0.86);
        else if (dT < 3.1) moveToward(a, a.x - dx / dT * 2, a.z - dz / dT * 2, Math.max(4.0, (S.speed || 4.5) * 1.05), dt, 0.2);
        else { a.moving = false; faceTo(a, Math.atan2(dx, dz), dt, 12); }
        if (dT <= range + 0.3 && a.atkCd <= 0) basicAttack(a, tgt, ctx);
        if (dT <= Math.max(range, info.skillRange || range) + 0.3 && a.skillCd <= 0) trySkill(a, tgt, ctx);
      }
    } else {
      /* 비전투 — 좌측 뒤 편대 복귀 */
      var anchor = formationAnchor(idx, p);
      var da = dist2(a.x, a.z, anchor.x, anchor.z);
      if (dist2(a.x, a.z, p.x, p.z) > 17) {
        snapActor(a, idx, p); a.visible = true; a.group.visible = true;
      } else if (da > 0.32) {
        moveToward(a, anchor.x, anchor.z, Math.max(4.2, (S.speed || 4.5) * 1.2), dt, 0.16);
      } else {
        a.moving = false;
        faceTo(a, p.yaw || 0, dt, 6);
      }
    }

    /* 강아지와 겹침 방지 — 0.85m 안이면 옆으로 비켜난다 */
    if (ctx.dog && ctx.dog.visible) {
      var ddx = a.x - ctx.dog.x, ddz = a.z - ctx.dog.z, ddl = Math.sqrt(ddx * ddx + ddz * ddz);
      if (ddl < 0.9 && ddl > 0.001) {
        a.x += ddx / ddl * (0.9 - ddl); a.z += ddz / ddl * (0.9 - ddl);
        var cc = clampZone(a.x, a.z); a.x = cc.x; a.z = cc.z;
      }
    }

    /* ── 3D 자세 갱신 ── */
    var gy = groundYAt(a.x, a.z);
    var hop = a.moving ? Math.abs(Math.sin(a.walkT)) * 0.055 : Math.sin(simT * 2.0 + a.walkT) * 0.008;
    var lunge = 0;
    if (a.lungeT > 0 && (a.lungeDx || a.lungeDz)) lunge = Math.sin((1 - a.lungeT / 0.18) * Math.PI) * 0.26;
    var px = a.x + a.lungeDx * lunge, pz = a.z + a.lungeDz * lunge;
    a.group.position.set(px, gy + hop, pz);
    a.group.rotation.y = a.yaw;
    a.group.rotation.z = 0;
    if (a.lungeT > 0) a.group.rotation.x = -Math.sin((1 - a.lungeT / 0.18) * Math.PI) * 0.18;
    else if (a.castT > 0) a.group.rotation.x = Math.sin((1 - a.castT / 0.4) * Math.PI) * 0.12;
    else a.group.rotation.x = 0;
  }

  /* 동료끼리 겹침 방지(0.8m) */
  function separateActors() {
    var ids = partyIds();
    for (var i = 0; i < ids.length; i++) {
      var a = actors[ids[i]]; if (!a || !a.visible) continue;
      for (var j = i + 1; j < ids.length; j++) {
        var b = actors[ids[j]]; if (!b || !b.visible) continue;
        var dx = a.x - b.x, dz = a.z - b.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d < 0.8 && d > 0.001) {
          var push = (0.8 - d) / 2; a.x += dx / d * push; a.z += dz / d * push; b.x -= dx / d * push; b.z -= dz / d * push;
        }
      }
    }
  }

  function updateAll(dt) {
    var A = A1(), S = A && A.S, p = A && A.player; if (!A || !S || !p) return;
    var zk = zoneKeyNow();
    var visible = visibleModeNow();
    if (zk !== lastZoneKey) {
      var prev = lastZoneKey; lastZoneKey = zk;
      if (visible) {
        var ids0 = partyIds();
        for (var si = 0; si < ids0.length; si++) { var a0 = actors[ids0[si]]; if (a0) snapActor(a0, si, p); }
        if (prev != null) {
          var md = A.mode;
          if (md === 'east' || md === 'dungeon' || md === 'road') triggerEventLine('huntEnter');
          else if (md === 'outdoor' || md === 'inn') lastRestSpeakAt = Date.now();
        }
      }
    }
    if (!visible) {
      var idsH = partyIds();
      for (var hi = 0; hi < idsH.length; hi++) { var ah = actors[idsH[hi]]; if (ah && ah.group) { ah.group.visible = false; ah.visible = false; } }
      return;
    }

    var mobs = scanMobs();
    combatActive = false;
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i]; if (!m || m.state === 'dead') continue;
      if ((m.state === 'chase' || m.state === 'attack') && dist2(m.x, m.z, p.x, p.z) < 15) { combatActive = true; break; }
    }
    calmT = combatActive ? 0 : calmT + dt;

    var dk = null;
    try {
      if (A.dogState) { var ds = A.dogState(); if (ds && ds.adopted && ds.visible && ds.pos) dk = { x: ds.pos.x, z: ds.pos.z, visible: true }; }
    } catch (e) {}

    var ctx = { S: S, p: p, dt: dt, visible: visible, mobs: mobs, combatActive: combatActive, calmT: calmT, dog: dk,
      playerSafe: !combatActive && (A.mode === 'outdoor' || A.mode === 'inn') };
    var ids = partyIds();
    for (var k = 0; k < ids.length; k++) {
      var a = actors[ids[k]]; if (!a) continue;
      try { updateActor(a, k, ctx); } catch (eA) { ERR.count++; ERR.last = String(eA && eA.stack || eA); ERR.at = Date.now(); }
    }
    separateActors();

    /* 대사 트리거 — 보스 · 위기 · 전투 시작 · 휴식 */
    var now = Date.now();
    var lead = actors[ids[0]] || null;
    if (combatActive) {
      var bossNear = false;
      for (var bi = 0; bi < mobs.length; bi++) { var bm = mobs[bi]; if (bm && bm.boss && bm.state !== 'dead' && dist2(bm.x, bm.z, p.x, p.z) < 18) { bossNear = true; break; } }
      if (bossNear && now - lastBossSpeakAt > LINE_CD.boss) { lastBossSpeakAt = now; triggerEventLine('boss'); }
      var frac = S.maxHp > 0 ? S.hp / S.maxHp : 1;
      if (frac > 0 && frac < 0.35 && now - lastLowSpeakAt > LINE_CD.lowHp) { lastLowSpeakAt = now; triggerEventLine('lowHp'); }
      if (calmT === 0 && now - lastCombatSpeakAt > LINE_CD.combatStart && anyActorTarget()) { lastCombatSpeakAt = now; triggerEventLine('combatStart'); }
    } else if (lead && (A.mode === 'outdoor' || A.mode === 'inn') && now - lastRestSpeakAt > LINE_CD.rest && now - lastSpeechAt > 18000) {
      if (Math.random() < dt * 0.16) { lastRestSpeakAt = now; speak(lead, 'rest'); }
    }
  }
  function anyActorTarget() {
    var ids = partyIds();
    for (var i = 0; i < ids.length; i++) { var a = actors[ids[i]]; if (a && a.targetId) return true; }
    return false;
  }
  function triggerEventLine(key) {
    var ids = partyIds(); if (!ids.length) return;
    /* 지원가·2번 동료보다 1번 동료·용병이 먼저 말을 건다 */
    var pick = actors[ids[0]]; if (!pick) return;
    speak(pick, key);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 대사 출력 (로컬 풀 + 향후 Gemini Flash 확장 훅)
   * ══════════════════════════════════════════════════════════════════════════ */
  var dialogueProvider = null;   /* setDialogueProvider(fn) → 문자열 반환(또는 Promise) 시 우선 사용, 실패 시 로컬 풀 폴백 */
  function lineFor(a, key) {
    var pool = (LINES[a.id] || LINES[a.isMerc ? 'merc' : 'c1'])[key];
    if (!pool) return '';
    if (Array.isArray(pool)) return pool[Math.floor(Math.random() * pool.length)];
    return pool;
  }
  var speechTimer = 0;
  function showSpeech(a, line, sys) {
    if (!dom.speech || !line) return;
    var m = modelOf(a.id) || {};
    dom.speech.className = 'cp-speech' + (sys ? ' cp-speech--sys' : '');
    dom.speech.innerHTML = '<img class="cp-speech__pic" src="' + esc(m.icon || '') + '" alt="" draggable="false">' +
      '<div class="cp-speech__body"><b>' + esc(a.def.name) + '</b><span>' + esc(line) + '</span></div>';
    dom.speech.classList.add('is-on');
    clearTimeout(speechTimer);
    speechTimer = setTimeout(function () { if (dom.speech) dom.speech.classList.remove('is-on'); }, 4300);
  }
  function speak(a, key, overrideLine, force) {
    if (!a) return;
    var now = Date.now();
    if (!overrideLine && !force) {
      var cd = LINE_CD[key] || 12000;
      if (a.said[key] && now - a.said[key] < cd) return;
      if (key !== 'down' && key !== 'revive' && now - lastSpeechAt < 2200) return;
    }
    a.said[key] = now; lastSpeechAt = now;
    var line = overrideLine || lineFor(a, key);
    if (dialogueProvider) {
      try {
        var ctx = { id: a.id, name: a.def.name, key: key, zone: (A1() && A1().mode) || '', level: (S0() && S0().level) || 1, local: line };
        var out = dialogueProvider(ctx);
        if (out && typeof out.then === 'function') {
          out.then(function (v) { if (typeof v === 'string' && v.trim()) showSpeech(a, v.trim()); }).catch(function () {});
          return;
        }
        if (typeof out === 'string' && out.trim()) line = out.trim();
      } catch (e) {}
    }
    showSpeech(a, line);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 좌상단 미니 파티 칩 · 명령 팝오버
   * ══════════════════════════════════════════════════════════════════════════ */
  function chipHtml(id) {
    var a = ensureActor(id); if (!a) return '';
    var m = modelOf(id) || {};
    return '<button type="button" class="cp-chip' + (a.down ? ' is-down' : '') + '" data-cid="' + esc(id) + '" data-stance="' + esc(ST.stance || 'focus') + '" aria-label="' + esc(a.def.name + ' · ' + roleOf(id)) + '">' +
      '<img class="cp-chip__pic" src="' + esc(m.icon || '') + '" alt="" draggable="false">' +
      '<span class="cp-chip__hp" aria-hidden="true"><i style="width:' + Math.round(100 * (a.down ? 0 : a.hp / Math.max(1, a.maxHp))) + '%"></i></span>' +
      '<span class="cp-chip__stance" aria-hidden="true"></span>' +
      '</button>';
  }
  function hallChipHtml() {
    return '<button type="button" class="cp-chip cp-chip--hall' + (hallUnlocked() ? '' : ' is-locked') + '" data-cid="" aria-label="용병 고용소 — 아덴 외성 여관">' +
      '<img src="./assets/icons/glb/b25-arden-mercenary-notice-board.png" alt="" draggable="false">' +
      '<span class="cp-chip__plus" aria-hidden="true">＋</span>' +
      '</button>';
  }
  function refreshChips(force) {
    if (!dom.party) return;
    var ids = partyIds();
    var sig = ids.join(',') + '|' + (ST.stance || 'focus') + '|' + (hallUnlocked() ? 'u' : 'l');
    if (!force && sig === chipSig) { updateChipsLive(); return; }
    chipSig = sig;
    var html = '';
    for (var i = 0; i < ids.length; i++) html += chipHtml(ids[i]);
    /* 동료가 한 명이라도 있으면 용병 고용소 입구 칩을 함께 보여 준다 (2막 전에는 잠금 안내) */
    if (ids.length > 0) html += hallChipHtml();
    dom.party.innerHTML = html;
    dom.party.style.display = html ? '' : 'none';
    layoutParty();
  }
  function updateChipsLive() {
    if (!dom.party) return;
    var ids = partyIds();
    for (var i = 0; i < ids.length; i++) {
      var a = actors[ids[i]]; if (!a) continue;
      var el = dom.party.querySelector('.cp-chip[data-cid="' + ids[i] + '"]'); if (!el) continue;
      var bar = el.querySelector('.cp-chip__hp > i');
      var pct = a.down ? 0 : Math.round(100 * a.hp / Math.max(1, a.maxHp));
      if (bar && bar.style.width !== pct + '%') bar.style.width = pct + '%';
      if (el.classList.contains('is-down') !== !!a.down) el.classList.toggle('is-down', !!a.down);
      if (el.getAttribute('data-stance') !== (ST.stance || 'focus')) el.setAttribute('data-stance', ST.stance || 'focus');
    }
    if (popOpenFor && dom.pop && !dom.pop.classList.contains('cp-hidden')) renderPopIfChanged();
  }
  function layoutParty() {
    if (!dom.party) return;
    var m = null; try { var h = hudApi(); if (h && h.getMetrics) m = h.getMetrics(); } catch (e) {}
    if (m && m.mmSize > 0 && isFinite(m.mmLeft) && isFinite(m.mmTop)) {
      var desk = !!m.desk;
      var size = desk ? 46 : 40, gap = desk ? 6 : 5;
      dom.party.style.setProperty('--cp-chip', size + 'px');
      dom.party.style.setProperty('--cp-gap', gap + 'px');
      dom.party.style.left = Math.round(m.mmLeft + m.mmSize + (desk ? 10 : 8)) + 'px';
      dom.party.style.top = Math.round(m.mmTop) + 'px';
    }
    if (dom.speech && m && isFinite(m.goldTop) && isFinite(m.goldH)) {
      dom.speech.style.top = Math.round(m.goldTop + m.goldH + 8) + 'px';
    }
    if (popOpenFor) layoutPop();
  }
  function layoutPop() {
    if (!dom.pop || !popOpenFor) return;
    var chip = dom.party ? dom.party.querySelector('.cp-chip[data-cid="' + popOpenFor + '"]') : null;
    if (!chip) { closePop(); return; }
    var r = chip.getBoundingClientRect();
    var w = dom.pop.offsetWidth || 224, h = dom.pop.offsetHeight || 190;
    var vw = window.innerWidth || 1280, vh = window.innerHeight || 720;
    var left = clamp(Math.round(r.left - 6), 8, Math.max(8, vw - w - 8));
    var top = Math.round(r.bottom + 7);
    if (top + h > vh - 8) top = Math.max(8, Math.round(r.top - h - 7));
    dom.pop.style.left = left + 'px'; dom.pop.style.top = top + 'px';
  }
  var popSig = '';
  function renderPopIfChanged() {
    if (!dom.pop || !popOpenFor) return;
    var a = actors[popOpenFor]; if (!a) return;
    var sig = [popOpenFor, a.down ? 1 : 0, Math.round(a.hp), a.maxHp, ST.stance].join('|');
    if (sig === popSig) return;
    renderPop();
  }
  function renderPop() {
    if (!dom.pop || !popOpenFor) return;
    var a = actors[popOpenFor] || ensureActor(popOpenFor); if (!a) return;
    var m = modelOf(popOpenFor) || {};
    var hpPct = a.down ? 0 : Math.round(100 * a.hp / Math.max(1, a.maxHp));
    popSig = [popOpenFor, a.down ? 1 : 0, Math.round(a.hp), a.maxHp, ST.stance].join('|');
    var stLabel = { focus: '집중 공격', defend: '방어', wait: '대기' };
    var label = (ST.stance === 'focus') ? '<b>집중 공격</b> — 가까운 적을 먼저 노린다'
      : (ST.stance === 'defend') ? '<b>방어</b> — 주인공 곁을 지키고 4m 안의 적만 맞선다'
      : '<b>대기</b> — 자리를 지키며 싸우지 않는다';
    dom.pop.innerHTML =
      '<div class="cp-pop__head"><img class="cp-pop__pic" src="' + esc(m.icon || '') + '" alt="">' +
      '<div class="cp-pop__who"><b>' + esc(a.def.name) + '</b><span>' + esc(roleOf(popOpenFor)) + '</span></div></div>' +
      '<div class="cp-pop__hp"><i style="width:' + hpPct + '%"></i><span>체력 ' + (a.down ? '쓰러짐 — 전투 종료 시 회복' : Math.round(a.hp) + ' / ' + a.maxHp) + '</span></div>' +
      '<div class="cp-pop__cmds">' +
      '<button type="button" class="cp-pop__cmd' + (ST.stance === 'focus' ? ' is-on' : '') + '" data-cmd="focus">집중 공격</button>' +
      '<button type="button" class="cp-pop__cmd' + (ST.stance === 'defend' ? ' is-on' : '') + '" data-cmd="defend">방어</button>' +
      '<button type="button" class="cp-pop__cmd' + (ST.stance === 'wait' ? ' is-on' : '') + '" data-cmd="wait">대기</button>' +
      '</div>' +
      '<p class="cp-pop__hint">현재 명령 · ' + label + '</p>';
  }
  function togglePop(cid) {
    if (popOpenFor === cid) { closePop(); return; }
    popOpenFor = cid;
    if (dom.pop) dom.pop.classList.remove('cp-hidden');
    renderPop(); layoutPop();
    var chips = dom.party ? dom.party.querySelectorAll('.cp-chip') : [];
    for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('is-open', chips[i].getAttribute('data-cid') === cid);
  }
  function closePop() {
    popOpenFor = null;
    if (dom.pop) dom.pop.classList.add('cp-hidden');
    var chips = dom.party ? dom.party.querySelectorAll('.cp-chip.is-open') : [];
    for (var i = 0; i < chips.length; i++) chips[i].classList.remove('is-open');
  }
  function setStance(st) {
    if (st !== 'defend' && st !== 'wait') st = 'focus';
    ST.stance = st; save();
    var ids = partyIds();
    for (var i = 0; i < ids.length; i++) { var a = actors[ids[i]]; if (a) a.said.combatStart = 0; }
    var lead = actors[ids[0]] || null;
    var words = { focus: '집중 공격 — 눈앞의 적부터 쓰러뜨리자.', defend: '방어 — 내 곁을 지켜. 4m 안의 적만 상대하자.', wait: '대기 — 여기서 숨을 고르자.' };
    if (lead && (st === 'defend' || st === 'wait' || st === 'focus')) showSpeech(lead, words[st]);
    refreshChips(true);
    if (popOpenFor) { renderPop(); layoutPop(); }
    return ST.stance;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 1막 1번 동료 합류 이벤트
   * ══════════════════════════════════════════════════════════════════════════ */
  function joinBusy() {
    var A = A1(), S = S0(); if (!A || !S) return true;
    try {
      if (S.dead) return true;
      if (A.bagOpen || A.charWinOpen || A.letterOpen) return true;
      if (A.orderState && A.orderState().open) return true;
      if (A.rewardState && A.rewardState().open) return true;
      var h = hudApi();
      if (h && h.isMapOpen && h.isMapOpen()) return true;
      if (h && h.isSkillsOpen && h.isSkillsOpen()) return true;
      if (dom.hall && !dom.hall.classList.contains('cp-hidden')) return true;
      if (dom.join && !dom.join.classList.contains('cp-hidden')) return true;
    } catch (e) {}
    return false;
  }
  function checkJoinTrigger() {
    var A = A1(), S = S0(); if (!A || !S || !S.quest) return;
    /* 1막 9단계(잿빛 깃발 · 정찰대장) 토벌 완료 → 첫 번째 동료 합류 */
    if (!ST.joined.c1 && S.quest[8] && S.quest[8].done) {
      if (joinShownFor === 'c1' && Date.now() - joinHiddenAt < 30) return;
      if (joinBusy()) return;
      if (!joinPending) {
        joinPending = true;
        setTimeout(function () { joinPending = false; if (!ST.joined.c1 && !joinBusy()) openJoin('c1'); }, 900);
      }
    }
  }
  function openJoin(id) {
    var def = storyById(id); if (!def || !dom.join) return false;
    if (ST.joined[id]) return false;
    var m = modelOf(id) || {};
    var cls = id === 'c1' ? resolveC1Class() : resolveC2Class();
    var el = function (i) { return document.getElementById(i); };
    if (el('cpJoinKicker')) el('cpJoinKicker').textContent = (id === 'c1' ? '1막 · 첫 번째 동료 합류' : '2막 · 두 번째 동료 합류');
    if (el('cpJoinPic')) el('cpJoinPic').src = m.icon || '';
    if (el('cpJoinName')) el('cpJoinName').textContent = def.name;
    if (el('cpJoinRole')) el('cpJoinRole').textContent = roleOf(id);
    if (el('cpJoinQuote')) el('cpJoinQuote').textContent = '“' + def.quote + '”';
    if (el('cpJoinMeta')) el('cpJoinMeta').innerHTML = esc(def.joinScene || '') + '<br>동료 슬롯 <b>' + (partyIds().length + 1) + ' / ' + MAX_SLOTS + '</b> · 합류 후 자동으로 함께 싸웁니다';
    dom.join.setAttribute('data-for', id);
    dom.join.classList.remove('cp-hidden');
    joinShownFor = id;
    return true;
  }
  function confirmJoin() {
    var id = dom.join ? dom.join.getAttribute('data-for') : 'c1'; if (!id) id = 'c1';
    if (ST.joined[id]) { if (dom.join) dom.join.classList.add('cp-hidden'); return false; }
    ST.joined[id] = true;
    if (id === 'c1') resolveC1Class(); else resolveC2Class();
    if (dom.join) dom.join.classList.add('cp-hidden');
    var a = ensureActor(id);
    var p = player0();
    if (a && p) {
      var idx = partyIds().indexOf(id); snapActor(a, idx < 0 ? 0 : idx, p);
      a.hp = a.maxHp; a.down = false;
    }
    save(); refreshChips(true);
    if (a) { speak(a, 'join', STORY[id].quote, true); }
    try { if (A1() && A1().updateHud) A1().updateHud(); } catch (e) {}
    joinHiddenAt = Date.now();
    return true;
  }
  function showJoinCard(id) {
    if (ST.joined[id]) return false;
    return openJoin(id);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 용병 고용소 (아덴 외성 여관 · 2막 개방 · QA 미리보기)
   * ══════════════════════════════════════════════════════════════════════════ */
  function isAct2Open() {
    var S = S0(); if (!S) return false;
    return !!(S.act1Done || (S.quest && S.quest[9] && S.quest[9].done));
  }
  function hallUnlocked() { return isAct2Open() || hallPreviewUnlock; }
  function goldNow() { var S = S0(); return S ? Math.floor(Number(S.gold) || 0) : 0; }
  function hallNote(msg, kind) { hallNoteMsg = msg || null; hallNoteKind = kind || ''; renderHall(); }
  function openHall(opts) {
    opts = opts || {};
    if (opts.previewUnlock != null) hallPreviewUnlock = !!opts.previewUnlock;
    if (opts.qaGold != null) { var S = S0(); if (S) { S.gold = Math.max(0, Math.floor(Number(opts.qaGold) || 0)); try { A1().updateHud(); } catch (e) {} } }
    if (opts.select && mercById(opts.select)) hallSel = opts.select;
    hallNoteMsg = null; hallNoteKind = '';
    hallOpen = true;
    if (dom.hall) dom.hall.classList.remove('cp-hidden');
    renderHall();
    return true;
  }
  function closeHall() {
    hallOpen = false;
    if (dom.hall) dom.hall.classList.add('cp-hidden');
    hallNoteMsg = null; hallNoteKind = '';
    stopShowcase();
    cancelShowcasePending();
    return true;
  }

  /* ── 핵심 능력치 칩 — 실제 동료 전투 공식(maxHpFor · atkFor) + 직업 기본 방어(Act1Config.CLASSES) ── */
  function hallStats(merc) {
    var cls = merc.classId;
    var info = CLASS_INFO[cls] || CLASS_INFO.warrior;
    var lvl = Math.max(1, (S0() && S0().level) || 1);
    var hp = maxHpFor(lvl, cls);
    var atk = Math.round(atkFor(lvl, cls, true));
    var def = Math.round((info.defBase || 0) + (info.defGrowth || 0) * (lvl - 1));
    try {
      var C = window.Act1Config && window.Act1Config.CLASSES && window.Act1Config.CLASSES[cls];
      if (C && C.base && C.growth) def = Math.round(C.base.def + C.growth.def * (lvl - 1));
    } catch (e) {}
    return { level: lvl, hp: hp, atk: atk, def: def, reach: (info.baseRange <= 3.0 ? '근접' : '원거리') };
  }
  function portraitOf(id) {
    if (id === 'c2') return STORY.c2.portrait || STORY.c2.model.icon;
    if (id === 'c1') { var d1 = STORY.c1; return (d1.models[resolveC1Class()] || d1.models.warrior).icon; }
    var m = mercById(id); return m ? (m.portrait || m.icon) : '';
  }
  function hallActionState(merc) {
    if (ST.hired.indexOf(merc.id) >= 0) return { label: '해제하기', cls: ' is-danger', attrs: ' data-dismiss="' + esc(merc.id) + '"', disabled: false };
    if (!hallUnlocked()) return { label: '2막 개방 후', cls: '', attrs: '', disabled: true };
    if (partyIds().length >= MAX_SLOTS) return { label: '슬롯 가득', cls: '', attrs: '', disabled: true };
    if (goldNow() < merc.cost) return { label: '골드 부족', cls: '', attrs: '', disabled: true };
    return { label: '고용하기', cls: ' is-primary', attrs: ' data-hire="' + esc(merc.id) + '"', disabled: false };
  }

  function hallInfoHtml() {
    var merc = mercById(hallSel) || MERCS[0];
    var info = CLASS_INFO[merc.classId] || CLASS_INFO.warrior;
    var st = hallStats(merc);
    var act = hallActionState(merc);
    var note = '';
    if (hallNoteMsg) {
      note = '<div class="cp-h2-note' + (hallNoteKind === 'good' ? ' is-good' : (hallNoteKind === 'warn' ? ' is-warn' : '')) + '" id="cpHallNote" role="status" aria-live="polite">' + esc(hallNoteMsg) + '</div>';
    } else if (!hallUnlocked()) {
      note = '<div class="cp-h2-note is-locked" id="cpHallNote">' + (hallPreviewUnlock
        ? '미리보기 — 2막 개방 전에는 고용할 수 없습니다.'
        : '아덴 외성 여관 「잿빛 멧돼지」에서 개방 — 2막에서 고용할 수 있습니다.') + '</div>';
    }
    return '<div class="cp-h2-name"><b>' + esc(merc.name) + '</b><i aria-hidden="true">·</i><span>' + esc(merc.short) + '</span></div>' +
      '<div class="cp-h2-chips" aria-label="핵심 능력치">' +
        '<span class="cp-h2-chip"><em>체력</em><b>' + st.hp + '</b></span>' +
        '<span class="cp-h2-chip"><em>공격</em><b>' + st.atk + '</b></span>' +
        '<span class="cp-h2-chip"><em>방어</em><b>' + st.def + '</b></span>' +
        '<span class="cp-h2-chip is-reach"><b>' + esc(st.reach) + '</b></span>' +
      '</div>' +
      '<div class="cp-h2-skill"><b>' + esc(info.skillName) + '</b><i aria-hidden="true">·</i><span>' + esc(info.skillDesc) + '</span></div>' +
      '<div class="cp-h2-cost"><span class="cp-h2-coin" aria-hidden="true"></span><b>' + merc.cost + '</b><i>G</i></div>' +
      '<div class="cp-h2-actwrap"><button type="button" class="cp-h2-act' + act.cls + '" id="cpHallAct"' + (act.disabled ? ' disabled' : '') + act.attrs + '>' + act.label + '</button></div>' +
      note;
  }

  function hallHtml() {
    var g = goldNow();
    var ids = partyIds();
    var slots = '';
    for (var i = 0; i < MAX_SLOTS; i++) {
      var id = ids[i];
      if (id) {
        slots += '<span class="cp-h2-slot is-on" data-slot="' + i + '" title="' + esc(nameOf(id) + ' · ' + roleOf(id)) + '"><img src="' + esc(portraitOf(id)) + '" alt="" draggable="false"></span>';
      } else {
        slots += '<span class="cp-h2-slot is-empty" data-slot="' + i + '" aria-label="빈 슬롯"><i aria-hidden="true">＋</i></span>';
      }
    }
    var cards = '';
    for (var r = 0; r < MERCS.length; r++) {
      var m = MERCS[r];
      var sel = m.id === hallSel;
      cards += '<button type="button" class="cp-h2-card' + (sel ? ' is-sel' : '') + '" data-pick="' + esc(m.id) + '" aria-pressed="' + (sel ? 'true' : 'false') + '" aria-label="' + esc(m.name + ' · ' + m.short + ' · ' + m.cost + ' G') + '">' +
        '<img src="' + esc(m.portrait) + '" alt="" draggable="false">' +
        '<span class="cp-h2-card__frame" aria-hidden="true"></span>' +
        '<span class="cp-h2-card__tx"><b>' + esc(m.name) + '</b><em>' + esc(m.short) + '</em></span>' +
        '<span class="cp-h2-card__cost">' + m.cost + ' G</span>' +
        '</button>';
    }
    return '<div class="cp-card cp-hall2" role="dialog" aria-modal="true" aria-label="용병 고용소">' +
      '<span class="cp-h2-corner tl" aria-hidden="true"></span><span class="cp-h2-corner tr" aria-hidden="true"></span>' +
      '<span class="cp-h2-corner bl" aria-hidden="true"></span><span class="cp-h2-corner br" aria-hidden="true"></span>' +
      '<div class="cp-h2-plaque"><span class="cp-h2-plaque__orn l" aria-hidden="true"></span><b>용병 고용소</b><span class="cp-h2-plaque__orn r" aria-hidden="true"></span></div>' +
      '<div class="cp-h2-top">' +
        '<div class="cp-h2-slots" aria-label="파티 동료 슬롯 최대 ' + MAX_SLOTS + '명">' + slots + '</div>' +
        '<div class="cp-h2-gold" aria-label="보유 골드"><span class="cp-h2-coin" aria-hidden="true"></span><b>' + g + '</b><i>G</i></div>' +
        '<button type="button" class="cp-h2-x" id="cpHallClose" aria-label="용병 고용소 닫기">✕</button>' +
      '</div>' +
      '<div class="cp-h2-body">' +
        '<section class="cp-h2-left" aria-label="선택 용병 3D 미리보기와 정보">' +
          '<div class="cp-h2-stage">' +
            '<span class="cp-h2-fil tl" aria-hidden="true"></span><span class="cp-h2-fil tr" aria-hidden="true"></span>' +
            '<span class="cp-h2-fil bl" aria-hidden="true"></span><span class="cp-h2-fil br" aria-hidden="true"></span>' +
            '<div class="cp-h2-stage3d" id="cpHallStage3d"></div>' +
            '<div class="cp-h2-load" id="cpHallLoad">3D 모델 불러오는 중…</div>' +
            '<div class="cp-h2-360" aria-hidden="true"><i></i><span>360°</span><i></i></div>' +
          '</div>' +
          '<div class="cp-h2-info" id="cpHallInfo">' + hallInfoHtml() + '</div>' +
        '</section>' +
        '<section class="cp-h2-right" aria-label="용병 4명">' +
          '<div class="cp-h2-grid" id="cpHallGrid">' + cards + '</div>' +
        '</section>' +
      '</div>' +
      '</div>';
  }

  function renderHall() {
    if (!dom.hall || !hallOpen) return;
    if (!mercById(hallSel)) hallSel = MERCS[0].id;
    dom.hall.innerHTML = hallHtml();
    mountShowcase();
    layoutHall();
  }
  function updateHallInfo() {
    var box = document.getElementById('cpHallInfo');
    if (box) box.innerHTML = hallInfoHtml();
    var cards = dom.hall ? dom.hall.querySelectorAll('.cp-h2-card') : [];
    for (var i = 0; i < cards.length; i++) {
      var sel = cards[i].getAttribute('data-pick') === hallSel;
      if (cards[i].classList.contains('is-sel') !== sel) { cards[i].classList.toggle('is-sel', sel); cards[i].setAttribute('aria-pressed', sel ? 'true' : 'false'); }
    }
  }
  function selectMerc(id) {
    if (!mercById(id)) return false;
    if (hallSel === id && SH.currentId === id) return true;
    hallSel = id; hallNoteMsg = null; hallNoteKind = '';
    SH.yaw = 0.30; SH.lastDragAt = performance.now();
    updateHallInfo();
    if (hallOpen) { showcaseLoad(id); layoutHall(); }
    return true;
  }
  /* 우측 2×2 카드는 정확한 2:3 비율 유지 — 본문 높이에 맞춰 카드 폭 계산 */
  function layoutHall() {
    var grid = document.getElementById('cpHallGrid');
    if (!grid || !grid.parentNode) return;
    var right = grid.parentNode;
    var H = right.clientHeight;
    if (!H || H < 20) return;
    var compact = (window.innerHeight || 0) <= 480;
    var gap = compact ? 7 : 12;
    var w = Math.floor((H - gap) / 3);
    if (w < 40) return;
    grid.style.gap = gap + 'px';
    grid.style.width = (w * 2 + gap) + 'px';
    grid.style.height = H + 'px';
    grid.style.gridTemplateColumns = w + 'px ' + w + 'px';
    grid.style.gridTemplateRows = Math.floor(w * 1.5) + 'px ' + Math.floor(w * 1.5) + 'px';
  }
  function hallRects() {
    var q = function (s) { return rectOf(dom.hall ? dom.hall.querySelector(s) : null); };
    var cards = [];
    if (dom.hall) { var list = dom.hall.querySelectorAll('.cp-h2-card'); for (var i = 0; i < list.length; i++) cards.push(rectOf(list[i])); }
    return {
      modal: q('.cp-hall2'), top: q('.cp-h2-top'), plaque: q('.cp-h2-plaque'), stage: q('.cp-h2-stage'), stage3d: q('#cpHallStage3d'),
      info: q('#cpHallInfo'), name: q('.cp-h2-name'), chips: q('.cp-h2-chips'), skill: q('.cp-h2-skill'), act: q('#cpHallAct'), note: q('#cpHallNote'),
      grid: q('#cpHallGrid'), cards: cards, slots: q('.cp-h2-slots'), gold: q('.cp-h2-gold'), close: q('.cp-h2-x')
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 3D 쇼케이스 — 선택 용병 merc-*.glb 를 금빛 룬 원반 위에서 드래그 360° 회전
   *   · Three.js r147 전역(THREE) · WebGL 컨텍스트 1개만 만들어 고용소를 열 때마다 재사용
   *   · 모델은 .glb 1회 로드 후 캐시 → 카드 전환 시 즉시 교체 · 고용소 닫으면 RAF 정지
   * ══════════════════════════════════════════════════════════════════════════ */
  var hallSel = 'merc_warrior';
  var SH = {
    version: '2.1.0', state: 'idle', error: null,
    renderer: null, scene: null, camera: null, canvas: null,
    pivot: null, spin: null, model: null, currentId: null,
    cache: {}, loadingId: null,
    /* P1 — 요청 세대(generation) + id별 pending 토큰: A→B→A 빠른 전환 중 도착하는
     *  stale B 실패 / 옛 A 성공이 현재 상태·모델·오류를 더럽히지 않게 한다. */
    reqSeq: 0, pending: {}, loadErrors: {},
    yaw: 0.30, dragging: false, dragId: null, lastX: 0, lastDragAt: 0,
    running: false, rafId: 0, lastT: 0, frames: 0, w: 0, h: 0, camDist: 0, pedTop: 0.260, contexts: 0
  };
  function shThree() { return window.THREE || null; }

  function runeDiscTextures(T) {
    function drawRunes(g, c, emissiveOnly) {
      function ring(r, w, a, dash) { g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.strokeStyle = emissiveOnly ? 'rgba(255,196,104,' + a + ')' : 'rgba(226,170,92,' + (a * 0.72) + ')'; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); }
      g.shadowColor = emissiveOnly ? 'rgba(255,160,60,.95)' : 'rgba(255,170,70,.45)'; g.shadowBlur = emissiveOnly ? 18 : 6;
      ring(232, 3.4, 0.98); ring(218, 1.2, 0.68, [9, 7]); ring(170, 2.6, 0.9); ring(156, 1.1, 0.55);
      g.shadowBlur = emissiveOnly ? 10 : 3;
      for (var i = 0; i < 48; i++) {
        var a = i / 48 * Math.PI * 2, r0 = 173, r1 = (i % 4 === 0) ? 207 : 195;
        g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
        g.strokeStyle = 'rgba(255,206,124,' + (i % 4 === 0 ? 0.9 : 0.45) + ')'; g.lineWidth = (i % 4 === 0) ? 2.1 : 1.1; g.stroke();
      }
      for (var k = 0; k < 8; k++) {
        var an = k / 8 * Math.PI * 2 + Math.PI / 8, px = c + Math.cos(an) * 201, py = c + Math.sin(an) * 201;
        g.save(); g.translate(px, py); g.rotate(an);
        g.fillStyle = emissiveOnly ? 'rgba(255,214,136,.95)' : 'rgba(214,164,90,.7)'; g.beginPath(); g.moveTo(9, 0); g.lineTo(0, 5); g.lineTo(-9, 0); g.lineTo(0, -5); g.closePath(); g.fill();
        g.restore();
      }
      for (var s = 0; s < 8; s++) {
        var sa = s / 8 * Math.PI * 2;
        g.beginPath(); g.moveTo(c + Math.cos(sa) * 56, c + Math.sin(sa) * 56); g.lineTo(c + Math.cos(sa) * 150, c + Math.sin(sa) * 150);
        g.strokeStyle = 'rgba(255,192,104,.32)'; g.lineWidth = 1.2; g.stroke();
      }
      ring(58, 1.8, 0.82);
      g.fillStyle = emissiveOnly ? 'rgba(255,206,128,.6)' : 'rgba(214,164,90,.5)';
      g.beginPath(); g.moveTo(c, c - 18); g.lineTo(c + 13, c); g.lineTo(c, c + 18); g.lineTo(c - 13, c); g.closePath(); g.fill();
      g.shadowBlur = 0;
    }
    var cv = document.createElement('canvas'); cv.width = cv.height = 512;
    var g = cv.getContext('2d'), c = 256;
    var rg = g.createRadialGradient(c, c, 12, c, c, 252);
    rg.addColorStop(0, '#2b251d'); rg.addColorStop(0.5, '#211c15'); rg.addColorStop(0.84, '#15110d'); rg.addColorStop(1, '#0a0806');
    g.fillStyle = rg; g.beginPath(); g.arc(c, c, 252, 0, Math.PI * 2); g.fill();
    // subtle stone grain (seeded)
    var seed = 1234567; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (var n = 0; n < 520; n++) { var ra = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 248; g.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,225,180' : '0,0,0') + ',' + (0.02 + rnd() * 0.05).toFixed(3) + ')'; g.beginPath(); g.arc(c + Math.cos(ra) * rr, c + Math.sin(ra) * rr, 0.8 + rnd() * 2.2, 0, Math.PI * 2); g.fill(); }
    drawRunes(g, c, false);
    var mapTex = new T.CanvasTexture(cv); mapTex.encoding = T.sRGBEncoding; mapTex.anisotropy = 4; mapTex.needsUpdate = true;

    var ce = document.createElement('canvas'); ce.width = ce.height = 512;
    var ge = ce.getContext('2d');
    ge.fillStyle = '#000'; ge.fillRect(0, 0, 512, 512);
    drawRunes(ge, c, true);
    var emisTex = new T.CanvasTexture(ce); emisTex.encoding = T.sRGBEncoding; emisTex.anisotropy = 4; emisTex.needsUpdate = true;
    return { map: mapTex, emissive: emisTex };
  }
  function glowTexture(T) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var g = cv.getContext('2d'), rg = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    rg.addColorStop(0, 'rgba(255,196,110,.85)'); rg.addColorStop(0.4, 'rgba(255,170,80,.32)'); rg.addColorStop(1, 'rgba(255,150,60,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    var tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding; tex.needsUpdate = true;
    return tex;
  }
  function shadowTexture(T) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var g = cv.getContext('2d'), rg = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    rg.addColorStop(0, 'rgba(0,0,0,.72)'); rg.addColorStop(0.55, 'rgba(0,0,0,.38)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    var tex = new T.CanvasTexture(cv); tex.needsUpdate = true;
    return tex;
  }
  function buildPedestal(T) {
    var g = new T.Group();
    var stone = new T.MeshLambertMaterial({ color: 0x040302 });
    var stoneDark = new T.MeshLambertMaterial({ color: 0x020202 });
    var brass = new T.MeshStandardMaterial({ color: 0x5e4119, roughness: 0.42, metalness: 0.76, emissive: 0x3a2206, emissiveIntensity: 0.55 });
    var base = new T.Mesh(new T.CylinderGeometry(1.18, 1.25, 0.10, 64), stoneDark); base.position.y = 0.05; g.add(base);
    var drum = new T.Mesh(new T.CylinderGeometry(0.92, 1.0, 0.16, 64), stone); drum.position.y = 0.175; g.add(drum);
    var rim = new T.Mesh(new T.TorusGeometry(0.925, 0.026, 10, 80), brass); rim.rotation.x = Math.PI / 2; rim.position.y = 0.258; g.add(rim);
    var tex = runeDiscTextures(T);
    var disc = new T.Mesh(new T.CircleGeometry(0.905, 72),
      new T.MeshStandardMaterial({ map: tex.map, roughness: 0.76, metalness: 0.25, emissive: 0xffb454, emissiveMap: tex.emissive, emissiveIntensity: 1.35 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.2575; g.add(disc);
    for (var i = 0; i < 4; i++) {
      var a = i / 4 * Math.PI * 2 + Math.PI / 4;
      var ft = new T.Mesh(new T.BoxGeometry(0.24, 0.20, 0.16), stoneDark);
      ft.position.set(Math.cos(a) * 1.02, 0.10, Math.sin(a) * 1.02); ft.rotation.y = -a + Math.PI / 2; g.add(ft);
      var stud = new T.Mesh(new T.BoxGeometry(0.10, 0.045, 0.18), brass);
      stud.position.set(Math.cos(a) * 1.02, 0.185, Math.sin(a) * 1.02); stud.rotation.y = -a + Math.PI / 2; g.add(stud);
    }
    var glow = new T.Mesh(new T.PlaneGeometry(1.55, 1.55), new T.MeshBasicMaterial({ map: glowTexture(T), transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.16 }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.261; glow.renderOrder = 2; g.add(glow);
    var sh = new T.Mesh(new T.PlaneGeometry(1.2, 1.2), new T.MeshBasicMaterial({ map: shadowTexture(T), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.262; sh.renderOrder = 3; g.add(sh);
    return g;
  }

  function ensureShowcase() {
    if (SH.renderer) return true;
    var T = shThree();
    if (!T || !T.WebGLRenderer) { SH.state = 'error'; SH.error = 'three-r147-missing'; return false; }
    try {
      var scene = new T.Scene();
      scene.add(new T.HemisphereLight(0xffe2c0, 0x3a2a1c, 0.68));
      var key = new T.DirectionalLight(0xffd6a8, 1.9); key.position.set(2.0, 3.6, 3.8); scene.add(key);
      var fill = new T.DirectionalLight(0xa9c0e4, 0.42); fill.position.set(-2.8, 1.6, 2.4); scene.add(fill);
      var rim = new T.DirectionalLight(0xffb46a, 1.55); rim.position.set(-1.8, 2.6, -3.2); scene.add(rim);
      var rim2 = new T.DirectionalLight(0xffc27a, 0.72); rim2.position.set(2.4, 1.8, -3.0); scene.add(rim2);
      scene.add(new T.AmbientLight(0x6a5644, 0.42));
      scene.add(buildPedestal(T));
      SH.pivot = new T.Group(); SH.pivot.position.set(0, SH.pedTop, 0);
      SH.spin = new T.Group(); SH.pivot.add(SH.spin);
      scene.add(SH.pivot);
      var camera = new T.PerspectiveCamera(26, 1, 0.1, 40);
      var renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputEncoding = T.sRGBEncoding;
      if (T.ACESFilmicToneMapping) { renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.18; }
      var canvas = renderer.domElement;
      canvas.className = 'cp-h2-canvas';
      canvas.setAttribute('tabindex', '0');
      canvas.setAttribute('aria-label', '3D 용병 미리보기 — 좌우로 드래그해 360도 돌려 보세요');
      bindShowcaseDrag(canvas);
      SH.scene = scene; SH.camera = camera; SH.renderer = renderer; SH.canvas = canvas; SH.contexts++;
      return true;
    } catch (e) { SH.state = 'error'; SH.error = String((e && e.message) || e); return false; }
  }

  function downscaleTexture(T, tex, maxSize) {
    try {
      var img = tex && (tex.image || (tex.source && tex.source.data));
      if (!img || !img.width || img.width <= maxSize) return tex;
      var s = maxSize / Math.max(img.width, img.height);
      var cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      var nt = new T.CanvasTexture(cv);
      nt.encoding = tex.encoding; nt.flipY = tex.flipY; nt.wrapS = tex.wrapS; nt.wrapT = tex.wrapT;
      nt.minFilter = tex.minFilter; nt.magFilter = tex.magFilter; nt.anisotropy = 4; nt.needsUpdate = true;
      try { tex.dispose(); } catch (e1) {}
      return nt;
    } catch (e2) { return tex; }
  }
  function shrinkModelTextures(T, obj, maxSize) {
    var keys = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap'];
    obj.traverse(function (n) {
      if (!n.isMesh || !n.material) return;
      var mats = Array.isArray(n.material) ? n.material : [n.material];
      for (var i = 0; i < mats.length; i++) {
        var m = mats[i]; if (!m) continue;
        for (var k = 0; k < keys.length; k++) { if (m[keys[k]]) m[keys[k]] = downscaleTexture(T, m[keys[k]], maxSize); }
        m.needsUpdate = true;
      }
    });
  }

  function normalizeMercModel(T, srcScene, height) {
    var obj = srcScene.clone(true);
    obj.rotation.y = Math.PI;   /* SF3D 정면(−Z) → 카메라(+Z) 정면 */
    obj.updateMatrixWorld(true);
    var bb = new T.Box3().setFromObject(obj), size = new T.Vector3(); bb.getSize(size);
    var s = size.y > 1e-6 ? height / size.y : 1;
    obj.scale.multiplyScalar(s); obj.updateMatrixWorld(true);
    bb.setFromObject(obj); var c = new T.Vector3(); bb.getCenter(c);
    obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
    obj.updateMatrixWorld(true);
    obj.traverse(function (n) { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; n.frustumCulled = true; } });
    /* 2048² SF3D 텍스처 → 1024² 로 줄여 캐시 모델 4종의 GPU 메모리 절감 (무대에서 보이는 크기에선 차이 없음) */
    try { shrinkModelTextures(T, obj, 1024); } catch (e) {}
    return obj;
  }

  function bindShowcaseDrag(cv) {
    if (!cv || cv.__cpDragBound) return; cv.__cpDragBound = true;
    cv.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      SH.dragging = true; SH.dragId = e.pointerId; SH.lastX = e.clientX; SH.lastDragAt = performance.now();
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault(); e.stopPropagation();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!SH.dragging || e.pointerId !== SH.dragId) return;
      var dx = e.clientX - SH.lastX; SH.lastX = e.clientX;
      SH.yaw -= dx * 0.014; SH.lastDragAt = performance.now();
      if (SH.spin) SH.spin.rotation.y = SH.yaw;
      e.preventDefault();
    });
    function end(e) {
      if (SH.dragId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== SH.dragId) return;
      SH.dragId = null; SH.dragging = false; SH.lastDragAt = performance.now();
    }
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('lostpointercapture', end);
    cv.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { SH.yaw += 0.25; SH.lastDragAt = performance.now(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { SH.yaw -= 0.25; SH.lastDragAt = performance.now(); e.preventDefault(); }
    });
  }

  function fitShowcaseCamera() {
    var T = shThree(); if (!T || !SH.camera || !SH.w || !SH.h) return;
    var aspect = SH.w / SH.h;
    var tf = Math.tan((26 * Math.PI / 180) / 2);
    var halfH = 1.30, cy = 1.02;
    var dist = Math.max(halfH / tf, 0.96 / (tf * aspect));
    SH.camDist = dist;
    SH.camera.aspect = aspect;
    SH.camera.position.set(0, cy + 0.90 * (dist / 5.20), dist);
    SH.camera.lookAt(0, cy - 0.02, 0);
    SH.camera.updateProjectionMatrix();
  }

  function selectedShowcaseState() {
    var merc = mercById(hallSel);
    var id = merc ? merc.id : null;
    var cached = !!(id && SH.cache[id]);
    var pending = !!(id && SH.pending[id]);
    var ready = !!(cached && SH.currentId === id && SH.state === 'ready');
    var failed = !!(id && !cached && !pending && SH.loadErrors[id]);
    return { id: id, cached: cached, pending: pending, ready: ready, failed: failed };
  }
  function updateShowcaseUi() {
    var st = document.getElementById('cpHallStage3d');
    if (!st) return;
    var sel = selectedShowcaseState();
    st.setAttribute('data-model', sel.id || '');
    st.setAttribute('data-state', sel.ready ? 'ready' : (sel.failed ? 'error' : 'loading'));
    st.classList.toggle('is-ready', sel.ready);
    var load = document.getElementById('cpHallLoad');
    if (load) {
      load.style.display = sel.ready ? 'none' : 'flex';
      load.textContent = sel.failed ? '3D 모델을 불러오지 못했습니다' : '3D 모델 불러오는 중…';
    }
  }

  function attachShowcaseModel(id) {
    var obj = SH.cache[id];
    if (!obj || !SH.spin) return false;
    while (SH.spin.children.length) SH.spin.remove(SH.spin.children[0]);
    SH.spin.add(obj);
    SH.model = obj; SH.currentId = id; SH.state = 'ready'; SH.error = null;
    updateShowcaseUi();
    return true;
  }
  /* 진행 중 요청 전부 무효화 — 도착해도 이제 pending 토큰이 없어 무시된다 */
  function cancelShowcasePending() {
    var keys = Object.keys(SH.pending);
    for (var i = 0; i < keys.length; i++) delete SH.pending[keys[i]];
    SH.loadingId = null;
  }
  function showcaseFail(id, token, err) {
    if (SH.pending[id] !== token) return;   /* stale failure — 현재 상태 건드리지 않음 */
    delete SH.pending[id];
    SH.loadErrors[id] = err;
    if (SH.loadingId === id) SH.loadingId = null;
    /* 현재 선택된 용병일 때만 상태·오류 반영 */
    if (hallSel === id && SH.currentId !== id) { SH.state = 'error'; SH.error = err; }
    updateShowcaseUi();
  }

  function showcaseLoad(id) {
    var T = shThree(); var merc = mercById(id);
    if (!T || !merc) return false;
    if (!ensureShowcase()) { updateShowcaseUi(); return false; }
    if (SH.cache[id]) {
      SH.error = null;
      if (SH.currentId !== id) attachShowcaseModel(id);
      SH.loadingId = SH.pending[id] ? id : null;
      updateShowcaseUi();
      return true;
    }
    /* 같은 id 요청이 이미 진행 중이면 새로 시작하지 않고 선택만 되돌린다 (A→B→A 시 중복 로드 0) */
    if (SH.pending[id]) {
      SH.loadingId = id;
      if (hallSel === id && !SH.cache[id] && !SH.loadErrors[id]) SH.state = 'loading';
      updateShowcaseUi();
      return true;
    }
    if (!T.GLTFLoader) { SH.state = 'error'; SH.error = 'gltf-loader-missing'; updateShowcaseUi(); return false; }
    var token = ++SH.reqSeq;
    SH.pending[id] = token;
    SH.loadingId = id;
    SH.error = null;
    if (SH.currentId !== id) { SH.state = 'loading'; }
    updateShowcaseUi();
    try {
      new T.GLTFLoader().load(merc.glb, function (gltf) {
        if (SH.pending[id] !== token) return;   /* stale success — 무시(캐시·모델·상태 오염 0) */
        try {
          var sc = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
          if (!sc) { showcaseFail(id, token, 'empty-glb'); return; }
          var obj = normalizeMercModel(T, sc, merc.height || 1.82);
          delete SH.pending[id];
          SH.cache[id] = obj;
          delete SH.loadErrors[id];
          if (SH.loadingId === id) SH.loadingId = null;
          SH.error = null;
          if (hallOpen && hallSel === id) attachShowcaseModel(id);
          updateShowcaseUi();
        } catch (e) {
          if (SH.pending[id] !== token) return;
          showcaseFail(id, token, String((e && e.message) || e));
        }
      }, undefined, function () {
        if (SH.pending[id] !== token) return;   /* stale failure — 무시 */
        showcaseFail(id, token, 'glb-load-failed:' + id);
      });
    } catch (e) {
      if (SH.pending[id] === token) showcaseFail(id, token, String((e && e.message) || e));
      return false;
    }
    return true;
  }

  function showcaseStep(dt) {
    var box = document.getElementById('cpHallStage3d'); if (!box || !SH.renderer) return;
    var w = box.clientWidth, h = box.clientHeight;
    if (w > 0 && h > 0 && (w !== SH.w || h !== SH.h)) { SH.w = w; SH.h = h; SH.renderer.setSize(w, h, false); fitShowcaseCamera(); }
    if (!SH.spin) return;
    if (!SH.dragging && (performance.now() - SH.lastDragAt > 2600)) SH.yaw += dt * 0.42;
    SH.spin.rotation.y = SH.yaw;
    SH.renderer.render(SH.scene, SH.camera);
    SH.frames++;
  }
  function showcaseLoop(now) {
    SH.rafId = 0;
    if (!SH.running) return;
    if (!hallOpen || !dom.hall || dom.hall.classList.contains('cp-hidden')) { SH.running = false; return; }
    var dt = Math.min(0.05, Math.max(0.001, (now - SH.lastT) / 1000)); SH.lastT = now;
    if (!document.hidden) {
      try { showcaseStep(dt); } catch (e) { SH.error = String((e && e.message) || e); SH.state = 'error'; SH.running = false; return; }
    }
    if (SH.running) SH.rafId = requestAnimationFrame(showcaseLoop);
  }
  function stopShowcase() {
    SH.running = false;
    if (SH.rafId) { try { cancelAnimationFrame(SH.rafId); } catch (e) {} SH.rafId = 0; }
    SH.dragging = false; SH.dragId = null;
  }
  function mountShowcase() {
    if (!ensureShowcase()) { updateShowcaseUi(); return; }
    var box = document.getElementById('cpHallStage3d');
    if (!box) return;
    if (SH.canvas.parentNode !== box) { box.innerHTML = ''; box.appendChild(SH.canvas); }
    SH.w = 0; SH.h = 0; SH.lastDragAt = performance.now();
    SH.running = true;
    if (!SH.rafId) { SH.lastT = performance.now(); SH.rafId = requestAnimationFrame(showcaseLoop); }
    showcaseLoad(hallSel);
    updateShowcaseUi();
  }

  function hire(id) {
    var merc = mercById(id);
    if (!merc) return { ok: false, reason: 'unknown' };
    if (!hallUnlocked()) { hallNote('2막 · 아덴 외성 여관 「잿빛 멧돼지」에서 개방됩니다.', 'warn'); return { ok: false, reason: 'locked' }; }
    if (ST.hired.indexOf(id) >= 0) return { ok: false, reason: 'already' };
    if (partyIds().length >= MAX_SLOTS) { hallNote('파티 동료 슬롯이 가득 찼습니다 — 최대 ' + MAX_SLOTS + '명.', 'warn'); return { ok: false, reason: 'full' }; }
    var S = S0(); if (!S) return { ok: false, reason: 'nostate' };
    if (Math.floor(S.gold) < merc.cost) { hallNote('골드가 부족합니다 — 보유 ' + Math.floor(S.gold) + ' G · 필요 ' + merc.cost + ' G.', 'warn'); return { ok: false, reason: 'gold' }; }
    S.gold = Math.floor(S.gold) - merc.cost;
    ST.hired.push(id);
    var a = ensureActor(id); var p = player0();
    if (a && p) { var idx = partyIds().indexOf(id); snapActor(a, idx < 0 ? 0 : idx, p); a.hp = a.maxHp; a.down = false; }
    save(); refreshChips(true);
    try { if (A1() && A1().updateHud) A1().updateHud(); } catch (e) {}
    try { if (A1() && A1().saveNow) A1().saveNow(); } catch (e2) {}
    hallNote(merc.name + ' (' + merc.role + ') 고용 완료 — ' + merc.cost + ' G 지불 · 남은 골드 ' + Math.floor(S.gold) + ' G.', 'good');
    if (a) speak(a, 'join', null, true);
    return { ok: true, gold: Math.floor(S.gold), hired: ST.hired.slice() };
  }
  function dismiss(id) {
    var i = ST.hired.indexOf(id);
    if (i < 0) return { ok: false, reason: 'not_hired' };
    ST.hired.splice(i, 1);
    if (popOpenFor === id) closePop();
    dropActor(id);
    save(); refreshChips(true);
    hallNote(nameOf(id) + ' 용병을 해제했습니다.', '');
    return { ok: true, hired: ST.hired.slice() };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 초기화 · 루프
   * ══════════════════════════════════════════════════════════════════════════ */
  function hookHudLayoutOnce() {
    var A = A1(); if (!A || A.__cpLayoutHooked) return;
    A.__cpLayoutHooked = true;
    if (typeof A.layoutHud === 'function') {
      var orig = A.layoutHud;
      A.layoutHud = function () {
        var r = orig.apply(this, arguments);
        try { layoutParty(); } catch (e) {}
        return r;
      };
    }
    try { window.addEventListener('resize', function () { try { layoutParty(); } catch (e) {} try { if (hallOpen) layoutHall(); } catch (eH) {} }); } catch (e2) {}
    try { window.addEventListener('orientationchange', function () { try { layoutParty(); } catch (e) {} try { if (hallOpen) layoutHall(); } catch (eH) {} }); } catch (e3) {}
  }
  function init() {
    if (inited) return;
    var A = A1(); if (!A) return;
    inited = true;
    /* ?mode=new → 새 여정: 동료 기록 초기화 — 단 기존 저장본을 "이어하기"로 복원한 부팅(restored/keptSave)은 유지 (#83 완주 패스 이음새: 재로드 후 합류 모달 재등장·합류 기록 소실 수정) */
    try {
      var md = (new URLSearchParams(location.search).get('mode') || '').toLowerCase();
      var bootRestored = false;
      try { var ss = (A.saveState ? A.saveState() : null); bootRestored = !!(ss && (ss.restored === true || ss.keptSave === 'existing-save')); } catch (eS) {}
      if (md === 'new' && !bootRestored) clearSaved();
    } catch (e) {}
    loadState();
    buildDom();
    hookHudLayoutOnce();
    syncActors();
    refreshChips(true);
    layoutParty();
  }

  function tick(ts) {
    requestAnimationFrame(tick);
    try {
      var A = A1();
      if (!A || !A.booted) return;
      if (!inited) init();
      if (!lastTs) lastTs = ts;
      var dt = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000)); lastTs = ts;
      simT += dt;
      checkJoinTrigger();
      updateAll(dt);
      /* HUD 갱신 (~7Hz) */
      if (!tick._uiT || ts - tick._uiT >= 140) {
        tick._uiT = ts;
        refreshChips(false); layoutParty();
      }
      if (joinShownFor === 'c1' && !ST.joined.c1 && dom.join && dom.join.classList.contains('cp-hidden')) joinHiddenAt = Date.now();
    } catch (e) {
      ERR.count++; ERR.last = String(e && e.stack || e); ERR.at = Date.now();
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * QA · 공개 API
   * ══════════════════════════════════════════════════════════════════════════ */
  function rectOf(el) { if (!el) return null; var r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; }

  var API = {
    MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, STORAGE_KEY: STORAGE_KEY, MAX_SLOTS: MAX_SLOTS,
    STORY: STORY, MERCS: MERCS, CLASS_INFO: CLASS_INFO, LINES: LINES,
    state: function () {
      return {
        v: ST.v, joined: { c1: !!ST.joined.c1, c2: !!ST.joined.c2 }, c1Class: ST.c1Class, c2Class: ST.c2Class,
        hired: ST.hired.slice(), stance: ST.stance || 'focus', party: partyIds(),
        hall: { open: hallOpen, unlocked: hallUnlocked(), previewUnlock: hallPreviewUnlock, act2Open: isAct2Open(), note: hallNoteMsg, selected: hallSel },
        joinOpen: !!(dom.join && !dom.join.classList.contains('cp-hidden')),
        popOpenFor: popOpenFor, speechOn: !!(dom.speech && dom.speech.classList.contains('is-on')),
        inited: inited, error: ERR.last, errCount: ERR.count, stats: Object.assign({}, STATS)
      };
    },
    party: function () {
      var p = player0(), out = [], ids = partyIds();
      for (var i = 0; i < ids.length; i++) {
        var a = actors[ids[i]]; if (!a) continue;
        var m = modelOf(a.id) || {};
        out.push({ id: a.id, name: a.def.name, role: roleOf(a.id), cls: a.cls, level: a.lvl, hp: Math.round(a.hp), maxHp: a.maxHp, atk: a.atk,
          down: !!a.down, x: Math.round(a.x * 100) / 100, z: Math.round(a.z * 100) / 100,
          distToPlayer: p ? Math.round(dist2(a.x, a.z, p.x, p.z) * 100) / 100 : null,
          distToDog: null, visible: !!a.visible, groupVisible: !!(a.group && a.group.visible), glbState: a.glbState, glbErr: a.glbErr || null,
          targetId: a.targetId, moving: !!a.moving, skillCd: Math.round(a.skillCd * 100) / 100, atkCd: Math.round(a.atkCd * 100) / 100,
          model: m.glb, icon: m.icon, stats: Object.assign({}, a.stats) });
      }
      return out;
    },
    chips: function () {
      var out = [];
      if (!dom.party) return out;
      var list = dom.party.querySelectorAll('.cp-chip');
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        out.push({ cid: el.getAttribute('data-cid') || 'hall', cls: el.className, rect: rectOf(el), stance: el.getAttribute('data-stance'), hp: (function () { var b = el.querySelector('.cp-chip__hp > i'); return b ? b.style.width : null; })(), label: el.getAttribute('aria-label') });
      }
      return out;
    },
    domRects: function () {
      var q = function (s) { return rectOf(document.querySelector(s)); };
      return { party: rectOf(dom.party), speech: rectOf(dom.speech), pop: rectOf(dom.pop), join: rectOf(dom.join), hall: rectOf(dom.hall),
        status: q('#a1HudV3 [data-hv3id="status"]'), minimap: q('#a1Minimap'), buff: q('#hv3Buff'), dogBadge: q('#dkBadge'), gold: q('#a1HudV3 [data-hv3id="gold"]'), quest: q('#a1QuestToggle') };
    },
    openHall: openHall, closeHall: closeHall, hire: hire, dismiss: dismiss, setStance: setStance, getStance: function () { return ST.stance || 'focus'; },
    hallSelect: selectMerc,
    hallState: function () {
      var merc = mercById(hallSel);
      var act = document.getElementById('cpHallAct');
      var cards = [];
      if (dom.hall) { var list = dom.hall.querySelectorAll('.cp-h2-card'); for (var i = 0; i < list.length; i++) cards.push({ id: list[i].getAttribute('data-pick'), sel: list[i].classList.contains('is-sel'), rect: rectOf(list[i]) }); }
      var tk = function (sel) { var n = dom.hall ? dom.hall.querySelector(sel) : null; return n ? n.textContent.replace(/\s+/g, ' ').trim() : null; };
      var slots = [];
      if (dom.hall) { var sl = dom.hall.querySelectorAll('.cp-h2-slot'); for (var k = 0; k < sl.length; k++) { var im = sl[k].querySelector('img'); slots.push({ filled: sl[k].classList.contains('is-on'), img: im ? im.getAttribute('src') : null }); } }
      var ctx = SH.renderer ? SH.renderer.getContext() : null;
      return {
        open: hallOpen, selected: hallSel, selectedName: merc ? merc.name : null, unlocked: hallUnlocked(), gold: goldNow(), note: hallNoteMsg,
        cards: cards, slots: slots, name: tk('.cp-h2-name'), skill: tk('.cp-h2-skill'), cost: tk('.cp-h2-cost'),
        chips: (function () { var out = [], l = dom.hall ? dom.hall.querySelectorAll('.cp-h2-chip') : []; for (var j = 0; j < l.length; j++) out.push(l[j].textContent.replace(/\s+/g, ' ').trim()); return out; })(),
        action: act ? { label: act.textContent, disabled: !!act.disabled, hire: act.getAttribute('data-hire'), dismiss: act.getAttribute('data-dismiss') } : null,
        showcase: { state: SH.state, error: SH.error, currentId: SH.currentId, loadingId: SH.loadingId, cached: Object.keys(SH.cache), pending: Object.keys(SH.pending), loadErrors: Object.assign({}, SH.loadErrors), reqSeq: SH.reqSeq, yaw: Math.round(SH.yaw * 1000) / 1000, frames: SH.frames, running: SH.running, dragging: SH.dragging, w: SH.w, h: SH.h, camDist: Math.round(SH.camDist * 100) / 100, contexts: SH.contexts,
          canvasInStage: !!(SH.canvas && SH.canvas.parentNode && SH.canvas.parentNode.id === 'cpHallStage3d'), contextLost: ctx ? !!(ctx.isContextLost && ctx.isContextLost()) : null },
        rects: hallRects()
      };
    },
    hallSetYaw: function (v) { SH.yaw = +v || 0; if (SH.spin) SH.spin.rotation.y = SH.yaw; SH.lastDragAt = performance.now(); return SH.yaw; },
    /* QA·절전 — 3D 루프 잠시 멈춤/재개/한 프레임 (실제 화면에서는 고용소가 열린 동안 계속 돈다) */
    hallPause3D: function () { stopShowcase(); return true; },
    hallResume3D: function () { if (!hallOpen) return false; SH.running = true; if (!SH.rafId) { SH.lastT = performance.now(); SH.rafId = requestAnimationFrame(showcaseLoop); } return true; },
    hallStepOnce: function (dt) { try { showcaseStep(Math.max(0.001, Math.min(0.05, Number(dt) || 0.016))); return { ok: true, frames: SH.frames, yaw: SH.yaw }; } catch (e) { return { ok: false, error: String((e && e.message) || e) }; } },
    openJoin: openJoin, confirmJoin: confirmJoin,
    showSpeech: function (cid, line) { var a = actors[cid]; if (a) showSpeech(a, line || '테스트'); return true; },
    setDialogueProvider: function (fn) { dialogueProvider = (typeof fn === 'function') ? fn : null; return !!dialogueProvider; },
    onMobStrike: onMobStrike,
    clearSaved: clearSaved,
    qaConfirmJoin: confirmJoin,
    qaOpenJoin: function (id) { return openJoin(id || 'c1'); },
    qaOpenHall: function (opts) { return openHall(Object.assign({ previewUnlock: true }, opts || {})); },
    qaSetGold: function (n) { var S = S0(); if (!S) return null; S.gold = Math.max(0, Math.floor(Number(n) || 0)); try { A1().updateHud(); } catch (e) {} if (hallOpen) renderHall(); return S.gold; },
    qaJoinNow: function (id) {
      id = id || 'c1';
      /* 합류 모달 없이 즉시 합류(테스트용) */
      if (ST.joined[id]) return true;
      ST.joined[id] = true; if (id === 'c1') resolveC1Class(); else resolveC2Class();
      var a = ensureActor(id), p = player0();
      if (a && p) { var idx = partyIds().indexOf(id); snapActor(a, idx < 0 ? 0 : idx, p); a.hp = a.maxHp; }
      save(); refreshChips(true);
      return true;
    },
    qaForceStrike: function (atk) {
      var ids = partyIds(); if (!ids.length) return 0;
      var a = actors[ids[0]]; if (!a) return 0;
      return onMobStrike({ aiId: 'qa' }, a.x, a.z, atk != null ? atk : 40);
    },
    qaSimulateDown: function (id) {
      var a = actors[id || partyIds()[0]]; if (!a) return null;
      a.hp = 0; a.down = true; a.downT = 0; a.stats.downs++; STATS.downs++;
      return true;
    },
    qaHealAll: function () { var ids = partyIds(); for (var i = 0; i < ids.length; i++) if (actors[ids[i]]) { actors[ids[i]].hp = actors[ids[i]].maxHp; actors[ids[i]].down = false; } return true; },
    qaSnap: function () { var p = player0(); if (!p) return false; var ids = partyIds(); for (var i = 0; i < ids.length; i++) { if (actors[ids[i]]) snapActor(actors[ids[i]], i, p); } return true; },
    qaReset: function () { clearSaved(); ST = freshState(); Object.keys(actors).forEach(dropActor); actors = {}; chipSig = ''; refreshChips(true); return true; },
    qaLayout: function () {
      var rects = API.domRects();
      function ov(a, b) { if (!a || !b) return 0; var ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)); var iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); return (ix > 0 && iy > 0) ? ix * iy : 0; }
      var chips = API.chips(), issues = [];
      var others = [['status', rects.status], ['minimap', rects.minimap], ['buff', rects.buff], ['dogBadge', rects.dogBadge], ['gold', rects.gold], ['quest', rects.quest]];
      for (var i = 0; i < chips.length; i++) {
        if (!chips[i].rect) continue;
        for (var j = 0; j < others.length; j++) { if (ov(chips[i].rect, others[j][1]) > 0) issues.push(chips[i].cid + '~' + others[j][0]); }
        for (var k = i + 1; k < chips.length; k++) { if (ov(chips[i].rect, chips[k].rect) > 0) issues.push(chips[i].cid + '~' + chips[k].cid); }
        var r = chips[i].rect, vw = window.innerWidth, vh = window.innerHeight;
        if (r.left < 0 || r.top < 0 || r.right > vw || r.bottom > vh) issues.push(chips[i].cid + ':oov');
      }
      if (rects.speech) {
        for (var s = 0; s < others.length; s++) { if (ov(rects.speech, others[s][1]) > 0) issues.push('speech~' + others[s][0]); }
      }
      return { issues: issues, chips: chips, rects: rects, viewport: window.innerWidth + 'x' + window.innerHeight };
    },
    _actors: actors,
    _dom: dom,
    _showcase: SH
  };
  window.Act1Companions = API;
  try { if (window.A1) window.A1.companions = API; } catch (e) {}
  try { window.dispatchEvent(new CustomEvent('act1-companions-ready')); } catch (e2) {}

  /* 루프 시작 — A1.booted 대기 */
  requestAnimationFrame(tick);
})();
