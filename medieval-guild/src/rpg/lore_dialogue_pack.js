// 《잿빛 길드: 심연의 상인》 — 오프라인 로어/대사 팩 (순수 모듈, MUSE)
// 외부 AI 키가 없어도 로컬 플레이만으로 동작하는 상황별 반응 대사 + 전설/유물/세트 서사 툴팁.
// 규칙: DOM 접근 없음, 외부 요청/키 참조 없음, 상태 저장 없음(입력 -> 반환), 난수는 인자 rng만 사용.
// 미지 직업/동료/상황/아이템 id에도 throw 없이 안전한 fallback을 돌려준다(새 콘텐츠가 없어도 플레이가 멈추지 않는다).
// 본체(world3d/ui/fsm) 무수정 — 통합은 초코 몫.

export const SITUATIONS = Object.freeze([
  'greet', 'battle_start', 'victory', 'defeat', 'low_hp', 'loot_legendary',
  'dungeon_enter', 'boss_meet', 'town', 'camp', 'trade', 'flee', 'level_up', 'ally_down',
]);

export const SPEAKERS = Object.freeze({
  ash_knight: Object.freeze({ id: 'ash_knight', kind: 'hero', name: '잿빛 기사' }),
  flame_mage: Object.freeze({ id: 'flame_mage', kind: 'hero', name: '화염 마법사' }),
  shadow_assassin: Object.freeze({ id: 'shadow_assassin', kind: 'hero', name: '그림자 암살자' }),
  lia: Object.freeze({ id: 'lia', kind: 'companion', name: '리아' }),
  corban: Object.freeze({ id: 'corban', kind: 'companion', name: '코르반' }),
  kaela: Object.freeze({ id: 'kaela', kind: 'companion', name: '카엘라' }),
  sera: Object.freeze({ id: 'sera', kind: 'companion', name: '세라' }),
  valen: Object.freeze({ id: 'valen', kind: 'companion', name: '발렌' }),
  pyromancer: Object.freeze({ id: 'pyromancer', kind: 'mercenary', name: '화염술사' }),
  saint: Object.freeze({ id: 'saint', kind: 'mercenary', name: '성녀' }),
  lancer: Object.freeze({ id: 'lancer', kind: 'mercenary', name: '창병' }),
  marksman: Object.freeze({ id: 'marksman', kind: 'mercenary', name: '명사수' }),
  shieldbearer: Object.freeze({ id: 'shieldbearer', kind: 'mercenary', name: '방패병' }),
  azgoras: Object.freeze({ id: 'azgoras', kind: 'villain', name: '아즈고라스' }),
  nemesis: Object.freeze({ id: 'nemesis', kind: 'villain', name: '네메시스' }),
});

// rng: () => [0,1) 함수 또는 { next() } 객체 양쪽 호환. 유효하지 않으면 0(결정론적 fallback).
export function drawRng(rng) {
  let v;
  try {
    v = typeof rng === 'function' ? rng() : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  } catch {
    v = NaN;
  }
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(0.999999, Math.max(0, v)) : 0;
}

function expand(speaker, table) {
  const out = [];
  for (const situation of Object.keys(table)) {
    table[situation].forEach((text, i) => {
      out.push(Object.freeze({ id: `${speaker}.${situation}.${i}`, speaker, situation, text }));
    });
  }
  return out;
}

const HERO_LINES = [
  ...expand('ash_knight', {
    greet: ['잿빛 서약은 아직 끝나지 않았다. 길을 열어라.', '검은 무겁고, 약속은 더 무겁다. 그래도 간다.'],
    battle_start: ['방패를 세워라. 뒤는 내가 지킨다.', '재가 된 성벽도 무너지기 전엔 성벽이었다. 버텨라.'],
    victory: ['승리는 조용할수록 오래간다. 전리품을 챙겨라.', '오늘도 서약이 우리를 살렸다.'],
    defeat: ['무릎 꿇는 법은 배웠어도, 엎드리는 법은 모른다. 다시 일어서자.', '패배는 재일 뿐이다. 바람이 불면 다시 타오른다.'],
    low_hp: ['아직… 방패를 놓을 때가 아니다.', '피는 식어도 서약은 식지 않는다.'],
    loot_legendary: ['이 무게… 전설은 손에 쥐는 순간부터 빚이 된다.', '옛 기사단의 문장이다. 함부로 휘두르지 마라.'],
    dungeon_enter: ['심연의 입구다. 횃불보다 각오를 먼저 밝혀라.', '여기서부터는 길드의 장부에도 없는 길이다.'],
    boss_meet: ['아즈고라스… 네 그림자 값을 치를 때가 왔다.', '거대한 적일수록, 무릎은 하나뿐이다.'],
  }),
  ...expand('flame_mage', {
    greet: ['불씨는 작게 시작하는 법이야. 지금처럼.', '손끝이 따뜻하네. 좋은 징조야, 아마도.'],
    battle_start: ['전부 태우면 재만 남지. 적당히, 확실하게.', '불꽃은 거짓말을 안 해. 닿으면 타는 거야.'],
    victory: ['봤지? 재는 거짓말을 못 해.', '따뜻하게 끝났네. 다음은 더 크게 가자.'],
    defeat: ['불이 꺼졌다고 끝난 게 아니야. 심지는 남아 있어.', '오늘의 재는 내일의 화약이야. 기억해 둬.'],
    low_hp: ['손이 떨리네… 그래도 불꽃은 내 편이야.', '조금만 더 버티면, 판을 뒤집어 줄게.'],
    loot_legendary: ['이 열기… 심연의 심장이 뛰는 소리 같아.', '전설급 화염석이야. 장갑 없이 만지지 마.'],
    dungeon_enter: ['어둠이 깊을수록 내 불이 잘 보여. 가자.', '습한 공기네. 불 붙이기 전에 기름부터 확인해.'],
    boss_meet: ['네메시스, 네 어둠도 결국은 연료일 뿐이야.', '크네. 태울 맛이 나겠어.'],
  }),
  ...expand('shadow_assassin', {
    greet: ['…왔군. 발소리는 다음부터 줄여.', '그림자는 인사하지 않아. 그래도, 반갑다.'],
    battle_start: ['목표는 정했다. 나머지는 소음일 뿐.', '등 뒤를 조심해. 내 등 뒤 말고, 네 등 뒤.'],
    victory: ['끝났다. 목격자는 없다.', '칼집에 넣는 소리까지가 암살이다. 조용히 챙겨.'],
    defeat: ['그림자도 가끔은 밟힌다. 다음엔 밟은 발을 끊는다.', '살아남았으면 임무는 아직 끝나지 않은 거다.'],
    low_hp: ['피 냄새가 난다. 내 것이라니, 실수했군.', '아직 한 번은 더 찌를 수 있다.'],
    loot_legendary: ['이름 없는 칼이 제일 무섭지. 이건 이름이 너무 많아.', '전설의 단검… 주인을 고르는 눈이 까다롭군.'],
    dungeon_enter: ['어둠은 내 집이다. 너희만 조심하면 돼.', '함정은 발밑보다 머리 위에 많더군.'],
    boss_meet: ['크다고 급소가 없는 건 아니다.', '아즈고라스, 네 목덜미를 오래 봐왔다.'],
  }),
];

const COMPANION_LINES = [
  ...expand('lia', {
    greet: ['장부는 챙겼어. 오늘도 적자만은 피하자.', '왔어? 소문 값은 올랐고, 소금 값은 내렸어.'],
    battle_start: ['싸움도 거래야. 손해 보는 쪽이 먼저 죽는 거지.', '내 뒤에 서. 계산은 내가 할게.'],
    victory: ['수익 확정. 부상자부터 챙기자.', '이긴 김에 전리품 단가부터 매겨 보자.'],
    low_hp: ['아직 장부에 내 이름 지울 때 아니야…', '조금만, 조금만 더 버티면 돼.'],
    loot_legendary: ['이건 가격을 매길 수 없어. 그래서 더 위험해.', '전설급이야. 팔 생각은 접어, 들고 다니는 게 이득이야.'],
    camp: ['모닥불 옆에선 소문도 솔직해지더라.', '내일 경로는 내가 짰어. 믿고 자.'],
  }),
  ...expand('corban', {
    greet: ['길은 험해도, 동행이 있으면 절반은 간 거다.', '짐은 내가 들지. 너는 앞만 봐라.'],
    battle_start: ['내 창이 닿는 곳까지가 안전지대다.', '물러서지 마라. 뒤에는 지킬 게 있다.'],
    victory: ['살아 돌아가는 게 최고의 전리품이다.', '다친 데는 없나? 그럼 됐다.'],
    low_hp: ['아직 서 있다. 그걸로 충분하다.', '내 어깨에 기대라. 쓰러지는 건 나중이다.'],
    loot_legendary: ['옛 전장의 냄새가 난다. 귀한 물건이군.', '이런 건 주인을 시험한다. 조심해서 다뤄라.'],
    camp: ['불침번은 내가 서지. 너희는 자라.', '별이 맑다. 내일은 길이 좋겠군.'],
  }),
  ...expand('kaela', {
    greet: ['검은 빌려주지 않아. 다만, 네 길에 서는 건 허락하지.', '잿빛 검객 카엘라다. 베는 건 적뿐이니 안심해.'],
    battle_start: ['잔불이 번지기 전에 끝낸다.', '내 검이 지나간 자리에 망설임은 없다.'],
    victory: ['마지막 불씨는 언제나 내 몫이지.', '베었다. 다음 적을 데려와.'],
    low_hp: ['상처는 검객의 훈장이야… 그래도 아프네.', '아직 검을 쥐고 있어. 그럼 아직 싸울 수 있어.'],
    loot_legendary: ['이 검, 나를 부르고 있어. 들리는 건 나뿐인가?', '전설의 무게란 이런 거군. 손이 떨리는 게 아니라, 울고 있어.'],
    camp: ['검을 닦는 시간만큼은 누구도 방해하지 마.', '재 속에서도 불씨는 살아남아. 우리처럼.'],
  }),
  ...expand('sera', {
    greet: ['검은 소금 병은 챙겼어. 심연 냄새가 나면 바로 말해.', '세라야. 상처도, 저주도 일단 보여 줘.'],
    battle_start: ['심연의 메아리가 들려… 조심해, 저것들은 소리로 사냥해.', '내 뒤로 붙어. 소금 원을 그릴게.'],
    victory: ['메아리가 잦아들었어. 다들 무사해?', '봉합부터 하자. 승리는 그다음에 기뻐해도 늦지 않아.'],
    low_hp: ['향이 다 떨어져 가… 그래도 손은 멈추지 않을게.', '조금만 참아. 내가 여기 있잖아.'],
    loot_legendary: ['이 유물, 심연이 아직 놓지 않았어. 정화가 필요해.', '속삭임이 들리면 바로 내려놔. 약속해.'],
    camp: ['소금 원을 둘렀어. 오늘 밤은 푹 자도 돼.', '꿈에서 메아리가 들리면 깨워 줘. 혼자 듣지 마.'],
  }),
  ...expand('valen', {
    greet: ['맹세의 방패, 발렌이다. 그대의 길을 지키겠다.', '잿빛 심판은 늦어도 반드시 온다. 오늘도 그렇다.'],
    battle_start: ['내 방패 뒤가 곧 성벽이다. 두려워 마라.', '최후의 보루는 물러서는 법을 모른다.'],
    victory: ['맹세는 지켜졌다. 부상자를 먼저 살피자.', '승리의 종은 조용히 울릴 때 가장 맑다.'],
    low_hp: ['방패가 깨져도 맹세는 깨지지 않는다.', '아직 한 걸음도 물러서지 않았다.'],
    loot_legendary: ['성유물의 빛이다. 함부로 팔 물건이 아니다.', '이 방패의 문장… 옛 기사단이 우리를 보고 있군.'],
    camp: ['기도를 마쳤다. 밤새 내가 지키마.', '맹세는 무겁지만, 함께 지면 가벼워진다.'],
  }),
];

const MERCENARY_LINES = [
  ...expand('pyromancer', {
    greet: ['불은 정직해요. 값만 치르면, 다 태워 드리죠.'],
    battle_start: ['화염구 준비 완료. 어디부터 태울까요?'],
    victory: ['계약 이행 완료. 추가 수당은 없나요?'],
    low_hp: ['불이 약해지고 있어요… 치료가 필요해요.'],
    camp: ['모닥불은 제가 맡죠. 불 다루는 건 제 전문이니까요.'],
  }),
  ...expand('saint', {
    greet: ['상처 입은 자 곁에 서는 것이 제 순례입니다.'],
    battle_start: ['축복이 그대들과 함께하기를.'],
    victory: ['살아남은 모든 이에게 감사 기도를.'],
    low_hp: ['빛이 흐려져도, 기도는 멈추지 않습니다.'],
    camp: ['오늘 밤, 아픈 이가 없기를 기도하겠습니다.'],
  }),
  ...expand('lancer', {
    greet: ['창 한 자루면 길은 열립니다. 고용해 주시죠.'],
    battle_start: ['관통 찌르기, 갑니다!'],
    victory: ['창끝이 닿은 곳에 패배는 없습니다.'],
    low_hp: ['창을 짚고라도 서 있겠습니다.'],
    camp: ['창날을 갈아 두겠습니다. 내일도 찌를 일이 있을 테니요.'],
  }),
  ...expand('marksman', {
    greet: ['백 보 밖의 표적도 놓치지 않습니다.'],
    battle_start: ['저격 준비. 숨을 멈추세요.'],
    victory: ['한 발, 한 명. 깔끔했죠.'],
    low_hp: ['손이 떨리면 명중률도 떨어집니다… 치료를.'],
    camp: ['화살촉을 점검하겠습니다. 밤새 방해 마세요.'],
  }),
  ...expand('shieldbearer', {
    greet: ['방패 뒤는 안전합니다. 그게 제 상품이죠.'],
    battle_start: ['방패벽, 전개! 뒤에 붙으세요.'],
    victory: ['방패는 멀쩡합니다. 저도요.'],
    low_hp: ['방패가 무겁네요… 조금만 버텨 주세요.'],
    camp: ['입구에 방패를 세워 두겠습니다. 푹 주무세요.'],
  }),
];

const VILLAIN_LINES = [
  ...expand('azgoras', {
    boss_meet: ['작은 상인아, 심연의 장부에 네 이름이 적혔다.', '소금과 소문으로 나를 막을 수 있을 것 같으냐.'],
    battle_start: ['그림자가 너희의 값을 매기리라.', '도망칠 길은 이미 재가 되었다.'],
    victory: ['이것으로 끝이 아니다. 심연은 빚을 잊지 않는다.', '오늘의 승리는 내일의 이자로 돌아오리라.'],
    defeat: ['하찮은 것들이… 감히 심연을 거스르다니.', '네 이름은 장부에서 지워지리라.'],
    greet: ['거래를 원하느냐. 대가는 네 그림자다.', '심연은 언제나 손님을 환영한다. 나가는 문은 없지만.'],
    flee: ['도망쳐라. 심연은 기다리는 법을 안다.', '다음 만남에서는 이자까지 받겠다.'],
  }),
  ...expand('nemesis', {
    boss_meet: ['오랜만이군. 네 패배의 냄새를 기억하고 있다.', '네메시스는 잊지 않는다. 너도 알 텐데.'],
    battle_start: ['복수는 차갑게, 칼은 정확하게.', '네 약점은 이미 다 외웠다.'],
    victory: ['오늘은 네가 이겼다. 기록해 두지. 다음을 위해.', '웃어라. 그 웃음까지 갚아 줄 테니.'],
    defeat: ['쓰러져라. 네 이야기는 여기서 끝이다.', '복수는 완성됐다. 재만 남았군.'],
    greet: ['우연이 아니야. 나는 언제나 네 뒤에 있었어.', '그림자 값을 치를 준비는 됐나.'],
    flee: ['도망치는 등까지 기억해 두겠다.', '다음엔 출구를 먼저 막겠다.'],
  }),
];

export const FALLBACK_LINES = Object.freeze([
  Object.freeze({ id: 'fallback.0', speaker: 'unknown', situation: 'any', text: '…바람이 재를 흩날린다. 길은 계속 이어진다.' }),
  Object.freeze({ id: 'fallback.1', speaker: 'unknown', situation: 'any', text: '누군가 조용히 고개를 끄덕인다. 말보다 각오가 먼저다.' }),
  Object.freeze({ id: 'fallback.2', speaker: 'unknown', situation: 'any', text: '심연은 침묵한다. 그래도 발걸음은 멈추지 않는다.' }),
]);

export const DIALOGUE_LINES = Object.freeze([
  ...HERO_LINES, ...COMPANION_LINES, ...MERCENARY_LINES, ...VILLAIN_LINES,
]);

function sanitize(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function linesFor(query = {}) {
  const q = query && typeof query === 'object' ? query : {};
  const speaker = sanitize(q.speaker);
  const situation = sanitize(q.situation);
  return DIALOGUE_LINES
    .filter((l) => (!speaker || l.speaker === speaker) && (!situation || l.situation === situation))
    .map((l) => ({ ...l }));
}

// 상황별 대사 1줄 선택. fallback 순서: (화자+상황) -> (화자) -> (상황) -> 범용 fallback.
// 후보가 1개면 추첨하지 않는다(정확히 필요한 추첨만). 어떤 입력에도 throw하지 않는다.
export function pickLine(query = {}) {
  const q = query && typeof query === 'object' ? query : {};
  const speaker = sanitize(q.speaker);
  const situation = sanitize(q.situation);
  const exclude = new Set(Array.isArray(q.excludeIds) ? q.excludeIds.filter((x) => typeof x === 'string') : []);
  const pools = [
    DIALOGUE_LINES.filter((l) => speaker && situation && l.speaker === speaker && l.situation === situation),
    DIALOGUE_LINES.filter((l) => speaker && l.speaker === speaker),
    DIALOGUE_LINES.filter((l) => situation && l.situation === situation),
  ];
  for (const pool of pools) {
    const usable = pool.filter((l) => !exclude.has(l.id));
    const candidates = usable.length > 0 ? usable : pool;
    if (candidates.length === 0) continue;
    const idx = candidates.length === 1 ? 0 : Math.floor(drawRng(q.rng) * candidates.length);
    return { ...candidates[idx], fallback: false };
  }
  const idx = FALLBACK_LINES.length === 1 ? 0 : Math.floor(drawRng(q.rng) * FALLBACK_LINES.length);
  return { ...FALLBACK_LINES[idx], fallback: true };
}

// 전설 아이템·유물·세트 고유 서사 툴팁. id는 본체 gear id와 겹치는 것은 같은 id를 쓰고,
// 아직 본체에 없는 전설/세트는 lore 전용 id로 둔다(통합 시 초코가 매핑).
export const LORE_TOOLTIPS = Object.freeze([
  { id: 'w_saltbrand', kind: 'legendary', name: '소금불꽃 검', flavor: '소금 광산의 심장에서 벼린 검. 칼날에 닿은 상처는 소금처럼 쓰리고, 심연의 피조물은 그 쓰라림을 두려워한다.', origin: '잿빛 기사단 최후의 대장장이가 남긴 유작.' },
  { id: 'r_salt_crown_shard', kind: 'relic', name: '소금왕관 파편', flavor: '무너진 소금왕국의 왕관 조각. 쥐고 있으면 먼 파도 소리가 들린다는 소문이 있다.', origin: '심연에 잠긴 왕국의 마지막 증거.' },
  { id: 'r_whisper_earring', kind: 'relic', name: '소문 귀걸이', flavor: '시장의 속삭임을 먼저 듣는 귀걸이. 다만, 듣지 말아야 할 소문까지 들려준다.', origin: '소문 상인 길드의 초대 길드장이 쓰던 물건.' },
  { id: 'legend_ash_oath_blade', kind: 'legendary', name: '잿빛 서약검', flavor: '서약을 어긴 자의 손에서는 재처럼 부서지고, 지킨 자의 손에서는 성벽처럼 단단해진다.', origin: '잿빛 기사단 단장의 검.' },
  { id: 'legend_ember_heart_staff', kind: 'legendary', name: '잔불 심장 지팡이', flavor: '꺼지지 않는 잔불이 박힌 지팡이. 주인의 심장이 뛸 때마다 불꽃도 함께 뛴다.', origin: '화염 마법사들의 성지, 잿더미 탑에서 회수.' },
  { id: 'legend_shadow_fang', kind: 'legendary', name: '그림자 송곳니', flavor: '빛 아래에서는 보이지 않는 단검. 그림자 속에서만 그 이빨이 드러난다.', origin: '이름 없는 암살자 길드의 대대로 전해지는 칼.' },
  { id: 'legend_abyss_ledger', kind: 'legendary', name: '심연의 장부', flavor: '아즈고라스의 빚이 적힌 장부. 이름을 지우면 빚도 사라지지만, 지운 자의 이름이 대신 적힌다.', origin: '심연의 상인이 떨어뜨린 단 한 권.' },
  { id: 'legend_nemesis_mirror', kind: 'legendary', name: '네메시스의 거울', flavor: '거울 속의 나는 언제나 한 수 앞을 노려본다. 오래 들여다보면 그쪽이 진짜가 된다.', origin: '복수의 화신이 남긴 유품.' },
  { id: 'relic_black_salt_vial', kind: 'relic', name: '검은 소금 병', flavor: '심연의 메아리를 잠재우는 검은 소금. 세라는 이것 없이는 던전에 들어가지 않는다.', origin: '소금 사제들의 정화 의식에서 만들어진다.' },
  { id: 'relic_oath_shield_fragment', kind: 'relic', name: '맹세의 방패 파편', flavor: '깨진 방패의 한 조각. 그래도 맹세는 깨지지 않았다는 증거로 발렌이 품고 다닌다.', origin: '최후의 보루 전투에서 회수.' },
  { id: 'relic_lucky_coin', kind: 'relic', name: '행운의 은화', flavor: '어느 쪽으로 던져도 앞면이 나온다는 은화. 단, 심연에서는 뒷면만 나온다고 한다.', origin: '길드 창설자의 첫 거래 대금.' },
  { id: 'set_ash_knight', kind: 'set', name: '잿빛 기사 세트', flavor: '재가 된 성벽의 기사들이 입던 갑주 일습. 전부 갖추면 서약의 무게가 어깨를 짓누르지만, 발걸음은 흔들리지 않는다.', origin: '잿빛 기사단 무기고의 봉인 해제품.' },
  { id: 'set_ember_court', kind: 'set', name: '잔불 궁정 세트', flavor: '불꽃 궁정의 마법사들이 입던 예복 일습. 옷자락에서 언제나 따뜻한 재 냄새가 난다.', origin: '잿더미 탑 상층에서 발견.' },
  { id: 'set_shadow_veil', kind: 'set', name: '그림자 베일 세트', flavor: '그림자를 천처럼 짜 만든 암살자 일습. 입은 자의 발소리는 소문보다 조용하다.', origin: '이름 없는 길드의 졸업 선물.' },
  { id: 'set_salt_merchant', kind: 'set', name: '소금 상인 세트', flavor: '소금과 소문을 함께 파는 길드 상인의 일습. 주머니마다 장부와 비상금이 들어 있다.', origin: '길드 본점의 우수 상인 포상품.' },
  { id: 'set_abyss_walker', kind: 'set', name: '심연 보행자 세트', flavor: '심연을 걷고 돌아온 자만이 입을 수 있는 일습. 옷감에 메아리가 배어 있어 밤마다 속삭인다.', origin: '귀환자 단 한 명이 남긴 장비.' },
].map((t) => Object.freeze(t)));

export const FALLBACK_TOOLTIP = Object.freeze({
  id: 'unknown', kind: 'unknown', name: '이름 없는 물건',
  flavor: '아직 이야기가 적히지 않은 물건이다. 그래도 쓸모는 있다.',
  origin: '출처 불명.',
});

// 미지 id에도 throw 없이 fallback 툴팁 반환. 입력 무변경, 반환은 복사본.
export function getLoreTooltip(id) {
  const key = sanitize(id);
  const found = key ? LORE_TOOLTIPS.find((t) => t.id === key) : null;
  return found ? { ...found, fallback: false } : { ...FALLBACK_TOOLTIP, id: key || 'unknown', fallback: true };
}

export function listLoreTooltips(kind) {
  const k = sanitize(kind);
  return LORE_TOOLTIPS.filter((t) => !k || t.kind === k).map((t) => ({ ...t }));
}

export function validateLorePack() {
  const issues = [];
  const ids = new Set();
  for (const l of DIALOGUE_LINES) {
    if (ids.has(l.id)) issues.push(`duplicate line id: ${l.id}`);
    ids.add(l.id);
    if (!SPEAKERS[l.speaker]) issues.push(`unknown speaker: ${l.id}`);
    if (!SITUATIONS.includes(l.situation)) issues.push(`unknown situation: ${l.id}`);
    if (!l.text) issues.push(`empty text: ${l.id}`);
  }
  const tipIds = new Set();
  for (const t of LORE_TOOLTIPS) {
    if (tipIds.has(t.id)) issues.push(`duplicate tooltip id: ${t.id}`);
    tipIds.add(t.id);
    if (!['legendary', 'relic', 'set'].includes(t.kind)) issues.push(`unknown tooltip kind: ${t.id}`);
  }
  return { ok: issues.length === 0, lineCount: DIALOGUE_LINES.length, tooltipCount: LORE_TOOLTIPS.length, issues };
}

export default Object.freeze({
  SITUATIONS, SPEAKERS, DIALOGUE_LINES, FALLBACK_LINES, LORE_TOOLTIPS, FALLBACK_TOOLTIP,
  drawRng, linesFor, pickLine, getLoreTooltip, listLoreTooltips, validateLorePack,
});
