/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_class_motion.js
 * 1막 마무리 ③ (#16) — 타 직업 주인공 3종(궁수 · 마법사 · 도적) + 양손 대검 장착 시 대검 Mixamo 모션 본편 연결.
 *
 *  · 5계통 Mixamo 모션캡처 리타게팅 JSON(같은 DEF-* 뼈대 · int16 base64)을 현재 직업/무기에 맞춰 동적으로 불러와
 *    act1_hero_mixamo.js 리그의 같은 clips 맵에 주입한 뒤, 본편이 보내는 의미 이름(Mx_*)을 그 팩의 실제 클립으로 번역한다.
 *      warrior → knight (Mx_* · 전사는 기존 경로 그대로 번역 0)
 *      ranger  → archer   (Ax_* · Pro Longbow Pack 16클립)
 *      mage    → mage     (Mg_* · Pro Magic Pack 16클립)
 *      rogue   → rogue    (Rg_* · Action Adventure Pack 9 + 단일 7 = 16클립)
 *      양손 무기(two_hand · spd 'greatsword') 장착 → greatsword (Gs_* · Great Sword Pack 16클립 · 직업과 무관하게 우선)
 *
 *  · 대기 · 걷기 · 달리기 · 기본 공격 · 스킬(주력/강공격/필살기) · 회피 · 피격 · 사망 을 직업별 클립으로 재생.
 *  · 보폭 동기화(PR #880): 이동 속도(m/s) ÷ 클립 자연 속도(m/s) = timeScale. 팩마다 걷기/달리기 자연 속도가 달라
 *    rig.setGaitPack() 으로 같은 GAIT 표를 갈아끼운다(같은 공식 · 같은 2.6/2.3 m/s 전환 · 발 미끄러짐 0).
 *    自然速度 실측: qa/measure_act1_class_gait.py (접지 발 후방 속도 · 전사 정본 1.40/3.75 기준 보정계수 적용).
 *  · 공격 클립은 Mixamo 원본이 2~3초로 길어 게임 공격 리듬(0.32~0.95s)에 맞지 않으므로, 핵심 동작 구간만 잘라(trim)
 *    '클립@t00-000' 이름의 단축 클립을 만든다(예: Rg_Dagger_Stab@t85-215).
 *  · 전사 전용 보조(평화 구역 직립 대기 STAND 덮어쓰기)는 타 팩에서는 끈다 — 각 팩 대기 클립 자체가 자연스러운 직립 대기.
 *  · act1_combat.js 수정은 최소(attach 1회 + heroInfo 스냅샷 1줄 + A1.classMotionState).
 *
 * 사용법(act1_combat.js initHeroRig):
 *   Act1ClassMotion.attach(rig, { getClassId: () => S.classId, getWeaponSpd: () => weaponRuleNow().spd });
 *   Act1ClassMotion.state()  → QA 스냅샷(현재 팩 · 클립 · 보행 · 로드 상태)
 * ========================================================================== */
(function () {
  'use strict';
  var THREE = window.THREE;
  if (!THREE) return;

  var VERSION = '1.1.0-act1';

  /* ── 게임이 보내는 의미 이름 → 동작 슬롯 (#88⑨ 2026-12-29 — 스킬 1:1 고유 동작 슬롯 확장)
   *  · 기본 공격 'Mx_Slash_Down'(attack) · 강공격 'Mx_Slash_Power'(heavy)
   *  · 스킬1 'Mx_Skill1' · 스킬2 'Mx_Skill2' · 필살기 'Mx_Ult' — 각 팩이 서로 다른 클립으로 번역한다
   *  · 기존 이름(Mx_Slash_Cross·Mx_Slash_Combo·Mx_Cast_Spell·Mx_Attack_High·Mx_Attack_Low)은 하위 호환 유지 */
  var SEMANTIC = {
    'Mx_Slash_Down': 'attack',
    'Mx_Slash_Cross': 'attack2',
    'Mx_Slash_Combo': 'combo',
    'Mx_Slash_Power': 'heavy',
    'Mx_Cast_Spell': 'cast',
    'Mx_Attack_High': 'attackHigh',
    'Mx_Attack_Low': 'attackLow',
    'Mx_Skill1': 'skill1',
    'Mx_Skill2': 'skill2',
    'Mx_Ult': 'ult',
    'Mx_Impact': 'hurt',
    'Mx_Death_Back': 'death',
    'Roll': 'dodge'
  };
  var SLOTS = ['attack', 'attack2', 'combo', 'heavy', 'cast', 'attackHigh', 'attackLow', 'skill1', 'skill2', 'ult', 'dodge', 'hurt', 'death'];

  /* ── 보행 동기화 기본값(PR #880 전사 GAIT · act1_hero_mixamo.js 와 1:1) ── */
  var GAIT_KNIGHT = {
    idleClip: 'Mx_Idle',
    walk: { clip: 'Mx_Walk', natSpeed: 1.40, minScale: 0.25, maxScale: 1.90 },
    run: { clip: 'Mx_Run', natSpeed: 3.75, minScale: 0.60, maxScale: 1.90 },
    runEnterSpeed: 2.6, runExitSpeed: 2.3, idleSpeed: 0.15
  };
  /* 타 직업 팩: 같은 공식 · 같은 전환(2.6/2.3) · 자연 속도만 실측값. 느린 클립(걷기 1.02~1.59 · 달리기 2.69~3.81)도
   * 옥외 기본 3.4~상한 4.59 · 군마 5.95 까지 비율 1.00 이 유지되도록 상한만 2.20(전사 1.90). */
  function gaitFor(idleClip, walkClip, walkNat, runClip, runNat) {
    return {
      idleClip: idleClip,
      walk: { clip: walkClip, natSpeed: walkNat, minScale: 0.25, maxScale: 2.20 },
      run: { clip: runClip, natSpeed: runNat, minScale: 0.60, maxScale: 2.20 },
      runEnterSpeed: 2.6, runExitSpeed: 2.3, idleSpeed: 0.15
    };
  }

  /* ── 팩 정의 — actions 값: '클립이름'(전체) | { clip, trim:[t0,t1] (초) } ──
   *  trim 은 Mixamo 원본에서 공격 동작의 핵심 구간(준비→타격→복귀)만 남긴 단축 클립. */
  var PACKS = {
    knight: {
      id: 'knight', label: '전사', prefix: 'Mx_', builtin: true,
      json: './assets/anim/mixamo/knight-mixamo-retarget.json?v=11',
      idle: 'Mx_Idle', walk: 'Mx_Walk', run: 'Mx_Run',
      actions: { attack: 'Mx_Slash_Down', attack2: 'Mx_Slash_Cross', combo: 'Mx_Slash_Combo', heavy: 'Mx_Slash_Power', cast: 'Mx_Cast_Spell', attackHigh: 'Mx_Attack_High', attackLow: 'Mx_Attack_Low',
        skill1: 'Mx_Slash_Combo', skill2: 'Mx_Attack_High', ult: 'Mx_Cast_Spell', dodge: 'Roll', hurt: 'Mx_Impact', death: 'Mx_Death_Back' },
      gait: GAIT_KNIGHT
    },
    archer: {
      id: 'archer', label: '궁수', prefix: 'Ax_', classes: ['ranger'],
      json: './assets/anim/mixamo/archer-mixamo-retarget.json?v=1',
      idle: 'Ax_Idle', walk: 'Ax_Walk', run: 'Ax_Run',
      actions: {
        attack: 'Ax_Aim_Recoil',          /* 발사 반동(0.70s) — 원거리 기본기 */
        attack2: 'Ax_Aim_Recoil',
        cast: 'Ax_Aim_Recoil',
        attackHigh: 'Ax_Aim_Hold',
        attackLow: 'Ax_Aim_Recoil',
        heavy: 'Ax_Draw_Arrow',           /* 시위 당김(1.03s) — 꿰뚫는 관통 화살 강공격 */
        combo: 'Ax_Draw_Arrow',           /* 마상 베기 */
        skill1: { clip: 'Ax_Aim_Hold', trim: [0.40, 2.20] },   /* 관통 사격 — 길게 조준하는 자세 */
        skill2: { clip: 'Ax_Aim_Recoil', trim: [0.0, 0.42] },  /* 연속 사격 — 짧은 반동 3연발 */
        ult: 'Ax_Equip_Bow',              /* 등불 각성기 — 활을 하늘로 치켜들기 */
        dodge: 'Ax_Dodge_Forward',        /* 전방 회피(1.00s → 0.55s) */
        hurt: { clip: 'Ax_Impact', trim: [0.05, 0.72] },
        death: 'Ax_Death_Back'
      },
      gait: gaitFor('Ax_Idle', 'Ax_Walk', 1.03, 'Ax_Run', 2.69)
    },
    mage: {
      id: 'mage', label: '마법사', prefix: 'Mg_', classes: ['mage'],
      json: './assets/anim/mixamo/mage-mixamo-retarget.json?v=1',
      idle: 'Mg_Idle', walk: 'Mg_Walk', run: 'Mg_Run',
      actions: {
        attack: { clip: 'Mg_1H_Attack1', trim: [0.32, 1.65] },   /* 지팡이 전방 찌르기(2.30s → 1.33s) — 기본기 */
        attack2: { clip: 'Mg_1H_Attack2', trim: [0.32, 1.65] },
        cast: { clip: 'Mg_Cast_1H', trim: [0.35, 1.60] },
        attackHigh: { clip: 'Mg_2H_Attack2', trim: [0.45, 1.80] },
        attackLow: { clip: 'Mg_Area02', trim: [0.45, 1.90] },
        heavy: { clip: 'Mg_Area01', trim: [0.45, 1.78] },        /* 광역 마법(2.97s → 1.33s) — 화염구 강공격 */
        combo: { clip: 'Mg_2H_Attack1', trim: [0.45, 1.85] },    /* 양손 지팡이 공격 */
        skill1: { clip: 'Mg_Cast_1H', trim: [0.35, 1.60] },      /* 화염 폭발 — 한손 주문 시전 */
        skill2: { clip: 'Mg_Area02', trim: [0.45, 1.90] },       /* 서리 파동 — 양손 광역 방출 */
        ult: { clip: 'Mg_2H_Attack3', trim: [0.80, 2.40] },      /* 등불 각성기 — 대형 양손 의식 */
        dodge: 'Mg_Sprint',                                      /* 패키지에 회피 클립이 없어 전력 질주(0.567s)로 대신한다 */
        hurt: { clip: 'Mg_Impact', trim: [0.05, 0.75] },
        death: 'Mg_Death'
      },
      gait: gaitFor('Mg_Idle', 'Mg_Walk', 1.54, 'Mg_Run', 2.70)
    },
    rogue: {
      id: 'rogue', label: '도적', prefix: 'Rg_', classes: ['rogue'],
      json: './assets/anim/mixamo/rogue-mixamo-retarget.json?v=1',
      idle: 'Rg_Idle', walk: 'Rg_Walk', run: 'Rg_Run',
      actions: {
        attack: { clip: 'Rg_Dagger_Stab', trim: [0.85, 2.15] },     /* 쌍단검 찌르기(3.07s → 1.30s) — 기본기 */
        attack2: { clip: 'Rg_Reverse_Stab', trim: [0.55, 1.95] },   /* 역수 찌르기 */
        cast: { clip: 'Rg_Reverse_Stab', trim: [0.55, 1.95] },
        attackHigh: { clip: 'Rg_Backflip', trim: [0.20, 1.35] },
        attackLow: { clip: 'Rg_Dagger_Stab', trim: [0.45, 2.50] },
        combo: { clip: 'Rg_Dagger_Stab', trim: [0.45, 2.50] },      /* 강공격 십자 연격 */
        heavy: { clip: 'Rg_Reverse_Stab', trim: [0.45, 2.20] },     /* 강공격 — 역수 십자 베기 */
        skill1: { clip: 'Rg_Dagger_Stab', trim: [0.25, 2.70] },     /* 그림자 연격 — 긴 쌍단검 연격 */
        skill2: { clip: 'Rg_Reverse_Stab', trim: [0.15, 1.30] },    /* 독 단검 투척 — 짧고 빠른 손놀림 */
        ult: { clip: 'Rg_Backflip', trim: [0.20, 1.60] },           /* 등불 각성기 — 공중 회전 도약 */
        dodge: 'Rg_Sprint_Roll',                                    /* 질주 앞구르기(1.17s → 0.55s) */
        hurt: { clip: 'Rg_Dodge_Back', trim: [0.50, 1.20] },        /* 패키지에 피격 반동이 없어 뒤로 젖히는 회피 앞구간으로 대신 */
        death: 'Mx_Death_Back'                                      /* 패키지에 사망 클립이 없어 같은 뼈대의 Mixamo 사망(뒤로) 재사용 */
      },
      gait: gaitFor('Rg_Idle', 'Rg_Walk', 1.59, 'Rg_Run', 3.81)
    },
    greatsword: {
      id: 'greatsword', label: '양손 대검', prefix: 'Gs_', classes: [],
      json: './assets/anim/mixamo/greatsword-mixamo-retarget.json?v=1',
      idle: 'Gs_Idle', walk: 'Gs_Walk', run: 'Gs_Run',
      actions: {
        attack: { clip: 'Gs_Slash_1', trim: [0.12, 1.05] },        /* 가로 베기(1.27s → 0.93s) */
        attack2: { clip: 'Gs_Slash_2', trim: [0.30, 1.35] },       /* 내려 베기 */
        cast: { clip: 'Gs_Slash_3', trim: [0.30, 1.45] },
        attackHigh: { clip: 'Gs_Slash_2', trim: [0.30, 1.35] },
        attackLow: { clip: 'Gs_Slash_3', trim: [0.30, 1.45] },
        combo: { clip: 'Gs_Spin_Attack', trim: [0.25, 1.50] },     /* 회전 베기 — 마상 베기 */
        heavy: { clip: 'Gs_Jump_Attack', trim: [0.75, 2.00] },     /* 도약 내려찍기 — 강공격 */
        skill1: { clip: 'Gs_Spin_Attack', trim: [0.25, 1.50] },    /* 회전 베기 — 360° 회전 강타 */
        skill2: { clip: 'Gs_Slash_2', trim: [0.30, 1.35] },        /* 돌진 강타 — 내려 찍기 */
        ult: { clip: 'Gs_Slash_3', trim: [0.30, 1.45] },           /* 등불 각성기 — 대검 기합 일섬 */
        dodge: 'Gs_Run',                                            /* 패키지에 회피 클립이 없어 짧은 질주(0.60s)로 대신 */
        hurt: { clip: 'Gs_Impact', trim: [0.05, 0.60] },
        death: 'Gs_Death'
      },
      gait: gaitFor('Gs_Idle', 'Gs_Walk', 1.02, 'Gs_Run', 3.74)
    }
  };

  function trimName(clip, trim) {
    return clip + '@t' + Math.round(trim[0] * 100) + '-' + Math.round(trim[1] * 100);
  }
  /** 의미 이름을 현재 팩의 실제 클립 이름으로 — 팩에 없는 슬롯이면 null */
  function actionClipBySlot(packKey, slot) {
    var pack = PACKS[packKey]; if (!pack || !pack.actions || !slot) return null;
    var a = pack.actions[slot]; if (!a) return null;
    if (typeof a === 'string') return a;
    return a.trim ? trimName(a.clip, a.trim) : (a.clip || null);
  }
  function actionClip(packKey, semantic) {
    var slot = SEMANTIC[semantic]; if (!slot) return null;
    return actionClipBySlot(packKey, slot);
  }

  /** 직업 + 무기 종류(spd) → 모션 팩 키 */
  function resolvePack(classId, weaponSpd) {
    if (weaponSpd === 'greatsword') return 'greatsword';
    if (classId === 'ranger') return 'archer';
    if (classId === 'mage') return 'mage';
    if (classId === 'rogue') return 'rogue';
    return 'knight';
  }

  /* ── int16 base64 디코더(act1_hero_mixamo.js · 프리뷰 뷰어와 같은 형식) ── */
  function decI16(b64, scale) {
    var bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    var i16 = new Int16Array(u8.buffer), out = new Float32Array(i16.length);
    for (var j = 0; j < i16.length; j++) out[j] = i16[j] / scale;
    return out;
  }
  function boneLookup(root) {
    var map = {};
    root.traverse(function (o) { if (o.isBone && !map[o.name]) map[o.name] = o; });
    return function (name) { return map[name] || map[String(name).replace(/\./g, '')] || null; };
  }
  /** 리타게팅 JSON 클립 1개 → THREE.AnimationClip. trim=[t0,t1](초) 이면 그 구간만 잘라(0초 시작) 단축 클립을 만든다. */
  function buildClip(dat, name, key, trim, findBone) {
    var c = dat.clips[key]; if (!c) return null;
    var qScale = dat.qScale || 32767, posScale = dat.posScale || 20000;
    var n = c.frames, i0 = 0, i1 = n - 1;
    if (trim) {
      i0 = Math.max(0, Math.round(trim[0] / c.duration * (n - 1)));
      i1 = Math.min(n - 1, Math.round(trim[1] / c.duration * (n - 1)));
      if (i1 - i0 < 2) return null;
    }
    var cnt = i1 - i0 + 1, whole = (i0 === 0 && i1 === n - 1);
    var t0 = c.duration * i0 / (n - 1);
    var times = new Float32Array(cnt);
    for (var i = 0; i < cnt; i++) times[i] = c.duration * (i0 + i) / (n - 1) - t0;
    var tracks = [];
    c.bones.forEach(function (t) {
      var bone = findBone(t.bone); if (!bone) return;
      var q = (typeof t.q === 'string') ? decI16(t.q, qScale) : t.q;
      var arr;
      if (whole) arr = new Float32Array(q);
      else { arr = new Float32Array(cnt * 4); for (var k = 0; k < cnt * 4; k++) arr[k] = q[i0 * 4 + k]; }
      tracks.push(new THREE.QuaternionKeyframeTrack(bone.name + '.quaternion', times, arr));
    });
    var hips = findBone('DEF-hips');
    if (hips && c.hips) {
      var p = (typeof c.hips === 'string') ? decI16(c.hips, posScale) : c.hips;
      var harr;
      if (whole) harr = new Float32Array(p);
      else { harr = new Float32Array(cnt * 3); for (var k2 = 0; k2 < cnt * 3; k2++) harr[k2] = p[i0 * 3 + k2]; }
      tracks.push(new THREE.VectorKeyframeTrack(hips.name + '.position', times, harr));
    }
    var clip = new THREE.AnimationClip(name, times[cnt - 1] || c.duration, tracks);
    clip.userData = { mixamo: true, loop: !!c.loop && !trim, source: c.source, trim: trim || null, pack: name.slice(0, 2) };
    return clip;
  }
  /** 팩 JSON 전체(16클립) + 팩 액션표가 요구하는 trim 단축 클립들을 만든다. */
  function buildPackClips(packKey, dat, heroRoot) {
    var pack = PACKS[packKey], findBone = boneLookup(heroRoot), list = [], trimmed = {};
    Object.keys(dat.clips).forEach(function (key) {
      var c = dat.clips[key];
      var clip = buildClip(dat, c.name, key, null, findBone);
      if (clip && clip.tracks.length) list.push(clip);
    });
    SLOTS.forEach(function (slot) {
      var a = pack.actions[slot];
      if (!a || typeof a === 'string' || !a.trim) return;
      var tn = trimName(a.clip, a.trim);
      if (trimmed[tn]) return;
      trimmed[tn] = true;
      var tclip = buildClip(dat, tn, a.clip, a.trim, findBone);
      if (tclip && tclip.tracks.length) list.push(tclip);
    });
    return list;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 리그 연결 — act1_hero_mixamo.js 리그 인스턴스 1개에 붙는다.
   * ══════════════════════════════════════════════════════════════════════════ */
  var CURRENT = null;

  function attach(rig, hooks) {
    if (!rig || rig.__classMotion) return rig && rig.__classMotion;
    hooks = hooks || {};
    var orig = {
      setBase: rig.setBase, playOnce: rig.playOnce, setGait: rig.setGait,
      setStandIdle: rig.setStandIdle, releaseOneShot: rig.releaseOneShot,
      setGaitPack: rig.setGaitPack, injectClips: rig.injectClips, update: rig.update
    };
    var S = {
      rig: rig, orig: orig,
      key: null, active: 'knight',
      data: {},          // packKey → 리타게팅 JSON 원본
      injected: {},      // packKey → { clips, added }
      loadInfo: {},      // packKey → { status: 'loading'|'ready'|'error', attempts, error, at }
      lastGait: null, lastClassId: null, lastWeaponSpd: null,
      frames: 0, lastError: null
    };
    CURRENT = S;

    function setLoad(key, status, extra) {
      var st = S.loadInfo[key] || { attempts: 0 };
      st.status = status; st.at = Date.now();
      if (extra) { if (extra.error) st.error = extra.error; if (extra.clips != null) st.clips = extra.clips; }
      S.loadInfo[key] = st;
    }
    function ensureData(key) {
      if (key === 'knight' || !PACKS[key]) return;
      var st = S.loadInfo[key];
      if (st && (st.status === 'loading' || st.status === 'ready')) return;
      if (st && st.status === 'error' && (Date.now() - (st.at || 0)) < 2500) return;   // 실패 직후 연타 방지
      var attempts = (st ? st.attempts : 0) + 1;
      S.loadInfo[key] = { status: 'loading', attempts: attempts, at: Date.now(), error: null };
      var url = PACKS[key].json + (attempts > 1 ? ('&retry=' + attempts) : '');
      fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (dat) {
          if (!dat || !dat.clips) throw new Error('clips 없음');
          S.data[key] = dat;
          setLoad(key, 'ready', { clips: Object.keys(dat.clips).length });
          tryApply(true);
        })
        .catch(function (e) {
          setLoad(key, 'error', { error: 'fetch: ' + String((e && e.message) || e) });
          S.lastError = key + ' ' + String((e && e.message) || e);
        });
    }
    function readWanted() {
      var cls = null, spd = '';
      try { cls = hooks.getClassId ? hooks.getClassId() : null; } catch (e) {}
      try { spd = hooks.getWeaponSpd ? hooks.getWeaponSpd() : ''; } catch (e2) {}
      S.lastClassId = cls; S.lastWeaponSpd = spd || '';
      return resolvePack(cls, S.lastWeaponSpd);
    }
    function refresh(force) {
      var w = readWanted();
      if (w !== S.key || force) {
        S.key = w;
        ensureData(w);
        tryApply(false);
      }
      return S.key;
    }
    function applyKnight() {
      if (orig.setGaitPack) orig.setGaitPack(null);   // 전사 기본 GAIT 복원
      S.active = 'knight';
      if (orig.releaseOneShot) orig.releaseOneShot();
      orig.setBase('Mx_Idle', 1);
      return true;
    }
    function applyPack(key) {
      var pack = PACKS[key];
      if (key === 'knight') return applyKnight();
      var dat = S.data[key];
      if (!dat) return false;
      if (!S.injected[key]) {
        try {
          var list = buildPackClips(key, dat, rig.group);
          var added = orig.injectClips ? orig.injectClips(list) : 0;
          S.injected[key] = { clips: list.length, added: added };
        } catch (e) {
          S.lastError = key + ' build: ' + String((e && e.message) || e);
          setLoad(key, 'error', { error: S.lastError });
          return false;
        }
      }
      if (orig.setGaitPack) orig.setGaitPack(pack.gait);
      S.active = key;
      if (orig.releaseOneShot) orig.releaseOneShot();
      if (S.lastGait && S.lastGait.speed != null) orig.setGait(S.lastGait.speed, S.lastGait.o);
      else orig.setBase(pack.idle, 1);
      return true;
    }
    /** 데이터 도착·리그 준비 시점에 현재 원하는 팩으로 실제 전환 */
    function tryApply(force) {
      if (!rig.ready) return false;
      var want = readWanted();
      S.key = want;
      if (S.active === want) return true;
      return applyPack(want);
    }

    /* ── 의미 이름(Mx_*) 번역 래퍼 — 전 팩 공통(knight 도 같은 표로 번역: 스킬 슬롯 Mx_Skill1/2·Mx_Ult) ── */
    rig.setBase = function (name, timeScale) {
      var nm = name;
      if (S.active !== 'knight') {
        if (name === 'Mx_Idle') nm = PACKS[S.active].idle;
        else if (name === 'Mx_Walk') nm = PACKS[S.active].walk;
        else if (name === 'Mx_Run') nm = PACKS[S.active].run;
      }
      return orig.setBase(nm, timeScale);
    };
    rig.playOnce = function (name, seconds, o) {
      var m = actionClip(S.active, name);
      if (m) return orig.playOnce(m, seconds, o);
      if (name === 'Roll') return orig.playOnce(PACKS[S.active].actions.dodge, seconds, o);
      return orig.playOnce(name, seconds, o);
    };
    rig.setGait = function (speed, o) {
      S.lastGait = { speed: speed, o: o || {} };
      return orig.setGait(speed, o);
    };
    rig.setStandIdle = function (on) {
      /* 타 직업 팩의 대기 클립은 이미 자연스러운 직립 대기 — 전사 전용 절차 직립 덮어쓰기는 끈다.
       * 2026-12-28 (안전 구역 무기 수납 연동): 수납 중에는 빈손으로 활시위·지팡이·단검 전투 대기(Ax_Idle·Mg_Idle·Rg_Idle)를
       *  하지 않고 전사와 같은 직립 대기(STAND)로 — 등 수납한 지팡이·활이 등 뒤로 넘어온 팔과 겹치지 않고 빈손 대기가 자연스럽다.
       *  수납이 풀리면(전투 구역·전투 입력) 원래 직업 대기로 돌아간다. */
      if (S.active !== 'knight') return orig.setStandIdle(on && !!(rig.isWeaponSheathed && rig.isWeaponSheathed()));
      return orig.setStandIdle(on);
    };
    rig.update = function (dt) {
      S.frames += 1;
      /* 매 프레임 현재 직업/무기 확인 — 무기 교체(양손 대검 장착 등) 즉시 팩 전환. readWanted 는 지역 변수 읽기라 싸다. */
      var w = readWanted();
      if (w !== S.key) { S.key = w; ensureData(w); }
      else if (w !== 'knight') {   /* 팩 JSON 로드 실패 시 2.5초 뒤 재시도 */
        var li = S.loadInfo[w];
        if (!li || (li.status === 'error' && (Date.now() - (li.at || 0)) >= 2500)) ensureData(w);
      }
      if (rig.ready) {
        if (S.active !== S.key) tryApply(false);
        else if (S.key !== 'knight' && S.data[S.key] && !S.injected[S.key]) tryApply(false);
      }
      return orig.update(dt);
    };
    rig.classMotion = {
      version: VERSION,
      refresh: function () { refresh(true); return S.key; },
      state: function () { return instanceState(S); }
    };
    rig.__classMotion = rig.classMotion;

    refresh(true);   // 클래스는 부트 때 확정 — 리그 로드와 동시에 팩 JSON 부터 받아 둔다
    return rig.classMotion;
  }

  function instanceState(S) {
    if (!S) return null;
    var pack = PACKS[S.active] || PACKS.knight;
    var g = null;
    try { g = S.rig.gaitInfo ? S.rig.gaitInfo() : null; } catch (e) {}
    var acts = {};
    SLOTS.forEach(function (slot) { acts[slot] = actionClipBySlot(S.active, slot); });
    return {
      version: VERSION, pack: S.active, packLabel: pack.label, wanted: S.key,
      classId: S.lastClassId, weaponSpd: S.lastWeaponSpd, translated: S.active !== 'knight',
      idle: pack.idle, walk: pack.walk, run: pack.run, actions: acts,
      gaitSpec: { walk: { clip: pack.gait.walk.clip, natSpeed: pack.gait.walk.natSpeed }, run: { clip: pack.gait.run.clip, natSpeed: pack.gait.run.natSpeed },
        runEnterSpeed: pack.gait.runEnterSpeed, runExitSpeed: pack.gait.runExitSpeed },
      gait: g ? { clip: g.clip, speed: g.speed, natSpeed: g.natSpeed, timeScale: g.timeScale, ratio: g.ratio, run: !!g.run, clamped: !!g.clamped } : null,
      clip: S.rig.clip ? S.rig.clip() : null,
      oneShot: S.rig.isOneShot ? S.rig.isOneShot() : false,
      clipsRegistered: (S.rig.clipNames || []).length,
      injected: JSON.parse(JSON.stringify(S.injected || {})),
      load: JSON.parse(JSON.stringify(S.loadInfo || {})),
      error: S.lastError
    };
  }
  function slotToSemantic(slot) {
    for (var k in SEMANTIC) if (SEMANTIC[k] === slot) return k;
    return slot;
  }

  function state() {
    if (!CURRENT) return { attached: false, version: VERSION };
    var st = instanceState(CURRENT);
    st.attached = true;
    return st;
  }

  window.Act1ClassMotion = {
    VERSION: VERSION,
    PACKS: PACKS,
    SLOTS: SLOTS,
    SEMANTIC: SEMANTIC,
    GAIT_KNIGHT: GAIT_KNIGHT,
    resolvePack: resolvePack,
    actionClip: actionClip,
    actionClipBySlot: actionClipBySlot,
    trimName: trimName,
    attach: attach,
    state: state
  };
})();
