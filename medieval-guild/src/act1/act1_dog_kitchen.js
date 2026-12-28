/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_dog_kitchen.js
 *   #18 동행 강아지 (3종 선택 · 급여/포만감 · 친밀도 Lv.1~5 · 탐지)
 *   #58 숨은 비밀상자 (동쪽 사냥터 4 + 던전 3종 3 · 던전이 필드보다 높은 등급)
 *   #60 심플 요리 (레시피 4종 1터치 제작 · HP 회복/버프 · 강아지 급여 공용)
 *   #82 4족 관절 리깅 달리기 (20본 SkinnedMesh · idle/run/sniff · AnimationMixer) + 첫 만남 모달 겹침 방지
 *
 *  · classic script — act1_combat.js 보다 먼저 로드. window.Act1DogKitchen 으로 노출.
 *  · act1_combat.js 는 dogKit() 헬퍼로 init/update/zoneTarget/indoorTarget/serialize/restore/... 만 호출.
 *  · 저장: saveSnapshot().dogKitchen / 재료는 S.mats (rawMeat · herb · mushroom) 확장.
 *  · 3D: WORLD.scene (r147) — WORLD.scene 은 마을·사냥터·던전·여관·수로 공용 레이어.
 *        오두막·촌장집(indoor/chief)은 별도 씬이라 강아지는 문 밖에서 기다리는 것으로 숨긴다.
 *  · 외부 URL 0 · OS 이모지 0 (모든 아이콘 인라인 SVG 또는 기존 PNG) · 100% 한글.
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1DogKitchen) return;

  var MODULE_ID = 'act1_dog_kitchen', MODULE_VERSION = '1.1.0';

  /* ──────────────────────────────────────────────────────────────────────
   * 상태
   * ────────────────────────────────────────────────────────────────────── */
  var FULL_MAX = 100;
  var FULL_DECAY_PER_SEC = 1 / 8;      /* 8초마다 1 — 100 → 0 약 13분 (지속 순환용) */
  var PET_COOLDOWN_MS = 8000;
  var FEED_XP = 12, PET_XP = 4, DISCOVER_XP = 15;
  var CHEST_INTERACT_R = 2.35;

  var ST = null;
  function freshState() {
    return {
      dog: { adopted: false, type: null, name: '', level: 1, xp: 0, fullness: FULL_MAX, petAt: 0, adoptedAt: 0 },
      dishes: { grilled_meat: 0, herb_soup: 0, vegetable_bread: 0, hearty_stew: 0 },
      discovered: {}, opened: {},
      buff: null,
      meetDismissed: false,
      stats: { fed: 0, pets: 0, crafts: 0, eaten: 0, opened: 0, discoveries: 0, levelUps: 0 }
    };
  }

  /* ── 동행 강아지 3종 (기존 저장소 .glb 활용) ── */
  var DOGS = {
    bau:   { id: 'bau',   name: '바우', kind: '마을 강아지', glb: './assets/models/batch16/b16-ani-village-dog-sf3d.glb', icon: './assets/icons/glb/b16-ani-village-dog.png', h: 0.84, blurb: '사람 냄새를 잘 안다 — 모닥불 곁을 좋아한다', coat: '#8a4b2a' },
    raon:  { id: 'raon',  name: '라온', kind: '목동개',     glb: './assets/models/batch24/b24-dog-shepherd-sf3d.glb', icon: './assets/icons/glb/b24-dog-shepherd.png', h: 0.98, blurb: '넓은 들판에서 길을 잃지 않는다', coat: '#6a5640' },
    kongi: { id: 'kongi', name: '콩이', kind: '테리어',     glb: './assets/models/batch24/b24-dog-terrier-sf3d.glb', icon: './assets/icons/glb/b24-dog-terrier.png', h: 0.62, blurb: '작고 날래다 — 구석진 곳을 잘 뒤진다', coat: '#c9bda6' }
  };
  var DOG_ORDER = ['bau', 'raon', 'kongi'];

  /* ── 친밀도 Lv.1~5 — 오를수록 탐지 범위↑ · 감지 등급↑ (전투 레벨 없음) ── */
  var LEVELS = [
    { lv: 1, xp: 0,   radius: 7,  maxGrade: 2, title: '새끼 탐지견', note: '일반·고급 상자' },
    { lv: 2, xp: 30,  radius: 9,  maxGrade: 2, title: '길잡이',     note: '탐지 범위 9m' },
    { lv: 3, xp: 80,  radius: 11, maxGrade: 3, title: '냄새 탐지견', note: '희귀 상자 감지' },
    { lv: 4, xp: 150, radius: 13, maxGrade: 5, title: '보물 사냥꾼', note: '영웅·세트 상자 감지' },
    { lv: 5, xp: 240, radius: 16, maxGrade: 6, title: '전설의 탐지견', note: '전설 상자 감지' }
  ];
  function levelInfo(lv) { var n = Math.max(1, Math.min(5, lv | 0)); return LEVELS[n - 1]; }
  function nextLevelInfo(lv) { return lv >= 5 ? null : LEVELS[lv]; }

  /* ── 비밀상자 등급 (1 일반 · 2 고급 · 3 희귀 · 4 영웅 · 5 세트 · 6 전설) ── */
  var GRADES = {
    1: { key: 'common',    name: '일반', color: '#d9d2bf', beam: 0xd9d2bf, beamH: 1.15, beamO: 0.22, beamR: 0.07 },
    2: { key: 'uncommon',  name: '고급', color: '#7fd27a', beam: 0x77c96f, beamH: 1.35, beamO: 0.26, beamR: 0.08 },
    3: { key: 'rare',      name: '희귀', color: '#6fb0ff', beam: 0x5f9dff, beamH: 1.9,  beamO: 0.32, beamR: 0.085 },
    4: { key: 'epic',      name: '영웅', color: '#b98cff', beam: 0xa070ff, beamH: 2.1,  beamO: 0.34, beamR: 0.095 },
    5: { key: 'set',       name: '세트', color: '#4fd796', beam: 0x3fd08a, beamH: 2.2,  beamO: 0.34, beamR: 0.095 },
    6: { key: 'legendary', name: '전설', color: '#f2c652', beam: 0xf2c652, beamH: 2.7,  beamO: 0.38, beamR: 0.12 }
  };

  /* ── 숨은 비밀상자 배치 — 동쪽 사냥터(1 일반 + 3 고급) · 던전 3종(희귀·영웅·전설 = 필드보다 높은 등급) ── */
  var CHESTS = [
    { id: 'east_meadow_dew',   zone: 'east',           x: 14.0,  z: -5.6,  grade: 1, name: '초원 덤불 속 비밀상자',   hint: '동쪽 사냥터 · 초원 입구 남쪽 덤불 뒤' },
    { id: 'east_pine_hollow',  zone: 'east',           x: 58.0,  z: 10.5,  grade: 2, name: '소나무 숲 비밀상자',     hint: '동쪽 사냥터 · 소나무 숲 언덕 남쪽 바위 곁' },
    { id: 'east_pine_north',   zone: 'east',           x: 82.0,  z: -10.0, grade: 2, name: '이끼 바위 비밀상자',     hint: '동쪽 사냥터 · 소나무 숲 언덕 북쪽 이끼 바위 그늘' },
    { id: 'east_watch_rubble', zone: 'east',           x: 101.0, z: -13.5, grade: 2, name: '망루 폐허 비밀상자',     hint: '동쪽 사냥터 · 낡은 망루 폐허 북서쪽 돌무더기' },
    /* 2026-12-28 — 1→2막 연결 가도 2필드 숨은 비밀상자 (노을 가도 1 · 성문 언덕길 1) */
    { id: 'sunset_road_cache', zone: 'sunset_road',    x: 56.0,  z: -5.83, grade: 2, name: '노을 가도 바위 그늘 비밀상자', hint: '노을 가도 · 중간 이정표 북쪽 바위 그늘' },
    { id: 'gate_hill_cache',   zone: 'gate_hill_road', x: 112.0, z: -8.32, grade: 3, name: '성문 언덕 바위 그늘 비밀상자', hint: '성문 언덕길 · 붉은 화로대 북쪽 바위 그늘' },
    { id: 'dg_wolf_cache',     zone: 'dungeon_wolf',   x: 5.4,   z: -6.6,  grade: 3, name: '늑대 굴 희귀 보물상자',  hint: '버려진 늑대 굴 그늘진 갈림길' },
    { id: 'dg_ore_cache',      zone: 'dungeon_ore',    x: 3.2,   z: -14.2, grade: 4, name: '광맥 굴 영웅 보물상자',   hint: '숨겨진 광맥 굴 버려진 채굴지' },
    { id: 'dg_crypt_cache',    zone: 'dungeon_crypt',  x: -13.0, z: 7.0,   grade: 6, name: '지하 묘지 전설 보물상자', hint: '잊혀진 지하 묘지 서쪽 우묵한 곳' }
  ];
  var CHEST_BY_ID = {};
  CHESTS.forEach(function (c) { CHEST_BY_ID[c.id] = c; });

  /* ── 재료 (S.mats 확장 — CFG.MATERIALS 에도 등록) ── */
  var ING = {
    rawMeat:  { id: 'rawMeat',  name: '생고기',   svg: 'meat',           img: null, dogFull: 15, dogXp: 10, color: '#b8473c' },
    herb:     { id: 'herb',     name: '야생 허브', svg: null,             img: './assets/icons/glb/b19-det-herb-bundle.png', dogFull: 8, dogXp: 8, color: '#7fae5a' },
    mushroom: { id: 'mushroom', name: '들버섯',   svg: 'mushroom',       img: null, dogFull: 12, dogXp: 9, color: '#8a5230' }
  };
  var ING_ORDER = ['rawMeat', 'herb', 'mushroom'];

  /* ── #60 심플 요리 — 레시피 4종 (재료 1~2개 · 1터치 제작) ── */
  var RECIPES = [
    { id: 'grilled_meat', name: '구운 고기', ing: { rawMeat: 1 }, img: './assets/icons/glb/con-food-steak.png', svg: null,
      hpPct: 0.40, mpPct: 0, buff: { atkPct: 0.12, defPct: 0, speedPct: 0, durMs: 300000 }, dogFull: 35,
      eff: 'HP 40% 회복 · 5분간 공격력 +12%' },
    { id: 'herb_soup', name: '허브 수프', ing: { herb: 1, mushroom: 1 }, img: null, svg: 'soup',
      hpPct: 0.25, mpPct: 0.30, buff: { atkPct: 0, defPct: 0.15, speedPct: 0, durMs: 300000 }, dogFull: 30,
      eff: 'HP 25% · MP 30% 회복 · 5분간 방어력 +15%' },
    { id: 'vegetable_bread', name: '야채 빵', ing: { mushroom: 2 }, img: './assets/icons/glb/con-food-bread.png', svg: null,
      hpPct: 0.20, mpPct: 0, buff: { atkPct: 0, defPct: 0, speedPct: 0.10, durMs: 300000 }, dogFull: 25,
      eff: 'HP 20% 회복 · 5분간 이동 속도 +10%' },
    { id: 'hearty_stew', name: '든든한 스튜', ing: { rawMeat: 1, herb: 1 }, img: './assets/icons/glb/b19-det-bread-cheese-board.png', svg: null,
      hpPct: 0.50, mpPct: 0.50, buff: { atkPct: 0.10, defPct: 0.10, speedPct: 0, durMs: 600000 }, dogFull: 50,
      eff: 'HP·MP 50% 회복 · 10분간 공격력 +10% · 방어력 +10%' }
  ];
  var RECIPE_BY_ID = {};
  RECIPES.forEach(function (r) { RECIPE_BY_ID[r.id] = r; });

  /* ── 보상 (등급별 — 던전이 필드보다 한 단계 높게 연동) ── */
  var MAT_NAMES = { rustIron: '녹슨 철조각', roughLeather: '거친 가죽', rawMeat: '생고기', herb: '야생 허브', mushroom: '들버섯', steelIngot: '강철 주괴', blueCrystal: '푸른 마석' };
  /* #57 (2026-12-28) — 숨은 비밀상자 장비 보상 = 상자 등급 = 장비 등급 (DROP_BALANCE.secretChest 단일 표를 H.pickGearForRarity 로 조회)
   *  · 1 일반 → common · 2 고급 → uncommon · 3 희귀 → rare · 4 영웅 → epic · 5 세트 → set · 6 전설 → legendary
   *  · 폴백(구버전 훅): 기존 고정 3종(r_plate_cuirass·s_chainmail·l_lantern_amulet) */
  var GRADE_GEAR_KEY = { 1: 'common', 2: 'uncommon', 3: 'rare', 4: 'epic', 5: 'set', 6: 'legendary' };
  var GEAR_FALLBACK = { 3: 'r_plate_cuirass', 4: 's_chainmail', 6: 'l_lantern_amulet' };
  function gearNameOf(id) { var g = (H && H.gearInfo) ? H.gearInfo(id) : null; return (g && g.name) || id; }
  function rollChestGear(grade) {
    var rk = GRADE_GEAR_KEY[grade] || 'common';
    var id = (H && H.pickGearForRarity) ? H.pickGearForRarity(rk) : null;
    return id || GEAR_FALLBACK[grade] || null;
  }
  function rollReward(chest) {
    var g = chest.grade, r = { gold: 0, mats: {}, potions: {}, gear: null, xp: 0 };
    function rr(a, b) { return Math.round(a + Math.random() * (b - a)); }
    if (g === 1) { r.gold = rr(28, 40); r.mats = { rawMeat: 1 }; r.xp = 35; }
    else if (g === 2) { r.gold = rr(60, 85); r.mats = { herb: 1, mushroom: 1, rawMeat: 1 }; r.potions = { hp: 1 }; r.xp = 70; }
    else if (g === 3) { r.gold = rr(140, 170); r.mats = { herb: 2, mushroom: 2, rustIron: 2 }; r.potions = { hp: 1, mp: 1 }; r.xp = 150; }
    else if (g === 4) { r.gold = rr(240, 290); r.mats = { herb: 3, mushroom: 3, rawMeat: 2, roughLeather: 3 }; r.potions = { hp: 2, mp: 1 }; r.xp = 260; }
    else { r.gold = rr(450, 520); r.mats = { herb: 4, mushroom: 4, rawMeat: 3, steelIngot: 2 }; r.potions = { hp: 2, mp: 2 }; r.xp = 420; }
    r.gear = rollChestGear(g);
    return r;
  }
  function rewardLines(r) {
    var out = [r.gold + ' G'];
    Object.keys(r.mats).forEach(function (k) { out.push((MAT_NAMES[k] || k) + ' ×' + r.mats[k]); });
    Object.keys(r.potions).forEach(function (k) { out.push((k === 'hp' ? 'HP 물약' : 'MP 물약') + ' ×' + r.potions[k]); });
    if (r.gear) out.push(gearNameOf(r.gear) + ' 1종');
    return out;
  }

  /* ──────────────────────────────────────────────────────────────────────
   * 인라인 SVG 아이콘 (OS 이모지 0)
   * ────────────────────────────────────────────────────────────────────── */
  var SVG = {
    paw: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><ellipse cx="6.2" cy="9.6" rx="2" ry="2.7" transform="rotate(-18 6.2 9.6)"/><ellipse cx="10.4" cy="6.2" rx="2" ry="2.8" transform="rotate(-6 10.4 6.2)"/><ellipse cx="14.8" cy="6.6" rx="2" ry="2.8" transform="rotate(8 14.8 6.6)"/><ellipse cx="18.8" cy="10.2" rx="1.9" ry="2.6" transform="rotate(20 18.8 10.2)"/><path d="M12.4 12.4c2.9 0 5.6 1.8 5.6 4.6 0 2.3-1.9 3.6-4 3.6-1 0-1.4-.4-2.2-.4s-1.2.4-2.2.4c-2.1 0-4-1.3-4-3.6 0-2.8 3.9-4.6 6.8-4.6z"/></svg>',
    chest: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 10.2c0-3 2.4-5.2 8.4-5.2s8.4 2.2 8.4 5.2v7.6a1.4 1.4 0 0 1-1.4 1.4H5a1.4 1.4 0 0 1-1.4-1.4z" fill="#8a5a2c" stroke="#f2dca6" stroke-width="1.4"/><path d="M3.6 10.2h16.8" stroke="#f2dca6" stroke-width="1.4"/><path d="M9.6 10.2v3.6h4.8v-3.6" fill="none" stroke="#f2dca6" stroke-width="1.4"/><circle cx="12" cy="13.4" r="1.1" fill="#f6dca0"/></svg>',
    flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.4 2.6c1.2 3.1 4.6 5 4.6 9.6 0 4.3-2.6 7.2-5.2 7.2s-5.2-2.4-5.2-6c0-1.9.9-3.4 2-4.6.2 1.6 1 2.7 2 3 .1-3.6 1.2-6.6 1.8-9.2z" fill="#f29a3c" stroke="#5a2410" stroke-width="1.1"/><path d="M12 11.4c.7 1.5 2 2.5 2 4.3 0 1.7-1 2.8-2 2.8s-2-1-2-2.4c0-2.1 1.4-3.1 2-4.7z" fill="#ffe08a"/></svg>',
    soup: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="42" rx="15" ry="3" fill="#000" opacity=".35"/><path d="M8 24h32c0 8-6.5 14-16 14S8 32 8 24z" fill="#7a4a2a" stroke="#1a0f08" stroke-width="1.5"/><ellipse cx="24" cy="24" rx="16" ry="4.2" fill="#6fae55" stroke="#1a0f08" stroke-width="1.4"/><ellipse cx="18" cy="23.4" rx="3" ry="1" fill="#d8e8a8" opacity=".75"/><ellipse cx="28" cy="24.6" rx="2.4" ry=".9" fill="#e8c86a" opacity=".8"/><g fill="none" stroke="#f2e2c0" stroke-width="1.5" stroke-linecap="round" opacity=".75"><path d="M18 17c-1.6-2 .8-3.4-.6-5.4"/><path d="M24 15.6c-1.6-2 .8-3.4-.6-5.4"/><path d="M30 17c-1.6-2 .8-3.4-.6-5.4"/></g></svg>',
    meat: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="40" rx="15" ry="3" fill="#000" opacity=".3"/><path d="M9 24c1-8 8-13 16-13 8 0 14 5 14 12 0 7-6 12-14 12-8 0-17-4-16-11z" fill="#b8473c" stroke="#3a1410" stroke-width="1.6"/><path d="M14 23c2-5 7-8 12-8 5 0 9 3 10 7-3-3-7-4-11-4-4 0-8 2-11 5z" fill="#e58a7a" opacity=".85"/><path d="M29 27c2-1 5-1.4 7-.6" stroke="#f2d7c4" stroke-width="2.4" stroke-linecap="round" fill="none"/><circle cx="36.5" cy="26" r="1.8" fill="#f2e6d8"/></svg>',
    mushroom: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="41" rx="13" ry="2.8" fill="#000" opacity=".3"/><path d="M19 30h10l1 9c0 1.4-2.6 2-6 2s-6-.6-6-2z" fill="#e8d8b8" stroke="#2a1c10" stroke-width="1.5"/><path d="M8 27c0-9 7-16 16-16s16 7 16 16c0 2-3.6 3-16 3S8 29 8 27z" fill="#8a5230" stroke="#2a1c10" stroke-width="1.6"/><ellipse cx="17" cy="19.5" rx="2.6" ry="1.8" fill="#f0e2c6" opacity=".9"/><ellipse cx="29" cy="17.6" rx="2.2" ry="1.5" fill="#f0e2c6" opacity=".9"/><ellipse cx="33" cy="23.6" rx="1.8" ry="1.2" fill="#f0e2c6" opacity=".85"/></svg>'
  };
  function iconMarkup(o, sizeCls) {
    if (!o) return '';
    var cls = sizeCls || '';
    if (o.img) return '<img class="' + cls + '" src="' + o.img + '" alt="" aria-hidden="true" draggable="false">';
    var s = SVG[o.svg] || '';
    return s ? '<span class="' + cls + ' dk-svg-wrap" style="display:inline-flex;align-items:center;justify-content:center;">' + s + '</span>' : '';
  }
  function recipeIcon(r) { return r.img ? { img: r.img } : { svg: r.svg }; }
  function ingIcon(id) { var i = ING[id]; return i ? { img: i.img, svg: i.svg } : null; }

  /* ──────────────────────────────────────────────────────────────────────
   * 런타임(모듈 내부)
   * ────────────────────────────────────────────────────────────────────── */
  var H = null;                  /* hooks (act1_combat.js 가 init 로 전달) */
  var inited = false, qaAttached = false;
  var dom = {};                  /* DOM 레퍼런스 */
  var lastSlotSig = '';
  var lastZoneKey = null;
  var dogGrp = null, dogGlb = null, dogProc = null, dogShadow = null;
  var dogLoadedType = null, dogGlbState = {};   /* type → 'loading' | THREE.Object3D | 'err' */
  var dogPos = { x: 0, z: 0, yaw: 0, phase: 0, moving: false, visible: false };
  var dogRig = null, dogRigCache = {}, dogAnimName = null, dogRunTimeScale = 1.1;
  var MEET_SAFE_MS = 450, meetSafeSince = 0, lastMeetBlock = null;
  var dogDetect = { chest: null, until: 0 };
  var chestRecs = {};            /* id → { grp, proc, glb, glbState, pillar, ring, light, t, opened, baseY, procOpen } */
  var chestGlbCache = {};        /* url → 'loading' | Object3D | 'err' */
  var cookOpen = false, cookSpot = null;
  var meetOpen = false, meetPick = 'bau';
  var HINTED = {};               /* 런타임 1회 안내 플래그 (저장 안 함) */
  var panelOpen = false;
  var lastUI = 0;
  var barkT = 0;

  /* ── 좌표 유틸 ── */
  function d2(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

  /* ── 현재 존 키 ('village' | 'east' | 'inn' | 'well' | 'dungeon_wolf' ... | 'cabin' | 'chief') ── */
  function zoneKeyNow(mode, zoneId) {
    if (mode === 'indoor') return 'cabin';
    if (mode === 'chief') return 'chief';
    if (mode === 'outdoor') return 'village';
    if (mode === 'east') return 'east';
    if (mode === 'road') return zoneId || 'sunset_road';   /* 2026-12-28 — 노을 가도 · 성문 언덕길 */
    if (mode === 'inn') return 'inn';
    if (mode === 'well') return 'well';
    if (mode === 'dungeon') return zoneId || 'dungeon_wolf';
    return mode || 'village';
  }
  function isDogZone(mode) { return mode === 'outdoor' || mode === 'east' || mode === 'road' || mode === 'inn' || mode === 'well' || mode === 'dungeon'; }

  /* ── 강아지 Lv/XP ── */
  function dogAddXp(n, why) {
    var d = ST.dog; if (!d.adopted) return;
    d.xp += n;
    var info = levelInfo(d.level), nxt = nextLevelInfo(d.level);
    while (nxt && d.xp >= nxt.xp && d.level < 5) {
      d.level++;
      ST.stats.levelUps++;
      info = levelInfo(d.level);
      H.toast(SVG.paw + ' <b>' + esc(d.name) + '</b> 친밀도 Lv.' + d.level + ' — ' + info.title + ' · 탐지 ' + info.radius + 'm · ' + info.note);
      H.sfx('level');
      if (dogGrp) H.floatText(dogPos.x, H.groundY(dogPos.x, dogPos.z) + 1.25, dogPos.z, '친밀도 Lv.' + d.level, 'gold');
      nxt = nextLevelInfo(d.level);
    }
    refreshUI(true);
  }

  /* ── 음식/재료 개수 ── */
  function dishCount(id) { return (ST.dishes[id] | 0); }
  function ingCount(id) { var S = H.getS(); return (S.mats && (S.mats[id] | 0)) || 0; }
  function foodFullOf(id) {
    if (RECIPE_BY_ID[id]) return RECIPE_BY_ID[id].dogFull;
    if (ING[id]) return ING[id].dogFull;
    return 0;
  }
  function foodNameOf(id) {
    if (RECIPE_BY_ID[id]) return RECIPE_BY_ID[id].name;
    if (ING[id]) return ING[id].name;
    return id;
  }

  /* ── 친밀도·포만감 UI 렌더 ── */
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var foodsSig = '';
  var cookRowsSig = '';
  var cookIngSig = '';

  /** UI 일괄 갱신 — 퀵슬롯·배지·패널·요리창 */
  function refreshUI(force) {
    refreshSlots(!!force);
    renderBadge();
    if (panelOpen) renderDogPanel();
    if (cookOpen) renderCook();
  }

  function renderBadge() {
    if (!dom.badge) return;
    var d = ST.dog;
    if (!d.adopted) {
      if (!dom.badge.classList.contains('dk-hidden')) { dom.badge.classList.add('dk-hidden'); notifyHudBadgeChange(); }
      return;
    }
    var _wasHidden = dom.badge.classList.contains('dk-hidden');
    dom.badge.classList.remove('dk-hidden');
    if (_wasHidden) { layoutBadge(); notifyHudBadgeChange(); }   /* 2026-12-28 — 배지가 처음 보일 때 HUD 가호 링도 오른쪽으로 비켜 앉게 */
    var info = levelInfo(d.level);
    var frac = clamp(d.fullness / FULL_MAX, 0, 1);
    var C = 131.95;
    if (dom.badgeArc) dom.badgeArc.style.strokeDashoffset = String((C * (1 - frac)).toFixed(2));
    if (dom.badgePic && dom.badgePic.getAttribute('data-type') !== d.type) {
      dom.badgePic.setAttribute('data-type', d.type);
      dom.badgePic.innerHTML = '<img src="' + (DOGS[d.type] ? DOGS[d.type].icon : '') + '" alt="" draggable="false">';
    }
    dom.badge.classList.toggle('is-hungry', d.fullness <= 0);
    dom.badge.classList.toggle('is-open', panelOpen);
    var hungry = d.fullness <= 0;
    var label = '동행 강아지 ' + d.name + ' · 친밀도 Lv.' + d.level + ' · 포만감 ' + Math.round(d.fullness) + '/' + FULL_MAX + (hungry ? ' (배고픔 — 탐지 정지)' : ' · 탐지 ' + info.radius + 'm');
    dom.badge.setAttribute('aria-label', label);
    dom.badge.setAttribute('title', label);
  }

  function renderDogPanel() {
    if (!dom.panel) return;
    var d = ST.dog;
    if (!d.adopted || !panelOpen) { dom.panel.classList.add('dk-hidden'); return; }
    dom.panel.classList.remove('dk-hidden');
    var def = DOGS[d.type] || DOGS.bau;
    var info = levelInfo(d.level), nxt = nextLevelInfo(d.level);
    if (dom.dogImg) { dom.dogImg.src = def.icon; dom.dogImg.alt = d.name; }
    if (dom.dogName) dom.dogName.textContent = d.name;
    if (dom.dogLv) dom.dogLv.textContent = 'Lv.' + d.level;
    if (dom.dogTitle) dom.dogTitle.textContent = info.title + ' · ' + def.kind;
    var frac = clamp(d.fullness / FULL_MAX, 0, 1);
    if (dom.dogFullFill) { dom.dogFullFill.style.width = (frac * 100).toFixed(1) + '%'; dom.dogFullFill.classList.toggle('low', d.fullness <= 25); }
    if (dom.dogFullTxt) dom.dogFullTxt.textContent = '포만감 ' + Math.round(d.fullness) + '/' + FULL_MAX;
    if (dom.dogXpFill) {
      var xpBase = info.xp, xpNext = nxt ? nxt.xp : info.xp + 1;
      var xpFrac = nxt ? clamp((d.xp - xpBase) / Math.max(1, xpNext - xpBase), 0, 1) : 1;
      dom.dogXpFill.style.width = (xpFrac * 100).toFixed(1) + '%';
    }
    dom.panel.classList.toggle('is-hungry', d.fullness <= 0);
    if (dom.detectNote) {
      dom.detectNote.innerHTML = d.fullness <= 0
        ? '<b>배고픔</b> — 포만감이 0이라 숨은 보물 냄새를 맡지 못한다. 음식을 주자.'
        : '탐지 반경 <b>' + info.radius + 'm</b> · 감지 등급 <b>' + gradeRangeLabel(info.maxGrade) + '</b>' + (nxt ? ' · 다음 Lv.' + nxt.lv + ' (' + nxt.radius + 'm · ' + nxt.note + ')' : ' (최고 단계)');
    }
    /* 음식 슬롯 (요리 + 재료 — 누르면 1개 급여) — 목록이 바뀔 때만 innerHTML 교체(클릭 중 분리 방지) */
    if (dom.foods) {
      var html = '', any = false, fparts = [];
      RECIPES.forEach(function (r) {
        var n = dishCount(r.id); if (n <= 0) return; any = true; fparts.push(r.id + ':' + n);
        html += '<button type="button" class="dk-food" data-food="' + r.id + '" aria-label="' + esc(r.name) + ' 급여 (보유 ' + n + '개, 포만감 +' + r.dogFull + ')">' +
          '<span class="dk-food__cnt">' + n + '</span><span class="dk-food__plus">+' + r.dogFull + '</span>' +
          '<span class="dk-food__pic">' + iconMarkup(recipeIcon(r)) + '</span><span class="dk-food__name">' + esc(r.name) + '</span></button>';
      });
      ING_ORDER.forEach(function (id) {
        var n = ingCount(id); if (n <= 0) return; any = true; fparts.push(id + ':' + n);
        var it = ING[id];
        html += '<button type="button" class="dk-food" data-food="' + id + '" aria-label="' + esc(it.name) + ' 급여 (보유 ' + n + '개, 포만감 +' + it.dogFull + ')">' +
          '<span class="dk-food__cnt">' + n + '</span><span class="dk-food__plus">+' + it.dogFull + '</span>' +
          '<span class="dk-food__pic">' + iconMarkup(ingIcon(id)) + '</span><span class="dk-food__name">' + esc(it.name) + '</span></button>';
      });
      if (!any) html = '<div class="dk-foods-empty">먹을 것이 없다 — 모닥불에서 요리하거나 재료를 모아 오자</div>';
      var fsig = fparts.join('|') || 'empty';
      if (fsig !== foodsSig) { foodsSig = fsig; dom.foods.innerHTML = html; }
    }
  }
  function gradeRangeLabel(maxGrade) {
    if (maxGrade <= 1) return '일반';
    if (maxGrade === 2) return '일반·고급';
    if (maxGrade === 3) return '일반·고급·희귀';
    if (maxGrade === 5) return '일반~영웅·세트';
    return '전설+';
  }

  function renderCook() {
    if (!dom.cook) return;
    if (!cookOpen) { dom.cook.classList.add('dk-hidden'); return; }
    dom.cook.classList.remove('dk-hidden');
    var spotName = { campfire: '마을 모닥불', cabin: '오두막 벽난로', inn: '여관 화덕' }[cookSpot] || null;
    if (dom.cookSub) dom.cookSub.textContent = spotName ? (spotName + ' — 재료를 넣고 1터치로 만든다') : '모닥불 · 벽난로 · 화덕 곁에서만 만들 수 있다';
    if (dom.cookHint) dom.cookHint.style.display = spotName ? 'none' : '';
    if (dom.cookRows) {
      var html = '', rparts = [];
      RECIPES.forEach(function (r) {
        var ok = canCraft(r), ingHtml = '';
        rparts.push(r.id + ':' + (ok ? 1 : 0) + ':' + dishCount(r.id) + ':' + Object.keys(r.ing).map(function (k) { return ingCount(k); }).join(','));
        Object.keys(r.ing).forEach(function (k) {
          var need = r.ing[k], own = ingCount(k), lack = own < need;
          ingHtml += '<span class="dk-ing-chip' + (lack ? ' is-lack' : '') + '">' + iconMarkup(ingIcon(k)) + esc(ING[k].name) + ' ' + own + '/' + need + '</span>';
        });
        var ownDishes = dishCount(r.id);
        html += '<div class="dk-recipe' + (ok ? ' is-ok' : '') + '" data-recipe="' + r.id + '">' +
          '<span class="dk-recipe__pic">' + iconMarkup(recipeIcon(r)) + '</span>' +
          '<div class="dk-recipe__info"><b>' + esc(r.name) + (ownDishes > 0 ? '<em>보유 ' + ownDishes + '</em>' : '') + '</b>' +
          '<span class="dk-recipe__eff">' + esc(r.eff) + ' · 강아지 포만감 +' + r.dogFull + '</span>' +
          '<div class="dk-recipe__ings">' + ingHtml + '</div></div>' +
          '<button type="button" class="dk-btn primary dk-recipe__btn" data-craft="' + r.id + '"' + (ok && spotName ? '' : ' disabled') + '>만들기</button>' +
          '</div>';
      });
      var rsig = rparts.join('|') + '|' + (spotName ? '1' : '0');
      if (rsig !== cookRowsSig) { cookRowsSig = rsig; dom.cookRows.innerHTML = html; }
    }
    if (dom.cookIng) {
      var ih = '', iparts = [];
      ING_ORDER.forEach(function (id) {
        iparts.push(id + ':' + ingCount(id));
        ih += '<span class="dk-ing-chip">' + iconMarkup(ingIcon(id)) + esc(ING[id].name) + ' ' + ingCount(id) + '</span>';
      });
      var isig = iparts.join('|');
      if (isig !== cookIngSig) { cookIngSig = isig; dom.cookIng.innerHTML = ih; }
    }
  }

  /* ── 🐾 배지 위치 (HUD 실측 지표 기준 · 2026-12-28 PR #899 눈 검수 보정) ──
   *  · 문제: 강아지 init 이 HUD layoutHud 보다 먼저 돌아, 부팅 직후 .hv3-bars rect(임시 폭) 기준으로 배지가 붙은 뒤
   *          HUD 가 HP/MP 바를 최종 폭으로 펼치면서 배지가 바 끝(128/128)을 ~20px 덮었다(모바일 844×390 캡처).
   *  · 해결: DOM rect 대신 HUD 단일 지표(getMetrics: stLeft · lvD · barW)로 바 끝을 계산 — 순서와 무관하게 항상 최종 위치.
   *          바 끝 ↔ 배지 왼쪽 여백 BADGE_GAP 14px (데스크톱 1440×900 · 모바일 844×390 동일).
   *          layoutHud 래핑 + ResizeObserver(.hv3-bars/.hv3-status) + resize/orientationchange 로 매번 재배치. */
  var BADGE_SIZE = 48;
  var BADGE_GAP = 14;   /* HP/MP 바 끝(뾰족한 팁) ↔ 🐾 배지 외곽 = 14px 깨끗한 여백 (12~16px 기준) */
  function hudBarsRight() {
    var m = (window.A1Hud && typeof window.A1Hud.getMetrics === 'function') ? window.A1Hud.getMetrics() : null;
    if (m && m.barW > 0 && m.lvD > 0 && isFinite(m.stLeft) && isFinite(m.stTop)) {
      /* HUD layout() 과 같은 식: barsLeft = stLeft + lvD − round(lvD×0.10) · barsRight = barsLeft + barW */
      var barsLeft = m.stLeft + m.lvD - Math.round(m.lvD * 0.10);
      return { left: Math.round(barsLeft + m.barW + BADGE_GAP), barsRight: barsLeft + m.barW, top: Math.round(m.stTop + (m.lvD - BADGE_SIZE) / 2), src: 'metrics' };
    }
    return null;
  }
  function layoutBadge() {
    if (!dom.badge) return;
    var vw = window.innerWidth || 1280, vh = window.innerHeight || 720;
    var pos = hudBarsRight();
    var left, top, barsRight = null;
    if (pos) { left = pos.left; top = pos.top; barsRight = pos.barsRight; }
    else {
      var bars = document.querySelector('.hv3-bars');
      var br = bars ? bars.getBoundingClientRect() : null;
      if (br && br.width > 10) {
        barsRight = Math.round(br.right * 10) / 10;
        left = Math.round(br.right + BADGE_GAP);
        top = Math.round(br.top + (br.height - BADGE_SIZE) / 2);
      } else {
        var st = document.querySelector('.hv3-status');
        var sr = st ? st.getBoundingClientRect() : null;
        if (sr && sr.width > 10) { barsRight = Math.round(sr.right); left = Math.round(sr.right + BADGE_GAP); top = Math.round(sr.top + 6); }
        else { left = 190; top = 12; }
      }
    }
    left = clamp(left, 8, vw - 56);
    top = clamp(top, 6, vh - 56);
    dom.badge.style.left = left + 'px';
    dom.badge.style.top = top + 'px';
    if (barsRight !== null) dom.badge.setAttribute('data-gap', (Math.round((left - barsRight) * 10) / 10) + 'px');
    dom.badge.setAttribute('data-pos-src', pos ? pos.src : 'rect');
    if (panelOpen) layoutDogPanel();
  }
  /* HUD 가 다시 배치되면(부팅 layoutHud · resize · 안전영역 변화) 🐾 배지도 바로 따라 붙는다 */
  function notifyHudBadgeChange() {
    try { if (window.A1 && typeof window.A1.layoutHud === 'function') window.A1.layoutHud(); } catch (e) {}
  }
  function hookHudLayoutOnce() {
    var A = window.A1; if (!A || A.__dkBadgeHooked) return;
    A.__dkBadgeHooked = true;
    if (typeof A.layoutHud === 'function') {
      var orig = A.layoutHud;
      A.layoutHud = function () {
        var r = orig.apply(this, arguments);
        try { layoutBadge(); } catch (e) {}
        return r;
      };
    }
    /* .hv3-bars 폭·높이가 바뀌는 순간(폰트/안전영역/뷰포트) — 배지 재배치 */
    var attachRO = function () {
      if (typeof ResizeObserver === 'undefined' || dom.badge.__dkRO) return;
      try {
        var barsEl = document.querySelector('.hv3-bars'); var stEl = document.querySelector('.hv3-status');
        if (!barsEl && !stEl) return;
        var ro = new ResizeObserver(function () { try { layoutBadge(); } catch (e) {} });
        if (barsEl) ro.observe(barsEl);
        if (stEl) ro.observe(stEl);
        dom.badge.__dkRO = ro;
      } catch (e2) {}
    };
    attachRO();
    /* 부팅 직후 HUD 레이아웃이 늦게 끝나는 경우 대비 — 짧게 여러 번 재확인(RO 미부착이면 부착 재시도) */
    [0, 60, 180, 420, 900, 1600].forEach(function (ms) { setTimeout(function () { attachRO(); try { layoutBadge(); } catch (e) {} }, ms); });
  }
  function layoutDogPanel() {
    if (!dom.panel) return;
    var vw = window.innerWidth || 1280, vh = window.innerHeight || 720;
    var brect = dom.badge ? dom.badge.getBoundingClientRect() : null;
    var w = dom.panel.offsetWidth || 238, h = dom.panel.offsetHeight || 190;
    var left = brect ? Math.round(brect.left - 2) : 180;
    var top = brect ? Math.round(brect.bottom + 8) : 66;
    left = clamp(left, 8, Math.max(8, vw - w - 8));
    if (top + h > vh - 8) top = Math.max(8, vh - h - 8);
    dom.panel.style.left = left + 'px';
    dom.panel.style.top = top + 'px';
  }

  /* ── HUD 퀵슬롯(요리 2칸) 갱신 ── */
  var PORTAL_ICO = '<img class="hv3-slot__img" src="./assets/skills/portal_return.png" alt="" aria-hidden="true" draggable="false">';
  var WHISTLE_ICO = '<img class="hv3-slot__img" src="./assets/icons/glb/b20-wild-dappled-horse.png" alt="" aria-hidden="true" draggable="false">';
  function cookSlotList() {
    var owned = RECIPES.filter(function (r) { return dishCount(r.id) > 0; });
    return [owned[0] || null, owned[1] || null];
  }
  function dishSlotIcon(r) {
    if (r.img) return '<img class="hv3-slot__img" src="' + r.img + '" alt="" aria-hidden="true" draggable="false">';
    return '<span class="hv3-slot__img dk-svg-wrap" style="display:flex;align-items:center;justify-content:center;">' + (SVG[r.svg] || '') + '</span>';
  }
  function refreshSlots(force) {
    var h = H && H.hud ? H.hud() : null; if (!h || !h.setSlots) return;
    var cs = cookSlotList();
    var sig = cs.map(function (r) { return r ? r.id + ':' + dishCount(r.id) : '-'; }).join('|');
    if (!force && sig === lastSlotSig) return;
    lastSlotSig = sig;
    var arr = [null, null, null, null, null, null, null, null];
    arr[4] = { icon: PORTAL_ICO, count: '' };
    arr[5] = { icon: WHISTLE_ICO, count: '' };
    for (var i = 0; i < 2; i++) if (cs[i]) arr[i] = { icon: dishSlotIcon(cs[i]), count: dishCount(cs[i].id) };
    h.setSlots(arr);
  }

  /* ──────────────────────────────────────────────────────────────────────
   * DOM 구축
   * ────────────────────────────────────────────────────────────────────── */
  function buildDom() {
    /* 🐾 배지 */
    var b = document.createElement('div');
    b.id = 'dkBadge'; b.className = 'dk-badge dk-hidden'; b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0');
    b.innerHTML =
      '<svg class="dk-badge__ring" viewBox="0 0 48 48" aria-hidden="true">' +
        '<circle class="dk-badge__track" cx="24" cy="24" r="21"/>' +
        '<circle class="dk-badge__arc" id="dkBadgeArc" cx="24" cy="24" r="21"/>' +
      '</svg>' +
      '<span class="dk-badge__pic" id="dkBadgePic"></span>' +
      '<span class="dk-badge__paw" aria-hidden="true">' + SVG.paw + '</span>' +
      '<i class="dk-badge__bang" aria-hidden="true">!</i>';
    document.body.appendChild(b);
    dom.badge = b; dom.badgeArc = b.querySelector('#dkBadgeArc'); dom.badgePic = b.querySelector('#dkBadgePic');
    b.addEventListener('click', function (e) { e.preventDefault(); toggleDogPanel(); });
    b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleDogPanel(); } });

    /* 강아지 패널 */
    var p = document.createElement('div');
    p.id = 'dkDog'; p.className = 'dk-panel dk-hidden'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', '동행 강아지');
    p.innerHTML =
      '<button type="button" class="dk-x" id="dkDogClose" aria-label="강아지 창 닫기">×</button>' +
      '<div class="dk-dog-head">' +
        '<span class="dk-dog-pic"><img id="dkDogImg" alt="" draggable="false"></span>' +
        '<div class="dk-dog-id"><b id="dkDogName">바우</b><span class="dk-lv">· 친밀도 <em id="dkDogLv">Lv.1</em></span>' +
          '<div class="dk-xp"><i id="dkDogXpFill"></i></div>' +
          '<small class="dk-dog-title" id="dkDogTitle">새끼 탐지견</small>' +
        '</div>' +
      '</div>' +
      '<div class="dk-full"><div class="dk-full__bar"><i id="dkFullFill"></i><span id="dkFullTxt">포만감 100/100</span></div></div>' +
      '<div class="dk-dog-acts">' +
        '<button type="button" class="dk-btn" id="dkPetBtn">쓰다듬기</button>' +
        '<button type="button" class="dk-btn primary" id="dkFeedBtn">음식 주기</button>' +
      '</div>' +
      '<div class="dk-foods" id="dkFoods"></div>' +
      '<p class="dk-note" id="dkDetectNote"></p>';
    document.body.appendChild(p);
    dom.panel = p;
    dom.dogImg = p.querySelector('#dkDogImg'); dom.dogName = p.querySelector('#dkDogName'); dom.dogLv = p.querySelector('#dkDogLv');
    dom.dogTitle = p.querySelector('#dkDogTitle'); dom.dogXpFill = p.querySelector('#dkDogXpFill');
    dom.dogFullFill = p.querySelector('#dkFullFill'); dom.dogFullTxt = p.querySelector('#dkFullTxt');
    dom.foods = p.querySelector('#dkFoods'); dom.detectNote = p.querySelector('#dkDetectNote');
    p.querySelector('#dkDogClose').addEventListener('click', function () { setPanelOpen(false); });
    p.querySelector('#dkPetBtn').addEventListener('click', function () { dogPet(); });
    p.querySelector('#dkFeedBtn').addEventListener('click', function () { quickFeed(); });
    dom.foods.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-food]') : null;
      if (!btn) return;
      e.preventDefault();
      dogFeed(btn.getAttribute('data-food'));
    });

    /* 첫 만남 모달 */
    var m = document.createElement('div');
    m.id = 'dkMeet'; m.className = 'dk-hidden'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', '모닥불 곁의 강아지');
    var picks = '';
    DOG_ORDER.forEach(function (id) {
      var dg = DOGS[id];
      picks += '<button type="button" class="dk-meet__pick" data-dog="' + id + '" aria-label="' + esc(dg.name + ' — ' + dg.kind) + '">' +
        '<img src="' + dg.icon + '" alt="" draggable="false"><b>' + esc(dg.name) + '</b><span>' + esc(dg.kind) + '</span><small>' + esc(dg.blurb) + '</small></button>';
    });
    m.innerHTML =
      '<div class="dk-meet__card">' +
        '<div class="dk-meet__head"><b>모닥불 곁의 세 마리 강아지</b><small>한 마리가 꼬리를 흔들며 다가온다 — 함께할 친구를 골라 보자</small></div>' +
        '<div class="dk-meet__grid" id="dkMeetGrid">' + picks + '</div>' +
        '<div class="dk-meet__name"><label for="dkMeetName">이름</label><input id="dkMeetName" type="text" maxlength="8" autocomplete="off" spellcheck="false" value="바우"></div>' +
        '<div class="dk-meet__acts"><button type="button" class="dk-btn" id="dkMeetLater">나중에</button><button type="button" class="dk-btn primary" id="dkMeetOk">함께하기</button></div>' +
      '</div>';
    document.body.appendChild(m);
    dom.meet = m; dom.meetGrid = m.querySelector('#dkMeetGrid'); dom.meetName = m.querySelector('#dkMeetName');
    m.querySelector('#dkMeetLater').addEventListener('click', function () { meetLater(); });
    m.querySelector('#dkMeetOk').addEventListener('click', function () { confirmMeet(); });
    dom.meetGrid.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-dog]') : null;
      if (!btn) return;
      e.preventDefault();
      meetPick = btn.getAttribute('data-dog');
      renderMeet();
    });
    dom.meetName.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); confirmMeet(); } });

    /* 요리 패널 */
    var c = document.createElement('div');
    c.id = 'dkCook'; c.className = 'dk-hidden'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', '모닥불 요리');
    c.innerHTML =
      '<div class="dk-cook__card">' +
        '<div class="dk-cook__head"><span class="dk-cook__ico">' + SVG.flame + '</span>' +
          '<div><b>모닥불 요리</b><small id="dkCookSub">재료를 넣고 1터치로 만든다</small></div>' +
          '<button type="button" class="dk-x" id="dkCookClose" aria-label="요리 창 닫기">×</button></div>' +
        '<div class="dk-cook__rows" id="dkCookRows"></div>' +
        '<div class="dk-cook__foot"><span>보유 재료</span><div id="dkCookIng"></div></div>' +
        '<div class="dk-cook__hint" id="dkCookHint">모닥불 · 벽난로 · 화덕 곁에서만 만들 수 있다</div>' +
      '</div>';
    document.body.appendChild(c);
    dom.cook = c; dom.cookSub = c.querySelector('#dkCookSub'); dom.cookRows = c.querySelector('#dkCookRows');
    dom.cookIng = c.querySelector('#dkCookIng'); dom.cookHint = c.querySelector('#dkCookHint');
    c.querySelector('#dkCookClose').addEventListener('click', function () { closeCook(); });
    c.addEventListener('click', function (e) { if (e.target === c) closeCook(); });
    dom.cookRows.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-craft]') : null;
      if (!btn) return;
      e.preventDefault();
      craft(btn.getAttribute('data-craft'));
    });

    /* Esc / Enter 키 */
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Escape') {
        if (cookOpen) { closeCook(); e.preventDefault(); }
        else if (meetOpen) { meetLater(); e.preventDefault(); }
        else if (panelOpen) { setPanelOpen(false); e.preventDefault(); }
      }
    });
    window.addEventListener('resize', function () { layoutBadge(); if (panelOpen) layoutDogPanel(); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { layoutBadge(); if (panelOpen) layoutDogPanel(); }, 80); });
    hookHudLayoutOnce();
  }

  /* ──────────────────────────────────────────────────────────────────────
   * 패널 열기/닫기
   * ────────────────────────────────────────────────────────────────────── */
  function setPanelOpen(on) {
    panelOpen = !!on && ST.dog.adopted;
    dom.panel.classList.toggle('dk-hidden', !panelOpen);
    if (panelOpen) { renderDogPanel(); layoutDogPanel(); }
    renderBadge();
    return panelOpen;
  }
  function toggleDogPanel() {
    if (!ST.dog.adopted) return false;
    return setPanelOpen(!panelOpen);
  }

  /* ──────────────────────────────────────────────────────────────────────
   * 첫 만남 (마을 모닥불 — 오두막을 나와 모닥불을 지날 때)
   * ────────────────────────────────────────────────────────────────────── */
  function renderMeet() {
    if (!dom.meetGrid) return;
    Array.prototype.forEach.call(dom.meetGrid.querySelectorAll('[data-dog]'), function (el) {
      var on = el.getAttribute('data-dog') === meetPick;
      el.classList.toggle('is-pick', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (dom.meetName && !dom.meetName.getAttribute('data-touched')) dom.meetName.value = DOGS[meetPick].name;
  }
  function openMeet() {
    if (ST.dog.adopted || meetOpen) return false;
    meetOpen = true; meetPick = meetPick || 'bau';
    dom.meetName.removeAttribute('data-touched');
    dom.meet.classList.remove('dk-hidden');
    renderMeet();
    try { dom.meetName.focus(); } catch (e) {}
    H.sfx('ui');
    return true;
  }
  function meetLater() {
    if (!meetOpen) return false;
    meetOpen = false; dom.meet.classList.add('dk-hidden');
    ST.meetDismissed = true;
    armedMeet = false;      /* 8m 이상 멀어졌다 돌아오면 다시 */
    return true;
  }
  function confirmMeet() {
    var id = DOGS[meetPick] ? meetPick : 'bau';
    var raw = dom.meetName ? dom.meetName.value : '';
    var name = String(raw == null ? '' : raw).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 8) || DOGS[id].name;
    return adoptDog(id, name);
  }
  var armedMeet = true;

  function adoptDog(typeId, name) {
    if (!DOGS[typeId]) return false;
    var d = ST.dog;
    d.adopted = true; d.type = typeId; d.name = String(name || DOGS[typeId].name).slice(0, 8);
    d.level = 1; d.xp = 0; d.fullness = FULL_MAX; d.petAt = 0; d.adoptedAt = Date.now();
    ST.meetDismissed = false;
    meetOpen = false; if (dom.meet) dom.meet.classList.add('dk-hidden');
    /* 장소 변경/글립 메시 준비 — 현재 플레이어 곁으로 스냅 */
    dogLoadedType = null; dogDetect.chest = null;
    snapDogToPlayer(true);
    ensureDogVisual();
    H.toast(SVG.paw + ' <b>' + esc(d.name) + '</b> (' + DOGS[typeId].kind + ')가 동행을 시작했다 — 왼쪽 위 발바닥 배지를 눌러 포만감과 음식을 챙겨 주자');
    H.sfx('level');
    H.autosave('checkpoint');
    renderBadge(); refreshSlots(); refreshUI(true);
    H.updateHud();
    return true;
  }

  /* ──────────────────────────────────────────────────────────────────────
   * 강아지 3D (r147 WORLD.scene)
   * ────────────────────────────────────────────────────────────────────── */
  /* ══════════════════════════════════════════════════════════════════════
   * #82 동행 강아지 4족 관절 리깅 — 20본 스켈레톤(4다리×허벅지/종아리/발 + spine·neck·head·tail)
   *   + 부드러운 연속 가중치 스키닝(top-4 · Laplacian) + AnimationMixer 클립 3종(idle·run·sniff)
   *   · 바우(bau)·라온(raon)·콩이(kongi) 실제 .glb 메시를 원좌표에서 정면 +Z·높이 1 단위로 정렬해
   *     SkinnedMesh 로 재구성한다. (기존 정적 normalizeDogGlb 는 폴백으로만 유지)
   * ══════════════════════════════════════════════════════════════════════ */
  var DOG_RIG = (function () {
    'use strict';

  var BONES = [
    'root', 'spine_1', 'spine_2', 'neck', 'head', 'tail_1', 'tail_2', 'tail_3',
    'leg_fl_upper', 'leg_fl_lower', 'leg_fl_paw',
    'leg_fr_upper', 'leg_fr_lower', 'leg_fr_paw',
    'leg_bl_upper', 'leg_bl_lower', 'leg_bl_paw',
    'leg_br_upper', 'leg_br_lower', 'leg_br_paw'
  ];
  var BI = {}; BONES.forEach(function (n, i) { BI[n] = i; });

  /* 단위 높이(1.0 = 발밑 0 → 머리끝 1) · 정면 +Z · +X = 강아지 왼쪽 좌표계 */
  var SPEC = {
    bau: {
      yawDeg: -119.88, scale: 1.206662, offset: [-0.07653, 0.51099, -0.00803],
      legs: [
        { n: 'fl', x: 0.106, z: 0.254 }, { n: 'fr', x: -0.106, z: 0.385 },
        { n: 'bl', x: 0.166, z: -0.367 }, { n: 'br', x: -0.166, z: -0.271 }
      ],
      yTop: 0.40, yAnkle: 0.085, yKnee: 0.247,
      spine: { zHip: -0.31, yHip: 0.62, zChest: 0.31, yChest: 0.64 },
      neck: { y: 0.78, z: 0.29 }, head: { y: 0.88, z: 0.36 },
      zNeck: [0.16, 0.28], zHead: [0.29, 0.40], yNeck: [0.54, 0.72], zMid: 0.0, zMidBand: 0.10,
      tail: { pts: [[0, 0.55, -0.41], [0.03, 0.55, -0.46], [0.10, 0.47, -0.51], [0.17, 0.44, -0.55]], r0: 0.055, r1: 0.115 }
    },
    raon: {
      yawDeg: -117.92, scale: 1.111193, offset: [-0.0657, 0.50545, -0.03247],
      legs: [
        { n: 'fl', x: 0.086, z: 0.220 }, { n: 'fr', x: -0.086, z: 0.339 },
        { n: 'bl', x: 0.143, z: -0.320 }, { n: 'br', x: -0.143, z: -0.238 }
      ],
      yTop: 0.34, yAnkle: 0.085, yKnee: 0.218,
      spine: { zHip: -0.27, yHip: 0.55, zChest: 0.27, yChest: 0.56 },
      neck: { y: 0.70, z: 0.22 }, head: { y: 0.83, z: 0.28 },
      zNeck: [0.10, 0.21], zHead: [0.21, 0.31], yNeck: [0.45, 0.63], zMid: 0.0, zMidBand: 0.09,
      tail: { pts: [[0, 0.58, -0.36], [0.01, 0.49, -0.42], [0.05, 0.37, -0.47], [0.09, 0.31, -0.52]], r0: 0.05, r1: 0.10 }
    },
    kongi: {
      yawDeg: 120.81, scale: 1.127499, offset: [0.08518, 0.50872, -0.01421],
      legs: [
        { n: 'fl', x: 0.118, z: 0.312 }, { n: 'fr', x: -0.118, z: 0.217 },
        { n: 'bl', x: 0.169, z: -0.226 }, { n: 'br', x: -0.169, z: -0.303 }
      ],
      yTop: 0.31, yAnkle: 0.085, yKnee: 0.202,
      spine: { zHip: -0.255, yHip: 0.50, zChest: 0.255, yChest: 0.50 },
      neck: { y: 0.62, z: 0.16 }, head: { y: 0.78, z: 0.22 },
      zNeck: [0.07, 0.16], zHead: [0.16, 0.26], yNeck: [0.37, 0.56], zMid: 0.0, zMidBand: 0.085,
      tail: { pts: [[0, 0.64, -0.30], [0, 0.82, -0.355], [0, 0.92, -0.405], [0, 0.80, -0.44]], r0: 0.05, r1: 0.10 }
    }
  };

  function smoothstep(a, b, x) {
    if (a === b) return x < b ? 0 : 1;
    var t = (x - a) / (b - a); t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ── 변환: raw GLB 좌표 → 리그 단위 좌표(높이 1 · 정면 +Z · paw 중심선 X=0) ── */
  function makeTransform(spec) {
    var a = spec.yawDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return function (x, y, z, out) {
      // rotY(a): x' = x c + z s ; z' = -x s + z c
      out[0] = (x * c + z * s) * spec.scale + spec.offset[0];
      out[1] = y * spec.scale + spec.offset[1];
      out[2] = (-x * s + z * c) * spec.scale + spec.offset[2];
    };
  }

  /* ── 꼬리 폴리라인 투영: u(0..1 호길이 파라미터) · d(거리) ── */
  function projectTail(pts, x, y, z) {
    var segLen = [], total = 0, i;
    for (i = 0; i < 3; i++) {
      var dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], dz = pts[i + 1][2] - pts[i][2];
      var L = Math.sqrt(dx * dx + dy * dy + dz * dz); segLen.push(L); total += L;
    }
    var bestD = 1e9, bestU = 0, cum = 0;
    for (i = 0; i < 3; i++) {
      var ax = pts[i][0], ay = pts[i][1], az = pts[i][2];
      var bx = pts[i + 1][0] - ax, by = pts[i + 1][1] - ay, bz = pts[i + 1][2] - az;
      var L2 = bx * bx + by * by + bz * bz || 1e-9;
      var t = ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / L2;
      t = clamp(t, 0, 1);
      var px = ax + bx * t, py = ay + by * t, pz = az + bz * t;
      var d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py) + (z - pz) * (z - pz));
      if (d < bestD) { bestD = d; bestU = (cum + t * segLen[i]) / total; }
      cum += segLen[i];
    }
    return { u: bestU, d: bestD };
  }

  /* ── 정점별 연속 가중치 → top4 skinIndex/skinWeight ── */
  function computeWeights(THREE, positions, index, spec) {
    var n = positions.length / 3, NB = BONES.length;
    var RX = 0.085, RZ = 0.085;
    var W = new Float32Array(n * NB);
    var legIdx = spec.legs.map(function (L) {
      return {
        x: L.x, z: L.z,
        up: BI['leg_' + L.n + '_upper'], lo: BI['leg_' + L.n + '_lower'], pw: BI['leg_' + L.n + '_paw']
      };
    });
    var yTop = spec.yTop, yKnee = spec.yKnee, yAnkle = spec.yAnkle;
    var sp = spec.spine, tailPts = spec.tail.pts;

    for (var v = 0; v < n; v++) {
      var X = positions[v * 3], Y = positions[v * 3 + 1], Z = positions[v * 3 + 2];
      var o = v * NB;
      /* 1) 다리 4개 */
      var legSum = 0;
      for (var li = 0; li < 4; li++) {
        var L = legIdx[li];
        var ddx = (X - L.x) / RX, ddz = (Z - L.z) / RZ;
        var dh = Math.sqrt(ddx * ddx + ddz * ddz);
        if (dh >= 1.5) continue;
        var hg = 1 - smoothstep(0.82, 1.45, dh);
        if (hg <= 0) continue;
        var vg = 1 - smoothstep(yTop - 0.02, yTop + 0.10, Y);
        if (vg <= 0) continue;
        var g = hg * vg;
        var t1 = smoothstep(yKnee + 0.038, yKnee - 0.038, Y);   /* 1 = 무릎 아래 */
        var t2 = smoothstep(yAnkle + 0.030, yAnkle - 0.030, Y); /* 1 = 발목 아래 */
        W[o + L.up] += g * (1 - t1);
        W[o + L.lo] += g * (t1 - t2);
        W[o + L.pw] += g * t2;
        legSum += g;
      }
      if (legSum > 1) { /* 넘치면 정규화 */
        var sc = 1 / legSum;
        for (var b = 0; b < NB; b++) if (b >= BI.leg_fl_upper) W[o + b] *= sc;
        legSum = 1;
      }
      var rem = 1 - legSum;
      /* 2) 꼬리 */
      var tailSum = 0;
      if (rem > 1e-4 && Z < tailPts[0][2] + 0.14) {
        var pr = projectTail(tailPts, X, Y, Z);
        var tg = 1 - smoothstep(spec.tail.r0, spec.tail.r1, pr.d);
        if (tg > 0) {
          tg *= smoothstep(-0.01, 0.07, pr.u);   /* 베이스에서 몸통으로 페이드 */
          var u = pr.u;
          var w1 = 1 - smoothstep(0.10, 0.26, u);
          var w2 = smoothstep(0.10, 0.26, u) - smoothstep(0.48, 0.66, u);
          var w3 = smoothstep(0.48, 0.66, u);
          var k = tg * rem;
          W[o + BI.tail_1] += k * w1;
          W[o + BI.tail_2] += k * w2;
          W[o + BI.tail_3] += k * w3;
          tailSum = k;
        }
      }
      var rem2 = rem - tailSum;
      if (rem2 > 1e-4) {
        /* 3) 몸통 · 목 · 머리 */
        var a = smoothstep(spec.zNeck[0], spec.zNeck[1], Z);
        /* #82 — 목·머리는 몸통 위쪽(y) 또는 머리 구역(z)일 때만 — 앞가슴·앞다리 위쪽이 머리 뼈에 끌려 늘어나지 않게 */
        var yg = smoothstep(spec.yNeck[0], spec.yNeck[1], Y);
        var zg = smoothstep(spec.zHead[1] - 0.05, spec.zHead[1] + 0.03, Z);
        a *= Math.max(yg, zg);
        var h = smoothstep(spec.zHead[0], spec.zHead[1], Z);
        var sm = smoothstep(spec.zMid - spec.zMidBand, spec.zMid + spec.zMidBand, Z);
        W[o + BI.spine_1] += rem2 * (1 - a) * (1 - sm);
        W[o + BI.spine_2] += rem2 * (1 - a) * sm;
        W[o + BI.neck] += rem2 * a * (1 - h);
        W[o + BI.head] += rem2 * a * h;
      }
    }

    /* ── 용접(weld) 그래프로 Laplacian 스무딩 ── */
    var weldMap = new Map(), weldOf = new Int32Array(n), weldList = [];
    for (var i2 = 0; i2 < n; i2++) {
      var key = Math.round(positions[i2 * 3] * 1e4) + ',' + Math.round(positions[i2 * 3 + 1] * 1e4) + ',' + Math.round(positions[i2 * 3 + 2] * 1e4);
      var wid = weldMap.get(key);
      if (wid === undefined) { wid = weldList.length; weldMap.set(key, wid); weldList.push(i2); }
      weldOf[i2] = wid;
    }
    var nW = weldList.length;
    /* 인접 (welded id) */
    var adjSet = new Array(nW);
    for (var i3 = 0; i3 < nW; i3++) adjSet[i3] = null;
    function addEdge(a2, b2) {
      if (a2 === b2) return;
      if (!adjSet[a2]) adjSet[a2] = [];
      adjSet[a2].push(b2);
    }
    for (var f = 0; f < index.length; f += 3) {
      var a3 = weldOf[index[f]], b3 = weldOf[index[f + 1]], c3 = weldOf[index[f + 2]];
      addEdge(a3, b3); addEdge(b3, a3); addEdge(b3, c3); addEdge(c3, b3); addEdge(c3, a3); addEdge(a3, c3);
    }
    var Ww = new Float32Array(nW * NB), Wn = new Float32Array(nW * NB);
    for (var w = 0; w < nW; w++) {
      var src = weldList[w] * NB;
      for (var b2 = 0; b2 < NB; b2++) Ww[w * NB + b2] = W[src + b2];
    }
    var ITERS = 6, LAM = 0.5;
    for (var it = 0; it < ITERS; it++) {
      for (var w2 = 0; w2 < nW; w2++) {
        var nb = adjSet[w2], base = w2 * NB;
        if (!nb || !nb.length) { for (var b3 = 0; b3 < NB; b3++) Wn[base + b3] = Ww[base + b3]; continue; }
        var inv = LAM / nb.length;
        for (var b4 = 0; b4 < NB; b4++) {
          var sum = 0;
          for (var j = 0; j < nb.length; j++) sum += Ww[nb[j] * NB + b4];
          Wn[base + b4] = (1 - LAM) * Ww[base + b4] + inv * sum;
        }
      }
      var tmp = Ww; Ww = Wn; Wn = tmp;
    }
    /* raw 정점으로 되돌리고 top4 정규화 */
    var skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
    var idxBuf = new Int32Array(NB), wBuf = new Float32Array(NB);
    var maxInfl = 0, sumErrMax = 0;
    for (var v2 = 0; v2 < n; v2++) {
      var wo = weldOf[v2] * NB;
      var cnt = 0;
      for (var b5 = 0; b5 < NB; b5++) {
        var val = Ww[wo + b5];
        if (val > 0.0015) { idxBuf[cnt] = b5; wBuf[cnt] = val; cnt++; }
      }
      /* 삽입 정렬(내림차순) 후 상위 4 */
      for (var x1 = 1; x1 < cnt; x1++) {
        var kk = wBuf[x1], ii = idxBuf[x1], x2 = x1 - 1;
        while (x2 >= 0 && wBuf[x2] < kk) { wBuf[x2 + 1] = wBuf[x2]; idxBuf[x2 + 1] = idxBuf[x2]; x2--; }
        wBuf[x2 + 1] = kk; idxBuf[x2 + 1] = ii;
      }
      if (cnt > 4) cnt = 4;
      if (cnt > maxInfl) maxInfl = cnt;
      var sum2 = 0;
      for (var k2 = 0; k2 < cnt; k2++) sum2 += wBuf[k2];
      if (sum2 <= 0) { idxBuf[0] = BI.spine_2; wBuf[0] = 1; cnt = 1; sum2 = 1; }
      for (var k3 = 0; k3 < 4; k3++) {
        if (k3 < cnt) { skinIndex[v2 * 4 + k3] = idxBuf[k3]; skinWeight[v2 * 4 + k3] = wBuf[k3] / sum2; }
        else { skinIndex[v2 * 4 + k3] = 0; skinWeight[v2 * 4 + k3] = 0; }
      }
      sumErrMax = Math.max(sumErrMax, Math.abs(sum2 / sum2 - 1));
    }
    return { skinIndex: skinIndex, skinWeight: skinWeight, stats: { verts: n, welded: nW, bones: NB, maxInfluences: maxInfl } };
  }

  /* ── 스켈레톤 본 배치 (단위 좌표계) ── */
  function buildBones(THREE, spec) {
    var bones = {}, list = [];
    function mk(name, x, y, z, parent) {
      var b = new THREE.Bone(); b.name = name; b.position.set(x, y, z);
      if (parent) parent.add(b);
      bones[name] = b; list.push(b); return b;
    }
    var sp = spec.spine;
    var root = mk('root', 0, 0, 0, null);
    var s1 = mk('spine_1', 0, sp.yHip, sp.zHip, root);
    var s2 = mk('spine_2', 0, sp.yChest - sp.yHip, sp.zChest - sp.zHip, s1);
    var nk = mk('neck', 0, spec.neck.y - sp.yChest, spec.neck.z - sp.zChest, s2);
    mk('head', 0, spec.head.y - spec.neck.y, spec.head.z - spec.neck.z, nk);
    /* 꼬리 */
    var tp = spec.tail.pts;
    var t1 = mk('tail_1', tp[0][0], tp[0][1] - sp.yHip, tp[0][2] - sp.zHip, s1);
    var t2 = mk('tail_2', tp[1][0] - tp[0][0], tp[1][1] - tp[0][1], tp[1][2] - tp[0][2], t1);
    mk('tail_3', tp[2][0] - tp[1][0], tp[2][1] - tp[1][1], tp[2][2] - tp[1][2], t2);
    /* 4다리 */
    var yUpper = spec.yTop + 0.02;
    for (var i = 0; i < spec.legs.length; i++) {
      var L = spec.legs[i], front = L.n.charAt(0) === 'f';
      var par = front ? s2 : s1;
      var px = front ? sp.zChest : sp.zHip, py = front ? sp.yChest : sp.yHip;
      var up = mk('leg_' + L.n + '_upper', L.x, yUpper - py, L.z - px, par);
      var lo = mk('leg_' + L.n + '_lower', 0, spec.yKnee - yUpper, 0, up);
      mk('leg_' + L.n + '_paw', 0, spec.yAnkle - spec.yKnee, 0, lo);
    }
    /* BONES 순서대로 정렬 */
    var ordered = BONES.map(function (n) { return bones[n]; });
    return { root: root, byName: bones, list: ordered };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * 애니메이션 포즈 함수 (p = 0..1 사이클 위상) → { boneName: [rx,ry,rz] }, rootY
   * ══════════════════════════════════════════════════════════════════════ */
  var TAU = Math.PI * 2;
  function poseIdle(p) {
    var a = TAU * p, b = TAU * 2 * p, w = TAU * 5 * p;
    return {
      rootY: 0.003 * Math.sin(b),
      pose: {
        spine_1: [0.012 * Math.sin(b) + 0.006, 0.01 * Math.sin(a), 0],
        spine_2: [0.020 * Math.sin(b + 0.6), 0, 0.008 * Math.sin(a)],
        neck: [0.045 * Math.sin(a + 0.3) + 0.012 * Math.sin(b), 0.06 * Math.sin(a), 0],
        head: [-0.03 * Math.sin(a + 0.3) + 0.025 * Math.sin(b + 1.0), 0.09 * Math.sin(a - 0.4), 0.05 * Math.sin(a + 0.5)],
        tail_1: [0.05 + 0.04 * Math.sin(w), 0.26 * Math.sin(w), 0],
        tail_2: [0, 0.34 * Math.sin(w - 0.6), 0],
        tail_3: [0, 0.42 * Math.sin(w - 1.2), 0]
      }
    };
  }
  var RUN_LEGS = [
    { n: 'fl', phase: 0.00, front: true }, { n: 'fr', phase: 0.09, front: true },
    { n: 'bl', phase: 0.50, front: false }, { n: 'br', phase: 0.59, front: false }
  ];
  function poseRun(p) {
    var pose = {};
    var a = TAU * p;
    for (var i = 0; i < 4; i++) {
      var L = RUN_LEGS[i];
      var s = TAU * (p - L.phase);
      var Au = L.front ? 0.58 : 0.52;
      var bias = L.front ? -0.07 : 0.06;
      var u = bias + Au * Math.sin(s);
      var fold = Math.pow(Math.max(0, -Math.sin(s + 0.35)), 1.25);
      var Ak = L.front ? 0.98 : 0.86;
      var lo = 0.05 + Ak * fold;
      var pw = clamp(-0.45 * (u - bias) - 0.35 * (lo - 0.05), -0.65, 0.65);
      pose['leg_' + L.n + '_upper'] = [u, 0, 0];
      pose['leg_' + L.n + '_lower'] = [lo, 0, 0];
      pose['leg_' + L.n + '_paw'] = [pw, 0, 0];
    }
    var sp2 = -0.055 * Math.sin(a - 0.65) - 0.01;
    var sp1 = 0.050 * Math.sin(a - 0.25) + 0.02;
    pose.spine_1 = [sp1, 0.035 * Math.sin(a), 0];
    pose.spine_2 = [sp2, -0.03 * Math.sin(a), 0];
    pose.neck = [-0.55 * sp2 + 0.04 * Math.sin(2 * a - 0.5) + 0.01, -0.02 * Math.sin(a), 0];
    pose.head = [-0.45 * sp2 - 0.03 + 0.035 * Math.sin(2 * a - 0.9), 0.035 * Math.sin(a - 0.7), 0.025 * Math.sin(a)];
    pose.tail_1 = [0.28 + 0.05 * Math.sin(a - 0.3), 0.10 * Math.sin(a), 0];
    pose.tail_2 = [0.10 + 0.07 * Math.sin(a - 0.8), 0.13 * Math.sin(a - 0.5), 0];
    pose.tail_3 = [0.04 + 0.10 * Math.sin(a - 1.3), 0.16 * Math.sin(a - 1.0), 0];
    return { rootY: 0.030 + 0.020 * Math.sin(2 * a - 0.3), pose: pose };
  }
  function poseSniff(p) {
    var a = TAU * p, f = TAU * 4 * p, w = TAU * 6 * p;
    var sp1 = 0.05, sp2 = 0.10 + 0.015 * Math.sin(f + 0.4);
    var pose = {
      spine_1: [sp1 + 0.01 * Math.sin(f), 0.02 * Math.sin(a), 0],
      spine_2: [sp2, 0, 0.012 * Math.sin(a)],
      neck: [0.44 + 0.05 * Math.sin(f), 0.06 * Math.sin(TAU * 2 * p), 0],
      head: [0.30 + 0.07 * Math.sin(f + 0.6), 0.10 * Math.sin(a), 0.05 * Math.sin(a + 0.8)],
      tail_1: [0.32 + 0.05 * Math.sin(w), 0.36 * Math.sin(w), 0],
      tail_2: [0, 0.44 * Math.sin(w - 0.7), 0],
      tail_3: [0, 0.50 * Math.sin(w - 1.4), 0],
      /* 앞다리는 몸통 기울기 상쇄 + 살짝 굽힘 */
      leg_fl_upper: [-sp2 - 0.02, 0, 0], leg_fr_upper: [-sp2 - 0.02, 0, 0],
      leg_bl_upper: [-sp1 + 0.03, 0, 0], leg_br_upper: [-sp1 + 0.03, 0, 0],
      leg_fl_lower: [0.16 + 0.02 * Math.sin(f), 0, 0], leg_fr_lower: [0.16 + 0.02 * Math.sin(f + 1), 0, 0],
      leg_bl_lower: [0.10, 0, 0], leg_br_lower: [0.10, 0, 0],
      leg_fl_paw: [-0.14, 0, 0], leg_fr_paw: [-0.14, 0, 0]
    };
    return { rootY: 0.034 + 0.006 * Math.sin(f), pose: pose };
  }

  /* ── AnimationClip 만들기 ── */
  function buildClip(THREE, name, duration, poseFn, fps) {
    fps = fps || 30;
    var N = Math.round(duration * fps);
    var times = [], i, k;
    for (i = 0; i <= N; i++) times.push(i * duration / N);
    var samples = [];
    for (i = 0; i <= N; i++) samples.push(poseFn(i === N ? 0 : i / N));
    var tracks = [];
    var eul = new THREE.Euler(), quat = new THREE.Quaternion();
    for (k = 0; k < BONES.length; k++) {
      var bn = BONES[k];
      if (bn === 'root') continue;
      var any = false;
      for (i = 0; i <= N; i++) if (samples[i].pose[bn]) { any = true; break; }
      if (!any) continue;
      var vals = new Float32Array((N + 1) * 4);
      for (i = 0; i <= N; i++) {
        var r = samples[i].pose[bn] || [0, 0, 0];
        eul.set(r[0], r[1], r[2], 'XYZ');
        quat.setFromEuler(eul);
        vals[i * 4] = quat.x; vals[i * 4 + 1] = quat.y; vals[i * 4 + 2] = quat.z; vals[i * 4 + 3] = quat.w;
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(bn + '.quaternion', times, vals));
    }
    /* root 위치(Y 바운스) */
    var hasY = false;
    for (i = 0; i <= N; i++) if (Math.abs(samples[i].rootY || 0) > 1e-6) { hasY = true; break; }
    if (hasY) {
      var pv = new Float32Array((N + 1) * 3);
      for (i = 0; i <= N; i++) { pv[i * 3] = 0; pv[i * 3 + 1] = samples[i].rootY || 0; pv[i * 3 + 2] = 0; }
      tracks.push(new THREE.VectorKeyframeTrack('root.position', times, pv));
    }
    return new THREE.AnimationClip(name, duration, tracks);
  }

  /* ── GLB → SkinnedMesh + Skeleton + Mixer ── */
  function buildRig(THREE, gltfScene, type, opts) {
    opts = opts || {};
    var spec = SPEC[type] || SPEC.bau;
    var srcMesh = null, bestCount = -1;
    gltfScene.updateMatrixWorld(true);
    gltfScene.traverse(function (o) {
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        var c = o.geometry.attributes.position.count;
        if (c > bestCount) { bestCount = c; srcMesh = o; }
      }
    });
    if (!srcMesh) throw new Error('no mesh in dog glb');

    /* 1) 지오메트리 복제 + 리그 단위 좌표(정면 +Z·높이 1·paw 중심선)로 변환 */
    var geo = srcMesh.geometry.clone();
    if (!geo.index) { /* 비인덱스면 그대로 (SF3D 는 인덱스 있음) */ }
    geo.applyMatrix4(srcMesh.matrixWorld);
    var posAttr = geo.attributes.position;
    var tr = makeTransform(spec);
    var tmp = [0, 0, 0];
    for (var i = 0; i < posAttr.count; i++) {
      tr(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i), tmp);
      posAttr.setXYZ(i, tmp[0], tmp[1], tmp[2]);
    }
    posAttr.needsUpdate = true;
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    /* 노멀도 같은 회전·스케일 적용 (applyMatrix4 로 이미 처리됨 — 위치만 덮었으므로 노멀 재계산) */
    geo.computeVertexNormals();

    /* 2) 스켈레톤 */
    var sk = buildBones(THREE, spec);

    /* 3) 가중치 */
    var idxArr = geo.index ? geo.index.array : null;
    if (!idxArr) {
      idxArr = new Uint32Array(posAttr.count);
      for (var q = 0; q < idxArr.length; q++) idxArr[q] = q;
    }
    var wres = computeWeights(THREE, posAttr.array, idxArr, spec);
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(wres.skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(wres.skinWeight, 4));

    /* 4) SkinnedMesh */
    var mat = srcMesh.material;
    if (Array.isArray(mat)) mat = mat[0];
    var mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = 'dogSkin';
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.add(sk.root);

    var group = new THREE.Group(); group.name = 'dogRigGroup';
    group.add(mesh);
    group.scale.setScalar(opts.h || 1);

    var skeleton = new THREE.Skeleton(sk.list);

    /* 5) 클립 + 믹서 */
    var clips = [
      buildClip(THREE, 'idle', 4.0, poseIdle),
      buildClip(THREE, 'run', 0.46, poseRun),
      buildClip(THREE, 'sniff', 1.8, poseSniff)
    ];
    var mixer = new THREE.AnimationMixer(group);
    var actions = {};
    clips.forEach(function (c) { var act = mixer.clipAction(c); act.setLoop(THREE.LoopRepeat, Infinity); actions[c.name] = act; });

    var rig = {
      type: type, spec: spec, group: group, mesh: mesh, skeleton: skeleton, bones: sk.byName,
      boneNames: BONES.slice(), clips: clips, mixer: mixer, actions: actions, current: null,
      bound: false, weightStats: wres.stats,
      bind: function () { if (!rig.bound) { mesh.bind(skeleton); rig.bound = true; } },
      play: function (name, fade) {
        if (rig.current === name) return;
        var next = actions[name]; if (!next) return;
        var prev = rig.current ? actions[rig.current] : null;
        next.reset(); next.enabled = true; next.setEffectiveWeight(1); next.play();
        if (prev && prev !== next) prev.crossFadeTo(next, fade === undefined ? 0.18 : fade, false);
        rig.current = name;
      },
      setRunTimeScale: function (v) { actions.run.setEffectiveTimeScale(v); },
      update: function (dt) { mixer.update(dt); }
    };
    return rig;
  }
    return { SPEC: SPEC, BONES: BONES, BI: BI, buildRig: buildRig, buildClip: buildClip };
  })();

  function buildDogProc(def) {
    var T = H.THREE, g = new T.Group(), coat = new T.MeshLambertMaterial({ color: def.coat || '#8a4b2a' }), dark = new T.MeshLambertMaterial({ color: '#2a1a10' });
    var s = def.h / 0.84;
    var body = new T.Mesh(new T.BoxGeometry(0.34 * s, 0.32 * s, 0.78 * s), coat); body.position.y = 0.48 * s; g.add(body);
    var head = new T.Mesh(new T.BoxGeometry(0.28 * s, 0.26 * s, 0.30 * s), coat); head.position.set(0, 0.66 * s, 0.46 * s); g.add(head);
    var snout = new T.Mesh(new T.BoxGeometry(0.14 * s, 0.12 * s, 0.16 * s), dark); snout.position.set(0, 0.60 * s, 0.66 * s); g.add(snout);
    [-0.10, 0.10].forEach(function (x) { var ear = new T.Mesh(new T.ConeGeometry(0.06 * s, 0.14 * s, 5), coat); ear.position.set(x * s, 0.84 * s, 0.42 * s); g.add(ear); });
    for (var i = 0; i < 4; i++) { var leg = new T.Mesh(new T.CylinderGeometry(0.05 * s, 0.045 * s, 0.36 * s, 6), coat); leg.position.set((i % 2 ? 0.11 : -0.11) * s, 0.18 * s, (i < 2 ? 0.26 : -0.26) * s); g.add(leg); }
    var tail = new T.Mesh(new T.CylinderGeometry(0.035 * s, 0.02 * s, 0.34 * s, 5), coat); tail.position.set(0, 0.62 * s, -0.48 * s); tail.rotation.x = -0.8; g.add(tail);
    g.name = 'dogProc';
    return g;
  }

  function normalizeDogGlb(srcScene, def) {
    var obj = srcScene.clone(true);
    obj.rotation.y = Math.PI;     /* SF3D 원본 정면(−Z) → 게임 +Z 정면 */
    obj.updateMatrixWorld(true);
    var bb = new H.THREE.Box3().setFromObject(obj), size = new H.THREE.Vector3(); bb.getSize(size);
    var s = size.y > 1e-6 ? def.h / size.y : 1;
    obj.scale.multiplyScalar(s); obj.updateMatrixWorld(true);
    bb.setFromObject(obj); var c = new H.THREE.Vector3(); bb.getCenter(c);
    obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
    obj.updateMatrixWorld(true);
    obj.traverse(function (n) { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; } });
    obj.name = 'dogGlb';
    return obj;
  }

  function ensureDogVisual() {
    var d = ST.dog;
    if (!d.adopted || !H.THREE) return;
    var T = H.THREE;
    if (!dogGrp) {
      dogGrp = new T.Group(); dogGrp.name = 'A1DogCompanion'; dogGrp.visible = false;
      dogShadow = new T.Mesh(new T.CircleGeometry(0.4, 18), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
      dogShadow.rotation.x = -Math.PI / 2; dogShadow.position.y = 0.025; dogGrp.add(dogShadow);
      var scene = H.getScene(); if (scene) scene.add(dogGrp);
    }
    if (dogLoadedType === d.type) return;
    dogLoadedType = d.type;
    /* 기존 glb/proc 교체 */
    if (dogGlb && dogGlb.parent) dogGlb.parent.remove(dogGlb);
    if (dogProc && dogProc.parent) dogProc.parent.remove(dogProc);
    dogGlb = null;
    var def = DOGS[d.type] || DOGS.bau;
    dogProc = buildDogProc(def); dogGrp.add(dogProc);
    var st = dogGlbState[d.type];
    if (st && st !== 'loading' && st !== 'err') { applyDogGlb(st, def); return; }
    if (st === 'loading' || !T.GLTFLoader) return;
    dogGlbState[d.type] = 'loading';
    try {
      var loader = new T.GLTFLoader();
      loader.load(def.glb, function (gltf) {
        try {
          var sc = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!sc) { dogGlbState[d.type] = 'err'; return; }
          dogGlbState[d.type] = sc;
          if (ST.dog.type === d.type) applyDogGlb(sc, def);
        } catch (e) { dogGlbState[d.type] = 'err'; }
      }, undefined, function () { dogGlbState[d.type] = 'err'; });
    } catch (e) { dogGlbState[d.type] = 'err'; }
  }
  function applyDogGlb(srcScene, def) {
    if (!dogGrp) return;
    try {
      var typeId = ST.dog.type || 'bau';
      var rig = dogRigCache[typeId];
      if (!rig) {
        rig = DOG_RIG.buildRig(H.THREE, srcScene, typeId, { h: def.h });
        dogRigCache[typeId] = rig;
      }
      if (dogProc) dogProc.visible = false;
      if (dogGlb && dogGlb.parent) dogGlb.parent.remove(dogGlb);
      dogGlb = rig.group;
      dogGrp.add(dogGlb);
      /* 스킨 바인딩 — 부모(dogGrp · scene) 월드 행렬까지 갱신한 뒤 bind (attached 모드가 이후 dogGrp 이동을 자동 추종) */
      try { rig.group.updateWorldMatrix(true, true); } catch (eW) { rig.group.updateMatrixWorld(true); }
      rig.bind();
      dogRig = rig; dogAnimName = null; rig.current = null;
      setDogAnim('idle', 0.001);
      try { rig.mixer.update(0); } catch (eM) {}
      dogPos.glb = true;
      dogPos.rig = true;
    } catch (e) {
      /* 리그 구축 실패 시 기존 정적 GLB 폴백 — 친밀도·탐지·요리 로직은 그대로 동작 */
      dogPos.rig = false; dogPos.rigError = String(e && e.message || e);
      dogRig = null; dogAnimName = null;
      try {
        if (dogProc) dogProc.visible = false;
        if (dogGlb && dogGlb.parent) dogGlb.parent.remove(dogGlb);
        dogGlb = normalizeDogGlb(srcScene, def);
        dogGrp.add(dogGlb);
        dogPos.glb = true;
      } catch (e2) { dogPos.glbError = String(e2 && e2.message || e2); }
    }
  }

  /* #82 — 상태 전환 크로스페이드 (idle ↔ run ↔ sniff) */
  function setDogAnim(name, fade) {
    if (!dogRig) return;
    if (dogAnimName === name) return;
    dogRig.play(name, fade === undefined ? 0.18 : fade);
    dogAnimName = name;
    if (name === 'run') dogRig.setRunTimeScale(dogRunTimeScale || 1.1);
  }

  function dogAnchor(p) {
    /* 플레이어 오른쪽 옆~살짝 뒤 */
    var rx = Math.cos(p.yaw || 0), rz = -Math.sin(p.yaw || 0);
    var fx = Math.sin(p.yaw || 0), fz = Math.cos(p.yaw || 0);
    return { x: p.x + rx * 0.92 - fx * 0.62, z: p.z + rz * 0.92 - fz * 0.62 };
  }
  function clampDogToZone(x, z) {
    var mode = H.getMode();
    if (mode === 'east' || mode === 'dungeon' || mode === 'inn' || mode === 'well') {
      try {
        var zb = H.getBounds ? H.getBounds() : null;
        if (zb) { x = clamp(x, zb.minX + 0.5, zb.maxX - 0.5); z = clamp(z, zb.minZ + 0.5, zb.maxZ - 0.5); }
      } catch (e) {}
    }
    return { x: x, z: z };
  }
  function snapDogToPlayer(force) {
    if (!ST.dog.adopted) return;
    var p = H.getPlayer(), a = dogAnchor(p);
    var c = clampDogToZone(a.x, a.z);
    dogPos.x = c.x; dogPos.z = c.z; dogPos.yaw = p.yaw || 0; dogPos.phase = 0; dogPos.moving = false;
    if (dogGrp) { var gy = H.groundY(dogPos.x, dogPos.z); dogGrp.position.set(dogPos.x, gy, dogPos.z); dogGrp.rotation.y = dogPos.yaw; }
    if (dogRig) { dogAnimName = null; setDogAnim('idle', 0.001); try { dogRig.mixer.update(0); } catch (eS) {} }
  }

  function hideDog() {
    if (dogGrp) dogGrp.visible = false;
    dogPos.visible = false;
  }

  function updateDog(dt, t, mode, p) {
    var d = ST.dog;
    if (!d.adopted) { hideDog(); return; }
    if (!isDogZone(mode)) { hideDog(); return; }   /* 오두막·촌장집 실내 — 문 밖에서 기다린다 */
    ensureDogVisual();
    if (!dogGrp) return;
    dogGrp.visible = true; dogPos.visible = true;

    /* 포만감 감소 (동행 중 서서히) */
    if (d.fullness > 0) {
      d.fullness = Math.max(0, d.fullness - dt * FULL_DECAY_PER_SEC);
      if (d.fullness <= 0) onDogHungry();
    }

    /* 목표 지점 — 탐지 중이면 상자 곁으로 달려간다 */
    var anchor, detecting = false;
    var now = Date.now();
    if (dogDetect.chest && Date.now() < dogDetect.until) {
      var ch = CHEST_BY_ID[dogDetect.chest];
      if (ch) {
        var tdx = p.x - ch.x, tdz = p.z - ch.z, tl = Math.sqrt(tdx * tdx + tdz * tdz) || 1;
        anchor = { x: ch.x + tdx / tl * 1.15, z: ch.z + tdz / tl * 1.15 };
        detecting = true;
      }
    }
    if (!anchor) anchor = dogAnchor(p);
    /* 실내(여관·수로)·사냥터·던전은 존 경계 클램프 */
    var ac = (mode === 'inn' || mode === 'well' || mode === 'east' || mode === 'dungeon') ? clampDogToZone(anchor.x, anchor.z) : anchor;
    var dx = ac.x - dogPos.x, dz = ac.z - dogPos.z, dd = Math.sqrt(dx * dx + dz * dz);
    var sp = (H.getS() && H.getS().speed) ? H.getS().speed : 4.2;
    var speed = Math.max(3.8, sp * 1.42);
    if (dd > 14) { dogPos.x = ac.x; dogPos.z = ac.z; dd = 0; }
    else if (dd > 0.5) {
      var step = Math.min(dd, speed * dt);
      dogPos.x += dx / dd * step; dogPos.z += dz / dd * step;
      var wantYaw = Math.atan2(dx, dz), dyaw = wantYaw - dogPos.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2; while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      dogPos.yaw += dyaw * Math.min(1, dt * 12);
      dogPos.phase += dt * (4.4 + speed * 1.15);
      dogPos.moving = true;
    } else {
      dogPos.moving = false;
      /* 가만히 있을 때는 플레이어 쪽을 바라본다 */
      if (!detecting) {
        var fy = Math.atan2(p.x - dogPos.x, p.z - dogPos.z), fyaw = fy - dogPos.yaw;
        while (fyaw > Math.PI) fyaw -= Math.PI * 2; while (fyaw < -Math.PI) fyaw += Math.PI * 2;
        dogPos.yaw += fyaw * Math.min(1, dt * 5);
      }
      dogPos.phase += dt * 1.6;
    }
    var gy = H.groundY(dogPos.x, dogPos.z);
    dogGrp.position.set(dogPos.x, gy, dogPos.z);
    dogGrp.rotation.y = dogPos.yaw;
    if (dogRig && dogPos.glb) {
      /* #82 — 4개 다리 관절 굴곡 달리기(run) · 숨쉬기/꼬리(idle) · 냄새 맡기(sniff). 통통 바운스·미끄러짐 0 */
      var detectingNow = !!(dogDetect.chest && Date.now() < dogDetect.until);
      var wantAnim = (detectingNow && !dogPos.moving) ? 'sniff' : (dogPos.moving ? 'run' : 'idle');
      if (dogPos.moving) dogRunTimeScale = clamp(speed / 5.2, 0.75, 1.75);   /* 이동 속도 ↔ 달리기 재생 속도 동기화 */
      setDogAnim(wantAnim, dogAnimName ? 0.16 : 0.001);
      if (dogAnimName === 'run') dogRig.setRunTimeScale(dogRunTimeScale || 1.1);
      dogRig.update(dt);
    } else {
      dogGrp.rotation.z = 0; dogGrp.scale.y = 1;   /* 리그 없는 폴백에서는 그룹 바운스 없음 */
    }
  }
  function onDogHungry() {
    H.toast(SVG.paw + ' <b>' + esc(ST.dog.name) + '</b>가 배가 고파 앉아 버렸다 — 음식을 주면 다시 보물 냄새를 맡는다');
    H.sfx('ui');
    renderBadge();
    if (panelOpen) renderDogPanel();
  }

  /* ──────────────────────────────────────────────────────────────────────
   * #58 숨은 비밀상자 3D · 탐지 · 열기
   * ────────────────────────────────────────────────────────────────────── */
  function buildChestProc(grade, opened) {
    var T = H.THREE, g = new T.Group();
    var wood = new T.MeshLambertMaterial({ color: opened ? '#6a4424' : '#5a3a1e' });
    var iron = new T.MeshLambertMaterial({ color: '#2a2c30' });
    var goldM = new T.MeshLambertMaterial({ color: grade >= 4 ? '#f2c652' : '#c9a44c', emissive: new T.Color(grade >= 4 ? '#7a5a14' : '#3a2a10'), emissiveIntensity: 0.45 });
    var base = new T.Mesh(new T.BoxGeometry(0.86, 0.5, 0.58), wood); base.position.y = 0.27; g.add(base);
    for (var i = -1; i <= 1; i += 2) { var band = new T.Mesh(new T.BoxGeometry(0.08, 0.54, 0.62), iron); band.position.set(i * 0.3, 0.27, 0); g.add(band); }
    var lock = new T.Mesh(new T.BoxGeometry(0.17, 0.18, 0.05), goldM); lock.position.set(0, 0.4, 0.31); g.add(lock);
    if (opened) {
      var lid = new T.Mesh(new T.BoxGeometry(0.88, 0.1, 0.6), wood); lid.position.set(0, 0.66, -0.28); lid.rotation.x = -1.0; g.add(lid);
      var pile = new T.Mesh(new T.SphereGeometry(0.3, 10, 8), new T.MeshLambertMaterial({ color: '#f2c652', emissive: new T.Color('#a8781e'), emissiveIntensity: 0.6 }));
      pile.scale.set(1, 0.32, 0.72); pile.position.set(0, 0.52, 0.02); g.add(pile);
    } else {
      var top = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 0.88, 8, 1, false, 0, Math.PI), wood);
      top.rotation.z = Math.PI / 2; top.position.y = 0.52; top.scale.set(0.67, 1, 1); g.add(top);
      var trim = new T.Mesh(new T.BoxGeometry(0.9, 0.06, 0.62), goldM); trim.position.y = 0.52; g.add(trim);
    }
    return g;
  }
  function ensureChestObject(chest) {
    if (chestRecs[chest.id]) return chestRecs[chest.id];
    var T = H.THREE; if (!T) return null;
    var gr = GRADES[chest.grade] || GRADES[1];
    var gy = H.groundY(chest.x, chest.z);
    var grp = new T.Group(); grp.name = 'A1SecretChest:' + chest.id; grp.position.set(chest.x, gy, chest.z);
    var proc = buildChestProc(chest.grade, false); grp.add(proc);
    /* 빛기둥 (반투명 additive) + 바닥 링 + 점광 */
    var beamMat = new T.MeshBasicMaterial({ color: gr.beam, transparent: true, opacity: gr.beamO, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    var beam = new T.Mesh(new T.CylinderGeometry(gr.beamR * 0.8, gr.beamR * 1.25, gr.beamH, 12, 1, true), beamMat);
    beam.position.y = gr.beamH / 2 + 0.05; beam.renderOrder = 3; grp.add(beam);
    var ringMat = new T.MeshBasicMaterial({ color: gr.beam, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    var ring = new T.Mesh(new T.RingGeometry(0.62, 0.86, 28), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; ring.renderOrder = 3; grp.add(ring);
    var light = new T.PointLight(gr.beam, 1.6, 5.5, 2.0); light.position.set(0, 1.15, 0); grp.add(light);
    var scene = H.getScene(); if (scene) scene.add(grp);
    var rec = { id: chest.id, grp: grp, proc: proc, glb: null, glbState: null, beam: beam, beamMat: beamMat, ring: ring, ringMat: ringMat, light: light, opened: false, baseO: gr.beamO, t: Math.random() * 6 };
    chestRecs[chest.id] = rec;
    grp.visible = false;
    if (ST.opened[chest.id]) applyChestOpened(chest);
    else loadChestGlb(chest, rec, false);
    return rec;
  }
  function loadChestGlb(chest, rec, opened) {
    if (!H.THREE || !H.THREE.GLTFLoader) return;
    var url = opened ? './assets/models/batch16/b16-prop-open-treasure-chest-sf3d.glb' : './assets/models/consumables/con-treasure-chest-sf3d.glb';
    var hTarget = opened ? 1.15 : 0.92;
    if (rec.glbUrl === url && rec.glb) return;
    var st = chestGlbCache[url];
    if (st === 'err') return;
    if (st && st !== 'loading') { applyChestGlb(rec, st, hTarget, url); return; }
    if (st === 'loading') { (chestGlbWait[url] = chestGlbWait[url] || []).push({ rec: rec, h: hTarget, url: url }); return; }
    chestGlbCache[url] = 'loading'; chestGlbWait[url] = [{ rec: rec, h: hTarget, url: url }];
    try {
      var loader = new H.THREE.GLTFLoader();
      loader.load(url, function (gltf) {
        try {
          var sc = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!sc) { chestGlbCache[url] = 'err'; chestGlbWait[url] = null; return; }
          chestGlbCache[url] = sc;
          var wait = chestGlbWait[url] || []; chestGlbWait[url] = null;
          wait.forEach(function (w) { try { applyChestGlb(w.rec, sc, w.h, w.url); } catch (e) {} });
        } catch (e) { chestGlbCache[url] = 'err'; chestGlbWait[url] = null; }
      }, undefined, function () { chestGlbCache[url] = 'err'; chestGlbWait[url] = null; });
    } catch (e) { chestGlbCache[url] = 'err'; chestGlbWait[url] = null; }
  }
  var chestGlbWait = {};
  function normalizeChestGlb(srcScene, h) {
    var obj = srcScene.clone(true);
    obj.updateMatrixWorld(true);
    var bb = new H.THREE.Box3().setFromObject(obj), size = new H.THREE.Vector3(); bb.getSize(size);
    var s = size.y > 1e-6 ? h / size.y : 1;
    obj.scale.multiplyScalar(s); obj.updateMatrixWorld(true);
    bb.setFromObject(obj); var c = new H.THREE.Vector3(); bb.getCenter(c);
    obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
    obj.updateMatrixWorld(true);
    obj.traverse(function (n) { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; } });
    obj.name = 'chestGlb';
    return obj;
  }
  function applyChestGlb(rec, srcScene, h, url) {
    if (!rec || !rec.grp) return;
    try {
      if (rec.glb && rec.glb.parent) rec.glb.parent.remove(rec.glb);
      rec.glb = normalizeChestGlb(srcScene, h);
      rec.grp.add(rec.glb);
      if (rec.proc) rec.proc.visible = false;
      rec.glbUrl = url;
    } catch (e) { rec.glbError = String(e && e.message || e); }
  }
  function applyChestOpened(chest) {
    var rec = chestRecs[chest.id]; if (!rec) return;
    rec.opened = true;
    if (rec.proc) { rec.grp.remove(rec.proc); rec.proc = buildChestProc(chest.grade, true); rec.grp.add(rec.proc); rec.proc.visible = !rec.glb; }
    if (rec.beam) rec.beam.visible = false;
    if (rec.ring) rec.ring.visible = false;
    if (rec.light) rec.light.intensity = 0;
    /* 열린 상자 GLB 로 교체 */
    if (rec.glb) { rec.glb.parent.remove(rec.glb); rec.glb = null; rec.glbUrl = null; }
    loadChestGlb(chest, rec, true);
  }
  function updateChests(dt, t, zk) {
    CHESTS.forEach(function (c) {
      var rec = chestRecs[c.id]; if (!rec) return;
      var vis = (c.zone === zk) && !!ST.discovered[c.id];
      rec.grp.visible = vis;
      if (!vis) return;
      rec.t += dt;
      if (!rec.opened) {
        var pulse = 0.5 + 0.5 * Math.sin(rec.t * 2.4);
        if (rec.beamMat) rec.beamMat.opacity = rec.baseO * (0.72 + 0.4 * pulse);
        if (rec.ringMat) rec.ringMat.opacity = 0.24 + 0.26 * pulse;
        if (rec.light) rec.light.intensity = 1.25 + 0.75 * pulse;
        if (rec.ring) rec.ring.rotation.z += dt * 0.6;
      }
    });
  }
  function chestVisibleInCurrentZone(c) {
    var zk = zoneKeyNow(H.getMode(), H.getZoneId());
    return c.zone === zk && !!ST.discovered[c.id] && !ST.opened[c.id];
  }
  function nearbyChest(px, pz) {
    var best = null, bd = 1e9;
    CHESTS.forEach(function (c) {
      if (!chestVisibleInCurrentZone(c)) return;
      var d = d2(px, pz, c.x, c.z);
      if (d < CHEST_INTERACT_R && d < bd) { bd = d; best = c; }
    });
    return best;
  }

  function bark() {
    try {
      if (navigator.webdriver) return;
      var AA = window.Act1Audio; if (AA && AA.sfx) { AA.sfx('ui'); }
    } catch (e) {}
  }

  function discoverChest(chest, now) {
    if (ST.discovered[chest.id]) return false;
    ST.discovered[chest.id] = true; ST.stats.discoveries++;
    ensureChestObject(chest);
    var rec = chestRecs[chest.id]; if (rec) rec.grp.visible = true;
    dogDetect = { chest: chest.id, until: Date.now() + 2400 };
    var gr = GRADES[chest.grade] || GRADES[1];
    bark();
    if (dogGrp) H.floatText(dogPos.x, H.groundY(dogPos.x, dogPos.z) + 1.15, dogPos.z, '멍! 멍!', 'gold');
    H.floatText(chest.x, H.groundY(chest.x, chest.z) + 1.75, chest.z, '숨은 보물상자 발견!', 'gold');
    H.toast(SVG.paw + ' <b>' + esc(ST.dog.name) + '</b> — 냄새를 맡고 달려가 짖었다! <b>' + esc(chest.name) + '</b> (' + gr.name + ')');
    H.sfx('drop');
    dogAddXp(DISCOVER_XP, 'discover');
    H.autosave('checkpoint');
    refreshUI(true);
    return true;
  }

  function checkDetection() {
    var d = ST.dog;
    if (!d.adopted) return;
    var mode = H.getMode(), zid = H.getZoneId();
    var zk = zoneKeyNow(mode, zid);
    if (zk !== 'east' && mode !== 'dungeon' && mode !== 'road') return;
    var info = levelInfo(d.level), p = H.getPlayer();
    for (var i = 0; i < CHESTS.length; i++) {
      var c = CHESTS[i];
      if (c.zone !== zk) continue;
      if (ST.discovered[c.id] || ST.opened[c.id]) continue;
      var dist = d2(p.x, p.z, c.x, c.z);
      if (dist > info.radius + 0.6) continue;
      if (d.fullness <= 0) {
        if (!HINTED['hungry:' + c.id]) {
          HINTED['hungry:' + c.id] = true;
          H.toast(SVG.paw + ' <b>' + esc(d.name) + '</b>가 냄새를 맡지 못한다 — 포만감이 0이다. 음식을 주자');
          if (panelOpen) renderDogPanel();
        }
        continue;
      }
      if (c.grade > info.maxGrade) {
        if (!HINTED['low:' + c.id]) {
          HINTED['low:' + c.id] = true;
          H.toast(SVG.paw + ' <b>' + esc(d.name) + '</b>가 바닥을 맴돈다 — 아직 ' + (GRADES[c.grade] || {}).name + ' 상자 냄새는 좇기 어렵다 (친밀도 Lv.' + (d.level + 1 < 5 ? d.level + 1 : 5) + ')');
        }
        continue;
      }
      discoverChest(c);
    }
  }

  function openNearbyChest(px, pz) {
    var chest = nearbyChest(px, pz);
    if (!chest) return false;
    ST.opened[chest.id] = true; ST.stats.opened++;
    var r = rollReward(chest);
    var S = H.getS();
    S.gold = (S.gold || 0) + r.gold;
    Object.keys(r.mats).forEach(function (k) { S.mats[k] = (S.mats[k] | 0) + r.mats[k]; });
    Object.keys(r.potions).forEach(function (k) { S.potions[k] = (S.potions[k] | 0) + r.potions[k]; });
    var granted = null;
    if (r.gear) { try { granted = H.grantGear(r.gear); } catch (e) {} }
    var rec = chestRecs[chest.id]; if (!rec) rec = ensureChestObject(chest);
    applyChestOpened(chest);
    if (rec) rec.grp.visible = true;
    H.sfx('chest'); H.sfx('gold');
    var gr = GRADES[chest.grade] || GRADES[1];
    H.toast(SVG.chest + ' <b>' + esc(chest.name) + '</b> (' + gr.name + ') — ' + rewardLines(r).map(esc).join(' · '));
    H.floatText(chest.x, H.groundY(chest.x, chest.z) + 1.75, chest.z, '보물 획득!', 'gold');
    try { H.gainExp(r.xp); } catch (e) {}
    H.autosave('checkpoint');
    H.updateHud();
    refreshUI(true);
    try { H.refreshBag(); } catch (e2) {}
    return true;
  }

  /* ──────────────────────────────────────────────────────────────────────
   * #18 급여 · 쓰다듬기
   * ────────────────────────────────────────────────────────────────────── */
  function dogFeed(foodId) {
    var d = ST.dog;
    if (!d.adopted || !foodId) return false;
    var r = RECIPE_BY_ID[foodId], it = ING[foodId], S = H.getS();
    if (!r && !it) return false;
    if (r) { if (dishCount(foodId) <= 0) { H.toast(SVG.paw + ' ' + r.name + '이 없다 — 모닥불에서 요리하자'); return false; } ST.dishes[foodId]--; }
    else { if (ingCount(foodId) <= 0) { H.toast(SVG.paw + ' ' + it.name + '이 없다'); return false; } S.mats[foodId] = Math.max(0, (S.mats[foodId] | 0) - 1); }
    var full = r ? r.dogFull : it.dogFull;
    var xp = r ? FEED_XP : (it.dogXp || 10);
    var before = d.fullness;
    d.fullness = Math.min(FULL_MAX, d.fullness + full);
    var gained = Math.round(d.fullness - before);
    d.lastFedAt = Date.now(); ST.stats.fed++;
    H.sfx('potion');
    H.toast(SVG.paw + ' <b>' + esc(d.name) + '</b> — ' + esc(foodNameOf(foodId)) + ' 냠냠! 포만감 +' + gained + ' (' + Math.round(d.fullness) + '/' + FULL_MAX + ')');
    if (dogGrp) H.floatText(dogPos.x, H.groundY(dogPos.x, dogPos.z) + 1.2, dogPos.z, '포만감 +' + gained, 'heal');
    dogAddXp(xp, 'feed');
    H.autosave('checkpoint');
    refreshUI(true); H.updateHud();
    try { H.refreshBag(); } catch (e) {}
    return true;
  }
  function quickFeed() {
    /* [음식 주기] — 보유 중 포만감 회복이 가장 큰 음식부터 1개 급여 */
    var best = null, bv = -1;
    RECIPES.forEach(function (r) { if (dishCount(r.id) > 0 && r.dogFull > bv) { best = r.id; bv = r.dogFull; } });
    ING_ORDER.forEach(function (id) { if (ingCount(id) > 0 && ING[id].dogFull > bv) { best = id; bv = ING[id].dogFull; } });
    if (!best) { H.toast(SVG.paw + ' 먹을 것이 없다 — 모닥불에서 요리하거나 재료를 모아 오자'); return false; }
    return dogFeed(best);
  }
  function dogPet() {
    var d = ST.dog;
    if (!d.adopted) return false;
    var now = Date.now();
    if (now - (d.petAt || 0) < PET_COOLDOWN_MS) {
      H.toast(SVG.paw + ' <b>' + esc(d.name) + '</b>가 기분 좋게 꼬리를 흔든다 — 잠시 뒤 다시 쓰다듬자');
      return false;
    }
    d.petAt = now; ST.stats.pets++;
    H.sfx('ui');
    H.toast(SVG.paw + ' <b>' + esc(d.name) + '</b>를 쓰다듬었다 — 꼬리를 세차게 흔든다');
    if (dogGrp) H.floatText(dogPos.x, H.groundY(dogPos.x, dogPos.z) + 1.2, dogPos.z, '친밀도 +' + PET_XP, 'heal');
    dogAddXp(PET_XP, 'pet');
    refreshUI(true);
    return true;
  }

  /* ──────────────────────────────────────────────────────────────────────
   * #60 심플 요리
   * ────────────────────────────────────────────────────────────────────── */
  function cookSpotNow() {
    var mode = H.getMode(), p = H.getPlayer();
    if (mode === 'outdoor') { var cf = H.getCampfire(); if (cf && d2(p.x, p.z, cf.x, cf.z) < 2.6) return 'campfire'; }
    if (mode === 'indoor') { if (d2(p.x, p.z, -1.95, -1.8) < 1.45) return 'cabin'; }
    if (mode === 'inn') { if (d2(p.x, p.z, -3.50, 0.0) < 2.1) return 'inn'; }
    return null;
  }
  function canCraft(r) {
    for (var k in r.ing) if (ingCount(k) < r.ing[k]) return false;
    return true;
  }
  function craft(id) {
    var r = RECIPE_BY_ID[id]; if (!r) return false;
    var spot = cookSpotNow();
    if (!spot) { H.toast(SVG.flame + ' 모닥불 · 벽난로 · 화덕 곁에서만 요리할 수 있다'); cookSpot = null; renderCook(); return false; }
    if (!canCraft(r)) { H.toast(SVG.flame + ' 재료가 부족하다 — ' + Object.keys(r.ing).map(function (k) { return ING[k].name + ' ' + ingCount(k) + '/' + r.ing[k]; }).join(' · ')); return false; }
    var S = H.getS();
    Object.keys(r.ing).forEach(function (k) { S.mats[k] = Math.max(0, (S.mats[k] | 0) - r.ing[k]); });
    ST.dishes[id] = (ST.dishes[id] | 0) + 1; ST.stats.crafts++;
    cookSpot = spot;
    H.sfx('pickup'); H.sfx('forge');
    H.toast(SVG.flame + ' <b>' + esc(r.name) + '</b> 완성! — ' + esc(r.eff) + ' · 강아지 포만감 +' + r.dogFull);
    H.floatText(H.getPlayer().x, H.groundY(H.getPlayer().x, H.getPlayer().z) + 1.9, H.getPlayer().z, r.name + ' 완성!', 'heal');
    H.autosave('checkpoint');
    H.updateHud();
    refreshSlots(true);
    renderCook();
    if (panelOpen) renderDogPanel();
    try { H.refreshBag(); } catch (e) {}
    return true;
  }
  function useDish(id) {
    var r = RECIPE_BY_ID[id]; if (!r) return false;
    if (dishCount(id) <= 0) return false;
    ST.dishes[id]--; ST.stats.eaten++;
    var S = H.getS(), p = H.getPlayer();
    var hp0 = S.hp, mp0 = S.mp;
    if (r.hpPct) S.hp = Math.min(S.maxHp, S.hp + S.maxHp * r.hpPct);
    if (r.mpPct) S.mp = Math.min(S.maxMp, S.mp + S.maxMp * r.mpPct);
    var healed = Math.round(S.hp - hp0), manad = Math.round(S.mp - mp0);
    if (healed > 0) H.floatText(p.x, (H.groundY(p.x, p.z) || 0) + 1.9, p.z, '+' + healed, 'heal');
    if (manad > 0) H.floatText(p.x, (H.groundY(p.x, p.z) || 0) + 2.2, p.z, '+' + manad + ' MP', 'heal');
    /* 요리 버프 — 하나만 유지 (새로 먹으면 덮어쓴다) */
    ST.buff = {
      id: r.id, name: r.name,
      atkPct: r.buff.atkPct || 0, defPct: r.buff.defPct || 0, speedPct: r.buff.speedPct || 0,
      untilMs: Date.now() + r.buff.durMs, startedAt: Date.now()
    };
    H.recalc();
    H.sfx('potion');
    H.toast(SVG.flame + ' <b>' + esc(r.name) + '</b> — ' + esc(r.eff) + (healed ? ' (+' + healed + ' HP)' : ''));
    H.autosave('checkpoint');
    H.updateHud();
    refreshSlots(true);
    if (panelOpen) renderDogPanel();
    try { H.refreshBag(); } catch (e) {}
    return true;
  }
  function onCookSlot(si) {
    var cs = cookSlotList();
    var r = cs[si];
    if (r && dishCount(r.id) > 0) { useDish(r.id); return true; }
    openCook(cookSpotNow());
    return true;
  }
  function openCook(spot) {
    cookSpot = spot || cookSpotNow();
    cookOpen = true;
    renderCook();
    return true;
  }
  function closeCook() {
    cookOpen = false; if (dom.cook) dom.cook.classList.add('dk-hidden');
    return false;
  }

  /* ── 요리 버프 — recalcStats 훅 (preStats: 이동 버프 → moveSpeedInfo 전 / postStats: 공격·방어) ── */
  function buffActive() { return !!(ST && ST.buff && ST.buff.untilMs > Date.now()); }
  function preStats(S) { S.walkBuffPct = buffActive() ? (ST.buff.speedPct || 0) : 0; }
  function postStats(S) {
    if (!buffActive()) return;
    if (ST.buff.atkPct) S.atk = Math.round(S.atk * (1 + ST.buff.atkPct) * 10) / 10;
    if (ST.buff.defPct) S.def = Math.round(S.def * (1 + ST.buff.defPct) * 10) / 10;
  }

  /* ──────────────────────────────────────────────────────────────────────
   * 미니맵 마커 (#58 발견한 비밀상자 + 동행 강아지)
   * ────────────────────────────────────────────────────────────────────── */
  function paintMinimap(ctx, X, Z, sc, u, dot, mode, zoneId) {
    var zk = zoneKeyNow(mode, zoneId);
    if (mode === 'east' || mode === 'road' || mode === 'dungeon') {
      CHESTS.forEach(function (c) {
        if (c.zone !== zk) return;
        if (!ST.discovered[c.id]) return;
        var gr = GRADES[c.grade] || GRADES[1];
        dot(X(c.x), Z(c.z), 5.4 * u, ST.opened[c.id] ? '#6b6152' : gr.color, '#17120b');
      });
    }
    if (ST.dog.adopted && isDogZone(mode) && dogGrp && dogGrp.visible) {
      dot(X(dogPos.x), Z(dogPos.z), 4.2 * u, '#f2c96b', '#17120b');
    }
  }

  /* ──────────────────────────────────────────────────────────────────────
   * 이벤트 훅 (act1_combat.js 가 호출)
   * ────────────────────────────────────────────────────────────────────── */
  function zoneTarget(mode, zoneId, px, pz) {
    if (mode === 'east' || mode === 'road' || mode === 'dungeon') {
      if (nearbyChest(px, pz)) return 'secretChest';
    }
    if (mode === 'inn' && d2(px, pz, -3.50, 0.0) < 1.95) return 'innHearth';
    return null;
  }
  function indoorTarget(px, pz) {
    if (H.getMode() !== 'indoor') return null;
    return d2(px, pz, -1.95, -1.8) < 1.35 ? 'cookHearth' : null;
  }
  function onMobKilled(mob) {
    /* 재료 드롭 — 기존 드랍 파이프라인(spawnDrop kind 'mat') 그대로 사용 */
    try {
      var et = (mob && (mob.enemyType || mob.aiType)) || '';
      var x = mob && mob.group ? mob.group.position.x : null, z = mob && mob.group ? mob.group.position.z : null;
      if (x == null || !H.spawnDrop) return;
      var rolls = [];
      if (et === 'field_mouse') rolls.push(['rawMeat', 0.45]);
      else if (et === 'young_wolf' || (mob.type === 'dog' && et !== 'field_mouse')) rolls.push(['rawMeat', 0.62]);
      else if (et === 'ash_slime' || mob.type === 'slime') rolls.push(['mushroom', 0.58]);
      else if (et === 'goblin' || mob.type === 'bandit') rolls.push(['herb', 0.60]);
      else if (et === 'd1_wolf') rolls.push(['rawMeat', 0.65]);
      else if (et === 'd2_miner') rolls.push(['mushroom', 0.62], ['herb', 0.30]);
      else if (et === 'd3_skeleton') rolls.push(['herb', 0.62], ['mushroom', 0.30]);
      else if (mob.isDungeonBoss) rolls.push(['rawMeat', 0.9], ['herb', 0.9], ['mushroom', 0.9]);
      for (var i = 0; i < rolls.length; i++) {
        if (Math.random() < rolls[i][1]) H.spawnDrop(x + (Math.random() * 0.8 - 0.4), z + (Math.random() * 0.8 - 0.4), 'mat', rolls[i][0]);
      }
    } catch (e) { /* 드롭 실패는 무시 */ }
  }
  function onHudUpdated() { refreshSlots(false); }

  function serialize() {
    return {
      v: 1,
      dog: { adopted: !!ST.dog.adopted, type: ST.dog.type, name: ST.dog.name, level: ST.dog.level, xp: ST.dog.xp, fullness: Math.round(ST.dog.fullness * 10) / 10, petAt: ST.dog.petAt || 0, adoptedAt: ST.dog.adoptedAt || 0 },
      dishes: Object.assign({}, ST.dishes),
      discovered: Object.assign({}, ST.discovered),
      opened: Object.assign({}, ST.opened),
      buff: ST.buff ? Object.assign({}, ST.buff) : null,
      meetDismissed: !!ST.meetDismissed,
      stats: Object.assign({}, ST.stats)
    };
  }
  function restore(p) {
    if (!p || typeof p !== 'object') return false;
    if (p.dog && typeof p.dog === 'object') {
      var d = p.dog;
      ST.dog.adopted = !!d.adopted;
      ST.dog.type = DOGS[d.type] ? d.type : null;
      if (ST.dog.adopted && !ST.dog.type) ST.dog.type = 'bau';
      ST.dog.name = d.name ? String(d.name).slice(0, 8) : (ST.dog.type ? DOGS[ST.dog.type].name : '');
      ST.dog.level = clamp(d.level | 0, 1, 5) || 1;
      ST.dog.xp = Number.isFinite(d.xp) ? d.xp : 0;
      ST.dog.fullness = Number.isFinite(d.fullness) ? clamp(d.fullness, 0, FULL_MAX) : FULL_MAX;
      ST.dog.petAt = Number.isFinite(d.petAt) ? d.petAt : 0;
      ST.dog.adoptedAt = Number.isFinite(d.adoptedAt) ? d.adoptedAt : 0;
    }
    if (p.dishes && typeof p.dishes === 'object') {
      RECIPES.forEach(function (r) { if (Number.isFinite(p.dishes[r.id])) ST.dishes[r.id] = Math.max(0, p.dishes[r.id] | 0); });
    }
    if (p.discovered && typeof p.discovered === 'object') {
      ST.discovered = {};
      CHESTS.forEach(function (c) { if (p.discovered[c.id]) ST.discovered[c.id] = true; });
    }
    if (p.opened && typeof p.opened === 'object') {
      ST.opened = {};
      CHESTS.forEach(function (c) { if (p.opened[c.id]) ST.opened[c.id] = true; });
    }
    ST.buff = (p.buff && p.buff.untilMs > Date.now()) ? Object.assign({}, p.buff) : null;
    ST.meetDismissed = !!p.meetDismissed;
    if (p.stats && typeof p.stats === 'object') Object.keys(ST.stats).forEach(function (k) { if (Number.isFinite(p.stats[k])) ST.stats[k] = p.stats[k]; });
    if (H && H.recalc) { try { H.recalc(); } catch (e) {} }
    /* 복원 직후 UI·3D 동기화 — 기존 상자 오브젝트는 씬에서 제거하고 발견분만 다시 만든다 */
    dogLoadedType = null; dogDetect.chest = null;
    if (ST.dog.adopted) { ensureDogVisual(); snapDogToPlayer(); }
    Object.keys(chestRecs).forEach(function (k) {
      try { var r0 = chestRecs[k]; if (r0 && r0.grp && r0.grp.parent) r0.grp.parent.remove(r0.grp); } catch (e0) {}
    });
    chestRecs = {};
    CHESTS.forEach(function (c) { if (ST.discovered[c.id]) ensureChestObject(c); });
    lastZoneKey = null;
    refreshSlots(true);
    if (inited) { renderBadge(); if (panelOpen) renderDogPanel(); if (cookOpen) renderCook(); }
    return true;
  }

  /* ── 가방 아이템(재료·요리) — act1_combat.bagItems 가 이 배열을 이어 붙인다 ── */
  function bagItems() {
    var out = [];
    ING_ORDER.forEach(function (id) {
      var n = ingCount(id); if (n <= 0) return;
      var it = ING[id];
      out.push({ kind: 'mat', id: id, ico: 'leather', svgHtml: it.svg ? SVG[it.svg] : null, img: it.img || null, name: it.name, qty: n, rarity: 'common', sig: '요리 재료 · 강아지 간식 (포만감 +' + it.dogFull + ')', desc: it.id === 'rawMeat' ? '들짐승에게서 얻은 생고기. 모닥불에서 구우면 든든한 구운 고기가 된다.' : (it.id === 'herb' ? '들길에서 캐낸 향긋한 야생 허브. 수프나 스튜의 향을 살린다.' : '숲 그늘에서 딴 들버섯. 구워도 빵에 넣어도 좋다.'), opt: null });
    });
    RECIPES.forEach(function (r) {
      var n = dishCount(r.id); if (n <= 0) return;
      out.push({ kind: 'mat', id: 'dish_' + r.id, ico: 'flame', svgHtml: r.svg ? SVG[r.svg] : null, img: r.img || null, name: r.name, qty: n, rarity: r.id === 'hearty_stew' ? 'rare' : 'uncommon', sig: r.eff, desc: '모닥불에서 갓 만들어 낸 요리. 하단 요리 슬롯에서 먹거나 강아지에게 주면 포만감 +' + r.dogFull + ' · 친밀도가 오른다.', opt: null });
    });
    return out;
  }

  /* ── #82 첫 만남 모달 겹침 방지 — 수령 팝업(《여신의 등불》 · 유품 · 기술서 · 편지 · 쪽지) · 여신 강림 컷신 · 다른 대화 중에는 열지 않는다 ── */
  var MEET_POP_IDS = ['a1ItemPop', 'a1RelicPop', 'a1SkillBookPop', 'a1LetterPop', 'a1NotePop'];
  function receivePopupOpenId() {
    for (var i = 0; i < MEET_POP_IDS.length; i++) {
      var p = document.getElementById(MEET_POP_IDS[i]);
      if (p && !p.classList.contains('a1-hidden')) return MEET_POP_IDS[i];
    }
    return null;
  }
  function cinemaCutsceneActive() {
    try {
      var cs = (window.ACT1_HOOKS && window.ACT1_HOOKS.cinemaState) ? window.ACT1_HOOKS.cinemaState() : null;
      if (cs && cs.active) return 'cinema:' + (cs.kind || '');
    } catch (e) {}
    var ov = document.getElementById('a1FlashVideo');
    if (ov && !ov.classList.contains('a1-hidden') && (ov.classList.contains('is-on') || ov.classList.contains('is-leaving'))) return 'cinema-overlay';
    return null;
  }
  function meetBlockedReason() {
    var cin = cinemaCutsceneActive(); if (cin) return cin;
    var pop = receivePopupOpenId(); if (pop) return pop;
    if (cookOpen) return 'cook';
    try { if (H && H.isBusy && H.isBusy()) return 'busy'; } catch (e) {}
    return null;
  }

  /* ── 첫 만남 트리거 ── */
  function checkMeeting(p) {
    if (ST.dog.adopted || meetOpen) return;
    /* 2026-12-28 — 강아지 첫 만남은 마을 모닥불(야외)에서만. 1→2막 연결 가도(road)에서 좌표가 겹쳐 뜨지 않게 막는다 */
    if (H.getMode() !== 'outdoor') return;
    var cf = H.getCampfire(); if (!cf) return;
    var dist = d2(p.x, p.z, cf.x, cf.z);
    if (dist > 9.0) { armedMeet = true; meetSafeSince = 0; return; }
    if (!armedMeet) return;
    if (dist >= 4.8) { meetSafeSince = 0; return; }
    /* #82 — 팝업/컷신/수령 대화가 떠 있으면 열지 않고, 안전한 유휴 상태가 0.45초 이어질 때만 연다 (팝업 닫힌 뒤 자연스럽게 오픈) */
    var blk = meetBlockedReason();
    if (blk) { meetSafeSince = 0; lastMeetBlock = blk; return; }
    var now = nowMs();
    if (!meetSafeSince) { meetSafeSince = now; return; }
    if (now - meetSafeSince >= MEET_SAFE_MS) { lastMeetBlock = null; openMeet(); }
  }

  /* ── 프레임 갱신 ── */
  function update(dt, t) {
    if (!inited || !H) return;
    if (!qaAttached) attachQA();
    var A = window.A1; if (!A || !A.booted) return;
    var now = Date.now();

    /* 요리 버프 만료 */
    if (ST.buff && ST.buff.untilMs <= now) {
      var bn = ST.buff.name; ST.buff = null;
      try { H.recalc(); } catch (e) {}
      H.toast(SVG.flame + ' 요리 효과가 끝났다 — ' + esc(bn));
      H.updateHud();
      try { H.refreshBag(); } catch (e2) {}
    }

    var mode = H.getMode(), zoneId = H.getZoneId(), p = H.getPlayer();
    var zk = zoneKeyNow(mode, zoneId);
    if (zk !== lastZoneKey) {
      lastZoneKey = zk;
      dogDetect.chest = null;
      if (ST.dog.adopted && isDogZone(mode)) { ensureDogVisual(); snapDogToPlayer(); }
    }

    updateDog(dt, t, mode, p);
    updateChests(dt, t, zk);
    if (ST.dog.adopted) checkDetection();
    else {
      /* #82 — 첫 만남 모달이 떠 있는 동안 수령 팝업·여신 강림 컷신이 시작되면 모달을 비켜 두고, 끝나면 다시 연다 */
      if (meetOpen) {
        var blk2 = cinemaCutsceneActive() || receivePopupOpenId();
        if (blk2) {
          meetOpen = false; if (dom.meet) dom.meet.classList.add('dk-hidden');
          armedMeet = true; meetSafeSince = 0; lastMeetBlock = blk2;
        }
      }
      checkMeeting(p);
    }

    /* 요리 패널 — 불 곁을 벗어나면 자동 닫힘 */
    if (cookOpen) {
      var spot = cookSpotNow();
      if (spot !== cookSpot) { cookSpot = spot; if (spot) renderCook(); else closeCook(); }
    }

    /* 패널이 열려 있으면 ~5Hz 로 갱신 (포만감 감소·음식 수 반영) */
    var nw = nowMs();
    if (nw - lastUI > 200) {
      lastUI = nw;
      if (panelOpen) renderDogPanel();
      renderBadge();
      if (cookOpen) renderCook();
    }
  }

  /* ──────────────────────────────────────────────────────────────────────
   * QA API (A1.dogState / kitchenState / secretChests ...)
   * ────────────────────────────────────────────────────────────────────── */
  function attachQA() {
    var A = window.A1; if (!A || !inited) return;
    qaAttached = true;
    A.dogState = function () {
      var d = ST.dog, info = levelInfo(d.level), nxt = nextLevelInfo(d.level), p = H.getPlayer();
      var zk = zoneKeyNow(H.getMode(), H.getZoneId());
      return {
        adopted: !!d.adopted, type: d.type, name: d.name, level: d.level, xp: d.xp, xpNext: nxt ? nxt.xp : null, title: info.title,
        fullness: Math.round(d.fullness * 10) / 10, fullnessMax: FULL_MAX, hungry: d.fullness <= 0,
        radius: info.radius, maxGrade: info.maxGrade, detectNote: info.note,
        pos: { x: Math.round(dogPos.x * 100) / 100, z: Math.round(dogPos.z * 100) / 100 },
        distToPlayer: Math.round(d2(dogPos.x, dogPos.z, p.x, p.z) * 100) / 100,
        visible: !!(dogGrp && dogGrp.visible), glb: !!dogPos.glb, glbType: dogLoadedType, zone: zk,
        rig: !!(dogRig && dogPos.rig), anim: dogRig ? dogRig.current : null, bones: dogRig ? dogRig.boneNames.length : 0,
        clips: dogRig ? Object.keys(dogRig.actions) : [], animTime: (dogRig && dogRig.current && dogRig.actions[dogRig.current]) ? Math.round(dogRig.actions[dogRig.current].time * 1000) / 1000 : 0,
        runTimeScale: (dogRig && dogRig.actions.run) ? Math.round(dogRig.actions.run.getEffectiveTimeScale() * 100) / 100 : null,
        rigError: dogPos.rigError || null,
        panelOpen: panelOpen, meetOpen: meetOpen, armedMeet: armedMeet,
        badge: (function () { if (!dom.badge) return null; var r = dom.badge.getBoundingClientRect(); return { visible: !dom.badge.classList.contains('dk-hidden') && r.width > 1, left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), hungryClass: dom.badge.classList.contains('is-hungry') }; })(),
        panel: (function () { if (!dom.panel) return null; var r = dom.panel.getBoundingClientRect(); return { visible: !dom.panel.classList.contains('dk-hidden') && r.width > 1, left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
        detect: { chest: dogDetect.chest, active: !!(dogDetect.chest && dogDetect.until > Date.now()) },
        buff: buffActive() ? { id: ST.buff.id, name: ST.buff.name, atkPct: ST.buff.atkPct, defPct: ST.buff.defPct, speedPct: ST.buff.speedPct, remainMs: ST.buff.untilMs - Date.now() } : null,
        stats: Object.assign({}, ST.stats)
      };
    };
    A.kitchenState = function () {
      return {
        dishes: Object.assign({}, ST.dishes), ing: { rawMeat: ingCount('rawMeat'), herb: ingCount('herb'), mushroom: ingCount('mushroom') },
        slots: cookSlotList().map(function (r) { return r ? { id: r.id, name: r.name, count: dishCount(r.id) } : null; }),
        cookOpen: cookOpen, cookSpot: cookSpot, cookSpotNow: cookSpotNow(),
        canCraft: RECIPES.map(function (r) { return { id: r.id, name: r.name, ok: canCraft(r) }; }),
        buff: buffActive() ? { id: ST.buff.id, name: ST.buff.name, atkPct: ST.buff.atkPct, defPct: ST.buff.defPct, speedPct: ST.buff.speedPct, remainMs: ST.buff.untilMs - Date.now() } : null,
        stats: Object.assign({}, ST.stats)
      };
    };
    A.secretChests = function () {
      var zk = zoneKeyNow(H.getMode(), H.getZoneId());
      return CHESTS.map(function (c) {
        var rec = chestRecs[c.id];
        return {
          id: c.id, zone: c.zone, grade: c.grade, gradeName: (GRADES[c.grade] || {}).name, name: c.name, x: c.x, z: c.z,
          discovered: !!ST.discovered[c.id], opened: !!ST.opened[c.id],
          visible: !!(rec && rec.grp && rec.grp.visible), hasObject: !!rec, glb: !!(rec && rec.glb),
          inZone: c.zone === zk, dist: Math.round(d2(H.getPlayer().x, H.getPlayer().z, c.x, c.z) * 100) / 100
        };
      });
    };
    A.dogAdopt = function (typeId, name) { return adoptDog(typeId || 'bau', name || (DOGS[typeId] ? DOGS[typeId].name : '바우')); };
    A.dogOpenMeet = function () { return openMeet(); };
    A.dogMeetBlocked = function () { return meetBlockedReason(); };
    A.dogMeetGuard = function () { return { blocked: meetBlockedReason(), meetOpen: meetOpen, armedMeet: armedMeet, safeMs: meetSafeSince ? Math.round(nowMs() - meetSafeSince) : 0, lastBlock: lastMeetBlock, safeThresholdMs: MEET_SAFE_MS }; };
    A.dogRigInfo = function () {
      if (!dogRig) return null;
      return {
        type: dogRig.type, bones: dogRig.boneNames.length, boneNames: dogRig.boneNames.slice(),
        clips: dogRig.clips.map(function (c) { return { name: c.name, duration: c.duration, tracks: c.tracks.length }; }),
        weightStats: dogRig.weightStats, current: dogRig.current, animTime: dogRig.current && dogRig.actions[dogRig.current] ? dogRig.actions[dogRig.current].time : 0,
        skinned: !!dogRig.mesh.isSkinnedMesh, bound: !!dogRig.bound, scaleH: dogRig.group.scale.x
      };
    };
    /* QA — 클립을 원하는 시점으로 고정해 캡처 (테스트 전용) */
    A.dogForceAnim = function (name, time) {
      if (!dogRig || !dogRig.actions[name]) return false;
      dogRig.mixer.stopAllAction();
      var a = dogRig.actions[name]; a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.setEffectiveTimeScale(1); a.play();
      dogRig.current = name; dogAnimName = name;
      dogRig.mixer.setTime(Number(time) || 0);
      return true;
    };
    A.dogAnimNow = function () { return { name: dogAnimName, current: dogRig ? dogRig.current : null, time: dogRig && dogRig.current && dogRig.actions[dogRig.current] ? dogRig.actions[dogRig.current].time : 0 }; };
    A.dogMeetPick = function (id) { if (DOGS[id]) { meetPick = id; renderMeet(); } return meetPick; };
    A.dogMeetConfirm = function (name) { if (name && dom.meetName) dom.meetName.value = name; return confirmMeet(); };
    A.dogMeetLater = function () { return meetLater(); };
    A.dogSetFullness = function (v) { ST.dog.fullness = clamp(Number(v) || 0, 0, FULL_MAX); renderBadge(); if (panelOpen) renderDogPanel(); return ST.dog.fullness; };
    A.dogSetLevel = function (lv) { ST.dog.level = clamp(lv | 0, 1, 5); renderBadge(); if (panelOpen) renderDogPanel(); return ST.dog.level; };
    A.dogSetXp = function (n) { ST.dog.xp = Math.max(0, Number(n) || 0); return ST.dog.xp; };
    A.dogFeed = function (id) { return dogFeed(id); };
    A.dogQuickFeed = function () { return quickFeed(); };
    A.dogPet = function () { return dogPet(); };
    A.dogPanel = function (on) { return setPanelOpen(on === undefined ? !panelOpen : !!on); };
    A.cookOpen = function () { return openCook(cookSpotNow()); };
    A.cookClose = function () { return closeCook(); };
    A.cookRecipe = function (id) { return craft(id); };
    A.useDish = function (id) { return useDish(id); };
    A.dogResetHints = function () { HINTED = {}; return true; };
    A.dogSimulateDetect = function () { checkDetection(); return A.secretChests().filter(function (c) { return c.discovered && !c.opened && c.inZone; }).map(function (c) { return c.id; }); };
    /* #57 QA — 숨은 비밀상자 등급별 장비 보상 미리보기(뽑기 없음) */
    A.secretChestBalance = function () { return { byGrade: JSON.parse(JSON.stringify(GRADE_GEAR_KEY)), grades: CHESTS.map(function (c) { return { id: c.id, zone: c.zone, grade: c.grade, gradeName: (GRADES[c.grade] || {}).name, gearRarity: GRADE_GEAR_KEY[c.grade] || null }; }) }; };
    A.qaChestRewardProbe = function (grade, n) {
      var out = { grade: grade, n: n | 0 || 200, gear: {}, gearRarity: {} };
      for (var i = 0; i < out.n; i++) {
        var r = rollReward({ grade: grade });
        if (r.gear) { out.gear[r.gear] = (out.gear[r.gear] || 0) + 1; var gi = (H && H.gearInfo) ? H.gearInfo(r.gear) : null; var rk = gi ? gi.rarity : '?'; out.gearRarity[rk] = (out.gearRarity[rk] || 0) + 1; }
      }
      return out;
    };
  }

  /* ──────────────────────────────────────────────────────────────────────
   * init / 노출
   * ────────────────────────────────────────────────────────────────────── */
  function init(hooks) {
    if (inited) return true;
    H = hooks || {};
    ST = freshState();
    inited = true; qaAttached = false;
    try { buildDom(); } catch (e) { window.__A1DK_ERROR = String(e && e.message || e); }
    lastZoneKey = null; lastSlotSig = '';
    try { hookHudLayoutOnce(); } catch (e1) {}
    try { layoutBadge(); } catch (e2) {}
    try { attachQA(); } catch (e3) {}
    return true;
  }

  window.Act1DogKitchen = {
    MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION,
    _rig: DOG_RIG,   /* QA — 4족 리깅 라이브러리(단위 테스트용 노출) */
    init: init, update: update,
    zoneTarget: zoneTarget, indoorTarget: indoorTarget,
    openCook: openCook, closeCook: closeCook, onCookSlot: onCookSlot,
    onMobKilled: onMobKilled, onHudUpdated: onHudUpdated,
    serialize: serialize, restore: restore, bagItems: bagItems,
    preStats: preStats, postStats: postStats,
    paintMinimap: paintMinimap,
    openNearbyChest: openNearbyChest,
    _state: function () { return ST; },
    _icons: SVG,
    DOGS: DOGS, CHESTS: CHESTS, RECIPES: RECIPES, LEVELS: LEVELS
  };
})();
