/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_class_gear_visual.js
 * 타 직업 3종(궁수 · 마법사 · 도적) 전용 시작 외형 · 무기 3D 시각화 (본편 + 가방 + 캐릭터 창 공통)
 *
 *  · 배경: PR #906 으로 궁수(Ax_)·마법사(Mg_)·도적(Rg_) Mixamo 모션이 본편에 붙었지만
 *    시작 외형/무기는 전사 공용(같은 천옷 + 장검)이라 세 직업이 맨손/검 자세로 보였다.
 *  · 이 모듈이 하는 일
 *      ① 직업별 시작 외형 — ACT1.CLASSES 색 팔레트(cloak·cloth·trim)로 천옷·숄·바지·망토를 물들인다
 *         (warrior 는 손대지 않는다 — 회귀 0). 궁수는 등에 화살통(b21-quiver-leather .glb)을 단다.
 *      ② 직업별 시작 무기 3D — 유품(heirloom) 무기를 직업 전용 .glb 로 손 소켓(DEF-hand.R/L)에 장착한다.
 *         궁수 = 활(wpn-bow, 왼손) · 마법사 = 지팡이(wpn-staff, 오른손) · 도적 = 쌍단검(wpn-dagger, 양손 분리)
 *         전사는 기존 장검(act1_hero_mixamo.js SWORD_MOUNT) 그대로 — 이 모듈이 개입하지 않는다.
 *      ③ 가방 · 캐릭터 창 3D 미리보기 일치 — Act1HeroMixamo.create 를 감싸 모든 리그(본편·가방·캐릭터 창)에
 *         같은 외형·무기·직업 모션을 붙인다. 장착/해제/유품 강화 즉시 세 화면이 같이 바뀐다.
 *
 *  · 소켓 피팅 규칙 (glb_toolkit_darkengine v2.x · viewer-apose SWORD_MOUNT 와 같은 규약)
 *      - .glb 원점 = 모델 중심(≈1m) → socket 만큼 메시를 +이동해 '손바닥 그립 중심'을 원점으로 옮긴다.
 *      - cols = 모델 X·Y·Z 축이 각각 손 본 로컬 어디로 갈지(열벡터 3개) — makeBasis(cols[0..2]).
 *      - 부착 회전은 실제 Mixamo 클립 자세에서 역산(qa/class_gear_mount_probe.html) → 손 관통 0 · 칼날/활시위 방향 일치.
 *        · 활  : Ax_Aim_Recoil(발사 자세)에서 위 다리(+Y)→세계 위, 화살 진행 방향 d=(0.61,0,0.79)→세계 정면(+Z)
 *        · 지팡이: Mg_Idle 에서 수정 머리(+Y)→세계 위, 머리 앞면(-Z)→세계 정면
 *        · 단검(오른손): Rg_Dagger_Stab 찌르기 순간 검끝(+Y)→세계 정면, 칼날 평면 법선(+Z)→세계 위
 *        · 단검(왼손): Rg_Dagger_Stab 왼손 찌르기 순간 검끝(+Y)→세계 정면 (좌우 대칭)
 *      - 검증: 본편 실화면 시트(act1-3jobs-gear-visual-sheet.png) · 마법 투사체(act1-mage-projectile-v2.png)
 *
 *  · 활시위/무기 발광은 기존 glb_toolkit v2.4 attachWeaponFX(act1_combat.js #24/#28)가 그대로 붙는다 —
 *    rig.weaponRoot() 가 직업 무기 루트를 돌려주도록 이 모듈이 감싼다(전사는 기존 장검 루트).
 *  · 전사(warrior) 경로는 완전히 기존 그대로다: setClassStyle('warrior') 은 기본값 복원만, classGearMode off.
 * ========================================================================== */
(function () {
  'use strict';
  var THREE = window.THREE;
  if (!THREE) return;

  var VERSION = '1.2.0-act1';
  /* 경로 기준 — 본편은 act1.html 기준 './' · QA 뷰어(qa/*.html)는 window.Act1ClassGearVisualBase='../' 로 바꿔 쓴다 */
  var BASE = (typeof window !== 'undefined' && window.Act1ClassGearVisualBase) ? window.Act1ClassGearVisualBase : './';

  /* ── 무기 모델 카탈로그 — 실제 .glb 가 있는 이름만. mount = 부착 규격 키 ──
   * #88⑧ (2026-12-29) — 장착 무기 종류별 실제 .glb 매칭 확장: 검·도끼·대검·창·미늘창·망치·철퇴·석궁·마법서까지
   *  전사도 대표 한손검(wpn-longsword · 유품)만 기존 내장 장검 경로를 쓰고 나머지는 이 모듈이 실제 모델을 단다. */
  var MODELS = {
    'wpn-longsword':  { path: 'assets/models/weapons/wpn-longsword-sf3d.glb',  mount: 'sword',    label: '장검' },
    'wpn-mace':       { path: 'assets/models/weapons/wpn-mace-sf3d.glb',       mount: 'sword',    label: '철퇴' },
    'wpn-battleaxe':  { path: 'assets/models/weapons/wpn-battleaxe-sf3d.glb',  mount: 'twohand',  label: '전투 도끼' },
    'wpn-greatsword': { path: 'assets/models/weapons/wpn-greatsword-sf3d.glb', mount: 'twohand',  label: '대검' },
    'wpn-halberd':    { path: 'assets/models/weapons/wpn-halberd-sf3d.glb',    mount: 'twohand',  label: '미늘창' },
    'wpn-spear':      { path: 'assets/models/weapons/wpn-spear-sf3d.glb',      mount: 'twohand',  label: '창' },
    'wpn-warhammer':  { path: 'assets/models/weapons/wpn-warhammer-sf3d.glb',  mount: 'twohand',  label: '전쟁 망치' },
    'wpn-bow':        { path: 'assets/models/weapons/wpn-bow-sf3d.glb',        mount: 'bow',      label: '단궁' },
    'wpn-crossbow':   { path: 'assets/models/weapons/wpn-crossbow-sf3d.glb',   mount: 'crossbow', label: '석궁' },
    'wpn-staff':      { path: 'assets/models/weapons/wpn-staff-sf3d.glb',      mount: 'staff',    label: '대지팡이' },
    'wpn-wand':       { path: 'assets/models/weapons/wpn-wand-sf3d.glb',       mount: 'wand',     label: '완드' },
    'wpn-grimoire':   { path: 'assets/models/weapons/wpn-grimoire-sf3d.glb',   mount: 'grimoire', label: '마법서' },
    'wpn-dagger':     { path: 'assets/models/weapons/wpn-dagger-sf3d.glb',     mount: 'dagger',   label: '단검' }
  };

  /* ── 직업별 시작 무기(유품) 모델 = 가방 실사 아이콘(HEIRLOOM_GLB)과 1:1 ── */
  var HEIRLOOM_GLB = { warrior: 'wpn-longsword', ranger: 'wpn-bow', mage: 'wpn-staff', rogue: 'wpn-dagger' };

  /* ── 부착 규격 — socket(그립 중심 → 원점) · pos(그립 피벗 = 손바닥 중심, 손 본 로컬) · cols(모델 X·Y·Z → 손 본 로컬) · scale(실척 m) ──
   *  2026-12-28 (박지훈 님 "장비가 손에서 떨어져있다") — 종전 3직업 무기는 pos 없이 손 본 원점(손목 관절)에
   *  붙어 손바닥 중심에서 ≈10cm 떨어짐. 전사 장검(SWORD_MOUNT.pos)과 같은 '손바닥 중심' 피벗을 쓴다:
   *  오른손 = (0.010, 0.100, 0.012) · 왼손 = X 미러 (−0.010, 0.100, 0.012) [손가락 +Y · 엄지 +Z].
   *  활 socket 부호 정정: 활 중앙(리스)의 모델 좌표는 (+0.0235, 0, +0.0350) → 원점으로 옮기려면 음수 이동.
   *  cols 는 qa/class_gear_mount_probe.html 계측(Mixamo 클립 실자세)으로 역산한 직교행렬이다. */
  var MOUNTS = {
    /* 한손 검·철퇴 — 전사 내장 장검(SWORD_MOUNT)과 같은 손바닥 그립 규격. socket Y = 0.5 − 0.12(그립 12%)
     *  (모델은 장축 +Y −0.5..+0.5 · 칼끝 +Y 로 정규화된 SF3D .glb — buildWeaponRoot 가 inner.position=socket 만큼 이동) */
    sword: {
      bone: 'DEF-hand.R', socket: [0.0021, 0.3820, 0.0296], pos: [0.010, 0.100, 0.012], scale: 1.06,
      cols: [[0, -1, 0], [0, 0, 1], [-1, 0, 0]]
    },
    /* 양손 대검·도끼·창·미늘창·망치 — Gs_Idle 실자세에서 오른손→왼손 축 = 칼끝(+Y), 평면 법선(+Z) = 좌우 월드 X
     *  (qa/class_gear_mount_probe.html · Gs_Idle t=0.5 실측 역산 · 그립 20% 지점) */
    twohand: {
      bone: 'DEF-hand.R', socket: [0.0, 0.3000, 0.0], pos: [0.010, 0.100, 0.012], scale: 1.0,
      cols: [[-0.4906, -0.7194, 0.4917], [0.7120, -0.0056, 0.7022], [-0.5024, 0.6946, 0.5150]]
    },
    /* 석궁 — 왼손(Ax_Aim_Recoil 실자세): 개머리판(+Y)→정면(+Z) · 활대(+X)→좌우(X) · 두께(+Z)→위(+Y) */
    crossbow: {
      bone: 'DEF-hand.L', socket: [0.0, 0.2200, 0.0], pos: [-0.010, 0.100, 0.012], scale: 0.95,
      cols: [[-0.9196, -0.2606, -0.294], [-0.2121, 0.9592, -0.1868], [0.3307, -0.1094, -0.9374]]
    },
    /* 마법서 — 완드와 같은 오른손 그립 규격(장축 +Y = 책 등 높이) · 소형 스케일 */
    grimoire: {
      bone: 'DEF-hand.R', socket: [0.0, 0.2800, 0.0], pos: [0.010, 0.100, 0.012], scale: 0.42,
      cols: [[0.5891, 0.6628, 0.4622], [0.4461, -0.7437, 0.4979], [0.6738, -0.0871, -0.7338]]
    },
    bow: {
      bone: 'DEF-hand.L', socket: [-0.0235, 0.000, -0.0350], pos: [-0.010, 0.100, 0.012], scale: 1.35,
      cols: [[-0.9046, 0.3729, -0.2064], [-0.2730, -0.1351, 0.9525], [0.3273, 0.9180, 0.2241]]
    },
    staff: {
      bone: 'DEF-hand.R', socket: [-0.0010, 0.0300, 0.0360], pos: [0.010, 0.100, 0.012], scale: 1.60,
      cols: [[0.5891, 0.6628, 0.4622], [0.4461, -0.7437, 0.4979], [0.6738, -0.0871, -0.7338]]
    },
    wand: {
      bone: 'DEF-hand.R', socket: [-0.0010, 0.0300, 0.0360], pos: [0.010, 0.100, 0.012], scale: 0.85,
      cols: [[0.5891, 0.6628, 0.4622], [0.4461, -0.7437, 0.4979], [0.6738, -0.0871, -0.7338]]
    },
    daggerR: {
      bone: 'DEF-hand.R', socket: [-0.0010, 0.3200, 0.0120], pos: [0.010, 0.100, 0.012], scale: 0.52,
      cols: [[0.8663, -0.0829, 0.4927], [0.2452, 0.9297, -0.2748], [-0.4352, 0.3589, 0.8257]]
    },
    daggerL: {
      bone: 'DEF-hand.L', socket: [-0.0010, 0.3200, 0.0120], pos: [-0.010, 0.100, 0.012], scale: 0.52,
      cols: [[0.5040, 0.7433, 0.4398], [0.1240, 0.4417, -0.8886], [-0.8548, 0.5024, 0.1304]]
    },
    quiver: {
      /* 궁수 등 화살통 — 척추(등)에 대각선으로 세운다. 그립 개념이 아니라 몸통 중심을 원점으로 옮긴다. */
      bone: 'DEF-spine.003', socket: [0.0116, -0.0095, 0.0435], scale: 0.56,
      pos: [-0.1630, -0.0457, -0.0743],
      cols: [[0.7261, -0.0326, -0.6868], [-0.1790, 0.9555, -0.2347], [0.6638, 0.2933, 0.6880]]
    }
  };
  var QUIVER = { model: 'b21-quiver-leather', path: 'assets/models/batch21/b21-quiver-leather-sf3d.glb' };

  /* ── 직업별 색 팔레트 — ACT1.CLASSES(cloak · cloth · trim)에서 파생. textile = [base, dark, light, weaveAlpha] ── */
  var STYLES = {
    warrior: null,   /* 전사 = 기존 그대로(회귀 0) */
    ranger: {
      id: 'ranger',
      capeOut: ['#2e4527', '#12200e', '#5d7f3e', 0.14], capeIn: ['#1a2114', '#0c100a', '#2a3520', 0.12], capeRim: '#141a10',
      linen: '#7db34d', shawl: '#b2d488', wool: '#cfe3b4', boots: '#efe6d4', lace: '#2f2a1c'
    },
    mage: {
      id: 'mage',
      capeOut: ['#29335a', '#10152c', '#4a5c9a', 0.14], capeIn: ['#161b30', '#0a0d1a', '#242c48', 0.12], capeRim: '#111527',
      linen: '#5f7fd8', shawl: '#8ea6ee', wool: '#b6c4ee', boots: '#dfe3f2', lace: '#1d2338'
    },
    rogue: {
      id: 'rogue',
      capeOut: ['#2f2328', '#130c0f', '#48353b', 0.14], capeIn: ['#191214', '#0a0708', '#261b1e', 0.12], capeRim: '#110c0d',
      linen: '#5d5661', shawl: '#4c4650', wool: '#8a8490', boots: '#a99c92', lace: '#171214'
    }
  };

  /* ── 모델 로드(전역 1회 템플릿 캐시 → 리그마다 복제) ── */
  var TPL = {};
  function loadTemplate(path, cb) {
    var e = TPL[path];
    if (e && e.scene) { cb(e.scene); return; }
    if (e && e.loading) { e.waiters.push(cb); return; }
    e = TPL[path] = { loading: true, waiters: [cb], scene: null, error: null };
    try {
      new THREE.GLTFLoader().load(BASE + path, function (gltf) {
        e.loading = false; e.scene = gltf.scene;
        var ws = e.waiters.splice(0);
        for (var i = 0; i < ws.length; i++) { try { ws[i](e.scene); } catch (err) {} }
      }, undefined, function (err) {
        e.loading = false; e.error = String((err && (err.message || err.type)) || err);
        e.waiters.length = 0;
      });
    } catch (err2) { e.loading = false; e.error = String((err2 && err2.message) || err2); e.waiters.length = 0; }
  }

  function cloneTemplate(tpl) {
    var c = tpl.clone(true);
    return c;
  }

  function findBone(rig, name) {
    if (!rig || !rig.group) return null;
    var plain = String(name).replace(/\./g, ''), found = null;
    rig.group.traverse(function (o) { if (!found && o.isBone && (o.name === name || o.name === plain)) found = o; });
    return found;
  }

  function studioEnv(rig) {
    try { if (rig.weaponEnvMap) return rig.weaponEnvMap(); } catch (e) {}
    return null;
  }

  /** 규격(mount) + 템플릿(gltf scene) → 손 본에 붙일 루트(전사 SWORD_MOUNT 의 buildWeaponRoot 와 같은 규약) */
  function buildMountedRoot(mount, tpl, rig, name) {
    var root = new THREE.Group();
    root.matrixAutoUpdate = false;
    var inner = cloneTemplate(tpl);
    inner.position.set(mount.socket[0], mount.socket[1], mount.socket[2]);
    root.add(inner);
    var R = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(mount.cols[0][0], mount.cols[0][1], mount.cols[0][2]),
      new THREE.Vector3(mount.cols[1][0], mount.cols[1][1], mount.cols[1][2]),
      new THREE.Vector3(mount.cols[2][0], mount.cols[2][1], mount.cols[2][2]));
    var S = mount.scale || 1;
    var p = mount.pos || [0, 0, 0];
    root.matrix.compose(new THREE.Vector3(p[0], p[1], p[2]), new THREE.Quaternion().setFromRotationMatrix(R), new THREE.Vector3(S, S, S));
    root.name = name || 'classGear';
    var env = studioEnv(rig);
    inner.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      for (var i = 0; i < mats.length; i++) {
        var m = mats[i]; if (!m) continue;
        m.roughness = Math.max(m.roughness === undefined ? 0.4 : m.roughness, 0.36);
        m.metalness = Math.min(m.metalness === undefined ? 0.5 : m.metalness, 0.72);
        if (m.map) { m.map.anisotropy = 4; m.map.needsUpdate = true; }
        if (m.normalMap) { m.normalMap.needsUpdate = true; }
        if (env) { m.envMap = env; m.envMapIntensity = 0.8; }
        m.needsUpdate = true;
      }
    });
    return root;
  }

  /* ── 게임 상태 읽기(단일 진실 원천 = A1.S) ── */
  function gameState() {
    var A = window.A1;
    if (!A || !A.S) return null;
    var S = A.S, eq = S.equipped || {};
    return { classId: S.classId || 'warrior', weapon: eq.weapon || null, offhand: eq.offhand || null, cape: eq.cape || null, heirloomStage: (S.heirloom && S.heirloom.stage) || (eq.weapon && eq.weapon.stage) || 0 };
  }

  var RULES_CACHE = null;
  function rules() {
    if (RULES_CACHE) return RULES_CACHE;
    try { if (window.A1 && typeof window.A1.weaponRules === 'function') RULES_CACHE = window.A1.weaponRules(); } catch (e) {}
    return RULES_CACHE;
  }

  /** 직업 + 장착 무기 → 모션 팩용 spd(무기 규칙의 spd) — act1_combat weaponRuleNow().spd 와 같은 결과 */
  function weaponSpdNow(st) {
    if (!st) return '';
    var R = rules(), cls = st.classId, w = st.weapon;
    var HEIR = { warrior: 'one_hand_sword', mage: 'staff', rogue: 'twin_dagger', ranger: 'bow' };
    var key = null;
    if (w) {
      if (w.weaponClass && R && R.rules && R.rules[w.weaponClass]) key = w.weaponClass;
      else if (w.kind === 'heirloom') key = HEIR[cls] || 'one_hand_sword';
      else if (w.glb && R && R.classByGlb && R.classByGlb[w.glb]) key = R.classByGlb[w.glb];
      else if (w.id && R && R.rules && R.rules[w.id]) key = w.id;
    }
    if (!key) key = HEIR[cls] || 'one_hand_sword';
    return (R && R.rules && R.rules[key] && R.rules[key].spd) || '';
  }

  /** 장착 무기 아이템 → 표시할 무기 모델 키(없으면 null = 빈 손) — #88⑧ 전 직업 장착 무기 .glb 1:1 매칭 */
  function weaponModelFor(st) {
    if (!st || !st.weapon) return null;
    var w = st.weapon;
    if (w.glb && MODELS[w.glb]) return w.glb;
    if (w.kind === 'heirloom') return HEIRLOOM_GLB[st.classId] || null;
    return HEIRLOOM_GLB[st.classId] || null;
  }
  /** 전사가 내장 장검 경로(기존 그대로)를 쓰는지 — 무기 없음/유품/장검일 때만 true, 다른 무기(도끼·대검·철퇴 등)는 class gear 경로 */
  function warriorUsesBuiltin(st) {
    if (!st || st.classId !== 'warrior') return false;
    var m = weaponModelFor(st);
    return !m || m === 'wpn-longsword';
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 리그 인스턴스 1개 부착 — 본편 주인공 · 가방 미리보기 · 캐릭터 창 미리보기 공통
   * ══════════════════════════════════════════════════════════════════════════ */
  /* ── 2026-12-28 (박지훈 님 "허리에차라" · "활은 등에") — 안전 구역 비전투 수납 규격 (rest 히어로 공간: +X 왼쪽 · +Y 위 · +Z 정면)
   *  궁수 활 = 등(화살통 옆 사선 · 화살통과 같은 DEF-spine.003 기준이라 상대 위치 고정) · 마법사 지팡이·완드 = 등 사선 ·
   *  도적 쌍단검 = 좌·우 허리 대칭(DEF-spine.001).  등 수납(cape:true)은 망토를 입으면 망토 시뮬을 따라 망토 바깥에 얹힌다.
   *  실제 reparent·행렬 갱신은 act1_hero_mixamo.js updateSheath 가 하고, 여기서는 루트를 등록만 한다.
   *  캐릭터 창·가방 3D 미리보기 리그는 A1.player.heroRig 가 아니므로 수납하지 않는다(장비 확인용 손 장착 유지). */
  var SHEATH_SPECS = {};
  function sheathDefs(rig) {
    return {
      sword:   { bone: 'DEF-spine.001', cape: false, p: [0.225, 1.055, 0.110], tip: [0.31, -0.80, -0.52], nrm: [1.0, 0.0, 0.10], uModel: [0, 1, 0], nModel: [0, 0, 1], scale: MOUNTS.sword.scale },
      twohand: { bone: 'DEF-spine.003', cape: true,  p: rig.sheathBackPoint(0.070, 0.240, 0.085), tip: [-0.515, -0.8529, -0.0856], nrm: [0.0, 0.0998, -0.995], uModel: [0, 1, 0], nModel: [0, 0, 1], scale: MOUNTS.twohand.scale },
      crossbow: { bone: 'DEF-spine.003', cape: true, p: rig.sheathBackPoint(0.100, 0.300, 0.085), tip: [-0.2756, 0.9565, 0.096], nrm: [0.0, 0.0998, -0.995], uModel: [0, 1, 0], nModel: [-0.757, 0, 0.653], scale: MOUNTS.crossbow.scale },
      grimoire: { bone: 'DEF-spine.003', cape: true, p: rig.sheathBackPoint(0.020, 0.260, 0.100), tip: [0.4226, 0.9018, 0.0905], nrm: [0.0, 0.0998, -0.995], uModel: [0, 1, 0], nModel: [0, 0, 1], scale: MOUNTS.grimoire.scale },
      bow:     { bone: 'DEF-spine.003', cape: true,  p: rig.sheathBackPoint(0.100, 0.300, 0.085), tip: [-0.2756, 0.9565, 0.096], nrm: [0.0, 0.0998, -0.995], uModel: [0, 1, 0], nModel: [-0.757, 0, 0.653], scale: MOUNTS.bow.scale },
      staff:   { bone: 'DEF-spine.003', cape: true,  p: rig.sheathBackPoint(0.020, 0.260, 0.100), tip: [0.4226, 0.9018, 0.0905], nrm: [0.0, 0.0998, -0.995], uModel: [0, 1, 0], nModel: [0, 0, 1], scale: MOUNTS.staff.scale },
      wand:    { bone: 'DEF-spine.003', cape: true,  p: rig.sheathBackPoint(0.020, 0.260, 0.100), tip: [0.4226, 0.9018, 0.0905], nrm: [0.0, 0.0998, -0.995], uModel: [0, 1, 0], nModel: [0, 0, 1], scale: MOUNTS.wand.scale },
      daggerL: { bone: 'DEF-spine.001', cape: false, p: [0.222, 1.060, 0.120], tip: [0.30, -0.80, -0.52], nrm: [1.0, 0.0, 0.10],  uModel: [0, 1, 0], nModel: [0, 0, 1], scale: MOUNTS.daggerL.scale },
      daggerR: { bone: 'DEF-spine.001', cape: false, p: [-0.222, 1.060, 0.120], tip: [-0.30, -0.80, -0.52], nrm: [-1.0, 0.0, 0.10], uModel: [0, 1, 0], nModel: [0, 0, 1], scale: MOUNTS.daggerR.scale }
    };
  }
  function ensureSheathSpecs(rig) {
    if (typeof rig.sheathSpec !== 'function' || typeof rig.sheathBackPoint !== 'function') return;
    if (!SHEATH_SPECS.__rig) { SHEATH_SPECS.__rig = rig; }
    var defs = sheathDefs(rig);
    Object.keys(defs).forEach(function (k) { if (!SHEATH_SPECS[k]) { var d = defs[k]; SHEATH_SPECS[k] = rig.sheathSpec(d, d.scale, d.uModel, d.nModel); } });
  }
  /** QA — 수납 규격 임시 변경(실측 튜닝용). key: bow|staff|wand|daggerL|daggerR */
  function qaSheathSpec(key, def) {
    var rig = SHEATH_SPECS.__rig; if (!rig || !def) return null;
    var base = sheathDefs(rig)[key] || {};
    var d = Object.assign({}, base, def);
    SHEATH_SPECS[key] = rig.sheathSpec(d, d.scale, d.uModel, d.nModel);
    return SHEATH_SPECS[key];
  }

  var INSTANCES = [];

  function attach(rig) {
    if (!rig || rig.__classGear) return rig && rig.__classGear;
    var G = {
      rig: rig, version: VERSION,
      sig: '', activeClass: 'warrior', modeSet: null, styleSet: null,
      weaponKey: null, weaponModel: null, roots: {}, pending: {}, shownRoot: null, quiverOn: false,
      useClassGear: false, shieldHidden: null,
      loads: {}, errors: [], attaches: 0, applied: 0, lastSyncAt: 0, frames: 0
    };
    INSTANCES.push(G);

    /* ── 직업 모션을 '먼저' 붙인 뒤 래퍼를 감싼다 — 아래 orig.update 가 직업 모션 래퍼를 가리켜야
     *    매 프레임 직업/무기 확인 → 팩 전환(tryApply)이 돈다. (순서가 바뀌면 직업 모션이 영영 전환되지 않는다) ── */
    if (window.Act1ClassMotion && typeof window.Act1ClassMotion.attach === 'function' && !rig.__classMotion) {
      try {
        window.Act1ClassMotion.attach(rig, {
          getClassId: function () { var s = gameState(); return s ? s.classId : 'warrior'; },
          getWeaponSpd: function () { return weaponSpdNow(gameState()); }
        });
      } catch (e) { G.errors.push('classMotion: ' + String((e && e.message) || e)); }
    }

    var orig = {
      setEquipment: rig.setEquipment, update: rig.update, weaponRoot: rig.weaponRoot
    };

    ensureSheathSpecs(rig);
    function sheathProvider(mountKey) {
      if (!mountKey || !SHEATH_SPECS[mountKey]) return null;
      return function () { return SHEATH_SPECS[mountKey]; };
    }

    function ensureRoot(kind, modelKey, mountKey) {
      /* kind: 'main' | 'off' | 'quiver' */
      var id = kind + ':' + modelKey + ':' + mountKey;
      if (G.roots[id] && G.roots[id].parent) return G.roots[id];
      var mk = MODELS[modelKey] || null;
      var path = mk ? mk.path : (modelKey === QUIVER.model ? QUIVER.path : null);
      if (!path) return null;
      var mount = MOUNTS[mountKey || (mk && mk.mount)];
      if (!mount) return null;
      loadTemplate(path, function (tpl) {
        if (G.roots[id] && G.roots[id].parent) { applyNow(G, true); return; }
        var bone = findBone(rig, mount.bone);
        if (!bone) {
          /* 리그 본이 아직 없음(모델 로드 전) — 준비되면 update 래퍼가 다시 시도(진짜 누락만 오류로 남긴다) */
          G.pending[id] = { kind: kind, modelKey: modelKey, mountKey: mountKey };
          if (rig.ready) G.errors.push('socket missing: ' + mount.bone);
          return;
        }
        delete G.pending[id];
        var root = buildMountedRoot(mount, tpl, rig, 'classGear-' + kind + '-' + modelKey);
        root.visible = false;
        bone.add(root);
        G.roots[id] = root;
        G.attaches++;
        /* 2026-12-28 안전 구역 수납 등록 — 활·지팡이·완드 = 등, 쌍단검 = 좌·우 허리 (발도 시 원래 손 그립 행렬 그대로 복원) */
        var sp = sheathProvider(mountKey);
        if (sp && typeof rig.registerSheathRoot === 'function') {
          try { rig.registerSheathRoot(root, { key: mountKey, getSpec: sp }); } catch (e) {}
        }
        applyNow(G, true);
      });
      var e = TPL[path];
      if (e && e.error) G.errors.push('load ' + path + ': ' + e.error);
      return null;
    }

    function hideAll(exceptId) {
      for (var k in G.roots) if (G.roots[k] && k !== exceptId) G.roots[k].visible = false;
    }

    function applyNow(G, force) {
      var st = gameState();
      if (!st) return;
      var cls = st.classId;
      var modelKey = weaponModelFor(st);
      var sig = [cls, st.weapon ? ((st.weapon.kind || '') + ':' + (st.weapon.id || '') + ':' + (st.weapon.glb || '') + ':' + (st.heirloomStage || 0)) : '-', st.cape ? 'c' : '-'].join('|');
      if (!force && sig === G.sig) return;
      G.sig = sig; G.activeClass = cls; G.applied++; G.lastSyncAt = Date.now();

      /* 전사 + 대표 장검(유품) — 기존 내장 장검 경로 그대로 (개입 0) */
      if (warriorUsesBuiltin(st)) {
        if (G.modeSet !== false) { if (rig.setClassGearMode) rig.setClassGearMode(false); G.modeSet = false; }
        if (G.shieldHidden !== false) { if (rig.setShieldHidden) rig.setShieldHidden(false); G.shieldHidden = false; }
        if (G.styleSet !== 'warrior') { if (rig.setClassStyle) rig.setClassStyle(null); G.styleSet = 'warrior'; }
        hideAll(null); G.shownRoot = null; G.weaponKey = null; G.weaponModel = null; G.quiverOn = false; G.useClassGear = false;
        return;
      }

      /* 타 직업 · 전사 대체 무기 — 내장 장검 숨김 + (타 직업만) 직업 팔레트 + 실제 장착 무기 .glb */
      G.useClassGear = true;
      if (G.modeSet !== true) { if (rig.setClassGearMode) rig.setClassGearMode(true); G.modeSet = true; }
      var hideShield = (cls !== 'warrior');
      if (G.shieldHidden !== hideShield) { if (rig.setShieldHidden) rig.setShieldHidden(hideShield); G.shieldHidden = hideShield; }
      var style = STYLES[cls] || null;
      if (style && G.styleSet !== cls) { if (rig.setClassStyle) rig.setClassStyle(style); G.styleSet = cls; }
      if (!style && G.styleSet !== 'warrior') { if (rig.setClassStyle) rig.setClassStyle(null); G.styleSet = 'warrior'; }

      var mk = modelKey && MODELS[modelKey];
      var mainId = null, offId = null;
      if (mk && st.weapon) {
        if (mk.mount === 'dagger') {
          /* 도적 쌍단검 — 양손 분리 장착 (오른손·왼손 각각 다른 부착 행렬) */
          mainId = 'main:' + modelKey + ':daggerR'; ensureRoot('main', modelKey, 'daggerR');
          offId = 'off:' + modelKey + ':daggerL'; ensureRoot('off', modelKey, 'daggerL');
        } else {
          mainId = 'main:' + modelKey + ':' + mk.mount; ensureRoot('main', modelKey, mk.mount);
        }
      }
      hideAll(null);
      var mainRoot = mainId ? G.roots[mainId] : null;
      var offRoot = offId ? G.roots[offId] : null;
      if (mainRoot) { mainRoot.visible = true; }
      if (offRoot) { offRoot.visible = true; }
      G.shownRoot = mainRoot || null;
      G.weaponKey = modelKey || null; G.weaponModel = modelKey || null;

      /* 궁수 화살통 — 직업 외형 파츠. 망토를 입으면 겹침 방지로 접는다. */
      var wantQuiver = (cls === 'ranger') && !st.cape;
      if (wantQuiver) {
        var qId = 'quiver:' + QUIVER.model + ':quiver';
        ensureRoot('quiver', QUIVER.model, 'quiver');
        var qr = G.roots[qId];
        if (qr) qr.visible = true;
        G.quiverOn = !!(qr && qr.visible);
      } else G.quiverOn = false;
      if (!wantQuiver) { var qk = 'quiver:' + QUIVER.model + ':quiver'; if (G.roots[qk]) G.roots[qk].visible = false; }
    }

    /* ── 래퍼: 장비 변경 시점 + 매 프레임 시그니처 확인(장착·강화 즉시 반영) ── */
    if (orig.setEquipment) rig.setEquipment = function (eq) {
      var r = orig.setEquipment.apply(this, arguments);
      try { applyNow(G, false); } catch (e) {}
      return r;
    };
    rig.update = function (dt) {
      G.frames++;
      try {
        applyNow(G, false);
        /* 본 준비 전에 끝난 모델 로드는 리그가 ready 된 뒤 다시 붙인다 */
        if (rig.ready) { for (var pid in G.pending) { if (G.pending[pid] && !(G.roots[pid] && G.roots[pid].parent)) ensureRoot(G.pending[pid].kind, G.pending[pid].modelKey, G.pending[pid].mountKey); } }
      } catch (e2) {}
      return orig.update.apply(this, arguments);
    };
    if (orig.weaponRoot) rig.weaponRoot = function () {
      if (rig.isWeaponSheathed && rig.isWeaponSheathed()) return null;   /* 수납 중 = FX 대상 없음(발도하면 다시 부착) */
      if (G.useClassGear) return G.shownRoot || null;
      return orig.weaponRoot.call(rig);
    };
    /* QA/장비 상태용 루트 정보 — 직업 무기 루트(본 → DEF-handL 등)를 그대로 보고 */
    rig.weaponRootInfo = function () {
      var r = rig.weaponRoot ? rig.weaponRoot() : null;
      return r ? { name: r.name || null, parent: r.parent ? r.parent.name || null : null, visible: !!r.visible, children: r.children ? r.children.length : 0 } : null;
    };

    G.refresh = function () { try { applyNow(G, true); } catch (e) {} return G.sig; };
    G.state = function () {
      var vis = 0, list = [];
      for (var k in G.roots) { var r = G.roots[k]; list.push({ id: k, visible: !!(r && r.visible), parent: r && r.parent ? r.parent.name : null, inScene: !!(r && r.parent) }); if (r && r.visible) vis++; }
      return {
        version: VERSION, attached: true, activeClass: G.activeClass, sig: G.sig, weaponKey: G.weaponKey, quiverOn: G.quiverOn,
        modeSet: G.modeSet, styleSet: G.styleSet, useClassGear: !!G.useClassGear, visibleRoots: vis, roots: list, attaches: G.attaches, applied: G.applied, frames: G.frames, pending: Object.keys(G.pending || {}).length,
        shownRoot: G.shownRoot ? { name: G.shownRoot.name, parent: G.shownRoot.parent ? G.shownRoot.parent.name : null, visible: !!G.shownRoot.visible } : null,
        sheath: rig.sheathState ? rig.sheathState() : null,
        errors: G.errors.slice()
      };
    };
    rig.classGear = G;
    rig.__classGear = G;
    return G;
  }

  function state() {
    return { version: VERSION, attached: INSTANCES.length, instances: INSTANCES.map(function (G) { return G.state(); }) };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * Act1HeroMixamo.create 래핑 — 만들어지는 모든 리그(본편 · 가방 · 캐릭터 창)에 자동 부착
   * ══════════════════════════════════════════════════════════════════════════ */
  function hookCreate() {
    var HM = window.Act1HeroMixamo;
    if (!HM || typeof HM.create !== 'function' || HM.__classGearHooked) return;
    var origCreate = HM.create;
    HM.create = function (opts) {
      var rig = origCreate.apply(this, arguments);
      try { attach(rig); } catch (e) { /* 리그 시각화 실패는 본편을 막지 않는다 */ }
      return rig;
    };
    HM.__classGearHooked = true;
  }
  hookCreate();

  window.Act1ClassGearVisual = {
    VERSION: VERSION, MODELS: MODELS, MOUNTS: MOUNTS, STYLES: STYLES, HEIRLOOM_GLB: HEIRLOOM_GLB, QUIVER: QUIVER, SHEATH_SPECS: SHEATH_SPECS, qaSheathSpec: qaSheathSpec,
    attach: attach, state: state, weaponModelFor: weaponModelFor, warriorUsesBuiltin: function () { return warriorUsesBuiltin(gameState()); }, weaponSpdNow: function () { return weaponSpdNow(gameState()); }
  };
})();
