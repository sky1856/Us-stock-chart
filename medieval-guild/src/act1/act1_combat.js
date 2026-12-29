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

  /* ── r147 ↔ r169 셰이더 청크 이름 호환 (2026-12-27 #24/#28) ──
   * glb_toolkit v2.4 attachWeaponFX 의 셰이더(three r169 모듈 · "#include <colorspace_fragment>")를
   * 본편 r147 렌더러에서 그대로 컴파일하도록 r147 THREE.ShaderChunk 에 별칭을 추가한다 (r147 = encodings_fragment). */
  (function () {
    try {
      var sc = window.THREE && window.THREE.ShaderChunk;
      if (sc && !sc.colorspace_fragment && sc.encodings_fragment) sc.colorspace_fragment = sc.encodings_fragment;
      if (sc && !sc.colorspace_pars_fragment && sc.encodings_pars_fragment) sc.colorspace_pars_fragment = sc.encodings_pars_fragment;
    } catch (e) { /* noop */ }
  })();

  var A1 = { booted: false, mode: 'indoor', _bootError: null };
  window.A1 = A1;

  /* ------------------------------------------------------------ 유틸 */
  function el(id) { return document.getElementById(id); }
  /** HUD v3(PR #806 act1_hud_v3.js) 마운트 인스턴스 — act1.html 모듈 스크립트가 window.A1Hud 로 노출 */
  function hudApi() { return (typeof window !== 'undefined' && window.A1Hud) ? window.A1Hud : null; }
  /** 1막 본편 통합 배선 브리지(PR #843·#844 6모듈) — act1_wired_bridge.js 가 window.Act1Wired 로 노출 */
  function wired() { return (typeof window !== 'undefined' && window.Act1Wired) ? window.Act1Wired : null; }
  /** #18·#58·#60 동행 강아지 · 숨은 비밀상자 · 심플 요리 모듈 — act1_dog_kitchen.js 가 window.Act1DogKitchen 로 노출 */
  function dogKit() { return (typeof window !== 'undefined' && window.Act1DogKitchen) ? window.Act1DogKitchen : null; }
  /* 2026-12-28 #74 — 단일 전투 공식(act1_combat_formula.js) · Act1Wired 브리지 경유 */
  function combatFormula() { var W = wired(); return (W && W.combatFormula) ? W.combatFormula : null; }
  var CLASS_WEAPON_TYPE = { warrior: 'one_hand_sword', mage: 'staff', rogue: 'twin_dagger', ranger: 'bow' };
  /* ══════════ 2026-12-27 확정 — 무기 분류 · 공격 사거리/각도 · 보조 슬롯 잠금 단일 기준표 ══════════
   *  · 단검/쌍검 2.2m·85° / 한손검 2.7m·115° / 양손(대검·도끼·망치·창) 3.4m·135° / 활·석궁·완드·지팡이 11~14m
   *  · 한손검+방패(이중 한손검 불가) · 완드+마법서 · 단궁+화살통 · 석궁+볼트통
   *  · 양손(대검·도끼·망치·장창·롱보우·대지팡이)은 보조 슬롯 완전 잠금 + 기본 대미지 ×1.15 보정 */
  var WEAPON_RULES = {
    dagger:         { key: 'dagger',          nameKo: '단검',     reach: 2.2,  arcDeg: 85,  ranged: false, twoHanded: false, offhand: ['shield'],    spd: 'dagger',         dmgMul: 1.00, proj: 'arrow',  heavyProj: 'pierce' },
    twin_dagger:    { key: 'twin_dagger',     nameKo: '쌍검',     reach: 2.2,  arcDeg: 85,  ranged: false, twoHanded: true,  offhand: [],            spd: 'twin_dagger',    dmgMul: 1.00, proj: 'arrow',  heavyProj: 'pierce' },
    one_hand_sword: { key: 'one_hand_sword',  nameKo: '한손검',   reach: 2.7,  arcDeg: 115, ranged: false, twoHanded: false, offhand: ['shield'],    spd: 'one_hand_sword', dmgMul: 1.00, proj: 'arcane', heavyProj: 'fireorb' },
    two_hand:       { key: 'two_hand',        nameKo: '양손 무기', reach: 3.4,  arcDeg: 135, ranged: false, twoHanded: true,  offhand: [],            spd: 'greatsword',     dmgMul: 1.15, proj: 'arcane', heavyProj: 'fireorb' },
    bow:            { key: 'bow',             nameKo: '단궁',     reach: 12.0, arcDeg: 20,  ranged: true,  twoHanded: false, offhand: ['quiver'],    spd: 'bow',            dmgMul: 1.00, proj: 'arrow',  heavyProj: 'pierce' },
    crossbow:       { key: 'crossbow',        nameKo: '석궁',     reach: 13.0, arcDeg: 18,  ranged: true,  twoHanded: false, offhand: ['bolt_case'], spd: 'bow',            dmgMul: 1.05, proj: 'arrow',  heavyProj: 'pierce' },
    wand:           { key: 'wand',            nameKo: '완드',     reach: 11.0, arcDeg: 22,  ranged: true,  twoHanded: false, offhand: ['tome'],      spd: 'wand',           dmgMul: 1.00, proj: 'arcane', heavyProj: 'fireorb' },
    staff:          { key: 'staff',           nameKo: '대지팡이', reach: 12.5, arcDeg: 22,  ranged: true,  twoHanded: true,  offhand: [],            spd: 'staff',          dmgMul: 1.12, proj: 'arcane', heavyProj: 'fireorb' }
  };
  var WEAPON_CLASS_BY_GLB = {
    'wpn-longsword': 'one_hand_sword', 'wpn-dagger': 'dagger', 'wpn-battleaxe': 'two_hand', 'wpn-spear': 'two_hand',
    'wpn-bow': 'bow', 'wpn-staff': 'staff', 'wpn-crossbow': 'crossbow', 'wpn-greatsword': 'two_hand', 'wpn-halberd': 'two_hand',
    'wpn-mace': 'one_hand_sword', 'wpn-wand': 'wand', 'wpn-warhammer': 'two_hand', 'wpn-grimoire': 'wand',
    'b15-wpn-celestial-bow': 'bow', 'b15-wpn-archangel-spear': 'two_hand', 'b15-wpn-demon-slayer': 'two_hand'
  };
  var HEIRLOOM_WEAPON_CLASS = { warrior: 'one_hand_sword', mage: 'staff', rogue: 'twin_dagger', ranger: 'bow' };
  var OFFHAND_KIND_BY_GLB = { 'wpn-shield': 'shield', 'wpn-wood-shield': 'shield', 'wpn-kite-shield': 'shield', 'b13-tome-apprentice': 'tome', 'wpn-grimoire': 'tome' };
  function weaponCategoryOf(item) {
    if (!item) return HEIRLOOM_WEAPON_CLASS[S.classId] || 'one_hand_sword';
    if (item.weaponClass && WEAPON_RULES[item.weaponClass]) return item.weaponClass;
    if (item.kind === 'heirloom') return HEIRLOOM_WEAPON_CLASS[S.classId] || 'one_hand_sword';
    if (item.glb && WEAPON_CLASS_BY_GLB[item.glb]) return WEAPON_CLASS_BY_GLB[item.glb];
    if (item.id && WEAPON_RULES[item.id]) return item.id;
    return HEIRLOOM_WEAPON_CLASS[S.classId] || 'one_hand_sword';
  }
  function weaponRuleNow() {
    var w = S.equipped && S.equipped.weapon;
    var key = weaponCategoryOf(w);
    return WEAPON_RULES[key] || WEAPON_RULES.one_hand_sword;
  }
  function offhandKindOf(item) {
    if (!item) return null;
    if (item.offhandKind) return item.offhandKind;
    if (item.glb && OFFHAND_KIND_BY_GLB[item.glb]) return OFFHAND_KIND_BY_GLB[item.glb];
    if (item.slot === 'offhand') return 'shield';
    return null;
  }
  function canEquipOffhandNow(item) {
    var rule = weaponRuleNow(), kind = offhandKindOf(item);
    if (rule.twoHanded) return { ok: false, reason: '양손 무기 — 보조 슬롯 잠금', weapon: rule.key, offhand: kind };
    if (!kind || rule.offhand.indexOf(kind) < 0) return { ok: false, reason: rule.nameKo + ' 전용 보조가 아니다', weapon: rule.key, offhand: kind };
    return { ok: true, weapon: rule.key, offhand: kind };
  }
  /* 소프트 자동 타겟팅 상태 + 발밑 타겟 링 + 적 지상 전조 */
  var AIM = { targetId: null, ring: null, ringMat: null, ringR: 0.8, last: { applied: false, reason: 'idle', targetId: null, dist: null, reach: null }, applies: 0, tries: 0, skips: 0, lastSkip: null };
  /* #47 (2026-12-28) — 공격 발동 출처 계측(버튼·키·캔버스 클릭·자동사냥). 순수 이동 중 공격 0회 검증용. */
  var ATK = { attempts: 0, fired: 0, bySource: {}, firedBySource: {}, last: null, log: [] };
  var TELE = { active: 0, seq: 0, made: 0 };
  function aimReachNow() { var r = weaponRuleNow(); return r.reach; }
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

  /* ------------------------------------------------------------ 장비(장착 슬롯) 데이터 — 2026-12-26 1탄 박지훈 님 확정
   *  · 시작: '천 상의' · '천 바지' · '천 신발' 3종을 실제 장비 아이템으로 제공·장착.
   *    (박지훈 님: "천 상의 바지 신발 제공" · "천신발도 제공하자" · "맨발이더라" · "천옷도 장비로")
   *  · 나머지 9슬롯(투구·망토·장갑·무기·보조/방패·허리띠·목걸이·반지1·반지2)은 모두 빈 슬롯(null).
   *  · 획득 규칙: 같은 슬롯이 비어 있으면 자동 장착, 이미 다른 장비가 있으면 가방에만 보관.
   *  · 가방 UI · 스탯(recalcStats) · 3D 외형(syncHeroEquipment)은 전부 S.equipped 슬롯 데이터 하나만 보고 갱신한다. */
  var EQUIP_SLOT_IDS = ['helm', 'cape', 'armor', 'pants', 'gloves', 'boots', 'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2'];
  function makeEmptyEquipped() { var e = {}; for (var ei = 0; ei < EQUIP_SLOT_IDS.length; ei++) e[EQUIP_SLOT_IDS[ei]] = null; return e; }
  var GEAR_ITEMS = {
    cloth_top: {
      id: 'cloth_top', kind: 'gear', slot: 'armor', armorMode: 'cloth', name: '천 상의', ico: 'armor', rarity: 'common', color: '#cdc1a6',
      glb: 'eq-cloth-tunic', primary: 'def', sig: '방어력 +2', tagline: '오두막에 남아 있던 무명 천으로 지은 튜닉',
      desc: '오두막에 남아 있던 무명 천으로 지은 튜닉. 장식 하나 없지만 몸을 감싸 주는 기본 상의.',
      stats: { def: 2 }, opt: [{ n: '견고한 바느질', d: '찢어져도 쉽게 풀리지 않는다.' }]
    },
    cloth_pants: {
      id: 'cloth_pants', kind: 'gear', slot: 'pants', armorMode: null, name: '천 바지', ico: 'pants', rarity: 'common', color: '#3c3a37',
      glb: 'b11-pants-cloth', primary: 'def', sig: '방어력 +1', tagline: '숯색 울 천으로 지은 기본 바지',
      desc: '숯색 울 천으로 지은 기본 바지. 거친 길을 걸어도 무릎을 지켜 준다.',
      stats: { def: 1 }, opt: [{ n: '무릎 보강', d: '거친 길에서도 무릎을 지켜 준다.' }]
    },
    cloth_boots: {
      id: 'cloth_boots', kind: 'gear', slot: 'boots', armorMode: null, name: '천 신발', ico: 'boots', rarity: 'common', color: '#5b3b25',
      glb: 'eq-cloth-boots', primary: 'def', sig: '방어력 +1', tagline: '가죽과 굵은 천을 겹쳐 감은 기본 신발',
      desc: '가죽과 굵은 천을 겹쳐 감은 발목 높이의 기본 신발. 맨발을 지켜 준다.',
      stats: { def: 1 }, opt: [{ n: '가벼운 걸음', d: '이동에 부담이 없다.' }]
    }
  };
  function itemStatText(it) {
    var s = (it && it.stats) || {}, out = [];
    if (s.atk) out.push('공격력 +' + s.atk);
    if (s.def) out.push('방어력 +' + s.def);
    if (s.hp) out.push('최대 HP +' + s.hp);
    if (s.mp) out.push('최대 MP +' + s.mp);
    if (s.crit) out.push('치명타 +' + Math.round(s.crit * 100) + '%');
    if (s.speed) out.push('이동속도 +' + s.speed);
    return out.join(' · ') || '능력치 없음';
  }

  /* ------------------------------------------------------------ 상태 */
  var S = {
    classId: 'warrior', gender: 'm', heroName: CFG.DEFAULT_HERO.name, level: 1, exp: 0, gold: 0,
    hp: 0, mp: 0, maxHp: 0, maxMp: 0, atk: 0, def: 0, crit: 0.08, critDmg: 1.5, dodge: 0, mainStatMult: 1, sheet: null, speed: 4.5,
    mats: { rustIron: 0, roughLeather: 0 },
    potions: { hp: 2, mp: 1 },
    heirloom: null,           // null | { stage: 1..5 }
    equipped: makeEmptyEquipped(),   // 슬롯 12종 → 장착 아이템 또는 null (빈 슬롯)
    backpack: [],                    // 슬롯이 이미 차서 가방에만 보관 중인 장비
    quest: CFG.QUESTS.map(function () { return { count: 0, done: false }; }),
    subQuest: CFG.SUB_QUESTS.map(function (q) { return { id: q.id, count: 0, done: false }; }),
    tracked: null,            // 명시 추적 키 'm0'|'s1' … null = 자동(QUEST_ORDER 순서 첫 미완료 주 퀘스트 → 서브)
    kills: 0, upgraded: false, letter: false,
    /* 2026-12-28 #54·#55·#56 — 여신 강림/버프 · 10단계 퀘스트 진행 플래그 · 정찰대장 보상 */
    goddess: { awakened: false, buffUntil: 0 },
    q4Accepted: false, q6Accepted: false, pillarNotice: false, act1Done: false,
    storyClue: null, skillBooks: [], bossReward: null,
    zone: 'cabin', zoneName: '외진 오두막',
    dead: false, deadT: 0,
    frames: 0, fps: 60
  };
  A1.S = S;
  S.equipped.armor = GEAR_ITEMS.cloth_top;       // 초기 지급: 천 상의 · 천 바지 · 천 신발 3종만 장착 (나머지 9슬롯 빈 슬롯)
  S.equipped.pants = GEAR_ITEMS.cloth_pants;
  S.equipped.boots = GEAR_ITEMS.cloth_boots;
  /* ── 2026-12-26 1막 3단계 스토리 ↔ 스킬 해금 (박지훈 님 확정) ──
   *  ① 오두막 참나무 상자 → 아버지의 유품(무기) 획득·자동 장착 → 큰 원(기본 공격) 활성화
   *  ② 촌장집 촌장님 → 아버지의 기본 기술서 수령 → 9시 주력 스킬 해금·자동 등록
   *  ③ 광장 성소 여신 초코(13.5초 강림 시네마) → 《여신의 등불》1단계(꺼져가는 불씨) → 12시 필살기(등불 각성기) 점화·해금 */
  /* #88⑨ (2026-12-29) — skill2 추가: 11시 주력 2 는 처음부터 열려 있으면 「스킬 1개 배웠는데 2개」 중복 버그였다.
   *  이제 skill1(기본 기술서) · skill2(연마 두 번째 기술서) 각각 따로 해금된다. */
  S.unlocked = { attack: false, skillBook: false, skill2: false, ult: false };
  S.relic = null;            // null | { id:'goddess_lantern', stage:1, grantedAt }
  S.ultGauge = 0;            // 0..100 — 적 타격 시 차오르는 등불 불씨
  A1.questTab = 'main';

  var player = {
    group: null, weapon: null, x: 0, z: 0, yaw: Math.PI,
    atkCd: 0, heavyCd: 0, dodgeCd: 0, skill1Cd: 0, skill2Cd: 0, dodgeT: 0, iframeT: 0,
    swingT: 0, heavyWindupT: 0, walkT: 0, hitT: 0, regenT: 0,
    combatT: 0,               // 2026-12-26: 마지막 전투 입력 후 남은 전투 태세 시간(평화 구역 직립 대기와 대비)
    pendingHits: [], afterimages: []
  };
  var mobs = [];
  var mobSeq = 0;
  var AI_CTL = null;         // PR #844 #9 enemy_ai_balance.createEnemyAI 실인스턴스(동쪽 사냥터 필드 AI)
  var AI_CTL_ENABLED = null;
  var MOUNT_UI = { group: null, proc: false, glb: null, loaded: false, loading: false, error: null, x: null, z: null, lastState: 'stabled', loc: null, chargeT: 0, chargeDx: 0, chargeDz: 1 };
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
  /* ── 2026-12-26 v4: 목책 충돌 통계 · 사운드 구역 · 몬스터 AI 밸런스 · 리스폰 가드 ── */
  var FENCE = { blocked: 0, gate: null, side: null, lastBlockedAt: null };
  var audioZoneLast = null;
  var RESPAWN_GUARD_RADIUS = (CFG.SPAWN_DELAY && CFG.SPAWN_DELAY.guardRadius) || 8.0;
  var AI = { chasers: 0, maxChasersSeen: 0, releases: 0, lastRelease: null, releasesByReason: {}, chaseStarts: 0, attacks: 0, states: {}, respawnsDeferred: 0, respawnsDone: 0, respawnLastDeferred: null };
  var SPAWN = { total: 0, relocated: 0, skipped: 0, relocatedList: [] };
  var AGG = CFG.AGGRO || { maxChasers: 3, leashDist: 11, firstAttackDelay: 0.85, calmTime: 2.6, reAggroDelay: 0.55, returnSpeedMul: 1.15, safeMargin: 0.45, byType: {} };
  var _occP = null;

  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-28 박지훈 님 확정 (#64) — 타격감 · 이펙트 · 음향 업그레이드
   *  · 화면 흔들림(screen shake) = 0! · 카메라 완전 고정(줌 펀치도 없음)
   *  · 찰나 역경직(hit-stop): 약타 30ms · 강타/스킬 50ms · 치명타 60ms · 필살기 70ms
   *  · 맞은 몹만 hit wobble(0.12s 미세 떨림 + 찌그러짐 + 타격 방향 반동 + 짧은 흰 플래시)
   *  · 방향성 검기 궤적(ShaderMaterial 크레센트) + 속성별 충격파 링/파편(불꽃·서리·번개·독기·성광·강철)
   *  · 치명타 금색 데미지 팝업 · 3단 타격음(whoosh → thud → clang) + 연타 피치 변주 + 무기/속성별 합성
   *  + 적 타격 시 0 → 100% 등불 불씨 게이지 → 12시 필살기 《등불 심판의 낙하》 광역 폭발
   * ══════════════════════════════════════════════════════════════════════════ */
  var HF = {
    /* #88-g (2026-12-29) — 역경작 상향: 약타 36ms · 강타/스킬 60ms · 치명타 72ms · 필살기 88ms (화면 흔들림은 0 유지) */
    hitstop: { light: 0.036, heavy: 0.060, skill: 0.060, crit: 0.072, ult: 0.088 },
    flashMs: 90, critMul: 1.5,
    hits: 0, crits: 0, ults: 0, flashes: 0, lastHitstopMs: 0, lastHit: null,
    hitstopEvents: 0, slowFrames: 0, lastHitstop: null, lastFlash: null,
    slashes: 0, shockwaves: 0, particles: 0, sparkBursts: 0, lastVfx: null, vfxByElement: {},
    wobbles: 0, lastWobble: null,
    sfx: { counts: {}, last: null, total: 0, stages: { whoosh: 0, thud: 0, clang: 0 }, byFamily: {}, byElement: {}, detail: {}, lastDetail: null, combo: 0, pitchLog: [] },
    shakeCount: 0, lastShakeAmp: 0, zoomCount: 0, lastZoomAmt: 0,
    gauge: { max: 100, gain: { light: 9, heavy: 15, skill: 12, critBonus: 4 }, lastGain: 0, lastSpend: 0, fills: 0 }
  };
  var SHAKE = { t: 0, dur: 0, amp: 0, dx: 0, dz: 0 };   /* #64 — 화면 흔들림 0 고정(계약 필드만 유지) */
  var ZOOM = { t: 0, dur: 0, amt: 0 };                   /* #64 — 카메라 고정(줌 펀치 폐지) */
  var CAM_FOV = 46;

  /* ── #64 속성별 이펙트 팔레트 — 불꽃·서리·번개·독기·성광·강철 + #88⑨ 크림슨·에메랄드·바이올렛·시안·골드 (컬러풀 다층 VFX) ── */
  var ELEMENTS = {
    steel:     { key: 'steel',     nameKo: '강철', main: '#ffd98a', hot: '#fff3d6', dark: '#c98f3a', ring: '#ffcf7a', shape: 'streak', rise: 1.2, spread: 3.6, grav: 8.5 },
    fire:      { key: 'fire',      nameKo: '불꽃', main: '#ff8a3c', hot: '#ffe08a', dark: '#d83a12', ring: '#ff9a3c', shape: 'ember',  rise: 2.6, spread: 3.1, grav: 3.2 },
    frost:     { key: 'frost',     nameKo: '서리', main: '#9fd8ff', hot: '#f0fbff', dark: '#4a86d8', ring: '#8fd0ff', shape: 'shard',  rise: -0.3, spread: 4.2, grav: 6.2 },
    lightning: { key: 'lightning', nameKo: '번개', main: '#b9d2ff', hot: '#fffde0', dark: '#6678f0', ring: '#a8c8ff', shape: 'bolt',   rise: 0.7, spread: 6.4, grav: 2.0 },
    poison:    { key: 'poison',    nameKo: '독기', main: '#8fe07a', hot: '#dcff9c', dark: '#3a7a32', ring: '#7fd06a', shape: 'wisp',   rise: 0.9, spread: 2.8, grav: -0.5 },
    holy:      { key: 'holy',      nameKo: '성광', main: '#ffd76a', hot: '#fff3c4', dark: '#d78a1e', ring: '#ffd27a', shape: 'ember',  rise: 3.0, spread: 4.4, grav: 2.4 },
    crimson:   { key: 'crimson',   nameKo: '진홍', main: '#ff4f4f', hot: '#ffd9c2', dark: '#8f1024', ring: '#ff6a52', shape: 'ember',  rise: 2.5, spread: 3.8, grav: 3.4 },
    emerald:   { key: 'emerald',   nameKo: '에메랄드', main: '#3fe08a', hot: '#d6ffe4', dark: '#0d7a46', ring: '#58f0a4', shape: 'streak', rise: 0.8, spread: 5.0, grav: 2.2 },
    violet:    { key: 'violet',    nameKo: '바이올렛', main: '#a66bff', hot: '#f0dcff', dark: '#4a1e9e', ring: '#b57aff', shape: 'wisp',   rise: 1.1, spread: 3.8, grav: 0.6 },
    cyan:      { key: 'cyan',      nameKo: '시안', main: '#4fe6ff', hot: '#e8fdff', dark: '#156a9e', ring: '#6deaff', shape: 'shard',  rise: 0.3, spread: 4.6, grav: 5.2 },
    gold:      { key: 'gold',      nameKo: '황금', main: '#ffcf5a', hot: '#fff6d2', dark: '#b06a12', ring: '#ffd776', shape: 'ember',  rise: 2.9, spread: 4.2, grav: 2.8 }
  };
  function elementDef(el) { return ELEMENTS[el] || ELEMENTS.steel; }
  var SKILL_ELEMENT = { whirl: 'crimson', charge: 'gold', fireburst: 'fire', frostnova: 'cyan', shadowcombo: 'violet', poisondagger: 'emerald', piercing: 'emerald', multishot: 'gold' };
  function skillElement(def) { return (def && (def.element || SKILL_ELEMENT[def.id])) || 'steel'; }
  function attackElement(kind, def) {
    if (kind === 'ult') return 'holy';
    if (def) return skillElement(def);
    var key = weaponRuleNow().key;
    if (key === 'staff' || key === 'wand') return 'lightning';          /* 마법 기본기 — 번개 파편 */
    if ((key === 'bow' || key === 'crossbow') && kind === 'heavy') return 'lightning';  /* 관통 뇌전 화살 */
    return 'steel';
  }
  function weaponFamilyNow() {
    var k = (weaponRuleNow() || {}).key;
    if (k === 'two_hand') return 'greatsword';
    if (k === 'dagger' || k === 'twin_dagger') return 'dagger';
    if (k === 'bow' || k === 'crossbow') return 'bow';
    if (k === 'wand' || k === 'staff') return 'magic';
    return 'sword';
  }
  /* ── 직업별 주력 스킬 2종 — #88⑨ (2026-12-29) 박지훈 님 "동작이 같았다 · 다 부채꼴 스킬이 · 스킬효과도 다르게 · 화려하게 · 칼라풀"
   *  · 부채꼴(콘)은 기본 공격 전용! 스킬은 종류별 고유 범위 형태(kind)로 분리한다.
   *    ring(360° 원형 충격파) · dash(순간 돌진 + 착지 균열) · meteor(하늘에서 떨어지는 화염 폭발) · nova(시안 서리 고리)
   *    line(전방 직선 관통) · proj(직선 투사체) · rain(화살 비)
   *  · anim: 1:1 고유 Mixamo 슬롯 — 'Mx_Skill1' · 'Mx_Skill2' · 'Mx_Ult' (act1_class_motion.js 가 4직업·양손 팩별 서로 다른 클립으로 번역)
   *  · fx: 다층 VFX 팔레트(코어 + 보조색 + 링 + 파편 + 트레일) — 화면 흔들림 0 유지 */
  var SKILL_DEFS = {
    warrior: {
      skill1: { id: 'whirl', name: '회전 베기', desc: '사방을 휩쓰는 360° 진홍 회오리 — 원형 충격파', cd: 4.5, mp: 8, mult: 1.75, kind: 'ring', r: 3.3, knock: 1.9, anim: 'Mx_Skill1', element: 'crimson', accent: 'gold', shape: 'whirl' },
      skill2: { id: 'charge', name: '돌진 강타', desc: '앞으로 파고들어 내려찍는 황금 강타 — 순간 돌진 + 대지 균열', cd: 5.5, mp: 8, mult: 1.6, kind: 'dash', dist: 2.8, range: 2.9, arc: 2.6, knock: 2.6, anim: 'Mx_Skill2', element: 'gold', accent: 'crimson', shape: 'charge' }
    },
    mage: {
      skill1: { id: 'fireburst', name: '화염 폭발', desc: '하늘에서 떨어지는 화염구 — 착탄 지점 메테오 폭발', cd: 4.5, mp: 12, mult: 1.9, kind: 'meteor', range: 11.0, r: 2.7, delay: 0.45, knock: 1.4, anim: 'Mx_Skill1', element: 'fire', accent: 'violet', shape: 'meteor' },
      skill2: { id: 'frostnova', name: '서리 파동', desc: '주위를 얼려 버리는 시안 서리 고리 — 360° 냉기 폭발', cd: 6, mp: 14, mult: 1.35, kind: 'ring', r: 3.6, knock: 0.8, anim: 'Mx_Skill2', element: 'cyan', accent: 'violet', shape: 'nova' }
    },
    rogue: {
      skill1: { id: 'shadowcombo', name: '그림자 연격', desc: '그림자를 뚫고 두 번 베어내는 전방 직선 관통', cd: 3.6, mp: 6, mult: 0.95, hits: 2, kind: 'line', range: 5.4, width: 1.7, knock: 0.9, anim: 'Mx_Skill1', element: 'violet', accent: 'cyan', shape: 'shadowline' },
      skill2: { id: 'poisondagger', name: '독 단검 투척', desc: '에메랄드 독기를 품은 단검을 직선으로 던진다', cd: 5, mp: 6, mult: 1.55, kind: 'proj', projectile: 'pierce', aoe: 0, pierce: 2, knock: 1.0, anim: 'Mx_Skill2', element: 'emerald', accent: 'violet', shape: 'poison_dagger' }
    },
    ranger: {
      skill1: { id: 'piercing', name: '관통 사격', desc: '적을 꿰뚫는 에메랄드 바람 화살 — 전방 직선 관통', cd: 4.5, mp: 8, mult: 1.85, kind: 'proj', projectile: 'pierce', pierce: 3, aoe: 1.2, knock: 1.2, anim: 'Mx_Skill1', element: 'emerald', accent: 'gold', shape: 'pierce_shot' },
      skill2: { id: 'multishot', name: '연속 사격', desc: '하늘에서 쏟아지는 황금 화살 비 — 전방 광역', cd: 5, mp: 8, mult: 0.72, hits: 5, kind: 'rain', range: 9.0, r: 2.6, knock: 0.8, anim: 'Mx_Skill2', element: 'gold', accent: 'emerald', shape: 'arrow_rain' }
    }
  };
  var ULT_DEF = { id: 'lantern_judgment', name: '등불 각성기', castName: '등불 심판의 낙하', radius: 7.5, mult: 4.2, knock: 3.6 };
  /* ── 직업별 스킬 아이콘 — HUD v3 부채꼴이 장착 직업의 실제 스킬(SKILL_DEFS §위)과 1:1 맞도록 매칭 (2026-12-27 "직업에 맞게")
   *  heavy(10시 강공격) · skill1(9시 주력 스킬) · skill2(11시 주력 스킬 2)
   *  #61 2026-12-28 — 무기 아이템 PNG("칼 그림만 3개") → 어두운 원형 스킬 버튼용 '액션 아이콘'으로 교체 (assets/skills/*.png)
   *  warrior: 회전 베기(whirlwind) · 돌진 강타(warrior_charge) · 강공격(warrior_slam)
   *  mage: 화염 폭발(fireball) · 서리 파동(frost_meteor) · 강공격(mage_slam)
   *  rogue: 그림자 연격(rogue_shadow) · 독 단검 투척(poison_dagger) · 강공격(rogue_slam)
   *  ranger: 관통 사격(ranger_pierce) · 연속 사격(multishot) · 강공격(ranger_slam) */
  var CLASS_SKILL_ICONS = {
    warrior: { heavy: './assets/skills/warrior_slam.png', skill1: './assets/skills/whirlwind.png', skill2: './assets/skills/warrior_charge.png' },
    mage: { heavy: './assets/skills/mage_slam.png', skill1: './assets/skills/fireball.png', skill2: './assets/skills/frost_meteor.png' },
    rogue: { heavy: './assets/skills/rogue_slam.png', skill1: './assets/skills/rogue_shadow.png', skill2: './assets/skills/poison_dagger.png' },
    ranger: { heavy: './assets/skills/ranger_slam.png', skill1: './assets/skills/ranger_pierce.png', skill2: './assets/skills/multishot.png' }
  };
  A1.classMotionState = function () { return (window.Act1ClassMotion && typeof window.Act1ClassMotion.state === 'function') ? window.Act1ClassMotion.state() : null; };
  A1.classSkillIcons = function () { return CLASS_SKILL_ICONS[S.classId] || CLASS_SKILL_ICONS.warrior; };
  /* ── 스킬 패널(우상단 3번째 책 메달리온 = 스킬, 2026-12-28 확정) 데이터 — 현재 직업·장착 스킬 목록 ── */
  function skillPanelInfo() {
    var c = CFG.CLASSES[S.classId] || CFG.CLASSES.warrior;
    var ic = CLASS_SKILL_ICONS[S.classId] || CLASS_SKILL_ICONS.warrior;
    var sd1 = skillDef(1), sd2 = skillDef(2);
    return {
      className: c.name || S.classId, classId: S.classId,
      skills: [
        { slot: '기본 공격', name: '기본 공격', desc: '무기로 베어내는 기본 공격', icon: './assets/skills/basic_attack.png', locked: !S.unlocked.attack },
        { slot: '10시 강공격', name: '강공격', desc: (c.epithet ? c.epithet + '의 강공격' : '한 박자 묵직한 강공격'), icon: ic.heavy, locked: false },
        { slot: '9시 주력', name: sd1 ? sd1.name : '주력 스킬', desc: sd1 ? sd1.desc : '기본 기술서로 익히는 주력 스킬', icon: ic.skill1, locked: !S.unlocked.skillBook },
        { slot: '11시 주력 2', name: sd2 ? sd2.name : '주력 스킬 2', desc: sd2 ? sd2.desc : '두 번째 주력 스킬', icon: ic.skill2, locked: !S.unlocked.skill2 },
        { slot: '12시 필살기', name: ULT_DEF.name || '등불 각성기', desc: '등불 불씨 100%에서 발동 — ' + (ULT_DEF.castName || '등불 심판의 낙하'), icon: './assets/icons/glb/relic-lantern-stage1.png', locked: !S.unlocked.ult },
        { slot: '회피', name: '회피 구르기', desc: '빠르게 굴러 공격을 흘린다', icon: './assets/skills/dash.png', locked: false }
      ]
    };
  }
  var SKILL_INFO_KEY = '';
  function pushSkillInfo(force) {
    var h = hudApi(); if (!h || !h.setSkillInfo) return;
    var key = S.classId + '|' + (S.unlocked.attack ? 1 : 0) + (S.unlocked.skillBook ? 1 : 0) + (S.unlocked.skill2 ? 1 : 0) + (S.unlocked.ult ? 1 : 0) + '|' + LOADOUT.s208 + '|' + LOADOUT.s166 + '|' + LOADOUT.s124;
    if (!force && SKILL_INFO_KEY === key) return;
    SKILL_INFO_KEY = key;
    try { h.setSkillInfo(skillPanelInfo()); } catch (e) {}
  }
  A1.skillPanelInfo = skillPanelInfo;
  /* ══════════════════════════════════════════════════════════════════════════
   * #73 (2026-12-28) — 스킬 선택창 데이터 + 부채꼴 스킬 슬롯 장착
   *  · 우하단 부채꼴 4칸 = 9시(208°) · 10시(166°) · 11시(124°) · 12시 등불 필살기(82°, 고정)
   *    + 중앙 공격키(기본 공격, 고정). 9시·10시·11시 3칸에 1막에서 습득 가능한 스킬
   *    (기본 공격 · 강공격 · 주력 스킬 1 · 주력 스킬 2)을 드래그 또는 [슬롯 장착] 으로 꿴다.
   *  · 이미 다른 칸에 있는 스킬을 꿴으면 서로 맞바꾼다. 잠긴 스킬·12시 필살기·공격키는 장착 불가.
   *  · 장착 결과는 HUD 부채꼴 아이콘 · 실행 스킬(pressFanSlot)에 즉시 반영, 직업별 localStorage 저장.
   *  · QA: A1.skillWindowData() · A1.equipSkillToSlot(id, pos) · A1.pressFanSlot(pos) · A1.skillWindowState()
   * ══════════════════════════════════════════════════════════════════════════ */
  var LOADOUT_KEY = 'act1_skill_loadout_v1';
  var FAN_POS = ['s208', 's166', 's124'];
  var FAN_CLOCK = { s208: '9시', s166: '10시', s124: '11시' };
  var LOADOUT_DEFAULT = { s208: 'skill1', s166: 'heavy', s124: 'skill2' };
  var LOADOUT = { s208: 'skill1', s166: 'heavy', s124: 'skill2' };
  var LOADOUT_CLASS = null;
  var LOADOUT_READY = false;
  var ACT1_SKILL_IDS = ['basic', 'heavy', 'skill1', 'skill2'];
  function cloneLoadout() { return { s208: LOADOUT.s208, s166: LOADOUT.s166, s124: LOADOUT.s124 }; }
  function readAllLoadouts() {
    try { var raw = window.localStorage ? window.localStorage.getItem(LOADOUT_KEY) : null; return raw ? (JSON.parse(raw) || {}) : {}; } catch (e) { return {}; }
  }
  function saveAllLoadouts(all) { try { if (window.localStorage) window.localStorage.setItem(LOADOUT_KEY, JSON.stringify(all)); } catch (e) {} }
  function validLoadout(o) {
    if (!o || typeof o !== 'object') return null;
    var out = { s208: LOADOUT_DEFAULT.s208, s166: LOADOUT_DEFAULT.s166, s124: LOADOUT_DEFAULT.s124 };
    var used = {};
    FAN_POS.forEach(function (p) { if (ACT1_SKILL_IDS.indexOf(o[p]) >= 0 && !used[o[p]]) { out[p] = o[p]; used[o[p]] = 1; } });
    /* 빠진 스킬은 기본값으로 재배치(중복 0) */
    FAN_POS.forEach(function (p) { if (!used[out[p]]) { out[p] = LOADOUT_DEFAULT[p]; used[out[p]] = 1; } });
    return out;
  }
  function ensureLoadout() {
    if (LOADOUT_READY && LOADOUT_CLASS === S.classId) return;
    LOADOUT_CLASS = S.classId; LOADOUT_READY = true;
    var all = readAllLoadouts();
    LOADOUT = validLoadout(all[S.classId]) || { s208: LOADOUT_DEFAULT.s208, s166: LOADOUT_DEFAULT.s166, s124: LOADOUT_DEFAULT.s124 };
  }
  function fanPosOfSkill(id) { for (var i = 0; i < FAN_POS.length; i++) if (LOADOUT[FAN_POS[i]] === id) return FAN_POS[i]; return null; }
  function act1SkillDefs() {
    var c = CFG.CLASSES[S.classId] || CFG.CLASSES.warrior;
    var ic = CLASS_SKILL_ICONS[S.classId] || CLASS_SKILL_ICONS.warrior;
    var sd1 = skillDef(1), sd2 = skillDef(2);
    var heavKo = { warrior: '온몸을 실어 전방을 크게 쓸어 버리는 강공격', mage: '착탄 지점에서 터지는 화염구를 쏘아 보내는 강공격', rogue: '앞으로 파고들며 십자로 베는 강공격', ranger: '적을 꿰뚫는 관통 화살을 쏘는 강공격' }[S.classId] || '한 박자 묵직한 강공격';
    function span(o) {
      var txt = o.type === 'ranged' ? ('사거리 ' + o.range + 'm') : ('사거리 ' + o.range + 'm · ' + Math.round((o.arc || 2.2) * 180 / Math.PI) + '°');
      return txt;
    }
    function sdef(o) {
      return {
        id: o.id, name: o.name, desc: o.desc, icon: o.icon, mp: o.mp, cd: o.cd,
        bullets: o.bullets, locked: !!o.locked, lockReason: o.lockReason || null,
        assignable: true, fixed: false, kind: 'active', typeKo: '액티브', tierKo: '1단계',
        rarity: o.rarity || 'common', rarityKo: o.rarityKo || '일반', source: o.source || '기본', branch: o.branch || '기본'
      };
    }
    var list = [];
    list.push(sdef({ id: 'basic', name: '기본 공격', desc: '손에 든 무기로 곧장 베어내는 기본 공격', icon: './assets/skills/basic_attack.png',
      mp: c.attack.mpCost || 0, cd: c.attack.cd,
      bullets: ['위력 ×' + c.attack.mult, span(c.attack), '쿨타임 ' + c.attack.cd + '초'],
      locked: !S.unlocked.attack, lockReason: S.unlocked.attack ? null : '아버지의 유품 무기를 받아야 열린다', rarity: 'common', rarityKo: '일반', source: '기본', branch: '기본' }));
    list.push(sdef({ id: 'heavy', name: '강공격', desc: heavKo, icon: ic.heavy,
      mp: c.heavy.mpCost || 0, cd: c.heavy.cd,
      bullets: ['위력 ×' + c.heavy.mult, span(c.heavy), '쿨타임 ' + c.heavy.cd + '초'],
      locked: false, rarity: 'uncommon', rarityKo: '고급', source: '기본', branch: '기본' }));
    list.push(sdef({ id: 'skill1', name: sd1 ? sd1.name : '주력 스킬', desc: sd1 ? sd1.desc : '기본 기술서로 익히는 주력 스킬', icon: ic.skill1,
      mp: sd1 ? sd1.mp : 8, cd: sd1 ? sd1.cd : 4.5,
      bullets: [sd1 ? ('위력 ' + Math.round(sd1.mult * 100) + '%') : '위력 175%', sd1 ? skillShapeLine(sd1) : '범위 반경 3.2m', '쿨타임 ' + (sd1 ? sd1.cd : 4.5) + '초'],
      locked: !S.unlocked.skillBook, lockReason: S.unlocked.skillBook ? null : '촌장님의 「아버지의 기본 기술서」를 받아야 열린다', rarity: 'uncommon', rarityKo: '고급', source: '기술서', branch: '기본' }));
    list.push(sdef({ id: 'skill2', name: sd2 ? sd2.name : '주력 스킬 2', desc: sd2 ? sd2.desc : '두 번째 주력 스킬', icon: ic.skill2,
      mp: sd2 ? sd2.mp : 8, cd: sd2 ? sd2.cd : 5.5,
      bullets: [sd2 ? ('위력 ' + Math.round(sd2.mult * 100) + '%') : '위력 150%', sd2 ? skillShapeLine(sd2) : '사거리 2.8m', '쿨타임 ' + (sd2 ? sd2.cd : 5.5) + '초'],
      locked: !S.unlocked.skill2, lockReason: S.unlocked.skill2 ? null : '대장장이 브란의 유품 연마(화덕) 때 건네는 「두 번째 기술서」를 받아야 열린다', rarity: 'uncommon', rarityKo: '고급', source: '기술서', branch: '기본' }));
    return list;
  }
  function act1FixedSkills() {
    var c = CFG.CLASSES[S.classId] || CFG.CLASSES.warrior;
    return {
      ult: { id: 'ult', name: ULT_DEF.name || '등불 각성기', desc: '등불 불씨 100%에서 발동하는 12시 필살기 — ' + (ULT_DEF.castName || '등불 심판의 낙하'),
        icon: './assets/icons/glb/relic-lantern-stage1.png', mp: 0, cd: 0,
        bullets: ['위력 ' + Math.round(ULT_DEF.mult * 100) + '%', '반경 ' + ULT_DEF.radius + 'm', '등불 불씨 100% 필요'],
        locked: !S.unlocked.ult, lockReason: S.unlocked.ult ? null : '광장 성소의 《여신의 등불》을 받아야 점화된다',
        assignable: false, fixed: true, kind: 'ult', typeKo: '필살기', tierKo: '고정', rarity: 'legendary', rarityKo: '전설', source: '성물', branch: '필살기' },
      dodge: { id: 'dodge', name: '회피 구르기', desc: '빠르게 굴러 공격을 흘려 보낸다', icon: './assets/skills/dash.png', mp: 0, cd: c.dodge.cd,
        bullets: ['이동 거리 ' + c.dodge.dist + 'm', '무적 ' + c.dodge.iframes + '초', '쿨타임 ' + c.dodge.cd + '초'],
        locked: false, lockReason: null, assignable: false, fixed: true, kind: 'dodge', typeKo: '이동', tierKo: '고정', rarity: 'common', rarityKo: '일반', source: '기본', branch: '회피' }
    };
  }
  function catIconUrl(g) { return (BAG_ICONS && BAG_ICONS.path) ? BAG_ICONS.path(g) : ('./assets/icons/glb/' + g + '.png'); }
  function catalogLockedSkills() {
    var CAT = (typeof window !== 'undefined' && window.Act1SkillCatalog) ? window.Act1SkillCatalog : null;
    var out = [];
    if (!CAT) return out;
    var cls = CAT.CLASSES[S.classId];
    if (cls) {
      cls.branches.forEach(function (b) {
        b.skills.forEach(function (s) {
          out.push({ id: 'cat:' + s.id, name: s.name, desc: s.role, icon: catIconUrl(s.icon), mp: s.mp, cd: s.cd,
            bullets: ['위력 미확인 · 미습득', '획득처 ' + s.source, '등급 ' + s.rarityKo + ' · ' + b.path],
            locked: true, lockReason: '아직 배우지 않았다 — 스킬책으로 배운다 (2막 이후)', assignable: false, fixed: false, preview: true,
            kind: 'active', typeKo: '액티브', tierKo: '미습득', rarity: s.rarity, rarityKo: s.rarityKo, source: s.source, branch: b.label });
        });
      });
    }
    return out;
  }
  function catalogAuras() {
    var CAT = (typeof window !== 'undefined' && window.Act1SkillCatalog) ? window.Act1SkillCatalog : null;
    if (!CAT || !CAT.AURAS) return [];
    return CAT.AURAS.map(function (a) {
      return { id: 'aura:' + a.id, name: a.name, desc: a.effect, icon: catIconUrl(a.icon), mp: a.mp, cd: a.cd,
        bullets: [a.element + ' 속성 보조 오라', '연출 · ' + a.fx, '등급 ' + a.rarityKo + ' · 획득처 ' + a.source],
        locked: true, lockReason: '아직 배우지 않았다 — 공통 오라 스킬책으로 배운다 (2막 이후)', assignable: false, fixed: false, preview: true,
        kind: 'aura', typeKo: '보조 오라', tierKo: '미습득', rarity: a.rarity, rarityKo: a.rarityKo, source: a.source, branch: '공통 오라' };
    });
  }
  function skillWindowData() {
    ensureLoadout();
    var c = CFG.CLASSES[S.classId] || CFG.CLASSES.warrior;
    var fixed = act1FixedSkills();
    var act1 = act1SkillDefs().map(function (s) { var o = {}; for (var k in s) o[k] = s[k]; o.equippedPos = fanPosOfSkill(s.id) || null; return o; });
    var lookup = {};
    act1.forEach(function (s) { lookup[s.id] = s; });
    lookup.ult = fixed.ult; lookup.dodge = fixed.dodge;
    var slots = FAN_POS.map(function (pos) {
      var sid = LOADOUT[pos]; var sk = lookup[sid] || null;
      return { pos: pos, clock: FAN_CLOCK[pos], label: FAN_CLOCK[pos] + ' 슬롯', skillId: sid, skill: sk, locked: !!(sk && sk.locked), dropable: true };
    });
    return {
      classId: S.classId, className: c.name || S.classId, epithet: c.epithet || '',
      tabs: [{ key: 'class', label: c.name || '직업' }, { key: 'aura', label: '공통 오라' }],
      classSkills: act1.concat([fixed.ult, fixed.dodge], catalogLockedSkills()),
      auras: catalogAuras(),
      slots: slots,
      ult: { pos: 'ult', clock: '12시', label: '필살기', skill: fixed.ult },
      attackKey: { pos: 'attack', clock: '중앙', label: '공격키', skill: lookup.basic },
      hint: '터치하거나 드래그하여 슬롯에 장착하십시오',
      note: '등록한 스킬만 9시 · 10시 · 11시 슬롯에 장착할 수 있고, 12시 등불 필살기는 고정이다.',
      loadout: cloneLoadout()
    };
  }
  A1.skillWindowData = skillWindowData;
  function buildFanLoadout() {
    var defs = act1SkillDefs(); var map = {};
    FAN_POS.forEach(function (pos) {
      var sid = LOADOUT[pos]; var found = null;
      for (var i = 0; i < defs.length; i++) if (defs[i].id === sid) found = defs[i];
      map[pos] = found ? { id: found.id, name: found.name, icon: found.icon, locked: !!found.locked } : null;
    });
    return map;
  }
  function applyLoadout() {
    var h = hudApi(); if (!h || !h.setFanLoadout) return;
    try { h.setFanLoadout(buildFanLoadout()); } catch (e) {}
  }
  A1.equipSkillToSlot = function (skillId, pos) {
    if (FAN_POS.indexOf(pos) < 0) return { ok: false, reason: (pos === 'ult' || pos === 'attack') ? '고정 자리다 — 장착할 수 없다' : '슬롯을 찾지 못했다' };
    ensureLoadout();
    if (skillId === 'ult' || skillId === 'attack' || skillId === 'dodge') return { ok: false, reason: '고정 자리 스킬이다 — 9시 · 10시 · 11시 슬롯에 장착할 수 없다' };
    var defs = act1SkillDefs(); var d = null;
    for (var i = 0; i < defs.length; i++) if (defs[i].id === skillId) d = defs[i];
    if (!d) return { ok: false, reason: '아직 배우지 않은 스킬이다 — 스킬책은 2막에서 열린다' };
    if (d.locked) return { ok: false, reason: d.lockReason || '아직 배우지 않은 스킬이다' };
    var cur = LOADOUT[pos];
    if (cur === skillId) return { ok: true, same: true, swapped: false, pos: pos, loadout: cloneLoadout() };
    var other = fanPosOfSkill(skillId);
    if (other) LOADOUT[other] = cur;
    LOADOUT[pos] = skillId;
    var all = readAllLoadouts(); all[S.classId] = cloneLoadout(); saveAllLoadouts(all);
    applyLoadout(); pushSkillInfo(true); syncSkillHud();
    try { toast(icoSvg('star') + ' 「' + d.name + '」 → ' + FAN_CLOCK[pos] + ' 슬롯 장착' + (other ? ' · ' + FAN_CLOCK[other] + ' 자리와 맞바꿈' : '')); } catch (e) {}
    return { ok: true, same: false, swapped: !!other, pos: pos, prev: cur, loadout: cloneLoadout() };
  };
  A1.pressFanSlot = function (pos) {
    ensureLoadout();
    var id = LOADOUT[pos];
    if (id === 'skill1') return pressSkill(1);
    if (id === 'skill2') return pressSkill(2);
    if (id === 'heavy') { A1.pressAttack('heavy'); return true; }
    if (id === 'basic') { A1.pressAttack('light'); return true; }
    return false;
  };
  A1.resetSkillLoadout = function () {
    LOADOUT = { s208: LOADOUT_DEFAULT.s208, s166: LOADOUT_DEFAULT.s166, s124: LOADOUT_DEFAULT.s124 };
    var all = readAllLoadouts(); all[S.classId] = cloneLoadout(); saveAllLoadouts(all);
    applyLoadout(); pushSkillInfo(true); return cloneLoadout();
  };
  A1.skillWindowState = function () {
    ensureLoadout();
    var h = hudApi();
    return { open: !!(h && h.isSkillsOpen && h.isSkillsOpen()), loadout: cloneLoadout(), defaults: LOADOUT_DEFAULT,
      positions: FAN_POS.slice(), clock: FAN_CLOCK, className: (CFG.CLASSES[S.classId] || {}).name || S.classId };
  };
  var HFAC = null;
  function hfAudio() {
    if (HFAC) return HFAC;
    if (navigator.webdriver) return null;
    try { var AC2 = window.AudioContext || window.webkitAudioContext; if (!AC2) return null; HFAC = new AC2(); } catch (e) { HFAC = null; }
    return HFAC;
  }
  function hfTone(ac, t0, type, f0, f1, dur, gain, p) {
    p = p || 1;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(Math.max(20, f0 * p), t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * p), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function hfNoise(ac, t0, f0, f1, dur, gain, q, p) {
    p = p || 1;
    var len = Math.floor(ac.sampleRate * Math.max(0.08, dur)), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0), s = 0x2468ace;
    for (var i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 4294967296) * 2 - 1; }
    var src = ac.createBufferSource(); src.buffer = buf;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q || 1.2; bp.frequency.setValueAtTime(Math.max(30, f0 * p), t0); bp.frequency.exponentialRampToValueAtTime(Math.max(30, f1 * p), t0 + dur);
    var g = ac.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp); bp.connect(g); g.connect(ac.destination); src.start(t0); src.stop(t0 + dur + 0.02);
  }
  /* ── #64 연타 피치 변주 — 0.75초 안 연속 타격 시 3%씩 상승 + ±1.8% 지터 ── */
  var HF_SFX = { combo: 0, lastAt: 0 };
  function hfNextPitch() {
    var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (now - HF_SFX.lastAt > 750) HF_SFX.combo = 0;
    HF_SFX.combo++; HF_SFX.lastAt = now;
    var step = Math.min(HF_SFX.combo - 1, 5);
    var p = 1 + step * 0.03 + (Math.random() * 0.036 - 0.018);
    p = Math.round(Math.max(0.82, Math.min(1.25, p)) * 1000) / 1000;
    HF.sfx.combo = HF_SFX.combo;
    HF.sfx.pitchLog.push(p); if (HF.sfx.pitchLog.length > 24) HF.sfx.pitchLog.shift();
    return p;
  }
  /* ── #64 3단 레이어 합성 — whoosh(휘두름) · thud(충격) · clang(치명타 쇠 울림) · 무기/속성별 변주 ── */
  function hfPlayWhoosh(ac, t, family, element, p, heavy) {
    var p2 = p * (heavy ? 0.86 : 1);
    if (family === 'sword') {
      hfNoise(ac, t, 2800, 620, heavy ? 0.2 : 0.16, 0.06, 1.05, p2);
      hfTone(ac, t, 'triangle', 760, 210, heavy ? 0.14 : 0.11, 0.02, p2);
    } else if (family === 'greatsword') {
      hfNoise(ac, t, 2000, 380, 0.26, 0.08, 0.85, p2);
      hfTone(ac, t, 'sawtooth', 430, 110, 0.2, 0.028, p2);
    } else if (family === 'dagger') {
      hfNoise(ac, t, 5200, 1400, 0.085, 0.055, 1.7, p2);
      hfTone(ac, t, 'triangle', 1250, 520, 0.06, 0.018, p2);
      hfNoise(ac, t + 0.03, 4200, 1200, 0.07, 0.035, 1.9, p2 * 1.04);
    } else if (family === 'bow') {
      /* 활 — 시위 튕김(낮은 현 + 배음) + 바람 가르기 */
      hfTone(ac, t, 'triangle', 690, 220, 0.1, 0.042, p2);
      hfTone(ac, t, 'sine', 1380, 460, 0.07, 0.022, p2);
      hfNoise(ac, t, 3200, 900, 0.075, 0.036, 1.6, p2);
    } else if (family === 'magic') {
      /* 마법 — 원소 파동 상승 스웰 */
      hfNoise(ac, t, 460, 2500, 0.24, 0.05, 2.0, p2);
      if (element === 'fire') { hfNoise(ac, t + 0.01, 1200, 300, 0.18, 0.04, 0.9, p2); hfTone(ac, t, 'sine', 240, 120, 0.16, 0.03, p2); }
      else if (element === 'frost') { [1568, 2093, 2637].forEach(function (f, i) { hfTone(ac, t + i * 0.02, 'sine', f, f * 1.01, 0.22, 0.02, p2); }); }
      else if (element === 'lightning') { hfNoise(ac, t, 4600, 1400, 0.09, 0.045, 2.4, p2); hfTone(ac, t, 'sawtooth', 1800, 320, 0.1, 0.018, p2); }
      else if (element === 'poison') { hfTone(ac, t, 'sine', 320, 180, 0.2, 0.03, p2); hfNoise(ac, t, 620, 260, 0.2, 0.035, 1.3, p2); }
      else { hfTone(ac, t, 'triangle', 392, 784, 0.22, 0.025, p2); }
    } else {
      hfNoise(ac, t, 2400, 600, 0.16, 0.06, 1.1, p2);
    }
  }
  function hfPlayImpact(ac, t, family, element, p, heavy) {
    var p2 = p;
    if (family === 'greatsword') {
      hfTone(ac, t, 'sine', 132, 46, 0.2, 0.1, p2 * 0.9);
      hfTone(ac, t, 'sawtooth', 120, 44, 0.24, 0.045, p2 * 0.85);
      hfTone(ac, t, 'triangle', 880, 800, 0.26, 0.042, p2 * 0.88);
      hfTone(ac, t, 'sine', 1320, 1240, 0.2, 0.022, p2 * 0.88);
      hfNoise(ac, t, 760, 150, 0.17, 0.06, 1.0, p2 * 0.85);
    } else if (family === 'sword') {
      hfTone(ac, t, 'sine', 150, 52, 0.13, 0.095, p2);
      hfTone(ac, t, 'triangle', 1320, 1250, 0.16, 0.028, p2);
      hfTone(ac, t, 'sine', 1980, 1890, 0.11, 0.018, p2);
      hfNoise(ac, t, 1450, 360, 0.075, 0.04, 1.35, p2);
    } else if (family === 'dagger') {
      hfTone(ac, t, 'sine', 190, 72, 0.09, 0.075, p2 * 1.2);
      hfNoise(ac, t, 3600, 1200, 0.05, 0.05, 2.2, p2);
      hfTone(ac, t, 'triangle', 1650, 1480, 0.07, 0.02, p2);
    } else if (family === 'bow') {
      hfTone(ac, t, 'sine', 130, 60, 0.1, 0.08, p2);
      hfTone(ac, t, 'triangle', 320, 140, 0.09, 0.045, p2);
      hfNoise(ac, t, 1600, 520, 0.055, 0.036, 1.5, p2);
    } else if (family === 'magic') {
      hfTone(ac, t, 'sine', 110, 48, 0.18, 0.085, p2);
      if (element === 'fire') { hfNoise(ac, t, 1100, 240, 0.22, 0.06, 0.9, p2); hfNoise(ac, t + 0.03, 2600, 800, 0.12, 0.035, 1.8, p2); }
      else if (element === 'frost') { [1760, 2349, 2960].forEach(function (f, i) { hfTone(ac, t + i * 0.008, 'sine', f, f * 0.99, 0.16 - i * 0.02, 0.026, p2); }); hfNoise(ac, t, 3200, 1200, 0.1, 0.03, 2.0, p2); }
      else if (element === 'lightning') { hfNoise(ac, t, 5200, 1300, 0.09, 0.055, 2.4, p2); hfTone(ac, t, 'sawtooth', 1400, 220, 0.09, 0.03, p2); }
      else if (element === 'poison') { hfNoise(ac, t, 520, 190, 0.17, 0.045, 1.2, p2); hfTone(ac, t, 'sine', 240, 150, 0.14, 0.03, p2); }
      else { hfTone(ac, t, 'triangle', 1480, 1370, 0.18, 0.03, p2); hfNoise(ac, t, 1800, 500, 0.09, 0.035, 1.4, p2); }
    } else {
      hfTone(ac, t, 'sine', 150, 52, 0.14, 0.095, p2);
      hfNoise(ac, t, 1600, 420, 0.075, 0.04, 1.4, p2);
    }
    void heavy;
  }
  function hfPlayClang(ac, t, family, element, p) {
    var p2 = p;
    if (family === 'greatsword') {
      hfTone(ac, t, 'triangle', 1180, 1090, 0.36, 0.06, p2);
      hfTone(ac, t, 'sine', 1770, 1670, 0.3, 0.045, p2);
      hfTone(ac, t, 'square', 2360, 2080, 0.14, 0.02, p2);
      hfNoise(ac, t, 3800, 1200, 0.16, 0.05, 2.2, p2);
    } else if (family === 'sword') {
      hfTone(ac, t, 'triangle', 1480, 1370, 0.28, 0.055, p2);
      hfTone(ac, t, 'sine', 2217, 2090, 0.22, 0.04, p2);
      hfTone(ac, t, 'square', 2960, 2600, 0.11, 0.018, p2);
      hfNoise(ac, t, 3800, 1200, 0.14, 0.045, 2.2, p2);
    } else if (family === 'dagger') {
      hfTone(ac, t, 'triangle', 2350, 2100, 0.16, 0.045, p2);
      hfTone(ac, t, 'sine', 3520, 3100, 0.12, 0.03, p2);
      hfNoise(ac, t, 5200, 1800, 0.09, 0.035, 2.6, p2);
    } else if (family === 'bow') {
      hfTone(ac, t, 'triangle', 1320, 1240, 0.2, 0.045, p2);
      hfTone(ac, t, 'sine', 1980, 1860, 0.16, 0.032, p2);
      hfTone(ac, t, 'sine', 2640, 2420, 0.12, 0.022, p2);
    } else if (element === 'fire') { hfNoise(ac, t, 2400, 800, 0.2, 0.05, 1.6, p2); hfTone(ac, t, 'triangle', 1760, 1560, 0.22, 0.035, p2); }
    else if (element === 'frost') { [2093, 2637, 3136, 3951].forEach(function (f, i) { hfTone(ac, t + i * 0.015, 'sine', f, f, 0.3 - i * 0.04, 0.032, p2); }); }
    else if (element === 'lightning') { hfNoise(ac, t, 6200, 1900, 0.12, 0.055, 2.8, p2); hfTone(ac, t, 'square', 2800, 2100, 0.12, 0.02, p2); }
    else if (element === 'poison') { hfTone(ac, t, 'triangle', 988, 880, 0.26, 0.04, p2); hfNoise(ac, t, 1400, 500, 0.16, 0.035, 1.4, p2); }
    else { hfTone(ac, t, 'triangle', 1480, 1370, 0.28, 0.055, p2); hfTone(ac, t, 'sine', 2217, 2090, 0.22, 0.04, p2); }
  }
  /** SFX 레이어링 — 항상 기록(QA) · 기존 Act1Audio 합성 + 3단 whoosh/thud/clang · 무기/속성별 변주(음소거·헤드리스 안전) */
  function layeredSfx(name, opt) {
    opt = opt || {};
    var family = opt.family || weaponFamilyNow();
    var element = opt.element || 'steel';
    HF.sfx.total++; HF.sfx.counts[name] = (HF.sfx.counts[name] || 0) + 1; HF.sfx.last = name;
    var stages = (name === 'swing' || name === 'ult_cast') ? ['whoosh'] : (name === 'crit' ? ['thud', 'clang'] : ((name === 'hit' || name === 'heavy_hit' || name === 'ult_impact') ? ['thud'] : [name]));
    var pitch = hfNextPitch();
    for (var si = 0; si < stages.length; si++) {
      var st = stages[si];
      HF.sfx.detail[st + ':' + family + ':' + element] = (HF.sfx.detail[st + ':' + family + ':' + element] || 0) + 1;
      if (HF.sfx.stages[st] != null) HF.sfx.stages[st]++;
    }
    HF.sfx.byFamily[family] = (HF.sfx.byFamily[family] || 0) + 1;
    HF.sfx.byElement[element] = (HF.sfx.byElement[element] || 0) + 1;
    HF.sfx.lastDetail = { name: name, stage: stages.join('+'), family: family, element: element, pitch: pitch, combo: HF_SFX.combo, heavy: !!opt.heavy, at: nowMs() };
    var AA = window.Act1Audio;
    var muted = !!(AA && AA.isMuted && AA.isMuted());
    if (AA && typeof AA.sfx === 'function') {
      var base = name === 'heavy_hit' ? 'heavy' : (name === 'crit' ? 'hit' : (name === 'skill' ? 'skill' : (name === 'ult_cast' || name === 'ult_impact' ? 'skill' : (name === 'ult_ignite' ? 'levelup' : name))));
      try { AA.sfx(base); } catch (e) {}
    }
    if (muted || navigator.webdriver) return;
    var ac = hfAudio(); if (!ac) return;
    if (ac.state === 'suspended') { try { var pr = ac.resume(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
    var t = ac.currentTime + 0.008;
    try {
      if (name === 'swing') {
        hfPlayWhoosh(ac, t, family, element, pitch, !!opt.heavy);
      } else if (name === 'hit') {
        hfPlayImpact(ac, t, family, element, pitch, false);
      } else if (name === 'heavy_hit') {
        hfPlayImpact(ac, t, family, element, pitch, true);
      } else if (name === 'crit') {
        hfPlayImpact(ac, t, family, element, pitch, false);
        hfPlayClang(ac, t + 0.012, family, element, pitch);
      } else if (name === 'ult_ignite') {
        [392, 523, 659, 784, 1046].forEach(function (f, i) { hfTone(ac, t + i * 0.07, 'triangle', f, f * 1.02, 0.4, 0.05, pitch); });
        hfNoise(ac, t, 300, 3600, 0.7, 0.045, 1.4, pitch);
      } else if (name === 'ult_cast') {
        hfNoise(ac, t, 220, 4200, 0.5, 0.1, 1.2, pitch);
        hfTone(ac, t, 'sine', 60, 190, 0.5, 0.13, pitch);
        hfTone(ac, t + 0.02, 'triangle', 196, 880, 0.45, 0.055, pitch);
        hfPlayWhoosh(ac, t, 'magic', 'holy', pitch, true);
      } else if (name === 'ult_impact') {
        hfTone(ac, t, 'sine', 52, 26, 0.9, 0.2, pitch);
        hfTone(ac, t, 'sawtooth', 150, 42, 0.5, 0.06, pitch);
        hfNoise(ac, t, 500, 90, 0.7, 0.13, 0.8, pitch);
        hfNoise(ac, t + 0.05, 3600, 5200, 0.5, 0.04, 2.6, pitch);
        hfPlayImpact(ac, t, 'greatsword', 'holy', pitch, true);
        hfPlayClang(ac, t + 0.015, 'magic', 'holy', pitch);
      }
    } catch (e) { /* 사운드 실패 무시 */ }
  }

  /* ── 2026-12-26 마을 NPC 3종 말 걸기(대장장이 브란 · 잡화상 마를렌 · 여관 주인 헬레나) 상태 ──
   *  좌표·이름은 act1_hometown_darkengine.VILLAGE_NPCS(동결 기준표)를 마을 로드 뒤 그대로 읽고(town.villageNpcs),
   *  로드 전에는 같은 좌표의 폴백 표를 쓴다(QA 에서 모듈 좌표와 1:1 일지 검증). */
  var NPC_REACH = 3.8;
  var NPC_DEFS_FALLBACK = [
    { id: 'blacksmith', name: '대장장이 브란', role: '대장장이', x: 8.143, z: -6.963 },
    { id: 'generalMerchant', name: '잡화상 마를렌', role: '잡화상', x: 8.394, z: 5.397 },
    { id: 'innkeeper', name: '여관 주인 헬레나', role: '여관 주인', x: -6.956, z: -5.913 }
  ];
  var NPC_SHOP = { hp: { price: 25, name: '생명력 물약', effect: 'HP +40' }, mp: { price: 20, name: '마나 물약', effect: 'MP +30' } };
  var NPC_TALK = { open: false, id: null, last: null, opens: 0, closes: 0, buys: 0, buysBy: { hp: 0, mp: 0 }, upgrades: 0, bagOpens: 0, innInfos: 0, lastAction: null, lastOpenedAt: 0 };
  var REST = { active: false, count: 0, lastHeal: null, timers: [], startedAt: 0, lastEndAt: 0 };
  var NPC_TALK_TEXT = {
    blacksmith: { role: '대장장이', chip: '무기 강화 · 수리',
      line: '화덕 앞에 선 이상 무기를 보여 주게. 네 아버지의 유품이라면… 쇠는 녹슬어도 심장은 아직 살아 있지. 칼날이 상했어도, 재료만 모인다면 내 화덕에서 은빛으로 다시 벼려 주겠네.' },
    generalMerchant: { role: '잡화상', chip: '물약 상점',
      line: '어서 오게, 나그네. 산나물·양초·쇠못까지 없는 게 없는 만물상이지. 먼 길 떠나기 전에 생명력 물약과 마나 물약을 넉넉히 챙겨 두게나.' },
    innkeeper: { role: '여관 주인', chip: '여관 · 휴식',
      line: '어서 오게. 여관 「잿빛 멧돼지」의 불은 밤새 꺼지지 않지. 여관 실내와 2층 다락방은 2막에서 문을 활짝 열 예정이네 — 그때는 푹신한 침대에서 자고 가게. 지금은 불곁에서 몸을 녹이며 쉬어 가게나.' },
    chief: { role: '마을 촌장', chip: '촌장님 · 마을 안내',
      line: '…자네 왔는가. 마을을 지키는 늙은이일세. 동쪽 문 밖에는 초보 사냥터가, 산자락에는 던전 세 곳이 있지. 광장 우물 아래 옛 비밀 수로는 여관 「잿빛 멧돼지」 지하창고의 비밀 계단으로도 닿고, 그 안의 깊숙한 철문은 잊혀진 지하 묘지로 곧장 통하네.' }
  };
  function npcDefs() {
    var v = WORLD.village, town = v && v.town;
    var base = null;
    if (town && town.villageNpcs && town.villageNpcs.length) base = town.villageNpcs;
    else {
      var ctx = town && town.context;
      if (ctx && ctx.npcs && ctx.npcs.length) base = ctx.npcs;
      else base = NPC_DEFS_FALLBACK;
    }
    /* 2026-12-27 박지훈 님 확정(12/25 "건물 안으로 들어가서 촌장 만나") — 마을 실외 촌장님.glb 제거.
     * 촌장은 촌장집 실내 책상 뒤 (0.62, -2.60) yaw=0 .glb 1명으로만 존재한다. 마을 실외 NPC 목록에 합류하지 않는다. */
    return base;
  }
  function npcFind(id) {
    var list = npcDefs();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function nearestOutdoorNpc(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    var list = npcDefs(), best = null, bd = 1e9;
    for (var i = 0; i < list.length; i++) {
      var d = dist(x, z, list[i].x, list[i].z);
      if (d < bd) { bd = d; best = list[i]; }
    }
    if (!best || bd > NPC_REACH) return null;
    return { id: best.id, name: best.name, role: best.role, x: Math.round(best.x * 1000) / 1000, z: Math.round(best.z * 1000) / 1000, dist: Math.round(bd * 100) / 100 };
  }

  /* ------------------------------------------------------ 사운드(무료, WebAudio 합성) */
  var AC = null;
  var SFX_MAP = { gold: 'drop', level: 'levelup' };
  function sfx(kind) {
    /* 2026-12-26 — 1막 사운드 풀세트(Act1Audio: 0원 Web Audio 합성 + iOS 터치 언락)로 일원화 */
    if (window.Act1Audio && typeof window.Act1Audio.sfx === 'function') { window.Act1Audio.sfx(SFX_MAP[kind] || kind); return; }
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
      else if (kind === 'heirloom') { [73.42, 146.83, 220, 293.66, 440, 587.33].forEach(function (f, i) { var o2 = AC.createOscillator(), g2 = AC.createGain(); o2.type = i < 2 ? 'triangle' : 'sine'; o2.frequency.setValueAtTime(f, t0); g2.gain.setValueAtTime(0.0001, t0); g2.gain.exponentialRampToValueAtTime(i === 0 ? 0.06 : 0.035, t0 + 0.05 + i * 0.04); g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.55); o2.connect(g2); g2.connect(AC.destination); o2.start(t0 + i * 0.05); o2.stop(t0 + 1.6); }); }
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
  /** 우상단 퀘스트 스트립(0/10 오두막의 참나무 상자 · 진행 중) — HUD v3 setQuest 와 DOM 공용 값
   *  done: 추적할 퀘스트가 더 없음(주+서브 모두 완료) → 서브 라벨 '완료' */
  function questStripState() {
    var tr = resolveTracked();
    var title = tr ? (tr.quest.title + (tr.quest.target > 1 ? ' ' + Math.min(tr.st.count, tr.quest.target) + '/' + tr.quest.target : '')) : '모든 퀘스트 완료';
    return { index: mainDoneCount(), total: CFG.QUESTS.length, title: title, done: !tr };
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
    var qs = questStripState();
    var hq = hudApi();
    if (hq) hq.setQuest(qs);
    var qc = el('a1QCnt'); if (qc) qc.textContent = String(qs.index) + '/' + String(qs.total);
    var qcur = el('a1QCur'); if (qcur) qcur.textContent = qs.title;
    var qsub = el('a1QSub'); if (qsub) qsub.textContent = qs.done ? '완료' : '진행 중';
    var qtog = el('a1QuestToggle'); if (qtog) qtog.classList.toggle('is-done', !!qs.done);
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

  function positionQuestPanel() {
    var panel = el('a1Quests'), tog = el('a1QuestToggle');
    if (!panel || !tog) return;
    var vw = window.innerWidth;
    var r = tog.getBoundingClientRect();
    var top = Math.round(r.bottom + 6);
    var width = Math.round(Math.max(240, Math.min(320, r.width)));
    var rightPx = Math.round(Math.max(4, vw - r.right));
    var left = vw - rightPx - width;
    /* HUD v3 엄지 호 클러스터(공격 + 스킬 5 · 왼쪽~위쪽 186°~274°)와 겹치면 클러스터 왼쪽으로 밀어 겹침 0
     *  · 물약 2개(퀵슬롯 왼편)는 패널 높이 밖·왼편이라 제외하고, 공격·스킬 버튼만 기준으로 삼는다. */
    var clash = false, minLeft = vw;
    ['tAtk', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tHeavy', 'tDodge', 'tAct'].forEach(function (id) {
      var e = el(id); if (!e || e.classList.contains('is-hidden')) return;
      var b = e.getBoundingClientRect(); if (b.width < 1) return;
      if (b.left < minLeft) minLeft = b.left;
      if (b.left < left + width && b.right > left && b.top < top + 160 && b.bottom > top) clash = true;
    });
    if (clash) {
      var want = minLeft - 6 - width;
      if (want < 8) { width = Math.max(180, Math.round(minLeft - 14)); want = minLeft - 6 - width; }
      if (want >= 8) rightPx = Math.round(vw - (minLeft - 6));
    }
    panel.style.top = top + 'px';
    panel.style.right = rightPx + 'px';
    panel.style.width = width + 'px';
  }
  function toggleQuests(force) {
    var panel = el('a1Quests'), tog = el('a1QuestToggle');
    if (!panel || !tog) return false;
    var open = typeof force === 'boolean' ? force : panel.classList.contains('a1-hidden');
    if (open) { cancelMoveInput('quest'); positionQuestPanel(); }
    panel.classList.toggle('a1-hidden', !open);
    tog.setAttribute('aria-expanded', open ? 'true' : 'false');
    A1.questOpen = open;
    checkLayout();
    return open;
  }
  A1.toggleQuests = toggleQuests;

  A1.updateHud = function () {
    var expNext = CFG.EXP_TO_NEXT[Math.min(S.level - 1, CFG.EXP_TO_NEXT.length - 1)] || 9999;
    /* 하단 중앙 EXP 바 — expToNext 곡선(2026-12-26 ×2)과 같은 비율로 진행률 표시 */
    var expFrac = S.level >= CFG.MAX_LEVEL ? 1 : clamp(S.exp / expNext, 0, 1);
    var expPct = Math.round(expFrac * 100);
    var h = hudApi();
    if (h) {
      /* HUD v3 단일 경로 — 상태를 한 번에 넘겨 HP/MP/Lv/골드/EXP/퀘스트 1줄/물약 수/상호작용 버튼을 모두 갱신 */
      h.update({
        level: S.level, hp: S.hp, maxHp: S.maxHp, mp: S.mp, maxMp: S.maxMp, gold: S.gold, expPct: expFrac * 100,
        quest: questStripState(),
        potions: { hp: S.potions.hp || 0, mp: S.potions.mp || 0 },
        interact: !!A1.interactVisible,
        interactLabel: A1.interactLabel || ''
      });
      if (h.setBuff) h.setBuff(goddessBuffHud());
    } else {
      var bhp = el('barHp'), bmp = el('barMp'), bex = el('barExp');
      if (bhp) bhp.querySelector('i').style.transform = 'scaleX(' + clamp(S.hp / S.maxHp, 0, 1) + ')';
      if (el('txtHp')) el('txtHp').textContent = 'HP ' + Math.ceil(S.hp) + ' / ' + Math.ceil(S.maxHp);
      if (bmp) bmp.querySelector('i').style.transform = 'scaleX(' + clamp(S.mp / S.maxMp, 0, 1) + ')';
      if (el('txtMp')) el('txtMp').textContent = 'MP ' + Math.floor(S.mp) + ' / ' + Math.ceil(S.maxMp);
      if (bex) bex.querySelector('i').style.transform = 'scaleX(' + expFrac + ')';
      if (el('txtExp')) el('txtExp').textContent = S.level >= CFG.MAX_LEVEL ? 'EXP MAX' : ('EXP ' + expPct + '%');
      if (el('a1LvBadge')) el('a1LvBadge').textContent = 'Lv.' + S.level;
      if (el('a1Gold')) el('a1Gold').textContent = S.gold;
      if (el('pCntHp')) el('pCntHp').textContent = S.potions.hp || 0;
      if (el('pCntMp')) el('pCntMp').textContent = S.potions.mp || 0;
    }
    var expBox = el('a1ExpBar');
    if (expBox) {      expBox.setAttribute('aria-valuenow', String(expPct));
      expBox.title = '경험치 ' + S.exp + ' / ' + (S.level >= CFG.MAX_LEVEL ? 'MAX' : expNext) + ' · Lv ' + S.level + ' → ' + Math.min(CFG.MAX_LEVEL, S.level + 1);
    }
    var badge = el('a1HeirBadge');
    if (badge) {
      if (S.heirloom) {
        var hh = CFG.HEIRLOOM[S.classId][S.heirloom.stage - 1];
        badge.innerHTML = icoSvg(classIco()) + ' ' + hh.name + ' · ' + CFG.TIER_LABEL[S.heirloom.stage - 1];
        badge.classList.remove('unsold');
        badge.title = hh.desc;
      } else {
        badge.textContent = '유품 미수령';
      }
    }
    var mc = el('a1MatCount');
    if (mc) {
      if (S.mats.rustIron + S.mats.roughLeather > 0) {
        mc.style.display = '';
        mc.innerHTML = '<span title="녹슨 철조각" class="a1-ico">' + icoSvg('iron') + '</span>' + S.mats.rustIron + ' <span title="거친 가죽" class="a1-ico">' + icoSvg('leather') + '</span>' + S.mats.roughLeather;
      } else mc.style.display = 'none';
    }
    renderQuests();
    /* 강화 버튼 — 대화창이 열려 있는 동안에는 숨긴다 */
    var ready = A1.upgradeReady();
    var upBtn = el('a1Upgrade'); if (upBtn) upBtn.classList.toggle('a1-hidden', !ready || NPC_TALK.open);
    /* 1막 3단계 해금 UI — 잠금 실루엣 · 12시 필살기 불씨 게이지/발광 */
    syncSkillHud();
    /* #70 안전 구역 전투 버튼 자동 숨김 — 모드·안전지대 변화를 HUD 에 즉시 반영 */
    syncCombatChrome(true);
    /* #60 요리 퀵슬롯(0·1번) 아이콘·개수 갱신 */
    var dkh = dogKit(); if (dkh && dkh.onHudUpdated) { try { dkh.onHudUpdated(); } catch (e) {} }
  };

  A1.upgradeReady = function () {
    if (S.upgraded || !S.heirloom) return false;
    /* #55 7단계 — 브란의 고블린 야영지 재료 회수(6단계 완료) 뒤에만 화덕에서 연마할 수 있다 */
    if (!S.quest[5] || !S.quest[5].done) return false;
    var c = CFG.UPGRADE_COSTS[2];
    return S.mats.rustIron >= c.mats.rustIron && S.mats.roughLeather >= c.mats.roughLeather && S.gold >= c.gold;
  };

  /* ------------------------------------------------------ 토스트 — 2026-12-28 수령 팝업 단일 고지
   *  박지훈 님: "유물 얻고나서 뒤에 유물얻었습니다 하면서 가로줄 여러게 뜨던데" · "그거 촌스러워" · "유품 팝업하면 끝이지"
   *  · 1회 획득 = 모던 수령 팝업(#a1ItemPop · #a1RelicPop · #a1SkillBookPop · #a1LetterPop) 1회만.
   *  · 수령 팝업이 열리는 순간 이미 떠 있던 획득 잡음 토스트(촌장 대사·여신 강림 안내)는 회수하고,
   *    팝업이 떠 있는 동안 발생하는 레거시 토스트(유품 받음·퀘스트 완료·점화 해금·기본 공격 활성화 등)는
   *    팝업이 이미 같은 내용을 알리므로 띄우지 않는다 → 가로줄 중복 0건. */
  var RECEIVE_POP_IDS = ['a1ItemPop', 'a1RelicPop', 'a1SkillBookPop', 'a1LetterPop'];
  function receivePopupOpen() {
    for (var i = 0; i < RECEIVE_POP_IDS.length; i++) {
      var p = el(RECEIVE_POP_IDS[i]);
      if (p && !p.classList.contains('a1-hidden')) return true;
    }
    return false;
  }
  /* #88① 2026-12-29 — 화면 한가운데 2줄 대형 가로줄 제거 → 상단(골드 0 G 바로 아래) 얇은 1줄 소형 알림 배너.
   *  · 동시 최대 1개만 표시(새 토스트는 큐에 넣고 앞의 것이 사라진 뒤 순차 표시) · 캐릭터·여신 시야 가림 0 */
  var TOAST_Q = [], TOAST_CUR = null, toastLifeTimer = 0, toastOutTimer = 0, toastShowCount = 0;
  function clearToasts() {
    TOAST_Q.length = 0;
    clearTimeout(toastLifeTimer); clearTimeout(toastOutTimer);
    TOAST_CUR = null;
    var host = el('a1Toast');
    if (host) while (host.firstChild) host.removeChild(host.firstChild);
  }
  function toastNext() {
    var host = el('a1Toast'); if (!host) return;
    clearTimeout(toastLifeTimer); clearTimeout(toastOutTimer);
    TOAST_CUR = null;
    while (host.firstChild) host.removeChild(host.firstChild);
    if (!TOAST_Q.length) return;
    var html = TOAST_Q.shift();
    var d = document.createElement('div');
    d.className = 'a1-toast';
    d.innerHTML = html;   /* 미니멀 SVG 아이콘 + 한글 — OS 이모지 0 */
    host.appendChild(d);
    placeToastHost(host, d);
    TOAST_CUR = d; toastShowCount++;
    toastLifeTimer = setTimeout(function () {
      d.classList.add('is-out');
      toastOutTimer = setTimeout(function () {
        if (d.parentNode) d.parentNode.removeChild(d);
        if (TOAST_CUR === d) TOAST_CUR = null;
        toastNext();
      }, 240);
    }, 2200);
  }
  /* 토스트 기둥 높이 — 기본은 골드(0 G) 칩 바로 아래 · 지역 안내 배너(#a1Zone)가 떠 있는 동안에는 배너 아래로 내려 글자 겹침 0 */
  function placeToastHost(host, d) {
    if (!host) return;
    var gEl = document.querySelector('#a1HudV3 [data-hv3id="gold"]');
    var gb = gEl ? gEl.getBoundingClientRect() : null;
    var top = (gb && gb.height > 0) ? gb.bottom + 3 : 33;
    var zone = el('a1Zone');
    if (zone) {
      var op = 0; try { op = parseFloat(getComputedStyle(zone).opacity || '0') || 0; } catch (e) { op = 0; }
      if (op > 0.05) { var zr = zone.getBoundingClientRect(); if (zr.height > 0) top = Math.max(top, zr.bottom + 2); }
    }
    host.style.top = Math.round(top) + 'px';
    /* 토스트가 우상단 [📷 2/3] 알약 왼쪽 끝까지 닿으면 그 아래로 살짝 내려겹침 0 */
    if (d && d.getBoundingClientRect) {
      var cam = el('a1CamToggle');
      if (cam) {
        var r = d.getBoundingClientRect(), cr = cam.getBoundingClientRect();
        if (cr.width > 1 && r.right > cr.left - 4 && r.left < cr.right) host.style.top = Math.round(Math.max(top, cr.bottom + 3)) + 'px';
      }
    }
  }
  function toast(html) {
    if (receivePopupOpen()) return;   /* 수령 팝업이 획득을 알리는 중 — 중복 가로줄 금지 */
    TOAST_Q.push(html);
    if (TOAST_Q.length > 5) TOAST_Q.splice(0, TOAST_Q.length - 5);
    if (!TOAST_CUR) toastNext();
  }
  A1.toast = toast;   /* #88① 다른 모듈(여관 소문·전직·공유 창고·마을 성장)도 같은 1줄 토스트 큐를 쓰게 단일 배출구 제공 */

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
    if (cls) d.setAttribute('data-kind', cls);
    if (cls === 'crit' || cls === 'ult') d.setAttribute('data-crit', '1');
    document.body.appendChild(d);
    /* #64 치명타 금색 팝업은 더 오래 · 크게 남아 타격의 무게를 보여 준다 */
    var life = cls === 'crit' ? 1280 : (cls === 'ult' ? 1250 : 820);
    setTimeout(function () { d.remove(); }, life);
  }

  /* ------------------------------------------------------ 타격감 FX (r147 오버레이 씬) — 슬래시 잔상 · 스파크/불티 · 등불 폭발 */
  var _sparkGeo = null;
  function sparkGeo() {
    if (!_sparkGeo) _sparkGeo = new T.OctahedronGeometry(0.06, 0);
    return _sparkGeo;
  }
  /* ── #64 속성 파편 지오메트리(공유) — 불티(ember)·서리 조각(shard)·번개 파편(bolt)·독기(wisp)·강철 가름(streak) ── */
  var _fxGeos = {};
  function fxGeo(shape) {
    if (_fxGeos[shape]) return _fxGeos[shape];
    if (shape === 'ember') _fxGeos[shape] = new T.OctahedronGeometry(0.055, 0);
    else if (shape === 'shard') _fxGeos[shape] = new T.TetrahedronGeometry(0.085, 0);
    else if (shape === 'bolt') _fxGeos[shape] = new T.BoxGeometry(0.024, 0.024, 0.36);
    else if (shape === 'wisp') _fxGeos[shape] = new T.SphereGeometry(0.055, 6, 5);
    else _fxGeos[shape] = new T.BoxGeometry(0.032, 0.032, 0.26);
    return _fxGeos[shape];
  }
  /** 속성 충격파 링 — 바닥에서 얇은 고리 하나가 빠르게 퍼진다(Additive · 카메라 고정) */
  function fxRing(x, z, r, color, dur, element) {
    try {
      var pal = elementDef(element);
      var R = Math.max(0.4, r || 3.0);
      var mesh = new T.Mesh(new T.RingGeometry(0.89, 1.0, 44), new T.MeshBasicMaterial({ color: color || pal.ring, transparent: true, opacity: 0.8, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, WORLD.groundY(x, z) + 0.12, z);
      mesh.scale.setScalar(R * 0.24);
      mesh.renderOrder = 5; mesh.name = 'ShockwaveRing';
      WORLD.scene.add(mesh);
      fx.push({ mesh: mesh, t: 0, dur: dur || 0.40, kind: 'shockwave', fromScale: R * 0.24, toScale: R, baseOp: 0.8, element: pal.key });
      HF.shockwaves++;
      HF.lastVfx = { type: 'ring', element: pal.key, ring: pal.ring, radius: Math.round(R * 100) / 100, at: nowMs() };
      HF.vfxByElement[pal.key] = (HF.vfxByElement[pal.key] || 0) + 1;
    } catch (e) {}
  }
  /** 맞은 지점의 작은 속성 충격파 — 빛의 원 플래시 대신 얇은 고리 + 파편으로 타격을 그린다 */
  function shockwaveAt(x, z, element, power, opts) {
    try {
      var pal = elementDef(element);
      opts = opts || {};
      var r = opts.radius || 0.46;
      var grow = opts.grow || (1.9 + 0.55 * (power || 1));
      var mesh = new T.Mesh(new T.RingGeometry(0.91, 1.0, 36), new T.MeshBasicMaterial({ color: opts.color || pal.ring, transparent: true, opacity: 0.7, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, WORLD.groundY(x, z) + 0.1, z);
      mesh.scale.setScalar(r);
      mesh.renderOrder = 5; mesh.name = 'HitShockwave';
      WORLD.scene.add(mesh);
      fx.push({ mesh: mesh, t: 0, dur: 0.26 + 0.05 * (power || 1), kind: 'shockwave', fromScale: r, toScale: r * grow, baseOp: 0.7, element: pal.key });
      HF.shockwaves++;
      HF.vfxByElement[pal.key] = (HF.vfxByElement[pal.key] || 0) + 1;
    } catch (e) {}
  }
  /* ── #64 방향성 검기 궤적 셰이더 — 부채꼴(RingGeometry) 위를 머리(head)가 쓸고 지나가며 잔상이 사라진다 ── */
  var SLASH_VS = 'varying vec2 vLocal; void main(){ vLocal = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  var SLASH_FS = [
    'precision mediump float;',
    'uniform vec3 uColorA; uniform vec3 uColorB;',
    'uniform float uPhi; uniform float uArc; uniform float uIn; uniform float uOut;',
    'uniform float uProg; uniform float uFade; uniform float uFlip;',
    'varying vec2 vLocal;',
    'void main(){',
    '  float ang = atan(vLocal.y, vLocal.x);',
    '  float d = mod(ang - uPhi + 3.14159265, 6.2831853) - 3.14159265;',
    '  float t = clamp(d / max(uArc, 0.001) + 0.5, 0.0, 1.0);',
    '  if (uFlip < 0.0) t = 1.0 - t;',
    '  float r = length(vLocal);',
    '  float rn = clamp((r - uIn) / max(0.001, (uOut - uIn)), 0.0, 1.0);',
    '  float head = mix(0.55, 1.14, uProg);',
    '  float trail = smoothstep(head - 0.72, head, t) * (1.0 - smoothstep(head, head + 0.05, t));',
    '  float rim = pow(rn, 1.9);',
    '  float bodySoft = smoothstep(0.0, 0.45, rn) * (1.0 - smoothstep(0.95, 1.0, rn));',
    '  float streak = 0.82 + 0.18 * sin(t * 92.0 + rn * 14.0 - uProg * 40.0);',
    '  float edge = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.94, 1.0, t));',
    '  float a = trail * edge * bodySoft * (0.32 + 0.85 * rim) * streak * uFade;',
    '  float wake = smoothstep(head - 0.95, head - 0.34, t) * (1.0 - smoothstep(head - 0.34, head, t));',
    '  a += wake * edge * bodySoft * rim * 0.22 * uFade;',
    '  vec3 col = mix(uColorA, uColorB, clamp(rim * 0.78 + trail * 0.3, 0.0, 1.0));',
    '  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));',
    '}'
  ].join('\n');
  /** 방향성 검기 궤적 — #45 360° 방향 정렬(phi = yaw − π/2) 유지 · 크레센트가 휘둘러지며 잔상이 남는다 */
  function spawnSlashFx(yaw, range, arc, color, opts) {
    try {
      opts = opts || {};
      arc = Math.max(0.4, Math.min(Math.PI * 2 - 0.01, arc || 2.2));
      range = Math.max(1.0, range || 2.4);
      /* #45 (2026-12-28) — 부채꼴 궤적 방향 360° 일치: RingGeometry 를 X축 −90° 로 눕히면 로컬 각도 θ → 월드 (cosθ, −sinθ).
       *   보는 방향 (sin yaw, cos yaw) 과 일치하는 중심각은 θ = yaw − π/2 (기존 π/2 − yaw 는 Z 가 뒤집힌 거울상이라
       *   아래(yaw π)로 베면 부채꼴이 반대쪽/옆으로 나가는 문제가 있었다). */
      var phi = yaw - Math.PI / 2;
      var element = opts.element || attackElement(opts.kind || 'light', opts.skillDef || null);
      var pal = elementDef(element);
      var cA = color || pal.main, cB = pal.hot;
      var inner = range * (opts.kind === 'heavy' ? 0.32 : 0.4);
      var dirX = Math.round(Math.sin(yaw) * 1000) / 1000, dirZ = Math.round(Math.cos(yaw) * 1000) / 1000;
      var flip = (HF.slashes % 2 === 1) ? -1 : 1;
      var dur = opts.dur || (opts.kind === 'heavy' ? 0.32 : 0.26);
      A1.lastSlashFx = { yaw: Math.round(yaw * 1000) / 1000, dirX: dirX, dirZ: dirZ, phi: Math.round(phi * 1000) / 1000, range: Math.round(range * 100) / 100, arc: Math.round(arc * 1000) / 1000, arcDeg: Math.round(arc * 180 / Math.PI), color: cA, element: pal.key, style: 'crescentShader', meshName: 'slashFx', outerRadius: Math.round(range * 100) / 100, innerRadius: Math.round(inner * 100) / 100, at: nowMs() };
      var geo = new T.RingGeometry(inner, range, 40, 1, phi - arc / 2, arc);
      var mat = new T.ShaderMaterial({
        uniforms: {
          uColorA: { value: new T.Color(cA) }, uColorB: { value: new T.Color(cB) },
          uPhi: { value: phi }, uArc: { value: arc }, uIn: { value: inner }, uOut: { value: range },
          uProg: { value: 0 }, uFade: { value: 1 }, uFlip: { value: flip }
        },
        vertexShader: SLASH_VS, fragmentShader: SLASH_FS,
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide
      });
      var mesh = new T.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(player.x, WORLD.groundY(player.x, player.z) + 1.02, player.z);
      mesh.renderOrder = 6; mesh.name = 'slashFx';
      WORLD.scene.add(mesh);
      fx.push({ mesh: mesh, t: 0, dur: dur, kind: 'slash', element: pal.key });
      HF.slashes++;
      HF.vfxByElement[pal.key] = (HF.vfxByElement[pal.key] || 0) + 1;
      HF.lastVfx = { type: 'slash', element: pal.key, ring: pal.main, hot: pal.hot, yaw: Math.round(yaw * 1000) / 1000, range: Math.round(range * 100) / 100, arcDeg: Math.round(arc * 180 / Math.PI), durMs: Math.round(dur * 1000), style: 'crescentShader', at: nowMs() };
    } catch (e) {}
  }
  /** 속성별 파편 버스트 — 맞은 부위에서 속성 모양(불티·서리 조각·번개·독기·강철 가름)이 튀어나간다
   *  opts.countMul (0.2~1.5) · opts.sizeMul — #88-g 보조색(액센트) 추가 파편층에 사용 */
  function burstSparks(x, y, z, kind, isCrit, element, dirX, dirZ, opts) {
    try {
      opts = opts || {};
      var cm = opts.countMul == null ? 1 : opts.countMul;
      var pal = elementDef(element);
      var pw = kind === 'ult' ? 2.0 : (kind === 'skill' ? 1.25 : (isCrit ? 1.35 : (kind === 'heavy' ? 1.15 : 0.85)));
      var n = Math.max(3, Math.round((kind === 'ult' ? 20 : (kind === 'skill' ? 13 : (isCrit ? 12 : (kind === 'heavy' ? 11 : 8)))) * (pal.key === 'holy' ? 1.15 : 1) * cm));
      var g = fxGeo(pal.shape);
      var dxb = dirX || 0, dzb = dirZ || 0;
      for (var i = 0; i < n; i++) {
        var col = i % 4 === 0 ? pal.hot : (i % 5 === 0 ? pal.dark : pal.main);
        var mat = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false });
        var m = new T.Mesh(g, mat);
        m.position.set(x + rnd(-0.16, 0.16), y + rnd(-0.22, 0.22), z + rnd(-0.16, 0.16));
        var sz = (kind === 'ult' ? 1.45 : (isCrit ? 1.2 : ((kind === 'skill' || kind === 'heavy') ? 1.08 : 0.85))) * rnd(0.75, 1.3);
        m.scale.setScalar(sz);
        var sp = pal.spread * rnd(0.45, 1.0) * pw;
        var ang = rnd(0, Math.PI * 2);
        var vx = Math.cos(ang) * sp * 0.72 + dxb * sp * 0.85;
        var vz = Math.sin(ang) * sp * 0.72 + dzb * sp * 0.85;
        var vy = pal.rise * rnd(0.7, 1.5) + rnd(0.2, 1.4);
        if (pal.shape === 'streak' || pal.shape === 'bolt') {
          m.lookAt(new T.Vector3(m.position.x + vx, m.position.y + vy, m.position.z + vz));
        }
        WORLD.scene.add(m);
        fx.push({ mesh: m, t: 0, dur: rnd(0.2, 0.4), kind: 'spark', vx: vx, vy: vy, vz: vz, grav: pal.grav + rnd(-0.8, 0.8), ownGeo: false, element: pal.key });
      }
      HF.particles += n; HF.sparkBursts++;
      HF.vfxByElement[pal.key] = (HF.vfxByElement[pal.key] || 0) + 1;
      HF.lastVfx = { type: 'burst', element: pal.key, color: pal.main, hot: pal.hot, count: n, shape: pal.shape, kind: kind, crit: !!isCrit, at: nowMs() };
    } catch (e) {}
  }
  /** 12시 필살기 《등불 심판의 낙하》 — 2026-12-26 박지훈 님 "필살기 투명빛으로" · "지금 너무 과하다":
   *  ① 반투명 황금·호박빛 그라디언트 빛기둥(바깥 opacity 0.20 · 안쪽 슬림 코어 0.28) + 바닥 반사광 0.24
   *     — AdditiveBlending · depthWrite false · 위아래 smoothstep 페이드 — 기둥 안의 주인공 실루엣과 바닥이 그대로 비쳐 보인다
   *  ② 바깥으로 퍼지는 금빛·호박빛 충격파 링 2겹(은은하게) ③ 불티 22개 ④ 화면 섬광은 CSS 에서 0.22 로 대폭 완화 */
  var ULT_GLOW_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  var ULT_GLOW_FS = [
    'precision mediump float;',
    'uniform float uTime; uniform float uFade; uniform float uOpacity; uniform vec3 uColorA; uniform vec3 uColorB; uniform float uMode;',
    'varying vec2 vUv;',
    'void main(){',
    '  float a = 0.0; vec3 col = uColorA;',
    '  if (uMode < 0.5) {',
    '    /* 빛기둥 — 위·아래로 부드럽게 사라지는 수직 그라디언트 + 천천히 흐르는 미세 결 */',
    '    float y = vUv.y;',
    '    float vert = smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.40, 1.0, y));',
    '    float streak = 0.80 + 0.20 * sin(vUv.x * 31.4 + y * 9.0 - uTime * 4.5) * sin(vUv.x * 13.0 - uTime * 2.1 + 1.3);',
    '    col = mix(uColorB, uColorA, smoothstep(0.02, 0.55, y));',
    '    a = uOpacity * uFade * vert * streak;',
    '  } else {',
    '    /* 바닥 반사광 — 중심에서 가장자리로 0 으로 사라지는 원형 그라디언트 */',
    '    float r = clamp(length((vUv - 0.5) * 2.0), 0.0, 1.0);',
    '    float ring = 1.0 - smoothstep(0.12, 1.0, r);',
    '    col = mix(uColorA, uColorB, smoothstep(0.0, 0.75, r));',
    '    a = uOpacity * uFade * ring * ring;',
    '  }',
    '  gl_FragColor = vec4(col, a);',
    '}'
  ].join('\n');
  function makeUltGlowMat(colorA, colorB, opacity, mode) {
    return new T.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uFade: { value: 1 }, uOpacity: { value: opacity }, uMode: { value: mode || 0 },
        uColorA: { value: new T.Color(colorA) }, uColorB: { value: new T.Color(colorB) }
      },
      vertexShader: ULT_GLOW_VS, fragmentShader: ULT_GLOW_FS,
      transparent: true, depthWrite: false, depthTest: true, blending: T.AdditiveBlending, side: T.DoubleSide
    });
  }
  /** 12시 필살기 《등불 심판의 낙하》 — 반투명 빛기둥 + 이중 충격파 링 + 은은한 섬광 */
  function ultBurstFx() {
    try {
      var gy = WORLD.groundY(player.x, player.z);
      /* ① 반투명 황금·호박빛 빛기둥 — 바깥 기둥(0.20) + 안쪽 슬림 코어(0.30), 위아래 그라디언트 페이드 */
      var BEAM_H = 6.6;
      var outer = new T.Mesh(new T.CylinderGeometry(0.86, 1.16, BEAM_H, 30, 1, true), makeUltGlowMat('#ffd678', '#ffb347', 0.20, 0));
      outer.position.set(player.x, gy + BEAM_H / 2, player.z);
      outer.renderOrder = 8; outer.name = 'UltBeamOuter';
      WORLD.scene.add(outer);
      fx.push({ mesh: outer, t: 0, dur: 0.70, kind: 'ultBeam', grow: 0.38 });
      var core = new T.Mesh(new T.CylinderGeometry(0.20, 0.40, BEAM_H * 0.96, 18, 1, true), makeUltGlowMat('#ffe2a0', '#ffc25a', 0.28, 0));
      core.position.set(player.x, gy + BEAM_H * 0.48, player.z);
      core.renderOrder = 9; core.name = 'UltBeamCore';
      WORLD.scene.add(core);
      fx.push({ mesh: core, t: 0, dur: 0.74, kind: 'ultBeam', grow: 0.22 });
      /* ② 바닥 반사광 — 원형 그라디언트(중심 부드럽게 · 가장자리 0) */
      var glow = new T.Mesh(new T.CircleGeometry(2.9, 36), makeUltGlowMat('#ffd678', '#ff9a3c', 0.24, 1));
      glow.rotation.x = -Math.PI / 2; glow.position.set(player.x, gy + 0.05, player.z);
      glow.renderOrder = 6; glow.name = 'UltGroundGlow';
      WORLD.scene.add(glow);
      fx.push({ mesh: glow, t: 0, dur: 0.70, kind: 'ultBeam', grow: 0.9, ground: true });
      /* ③ 바깥으로 퍼지는 금빛·호박빛 충격파 링 2겹 — 가장자리만 은은하게 */
      [[0.24, '#ffd27a', 1.0, 0.52, 0.16], [0.34, '#ff9a4a', 0.82, 0.26, 0.2]].forEach(function (r) {
        var ring = new T.Mesh(new T.RingGeometry(r[0], r[0] + r[4], 36), new T.MeshBasicMaterial({ color: r[1], transparent: true, opacity: r[3], side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(player.x, gy + 0.16, player.z);
        ring.renderOrder = 7;
        WORLD.scene.add(ring);
        fx.push({ mesh: ring, t: 0, dur: 0.62, kind: 'ringBig', maxScale: 26 * r[2], baseOp: r[3] });
      });
      /* ④ 불티 — 세 사거리에 흩어짐 */
      for (var i = 0; i < 22; i++) {
        var a = (i / 22) * Math.PI * 2 + rnd(-0.2, 0.2), dist2 = rnd(0.6, ULT_DEF.radius * 0.8);
        var mat = new T.MeshBasicMaterial({ color: i % 3 ? '#ffd76a' : '#ffb070', transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false });
        var m = new T.Mesh(sparkGeo(), mat);
        m.position.set(player.x + Math.cos(a) * dist2, gy + rnd(0.3, 1.8), player.z + Math.sin(a) * dist2);
        m.scale.setScalar(rnd(1.0, 2.0));
        WORLD.scene.add(m);
        fx.push({ mesh: m, t: 0, dur: rnd(0.35, 0.7), kind: 'spark', vx: Math.cos(a) * rnd(0.6, 2.4), vy: rnd(1.2, 3.8), vz: Math.sin(a) * rnd(0.6, 2.4), ownGeo: false });
      }
      /* ⑤ 은은한 한 번의 화면 섬광(CSS 최대 알파 0.22) */
      var fl = el('a1UltFlash');
      if (fl) { fl.classList.remove('is-on'); void fl.offsetWidth; fl.classList.add('is-on'); setTimeout(function () { fl.classList.remove('is-on'); }, 440); }
    } catch (e) {}
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * #88⑨ (2026-12-29) — 스킬 전용 다층 VFX 헬퍼 (화면 흔들림 0 · 카메라 고정)
   *   · fxDecal      : 바닥 마법진 광휘 잔상(가산 · 회전) — 코어 + 마법진
   *   · fxStreakLine : 직선 관통·돌진 궤적 띠(바닥 가산 쿼드 · 부드러운 폭)
   *   · fxRingLayer  : 색·굵기·확산을 지정하는 다층 충격파 링
   *   · fxFlare      : 짧은 가산 섬광(스프라이트 코어 · 피격 섬광)
   *   · fxPillar     : 스킬용 짧은 빛기둥(서리 파동 · 메테오 잔열)
   *   · fxMeteorFall : 하늘에서 떨어지는 운석(메테오) 시각 연출
   * ══════════════════════════════════════════════════════════════════════════ */
  var _skillDecalTex = null;
  function skillDecalTex() {
    if (_skillDecalTex) return _skillDecalTex;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grd.addColorStop(0.0, 'rgba(255,255,255,0.92)');
    grd.addColorStop(0.40, 'rgba(255,255,255,0.40)');
    grd.addColorStop(0.82, 'rgba(255,255,255,0.12)');
    grd.addColorStop(1.0, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    /* 8갈래 마법진 눈금 — 중심에서 뻗는 가는 선 + 바깥 고리 */
    g.strokeStyle = 'rgba(255,255,255,0.78)'; g.lineWidth = 2.2;
    for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4; g.beginPath(); g.moveTo(64 + Math.cos(a) * 26, 64 + Math.sin(a) * 26); g.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); g.stroke(); }
    g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.lineWidth = 3; g.stroke();
    _skillDecalTex = new T.CanvasTexture(c);
    return _skillDecalTex;
  }
  var _streakTex = null;
  function streakTex() {
    if (_streakTex) return _streakTex;
    var c = document.createElement('canvas'); c.width = 64; c.height = 16;
    var g = c.getContext('2d');
    var grd = g.createLinearGradient(0, 0, 64, 0);
    grd.addColorStop(0.0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.36, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.5, 'rgba(255,255,255,1)');
    grd.addColorStop(0.64, 'rgba(255,255,255,0.55)');
    grd.addColorStop(1.0, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 16);
    _streakTex = new T.CanvasTexture(c);
    return _streakTex;
  }
  function vfxLayerCount() { HF.vfxLayers = (HF.vfxLayers || 0) + 1; }
  function fxDecal(x, z, r, color, dur, op, spinSeed) {
    try {
      var mesh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: skillDecalTex(), color: color, transparent: true, opacity: op == null ? 0.85 : op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = spinSeed || 0;
      mesh.position.set(x, WORLD.groundY(x, z) + 0.09, z);
      mesh.scale.set(r * 2, r * 2, 1);
      mesh.renderOrder = 4; mesh.name = 'SkillDecal';
      WORLD.scene.add(mesh);
      fx.push({ mesh: mesh, t: 0, dur: dur || 0.52, kind: 'decal', baseOp: op == null ? 0.85 : op, spin: (spinSeed ? 0 : rnd(-1.1, 1.1)), grow: 0.34, s0: r * 2 });
      vfxLayerCount();
    } catch (e) {}
  }
  function fxStreakLine(x0, z0, yaw, len, width, color, dur, op) {
    try {
      var grp = new T.Group();
      grp.position.set(x0, WORLD.groundY(x0, z0) + 0.17, z0);
      grp.rotation.y = yaw; grp.name = 'SkillStreak';
      var mesh = new T.Mesh(new T.PlaneGeometry(width, len), new T.MeshBasicMaterial({ map: streakTex(), color: color, transparent: true, opacity: op == null ? 0.9 : op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      mesh.rotation.x = Math.PI / 2; mesh.position.z = len / 2; mesh.renderOrder = 5;
      grp.add(mesh); WORLD.scene.add(grp);
      fx.push({ mesh: grp, t: 0, dur: dur || 0.44, kind: 'streak', baseOp: op == null ? 0.9 : op });
      vfxLayerCount();
    } catch (e) {}
  }
  function fxRingLayer(x, z, r, color, dur, op, thick) {
    try {
      var th = Math.max(0.035, Math.min(0.5, thick || 0.12));
      var mesh = new T.Mesh(new T.RingGeometry(1 - th, 1, 48), new T.MeshBasicMaterial({ color: color, transparent: true, opacity: op == null ? 0.85 : op, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, WORLD.groundY(x, z) + 0.14, z);
      var R = Math.max(0.4, r || 3.0);
      mesh.scale.setScalar(R * 0.16);
      mesh.renderOrder = 6; mesh.name = 'SkillRing';
      WORLD.scene.add(mesh);
      fx.push({ mesh: mesh, t: 0, dur: dur || 0.46, kind: 'shockwave', fromScale: R * 0.16, toScale: R, baseOp: op == null ? 0.85 : op });
      vfxLayerCount();
    } catch (e) {}
  }
  function fxFlare(x, y, z, color, size, dur, op) {
    try {
      var s = spellSprite(color, op == null ? 0.9 : op, size || 1.6); s.name = 'SkillFlare'; s.position.set(x, y, z); WORLD.scene.add(s);
      fx.push({ mesh: s, t: 0, dur: dur || 0.22, kind: 'trail', baseOp: op == null ? 0.9 : op, s0: size || 1.6, vx: 0, vy: 0.05, vz: 0 });
      vfxLayerCount();
    } catch (e) {}
  }
  function fxPillar(x, z, radius, height, colorA, colorB, opacity, dur) {
    try {
      var gy = WORLD.groundY(x, z);
      var m = new T.Mesh(new T.CylinderGeometry(radius * 0.82, radius, height, 22, 1, true), makeUltGlowMat(colorA, colorB, opacity || 0.22, 0));
      m.position.set(x, gy + height / 2, z); m.renderOrder = 8; m.name = 'SkillPillar';
      WORLD.scene.add(m);
      fx.push({ mesh: m, t: 0, dur: dur || 0.5, kind: 'ultBeam', grow: 0.42 });
      vfxLayerCount();
    } catch (e) {}
  }
  /** 하늘에서 떨어지는 운석 — dur 뒤 착탄 지점(x,z)의 지면에 닿는다(피해·폭발은 호출측이 지연 판정으로 처리) */
  function fxMeteorFall(x, z, r, elKey, accentKey, delay) {
    try {
      var pal = elementDef(elKey), acc = elementDef(accentKey || elKey);
      var gy = WORLD.groundY(x, z), startY = gy + 12.5, d = Math.max(0.12, delay || 0.45);
      var g = new T.Group(); g.name = 'SkillMeteor';
      var halo = spellSprite(pal.dark, 0.5, 2.9); g.add(halo);
      var glow = spellSprite(pal.main, 0.88, 1.9); g.add(glow);
      var core = spellSprite(pal.hot, 0.96, 0.9); g.add(core);
      var accS = spellSprite(acc.main, 0.7, 1.1); accS.position.set(0.25, -0.2, 0); g.add(accS);
      var gem = new T.Mesh(new T.OctahedronGeometry(0.24, 0), new T.MeshBasicMaterial({ color: pal.hot, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
      gem.name = 'meteorGem'; g.add(gem);
      g.position.set(x - 1.4, startY, z - 1.0);
      WORLD.scene.add(g);
      fx.push({ mesh: g, t: 0, dur: d, kind: 'meteor', sx: x - 1.4, sy: startY, sz: z - 1.0, ex: x, ey: gy + 0.4, ez: z, gem: gem, halo: halo });
      vfxLayerCount();
    } catch (e) {}
  }
  var SKILL_DELAYED = [];   /* #88⑨ 지연 판정 큐(메테오 착탄 · 화살 비 한 발씩) — updatePlayer 에서 감소 */
  function delayDo(t, fn) { SKILL_DELAYED.push({ t: Math.max(0.001, +t || 0.001), fn: fn }); }
  function tickDelayed(dt) {
    for (var i = SKILL_DELAYED.length - 1; i >= 0; i--) {
      SKILL_DELAYED[i].t -= dt;
      if (SKILL_DELAYED[i].t <= 0) { var d = SKILL_DELAYED.splice(i, 1)[0]; try { d.fn(); } catch (e) {} }
    }
  }

  /* ------------------------------------------------------ 퀘스트 (#55 1막 메인 10단계)
   *  idx 0 상자 → 1 편지 → 2 빛기둥 → 3 들짐승 → 4 화덕 길 → 5 고블린 → 6 유품 연마 → 7 망루 실종 → 8 정찰대장 → 9 최종 보고 */
  function questProgress(idx, n, silent) {
    var q = S.quest[idx], cfg = CFG.QUESTS[idx];
    if (!q || !cfg || q.done) return;
    q.count += (n || 1);
    if (q.count >= cfg.target) {
      q.done = true;
      /* silent=true — 수령 팝업이 획득을 이미 알렸으므로 「퀘스트 완료」 가로줄을 겹쳐 띄우지 않는다 */
      if (!silent) toast(icoSvg('scroll') + ' 퀘스트 완료 — ' + cfg.title);
      if (idx === 0) { gainExp(12); }
      if (idx === 1) { gainExp(20); }
      if (idx === 2) { gainExp(30); }
      if (idx === 3) { gainExp(30); S.gold += 40; toast(icoSvg('coin') + ' 보상 +40G'); }
      if (idx === 4) { gainExp(20); }
      if (idx === 5) {
        /* #55 6단계 보상 — 고블린 야영지에서 빼앗긴 재료를 되찾는다 (유품 연마 재료가 반드시 모이도록 보충 · 골드 +80) */
        var addI = Math.max(0, 8 - (S.mats.rustIron || 0)), addL = Math.max(0, 4 - (S.mats.roughLeather || 0));
        S.mats.rustIron = (S.mats.rustIron || 0) + addI; S.mats.roughLeather = (S.mats.roughLeather || 0) + addL;
        S.gold += 80;
        toast(icoSvg('iron') + ' 빼앗긴 재료를 되찾았다 — 녹슨 철조각 +' + addI + ' · 거친 가죽 +' + addL + ' · ' + icoSvg('coin') + ' +80 G · 브란의 화덕으로 가자');
        gainExp(60);
      }
      if (idx === 6) {
        gainExp(40);
        toast(icoSvg('hammer') + ' 브란 — “촌장님이 급하게 찾으시더군. 얼른 가 보게.”');
      }
      if (idx === 7) { gainExp(30); }
      if (idx === 8) { gainExp(60); }
      if (idx === 9) {
        S.act1Done = true; gainExp(150); S.gold += 120;
        toast(icoSvg('lantern') + ' 《아덴성으로 향하는 2막이 열린다》 — 1막 완료 · 보상 ' + icoSvg('coin') + ' +120 G');
      }
      if (S.tracked === 'm' + idx) S.tracked = null;
      autosave('quest');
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

  /* ------------------------------------------------------ 성장 · 장비 스탯 합산
   *  스탯은 S.equipped 슬롯 데이터의 stats 만 합산한다 (기본 → 장비 보너스). */
  function equipBonus() {
    var b = { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, speed: 0 };
    for (var i = 0; i < EQUIP_SLOT_IDS.length; i++) {
      var it = S.equipped[EQUIP_SLOT_IDS[i]];
      if (!it || !it.stats) continue;
      if (it.stats.atk) b.atk += it.stats.atk;
      if (it.stats.def) b.def += it.stats.def;
      if (it.stats.hp) b.hp += it.stats.hp;
      if (it.stats.mp) b.mp += it.stats.mp;
      if (it.stats.crit) b.crit += it.stats.crit;
      if (it.stats.speed) b.speed += it.stats.speed;
    }
    return b;
  }
  /* ── #2 이동 속도 · #3 공격 속도 단일 공식 (player_stats_speed.js = mount_system.js 와 1:1 동일) ──
   *  · player.speed(S.speed) 와 가방 스탯 표시가 같은 함수 결과를 쓴다.
   *  · 신발 등급 = 장착 신발 rarity, 장갑 등급 = 장착 장갑 rarity.
   *  · 2026-12-27 개정: 기본 도보 3.40 m/s(야외) · 실내 ×0.60 = 2.04 m/s · 도보 상한 135% (4.59 / 2.754) · 군마 175% (5.95) · 질주 210% (7.14) */
  function gaGradeFromRarity(r) { var k = rarityKey(r); return k === 'uncommon' ? 'advanced' : k; }
  function shoeGradeNow() { return gaGradeFromRarity(S.equipped.boots && S.equipped.boots.rarity); }
  function gloveGradeNow() { return gaGradeFromRarity(S.equipped.gloves && S.equipped.gloves.rarity); }
  function walkBuffPctNow() { return Number(S.walkBuffPct) || 0; }
  /* 실내(오두막·촌장집·여관·던전·우물 수로)인지 — 실내는 도보 ×0.60(기본 2.04 m/s)으로 차분하게. isOutdoorLike(inout) 와 짝을 이룬다 */
  function isIndoorLikeMode(m) { return m === 'indoor' || m === 'chief' || m === 'inn' || m === 'dungeon' || m === 'well'; }
  function moveSpeedInfo(shoeOverride) {
    var W = wired(), m = W && W.mount;
    var shoeG = (shoeOverride === undefined) ? shoeGradeNow() : gaGradeFromRarity(shoeOverride && shoeOverride.rarity);
    var indoorNow = isIndoorLikeMode(A1.mode);
    if (m && typeof m.getMoveSpeed === 'function' && shoeOverride === undefined) {
      try {
        m.setEquip({ shoeGrade: shoeG, walkBuffPct: walkBuffPctNow() });
        return m.getMoveSpeed({ indoor: indoorNow });
      } catch (e) { /* 아래 공식으로 폴백 */ }
    }
    if (W && W.computeMoveSpeed) {
      try { return W.computeMoveSpeed({ shoeGrade: shoeG, walkBuffPct: walkBuffPctNow(), indoor: indoorNow }); } catch (e2) { /* 폴백 */ }
    }
    var c = CFG.CLASSES[S.classId];
    return { speed: c.base.speed, percent: Math.round(c.base.speed / 3.4 * 100), multiplier: 1, mounted: false, charging: false, indoor: indoorNow };
  }
  function attackSpeedInfo() {
    var W = wired();
    var wType = (weaponRuleNow() || {}).spd || CLASS_WEAPON_TYPE[S.classId] || 'one_hand_sword';
    /* #74 민첩 +1 → 공격 속도 +1% (기본 5 초과 분배분) — 단일 전투 공식 */
    var st = (W && W.stats) ? W.stats.getState() : null;
    var sDex = st ? Math.max(0, st.stats.dex - 5) : 0;
    if (W && W.computeAttackSpeed) {
      try {
        var r = W.computeAttackSpeed({ weaponType: wType, gloveGrade: gloveGradeNow(), atkSpeedBonus: sDex * 0.01 });
        if (r && r.ok) return r;
      } catch (e) { /* 폴백 */ }
    }
    var c = CFG.CLASSES[S.classId];
    return { ok: true, effectiveCd: c.attack.cd, percent: 100, weaponNameKo: '무기', baseCd: c.attack.cd, attacksPerSecond: 1 / c.attack.cd };
  }
  /* 2026-12-28 #74 — 캐릭터 창 v3 · 가방 스탯 비교 공용: 단일 전투 공식 입력값(computeCharacterSheet input) */
  function gloveBonusPctNow() {
    var W = wired(); var wType = (weaponRuleNow() || {}).spd || CLASS_WEAPON_TYPE[S.classId] || 'one_hand_sword';
    var glv = 0;
    if (W && W.computeAttackSpeed) { try { var ar0 = W.computeAttackSpeed({ weaponType: wType, gloveGrade: gloveGradeNow() }); if (ar0 && ar0.ok) glv = Math.round(ar0.gloveBonus * 10000) / 100; } catch (e) { /* noop */ } }
    return glv;
  }
  function charSheetInput(b, statsObj) {
    var c = CFG.CLASSES[S.classId], g = c.growth;
    return {
      classId: S.classId, level: S.level,
      stats: statsObj || { str: 5, dex: 5, int: 5, vit: 5 },
      classBase: c.base, growth: g,
      equip: {
        atk: b.atk, def: b.def, hp: b.hp, mp: b.mp,
        critPct: Math.round(b.crit * 10000) / 100,
        weaponAtk: (S.equipped.weapon && S.equipped.weapon.stats && S.equipped.weapon.stats.atk) || 0,
        gloveBonusPct: gloveBonusPctNow(), atkSpeedBonusPct: 0
      }
    };
  }
  function recalcStats() {
    var c = CFG.CLASSES[S.classId];
    var g = c.growth, lv = S.level - 1, b = equipBonus();
    var W = wired();
    var st = null;
    if (W && W.stats) { try { st = W.stats.getState(); } catch (e) { st = null; } }
    /* 2026-12-28 #74 — 단일 전투 공식(act1_combat_formula.js computeCharacterSheet) 하나로 전부 계산한다.
     *  · 공격력 = 직업 기본 + 레벨 성장 + 장비 합 + 스탯 매핑(힘 +2 · 궁수/도적 민첩 +2 · 마법사 지능 +2)
     *  · 방어력 = 직업 기본 + 장비 합 + 체력 분배×1 · 생명력 = 기본 + 성장 + 장비 + 체력 분배×12
     *  · 마나 = 기본 + 성장 + 장비 + 지능 분배×8
     *  · 치명타 8% / 150% (1:2 황금비) · 회피 +0.4%/민첩 · 공속 +1%/민첩 (상한 60% / 35% / 180%) */
    var CF = combatFormula();
    var sheet = null;
    if (CF && CF.computeCharacterSheet) {
      try { sheet = CF.computeCharacterSheet(charSheetInput(b, st ? st.stats : null)); } catch (e) { sheet = null; }
    }
    if (sheet) {
      S.atk = sheet.attackPower; S.def = sheet.defense; S.maxHp = sheet.maxHp; S.maxMp = sheet.maxMp;
      S.crit = sheet.critChanceFraction; S.critDmg = sheet.critDamageMult; S.dodge = sheet.dodgeFraction;
      S.mainStatMult = sheet.mainStatMult; S.sheet = sheet;
    } else {
      /* 폴백 — 공식 모듈을 못 불러온 경우의 구 계산 (정상 경로에서는 도달하지 않는다) */
      var sStr = st ? st.stats.str - 5 : 0, sDex = st ? st.stats.dex - 5 : 0, sInt = st ? st.stats.int - 5 : 0, sVit = st ? st.stats.vit - 5 : 0;
      var caster = (S.classId === 'mage');
      S.def = Math.round((c.base.def + b.def + sVit * 1.0) * 10) / 10;
      S.maxHp = Math.round(c.base.hp + g.hp * lv + b.hp + sVit * 12);
      S.maxMp = Math.round(c.base.mp + g.mp * lv + b.mp + sInt * 8);
      S.atk = Math.round((c.base.atk + g.atk * lv + b.atk + sStr * 2.0 + (caster ? sInt * 2.0 : 0)) * 10) / 10;
      S.crit = Math.min(0.6, Math.round((0.08 + b.crit + sDex * 0.005) * 10000) / 10000);
      S.critDmg = 1.5; S.dodge = st ? st.derived.dodgeChancePct / 100 : 0; S.mainStatMult = 1; S.sheet = null;
    }
    /* #54 《등불의 가호》 — 공/방 +10% (15분) 보정은 단일 전투 공식 시트 값 위에 곱한다 */
    var gbm = goddessBuffActive() ? (CFG.GODDESS_BUFF || { atkMul: 1, defMul: 1 }) : null;
    if (gbm) { S.atk = Math.round(S.atk * gbm.atkMul * 10) / 10; S.def = Math.round(S.def * gbm.defMul * 10) / 10; }
    /* #60 요리 버프 — 이동 속도 버프는 moveSpeedInfo 전에 S.walkBuffPct 로 선반영 */
    var dks = dogKit(); if (dks && dks.preStats) { try { dks.preStats(S); } catch (e) {} }
    var ms = moveSpeedInfo();
    S.speed = ms.speed;
    S.moveSpeed = { speed: ms.speed, percent: ms.percent, multiplier: ms.multiplier, mounted: !!ms.mounted, charging: !!ms.charging };
    var as = attackSpeedInfo();
    S.atkSpeed = { percent: as.percent, effectiveCd: as.effectiveCd, weaponNameKo: as.weaponNameKo, baseCd: as.baseCd, attacksPerSecond: as.attacksPerSecond };
    S.atkCdBase = as.effectiveCd;
    if (dks && dks.postStats) { try { dks.postStats(S); } catch (e) {} }
  }
  function gainExp(n) {
    if (A1.qaNoExp) return;   /* QA 전용 — 테스트용 몹 처치가 레벨·서임 상태를 건드리지 않게 */
    if (S.level >= CFG.MAX_LEVEL) return;
    n = Math.round(n * (goddessBuffActive() ? ((CFG.GODDESS_BUFF || {}).expMul || 1.15) : 1));   /* #54 경험치 +15% */
    S.exp += n;
    var leveled = false;
    while (S.level < CFG.MAX_LEVEL && S.exp >= CFG.EXP_TO_NEXT[S.level - 1]) {
      S.exp -= CFG.EXP_TO_NEXT[S.level - 1];
      S.level++; leveled = true;
    }
    if (S.level >= CFG.MAX_LEVEL) S.exp = 0;
    if (leveled) {
      /* #1 레벨업 자유 스탯 — 레벨 +1 마다 미분배 포인트 +3 */
      var W = wired();
      if (W && W.stats) {
        try { var guard = 0; while (W.stats.level < S.level && guard++ < 60) { var lu = W.stats.levelUp(); if (!lu || !lu.ok) break; } } catch (e) { /* noop */ }
      }
      recalcStats(); S.hp = S.maxHp; S.mp = S.maxMp;
      toast(icoSvg('star') + ' 레벨 업! Lv ' + S.level + ' · 스탯 포인트 +3');
      sfx('level');
      levelRing();
      autosave('levelup');
      if (A1.bagOpen) renderCharSheet();
      checkRankPromotion();   /* Lv.2 도달 → 「수습 순례 기사」 서임 배너 + 북/나팔 팡파르 */
    }
    A1.updateHud();
  }

  /* ══════════ PR #843-2 직위 승급 서임 배너(rank_ceremony.js) 실연결 ══════════
   *  · 직위 승급 시 2.5초 앤틱골드 명조 서임 배너 + 북/나팔 팡파르(0원 Web Audio)
   *  · 직위 메뉴의 「서임 배너 보기」 버튼 = 테스트용 승급 확인(A1.rankCeremonyCheck(true)) */
  function showRankBanner(rankId, opts) {
    var W = wired();
    if (!W || !W.ceremony || !W.ceremony.showRankFor) return null;
    try { return W.ceremony.showRankFor(rankId, opts); } catch (e) { return null; }
  }
  function promoteAndCeremony(rankId) {
    var B = hdBridge(); var res = null;
    if (B && B.promoteRank) { try { res = B.promoteRank(rankId); } catch (e) { res = null; } }
    if (res && res.ok) {
      var banner = showRankBanner(rankId);
      try { hydrateHdUi(); A1.updateHud(); } catch (e2) { /* noop */ }
      return { promoted: true, rankId: rankId, banner: !!banner, rank: res.rank ? res.rank.nameKo : null };
    }
    return { promoted: false, reason: res ? res.reason : 'no_bridge' };
  }
  function checkRankPromotion() {
    var B = hdBridge(); if (!B) return null;
    var snap = null; try { snap = B.rankSnapshot(); } catch (e) { return null; }
    if (!snap || !snap.next) return null;
    if (snap.next.level === 2 && S.level >= 2) return promoteAndCeremony(snap.next.id);
    return null;
  }
  A1.rankCeremonyCheck = function (preview) {
    var B = hdBridge(); if (!B) return null;
    var snap = null; try { snap = B.rankSnapshot(); } catch (e) { return null; }
    if (!snap) return null;
    if (preview === false) return checkRankPromotion();
    if (snap.next) return promoteAndCeremony(snap.next.id);
    return { promoted: false, rankId: snap.rankId, banner: !!showRankBanner(snap.rankId), replay: true };
  };
  A1.showRankCeremony = function (rankId) { return showRankBanner(rankId || 'pilgrim_knight'); };
  A1.rankCeremonyState = function () {
    var W = wired(); var on = false, cur = null;
    try { on = !!(W && W.ceremony && W.ceremony.isCeremonyActive && W.ceremony.isCeremonyActive()); cur = (W && W.ceremony && W.ceremony.getActiveCeremony) ? W.ceremony.getActiveCeremony() : null; } catch (e) { /* noop */ }
    var elB = document.getElementById('rkCeremonyBanner');
    return { active: on, title: cur ? cur.titleKo : null, subtitle: cur ? cur.subtitleKo : null, durationMs: cur ? cur.durationMs : null, bannerInDom: !!elB, bannerVisible: !!(elB && elB.classList && elB.classList.contains('is-active')) };
  };
  function levelRing() {
    var m = new T.Mesh(new T.TorusGeometry(1.0, 0.06, 8, 32), new T.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.9 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(player.x, WORLD.groundY(player.x, player.z) + 0.3, player.z);
    WORLD.scene.add(m);
    fx.push({ mesh: m, t: 0, dur: 0.9, kind: 'ring' });
  }

  /* ------------------------------------------------------ 아이템 팝업(유품 수령) — 2026-12-27 모던 리뉴얼
   *  · 실사 GLB 아이콘 PNG(가방과 동일한 HEIRLOOM_GLB 매핑: 전사 장검 · 마법사 지팡이 · 도적 단검 · 궁수 활)를 중앙 스테이지에 크게 표시
   *  · 등급 배지(Lv 1 · 아버지의 유품) · 이름 · 핵심 스탯 칩(1단계 유품 · 공격력 +18)만 시선 흐름에 맞춰 정리
   *  · 수령/닫기/진행 콜백(cb) 흐름은 기존과 동일 */
  function showHeirloomPopup(cb) {
    var h = CFG.HEIRLOOM[S.classId][0];
    var g = HEIRLOOM_GLB[S.classId] || 'wpn-longsword';
    var iconSrc = glbPath(g) + '?v=1';
    var img = el('popIcon');
    if (img) { img.src = iconSrc; img.alt = ''; }
    var sheen = el('popSheen');
    if (sheen) { try { sheen.style.setProperty('--heir-mask', 'url("' + iconSrc + '")'); } catch (e) { /* noop */ } }
    el('popName').textContent = h.name;
    el('popTier').innerHTML = '<span class="a1-heir-chip a1-heir-chip--stage">1단계 유품</span><span class="a1-heir-sep" aria-hidden="true">·</span><span class="a1-heir-chip a1-heir-chip--stat">공격력 <b>+' + CFG.TIER_ATK[0] + '</b></span>';
    el('popDesc').textContent = h.desc;
    var pop = el('a1ItemPop');
    pop.classList.remove('a1-hidden');
    clearToasts();   /* 팝업이 열리면 남아 있던 토스트 가로줄은 즉시 회수 — 모던 팝업 1회만 */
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
   *   ② 없으면 내장 1.5초 정적 연출("등불이 꺼져 가던 밤, 오두막엔 오래된 편지와 상자 하나만 남았다." · Skip) → Lv 1 아버지의 유품 수령 팝업.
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
    if (el('a1FlashLine')) el('a1FlashLine').textContent = cfg.line || '등불이 꺼져 가던 밤, 오두막엔 오래된 편지와 상자 하나만 남았다.';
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
    grantGear(heirloomItem());   // 무기 슬롯이 비어 있으면 자동 장착(가방·스탯·3D 손 반영), 이미 차 있으면 가방 보관
    /* 2026-12-27 — 싼 단발 전자음(pickup 660→990Hz) → 다크 판타지 획득 사운드(heirloom: 저음 드론 + 5도·옥타브 하프 아르페지오 + 종 + 고역 잔향) */
    sfx('heirloom');
    /* 2026-12-28 — 모던 유품 팝업이 이미 획득을 알린다. 뒤따르던 레거시 토스트 3줄
     *  (아버지의 유품을 받아 들었다 · 기본 공격 활성화 · 퀘스트 완료 — 오두막의 참나무 상자) 삭제 → "유품 팝업하면 끝" */
    questProgress(0, 1, true);
    /* ① 오두막 유품(무기) 획득·자동 장착 → 큰 원(기본 공격) 활성화 (HUD 반영만, 토스트 없음) */
    if (!S.unlocked.attack) {
      S.unlocked.attack = true;
      syncSkillHud();
    }
    INDOOR_STATE.chestDone = true;
    /* 다크엔진 실내 유품 상자 — setChestOpen(1) 로 뚜껑이 활짝 열리고 유품 빛기둥이 쏟아진다 */
    if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(1);
    if (WORLD.INDOOR.chestLight) WORLD.INDOOR.chestLight.intensity = 0.25;
    if (WORLD.INDOOR.chestLock) WORLD.INDOOR.chestLock.material = new T.MeshBasicMaterial({ color: '#5a4326' });
  }
  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-26 1탄 — 오두막 오프닝 시퀀스 (박지훈 님 확정)
   *  ① 침대 기상 클로즈업(~2.3초 · 탭/이동으로 즉시 스킵) → ② 상자 쪽으로 가까이 가며 바라보거나 상호작용하면
   *  상자 클로즈업 → ③ 20초 아버지 회상 시네마(father-flashback.mp4 · 건너뛰기 ›) → ④ 상자 앞으로 복귀 →
   *  상자를 열면 유품 설명창 → 확인 시 weapon 슬롯에 자동 장착.
   * ══════════════════════════════════════════════════════════════════════════ */
  /* ── 2026-12-27: 오두막 침대 기상 4단계 자연스러운 연출 ────────────────────────────────────────
   *  박지훈 님 "침대에서 일어날때 자연스럽게 일어나야지" · "나무작대기처럼 일어나네"
   *  · 기존: player.group 을 root rotation.x(−1.52→0)로 통짜 회전 + xz 순간이동 → 나무작대기처럼 일어섰다.
   *  · 이제: root(group)는 yaw(방향)만 돌리고, 몸은 DEF-hips(골반) 위치 + 관절별 회전 델타로 구동한다
   *    (act1_hero_mixamo.js rig.setWakePose — 캐릭터 공간 축: +X=왼쪽, +Y=위, +Z=정면).
   *    ① 누움(눈뜸·숨쉬기) → ② 머리·목 먼저 들고 척추(.003→.002→.001)를 둥글게 말아 일으키며
   *    팔꿈치·손으로 매트리스를 짚어 밀기 → ③ 고관절·무릎·발목을 굽혀 몸을 침대 열린 쪽(서쪽)으로 틀며
   *    다리를 바깥으로 내려 발바닥 착지 → ④ 상체를 앞으로 숙여 무게중심을 발 위로 옮기고 무릎·골반을 펴
   *    기립 + 두 걸음으로 wake 자리(1.20, 0.00) 안착 + 작은 반동·숨고르기 → Idle(직립 대기).
   *  · 발은 2본 IK 로 바닥 목표에 붙박고, 걷기 구간은 불규칙하게 오가는 발 스케줄(왼·오·왼·오·왼·오)로 처리한다.
   *  · 스낵(키·클릭·탭)은 언제든 즉시 wakeSpot 착지로 마무리한다. */
  var WAKE = { active: false, t: 0, dur: 4.45, skipped: false, done: false, startedAt: 0, finishedAt: 0, skipSource: null, phase: '' };
  var WAKE_A = {
    /* 침대 기준표(BED): bx 2.325 · x0 1.645 · x1 3.005 · zH −2.56 · zF −0.04 · 매트리스 상면 0.495 · 누비이불 상면 0.59 · 베개 상면 0.705 */
    lie: { px: 2.325, pz: -1.40, hipY: 0.69 },                          // 누운 골반 — 머리(베개 z −2.07) · 발끝(발치판 안쪽 z ≈ −0.50)
    seat: { px: 1.80, pz: -0.88, hipY: 0.70 },                          // 침대 서쪽 가장자리(x0 1.645) 남서쪽에 앉은 골반
    yawSeat: -Math.PI / 2,                                              // 열린 쪽(서쪽 −X)을 바라보는 방향
    landT: 2.35,                                                        // 이 시점부터 발 IK(바닥 고정)
    standY: 0.920
  };
  /* 골반(월드) 키 — [t, x, z]. 1.20~2.20s 앉는 자리로 서쪽 이동(+남쪽 0.52), 3.10~4.03s 3걸음으로 wake 자리(1.20, 0.00) */
  var WAKE_P = [[0.00, 2.325, -1.40], [1.20, 2.325, -1.40], [2.20, 1.80, -0.88], [2.42, 1.80, -0.88], [3.10, 1.48, -0.88],
    [3.28, 1.432, -0.717], [3.47, 1.376, -0.525], [3.66, 1.322, -0.343], [3.85, 1.272, -0.170], [4.03, 1.2187, 0.0072], [9, 1.2187, 0.0072]];
  var WAKE_CH = {
    px: WAKE_P.map(function (k) { return [k[0], k[1]]; }),
    pz: WAKE_P.map(function (k) { return [k[0], k[2]]; }),
    /* 그룹(root) 위치 — 0~0.92s 는 기존 누운 앵커(2.325, −0.52) 유지, 이후 골반 자리를 따라간다(종료 (1.20, 0.00)) */
    gx: [[0.00, 2.325], [0.92, 2.325], [1.40, 2.2667], [2.20, 1.779], [2.42, 1.779], [3.10, 1.459], [3.28, 1.417], [3.47, 1.366], [3.66, 1.315], [3.85, 1.265], [4.03, 1.204], [4.45, 1.200], [9, 1.200]],
    gz: [[0.00, -0.52], [0.92, -0.52], [1.40, -1.3253], [2.20, -0.88], [2.42, -0.88], [3.10, -0.88], [3.28, -0.703], [3.47, -0.507], [3.66, -0.323], [3.85, -0.150], [4.03, 0.0213], [4.45, 0.000], [9, 0.000]],
    /* yaw — 앉을 땐 서쪽(−π/2) → 일어서며 걷는 방향(남남서 −0.34)으로 → 마지막에 오른쪽으로 돌아 방 안(서북서 −1.94)을 바라본다 */
    yaw: [[0.00, 0], [1.22, 0], [2.10, -Math.PI / 2], [3.05, -Math.PI / 2], [3.30, -0.80], [3.52, -0.42], [3.90, -0.34], [4.10, -0.95], [4.27, -1.85], [4.37, -1.94], [9, -1.94]],
    hipY: [[0.00, 0.690], [0.40, 0.687], [0.90, 0.700], [1.70, 0.700], [2.20, 0.690], [2.42, 0.700], [2.55, 0.712], [2.75, 0.784], [2.95, 0.858], [3.10, 0.882], [3.30, 0.848], [3.70, 0.845], [3.90, 0.848], [4.05, 0.880], [4.20, 0.915], [4.28, 0.905], [4.37, 0.921], [9, 0.920]]
  };
  /* 관절 회전 델타 키 — [t, rx, ry, rz] (캐릭터 공간 축: Rx+ = 정면으로 굽힘, Ry+ = 왼쪽으로 틀기, Rz+ = 오른쪽으로 기울기) */
  var WAKE_BONE = {
    'DEF-hips': [[0.00, -1.52, 0, 0], [1.02, -1.52, 0, 0], [1.30, -1.12, 0.05, 0.02], [1.58, -0.62, 0.10, 0.04], [1.88, -0.16, 0.04, 0.02], [2.20, 0.02, 0, 0], [2.42, 0.08, 0, 0], [2.75, 0.12, 0, 0], [3.05, 0.04, 0, 0], [3.30, -0.02, 0, 0], [4.05, -0.02, 0, 0], [4.22, 0.01, 0, 0], [4.38, 0, 0, 0], [9, 0, 0, 0]],
    'DEF-spine.001': [[0.00, -0.02, 0, 0], [0.62, -0.02, 0, 0], [0.84, 0.13, 0, 0], [1.06, 0.36, 0, 0], [1.42, 0.38, 0, 0], [1.82, 0.32, 0, 0], [2.20, 0.18, 0, 0], [2.42, 0.20, 0, 0], [2.62, 0.26, 0, 0], [2.86, 0.20, 0, 0], [3.15, 0.06, 0, 0], [3.40, 0.00, 0, 0], [4.00, 0, 0, 0], [9, 0, 0, 0]],
    'DEF-spine.002': [[0.00, -0.05, 0, 0], [0.56, -0.05, 0, 0], [0.76, 0.14, 0, 0], [0.96, 0.38, 0, 0], [1.42, 0.40, 0, 0], [1.82, 0.32, 0, 0], [2.20, 0.14, 0, 0], [2.42, 0.17, 0, 0], [2.62, 0.24, 0, 0], [2.88, 0.18, 0, 0], [3.17, 0.05, 0, 0], [3.42, 0.00, 0, 0], [4.00, 0, 0, 0], [9, 0, 0, 0]],
    'DEF-spine.003': [[0.00, -0.05, 0, 0], [0.50, -0.05, 0, 0], [0.68, 0.15, 0, 0], [0.88, 0.40, 0, 0], [1.42, 0.42, 0, 0], [1.82, 0.30, 0, 0], [2.20, 0.12, 0, 0], [2.42, 0.15, 0, 0], [2.62, 0.22, 0, 0], [2.90, 0.17, 0, 0], [3.19, 0.04, 0, 0], [3.44, 0.00, 0, 0], [3.62, -0.03, 0, 0], [3.80, 0, 0, 0], [4.00, 0, 0, 0], [9, 0, 0, 0]],
    'DEF-neck': [[0.00, 0.17, 0, 0], [0.40, 0.17, 0, 0], [0.60, 0.42, 0, 0], [0.80, 0.52, 0, 0], [1.42, 0.50, 0, 0], [1.82, 0.38, 0, 0], [2.20, 0.18, 0, 0], [2.42, 0.10, 0, 0], [2.62, 0.22, 0, 0], [2.90, 0.10, 0, 0], [3.20, 0.00, 0, 0], [4.00, 0, 0, 0], [9, 0, 0, 0]],
    'DEF-head': [[0.00, 0.10, 0, 0], [0.42, 0.10, 0, 0], [0.64, 0.22, 0, 0], [0.84, 0.30, 0, 0], [1.42, 0.28, 0, 0], [1.82, 0.20, 0, 0], [2.20, 0.08, 0, 0], [2.42, 0.04, 0, 0], [2.62, 0.10, 0, 0], [2.90, 0.04, 0, 0], [3.20, 0.00, 0, 0], [3.62, -0.02, 0, 0], [3.85, 0, 0, 0], [9, 0, 0, 0]],
    /* 왼팔 — 누운 자세 옆에 가지런히 → 매트리스 짚기 → 밀기 → 앉아 손 얹기 → 기립·걷기 스윙 */
    'DEF-upper_arm.L': [[0.00, 0.36, 0.04, 0], [0.52, 0.36, 0.04, 0], [0.80, -0.05, 0.20, 0], [1.05, -0.05, 0.22, 0], [1.35, 0.08, 0.24, 0], [1.75, 0.22, 0.24, 0], [2.05, 0.30, 0.24, 0], [2.40, 0.04, 0.22, 0], [2.72, 0.10, 0.20, 0], [2.98, -0.06, 0.14, 0], [3.25, 0.02, 0.09, 0], [3.60, 0.03, 0.05, 0], [3.95, 0.02, 0.03, 0], [4.20, 0, 0, 0], [9, 0, 0, 0]],
    'DEF-forearm.L': [[0.00, 0.06, 0.12, 0], [0.52, 0.06, 0.12, 0], [0.80, 0.32, -0.08, 0], [1.05, 0.34, -0.10, 0], [1.35, 0.34, -0.10, 0], [1.75, 0.20, -0.10, 0], [2.05, -0.18, -0.12, 0], [2.40, -0.04, -0.16, 0], [2.72, -0.10, -0.14, 0], [2.98, -0.22, -0.08, 0], [3.25, -0.14, -0.04, 0], [3.60, -0.09, 0, 0], [3.95, -0.03, 0, 0], [4.20, 0, 0, 0], [9, 0, 0, 0]],
    /* 오른팔 — 배 위에 손 얹은 누운 자세 → 매트리스 짚기 → 밀기 → 앉아 손 얹기 → 기립·걷기 스윙 */
    'DEF-upper_arm.R': [[0.00, 0.30, -0.40, 0], [0.42, 0.30, -0.40, 0], [0.78, -0.05, -0.20, 0], [1.05, -0.05, -0.22, 0], [1.35, 0.08, -0.24, 0], [1.75, 0.22, -0.24, 0], [2.05, 0.30, -0.24, 0], [2.40, 0.04, -0.22, 0], [2.72, 0.10, -0.20, 0], [2.98, -0.06, -0.14, 0], [3.25, 0.02, -0.09, 0], [3.60, 0.03, -0.05, 0], [3.95, 0.02, -0.03, 0], [4.20, 0, 0, 0], [9, 0, 0, 0]],
    'DEF-forearm.R': [[0.00, -0.35, 1.50, 0], [0.42, -0.35, 1.50, 0], [0.78, 0.32, 0.10, 0], [1.05, 0.34, 0.10, 0], [1.35, 0.34, 0.10, 0], [1.75, 0.20, 0.10, 0], [2.05, -0.18, 0.12, 0], [2.40, -0.04, 0.16, 0], [2.72, -0.10, 0.14, 0], [2.98, -0.22, 0.08, 0], [3.25, -0.14, 0.04, 0], [3.60, -0.09, 0, 0], [3.95, -0.03, 0, 0], [4.20, 0, 0, 0], [9, 0, 0, 0]],
    /* 다리 FK — 2.35s(발 IK 시작)까지. 2.35s 값은 IK 해(허벅지 −1.103·정강이 1.105·발끝 0·외전 ±0.021)와 정확히 이어지도록 맞춘다. */
    'DEF-thigh.L': [[0.00, -0.22, 0, 0], [1.00, -0.22, 0, 0], [1.20, -1.1535, 0, 0], [1.40, -1.5005, 0, 0], [1.50, -1.8595, 0, 0.01], [1.60, -1.9855, 0, 0.02], [1.70, -2.0595, 0, 0.03], [1.80, -2.2065, 0, 0.03], [1.90, -1.71, 0, 0.03], [2.00, -1.29, 0, 0.025], [2.20, -1.235, 0, -0.02], [2.35, -1.1804, 0, -0.0657]],
    'DEF-thigh.R': [[0.00, -0.22, 0, 0], [1.00, -0.22, 0, 0], [1.22, -1.1535, 0, 0], [1.42, -1.5005, 0, 0], [1.52, -1.8595, 0, -0.01], [1.62, -1.9855, 0, -0.02], [1.72, -2.0595, 0, -0.03], [1.82, -2.2065, 0, -0.03], [1.92, -1.71, 0, -0.03], [2.02, -1.29, 0, -0.025], [2.20, -1.235, 0, 0.02], [2.35, -1.1804, 0, 0.0657]],
    'DEF-shin.L': [[0.00, 0.36, 0, 0], [1.00, 0.36, 0, 0], [1.20, 1.572, 0, 0], [1.40, 1.830, 0, 0], [1.50, 2.065, 0, 0], [1.60, 2.121, 0, 0], [1.70, 2.059, 0, 0], [1.80, 2.095, 0, 0], [1.90, 1.88, 0, 0], [2.00, 1.42, 0, 0], [2.20, 1.13, 0, 0], [2.35, 1.0298, 0, 0]],
    'DEF-shin.R': [[0.00, 0.36, 0, 0], [1.00, 0.36, 0, 0], [1.22, 1.582, 0, 0], [1.42, 1.840, 0, 0], [1.52, 2.075, 0, 0], [1.62, 2.131, 0, 0], [1.71, 2.069, 0, 0], [1.80, 2.095, 0, 0], [1.90, 1.88, 0, 0], [2.00, 1.42, 0, 0], [2.20, 1.13, 0, 0], [2.35, 1.0298, 0, 0]],
    'DEF-foot.L': [[0.00, -0.06, 0, 0], [1.00, -0.06, 0, 0], [1.20, 0.821, 0, 0], [1.40, 0.645, 0, 0], [1.50, 0.509, 0, 0], [1.60, 0.477, 0, 0], [1.70, 0.458, 0, 0], [1.80, 0.344, 0, 0], [1.90, -0.011, 0, 0], [2.00, -0.03, 0, 0], [2.20, 0.14, 0, 0], [2.35, 0.0836, 0, 0]],
    'DEF-foot.R': [[0.00, -0.06, 0, 0], [1.00, -0.06, 0, 0], [1.22, 0.821, 0, 0], [1.42, 0.645, 0, 0], [1.52, 0.509, 0, 0], [1.62, 0.477, 0, 0], [1.71, 0.458, 0, 0], [1.80, 0.344, 0, 0], [1.90, -0.011, 0, 0], [2.00, -0.03, 0, 0], [2.20, 0.14, 0, 0], [2.35, 0.0836, 0, 0]],
  };
  /* 걷기 발 스케줄 — [발 'L'|'R', t0, t1, 월드 x, 월드 z] (기립 직후 → wake 자리(1.20, 0.00)·최종 yaw −1.94의 STAND 발자리) */
  var WAKE_STEPS = [
    ['L', 3.06, 3.27, 1.426, -0.447], ['R', 3.25, 3.46, 1.351, -0.689], ['L', 3.44, 3.65, 1.314, -0.136],
    ['R', 3.63, 3.84, 1.285, -0.395], ['L', 3.82, 4.02, 1.209, 0.170], ['R', 4.00, 4.20, 1.321, -0.119]
  ];
  /* 손 IK 목표(월드 x,y,z) — 매트리스·이불 위에 손을 짚어 몸을 밀어 올린다 (손목 높이 0.635 = 누비이불 상면 0.59 + 손 두께) */
  var WAKE_HANDL = [[0.70, 2.70, 0.635, -1.43], [1.10, 2.70, 0.635, -1.44], [1.45, 2.56, 0.635, -1.24], [1.80, 2.10, 0.635, -0.82], [2.10, 1.78, 0.635, -0.66], [2.45, 1.76, 0.635, -0.65], [2.76, 1.74, 0.645, -0.65], [3.05, 1.68, 0.68, -0.65]];
  var WAKE_HANDR = [[0.70, 1.95, 0.635, -1.43], [1.10, 1.95, 0.635, -1.44], [1.45, 2.02, 0.635, -1.40], [1.80, 1.87, 0.635, -1.30], [2.10, 1.79, 0.635, -1.11], [2.45, 1.78, 0.635, -1.12], [2.76, 1.76, 0.645, -1.12], [3.05, 1.70, 0.68, -1.12]];
  var WAKE_ARM_W = [[0.64, 0], [0.84, 1], [2.92, 1], [3.12, 0]];   // FK↔IK 블렌드 가중치
  /* 카메라 키 — 기상 흐름을 따라가 플레이 시점(indoorFollowPose)으로 안착 */
  var WAKE_CAMP = [[0.00, 0.36, 1.38, -1.32], [1.00, 0.42, 1.48, -1.18], [1.45, 0.52, 1.42, -0.62], [1.85, 0.62, 1.46, -0.02], [2.35, 0.82, 1.56, 0.55], [2.75, 0.95, 1.72, 0.68], [3.15, 0.95, 1.95, 1.05], [3.70, 0.86, 2.45, 2.55], [4.05, 0.79, 2.80, 4.15]];
  var WAKE_CAMA = [[0.00, 2.28, 0.72, -1.38], [1.00, 2.22, 0.80, -1.32], [1.45, 2.05, 0.86, -1.12], [1.85, 1.88, 0.84, -0.84], [2.35, 1.70, 0.84, -0.74], [2.75, 1.62, 0.88, -0.72], [3.15, 1.45, 0.92, -0.70], [3.70, 1.28, 0.95, -0.35], [4.05, 0.72, 0.90, -0.22]];
  var WAKE_EYE = null;
  var CHEST_CINE = {
    active: false, phase: 'idle', t: 0, camDur: 0.95, auto: false, skipped: false,
    startedAt: 0, endedAt: 0, from: { pos: [0, 0, 0], aim: [0, 0, 0] }, triggeredBy: null
  };
  function _smooth(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
  function _lerp3(a, b, u) { return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; }

  /* ── 2026-12-26 IMG_3634 "침대가 작아" — 침대 기준표(act1_cabin_interior_darkengine.BED)를 모듈에서 읽는다 ──
   *  · BED.lie(누운 자리) · BED.wake(기상 착지) · BED.wakeCam(기상 카메라) — 모듈 로드 전에는 config 대체값.
   *  · 실내 3D(act1_world)와 같은 모듈 URL 이라 캐시된 모듈을 그대로 받는다. */
  var CABIN_BED = null;
  try {
    import('./act1_cabin_interior_darkengine.js').then(function (M) {
      if (M && M.ANCHORS && M.ANCHORS.bed && M.ANCHORS.bed.lie) CABIN_BED = M.ANCHORS.bed;
    }).catch(function () {});
  } catch (e) { /* 모듈을 못 읽으면 config 값으로 동작 */ }
  function wakeLie() { return (CABIN_BED && CABIN_BED.lie) || W.cabin.bedLie; }
  function wakeSpot() {
    var wk = W.cabin.wake;
    if (CABIN_BED && CABIN_BED.wake) return { x: CABIN_BED.wake.x, z: CABIN_BED.wake.z, yaw: wk.yaw };
    return wk;
  }
  function wakeCamPose() { return (CABIN_BED && CABIN_BED.wakeCam) || W.cabin.wakeCam; }
  A1.cabinBed = function () { return CABIN_BED ? JSON.parse(JSON.stringify(CABIN_BED)) : null; };
  function setWakeHudHidden(on) { if (document.body) document.body.classList.toggle('a1-wake-cine', !!on); }

  var WAKE_FT = null;
  function _wch(keys, t) {
    var n = keys.length;
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    for (var i = 1; i < n; i++) {
      if (t <= keys[i][0]) {
        var a = keys[i - 1], b = keys[i], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
        u = u * u * (3 - 2 * u);
        return a[1] + (b[1] - a[1]) * u;
      }
    }
    return keys[n - 1][1];
  }
  function _wchRow(row, t) {          // [t, rx, ry, rz] 행 키 → [rx, ry, rz] (행마다 smoothstep)
    var n = row.length;
    if (t <= row[0][0]) return [row[0][1], row[0][2], row[0][3]];
    if (t >= row[n - 1][0]) return [row[n - 1][1], row[n - 1][2], row[n - 1][3]];
    for (var i = 1; i < n; i++) {
      if (t <= row[i][0]) {
        var a = row[i - 1], b = row[i], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
        u = u * u * (3 - 2 * u);
        return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
      }
    }
    return [row[n - 1][1], row[n - 1][2], row[n - 1][3]];
  }
  function _wch3(keys, t) {            // [t, x, y, z] 키 → [x, y, z]
    var n = keys.length;
    if (t <= keys[0][0]) return [keys[0][1], keys[0][2], keys[0][3]];
    if (t >= keys[n - 1][0]) return [keys[n - 1][1], keys[n - 1][2], keys[n - 1][3]];
    for (var i = 1; i < n; i++) {
      if (t <= keys[i][0]) {
        var a = keys[i - 1], b = keys[i], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
        u = u * u * (3 - 2 * u);
        return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
      }
    }
    return [keys[n - 1][1], keys[n - 1][2], keys[n - 1][3]];
  }
  /* 바닥 발자리 — 앉은 자리(A_L0/A_R0) · 최종 STAND 발자리(wake 자리 1.20, 0.00 · yaw −1.94) */
  function _wakeFeet() {
    var wk = wakeSpot(), yawE = wk.yaw, cE = Math.cos(yawE), sE = Math.sin(yawE);
    var seat = WAKE_A.seat, ys = WAKE_A.yawSeat, cs = Math.cos(ys), ss = Math.sin(ys);
    function lw(lx, lz) { return [lx * cE + lz * sE, -lx * sE + lz * cE]; }
    function lws(lx, lz) { return [seat.px + lx * cs + lz * ss, seat.pz - lx * ss + lz * cs]; }
    var hl = lw(0, -0.020), fl = lw(0.155, -0.070), fr = lw(-0.155, -0.070);   /* STAND(rest) hips char (0,0.920,−0.020) · 발목 (±0.155,0.100,−0.070) → 델타 0 */
    return {
      AL0: lws(0.115, 0.374), AR0: lws(-0.115, 0.374),
      ALend: [wk.x + fl[0], wk.z + fl[1]], ARend: [wk.x + fr[0], wk.z + fr[1]],
      Pend: [wk.x + hl[0], wk.z + hl[1]]
    };
  }
  function _wakeFoot(feet, side, t) {
    var x = side === 'L' ? feet.AL0[0] : feet.AR0[0], z = side === 'L' ? feet.AL0[1] : feet.AR0[1];
    for (var i = 0; i < WAKE_STEPS.length; i++) {
      var st = WAKE_STEPS[i]; if (st[0] !== side) continue;
      if (t <= st[1]) break;
      if (t < st[2]) {
        var u = _smooth((t - st[1]) / (st[2] - st[1]));
        return { x: x + (st[3] - x) * u, z: z + (st[4] - z) * u, lift: Math.sin(Math.PI * (t - st[1]) / (st[2] - st[1])) * 0.075 };
      }
      x = st[3]; z = st[4];
    }
    return { x: x, z: z, lift: 0 };
  }
  /* 2본 IK — 골반(월드 P·yaw)에서 바닥 발목 목표(fx, fz, lift)까지.
   *  · restpose 다리 뼈의 시상 기울기(thigh −0.0595 · shin −0.0624 rad)를 기준으로 풀어, STAND 델타 0 이면 정확히 STAND 발자리와 일치.
   *  · 반환 { thigh:[rx,0,외전], shin:[rx,0,0], foot:[rx,0,0] } — thigh 는 골반 기울기(hx)를 호출부에서 더 뺀다. */
  function _wakeLegIK(P, yaw, fx, fz, lift, side) {
    var L1E = 0.4208, L2E = 0.4008, ANK = 0.100, PT0 = -0.0595, PS0 = -0.0624;
    var dx = fx - P.x, dz = fz - P.z, c = Math.cos(yaw), s = Math.sin(yaw);
    var lx = dx * c - dz * s, lz = dx * s + dz * c;
    var down = (P.y - ANK) - (lift || 0);
    var lat = lx - side * 0.155;                          // rest 발목 옆 오프셋(±0.155) 기준 — 델타 0 = STAND 발자리
    var abd = Math.atan2(lat, Math.max(0.08, down));
    var downE = down / Math.sqrt(Math.max(0.55, Math.cos(abd)));   // 외전으로 줄어드는 수직 도달 보정
    var Ds = Math.sqrt(lz * lz + downE * downE);
    var D = Math.min(Ds, (L1E + L2E) * 0.9995);
    var cosK = Math.max(-1, Math.min(1, (D * D - L1E * L1E - L2E * L2E) / (2 * L1E * L2E)));
    var k = Math.acos(cosK);
    var phi = Math.atan2(lz, Math.max(0.05, downE));
    var phit = phi + Math.atan2(L2E * Math.sin(k), L1E + L2E * Math.cos(k));
    var phis = phit - k;
    return { thigh: [PT0 - phit, 0, abd], shin: [PS0 - phis - PT0 + phit, 0, 0], foot: [phis - PS0, 0, 0] };
  }
  /* 기상 포즈 평가 — 반환 { st(gx,gz,px,pz,yaw,hipY), rot(뼈 델타), hips(골반 캐릭터 공간) } */
  function _wakeEval(t) {
    var C = WAKE_CH, B = WAKE_BONE;
    var st = { gx: _wch(C.gx, t), gz: _wch(C.gz, t), px: _wch(C.px, t), pz: _wch(C.pz, t), yaw: _wch(C.yaw, t), hipY: _wch(C.hipY, t) };
    var rot = {};
    for (var name in B) rot[name] = _wchRow(B[name], t);
    var feet = WAKE_FT || (WAKE_FT = _wakeFeet());
    if (t >= WAKE_A.landT) {
      /* 발 IK — 골반 기울기(hips rx)가 다리로 전달되는 몫을 허벅지 델타에서 상쇄한다 */
      var hx = rot['DEF-hips'] ? rot['DEF-hips'][0] : 0;
      var P = { x: st.px, y: st.hipY, z: st.pz };
      var fl = _wakeFoot(feet, 'L', t), fr = _wakeFoot(feet, 'R', t);
      var ikL = _wakeLegIK(P, st.yaw, fl.x, fl.z, fl.lift, 1), ikR = _wakeLegIK(P, st.yaw, fr.x, fr.z, fr.lift, -1);
      rot['DEF-thigh.L'] = [ikL.thigh[0] - hx, ikL.thigh[1], ikL.thigh[2]]; rot['DEF-shin.L'] = ikL.shin; rot['DEF-foot.L'] = ikL.foot;
      rot['DEF-thigh.R'] = [ikR.thigh[0] - hx, ikR.thigh[1], ikR.thigh[2]]; rot['DEF-shin.R'] = ikR.shin; rot['DEF-foot.R'] = ikR.foot;
    }
    /* 걷기 팔 스윙 — 왼발 내딛을 때 오른팔이 앞으로 (반대 위상) */
    var swEnv = _smooth((t - 3.02) / 0.16) * (1 - _smooth((t - 3.78) / 0.14));
    if (swEnv > 0.001) {
      var sw = Math.sin(2 * Math.PI * (t - 3.06) / 0.38) * 0.13 * swEnv;
      rot['DEF-upper_arm.L'][0] += sw; rot['DEF-upper_arm.R'][0] -= sw;
      rot['DEF-forearm.L'][0] -= sw * 0.6; rot['DEF-forearm.R'][0] += sw * 0.6;
    }
    /* 누운 동안 숨쉬기(척추 미세 호흡) · 기립 직후 작은 숨고르기 */
    var br = Math.sin(t * 2.4) * 0.016 * (t < 1.6 ? 1 : Math.max(0, 1 - (t - 1.6) / 1.0));
    rot['DEF-spine.003'][0] += br; rot['DEF-spine.002'][0] += br * 0.6;
    if (t > 4.22) { rot['DEF-spine.003'][0] -= Math.sin(Math.min(1, (t - 4.22) / 0.24) * Math.PI) * 0.02; }
    var dx = st.px - st.gx, dz = st.pz - st.gz, cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
    var hipsC = [dx * cy - dz * sy, st.hipY, dx * sy + dz * cy];
    /* 마무리 크로스페이드 — 마지막 ~0.19s 동안 델타를 0(STAND 직립 대기)으로 부드럽게 섞어 Idle 전환이 이음새 없게 */
    var rf = 1 - _smooth((t - 4.26) / Math.max(0.05, (WAKE.dur - 0.01) - 4.26));
    if (rf < 0.999) {
      var kf = Math.max(0, rf);
      for (var kn in rot) { rot[kn][0] *= kf; rot[kn][1] *= kf; rot[kn][2] *= kf; }
      hipsC = [hipsC[0] * kf, hipsC[1] * kf + 0.920 * (1 - kf), hipsC[2] * kf + (-0.020) * (1 - kf)];
    }
    /* 손 IK — 매트리스 짚기/밀기/앉아 손 얹기 구간 */
    var armIK = null, aw = _wch(WAKE_ARM_W, t);
    if (aw > 0.001) {
      var clx = cy, clz = -sy;   // 캐릭터 왼쪽(+X) 월드 방향 = R_y(yaw)·(1,0,0)
      var tl = _wch3(WAKE_HANDL, t), tr = _wch3(WAKE_HANDR, t);
      armIK = {
        L: { t: tl, w: aw, pole: [tl[0] + clx * 0.9, tl[1] + 0.35, tl[2] + clz * 0.9] },
        R: { t: tr, w: aw, pole: [tr[0] - clx * 0.9, tr[1] + 0.35, tr[2] - clz * 0.9] }
      };
    }
    if (armIK) armIK.L.w *= rf; if (armIK) armIK.R.w *= rf;
    return { st: st, rot: rot, hips: hipsC, armIK: armIK };
  }
  function _wakeApply(t) {
    var ev = _wakeEval(t), st = ev.st;
    player.x = st.gx; player.z = st.gz; player.yaw = st.yaw;
    player.group.rotation.order = 'YXZ';
    player.group.position.set(st.gx, 0, st.gz);
    player.group.rotation.set(0, st.yaw, 0);
    if (player.heroRig && player.heroRig.setWakePose) player.heroRig.setWakePose({ hips: ev.hips, rot: ev.rot, armIK: ev.armIK });
    if (WAKE_EYE) WAKE_EYE.style.opacity = (0.95 * (1 - _smooth(t / 0.46))).toFixed(3);
    WAKE.phase = t < 0.45 ? 'wake-lie' : (t < 1.25 ? 'wake-curl' : (t < 2.35 ? 'wake-swing' : (t < 3.10 ? 'wake-rise' : (t < 4.20 ? 'wake-step' : 'wake-settle'))));
    return ev;
  }
  function _wakeEyeInit() {
    if (WAKE_EYE || !document.body) return;
    var d = document.getElementById('a1WakeEye');
    if (!d) {
      d = document.createElement('div'); d.id = 'a1WakeEye'; d.setAttribute('aria-hidden', 'true');
      d.style.cssText = 'position:fixed;inset:0;z-index:23;background:#000;opacity:0;pointer-events:none;';
      document.body.appendChild(d);
    }
    WAKE_EYE = d;
  }

  function startWakeOpening() {
    var wk = wakeSpot();
    WAKE.active = true; WAKE.t = 0; WAKE.skipped = false; WAKE.done = false;
    WAKE.startedAt = nowMs(); WAKE.finishedAt = 0; WAKE.skipSource = null;
    WAKE_FT = _wakeFeet();
    _wakeEyeInit();
    _wakeApply(0);
    var cp = _wch3(WAKE_CAMP, 0), ca = _wch3(WAKE_CAMA, 0);
    if (WORLD.INDOOR.cam) {
      WORLD.INDOOR.cam.position.set(cp[0], cp[1], cp[2]);
      WORLD.INDOOR.cam.lookAt(ca[0], ca[1], ca[2]);
    }
    /* 2026-12-26 IMG_3634 ③ — 기상 컷신 동안 전투 HUD(조이스틱·부채꼴·퀵슬롯·상태·미니맵·영역 배너)를 숨긴다(착지 순간 페이드 인) */
    setWakeHudHidden(true);
    A1.openingState = 'wake';
  }
  function advanceWake(dt) {
    if (!WAKE.active) return;
    WAKE.t += dt;
    if (WAKE.t >= WAKE.dur) { finishWake('auto'); return; }
    _wakeApply(WAKE.t);
  }
  function finishWake(source) {
    if (!WAKE.active) return false;
    var wk = wakeSpot();
    WAKE.active = false; WAKE.done = true; WAKE.skipped = source !== 'auto'; WAKE.skipSource = source || 'auto';
    WAKE.finishedAt = nowMs();
    if (player.heroRig && player.heroRig.setWakePose) player.heroRig.setWakePose(null);
    if (WAKE_EYE) WAKE_EYE.style.opacity = '0';
    player.x = wk.x; player.z = wk.z; player.yaw = wk.yaw;
    player.group.rotation.order = 'YXZ';
    player.group.rotation.set(0, wk.yaw, 0);
    player.group.position.set(wk.x, 0, wk.z);
    player.group.rotation.order = 'XYZ';
    A1.openingState = 'free';
    WAKE.phase = 'done';
    /* 착지·조작 시작 순간 전투 HUD 를 부드럽게 페이드 인 (act1.html #hud-v3-root transition) */
    setWakeHudHidden(false);
    /* 컷신 동안 숨겼던 영역 배너("외진 오두막")도 착지와 함께 2.6초 보여 준다 */
    zoneTimer = 2.6;
    var zb = el('a1Zone'); if (zb) zb.style.opacity = '1';
    if (player.heroRig && player.heroRig.update) { try { player.heroRig.update(0.016); } catch (e) {} }
    return true;
  }
  function skipWake(source) { return finishWake(source || 'input'); }
  A1.skipWake = skipWake;
  /* QA·검수용 — 기상 컷신을 처음부터 다시 재생(누운 자세 스틸 컷 확보). t0 를 주면 그 시점으로 시크 */
  A1.replayWake = function (t0) { if (A1.mode !== 'indoor') return false; startWakeOpening(); if (t0 != null && isFinite(+t0)) { WAKE.t = Math.max(0, Math.min(WAKE.dur - 0.001, +t0)); _wakeApply(WAKE.t); } return true; };
  A1.wakeSeek = function (t) { if (!WAKE.active) startWakeOpening(); WAKE.t = Math.max(0, Math.min(WAKE.dur - 0.001, +t || 0)); _wakeApply(WAKE.t); return { t: WAKE.t, phase: WAKE.phase }; };

  /* ② 상자 클로즈업 → ③ 20초 회상 시네마 → ④ 상자 앞 복귀 */
  function faceToChest(dt) {
    var cx = W.cabin.chest.x, cz = W.cabin.chest.z;
    var ty = Math.atan2(cx - player.x, cz - player.z);
    var d = normAngle(ty - player.yaw);
    player.yaw = player.yaw + d * Math.min(1, dt * 9);
  }
  function startChestCinema(auto, source) {
    if (INDOOR_STATE.cinemaDone || CHEST_CINE.active || FLASH.active || S.quest[0].done) return false;
    if (WAKE.active) finishWake('auto');
    if (A1.mode !== 'indoor') return false;
    CHEST_CINE.active = true; CHEST_CINE.phase = 'closeup'; CHEST_CINE.t = 0; CHEST_CINE.camDur = 0.95;
    CHEST_CINE.auto = !!auto; CHEST_CINE.skipped = false; CHEST_CINE.triggeredBy = source || (auto ? 'auto' : 'interact');
    CHEST_CINE.startedAt = nowMs(); CHEST_CINE.endedAt = 0;
    var cam = WORLD.INDOOR.cam, fp = WORLD.indoorFollowPose ? WORLD.indoorFollowPose(player.x, player.z) : null;
    CHEST_CINE.from = {
      pos: cam ? [cam.position.x, cam.position.y, cam.position.z] : (fp ? fp.pos : [0, 2.85, 4.4]),
      aim: fp ? fp.aim : [0, 0.9, 0]
    };
    player.combatT = 0;
    A1.openingState = 'chest-closeup';
    return true;
  }
  function maybeAutoChestCinema() {
    if (A1.mode !== 'indoor' || INDOOR_STATE.cinemaDone || CHEST_CINE.active || FLASH.active || WAKE.active || S.quest[0].done) return false;
    var trig = W.cabin.chestTrig, cx = W.cabin.chest.x, cz = W.cabin.chest.z;
    var dx = cx - player.x, dz = cz - player.z, d = Math.sqrt(dx * dx + dz * dz) || 0.001;
    var facing = (Math.sin(player.yaw) * dx + Math.cos(player.yaw) * dz) / d;
    if (d < trig.close || (d < trig.near && facing > trig.facing)) return startChestCinema(true, 'approach');
    return false;
  }
  function advanceChestCinema(dt) {
    if (!CHEST_CINE.active) return;
    CHEST_CINE.t += dt;
    if (CHEST_CINE.phase === 'closeup') {
      /* 주인공이 상자 쪽으로 고개를 돌린다 */
      faceToChest(dt);
      player.group.position.set(player.x, 0, player.z);
      player.group.rotation.set(0, player.yaw, 0);
      if (CHEST_CINE.t >= CHEST_CINE.camDur) {
        CHEST_CINE.phase = 'cinema'; CHEST_CINE.t = 0;
        A1.openingState = 'chest-cinema';
        /* 20초 아버지 회상 시네마 — 끝(ended) 또는 건너뛰기 › → finishFlashback → afterChestCinema */
        playFlashback(function () { afterChestCinema(); });
      }
      return;
    }
    if (CHEST_CINE.phase === 'return') {
      /* 상자 앞 자리로 돌아와 — 카메라는 상자 클로즈업 → 기본 팔로우로 부드럽게 */
      var ret = W.cabin.chestReturn;
      player.x = ret.x; player.z = ret.z; player.yaw = ret.yaw;
      player.group.position.set(ret.x, 0, ret.z);
      player.group.rotation.set(0, ret.yaw, 0);
      if (CHEST_CINE.t >= 0.75) {
        CHEST_CINE.active = false; CHEST_CINE.phase = 'idle'; CHEST_CINE.endedAt = nowMs();
        A1.openingState = 'free';
        A1.updateHud();
      }
      return;
    }
  }
  function afterChestCinema() {
    var ret = W.cabin.chestReturn;
    INDOOR_STATE.cinemaDone = true;
    CHEST_CINE.phase = 'return'; CHEST_CINE.t = 0; CHEST_CINE.camDur = 0.75;
    CHEST_CINE.skipped = !!FLASH.skipped;
    A1.openingState = 'chest-return';
    player.x = ret.x; player.z = ret.z; player.yaw = ret.yaw;
    player.group.position.set(ret.x, 0, ret.z);
    player.group.rotation.set(0, ret.yaw, 0);
    /* 회상이 끝나면 상자 앞에 선다 — 뚜껑은 닫힌 채, 이제 직접 열면 유품 수령(설명창 → 확인 시 무기 자동 장착) */
    if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(0);
    A1.updateHud();
    toast(icoSvg('lantern') + ' 아버지의 회상이 끝났다 — 참나무 상자를 열어 보자');
  }
  A1.startChestCinema = function (auto) { return startChestCinema(!!auto, 'api'); };
  A1.opening = function () {
    return {
      wake: { active: WAKE.active, t: Math.round(WAKE.t * 1000) / 1000, dur: WAKE.dur, skipped: WAKE.skipped, done: WAKE.done, skipSource: WAKE.skipSource, startedAt: WAKE.startedAt, finishedAt: WAKE.finishedAt, phase: WAKE.phase || '', hudHidden: !!(document.body && document.body.classList.contains('a1-wake-cine')) },
      chestCinema: { active: CHEST_CINE.active, phase: CHEST_CINE.phase, auto: CHEST_CINE.auto, triggeredBy: CHEST_CINE.triggeredBy, skipped: CHEST_CINE.skipped, t: Math.round(CHEST_CINE.t * 1000) / 1000, startedAt: CHEST_CINE.startedAt, endedAt: CHEST_CINE.endedAt },
      cinemaDone: INDOOR_STATE.cinemaDone, phase: A1.openingState || 'free', state: A1.openingState || 'free'
    };
  };

  /* ①·② 오프닝 카메라 오버라이드 — act1_world.updateIndoorCamera 가 매 프레임 호출 */
  function indoorCameraOverride(dt, px, pz, t) {
    if (WAKE.active) {
      /* 2026-12-27 — 기상 4단계를 따라가는 카메라: 옆모습 누움 → 상체 일으킴 → 가장자리 앉음 → 기립·걸음 → 플레이 시점(follow) 안착 */
      var wk = wakeSpot();
      var follow = WORLD.indoorFollowPose(wk.x, wk.z);
      var cpos = _wch3(WAKE_CAMP, WAKE.t), caim = _wch3(WAKE_CAMA, WAKE.t);
      var u = _smooth((WAKE.t - 4.05) / Math.max(0.2, WAKE.dur - 0.2 - 4.05));
      return { pos: _lerp3(cpos, follow.pos, u), aim: _lerp3(caim, follow.aim, u), snap: true };
    }
    if (CHEST_CINE.active && W.cabin.chestCam) {
      var cc = W.cabin.chestCam;
      var fp = WORLD.indoorFollowPose(W.cabin.chestReturn.x, W.cabin.chestReturn.z);
      if (CHEST_CINE.phase === 'closeup') {
        var u2 = _smooth(CHEST_CINE.t / CHEST_CINE.camDur);
        return { pos: _lerp3(CHEST_CINE.from.pos, cc.pos, u2), aim: _lerp3(CHEST_CINE.from.aim, cc.aim, u2), snap: true };
      }
      if (CHEST_CINE.phase === 'return') {
        var u3 = _smooth(CHEST_CINE.t / 0.75);
        return { pos: _lerp3(cc.pos, fp.pos, u3), aim: _lerp3(cc.aim, fp.aim, u3), snap: true };
      }
      if (CHEST_CINE.phase === 'cinema') return { pos: cc.pos, aim: cc.aim, snap: true };
    }
    return null;
  }

  function interactChest() {
    if (S.quest[0].done) { toast('상자는 이미 비어 있다.'); return; }
    if (FLASH.active || CHEST_CINE.active) return;
    /* 2026-12-26 1탄 — 첫 상호작용은 '상자 클로즈업 → 20초 회상'까지. 회상이 끝난 뒤 다시 열면 유품 수령. */
    if (!INDOOR_STATE.cinemaDone) { startChestCinema(false, 'interact'); return; }
    if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(0.42);
    sfx('chest');
    showHeirloomPopup(function () {
      receiveHeirloom();
      A1.updateHud();
    });
  }

  /* ── #50 문 출입 고급 연출 (1번 방식) — 문짝 스윙 + 빛줄기 틈 + 주인공 실루엣 0.4s 디졸브 + 문 소리 ── */
  function playDoorCine(kind) {
    var d = el('a1DoorCine');
    DOOR_CINE.active = true; DOOR_CINE.kind = kind || 'door'; DOOR_CINE.t = 0; DOOR_CINE.played++; DOOR_CINE.lastAt = nowMs();
    if (d) { d.setAttribute('data-kind', DOOR_CINE.kind); d.classList.remove('is-on'); void d.offsetWidth; d.classList.add('is-on'); }
    clearTimeout(DOOR_CINE.timer);
    DOOR_CINE.timer = setTimeout(function () { DOOR_CINE.active = false; var x = el('a1DoorCine'); if (x) x.classList.remove('is-on'); }, 560);
  }
  function doorSfx() { sfx('door'); layeredSfx('door'); }
  A1.doorCineState = function () {
    var d = el('a1DoorCine');
    var cs = d ? getComputedStyle(d) : null;
    return { active: DOOR_CINE.active, kind: DOOR_CINE.kind, dur: DOOR_CINE.dur, played: DOOR_CINE.played, lastAt: DOOR_CINE.lastAt, inDom: !!d, cls: d ? d.className : '', opacity: cs ? Number(cs.opacity) : 0 };
  };

  function interactDoor() {
    if (!WORLD.INDOOR.doorOpen) {
      WORLD.INDOOR.doorOpen = true;
      doorSfx();
      toast(icoSvg('door') + ' 나무 문을 열었다 — 고향 마을이 보인다');
      A1.doorOpening = true;
    }
  }

  function exitCabin(auto) {
    if (A1.mode !== 'indoor') return false;
    WORLD.exitToOutdoor(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.scene);
    /* 문밖 스폰(SPAWNS.cabinDoor) — 좌표계가 실내(로컬)에서 야외(월드)로 바뀌므로 player.x/z 도 함께 옮긴다 */
    var sp = WORLD.getOutdoorSpawn ? WORLD.getOutdoorSpawn() : { x: -19.3, z: 16.0, yaw: Math.PI / 2 };
    player.x = sp.x; player.z = sp.z; player.yaw = sp.yaw;
    A1.mode = 'outdoor';
    doorSpawnBump();
    A1.doorOpening = false;
    WORLD.INDOOR.doorOpen = false;
    if (!auto) playDoorCine('cabin-out');
    sfx('portal');
    setZone('homestead', '고향 마을 길목', '남서쪽 언덕 — 아버지의 오두막 앞');
    toast('바깥 — 익숙한 흙냄새가 난다');
    syncGoddessWorld();
    A1.updateHud();
    autosave('zone');   /* #67 — 마지막 저장 위치(밖) 갱신 */
    return true;
  }

  function reenterCabin(auto) {
    if (A1.mode !== 'outdoor') return false;
    WORLD.enterIndoor(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.INDOOR.scene);
    /* 실내 스폰(침대 옆)으로 좌표계도 되돌린다 */
    player.x = W.cabin.spawn.x; player.z = W.cabin.spawn.z; player.yaw = W.cabin.spawn.yaw;
    A1.mode = 'indoor';
    doorSpawnBump();
    WORLD.INDOOR.doorOpen = false;
    lastInteractKey = '@'; setInteract(null);   /* #75 문은 버튼 없이 자동 */
    if (!auto) playDoorCine('cabin-in');
    sfx('portal');
    setZone('cabin', '외진 오두막', '아버지가 남긴 집 — 등불 하나가 켜져 있다');
    A1.updateHud();
    autosave('zone');   /* #67 — 마지막 저장 위치(오두막 안) 갱신 */
    return true;
  }

  var INDOOR_STATE = { chestDone: false, cinemaDone: false, doorOpen: false };
  var CHIEF_STATE = { letterDone: false, visits: 0 };
  var CHIEF_MEET = { active: false, t: 0, dur: 1.15, opened: false, done: false, ran: 0, startedAt: 0, finishedAt: 0, glow: 0, phase: 'idle', line: 0, lineT: 0, lineDone: false, skipped: false, outcome: null, completes: 0, skips: 0, advances: 0, source: null };
  var DOOR_CINE = { active: false, kind: null, t: 0, dur: 0.4, played: 0, lastAt: 0, timer: 0 };
  var ORDER_POP = { open: false, opens: 0 };
  var EAST_BOSS = { intro: false, introDone: false, spawned: false, defeated: false, mobId: null, introStartedAt: 0, introEndedAt: 0 };
  Object.defineProperty(A1, 'indoor', { get: function () { return { chestDone: INDOOR_STATE.chestDone, cinemaDone: INDOOR_STATE.cinemaDone, doorOpen: WORLD.INDOOR.doorOpen }; } });
  Object.defineProperty(A1, 'chief', { get: function () { return { letterDone: CHIEF_STATE.letterDone, visits: CHIEF_STATE.visits }; } });

  /* ═══════════════════════════════════════════════════════════════════════
   * #80 촌장 만남 — 3D 촌장 .glb 클로즈업 컷신 + 대사창(확정 4문장) + 퀘스트 연동
   *  · 촌장집 첫 진입(또는 첫 대화) 시 실제 3D 촌장 본인으로 부드럽게 줌인(1.15s) → 대사창
   *  · 4문장 완주 또는 우상단 [건너뛰기] → 부드럽게 원래 시점 복귀(0.75s) → 즉시 편지 수령·퀘스트 갱신
   *  · 좌측 초상화 메달 없음 — 3D 촌장이 화면에 크게 보임
   * ═══════════════════════════════════════════════════════════════════════ */
  var CHIEF_DLG = {
    lines: [
      '…결국 그 상자를 열었구나. 밤새 창밖 등불이 유난히 흔들리길래, 네가 올 때가 됐다고 여겼다.',
      '네 아비가 떠나기 전 내게 남긴 말이 있다. \'어둠이 마을 우물까지 스미는 밤, 아이 손에 그 유품이 쥐어지거든… 그때 비로소 진실을 꺼내 달라\'고.',
      '그때는 그저 늙은이의 기우인 줄 알았지. 그런데 간밤부터 광장 성소 아래서… 오래 잠들어 있던 빛이 다시 숨을 쉬기 시작했다.',
      '가서 네 눈으로 직접 보아라. 아비가 왜 너에게 편지 한 장과 낡은 상자만 남기고 갔는지, 그 답이 성소 앞에 있을 게다.'
    ],
    T_IN: 1.15, T_OUT: 0.75, CPS: 24,
    /* 클로즈업 포즈 — 책상 남쪽에서 3D 촌장(0.62, -2.60) 상반신을 정면으로, 벽난로·사선 햇빛·먼지가 배경에 함께 잡히게 */
    camClose: { pos: [1.25, 1.52, -0.55], aim: [0.15, 1.40, -2.55], fov: 38 }
  };
  function chiefDlgRoot() { return el('a1ChiefDlg'); }
  function chiefDlgTextEl() { return el('a1ChiefDlgText'); }
  function chiefDlgLineText() { return CHIEF_DLG.lines[CHIEF_MEET.line] || ''; }
  function setChiefDlgLine(i, instant) {
    CHIEF_MEET.line = clamp(i | 0, 0, CHIEF_DLG.lines.length - 1);
    CHIEF_MEET.lineT = 0; CHIEF_MEET.lineDone = false;
    var root = chiefDlgRoot(), tx = chiefDlgTextEl();
    if (root) root.classList.remove('is-ready');
    if (tx) tx.textContent = instant ? chiefDlgLineText() : '';
    if (instant) { CHIEF_MEET.lineDone = true; if (root) root.classList.add('is-ready'); }
    return CHIEF_MEET.line;
  }
  function updateChiefDlgText() {
    var root = chiefDlgRoot(), tx = chiefDlgTextEl(); if (!tx) return;
    var full = chiefDlgLineText();
    if (CHIEF_MEET.lineDone) {
      if (tx.textContent !== full) tx.textContent = full;
      if (root) root.classList.add('is-ready');
      return;
    }
    var n = Math.floor(CHIEF_MEET.lineT * CHIEF_DLG.CPS);
    if (n >= full.length) {
      CHIEF_MEET.lineDone = true; tx.textContent = full;
      if (root) root.classList.add('is-ready');
    } else if (tx.textContent.length !== n) tx.textContent = full.slice(0, n);
  }
  function chiefDlgAdvance(src) {
    if (!CHIEF_MEET.active || CHIEF_MEET.phase !== 'talk') return false;
    if (!CHIEF_MEET.lineDone) { CHIEF_MEET.lineDone = true; CHIEF_MEET.lineT = 99; updateChiefDlgText(); return true; }
    if (CHIEF_MEET.line < CHIEF_DLG.lines.length - 1) {
      setChiefDlgLine(CHIEF_MEET.line + 1, false);
      sfx('ui');
      CHIEF_MEET.advances = (CHIEF_MEET.advances || 0) + 1;
      return true;
    }
    chiefDlgFinish('complete');
    return true;
  }
  function chiefDlgSkip() {
    if (!CHIEF_MEET.active) return false;
    CHIEF_MEET.skipped = true;
    chiefDlgFinish('skip');
    return true;
  }
  function chiefDlgFinish(reason) {
    if (!CHIEF_MEET.active || CHIEF_MEET.phase === 'out') return false;
    CHIEF_MEET.phase = 'out'; CHIEF_MEET.t = 0; CHIEF_MEET.opened = true;
    var root = chiefDlgRoot(); if (root) { root.classList.add('a1-hidden'); root.classList.remove('is-ready'); }
    CHIEF_MEET.outcome = reason || 'complete';
    if (CHIEF_MEET.outcome === 'skip') CHIEF_MEET.skips = (CHIEF_MEET.skips || 0) + 1;
    else CHIEF_MEET.completes = (CHIEF_MEET.completes || 0) + 1;
    return true;
  }
  function finishChiefMeet() { return chiefDlgFinish(CHIEF_MEET.phase === 'talk' ? 'complete' : (CHIEF_MEET.outcome || 'complete')); }
  /* P1 진행·문(#940) — 촌장 만남·편지 부여·기술서는 모두 「아버지의 유품 수령(퀘스트 1단계 q0)」 선행.
   *  유품을 열지 않았는데 편지/2단계가 완료되는 역행을 막는다. */
  function chiefPrereqMet() {
    return !!(S.heirloom && S.heirloom.stage >= 1 && S.quest && S.quest[0] && S.quest[0].done);
  }
  function grantChiefLetter(fromDialogue) {
    if (CHIEF_STATE.letterDone) return false;
    if (!chiefPrereqMet()) { DOOR_AUTO.letterGateBlocks = (DOOR_AUTO.letterGateBlocks | 0) + 1; return false; }   /* 유품/q0 미완료 — 편지·2단계 완료 금지 */
    CHIEF_STATE.letterDone = true; S.letter = true;
    if (WORLD.setChiefLetterHighlight) WORLD.setChiefLetterHighlight(1, 9);
    questProgress(1, 1, true);   /* 2단계 「촌장님께 온 편지」 완료 → 우상단 2/10 「광장 중앙의 빛」 즉시 갱신(편지 팝업이 알린다 — 중복 토스트 없음, PR #929 규칙) */
    autosave('quest');   /* 저장 보장 — 편지·퀘스트 2단계가 저장 전에 남는 일 0 (questProgress 가 조기 반환해도 확정 저장) */
    sfx('quest');          /* #81 — 얇은 '띠릭' 대신 따뜻한 저역+하프+종 완료음 */
    A1.updateHud();
    void fromDialogue;
    return true;
  }
  function chiefMeetFinalize(reason) {
    if (!CHIEF_MEET.active) return false;
    CHIEF_MEET.active = false; CHIEF_MEET.done = true; CHIEF_MEET.opened = true; CHIEF_MEET.finishedAt = nowMs(); CHIEF_MEET.glow = 0; CHIEF_MEET.phase = 'idle';
    CHIEF_MEET.outcome = reason || CHIEF_MEET.outcome || 'complete';
    document.body.classList.remove('a1-chief-cine');
    if (player.group) player.group.visible = true;
    var g = el('a1ChiefGlow'); if (g) { g.classList.remove('is-on'); g.style.opacity = '0'; }
    var root = chiefDlgRoot(); if (root) { root.classList.add('a1-hidden'); root.classList.remove('is-ready'); }
    if (WORLD.setChiefMeet) WORLD.setChiefMeet(false);
    if (WORLD.setChiefCamOverride) WORLD.setChiefCamOverride(null);
    if (WORLD.cam) { WORLD.cam.fov = 46; WORLD.cam.updateProjectionMatrix(); }
    var icam = WORLD.INDOOR && WORLD.INDOOR.cam; if (icam) { icam.fov = 50; icam.updateProjectionMatrix(); }
    if (!CHIEF_STATE.letterDone) {
      if (chiefPrereqMet()) {
        grantChiefLetter(true);
        openLetterPopup();
        autosave('quest');   /* 만남 완료·편지 수령 저장 보장 */
      } else {
        /* 유품/q0 미완료면 편지·퀘스트 완료 금지 + 다시 만날 수 있도록 done 해제 */
        CHIEF_MEET.done = false;
        DOOR_AUTO.letterGateBlocks = (DOOR_AUTO.letterGateBlocks | 0) + 1;
      }
    }
    A1.updateHud();
    return true;
  }
  function startChiefMeet(source) {
    if (CHIEF_MEET.active || CHIEF_MEET.done) return false;
    if (CHIEF_STATE.letterDone) return false;
    if (!chiefPrereqMet()) { DOOR_AUTO.letterGateBlocks = (DOOR_AUTO.letterGateBlocks | 0) + 1; return false; }   /* 유품/q0 선행 */
    CHIEF_MEET.active = true; CHIEF_MEET.t = 0; CHIEF_MEET.opened = false; CHIEF_MEET.ran++; CHIEF_MEET.startedAt = nowMs();
    CHIEF_MEET.phase = 'in'; CHIEF_MEET.line = 0; CHIEF_MEET.lineT = 0; CHIEF_MEET.lineDone = false; CHIEF_MEET.skipped = false; CHIEF_MEET.source = source || 'enter';
    if (WORLD.setChiefMeet) WORLD.setChiefMeet(true);
    if (WORLD.setChiefCamOverride) WORLD.setChiefCamOverride(chiefMeetCamOverride);
    document.body.classList.add('a1-chief-cine');
    if (player.group) player.group.visible = false;
    lastInteractKey = '@'; setInteract(null);
    var g = el('a1ChiefGlow'); if (g) g.classList.add('is-on');
    var root = chiefDlgRoot(); if (root) { root.classList.add('a1-hidden'); root.classList.remove('is-ready'); }
    if (WORLD.setChiefEntryFlare) WORLD.setChiefEntryFlare(1);
    sfx('ui');
    return true;
  }
  function _sm01(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
  function chiefMeetCamOverride(dt, px, pz) {
    if (!CHIEF_MEET.active) return null;
    /* 기본 팔로우 포즈 (updateChiefCamera 와 같은 식) */
    var tx = clamp(px, -2.4, 2.6), tz = clamp(pz, -1.6, 2.2);
    var gx = tx * 0.40 + 0.85, gz = tz + 3.15 + 1.75;
    var basePos = [clamp(gx, -1.6, 3.0), 3.45, clamp(gz, 5.2, 6.55)];
    var baseAim = [tx * 0.46 + 0.22, 0.86, tz * 0.46 - 0.32];
    var C = CHIEF_DLG.camClose;
    var u;
    if (CHIEF_MEET.phase === 'in') u = _sm01(CHIEF_MEET.t / CHIEF_DLG.T_IN);
    else if (CHIEF_MEET.phase === 'talk') u = 1;
    else if (CHIEF_MEET.phase === 'out') u = 1 - _sm01(CHIEF_MEET.t / CHIEF_DLG.T_OUT);
    else u = 0;
    var cpos = [C.pos[0], C.pos[1], C.pos[2]], caim = [C.aim[0], C.aim[1], C.aim[2]];
    if (u > 0.98) {
      /* 대화 중 미세한 숨쉬기 드리프트 — 생동감(0.015m 수준) */
      var dr = (WORLD._rafTime || 0);
      cpos[0] += Math.sin(dr * 0.55) * 0.014; cpos[1] += Math.sin(dr * 0.8 + 0.6) * 0.008;
      caim[0] += Math.sin(dr * 0.42 + 0.3) * 0.008;
    }
    var pos = _lerp3(basePos, cpos, u), aim = _lerp3(baseAim, caim, u);
    var fovI = 50 + (C.fov - 50) * u, fovW = 46 + (C.fov - 46) * u;
    var cam = WORLD.INDOOR && WORLD.INDOOR.cam;
    if (cam && Math.abs(cam.fov - fovI) > 0.01) { cam.fov = fovI; cam.updateProjectionMatrix(); }
    if (WORLD.cam && Math.abs(WORLD.cam.fov - fovW) > 0.01) { WORLD.cam.fov = fovW; WORLD.cam.updateProjectionMatrix(); }
    return { pos: pos, aim: aim, snap: true };
  }
  function advanceChiefMeet(dt) {
    if (!CHIEF_MEET.active) return;
    CHIEF_MEET.t += dt;
    var env = Math.sin(Math.min(1, CHIEF_MEET.t / CHIEF_DLG.T_IN) * Math.PI);
    CHIEF_MEET.glow = Math.round(env * 1000) / 1000;
    var g = el('a1ChiefGlow'); if (g) g.style.opacity = String((0.62 * env).toFixed(3));
    if (CHIEF_MEET.phase === 'in') {
      if (CHIEF_MEET.t >= CHIEF_DLG.T_IN) {
        CHIEF_MEET.phase = 'talk'; CHIEF_MEET.t = 0;
        var root = chiefDlgRoot(); if (root) root.classList.remove('a1-hidden');
        setChiefDlgLine(0, false);
        if (WORLD.setChiefEntryFlare) WORLD.setChiefEntryFlare(1);
        sfx('ui');
      }
    } else if (CHIEF_MEET.phase === 'talk') {
      CHIEF_MEET.lineT += dt;
      updateChiefDlgText();
    } else if (CHIEF_MEET.phase === 'out') {
      if (CHIEF_MEET.t >= CHIEF_DLG.T_OUT) chiefMeetFinalize(CHIEF_MEET.outcome || (CHIEF_MEET.skipped ? 'skip' : 'complete'));
    }
  }
  /* QA — #50/#80 촌장 첫 만남·대사창을 원하는 시점(t초)에 멈춰 캡처(시간 0 배율과 함께 사용) */
  A1.qaSeekChiefMeet = function (t) {
    if (!CHIEF_MEET.active) return null;
    t = Math.max(0, Number(t) || 0);
    if (t < CHIEF_DLG.T_IN) {
      CHIEF_MEET.phase = 'in'; CHIEF_MEET.t = t;
      var root0 = chiefDlgRoot(); if (root0) root0.classList.add('a1-hidden');
    } else {
      CHIEF_MEET.phase = 'talk'; CHIEF_MEET.t = 0;
      var idx = clamp(Math.floor((t - CHIEF_DLG.T_IN) / 1.6), 0, CHIEF_DLG.lines.length - 1);
      var root1 = chiefDlgRoot(); if (root1) root1.classList.remove('a1-hidden');
      setChiefDlgLine(idx, true);
    }
    var env = Math.sin(Math.min(1, CHIEF_MEET.t / CHIEF_DLG.T_IN) * Math.PI);
    CHIEF_MEET.glow = Math.round(env * 1000) / 1000;
    var g = el('a1ChiefGlow'); if (g) g.style.opacity = String((0.62 * env).toFixed(3));
    return A1.chiefMeetState();
  };
  A1.chiefMeetState = function () {
    var g = el('a1ChiefGlow'), root = chiefDlgRoot(), tx = chiefDlgTextEl(), cam = WORLD.INDOOR && WORLD.INDOOR.cam;
    return {
      active: CHIEF_MEET.active, phase: CHIEF_MEET.phase, t: Math.round(CHIEF_MEET.t * 100) / 100, dur: CHIEF_DLG.T_IN,
      opened: CHIEF_MEET.opened, done: CHIEF_MEET.done, ran: CHIEF_MEET.ran, glow: CHIEF_MEET.glow,
      glowEl: !!g, glowOn: !!(g && g.classList.contains('is-on')),
      camFov: cam ? Math.round(cam.fov * 10) / 10 : null, worldCamFov: WORLD.cam ? Math.round(WORLD.cam.fov * 10) / 10 : null,
      line: CHIEF_MEET.line, lines: CHIEF_DLG.lines.length, lineDone: !!CHIEF_MEET.lineDone,
      text: tx ? tx.textContent : '', outcome: CHIEF_MEET.outcome || null,
      completes: CHIEF_MEET.completes || 0, skips: CHIEF_MEET.skips || 0, advances: CHIEF_MEET.advances || 0,
      skipped: !!CHIEF_MEET.skipped, source: CHIEF_MEET.source || null,
      dlgVisible: !!(root && !root.classList.contains('a1-hidden')), ready: !!(root && root.classList.contains('is-ready')),
      cine: document.body.classList.contains('a1-chief-cine'),
      heroHidden: !!(player.group && player.group.visible === false)
    };
  };
  A1.chiefDlgAdvance = chiefDlgAdvance;
  A1.chiefDlgSkip = chiefDlgSkip;
  A1.chiefDlgLines = CHIEF_DLG.lines.slice();
  A1.chiefDlgSetLine = function (i, instant) { if (!CHIEF_MEET.active) return null; return setChiefDlgLine(i, instant !== false); };

  /* ═══════════════════════════════════════════════════════════════════════
   * #75 문 자동 출입 — 문에 걸어가 닿기만 하면 버튼 없이 0.3초 페이드로 자동 이동
   *  · 오두막(실내/외관) · 촌장집(실내/외관) · 여관(실내/외관)
   *  · 도착 직후 반대편 문으로 무한 왕복하지 않도록: 전환 직후 쿨타임 + 재장전(문 반경 밖으로 벗어나야 다시 무장)
   *  · 문에는 글자·버튼 없이 은은한 반투명 빛(act1_world 시그니파이어)만
   * ═══════════════════════════════════════════════════════════════════════ */
  var DOOR_AUTO = {
    fade: { active: false, t: 0, dur: 0.3, done: false, kind: null, gen: 0 },
    cd: 0, arm: true, rearmAt: null, triggers: 0, entries: 0, exits: 0, lastKind: null, lastAt: 0,
    /* P1 진행·문(#940) — commit 직전 재검증 · 모드/스폰/세대별 재무장 · 실패 복귀 · 활성 중 중복 차단 */
    reqGen: 0, pending: null, spawnGen: 0, modeGen: 0, seenMode: null, seenSpawnGen: -1,
    cancelled: 0, fails: 0, lastCancel: null, lastError: null, transitions: 0
  };
  /* 스폰 세대 — 문·계단·존 전환·이어하기로 플레이어를 새 자리에 내려놓을 때마다 +1.
   * tickDoorAuto 가 세대 변화를 감지해 그 자리 기준으로 재무장을 다시 판정한다(모드/스폰/세대별 재무장). */
  function doorSpawnBump() { DOOR_AUTO.spawnGen = (DOOR_AUTO.spawnGen | 0) + 1; return DOOR_AUTO.spawnGen; }
  /* 각 자동 문 방향이 시작되어야 하는 mode — 다른 mode 에서 불리면 페이드도 시작하지 않는다 */
  function doorKindFromMode(kind) {
    if (kind === 'cabin-out') return 'indoor';
    if (kind === 'chief-out') return 'chief';
    if (kind === 'inn-out') return 'inn';
    if (kind === 'cabin-in' || kind === 'chief-in' || kind === 'inn-in') return 'outdoor';
    return null;
  }
  function doorSpots() {
    var CH = CFG.CHIEF_HOUSE || {};
    var ex = CH.exit || { x: 1.86, z: -10.19 };
    var di = CH.doorIn || { x: 4.0, z: 1.515 };
    return {
      /* #88⑥ 2026-12-29 박지훈 님 "촌장집 입구문에 먼데도 촌장집으로 들어감" — 자동 문 진입 반경을 문진 앞 코앞(~0.6m)으로
       *  대폭 축소(기존 0.8~1.15m) · 재무장 반경은 진입 반경보다 충분히 큰 값으로 정합 유지(나가서 벗어나야 다시 무장). */
      cabinIn: { x: W.cabin.door.x, z: W.cabin.door.z, r: 0.62, mode: 'indoor', kind: 'cabin-out', rearm: { mode: 'indoor', x: W.cabin.door.x, z: W.cabin.door.z, r: 1.70 } },
      chiefIn: { x: di.x, z: di.z, r: 0.62, mode: 'chief', kind: 'chief-out', rearm: { mode: 'chief', x: di.x, z: di.z, r: 1.70 } },
      innOut: { x: INN_EXIT.x, z: INN_EXIT.z, r: 0.58, mode: 'inn', kind: 'inn-out', rearm: { mode: 'inn', x: INN_EXIT.x, z: INN_EXIT.z, r: 1.60 } },
      /* 마을 외관 — 건물 충돌체 밖 문진(촌장집은 충돌체 때문에 문 정면 닻 = 퇴장 스폰 자리) */
      cabinExt: { x: W.cabinExterior.doorX, z: W.cabinExterior.doorZ, r: 0.62, mode: 'outdoor', kind: 'cabin-in', rearm: { mode: 'outdoor', x: W.cabinExterior.doorX, z: W.cabinExterior.doorZ, r: 1.85 } },
      chiefExt: { x: ex.x, z: ex.z, r: 0.66, mode: 'outdoor', kind: 'chief-in', rearm: { mode: 'outdoor', x: ex.x, z: ex.z, r: 2.00 } },
      innExt: { x: INN_DOOR.x, z: INN_DOOR.z, r: 0.62, mode: 'outdoor', kind: 'inn-in', rearm: { mode: 'outdoor', x: INN_DOOR.x, z: INN_DOOR.z, r: 1.85 } }
    };
  }
  /* #88⑤ (2026-12-29) HUD 버튼/메뉴·창이 열린 동안의 이동·자동 문 차단 */
  var UI_TAP = { lastAt: -1e9, count: 0 };
  function hudModalBlockingNow() {
    if (typeof MENU_POP !== 'undefined' && MENU_POP && MENU_POP.open) return true;
    if (A1.questOpen) return true;
    var h = hudApi();
    return !!(h && h.isModalOpen && h.isModalOpen());   /* 스킬 선택창 · 전체 지도 모달 */
  }
  function cancelMoveInput(reason) {
    moveVec.x = 0; moveVec.y = 0;
    keys = {};
    var h = hudApi();
    if (h && h.releaseJoystick) { try { h.releaseJoystick(); } catch (e) {} }
    if (JOYSTAT) JOYSTAT.wasActive = false;
    A1.lastMoveCancel = { at: nowMs(), reason: reason || 'ui' };
    return true;
  }
  A1.cancelMoveInput = cancelMoveInput;
  function noteUiTap() {
    UI_TAP.lastAt = nowMs(); UI_TAP.count++;
    if (moveVec.x || moveVec.y) { moveVec.x = 0; moveVec.y = 0; var h = hudApi(); if (h && h.releaseJoystick) { try { h.releaseJoystick(); } catch (e) {} } }
  }
  A1.noteUiTap = noteUiTap;
  function doorAutoBlocked() {
    if (BOOTWAIT.active || S.dead) return true;
    if (A1.bagOpen || A1.charWinOpen || A1.letterOpen || NPC_TALK.open || WPS.open || A1.ardenGateOpen) return true;
    if (hudModalBlockingNow()) return true;   /* 메뉴·퀘스트·스킬·지도 열림 중 자동 문 미발동 (#88⑤) */
    if (nowMs() - UI_TAP.lastAt < 500) return true;   /* HUD 버튼 탭 직후 0.5초 — 터치 관통으로 문에 빨려 들어가지 않게 */
    if (LETTER_POP.open || SKILLBOOK_POP.open || RELIC_POP.open || NOTE_POP.open || ORDER_POP.open) return true;
    if (CHIEF_MEET.active || WAKE.active || CHEST_CINE.active || FLASH.active) return true;
    if (EXT.travel.busy) return true;
    if (A1.mode === 'east' && EXT.east && EXT.east.bossIntroActive) return true;
    if (GODDESS_FX.active) return true;
    var cin = (window.ACT1_HOOKS && window.ACT1_HOOKS.cinemaState) ? window.ACT1_HOOKS.cinemaState() : null;
    if (cin && cin.active) return true;
    return false;
  }
  function doorSpotHit(mode, x, z) {
    /* 지금 mode 의 문 반경(트리거 반경 r) 안이면 그 문 스팟 */
    var spots = doorSpots();
    for (var k in spots) { var s = spots[k]; if (s && s.mode === mode && dist(x, z, s.x, s.z) < s.r) return s; }
    return null;
  }
  function doorSpotNear(mode, x, z) {
    /* 지금 mode 의 문 재무장 반경(rearm.r) 안 — 스폰·전환 직후 무한 왕복을 막는 재장전 기준 */
    var spots = doorSpots();
    for (var k in spots) { var s = spots[k]; if (s && s.mode === mode && dist(x, z, s.x, s.z) < s.rearm.r) return s; }
    return null;
  }
  function doorFadeGo(kind) {
    if (!kind) return false;
    /* P1 — fade.done=true 이지만 아직 active(페이드 아웃 잔여)인 동안에도 재접수 차단 */
    if (DOOR_AUTO.fade.active) return false;
    if (EXT.travel.busy) return false;
    if (doorAutoBlocked()) return false;
    if (kind === 'inn-in') {
      if (zoneTravel('inn', 'fromVillage', { via: 'inn_door', source: 'auto_door' })) { DOOR_AUTO.triggers++; DOOR_AUTO.entries++; DOOR_AUTO.lastKind = kind; DOOR_AUTO.lastAt = nowMs(); DOOR_AUTO.arm = false; DOOR_AUTO.rearmAt = { mode: 'inn', x: INN_EXIT.x, z: INN_EXIT.z, r: 1.60, kind: 'inn-out' }; DOOR_AUTO.cd = 1.0; sfx('doorpass'); return true; }
      return false;
    }
    if (kind === 'inn-out') {
      if (zoneTravel('village', 'fromInn', { via: 'inn_door', source: 'auto_door' })) { DOOR_AUTO.triggers++; DOOR_AUTO.exits++; DOOR_AUTO.lastKind = kind; DOOR_AUTO.lastAt = nowMs(); DOOR_AUTO.arm = false; DOOR_AUTO.rearmAt = { mode: 'outdoor', x: INN_DOOR.x, z: INN_DOOR.z, r: 1.85, kind: 'inn-in' }; DOOR_AUTO.cd = 1.0; sfx('doorpass'); return true; }
      return false;
    }
    /* 모드 정합 — 각 방향의 출발 mode 가 아니면 페이드조차 시작하지 않는다 */
    var need = doorKindFromMode(kind);
    if (need && A1.mode !== need) return false;
    DOOR_AUTO.reqGen++;
    DOOR_AUTO.fade.active = true; DOOR_AUTO.fade.t = 0; DOOR_AUTO.fade.done = false; DOOR_AUTO.fade.kind = kind; DOOR_AUTO.fade.gen = DOOR_AUTO.reqGen;
    DOOR_AUTO.pending = { kind: kind, gen: DOOR_AUTO.reqGen, entry: (kind === 'cabin-in' || kind === 'chief-in'), prevLastKind: DOOR_AUTO.lastKind, prevLastAt: DOOR_AUTO.lastAt };
    DOOR_AUTO.triggers++; DOOR_AUTO.lastKind = kind; DOOR_AUTO.lastAt = nowMs();
    if (kind === 'cabin-in' || kind === 'chief-in') DOOR_AUTO.entries++; else DOOR_AUTO.exits++;
    setTravelFade(true, 300);
    sfx('doorpass');
    return true;
  }
  /* 전환 실패·차단 롤백 — 페이드 해제 + 시작 때 올린 카운터/마지막 기록 원복 + 같은 자리에서 다시 무장 */
  function doorAutoAbort(kind, reason) {
    var p = DOOR_AUTO.pending;
    if (p && p.kind === kind && p.gen === DOOR_AUTO.fade.gen) {
      DOOR_AUTO.triggers = Math.max(0, DOOR_AUTO.triggers - 1);
      if (p.entry) DOOR_AUTO.entries = Math.max(0, DOOR_AUTO.entries - 1); else DOOR_AUTO.exits = Math.max(0, DOOR_AUTO.exits - 1);
      DOOR_AUTO.lastKind = p.prevLastKind; DOOR_AUTO.lastAt = p.prevLastAt;
    }
    DOOR_AUTO.pending = null;
    DOOR_AUTO.fade.active = false; DOOR_AUTO.fade.t = 0; DOOR_AUTO.fade.done = false; DOOR_AUTO.fade.kind = null; DOOR_AUTO.fade.gen = 0;
    DOOR_AUTO.cancelled++; DOOR_AUTO.lastCancel = { kind: kind || null, reason: reason || 'cancelled', at: nowMs() };
    if (reason === 'transition_failed') DOOR_AUTO.fails++;
    DOOR_AUTO.arm = true; DOOR_AUTO.rearmAt = null;
    DOOR_AUTO.cd = Math.max(DOOR_AUTO.cd, 0.35);
    setTravelFade(false, 180);
    return true;
  }
  function doorAutoTransition(kind) {
    var spots = doorSpots(), sp = null, ok = false;
    if (kind === 'cabin-out') { ok = exitCabin(true) === true; sp = spots.cabinExt; }
    else if (kind === 'cabin-in') { ok = reenterCabin(true) === true; sp = spots.cabinIn; }
    else if (kind === 'chief-out') { ok = exitChiefHouse(true) === true; sp = spots.chiefExt; }
    else if (kind === 'chief-in') { ok = enterChiefHouse(true) === true; sp = spots.chiefIn; }
    if (!ok) { DOOR_AUTO.lastError = { kind: kind, reason: 'transition_failed', at: nowMs() }; return false; }
    DOOR_AUTO.pending = null;
    DOOR_AUTO.transitions++;
    if (sp) { DOOR_AUTO.arm = false; DOOR_AUTO.rearmAt = { mode: sp.rearm.mode, x: sp.rearm.x, z: sp.rearm.z, r: sp.rearm.r, kind: sp.kind }; DOOR_AUTO.cd = Math.max(DOOR_AUTO.cd, 0.9); }
    return true;
  }
  /* 재장전 — 모드/스폰 세대가 바뀐 순간 현재 자리 기준으로 다시 판정한다.
   *   · 지금 mode 의 문 재무장 반경 안에 있으면 그 문 기준으로 재장전(밖으로 걸어 나가야 무장 → 반대편 문 무한 왕복 0)
   *   · 아니면 즉시 무장 — 다른 mode 로 넘어갔다 오거나 다른 스폰으로 다시 태어나도 arm=false 에 영구히 묶이지 않는다 */
  function doorAutoRearm() {
    var m = A1.mode, sg = DOOR_AUTO.spawnGen | 0;
    var changed = (m !== DOOR_AUTO.seenMode) || (sg !== DOOR_AUTO.seenSpawnGen);
    if (changed) {
      if (m !== DOOR_AUTO.seenMode) DOOR_AUTO.modeGen++;
      DOOR_AUTO.seenMode = m; DOOR_AUTO.seenSpawnGen = sg;
      var near = doorSpotNear(m, player.x, player.z);
      if (near) { DOOR_AUTO.arm = false; DOOR_AUTO.rearmAt = { mode: m, x: near.rearm.x, z: near.rearm.z, r: near.rearm.r, kind: near.kind }; }
      else { DOOR_AUTO.arm = true; DOOR_AUTO.rearmAt = null; }
      return;
    }
    if (!DOOR_AUTO.arm && DOOR_AUTO.rearmAt) {
      var ra = DOOR_AUTO.rearmAt;
      if (m === ra.mode && dist(player.x, player.z, ra.x, ra.z) > ra.r) { DOOR_AUTO.arm = true; DOOR_AUTO.rearmAt = null; }
    }
  }
  function tickDoorAuto(dt) {
    if (DOOR_AUTO.cd > 0) DOOR_AUTO.cd = Math.max(0, DOOR_AUTO.cd - dt);
    doorAutoRearm();
    /* 0.3초 페이드 → 완전히 덮인 순간 이동 → 0.3초 페이드 아웃 */
    if (DOOR_AUTO.fade.active) {
      DOOR_AUTO.fade.t += dt;
      if (!DOOR_AUTO.fade.done && DOOR_AUTO.fade.t >= DOOR_AUTO.fade.dur) {
        DOOR_AUTO.fade.done = true;
        var kind = DOOR_AUTO.fade.kind, gen = DOOR_AUTO.fade.gen;
        var need = doorKindFromMode(kind);
        var stale = !DOOR_AUTO.pending || DOOR_AUTO.pending.kind !== kind || DOOR_AUTO.pending.gen !== gen;
        /* P1 — commit 직전 재검증: 페이드 시작 뒤에 LETTER_POP 등 차단 모달이 열렸거나 mode 가 바뀌었으면 전환 대신 롤백 */
        if (stale || doorAutoBlocked() || (need && A1.mode !== need)) {
          doorAutoAbort(kind, stale ? 'stale' : (doorAutoBlocked() ? 'blocked' : 'mode_mismatch'));
          return;
        }
        var ok = false;
        try { ok = doorAutoTransition(kind); } catch (e) { DOOR_AUTO.lastError = { kind: kind, reason: String((e && e.message) || e), at: nowMs() }; ok = false; }
        if (!ok) { doorAutoAbort(kind, 'transition_failed'); return; }
        setTravelFade(false, 300);
      }
      if (DOOR_AUTO.fade.t >= DOOR_AUTO.fade.dur + 0.36) { DOOR_AUTO.fade.active = false; DOOR_AUTO.fade.kind = null; DOOR_AUTO.fade.done = false; DOOR_AUTO.fade.gen = 0; }
      return;
    }
    if (DOOR_AUTO.cd > 0 || EXT.travel.busy || !DOOR_AUTO.arm) return;
    if (doorAutoBlocked()) return;
    var hit = doorSpotHit(A1.mode, player.x, player.z);
    if (hit) doorFadeGo(hit.kind);
  }
  A1.doorAutoState = function () {
    var sp = null; try { sp = doorSpots(); } catch (e) {}
    return {
      fade: { active: DOOR_AUTO.fade.active, t: Math.round(DOOR_AUTO.fade.t * 100) / 100, dur: DOOR_AUTO.fade.dur, done: DOOR_AUTO.fade.done, kind: DOOR_AUTO.fade.kind, gen: DOOR_AUTO.fade.gen },
      cd: Math.round(DOOR_AUTO.cd * 100) / 100, arm: DOOR_AUTO.arm, rearmAt: DOOR_AUTO.rearmAt ? { mode: DOOR_AUTO.rearmAt.mode, r: DOOR_AUTO.rearmAt.r, kind: DOOR_AUTO.rearmAt.kind || null } : null,
      triggers: DOOR_AUTO.triggers, entries: DOOR_AUTO.entries, exits: DOOR_AUTO.exits, lastKind: DOOR_AUTO.lastKind, lastAt: DOOR_AUTO.lastAt,
      spawnGen: DOOR_AUTO.spawnGen | 0, modeGen: DOOR_AUTO.modeGen | 0, reqGen: DOOR_AUTO.reqGen | 0, seenMode: DOOR_AUTO.seenMode,
      transitions: DOOR_AUTO.transitions | 0, cancelled: DOOR_AUTO.cancelled | 0, fails: DOOR_AUTO.fails | 0, lastCancel: DOOR_AUTO.lastCancel, lastError: DOOR_AUTO.lastError,
      fadeEl: !!(el('a1TravelFade') && el('a1TravelFade').classList.contains('is-on')),
      spots: sp ? Object.keys(sp).reduce(function (o, k) { o[k] = { x: Math.round(sp[k].x * 1000) / 1000, z: Math.round(sp[k].z * 1000) / 1000, r: sp[k].r, mode: sp[k].mode, kind: sp[k].kind, rearmR: sp[k].rearm.r }; return o; }, {}) : null,
      doorPromptHidden: !(interactTarget && DOOR_PROMPT_KEYS[interactTarget])
    };
  };
  A1.qaDoorFadeGo = function (kind) { return doorFadeGo(kind); };
  A1.qaDoorTick = function (dt) { tickDoorAuto(Number(dt) || 0); return A1.doorAutoState(); };   /* QA — 프레임 루프 없이 문 타이머를 결정적으로 진행 */
  A1.qaDoorSpawnBump = doorSpawnBump;

  /* ── 촌장집 실내 진입/퇴장 + 「아버지의 편지」 수령 팝업 ── */
  function enterChiefHouse(auto) {
    if (A1.mode !== 'outdoor') return false;
    if (!WORLD.enterChiefHouse) return false;
    var isAuto = !!auto;
    WORLD.enterChiefHouse(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.INDOOR.scene);
    var an = WORLD.getChiefAnchors ? WORLD.getChiefAnchors() : { spawn: W.chiefHouse ? { x: 2.82, z: 1.52, yaw: -2.59 } : null };
    player.x = an.spawn.x; player.z = an.spawn.z; player.yaw = an.spawn.yaw;
    A1.mode = 'chief';
    doorSpawnBump();
    CHIEF_STATE.visits++;
    lastInteractKey = '@'; setInteract(null);   /* #75 문은 버튼 없이 자동 — 들어오는 순간 상호작용 버튼 숨김 */
    if (!isAuto) { if (WORLD.kickChiefDoor) WORLD.kickChiefDoor(); playDoorCine('chief-in'); doorSfx(); }
    setZone('chiefHouse', '촌장집', '촌장의 서재 — 벽난로와 아덴 지도가 놓인 방');
    toast(icoSvg('door') + ' 촌장집에 들어섰다');
    sfx('portal');
    /* #80 촌장님 첫 만남 — 3D 클로즈업 컷신 + 확정 대사창(편지 받기 전 첫 방문에서만 · 유품/q0 선행) */
    if (!CHIEF_STATE.letterDone && !CHIEF_MEET.done && !LETTER_POP.open && chiefPrereqMet()) startChiefMeet('enter');
    A1.updateHud();
    autosave('zone');   /* #67 — 마지막 저장 위치(촌장집 안) 갱신 */
    return true;
  }
  function exitChiefHouse(auto) {
    if (A1.mode !== 'chief') return false;
    if (CHIEF_MEET.active) finishChiefMeet();
    WORLD.exitChiefHouse(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.scene);
    var sp = (CFG.CHIEF_HOUSE && CFG.CHIEF_HOUSE.exit) || { x: 1.86, z: -10.19, yaw: -0.134 };
    player.x = sp.x; player.z = sp.z; player.yaw = sp.yaw;
    A1.mode = 'outdoor';
    doorSpawnBump();
    if (!auto) { playDoorCine('chief-out'); doorSfx(); }
    setZone('village', '작은 고향 마을', '촌장집 앞 — 촌장의 서재에서 돌아왔다');
    if (pillarActive()) {
      if (!S.pillarNotice) { S.pillarNotice = true; autosave('quest'); }
      toast(icoSvg('lantern') + ' 광장 중앙에 빛이 보인다 — 촌장님이 말한 알 수 없는 빛이다');
    }
    toast(icoSvg('door') + ' 촌장집 밖으로 나섰다');
    sfx('portal');
    syncGoddessWorld();
    A1.updateHud();
    autosave('zone');   /* #67 — 마지막 저장 위치(촌장집 밖) 갱신 */
    return true;
  }
  var LETTER_POP = { open: false };
  function openLetterPopup() {
    if (!chiefPrereqMet()) { DOOR_AUTO.letterGateBlocks = (DOOR_AUTO.letterGateBlocks | 0) + 1; return false; }   /* 유품/q0 선행 */
    var L = (CFG.CHIEF_HOUSE && CFG.CHIEF_HOUSE.letter) || { name: '아버지의 편지', tier: '봉랍 봉인 — 아버지의 필적', desc: '' };
    var pop = el('a1LetterPop');
    if (!pop) { receiveLetter(); return true; }
    if (el('letterName')) el('letterName').textContent = L.name;
    if (el('letterTier')) el('letterTier').textContent = L.tier;
    if (el('letterDesc')) el('letterDesc').textContent = L.desc;
    pop.classList.remove('a1-hidden');
    clearToasts();   /* 편지 수령 팝업이 열리면 직전 촌장 대사 토스트 가로줄 회수 — 팝업 1회만 */
    LETTER_POP.open = true;
    if (WORLD.setChiefLetterHighlight) WORLD.setChiefLetterHighlight(1, 9);
    A1.letterOpen = true;
    return true;
  }
  function closeLetterPopup(accepted) {
    var pop = el('a1LetterPop');
    if (pop) pop.classList.add('a1-hidden');
    LETTER_POP.open = false; A1.letterOpen = false;
    if (accepted) receiveLetter();
  }
  function receiveLetter() {
    if (!CHIEF_STATE.letterDone) { if (!grantChiefLetter(false)) return false; }   /* 대사 완주 전 경로(API·구 흐름) 대비 — 유품/q0 선행 확인 후 지급 */
    /* ② 이어서 촌장님: “아버지가 너에게 남긴 마지막 기술서다” → 기본 기술서 수령 → 9시 주력 스킬 해금·등록 */
    if (!S.unlocked.skillBook && !SKILLBOOK_POP.open) openSkillBookPopup();
    return true;
  }
  /* ── #55 1막 메인 10단계 — 촌장 대화 라우팅 (의뢰는 사람에게 · 여신은 등불·축복만) ── */
  function chiefSay(line) { toast(icoSvg('scroll') + ' 촌장 — ' + line); }
  function chiefInteract() {
    var tgt = WORLD.chiefTarget ? WORLD.chiefTarget(player.x, player.z, CHIEF_STATE.letterDone) : null;
    if (tgt === 'chiefDoor') { doorFadeGo('chief-out'); return; }
    if (tgt === 'chief' || tgt === 'chiefAfter') {
      var C = CFG.CHIEF_HOUSE || {};
      /* 2단계 — #80 첫 대화: 3D 클로즈업 + 확정 대사창 4문장 → 완주/건너뛰기 즉시 편지·퀘스트 갱신 */
      if (!CHIEF_STATE.letterDone) {
        if (!chiefPrereqMet()) { chiefSay('아직 네 아버지의 유품을 챙기지 않았군. 오두막의 상자를 먼저 열어 보게.'); return; }   /* 유품/q0 선행 */
        if (!CHIEF_MEET.done && !CHIEF_MEET.active) { startChiefMeet('interact'); return; }
        chiefSay(C.greeting || '…자네 왔는가. 네 아버지가 남긴 편지를 맡겨 두었지. 이제 자네가 찾아왔으니 돌려주겠네.');
        openLetterPopup(); return;
      }
      if (!S.unlocked.skillBook && !SKILLBOOK_POP.open) {
        chiefSay('아버지가 너에게 남긴 마지막 기술서다. 이제 네 손에 쥐여 주겠네.');
        openSkillBookPopup(); return;
      }
      /* 3단계 — 광장의 빛 조사 안내 */
      if (!S.quest[2].done) {
        chiefSay('요즘 광장에 알 수 없는 빛이 새어 나오고 있다네. 성소 앞에 빛기둥이 솟았으니 그곳을 살펴봐 주겠나?');
        return;
      }
      /* 4단계 — 들짐승 소식 (수락 → 처치 5) */
      if (!S.quest[3].done) {
        if (!S.q4Accepted) {
          S.q4Accepted = true;
          chiefSay('마을 앞 들짐승들이 밤마다 울타리를 넘는다네. 아이들이 들길조차 건너지 못하고 있어. 크게 다치기 전에 다섯 마리만 물리쳐 주게. 동쪽 문 밖 초보 사냥터일세.');
          autosave('quest'); A1.updateHud();
        } else {
          chiefSay('마을 앞 들판의 들짐승은 다섯 마리일세. 아직 모자라니 동쪽 문 밖 초보 사냥터를 살펴보게.');
        }
        return;
      }
      /* 5단계 — 복귀 보고 → 브란 안내 */
      if (!S.quest[4].done) {
        chiefSay('덕분에 마을 문을 열어 둘 수 있겠군. 그런데 그 유품은 아직 제 힘을 품지 못했어. 브란의 화덕에 들러 보게. 자네 아버지도 그 사람에게 물건을 맡겼지.');
        questProgress(4, 1); return;
      }
      /* 6·7단계 — 브란의 부탁 진행 중 */
      if (!S.quest[5].done) {
        chiefSay('브란의 화덕에 다녀왔나? 고블린 야영지에서 빼앗긴 재료를 되찾아야 유품을 벼릴 수 있다네.');
        return;
      }
      if (!S.quest[6].done) {
        chiefSay('유품을 아직 벼리지 않았군. 브란의 화덕으로 가서 아버지의 유품을 연마하게.');
        return;
      }
      /* 8단계 — 망루 실종 조사 의뢰 */
      if (!S.quest[7].done) {
        chiefSay('얼마 전부터 동쪽 망루에서 사람들이 사라지고 있네. 어젯밤에는 성에서 온 전령도 사라졌지. 누구의 손이 닿았는지 알아봐 주게.');
        questProgress(7, 1); return;
      }
      /* 9단계 진행 중 안내 */
      if (!S.quest[8].done) {
        chiefSay('동쪽 망루의 잿빛 깃발… 그 정찰대장을 꺾어야 사람들이 돌아올 수 있네. 조심하게.');
        return;
      }
      /* 10단계 — 최종 보고 → 2막 오픈 */
      if (!S.quest[9].done) {
        chiefSay('이 봉랍과 잿빛 깃발… 아덴성 사람들의 일이 틀림없어. 왕께서 모습을 감추셨다는 소문까지 있지. 자네 아버지의 문장과 이 표식이 닮은 건 우연이 아닐 걸세. 성으로 가서 진실을 찾아보게.');
        questProgress(9, 1); return;
      }
      chiefSay(C.afterLine || '편지는 잘 보았나? 네 아버지는 끝까지 고향을 지킨 기사였네.');
    }
  }
  A1.enterChiefNow = function () { if (A1.mode === 'chief') exitChiefHouse(); else if (A1.mode === 'outdoor') enterChiefHouse(); return A1.mode; };
  A1.showLetterNow = function () { openLetterPopup(); return LETTER_POP.open; };
  A1.closeLetterNow = function (accept) { closeLetterPopup(accept !== false); return CHIEF_STATE.letterDone; };

  /* ------------------------------------------------------ 실외 상호작용 */
  function outdoorInteract() {
    if (PORTAL.obj && PORTAL.mode && PORTAL.at && dist(player.x, player.z, PORTAL.at.x, PORTAL.at.z) < 2.4) { enterPortal(); return; }
    if (typeof WAYPOINT_SPOTS !== 'undefined' && dist(player.x, player.z, WAYPOINT_SPOTS.village.x, WAYPOINT_SPOTS.village.z) < WAYPOINT_REACH) { openWaypointUI('village'); return; }
    if (W.chiefHouse && dist(player.x, player.z, W.chiefHouse.doorX, W.chiefHouse.doorZ) < W.chiefHouse.doorR) { doorFadeGo('chief-in'); return; }
    if (dist(player.x, player.z, INN_DOOR.x, INN_DOOR.z) < INN_DOOR.r) { doorFadeGo('inn-in'); return; }
    var G = CFG.GODDESS;
    if (goddessAwakened() && G && dist(player.x, player.z, G.x, G.z) < G.r) { interactGoddess(); return; }
    var PL = CFG.PILLAR;
    if (pillarActive() && PL && dist(player.x, player.z, PL.x, PL.z) < 2.8) { startPillarDescent('interact'); return; }
    if (dist(player.x, player.z, W.forge.x, W.forge.z) < W.forge.r) {
      subQuestProgress('forge', 1);
      if (A1.upgradeReady()) { doUpgrade(); return; }
      var c = CFG.UPGRADE_COSTS[2];
      if (!S.quest[4].done) {
        toast(icoSvg('hammer') + ' 대장간 화덕 — 아직 연마할 수 없다 · 촌장님의 심부름을 먼저 마치고 브란에게 물어보자');
        return;
      }
      if (!S.quest[5].done) {
        toast(icoSvg('hammer') + ' 대장간 화덕 — 연마할 유품 재료가 없다 · 불 곁에 선 대장장이 브란에게 말을 걸어 보자');
        return;
      }
      if (S.upgraded) { toast(icoSvg('hammer') + ' 대장간 화덕 — 유품은 이미 은빛으로 벼려졌다'); return; }
      toast(icoSvg('hammer') + ' 대장간 화덕 — 연마 재료: ' + icoSvg('iron') + '녹슨 철조각 ' + S.mats.rustIron + '/' + c.mats.rustIron + ' · ' + icoSvg('leather') + '거친 가죽 ' + S.mats.roughLeather + '/' + c.mats.roughLeather + ' · ' + icoSvg('coin') + S.gold + '/' + c.gold);
      return;
    }
    if (dist(player.x, player.z, W.well.x, W.well.z) < W.well.r) {
      /* 2026-12-26 1막 본편 개통 — 우물 한 모금(+30 HP · 서브 퀘스트) + 우물 사다리로 지하 비밀 수로 진입 */
      S.hp = Math.min(S.maxHp, S.hp + 30);
      dmgNumber(player.x, 1.6, player.z, '+30', 'heal');
      sfx('pickup');
      subQuestProgress('well', 1);
      if (!zoneTravel('well_secret', 'fromWellLadder', { via: 'well_ladder' })) {
        toast(icoSvg('water') + ' 우물물 한 모금 — 몸이 조금 나아졌다');
      }
      A1.updateHud();
      return;
    }
    if (dist(player.x, player.z, WORLD.campfirePos.x, WORLD.campfirePos.z) < 2.2) {
      S.mp = S.maxMp;
      toast(icoSvg('flame') + ' 모닥불 — 마력이 차오른다');
      /* #60 심플 요리 — 모닥불 곁에서 요리 패널을 연다 */
      var dkc = dogKit(); if (dkc && dkc.openCook) dkc.openCook('campfire');
      A1.updateHud();
      return;
    }
    if (dist(player.x, player.z, W.cabinExterior.doorX, W.cabinExterior.doorZ) < W.cabinExterior.doorR) {
      doorFadeGo('cabin-in');
      return;
    }
    /* 2026-12-26 — 마을 NPC 3종 말 걸기(3.8m 이내 · 기존 닻 우선) */
    var npc = nearestOutdoorNpc(player.x, player.z);
    if (npc) { openNpcTalk(npc.id); return; }
  }

  /* ------------------------------------------------------ 여신 초코 (광장 성소) — #54 스토리 게이팅 · 13.5초 강림 · 《등불의 가호》
   *  · 촌장님 대화(2단계) 완료 전: 여신 비노출 (빈 성소 · 은은한 잠든 빛)
   *  · 2단계 완료 후: 광장 중앙(CFG.PILLAR 0, 0.5)에 빛기둥 → 4m 접근(또는 빛기둥 살펴보기) → 13.5초 강림 시네마
   *    → 영상 종료 직후 여신 초코 3D 가 광장 성소 자리에 등장 + 《여신의 등불》 지급 + 3단계 완료
   *  · 이후 여신에게 말 걸기: HP/MP 완전 회복 + 15분 《등불의 가호》 (공/방 +10% · 경험치 +15%)
   *  · window.ACT1_HOOKS.playGoddessDescent 는 act1.html 의 공용 시네마 오버레이(#a1FlashVideo · Skip ›)로
   *    assets/video/goddess-descent.mp4 를 재생한다. */
  var GODDESS_FX = {
    active: false, source: null, hookError: null, blessings: 0, lastBlessingAt: 0,
    autoPlayed: false, autoSeen: false, autoSkipped: false, descents: 0, lastDescentSrc: null,
    /* 2026-12-28 — 강림 영상 시작 직전 플레이어 자리(광장 성소 앞). 영상 종료 후 이 자리에 그대로 선다 */
    startPos: null, pinned: null
  };
  function goddessAwakened() { return !!(S.goddess && S.goddess.awakened); }
  function goddessBuffRemainMs() {
    if (!S.goddess || !S.goddess.buffUntil) return 0;
    return Math.max(0, S.goddess.buffUntil - Date.now());
  }
  function goddessBuffActive() { return goddessBuffRemainMs() > 0; }
  function pillarActive() { return !!(S.quest[1] && S.quest[1].done && !goddessAwakened()); }
  function syncGoddessWorld() {
    var outdoor = A1.mode === 'outdoor';
    if (WORLD.setGoddessPresence) WORLD.setGoddessPresence({ awakened: goddessAwakened(), outdoor: outdoor });
    if (WORLD.setLightPillar) WORLD.setLightPillar(pillarActive() && outdoor);
  }
  function goddessBuffHud() {
    var rem = goddessBuffRemainMs();
    if (!(rem > 0)) return { active: false, remainMs: 0, totalMs: 0 };
    return { active: true, remainMs: rem, totalMs: (CFG.GODDESS_BUFF || {}).durationMs || 900000, label: (CFG.GODDESS_BUFF || {}).name || '등불의 가호' };
  }
  function tickGoddessBuff() {
    if (S.goddess && S.goddess.buffUntil && Date.now() >= S.goddess.buffUntil) {
      S.goddess.buffUntil = 0; recalcStats();
      toast(icoSvg('lantern') + ' 《등불의 가호》가 잦아들었다 — 여신에게 다시 기도하면 다시 받을 수 있다');
      autosave('quest');
      A1.updateHud();
    }
  }
  function playGoddessDescentCinema(source, onDone) {
    /* QA 전용 — 헤드리스 저속 환경에서 영상 디코딩 부하 없이 강림 완료 경로를 검증(실기기·일반 브라우저 미설정) */
    if (window.ACT1_QA_NO_VIDEO && typeof onDone === 'function') {
      GODDESS_FX.active = true; GODDESS_FX.source = source; GODDESS_FX.descents++; GODDESS_FX.lastDescentSrc = 'qa-no-video';
      setTimeout(function () { GODDESS_FX.active = false; onDone(true, { skipped: true, qa: true }); }, 80);
      return true;
    }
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
  /* 2026-12-28 — 초코여신 강림 영상 종료 직후 자리 고정.
   *  버그: 영상이 끝나면 오두막 침대(기상 시퀀스)로 되돌아갔다 — 원인은 영상 종료 직후 페이지가 다시 로드(실기기 재로드)됐을 때
   *        부트가 저장된 위치를 무시하고 오두막 침대 기상(mode=new 는 저장까지 삭제)으로 떨어지던 것.
   *  이 함수는 강림 완료 시점에 한 번 더 자리를 보장한다:
   *    · 이미 마을(outdoor)에 서 있으면 위치를 건드리지 않는다 — "영상 시작 직전 위치 그대로".
   *    · 어떤 이유로든 실내·다른 존·기상 상태로 떨어져 있으면 광장 성소 앞 안전 좌표로 되돌린다(오두막 침대로는 절대 귀환 0). */
  function pinShrineStandAfterDescent() {
    var fromMode = A1.mode;
    var P = CFG.PILLAR || { x: 0, z: 0.5 };
    var sp = GODDESS_FX.startPos;
    var hasSp = !!(sp && isFinite(sp.x) && isFinite(sp.z));
    var tx = hasSp ? sp.x : (P.x + 1.2), tz = hasSp ? sp.z : (P.z + 1.7);
    var ty = (sp && isFinite(sp.yaw)) ? sp.yaw : Math.PI;
    if (A1.mode === 'outdoor' && !WAKE.active) return { pinned: false, x: player.x, z: player.z, yaw: player.yaw };
    if (WAKE.active) { try { finishWake('goddess'); } catch (e0) {} }
    if (isNewZoneMode(A1.mode)) {
      try { enterZoneDirect('village', { x: tx, z: tz, yaw: ty, spawnTag: 'goddess_descent_end' }, { zoneName: '작은 고향 마을', zoneSub: '여관 · 대장간 · 우물 · 모닥불 — 언젠가 성채가 될 내 터전' }); } catch (e1) {}
    } else {
      try { WORLD.exitToOutdoor(player.group); } catch (e2) {}
      if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.scene); } catch (e3) {} }
      A1.mode = 'outdoor'; A1.doorOpening = false;
      var zm = zoneMetaForRestore('village');
      setZone('village', zm.name, zm.sub);
    }
    player.x = tx; player.z = tz; player.yaw = ty;
    try {
      player.group.rotation.order = 'YXZ';
      player.group.rotation.set(0, ty, 0);
      player.group.position.set(tx, (A1.mode === 'outdoor' && WORLD.groundY) ? WORLD.groundY(tx, tz) : 0, tz);
      player.group.rotation.order = 'XYZ';
    } catch (e4) {}
    GODDESS_FX.pinned = { at: nowMs(), x: Math.round(tx * 100) / 100, z: Math.round(tz * 100) / 100, fromMode: fromMode };
    return { pinned: true, x: tx, z: tz, yaw: ty, fromMode: fromMode };
  }
  function finishGoddessDescent(ok) {
    if (goddessAwakened()) return;
    S.goddess.awakened = true;
    pinShrineStandAfterDescent();   /* 2026-12-28 — 영상이 끝나도 광장 성소 앞 그 자리 (오두막 침대 귀환 0) */
    syncGoddessWorld();
    if (ok) toast(icoSvg('lantern') + ' 여신 초코가 광장 성소에 내려섰다 — 이제 여신에게 말을 걸 수 있다');
    else toast(icoSvg('lantern') + ' 광장에 빛이 내려앉았다 — 여신 초코가 성소에 모습을 드러냈다');
    sfx('level');
    grantGoddessLantern();     /* 《여신의 등불》 1단계 하사 → 12시 필살기 점화·해금 */
    questProgress(2, 1);       /* 3단계 「광장 중앙의 빛」 완료 */
    autosave('quest');
    A1.updateHud();
  }
  function startPillarDescent(source) {
    if (GODDESS_FX.active || goddessAwakened() || !pillarActive()) return false;
    GODDESS_FX.autoPlayed = true; GODDESS_FX.autoSeen = true; GODDESS_FX.autoSkipped = false;
    /* 2026-12-28 — 영상 시작 직전 위치를 기억하고 지금 자리를 저장한다.
     *  영상 재생 중/직후 페이지가 다시 로드돼도 저장된 위치(광장 성소 앞)로 되살아나고, 빛기둥이 남아 있으면 강림이 다시 이어진다 */
    GODDESS_FX.startPos = (A1.mode === 'outdoor') ? { x: player.x, z: player.z, yaw: player.yaw } : null;
    autosave('zone');
    syncGoddessWorld();   /* 강림 동안 빛기둥은 잦아든다 */
    var played = playGoddessDescentCinema(source || 'pillar', function (ok) { finishGoddessDescent(!!ok); });
    return played || goddessAwakened();
  }
  function maybeAutoPillarDescent() {
    if (A1.mode !== 'outdoor' || GODDESS_FX.active || FLASH.active || S.dead || A1.bagOpen) return false;
    if (SKILLBOOK_POP.open || RELIC_POP.open || LETTER_POP.open || ORDER_POP.open || CHIEF_MEET.active || WAKE.active || CHEST_CINE.active || NPC_TALK.open) return false;
    var pop = el('a1ItemPop'); if (pop && !pop.classList.contains('a1-hidden')) return false;
    if (!pillarActive()) return false;
    var P = CFG.PILLAR; if (!P) return false;
    if (dist(player.x, player.z, P.x, P.z) > (P.r || 4.0)) return false;
    return startPillarDescent('pillar');
  }
  function applyGoddessBlessing() {
    S.hp = S.maxHp; S.mp = S.maxMp;
    var B = CFG.GODDESS_BUFF || { durationMs: 900000, name: '등불의 가호' };
    S.goddess.buffUntil = Date.now() + (B.durationMs || 900000);
    recalcStats();
    GODDESS_FX.blessings++; GODDESS_FX.lastBlessingAt = nowMs();
    dmgNumber(player.x, 1.95, player.z, '축복', 'heal');
    var G = CFG.GODDESS || {};
    toast(icoSvg('lantern') + ' 여신 초코 — ' + (G.blessing || '그 등불은 아직 꺼지지 않았어. 내가 네 길을 비춰 줄게.'));
    toast(icoSvg('lantern') + ' 《' + (B.name || '등불의 가호') + '》 — 15분 · 공격력 +10% · 방어력 +10% · 경험치 +15%');
    sfx('level');
    subQuestProgress('goddess', 1);
    autosave('quest');
    A1.updateHud();
  }
  function interactGoddess() {
    if (S.dead) return;
    if (!goddessAwakened()) {
      toast(icoSvg('lantern') + ' 광장 성소는 고요하다 — 아직 빛은 잠들어 있다');
      return;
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
    var G = CFG.GODDESS || {}, P = CFG.PILLAR || {};
    var info = WORLD.goddessInfo ? WORLD.goddessInfo() : {};
    var br = goddessBuffRemainMs();
    var pi = (WORLD.pillarInfo ? WORLD.pillarInfo() : {});
    return Object.assign({}, info, {
      active: GODDESS_FX.active, source: GODDESS_FX.source, hookError: GODDESS_FX.hookError,
      blessings: GODDESS_FX.blessings, lastBlessingAt: GODDESS_FX.lastBlessingAt,
      autoPlayed: GODDESS_FX.autoPlayed, autoSeen: GODDESS_FX.autoSeen, autoSkipped: GODDESS_FX.autoSkipped,
      descents: GODDESS_FX.descents, lastDescentSrc: GODDESS_FX.lastDescentSrc,
      subDone: S.subQuest[0] ? S.subQuest[0].done : false,
      inRange: !!(goddessAwakened() && G.id && dist(player.x, player.z, G.x, G.z) < (G.r || 0)),
      awakened: goddessAwakened(), presence: goddessAwakened() ? 'indwelt' : (pillarActive() ? 'pillar' : 'locked'),
      pillar: { active: pillarActive(), visible: !!pi.visible, x: P.x, z: P.z, r: P.r, height: pi.height },
      buff: { active: br > 0, remainMs: Math.round(br), remainMin: Math.ceil(br / 60000), until: (S.goddess && S.goddess.buffUntil) || 0, name: (CFG.GODDESS_BUFF || {}).name },
      worldVisible: !!(info.visible)
    });
  };
  /* QA — 버프 남은 시간 직접 설정 (0 = 해제) */
  A1.qaGoddessBuff = function (remainMs) {
    S.goddess.buffUntil = (Number(remainMs) > 0) ? (Date.now() + Number(remainMs)) : 0;
    recalcStats(); A1.updateHud();
    return Math.round(goddessBuffRemainMs());
  };
  A1.qaStartPillarDescent = function () { return startPillarDescent('qa'); };
  /* QA — 강림 종료 후 자리 고정 상태(어디서 왔든 마을 광장 성소 앞인지) */
  A1.goddessDescentStand = function () {
    return { mode: A1.mode, x: Math.round(player.x * 100) / 100, z: Math.round(player.z * 100) / 100, yaw: Math.round(player.yaw * 100) / 100,
      wakeActive: !!WAKE.active, startPos: GODDESS_FX.startPos ? { x: Math.round(GODDESS_FX.startPos.x * 100) / 100, z: Math.round(GODDESS_FX.startPos.z * 100) / 100 } : null,
      pinned: GODDESS_FX.pinned };
  };
  A1.qaPinShrineStand = function () { return pinShrineStandAfterDescent(); };
  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-26 1막 3단계 스토리 ↔ 스킬 해금 + 《여신의 등불》 성물
   *  · 촌장집: 촌장님 「아버지가 너에게 남긴 마지막 기술서다」 → 기본 기술서 수령 → 9시 주력 스킬 해금·등록
   *  · 광장 성소: 여신 초코 13.5초 강림 시네마 → 《여신의 등불》 1단계(꺼져가는 불씨) 하사
   *               → 그 순간 12시 필살기(등불 각성기) 불씨 점화·자동 등록·해금
   * ══════════════════════════════════════════════════════════════════════════ */
  var SKILLBOOK_POP = { open: false };
  var RELIC_POP = { open: false };
  var RELIC_DEF = {
    id: 'goddess_lantern', name: '여신의 등불', stage: 1, stageName: '꺼져가는 불씨',
    icon: './assets/icons/glb/relic-lantern-stage1.png',
    desc: '“그 등불은 아직 꺼지지 않았어.” 여신 초코가 광장 성소에서 직접 내려 주는 성물의 첫 불씨. 손안에서 지금도 아직 맥박을 친다. — 12시 필살기 「등불 각성기」의 불씨가 점화된다.'
  };
  function skillDef(n) { var t = SKILL_DEFS[S.classId] || SKILL_DEFS.warrior; return n === 1 ? t.skill1 : (n === 2 ? t.skill2 : null); }
  /** #88⑨ 스킬 설명 칩 — 고유 범위 형태(kind)를 한 줄로 */
  function skillShapeLine(def) {
    if (!def) return '';
    var k = def.kind;
    if (k === 'ring') return '원형 360° · 반경 ' + (def.r || 3.2) + 'm';
    if (k === 'dash') return '전방 돌진 ' + (def.dist || 2.4) + 'm · 착지 반경 ' + (def.range || 2.7) + 'm';
    if (k === 'meteor') return '메테오 착탄 반경 ' + (def.r || 2.6) + 'm · 시전 ' + (def.range || 10) + 'm';
    if (k === 'line') return '전방 직선 관통 ' + (def.range || 5) + 'm × ' + (def.hits || 1) + '연타';
    if (k === 'proj') return '직선 투사체 · 관통 ' + ((def.pierce || 0) + 1) + '명';
    if (k === 'rain') return '화살 비 반경 ' + (def.r || 2.6) + 'm · ' + (def.hits || 5) + '발';
    if (k === 'multi') return '부채꼴 ' + (def.hits || 3) + '발';
    if (k === 'aoe') return '원형 반경 ' + (def.r || 3.2) + 'm';
    return '사거리 ' + ((def.range || def.dist) || 2.6) + 'm';
  }
  function skillLockReason(n) {
    if (n === 1 && !S.unlocked.skillBook) return '아버지의 기본 기술서를 받아야 쓸 수 있다 — 촌장님을 찾아가자';
    if (n === 2 && !S.unlocked.skill2) return '두 번째 주력 스킬은 아직 잠김 — 대장장이 브란의 유품 연마(화덕) 때 받는 「두 번째 기술서」로 열린다';
    if (n === 3 && !S.unlocked.ult) return '12시 필살기는 《여신의 등불》을 받아야 점화된다 — 광장 성소의 여신 초코를 찾아가자';
    return null;
  }
  /** HUD v3 잠금 실루엣 · 12시 필살기 게이지/발광 동기화 */
  function syncSkillHud() {
    var h = hudApi(); if (!h) return;
    ensureLoadout();
    if (h.setSkillLocks) h.setSkillLocks({ attack: !S.unlocked.attack, skill1: !S.unlocked.skillBook, ult: !S.unlocked.ult });
    applyLoadout();   /* #73 — 부채꼴 4칸(9시·10시·11시·12시) 아이콘·잠금·이름을 현재 장착 스킬로 동기화 */
    if (h.setUlt) h.setUlt(S.ultGauge, S.unlocked.ult ? (S.ultGauge >= HF.gauge.max ? 'ready' : 'charging') : 'locked');
    pushSkillInfo();   /* 스킬 패널 — 해금 상태·장착이 바뀌면 목록 갱신 */
  }
  /** 등불 불씨 게이지 충전 — 적 타격 시 0 → 100% (100% 도달 시 12시 필살기 발광) */
  function chargeUlt(n) {
    if (!S.unlocked.ult || !(n > 0)) return;
    if (S.ultGauge >= HF.gauge.max) return;
    var before = S.ultGauge;
    S.ultGauge = Math.min(HF.gauge.max, S.ultGauge + n);
    HF.gauge.lastGain = S.ultGauge - before;
    if (before < HF.gauge.max && S.ultGauge >= HF.gauge.max) {
      HF.gauge.fills++;
      layeredSfx('ult_ignite');
      toast(icoSvg('lantern') + ' 등불 불씨 100% — 12시 필살기 「등불 각성기」 점화!');
    }
    syncSkillHud();
  }
  /* ── 가방 연계: 전용 성물 《여신의 등불》 (신화 프레임) ── */
  function relicBagItem() {
    if (!S.relic) return null;
    return {
      kind: 'relic', id: 'goddess_lantern', ico: 'lantern', glb: 'relic-lantern-stage1', name: '여신의 등불', qty: 1,
      rarity: 'mythic', slot: 'relic', eq: true, ref: null, stats: null,
      sig: '성물 1단계 · 꺼져가는 불씨', tagline: '여신의 등불 · 1단계 · 꺼져가는 불씨 · 신화 성물',
      desc: RELIC_DEF.desc,
      opt: [
        { n: '성물 · 등불 각성기', d: '적을 칠 때마다 불씨가 차오르고, 100%에서 12시 필살기 「등불 각성기」가 열린다.' },
        { n: '꺼지지 않는 불씨', d: '1막부터 최종막까지 주인공과 함께 성장하는 단 하나의 시그니처 성물.' }
      ]
    };
  }
  /* ── 촌장님 「아버지의 기본 기술서」 → 9시 주력 스킬 해금 ── */
  function openSkillBookPopup() {
    var pop = el('a1SkillBookPop');
    var sd = skillDef(1) || { name: '회전 베기' };
    if (!pop) { receiveSkillBook(); return; }
    if (el('skillBookName')) el('skillBookName').textContent = '아버지의 기본 기술서';
    if (el('skillBookTier')) el('skillBookTier').textContent = '9시 주력 스킬 · ' + sd.name;
    /* #73 — 기술서 팝업 실사 스킬책 아이콘 (직업별 b23-book-* PNG · 없으면 con-skill-book) */
    (function () { var sbi = el('skillBookIcon'); if (!sbi) return; var g = (BAG_ICONS && BAG_ICONS.SKILLBOOK_GLB && BAG_ICONS.SKILLBOOK_GLB[S.classId]) || 'con-skill-book'; sbi.src = glbPath(g); })();
    if (el('skillBookDesc')) el('skillBookDesc').textContent = '“아버지가 너에게 남긴 마지막 기술서다. 검을 쥐었다면, 이제 몸이 기억할 차례다.” — 기술서를 펼치면 9시 자리의 주력 스킬 「' + sd.name + '」이 손에 익는다.';
    pop.classList.remove('a1-hidden');
    clearToasts();   /* 기술서 수령 팝업이 열리면 남아 있던 토스트 가로줄 회수 */
    SKILLBOOK_POP.open = true;
    sfx('pickup');
    A1.updateHud();
  }
  function closeSkillBookPopup(accept) {
    var pop = el('a1SkillBookPop');
    if (pop) pop.classList.add('a1-hidden');
    SKILLBOOK_POP.open = false;
    if (accept) receiveSkillBook();
    A1.updateHud();
  }
  function receiveSkillBook() {
    if (S.unlocked.skillBook) return;
    S.unlocked.skillBook = true;
    autosave('quest');   /* 기술서 해금 저장 보장 */
    sfx('level');
    layeredSfx('ult_ignite');
    /* 2026-12-28 — 기술서 수령 팝업이 이미 해금을 알린다 → 뒤따르던 토스트 가로줄 삭제 */
    syncSkillHud();
    A1.updateHud();
  }
  /* ── 광장 성소 《여신의 등불》 1단계 하사 → 12시 필살기 점화·해금 ── */
  function openRelicPopup() {
    var pop = el('a1RelicPop');
    if (!pop) { igniteUltUnlock(); return; }
    if (el('relicName')) el('relicName').textContent = RELIC_DEF.name;
    if (el('relicTier')) el('relicTier').textContent = '1단계 · ' + RELIC_DEF.stageName;
    if (el('relicDesc')) el('relicDesc').textContent = RELIC_DEF.desc;
    pop.classList.remove('a1-hidden');
    /* 2026-12-28 — 《여신의 등불》 수령 팝업이 열리면 직전 여신 강림 안내 토스트 회수,
     *  팝업이 떠 있는 동안의 점화 해금·퀘스트 완료 토스트는 toast() 가드가 막는다 → 팝업 1회만 */
    clearToasts();
    RELIC_POP.open = true;
    sfx('chest');
    A1.updateHud();
  }
  function closeRelicPopup() {
    var pop = el('a1RelicPop');
    if (pop) pop.classList.add('a1-hidden');
    RELIC_POP.open = false;
    A1.updateHud();
  }
  /** 그 순간 — 불씨 점화 · 12시 필살기 자동 등록·해금 */
  function igniteUltUnlock() {
    if (S.unlocked.ult) return;
    S.unlocked.ult = true; S.ultGauge = 0;
    layeredSfx('ult_ignite');
    toast(icoSvg('lantern') + ' 《여신의 등불》 점화 — 12시 필살기 「등불 각성기」 해금!');
    syncSkillHud();
    A1.updateHud();
  }
  function grantGoddessLantern() {
    if (S.relic) return false;
    S.relic = { id: RELIC_DEF.id, stage: 1, grantedAt: nowMs() };
    openRelicPopup();
    igniteUltUnlock();       /* 받기 전 12시 잠금 실루엣 → 받는 순간 불씨 점화·자동 등록·해금 */
    return true;
  }
  A1.skillBookState = function () { return { open: SKILLBOOK_POP.open, received: !!S.unlocked.skillBook, skill: skillDef(1) ? skillDef(1).name : null }; };
  A1.showSkillBookNow = function () { openSkillBookPopup(); return SKILLBOOK_POP.open; };
  A1.closeSkillBookNow = function (accept) { closeSkillBookPopup(accept !== false); return !!S.unlocked.skillBook; };
  A1.relicState = function () {
    return {
      open: RELIC_POP.open, owned: !!S.relic, stage: S.relic ? S.relic.stage : 0, name: RELIC_DEF.name, stageName: RELIC_DEF.stageName,
      icon: RELIC_DEF.icon, ultUnlocked: !!S.unlocked.ult, gauge: Math.round(S.ultGauge * 10) / 10, ready: S.ultGauge >= HF.gauge.max
    };
  };
  A1.showRelicNow = function () { grantGoddessLantern(); return RELIC_POP.open; };
  A1.closeRelicNow = function () { closeRelicPopup(); return !!S.relic; };
  /** QA·디버그 — 등불 불씨 게이지 직접 설정 */
  A1.qaSetUltGauge = function (v) { S.ultGauge = clamp(Number(v) || 0, 0, HF.gauge.max); syncSkillHud(); return S.ultGauge; };
  /** QA·디버그 — 몹 화이트 플래시 길이 임시 조정(기본 80ms · 헤드리스 캡처 지연 보정용) */
  A1.qaSetFlashMs = function (ms) { HF.flashMs = clamp(Math.round(Number(ms) || 80), 10, 5000); return HF.flashMs; };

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
  function nearestEastHome(pred) {
    var best = null, bd = 1e9;
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.state === 'dead' || m.zone !== 'east') continue;
      if (pred && !pred(m)) continue;
      var d = dist(m.homeX, m.homeZ, player.x, player.z);
      if (d < bd) { bd = d; best = { x: m.homeX, z: m.homeZ }; }
    }
    return best;
  }
  function nearestHuntHome() {
    return nearestEastHome(function (m) { return m.enemyType === 'field_mouse' || m.enemyType === 'ash_slime' || m.enemyType === 'young_wolf' || m.type === 'dog' || m.type === 'slime'; });
  }
  function nearestGoblinHome() {
    return nearestEastHome(function (m) { return m.enemyType === 'goblin'; });
  }
  /* ── #55 1막 메인 10단계 — 황금 등불 빛줄기 길안내 (단계별 목표) ── */
  function buildGuide() {
    if (isNewZoneMode(A1.mode)) return { mode: 'zone', trail: null, markers: [], key: null };
    var indoor = A1.mode === 'indoor';
    var chiefMode = A1.mode === 'chief';
    var interior = indoor || chiefMode;
    var tr = resolveTracked();
    var G = CFG.GODDESS || {}, PL = CFG.PILLAR || { x: 0, z: 0.5 };
    var GW = W.guideWays || {};
    var CH = CFG.CHIEF_HOUSE || {};
    var ca = WORLD.getChiefAnchors ? WORLD.getChiefAnchors() : { chief: { x: 0.62, z: -2.60 }, door: { x: 4.0, z: 1.515 } };
    var chiefDoorX = CH.door ? CH.door.x : 2.113, chiefDoorZ = CH.door ? CH.door.z : -12.068;
    var chiefStand = CH.exit ? { x: CH.exit.x, z: CH.exit.z } : { x: 1.86, z: -10.19 };
    var forgeAp = W.forgeApproach || { x: 5.72, z: -5.15 };
    var eastGate = { x: 19.5, z: 2.6 };
    var trail = null, markers = [];
    function addM(m) {
      for (var i = 0; i < markers.length; i++) if (Math.abs(markers[i].x - m.x) < 0.4 && Math.abs(markers[i].z - m.z) < 0.4) return;
      markers.push(m);
    }
    function exitIndoor() { trail = { pts: [[W.cabin.door.x, W.cabin.door.z]], stop: 0.6 }; addM({ tex: 'bang', x: W.cabin.door.x, y: 2.42, z: W.cabin.door.z }); }
    function exitChief() { trail = { pts: [[ca.door.x - 0.4, ca.door.z]], stop: 0.45 }; addM({ tex: 'ask', x: ca.door.x - 0.35, y: 2.35, z: ca.door.z }); }
    function toChief() {
      if (indoor) exitIndoor();
      else if (chiefMode) { trail = { pts: [[ca.chief.x, ca.chief.z]], stop: 1.2 }; addM({ tex: 'bang', x: ca.chief.x, y: 2.28, z: ca.chief.z }); }
      else {
        var ptsC = waypointFilter(GW.chief || [], player.x, player.z, chiefStand.x, chiefStand.z); ptsC.push([chiefStand.x, chiefStand.z]);
        trail = { pts: ptsC, stop: 0.7 };
        addM({ tex: 'bang', x: chiefDoorX, y: 3.0, z: chiefDoorZ });
      }
    }
    function toForge() {
      if (interior) { if (indoor) exitIndoor(); else exitChief(); }
      else {
        var pts2 = waypointFilter(GW.forge || [], player.x, player.z, forgeAp.x, forgeAp.z); pts2.push([forgeAp.x, forgeAp.z]);
        trail = { pts: pts2, stop: 0.55 };
        addM({ tex: 'bang', x: W.forge.x, y: 2.9, z: W.forge.z });
      }
    }
    function toEast(tx, tz, markerTex) {
      if (interior) { if (indoor) exitIndoor(); else exitChief(); }
      else {
        var ptsE = waypointFilter(GW.east || [], player.x, player.z, eastGate.x, eastGate.z); ptsE.push([eastGate.x, eastGate.z]);
        trail = { pts: ptsE, stop: 1.2 };
        addM({ tex: markerTex || 'bang', x: eastGate.x, y: 2.8, z: eastGate.z });
      }
    }
    function toBrant() {
      if (indoor) exitIndoor();
      else if (chiefMode) exitChief();
      else {
        var NLP = npcDefs(), bx = 8.143, bz = -6.963;
        for (var ni = 0; ni < NLP.length; ni++) if (NLP[ni].id === 'blacksmith') { bx = NLP[ni].x; bz = NLP[ni].z; }
        var ptsB = waypointFilter(GW.forge || [], player.x, player.z, forgeAp.x, forgeAp.z); ptsB.push([forgeAp.x, forgeAp.z]); ptsB.push([bx + 0.9, bz - 0.5]);
        trail = { pts: ptsB, stop: 0.8 };
        addM({ tex: 'bang', x: bx, y: 2.55, z: bz });
      }
    }
    function toPillar() {
      if (indoor) exitIndoor();
      else if (chiefMode) exitChief();
      else {
        var mid = [[1.0, -6.9], [0.1, -1.2], [0.5, 2.2]];
        var ptsP = waypointFilter(mid, player.x, player.z, PL.x, PL.z); ptsP.push([PL.x, PL.z]);
        trail = { pts: ptsP, stop: 1.1 };
        addM({ tex: 'bang', x: PL.x, y: 3.4, z: PL.z });
      }
    }
    if (indoor) {
      if (!S.quest[0].done) addM({ tex: 'bang', x: W.cabin.chest.x, y: 1.72, z: W.cabin.chest.z });
      else addM({ tex: 'bang', x: W.cabin.door.x, y: 2.42, z: W.cabin.door.z });
    } else if (chiefMode) {
      if (!CHIEF_STATE.letterDone) addM({ tex: 'bang', x: ca.chief.x, y: 2.28, z: ca.chief.z });
      addM({ tex: 'ask', x: ca.door.x - 0.35, y: 2.35, z: ca.door.z });
    } else {
      if (goddessAwakened() && G && S.subQuest[0] && !S.subQuest[0].done) addM({ tex: 'ask', x: G.x, y: 3.14, z: G.z });
      if (!S.quest[1].done) addM({ tex: 'bang', x: chiefDoorX, y: 3.0, z: chiefDoorZ });
    }
    if (tr) {
      var kind = tr.kind, idx = tr.idx, quest = tr.quest;
      if (kind === 'main') {
        if (idx === 0) {
          if (indoor) { trail = { pts: [[W.cabin.chest.x, W.cabin.chest.z]], stop: 0.75 }; addM({ tex: 'bang', x: W.cabin.chest.x, y: 1.72, z: W.cabin.chest.z }); }
          else if (chiefMode) exitChief();
          else { trail = { pts: [[W.cabinExterior.doorX, W.cabinExterior.doorZ]], stop: 1.5 }; addM({ tex: 'bang', x: W.cabinExterior.doorX, y: 2.9, z: W.cabinExterior.doorZ }); }
        } else if (idx === 1) { toChief(); }
        else if (idx === 2) { toPillar(); }
        else if (idx === 3) {
          /* 4단계 — 수락 전이면 촌장님, 수락 후면 동쪽 초보 사냥터 들짐승 */
          if (!S.q4Accepted) toChief(); else toEast(eastGate.x, eastGate.z, 'bang');
        } else if (idx === 4) { toChief(); }
        else if (idx === 5) {
          /* 6단계 — 수락 전이면 대장장이 브란(화덕 앞이 아닌 브란 앞), 수락 후면 고블린 야영지(동쪽 소나무 숲 언덕) */
          if (!S.q6Accepted) toBrant(); else toEast(eastGate.x, eastGate.z, 'bang');
        } else if (idx === 6) { toForge(); }
        else if (idx === 7) { toChief(); }
        else if (idx === 8) { toEast(eastGate.x, eastGate.z, 'bang'); }
        else if (idx === 9) { toChief(); }
      } else if (kind === 'sub') {
        if (quest.id === 'goddess') {
          if (!goddessAwakened()) { if (interior) { if (indoor) exitIndoor(); else exitChief(); } else toPillar(); }
          else if (interior) { if (indoor) exitIndoor(); else exitChief(); }
          else {
            var pts3 = waypointFilter(GW.west || [], player.x, player.z, G.x, G.z); pts3.push([G.x, G.z]);
            trail = { pts: pts3, stop: 1.25 };
            addM({ tex: 'ask', x: G.x, y: 3.14, z: G.z });
          }
        } else if (quest.id === 'forge') { toForge(); }
        else if (quest.id === 'well') {
          if (interior) { if (indoor) exitIndoor(); else exitChief(); }
          else {
            var pts4 = waypointFilter(GW.well || [], player.x, player.z, W.well.x, W.well.z); pts4.push([W.well.x, W.well.z]);
            trail = { pts: pts4, stop: 2.05 };
            addM({ tex: 'bang', x: W.well.x, y: 2.5, z: W.well.z });
          }
        }
      }
    }
    return { mode: interior ? 'indoor' : 'outdoor', trail: trail, markers: markers.slice(0, 6), key: tr ? tr.key : null };
  }
  /* 동쪽 사냥터 — 추적 퀘스트 목표 방향(들짐승 · 고블린 · 정찰대장 / 그 외 마을 복귀) */
  function updateEastQuestGuide(t) {
    var tr = resolveTracked();
    var target = null, key = 'east-gate', tex = 'ask', stop = 1.2;
    if (tr && tr.kind === 'main') {
      if (tr.idx === 3 && S.q4Accepted) { target = nearestHuntHome() || { x: 20.5, z: 2.5 }; key = 'east-hunt'; tex = 'bang'; }
      else if (tr.idx === 5 && S.q6Accepted) { target = nearestGoblinHome() || { x: 69.0, z: 1.0 }; key = 'east-goblin'; tex = 'bang'; }
      else if (tr.idx === 8) { target = { x: 109.8, z: 1.4 }; key = 'east-boss'; tex = 'bang'; stop = 2.6; }
    }
    if (!target) { target = { x: 17.4, z: 2.6 }; key = 'east-gate'; tex = 'ask'; }
    var gy = function (x, z) { return eastGroundY(x, z); };
    var trail = { pts: [[target.x, target.z]], stop: stop };
    var markers = [{ tex: tex, x: target.x, y: 2.0, z: target.z }];
    WORLD.updateQuestGuide({ mode: 'outdoor', px: player.x, pz: player.z, t: (typeof t === 'number' ? t : rafT), trail: trail, markers: markers, key: key, groundFn: gy });
    A1.guideTarget = { mode: 'zone', trail: trail, markers: markers, key: key, target: { x: Math.round(target.x * 100) / 100, z: Math.round(target.z * 100) / 100 } };
  }
  function updateQuestGuide(t) {
    if (!WORLD.updateQuestGuide) return;
    /* #80 촌장 3D 클로즈업 대사 중에는 금줄·머리위 !/? 마커를 숨긴다 */
    if (CHIEF_MEET.active) {
      WORLD.updateQuestGuide({ mode: 'indoor', px: player.x, pz: player.z, t: (typeof t === 'number' ? t : rafT), trail: null, markers: [] });
      A1.guideTarget = { mode: 'zone', trail: null, markers: [], key: null };
      return;
    }
    if (A1.mode === 'east') { updateEastQuestGuide(t); return; }
    if (isNewZoneMode(A1.mode)) {
      /* 마을·오두막 금줄 안내는 새 존(여관·동쪽 사냥터·던전·우물 지하 비밀 수로)에서 숨긴다 */
      WORLD.updateQuestGuide({ mode: 'indoor', px: player.x, pz: player.z, t: (typeof t === 'number' ? t : rafT), trail: null, markers: [] });
      A1.guideTarget = { mode: 'zone', trail: null, markers: [], key: null };
      return;
    }
    var g = buildGuide();
    WORLD.updateQuestGuide({ mode: g.mode, px: player.x, pz: player.z, t: (typeof t === 'number' ? t : rafT), trail: g.trail, markers: g.markers, key: g.key });
    A1.guideTarget = g;
  }
  A1.refreshGuide = function () { updateQuestGuide(rafT); return A1.guideTarget; };

  /* ------------------------------------------------------ 동적 상호작용 버튼 (v89)
   * 상호작용 버튼·프롬프트는 상자·문·화덕·우물·모닥불·오두막 문 근처일 때만 팝업. */
  /* 2026-12-28 #51 — "상호작용 · …" 딱딱한 앞말 제거 → 상황에 맞는 짧은 말로 통일 */
  var INTERACT_TEXT = {
    chest: '참나무 상자 열기',
    door: '문 열기',
    exit: '문밖으로 나가기',
    forge: '대장간 화덕 살펴보기',
    forge_up: '유품 연마하기',
    well: '우물 사다리로 내려가기',
    campfire: '모닥불에 몸 녹이기',
    goddess: '여신 초코에게 기도하기',
    pillar: '빛기둥 살펴보기',
    portal: '귀환 포탈로 들어가기',
    cabin: '오두막 들어가기',
    chiefDoor: '촌장집 들어가기',
    chief: '촌장님과 대화하기',
    chiefAfter: '촌장님과 대화하기',
    chiefDoorOut: '촌장집 밖으로 나가기',
    chiefExit: '마을로 나가기',
    'npc:blacksmith': '대장장이 브란에게 말 걸기',
    'npc:generalMerchant': '잡화상 마를렌에게 말 걸기',
    'npc:innkeeper': '여관 주인 헬레나에게 말 걸기',
    'npc:chief': '촌장님께 말 걸기',
    /* 2026-12-26 1막 본편 개통 — 여관 · 동쪽 사냥터 · 던전 · 우물 지하 비밀 수로 */
    innDoor: '여관 「잿빛 멧돼지」 들어가기',
    innExit: '여관 밖 — 마을로 나가기',
    innHatch: '지하창고 비밀 계단으로 내려가기',
    wellLadder: '우물 사다리로 올라가기',
    wellStairs: '비밀 계단으로 올라가기',
    wellIronDoor: '깊숙한 철문 열기 — 지하 묘지로',
    wellChest: '낡은 보물상자 열기',
    wellChestOpen: '빈 보물상자',
    wellNote: '낡은 쪽지 읽기',
    'cave:dungeon_wolf': '버려진 늑대 굴 들어가기',
    'cave:dungeon_ore': '숨겨진 광맥 굴 들어가기',
    'cave:dungeon_crypt': '잊혀진 지하 묘지 들어가기',
    dungeonExit: '동쪽 사냥터로 돌아가기',
    dungeonPortal: '귀환 포탈로 나가기 — 고향 마을',
    cryptDoor: '젖은 철문으로 돌아가기',
    /* #58 숨은 비밀상자(강아지가 찾아낸 뒤에만 열기 가능) · #60 요리 불 곁 */
    secretChest: '숨은 보물상자 열기',
    innHearth: '벽난로 앞에서 요리하기',
    cookHearth: '벽난로 앞에서 요리하기',
    waypoint: '이동 포탈 열기',
    /* 2026-12-28 — 1→2막 연결: ② 성문 언덕길 아덴 외성 성문 경비병 (act1_arden_road_darkengine.ARDEN_GATE_LINK) */
    ardenGate: '성문 경비병과 대화'
  };
  var lastInteractKey = '@';
  /* #75 — 문·출입구는 자동 출입으로 전환: 상호작용 버튼·프롬프트를 띄우지 않는다(문에는 은은한 빛만) */
  var DOOR_PROMPT_KEYS = { door: 1, exit: 1, cabin: 1, chiefDoor: 1, chiefDoorOut: 1, chiefExit: 1, innDoor: 1, innExit: 1 };
  function outdoorTarget() {
    /* 주인공 개인 귀환 포탈(#65) — 광장 서쪽 빈자리 · 가까이 있으면 상호작용으로 진입 */
    if (PORTAL.obj && PORTAL.mode && PORTAL.at && dist(player.x, player.z, PORTAL.at.x, PORTAL.at.z) < 2.4) return 'portal';
    /* #65 거점 고정 이동 포탈 — 마을 광장 동쪽 사이드(9.4,-1.0) */
    if (typeof WAYPOINT_SPOTS !== 'undefined' && dist(player.x, player.z, WAYPOINT_SPOTS.village.x, WAYPOINT_SPOTS.village.z) < WAYPOINT_REACH) return 'waypoint';
    if (W.chiefHouse && dist(player.x, player.z, W.chiefHouse.doorX, W.chiefHouse.doorZ) < W.chiefHouse.doorR) return 'chiefDoor';
    /* #55 6단계 — 대장장이 브란은 화덕 반경(2.35m) 안에 서 있으므로, 브란 바로 앞(2.0m 이내)에서는 화덕보다 브란과의 대화를 우선한다 */
    var npcPre = nearestOutdoorNpc(player.x, player.z);
    if (npcPre && npcPre.id === 'blacksmith' && npcPre.dist <= 2.0) return 'npc:blacksmith';
    if (dist(player.x, player.z, W.forge.x, W.forge.z) < W.forge.r) return 'forge';
    if (dist(player.x, player.z, W.well.x, W.well.z) < W.well.r) return 'well';
    if (CFG.GODDESS && goddessAwakened() && dist(player.x, player.z, CFG.GODDESS.x, CFG.GODDESS.z) < CFG.GODDESS.r) return 'goddess';
    if (CFG.PILLAR && pillarActive() && dist(player.x, player.z, CFG.PILLAR.x, CFG.PILLAR.z) < 2.8) return 'pillar';
    if (WORLD.campfirePos && dist(player.x, player.z, WORLD.campfirePos.x, WORLD.campfirePos.z) < 2.2) return 'campfire';
    if (dist(player.x, player.z, W.cabinExterior.doorX, W.cabinExterior.doorZ) < W.cabinExterior.doorR) return 'cabin';
    /* 2026-12-26 1막 본편 개통 — 여관 「잿빛 멧돼지」 문 앞 → 여관 실내 */
    if (dist(player.x, player.z, INN_DOOR.x, INN_DOOR.z) < INN_DOOR.r) return 'innDoor';
    /* 2026-12-26 — 마을 NPC 3종 말 걸기(3.8m 이내). 화덕·우물·여신·모닥불·문 닻이 우선이고,
     * 그 밖의 자리에서 3.8m 안에 들어온 가장 가까운 NPC 를 가리킨다 */
    var npc = nearestOutdoorNpc(player.x, player.z);
    if (npc) return 'npc:' + npc.id;
    return null;
  }
  /* #70 안전 구역 상황별 메달 라벨 — [대화] / [들어가기] / [나가기] / [열기] / [가호] / [이동] (2~4글자 짧은 말) */
  function interactShortLabel(key) {
    if (!key) return '';
    key = String(key);
    if (key.indexOf('npc:') === 0) return '대화';
    if (key.indexOf('cave:') === 0) return '들어가기';
    if (key === 'chief' || key === 'chiefAfter') return '대화';
    if (key === 'goddess') return '가호';
    if (key === 'portal') return '이동';
    if (key === 'waypoint') return '이동';
    if (key === 'ardenGate') return '대화';
    if (key === 'exit' || key === 'chiefDoorOut' || key === 'chiefExit' || key === 'innExit' || key === 'wellLadder' || key === 'wellStairs') return '나가기';
    if (key === 'cabin' || key === 'chiefDoor' || key === 'innDoor' || key === 'well' || key === 'innHatch') return '들어가기';
    if (key === 'chest' || key === 'door' || key === 'wellChest' || key === 'wellIronDoor' || key === 'forge') return '열기';
    if (key === 'forge_up') return '연마';
    if (key === 'campfire') return '쉬기';
    if (key === 'wellNote') return '읽기';
    if (key === 'secretChest') return '열기';
    if (key === 'innHearth' || key === 'cookHearth') return '요리';   /* #60 요리 불 곁 */
    return '열기';
  }
  A1.interactShortLabel = interactShortLabel;
  function setInteract(target) {
    if (target && DOOR_PROMPT_KEYS[target]) target = null;   /* #75 문은 자동 출입 — 버튼·프롬프트 없음 */
    interactTarget = target;
    var key = target || '';
    if (target === 'door' && WORLD.INDOOR.doorOpen) key = 'exit';
    if (target === 'forge' && A1.upgradeReady()) key = 'forge_up';
    if (target === 'chiefDoorOut') key = 'chiefDoorOut';
    /* 2026-12-27 — 촌장집 안의 같은 대상 'chiefDoor' 는 나가는 문이다: 안에서 「촌장집에 들어가기」 대신 「마을로 나가기」로 안내 */
    if (target === 'chiefDoor' && A1.mode === 'chief') key = 'chiefExit';
    if (key === lastInteractKey) return;
    lastInteractKey = key;
    var btn = el('tAct'), pr = el('a1Prompt');
    var h = hudApi();
    if (!key) {
      A1.interactLabel = '';
      if (h) h.setInteract(false, ''); else if (btn) btn.classList.add('a1-hidden');
      if (pr) pr.classList.add('a1-hidden');
      A1.interactVisible = false;
    } else {
      var label = INTERACT_TEXT[key] || (key.indexOf('npc:') === 0 ? '말 걸기' : key);
      if (key === 'waypoint') label = '이동 포탈 열기 — ' + (waypointCurrentId() === 'watchtower' ? '동쪽 망루' : '고향 마을');
      var shortLab = interactShortLabel(key);
      A1.interactLabel = shortLab;
      if (h) h.setInteract(true, shortLab); else if (btn) btn.classList.remove('a1-hidden');
      /* #51 — 딱딱한 "상호작용 · " 앞말 없이 행동 문구만: 아이콘 + 짧은 말 */
      if (h && h.setInteractLabel) h.setInteractLabel(label);
      if (pr) { pr.innerHTML = icoSvg('hand') + '<b>' + label + '</b>'; pr.classList.remove('a1-hidden'); }
      A1.interactVisible = true;
    }
    checkLayout();
  }

  /* ------------------------------------------------------ 마을 NPC 3종 말 걸기 대화창 (2026-12-26 · PR #807 NPC 3종 실배치 연결)
   *  · 3.8m 이내 → E 키 / 우하단 tAct(interactNow) → openNpcTalk(id) → #a1NpcTalk
   *  · 대장장이 브란  : 유품 무기 강화/수리 안내 + 강화 가능 여부 표시 · [유품 연마 · 강화] · [가방 열기]
   *  · 잡화상 마를렌  : 생명력/마나 물약 골드 구매 — 실제 G 차감 + S.potions +1 · 골드 부족 시 버튼 비활성/안내
   *  · 여관 주인 헬레나: 휴식(HP·MP 100% + 짧은 암전 #a1RestFade + 효과음) + 2막/여관 실내 안내 대사 */
  function npcTalkEsc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function npcTalkBtn(id, primary, ico, label, sub, disabled) {
    return '<button type="button" class="a1-nt-btn' + (primary ? ' primary' : '') + '" id="' + id + '"' + (disabled ? ' disabled' : '') + '>' +
      '<span class="a1-ico">' + icoSvg(ico) + '</span><span>' + npcTalkEsc(label) + (sub ? ' <span class="a1-nt-sub">' + npcTalkEsc(sub) + '</span>' : '') + '</span></button>';
  }
  function renderNpcTalk() {
    var card = el('npcTalkCard'); if (!card) return;
    var id = NPC_TALK.id, def = id ? npcFind(id) : null, T = id ? NPC_TALK_TEXT[id] : null;
    if (!def || !T) return;
    if (el('npcTalkRole')) el('npcTalkRole').textContent = T.chip || T.role;
    if (el('npcTalkName')) el('npcTalkName').textContent = def.name;
    if (el('npcTalkLine')) el('npcTalkLine').textContent = T.line;
    var noteEl = el('npcTalkNote'), actEl = el('npcTalkActions'), goldEl = el('npcTalkGold');
    if (goldEl) goldEl.innerHTML = '<span class="a1-ico">' + icoSvg('coin') + '</span> 보유 ' + S.gold + ' G';
    if (!noteEl || !actEl) return;
    var note = '', actions = '';
    if (id === 'blacksmith') {
      var C = CFG.UPGRADE_COSTS[2], mats = S.mats || {};
      var need = '녹슨 철조각 <b>' + (mats.rustIron || 0) + '/' + C.mats.rustIron + '</b> · 거친 가죽 <b>' + (mats.roughLeather || 0) + '/' + C.mats.roughLeather + '</b> · 골드 <b>' + S.gold + '/' + C.gold + '</b>';
      var lineEl = el('npcTalkLine');
      /* #55 6단계 — 브란 의뢰 : 고블린 야영지의 빼앗긴 재료 · 7단계 유품 연마 → 촌장 급한 호출 */
      var q5 = !!(S.quest[5] && S.quest[5].done), q6 = !!(S.quest[6] && S.quest[6].done), q4done = !!(S.quest[4] && S.quest[4].done);
      var brantAccept = q4done && !q5;
      if (lineEl) {
        if (brantAccept) lineEl.textContent = '이 낡은 물건은 내가 예전에 손본 적이 있다. 좋은 쇠와 가죽이 있어야 다시 숨을 쉬지. 고블린 야영지에 빼앗긴 재료가 있다네. 가져오면 내가 책임지고 벼려 주지.';
        else if (q5 && !q6 && !S.upgraded) lineEl.textContent = '보게. 녹 아래 이 문장이 아직 살아 있어. 아버지 이름에 부끄럽지 않을 물건이지. 아, 촌장님이 급히 자네를 찾으시더군. 가 보게.';
        else if (q6 || S.upgraded) lineEl.textContent = '보게. 녹 아래 이 문장이 아직 살아 있어. 아버지 이름에 부끄럽지 않을 물건이지. 아, 촌장님이 급히 자네를 찾으시더군. 얼른 가 보게.';
      }
      if (brantAccept) {
        if (!S.q6Accepted) {
          note = '<span class="ok">새 의뢰</span> — 고블린 야영지에서 빼앗긴 재료를 되찾아 오게. · 고블린 처치 <b>' + Math.min(S.quest[5].count || 0, S.quest[5].target) + '/' + S.quest[5].target + '</b>';
          actions = npcTalkBtn('npcActBrantQuest', true, 'scroll', '고블린 야영지로 — 재료 되찾기', '동쪽 소나무 숲 언덕', false) + npcTalkBtn('npcActSmithBag', false, 'bag', '가방 열기', '', false);
        } else {
          note = '<span class="ok">의뢰 진행 중</span> — 고블린 야영지에서 빼앗긴 재료를 되찾아 오게. · 고블린 처치 <b>' + Math.min(S.quest[5].count || 0, S.quest[5].target) + '/' + S.quest[5].target + '</b>';
          actions = npcTalkBtn('npcActSmithUpgrade', false, 'hammer', '유품 연마 · 강화', '재료 회수 먼저', true) + npcTalkBtn('npcActSmithBag', false, 'bag', '가방 열기', '', false);
        }
      } else if (!S.heirloom) {
        note = '<span class="ng">유품 없음</span> — 오두막의 참나무 상자에서 아버지의 유품을 먼저 찾아야 하네. · ' + need;
        actions = npcTalkBtn('npcActSmithUpgrade', false, 'hammer', '유품 연마 · 강화', '유품 없음', true) + npcTalkBtn('npcActSmithBag', false, 'bag', '가방 열기', '', false);
      } else if (S.upgraded) {
        var h2 = CFG.HEIRLOOM[S.classId][S.heirloom.stage - 1];
        note = '<span class="ok">연마 완료</span> — ' + npcTalkEsc(h2.name) + ' (' + npcTalkEsc(CFG.TIER_LABEL[S.heirloom.stage - 1]) + ' · ' + S.heirloom.stage + '/5단계). 이만하면 수리할 곳도 없군. · ' + need;
        actions = npcTalkBtn('npcActSmithUpgrade', false, 'hammer', '유품 연마 · 강화', '완료', true) + npcTalkBtn('npcActSmithBag', false, 'bag', '가방 열기', '', false);
      } else if (A1.upgradeReady()) {
        note = '<span class="ok">연마 가능</span> — 재료가 다 모였군! 지금 바로 유품을 벼려 줄 수 있네. · ' + need;
        actions = npcTalkBtn('npcActSmithUpgrade', true, 'hammer', '유품 연마 · 강화', '공격력 +' + CFG.TIER_ATK[1], false) + npcTalkBtn('npcActSmithBag', false, 'bag', '가방 열기', '', false);
      } else if (!q5) {
        note = '<span class="ng">의뢰 전</span> — 촌장님의 심부름을 먼저 마치고 오게. · ' + need;
        actions = npcTalkBtn('npcActSmithUpgrade', false, 'hammer', '유품 연마 · 강화', '촌장님 심부름 먼저', true) + npcTalkBtn('npcActSmithBag', false, 'bag', '가방 열기', '', false);
      } else {
        note = '<span class="ng">연마 불가 — 재료 부족</span> · ' + need;
        actions = npcTalkBtn('npcActSmithUpgrade', false, 'hammer', '유품 연마 · 강화', '재료 부족', true) + npcTalkBtn('npcActSmithBag', false, 'bag', '가방 열기', '', false);
      }
    } else if (id === 'generalMerchant') {
      var hpP = NPC_SHOP.hp.price, mpP = NPC_SHOP.mp.price;
      var hpN = S.potions.hp || 0, mpN = S.potions.mp || 0;
      var canHp = S.gold >= hpP, canMp = S.gold >= mpP;
      note = '생명력 물약 <b>×' + hpN + '</b> (' + NPC_SHOP.hp.effect + ' · ' + hpP + ' G) · 마나 물약 <b>×' + mpN + '</b> (' + NPC_SHOP.mp.effect + ' · ' + mpP + ' G)';
      if (!canHp || !canMp) {
        note += '<br><span class="ng">골드 부족</span> — 보유 ' + S.gold + ' G' +
          (!canHp ? ' · 생명력 물약에 ' + (hpP - S.gold) + ' G 부족' : '') + (!canMp ? ' · 마나 물약에 ' + (mpP - S.gold) + ' G 부족' : '') + ' — 들판 몬스터를 사냥해 골드를 모으게나.';
      }
      actions = npcTalkBtn('npcActBuyHp', canHp, 'potion-hp', '생명력 물약 구매', hpP + ' G · HP +40', !canHp) + npcTalkBtn('npcActBuyMp', canMp, 'potion-mp', '마나 물약 구매', mpP + ' G · MP +30', !canMp);
    } else if (id === 'innkeeper') {
      var full = S.hp >= S.maxHp && S.mp >= S.maxMp;
      note = 'HP <b>' + Math.ceil(S.hp) + '/' + Math.ceil(S.maxHp) + '</b> · MP <b>' + Math.floor(S.mp) + '/' + Math.floor(S.maxMp) + '</b> — 여관에서 쉬면 HP·MP가 100% 회복된다.' +
        (full ? '<br><span class="ok">기력이 가득하다</span> — 지금은 쉴 필요가 없어 보이는군.' : '');
      actions = npcTalkBtn('npcActRest', !full, 'flame', '여관에서 쉬어 가기', 'HP·MP 완전 회복', full) + npcTalkBtn('npcActInnInfo', false, 'door', '여관 실내 안내', '2막', false);
    } else if (id === 'chief') {
      note = '동쪽 문 밖 — <b>동쪽 초보 사냥터</b>(초원 입구 → 소나무 숲 언덕 → 낡은 망루 폐허)와 던전 3곳.<br>광장 <b>우물 사다리</b>와 여관 <b>지하창고 비밀 계단</b>은 아래 <b>우물 지하 비밀 수로</b>로 이어지고, 그 안의 <b>깊숙한 철문</b>은 지하 묘지로 곧장 통하네.';
      actions = npcTalkBtn('npcActChiefWell', false, 'water', '우물 비밀 수로 안내', '광장 우물', false) + npcTalkBtn('npcActChiefInn', false, 'door', '여관 실내 열기', '잿빛 멧돼지', false);
    }
    noteEl.innerHTML = note;
    actEl.innerHTML = actions;
    var b;
    b = el('npcActBrantQuest'); if (b) b.addEventListener('click', function () { brantAcceptQuest(); });
    b = el('npcActSmithUpgrade'); if (b) b.addEventListener('click', function () { npcUpgrade(); });
    b = el('npcActSmithBag'); if (b) b.addEventListener('click', function () { npcSmithBag(); });
    b = el('npcActBuyHp'); if (b) b.addEventListener('click', function () { npcBuy('hp'); });
    b = el('npcActBuyMp'); if (b) b.addEventListener('click', function () { npcBuy('mp'); });
    b = el('npcActRest'); if (b) b.addEventListener('click', function () { innRest(); });
    b = el('npcActInnInfo'); if (b) b.addEventListener('click', function () {
      NPC_TALK.innInfos++; NPC_TALK.lastAction = 'innInfo';
      toast(icoSvg('door') + ' 여관 「잿빛 멧돼지」 — 실내와 2층 다락방은 2막에서 문을 연다');
    });
    b = el('npcActChiefWell'); if (b) b.addEventListener('click', function () {
      NPC_TALK.lastAction = 'chiefWell';
      toast(icoSvg('water') + ' 촌장 — 광장 우물 앞에서 사다리를 타고 내려가게나. 여관 지하창고의 비밀 계단으로도 닿지.');
    });
    b = el('npcActChiefInn'); if (b) b.addEventListener('click', function () {
      NPC_TALK.lastAction = 'chiefInn';
      closeNpcTalk();
      zoneTravel('inn', 'fromVillage', { via: 'inn_door' });
    });
  }
  function openNpcTalk(id) {
    if (S.dead || FLASH.active || A1.bagOpen || LETTER_POP.open || WAKE.active || CHEST_CINE.active) return false;
    if (A1.mode !== 'outdoor') return false;
    var def = npcFind(id);
    if (!def) return false;
    NPC_TALK.open = true; NPC_TALK.id = id; A1.npcTalkOpen = true;
    NPC_TALK.last = { id: def.id, name: def.name, role: (NPC_TALK_TEXT[id] || {}).role || def.role || '' };
    NPC_TALK.opens++; NPC_TALK.lastOpenedAt = nowMs(); NPC_TALK.lastAction = 'open';
    var dlg = el('a1NpcTalk'); if (dlg) dlg.classList.remove('a1-hidden');
    /* 대화 중에는 상호작용 프롬프트·강화 버튼을 가린다(닫으면 closeNpcTalk 가 복원) */
    var pr = el('a1Prompt'); if (pr) pr.classList.add('a1-hidden');
    var up = el('a1Upgrade'); if (up) up.classList.add('a1-hidden');
    A1.interactLabel = '';
    var h = hudApi(); if (h) h.setInteract(false, ''); else { var tb = el('tAct'); if (tb) tb.classList.add('a1-hidden'); }
    A1.interactVisible = false;
    renderNpcTalk();
    sfx('ui');
    return true;
  }
  function closeNpcTalk() {
    if (!NPC_TALK.open) return false;
    NPC_TALK.open = false; NPC_TALK.id = null; A1.npcTalkOpen = false;
    var dlg = el('a1NpcTalk'); if (dlg) dlg.classList.add('a1-hidden');
    NPC_TALK.closes++; NPC_TALK.lastAction = 'close';
    /* 대화창이 떠 있는 동안 가렸던 프롬프트·강화 버튼 복원 — setInteract 는 같은 키면 건너뛰므로 키를 초기화한다 */
    lastInteractKey = '@';
    if (A1.mode === 'outdoor') setInteract(outdoorTarget());
    A1.updateHud();
    sfx('ui');
    return true;
  }
  /* 대장장이 브란 — 유품 강화(1탭 확정) / 가방 열기 */
  function npcUpgrade() {
    if (!NPC_TALK.open || NPC_TALK.id !== 'blacksmith') return false;
    if (!A1.upgradeReady()) {
      toast(icoSvg('hammer') + ' 아직 유품을 벼릴 재료가 모자라다');
      sfx('ui'); renderNpcTalk();
      return false;
    }
    doUpgrade();
    NPC_TALK.upgrades++; NPC_TALK.lastAction = 'upgrade';
    renderNpcTalk();
    return true;
  }
  /* #55 6단계 — 브란 의뢰 수락 */
  function brantAcceptQuest() {
    if (!NPC_TALK.open || NPC_TALK.id !== 'blacksmith') return false;
    if (!(S.quest[4] && S.quest[4].done && S.quest[5] && !S.quest[5].done)) return false;
    if (!S.q6Accepted) {
      S.q6Accepted = true;
      NPC_TALK.lastAction = 'acceptQuest';
      toast(icoSvg('scroll') + ' 브란 — 동쪽 소나무 숲 언덕의 고블린 야영지에서 빼앗긴 재료를 되찾아 오게.');
      sfx('ui'); autosave('quest');
    }
    renderNpcTalk(); A1.updateHud();
    return true;
  }
  function npcSmithBag() {
    if (!NPC_TALK.open || NPC_TALK.id !== 'blacksmith') return false;
    NPC_TALK.bagOpens++; NPC_TALK.lastAction = 'bag';
    closeNpcTalk();
    if (A1.openBag) A1.openBag();
    return true;
  }
  /* 잡화상 마를렌 — 생명력/마나 물약 골드 구매 */
  function npcBuy(kind) {
    if (!NPC_TALK.open || NPC_TALK.id !== 'generalMerchant') return false;
    var item = NPC_SHOP[kind]; if (!item) return false;
    if (S.gold < item.price) {
      toast(icoSvg('coin') + ' 골드가 부족하다 — ' + item.name + ' ' + item.price + ' G · 보유 ' + S.gold + ' G');
      sfx('ui'); renderNpcTalk();
      return false;
    }
    S.gold -= item.price;
    S.potions[kind] = (S.potions[kind] || 0) + 1;
    NPC_TALK.buys++; NPC_TALK.buysBy[kind] = (NPC_TALK.buysBy[kind] || 0) + 1; NPC_TALK.lastAction = 'buy:' + kind;
    sfx('gold');
    toast(icoSvg(kind === 'hp' ? 'potion-hp' : 'potion-mp') + ' ' + item.name + ' ×1 구매 — ' + icoSvg('coin') + ' -' + item.price + ' G (보유 ' + S.gold + ' G)');
    A1.updateHud();
    if (A1.bagOpen) renderBag();
    renderNpcTalk();
    return true;
  }
  /* 여관 주인 헬레나 — 짧은 암전 + HP·MP 100% 회복 */
  function clearRestTimers() { for (var i = 0; i < REST.timers.length; i++) clearTimeout(REST.timers[i]); REST.timers = []; }
  function innRest() {
    if (REST.active || S.dead) return false;
    if (S.hp >= S.maxHp && S.mp >= S.maxMp) { toast(icoSvg('flame') + ' 기력이 가득하다 — 지금은 쉴 필요가 없다'); sfx('ui'); renderNpcTalk(); return false; }
    REST.active = true; REST.startedAt = nowMs();
    REST.lastHeal = { hp: Math.ceil(S.hp), mp: Math.floor(S.mp), maxHp: Math.ceil(S.maxHp), maxMp: Math.ceil(S.maxMp), healedAt: 0 };
    NPC_TALK.lastAction = 'rest';
    var fade = el('a1RestFade'); if (fade) fade.classList.add('is-on');
    sfx('portal');
    clearRestTimers();
    REST.timers.push(setTimeout(function () {
      S.hp = S.maxHp; S.mp = S.maxMp;
      REST.lastHeal.healedAt = nowMs();
      sfx('potion');
      A1.updateHud();
      if (A1.bagOpen) renderBag();
      if (NPC_TALK.open) renderNpcTalk();
    }, 340));
    REST.timers.push(setTimeout(function () { var f = el('a1RestFade'); if (f) f.classList.remove('is-on'); }, 640));
    REST.timers.push(setTimeout(function () {
      REST.active = false; REST.count++; REST.lastEndAt = nowMs(); REST.timers = [];
      toast(icoSvg('flame') + ' 여관 「잿빛 멧돼지」에서 푹 쉬었다 — HP·MP 완전 회복');
    }, 980));
    return true;
  }
  A1.openNpcTalk = openNpcTalk;
  A1.closeNpcTalk = closeNpcTalk;
  A1.npcBuy = npcBuy;
  A1.npcUpgrade = npcUpgrade;
  A1.npcRest = innRest;
  A1.npcTalkState = function () {
    var dlg = el('a1NpcTalk');
    var buttons = Array.prototype.map.call(document.querySelectorAll('#npcTalkActions button'), function (b) { return { id: b.id, text: (b.textContent || '').replace(/\s+/g, ' ').trim(), disabled: !!b.disabled }; });
    return {
      open: NPC_TALK.open, id: NPC_TALK.id, last: NPC_TALK.last ? { id: NPC_TALK.last.id, name: NPC_TALK.last.name, role: NPC_TALK.last.role } : null,
      opens: NPC_TALK.opens, closes: NPC_TALK.closes, buys: NPC_TALK.buys, buysBy: { hp: NPC_TALK.buysBy.hp || 0, mp: NPC_TALK.buysBy.mp || 0 },
      rests: REST.count, restActive: REST.active, lastHeal: REST.lastHeal ? Object.assign({}, REST.lastHeal) : null,
      upgrades: NPC_TALK.upgrades, bagFromNpc: NPC_TALK.bagOpens, innInfos: NPC_TALK.innInfos, lastAction: NPC_TALK.lastAction, lastOpenedAt: NPC_TALK.lastOpenedAt,
      reach: NPC_REACH, shop: { hp: NPC_SHOP.hp.price, mp: NPC_SHOP.mp.price },
      nearest: (A1.mode === 'outdoor') ? nearestOutdoorNpc(player.x, player.z) : null,
      npcs: npcDefs().map(function (n) { return { id: n.id, name: n.name, role: (NPC_TALK_TEXT[n.id] || {}).role || n.role || '', x: Math.round(n.x * 1000) / 1000, z: Math.round(n.z * 1000) / 1000 }; }),
      dom: {
        visible: !!(dlg && !dlg.classList.contains('a1-hidden')),
        role: el('npcTalkRole') ? el('npcTalkRole').textContent : '',
        name: el('npcTalkName') ? el('npcTalkName').textContent : '',
        line: el('npcTalkLine') ? el('npcTalkLine').textContent : '',
        note: el('npcTalkNote') ? el('npcTalkNote').textContent : '',
        gold: el('npcTalkGold') ? el('npcTalkGold').textContent : '',
        restFadeOn: !!(el('a1RestFade') && el('a1RestFade').classList.contains('is-on')),
        buttons: buttons
      }
    };
  };
  (function bindNpcTalkDom() {
    var dlg = el('a1NpcTalk');
    if (dlg) dlg.addEventListener('click', function (e) { if (e.target === dlg) closeNpcTalk(); });
    var x = el('npcTalkClose');
    if (x) x.addEventListener('click', function (e) { if (e) e.stopPropagation(); closeNpcTalk(); });
  })();

  /* ------------------------------------------------------ 유품 강화(1탭 확정) */
  function doUpgrade() {
    if (S.upgraded || !A1.upgradeReady()) return;
    var c = CFG.UPGRADE_COSTS[2];
    S.mats.rustIron -= c.mats.rustIron;
    S.mats.roughLeather -= c.mats.roughLeather;
    S.gold -= c.gold;
    S.upgraded = true;
    S.heirloom = { stage: 2 };
    refreshHeirloomItem();   // 장착/보관 중인 유품 아이템을 2단계(공격력 +CFG.TIER_ATK[1])로 교체 → 스탯·3D·가방 단일 경로 갱신
    afterEquipmentChange();
    sfx('forge');
    /* #88⑨ — 유품 연마(2단계) 때 브란이 아버지가 맡겨 두었던 「두 번째 기술서」를 건넨다 → 11시 주력 스킬 2 해금 */
    unlockSkill2('upgrade');
    questProgress(6, 1);   /* #55 7단계 「아버지의 문장」 — 유품 연마 완료 → 촌장님이 급히 부른다 */
    var h = CFG.HEIRLOOM[S.classId][1];
    toast(icoSvg('hammer') + ' ' + h.name + ' — 유품이 은빛으로 빛난다! (공격력 +' + CFG.TIER_ATK[1] + ')');
    autosave('upgrade');
    A1.updateHud();
  }
  A1.tryUpgrade = function () { doUpgrade(); };
  /** #88⑨ 주력 스킬 2 해금 — 기본 기술서(스킬1)와 별개 해금 경로(유품 연마). 중복 해금 없음 */
  function unlockSkill2(source) {
    if (S.unlocked.skill2) return false;
    S.unlocked.skill2 = true;
    var sd2 = skillDef(2);
    SKILL_INFO_KEY = '';
    syncSkillHud(); pushSkillInfo(true); applyLoadout();
    toast(icoSvg('scroll') + ' 아버지의 두 번째 기술서 — 「' + (sd2 ? sd2.name : '주력 스킬 2') + '」 해금! (11시 슬롯)');
    sfx('skill');
    try { A1.lastSkillUnlock = { skill2: true, source: source || 'upgrade', at: nowMs() }; } catch (e) {}
    return true;
  }
  A1.qaUnlockSkill2 = function () { return unlockSkill2('qa'); };
  A1.skillUnlockState = function () { return { attack: !!S.unlocked.attack, skillBook: !!S.unlocked.skillBook, skill2: !!S.unlocked.skill2, ult: !!S.unlocked.ult, last: A1.lastSkillUnlock || null }; };

  /* ------------------------------------------------------ 무기 부착 (실제 3D 기사 리그가 있으면 절차 검은 숨긴다 — 장검은 rig 의 DEF-hand.R 소켓에 있음) */
  function attachWeapon() {
    if (player.weapon && player.weapon.parent) player.weapon.parent.remove(player.weapon);
    var eqW = S.equipped.weapon;
    var glow = (eqW && eqW.kind === 'heirloom' && S.heirloom) ? CFG.TIER_GLOW[S.heirloom.stage - 1] : null;
    player.weapon = WORLD.buildWeapon(S.classId, glow);
    player.weapon.position.set(0.3, 0.95, 0.05);
    /* 2026-12-26 장비 슬롯 기준 — 무기 슬롯에 실제 장착된 무기가 있을 때만 절차 검을 보인다 */
    player.weapon.visible = !!eqW && !(player.heroRig && player.heroRig.ready);
    player.group.add(player.weapon);
  }

  /* ------------------------------------------------------ 장비(장착) 규칙 — 2026-12-26
   *  S.equipped 슬롯 하나가 스탯·가방·3D 의 단일 진실 원천이다.
   *  · 획득: 슬롯이 비어 있으면 자동 장착, 이미 차 있으면 가방(backpack)에만 보관.
   *  · 해제/교체: unequipGear / equipGear → afterEquipmentChange 가 스탯·3D·가방을 한 번에 갱신. */
  function heirloomItem() {
    if (!S.heirloom) return null;
    var h = CFG.HEIRLOOM[S.classId][S.heirloom.stage - 1];
    return {
      id: 'heirloom', kind: 'heirloom', slot: 'weapon', armorMode: null, name: h.name, ico: classIco(), rarity: 'gold',
      stage: S.heirloom.stage, desc: h.desc, stats: { atk: CFG.TIER_ATK[S.heirloom.stage - 1] || 0 }
    };
  }
  function allOwnedGear() {
    var list = [];
    for (var i = 0; i < EQUIP_SLOT_IDS.length; i++) { var it = S.equipped[EQUIP_SLOT_IDS[i]]; if (it) list.push(it); }
    for (var j = 0; j < S.backpack.length; j++) list.push(S.backpack[j]);
    return list;
  }
  function isEquippedItem(item) { return !!(item && item.slot && S.equipped[item.slot] === item); }
  function grantGear(item) {
    if (!item || EQUIP_SLOT_IDS.indexOf(item.slot) < 0) return { equipped: false, stored: false };
    /* 2026-12-27 — 보조 슬롯 장착 공식: 지금 무기와 맞지 않는 보조(예: 한손검에 화살통·양손검에 방패)는 자동 장착하지 않고 가방 보관 */
    if (item.slot === 'offhand' && !S.equipped.offhand && canEquipOffhandNow(item).ok) {
      S.equipped.offhand = item; afterEquipmentChange(); return { equipped: true, stored: false };
    }
    if (!S.equipped[item.slot] && item.slot !== 'offhand') {
      S.equipped[item.slot] = item;
      if (item.slot === 'weapon') releaseIncompatibleOffhand();
      afterEquipmentChange();
      return { equipped: true, stored: false };
    }
    S.backpack.push(item);
    if (A1.bagOpen) renderBag();
    return { equipped: false, stored: true };
  }
  /** 2026-12-27 — 현재 무기 공식에 맞지 않는 보조 슬롯(양손 무기·세트 불일치)을 가방으로 돌려보낸다 */
  function releaseIncompatibleOffhand() {
    var off = S.equipped.offhand; if (!off) return null;
    if (canEquipOffhandNow(off).ok) return null;
    S.equipped.offhand = null; S.backpack.push(off);
    return off;
  }
  function unequipGear(slot) {
    var it = S.equipped[slot];
    if (!it) return false;
    S.equipped[slot] = null;
    S.backpack.push(it);
    afterEquipmentChange();
    return true;
  }
  function equipGear(item) {
    if (!item || EQUIP_SLOT_IDS.indexOf(item.slot) < 0) return false;
    var slot = item.slot;
    if (S.equipped[slot] === item) return true;
    var idx = S.backpack.indexOf(item);
    if (idx < 0) return false;
    /* 2026-12-27 — 보조 슬롯 장착 공식: 양손 무기 잠금·세트 전용 보조 외에는 장착 거부 */
    if (slot === 'offhand') {
      var chk = canEquipOffhandNow(item);
      if (!chk.ok) { toast(icoSvg('shield') + ' ' + chk.reason + ' — ' + (chk.weapon ? WEAPON_RULES[chk.weapon].nameKo : '') + '에 맞는 보조만 장착할 수 있다'); return false; }
    }
    var cur = S.equipped[slot];
    S.backpack.splice(idx, 1);
    if (cur) S.backpack.push(cur);
    S.equipped[slot] = item;
    if (slot === 'weapon') { var rel = releaseIncompatibleOffhand(); if (rel) toast(icoSvg('shield') + ' ' + rel.name + ' 해제 — ' + weaponRuleNow().nameKo + ' 보조 슬롯 잠금'); }
    afterEquipmentChange();
    return true;
  }
  function refreshHeirloomItem() {
    var fresh = heirloomItem();
    if (!fresh) return;
    if (S.equipped.weapon && S.equipped.weapon.kind === 'heirloom') S.equipped.weapon = fresh;
    for (var i = 0; i < S.backpack.length; i++) if (S.backpack[i].kind === 'heirloom') { S.backpack[i] = fresh; break; }
  }
  /** 장비 슬롯 변경 뒤 단일 갱신 경로 — 스탯 → 무기/3D 외형 → 가방 UI · HUD */
  function afterEquipmentChange() {
    recalcStats();
    if (S.hp > S.maxHp) S.hp = S.maxHp;
    attachWeapon();
    syncHeroEquipment();
    if (A1.bagOpen) renderBag();
    if (A1.charWinRefresh) { try { A1.charWinRefresh(); } catch (e) { /* noop */ } }
    A1.updateHud();
  }
  /** S.equipped → 3D(3D 리그 + 절차 폴백 더미) 외형 단일 동기화 */
  function syncHeroEquipment() {
    var eq = S.equipped, rig = player.heroRig;
    if (rig && rig.setEquipment) rig.setEquipment({
      weapon: !!eq.weapon, offhand: !!eq.offhand, cape: !!eq.cape, helm: !!eq.helm,
      armor: eq.armor ? (eq.armor.armorMode || 'cloth') : null,
      pants: !!eq.pants, boots: !!eq.boots
    });
    if (player.fig && player.fig.userData && player.fig.userData.cape) player.fig.userData.cape.visible = !!eq.cape;
  }
  A1.grantGear = function (item) { return grantGear(item); };
  A1.equipGear = function (item) { return equipGear(item); };
  A1.unequipGear = function (slot) { return unequipGear(slot); };
  A1.allOwnedGear = allOwnedGear;
  A1.equipmentSnapshot = function () {
    var o = {};
    for (var i = 0; i < EQUIP_SLOT_IDS.length; i++) { var k = EQUIP_SLOT_IDS[i], it = S.equipped[k]; o[k] = it ? { id: it.id, name: it.name, slot: it.slot, stats: it.stats || null } : null; }
    return o;
  };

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
    /* 2026-12-28 — 직업별 Mixamo 모션(궁수·마법사·도적 · 양손 대검 장착 시 대검) 배선. 의미 이름(Mx_*)은 그대로 두고
     *  act1_class_motion.js 가 현재 직업/무기에 맞는 팩을 불러와 번역·보폭 동기화한다(전사는 기존 경로 그대로). */
    if (window.Act1ClassMotion && typeof window.Act1ClassMotion.attach === 'function') {
      try {
        window.Act1ClassMotion.attach(rig, {
          getClassId: function () { return S.classId; },
          getWeaponSpd: function () { var r = weaponRuleNow(); return (r && r.spd) || ''; }
        });
      } catch (e) { A1._classMotionError = String((e && e.message) || e); }
    }
    syncHeroEquipment();   // 초기 장비(천옷 1벌만 · 나머지 빈 슬롯)를 3D 리그에 그대로 반영
    rig.group.visible = false;   // 준비 전에는 빈 그룹
    player.group.add(rig.group);
  }
  function onHeroReady(rig) {
    try {
      if (player.fig && player.fig !== rig.group) { player.fig.visible = false; player.dummy = player.fig; }   // 임시 회색 원기둥 더미는 영구 숨김
      if (player.dummy) player.dummy.visible = false;
      rig.group.userData.gender = S.gender;
      rig.group.userData.hair = (S.gender === 'f') ? true : null;
      rig.group.visible = true;
      player.fig = rig.group;
      if (player.weapon) player.weapon.visible = false;   // 절차 도형 검 숨김 — 장검은 DEF-hand.R 소켓
      syncHeroEquipment();        // 실제 장착 슬롯(천옷만 · 무기류 없음) 그대로 3D 외형 반영
      /* 2026-12-26 — 접지 그림자(contact blob)를 실제 3D 주인공 발밑에 부착.
       *  기존에는 절차 더미에만 붙어 있어 실제 리그로 바뀌면 그림자가 사라져 밀밭 잔디 위에서 붕 뜨어 보였다. */
      if (WORLD.makeBlobShadow && !rig.group.getObjectByName('a1Blob')) {
        var heroBlob = WORLD.makeBlobShadow(0.52);
        if (heroBlob) { heroBlob.name = 'a1Blob'; heroBlob.visible = (A1.mode === 'outdoor' || isNewZoneMode(A1.mode)); heroBlob.position.y = 0.02; rig.group.add(heroBlob); rig.group.userData.shadowBlob = heroBlob; }
      }
      rig.setScene((A1.mode === 'outdoor' || isNewZoneMode(A1.mode)) ? WORLD.scene : WORLD.INDOOR.scene);
      rig.setBase('Mx_Idle', 1);
      rig.update(0.016);
      A1.heroReadyAt = nowMs();
    } catch (e) { A1._heroError = String((e && e.message) || e); }
  }
  /* ── 2026-12-26: 평화 구역(오두막·촌장집·마을 안전지대) 판정 · 적 위협 감지 ── */
  function heroPeaceful() {
    if (A1.mode === 'east') return eastSafeNow(player.x, player.z);
    if (A1.mode === 'road') return roadSafeNow(player.x, player.z);
    if (A1.mode === 'dungeon' || A1.mode === 'inn' || A1.mode === 'well') return true;
    if (A1.mode !== 'outdoor') return true;
    /* 마을 안전지대(목책 안·문 통로) · 오두막 마당·서쪽 농장·남쪽 냇가(homestead) · 촌장집 앞은 평화 구역.
     * 사냥터 구역(east · north)이고 안전지대 밖일 때만 전투 태세. */
    if (WORLD.isInVillageSafeZone && WORLD.isInVillageSafeZone(player.x, player.z, 0)) return true;
    return S.zone !== 'east' && S.zone !== 'north';
  }
  function mobThreatNear() {
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.state === 'dead' || m.state === 'return' || m.state === 'idle') continue;
      if (dist(m.group.position.x, m.group.position.z, player.x, player.z) < 9) return true;
    }
    return false;
  }
  function updateHeroRig(dt, moving, gaitSpeed) {
    var rig = player.heroRig;
    if (!rig || !rig.ready) return;
    if (!S.dead) {
      if (moving && typeof rig.setGait === 'function') {
        /* 2026-12-27 발 미끄러짐 수정 — 이동 속도에 비례해 Mx_Walk/Mx_Run timeScale 동기화.
         *  저속·실내(2.04~2.45 m/s)는 Mx_Walk, 2.6 m/s 이상(야외 기본 3.40 m/s~상한 4.59)은 Mx_Run.
         *  회피/돌진처럼 gaitSpeed 입력이 없는 이동은 S.speed 로 폴백. */
        var spd = (gaitSpeed > 0) ? gaitSpeed : S.speed;
        player.gaitState = rig.setGait(spd, { mounted: !!player.mounted });
      } else if (typeof rig.setGait === 'function') {
        player.gaitState = rig.setGait(0, { mounted: !!player.mounted });
      } else {
        rig.setBase('Mx_Idle', 1);
      }
    }
    /* 2026-12-26 직립 대기(standing idle) — 평화 구역에서 멈춰 있으면 전투 웅크림 대신 자연스럽게 서 있는 자세.
     * 사냥터(안전지대 밖)·전투 입력(combatT)·적 위협이 있을 때만 전투 태세(Mx_Idle). */
    if (rig.setStandIdle) {
      var stand = !S.dead && !moving && heroPeaceful() && player.combatT <= 0 && player.swingT <= 0 && player.heavyWindupT <= 0 && !mobThreatNear();
      rig.setStandIdle(stand);
    }
    updateWeaponFX(dt);
    rig.update(dt);
  }
  function heroInfo() {
    var rig = player.heroRig;
    if (!rig) return { engine: 'fallback-procedural', ready: false, dummyVisible: !!(player.dummy && player.dummy.visible) };
    var st = rig.state ? rig.state() : { ready: !!rig.ready };
    st.engine = 'act1_hero_mixamo'; st.assetSource = 'viewer-apose?v=12'; st.layer = 'r147';
    st.dummyHidden = !!(player.fig === rig.group) && !(player.dummy && player.dummy.visible);
    st.dummyVisible = !!(player.dummy && player.dummy.visible);
    st.error = st.error || rig.error || null;
    st.peaceful = heroPeaceful();
    /* 2026-12-27 보폭 동기화 검증 스냅샷 — 의도 속도(m/s) · 실측 이동 속도(m/s) · 클립/ timeScale / 비율 */
    st.classMotion = (window.Act1ClassMotion && typeof window.Act1ClassMotion.state === 'function') ? window.Act1ClassMotion.state() : null;
    st.moveSpeed = {
      speed: Math.round((S.speed || 0) * 1000) / 1000,
      intended: Math.round((player.moveSpeedIntent || 0) * 100) / 100,
      actual: Math.round((player.moveSpeedActual || 0) * 100) / 100,
      indoor: isIndoorLikeMode(A1.mode), mounted: !!player.mounted,
      gait: player.gaitState || st.gait || null
    };
    return st;
  }

  /* ------------------------------------------------------ 플레이어 피격 — #74 단일 전투 공식(방어력 경감 원신식)
   *  피해 = 공격자 공격력 × (1 − 방어/(방어+100+공격자Lv×10)) , 상한 75% , 최소 1 */
  function hurtPlayer(dmg, fromX, fromZ, attackerLevel) {
    if (player.iframeT > 0 || S.dead) return;
    player.combatT = 1.5;
    var c = CFG.CLASSES[S.classId];
    var defNow = (S.def != null ? S.def : c.base.def);
    var real = 1;
    var CFh = combatFormula();
    if (CFh && CFh.applyDefense) {
      try { real = CFh.applyDefense(dmg, defNow, attackerLevel || 1).damage; } catch (e) { real = Math.max(1, Math.round(dmg - defNow * 0.8)); }
    } else {
      real = Math.max(1, Math.round(dmg - defNow * 0.8));
    }
    S.hp -= real;
    player.hitT = 0.18;
    dmgNumber(player.x, player.group.position.y + 1.7, player.z, '-' + real, 'player');
    sfx('hurt');
    if (S.equipped.offhand) sfx('guard');   // 방패(보조 슬롯)를 장착했을 때만 금속성 '쨍'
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
      /* #5 가벼운 사망 — 보유품 스냅샷 후 사망 기록(손실 0). 부활은 finishRespawn() 이 체크포인트에서 */
      var Wr = wired(); var cpName = null;
      if (Wr && Wr.respawn) {
        try {
          var dr = Wr.respawn.die({ hp: 0, maxHp: Math.ceil(S.maxHp), mp: 0, maxMp: Math.ceil(S.maxMp), x: player.x, z: player.z, yaw: player.yaw, gold: S.gold,
            equipment: A1.equipmentSnapshot(), relics: S.relic ? [S.relic.id] : [], heirlooms: S.heirloom ? ['heirloom' + S.heirloom.stage] : [] });
          if (dr && dr.ok && dr.checkpoint) cpName = dr.checkpoint.nameKo;
        } catch (e) { /* 폴백 부활 */ }
      }
      if (player.heroRig && player.heroRig.ready) player.heroRig.playOnce('Mx_Death_Back', 1.9, { clamp: true });
      toast(icoSvg('skull') + ' 쓰러졌다… ' + (cpName || '모닥불') + '에서 정신을 차린다 (손실 0)');
    }
    A1.updateHud();
  }

  /* ------------------------------------------------------ 몹 화이트 플래시 (80ms) — 맞은 몹만 · 재질 복제로 같은 종 개체 간 누출 0 · 부드러운 감쇠 */
  function flashMob(mob, sec, isCrit, colorHex) {
    if (!mob._flashMats) {
      mob._flashMats = [];
      mob.group.traverse(function (o) {
        if (!o.material || Array.isArray(o.material) || !o.material.emissive || !o.material.emissive.setHex) return;
        if (o.material.__a1FlashClone !== true) { try { o.material = o.material.clone(); o.material.__a1FlashClone = true; } catch (e) { return; } }
        mob._flashMats.push({ m: o.material, e: o.material.emissive.getHex(), i: o.material.emissiveIntensity == null ? 1 : o.material.emissiveIntensity });
      });
    }
    mob.flashT = Math.max(mob.flashT || 0, sec);
    mob.flashDur = Math.max(mob.flashDur || sec, sec);
    mob.flashPeak = isCrit ? 1.25 : 0.95;
    var fcol = (colorHex ? parseInt(String(colorHex).replace('#', ''), 16) : 0xfff1d6) || 0xfff1d6;
    for (var i = 0; i < mob._flashMats.length; i++) {
      var fm = mob._flashMats[i];
      fm.m.emissive.setHex(fcol);
      fm.m.emissiveIntensity = mob.flashPeak;
    }
  }
  function tickMobFlash(mob, dt) {
    if (!(mob.flashT > 0)) return;
    mob.flashT -= dt;
    var fk = Math.max(0, mob.flashT / (mob.flashDur || 0.08));
    if (mob._flashMats) { for (var i = 0; i < mob._flashMats.length; i++) mob._flashMats[i].m.emissiveIntensity = (mob.flashPeak || 0.9) * fk; }
    if (mob.flashT <= 0) { clearMobFlash(mob); mob.flashDur = 0; }
  }
  function clearMobFlash(mob) {
    if (!mob._flashMats) return;
    for (var i = 0; i < mob._flashMats.length; i++) {
      var fm = mob._flashMats[i];
      fm.m.emissive.setHex(fm.e);
      fm.m.emissiveIntensity = fm.i;
    }
    mob._flashMats = null;
  }
  /* ------------------------------------------------------ #64 hit wobble — 맞은 몹만 0.12s 미세 떨림·찌그러짐 + 타격 방향 반동 (카메라 고정) */
  function resetMobWobble(m) {
    var b0 = m._wobbleBase, body = m.body;
    if (body && b0) {
      body.position.x = b0.x; body.position.y = b0.y; body.position.z = b0.z;
      body.scale.x = b0.sx; body.scale.y = b0.sy; body.scale.z = b0.sz;
      body.rotation.y = b0.ry;
    }
    if (m.wobbleState) m.wobbleState.active = false;
    m._wobbleApplied = false; m._wobbleBase = null; m.wobble = null;
  }
  function tickMobWobble(m, dt) {
    var w = m.wobble, body = m.body;
    if (!body) return;
    if (!m._wobbleBase) m._wobbleBase = { x: body.position.x, y: body.position.y, z: body.position.z, sx: body.scale.x, sy: body.scale.y, sz: body.scale.z, ry: body.rotation.y };
    var b = m._wobbleBase;
    if (!w || w.t <= 0) { if (m._wobbleApplied) resetMobWobble(m); return; }
    w.t = Math.max(0, w.t - dt);
    var k = 1 - w.t / w.dur;                       /* 0 → 1 (0.12s) */
    var env = Math.pow(1 - k, 1.6);                /* 진폭 빠른 감쇠 */
    var ry = (m.group && m.group.rotation) ? m.group.rotation.y : 0;
    var lx = w.dx * Math.cos(ry) - w.dz * Math.sin(ry);
    var lz = w.dx * Math.sin(ry) + w.dz * Math.cos(ry);
    var recoil = (0.085 + 0.075 * w.power) * env;
    var tremor = Math.sin(k * Math.PI * 9) * 0.03 * w.power * env;
    body.position.x = b.x + lx * recoil + lz * tremor;
    body.position.z = b.z + lz * recoil - lx * tremor;
    var sq = 0.11 * w.power * env;
    body.scale.x = b.sx * (1 + sq * 0.42);
    body.scale.y = b.sy * (1 - sq * 0.62);
    body.scale.z = b.sz * (1 + sq * 0.42);
    body.rotation.y = b.ry + Math.sin(k * Math.PI * 6) * 0.05 * w.power * env;
    m._wobbleApplied = true;
    m.wobbleState = { t: Math.round(w.t * 1000) / 1000, dx: Math.round((body.position.x - b.x) * 1000) / 1000, dz: Math.round((body.position.z - b.z) * 1000) / 1000, sy: Math.round(body.scale.y * 1000) / 1000, active: true };
    if (w.t <= 0) { m.wobbleState.active = false; resetMobWobble(m); }
  }

  /* ------------------------------------------------------ 데미지 적용(몬스터) — 타격감 5대 공식
   *  opts.kind: 'light' | 'heavy' | 'skill' | 'ult' · opts.knock · opts.forceCrit */
  /** #88-g 피격 넉백 슬라이드 — 히트 시 준 접선 반동을 몇 프레임에 걸쳐 감속하며 밀어낸다(AI 좌표도 동기) */
  function applyMobKnockback(m, dt) {
    var kv = m.knockV;
    if (!kv || kv.t <= 0) { m.knockV = null; return false; }
    kv.t -= dt;
    var k = Math.max(0, kv.t / kv.dur);
    var step = kv.v * k * dt;
    if (step > 0) {
      var gp = m.group.position;
      var nx = gp.x + kv.dx * step, nz = gp.z + kv.dz * step;
      if (A1.mode === 'east') { nx = clamp(nx, 2.8, 132.5); nz = clamp(nz, -29.5, 27.5); }
      gp.x = nx; gp.z = nz;
      if (AI_CTL && m.aiId) { var e = AI_CTL.enemies.get(m.aiId); if (e) { e.x = nx; e.z = nz; } }
    }
    if (kv.t <= 0) m.knockV = null;
    return true;
  }
  var HIT_ACCENT = { steel: 'gold', gold: 'crimson', crimson: 'gold', fire: 'violet', frost: 'cyan', cyan: 'violet', lightning: 'cyan', poison: 'emerald', emerald: 'gold', violet: 'cyan', holy: 'gold' };

  function hitMob(mob, dmg, opts) {
    opts = opts || {};
    if (mob.state === 'dead') return;
    /* 2026-12-27 — 복귀 중 무적(리쉬·안전지대 해제 → 제자리 복귀 중에는 맞지 않고 도착 시 HP 100% 리셋) */
    if (mob.state === 'return') return;
    var kind = opts.kind || 'light';
    /* 2026-12-28 #74 — 단일 전투 공식: 치명타 8%/150%(1:2 황금비) · 방어력 경감 def/(def+100+공격자Lv×10) 상한 75%
     *   (기본공+무기공 = S.atk) × 스킬계수(호출자가 dmg 에 반영) × 주스탯 배율 × (1+합산[+]%) × 등급/속성/취약[x] × 치명타
     *   → 방어력 경감 → 최소 1 */
    var isCrit = opts.forceCrit ? true : (Math.random() < S.crit);
    var CF = combatFormula();
    var real;
    if (CF && CF.computeFinalDamage) {
      var res = CF.computeFinalDamage({
        baseAtk: dmg, skillCoef: 1, mainStatMult: S.mainStatMult || 1, bonusPctSum: 0,
        gradeMult: opts.gradeMult || 1, elementMult: opts.elementMult || 1, weaknessMult: opts.weaknessMult || 1,
        crit: isCrit, critDamagePct: (S.critDmg || HF.critMul) * 100,
        defense: (mob.cfg && mob.cfg.def) || 0, attackerLevel: S.level || 1
      });
      real = res.damage;
    } else {
      real = Math.max(1, Math.round(dmg * (isCrit ? (S.critDmg || HF.critMul) : 1) - mob.cfg.def * 0.5));
    }
    mob.hp -= real;
    mob.hitT = 0.16;
    mob.aggroT = 6;
    if (mob.state === 'idle') mob.state = 'chase';
    else if (mob.state === 'return') { mob.state = 'chase'; mob.engageT = 0.4; }
    /* #9 선공/비선공 & 개별 인식 — 플레이어가 먼저 때리면 반격(비선공도 예외) + 4m 이내 선공 1마리만 합류 */
    if (AI_CTL && mob.aiId) {
      try {
        var ae = AI_CTL.enemies.get(mob.aiId);
        if (ae && ae.state === 'return') { ae.state = 'idle'; ae.aggro = false; }
        var pr = AI_CTL.onPlayerAttack(mob.aiId, { x: player.x, z: player.z });
        if (pr && pr.ok) {
          if (pr.engaged) { mob.state = 'chase'; AI.chaseStarts++; if (mob.barBg) { mob.barBg.visible = true; mob.barFg.visible = true; } }
          (pr.helpers || []).forEach(function (hid) { var hm = mobByAiId(hid); if (hm && hm.state !== 'dead') { hm.state = 'chase'; if (hm.barBg) { hm.barBg.visible = true; hm.barFg.visible = true; } } });
        }
      } catch (e) { /* AI 없으면 기존 규칙 */ }
    } else if (isFieldZoneKey(mob.zone) && mob.aiId) {
      try { var ae2 = ensureFieldAI() && AI_CTL.enemies.get(mob.aiId); if (ae2) { var pr2 = AI_CTL.onPlayerAttack(mob.aiId, { x: player.x, z: player.z }); if (pr2 && pr2.engaged) mob.state = 'chase'; } } catch (e2) { /* noop */ }
    }
    var gx = mob.group.position.x, gy = mob.group.position.y + mob.cfg.height, gz = mob.group.position.z;
    var element = opts.element || attackElement(kind);
    /* ① 히트스톱(찰나 정지) — 약타 30ms · 강타/스킬 50ms · 치명타 60ms · 필살기 70ms */
    var hs = kind === 'ult' ? HF.hitstop.ult : (isCrit ? HF.hitstop.crit : ((kind === 'heavy' || kind === 'skill') ? HF.hitstop.heavy : HF.hitstop.light));
    hitstopT = Math.max(hitstopT, hs); HF.lastHitstopMs = Math.round(hs * 1000);
    HF.hitstopEvents++; HF.lastHitstop = { ms: HF.lastHitstopMs, kind: kind, crit: !!isCrit, at: nowMs() };
    /* ② 카메라 흔들림 0 — 대신 때린 방향으로 몹만 반동(hit wobble) */
    var kdx = gx - player.x, kdz = gz - player.z, kdl = Math.sqrt(kdx * kdx + kdz * kdz) || 1;
    var ndx = kdx / kdl, ndz = kdz / kdl;
    var power = kind === 'ult' ? 1.9 : (isCrit ? 1.4 : ((kind === 'heavy' || kind === 'skill') ? 1.2 : 0.85));
    mob.wobble = { t: 0.12, dur: 0.12, dx: ndx, dz: ndz, power: power, kind: kind, crit: !!isCrit };
    HF.wobbles++; HF.lastWobble = { id: mob.aiId || mob.type, enemyType: mob.enemyType || mob.type, durMs: 120, dirX: Math.round(ndx * 1000) / 1000, dirZ: Math.round(ndz * 1000) / 1000, power: Math.round(power * 100) / 100, kind: kind, crit: !!isCrit, at: nowMs() };
    /* ③ 피격 이펙트 — 속성 색 피격 섬광(90ms) + 두 색 파편 다층 + 속성 충격파 링 + 피격 코어 섬광 */
    var elPal = elementDef(element);
    var accEl = HIT_ACCENT[elPal.key] || 'gold';
    flashMob(mob, HF.flashMs / 1000, isCrit, isCrit ? '#ffe08a' : elPal.hot); HF.flashes++;
    HF.lastFlash = { ms: HF.flashMs, crit: !!isCrit, color: isCrit ? '#ffe08a' : elPal.hot, enemyType: mob.enemyType || mob.type, at: nowMs() };
    burstSparks(gx, gy, gz, kind, isCrit, element, ndx, ndz);
    if (kind !== 'light' || isCrit) burstSparks(gx, gy + 0.12, gz, kind === 'ult' ? 'ult' : 'skill', isCrit, accEl, ndx, ndz, { countMul: 0.55 });
    if (kind !== 'light' || isCrit) fxFlare(gx, gy, gz, isCrit ? '#ffe6a0' : elPal.hot, isCrit ? 1.7 : (kind === 'ult' ? 2.6 : 1.25), 0.2, 0.92);
    shockwaveAt(gx, gz, element, power, { radius: 0.4 + 0.1 * power });
    /* #88-g 피격 넉백 — 즉시 밀기 대신 두께 있는 반동 슬라이드(감속) · 보스는 30% */
    if (opts.knock) {
      var kScale = (mob.cfg && mob.cfg.boss) ? 0.3 : 1.0;
      var kdist = Math.min(2.6, opts.knock * 0.42) * kScale;
      mob.knockV = { dx: ndx, dz: ndz, v: kdist * 6.4, t: 0.22, dur: 0.22 };
      mob.knockX = Math.round(ndx * 1000) / 1000; mob.knockZ = Math.round(ndz * 1000) / 1000; mob.knockDist = Math.round(kdist * 100) / 100;
      HF.knockEvents = (HF.knockEvents || 0) + 1; HF.lastKnock = { id: mob.aiId || mob.type, dist: Math.round(kdist * 100) / 100, kind: kind, at: nowMs() };
    }
    /* ④ 데미지 숫자 팝업 — 일반(작은 흰색) · 치명타(큰 금색) · 필살기 강조 */
    dmgNumber(gx, gy, gz, real, kind === 'ult' ? 'ult' : (isCrit ? 'crit' : (kind === 'heavy' ? 'heavy' : 'normal')));
    /* ⑤ 3단 타격음 — whoosh(공격 측) → thud → clang(치명타) · 무기/속성별 변주 */
    layeredSfx(kind === 'ult' ? 'ult_impact' : (isCrit ? 'crit' : (kind === 'heavy' ? 'heavy_hit' : 'hit')), { family: weaponFamilyNow(), element: element });
    HF.hits++; if (isCrit) HF.crits++;
    HF.lastHit = { kind: kind, crit: !!isCrit, dmg: real, hitstopMs: HF.lastHitstopMs, flashMs: HF.flashMs, element: element, wobbleMs: 120, at: nowMs() };
    /* ⑥ 등불 불씨 게이지 — 적 타격 시 0 → 100% 충전 */
    if (kind !== 'ult' && S.unlocked.ult) {
      var gn = kind === 'heavy' ? HF.gauge.gain.heavy : (kind === 'skill' ? HF.gauge.gain.skill : HF.gauge.gain.light);
      if (isCrit) gn += HF.gauge.gain.critBonus;
      chargeUlt(gn);
    }
    if (mob.hp <= 0) killMob(mob);
    else if (mob.bar) updateMobBar(mob);
  }

  function updateMobBar(mob) {
    mob.barFg.scale.x = Math.max(0.02, mob.hp / mob.maxHp);
    mob.barFg.position.x = -(1 - mob.barFg.scale.x) * 0.35;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-28 — 동행 동료(act1_companions.js) 전용 타격 경로
   *   · 플레이어 타격(hitMob)과 분리: 필살기 게이지·히트스톱·플레이어 치명타 스탯을 건드리지 않는다.
   *   · 몹 피격 연출(흰 플래시·떨림·데미지 숫자·타격음)과 처치 보상(killMob)은 같은 경로를 공유한다.
   *   · companionMobs() : 활성 존의 살아 있는 몹 경량 목록 (동료 AI 탐색용 · 매 프레임 호출 가능)
   * ══════════════════════════════════════════════════════════════════════════ */
  function companionMobs() {
    var az = activeMobZone();
    if (az == null) return [];
    var out = [];
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.state === 'dead' || m.state === 'return' || mobZoneOf(m) !== az) continue;
      out.push({ aiId: m.aiId, enemyType: m.enemyType || m.type, type: m.type, zone: m.zone, x: m.group.position.x, z: m.group.position.z,
        state: m.state, hp: m.hp, maxHp: m.maxHp, boss: !!(m.isDungeonBoss || m.enemyType === 'scout_captain' || (m.cfg && m.cfg.boss)) });
    }
    return out;
  }
  function companionHitMob(mob, dmg, opts) {
    opts = opts || {};
    if (!mob || mob.state === 'dead' || mob.state === 'return') return null;
    var base = Math.max(1, Number(dmg) || 1);
    var isCrit = opts.crit != null ? !!opts.crit : (Math.random() < (opts.critRate != null ? Number(opts.critRate) : 0.08));
    var real;
    var CF = combatFormula();
    if (CF && CF.computeFinalDamage) {
      var res = CF.computeFinalDamage({
        baseAtk: base, skillCoef: 1, mainStatMult: 1, bonusPctSum: 0, gradeMult: 1, elementMult: 1, weaknessMult: 1,
        crit: isCrit, critDamagePct: opts.critDmgPct != null ? opts.critDmgPct : 150,
        defense: (mob.cfg && mob.cfg.def) || 0, attackerLevel: opts.attackerLevel || 1
      });
      real = res.damage;
    } else {
      real = Math.max(1, Math.round(base * (isCrit ? 1.5 : 1) - ((mob.cfg && mob.cfg.def) || 0) * 0.5));
    }
    mob.hp -= real; mob.hitT = 0.16; mob.aggroT = 6;
    if (mob.state === 'idle') mob.state = 'chase';
    else if (mob.state === 'return') { mob.state = 'chase'; mob.engageT = 0.4; }
    if (AI_CTL && mob.aiId) {
      try {
        var ae = AI_CTL.enemies.get(mob.aiId);
        if (ae && ae.state === 'return') { ae.state = 'idle'; ae.aggro = false; }
        var pr = AI_CTL.onPlayerAttack(mob.aiId, { x: opts.fromX != null ? opts.fromX : player.x, z: opts.fromZ != null ? opts.fromZ : player.z }, { social: !!opts.social });
        if (pr && pr.ok && pr.engaged) { mob.state = 'chase'; if (mob.barBg) { mob.barBg.visible = true; mob.barFg.visible = true; } }
      } catch (e) { /* AI 없으면 기존 규칙 */ }
    }
    var gx = mob.group.position.x, gy = mob.group.position.y + mob.cfg.height, gz = mob.group.position.z;
    var kx = opts.fromX != null ? opts.fromX : player.x, kz = opts.fromZ != null ? opts.fromZ : player.z;
    var kdx = gx - kx, kdz = gz - kz, kdl = Math.sqrt(kdx * kdx + kdz * kdz) || 1;
    var ndx = kdx / kdl, ndz = kdz / kdl;
    mob.wobble = { t: 0.12, dur: 0.12, dx: ndx, dz: ndz, power: isCrit ? 1.1 : 0.7, kind: 'light', crit: !!isCrit };
    HF.wobbles++;
    flashMob(mob, 0.07, isCrit);
    try { burstSparks(gx, gy, gz, 'light', isCrit, opts.element || 'steel', ndx, ndz); } catch (eS) {}
    dmgNumber(gx, gy, gz, real, isCrit ? 'crit' : 'normal');
    try { layeredSfx(isCrit ? 'crit' : 'hit', { family: opts.family || 'one_hand_sword', element: opts.element || 'steel' }); } catch (eSfx) {}
    var killed = false;
    if (mob.hp <= 0) { killed = true; killMob(mob); }
    else updateMobBar(mob);
    return { aiId: mob.aiId || null, dmg: real, crit: !!isCrit, hp: Math.max(0, Math.round(mob.hp)), killed: killed };
  }
  /** 몹 공격이 동료에게도 스칠 때 — 동료 모듈의 HP 관리 훅 (플레이어 피격 판정과 별개) */
  function notifyCompanionMobStrike(mob, x, z, atk) {
    try {
      var cc = (typeof window !== 'undefined') ? window.Act1Companions : null;
      if (cc && typeof cc.onMobStrike === 'function') cc.onMobStrike(mob, x, z, atk);
    } catch (e) { /* 동료 모듈 없으면 무시 */ }
  }

  /** 2026-12-27 — 필드 리스폰 타이머: 비선공(들쥐·잿빛 슬라임) 12~15초 · 선공(어린 늑대·고블린) 20~25초 */
  function respawnDelayFor(mob) {
    var et = (mob && (mob.enemyType || mob.aiType)) || '';
    var passive = !!PASSIVE_FIELD_TYPES[et];
    var sd = CFG.SPAWN_DELAY || { passiveMin: 12, passiveMax: 15, aggressiveMin: 20, aggressiveMax: 25 };
    return passive ? rnd(sd.passiveMin, sd.passiveMax) : rnd(sd.aggressiveMin, sd.aggressiveMax);
  }
  /* ══════════════════════════════════════════════════════════════════════════
   * #56 1막 최종 보스 「잿빛 깃발 · 정찰대장」 전용 보상 테이블 (Lv.10 밸런스)
   *  · 고정 금화 240 G + 경험치 420 (《등불의 가호》 경험치 +15% 반영)
   *  · 직업 맞춤 장비 1점 빛기둥 드랍 — 희귀 확정 · 영웅(epic) 22% 저확률
   *  · 본인 직업 희귀 스킬책 35% · 공통 보조 오라 책 25% (확률 — skillBooks 에 기록)
   *  · 유품 연마 재료 녹슨 철조각 ×2 · 거친 가죽 ×2
   *  · 확정 스토리 단서 《아덴성 인장이 찍힌 명령서》 + 수습 순례 기사 서임 힌트 팝업
   *  · 1회성(재소환 시에도 중복 지급 금지) */
  var CAPTAIN_GEAR = {
    warrior: { rare: 'r_mace', epic: 'e_captain_blade' },
    mage:    { rare: 'r_wand', epic: 'e_seer_grimoire' },
    rogue:   { rare: 'r_gauntlets', epic: 'e_nightfang' },
    ranger:  { rare: 'r_crossbow', epic: 'e_stormbow' }
  };
  var CAPTAIN_BOOK = {
    warrior: '전사의 희귀 스킬책 — 「회전 베기 · 돌진 강타」',
    mage:    '마법사의 희귀 스킬책 — 「화염 폭발 · 서리 파동」',
    rogue:   '도적의 희귀 스킬책 — 「그림자 연격 · 독 단검 투척」',
    ranger:  '궁수의 희귀 스킬책 — 「관통 사격 · 연속 사격」'
  };
  var CAPTAIN_AURA_BOOKS = [
    '공통 보조 오라 책 — 「수호의 등불」', '공통 보조 오라 책 — 「맹세의 불꽃」', '공통 보조 오라 책 — 「바람의 축복」',
    '공통 보조 오라 책 — 「여명의 가호」', '공통 보조 오라 책 — 「굳건한 의지」'
  ];
  var ORDER_CLUE = {
    id: 'ardens_sealed_order', name: '아덴성 인장이 찍힌 명령서', tier: '찢긴 왕실 봉랍 — 잿빛 깃발의 밀명',
    desc: '“왕의 이름으로 — 잿빛 깃발대를 동쪽 망루에 배치하고, 고향 마을로 향하는 길을 지켜라. 지나가는 자의 이름을 모두 기록하라.”\n찢긴 봉랍에는 아덴성의 왕실 인장이 찍혀 있지만, 문장 한쪽이 누군가에게 뜯겨 나갔다. 수습 순례 기사 — 정찰대장을 꺾은 자에게 주어지는 첫 서임의 증거이자, 아덴성으로 향하는 단서.'
  };
  function openOrderPopup() {
    var pop = el('a1OrderPop'); if (!pop) return false;
    if (el('orderTitle')) el('orderTitle').textContent = ORDER_CLUE.name;
    if (el('orderTier')) el('orderTier').textContent = ORDER_CLUE.tier;
    if (el('orderDesc')) el('orderDesc').textContent = ORDER_CLUE.desc;
    pop.classList.remove('a1-hidden');
    ORDER_POP.open = true; ORDER_POP.opens++; A1.orderOpen = true;
    sfx('chest');
    A1.updateHud();
    return true;
  }
  function closeOrderPopup() {
    if (!ORDER_POP.open) return false;
    var pop = el('a1OrderPop'); if (pop) pop.classList.add('a1-hidden');
    ORDER_POP.open = false; A1.orderOpen = false;
    lastInteractKey = '@';
    sfx('ui');
    A1.updateHud();
    return true;
  }
  A1.showOrderPopup = openOrderPopup;
  A1.closeOrderPopup = closeOrderPopup;
  A1.orderState = function () {
    var pop = el('a1OrderPop');
    return { open: ORDER_POP.open, opens: ORDER_POP.opens, visible: !!(pop && !pop.classList.contains('a1-hidden')),
      title: el('orderTitle') ? el('orderTitle').textContent : '', clue: S.storyClue, claimed: !!(S.bossReward && S.bossReward.claimed) };
  };
  function grantScoutCaptainRewards(mob) {
    var bx = mob && mob.group ? mob.group.position.x : 109.8, bz = mob && mob.group ? mob.group.position.z : 1.4;
    EXT.east.bossDefeated = true; EXT.east.bossSpawned = false; EXT.east.bossMobId = null;
    EAST_BOSS.defeated = true; EAST_BOSS.spawned = false; EAST_BOSS.mobId = null;
    setDecorativeBossVisible(false);
    if (EXT.east.ctl && EXT.east.ctl.notifyBossDefeated) { try { EXT.east.ctl.notifyBossDefeated({ source: 'combat' }); } catch (e) {} }
    var first = !(S.bossReward && S.bossReward.claimed);
    if (first) {
      var cls = S.classId || 'warrior';
      var tbl = CAPTAIN_GEAR[cls] || CAPTAIN_GEAR.warrior;
      var epicRoll = Math.random() < 0.22;
      var gearId = epicRoll ? tbl.epic : tbl.rare;
      var item = CATALOG_BY_ID[gearId] ? cloneCatalog(gearId) : null;
      var gName = item ? item.name : gearId, gRarity = item ? rarityKey(item.rarity) : 'rare';
      var gold = 240; S.gold += gold;
      gainExp(420);
      S.mats.rustIron = (S.mats.rustIron || 0) + 2; S.mats.roughLeather = (S.mats.roughLeather || 0) + 2;
      /* 직업 맞춤 장비 1점 — 빛기둥 드랍 (희귀 확정 · 영웅 22%) */
      spawnDrop(bx + 0.9, bz, 'gear', gearId, gRarity);
      var book = null, aura = null;
      if (Math.random() < 0.35) { book = CAPTAIN_BOOK[cls] || CAPTAIN_BOOK.warrior; S.skillBooks.push({ id: 'class_rare_' + cls, name: book, kind: 'class', at: nowMs() }); }
      if (Math.random() < 0.25) { aura = CAPTAIN_AURA_BOOKS[Math.floor(Math.random() * CAPTAIN_AURA_BOOKS.length)]; S.skillBooks.push({ id: 'aura_common', name: aura, kind: 'aura', at: nowMs() }); }
      S.storyClue = { id: ORDER_CLUE.id, name: ORDER_CLUE.name, at: nowMs() };
      S.bossReward = { claimed: true, at: nowMs(), gold: gold, exp: 420, gear: { id: gearId, name: gName, rarity: gRarity, epic: epicRoll }, book: book, aura: aura, mats: { rustIron: 2, roughLeather: 2 }, clue: ORDER_CLUE.name, source: 'scout_captain' };
      sfx('level'); layeredSfx('ult_ignite');
      toast(icoSvg('lantern') + ' 「잿빛 깃발 · 정찰대장」 토벌 — ' + icoSvg('coin') + ' +' + gold + ' G · 경험치 +420 · ' + gName + ' (빛기둥)');
      toast(icoSvg('scroll') + ' 단서 획득 — 《아덴성 인장이 찍힌 명령서》 · 수습 순례 기사의 첫 서임');
      if (S.quest[8] && !S.quest[8].done) questProgress(8, 1);
      openOrderPopup();
      autosave('quest');
      A1.updateHud();
    } else if (S.quest[8] && !S.quest[8].done) {
      questProgress(8, 1);
    }
    return S.bossReward;
  }
  A1.bossRewardState = function () {
    return { reward: S.bossReward ? JSON.parse(JSON.stringify(S.bossReward)) : null, clue: S.storyClue, skillBooks: S.skillBooks.slice(),
      eastBoss: { introActive: !!EXT.east.bossIntroActive, introDone: !!EXT.east.bossIntroDone, spawned: !!EXT.east.bossSpawned, mobId: EXT.east.bossMobId || null, defeated: !!EXT.east.bossDefeated } };
  };

  function killMob(mob) {
    mob.state = 'dead';
    mob.deadT = 1.1;
    clearMobTelegraph(mob);
    if (AI_CTL && mob.aiId) { try { AI_CTL.removeEnemy(mob.aiId); } catch (e) { /* noop */ } }
    mob.deadBaseY = mob.groundY != null ? mob.groundY : WORLD.groundY(mob.group.position.x, mob.group.position.z);
    S.kills++;
    /* #55·#56 정찰대장 — 전용 보상 테이블 (리스폰 없음 · 일반 드랍 대체) */
    if (mob.enemyType === 'scout_captain') {
      grantScoutCaptainRewards(mob);
      if (mob.deathRing) {}
      return;
    }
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
    /* #57 (2026-12-28) — 구간별·등급별 장비 드랍 배분표(DROP_BALANCE): 필드 일반~고급 · 던전 희귀~영웅 */
    try { rollGearDropForMob(mob); } catch (eGear) {}
    /* #60 요리 재료 드랍 — 생고기 · 들버섯 · 야생 허브 */
    var dkKill = dogKit(); if (dkKill && dkKill.onMobKilled) { try { dkKill.onMobKilled(mob); } catch (e0) {} }
    /* #55 4·6단계 — 동쪽 초보 사냥터 들짐승 5마리 · 고블린 야영지 소탕 */
    if (mob.zone === 'east') {
      var et = mob.enemyType || '';
      if (S.q4Accepted && S.quest[3] && !S.quest[3].done && (et === 'field_mouse' || et === 'ash_slime' || et === 'young_wolf')) questProgress(3, 1);
      if (S.q6Accepted && S.quest[5] && !S.quest[5].done && et === 'goblin') questProgress(5, 1);
    }
    gainExp(mob.cfg.exp);
    if (isDungeonZone(mob.zone)) {
      /* 2026-12-27 던전 — 진행 중 일반 몹 자동 리스폰 없음 · 대장 격파 시 귀환 포탈 개방 */
      if (mob.isDungeonBoss) onDungeonBossDefeated(mob.zone);
    } else {
      respawnQueue.push({ type: mob.type, enemyType: mob.enemyType || null, x: mob.homeX, z: mob.homeZ, t: respawnDelayFor(mob), deferred: 0, zone: mobZoneOf(mob) });
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * #57 (2026-12-28) — 전체 아이템 구간별·등급별 드랍 배분 밸런스표 (단일 진실 원천)
   *  · 필드(동쪽 초보 사냥터) = 일반~고급 · 던전 3종(정예·대장) = 희귀~영웅
   *  · 정찰대장 = 희귀 확정 + 영웅 22% (grantScoutCaptainRewards 고정 보상)
   *  · 숨은 비밀상자 = 상자 등급 = 장비 등급 (일반~전설 · act1_dog_kitchen 가 이 표를 조회)
   *  · 2막 아덴성(희귀·영웅·세트·전설↓) · 최종막(전설·유니크·신화) — 1막 밖 예약 구간
   *  · 문서: notes/act1-drop-balance.md · QA: A1.dropBalance() / A1.qaSimulateGearDrops()
   * ══════════════════════════════════════════════════════════════════════════ */
  var GEAR_POOLS = {
    common:    ['c_squire_sword', 'c_rusty_dagger', 'c_iron_shield', 'c_linen_tunic', 'c_cloth_boots'],
    uncommon:  ['u_iron_helm', 'u_leather_armor', 'u_wool_cloak', 'u_battleaxe', 'u_spear', 'u_bow', 'u_staff', 'u_wood_shield'],
    rare:      ['r_plate_cuirass', 'r_gauntlets', 'r_crossbow', 'r_mace', 'r_wand', 'r_bolt_case'],
    epic:      ['e_warhammer', 'e_grimoire'],
    set:       ['s_greaves', 's_chainmail', 's_knight_greathelm', 's_kite_shield'],
    legendary: ['l_lantern_amulet'],
    unique:    ['u_greatsword', 'u_halberd'],
    mythic:    ['m_ember_ring']
  };
  var DROP_BALANCE = {
    field: {
      label: '초보 사냥터 (동쪽 들판)', grades: ['common', 'uncommon'],
      sources: {
        field_mouse: { chance: 0.02, weights: { common: 80, uncommon: 20 } },
        ash_slime:   { chance: 0.03, weights: { common: 75, uncommon: 25 } },
        young_wolf:  { chance: 0.03, weights: { common: 70, uncommon: 30 } },
        goblin:      { chance: 0.08, weights: { common: 45, uncommon: 55 } }
      }
    },
    dungeon: {
      label: '던전 3종 (늑대 굴 · 광맥 굴 · 지하 묘지)', grades: ['rare', 'epic'],
      sources: {
        d1_wolf:     { chance: 0.10, weights: { rare: 100, epic: 0 } },
        d2_miner:    { chance: 0.12, weights: { rare: 90, epic: 10 } },
        d3_skeleton: { chance: 0.14, weights: { rare: 80, epic: 20 } },
        d1_boss:     { chance: 1.00, weights: { rare: 80, epic: 20 } },
        d2_boss:     { chance: 1.00, weights: { rare: 65, epic: 35 } },
        d3_boss:     { chance: 1.00, weights: { rare: 50, epic: 50 } }
      }
    },
    captain: { label: '잿빛 깃발 · 정찰대장 (Lv.10)', grades: ['rare', 'epic'], rareGuaranteed: true, epicChance: 0.22 },
    secretChest: {
      label: '숨은 비밀상자 (상자 등급 = 장비 등급)', grades: ['common', 'uncommon', 'rare', 'epic', 'set', 'legendary'],
      byGrade: { 1: 'common', 2: 'uncommon', 3: 'rare', 4: 'epic', 5: 'set', 6: 'legendary' }
    },
    act2:   { label: '2막 아덴성 (예약)', grades: ['rare', 'epic', 'set', 'legendary'], planned: true, weights: { rare: 55, epic: 28, set: 12, legendary: 5 } },
    finale: { label: '최종막 (예약)', grades: ['legendary', 'unique', 'mythic'], planned: true, weights: { legendary: 60, unique: 30, mythic: 10 } }
  };
  function pickGearRarity(weights, rng) {
    var keys = Object.keys(weights || {}), total = 0;
    keys.forEach(function (k) { total += weights[k]; });
    if (total <= 0) return keys[0] || null;
    var r = (rng || Math.random)() * total;
    for (var i = 0; i < keys.length; i++) { r -= weights[keys[i]]; if (r < 0) return keys[i]; }
    return keys[keys.length - 1];
  }
  function pickGearForRarity(rk, rng) {
    var pool = GEAR_POOLS[rk]; if (!pool || !pool.length) return null;
    var r = (rng || Math.random)();
    return pool[Math.floor(r * pool.length) % pool.length];
  }
  function gearDropSpecFor(enemyType) {
    if (!enemyType) return null;
    return DROP_BALANCE.field.sources[enemyType] || DROP_BALANCE.dungeon.sources[enemyType] || null;
  }
  function rollGearDropForMob(mob, rng) {
    var spec = gearDropSpecFor(mob && mob.enemyType); if (!spec) return null;
    rng = rng || Math.random;
    if (rng() >= spec.chance) return null;
    var rk = pickGearRarity(spec.weights, rng);
    var gid = pickGearForRarity(rk, rng); if (!gid) return null;
    var px = mob.group.position.x + rnd(-0.5, 0.5), pz = mob.group.position.z + rnd(-0.5, 0.5);
    spawnDrop(px, pz, 'gear', gid, rk);
    return { id: gid, rarity: rk };
  }

  /* ------------------------------------------------------ 드랍 (등급별 반투명 빛기둥 + 자석 획득)
   *  2026-12-27 확정 — 일반/고급=빛기둥 없음 · 희귀(영웅·세트 포함)=가는 빛줄기 · 전설 이상(유니크·신화·유품)=부드러운 앤틱골드 빛기둥
   *  · 획득 즉시 아이템 메시·빛기둥·바닥 링·잔여물을 100% 제거 */
  var DROP_PILLAR_STYLE = {
    rare:      { kind: 'rare-thin',    w: 0.055, h: 2.2, color: '#3B82F6', opacity: 0.42 },
    epic:      { kind: 'rare-thin',    w: 0.065, h: 2.4, color: '#A855F7', opacity: 0.44 },
    set:       { kind: 'rare-thin',    w: 0.065, h: 2.4, color: '#10D97E', opacity: 0.44 },
    legendary: { kind: 'antique-gold', w: 0.13,  h: 3.0, color: '#F5C542', opacity: 0.34 },
    unique:    { kind: 'antique-gold', w: 0.15,  h: 3.2, color: '#FF6D1A', opacity: 0.38 },
    mythic:    { kind: 'antique-gold', w: 0.17,  h: 3.4, color: '#E53935', opacity: 0.40 },
    heirloom:  { kind: 'antique-gold', w: 0.16,  h: 3.2, color: '#F2C96B', opacity: 0.40 }
  };
  function dropRarityFor(kind, val, override) {
    if (override && override !== 'auto') return String(override).toLowerCase();
    if (kind === 'pot') return 'rare';
    if (kind === 'mat') return 'uncommon';
    if (kind === 'gear') return 'rare';
    if (kind === 'heirloom') return 'legendary';
    return 'common';
  }
  function dropPillarStyleFor(rk) { return (DROPS_SEEN_RARITY[rk] || DROP_PILLAR_STYLE[rk] || null); }
  var DROPS_SEEN_RARITY = {};
  function buildDropPillar(x, z, style, seed) {
    var gy = WORLD.groundY(x, z);
    var mat = new T.MeshBasicMaterial({ color: style.color, transparent: true, opacity: style.opacity, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    var mesh = new T.Mesh(new T.CylinderGeometry(style.w, style.w * 0.72, style.h, 10, 1, true), mat);
    mesh.position.set(x, gy + style.h / 2 + 0.04, z);
    mesh.name = 'dropPillar'; mesh.renderOrder = 3;
    mesh.userData.pillarKind = style.kind; mesh.userData.pillarColor = style.color; mesh.userData.pillarRarity = seed || null;
    WORLD.scene.add(mesh);
    return mesh;
  }
  function spawnDrop(x, z, kind, val, rarityOverride) {
    var mesh;
    if (kind === 'gold') {
      mesh = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 0.045, 10), new T.MeshBasicMaterial({ color: '#ffd76a' }));
      mesh.rotation.x = Math.PI / 2;
    } else if (kind === 'pot') {
      mesh = new T.Mesh(new T.CylinderGeometry(0.09, 0.12, 0.26, 8), new T.MeshLambertMaterial({ color: val === 'hp' ? '#c6483c' : '#4e7fbf', emissive: new T.Color(val === 'hp' ? '#c6483c' : '#4e7fbf'), emissiveIntensity: 0.5 }));
    } else if (kind === 'gear') {
      var gi0 = CATALOG_BY_ID[val] || {};
      var gcol = (RARITY[rarityKey(gi0.rarity)] || { color: '#c9a44c' }).color || '#c9a44c';
      mesh = new T.Mesh(new T.BoxGeometry(0.26, 0.26, 0.12), new T.MeshLambertMaterial({ color: gcol, emissive: new T.Color(gcol), emissiveIntensity: 0.55 }));
    } else {
      var m = CFG.MATERIALS[val] || { color: '#c9a44c' };
      mesh = new T.Mesh(new T.BoxGeometry(0.18, 0.18, 0.1), new T.MeshLambertMaterial({ color: m.color, emissive: new T.Color(m.color), emissiveIntensity: 0.35 }));
    }
    var rk = dropRarityFor(kind, val, rarityOverride);
    mesh.name = 'dropItem'; mesh.userData.dropRarity = rk;
    mesh.position.set(x, WORLD.groundY(x, z) + 0.4, z);
    WORLD.scene.add(mesh);
    var style = (rk === 'common' || rk === 'uncommon') ? null : DROP_PILLAR_STYLE[rk];
    var pillar = style ? buildDropPillar(x, z, style, rk) : null;
    var d = { mesh: mesh, pillar: pillar, kind: kind, val: val, rarity: rk, pillarKind: style ? style.kind : null, pillarStyle: style, x: x, z: z, t: 0, mag: false, zone: activeMobZone() || 'village' };
    drops.push(d);
    return d;
  }
  function removeDropObjects(d) {
    if (!d) return;
    [d.mesh, d.pillar].forEach(function (o) {
      if (!o) return;
      try { if (o.parent) o.parent.remove(o); } catch (e) {}
      try { if (o.geometry) o.geometry.dispose(); } catch (e2) {}
      try { if (o.material) o.material.dispose(); } catch (e3) {}
    });
    d.mesh = null; d.pillar = null; d.removed = true;
  }
  function collectDrop(d) {
    var dy = (d.mesh ? d.mesh.position.y : 0.4) + 0.55;
    if (d.kind === 'gold') {
      S.gold += d.val;
      dmgNumber(d.x, dy, d.z, '+' + d.val + 'G', 'gold');
    } else if (d.kind === 'pot') {
      S.potions[d.val] = (S.potions[d.val] || 0) + 1;
      dmgNumber(d.x, dy, d.z, '+ ' + (d.val === 'hp' ? '생명력 물약' : '마나 물약'), 'heal');
    } else if (d.kind === 'gear') {
      var git = cloneCatalog(d.val);
      if (git) {
        var gr = grantGear(git);
        dmgNumber(d.x, dy, d.z, '+ ' + git.name, 'gold');
        toast(icoSvg('bag') + ' ' + git.name + ' — ' + (gr.equipped ? '자동 장착' : '가방에 보관'));
        S.lastGearDrop = { id: git.id, name: git.name, rarity: rarityKey(git.rarity), at: nowMs() };
      }
    } else {
      S.mats[d.val] = (S.mats[d.val] || 0) + 1;
      dmgNumber(d.x, dy, d.z, '+ ' + ((CFG.MATERIALS[d.val] || {}).name || d.val), 'gold');
    }
    sfx('gold');
    removeDropObjects(d);   /* 획득 즉시 메시·빛기둥 100% 제거 */
    A1.lastDropCollect = { kind: d.kind, val: d.val, rarity: d.rarity, pillarKind: d.pillarKind, removed: 100, at: nowMs() };
    A1.updateHud();
  }
  A1.dropSummary = function () {
    return {
      count: drops.length, zone: activeMobZone() || 'village', lastCollect: A1.lastDropCollect || null,
      items: drops.map(function (d) { return { kind: d.kind, val: d.val, rarity: d.rarity, pillarKind: d.pillarKind, pillarVisible: !!(d.pillar && d.pillar.visible), color: d.pillarStyle ? d.pillarStyle.color : null, x: Math.round(d.x * 100) / 100, z: Math.round(d.z * 100) / 100, zone: d.zone }; })
    };
  };
  A1.dropState = function () {
    var dz = activeMobZone() || 'village';
    var orphans = { dropPillar: 0, dropItem: 0 };
    try { WORLD.scene.traverse(function (o) { if (o && o.name === 'dropPillar') orphans.dropPillar++; if (o && o.name === 'dropItem') orphans.dropItem++; }); } catch (e) {}
    var base = A1.dropSummary();
    base.orphans = orphans;
    base.styles = JSON.parse(JSON.stringify(DROP_PILLAR_STYLE));
    return base;
  };
  A1.qaSpawnDrop = function (kind, val, rarity, dx, dz) {
    var x = player.x + (dx == null ? 1.6 : dx), z = player.z + (dz == null ? 0.4 : dz);
    var d = spawnDrop(x, z, kind, val, rarity);
    return { kind: d.kind, val: d.val, rarity: d.rarity, pillarKind: d.pillarKind, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 };
  };
  A1.qaClearDrops = function () { for (var i = drops.length - 1; i >= 0; i--) { removeDropObjects(drops[i]); drops.splice(i, 1); } return drops.length; };
  /* #57 QA — 드랍 배분 밸런스표 스냅샷 · 확률 시뮬레이션(스폰 없음) */
  A1.dropBalance = function () {
    return JSON.parse(JSON.stringify({ table: DROP_BALANCE, pools: GEAR_POOLS,
      poolsValid: Object.keys(GEAR_POOLS).every(function (k) { return GEAR_POOLS[k].every(function (id) { var c = CATALOG_BY_ID[id]; return !!c && rarityKey(c.rarity) === k; }); }) }));
  };
  A1.pickGearForRarity = function (rk, rng) { return pickGearForRarity(rk, rng); };
  A1.qaSimulateGearDrops = function (enemyType, n) {
    var spec = gearDropSpecFor(enemyType), out = { enemyType: enemyType, n: n | 0 || 1000, drops: 0, rarities: {}, ids: {} };
    if (!spec) return out;
    for (var i = 0; i < out.n; i++) {
      if (Math.random() >= spec.chance) continue;
      var rk = pickGearRarity(spec.weights, Math.random), gid = pickGearForRarity(rk, Math.random);
      out.drops++; out.rarities[rk] = (out.rarities[rk] || 0) + 1; out.ids[gid] = (out.ids[gid] || 0) + 1;
    }
    return out;
  };

  /* ------------------------------------------------------ 몬스터 생성
   * 2026-12-26 — 옛 회색 임시 몹(네모 늑대·슬라임) 폐기:
   *  · 사냥터 몹은 보유 중인 SF3D .glb(assets/models/field/mob-*)로 교체 — 발밑 bbox minY=0 정확 접지
   *  · .glb 없는 잿빛 슬라임은 절차 메쉬(반투명 몸체·발광 핵)로 폴백하되 지면 접지 그대로
   *  · r147 GLTFLoader(vendor/viewer-apose/GLTFLoader.r147.js) 비동기 로드 — 로드 전에도 절차 메쉬가 잡고 있다 */
  var MOB_GLB = {
    field_mouse: { url: './assets/models/field/mob-field-rat-sf3d.glb', h: 0.62 },
    ash_slime: { url: './assets/models/batch16/b16-mob-ash-slime-sf3d.glb', h: 1.0 },   /* 2026-12-27 — 마지막 절차 몹 잿빛 슬라임 .glb 교체 (동쪽 사냥터 몹 100% .glb) */
    young_wolf: { url: './assets/models/field/mob-young-wolf-sf3d.glb', h: 1.32 },
    goblin: { url: './assets/models/field/mob-goblin-sf3d.glb', h: 1.78 },
    scout_captain: { url: './assets/models/field/boss-scout-captain-sf3d.glb', h: 2.92 },
    dungeon_elite: { url: './assets/models/batch14/b14-mob-orc-warrior-sf3d.glb', h: 1.9 },
    dungeon_boss: { url: './assets/models/batch14/b14-mob-stone-golem-sf3d.glb', h: 2.6 },
    /* 2026-12-27 — 던전 3종 전투 몹·대장 : 던전 다크엔진 연출 GLB 와 동일 파일 */
    d1_wolf: { url: './assets/models/field/mob-young-wolf-sf3d.glb', h: 1.25 },
    d2_miner: { url: './assets/models/dungeons/mob-d2-cursed-miner-sf3d.glb', h: 1.86 },
    d3_skeleton: { url: './assets/models/dungeons/mob-d3-crypt-skeleton-sf3d.glb', h: 1.95 },
    d1_boss: { url: './assets/models/dungeons/boss-d1-ashen-fang-sf3d.glb', h: 2.5 },
    d2_boss: { url: './assets/models/dungeons/boss-d2-pickaxe-giant-sf3d.glb', h: 3.6 },
    d3_boss: { url: './assets/models/dungeons/boss-d3-crypt-warden-sf3d.glb', h: 3.05 },
    /* 2026-12-28 — 1→2막 연결 가도 2필드 전용 실사 몹: 들멧돼지 · 산적 잔당 · 아덴 석궁병 */
    road_boar: { url: './assets/models/batch14/b14-mob-giant-boar-sf3d.glb', h: 1.45 },
    road_bandit: { url: './assets/models/batch15/b15-mob-bandit-rogue-sf3d.glb', h: 1.85 },
    arden_crossbow_guard: { url: './assets/models/batch24/b24-arden-crossbow-guard-sf3d.glb', h: 1.9 }
  };
  var MOB_GLB_CACHE = {};   // url → 'loading' | { scene } | 'err'
  var MOB_GLB_WAIT = {};    // url → [{ root, proc }] — 'loading' 중에 스폰된 같은 타입 몹들(로드 완료 시 일괄 교체)
  function applyMobGlb(root, proc, srcScene, def) {
    root.add(normalizeMobGlb(srcScene, def)); proc.visible = false;
  }
  function normalizeMobGlb(srcScene, def) {
    var obj = srcScene.clone(true);
    obj.rotation.y = Math.PI;   /* SF3D 원본 정면(−Z) → 게임 +Z 정면 (act1_east_field_darkengine normalizeFieldGlb 와 동일) */
    obj.updateMatrixWorld(true);
    var bb = new T.Box3().setFromObject(obj), size = new T.Vector3(); bb.getSize(size);
    var s = size.y > 1e-6 ? def.h / size.y : 1;
    obj.scale.multiplyScalar(s); obj.updateMatrixWorld(true);
    bb.setFromObject(obj); var c = new T.Vector3(); bb.getCenter(c);
    obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;   /* 발밑 안착: bbox min.y = 0 */
    obj.updateMatrixWorld(true);
    obj.traverse(function (n) { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; if (n.material && n.material.roughness != null) n.material.roughness = Math.min(1, n.material.roughness + 0.05); } });
    obj.name = 'mobGlb';
    return obj;
  }
  function attachMobGlb(root, proc, enemyType) {
    var def = MOB_GLB[enemyType]; if (!def) return false;
    if (!T.GLTFLoader) return false;
    var st = MOB_GLB_CACHE[def.url];
    if (st === 'err') return false;
    if (st && st.scene) {
      try { applyMobGlb(root, proc, st.scene, def); return true; } catch (e) { return false; }
    }
    if (st === 'loading') {
      /* 로드 중 — 대기열에 넣어 두면 완료 콜백이 이 자리에도 .glb 를 붙이고 절차 폴백을 숨긴다.
       * (2026-12-27 수정: 이전엔 첫 몹만 교체되고 같은 타입의 2번째 이후 몹은 상자 폴백이 영원히 남았다) */
      (MOB_GLB_WAIT[def.url] = MOB_GLB_WAIT[def.url] || []).push({ root: root, proc: proc });
      return true;
    }
    MOB_GLB_CACHE[def.url] = 'loading';
    MOB_GLB_WAIT[def.url] = [{ root: root, proc: proc }];
    try {
      var loader = new T.GLTFLoader();
      loader.load(def.url, function (gltf) {
        try {
          var sc = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!sc) { MOB_GLB_CACHE[def.url] = 'err'; MOB_GLB_WAIT[def.url] = null; return; }
          MOB_GLB_CACHE[def.url] = { scene: sc };
          var wait = MOB_GLB_WAIT[def.url] || []; MOB_GLB_WAIT[def.url] = null;
          for (var wi = 0; wi < wait.length; wi++) {
            var w = wait[wi]; if (!w || !w.root) continue;
            try { applyMobGlb(w.root, w.proc, sc, def); } catch (ew) { /* 개별 실패는 폴백 유지 */ }
          }
        } catch (e) { MOB_GLB_CACHE[def.url] = 'err'; MOB_GLB_WAIT[def.url] = null; }
      }, undefined, function () { MOB_GLB_CACHE[def.url] = 'err'; MOB_GLB_WAIT[def.url] = null; });
    } catch (e) { MOB_GLB_CACHE[def.url] = 'err'; MOB_GLB_WAIT[def.url] = null; return false; }
    return true;
  }
  function buildMobMesh(type, enemyType, heightOverride) {
    var cfg = CFG.MONSTERS[type];
    var g = new T.Group();   /* 절차 메쉬(폴백) — .glb 로드되면 숨김 */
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
    /* 체력바(피격 시 표시) — 루트에 부착 */
    var root = new T.Group();
    root.add(g);
    var barY = heightOverride || cfg.height;
    var barBg = new T.Mesh(new T.PlaneGeometry(0.7, 0.07), new T.MeshBasicMaterial({ color: '#1a0e0c', transparent: true, opacity: 0.8 }));
    var barFg = new T.Mesh(new T.PlaneGeometry(0.7, 0.07), new T.MeshBasicMaterial({ color: '#c6483c' }));
    barBg.position.y = barY + 0.3; barFg.position.y = barY + 0.3;
    barBg.visible = false; barFg.visible = false;
    root.add(barBg); root.add(barFg);
    g.userData.parts = parts; root.userData.parts = parts;
    /* 사냥터 몹 — 보유 .glb 최우선 교체(발밑 minY=0 접지) · r147 GLTFLoader(같은 파이프라인의 WORLD.scene 렌더러용) */
    if (enemyType && MOB_GLB[enemyType]) root.userData.glb = !!attachMobGlb(root, g, enemyType);
    return { group: root, body: g, barBg: barBg, barFg: barFg };
  }

  /* ------------------------------------------------------ 몬스터 스폰 가드 (2026-12-26)
   *  PR #782 isValidMonsterSpawn(안전지대·건물 지붕 발자국·경계·충돌체)을 통과하는 가장 가까운 자리로 이주시켜
   *  "지붕 위·울타리 안 몬스터 스폰 0건"을 보장한다. 유효 자리가 없으면 스폰을 건너뛴다(SPAWN.skipped). */
  function mobTune(type, cfg) {
    var t = (AGG.byType && AGG.byType[type]) || {};
    return { aggro: Math.round((cfg.aggro || 5) * (t.aggroMul || 1) * 100) / 100, leash: Math.round((AGG.leashDist || 11) * (t.leashMul || 1) * 100) / 100, firstDelay: t.firstAttackDelay || AGG.firstAttackDelay || 0.85 };
  }
  function findSafeSpawnPoint(x, z, r) {
    if (!WORLD.isValidMonsterSpawn) return { x: x, z: z, relocated: false, moved: 0 };
    if (WORLD.isValidMonsterSpawn(x, z, r)) return { x: x, z: z, relocated: false, moved: 0 };
    for (var ring = 1; ring <= 26; ring++) {
      var rad = ring * 0.5;
      for (var k = 0; k < 24; k++) {
        var a = (k / 24) * Math.PI * 2;
        var cx = x + Math.cos(a) * rad, cz = z + Math.sin(a) * rad;
        if (WORLD.isValidMonsterSpawn(cx, cz, r)) return { x: Math.round(cx * 100) / 100, z: Math.round(cz * 100) / 100, relocated: true, moved: rad };
      }
    }
    return null;
  }
  /* 다크엔진 마을 모듈 로드 직후 재검증 — 부트 직후(모듈 로드 전) 대체 판정으로 소환된 몹 중
   * 실제 isValidMonsterSpawn(안전지대·문 통로·지붕 발자국)에 걸리는 몹을 가장 가까운 유효 자리로 옮긴다 */
  function resanitizeMobs() {
    if (!WORLD.isValidMonsterSpawn) return 0;
    var moved = 0;
    for (var i = mobs.length - 1; i >= 0; i--) {
      var m = mobs[i];
      if (m.state === 'dead') continue;
      /* 2026-12-27 — 마을 스폰 가드는 마을 몹 전용. 사냥터·던전 몹은 마을 유효 판정과 무관(빠른 진입 시 마을 모듈 완료가 뒤늦게 와도 안 지워짐) */
      if (m.zone !== 'village') continue;
      var gx = m.group.position.x, gz = m.group.position.z;
      if (WORLD.isValidMonsterSpawn(gx, gz, 0.3) && WORLD.isValidMonsterSpawn(m.homeX, m.homeZ, 0.3)) continue;
      var sp = findSafeSpawnPoint(m.homeX, m.homeZ, Math.max(0.45, m.cfg.radius || 0.45));
      if (!sp) { WORLD.scene.remove(m.group); mobs.splice(i, 1); SPAWN.skipped++; continue; }
      m.homeX = sp.x; m.homeZ = sp.z; m.wanderX = sp.x; m.wanderZ = sp.z;
      var gy = WORLD.groundY(sp.x, sp.z);
      m.group.position.set(sp.x, gy, sp.z); m.groundY = gy;
      m.state = 'idle'; m.hp = m.maxHp; m.calmT = 0.5;
      if (m.barBg) { m.barBg.visible = false; m.barFg.visible = false; }
      SPAWN.relocated++; moved++;
      SPAWN.relocatedList.push({ type: m.type, from: [Math.round(gx * 100) / 100, Math.round(gz * 100) / 100], to: [sp.x, sp.z], moved: sp.moved, phase: 'village-ready' });
    }
    return moved;
  }
  WORLD.onVillageReady = function () { return resanitizeMobs(); };
  /* ── PR #844 #9 — 사냥터 몹 타입별 기준표 (enemy_ai_balance 프로필과 동일한 키 — 들쥐·잿빛 슬라임 비선공 / 어린 늑대·고블린 선공) ── */
  /* ── #88-e (2026-12-29) 몹 체력·공방 재배치 — 박지훈 님 "몹도 한방에 죽고"
   *  기준(전사 Lv 기준 · 유품 무기 + 스탯 분배 포함 · 치명타 제외 평균 한 방):
   *   · 일반 몹 3~4타: 들쥐 110 · 어린 늑대 140 · 잿빛 슬라임 175 · 고블린 235 (스킬 1~2방)
   *   · 연결 가도(1→2막 Lv.10~11) 3~4타: 멧돼지 520 · 산적 잔당 560 · 석궁병 600
   *   · 정예(던전 몹) 6~8타: 굴 들개 420 · 저주받은 광부 520 · 묘지 해골 620
   *   · 보스(패턴+회피 전투): 송곳니 1300 · 거인 1700 · 수호기사 2200 · 정찰대장 2400
   *  공격력도 함께 상향(방어력 경감 후 실제 피해 기준으로 힘의 마진을 남김) */
  var EAST_MOB_CFG = {
    field_mouse: { name: '들쥐', lv: 1, hp: 110, atk: 7, def: 0, speed: 3.2, radius: 0.32, height: 0.62, aggro: 0, attackRange: 1.4, windup: 0.45, recover: 0.55, cd: 1.3, lunge: 0.4, exp: 12, gold: [3, 6],
      drops: [{ id: 'roughLeather', chance: 0.45, qty: [1, 1] }], color: '#6a5a4a', accent: '#c9a47a', label: '들쥐' },
    ash_slime: { name: '잿빛 슬라임', lv: 3, hp: 175, atk: 16, def: 2, speed: 2.6, radius: 0.5, height: 1.0, aggro: 0, attackRange: 1.6, windup: 0.66, recover: 0.86, cd: 1.5, lunge: 0.35, exp: 24, gold: [8, 14],
      drops: [{ id: 'rustIron', chance: 0.74, qty: [1, 1] }, { id: 'roughLeather', chance: 0.08, qty: [1, 1] }], color: '#6f7a82', accent: '#aebfc8', label: '잿빛 슬라임' },
    young_wolf: { name: '어린 늑대', lv: 2, hp: 140, atk: 14, def: 0, speed: 4.3, radius: 0.55, height: 1.32, aggro: 8.5, attackRange: 1.8, windup: 0.5, recover: 0.62, cd: 1.2, lunge: 0.55, exp: 20, gold: [7, 13],
      drops: [{ id: 'roughLeather', chance: 0.66, qty: [1, 1] }, { id: 'rustIron', chance: 0.18, qty: [1, 1] }], color: '#5b4a3c', accent: '#c9924a', label: '어린 늑대' },
    goblin: { name: '떠돌이 고블린', lv: 5, hp: 235, atk: 24, def: 5, speed: 3.7, radius: 0.56, height: 1.78, aggro: 9.0, attackRange: 1.9, windup: 0.62, recover: 0.8, cd: 1.3, lunge: 0.6, exp: 48, gold: [22, 34],
      drops: [{ id: 'rustIron', chance: 0.85, qty: [1, 2] }, { id: 'roughLeather', chance: 0.5, qty: [1, 1] }], color: '#3c3a36', accent: '#a3362c', label: '떠돌이 고블린' },
    /* 2026-12-28 #55·#56 — 1막 최종 보스 「잿빛 깃발 · 정찰대장」 (Lv.10 · 망루 폐허 안뜰) */
    scout_captain: { name: '잿빛 깃발 · 정찰대장', lv: 10, hp: 2400, atk: 44, def: 10, speed: 3.8, radius: 0.9, height: 2.92, aggro: 11.0, attackRange: 2.5, windup: 0.72, recover: 0.92, cd: 1.5, lunge: 0.65, exp: 420, gold: [220, 260],
      drops: [], color: '#3c4450', accent: '#c9a44c', label: '잿빛 깃발 · 정찰대장', aiType: 'scout_captain', boss: true },
    /* 2026-12-28 — 1→2막 연결 가도 2필드 몹 (노을 가도: 들멧돼지·어린 늑대·산적 잔당 / 성문 언덕길: 아덴 석궁병·산적 잔당·어린 늑대) */
    road_boar: { name: '들멧돼지', lv: 10, hp: 520, atk: 38, def: 8, speed: 3.5, radius: 0.62, height: 1.45, aggro: 8.0, attackRange: 1.9, windup: 0.62, recover: 0.82, cd: 1.35, lunge: 0.6, exp: 86, gold: [26, 40],
      drops: [{ id: 'roughLeather', chance: 0.8, qty: [1, 2] }, { id: 'rawMeat', chance: 0.3, qty: [1, 1] }], color: '#5a4636', accent: '#c9a26a', label: '들멧돼지', aiType: 'road_boar' },
    road_bandit: { name: '산적 잔당', lv: 10, hp: 560, atk: 40, def: 9, speed: 3.8, radius: 0.56, height: 1.85, aggro: 9.0, attackRange: 1.9, windup: 0.58, recover: 0.78, cd: 1.25, lunge: 0.6, exp: 96, gold: [34, 52],
      drops: [{ id: 'rustIron', chance: 0.82, qty: [1, 2] }, { id: 'roughLeather', chance: 0.55, qty: [1, 1] }], color: '#3c3a36', accent: '#a3362c', label: '산적 잔당', aiType: 'road_bandit' },
    arden_crossbow_guard: { name: '아덴 석궁병', lv: 11, hp: 600, atk: 42, def: 10, speed: 3.5, radius: 0.56, height: 1.9, aggro: 9.5, attackRange: 2.2, windup: 0.66, recover: 0.84, cd: 1.4, lunge: 0.5, exp: 108, gold: [40, 62],
      drops: [{ id: 'rustIron', chance: 0.9, qty: [1, 2] }, { id: 'steelIngot', chance: 0.16, qty: [1, 1] }], color: '#2f3b52', accent: '#d9b063', label: '아덴 석궁병', aiType: 'arden_crossbow_guard' }
  };
  var COMBAT_TO_ENEMY_TYPE = { dog: 'young_wolf', slime: 'ash_slime', bandit: 'goblin' };
  /* ── 2026-12-27 — 던전 3종 전투 몹·대장 기준표 (던전 다크엔진 연출 GLB 를 그대로 전투 몹으로 승계) ──
   *  · 진행 중 일반 몹 자동 리스폰 없음 · 대장 처치 후 포탈 이탈/입구 이탈/메뉴 「던전 초기화」 → 전체 리셋·부활 */
  var DUNGEON_MOB_CFG = {
    d1_wolf:     { name: '굴 들개', lv: 4, hp: 420, atk: 22, def: 4, speed: 3.9, radius: 0.55, height: 1.25, aggro: 8.0, attackRange: 1.8, windup: 0.50, recover: 0.62, cd: 1.2, lunge: 0.55, exp: 32, gold: [10, 16], drops: [{ id: 'roughLeather', chance: 0.62, qty: [1, 1] }, { id: 'rustIron', chance: 0.22, qty: [1, 1] }], color: '#5b4a3c', accent: '#c9924a', label: '굴 들개', aiType: 'dungeon_elite', meshType: 'dog', boss: false },
    d2_miner:    { name: '저주받은 광부', lv: 5, hp: 520, atk: 26, def: 5, speed: 3.6, radius: 0.56, height: 1.86, aggro: 8.5, attackRange: 1.9, windup: 0.62, recover: 0.8, cd: 1.3, lunge: 0.6, exp: 46, gold: [16, 26], drops: [{ id: 'rustIron', chance: 0.8, qty: [1, 2] }], color: '#3c3a36', accent: '#a3362c', label: '저주받은 광부', aiType: 'dungeon_elite', meshType: 'bandit', boss: false },
    d3_skeleton: { name: '묘지 해골', lv: 6, hp: 620, atk: 30, def: 6, speed: 3.8, radius: 0.56, height: 1.95, aggro: 9.0, attackRange: 1.9, windup: 0.60, recover: 0.78, cd: 1.25, lunge: 0.6, exp: 54, gold: [20, 30], drops: [{ id: 'rustIron', chance: 0.7, qty: [1, 1] }, { id: 'roughLeather', chance: 0.3, qty: [1, 1] }], color: '#4a4a44', accent: '#c9d2d8', label: '묘지 해골', aiType: 'dungeon_elite', meshType: 'bandit', boss: false },
    d1_boss:     { name: '잿빛 송곳니', lv: 7, hp: 1300, atk: 34, def: 7, speed: 3.4, radius: 0.8, height: 2.5, aggro: 11.0, attackRange: 2.2, windup: 0.70, recover: 0.9, cd: 1.5, lunge: 0.6, exp: 160, gold: [60, 90], drops: [{ id: 'roughLeather', chance: 1, qty: [2, 2] }, { id: 'rustIron', chance: 1, qty: [2, 3] }], color: '#6a5a4a', accent: '#c9924a', label: '잿빛 송곳니', aiType: 'dungeon_boss', meshType: 'dog', boss: true },
    d2_boss:     { name: '녹슨 곡괭이 거인', lv: 8, hp: 1700, atk: 40, def: 9, speed: 3.1, radius: 0.9, height: 3.6, aggro: 11.0, attackRange: 2.4, windup: 0.75, recover: 0.95, cd: 1.6, lunge: 0.55, exp: 200, gold: [80, 120], drops: [{ id: 'rustIron', chance: 1, qty: [3, 4] }], color: '#5a5348', accent: '#c9a44c', label: '녹슨 곡괭이 거인', aiType: 'dungeon_boss', meshType: 'bandit', boss: true },
    d3_boss:     { name: '묘지의 수호기사', lv: 9, hp: 2200, atk: 46, def: 10, speed: 3.3, radius: 0.9, height: 3.05, aggro: 11.0, attackRange: 2.5, windup: 0.75, recover: 0.95, cd: 1.55, lunge: 0.6, exp: 240, gold: [100, 150], drops: [{ id: 'rustIron', chance: 1, qty: [3, 5] }, { id: 'roughLeather', chance: 1, qty: [2, 3] }], color: '#3c4450', accent: '#8fb4e8', label: '묘지의 수호기사', aiType: 'dungeon_boss', meshType: 'bandit', boss: true }
  };
  var DUNGEON_KEY_TO_ENEMY = {
    wolf_den: { wolf_den_wolf: 'd1_wolf', ashen_fang: 'd1_boss' },
    ore_vein: { cursed_miner: 'd2_miner', pickaxe_giant: 'd2_boss' },
    forgotten_crypt: { crypt_skeleton: 'd3_skeleton', crypt_warden: 'd3_boss' }
  };
  var PASSIVE_FIELD_TYPES = { field_mouse: true, ash_slime: true };
  function isDungeonZone(z) { return typeof z === 'string' && z.indexOf('dungeon_') === 0; }
  /* 2026-12-28 — 1막 필드 + 1→2막 연결 가도 2필드: 전투 몹 존 키 · AI 등록 · 영역 분리 */
  function isFieldZoneKey(z) { return z === 'east' || z === 'sunset_road' || z === 'gate_hill_road'; }
  function mobCfgFor(type, enemyType) {
    if (enemyType && DUNGEON_MOB_CFG[enemyType]) return DUNGEON_MOB_CFG[enemyType];
    if (enemyType && EAST_MOB_CFG[enemyType]) return EAST_MOB_CFG[enemyType];
    return CFG.MONSTERS[type];
  }
  function spawnMob(type, x, z, zone, enemyType) {
    if (!CFG.MONSTERS[type]) return null;
    var sz = zone || 'village';
    /* 사냥터(동쪽 초원)·던전에서만 전투 몹을 실제로 둔다 — 마을 안전지대·지붕 위 공중부양몹 0.
     * (마을 outdoor 에서는 activeMobZone() 이 null → 마을 존 몹은 절대 표시되지 않는다) */
    var etype = enemyType || (isFieldZoneKey(sz) ? COMBAT_TO_ENEMY_TYPE[type] : null);
    var cfg = mobCfgFor(type, etype);
    var aiType = cfg.aiType || etype || null;
    var sr = Math.max(0.3, cfg.radius || 0.45);
    var sp = (sz === 'village') ? findSafeSpawnPoint(x, z, sr) : { x: x, z: z, relocated: false, moved: 0 };
    SPAWN.total++;
    if (!sp) { SPAWN.skipped++; return null; }
    if (sp.relocated) {
      SPAWN.relocated++;
      if (SPAWN.relocatedList.length < 24) SPAWN.relocatedList.push({ type: type, from: [Math.round(x * 100) / 100, Math.round(z * 100) / 100], to: [sp.x, sp.z], moved: sp.moved });
    }
    x = sp.x; z = sp.z;
    var mm = buildMobMesh(type, etype, cfg.height);
    var gy = zoneGroundY(sz)(x, z);
    mm.group.position.set(x, gy, z);
    mm.group.visible = (sz === activeMobZone());
    WORLD.scene.add(mm.group);
    var mob = {
      type: type, enemyType: etype || null, aiType: aiType || null, aiId: 'm' + (++mobSeq), cfg: cfg, zone: sz, group: mm.group, body: mm.body, barBg: mm.barBg, barFg: mm.barFg,
      x: x, z: z, homeX: x, homeZ: z, hp: cfg.hp, maxHp: cfg.hp,
      state: 'idle', t: 0, cdT: rnd(0.3, 1.2), aggroT: 0, hitT: 0, deadT: 0, stunT: 0, atkAnimT: 0, pendingDmgT: 0, attackT: 0,
      bobT: rnd(0, 6), wanderX: x, wanderZ: z, wanderT: 0,
      groundY: gy, bobY: 0, deadBaseY: gy,
      engageT: 0, calmT: 0, releasedBy: null, tune: mobTune(type, cfg), spawnRelocated: !!sp.relocated
    };
    mobs.push(mob);
    /* 사냥터·던전 몹은 enemy_ai_balance 컨트롤러에 등록 */
    if ((isFieldZoneKey(sz) || isDungeonZone(sz)) && aiType && wired() && wired().enemyAI) {
      try { ensureFieldAI(); if (AI_CTL) AI_CTL.addEnemy({ id: mob.aiId, type: aiType, x: x, z: z, hp: mob.hp, maxHp: mob.maxHp }); } catch (e) { /* noop */ }
    }
    return mob;
  }

  /* ------------------------------------------------------ 투사체 */
  /* ── 마법 투사체 고급화 (타 직업 전용 외형 · ②) ──────────────────────────────
   *  기존: MeshBasicMaterial 원 하나(Sphere 0.13) → 실화면에서 '흰 동그라미'로 보였다.
   *  지금: ① 속성 글로우 코어(뜨거운 심 + 가산 광휘 스프라이트 3층 + 회전하는 수정 파편)
   *        ② 꼬리 파편(트레일) — 비행 경로에 짧게 남아 사라지는 속성 빛조각
   *        ③ 피격 마법 파문 — 작은 확산 파문(가산 구 껍질 + 순간 섬광 + 지면 링)
   *  대상: 'arcane'(마법사 기본기) · 'fireorb'(화염구 강공격·스킬) — 화살/관통/강철은 기존 그대로. */
  var SPELL = { fired: 0, trails: 0, ripples: 0, lastKind: null, lastAt: 0 };
  var _spellFxGeo = null;
  var _glowTexCache = null;
  function glowSpriteTex() {
    if (_glowTexCache) return _glowTexCache;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(64, 64, 1, 64, 64, 64);
    grd.addColorStop(0.0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.22, 'rgba(255,255,255,0.82)');
    grd.addColorStop(0.5, 'rgba(255,255,255,0.3)');
    grd.addColorStop(0.8, 'rgba(255,255,255,0.07)');
    grd.addColorStop(1.0, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    _glowTexCache = new T.CanvasTexture(c);
    return _glowTexCache;
  }
  function spellSprite(color, opacity, size) {
    var sm = new T.SpriteMaterial({ map: glowSpriteTex(), color: color, transparent: true, opacity: opacity, blending: T.AdditiveBlending, depthWrite: false, depthTest: true });
    var sp = new T.Sprite(sm);
    sp.scale.set(size, size, 1);
    return sp;
  }
  function buildSpellProjectile(kind, pal) {
    var g = new T.Group();
    g.name = kind === 'fireorb' ? 'SpellProjectile_fireorb' : 'SpellProjectile_arcane';
    var k = kind === 'fireorb' ? 1.7 : 1.0;
    /* ① 글로우 코어 — 바깥 오라(어두운 속성색) → 몸통 광휘(속성 대표색) → 뜨거운 심 (가산 3층 합이 하얗게 날아가지 않게 절제) */
    var halo = spellSprite(pal.dark, 0.42, 1.05 * k); halo.name = 'spellHalo';
    var glow = spellSprite(pal.main, 0.52, 0.60 * k); glow.name = 'spellGlow';
    var core = spellSprite(pal.hot, 0.75, 0.21 * k); core.name = 'spellCoreGlow';
    g.add(halo); g.add(glow); g.add(core);
    /* ② 중심 수정 파편(팔면체) — 비행하며 회전 · 주위를 도는 작은 파편 3개 */
    if (!_spellFxGeo) _spellFxGeo = { gem: new T.OctahedronGeometry(0.075, 0), shard: new T.TetrahedronGeometry(0.034, 0) };
    var gem = new T.Mesh(_spellFxGeo.gem, new T.MeshBasicMaterial({ color: pal.main, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false }));
    gem.name = 'spellGem'; gem.scale.setScalar(k); g.add(gem);
    var shards = [];
    for (var i = 0; i < 3; i++) {
      var sh = new T.Mesh(_spellFxGeo.shard, new T.MeshBasicMaterial({ color: i === 0 ? pal.hot : pal.main, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false }));
      sh.name = 'spellShard' + i; sh.scale.setScalar(k);
      g.add(sh); shards.push(sh);
    }
    g.userData.spell = { kind: kind, k: k, pal: pal, halo: halo, glow: glow, core: core, gem: gem, shards: shards, phase: Math.random() * 6.283 };
    return g;
  }
  /** 꼬리 파편 — 비행 경로에 짧게 남아 사라지는 속성 빛조각(가산 스프라이트) */
  function spawnSpellTrail(p) {
    var sp = p.mesh && p.mesh.userData && p.mesh.userData.spell; if (!sp) return;
    var pal = sp.pal, k = sp.k;
    var s = spellSprite(Math.random() < 0.4 ? pal.hot : (Math.random() < 0.5 ? pal.main : pal.dark), 0.62, 0.34 * k * rnd(0.8, 1.3));
    s.name = 'SpellTrail';
    s.position.set(p.mesh.position.x + rnd(-0.05, 0.05) * k, p.mesh.position.y + rnd(-0.06, 0.06) * k, p.mesh.position.z + rnd(-0.05, 0.05) * k);
    WORLD.scene.add(s);
    fx.push({ mesh: s, t: 0, dur: rnd(0.24, 0.36), kind: 'trail', baseOp: 0.62, s0: 0.36 * k * rnd(0.8, 1.3), vx: -p.dx * rnd(0.6, 1.8) + rnd(-0.3, 0.3), vy: rnd(0.05, 0.5), vz: -p.dz * rnd(0.6, 1.8) + rnd(-0.3, 0.3), element: pal.key });
    SPELL.trails++;
  }
  /** 피격 마법 파문 — 작은 확산 파문(가산 구 껍질 + 순간 섬광 + 지면 링) */
  function spellImpactRipple(x, y, z, pal, k) {
    try {
      k = k || 1; pal = pal || elementDef('lightning');
      var shell = new T.Mesh(new T.SphereGeometry(1, 16, 12), new T.MeshBasicMaterial({ color: pal.main, transparent: true, opacity: 0.30, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      shell.name = 'SpellRipple'; shell.renderOrder = 7;
      shell.position.set(x, y, z); shell.scale.setScalar(0.14 * k);
      WORLD.scene.add(shell);
      fx.push({ mesh: shell, t: 0, dur: 0.36, kind: 'spellRipple', r0: 0.14 * k, r1: 1.05 * k, baseOp: 0.30, element: pal.key });
      var fl = spellSprite(pal.hot, 0.62, 0.6 * k); fl.name = 'SpellRippleFlash';
      fl.position.set(x, y, z);
      WORLD.scene.add(fl);
      fx.push({ mesh: fl, t: 0, dur: 0.20, kind: 'trail', baseOp: 0.62, s0: 0.8 * k, vx: 0, vy: 0.2, vz: 0, element: pal.key });
      fxRing(x, z, 1.15 * k, pal.ring, 0.30, pal.key);
      SPELL.ripples++; SPELL.lastKind = 'ripple'; SPELL.lastAt = nowMs();
    } catch (e) {}
  }

  function fireProjectile(kind, dmg, aoe, pierce, hitOpts) {
    hitOpts = hitOpts || {};
    var dir = new T.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw));
    var elKey = hitOpts.element || attackElement(hitOpts.kind || 'light');
    var palP = elementDef(elKey);
    var color = kind === 'fireorb' ? palP.main : (kind === 'pierce' ? palP.hot : palP.main);
    var mesh;
    if (kind === 'arrow' || kind === 'pierce') {
      mesh = new T.Mesh(new T.BoxGeometry(0.045, 0.045, kind === 'pierce' ? 1.1 : 0.62), new T.MeshBasicMaterial({ color: color }));
      mesh.rotation.x = Math.PI / 2;
    } else if (kind === 'arcane' || kind === 'fireorb') {
      mesh = buildSpellProjectile(kind, palP);
      SPELL.fired++; SPELL.lastKind = kind; SPELL.lastAt = nowMs();
    } else {
      mesh = new T.Mesh(new T.SphereGeometry(kind === 'fireorb' ? 0.22 : 0.13, 8, 7), new T.MeshBasicMaterial({ color: color }));
    }
    var start = kind === 'arrow' || kind === 'pierce' ? 0.7 : 0.85; /* 근접점박이 빗나감 방지 — 몹 안쪽에서도 히트 */
    mesh.position.set(player.x + dir.x * start, WORLD.groundY(player.x, player.z) + 1.15, player.z + dir.z * start);
    mesh.rotation.y = player.yaw;
    WORLD.scene.add(mesh);
    hitOpts = hitOpts || {};
    projectiles.push({
      mesh: mesh, x: mesh.position.x, z: mesh.position.z,
      dx: dir.x, dz: dir.z, speed: CFG.CLASSES[S.classId].attack.speed,
      range: (hitOpts && Number.isFinite(hitOpts.range)) ? hitOpts.range : (kind === 'pierce' ? CFG.CLASSES[S.classId].heavy.range : CFG.CLASSES[S.classId].attack.range + 1),
      traveled: 0, dmg: dmg, aoe: aoe || 0, pierce: pierce || 0, hitSet: {},
      hitKind: hitOpts.kind || 'light', hitKnock: hitOpts.knock == null ? 1.2 : hitOpts.knock, hitElem: elKey,
      spell: !!(mesh.userData && mesh.userData.spell), age: 0, trailT: 0
    });
  }

  function projectileHit(p) {
    var hk = p.hitKind || 'light', kn = p.hitKnock == null ? 1.2 : p.hitKnock;
    /* 광역 폭발 */
    if (p.aoe > 0) {
      var pel = p.hitElem || 'steel';
      var ix = p.mesh ? p.mesh.position.x : p.x, iz = p.mesh ? p.mesh.position.z : p.z;
      fxRing(ix, iz, p.aoe, elementDef(pel).ring, 0.38, pel);
      burstSparks(ix, WORLD.groundY(ix, iz) + 0.8, iz, 'skill', false, pel, p.dx, p.dz);
      if (p.mesh && p.mesh.userData && p.mesh.userData.spell) {
        var spA = p.mesh.userData.spell;
        spellImpactRipple(ix, (p.mesh.position ? p.mesh.position.y : (WORLD.groundY(ix, iz) + 1.0)), iz, spA.pal, 1.9 * spA.k);
      }
      mobs.forEach(function (m) {
        if (mobInActiveZone(m) && m.state !== 'dead' && dist(m.group.position.x, m.group.position.z, p.x, p.z) < p.aoe + m.cfg.radius) hitMob(m, p.dmg, { knock: kn, kind: hk, element: pel });
      });
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------ 근접 판정 */
  function meleeHit(range, arc, dmg, knock, opts) {
    opts = opts || {};
    var hitAny = false;
    mobs.forEach(function (m) {
      if (m.state === 'dead' || !mobInActiveZone(m)) return;
      var d = dist(m.group.position.x, m.group.position.z, player.x, player.z) - m.cfg.radius;
      if (d > range) return;
      var ang = Math.atan2(m.group.position.x - player.x, m.group.position.z - player.z);
      if (Math.abs(normAngle(ang - player.yaw)) > arc / 2) return;
      hitMob(m, dmg, { knock: knock, kind: opts.kind || 'light', element: opts.element || attackElement(opts.kind || 'light') });
      hitAny = true;
    });
    return hitAny;
  }

  /* ------------------------------------------------------ 공격 입력 */
  /* ── ④ 마상 베기(PR #843-3 mount_system) — 탑승 중 기본 공격은 부채꼴 마상 베기로 나간다 ── */
  function mountedSlash() {
    var W = wired();
    if (!W || !W.mount || !W.mount.isMounted || !W.mount.isMounted()) return null;
    if (player.atkCd > 0) return null;
    var targets = [];
    mobs.forEach(function (m) { if (m.state !== 'dead' && mobInActiveZone(m)) targets.push({ id: m.aiId || m.type, x: m.group.position.x, z: m.group.position.z }); });
    var res = W.mount.slash(player.yaw, { origin: { x: player.x, z: player.z }, targets: targets });
    if (!res || !res.ok) return res;
    player.atkCd = Math.max(0.24, S.atkCdBase || 0.58);
    player.swingT = 0.001; player.combatT = 1.8;
    sfx('swing'); layeredSfx('swing', { family: weaponFamilyNow(), element: 'steel', heavy: true });
    spawnSlashFx(player.yaw, W.mount.cfg ? W.mount.cfg.slashRange : 2.8, (W.mount.cfg ? W.mount.cfg.slashArcDeg : 120) * Math.PI / 180, '#ffe6a6', { element: 'steel', kind: 'heavy' });
    if (player.heroRig && player.heroRig.ready) player.heroRig.playOnce('Mx_Slash_Combo', 0.9);
    (res.hits || []).forEach(function (h) {
      for (var i = 0; i < mobs.length; i++) {
        if (mobs[i].aiId === h.targetId) { hitMob(mobs[i], S.atk * (h.damageMult || 1.6), { kind: 'heavy', knock: 1.8, element: 'steel' }); break; }
      }
    });
    A1.updateHud();
    return res;
  }

  /* ══════════ 2026-12-27 — 무기별 공격 판정(사거리·각도) + 소프트 자동 타겟팅 + 타겟 링 ══════════ */
  function weaponAtkSpec(heavy) {
    var r = weaponRuleNow();
    var c = CFG.CLASSES[S.classId];
    var base = heavy ? c.heavy : c.attack;
    var reach = heavy ? (r.ranged ? r.reach + 1.0 : r.reach + 0.5) : r.reach;
    var arcRad = heavy ? Math.min(Math.PI, (r.arcDeg * Math.PI / 180) + 0.55) : (r.arcDeg * Math.PI / 180);
    return {
      type: r.ranged ? 'ranged' : 'melee', ranged: r.ranged, range: reach, arc: arcRad, arcDeg: Math.round(arcRad * 180 / Math.PI),
      mult: base.mult || 1, cd: base.cd, mpCost: base.mpCost || 0, mpGain: base.mpGain || 0, knock: base.knock,
      windup: base.windup, aoe: base.aoe, pierce: base.pierce, speed: base.speed,
      projectile: r.ranged ? (heavy ? r.heavyProj : r.proj) : base.projectile,
      dmgMul: r.dmgMul, weaponClass: r.key, weaponNameKo: r.nameKo
    };
  }
  function aimCandidates(maxDist) {
    var out = [];
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.state === 'dead' || m.state === 'return' || !mobInActiveZone(m)) continue;   /* 복귀 중(무적)은 조준 제외 */
      var d = dist(m.group.position.x, m.group.position.z, player.x, player.z);
      if (d <= maxDist) out.push({ m: m, d: d });
    }
    out.sort(function (a, b) { return a.d - b.d; });
    return out;
  }
  function nearestAutoTarget(maxDist) { var c = aimCandidates(maxDist); return c.length ? c[0] : null; }
  /** 2026-12-27 — 소프트 자동 타겟: (무기 사거리 + 1.8m) 내 가장 가까운 살아있는 적으로 즉시 조준(스틱 반대 방향 강拽 시 예외) */
  function softAutoAim(reach, source) {
    AIM.tries++;
    var cand = nearestAutoTarget(reach + 1.8);
    if (!cand) { AIM.last = { applied: false, reason: 'no_target', targetId: null, dist: null, reach: reach, source: source }; return null; }
    var m = cand.m;
    var dx = m.group.position.x - player.x, dz = m.group.position.z - player.z;
    var dl = Math.sqrt(dx * dx + dz * dz) || 0.001;
    /* 현재 입력(조이스틱·WASD)이 적을 반대로 꾹 당기고 있을 때만 수동 조준 우선 */
    var inp = readMoveInput();
    var mv = inp.len || 0;
    if (mv > 0.72) {
      var sdx, sdz;
      if (isOutdoorLike(A1.mode)) { sdx = inp.x * Math.cos(camYaw) + inp.y * Math.sin(camYaw); sdz = -inp.x * Math.sin(camYaw) + inp.y * Math.cos(camYaw); }
      else { sdx = inp.x; sdz = inp.y; }
      var slen = Math.sqrt(sdx * sdx + sdz * sdz) || 1; sdx /= slen; sdz /= slen;
      var dot = (sdx * dx + sdz * dz) / dl;
      if (dot < -0.35) {
        AIM.skips++; AIM.lastSkip = { reason: 'stick_override', targetId: m.aiId, dot: Math.round(dot * 100) / 100, at: nowMs() };
        AIM.last = { applied: false, reason: 'stick_override', targetId: m.aiId, dist: Math.round(cand.d * 100) / 100, reach: reach, source: source };
        return null;
      }
    }
    var tYaw = Math.atan2(dx, dz);
    var diff = normAngle(tYaw - player.yaw);
    player.yaw = tYaw;
    if (player.group && player.group.rotation) player.group.rotation.y = tYaw;
    AIM.targetId = m.aiId; AIM.applies++;
    AIM.lastAimTurn = { diff: Math.round(diff * 1000) / 1000, targetId: m.aiId, at: nowMs() };
    AIM.last = { applied: true, reason: 'aimed', targetId: m.aiId, enemyType: m.enemyType || m.type, dist: Math.round(cand.d * 100) / 100, reach: reach, source: source };
    return m;
  }
  function ensureAimRing() {
    if (AIM.ring) return;
    var geo = new T.RingGeometry(0.78, 1.0, 40);
    var mat = new T.MeshBasicMaterial({ color: 0xf2c15a, transparent: true, opacity: 0.52, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
    var mesh = new T.Mesh(geo, mat); mesh.rotation.x = -Math.PI / 2; mesh.visible = false; mesh.name = 'AimTargetRing'; mesh.renderOrder = 4;
    WORLD.scene.add(mesh);
    AIM.ring = mesh; AIM.ringMat = mat;
  }
  function updateAutoAimRing() {
    var show = false;
    if (A1.mode === 'east' || A1.mode === 'road' || A1.mode === 'dungeon') {
      var rule = weaponRuleNow();
      var cand = nearestAutoTarget(rule.reach + 1.8);
      if (cand) {
        ensureAimRing();
        var m = cand.m;
        AIM.targetId = m.aiId;
        AIM.ringR = Math.max(0.45, (m.cfg.radius || 0.5) * 1.5 + 0.35);
        var gy = WORLD.groundY(m.group.position.x, m.group.position.z);
        AIM.ring.position.set(m.group.position.x, gy + 0.07, m.group.position.z);
        AIM.ring.scale.set(AIM.ringR, AIM.ringR, 1);
        AIM.ringMat.opacity = 0.42 + 0.14 * Math.sin((rafT || 0) * 4.2);
        AIM.ring.visible = true; show = true;
        AIM.ringInfo = { visible: true, color: '#f2c15a', x: Math.round(m.group.position.x * 100) / 100, z: Math.round(m.group.position.z * 100) / 100, radius: Math.round(AIM.ringR * 100) / 100, targetId: m.aiId, enemyType: m.enemyType || m.type, dist: Math.round(cand.d * 100) / 100, reach: rule.reach, arcDeg: rule.arcDeg, weaponClass: rule.key, weaponNameKo: rule.nameKo };
      }
    }
    if (!show) {
      if (AIM.ring) AIM.ring.visible = false;
      AIM.ringInfo = { visible: false, color: '#f2c15a', targetId: null };
    }
  }
  A1.autoAimState = function () {
    var r = weaponRuleNow();
    return {
      weaponClass: r.key, weaponNameKo: r.nameKo, reach: r.reach, arcDeg: r.arcDeg, ranged: r.ranged, twoHanded: r.twoHanded,
      offhandAllowed: r.offhand.slice(), dmgMul: r.dmgMul, spdType: r.spd,
      aimRange: Math.round((r.reach + 1.8) * 100) / 100, targetId: AIM.targetId,
      ring: AIM.ringInfo || { visible: false, color: '#f2c15a', targetId: null },
      last: AIM.last, lastAimTurn: AIM.lastAimTurn || null, lastSkip: AIM.lastSkip || null, tries: AIM.tries, applies: AIM.applies, skips: AIM.skips,
      targetRingMesh: AIM.ring ? { exists: true, visible: !!AIM.ring.visible, color: AIM.ringMat ? '#' + AIM.ringMat.color.getHexString() : null, opacity: AIM.ringMat ? Math.round(AIM.ringMat.opacity * 100) / 100 : null, blending: AIM.ringMat ? AIM.ringMat.blending : null } : { exists: false, visible: false }
    };
  };
  A1.weaponRules = function () { return JSON.parse(JSON.stringify({ rules: WEAPON_RULES, heirloomClass: HEIRLOOM_WEAPON_CLASS, classByGlb: WEAPON_CLASS_BY_GLB })); };

  function doAttack(heavy, src) {
    src = src || 'internal';
    ATK.attempts++; ATK.bySource[src] = (ATK.bySource[src] || 0) + 1;
    if (S.dead || !canFightNow()) return;
    if (!S.unlocked.attack) { toast(icoSvg('sword') + ' 아직 무기가 없다 — 오두막의 참나무 상자를 열어 아버지의 유품을 챙기자'); return; }
    var Wm = wired();
    if (!heavy && Wm && Wm.mount && Wm.mount.isMounted && Wm.mount.isMounted()) { return mountedSlash(); }
    player.combatT = 1.5;                         // 전투 입력 → 잠시 전투 태세 유지
    var c = CFG.CLASSES[S.classId];
    var spec = weaponAtkSpec(heavy);              // 2026-12-27 — 현재 장착 무기 타입의 사거리·각도·대미지 보정
    if (!heavy && player.atkCd > 0) return;
    if (heavy && (player.heavyCd > 0 || player.heavyWindupT > 0)) return;
    if (spec.mpCost && S.mp < spec.mpCost) { toast('마력이 부족하다'); return; }
    ATK.fired++; ATK.firedBySource[src] = (ATK.firedBySource[src] || 0) + 1;
    ATK.last = { src: src, heavy: !!heavy, at: nowMs(), yaw: Math.round(player.yaw * 1000) / 1000 };
    ATK.log.push({ src: src, heavy: !!heavy, at: nowMs() });
    if (ATK.log.length > 120) ATK.log.shift();
    softAutoAim(spec.range, heavy ? 'heavy' : 'light');   /* 2026-12-27 소프트 자동 타겟팅 — 공격 탭 순간 가장 가까운 적으로 조준 */
    S.mp -= spec.mpCost;
    if (heavy) {
      player.heavyCd = spec.cd;
      player.heavyWindupT = spec.windup || 0.22;
    } else {
      /* #3 공격 속도 — 무기별 기본 쿨타임 · 장갑 +0~22% · 상한 165% (player_stats_speed.js 단일 공식) */
      player.atkCd = Math.max(0.24, S.atkCdBase || spec.cd);
      player.swingT = 0.001;
      sfx(spec.ranged ? 'skill' : 'swing');
      layeredSfx('swing', { family: weaponFamilyNow(), element: attackElement('light'), heavy: false });
    }
    /* 실제 3D 기사 — 팩별 1:1 고유 동작(기본: attack / 원거리: cast / 강공격: heavy / 스킬: skill1·skill2 / 필살기: ult) */
    if (player.heroRig && player.heroRig.ready) {
      var ranged = !!spec.ranged;
      if (heavy) player.heroRig.playOnce(S.classId === 'rogue' ? 'Mx_Slash_Combo' : 'Mx_Slash_Power', S.classId === 'rogue' ? 0.9 : 0.95);
      else player.heroRig.playOnce(ranged ? 'Mx_Cast_Spell' : 'Mx_Slash_Down', ranged ? 0.55 : 0.6);
    }
    A1.updateHud();
    /* 타격 판정은 windup 뒤 pendingHits로 — 조준 대상(aimId)을 함께 기억해 맞히는 순간까지 바라본다 */
    player.pendingHits.push({ t: heavy ? (spec.windup || 0.22) : 0.11, heavy: !!heavy, aimId: (AIM.last && AIM.last.applied) ? AIM.last.targetId : null });
  }

  /* ════════════════════════════════════════════════════════════════════════
   * 2026-12-26 — 주력 스킬(9시 · 기본 기술서로 해금) · 2번 스킬 · 12시 필살기 《등불 각성기》
   * ════════════════════════════════════════════════════════════════════════ */
  function pressSkill(n) {
    if (n === 3) return castUlt();
    var def = skillDef(n);
    if (!def) return false;
    if (S.dead || !canFightNow()) return false;
    var reason = skillLockReason(n);
    if (reason) { toast(icoSvg('lantern') + ' ' + reason); A1.updateHud(); return false; }
    var cdKey = n === 1 ? 'skill1Cd' : 'skill2Cd';
    if (player[cdKey] > 0) return false;
    if (S.mp < def.mp) { toast('마력이 부족하다'); return false; }
    S.mp -= def.mp; player[cdKey] = def.cd; player.combatT = 1.5;
    softAutoAim(weaponRuleNow().reach, 'skill');   /* 2026-12-27 — 스킬 버튼도 (무기 사거리 + 1.8m) 소프트 자동 조준 */
    /* #88⑨ 1:1 고유 Mixamo 모션 슬롯 — Mx_Skill1 · Mx_Skill2 (act1_class_motion 이 직업·양손 팩별 다른 클립으로 번역) */
    if (player.heroRig && player.heroRig.ready) player.heroRig.playOnce(def.anim || (n === 1 ? 'Mx_Skill1' : 'Mx_Skill2'), 0.66);
    var elKey = skillElement(def), pal = elementDef(elKey), acc = elementDef(def.accent || elKey);
    layeredSfx('swing', { family: weaponFamilyNow(), element: elKey, heavy: true }); sfx('skill');
    /* #88⑨ 스킬 종류별 고유 범위 형태 · 다층 VFX (코어 섬광 + 마법진 + 링 + 궤적 + 파편) — 화면 흔들림 0 */
    var sdx = Math.sin(player.yaw), sdz = Math.cos(player.yaw);
    var gy0 = WORLD.groundY(player.x, player.z);
    if (def.kind === 'ring') {
      fxFlare(player.x, gy0 + 1.0, player.z, pal.hot, 2.6, 0.26, 0.9);
      fxDecal(player.x, player.z, (def.r || 3.2) * 0.92, pal.main, 0.46, 0.8);
    } else if (def.kind === 'dash') {
      fxStreakLine(player.x, player.z, player.yaw, (def.dist || 2.8) + 1.0, 1.5, pal.main, 0.34, 0.85);
      burstSparks(player.x + sdx * 0.5, gy0 + 0.9, player.z + sdz * 0.5, 'heavy', false, elKey, sdx, sdz);
    } else if (def.kind === 'meteor') {
      fxDecal(player.x + sdx * 0.9, player.z + sdz * 0.9, 0.9, acc.main, 0.36, 0.6, 1.0);
      burstSparks(player.x + sdx * 0.7, gy0 + 1.25, player.z + sdz * 0.7, 'skill', false, elKey, sdx, sdz);
    } else if (def.kind === 'line') {
      burstSparks(player.x + sdx * 0.7, gy0 + 1.0, player.z + sdz * 0.7, 'skill', false, elKey, sdx, sdz);
    } else if (def.kind === 'proj') {
      burstSparks(player.x + sdx * 0.8, gy0 + 1.15, player.z + sdz * 0.8, 'skill', false, elKey, sdx, sdz);
      fxRingLayer(player.x + sdx * 0.5, player.z + sdz * 0.5, 0.85, pal.ring, 0.24, 0.8, 0.16);
    } else if (def.kind === 'rain') {
      fxDecal(player.x + sdx * ((def.range || 8) * 0.55), player.z + sdz * ((def.range || 8) * 0.55), (def.r || 2.6), acc.main, 0.5, 0.6, 2.0);
    } else {
      spawnSlashFx(player.yaw, def.range || 3.0, def.arc || 2.4, pal.main, { element: elKey, kind: 'skill', skillDef: def, dur: 0.3 });
    }
    player.pendingHits.push({ t: 0.12, skill: def, skillN: n, aimId: (AIM.last && AIM.last.applied) ? AIM.last.targetId : null });
    A1.updateHud();
    return true;
  }
  A1.pressSkill = pressSkill;
  /** #88⑨ 스킬 목표 지점 — 조준 중인 적(있으면) 또는 정면 전방 거리 */
  function skillTargetPoint(def, aimId, fwd) {
    var m = aimId ? mobByAiId(aimId) : null;
    if (!m && AIM.last && AIM.last.applied && AIM.last.targetId) m = mobByAiId(AIM.last.targetId);
    if (m && m.state !== 'dead' && m.state !== 'return' && mobInActiveZone(m)) return { x: m.group.position.x, z: m.group.position.z, mob: m };
    var sdx = Math.sin(player.yaw), sdz = Math.cos(player.yaw);
    var d = fwd || Math.min(def && def.range ? def.range * 0.62 : 6.0, 8.0);
    return { x: player.x + sdx * d, z: player.z + sdz * d, mob: null };
  }
  /** #88⑨ 메테오 착탄 폭발 — 코어 섬광 + 이중 링 + 마법진 + 빛기둥 + 두 색 파편 + 2차 외곽 링 */
  function meteorBoomFx(x, z, R, elKey, accKey) {
    try {
      var pal = elementDef(elKey), acc = elementDef(accKey || elKey);
      var gy = WORLD.groundY(x, z);
      fxFlare(x, gy + 0.9, z, pal.hot, 3.6, 0.30, 0.95);
      fxRing(x, z, R * 1.12, pal.ring, 0.46, elKey);
      fxRingLayer(x, z, R * 0.78, acc.ring, 0.36, 0.85, 0.18);
      fxDecal(x, z, R * 1.0, pal.main, 0.6, 0.9);
      fxPillar(x, z, R * 0.62, 3.4, pal.hot, acc.main, 0.2, 0.5);
      burstSparks(x, gy + 0.8, z, 'skill', false, elKey, 0, 0);
      burstSparks(x, gy + 0.8, z, 'skill', false, accKey || elKey, 0, 0);
      fxRingLayer(x, z, R * 1.45, pal.dark, 0.5, 0.55, 0.07);
      hitstopT = Math.max(hitstopT, HF.hitstop.skill); HF.lastHitstopMs = Math.round(HF.hitstop.skill * 1000);
      HF.hitstopEvents++; HF.lastHitstop = { ms: HF.lastHitstopMs, kind: 'skill', crit: false, at: nowMs() };
    } catch (e) {}
  }
  function applySkillHit(def, aimId) {
    if (!def) return;
    var elKey = skillElement(def), pal = elementDef(elKey), accKey = def.accent || elKey, acc = elementDef(accKey);
    var gy = WORLD.groundY(player.x, player.z);
    if (def.kind === 'aoe' || def.kind === 'ring') {
      var R = def.r || 3.2;
      fxRing(player.x, player.z, R, pal.ring, 0.42, elKey);
      fxRingLayer(player.x, player.z, R * 0.7, acc.ring, 0.34, 0.8, 0.2);
      fxDecal(player.x, player.z, R * 0.95, pal.main, 0.55, 0.85);
      burstSparks(player.x, gy + 0.9, player.z, 'skill', false, elKey, 0, 0);
      burstSparks(player.x, gy + 0.9, player.z, 'skill', false, accKey, 0, 0);
      if (def.shape === 'nova') fxPillar(player.x, player.z, R * 0.55, 2.6, pal.hot, acc.main, 0.16, 0.5);
      if (def.shape === 'whirl') {
        for (var wi = 0; wi < 3; wi++) spawnSlashFx(player.yaw + wi * 2.094, R * 0.94, 2.0, pal.main, { element: elKey, kind: 'skill', skillDef: def, dur: 0.3 });
        fxFlare(player.x, gy + 1.05, player.z, acc.hot, 2.2, 0.28, 0.85);
      }
      mobs.forEach(function (m) {
        if (mobInActiveZone(m) && m.state !== 'dead' && dist(m.group.position.x, m.group.position.z, player.x, player.z) <= R + m.cfg.radius) hitMob(m, S.atk * def.mult, { kind: 'skill', knock: def.knock || 1.2, element: elKey });
      });
    } else if (def.kind === 'arc') {
      for (var h = 0; h < (def.hits || 1); h++) {
        meleeHit(def.range, def.arc, S.atk * def.mult, def.knock || 1, { kind: 'skill', element: elKey });
        spawnSlashFx(player.yaw + (h % 2 ? 0.5 : -0.5), def.range, def.arc, pal.main, { element: elKey, kind: 'skill', skillDef: def, dur: 0.28 });
      }
    } else if (def.kind === 'dash') {
      var dx = Math.sin(player.yaw), dz = Math.cos(player.yaw);
      var dist0 = def.dist || 2.4;
      var nx = player.x + dx * dist0, nz = player.z + dz * dist0;
      if (WORLD.outdoorCollide && A1.mode === 'outdoor') { var col = WORLD.outdoorCollide(player.x, player.z, nx, nz); if (col) { nx = col.x; nz = col.z; } }
      if (A1.mode === 'east') { nx = clamp(nx, 2.8, 132.5); nz = clamp(nz, -29.5, 27.5); }
      else { nx = clamp(nx, W.bounds.minX, W.bounds.maxX); nz = clamp(nz, W.bounds.minZ, W.bounds.maxZ); }
      var ox = player.x, oz = player.z;
      player.x = nx; player.z = nz;
      player.group.position.x = nx; player.group.position.z = nz;
      var moved = Math.hypot(nx - ox, nz - oz);
      fxStreakLine(ox, oz, player.yaw, moved + 1.1, 1.6, pal.main, 0.36, 0.9);
      fxStreakLine(ox, oz, player.yaw, moved + 0.7, 0.7, pal.hot, 0.3, 0.8);
      for (var ai = 1; ai <= 2; ai++) fxFlare(ox + dx * moved * ai / 3, gy + 0.85, oz + dz * moved * ai / 3, ai % 2 ? acc.main : pal.main, 1.1, 0.28, 0.75);
      var gyL = WORLD.groundY(nx, nz);
      fxFlare(nx, gyL + 0.9, nz, acc.hot, 2.8, 0.28, 0.95);
      fxRing(nx, nz, (def.range || 2.7) * 1.1, pal.ring, 0.44, elKey);
      fxRingLayer(nx, nz, (def.range || 2.7) * 0.74, acc.ring, 0.34, 0.85, 0.2);
      fxDecal(nx, nz, (def.range || 2.7) * 0.95, acc.main, 0.55, 0.85);
      /* 대지 균열 — 착지점에서 사방으로 금 간 자리 */
      for (var ci = 0; ci < 4; ci++) fxStreakLine(nx, nz, player.yaw + ci * Math.PI / 2 + 0.42, 2.0, 0.55, acc.main, 0.32, 0.7);
      burstSparks(nx, gyL + 0.8, nz, 'skill', false, elKey, dx, dz);
      burstSparks(nx, gyL + 0.8, nz, 'skill', false, accKey, dx, dz);
      spawnSlashFx(player.yaw, def.range || 2.7, def.arc || 2.6, pal.main, { element: elKey, kind: 'skill', skillDef: def, dur: 0.3 });
      meleeHit(def.range || 2.7, def.arc || 2.6, S.atk * def.mult, def.knock || 2, { kind: 'skill', element: elKey });
    } else if (def.kind === 'line') {
      var ldx = Math.sin(player.yaw), ldz = Math.cos(player.yaw);
      var len = def.range || 5.2, halfW = (def.width || 1.6) / 2;
      for (var lh = 0; lh < (def.hits || 1); lh++) {
        fxStreakLine(player.x, player.z, player.yaw, len, def.width || 1.6, pal.main, 0.36, 0.9);
        fxStreakLine(player.x, player.z, player.yaw, len * 0.9, halfW * 0.72, acc.hot, 0.3, 0.75);
        for (var fi = 1; fi <= 3; fi++) fxFlare(player.x + ldx * (len * fi / 4), gy + 0.85 + (fi % 2 ? 0.5 : 0.15), player.z + ldz * (len * fi / 4), fi % 2 ? pal.main : acc.main, 0.9, 0.3, 0.7);
        for (var mi = 0; mi < mobs.length; mi++) {
          var lm = mobs[mi];
          if (!mobInActiveZone(lm) || lm.state === 'dead' || lm.state === 'return') continue;
          var rx = lm.group.position.x - player.x, rz = lm.group.position.z - player.z;
          var along = rx * ldx + rz * ldz, side = Math.abs(rx * ldz - rz * ldx);
          if (along < -lm.cfg.radius || along > len + lm.cfg.radius) continue;
          if (side > halfW + lm.cfg.radius) continue;
          hitMob(lm, S.atk * def.mult, { kind: 'skill', knock: def.knock || 0.9, element: elKey });
        }
      }
      burstSparks(player.x + ldx * len * 0.62, gy + 1.0, player.z + ldz * len * 0.62, 'skill', false, elKey, ldx, ldz);
    } else if (def.kind === 'proj') {
      var pdx = Math.sin(player.yaw), pdz = Math.cos(player.yaw);
      burstSparks(player.x + pdx * 0.7, gy + 1.15, player.z + pdz * 0.7, 'skill', false, elKey, pdx, pdz);
      burstSparks(player.x + pdx * 0.7, gy + 1.15, player.z + pdz * 0.7, 'skill', false, accKey, pdx, pdz);
      fxStreakLine(player.x, player.z, player.yaw, 2.6, 0.95, pal.hot, 0.28, 0.85);
      fxRingLayer(player.x + pdx * 0.4, player.z + pdz * 0.4, 1.0, pal.ring, 0.26, 0.8, 0.18);
      fireProjectile(def.projectile, S.atk * def.mult, def.aoe || 0, def.pierce || 0, { kind: 'skill', knock: def.knock == null ? 1.2 : def.knock, element: elKey, range: def.range ? Math.max(def.range, (CFG.CLASSES[S.classId].heavy.range || 10) + 4) : undefined });
    } else if (def.kind === 'meteor') {
      var tp = skillTargetPoint(def, aimId);
      var mR = def.r || 2.6, mDelay = def.delay || 0.45;
      fxMeteorFall(tp.x, tp.z, mR, elKey, accKey, mDelay);
      fxDecal(tp.x, tp.z, mR * 0.9, pal.main, mDelay + 0.25, 0.55);
      delayDo(mDelay, function () {
        meteorBoomFx(tp.x, tp.z, mR, elKey, accKey);
        mobs.forEach(function (m) {
          if (mobInActiveZone(m) && m.state !== 'dead' && dist(m.group.position.x, m.group.position.z, tp.x, tp.z) <= mR + m.cfg.radius) hitMob(m, S.atk * def.mult, { kind: 'skill', knock: def.knock || 1.4, element: elKey });
        });
        A1.updateHud();
      });
    } else if (def.kind === 'rain') {
      var rp = skillTargetPoint(def, aimId, 5.6);
      var rR = def.r || 2.6, rN = def.hits || 5;
      fxDecal(rp.x, rp.z, rR, acc.main, 0.95, 0.55);
      fxDecal(rp.x, rp.z, rR * 0.62, pal.main, 0.8, 0.7, 1.2);
      for (var rk = 0; rk < rN; rk++) {
        (function (idx) {
          var a = (idx / rN) * Math.PI * 2 + (idx % 2 ? 0.45 : 0);
          var rr = idx === 0 ? 0 : rR * 0.58;
          var px = rp.x + Math.cos(a) * rr, pz = rp.z + Math.sin(a) * rr;
          delayDo(0.10 + idx * 0.07, function () {
            var pgy = WORLD.groundY(px, pz);
            var arrow = new T.Mesh(new T.BoxGeometry(0.055, 0.055, 1.15), new T.MeshBasicMaterial({ color: idx % 2 ? pal.hot : acc.hot, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
            arrow.rotation.x = Math.PI / 2; arrow.name = 'SkillRainArrow';
            arrow.position.set(px, pgy + 9, pz);
            WORLD.scene.add(arrow);
            fx.push({ mesh: arrow, t: 0, dur: 0.13, kind: 'meteor', sx: px, sy: pgy + 9, sz: pz, ex: px, ey: pgy + 0.3, ez: pz });
            delayDo(0.13, function () {
              fxRing(px, pz, 1.0, idx % 2 ? pal.ring : acc.ring, 0.26, elKey);
              fxFlare(px, pgy + 0.5, pz, idx % 2 ? pal.hot : acc.hot, 1.1, 0.22, 0.85);
              burstSparks(px, pgy + 0.7, pz, 'skill', false, idx % 2 ? elKey : accKey, 0, 0);
              mobs.forEach(function (m) {
                if (mobInActiveZone(m) && m.state !== 'dead' && dist(m.group.position.x, m.group.position.z, px, pz) <= 1.0 + m.cfg.radius) hitMob(m, S.atk * def.mult, { kind: 'skill', knock: def.knock || 0.8, element: elKey });
              });
              A1.updateHud();
            });
          });
        })(rk);
      }
    } else if (def.kind === 'multi') {
      var y0 = player.yaw, hn = def.hits || 3;
      for (var k = 0; k < hn; k++) {
        player.yaw = y0 + (k - (hn - 1) / 2) * 0.17;
        fireProjectile(def.projectile, S.atk * def.mult, 0, 0, { kind: 'skill', knock: def.knock == null ? 0.8 : def.knock, element: elKey });
      }
      player.yaw = y0;
    }
  }
  /** 12시 필살기 — 《등불 각성기 · 등불 심판의 낙하》 광역 폭발 + 게이지 소모 */
  function castUlt() {
    if (S.dead || !canFightNow()) return false;
    if (!S.unlocked.ult || !S.relic) { toast(icoSvg('lantern') + ' ' + skillLockReason(3)); A1.updateHud(); return false; }
    if (S.ultGauge < HF.gauge.max) { toast(icoSvg('lantern') + ' 등불 불씨 ' + Math.round(S.ultGauge) + '% — 적을 베어 불씨를 채워야 한다'); A1.updateHud(); return false; }
    S.ultGauge = 0; HF.gauge.lastSpend = HF.gauge.max; HF.ults++;
    player.combatT = 2.2;
    if (player.heroRig && player.heroRig.ready) player.heroRig.playOnce('Mx_Ult', 0.95);
    /* #64 — 히트스톱 70ms · 카메라 흔들림 0(줌 펀치 폐지) · 은은한 화면 섬광만 */
    hitstopT = Math.max(hitstopT, HF.hitstop.ult); HF.lastHitstopMs = Math.round(HF.hitstop.ult * 1000);
    HF.hitstopEvents++; HF.lastHitstop = { ms: HF.lastHitstopMs, kind: 'ult', crit: true, at: nowMs() };
    layeredSfx('ult_cast', { family: weaponFamilyNow(), element: 'holy', heavy: true }); layeredSfx('ult_impact', { family: weaponFamilyNow(), element: 'holy', heavy: true });
    ultBurstFx();
    var R = ULT_DEF.radius;
    mobs.forEach(function (m) {
      if (m.state === 'dead' || !mobInActiveZone(m)) return;
      if (dist(m.group.position.x, m.group.position.z, player.x, player.z) <= R + m.cfg.radius) hitMob(m, S.atk * ULT_DEF.mult, { kind: 'ult', forceCrit: true, knock: ULT_DEF.knock, element: 'holy' });
    });
    toast(icoSvg('lantern') + ' ' + ULT_DEF.castName + ' — 여신의 등불이 적들을 태운다!');
    syncSkillHud(); A1.updateHud();
    return true;
  }

  /* 물약 1탭 복용 */
  function usePotion(kind) {
    if ((S.potions[kind] || 0) <= 0) { toast(kind === 'hp' ? '생명력 물약이 없다' : '마나 물약이 없다'); return; }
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
    sfx('potion');
    A1.updateHud();
    if (A1.bagOpen) renderBag();
  }
  A1.usePotion = usePotion;

  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-27 (#26) — 자동사냥 AUTO + 주력 스킬 자동 시전 (확정 규칙)
   *  · 기본 OFF. AUTO 토글 ON →
   *      ① 가까운 적(활성 존 · 22m) 자동 추적 → 무기 사거리 안에서 기본 공격
   *      ② 주력 스킬(9~11시 · skill1 → skill2 순): 쿨타임 종료 & MP ≥ 20% 이면 자동 시전 (부족 시 기본 공격으로 MP 절약)
   *      ③ 필살기(12시): 기본 자동 OFF · 옵션(AUTO.autoUlt) ON 일 때만 발동
   *      ④ HP < 35% → 회복 물약 자동 사용
   *      ⑤ 조이스틱/스틱 터치·이동 키 입력 시 수동 우선(자동 이동·시전 정지)
   *      ⑥ 마을·실내·야영지 안전지대에서는 자동 정지
   * ══════════════════════════════════════════════════════════════════════════ */
  var AUTO = {
    enabled: false, autoUlt: false,
    state: 'off', reason: 'off',
    manualT: 0, mpSkillMin: 0.20, hpPotionMax: 0.35, potionReadyAt: 0,
    searchR: 22.0, meleeStopPad: 0.28, rangedMin: 2.0,
    targetId: null, targetDist: null, targetType: null,
    casts: { basic: 0, skill1: 0, skill2: 0, ult: 0, potion: 0 },
    last: null, lastAt: 0, enabledAt: 0, steps: 0, manualBlocks: 0, safeBlocks: 0
  };
  function autoSafeZoneNow() {
    if (A1.mode === 'outdoor' || A1.mode === 'inn' || A1.mode === 'well' || A1.mode === 'indoor' || A1.mode === 'chief') return true;   /* 마을·실내 = 안전지대 자동 정지 */
    if (A1.mode === 'east') return eastSafeNow(player.x, player.z);
    if (A1.mode === 'dungeon') return false;
    return true;
  }
  function autoSyncHud() {
    var h = hudApi(); if (h && h.setAutoHunt) h.setAutoHunt({ enabled: AUTO.enabled, active: AUTO.state === 'hunting', state: AUTO.state, reason: AUTO.reason, autoUlt: AUTO.autoUlt });
  }
  function autoSetState(st, reason) { AUTO.state = st; AUTO.reason = reason || st; }
  function setAutoHunt(on) {
    on = !!on;
    if (AUTO.enabled === on) { autoSyncHud(); return AUTO.enabled; }
    AUTO.enabled = on;
    AUTO.manualT = 0; AUTO.targetId = null; AUTO.targetDist = null;
    if (on) { AUTO.enabledAt = nowMs(); AUTO.last = { event: 'on', at: nowMs() }; toast(icoSvg('sword') + ' 자동사냥 AUTO 켜짐 — 가까운 적을 사냥한다'); }
    else { autoSetState('off', 'off'); AUTO.last = { event: 'off', at: nowMs() }; toast(icoSvg('sword') + ' 자동사냥 AUTO 꺼짐'); }
    autoSyncHud();
    return AUTO.enabled;
  }
  function toggleAutoHunt(force) { return setAutoHunt(force == null ? !AUTO.enabled : !!force); }
  function setAutoUlt(on) { AUTO.autoUlt = !!on; autoSyncHud(); toast(icoSvg('lantern') + ' 필살기(12시) 자동 발동 ' + (AUTO.autoUlt ? '켜짐' : '꺼짐')); return AUTO.autoUlt; }
  A1.setAutoHunt = setAutoHunt;
  A1.toggleAutoHunt = toggleAutoHunt;
  A1.setAutoUlt = setAutoUlt;

  function autoSkillInRange(def, d) {
    if (!def) return false;
    if (def.kind === 'aoe' || def.kind === 'ring') return d <= (def.r || 3.2) + 0.5;
    if (def.kind === 'arc') return d <= (def.range || 2.6) + 0.3;
    if (def.kind === 'line') return d <= (def.range || 5.4) + 0.2;
    if (def.kind === 'dash') return d <= (def.dist || 2.8) + (def.range || 2.9) - 0.3;
    if (def.kind === 'meteor' || def.kind === 'rain') return d <= (def.range || 9.0) - 0.5;
    if (def.kind === 'proj' || def.kind === 'multi') return d <= 16.0;
    return false;
  }
  /* 한 프레임 자동사냥 정책 실행 — 반환: 카메라 기준 이동 입력 {x, y} 또는 null(이동 안 함) */
  function autoHuntStep(dt) {
    AUTO.steps++;
    if (!AUTO.enabled) { autoSetState('off', 'off'); autoSyncHud(); return null; }
    if (S.dead) { autoSetState('dead', 'dead'); autoSyncHud(); return null; }
    if (EXT.travel && EXT.travel.busy) { autoSetState('travel', 'travel'); autoSyncHud(); return null; }
    if (autoSafeZoneNow()) { AUTO.safeBlocks++; autoSetState('paused', 'safe-zone'); AUTO.targetId = null; AUTO.targetDist = null; autoSyncHud(); return null; }
    /* ⑤ 수동 입력 우선 — 조이스틱 터치(onHudJoystick) · 이동 키(WASD/방향키) */
    var movingKey = !!(keys['KeyW'] || keys['KeyA'] || keys['KeyS'] || keys['KeyD'] || keys['ArrowUp'] || keys['ArrowDown'] || keys['ArrowLeft'] || keys['ArrowRight']);
    if (movingKey) AUTO.manualT = Math.max(AUTO.manualT, 0.5);
    if (AUTO.manualT > 0) { AUTO.manualT = Math.max(0, AUTO.manualT - dt); AUTO.manualBlocks++; autoSetState('manual', 'manual-input'); autoSyncHud(); return null; }
    var tnow = nowMs();
    /* ④ HP < 35% → 회복 물약 자동 사용 (재사용 1.5초) */
    if (S.maxHp > 0 && S.hp < S.maxHp * AUTO.hpPotionMax && (S.potions.hp || 0) > 0 && tnow >= AUTO.potionReadyAt) {
      AUTO.potionReadyAt = tnow + 1500;
      var hpBefore = S.hp; usePotion('hp'); AUTO.casts.potion++; AUTO.last = { event: 'potion', hpBefore: Math.round(hpBefore), hpAfter: Math.round(S.hp), at: tnow };
    }
    /* ① 가까운 적 탐색 — 활성 존 · 복귀 중(무적) 제외 */
    var cand = nearestAutoTarget(AUTO.searchR);
    if (!cand) { AUTO.targetId = null; AUTO.targetDist = null; AUTO.targetType = null; autoSetState('searching', 'no-target'); autoSyncHud(); return null; }
    var m = cand.m, d = cand.d;
    AUTO.targetId = m.aiId; AUTO.targetDist = Math.round(d * 100) / 100; AUTO.targetType = m.enemyType || m.type;
    var spec = weaponAtkSpec(false);
    var reach = spec.range;                                  /* 판정 사거리 (근접 2.2~3.4m · 원거리 11~14m) */
    var stopDist = spec.ranged ? Math.max(AUTO.rangedMin, reach * 0.8) : Math.max(0.9, reach - AUTO.meleeStopPad);
    var inRange = d <= stopDist;
    if (inRange) {
      /* ② 주력 스킬(9~11시) — 쿨타임 종료 & MP ≥ 20% 자동 시전 */
      var mpPct = S.maxMp > 0 ? (S.mp / S.maxMp) : 0;
      for (var n = 1; n <= 2; n++) {
        var def = skillDef(n);
        if (!def || skillLockReason(n)) continue;
        var cdKey = n === 1 ? 'skill1Cd' : 'skill2Cd';
        if (player[cdKey] > 0) continue;
        if (S.mp < def.mp) continue;
        if (mpPct < AUTO.mpSkillMin - 1e-9) continue;
        if (!autoSkillInRange(def, d)) continue;
        if (pressSkill(n)) {
          AUTO.casts[n === 1 ? 'skill1' : 'skill2']++;
          AUTO.last = { event: 'skill' + n, id: def.id, mp: Math.round(S.mp), mpPct: Math.round(mpPct * 100) / 100, targetId: m.aiId, at: tnow };
          autoSetState('hunting', 'cast-skill' + n); autoSyncHud();
          return null;
        }
      }
      /* ③ 필살기(12시) — 기본 자동 OFF · 옵션 ON 일 때만 */
      if (AUTO.autoUlt && S.unlocked.ult && S.relic && S.ultGauge >= HF.gauge.max && d <= ULT_DEF.radius) {
        if (castUlt()) { AUTO.casts.ult++; AUTO.last = { event: 'ult', targetId: m.aiId, at: tnow }; autoSetState('hunting', 'cast-ult'); autoSyncHud(); return null; }
      }
      /* ① 기본 공격 */
      if (player.atkCd <= 0) {
        doAttack(false, 'auto');
        AUTO.casts.basic++;
        AUTO.last = { event: 'basic', targetId: m.aiId, dist: AUTO.targetDist, at: tnow };
      }
      autoSetState('hunting', 'in-range'); autoSyncHud();
      return null;
    }
    /* ① 추적 이동 — 카메라 기준 입력의 역변환 (updatePlayer 의 mx/mz 식과 1:1) */
    var dx = m.group.position.x - player.x, dz = m.group.position.z - player.z;
    var dl = Math.sqrt(dx * dx + dz * dz) || 0.001;
    var ux = dx / dl, uz = dz / dl;
    if (spec.ranged && d < AUTO.rangedMin) { ux = -ux; uz = -uz; }   /* 원거리 — 너무 붙으면 살짝 물러선다 */
    var ix = ux * Math.cos(camYaw) - uz * Math.sin(camYaw);
    var iy = ux * Math.sin(camYaw) + uz * Math.cos(camYaw);
    autoSetState('hunting', 'approach'); autoSyncHud();
    return { x: ix, y: iy };
  }
  A1.autoHuntState = function () {
    return {
      enabled: AUTO.enabled, autoUlt: AUTO.autoUlt, state: AUTO.state, reason: AUTO.reason,
      active: AUTO.state === 'hunting',
      targetId: AUTO.targetId, targetDist: AUTO.targetDist, targetType: AUTO.targetType,
      mpSkillMinPct: Math.round(AUTO.mpSkillMin * 100), hpPotionMaxPct: Math.round(AUTO.hpPotionMax * 100),
      searchR: AUTO.searchR, manualT: Math.round(AUTO.manualT * 100) / 100,
      casts: JSON.parse(JSON.stringify(AUTO.casts)), last: AUTO.last, lastAt: AUTO.lastAt,
      steps: AUTO.steps, manualBlocks: AUTO.manualBlocks, safeBlocks: AUTO.safeBlocks,
      ultAutoDefault: false, hudAutoHunt: (hudApi() && hudApi().getAutoHunt) ? hudApi().getAutoHunt() : null
    };
  };

  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-27 (#24/#28) — glb_toolkit v2.4.0 attachWeaponFX() 본편 무기 소켓(DEF-hand.R) 실연결
   *  · 장착 무기 등급(영웅 이상 약하게 ON · 세트·전설·유니크·신화 상시 발광/불꽃) + 5속성(flame·frost·lightning·holy·venom)
   *  · 무기 FX 는 무기 자체 레이어만 — 캐릭터 오라(별도)와 섞지 않는다
   *  · 공격·스킬 순간 setBoost(0→1) 고조 · 일반~희귀(및 유품 1~3단계)는 OFF
   * ══════════════════════════════════════════════════════════════════════════ */
  var WFX = { fx: null, root: null, sig: '', rarity: null, element: null, type: null, active: false, boost: 0, setBoostAt: 0, attaches: 0, detaches: 0, updates: 0, error: null, last: null };
  function weaponFxRarityFor(it) {
    if (!it) return 'common';
    if (it.kind === 'heirloom') {
      var st = (S.heirloom && S.heirloom.stage) || it.stage || 1;
      /* 유품: 1~3단계 무광 · 4단계(등불을 품은 성검) 황금 · 5단계(여명의 대성검) 주황 화염 */
      return st >= 5 ? 'unique' : (st >= 4 ? 'legendary' : (st >= 3 ? 'rare' : 'common'));
    }
    return rarityKey(it.rarity);
  }
  function weaponFxElementFor(it) {
    if (!it) return 'flame';
    if (it.element) return String(it.element);
    if (it.kind === 'heirloom') { var st = (S.heirloom && S.heirloom.stage) || it.stage || 1; return st >= 5 ? 'flame' : 'holy'; }
    var hint = [it.name, it.tagline, it.desc, it.glb].concat((it.opt || []).map(function (o) { return o.n + ' ' + o.d; })).join(' ');
    var rules = [
      ['frost', /(서리|빙결|얼음|냉기|frost|ice |snow)/],
      ['lightning', /(뇌전|번개|전기|전격|lightning|thunder|storm)/],
      ['holy', /(신성|성광|천상|성스|holy|sacred|divine|radiant)/],
      ['venom', /(독기|맹독|암흑|저주|venom|poison|shadow|dark)/],
      ['flame', /(화염|불꽃|불길|용암|화덕|flame|fire|ember)/]
    ];
    for (var i = 0; i < rules.length; i++) if (rules[i][1].test(hint)) return rules[i][0];
    return 'flame';
  }
  function detachWeaponFX() {
    if (WFX.fx) { try { if (WFX.fx.dispose) WFX.fx.dispose(); } catch (e) {} WFX.detaches++; }
    WFX.fx = null; WFX.root = null; WFX.sig = ''; WFX.rarity = null; WFX.element = null; WFX.type = null; WFX.active = false; WFX.boost = 0; WFX.setBoostAt = 0;
  }
  function refreshWeaponFX(force) {
    var rig = player.heroRig;
    var Wm = wired();
    var mod = Wm && Wm.weaponFX;
    var eqW = S.equipped.weapon;
    if (!rig || !rig.ready || !mod || !mod.attachWeaponFX || !rig.weaponRoot) return WFX.active;
    var root = null; try { root = rig.weaponRoot(); } catch (e) { root = null; }
    if (!eqW || !root) { if (WFX.fx) detachWeaponFX(); return false; }
    var rarity = weaponFxRarityFor(eqW);
    var element = weaponFxElementFor(eqW);
    var sig = [S.classId, eqW.id || eqW.name || '', eqW.kind || '', (S.heirloom && S.heirloom.stage) || 0, rarity, element].join('|');
    if (!force && WFX.fx && WFX.root === root && WFX.sig === sig) return WFX.active;
    if (WFX.fx) detachWeaponFX();
    try {
      var fx = mod.attachWeaponFX(root, { rarity: rarity, element: element, type: 'auto', hint: [eqW.glb, eqW.name].join(' '), time: rafT });
      WFX.fx = fx; WFX.root = root; WFX.sig = sig; WFX.rarity = rarity; WFX.element = element; WFX.attaches++;
      try {
        var snap = fx.getFX ? fx.getFX() : null;
        WFX.type = snap ? snap.type : null; WFX.active = !!(snap && snap.active);
        WFX.last = snap ? { type: snap.type, typeSource: snap.typeSource, rarity: snap.rarity, element: snap.element, active: snap.active, layers: snap.layers, drawCalls: snap.drawCallsEstimate } : null;
      } catch (e2) {}
      WFX.error = null;
    } catch (e) { WFX.error = String((e && e.message) || e); WFX.fx = null; WFX.active = false; }
    return WFX.active;
  }
  function updateWeaponFX(dt) {
    if (!player.heroRig || !player.heroRig.ready) return;
    refreshWeaponFX(false);
    if (!WFX.fx) return;
    /* 공격·스킬 순간 고조(setBoost 0→1) — 평타 스윙 · 강공격 윈드업 · 스킬 지연 판정 중 */
    var hot = (player.swingT > 0 || player.heavyWindupT > 0 || player.pendingHits.length > 0) ? 1 : 0;
    WFX.boost += (hot - WFX.boost) * Math.min(1, dt * 10);
    try {
      if (Math.abs(WFX.boost - WFX.setBoostAt) > 0.02 || (WFX.boost === 0 && WFX.setBoostAt !== 0)) { WFX.setBoostAt = WFX.boost; WFX.fx.setBoost(WFX.boost); }
      WFX.fx.update(dt);
      WFX.updates++;
      var snap = WFX.fx.getFX ? WFX.fx.getFX() : null;
      WFX.active = !!(snap && snap.active);
    } catch (e) { WFX.error = String((e && e.message) || e); }
  }
  A1.weaponFxState = function () {
    var snap = null;
    try { snap = (WFX.fx && WFX.fx.getFX) ? WFX.fx.getFX() : null; } catch (e) {}
    var w = S.equipped.weapon;
    return {
      wired: !!(wired() && wired().weaponFX), attached: !!WFX.fx, active: WFX.active,
      rarity: WFX.rarity, element: WFX.element, type: snap ? snap.type : WFX.type, typeSource: snap ? snap.typeSource : null,
      rarityName: snap ? snap.rarityName : null, elementName: snap ? snap.elementName : null,
      colors: snap ? snap.colors : null, boost: snap ? Math.round(snap.boost * 100) / 100 : Math.round(WFX.boost * 100) / 100,
      layers: snap ? snap.layers : null, drawCalls: snap ? snap.drawCallsEstimate : null, shader: snap ? snap.shader : null,
      attaches: WFX.attaches, detaches: WFX.detaches, updates: WFX.updates, sig: WFX.sig, error: WFX.error, last: WFX.last,
      weaponId: w ? w.id : null, weaponName: w ? w.name : null, weaponRarity: w ? w.rarity : null,
      rootBone: (player.heroRig && player.heroRig.weaponRootInfo) ? ((player.heroRig.weaponRootInfo() || {}).parent || null) : null
    };
  };

  A1.pressAttack = function (type) {
    if (type === 'heavy') doAttack(true, 'button:heavy');
    else doAttack(false, 'button:attack');
  };
  A1.attackStats = function () {
    return { attempts: ATK.attempts, fired: ATK.fired, bySource: Object.assign({}, ATK.bySource), firedBySource: Object.assign({}, ATK.firedBySource), last: ATK.last ? Object.assign({}, ATK.last) : null, log: ATK.log.slice(-40) };
  };
  A1.qaResetAttackStats = function () { ATK.attempts = 0; ATK.fired = 0; ATK.bySource = {}; ATK.firedBySource = {}; ATK.last = null; ATK.log.length = 0; return true; };
  A1.pressDodge = function () { doDodge(); };
  A1.interactNow = function () { doInteract(); };
  A1.setMoveVector = function (x, y) { moveVec.x = clamp(x, -1, 1); moveVec.y = clamp(y, -1, 1); };
  /* QA용: 가장 가까운 산 몬스터를 바라보게 정렬 */
  A1.aimNearest = function () {
    var best = null, bd = 1e9;
    mobs.forEach(function (m) {
      if (m.state === 'dead' || !mobInActiveZone(m)) return;
      var d = dist(m.group.position.x, m.group.position.z, player.x, player.z);
      if (d < bd) { bd = d; best = m; }
    });
    if (best) player.yaw = Math.atan2(best.group.position.x - player.x, best.group.position.z - player.z);
    return best ? Math.round(bd * 100) / 100 : null;
  };

  function doDodge() {
    if (S.dead || player.dodgeCd > 0) return;
    if (player.mounted) { mountCharge(); return; }   /* 탑승 중에는 회피 버튼 = 질주 돌진(210%) */
    player.combatT = 1.2;
    var c = CFG.CLASSES[S.classId];
    player.dodgeCd = c.dodge.cd;
    player.dodgeT = c.dodge.dur;
    player.iframeT = c.dodge.iframes;
    player.dodgeDx = player.moveDx || Math.sin(player.yaw);
    player.dodgeDz = player.moveDz || Math.cos(player.yaw);
    sfx('dodge');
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
    if (typeof WPS !== 'undefined' && WPS.open) { closeWaypointUI(); return; }
    if (S.dead || FLASH.active || A1.bagOpen || LETTER_POP.open || WAKE.active || CHEST_CINE.active || NPC_TALK.open || SKILLBOOK_POP.open || RELIC_POP.open || NOTE_POP.open || ORDER_POP.open || CHIEF_MEET.active || A1.ardenGateOpen) return;
    if (isNewZoneMode(A1.mode)) { zoneInteract(); return; }
    if (A1.mode === 'indoor') {
      var tgt = WORLD.indoorTarget(player.x, player.z, INDOOR_STATE.chestDone);
      if (!tgt) { var dki = dogKit(); if (dki && dki.indoorTarget(player.x, player.z)) { dki.openCook('cabin'); return; } }   /* #60 오두막 벽난로 */
      if (tgt === 'chest') interactChest();
      else if (tgt === 'door') { doorFadeGo('cabin-out'); }
      return;
    }
    if (A1.mode === 'chief') { chiefInteract(); return; }
    outdoorInteract();
  }

  /* ------------------------------------------------------ 플로팅 조이스틱 — HUD v3(act1_hud_v3.js) 단일 핸들러
   *  구 touchstart/mousedown 조이스틱 핸들러는 비활성(제거). HUD v3 의 onJoystick → A1.onHudJoystick → moveVec 으로 일원화.
   *  아래 A1.joy* 는 QA·디버그 계약을 HUD v3 상태 그대로 제공한다. */
  var JOYSTAT = { returns: 0, wasActive: false };
  A1.onHudJoystick = function (v) {
    var active = !!(v && v.active);
    if (active) AUTO.manualT = Math.max(AUTO.manualT, 1.4);   /* #26 조이스틱/스틱 터치 → 수동 우선 */
    if (JOYSTAT.wasActive && !active) {
      JOYSTAT.returns++;
      /* 손을 떼면 투명해진 베이스를 좌하단 홈으로 되돌린다 (hud.layout 이 비활성 조이스틱을 홈에 배치) */
      var hj = hudApi(); if (hj) hj.layout();
    }
    JOYSTAT.wasActive = active;
    if (active) { moveVec.x = clamp(v.x || 0, -1, 1); moveVec.y = clamp(v.y || 0, -1, 1); }
    else { moveVec.x = 0; moveVec.y = 0; }
  };
  A1.joyEngage = function (x, y, id) { var h = hudApi(); return h ? h.joyEngage(x, y, id) : false; };
  A1.joyMove = function (x, y) { var h = hudApi(); if (h) h.joyMove(x, y); };
  A1.joyRelease = function () { var h = hudApi(); if (h) h.joyRelease(); };
  A1.joyInfo = function () {
    var h = hudApi();
    if (!h) return { mode: 'floating', active: false, origin: { x: 0, y: 0 }, lastOrigin: null, dx: 0, dy: 0, dist: 0, vec: { x: 0, y: 0 }, len: 0, moveVec: { x: moveVec.x, y: moveVec.y }, deadzone: 0.12, travel: 0, engages: 0, releases: 0, returns: 0, floatingClass: false, returningClass: false, rect: null, home: null, stick: null };
    var js = h.joyState(); var m = h.getMetrics() || {};
    var st = el('a1Stick'); var r = st ? st.getBoundingClientRect() : null;
    var travel = m.joyTravel || 0;
    var dist = Math.min(travel, Math.sqrt(js.dx * js.dx + js.dy * js.dy));
    var safe = m.safe || { left: 0, bottom: 0 };
    var home = { x: Math.round(safe.left + 14 + (m.joyBase || 0) / 2), y: Math.round((m.vh || window.innerHeight) - safe.bottom - 14 - (m.joyBase || 0) / 2) };
    return {
      mode: 'floating', active: !!js.active, origin: js.origin || { x: 0, y: 0 }, lastOrigin: js.origin || null,
      dx: js.dx, dy: js.dy, dist: Math.round(dist * 10) / 10,
      vec: js.vec, len: Math.round((js.len || 0) * 100) / 100,
      moveVec: { x: Math.round(moveVec.x * 1000) / 1000, y: Math.round(moveVec.y * 1000) / 1000 },
      deadzone: 0.12, travel: travel, engages: js.engages || 0, releases: js.releases || 0, returns: JOYSTAT.returns,
      floatingClass: !!js.floating, returningClass: false,
      rect: r ? { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2), w: Math.round(r.width), left: Math.round(r.left), top: Math.round(r.top) } : null,
      home: home, stick: st ? { left: st.style.left, top: st.style.top } : null
    };
  };

  /* ------------------------------------------------------ 입력 바인딩 */
  function bindInput(canvas) {
    /* #47 — 마지막 터치 입력 시각(터치 합성 마우스 이벤트 차단용) */
    var lastTouchInputAt = -1e9;
    window.addEventListener('pointerdown', function (e) { if (e.pointerType && e.pointerType !== 'mouse') lastTouchInputAt = performance.now(); }, true);
    window.addEventListener('touchstart', function () { lastTouchInputAt = performance.now(); }, { capture: true, passive: true });
    window.addEventListener('keydown', function (e) {
      /* ① 침대 기상 클로즈업 — 아무 키나 누르면 바로 스킵 */
      if (WAKE.active) { skipWake('key'); e.preventDefault(); return; }
      /* #80 촌장 3D 클로즈업 대사창 — Enter/Space/E 다음 대사 · Esc 건너뛰기 */
      if (CHIEF_MEET.active) {
        if (e.code === 'Escape') { chiefDlgSkip(); e.preventDefault(); return; }
        if (e.code === 'Enter' || e.code === 'Space' || (e.code === 'KeyE' && !e.repeat)) { chiefDlgAdvance('key'); e.preventDefault(); }
        return;
      }
      /* #74 캐릭터 창 v3 가 열려 있으면 Esc 닫기만 — 이동·공격 입력 잠금 */
      if (A1.charWinOpen) {
        if (e.code === 'Escape') { if (A1.closeCharWin) A1.closeCharWin(); e.preventDefault(); }
        return;
      }
      if (LETTER_POP.open) {
        if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'Space') { closeLetterPopup(true); e.preventDefault(); }
        return;
      }
      if (FLASH.active) {
        if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') { finishFlashback(true); e.preventDefault(); }
        return;
      }
      /* 2026-12-26 — NPC 대화창이 열려 있으면 E · Esc · Enter 로 닫기만 한다(이동·공격 입력 잠금) */
      if (NPC_TALK.open) {
        if ((e.code === 'Escape' || e.code === 'Enter' || (e.code === 'KeyE' && !e.repeat))) { closeNpcTalk(); e.preventDefault(); }
        return;
      }
      if (ORDER_POP.open) {
        if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space' || (e.code === 'KeyE' && !e.repeat)) { closeOrderPopup(); e.preventDefault(); }
        return;
      }
      /* #65 이동 포탈 창이 열려 있으면 Esc · Enter · E 로 닫기만 한다 */
      if (WPS.open) {
        if (e.code === 'Escape' || e.code === 'Enter' || (e.code === 'KeyE' && !e.repeat)) { closeWaypointUI(); e.preventDefault(); }
        return;
      }
      /* 2026-12-28 — 성문 경비병 대화(1→2막 연결)가 열려 있으면 Esc · Enter · E 로 닫기만 */
      if (A1.ardenGateOpen) {
        if (e.code === 'Escape' || e.code === 'Enter' || (e.code === 'KeyE' && !e.repeat)) { ardenGateClose(); e.preventDefault(); }
        return;
      }
      keys[e.code] = true;
      if (e.code === 'Space') { doAttack(false, 'key:Space'); e.preventDefault(); }
      if (e.code === 'KeyQ') { doAttack(true, 'key:Q'); e.preventDefault(); }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { if (player.mounted) mountCharge(); else doDodge(); }
      if (e.code === 'KeyH' && !e.repeat) { mountToggle(); e.preventDefault(); }
      if (e.code === 'KeyE') doInteract();
      if (e.code === 'KeyP') { portalSummon(); e.preventDefault(); }
      if (e.code === 'Digit1') usePotion('hp');
      if (e.code === 'Digit2') usePotion('mp');
      if (e.code.indexOf('Arrow') === 0) e.preventDefault();
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });

    /* 데스크톱 클릭 공격(조준) — 기상 클로즈업 중이면 클릭으로 스킵 */
    canvas.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      if (WAKE.active) { skipWake('click'); return; }
      /* #47 (2026-12-28) — 의도치 않은 공격 차단:
       *  ① 터치 기기가 합성한 호환 mousedown(고스트 클릭) — sourceCapabilities.firesTouchEvents 또는 최근 1.2초 내 터치 입력
       *  ② 조이스틱/키보드로 이동 중인데 캔버스가 눌린 경우 — 순수 이동은 공격을 발동하지 않는다 */
      if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
      if (performance.now() - lastTouchInputAt < 1200) return;
      if (Math.abs(moveVec.x) > 0.08 || Math.abs(moveVec.y) > 0.08) return;
      if (EXT.travel.busy) return;
      pointerNdc = { x: (e.clientX / window.innerWidth) * 2 - 1, y: -(e.clientY / window.innerHeight) * 2 + 1 };
      doAttack(false, 'mouse:canvas');
    });
    window.addEventListener('wheel', function (e) {
      if (!isOutdoorLike(A1.mode)) return;
      /* 마우스 휠 줌 — 현재 시점(백뷰 4~6.4 · 쿼터뷰 7~16 · 전체뷰 18~30 / 실내는 클램프) 범위 안에서 */
      var sp = camViewSpec(A1.mode);
      camDist = clamp(camDist * (e.deltaY > 0 ? 1.07 : 0.935), sp.min, sp.max);
    }, { passive: true });

    /* 모바일 플로팅 조이스틱 · 엄지 버튼 · 상단 메뉴 4종 · 1줄 퀘스트 스트립 클릭은
     * HUD v3(act1_hud_v3.js) mountHudV3 콜백으로 일원화 — 여기서는 구 핸들러를 재바인딩하지 않는다.
     * (퀘스트 선택 패널의 탭·[추적] 행과 강화 버튼만 이쪽에서 바인딩) */
    el('a1Upgrade').addEventListener('click', doUpgrade);
    var qtabMain = el('a1TabMain'), qtabSub = el('a1TabSub');
    if (qtabMain) qtabMain.addEventListener('click', function (e) { if (e) e.stopPropagation(); setQuestTab('main'); });
    if (qtabSub) qtabSub.addEventListener('click', function (e) { if (e) e.stopPropagation(); setQuestTab('sub'); });
    var qlist = el('a1QList');
    if (qlist) qlist.addEventListener('click', function (e) {
      var row = (e.target && e.target.closest) ? e.target.closest('.a1-q') : null;
      if (!row) return;
      if (trackQuest(row.getAttribute('data-q'))) toggleQuests(false);
    });
    /* 모바일: 기상 클로즈업 중 화면 탭 → 스킵 (HUD v3 포인터 조이스틱과 별개로 한 번만) */
    window.addEventListener('pointerdown', function () { if (WAKE.active) skipWake('tap'); }, true);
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
    /* 부트 로딩(실제 Mixamo 주인공 대기) 동안에는 침대 위 누운 자세를 그대로 둔다 — 충돌 밀어내기·상호작용 판정 금지(2026-12-26) */
    if (BOOTWAIT.active) return;
    /* #75 문 자동 출입 페이드 중에는 이동잠금 */
    if (DOOR_AUTO.fade.active) { updateHeroRig(dt, false); return; }
    /* #88⑤ 2026-12-29 — 우상단 메뉴·퀘스트·스킬창·전체지도가 열려 있으면 플레이어 이동·공격 입력을 멈춘다(터치 관통으로 문에 빨려 들어감 방지) */
    if (hudModalBlockingNow()) { updateHeroRig(dt, false); return; }
    /* ①② 오프닝 컷신 중에는 조작 대신 연출 타임라인만 진행한다 */
    if (WAKE.active) { advanceWake(dt); if (WAKE.active) updateHeroRig(dt, false); return; }
    if (CHEST_CINE.active) { advanceChestCinema(dt); updateHeroRig(dt, false); return; }
    /* #80 촌장집 3D 클로즈업 대사 컷신 — 조작을 잠그고 연출 타임라인만 진행 */
    if (CHIEF_MEET.active) { advanceChiefMeet(dt); if (CHIEF_MEET.active) updateHeroRig(dt, false); return; }
    /* #55·#56 정찰대장 등장씬(3.5초) 동안 조작을 잠근다 */
    if (A1.mode === 'east' && EXT.east.bossIntroActive) { updateHeroRig(dt, false); return; }
    var c = CFG.CLASSES[S.classId];
    /* 쿨타임 */
    player.atkCd = Math.max(0, player.atkCd - dt);
    player.heavyCd = Math.max(0, player.heavyCd - dt);
    player.dodgeCd = Math.max(0, player.dodgeCd - dt);
    player.skill1Cd = Math.max(0, player.skill1Cd - dt);
    player.skill2Cd = Math.max(0, player.skill2Cd - dt);
    player.iframeT = Math.max(0, player.iframeT - dt);
    player.hitT = Math.max(0, player.hitT - dt);
    player.combatT = Math.max(0, player.combatT - dt);
    /* PR #843-3 군마 상태·속도 프레임 갱신(호루라기 도착 · 탑승 속도 175% / 질주 210%) */
    updateMountFrame(dt);
    /* 마력 재생 */
    player.regenT += dt;
    if (player.regenT > 1) { player.regenT = 0; S.mp = Math.min(S.maxMp, S.mp + c.mpRegen); A1.updateHud(); }

    if (S.dead) {
      S.deadT -= dt;
      player.group.rotation.z = Math.min(1.55, player.group.rotation.z + dt * 3);
      if (S.deadT <= 0) {
        /* #5 가벼운 사망 · 부활(save_and_respawn.js) — 최근 모닥불/오두막 체크포인트에서 HP/MP 풀 회복 · 장비/유품/골드 손실 0 */
        S.dead = false; S.hp = S.maxHp; S.mp = S.maxMp;
        player.group.rotation.z = 0;
        if (player.heroRig && player.heroRig.ready) player.heroRig.releaseOneShot();
        finishRespawn();
      }
      return;
    }

    var autoMove = autoHuntStep(dt);   /* #26 자동사냥 AUTO — 이동·기본 공격·주력 스킬 자동 시전 */
    var inp = readMoveInput();
    if (autoMove && inp.len <= 0.08) inp = { x: autoMove.x, y: autoMove.y, len: 1 };
    var moving = inp.len > 0.08;
    var p0x = player.x, p0z = player.z;
    var gaitSpeed = 0;   /* 이번 프레임 보행 의도 속도(m/s) — Mixamo 걷기/달리기 timeScale 동기화 입력 */

    if (player.dodgeT > 0) {
      player.dodgeT -= dt;
      var dd = c.dodge.dist / c.dodge.dur * dt;
      player.x += player.dodgeDx * dd;
      player.z += player.dodgeDz * dd;
      player.velX = 0; player.velZ = 0;
    } else if (MOUNT_UI.chargeT > 0) {
      /* 질주 돌진(210% · 7.14m/s) — 0.45초 직진 + 닿은 몹 1회 넉백·기절 */
      MOUNT_UI.chargeT -= dt;
      var csp = S.speed * dt;
      gaitSpeed = S.speed;
      player.velX = 0; player.velZ = 0;
      player.x += MOUNT_UI.chargeDx * csp; player.z += MOUNT_UI.chargeDz * csp;
      player.yaw = Math.atan2(MOUNT_UI.chargeDx, MOUNT_UI.chargeDz);
      player.walkT += dt * 16;
      var Wm = wired();
      if (Wm && Wm.mount && Wm.mount.resolveChargeHit) {
        for (var ci = 0; ci < mobs.length; ci++) {
          var cm = mobs[ci];
          if (cm.state === 'dead' || !mobInActiveZone(cm)) continue;
          var cd2 = dist(player.x, player.z, cm.group.position.x, cm.group.position.z);
          if (cd2 > 2.6) continue;
          var chres = Wm.mount.resolveChargeHit(cm.aiId || cm.type, cd2);
          if (chres && chres.hit) {
            cm.group.position.x += MOUNT_UI.chargeDx * 3.2; cm.group.position.z += MOUNT_UI.chargeDz * 3.2;
            if (AI_CTL && cm.aiId) { var ce = AI_CTL.enemies.get(cm.aiId); if (ce) { ce.x = cm.group.position.x; ce.z = cm.group.position.z; ce.nextAttackAt = (AI_CTL.getState ? AI_CTL.getState().now : 0) + 700; } }
            cm.stunT = Math.max(cm.stunT || 0, (chres.stunMs || 700) / 1000);
            hitMob(cm, S.atk * 1.45, { kind: 'heavy', knock: 2.2 });
          }
        }
      }
    } else if (moving) {
      /* 카메라 기준 이동(야외) / 고정 축(실내) */
      var mx, mz;
      if (isOutdoorLike(A1.mode)) {
        mx = inp.x * Math.cos(camYaw) + inp.y * Math.sin(camYaw);
        mz = -inp.x * Math.sin(camYaw) + inp.y * Math.cos(camYaw);
      } else {
        mx = inp.x; mz = inp.y;
      }
      /* #88-f 이동 무게감 (2026-12-29 박지훈 님 "뭔가 이동도 가벼워") — 즉시 최고 속도가 아니라 가속/감속 관성으로 붙고 멈춘다
       *  · 가속 30 m/s²(최고 속도까지 약 0.15초) · 감속 26 m/s²(손을 떼면 약 0.18초에 걸쳐 미끄러지며 섬) · 방향 전환도 좌우는 잠시 미끄러진다
       *  · gaitSpeed = 실제 속도 → Mixamo 걷기/달리기 timeScale 자연 감속 동기 */
      var il = inp.len || 1;
      var tvx = mx / il * S.speed * inp.len, tvz = mz / il * S.speed * inp.len;
      player.velX = player.velX || 0; player.velZ = player.velZ || 0;
      var accel = (player.mounted ? 24 : 30);
      var ax = tvx - player.velX, azv = tvz - player.velZ, al = Math.sqrt(ax * ax + azv * azv);
      var maxAS = accel * dt;
      if (al > maxAS && al > 1e-6) { ax *= maxAS / al; azv *= maxAS / al; }
      player.velX += ax; player.velZ += azv;
      var vsp = Math.sqrt(player.velX * player.velX + player.velZ * player.velZ);
      if (vsp > 0.02) {
        player.x += player.velX * dt; player.z += player.velZ * dt;
        player.moveDx = player.velX / vsp; player.moveDz = player.velZ / vsp;
      } else { player.moveDx = mx / il; player.moveDz = mz / il; }
      player.yaw = Math.atan2(mx, mz);
      gaitSpeed = vsp;
      player.walkT += dt * (5.5 + 3.5 * Math.min(1, vsp / Math.max(0.1, S.speed)));
    } else {
      /* #88-f 관성 감속 — 입력을 놓으면 남은 속도가 줄며 부드럽게 멈춘다(끝에서 약간 미끄러짐) */
      player.velX = player.velX || 0; player.velZ = player.velZ || 0;
      var dsp = Math.sqrt(player.velX * player.velX + player.velZ * player.velZ);
      if (dsp > 0.02) {
        var nd = Math.max(0, dsp - 26 * dt);
        var dsc = nd / dsp;
        player.velX *= dsc; player.velZ *= dsc;
        player.x += player.velX * dt; player.z += player.velZ * dt;
        gaitSpeed = nd;
        player.walkT += dt * (5.5 + 3.5 * Math.min(1, nd / Math.max(0.1, S.speed)));
      } else {
        player.velX = 0; player.velZ = 0;
        player.walkT += dt * 1.4;
      }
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
    } else if (isNewZoneMode(A1.mode)) {
      /* 2026-12-26 1막 본편 개통 — 여관 · 동쪽 사냥터 · 던전 · 우물 지하 비밀 수로 충돌(존별 단일 기준표) */
      zoneCollideStep(p0x, p0z, moving);
    } else {
      var col = WORLD.outdoorCollide(player.x, player.z, p0x, p0z);
      if (col) {
        player.x = col.x; player.z = col.z;
        var cdx = player.x - p0x, cdz = player.z - p0z;
        if (cdx * cdx + cdz * cdz > 1e-6 && moving) player.yaw = Math.atan2(cdx, cdz); /* 보정 이동 방향으로 yaw 정렬(physics v46 규약) */
      }
      player.x = clamp(player.x, W.bounds.minX, W.bounds.maxX);
      player.z = clamp(player.z, W.bounds.minZ, W.bounds.maxZ);
      /* 2026-12-26 목책 울타리 실제 충돌 — 문 4곳 통로로만 통과, 벽면은 부드럽게 슬라이드(박지훈 님 "울타리 통과하더라") */
      if (WORLD.resolvePalisadeMove) {
        var pal = WORLD.resolvePalisadeMove(p0x, p0z, player.x, player.z, 0.38);
        if (pal && pal.blocked) {
          player.x = clamp(pal.x, W.bounds.minX, W.bounds.maxX);
          player.z = clamp(pal.z, W.bounds.minZ, W.bounds.maxZ);
          FENCE.blocked++; FENCE.side = pal.side; FENCE.lastBlockedAt = { x: Math.round(player.x * 100) / 100, z: Math.round(player.z * 100) / 100 };
        }
        if (pal && pal.gate) { FENCE.gate = pal.gate; FENCE.inGate = player.x !== undefined; }
      }
      /* 오두막 문으로 재입장 */
      if (dist(player.x, player.z, W.cabinExterior.doorX, W.cabinExterior.doorZ) < 0.9) {
        /* 통과 방지 — 상호작용 유도 */
      }
      /* 촌장님.glb 는 마을 실외에 두지 않는다(2026-12-27 확정 — 촌장집 실내에만 1명) */
    }

    /* 지면 높이 — getTerrainHeight 단일 기준 (새 존은 존 진입 시 WORLD.groundY 가 그 존 높이 함수로 교체된다) */
    var gy = (A1.mode === 'outdoor' || isNewZoneMode(A1.mode)) ? WORLD.groundY(player.x, player.z) : 0;
    player.group.position.set(player.x, gy, player.z);
    player.group.rotation.y = player.yaw;

    /* 걷기 애니메이션 */
    var bob = moving ? Math.sin(player.walkT) * 0.05 : Math.sin(player.walkT * 0.6) * 0.015;
    player.bobY = Math.abs(bob) + (player.mounted ? 1.02 : 0);   /* 탑승 중에는 군마 등 위에 앉는다(접지 오차 0 유지) */
    player.groundY = gy;
    player.group.position.y = gy + player.bobY;
    /* 2026-12-26 접지 그림자 — 캐릭터 bob(발놀림)은 보정하고 블롭은 항상 지면(y=ground+0.02)에 붙인다 */
    if (player.heroRig && player.heroRig.group && player.heroRig.group.userData.shadowBlob) {
      player.heroRig.group.userData.shadowBlob.position.y = 0.02 - player.bobY;
    }
    var fig = player.fig;
    if (fig && !(player.heroRig && fig === player.heroRig.group)) {
      if (fig.userData.legL) { fig.userData.legL.rotation.x = moving ? Math.sin(player.walkT) * 0.55 : 0; }
      if (fig.userData.armL) fig.userData.armL.rotation.x = moving ? Math.sin(player.walkT + Math.PI) * 0.4 : 0;
      if (fig.userData.armR) fig.userData.armR.rotation.x = moving ? Math.sin(player.walkT) * 0.4 : 0;
    }
    /* 실제 프레임 이동 속도 실측(m/s, 충돌 보정 후) — 보폭 동기화 검증용(개활지에서는 의도 속도와 일치) */
    player.moveSpeedActual = dt > 0 ? Math.hypot(player.x - p0x, player.z - p0z) / dt : 0;
    player.moveSpeedIntent = gaitSpeed;
    /* #88-f 발소리 + 미세 발먼지 — 실제 속도에 비례한 보폭 주기마다 한 번(최고 속도 0.30초) */
    var mvSp = player.moveSpeedActual || 0;
    if (mvSp > 0.7 && A1.mode !== 'chief') {
      player.stepT = (player.stepT || 0) + dt * Math.min(1.2, mvSp / Math.max(0.1, S.speed));
      if (player.stepT >= 0.30) {
        player.stepT -= 0.30;
        HF.steps = (HF.steps || 0) + 1; HF.lastStep = { at: nowMs(), x: Math.round(player.x * 100) / 100, z: Math.round(player.z * 100) / 100, speed: Math.round(mvSp * 100) / 100 };
        try { sfx('step'); } catch (eS) {}
        try {
          var gyD = WORLD.groundY(player.x, player.z);
          for (var sdi = 0; sdi < 2; sdi++) {
            var puff = spellSprite('#d9c2a0', 0.30, 0.52 + Math.random() * 0.22);
            puff.name = 'StepDust';
            puff.position.set(player.x + rnd(-0.2, 0.2) - (player.moveDx || 0) * 0.28, gyD + 0.1 + Math.random() * 0.06, player.z + rnd(-0.2, 0.2) - (player.moveDz || 0) * 0.28);
            WORLD.scene.add(puff);
            fx.push({ mesh: puff, t: 0, dur: rnd(0.30, 0.44), kind: 'trail', baseOp: 0.30, s0: 0.55, vx: -(player.moveDx || 0) * 0.55 + rnd(-0.22, 0.22), vy: 0.32, vz: -(player.moveDz || 0) * 0.55 + rnd(-0.22, 0.22) });
          }
          HF.dustPuffs = (HF.dustPuffs || 0) + 2;
        } catch (eD) {}
      }
    } else if (player.stepT > 0) { player.stepT = Math.max(0, player.stepT - dt * 0.6); }
    /* 실제 3D 기사 리그 — Mixamo 17종 대기/걷기 + 원샷(베기·회피·피격·사망) */
    updateHeroRig(dt, moving, gaitSpeed);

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
        var hc = weaponAtkSpec(true);
        var hcEl = attackElement('heavy');
        sfx(hc.ranged ? 'skill' : 'heavy');
        layeredSfx('swing', { family: weaponFamilyNow(), element: hcEl, heavy: true });
        if (!hc.ranged) {
          spawnSlashFx(player.yaw, hc.range, hc.arc, elementDef(hcEl).main, { element: hcEl, kind: 'heavy', dur: 0.32 });
          meleeHit(hc.range, hc.arc, S.atk * hc.mult * hc.dmgMul, hc.knock || 2, { kind: 'heavy', element: hcEl });
        } else fireProjectile(hc.projectile, S.atk * hc.mult * hc.dmgMul, hc.aoe || 0, hc.pierce || 0, { kind: 'heavy', knock: 1.6, range: hc.range, element: hcEl });
        if (player.weapon) player.weapon.rotation.x = 0.4;
      }
    }

    /* 펜딩 히트(기본 공격 지연 판정 · 주력 스킬 지연 판정) */
    tickDelayed(dt);   /* #88⑨ 메테오 착탄 · 화살 비 지연 판정 */
    for (var i = player.pendingHits.length - 1; i >= 0; i--) {
      player.pendingHits[i].t -= dt;
      if (player.pendingHits[i].t <= 0) {
        var ph = player.pendingHits.splice(i, 1)[0];
        if (ph.skill) { if (ph.aimId) { var sm = mobByAiId(ph.aimId); if (sm && sm.state !== 'dead' && sm.state !== 'return') player.yaw = Math.atan2(sm.group.position.x - player.x, sm.group.position.z - player.z); } applySkillHit(ph.skill, ph.aimId); A1.updateHud(); continue; }
        if (ph.aimId) { var am = mobByAiId(ph.aimId); if (am && am.state !== 'dead' && am.state !== 'return') { player.yaw = Math.atan2(am.group.position.x - player.x, am.group.position.z - player.z); if (player.group && player.group.rotation) player.group.rotation.y = player.yaw; } }
        var at = weaponAtkSpec(ph.heavy);
        var kind0 = ph.heavy ? 'heavy' : 'light';
        var atEl = attackElement(kind0);
        if (!at.ranged) {
          spawnSlashFx(player.yaw, at.range, at.arc, elementDef(atEl).main, { element: atEl, kind: kind0, dur: ph.heavy ? 0.32 : 0.26 });
          var hit = meleeHit(at.range, at.arc, S.atk * at.mult * at.dmgMul, ph.heavy ? (at.knock || 2) : 0.8, { kind: kind0, element: atEl });
          if (hit && at.mpGain) S.mp = Math.min(S.maxMp, S.mp + at.mpGain);
        } else {
          fireProjectile(at.projectile, S.atk * at.mult * at.dmgMul, 0, 0, { kind: kind0, knock: 0.9, range: at.range, element: atEl });
        }
        A1.updateHud();
      }
    }

    /* 동적 상호작용 — 실내는 상자·문, 촌장집은 촌장님·출구, 실외는 화덕·우물·모닥불·오두막/촌장집 문 근처에서만 버튼 팝업 */
    if (A1.mode === 'indoor') {
      var inTgt = WORLD.indoorTarget(player.x, player.z, INDOOR_STATE.chestDone);
      if (!inTgt) { var dki2 = dogKit(); if (dki2 && dki2.indoorTarget && dki2.indoorTarget(player.x, player.z)) inTgt = 'cookHearth'; }   /* #60 오두막 벽난로 */
      setInteract(inTgt);
      /* ② 상자 쪽으로 가까이 가며 바라보면 상자 클로즈업 → 회상 시네마 자동 재생 */
      maybeAutoChestCinema();
    } else if (A1.mode === 'chief') {
      setInteract(WORLD.chiefTarget(player.x, player.z, CHIEF_STATE.letterDone));
    } else if (isNewZoneMode(A1.mode)) {
      /* 새 존(여관·동쪽 사냥터·던전·우물 지하 비밀 수로) — 존별 상호작용 + 문·입구 통과 트리거 */
      setInteract(zoneTarget());
      maybeZoneTrigger();
      zoneZoneLabel();
      if (A1.mode === 'east') maybeEastBossEvent();
      tickGoddessBuff();
    } else {
      setInteract(outdoorTarget());
      /* 지역 감지 */
      if (dist(player.x, player.z, W.plaza.x, W.plaza.z) < 13) setZone('village', '작은 고향 마을', '여관 · 대장간 · 우물 · 모닥불 — 언젠가 성채가 될 내 터전');
      else if (player.x > 14) setZone('east', '동쪽 초원 사냥터', '들개 · 잿빛 슬라임 · 들판 도적');
      else if (player.z < -14) setZone('north', '북쪽 숲길 사냥터', '숲 사이 흙길 — 발소리에 귀를 기울여라');
      else if (player.z < -9.5 && Math.abs(player.x - 2) < 6) setZone('chief', '촌장집 앞', '작은 고향 마을 북쪽 — 촌장의 서재');
      else setZone('homestead', '고향 마을 길목', '남서쪽 언덕 — 아버지의 오두막');
      /* 마을 광장 첫 진입 → #54 촌장 대화 뒤 빛기둥 접근 시 여신 강림 시네마 */
      maybeAutoPillarDescent();
      tickGoddessBuff();
      /* 2026-12-26 1막 본편 개통 — 마을 동쪽 문 밖으로 나서면 동쪽 사냥터로 직통 전환 */
      maybeVillageEdgeTrigger();
    }
  }

  /* ── #70 안전 구역 전투 버튼 자동 숨김 — 전투 구역 판정 (2026-12-28) ──
   *  · 전투 구역 = 동쪽 사냥터(east · 마을 안전선/모닥불 야영지 밖) · 던전(dungeon) · 연결 가도(추후 mode 추가 시 여기만 추가)
   *  · 안전 구역 = 오두막 실내(indoor) · 촌장집(chief) · 여관(inn) · 고향 마을(outdoor) · 우물 지하 수로(well · 몹 0) · 아덴 외성 대도시(추후 안전 mode)
   *  · HUD 는 setCombatMode(bool) 로 data-combat="combat|safe" 만 갈아 끼운다(버튼 페이드·포인터 차단은 HUD CSS). */
  var COMBAT_CHROME = { on: null };
  function combatUiWant() {
    if (A1.mode === 'dungeon') return true;
    if (A1.mode === 'east') return !eastSafeNow(player.x, player.z);   /* 사냥터 안의 마을 안전선(x<5)·모닥불 야영지도 안전 구역 */
    if (A1.mode === 'road') return !roadSafeNow(player.x, player.z);   /* 노을 가도 · 성문 언덕길 — 진입로/쉼터/성문 경비초소 안전지대 */
    return false;
  }
  function syncCombatChrome(force) {
    var want = combatUiWant();
    if (!force && COMBAT_CHROME.on === want) return want;
    COMBAT_CHROME.on = want;
    var h = hudApi();
    if (h && h.setCombatMode) h.setCombatMode(want);
    return want;
  }
  A1.combatUiWant = combatUiWant;
  A1.syncCombatChrome = syncCombatChrome;

  /* ------------------------------------------------------ 몬스터 AI (2026-12-26 밸런스: "몹이 너무 달려들더라")
   *  · aggro 반경 축소(들개 8.5→5.2 · 슬라임 7.5→4.2 · 도적 9.5→6.2 = 약 60~65%)
   *  · 동시 추격 상한 AGG.maxChasers(3) — 이미 3마리가 달려들면 나머지는 idle 배회만(개떼 방지)
   *  · 리쉬: 스폰 지점에서 leash(11m·타입별 배율) 넘으면 즉시 해제 → 'return' 상태로 제자리 복귀
   *  · 안전지대(VILLAGE_SAFE_ZONE) 경계·플레이어 안전지대 진입 → 즉시 해제
   *  · 첫 공격 텀(engageT 0.80~0.95s) + windup + recover/cd — 달려든 직후 바로 두들기지 않는다
   *  · 해제 직후 calmTime(2.6s) 동안 재인식 금지 */
  function mobIsChaser(m) { return m.state === 'chase' || m.state === 'windup' || m.state === 'attack'; }
  function chaserCount(exclude) {
    var n = 0;
    for (var i = 0; i < mobs.length; i++) { var m = mobs[i]; if (m !== exclude && mobIsChaser(m)) n++; }
    return n;
  }
  function playerSafeNow() {
    /* 동쪽 사냥터에서는 마을 안전선(x<5)·모닥불 야영지(68.6,−3.4 r7.4)가 안전지대다.
     * 2026-12-28 — 1→2막 연결 가도(road)는 필드별 안전선/순례 표식·경비초소 쉼터가 안전지대다. */
    if (A1.mode === 'east') return eastSafeNow(player.x, player.z);
    if (A1.mode === 'road') return roadSafeNow(player.x, player.z);
    return !!(WORLD.isInVillageSafeZone && WORLD.isInVillageSafeZone(player.x, player.z, 0));
  }
  function dropMobAggro(m, reason) {
    clearMobTelegraph(m);
    if (mobIsChaser(m)) {
      AI.releases++; AI.lastRelease = { type: m.type, reason: reason, at: Math.round(rafT * 10) / 10 };
      AI.releasesByReason[reason] = (AI.releasesByReason[reason] || 0) + 1;
    }
    m.state = 'return'; m.engageT = 0; m.calmT = AGG.calmTime || 2.6; m.aggroT = 0; m.releasedBy = reason; m.t = 0;
    m.group.scale.setScalar(1);
    m.group.traverse(function (o) { if (o.material && o.material.emissive) o.material.emissive.setHex(0x000000); });
    if (m.barBg) m.barBg.visible = false;
    if (m.barFg) m.barFg.visible = false;
  }

  /* ══════════ PR #844 #9 — enemy_ai_balance.js 실연결 (동쪽 사냥터 전투 몹) ══════════
   *  · 들쥐·잿빛 슬라임 = 비선공(먼저 때리면 반격) / 어린 늑대·고블린 = 선공(인식 반경 내 진입)
   *  · 동시 추적 상한 필드 2마리 · 리쉬 12~14m · 공격 시차 0.4~0.7s · 개별 인식(4m 이내 선공 1마리만 합류) */
  function mobByAiId(id) { for (var i = 0; i < mobs.length; i++) if (mobs[i].aiId === id) return mobs[i]; return null; }
  function noteRelease(m, reason) {
    clearMobTelegraph(m);
    AI.releases++; AI.lastRelease = { type: m ? m.type : null, reason: reason, at: Math.round(rafT * 10) / 10 };
    AI.releasesByReason[reason] = (AI.releasesByReason[reason] || 0) + 1;
    if (m) { m.releasedBy = reason; if (m.state !== 'dead') m.state = 'return'; m.engageT = 0; m.calmT = AGG.calmTime || 2.6; m.pendingDmgT = 0; m.group.scale.setScalar(1); m.group.traverse(function (o) { if (o.material && o.material.emissive) o.material.emissive.setHex(0x000000); }); if (m.barBg) m.barBg.visible = false; if (m.barFg) m.barFg.visible = false; }
  }
  function ensureFieldAI() {
    var W = wired(); if (!W || !W.enemyAI) return null;
    if (AI_CTL) return AI_CTL;
    try {
      AI_CTL = W.enemyAI.createEnemyAI({
        zone: 'field',
        onAttack: function (p) {
          var m = mobByAiId(p && p.id); if (!m || m.state === 'dead') return;
          /* AI 공격 확정 — cfg.windup 초 전조(몸을 웅크리고 붉게) 후 타격 */
          m.atkAnimT = m.cfg.windup; m.pendingDmgT = m.cfg.windup; m.state = 'attack'; m.attackT = 0;
          showMobTelegraph(m, m.cfg.attackRange, m.cfg.windup);   /* 2026-12-27 바닥 붉은 전조 */
          AI.attacks++;
        },
        onDisengage: function (p) {
          var m = mobByAiId(p && p.id); if (!m) return;
          var r = p && p.reason;
          var reason = (r === 'safe_zone') ? 'safe-zone-player' : (r === 'leash' ? 'leash' : (r === 'lost' ? 'lost' : (r || 'other')));
          noteRelease(m, reason);
        }
      });
    } catch (e) { AI.error = String(e && e.message || e); AI_CTL = null; }
    return AI_CTL;
  }
  /* ── 2026-12-27 — 적 공격 바닥 붉은 전조(텔레그래프): 윈드업 동안 발밑 붉은 원이 차오른다 → 구르기 무적 프레임으로 회피 ── */
  function clearMobTelegraph(m) {
    if (!m || !m.telegraph) return;
    var tg = m.telegraph; m.telegraph = null;
    try { if (tg.group && tg.group.parent) tg.group.parent.remove(tg.group); } catch (e) {}
    [tg.fill, tg.ring].forEach(function (c) { try { if (c && c.geometry) c.geometry.dispose(); } catch (e2) {} try { if (c && c.material) c.material.dispose(); } catch (e3) {} });
    TELE.active = Math.max(0, TELE.active - 1);
  }
  function showMobTelegraph(m, radius, dur) {
    clearMobTelegraph(m);
    if (!m || !m.group || !T) return null;
    var R = Math.max(0.8, radius || (m.cfg && m.cfg.attackRange) || 1.6);
    var grp = new T.Group(); grp.name = 'mobTelegraph'; grp.renderOrder = 2;
    var fillMat = new T.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: 0.18, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
    var fill = new T.Mesh(new T.CircleGeometry(R, 30), fillMat); fill.rotation.x = -Math.PI / 2; grp.add(fill);
    var ringMat = new T.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0.78, side: T.DoubleSide, depthWrite: false });
    var ring = new T.Mesh(new T.RingGeometry(R * 0.9, R, 32), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004; grp.add(ring);
    var gy = WORLD.groundY(m.group.position.x, m.group.position.z);
    grp.position.set(m.group.position.x, gy + 0.06, m.group.position.z);
    WORLD.scene.add(grp);
    m.telegraph = { group: grp, fill: fill, ring: ring, fillMat: fillMat, ringMat: ringMat, radius: R, dur: Math.max(0.05, dur || (m.cfg && m.cfg.windup) || 0.5), t: 0 };
    TELE.active++; TELE.seq++; TELE.made++;
    return m.telegraph;
  }
  function updateMobTelegraph(m, dt) {
    var tg = m.telegraph; if (!tg) return;
    tg.t += dt;
    var gy = WORLD.groundY(m.group.position.x, m.group.position.z);
    tg.group.position.set(m.group.position.x, gy + 0.06, m.group.position.z);
    var k = Math.min(1, tg.t / tg.dur);
    tg.fill.scale.set(0.35 + 0.65 * k, 0.35 + 0.65 * k, 1);
    tg.fillMat.opacity = 0.12 + 0.30 * k;
    tg.ringMat.opacity = 0.62 + 0.30 * Math.sin(tg.t * 22);
  }
  A1.telegraphState = function () {
    var list = [];
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i]; if (!m.telegraph) continue;
      list.push({ aiId: m.aiId, enemyType: m.enemyType || m.type, x: Math.round(m.group.position.x * 100) / 100, z: Math.round(m.group.position.z * 100) / 100, radius: Math.round(m.telegraph.radius * 100) / 100, t: Math.round(m.telegraph.t * 100) / 100, dur: m.telegraph.dur, color: '#ff3b1f', ringColor: '#ff5a2a', fillOpacity: Math.round(m.telegraph.fillMat.opacity * 100) / 100, pendingDmgT: Math.round((m.pendingDmgT || 0) * 100) / 100 });
    }
    return { active: TELE.active, made: TELE.made, list: list, playerIframeT: Math.round((player.iframeT || 0) * 100) / 100, dodgeIframeAvoids: AI.dodgeIframeAvoids || 0 };
  };

  function updateMobsFieldAI(dt) {
    var ai = ensureFieldAI(); if (!ai) return;
    var safePlayer = playerSafeNow();
    var az = activeMobZone();
    /* 2026-12-27 — 존 전환(동쪽 사냥터 ↔ 던전) 시 AI 컨트롤러를 새로 시작: 던전은 zone 'dungeon'(상한 4) · 필드는 'field'(상한 2) */
    var wantAIZone = (A1.mode === 'dungeon') ? 'dungeon' : 'field';
    if (EXT.aiZone !== az) { try { ai.reset(); ai.setZone(wantAIZone); } catch (eZ) {} EXT.aiZone = az; AI.chasers = 0; AI.states = {}; }
    if (az == null) {
      for (var h = 0; h < mobs.length; h++) { var hm = mobs[h]; if (hm.group.visible) hm.group.visible = false; if (hm.barBg) hm.barBg.visible = false; if (hm.barFg) hm.barFg.visible = false; }
      return;
    }
    /* 1) 몹 → AI 좌표·HP 동기화(리젠된 새 몹은 자동 등록) */
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (mobZoneOf(m) !== az) {
        if (m.group.visible) m.group.visible = false;
        if (m.barBg) m.barBg.visible = false; if (m.barFg) m.barFg.visible = false;
        continue;
      }
      if (!m.group.visible) m.group.visible = true;
      if (m.state === 'dead') continue;
      var e0 = ai.enemies.get(m.aiId);
      if (!e0 && m.aiType) { try { ai.addEnemy({ id: m.aiId, type: m.aiType, x: m.group.position.x, z: m.group.position.z, hp: m.hp, maxHp: m.maxHp }); e0 = ai.enemies.get(m.aiId); } catch (e) { /* noop */ } }
      if (e0) { e0.x = m.group.position.x; e0.z = m.group.position.z; e0.hp = m.hp; e0.maxHp = m.maxHp; }
    }
    /* 2) AI 틱 — 선공 인식 · 리쉬(12~14m) · 동시 추적 상한(필드 2) · 공격 시차(0.4~0.7s) */
    try { ai.tick(dt * 1000, { x: player.x, z: player.z, inSafeZone: safePlayer, isDead: S.dead }); } catch (e2) { AI.error = String(e2 && e2.message || e2); }
    var nowAi = ai.getState().now;
    /* 3) 결과 → 몹 상태·좌표 반영 */
    for (var j = mobs.length - 1; j >= 0; j--) {
      var mo = mobs[j];
      if (mobZoneOf(mo) !== az) continue;
      var gp = mo.group.position;
      mo.hitT = Math.max(0, mo.hitT - dt);
      tickMobFlash(mo, dt);
      mo.aggroT = Math.max(0, mo.aggroT - dt);
      mo.engageT = Math.max(0, mo.engageT - dt);
      mo.calmT = Math.max(0, mo.calmT - dt);
      mo.stunT = Math.max(0, (mo.stunT || 0) - dt);
      if (mo.state === 'dead') {
        if (mo._wobbleApplied || mo.wobble) resetMobWobble(mo);
        mo.deadT -= dt;
        gp.y = (mo.deadBaseY != null ? mo.deadBaseY : WORLD.groundY(gp.x, gp.z)) - (1 - mo.deadT / 1.1) * 1.4;
        mo.group.traverse(function (o) { if (o.material && o.material.opacity !== undefined) { o.material.transparent = true; o.material.opacity = Math.max(0, mo.deadT / 1.1); } });
        if (mo.deadT <= 0) { WORLD.scene.remove(mo.group); mobs.splice(j, 1); }
        continue;
      }
      var e = ai.enemies.get(mo.aiId);
      if (!e) continue;
      /* 안전지대 — 플레이어가 안에 있거나, 밖에서 추격하던 몹이 안전선 안으로 들어가려 하면 즉시 해제
       *  (야영지 경계에 서식하는 늑대처럼 처음부터 안전지대 원 안에 있는 몹은 그 자리에서 싸운다) */
      if (e.aggro && !mo._engTracked) { mo._engTracked = true; mo._szAtEngage = !!(WORLD.isInVillageSafeZone && WORLD.isInVillageSafeZone(e.x, e.z, 0)); }
      if (!e.aggro) mo._engTracked = false;
      if (e.aggro && safePlayer) { e.aggro = false; e.state = 'return'; noteRelease(mo, 'safe-zone-player'); }
      else if (e.aggro && !mo._szAtEngage && WORLD.isInVillageSafeZone && (WORLD.isInVillageSafeZone(e.x, e.z, AGG.safeMargin || 0.45) || WORLD.isInVillageSafeZone(gp.x, gp.z, 0.1))) { e.aggro = false; e.state = 'return'; noteRelease(mo, 'safe-zone-wall'); }
      if (Number.isFinite(e.x) && Number.isFinite(e.z)) {
        if (az === 'east') { gp.x = clamp(e.x, 2.6, 133); gp.z = clamp(e.z, -30, 28); }
        else { var zbd = zoneBoundsNow(); gp.x = clamp(e.x, zbd.minX + 0.4, zbd.maxX - 0.4); gp.z = clamp(e.z, zbd.minZ + 0.4, zbd.maxZ - 0.4); }
      }
      applyMobKnockback(mo, dt);   /* #88-g 피격 넉백 슬라이드 — AI 좌표까지 같이 밀린다 */
      if (e.aggro) {
        if (e.state === 'attack') { mo.state = 'attack'; mo.attackT = (mo.attackT || 0) + dt; } else { mo.state = 'chase'; mo.attackT = 0; }
        mo.engageT = Math.max(0, (e.nextAttackAt - nowAi) / 1000);
        if (mo.barBg && !mo.barBg.visible) { mo.barBg.visible = true; mo.barFg.visible = true; }
      } else if (e.state === 'return') {
        mo.state = 'return'; mo.engageT = 0; clearMobTelegraph(mo);   /* 복귀 중 무적 — HP 는 도착할 때까지 그대로 */
      } else {
        /* 2026-12-27 — 복귀 도착: HP 100% 리셋 */
        if (mo.state === 'return') { mo.hp = mo.maxHp; updateMobBar(mo); if (mo.barBg) { mo.barBg.visible = false; mo.barFg.visible = false; } mo.arrivedReset = (mo.arrivedReset || 0) + 1; AI.returnFullHeals = (AI.returnFullHeals || 0) + 1; }
        mo.state = 'idle'; mo.engageT = 0;
      }
      if (mo.telegraph) updateMobTelegraph(mo, dt);
      /* 공격 전조(윈드업) — AI 확정 공격이 cfg.windup 뒤 실제 타격 */
      if (mo.pendingDmgT > 0) {
        mo.pendingDmgT -= dt;
        var kk = 1 - Math.max(0, mo.pendingDmgT) / Math.max(0.01, mo.cfg.windup);
        mo.group.scale.setScalar(1 + Math.sin(kk * Math.PI) * 0.09);
        mo.group.traverse(function (o) { if (o.material && o.material.emissive) o.material.emissive.setHex(0x551100); });
        if (mo.pendingDmgT <= 0) {
          mo.pendingDmgT = 0;
          mo.group.scale.setScalar(1);
          mo.group.traverse(function (o) { if (o.material && o.material.emissive) o.material.emissive.setHex(0x000000); });
          clearMobTelegraph(mo);
          if (!S.dead && mo.stunT <= 0 && dist(gp.x, gp.z, player.x, player.z) < mo.cfg.attackRange * 1.35) {
            if (player.iframeT > 0) { AI.dodgeIframeAvoids = (AI.dodgeIframeAvoids || 0) + 1; dmgNumber(player.x, player.group.position.y + 1.7, player.z, '회피!', 'heal'); }
            else hurtPlayer(mo.cfg.atk, gp.x, gp.z, mo.cfg.lv || 1);
          }
          notifyCompanionMobStrike(mo, gp.x, gp.z, mo.cfg.atk);   /* 2026-12-28 — 동료 피격 훅(HP 관리) */
        }
      }
      /* 몹끼리 분리 */
      for (var k = j - 1; k >= 0; k--) {
        var o2 = mobs[k];
        if (o2.state === 'dead' || mobZoneOf(o2) !== az) continue;
        var ddx = gp.x - o2.group.position.x, ddz = gp.z - o2.group.position.z, ddl = Math.sqrt(ddx * ddx + ddz * ddz);
        var minD = (mo.cfg.radius + o2.cfg.radius) * 0.9;
        if (ddl < minD && ddl > 0.001) {
          var push = (minD - ddl) / 2;
          gp.x += ddx / ddl * push; gp.z += ddz / ddl * push;
          o2.group.position.x -= ddx / ddl * push; o2.group.position.z -= ddz / ddl * push;
        }
      }
      /* 걷기 바운스 + 지형 접지 — 발밑은 항상 groundY(지형 높이 · 공중부양 0) */
      mo.bobT += dt * 7;
      var mBob = 0;
      if (mo.type === 'slime') {
        var blob = mo.group.userData.parts && mo.group.userData.parts.blob;
        if (blob) { blob.scale.y = 0.72 + Math.sin(mo.bobT) * 0.08; mBob = Math.abs(Math.sin(mo.bobT)) * 0.08; }
      } else if (mo.type === 'dog') { mBob = Math.abs(Math.sin(mo.bobT)) * 0.05; }
      var mBase = WORLD.groundY(gp.x, gp.z);
      gp.y = mBase + mBob;
      mo.groundY = mBase; mo.bobY = mBob;
      tickMobWobble(mo, dt);
      if (mo.barBg.visible) {
        mo.barBg.lookAt(WORLD.camera.position.x, WORLD.camera.position.y, WORLD.camera.position.z);
        mo.barFg.lookAt(WORLD.camera.position.x, WORLD.camera.position.y, WORLD.camera.position.z);
      }
    }
    /* 4) 리스폰 큐 — 18~24초 + 플레이어 5m 근접 대기 */
    for (var r = respawnQueue.length - 1; r >= 0; r--) {
      var rq = respawnQueue[r];
      rq.t -= dt;
      if (rq.t <= 0) {
        if ((A1.mode === 'outdoor' || A1.mode === 'east' || A1.mode === 'road') && !S.dead && dist(player.x, player.z, rq.x, rq.z) < RESPAWN_GUARD_RADIUS) {
          rq.t = 0.5; rq.deferred = (rq.deferred || 0) + 1; AI.respawnsDeferred++;
          AI.respawnLastDeferred = { type: rq.type, x: Math.round(rq.x * 100) / 100, z: Math.round(rq.z * 100) / 100, d: Math.round(dist(player.x, player.z, rq.x, rq.z) * 10) / 10 };
          continue;
        }
        respawnQueue.splice(r, 1);
        if (spawnMob(rq.type, rq.x, rq.z, rq.zone || 'village', rq.enemyType || null)) AI.respawnsDone++;
      }
    }
    /* 5) AI 지표 */
    var stAI = ai.getState();
    AI.chasers = stAI.chaserCount; AI.cap = stAI.chaserCap;
    AI.maxChasersSeen = Math.max(AI.maxChasersSeen, stAI.maxChasersSeen || 0);
    AI.chaseStarts = stAI.counters.engages; AI.attacks = Math.max(AI.attacks, stAI.counters.attacks);
    var stt = {}; for (var q = 0; q < mobs.length; q++) { var mm2 = mobs[q]; if (mm2.state !== 'dead' && mobZoneOf(mm2) === az) stt[mm2.state] = (stt[mm2.state] || 0) + 1; }
    AI.states = stt;
  }

  function updateMobs(dt) {
    if (wired() && wired().enemyAI) { updateMobsFieldAI(dt); return; }
    var safePlayer = playerSafeNow();
    var az = activeMobZone();
    for (var i = mobs.length - 1; i >= 0; i--) {
      var m = mobs[i];
      /* 존별 몬스터 분리 — 지금 활성 존(마을 outdoor='village' · 동쪽 사냥터='east')의 몬스터만 AI·표시 */
      if (mobZoneOf(m) !== az) {
        if (m.group.visible) m.group.visible = false;
        if (m.barBg) m.barBg.visible = false;
        if (m.barFg) m.barFg.visible = false;
        continue;
      }
      if (!m.group.visible) m.group.visible = true;
      var gp = m.group.position;
      m.hitT = Math.max(0, m.hitT - dt);
      tickMobFlash(m, dt);
      m.cdT = Math.max(0, m.cdT - dt);
      m.aggroT = Math.max(0, m.aggroT - dt);
      m.engageT = Math.max(0, m.engageT - dt);
      m.calmT = Math.max(0, m.calmT - dt);

      if (m.state === 'dead') {
        if (m._wobbleApplied || m.wobble) resetMobWobble(m);
        m.deadT -= dt;
        gp.y = (m.deadBaseY != null ? m.deadBaseY : WORLD.groundY(gp.x, gp.z)) - (1 - m.deadT / 1.1) * 1.4;
        m.group.traverse(function (o) { if (o.material && o.material.opacity !== undefined) { o.material.transparent = true; o.material.opacity = Math.max(0, m.deadT / 1.1); } });
        if (m.deadT <= 0) {
          WORLD.scene.remove(m.group);
          mobs.splice(i, 1);
        }
        continue;
      }

      var cfg = m.cfg, tune = m.tune || (m.tune = mobTune(m.type, cfg));
      var pd = A1.mode === 'outdoor' && !S.dead ? dist(gp.x, gp.z, player.x, player.z) : 9999;
      var dHome = dist(gp.x, gp.z, m.homeX, m.homeZ);

      if (m.state === 'idle') {
        /* 배회 — 안전지대 안으로는 걸어 들어가지 않는다 */
        m.wanderT -= dt;
        if (m.wanderT <= 0) {
          m.wanderT = rnd(2.5, 5.0);
          var wa = rnd(0, Math.PI * 2), wr = rnd(1.2, 2.4);
          var wx0 = m.homeX + Math.cos(wa) * wr, wz0 = m.homeZ + Math.sin(wa) * wr;
          if (!WORLD.isInVillageSafeZone || !WORLD.isInVillageSafeZone(wx0, wz0, 0.3)) { m.wanderX = wx0; m.wanderZ = wz0; }
        }
        var wx = m.wanderX - gp.x, wz = m.wanderZ - gp.z, wl = Math.sqrt(wx * wx + wz * wz);
        if (wl > 0.3) {
          var wnx = gp.x + wx / wl * cfg.speed * 0.3 * dt, wnz = gp.z + wz / wl * cfg.speed * 0.3 * dt;
          if (!WORLD.isInVillageSafeZone || !WORLD.isInVillageSafeZone(wnx, wnz, 0.3)) { gp.x = wnx; gp.z = wnz; m.group.rotation.y = Math.atan2(wx, wz); }
        }
        /* 인식 — 축소된 aggro 반경 안 + 플레이어가 안전지대 밖 + 동시 추격 상한 미달 + 해제 직후 쿨 경과 */
        if (m.calmT <= 0 && !safePlayer && pd < tune.aggro && chaserCount(m) < (AGG.maxChasers || 3)) {
          m.state = 'chase'; m.engageT = tune.firstDelay; m.releasedBy = null; AI.chaseStarts++;
          if (m.barBg) { m.barBg.visible = true; m.barFg.visible = true; }
        }
      } else if (m.state === 'chase') {
        var dx = player.x - gp.x, dz = player.z - gp.z, dl = Math.sqrt(dx * dx + dz * dz) || 0.001;
        var nx = gp.x + dx / dl * cfg.speed * dt, nz = gp.z + dz / dl * cfg.speed * dt;
        /* 리쉬 · 안전지대 해제 → 즉시 어그로 해제 후 제자리 복귀 */
        if (safePlayer) dropMobAggro(m, 'safe-zone-player');
        else if (dHome > tune.leash) dropMobAggro(m, 'leash');
        else if (WORLD.isInVillageSafeZone && (WORLD.isInVillageSafeZone(nx, nz, AGG.safeMargin || 0.45) || WORLD.isInVillageSafeZone(gp.x, gp.z, 0.1))) dropMobAggro(m, 'safe-zone-wall');
        else if (pd > tune.aggro * 1.9 && m.aggroT <= 0) dropMobAggro(m, 'lost');
        else {
          if (dl > cfg.attackRange * 0.85) { gp.x = nx; gp.z = nz; }
          m.group.rotation.y = Math.atan2(dx, dz);
          /* 첫 공격 텀(engageT)이 지나고 사거리 안 + 쿨타임 0 → windup */
          if (m.engageT <= 0 && dl < cfg.attackRange && m.cdT <= 0) { m.state = 'windup'; m.t = 0; showMobTelegraph(m, cfg.attackRange, cfg.windup); }
        }
      } else if (m.state === 'windup') {
        if (safePlayer || dHome > tune.leash) { dropMobAggro(m, safePlayer ? 'safe-zone-player' : 'leash'); }
        else {
          if (m.telegraph) updateMobTelegraph(m, dt);
          m.t += dt;
          /* 공격 전조 — 몸을 웅크리고 붉게 플래시 */
          m.group.scale.setScalar(1 + Math.sin(m.t / cfg.windup * Math.PI) * 0.09);
          m.group.traverse(function (o) { if (o.material && o.material.emissive) o.material.emissive.setHex(0x551100); });
          if (m.t >= cfg.windup) {
            m.state = 'attack'; m.t = 0;
            m.group.scale.setScalar(1);
            m.group.traverse(function (o) { if (o.material && o.material.emissive) o.material.emissive.setHex(0x000000); });
            clearMobTelegraph(m);
            AI.attacks++;
            /* 실제 타격 */
            if (dist(gp.x, gp.z, player.x, player.z) < cfg.attackRange * 1.35) {
              if (player.iframeT > 0) { AI.dodgeIframeAvoids = (AI.dodgeIframeAvoids || 0) + 1; dmgNumber(player.x, player.group.position.y + 1.7, player.z, '회피!', 'heal'); }
              else hurtPlayer(cfg.atk, gp.x, gp.z, cfg.lv || 1);
            }
            notifyCompanionMobStrike(m, gp.x, gp.z, cfg.atk);   /* 2026-12-28 — 동료 피격 훅(HP 관리) */
          }
        }
      } else if (m.state === 'attack') {
        if (safePlayer || dHome > tune.leash) { dropMobAggro(m, safePlayer ? 'safe-zone-player' : 'leash'); }
        else {
          m.t += dt;
          /* 파고들기 */
          var adx = player.x - gp.x, adz = player.z - gp.z;
          var adl = Math.sqrt(adx * adx + adz * adz) || 0.001;
          if (m.t < cfg.lunge && adl > 0.4) {
            var anx = gp.x + adx / adl * cfg.speed * 1.6 * dt, anz = gp.z + adz / adl * cfg.speed * 1.6 * dt;
            if (!WORLD.isInVillageSafeZone || !WORLD.isInVillageSafeZone(anx, anz, AGG.safeMargin || 0.45)) { gp.x = anx; gp.z = anz; }
          }
          if (m.t >= cfg.recover) { m.state = 'chase'; m.cdT = cfg.cd; m.engageT = 0.35; }
        }
      } else if (m.state === 'return') {
        /* 제자리 복귀 — 플레이어를 무시하고 스폰 자리로 걸어 돌아간다 */
        var hx = m.homeX - gp.x, hz = m.homeZ - gp.z, hl = Math.sqrt(hx * hx + hz * hz);
        if (hl < 0.5) {
          gp.set(m.homeX, WORLD.groundY(m.homeX, m.homeZ), m.homeZ);
          m.groundY = gp.y; m.bobY = 0; updateMobBar(m);
          /* 2026-12-26: 복귀 시 HP 를 되돌리지 않는다 — 안전지대 안에서 원거리 공격으로 잡는 경우
           * 리쉬 복귀마다 풀피 회복해 영영 죽지 않던 문제 방지(맞은 피해는 그대로 유지) */
          m.state = 'idle'; m.t = 0; m.wanderT = 0; m.wanderX = m.homeX; m.wanderZ = m.homeZ;
        } else {
          var rs = cfg.speed * (AGG.returnSpeedMul || 1.15);
          gp.x += hx / hl * rs * dt; gp.z += hz / hl * rs * dt;
          m.group.rotation.y = Math.atan2(hx, hz);
        }
      }

      /* 걷기 바운스 + 지형 접지 — 몬스터 발밑은 항상 getTerrainHeight (공중부양·함몰 0) */
      applyMobKnockback(m, dt);   /* #88-g 피격 넉백 슬라이드 */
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
        if (o.state === 'dead' || mobZoneOf(o) !== az) continue;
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
      tickMobWobble(m, dt);

      /* 체력바 빌보드 */
      if (m.barBg.visible) {
        m.barBg.lookAt(WORLD.camera.position.x, WORLD.camera.position.y, WORLD.camera.position.z);
        m.barFg.lookAt(WORLD.camera.position.x, WORLD.camera.position.y, WORLD.camera.position.z);
      }
    }

    /* 리스폰 큐 — 2026-12-26 완화: 18~24초(기존 5.5~8.5초) + 플레이어가 5m 안에 서 있으면 잠시 대기(코앞 팝인 방지) */
    for (var r = respawnQueue.length - 1; r >= 0; r--) {
      var rq = respawnQueue[r];
      rq.t -= dt;
      if (rq.t <= 0) {
        if ((A1.mode === 'outdoor' || A1.mode === 'east' || A1.mode === 'road') && !S.dead && dist(player.x, player.z, rq.x, rq.z) < RESPAWN_GUARD_RADIUS) {
          rq.t = 0.5; rq.deferred = (rq.deferred || 0) + 1; AI.respawnsDeferred++;
          AI.respawnLastDeferred = { type: rq.type, x: Math.round(rq.x * 100) / 100, z: Math.round(rq.z * 100) / 100, d: Math.round(dist(player.x, player.z, rq.x, rq.z) * 10) / 10 };
          continue;
        }
        respawnQueue.splice(r, 1);
        if (spawnMob(rq.type, rq.x, rq.z, rq.zone || 'village', rq.enemyType || null)) AI.respawnsDone++;
      }
    }

    /* AI 지표 갱신 */
    var ch = 0, stt = {};
    for (var k = 0; k < mobs.length; k++) {
      var mm2 = mobs[k];
      stt[mm2.state] = (stt[mm2.state] || 0) + 1;
      if (mobIsChaser(mm2)) ch++;
    }
    AI.chasers = ch; AI.states = stt;
    if (ch > AI.maxChasersSeen) AI.maxChasersSeen = ch;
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
          if (m.state === 'dead' || p.hitSet[j] || !mobInActiveZone(m)) continue;
          if (dist(m.group.position.x, m.group.position.z, p.mesh.position.x, p.mesh.position.z) < m.cfg.radius + 0.3) {
            p.hitSet[j] = 1;
            /* 마법 투사체 피격 파문 — 직접 명중 순간(광역은 projectileHit 에서 폭발 파문으로 한 번) */
            if (p.spell && !(p.aoe > 0)) { var spH = p.mesh.userData.spell; spellImpactRipple(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, spH.pal, (p.pierce > 0 ? 0.75 : 1.0) * spH.k); }
            hitMob(m, p.dmg, { knock: 0.6, kind: p.hitKind || 'light', element: p.hitElem || 'steel' });
            if (p.aoe > 0) { dead = projectileHit(p); break; }
            if (p.pierce > 0) { p.pierce--; continue; }
            dead = true; break;
          }
        }
        if (!dead && p.traveled >= p.range) {
          dead = projectileHit(p) || true;
          /* 사거리 끝 소멸 — 마법 탄은 작은 잔향 파문(비광역) */
          if (!p.aoe && p.spell) { var spE = p.mesh.userData.spell; spellImpactRipple(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, spE.pal, 0.65 * spE.k); }
        }
      }
      if (!dead) {
        p.mesh.position.y = WORLD.groundY(p.mesh.position.x, p.mesh.position.z) + 1.15;
        if (p.spell) {
          /* ① 글로우 코어 맥동 · 수정 파편 회전 · 주위 파편 궤도 ② 꼬리 파편(트레일) 생성 */
          p.age = (p.age || 0) + dt;
          var spV = p.mesh.userData.spell, kk = spV.k;
          var pulse = 1 + Math.sin(p.age * 22 + spV.phase) * 0.09;
          spV.halo.scale.set(1.05 * kk * (2 - pulse), 1.05 * kk * (2 - pulse), 1);
          spV.glow.scale.set(0.60 * kk * pulse, 0.60 * kk * pulse, 1);
          spV.core.scale.set(0.21 * kk * (1.6 - pulse * 0.6), 0.21 * kk * (1.6 - pulse * 0.6), 1);
          spV.gem.rotation.x += dt * 7.5; spV.gem.rotation.y += dt * 9.0;
          for (var si = 0; si < spV.shards.length; si++) {
            var a = p.age * 9.5 + spV.phase + si * 2.094;
            spV.shards[si].position.set(Math.cos(a) * 0.17 * kk, Math.sin(a * 1.3 + si) * 0.07 * kk, Math.sin(a) * 0.17 * kk);
            spV.shards[si].rotation.x += dt * 6; spV.shards[si].rotation.y += dt * 5;
          }
          p.trailT = (p.trailT || 0) - dt;
          if (p.trailT <= 0) { p.trailT = 0.026; spawnSpellTrail(p); }
        }
      }
      if (dead) {
        WORLD.scene.remove(p.mesh);
        projectiles.splice(i, 1);
      }
    }
  }

  function updateDrops(dt) {
    var dz = activeMobZone() || 'village';
    for (var i = drops.length - 1; i >= 0; i--) {
      var d = drops[i];
      /* 2026-12-26 — 존별 드랍 분리(마을 드랍이 동쪽 사냥터 같은 좌표에서 보이거나 줍히지 않게) */
      if (d.zone && d.zone !== dz) { if (d.mesh && d.mesh.visible) d.mesh.visible = false; if (d.pillar && d.pillar.visible) d.pillar.visible = false; continue; }
      if (d.mesh && !d.mesh.visible) d.mesh.visible = true;
      d.t += dt;
      if (d.mesh) {
        d.mesh.rotation.y += dt * 3;
        d.mesh.position.y = WORLD.groundY(d.x, d.z) + 0.35 + Math.sin(d.t * 3) * 0.08;
      }
      if (d.pillar) {
        d.pillar.visible = true;
        d.pillar.position.x = d.x; d.pillar.position.z = d.z;
        d.pillar.position.y = WORLD.groundY(d.x, d.z) + (d.pillarStyle.h / 2) + 0.04;
        d.pillar.rotation.y += dt * 0.6;
        d.pillar.material.opacity = d.pillarStyle.opacity * (0.82 + 0.18 * Math.sin(d.t * 2.6));
      }
      var pd = dist(d.x, d.z, player.x, player.z);
      if (pd < 3.4 && (A1.mode === 'outdoor' || A1.mode === 'east' || A1.mode === 'road' || A1.mode === 'dungeon')) {
        /* 자석 */
        var dx = player.x - d.x, dzz = player.z - d.z;
        var dl = Math.sqrt(dx * dx + dzz * dzz) || 0.001;
        d.x += dx / dl * 7 * dt; d.z += dzz / dl * 7 * dt;
        if (d.mesh) { d.mesh.position.x = d.x; d.mesh.position.z = d.z; }
        if (d.pillar) { d.pillar.position.x = d.x; d.pillar.position.z = d.z; }
      }
      if (pd < 1.0) { collectDrop(d); drops.splice(i, 1); }
    }
  }

  function updateFx(dt) {
    for (var i = fx.length - 1; i >= 0; i--) {
      var f = fx[i];
      f.t += dt;
      if (f.t < 0) continue;
      var k = Math.min(1, f.t / f.dur);
      if (f.kind === 'ring') {
        f.mesh.scale.setScalar(1 + k * 2.4);
        f.mesh.material.opacity = 0.9 * (1 - k);
      } else if (f.kind === 'ringBig') {
        f.mesh.scale.setScalar(1 + k * (f.maxScale || 1.2));
        var b0 = (f.baseOp != null) ? f.baseOp : 0.95;
        f.mesh.material.opacity = b0 * (1 - k) * (1 - k);
      } else if (f.kind === 'ultBeam') {
        /* 반투명 빛기둥·바닥 반사광 — uFade 로 부드럽게 부풀었다 사라짐(uOpacity 최대를 넘지 않는다) */
        var uf = f.mesh.material.uniforms;
        if (uf) {
          uf.uFade.value = k < 0.16 ? (k / 0.16) : Math.pow(1 - (k - 0.16) / 0.84, 1.5);
          uf.uTime.value = rafT || 0;
        }
        if (f.ground) { var gs = 1 + k * (f.grow || 0.6); f.mesh.scale.set(gs, gs, 1); }
        else { var es = 1 + k * (f.grow || 0.3); f.mesh.scale.x = es; f.mesh.scale.z = es; }
      } else if (f.kind === 'fade') {
        f.mesh.material.opacity = 0.3 * (1 - k);
      } else if (f.kind === 'spark') {
        f.vy -= (f.grav == null ? 9.5 : f.grav) * dt;
        f.mesh.position.x += f.vx * dt; f.mesh.position.y += f.vy * dt; f.mesh.position.z += f.vz * dt;
        f.mesh.material.opacity = Math.max(0, 1 - k);
        f.mesh.scale.setScalar((f.mesh.scale.x || 1) * (1 - k * 0.02));
      } else if (f.kind === 'slash') {
        var su = f.mesh.material && f.mesh.material.uniforms;
        if (su && su.uProg) {
          su.uProg.value = k;
          su.uFade.value = Math.pow(1 - k, 0.8);
        } else if (f.mesh.material) {
          f.mesh.material.opacity = 0.85 * (1 - k) * (1 - k);
          f.mesh.scale.setScalar(1 + k * 0.12);
        }
      } else if (f.kind === 'shockwave') {
        /* 속성 충격파 링 — 빠르게 퍼지고 가장자리가 사라지며 얇게 잔상 */
        var sFrom = f.fromScale || 0.4, sTo = f.toScale || 1.6;
        var sEase = 1 - Math.pow(1 - k, 2.2);
        f.mesh.scale.setScalar(sFrom + (sTo - sFrom) * sEase);
        f.mesh.material.opacity = (f.baseOp || 0.8) * Math.pow(1 - k, 1.7);
      } else if (f.kind === 'beam') {
        f.mesh.material.opacity = 0.9 * (1 - k);
        f.mesh.scale.x = 1 + k * 0.7; f.mesh.scale.z = 1 + k * 0.7;
      } else if (f.kind === 'trail') {
        /* 마법 투사체 꼬리 파편·피격 섬광(가산 스프라이트) — 살짝 남으며 작아지고 사라진다 */
        f.mesh.position.x += (f.vx || 0) * dt; f.mesh.position.y += (f.vy || 0) * dt; f.mesh.position.z += (f.vz || 0) * dt;
        f.mesh.material.opacity = (f.baseOp == null ? 0.72 : f.baseOp) * (1 - k) * (1 - k);
        var tsz = (f.s0 || 0.36) * (1 - 0.55 * k);
        f.mesh.scale.set(tsz, tsz, 1);
      } else if (f.kind === 'decal') {
        /* #88⑨ 바닥 마법진 — 빠르게 번지며 회전하고 부드럽게 소멸 */
        var dk = k < 0.14 ? k / 0.14 : 1;
        f.mesh.material.opacity = (f.baseOp == null ? 0.85 : f.baseOp) * dk * Math.pow(1 - k, 1.5);
        var ds = (f.s0 || 1) * (1 + k * (f.grow || 0.34));
        f.mesh.scale.set(ds, ds, 1);
        if (f.spin) f.mesh.rotation.z += f.spin * dt;
      } else if (f.kind === 'streak') {
        /* #88⑨ 직선 궤적 띠 — 길이 방향으로 빠르게 뻗고 페이드 */
        var ch0 = f.mesh.children[0];
        if (ch0 && ch0.material) ch0.material.opacity = (f.baseOp == null ? 0.9 : f.baseOp) * (k < 0.12 ? k / 0.12 : 1) * Math.pow(1 - k, 1.35);
        var se = 1 - Math.pow(1 - Math.min(1, k * 2.8), 2.2);
        f.mesh.scale.z = 0.22 + 0.78 * se;
      } else if (f.kind === 'meteor') {
        /* #88⑨ 운석 낙하 — 가속하며 착탄 지점으로 떨어진다 */
        var mk = Math.min(1, k), me = mk * mk;
        f.mesh.position.set(f.sx + (f.ex - f.sx) * me, f.sy + (f.ey - f.sy) * me, f.sz + (f.ez - f.sz) * me);
        if (f.gem) { f.gem.rotation.x += dt * 7.5; f.gem.rotation.y += dt * 5.2; }
        if (f.halo) f.halo.material.opacity = 0.5 * (0.6 + 0.4 * Math.sin(k * 28));
      } else if (f.kind === 'spellRipple') {
        /* 피격 마법 파문 — 가산 반투명 구 껍질이 빠르게 부풀다 가라앉는다 */
        var rEase = 1 - Math.pow(1 - k, 2.2);
        f.mesh.scale.setScalar((f.r0 || 0.14) + ((f.r1 || 1.0) - (f.r0 || 0.14)) * rEase);
        f.mesh.material.opacity = (f.baseOp == null ? 0.42 : f.baseOp) * Math.pow(1 - k, 1.7);
      }
      if (k >= 1) {
        WORLD.scene.remove(f.mesh);
        if (f.kind === 'streak' && f.mesh.children && f.mesh.children[0]) { try { f.mesh.children[0].geometry.dispose(); f.mesh.children[0].material.dispose(); } catch (e) {} }
        else if (f.kind === 'meteor') { f.mesh.traverse(function (o) { if (o.isSprite && o.material && o.material.dispose) { try { o.material.dispose(); } catch (e) {} } else if (o.geometry && f.kind !== 'spark') { try { o.geometry.dispose(); } catch (e) {} } if (o.material && o.material.dispose) { try { o.material.dispose(); } catch (e) {} } }); }
        if (f.mesh.geometry && f.kind !== 'spark' && f.kind !== 'streak' && f.kind !== 'meteor' && !f.mesh.isSprite) { try { f.mesh.geometry.dispose(); } catch (e) {} }
        if (f.mesh.material && f.mesh.material.dispose && f.kind !== 'meteor') { try { f.mesh.material.dispose(); } catch (e) {} }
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
  /* 2026-12-26 카메라 시점 3단 토글(12/25 정본 205·222행) — ① 3인칭 백뷰 ↔ ② 기본 쿼터뷰 ↔ ③ 넓은 전체뷰
   *   camViewSpec(mode) 가 현재 뷰의 { follow, dist, height, look, fov, min, max } 한 벌을 돌려준다(야외·새 존 공용). */
  function updateOutdoorCamera(dt) {
    /* 화면 가장자리 드래그 회전 */
    var edgeL = 36, edgeR = window.innerWidth - 36;
    if (keys['KeyZ'] || keys['Comma']) camYaw -= 1.4 * dt;
    if (keys['KeyX'] || keys['Period']) camYaw += 1.4 * dt;
    var cam = WORLD.cam;
    var spec = camViewSpec(A1.mode);
    /* #48 (2026-12-28) — 3인칭 백뷰 카메라 분리: 조이스틱/방향키 이동에 따라 카메라 yaw 가 같이 돌지 않는다.
     *   카메라 회전은 화면 드래그(우측 여백 · 데스크톱 우클릭 드래그 · Q/E 회전키)로만 한다. */
    var tx = player.x + Math.sin(camYaw) * spec.dist;
    var tz = player.z + Math.cos(camYaw) * spec.dist;
    var ty = WORLD.groundY(tx, tz) + spec.height;
    /* 헤드리스 QA(소프트 렌더)는 카메라 추종 지연을 없애 두 레이어(뒤 다크엔진 마을 · 위 r147 아바타)의 포즈가 항상 일치하게 한다 */
    var camK = navigator.webdriver ? 1 : (1 - Math.pow(0.0012, dt));
    camCur.lerp(new T.Vector3(tx, ty, tz), camK);
    cam.position.copy(camCur);
    /* #64 — 카메라 완전 고정형: 화면 흔들림 0 · 줌 펀치 없음 (FOV 는 뷰 스펙 고정) */
    if (Math.abs(cam.fov - spec.fov) > 0.05) { cam.fov = spec.fov; cam.updateProjectionMatrix(); }
    cam.lookAt(player.x, WORLD.groundY(player.x, player.z) + spec.look, player.z);
  }

  /* ------------------------------------------------------ HUD v3 레이아웃 (PR #806 act1_hud_v3.js 일원화)
   *  구 layoutHud() 결정론 배치·원형 미니맵·구 플로팅 조이스틱 핸들러는 비활성(제거) —
   *  hud.layout() · hud.setMinimapPainter() · hud.setCooldown() · onJoystick 으로 일원화.
   *  여기서는 QA·디버그 계약(A1.hudLayout / A1.layoutHud)을 HUD v3 실측값으로 맞추고,
   *  상호작용 프롬프트·강화 버튼을 하단 퀵슬롯 8칸 바로 위로 올린다. */
  var HUD = { joy: 92, slot: 34, atk: 68, mm: 78, fan: [], tray: [], joyTravel: 26, viewport: null, version: 'v3' };
  A1.hudLayout = HUD;

  function hudRectInfo(id, group) {
    var e = el(id); if (!e) return null;
    if (e.classList.contains('is-hidden') || e.classList.contains('a1-hidden') || !e.getClientRects().length) return null;
    var r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return { id: id, group: group, size: Math.round(r.width), cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2), left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) };
  }

  function layoutHud() {
    var h = hudApi();
    if (!h) return HUD;
    var m = h.layout();
    if (!m) return HUD;
    document.body.classList.toggle('a1-desk', !!m.desk);
    HUD.joy = m.joyBase; HUD.slot = m.slotSize; HUD.atk = m.atk; HUD.mm = m.mmSize; HUD.joyTravel = m.joyTravel || 0;
    HUD.viewport = { w: m.vw, h: m.vh, safe: m.safe, desk: m.desk };
    positionCamToggle(m);   /* 카메라 시점 3단 토글 버튼 — 우상단 아이콘 줄 [가방] 왼쪽 컴팩트 [📷 2/3] (#62) */
    /* #52 2026-12-28 — 공격 스킬 호 4개(orbit: 필살기·스킬2·강공격·스킬1) · 회피(tDodge)는 호에서 분리된 단독 버튼(dodge) */
    var fanIds = ['tAtk', 'hv3-tSkill3', 'hv3-tSkill2', 'tHeavy', 'hv3-tSkill1', 'tDodge', 'tAct'];
    HUD.fan = []; HUD.tray = [];
    fanIds.forEach(function (id) {
      var grp = id === 'tAtk' ? 'atk' : (id === 'tAct' ? 'act' : (id === 'tDodge' ? 'dodge' : 'orbit'));
      var info = hudRectInfo(id, grp); if (info) HUD.fan.push(info);
    });
    ['pBtnHp', 'pBtnMp'].forEach(function (id) { var info = hudRectInfo(id, 'tray'); if (info) { HUD.tray.push(info); HUD.fan.push(info); } });
    /* 프롬프트·강화 버튼 — 하단 퀵슬롯 8칸 + 그룹 라벨(요리·비약·탐험) 위에 둔다.
     *  #88② 2026-12-29 — "여신 초코에게 기도하기" 칩이 '비약' 슬롯·라벨을 덮던 겹침 제거(라벨 높이 ~17px만큼 더 올림) */
    var above = Math.round(m.safe.bottom + m.slotsBottom + m.slotSize + 8);
    var pr = el('a1Prompt'); if (pr) pr.style.bottom = (above + 16) + 'px';
    var up = el('a1Upgrade'); if (up) up.style.bottom = (above + 50) + 'px';
    /* #88① 토스트 — 상단 골드(0 G) 칩 바로 아래 얇은 1줄 배너로 배치 */
    var tst = el('a1Toast');
    if (tst) {
      var gEl = document.querySelector('#a1HudV3 [data-hv3id="gold"]');
      var gb = gEl ? gEl.getBoundingClientRect() : null;
      tst.style.top = Math.round((gb && gb.height > 0 ? gb.bottom : m.safe.top + 30) + 3) + 'px';
    }
    if (A1.questOpen) positionQuestPanel();
    return HUD;
  }
  A1.layoutHud = layoutHud;

  /* ── 쿨타임 원형 게이지(--cd 0..1 · conic-gradient) + 잔여 초 — HUD v3 setCooldown 으로 일원화 ── */
  function updateFanCooldown() {
    var h = hudApi(); if (!h) return;
    var c = CFG.CLASSES[S.classId];
    h.setCooldown('attack', player.atkCd / Math.max(0.05, c.attack.cd), player.atkCd);
    h.setCooldown('heavy', player.heavyCd / Math.max(0.05, c.heavy.cd), player.heavyCd);
    h.setCooldown('dodge', player.dodgeCd / Math.max(0.05, c.dodge.cd), player.dodgeCd);
    var sd1 = skillDef(1), sd2 = skillDef(2);
    if (sd1) h.setCooldown('skill1', S.unlocked.skillBook ? player.skill1Cd / Math.max(0.05, sd1.cd) : 0, S.unlocked.skillBook ? player.skill1Cd : 0);
    if (sd2) h.setCooldown('skill2', player.skill2Cd / Math.max(0.05, sd2.cd), player.skill2Cd);
    /* 12시 필살기 불씨 게이지·발광 상태 — 매 프레임 동기화(HUD 측 변경 감지로 DOM 부담 0) */
    if (h.setUlt) h.setUlt(S.ultGauge, S.unlocked.ult ? (S.ultGauge >= HF.gauge.max ? 'ready' : 'charging') : 'locked');
    pushSkillInfo();   /* 스킬 패널 — 해금 상태가 바뀌면 목록 갱신 */
  }

  /* ------------------------------------------------------ 미니맵 — HUD v3 사각 미니맵 페인터 (hud.setMinimapPainter)
   * 플레이어 점 · 오두막 · 대장간 · 모닥불 · 우물 · 몬스터 · 퀘스트 마커(밖이면 가장자리 화살표) */
  var mmLastT = -1;
  /* ── 2026-12-28 좌상단 HUD v2 — 미니맵 지형 scene (HUD 모듈 paintMinimapTerrain 으로 전달)
   *  · 방/마을/사냥터의 실제 월드 기준표(act1_config · act1_east_field_darkengine · act1_arden_road_darkengine)를
   *    그대로 담는다 — 지형 그리기는 act1_hud_v3.js 가 담당, 데이터·좌표 변환은 본편이 단일 기준. */
  function minimapTerrainScene(mode, c, u, cx, cy, sc, bounds) {
    var scn = { mode: mode, zoneId: EXT.zoneId || '', c: c, u: u, cx: cx, cy: cy, sc: sc, bounds: bounds, geo: { kind: mode, bounds: bounds } };
    var g = scn.geo;
    if (mode === 'indoor') {
      g.kind = 'cabin';
      g.chest = { x: W.cabin.chest.x, z: W.cabin.chest.z };
      g.door = { x: W.cabin.door.x, z: W.cabin.door.z, span: 0.53 };
    } else if (mode === 'chief') {
      var CHC = CFG.CHIEF_HOUSE || {};
      g.kind = 'chief';
      g.chief = CHC.chief ? { x: CHC.chief.x, z: CHC.chief.z } : { x: 0.62, z: -2.60 };
      g.door = CHC.doorIn ? { x: CHC.doorIn.x, z: CHC.doorIn.z } : { x: 4.0, z: 1.515 };
    } else if (mode === 'outdoor') {
      var CHM = CFG.CHIEF_HOUSE || {};
      g.kind = 'village';
      g.plaza = { x: W.plaza.x, z: W.plaza.z, r: 12.5 };
      g.cabin = { x: W.cabinExterior.x, z: W.cabinExterior.z };
      g.forge = { x: W.forge.x, z: W.forge.z };
      g.well = { x: W.well.x, z: W.well.z };
      g.chief = CHM.building ? { x: CHM.building.x, z: CHM.building.z } : null;
      g.campfire = WORLD.campfirePos || { x: 0.9, z: 1.2 };
      g.eastGate = { x: EAST_GATE.x, z: EAST_GATE.z, dirX: EAST_GATE.dirX, dirZ: EAST_GATE.dirZ, halfW: EAST_GATE.halfW };
      g.road = [[W.cabinExterior.doorX != null ? W.cabinExterior.doorX : W.cabinExterior.x, W.cabinExterior.doorZ != null ? W.cabinExterior.doorZ : W.cabinExterior.z], [-14.0, 10.2], [-9.2, 6.2], [-6.2, 3.2], [W.plaza.x, W.plaza.z + 2.5], [6.0, 1.5], [9.6, 0.2], [12.2, -0.6], [14.6, 0.6], [17.4, 2.0], [EAST_GATE.x, EAST_GATE.z]];
      g.toForge = [[0.5, 3.0], [3.3, 2.2], [4.3, -1.6], [W.forge.x - 0.4, W.forge.z + 1.6]];
      g.toChief = [[0.4, 3.4], [0.1, -1.2], [1.0, -6.9], [1.6, -10.4], [CHM.door ? CHM.door.x : 2.113, CHM.door ? CHM.door.z : -12.068]];
      g.toWell = [[0.5, 3.0], [-2.4, 1.8], [W.well.x + 0.4, W.well.z + 0.4]];
    } else if (mode === 'east' && EXT.eastMod) {
      var EF = EXT.eastMod, L = EF.LAYOUT || {};
      g.kind = 'east';
      g.bounds = (EF.COLLISION && EF.COLLISION.bounds) ? EF.COLLISION.bounds : bounds;
      g.path = (L.paths && L.paths[0] && L.paths[0].pts) || null;
      g.spur = (L.paths && L.paths[1] && L.paths[1].pts) || null;
      g.stream = EF.STREAM_PTS || null;
      g.bridge = L.bridge || null;
      g.camp = L.camp || null;
      g.tower = L.tower || null;
      g.arch = L.arch || null;
      g.gate = L.gate || null;
      g.portal = L.portal || null;
      g.tent = L.tent || null;
      g.trees = L.trees || null;
      g.circles = (EF.COLLISION && EF.COLLISION.circles) || null;
      g.zoneSplit = (EF.ZONES && EF.ZONES.pinehill && EF.ZONES.watchtower) ? [EF.ZONES.meadow.xMax, EF.ZONES.pinehill.xMax] : [46, 92];
    } else if (mode === 'road' && EXT.roadMod) {
      var RM = EXT.roadMod, fid = EXT.zoneId || 'sunset_road';
      var rxMax = fid === 'gate_hill_road' ? 164 : 171;
      var rpath = [], rriver = [];
      for (var rx = 3; rx <= rxMax; rx += 6) {
        rpath.push([rx, RM.pathZ ? RM.pathZ(fid, rx) : 1.5]);
        if (RM.riverCenterZ) rriver.push([rx, RM.riverCenterZ(fid, rx)]);
      }
      g.kind = 'road';
      g.path = rpath; g.river = rriver.length ? rriver : null;
      g.camps = (ROAD_SAFE[fid] && ROAD_SAFE[fid].camps) || [];
      var wpR = RM.WAYPOINTS_RESERVED && RM.WAYPOINTS_RESERVED[fid];
      g.waypoint = wpR ? { x: wpR.x, z: wpR.z } : null;
      g.gate = fid === 'gate_hill_road' ? { x: 166.4, z: 1.2 } : null;
    } else if (mode === 'inn') {
      g.kind = 'room';
      g.hatch = INN_HATCH ? { x: INN_HATCH.x, z: INN_HATCH.z } : null;
      g.exit = INN_EXIT ? { x: INN_EXIT.x, z: INN_EXIT.z } : null;
    } else if (mode === 'well') {
      g.kind = 'room';
      g.anchors = wellAnchors ? wellAnchors() : null;
    } else if (mode === 'dungeon') {
      g.kind = 'room';
      g.door = { x: 0, z: -11.4 };
    }
    return scn;
  }
  function paintMinimap(ctx, SZ) {
    if (!ctx) return;
    SZ = SZ || 192;
    var c = SZ / 2, u = SZ / 192, R = c - 5 * u;
    /* 배경 clearRect 는 HUD v3(paintMinimapBackdrop)가 담당 — 여기서 지우면 지형이 사라진다 */
    ctx.save();
    /* 2026-12-27 — 지형 배경은 HUD v3(paintMinimapBackdrop)가 먼저 불투명하게 깐다(X·+ 보조선 0).
     *  여기서는 실시간 마커만 또렷하게: 어두운 외곽 헤일로 + 밝은 채움 + 하이라이트로 대비를 올린다. */
    var indoor = A1.mode === 'indoor', chiefMode = A1.mode === 'chief', zmode = isNewZoneMode(A1.mode), cx, cy, sc;
    var zr = zmode ? zoneBoundsNow() : null;
    var rminX = chiefMode ? -4.0 : (zmode ? zr.minX : W.cabin.minX - 0.5), rmaxX = chiefMode ? 4.0 : (zmode ? zr.maxX : W.cabin.maxX + 0.9), rminZ = chiefMode ? -3.4 : (zmode ? zr.minZ : W.cabin.minZ - 0.5), rmaxZ = chiefMode ? 3.4 : (zmode ? zr.maxZ : W.cabin.maxZ + 0.5);
    if (indoor || chiefMode || zmode) {
      sc = (R * 1.95) / Math.max(rmaxX - rminX, rmaxZ - rminZ);   /* 1.72→1.95 — 지형 윤곽이 미니맵을 75% 이상 채워 읽힌다 */
      cx = (rminX + rmaxX) / 2; cy = (rminZ + rmaxZ) / 2;
    } else { cx = player.x; cy = player.z; sc = R / 17; }   /* 반경 17m 시야 */
    /* 2026-12-28 좌상단 HUD v2 — 지형(벽선·길·문·건물·오브젝트 윤곽)은 HUD 모듈이 그린다.
     *  좌표 변환(c·u·cx·cy·sc)과 실제 월드 지형 데이터(scene)를 넘겨 마커·플레이어 화살촉과 1:1 정합. */
    try {
      var hudMM = hudApi();
      if (hudMM && hudMM.drawMinimapTerrain) hudMM.drawMinimapTerrain(ctx, SZ, minimapTerrainScene(A1.mode || 'outdoor', c, u, cx, cy, sc, { minX: rminX, maxX: rmaxX, minZ: rminZ, maxZ: rmaxZ }));
    } catch (eMM) {}
    function X(x) { return c + (x - cx) * sc; }
    function Z(z) { return c + (z - cy) * sc; }
    function dot(x, y, r, fill, stroke) {
      /* 어두운 외곽 헤일로 → 채움 → 작은 상단 하이라이트 */
      ctx.beginPath(); ctx.arc(x, y, r + Math.max(1.2, 1.5 * u), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,6,4,.72)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = Math.max(1.1, 1.2 * u); ctx.strokeStyle = stroke || '#120e09'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.32, Math.max(0.8, r * 0.34), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.38)'; ctx.fill();
    }
    function questMark(x, z) {
      /* 금빛 다이아 목표 마커 — 은은한 금광 헤일로 + 앤틱 골드 베벨 다이아 + 밝은 금핵 (확정 시안 1:1) */
      var qx = X(x), qz = Z(z), dx = qx - c, dy = qz - c, d = Math.sqrt(dx * dx + dy * dy) || 0.001;
      var out = d > R - 12 * u;
      if (out) { var k = (R - 9 * u) / d; qx = c + dx * k; qz = c + dy * k; }
      var s = (out ? 7.8 : 7.2) * u;
      ctx.save(); ctx.translate(qx, qz);
      var halo = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, s * 3.1);
      halo.addColorStop(0, 'rgba(255,210,110,.40)'); halo.addColorStop(0.55, 'rgba(255,190,84,.15)'); halo.addColorStop(1, 'rgba(255,180,70,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, s * 3.1, 0, Math.PI * 2); ctx.fill();
      ctx.rotate(Math.PI / 4);
      var dg = ctx.createLinearGradient(-s, -s, s, s);
      dg.addColorStop(0, '#fff6d2'); dg.addColorStop(0.45, '#f4cc7c'); dg.addColorStop(1, '#b07a30');
      ctx.shadowColor = 'rgba(255,206,110,.9)'; ctx.shadowBlur = 7 * u;
      ctx.fillStyle = dg; ctx.strokeStyle = '#17100a'; ctx.lineWidth = 1.6 * u; ctx.lineJoin = 'miter';
      ctx.fillRect(-s, -s, s * 2, s * 2); ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff1bd'; ctx.strokeStyle = 'rgba(64,40,14,.78)'; ctx.lineWidth = Math.max(0.8, 0.95 * u);
      ctx.fillRect(-s * 0.46, -s * 0.46, s * 0.92, s * 0.92); ctx.strokeRect(-s * 0.46, -s * 0.46, s * 0.92, s * 0.92);
      ctx.fillStyle = 'rgba(255,252,236,.95)';
      ctx.fillRect(-s * 0.17, -s * 0.17, s * 0.34, s * 0.34);
      ctx.restore();
    }

    if (indoor) {
      /* 벽·문·창·벽난로·침대·상자·식탁·러그 윤곽은 지형 오버레이(mmCabinPlan)가 그린다 — 여기서는 상호작용 마커만 */
      dot(X(W.cabin.chest.x), Z(W.cabin.chest.z), 5.8 * u, INDOOR_STATE.chestDone ? '#7c7264' : '#ffd97a', '#17120b');
      dot(X(W.cabin.door.x), Z(W.cabin.door.z), 5.2 * u, WORLD.INDOOR.doorOpen ? '#9ad08e' : '#e2b65a', '#17120b');
      if (!S.quest[0].done) questMark(W.cabin.chest.x, W.cabin.chest.z);
      else questMark(W.cabin.door.x, W.cabin.door.z);
    } else if (chiefMode) {
      /* 촌장집 벽·책상·책장·문 윤곽은 지형 오버레이(mmChiefPlan)가 그린다 — 여기서는 상호작용 마커만 */
      dot(X(0.62), Z(-2.60), 5.6 * u, CHIEF_STATE.letterDone ? '#9ad08e' : '#ffd97a', '#17120b');
      dot(X(4.0), Z(1.515), 5.2 * u, '#e2b65a', '#17120b');
      if (!CHIEF_STATE.letterDone) questMark(0.62, -2.60);
      else if (S.quest[1].done && (!S.quest[4].done || !S.quest[7].done || !S.quest[9].done)) questMark(0.62, -2.60);
    } else if (zmode) {
      zoneMinimap(ctx, X, Z, sc, u, dot, rminX, rmaxX, rminZ, rmaxZ);
    } else {
      /* 야외 — 길·광장·개울·건물·우물·성문 윤곽은 지형 오버레이(mmVillagePlan)가 그린다.
       *  여기서는 랜드마크·몬스터·퀘스트 마커만. */
      var cf = WORLD.campfirePos || { x: 0, z: 0 };
      dot(X(W.cabinExterior.x), Z(W.cabinExterior.z), 6.4 * u, '#e8b658', '#17120b');
      dot(X(W.forge.x), Z(W.forge.z), 6 * u, '#f08a3e', '#17120b');
      dot(X(cf.x), Z(cf.z), 5.4 * u, '#ffc35a', '#17120b');
      dot(X(W.well.x), Z(W.well.z), 4.8 * u, '#6aa6dc', '#17120b');
      var CHM = CFG.CHIEF_HOUSE || {};
      if (CHM.building) dot(X(CHM.building.x), Z(CHM.building.z), 6 * u, '#9ec996', '#17120b');
      var questMob = null, qd = 1e9;
      mobs.forEach(function (m) {
        if (m.state === 'dead' || !mobInActiveZone(m)) return;
        var gx = m.group.position.x, gz = m.group.position.z;
        var col = m.type === 'bandit' ? '#ff6a4f' : (m.type === 'slime' ? '#a9cbe8' : '#e86352');
        dot(X(gx), Z(gz), (m.type === 'bandit' ? 6 : 5) * u, col, '#17120b');
        var wantBeast = S.q4Accepted && S.quest[3] && !S.quest[3].done && (m.enemyType === 'field_mouse' || m.enemyType === 'ash_slime' || m.enemyType === 'young_wolf' || m.type === 'dog' || m.type === 'slime');
        var wantGoblin = S.q6Accepted && S.quest[5] && !S.quest[5].done && m.enemyType === 'goblin';
        if (wantBeast || wantGoblin) {
          var dd = dist(gx, gz, player.x, player.z);
          if (dd < qd) { qd = dd; questMob = m; }
        }
      });
      var PLM = CFG.PILLAR || { x: 0, z: 0.5 };
      if (!S.quest[0].done) questMark(W.cabinExterior.doorX, W.cabinExterior.doorZ);
      else if (!S.quest[1].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
      else if (pillarActive()) questMark(PLM.x, PLM.z);
      else if (!S.quest[3].done) {
        if (S.q4Accepted && questMob) {
          var mgx = questMob.group.position.x, mgz = questMob.group.position.z;
          ctx.strokeStyle = 'rgba(255,230,170,.95)'; ctx.lineWidth = Math.max(1.6, 1.8 * u);
          ctx.beginPath(); ctx.arc(X(mgx), Z(mgz), 11 * u, 0, Math.PI * 2); ctx.stroke();
          questMark(mgx, mgz);
        } else if (S.q4Accepted) questMark(26, 0);
        else if (CHM.door) questMark(CHM.door.x, CHM.door.z);
      } else if (!S.quest[4].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
      else if (!S.quest[5].done) {
        if (S.q6Accepted && questMob) { questMark(questMob.group.position.x, questMob.group.position.z); }
        else if (!S.q6Accepted) questMark(W.forge.x, W.forge.z);
        else questMark(69, 1.0);
      } else if (!S.quest[6].done) questMark(W.forge.x, W.forge.z);
      else if (!S.quest[7].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
      else if (!S.quest[8].done) questMark(19.5, 2.6);
      else if (!S.quest[9].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
      if (pillarActive()) dot(X(PLM.x), Z(PLM.z), 6.2 * u, '#ffe9ad', '#17120b');
    }
    /* #58 발견한 숨은 비밀상자 · #18 동행 강아지 마커 */
    var dkmm = dogKit(); if (dkmm && dkmm.paintMinimap) { try { dkmm.paintMinimap(ctx, X, Z, sc, u, dot, A1.mode, EXT.zoneId); } catch (e) {} }
    /* #71+v2 플레이어 — 금빛 화살촉(앤틱 골드 그라데이션 + 은은한 금광 + 어두운 외곽선) + 작은 중심 점 */
    var ppx = Math.max(9 * u, Math.min(SZ - 9 * u, X(player.x)));
    var ppz = Math.max(9 * u, Math.min(SZ - 9 * u, Z(player.z)));
    ctx.save();
    ctx.translate(ppx, ppz); ctx.rotate(Math.atan2(Math.cos(player.yaw), Math.sin(player.yaw)));
    ctx.shadowColor = 'rgba(255,206,108,.90)'; ctx.shadowBlur = 7 * u;
    ctx.beginPath(); ctx.moveTo(18 * u, 0); ctx.lineTo(4.8 * u, -7.6 * u); ctx.lineTo(8.0 * u, 0); ctx.lineTo(4.8 * u, 7.6 * u); ctx.closePath();
    var arrowGrad = ctx.createLinearGradient(-7 * u, 0, 18 * u, 0);
    arrowGrad.addColorStop(0, '#b9873f'); arrowGrad.addColorStop(0.42, '#f0c877'); arrowGrad.addColorStop(0.8, '#ffe9b0'); arrowGrad.addColorStop(1, '#fff8dc');
    ctx.fillStyle = arrowGrad; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1.2, 1.5 * u); ctx.strokeStyle = 'rgba(24,15,7,.95)'; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(15 * u, 0); ctx.lineTo(6.4 * u, -3.6 * u);
    ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = 'rgba(255,250,230,.75)'; ctx.stroke();
    ctx.restore();
    dot(ppx, ppz, 3.2 * u, '#ffe9b0', '#2a1c0c');
    ctx.restore();
  }
  function mapPinKeyNow() {
    if (A1.mode === 'indoor') return 'cabin';
    if (A1.mode === 'chief') return 'chief';
    if (A1.mode === 'inn') return 'inn';
    if (A1.mode === 'well') return 'well';
    if (A1.mode === 'east' || A1.mode === 'road') return 'east';
    if (A1.mode === 'dungeon') return 'dungeon';
    if (S.zone === 'homestead' || S.zone === 'cabin') return 'cabin';
    return 'village';
  }
  function drawMinimap() {
    var h = hudApi(); if (!h) return;
    if (h.setMinimapMode) h.setMinimapMode(A1.mode || 'outdoor');   /* 지형 배경 모드(야외≠실내≠던전) 동기화 */
    if (h.setMapCurrent) h.setMapCurrent(mapPinKeyNow(), S.zoneName || null);   /* #71 전체 지도 현재 위치 핀 */
    h.drawMinimap();
  }
  A1.drawMinimap = drawMinimap;

  /* ------------------------------------------------------ HUD 겹침/화면이탈/개방면적 검사 (HUD v3 DOM) */
  var CLUSTER_IDS = ['tAtk', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tDodge', 'pBtnHp', 'pBtnMp', 'tAct'];
  function hudRects() {
    var list = [];
    function add(id, sel) {
      var e = (typeof sel === 'string') ? document.getElementById(sel) : sel;
      if (!e) return;
      if (e.classList.contains('a1-hidden') || e.classList.contains('is-hidden') || e.hidden) return;
      if (!e.getClientRects().length) return;
      var cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      if (id === 'a1Stick' && !e.classList.contains('is-on')) return;   /* 평소 숨는 플로팅 조이스틱 */
      var r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      list.push({ id: id, rect: r });
    }
    add('a1Status', document.querySelector('#a1HudV3 [data-hv3id="status"]'));
    add('a1Minimap', 'a1Minimap');
    add('a1CamToggle', 'a1CamToggle');
    add('hv3Gold', document.querySelector('#a1HudV3 [data-hv3id="gold"]'));
    add('a1BagBtn', 'a1BagBtn'); add('a1MenuRank', 'a1MenuRank'); add('a1MenuQuests', 'a1MenuQuests'); add('a1MenuSettings', 'a1MenuSettings');
    add('a1QuestToggle', 'a1QuestToggle');
    add('hv3AutoHunt', 'hv3AutoHunt');
    add('a1Quests', 'a1Quests');
    add('a1MenuPop', 'a1MenuPop');
    add('a1Upgrade', 'a1Upgrade'); add('a1Prompt', 'a1Prompt');
    add('hv3SlotRow', 'hv3SlotRow');
    CLUSTER_IDS.forEach(function (id) { add(id, id); });
    add('a1Stick', 'a1Stick');
    add('a1ExpBar', 'a1ExpBar');
    add('hv3Buff', 'hv3Buff');
    return list;
  }
  function checkLayout() {
    var rs = hudRects(), overlaps = [], oov = [];
    var vw = window.innerWidth, vh = window.innerHeight;
    var area = 0;
    function isCluster(id) { return CLUSTER_IDS.indexOf(id) >= 0; }
    for (var i = 0; i < rs.length; i++) {
      for (var j = i + 1; j < rs.length; j++) {
        var a = rs[i].rect, b = rs[j].rect;
        if (isCluster(rs[i].id) && isCluster(rs[j].id)) {
          /* 원형 버튼 쌍은 원(반지름) 기준 간격 — 중심 거리 − (r1+r2) */
          var d = Math.sqrt(Math.pow((a.left + a.right) / 2 - (b.left + b.right) / 2, 2) + Math.pow((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2, 2));
          var gap = d - (a.width / 2 + b.width / 2);
          if (gap < 2) overlaps.push(rs[i].id + '~' + rs[j].id + ':gap' + Math.round(gap));
          continue;
        }
        var ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        var iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ix > 6 && iy > 6) overlaps.push(rs[i].id + '~' + rs[j].id + ':' + Math.round(ix) + 'x' + Math.round(iy));
      }
      var r = rs[i].rect;
      if (r.left < -2 || r.top < -2 || r.right > vw + 2 || r.bottom > vh + 2) oov.push(rs[i].id);
      area += Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    }
    /* 중앙 개방 — 가로 25~70% · 세로 25~80% (상단 25%는 HUD 헤더 밴드, 우하단 30%는 HUD v3 원형 전투 클러스터)
     * 컨텍스트 1줄 안내(a1Prompt · a1Upgrade)는 퀵슬롯 바로 위에만 잠깐 뜨는 안내라 개방 판정에서 제외 */
    var cc = { l: vw * 0.25, r: vw * 0.70, t: vh * 0.25, b: vh * 0.80 };
    var centerHits = [];
    rs.forEach(function (o) {
      if (o.id === 'a1Prompt' || o.id === 'a1Upgrade') return;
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

  /* ------------------------------------------------------ 타격감 · 이펙트 · 음향 상태 (#64 QA 계약) */
  A1.hitfeelState = function () {
    var wobbleActive = 0, i;
    for (i = 0; i < mobs.length; i++) { if (mobs[i]._wobbleApplied) wobbleActive++; }
    return {
      cameraFixed: true,
      hitstop: { light: Math.round(HF.hitstop.light * 1000), heavy: Math.round(HF.hitstop.heavy * 1000), skill: Math.round(HF.hitstop.skill * 1000), crit: Math.round(HF.hitstop.crit * 1000), ult: Math.round(HF.hitstop.ult * 1000), lastMs: HF.lastHitstopMs, active: Math.max(0, Math.round(hitstopT * 1000) / 1000), events: HF.hitstopEvents, slowFrames: HF.slowFrames, last: HF.lastHitstop },
      flashMs: HF.flashMs, critMul: HF.critMul,
      hits: HF.hits, crits: HF.crits, ults: HF.ults, flashes: HF.flashes, lastHit: HF.lastHit,
      flash: { ms: HF.flashMs, count: HF.flashes, last: HF.lastFlash },
      wobble: { count: HF.wobbles, active: wobbleActive, durMs: 120, last: HF.lastWobble },
      vfx: { slashes: HF.slashes, shockwaves: HF.shockwaves, particles: HF.particles, bursts: HF.sparkBursts, byElement: Object.assign({}, HF.vfxByElement), last: HF.lastVfx },
      shake: { count: 0, lastAmp: 0, activeMs: 0, amp: 0, fixed: true },
      zoom: { count: 0, lastAmt: 0, activeMs: 0, fov: Math.round((WORLD.cam ? WORLD.cam.fov : CAM_FOV) * 100) / 100, fixed: true },
      sfx: { total: HF.sfx.total, last: HF.sfx.last, counts: Object.assign({}, HF.sfx.counts), stages: Object.assign({}, HF.sfx.stages), byFamily: Object.assign({}, HF.sfx.byFamily), byElement: Object.assign({}, HF.sfx.byElement), detail: Object.assign({}, HF.sfx.detail), lastDetail: HF.sfx.lastDetail, combo: HF.sfx.combo, pitchLog: HF.sfx.pitchLog.slice(), muted: !!(window.Act1Audio && window.Act1Audio.isMuted && window.Act1Audio.isMuted()) },
      gauge: { value: Math.round(S.ultGauge * 10) / 10, max: HF.gauge.max, lastGain: HF.gauge.lastGain, lastSpend: HF.gauge.lastSpend, fills: HF.gauge.fills },
      fxActive: fx.length, projectiles: projectiles.length,
      layers: HF.vfxLayers || 0, knockEvents: HF.knockEvents || 0, lastKnock: HF.lastKnock || null,
      steps: HF.steps || 0, dustPuffs: HF.dustPuffs || 0, lastStep: HF.lastStep || null,
      spellProjectile: { fired: SPELL.fired, trails: SPELL.trails, ripples: SPELL.ripples, lastKind: SPELL.lastKind, lastAt: SPELL.lastAt,
        live: projectiles.filter(function (p) { return !!p.spell; }).length, liveKind: (function () { for (var q = 0; q < projectiles.length; q++) if (projectiles[q].spell) return projectiles[q].mesh.userData.spell.kind; return null; })() },
      weaponFamily: weaponFamilyNow(), currentElement: attackElement('light')
    };
  };
  A1.hitfeelConfig = function () {
    return {
      elements: JSON.parse(JSON.stringify(ELEMENTS)), skillElements: Object.assign({}, SKILL_ELEMENT),
      hitstopMs: { light: Math.round(HF.hitstop.light * 1000), heavy: Math.round(HF.hitstop.heavy * 1000), skill: Math.round(HF.hitstop.skill * 1000), crit: Math.round(HF.hitstop.crit * 1000), ult: Math.round(HF.hitstop.ult * 1000) },
      wobbleMs: 120, flashMs: HF.flashMs, shakeAmp: 0, zoomAmt: 0
    };
  };
  /* #88-f QA — 이동 관성(가속·감속) · 발소리 · 발먼지 상태 */
  A1.movementState = function () {
    var vx = player.velX || 0, vz = player.velZ || 0;
    return {
      vel: Math.round(Math.sqrt(vx * vx + vz * vz) * 100) / 100, velX: Math.round(vx * 100) / 100, velZ: Math.round(vz * 100) / 100,
      speed: Math.round((S.speed || 0) * 100) / 100, actual: Math.round((player.moveSpeedActual || 0) * 100) / 100, intent: Math.round((player.moveSpeedIntent || 0) * 100) / 100,
      stepT: Math.round((player.stepT || 0) * 1000) / 1000, steps: HF.steps || 0, dustPuffs: HF.dustPuffs || 0, lastStep: HF.lastStep || null,
      accel: 30, decel: 26, mode: A1.mode
    };
  };
  /* QA — 속성별 VFX 미리보기(같은 실제 함수 경로로 검기·파편·충격파를 소환) */
  A1.qaTestVfx = function (element, kind) {
    var el = ELEMENTS[element] ? element : 'steel';
    var yaw = player.yaw, dx = Math.sin(yaw), dz = Math.cos(yaw);
    var gx = player.x + dx * 1.6, gz = player.z + dz * 1.6;
    spawnSlashFx(yaw, 2.7, 2.0, elementDef(el).main, { element: el, kind: kind || 'skill' });
    burstSparks(gx, WORLD.groundY(gx, gz) + 1.0, gz, kind || 'skill', false, el, dx, dz);
    shockwaveAt(gx, gz, el, 1.2, {});
    return { element: el, palette: elementDef(el), fxActive: fx.length, lastVfx: HF.lastVfx, lastSlash: A1.lastSlashFx };
  };
  /* QA — 몹 hit wobble · 플래시 실시간 프로브 */
  A1.mobHitState = function (aiId) {
    var m = null, i;
    if (aiId) m = mobByAiId(aiId);
    if (!m) { for (i = 0; i < mobs.length; i++) { if (mobs[i].wobbleState || mobs[i].flashT > 0) { m = mobs[i]; break; } } }
    if (!m) return null;
    var b = m._wobbleBase || { x: 0, z: 0 };
    return { aiId: m.aiId, enemyType: m.enemyType || m.type, wobbleActive: !!m._wobbleApplied, wobbleState: m.wobbleState || null, flashT: Math.round((m.flashT || 0) * 1000) / 1000, flashDur: m.flashDur || 0, flashPeak: m.flashPeak || 0, flashMats: m._flashMats ? m._flashMats.length : 0, bodyScaleY: m.body ? Math.round(m.body.scale.y * 1000) / 1000 : null, bodyOffset: m.body ? [Math.round((m.body.position.x - (b.x || 0)) * 1000) / 1000, Math.round((m.body.position.z - (b.z || 0)) * 1000) / 1000] : null };
  };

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
      /* PR #843·#844 본편 배선 상태(스탯·이동/공속·군마·저장/부활·서임) */
      wiredStats: A1.statsState(), wiredSave: A1.saveState(), wiredMount: A1.mountState(), wiredRespawn: A1.respawnState(), wiredRank: A1.rankCeremonyState(),
      cooldowns: { atk: Math.round(player.atkCd * 100) / 100, heavy: Math.round(player.heavyCd * 100) / 100, dodge: Math.round(player.dodgeCd * 100) / 100 },
      loopLock: LOOP_LOCK,
      heirloom: S.heirloom ? { stage: S.heirloom.stage, name: CFG.HEIRLOOM[S.classId][S.heirloom.stage - 1].name } : null,
      quests: CFG.QUESTS.map(function (q, i) { return { id: q.id, done: S.quest[i].done, count: S.quest[i].count, target: q.target }; }),
      subQuests: CFG.SUB_QUESTS.map(function (q, i) { return { id: q.id, title: q.title, done: S.subQuest[i].done, count: S.subQuest[i].count, target: q.target }; }),
      tracked: (function () { var tr = resolveTracked(); return tr ? { key: tr.key, kind: tr.kind, title: tr.quest.title } : null; })(),
      trackedExplicit: S.tracked || null,
      questTab: A1.questTab || 'main',
      guide: WORLD.guide ? JSON.parse(JSON.stringify(WORLD.guide.debug)) : null,
      guideTarget: A1.guideTarget ? { key: A1.guideTarget.key, mode: A1.guideTarget.mode, trail: !!A1.guideTarget.trail, markers: (A1.guideTarget.markers || []).length } : null,
      goddess: A1.goddessShrine(),
      autoHunt: A1.autoHuntState(),
      weaponFx: A1.weaponFxState ? A1.weaponFxState() : null,
      cabin: WORLD.cabinInfo ? WORLD.cabinInfo() : null,
      chief: WORLD.chiefInfo ? WORLD.chiefInfo() : null,
      hero: heroInfo(),
      armed: !!S.equipped.weapon,
      equipped: A1.equipmentSnapshot(),
      backpack: S.backpack.map(function (it) { return { id: it.id, name: it.name, slot: it.slot }; }),
      lastGearDrop: S.lastGearDrop || null,
      storyProgress: { q4Accepted: !!S.q4Accepted, q6Accepted: !!S.q6Accepted, act1Done: !!S.act1Done, storyClue: S.storyClue || null, skillBooks: (S.skillBooks || []).slice(), bossReward: S.bossReward || null },
      equipBonus: equipBonus(),
      def: Math.round((S.def || 0) * 10) / 10,
      weapon: { procVisible: !!(player.weapon && player.weapon.visible), rigArmed: !!(player.heroRig && player.heroRig.isArmed && player.heroRig.isArmed()) },
      stand: (player.heroRig && player.heroRig.standInfo) ? player.heroRig.standInfo() : null,
      peaceful: heroPeaceful(),
      combatT: Math.round(player.combatT * 100) / 100,
      joystick: A1.joyInfo(),
      hdHud: (typeof A1.hdHudInfo === 'function') ? A1.hdHudInfo() : null,
      audio: (window.Act1Audio && window.Act1Audio.debugState) ? window.Act1Audio.debugState() : null,
      audioZone: audioZoneLast,
      ai: {
        maxChasers: AGG.maxChasers, leashDist: AGG.leashDist, firstAttackDelay: AGG.firstAttackDelay, calmTime: AGG.calmTime, reAggroDelay: AGG.reAggroDelay, safeMargin: AGG.safeMargin,
        aggro: { dog: CFG.MONSTERS.dog.aggro, slime: CFG.MONSTERS.slime.aggro, bandit: CFG.MONSTERS.bandit.aggro },
        perType: (function () { var o = {}; Object.keys(CFG.MONSTERS).forEach(function (k) { o[k] = mobTune(k, CFG.MONSTERS[k]); }); return o; })(),
        chasers: AI.chasers, maxChasersSeen: AI.maxChasersSeen, releases: AI.releases, releasesByReason: AI.releasesByReason, lastRelease: AI.lastRelease,
        chaseStarts: AI.chaseStarts, attacks: AI.attacks, states: AI.states,
        chaserCap: (function () { var W = wired(); try { return W && W.enemyAI ? W.enemyAI.resolveChaserCap({ zone: 'field' }).cap : null; } catch (e) { return null; } })(),
        profiles: (function () { var W = wired(); try { return W && W.enemyAI ? W.enemyAI.ENEMY_PROFILES : null; } catch (e) { return null; } })(),
        engine: (function () { try { return AI_CTL ? AI_CTL.getState() : null; } catch (e) { return null; } })(),
        mobs: mobs.filter(function (m) { return m.state !== 'dead'; }).map(function (m) { return { type: m.type, enemyType: m.enemyType || null, aiType: m.aiType || null, aiId: m.aiId, zone: m.zone, x: Math.round(m.group.position.x * 100) / 100, z: Math.round(m.group.position.z * 100) / 100, state: m.state, hp: Math.round(m.hp), maxHp: m.maxHp, telegraph: !!m.telegraph, boss: !!(m.isDungeonBoss || (m.enemyType === 'scout_captain')), home: [Math.round(m.homeX * 100) / 100, Math.round(m.homeZ * 100) / 100], distHome: Math.round(dist(m.group.position.x, m.group.position.z, m.homeX, m.homeZ) * 100) / 100, engageT: Math.round(m.engageT * 100) / 100, calmT: Math.round(m.calmT * 100) / 100, releasedBy: m.releasedBy || null, glb: !!(m.group.userData && m.group.userData.glb) }; })
      },
      respawn: {
        delayMin: CFG.SPAWN_DELAY_MIN, delayVar: CFG.SPAWN_DELAY_VAR, guardRadius: RESPAWN_GUARD_RADIUS, queued: respawnQueue.length,
        delay: CFG.SPAWN_DELAY || null, returnFullHeals: AI.returnFullHeals || 0, dodgeIframeAvoids: AI.dodgeIframeAvoids || 0,
        queue: respawnQueue.map(function (q) { return { type: q.type, enemyType: q.enemyType || null, zone: q.zone || null, x: Math.round(q.x * 100) / 100, z: Math.round(q.z * 100) / 100, t: Math.round(q.t * 100) / 100, deferred: q.deferred || 0 }; }),
        deferred: AI.respawnsDeferred, done: AI.respawnsDone, lastDeferred: AI.respawnLastDeferred
      },
      autoAim: A1.autoAimState(), telegraph: A1.telegraphState(), drops: A1.dropSummary(), dungeon: A1.dungeonState(),
      fence: { blocked: FENCE.blocked, gate: FENCE.gate, side: FENCE.side, lastBlockedAt: FENCE.lastBlockedAt, inside: !!(WORLD.isInVillageSafeZone ? WORLD.isInVillageSafeZone(player.x, player.z, 0) : false) },
      occlusion: WORLD.occlusionInfo ? WORLD.occlusionInfo() : null,
      spawnGuard: {
        total: SPAWN.total, relocated: SPAWN.relocated, skipped: SPAWN.skipped, list: SPAWN.relocatedList.slice(),
        /* 스폰 가드 감사는 '홈(스폰 자리)' 기준 — 몹이 홈 반경 2.4m를 배회해도 금지 구역(밀밭·농가·개울)에 스폰된 몹은 0 */
        invalidAlive: (function () { var n = 0; for (var i = 0; i < mobs.length; i++) { var m = mobs[i]; if (m.state !== 'dead' && m.zone === 'village' && WORLD.isValidMonsterSpawn && !WORLD.isValidMonsterSpawn(m.homeX, m.homeZ, 0.3)) n++; } return n; })(),
        inSafeZone: (function () { var n = 0; if (A1.mode !== 'outdoor') return 0; for (var i = 0; i < mobs.length; i++) { var m = mobs[i]; if (m.state !== 'dead' && m.zone === 'village' && WORLD.isInVillageSafeZone && WORLD.isInVillageSafeZone(m.group.position.x, m.group.position.z, 0)) n++; } return n; })(),
        inWheatField: (function () { var n = 0; for (var i = 0; i < mobs.length; i++) { var m = mobs[i]; if (m.state !== 'dead' && m.zone === 'village' && WORLD.inWheatField && WORLD.inWheatField(m.homeX, m.homeZ, 0)) n++; } return n; })(),
        offenders: (function () { var list = []; for (var i = 0; i < mobs.length; i++) { var m = mobs[i]; if (m.state === 'dead' || m.zone !== 'village') continue; var gx = Math.round(m.group.position.x * 100) / 100, gz = Math.round(m.group.position.z * 100) / 100; var hx = Math.round(m.homeX * 100) / 100, hz = Math.round(m.homeZ * 100) / 100; var bad1 = WORLD.isValidMonsterSpawn && !WORLD.isValidMonsterSpawn(m.homeX, m.homeZ, 0.3); var bad2 = A1.mode === 'outdoor' && WORLD.isInVillageSafeZone && WORLD.isInVillageSafeZone(gx, gz, 0); var bad3 = WORLD.inWheatField && WORLD.inWheatField(m.homeX, m.homeZ, 0); if (bad1 || bad2 || bad3) list.push({ type: m.type, x: gx, z: gz, state: m.state, home: [hx, hz], bad1: !!bad1, bad2: !!bad2, bad3: !!bad3 }); } return list; })()
      },
      letter: { received: CHIEF_STATE.letterDone, popupOpen: !!LETTER_POP.open },
      /* 2026-12-26 — 1막 3단계 스토리 해금 · 타격감 5대 공식 · 귀환 포탈 */
      story: {
        unlocked: { attack: !!S.unlocked.attack, skillBook: !!S.unlocked.skillBook, skill2: !!S.unlocked.skill2, ult: !!S.unlocked.ult },
        skillBook: A1.skillBookState(), relic: A1.relicState(), relicPopOpen: !!RELIC_POP.open,
        ult: { gauge: Math.round(S.ultGauge * 10) / 10, ready: S.ultGauge >= HF.gauge.max, casts: HF.ults, fillMax: HF.gauge.max },
        skills: skillDef(1) ? [skillDef(1).name, skillDef(2).name] : null, ultName: ULT_DEF.name, ultCast: ULT_DEF.castName,
        cooldowns: { skill1: Math.round(player.skill1Cd * 100) / 100, skill2: Math.round(player.skill2Cd * 100) / 100 }
      },
      hitfeel: A1.hitfeelState(),
      portal: A1.portalState(),
      waypoint: A1.waypointState(),
      zoneExt: A1.zoneState ? A1.zoneState() : null,
      npcTalk: A1.npcTalkState(),
      kills: S.kills,
      zone: S.zone,
      zoneName: S.zoneName,
      playerPos: { x: Math.round(player.x * 100) / 100, z: Math.round(player.z * 100) / 100 },
      mobsAlive: mobsAlive,
      projectiles: projectiles.length,
      indoor: { chestDone: INDOOR_STATE.chestDone, cinemaDone: INDOOR_STATE.cinemaDone, doorOpen: WORLD.INDOOR.doorOpen },
      opening: A1.opening(),
      upgradeReady: A1.upgradeReady(),
      upgraded: S.upgraded,
      fps: Math.round(S.fps),
      frames: S.frames,
      renderer: { triangles: WORLD.renderer ? WORLD.renderer.info.render.triangles : null, calls: WORLD.renderer ? WORLD.renderer.info.render.calls : null },
      overlaps: A1.overlaps || [],
      outOfViewport: A1.outOfViewport || [],
      hud: {
        version: 'v3',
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
      camView: A1.camViewState ? A1.camViewState() : null,
      grounding: (function () {
        var pg = WORLD.groundY(player.x, player.z);
        var b = player.bobY || 0;
        var pErr = Math.abs((player.group.position.y - b) - pg);
        var alive = mobs.filter(function (m) { return m.state !== 'dead' && mobZoneOf(m) === activeMobZone(); });
        var mErr = 0, list = [];
        alive.forEach(function (m) {
          var gy = WORLD.groundY(m.group.position.x, m.group.position.z);
          var e = Math.abs((m.group.position.y - (m.bobY || 0)) - gy);
          if (e > mErr) mErr = e;
          list.push({ type: m.type, enemyType: m.enemyType || null, glb: !!(m.group.userData && m.group.userData.glb), x: Math.round(m.group.position.x * 100) / 100, z: Math.round(m.group.position.z * 100) / 100, groundY: Math.round(gy * 1000) / 1000, groupY: Math.round(m.group.position.y * 1000) / 1000, err: Math.round(e * 10000) / 10000 });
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

  /* ══════════════════════════════════════════════════════════════════════════
   * PR #844 — #4 자동 저장 · 이어하기 / #5 가벼운 사망 · 부활 (save_and_respawn.js)
   *  · autosave 이벤트: quest · upgrade · levelup · checkpoint · zone
   *  · 재접속 시 저장본이 있으면 「이어하기」 복원(직업이 같을 때) — 없으면 새로 시작
   *  · 사망 → 최근 모닥불/오두막 체크포인트 좌표로 HP/MP 풀 회복 복귀 · 장비/유품/골드 손실 0
   * ══════════════════════════════════════════════════════════════════════════ */
  var SAVE_UI = { last: null, count: 0, resumed: false, resumedAt: null, error: null, saveCount: 0, location: null };
  function itemByIdForSave(id) {
    if (!id) return null;
    if (id === 'heirloom') return heirloomItem();
    if (GEAR_ITEMS[id]) return GEAR_ITEMS[id];
    if (typeof CATALOG_BY_ID !== 'undefined' && CATALOG_BY_ID[id] && typeof cloneCatalog === 'function') return cloneCatalog(id);
    return null;
  }
  function saveSnapshot() {
    var W = wired();
    var eq = {};
    for (var i = 0; i < EQUIP_SLOT_IDS.length; i++) { var k = EQUIP_SLOT_IDS[i], it = S.equipped[k]; eq[k] = it ? (it.id || null) : null; }
    return {
      v: 1, savedAt: Date.now(), classId: S.classId, gender: S.gender, heroName: S.heroName,
      level: S.level, exp: S.exp, gold: S.gold, hp: Math.ceil(S.hp), mp: Math.floor(S.mp),
      /* #60 요리 재료(rawMeat·herb·mushroom)까지 S.mats 전체를 저장 — 구버전 키(rustIron·roughLeather)는 향상 유지 */
      mats: (function () { var m = { rustIron: S.mats.rustIron || 0, roughLeather: S.mats.roughLeather || 0 }; for (var mk in S.mats) { if (mk !== 'rustIron' && mk !== 'roughLeather' && (S.mats[mk] | 0) > 0) m[mk] = S.mats[mk] | 0; } return m; })(),
      potions: { hp: S.potions.hp || 0, mp: S.potions.mp || 0 },
      heirloom: S.heirloom ? { stage: S.heirloom.stage } : null, upgraded: !!S.upgraded, letter: !!S.letter, kills: S.kills || 0,
      quest: S.quest.map(function (q) { return { count: q.count, done: !!q.done }; }),
      subQuest: S.subQuest.map(function (q) { return { id: q.id, count: q.count, done: !!q.done }; }),
      tracked: S.tracked || null,
      unlocked: { attack: !!S.unlocked.attack, skillBook: !!S.unlocked.skillBook, skill2: !!S.unlocked.skill2, ult: !!S.unlocked.ult },
      relic: S.relic || null, ultGauge: S.ultGauge || 0,
      /* 2026-12-28 #54·#55·#56 — 여신 각성/가호 버프 · 10단계 퀘스트 플래그 · 단서 · 정찰대장 보상 */
      goddess: { awakened: !!(S.goddess && S.goddess.awakened), buffUntil: (S.goddess && S.goddess.buffUntil) || 0 },
      q4Accepted: !!S.q4Accepted, q6Accepted: !!S.q6Accepted, pillarNotice: !!S.pillarNotice, act1Done: !!S.act1Done,
      storyClue: S.storyClue || null, skillBooks: (S.skillBooks || []).slice(), bossReward: S.bossReward || null,
      waypoints: { village: !!WPS.discovered.village, watchtower: !!WPS.discovered.watchtower, ardenOuter: !!WPS.ardenOuter },
      equipped: eq, backpack: S.backpack.map(function (it) { return it && it.id || null; }),
      stats: (W && W.stats && W.stats.serialize) ? W.stats.serialize() : null,
      respawn: (W && W.respawn && W.respawn.serialize) ? W.respawn.serialize() : null,
      /* #67 이어하기 — 마지막 저장 위치(존·좌표·방향) + 오두막/촌장집 진행 상태 */
      location: saveLocationSnapshot(),
      cabinState: { cinemaDone: !!INDOOR_STATE.cinemaDone, chestDone: !!INDOOR_STATE.chestDone, doorOpen: !!WORLD.INDOOR.doorOpen },
      chiefLetter: !!CHIEF_STATE.letterDone,
      /* #18·#58·#60 동행 강아지 · 요리 · 비밀상자 진행 */
      dogKitchen: (function () { var dkd = dogKit(); return dkd ? dkd.serialize() : null; })()
    };
  }
  /** 현재 진행 위치 스냅샷 — 타이틀 요약(지역) · ?mode=continue 복귀 좌표 단일 기준. */
  function saveLocationSnapshot() {
    try {
      var zid = null;
      if (A1.mode === 'indoor') zid = 'cabin';
      else if (A1.mode === 'chief') zid = 'chief_house';
      else if (A1.mode === 'outdoor') zid = 'village';
      else if (A1.mode === 'east') zid = 'east_field';
      else if (A1.mode === 'road') zid = EXT.zoneId || null;
      else if (A1.mode === 'inn') zid = 'inn';
      else if (A1.mode === 'well') zid = 'well_secret';
      else if (A1.mode === 'dungeon') zid = EXT.zoneId || null;
      return {
        zoneId: zid, mode: A1.mode || null,
        x: Math.round(player.x * 1000) / 1000, z: Math.round(player.z * 1000) / 1000, yaw: Math.round(player.yaw * 1000) / 1000,
        label: S.zoneName || null, zone: S.zone || null
      };
    } catch (e) { return null; }
  }
  function autosave(event) {
    var W = wired(); if (!W || !W.save) return null;
    try {
      var r = W.save.autosave(event, saveSnapshot());
      if (r && r.ok) { SAVE_UI.count = r.autoSaveCount || (SAVE_UI.count + 1); SAVE_UI.last = { event: event, savedAt: r.savedAt, labelKo: r.labelKo, autoSaveCount: r.autoSaveCount, bytes: r.bytes }; SAVE_UI.saveCount = SAVE_UI.count; }
      else if (r) SAVE_UI.error = r.reason || 'save_failed';
      return r;
    } catch (e) { SAVE_UI.error = String(e && e.message || e); return null; }
  }
  function applySavePayload(p) {
    if (!p || p.v !== 1) return false;
    if (p.classId && p.classId !== S.classId) return false;
    var W = wired();
    if (p.level && p.level >= 1 && p.level <= CFG.MAX_LEVEL) S.level = p.level;
    if (Number.isFinite(p.exp)) S.exp = p.exp;
    if (Number.isFinite(p.gold)) S.gold = p.gold;
    if (p.mats) {
      S.mats.rustIron = Math.max(0, p.mats.rustIron || 0); S.mats.roughLeather = Math.max(0, p.mats.roughLeather || 0);
      for (var mk2 in p.mats) { if (mk2 !== 'rustIron' && mk2 !== 'roughLeather' && Number.isFinite(p.mats[mk2])) S.mats[mk2] = Math.max(0, p.mats[mk2] | 0); }
    }
    if (p.potions) { S.potions.hp = Math.max(0, p.potions.hp || 0); S.potions.mp = Math.max(0, p.potions.mp || 0); }
    S.heirloom = p.heirloom && p.heirloom.stage ? { stage: p.heirloom.stage } : null;
    S.upgraded = !!p.upgraded; S.letter = !!p.letter; S.kills = Number.isFinite(p.kills) ? p.kills : 0;
    if (Array.isArray(p.quest)) {
      if (p.quest.length === 4 && CFG.QUESTS.length === 10) {
        /* 구 4단계 저장 → #55 10단계 순차 퀘스트 이관 (0→0 · 3→1 · 1→3 · 2→6) */
        var oldMap = { 0: 0, 3: 1, 1: 3, 2: 6 };
        var oldQ = p.quest.slice();
        S.quest = CFG.QUESTS.map(function () { return { count: 0, done: false }; });
        Object.keys(oldMap).forEach(function (k) { var oi = +k, ni = oldMap[k], oq = oldQ[oi]; if (oq && oq.done) { S.quest[ni].done = true; S.quest[ni].count = CFG.QUESTS[ni].target; } });
        if (S.quest[0].done) { S.quest[1].done = true; S.quest[1].count = 1; CHIEF_STATE.letterDone = true; CHIEF_MEET.done = true; }
        if (S.quest[3].done) S.q4Accepted = true;
      } else {
        p.quest.forEach(function (q, i) { if (S.quest[i] && q) S.quest[i] = { count: q.count || 0, done: !!q.done }; });
      }
    }
    if (Array.isArray(p.subQuest)) p.subQuest.forEach(function (q, i) { if (S.subQuest[i] && q) S.subQuest[i] = { id: S.subQuest[i].id, count: q.count || 0, done: !!q.done }; });
    S.tracked = p.tracked || null;
    if (p.unlocked) S.unlocked = { attack: !!p.unlocked.attack, skillBook: !!p.unlocked.skillBook, skill2: !!p.unlocked.skill2, ult: !!p.unlocked.ult };
    S.relic = p.relic || null; S.ultGauge = Number.isFinite(p.ultGauge) ? p.ultGauge : 0;
    /* #54·#55·#56 복원 */
    if (p.goddess && typeof p.goddess === 'object') S.goddess = { awakened: !!p.goddess.awakened, buffUntil: Number(p.goddess.buffUntil) || 0 };
    if (S.quest[1] && S.quest[1].done) { CHIEF_STATE.letterDone = true; if (!CHIEF_MEET.done) { CHIEF_MEET.done = true; } }
    if (S.quest[2] && S.quest[2].done && !S.goddess.awakened) S.goddess.awakened = true;
    S.q4Accepted = !!p.q4Accepted || !!(S.quest[3] && S.quest[3].done);
    S.q6Accepted = !!p.q6Accepted || !!(S.quest[5] && (S.quest[5].done || S.quest[5].count > 0));
    S.pillarNotice = !!p.pillarNotice || !!(S.quest[1] && S.quest[1].done);
    S.act1Done = !!p.act1Done || !!(S.quest[9] && S.quest[9].done);
    S.storyClue = p.storyClue || null;
    S.skillBooks = Array.isArray(p.skillBooks) ? p.skillBooks.slice() : [];
    S.bossReward = p.bossReward || null;
    if (S.bossReward && S.bossReward.claimed) { EXT.east.bossIntroDone = true; EXT.east.bossDefeated = true; }
    if (p.waypoints) {
      WPS.discovered.village = !!p.waypoints.village; WPS.discovered.watchtower = !!p.waypoints.watchtower; WPS.ardenOuter = !!p.waypoints.ardenOuter;
      if (WPS.portals.village) { try { WPS.portals.village.setAwake(!!WPS.discovered.village, true); } catch (e) {} }
      if (WPS.portals.watchtower) { try { WPS.portals.watchtower.setAwake(!!WPS.discovered.watchtower, true); } catch (e2) {} }
    }
    if (p.equipped) {
      S.equipped = makeEmptyEquipped();
      EQUIP_SLOT_IDS.forEach(function (k) { var it = itemByIdForSave(p.equipped[k]); if (it && it.slot === k) S.equipped[k] = it; });
    }
    if (Array.isArray(p.backpack)) {
      S.backpack = [];
      p.backpack.forEach(function (id) { var it = itemByIdForSave(id); if (it) S.backpack.push(it); });
    }
    if (W && p.stats && W.playerStats && typeof W.playerStats.restorePlayerStats === 'function') {
      try { W.stats = W.playerStats.restorePlayerStats(p.stats, { maxLevel: CFG.MAX_LEVEL }); } catch (e) { /* noop */ }
    }
    if (W && W.respawn && p.respawn && typeof W.respawn.restore === 'function') { try { W.respawn.restore(p.respawn); } catch (e2) {} }
    /* 오두막·촌장집 진행 상태 복원(구버전 저장본에 없으면 기존 값 유지) */
    if (p.cabinState && typeof p.cabinState === 'object') {
      INDOOR_STATE.cinemaDone = !!p.cabinState.cinemaDone;
      INDOOR_STATE.chestDone = !!p.cabinState.chestDone;
      INDOOR_STATE.doorOpen = !!p.cabinState.doorOpen;
      try { if (WORLD.INDOOR) WORLD.INDOOR.doorOpen = INDOOR_STATE.doorOpen; } catch (e3) {}
      try { if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(INDOOR_STATE.chestDone ? 1 : 0); } catch (e4) {}
    } else if (p.heirloom) { INDOOR_STATE.chestDone = true; INDOOR_STATE.cinemaDone = true; }
    if (p.chiefLetter !== undefined) CHIEF_STATE.letterDone = CHIEF_STATE.letterDone || !!p.chiefLetter;
    else if (p.letter) CHIEF_STATE.letterDone = true;
    if (CHIEF_STATE.letterDone && !CHIEF_MEET.done) CHIEF_MEET.done = true;
    /* #54 복원 직후 10단계 퀘스트 기준으로 여신 각성·빛기둥 상태 보정 */
    if (S.quest[2] && S.quest[2].done) S.goddess.awakened = true;
    recalcStats();
    S.hp = Math.min(S.maxHp, Math.max(1, Number.isFinite(p.hp) ? p.hp : S.maxHp));
    S.mp = Math.min(S.maxMp, Math.max(0, Number.isFinite(p.mp) ? p.mp : S.maxMp));
    refreshHeirloomItem();
    /* #18·#58·#60 동행 강아지 · 요리 · 비밀상자 복원 (없는 구버전 저장본이면 기존 상태 유지) */
    if (p.dogKitchen) { var dkr = dogKit(); if (dkr && dkr.restore) { try { dkr.restore(p.dogKitchen); } catch (e6) {} } }
    return true;
  }
  function initSave() {
    var W = wired(); if (!W || !W.save) return false;
    try {
      var r = W.save.resume();
      if (r && r.canResume && r.payload) {
        var ok = applySavePayload(r.payload);
        if (ok) {
          SAVE_UI.resumed = true; SAVE_UI.resumedAt = r.savedAt || null;
          SAVE_UI.location = (r.payload && r.payload.location && typeof r.payload.location === 'object') ? r.payload.location : null;
          attachWeapon(); syncHeroEquipment();
          if (typeof syncGoddessWorld === 'function') syncGoddessWorld();
          if (typeof recalcStats === 'function') recalcStats();
          toast(icoSvg('lantern') + ' 이어하기 — 저장된 여정을 이어갑니다 (Lv ' + S.level + ')' + (r.recovered ? ' · 백업 복구' : ''));
          return true;
        }
      }
    } catch (e) { SAVE_UI.error = String(e && e.message || e); }
    return false;
  }
  function finishRespawn() {
    var W = wired();
    /* 2026-12-28 — 연결 가도(노을 가도 · 성문 언덕길) 사망: 라우터 파이프라인으로 가도 입구에서 가벼운 부활 */
    if (A1.mode === 'road') {
      var rfid = EXT.zoneId || 'sunset_road';
      S.hp = S.maxHp; S.mp = S.maxMp; S.dead = false;
      try { if (W && W.respawn && W.respawn.respawn) { W.respawn.respawn({ hp: 0, maxHp: Math.ceil(S.maxHp), mp: 0, maxMp: Math.ceil(S.maxMp), x: player.x, z: player.z, yaw: player.yaw, gold: S.gold, dead: true, equipment: A1.equipmentSnapshot(), relics: S.relic ? [S.relic.id] : [], heirlooms: S.heirloom ? ['heirloom' + S.heirloom.stage] : [] }); } } catch (eR) {}
      if (rfid === 'gate_hill_road') zoneTravel('sunset_road', 'fromGateHill', { via: 'respawn' });
      else zoneTravel('east_field', 'fromSunsetRoad', { via: 'respawn' });
      player.group.position.set(player.x, WORLD.groundY(player.x, player.z), player.z);
      toast(icoSvg('lantern') + ' 가벼운 부활 — 연결 가도 입구에서 다시 일어났다 · 장비 · 유품 · 골드 손실 0');
      autosave('checkpoint');
      A1.updateHud();
      return;
    }
    var rx = 2, rz = 2.5, ry = 0, cp = null, rb = null;
    if (W && W.respawn && W.respawn.respawn) {
      try {
        var pObj = { hp: 0, maxHp: Math.ceil(S.maxHp), mp: 0, maxMp: Math.ceil(S.maxMp), x: player.x, z: player.z, yaw: player.yaw, gold: S.gold, dead: true,
          equipment: A1.equipmentSnapshot(), relics: S.relic ? [S.relic.id] : [], heirlooms: S.heirloom ? ['heirloom' + S.heirloom.stage] : [] };
        rb = W.respawn.respawn(pObj);
        if (rb && rb.ok) {
          cp = rb.checkpoint; rx = pObj.x; rz = pObj.z;
          S.hp = S.maxHp; S.mp = S.maxMp;
          if (typeof pObj.yaw === 'number') player.yaw = pObj.yaw;
          if (cp.zone === 'east_field' && A1.mode !== 'east') enterZoneDirect('east_field', { x: rx, z: rz, yaw: player.yaw, spawnTag: 'safe_camp_respawn' }, { zoneName: '모닥불 야영지', zoneSub: '등불 안전지대 — 숨을 고르고 다시 일어섰다' });
          else if (cp.zone === 'village' && A1.mode !== 'outdoor') enterZoneDirect('village', { x: rx, z: rz, yaw: player.yaw, spawnTag: 'town_portal_return' }, { zoneName: '작은 고향 마을', zoneSub: '모닥불이 덥혀 주는 광장' });
        }
      } catch (e) { SAVE_UI.error = String(e && e.message || e); rb = null; }
    }
    if (!rb || !rb.ok) { rx = 2; rz = 2.5; cp = null; if (A1.mode === 'east') { rx = 68.6; rz = -1.4; } }
    ry = (A1.mode === 'outdoor' || A1.mode === 'east') ? WORLD.groundY(rx, rz) : 0;
    player.x = rx; player.z = rz;
    player.group.position.set(rx, ry, rz);
    player.group.rotation.z = 0;
    doorSpawnBump();   /* 부활 스폰 세대 — 문 재무장 재판정 */
    if (cp && cp.zone === 'east_field') setZone('east', '모닥불 야영지', '등불 안전지대 — 숨을 고르고 다시 일어섰다');
    else if (A1.mode === 'east') setZone('east', '모닥불 야영지', '등불 안전지대 — 숨을 고르고 다시 일어섰다');
    else setZone('village', '작은 고향 마을', '모닥불이 덥혀 주는 광장');
    toast(icoSvg('lantern') + ' 가벼운 부활 — ' + (cp ? cp.nameKo : '모닥불') + ' · 장비 · 유품 · 골드 손실 0');
    autosave('checkpoint');
    A1.updateHud();
  }
  A1.saveNow = function () { return autosave('manual'); };
  A1.saveState = function () {
    var W = wired();
    var st = null; try { st = W && W.save ? W.save.getState() : null; } catch (e) {}
    return { last: SAVE_UI.last, count: SAVE_UI.count, resumed: SAVE_UI.resumed, resumedAt: SAVE_UI.resumedAt, error: SAVE_UI.error, save: st,
      bootMode: BOOT_MODE, location: SAVE_UI.location, restored: BOOT_SAVE_META.restored === true,
      restoredZone: BOOT_SAVE_META.zoneId || null, restoredPos: BOOT_SAVE_META.restored ? { x: BOOT_SAVE_META.x, z: BOOT_SAVE_META.z } : null, restoreReason: BOOT_SAVE_META.reason || null, keptSave: BOOT_SAVE_META.keptSave || null };
  };
  A1.respawnState = function () {
    var W = wired(); var st = null; try { st = W && W.respawn ? W.respawn.getState() : null; } catch (e) {}
    return st;
  };
  A1.simulateDeath = function () { if (S.dead) return false; S.hp = 0; S.dead = true; S.deadT = 0.25; var W = wired(); if (W && W.respawn) { try { W.respawn.die({ hp: 0, maxHp: S.maxHp, mp: S.mp, maxMp: S.maxMp, x: player.x, z: player.z, yaw: player.yaw, gold: S.gold, equipment: A1.equipmentSnapshot(), relics: S.relic ? [S.relic.id] : [], heirlooms: S.heirloom ? ['heirloom' + S.heirloom.stage] : [] }); } catch (e) {} } return true; };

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
    if (idx === 0) {
      if (!S.heirloom) S.heirloom = { stage: 1 };
      if (!allOwnedGear().some(function (g) { return g.kind === 'heirloom'; })) grantGear(heirloomItem());   // 무기 슬롯 빈 상태 → 자동 장착
      INDOOR_STATE.chestDone = true; INDOOR_STATE.cinemaDone = true; if (WAKE.active) finishWake('auto');
      CHEST_CINE.active = false; CHEST_CINE.phase = 'idle'; A1.openingState = 'free';
      afterEquipmentChange();
      if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(1);
    }
    /* #55 10단계 — QA·이관용 플래그 연동 */
    if (idx === 1) { CHIEF_STATE.letterDone = true; CHIEF_MEET.done = true; S.letter = true; S.unlocked.skillBook = true; }
    if (idx === 6) { unlockSkill2('forceQuest'); }
    if (idx === 2) { S.goddess.awakened = true; if (!S.relic) { S.relic = { id: 'goddess_lantern', name: '여신의 등불', stage: 1, grantedAt: nowMs() }; S.unlocked.ult = true; } syncGoddessWorld(); }
    if (idx === 3) S.q4Accepted = true;
    if (idx === 5) S.q6Accepted = true;
    if (idx === 6) { if (!S.upgraded) { S.upgraded = true; S.heirloom = { stage: 2 }; refreshHeirloomItem(); afterEquipmentChange(); } }
    if (idx === 8) { S.bossReward = S.bossReward || { claimed: true, at: nowMs(), gear: null, source: 'qa' }; S.storyClue = S.storyClue || { id: 'ardens_sealed_order', name: '아덴성 인장이 찍힌 명령서', at: nowMs() }; EXT.east.bossIntroDone = true; EXT.east.bossDefeated = true; }
    if (idx === 9) S.act1Done = true;
    A1.updateHud();
  };
  A1.giveMats = function () {
    S.mats.rustIron = Math.max(S.mats.rustIron, 8);
    S.mats.roughLeather = Math.max(S.mats.roughLeather, 4);
    S.gold = Math.max(S.gold, 150);
    A1.updateHud();
  };
  A1.warp = function (x, z) {
    if (WAKE.active) finishWake('warp');
    player.x = x; player.z = z;
    if (A1.mode === 'indoor') { player.x = clamp(x, W.cabin.minX, W.cabin.maxX); player.z = clamp(z, W.cabin.minZ, W.cabin.maxZ); }
    if (A1.mode === 'chief') { player.x = clamp(x, -3.74, 3.74); player.z = clamp(z, -3.14, 3.14); }
    if (isNewZoneMode(A1.mode)) { var zb = zoneBoundsNow(); player.x = clamp(x, zb.minX, zb.maxX); player.z = clamp(z, zb.minZ, zb.maxZ); }
  };
  A1.openDoor = function () { WORLD.INDOOR.doorOpen = true; };
  /* QA·캡처 — 다크엔진 마을을 현재 카메라 포즈로 지금 한 번 갱신 렌더 */
  A1.forceVillageRender = function () { return WORLD.forceVillageRender ? WORLD.forceVillageRender() : false; };
  A1.forceCabinRender = function () { return WORLD.forceCabinRender ? WORLD.forceCabinRender() : false; };
  A1.forceChiefRender = function (t) { return WORLD.forceChiefRender ? WORLD.forceChiefRender(t) : false; };
  A1.setZone = setZone;
  A1.setCamYaw = function (y) { camYaw = y; };
  A1.setCamDist = function (d) { var sp = camViewSpec(A1.mode); camDist = clamp(d, sp.min, sp.max); };
  A1.player = player;
  A1.spawnMob = spawnMob;
  A1.qaRespawn = function (idx, t) {
    if (typeof idx === 'number' && respawnQueue[idx] && typeof t === 'number') respawnQueue[idx].t = t;
    return respawnQueue.map(function (q) { return { type: q.type, enemyType: q.enemyType || null, zone: q.zone || null, x: Math.round(q.x * 100) / 100, z: Math.round(q.z * 100) / 100, t: Math.round(q.t * 100) / 100, deferred: q.deferred || 0 }; });
  };
  A1.qaMobById = function (aiId) {
    var m = mobByAiId(aiId); if (!m) return null;
    return { aiId: m.aiId, enemyType: m.enemyType, zone: m.zone, state: m.state, hp: Math.round(m.hp), maxHp: m.maxHp, x: Math.round(m.group.position.x * 100) / 100, z: Math.round(m.group.position.z * 100) / 100, homeX: m.homeX, homeZ: m.homeZ, telegraph: !!m.telegraph, glb: !!(m.group.userData && m.group.userData.glb), boss: !!m.isDungeonBoss };
  };
  A1.qaHurtMob = function (aiId, dmg) {
    var m = mobByAiId(aiId); if (!m) return null;
    var before = m.hp; hitMob(m, Number(dmg) || 1, { kind: 'light' });
    return { aiId: aiId, before: Math.round(before), after: Math.round(m.hp), state: m.state };
  };
  A1.qaSetMobHp = function (aiId, hp) { var m = mobByAiId(aiId); if (!m) return null; m.hp = clamp(Number(hp), 1, m.maxHp); updateMobBar(m); return Math.round(m.hp); };
  /* 동료 시스템(act1_companions.js) 전용 API — 경량 몹 목록 · 동료 타격 */
  A1.companionMobs = companionMobs;
  A1.companionHitMob = function (aiId, dmg, opts) { var m = mobByAiId(aiId); if (!m) return null; return companionHitMob(m, dmg, opts); };
  A1.qaSpots = function () { return (EXT.dgMod && EXT.dgMod.DUNGEON_GLB_SPOTS) ? JSON.parse(JSON.stringify(EXT.dgMod.DUNGEON_GLB_SPOTS)) : null; };
  A1.qaWeaponSpec = function (heavy) { var s = weaponAtkSpec(!!heavy); return { range: s.range, arc: s.arc, arcDeg: s.arcDeg, ranged: s.ranged, dmgMul: s.dmgMul, weaponClass: s.weaponClass, weaponNameKo: s.weaponNameKo, projectile: s.projectile }; };
  A1.qaGrantCatalog = function (id) { var it = cloneCatalog(id); if (!it) return null; return grantGear(it); };
  A1.qaEquipCatalog = function (id) {
    var it = null, i;
    for (i = 0; i < S.backpack.length; i++) if (S.backpack[i].id === id) { it = S.backpack[i]; break; }
    if (!it) { var g = cloneCatalog(id); if (!g) return null; grantGear(g); for (i = 0; i < S.backpack.length; i++) if (S.backpack[i].id === id) { it = S.backpack[i]; break; } }
    if (!it) return null;
    return equipGear(it);
  };
  A1.qaUnequip = function (slot) { return unequipGear(slot); };
  A1.qaResetCooldowns = function () { player.atkCd = 0; player.heavyCd = 0; player.skill1Cd = 0; player.skill2Cd = 0; player.dodgeCd = 0; player.heavyWindupT = 0; return true; };
  /* QA — AI 공격 확정(onAttack)와 같은 경로(바닥 붉은 전조 + pendingDmgT → hurtPlayer/iframe)를 직접 발동 */
  A1.qaForceTelegraph = function (aiId) {
    var m = aiId ? mobByAiId(aiId) : null;
    if (!m) { for (var i = 0; i < mobs.length; i++) { if (mobs[i].state !== 'dead' && mobs[i].state !== 'return' && mobInActiveZone(mobs[i])) { m = mobs[i]; break; } } }
    if (!m) return null;
    m.atkAnimT = m.cfg.windup; m.pendingDmgT = m.cfg.windup; m.state = 'attack'; m.attackT = 0;
    showMobTelegraph(m, m.cfg.attackRange, m.cfg.windup);
    return { aiId: m.aiId, enemyType: m.enemyType || m.type, radius: m.cfg.attackRange, windup: m.cfg.windup };
  };
  A1.qaHurtPlayer = function (dmg) { var before = S.hp, ifr = player.iframeT; if (!S.dead) hurtPlayer(Number(dmg) || 5, player.x, player.z); return { before: Math.round(before * 10) / 10, after: Math.round(S.hp * 10) / 10, iframeAtCall: Math.round(ifr * 1000) / 1000, blocked: S.hp === before }; };
  A1.qaProgressSnap = function () { return saveSnapshot(); };
  A1.qaProgressRestore = function (snap) { var ok = applySavePayload(snap); recalcStats(); S.hp = S.maxHp; S.mp = S.maxMp; attachWeapon(); syncHeroEquipment(); if (A1.updateHud) A1.updateHud(); return { ok: ok, level: S.level, exp: S.exp, unspent: (wired() && wired().stats) ? wired().stats.getState().unspentPoints : null }; };
  A1.qaMoveInputWorld = function () {
    var inp = readMoveInput();
    if ((inp.len || 0) <= 0.01) return { x: 0, z: 0, len: 0 };
    var sdx, sdz;
    if (isOutdoorLike(A1.mode)) { sdx = inp.x * Math.cos(camYaw) + inp.y * Math.sin(camYaw); sdz = -inp.x * Math.sin(camYaw) + inp.y * Math.cos(camYaw); }
    else { sdx = inp.x; sdz = inp.y; }
    var sl = Math.sqrt(sdx * sdx + sdz * sdz) || 1;
    return { x: sdx / sl, z: sdz / sl, len: inp.len };
  };
  A1.qaOffhandCheck = function (item) { var it = item || (S.equipped && S.equipped.offhand); if (!it) return null; return canEquipOffhandNow(it); };
  /* #88-d·e QA — 경험치 곡선 · 몹 체력/공방 기준표 */
  A1.qaBalance = function () {
    var m = {}, d = {};
    Object.keys(EAST_MOB_CFG).forEach(function (k) { var c = EAST_MOB_CFG[k]; m[k] = { name: c.name, lv: c.lv, hp: c.hp, atk: c.atk, def: c.def, exp: c.exp }; });
    Object.keys(DUNGEON_MOB_CFG).forEach(function (k) { var c = DUNGEON_MOB_CFG[k]; d[k] = { name: c.name, lv: c.lv, hp: c.hp, atk: c.atk, def: c.def, exp: c.exp }; });
    return { expToNext: CFG.EXP_TO_NEXT.slice(), maxLevel: CFG.MAX_LEVEL, east: m, dungeon: d, hitstopMs: A1.hitfeelConfig().hitstopMs, flashMs: HF.flashMs, atk: Math.round(S.atk * 10) / 10, level: S.level, exp: S.exp };
  };
  A1.qaWeaponState = function () {
    var r = weaponRuleNow();
    return {
      weaponId: S.equipped.weapon ? S.equipped.weapon.id : null, weaponClass: r.key, nameKo: r.nameKo, reach: r.reach, arcDeg: r.arcDeg, ranged: r.ranged, twoHanded: r.twoHanded,
      offhandAllowed: r.offhand.slice(), dmgMul: r.dmgMul, offhandId: S.equipped.offhand ? S.equipped.offhand.id : null, offhandKind: offhandKindOf(S.equipped.offhand),
      offhandCheck: S.equipped.offhand ? canEquipOffhandNow(S.equipped.offhand) : null, atk: S.atk, atkCdBase: S.atkCdBase, atkSpeed: S.atkSpeed ? { weaponNameKo: S.atkSpeed.weaponNameKo, effectiveCd: S.atkSpeed.effectiveCd } : null,
      backpackIds: S.backpack.map(function (x) { return x && x.id; })
    };
  };


  /* ════════════════════════════════════════════════════════════════════════
   * ⚔️ 가방·유품 — A안 3단 블랙-골드 (3단 블랙-골드, 박지훈 님 확정)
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
    pants: '<path d="M7.4 3.4h9.2l1.5 17.2h-4.2L12 10.2l-1.9 10.4H5.9z"/><path d="M7.4 3.4v2.9h9.2V3.4"/><path d="M12 6.3v3.9"/>',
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
    sound: '<path d="M4 9.4h3.2L12 5.6v12.8L7.2 14.6H4z"/><path d="M15.4 9a4.2 4.2 0 0 1 0 6"/><path d="M17.8 6.6a7.6 7.6 0 0 1 0 10.8"/>',
    mute: '<path d="M4 9.4h3.2L12 5.6v12.8L7.2 14.6H4z"/><path d="M15.6 9.4l4.8 5.2M20.4 9.4l-4.8 5.2"/>',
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
   * 생명력 물약=루비 유리 플라스크 반사광 · 마나 물약=사파이어 유리 플라스크 반사광.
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

  /* ══════════════════════════════════════════════════════════════════════════
   * 2탄 (2026-12-26) — 투명 다크판타지 전투 UI 연동
   *  · 좌상단 주인공 얼굴 초상화(assets/portraits/act1-hero-{class}-{gender}.jpg)
   *  · PR #773 컬러 다크판타지 SVG 아이콘 34종 + 상단 메뉴 5종(act1_hud_bridge.js 경유)
   *    — 가방 12슬롯 · 물약 2칸 · 4×4 그리드 · 상세 · 상단 메뉴(가방·스킬·퀘스트·직위·설정)
   *  · PR #770 직위·칭호 뱃지(직위 메뉴 버튼 레벨 뱃지 + 직위 팝오버)
   * ══════════════════════════════════════════════════════════════════════════ */
  function hdBridge() { return (typeof window !== 'undefined' && window.Act1HudBridge) ? window.Act1HudBridge : null; }
  function setHeroPortrait() {
    var img = el('a1PortraitImg');
    var g = S.gender === 'f' ? 'f' : 'm';
    var src = './assets/portraits/act1-hero-' + S.classId + '-' + g + '.jpg';
    var hp = hudApi();
    if (hp) hp.setPortrait(src);            /* HUD v3 좌상단 원형 초상화 — setPortrait() 단일 경로 */
    if (img) { if (!img.getAttribute('src')) img.src = src; img.alt = S.heroName + ' 초상화'; }
  }
  var HEIRLOOM_HD = { warrior: 'heirloom_rusty_sword', mage: 'heirloom_oak_staff', rogue: 'heirloom_tooth_daggers', ranger: 'heirloom_hunt_bow' };
  function hydrateHdUi() {
    var B = hdBridge();
    if (!B) return false;
    Array.prototype.forEach.call(document.querySelectorAll('[data-hd-menu]'), function (node) {
      var svg = B.menuIcon(node.getAttribute('data-hd-menu'), { size: 22 });
      if (svg) node.innerHTML = svg;
    });
    try {
      var snap = B.rankSnapshot();
      var rl = el('a1RankLv'); if (rl) rl.textContent = String(snap.rankLevel);
      var rm = el('a1MenuRank');
      if (rm) { rm.setAttribute('aria-label', '직위 · ' + snap.rankNameKo); rm.title = '직위 · ' + snap.rankNameKo; }
    } catch (e) { /* 직위 모듈 오류는 HUD 를 막지 않는다 */ }
    return true;
  }
  function hdIconIdFor(it) {
    if (!it) return null;
    if (it.kind === 'heirloom') return HEIRLOOM_HD[S.classId] || 'heirloom_rusty_sword';
    if (it.kind === 'pot') return it.id === 'mp' ? 'potion_mp' : 'potion_hp';
    if (it.kind === 'mat') return it.id === 'rustIron' ? 'rust_iron' : (it.id === 'roughLeather' ? 'leather' : null);
    var slot = it.slot || '';
    if (slot === 'pants') return 'cloth_pants';   /* 34종에 없는 슬롯 — 브리지의 천 바지 컬러 아이콘 */
    if (slot === 'weapon') return CLASS_ICO[S.classId] || 'sword';
    if (slot === 'offhand') return 'shield';
    if (slot === 'helm' || slot === 'cape' || slot === 'armor' || slot === 'gloves' || slot === 'boots' || slot === 'belt' || slot === 'amulet' || slot === 'ring1' || slot === 'ring2') return slot;
    return null;
  }
  function hdRarity(r) { return r === 'gold' ? 'heirloom' : (r === 'blue' ? 'rare' : (r === 'silver' ? 'uncommon' : 'common')); }
  /** 가방·장비창 공용 — PR #773 컬러 아이콘(희귀도 프레임) HTML. 브리지 미준비·미지 아이템은 null(→ icoSvg 폴백) */
  function hdItemIconHtml(it, size) {
    var B = hdBridge(); if (!B) return null;
    var id = hdIconIdFor(it); if (!id) return null;
    var r = hdRarity(it.rarity);
    var label = it.name || '';
    if (id === 'cloth_pants') return B.clothPantsSvg({ size: size, frame: true, rarity: r, label: label });
    var opts = { size: size, frame: true, rarity: r, label: label };
    if (it.kind === 'heirloom') { opts.rarity = 'heirloom'; if (S.heirloom && S.heirloom.stage >= 5) opts.tier = 5; }
    var html = B.itemIcon(id, opts);
    return html || null;
  }
  function hdSlotIconHtml(slotId, it, size) {
    if (it) {
      var h = hdItemIconHtml(it, size);
      if (h) return h;
      return icoSvg(it.ico || SLOT_ICO[slotId] || 'armor');
    }
    var B = hdBridge();
    if (B) {
      if (slotId === 'pants') return B.pantsSilhouette({ size: 26 });
      var s = B.slotSilhouette(slotId, { size: 26 });
      if (s) return s;
    }
    return icoSvg(SLOT_ICO[slotId] || 'armor');
  }

  /* ── 상단 메뉴 팝오버(스킬 · 직위/칭호 · 설정) ── */
  var MENU_POP = { open: null };
  var TOUCH_UI = false;
  function menuEsc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function menuPopHead(title, sub) {
    return '<div class="a1-mp-head"><b>' + menuEsc(title) + '</b>' + (sub ? '<small>' + menuEsc(sub) + '</small>' : '') + '<button type="button" class="a1-mp-x" id="a1MenuPopClose" aria-label="닫기">✕</button></div>';
  }
  function menuRow(ico, name, desc, key) {
    return '<div class="a1-mp-row"><span class="a1-ico">' + icoSvg(ico) + '</span><span><b>' + menuEsc(name) + '</b> — ' + menuEsc(desc) + '</span>' + (key ? '<span class="k">' + menuEsc(key) + '</span>' : '') + '</div>';
  }
  function menuSkillRowsHtml() {
    var c = CFG.CLASSES[S.classId];
    var wr = weaponRuleNow();
    var heavyIco = { warrior: 'flame', mage: 'flame', rogue: 'daggers', ranger: 'bow' }[S.classId] || 'flame';
    var sd1 = skillDef(1), sd2 = skillDef(2);
    var html = '';
    var reachTxt = wr.ranged ? ('원거리 · 사거리 ' + wr.reach + 'm') : ('사거리 ' + wr.reach + 'm · ' + wr.arcDeg + '°');
    html += menuRow(c.icon, '기본 공격', wr.nameKo + ' ' + reachTxt + ' · 위력 ×' + c.attack.mult + (S.unlocked.attack ? '' : ' · 잠김 (유품 무기)'), TOUCH_UI ? '공격' : 'Space');
    html += menuRow(heavyIco, '강공격', '사거리 ' + (wr.ranged ? wr.reach + 1 : wr.reach + 0.5) + 'm · 위력 ×' + c.heavy.mult + ' · 쿨 ' + c.heavy.cd + '초', TOUCH_UI ? '강공격' : 'Q');
    html += menuRow('flame', '주력 스킬 · ' + (sd1 ? sd1.name : ''), S.unlocked.skillBook ? (sd1.desc + ' · 쿨 ' + sd1.cd + '초') : '잠김 — 촌장님의 아버지 기술서', TOUCH_UI ? '9시' : '9시');
    html += menuRow('dodge', '주력 스킬 · ' + (sd2 ? sd2.name : ''), sd2 ? (sd2.desc + ' · 쿨 ' + sd2.cd + '초') : '', TOUCH_UI ? '10시' : '10시');
    html += menuRow('dodge', '회피', '거리 ' + c.dodge.dist + 'm · 무적 ' + c.dodge.iframes + '초', TOUCH_UI ? '회피' : 'Shift');
    html += menuRow('lantern', '필살기 · 등불 각성기', S.unlocked.ult ? ('등불 불씨 ' + Math.round(S.ultGauge) + '% · 100%에 「' + ULT_DEF.castName + '」') : '잠김 — 광장 성소의 《여신의 등불》', TOUCH_UI ? '12시' : '12시');
    html += menuRow('potion-hp', '생명력 물약 ×' + (S.potions.hp || 0), 'HP +40', '1');
    html += menuRow('potion-mp', '마나 물약 ×' + (S.potions.mp || 0), 'MP +30', '2');
    return html;
  }
  function menuSkillsHtml() {
    var c = CFG.CLASSES[S.classId];
    return menuPopHead('스킬', c.name + ' · ' + c.epithet) + menuSkillRowsHtml() + '<div class="a1-mp-note">' + menuEsc(c.hint) + '</div>';
  }
  /* 우상단 4번째 실버 아이콘(☰ 메뉴) — #73 필수 4항목(수동 저장 · BGM/효과음 볼륨 · 오프닝 다시 보기 · 첫 화면으로) + 스킬/소리/조작 */
  function menuMainHtml() {
    var c = CFG.CLASSES[S.classId];
    var AA = window.Act1Audio;
    var muted = !!(AA && AA.isMuted && AA.isMuted());
    var vols = (AA && AA.getVolumes) ? AA.getVolumes() : { bgm: 1, sfx: 1 };
    var bgmPct = Math.round((vols.bgm == null ? 1 : vols.bgm) * 100);
    var sfxPct = Math.round((vols.sfx == null ? 1 : vols.sfx) * 100);
    var html = menuPopHead('메뉴', A1.mode === 'dungeon' ? '저장 · 소리 · 던전 초기화' : '저장 · 소리 · 오프닝');
    /* 2026-12-27 — 던전 «전체 초기화» 버튼은 메뉴 최상단(모바일 844×390 스크롤 없이 바로 보이게) */
    if (A1.mode === 'dungeon') html += '<button type="button" class="a1-mp-btn a1-mp-danger" id="a1MpDungeonResetBtn">던전 초기화 — 몹·대장 부활</button>';
    /* #73 필수 4항목 — 수동 저장하기 / BGM·효과음 볼륨 슬라이더 / 오프닝 다시 보기 / 첫 화면으로 */
    html += '<button type="button" class="a1-mp-btn" id="a1MpSaveBtn">수동 저장하기' + (A1.__lastManualSave && A1.__lastManualSave.ok ? ' — 저장됨 ✓' : '') + '</button>';
    html += '<div class="a1-mp-vol"><label for="a1MpBgmVol">배경음악 <b id="a1MpBgmVolVal">' + bgmPct + '%</b></label>' +
      '<input type="range" id="a1MpBgmVol" min="0" max="100" step="5" value="' + bgmPct + '" aria-label="배경음악 볼륨" style="--p:' + bgmPct + '%"></div>';
    html += '<div class="a1-mp-vol"><label for="a1MpSfxVol">효과음 <b id="a1MpSfxVolVal">' + sfxPct + '%</b></label>' +
      '<input type="range" id="a1MpSfxVol" min="0" max="100" step="5" value="' + sfxPct + '" aria-label="효과음 볼륨" style="--p:' + sfxPct + '%"></div>';
    html += '<button type="button" class="a1-mp-btn" id="a1MpReplayBtn">오프닝 다시 보기</button>';
    html += '<button type="button" class="a1-mp-btn" id="a1MpHomeBtn">첫 화면으로</button>';
    html += menuSkillRowsHtml();
    html += '<button type="button" class="a1-mp-btn" id="a1MpSoundBtn">' + (muted ? '소리 켜기' : '소리 끄기') + '</button>';
    html += '<button type="button" class="a1-mp-btn" id="a1MpAutoUltBtn">필살기(12시) 자동 발동 — ' + (AUTO.autoUlt ? '켜짐' : '꺼짐') + '</button>';
    html += '<div class="a1-mp-note">자동사냥 AUTO(미니맵 아래 버튼) — 기본 OFF · 가까운 적 추적 + 주력 스킬(MP 20% 이상) 자동 · HP 35% 이하 물약 자동 · 필살기 자동은 기본 OFF</div>';
    html += '<div class="a1-mp-note">사운드 — ' + (muted ? '꺼짐' : '켜짐') + ' · ' + menuEsc(c.hint) + '</div>';
    html += '<div class="a1-mp-note">이동 — 조이스틱 / WASD · 공격 — Space · 강공격 — Q · 회피 — Shift · 말 걸기/열기 — E · 물약 — 1 · 2 · 카메라 회전 — Z · X · 거리 — 마우스 휠</div>';
    return html;
  }
  function menuRankHtml() {
    var B = hdBridge();
    var html = menuPopHead('직위 · 칭호', '5단계 서임');
    var snap = null;
    try { snap = B ? B.rankSnapshot() : null; } catch (e) { snap = null; }
    if (!snap) { html += '<div class="a1-mp-note">직위 모듈을 불러오는 중…</div>'; return html; }
    html += '<div class="a1-mp-rank"><span class="a1-mp-emblem">' + snap.rankLevel + '</span><div><b>' + menuEsc(snap.rankNameKo) + '</b><small>' + menuEsc(snap.tierKo + ' · ' + snap.rankLevel + '/5단계') + '</small></div></div>';
    html += '<div class="a1-mp-note">조건 — ' + menuEsc(snap.requirementKo) + '</div>';
    if (snap.next) html += '<div class="a1-mp-note">다음 직위 — <b>' + menuEsc(snap.next.nameKo) + '</b> · ' + menuEsc(snap.next.requirementKo) + '</div>';
    html += '<button type="button" class="a1-mp-btn" id="a1MpRankCeremony">' + (snap.next ? '서임 배너 보기 — ' + menuEsc(snap.next.nameKo) : '서임 배너 다시 보기 — ' + menuEsc(snap.rankNameKo)) + '</button>';
    var eqName = '';
    for (var i = 0; i < snap.titles.length; i++) if (snap.titles[i].equipped) eqName = snap.titles[i].nameKo;
    html += '<div class="a1-mp-note">칭호 <b>' + snap.unlockedTitles.length + '/' + snap.titles.length + '</b>' + (eqName ? ' · 장착: ' + menuEsc(eqName) : ' · 장착 없음') + '</div>';
    for (var j = 0; j < snap.titles.length; j++) {
      var t = snap.titles[j];
      html += '<div class="a1-mp-title' + (t.unlocked ? ' unlocked' : '') + '"><span class="dot"></span><span>' + menuEsc(t.nameKo) + '</span><span class="cond">' + menuEsc(t.unlocked ? (t.equipped ? '장착 중' : '해금') : t.conditionKo) + '</span></div>';
    }
    return html;
  }
  function menuSettingsHtml() {
    var AA = window.Act1Audio;
    var muted = !!(AA && AA.isMuted && AA.isMuted());
    var html = menuPopHead('설정', '소리 · 조작');
    if (A1.mode === 'dungeon') html += '<button type="button" class="a1-mp-btn a1-mp-danger" id="a1MpDungeonResetBtn">던전 초기화 — 몹·대장 부활</button>';
    html += menuRow(muted ? 'mute' : 'sound', '사운드', muted ? '꺼짐' : '켜짐', '우상단 소리');
    html += '<button type="button" class="a1-mp-btn" id="a1MpSoundBtn">' + (muted ? '소리 켜기' : '소리 끄기') + '</button>';
    html += '<button type="button" class="a1-mp-btn" id="a1MpAutoUltBtn">필살기(12시) 자동 발동 — ' + (AUTO.autoUlt ? '켜짐' : '꺼짐') + '</button>';
    html += '<div class="a1-mp-note">이동 — 조이스틱 / WASD · 공격 — Space · 강공격 — Q · 회피 — Shift · 말 걸기/열기 — E · 물약 — 1 · 2 · 카메라 회전 — Z · X · 거리 — 마우스 휠</div>';
    return html;
  }
  function renderMenuPop(kind) {
    var pop = el('a1MenuPop'); if (!pop) return;
    var html = kind === 'menu' ? menuMainHtml() : (kind === 'skills' ? menuSkillsHtml() : (kind === 'rank' ? menuRankHtml() : menuSettingsHtml()));
    pop.innerHTML = html;
    var x = el('a1MenuPopClose');
    if (x) x.addEventListener('click', function (e) { if (e) e.stopPropagation(); A1.closeMenu(); });
    var sb = el('a1MpSoundBtn');
    if (sb) sb.addEventListener('click', function (e) { if (e) e.stopPropagation(); if (window.Act1Audio && window.Act1Audio.toggleMute) window.Act1Audio.toggleMute(); renderMenuPop(MENU_POP.open || kind); });
    var au = el('a1MpAutoUltBtn');
    if (au) au.addEventListener('click', function (e) { if (e) e.stopPropagation(); A1.setAutoUlt(!AUTO.autoUlt); renderMenuPop(MENU_POP.open || kind); });
    var rc = el('a1MpRankCeremony');
    if (rc) rc.addEventListener('click', function (e) { if (e) e.stopPropagation(); A1.closeMenu(); A1.rankCeremonyCheck(true); });
    var dr = el('a1MpDungeonResetBtn');
    if (dr) dr.addEventListener('click', function (e) { if (e) e.stopPropagation(); A1.closeMenu(); if (A1.resetDungeon) A1.resetDungeon('menu'); });
    /* #73 — 수동 저장하기 (saveSystem.save() + 토스트) */
    var sv = el('a1MpSaveBtn');
    if (sv) sv.addEventListener('click', function (e) {
      if (e) e.stopPropagation();
      var r = null; try { r = A1.saveNow ? A1.saveNow() : null; } catch (err) { r = null; }
      var ok = !!(r && r.ok);
      A1.__lastManualSave = { ok: ok, at: nowMs(), savedAt: r ? r.savedAt : null, event: 'manual', reason: r ? (r.reason || null) : 'unavailable' };
      if (ok) { try { sfx('ui'); } catch (e2) {} toast(icoSvg('lantern') + ' 수동 저장 완료 — 지금 여정을 그대로 되살릴 수 있다'); }
      else toast(icoSvg('lantern') + ' 지금은 저장할 수 없다 — 잠시 뒤 다시 시도하자');
      renderMenuPop(MENU_POP.open || kind);
    });
    /* #73 — BGM / 효과음 볼륨 슬라이더 (드래그 즉시 반영 · persist) */
    var bgv = el('a1MpBgmVol');
    if (bgv) bgv.addEventListener('input', function (e) {
      if (e) e.stopPropagation();
      var v = clamp(Number(bgv.value) || 0, 0, 100);
      if (window.Act1Audio && window.Act1Audio.setBgmVolume) window.Act1Audio.setBgmVolume(v / 100);
      var lb = el('a1MpBgmVolVal'); if (lb) lb.textContent = Math.round(v) + '%';
      bgv.style.setProperty('--p', Math.round(v) + '%');
    });
    var sfv = el('a1MpSfxVol');
    if (sfv) sfv.addEventListener('input', function (e) {
      if (e) e.stopPropagation();
      var v = clamp(Number(sfv.value) || 0, 0, 100);
      if (window.Act1Audio && window.Act1Audio.setSfxVolume) window.Act1Audio.setSfxVolume(v / 100);
      var lb = el('a1MpSfxVolVal'); if (lb) lb.textContent = Math.round(v) + '%';
      sfv.style.setProperty('--p', Math.round(v) + '%');
      if (window.Act1Audio && window.Act1Audio.sfx) { try { window.Act1Audio.sfx('ui'); } catch (e3) {} }
    });
    /* #73 — 오프닝 다시 보기 (50초 트레일러 오버레이) */
    var rp = el('a1MpReplayBtn');
    if (rp) rp.addEventListener('click', function (e) { if (e) e.stopPropagation(); A1.closeMenu(); A1.openOpeningReplay(); });
    /* #73 — 첫 화면으로 (저장 후 index.html) */
    var hm2 = el('a1MpHomeBtn');
    if (hm2) hm2.addEventListener('click', function (e) {
      if (e) e.stopPropagation();
      try { A1.saveNow && A1.saveNow(); } catch (err2) {}
      A1.closeMenu();
      A1.__lastHomeNavigate = { at: nowMs(), dest: './index.html' };
      try { window.location.href = './index.html'; } catch (err3) {}
    });
  }
  function positionMenuPop(anchor) {
    var pop = el('a1MenuPop'); if (!pop || !anchor) return;
    var r = anchor.getBoundingClientRect();
    var top = r.bottom;
    /* HUD v3 — 우상단 실버 아이콘 바로 아래 1줄 퀘스트 스트립이 있다: 팝오버는 스트립 아래에서 열어 겹침 0 */
    var qt = el('a1QuestToggle');
    if (qt) { var qr = qt.getBoundingClientRect(); if (qr.height > 0 && qr.bottom > top) top = qr.bottom; }
    var topPx = Math.round(top + 6);
    var hm = hudApi(); var met = (hm && hm.getMetrics) ? hm.getMetrics() : null;
    var sb = (met && met.safe) ? met.safe.bottom : 0;
    pop.style.top = topPx + 'px';
    pop.style.right = Math.round(Math.max(4, window.innerWidth - r.right)) + 'px';
    pop.style.left = 'auto';
    /* 화면 아래(홈바 safe-area 포함)로 넘치지 않게 남은 높이로 제한 — 내용은 팝오버 안에서 스크롤 */
    pop.style.maxHeight = Math.max(120, Math.round(window.innerHeight - topPx - sb - 6)) + 'px';
  }
  var MENU_BTN_IDS = { menu: 'a1MenuSettings', rank: 'a1MenuRank' };
  function syncMenuButtons() {
    Object.keys(MENU_BTN_IDS).forEach(function (k) {
      var b = el(MENU_BTN_IDS[k]); if (b) b.classList.toggle('is-active', MENU_POP.open === k);
    });
  }
  A1.closeMenu = function () {
    MENU_POP.open = null;
    if (el('a1MenuPop')) el('a1MenuPop').classList.add('a1-hidden');
    syncMenuButtons();
    checkLayout();
    return null;
  };
  A1.toggleMenu = function (kind) {
    if (kind !== 'menu' && kind !== 'skills' && kind !== 'rank' && kind !== 'settings') return A1.closeMenu();
    if (MENU_POP.open === kind) return A1.closeMenu();
    if (A1.charWinOpen && A1.closeCharWin) { try { A1.closeCharWin(); } catch (e) { /* noop */ } }
    if (A1.questOpen) toggleQuests(false);
    cancelMoveInput('menu');   /* #88⑤ 메뉴 팝오버 오픈 순간 플레이어 이동 즉시 취소 */
    MENU_POP.open = kind;
    renderMenuPop(kind);
    el('a1MenuPop').classList.remove('a1-hidden');
    positionMenuPop(kind === 'rank' ? el('a1MenuRank') : el('a1MenuSettings'));
    syncMenuButtons();
    checkLayout();
    return kind;
  };
  A1.menuState = function () { return { open: MENU_POP.open, visible: !!(el('a1MenuPop') && !el('a1MenuPop').classList.contains('a1-hidden')) }; };

  /* ══════════════════════════════════════════════════════════════════════════
   * #73 (2026-12-28) — 오프닝 다시 보기 오버레이 (메뉴 → 오프닝 다시 보기)
   *  · index.html 타이틀의 50초 오프닝 트레일러와 같은 영상(./assets/video/opening-trailer.mp4)을
   *    지금 화면 위에 그대로 재생한다 — 무음 자동재생 → [소리 켜기] → 재생이 막히면 [오프닝 재생] 버튼.
   *  · [건너뛰기] · 영상 종료 · Esc → 닫고 원래 자리로 복귀(게임 상태·저장 변화 0).
   * ══════════════════════════════════════════════════════════════════════════ */
  var REPLAY = { open: false, finished: false, skipped: false, errored: false, blocked: false, openedAt: 0, closedAt: 0, graceTimer: 0, bound: false };
  function replayEls() {
    return { box: el('a1OpenReplay'), video: el('a1ReplayVideo'), skip: el('a1ReplaySkip'), sound: el('a1ReplaySound'), play: el('a1ReplayPlay'), hint: el('a1ReplayHint'), bar: el('a1ReplayBar') };
  }
  function replaySyncSound() {
    var E = replayEls(); if (!E.video || !E.sound) return;
    var started = REPLAY.open && (!E.video.paused || E.video.currentTime > 0.05);
    E.sound.classList.toggle('a1-hidden', !started);
    E.sound.textContent = E.video.muted ? '소리 켜기' : '소리 켜짐';
    E.sound.setAttribute('aria-pressed', E.video.muted ? 'false' : 'true');
  }
  function replayShowFallback() {
    var E = replayEls(); if (!E.play) return;
    E.play.classList.remove('a1-hidden');
    if (E.hint) { E.hint.classList.remove('a1-hidden'); E.hint.textContent = REPLAY.errored ? '영상을 불러오지 못했다 — 건너뛰기로 돌아가자' : '탭해서 오프닝을 재생하세요'; }
  }
  function replayHideFallback() {
    var E = replayEls();
    if (E.play) E.play.classList.add('a1-hidden');
    if (E.hint) { E.hint.classList.add('a1-hidden'); E.hint.textContent = ''; }
  }
  function replayTryPlay(withSound) {
    var E = replayEls(); var v = E.video; if (!v) return;
    v.muted = !withSound;
    var pr = null; try { pr = v.play(); } catch (e) { pr = null; }
    if (pr && typeof pr.then === 'function') {
      pr.then(function () { REPLAY.blocked = false; replayHideFallback(); replaySyncSound(); })
        .catch(function () { if (withSound) { replayTryPlay(false); return; } REPLAY.blocked = true; replayShowFallback(); replaySyncSound(); });
    }
    replaySyncSound();
  }
  function replayFinish(skipped) {
    if (!REPLAY.open) return false;
    var E = replayEls();
    REPLAY.finished = true; REPLAY.skipped = !!skipped;
    clearTimeout(REPLAY.graceTimer); REPLAY.graceTimer = 0;
    try { if (E.video) { E.video.pause(); } } catch (e) {}
    if (E.box) { E.box.classList.remove('is-on'); E.box.classList.add('a1-hidden'); }
    REPLAY.open = false; REPLAY.closedAt = nowMs();
    replayHideFallback();
    if (E.sound) E.sound.classList.add('a1-hidden');
    if (E.bar) E.bar.style.width = '0%';
    return true;
  }
  A1.openOpeningReplay = function () {
    var E = replayEls();
    if (!E.box || !E.video || REPLAY.open) return false;
    if (A1.closeMenu) A1.closeMenu();
    if (A1.closeBag) { try { A1.closeBag(); } catch (e) {} }
    REPLAY.open = true; REPLAY.finished = false; REPLAY.skipped = false; REPLAY.errored = false; REPLAY.blocked = false; REPLAY.openedAt = nowMs();
    replayHideFallback();
    if (E.sound) E.sound.classList.add('a1-hidden');
    if (E.bar) E.bar.style.width = '0%';
    E.box.classList.remove('a1-hidden');
    requestAnimationFrame(function () { if (REPLAY.open) E.box.classList.add('is-on'); });
    try { E.video.playsInline = true; E.video.preload = 'auto'; E.video.playbackRate = 1; if (E.video.readyState > 0) E.video.currentTime = 0; else if (E.video.load) E.video.load(); } catch (e2) {}
    replayTryPlay(false);
    clearTimeout(REPLAY.graceTimer);
    REPLAY.graceTimer = setTimeout(function () {
      if (!REPLAY.open || !E.video) return;
      if (E.video.ended) return;
      if (E.video.paused && E.video.currentTime < 0.05) { REPLAY.blocked = true; if (E.video.error || E.video.readyState === 0) REPLAY.errored = true; replayShowFallback(); replaySyncSound(); }
    }, 1400);
    return true;
  };
  A1.closeOpeningReplay = function () { return replayFinish(true); };
  A1.openingReplayState = function () {
    var E = replayEls(); var v = E.video;
    return { open: REPLAY.open, bound: REPLAY.bound, finished: REPLAY.finished, skipped: REPLAY.skipped, errored: REPLAY.errored, blocked: REPLAY.blocked, openedAt: REPLAY.openedAt, closedAt: REPLAY.closedAt,
      src: v ? String((v.currentSrc || v.src || '').split('/').pop()) : null, video: v ? { paused: !!v.paused, muted: !!v.muted, t: Math.round((v.currentTime || 0) * 100) / 100, dur: Math.round((v.duration || 0) * 100) / 100, readyState: v.readyState } : null,
      boxVisible: !!(E.box && !E.box.classList.contains('a1-hidden')) };
  };
  function bindOpeningReplay() {
    if (REPLAY.bound) return; var E = replayEls(); if (!E.box || !E.video) return;
    REPLAY.bound = true;
    if (E.skip) E.skip.addEventListener('click', function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } replayFinish(true); });
    if (E.play) E.play.addEventListener('click', function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } replayHideFallback(); replayTryPlay(true); });
    if (E.sound) E.sound.addEventListener('click', function (e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      var v = E.video; if (v.muted) { v.muted = false; var p = v.play && v.play(); if (p && p.catch) p.catch(function () { v.muted = true; replaySyncSound(); }); } else v.muted = true;
      replaySyncSound();
    });
    E.video.addEventListener('ended', function () { replayFinish(false); });
    E.video.addEventListener('error', function () { REPLAY.errored = true; if (REPLAY.open) { replayShowFallback(); replaySyncSound(); } });
    E.video.addEventListener('playing', function () { replayHideFallback(); REPLAY.blocked = false; replaySyncSound(); });
    E.video.addEventListener('timeupdate', function () {
      var v = E.video; if (!E.bar) return;
      var d = (v.duration && isFinite(v.duration)) ? v.duration : 50.4;
      E.bar.style.width = Math.max(0, Math.min(100, (v.currentTime / d) * 100)).toFixed(2) + '%';
    });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && REPLAY.open) { e.preventDefault(); replayFinish(true); } });
  }
  A1.hdHudInfo = function () {
    var B = hdBridge();
    var img = el('a1PortraitImg');
    var snap = null;
    try { snap = B ? B.rankSnapshot() : null; } catch (e) { snap = null; }
    return {
      bridgeReady: !!B,
      itemIcons: B ? B.itemIconIds.length : 0,
      menuIcons: B ? B.menuIconIds.length : 0,
      menuButtons: ['a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings'].filter(function (id) { var b = el(id); return !!(b && (b.querySelector('svg') || b.querySelector('img.hv3-mbtn__img'))); }),
      portrait: img ? { src: String(img.getAttribute('src') || ''), complete: !!img.complete, w: img.naturalWidth, h: img.naturalHeight } : null,
      rank: snap ? { rankId: snap.rankId, rankLevel: snap.rankLevel, rankNameKo: snap.rankNameKo, tierKo: snap.tierKo, titleCount: snap.titles.length, unlocked: snap.unlockedTitles.length } : null
    };
  };

  /* ════════════════════════════════════════════════════════════════════════
   * 🎒 장비 가방 — 원조 《다크 솔트》 3단 (bag-ui-redesign-concept.png · live-v90-desktop-bag.png)
   *  · 8단계 등급 팔레트(반투명 유리 박스) — 일반·고급(브론즈)·희귀·영웅·세트·전설·유니크·신화 (슬롯·격자·툴팁 공용)
   *  · 실사 GLB 아이콘 28종(PR #814·#817 assets/icons/glb/*.png) — 무기·방패 16 + 방어구·장신구 12
   *  · 좌: 금빛 회전 원판 + Mixamo 3D 주인공(#bagHero) + 12 착용 슬롯(반지 2칸·목걸이·허리띠 포함)
   *  · 중: 등급/부위 필터 · 자동장착 · 하급 일괄 분해 · 24칸 격자(6×4 · 쪽 넘김) · 분해 미리보기
   *  · 우: 등급 배너 · 메달 · 스탯 비교 표 · 특수 옵션 · 황금 [장착] / [분해]
   *  · 1막 초기 규칙 100% 유지 — 천 상의·천 바지·천 신발 3종 일반 등급 장착, 유품 수령 시 무기 자동 장착
   *  · 장신구(반지·목걸이·허리띠)는 가방 슬롯·스탯·특수 옵션·실사 아이콘 전용 (3D 외형 부착 제외)
   *  · QA: A1.previewAllRarities() / A1.exitPreviewRarities() · A1.bagState() · A1.bagCatalog()
   * ════════════════════════════════════════════════════════════════════════ */
  var RARITY = {
    common:    { key: 'common',    name: '일반', color: '#6B6B6B' },
    uncommon:  { key: 'uncommon',  name: '고급', color: '#C29B61' },
    rare:      { key: 'rare',      name: '희귀', color: '#3B82F6' },
    epic:      { key: 'epic',      name: '영웅', color: '#A855F7' },
    set:       { key: 'set',       name: '세트', color: '#10D97E' },
    legendary: { key: 'legendary', name: '전설', color: '#F5C542' },
    unique:    { key: 'unique',    name: '유니크', color: '#FF6D1A' },
    mythic:    { key: 'mythic',    name: '신화', color: '#E53935' }
  };
  var RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'set', 'legendary', 'unique', 'mythic'];
  var RARITY_RANK = { common: 1, uncommon: 2, rare: 3, epic: 4, set: 5, legendary: 6, unique: 7, mythic: 8 };
  function rarityKey(r) {
    var k = String(r || 'common').toLowerCase();
    if (k === 'silver') return 'uncommon';
    if (k === 'green') return 'set';
    if (k === 'blue') return 'rare';
    if (k === 'purple') return 'epic';
    if (k === 'gold' || k === 'heirloom') return 'legendary';
    return RARITY[k] ? k : 'common';
  }
  var SALVAGE_GOLD = { common: 10, uncommon: 25, rare: 60, epic: 150, set: 200, legendary: 300, unique: 400, mythic: 500 };
  var GLB_BASE = './assets/icons/glb/';
  function glbPath(name) { return GLB_BASE + name + '.png'; }
  /* #73 (2026-12-28) — 가방 실사 아이콘 250종 단일 기준표(act1_bag_icons.js)를 정본으로 쓴다.
   *  · 250종 = Batch 1~25 GLB 실사 PNG 256×256 RGBA · 아이템 ID 1:1 매핑(ITEM_GLB) · 가방 격자·장착·비교·상세·재료 칩·전리품 팝업 공용.
   *  · 모듈이 없으면(구버전 캐시 등) 기존 28종 목록으로 안전하게 폴백한다. */
  var BAG_ICONS = (typeof window !== 'undefined' && window.Act1BagIcons) ? window.Act1BagIcons : null;
  var BAG_GLB_NAMES = (BAG_ICONS && BAG_ICONS.ALL && BAG_ICONS.ALL.length) ? BAG_ICONS.ALL.slice() : [
    'wpn-battleaxe', 'wpn-bow', 'wpn-crossbow', 'wpn-dagger', 'wpn-greatsword', 'wpn-grimoire', 'wpn-halberd', 'wpn-kite-shield',
    'wpn-longsword', 'wpn-mace', 'wpn-shield', 'wpn-spear', 'wpn-staff', 'wpn-wand', 'wpn-warhammer', 'wpn-wood-shield',
    'eq-chainmail', 'eq-cloak-wool', 'eq-cloth-boots', 'eq-cloth-tunic', 'eq-gauntlets', 'eq-greaves', 'eq-iron-helm', 'eq-knight-greathelm',
    'eq-lantern-amulet', 'eq-leather-armor', 'eq-plate-cuirass', 'eq-ruby-ring'
  ];
  var HEIRLOOM_GLB = (BAG_ICONS && BAG_ICONS.HEIRLOOM_GLB) ? BAG_ICONS.HEIRLOOM_GLB : { warrior: 'wpn-longsword', mage: 'wpn-staff', rogue: 'wpn-dagger', ranger: 'wpn-bow' };

  /* ── 장비 도감 28종 — .glb 실사 아이콘 1:1 · 6단계 등급 (12/26 확정 팔레트) ── */
  var BAG_CATALOG = [
    /* 일반 (무쇠 그레이 #6B6B6B) */
    { id: 'c_linen_tunic', glb: 'eq-cloth-tunic', name: '거친 리넨 튜닉', slot: 'armor', armorMode: 'cloth', rarity: 'common', primary: 'def', stats: { def: 4 }, sig: '방어력 +4', tagline: '오두막에 남은 무명 천으로 지은 튜닉',
      desc: '거친 리넨 천을 꿰매 몸에 맞춘 기본 상의. 장식은 없지만 바람과 긁힘은 막아 준다.', opt: [{ n: '견고한 바느질', d: '찢어져도 쉽게 풀리지 않는다.' }] },
    { id: 'c_cloth_boots', glb: 'eq-cloth-boots', name: '여행자의 천 신발', slot: 'boots', rarity: 'common', primary: 'def', stats: { def: 2 }, sig: '방어력 +2', tagline: '가죽끈으로 감아 고정한 천 신발',
      desc: '굵은 천과 얇은 가죽끈을 겹쳐 감은 발목 높이의 신발. 맨발을 지켜 준다.', opt: [{ n: '가벼운 걸음', d: '이동에 부담이 없다.' }] },
    { id: 'c_squire_sword', glb: 'wpn-longsword', name: '수습 기사의 장검', slot: 'weapon', rarity: 'common', primary: 'atk', stats: { atk: 6 }, sig: '공격력 +6', tagline: '훈련용으로 두드린 무딘 장검',
      desc: '날이 무뎌졌지만 균형만은 반듯한 수련용 장검. 처음 검을 잡은 이에게 알맞다.', opt: [{ n: '단단한 날', d: '방패를 밀쳐 내기 좋다.' }] },
    { id: 'c_rusty_dagger', glb: 'wpn-dagger', name: '녹슨 단검', slot: 'weapon', rarity: 'common', primary: 'atk', stats: { atk: 5 }, sig: '공격력 +5', tagline: '자루에 천을 감은 짧은 단검',
      desc: '녹이 슬었지만 아직 쓸 만한 짧은 단검. 은밀하게 품에 숨기기 좋다.', opt: [{ n: '날카로운 끝', d: '빈틈을 찌르기 좋다.' }] },
    { id: 'c_iron_shield', glb: 'wpn-shield', name: '낡은 철제 방패', slot: 'offhand', rarity: 'common', primary: 'def', stats: { def: 5 }, sig: '방어력 +5', tagline: '들판에서 주워 온 철제 방패',
      desc: '페이고 긁혔지만 두께만은 남은 철제 방패. 첫 방패로는 충분하다.', opt: [{ n: '단단한 철판', d: '정면 타격을 막아 낸다.' }] },
    /* 고급 (에메랄드 그린 #3FB950) */
    { id: 'u_iron_helm', glb: 'eq-iron-helm', name: '철제 살렛 투구', slot: 'helm', rarity: 'uncommon', primary: 'def', stats: { def: 9 }, sig: '방어력 +9', tagline: '볼이 덜려진 철제 살렛 투구',
      desc: '단단한 철판을 두드려 만든 살렛 투구. 시야를 넓게 남겨 두었다.', opt: [{ n: '단단한 볼가리개', d: '머리로 향하는 일격을 흘려 보낸다.' }] },
    { id: 'u_leather_armor', glb: 'eq-leather-armor', name: '무두질 가죽 흉갑', slot: 'armor', armorMode: 'cloth', rarity: 'uncommon', primary: 'def', stats: { def: 12 }, sig: '방어력 +12', tagline: '삶아 무두질한 누런 가죽 흉갑',
      desc: '두꺼운 가죽을 겹쳐 꿰맨 흉갑. 가볍고 몸이 잘 움직인다.', opt: [{ n: '질긴 가죽', d: '베임을 조금 더 버틴다.' }] },
    { id: 'u_wool_cloak', glb: 'eq-cloak-wool', name: '회색 울 망토', slot: 'cape', rarity: 'uncommon', primary: 'def', stats: { def: 6, hp: 10 }, sig: '방어력 +6 · 생명력 +10', tagline: '두건을 달아 어깨를 덮는 회색 울 망토',
      desc: '굵은 울로 짠 망토. 차가운 바람을 막고, 두건을 쓰면 얼굴을 가려 준다.', opt: [{ n: '바람막이', d: '밤길의 한기를 덜어 낸다.' }] },
    { id: 'u_battleaxe', glb: 'wpn-battleaxe', name: '참나무 전투 도끼', slot: 'weapon', rarity: 'uncommon', primary: 'atk', stats: { atk: 24 }, sig: '공격력 +24', tagline: '참나무 자루에 단단한 도끼날을 박은 전투 도끼',
      desc: '참나무 자루가 손에 착 감기는 전투 도끼. 한 번 휘두르면 무거운 맛이 산다.', opt: [{ n: '나무를 가르는 날', d: '방패 위로도 충격이 전해진다.' }] },
    { id: 'u_spear', glb: 'wpn-spear', name: '사냥꾼의 창', slot: 'weapon', rarity: 'uncommon', primary: 'atk', stats: { atk: 20 }, sig: '공격력 +20', tagline: '긴 자루 끝에 쇠촉을 단 사냥 창',
      desc: '멀찍이서 멧돼지를 노리던 사냥 창. 길게 뻗어 찌르는 맛이 있다.', opt: [{ n: '긴 사거리', d: '먼저 찌르고 먼저 빠진다.' }] },
    { id: 'u_bow', glb: 'wpn-bow', name: '주목 단궁', slot: 'weapon', rarity: 'uncommon', primary: 'atk', stats: { atk: 18, crit: 0.03 }, sig: '공격력 +18 · 치명타 +3%', tagline: '주목나무를 휘어 시위를 건 단궁',
      desc: '탄력 좋은 주목나무로 만든 단궁. 가볍고 시위를 당기는 맛이 고르다.', opt: [{ n: '고른 탄력', d: '약점을 노리기 좋다.' }] },
    { id: 'u_staff', glb: 'wpn-staff', name: '참나무 지팡이', slot: 'weapon', rarity: 'uncommon', primary: 'atk', stats: { atk: 16, hp: 14 }, sig: '공격력 +16 · 생명력 +14', tagline: '옹이 박힌 참나무로 깎은 지팡이',
      desc: '손때가 밴 참나무 지팡이. 짚고 서면 몸이 한결 든든해진다.', opt: [{ n: '의지할 자루', d: '지치지 않게 버텨 준다.' }] },
    { id: 'u_wood_shield', glb: 'wpn-wood-shield', name: '붉은 철테 원형 방패', slot: 'offhand', rarity: 'uncommon', primary: 'def', stats: { def: 11 }, sig: '방어력 +11', tagline: '붉은 철테를 두른 참나무 원형 방패',
      desc: '참나무 판에 철테와 쇠못을 박아 만든 원형 방패. 가볍고 손에 잘 붙는다.', opt: [{ n: '둥근 철테', d: '베기를 옆으로 흘려 보낸다.' }] },
    /* 희귀 (코발트 블루 #3B82F6) */
    { id: 'r_plate_cuirass', glb: 'eq-plate-cuirass', name: '강철 판금 흉갑', slot: 'armor', armorMode: 'cloth', rarity: 'rare', primary: 'def', stats: { def: 38 }, sig: '방어력 +38', tagline: '강철 판을 겹쳐 두드린 판금 흉갑',
      desc: '강철판을 몸에 맞춰 겹쳐 만든 판금 흉갑. 무겁지만 그만큼 단단하다.', opt: [{ n: '강철 겹판', d: '정면의 강한 일격을 버틴다.' }, { n: '물결 무늬', d: '빛을 받으면 푸른 기가 돈다.' }] },
    { id: 'r_gauntlets', glb: 'eq-gauntlets', name: '강철 건틀릿', slot: 'gloves', rarity: 'rare', primary: 'def', stats: { def: 16 }, sig: '방어력 +16', tagline: '손가락마다 철판을 댄 강철 장갑',
      desc: '손가락마다 철판을 이어 붙인 건틀릿. 쥐는 힘을 잃지 않으면서 손을 지켜 준다.', opt: [{ n: '맞물린 철판', d: '손목을 노리는 공격을 막는다.' }] },
    { id: 's_greaves', glb: 'eq-greaves', name: '기사단 판금 정강이 보호대', slot: 'pants', rarity: 'set', primary: 'def', stats: { def: 20 }, sig: '방어력 +20', tagline: '기사단의 맹세 세트 — 무릎까지 덮는 판금 정강이 보호대', setName: '기사단의 맹세',
      desc: '기사단의 서약과 함께 내려온 정강이 보호대. 맹세의 네 부위 중 하나다.', opt: [{ n: '세트: 기사단의 맹세', d: '투구·보조·갑옷·바지를 모두 갖추면 방어력 +12 · 최대 생명력 +40.' }, { n: '무릎 철갑', d: '굽혀도 움직임이 막히지 않는다.' }] },
    { id: 's_chainmail', glb: 'eq-chainmail', name: '기사단 사슬 하우버크', slot: 'armor', armorMode: 'cloth', rarity: 'set', primary: 'def', stats: { def: 30 }, sig: '방어력 +30', tagline: '기사단의 맹세 세트 — 촘촘한 쇠고리 사슬 갑옷', setName: '기사단의 맹세',
      desc: '기사단이 나누어 주던 사슬 하우버크. 같은 맹세의 갑옷과 함께 입으면 푸른 기운이 감싼다.', opt: [{ n: '세트: 기사단의 맹세', d: '투구·보조·갑옷·바지를 모두 갖추면 방어력 +12 · 최대 생명력 +40.' }, { n: '촘촘한 고리', d: '날이 파고드는 것을 막는다.' }] },
    { id: 'r_crossbow', glb: 'wpn-crossbow', name: '강철 석궁', slot: 'weapon', rarity: 'rare', primary: 'atk', stats: { atk: 36 }, sig: '공격력 +36', tagline: '단단한 창대에 강철 활대를 건 석궁',
      desc: '손질 잘 된 석궁. 방아쇠를 당기면 묵직한 쇠화살이 정확히 날아간다.', opt: [{ n: '정확한 조준', d: '멀어도 적의 급소를 맞힌다.' }] },
    { id: 'u_greatsword', glb: 'wpn-greatsword', name: '서약의 은빛 대검', slot: 'weapon', rarity: 'unique', element: 'holy', primary: 'atk', stats: { atk: 58, crit: 0.06 }, sig: '공격력 +58 · 치명타 +6%', tagline: '세상에 하나뿐인 서약의 대검 — 두 손으로 쥐는 긴 칼날',
      desc: '옛 기사가 성소에 봉헌했다는 은빛 대검. 같은 칼은 세상에 다시 없다. 한 번 휘두르면 넓은 호가 적을 베어 낸다.', opt: [{ n: '성광', d: '어둠 속성 적에게 주는 피해 +18%.' }, { n: '넓은 베기', d: '여러 적을 한 번에 노린다.' }] },
    { id: 'u_halberd', glb: 'wpn-halberd', name: '맹세의 미늘창', slot: 'weapon', rarity: 'unique', primary: 'atk', stats: { atk: 54, def: 8 }, sig: '공격력 +54 · 방어력 +8', tagline: '세상에 하나뿐인 맹세의 미늘창 — 긴 자루에 도끼날과 갈고리',
      desc: '성을 지키던 옛 수문장의 미늘창. 갈고리로 방패를 끌어당기고 도끼날로 내려찍는다.', opt: [{ n: '갈고리 촉', d: '방패를 잡아 끌어당긴다.' }, { n: '수문장의 맹세', d: '적을 붙잡으면 방어력이 오른다.' }] },
    { id: 'r_mace', glb: 'wpn-mace', name: '철제 철퇴', slot: 'weapon', rarity: 'rare', primary: 'atk', stats: { atk: 34, def: 6 }, sig: '공격력 +34 · 방어력 +6', tagline: '쇠몽둥이 끝에 날개를 단 철퇴',
      desc: '무거운 쇠머리를 휘둘러 찧는 철퇴. 갑옷을 입은 적에게 제맛이다.', opt: [{ n: '찧는 쇠머리', d: '갑옷 위로 충격을 전한다.' }] },
    { id: 'r_wand', glb: 'wpn-wand', name: '마력 완드', slot: 'weapon', rarity: 'rare', primary: 'atk', stats: { atk: 32, mp: 20 }, sig: '공격력 +32 · 마나 +20', tagline: '푸른 마석을 끼운 짧은 완드',
      desc: '끝에 푸른 마석을 끼운 완드. 마나의 흐름을 고르게 잡아 준다.', opt: [{ n: '푸른 마석', d: '마나가 더 천천히 새어 나간다.' }] },
    /* 영웅 (로열 퍼플 #A855F7) */
    { id: 's_knight_greathelm', glb: 'eq-knight-greathelm', name: '기사단 그레이트 헬름', slot: 'helm', rarity: 'set', primary: 'def', stats: { def: 44, hp: 20 }, sig: '방어력 +44 · 생명력 +20', tagline: '기사단의 맹세 세트 — 얼굴을 통째로 감싸는 투구', setName: '기사단의 맹세',
      desc: '기사단이 쓰던 그레이트 헬름. 시야가 좁은 대신 머리를 통째로 지켜 준다.', opt: [{ n: '세트: 기사단의 맹세', d: '투구·보조·갑옷·바지를 모두 갖추면 방어력 +12 · 최대 생명력 +40.' }, { n: '두꺼운 철면', d: '정면 강타를 정면으로 받아 낸다.' }] },
    { id: 's_kite_shield', glb: 'wpn-kite-shield', name: '독수리 문장 카이트 실드', slot: 'offhand', rarity: 'set', primary: 'def', stats: { def: 52, hp: 24 }, sig: '방어력 +52 · 생명력 +24', tagline: '기사단의 맹세 세트 — 붉은 독수리 문장의 카이트 실드', setName: '기사단의 맹세',
      desc: '붉은 독수리 문장이 새겨진 카이트 실드. 몸을 길게 가려 화살비도 견딘다.', opt: [{ n: '세트: 기사단의 맹세', d: '투구·보조·갑옷·바지를 모두 갖추면 방어력 +12 · 최대 생명력 +40.' }, { n: '긴 방패면', d: '낮은 공격까지 덮어 준다.' }] },
    { id: 'e_warhammer', glb: 'wpn-warhammer', name: '전쟁 망치', slot: 'weapon', rarity: 'epic', element: 'holy', primary: 'atk', stats: { atk: 64, def: 12 }, sig: '공격력 +64 · 방어력 +12', tagline: '두 손으로 내려찍는 기사단의 전쟁 망치',
      desc: '두 손으로 들어 내려찍는 전쟁 망치. 내려찍는 한 방이 무엇보다 무겁다.', opt: [{ n: '성광의 일격', d: '어둠 속성 적에게 주는 피해 +18%.' }, { n: '강철 망치머리', d: '방어 자세를 무너뜨린다.' }] },
    { id: 'e_grimoire', glb: 'wpn-grimoire', name: '고대 달의 마법서', slot: 'weapon', rarity: 'epic', element: 'frost', primary: 'atk', stats: { atk: 52, mp: 30 }, sig: '주문력 +52', tagline: '가죽끈으로 묶은 고대 달의 마법서',
      desc: '달빛 아래 쓰였다는 고대 마법서. 펼치면 푸른 룬이 손끝을 감싼다.', opt: [{ n: '성광', d: '어둠 속성 적에게 주는 피해 +18%.' }, { n: '달의 고리', d: '주문을 이어 쓰면 위력이 오른다.' }] },
    /* 전설/유물 (앤틱 골드 #F5B041) */
    { id: 'l_lantern_amulet', glb: 'eq-lantern-amulet', name: '등불 은장 아뮬렛', slot: 'amulet', rarity: 'legendary', primary: 'atk', stats: { atk: 8, def: 6, hp: 24, crit: 0.03 }, sig: '모든 능력 +18', tagline: '은장 등불이 걸린 오래된 목걸이',
      desc: '작은 등불이 걸린 은장 아뮬렛. 지닌 이의 걸음마다 불씨가 은은히 깨어난다.', opt: [{ n: '성광', d: '어둠 속성 적에게 주는 피해 +18%.' }, { n: '신성한 가호', d: '생명력 20% 이하가 되면 8초간 방어력 +25% (던전당 1회).' }] },
    /* 신화 (크림슨 레드 #E53935 + 진홍·금빛 이중 테두리) */
    { id: 'm_ember_ring', glb: 'eq-ruby-ring', name: '꺼져가는 불씨 반지', slot: 'ring1', rarity: 'mythic', primary: 'atk', stats: { atk: 56, crit: 0.12 }, sig: '치명·공격 +96', tagline: '홍옥에 꺼지지 않는 불씨를 담은 반지',
      desc: '홍옥 속에 작은 불씨가 잠들어 있는 반지. 세상에 하나뿐인 신화 장비라 한다.', opt: [{ n: '꺼지지 않는 불씨', d: '치명타가 터지면 불꽃이 튀어 주변을 태운다.' }, { n: '불씨의 맹세', d: '생명력이 낮을수록 공격력이 오른다.' }] }
  ];
  var CATALOG_BY_ID = {};
  BAG_CATALOG.forEach(function (c) { CATALOG_BY_ID[c.id] = c; });
  /* 2026-12-27 — 무기 장착 공식: 완드+마법서 / 단궁+화살통 / 석궁+볼트통 전용 보조 아이템
   *  (기존 도감 28종·가방 미리보기 구성을 깨지 않도록 별도 목록 BAG_CATALOG_EXTRA — 획득·장착 시에만 가방에 등장) */
  var BAG_CATALOG_EXTRA = [
    { id: 'u_tome', glb: 'b13-tome-apprentice', offhandKind: 'tome', name: '수습 마법서', slot: 'offhand', rarity: 'uncommon', primary: 'atk', stats: { atk: 6, mp: 12 }, sig: '주문력 +6 · 마나 +12', tagline: '가죽끈으로 묶은 수습용 마법서 — 완드 전용 보조',
      desc: '완드 손에 맞춰 펼쳐 보는 얇은 주문서. 짧은 주문의 마나를 덜어 준다.', opt: [{ n: '완드 세트', d: '완드와 함께 장착해야 주문이 안정된다.' }] },
    { id: 'u_quiver', ico: 'bow', glb: 'b21-quiver-leather', offhandKind: 'quiver', name: '가죽 화살통', slot: 'offhand', rarity: 'uncommon', primary: 'atk', stats: { atk: 4, crit: 0.02 }, sig: '공격력 +4 · 치명타 +2%', tagline: '허리와 등에 차는 가죽 화살통 — 단궁 전용 보조',
      desc: '사냥꾼의 가죽 화살통. 같은 화살이라도 손에 감기는 속도가 다르다.', opt: [{ n: '단궁 세트', d: '활을 메기기 전에 화살을 바꿔 드는 속도가 빨라진다.' }] },
    { id: 'r_bolt_case', ico: 'bow', glb: 'b21-ammo-crossbow-bolt-case', offhandKind: 'bolt_case', name: '강철 볼트통', slot: 'offhand', rarity: 'rare', primary: 'atk', stats: { atk: 8, crit: 0.03 }, sig: '공격력 +8 · 치명타 +3%', tagline: '허리에 채는 철테 볼트통 — 석궁 전용 보조',
      desc: '짧은 쇠화살을 정갈하게 꽂아 둔 볼트통. 석궁 방아쇠를 당기기 좋다.', opt: [{ n: '석궁 세트', d: '볼트를 고르는 시선이 흔들리지 않는다.' }] },
    /* 2026-12-28 #56 정찰대장 보상 — Lv.10급 영웅(epic) 체험 장비 맛보기 4종 (기존 실사 GLB 아이콘 재사용) */
    { id: 'e_captain_blade', glb: 'wpn-greatsword', name: '정찰대장의 잿빛 대검', slot: 'weapon', rarity: 'epic', primary: 'atk', stats: { atk: 52, def: 6 }, sig: '공격력 +52 · 방어력 +6', tagline: '「잿빛 깃발 · 정찰대장」이 쥐고 있던 대검',
      desc: '정찰대장의 손에 익은 묵직한 대검. 칼등에 아덴성의 잿빛 깃발 문장이 희미하게 새겨져 있다.', opt: [{ n: '잿빛 위압', d: '강공격이 적의 자세를 꺾는다.' }] },
    { id: 'e_seer_grimoire', glb: 'wpn-grimoire', name: '잿빛 별의 마법서', slot: 'weapon', rarity: 'epic', element: 'frost', primary: 'atk', stats: { atk: 48, mp: 28 }, sig: '주문력 +48 · 마나 +28', tagline: '정찰대장의 짐 속에서 나온 검은 마법서',
      desc: '정찰대장이 밀명을 적던 잿빛 표지의 마법서. 펼치면 서늘한 별빛 룬이 손끝을 감싼다.', opt: [{ n: '서리 룬', d: '주문이 적에게 스르르 서리를 남긴다.' }] },
    { id: 'e_nightfang', glb: 'wpn-dagger', name: '잿빛 송곳니 쌍단검', slot: 'weapon', rarity: 'epic', primary: 'atk', stats: { atk: 48, crit: 0.08 }, sig: '공격력 +48 · 치명타 +8%', tagline: '정찰대장이 품에 숨긴 어두운 쌍단검',
      desc: '정찰대장이 은밀히 지니고 있던 잿빛 쌍단검. 가로로 그은 칼날이 어둠을 초승달처럼 가른다.', opt: [{ n: '그림자 걸음', d: '치명타가 터지면 잠깐 몸이 가벼워진다.' }] },
    { id: 'e_stormbow', glb: 'wpn-bow', name: '폭풍의 망루장궁', slot: 'weapon', rarity: 'epic', primary: 'atk', stats: { atk: 46, crit: 0.07 }, sig: '공격력 +46 · 치명타 +7%', tagline: '망루 꼭대기에서 바람을 먹고 자란 장궁',
      desc: '낡은 망루에 걸려 있던 검은 물푸레 장궁. 시위를 놓으면 바람을 가르는 소리가 성벽까지 닿는다.', opt: [{ n: '바람의 궤적', d: '먼 거리일수록 화살이 곧게 날아간다.' }] }
  ];
  BAG_CATALOG_EXTRA.forEach(function (c) { CATALOG_BY_ID[c.id] = c; });

  var SLOT_DEFS = [
    { col: 'L', id: 'weapon', name: '무기', ico: 'sword' },
    { col: 'L', id: 'offhand', name: '보조', ico: 'shield' },
    { col: 'L', id: 'gloves', name: '장갑', ico: 'gloves' },
    { col: 'L', id: 'ring1', name: '반지 1', ico: 'ring' },
    { col: 'L', id: 'ring2', name: '반지 2', ico: 'ring' },
    { col: 'L', id: 'cape', name: '망토', ico: 'cape' },
    { col: 'R', id: 'helm', name: '투구', ico: 'helm' },
    { col: 'R', id: 'armor', name: '갑옷', ico: 'armor' },
    { col: 'R', id: 'pants', name: '바지', ico: 'pants' },
    { col: 'R', id: 'boots', name: '신발', ico: 'boots' },
    { col: 'R', id: 'amulet', name: '목걸이', ico: 'amulet' },
    { col: 'R', id: 'belt', name: '허리띠', ico: 'belt' }
  ];
  var SLOT_NAME = {};
  var SLOT_ICO = {};
  SLOT_DEFS.forEach(function (d) { SLOT_NAME[d.id] = d.name; SLOT_ICO[d.id] = d.ico; });
  SLOT_NAME.relic = '성물'; SLOT_ICO.relic = 'lantern';      /* 전용 성물 칸 — 《여신의 등불》 신화 프레임 */
  var SLOT_GROUPS = [
    { key: 'all', name: '전체', ids: null },
    { key: 'weapon', name: '무기', ids: ['weapon', 'offhand'] },
    { key: 'armor', name: '방어구', ids: ['helm', 'cape', 'armor', 'pants', 'gloves', 'boots'] },
    { key: 'acc', name: '장신구', ids: ['belt', 'amulet', 'ring1', 'ring2'] },
    { key: 'etc', name: '재료', ids: ['mat', 'pot'] }
  ];
  function slotGroupsNow() {
    if (!S.relic) return SLOT_GROUPS;
    var g = SLOT_GROUPS.slice(); g.push({ key: 'relic', name: '성물', ids: ['relic'] }); return g;
  }
  var STAT_ROWS = [
    { k: 'atk', label: '공격력', fmt: 'num' },
    { k: 'def', label: '방어력', fmt: 'num' },
    { k: 'hp', label: '생명력', fmt: 'int' },
    { k: 'mp', label: '마나', fmt: 'int' },
    { k: 'crit', label: '치명타', fmt: 'pct' },
    { k: 'speed', label: '이동 속도', fmt: 'spd' }
  ];
  var STAT_LABEL = { atk: '공격력', def: '방어력', hp: '생명력', mp: '마나', crit: '치명타', speed: '이동 속도' };

  var bagSelKey = null;
  var bagFilter = { rarity: 'all', slot: 'all', page: 0 };
  var GRID_CELLS = 24;
  var PREVIEW = { active: false, snap: null };

  function bagEsc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fmtStat(v, fmt) {
    if (fmt === 'pct') { var p = Math.round(v * 1000) / 10; return (p > 0 ? '' : '') + p + '%'; }
    if (fmt === 'spd') { return String(Math.round(v * 100) / 100); }
    if (fmt === 'int') { return String(Math.round(v)); }
    return String(Math.round(v * 10) / 10);
  }
  function fmtDelta(cur, nxt, fmt) {
    var d = nxt - cur;
    if (Math.abs(d) < 1e-9) return { cls: 'eq', txt: fmt === 'pct' ? '±0%' : '±0' };
    var sign = d > 0 ? '+' : '-';
    var abs = Math.abs(d);
    var txt = fmt === 'pct' ? (Math.round(abs * 1000) / 10) + '%' : (fmt === 'int' ? String(Math.round(abs)) : String(Math.round(abs * 10) / 10));
    return { cls: d > 0 ? 'up' : 'dn', txt: (d > 0 ? '▲ ' : '▼ ') + sign + txt };
  }

  /* ── 아이콘 HTML — #73 실사 PNG 250종 단일 기준표(Act1BagIcons) 우선, 없으면 브리지 컬러 SVG · icoSvg 폴백 ── */
  function iconHtmlFor(it) {
    var g = null;
    if (BAG_ICONS && BAG_ICONS.resolve) { try { g = BAG_ICONS.resolve(it, { classId: S.classId }); } catch (e) { g = null; } }
    if (!g && it && it.glb) g = it.glb;
    if (g) return '<img class="gico" src="' + glbPath(g) + '" alt="" draggable="false">';
    if (it && it.img) return '<img class="gico" src="' + it.img + '" alt="" draggable="false">';
    if (it && it.svgHtml) return '<span class="gico-svg">' + it.svgHtml + '</span>';
    if (it && it.kind === 'heirloom') {
      var hg = HEIRLOOM_GLB[S.classId];
      if (hg) return '<img class="gico" src="' + glbPath(hg) + '" alt="" draggable="false">';
      return '<span class="gico-svg">' + icoSvg(classIco()) + '</span>';
    }
    var B = hdBridge();
    if (B && it) {
      if (it.kind === 'pot') { var h = B.itemIcon(it.id === 'mp' ? 'potion_mp' : 'potion_hp', { size: 44, frame: false }); if (h) return '<span class="gico-svg">' + h + '</span>'; }
      if (it.kind === 'mat') { var hm = B.itemIcon(it.id === 'rustIron' ? 'rust_iron' : 'leather', { size: 44, frame: false }); if (hm) return '<span class="gico-svg">' + hm + '</span>'; }
      if (it.slot === 'pants' || it.id === 'cloth_pants') { var hp = B.clothPantsSvg({ size: 44, frame: false }); if (hp) return '<span class="gico-svg">' + hp + '</span>'; }
    }
    return '<span class="gico-svg">' + icoSvg((it && it.ico) || 'armor') + '</span>';
  }
  function emptySlotIconHtml(slotId) {
    var B = hdBridge();
    if (B) {
      if (slotId === 'pants') { var p = B.pantsSilhouette({ size: 22 }); if (p) return p; }
      var s = B.slotSilhouette(slotId, { size: 22 }); if (s) return s;
    }
    return icoSvg(SLOT_ICO[slotId] || 'armor');
  }

  /* #89 (DOT 04:30 재검수 P1) — 아이템 객체 신원.
   *  같은 도감 id 라도 다른 객체(예: UID g1→g2 · rarity common→rare · atk 5→999 · name 변경)면
   *  선택 키와 캐시 서명이 달라져야 한다. 외부 원장 uid 가 있으면 그것을, 없으면 객체별 WeakMap 일련번호를 쓴다. */
  var bagObjSeq = 0;
  var bagObjMap = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
  function bagObjId(obj) {
    if (!obj || typeof obj !== 'object') return '';
    if (typeof obj.uid === 'string' && obj.uid) return obj.uid;
    if (typeof obj.itemUid === 'string' && obj.itemUid) return obj.itemUid;
    if (bagObjMap) {
      var v = bagObjMap.get(obj);
      if (!v) { v = 'o' + (++bagObjSeq); bagObjMap.set(obj, v); }
      return v;
    }
    return '';
  }
  function itemKey(it) {
    if (!it) return null;
    if (it.kind === 'heirloom') return 'heirloom';
    if (it.kind === 'relic') return 'relic:' + it.id;
    if (it.kind === 'gear') return 'gear:' + it.id + '@' + bagObjId(it.ref || it);
    if (it.kind === 'book') return 'book:' + it.id + '@' + (it.uid || '');
    if (it.kind === 'mat') return 'mat:' + it.id;
    if (it.kind === 'pot') return 'pot:' + it.id;
    return null;
  }
  function itemSlotGroup(it) {
    if (!it) return 'etc';
    if (it.kind === 'heirloom') return 'weapon';
    if (it.kind === 'relic') return 'relic';
    if (it.kind === 'mat' || it.kind === 'pot') return 'etc';
    for (var i = 0; i < SLOT_GROUPS.length; i++) {
      var g = SLOT_GROUPS[i];
      if (g.ids && g.ids.indexOf(it.slot) >= 0) return g.key;
    }
    return 'etc';
  }

  function bagItems() {
    var items = [];
    if (S.heirloom) {
      var stage = S.heirloom.stage;
      var h = CFG.HEIRLOOM[S.classId][stage - 1];
      var wEq = !!(S.equipped.weapon && S.equipped.weapon.kind === 'heirloom');
      var wRef = null;
      if (wEq) wRef = S.equipped.weapon;
      else { for (var wi = 0; wi < S.backpack.length; wi++) if (S.backpack[wi].kind === 'heirloom') { wRef = S.backpack[wi]; break; } }
      var atk = CFG.TIER_ATK[stage - 1] || 0;
      items.push({
        kind: 'heirloom', id: 'heirloom', ico: classIco(), glb: HEIRLOOM_GLB[S.classId], name: h.name, qty: 1,
        rarity: 'legendary', slot: 'weapon', eq: wEq, ref: wRef, stage: stage, desc: h.desc, sig: '공격력 +' + atk,
        stats: { atk: atk }, primary: 'atk', tagline: '아버지의 유품 · ' + CFG.TIER_LABEL[stage - 1] + ' · ' + stage + '/5단계',
        opt: [{ n: '성장하는 유물', d: '강화할수록 공격력이 크게 오른다.' }]
      });
    }
    var owned = allOwnedGear();
    for (var gi = 0; gi < owned.length; gi++) {
      var g = owned[gi];
      if (g.kind === 'heirloom') continue;
      items.push({
        kind: 'gear', id: g.id, ico: g.ico || 'armor', glb: g.glb || null, name: g.name, qty: 1, rarity: g.rarity || 'common',
        slot: g.slot, eq: isEquippedItem(g), ref: g, stats: g.stats || null, desc: g.desc || '', sig: g.sig || '',
        primary: g.primary || null, tagline: g.tagline || '', opt: g.opt || null
      });
    }
    /* 《여신의 등불》 — 전용 성물 칸(신화 프레임). 가방 미리보기(PREVIEW)에서는 제외 */
    if (S.relic && !PREVIEW.active) { var relicIt = relicBagItem(); if (relicIt) items.push(relicIt); }
    if (S.mats.rustIron > 0) items.push({ kind: 'mat', id: 'rustIron', ico: 'iron', glb: (BAG_ICONS && BAG_ICONS.MAT_GLB.rustIron) || 'b14-cargo-iron-ingots', name: '녹슨 철조각', qty: S.mats.rustIron, rarity: 'uncommon', desc: '오래된 쇠에서 떨어져 나온 녹슨 철조각. 아버지의 유품을 벼릴 재료다.', sig: '단조 재료', opt: null });
    if (S.mats.roughLeather > 0) items.push({ kind: 'mat', id: 'roughLeather', ico: 'leather', glb: (BAG_ICONS && BAG_ICONS.MAT_GLB.roughLeather) || 'b12-cloak-wolf-fur', name: '거친 가죽', qty: S.mats.roughLeather, rarity: 'uncommon', desc: '두께가 고른 거친 가죽. 칼자루를 감거나 유품을 손질할 때 쓴다.', sig: '단조 재료', opt: null });
    if (S.potions.hp > 0) items.push({ kind: 'pot', id: 'hp', ico: 'potion-hp', glb: (BAG_ICONS && BAG_ICONS.POT_GLB.hp) || 'con-hp-potion', name: '생명력 물약', qty: S.potions.hp, rarity: 'rare', desc: '마을 약초로 우려낸 붉은 물약. 마시면 상처가 아물어 HP가 40 회복된다.', sig: 'HP +40', opt: null });
    if (S.potions.mp > 0) items.push({ kind: 'pot', id: 'mp', ico: 'potion-mp', glb: (BAG_ICONS && BAG_ICONS.POT_GLB.mp) || 'con-mp-potion', name: '마나 물약', qty: S.potions.mp, rarity: 'rare', desc: '푸른 마력 결정을 녹인 물약. 마시면 마력이 30까지 차오른다.', sig: 'MP +30', opt: null });
    /* #60 요리 재료 · 완성 요리 */
    var dkBag = dogKit(); if (dkBag && dkBag.bagItems) { try { var dkList = dkBag.bagItems(); for (var dbi = 0; dbi < dkList.length; dbi++) items.push(dkList[dbi]); } catch (e) {} }
    /* #89 가방 v3 — 「스킬책」 폴더: Act1JobChange 보유 스킬책 (itemId 묶음 수량) */
    var sbi = skillBookBagItems();
    for (var sbi2 = 0; sbi2 < sbi.length; sbi2++) items.push(sbi[sbi2]);
    return items;
  }
  function bagSort(a, b) {
    var d = (RARITY_RANK[rarityKey(b.rarity)] || 0) - (RARITY_RANK[rarityKey(a.rarity)] || 0);
    if (d) return d;
    var sa = EQUIP_SLOT_IDS.indexOf(a.slot), sb = EQUIP_SLOT_IDS.indexOf(b.slot);
    if (sa < 0) sa = 99; if (sb < 0) sb = 99;
    if (sa !== sb) return sa - sb;
    return String(a.name).localeCompare(String(b.name), 'ko');
  }
  function filteredBagItems(items) {
    return items.filter(function (it) {
      if (bagFolder !== 'all' && bagFolderOf(it) !== bagFolder) return false;
      return true;
    }).sort(bagSort);
  }
  function bagPageCount(n) { return Math.max(1, Math.ceil(n / GRID_CELLS)); }

  /* ── 캐릭터 종합 스탯 (특정 슬롯만 바꿔 끼운 가상값 포함) — 2026-12-28 #74 단일 전투 공식 사용 ── */
  function statTotals(overrideSlot, overrideItem) {
    var c = CFG.CLASSES[S.classId], g = c.growth, lv = S.level - 1;
    var b = { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, speed: 0 };
    var weaponAtkOverride = null;
    for (var i = 0; i < EQUIP_SLOT_IDS.length; i++) {
      var k = EQUIP_SLOT_IDS[i];
      var it = (overrideSlot && k === overrideSlot) ? overrideItem : S.equipped[k];
      if (overrideSlot === 'weapon') weaponAtkOverride = (it && it.stats && it.stats.atk) || 0;
      if (!it || !it.stats) continue;
      if (it.stats.atk) b.atk += it.stats.atk;
      if (it.stats.def) b.def += it.stats.def;
      if (it.stats.hp) b.hp += it.stats.hp;
      if (it.stats.mp) b.mp += it.stats.mp;
      if (it.stats.crit) b.crit += it.stats.crit;
      if (it.stats.speed) b.speed += it.stats.speed;
    }
    var W = wired(); var st = (W && W.stats) ? W.stats.getState() : null;
    var CF = combatFormula();
    var sheet = null;
    if (CF && CF.computeCharacterSheet) {
      try {
        var inp = charSheetInput(b, st ? st.stats : null);
        if (overrideSlot === 'weapon' && weaponAtkOverride != null) inp.equip.weaponAtk = weaponAtkOverride;
        sheet = CF.computeCharacterSheet(inp);
      } catch (e) { sheet = null; }
    }
    if (sheet) {
      return {
        atk: sheet.attackPower, def: sheet.defense, hp: sheet.maxHp, mp: sheet.maxMp,
        crit: sheet.critChancePct / 100,
        speed: moveSpeedInfo((overrideSlot === 'boots') ? (overrideItem || null) : S.equipped.boots).speed
      };
    }
    return {
      atk: c.base.atk + g.atk * lv + b.atk, def: c.base.def + b.def,
      hp: Math.round(c.base.hp + g.hp * lv + b.hp), mp: Math.round(c.base.mp + g.mp * lv + b.mp),
      crit: 0.08 + b.crit,
      speed: moveSpeedInfo((overrideSlot === 'boots') ? (overrideItem || null) : S.equipped.boots).speed
    };
  }

  function salvageValue(it) { return SALVAGE_GOLD[rarityKey(it && it.rarity)] || 10; }
  function canSalvage(it) {
    if (!it || it.kind !== 'gear') return false;
    if (it.eq || isEquippedItem(it.ref)) return false;
    var rk = rarityKey(it.rarity);
    if (rk === 'set' || rk === 'legendary' || rk === 'unique' || rk === 'mythic') return false;
    return S.backpack.indexOf(it.ref) >= 0;
  }
  function bulkCandidates() {
    return S.backpack.filter(function (g) {
      if (!g || g.kind !== 'gear') return false;
      var rk = rarityKey(g.rarity);
      if (rk === 'set' || rk === 'legendary' || rk === 'unique' || rk === 'mythic') return false;
      return true;
    });
  }
  function itemPower(it) {
    var s = (it && it.stats) || {};
    return (s.atk || 0) * 2.2 + (s.def || 0) * 1.7 + (s.hp || 0) * 0.14 + (s.mp || 0) * 0.08 + (s.crit || 0) * 420 + (s.speed || 0) * 30;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * #89 가방 v3 — 최종 3패널 리뉴얼 (시안 downloads/bag-v3-3panel-korean-mockup.png)
   *   좌(~28%): 아치형 어두운 쇼케이스 · 3D 주인공 · 핵심 슬롯 6(투구·갑옷·장갑 / 무기·방패·반지)
   *   중(~40%): 색상 폴더 탭 4(전체·장비·스킬책·물약·재료) · 5열 등급 유리광 격자(#85 .a1-itile)
   *   우(~32%): 큰 유리광 아이콘 · 이름 · 등급·부위 배지 · 주요 수치 비교 · 간결한 설명 · [장착하기]/[분해]
   *   · 등급 필터 9 · 부위 필터 5 · 분해 미리보기 · 스탯 시트 · 무게 바 · 일괄 분해 · 문장/탭/재료칩 제거
   *   · 나머지 5칸(허리띠·장화·목걸이·반지2·등불) · 칭호 · 스탯 배분은 #74 캐릭터 창 전용
   * ══════════════════════════════════════════════════════════════════════════ */
  var bagFolder = 'all';   /* 전체 · 장비 · 스킬책 · 물약·재료 */
  var BAG_STAGE_SLOTS = [
    { col: 'L', id: 'helm', name: '투구' },
    { col: 'L', id: 'armor', name: '갑옷' },
    { col: 'L', id: 'gloves', name: '장갑' },
    { col: 'R', id: 'weapon', name: '무기' },
    { col: 'R', id: 'offhand', name: '방패' },
    { col: 'R', id: 'ring', name: '반지' }
  ];
  var BAG_FOLDERS = [
    { key: 'all', name: '전체' },
    { key: 'gear', name: '장비' },
    { key: 'book', name: '스킬책' },
    { key: 'supply', name: '물약·재료' }
  ];
  function bagFolderOf(it) {
    if (!it) return 'supply';
    if (it.kind === 'book') return 'book';
    if (it.kind === 'gear' || it.kind === 'heirloom' || it.kind === 'relic') return 'gear';
    return 'supply';
  }
  /* ── 스킬책 (Act1JobChange 원장) → 가방 아이템 — 「스킬책」 폴더 · [배우기] ── */
  function jobChangeApi() { return (typeof window !== 'undefined' && window.Act1JobChange) ? window.Act1JobChange : null; }
  function skillBookBagItems() {
    var JC = jobChangeApi();
    if (!JC || typeof JC.state !== 'function') return [];
    var st = null; try { st = JC.state(); } catch (e) { return []; }
    var books = (st && st.books) || [];
    if (!books.length) return [];
    var byItem = {};
    try {
      var ss = (typeof JC.skillStates === 'function') ? JC.skillStates() : null;
      if (ss) Object.keys(ss).forEach(function (sid) { var s = ss[sid]; if (s && s.itemId && !byItem[s.itemId]) byItem[s.itemId] = s; });
    } catch (e2) {}
    var order = [], seen = {};
    for (var i = 0; i < books.length; i++) {
      var b = books[i]; if (!b || !b.itemId) continue;
      if (!seen[b.itemId]) { seen[b.itemId] = { qty: 0, uid: b.uid }; order.push(b.itemId); }
      seen[b.itemId].qty++; if (!seen[b.itemId].uid && b.uid) seen[b.itemId].uid = b.uid;
    }
    var out = [];
    for (var j = 0; j < order.length; j++) {
      var itemId = order[j], g = seen[itemId], s = byItem[itemId] || null;
      var nm = s ? ((s.displayName || s.nameKo || '스킬') + ' 스킬책') : (itemId + ' 스킬책');
      var role = s ? (s.role || '') : '';
      var lv = s ? (s.level | 0) : 0;
      var desc = s ? ((role ? '「' + role + '」 ' : '') + (lv > 0 ? ('이미 습득한 스킬이다. 레벨 ' + lv + ' / ' + s.maxLevel + ' — 다음 강화까지 스킬책 ' + (s.nextBooks || 0) + '권.') : '아직 배우지 않은 스킬이다. 이 스킬책을 배우면 스킬이 손에 익는다.')) : '스킬책이다.';
      var sig = s ? ((s.rarityKo || '') + (s.category === 'shared_aura' ? ' · 공통 보조 오라' : (s.branchId ? ' · 전직 갈래 스킬' : ' · 기본 스킬'))) : '스킬책';
      out.push({
        kind: 'book', id: itemId, itemId: itemId, skillId: s ? s.skillId : null, uid: g.uid, qty: g.qty,
        name: nm, rarity: (s && s.rarity) || 'common', ico: 'book',
        img: (typeof JC.bookIconUrl === 'function') ? JC.bookIconUrl(itemId) : null,
        desc: desc, sig: sig, opt: null
      });
    }
    return out;
  }
  function bagSlotBadgeKo(it) {
    if (!it) return '';
    if (it.kind === 'book') return '스킬책';
    if (it.kind === 'pot') return '물약';
    if (it.kind === 'mat') return '재료';
    if (it.kind === 'relic') return '성물';
    if (it.slot === 'weapon') { var cat = weaponCategoryOf(it.ref || it); return (WEAPON_RULES[cat] || WEAPON_RULES.one_hand_sword).nameKo; }
    if (it.slot === 'offhand') { var k = offhandKindOf(it.ref || it); return ({ shield: '방패', quiver: '화살통', tome: '마법서', bolt_case: '볼트통' })[k] || '보조'; }
    if (it.slot === 'ring1' || it.slot === 'ring2') return '반지';
    return SLOT_NAME[it.slot] || '장비';
  }
  function bagHeadText(it) {
    if (!it) return '';
    if (it.kind === 'book') {
      var JC = jobChangeApi(); var stx = null;
      try { stx = (JC && it.skillId && typeof JC.skillStateOf === 'function') ? JC.skillStateOf(it.skillId) : null; } catch (e) { stx = null; }
      if (!stx) return '미습득';
      return stx.level > 0 ? ('레벨 ' + stx.level + ' / ' + stx.maxLevel) : '미습득';
    }
    if (it.kind === 'relic') return it.sig || '여신의 등불';
    if (it.kind === 'pot' || it.kind === 'mat') return it.sig || '';
    return '';
  }
  /* fmtDelta '▲ +24' → 시안 표기 '(+24 ▲)' */
  function bagDeltaParen(dl) {
    if (!dl || dl.cls === 'eq') return '';
    var m = /^([▲▼])\s+([+-])(.+)$/.exec(dl.txt || '');
    if (!m) return '(' + (dl.txt || '') + ')';
    return '(' + m[2] + m[3] + ' ' + m[1] + ')';
  }

  /* ── 헤더: 가방 · N / M칸 · 골드 ── */
  function renderBagHeader() {
    var items = bagItems();
    var n = items.length;
    var cap = bagCapacityNow();
    if (el('bagGold')) el('bagGold').textContent = String(S.gold | 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (el('bagCount')) el('bagCount').textContent = String(n);
    if (el('bagCap')) el('bagCap').textContent = String(cap);
  }

  /* ── 좌: 핵심 슬롯 6 (투구·갑옷·장갑 / 무기·방패·반지) ── */
  function renderBagSlots() {
    var box = el('bagSlots'); if (!box) return;
    var cols = { L: '', R: '' };
    BAG_STAGE_SLOTS.forEach(function (d) {
      var it = null, slotKey = d.id;
      if (d.id === 'ring') {
        if (S.equipped.ring1) { it = S.equipped.ring1; slotKey = 'ring1'; }
        else if (S.equipped.ring2) { it = S.equipped.ring2; slotKey = 'ring2'; }
      } else it = S.equipped[d.id] || null;
      var filled = !!it;
      var rk = filled ? rarityKey(it.rarity) : '';
      var key = filled ? itemKey(it) : '';
      var sel = filled && bagSelKey === key;
      cols[d.col] += '<button type="button" class="gslot ' + (filled ? 'filled r-' + rk : 'empty') + (sel ? ' sel' : '') + '" data-slot="' + slotKey + '" title="' + bagEsc(filled ? (it.name + ' · ' + d.name + ' 장착 중') : (d.name + ' — 빈 슬롯')) + '" aria-label="' + bagEsc(d.name + (filled ? ' · ' + it.name + ' · ' + RARITY[rk].name : ' · 빈 슬롯')) + '">' +
        '<span class="gs-lbl">' + bagEsc(d.name) + '</span>' +
        '<span class="plate"><span class="plate-in">' + (filled ? iconHtmlFor(it) : '<span class="gico-svg">' + emptySlotIconHtml(d.id === 'ring' ? 'ring1' : d.id) + '</span>') + '</span></span>' +
        '</button>';
    });
    box.innerHTML = '<div class="gbag-slotcol col-l">' + cols.L + '</div><div class="gbag-slotcol col-r">' + cols.R + '</div>';
    Array.prototype.forEach.call(box.querySelectorAll('.gslot'), function (node) {
      node.addEventListener('click', function () {
        var slot = node.getAttribute('data-slot');
        var it = S.equipped[slot];
        if (!it) return;
        bagSelKey = itemKey(it);
        renderBagSlots(); renderBagGrid(); renderBagDetail();
      });
    });
  }

  /* ── 중: 색상 폴더 탭 1줄 ── */
  function renderBagFolders() {
    var box = el('bagFolders'); if (!box) return;
    var items = bagItems();
    var cnt = { all: items.length, gear: 0, book: 0, supply: 0 };
    items.forEach(function (it) { cnt[bagFolderOf(it)]++; });
    var html = '';
    BAG_FOLDERS.forEach(function (f) {
      var on = bagFolder === f.key;
      html += '<button type="button" role="tab" class="gfold k-' + f.key + (on ? ' on' : '') + '" data-folder="' + f.key + '" aria-selected="' + (on ? 'true' : 'false') + '" aria-label="' + f.name + ' · ' + cnt[f.key] + '종">' + f.name + '</button>';
    });
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('.gfold'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-folder');
        if (bagFolder === k) return;
        bagFolder = k; bagSelKey = null;
        ensureBagSel();
        renderBagFolders(); renderBagGrid(); renderBagSlots(); renderBagDetail();
        sfx('ui');
      });
    });
  }

  function bagKeyOfGearId(id) {
    var items = bagItems();
    for (var i = 0; i < items.length; i++) if (items[i].kind === 'gear' && items[i].id === id) return itemKey(items[i]);
    return null;
  }
  function ensureBagSel() {
    var items = bagItems(), ok = false;
    for (var i = 0; i < items.length; i++) if (itemKey(items[i]) === bagSelKey) { ok = true; break; }
    if (ok) return;
    var list = filteredBagItems(items);
    bagSelKey = list.length ? itemKey(list[0]) : null;
  }

  function renderBagGrid() {
    var g = el('bagGrid'); if (!g) return;
    var all = bagItems();
    var list = filteredBagItems(all);
    var cap = Math.ceil(Math.max(bagCapacityNow(), list.length) / 5) * 5;   /* 5열 — 마지막 줄은 빈칸으로 채워 줄을 맞춘다 */
    var IT = (typeof window !== 'undefined') ? window.Act1ItemTile : null;
    g.innerHTML = '';
    for (var i = 0; i < cap; i++) {
      var cell = document.createElement('div');
      var it = list[i];
      if (!it) {
        cell.className = 'gcell empty';
        cell.setAttribute('aria-hidden', 'true');
      } else {
        var rk = rarityKey(it.rarity);
        var key = itemKey(it);
        var sel = bagSelKey === key;
        cell.className = (IT && IT.tileClass ? IT.tileClass(it.rarity, 'gcell') : ('gcell r-' + rk)) + (sel ? ' sel' : '') + (it.eq ? ' is-eq' : '');
        cell.setAttribute('role', 'option');
        cell.setAttribute('data-key', key);
        cell.setAttribute('data-kind', it.kind);
        cell.setAttribute('data-rarity', rk);
        cell.setAttribute('data-glb', it.glb || '');
        cell.setAttribute('aria-label', it.name + ' · ' + RARITY[rk].name + (it.eq ? ' · 장착 중' : ''));
        cell.setAttribute('aria-selected', sel ? 'true' : 'false');
        cell.title = it.name + ' · ' + RARITY[rk].name;
        var qty = (it.kind === 'mat' || it.kind === 'pot' || it.kind === 'book') ? '<i class="gcell-qty">' + it.qty + '</i>' : '';
        cell.innerHTML = iconHtmlFor(it) + (it.eq ? '<span class="gcell-tag">장착</span>' : '') + qty;
        cell.addEventListener('click', function (k) {
          return function () { bagSelKey = k; renderBagGrid(); renderBagSlots(); renderBagDetail(); };
        }(key));
      }
      g.appendChild(cell);
    }
  }

  /* ── 우: 선택 아이템 상세 — 큰 유리광 아이콘 · 이름 · 등급·부위 배지 · 주요 수치 비교 · 간결한 설명 · 버튼 ── */
  function renderBagDetail() {
    var d = el('bagDetail'), frame = el('bagTipFrame');
    if (!d) return;
    var items = bagItems();
    var it = null;
    for (var i = 0; i < items.length; i++) if (itemKey(items[i]) === bagSelKey) { it = items[i]; break; }
    if (!it) {
      ensureBagSel();
      for (var i2 = 0; i2 < items.length; i2++) if (itemKey(items[i2]) === bagSelKey) { it = items[i2]; break; }
    }
    if (!it) {
      if (frame) frame.className = 'gbag-tipframe';
      d.innerHTML = '<div class="gbag-empty"><b>가방이 비어 있습니다</b><p>장비를 얻으면 이곳에 나타납니다.</p></div>';
      return;
    }
    var rk = rarityKey(it.rarity), R = RARITY[rk];
    if (frame) frame.className = 'gbag-tipframe';
    var badge = R.name + ' · ' + bagSlotBadgeKo(it);
    var stateKo = it.eq ? '장착 중' : '';

    /* ─ 주요 수치 비교 (장비·유품) ─ */
    var cur = null, nxt = null, cmpSlot = it.slot || null;
    var isGearLike = (it.kind === 'gear' || it.kind === 'heirloom') && cmpSlot;
    if (isGearLike) { cur = statTotals(null, null); nxt = statTotals(cmpSlot, it.ref || null); }
    var primaryKey = isGearLike ? (it.primary || (cmpSlot === 'weapon' ? 'atk' : 'def')) : null;
    var statHtml = '';
    if (isGearLike) {
      var pdef = STAT_ROWS.filter(function (r) { return r.k === primaryKey; })[0] || { fmt: 'num', label: STAT_LABEL[primaryKey] || '능력치' };
      var bigDelta = fmtDelta(cur[primaryKey], nxt[primaryKey], pdef.fmt);
      statHtml = '<div class="gbag-dtl-stat"><span class="lbl">' + (STAT_LABEL[primaryKey] || pdef.label) + '</span><b class="val">' + fmtStat(nxt[primaryKey], pdef.fmt) + '</b>' +
        (bigDelta.cls === 'eq' ? '' : '<span class="delta ' + bigDelta.cls + '">' + bagDeltaParen(bigDelta) + '</span>') + '</div>';
    } else {
      var hv = bagHeadText(it);
      var hlbl = it.kind === 'book' ? '스킬' : (it.kind === 'pot' ? '효과' : (it.kind === 'mat' ? '용도' : '성물'));
      statHtml = '<div class="gbag-dtl-stat"><span class="lbl">' + hlbl + '</span><b class="val txt">' + bagEsc(hv) + '</b></div>';
    }

    var html = '';
    html += '<div class="gbag-dtl">';
    html += '<div class="gbag-bigwrap"><span class="gbag-bigicon a1-itile r-' + rk + '" aria-hidden="true">' + iconHtmlFor(it) + '</span></div>';
    html += '<h3 class="gbag-dtl-name">' + bagEsc(it.name) + '</h3>';
    html += '<div class="gbag-dtl-badge"><span class="gbag-bd r-' + rk + '">' + bagEsc(badge + (stateKo ? ' · ' + stateKo : '')) + '</span></div>';
    html += '<div class="gbag-dtl-div" aria-hidden="true"></div>';
    html += statHtml;
    html += '<div class="gbag-dtl-desc">' + bagEsc(it.desc || '') +
      ((it.opt && it.opt.length) ? '<span class="extra">' + it.opt.map(function (o) { return '<b>' + bagEsc(o.n) + '</b> — ' + bagEsc(o.d); }).join('<br>') + '</span>' : '') + '</div>';

    /* ─ 하단 버튼: [장착하기]/[해제하기]/[사용하기]/[배우기] (앤틱 골드) + [분해] (보조) ─ */
    var canUseBook = false, bookWhy = '';
    html += '<div class="gbag-tipacts">';
    if (it.kind === 'heirloom') {
      if (it.eq) html += '<button type="button" class="gbtn main primary" id="dUnequipBtn">해제하기</button>';
      else html += '<button type="button" class="gbtn main primary" id="dEquipBtn">장착하기</button>';
      if (S.heirloom.stage === 1) {
        var cost = CFG.UPGRADE_COSTS[2];
        var okUp = A1.upgradeReady();
        html += '<button type="button" class="gbtn sub" id="dUpBtn"' + (okUp ? '' : ' disabled') + ' title="유품 연마 · 강화">유품 강화 <small>철 ' + Math.min(S.mats.rustIron, cost.mats.rustIron) + '/' + cost.mats.rustIron + ' · 가죽 ' + Math.min(S.mats.roughLeather, cost.mats.roughLeather) + '/' + cost.mats.roughLeather + ' · ' + cost.gold + ' G</small></button>';
      } else {
        html += '<button type="button" class="gbtn sub" disabled>분해 불가</button>';
      }
    } else if (it.kind === 'gear') {
      if (it.eq) {
        html += '<button type="button" class="gbtn main primary" id="dUnequipBtn">해제하기</button>';
        html += '<button type="button" class="gbtn sub" disabled>장착 중 · 분해 불가</button>';
      } else {
        html += '<button type="button" class="gbtn main primary" id="dEquipBtn">장착하기</button>';
        var sv = canSalvage(it);
        html += '<button type="button" class="gbtn sub" id="dSalvageBtn"' + (sv ? '' : ' disabled') + ' title="분해">분해' + (sv ? ' <small>+' + salvageValue(it) + ' G</small>' : '') + '</button>';
      }
    } else if (it.kind === 'relic') {
      html += '<button type="button" class="gbtn main" disabled>성물 · 등불 각성기</button>';
      html += '<button type="button" class="gbtn sub" disabled>분해 불가</button>';
    } else if (it.kind === 'pot') {
      html += '<button type="button" class="gbtn main primary" id="dPotBtn">사용하기</button>';
      html += '<button type="button" class="gbtn sub" disabled>분해 불가</button>';
    } else if (it.kind === 'book') {
      var JC2 = jobChangeApi();
      try {
        var guard = (JC2 && it.skillId && typeof JC2.canLearn === 'function') ? JC2.canLearn(it.skillId) : null;
        var stx = (JC2 && it.skillId && typeof JC2.skillStateOf === 'function') ? JC2.skillStateOf(it.skillId) : null;
        canUseBook = !!(guard && guard.ok && guard.allowed && stx && stx.level < stx.maxLevel);
        if (!canUseBook) {
          if (stx && stx.level >= stx.maxLevel) bookWhy = '이미 최대 레벨이다';
          else bookWhy = (guard && typeof JC2.learnReasonKo === 'function') ? (JC2.learnReasonKo(guard) || '') : '습득할 수 없다';
        }
      } catch (e3) { canUseBook = false; }
      html += '<button type="button" class="gbtn main primary" id="dLearnBtn"' + (canUseBook ? '' : ' disabled') + ' title="' + bagEsc(bookWhy) + '">배우기</button>';
      html += '<button type="button" class="gbtn sub" disabled' + (bookWhy ? ' title="' + bagEsc(bookWhy) + '"' : '') + '>' + (bookWhy ? '습득 불가' : '분해 불가') + '</button>';
    } else {
      html += '<button type="button" class="gbtn main" disabled>재료</button>';
    }
    html += '</div>';
    html += '</div>';

    d.innerHTML = html;

    /* ─ 이벤트 연결 ─ */
    var up = el('dUpBtn');
    if (up) up.addEventListener('click', function () { doUpgrade(); });
    var pb = el('dPotBtn');
    if (pb) pb.addEventListener('click', function () { usePotion(it.id); });
    var ub = el('dUnequipBtn');
    if (ub) ub.addEventListener('click', function () { unequipGear(it.kind === 'heirloom' ? 'weapon' : (it.ref && it.ref.slot)); });
    var eqb = el('dEquipBtn');
    if (eqb) eqb.addEventListener('click', function () { if (it.ref) equipGear(it.ref); });
    var lb = el('dLearnBtn');
    if (lb && canUseBook) lb.addEventListener('click', function () {
      var JC3 = jobChangeApi(); if (!JC3 || typeof JC3.learnBook !== 'function') return;
      try { JC3.learnBook(it.uid); } catch (e4) { /* noop */ }
      if (A1.bagOpen) renderBag();
      try { A1.updateHud(); } catch (e5) { /* noop */ }
    });
    var sb = el('dSalvageBtn');
    if (sb && canSalvage(it)) sb.addEventListener('click', function () {
      var idx = S.backpack.indexOf(it.ref);
      if (idx < 0) return;
      var gold = salvageValue(it);
      S.backpack.splice(idx, 1);
      S.gold += gold;
      sfx('gold');
      toast(icoSvg('coin') + ' 분해 완료 — ' + it.name + ' (+' + gold + ' G)');
      bagSelKey = null;
      afterEquipmentChange();
    });
  }

  /* ── 캐릭터 스탯 분배 시트 (#1 레벨업 +3점 · #2 이속 · #3 공속 1:1 단일 공식) ── */
  function renderCharSheet() {
    var box = el('bagCharSheet'); if (!box) return;
    var W = wired();
    var st = (W && W.stats) ? W.stats.getState() : null;
    var keys = ['str', 'dex', 'int', 'vit'];
    var un = st ? st.unspentPoints : 0;
    if (st) {
      keys.forEach(function (k) {
        var v = el('csVal' + k.charAt(0).toUpperCase() + k.slice(1)); if (v) v.textContent = String(st.stats[k]);
        var btn = box.querySelector('.cs-plus[data-stat="' + k + '"]');
        if (btn) btn.disabled = !(un > 0 && st.stats[k] < (st.statCap || 99));
      });
      if (el('csUnspent')) el('csUnspent').textContent = String(un);
      if (el('csLv')) el('csLv').textContent = 'Lv.' + S.level;
      var pt = box.querySelector('.cs-pt'); if (pt) pt.classList.toggle('has', un > 0);
      var d = st.derived;
      if (el('csDerived')) el('csDerived').innerHTML = '물리 공격력 <b>' + S.atk + '</b> · 방어 <b>' + S.def + '</b> · 최대 HP <b>' + S.maxHp + '</b> · 치명타 <b>' + Math.round(S.crit * 10000) / 100 + '%</b> · 회피 <b>' + d.dodgeChancePct + '%</b>';
    }
    if (W && W.formatMoveSpeed) { try { if (el('csMoveSpeed')) el('csMoveSpeed').textContent = W.formatMoveSpeed({ mounted: !!(S.moveSpeed && S.moveSpeed.mounted), charging: !!(S.moveSpeed && S.moveSpeed.charging), shoeGrade: shoeGradeNow(), walkBuffPct: walkBuffPctNow(), indoor: isIndoorLikeMode(A1.mode) }); } catch (e) { /* noop */ } }
    if (W && W.formatAttackSpeed) { try { if (el('csAtkSpeed')) el('csAtkSpeed').textContent = W.formatAttackSpeed({ weaponType: (weaponRuleNow() || {}).spd || CLASS_WEAPON_TYPE[S.classId] || 'one_hand_sword', gloveGrade: gloveGradeNow() }); } catch (e2) { /* noop */ } }
  }
  function bindCharSheet() {
    var box = el('bagCharSheet'); if (!box) return;
    box.addEventListener('click', function (e) {
      var btn = (e.target && e.target.closest) ? e.target.closest('.cs-plus') : null;
      if (!btn || btn.disabled) return;
      A1.allocateStat(btn.getAttribute('data-stat'));
    });
  }
  function allocateStat(key) {
    var W = wired(); if (!W || !W.stats) return { ok: false, reason: 'no_stats_module' };
    var beforeMax = S.maxHp;
    var r = W.stats.allocateStat(key, 1);
    if (r && r.ok) {
      recalcStats();
      var gain = S.maxHp - beforeMax;
      if (gain > 0) S.hp = Math.min(S.maxHp, S.hp + gain);
      sfx('ui'); toast(icoSvg('star') + ' ' + r.nameKo + ' +1 — 남은 포인트 ' + r.unspentPoints + '점');
      syncHeroEquipment();
      if (A1.bagOpen) renderBag();
      A1.updateHud();
    }
    return r;
  }
  A1.allocateStat = allocateStat;
  A1.statsState = function () {
    var W = wired();
    return { stats: (W && W.stats) ? W.stats.getState() : null, moveSpeed: S.moveSpeed || null, atkSpeed: S.atkSpeed || null, playerSpeed: S.speed, atkCdBase: S.atkCdBase, def: S.def, maxHp: S.maxHp, maxMp: S.maxMp, atk: S.atk, crit: S.crit, critDmg: S.critDmg, dodge: S.dodge, mainStatMult: S.mainStatMult, sheet: S.sheet || null };
  };

  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-28 #74 — 캐릭터 창 v3 (act1_char_window.js) 데이터 단일 출구
   *  · 화면(act1_char_window.js)은 공식을 다시 쓰지 않는다 — 여기서 주는 값과
   *    단일 전투 공식(act1_combat_formula.js) 결과만 그린다. · 11칸 = 좌 5 + 우 5 + 발밑 등불
   * ══════════════════════════════════════════════════════════════════════════ */
  var CW_SLOTS = [
    { id: 'helm', side: 'L', label: '투구' },
    { id: 'armor', side: 'L', label: '갑옷' },
    { id: 'gloves', side: 'L', label: '장갑' },
    { id: 'belt', side: 'L', label: '허리띠' },
    { id: 'boots', side: 'L', label: '장화' },
    { id: 'weapon', side: 'R', label: '무기' },
    { id: 'offhand', side: 'R', label: '보조/방패' },
    { id: 'amulet', side: 'R', label: '목걸이' },
    { id: 'ring1', side: 'R', label: '반지 1' },
    { id: 'ring2', side: 'R', label: '반지 2' }
  ];
  function cwSlotInfo(d) {
    var it = S.equipped[d.id] || null;
    /* 양손 무기(대검·도끼·망치·장창·롱보우·대지팡이) 장착 중에는 보조/방패 슬롯 잠금 — 1막 확정 규칙(#74 체크리스트) */
    if (d.id === 'offhand' && !it) {
      var ruleW = null; try { ruleW = weaponRuleNow(); } catch (e0) { ruleW = null; }
      if (ruleW && ruleW.twoHanded) return { id: d.id, side: d.side, label: d.label, filled: false, locked: true, lockReason: '양손 무기 — 보조 슬롯 잠금', emptyHtml: emptySlotIconHtml(d.id) };
    }
    if (!it) return { id: d.id, side: d.side, label: d.label, filled: false, emptyHtml: emptySlotIconHtml(d.id) };
    var rk = rarityKey(it.rarity);
    return { id: d.id, side: d.side, label: d.label, filled: true, name: it.name, rarity: rk, rarityName: RARITY[rk].name, iconHtml: iconHtmlFor(it) };
  }
  function cwRelicInfo() {
    if (!S.relic) return { filled: false, label: '등불', emptyHtml: icoSvg('lantern') };
    return {
      filled: true, label: '등불', name: RELIC_DEF.name, stageName: RELIC_DEF.stageName, rarity: 'mythic', rarityName: '신화',
      iconHtml: '<img class="gico" src="' + RELIC_DEF.icon + '" alt="" draggable="false">'
    };
  }
  A1.charWindowContext = function () {
    var W = wired();
    var st = null; try { st = (W && W.stats) ? W.stats.getState() : null; } catch (e) { st = null; }
    var b = equipBonus();
    var input = charSheetInput(b, st ? st.stats : null);
    return { input: input, stats: input.stats, unspent: st ? st.unspentPoints : 0, statCap: st ? (st.statCap || 99) : 99, level: S.level, classId: S.classId };
  };
  A1.charWindowData = function () {
    var c = CFG.CLASSES[S.classId];
    var CF = combatFormula();
    var ctx = A1.charWindowContext();
    var sheet = null; try { sheet = (CF && CF.computeCharacterSheet) ? CF.computeCharacterSheet(ctx.input) : null; } catch (e) { sheet = null; }
    var B = hdBridge(); var snap = null; try { snap = (B && B.rankSnapshot) ? B.rankSnapshot() : null; } catch (e2) { snap = null; }
    var slots = {}; CW_SLOTS.forEach(function (d) { slots[d.id] = cwSlotInfo(d); });
    var rec = (CF && CF.CLASS_RECOMMENDED_STATS) ? (CF.CLASS_RECOMMENDED_STATS[S.classId] || ['str', 'vit']) : ['str', 'vit'];
    var recKo = rec.map(function (k) { return (CF && CF.STAT_MAPPING && CF.STAT_MAPPING[k]) ? CF.STAT_MAPPING[k].nameKo : k; });
    var eqTitle = null;
    if (snap && snap.titles) { for (var ti = 0; ti < snap.titles.length; ti++) if (snap.titles[ti].equipped) eqTitle = snap.titles[ti]; }
    var descs = {};
    ['str', 'dex', 'int', 'vit'].forEach(function (k) { descs[k] = (CF && CF.describeStat) ? CF.describeStat(k) : ''; });
    return {
      name: S.heroName, classId: S.classId, className: c.name, epithet: c.epithet || '', level: S.level, gender: S.gender,
      slots: slots, slotOrderL: ['helm', 'armor', 'gloves', 'belt', 'boots'], slotOrderR: ['weapon', 'offhand', 'amulet', 'ring1', 'ring2'],
      relic: cwRelicInfo(),
      rank: snap ? { rankId: snap.rankId, rankLevel: snap.rankLevel, rankNameKo: snap.rankNameKo, tierKo: snap.tierKo, requirementKo: snap.requirementKo || '', next: snap.next || null } : { rankId: 'youth', rankLevel: 1, rankNameKo: '고향의 청년', tierKo: '평민', requirementKo: '' },
      titles: snap ? snap.titles : [], unlockedTitles: snap ? snap.unlockedTitles.length : 0, equippedTitleId: snap ? snap.equippedTitleId : null,
      equippedTitleName: eqTitle ? eqTitle.nameKo : '없음',
      stats: ctx.stats, unspent: ctx.unspent, statCap: ctx.statCap,
      recommendation: { keys: rec, label: '추천 (' + c.name + '): ' + recKo.join(' · ') },
      sheet: sheet,
      sheetText: (sheet && CF && CF.formatSheetSummary) ? CF.formatSheetSummary(sheet) : '',
      statDescriptions: descs,
      statIcons: { str: CF && CF.STAT_MAPPING ? CF.STAT_MAPPING.str.nameKo : '힘', dex: '민첩', int: '지능', vit: '체력' }
    };
  };
  /* 미리보기 — 현재 스탯 + pending(분배 예정 +/-)으로 단일 전투 공식만 다시 계산 */
  A1.charWindowPreview = function (pendingMap) {
    var CF = combatFormula(); if (!CF || !CF.computeCharacterSheet) return null;
    var ctx = A1.charWindowContext();
    var stats = { str: ctx.stats.str, dex: ctx.stats.dex, int: ctx.stats.int, vit: ctx.stats.vit };
    if (pendingMap) {
      for (var k in pendingMap) {
        if (Object.prototype.hasOwnProperty.call(pendingMap, k) && stats[k] != null) stats[k] += Number(pendingMap[k]) || 0;
      }
    }
    var inp = {}; for (var kk in ctx.input) if (Object.prototype.hasOwnProperty.call(ctx.input, kk)) inp[kk] = ctx.input[kk];
    inp.stats = stats;
    return CF.computeCharacterSheet(inp);
  };
  /* 확정 — pending 묶음을 원자적으로 분배(W.stats.allocateStats)하고 전투 공식으로 재계산 */
  A1.charWindowApply = function (pendingMap) {
    var W = wired(); if (!W || !W.stats) return { ok: false, reason: 'no_stats_module' };
    var beforeMax = S.maxHp, beforeMp = S.maxMp;
    var r = W.stats.allocateStats(pendingMap);
    if (r && r.ok) {
      recalcStats();
      var gh = S.maxHp - beforeMax; if (gh > 0) S.hp = Math.min(S.maxHp, S.hp + gh);
      var gm = S.maxMp - beforeMp; if (gm > 0) S.mp = Math.min(S.maxMp, S.mp + gm);
      syncHeroEquipment();
      if (A1.bagOpen) renderBag();
      if (A1.saveNow) { try { A1.saveNow(); } catch (e) { /* noop */ } }
      A1.updateHud();
    }
    return r;
  };
  A1.combatFormulaInfo = function () {
    var CF = combatFormula();
    return { available: !!CF, validate: (CF && CF.validateCombatFormula) ? CF.validateCombatFormula() : null, sheet: S.sheet || null, crit: S.crit, critDmg: S.critDmg, dodge: S.dodge, mainStatMult: S.mainStatMult };
  };
  A1.recalcStats = function () { recalcStats(); return S.sheet || null; };

  /* #88④ 2026-12-29 — 가방 열림 속도: 마지막으로 그린 상태와 같으면 DOM 전체 재빌드 생존
   * #89 (DOT 04:30 재검수 P1) — 서명이 도감 id·수량만 보던 버그 수정: 화면에 그리는 실제 필드
   *   (객체 신원/uid · rarity · name · stats · primary · sig · desc · opt · 수량 · 장착 · 단계)를 전부 담는다.
   *   장비 12슬롯 · 재화 · 재료 · 물약 · 유물 · 유품 · 스킬책 원장(revision·books·learned) · 스탯 시트 · 스택 수까지.
   *   → 창고 · 상점 · 장비 변경이 가방 밖에서 일어나도 openBag 때 서명이 달라져 다시 그린다. */
  var bagLastSig = null;
  function bagStatsJson(stats) { if (!stats) return ''; try { return JSON.stringify(stats); } catch (e) { return String(stats); } }
  function bagItemSig(it) {
    if (!it) return '';
    var op = ''; if (it.opt && it.opt.length) { try { op = JSON.stringify(it.opt); } catch (e) { op = String(it.opt.length); } }
    return [it.kind || '', it.id || '', it.glb || '', it.img || '', it.name || '', it.rarity || '', it.qty || '',
      it.eq ? 1 : 0, it.stage || '', it.slot || '', it.primary || '', bagStatsJson(it.stats), it.sig || '', it.desc || '', op,
      it.uid || '', it.ref ? bagObjId(it.ref) : ''].join('\u0001');
  }
  function bagEquipSig(it) {
    if (!it) return '-';
    return [bagObjId(it), it.kind || '', it.id || '', it.name || '', it.rarity || '', it.stage || '', it.glb || '',
      bagStatsJson(it.stats), it.primary || '', it.armorMode || '', it.weaponClass || '', it.offhandKind || '',
      it.sig || '', it.desc || ''].join('\u0001');
  }
  function bagViewSig() {
    var items = bagItems(), ks = [];
    for (var i = 0; i < items.length; i++) ks.push(bagItemSig(items[i]));
    var eq = [];
    for (var j = 0; j < EQUIP_SLOT_IDS.length; j++) eq.push(bagEquipSig(S.equipped[EQUIP_SLOT_IDS[j]]));
    var jrev = '';
    var JC = jobChangeApi();
    if (JC && typeof JC.info === 'function') { try { var ji = JC.info(); jrev = (ji.revision | 0) + ':' + (ji.books | 0) + ':' + (ji.learned | 0); } catch (e3) { jrev = ''; } }
    return [
      ks.join('\u0002'), eq.join('\u0002'), S.gold | 0, S.upgraded ? 1 : 0, S.heirloom ? (S.heirloom.stage | 0) : 0,
      S.level | 0, S.classId || '', S.potions.hp | 0, S.potions.mp | 0, S.mats.rustIron | 0, S.mats.roughLeather | 0,
      S.relic ? ((S.relic.id || 'r') + ':' + (S.relic.stage | 0)) : '-',
      PREVIEW.active ? 1 : 0, bagFolder, bagSelKey || '', jrev,
      (S.sheet ? JSON.stringify(S.sheet) : ''), (S.backpack ? S.backpack.length | 0 : 0)
    ].join('#');
  }
  /** #89 — 가방 캐시 명시 무효화(창고 · 상점 · 장비 변경 훅에서 호출 가능) */
  A1.bagInvalidate = function () { bagLastSig = null; return true; };
  function renderBag() {
    ensureBagSel();
    renderBagHeader();
    renderBagSlots();
    renderBagFolders();
    renderBagGrid();
    renderBagDetail();
    bagLastSig = bagViewSig();
  }
  bindCharSheet();

  /* ── 자동장착 · 일괄 분해 ── */
  function autoEquipBest() {
    var all = allOwnedGear();
    var best = {};
    for (var i = 0; i < all.length; i++) {
      var g = all[i]; if (!g || !g.slot) continue;
      if (!best[g.slot] || itemPower(g) > itemPower(best[g.slot]) + 1e-9) best[g.slot] = g;
    }
    var changed = [];
    Object.keys(best).forEach(function (slot) {
      var want = best[slot];
      if (S.equipped[slot] === want) return;
      var idx = S.backpack.indexOf(want);
      if (idx < 0) return;
      if (slot === 'offhand') return;   /* 보조는 무기 확정 뒤에 검사 */
      var curEq = S.equipped[slot];
      S.backpack.splice(idx, 1);
      if (curEq) S.backpack.push(curEq);
      S.equipped[slot] = want;
      changed.push(want.name);
    });
    if (best.offhand && S.equipped.offhand !== best.offhand && canEquipOffhandNow(best.offhand).ok) {
      var oi = S.backpack.indexOf(best.offhand);
      if (oi >= 0) { var oc = S.equipped.offhand; S.backpack.splice(oi, 1); if (oc) S.backpack.push(oc); S.equipped.offhand = best.offhand; changed.push(best.offhand.name); }
    }
    releaseIncompatibleOffhand();
    if (changed.length) {
      sfx('level');
      toast(icoSvg('star') + ' 자동장착 — ' + changed.length + '부위 교체 · ' + changed.join(' · '));
      afterEquipmentChange();
    } else {
      toast(icoSvg('star') + ' 자동장착 — 이미 가장 좋은 장비를 착용 중입니다');
      renderBag();
    }
    return changed;
  }
  function bulkDismantle() {
    var cands = bulkCandidates();
    if (!cands.length) return 0;
    var total = 0;
    for (var i = 0; i < cands.length; i++) {
      var idx = S.backpack.indexOf(cands[i]);
      if (idx >= 0) { S.backpack.splice(idx, 1); total += salvageValue(cands[i]); }
    }
    S.gold += total;
    sfx('gold');
    toast(icoSvg('coin') + ' 하급 일괄 분해 — ' + cands.length + '점 (+' + total + ' G)');
    bagSelKey = null;
    afterEquipmentChange();
    return total;
  }

  /* ── QA 6단계 등급·28종 샘플 (일반 플레이 초기 가방은 그대로 1막 규칙) ── */
  function cloneCatalog(id) {
    var c = CATALOG_BY_ID[id]; if (!c) return null;
    var o = {}; for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k)) o[k] = c[k];
    o.kind = 'gear'; o.stats = c.stats ? JSON.parse(JSON.stringify(c.stats)) : null; o.opt = c.opt ? c.opt.map(function (x) { return { n: x.n, d: x.d }; }) : null;
    return o;
  }
  A1.previewAllRarities = function (opts) {
    if (!PREVIEW.active) {
      PREVIEW.snap = {
        equipped: (function () { var m = {}; EQUIP_SLOT_IDS.forEach(function (k) { m[k] = S.equipped[k]; }); return m; })(),
        backpack: S.backpack.slice(), heirloom: S.heirloom ? { stage: S.heirloom.stage } : null,
        mats: { rustIron: S.mats.rustIron, roughLeather: S.mats.roughLeather },
        potions: { hp: S.potions.hp, mp: S.potions.mp }, gold: S.gold, hp: S.hp, mp: S.mp
      };
    }
    var eq = makeEmptyEquipped();
    eq.weapon = cloneCatalog('e_grimoire'); eq.offhand = cloneCatalog('s_kite_shield'); eq.helm = cloneCatalog('s_knight_greathelm');
    eq.armor = cloneCatalog('r_plate_cuirass'); eq.pants = cloneCatalog('s_greaves'); eq.gloves = cloneCatalog('r_gauntlets');
    eq.boots = cloneCatalog('c_cloth_boots'); eq.cape = cloneCatalog('u_wool_cloak'); eq.amulet = cloneCatalog('l_lantern_amulet'); eq.ring1 = cloneCatalog('m_ember_ring');
    var used = ['e_grimoire', 's_kite_shield', 's_knight_greathelm', 'r_plate_cuirass', 's_greaves', 'r_gauntlets', 'c_cloth_boots', 'u_wool_cloak', 'l_lantern_amulet', 'm_ember_ring'];
    var bp = [];
    BAG_CATALOG.forEach(function (c) { if (used.indexOf(c.id) < 0) bp.push(cloneCatalog(c.id)); });
    S.equipped = eq; S.backpack = bp; S.heirloom = null;
    S.mats.rustIron = 0; S.mats.roughLeather = 0; S.potions.hp = 0; S.potions.mp = 0;
    PREVIEW.active = true;
    recalcStats(); S.hp = S.maxHp; S.mp = S.maxMp;
    attachWeapon(); syncHeroEquipment();
    bagFolder = 'all'; bagFilter.rarity = 'all'; bagFilter.slot = 'all'; bagFilter.page = 0;
    bagSelKey = bagKeyOfGearId('m_ember_ring');
    if (!A1.bagOpen) A1.openBag(); else renderBag();
    bagFolder = 'all';
    bagSelKey = bagKeyOfGearId('m_ember_ring');
    renderBag();
    if (opts && opts.select) { bagSelKey = bagKeyOfGearId(opts.select) || bagSelKey; renderBag(); }
    return A1.bagState();
  };
  function exitPreviewRarities(silent) {
    if (!PREVIEW.active) return false;
    var sn = PREVIEW.snap; PREVIEW.snap = null; PREVIEW.active = false;
    if (sn) {
      S.equipped = makeEmptyEquipped();
      EQUIP_SLOT_IDS.forEach(function (k) { S.equipped[k] = sn.equipped[k] || null; });
      S.backpack = sn.backpack || []; S.heirloom = sn.heirloom || null;
      S.mats.rustIron = sn.mats.rustIron; S.mats.roughLeather = sn.mats.roughLeather;
      S.potions.hp = sn.potions.hp; S.potions.mp = sn.potions.mp; S.gold = sn.gold;
      recalcStats(); if (S.hp > S.maxHp) S.hp = S.maxHp; if (S.mp > S.maxMp) S.mp = S.maxMp;
      attachWeapon(); syncHeroEquipment();
    }
    bagSelKey = null; bagFolder = 'all'; bagFilter.rarity = 'all'; bagFilter.slot = 'all'; bagFilter.page = 0;
    if (!silent && A1.bagOpen) renderBag();
    if (!silent) A1.updateHud();
    return true;
  }
  A1.exitPreviewRarities = function () { return exitPreviewRarities(false); };
  A1.bagCatalog = function () {
    return BAG_CATALOG.map(function (c) { return { id: c.id, glb: c.glb, icon: glbPath(c.glb), name: c.name, slot: c.slot, rarity: c.rarity, stats: c.stats, sig: c.sig }; });
  };
  A1.bagGlbList = function () { return BAG_GLB_NAMES.slice(); };
  /** #73 QA — 가방 실사 아이콘 250종 실배선 상태 (기준표 검증 + 가방 DOM 의 gico PNG 로드 상태) */
  A1.bagIconState = function () {
    var bag = el('a1Bag');
    var imgs = bag ? Array.prototype.slice.call(bag.querySelectorAll('img.gico')) : [];
    var broken = imgs.filter(function (i) { return !(i.complete && i.naturalWidth > 0); });
    var svgFallback = bag ? bag.querySelectorAll('#bagGrid .gico-svg, .gbag-medal .gico-svg, .gbag-cmplabel .gico-svg').length : 0;
    var svgEmptySlots = bag ? bag.querySelectorAll('.gslot .gico-svg').length : 0;   /* 빈 장착 슬롯 실루엣 — 아이템 아이콘 아님 */
    var items = bagItems();
    var noGlb = items.filter(function (it) { return !(BAG_ICONS && BAG_ICONS.resolve(it, { classId: S.classId })); }).map(function (it) { return it.id || it.kind; });
    return {
      registry: BAG_GLB_NAMES.length,
      verify: BAG_ICONS && BAG_ICONS.verify ? BAG_ICONS.verify() : null,
      mappedItems: BAG_ICONS ? Object.keys(BAG_ICONS.ITEM_GLB).length : 0,
      catalog: BAG_CATALOG.length + BAG_CATALOG_EXTRA.length,
      items: items.length, noGlb: noGlb,
      domImgs: imgs.length, broken: broken.length, brokenSrc: broken.slice(0, 4).map(function (i) { return i.getAttribute('src'); }),
      svgFallback: svgFallback,
      svgEmptySlots: svgEmptySlots,
      open: !!A1.bagOpen
    };
  };
  A1.bagState = function () {
    var items = bagItems();
    var rarities = {}; RARITY_ORDER.forEach(function (k) { rarities[k] = 0; });
    items.forEach(function (it) { var k = rarityKey(it.rarity); rarities[k]++; });
    var eqFilled = EQUIP_SLOT_IDS.filter(function (s) { return !!S.equipped[s]; });
    var list = filteredBagItems(items);
    return {
      open: !!A1.bagOpen, preview: !!PREVIEW.active, selected: bagSelKey, page: 0, pageCount: bagPageCount(list.length),
      folder: bagFolder, rarityFilter: bagFilter.rarity, slotFilter: bagFilter.slot,
      items: items.length, rarities: rarities, equipped: eqFilled, equippedCount: eqFilled.length,
      backpack: S.backpack.length, gold: S.gold, filterCount: list.length,
      cards: Array.prototype.map.call((el('bagGrid') || { children: [] }).children, function (c) { return { cls: c.className, key: c.getAttribute('data-key'), rar: c.getAttribute('data-rarity'), glb: c.getAttribute('data-glb'), img: !!c.querySelector('img.gico') }; })
    };
  };

  A1.openBag = function () {
    if (A1.charWinOpen && A1.closeCharWin) { try { A1.closeCharWin(); } catch (e0) { /* noop */ } }
    cancelMoveInput('bag');   /* #88⑤ 가방 오픈 순간 플레이어 이동 즉시 취소 */
    A1.bagOpen = true;
    if (!PREVIEW.active) { bagFilter.page = 0; bagFolder = 'all'; bagSelKey = null; ensureBagSel(); }
    if (A1.closeMenu) A1.closeMenu();
    if (bagLastSig !== bagViewSig()) renderBag();   /* #88④ 같은 상태면 DOM 재빌드 생존 → 즉시 열림 (#89 서명 전면 보강) */
    el('a1Bag').classList.remove('a1-hidden');
    return A1.bagState();
  };
  A1.closeBag = function () {
    if (PREVIEW.active) exitPreviewRarities(true);
    A1.bagOpen = false;
    el('a1Bag').classList.add('a1-hidden');
    A1.updateHud();
    return true;
  };
  if (el('bagClose')) el('bagClose').addEventListener('click', function () { A1.closeBag(); });
  if (el('a1Bag')) el('a1Bag').addEventListener('click', function (e) { if (e.target === el('a1Bag')) A1.closeBag(); });
  if (el('bagAutoEquip')) el('bagAutoEquip').addEventListener('click', function () { autoEquipBest(); });
  if (el('bagBulk')) el('bagBulk').addEventListener('click', function () { bulkDismantle(); });
  if (el('bagPagePrev')) el('bagPagePrev').addEventListener('click', function () { if (bagFilter.page > 0) { bagFilter.page--; renderBagGrid(); } });
  if (el('bagPageNext')) el('bagPageNext').addEventListener('click', function () { bagFilter.page++; renderBagGrid(); });
  A1.bagAutoEquip = autoEquipBest;
  A1.bagBulkDismantle = bulkDismantle;

/* ==== END BAG ==== */

  /* ------------------------------------------------------ 사운드 구역 동기화 — 8곡 BGM 자동 크로스페이드 (2탄: 여관 곡 추가) */
  function audioZoneNow() {
    if (A1.mode === 'indoor') return 'cabin';
    if (A1.mode === 'chief') return 'chief';
    if (A1.mode === 'inn') return 'inn';
    if (A1.mode === 'east') return 'east';               /* resolveTrack('east') → 'field' */
    if (A1.mode === 'road') return EXT.zoneId === 'gate_hill_road' ? 'gate_hill_road' : 'sunset_road';   /* ① 노을 가도 · ② 성문 언덕길 전용 BGM */
    if (A1.mode === 'dungeon') return EXT.zoneId === 'dungeon_ore' ? 'dungeon2' : (EXT.zoneId === 'dungeon_crypt' ? 'dungeon3' : 'dungeon1');
    if (A1.mode === 'well') return 'dungeon2';           /* 우물 지하 비밀 수로 — 숨겨진 지하 물길 곡 */
    if (!heroPeaceful()) return 'field';
    return 'village';
  }
  function syncAudioZone() {
    var AA = window.Act1Audio;
    if (!AA || !AA.setZone) return;
    var z = audioZoneNow();
    if (z !== audioZoneLast) { audioZoneLast = z; AA.setZone(z); }
  }
  /* QA·던전 배선용 — 'dungeon1' | 'dungeon2' | 'dungeon3' | 'boss' 수동 override(null 이면 자동 복귀) */
  A1.setMusicZone = function (id) {
    var AA = window.Act1Audio;
    if (!AA) return null;
    if (id == null) { var c = AA.clearManual(); audioZoneLast = null; return c; }
    audioZoneLast = 'manual:' + id;
    return AA.setMusic(id);
  };
  A1.audioZoneNow = audioZoneNow;

  /* ══════════════════════════════════════════════════════════════════════════
   * #65 (2026-12-28) 이동 포탈(웨이포인트) + 개인 귀환 포탈 — 완전 분리 개편
   * ──────────────────────────────────────────────────────────────────────────
   *  ① 거점 고정 포탈(푸른빛 룬 석조 아치 · act1_waypoint_darkengine.js · 시안 waypoint-portal-ui-mockup.png)
   *     · 고향 마을 광장 **동쪽 사이드**(9.4, -1.0) / 동쪽 망루 **남동 사이드**(124.5, 9.0) — 시야 안 가리는 사이드
   *     · 처음엔 꺼진 돌(잠들었다) → 밟으면 **푸른빛으로 깨어남** → 「이동 포탈」 창
   *       · 1막 시점엔 연결된 타 지역이 아직 없으므로 「현재 위치」 줄 + 「미발견」 잠금 줄만 (군더더기 문구 0)
   *       · 발걸음으로 발견한 거점은 [이동] 버튼으로 원터치 왕복 (작은 고향 마을 ↔ 동쪽 망루)
   *     · 던전 보스 홀 복귀 포탈 → **마을 사이드 이동 포탈 앞** 귀환 (leaveDungeonByPortal)
   *  ② 개인 귀환 포탈(보랏빛 차원 균열 소용돌이 · portal_diablo_darkengine.js — 별도 색·모양)
   *     · 탐험 슬롯 4번(푸른 오브) / P 키 — 마을 광장 **서쪽 빈자리**(-9.8, 0.3 · 모닥불·여신·우물·NPC·고정 포탈과 겹침 0)에 임시 생성
   *     · 사냥터에서 열면 방금 자리를 기억 → 광장 빈자리로 귀환 → 다시 밟으면 방금 자리 복귀 + 포탈 자동 소멸
   *     · 마을에서 열면 광장 빈자리에 열림 → 밟으면 방금 자리로 복귀 + 자동 소멸 (재방문 가능)
   * ══════════════════════════════════════════════════════════════════════════ */

  /* ── 단일 좌표 기준표 (충돌체·여신 2.35·모닥불·우물·NPC 3종·파수견 순찰길·마을 길과 겹침 0 검증) ── */
  var WAYPOINT_SPOTS = {
    village: { id: 'village', name: '작은 고향 마을', x: 9.4, z: -1.0, yaw: -1.413, arrive: { x: 7.42, z: -0.68, yaw: 1.729 } },
    watchtower: { id: 'watchtower', name: '동쪽 망루', x: 124.5, z: 9.0, yaw: -2.583, arrive: { x: 123.44, z: 7.31, yaw: 0.559 } }
  };
  var WAYPOINT_REACH = 2.6;
  var PERSONAL_SPOT = { x: -9.8, z: 0.3, yaw: 1.550, arrive: { x: -7.80, z: 0.34, yaw: -1.592 } };

  /* ── 거점 이동 포탈 상태 ── */
  var WPS = {
    mod: null, loading: false, error: null,
    discovered: { village: false, watchtower: false },
    ardenOuter: false,          /* 2026-12-28 — 성문 경비병 대화 후 아덴 외성(act2_arden.html) 거점 열림 */
    portals: { village: null, watchtower: null },
    inside: { village: false, watchtower: false },
    ui: null, uiLoading: false, uiError: null,
    open: false, current: null,
    opens: 0, awakens: 0, travels: 0, lastTravel: null, lastAwaken: null
  };
  function loadWaypointMod() {
    if (WPS.mod || WPS.loading) return;
    WPS.loading = true;
    import('./act1_waypoint_darkengine.js?v=1').then(function (M) { WPS.loading = false; WPS.mod = M; WPS.error = null; })
      .catch(function (e) { WPS.loading = false; WPS.error = String((e && e.message) || e); });
  }
  /* 이동 포탈 UI 에 넘기는 발견 상태 — 기존 {village,watchtower} 계약 유지 + 아덴 외성(2막 페이지) 거점 */
  function waypointDiscovered() {
    return { village: !!WPS.discovered.village, watchtower: !!WPS.discovered.watchtower, arden_outer: !!WPS.ardenOuter };
  }
  function ensureWaypointUI() {
    if (WPS.ui || WPS.uiLoading) return WPS.ui;
    if (typeof document === 'undefined' || !el('a1WaypointUI')) return null;
    WPS.uiLoading = true;
    import('./act1_waypoint_ui.js?v=2').then(function (M) {
      WPS.uiLoading = false; WPS.uiError = null;
      WPS.ui = M.createWaypointUI({ onTravel: waypointTravel, onClose: waypointUiClosed });
      if (WPS.open) WPS.ui.open({ current: WPS.current, discovered: waypointDiscovered() });
    }).catch(function (e) { WPS.uiLoading = false; WPS.uiError = String((e && e.message) || e); });
    return WPS.ui;
  }
  function waypointCurrentId() {
    if (A1.mode === 'outdoor') return 'village';
    if (A1.mode === 'east') return 'watchtower';
    return null;
  }
  function waypointCreatePortal(id) {
    var spot = WAYPOINT_SPOTS[id]; if (!spot) return null;
    if (WPS.portals[id]) return WPS.portals[id];
    var M = WPS.mod; if (!M || !M.createWaypointPortal) return null;
    var scene = null, gy = 0;
    if (id === 'village') {
      var town = portalTown(); if (!town || !town.getScene) return null;
      scene = town.getScene();
      gy = (WORLD.village && WORLD.village.api && WORLD.village.api.getHeight) ? WORLD.village.api.getHeight(spot.x, spot.z) : 0;
    } else if (id === 'watchtower') {
      if (!EXT.east.ctl || !EXT.east.ctl.getScene) return null;
      scene = EXT.east.ctl.getScene();
      gy = (EXT.eastMod && EXT.eastMod.getHeight) ? EXT.eastMod.getHeight(spot.x, spot.z) : 0;
    }
    if (!scene) return null;
    try {
      var p = M.createWaypointPortal({
        position: { x: spot.x, y: gy, z: spot.z }, rotationY: spot.yaw,
        awake: !!WPS.discovered[id], seed: (id === 'village' ? 0x0d17a001 : 0x0d17a002)
      });
      scene.add(p.group);
      WPS.portals[id] = p;
      if (WPS.discovered[id]) { try { p.setAwake(true, true); } catch (e) {} }
      return p;
    } catch (e) { WPS.error = String((e && e.message) || e); return null; }
  }
  function waypointAwaken(id, silent) {
    if (!WAYPOINT_SPOTS[id] || WPS.discovered[id]) return false;
    WPS.discovered[id] = true;
    WPS.awakens++; WPS.lastAwaken = { id: id, at: nowMs() };
    var p = WPS.portals[id] || waypointCreatePortal(id);
    if (p) { try { p.awaken(); } catch (e) {} }
    if (!silent) { sfx('portal'); toast(icoSvg('lantern') + ' ' + WAYPOINT_SPOTS[id].name + ' 이동 포탈이 푸른빛으로 깨어났다'); }
    autosave('waypoint');
    return true;
  }
  function openWaypointUI(id) {
    var cur = waypointCurrentId();
    var wid = id || cur;
    if (!wid || !WAYPOINT_SPOTS[wid]) return false;
    if (!WPS.discovered[wid]) waypointAwaken(wid, false);
    WPS.open = true; WPS.current = cur; WPS.opens++;
    ensureWaypointUI();
    if (WPS.ui) { try { WPS.ui.open({ current: cur, discovered: waypointDiscovered() }); } catch (e) { WPS.uiError = String((e && e.message) || e); } }
    sfx('ui');
    lastInteractKey = '@';
    try { setInteract(null); } catch (e2) {}
    return true;
  }
  function waypointRefreshInteract() {
    try {
      if (A1.mode === 'outdoor') setInteract(outdoorTarget());
      else if (isNewZoneMode(A1.mode)) setInteract(zoneTarget());
    } catch (e) {}
  }
  function closeWaypointUI() {
    if (!WPS.open) return false;
    WPS.open = false;
    if (WPS.ui) { try { WPS.ui.close(); } catch (e) {} }
    sfx('ui');
    lastInteractKey = '@';
    waypointRefreshInteract();
    return true;
  }
  function waypointUiClosed() {
    /* UI 모듈의 ✕·닫기 버튼 콜백 — 상태만 정리 */
    if (WPS.open) { WPS.open = false; lastInteractKey = '@'; waypointRefreshInteract(); }
  }
  function waypointTravel(id) {
    /* 2026-12-28 — 아덴 외성 거점(성문 경비병 대화로 열림) → 2막 act2_arden.html 로 이동 */
    if (id === 'arden_outer') {
      if (!WPS.ardenOuter) return false;
      WPS.open = false;
      if (WPS.ui) { try { WPS.ui.close(); } catch (e0) {} }
      lastInteractKey = '@';
      WPS.travels++; WPS.lastTravel = { id: id, from: waypointCurrentId(), at: nowMs() };
      return ardenGateNavigate('waypoint');
    }
    if (!WAYPOINT_SPOTS[id] || !WPS.discovered[id]) return false;
    var cur = waypointCurrentId();
    if (id === cur) return false;
    WPS.open = false;
    if (WPS.ui) { try { WPS.ui.close(); } catch (e) {} }
    lastInteractKey = '@';
    var ok = false;
    if (id === 'village') ok = zoneTravel('village', 'waypoint', { via: 'waypoint' });
    else if (id === 'watchtower') ok = zoneTravel('east_field', 'waypoint', { via: 'waypoint' });
    if (ok) { WPS.travels++; WPS.lastTravel = { id: id, from: cur, at: nowMs() }; }
    return ok;
  }
  function updateWaypointTag(id, spot, d) {
    var tag = el('a1WaypointTag'); if (!tag) return;
    if (d > 5.4) { if (tag.style.display !== 'none') tag.style.display = 'none'; return; }
    var p = WPS.portals[id];
    var topY = (p && p.group) ? p.group.position.y + 3.62 : ((WORLD.groundY ? WORLD.groundY(spot.x, spot.z) : 0) + 3.62);
    var sp = toScreen(spot.x, topY, spot.z);
    if (sp.behind) { tag.style.display = 'none'; return; }
    tag.textContent = '이동 포탈 · ' + spot.name;
    tag.style.left = sp.x.toFixed(1) + 'px'; tag.style.top = (sp.y - 4).toFixed(1) + 'px';
    tag.style.display = 'block';
  }
  /** 고정 포탈 비주얼만 갱신(지연 생성 · 셰이더 · 빛 · 티끌) — 이동 포탈 창이 열려 루프가 잠시 멈춘 동안에도
   *  밟는 순간의 「푸른빛 깨어남」 연출이 창 뒤에서 그대로 이어진다 */
  function updateWaypointVisuals(dt) {
    if (WPS.mod) {
      if (!WPS.portals.village && A1.mode === 'outdoor' && portalTown() && portalTown().getScene) waypointCreatePortal('village');
      if (!WPS.portals.watchtower && EXT.east.ctl && EXT.east.ctl.getScene) waypointCreatePortal('watchtower');
    }
    var camW = (WORLD && WORLD.cam) ? WORLD.cam : null;
    if (WPS.portals.village) { try { WPS.portals.village.update(dt, camW); } catch (e) { WPS.error = String((e && e.message) || e); } }
    if (WPS.portals.watchtower) {
      var camE = (EXT.east.ctl && EXT.east.ctl.getCamera) ? EXT.east.ctl.getCamera() : camW;
      try { WPS.portals.watchtower.update(dt, camE); } catch (e2) { WPS.error = String((e2 && e2.message) || e2); }
    }
  }
  /** 매 프레임 — 고정 포탈 비주얼 + 밟으면 깨어남 + 이동 포탈 창 + 이름표 */
  function updateWaypoints(dt) {
    var curId = waypointCurrentId();
    if (curId && !WPS.mod) loadWaypointMod();
    updateWaypointVisuals(dt);
    var tag = el('a1WaypointTag');
    if (curId === null) { if (tag && tag.style.display !== 'none') tag.style.display = 'none'; return; }
    var spot = WAYPOINT_SPOTS[curId];
    var d = dist(player.x, player.z, spot.x, spot.z);
    var R = (WPS.mod && WPS.mod.WAYPOINT_PORTAL_SPEC) ? WPS.mod.WAYPOINT_PORTAL_SPEC.triggerRadius : 1.45;
    if (d <= R) {
      if (!WPS.inside[curId]) {
        WPS.inside[curId] = true;
        if (!WPS.discovered[curId]) waypointAwaken(curId, false);
        if (!WPS.open && !EXT.travel.busy) openWaypointUI(curId);
      }
    } else if (d > R + 0.85) {
      WPS.inside[curId] = false;
    }
    updateWaypointTag(curId, spot, d);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 개인 귀환 포탈 (portal_diablo_darkengine.js — 보랏빛 차원 균열 · 고정 포탈과 별도 색·모양)
   *  · 탐험 슬롯 4번(푸른 오브) 또는 P 키 → 마을 광장 **서쪽 빈자리**(-9.8, 0.3)에 임시 생성
   *  · 사냥터에서 열면: 방금 자리를 기억 → 광장 빈자리로 귀환 → 다시 밟으면 방금 자리 복귀 + 자동 소멸
   *  · 마을에서 열면: 광장 빈자리에 열림 → 밟으면 방금 자리로 복귀 + 자동 소멸 (재방문 가능)
   *  · r169 다크엔진 마을 씬(town.getScene())에 추가하고 매 프레임 update(dt, cam)
   * ══════════════════════════════════════════════════════════════════════════ */
  var PORTAL = {
    mod: null, loading: false, error: null,
    obj: null, mode: null,          // 'return' = 안으로 들어가면 방금 자리로 복귀
    at: null,                       // {x, z} 현재 포탈 자리(항상 PERSONAL_SPOT)
    anchor: null,                   // 방금 자리 {zone:'village'|'east_field', x, z, yaw}
    casts: 0, enters: 0, trips: 0, lastTrip: null, graceT: 0, pendingReturn: null, disposes: 0
  };
  function portalTown() { return (WORLD.village && WORLD.village.town) || null; }
  function loadPortalMod(cb) {
    if (PORTAL.mod) { cb(PORTAL.mod); return; }
    if (PORTAL.loading) { setTimeout(function () { loadPortalMod(cb); }, 80); return; }
    PORTAL.loading = true;
    import('./portal_diablo_darkengine.js').then(function (M) { PORTAL.loading = false; PORTAL.mod = M; PORTAL.error = null; cb(M); })
      .catch(function (e) { PORTAL.loading = false; PORTAL.error = String((e && e.message) || e); cb(null); });
  }
  function disposePortal() {
    if (PORTAL.obj) { try { PORTAL.obj.dispose(); } catch (e) {} PORTAL.obj = null; PORTAL.disposes++; }
    PORTAL.mode = null; PORTAL.at = null; PORTAL.graceT = 0;
    var t = el('a1PortalTag'); if (t) { t.style.display = 'none'; t.classList.remove('is-personal'); }
  }
  function setPortalTag(text, personal) {
    var t = el('a1PortalTag'); if (!t) return;
    t.textContent = text || ''; t.style.display = text ? 'block' : 'none';
    t.classList.toggle('is-personal', !!personal);
  }
  function portalSummon() {
    if (S.dead) return false;
    if (A1.mode !== 'outdoor' && A1.mode !== 'east') { toast(icoSvg('lantern') + ' 개인 귀환 포탈은 마을과 사냥터에서만 열린다'); return false; }
    if (EXT.travel.busy) return false;
    if (PORTAL.obj && PORTAL.mode) {
      if (A1.mode === 'outdoor') { toast(icoSvg('lantern') + ' 개인 귀환 포탈이 이미 광장 빈자리에 열려 있다 — 들어가면 방금 자리로 돌아간다'); return false; }
      return false;
    }
    var town0 = portalTown();
    if (!town0 || !town0.getScene) { toast(icoSvg('lantern') + ' 마을이 아직 깨어나지 않았다 — 잠시 후 다시'); return false; }
    loadPortalMod(function (M) {
      if (!M || !M.createDiabloPortal) { toast('포탈을 열지 못했다 — 잠시 후 다시'); return; }
      var town2 = portalTown(); if (!town2 || !town2.getScene) return;
      if (PORTAL.obj) disposePortal();
      var gy = (WORLD.village && WORLD.village.api && WORLD.village.api.getHeight) ? WORLD.village.api.getHeight(PERSONAL_SPOT.x, PERSONAL_SPOT.z) : 0.03;
      var obj;
      try {
        obj = M.createDiabloPortal({
          position: { x: PERSONAL_SPOT.x, y: gy, z: PERSONAL_SPOT.z }, rotationY: PERSONAL_SPOT.yaw, label: '개인 귀환 포탈',
          autoLoop: false, audio: true, labelDom: true, intensity: 1.0, seed: (0x0d1ab10 + PORTAL.casts) >>> 0,
          tint: [0.98, 0.60, 1.36], lightColor: 0x9a6bff
        });
        town2.getScene().add(obj.group);
      } catch (e) { PORTAL.error = String((e && e.message) || e); toast('포탈을 열지 못했다'); return; }
      PORTAL.obj = obj; PORTAL.mode = 'return'; PORTAL.at = { x: PERSONAL_SPOT.x, z: PERSONAL_SPOT.z };
      PORTAL.graceT = 1.2;
      obj.open();
      setPortalTag('개인 귀환 포탈', true);
      PORTAL.casts++;
      sfx('portal');
      if (WORLD.village) WORLD.village.forceRender = true;
      if (A1.mode === 'east') {
        PORTAL.anchor = { zone: 'east_field', x: player.x, z: player.z, yaw: player.yaw };
        toast(icoSvg('lantern') + ' 개인 귀환 포탈이 광장 빈자리에 열렸다 — 다시 들어가면 방금 자리로 돌아간다');
        zoneTravel('village', 'personal_portal', { via: 'personal_portal' });
      } else {
        PORTAL.anchor = { zone: 'village', x: player.x, z: player.z, yaw: player.yaw };
        toast(icoSvg('lantern') + ' 개인 귀환 포탈이 광장 빈자리에 열렸다 — 들어가면 방금 자리로 돌아간다');
      }
      A1.updateHud();
    });
    return true;
  }
  function enterPortal() {
    if (!PORTAL.obj || !PORTAL.mode) return false;
    if (PORTAL.graceT > 0) return false;
    var anchor = PORTAL.anchor;
    if (!anchor) { toast(icoSvg('lantern') + ' 아직 돌아갈 자리가 없다'); return false; }
    try { PORTAL.obj.playEnterSound(); } catch (e) {}
    sfx('portal');
    PORTAL.enters++; PORTAL.trips++;
    PORTAL.lastTrip = { from: waypointCurrentId() || 'village', to: anchor.zone, at: nowMs() };
    /* 자동 소멸 — 들어가면 포탈은 닫히며 사라진다(재방문은 슬롯을 다시 누르면 새로 열림) */
    var obj = PORTAL.obj;
    try { obj.close(); } catch (e2) {}
    PORTAL.obj = null; PORTAL.mode = null; PORTAL.at = null; PORTAL.anchor = null; PORTAL.graceT = 0;
    setPortalTag('', false);
    setTimeout(function () { try { obj.dispose(); } catch (e3) {} PORTAL.disposes++; }, 520);
    if (anchor.zone === 'east_field' && A1.mode !== 'east') {
      /* 마을에서 다시 들어감 → 방금 전 사냥터 자리로 복귀 */
      PORTAL.pendingReturn = { zone: 'east_field', x: anchor.x, z: anchor.z, yaw: anchor.yaw };
      var ok = zoneTravel('east_field', 'fromVillage', { via: 'personal_portal_return' });
      if (!ok) PORTAL.pendingReturn = null;
      return ok;
    }
    /* 같은 월드(마을) 안 — 방금 자리로 직접 복귀 */
    var fade = el('a1PortalFade'); if (fade) fade.classList.add('is-on');
    player.x = anchor.x; player.z = anchor.z; if (anchor.yaw != null) player.yaw = anchor.yaw;
    player.group.position.set(player.x, WORLD.groundY(player.x, player.z), player.z);
    player.group.rotation.y = player.yaw;
    if (WORLD.village) WORLD.village.forceRender = true;
    toast(icoSvg('lantern') + ' 방금 있던 자리로 돌아왔다');
    A1.updateHud();
    setTimeout(function () { var f = el('a1PortalFade'); if (f) f.classList.remove('is-on'); }, 260);
    return true;
  }
  function updatePortal(dt) {
    if (!PORTAL.obj) {
      var tag0 = el('a1PortalTag'); if (tag0 && tag0.style.display !== 'none') tag0.style.display = 'none';
      return;
    }
    if (PORTAL.graceT > 0) PORTAL.graceT = Math.max(0, PORTAL.graceT - dt);
    var town = portalTown();
    if (!town || !town.getCamera) return;
    /* 사냥터(다른 존)에서는 포탈이 마을 씬에만 있으므로 카메라를 넘기지 않는다(라벨 자동 숨김) */
    var camFor = (A1.mode === 'outdoor') ? town.getCamera() : null;
    try { PORTAL.obj.update(dt, camFor); } catch (e) { PORTAL.error = String((e && e.message) || e); }
    /* 한글 명패를 포탈 머리 위(2.75m)에 투영 — act1 탑다운 카메라에서도 이름이 또렷하게 */
    var tag = el('a1PortalTag');
    if (tag && PORTAL.at) {
      if (A1.mode === 'outdoor' && PORTAL.obj.openness > 0.3) {
        var sp = toScreen(PORTAL.at.x, PORTAL.obj.group.position.y + 2.75, PORTAL.at.z);
        if (!sp.behind) { tag.style.left = sp.x.toFixed(1) + 'px'; tag.style.top = (sp.y - 6).toFixed(1) + 'px'; tag.style.display = 'block'; }
        else tag.style.display = 'none';
      } else tag.style.display = 'none';
    }
    if (A1.mode !== 'outdoor') return;
    if (PORTAL.graceT <= 0 && PORTAL.obj.openness >= 0.6 && PORTAL.obj.isPlayerInside({ x: player.x, z: player.z })) enterPortal();
  }
  A1.portalSummon = portalSummon;
  A1.portalEnter = enterPortal;


  /* ══════════════════════════════════════════════════════════════════════════
   * PR #843-3 군마(탈것) 실연결 — mount_system.js (호루라기·탑승 175%·하차·질주 210%·마상 베기·안장 가방 +12칸)
   *  · H 키 / 하단 탐험 슬롯 5번 호루라기 → 소환 → 도착하면 탑승(175%) ↔ 하차
   *  · 탑승 중 회피(Shift) → 질주 돌진(210% · 넉백 4m · 기절 0.7s) · 기본 공격 → 마상 베기(부채꼴 120°)
   *  · 군마가 곁에 있으면(소환 완료·탑승) 안장 가방 +12칸(24 → 36칸)
   * ══════════════════════════════════════════════════════════════════════════ */
  function mountIsOutdoorNow() { return A1.mode === 'outdoor' || A1.mode === 'east' || A1.mode === 'road'; }
  function bagCapacityNow() {
    var W = wired();
    if (W && W.mount && typeof W.mount.getSaddleBagBonus === 'function') { try { return GRID_CELLS + (W.mount.getSaddleBagBonus() || 0); } catch (e) {} }
    return GRID_CELLS;
  }
  function mountEnsureHorse() {
    if (MOUNT_UI.group) return MOUNT_UI.group;
    var g = new T.Group(); g.name = 'A1MountHorse'; g.visible = false;
    var coat = new T.MeshLambertMaterial({ color: '#5a3a22' }), dark = new T.MeshLambertMaterial({ color: '#3a2414' });
    var body = new T.Mesh(new T.BoxGeometry(0.62, 0.62, 1.5), coat); body.position.y = 1.02; g.add(body);
    var neck = new T.Mesh(new T.BoxGeometry(0.3, 0.62, 0.32), dark); neck.position.set(0, 1.46, 0.74); neck.rotation.x = -0.5; g.add(neck);
    var head = new T.Mesh(new T.BoxGeometry(0.26, 0.26, 0.5), dark); head.position.set(0, 1.72, 0.98); g.add(head);
    for (var i = 0; i < 4; i++) {
      var leg = new T.Mesh(new T.CylinderGeometry(0.07, 0.055, 0.78, 6), dark);
      leg.position.set(i % 2 ? 0.2 : -0.2, 0.39, i < 2 ? 0.52 : -0.52); g.add(leg);
    }
    var tail = new T.Mesh(new T.CylinderGeometry(0.045, 0.02, 0.5, 5), dark); tail.position.set(0, 1.05, -0.86); tail.rotation.x = 0.7; g.add(tail);
    MOUNT_UI.group = g; MOUNT_UI.glb = null; MOUNT_UI.proc = true;
    WORLD.scene.add(g);
    return g;
  }
  function mountLoadGlb() {
    if (MOUNT_UI.loading || MOUNT_UI.loaded) return;
    if (!T.GLTFLoader) return;
    MOUNT_UI.loading = true;
    try {
      var loader = new T.GLTFLoader();
      loader.load('./assets/glb/mount-old-warhorse.glb', function (gltf) {
        try {
          var src = gltf.scene || (gltf.scenes && gltf.scenes[0]); if (!src) { MOUNT_UI.loading = false; return; }
          src.updateMatrixWorld(true);
          var bb = new T.Box3().setFromObject(src), size = new T.Vector3(); bb.getSize(size);
          var s = size.y > 1e-6 ? 2.2 / size.y : 1; src.scale.multiplyScalar(s); src.updateMatrixWorld(true);
          bb.setFromObject(src); var c = new T.Vector3(); bb.getCenter(c);
          src.position.x -= c.x; src.position.z -= c.z; src.position.y -= bb.min.y;
          src.traverse(function (n) { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; } });
          src.name = 'A1MountHorseGLB';
          var g = mountEnsureHorse();
          while (g.children.length) g.remove(g.children[0]);
          g.add(src); MOUNT_UI.glb = src; MOUNT_UI.loaded = true; MOUNT_UI.loading = false;
        } catch (e) { MOUNT_UI.error = String(e && e.message || e); MOUNT_UI.loading = false; }
      }, undefined, function (e) { MOUNT_UI.error = String(e && e.message || e); MOUNT_UI.loading = false; });
    } catch (err) { MOUNT_UI.error = String(err && err.message || err); MOUNT_UI.loading = false; }
  }
  function mountToggle() {
    var W = wired();
    if (!W || !W.mount) { toast(icoSvg('lantern') + ' 군마가 아직 준비되지 않았다'); return { ok: false, reason: 'no_mount_module' }; }
    if (!mountIsOutdoorNow()) { toast(icoSvg('lantern') + ' 군마는 야외에서만 부릴 수 있다'); return { ok: false, reason: 'indoor' }; }
    var st = W.mount.getState(), res;
    if (st.state === 'stabled') {
      res = W.mount.whistle();
      if (res.ok) { mountLoadGlb(); sfx('portal'); toast(icoSvg('lantern') + ' 호루라기 — 낡은 군마가 달려온다'); }
      else toast(icoSvg('lantern') + ' 호루라기를 부는 데 잠시 시간이 걸린다');
      return res;
    }
    if (st.state === 'summoning') { toast(icoSvg('lantern') + ' 군마가 아직 오는 중이다'); return { ok: false, reason: 'summoning' }; }
    if (st.state === 'summoned') {
      var hx = MOUNT_UI.x != null ? MOUNT_UI.x : player.x, hz = MOUNT_UI.z != null ? MOUNT_UI.z : player.z;
      res = W.mount.mount(dist(player.x, player.z, hx, hz));
      if (res.ok) { player.mounted = true; toast(icoSvg('lantern') + ' 군마 탑승 — 이동 속도 175%'); }
      else toast(icoSvg('lantern') + ' 군마 곁으로 가까이 가면 탈 수 있다');
      return res;
    }
    if (st.state === 'mounted') {
      res = W.mount.dismount();
      if (res.ok) { player.mounted = false; toast(icoSvg('lantern') + ' 군마에서 내렸다'); }
      return res;
    }
    return { ok: false, reason: 'unknown_state' };
  }
  function mountCharge() {
    var W = wired();
    if (!W || !W.mount || !W.mount.isMounted || !W.mount.isMounted()) return false;
    var dx = Math.sin(player.yaw), dz = Math.cos(player.yaw);
    var inp = readMoveInput();
    if (inp.len > 0.1) {
      var mx = inp.x * Math.cos(camYaw) + inp.y * Math.sin(camYaw), mz = -inp.x * Math.sin(camYaw) + inp.y * Math.cos(camYaw);
      var l = Math.sqrt(mx * mx + mz * mz) || 1; dx = mx / l; dz = mz / l;
    }
    var res = W.mount.charge(1);
    if (!res || !res.ok) return res;
    MOUNT_UI.chargeT = (W.mount.cfg.chargeDurationMs || 450) / 1000;
    MOUNT_UI.chargeDx = dx; MOUNT_UI.chargeDz = dz;
    sfx('heavy'); layeredSfx('heavy_hit');
    toast(icoSvg('lantern') + ' 질주 돌진 — 210%');
    return res;
  }
  function updateMountFrame(dt) {
    var W = wired(); if (!W || !W.mount) return;
    var want = mountIsOutdoorNow() ? 'outdoor' : 'indoor';
    if (MOUNT_UI.loc !== want) { MOUNT_UI.loc = want; try { W.mount.setLocationType(want); } catch (e) {} if (want === 'indoor') player.mounted = false; }
    try { W.mount.update(dt * 1000); } catch (e) {}
    var st = W.mount.getState();
    if (st.state !== MOUNT_UI.lastState) {
      var prev = MOUNT_UI.lastState; MOUNT_UI.lastState = st.state;
      if (st.state === 'summoning') mountLoadGlb();
      if (st.state === 'summoned') {
        MOUNT_UI.x = clamp(player.x + Math.sin(player.yaw) * 2.2, W.bounds ? W.bounds.minX : -999, W.bounds ? W.bounds.maxX : 999);
        MOUNT_UI.z = clamp(player.z + Math.cos(player.yaw) * 2.2, W.bounds ? W.bounds.minZ : -999, W.bounds ? W.bounds.maxZ : 999);
        var g0 = mountEnsureHorse(); g0.visible = true;
        toast(icoSvg('lantern') + ' 군마가 곁에 도착했다 — H · 호루라기로 탑승');
      }
      if (st.state === 'mounted') player.mounted = true;
      if (st.state === 'stabled') { player.mounted = false; if (MOUNT_UI.group) MOUNT_UI.group.visible = false; }
      if (prev === 'mounted' && st.state === 'summoned') player.mounted = false;
      if (A1.bagOpen) renderBagHeader();
      A1.updateHud();
    }
    if (st.state !== 'mounted' && st.state !== 'summoned' && player.mounted) player.mounted = false;
    var g = MOUNT_UI.group;
    if (g && g.visible) {
      var gy0 = mountIsOutdoorNow() ? WORLD.groundY(g.position.x, g.position.z) : 0;
      if (st.state === 'mounted') {
        MOUNT_UI.x = player.x; MOUNT_UI.z = player.z;
        g.position.set(player.x, mountIsOutdoorNow() ? WORLD.groundY(player.x, player.z) : 0, player.z);
      } else {
        g.position.set(MOUNT_UI.x != null ? MOUNT_UI.x : player.x, mountIsOutdoorNow() ? WORLD.groundY(MOUNT_UI.x != null ? MOUNT_UI.x : player.x, MOUNT_UI.z != null ? MOUNT_UI.z : player.z) : 0, MOUNT_UI.z != null ? MOUNT_UI.z : player.z);
      }
      g.rotation.y = player.yaw;
    }
    /* 이동 속도 — mount_system getMoveSpeed() 단일 공식(실내 0.60×·도보·탑승 175%·질주 210%) */
    try {
      var ms = W.mount.getMoveSpeed();
      S.speed = ms.speed;
      S.moveSpeed = { speed: ms.speed, percent: ms.percent, multiplier: ms.multiplier, mounted: !!ms.mounted, charging: !!ms.charging, indoor: !!ms.indoor };
    } catch (e2) {}
  }

  A1.onSlot = function (si) {
    var dkSlot = dogKit();
    if (dkSlot && (si === 0 || si === 1) && dkSlot.onCookSlot) return dkSlot.onCookSlot(si);   /* #60 요리 슬롯 — 먹기 / 빈 칸이면 요리 패널 */
    if (si === 4) return portalSummon(); if (si === 5) return mountToggle(); return false;
  };
  A1.mountToggle = mountToggle;
  A1.mountCharge = mountCharge;
  A1.mountState = function () {
    var W = wired(); if (!W || !W.mount) return null;
    try { return Object.assign({}, W.mount.getState(), { ui: { x: MOUNT_UI.x, z: MOUNT_UI.z, glb: !!MOUNT_UI.loaded, error: MOUNT_UI.error, visible: !!(MOUNT_UI.group && MOUNT_UI.group.visible) } }); } catch (e) { return null; }
  };
  A1.portalState = function () {
    var o = PORTAL.obj;
    var info = null;
    try { info = o && o.getInfo ? o.getInfo() : null; } catch (e) {}
    return {
      loaded: !!PORTAL.mod, loading: !!PORTAL.loading, error: PORTAL.error,
      open: !!(o && o.state === 'open'), phase: o ? o.state : 'closed', openness: o ? Math.round(o.openness * 1000) / 1000 : 0,
      mode: PORTAL.mode, at: PORTAL.at, anchor: PORTAL.anchor, label: o && o.getLabel ? o.getLabel() : null,
      spot: { x: PERSONAL_SPOT.x, z: PERSONAL_SPOT.z, yaw: PERSONAL_SPOT.yaw, arrive: PERSONAL_SPOT.arrive },
      inside: !!(o && PORTAL.at && o.isPlayerInside && o.isPlayerInside({ x: player.x, z: player.z })),
      graceT: Math.round(PORTAL.graceT * 100) / 100,
      casts: PORTAL.casts, enters: PORTAL.enters, trips: PORTAL.trips, lastTrip: PORTAL.lastTrip,
      pendingReturn: PORTAL.pendingReturn ? { zone: PORTAL.pendingReturn.zone, x: PORTAL.pendingReturn.x, z: PORTAL.pendingReturn.z } : null,
      info: info ? { phase: info.phase, openness: info.openness, sparks: info.sparks, triangles: info.triangles, lightIntensity: info.lightIntensity, position: info.position } : null,
      scene: !!(o && o.group && o.group.parent)
    };
  };
  A1.waypointState = function () {
    var defs = (WPS.ui && WPS.ui.defs) ? WPS.ui.defs : [
      { id: 'village', name: '작은 고향 마을' }, { id: 'watchtower', name: '동쪽 망루' },
      { id: 'arden_outer', name: '아덴 외성 대도시' }, { id: 'arden_inner', name: '아덴 내성 (성채)' }
    ];
    var cur = waypointCurrentId();
    var list = [];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      list.push({ id: d.id, name: d.name, discovered: d.id === 'arden_outer' ? !!WPS.ardenOuter : !!WPS.discovered[d.id], state: d.id === cur ? 'current' : ((d.id === 'arden_outer' ? !!WPS.ardenOuter : !!WPS.discovered[d.id]) ? 'go' : 'locked') });
    }
    var pv = WPS.portals.village, pt = WPS.portals.watchtower;
    return {
      loaded: !!WPS.mod, loading: !!WPS.loading, error: WPS.error, uiReady: !!WPS.ui, uiError: WPS.uiError,
      open: WPS.open, current: cur, opens: WPS.opens, awakens: WPS.awakens, travels: WPS.travels, lastTravel: WPS.lastTravel, lastAwaken: WPS.lastAwaken,
      discovered: { village: !!WPS.discovered.village, watchtower: !!WPS.discovered.watchtower },
      ardenOuter: !!WPS.ardenOuter,
      spots: WAYPOINT_SPOTS, inside: { village: !!WPS.inside.village, watchtower: !!WPS.inside.watchtower },
      portals: {
        village: pv ? Object.assign({ inScene: !!(pv.group && pv.group.parent) }, pv.getState()) : null,
        watchtower: pt ? Object.assign({ inScene: !!(pt.group && pt.group.parent) }, pt.getState()) : null
      },
      list: list, ui: WPS.ui ? WPS.ui.state() : null
    };
  };
  A1.waypointOpen = function (id) { return openWaypointUI(id || waypointCurrentId() || 'village'); };
  A1.waypointClose = closeWaypointUI;
  A1.waypointTravel = waypointTravel;
  A1.waypointAwaken = function (id, silent) { return waypointAwaken(id, !!silent); };
  A1.waypointDebugReset = function () {
    WPS.discovered.village = false; WPS.discovered.watchtower = false; WPS.ardenOuter = false;
    for (var k in WPS.portals) if (WPS.portals[k]) { try { WPS.portals[k].setAwake(false, true); } catch (e) {} }
    WPS.inside.village = false; WPS.inside.watchtower = false;
    return true;
  };

  /* ══════════════════════════════════════════════════════════════════════════
   * 1→2막 연결 — ② 성문 언덕길 아덴 외성 성문 경비병 대화 → [아덴 외성 구경하기 →] → act2_arden.html
   *   · 단일 기준표: act1_arden_road_darkengine.ARDEN_GATE_LINK (좌표 · 대사 · 버튼 이름 · 페이지 URL)
   *   · PR #901 잠금 대사 유지: 정찰대장 토벌 전에는 「경비병이 통행을 통제한다 · 2막 개방 예정」 + [아덴 외성 구경하기 →],
   *     정찰대장 토벌(quest[8].done) 후에는 성문 개방 대사 + [아덴 외성으로 들어가기 →] — 둘 다 같은 2막 페이지로 간다.
   *   · 대화를 마치면 아덴 외성 이동 포탈 거점이 열려(waypointDiscovered) 마을·망루 「이동 포탈」 창에서도 [이동] 가능.
   * ══════════════════════════════════════════════════════════════════════════ */
  var ARDEN_GATE = { open: false, mod: null, loading: false, error: null, navigations: 0, lastNav: null, opens: 0, closes: 0 };
  function ardenGateSpec() { return (EXT.roadMod && EXT.roadMod.ARDEN_GATE_LINK) || null; }
  function ardenGateQuestOpen() { return !!(S.quest && S.quest[8] && S.quest[8].done); }
  function ardenGateUrl() { var sp = ardenGateSpec(); return (sp && sp.url) || './act2_arden.html'; }
  function ardenGateNavigate(via) {
    ARDEN_GATE.navigations++; ARDEN_GATE.lastNav = { via: via || 'gate', url: ardenGateUrl(), at: nowMs() };
    WPS.ardenOuter = true;                 /* 아덴 외성 거점 열림 → 이동 포탈 창 [이동] */
    try { if (A1.saveNow) A1.saveNow(); } catch (e) {}
    try { setTravelFade(true, 240); } catch (e2) {}
    setTimeout(function () { try { location.href = ardenGateUrl(); } catch (e3) {} }, 260);
    return true;
  }
  function ardenGateClosedByUi() {
    if (!ARDEN_GATE.open) return;
    ARDEN_GATE.open = false; A1.ardenGateOpen = false; ARDEN_GATE.closes++; lastInteractKey = '@';
  }
  function ardenGateClose() {
    if (ARDEN_GATE.mod && ARDEN_GATE.mod.close) { try { ARDEN_GATE.mod.close(); } catch (e) {} }
    ardenGateClosedByUi();
  }
  function openArdenGateDialog() {
    if (ARDEN_GATE.open) return true;
    if (S.dead || FLASH.active || A1.bagOpen || NPC_TALK.open || WPS.open || CHIEF_MEET.active) return false;
    var ready = function (mod) {
      ARDEN_GATE.mod = mod;
      ARDEN_GATE.open = true; A1.ardenGateOpen = true; ARDEN_GATE.opens++;
      /* 대화 중에는 하단 프롬프트·tAct 문구를 가린다 (NPC 대화창과 동일) */
      try { setInteract(null); } catch (e0) {}
      var pr0 = el('a1Prompt'); if (pr0) pr0.classList.add('a1-hidden');
      var hg = hudApi(); if (hg) hg.setInteract(false, '');
      mod.open({ open: ardenGateQuestOpen() });
      try { sfx('ui'); } catch (e) {}
      lastInteractKey = '';
    };
    if (ARDEN_GATE.mod) { ready(ARDEN_GATE.mod); return true; }
    if (ARDEN_GATE.loading) return true;
    ARDEN_GATE.loading = true;
    import('./act1_arden_gate.js?v=1').then(function (M) {
      ARDEN_GATE.loading = false; ARDEN_GATE.error = null;
      if (!ARDEN_GATE.mod) ARDEN_GATE.mod = M.createArdenGate({ getSpec: ardenGateSpec, onGo: function (isOpen) { ardenGateNavigate(isOpen ? 'gate_open' : 'gate_visit'); }, onClose: ardenGateClosedByUi });
      ready(ARDEN_GATE.mod);
    }).catch(function (e) { ARDEN_GATE.loading = false; ARDEN_GATE.error = String(e && e.message || e); });
    return true;
  }
  A1.ardenGateState = function () {
    var sp = ardenGateSpec();
    return {
      open: !!ARDEN_GATE.open, opens: ARDEN_GATE.opens, closes: ARDEN_GATE.closes,
      navigations: ARDEN_GATE.navigations, lastNav: ARDEN_GATE.lastNav, error: ARDEN_GATE.error,
      questOpen: ardenGateQuestOpen(), waypointUnlocked: !!WPS.ardenOuter, url: ardenGateUrl(),
      guard: sp && sp.guard ? { x: sp.guard.x, z: sp.guard.z, radius: sp.guard.radius, name: sp.guard.name } : null,
      ui: ARDEN_GATE.mod && ARDEN_GATE.mod.state ? ARDEN_GATE.mod.state() : null
    };
  };
  A1.ardenGateOpenDialog = function () { return openArdenGateDialog(); };
  A1.ardenGateClose = function () { return ardenGateClose(); };
  A1.ardenGateGo = function () { return ardenGateNavigate('qa'); };

  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-26 1막 본편 완전 개통 — 촌장님.glb + 우물/여관 지하 비밀 수로 + 사냥터·던전 직통 연결
   *  ① 촌장님 GLB(npc-village-chief.glb) 마을 실배치 — 숨쉬기·말풍선·rotation.y=π·발바닥 접지 (PR #801 NPC 3종 규격)
   *  ② 우물 지하 비밀 수로(act1_well_secret_darkengine.js) — 우물 사다리 · 여관 지하창고 비밀 계단 ·
   *     낡은 보물상자 1 · 낡은 쪽지 · 깊숙한 철문(→ 잊혀진 지하 묘지 직통)
   *  ③ act1_world_router.js 실연결 — 마을 동쪽 문 ↔ 동쪽 사냥터 · 사냥터 ↔ 던전 3종 · 여관 문 ↔ 여관 실내 ·
   *     우물/여관 비밀 계단 ↔ 우물 지하 비밀 수로 · 철문 ↔ 지하 묘지
   *     · router.transitionTo → ①페이드 아웃 → ②BGM 자동 → ③직립/평화 → ④안전지대 → ⑤스폰 → ⑥페이드 인
   *     · 씬 로드 실패 시 router 로 마을 광장 안전 복귀(safe_return)
   *  · 수정 최소 — 이 블록 + 기존 모드 분기 few line. act1_world.js · 다크엔진 모듈은 무수정.
   * ══════════════════════════════════════════════════════════════════════════ */
  var EXT = {
    router: null, routerLoading: false, routerError: null,
    THREE: null,
    zoneId: null,              // 현재 라우터 존 id (null = 마을/오두막/촌장집 등 기존 모드)
    travel: { busy: false, seq: 0, last: null, lastError: null, history: [], settled: null, settledCount: 0, failures: 0, snapCam: false },
    east: { ctl: null, loading: false, ready: false, error: null, readyError: null, preset: null, subZone: null, mobsSpawned: false, readyInfo: null, quality: null, renderScale: null,
      bossIntroActive: false, bossIntroStarted: 0, bossIntroDone: false, bossSpawned: false, bossMobId: null, bossDefeated: false, bossRewardAt: 0 },
    eastMod: null, dgMod: null, innMod: null, wellMod: null,
    /* 2026-12-28 — 1→2막 연결 가도 2필드(노을 가도 · 성문 언덕길) 단일 씬 컨트롤러 */
    road: { ctl: null, loading: false, ready: false, error: null, readyError: null, field: null, mobsSpawned: {}, gateNoticeAt: 0, readyInfo: null, quality: null, renderScale: null },
    roadMod: null,
    interior: { renderer: null, scene: null, camera: null, container: null, NS: null },
    interiorKind: null, interiorZone: null, forceRender: false,
    inn: { inst: null, loading: false, error: null, hatch: null, hatchLight: null, hatchGlow: null },
    dungeons: {},
    well: { inst: null, loading: false, error: null, chestOpened: false, noteTaken: false },
    chief: { status: 'pending', error: null, pivot: null, body: null, obj: null, label: null, light: null, scale: null, footOffset: null, groundY: null },
    frames: 0, stance: null, safe: null, wellFog: null, zoneFrames: 0
  };
  window.__A1EXT = EXT;   /* QA 프로브 */

  var CHIEF_NPC = {
    id: 'chief', name: '촌장님', role: '마을 촌장', x: -0.6, z: -8.8, yaw: Math.PI, height: 1.78, phase: 0.6, labelLift: 0.34,
    glb: './assets/glb/npc-village-chief.glb', line: '촌장님 — 마을을 이끄는 촌장. 아버지의 편지를 맡겨 두었다'
  };
  var NPC_LABEL_RADIUS_C = 4.8, NPC_LABEL_FADE_C = 1.4;
  /* 여관 문 앞 닻 — 여관 충돌체(r4.9) 밖 광장 쪽 0.75m · 보행 가능 · 안전지대 안 */
  var INN_DOOR = { x: -4.985, z: -5.121, r: 1.45 };
  /* 여관 실내 1층 지하창고 해치 문 · 출입구 — act1_inn_interior_darkengine COLLISION·DOOR_EXIT 기준 */
  var INN_HATCH = { x: 2.55, z: 3.28, r: 1.35 };
  var INN_EXIT = { x: 1.40, z: 3.62, r: 1.05 };
  var EAST_CAVES = [
    { zone: 'dungeon_wolf', x: 62, z: -22, name: '버려진 늑대 굴' },
    { zone: 'dungeon_ore', x: 98, z: -20, name: '숨겨진 광맥 굴' },
    { zone: 'dungeon_crypt', x: 128, z: -18, name: '잊혀진 지하 묘지' }
  ];
  var DUNGEON_IDS_BY_ZONE = { dungeon_wolf: 'wolf_den', dungeon_ore: 'ore_vein', dungeon_crypt: 'forgotten_crypt' };
  var DUNGEON_CAVE_KEY = { dungeon_wolf: 'fromDungeon_wolf', dungeon_ore: 'fromDungeon_ore', dungeon_crypt: 'fromDungeon_crypt' };
  var EAST_MOB_MAP = { field_mouse: 'dog', ash_slime: 'slime', young_wolf: 'dog', goblin: 'bandit' };
  /* 라우터 스폰 bounds 1:1 폴백(모듈 로드 전) — act1_world_router.ACT1_ZONES.bounds 와 같다 */
  var ZONE_BOUNDS = {
    inn: { minX: -5.05, maxX: 5.05, minZ: -4.05, maxZ: 4.05 },
    east: { minX: 2.6, maxX: 133, minZ: -30, maxZ: 28 },
    dungeon_wolf: { minX: -25.6, maxX: 9.2, minZ: -33.8, maxZ: 14.6 },
    dungeon_ore: { minX: -12, maxX: 22.4, minZ: -34.2, maxZ: 14.2 },
    dungeon_crypt: { minX: -17.2, maxX: 9.8, minZ: -43.6, maxZ: 13.2 },
    well_secret: { minX: -8.35, maxX: 8.35, minZ: -5.85, maxZ: 5.85 },
    sunset_road: { minX: 2.6, maxX: 173, minZ: -30, maxZ: 30 },
    gate_hill_road: { minX: 2.6, maxX: 163.6, minZ: -30, maxZ: 26 }
  };
  var ZONE_CAMS = {
    east: { yaw: 0.62, dist: 11.5, height: 8.6 },
    inn: { yaw: 0.72, dist: 9.2, height: 5.6 },
    well: { yaw: 0.72, dist: 9.2, height: 5.4 },
    dungeon: { yaw: 0.62, dist: 11.5, height: 9.6 },
    road: { yaw: -1.18, dist: 11.8, height: 8.4 }
  };
  var NOTE_POP = { open: false, closed: 0 };
  var NOTE_TEXT = {
    title: '우물 아래의 쪽지', tier: '잉크가 번진 — 오래된 필적',
    desc: '“이 물길은 마을이 생기기 전부터 있었다.\n우물 사다리로 내려오고, 여관 지하창고의 비밀 계단으로도 닿는다.\n동쪽 벽 끝의 깊숙한 철문 너머에는 잊혀진 지하 묘지가 잠들어 있다 —\n등불이 꺼진 자, 그 문을 열지 말 것. 묘지의 수호기사는 아직 깨어 있다.”'
  };
  var EAST_GATE = { x: 19.2301686298415, z: 2.5669594240622247, dirX: 0.9875195605548709, dirZ: 0.1574964047891717, halfW: 2.15, depth: 2.6 };

  function isNewZoneMode(m) { return m === 'inn' || m === 'east' || m === 'road' || m === 'dungeon' || m === 'well'; }
  function isOutdoorLike(m) { return m === 'outdoor' || isNewZoneMode(m); }
  function canFightNow() { return A1.mode === 'outdoor' || A1.mode === 'east' || A1.mode === 'road' || A1.mode === 'dungeon'; }
  function isRoadZone(z) { return z === 'sunset_road' || z === 'gate_hill_road'; }
  function mobZoneOf(m) { return (m && m.zone) || 'village'; }
  /* 2026-12-26 — 마을 안전지대에서는 필드 몹을 표시하지 않는다(지붕 위·하늘 회색 임시 몹 0).
   * 전투 몹은 동쪽 사냥터 존(east)에서만 활성 — 마을 outdoor 는 null(마을 존 몹 숨김) */
  /* 2026-12-27 — 전투 몹 활성 존: 동쪽 사냥터(east) + 던전(zoneId). 마을 outdoor 는 null(마을 존 몹 숨김) */
  function activeMobZone() {
    if (A1.mode === 'east') return 'east';
    if (A1.mode === 'road') return EXT.zoneId || null;   /* sunset_road · gate_hill_road 각자의 몹 존 */
    if (A1.mode === 'dungeon' && EXT.zoneId) return EXT.zoneId;
    return null;
  }
  function mobInActiveZone(m) { return mobZoneOf(m) === activeMobZone(); }
  function sstep01(v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }
  function sleepMs(ms) { return new Promise(function (res) { setTimeout(res, Math.max(0, ms | 0)); }); }
  function modeForZone(zoneId) {
    if (zoneId === 'village') return 'outdoor';
    if (zoneId === 'east_field') return 'east';
    if (isRoadZone(zoneId)) return 'road';
    if (zoneId === 'inn') return 'inn';
    if (zoneId === 'well_secret') return 'well';
    if (typeof zoneId === 'string' && zoneId.indexOf('dungeon_') === 0) return 'dungeon';
    return null;
  }
  function zoneKeyNow() { return A1.mode === 'east' ? 'east' : (EXT.zoneId || (A1.mode === 'outdoor' ? 'village' : A1.mode)); }
  function zoneBoundsNow() {
    if (A1.mode === 'east') return ZONE_BOUNDS.east;
    if (A1.mode === 'road') return ZONE_BOUNDS[EXT.zoneId] || ZONE_BOUNDS.sunset_road;
    if (A1.mode === 'inn') return ZONE_BOUNDS.inn;
    if (A1.mode === 'well') return ZONE_BOUNDS.well_secret;
    if (A1.mode === 'dungeon') return ZONE_BOUNDS[EXT.zoneId] || ZONE_BOUNDS.dungeon_crypt;
    return ZONE_BOUNDS.inn;
  }
  function villageGroundY(x, z) {
    if (WORLD.village && WORLD.village.api && WORLD.village.api.getHeight) return WORLD.village.api.getHeight(x, z);
    return WORLD.getTerrainHeight ? WORLD.getTerrainHeight(x, z) : 0;
  }
  function eastGroundY(x, z) {
    if (EXT.east.ctl) return EXT.east.ctl.getTerrainHeight(x, z);
    if (EXT.eastMod) return EXT.eastMod.getTerrainHeight(x, z);
    return 0;
  }
  function dungeonGroundY(x, z) {
    if (!EXT.dgMod) return 0;
    var id = DUNGEON_IDS_BY_ZONE[EXT.zoneId] || 'forgotten_crypt';
    return EXT.dgMod.getHeight(x, z, id);
  }
  function roadGroundY(x, z) {
    if (EXT.road.ctl) return EXT.road.ctl.getTerrainHeight(x, z);
    if (EXT.roadMod) return EXT.roadMod.getTerrainHeight(EXT.zoneId || 'sunset_road', x, z);
    return 0;
  }
  function groundFnFor(zoneId) {
    if (!zoneId || zoneId === 'village') return villageGroundY;
    if (zoneId === 'east_field') return eastGroundY;
    if (isRoadZone(zoneId)) return roadGroundY;
    if (typeof zoneId === 'string' && zoneId.indexOf('dungeon_') === 0) return dungeonGroundY;
    return function () { return 0; };   // inn · well_secret — 평평한 실내 바닥
  }
  function zoneGroundY(zoneName) {
    if (zoneName === 'east') return eastGroundY;
    if (zoneName === 'village') return villageGroundY;
    if (isRoadZone(zoneName)) return roadGroundY;
    if (DUNGEON_IDS_BY_ZONE[zoneName]) return function (x, z) { return EXT.dgMod ? EXT.dgMod.getHeight(x, z, DUNGEON_IDS_BY_ZONE[zoneName]) : 0; };
    return function () { return 0; };
  }
  function eastSafeNow(x, z, r) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
    if (x < 5.0) return true;                                // EF.VILLAGE_SAFE_X
    var dx = x - 68.6, dz = z + 3.4, rr = 7.4 + (r > 0 ? r : 0);   // EF.ZONES.pinehill.safeZone (68.6, −3.4, r 7.4)
    return dx * dx + dz * dz <= rr * rr;
  }
  /* 2026-12-28 — 노을 가도 · 성문 언덕길 안전지대 (act1_arden_road_darkengine.SAFE_AREA 와 1:1) */
  var ROAD_SAFE = {
    sunset_road: { safeLineX: 7.5, camps: [{ x: 36.0, z: -3.596, r: 6.0 }] },
    gate_hill_road: { safeLineX: 7.5, camps: [{ x: 148.0, z: -6.13, r: 6.4 }, { x: 157.0, z: 1.4, r: 8.0 }] }
  };
  function roadSafeNow(x, z, r) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
    var sa = ROAD_SAFE[EXT.zoneId] || ROAD_SAFE.sunset_road;
    if (x < sa.safeLineX) return true;
    var pad = r > 0 ? r : 0;
    for (var i = 0; i < sa.camps.length; i++) {
      var c = sa.camps[i], dx = x - c.x, dz = z - c.z, rr = c.r + pad;
      if (dx * dx + dz * dz <= rr * rr) return true;
    }
    return false;
  }
  function showLayer3D(which) {
    var map = { east: 'a1East3D', zone: 'a1Zone3D' };
    Object.keys(map).forEach(function (k) { var e = el(map[k]); if (e) e.classList.toggle('a1-hidden', k !== which); });
  }
  function setTravelFade(on, ms) {
    var f = el('a1TravelFade'); if (!f) return;
    if (ms > 0) f.style.transitionDuration = Math.max(0, ms | 0) + 'ms';
    f.classList.toggle('is-on', !!on);
  }
  function setPlayerBlobVisibleExt(vis) {
    if (!player.group || !player.group.traverse) return;
    player.group.traverse(function (o) { if (o && o.name === 'a1Blob') o.visible = !!vis; });
  }

  /* ── 라우터 부트(비동기 · 부트를 막지 않는다) ── */
  var ROUTER_HOOKS = {
    onFadeOut: function (p) { setTravelFade(true, p && p.durationMs); },
    onBgm: function (p) {
      var AA = window.Act1Audio;
      if (AA && AA.setZone && p && p.track) { try { AA.setZone(p.track); audioZoneLast = 'router:' + p.track; } catch (e) {} }
    },
    onStance: function (p) { EXT.stance = p && p.stance; },
    onSafeZone: function (p) { EXT.safe = { safe: !!(p && p.safe), monstersBlocked: !!(p && p.monstersBlocked), attackBlocked: !!(p && p.attackBlocked) }; },
    onSpawn: function (p) { EXT.travel.pendingSpawn = p && p.spawn ? p.spawn : null; },
    onFadeIn: function (p) { EXT.travel.lastFadeIn = p ? { zoneId: p.zoneId, zoneName: p.zoneName, bgmTrack: p.bgmTrack, seq: p.seq } : null; },
    onReject: function (r) { EXT.travel.lastReject = r && { reason: r.reason, zoneId: r.zoneId }; }
  };
  function ensureRouter() {
    if (EXT.router || EXT.routerLoading) return;
    EXT.routerLoading = true;
    import('./act1_world_router.js?v=4').then(function (R) {
      EXT.routerMod = R;
      EXT.router = R.createWorldRouter({ hooks: ROUTER_HOOKS, initialZone: 'village', initialSpawn: 'default' });
      EXT.routerLoading = false; EXT.routerError = null;
    }).catch(function (e) { EXT.routerLoading = false; EXT.routerError = String(e && e.message || e); });
  }

  /* ── 존 전환 단일 파이프라인 ── */
  function zoneTravel(zoneId, spawnTag, opts) {
    opts = opts || {};
    ensureRouter();
    if (!EXT.router) { toast(icoSvg('lantern') + ' 길이 아직 열리지 않았다 — 잠시 후 다시'); return false; }
    if (EXT.travel.busy) return false;
    if (S.dead) return false;
    var res = EXT.router.transitionTo(zoneId, spawnTag, { via: opts.via || 'link', source: opts.source || null });
    if (!res || !res.ok) {
      EXT.travel.lastError = res || { reason: 'transition_failed' };
      toast(icoSvg('lantern') + ' 지금은 그곳으로 갈 수 없다');
      return false;
    }
    EXT.travel.busy = true;
    EXT.travel.seq = res.seq;
    EXT.travel.last = { seq: res.seq, from: res.from.zoneId, to: res.zone, via: res.via, name: res.zoneName, sub: res.zoneSub, track: res.bgm.track, spawnTag: res.to.spawnTag, x: res.to.x, z: res.to.z, at: nowMs() };
    EXT.travel.history.push({ seq: res.seq, from: res.from.zoneId, to: res.zone, via: res.via, at: nowMs() });
    if (EXT.travel.history.length > 60) EXT.travel.history.shift();
    sfx('portal');
    applyTransition(res);
    return true;
  }
  /* ── #88-b (2026-12-29) — 마을 ↔ 필드 전환 버벅임 해소 (박지훈 님 "마을 필드 전환할때 버벅")
   *  ① 대상 씬의 준비(ready: GLB·나무 로드)가 끝날 때까지 페이드 뒤에서 기다렸다가 바꿔 끼운다
   *  ② 바꿔 끼우기 직전, 대상 씬을 아직 안 보이는 상태로 한 프레임 실제 렌더해 셰이더·그림자맵 지연을 페이드 뒤에 소화한다(warm)
   *  ③ 사냥터 몹은 진입이 아니라 미리 준비(preload) 단계에서 미리 스폰해 둔다 */
  function zoneReadyNow(zoneId) {
    if (zoneId === 'village') return !!(WORLD.village && (WORLD.village.ready || WORLD.village.error));
    if (zoneId === 'east_field') return !!(EXT.east.ctl && (EXT.east.ready || EXT.east.readyError));
    if (isRoadZone(zoneId)) return !!(EXT.road.ctl && (EXT.road.ready || EXT.road.readyError));
    if (zoneId === 'inn') return !!(EXT.inn && EXT.inn.inst && EXT.inn.ready !== false);
    if (zoneId === 'well_secret') return !!(EXT.well && EXT.well.inst && EXT.well.ready !== false);
    if (isDungeonZone(zoneId)) return !!(EXT.dungeons && EXT.dungeons[zoneId] && EXT.dungeons[zoneId].inst && EXT.dungeons[zoneId].ready !== false);
    return true;
  }
  function waitZoneReady(zoneId, timeoutMs) {
    if (zoneReadyNow(zoneId)) return Promise.resolve(true);
    return preloadWait(function () { return zoneReadyNow(zoneId); }, timeoutMs || 6000);
  }
  function warmZoneScene(zoneId, to) {
    try {
      if (zoneId === 'east_field' && EXT.east.ctl && EXT.east.ready) {
        var ctl = EXT.east.ctl;
        try { ctl.resize(); ctl.update(0.016); } catch (e1) {}
        PRELOAD.warms = (PRELOAD.warms || 0) + 1; PRELOAD.lastWarm = { zone: zoneId, at: nowMs() };
        return true;
      }
      if (isRoadZone(zoneId) && EXT.road.ctl && EXT.road.ready) {
        try { EXT.road.ctl.resize(); EXT.road.ctl.update(0.016); } catch (e2) {}
        PRELOAD.warms = (PRELOAD.warms || 0) + 1; PRELOAD.lastWarm = { zone: zoneId, at: nowMs() };
        return true;
      }
      if (zoneId === 'village' && WORLD.warmVillage) {
        var ok = false; try { ok = WORLD.warmVillage(); } catch (e3) {}
        if (ok) { PRELOAD.warms = (PRELOAD.warms || 0) + 1; PRELOAD.lastWarm = { zone: zoneId, at: nowMs() }; }
        return ok;
      }
    } catch (e) {}
    return false;
  }
  function applyTransition(res) {
    var zoneId = res.zone, to = res.to;
    sleepMs((res.fade && res.fade.outMs) || 240).then(function () {
      return applyZoneScene(zoneId).then(function (ok) {
        if (!ok) return false;
        /* #88-b ① 씬 준비 완료 대기(페이드 뒤) → ② 대상 씬 1프레임 선렌더(warm) */
        return waitZoneReady(zoneId, 7000).then(function () { warmZoneScene(zoneId, to); return true; });
      }, function (e) { EXT.travel.lastError = { reason: 'scene_error', zone: zoneId, message: String(e && e.message || e) }; return false; });
    }).then(function (ok) {
      if (!ok) {
        EXT.travel.busy = false;
        safeReturnToVillage(zoneId);
        return;
      }
      enterZoneDirect(zoneId, to, res);
      EXT.travel.busy = false;
      EXT.travel.settled = { seq: res.seq, zoneId: zoneId, spawnTag: to.spawnTag, at: nowMs(), safeReturn: false };
      EXT.travel.settledCount++;
      sleepMs(60).then(function () { setTravelFade(false, res.fade ? res.fade.inMs : 320); });
    });
  }
  function safeReturnToVillage(failedZone) {
    EXT.travel.lastError = Object.assign({}, EXT.travel.lastError || {}, { failedZone: failedZone, safeReturn: true });
    EXT.travel.failures++;
    if (EXT.router) {
      var res = EXT.router.transitionTo('village', 'town_portal_return', { via: 'safe_return' });
      if (res && res.ok) {
        EXT.travel.last = { seq: res.seq, from: res.from.zoneId, to: res.zone, via: 'safe_return', name: res.zoneName, sub: res.zoneSub, track: res.bgm.track, spawnTag: res.to.spawnTag, x: res.to.x, z: res.to.z, at: nowMs() };
        enterZoneDirect('village', res.to, res);
        EXT.travel.busy = false;
        EXT.travel.settled = { seq: res.seq, zoneId: 'village', spawnTag: res.to.spawnTag, at: nowMs(), safeReturn: true };
        EXT.travel.settledCount++;
        sleepMs(60).then(function () { setTravelFade(false, res.fade ? res.fade.inMs : 320); });
        toast(icoSvg('lantern') + ' 길이 무너졌다 — 안전하게 마을로 돌아왔다');
        return;
      }
    }
    setTravelFade(false, 320);
    EXT.travel.busy = false;
  }

  function applyZoneScene(zoneId) {
    if (zoneId === 'village') return Promise.resolve(true);
    if (zoneId === 'east_field') return ensureEastScene();
    if (isRoadZone(zoneId)) return ensureRoadScene(zoneId);
    if (zoneId === 'inn') return ensureInnScene();
    if (zoneId === 'well_secret') return ensureWellScene();
    if (typeof zoneId === 'string' && zoneId.indexOf('dungeon_') === 0) return ensureDungeonScene(zoneId);
    return Promise.resolve(false);
  }

  /* ── 2026-12-28 — 1→2막 연결 가도 2필드(노을 가도 · 성문 언덕길) 단일 씬 로더 ──
   *  act1_arden_road_darkengine.js 하나가 두 필드를 모두 들고 있어 필드 전환은 setField 로 즉시 전환된다. */
  function ensureRoadScene(zoneId) {
    if (EXT.road.ctl) return Promise.resolve(true);
    if (EXT.road.loading) return EXT.road.pendingPromise;
    EXT.road.loading = true;
    /* r169 렌더러·컨텍스트를 사냥터 씬과 공유한다(#a1East3D 안 WebGL 컨텍스트 하나) — 먼저 사냥터 씬을 보장 */
    EXT.road.pendingPromise = ensureEastScene().catch(function () { return false; }).then(function () {
      return import('./act1_arden_road_darkengine.js?v=2');
    }).then(function (RM) {
      EXT.roadMod = RM;
      var container = el('a1East3D');
      if (!container) throw new Error('no-a1East3D');
      var qual = extQuality(), rs = extRenderScale();
      var sharedR = (EXT.east.ctl && EXT.east.ctl.getRenderer) ? EXT.east.ctl.getRenderer() : null;
      var ctl = RM.createArdenRoadScene({
        container: container, renderer: sharedR || undefined, field: isRoadZone(zoneId) ? zoneId : 'sunset_road', quality: qual, reducedMotion: prefersReduced(),
        manualLoop: true, externalCamera: true, shadows: !navigator.webdriver, renderScale: rs, pixelRatioCap: 2
      });
      EXT.road.ctl = ctl; EXT.road.quality = qual; EXT.road.renderScale = rs; EXT.road.error = null; EXT.road.ready = false; EXT.road.sharedRenderer = !!sharedR; EXT.road.ownCanvas = !sharedR;
      ctl.ready.then(function (r) { EXT.road.ready = true; EXT.road.readyInfo = r || null; EXT.forceRender = true; })
        .catch(function (e) { EXT.road.readyError = String(e && e.message || e); });
      EXT.road.loading = false;
      return true;
    }).catch(function (e) { EXT.road.loading = false; EXT.road.error = String(e && e.message || e); return false; });
    return EXT.road.pendingPromise;
  }
  function spawnRoadMobs(zoneId) {
    if (!isRoadZone(zoneId) || EXT.road.mobsSpawned[zoneId]) return;
    EXT.road.mobsSpawned[zoneId] = true;
    var list = (EXT.roadMod && EXT.roadMod.SPAWNS && EXT.roadMod.SPAWNS[zoneId] && EXT.roadMod.SPAWNS[zoneId].monsters) || [];
    list.forEach(function (sp) {
      if (!sp || !sp.type) return;
      spawnMob(sp.type, sp.x, sp.z, zoneId, sp.enemyType || null);
    });
  }
  function setRoadCanvasVisible(on) {
    /* 사냥터 r169 렌더러 캔버스를 그대로 공유하므로 별도 캔버스 토글은 없다(공유 실패 폴백일 때만) */
    try {
      if (!EXT.road.ownCanvas || !EXT.road.ctl) return;
      var c = EXT.road.ctl.getRenderer(); if (c && c.domElement) c.domElement.style.display = on ? '' : 'none';
    } catch (e) {}
  }

  /* ── r169 THREE · 사냥터 · 공용 실내 렌더러 · 여관 · 비밀 수로 · 던전 ── */
  function three169() {
    if (EXT.THREE) return Promise.resolve(EXT.THREE);
    return import('../../vendor/three/three.module.min.js').then(function (NS) { EXT.THREE = NS; return NS; });
  }
  function extQuality() {
    var qp = new URLSearchParams(location.search);
    var qv = qp.get('v3dquality');
    if (qv === 'high' || qv === 'low') return qv;
    var shortSide = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
    return (shortSide < 560 || navigator.webdriver) ? 'low' : 'high';
  }
  function extRenderScale() {
    var s = parseFloat(new URLSearchParams(location.search).get('v3dscale'));
    return Number.isFinite(s) && s > 0 ? Math.min(1, Math.max(0.25, s)) : (navigator.webdriver ? 0.5 : 1);
  }
  function prefersReduced() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }

  function ensureEastScene() {
    if (EXT.east.ctl) return Promise.resolve(true);
    if (EXT.east.loading) return EXT.east.pendingPromise;
    EXT.east.loading = true;
    EXT.east.pendingPromise = import('./act1_east_field_darkengine.js?v=8').then(function (EF) {
      EXT.eastMod = EF;
      var container = el('a1East3D');
      if (!container) throw new Error('no-a1East3D');
      var qual = extQuality(), rs = extRenderScale();
      var ctl = EF.createEastFieldScene({
        container: container, preset: 'meadow', quality: qual, trees: true, video: false, reducedMotion: prefersReduced(),
        manualLoop: true, externalCamera: true, shadows: !navigator.webdriver, renderScale: rs, pixelRatioCap: 2,
        onReturnToVillage: function () {}, onBossDefeated: function () {}
      });
      EXT.east.ctl = ctl; EXT.east.quality = qual; EXT.east.renderScale = rs; EXT.east.error = null;
      EXT.east.ready = false;
      ctl.ready.then(function (r) { EXT.east.ready = true; EXT.east.readyInfo = r ? { trees: r.trees || null, glb: r.glb || null } : null; EXT.forceRender = true; })
        .catch(function (e) { EXT.east.readyError = String(e && e.message || e); });
      /* 씬 장식 몬스터(비전투 GLB)는 숨기고, 실제 전투 몬스터를 같은 자리에 스폰한다 */
      try { (ctl.context.creatures || []).forEach(function (c) { if (c && c.root) c.root.visible = false; }); } catch (e) {}
      EXT.east.loading = false;
      return true;
    }).catch(function (e) { EXT.east.loading = false; EXT.east.error = String(e && e.message || e); return false; });
    return EXT.east.pendingPromise;
  }
  function spawnEastMobs() {
    if (EXT.east.mobsSpawned) return;
    EXT.east.mobsSpawned = true;
    var list = (EXT.eastMod && EXT.eastMod.SPAWNS && EXT.eastMod.SPAWNS.monsters) || [];
    list.forEach(function (sp) {
      var t = EAST_MOB_MAP[sp.type];
      if (t) spawnMob(t, sp.x, sp.z, 'east', sp.type);   /* enemyType 그대로 넘김 — 들쥐·잿빛 슬라임 비선공 / 어린 늑대·고블린 선공 + .glb 실사 몹 */
    });
  }

  /* ── #55·#56 정찰대장 — 망루 권역 진입 시 3.5초 3D 등장씬 → 전투 보스 스폰 (장식 보스는 숨김) ── */
  function copyCamFrom(nsCam) {
    var sc = WORLD.cam; if (!nsCam || !sc) return;
    sc.position.set(nsCam.position.x, nsCam.position.y, nsCam.position.z);
    sc.quaternion.set(nsCam.quaternion.x, nsCam.quaternion.y, nsCam.quaternion.z, nsCam.quaternion.w);
    sc.fov = nsCam.fov;
    sc.updateProjectionMatrix(); sc.updateMatrixWorld(true);
  }
  function eastDecorativeBoss() { return (EXT.east.ctl && EXT.east.ctl.context && EXT.east.ctl.context.boss) ? EXT.east.ctl.context.boss : null; }
  function setDecorativeBossVisible(v) { var b = eastDecorativeBoss(); if (b && b.root) b.root.visible = !!v; }
  function eastBossAlive() { for (var i = 0; i < mobs.length; i++) if (mobs[i].enemyType === 'scout_captain' && mobs[i].state !== 'dead') return mobs[i]; return null; }
  function spawnEastBoss() {
    EAST_BOSS.intro = false; EAST_BOSS.introDone = true;
    if (EXT.east.bossSpawned) return eastBossAlive();
    if (S.quest[8] && S.quest[8].done) { setDecorativeBossVisible(false); return null; }
    setDecorativeBossVisible(false);
    var m = spawnMob('bandit', 109.8, 1.4, 'east', 'scout_captain');
    if (!m) return null;
    m.isBoss = true; EXT.east.bossSpawned = true; EXT.east.bossMobId = m.aiId; EAST_BOSS.spawned = true; EAST_BOSS.mobId = m.aiId;
    EXT.forceRender = true;
    return m;
  }
  function startEastBossIntro() {
    if (!EXT.east.ctl || EXT.east.bossIntroActive || EXT.east.bossSpawned || EXT.east.bossIntroDone) return false;
    var ctl = EXT.east.ctl;
    setDecorativeBossVisible(true);
    EXT.east.bossIntroActive = true; EXT.east.bossIntroStarted = nowMs(); EAST_BOSS.intro = true; EAST_BOSS.introStartedAt = nowMs();
    var done = function () {
      if (!EXT.east.bossIntroActive) return;
      EXT.east.bossIntroActive = false; EXT.east.bossIntroDone = true; EXT.east.bossIntroEndedAt = nowMs();
      EXT.forceRender = true;
      spawnEastBoss();
    };
    try {
      var p = ctl.playBossIntro({ video: false, duration: 3.5, onDone: done });
      if (p && p.catch) p.catch(function () { done(); });
    } catch (e) { done(); }
    return true;
  }
  function maybeEastBossEvent() {
    if (A1.mode !== 'east' || !EXT.east.ctl || !EXT.eastMod) return;
    if (EXT.east.bossIntroActive) return;
    if (S.quest[8] && S.quest[8].done) { setDecorativeBossVisible(false); return; }
    /* 9단계(퀘스트 idx 8) 진행 중 — 8번(망루 실종 조사) 완료 뒤 망루 권역 진입 시 등장씬 */
    if (!(S.quest[7] && S.quest[7].done)) return;
    if (EXT.east.bossSpawned) return;
    var z = EXT.eastMod.getZoneAt ? EXT.eastMod.getZoneAt(player.x, player.z) : null;
    if (z !== 'watchtower') return;
    startEastBossIntro();
  }

  function ensureInterior3D() {
    if (EXT.interior.renderer) return Promise.resolve(true);
    return three169().then(function (NS) {
      if (EXT.interior.renderer) return true;
      var container = el('a1Zone3D');
      if (!container) throw new Error('no-a1Zone3D');
      var renderer = new NS.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      renderer.outputColorSpace = NS.SRGBColorSpace;
      renderer.toneMapping = NS.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.14;
      renderer.shadowMap.enabled = !navigator.webdriver;
      renderer.shadowMap.type = NS.PCFSoftShadowMap;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.domElement.className = 'zone3d-canvas';
      renderer.domElement.setAttribute('aria-label', '여관 · 던전 · 우물 지하 비밀 수로 3D 화면');
      container.appendChild(renderer.domElement);
      var scene = new NS.Scene();
      scene.background = new NS.Color(0x0a0e10);
      var cam = new NS.PerspectiveCamera(46, (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 720), 0.05, 320);
      cam.name = 'A1Zone3DCamera';
      EXT.interior = { renderer: renderer, scene: scene, camera: cam, container: container, NS: NS };
      resizeZone3D();
      return true;
    });
  }
  function resizeZone3D() {
    var it = EXT.interior; if (!it || !it.renderer) return;
    var w = window.innerWidth || 1280, h = window.innerHeight || 720;
    var s = extRenderScale();
    it.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    it.renderer.setSize(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), false);
    if (it.camera) { it.camera.aspect = w / Math.max(1, h); it.camera.updateProjectionMatrix(); }
  }
  function copyCamTo(nsCam, near, far) {
    var sc = WORLD.cam; if (!nsCam || !sc) return;
    nsCam.position.set(sc.position.x, sc.position.y, sc.position.z);
    nsCam.quaternion.set(sc.quaternion.x, sc.quaternion.y, sc.quaternion.z, sc.quaternion.w);
    if (near != null) nsCam.near = near;
    if (far != null) nsCam.far = far;
    nsCam.fov = sc.fov; nsCam.aspect = sc.aspect;
    nsCam.updateProjectionMatrix(); nsCam.updateMatrixWorld(true);
  }

  function ensureInnScene() {
    if (EXT.inn.inst) return Promise.resolve(true);
    if (EXT.inn.loading) return EXT.inn.pendingPromise;
    EXT.inn.loading = true;
    EXT.inn.pendingPromise = ensureInterior3D().then(function () { return import('./act1_inn_interior_darkengine.js?v=2'); }).then(function (INN) {
      if (EXT.inn.inst) return true;
      EXT.innMod = INN;
      var NS = EXT.interior.NS;
      var inst = INN.createDarkEngineInnInterior(NS, { quality: navigator.webdriver ? 'low' : 'high', shadows: !navigator.webdriver, reducedMotion: prefersReduced() });
      inst.group.visible = false;
      EXT.interior.scene.add(inst.group);
      EXT.inn.inst = inst; EXT.inn.error = null; EXT.inn.loading = false;
      addInnBasementHatch(NS, inst);
      return true;
    }).catch(function (e) { EXT.inn.loading = false; EXT.inn.error = String(e && e.message || e); return false; });
    return EXT.inn.pendingPromise;
  }
  /* 여관 1층 지하창고 해치 문 — floor trapdoor + 링 + 문틈 빛 (2026-12-26 1막 본편 개통) */
  function addInnBasementHatch(NS, inst) {
    if (EXT.inn.hatch) return;
    try {
      var g = new NS.Group(); g.name = 'InnBasementHatch';
      g.position.set(INN_HATCH.x - 0.05, 0.03, INN_HATCH.z + 0.06);
      var wood = new NS.MeshStandardMaterial({ color: 0x4a3422, roughness: 0.86, metalness: 0.02 });
      var woodD = new NS.MeshStandardMaterial({ color: 0x2e2015, roughness: 0.9, metalness: 0.02 });
      var iron = new NS.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.55, metalness: 0.8 });
      var glow = new NS.MeshBasicMaterial({ color: 0xffb765, transparent: true, opacity: 0.55, blending: NS.AdditiveBlending, depthWrite: false });
      function bx(w, h, d, mat, x, y, z, ry) { var m = new NS.Mesh(new NS.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); if (ry) m.rotation.y = ry; m.receiveShadow = true; g.add(m); return m; }
      /* 문틀 */
      bx(1.36, 0.05, 0.09, woodD, 0, 0.02, -0.56); bx(1.36, 0.05, 0.09, woodD, 0, 0.02, 0.56);
      bx(0.09, 0.05, 1.2, woodD, -0.64, 0.02, 0); bx(0.09, 0.05, 1.2, woodD, 0.64, 0.02, 0);
      /* 덮개 판자 4장 */
      for (var i = 0; i < 4; i++) bx(1.14, 0.045, 0.24, wood, 0, 0.05, -0.39 + i * 0.26);
      /* 철띠 2줄 + 경첩 */
      bx(0.07, 0.055, 1.08, iron, -0.36, 0.075, 0); bx(0.07, 0.055, 1.08, iron, 0.36, 0.075, 0);
      /* 고리 손잡이 */
      var ring = new NS.Mesh(new NS.TorusGeometry(0.11, 0.022, 6, 14), iron);
      ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.1, 0.3); g.add(ring);
      /* 문틈에서 새는 따뜻한 빛 */
      bx(1.3, 0.012, 0.03, glow, 0, 0.085, -0.54); bx(1.3, 0.012, 0.03, glow, 0, 0.085, 0.54);
      bx(0.03, 0.012, 1.08, glow, -0.6, 0.085, 0); bx(0.03, 0.012, 1.08, glow, 0.6, 0.085, 0);
      var pl = new NS.PointLight(0xffb765, 2.4, 4.2, 2.0);
      pl.position.set(0, 0.5, 0); g.add(pl);
      inst.group.add(g);
      EXT.inn.hatch = g; EXT.inn.hatchLight = pl; EXT.inn.hatchGlow = glow;
    } catch (e) { EXT.inn.hatchError = String(e && e.message || e); }
  }

  function ensureWellScene() {
    if (EXT.well.inst) return Promise.resolve(true);
    if (EXT.well.loading) return EXT.well.pendingPromise;
    EXT.well.loading = true;
    EXT.well.pendingPromise = ensureInterior3D().then(function () { return import('./act1_well_secret_darkengine.js?v=1'); }).then(function (WS) {
      if (EXT.well.inst) return true;
      EXT.wellMod = WS;
      var NS = EXT.interior.NS;
      var inst = WS.createWellSecretScene(NS, { quality: navigator.webdriver ? 'low' : 'high', reducedMotion: prefersReduced() });
      inst.group.visible = false;
      EXT.interior.scene.add(inst.group);
      if (EXT.well.chestOpened) inst.setChestOpen(1);
      if (EXT.well.noteTaken) inst.setNoteTaken(true);
      EXT.well.inst = inst; EXT.well.error = null; EXT.well.loading = false;
      return true;
    }).catch(function (e) { EXT.well.loading = false; EXT.well.error = String(e && e.message || e); return false; });
    return EXT.well.pendingPromise;
  }

  function ensureDungeonScene(zoneId) {
    var rec = EXT.dungeons[zoneId];
    if (rec && rec.inst) return Promise.resolve(true);
    if (rec && rec.loading) return rec.pendingPromise;
    rec = EXT.dungeons[zoneId] = rec || { inst: null, loading: false, error: null, glb: null, glbError: null };
    rec.loading = true;
    var dungeonId = DUNGEON_IDS_BY_ZONE[zoneId];
    rec.pendingPromise = ensureInterior3D().then(function () { return import('./act1_dungeons_darkengine.js?v=3'); }).then(function (DG) {
      if (rec.inst) return true;
      EXT.dgMod = DG;
      var NS = EXT.interior.NS;
      var inst = DG.createDungeonScene(NS, dungeonId, {
        quality: navigator.webdriver ? 'low' : 'high', reducedMotion: prefersReduced(),
        onBossDefeat: function () { return { ok: true }; }, onReturn: function () { return { ok: true }; }
      });
      inst.group.visible = false;
      EXT.interior.scene.add(inst.group);
      rec.inst = inst; rec.error = null; rec.loading = false;
      try { inst.glbPromise = inst.loadGlbs().then(function (st) { rec.glb = st || null; EXT.forceRender = true; return st; }).catch(function (e) { rec.glbError = String(e && e.message || e); return null; }); } catch (e) { rec.glbError = String(e && e.message || e); }
      return true;
    }).catch(function (e) { rec.loading = false; rec.error = String(e && e.message || e); return false; });
    return rec.pendingPromise;
  }

  /* ══════════ 2026-12-27 — 던전 전투·리셋 규칙 (박지훈 님 확정) ══════════
   *  · 진행 중 일반 몹 자동 리스폰 없음 (killMob 이 respawnQueue 에 넣지 않는다)
   *  · 귀환 포탈: 대장 생존 시 나갔다 돌아와도 진행 유지 / 대장 처치 후 포탈로 나가면 던전 전체 리셋
   *  · 입구로 걸어 나감 · 메뉴 「던전 초기화」 → 전체 리셋/부활 */
  function dungeonRec(zoneId) { return EXT.dungeons[zoneId] || null; }
  function dungeonInstState(zoneId) {
    var r = dungeonRec(zoneId); if (!r || !r.inst || !r.inst.getState) return null;
    try { return r.inst.getState(); } catch (e) { return null; }
  }
  function ensureDungeonMobs(zoneId) {
    var rec = dungeonRec(zoneId); if (!rec || !rec.inst) return 0;
    if (rec.combatSpawned) return 0;   /* 대장 생존 중 포탈 이탈 → 돌아오면 그대로(진행 유지) */
    rec.combatSpawned = true; rec.combatSpawnedAt = nowMs(); rec.mobIds = [];
    try { if (rec.inst.setGlbActorsVisible) rec.inst.setGlbActorsVisible(false); } catch (e) {}
    var did = DUNGEON_IDS_BY_ZONE[zoneId];
    var spots = (EXT.dgMod && EXT.dgMod.DUNGEON_GLB_SPOTS && EXT.dgMod.DUNGEON_GLB_SPOTS[did]) || [];
    var map = DUNGEON_KEY_TO_ENEMY[did] || {};
    var n = 0;
    spots.forEach(function (sp) {
      var et = map[sp.key]; if (!et || !DUNGEON_MOB_CFG[et]) return;
      var c = DUNGEON_MOB_CFG[et];
      var m = spawnMob(c.meshType || 'bandit', sp.x, sp.z, zoneId, et);
      if (m) { m.isBoss = !!c.boss; m.isDungeonBoss = !!c.boss; rec.mobIds.push(m.aiId); n++; }
    });
    return n;
  }
  function onDungeonBossDefeated(zoneId) {
    var rec = dungeonRec(zoneId); if (!rec || !rec.inst) return null;
    var res = null;
    try { res = rec.inst.defeatBoss ? rec.inst.defeatBoss() : null; } catch (e) {}
    rec.bossDefeated = true;
    sfx('level');
    toast(icoSvg('lantern') + ' 대장 격파 — 푸른 귀환 포탈이 열렸다 (포탈로 나가면 던전이 다시 열린다)');
    return res;
  }
  function clearDungeonMobs(zoneId) {
    for (var i = mobs.length - 1; i >= 0; i--) {
      var m = mobs[i];
      if (m.zone !== zoneId) continue;
      clearMobTelegraph(m);
      try { if (AI_CTL && m.aiId) AI_CTL.removeEnemy(m.aiId); } catch (e) {}
      try { WORLD.scene.remove(m.group); } catch (e2) {}
      mobs.splice(i, 1);
    }
    for (var r = respawnQueue.length - 1; r >= 0; r--) if (respawnQueue[r].zone === zoneId) respawnQueue.splice(r, 1);
    for (var d = drops.length - 1; d >= 0; d--) if (drops[d].zone === zoneId) { try { removeDropObjects(drops[d]); } catch (e3) {} drops.splice(d, 1); }
  }
  function resetDungeon(zoneId, reason) {
    var zid = zoneId || (A1.mode === 'dungeon' ? EXT.zoneId : null);
    if (!zid || !isDungeonZone(zid)) return { ok: false, reason: 'not_in_dungeon' };
    var rec = dungeonRec(zid);
    clearDungeonMobs(zid);
    if (rec) {
      try { if (rec.inst && rec.inst.resetDungeon) rec.inst.resetDungeon(); } catch (e) {}
      rec.combatSpawned = false; rec.mobIds = []; rec.bossDefeated = false;
      rec.resets = (rec.resets || 0) + 1; rec.lastResetReason = reason || 'menu';
    }
    if (AI_CTL) { try { AI_CTL.reset(); AI_CTL.setZone('dungeon'); } catch (e) {} }
    EXT.aiZone = null;
    AIM.targetId = null;
    if (A1.mode === 'dungeon' && EXT.zoneId === zid) {
      ensureDungeonMobs(zid);
      toast(icoSvg('lantern') + ' 던전 초기화 — 몹과 대장이 다시 깨어났다');
      A1.updateHud();
    }
    return { ok: true, zoneId: zid, reason: reason || 'menu', resets: rec ? rec.resets : 0, mobs: mobs.filter(function (m) { return m.zone === zid && m.state !== 'dead'; }).length };
  }
  A1.resetDungeon = function (reason) { return resetDungeon(null, reason || 'menu'); };
  A1.qaResetDungeon = function (reason) { return resetDungeon(null, reason || 'qa'); };
  function dungeonPortalNow() {
    if (A1.mode !== 'dungeon' || !EXT.zoneId) return null;
    var rec = dungeonRec(EXT.zoneId); if (!rec || !rec.inst) return null;
    return rec.inst.portalZone || rec.inst.portal || null;
  }
  function leaveDungeonByPortal() {
    var zid = EXT.zoneId; if (!zid || A1.mode !== 'dungeon') return false;
    var st = dungeonInstState(zid);
    var bossDead = !!(st && st.bossDefeated);
    try { var rec = dungeonRec(zid); if (rec && rec.inst && rec.inst.returnToTown) rec.inst.returnToTown({ via: 'portal' }); } catch (e) {}
    if (bossDead) resetDungeon(zid, 'portal_after_boss');   /* 대장 처치 완료 후 포탈 이탈 → 전체 리셋 */
    A1.lastPortalLeave = { zoneId: zid, bossDead: bossDead, progressKept: !bossDead, to: 'village', at: nowMs() };
    /* #65 (2026-12-28) — 던전 보스 홀 복귀 포탈을 타면 고향 마을 「사이드 이동 포탈」 앞으로 귀환 */
    return zoneTravel('village', 'waypoint', { via: bossDead ? 'dungeon_portal_reset' : 'dungeon_portal_keep' });
  }
  A1.dungeonState = function () {
    var zid = (A1.mode === 'dungeon') ? EXT.zoneId : null;
    var rec = zid ? dungeonRec(zid) : null;
    var st = zid ? dungeonInstState(zid) : null;
    var list = mobs.filter(function (m) { return zid && m.zone === zid && m.state !== 'dead'; }).map(function (m) { return { aiId: m.aiId, enemyType: m.enemyType, hp: Math.round(m.hp), maxHp: m.maxHp, state: m.state, boss: !!m.isDungeonBoss, x: Math.round(m.group.position.x * 100) / 100, z: Math.round(m.group.position.z * 100) / 100, glb: !!(m.group.userData && m.group.userData.glb) }; });
    var dz = dungeonPortalNow();
    return {
      inDungeon: A1.mode === 'dungeon', zoneId: zid, dungeonId: zid ? DUNGEON_IDS_BY_ZONE[zid] : null,
      combatSpawned: !!(rec && rec.combatSpawned), resets: rec ? (rec.resets || 0) : 0, lastResetReason: rec ? (rec.lastResetReason || null) : null,
      bossDefeated: !!(st && st.bossDefeated), portalActive: !!(st && st.portalActive),
      portal: dz ? { x: dz.x, z: dz.z, radius: dz.radius || 1.5, active: !!(st && st.portalActive) } : null,
      mobs: list, mobCount: list.length, bossCount: list.filter(function (m) { return m.boss; }).length,
      respawnQueued: respawnQueue.filter(function (q) { return q.zone && isDungeonZone(q.zone); }).length,
      glbActorsHidden: !!(rec && rec.combatSpawned), lastPortalLeave: A1.lastPortalLeave || null
    };
  };

  function setInteriorActive(kind, zoneId) {
    var inn = EXT.inn.inst, well = EXT.well.inst;
    if (inn) inn.group.visible = (kind === 'inn');
    if (well) well.group.visible = (kind === 'well');
    Object.keys(EXT.dungeons).forEach(function (k) { var r = EXT.dungeons[k]; if (r.inst) r.inst.group.visible = (kind === 'dungeon' && k === zoneId); });
    var it = EXT.interior;
    if (it.scene && it.camera && it.renderer) {
      var NS = it.NS;
      if (kind === 'inn') { it.scene.background.setHex(0x140f0a); it.renderer.toneMappingExposure = 1.14; it.scene.fog = null; }
      else if (kind === 'well') {
        it.scene.background.setHex(0x03070a); it.renderer.toneMappingExposure = 1.34;
        if (!EXT.wellFog) EXT.wellFog = new NS.FogExp2(0x0a1a20, 0.012);
        it.scene.fog = EXT.wellFog;
      } else if (kind === 'dungeon') { it.scene.background.setHex(0x05080a); it.renderer.toneMappingExposure = 1.22; it.scene.fog = null; }
    }
    EXT.interiorKind = kind; EXT.interiorZone = zoneId;
    resizeZone3D();
    EXT.forceRender = true;
  }

  function enterZoneDirect(zoneId, to, res) {
    var mode = modeForZone(zoneId);
    if (!mode) return false;
    EXT.zoneId = (zoneId === 'village') ? null : zoneId;
    A1.mode = mode;
    if (zoneId === 'village') {
      WORLD.mode = 'outdoor'; showLayer3D(null); setInteriorActive(null, null);
      /* #65 (2026-12-28) — 실내(오두막·촌장집)에서 라우터로 바로 마을에 들어올 때도 r169 실내 레이어(#a1Cabin3D·#a1Chief3D)를 끄기
       * (r147 투명 오버레이 #a1Canvas 뒤 #a1Village3D 마을이 그대로 비치도록 — WORLD.exitToOutdoor 와 동일한 레이어 정리) */
      var _cab = el('a1Cabin3D'); if (_cab) _cab.classList.add('a1-hidden');
      var _chf = el('a1Chief3D'); if (_chf) _chf.classList.add('a1-hidden');
    }
    else {
      WORLD.mode = 'zone';
      showLayer3D((mode === 'east' || mode === 'road') ? 'east' : 'zone');
      /* 2026-12-28 — 가도(road)는 사냥터의 r169 렌더러·캔버스를 공유한다(별도 캔버스 없음) */
      setRoadCanvasVisible(mode === 'road');
    }
    WORLD.groundY = groundFnFor(zoneId);
    /* 2026-12-27 — 새 존(사냥터·여관·던전·수로) r147 오버레이 카메라를 야외 카메라로 고정(실내에서 바로 진입해도 시점이 캐빈 카메라에 머물지 않게) */
    if (WORLD.cam && WORLD.camera !== WORLD.cam) WORLD.camera = WORLD.cam;
    /* 안전지대 판정 단일 기준 — 동쪽 사냥터/가도는 안전선·캠프 원 · 던전은 안전지대 없음 · 마을 복귀 시 원복 */
    if (mode === 'east') {
      if (!EXT._origVillageSafe) EXT._origVillageSafe = WORLD.isInVillageSafeZone;
      WORLD.isInVillageSafeZone = function (x, z, r) { return eastSafeNow(x, z, r); };
    } else if (mode === 'road') {
      if (!EXT._origVillageSafe) EXT._origVillageSafe = WORLD.isInVillageSafeZone;
      WORLD.isInVillageSafeZone = function (x, z, r) { return roadSafeNow(x, z, r); };
    } else if (mode === 'village' && EXT._origVillageSafe) {
      WORLD.isInVillageSafeZone = EXT._origVillageSafe;
    } else if (mode === 'dungeon') {
      WORLD.isInVillageSafeZone = function () { return false; };
    } else if (mode === 'inn' || mode === 'well') {
      WORLD.isInVillageSafeZone = function () { return true; };
    }
    player.x = to.x; player.z = to.z; player.yaw = (typeof to.yaw === 'number' ? to.yaw : Math.PI);
    /* #65 개인 귀환 포탈로 돌아오면 — 방금 전 사냥터 자리로 정확히 복귀 */
    if (PORTAL.pendingReturn && PORTAL.pendingReturn.zone === zoneId) {
      var _pr = PORTAL.pendingReturn; PORTAL.pendingReturn = null;
      player.x = _pr.x; player.z = _pr.z; if (typeof _pr.yaw === 'number') player.yaw = _pr.yaw;
    }
    doorSpawnBump();   /* 새 스폰 세대 — 문 재무장을 이 자리 기준으로 다시 판정 */
    if (zoneId === 'village') WPS.inside.village = false;
    if (zoneId === 'east_field') WPS.inside.watchtower = false;
    if (player.group && player.group.parent !== WORLD.scene) WORLD.scene.add(player.group);
    if (player.heroRig && player.heroRig.setScene) player.heroRig.setScene(WORLD.scene);
    setPlayerBlobVisibleExt(mode !== 'inn');
    player.combatT = 0;
    /* 카메라 — 현재 선택된 시점 모드(3단 토글) 유지 · 신규 존은 그 뷰의 기준 거리로 안전 클램프 */
    if (mode !== 'village') { var zc = ZONE_CAMS[mode] || ZONE_CAMS.east; camYaw = zc.yaw; }
    camDist = camViewBaseDist(mode);
    EXT.travel.snapCam = true;
    if (mode === 'east') {
      if (EXT.east.ctl) { try { EXT.east.ctl.resize(); } catch (e) {} }
      spawnEastMobs();
      EXT.east.subZone = null;
      try { applyEastAtmosphere(); } catch (e) {}
    } else if (mode === 'road') {
      /* 2026-12-28 — 노을 가도 · 성문 언덕길: 필드 씬 전환(setField) → 몹 스폰 → 대기 */
      if (EXT.road.ctl) {
        try { EXT.road.ctl.setField(zoneId, { instant: true }); EXT.road.ctl.resize(); } catch (e2) { EXT.road.error = String(e2 && e2.message || e2); }
        EXT.road.field = zoneId;
      }
      spawnRoadMobs(zoneId);
      EXT.road.subZone = null;
    } else if (mode === 'inn') setInteriorActive('inn', zoneId);
    else if (mode === 'well') setInteriorActive('well', zoneId);
    else if (mode === 'dungeon') { setInteriorActive('dungeon', zoneId); ensureDungeonMobs(zoneId); }
    else if (mode === 'village' && WORLD.village) { WORLD.village.forceRender = true; }
    if (mode === 'village') setZone('village', res.zoneName || '작은 고향 마을', res.zoneSub || '');
    else setZone('zone:' + zoneId, res.zoneName, res.zoneSub);
    /* r147 오버레이(마을 전용): 여신 초코 사당 · 빛기둥은 마을(outdoor)에서만 */
    syncGoddessWorld();
    /* #4·#5 체크포인트 — 마을 광장 모닥불 / 동쪽 사냥터 모닥불 야영지 · 존 이동 자동 저장 */
    var Wz = wired();
    if (Wz && Wz.respawn) { try { if (zoneId === 'village') Wz.respawn.setCheckpoint('village_bonfire'); else if (zoneId === 'east_field') Wz.respawn.setCheckpoint('safe_camp_bonfire'); } catch (e) { /* noop */ } }
    autosave('zone');
    audioZoneLast = null;
    lastInteractKey = '@';
    A1.updateHud();
    drawMinimap();
    preloadKick();
    return true;
  }

  /* ══════════ #49 (2026-12-28) — 전 단계 사전 분할 로딩 + renderer.compile() 사전 컴파일 ══════════
   *  · 오두막(실내)·촌장집에 있을 때 → 마을 r169 씬·r147 오버레이 재질을 미리 컴파일(renderer.compile)
   *  · 마을에 있을 때 → 다음 구역인 동쪽 사냥터 · 여관을 유휴 시간에 하나씩 미리 생성하고 GLB 로드 완료 후 컴파일
   *  · 사냥터에 있을 때 → 던전 3종 / 여관 → 지하 비밀 수로 / 수로 → 여관 / 던전 → 사냥터 (현 위치에서 바로 갈 수 있는 ‘다음 구역’만)
   *  · 구역은 한 번에 하나씩(사이 90ms + 진입 직후 1.2초 안정화 대기) → 로딩 중에도 조작·렌더가 끊기지 않는다.
   *  · 결과: 마을 진입 · 뷰 전환(1/3↔2/3↔3/3) 첫 프레임에 셰이더 컴파일 지연이 없다. */
  var PRELOAD = {
    version: 1, started: false, running: false, queue: [], prepared: {}, compiled: {}, timings: {}, errors: {},
    startedAt: 0, totalMs: 0, compiledCount: 0, steps: 0, last: null, boosted: 0, lastModeKey: null,
    enabled: new URLSearchParams(location.search).get('a1preload') !== '0'   /* QA 캡처 전용으로 끌 수 있다(a1preload=0) */
  };
  function preloadModeKey() { return A1.mode + '|' + (EXT.zoneId || '') + '|' + (EXT.travel.busy ? 'b' : 'i'); }
  function preloadDesiredZones() {
    var m = A1.mode;
    /* 현 위치에서 바로 갈 수 있는 ‘다음 구역’만 미리 준비한다(한꺼번에 6구역을 올리면 모바일 메모리·발열 부담).
     *  오두막·촌장집 → 마을 / 마을 → 사냥터·여관 / 여관 → 비밀 수로 / 수로 → 여관 / 사냥터 → 던전 3종 / 던전 → 사냥터 */
    if (m === 'indoor' || m === 'chief') return ['village'];
    if (m === 'east') return ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'];
    if (m === 'road') return ['gate_hill_road', 'sunset_road', 'east_field', 'village'].filter(function (z) { return z !== EXT.zoneId; }).slice(0, 2);
    if (m === 'inn') return ['well_secret'];
    if (m === 'well') return ['inn'];
    if (m === 'dungeon') return ['east_field'];
    return ['east_field', 'inn'];   /* 마을 · 실외 */
  }
  function preloadState() {
    return {
      version: PRELOAD.version, started: PRELOAD.started, running: PRELOAD.running, queue: PRELOAD.queue.slice(),
      prepared: Object.assign({}, PRELOAD.prepared), compiled: Object.assign({}, PRELOAD.compiled),
      timings: Object.assign({}, PRELOAD.timings), errors: Object.assign({}, PRELOAD.errors),
      steps: PRELOAD.steps, totalMs: Math.round(PRELOAD.totalMs), compiledCount: PRELOAD.compiledCount,
      warms: PRELOAD.warms || 0, lastWarm: PRELOAD.lastWarm ? Object.assign({}, PRELOAD.lastWarm) : null,
      boosted: PRELOAD.boosted, last: PRELOAD.last ? Object.assign({}, PRELOAD.last) : null, mode: A1.mode, zoneId: EXT.zoneId || null
    };
  }
  A1.preloadState = preloadState;
  function preloadWait(fn, timeoutMs) {
    return new Promise(function (resolve) {
      var t0 = nowMs();
      (function tick() {
        var ok = false; try { ok = !!fn(); } catch (e) {}
        if (ok || nowMs() - t0 > (timeoutMs || 20000)) return resolve(ok);
        setTimeout(tick, 80);
      })();
    });
  }
  /** 마을 r169 다크엔진 렌더러 + r147 오버레이 — 재질·셰이더를 미리 컴파일 */
  function preloadCompileVillage() {
    if (PRELOAD.compiled.village) return true;
    var town = WORLD.village && WORLD.village.town;
    if (!town || !WORLD.village.ready) return false;
    var t0 = nowMs();
    try {
      var r = town.getRenderer(), sc = town.context && town.context.scene, cam = town.getCamera && town.getCamera();
      if (r && sc && cam) { r.compile(sc, cam); PRELOAD.compiled.village = true; PRELOAD.compiledCount++; PRELOAD.timings.villageCompileMs = Math.round(nowMs() - t0); PRELOAD.timings.villageCompileAt = Math.round(nowMs()); }
    } catch (e) { PRELOAD.errors.villageCompile = String(e && e.message || e); return false; }
    try {
      if (WORLD.renderer && WORLD.scene && WORLD.cam) {
        var t1 = nowMs(); WORLD.renderer.compile(WORLD.scene, WORLD.cam); PRELOAD.compiled.overlay = true; PRELOAD.timings.overlayCompileMs = Math.round(nowMs() - t1); PRELOAD.timings.overlayCompileAt = Math.round(nowMs());
      }
    } catch (e2) { /* r147 오버레이 컴파일 실패는 치명적이지 않음 */ }
    return true;
  }
  /** 구역 렌더러(사냥터 r169 · 공용 실내 r169) 재질 컴파일 */
  function preloadCompileZone(zoneId) {
    if (PRELOAD.compiled[zoneId]) return true;
    var t0 = nowMs();
    try {
      if (zoneId === 'east_field') {
        var ctl = EXT.east.ctl;
        if (!ctl || !EXT.east.ready) return false;
        var r = ctl.getRenderer && ctl.getRenderer(), sc = ctl.getScene && ctl.getScene(), cam = ctl.getCamera && ctl.getCamera();
        if (!r || !sc || !cam) return false;
        r.compile(sc, cam);
      } else if (isRoadZone(zoneId)) {
        var rctl = EXT.road.ctl;
        if (!rctl || !EXT.road.ready) return false;
        var rr = rctl.getRenderer && rctl.getRenderer(), rsc = rctl.getScene && rctl.getScene(), rcam = rctl.getCamera && rctl.getCamera();
        if (!rr || !rsc || !rcam) return false;
        rr.compile(rsc, rcam);
      } else {
        var it = EXT.interior;
        if (!it || !it.renderer || !it.scene || !it.camera) return false;
        var inst = zoneId === 'inn' ? (EXT.inn && EXT.inn.inst) : (zoneId === 'well_secret' ? (EXT.well && EXT.well.inst) : (EXT.dungeons[zoneId] && EXT.dungeons[zoneId].inst));
        if (!inst) return false;
        it.renderer.compile(it.scene, it.camera);
      }
      PRELOAD.compiled[zoneId] = true; PRELOAD.compiledCount++;
      PRELOAD.timings[zoneId + 'CompileMs'] = Math.round(nowMs() - t0);
      return true;
    } catch (e) { PRELOAD.errors['compile:' + zoneId] = String(e && e.message || e); return false; }
  }
  function preloadStep(zoneId) {
    var t0 = nowMs();
    PRELOAD.last = { zone: zoneId, at: nowMs() };
    if (zoneId === 'village') {
      return preloadWait(function () { return WORLD.village && WORLD.village.ready; }, 30000).then(function () {
        if (!preloadCompileVillage()) throw new Error('village_compile_failed');
      });
    }
    return applyZoneScene(zoneId).then(function (ok) {
      if (!ok) throw new Error('scene_load_failed');
      PRELOAD.prepared[zoneId] = true;
      if (zoneId === 'east_field') {
        /* #88-b — 준비 완료 뒤 사냥터 몹을 미리 스폰해 둔다(진입 순간의 생성·AI 등록 비용을 유휴 시간으로 이동) */
        return preloadWait(function () { return EXT.east.ctl && EXT.east.ready; }, 30000).then(function () { try { spawnEastMobs(); } catch (eSM) {} return true; });
      }
      if (isRoadZone(zoneId)) {
        return preloadWait(function () { return EXT.road.ctl && EXT.road.ready; }, 30000);
      }
      if (isDungeonZone(zoneId)) {
        return preloadWait(function () { var rec = EXT.dungeons[zoneId]; return rec && rec.inst && rec.glb && !rec.glbError; }, 30000).catch(function () { return false; });
      }
      return true;
    }).then(function () {
      if (!preloadCompileZone(zoneId)) throw new Error('zone_compile_failed');
    }).then(function () { PRELOAD.timings[zoneId + 'TotalMs'] = Math.round(nowMs() - t0); });
  }
  /** #88-b — 배경 사전 로딩은 플레이어가 멈춰 서서 전투·이동 중이 아닐 때만 실행한다(걷는 중·전투 중 힉 방지) */
  function preloadSafeNow() {
    if (S.dead) return false;
    if (player.pendingHits && player.pendingHits.length) return false;
    if (player.combatT > 0.05) return false;
    if (player.swingT > 0 || player.heavyWindupT > 0 || player.dodgeT > 0) return false;
    if (player.atkCd > 0 || player.heavyCd > 0 || player.skill1Cd > 0 || player.skill2Cd > 0) return false;
    if ((player.velX && Math.abs(player.velX) > 0.08) || (player.velZ && Math.abs(player.velZ) > 0.08)) return false;
    var az = activeMobZone();
    for (var i = 0; i < mobs.length; i++) { var m = mobs[i]; if (m.state !== 'dead' && m.state !== 'return' && mobZoneOf(m) === az && mobIsChaser(m)) return false; }
    return true;
  }
  function preloadRunNext() {
    if (PRELOAD.running) return;
    if (PRELOAD.paused || window.__A1_PRELOAD_OFF) return;   /* QA: 배경 사전 로딩 일시정지 */
    if (EXT.travel.busy || A1.bagOpen || NPC_TALK.open || FLASH.active || WAKE.active || CHEST_CINE.active) return;   /* 지금 프레임 바쁘면 다음 틱에 */
    if (nowMs() < (PRELOAD.nextEarliest || 0)) return;   /* 구역 진입 직후 안정화 대기 */
    if (!preloadSafeNow()) return;   /* #88-b — 걷거나 싸우는 중에는 미룬다(멈추면 바로 이어서) */
    var zoneId = PRELOAD.queue.shift();
    if (!zoneId) return;
    if (zoneId !== 'village' && PRELOAD.prepared[zoneId] && PRELOAD.compiled[zoneId]) return preloadRunNext();
    PRELOAD.running = true;
    var t0 = nowMs();
    preloadStep(zoneId).catch(function (e) { PRELOAD.errors[zoneId] = String(e && e.message || e); })
      .then(function () {
        PRELOAD.running = false; PRELOAD.steps++; PRELOAD.totalMs += (nowMs() - t0);
        setTimeout(function () { preloadRunNext(); }, 90);
      });
  }
  function preloadKick() {
    if (!PRELOAD.enabled) return;
    if (!BOOTWAIT.done) return;
    PRELOAD.started = true; if (!PRELOAD.startedAt) PRELOAD.startedAt = nowMs();
    var key = preloadModeKey();
    if (key !== PRELOAD.lastModeKey) PRELOAD.nextEarliest = nowMs() + (A1.mode === 'east' ? 2400 : 1500);
    PRELOAD.lastModeKey = key;
    var want = preloadDesiredZones().filter(function (z) { return !(PRELOAD.prepared[z] && PRELOAD.compiled[z]) && PRELOAD.queue.indexOf(z) < 0; });
    if (want.length) PRELOAD.queue = want.concat(PRELOAD.queue);
    preloadRunNext();
  }
  function preloadTick() {
    if (!PRELOAD.enabled) return;
    if (PRELOAD.paused || window.__A1_PRELOAD_OFF) return;
    if (!BOOTWAIT.done) return;
    var key = preloadModeKey();
    if (key !== PRELOAD.lastModeKey) return preloadKick();
    if (!PRELOAD.running && PRELOAD.queue.length && !EXT.travel.busy) preloadRunNext();
  }
  /** QA — 지정 구역을 즉시 준비(대기) */
  A1.setPreloadPaused = function (paused) { PRELOAD.paused = !!paused; if (!PRELOAD.paused) preloadKick(); return PRELOAD.paused; };
  A1.preloadNow = function (zoneId) {
    PRELOAD.started = true;
    return preloadStep(zoneId).then(function () { return preloadState(); }, function (e) { PRELOAD.errors[zoneId] = String(e && e.message || e); return preloadState(); });
  };
  /** QA — 뷰 전환·구역 진입 직후 첫 프레임 비용 실측용 — 마을 씬 강제 컴파일 */
  A1.qaCompileVillage = function () { PRELOAD.compiled.village = false; return preloadCompileVillage(); };

  /* ══════════ 카메라 시점 3단 토글 (12/25 정본 205 · 222행 — 2026-12-26 본편 반영 · 2026-12-28 #48 개정) ══════════
   *  ① 3인칭 백뷰(뒤에서 바라보는 몰입 시점 · 낮은 피치 · 4.0~6.4m) ↔ ② 기본 쿼터뷰(11.5m) ↔
   *  ③ 넓은 전체뷰(마을·사냥터 한눈에 조망 22~28m) — 미니맵 바로 옆 1탭 순환 버튼(실버 라인 카메라 아이콘 + 짧은 한글 라벨)
   *  제스처: 두 손가락 핀치 줌 · 화면 드래그 360° 회전(조이스틱·스킬 버튼 위 제외 = 우측 여백) · 데스크톱 휠 줌 · 우클릭 드래그 회전
   *  #48 — 3개 시점 모두 카메라 회전은 오직 드래그로만 한다(이동 방향과 카메라가 같이 돌지 않는다) · 시점 설명에 타 게임 이름을 쓰지 않는다
   *  존 전환 시에도 선택한 시점 유지 · 실내/우물 수로는 천장 컷어웨이 + 거리 클램프로 안전 처리 */
  var CAM_VIEWS = [
    { id: 'back', name: '3인칭 백뷰', label: '3인칭 백뷰' },
    { id: 'quarter', name: '기본 쿼터뷰', label: '기본 쿼터뷰' },
    { id: 'wide', name: '넓은 전체뷰', label: '넓은 전체뷰' }
  ];
  var camView = 1;   /* 0 = 3인칭 백뷰 · 1 = 기본 쿼터뷰(기본값) · 2 = 넓은 전체뷰 */
  function camBaseForMode(mode) {
    if (isNewZoneMode(mode)) return ZONE_CAMS[mode] || ZONE_CAMS.east;
    return { yaw: 0.62, dist: 11.5, height: 8.6 };
  }
  function camInteriorMode(mode) { return mode === 'inn' || mode === 'well' || mode === 'dungeon'; }
  function camWideBase(mode) {
    if (mode === 'inn') return { dist: 13.5, height: 8.6 };
    if (mode === 'well') return { dist: 15.5, height: 8.4 };
    if (mode === 'dungeon') return { dist: 22, height: 14.5 };
    return { dist: 24, height: 16.5 };
  }
  function camViewBaseDist(mode, viewIdx) {
    var v = CAM_VIEWS[viewIdx == null ? camView : viewIdx].id;
    if (v === 'back') return 5.0;
    if (v === 'wide') return camWideBase(mode).dist;
    return camInteriorMode(mode) ? camBaseForMode(mode).dist : 11.5;
  }
  function camViewSpec(mode) {
    var v = CAM_VIEWS[camView].id;
    var b = camBaseForMode(mode);
    var interior = camInteriorMode(mode);
    if (v === 'back') {
      return { id: 'back', follow: true, baseDist: 5.0, dist: clamp(camDist, 4.0, 6.4), height: mode === 'dungeon' ? 3.0 : 2.2, look: 1.45, fov: 50, min: 4.0, max: 6.4, interior: interior };
    }
    if (v === 'wide') {
      var w = camWideBase(mode);
      return { id: 'wide', follow: false, baseDist: w.dist, dist: clamp(camDist, w.dist * 0.78, w.dist * 1.25), height: w.height, look: 1.1, fov: 46, min: w.dist * 0.78, max: w.dist * 1.25, interior: interior };
    }
    var qd = interior ? b.dist : 11.5;
    return { id: 'quarter', follow: false, baseDist: qd, dist: clamp(camDist, interior ? 7.2 : 7, 16), height: b.height, look: 1.1, fov: 46, min: interior ? 7.2 : 7, max: 16, interior: interior };
  }
  function syncCamToggleDom() {
    var v = CAM_VIEWS[camView];
    var lbl = el('a1CamLabel'); if (lbl) lbl.textContent = v.label;
    var idx = el('a1CamIdx'); if (idx) idx.textContent = (camView + 1) + '/3';
    var btn = el('a1CamToggle');
    if (btn) btn.setAttribute('aria-label', '카메라 시점 전환 — 현재 ' + v.name + ' (' + (camView + 1) + '단계/3) · 탭하면 ' + CAM_VIEWS[(camView + 1) % 3].name);
  }
  function applyCamView(idx, opts) {
    opts = opts || {};
    var prev = camView;
    camView = ((Number(idx) % 3) + 3) % 3;
    camDist = camViewBaseDist(A1.mode);
    /* #48 — 백뷰로 들어올 때만 한 번 주인공 등 뒤로 카메라를 세우고, 그 뒤로는 이동·회전에 연동하지 않는다 */
    if (camView === 0 && prev !== 0) camYaw = player.yaw + Math.PI;
    EXT.travel.snapCam = true;
    syncCamToggleDom();
    if (!opts.silent) {
      var v = CAM_VIEWS[camView];
      var hint = camView === 0 ? '뒤에서 바라보는 몰입 시점 · 화면을 드래그해야만 회전' : (camView === 1 ? '기본 쿼터뷰 시점' : '핀치·드래그로 360° 둘러보기');
      toast('시점 ' + (camView + 1) + '/3 — ' + v.name + ' · ' + hint);
    }
    if (A1.updateHud) { try { A1.updateHud(); } catch (e) {} }
    return camView;
  }
  function cycleCamView() { return applyCamView(camView + 1); }
  function positionCamToggle(m) {
    var btn = el('a1CamToggle'), bag = el('a1BagBtn');
    if (!btn || !bag) return false;
    /* #62 2026-12-28 — 좌상단 미니맵 옆 → 우상단 아이콘 줄 [가방] 바로 왼쪽 컴팩트 [📷 2/3] 알약
     *  (퀘스트 배너가 펼쳐져도 충돌 0 · 좌상단 HP/MP 바 오른쪽 4링 자리는 비워 둔다) */
    btn.classList.add('is-ready');
    var r = bag.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    var vw = window.innerWidth || 1280;
    var safeL = (m && m.safe && m.safe.left) || 0;
    var bw = btn.offsetWidth || 62, bh = btn.offsetHeight || 28;
    var gap = Math.max(6, Math.round(r.height * 0.22));
    var left = Math.round(r.left - gap - bw);
    if (left < safeL + 4) left = Math.round(safeL + 4);
    var top = Math.round(r.top + (r.height - bh) / 2);
    btn.style.left = left + 'px'; btn.style.top = top + 'px';
    return true;
  }
  function applyCamZoom(f) {
    /* f = 핀치 배율(손가락 벌리면 f>1 = 확대 = 카메라가 가까워짐) */
    if (!isOutdoorLike(A1.mode)) return camDist;
    var sp = camViewSpec(A1.mode);
    camDist = clamp(clamp(camDist, sp.min, sp.max) / Math.max(0.05, f), sp.min, sp.max);
    return camDist;
  }
  (function bindCamViewUi() {
    var btn = el('a1CamToggle');
    if (btn) {
      btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); cycleCamView(); });
      btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    }
    syncCamToggleDom();
    window.addEventListener('resize', function () { setTimeout(function () { try { positionCamToggle(HUD.viewport || null); } catch (e) {} }, 60); });
    /* ── 터치 제스처 — 두 손가락 핀치 줌 · 한 손가락 드래그 360° 회전(조이스틱/스킬 버튼 위 제외) ── */
    var ts = { mode: 0, pinch0: 0, dragId: null, lastX: 0, lastY: 0, moved: 0 };
    function camUiBlocked(t) {
      return !!(t && t.closest && t.closest('.hv3, button, a, input, select, textarea, #a1NpcTalk, #a1Bag, #a1CharWin, #a1MenuPop, #a1Quests, #a1NotePop, #a1SkillBookPop, #a1RelicPop, #a1LetterPop, #a1ItemPop, #a1OrderPop, [role="dialog"]'));
    }
    function inJoyZone(x, y) {
      var vw = window.innerWidth, vh = window.innerHeight;
      var desk = document.body.classList.contains('a1-desk');
      return x <= vw * (desk ? 0.42 : 0.5) && y >= vh * 0.2;   /* HUD v3 조이스틱 영역(act1_hud_v3 onPointerDown 과 동일 기준) */
    }
    function camGestureAllowed() { return isOutdoorLike(A1.mode) && !A1.bagOpen && !NPC_TALK.open && !NOTE_POP.open && !FLASH.active && !WAKE.active; }
    window.addEventListener('touchstart', function (e) {
      if (!camGestureAllowed()) return;
      if (e.touches.length >= 2) {
        var t0 = e.touches[0], t1 = e.touches[1];
        if (camUiBlocked(t0.target) && camUiBlocked(t1.target)) return;
        ts.mode = 2; ts.dragId = null;
        ts.pinch0 = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
        if (e.cancelable) e.preventDefault();
      } else if (e.touches.length === 1 && ts.mode === 0) {
        var t = e.touches[0];
        if (camUiBlocked(t.target) || inJoyZone(t.clientX, t.clientY)) return;
        ts.mode = 1; ts.dragId = t.identifier; ts.lastX = t.clientX; ts.lastY = t.clientY; ts.moved = 0;
      }
    }, { passive: false });
    window.addEventListener('touchmove', function (e) {
      if (ts.mode === 2 && e.touches.length >= 2) {
        var t0 = e.touches[0], t1 = e.touches[1];
        var d = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
        var f = d / ts.pinch0;
        if (Math.abs(f - 1) > 0.002) { ts.pinch0 = d; applyCamZoom(f); EXT.camPinchCount = (EXT.camPinchCount || 0) + 1; }
        if (e.cancelable) e.preventDefault();
      } else if (ts.mode === 1) {
        for (var i = 0; i < e.touches.length; i++) {
          var t = e.touches[i]; if (t.identifier !== ts.dragId) continue;
          var dx = t.clientX - ts.lastX;
          ts.lastX = t.clientX; ts.lastY = t.clientY; ts.moved += Math.abs(dx);
          var sp = camViewSpec(A1.mode);
          if (dx) { camYaw -= dx * 0.0075; EXT.camDragYaw = (EXT.camDragYaw || 0) + dx; EXT.camDragCount = (EXT.camDragCount || 0) + 1; }
        }
      }
    }, { passive: false });
    function camTouchEnd(e) {
      if (ts.mode === 2 && e.touches.length < 2) { ts.mode = 0; ts.dragId = null; }
      if (ts.mode === 1) {
        var still = false;
        for (var i = 0; i < e.touches.length; i++) if (e.touches[i].identifier === ts.dragId) still = true;
        if (!still) { ts.mode = 0; ts.dragId = null; }
      }
    }
    window.addEventListener('touchend', camTouchEnd, { passive: true });
    window.addEventListener('touchcancel', camTouchEnd, { passive: true });
    /* ── 데스크톱 우클릭 드래그 360° 회전 ── */
    var rd = { active: false, x: 0, moved: 0, suppressMenu: false };
    window.addEventListener('mousedown', function (e) {
      if (e.button !== 2 || !isOutdoorLike(A1.mode)) return;
      rd.active = true; rd.x = e.clientX; rd.moved = 0;
    });
    window.addEventListener('mousemove', function (e) {
      if (!rd.active) return;
      var dx = e.clientX - rd.x; rd.x = e.clientX; rd.moved += Math.abs(dx);
      var sp = camViewSpec(A1.mode);
      if (dx) { camYaw -= dx * 0.006; EXT.camDragYaw = (EXT.camDragYaw || 0) + dx; EXT.camDragCount = (EXT.camDragCount || 0) + 1; }
    });
    window.addEventListener('mouseup', function (e) {
      if (e.button !== 2) return;
      rd.suppressMenu = rd.active && rd.moved > 4;
      rd.active = false;
      if (rd.suppressMenu) setTimeout(function () { rd.suppressMenu = false; }, 80);
    });
    window.addEventListener('contextmenu', function (e) { if (rd.suppressMenu) { e.preventDefault(); rd.suppressMenu = false; } });
  })();
  A1.camViewState = function () {
    var sp = camViewSpec(A1.mode);
    var btn = el('a1CamToggle'), mm = el('a1Minimap');
    var br = btn ? btn.getBoundingClientRect() : null, mr = mm ? mm.getBoundingClientRect() : null;
    return {
      index: camView + 1, total: 3, id: CAM_VIEWS[camView].id, name: CAM_VIEWS[camView].name, label: CAM_VIEWS[camView].label,
      follow: !!sp.follow, followYaw: false, yawSource: 'drag-only', dist: Math.round(sp.dist * 100) / 100, baseDist: sp.baseDist, height: sp.height, look: sp.look, fov: sp.fov, min: Math.round(sp.min * 100) / 100, max: Math.round(sp.max * 100) / 100, interior: !!sp.interior,
      yaw: Math.round(camYaw * 1000) / 1000, camPos: WORLD.cam ? [Math.round(WORLD.cam.position.x * 100) / 100, Math.round(WORLD.cam.position.y * 100) / 100, Math.round(WORLD.cam.position.z * 100) / 100] : null,
      button: btn ? { visible: btn.classList.contains('is-ready') && br.width > 1, text: btn.textContent.replace(/\s+/g, ' ').trim(), label: el('a1CamLabel') ? el('a1CamLabel').textContent : null, idx: el('a1CamIdx') ? el('a1CamIdx').textContent : null, rect: br ? { l: Math.round(br.left), r: Math.round(br.right), t: Math.round(br.top), b: Math.round(br.bottom) } : null, minimap: mr ? { l: Math.round(mr.left), r: Math.round(mr.right), t: Math.round(mr.top), b: Math.round(mr.bottom) } : null, aria: btn.getAttribute('aria-label') } : null,
      pinchCount: EXT.camPinchCount || 0, dragCount: EXT.camDragCount || 0, dragYaw: Math.round((EXT.camDragYaw || 0) * 100) / 100
    };
  };
  A1.cycleCamView = cycleCamView;
  A1.setCamView = function (idx, opts) { return applyCamView(idx, opts); };
  A1.camZoomBy = function (f) { return applyCamZoom(Number(f) || 1); };

  /* ── 카메라(새 존) ── */
  function zoneCamFor(mode) { return ZONE_CAMS[mode] || ZONE_CAMS.east; }
  function updateZoneCamera(dt) {
    var spec = camViewSpec(A1.mode);
    if (keys['KeyZ'] || keys['Comma']) camYaw -= 1.4 * dt;
    if (keys['KeyX'] || keys['Period']) camYaw += 1.4 * dt;
    var cam = WORLD.cam;
    if (spec.follow) {
      /* #48 — 백뷰도 카메라 회전을 플레이어 yaw 에 자동 종속시키지 않는다(드래그로만 회전) */
    }
    var tx = player.x + Math.sin(camYaw) * spec.dist;
    var tz = player.z + Math.cos(camYaw) * spec.dist;
    var ty = WORLD.groundY(tx, tz) + spec.height;
    var camK = navigator.webdriver ? 1 : (1 - Math.pow(0.0012, dt));
    if (EXT.travel.snapCam) { camCur.set(tx, ty, tz); camK = 1; EXT.travel.snapCam = false; }
    camCur.lerp(new T.Vector3(tx, ty, tz), camK);
    cam.position.copy(camCur);
    /* #64 — 카메라 완전 고정형: 화면 흔들림 0 · 줌 펀치 없음 */
    if (Math.abs(cam.fov - spec.fov) > 0.05) { cam.fov = spec.fov; cam.updateProjectionMatrix(); }
    cam.lookAt(player.x, WORLD.groundY(player.x, player.z) + spec.look, player.z);
  }

  /* ── 새 존 충돌 — 존별 단일 기준표 ── */
  function zoneCollideStep(p0x, p0z, moving) {
    var PLAYER_R = 0.45, x = player.x, z = player.z, hit = false;
    if (A1.mode === 'east' && EXT.eastMod) {
      var EF = EXT.eastMod, b = EF.COLLISION.bounds;
      x = clamp(x, b.minX + PLAYER_R + 0.1, b.maxX - PLAYER_R - 0.1); z = clamp(z, b.minZ + PLAYER_R + 0.1, b.maxZ - PLAYER_R - 0.1);
      var cs = EF.COLLISION.circles;
      for (var it = 0; it < 3; it++) {
        var pushed = false;
        for (var i = 0; i < cs.length; i++) {
          var c = cs[i], ox = x - c.x, oz = z - c.z, rr = c.r + PLAYER_R + 0.001, d2 = ox * ox + oz * oz;
          if (d2 < rr * rr) { var d = Math.sqrt(d2) || 0.001; x = c.x + ox / d * rr; z = c.z + oz / d * rr; pushed = true; hit = true; }
        }
        if (!pushed) break;
      }
      x = clamp(x, b.minX + PLAYER_R + 0.1, b.maxX - PLAYER_R - 0.1); z = clamp(z, b.minZ + PLAYER_R + 0.1, b.maxZ - PLAYER_R - 0.1);
    } else if (A1.mode === 'road' && EXT.roadMod) {
      /* 2026-12-28 — 노을 가도 · 성문 언덕길 충돌: 필드별 bounds + 원형 충돌체(문주·마차·바위·화로·깃발·강줄기·성문) */
      var RM = EXT.roadMod, RC = RM.COLLISION[EXT.zoneId] || RM.COLLISION.sunset_road, rb = RC.bounds;
      x = clamp(x, rb.minX + PLAYER_R + 0.1, rb.maxX - PLAYER_R - 0.1); z = clamp(z, rb.minZ + PLAYER_R + 0.1, rb.maxZ - PLAYER_R - 0.1);
      var rcs = RC.circles;
      for (var rit = 0; rit < 3; rit++) {
        var rpushed = false;
        for (var ri = 0; ri < rcs.length; ri++) {
          var rc = rcs[ri], rox = x - rc.x, roz = z - rc.z, rrr = rc.r + PLAYER_R + 0.001, rd2 = rox * rox + roz * roz;
          if (rd2 < rrr * rrr) { var rd = Math.sqrt(rd2) || 0.001; x = rc.x + rox / rd * rrr; z = rc.z + roz / rd * rrr; rpushed = true; hit = true; }
        }
        if (!rpushed) break;
      }
      x = clamp(x, rb.minX + PLAYER_R + 0.1, rb.maxX - PLAYER_R - 0.1); z = clamp(z, rb.minZ + PLAYER_R + 0.1, rb.maxZ - PLAYER_R - 0.1);
    } else if (A1.mode === 'inn' && EXT.innMod) {
      var INN = EXT.innMod, bi = INN.COLLISION.bounds, R = 0.32;
      x = clamp(x, bi.minX + R, bi.maxX - R); z = clamp(z, bi.minZ + R, bi.maxZ - R);
      var ci = INN.COLLISION.circles;
      for (var it2 = 0; it2 < 3; it2++) {
        var pushed2 = false;
        for (var j = 0; j < ci.length; j++) {
          var cj = ci[j]; if (cj.floor === 2) continue;
          var ox2 = x - cj.x, oz2 = z - cj.z, rr2 = cj.r + R + 0.001, dd2 = ox2 * ox2 + oz2 * oz2;
          if (dd2 < rr2 * rr2) { var d3 = Math.sqrt(dd2) || 0.001; x = cj.x + ox2 / d3 * rr2; z = cj.z + oz2 / d3 * rr2; pushed2 = true; hit = true; }
        }
        if (!pushed2) break;
      }
      /* 계단 레일(안쪽 난간) — x 4.05 선, z −1.0..2.8 */
      if (x > 4.05 - 0.1 - R && x < 4.05 + 1.0 && z > -1.0 && z < 2.8 + R) { if (x > 4.05) { z = clamp(z, 2.8 + R, 99); hit = true; } else { x = Math.min(x, 4.05 - 0.1 - R); hit = true; } }
      x = clamp(x, bi.minX + R, bi.maxX - R); z = clamp(z, bi.minZ + R, bi.maxZ - R);
    } else if (A1.mode === 'well' && EXT.wellMod) {
      var WS = EXT.wellMod, R2 = 0.34;
      var rw = WS.COLLISION.isBlocked(x, z, R2);
      if (rw === 'bounds') { var bw = WS.BOUNDS; x = clamp(x, bw.minX + R2, bw.maxX - R2); z = clamp(z, bw.minZ + R2, bw.maxZ - R2); hit = true; }
      else if (rw === 'stairs') { x = Math.max(x, WS.COLLISION.stairBarrier.x + R2); hit = true; }
      else if (rw) {
        var cws = WS.COLLISION.circles;
        for (var k = 0; k < cws.length; k++) { var cw2 = cws[k], oxw = x - cw2.x, ozw = z - cw2.z, rrw = cw2.r + R2 + 0.001, dw2 = oxw * oxw + ozw * ozw; if (dw2 < rrw * rrw) { var dws = Math.sqrt(dw2) || 0.001; x = cw2.x + oxw / dws * rrw; z = cw2.z + ozw / dws * rrw; } }
        hit = true;
      }
    } else if (A1.mode === 'dungeon' && EXT.dgMod) {
      var id = DUNGEON_IDS_BY_ZONE[EXT.zoneId] || 'forgotten_crypt', DGc = EXT.dgMod.COLLISION[id];
      var bd = DGc.bounds; x = clamp(x, bd.minX + 0.3, bd.maxX - 0.3); z = clamp(z, bd.minZ + 0.3, bd.maxZ - 0.3);
      var blk = DGc.isBlocked(x, z, 0.34, WORLD.groundY(x, z));
      if (blk) {
        hit = true;
        /* 현재 자리로 되돌아가고, 막혔으면 직전 유효 위치(p0)로 후퇴 */
        if (DGc.isBlocked(p0x, p0z, 0.34, WORLD.groundY(p0x, p0z)) === null) { x = p0x; z = p0z; }
      }
    }
    if (hit && moving) {
      var cdx = x - p0x, cdz = z - p0z;
      if (cdx * cdx + cdz * cdz > 1e-6) player.yaw = Math.atan2(cdx, cdz);
    }
    player.x = x; player.z = z;
  }

  /* ── 새 존 상호작용 ── */
  function wellAnchors() {
    if (EXT.well.inst) return EXT.well.inst.anchors;
    if (EXT.wellMod) return EXT.wellMod.ANCHORS;
    return null;
  }
  function zoneTarget() {
    var px = player.x, pz = player.z;
    /* #58 숨은 비밀상자(발견 후) · #60 여관 화덕 — 모듈 단일 기준표 */
    var dkz = dogKit(); if (dkz && dkz.zoneTarget) { var dkzt = dkz.zoneTarget(A1.mode, EXT.zoneId, px, pz); if (dkzt) return dkzt; }
    if (A1.mode === 'inn') {
      var dh = dist(px, pz, INN_HATCH.x, INN_HATCH.z), de = dist(px, pz, INN_EXIT.x, INN_EXIT.z);
      var hIn = dh < INN_HATCH.r, eIn = de < INN_EXIT.r;
      if (hIn && (!eIn || dh / INN_HATCH.r <= de / INN_EXIT.r)) return 'innHatch';
      if (eIn) return 'innExit';
      return null;
    }
    if (A1.mode === 'well') {
      var A = wellAnchors();
      if (A) {
        if (dist(px, pz, A.ironDoor.x, A.ironDoor.z) < A.ironDoor.r) return 'wellIronDoor';
        if (dist(px, pz, A.chest.x, A.chest.z) < A.chest.r) return EXT.well.chestOpened ? 'wellChestOpen' : 'wellChest';
        if (dist(px, pz, A.note.x, A.note.z) < A.note.r) return EXT.well.noteTaken ? null : 'wellNote';
        if (dist(px, pz, A.ladder.x, A.ladder.z) < A.ladder.r) return 'wellLadder';
        if (dist(px, pz, A.innStairs.x, A.innStairs.z) < A.innStairs.r) return 'wellStairs';
      }
      return null;
    }
    if (A1.mode === 'east') {
      /* #65 동쪽 망루 거점 이동 포탈 — 망루 남동 사이드(124.5, 9.0) */
      if (dist(px, pz, WAYPOINT_SPOTS.watchtower.x, WAYPOINT_SPOTS.watchtower.z) < WAYPOINT_REACH) return 'waypoint';
      for (var i = 0; i < EAST_CAVES.length; i++) {
        var c = EAST_CAVES[i];
        if (dist(px, pz, c.x, c.z) < 2.6) return 'cave:' + c.zone;
      }
      return null;
    }
    if (A1.mode === 'road') {
      /* 2026-12-28 — ② 성문 언덕길 아덴 외성 성문 경비병 → [아덴 외성 구경하기 →] (act2_arden.html) */
      if (ARDEN_GATE.open) return null;   /* 대화창 열림 동안 프롬프트 숨김 유지 */
      var agl = (EXT.roadMod && EXT.roadMod.ARDEN_GATE_LINK) || null;
      if (EXT.zoneId === 'gate_hill_road' && agl && agl.guard && dist(px, pz, agl.guard.x, agl.guard.z) < agl.guard.radius) return 'ardenGate';
      return null;
    }
    if (A1.mode === 'dungeon') {
      var dzp = dungeonPortalNow();
      if (dzp && dist(px, pz, dzp.x, dzp.z) < (dzp.radius || 1.5) + 0.45) return 'dungeonPortal';
      if (EXT.zoneId === 'dungeon_crypt' && dist(px, pz, 0.0, -11.4) < 2.4) return 'cryptDoor';
      var sp = dungeonSpawnNow();
      if (sp && dist(px, pz, sp.x, sp.z) < 1.9) return 'dungeonExit';
      return null;
    }
    return null;
  }
  function dungeonSpawnNow() {
    if (EXT.dgMod && EXT.zoneId && DUNGEON_IDS_BY_ZONE[EXT.zoneId]) return EXT.dgMod.SPAWNS[DUNGEON_IDS_BY_ZONE[EXT.zoneId]].spawn;
    return null;
  }
  function zoneInteract() {
    var tgt = zoneTarget();
    if (!tgt) return;
    if (tgt === 'secretChest') { var dkc0 = dogKit(); if (dkc0 && dkc0.openNearbyChest) dkc0.openNearbyChest(player.x, player.z); return; }   /* #58 숨은 비밀상자 열기 */
    if (tgt === 'innHearth') { var dkc1 = dogKit(); if (dkc1 && dkc1.openCook) dkc1.openCook('inn'); return; }   /* #60 여관 화덕 요리 */
    if (tgt === 'innHatch' || tgt === 'wellStairs') { zoneTravel('well_secret', A1.mode === 'inn' ? 'fromInnStairs' : 'fromInnStairs', { via: 'secret_stairs' }); return; }
    if (tgt === 'innExit') { zoneTravel('village', 'fromInn', { via: 'inn_door' }); return; }
    if (tgt === 'wellLadder') { zoneTravel('village', 'fromWell', { via: 'well_ladder' }); return; }
    if (tgt === 'wellIronDoor') { zoneTravel('dungeon_crypt', 'fromWellSecret', { via: 'iron_door' }); return; }
    if (tgt === 'wellChest' || tgt === 'wellChestOpen') { openSecretChest(); return; }
    if (tgt === 'wellNote') { openNotePopup(); return; }
    if (tgt === 'cryptDoor') { zoneTravel('well_secret', 'fromCryptDoor', { via: 'iron_door' }); return; }
    if (tgt === 'dungeonExit') { resetDungeon(EXT.zoneId, 'entrance'); zoneTravel('east_field', DUNGEON_CAVE_KEY[EXT.zoneId] || 'fromVillage', { via: 'entrance' }); return; }
    if (tgt === 'dungeonPortal') { leaveDungeonByPortal(); return; }
    if (tgt === 'waypoint') { openWaypointUI('watchtower'); return; }
    if (tgt === 'ardenGate') { openArdenGateDialog(); return; }
    if (tgt.indexOf('cave:') === 0) { zoneTravel(tgt.slice(5), 'fromField', { via: 'cave' }); return; }
  }
  function openNotePopup() {
    if (NOTE_POP.open) return false;
    var pop = el('a1NotePop');
    if (!pop) return false;
    if (el('noteTitle')) el('noteTitle').textContent = NOTE_TEXT.title;
    if (el('noteTier')) el('noteTier').textContent = NOTE_TEXT.tier;
    if (el('noteDesc')) el('noteDesc').textContent = NOTE_TEXT.desc;
    pop.classList.remove('a1-hidden');
    NOTE_POP.open = true; A1.noteOpen = true;
    sfx('ui');
    return true;
  }
  function closeNotePopup() {
    if (!NOTE_POP.open) return false;
    var pop = el('a1NotePop'); if (pop) pop.classList.add('a1-hidden');
    NOTE_POP.open = false; A1.noteOpen = false; NOTE_POP.closed++;
    if (!EXT.well.noteTaken) { EXT.well.noteTaken = true; if (EXT.well.inst) EXT.well.inst.setNoteTaken(true); }
    lastInteractKey = '@';
    sfx('ui');
    return true;
  }
  function openSecretChest() {
    if (EXT.well.chestOpened) { toast(icoSvg('chest') + ' 빈 보물상자 — 이미 다 꺼낸 상자다'); return false; }
    EXT.well.chestOpened = true;
    if (EXT.well.inst) EXT.well.inst.setChestOpen(1);
    S.gold += 120; S.mats.rustIron = (S.mats.rustIron || 0) + 4; S.potions.hp = (S.potions.hp || 0) + 1;
    sfx('chest'); sfx('gold'); sfx('level');
    toast(icoSvg('chest') + ' 낡은 보물상자 — ' + icoSvg('coin') + ' 120 G · ' + icoSvg('iron') + ' 녹슨 철조각 ×4 · ' + icoSvg('potion-hp') + ' 생명력 물약 ×1');
    lastInteractKey = '@';
    A1.updateHud();
    return true;
  }
  (function bindNoteDom() {
    var b = el('noteOk'); if (b) b.addEventListener('click', function () { closeNotePopup(); });
    var pop = el('a1NotePop'); if (pop) pop.addEventListener('click', function (e) { if (e.target === pop) closeNotePopup(); });
  })();

  /* ── 새 존 미니맵 — 존 경계 윤곽 + 주요 닻 + 활성 몬스터 ── */
  function zoneMinimap(ctx, X, Z, sc, u, dot, rminX, rmaxX, rminZ, rmaxZ) {
    /* 방 경계 벽·문 윤곽은 지형 오버레이(paintMinimapTerrain · mmRoomPlan)가 그린다 — 여기서는 실시간 마커만 */
    if (A1.mode === 'inn') {
      dot(X(INN_HATCH.x), Z(INN_HATCH.z), 5.4 * u, '#ffb765', '#17120b');
      dot(X(INN_EXIT.x), Z(INN_EXIT.z), 5.0 * u, '#c9a44c', '#17120b');
    } else if (A1.mode === 'well') {
      var A = wellAnchors();
      if (A) {
        dot(X(A.ladder.x), Z(A.ladder.z), 5.0 * u, '#9fd4ea', '#17120b');
        dot(X(A.innStairs.x), Z(A.innStairs.z), 5.0 * u, '#ffb765', '#17120b');
        dot(X(A.chest.x), Z(A.chest.z), 5.0 * u, EXT.well.chestOpened ? '#6b6152' : '#f2dca6', '#17120b');
        if (!EXT.well.noteTaken) dot(X(A.note.x), Z(A.note.z), 4.4 * u, '#e8d8a0', '#17120b');
        dot(X(A.ironDoor.x), Z(A.ironDoor.z), 5.2 * u, '#7fb6ff', '#17120b');
      }
    } else if (A1.mode === 'east') {
      /* 길·개울·나무다리·나무·망루 폐허 윤곽은 지형 오버레이(mmEastPlan)가 그린다 — 여기서는 실시간 마커만 */
      for (var i = 0; i < EAST_CAVES.length; i++) dot(X(EAST_CAVES[i].x), Z(EAST_CAVES[i].z), 5.2 * u, '#7b6bd0', '#17120b');
      mobs.forEach(function (m) {
        if (m.state === 'dead' || !mobInActiveZone(m)) return;
        var gx = m.group.position.x, gz = m.group.position.z;
        var col = m.type === 'bandit' ? '#e0533c' : (m.type === 'slime' ? '#9ab8d0' : '#d25548');
        dot(X(gx), Z(gz), (m.type === 'bandit' ? 6 : 5) * u, col, '#17120b');
      });
    } else if (A1.mode === 'road') {
      /* 2026-12-28 — 노을 가도 · 성문 언덕길: 길·강줄기·야영지·성문 윤곽은 지형 오버레이(mmRoadPlan)가 그린다 — 여기서는 마커만 */
      var RF = EXT.roadMod, rfid = EXT.zoneId || 'sunset_road';
      if (RF) {
        var wp = RF.WAYPOINTS_RESERVED[rfid]; if (wp) dot(X(wp.x), Z(wp.z), 5.4 * u, '#6fb8ff', '#17120b');
        if (rfid === 'gate_hill_road') dot(X(166.6), Z(1.2), 6.4 * u, '#d9b063', '#17120b');
      }
      mobs.forEach(function (m) {
        if (m.state === 'dead' || !mobInActiveZone(m)) return;
        var gx = m.group.position.x, gz = m.group.position.z;
        var col = m.type === 'bandit' ? '#e0533c' : '#d25548';
        dot(X(gx), Z(gz), (m.type === 'bandit' ? 6 : 5) * u, col, '#17120b');
      });
    } else if (A1.mode === 'dungeon') {
      if (EXT.zoneId === 'dungeon_crypt') dot(X(0), Z(-11.4), 5.2 * u, '#7fb6ff', '#17120b');
    }
  }

  /* ── 문·입구 통과 트리거 ── */
  function maybeVillageEdgeTrigger() {
    /* 마을 동쪽 문 복도 끝(u>2.35, |v|<2.4) → 동쪽 사냥터 직통 */
    if (A1.mode !== 'outdoor' || EXT.travel.busy) return;
    var g = EAST_GATE, dx = player.x - g.x, dz = player.z - g.z;
    var u = dx * g.dirX + dz * g.dirZ, v = -dx * g.dirZ + dz * g.dirX;
    if (u > 2.35 && Math.abs(v) < 2.4) zoneTravel('east_field', 'fromVillage', { via: 'east_gate' });
  }
  function maybeZoneTrigger() {
    if (EXT.travel.busy) return;
    if (A1.mode === 'east') {
      /* 서쪽 문 안쪽(EF gate x 1.6) → 마을 복귀 */
      if (player.x < 3.3 && Math.abs(player.z - 1.4) < 2.8) { zoneTravel('village', 'fromField', { via: 'west_gate' }); return; }
      /* 2026-12-28 — 동필 망루 너머: 사냥터 동쪽 경계(x>131.2) → ① 노을 가도 */
      if (player.x > 131.2 && Math.abs(player.z - 1.5) < 4.6) zoneTravel('sunset_road', 'fromWatchtower', { via: 'east_road' });
      return;
    }
    if (A1.mode === 'road') {
      var fid = EXT.zoneId || 'sunset_road';
      var pc = (EXT.roadMod && EXT.roadMod.pathZ) ? EXT.roadMod.pathZ(fid, player.x) : player.z;
      if (fid === 'sunset_road') {
        if (player.x < 4.0 && Math.abs(player.z - pc) < 4.2) { zoneTravel('east_field', 'fromSunsetRoad', { via: 'west_gate' }); return; }
        if (player.x > 169.6 && Math.abs(player.z - pc) < 4.2) { zoneTravel('gate_hill_road', 'fromSunsetRoad', { via: 'east_road' }); return; }
      } else if (fid === 'gate_hill_road') {
        if (player.x < 4.0 && Math.abs(player.z - pc) < 4.2) { zoneTravel('sunset_road', 'fromGateHill', { via: 'west_gate' }); return; }
        /* 아덴 외성 성문 — 경비병 통제 (2막 arden_outer 예약) */
        if (player.x > 161.0 && Math.abs(player.z - 1.2) < 5.0) {
          var nowT = nowMs();
          if (nowT - (EXT.road.gateNoticeAt || 0) > 6000) {
            EXT.road.gateNoticeAt = nowT;
            toast(icoSvg('lantern') + ' 아덴 외성 성문 — 경비병이 통행을 통제한다 · 성문 너머로 아덴 대도시가 펼쳐진다 · E — 경비병과 대화');
          }
        }
      }
    }
  }
  function zoneZoneLabel() {
    if (A1.mode === 'road' && EXT.roadMod) {
      var fid = EXT.zoneId || 'sunset_road';
      var rg = EXT.roadMod.getRegionAt(fid, player.x);
      if (rg && rg.id !== EXT.road.subZone) {
        EXT.road.subZone = rg.id;
        var rm = EXT.roadMod.FIELD_META[fid];
        if (rm) setZone('road:' + rg.id, rm.name + ' · ' + rg.name, rg.tagline || '');
      }
      return;
    }
    if (A1.mode !== 'east' || !EXT.eastMod) return;
    var z = EXT.eastMod.getZoneAt(player.x, player.z);
    if (z && z !== EXT.east.subZone) {
      EXT.east.subZone = z;
      var Z = EXT.eastMod.ZONES[z];
      if (Z) setZone('east:' + z, '동쪽 초보 사냥터 · ' + Z.name, Z.tagline || '');
      applyEastAtmosphere();
    }
  }
  function applyEastAtmosphere() {
    if (!EXT.east.ctl || !EXT.eastMod) return;
    var z = EXT.eastMod.getZoneAt(player.x, player.z) || 'meadow';
    try { EXT.east.ctl.setPreset(z, { instant: false }); } catch (e) {}
    EXT.east.preset = z;
  }
  function updateZoneEnv(dt, t) {
    /* 도착 직후 — 현재 존의 표시·시간 기반 연출 */
    if (A1.mode === 'inn' && EXT.inn.hatchGlow) {
      EXT.inn.hatchGlow.opacity = 0.42 + 0.18 * Math.sin(t * 2.2);
      if (EXT.inn.hatchLight) EXT.inn.hatchLight.intensity = 2.0 + 0.6 * Math.sin(t * 2.2 + 0.5);
    }
  }

  /* ── 새 존 r169 3D 레이어 갱신·렌더 + 마을 촌장님 NPC ── */
  function zoneExtTick(dt, t) {
    EXT.frames++;
    if (A1.mode === 'outdoor' || A1.mode === 'indoor' || A1.mode === 'chief') updateChiefNpc(dt, t);
    if (A1.mode === 'east' && EXT.east.ctl) {
      var due = !navigator.webdriver || (EXT.frames % 3 === 0) || EXT.forceRender || EXT.east.bossIntroActive;
      if (due) {
        EXT.forceRender = false;
        var ctl = EXT.east.ctl;
        if (EXT.east.bossIntroActive) {
          /* #55·#56 정찰대장 등장씬 — 모듈의 3D 인트로 카메라가 r169 레이어와 r147 오버레이를 함께 이끈다
           * 헤드리스 QA(SwiftShader 저프레임)는 프레임당 여러 스텝(0.05×N)으로 3.5초 인트로를 단축한다 — 실기기·일반 브라우저는 N=1 */
          var bSteps = (window.__A1_INTRO_STEP != null) ? Math.max(1, Math.floor(Number(window.__A1_INTRO_STEP)) || 1) : (navigator.webdriver ? 5 : 1);
          try { for (var bi = 0; bi < bSteps && EXT.east.bossIntroActive; bi++) ctl.update(0.05); } catch (e) { EXT.east.error = String(e && e.message || e); }
          try { copyCamFrom(ctl.getCamera()); } catch (e2) {}
        } else {
          copyCamTo(ctl.getCamera(), 0.1, 760);
          try { ctl.update(dt); } catch (e) { EXT.east.error = String(e && e.message || e); }
        }
      }
      return;
    }
    if (A1.mode === 'road' && EXT.road.ctl) {
      var rdue = !navigator.webdriver || (EXT.frames % 3 === 0) || EXT.forceRender;
      if (rdue) {
        EXT.forceRender = false;
        var rctl = EXT.road.ctl;
        copyCamTo(rctl.getCamera(), 0.1, 720);
        try { rctl.update(dt); } catch (e) { EXT.road.error = String(e && e.message || e); }
      }
      return;
    }
    if (A1.mode === 'inn' || A1.mode === 'well' || A1.mode === 'dungeon') {
      var it = EXT.interior;
      if (!it.renderer) return;
      var due2 = !navigator.webdriver || (EXT.frames % 3 === 0) || EXT.forceRender;
      if (!due2) return;
      EXT.forceRender = false;
      var near = 0.05, far = A1.mode === 'dungeon' ? 320 : (A1.mode === 'well' ? 90 : 140);
      copyCamTo(it.camera, near, far);
      var camP = it.camera.position;
      try {
        if (A1.mode === 'inn' && EXT.inn.inst) { EXT.inn.inst.cullForCamera(camP); EXT.inn.inst.update(dt); }
        else if (A1.mode === 'well' && EXT.well.inst) { if (EXT.well.inst.cullForCamera) EXT.well.inst.cullForCamera(camP); EXT.well.inst.update(dt, t); }
        else if (A1.mode === 'dungeon') {
          var rec = EXT.dungeons[EXT.zoneId];
          if (rec && rec.inst) { rec.inst.cullForCamera(camP); if (rec.inst.updateOcclusionFade) rec.inst.updateOcclusionFade(camP, { x: player.x, y: WORLD.groundY(player.x, player.z) + 1.1, z: player.z }); rec.inst.update(dt, t); }
        }
      } catch (e) { EXT.zoneRenderError = String(e && e.message || e); }
      try { it.renderer.render(it.scene, it.camera); } catch (e) { EXT.zoneRenderError = String(e && e.message || e); }
    }
  }

  /* ══════════ 촌장님.glb 실배치 (PR #833 · PR #801 NPC 3종 규격 동일) ══════════ */
  function smoothNpcYaw(x, z, tx, tz) {
    var y = Math.atan2(tx - x, tz - z);
    return Math.atan2(Math.sin(y), Math.cos(y));
  }
  function makeChiefLabelSprite(NS) {
    try {
      var cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
      var c2 = cv.getContext('2d');
      var g = c2.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, 'rgba(24,18,12,0.92)'); g.addColorStop(1, 'rgba(12,9,7,0.92)');
      c2.fillStyle = g;
      if (c2.roundRect) { c2.beginPath(); c2.roundRect(8, 14, 496, 100, 22); c2.fill(); } else c2.fillRect(8, 14, 496, 100);
      c2.strokeStyle = 'rgba(226,181,106,0.92)'; c2.lineWidth = 4;
      if (c2.roundRect) { c2.beginPath(); c2.roundRect(8, 14, 496, 100, 22); c2.stroke(); } else c2.strokeRect(8, 14, 496, 100);
      c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.font = '700 46px "Noto Serif KR", "Nanum Myeongjo", Georgia, serif';
      c2.fillStyle = '#f6dca0'; c2.fillText(CHIEF_NPC.name, 256, 52);
      c2.font = '500 26px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      c2.fillStyle = '#c9b48c'; c2.fillText(CHIEF_NPC.role, 256, 92);
      var tex = new NS.CanvasTexture(cv);
      tex.colorSpace = NS.SRGBColorSpace; tex.needsUpdate = true;
      var mat = new NS.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
      mat.name = 'npcLabel:chief';
      var sp = new NS.Sprite(mat);
      sp.name = 'NPCLabel:chief';
      sp.scale.set(2.2, 0.55, 1);
      sp.renderOrder = 8; sp.visible = false;
      return sp;
    } catch (e) { return null; }
  }
  function ensureChiefNpc() {
    /* 2026-12-27 — 마을 실외 촌장님.glb 배치 제거. 실내 촌장은 act1_world.js CHIEF3D(buildChiefNpc → npc-village-chief.glb)가 담당 */
    EXT.chief.status = 'moved-indoors';
    return;
  }
  function updateChiefNpc(dt, t) {
    if (EXT.chief.status === 'pending') ensureChiefNpc();
    if (EXT.chief.status !== 'glb' || !EXT.chief.body) return;
    var ph = CHIEF_NPC.phase;
    EXT.chief.body.scale.y = prefersReduced() ? 1 : 1 + 0.008 * Math.sin(t * 1.55 + ph);
    EXT.chief.body.rotation.z = prefersReduced() ? 0 : 0.004 * Math.sin(t * 1.55 * 0.5 + ph * 1.7);
    var label = EXT.chief.label;
    if (label) {
      var d = (A1.mode === 'outdoor') ? Math.hypot(player.x - CHIEF_NPC.x, player.z - CHIEF_NPC.z) : 999;
      var a = 1 - sstep01((d - (NPC_LABEL_RADIUS_C - NPC_LABEL_FADE_C)) / NPC_LABEL_FADE_C);
      label.visible = a > 0.004;
      if (label.visible) {
        label.material.opacity = a;
        label.position.y = CHIEF_NPC.height + CHIEF_NPC.labelLift + (prefersReduced() ? 0 : 0.022 * Math.sin(t * 1.35 + ph));
      }
    }
  }
  function chiefNpcDef() {
    return { id: 'chief', name: CHIEF_NPC.name, role: CHIEF_NPC.role, x: CHIEF_NPC.x, z: CHIEF_NPC.z, yaw: CHIEF_NPC.yaw, height: CHIEF_NPC.height, line: CHIEF_NPC.line };
  }
  function pushChiefNpc() {
    if (EXT.chief.status !== 'glb' || A1.mode !== 'outdoor') return;
    var dx = player.x - CHIEF_NPC.x, dz = player.z - CHIEF_NPC.z, d = Math.sqrt(dx * dx + dz * dz) || 0.001, rr = 0.86;
    if (d < rr) { player.x = CHIEF_NPC.x + dx / d * rr; player.z = CHIEF_NPC.z + dz / d * rr; }
  }

  /* ── QA · 디버그 프로브 ── */
  A1.zoneTravel = zoneTravel;
  A1.zoneState = function () {
    var t = EXT.travel;
    var ef = EXT.east, inn = EXT.inn, well = EXT.well, ch = EXT.chief, rd = EXT.road;
    return {
      mode: A1.mode, zoneId: EXT.zoneId, zoneName: S.zoneName, zone: S.zone, x: Math.round(player.x * 100) / 100, z: Math.round(player.z * 100) / 100,
      router: { loaded: !!EXT.router, loading: !!EXT.routerLoading, error: EXT.routerError, seq: EXT.router ? EXT.router.getState().seq : 0, state: EXT.router ? EXT.router.getState().zoneId : null },
      travel: { busy: t.busy, seq: t.seq, last: t.last, lastError: t.lastError, lastReject: t.lastReject || null, lastFadeIn: t.lastFadeIn || null, settled: t.settled, settledCount: t.settledCount, failures: t.failures, history: t.history.slice(-12) },
      layers: { east: !!el('a1East3D') && !el('a1East3D').classList.contains('a1-hidden'), zone: !!el('a1Zone3D') && !el('a1Zone3D').classList.contains('a1-hidden') },
      east: { built: !!ef.ctl, ready: !!ef.ready, error: ef.error, readyError: ef.readyError || null, preset: ef.preset, subZone: ef.subZone, mobsSpawned: !!ef.mobsSpawned, readyInfo: ef.readyInfo, stats: ef.ctl ? (ef.ctl.getStats ? ef.ctl.getStats() : null) : null, creaturesHidden: ef.ctl ? ((ef.ctl.context.creatures || []).every(function (c) { return !c.root || c.root.visible === false; })) : false },
      road: { built: !!rd.ctl, ready: !!rd.ready, loading: !!rd.loading, error: rd.error, readyError: rd.readyError || null, field: rd.field, subZone: rd.subZone || null, mobsSpawned: Object.assign({}, rd.mobsSpawned), readyInfo: rd.readyInfo || null, state: rd.ctl ? rd.ctl.getState() : null, stats: rd.ctl ? rd.ctl.getStats() : null },
      inn: { built: !!inn.inst, error: inn.error, hatch: !!inn.hatch, stats: inn.inst ? inn.inst.getStats() : null, anchors: inn.inst ? { hatch: INN_HATCH, exit: INN_EXIT } : null },
      well: { built: !!well.inst, error: well.error, chestOpened: !!well.chestOpened, noteTaken: !!well.noteTaken, state: well.inst ? well.inst.getState() : null, stats: well.inst ? well.inst.getStats() : null },
      dungeons: Object.keys(EXT.dungeons).reduce(function (o, k) { var r = EXT.dungeons[k]; o[k] = { built: !!(r && r.inst), error: r ? r.error : null, stats: r && r.inst ? r.inst.getStats() : null, glb: r ? r.glb : null }; return o; }, {}),
      chief: { removedOutdoor: true, status: ch.status, inVillageOutdoor: false },
      stance: EXT.stance, safe: EXT.safe, interiorKind: EXT.interiorKind, zoneRenderError: EXT.zoneRenderError || null, noteOpen: NOTE_POP.open, noteClosed: NOTE_POP.closed,
      cam: { yaw: +camYaw.toFixed(3), dist: +camDist.toFixed(2), pos: [Math.round(WORLD.cam.position.x * 100) / 100, Math.round(WORLD.cam.position.y * 100) / 100, Math.round(WORLD.cam.position.z * 100) / 100], fov: +WORLD.cam.fov.toFixed(1) }
    };
  };
  A1.forceZoneRender = function () {
    EXT.forceRender = true;
    if (A1.mode === 'outdoor' && WORLD.forceVillageRender) WORLD.forceVillageRender();
    zoneExtTick(0.016, rafT || 0);
    if (A1.mode === 'east' && EXT.east.ctl) { try { copyCamTo(EXT.east.ctl.getCamera(), 0.1, 760); EXT.east.ctl.update(0.016); } catch (e) {} }
    if (A1.mode === 'road' && EXT.road.ctl) { try { copyCamTo(EXT.road.ctl.getCamera(), 0.1, 720); EXT.road.ctl.update(0.016); } catch (e2) {} }
    return true;
  };
  /* QA — 12시 필살기 《등불 심판의 낙하》 반투명 빛기둥·링·섬광 상태 프로브 */
  A1.ultFxState = function () {
    var out = { fx: [], flash: null };
    for (var i = 0; i < fx.length; i++) {
      var f = fx[i]; if (!f || !f.mesh || !f.mesh.material) continue;
      if (f.kind === 'ultBeam') {
        var u = f.mesh.material.uniforms || {};
        out.fx.push({ kind: 'ultBeam', name: f.mesh.name, uOpacity: u.uOpacity ? u.uOpacity.value : null, uFade: u.uFade ? +u.uFade.value.toFixed(3) : null,
          colorA: u.uColorA ? '#' + u.uColorA.value.getHexString() : null, colorB: u.uColorB ? '#' + u.uColorB.value.getHexString() : null,
          blending: f.mesh.material.blending, depthWrite: f.mesh.material.depthWrite, transparent: f.mesh.material.transparent, t: +f.t.toFixed(3), dur: f.dur });
      } else if (f.kind === 'ringBig' || f.kind === 'beam') {
        out.fx.push({ kind: f.kind, opacity: +f.mesh.material.opacity.toFixed(3), color: f.mesh.material.color ? '#' + f.mesh.material.color.getHexString() : null, t: +f.t.toFixed(3), dur: f.dur });
      }
    }
    var fl = el('a1UltFlash');
    if (fl) { var cs = getComputedStyle(fl); out.flash = { cls: fl.className, opacity: cs.opacity, anim: cs.animationName, bg: cs.backgroundImage.slice(0, 220) }; }
    return out;
  };


  var LOOP_LOCK = null;
  function loop(ts) {
    requestAnimationFrame(loop);
    if (document.hidden) { lastT = ts; return; }
    if (!lastT) lastT = ts;
    var dt = Math.min(0.05, (ts - lastT) / 1000);
    if (window.__A1_TIME_SCALE != null) dt *= Math.max(0, Number(window.__A1_TIME_SCALE) || 0);   /* QA 슬로모 켓처용(기본 미설정 = 1) */
    lastT = ts;
    rafT += dt;
    S.frames++;
    S.fps = S.fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;

    /* 히트스톱 — 타격 순간 세계가 아주 잠깐 멈춘다 (카메라 고정 · 화면 흔들림 0) */
    if (hitstopT > 0) { hitstopT -= dt; dt *= 0.14; HF.slowFrames++; }
    var interiorScene = (A1.mode === 'indoor' || A1.mode === 'chief') ? WORLD.INDOOR.scene : WORLD.scene;
    LOOP_LOCK = null;
    /* #75 문 자동 출입 — 페이드 타이머·재장전·문턱 감지 */
    tickDoorAuto(dt);
    if (A1.bagOpen) { LOOP_LOCK = 'bag'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    if (A1.charWinOpen) { LOOP_LOCK = 'charwin'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    if (A1.letterOpen) { LOOP_LOCK = 'letter'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    if (SKILLBOOK_POP.open || RELIC_POP.open) { LOOP_LOCK = 'skillbook/relic'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    if (FLASH.active) { LOOP_LOCK = 'flash'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    if (NOTE_POP.open) { LOOP_LOCK = 'note'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    if (ORDER_POP.open) { LOOP_LOCK = 'order'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    /* #50 촌장 첫 만남(CHIEF_MEET.active) 중에는 updatePlayer 가 연출 타임라인만 진행(조작 잠금) —
     * 아래 chief 모드 브랜치가 카메라·WORLD.tick(다크엔진 촌장집 렌더)·r147 오버레이 렌더를 그대로 이어 간다. */
    /* 2026-12-26 — 마을 NPC 대화창이 열려 있으면 가방과 같은 방식으로 세계를 잠시 멈춘다 */
    if (NPC_TALK.open) { LOOP_LOCK = 'npctalk'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    /* #65 이동 포탈 창이 열려 있으면 세계를 잠시 멈춘다 — 단, 포탈의 푸른빛 깨어남 연출은 창 뒤에서 계속 */
    if (WPS.open) { LOOP_LOCK = 'waypoint'; updateWaypointVisuals(dt); WORLD.renderer.render(interiorScene, WORLD.camera); return; }
    /* 여신 강림 시네마 재생 중 — 풀블리드 영상 오버레이 뒤 세계를 잠시 멈춘다(종료·Skip → 재개) */
    var cin = (window.ACT1_HOOKS && window.ACT1_HOOKS.cinemaState) ? window.ACT1_HOOKS.cinemaState() : null;
    if (cin && cin.active && cin.kind === 'goddess') { LOOP_LOCK = 'goddess'; WORLD.renderer.render(interiorScene, WORLD.camera); return; }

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
    } else if (isNewZoneMode(A1.mode)) {
      /* 2026-12-26 1막 본편 개통 — 여관 · 동쪽 사냥터 · 던전 · 우물 지하 비밀 수로 (r147 오버레이 + r169 뒤 레이어) */
      updatePlayer(dt);
      if (isNewZoneMode(A1.mode)) {
        updateMobs(dt);
        updateProjectiles(dt);
        updateDrops(dt);
        updateAutoAimRing();
        if (!(A1.mode === 'east' && EXT.east.bossIntroActive)) updateZoneCamera(dt);
        updateZoneEnv(dt, rafT);
        updateQuestGuide(rafT);
      }
    } else {
      updatePlayer(dt);
      updateMobs(dt);
      updateProjectiles(dt);
      updateDrops(dt);
      updateAutoAimRing();
      updateOutdoorCamera(dt);
      updateQuestGuide(rafT);
      /* 2026-12-26 시야 반투명 페이드 — 카메라→주인공 사이를 가리는 건물·지붕(다크엔진 오클루더) */
      if (WORLD.updateOutdoorOcclusionFade) {
        if (!_occP) _occP = new T.Vector3();
        _occP.set(player.x, WORLD.groundY(player.x, player.z) + 1.15, player.z);
        WORLD.updateOutdoorOcclusionFade(WORLD.cam.position, _occP);
      }
    }
    var dkLoop = dogKit(); if (dkLoop && dkLoop.update) dkLoop.update(dt, rafT);   /* #18·#58·#60 — 동행 강아지 추적·비밀상자 탐지·요리 버프 */
    updateFx(dt);
    updatePortal(dt);        /* #65 개인 귀환 포탈(광장 서쪽 빈자리) — 매 프레임 셰이더/진입 판정 */
    updateWaypoints(dt);     /* #65 거점 고정 이동 포탈 — 생성·셰이더/빛·밟으면 깨어남 + 이동 포탈 창 */
    WORLD.tick(rafT, dt);
    zoneExtTick(dt, rafT);   /* 2026-12-26: 새 존(여관·사냥터·던전·비밀 수로) r169 3D 레이어 갱신·렌더 + 마을 촌장님 NPC */
    updateFanCooldown();   // v3 쿨타임 원형 게이지(--cd) · 잔여 초
    syncCombatChrome();    // #70 안전 구역 전투 버튼 자동 숨김(모드·안전지대 진입 즉시)
    syncAudioZone();       // 2026-12-26: 장소별 BGM 자동 크로스페이드(오두막·마을·사냥터 + 낮/밤)

    /* 지역 타이틀 페이드 */
    if (zoneTimer > 0) {
      zoneTimer -= dt;
      if (zoneTimer <= 0) el('a1Zone').style.opacity = '0';
    }

    WORLD.renderer.render((A1.mode === 'indoor' || A1.mode === 'chief') ? WORLD.INDOOR.scene : WORLD.scene, WORLD.camera);
    /* 미니맵 — 약 8fps 제한 갱신 */
    if (rafT - mmLastT > 0.12) { mmLastT = rafT; drawMinimap(); }
    /* #49 사전 로딩·컴파일 — 20프레임마다 상태 점검(모드 변경 감지·대기열 재개) */
    if ((S.frames % 20) === 0) { try { preloadTick(); } catch (e) { PRELOAD.errors.tick = String(e && e.message || e); } }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * #67 첫 화면 [이어하기] / [새로 시작하기] — ?mode=continue / ?mode=new 분기
   *  · mode=continue : 저장본을 실제 위치·레벨·장비·퀘스트 그대로 복원(기상 컷신 Skip → 마지막 저장 위치 복귀)
   *  · mode=new      : 기존 저장 초기화 후 새 여정 — 오두막 침대 기상부터 (저장본이 남은 재로드면 초기화하지 않고 위치 복원)
   *  · mode 없음(기존 링크·QA) : 저장본의 location 이 있으면 그 자리로 복원, 없을 때만 침대 기상
   *  (2026-12-28 — 페이지 재로드·링크 재열기 때 오두막 침대로 되돌아가던 문제 수정) */
  var BOOT_MODE = null;
  var BOOT_SAVE_META = { mode: null, active: false, restored: false, zoneId: null, x: null, z: null, yaw: null, reason: null, keptSave: null };
  var ZONE_RESTORE_META = {
    cabin: { name: '외진 오두막', sub: '아버지가 남긴 집 — 등불 하나가 켜져 있다' },
    village: { name: '작은 고향 마을', sub: '여관 · 대장간 · 우물 · 모닥불 — 언젠가 성채가 될 내 터전' },
    chief_house: { name: '촌장집', sub: '촌장의 서재 — 벽난로와 아덴 지도가 놓인 방' },
    east_field: { name: '동쪽 초보 사냥터', sub: '초원 입구 → 소나무 숲 언덕 → 낡은 망루 폐허' },
    inn: { name: '여관 「잿빛 멧돼지」', sub: '강돌 벽난로 · 긴 참나무 바 · 2층 다락 침대에서 푹 쉬기' },
    well_secret: { name: '우물 지하 비밀 수로', sub: '젖은 돌벽과 얕은 물결 — 우물 사다리 · 여관 비밀 계단 · 깊숙한 철문' },
    dungeon_wolf: { name: '버려진 늑대 굴', sub: '천장 채광 구멍 · 지하 개울 · 뿌리 아치' },
    dungeon_ore: { name: '숨겨진 광맥 굴', sub: '목재 지지대 · 곡선 광차 레일 · 푸른 마석 광맥' },
    dungeon_crypt: { name: '잊혀진 지하 묘지', sub: '고딕 아치 열주 회랑 · 깨진 석관 · 푸른 달빛 제단' },
    sunset_road: { name: '① 노을 가도', sub: '망루 너머 황혼의 완만한 흙길 — 부서진 교역 마차 · 전령의 흔적 · 강줄기 합류' },
    gate_hill_road: { name: '② 성문 언덕길', sub: '완만한 돌길 언덕 — 왕실 화로와 깃발 · 남쪽 아래 강줄기 · 원경 아덴 내성과 대성당' }
  };
  var CONTINUE_ZONE_ORDER = ['cabin', 'village', 'chief_house', 'east_field', 'sunset_road', 'gate_hill_road', 'inn', 'well_secret', 'dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'];

  /** [새로 시작하기] — 기존 저장(메인 + .bak + 구 라우터 상태) 초기화 */
  function clearSaveForNewStart() {
    var W2 = wired();
    try { if (W2 && W2.save && typeof W2.save.clear === 'function') W2.save.clear(); } catch (e) {}
    try {
      localStorage.removeItem('darksalt_act1.auto.save_envelope_v1');
      localStorage.removeItem('darksalt_act1.auto.save_envelope_v1.bak');
      localStorage.removeItem('act1_world_router_state_v1');
    } catch (e2) {}
    SAVE_UI.resumed = false; SAVE_UI.resumedAt = null; SAVE_UI.location = null;
  }
  function zoneMetaForRestore(zoneId) {
    var z = null;
    try { if (EXT.router && EXT.router.getZone) z = EXT.router.getZone(zoneId); } catch (e) {}
    if (!z) { try { if (EXT.routerMod && EXT.routerMod.getZone) z = EXT.routerMod.getZone(zoneId); } catch (e2) {} }
    if (z && z.name) return { name: z.name, sub: z.sub || '' };
    return ZONE_RESTORE_META[zoneId] || ZONE_RESTORE_META.village;
  }
  function continueBounds(zoneId) {
    if (zoneId === 'cabin') return { minX: -2.80, maxX: 2.80, minZ: -2.32, maxZ: 2.32 };
    if (zoneId === 'chief_house') return { minX: -3.54, maxX: 3.54, minZ: -2.94, maxZ: 2.94 };
    if (zoneId === 'village') return { minX: -53, maxX: 45, minZ: -41, maxZ: 39 };
    if (zoneId === 'east_field') return ZONE_BOUNDS.east || { minX: 2.6, maxX: 133, minZ: -30, maxZ: 28 };
    if (isRoadZone(zoneId)) return ZONE_BOUNDS[zoneId] || ZONE_BOUNDS.sunset_road;
    return ZONE_BOUNDS[zoneId] || null;
  }
  function continueDefaultSpawn(zoneId) {
    if (zoneId === 'cabin') { var wk = wakeSpot(); return { x: wk.x, z: wk.z, yaw: wk.yaw }; }
    if (zoneId === 'chief_house') {
      try { var an = WORLD.getChiefAnchors ? WORLD.getChiefAnchors() : null; if (an && an.spawn) return an.spawn; } catch (e) {}
      return { x: 2.82, z: 1.52, yaw: -2.59 };
    }
    if (zoneId === 'village') return { x: 0.0, z: 4.2, yaw: Math.PI };
    if (zoneId === 'east_field') return { x: 68.6, z: -1.4, yaw: 2.0707963267948966 };
    if (zoneId === 'sunset_road') return { x: 5.2, z: 2.19, yaw: Math.PI / 2 };
    if (zoneId === 'gate_hill_road') return { x: 5.2, z: 2.71, yaw: Math.PI / 2 };
    try {
      if (EXT.routerMod && typeof EXT.routerMod.resolveSpawn === 'function') {
        var sp = EXT.routerMod.resolveSpawn(zoneId, 'default');
        if (sp && sp.ok) return { x: sp.x, z: sp.z, yaw: sp.yaw || 0 };
      }
    } catch (e2) {}
    return { x: 0, z: 0, yaw: Math.PI };
  }
  /** 저장 payload.location(＋구버전 폴백: respawn 체크포인트)으로 복귀 대상 결정 */
  function resolveContinueTarget() {
    var loc = SAVE_UI.location;
    var zoneId = (loc && typeof loc.zoneId === 'string' && CONTINUE_ZONE_ORDER.indexOf(loc.zoneId) !== -1) ? loc.zoneId : null;
    if (!zoneId) {
      var cp = null, W2 = wired();
      try { var rs = W2 && W2.respawn ? W2.respawn.getState() : null; cp = rs && rs.activeCheckpoint ? rs.activeCheckpoint.id : null; } catch (e) {}
      zoneId = cp === 'village_bonfire' ? 'village' : (cp === 'safe_camp_bonfire' ? 'east_field' : 'cabin');
    }
    var x = null, z = null, yaw = null;
    if (loc && loc.zoneId === zoneId && Number.isFinite(Number(loc.x)) && Number.isFinite(Number(loc.z))) {
      x = Number(loc.x); z = Number(loc.z);
      yaw = Number.isFinite(Number(loc.yaw)) ? Number(loc.yaw) : null;
      var b = continueBounds(zoneId);
      if (b) { x = clamp(x, b.minX, b.maxX); z = clamp(z, b.minZ, b.maxZ); }
    }
    if (x == null || z == null) {
      var def = continueDefaultSpawn(zoneId); x = def.x; z = def.z;
      if (yaw == null) yaw = def.yaw;
    }
    return { zoneId: zoneId, x: x, z: z, yaw: yaw == null ? Math.PI : yaw };
  }
  function finishContinueUi(zoneId, x, z, yaw) {
    WAKE.active = false; WAKE.done = true; WAKE.skipped = true; WAKE.skipSource = 'continue'; WAKE.phase = 'done';
    A1.openingState = 'free';
    setWakeHudHidden(false);
    var eye = document.getElementById('a1WakeEye'); if (eye) eye.style.opacity = '0';
    try { if (player.heroRig && player.heroRig.setWakePose) player.heroRig.setWakePose(null); } catch (e) {}
    var gy = (A1.mode === 'indoor' || A1.mode === 'chief') ? 0 : (WORLD.groundY ? WORLD.groundY(x, z) : 0);
    player.x = x; player.z = z; player.yaw = yaw;
    if (player.group) {
      player.group.rotation.order = 'YXZ';
      player.group.rotation.set(0, yaw, 0);
      player.group.position.set(x, gy, z);
      player.group.rotation.order = 'XYZ';
    }
    doorSpawnBump();   /* 이어하기 스폰 세대 — 문 재무장 재판정 */
    BOOT_SAVE_META.restored = true; BOOT_SAVE_META.zoneId = zoneId;
    BOOT_SAVE_META.x = Math.round(x * 100) / 100; BOOT_SAVE_META.z = Math.round(z * 100) / 100; BOOT_SAVE_META.yaw = Math.round(yaw * 100) / 100;
    zoneTimer = 2.6; var zb = el('a1Zone'); if (zb) zb.style.opacity = '1';
    A1.updateHud(); if (A1.drawMinimap) A1.drawMinimap();
    toast(icoSvg('lantern') + ' 이어하기 — 저장된 여정을 이어갑니다 (Lv ' + S.level + ')');
    A1.continueRestore = { done: true, zoneId: zoneId, x: BOOT_SAVE_META.x, z: BOOT_SAVE_META.z, yaw: BOOT_SAVE_META.yaw };
  }
  /** 저장 payload.location 으로 실제 위치 복원이 가능한가 (마을·사냥터·가도·여관·던전·오두막·촌장집) */
  function saveLocationRestorable() {
    var loc = SAVE_UI.location;
    return !!(loc && typeof loc === 'object' && typeof loc.zoneId === 'string' && CONTINUE_ZONE_ORDER.indexOf(loc.zoneId) !== -1);
  }
  /** ?mode=continue — 기상 컷신 없이 마지막 저장 위치(존·좌표)로 복귀. 완료 후 done() 호출 */
  function restoreContinueJourney(done) {
    var tgt = resolveContinueTarget();
    var zoneId = tgt.zoneId, meta = zoneMetaForRestore(zoneId);
    function fallbackVillage(reason) {
      BOOT_SAVE_META.reason = reason || 'fallback_village';
      try { WORLD.exitToOutdoor(player.group); } catch (e0) {}
      if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.scene); } catch (e1) {} }
      A1.mode = 'outdoor'; A1.doorOpening = false;
      var vm = zoneMetaForRestore('village');
      setZone('village', vm.name, vm.sub);
      try { syncGoddessWorld(); } catch (e9) {}
      finishContinueUi('village', 0.0, 4.2, Math.PI);
      done();
    }
    if (zoneId === 'cabin') {
      A1.mode = 'indoor';
      if (player.group && player.group.parent !== WORLD.INDOOR.scene) { try { WORLD.enterIndoor(player.group); } catch (e) {} }
      if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.INDOOR.scene); } catch (e2) {} }
      setZone('cabin', meta.name, meta.sub);
      finishContinueUi('cabin', tgt.x, tgt.z, tgt.yaw);
      done();
      return;
    }
    if (zoneId === 'chief_house') {
      try { if (WORLD.enterChiefHouse) WORLD.enterChiefHouse(player.group); } catch (e3) {}
      if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.INDOOR.scene); } catch (e4) {} }
      A1.mode = 'chief'; CHIEF_STATE.visits = Math.max(1, CHIEF_STATE.visits);
      setZone('chiefHouse', meta.name, meta.sub);
      finishContinueUi('chief_house', tgt.x, tgt.z, tgt.yaw);
      done();
      return;
    }
    if (zoneId === 'village') {
      try { WORLD.exitToOutdoor(player.group); } catch (e5) {}
      if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.scene); } catch (e6) {} }
      A1.mode = 'outdoor'; A1.doorOpening = false;
      setZone('village', meta.name, meta.sub);
      /* 2026-12-28 — 복원 직후 여신(각성)·빛기둥(강림 전) 존재 상태를 outdoor 기준으로 다시 맞춘다 */
      try { syncGoddessWorld(); } catch (e7) {}
      finishContinueUi('village', tgt.x, tgt.z, tgt.yaw);
      done();
      return;
    }
    /* 동쪽 사냥터 · 여관 · 우물 비밀 수로 · 던전 — 씬 로드 후 단일 파이프라인(enterZoneDirect)으로 복귀 */
    applyZoneScene(zoneId).then(function (ok) {
      if (!ok) { fallbackVillage('scene_unavailable'); return; }
      enterZoneDirect(zoneId, { x: tgt.x, z: tgt.z, yaw: tgt.yaw, spawnTag: 'continue' }, { zoneName: meta.name, zoneSub: meta.sub });
      finishContinueUi(zoneId, tgt.x, tgt.z, tgt.yaw);
      done();
    }, function () { fallbackVillage('scene_error'); });
  }

  /* ------------------------------------------------------ 부트 */
  function boot() {
    try {
      var params = new URLSearchParams(location.search);
      var modeParam = (params.get('mode') || '').toLowerCase();
      BOOT_MODE = (modeParam === 'continue' || modeParam === 'new') ? modeParam : null;
      BOOT_SAVE_META.mode = BOOT_MODE;
      /* 2026-12-28 — [새로 시작하기] 초기화는 '저장본이 없을 때'만.
       *  여정을 시작한 뒤 실기기에서 페이지가 다시 로드되면(메모리 부족·크래시·탭 재열기) URL 은 여전히 ?mode=new —
       *  예전에는 이때 저장본을 지우고 오두막 침대 기상으로 되돌렸다(“초코여신 영상 끝나니 오두막 침대로 돌아가던” 원인).
       *  정상 [새로 시작하기]는 index.html startNewJourney() 가 먼저 clearAct1Save() 로 저장본을 지운 뒤 넘어온다 —
       *  그래서 여기서 저장본이 남아 있다는 건 '이미 시작한 여정의 재로드'다. 지우지 않고 그 자리를 복원한다. */
      var existingSave = null;
      try { var rsN = wired() && wired().save ? wired().save.resume() : null; if (rsN && rsN.canResume && rsN.payload) existingSave = rsN.payload; } catch (eN) {}
      if (BOOT_MODE === 'new') {
        if (existingSave) BOOT_SAVE_META.keptSave = 'existing-save';
        else clearSaveForNewStart();   /* [새로 시작하기] — 이전 기록 초기화 후 침대 기상 */
      }
      var savedHint = existingSave;
      if (!savedHint && BOOT_MODE === 'continue') {
        try { var rs0 = wired() && wired().save ? wired().save.resume() : null; if (rs0 && rs0.canResume && rs0.payload) savedHint = rs0.payload; } catch (e0) {}
      }
      var cls = (params.get('class') || (savedHint && savedHint.classId) || 'warrior').toLowerCase();
      if (!CFG.CLASSES[cls]) cls = 'warrior';
      S.classId = cls;
      /* 노을 절벽에서 고른 성별(m|f) · 이름 — URL 쿼리 그대로 오두막 실내 모험자로 시작 */
      S.gender = cleanGender(params.get('gender') || (savedHint && savedHint.gender));
      S.heroName = cleanHeroName(params.get('name') || (savedHint && savedHint.heroName));
      if (params.get('act1qa') === '1') S.qaFast = true;

      var c = CFG.CLASSES[cls];
      recalcStats();
      S.hp = S.maxHp; S.mp = S.maxMp;

      var canvas = el('a1Canvas');
      if (window.Act1Audio && window.Act1Audio.init) window.Act1Audio.init();
      WORLD.build(canvas);
      bindInput(canvas);

      /* 플레이어 캐릭터(절차적 슬림 메쉬는 폴백으로만 보관) — 2026-12-26 1탄 IMG_3625:
       *  "오두막에서 더미가 나오네" → 회색 절차 더미를 화면에 절대 보이지 않는다.
       *  실제 Mixamo 주인공이 준비될 때까지 부트 로딩 화면을 유지하고, 준비된 순간에만 침대 기상 오프닝을 연다. */
      var fig = WORLD.buildFigure({ cloth: c.cloth, cloak: c.cloth, skin: '#caa27e', trim: c.trim, gender: S.gender });
      fig.visible = false;   // 회색 절차 더미 — 오두막·오프닝에서 노출 금지
      player.group = new T.Group();
      player.group.add(fig);
      player.fig = fig; player.dummy = fig;
      WORLD.INDOOR.scene.add(player.group);
      attachWeapon();
      if (WORLD.setIndoorCamOverride) WORLD.setIndoorCamOverride(indoorCameraOverride);
      if (WORLD.setChiefMeetCam) WORLD.setChiefMeetCam(chiefMeetCamOverride);
      initHeroRig();   // 실제 3D 기사(Mixamo 17종 · viewer-apose ?v=12) 비동기 장착 — 준비되면 onHeroReady → finishBoot

      WORLD.enterIndoor(player.group);
      /* ① 침대 기상 클로즈업 시작 위치(침대 위 누운 자세) — 2026-12-27 부터는 root 강체 회전 없이
       *    rig.setWakePose(관절 델타 + 골반 위치)로 누운 자세를 만든다. 부트 로딩 동안은 그룹=누운 앵커(2.325, −0.52)·yaw 0 */
      player.x = WAKE_CH.gx[0][1]; player.z = WAKE_CH.gz[0][1]; player.yaw = 0;
      player.group.position.set(WAKE_CH.gx[0][1], 0, WAKE_CH.gz[0][1]);
      player.group.rotation.order = 'YXZ';
      player.group.rotation.set(0, 0, 0);
      A1.mode = 'indoor';

      /* 몬스터 스폰 — 2026-12-26: 마을 안전지대(지붕·하늘 위 공중부양 회색 임시 몹) 스폰 폐지.
       * 사냥터 전투 몹은 동쪽 사냥터 존 진입 시 spawnEastMobs() 가 EF SPAWNS.monsters 로 스폰한다. */

      /* HUD 표시 — 2탄 투명 UI: 좌상단 주인공 얼굴 초상화 · 우상단 상단 메뉴 5버튼(#773 컬러 아이콘) + 소리 + 미니맵 · 하단 조이스틱/썸 팬 */
      el('a1ClassName').textContent = c.name;
      el('a1WeapName').textContent = CFG.HEIRLOOM[cls][0].name;
      if (el('a1HeroName')) el('a1HeroName').textContent = S.heroName;
      if (el('a1Gender')) el('a1Gender').textContent = S.gender === 'f' ? '여성' : '남성';
      if (el('a1Emblem')) el('a1Emblem').setAttribute('aria-label', S.heroName + ' · ' + c.name);
      document.body.dataset.heroName = S.heroName;
      document.body.dataset.gender = S.gender;
      bindFlashback();
      /* 2026-12-27 — 유품 팝업 실사 아이콘 선로딩(팝업이 열리는 순간 빈 스테이지 0) */
      try { var preHeirIcon = new Image(); preHeirIcon.src = glbPath(HEIRLOOM_GLB[cls] || 'wpn-longsword') + '?v=1'; } catch (e) { /* noop */ }
      /* #80 촌장 3D 클로즈업 대사창 — 다음 대사·건너뛰기 */
      if (el('a1ChiefDlgNext')) el('a1ChiefDlgNext').addEventListener('click', function (e) { if (e) e.stopPropagation(); chiefDlgAdvance('next'); });
      if (el('a1ChiefDlgBox')) el('a1ChiefDlgBox').addEventListener('click', function (e) { if (e && e.target && e.target.closest && e.target.closest('#a1ChiefDlgSkip')) return; chiefDlgAdvance('tap'); });
      if (el('a1ChiefDlgSkip')) el('a1ChiefDlgSkip').addEventListener('click', function (e) { if (e) e.stopPropagation(); chiefDlgSkip(); });
      /* 촌장님 「아버지의 편지」 팝업 버튼(수령) — 열기 전에 바인딩 */
      if (el('letterOk')) el('letterOk').addEventListener('click', function () { closeLetterPopup(true); });
      if (el('a1LetterPop')) el('a1LetterPop').addEventListener('click', function (e) { if (e.target === el('a1LetterPop')) closeLetterPopup(true); });
      /* 2026-12-26 — 「아버지의 기본 기술서」(9시 주력 스킬 해금) · 《여신의 등불》(12시 필살기 점화) 팝업 버튼 */
      if (el('skillBookOk')) el('skillBookOk').addEventListener('click', function () { closeSkillBookPopup(true); });
      if (el('a1SkillBookPop')) el('a1SkillBookPop').addEventListener('click', function (e) { if (e.target === el('a1SkillBookPop')) closeSkillBookPopup(true); });
      if (el('orderOk')) el('orderOk').addEventListener('click', function () { closeOrderPopup(); });
      if (el('a1OrderPop')) el('a1OrderPop').addEventListener('click', function (e) { if (e.target === el('a1OrderPop')) closeOrderPopup(); });
      if (el('relicOk')) el('relicOk').addEventListener('click', function () { closeRelicPopup(); });
      if (el('a1RelicPop')) el('a1RelicPop').addEventListener('click', function (e) { if (e.target === el('a1RelicPop')) closeRelicPopup(); });
      bindOpeningReplay();   /* #73 — 오프닝 다시 보기 오버레이 버튼 */
      /* 직업별 강공격 스킬 아이콘 */
      var heavyIco = { warrior: 'flame', mage: 'flame', rogue: 'daggers', ranger: 'bow' }[cls] || 'flame';
      var hv = el('tHeavy');
      if (hv) {
        var hi = hv.querySelector('[data-ico]');
        if (hi) hi.setAttribute('data-ico', heavyIco);
      }
      /* 정적 HTML 의 data-ico 자리들(동전·회피·공격·상호작용·강화·소리)에 SVG 실루엣 주입 */
      Array.prototype.forEach.call(document.querySelectorAll('[data-ico]'), function (node) {
        node.innerHTML = icoSvg(node.getAttribute('data-ico'));
      });
      var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
      TOUCH_UI = !!isTouch;
      document.body.classList.toggle('a1-touch', isTouch);
      /* 2탄 — 초상화 + PR #773 컬러 상단 메뉴 아이콘 + PR #770 직위 레벨 뱃지 */
      hydrateHdUi();
      setHeroPortrait();
      el('a1Zone').classList.remove('a1-hidden');
      /* HUD v3(PR #806) — 초상화·미니맵 페인터·레이아웃·상태를 mountHudV3 인스턴스(A1Hud)로 일원화 */
      var h0 = hudApi();
      if (h0) { h0.setMinimapPainter(paintMinimap); h0.setPortrait('./assets/portraits/act1-hero-' + S.classId + '-' + (S.gender === 'f' ? 'f' : 'm') + '.jpg'); if (h0.setSkillIcons) h0.setSkillIcons(CLASS_SKILL_ICONS[S.classId] || CLASS_SKILL_ICONS.warrior); pushSkillInfo(true); }
      /* 탐험 퀵슬롯(4번칸) = 주인공 개인 귀환 포탈(PR #821) — 푸른 차원 균열 문양 */
      if (h0 && h0.setSlots) {
        /* 탐험 퀵슬롯 4·5번 — 2026-12-28:
         *  4번 = 주인공 개인 귀환 포탈 → #59 전용 푸른 소용돌이 포탈 아이콘(assets/skills/portal_return.png)
         *  5번 = 군마 호루라기(소환·탑승·하차) → 야생 군마(b20-wild-dappled-horse.png) */
        var portalIco = '<img class="hv3-slot__img" src="./assets/skills/portal_return.png" alt="" aria-hidden="true" draggable="false">';
        var whistleIco = '<img class="hv3-slot__img" src="./assets/icons/glb/b20-wild-dappled-horse.png" alt="" aria-hidden="true" draggable="false">';
        var sl = []; for (var si = 0; si < 8; si++) sl.push(null);
        sl[4] = { icon: portalIco, count: '' };
        sl[5] = { icon: whistleIco, count: '' };   /* 탐험 슬롯 5번 — 군마 호루라기(소환·탑승·하차) PR #843-3 */
        h0.setSlots(sl);
      }

      /* #18·#58·#60 동행 강아지 · 숨은 비밀상자 · 심플 요리 모듈 초기화 (act1_dog_kitchen.js — initSave 보다 먼저) */
      (function initDogKitchen() {
        var dk = dogKit(); if (!dk || !dk.init) return;
        try {
          dk.init({
            THREE: T,
            getScene: function () { return WORLD.scene; },
            groundY: function (x, z) { return (A1.mode === 'outdoor' || isNewZoneMode(A1.mode)) ? WORLD.groundY(x, z) : 0; },
            getBounds: function () { return zoneBoundsNow(); },
            getPlayer: function () { return player; },
            getS: function () { return S; },
            getMode: function () { return A1.mode; },
            getZoneId: function () { return EXT.zoneId; },
            getCampfire: function () { return WORLD.campfirePos || { x: 1.45, z: 0.75 }; },
            isBusy: function () {
              try {
                if (WAKE.active || CHEST_CINE.active || FLASH.active || A1.bagOpen || LETTER_POP.open || NPC_TALK.open || SKILLBOOK_POP.open || RELIC_POP.open || NOTE_POP.open || S.dead) return true;
                var c0 = (window.ACT1_HOOKS && window.ACT1_HOOKS.cinemaState) ? window.ACT1_HOOKS.cinemaState() : null;
                if (c0 && c0.active) return true;
                var pop = el('a1ItemPop'); if (pop && !pop.classList.contains('a1-hidden')) return true;
              } catch (e) {}
              return false;
            },
            toast: toast, sfx: sfx, floatText: dmgNumber, autosave: autosave, recalc: recalcStats,
            grantGear: function (id) { var it = cloneCatalog(id); return it ? grantGear(it) : null; },
            /* #57 (2026-12-28) — 숨은 비밀상자 보상 = 상자 등급 = 장비 등급 (DROP_BALANCE.secretChest 단일 표 조회) */
            pickGearForRarity: function (rk, rng) { return pickGearForRarity(rk, rng); },
            gearInfo: function (id) { var it = CATALOG_BY_ID[id]; return it ? { id: it.id, name: it.name, rarity: rarityKey(it.rarity), glb: it.glb || null } : null; },
            gainExp: gainExp, spawnDrop: spawnDrop,
            updateHud: function () { A1.updateHud(); },
            refreshBag: function () { if (A1.bagOpen) renderBag(); },
            hud: hudApi
          });
        } catch (e) { A1._dogKitError = String(e && e.stack || e); }
      })();

      layoutHud();
      A1.updateHud();
      renderQuests();
      drawMinimap();
      checkLayout();
      setZone('cabin', '외진 오두막', '아버지가 남긴 집 — 등불 하나가 켜져 있다');
      /* 2026-12-26 1막 본편 개통 — 단일 월드 라우터(act1_world_router.js) 부트 + 마을 촌장님.glb 준비 */
      ensureRouter();
      /* #65 이동 포탈(웨이포인트) 모듈·UI 미리 준비 — 첫 발걸음에 깨어나는 연출이 바로 뜨게 */
      ensureWaypointUI();
      loadWaypointMod();
      try { window.addEventListener('resize', function () { resizeZone3D(); }); } catch (e) {}
      if (WORLD.village && WORLD.village.town) ensureChiefNpc();

      /* PR #844 #4 자동 저장 · 이어하기 — 저장본이 있으면(직업 동일) 부트 직후 복원 */
      initSave();
      /* #54 — 부트 직후 여신/빛기둥 존재 상태를 스토리 기준(잠김 → 비노출 · 잠든 성소)으로 맞춘다 */
      syncGoddessWorld();
      /* 2026-12-26 1탄 — 실제 Mixamo 주인공이 준비될 때까지 부트 화면을 유지하고, 준비되면 부드럽게 페이드아웃하며 침대 기상 오프닝 */
      beginBootWait();
      requestAnimationFrame(loop);
    } catch (e) {
      A1._bootError = String(e && (e.stack || e.message) || e);
      var bc = document.querySelector('#a1Boot .boot-card b');
      if (bc) bc.textContent = '시작 실패: ' + A1._bootError;
    }
  }

  /* ── 2026-12-26 1탄(IMG_3625) — 부트 로딩 보호: 회색 더미 대신 부트 화면 → 실제 Mixamo 주인공이 ready 인 순간만 오프닝 시작 ── */
  var BOOTWAIT = { active: false, timer: 0, t0: 0, done: false, reason: null, errShown: false };
  function hideBootScreen() {
    var boot = el('a1Boot');
    if (boot) {
      boot.classList.add('is-leaving');
      setTimeout(function () { boot.classList.add('a1-hidden'); boot.classList.remove('is-leaving'); }, 480);
    }
  }
  function finishBoot(reason) {
    if (BOOTWAIT.done) return;
    BOOTWAIT.done = true; BOOTWAIT.active = false; BOOTWAIT.reason = reason || 'hero-ready';
    clearInterval(BOOTWAIT.timer); BOOTWAIT.timer = 0;
    A1.booted = true;
    A1.bootReadyAt = nowMs();
    /* 2026-12-28 — 이어하기 복원 조건: mode=continue 뿐 아니라, 저장본에 마지막 위치(location)가 남아 있으면
     *  어떤 URL 로 다시 부팅됐든(?mode=new 재로드 · 링크 직접 열기 포함) 오두막 침대 기상 대신 그 자리로 복원한다.
     *  저장본이 없는 첫 여정(여정 시작하기 → 오프닝 트레일러 → 오두막)만 기존처럼 침대 기상으로 시작한다. */
    if (SAVE_UI.resumed && saveLocationRestorable()) {
      /* #67 이어하기 — 저장 위치 복귀가 끝날 때까지 부트 화면을 유지한 뒤 HUD 표시 */
      if (!BOOT_SAVE_META.reason) BOOT_SAVE_META.reason = (BOOT_MODE === 'continue') ? 'continue' : 'saved-location';
      var subEl = document.querySelector('#a1Boot .boot-card span');
      if (subEl) subEl.textContent = '저장된 여정을 불러오는 중…';
      BOOT_SAVE_META.active = true;
      restoreContinueJourney(function () {
        BOOT_SAVE_META.active = false;
        hideBootScreen();
      });
      return;
    }
    hideBootScreen();
    startWakeOpening();
    try { preloadKick(); } catch (e) { /* #49 — 오두막 단계에서 마을 준비 시작 */ }
  }
  A1.bootWait = function () { return { done: BOOTWAIT.done, reason: BOOTWAIT.reason, errShown: BOOTWAIT.errShown, heroReady: !!(player.heroRig && player.heroRig.ready) }; };
  function beginBootWait() {
    BOOTWAIT.active = true; BOOTWAIT.t0 = nowMs(); BOOTWAIT.errShown = false;
    var sub = document.querySelector('#a1Boot .boot-card span');
    var retry = el('a1BootRetry');
    if (retry) retry.addEventListener('click', function () {
      if (player.heroRig && player.heroRig.retryLoad) {
        BOOTWAIT.errShown = false; A1._heroLoadError = null;
        if (sub) sub.textContent = '주인공을 불러오는 중…';
        retry.classList.add('a1-hidden');
        player.heroRig.retryLoad();
      }
    });
    if (sub) sub.textContent = '주인공을 불러오는 중…';
    clearInterval(BOOTWAIT.timer);
    BOOTWAIT.timer = setInterval(function () {
      if (BOOTWAIT.done) return;
      var rig = player.heroRig;
      if (rig && rig.ready) { finishBoot('hero-ready'); return; }
      if (!rig) { if (nowMs() - BOOTWAIT.t0 > 1500) finishBoot('no-rig'); return; }
      var st = rig.state ? rig.state() : null;
      var elapsed = nowMs() - BOOTWAIT.t0;
      if (st && !st.loading && rig.error) {
        BOOTWAIT.errShown = true; A1._heroLoadError = rig.error;
        if (sub) sub.textContent = '주인공을 불러오지 못했습니다 — 다시 시도해 주세요';
        if (retry) retry.classList.remove('a1-hidden');
        return;
      }
      if (elapsed > 35000) {
        BOOTWAIT.errShown = true;
        if (sub) sub.textContent = '로딩이 오래 걸립니다 — 다시 시도해 주세요';
        if (retry) retry.classList.remove('a1-hidden');
        return;
      }
      if (sub && elapsed > 4000) sub.textContent = '주인공을 불러오는 중… (' + Math.round(elapsed / 1000) + '초)';
    }, 120);
  }

  function start() {
    if (window.Act1World && window.Act1Config && window.THREE) boot();
    else setTimeout(start, 60);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
