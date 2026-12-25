/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_combat.js
 * 실시간 이동/충돌 · 기본/강공격/구르기 · 히트스톱/피격 플래시/데미지 숫자
 * 몬스터 AI(대기·추적·공격 전조·사망) · 드랍/골드 자석 · Lv 1→10 · 2단계 유품 강화
 * 시작 = 아버지의 오두막 실내(참나무 상자 → 유품 수령 → 나무 문 → 고향 마을)
 * ========================================================================== */
(function () {
  'use strict';
  var CFG = window.Act1Config;
  var W = CFG.WORLD;
  var WORLD = window.Act1World;
  var T = window.THREE;

  var A1 = { booted: false, mode: 'indoor', _bootError: null };
  window.A1 = A1;

  /* ------------------------------------------------------------ 유틸 */
  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function dist(ax, az, bx, bz) { return Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz)); }
  function normAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function nowMs() { return Math.round((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()); }
  /** 노을 절벽에서 고른 모험자 이름 — 태그 제거 · 공백 정리 · 12자 제한 · 비었으면 기본값 */
  function cleanHeroName(v) {
    var s = String(v == null ? '' : v).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
    return s || CFG.DEFAULT_HERO.name;
  }
  function cleanGender(v) {
    var g = String(v == null ? '' : v).toLowerCase();
    return (g === 'f' || g === 'female' || g === 'woman' || g === 'w') ? 'f' : 'm';
  }

  /* ------------------------------------------------------------ 상태 */
  var S = {
    classId: 'warrior', gender: 'm', heroName: CFG.DEFAULT_HERO.name, level: 1, exp: 0, gold: 0,
    hp: 0, mp: 0, maxHp: 0, maxMp: 0, atk: 0, crit: 0.05, speed: 4.5,
    mats: { rustIron: 0, roughLeather: 0 },
    potions: { hp: 2, mp: 1 },
    heirloom: null,           // null | { stage: 1..2 }
    quest: CFG.QUESTS.map(function () { return { count: 0, done: false }; }),
    subQuest: CFG.SUB_QUESTS.map(function (q) { return { id: q.id, count: 0, done: false }; }),
    tracked: null,            // 명시 추적 키 'm0'|'s1' … null = 자동(QUEST_ORDER 순서 첫 미완료 주 퀘스트 → 서브)
    kills: 0, upgraded: false, letter: false,
    zone: 'cabin', zoneName: '외진 오두막',
    dead: false, deadT: 0,
    frames: 0, fps: 60
  };
  A1.S = S;
  A1.questTab = 'main';

  var player = {
    group: null, weapon: null, x: 0, z: 0, yaw: Math.PI,
    atkCd: 0, heavyCd: 0, dodgeCd: 0, dodgeT: 0, iframeT: 0,
    swingT: 0, heavyWindupT: 0, walkT: 0, hitT: 0, regenT: 0,
    pendingHits: [], afterimages: []
  };
  var mobs = [];
  var drops = [];
  var projectiles = [];
  var fx = [];
  var respawnQueue = [];
  var hitstopT = 0;
  var keys = {};
  var moveVec = { x: 0, y: 0 };       // 모바일 조이스틱
  var camYaw = 0.62, camDist = 11.5, camCur = new T.Vector3(0, 10, 14);
  var pointerNdc = null, attackQueued = 0;
  var interactTarget = null;
  var zoneTimer = 0;
  var rafT = 0, lastT = 0;

  /* ------------------------------------------------------ 사운드(무료, WebAudio 합성) */
  var AC = null;
  function sfx(kind) {
    try {
      if (navigator.webdriver) return; /* QA 헤드리스 — 오디오 디바이스 에러 원천 차단 */
      if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
      var t0 = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
      o.connect(g); g.connect(AC.destination);
      if (kind === 'hit') { o.type = 'square'; o.frequency.setValueAtTime(180, t0); o.frequency.exponentialRampToValueAtTime(70, t0 + 0.09); g.gain.setValueAtTime(0.05, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1); o.start(t0); o.stop(t0 + 0.11); }
      else if (kind === 'swing') { o.type = 'sawtooth'; o.frequency.setValueAtTime(520, t0); o.frequency.exponentialRampToValueAtTime(160, t0 + 0.07); g.gain.setValueAtTime(0.025, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08); o.start(t0); o.stop(t0 + 0.09); }
      else if (kind === 'hurt') { o.type = 'triangle'; o.frequency.setValueAtTime(140, t0); o.frequency.exponentialRampToValueAtTime(60, t0 + 0.16); g.gain.setValueAtTime(0.07, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18); o.start(t0); o.stop(t0 + 0.19); }
      else if (kind === 'gold') { o.type = 'sine'; o.frequency.setValueAtTime(880, t0); o.frequency.setValueAtTime(1320, t0 + 0.06); g.gain.setValueAtTime(0.03, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14); o.start(t0); o.stop(t0 + 0.15); }
      else if (kind === 'level') { o.type = 'sine'; [523, 659, 784, 1046].forEach(function (f, i) { o.frequency.setValueAtTime(f, t0 + i * 0.09); }); g.gain.setValueAtTime(0.04, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5); o.start(t0); o.stop(t0 + 0.52); }
      else if (kind === 'pickup') { o.type = 'sine'; o.frequency.setValueAtTime(660, t0); o.frequency.exponentialRampToValueAtTime(990, t0 + 0.12); g.gain.setValueAtTime(0.035, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.2); o.start(t0); o.stop(t0 + 0.21); }
      else if (kind === 'door') { o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t0); o.frequency.linearRampToValueAtTime(60, t0 + 0.3); g.gain.setValueAtTime(0.03, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35); o.start(t0); o.stop(t0 + 0.36); }
      else if (kind === 'forge') { o.type = 'square'; o.frequency.setValueAtTime(220, t0); o.frequency.setValueAtTime(180, t0 + 0.12); o.frequency.setValueAtTime(260, t0 + 0.24); g.gain.setValueAtTime(0.05, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45); o.start(t0); o.stop(t0 + 0.46); }
    } catch (e) { /* 사운드 실패는 무시 */ }
  }

  /* ------------------------------------------------------ UI 렌더 (v89 컴팩트 HUD) */
  /* 퀘스트 — 좌상단 반투명 흑요석 추적기(1줄) → 탭(주 퀘스트 / 서브 퀘스트) + [추적] 선택기 */
  function questStatusText(q, st) {
    if (st.done) return '완료';
    if (q.target > 1) return Math.min(st.count, q.target) + '/' + q.target;
    return '진행';
  }
  function mainDoneCount() { return S.quest.filter(function (q) { return q.done; }).length; }
  /* 현재 추적 중 퀘스트 — 명시 선택(S.tracked)이 완료되면 자동으로 첫 미완료 주 → 서브로 넘어간다 */
  function resolveTracked() {
    if (S.tracked) {
      var kind = S.tracked.charAt(0) === 's' ? 'sub' : 'main', idx = parseInt(S.tracked.slice(1), 10) || 0;
      if (kind === 'main' && CFG.QUESTS[idx] && !S.quest[idx].done) return { key: S.tracked, kind: kind, idx: idx, quest: CFG.QUESTS[idx], st: S.quest[idx] };
      if (kind === 'sub' && CFG.SUB_QUESTS[idx] && S.subQuest[idx] && !S.subQuest[idx].done) return { key: S.tracked, kind: kind, idx: idx, quest: CFG.SUB_QUESTS[idx], st: S.subQuest[idx] };
      S.tracked = null;
    }
    for (var oi = 0; oi < (CFG.QUEST_ORDER || [0, 1, 2]).length; oi++) {
      var qi = CFG.QUEST_ORDER[oi];
      if (CFG.QUESTS[qi] && S.quest[qi] && !S.quest[qi].done) return { key: 'm' + qi, kind: 'main', idx: qi, quest: CFG.QUESTS[qi], st: S.quest[qi] };
    }
    for (var j = 0; j < CFG.SUB_QUESTS.length; j++) if (!S.subQuest[j].done) return { key: 's' + j, kind: 'sub', idx: j, quest: CFG.SUB_QUESTS[j], st: S.subQuest[j] };
    return null;
  }
  function renderQuests() {
    var box = el('a1QList');
    if (!box) return;
    var tab = A1.questTab === 'sub' ? 'sub' : 'main';
    var tr = resolveTracked();
    var html = '';
    var list = tab === 'main' ? CFG.QUESTS : CFG.SUB_QUESTS;
    var prefix = tab === 'main' ? 'm' : 's';
    list.forEach(function (q, i) {
      var st = tab === 'main' ? S.quest[i] : S.subQuest[i];
      var key = prefix + i;
      var tracked = !!(tr && tr.key === key);
      html += '<div class="a1-q' + (st.done ? ' done' : '') + (tracked ? ' tracked' : '') + '" data-q="' + key + '" role="button" tabindex="0"' + (st.done ? ' aria-disabled="true"' : '') + '>' +
        '<span class="mk">' + (st.done ? '✓' : (i + 1)) + '</span>' +
        '<span class="tx">' + q.title + '</span>' +
        '<span class="ct">' + questStatusText(q, st) + '</span>' +
        '<span class="trk">추적</span></div>';
    });
    box.innerHTML = html;
    el('a1QCnt').textContent = mainDoneCount() + '/' + CFG.QUESTS.length;
    var qcur = el('a1QCur');
    if (qcur) {
      if (tr) qcur.textContent = tr.quest.title + (tr.quest.target > 1 ? ' ' + Math.min(tr.st.count, tr.quest.target) + '/' + tr.quest.target : '');
      else qcur.textContent = '모든 퀘스트 완료';
    }
    var tm = el('a1TabMain'), ts = el('a1TabSub');
    if (tm) { tm.classList.toggle('on', tab === 'main'); tm.setAttribute('aria-selected', tab === 'main' ? 'true' : 'false'); }
    if (ts) { ts.classList.toggle('on', tab === 'sub'); ts.setAttribute('aria-selected', tab === 'sub' ? 'true' : 'false'); }
  }
  function setQuestTab(tab) {
    A1.questTab = tab === 'sub' ? 'sub' : 'main';
    renderQuests();
    checkLayout();
    return A1.questTab;
  }
  A1.setQuestTab = setQuestTab;
  /* [추적] 선택 — 이 퀘스트의 목표로 금줄(황금 등불 안내 길)이 향한다 */
  function trackQuest(key) {
    key = String(key || '');
    var kind = key.charAt(0) === 's' ? 'sub' : 'main', idx = parseInt(key.slice(1), 10) || 0;
    if (kind === 'main' && CFG.QUESTS[idx]) {
      if (S.quest[idx].done) return false;
      S.tracked = 'm' + idx;
    } else if (kind === 'sub' && CFG.SUB_QUESTS[idx]) {
      if (S.subQuest[idx].done) return false;
      S.tracked = 's' + idx;
    } else return false;
    renderQuests();
    updateQuestGuide(rafT);
    return true;
  }
  A1.trackQuest = trackQuest;

  function toggleQuests(force) {
    var panel = el('a1Quests'), tog = el('a1QuestToggle');
    if (!panel || !tog) return false;
    var open = typeof force === 'boolean' ? force : panel.classList.contains('a1-hidden');
    panel.classList.toggle('a1-hidden', !open);
    tog.setAttribute('aria-expanded', open ? 'true' : 'false');
    A1.questOpen = open;
    checkLayout();
    return open;
  }
  A1.toggleQuests = toggleQuests;

  A1.updateHud = function () {
    el('barHp').querySelector('i').style.transform = 'scaleX(' + clamp(S.hp / S.maxHp, 0, 1) + ')';
    el('txtHp').textContent = 'HP ' + Math.ceil(S.hp) + ' / ' + Math.ceil(S.maxHp);
    el('barMp').querySelector('i').style.transform = 'scaleX(' + clamp(S.mp / S.maxMp, 0, 1) + ')';
    el('txtMp').textContent = 'MP ' + Math.floor(S.mp) + ' / ' + Math.ceil(S.maxMp);
    var expNext = CFG.EXP_TO_NEXT[Math.min(S.level - 1, CFG.EXP_TO_NEXT.length - 1)] || 9999;
    el('barExp').querySelector('i').style.transform = 'scaleX(' + clamp(S.exp / expNext, 0, 1) + ')';
    el('txtExp').textContent = 'EXP ' + S.exp + ' / ' + (S.level >= CFG.MAX_LEVEL ? 'MAX' : expNext);
    el('a1LvBadge').textContent = 'Lv.' + S.level;
    el('a1Gold').textContent = S.gold;
    var badge = el('a1HeirBadge');
    if (S.heirloom) {
      var h = CFG.HEIRLOOM[S.classId][S.heirloom.stage - 1];
      badge.innerHTML = icoSvg(classIco()) + ' ' + h.name + ' · ' + CFG.TIER_LABEL[S.heirloom.stage - 1];
      badge.classList.remove('unsold');
      badge.title = h.desc;
    } else {
      badge.textContent = '유품 미수령';
    }
    el('pCntHp').textContent = S.potions.hp || 0;
    el('pCntMp').textContent = S.potions.mp || 0;
    var mc = el('a1MatCount');
    if (S.mats.rustIron + S.mats.roughLeather > 0) {
      mc.style.display = '';
      mc.innerHTML = '<span title="녹슨 철조각" class="a1-ico">' + icoSvg('iron') + '</span>' + S.mats.rustIron + ' <span title="거친 가죽" class="a1-ico">' + icoSvg('leather') + '</span>' + S.mats.roughLeather;
    } else mc.style.display = 'none';
    renderQuests();
    /* 강화 버튼 */
    var ready = A1.upgradeReady();
    el('a1Upgrade').classList.toggle('a1-hidden', !ready);
  };

  A1.upgradeReady = function () {
    if (S.upgraded || !S.heirloom) return false;
    var c = CFG.UPGRADE_COSTS[2];
    return S.mats.rustIron >= c.mats.rustIron && S.mats.roughLeather >= c.mats.roughLeather && S.gold >= c.gold;
  };

  function toast(html) {
    var d = document.createElement('div');
    d.className = 'a1-toast a1-glass';
    d.innerHTML = html;   /* 미니멀 SVG 아이콘 + 한글 — OS 이모지 0 */
    el('a1Toast').appendChild(d);
    setTimeout(function () { d.remove(); }, 2700);
  }

  function setZone(id, name, sub) {
    if (S.zone === id) return;
    S.zone = id; S.zoneName = name;
    var z = el('a1Zone');
    el('a1ZoneName').textContent = name;
    el('a1ZoneSub').textContent = sub || '';
    z.style.opacity = '1';
    zoneTimer = 2.6;
  }

  /* ------------------------------------------------------ 화면 좌표 변환 */
  var projV = null;
  function toScreen(x, y, z) {
    if (!projV) projV = new T.Vector3();
    projV.set(x, y, z).project(WORLD.camera);
    var w = window.innerWidth, h = window.innerHeight;
    return { x: (projV.x * 0.5 + 0.5) * w, y: (-projV.y * 0.5 + 0.5) * h, behind: projV.z > 1 };
  }

  function dmgNumber(x, y, z, text, cls) {
    var sp = toScreen(x, y, z);
    if (sp.behind) return;
    var d = document.createElement('div');
    d.className = 'a1-dmg' + (cls ? ' ' + cls : '');
    d.style.left = (sp.x + rnd(-14, 14)) + 'px';
    d.style.top = sp.y + 'px';
    d.textContent = text;
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 820);
  }

  /* ------------------------------------------------------ 퀘스트 */
  function questProgress(idx, n) {
    var q = S.quest[idx], cfg = CFG.QUESTS[idx];
    if (q.done) return;
    q.count += (n || 1);
    if (q.count >= cfg.target) {
      q.done = true;
      toast(icoSvg('scroll') + ' 퀘스트 완료 — ' + cfg.text);
      if (idx === 0) { gainExp(12); }
      if (idx === 1) { gainExp(30); S.gold += 40; toast(icoSvg('coin') + ' 보상 +40G'); }
      if (idx === 2) { gainExp(40); }
      if (S.tracked === 'm' + idx) S.tracked = null;
    }
    A1.updateHud();
  }
  /* 서브 퀘스트 진행 — 여신 기도 · 우물물 · 대장간 화덕 */
  function subQuestProgress(id, n) {
    var idx = -1;
    for (var i = 0; i < CFG.SUB_QUESTS.length; i++) if (CFG.SUB_QUESTS[i].id === id) { idx = i; break; }
    if (idx < 0) return;
    var cfg = CFG.SUB_QUESTS[idx], st = S.subQuest[idx];
    if (st.done) return;
    st.count += (n || 1);
    if (st.count >= cfg.target) {
      st.done = true;
      toast(icoSvg('scroll') + ' 서브 퀘스트 완료 — ' + cfg.text);
      if (id === 'goddess') gainExp(15);
      else if (id === 'well') gainExp(8);
      else if (id === 'forge') gainExp(10);
      if (S.tracked === 's' + idx) S.tracked = null;
    }
    A1.updateHud();
  }

  /* ------------------------------------------------------ 성장 */
  function recalcStats() {
    var c = CFG.CLASSES[S.classId];
    var g = c.growth, lv = S.level - 1;
    S.maxHp = Math.round(c.base.hp + g.hp * lv);
    S.maxMp = Math.round(c.base.mp + g.mp * lv);
    S.atk = c.base.atk + g.atk * lv;
    S.crit = c.base.crit;
    S.speed = c.base.speed;
    if (S.heirloom) S.atk += CFG.TIER_ATK[S.heirloom.stage - 1];
  }
  function gainExp(n) {
    if (S.level >= CFG.MAX_LEVEL) return;
    S.exp += n;
    var leveled = false;
    while (S.level < CFG.MAX_LEVEL && S.exp >= CFG.EXP_TO_NEXT[S.level - 1]) {
      S.exp -= CFG.EXP_TO_NEXT[S.level - 1];
      S.level++; leveled = true;
    }
    if (S.level >= CFG.MAX_LEVEL) S.exp = 0;
    if (leveled) {
      recalcStats(); S.hp = S.maxHp; S.mp = S.maxMp;
      toast(icoSvg('star') + ' 레벨 업! Lv ' + S.level);
      sfx('level');
      levelRing();
    }
    A1.updateHud();
  }
  function levelRing() {
    var m = new T.Mesh(new T.TorusGeometry(1.0, 0.06, 8, 32), new T.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.9 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(player.x, WORLD.groundY(player.x, player.z) + 0.3, player.z);
    WORLD.scene.add(m);
    fx.push({ mesh: m, t: 0, dur: 0.9, kind: 'ring' });
  }

  /* ------------------------------------------------------ 아이템 팝업(유품 수령) */
  function showHeirloomPopup(cb) {
    var h = CFG.HEIRLOOM[S.classId][0];
    el('popName').innerHTML = icoSvg(classIco()) + ' ' + h.name;
    el('popTier').textContent = '1단계 유품 · 공격력 +' + CFG.TIER_ATK[0];
    el('popDesc').textContent = h.desc;
    var pop = el('a1ItemPop');
    pop.classList.remove('a1-hidden');
    var ok = el('popOk');
    var handler = function () {
      ok.removeEventListener('click', handler);
      pop.classList.add('a1-hidden');
      cb();
    };
    ok.addEventListener('click', handler);
  }

  /* ------------------------------------------------------ 아버지의 유품 회상 훅
   * 상자 상호작용 →
   *   ① window.ACT1_HOOKS.playFatherFlashback(done) 에 3D 컷신 모듈이 등록돼 있으면 먼저 재생(모듈이 done()/Promise 완료)
   *   ② 없으면 내장 1.5초 정적 연출("아버지는 옛날 전설의 기사였다." · Skip) → Lv 1 아버지의 유품 수령 팝업.
   * 영상 파일·<video> 미사용(요청 0 · 404 0 · 추가 MB 0). 훅이 던지거나 거부하면 내장 연출로 폴백. */
  var FLASH = {
    active: false, phase: 'idle', source: null, skipped: false, hookError: null,
    holdTimer: 0, fadeTimer: 0, progressTimer: 0, pending: null, bound: false, startedAt: 0, finishedAt: 0
  };
  A1.flashback = function () {
    var cfg = CFG.FATHER_FLASH || {};
    var hooks = (typeof window !== 'undefined' && window.ACT1_HOOKS) || null;
    return {
      active: FLASH.active, phase: FLASH.phase, source: FLASH.source, skipped: FLASH.skipped,
      hookError: FLASH.hookError, holdMs: cfg.holdMs || 1500,
      hookRegistered: !!(hooks && typeof hooks[cfg.hookName || 'playFatherFlashback'] === 'function'),
      startedAt: FLASH.startedAt, finishedAt: FLASH.finishedAt
    };
  };
  function flashPrefersReduced() {
    try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }
  function flashCleanup() {
    clearTimeout(FLASH.holdTimer); clearTimeout(FLASH.fadeTimer); clearInterval(FLASH.progressTimer);
    FLASH.holdTimer = 0; FLASH.fadeTimer = 0; FLASH.progressTimer = 0;
  }
  function finishFlashback(skipped) {
    if (!FLASH.active || FLASH.phase === 'leaving') return false;
    FLASH.phase = 'leaving';
    FLASH.skipped = !!skipped;
    flashCleanup();
    /* 훅(회상 영상) 경로에서 외부에서 건너뛰기가 들어오면 오버레이도 즉시 정리 */
    if (FLASH.source === 'hook') {
      try {
        var hs = window.ACT1_HOOKS;
        if (hs && typeof hs.cancelFatherFlashback === 'function') hs.cancelFatherFlashback();
      } catch (e) { /* noop */ }
    }
    var box = el('a1Flash');
    if (FLASH.source === 'builtin' && box) { box.classList.remove('is-on'); box.classList.add('is-leaving'); }
    var done = function () {
      if (FLASH.phase !== 'leaving') return;
      if (box) { box.classList.add('a1-hidden'); box.classList.remove('is-leaving', 'is-on'); }
      FLASH.active = false; FLASH.phase = 'done'; FLASH.finishedAt = nowMs();
      var cb = FLASH.pending; FLASH.pending = null;
      try { if (typeof cb === 'function') cb(); } catch (e) { console.error('[act1] flashback callback', e); }
    };
    if (FLASH.source === 'builtin' && box && !flashPrefersReduced()) FLASH.fadeTimer = setTimeout(done, (CFG.FATHER_FLASH && CFG.FATHER_FLASH.fadeMs) || 320);
    else done();
    return true;
  }
  function startBuiltinFlash() {
    var cfg = CFG.FATHER_FLASH || {};
    FLASH.source = 'builtin';
    var box = el('a1Flash');
    if (!box) { finishFlashback(true); return; }
    if (el('a1FlashLine')) el('a1FlashLine').textContent = cfg.line || '아버지는 옛날 전설의 기사였다.';
    if (el('a1FlashSub')) el('a1FlashSub').textContent = cfg.sub || '';
    var bar = el('a1FlashBar'); if (bar) bar.style.width = '0%';
    box.classList.remove('a1-hidden', 'is-leaving');
    requestAnimationFrame(function () { if (FLASH.active && FLASH.source === 'builtin') box.classList.add('is-on'); });
    setTimeout(function () { if (FLASH.active && FLASH.source === 'builtin') box.classList.add('is-on'); }, 60);
    var hold = cfg.holdMs || 1500, t0 = nowMs();
    clearInterval(FLASH.progressTimer);
    FLASH.progressTimer = setInterval(function () {
      if (!FLASH.active || FLASH.source !== 'builtin') return;
      var k = Math.min(1, (nowMs() - t0) / hold);
      if (bar) bar.style.width = (k * 100).toFixed(1) + '%';
    }, 60);
    clearTimeout(FLASH.holdTimer);
    FLASH.holdTimer = setTimeout(function () {
      if (FLASH.active && FLASH.source === 'builtin' && FLASH.phase === 'running') finishFlashback(false);
    }, hold);
  }
  function playFlashback(onDone) {
    var cfg = CFG.FATHER_FLASH || {};
    if (!cfg.enabled) { if (typeof onDone === 'function') onDone(); return false; }
    if (FLASH.active) return false;
    flashCleanup();
    FLASH.active = true; FLASH.phase = 'running'; FLASH.source = null; FLASH.skipped = false; FLASH.hookError = null;
    FLASH.pending = onDone; FLASH.startedAt = nowMs(); FLASH.finishedAt = 0;

    /* ① 3D 컷신 모듈 훅 — 등록돼 있으면 먼저 실행, done()/Promise 완료 후에만 팝업 */
    var hooks = (typeof window !== 'undefined' && window.ACT1_HOOKS) || null;
    var hook = hooks && hooks[cfg.hookName || 'playFatherFlashback'];
    if (typeof hook === 'function') {
      FLASH.source = 'hook';
      var settled = false;
      var finishHook = function () {
        if (settled) return; settled = true;
        if (FLASH.active) finishFlashback(false);
      };
      try {
        var ret = hook.call(hooks, finishHook, { classId: S.classId, gender: S.gender, heroName: S.heroName });
        if (ret && typeof ret.then === 'function') {
          ret.then(finishHook, function (err) {
            FLASH.hookError = String((err && err.message) || err);
            if (settled) return; settled = true;
            if (FLASH.active) { FLASH.phase = 'running'; startBuiltinFlash(); }   // 훅 실패 → 내장 연출 폴백
          });
        }
        return true;
      } catch (err) {
        FLASH.hookError = String((err && err.message) || err);
        /* 훅 예외 → 내장 연출로 폴백 */
      }
    }
    startBuiltinFlash();
    return true;
  }
  function bindFlashback() {
    if (FLASH.bound) return; FLASH.bound = true;
    var skip = el('a1FlashSkip');
    skip?.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); finishFlashback(true); });
  }
  A1.skipFlashback = function () { return finishFlashback(true); };
  A1.playFlashback = function (cb) { return playFlashback(cb); };

  /* ------------------------------------------------------ 상자·문 상호작용 */
  function receiveHeirloom() {
    S.heirloom = { stage: 1 };
    recalcStats();
    attachWeapon();
    sfx('pickup');
    questProgress(0, 1);
    toast(icoSvg(classIco()) + ' 아버지의 유품을 받아 들었다 — ' + CFG.HEIRLOOM[S.classId][0].name);
    INDOOR_STATE.chestDone = true;
    /* 다크엔진 실내 유품 상자 — setChestOpen(1) 로 뚜껑이 활짝 열리고 유품 빛기둥이 쏟아진다 */
    if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(1);
    if (WORLD.INDOOR.chestLight) WORLD.INDOOR.chestLight.intensity = 0.25;
    if (WORLD.INDOOR.chestLock) WORLD.INDOOR.chestLock.material = new T.MeshBasicMaterial({ color: '#5a4326' });
  }
  function interactChest() {
    if (S.quest[0].done) { toast('상자는 이미 비어 있다.'); return; }
    if (FLASH.active) return;
    /* 회상 시작과 동시에 참나무 상자 뚜껑이 살짝 열리기 시작한다(0.42 → 유품 수령 시 1.0) */
    if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(0.42);
    playFlashback(function () {
      showHeirloomPopup(receiveHeirloom);
      A1.updateHud();
    });
  }

  function interactDoor() {
    if (!WORLD.INDOOR.doorOpen) {
      WORLD.INDOOR.doorOpen = true;
      sfx('door');
      toast(icoSvg('door') + ' 나무 문을 열었다 — 고향 마을이 보인다');
      A1.doorOpening = true;
    }
  }

  function exitCabin() {
    WORLD.exitToOutdoor(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.scene);
    /* 문밖 스폰(SPAWNS.cabinDoor) — 좌표계가 실내(로컬)에서 야외(월드)로 바뀌므로 player.x/z 도 함께 옮긴다 */
    var sp = WORLD.getOutdoorSpawn ? WORLD.getOutdoorSpawn() : { x: -19.3, z: 16.0, yaw: Math.PI / 2 };
    player.x = sp.x; player.z = sp.z; player.yaw = sp.yaw;
    A1.mode = 'outdoor';
    A1.doorOpening = false;
    setZone('homestead', '고향 마을 길목', '남서쪽 언덕 — 아버지의 오두막 앞');
    toast('바깥 — 익숙한 흙냄새가 난다');
    A1.updateHud();
  }

  function reenterCabin() {
    WORLD.enterIndoor(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.INDOOR.scene);
    /* 실내 스폰(침대 옆)으로 좌표계도 되돌린다 */
    player.x = W.cabin.spawn.x; player.z = W.cabin.spawn.z; player.yaw = W.cabin.spawn.yaw;
    A1.mode = 'indoor';
    setZone('cabin', '외진 오두막', '아버지가 남긴 집 — 등불 하나가 켜져 있다');
    A1.updateHud();
  }

  var INDOOR_STATE = { chestDone: false, doorOpen: false };
  var CHIEF_STATE = { letterDone: false, visits: 0 };
  Object.defineProperty(A1, 'indoor', { get: function () { return { chestDone: INDOOR_STATE.chestDone, doorOpen: WORLD.INDOOR.doorOpen }; } });
  Object.defineProperty(A1, 'chief', { get: function () { return { letterDone: CHIEF_STATE.letterDone, visits: CHIEF_STATE.visits }; } });

  /* ── 촌장집 실내 진입/퇴장 + 「아버지의 편지」 수령 팝업 ── */
  function enterChiefHouse() {
    if (A1.mode !== 'outdoor') return;
    if (!WORLD.enterChiefHouse) return;
    WORLD.enterChiefHouse(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.INDOOR.scene);
    var an = WORLD.getChiefAnchors ? WORLD.getChiefAnchors() : { spawn: W.chiefHouse ? { x: 2.82, z: 1.52, yaw: -2.59 } : null };
    player.x = an.spawn.x; player.z = an.spawn.z; player.yaw = an.spawn.yaw;
    A1.mode = 'chief';
    CHIEF_STATE.visits++;
    setZone('chiefHouse', '촌장집', '촌장의 서재 — 벽난로와 아덴 지도가 놓인 방');
    toast(icoSvg('door') + ' 촌장집에 들어섰다');
    sfx('door');
    A1.updateHud();
  }
  function exitChiefHouse() {
    if (A1.mode !== 'chief') return;
    WORLD.exitChiefHouse(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.scene);
    var sp = (CFG.CHIEF_HOUSE && CFG.CHIEF_HOUSE.exit) || { x: 1.86, z: -10.19, yaw: -0.134 };
    player.x = sp.x; player.z = sp.z; player.yaw = sp.yaw;
    A1.mode = 'outdoor';
    setZone('village', '작은 고향 마을', '촌장집 앞 — 촌장의 서재에서 돌아왔다');
    toast(icoSvg('door') + ' 촌장집 밖으로 나섰다');
    sfx('door');
    A1.updateHud();
  }
  var LETTER_POP = { open: false };
  function openLetterPopup() {
    var L = (CFG.CHIEF_HOUSE && CFG.CHIEF_HOUSE.letter) || { name: '아버지의 편지', tier: '봉랍 봉인 — 아버지의 필적', desc: '' };
    var pop = el('a1LetterPop');
    if (!pop) { receiveLetter(); return; }
    if (el('letterName')) el('letterName').textContent = L.name;
    if (el('letterTier')) el('letterTier').textContent = L.tier;
    if (el('letterDesc')) el('letterDesc').textContent = L.desc;
    pop.classList.remove('a1-hidden');
    LETTER_POP.open = true;
    if (WORLD.setChiefLetterHighlight) WORLD.setChiefLetterHighlight(1, 9);
    A1.letterOpen = true;
  }
  function closeLetterPopup(accepted) {
    var pop = el('a1LetterPop');
    if (pop) pop.classList.add('a1-hidden');
    LETTER_POP.open = false; A1.letterOpen = false;
    if (accepted) receiveLetter();
  }
  function receiveLetter() {
    if (CHIEF_STATE.letterDone) return;
    CHIEF_STATE.letterDone = true;
    S.letter = true;
    questProgress(3, 1);   // 주 퀘스트 4 「촌장님의 편지」 완료
    if (WORLD.setChiefLetterHighlight) WORLD.setChiefLetterHighlight(1, 9);
    sfx('level');
    toast(icoSvg('lantern') + ' 「아버지의 편지」를 받았다 — 주 퀘스트 「고향의 아침」을 이어가자');
    A1.updateHud();
  }
  function chiefInteract() {
    var tgt = WORLD.chiefTarget ? WORLD.chiefTarget(player.x, player.z, CHIEF_STATE.letterDone) : null;
    if (tgt === 'chiefDoor') { exitChiefHouse(); return; }
    if (tgt === 'chief' || tgt === 'chiefAfter') {
      var C = CFG.CHIEF_HOUSE || {};
      if (!CHIEF_STATE.letterDone) {
        toast(icoSvg('scroll') + ' 촌장 — ' + (C.greeting || '…자네 왔는가. 네 아버지가 남긴 편지를 맡겨 두었지.'));
        openLetterPopup();
      } else {
        toast(icoSvg('scroll') + ' 촌장 — ' + (C.afterLine || '편지는 잘 보았나? 네 아버지는 끝까지 고향을 지킨 기사였네.'));
      }
    }
  }
  A1.enterChiefNow = function () { if (A1.mode === 'chief') exitChiefHouse(); else if (A1.mode === 'outdoor') enterChiefHouse(); return A1.mode; };
  A1.showLetterNow = function () { openLetterPopup(); return LETTER_POP.open; };
  A1.closeLetterNow = function (accept) { closeLetterPopup(accept !== false); return CHIEF_STATE.letterDone; };

  /* ------------------------------------------------------ 실외 상호작용 */
  function outdoorInteract() {
    if (W.chiefHouse && dist(player.x, player.z, W.chiefHouse.doorX, W.chiefHouse.doorZ) < W.chiefHouse.doorR) { enterChiefHouse(); return; }
    var G = CFG.GODDESS;
    if (G && dist(player.x, player.z, G.x, G.z) < G.r) { interactGoddess(); return; }
    if (dist(player.x, player.z, W.forge.x, W.forge.z) < W.forge.r) {
      subQuestProgress('forge', 1);
      if (A1.upgradeReady()) { doUpgrade(); return; }
      var c = CFG.UPGRADE_COSTS[2];
      toast(icoSvg('hammer') + ' 대장간 화덕 — 연마 재료: ' + icoSvg('iron') + '녹슨 철조각 ' + S.mats.rustIron + '/' + c.mats.rustIron + ' · ' + icoSvg('leather') + '거친 가죽 ' + S.mats.roughLeather + '/' + c.mats.roughLeather + ' · ' + icoSvg('coin') + S.gold + '/' + c.gold);
      return;
    }
    if (dist(player.x, player.z, W.well.x, W.well.z) < W.well.r) {
      S.hp = Math.min(S.maxHp, S.hp + 30);
      dmgNumber(player.x, 1.6, player.z, '+30', 'heal');
      toast(icoSvg('water') + ' 우물물 한 모금 — 몸이 조금 나아졌다');
      sfx('pickup');
      subQuestProgress('well', 1);
      A1.updateHud();
      return;
    }
    if (dist(player.x, player.z, WORLD.campfirePos.x, WORLD.campfirePos.z) < 2.2) {
      S.mp = S.maxMp;
      toast(icoSvg('flame') + ' 모닥불 — 마력이 차오른다');
      A1.updateHud();
      return;
    }
    if (dist(player.x, player.z, W.cabinExterior.doorX, W.cabinExterior.doorZ) < W.cabinExterior.doorR) {
      reenterCabin();
      return;
    }
  }

  /* ------------------------------------------------------ 여신 초코 (광장 모닥불 곁 사당) — 강림 시네마(@MUSE · 13.5초) · 축복
   * window.ACT1_HOOKS.playGoddessDescent 는 act1.html 의 공용 시네마 오버레이(#a1FlashVideo · Skip ›)로
   * assets/video/goddess-descent.mp4 를 재생한다.
   *  · 광장 중앙 여신 성소 바로 앞(반경 ~4m) 도달 시 자동 1회(maybeAutoGoddessDescent) — 영상 없이 지나치거나 Skip 했으면 사당 상호작용에서 다시 재생
   *  · 마지막엔 언제나 축복(HP/MP 완전 회복 + 황금 메시지 + 서브 퀘스트 완료). 영상이 실패해도 축복은 그대로.
   *  · A1.replayGoddessDescent() — 언제든 강림 영상 다시 보기 */
  var GODDESS_FX = {
    active: false, source: null, hookError: null, blessings: 0, lastBlessingAt: 0,
    autoPlayed: false, autoSeen: false, autoSkipped: false, descents: 0, lastDescentSrc: null
  };
  function playGoddessDescentCinema(source, onDone) {
    var hooks = window.ACT1_HOOKS || {};
    var hook = hooks.playGoddessDescent;
    if (typeof hook !== 'function' || GODDESS_FX.active) { if (typeof onDone === 'function') onDone(false); return false; }
    GODDESS_FX.active = true; GODDESS_FX.source = source; GODDESS_FX.hookError = null;
    GODDESS_FX.descents++; GODDESS_FX.lastDescentSrc = hooks.goddessDescentVideoSrc || null;
    var settled = false;
    var finish = function (info) {
      if (settled) return; settled = true;
      GODDESS_FX.active = false;
      if (source === 'auto') GODDESS_FX.autoSkipped = !!(info && info.skipped);
      if (typeof onDone === 'function') onDone(true, info);
    };
    var fallback = function (err) {
      if (settled) return; settled = true;
      GODDESS_FX.hookError = String((err && err.message) || err);
      GODDESS_FX.active = false;
      if (typeof onDone === 'function') onDone(false);
    };
    try {
      var ret = hook.call(hooks, function (info) { finish(info); }, { kind: source, classId: S.classId, gender: S.gender, heroName: S.heroName });
      if (ret && typeof ret.then === 'function') ret.then(finish, fallback);
      return true;
    } catch (err) { fallback(err); return false; }
  }
  /* 마을 광장(모닥불·사당 반경)에 처음 들어서면 강림 시네마가 저절로 한 번 재생된다 */
  function maybeAutoGoddessDescent() {
    if (GODDESS_FX.autoPlayed || GODDESS_FX.active || FLASH.active || S.dead || A1.bagOpen) return;
    if (A1.mode !== 'outdoor') return;
    var G = CFG.GODDESS; if (!G) return;
    var pop = el('a1ItemPop'); if (pop && !pop.classList.contains('a1-hidden')) return;
    var hooks = window.ACT1_HOOKS || {};
    if (typeof hooks.playGoddessDescent !== 'function') return;
    /* 2026-12-25 지시: 마을 문(입구)을 들어오자마자 재생하지 않고, 광장 중앙 여신 성소 바로 앞(반경 ~4m)까지 걸어가야 강림 시네마 재생 */
    var autoR = (G.autoR || 4.0);
    if (dist(player.x, player.z, G.x, G.z) > autoR) return;
    GODDESS_FX.autoPlayed = true; GODDESS_FX.autoSeen = true;
    var played = playGoddessDescentCinema('auto', function (ok) {
      if (ok) toast(icoSvg('lantern') + ' 여신 초코가 광장에 내려섰다 — 모닥불 곁 사당');
    });
    if (!played) GODDESS_FX.autoSkipped = true;
  }
  function applyGoddessBlessing() {
    S.hp = S.maxHp; S.mp = S.maxMp;
    GODDESS_FX.blessings++;
    GODDESS_FX.lastBlessingAt = nowMs();
    dmgNumber(player.x, 1.95, player.z, '축복', 'heal');
    var G = CFG.GODDESS || {};
    toast(icoSvg('lantern') + ' 여신 초코 — ' + (G.blessing || '그 등불은 아직 꺼지지 않았어. 내가 네 길을 비춰 줄게.'));
    sfx('level');
    subQuestProgress('goddess', 1);
    A1.updateHud();
  }
  function interactGoddess() {
    if (S.dead) return;
    var hooks = window.ACT1_HOOKS || {};
    var hook = hooks.playGoddessDescent;
    if (typeof hook === 'function' && !GODDESS_FX.active && (!GODDESS_FX.autoSeen || GODDESS_FX.autoSkipped)) {
      /* 강림 영상을 아직 보지 않았거나 자동 재생을 Skip 했으면 사당 기도에서 다시 보여 준다(다시보기) */
      GODDESS_FX.autoSeen = true; GODDESS_FX.autoSkipped = false;
      var played = playGoddessDescentCinema('shrine', function () { applyGoddessBlessing(); });
      if (played) return;
    }
    GODDESS_FX.source = 'direct';
    applyGoddessBlessing();
  }
  A1.interactGoddessNow = function () { interactGoddess(); return A1.goddessShrine(); };
  /* 여신 강림 시네마 다시 보기(원할 때 언제든) — 영상 종료/Skip 후 cb(ok) */
  A1.replayGoddessDescent = function (cb) {
    GODDESS_FX.autoSeen = true; GODDESS_FX.autoSkipped = false;
    var played = playGoddessDescentCinema('replay', function (ok) { if (typeof cb === 'function') cb(ok); });
    return played ? A1.goddessShrine() : null;
  };
  A1.goddessShrine = function () {
    var G = CFG.GODDESS || {};
    var info = WORLD.goddessInfo ? WORLD.goddessInfo() : {};
    return Object.assign({}, info, {
      active: GODDESS_FX.active, source: GODDESS_FX.source, hookError: GODDESS_FX.hookError,
      blessings: GODDESS_FX.blessings, lastBlessingAt: GODDESS_FX.lastBlessingAt,
      autoPlayed: GODDESS_FX.autoPlayed, autoSeen: GODDESS_FX.autoSeen, autoSkipped: GODDESS_FX.autoSkipped,
      descents: GODDESS_FX.descents, lastDescentSrc: GODDESS_FX.lastDescentSrc,
      subDone: S.subQuest[0] ? S.subQuest[0].done : false,
      inRange: !!(G.id && dist(player.x, player.z, G.x, G.z) < (G.r || 0))
    });
  };

  /* ------------------------------------------------------ 금줄 안내 목표 (추적 퀘스트 → 경유지·마커)
   *  추적 목표가 다른 단계(실내↔실외)에 있으면 금줄은 나무 문(출구)을 가리킨다. */
  function waypointFilter(chain, px, pz, tx, tz) {
    var out = [];
    if (!chain || !chain.length) return out;
    var dx = tx - px, dz = tz - pz, dl = Math.sqrt(dx * dx + dz * dz) || 1e-6;
    for (var i = 0; i < chain.length; i++) {
      var wx = chain[i][0], wz = chain[i][1];
      var vx = wx - px, vz = wz - pz;
      var dot = vx * dx + vz * dz;
      var vd = Math.sqrt(vx * vx + vz * vz);
      if (dot > 0.5 * dl && vd < dl - 0.8) out.push([wx, wz]);
    }
    return out;
  }
  function nearestHuntHome() {
    var best = null, bd = 1e9;
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.state === 'dead' || (m.type !== 'dog' && m.type !== 'slime')) continue;
      var d = dist(m.homeX, m.homeZ, player.x, player.z);
      if (d < bd) { bd = d; best = { x: m.homeX, z: m.homeZ }; }
    }
    return best;
  }
  function buildGuide() {
    var indoor = A1.mode === 'indoor';
    var chiefMode = A1.mode === 'chief';
    var interior = indoor || chiefMode;
    var tr = resolveTracked();
    var G = CFG.GODDESS || {};
    var GW = W.guideWays || {};
    var CH = CFG.CHIEF_HOUSE || {};
    var ca = WORLD.getChiefAnchors ? WORLD.getChiefAnchors() : { chief: { x: 0.62, z: -2.60 }, door: { x: 4.0, z: 1.515 } };
    var chiefDoorX = CH.door ? CH.door.x : 2.113, chiefDoorZ = CH.door ? CH.door.z : -12.068;
    var chiefStand = CH.exit ? { x: CH.exit.x, z: CH.exit.z } : { x: 1.86, z: -10.19 };
    var trail = null, markers = [];
    function addM(m) {
      for (var i = 0; i < markers.length; i++) if (Math.abs(markers[i].x - m.x) < 0.4 && Math.abs(markers[i].z - m.z) < 0.4) return;
      markers.push(m);
    }
    if (indoor) {
      if (!S.quest[0].done) addM({ tex: 'bang', x: W.cabin.chest.x, y: 1.72, z: W.cabin.chest.z });
      else addM({ tex: 'bang', x: W.cabin.door.x, y: 2.42, z: W.cabin.door.z });
    } else if (chiefMode) {
      if (!CHIEF_STATE.letterDone) addM({ tex: 'bang', x: ca.chief.x, y: 2.28, z: ca.chief.z });
      addM({ tex: 'ask', x: ca.door.x - 0.35, y: 2.35, z: ca.door.z });
    } else {
      if (G && S.subQuest[0] && !S.subQuest[0].done) addM({ tex: 'ask', x: G.x, y: 3.14, z: G.z });
      if (!S.quest[2].done) addM({ tex: 'bang', x: W.forge.x, y: 2.9, z: W.forge.z });
      if (!S.quest[3].done) addM({ tex: 'bang', x: chiefDoorX, y: 3.0, z: chiefDoorZ });
    }
    if (tr) {
      var kind = tr.kind, idx = tr.idx, quest = tr.quest;
      var exitIndoor = function () {
        trail = { pts: [[W.cabin.door.x, W.cabin.door.z]], stop: 0.6 };
        addM({ tex: 'bang', x: W.cabin.door.x, y: 2.42, z: W.cabin.door.z });
      };
      var exitChief = function () {
        trail = { pts: [[ca.door.x - 0.4, ca.door.z]], stop: 0.45 };
        addM({ tex: 'ask', x: ca.door.x - 0.35, y: 2.35, z: ca.door.z });
      };
      if (kind === 'main' && idx === 0) {
        if (indoor) { trail = { pts: [[W.cabin.chest.x, W.cabin.chest.z]], stop: 0.75 }; addM({ tex: 'bang', x: W.cabin.chest.x, y: 1.72, z: W.cabin.chest.z }); }
        else if (chiefMode) { exitChief(); }
        else { trail = { pts: [[W.cabinExterior.doorX, W.cabinExterior.doorZ]], stop: 1.5 }; addM({ tex: 'bang', x: W.cabinExterior.doorX, y: 2.9, z: W.cabinExterior.doorZ }); }
      } else if (kind === 'main' && idx === 3) {
        /* 촌장님의 편지 — 오두막이면 문으로, 마을이면 촌장집 문으로, 촌장집이면 촌장님 앞으로 */
        if (indoor) exitIndoor();
        else if (chiefMode) { trail = { pts: [[ca.chief.x, ca.chief.z]], stop: 1.2 }; addM({ tex: 'bang', x: ca.chief.x, y: 2.28, z: ca.chief.z }); }
        else {
          var ptsC = waypointFilter(GW.chief || [], player.x, player.z, chiefStand.x, chiefStand.z);
          ptsC.push([chiefStand.x, chiefStand.z]);
          trail = { pts: ptsC, stop: 0.7 };
          addM({ tex: 'bang', x: chiefDoorX, y: 3.0, z: chiefDoorZ });
        }
      } else if (kind === 'main' && idx === 1) {
        if (interior) { if (indoor) exitIndoor(); else exitChief(); }
        else {
          var home = nearestHuntHome() || W.eastField || { x: 19.5, z: 2.6 };
          var pts1 = waypointFilter(GW.east, player.x, player.z, home.x, home.z); pts1.push([home.x, home.z]);
          trail = { pts: pts1, stop: 1.2 };
          addM({ tex: 'bang', x: home.x, y: 2.0, z: home.z });
        }
      } else if ((kind === 'main' && idx === 2) || (kind === 'sub' && quest.id === 'forge')) {
        if (interior) { if (indoor) exitIndoor(); else exitChief(); }
        else {
          var ap = W.forgeApproach || { x: 5.72, z: -5.15 };
          var pts2 = waypointFilter(GW.forge, player.x, player.z, ap.x, ap.z); pts2.push([ap.x, ap.z]);
          trail = { pts: pts2, stop: 0.55 };
          addM({ tex: 'bang', x: W.forge.x, y: 2.9, z: W.forge.z });
        }
      } else if (kind === 'sub' && quest.id === 'goddess') {
        if (interior) { if (indoor) exitIndoor(); else exitChief(); }
        else {
          var pts3 = waypointFilter(GW.west, player.x, player.z, G.x, G.z); pts3.push([G.x, G.z]);
          trail = { pts: pts3, stop: 1.25 };
          addM({ tex: 'ask', x: G.x, y: 3.14, z: G.z });
        }
      } else if (kind === 'sub' && quest.id === 'well') {
        if (interior) { if (indoor) exitIndoor(); else exitChief(); }
        else {
          var pts4 = waypointFilter(GW.well, player.x, player.z, W.well.x, W.well.z); pts4.push([W.well.x, W.well.z]);
          trail = { pts: pts4, stop: 2.05 };
          addM({ tex: 'bang', x: W.well.x, y: 2.5, z: W.well.z });
        }
      }
    }
    return { mode: interior ? 'indoor' : 'outdoor', trail: trail, markers: markers.slice(0, 6), key: tr ? tr.key : null };
  }
  function updateQuestGuide(t) {
    if (!WORLD.updateQuestGuide) return;
    var g = buildGuide();
    WORLD.updateQuestGuide({ mode: g.mode, px: player.x, pz: player.z, t: (typeof t === 'number' ? t : rafT), trail: g.trail, markers: g.markers, key: g.key });
    A1.guideTarget = g;
  }
  A1.refreshGuide = function () { updateQuestGuide(rafT); return A1.guideTarget; };

  /* ------------------------------------------------------ 동적 상호작용 버튼 (v89)
   * 상호작용 버튼·프롬프트는 상자·문·화덕·우물·모닥불·오두막 문 근처일 때만 팝업. */
  var INTERACT_TEXT = {
    chest: '참나무 상자 열기',
    door: '나무 문 열기',
    exit: '문 밖으로 나가기',
    forge: '대장간 화덕 살펴보기',
    forge_up: '유품 연마 · 강화',
    well: '우물물 마시기',
    campfire: '모닥불에 몸 녹이기',
    goddess: '여신 초코에게 기도하기',
    cabin: '오두막으로 들어가기',
    chiefDoor: '촌장집에 들어가기',
    chief: '촌장님께 말 걸기',
    chiefAfter: '촌장님과 이야기 나누기',
    chiefDoorOut: '촌장집 밖으로 나가기'
  };
  var lastInteractKey = '@';
  function outdoorTarget() {
    if (W.chiefHouse && dist(player.x, player.z, W.chiefHouse.doorX, W.chiefHouse.doorZ) < W.chiefHouse.doorR) return 'chiefDoor';
    if (dist(player.x, player.z, W.forge.x, W.forge.z) < W.forge.r) return 'forge';
    if (dist(player.x, player.z, W.well.x, W.well.z) < W.well.r) return 'well';
    if (CFG.GODDESS && dist(player.x, player.z, CFG.GODDESS.x, CFG.GODDESS.z) < CFG.GODDESS.r) return 'goddess';
    if (WORLD.campfirePos && dist(player.x, player.z, WORLD.campfirePos.x, WORLD.campfirePos.z) < 2.2) return 'campfire';
    if (dist(player.x, player.z, W.cabinExterior.doorX, W.cabinExterior.doorZ) < W.cabinExterior.doorR) return 'cabin';
    return null;
  }
  function setInteract(target) {
    interactTarget = target;
    var key = target || '';
    if (target === 'door' && WORLD.INDOOR.doorOpen) key = 'exit';
    if (target === 'forge' && A1.upgradeReady()) key = 'forge_up';
    if (target === 'chiefDoorOut') key = 'chiefDoorOut';
    if (key === lastInteractKey) return;
    lastInteractKey = key;
    var btn = el('tAct'), pr = el('a1Prompt');
    if (!key) {
      btn.classList.add('a1-hidden'); pr.classList.add('a1-hidden');
      A1.interactVisible = false;
    } else {
      btn.classList.remove('a1-hidden');
      pr.innerHTML = icoSvg('hand') + '<b>상호작용</b> · ' + INTERACT_TEXT[key];
      pr.classList.remove('a1-hidden');
      A1.interactVisible = true;
    }
    checkLayout();
  }

  /* ------------------------------------------------------ 유품 강화(1탭 확정) */
  function doUpgrade() {
    if (S.upgraded || !A1.upgradeReady()) return;
    var c = CFG.UPGRADE_COSTS[2];
    S.mats.rustIron -= c.mats.rustIron;
    S.mats.roughLeather -= c.mats.roughLeather;
    S.gold -= c.gold;
    S.upgraded = true;
    S.heirloom = { stage: 2 };
    recalcStats();
    attachWeapon();
    sfx('forge');
    questProgress(2, 1);
    var h = CFG.HEIRLOOM[S.classId][1];
    toast(icoSvg('hammer') + ' ' + h.name + ' — 유품이 은빛으로 빛난다! (공격력 +' + CFG.TIER_ATK[1] + ')');
    A1.updateHud();
  }
  A1.tryUpgrade = function () { doUpgrade(); };

  /* ------------------------------------------------------ 무기 부착 (실제 3D 기사 리그가 있으면 절차 검은 숨긴다 — 장검은 rig 의 DEF-hand.R 소켓에 있음) */
  function attachWeapon() {
    if (player.weapon && player.weapon.parent) player.weapon.parent.remove(player.weapon);
    var glow = S.heirloom ? CFG.TIER_GLOW[S.heirloom.stage - 1] : null;
    player.weapon = WORLD.buildWeapon(S.classId, S.heirloom ? CFG.TIER_GLOW[S.heirloom.stage - 1] : null);
    player.weapon.position.set(0.3, 0.95, 0.05);
    player.weapon.visible = !(player.heroRig && player.heroRig.ready);
    player.group.add(player.weapon);
  }

  /* ── 실제 3D 주인공(Mixamo 17종 · viewer-apose ?v=12) 배선 ──
   * r147 레이어(플레이어·기존 더미와 같은 THREE)에 올린다 — viewer-apose 와 동일 리비전·동일 자산.
   * 로드 완료(onReady)되면 회색 절차 더미를 숨기고 rig.group 을 player.fig 로 교체, 절차 검도 숨긴다. */
  function initHeroRig() {
    if (!window.Act1HeroMixamo || typeof window.Act1HeroMixamo.create !== 'function') return;
    if (player.heroRig) return;
    var maxAniso = 4;
    try { if (WORLD.renderer && WORLD.renderer.capabilities && WORLD.renderer.capabilities.getMaxAnisotropy) maxAniso = WORLD.renderer.capabilities.getMaxAnisotropy(); } catch (e) {}
    var rig = window.Act1HeroMixamo.create({
      maxAnisotropy: maxAniso,
      onReady: function (r) { onHeroReady(r); }
    });
    player.heroRig = rig;
    rig.group.visible = false;   // 준비 전에는 빈 그룹
    player.group.add(rig.group);
  }
  function onHeroReady(rig) {
    try {
      if (player.fig && player.fig !== rig.group) player.fig.visible = false;   // 임시 회색 원기둥 더미 숨김
      rig.group.userData.gender = S.gender;
      rig.group.userData.hair = (S.gender === 'f') ? true : null;
      rig.group.visible = true;
      player.fig = rig.group;
      if (player.weapon) player.weapon.visible = false;   // 절차 도형 검 숨김 — 장검은 DEF-hand.R 소켓
      rig.setScene(A1.mode === 'outdoor' ? WORLD.scene : WORLD.INDOOR.scene);
      rig.setBase('Mx_Idle', 1);
      rig.update(0.016);
      A1.heroReadyAt = nowMs();
    } catch (e) { A1._heroError = String((e && e.message) || e); }
  }
  function updateHeroRig(dt, moving) {
    var rig = player.heroRig;
    if (!rig || !rig.ready) return;
    if (!S.dead) {
      if (moving) rig.setBase('Mx_Walk', 1.3);
      else rig.setBase('Mx_Idle', 1);
    }
    rig.update(dt);
  }
  function heroInfo() {
    var rig = player.heroRig;
    if (!rig) return { engine: 'fallback-procedural', ready: false };
    var st = rig.state ? rig.state() : { ready: !!rig.ready };
    st.engine = 'act1_hero_mixamo'; st.assetSource = 'viewer-apose?v=12'; st.layer = 'r147';
    st.dummyHidden = !!(player.fig === rig.group);
    st.error = st.error || rig.error || null;
    return st;
  }

  /* ------------------------------------------------------ 플레이어 피격 */
  function hurtPlayer(dmg, fromX, fromZ) {
    if (player.iframeT > 0 || S.dead) return;
    var c = CFG.CLASSES[S.classId];
    var real = Math.max(1, Math.round(dmg - c.base.def * 0.8));
    S.hp -= real;
    player.hitT = 0.18;
    dmgNumber(player.x, player.group.position.y + 1.7, player.z, '-' + real, 'player');
    sfx('hurt');
    /* 피격 플래시 */
    var h = el('a1HitFx');
    h.style.opacity = '0.9';
    setTimeout(function () { h.style.opacity = '0'; }, 110);
    /* 실제 3D 기사 — 피격 모션 */
    if (player.heroRig && player.heroRig.ready) player.heroRig.playOnce('Mx_Impact', 0.45);
    /* 넉백 */
    var d = dist(player.x, player.z, fromX, fromZ) || 0.001;
    var kb = 0.55;
    player.x += (player.x - fromX) / d * kb;
    player.z += (player.z - fromZ) / d * kb;
    if (S.hp <= 0) {
      S.hp = 0; S.dead = true; S.deadT = 1.6;
      if (player.heroRig && player.heroRig.ready) player.heroRig.playOnce('Mx_Death_Back', 1.9, { clamp: true });
      toast(icoSvg('skull') + ' 쓰러졌다… 마을 모닥불에서 정신을 차린다');
    }
    A1.updateHud();
  }

  /* ------------------------------------------------------ 데미지 적용(몬스터) */
  function hitMob(mob, dmg, opts) {
    opts = opts || {};
    if (mob.state === 'dead') return;
    var isCrit = Math.random() < S.crit;
    var real = Math.max(1, Math.round(dmg * (isCrit ? 1.5 : 1) - mob.cfg.def * 0.5));
    mob.hp -= real;
    mob.hitT = 0.16;
    mob.aggroT = 6;
    if (mob.state === 'idle') mob.state = 'chase';
    dmgNumber(mob.group.position.x, mob.group.position.y + mob.cfg.height, mob.group.position.z, real, isCrit ? 'crit' : '');
    hitstopT = Math.max(hitstopT, isCrit ? 0.085 : 0.055);
    sfx('hit');
    if (opts.knock) {
      var d = dist(mob.group.position.x, mob.group.position.z, player.x, player.z) || 0.001;
      mob.group.position.x += (mob.group.position.x - player.x) / d * opts.knock * 0.22;
      mob.group.position.z += (mob.group.position.z - player.z) / d * opts.knock * 0.22;
    }
    if (mob.hp <= 0) killMob(mob);
    else if (mob.bar) updateMobBar(mob);
  }

  function updateMobBar(mob) {
    mob.barFg.scale.x = Math.max(0.02, mob.hp / mob.maxHp);
    mob.barFg.position.x = -(1 - mob.barFg.scale.x) * 0.35;
  }

  function killMob(mob) {
    mob.state = 'dead';
    mob.deadT = 1.1;
    mob.deadBaseY = mob.groundY != null ? mob.groundY : WORLD.groundY(mob.group.position.x, mob.group.position.z);
    S.kills++;
    /* 드랍 */
    var g = Math.round(rnd(mob.cfg.gold[0], mob.cfg.gold[1]));
    spawnDrop(mob.group.position.x, mob.group.position.z, 'gold', g);
    mob.cfg.drops.forEach(function (d) {
      if (Math.random() < d.chance) {
        var q = Math.round(rnd(d.qty[0], d.qty[1]));
        for (var i = 0; i < q; i++) spawnDrop(mob.group.position.x + rnd(-0.4, 0.4), mob.group.position.z + rnd(-0.4, 0.4), 'mat', d.id);
      }
    });
    if (Math.random() < 0.12) spawnDrop(mob.group.position.x + rnd(-0.5, 0.5), mob.group.position.z + rnd(-0.5, 0.5), 'pot', 'hp');
    else if (Math.random() < 0.09) spawnDrop(mob.group.position.x + rnd(-0.5, 0.5), mob.group.position.z + rnd(-0.5, 0.5), 'pot', 'mp');
    /* 퀘스트 2 — 들개·슬라임만 카운트 */
    if (mob.type === 'dog' || mob.type === 'slime') questProgress(1, 1);
    gainExp(mob.cfg.exp);
    respawnQueue.push({ type: mob.type, x: mob.homeX, z: mob.homeZ, t: CFG.SPAWN_DELAY_MIN + rnd(0, CFG.SPAWN_DELAY_VAR) });
  }

  /* ------------------------------------------------------ 드랍 (자석 획득) */
  function spawnDrop(x, z, kind, val) {
    var mesh;
    if (kind === 'gold') {
      mesh = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 0.045, 10), new T.MeshBasicMaterial({ color: '#ffd76a' }));
      mesh.rotation.x = Math.PI / 2;
    } else if (kind === 'pot') {
      mesh = new T.Mesh(new T.CylinderGeometry(0.09, 0.12, 0.26, 8), new T.MeshLambertMaterial({ color: val === 'hp' ? '#c6483c' : '#4e7fbf', emissive: new T.Color(val === 'hp' ? '#c6483c' : '#4e7fbf'), emissiveIntensity: 0.5 }));
    } else {
      var m = CFG.MATERIALS[val];
      mesh = new T.Mesh(new T.BoxGeometry(0.18, 0.18, 0.1), new T.MeshLambertMaterial({ color: m.color, emissive: new T.Color(m.color), emissiveIntensity: 0.35 }));
    }
    mesh.position.set(x, WORLD.groundY(x, z) + 0.4, z);
    WORLD.scene.add(mesh);
    drops.push({ mesh: mesh, kind: kind, val: val, x: x, z: z, t: 0, mag: false });
  }

  function collectDrop(d) {
    var dy = d.mesh.position.y + 0.55;
    if (d.kind === 'gold') {
      S.gold += d.val;
      dmgNumber(d.mesh.position.x, dy, d.mesh.position.z, '+' + d.val + 'G', 'gold');
    } else if (d.kind === 'pot') {
      S.potions[d.val] = (S.potions[d.val] || 0) + 1;
      dmgNumber(d.mesh.position.x, dy, d.mesh.position.z, '+ ' + (d.val === 'hp' ? 'HP 물약' : 'MP 물약'), 'heal');
    } else {
      S.mats[d.val] = (S.mats[d.val] || 0) + 1;
      dmgNumber(d.mesh.position.x, dy, d.mesh.position.z, '+ ' + CFG.MATERIALS[d.val].name, 'gold');
    }
    sfx('gold');
    WORLD.scene.remove(d.mesh);
    A1.updateHud();
  }

  /* ------------------------------------------------------ 몬스터 생성 */
  function buildMobMesh(type) {
    var cfg = CFG.MONSTERS[type];
    var g = new T.Group();
    var bodyM = new T.MeshLambertMaterial({ color: cfg.color });
    var accM = new T.MeshLambertMaterial({ color: cfg.accent });
    var parts = {};
    if (type === 'dog') {
      var body = new T.Mesh(new T.BoxGeometry(0.42, 0.42, 0.95), bodyM);
      body.position.y = 0.62; g.add(body);
      var head = new T.Mesh(new T.BoxGeometry(0.34, 0.34, 0.4), bodyM);
      head.position.set(0, 0.78, 0.6); g.add(head);
      var snout = new T.Mesh(new T.BoxGeometry(0.16, 0.14, 0.2), accM);
      snout.position.set(0, 0.72, 0.85); g.add(snout);
      [-0.12, 0.12].forEach(function (x) {
        var ear = new T.Mesh(new T.ConeGeometry(0.07, 0.16, 5), bodyM);
        ear.position.set(x, 1.0, 0.55); g.add(ear);
      });
      for (var i = 0; i < 4; i++) {
        var leg = new T.Mesh(new T.CylinderGeometry(0.055, 0.05, 0.45, 5), bodyM);
        leg.position.set(i % 2 ? 0.14 : -0.14, 0.22, i < 2 ? 0.32 : -0.32);
        g.add(leg); parts['leg' + i] = leg;
      }
      var tail = new T.Mesh(new T.CylinderGeometry(0.04, 0.02, 0.4, 5), bodyM);
      tail.position.set(0, 0.78, -0.6); tail.rotation.x = -0.8; g.add(tail);
    } else if (type === 'slime') {
      var blob = new T.Mesh(new T.SphereGeometry(0.6, 12, 10), new T.MeshLambertMaterial({ color: cfg.color, transparent: true, opacity: 0.93 }));
      blob.scale.y = 0.72; blob.position.y = 0.45; g.add(blob);
      var core = new T.Mesh(new T.SphereGeometry(0.2, 8, 7), accM);
      core.position.y = 0.45; g.add(core);
      [-0.16, 0.16].forEach(function (x) {
        var eye = new T.Mesh(new T.SphereGeometry(0.07, 6, 6), new T.MeshBasicMaterial({ color: '#20242a' }));
        eye.position.set(x, 0.62, 0.48); g.add(eye);
      });
      parts.blob = blob;
    } else {
      var fig = WORLD.buildFigure({ cloth: '#3c3a36', cloak: '#5d1d17', skin: '#b98d68', trim: '#8a733e' });
      /* 도적 후드 */
      fig.children.forEach(function (ch) { });
      g.add(fig);
      var knife = new T.Mesh(new T.BoxGeometry(0.05, 0.5, 0.015), new T.MeshLambertMaterial({ color: '#9a9a92' }));
      knife.position.set(0.3, 0.9, 0.2); knife.rotation.x = 0.5;
      g.add(knife);
      parts.fig = fig; parts.knife = knife;
    }
    /* 체력바(피격 시 표시) */
    var barBg = new T.Mesh(new T.PlaneGeometry(0.7, 0.07), new T.MeshBasicMaterial({ color: '#1a0e0c', transparent: true, opacity: 0.8 }));
    var barFg = new T.Mesh(new T.PlaneGeometry(0.7, 0.07), new T.MeshBasicMaterial({ color: '#c6483c' }));
    barBg.position.y = cfg.height + 0.3; barFg.position.y = cfg.height + 0.3;
    barBg.visible = false; barFg.visible = false;
    barFg.geometry.translate(0, 0, 0);
    g.add(barBg); g.add(barFg);
    g.userData.parts = parts;
    return { group: g, barBg: barBg, barFg: barFg };
  }

  function spawnMob(type, x, z) {
    var cfg = CFG.MONSTERS[type];
    var mm = buildMobMesh(type);
    var gy = WORLD.groundY(x, z);
    mm.group.position.set(x, gy, z);
    WORLD.scene.add(mm.group);
    var mob = {
      type: type, cfg: cfg, group: mm.group, barBg: mm.barBg, barFg: mm.barFg,
      x: x, z: z, homeX: x, homeZ: z, hp: cfg.hp, maxHp: cfg.hp,
      state: 'idle', t: 0, cdT: rnd(0, 0.6), aggroT: 0, hitT: 0, deadT: 0,
      bobT: rnd(0, 6), wanderX: x, wanderZ: z, wanderT: 0,
      groundY: gy, bobY: 0, deadBaseY: gy
    };
    mobs.push(mob);
    return mob;
  }

  /* ------------------------------------------------------ 투사체 */
  function fireProjectile(kind, dmg, aoe, pierce) {
    var dir = new T.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw));
    var color = kind === 'fireorb' ? '#ff8a3c' : (kind === 'pierce' ? '#e8d8a0' : '#8fb4e8');
    var mesh;
    if (kind === 'arrow' || kind === 'pierce') {
      mesh = new T.Mesh(new T.BoxGeometry(0.045, 0.045, kind === 'pierce' ? 1.1 : 0.62), new T.MeshBasicMaterial({ color: color }));
      mesh.rotation.x = Math.PI / 2;
    } else {
      mesh = new T.Mesh(new T.SphereGeometry(kind === 'fireorb' ? 0.22 : 0.13, 8, 7), new T.MeshBasicMaterial({ color: color }));
    }
    var start = kind === 'arrow' || kind === 'pierce' ? 0.7 : 0.85; /* 근접점박이 빗나감 방지 — 몹 안쪽에서도 히트 */
    mesh.position.set(player.x + dir.x * start, WORLD.groundY(player.x, player.z) + 1.15, player.z + dir.z * start);
    mesh.rotation.y = player.yaw;
    WORLD.scene.add(mesh);
    projectiles.push({
      mesh: mesh, x: mesh.position.x, z: mesh.position.z,
      dx: dir.x, dz: dir.z, speed: CFG.CLASSES[S.classId].attack.speed,
      range: kind === 'pierce' ? CFG.CLASSES[S.classId].heavy.range : CFG.CLASSES[S.classId].attack.range + 1,
      traveled: 0, dmg: dmg, aoe: aoe || 0, pierce: pierce || 0, hitSet: {}
    });
  }

  function projectileHit(p) {
    /* 광역 폭발 */
    if (p.aoe > 0) {
      var ring = new T.Mesh(new T.RingGeometry(0.2, p.aoe, 20), new T.MeshBasicMaterial({ color: '#ff8a3c', transparent: true, opacity: 0.7, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, WORLD.groundY(p.x, p.z) + 0.12, p.z);
      WORLD.scene.add(ring);
      fx.push({ mesh: ring, t: 0, dur: 0.4, kind: 'ring' });
      mobs.forEach(function (m) {
        if (m.state !== 'dead' && dist(m.group.position.x, m.group.position.z, p.x, p.z) < p.aoe + m.cfg.radius) hitMob(m, p.dmg, { knock: 1.2 });
      });
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------ 근접 판정 */
  function meleeHit(range, arc, dmg, knock) {
    var hitAny = false;
    mobs.forEach(function (m) {
      if (m.state === 'dead') return;
      var d = dist(m.group.position.x, m.group.position.z, player.x, player.z) - m.cfg.radius;
      if (d > range) return;
      var ang = Math.atan2(m.group.position.x - player.x, m.group.position.z - player.z);
      if (Math.abs(normAngle(ang - player.yaw)) > arc / 2) return;
      hitMob(m, dmg, { knock: knock });
      hitAny = true;
    });
    return hitAny;
  }

  /* ------------------------------------------------------ 공격 입력 */
  function doAttack(heavy) {
    if (S.dead || A1.mode !== 'outdoor') return;
    var c = CFG.CLASSES[S.classId];
    var spec = heavy ? c.heavy : c.attack;
    if (!heavy && player.atkCd > 0) return;
    if (heavy && (player.heavyCd > 0 || player.heavyWindupT > 0)) return;
    if (spec.mpCost && S.mp < spec.mpCost) { toast('마력이 부족하다'); return; }
    S.mp -= spec.mpCost;
    if (heavy) {
      player.heavyCd = spec.cd;
      player.heavyWindupT = spec.windup || 0.22;
    } else {
      player.atkCd = spec.cd;
      player.swingT = 0.001;
      sfx('swing');
    }
    /* 실제 3D 기사 — Mixamo 17종 베기 연동(근접: Mx_Slash_Down / 원거리: Mx_Cast_Spell · 강공격: Mx_Slash_Power) */
    if (player.heroRig && player.heroRig.ready) {
      var ranged = (c.attack.type === 'ranged');
      if (heavy) player.heroRig.playOnce(S.classId === 'rogue' ? 'Mx_Slash_Combo' : 'Mx_Slash_Power', S.classId === 'rogue' ? 0.9 : 0.95);
      else player.heroRig.playOnce(ranged ? 'Mx_Cast_Spell' : 'Mx_Slash_Down', ranged ? 0.55 : 0.6);
    }
    A1.updateHud();
    /* 타격 판정은 windup 뒤 pendingHits로 */
    player.pendingHits.push({ t: heavy ? (spec.windup || 0.22) : 0.11, heavy: !!heavy });
  }

  /* 물약 1탭 복용 */
  function usePotion(kind) {
    if ((S.potions[kind] || 0) <= 0) { toast(kind === 'hp' ? 'HP 물약이 없다' : 'MP 물약이 없다'); return; }
    S.potions[kind]--;
    if (kind === 'hp') {
      var before = S.hp;
      S.hp = Math.min(S.maxHp, S.hp + 40);
      dmgNumber(player.x, player.group.position.y + 1.7, player.z, '+' + Math.round(S.hp - before), 'heal');
    } else {
      var bm = S.mp;
      S.mp = Math.min(S.maxMp, S.mp + 30);
      dmgNumber(player.x, player.group.position.y + 1.7, player.z, '+' + Math.round(S.mp - bm) + ' MP', 'heal');
    }
    sfx('pickup');
    A1.updateHud();
    if (A1.bagOpen) renderBag();
  }
  A1.usePotion = usePotion;

  A1.pressAttack = function (type) {
    if (type === 'heavy') doAttack(true);
    else doAttack(false);
  };
  A1.pressDodge = function () { doDodge(); };
  A1.interactNow = function () { doInteract(); };
  A1.setMoveVector = function (x, y) { moveVec.x = clamp(x, -1, 1); moveVec.y = clamp(y, -1, 1); };
  /* QA용: 가장 가까운 산 몬스터를 바라보게 정렬 */
  A1.aimNearest = function () {
    var best = null, bd = 1e9;
    mobs.forEach(function (m) {
      if (m.state === 'dead') return;
      var d = dist(m.group.position.x, m.group.position.z, player.x, player.z);
      if (d < bd) { bd = d; best = m; }
    });
    if (best) player.yaw = Math.atan2(best.group.position.x - player.x, best.group.position.z - player.z);
    return best ? Math.round(bd * 100) / 100 : null;
  };

  function doDodge() {
    if (S.dead || player.dodgeCd > 0) return;
    var c = CFG.CLASSES[S.classId];
    player.dodgeCd = c.dodge.cd;
    player.dodgeT = c.dodge.dur;
    player.iframeT = c.dodge.iframes;
    player.dodgeDx = player.moveDx || Math.sin(player.yaw);
    player.dodgeDz = player.moveDz || Math.cos(player.yaw);
    sfx('swing');
    if (player.heroRig && player.heroRig.ready) player.heroRig.playOnce('Roll', 0.55);   // 구르기 회피(Roll — 리그 GLB 내장 클립)
    /* 잔상 */
    for (var i = 0; i < 3; i++) {
      var ghost = new T.Mesh(new T.CylinderGeometry(0.22, 0.26, 1.2, 7), new T.MeshBasicMaterial({ color: c.color, transparent: true, opacity: 0.3 }));
      var gx2 = player.x - player.dodgeDx * i * 0.4, gz2 = player.z - player.dodgeDz * i * 0.4;
      ghost.position.set(gx2, WORLD.groundY(gx2, gz2) + 0.6, gz2);
      WORLD.scene.add(ghost);
      fx.push({ mesh: ghost, t: -i * 0.04, dur: 0.32, kind: 'fade' });
    }
  }

  /* ------------------------------------------------------ 상호작용 라우팅 */
  function doInteract() {
    if (S.dead || FLASH.active || A1.bagOpen || LETTER_POP.open) return;
    if (A1.mode === 'indoor') {
      var tgt = WORLD.indoorTarget(player.x, player.z, INDOOR_STATE.chestDone);
      if (tgt === 'chest') interactChest();
      else if (tgt === 'door') interactDoor();
      return;
    }
    if (A1.mode === 'chief') { chiefInteract(); return; }
    outdoorInteract();
  }

  /* ------------------------------------------------------ 입력 바인딩 */
  function bindInput(canvas) {
    window.addEventListener('keydown', function (e) {
      if (LETTER_POP.open) {
        if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'Space') { closeLetterPopup(true); e.preventDefault(); }
        return;
      }
      if (FLASH.active) {
        if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') { finishFlashback(true); e.preventDefault(); }
        return;
      }
      keys[e.code] = true;
      if (e.code === 'Space') { doAttack(false); e.preventDefault(); }
      if (e.code === 'KeyQ') { doAttack(true); e.preventDefault(); }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') doDodge();
      if (e.code === 'KeyE') doInteract();
      if (e.code === 'Digit1') usePotion('hp');
      if (e.code === 'Digit2') usePotion('mp');
      if (e.code.indexOf('Arrow') === 0) e.preventDefault();
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });

    /* 데스크톱 클릭 공격(조준) */
    canvas.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      pointerNdc = { x: (e.clientX / window.innerWidth) * 2 - 1, y: -(e.clientY / window.innerHeight) * 2 + 1 };
      doAttack(false);
    });
    window.addEventListener('wheel', function (e) {
      if (A1.mode !== 'outdoor') return;
      camDist = clamp(camDist + (e.deltaY > 0 ? 0.9 : -0.9), 7, 16);
    }, { passive: true });

    /* 모바일 조이스틱 */
    var stick = el('a1Stick'), knob = el('a1StickKnob');
    var stickId = null, sc = { x: 0, y: 0 };
    function stickStart(e) {
      var t = e.changedTouches ? e.changedTouches[0] : e;
      stickId = t.identifier != null ? t.identifier : 'm';
      var r = stick.getBoundingClientRect();
      sc = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      e.preventDefault();
    }
    function stickMove(e) {
      var list = e.changedTouches || [e];
      for (var i = 0; i < list.length; i++) {
        var t = list[i];
        if ((t.identifier != null ? t.identifier : 'm') !== stickId) continue;
        var dx = t.clientX - sc.x, dy = t.clientY - sc.y;
        var d = Math.sqrt(dx * dx + dy * dy), max = HUD.joyTravel || 44;
        if (d > max) { dx = dx / d * max; dy = dy / d * max; }
        knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        A1.setMoveVector(dx / max, dy / max);
      }
      e.preventDefault();
    }
    function stickEnd(e) {
      var list = e.changedTouches || [e];
      for (var i = 0; i < list.length; i++) {
        var t = list[i];
        if ((t.identifier != null ? t.identifier : 'm') === stickId) {
          stickId = null;
          knob.style.transform = '';
          A1.setMoveVector(0, 0);
        }
      }
    }
    stick.addEventListener('touchstart', stickStart, { passive: false });
    window.addEventListener('touchmove', stickMove, { passive: false });
    window.addEventListener('touchend', stickEnd);
    window.addEventListener('touchcancel', stickEnd);
    /* 데스크톱: 마우스로도 조이스틱 드래그 */
    stick.addEventListener('mousedown', function (e) { e.preventDefault(); stickStart(e); });
    window.addEventListener('mousemove', function (e) { if (stickId === 'm') stickMove(e); });
    window.addEventListener('mouseup', function (e) { if (stickId === 'm') stickEnd(e); });

    function bindBtn(id, fn) {
      var b = el(id);
      b.addEventListener('touchstart', function (e) { e.preventDefault(); fn(); }, { passive: false });
      b.addEventListener('mousedown', function (e) { e.preventDefault(); fn(); });
    }
    bindBtn('tAtk', function () { doAttack(false); });
    bindBtn('tHeavy', function () { doAttack(true); });
    bindBtn('tDodge', function () { doDodge(); });
    bindBtn('tAct', function () { doInteract(); });
    el('pBtnHp').addEventListener('click', function () { usePotion('hp'); });
    el('pBtnMp').addEventListener('click', function () { usePotion('mp'); });

    el('a1Upgrade').addEventListener('click', doUpgrade);
    el('a1BagBtn').addEventListener('click', function () { A1.openBag(); });
    var qt = el('a1QuestToggle');
    if (qt) qt.addEventListener('click', function (e) { e.preventDefault(); toggleQuests(); });
    var qtabMain = el('a1TabMain'), qtabSub = el('a1TabSub');
    if (qtabMain) qtabMain.addEventListener('click', function (e) { e.stopPropagation(); setQuestTab('main'); });
    if (qtabSub) qtabSub.addEventListener('click', function (e) { e.stopPropagation(); setQuestTab('sub'); });
    var qlist = el('a1QList');
    if (qlist) qlist.addEventListener('click', function (e) {
      var row = (e.target && e.target.closest) ? e.target.closest('.a1-q') : null;
      if (!row) return;
      if (trackQuest(row.getAttribute('data-q'))) toggleQuests(false);
    });
    window.addEventListener('resize', function () { layoutHud(); drawMinimap(); checkLayout(); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { layoutHud(); drawMinimap(); checkLayout(); }, 120); });
  }

  /* ------------------------------------------------------ 이동/카메라 */
  function readMoveInput() {
    var x = moveVec.x, y = moveVec.y;
    if (keys['KeyW'] || keys['ArrowUp']) y -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) y += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) x -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) x += 1;
    var l = Math.sqrt(x * x + y * y);
    if (l > 1) { x /= l; y /= l; }
    return { x: x, y: y, len: Math.min(1, l) };
  }

  function updatePlayer(dt) {
    var c = CFG.CLASSES[S.classId];
    /* 쿨타임 */
    player.atkCd = Math.max(0, player.atkCd - dt);
    player.heavyCd = Math.max(0, player.heavyCd - dt);
    player.dodgeCd = Math.max(0, player.dodgeCd - dt);
    player.iframeT = Math.max(0, player.iframeT - dt);
    player.hitT = Math.max(0, player.hitT - dt);
    /* 마력 재생 */
    player.regenT += dt;
    if (player.regenT > 1) { player.regenT = 0; S.mp = Math.min(S.maxMp, S.mp + c.mpRegen); A1.updateHud(); }

    if (S.dead) {
      S.deadT -= dt;
      player.group.rotation.z = Math.min(1.55, player.group.rotation.z + dt * 3);
      if (S.deadT <= 0) {
        S.dead = false; S.hp = S.maxHp; S.mp = S.maxMp;
        player.group.rotation.z = 0;
        if (player.heroRig && player.heroRig.ready) player.heroRig.releaseOneShot();
        var ry = A1.mode === 'outdoor' ? WORLD.groundY(2, 2.5) : 0;
        player.group.position.set(2, ry, 2.5);
        player.x = 2; player.z = 2.5;
        setZone('village', '작은 고향 마을', '모닥불이 덥혀 주는 광장');
        A1.updateHud();
      }
      return;
    }

    var inp = readMoveInput();
    var moving = inp.len > 0.08;
    var p0x = player.x, p0z = player.z;

    if (player.dodgeT > 0) {
      player.dodgeT -= dt;
      var dd = c.dodge.dist / c.dodge.dur * dt;
      player.x += player.dodgeDx * dd;
      player.z += player.dodgeDz * dd;
    } else if (moving) {
      /* 카메라 기준 이동(야외) / 고정 축(실내) */
      var mx, mz;
      if (A1.mode === 'outdoor') {
        mx = inp.x * Math.cos(camYaw) + inp.y * Math.sin(camYaw);
        mz = -inp.x * Math.sin(camYaw) + inp.y * Math.cos(camYaw);
      } else {
        mx = inp.x; mz = inp.y;
      }
      var sp = S.speed * inp.len * dt;
      player.x += mx * sp;
      player.z += mz * sp;
      player.moveDx = mx / (inp.len || 1); player.moveDz = mz / (inp.len || 1);
      player.yaw = Math.atan2(mx, mz);
      player.walkT += dt * 9;
    } else {
      player.walkT += dt * 1.4;
    }

    /* 충돌/경계 */
    if (A1.mode === 'indoor') {
      var r = WORLD.indoorCollide(player.x, player.z);
      player.x = r.x; player.z = r.z;
      /* 문 통과 → 실외 */
      if (WORLD.INDOOR.doorOpen && player.x > W.cabin.maxX + 0.35 && Math.abs(player.z - W.cabin.door.z) < 1.1) {
        exitCabin();
        return;
      }
    } else if (A1.mode === 'chief') {
      var rc = WORLD.chiefCollide(player.x, player.z);
      player.x = rc.x; player.z = rc.z;
    } else {
      var col = WORLD.outdoorCollide(player.x, player.z, p0x, p0z);
      if (col) {
        player.x = col.x; player.z = col.z;
        var cdx = player.x - p0x, cdz = player.z - p0z;
        if (cdx * cdx + cdz * cdz > 1e-6 && moving) player.yaw = Math.atan2(cdx, cdz); /* 보정 이동 방향으로 yaw 정렬(physics v46 규약) */
      }
      player.x = clamp(player.x, W.bounds.minX, W.bounds.maxX);
      player.z = clamp(player.z, W.bounds.minZ, W.bounds.maxZ);
      /* 오두막 문으로 재입장 */
      if (dist(player.x, player.z, W.cabinExterior.doorX, W.cabinExterior.doorZ) < 0.9) {
        /* 통과 방지 — 상호작용 유도 */
      }
    }

    /* 지면 높이 — getTerrainHeight 단일 기준 */
    var gy = A1.mode === 'outdoor' ? WORLD.groundY(player.x, player.z) : 0;
    player.group.position.set(player.x, gy, player.z);
    player.group.rotation.y = player.yaw;

    /* 걷기 애니메이션 */
    var bob = moving ? Math.sin(player.walkT) * 0.05 : Math.sin(player.walkT * 0.6) * 0.015;
    player.bobY = Math.abs(bob);
    player.groundY = gy;
    player.group.position.y = gy + player.bobY;
    var fig = player.fig;
    if (fig && !(player.heroRig && fig === player.heroRig.group)) {
      if (fig.userData.legL) { fig.userData.legL.rotation.x = moving ? Math.sin(player.walkT) * 0.55 : 0; }
      if (fig.userData.armL) fig.userData.armL.rotation.x = moving ? Math.sin(player.walkT + Math.PI) * 0.4 : 0;
      if (fig.userData.armR) fig.userData.armR.rotation.x = moving ? Math.sin(player.walkT) * 0.4 : 0;
    }
    /* 실제 3D 기사 리그 — Mixamo 17종 대기/걷기 + 원샷(베기·회피·피격·사망) */
    updateHeroRig(dt, moving);

    /* 공격 애니메이션(무기 스윙) */
    if (player.swingT > 0) {
      player.swingT += dt;
      var k = player.swingT / 0.28;
      if (k >= 1) { player.swingT = 0; if (player.weapon) player.weapon.rotation.x = 0; }
      else if (player.weapon) {
        var ease = k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6;
        player.weapon.rotation.x = -2.1 * ease;
        player.weapon.rotation.z = 0.5 * ease;
      }
    }
    if (player.heavyWindupT > 0) {
      player.heavyWindupT -= dt;
      if (player.weapon) player.weapon.rotation.x = -2.6;
      if (player.heavyWindupT <= 0) {
        var hc = c.heavy;
        sfx('swing');
        if (hc.type === 'melee') meleeHit(hc.range, hc.arc, S.atk * hc.mult, hc.knock || 2);
        else fireProjectile(hc.projectile, S.atk * hc.mult, hc.aoe, hc.pierce);
        if (player.weapon) player.weapon.rotation.x = 0.4;
      }
    }

    /* 펜딩 히트(기본 공격 지연 판정) */
    for (var i = player.pendingHits.length - 1; i >= 0; i--) {
      player.pendingHits[i].t -= dt;
      if (player.pendingHits[i].t <= 0) {
        var ph = player.pendingHits.splice(i, 1)[0];
        var at = ph.heavy ? c.heavy : c.attack;
        if (at.type === 'melee') {
          var hit = meleeHit(at.range, at.arc, S.atk * at.mult, 0.8);
          if (hit && at.mpGain) S.mp = Math.min(S.maxMp, S.mp + at.mpGain);
        } else {
          fireProjectile(at.projectile, S.atk * at.mult, 0, 0);
        }
        A1.updateHud();
      }
    }

    /* 동적 상호작용 — 실내는 상자·문, 촌장집은 촌장님·출구, 실외는 화덕·우물·모닥불·오두막/촌장집 문 근처에서만 버튼 팝업 */
    if (A1.mode === 'indoor') {
      setInteract(WORLD.indoorTarget(player.x, player.z, INDOOR_STATE.chestDone));
    } else if (A1.mode === 'chief') {
      setInteract(WORLD.chiefTarget(player.x, player.z, CHIEF_STATE.letterDone));
    } else {
      setInteract(outdoorTarget());
      /* 지역 감지 */
      if (dist(player.x, player.z, W.plaza.x, W.plaza.z) < 13) setZone('village', '작은 고향 마을', '여관 · 대장간 · 우물 · 모닥불 — 언젠가 성채가 될 내 터전');
      else if (player.x > 14) setZone('east', '동쪽 초원 사냥터', '들개 · 잿빛 슬라임 · 들판 도적');
      else if (player.z < -14) setZone('north', '북쪽 숲길 사냥터', '숲 사이 흙길 — 발소리에 귀를 기울여라');
      else if (player.z < -9.5 && Math.abs(player.x - 2) < 6) setZone('chief', '촌장집 앞', '작은 고향 마을 북쪽 — 촌장의 서재');
      else setZone('homestead', '고향 마을 길목', '남서쪽 언덕 — 아버지의 오두막');
      /* 마을 광장 첫 진입 → 여신 초코 강림 시네마 자동 1회 */
      maybeAutoGoddessDescent();
    }
  }

  /* ------------------------------------------------------ 몬스터 AI */
  function updateMobs(dt) {
    for (var i = mobs.length - 1; i >= 0; i--) {
      var m = mobs[i];
      var gp = m.group.position;
      m.hitT = Math.max(0, m.hitT - dt);
      m.cdT = Math.max(0, m.cdT - dt);
      m.aggroT = Math.max(0, m.aggroT - dt);

      if (m.state === 'dead') {
        m.deadT -= dt;
        gp.y = (m.deadBaseY != null ? m.deadBaseY : WORLD.groundY(gp.x, gp.z)) - (1 - m.deadT / 1.1) * 1.4;
        m.group.traverse(function (o) { if (o.material && o.material.opacity !== undefined) { o.material.transparent = true; o.material.opacity = Math.max(0, m.deadT / 1.1); } });
        if (m.deadT <= 0) {
          WORLD.scene.remove(m.group);
          mobs.splice(i, 1);
        }
        continue;
      }

      var pd = A1.mode === 'outdoor' && !S.dead ? dist(gp.x, gp.z, player.x, player.z) : 9999;
      var cfg = m.cfg;

      /* 상태 머신: idle → chase → windup → attack → chase */
      if (m.state === 'idle') {
        m.wanderT -= dt;
        if (m.wanderT <= 0) {
          m.wanderT = rnd(2, 4.5);
          m.wanderX = m.homeX + rnd(-2, 2);
          m.wanderZ = m.homeZ + rnd(-2, 2);
        }
        var wx = m.wanderX - gp.x, wz = m.wanderZ - gp.z;
        var wl = Math.sqrt(wx * wx + wz * wz);
        if (wl > 0.3) {
          gp.x += wx / wl * cfg.speed * 0.3 * dt;
          gp.z += wz / wl * cfg.speed * 0.3 * dt;
          m.group.rotation.y = Math.atan2(wx, wz);
        }
        if (pd < cfg.aggro) { m.state = 'chase'; if (m.barBg) { m.barBg.visible = true; m.barFg.visible = true; } }
      } else if (m.state === 'chase') {
        if (pd > cfg.aggro * 2.4 && m.aggroT <= 0) { m.state = 'idle'; m.barBg.visible = false; m.barFg.visible = false; var hy = WORLD.groundY(m.homeX, m.homeZ); gp.set(m.homeX, hy, m.homeZ); m.groundY = hy; m.bobY = 0; m.hp = m.maxHp; updateMobBar(m); }
        else {
          var dx = player.x - gp.x, dz = player.z - gp.z;
          var dl = Math.sqrt(dx * dx + dz * dz) || 0.001;
          if (dl > cfg.attackRange * 0.85) {
            gp.x += dx / dl * cfg.speed * dt;
            gp.z += dz / dl * cfg.speed * dt;
          }
          m.group.rotation.y = Math.atan2(dx, dz);
          if (dl < cfg.attackRange && m.cdT <= 0) { m.state = 'windup'; m.t = 0; }
        }
      } else if (m.state === 'windup') {
        m.t += dt;
        /* 공격 전조 — 몸을 웅크리고 붉게 플래시 */
        m.group.scale.setScalar(1 + Math.sin(m.t / cfg.windup * Math.PI) * 0.09);
        m.group.traverse(function (o) { if (o.material && o.material.emissive) o.material.emissive.setHex(0x551100); });
        if (m.t >= cfg.windup) {
          m.state = 'attack'; m.t = 0;
          m.group.scale.setScalar(1);
          m.group.traverse(function (o) { if (o.material && o.material.emissive) o.material.emissive.setHex(0x000000); });
          /* 실제 타격 */
          if (dist(gp.x, gp.z, player.x, player.z) < cfg.attackRange * 1.35) {
            hurtPlayer(cfg.atk, gp.x, gp.z);
          }
        }
      } else if (m.state === 'attack') {
        m.t += dt;
        /* 파고들기 */
        var adx = player.x - gp.x, adz = player.z - gp.z;
        var adl = Math.sqrt(adx * adx + adz * adz) || 0.001;
        if (m.t < cfg.lunge && adl > 0.4) {
          gp.x += adx / adl * cfg.speed * 1.6 * dt;
          gp.z += adz / adl * cfg.speed * 1.6 * dt;
        }
        if (m.t >= cfg.recover) { m.state = 'chase'; m.cdT = cfg.cd; }
      }

      /* 걷기 바운스 + 지형 접지 — 몬스터 발밑은 항상 getTerrainHeight (공중부양·함몰 0) */
      m.bobT += dt * 7;
      var mBob = 0;
      if (m.type === 'slime') {
        var blob = m.group.userData.parts.blob;
        if (blob) blob.scale.y = 0.72 + Math.sin(m.bobT) * 0.08;
        mBob = Math.abs(Math.sin(m.bobT)) * 0.08;
      } else if (m.type === 'dog') {
        mBob = Math.abs(Math.sin(m.bobT)) * 0.05;
      }

      /* 충돌 밀어내기(몬스터끼리) */
      for (var j = i - 1; j >= 0; j--) {
        var o = mobs[j];
        if (o.state === 'dead') continue;
        var ddx = gp.x - o.group.position.x, ddz = gp.z - o.group.position.z;
        var ddl = Math.sqrt(ddx * ddx + ddz * ddz);
        var minD = (m.cfg.radius + o.cfg.radius) * 0.9;
        if (ddl < minD && ddl > 0.001) {
          var push = (minD - ddl) / 2;
          gp.x += ddx / ddl * push; gp.z += ddz / ddl * push;
          o.group.position.x -= ddx / ddl * push; o.group.position.z -= ddz / ddl * push;
        }
      }

      /* 접지 — 밀어내기 뒤 최종 XZ 에서 높이를 샘플한다 */
      var mBase = WORLD.groundY(gp.x, gp.z);
      gp.y = mBase + mBob;
      m.groundY = mBase; m.bobY = mBob;

      /* 체력바 빌보드 */
      if (m.barBg.visible) {
        m.barBg.lookAt(WORLD.camera.position.x, WORLD.camera.position.y, WORLD.camera.position.z);
        m.barFg.lookAt(WORLD.camera.position.x, WORLD.camera.position.y, WORLD.camera.position.z);
      }
    }

    /* 리스폰 큐 */
    for (var r = respawnQueue.length - 1; r >= 0; r--) {
      respawnQueue[r].t -= dt;
      if (respawnQueue[r].t <= 0) {
        var rq = respawnQueue.splice(r, 1)[0];
        spawnMob(rq.type, rq.x, rq.z);
      }
    }
  }

  /* ------------------------------------------------------ 투사체/드랍/FX 갱신 */
  function updateProjectiles(dt) {
    for (var i = projectiles.length - 1; i >= 0; i--) {
      var p = projectiles[i];
      var step = p.speed * dt;
      /* 저프레임(dt 0.05 클램프)에서도 빠른 탄(24m/s × 0.05 = 1.2m/프레임)이 몹을 관통하지 않도록
       * 0.4m 이하 서브스텝으로 나춠 이동·충돌 판정(실기기 저FPS 에서도 명중률 불변) */
      var sub = Math.max(1, Math.ceil(step / 0.4));
      var sStep = step / sub;
      var dead = false;
      for (var s = 0; s < sub && !dead; s++) {
        p.mesh.position.x += p.dx * sStep;
        p.mesh.position.z += p.dz * sStep;
        p.traveled += sStep;
        for (var j = 0; j < mobs.length; j++) {
          var m = mobs[j];
          if (m.state === 'dead' || p.hitSet[j]) continue;
          if (dist(m.group.position.x, m.group.position.z, p.mesh.position.x, p.mesh.position.z) < m.cfg.radius + 0.3) {
            p.hitSet[j] = 1;
            hitMob(m, p.dmg, { knock: 0.6 });
            if (p.aoe > 0) { dead = projectileHit(p); break; }
            if (p.pierce > 0) { p.pierce--; continue; }
            dead = true; break;
          }
        }
        if (!dead && p.traveled >= p.range) { dead = projectileHit(p) || true; }
      }
      if (!dead) p.mesh.position.y = WORLD.groundY(p.mesh.position.x, p.mesh.position.z) + 1.15;
      if (dead) {
        WORLD.scene.remove(p.mesh);
        projectiles.splice(i, 1);
      }
    }
  }

  function updateDrops(dt) {
    for (var i = drops.length - 1; i >= 0; i--) {
      var d = drops[i];
      d.t += dt;
      d.mesh.rotation.y += dt * 3;
      d.mesh.position.y = WORLD.groundY(d.x, d.z) + 0.35 + Math.sin(d.t * 3) * 0.08;
      var pd = dist(d.x, d.z, player.x, player.z);
      if (pd < 3.4 && A1.mode === 'outdoor') {
        /* 자석 */
        var dx = player.x - d.x, dz = player.z - d.z;
        var dl = Math.sqrt(dx * dx + dz * dz) || 0.001;
        d.x += dx / dl * 7 * dt; d.z += dz / dl * 7 * dt;
        d.mesh.position.x = d.x; d.mesh.position.z = d.z;
      }
      if (pd < 1.0) { collectDrop(d); drops.splice(i, 1); }
    }
  }

  function updateFx(dt) {
    for (var i = fx.length - 1; i >= 0; i--) {
      var f = fx[i];
      f.t += dt;
      if (f.t < 0) continue;
      var k = f.t / f.dur;
      if (f.kind === 'ring') {
        f.mesh.scale.setScalar(1 + k * 2.4);
        f.mesh.material.opacity = 0.9 * (1 - k);
      } else if (f.kind === 'fade') {
        f.mesh.material.opacity = 0.3 * (1 - k);
      }
      if (k >= 1) {
        WORLD.scene.remove(f.mesh);
        fx.splice(i, 1);
      }
    }
  }

  /* ------------------------------------------------------ 실내 상자 회전 애니 */
  function updateIndoorFx(dt, t) {
    if (WORLD.INDOOR.chestLock && !INDOOR_STATE.chestDone) {
      WORLD.INDOOR.chestLock.scale.setScalar(1 + Math.sin(t * 3) * 0.15);
      if (WORLD.INDOOR.chestLight) WORLD.INDOOR.chestLight.intensity = 0.7 + Math.sin(t * 2.2) * 0.25;
    }
    if (WORLD.INDOOR.doorPiv) {
      var target = WORLD.INDOOR.doorOpen ? -1.92 : 0;
      WORLD.INDOOR.doorPiv.rotation.y += (target - WORLD.INDOOR.doorPiv.rotation.y) * Math.min(1, dt * 6);
    }
  }

  /* ------------------------------------------------------ 야외 카메라 */
  function updateOutdoorCamera(dt) {
    /* 화면 가장자리 드래그 회전 */
    var edgeL = 36, edgeR = window.innerWidth - 36;
    if (keys['KeyZ'] || keys['Comma']) camYaw -= 1.4 * dt;
    if (keys['KeyX'] || keys['Period']) camYaw += 1.4 * dt;
    var cam = WORLD.cam;
    var tx = player.x + Math.sin(camYaw) * camDist;
    var tz = player.z + Math.cos(camYaw) * camDist;
    var ty = WORLD.groundY(tx, tz) + 8.6;
    /* 헤드리스 QA(소프트 렌더)는 카메라 추종 지연을 없애 두 레이어(뒤 다크엔진 마을 · 위 r147 아바타)의 포즈가 항상 일치하게 한다 */
    var camK = navigator.webdriver ? 1 : (1 - Math.pow(0.0012, dt));
    camCur.lerp(new T.Vector3(tx, ty, tz), camK);
    cam.position.copy(camCur);
    cam.lookAt(player.x, WORLD.groundY(player.x, player.z) + 1.1, player.z);
  }

  /* ------------------------------------------------------ v89 컴팩트 HUD 레이아웃 (결정론적 배치)
   * 좌상단 직업 문장+HP/MP/EXP · 우상단 원형 미니맵 1개+가방+1줄 퀘스트 토글 ·
   * 하단 좌 골드 조이스틱 · 하단 우 방사형 썸 팬(공격·회피·강공격·물약2·동적 상호작용).
   * Z·X·C·V 벨트 없음 · 미니맵 중복 없음. */
  var HUD = { joy: 105, slot: 46, atk: 74, fanR1: 79, fanR2: 137, mm: 78, fan: [], joyTravel: 44 };
  A1.hudLayout = HUD;

  function readSafeInsets() {
    var p = el('a1SafeProbe');
    if (!p) return { top: 0, right: 0, bottom: 0, left: 0 };
    var cs = getComputedStyle(p);
    return {
      top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0
    };
  }

  function placeBtn(node, cx, cy, size) {
    if (!node) return;
    node.style.width = size + 'px';
    node.style.height = size + 'px';
    node.style.left = Math.round((cx - size / 2) * 10) / 10 + 'px';
    node.style.top = Math.round((cy - size / 2) * 10) / 10 + 'px';
  }

  function layoutHud() {
    var vw = window.innerWidth, vh = window.innerHeight;
    var safe = readSafeInsets();
    var short = Math.min(vw, vh);
    var desk = short >= 560;
    document.body.classList.toggle('a1-desk', desk);
    var joy = Math.round(clamp(short * 0.27, 92, 136));
    var slot = Math.round(clamp(short * 0.118, 44, 56));
    var atk = Math.round(clamp(short * 0.19, 64, 90));
    var mm = desk ? 96 : 76;
    var gap1 = Math.round(slot * 0.42);
    var gap2 = Math.round(slot * 0.26);
    var r1 = (atk + slot) / 2 + gap1;
    var r2 = r1 + slot + gap2;
    var mR = desk ? 14 : 10, mB = desk ? 14 : 12;
    var atkCx = vw - safe.right - mR - atk / 2;
    var atkCy = vh - safe.bottom - mB - atk / 2;
    function at(deg, r) { var a = deg * Math.PI / 180; return { x: atkCx + Math.cos(a) * r, y: atkCy + Math.sin(a) * r }; }

    /* 하단 좌 — 조이스틱 */
    var st = el('a1Stick');
    if (st) {
      st.style.width = joy + 'px'; st.style.height = joy + 'px';
      st.style.left = Math.round(safe.left + (desk ? 14 : 10)) + 'px';
      st.style.top = Math.round(vh - safe.bottom - (desk ? 16 : 14) - joy) + 'px';
    }
    var knob = el('a1StickKnob');
    var kd = Math.round(joy * 0.42);
    if (knob) {
      knob.style.width = kd + 'px'; knob.style.height = kd + 'px';
      knob.style.marginLeft = (-kd / 2) + 'px'; knob.style.marginTop = (-kd / 2) + 'px';
    }
    HUD.joyTravel = Math.round(joy / 2 - kd / 2);

    /* 우상단 — 원형 미니맵 1개 */
    var mmEl = el('a1Minimap');
    var cv = el('a1MinimapCv');
    if (mmEl) { mmEl.style.width = mm + 'px'; mmEl.style.height = mm + 'px'; }
    if (cv) {
      var back = mm * 2;
      if (cv.width !== back) { cv.width = back; cv.height = back; }
    }

    /* 하단 우 — v3 부채꼴 아크: 순수 전투 버튼만(공격 중심 · 회피(-90) · 강공격(-142) · 상호작용(-132 외곽, 대상 근처일 때만 표시))
     * 물약 2종(HP·MP)은 부채꼴에서 분리해 공격 버튼 왼쪽 아래 2연슬롯 트레이로 나란히 — 조이스틱과 겹침 0. */
    var fan = [
      { id: 'tAtk', deg: 0, r: 0, size: atk },
      { id: 'tDodge', deg: -90, r: r1, size: slot },
      { id: 'tHeavy', deg: -142, r: r1, size: slot },
      { id: 'tAct', deg: -132, r: r2, size: slot }
    ];
    HUD.fan = [];
    fan.forEach(function (f) {
      var p = f.r === 0 ? { x: atkCx, y: atkCy } : at(f.deg, f.r);
      placeBtn(el(f.id), p.x, p.y, f.size);
      HUD.fan.push({ id: f.id, deg: f.deg, r: Math.round(f.r), size: f.size, cx: Math.round(p.x), cy: Math.round(p.y), group: 'arc' });
    });
    /* 물약 2연슬롯 트레이 — 공격 버튼 왼쪽, 하단 기준 정렬 (HP 왼쪽·가운데, MP 바깥 왼쪽) */
    var trayGap = Math.round(slot * 0.16);
    var trayY = vh - safe.bottom - mB - slot / 2;
    var trayX0 = atkCx - atk / 2 - Math.round(slot * 0.26) - slot / 2;
    var tray = [
      { id: 'pBtnHp', cx: trayX0, cy: trayY, size: slot },
      { id: 'pBtnMp', cx: trayX0 - slot - trayGap, cy: trayY, size: slot }
    ];
    HUD.tray = [];
    tray.forEach(function (f) {
      placeBtn(el(f.id), f.cx, f.cy, f.size);
      HUD.tray.push({ id: f.id, cx: Math.round(f.cx), cy: Math.round(f.cy), size: f.size, group: 'tray' });
    });
    HUD.joy = joy; HUD.slot = slot; HUD.atk = atk; HUD.mm = mm;
    HUD.fanR1 = Math.round(r1); HUD.fanR2 = Math.round(r2);
    HUD.trayGap = trayGap;
    HUD.viewport = { w: vw, h: vh, safe: safe, desk: desk };
    return HUD;
  }
  A1.layoutHud = layoutHud;

  /* ── v3 쿨타임 원형 게이지( --cd 0..1 · conic-gradient ) + 잔여 초 표시 ── */
  var CD_LAST = {};
  function setCd(id, frac, sec) {
    var e = el(id); if (!e) return;
    var cd = Math.max(0, Math.min(1, frac || 0));
    var key = id + ':' + cd.toFixed(2) + ':' + (sec || 0);
    if (CD_LAST[id] === key) return;
    CD_LAST[id] = key;
    e.style.setProperty('--cd', cd.toFixed(3));
    e.classList.toggle('cooling', cd > 0.004);
    var t = e.querySelector('.a1-cd');
    if (t) t.textContent = cd > 0.004 ? String(Math.max(0.1, Math.round((sec || 0) * 10) / 10).toFixed(1)) : '';
  }
  function updateFanCooldown() {
    var c = CFG.CLASSES[S.classId];
    setCd('tAtk', player.atkCd / Math.max(0.05, c.attack.cd), player.atkCd);
    setCd('tHeavy', player.heavyCd / Math.max(0.05, c.heavy.cd), player.heavyCd);
    setCd('tDodge', player.dodgeCd / Math.max(0.05, c.dodge.cd), player.dodgeCd);
  }

  /* ------------------------------------------------------ 미니맵 (원형 1개 · v89)
   * 플레이어 점 · 오두막 · 대장간 · 모닥불 · 우물 · 몬스터 · 퀘스트 마커(밖이면 가장자리 화살표) */
  var mmCtx = null, mmLastT = -1;
  function drawMinimap() {
    var cv = el('a1MinimapCv'); if (!cv) return;
    if (!mmCtx) mmCtx = cv.getContext('2d');
    if (!mmCtx) return;
    var ctx = mmCtx, SZ = cv.width || 192, c = SZ / 2, u = SZ / 192, R = c - 3 * u;
    ctx.clearRect(0, 0, SZ, SZ);
    ctx.save();
    ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(9,7,5,0.90)'; ctx.fillRect(0, 0, SZ, SZ);

    var indoor = A1.mode === 'indoor', chiefMode = A1.mode === 'chief', cx, cy, sc;
    var rminX = chiefMode ? -4.0 : W.cabin.minX - 0.5, rmaxX = chiefMode ? 4.0 : W.cabin.maxX + 0.9, rminZ = chiefMode ? -3.4 : W.cabin.minZ - 0.5, rmaxZ = chiefMode ? 3.4 : W.cabin.maxZ + 0.5;
    if (indoor || chiefMode) {
      sc = (R * 1.8) / Math.max(rmaxX - rminX, rmaxZ - rminZ);
      cx = (rminX + rmaxX) / 2; cy = (rminZ + rmaxZ) / 2;
    } else { cx = player.x; cy = player.z; sc = R / 17; }   /* 반경 17m 시야 */
    function X(x) { return c + (x - cx) * sc; }
    function Z(z) { return c + (z - cy) * sc; }
    function dot(x, y, r, fill, stroke) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.lineWidth = 1.3 * u; ctx.strokeStyle = stroke; ctx.stroke(); }
    }
    function questMark(x, z) {
      var qx = X(x), qz = Z(z), dx = qx - c, dy = qz - c, d = Math.sqrt(dx * dx + dy * dy) || 0.001;
      var out = d > R - 12 * u;
      if (out) { var k = (R - 9 * u) / d; qx = c + dx * k; qz = c + dy * k; }
      var s = (out ? 7.6 : 7) * u;
      ctx.save(); ctx.translate(qx, qz); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#f2dca6'; ctx.strokeStyle = '#17120b'; ctx.lineWidth = 1.2 * u;
      ctx.fillRect(-s, -s, s * 2, s * 2); ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(201,164,76,0.15)'; ctx.lineWidth = 1 * u;
    ctx.beginPath(); ctx.arc(c, c, R * 0.55, 0, Math.PI * 2); ctx.stroke();

    if (indoor) {
      /* 오두막 실내 — 방 윤곽 · 벽난로 · 상자 · 문 */
      ctx.fillStyle = 'rgba(201,164,76,0.10)'; ctx.strokeStyle = 'rgba(201,164,76,0.55)'; ctx.lineWidth = 1.4 * u;
      ctx.fillRect(X(rminX), Z(rminZ), (rmaxX - rminX) * sc, (rmaxZ - rminZ) * sc);
      ctx.strokeRect(X(rminX), Z(rminZ), (rmaxX - rminX) * sc, (rmaxZ - rminZ) * sc);
      dot(X(-2.4), Z(-2.2), 5.2 * u, '#ff9a3c', '#3a1a08');
      dot(X(W.cabin.chest.x), Z(W.cabin.chest.z), 5.8 * u, INDOOR_STATE.chestDone ? '#6b6152' : '#f2dca6', '#17120b');
      dot(X(W.cabin.door.x), Z(W.cabin.door.z), 5.2 * u, WORLD.INDOOR.doorOpen ? '#9ad08e' : '#c9a44c', '#17120b');
      if (!S.quest[0].done) questMark(W.cabin.chest.x, W.cabin.chest.z);
      else if (!S.quest[3].done) questMark(W.cabin.door.x, W.cabin.door.z);
      else if (!S.quest[1].done) questMark(W.cabin.door.x, W.cabin.door.z);
      else if (!S.quest[2].done) questMark(W.cabin.door.x, W.cabin.door.z);
    } else if (chiefMode) {
      /* 촌장집 실내 — 방 윤곽 · 벽난로 · 책상 · 촌장님 · 문 */
      ctx.fillStyle = 'rgba(201,164,76,0.10)'; ctx.strokeStyle = 'rgba(201,164,76,0.55)'; ctx.lineWidth = 1.4 * u;
      ctx.fillRect(X(rminX), Z(rminZ), (rmaxX - rminX) * sc, (rmaxZ - rminZ) * sc);
      ctx.strokeRect(X(rminX), Z(rminZ), (rmaxX - rminX) * sc, (rmaxZ - rminZ) * sc);
      dot(X(-2.55), Z(-2.8), 5.2 * u, '#ff9a3c', '#3a1a08');
      dot(X(0.85), Z(-1.75), 5.4 * u, '#c9a44c', '#17120b');
      dot(X(0.62), Z(-2.60), 5.6 * u, CHIEF_STATE.letterDone ? '#9ad08e' : '#f2dca6', '#17120b');
      dot(X(4.0), Z(1.515), 5.2 * u, '#c9a44c', '#17120b');
      if (!CHIEF_STATE.letterDone) questMark(0.62, -2.60);
    } else {
      /* 야외 — 광장 · 오두막 · 대장간 · 모닥불 · 우물 · 촌장집 · 몬스터 · 퀘스트 마커 */
      ctx.strokeStyle = 'rgba(201,164,76,0.18)'; ctx.lineWidth = 1.2 * u;
      ctx.beginPath(); ctx.arc(X(W.plaza.x), Z(W.plaza.z), 12.5 * sc, 0, Math.PI * 2); ctx.stroke();
      var cf = WORLD.campfirePos || { x: 0, z: 0 };
      dot(X(W.cabinExterior.x), Z(W.cabinExterior.z), 6.4 * u, '#c9a44c', '#17120b');
      dot(X(W.forge.x), Z(W.forge.z), 6 * u, '#e0803a', '#17120b');
      dot(X(cf.x), Z(cf.z), 5.4 * u, '#f2b24c', '#17120b');
      dot(X(W.well.x), Z(W.well.z), 4.8 * u, '#5d8fc4', '#17120b');
      var CHM = CFG.CHIEF_HOUSE || {};
      if (CHM.building) dot(X(CHM.building.x), Z(CHM.building.z), 6 * u, '#8fb48a', '#17120b');
      var questMob = null, qd = 1e9;
      mobs.forEach(function (m) {
        if (m.state === 'dead') return;
        var gx = m.group.position.x, gz = m.group.position.z;
        var col = m.type === 'bandit' ? '#e0533c' : (m.type === 'slime' ? '#9ab8d0' : '#d25548');
        dot(X(gx), Z(gz), (m.type === 'bandit' ? 6 : 5) * u, col, '#17120b');
        if (!S.quest[1].done && (m.type === 'dog' || m.type === 'slime')) {
          var dd = dist(gx, gz, player.x, player.z);
          if (dd < qd) { qd = dd; questMob = m; }
        }
      });
      if (!S.quest[0].done) questMark(W.cabinExterior.doorX, W.cabinExterior.doorZ);
      else if (!S.quest[3].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
      else if (!S.quest[1].done) {
        if (questMob) {
          var mgx = questMob.group.position.x, mgz = questMob.group.position.z;
          ctx.strokeStyle = 'rgba(242,220,166,0.95)'; ctx.lineWidth = 1.6 * u;
          ctx.beginPath(); ctx.arc(X(mgx), Z(mgz), 11 * u, 0, Math.PI * 2); ctx.stroke();
          questMark(mgx, mgz);
        } else questMark(26, 0);
      } else if (!S.quest[2].done) questMark(W.forge.x, W.forge.z);
    }
    /* 플레이어 점 + 시선 방향 */
    var ppx = Math.max(9 * u, Math.min(SZ - 9 * u, X(player.x)));
    var ppz = Math.max(9 * u, Math.min(SZ - 9 * u, Z(player.z)));
    ctx.save();
    ctx.translate(ppx, ppz); ctx.rotate(Math.atan2(Math.cos(player.yaw), Math.sin(player.yaw)));
    ctx.beginPath(); ctx.moveTo(13 * u, 0); ctx.lineTo(4.5 * u, -5.4 * u); ctx.lineTo(4.5 * u, 5.4 * u); ctx.closePath();
    ctx.fillStyle = 'rgba(242,220,166,0.8)'; ctx.fill();
    ctx.restore();
    dot(ppx, ppz, 6.2 * u, '#fff3cf', '#17120b');
    ctx.restore();
    /* 북쪽 눈금 */
    ctx.beginPath(); ctx.moveTo(c, 1.5 * u); ctx.lineTo(c - 3.4 * u, 7 * u); ctx.lineTo(c + 3.4 * u, 7 * u); ctx.closePath();
    ctx.fillStyle = 'rgba(201,164,76,0.9)'; ctx.fill();
  }
  A1.drawMinimap = drawMinimap;

  /* ------------------------------------------------------ HUD 겹침/화면이탈/개방면적 검사 */
  function hudRects() {
    var ids = ['a1Stats', 'a1BagBtn', 'a1Minimap', 'a1QuestToggle', 'a1Quests', 'a1Keys', 'a1Upgrade', 'a1Prompt',
      'a1Stick', 'tAtk', 'tDodge', 'tHeavy', 'pBtnHp', 'pBtnMp', 'tAct'];
    var out = [];
    ids.forEach(function (id) {
      var e = el(id);
      if (!e || e.classList.contains('a1-hidden') || e.hidden) return;
      if (!e.getClientRects().length) return;
      var r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      out.push({ id: id, rect: r });
    });
    return out;
  }
  function checkLayout() {
    var rs = hudRects(), overlaps = [], oov = [];
    var vw = window.innerWidth, vh = window.innerHeight;
    var area = 0;
    for (var i = 0; i < rs.length; i++) {
      for (var j = i + 1; j < rs.length; j++) {
        var a = rs[i].rect, b = rs[j].rect;
        var ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        var iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ix > 6 && iy > 6) overlaps.push(rs[i].id + '~' + rs[j].id + ':' + Math.round(ix) + 'x' + Math.round(iy));
      }
      var r = rs[i].rect;
      if (r.left < -2 || r.top < -2 || r.right > vw + 2 || r.bottom > vh + 2) oov.push(rs[i].id);
      area += Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    }
    /* 중앙 75% 개방 — 중앙 영역(가로 25~75% · 세로 20~80%)을 점유하는 HUD 금지 */
    var cc = { l: vw * 0.25, r: vw * 0.75, t: vh * 0.20, b: vh * 0.80 };
    var centerHits = [];
    rs.forEach(function (o) {
      var r = o.rect;
      var ix = Math.max(0, Math.min(r.right, cc.r) - Math.max(r.left, cc.l));
      var iy = Math.max(0, Math.min(r.bottom, cc.b) - Math.max(r.top, cc.t));
      if (ix > 0 && iy > 0) centerHits.push(o.id);
    });
    var coverage = Math.round(area / (vw * vh) * 1000) / 1000;
    A1.overlaps = overlaps;
    A1.outOfViewport = oov;
    A1.hudMeta = { coverage: coverage, open: Math.round((1 - coverage) * 1000) / 1000, centerClear: centerHits.length === 0, centerHits: centerHits, count: rs.length, viewport: vw + 'x' + vh };
    return { overlaps: overlaps, outOfViewport: oov, coverage: coverage, centerClear: centerHits.length === 0, centerHits: centerHits };
  }
  A1.checkLayout = checkLayout;

  /* ------------------------------------------------------ 디버그 상태 (QA 계약) */
  A1.debugState = function () {
    var mobsAlive = mobs.filter(function (m) { return m.state !== 'dead'; }).length;
    return {
      booted: A1.booted,
      bootError: A1._bootError,
      version: CFG.VERSION,
      mode: A1.mode,
      classId: S.classId,
      className: CFG.CLASSES[S.classId].name,
      gender: S.gender,
      heroName: S.heroName,
      flashback: A1.flashback(),
      level: S.level,
      exp: S.exp,
      gold: S.gold,
      mats: { rustIron: S.mats.rustIron, roughLeather: S.mats.roughLeather },
      hp: Math.ceil(S.hp), maxHp: Math.ceil(S.maxHp), mp: Math.floor(S.mp), maxMp: Math.ceil(S.maxMp),
      atk: Math.round(S.atk * 10) / 10,
      cooldowns: { atk: Math.round(player.atkCd * 100) / 100, heavy: Math.round(player.heavyCd * 100) / 100, dodge: Math.round(player.dodgeCd * 100) / 100 },
      heirloom: S.heirloom ? { stage: S.heirloom.stage, name: CFG.HEIRLOOM[S.classId][S.heirloom.stage - 1].name } : null,
      quests: CFG.QUESTS.map(function (q, i) { return { id: q.id, done: S.quest[i].done, count: S.quest[i].count, target: q.target }; }),
      subQuests: CFG.SUB_QUESTS.map(function (q, i) { return { id: q.id, title: q.title, done: S.subQuest[i].done, count: S.subQuest[i].count, target: q.target }; }),
      tracked: (function () { var tr = resolveTracked(); return tr ? { key: tr.key, kind: tr.kind, title: tr.quest.title } : null; })(),
      trackedExplicit: S.tracked || null,
      questTab: A1.questTab || 'main',
      guide: WORLD.guide ? JSON.parse(JSON.stringify(WORLD.guide.debug)) : null,
      guideTarget: A1.guideTarget ? { key: A1.guideTarget.key, mode: A1.guideTarget.mode, trail: !!A1.guideTarget.trail, markers: (A1.guideTarget.markers || []).length } : null,
      goddess: A1.goddessShrine(),
      cabin: WORLD.cabinInfo ? WORLD.cabinInfo() : null,
      chief: WORLD.chiefInfo ? WORLD.chiefInfo() : null,
      hero: heroInfo(),
      letter: { received: CHIEF_STATE.letterDone, popupOpen: !!LETTER_POP.open },
      kills: S.kills,
      zone: S.zone,
      zoneName: S.zoneName,
      playerPos: { x: Math.round(player.x * 100) / 100, z: Math.round(player.z * 100) / 100 },
      mobsAlive: mobsAlive,
      projectiles: projectiles.length,
      indoor: { chestDone: INDOOR_STATE.chestDone, doorOpen: WORLD.INDOOR.doorOpen },
      upgradeReady: A1.upgradeReady(),
      upgraded: S.upgraded,
      fps: Math.round(S.fps),
      frames: S.frames,
      renderer: { triangles: WORLD.renderer ? WORLD.renderer.info.render.triangles : null, calls: WORLD.renderer ? WORLD.renderer.info.render.calls : null },
      overlaps: A1.overlaps || [],
      outOfViewport: A1.outOfViewport || [],
      hud: {
        version: 'v89',
        interactTarget: interactTarget,
        interactVisible: !!A1.interactVisible,
        questOpen: !!A1.questOpen,
        layout: A1.hudMeta || null,
        fan: (A1.hudLayout && A1.hudLayout.fan) || [],
        tray: (A1.hudLayout && A1.hudLayout.tray) || [],
        joy: A1.hudLayout ? A1.hudLayout.joy : null,
        slot: A1.hudLayout ? A1.hudLayout.slot : null,
        atk: A1.hudLayout ? A1.hudLayout.atk : null,
        minimap: A1.hudLayout ? A1.hudLayout.mm : null
      },
      camYaw: Math.round(camYaw * 1000) / 1000,
      grounding: (function () {
        var pg = WORLD.groundY(player.x, player.z);
        var b = player.bobY || 0;
        var pErr = Math.abs((player.group.position.y - b) - pg);
        var alive = mobs.filter(function (m) { return m.state !== 'dead'; });
        var mErr = 0, list = [];
        alive.forEach(function (m) {
          var gy = WORLD.groundY(m.group.position.x, m.group.position.z);
          var e = Math.abs((m.group.position.y - (m.bobY || 0)) - gy);
          if (e > mErr) mErr = e;
          list.push({ type: m.type, x: Math.round(m.group.position.x * 100) / 100, z: Math.round(m.group.position.z * 100) / 100, groundY: Math.round(gy * 1000) / 1000, groupY: Math.round(m.group.position.y * 1000) / 1000, err: Math.round(e * 10000) / 10000 });
        });
        return { playerGroundY: Math.round(pg * 1000) / 1000, playerGroupY: Math.round(player.group.position.y * 1000) / 1000, playerBobY: Math.round(b * 1000) / 1000, playerError: Math.round(pErr * 10000) / 10000, mobsMaxError: Math.round(mErr * 10000) / 10000, mobs: list.slice(0, 20) };
      })(),
      terrain: WORLD.terrainInfo ? WORLD.terrainInfo() : null,
      village: WORLD.villageInfo ? WORLD.villageInfo() : null,
      propSlots: (WORLD.propSlots || []).map(function (p) { return { slotId: p.slotId, type: p.type, label: p.label, source: p.source, glbPath: p.glbPath, tint: p.tint, roughness: p.roughness, metalness: p.metalness, x: p.x, z: p.z, groundY: Math.round(p.groundY * 1000) / 1000, glbError: p.glbError }; }),
      buildingSlots: (WORLD.buildingSlots || []).map(function (b) { return { slotId: b.slotId, label: b.label, source: b.source, glbPath: b.glbPath, targetHeight: b.targetHeight }; }),
      archSlotConfig: CFG.ARCH_SLOTS ? JSON.parse(JSON.stringify(CFG.ARCH_SLOTS)) : null,
      interactTarget: interactTarget
    };
  };

  /* ------------------------------------------------------ QA 강제 도우미 */
  A1.cheatKillNearest = function (n) {
    n = n || 1;
    var sorted = mobs.filter(function (m) { return m.state !== 'dead'; })
      .sort(function (a, b) { return dist(a.group.position.x, a.group.position.z, player.x, player.z) - dist(b.group.position.x, b.group.position.z, player.x, player.z); });
    for (var i = 0; i < Math.min(n, sorted.length); i++) {
      var m = sorted[i];
      m.hp = 0;
      killMob(m);
    }
    A1.updateHud();
    return sorted.length;
  };
  A1.forceQuest = function (idx) {
    var q = S.quest[idx], cfg = CFG.QUESTS[idx];
    q.count = cfg.target; q.done = true;
    if (S.tracked === 'm' + idx) S.tracked = null;
    if (idx === 0) { S.heirloom = S.heirloom || { stage: 1 }; INDOOR_STATE.chestDone = true; recalcStats(); attachWeapon(); if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(1); }
    A1.updateHud();
  };
  A1.giveMats = function () {
    S.mats.rustIron = Math.max(S.mats.rustIron, 8);
    S.mats.roughLeather = Math.max(S.mats.roughLeather, 4);
    S.gold = Math.max(S.gold, 150);
    A1.updateHud();
  };
  A1.warp = function (x, z) {
    player.x = x; player.z = z;
    if (A1.mode === 'indoor') { player.x = clamp(x, W.cabin.minX, W.cabin.maxX); player.z = clamp(z, W.cabin.minZ, W.cabin.maxZ); }
    if (A1.mode === 'chief') { player.x = clamp(x, -3.74, 3.74); player.z = clamp(z, -3.14, 3.14); }
  };
  A1.openDoor = function () { WORLD.INDOOR.doorOpen = true; };
  /* QA·캡처 — 다크엔진 마을을 현재 카메라 포즈로 지금 한 번 갱신 렌더 */
  A1.forceVillageRender = function () { return WORLD.forceVillageRender ? WORLD.forceVillageRender() : false; };
  A1.forceCabinRender = function () { return WORLD.forceCabinRender ? WORLD.forceCabinRender() : false; };
  A1.forceChiefRender = function (t) { return WORLD.forceChiefRender ? WORLD.forceChiefRender(t) : false; };
  A1.setZone = setZone;
  A1.setCamYaw = function (y) { camYaw = y; };
  A1.setCamDist = function (d) { camDist = clamp(d, 7, 16); };
  A1.player = player;
  A1.spawnMob = spawnMob;


  /* ════════════════════════════════════════════════════════════════════════
   * ⚔️ 가방·유품 — A안 3단 블랙-골드 (디아블로·엘든 링 3단, 박지훈 님 확정)
   *  좌측: 캐릭터 전신 실루엣 + 11착용 슬롯(좌5 투구·망토·갑옷·장갑·신발 /
   *        우6 무기(유품)·보조/방패·허리띠·목걸이·반지1·반지2) + 물약 2칸
   *  중앙: 4×4 아이콘 그리드(희귀도 얇은 테두리 + 소형 수량 배지)
   *  우측: 아이템 상세(서사 문구 · 스탯 비교 화살표 · 판매 불가 · 강화 골드 버튼)
   * ════════════════════════════════════════════════════════════════════════ */
  /* ════════════════════════════════════════════════════════════════════════
   *  미니멀 SVG 벡터 실루엣 아이콘 — OS 이모지 0 (가방 11슬롯 · 물약 2종 · HUD 공용)
   * ════════════════════════════════════════════════════════════════════════ */
  var ICO_PATHS = {
    helm: '<path d="M5.2 13.2a6.8 6.8 0 0 1 13.6 0v4.4l-2.6 1.6H7.8l-2.6-1.6z"/><path d="M12 6.4v6.4"/><path d="M7.6 12.8h2.2M14.2 12.8h2.2"/><path d="M9.4 16.6h5.2"/>',
    cape: '<path d="M8 4.4c1.2 1 2.6 1.5 4 1.5s2.8-.5 4-1.5l3.6 2.4L18 20l-3-2-3 2-3-2-3 2L4.4 6.8z"/><path d="M9.2 5.2 12 9l2.8-3.8"/>',
    armor: '<path d="M8.4 4.2 12 6l3.6-1.8 3.2 1.9-1 4.1-1.6-1v9.6H7.8v-9.6L6.2 10.2 5.2 6.1z"/><path d="M9.8 9.4h4.4M12 8.6v7.4"/>',
    gloves: '<path d="M7.2 20.2v-5.8L5.6 11l1.8-.8 1.5 2.3V5.6a1.4 1.4 0 0 1 2.8 0v5.6h.7V4.6a1.4 1.4 0 0 1 2.8 0v6.6h.7V6.2a1.3 1.3 0 0 1 2.6 0V16l-1.8 4.2z"/><path d="M7.2 17.2h8.7"/>',
    boots: '<path d="M8 3.2h5v9.4c1.3.4 3.1 1.3 4.6 2.5 1.4 1 2 2.2 2 3.8v1.3H8z"/><path d="M8 17.4h11.6"/>',
    sword: '<path d="M12 2.4 14.3 5v11H9.7V5z"/><path d="M6.4 16h11.2"/><path d="M12 16v4.4"/><circle cx="12" cy="21.3" r="1.1"/>',
    shield: '<path d="M12 2.6 19.4 5.2v6.2c0 4.6-3 8-7.4 10-4.4-2-7.4-5.4-7.4-10V5.2z"/><path d="M12 6.2v12"/><path d="M9.2 9.6h5.6"/>',
    belt: '<path d="M2.6 9.6h18.8v4.8H2.6z"/><rect x="9" y="8.1" width="6" height="7.8" rx="1.2"/><path d="M11 12h2"/><circle cx="5.4" cy="12" r=".5"/><circle cx="18.6" cy="12" r=".5"/>',
    amulet: '<path d="M5 4c0 5 3 8 7 8s7-3 7-8"/><path d="M12 12l3 3.2-3 5.4-3-5.4z"/><circle cx="12" cy="16.3" r="1"/>',
    ring: '<circle cx="12" cy="14.8" r="5.4"/><path d="M9.4 8.6 12 5.2l2.6 3.4z"/><path d="M9.4 8.6h5.2"/>',
    'potion-hp': '<path d="M9.6 3h4.8v2.6h-1.2v2.8l3.4 5.1a5.6 5.6 0 1 1-9.2 0l3.4-5.1V5.6H9.6z"/><path d="M7.8 15.2a4.9 4.9 0 0 0 8.4 0c-1.1 2-2.6 3-4.2 3s-3.1-1-4.2-3z" fill="currentColor" stroke="none" opacity=".75"/>',
    'potion-mp': '<path d="M9.6 3h4.8v2.6h-1.2v2.8l3.4 5.1a5.6 5.6 0 1 1-9.2 0l3.4-5.1V5.6H9.6z"/><path d="M7.8 15.2a4.9 4.9 0 0 0 8.4 0c-1.1 2-2.6 3-4.2 3s-3.1-1-4.2-3z" fill="currentColor" stroke="none" opacity=".75"/><path d="M12 13.6v3.2M10.4 15.2h3.2"/>',
    coin: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="5.2"/><path d="M12 9.2v5.6"/>',
    iron: '<path d="M4 15.4 7 6l5 3 4-4 4 7-3 6-5-1z"/><path d="M9 9.4l2 4.8M14 8.4l-1 5.6"/>',
    leather: '<path d="M5 5.2c3 1.5 4.5-1.2 7-1.2s4 2.7 7 1.2c-1.2 3 .8 4.4.8 6.8s-2 3.9-2 5.9c-2.6-1.5-3.6.8-5.8.8S8 17.2 5.4 18.7c0-2-2-3.5-2-5.9s2-3.8.8-6.8z"/>',
    hammer: '<path d="M4.2 8.2 8.4 4l4.2 4.2-1.9 1.9 6.6 6.6-2.3 2.3-6.6-6.6-1.9 1.9z"/><path d="M8.4 4 6.6 2.2"/>',
    bag: '<path d="M5 8.4h14l1.4 11.8h-16.8z"/><path d="M8.6 8.4V6.2a3.4 3.4 0 0 1 6.8 0v2.2"/>',
    scroll: '<path d="M6.4 4.4h11.2v15.2H6.4z"/><path d="M9.2 8.4h5.6M9.2 12h5.6M9.2 15.6h3.8"/>',
    dodge: '<path d="M4 9h9a3 3 0 1 0-3-3"/><path d="M4 13h13a3 3 0 1 1-3 3"/><path d="M4 17.2h6"/>',
    flame: '<path d="M12 3c1 3 5 4.5 5 9a5 5 0 0 1-10 0c0-2 1-3.2 2-4 .3 1.2 1 2 1.8 2.2C10.3 8 10.8 5.5 12 3z"/>',
    hand: '<path d="M8.2 12V5.6a1.5 1.5 0 0 1 3 0V11V4.6a1.5 1.5 0 0 1 3 0V11V6.2a1.5 1.5 0 0 1 3 0v7l1.3-1.3a1.4 1.4 0 0 1 2 2L15.8 19.4H9.2l-2.7-3.6 1.7-1.6z"/>',
    staff: '<path d="M5.6 21 15 8.2"/><circle cx="17.2" cy="5.4" r="2.6"/><path d="M13.2 7.6l4.2 3"/>',
    daggers: '<path d="M4.2 4.2 9.4 9.4 7.8 11 3.2 6.4z"/><path d="M19.8 4.2 14.6 9.4 16.2 11l4.6-4.6z"/><path d="M8.4 11.6 12 20l3.6-8.4-3.6-1.8z"/>',
    bow: '<path d="M7.4 3.2c5.8 3 5.8 14.6 0 17.6"/><path d="M7.4 3.2v17.6"/><path d="M4.4 12h12.4"/><path d="M17 12l-3-2v4z"/>',
    door: '<path d="M7.2 20.4V5.8a2 2 0 0 1 2-2h5.6a2 2 0 0 1 2 2v14.6"/><path d="M4.6 20.4h14.8"/><circle cx="13.7" cy="12.6" r=".9"/>',
    star: '<path d="M12 3l2.4 5.4 5.9.6-4.4 4 1.3 5.8L12 15.9 6.8 18.8 8.1 13 3.7 9l5.9-.6z"/>',
    skull: '<path d="M12 3.2a7 7 0 0 0-7 7c0 2.6 1.5 4.2 3.2 5.1v2.4h7.6v-2.4c1.7-.9 3.2-2.5 3.2-5.1a7 7 0 0 0-7-7z"/><circle cx="9.4" cy="10.4" r="1.4"/><circle cx="14.6" cy="10.4" r="1.4"/><path d="M10.6 17.7v3.1M13.4 17.7v3.1"/>',
    water: '<path d="M12 3.4c3.4 4.3 5.6 7.1 5.6 10.1a5.6 5.6 0 0 1-11.2 0c0-3 2.2-5.8 5.6-10.1z"/><path d="M9.2 14.6a2.8 2.8 0 0 0 2.2 2.6"/>',
    lantern: '<path d="M12 2.6v2.2"/><path d="M8.4 6.2h7.2l1.8 2.6v8.4H6.6V8.8z"/><path d="M6.2 20.6h11.6"/><path d="M10 12.2c.6-1.6 1.4-1.6 2 0 .3-.6.8-.6 1.2-.2-1 3-3.6 3.4-4.6.6.4-.6 1-.7 1.4-.4z"/>'
  };
  /* ═══ 다크판타지 스킬 아이콘(인라인 SVG · 다층 그라데이션·하이라이트) — 외부 CDN 0 · iOS Safari 선명 ═══
   * 공격=광택 강철 검날+앤틱골드 가드 · 강공격=불꽃/황금 호 내려지기 · 회피=바람·잔상 궤적 ·
   * HP 물약=루비 유리 플라스크 반사광 · MP 물약=사파이어 유리 플라스크 반사광.
   * 그라데이션 id 는 @U → 인스턴스별 고유 suffix 로 중복 id 충돌을 막는다. */
  var _icoSeq = 0;
  var SKILL_PATHS = {
    sword: [
      '<defs>',
      '<linearGradient id="bl@U" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="#dfe8f2"/><stop offset="0.72" stop-color="#9fb0c4"/><stop offset="1" stop-color="#6d7f96"/></linearGradient>',
      '<linearGradient id="ed@U" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b9c7d8"/></linearGradient>',
      '<linearGradient id="gd@U" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0c2"/><stop offset="0.5" stop-color="#d9ab52"/><stop offset="1" stop-color="#8b6137"/></linearGradient>',
      '<linearGradient id="gr@U" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a4b25"/><stop offset="1" stop-color="#3a2110"/></linearGradient>',
      '</defs>',
      '<path d="M12 1.4 14.5 4.6 14 17.2H10L9.5 4.6z" fill="url(#bl@U)" stroke="#2a323d" stroke-width="0.7"/>',
      '<path d="M12 1.8 12 17.2" stroke="url(#ed@U)" stroke-width="0.8" opacity="0.9"/>',
      '<path d="M6.2 17.2h11.6c.5 0 .8.4.8.9v1c0 .5-.3.9-.8.9H6.2c-.5 0-.8-.4-.8-.9v-1c0-.5.3-.9.8-.9z" fill="url(#gd@U)" stroke="#4a2f12" stroke-width="0.7"/>',
      '<circle cx="12" cy="19" r="0.9" fill="#7a2b1c"/>',
      '<path d="M10.6 19.9h2.8v2.1l-1.4.9-1.4-.9z" fill="url(#gr@U)" stroke="#2a180a" stroke-width="0.6"/>',
      '<rect x="11.2" y="3.4" width="0.7" height="12.6" rx="0.3" fill="#ffffff" opacity="0.55"/>'
    ].join(''),
    flame: [
      '<defs>',
      '<radialGradient id="fg@U" cx="0.5" cy="0.72" r="0.7"><stop offset="0" stop-color="#fff6cf"/><stop offset="0.35" stop-color="#ffd45e"/><stop offset="0.7" stop-color="#ff8a2a"/><stop offset="1" stop-color="#c42e12"/></radialGradient>',
      '<radialGradient id="fc@U" cx="0.5" cy="0.75" r="0.55"><stop offset="0" stop-color="#ffffff"/><stop offset="0.6" stop-color="#ffe58a"/><stop offset="1" stop-color="#ffb03a" stop-opacity="0"/></radialGradient>',
      '<linearGradient id="arr@U" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2c2"/><stop offset="0.55" stop-color="#e8b85c"/><stop offset="1" stop-color="#a86a24" stop-opacity="0"/></linearGradient>',
      '</defs>',
      '<path d="M3.2 4.2C7.6 3.4 12.4 5 15.6 9.2" stroke="url(#arr@U)" stroke-width="1.9" fill="none" stroke-linecap="round"/>',
      '<path d="M20.4 6.2c-4.6.2-8.8 2.4-11.2 6.2" stroke="url(#arr@U)" stroke-width="1.5" fill="none" stroke-linecap="round" opacity="0.85"/>',
      '<path d="M12 4.2c1.4 2.6 5.2 4.2 5.2 8.6a5.2 5.2 0 0 1-10.4 0c0-2.2 1-3.4 2.2-4.4.2 1.3 1 2.1 1.8 2.3C10.5 8.6 10.8 6.2 12 4.2z" fill="url(#fg@U)" stroke="#5a2408" stroke-width="0.7"/>',
      '<ellipse cx="12" cy="14.2" rx="2.7" ry="3.4" fill="url(#fc@U)" opacity="0.9"/>',
      '<path d="M15.4 16.4 19.6 20.4" stroke="#ffe7b0" stroke-width="1.8" stroke-linecap="round"/>',
      '<path d="M19.8 20.6 16 18.9M19.8 20.6l-.5-4.6" stroke="#f2cf7a" stroke-width="1.2" stroke-linecap="round"/>'
    ].join(''),
    dodge: [
      '<defs>',
      '<linearGradient id="wg@U" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff2c2" stop-opacity="0"/><stop offset="0.45" stop-color="#f2d28a"/><stop offset="1" stop-color="#fff8dd"/></linearGradient>',
      '<linearGradient id="wd@U" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9f0f8"/><stop offset="1" stop-color="#8fa6c2"/></linearGradient>',
      '</defs>',
      '<path d="M2.6 8.2c4.6-1.4 8.4-.6 12.2 1.4" stroke="url(#wg@U)" stroke-width="1.7" fill="none" stroke-linecap="round"/>',
      '<path d="M2.2 12.4c5.2-1.8 9.6-1.2 15 .8" stroke="url(#wg@U)" stroke-width="2.1" fill="none" stroke-linecap="round"/>',
      '<path d="M3.4 16.8c4-.9 7.4-.7 10.8.6" stroke="url(#wg@U)" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.8"/>',
      '<path d="M18.6 4.2 20.2 6.2 17.4 13.4 18.9 14.3 13.2 19.2 12.4 15.2 10.7 14.3 14.6 6.4z" fill="url(#wd@U)" stroke="#2b3a4d" stroke-width="0.7"/>',
      '<path d="M15.2 7.2 13.4 12.6" stroke="#ffffff" stroke-width="0.8" opacity="0.7"/>',
      '<circle cx="19.8" cy="18.4" r="0.9" fill="#ffe7a8" opacity="0.9"/>',
      '<circle cx="7.2" cy="5.6" r="0.7" fill="#f6dc9a" opacity="0.8"/>',
      '<path d="M20.8 10.4l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="#fff2c2" opacity="0.85"/>'
    ].join(''),
    'potion-hp': [
      '<defs>',
      '<linearGradient id="pgh@U" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb3a6"/><stop offset="0.45" stop-color="#e2534a"/><stop offset="1" stop-color="#7e1c1c"/></linearGradient>',
      '<radialGradient id="pgr@U" cx="0.35" cy="0.3" r="0.7"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="0.5" stop-color="#ffd9d2" stop-opacity="0.25"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>',
      '<linearGradient id="pgk@U" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a6a3a"/><stop offset="0.5" stop-color="#e6c88a"/><stop offset="1" stop-color="#6f5226"/></linearGradient>',
      '</defs>',
      '<path d="M10 2.6h4v2.2h-.9v2.4l3.3 5.4a5.6 5.6 0 1 1-8.8 0l3.3-5.4V4.8H10z" fill="url(#pgh@U)" stroke="#3a1210" stroke-width="0.8"/>',
      '<path d="M8.4 14.8a4.9 4.9 0 0 0 7.2 0c-.9 2.2-2.2 3.2-3.6 3.2s-2.7-1-3.6-3.2z" fill="#ff8f80" opacity="0.55"/>',
      '<ellipse cx="9.9" cy="11.4" rx="1.3" ry="2.6" fill="url(#pgr@U)" transform="rotate(-18 9.9 11.4)"/>',
      '<rect x="9.2" y="1.5" width="5.6" height="2.1" rx="0.9" fill="url(#pgk@U)" stroke="#3a2410" stroke-width="0.6"/>',
      '<circle cx="13.4" cy="15.8" r="0.8" fill="#ffe1da" opacity="0.9"/>',
      '<circle cx="11.2" cy="17.4" r="0.55" fill="#ffd0c8" opacity="0.8"/>'
    ].join(''),
    'potion-mp': [
      '<defs>',
      '<linearGradient id="pgb@U" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9ccff"/><stop offset="0.45" stop-color="#3f7fd0"/><stop offset="1" stop-color="#152b5e"/></linearGradient>',
      '<radialGradient id="pgr2@U" cx="0.35" cy="0.3" r="0.7"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="0.5" stop-color="#d6e8ff" stop-opacity="0.25"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>',
      '<linearGradient id="pgk2@U" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1e3a6a"/><stop offset="0.5" stop-color="#8fb8f0"/><stop offset="1" stop-color="#1c3057"/></linearGradient>',
      '</defs>',
      '<path d="M10 2.6h4v2.2h-.9v2.4l3.3 5.4a5.6 5.6 0 1 1-8.8 0l3.3-5.4V4.8H10z" fill="url(#pgb@U)" stroke="#0c1b3a" stroke-width="0.8"/>',
      '<path d="M8.4 14.8a4.9 4.9 0 0 0 7.2 0c-.9 2.2-2.2 3.2-3.6 3.2s-2.7-1-3.6-3.2z" fill="#7fb4ff" opacity="0.55"/>',
      '<ellipse cx="9.9" cy="11.4" rx="1.3" ry="2.6" fill="url(#pgr2@U)" transform="rotate(-18 9.9 11.4)"/>',
      '<rect x="9.2" y="1.5" width="5.6" height="2.1" rx="0.9" fill="url(#pgk2@U)" stroke="#0c1b3a" stroke-width="0.6"/>',
      '<path d="M12 13.4l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7z" fill="#eaf3ff" opacity="0.95"/>',
      '<circle cx="13.8" cy="16.4" r="0.6" fill="#cfe3ff" opacity="0.9"/>'
    ].join('')
  };
  function icoSvg(name, cls) {
    var p = SKILL_PATHS[name] || ICO_PATHS[name] || ICO_PATHS.bag;
    if (SKILL_PATHS[name]) p = p.replace(/@U/g, String(++_icoSeq));
    return '<svg class="a1-svg ico-' + name + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }
  var CLASS_ICO = { warrior: 'sword', mage: 'staff', rogue: 'daggers', ranger: 'bow' };
  function classIco() { return CLASS_ICO[S.classId] || 'sword'; }
  A1.icoSvg = icoSvg;

  var SLOT_DEFS = [
    { col: 'L', id: 'helm', name: '투구', ico: 'helm' },
    { col: 'L', id: 'cape', name: '망토', ico: 'cape' },
    { col: 'L', id: 'armor', name: '갑옷', ico: 'armor' },
    { col: 'L', id: 'gloves', name: '장갑', ico: 'gloves' },
    { col: 'L', id: 'boots', name: '신발', ico: 'boots' },
    { col: 'R', id: 'weapon', name: '무기(유품)', ico: 'sword' },
    { col: 'R', id: 'offhand', name: '보조/방패', ico: 'shield' },
    { col: 'R', id: 'belt', name: '허리띠', ico: 'belt' },
    { col: 'R', id: 'amulet', name: '목걸이', ico: 'amulet' },
    { col: 'R', id: 'ring1', name: '반지1', ico: 'ring' },
    { col: 'R', id: 'ring2', name: '반지2', ico: 'ring' }
  ];
  var bagSel = null;

  function heroSilhouetteSvg() {
    var c = CFG.CLASSES[S.classId];
    var cloak = c.cloak, cloth = c.cloth, trim = c.trim, skin = '#caa27e';
    return '<svg viewBox="0 0 60 108" width="100%" height="100%" aria-hidden="true">' +
      '<path d="M30 8 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0" fill="' + skin + '"/>' +
      '<path d="M21 20 L39 20 L45 52 L15 52 Z" fill="' + cloth + '"/>' +
      '<path d="M39 20 L47 78 L33 74 L30 52 Z" fill="' + cloak + '"/>' +
      '<rect x="24" y="34" width="12" height="3" rx="1.5" fill="' + trim + '"/>' +
      '<rect x="17" y="52" width="10" height="34" rx="4" fill="' + cloth + '"/>' +
      '<rect x="33" y="52" width="10" height="34" rx="4" fill="' + cloth + '"/>' +
      '<rect x="16" y="86" width="12" height="8" rx="3" fill="#3a3226"/>' +
      '<rect x="32" y="86" width="12" height="8" rx="3" fill="#3a3226"/>' +
      '<rect x="12" y="24" width="6" height="26" rx="3" fill="' + cloth + '"/>' +
      '<rect x="42" y="24" width="6" height="26" rx="3" fill="' + cloth + '"/>' +
      '</svg>';
  }

  function bagItems() {
    var items = [];
    if (S.heirloom) {
      items.push({ kind: 'heirloom', ico: classIco(), name: CFG.HEIRLOOM[S.classId][S.heirloom.stage - 1].name, qty: 1, rarity: 'gold' });
    }
    if (S.mats.rustIron > 0) items.push({ kind: 'mat', id: 'rustIron', ico: 'iron', name: '녹슨 철조각', qty: S.mats.rustIron, rarity: 'silver' });
    if (S.mats.roughLeather > 0) items.push({ kind: 'mat', id: 'roughLeather', ico: 'leather', name: '거친 가죽', qty: S.mats.roughLeather, rarity: 'silver' });
    if (S.potions.hp > 0) items.push({ kind: 'pot', id: 'hp', ico: 'potion-hp', name: 'HP 물약', qty: S.potions.hp, rarity: 'blue' });
    if (S.potions.mp > 0) items.push({ kind: 'pot', id: 'mp', ico: 'potion-mp', name: 'MP 물약', qty: S.potions.mp, rarity: 'blue' });
    return items;
  }

  function renderSlots() {
    ['L', 'R'].forEach(function (col) {
      var box = el(col === 'L' ? 'slotsL' : 'slotsR');
      box.innerHTML = '';
      SLOT_DEFS.filter(function (d) { return d.col === col; }).forEach(function (d) {
        var filled = d.id === 'weapon' && S.heirloom;
        var div = document.createElement('div');
        div.className = 'a1-slot' + (filled ? ' filled' : '');
        div.title = d.name;
        div.innerHTML = '<span class="a1-ico">' + icoSvg(filled ? classIco() : d.ico) + '</span>' +
          (filled ? '<i class="a1-slot-glow"></i>' : '') +
          '<em>' + d.name + '</em>';
        box.appendChild(div);
      });
    });
    /* 물약 2칸 */
    var pr = el('potRow');
    pr.innerHTML = '';
    [{ id: 'hp', ico: 'potion-hp', name: 'HP 물약' }, { id: 'mp', ico: 'potion-mp', name: 'MP 물약' }].forEach(function (d) {
      var n = S.potions[d.id] || 0;
      var div = document.createElement('div');
      div.className = 'a1-slot pot' + (n > 0 ? ' filled' : '');
      div.title = d.name;
      div.innerHTML = '<span class="a1-ico">' + icoSvg(d.ico) + '</span><b class="a1-qty">' + n + '</b><em>' + d.name + '</em>';
      div.addEventListener('click', function () { renderDetail({ kind: 'pot', id: d.id, ico: d.ico, name: d.name, qty: n, rarity: 'blue' }); });
      pr.appendChild(div);
    });
  }

  function renderGrid() {
    var g = el('bagGrid');
    g.innerHTML = '';
    var items = bagItems();
    for (var i = 0; i < 16; i++) {
      var cell = document.createElement('div');
      if (i < items.length) {
        var it = items[i];
        cell.className = 'a1-cell r-' + it.rarity + (bagSel && bagSel.kind === it.kind && bagSel.id === it.id ? ' sel' : '');
        cell.innerHTML = '<span class="a1-ico">' + icoSvg(it.ico) + '</span>' + (it.qty > 1 || it.kind !== 'heirloom' ? '<b class="a1-qty">' + it.qty + '</b>' : '');
        cell.addEventListener('click', function (it) { return function () { bagSel = it; renderDetail(it); renderGrid(); }; }(it));
      } else {
        cell.className = 'a1-cell empty';
      }
      g.appendChild(cell);
    }
    el('bagGold').textContent = S.gold;
  }

  function renderDetail(it) {
    var d = el('bagDetail');
    if (!it) { d.innerHTML = '<div class="a1-d-empty">아이템을 눌러 자세히 보기</div>'; return; }
    var html = '<div class="a1-d-ico r-' + it.rarity + '">' + icoSvg(it.ico) + '</div>';
    if (it.kind === 'heirloom') {
      var h = CFG.HEIRLOOM[S.classId][S.heirloom.stage - 1];
      var cur = CFG.TIER_ATK[S.heirloom.stage - 1], nxt = CFG.TIER_ATK[S.heirloom.stage] || null;
      html += '<h3>' + h.name + '</h3><div class="a1-d-tier">아버지의 유품 · ' + CFG.TIER_LABEL[S.heirloom.stage - 1] + ' · ' + S.heirloom.stage + '/5단계</div>';
      html += '<p class="a1-d-story">' + h.desc + '</p>';
      html += '<div class="a1-d-stat">공격력 <b>+' + cur + '</b>' + (nxt != null ? ' <span class="a1-arrow">→</span> <b class="up">+' + nxt + '</b>' : ' <span class="a1-arrow">(최종)</span>') + '</div>';
      html += '<div class="a1-d-stat">현재 공격력 <b>' + Math.round(S.atk) + '</b></div>';
      html += '<div class="unsell">판매 불가 · 분해 불가 · 강화 100% 확정</div>';
      html += '<div class="a1-d-btns"><button class="a1-btn" disabled>장착 중 ✓</button>';
      if (S.heirloom.stage === 1) {
        var c = CFG.UPGRADE_COSTS[2];
        var ok = A1.upgradeReady();
        html += '<button class="a1-btn primary" id="dUpBtn"' + (ok ? '' : ' disabled') + '>' + icoSvg('hammer') + ' 유품 강화 · ' + icoSvg('iron') + Math.min(S.mats.rustIron, c.mats.rustIron) + '/' + c.mats.rustIron + ' ' + icoSvg('leather') + Math.min(S.mats.roughLeather, c.mats.roughLeather) + '/' + c.mats.roughLeather + ' · ' + icoSvg('coin') + c.gold + '</button>';
      }
      html += '</div>';
    } else if (it.kind === 'pot') {
      html += '<h3>' + it.name + '</h3><div class="a1-d-tier">소모품 · 희귀도 하</div>';
      html += '<p class="a1-d-story">' + (it.id === 'hp' ? '마을 약초로 우려낸 붉은 물약. 마시면 상처가 아물어 HP가 40 회복된다.' : '푸른 마력 결정을 녹인 물약. 마시면 마력이 30까지 차오른다.') + '</p>';
      html += '<div class="a1-d-stat">보유 <b>' + (S.potions[it.id] || 0) + '개</b></div>';
      html += '<div class="a1-d-btns"><button class="a1-btn primary" id="dPotBtn">마시기 (전투 HUD · 키 ' + (it.id === 'hp' ? '1' : '2') + ')</button></div>';
    } else {
      var m = CFG.MATERIALS[it.id];
      html += '<h3>' + m.name + '</h3><div class="a1-d-tier">단조 재료 · ' + m.act + '막</div>';
      html += '<p class="a1-d-story">' + m.desc + '</p>';
      html += '<div class="a1-d-stat">보유 <b>' + it.qty + '개</b></div>';
    }
    d.innerHTML = html;
    var up = el('dUpBtn');
    if (up) up.addEventListener('click', function () { doUpgrade(); renderBag(); });
    var pb = el('dPotBtn');
    if (pb) pb.addEventListener('click', function () { usePotion(it.id); });
  }

  function renderBag() {
    renderSlots();
    renderGrid();
    if (!bagSel) {
      var items = bagItems();
      bagSel = items[0] || null;
    }
    renderDetail(bagSel);
  }

  A1.openBag = function () {
    A1.bagOpen = true;
    bagSel = null;
    renderBag();
    el('a1Bag').classList.remove('a1-hidden');
  };
  A1.closeBag = function () {
    A1.bagOpen = false;
    el('a1Bag').classList.add('a1-hidden');
    A1.updateHud();
  };
  el('bagClose').addEventListener('click', function () { A1.closeBag(); });
  el('a1Bag').addEventListener('click', function (e) { if (e.target === el('a1Bag')) A1.closeBag(); });

/* ==== END BAG ==== */

  /* ------------------------------------------------------ 메인 루프 */
  function loop(ts) {
    requestAnimationFrame(loop);
    if (document.hidden) { lastT = ts; return; }
    if (!lastT) lastT = ts;
    var dt = Math.min(0.05, (ts - lastT) / 1000);
    lastT = ts;
    rafT += dt;
    S.frames++;
    S.fps = S.fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;

    /* 히트스톱 — 타격 순간 세계가 아주 잠깐 멈춘다 */
    if (hitstopT > 0) { hitstopT -= dt; dt *= 0.14; }
    var interiorScene = (A1.mode === 'indoor' || A1.mode === 'chief') ? WORLD.INDOOR.scene : WORLD.scene;
    if (A1.bagOpen) { WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    if (A1.letterOpen) { WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    if (FLASH.active) { WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    /* 여신 강림 시네마 재생 중 — 풀블리드 영상 오버레이 뒤 세계를 잠시 멈춘다(종료·Skip → 재개) */
    var cin = (window.ACT1_HOOKS && window.ACT1_HOOKS.cinemaState) ? window.ACT1_HOOKS.cinemaState() : null;
    if (cin && cin.active && cin.kind === 'goddess') { WORLD.renderer.render(interiorScene, WORLD.camera); return; }

    if (A1.mode === 'indoor') {
      updatePlayer(dt);
      if (A1.mode === 'indoor') WORLD.updateIndoorCamera(dt, player.x, player.z, rafT);
      updateIndoorFx(dt, rafT);
      updateQuestGuide(rafT);
    } else if (A1.mode === 'chief') {
      updatePlayer(dt);
      if (A1.mode === 'chief') WORLD.updateChiefCamera(dt, player.x, player.z, rafT);
      updateIndoorFx(dt, rafT);
      updateQuestGuide(rafT);
    } else {
      updatePlayer(dt);
      updateMobs(dt);
      updateProjectiles(dt);
      updateDrops(dt);
      updateOutdoorCamera(dt);
      updateQuestGuide(rafT);
    }
    updateFx(dt);
    WORLD.tick(rafT, dt);
    updateFanCooldown();   // v3 쿨타임 원형 게이지(--cd) · 잔여 초

    /* 지역 타이틀 페이드 */
    if (zoneTimer > 0) {
      zoneTimer -= dt;
      if (zoneTimer <= 0) el('a1Zone').style.opacity = '0';
    }

    WORLD.renderer.render((A1.mode === 'indoor' || A1.mode === 'chief') ? WORLD.INDOOR.scene : WORLD.scene, WORLD.camera);
    /* 미니맵 — 약 8fps 제한 갱신 */
    if (rafT - mmLastT > 0.12) { mmLastT = rafT; drawMinimap(); }
  }

  /* ------------------------------------------------------ 부트 */
  function boot() {
    try {
      var params = new URLSearchParams(location.search);
      var cls = (params.get('class') || 'warrior').toLowerCase();
      if (!CFG.CLASSES[cls]) cls = 'warrior';
      S.classId = cls;
      /* 노을 절벽에서 고른 성별(m|f) · 이름 — URL 쿼리 그대로 오두막 실내 모험자로 시작 */
      S.gender = cleanGender(params.get('gender'));
      S.heroName = cleanHeroName(params.get('name'));
      if (params.get('act1qa') === '1') S.qaFast = true;

      var c = CFG.CLASSES[cls];
      recalcStats();
      S.hp = S.maxHp; S.mp = S.maxMp;

      var canvas = el('a1Canvas');
      WORLD.build(canvas);
      bindInput(canvas);

      /* 플레이어 캐릭터(절차적 슬림 메쉬 — 직업별 색 · 선택한 성별 실루엣) */
      var fig = WORLD.buildFigure({ cloth: c.cloth, cloak: c.cloak, skin: '#caa27e', trim: c.trim, cape: c.cloak, gender: S.gender });
      player.group = new T.Group();
      player.group.add(fig);
      player.fig = fig;
      WORLD.INDOOR.scene.add(player.group);
      attachWeapon();
      initHeroRig();   // 실제 3D 기사(Mixamo 17종 · viewer-apose ?v=12) 비동기 장착 — 준비 전까지는 절차 더미가 임시로 보인다

      WORLD.enterIndoor(player.group);
      player.x = W.cabin.spawn.x; player.z = W.cabin.spawn.z; player.yaw = W.cabin.spawn.yaw;
      A1.mode = 'indoor';

      /* 몬스터 스폰 */
      CFG.SPAWNS.forEach(function (sp) { spawnMob(sp.type, sp.x, sp.z); });

      /* HUD 표시 — v89 컴팩트 (좌상단 문장 · 우상단 미니맵+가방+퀘스트 · 하단 좌 조이스틱 · 하단 우 썸 팬) */
      el('a1Emblem').innerHTML = icoSvg(classIco());
      el('a1ClassName').textContent = c.name;
      el('a1WeapName').textContent = CFG.HEIRLOOM[cls][0].name;
      if (el('a1HeroName')) el('a1HeroName').textContent = S.heroName;
      if (el('a1Gender')) el('a1Gender').textContent = S.gender === 'f' ? '여성' : '남성';
      if (el('a1Emblem')) el('a1Emblem').setAttribute('aria-label', S.heroName + ' · ' + c.name);
      document.body.dataset.heroName = S.heroName;
      document.body.dataset.gender = S.gender;
      bindFlashback();
      /* 촌장님 「아버지의 편지」 팝업 버튼(수령) — 열기 전에 바인딩 */
      if (el('letterOk')) el('letterOk').addEventListener('click', function () { closeLetterPopup(true); });
      if (el('a1LetterPop')) el('a1LetterPop').addEventListener('click', function (e) { if (e.target === el('a1LetterPop')) closeLetterPopup(true); });
      /* 직업별 강공격 스킬 아이콘 */
      var heavyIco = { warrior: 'flame', mage: 'flame', rogue: 'daggers', ranger: 'bow' }[cls] || 'flame';
      var hv = el('tHeavy');
      if (hv) {
        var hi = hv.querySelector('[data-ico]');
        if (hi) hi.setAttribute('data-ico', heavyIco);
      }
      /* 정적 HTML 의 data-ico 자리들(동전·가방·퀘스트·회피·공격·상호작용·물약·강화)에 SVG 실루엣 주입 */
      Array.prototype.forEach.call(document.querySelectorAll('[data-ico]'), function (node) {
        node.innerHTML = icoSvg(node.getAttribute('data-ico'));
      });
      var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
      document.body.classList.toggle('a1-touch', isTouch);
      el('a1Stats').classList.remove('a1-hidden');
      el('a1QuestBox').classList.remove('a1-hidden');
      el('a1MiniWrap').classList.remove('a1-hidden');
      el('a1Zone').classList.remove('a1-hidden');
      el('a1Touch').classList.remove('a1-hidden');
      if (!isTouch) el('a1Keys').classList.remove('a1-hidden');

      layoutHud();
      A1.updateHud();
      renderQuests();
      drawMinimap();
      checkLayout();
      setZone('cabin', '외진 오두막', '아버지가 남긴 집 — 등불 하나가 켜져 있다');

      el('bagHero').innerHTML = heroSilhouetteSvg();
      el('a1Boot').classList.add('a1-hidden');
      A1.booted = true;
      requestAnimationFrame(loop);
    } catch (e) {
      A1._bootError = String(e && (e.stack || e.message) || e);
      var bc = document.querySelector('#a1Boot .boot-card b');
      if (bc) bc.textContent = '시작 실패: ' + A1._bootError;
    }
  }

  function start() {
    if (window.Act1World && window.Act1Config && window.THREE) boot();
    else setTimeout(start, 60);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
