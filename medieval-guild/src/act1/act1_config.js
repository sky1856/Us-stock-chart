/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — 외진 오두막 · 작은 고향 마을 · 초보 사냥터
 * act1_config.js — 데이터 기준표 (4직업 · 유품 5단계 · 몬스터 3종 · 퀘스트 3단계 · 재료)
 * 전역: window.Act1Config (클래식 스크립트 — Three.js r147 전역 THREE와 함께 동작)
 * ========================================================================== */
(function () {
  'use strict';

  var ACT1 = {};

  ACT1.VERSION = '1.0.0';
  ACT1.TITLE = '꺼져가는 등불의 순례';
  ACT1.ACT_LABEL = '1막 · 외진 오두막과 작은 고향';

  /* ------------------------------------------------------ 모험자 기본값 · 아버지의 유품 회상 훅
   * index.html 노을 절벽에서 고른 class·gender(m|f)·name 이 URL 쿼리로 들어온다.
   * (파라미터 없이 직접 열어도 기본값으로 안전하게 시작)
   * · FATHER_FLASH : 오두막 참나무 상자 상호작용 시
   *   ① window.ACT1_HOOKS.playFatherFlashback(done) 에 3D 컷신 모듈이 등록돼 있으면 그것을 먼저 재생,
   *   ② 없으면 내장 1.5초 정적 연출("등불이 꺼져 가던 밤, 오두막엔 오래된 편지와 상자 하나만 남았다.") → Lv 1 아버지의 유품 수령 팝업.
   *   AI 영상 파일·<video> 미사용(영상 요청 0 · 404 0 · 추가 MB 0). */
  ACT1.DEFAULT_HERO = { gender: 'm', name: '아셀' };
  ACT1.FATHER_FLASH = {
    id: 'father-leaving',
    enabled: true,
    hookName: 'playFatherFlashback',
    holdMs: 1500,
    fadeMs: 320,
    line: '등불이 꺼져 가던 밤, 오두막엔 오래된 편지와 상자 하나만 남았다.',
    sub: '오래된 오두막, 참나무 상자에서 아버지의 유품을 꺼낸다.'
  };

  /* ------------------------------------------------------------------ 직업 4종
   * 모험자 스탯: hp/mp/atk/def/speed/crit. 레벨당 성장 growth.
   * 공격: type 'melee' | 'ranged' · range(사거리 m) · arc(부채꼴 rad) · cd(초) · mult(배율)
   * 강공격 heavy: 같은 형식 + windup(전조 초) · mpCost · aoe(반경 m, 원거리 폭발)
   * 구르기 dodge: dist · dur · iframes(무적 초) · cd
   * ------------------------------------------------------------------------ */
  ACT1.CLASSES = {
    warrior: {
      id: 'warrior', name: '전사', epithet: '잿빛 기사의 후예', icon: 'sword',
      color: '#c9a44c', cloak: '#5a4630', cloth: '#6f5236', trim: '#d8b46a',
      desc: '묵직한 한 방과 단단한 몸. 녹슨 아버지의 쇠검을 쥐면 자루가 손에 익는다.',
      base: { hp: 128, mp: 40, atk: 17, def: 6, speed: 4.55, crit: 0.05 },
      growth: { hp: 15, mp: 4, atk: 2.6, def: 1.15 },
      attack: { type: 'melee', range: 2.45, arc: 2.25, cd: 0.50, mult: 1.0, mpCost: 0, mpGain: 4 },
      heavy: { type: 'melee', range: 3.15, arc: 3.7, cd: 1.6, mult: 2.05, mpCost: 0, windup: 0.24, knock: 3.4 },
      dodge: { cd: 0.85, dist: 3.3, dur: 0.26, iframes: 0.34 },
      mpRegen: 2.2,
      hint: '기본 공격은 넓은 베기, 강공격은 전방을 쓸어 버리는 회전 베기.'
    },
    mage: {
      id: 'mage', name: '마법사', epithet: '금 간 수정의 계승자', icon: 'staff',
      color: '#8fb4e8', cloak: '#2c3556', cloth: '#3b4670', trim: '#d8b46a',
      desc: '멀리서 쏘는 비전 탄환과 폭발하는 화염. 체력은 가볍지만 화력은 크다.',
      base: { hp: 88, mp: 92, atk: 18, def: 3, speed: 4.35, crit: 0.08 },
      growth: { hp: 10, mp: 9, atk: 3.0, def: 0.7 },
      attack: { type: 'ranged', range: 9.5, cd: 0.62, mult: 0.95, mpCost: 4, projectile: 'arcane', speed: 24 },
      heavy: { type: 'ranged', range: 9.5, cd: 2.2, mult: 1.9, mpCost: 14, projectile: 'fireorb', speed: 18, aoe: 2.5, windup: 0.30 },
      dodge: { cd: 1.0, dist: 2.8, dur: 0.26, iframes: 0.32 },
      mpRegen: 5.5,
      hint: '기본 공격은 비전 탄환, 강공격은 착탄 지점에서 터지는 화염구.'
    },
    rogue: {
      id: 'rogue', name: '도적', epithet: '그림자에 익은 손', icon: 'daggers',
      color: '#d08a7a', cloak: '#3a2626', cloth: '#2c2523', trim: '#b9a58a',
      desc: '빠른 연격과 높은 치명타. 짧은 사거리를 발놀림으로 벌충한다.',
      base: { hp: 104, mp: 48, atk: 15, def: 4, speed: 5.35, crit: 0.22 },
      growth: { hp: 12, mp: 4.5, atk: 2.35, def: 0.85 },
      attack: { type: 'melee', range: 2.1, arc: 1.9, cd: 0.32, mult: 0.82, mpCost: 0, mpGain: 5 },
      heavy: { type: 'melee', range: 2.95, arc: 3.2, cd: 1.25, mult: 1.7, mpCost: 0, windup: 0.14, knock: 2.2, dash: 2.4 },
      dodge: { cd: 0.62, dist: 3.6, dur: 0.22, iframes: 0.30 },
      mpRegen: 2.6,
      hint: '기본 공격은 쌍단검 연격, 강공격은 앞으로 파고드는 십자 베기.'
    },
    ranger: {
      id: 'ranger', name: '궁수', epithet: '숲바람의 사냥꾼', icon: 'bow',
      color: '#a8c37a', cloak: '#33452b', cloth: '#5a5a3a', trim: '#d8c08a',
      desc: '긴 사거리의 화살로 먼저 맞히고, 발걸음으로 거리를 만든다.',
      base: { hp: 98, mp: 55, atk: 16, def: 4, speed: 4.95, crit: 0.15 },
      growth: { hp: 11, mp: 5.5, atk: 2.6, def: 0.85 },
      attack: { type: 'ranged', range: 11.5, cd: 0.55, mult: 0.9, mpCost: 1.5, projectile: 'arrow', speed: 30 },
      heavy: { type: 'ranged', range: 12.5, cd: 1.9, mult: 1.9, mpCost: 8, projectile: 'pierce', speed: 34, aoe: 1.5, pierce: 3, windup: 0.24 },
      dodge: { cd: 0.78, dist: 3.4, dur: 0.24, iframes: 0.32 },
      mpRegen: 3.6,
      hint: '기본 공격은 화살, 강공격은 적을 꿰뚫는 관통 화살.'
    }
  };
  ACT1.CLASS_ORDER = ['warrior', 'mage', 'rogue', 'ranger'];

  /* ------------------------------------------------------- 아버지의 유품 5단계
   * 1막: Lv 1 → Lv 12 (2단계) 미리 체험. 3~5단계는 2~5막에서 자연 획득.
   * 판매 불가 · 분해 불가 · 실패/파괴 0%(100% 확정 강화).
   * ------------------------------------------------------------------------ */
  ACT1.HEIRLOOM = {
    warrior: [
      { name: '녹슨 아버지의 쇠검', lv: 1, desc: '오두막 참나무 상자에 남겨진 낡은 검. 날은 무디고 녹이 슬었지만, 자루를 쥐면 이상할 만큼 손에 익숙하다.' },
      { name: '연마된 가문의 검', lv: 12, desc: '화덕의 불로 녹을 벗겨내자 지워지지 않은 가문의 깃발 문장이 모습을 드러냈다.' },
      { name: '서약의 문장검', lv: 24, desc: '왕실을 지키던 옛 기사의 서약. 푸른 마석이 박힌 가드 너머로 희미한 온기가 전해진다.' },
      { name: '등불을 품은 성검', lv: 36, desc: '잠들었던 고대 룬이 빛을 되찾았다. 어둠이 짙을수록 칼날 위의 금빛은 더 선명해진다.' },
      { name: '여명의 대성검', lv: 45, desc: '꺼지지 않는 불씨가 검신에 깃들었다. 누군가의 오랜 기도가, 이제 어둠에 잠식된 그 이름을 부른다.' }
    ],
    mage: [
      { name: '금 간 참나무 지팡이', lv: 1, desc: '오두막 벽에 기대 놓았던 옛 지팡이. 금이 간 수정 끝에서 희미한 온기가 식지 않고 남았다.' },
      { name: '닦인 수정 지팡이', lv: 12, desc: '화덕의 온기로 금 간 수정을 다잡자, 흐릿하던 빛이 맑은 물빛으로 되살아났다.' },
      { name: '서약의 룬 지팡이', lv: 24, desc: '왕실을 지키던 옛 기사의 서약. 푸른 마석이 박힌 자루 너머로 희미한 온기가 전해진다.' },
      { name: '등불을 품은 성지팡이', lv: 36, desc: '잠들었던 고대 룬이 빛을 되찾았다. 어둠이 짙을수록 수정 위의 금빛은 더 선명해진다.' },
      { name: '여명의 대성지팡이', lv: 45, desc: '꺼지지 않는 불씨가 수정에 깃들었다. 누군가의 오랜 기도가, 이제 어둠에 잠식된 그 이름을 부른다.' }
    ],
    rogue: [
      { name: '이빨 나간 쌍단검', lv: 1, desc: '낡은 천에 감싸 숨겨 두었던 쌍단검. 손잡이 가죽은 닳았지만 무게중심이 기묘하게 맞는다.' },
      { name: '벼려진 가문의 단검', lv: 12, desc: '화덕의 불에 담금질하자 이 빠진 날이 은빛으로 곧게 서고, 손잡이에 가문의 문장이 새겨졌다.' },
      { name: '서약의 그림자 날', lv: 24, desc: '왕실을 지키던 옛 기사의 서약. 푸른 마석이 박힌 칼등 너머로 희미한 온기가 전해진다.' },
      { name: '등불의 쌍인', lv: 36, desc: '잠들었던 고대 룬이 빛을 되찾았다. 어둠이 짙을수록 두 칼날 위의 금빛은 더 선명해진다.' },
      { name: '여명의 쌍성검', lv: 45, desc: '꺼지지 않는 불씨가 두 칼날에 깃들었다. 누군가의 오랜 기도가, 이제 어둠에 잠식된 그 이름을 부른다.' }
    ],
    ranger: [
      { name: '느슨한 사냥 나무활', lv: 1, desc: '세월을 버틴 묵은 주목나무 활. 시위는 느슨해졌으나 당길 때마다 숲바람이 귓가를 스친다.' },
      { name: '조율된 주목나무 활', lv: 12, desc: '화덕 곁에서 시위를 새로 조이자, 묵은 주목나무가 오래된 활시위 소리를 되찾았다.' },
      { name: '서약의 사파이어 활', lv: 24, desc: '왕실을 지키던 옛 기사의 서약. 푸른 마석이 박힌 활고자 너머로 희미한 온기가 전해진다.' },
      { name: '등불의 성궁', lv: 36, desc: '잠들었던 고대 룬이 빛을 되찾았다. 어둠이 짙을수록 활 위의 금빛은 더 선명해진다.' },
      { name: '여명의 대성궁', lv: 45, desc: '꺼지지 않는 불씨가 시위에 깃들었다. 누군가의 오랜 기도가, 이제 어둠에 잠식된 그 이름을 부른다.' }
    ]
  };

  /* 단계별 공격력 보너스(유품 기준) · 빛깔 · 강화 비용. 1단계는 획득만(무료).
   * 2026-12-27 정본 정렬 — 기획서 `notes/darksalt-lantern-pilgrimage-plan.md` 아버지의 유품 5단계 전투 능력치
   *   (Lv 1 +18 · Lv 12 +52 · Lv 24 +115 · Lv 36 +210 · Lv 45 +340).
   *   이 표가 팝업 표시·가방 시그·실제 스탯(equipBonus)의 단일 진실 원천이다. */
  ACT1.TIER_ATK = [18, 52, 115, 210, 340];
  ACT1.TIER_GLOW = ['#c9a44c', '#e8eef8', '#7fb2ff', '#ffd76a', '#ffb347'];
  ACT1.TIER_LABEL = ['Lv 1', 'Lv 12', 'Lv 24', 'Lv 36', 'Lv 45'];
  ACT1.UPGRADE_COSTS = {
    2: { lv: 12, mats: { rustIron: 8, roughLeather: 4 }, gold: 150 },
    3: { lv: 24, mats: { steelIngot: 10, blueCrystal: 3 }, gold: 600 },
    4: { lv: 36, mats: { starlightOre: 8, officerToken: 2 }, gold: 2000 },
    5: { lv: 45, mats: { eternalEmber: 1, relicShard: 3 }, gold: 5000 }
  };

  /* ---------------------------------------------------------------- 재료·골드 */
  ACT1.MATERIALS = {
    rustIron: { id: 'rustIron', name: '녹슨 철조각', icon: 'iron', color: '#9a8f84', act: 1, desc: '들판의 잡동사니와 버려진 쇠붙이에서 주워 모은 오래된 철조각.' },
    roughLeather: { id: 'roughLeather', name: '거친 가죽', icon: 'leather', color: '#a8764a', act: 1, desc: '들개의 털가죽을 말려 다듬은 거친 가죽. 두르면 자루가 미끄러지지 않는다.' },
    /* #60 심플 요리 재료 — 들짐승·슬라임·고블린에게서 드랍 (구운 고기 · 허브 수프 · 야채 빵 · 든든한 스튜) */
    rawMeat: { id: 'rawMeat', name: '생고기', icon: 'meat', color: '#b8473c', act: 1, desc: '들짐승에게서 얻은 생고기. 모닥불에서 구우면 든든한 구운 고기가 된다.' },
    herb: { id: 'herb', name: '야생 허브', icon: 'herb', color: '#7fae5a', act: 1, desc: '들길에서 캐낸 향긋한 야생 허브. 수프나 스튜의 향을 살린다.' },
    mushroom: { id: 'mushroom', name: '들버섯', icon: 'mushroom', color: '#8a5230', act: 1, desc: '숲 그늘에서 딴 들버섯. 구워도 빵에 넣어도 좋다.' },
    steelIngot: { id: 'steelIngot', name: '강철 주괴', icon: '▰', color: '#b7c0c9', act: 2, desc: '2~3막 폐광산·늪지에서 얻는 단단한 강철 덩이.' },
    blueCrystal: { id: 'blueCrystal', name: '푸른 마석', icon: '◆', color: '#6fa8ff', act: 2, desc: '2~3막 폐광산·늪지에서 얻는 푸른 마력 결정.' },
    starlightOre: { id: 'starlightOre', name: '성광 광석', icon: '✦', color: '#ffe08a', act: 4, desc: '4막 적 간부가 지니고 있는 별빛이 밴 광석.' },
    officerToken: { id: 'officerToken', name: '적 간부 증표', icon: 'token', color: '#b4503f', act: 4, desc: '4막 적 간부를 쓰러뜨려 얻는 증표.' },
    eternalEmber: { id: 'eternalEmber', name: '꺼지지 않는 불씨', icon: 'ember', color: '#ff9a3c', act: 5, desc: '5막 진입 전 최종 각성에 쓰이는 마지막 불씨.' },
    relicShard: { id: 'relicShard', name: '성유물 파편', icon: '❖', color: '#d8c89a', act: 5, desc: '5막 진입 전 최종 각성에 쓰이는 성유물 조각.' }
  };

  /* ------------------------------------------------------------- 초보 몬스터 3종 */
  ACT1.MONSTERS = {
    dog: {
      id: 'dog', name: '들개', lv: 2, hp: 34, atk: 11, def: 0, speed: 4.25, radius: 0.55, height: 1.5,
      aggro: 5.2, attackRange: 1.7, windup: 0.50, recover: 0.62, cd: 1.05, lunge: 0.55,
      exp: 18, gold: [7, 13],
      drops: [{ id: 'roughLeather', chance: 0.66, qty: [1, 1] }, { id: 'rustIron', chance: 0.18, qty: [1, 1] }],
      color: '#5b4a3c', accent: '#c9924a',
      label: '굶주린 들개'
    },
    slime: {
      id: 'slime', name: '잿빛 슬라임', lv: 3, hp: 48, atk: 14, def: 2, speed: 2.65, radius: 0.62, height: 1.35,
      aggro: 4.2, attackRange: 1.65, windup: 0.66, recover: 0.86, cd: 1.4, lunge: 0.35,
      exp: 22, gold: [8, 14],
      drops: [{ id: 'rustIron', chance: 0.74, qty: [1, 1] }, { id: 'roughLeather', chance: 0.08, qty: [1, 1] }],
      color: '#7f8a92', accent: '#aebfc8',
      label: '잿빛 슬라임'
    },
    bandit: {
      id: 'bandit', name: '들판 도적', lv: 5, hp: 86, atk: 19, def: 4, speed: 3.7, radius: 0.56, height: 1.85,
      aggro: 6.2, attackRange: 1.9, windup: 0.62, recover: 0.8, cd: 1.2, lunge: 0.6,
      exp: 42, gold: [22, 34],
      drops: [{ id: 'rustIron', chance: 0.85, qty: [1, 2] }, { id: 'roughLeather', chance: 0.5, qty: [1, 1] }],
      color: '#3c3a36', accent: '#a3362c',
      label: '들판 도적'
    }
  };

  /* ------------------------------------------------------ 몬스터 AI 밸런스 (2026-12-26 박지훈 님 "몹이 너무 달려들더라")
   *  · 인식(aggro) 반경 — 기존 8.5/7.5/9.5 → 약 60~65% (5.2/4.2/6.2) · 초보 몹(들개·슬라임)은 더 짧게
   *  · 동시 추격 상한 maxChasers 3 — 한 번에 최대 3마리만 달려들고 나머지는 대기·배회(개떼 방지)
   *  · 리쉬 leashDist — 스폰 지점에서 이 거리 이상 멀어지면 즉시 해제 후 제자리 복귀(타입별 leashMul)
   *  · 안전지대(VILLAGE_SAFE_ZONE) 경계·플레이어 안전지대 진입 → 즉시 어그로 해제
   *  · 첫 공격 텀 firstAttackDelay — 달려든 직후 바로 두들기지 않고 짧은 준비 동작 후 첫 공격
   *  · 재인식 쿨 calmTime — 어그로가 풀린 직후 이 시간 동안은 다시 달려들지 않는다 */
  ACT1.AGGRO = {
    maxChasers: 3,
    leashDist: 11.0,
    firstAttackDelay: 0.85,
    calmTime: 2.6,
    reAggroDelay: 0.55,
    returnSpeedMul: 1.15,
    safeMargin: 0.45,
    byType: {
      dog: { aggroMul: 1.0, leashMul: 1.0, firstAttackDelay: 0.80 },
      slime: { aggroMul: 1.0, leashMul: 0.9, firstAttackDelay: 0.95 },
      bandit: { aggroMul: 1.0, leashMul: 1.15, firstAttackDelay: 0.85 }
    }
  };

  /* ----------------------------------------------------------------- 1막 메인 퀘스트 10단계 (#55 · 2026-12-28 확정)
   * 순차 정렬(QUEST_ORDER = 0..9) — 의뢰는 사람(촌장·브란)에게, 여신 초코는 등불·축복만 하사.
   *  1. 오두막의 참나무 상자   (idx 0) — 유품 수령
   *  2. 촌장님께 온 편지       (idx 1) — 촌장집 편지 전달 · 기본 기술서
   *  3. 광장 중앙의 빛         (idx 2) — 빛기둥 접근 → 13.5초 여신 강림 → 《여신의 등불》
   *  4. 동쪽 들판의 소란       (idx 3) — 촌장 보고 후 들짐승 5마리
   *  5. 화덕으로 가는 길       (idx 4) — 촌장 복귀 보고 → 브란 안내
   *  6. 고블린 야영지의 불씨   (idx 5) — 브란 의뢰 · 고블린 3마리 소탕 · 빼앗긴 재료 회수
   *  7. 아버지의 문장         (idx 6) — 유품 연마 → 촌장 급한 호출
   *  8. 사라진 사람들         (idx 7) — 촌장 망루 실종 조사 의뢰
   *  9. 잿빛 깃발 · 정찰대장   (idx 8) — 동쪽 망루 정찰대장 토벌 · 단서 확보
   * 10. 아덴성으로 향하는 길   (idx 9) — 촌장 최종 보고 → 《아덴성으로 향하는 2막이 열린다》 */
  ACT1.QUESTS = [
    { id: 1, title: '오두막의 참나무 상자', text: '아버지의 유품을 받아 들다', sub: '오두막 · 참나무 상자', target: 1 },
    { id: 2, title: '촌장님께 온 편지', text: '촌장집에서 아버지의 편지를 전하다', sub: '작은 고향 마을 북쪽 · 촌장집', target: 1 },
    { id: 3, title: '광장 중앙의 빛', text: '광장 중앙의 빛기둥에 가까이 가다', sub: '촌장님이 말한 알 수 없는 빛', target: 1 },
    { id: 4, title: '동쪽 들판의 소란', text: '촌장님께 들짐승 소식을 듣고 들짐승 5마리 물리치기', sub: '동쪽 초보 사냥터 · 들쥐 · 잿빛 슬라임 · 어린 늑대', target: 5 },
    { id: 5, title: '화덕으로 가는 길', text: '촌장님께 보고하고 대장장이 브란을 찾아가다', sub: '대장간 · 브란의 화덕', target: 1 },
    { id: 6, title: '고블린 야영지의 불씨', text: '브란의 부탁 — 고블린 야영지 소탕 · 빼앗긴 재료 회수', sub: '소나무 숲 언덕 · 떠돌이 고블린', target: 2 },
    { id: 7, title: '아버지의 문장', text: '유품을 연마하고 촌장님이 부르시는 곳으로 돌아가다', sub: '대장간 화덕 · 아버지의 유품 연마', target: 1 },
    { id: 8, title: '사라진 사람들', text: '촌장님께 동쪽 망루의 실종 소식을 듣다', sub: '촌장집 · 촌장님', target: 1 },
    { id: 9, title: '잿빛 깃발 · 정찰대장', text: '동쪽 망루의 정찰대장을 토벌하고 단서를 챙기다', sub: '동쪽 초보 사냥터 끝 · 낡은 망루 폐허', target: 1 },
    { id: 10, title: '아덴성으로 향하는 길', text: '정찰대장의 단서를 촌장님께 최종 보고하다', sub: '촌장집 · 1막 최종 보고', target: 1 }
  ];
  ACT1.QUEST_ORDER = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  /* ------------------------------------------------------ #54 여신 강림 · 《등불의 가호》 15분 버프
   *  · 촌장님 대화(2단계) 완료 전에는 성소 여신 비노출(빈 성소 · 은은한 잠든 빛)
   *  · 촌장 대화 완료 후 광장 중앙(0, 0.5)에 빛기둥 → 4m 접근 시 13.5초 강림 → 여신 성소 상주 + 《여신의 등불》
   *  · 이후 여신에게 말 걸기: HP/MP 풀 회복 + 15분 《등불의 가호》 (공격력 +10% · 방어력 +10% · 경험치 +15%) */
  ACT1.PILLAR = { x: 0.0, z: 0.5, r: 4.0, height: 9.0, radius: 0.72 };
  ACT1.GODDESS_BUFF = {
    id: 'lantern_grace', name: '등불의 가호', durationMs: 15 * 60 * 1000,
    atkMul: 1.10, defMul: 1.10, expMul: 1.15,
    desc: 'HP·MP 완전 회복 · 15분간 공격력 +10% · 방어력 +10% · 경험치 +15%'
  };

  /* ------------------------------------------------------ 촌장집(촌장의 서재) — 고향 마을 북쪽 민가
   * · 3D 실내는 act1_chief_house_darkengine.js (PR #762 · 8.0×6.8m · 아덴 지도 책상 · 봉랍 편지)
   * · 문 좌표는 마을 민가(cottageNorth 2.4,-14.2 · w5.4 d4.3 · doorX 0.06 · ry −0.1618) 정면 실측값이다.
   * · 퇴장 스폰은 민가 충돌체(r3.5 + 플레이어 0.45) 밖 4.05m 지점. */
  ACT1.CHIEF_HOUSE = {
    name: '촌장집',
    building: { x: 2.4, z: -14.2, ry: -0.1618 },
    door: { x: 2.113, z: -12.068, r: 2.45 },
    exit: { x: 1.86, z: -10.19, yaw: -0.134 },
    chief: { x: 0.62, z: -2.60, r: 2.72, yaw: 0 },   /* 2026-12-27 — 촌장집 실내 책상 뒤(0.62,-2.60) · yaw=0(+Z 남쪽 응대) · .glb 1명 */
    doorIn: { x: 4.0, z: 1.515, r: 1.45 },
    spawn: { x: 2.82, z: 1.52, yaw: -2.59 },
    glb: './assets/glb/npc-village-chief.glb',
    height: 1.78,
    chiefName: '촌장',
    greeting: '…자네 왔는가. 네 아버지가 남긴 편지를 맡겨 두었지. 이제 자네가 찾아왔으니 돌려주겠네.',
    afterLine: '편지는 잘 보았나? 네 아버지는 끝까지 고향을 지킨 기사였네. 브란의 화덕과 동쪽 초원을 잊지 말게.',
    letter: {
      name: '아버지의 편지',
      tier: '봉랍 봉인 — 아버지의 필적',
      desc: '“아들아, 이 등불이 아직 꺼지지 않았다면 내가 지킬 것이 남아 있다는 뜻이다. 마을 대장간의 브란을 찾아가고, 동쪽 초원의 짐승들을 정리하며 네 힘을 길러라. 그리고 아덴 왕성으로 향하는 길을 잃지 마라. — 아버지가”'
    }
  };

  /* ------------------------------------------------------ 서브 퀘스트 3종 (선택 추적)
   * 퀘스트 선택기(주 퀘스트 / 서브 퀘스트 탭)에서 [추적]을 고르면 금줄이 이 퀘스트의 목표를 가리킨다. */
  ACT1.SUB_QUESTS = [
    { id: 'goddess', title: '광장의 여신 초코', text: '광장 모닥불 곁 여신 초코에게 기도', sub: '그 등불은 아직 꺼지지 않았어', target: 1 },
    { id: 'well', title: '우물물 한 모금', text: '마을 우물물 마시기', sub: '강돌 우물에서 갈증을 달랜다', target: 1 },
    { id: 'forge', title: '대장간 화덕 견학', text: '대장간 화덕 살펴보기', sub: '브란의 화덕을 둘러본다', target: 1 }
  ];

  /* ------------------------------------------------------ 여신 초코 사당 (광장 모닥불 곁)
   * 2026-12-27 (#35) — 2D 평면 이미지 제거 · 3D 정본 여신 v3 3파츠 조립:
   *   두상 .glb(goddess-choco-v3-head-sf3d) + 몸체 .glb(goddess-choco-v3-body-sf3d) + 다크엔진 절차 헤어(hair_darkengine.js · 달빛 백금 long)
   *   좌표·스케일은 viewer-heroine-3part.html CHARACTERS.goddess 와 1:1 (목선 스냅 정렬 · 두 피벗 rotation.y = π). */
  ACT1.GODDESS = {
    id: 'choco-goddess',
    name: '여신 초코',
    x: 4.0, z: 0.35, r: 2.35,
    autoR: 4.0,   // 2026-12-25 지시: 강림 시네마 자동 트리거는 '마을 입구'가 아니라 광장 중앙 여신 성소 바로 앞 반경 ~4m 도달 시
    parts: {
      head: './assets/models/goddess-choco-v3-head-sf3d.glb',
      body: './assets/models/goddess-choco-v3-body-sf3d.glb'
    },
    hair: { style: 'long', color: 'platinum', wind: true },
    bodyScale: 1.551, bodyY: 0.770, bodyZ: 0.0,
    headScale: 0.470, headY: 1.4905, headZ: 0.0825,
    frame: { cx: 0.000, cy: 0.160, cz: -0.090, rx: 0.220, ry: 0.286, rz: 0.202, napeZ: 0.104, collarZ: 0.142, backZ: 0.164, tipZ: 0.194, shoulderZ: -0.232, chestZ: -0.336 },
    skinColor: 0xEBDDD2,
    faceYaw: -1.533,   /* 광장 중앙(0, 0.5)을 향해 서서 기도하는 이를 내려다보는 방향 (조립체 정면 = +Z) */
    height: 2.85,     /* 사당 조각상 실측 키 — 기존 성소 안내·카메라 높이 기준 유지 */
    bob: 0.035,
    blessing: '그 등불은 아직 꺼지지 않았어. 내가 네 길을 비춰 줄게.'
  };

  /* 레벨 1→10 경험치 테이블: 레벨 n에서 n+1로 가는 데 필요한 경험치
   * 2026-12-26 박지훈 님 "레벨업 속도가 너무빨라" → "2배 줄여" — 기존 [30,48,66,86,108,132,160,190,225] × 2 */
  /* #88-d (2026-12-29) 박지훈 님 "레벨이 너무빨리 올라" — 초반 과속 완화 + 1막 끝 자연스러운 Lv.10~12 곡선
   *  · 이전: [60,96,132,172,216,264,320,380,450] (누적 Lv10 2090) — 서사 퀘스트 3단계(12+20+30=62)만으로 벌써 Lv.2
   *  · 지금: 누적 Lv2 120 (첫 사냥 퀘스트를 마쳐야 Lv.2) · Lv10 2940 · Lv12 4160 (퀘스트·보스·던전 1회차 약 3000 + 필드 사냥으로 Lv.10~12) */
  ACT1.EXP_TO_NEXT = [120, 170, 220, 280, 330, 380, 430, 480, 530, 580, 640];
  ACT1.MAX_LEVEL = 12;

  /* -------------------------------------------------------------- 월드 좌표(기준) */
  ACT1.WORLD = {
    // 오두막 실내(다크엔진 실내 모듈 ROOM 6.5m × 5.5m) 로컬 좌표 — 닻은 act1_cabin_interior_darkengine.ANCHORS 와 일치
    cabin: {
      minX: -3.25, maxX: 3.25, minZ: -2.72, maxZ: 2.78,
      chest: { x: -0.15, z: -1.35, r: 1.80 },
      door: { x: 3.25, z: 1.45, zSpan: 0.53, r: 1.65 },
      spawn: { x: -0.25, z: 1.55, yaw: Math.PI },
      /* 2026-12-26 1탄 오프닝 — 침대 기상 클로즈업 → 상자 클로즈업 → 20초 회상 → 상자 앞 복귀
       *  IMG_3634 "침대가 작아" — 침대 확장(2.52×1.36m)으로 누운 자리·기상 착지·기상 카메라 보정. 단일 기준표는 act1_cabin_interior_darkengine.ANCHORS.bed 이고,
       *  아래 값은 모듈 로드 전 대체값(같은 값)이다. */
      wake: { x: 1.20, z: 0.00, yaw: -1.94 },                        // 침대 옆 — 상자(-0.15,-1.35) 쪽을 바라보는 자리
      bedLie: { x: 2.325, y: 0.66, z: -0.52, rotX: -1.52 },         // 침대 위 누운 자세 기준점(발치 z -0.52 · 머리맡 -2.27)
      chestReturn: { x: -0.88, z: -0.42, yaw: 2.476 },            // 회상 후 돌아오는 상자 앞 자리(상자 왼쪽 대각선 — 상자가 시야에 보이게)
      wakeCam: { pos: [0.40, 2.40, -0.40], aim: [2.10, 0.60, -1.10] },
      chestCam: { pos: [-1.18, 1.40, 0.34], aim: [-0.15, 0.68, -1.35] },
      chestTrig: { near: 1.45, facing: 0.45, close: 1.02 }          // 가까이 + 상자를 바라보면 회상 자동 시작
    },
    // 야외: 오두막 외관(남서쪽) · 마을(중앙) · 동쪽/북쪽 초원 숲길
    cabinExterior: { x: -24, z: 16, doorX: -20.85, doorZ: 16.0, doorR: 2.0 },
    /* 금줄 안내 경로 웨이포인트 — 플레이어 → [경유지] → 목표 (충돌체·모닥불·상점을 피하는 바닥 흙길) */
    guideWays: {
      west: [[-6.2, 3.2], [0.5, 3.0]],
      east: [[-6.2, 3.2], [0.5, 3.0], [6.0, 1.5], [9.6, 0.2], [12.2, -0.6], [14.6, 0.6]],
      forge: [[-6.2, 3.2], [0.5, 3.0], [3.3, 2.2], [4.3, -1.6]],
      chief: [[0.4, 3.4], [0.1, -1.2], [1.0, -6.9], [1.6, -10.4]],
      well: [[0.5, 3.0]]
    },
    eastField: { x: 19.5, z: 2.6 },   // 살아 있는 들개·슬라임이 없을 때 초보 사냥터 기본 목표점
    forgeApproach: { x: 5.72, z: -5.15 }, // 대장간 화덕 상호작용권(2.35m) 안이면서 충돌체 밖인 발걸음 자리
    cabinExit: { x: -20.35, z: 16.0, yaw: Math.PI / 2 },
    chiefHouse: { doorX: 2.113, doorZ: -12.068, doorR: 2.45 },
    forge: { x: 7.15, z: -6.55, r: 2.35 },
    well: { x: -5.5, z: 0.8, r: 1.9 },
    plaza: { x: 0, z: 0.5 },
    bounds: { minX: -33, maxX: 48.5, minZ: -46, maxZ: 26 }
  };

  /* 초보 사냥터 리스폰 자리 (동쪽 초원 9 + 북쪽 숲길 6) */
  ACT1.SPAWNS = [
    { type: 'dog', x: 19.5, z: -3.6, field: 'east' },
    { type: 'dog', x: 23.5, z: 6.4, field: 'east' },
    { type: 'dog', x: 27.5, z: -6.4, field: 'east' },
    { type: 'dog', x: 31.0, z: 5.6, field: 'east' },
    { type: 'slime', x: 22.5, z: -8.6, field: 'east' },
    { type: 'slime', x: 28.0, z: 9.2, field: 'east' },
    { type: 'slime', x: 36.2, z: 9.0, field: 'east' },
    { type: 'bandit', x: 39.5, z: -3.2, field: 'east' },
    { type: 'bandit', x: 42.0, z: 6.0, field: 'east' },
    { type: 'dog', x: 4.2, z: -20.0, field: 'north' },
    { type: 'dog', x: -5.2, z: -24.0, field: 'north' },
    { type: 'slime', x: -7.4, z: -30.2, field: 'north' },
    { type: 'slime', x: 8.2, z: -28.0, field: 'north' },
    { type: 'bandit', x: 2.4, z: -37.5, field: 'north' },
    { type: 'bandit', x: -9.0, z: -36.5, field: 'north' }
  ];

  /* 2026-12-27 박지훈 님 확정 — 필드몹 리스폰 타이머 기준표 (act1_combat 단일 기준)
   *  · 비선공(들쥐·잿빛 슬라임): 12~15초 · 선공(어린 늑대·고블린): 20~25초 · 플레이어 반경 8m 이내 스폰 금지
   *  · 던전 몹은 진행 중 자동 리스폰 없음(대장 처치 후 포탈 이탈·입구 이탈·메뉴 「던전 초기화」 시 리셋)
   *  (구 값 18~24초·5m 는 2026-12-26 임시값 — 2026-12-27 확정표로 교체) */
  ACT1.SPAWN_DELAY = {
    passiveMin: 12.0, passiveMax: 15.0,      // 들쥐 · 잿빛 슬라임
    aggressiveMin: 20.0, aggressiveMax: 25.0, // 어린 늑대 · 떠돌이 고블린 · 정찰대장
    guardRadius: 8.0                           // 플레이어 현재 위치 반경 8m 이내 스폰 금지
  };
  ACT1.SPAWN_DELAY_MIN = 12.0;
  ACT1.SPAWN_DELAY_VAR = 3.0;

  /* ------------------------------------------------------------ 실존 GLB 소품 슬롯 6종
   * · 모든 항목은 리포에 실제로 있는 1K watertight GLB (assets/models/props/prop-*-sf3d.glb).
   * · tint 0.50~0.60 · roughness 0.85 · metalness 0 → 다크 판타지 팔레트에 맞춘 무광 정규화.
   * · act1_world.js 의 mountPropSlots 가 자동 XZ 중앙정렬 · 바닥 접지(지형 높이) · targetHeight 스케일 · 틴트 적용.
   * · 로드 실패 시 같은 자리에 절차 폴백(fallback)이 남는다. */
  ACT1.PROP_SLOTS = [
    { slotId: 'anvil', type: 'prop-anvil', label: '대장간 모루', glbPath: './assets/models/props/prop-anvil-sf3d.glb',
      x: 5.55, z: -5.3, rotY: 0.65, targetHeight: 0.95, tint: 0.55, roughness: 0.85, metalness: 0.0,
      fallback: 'anvil', colliderR: 0.55, hide: 'forgeAnvil' },
    { slotId: 'weapon-rack', type: 'prop-weapon-rack', label: '무기 거치대', glbPath: './assets/models/props/prop-weapon-rack-sf3d.glb',
      x: 9.45, z: -7.8, rotY: -0.55, targetHeight: 1.74, tint: 0.52, roughness: 0.85, metalness: 0.0,
      fallback: 'weaponRack', colliderR: 0.7, hide: 'forgeRack' },
    { slotId: 'wooden-cart', type: 'prop-wooden-cart', label: '나무 짐수레', glbPath: './assets/models/props/prop-wooden-cart-sf3d.glb',
      x: 10.7, z: 5.3, rotY: 0.9, targetHeight: 1.38, tint: 0.56, roughness: 0.85, metalness: 0.0,
      fallback: 'woodenCart', colliderR: 0.95 },
    { slotId: 'campfire-pot', type: 'prop-campfire-pot', label: '모닥불 가마솥', glbPath: './assets/models/props/prop-campfire-pot-sf3d.glb',
      x: 1.45, z: 0.75, rotY: 0.25, targetHeight: 1.35, tint: 0.56, roughness: 0.85, metalness: 0.0,
      fallback: 'campfirePot', colliderR: 0.55 },
    { slotId: 'lamp-post-east-n', type: 'prop-lamp-post', label: '동쪽 입구 가로등(북)', glbPath: './assets/models/props/prop-lamp-post-sf3d.glb',
      x: 12.6, z: -2.5, rotY: 0.35, targetHeight: 3.15, tint: 0.55, roughness: 0.85, metalness: 0.0,
      fallback: 'lampPost', colliderR: 0.3, kind: 'lamp' },
    { slotId: 'lamp-post-east-s', type: 'prop-lamp-post', label: '동쪽 입구 가로등(남)', glbPath: './assets/models/props/prop-lamp-post-sf3d.glb',
      x: 12.6, z: 3.9, rotY: -0.35, targetHeight: 3.15, tint: 0.55, roughness: 0.85, metalness: 0.0,
      fallback: 'lampPost', colliderR: 0.3, kind: 'lamp' },
    { slotId: 'lamp-post-north-w', type: 'prop-lamp-post', label: '북쪽 입구 가로등(서)', glbPath: './assets/models/props/prop-lamp-post-sf3d.glb',
      x: -2.4, z: -12.6, rotY: 0.3, targetHeight: 3.15, tint: 0.55, roughness: 0.85, metalness: 0.0,
      fallback: 'lampPost', colliderR: 0.3, kind: 'lamp' },
    { slotId: 'lamp-post-north-e', type: 'prop-lamp-post', label: '북쪽 입구 가로등(동)', glbPath: './assets/models/props/prop-lamp-post-sf3d.glb',
      x: 5.0, z: -12.6, rotY: -0.3, targetHeight: 3.15, tint: 0.55, roughness: 0.85, metalness: 0.0,
      fallback: 'lampPost', colliderR: 0.3, kind: 'lamp' },
    { slotId: 'signpost', type: 'prop-signpost', label: '갈림길 표지판', glbPath: './assets/models/props/prop-signpost-sf3d.glb',
      x: 8.9, z: 2.2, rotY: -0.35, targetHeight: 2.12, tint: 0.60, roughness: 0.85, metalness: 0.0,
      fallback: 'signpost', colliderR: 0.45 }
  ];

  /* ------------------------------------------------------------ 건물 GLB 슬롯 훅
   * · 지금은 절차 플레이스홀더(더미) 그대로. 00:05 HF 리셋 후 arch-half-timber-house.glb 가 생성되면
   *   서버/자산 폴더에 올린 뒤 아래 glbPath 한 줄만 켜면 여관·민가 2채·오두막 외관 4곳이 한 번에 교체된다.
   *   (act1_world.js registerBuildingSlot → prepareGlbInstance 자동 중앙정렬·접지·높이 스케일·틴트) */
  ACT1.ARCH_SLOTS = {
    halfTimberHouse: {
      slotId: 'arch-half-timber-house',
      label: '하프팀버 중세 민가',
      glbPath: null, // ← 한 줄 교체: './assets/models/arch/arch-half-timber-house.glb'
      tint: 0.55, roughness: 0.85, metalness: 0.0
    }
  };

  window.Act1Config = ACT1;
})();
