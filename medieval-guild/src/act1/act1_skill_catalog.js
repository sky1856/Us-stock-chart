/* ============================================================================
 * act1_skill_catalog.js — 《꺼져가는 등불의 순례》 스킬 65종 카탈로그 (1막 스킬 선택창 잠긴 미리보기 전용)
 *  · notes/darksalt-skill-catalog.md (10갈래 × 6종 = 60 + 공통 보조 오라 5 = 65) 구조 그대로.
 *  · 1막 본편에서 실제로 습득·장착 가능한 스킬은 combat 의 SKILL_DEFS 가 정본이고,
 *    이 파일은 스킬 선택창 왼쪽 격자의 "잠긴 스킬 미리보기" 카드(이름·역할·등급·획득처·아이콘)만 담당한다.
 *  · 전역: window.Act1SkillCatalog (클래식 스크립트 · 의존성 0)
 * ========================================================================== */
(function () {
  'use strict';
  var RARITY_KO = { common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설' };
  /* 등급별 미리보기 수치 — 실제 수치는 2막 스킬책 습득 시 확정 (1막 UI 안내용) */
  var PREVIEW = { common: [6, 4.0], uncommon: [8, 5.0], rare: [12, 6.5], epic: [18, 8.0], legendary: [25, 10.0] };
  function mk(id, name, role, rarity, source, icon, branch) {
    return { id: id, name: name, role: role, rarity: rarity, rarityKo: RARITY_KO[rarity], source: source, icon: icon, branch: branch,
      mp: PREVIEW[rarity][0], cd: PREVIEW[rarity][1], kind: 'active', preview: true, locked: true };
  }
  var CLASSES = {
    warrior: { id: 'warrior', branches: [
      { id: 'sword_shield', label: '한손검·도끼 + 방패', path: '수호기사 → 성기사', icons: ["b11-wpn-lantern-buckler", "b18-eq-paladin-greatshield", "b15-wpn-aegis-tower-shield"], skills: [
        mk('shield_bash', '방패 가격', '짧은 기절과 밀치기', 'common', '기본 · 상점', 'b11-wpn-lantern-buckler', '한손검·도끼 + 방패'),
        mk('iron_guard', '철벽 태세', '피해 감소와 반격 방패 막기', 'uncommon', '상점', 'b18-eq-paladin-greatshield', '한손검·도끼 + 방패'),
        mk('guardian_taunt', '수호의 도발', '주변 적 도발 집중과 방어력 상승', 'uncommon', '상점', 'b15-wpn-aegis-tower-shield', '한손검·도끼 + 방패'),
        mk('holy_smite', '성스러운 강타', '신성 속성 내려치기와 언데드 특효', 'rare', '드랍', 'b11-wpn-lantern-buckler', '한손검·도끼 + 방패'),
        mk('judgment_shield', '심판의 방패', '전방 방패 충격파와 기절', 'epic', '드랍', 'b18-eq-paladin-greatshield', '한손검·도끼 + 방패'),
        mk('citadel_oath', '성채의 서약', '광역 보호막과 아군·용병 회복', 'legendary', '드랍', 'b15-wpn-aegis-tower-shield', '한손검·도끼 + 방패'),
      ] },
      { id: 'twohand', label: '양손 대검·도끼', path: '광전사 → 파멸기사', icons: ["b18-wpn-blood-claymore", "my-flame-greatsword", "b15-wpn-demon-slayer"], skills: [
        mk('earth_cleave', '대지 가르기', '전방 부채꼴 강한 내려베기', 'common', '기본 · 상점', 'b18-wpn-blood-claymore', '양손 대검·도끼'),
        mk('whirl_slash', '회전 참격', '사방을 휩쓰는 회전 베기', 'uncommon', '상점', 'my-flame-greatsword', '양손 대검·도끼'),
        mk('blood_roar', '피의 함성', '공격력 상승과 받는 피해 소폭 상승', 'uncommon', '상점', 'b15-wpn-demon-slayer', '양손 대검·도끼'),
        mk('crushing_blow', '분쇄 일격', '방어 무시 치명 강타', 'rare', '드랍', 'b18-wpn-blood-claymore', '양손 대검·도끼'),
        mk('flame_ruin', '화염 파멸참', '전방 화염 파동과 화상', 'epic', '드랍', 'my-flame-greatsword', '양손 대검·도끼'),
        mk('titan_execution', '거신 처형', '저체력 적 특효 초대형 내려찍기', 'legendary', '드랍', 'b15-wpn-demon-slayer', '양손 대검·도끼'),
      ] },
      { id: 'lance', label: '창', path: '창기사 → 용기사', icons: ["b15-wpn-archangel-spear", "b18-wpn-ice-halberd", "b11-wpn-paladin-flail"], skills: [
        mk('pierce_thrust', '관통 찌르기', '긴 사거리의 직선 관통', 'common', '기본 · 상점', 'b15-wpn-archangel-spear', '창'),
        mk('sweep_lance', '휩쓸어 치기', '반원으로 거리를 벌리는 창 휘두르기', 'uncommon', '상점', 'b18-wpn-ice-halberd', '창'),
        mk('charge_lance', '돌진 창격', '전방 돌진과 밀치기', 'uncommon', '상점', 'b11-wpn-paladin-flail', '창'),
        mk('thunder_lance', '뇌전 연창', '3연속 빠른 찌르기와 감전', 'rare', '드랍', 'b15-wpn-archangel-spear', '창'),
        mk('dragon_leap', '용의 도약', '점프 후 착지 충격파', 'epic', '드랍', 'b18-wpn-ice-halberd', '창'),
        mk('iron_lance_wall', '철벽 창벽', '전방 관통 창 폭풍과 기절', 'legendary', '드랍', 'b11-wpn-paladin-flail', '창'),
      ] },
    ] },
    ranger: { id: 'ranger', branches: [
      { id: 'shortbow', label: '단궁 + 화살통', path: '순찰자', icons: ["b11-wpn-bone-bow", "b15-wpn-celestial-bow", "b21-ammo-wood-arrow"], skills: [
        mk('rapid_arrows', '연사 화살', '빠른 2~3연속 사격', 'common', '기본 · 상점', 'b11-wpn-bone-bow', '단궁 + 화살통'),
        mk('leap_shot', '도약 회피 사격', '뒤로 구르며 견제 사격', 'uncommon', '상점', 'b15-wpn-celestial-bow', '단궁 + 화살통'),
        mk('fan_shot', '부채꼴 사격', '전방 3갈래 산탄', 'uncommon', '상점', 'b21-ammo-wood-arrow', '단궁 + 화살통'),
        mk('poison_arrow', '독화살', '독기 지속 피해', 'rare', '드랍', 'b11-wpn-bone-bow', '단궁 + 화살통'),
        mk('wind_trap', '바람의 덫', '이동 속도 저하와 속박 함정', 'epic', '드랍', 'b15-wpn-celestial-bow', '단궁 + 화살통'),
        mk('gale_volley', '질풍 난사', '고속 7발 연속 사격', 'legendary', '드랍', 'b21-ammo-wood-arrow', '단궁 + 화살통'),
      ] },
      { id: 'longbow', label: '장궁 / 석궁', path: '명사수', icons: ["b18-wpn-silver-crossbow", "b21-ammo-fire-arrow", "b21-ammo-silver-arrow"], skills: [
        mk('aimed_shot', '조준 사격', '차징 관통 강사격', 'common', '기본 · 상점', 'b18-wpn-silver-crossbow', '장궁 / 석궁'),
        mk('piercing_arrow', '꿰뚫는 화살', '직선 다수 관통', 'uncommon', '상점', 'b21-ammo-fire-arrow', '장궁 / 석궁'),
        mk('steel_bolt', '강철 볼트', '방어 관통과 넉백', 'uncommon', '상점', 'b21-ammo-silver-arrow', '장궁 / 석궁'),
        mk('frost_rain', '서리 화살비', '지정 구역 광역 화살비와 둔화', 'rare', '드랍', 'b18-wpn-silver-crossbow', '장궁 / 석궁'),
        mk('burst_fire_arrow', '파열 화염시', '명중 시 소형 폭발', 'epic', '드랍', 'b21-ammo-fire-arrow', '장궁 / 석궁'),
        mk('sky_snipe', '천궁 일섬', '초대형 단일·직선 관통 저격', 'legendary', '드랍', 'b21-ammo-silver-arrow', '장궁 / 석궁'),
      ] },
    ] },
    mage: { id: 'mage', branches: [
      { id: 'wand_tome', label: '완드 + 마법서', path: '현자 (오라·버프 특화)', icons: ["b13-wand-oak", "b13-wand-solar", "b13-tome-sapphire"], skills: [
        mk('mana_bolt', '마력 탄환', '빠른 유도 기본 마법탄', 'common', '기본 · 상점', 'b13-wand-oak', '완드 + 마법서'),
        mk('ward', '보호의 막', '단일·아군 마법 방패', 'uncommon', '상점', 'b13-wand-solar', '완드 + 마법서'),
        mk('time_haste', '시간 가속', '공격 속도·이동 속도 버프', 'uncommon', '상점', 'b13-tome-sapphire', '완드 + 마법서'),
        mk('mana_spring', '마력 회복진', '바닥 마나·생명력 재생 원', 'rare', '드랍', 'b13-wand-oak', '완드 + 마법서'),
        mk('holy_purify', '성광 정화', '해로운 효과 해제와 언데드 피해', 'epic', '드랍', 'b13-wand-solar', '완드 + 마법서'),
        mk('archsage_authority', '대현자의 권능', '모두의 쿨타임 감소와 모든 속성 상승', 'legendary', '드랍', 'b13-tome-sapphire', '완드 + 마법서'),
      ] },
      { id: 'staff_orb', label: '지팡이 / 마법 대보주', path: '대마법사 (광역 폭격)', icons: ["b22-wpn-orb-sapphire", "b22-wpn-orb-inferno", "b22-wpn-orb-void"], skills: [
        mk('fireball', '화염구', '폭발 범위 화염 마법', 'common', '기본 · 상점', 'b22-wpn-orb-sapphire', '지팡이 / 마법 대보주'),
        mk('frost_ring', '서리 고리', '주변 동결과 둔화', 'uncommon', '상점', 'b22-wpn-orb-inferno', '지팡이 / 마법 대보주'),
        mk('chain_lightning', '번개 사슬', '다수 연쇄 감전', 'uncommon', '상점', 'b22-wpn-orb-void', '지팡이 / 마법 대보주'),
        mk('glacier_spear', '빙하 창', '직선 다단 빙결 관통', 'rare', '드랍', 'b22-wpn-orb-sapphire', '지팡이 / 마법 대보주'),
        mk('meteor_fall', '유성 낙하', '지정 구역 광역 운석 폭격', 'epic', '드랍', 'b22-wpn-orb-inferno', '지팡이 / 마법 대보주'),
        mk('void_collapse', '공허 붕괴', '적 끌어당김과 암흑 대폭발', 'legendary', '드랍', 'b22-wpn-orb-void', '지팡이 / 마법 대보주'),
      ] },
    ] },
    rogue: { id: 'rogue', branches: [
      { id: 'twin_dagger', label: '단검 + 단검 (쌍검)', path: '암살자', icons: ["b11-wpn-assassin-dagger-v2", "b13-wpn-ember-dagger-single", "b13-wpn-frost-dagger-single"], skills: [
        mk('vital_stab', '급소 찌르기', '배후 치명타 배율 상승', 'common', '기본 · 상점', 'b11-wpn-assassin-dagger-v2', '단검 + 단검 (쌍검)'),
        mk('shadow_step', '그림자 걸음', '짧은 순간이동과 은신', 'uncommon', '상점', 'b13-wpn-ember-dagger-single', '단검 + 단검 (쌍검)'),
        mk('poison_dagger', '독칼 투척', '중거리 독 단검', 'uncommon', '상점', 'b13-wpn-frost-dagger-single', '단검 + 단검 (쌍검)'),
        mk('weakness_read', '약점 간파', '일정 시간 치명타 확률 대폭 상승', 'rare', '드랍', 'b11-wpn-assassin-dagger-v2', '단검 + 단검 (쌍검)'),
        mk('silent_flurry', '암살 연무', '은신 중 확정 치명 연속기', 'epic', '드랍', 'b13-wpn-ember-dagger-single', '단검 + 단검 (쌍검)'),
        mk('night_execution', '밤의 처형', '단일 초고배율과 처치 시 쿨타임 초기화', 'legendary', '드랍', 'b13-wpn-frost-dagger-single', '단검 + 단검 (쌍검)'),
      ] },
      { id: 'claw', label: '전투 손톱 (쌍클로)', path: '혈조 (초고속 난타·출혈)', icons: ["b22-wpn-claw-iron", "b22-wpn-claw-frost", "b22-wpn-claw-venom"], skills: [
        mk('rend_combo', '할퀴기 연타', '초고속 3연속 할퀴기', 'common', '기본 · 상점', 'b22-wpn-claw-iron', '전투 손톱 (쌍클로)'),
        mk('bleed_laceration', '출혈 열상', '중첩 출혈 지속 피해', 'uncommon', '상점', 'b22-wpn-claw-frost', '전투 손톱 (쌍클로)'),
        mk('beast_leap', '맹수의 도약', '근접 돌진과 찢기', 'uncommon', '상점', 'b22-wpn-claw-venom', '전투 손톱 (쌍클로)'),
        mk('venom_claw', '독기 손톱', '공격마다 독과 출혈 동시 부여', 'rare', '드랍', 'b22-wpn-claw-iron', '전투 손톱 (쌍클로)'),
        mk('blood_frenzy', '피의 광란', '공격 속도 극대화와 흡혈', 'epic', '드랍', 'b22-wpn-claw-frost', '전투 손톱 (쌍클로)'),
        mk('crimson_havoc', '적혈 난무', '전방 초고속 8연타와 출혈 폭발', 'legendary', '드랍', 'b22-wpn-claw-venom', '전투 손톱 (쌍클로)'),
      ] },
      { id: 'twinblade', label: '양날 검 (트윈블레이드)', path: '검무사 (회전 광역)', icons: ["b22-wpn-twinblade-iron", "b22-wpn-twinblade-lightning", "b22-wpn-twinblade-shadow"], skills: [
        mk('twin_spin', '쌍날 회전', '양끝 칼날 빠른 2회전 베기', 'common', '기본 · 상점', 'b22-wpn-twinblade-iron', '양날 검 (트윈블레이드)'),
        mk('gale_slash', '질풍 베기', '이동하며 직선 관통', 'uncommon', '상점', 'b22-wpn-twinblade-lightning', '양날 검 (트윈블레이드)'),
        mk('blade_veil', '칼날 장막', '근접 투사체 튕겨내기와 감소', 'uncommon', '상점', 'b22-wpn-twinblade-shadow', '양날 검 (트윈블레이드)'),
        mk('thunder_waltz', '뇌전 윤무', '감전 동반 넓은 회전 베기', 'rare', '드랍', 'b22-wpn-twinblade-iron', '양날 검 (트윈블레이드)'),
        mk('shadow_clone', '그림자 분신', '짧은 잔상 추가 타격', 'epic', '드랍', 'b22-wpn-twinblade-lightning', '양날 검 (트윈블레이드)'),
        mk('twin_moon_storm', '쌍월의 폭풍', '전방 이동 회전 광역 난타', 'legendary', '드랍', 'b22-wpn-twinblade-shadow', '양날 검 (트윈블레이드)'),
      ] },
    ] },
  };
  var AURAS = [
    { id: 'aura_flame', name: '화염의 가호', element: '화염', fx: '바닥 붉은 화염 링과 상승 불씨', effect: '근접 공격 화상 부여와 공격력 상승', role: '근접 공격 화상 부여와 공격력 상승', rarity: 'rare', rarityKo: '희귀', source: '드랍', icon: 'b23-aura-flame', mp: 12, cd: 6.5, kind: 'aura', preview: true, locked: true, sharedAllClasses: true },
    { id: 'aura_frost', name: '서리의 결계', element: '서리', fx: '몸 둘레 빙결 조각 회전', effect: '피격 시 적 둔화와 방어력 상승', role: '피격 시 적 둔화와 방어력 상승', rarity: 'rare', rarityKo: '희귀', source: '드랍', icon: 'b23-aura-frost', mp: 12, cd: 6.5, kind: 'aura', preview: true, locked: true, sharedAllClasses: true },
    { id: 'aura_lightning', name: '뇌전의 맥동', element: '뇌전', fx: '몸 주변 짧은 전기 스파크', effect: '이동·공격 속도 상승과 연쇄 감전', role: '이동·공격 속도 상승과 연쇄 감전', rarity: 'epic', rarityKo: '영웅', source: '드랍', icon: 'b23-aura-lightning', mp: 18, cd: 8.0, kind: 'aura', preview: true, locked: true, sharedAllClasses: true },
    { id: 'aura_holy', name: '신성의 성막', element: '신성', fx: '바닥 황금 회전 룬 링', effect: '생명력 지속 회복과 언데드 피해 상승', role: '생명력 지속 회복과 언데드 피해 상승', rarity: 'epic', rarityKo: '영웅', source: '드랍', icon: 'b23-aura-holy', mp: 18, cd: 8.0, kind: 'aura', preview: true, locked: true, sharedAllClasses: true },
    { id: 'aura_venom', name: '독기의 장막', element: '독기', fx: '바닥 녹보라 독무 드리프트', effect: '주변 적 지속 중독과 흡혈', role: '주변 적 지속 중독과 흡혈', rarity: 'legendary', rarityKo: '전설', source: '드랍', icon: 'b23-aura-venom', mp: 25, cd: 10.0, kind: 'aura', preview: true, locked: true, sharedAllClasses: true },
  ];
  var COUNT = 0; Object.keys(CLASSES).forEach(function (c) { CLASSES[c].branches.forEach(function (b) { COUNT += b.skills.length; }); }); COUNT += AURAS.length;
  window.Act1SkillCatalog = { COUNT: COUNT, RARITY_KO: RARITY_KO, CLASSES: CLASSES, AURAS: AURAS };
})();
