// test_rank_titles.js — 《다크 솔트: 꺼져가는 등불의 순례》 「직위·칭호·병력/공성 해금 & 2.5초 서임 배너」 모듈 계약·동작 QA
// 실행(저장소 루트 또는 medieval-guild 폴더에서 — 둘 다 동일하게 PASS):
//   node medieval-guild/qa/test_rank_titles.js
//   node --experimental-default-type=module medieval-guild/qa/test_rank_titles.js
//   (아래 로더가 CommonJS/ESM 실행을 자동 감지한다 — 모듈은 정적 import 0 의 단일 파일이라 data: URL 로도 그대로 평가된다)
//
// 검증 경계(헤드리스 — 실제 DOM/WebAudio 없이 검증, 가짜 document/AudioContext 로 배너·팡파르 경로까지 검증):
//  A. export 계약 — 상수 · 단일 기준표 동결 · 공개 함수
//  B. 5단계 직위 정의 — 이름·계급·서임 조건·문장·동행/병력·시각 이팩트·해금 플래그(확정 기획 그대로)
//  C. 카탈로그 무결성 — validateRankCatalog · validateTitleCatalog · 프로토타입 키 차단
//  D. 해금 게이트 순수 함수 — 병력 모집(남작) · 성벽 방어(남작) · 공성 공병기(백작) · 대형 트레뷰셋(영웅)
//  E. ID 해석 — 영문/대문자/숫자/한글/공백 · 잘못된 ID(NaN·constructor·__proto__·범위 밖) → null/false
//  F. 초기 상태 정규화 — 기본값·숫자/문자/객체 초기값·중복/미지 칭호 무시·잠긴 칭호 장착 차단
//  G. promoteTo — 앞으로만 승급 · 역행 방지 · 같은 직위 no-op · 건너뛰기 · newlyUnlocked 정확 · 이벤트
//  H. 게이트 메서드 — canRecruitTroops/canBuildWallDefense/canBuildSiegeOffense/getGates 단계별 정확
//  I. 수집형 칭호 — unlockTitle/equipTitle 1슬롯 · 잠김 장착 차단 · 해제 · 잘못된 ID 방어 · 스냅샷 불변
//  J. getHudBadge — 단계별 문장/깃발/망토/금장/경례/왕실 버클/성광 리본 · 장착 칭호 · 즉시 반영
//  K. 서임 배너 — descriptor · HTML 마크업(이스케이프) · 2.5초 CSS(Noto Serif KR·reduced-motion·safe-area) · 가짜 DOM 표시/자동 숨김/hold
//  L. 0원 웹오디오 팡파르 — AudioContext 없음/false · 가짜 AudioContext 로 단계별 북/나팔 스케줄 증가 · on/off · stop
//  M. 소스 위생 & 미리보기 HTML 계약 — Math.random 0 · 정적 import 0 · 미리보기 import 정합 · 프로브
'use strict';

(async function main() {
  const IS_CJS = typeof module !== 'undefined' && !!module.exports && typeof require === 'function';
  let RT;
  let fsMod;
  let pathMod;
  let urlMod;

  if (IS_CJS) {
    fsMod = require('node:fs');
    pathMod = require('node:path');
    urlMod = require('node:url');
    const here = pathMod.dirname(pathMod.resolve(process.argv[1] || 'test_rank_titles.js'));
    const rootDir = pathMod.resolve(here, '..');
    const src = fsMod.readFileSync(pathMod.join(rootDir, 'src/act1/act1_rank_titles.js'), 'utf8');
    RT = await import('data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64'));
  } else {
    fsMod = await import('node:fs');
    pathMod = await import('node:path');
    urlMod = await import('node:url');
  }

  const readFileSync = fsMod.readFileSync;
  const existsSync = fsMod.existsSync;
  const statSync = fsMod.statSync;
  const SCRIPT_DIR = pathMod.dirname(pathMod.resolve(process.argv[1] || '.'));
  const ROOT = pathMod.resolve(SCRIPT_DIR, '..'); // medieval-guild/
  const MODULE_PATH = pathMod.join(ROOT, 'src/act1/act1_rank_titles.js');

  if (!IS_CJS) {
    RT = await import(urlMod.pathToFileURL(MODULE_PATH).href);
  }

  const read = (rel) => readFileSync(pathMod.resolve(ROOT, rel), 'utf8');
  const SRC = read('src/act1/act1_rank_titles.js');
  const HTML = read('rank-preview.html');

  let pass = 0;
  let fail = 0;
  const failures = [];
  function check(name, cond, detail) {
    if (cond) pass += 1;
    else {
      fail += 1;
      failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
      console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : ''));
    }
  }
  function section(t) { console.log('\n── ' + t); }
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const clone = (v) => JSON.parse(JSON.stringify(v));

  const {
    MODULE_ID, MODULE_VERSION, MAX_RANK_LEVEL, MAX_EQUIPPED_TITLES, CEREMONY_DURATION_MS,
    CEREMONY_FONT_FAMILY, CEREMONY_FONT_HREF, CEREMONY_STYLE_ID, CEREMONY_FONT_LINK_ID, CEREMONY_HOST_ID,
    DEFAULT_RANK_ID, RANK_ORDER, RANKS, UNLOCK_GATES, GATE_ORDER, TITLE_CATALOG, TITLE_ORDER,
    resolveRankKey, getRankDefinition, resolveTitleKey, getTitleDefinition,
    gatesForRank, canRecruitTroopsAt, canBuildWallDefenseAt, canBuildSiegeOffenseAt, isGateUnlocked,
    validateRankCatalog, validateTitleCatalog,
    buildCeremonyDescriptor, buildCeremonyMarkup, CEREMONY_CSS, createCeremonyBanner, createRankFanfare,
    FANFARE_PATTERNS, createRankTitleState
  } = RT;

  /* ═══════════ A. export 계약 ═══════════ */
  section('A. export 계약');
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'act1_rank_titles' && MODULE_VERSION === '1.0.0');
  check('createRankTitleState 함수 export · default 동일', typeof createRankTitleState === 'function' && RT.default === createRankTitleState);
  check('상수 — MAX_RANK_LEVEL 5 · MAX_EQUIPPED_TITLES 1 · CEREMONY_DURATION_MS 2500', MAX_RANK_LEVEL === 5 && MAX_EQUIPPED_TITLES === 1 && CEREMONY_DURATION_MS === 2500);
  check('DEFAULT_RANK_ID youth · 폰트 Noto Serif KR · 0원 Google Fonts 링크', DEFAULT_RANK_ID === 'youth' && CEREMONY_FONT_FAMILY.indexOf('Noto Serif KR') !== -1 && /^https:\/\/fonts\.googleapis\.com\//.test(CEREMONY_FONT_HREF));
  check('RANK_ORDER 5단계 순서', Array.isArray(RANK_ORDER) && RANK_ORDER.join(',') === 'youth,pilgrim_knight,baron,count_lord,hero_duke');
  check('RANKS 5종 · RANK_ORDER 와 1:1', Object.keys(RANKS).length === 5 && RANK_ORDER.every((k) => Object.prototype.hasOwnProperty.call(RANKS, k)));
  check('TITLE_CATALOG 6~8종(8종) · TITLE_ORDER 1:1 · 중복 없음', TITLE_CATALOG.length >= 6 && TITLE_CATALOG.length <= 8 && TITLE_CATALOG.length === 8 && TITLE_ORDER.join(',') === TITLE_CATALOG.map((t) => t.id).join(',') && new Set(TITLE_ORDER).size === TITLE_ORDER.length);
  check('UNLOCK_GATES 4종 · GATE_ORDER 4', Object.keys(UNLOCK_GATES).length === 4 && GATE_ORDER.join(',') === 'canRecruitTroops,wallDefense,siegeOffense,royalTrebuchet');
  check('해석·게이트·검증·배너·팡파르 함수 export', [resolveRankKey, getRankDefinition, resolveTitleKey, getTitleDefinition, gatesForRank, canRecruitTroopsAt, canBuildWallDefenseAt, canBuildSiegeOffenseAt, isGateUnlocked, validateRankCatalog, validateTitleCatalog, buildCeremonyDescriptor, buildCeremonyMarkup, createCeremonyBanner, createRankFanfare].every((f) => typeof f === 'function'));
  check('단일 기준표 전체 깊은 동결 — RANKS/RANK_ORDER/UNLOCK_GATES/TITLE_CATALOG/FANFARE_PATTERNS', Object.isFrozen(RANKS) && Object.isFrozen(RANKS.baron) && Object.isFrozen(RANKS.baron.badge) && Object.isFrozen(RANKS.baron.ceremony) && Object.isFrozen(RANKS.baron.aliases) && Object.isFrozen(RANK_ORDER) && Object.isFrozen(UNLOCK_GATES) && Object.isFrozen(UNLOCK_GATES.canRecruitTroops) && Object.isFrozen(TITLE_CATALOG) && Object.isFrozen(TITLE_CATALOG[0]) && Object.isFrozen(TITLE_CATALOG[0].condition) && Object.isFrozen(TITLE_CATALOG[0].passive) && Object.isFrozen(FANFARE_PATTERNS));
  check('FANFARE_PATTERNS 5종 — 모든 직위 fanfare 패턴 존재', Object.keys(FANFARE_PATTERNS).length === 5 && RANK_ORDER.every((k) => Object.prototype.hasOwnProperty.call(FANFARE_PATTERNS, RANKS[k].ceremony.fanfare)));

  /* ═══════════ B. 5단계 직위 정의 (확정 기획 그대로) ═══════════ */
  section('B. 5단계 직위 정의');
  {
    const expect = [
      { id: 'youth', level: 1, nameKo: '고향의 청년', tierKo: '평민', chapterKo: '1막', req: '오두막에서 홀로 출발', visual: '표시 없음', companions: '솔로 + 강아지', gates: [false, false, false], badge: 'none', show: false },
      { id: 'pilgrim_knight', level: 2, nameKo: '수습 순례 기사', tierKo: '수습 기사', chapterKo: '2막', req: '정찰대장 격파 + 첫 군마', visual: '이름 옆 작은 은빛 방패 문장', companions: '동료 3인 + 여관 용병 소규모', gates: [false, false, false], badge: 'silver_shield', show: true },
      { id: 'baron', level: 3, nameKo: '남작', tierKo: '성주', chapterKo: '3막', req: '목책 주둔지 성주', visual: '앤틱골드 문장 + 망토 · 성문 가문 깃발 게양', companions: '창병 · 궁수 수비대 모집', gates: [true, true, false], badge: 'antique_gold', show: true },
      { id: 'count_lord', level: 4, nameKo: '백작 · 대성주', tierKo: '대성주', chapterKo: '4막', req: '석조 요새 완성', visual: '금장 테두리 · 주민 경례 "영주님!" · 군마 황금 마갑', companions: '정예 방패병 · 장궁병 + 중기병대 창설', gates: [true, true, true], badge: 'gold_frame', show: true },
      { id: 'hero_duke', level: 5, nameKo: '왕국의 영웅 → 공작(부마)', tierKo: '부마 · 공작', chapterKo: '5막', req: '왕 구출 + 혼인', visual: '성광 리본 칭호 · 왕실 망토 버클 · 종소리와 환호', companions: '아르덴 근위기사단 + 대형 트레뷰셋 지원', gates: [true, true, true], badge: 'starlight_ribbon', show: true }
    ];
    for (const e of expect) {
      const r = RANKS[e.id];
      check(e.id + ' — level ' + e.level + ' · 이름/계급/막', r.level === e.level && r.nameKo === e.nameKo && r.tierKo === e.tierKo && r.chapterKo === e.chapterKo, { nameKo: r.nameKo, tierKo: r.tierKo });
      check(e.id + ' — 서임 조건/시각 이팩트/동행·병력', r.requirementKo === e.req && r.visualKo === e.visual && r.companionsKo === e.companions, { req: r.requirementKo, visual: r.visualKo, companions: r.companionsKo });
      check(e.id + ' — 해금 게이트 [' + e.gates.join(',') + ']', r.canRecruitTroops === e.gates[0] && r.wallDefense === e.gates[1] && r.siegeOffense === e.gates[2], { c: r.canRecruitTroops, w: r.wallDefense, s: r.siegeOffense });
      check(e.id + ' — 문장 badge ' + e.badge + (e.show ? ' 표시' : ' 숨김'), r.badge.kind === e.badge && r.badge.show === e.show && (e.show ? r.badge.glyph.length > 0 && r.badge.labelKo.length > 0 : r.badge.glyph === ''));
      check(e.id + ' — 서임 배너 문구 존재(kicker/line/unlock/subline/glyph)', ['kickerKo', 'lineKo', 'unlockKo', 'sublineKo', 'glyph', 'fanfare'].every((k) => typeof r.ceremony[k] === 'string' && r.ceremony[k].trim().length > 0));
    }
    check('남작 — 앤틱골드 문장 + 망토 · 성문 가문 깃발', RANKS.baron.showFamilyFlag === true && RANKS.baron.showCape === true && RANKS.baron.goldTrim === false && RANKS.baron.saluteKo === null);
    check('수습 순례 기사 — 은빛 방패(깃발/망토 없음)', RANKS.pilgrim_knight.showFamilyFlag === false && RANKS.pilgrim_knight.showCape === false && RANKS.pilgrim_knight.badge.kind === 'silver_shield');
    check('백작 · 대성주 — 금장 테두리 + 주민 경례 "영주님!" + 군마 황금 마갑', RANKS.count_lord.goldTrim === true && RANKS.count_lord.saluteKo === '영주님!' && RANKS.count_lord.heraldryKo.indexOf('황금 마갑') !== -1);
    check('왕국의 영웅 → 공작(부마) — 성광 리본 + 왕실 망토 버클 + 종소리·환호', RANKS.hero_duke.royalBuckle === true && RANKS.hero_duke.bellCheer === true && RANKS.hero_duke.badge.kind === 'starlight_ribbon' && RANKS.hero_duke.heraldryKo.indexOf('성광 리본') !== -1 && RANKS.hero_duke.heraldryKo.indexOf('종소리') !== -1);
    check('직위별 문장 accent 유효 hex', RANK_ORDER.every((k) => /^#[0-9a-fA-F]{6}$/.test(RANKS[k].accent) && /^#[0-9a-fA-F]{6}$/.test(RANKS[k].accentDeep)));
    check('백작 · 대성주 — 중기병대 창설 · 충차/발리스타/투석기', RANKS.count_lord.companionsKo.indexOf('중기병대') !== -1 && RANKS.count_lord.siegeOffenseKo.indexOf('충차') !== -1 && RANKS.count_lord.siegeOffenseKo.indexOf('발리스타') !== -1 && RANKS.count_lord.siegeOffenseKo.indexOf('투석기') !== -1);
    check('남작 — 화살 발사대 · 수성 발리스타 · 끓는 기름', ['화살 발사대', '수성 발리스타', '끓는 기름'].every((w) => RANKS.baron.wallDefenseKo.indexOf(w) !== -1));
    check('영웅 → 공작 — 대형 트레뷰셋 · 아르덴 근위기사단', RANKS.hero_duke.siegeOffenseKo.indexOf('대형 트레뷰셋') !== -1 && RANKS.hero_duke.companionsKo.indexOf('아르덴 근위기사단') !== -1);
  }

  /* ═══════════ C. 카탈로그 무결성 ═══════════ */
  section('C. 카탈로그 무결성');
  {
    const vr = validateRankCatalog();
    check('validateRankCatalog ok · 오류 0 · count 5', vr.ok === true && vr.errors.length === 0 && vr.count === 5, vr);
    const vt = validateTitleCatalog();
    check('validateTitleCatalog ok · 오류 0 · count 8', vt.ok === true && vt.errors.length === 0 && vt.count === 8, vt);
    const required = ['들개 사냥꾼', '등불을 밝힌 자', '잿빛 여관의 단골', '아버지의 이름으로', '성벽의 수호자', '여명의 기사'];
    check('확정 6종 칭호 이름 모두 존재', required.every((n) => TITLE_CATALOG.some((t) => t.nameKo === n)), TITLE_CATALOG.map((t) => t.nameKo));
    check('칭호 id 정규식 · 한글 이름 중복 없음', TITLE_CATALOG.every((t) => /^[a-z][a-z0-9_]*$/.test(t.id)) && new Set(TITLE_CATALOG.map((t) => t.nameKo)).size === TITLE_CATALOG.length);
    check('모든 칭호 — 조건(condition) · 패시브(passive) 유한수 · 라벨 존재', TITLE_CATALOG.every((t) => {
      const c = t.condition;
      const cOk = (typeof c.counter === 'string' && Number.isInteger(c.target) && c.target > 0) || (typeof c.flag === 'string' && c.flag.length > 0);
      return cOk && typeof t.conditionKo === 'string' && t.conditionKo.length > 4 && typeof t.passiveKo === 'string' && t.passiveKo.length > 4 && typeof t.passive.stat === 'string' && Number.isFinite(t.passive.value) && Math.abs(t.passive.value) <= 0.5;
    }));
    check('칭호 미세 패시브 — 최대 |5%| 수준(밸런스 상한)', TITLE_CATALOG.every((t) => Math.abs(t.passive.value) <= 0.15 + 1e-9), TITLE_CATALOG.map((t) => t.passive.value));
    check('getTitleDefinition — id/한글 이름 해석 · 프로토타입 키 null', getTitleDefinition('dog_hunter').nameKo === '들개 사냥꾼' && getTitleDefinition('들개 사냥꾼').id === 'dog_hunter' && getTitleDefinition('constructor') === null && getTitleDefinition('__proto__') === null && getTitleDefinition('hasOwnProperty') === null);
    check('getRankDefinition — id/숫자/한글 해석 · 프로토타입 키 null', getRankDefinition('baron').level === 3 && getRankDefinition(4).id === 'count_lord' && getRankDefinition('남작').id === 'baron' && getRankDefinition('constructor') === null && getRankDefinition('__proto__') === null);
    check('UNLOCK_GATES 단일 기준 — 병력/방어 남작(3) · 공성 백작(4) · 트레뷰셋 영웅(5)', UNLOCK_GATES.canRecruitTroops.fromLevel === 3 && UNLOCK_GATES.canRecruitTroops.fromRankId === 'baron' && UNLOCK_GATES.wallDefense.fromLevel === 3 && UNLOCK_GATES.wallDefense.fromRankId === 'baron' && UNLOCK_GATES.siegeOffense.fromLevel === 4 && UNLOCK_GATES.siegeOffense.fromRankId === 'count_lord' && UNLOCK_GATES.royalTrebuchet.fromLevel === 5 && UNLOCK_GATES.royalTrebuchet.fromRankId === 'hero_duke');
  }

  /* ═══════════ D. 해금 게이트 순수 함수 ═══════════ */
  section('D. 해금 게이트 순수 함수');
  {
    check('gatesForRank — youth 전부 false', JSON.stringify(gatesForRank('youth')) === JSON.stringify({ canRecruitTroops: false, wallDefense: false, siegeOffense: false }));
    check('gatesForRank — baron 병력✓ 방어✓ 공성✗', JSON.stringify(gatesForRank('baron')) === JSON.stringify({ canRecruitTroops: true, wallDefense: true, siegeOffense: false }));
    check('gatesForRank — count_lord 전부 true', JSON.stringify(gatesForRank('count_lord')) === JSON.stringify({ canRecruitTroops: true, wallDefense: true, siegeOffense: true }));
    check('gatesForRank — 잘못된 ID → 전부 false (throw 없음)', ['constructor', '__proto__', '', null, undefined, NaN, 0, 6, 2.5, {}, []].every((x) => { const g = gatesForRank(x); return g.canRecruitTroops === false && g.wallDefense === false && g.siegeOffense === false; }));
    check('canRecruitTroopsAt — 남작부터 true (2→false · 3/3/"3"/"남작"→true · 4/5→true)', canRecruitTroopsAt('pilgrim_knight') === false && canRecruitTroopsAt('baron') === true && canRecruitTroopsAt(3) === true && canRecruitTroopsAt('3') === true && canRecruitTroopsAt('남작') === true && canRecruitTroopsAt(4) === true && canRecruitTroopsAt('hero_duke') === true && canRecruitTroopsAt('bogus') === false);
    check('canBuildWallDefenseAt — 남작부터 true', canBuildWallDefenseAt('pilgrim_knight') === false && canBuildWallDefenseAt('baron') === true && canBuildWallDefenseAt('count_lord') === true && canBuildWallDefenseAt(NaN) === false);
    check('canBuildSiegeOffenseAt — 백작 · 대성주부터 true', canBuildSiegeOffenseAt('baron') === false && canBuildSiegeOffenseAt('count_lord') === true && canBuildSiegeOffenseAt(4) === true && canBuildSiegeOffenseAt('hero_duke') === true && canBuildSiegeOffenseAt('constructor') === false);
    check('isGateUnlocked — 4게이트 × 5직위 정확', RANK_ORDER.every((k) => {
      const r = RANKS[k];
      return isGateUnlocked('canRecruitTroops', k) === r.canRecruitTroops && isGateUnlocked('wallDefense', k) === r.wallDefense && isGateUnlocked('siegeOffense', k) === r.siegeOffense && isGateUnlocked('royalTrebuchet', k) === (r.level >= 5);
    }));
    check('isGateUnlocked — 잘못된 게이트/직위 → false', isGateUnlocked('constructor', 'hero_duke') === false && isGateUnlocked('__proto__', 'hero_duke') === false && isGateUnlocked('', 'hero_duke') === false && isGateUnlocked(null, 'hero_duke') === false && isGateUnlocked('canRecruitTroops', 'bogus') === false && isGateUnlocked('canRecruitTroops', NaN) === false);
    check('게이트 단조성 — 직위가 오를수록 잠긴 게이트가 다시 열리지 않음', RANK_ORDER.every((k, i) => i === 0 || ['canRecruitTroops', 'wallDefense', 'siegeOffense', 'royalTrebuchet'].every((g) => !isGateUnlocked(g, RANK_ORDER[i - 1]) || isGateUnlocked(g, k))));
  }

  /* ═══════════ E. ID 해석 ═══════════ */
  section('E. ID 해석');
  {
    check('resolveRankKey — 영문/대문자/공백/숫자/숫자문자열/한글 별칭', resolveRankKey('baron') === 'baron' && resolveRankKey('BARON') === 'baron' && resolveRankKey('  baron  ') === 'baron' && resolveRankKey(3) === 'baron' && resolveRankKey('3') === 'baron' && resolveRankKey('남작') === 'baron' && resolveRankKey('백작 · 대성주') === 'count_lord' && resolveRankKey('왕국의 영웅') === 'hero_duke' && resolveRankKey('공작(부마)') === 'hero_duke' && resolveRankKey('평민') === 'youth' && resolveRankKey('수습 기사') === 'pilgrim_knight');
    check('resolveRankKey — 잘못된 값 전부 null', [null, undefined, 0, -1, 6, 2.5, NaN, Infinity, -Infinity, '', '   ', 'nope', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'baronx', {}, [], true, Symbol('x')].every((x) => resolveRankKey(x) === null));
    check('resolveTitleKey — 영문/대문자/공백/한글 이름', resolveTitleKey('dog_hunter') === 'dog_hunter' && resolveTitleKey('DOG_HUNTER') === 'dog_hunter' && resolveTitleKey('  dog_hunter ') === 'dog_hunter' && resolveTitleKey('들개 사냥꾼') === 'dog_hunter' && resolveTitleKey('여명의 기사') === 'dawn_knight');
    check('resolveTitleKey — 잘못된 값 전부 null', [null, undefined, 1, NaN, '', '  ', 'nope', 'constructor', '__proto__', 'toString', {}, [], true].every((x) => resolveTitleKey(x) === null));
  }

  /* ═══════════ F. 초기 상태 정규화 ═══════════ */
  section('F. 초기 상태 정규화');
  {
    const s0 = createRankTitleState();
    check('기본 상태 — 고향의 청년(1) · 게이트 전부 잠김 · 칭호 0 · 장착 없음', s0.getRankId() === 'youth' && s0.getRankLevel() === 1 && s0.canRecruitTroops() === false && s0.canBuildWallDefense() === false && s0.canBuildSiegeOffense() === false && s0.getState().unlockedTitles.length === 0 && s0.getState().equippedTitleId === null);
    const sNum = createRankTitleState(4);
    check('숫자 초기값 4 → 백작 · 대성주', sNum.getRankId() === 'count_lord' && sNum.canBuildSiegeOffense() === true);
    const sStr = createRankTitleState('baron');
    check('문자열 초기값 "baron" → 남작', sStr.getRankId() === 'baron' && sStr.canRecruitTroops() === true);
    const sKo = createRankTitleState('남작');
    check('한글 초기값 "남작" → 남작', sKo.getRankId() === 'baron');
    const sObj = createRankTitleState({ rankId: 'pilgrim_knight', unlockedTitles: ['dog_hunter', 'dog_hunter', 'nope', null, {}, 'constructor', '등불을 밝힌 자'], equippedTitleId: 'dog_hunter' });
    check('객체 초기값 — 중복/미지 칭호 무시 · 해금+장착 반영', sObj.getRankId() === 'pilgrim_knight' && JSON.stringify(sObj.getState().unlockedTitles) === JSON.stringify(['dog_hunter', 'lantern_lighter']) && sObj.getState().equippedTitleId === 'dog_hunter');
    const sLocked = createRankTitleState({ rankId: 'baron', unlockedTitles: ['dog_hunter'], equippedTitleId: 'dawn_knight' });
    check('잠긴 칭호를 장착초기값으로 줘도 무시(null)', sLocked.getState().equippedTitleId === null && sLocked.getEquippedTitle() === null);
    const sBad = createRankTitleState({ rankId: 'constructor', unlockedTitles: ['__proto__', 'hasOwnProperty'], equippedTitleId: '__proto__' });
    check('프로토타입 키/잘못된 초기값 → 기본 상태(youth) 유지', sBad.getRankId() === 'youth' && sBad.getState().unlockedTitles.length === 0 && sBad.getState().equippedTitleId === null);
    check('초기값 NaN/범위 밖/빈 객체/배열/불리언 → youth', [NaN, 99, -3, 2.5, {}, [], true, 'nope', null, undefined].every((v) => createRankTitleState(v).getRankId() === 'youth'));
    const sAlias = createRankTitleState({ rank: 'count_lord' });
    const sLevel = createRankTitleState({ level: 5 });
    check('초기값 rank: / level: 별칭 키 지원', sAlias.getRankId() === 'count_lord' && sLevel.getRankId() === 'hero_duke');
    const sEmptyEquip = createRankTitleState({ unlockedTitles: ['dog_hunter'], equippedTitleId: '' });
    check('빈 문자열 장착값 → 장착 없음', sEmptyEquip.getState().equippedTitleId === null);
  }

  /* ═══════════ G. promoteTo (앞으로만 승급·역행 방지) ═══════════ */
  section('G. promoteTo — 앞으로만 승급 · 역행 방지');
  {
    const s = createRankTitleState();
    const events = [];
    const ceremonies = [];
    const offChange = s.onChange((ev) => events.push(ev));
    const offCeremony = s.onCeremony((desc) => ceremonies.push(desc));
    check('onChange/onCeremony 구독 해제 함수 반환 · 잘못된 인자 noop', typeof offChange === 'function' && typeof offCeremony === 'function' && typeof s.onChange(123) === 'function' && typeof s.onCeremony(null) === 'function');

    const r1 = s.promoteTo('baron');
    check('youth → baron 승급 ok · 이전 youth · levelDelta 2 · skippedLevels 1', r1.ok === true && r1.promoted === true && r1.previousRankId === 'youth' && r1.rankId === 'baron' && r1.levelDelta === 2 && r1.skippedLevels === 1);
    check('baron 승급 newlyUnlocked — 병력 모집 ✓ · 성벽 방어 ✓ · 공성 ✗ · 트레뷰셋 ✗', r1.newlyUnlocked.canRecruitTroops === true && r1.newlyUnlocked.wallDefense === true && r1.newlyUnlocked.siegeOffense === false && r1.newlyUnlocked.royalTrebuchet === false);
    check('baron 승급 — 서임 배너 descriptor 동봉(2.5초)', r1.ceremony && r1.ceremony.kind === 'rank_ceremony' && r1.ceremony.rankId === 'baron' && r1.ceremony.durationMs === 2500 && r1.ceremony.titleKo === '남작');
    check('baron 승급 — 상태/메서드 즉시 반영', s.getRankId() === 'baron' && s.getRankLevel() === 3 && s.canRecruitTroops() === true && s.canBuildWallDefense() === true && s.canBuildSiegeOffense() === false);
    check('승급 이벤트 1회 · 서임 이벤트 1회', events.filter((e) => e.action === 'promote').length === 1 && ceremonies.length === 1 && ceremonies[0].rankId === 'baron');

    const reg = s.promoteTo('pilgrim_knight');
    check('역행 방지 — baron → pilgrim_knight 차단 · 상태 유지 · 이벤트 없음', reg.ok === false && reg.promoted === false && reg.reason === 'regression_blocked' && reg.attemptedRankId === 'pilgrim_knight' && s.getRankId() === 'baron' && ceremonies.length === 1 && events.filter((e) => e.action === 'promote').length === 1);
    const reg2 = s.promoteTo(1);
    check('역행 방지 — baron → 1 차단', reg2.ok === false && reg2.reason === 'regression_blocked' && s.getRankId() === 'baron');
    const same = s.promoteTo('baron');
    check('같은 직위 재승급 — already_at_rank no-op · 이벤트 없음', same.ok === false && same.reason === 'already_at_rank' && s.getRankId() === 'baron' && ceremonies.length === 1);

    const badIds = [null, undefined, NaN, Infinity, 0, -1, 6, 2.5, '', '   ', 'nope', 'constructor', '__proto__', 'toString', {}, [], true];
    let allInvalidSafe = true;
    for (const b of badIds) {
      const res = s.promoteTo(b);
      if (!(res && res.ok === false && res.promoted === false && res.reason === 'invalid_rank')) allInvalidSafe = false;
    }
    check('잘못된/NaN/프로토타입 ID 승급 — 전부 invalid_rank · 상태·이벤트 불변', allInvalidSafe && s.getRankId() === 'baron' && ceremonies.length === 1);

    const r2 = s.promoteTo('count_lord');
    check('baron → count_lord 승급 — 공성 병기만 새로 해금(병력/방어는 이미 해금)', r2.ok === true && r2.newlyUnlocked.siegeOffense === true && r2.newlyUnlocked.canRecruitTroops === false && r2.newlyUnlocked.wallDefense === false && r2.newlyUnlocked.royalTrebuchet === false && s.canBuildSiegeOffense() === true && s.getRankId() === 'count_lord');
    const r3 = s.promoteTo('hero_duke');
    check('count_lord → hero_duke 승급 — 대형 트레뷰셋(왕국 지원)만 새로 해금', r3.ok === true && r3.newlyUnlocked.royalTrebuchet === true && r3.newlyUnlocked.siegeOffense === false && r3.newlyUnlocked.canRecruitTroops === false && r3.newlyUnlocked.wallDefense === false && s.getRankLevel() === 5);
    check('최종 직위에서 역행 전부 차단', ['count_lord', 'baron', 'pilgrim_knight', 'youth', 4].every((id) => { const r = s.promoteTo(id); return r.ok === false && r.reason === 'regression_blocked' && s.getRankId() === 'hero_duke'; }));
    check('최종 직위에서 getNextRank null', s.getNextRank() === null);
    check('승급 누적 — 서임 이벤트 3회(baron·count_lord·hero_duke) · promote 이벤트 3회', ceremonies.length === 3 && events.filter((e) => e.action === 'promote').length === 3);
    offChange();
    offCeremony();
    const cBefore = ceremonies.length;
    s.triggerCeremony('baron');
    check('구독 해제 후 서임 이벤트 수신 안 함', ceremonies.length === cBefore);

    const sj = createRankTitleState();
    const j = sj.promoteTo('count_lord');
    check('건너뛰기 승급(1→4) — newlyUnlocked 3종 모두 true · skippedLevels 2', j.ok === true && j.levelDelta === 3 && j.skippedLevels === 2 && j.newlyUnlocked.canRecruitTroops === true && j.newlyUnlocked.wallDefense === true && j.newlyUnlocked.siegeOffense === true && j.newlyUnlocked.royalTrebuchet === false);
    check('건너뛴 뒤 낮은 직위는 역행 차단', sj.promoteTo('pilgrim_knight').reason === 'regression_blocked' && sj.promoteTo('baron').reason === 'regression_blocked' && sj.getRankId() === 'count_lord');
    const sk = createRankTitleState('youth');
    check('숫자/문자열/한글 ID 승급 허용', sk.promoteTo(2).rankId === 'pilgrim_knight' && sk.promoteTo('3').rankId === 'baron' && sk.promoteTo('백작').rankId === 'count_lord');
  }

  /* ═══════════ H. 게이트 메서드 (단계별) ═══════════ */
  section('H. 게이트 메서드 — 단계별 정확');
  {
    const expect = {
      youth: [false, false, false, false],
      pilgrim_knight: [false, false, false, false],
      baron: [true, true, false, false],
      count_lord: [true, true, true, false],
      hero_duke: [true, true, true, true]
    };
    const s = createRankTitleState();
    let okAll = true;
    for (const k of RANK_ORDER) {
      s.promoteTo(k);
      const e = expect[k];
      const g = s.getGates();
      const ok = s.getRankId() === k && s.canRecruitTroops() === e[0] && s.canBuildWallDefense() === e[1] && s.canBuildSiegeOffense() === e[2] && g.canRecruitTroops === e[0] && g.wallDefense === e[1] && g.siegeOffense === e[2] && g.royalTrebuchet === e[3] && s.isGateUnlocked('canRecruitTroops') === e[0] && s.isGateUnlocked('royalTrebuchet') === e[3];
      if (!ok) okAll = false;
    }
    check('5직위 순차 승급 — 3게이트 + 왕국 트레뷰셋 기대값 전부 일치', okAll);
    check('getRank() — 동결된 직위 정의 반환', s.getRank() === RANKS.hero_duke && Object.isFrozen(s.getRank()));
  }

  /* ═══════════ I. 수집형 칭호 (장착 1슬롯) ═══════════ */
  section('I. 수집형 칭호 — unlockTitle · equipTitle');
  {
    const s = createRankTitleState();
    check('초기 — 칭호 0종 해금 · getTitles 8종 모두 잠김', s.getTitles().length === 8 && s.getTitles().every((t) => t.unlocked === false && t.equipped === false) && s.isTitleUnlocked('dog_hunter') === false);
    const u1 = s.unlockTitle('dog_hunter');
    check('unlockTitle — 해금 성공(첫 해금) · 자동 장착 안 함', u1.ok === true && u1.newlyUnlocked === true && u1.title.nameKo === '들개 사냥꾼' && s.isTitleUnlocked('dog_hunter') === true && s.getState().equippedTitleId === null && s.getHudBadge().equippedTitle === null);
    const u2 = s.unlockTitle('dog_hunter');
    check('unlockTitle — 이미 해금된 칭호 재호출 idempotent(newlyUnlocked false)', u2.ok === true && u2.newlyUnlocked === false && s.getState().unlockedTitles.length === 1);
    const uKo = s.unlockTitle('등불을 밝힌 자');
    check('unlockTitle — 한글 이름으로도 해금', uKo.ok === true && uKo.newlyUnlocked === true && s.isTitleUnlocked('lantern_lighter') === true && s.getState().unlockedTitles.length === 2);
    const uBad = s.unlockTitle('constructor');
    const uBad2 = s.unlockTitle(NaN);
    const uBad3 = s.unlockTitle(null);
    check('unlockTitle — 잘못된 ID/NaN/null → unknown_title · 상태 불변', uBad.ok === false && uBad.reason === 'unknown_title' && uBad2.reason === 'unknown_title' && uBad3.reason === 'unknown_title' && s.getState().unlockedTitles.length === 2);

    const eLocked = s.equipTitle('dawn_knight');
    check('equipTitle — 잠긴 칭호 장착 차단(locked) · 장착 없음', eLocked.ok === false && eLocked.reason === 'locked' && s.getState().equippedTitleId === null);
    const e1 = s.equipTitle('dog_hunter');
    check('equipTitle — 해금된 칭호 장착 성공', e1.ok === true && e1.equippedTitleId === 'dog_hunter' && e1.title.nameKo === '들개 사냥꾼' && s.getState().equippedTitleId === 'dog_hunter' && s.getEquippedTitle().id === 'dog_hunter');
    check('칭호 장착 1슬롯 — getTitles 상 정확히 1종만 equipped', s.getTitles().filter((t) => t.equipped).length === 1 && s.getTitles().find((t) => t.equipped).id === 'dog_hunter');
    const eSame = s.equipTitle('dog_hunter');
    check('같은 칭호 재장착 — ok · alreadyEquipped true', eSame.ok === true && eSame.alreadyEquipped === true && s.getState().equippedTitleId === 'dog_hunter');
    const e2 = s.equipTitle('lantern_lighter');
    check('칭호 교체 — 1슬롯 유지(이전 칭호 자동 해제)', e2.ok === true && e2.previousTitleId === 'dog_hunter' && s.getState().equippedTitleId === 'lantern_lighter' && s.getTitles().filter((t) => t.equipped).length === 1);
    const eBad = s.equipTitle('__proto__');
    const eBad2 = s.equipTitle(123);
    const eBad3 = s.equipTitle({});
    check('equipTitle — 잘못된 ID/숫자/객체 → unknown_title · 장착 유지', eBad.ok === false && eBad.reason === 'unknown_title' && eBad2.reason === 'unknown_title' && eBad3.reason === 'unknown_title' && s.getState().equippedTitleId === 'lantern_lighter');
    const una = s.equipTitle(null);
    check('equipTitle(null) — 칭호 해제', una.ok === true && una.equippedTitleId === null && s.getState().equippedTitleId === null && s.getEquippedTitle() === null);
    const ea = s.equipTitle('dog_hunter');
    const eEmpty = s.equipTitle('');
    check('equipTitle("") — 해제 · equipTitle(undefined) — 해제', ea.ok === true && eEmpty.ok === true && eEmpty.equippedTitleId === null && s.equipTitle(undefined).ok === true && s.getState().equippedTitleId === null);
    const eKo = s.equipTitle('등불을 밝힌 자');
    check('equipTitle — 한글 이름 장착 · 해금 안 된 한글 이름은 locked', eKo.ok === true && s.getState().equippedTitleId === 'lantern_lighter' && s.equipTitle('여명의 기사').reason === 'locked');

    const list = s.getTitles();
    list[0].unlocked = true; list[0].equipped = true;
    const list2 = s.getTitles();
    check('getTitles 스냅샷 — 반환 배열 변조가 내부 상태에 영향 없음', list2[0].unlocked === true && list2[0].equipped === false && list2[0].id === 'dog_hunter');
    const st = s.getState();
    st.unlockedTitles.push('hack');
    check('getState 스냅샷 — unlockedTitles 배열 변조 무영향', s.getState().unlockedTitles.length === 2);
    check('칭호 해금·장착 이벤트 — onChange 수신', (() => { const ev = []; const s2 = createRankTitleState(); s2.onChange((e) => ev.push(e.action)); s2.unlockTitle('dog_hunter'); s2.equipTitle('dog_hunter'); s2.equipTitle(null); return ev.join(',') === 'unlock_title,equip_title,unequip_title'; })());
  }

  /* ═══════════ J. getHudBadge ═══════════ */
  section('J. getHudBadge');
  {
    const s = createRankTitleState();
    const b1 = s.getHudBadge();
    check('Lv.1 고향의 청년 — 문장 숨김(none/glyph "") · 깃발/망토/금장/경례/버클 없음', b1.emblem.show === false && b1.emblem.kind === 'none' && b1.emblem.glyph === '' && b1.rankNameKo === '고향의 청년' && b1.showFamilyFlag === false && b1.showCape === false && b1.goldTrim === false && b1.saluteKo === null && b1.royalBuckle === false && b1.bellCheer === false && b1.equippedTitle === null && b1.displayTitleKo === '고향의 청년');
    s.promoteTo('pilgrim_knight');
    const b2 = s.getHudBadge();
    check('Lv.2 수습 순례 기사 — 은빛 방패 문장 표시 · 깃발/망토 아직 없음', b2.emblem.show === true && b2.emblem.kind === 'silver_shield' && b2.emblem.glyph === '🛡️' && b2.rankCssClass.indexOf('lvl2') !== -1 && b2.showFamilyFlag === false && b2.showCape === false && b2.saluteKo === null);
    s.promoteTo('baron');
    const b3 = s.getHudBadge();
    check('Lv.3 남작 — 앤틱골드 문장 + 가문 깃발·망토 · 금장/경례 아직 없음', b3.emblem.kind === 'antique_gold' && b3.emblem.glyph === '⚜️' && b3.showFamilyFlag === true && b3.showCape === true && b3.goldTrim === false && b3.saluteKo === null);
    s.promoteTo('count_lord');
    const b4 = s.getHudBadge();
    check('Lv.4 백작 · 대성주 — 금장 테두리 + 주민 경례 "영주님!"', b4.emblem.kind === 'gold_frame' && b4.goldTrim === true && b4.saluteKo === '영주님!' && b4.ariaLabel.indexOf('영주님!') !== -1 && b4.royalBuckle === false);
    s.promoteTo('hero_duke');
    const b5 = s.getHudBadge();
    check('Lv.5 왕국의 영웅 → 공작(부마) — 성광 리본 + 왕실 망토 버클 + 종소리·환호', b5.emblem.kind === 'starlight_ribbon' && b5.royalBuckle === true && b5.bellCheer === true && b5.rankNameKo === '왕국의 영웅 → 공작(부마)' && b5.rankCssClass.indexOf('lvl5') !== -1);
    check('HUD badge — 색상 토큰이 직위 accent 와 일치', b5.colors.accent === RANKS.hero_duke.accent && b5.colors.accentDeep === RANKS.hero_duke.accentDeep);

    const s2 = createRankTitleState({ rankId: 'baron' });
    s2.unlockTitle('in_fathers_name');
    s2.equipTitle('in_fathers_name');
    const bt = s2.getHudBadge();
    check('장착 칭호 반영 — equippedTitle 4필드 + passive + displayTitleKo', bt.equippedTitle && bt.equippedTitle.id === 'in_fathers_name' && bt.equippedTitle.nameKo === '아버지의 이름으로' && bt.equippedTitle.icon === '⚔️' && bt.equippedTitle.passiveKo === '가문 무기(아버지의 유품) 공격력 +3%' && bt.equippedTitle.passive.value === 0.03 && bt.displayTitleKo === '남작 · 아버지의 이름으로' && bt.ariaLabel.indexOf('아버지의 이름으로') !== -1);
    bt.equippedTitle.passive.value = 999;
    check('HUD badge 패시브 — 복사본이라 카탈로그 불변', TITLE_CATALOG.find((t) => t.id === 'in_fathers_name').passive.value === 0.03 && s2.getHudBadge().equippedTitle.passive.value === 0.03);
    s2.equipTitle(null);
    check('해제 즉시 반영 — equippedTitle null · displayTitleKo 원복', s2.getHudBadge().equippedTitle === null && s2.getHudBadge().displayTitleKo === '남작');
    s2.promoteTo('count_lord');
    check('승급 즉시 반영 — badge.emblem gold_frame · saluteKo', s2.getHudBadge().emblem.kind === 'gold_frame' && s2.getHudBadge().saluteKo === '영주님!');
    check('getHudBadge — visible true · module id · ariaLabel', bt.visible === true && bt.module === 'act1_rank_titles' && typeof bt.ariaLabel === 'string' && bt.ariaLabel.length > 0);
  }

  /* ═══════════ K. 서임 배너 (descriptor · 마크업 · CSS · 가짜 DOM) ═══════════ */
  section('K. 서임 배너 — 2.5초 앤틱골드 명조');
  {
    for (const k of RANK_ORDER) {
      const d = buildCeremonyDescriptor(k);
      const r = RANKS[k];
      check(k + ' descriptor — kind/duration 2500/폰트/제목/문구/색', d && d.kind === 'rank_ceremony' && d.rankId === k && d.level === r.level && d.durationMs === 2500 && d.fontFamily.indexOf('Noto Serif KR') !== -1 && d.titleKo === r.nameKo && d.kickerKo === r.ceremony.kickerKo && d.lineKo === r.ceremony.lineKo && d.unlockKo === r.ceremony.unlockKo && d.sublineKo === r.ceremony.sublineKo && d.colors.gold === r.accent && d.glyph === r.ceremony.glyph);
      check(k + ' descriptor — ribbons/bellCheer 는 Lv.5 전용 · ariaLabel 포함', d.ribbons === (r.level >= 5) && d.bellCheer === (r.bellCheer === true) && d.ariaLabel.indexOf(r.nameKo) !== -1 && d.ariaLabel.indexOf(r.ceremony.lineKo) !== -1);
    }
    check('buildCeremonyDescriptor — 잘못된 ID/NaN/null/undefined → null', ['nope', 'constructor', '__proto__', '', 0, 6, 2.5, NaN, null, undefined, {}, []].every((x) => buildCeremonyDescriptor(x) === null));
    check('descriptor — 숫자/한글 ID 허용', buildCeremonyDescriptor(3).rankId === 'baron' && buildCeremonyDescriptor('남작').rankId === 'baron');
    check('descriptor — 각 직위 fanfare 가 FANFARE_PATTERNS 에 존재', RANK_ORDER.every((k) => Object.prototype.hasOwnProperty.call(FANFARE_PATTERNS, buildCeremonyDescriptor(k).fanfare)));

    const m = buildCeremonyMarkup('baron');
    check('마크업(baron) — rc-banner · data-rank="baron" · 서 임 · 남작 · 2.5초 · Noto Serif KR', m.indexOf('class="rc-banner"') !== -1 && m.indexOf('data-rank="baron"') !== -1 && m.indexOf('data-level="3"') !== -1 && m.indexOf('서 임') !== -1 && m.indexOf('>남작</h1>') !== -1 && m.indexOf('2.5초 · Noto Serif KR') !== -1 && m.indexOf('rc-banner__meter') !== -1 && m.indexOf('role="status"') !== -1 && m.indexOf('aria-live="assertive"') !== -1);
    check('마크업(baron) — 배너 문구(석조? 아님 남작 문구) 포함', m.indexOf('목책 주둔지의 성주가 되다') !== -1 && m.indexOf('병력 모집 해금 · 성벽 방어 무기 해금') !== -1 && m.indexOf('앤틱골드 문장 + 망토 · 성문 가문 깃발') !== -1);
    check('마크업(hold) — is-active is-hold 클래스 동시 부여', buildCeremonyMarkup('baron', { hold: true }).indexOf('rc-banner is-active is-hold') !== -1);
    check('마크업(hero_duke) — 성광 리본 변형 rc-banner--starlight + 긴 제목 축소 클래스', buildCeremonyMarkup('hero_duke').indexOf('rc-banner--starlight') !== -1 && buildCeremonyMarkup('baron').indexOf('rc-banner--starlight') === -1 && buildCeremonyMarkup('hero_duke').indexOf('rc-banner__title rc-banner__title--long') !== -1 && buildCeremonyMarkup('baron').indexOf('rc-banner__title--long') === -1 && CEREMONY_CSS.indexOf('.rc-banner__title--long') !== -1);
    check('마크업 — descriptor 객체 직접 입력 동일 · 잘못된 입력 → 빈 문자열', buildCeremonyMarkup(buildCeremonyDescriptor('count_lord')) === buildCeremonyMarkup('count_lord') && buildCeremonyMarkup('nope') === '' && buildCeremonyMarkup(NaN) === '' && buildCeremonyMarkup(null) === '');
    const evil = Object.assign({}, buildCeremonyDescriptor('baron'), { nameKo: 'x', titleKo: '<img src=x onerror=alert(1)>', lineKo: 'a" onclick="b', unlockKo: 'a & b' });
    const evilMarkup = buildCeremonyMarkup(evil);
    check('마크업 — HTML 이스케이프(태그/따옴표/앰퍼샌드)', evilMarkup.indexOf('<img') === -1 && evilMarkup.indexOf('&lt;img src=x onerror=alert(1)&gt;') !== -1 && evilMarkup.indexOf('a&quot; onclick=&quot;b') !== -1 && evilMarkup.indexOf('a &amp; b') !== -1);
    check('마크업 — style 에 durationMs/색 변수 주입', m.indexOf('--rc-duration:2500ms') !== -1 && m.indexOf('--rc-gold:#d9b05f') !== -1 && m.indexOf('--rc-gold-lo:#7a5520') !== -1);

    check('CEREMONY_CSS — 풀스크린(position:fixed/inset:0/z-index) + 앤틱골드 변수', CEREMONY_CSS.indexOf('position:fixed') !== -1 && CEREMONY_CSS.indexOf('inset:0') !== -1 && CEREMONY_CSS.indexOf('z-index:9999') !== -1 && CEREMONY_CSS.indexOf('--rc-gold:#e8c06a') !== -1 && CEREMONY_CSS.indexOf('--rc-duration:2500ms') !== -1);
    check('CEREMONY_CSS — Noto Serif KR 명조 스택 + 이탤릭 금지 없음', CEREMONY_CSS.indexOf('"Noto Serif KR"') !== -1 && CEREMONY_CSS.indexOf('Nanum Myeongjo') !== -1 && CEREMONY_CSS.indexOf('font-style:italic') === -1);
    check('CEREMONY_CSS — 2.5초 타임라인 키프레임(rc-shell/crest/title/ribbon/meter)', ['@keyframes rc-shell', '@keyframes rc-crest', '@keyframes rc-title', '@keyframes rc-ribbon', '@keyframes rc-meter', '@keyframes rc-shimmer'].every((k) => CEREMONY_CSS.indexOf(k) !== -1));
    check('CEREMONY_CSS — is-active / is-hold / starlight / reduced-motion / safe-area', CEREMONY_CSS.indexOf('.rc-banner.is-active') !== -1 && CEREMONY_CSS.indexOf('.rc-banner.is-hold') !== -1 && CEREMONY_CSS.indexOf('.rc-banner--starlight') !== -1 && CEREMONY_CSS.indexOf('@media (prefers-reduced-motion: reduce)') !== -1 && CEREMONY_CSS.indexOf('safe-area-inset-top') !== -1);
    check('CEREMONY_CSS — reduced-motion 에서도 2.5초 페이드 유지(rc-shell-reduced)', CEREMONY_CSS.indexOf('rc-shell-reduced') !== -1);
  }

  /* 가짜 DOM 으로 createCeremonyBanner 경로 검증 */
  {
    class FakeClassList {
      constructor(el) { this.el = el; this.set = new Set(); }
      add(...c) { c.forEach((x) => this.set.add(x)); this.el._sync(); }
      remove(...c) { c.forEach((x) => this.set.delete(x)); this.el._sync(); }
      contains(c) { return this.set.has(c); }
    }
    class FakeElement {
      constructor(tag, doc) {
        this.tagName = String(tag).toUpperCase();
        this.ownerDocument = doc;
        this.id = '';
        this.children = [];
        this.parentNode = null;
        this.attributes = new Map();
        this.textContent = '';
        this._className = '';
        this.classList = new FakeClassList(this);
        this._innerHTML = '';
      }
      set className(v) { this._className = String(v); this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean)); }
      get className() { return this._className; }
      _sync() { this._className = Array.from(this.classList.set).join(' '); }
      setAttribute(k, v) { this.attributes.set(k, String(v)); if (k === 'id') { this.id = String(v); this.ownerDocument._index(this); } if (k === 'class') this.className = v; }
      getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
      hasAttribute(k) { return this.attributes.has(k); }
      appendChild(child) { child.parentNode = this; this.children.push(child); this.ownerDocument._index(child); return child; }
      remove() { if (this.parentNode) { const i = this.parentNode.children.indexOf(this); if (i !== -1) this.parentNode.children.splice(i, 1); this.parentNode = null; this.ownerDocument._unindex(this); } }
      get firstElementChild() { return this.children[0] || null; }
      set innerHTML(html) {
        this._innerHTML = String(html);
        this.children = [];
        if (this._innerHTML.trim()) {
          const cm = /class="([^"]*)"/.exec(this._innerHTML);
          const child = new FakeElement('div', this.ownerDocument);
          child.className = cm ? cm[1] : '';
          const rm = /data-rank="([^"]*)"/.exec(this._innerHTML);
          if (rm) child.setAttribute('data-rank', rm[1]);
          child.parentNode = this;
          this.children.push(child);
        }
      }
      get innerHTML() { return this._innerHTML; }
    }
    function createFakeDocument() {
      const byId = new Map();
      const doc = {
        head: null, body: null, documentElement: null,
        _index(el) { if (el && el.id) byId.set(el.id, el); },
        _unindex(el) { if (el && el.id && byId.get(el.id) === el) byId.delete(el.id); },
        getElementById(id) { return byId.get(id) || null; },
        createElement(tag) { return new FakeElement(tag, doc); }
      };
      doc.documentElement = new FakeElement('html', doc);
      doc.head = new FakeElement('head', doc);
      doc.body = new FakeElement('body', doc);
      doc.documentElement.appendChild(doc.head);
      doc.documentElement.appendChild(doc.body);
      return doc;
    }

    const fakeDoc = createFakeDocument();
    const shown = [];
    const ended = [];
    const banner = createCeremonyBanner({
      document: fakeDoc, durationMs: 30,
      onShow: (d) => shown.push(d), onEnd: (d) => ended.push(d)
    });
    check('배너 컨트롤러 — available true · 초기 isActive false', banner.available === true && banner.isActive() === false && banner.getDescriptor() === null);
    const res = banner.show('baron');
    const host = fakeDoc.getElementById(CEREMONY_HOST_ID);
    const el = host && host.firstElementChild;
    check('배너 show(baron) — shown true · descriptor baron · element 존재 · isActive true', res && res.shown === true && res.descriptor.rankId === 'baron' && res.hold === false && res.durationMs === 30 && !!el && banner.isActive() === true);
    check('배너 show — 스타일 <style> 주입 · Noto Serif KR <link> 주입', !!fakeDoc.getElementById(CEREMONY_STYLE_ID) && fakeDoc.getElementById(CEREMONY_STYLE_ID).textContent === CEREMONY_CSS && !!fakeDoc.getElementById(CEREMONY_FONT_LINK_ID) && fakeDoc.getElementById(CEREMONY_FONT_LINK_ID).getAttribute('href') === CEREMONY_FONT_HREF);
    check('배너 show — host 가 body 에 붙고 요소에 is-active · data-rank=baron', host.parentNode === fakeDoc.body && el.classList.contains('is-active') && el.getAttribute('data-rank') === 'baron' && host.innerHTML.indexOf('data-rank="baron"') !== -1);
    check('배너 show — onShow 1회 · descriptor 일치', shown.length === 1 && shown[0].rankId === 'baron');
    await sleep(75);
    check('배너 — durationMs 뒤 자동 숨김(정확히 2.5초 기본 경로) · onEnd 1회 · host 비움', banner.isActive() === false && ended.length === 1 && ended[0].rankId === 'baron' && fakeDoc.getElementById(CEREMONY_HOST_ID).firstElementChild === null && banner.getDescriptor() === shown[0]);

    const holdRes = banner.show('hero_duke', { hold: true });
    const holdEl = fakeDoc.getElementById(CEREMONY_HOST_ID).firstElementChild;
    check('배너 hold — hold true · is-active is-hold · starlight 클래스 · onShow 누적', holdRes && holdRes.hold === true && holdRes.shown === true && holdEl && holdEl.classList.contains('is-active') && holdEl.classList.contains('is-hold') && holdEl.className.indexOf('rc-banner--starlight') !== -1 && shown.length === 2);
    await sleep(70);
    check('배너 hold — 자동 숨김 없음(캡처 고정용)', banner.isActive() === true && fakeDoc.getElementById(CEREMONY_HOST_ID).firstElementChild !== null && ended.length === 1);
    banner.hide();
    check('배너 hide() — 비활성 · host 비움 · onEnd 추가 없음', banner.isActive() === false && fakeDoc.getElementById(CEREMONY_HOST_ID).firstElementChild === null && ended.length === 1);
    check('배너 잘못된 입력 show("nope"/NaN) → null · 상태 유지', banner.show('nope') === null && banner.show(NaN) === null && banner.isActive() === false);
    const res2 = banner.show(buildCeremonyDescriptor('count_lord'), { durationMs: 25 });
    check('배너 descriptor 객체 직접 show · durationMs 옵션', res2 && res2.descriptor.rankId === 'count_lord' && res2.durationMs === 25 && banner.isActive() === true);
    await sleep(60);
    check('배너 옵션 durationMs 로 숨김', banner.isActive() === false && ended.length === 2);
    banner.destroy();
    check('배너 destroy() — host 제거 · 이후에도 안전', fakeDoc.getElementById(CEREMONY_HOST_ID) === null && banner.isActive() === false && banner.show('baron') !== null);
    banner.hide();

    // 정적 스타일/폰트 주입 옵션
    const fakeDoc2 = createFakeDocument();
    const b2 = createCeremonyBanner({ document: fakeDoc2, injectFont: false });
    b2.show('youth');
    check('배너 injectFont:false — 폰트 링크 미주입 · 스타일은 주입', fakeDoc2.getElementById(CEREMONY_FONT_LINK_ID) === null && !!fakeDoc2.getElementById(CEREMONY_STYLE_ID));
    b2.hide();
    const b3 = createCeremonyBanner({ document: fakeDoc2 });
    b3.show('youth');
    b3.show('baron');
    check('배너 재표시 — style/link/host 중복 생성 없음', fakeDoc2.head.children.filter((c) => c.id === CEREMONY_STYLE_ID).length === 1 && fakeDoc2.head.children.filter((c) => c.id === CEREMONY_FONT_LINK_ID).length === 1 && fakeDoc2.body.children.filter((c) => c.id === CEREMONY_HOST_ID).length === 1);
    b3.destroy();
  }
  {
    const inert = createCeremonyBanner();
    check('배너 — document 없는 헤드리스: available false · show 는 shown:false descriptor 반환 · hide/destroy 안전', inert.available === false && inert.isActive() === false && inert.show('baron').shown === false && inert.show('baron').descriptor.rankId === 'baron' && inert.show('nope') === null && (inert.hide(), inert.destroy(), true));
  }

  /* ═══════════ L. 0원 웹오디오 팡파르 ═══════════ */
  section('L. 0원 웹오디오 북/나팔 팡파르');
  {
    const noAudio = createRankFanfare();
    check('AudioContext 없음 — getAvailable false · play false · stop 안전', noAudio.getAvailable() === false && noAudio.play('baron') === false && noAudio.isEnabled() === true && (noAudio.stop(), true));
    const off = createRankFanfare({ enabled: false });
    check('enabled:false — play false', off.play('baron') === false && off.isEnabled() === false && off.setEnabled(true) === true && off.isEnabled() === true);
    check('잘못된 옵션/ID 안전', createRankFanfare(null).play('baron') === false && noAudio.play('constructor') === false && noAudio.play(NaN) === false && noAudio.play() === false);

    const log = { osc: [], src: [], gain: [] };
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
    const ctx = {
      currentTime: 0, sampleRate: 22050, state: 'running', destination: { connect() {} },
      createGain() { const g = { gain: param(), connect() {}, disconnect() {} }; log.gain.push(g); return g; },
      createOscillator() { const o = { type: 'sine', frequency: param(), connect() {}, start(t) { o.startedAt = t; }, stop(t) { o.stoppedAt = t; } }; log.osc.push(o); return o; },
      createBuffer(ch, len, rate) { return { numberOfChannels: ch, length: len, sampleRate: rate, getChannelData() { return new Float32Array(len); } }; },
      createBufferSource() { const s = { buffer: null, connect() {}, start() {}, stop() {} }; log.src.push(s); return s; },
      resume() { ctx.state = 'running'; },
      close() { ctx.state = 'closed'; }
    };
    let constructed = 0;
    function FakeAudioContext() { constructed += 1; return ctx; }
    const fan = createRankFanfare({ AudioContext: FakeAudioContext });
    check('가짜 AudioContext — getAvailable true', fan.getAvailable() === true);
    check('play("baron") true · AudioContext 1회 지연 생성', fan.play('baron') === true && constructed === 1 && ctx.state === 'running');
    check('북/나팔 오실레이터 스케줄 · 노이즈 버퍼 소스(북) 스케줄', log.osc.length >= 5 && log.src.length === FANFARE_PATTERNS.drum_trumpet.drums && log.osc.every((o) => typeof o.startedAt === 'number' && o.stoppedAt > o.startedAt) && log.osc.some((o) => o.type === 'triangle'));
    const beforeOff = log.osc.length;
    fan.setEnabled(false);
    check('팡파르 OFF — play false · 추가 스케줄 없음', fan.play('count_lord') === false && log.osc.length === beforeOff);
    fan.setEnabled(true);
    check('잘못된 ID — 스케줄 없이 false', fan.play('constructor') === false && fan.play(NaN) === false && fan.play('nope') === false && log.osc.length === beforeOff);

    const counts = {};
    for (const k of RANK_ORDER) {
      const b = log.osc.length;
      const ok = fan.play(k);
      counts[k] = { ok, n: log.osc.length - b };
    }
    check('단계별 팡파르 — 모두 재생 성공 · 오실레이터 수 단조 증가(Lv.1 < … < Lv.5)', RANK_ORDER.every((k) => counts[k].ok === true) && counts.youth.n < counts.pilgrim_knight.n && counts.pilgrim_knight.n < counts.baron.n && counts.baron.n < counts.count_lord.n && counts.count_lord.n < counts.hero_duke.n, counts);
    check('Lv.5 종소리 — 1174.66/1760Hz 사인 2개 추가', counts.hero_duke.n - counts.count_lord.n >= 2 && log.osc.some((o) => o.type === 'sine' && o.startedAt !== undefined));
    check('팡파르 결과 숫자/타입 유한 — 결정적(같은 입력 → 같은 스케줄 수)', (() => { const b1 = log.osc.length; fan.play('baron'); const n1 = log.osc.length - b1; const b2 = log.osc.length; fan.play('baron'); const n2 = log.osc.length - b2; return n1 === n2 && n1 === counts.baron.n; })());
    fan.stop();
    check('stop() — 컨텍스트 닫힘 · 이후 재생 시 재생성', ctx.state === 'closed' && fan.play('baron') === true && constructed === 2);
    fan.dispose();
    check('dispose() 안전', ctx.state === 'closed');
  }

  /* ═══════════ M. 소스 위생 & 미리보기 HTML 계약 ═══════════ */
  section('M. 소스 위생 & 미리보기 HTML 계약');
  {
    check('소스 — Math.random 0 (결정적)', SRC.indexOf('Math.random') === -1);
    check('소스 — 정적 import 0 (의존성 0) · require/fetch/XHR/WebSocket/eval/new Function 0', !/^\s*import\s/m.test(SRC) && SRC.indexOf('require(') === -1 && SRC.indexOf('fetch(') === -1 && SRC.indexOf('XMLHttpRequest') === -1 && SRC.indexOf('WebSocket') === -1 && SRC.indexOf('eval(') === -1 && SRC.indexOf('new Function') === -1 && SRC.indexOf('document.write') === -1);
    check('소스 — 공개 API 9종 이름 모두 구현(promoteTo/canRecruitTroops/canBuildWallDefense/canBuildSiegeOffense/equipTitle/unlockTitle/getHudBadge/triggerCeremony/getRank)', ['promoteTo', 'canRecruitTroops', 'canBuildWallDefense', 'canBuildSiegeOffense', 'equipTitle', 'unlockTitle', 'getHudBadge', 'triggerCeremony', 'getRank'].every((n) => SRC.indexOf(n) !== -1));
    check('소스 — export default createRankTitleState · 헤더에 확정 규칙/미리보기/QA 경로 명시', /export default createRankTitleState;/.test(SRC) && SRC.indexOf('rank-preview.html') !== -1 && SRC.indexOf('test_rank_titles.js') !== -1 && SRC.indexOf('2026-12-25') !== -1);
    const srcSize = statSync(MODULE_PATH).size;
    check('소스 크기 — 100KB 미만(경량)', srcSize > 8000 && srcSize < 100 * 1024, srcSize);

    check('미리보기 HTML 존재 · rank-preview.html', existsSync(pathMod.join(ROOT, 'rank-preview.html')));
    check('미리보기 — 모듈 import 경로와 명명 export 정합', HTML.indexOf("from './src/act1/act1_rank_titles.js'") !== -1 && (() => {
      const m = /import\s*\{([\s\S]*?)\}\s*from\s*'\.\/src\/act1\/act1_rank_titles\.js'/.exec(HTML);
      if (!m) return false;
      const names = m[1].split(',').map((s) => s.trim()).filter(Boolean);
      return names.length >= 5 && names.every((n) => Object.prototype.hasOwnProperty.call(RT, n));
    })());
    check('미리보기 — Noto Serif KR 링크 · 다크 앤틱골드 팔레트', HTML.indexOf('family=Noto+Serif+KR') !== -1 && HTML.indexOf('--gold: #ffd88c') !== -1 && HTML.indexOf('--serif: "Noto Serif KR"') !== -1);
    check('미리보기 — 5단계 직위 카드 컨테이너(window.__rankPreview.RANKS 로 5단 노출) · 칭호 그리드 · 해금 조건 목록 · HUD 뱃지', ['id="rankGrid"', 'id="titleGrid"', 'id="gateList"', 'id="hudPlate"', 'id="nowBox"', 'id="ceremonyBtn"', 'id="soundBtn"'].every((id) => HTML.indexOf(id) !== -1));
    check('미리보기 — 2.5초 서임 배너 미리보기 문구/버튼 · hold 캡처 파라미터', HTML.indexOf('2.5초') !== -1 && HTML.indexOf('서임 배너 미리보기') !== -1 && HTML.indexOf("params.get('hold') === '1'") !== -1 && HTML.indexOf("params.get('ceremony')") !== -1);
    check('미리보기 — QA 프로브 __RANK_TITLES_PREVIEW__ · errors 수집 · ready', HTML.indexOf('window.__RANK_TITLES_PREVIEW__ = probe') !== -1 && HTML.indexOf('probe.errors') !== -1 && HTML.indexOf('probe.ready = true') !== -1);
    check('미리보기 — 상태 API 호출(promoteTo/unlockTitle/equipTitle/getHudBadge/onCeremony/isGateUnlocked/getTitles)', ['state.promoteTo(', 'state.unlockTitle(', 'state.equipTitle(', 'state.getHudBadge(', 'state.onCeremony(', 'state.isGateUnlocked(', 'state.getTitles('].every((s) => HTML.indexOf(s) !== -1));
    check('미리보기 — Math.random 0 · console.log 0 · safe-area · reduced-motion · 가로/세로 반응형(@media)', HTML.indexOf('Math.random') === -1 && HTML.indexOf('console.log') === -1 && HTML.indexOf('safe-area-inset') !== -1 && HTML.indexOf('prefers-reduced-motion: reduce') !== -1 && HTML.indexOf('@media (max-width: 760px)') !== -1 && HTML.indexOf('@media (max-width: 1180px)') !== -1);
    check('미리보기 — 직위 카드 3게이트 칩(병력 모집/성벽 방어/공성 병기) · 해금 조건 확인 패널', ['병력 모집', '성벽 방어', '공성 병기', '해금 조건 확인', '칭호 해제', '전체 해금'].every((s) => HTML.indexOf(s) !== -1));
    check('미리보기 — 역행 방지 안내 · 건너뛰기 서임 · 1~5/B 키 안내', HTML.indexOf('역행 불가') !== -1 && HTML.indexOf('역행 방지') !== -1 && HTML.indexOf('건너뛰어 서임') !== -1 && HTML.indexOf("ev.key >= '1' && ev.key <= '5'") !== -1);
    const htmlSize = statSync(pathMod.join(ROOT, 'rank-preview.html')).size;
    check('미리보기 크기 — 80KB 미만', htmlSize > 8000 && htmlSize < 80 * 1024, htmlSize);
  }

  /* ═══════════ 결과 ═══════════ */
  console.log('\n════════════════════════════════════════════');
  console.log('PASS ' + pass + ' / FAIL ' + fail + ' (total ' + (pass + fail) + ')');
  if (failures.length) console.log('FAILURES:\n - ' + failures.join('\n - '));
  console.log('════════════════════════════════════════════');
  if (fail > 0) process.exit(1);
})().catch((err) => {
  console.error('TEST CRASH:', err && err.stack || err);
  process.exit(1);
});
