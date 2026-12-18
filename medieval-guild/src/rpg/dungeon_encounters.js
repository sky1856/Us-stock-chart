// 《잿빛 길드: 심연의 상인》 — 던전 돌발 인카운터(dungeon encounters) 순수 모듈 (MUSE)
// 비밀 상인 / 고대 제단 / 저주받은 상자 / 함정 방 / 부상당한 용병 등 층별 돌발 사건 35종.
// 규칙: DOM 접근 없음, Math.random 금지, 상태 저장 없음(입력 -> 새 상태 반환, 입력 무변경).
// 난수는 인자 rng만 사용하며 두 형식을 모두 받는다:
//   - 함수형: rng() -> [0,1)
//   - 엔진형: rng.next() -> [0,1)   (src/rng.js createRng)
// 추첨 수 규약: rollEncounter 성공 시 정확히 1회, resolveEncounterChoice 수락 시
// 정확히 2회(성공 판정 -> 은화). 거부(무효 선택지/미지 인카운터/층 범위 밖/중복
// 이벤트 ID/오염 잔액/은화 부족 등) 시에는 RNG를 한 번도 소비하지 않는다.
// RNG 누락·형식 오류·예외·비정상 반환값(NaN/Infinity/문자열 등/[0,1) 범위 밖)은
// 성공값(0 등)으로 고치지 않고 오류로 거부한다: rollEncounter는 null,
// resolveEncounterChoice는 invalid_rng이며 은화·HP·효과·수령 원장 전부 불변이다.
// 두 번째 추첨이 비정상이면 첫 판정 결과까지 버리고 전체를 거부한다.
// 정산 규약: 보상(은화·체력)과 처리 완료 이벤트 ID를 한 반환 save에 원자적으로
// 담는다. 같은 이벤트 ID 재정산은 보상 0·무변경(already_claimed)으로 차단된다.
// 소수 은화 보존: 잔액 287.20896 같은 소수는 내림/반올림 없이 그대로 계산한다.
// 오염 잔액(문자열/NaN/Infinity/음수)은 0으로 고치지 않고 무변경 거부한다.
// 본체 조립(state 연결·연출·효과 적용)은 통합 담당이 맡는다. 수치는 테스트 가설이다.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// rng 양쪽 호환 추첨. 정상 반환값은 [0, 1) 유한 숫자뿐이다.
// 누락/형식 오류/예외/NaN/Infinity/비숫자/[0,1) 범위 밖(1 포함)은 NaN을 반환해
// 호출자가 오류로 거부하게 한다. 0 같은 성공값으로 절대 대체하지 않는다.
export function drawRng(rng) {
  let v;
  try {
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng.next === 'function') v = rng.next();
    else return NaN;
  } catch {
    return NaN;
  }
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1 ? v : NaN;
}
const isValidDraw = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1;

export const FLOOR_MIN = 1;
export const FLOOR_MAX = 30;

export const ENCOUNTER_KINDS = Object.freeze([
  'merchant', 'altar', 'chest', 'trap', 'mercenary', 'fountain', 'gambler',
  'prisoner', 'ghost', 'statue', 'portal', 'forge', 'well', 'mirror',
  'tomb', 'riddle', 'beast', 'mushroom', 'library', 'campfire',
]);

// 효과(effect)는 본체가 활성 효과 목록에 얹는 값이다. mods 키는 성소(world_events)와 동일.
const fx = (id, name, durationTurns, mods) =>
  Object.freeze({ id, name, durationTurns, mods: Object.freeze({ ...mods }) });

// 결과 1건: silver [최소, 최대] 정수 범위(음수면 은화 손실), hp 정수 증감.
const out = (silver, hp, effect, message) => Object.freeze({
  silverMin: silver[0], silverMax: silver[1], hpDelta: hp, effect, message,
});
const NONE = out([0, 0], 0, null, '아무 일도 일어나지 않았다.');
// 선택지 1건: chance=성공 확률(1이면 확정), cost=선지불 은화(성공/실패 무관 차감).
const ch = (id, label, chance, success, failure, cost = 0) => Object.freeze({
  id, label, successChance: chance, costSilver: cost, success, failure,
});
const leave = (label = '그냥 지나친다') => ch('leave', label, 1, NONE, NONE);
const enc = (id, kind, name, desc, minFloor, maxFloor, weight, choices) => Object.freeze({
  id, kind, name, desc, minFloor, maxFloor, weight,
  choices: Object.freeze(choices.slice()),
});

export const ENCOUNTERS = Object.freeze([
  // ---------------------------------------------------------- 비밀 상인
  enc('merchant_hooded', 'merchant', '후드의 비밀 상인',
    '횃불 그림자 속에서 후드를 쓴 상인이 손짓한다. "좋은 물건이 있소."', 1, 10, 10, [
      ch('buy_potion', '회복약을 산다 (80은화)', 1,
        out([0, 0], 30, null, '따뜻한 약이 몸에 퍼진다.'), NONE, 80),
      ch('haggle', '값을 깎아본다 (50은화)', 0.45,
        out([0, 0], 40, null, '상인이 웃으며 더 좋은 약을 꺼낸다.'),
        out([0, 0], 10, null, '상인이 혀를 차며 묽은 약을 건넨다.'), 50),
      leave(),
    ]),
  enc('merchant_salt_smuggler', 'merchant', '소금 밀수꾼',
    '소금 자루를 진 밀수꾼이 속삭인다. "되팔면 남는 장사요."', 6, 18, 8, [
      ch('buy_salt', '소금을 사서 되판다 (120은화)', 0.6,
        out([180, 320], 0, null, '길드 상인이 웃돈을 얹어 사간다.'),
        out([-40, -10], 0, null, '소금이 젖어 헐값에 넘겼다.'), 120),
      ch('rob', '자루를 빼앗는다', 0.35,
        out([150, 300], 0, null, '밀수꾼이 도망치고 자루만 남았다.'),
        out([0, 0], -25, fx('wanted_smuggler', '밀수꾼의 원한', 3, { silverPct: -0.1 }),
          '밀수꾼의 단검이 스쳤다. 소문이 돌 것이다.')),
      leave(),
    ]),
  enc('merchant_abyss_peddler', 'merchant', '심연의 행상',
    '눈이 없는 행상이 유물을 늘어놓는다. 값은 은화만은 아닐지도.', 19, 30, 6, [
      ch('buy_relic', '유물을 산다 (400은화)', 0.5,
        out([600, 1100], 0, null, '유물이 진품이었다.'),
        out([-100, -50], 0, null, '유물이 손안에서 재로 부서진다.'), 400),
      ch('trade_blood', '피로 값을 치른다', 0.7,
        out([250, 450], -15, null, '행상이 피를 받고 은화를 센다.'),
        out([0, 0], -30, fx('abyss_mark', '심연의 낙인', 4, { maxHpPct: -0.1 }),
          '행상이 피만 가져가고 사라진다.')),
      leave(),
    ]),
  // ---------------------------------------------------------- 고대 제단
  enc('altar_moon', 'altar', '달의 제단',
    '천장 틈으로 달빛이 제단 위에 떨어진다.', 1, 8, 9, [
      ch('pray', '달빛 아래 기도한다', 0.7,
        out([0, 60], 25, fx('moon_blessing', '달의 축복', 3, { spdPct: 0.15 }),
          '몸이 가벼워진다.'),
        out([0, 0], -5, null, '달빛이 차갑게 식는다.')),
      ch('offer_coin', '동전을 바친다 (20은화)', 0.8,
        out([40, 110], 10, null, '제단 아래에서 은화가 반짝인다.'),
        out([0, 0], 0, null, '동전만 사라졌다.'), 20),
      leave(),
    ]),
  enc('altar_ancient_blood', 'altar', '피의 고대 제단',
    '검게 마른 피가 새겨진 제단. 홈이 손바닥 모양이다.', 3, 15, 8, [
      ch('offer_blood', '피를 바친다', 0.65,
        out([50, 150], -5, fx('blood_fury', '피의 분노', 3, { atkPct: 0.25 }),
          '피가 끓어오른다.'),
        out([0, 0], -20, fx('altar_curse', '제단의 저주', 3, { atkPct: -0.15 }),
          '제단이 피를 더 요구한다.')),
      ch('pray', '피 없이 기도한다', 0.5,
        out([0, 80], 0, fx('quiet_blessing', '고요한 축복', 2, { defPct: 0.15 }),
          '낮은 종소리가 울린다.'),
        out([0, 0], -5, null, '아무 응답도 없다.')),
      leave(),
    ]),
  enc('altar_forgotten_god', 'altar', '잊힌 신의 제단',
    '이름이 지워진 신상. 바친 것보다 큰 것을 돌려준다는 전설이 있다.', 10, 30, 6, [
      ch('sacrifice_silver', '은화를 바친다 (200은화)', 0.6,
        out([300, 600], 0, fx('forgotten_favor', '잊힌 신의 호의', 4, { silverPct: 0.3 }),
          '신상의 눈이 빛난다.'),
        out([0, 0], 0, fx('forgotten_wrath', '잊힌 신의 노여움', 3, { dropPct: -0.15 }),
          '바친 은화만 삼켜졌다.'), 200),
      ch('desecrate', '신상을 부순다', 0.4,
        out([200, 500], 0, null, '신상 속에서 보물이 쏟아진다.'),
        out([0, 0], -35, fx('god_curse', '신의 저주', 4, { maxHpPct: -0.15 }),
          '보이지 않는 손이 목을 조른다.')),
      leave(),
    ]),
  // ---------------------------------------------------------- 저주받은 상자
  enc('chest_cursed_iron', 'chest', '저주받은 철상자',
    '자물쇠에 검은 룬이 새겨진 철상자. 안에서 긁는 소리가 난다.', 1, 12, 10, [
      ch('open', '그냥 연다', 0.55,
        out([120, 300], 0, null, '은화가 가득하다.'),
        out([20, 60], -18, fx('chest_curse', '상자의 저주', 3, { atkPct: -0.1 }),
          '검은 연기가 얼굴을 덮친다.')),
      ch('disarm', '룬을 지우고 연다', 0.75,
        out([80, 200], 0, null, '룬이 사그라들고 상자가 열린다.'),
        out([0, 40], -10, null, '룬이 튀며 손을 덴다.')),
      leave(),
    ]),
  enc('chest_mimic', 'chest', '수상한 보물상자',
    '너무 깨끗한 보물상자. 뚜껑 틈으로 침이 흐르는 것 같다.', 5, 20, 7, [
      ch('open', '뚜껑을 연다', 0.4,
        out([250, 550], 0, null, '진짜 보물상자였다.'),
        out([0, 0], -30, null, '미믹이다! 이빨이 팔을 문다.')),
      ch('poke', '칼끝으로 찔러본다', 0.8,
        out([0, 60], 0, null, '미믹이 비명을 지르며 도망친다. 흘린 은화를 줍는다.'),
        out([0, 0], -8, null, '미믹이 칼을 물고 흔든다.')),
      leave(),
    ]),
  enc('chest_golden_sealed', 'chest', '봉인된 황금상자',
    '황금상자에 왕가의 봉인이 붙어 있다. 봉인은 저주와 함께 묶여 있다.', 15, 30, 5, [
      ch('break_seal', '봉인을 뜯는다', 0.5,
        out([500, 1000], 0, null, '황금과 보석이 쏟아진다.'),
        out([50, 150], -40, fx('royal_curse', '왕가의 저주', 4, { silverPct: -0.2 }),
          '봉인의 저주가 몸에 새겨진다.')),
      ch('use_key', '열쇠공을 부른다 (150은화)', 1,
        out([400, 800], 0, null, '봉인을 건드리지 않고 열었다.'), NONE, 150),
      leave(),
    ]),
  // ---------------------------------------------------------- 함정 방
  enc('trap_spike_pit', 'trap', '가시 구덩이',
    '바닥이 꺼진 구덩이 아래 가시가 솟아 있다. 건너편에 보물 자루가 보인다.', 1, 10, 9, [
      ch('jump', '뛰어넘는다', 0.7,
        out([30, 90], 0, null, '자루를 챙겨 반대편에 착지했다.'),
        out([0, 0], -22, null, '가시에 긁히며 간신히 기어올랐다.')),
      ch('disarm', '가시를 눕혀 길을 낸다', 0.6,
        out([20, 60], 0, null, '안전하게 건너 자루를 챙겼다.'),
        out([0, 0], -12, null, '가시 하나가 튀어오른다.')),
      leave('돌아간다'),
    ]),
  enc('trap_poison_darts', 'trap', '독침 복도',
    '벽 구멍마다 독침이 장전된 복도. 끝에는 제단이 보인다.', 6, 18, 8, [
      ch('dash', '전력으로 달린다', 0.65,
        out([60, 140], 0, null, '독침을 피해 제단의 은화를 챙겼다.'),
        out([0, 0], -18, fx('dart_poison', '독침의 독', 3, { spdPct: -0.15 }),
          '독침이 종아리에 박힌다.')),
      ch('crawl', '기어서 통과한다', 0.85,
        out([0, 40], 0, null, '느리지만 무사히 통과했다.'),
        out([0, 0], -6, null, '낮게 날아온 독침에 스쳤다.')),
      leave('돌아간다'),
    ]),
  enc('trap_collapsing_ceiling', 'trap', '무너지는 천장',
    '천장이 갈라지며 돌가루가 떨어진다. 방 한가운데 보물 궤짝이 있다.', 12, 30, 6, [
      ch('sprint', '궤짝을 안고 뛴다', 0.6,
        out([150, 350], 0, null, '천장이 무너지기 직전 탈출했다.'),
        out([0, 80], -35, null, '돌덩이에 깔릴 뻔했다.')),
      ch('brace', '기둥을 받치고 천천히 연다', 0.75,
        out([50, 120], 0, null, '일부만 챙겼지만 무사하다.'),
        out([0, 0], -15, null, '받침이 부러지며 돌이 떨어진다.')),
      leave('돌아간다'),
    ]),
  // ---------------------------------------------------------- 부상당한 용병
  enc('mercenary_wounded', 'mercenary', '부상당한 용병',
    '다리를 다친 용병이 벽에 기대어 있다. "약만 있으면..."', 1, 12, 10, [
      ch('heal', '치료해준다 (60은화)', 1,
        out([20, 80], 0, fx('mercenary_debt', '용병의 빚', 5, { defPct: 0.1 }),
          '용병이 은화와 함께 빚을 약속한다.'), NONE, 60),
      ch('ask_info', '던전 정보를 묻는다', 0.7,
        out([40, 120], 0, null, '숨은 보물 위치를 알려준다.'),
        out([0, 0], 0, null, '용병이 신음만 한다.')),
      leave(),
    ]),
  enc('mercenary_deserter', 'mercenary', '탈영한 용병',
    '길드 문장을 뜯어낸 용병이 고용을 청한다. 실력은 있어 보인다.', 8, 22, 7, [
      ch('hire', '고용한다 (250은화)', 0.65,
        out([100, 250], 0, fx('hired_blade', '고용한 칼', 4, { atkPct: 0.2 }),
          '용병이 앞장서 길을 연다.'),
        out([-80, -30], 0, null, '선금만 받고 밤에 사라졌다.'), 250),
      ch('report', '길드에 신고한다', 0.8,
        out([80, 180], 0, null, '길드에서 현상금을 받는다.'),
        out([0, 0], -15, null, '용병이 눈치채고 칼을 휘두른다.')),
      leave(),
    ]),
  enc('mercenary_dying_captain', 'mercenary', '죽어가는 용병단장',
    '전설적인 용병단장이 피를 흘리며 지도를 쥐고 있다.', 18, 30, 5, [
      ch('carry', '업고 탈출을 돕는다', 0.55,
        out([400, 800], -10, fx('captain_gratitude', '단장의 감사', 5, { silverPct: 0.2 }),
          '단장이 보물 지도를 건넨다.'),
        out([0, 0], -25, null, '매복에 걸려 간신히 빠져나왔다.')),
      ch('loot', '지도만 가져간다', 0.7,
        out([200, 450], 0, null, '지도가 가리키는 곳에 보물이 있었다.'),
        out([0, 0], -20, fx('captain_curse', '단장의 원한', 3, { critPct: -0.1 }),
          '단장의 손이 발목을 붙잡는다.')),
      leave(),
    ]),
  // ---------------------------------------------------------- 샘 / 도박꾼 / 죄수
  enc('fountain_healing', 'fountain', '치유의 샘',
    '맑은 샘이 은은하게 빛난다. 물맛이 달다는 소문이 있다.', 1, 15, 9, [
      ch('drink', '마신다', 0.75,
        out([0, 0], 35, null, '상처가 아물어간다.'),
        out([0, 0], -10, null, '물이 쓰다. 배가 뒤틀린다.')),
      ch('bottle', '병에 담아 판다', 0.9,
        out([30, 90], 0, null, '길드 약제상이 웃돈을 준다.'),
        out([0, 0], 0, null, '병이 깨졌다.')),
      leave(),
    ]),
  enc('fountain_dark', 'fountain', '검은 샘',
    '잉크처럼 검은 샘. 수면에 내 얼굴이 아닌 것이 비친다.', 16, 30, 5, [
      ch('drink', '마신다', 0.5,
        out([0, 0], 50, fx('dark_vigor', '검은 활력', 3, { atkPct: 0.2, maxHpPct: 0.1 }),
          '힘이 솟구친다.'),
        out([0, 0], -30, fx('dark_curse', '검은 저주', 4, { maxHpPct: -0.15 }),
          '검은 물이 혈관을 타고 오른다.')),
      ch('dip_weapon', '무기를 담근다', 0.65,
        out([0, 0], 0, fx('dark_edge', '검은 칼날', 4, { atkPct: 0.15, critPct: 0.1 }),
          '칼날이 검게 물든다.'),
        out([0, 0], -10, null, '검은 물이 튀어 손을 덴다.')),
      leave(),
    ]),
  enc('gambler_old', 'gambler', '늙은 도박꾼',
    '주사위를 굴리는 노인이 판을 벌인다. "한 판 어때?"', 2, 14, 8, [
      ch('bet', '건다 (100은화)', 0.5,
        out([180, 260], 0, null, '주사위가 내 편이다.'),
        out([0, 0], 0, null, '노인이 웃으며 은화를 쓸어간다.'), 100),
      ch('cheat', '속임수를 쓴다', 0.35,
        out([250, 400], 0, null, '아무도 눈치채지 못했다.'),
        out([0, 0], -20, null, '노인이 소매를 붙잡는다. 주먹이 날아온다.')),
      leave(),
    ]),
  enc('gambler_card_shark', 'gambler', '카드 사기꾼',
    '카드가 손에서 춤추는 사기꾼. 판돈이 크다.', 10, 25, 6, [
      ch('bet', '건다 (300은화)', 0.48,
        out([550, 800], 0, null, '역전승이다.'),
        out([0, 0], 0, null, '카드가 한 장 모자랐다.'), 300),
      ch('read_tells', '버릇을 읽고 승부한다', 0.6,
        out([400, 650], 0, null, '눈썹의 떨림을 읽었다.'),
        out([0, 0], -15, null, '읽힌 건 내 쪽이었다.')),
      leave(),
    ]),
  enc('prisoner_chained', 'prisoner', '쇠사슬 죄수',
    '벽에 묶인 죄수가 애원한다. "풀어주면 보답하겠소."', 3, 16, 8, [
      ch('free', '풀어준다', 0.7,
        out([60, 180], 0, fx('prisoner_gratitude', '죄수의 감사', 3, { dropPct: 0.1 }),
          '죄수가 숨겨둔 은화를 알려준다.'),
        out([0, 0], -15, null, '함정이었다. 쇠사슬이 내 발목을 감는다.')),
      ch('interrogate', '정보를 캐묻는다', 0.65,
        out([40, 110], 0, null, '보물 위치를 실토한다.'),
        out([0, 0], 0, null, '입을 다문다.')),
      leave(),
    ]),
  enc('prisoner_witch', 'prisoner', '갇힌 마녀',
    '룬 감옥에 갇힌 마녀가 미소 짓는다. "풀어주면 소원을 들어주지."', 12, 30, 5, [
      ch('free', '룬을 지워 풀어준다', 0.55,
        out([300, 700], 0, fx('witch_blessing', '마녀의 축복', 4, { critPct: 0.15 }),
          '마녀가 축복과 은화를 남기고 사라진다.'),
        out([0, 0], -25, fx('witch_curse', '마녀의 저주', 4, { spdPct: -0.15 }),
          '마녀의 웃음과 함께 저주가 남는다.')),
      ch('bargain', '거래를 제안한다 (100은화)', 0.7,
        out([150, 350], 10, fx('witch_pact', '마녀와의 계약', 3, { silverPct: 0.15 }),
          '계약이 성립했다.'),
        out([-50, -20], 0, null, '은화만 사라지고 마녀는 웃는다.'), 100),
      leave(),
    ]),
  // ---------------------------------------------------------- 유령 / 석상 / 포탈
  enc('ghost_child', 'ghost', '우는 아이 유령',
    '작은 유령이 구석에서 울고 있다. 인형을 잃어버렸다고 한다.', 1, 10, 8, [
      ch('comfort', '달래준다', 0.7,
        out([30, 90], 15, null, '유령이 웃으며 은화를 놓고 사라진다.'),
        out([0, 0], -8, null, '울음소리가 머리를 울린다.')),
      ch('follow', '따라가 본다', 0.6,
        out([80, 200], 0, null, '인형 옆에 보물 주머니가 있었다.'),
        out([0, 0], -15, null, '함정 방으로 이끌렸다.')),
      leave(),
    ]),
  enc('ghost_knight', 'ghost', '유령 기사',
    '녹슨 갑옷의 기사가 검을 들고 길을 막는다. 결투를 청하는 듯하다.', 14, 30, 6, [
      ch('duel', '결투한다', 0.45,
        out([350, 750], -10, fx('knight_honor', '기사의 명예', 4, { atkPct: 0.15, defPct: 0.15 }),
          '기사가 경례하고 사라진다. 보물이 남았다.'),
        out([0, 0], -40, null, '유령의 검이 갑옷을 꿰뚫는다.')),
      ch('oath', '맹세를 나눈다', 0.65,
        out([100, 250], 0, fx('knight_oath', '기사의 맹세', 4, { defPct: 0.2 }),
          '기사가 수호를 약속한다.'),
        out([0, 0], 0, fx('knight_grudge', '기사의 원한', 3, { defPct: -0.15 }),
          '맹세가 어긋나 원한이 남는다.')),
      leave(),
    ]),
  enc('statue_weeping', 'statue', '우는 석상',
    '석상의 눈에서 물이 흐른다. 발치에 동전이 쌓여 있다.', 4, 18, 7, [
      ch('wipe_tears', '눈물을 닦아준다', 0.65,
        out([70, 190], 10, null, '석상이 미소 짓는 것 같다.'),
        out([0, 0], -10, null, '물이 갑자기 뜨거워진다.')),
      ch('break', '석상을 부순다', 0.5,
        out([120, 300], 0, null, '속이 비어 보물이 들어 있었다.'),
        out([0, 0], -20, fx('statue_curse', '석상의 저주', 3, { spdPct: -0.1 }),
          '부서진 석상이 저주를 내뱉는다.')),
      leave(),
    ]),
  enc('statue_golden_idol', 'statue', '황금 우상',
    '눈에 보석이 박힌 황금 우상. 받침대에 경고문이 새겨져 있다.', 10, 28, 6, [
      ch('steal_gem', '보석 눈을 뽑는다', 0.55,
        out([300, 650], 0, null, '보석이 손에 들어왔다.'),
        out([0, 0], -30, null, '화살 함정이 작동한다.')),
      ch('worship', '공물을 바친다 (50은화)', 0.7,
        out([0, 60], 20, fx('idol_blessing', '우상의 축복', 3, { silverPct: 0.2 }),
          '몸이 따뜻해진다.'),
        out([0, 0], 0, null, '아무 반응이 없다.'), 50),
      leave(),
    ]),
  enc('portal_unstable', 'portal', '불안정한 포탈',
    '공간이 찢어져 소용돌이친다. 너머에서 금빛이 새어 나온다.', 8, 30, 6, [
      ch('enter', '뛰어든다', 0.5,
        out([250, 600], -5, fx('portal_touched', '포탈의 흔적', 3, { spdPct: 0.2 }),
          '보물방에 떨어졌다가 돌아왔다.'),
        out([0, 0], -30, null, '몬스터 소굴에 떨어졌다.')),
      ch('stabilize', '룬으로 안정시킨다 (120은화)', 0.75,
        out([200, 450], 0, null, '안정된 포탈 너머 보물을 챙겼다.'),
        out([0, 0], -15, null, '포탈이 폭발하며 튕겨 나갔다.'), 120),
      leave(),
    ]),
  // ---------------------------------------------------------- 대장간 / 우물 / 거울
  enc('forge_abandoned', 'forge', '버려진 대장간',
    '아직 온기가 남은 화로. 좋은 망치가 놓여 있다.', 5, 20, 7, [
      ch('reforge', '무기를 벼린다 (150은화)', 0.7,
        out([0, 0], 0, fx('reforged_edge', '벼린 칼날', 5, { atkPct: 0.2 }),
          '칼날이 예리해졌다.'),
        out([-60, -20], 0, null, '칼날이 갈라져 수리비가 들었다.'), 150),
      ch('scavenge', '고철을 뒤진다', 0.8,
        out([50, 140], 0, null, '팔 수 있는 금속을 찾았다.'),
        out([0, 0], -8, null, '뜨거운 쇳조각에 손을 덴다.')),
      leave(),
    ]),
  enc('well_whispering', 'well', '속삭이는 우물',
    '우물 아래에서 속삭임이 들린다. 동전을 던지면 소원이 이뤄진다고 한다.', 1, 14, 8, [
      ch('throw_coin', '동전을 던진다 (10은화)', 0.6,
        out([60, 170], 10, null, '우물이 은화를 토해낸다.'),
        out([0, 0], 0, null, '속삭임만 커진다.'), 10),
      ch('climb_down', '밧줄을 타고 내려간다', 0.55,
        out([100, 260], 0, null, '바닥에 보물 주머니가 있었다.'),
        out([0, 0], -20, null, '밧줄이 끊어져 떨어졌다.')),
      leave(),
    ]),
  enc('mirror_doppelganger', 'mirror', '거울 속의 나',
    '거울 속 내 모습이 나보다 먼저 웃는다.', 9, 26, 6, [
      ch('fight', '거울을 깨고 싸운다', 0.5,
        out([200, 500], -10, fx('self_mastery', '자기 극복', 4, { critPct: 0.15 }),
          '도플갱어가 은화를 흘리며 사라진다.'),
        out([0, 0], -35, null, '내 약점을 정확히 찔렸다.')),
      ch('talk', '대화를 시도한다', 0.65,
        out([80, 220], 0, fx('mirror_insight', '거울의 통찰', 3, { dropPct: 0.15 }),
          '거울 속 내가 보물 위치를 알려준다.'),
        out([0, 0], -10, null, '거울 속 내가 비웃으며 사라진다.')),
      leave(),
    ]),
  // ---------------------------------------------------------- 무덤 / 수수께끼 / 짐승
  enc('tomb_royal', 'tomb', '왕의 무덤',
    '황금 관이 놓인 무덤. 부장품이 가득하지만 공기가 무겁다.', 16, 30, 5, [
      ch('loot', '부장품을 챙긴다', 0.5,
        out([450, 950], 0, null, '왕의 보물이 손에 들어왔다.'),
        out([50, 150], -35, fx('tomb_curse', '무덤의 저주', 4, { maxHpPct: -0.15 }),
          '망자의 손이 관 밖으로 나온다.')),
      ch('honor', '예를 갖춰 참배한다 (80은화)', 0.75,
        out([100, 300], 25, fx('royal_blessing', '왕의 축복', 4, { defPct: 0.15, silverPct: 0.1 }),
          '왕의 영혼이 보답한다.'),
        out([0, 0], 0, null, '고요만 흐른다.'), 80),
      leave(),
    ]),
  enc('riddle_door', 'riddle', '수수께끼의 문',
    '얼굴이 새겨진 문이 묻는다. "답하면 열리고, 틀리면 아프다."', 6, 24, 7, [
      ch('answer', '답한다', 0.6,
        out([180, 420], 0, null, '문이 열리고 보물방이 나타난다.'),
        out([0, 0], -20, null, '문이 불을 뿜는다.')),
      ch('force', '힘으로 부순다', 0.45,
        out([120, 300], -5, null, '문이 부서지며 보물이 보인다.'),
        out([0, 0], -30, null, '문이 반격한다. 어깨가 빠질 뻔했다.')),
      leave(),
    ]),
  enc('beast_wounded_wolf', 'beast', '다친 늑대',
    '덫에 걸린 늑대가 으르렁거린다. 눈빛이 영리하다.', 2, 16, 7, [
      ch('feed', '먹이를 주고 풀어준다 (30은화)', 0.75,
        out([40, 120], 0, fx('wolf_friend', '늑대의 우정', 4, { spdPct: 0.1, dropPct: 0.1 }),
          '늑대가 보물 냄새를 맡아 안내한다.'),
        out([0, 0], -12, null, '늑대가 손을 문다.'), 30),
      ch('hunt', '사냥한다', 0.6,
        out([80, 200], 0, null, '가죽과 이빨을 팔 수 있다.'),
        out([0, 0], -18, null, '늑대가 마지막 힘을 짜낸다.')),
      leave(),
    ]),
  // ---------------------------------------------------------- 버섯 / 서재 / 모닥불
  enc('mushroom_glow', 'mushroom', '빛나는 버섯밭',
    '은은하게 빛나는 버섯이 가득하다. 먹으면 힘이 난다는 소문이 있다.', 1, 12, 8, [
      ch('eat', '먹어본다', 0.55,
        out([0, 0], 30, fx('mushroom_vigor', '버섯의 활력', 3, { maxHpPct: 0.1 }),
          '몸에 힘이 돈다.'),
        out([0, 0], -15, fx('mushroom_poison', '버섯 독', 2, { atkPct: -0.1 }),
          '시야가 빙글빙글 돈다.')),
      ch('harvest', '수확해 판다', 0.85,
        out([40, 110], 0, null, '약제상이 좋아한다.'),
        out([0, 0], -5, null, '포자가 얼굴에 튄다.')),
      leave(),
    ]),
  enc('library_burned', 'library', '불탄 서재',
    '재 속에서도 읽을 수 있는 책이 남아 있다. 금서가 섞여 있을지도.', 7, 22, 7, [
      ch('read', '금서를 읽는다', 0.7,
        out([50, 150], 0, fx('forbidden_knowledge', '금단의 지식', 4, { critPct: 0.1, dropPct: 0.1 }),
          '보물의 위치가 머리에 새겨진다.'),
        out([0, 0], -10, null, '글자가 눈을 태운다.')),
      ch('search', '재를 뒤진다', 0.75,
        out([70, 190], 0, null, '녹지 않은 은화가 나왔다.'),
        out([0, 0], -8, null, '아직 뜨거운 재에 손을 덴다.')),
      leave(),
    ]),
  enc('campfire_abandoned', 'campfire', '버려진 모닥불',
    '누군가 급히 떠난 모닥불. 아직 불씨가 살아 있다.', 1, 20, 9, [
      ch('rest', '쉬어간다', 0.85,
        out([0, 0], 25, null, '짧은 휴식으로 회복했다.'),
        out([0, 0], -10, null, '매복이었다! 간신히 빠져나왔다.')),
      ch('search', '주변을 뒤진다', 0.7,
        out([30, 100], 0, null, '떨어진 은화 주머니를 찾았다.'),
        out([0, 0], 0, null, '재만 남았다.')),
      leave(),
    ]),
]);

const ENCOUNTER_BY_ID = new Map(ENCOUNTERS.map((e) => [e.id, e]));
export const getEncounter = (id) => ENCOUNTER_BY_ID.get(id) || null;

const isValidFloor = (floor) =>
  Number.isSafeInteger(floor) && floor >= FLOOR_MIN && floor <= FLOOR_MAX;

// 해당 층에 등장 가능한 인카운터 목록. 층이 범위 밖/비정수면 빈 배열.
export function encountersForFloor(floor) {
  if (!isValidFloor(floor)) return [];
  return ENCOUNTERS.filter((e) => floor >= e.minFloor && floor <= e.maxFloor);
}

// 층별 가중 추첨. 성공 시 RNG 정확히 1회 소비.
// 층 범위 밖이거나 등장 가능한 인카운터가 없으면 null, RNG 미소비.
// RNG 누락·비정상 반환값이면 인카운터를 만들지 않고 null(오류).
export function rollEncounter(floor, rng) {
  const pool = encountersForFloor(floor);
  if (!pool.length) return null;
  const draw = drawRng(rng);
  if (!isValidDraw(draw)) return null;
  const total = pool.reduce((s, e) => s + e.weight, 0);
  let roll = draw * total;
  for (const e of pool) { roll -= e.weight; if (roll < 0) return e; }
  return pool[pool.length - 1];
}

// 인카운터 사건 인스턴스 생성. eventId는 본체가 저장 카운터 등으로 만든 고유 ID여야
// 하며(같은 사건 재도착 구분), 미지 인카운터/층 범위 밖/빈 eventId면 null.
export function createEncounterEvent(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const encounter = getEncounter(o.encounterId);
  if (!encounter) return null;
  if (typeof o.eventId !== 'string' || o.eventId.length === 0) return null;
  if (!isValidFloor(o.floor) || o.floor < encounter.minFloor || o.floor > encounter.maxFloor) return null;
  return Object.freeze({
    eventId: o.eventId, encounterId: encounter.id, floor: o.floor, resolved: false,
  });
}

// 저장본 검증: 소수 은화는 정상, 문자열/NaN/음수 잔액과 중복 처리 ID는 오염으로 본다.
export function validateEncounterSave(save) {
  const errors = [];
  if (!save || typeof save !== 'object') return { ok: false, errors: ['no_save'] };
  if (!isNum(save.silver) || save.silver < 0) errors.push('invalid_silver');
  if ('hp' in save && save.hp !== undefined && (!isNum(save.hp) || save.hp < 0)) errors.push('invalid_hp');
  if ('maxHp' in save && save.maxHp !== undefined && (!isNum(save.maxHp) || save.maxHp <= 0)) errors.push('invalid_max_hp');
  const claimed = save.claimedEventIds === undefined ? [] : save.claimedEventIds;
  if (!Array.isArray(claimed)) errors.push('invalid_claimed_event_ids');
  else {
    if (claimed.some((id) => typeof id !== 'string' || !id)) errors.push('invalid_event_id');
    if (new Set(claimed).size !== claimed.length) errors.push('duplicate_event_id');
  }
  return { ok: errors.length === 0, errors };
}

// 선택지 판정 + 보상/페널티 정산(원자적).
// state = createEncounterEvent 결과, save = {silver, hp?, maxHp?, claimedEventIds?}.
// 수락 시 RNG 정확히 2회: ① 성공 판정 ② 은화 추첨(범위가 한 점이어도 소비).
// 거부 시 state/save는 입력 참조 그대로, outcome=null.
// (사전 거부 사유는 RNG 미소비. invalid_rng는 비정상 추첨 지점에서 중단하며,
//  두 번째 추첨이 비정상이면 첫 판정까지 버려 은화·HP·효과·원장이 전부 불변.)
// 은화 손실은 잔액을 0 아래로 내리지 않으며 실제 적용분을 silverDelta로 보고한다.
// hp가 save에 있으면 [0, maxHp]로 clamp해 적용하고, 없으면 hpDelta만 보고한다.
export function resolveEncounterChoice(state, save, choiceId, rng) {
  const reject = (reason) => ({ ok: false, reason, state, save, outcome: null });
  if (!state || typeof state !== 'object') return reject('no_state');
  if (typeof state.eventId !== 'string' || state.eventId.length === 0) return reject('missing_event_id');
  const encounter = getEncounter(state.encounterId);
  if (!encounter) return reject('unknown_encounter');
  if (!isValidFloor(state.floor) || state.floor < encounter.minFloor || state.floor > encounter.maxFloor) {
    return reject('floor_out_of_range');
  }
  if (state.resolved) return reject('already_claimed');
  const choice = encounter.choices.find((c) => c.id === choiceId);
  if (!choice) return reject('unknown_choice');
  if (!save || typeof save !== 'object') return reject('no_save');
  const saveCheck = validateEncounterSave(save);
  if (!saveCheck.ok) {
    return reject(saveCheck.errors.includes('invalid_silver') ? 'invalid_silver' : 'invalid_save');
  }
  const claimed = save.claimedEventIds === undefined ? [] : save.claimedEventIds;
  if (claimed.includes(state.eventId)) return reject('already_claimed');
  if (choice.costSilver > save.silver) return reject('insufficient_silver');

  // 여기부터 추첨 2회 고정. 어느 추첨이든 누락·비정상이면 전체 거부(invalid_rng):
  // 비용 차감·보상·HP·효과·처리 ID 기록을 하나도 적용하지 않는다.
  const judgeDraw = drawRng(rng);
  if (!isValidDraw(judgeDraw)) return reject('invalid_rng');
  const success = judgeDraw < choice.successChance;
  const result = success ? choice.success : choice.failure;
  const span = result.silverMax - result.silverMin;
  const silverDraw = drawRng(rng);
  if (!isValidDraw(silverDraw)) return reject('invalid_rng');
  const rolledSilver = result.silverMin + Math.floor(silverDraw * (span + 1));

  const afterCost = save.silver - choice.costSilver;
  const appliedSilver = Math.max(rolledSilver, -afterCost);
  const nextSave = {
    ...save,
    silver: afterCost + appliedSilver,
    claimedEventIds: Object.freeze([...claimed, state.eventId]),
  };
  let hpDelta = result.hpDelta;
  if (isNum(save.hp)) {
    const cap = isNum(save.maxHp) ? save.maxHp : Infinity;
    const nextHp = clamp(save.hp + hpDelta, 0, cap);
    hpDelta = nextHp - save.hp;
    nextSave.hp = nextHp;
  }
  const nextState = Object.freeze({
    ...state, resolved: true, choiceId: choice.id, success,
  });
  return {
    ok: true, reason: null,
    state: nextState,
    save: Object.freeze(nextSave),
    outcome: Object.freeze({
      encounterId: encounter.id, choiceId: choice.id, success,
      costSilver: choice.costSilver,
      rolledSilver,
      silverDelta: appliedSilver - choice.costSilver,
      hpDelta,
      effect: result.effect,
      message: result.message,
    }),
  };
}

// ---------------------------------------------------------- 데이터 검증
const MOD_KEYS = ['atkPct', 'defPct', 'spdPct', 'critPct', 'maxHpPct', 'silverPct', 'dropPct'];
export function validateEncounterData() {
  const errors = [];
  if (ENCOUNTERS.length < 30) errors.push(`encounters=${ENCOUNTERS.length} (<30)`);
  if (new Set(ENCOUNTERS.map((e) => e.id)).size !== ENCOUNTERS.length) errors.push('encounter id 중복');
  for (const kind of ['merchant', 'altar', 'chest', 'trap', 'mercenary']) {
    if (!ENCOUNTERS.some((e) => e.kind === kind)) errors.push(`${kind} 없음`);
  }
  for (const e of ENCOUNTERS) {
    if (!ENCOUNTER_KINDS.includes(e.kind)) errors.push(`${e.id} kind=${e.kind}`);
    if (!e.name || !e.desc) errors.push(`${e.id} name/desc 없음`);
    if (!isValidFloor(e.minFloor) || !isValidFloor(e.maxFloor) || e.minFloor > e.maxFloor) {
      errors.push(`${e.id} floor 범위 ${e.minFloor}-${e.maxFloor}`);
    }
    if (!(e.weight > 0)) errors.push(`${e.id} weight`);
    if (e.choices.length < 2) errors.push(`${e.id} choices<2`);
    if (new Set(e.choices.map((c) => c.id)).size !== e.choices.length) errors.push(`${e.id} choice id 중복`);
    if (!e.choices.some((c) => c.id === 'leave')) errors.push(`${e.id} leave 없음`);
    for (const c of e.choices) {
      if (!c.label) errors.push(`${e.id}/${c.id} label 없음`);
      if (!(c.successChance >= 0 && c.successChance <= 1)) errors.push(`${e.id}/${c.id} chance`);
      if (!Number.isSafeInteger(c.costSilver) || c.costSilver < 0) errors.push(`${e.id}/${c.id} cost`);
      for (const r of [c.success, c.failure]) {
        if (!Number.isSafeInteger(r.silverMin) || !Number.isSafeInteger(r.silverMax)
          || r.silverMin > r.silverMax) errors.push(`${e.id}/${c.id} silver 범위`);
        if (!Number.isSafeInteger(r.hpDelta)) errors.push(`${e.id}/${c.id} hpDelta`);
        if (!r.message) errors.push(`${e.id}/${c.id} message 없음`);
        if (r.effect) {
          if (!r.effect.id || !(r.effect.durationTurns >= 1)) errors.push(`${e.id}/${c.id} effect`);
          for (const k of Object.keys(r.effect.mods)) {
            if (!MOD_KEYS.includes(k)) errors.push(`${e.id}/${c.id} mod key ${k}`);
          }
        }
      }
    }
  }
  for (let floor = FLOOR_MIN; floor <= FLOOR_MAX; floor += 1) {
    if (encountersForFloor(floor).length < 3) errors.push(`floor ${floor} 인카운터 부족`);
  }
  return errors;
}

export default {
  FLOOR_MIN, FLOOR_MAX, ENCOUNTER_KINDS, ENCOUNTERS,
  drawRng, getEncounter, encountersForFloor, rollEncounter,
  createEncounterEvent, resolveEncounterChoice,
  validateEncounterData, validateEncounterSave,
};
