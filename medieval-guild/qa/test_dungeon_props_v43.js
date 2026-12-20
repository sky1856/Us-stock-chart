// test_dungeon_props_v43.js — JJ3 dungeon_props_v43 단위 테스트 (MUSE).
// 실행: node medieval-guild/qa/test_dungeon_props_v43.js
// 데이터 정의만 검증한다. 로드/렌더/충돌 판정은 검증하지 않는다.
import { readFileSync } from 'node:fs';
import {
  VERIFICATION_LEVELS, STD_MATERIAL_CODES, ANISOTROPIC_PROFILES,
  ANISOTROPIC_METAL_CODES, SMOOTHING_TAGS, PROP_LIMITS,
  listThemeIds, getTheme, listPropIds, getProp, listProps,
  validateProp, validateRegistry, summarizeThemeBudget, buildPropSpec,
} from '../src/dungeon/dungeon_props_v43.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 검증 수준 구분
check('verification levels 4', VERIFICATION_LEVELS.length === 4);
check('only data-definition verified',
  VERIFICATION_LEVELS.filter((v) => v.verifiedByThisModule).length === 1
  && VERIFICATION_LEVELS[0].id === 'data-definition');
for (const id of ['load', 'render', 'judgment']) {
  check(`${id} unverified`,
    VERIFICATION_LEVELS.find((v) => v.id === id).verifiedByThisModule === false);
}

// STD 코드 / 이방성 / 스무딩 태그
check('std codes 8', STD_MATERIAL_CODES.length === 8);
for (const c of ['STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS']) {
  check(`std has ${c}`, STD_MATERIAL_CODES.includes(c));
}
check('aniso metals 3', ANISOTROPIC_METAL_CODES.length === 3);
for (const c of ANISOTROPIC_METAL_CODES) {
  const p = ANISOTROPIC_PROFILES[c];
  check(`${c} profile positive`, p.aniso > 0 && p.pow > 0 && p.rim > 0);
  check(`${c} is std code`, STD_MATERIAL_CODES.includes(c));
}
check('dark iron profile matches v4.3 share',
  ANISOTROPIC_PROFILES.DARK_IRON.aniso === 0.78
  && ANISOTROPIC_PROFILES.DARK_IRON.pow === 36);
check('gold trim profile matches v4.3 share',
  ANISOTROPIC_PROFILES.GOLD_TRIM.aniso === 1.00
  && ANISOTROPIC_PROFILES.GOLD_TRIM.rim === 0.60);
for (const t of ['face', 'helmetDome', 'pauldron', 'robe', 'kitRock', 'kitMoss', 'kitPine']) {
  check(`smoothing tag ${t}`, SMOOTHING_TAGS.includes(t));
}

// 테마 (rules.js FLOORS 대조)
check('themes 3', JSON.stringify(listThemeIds()) === JSON.stringify(['crypt', 'corridor', 'abyss']));
check('crypt floor/name', getTheme('crypt').floor === 1 && getTheme('crypt').nameKo === '고딕 지하묘지');
check('corridor floor/name', getTheme('corridor').floor === 2 && getTheme('corridor').nameKo === '피의 회랑');
check('abyss floor/name/boss',
  getTheme('abyss').floor === 3 && getTheme('abyss').nameKo === '불타는 심연 제단'
  && getTheme('abyss').isBoss === true);
check('unknown theme null', getTheme('nope') === null && getTheme(1) === null && getTheme(null) === null);

// 레지스트리
check('registry valid', validateRegistry().length === 0);
const allIds = listPropIds();
check('prop ids unique', new Set(allIds).size === allIds.length);
check('total props 14', allIds.length === 14);
for (const theme of listThemeIds()) {
  const ids = listPropIds(theme);
  check(`${theme} at least 4 props`, ids.length >= PROP_LIMITS.minPropsPerTheme);
  check(`${theme} props all in theme`, listProps(theme).every((p) => p.theme === theme));
}
check('unknown theme list null', listPropIds('nope') === null && listProps('nope') === null);
for (const name of ['석관', '묘비', '뼈 무더기', '부러진 기둥', '벽 횃불',
  '핏빛 아치', '사슬', '촛대', '피의 제단 분지',
  '심연 제단', '균열 발광', '용암 분출구', '흑요석 첨탑', '아즈고라스 옥좌']) {
  check(`has prop ${name}`, listProps().some((p) => p.nameKo === name));
}

// 프롭별 정합성 (검증기와 독립 재확인)
for (const p of listProps()) {
  check(`${p.id} validates`, validateProp(clone(p)).length === 0);
  check(`${p.id} originY 0`, p.originY === 0);
  check(`${p.id} parts nonempty`, p.parts.length >= 2);
  for (const part of p.parts) {
    check(`${p.id}/${part.slot} std code known`, STD_MATERIAL_CODES.includes(part.stdCode));
    check(`${p.id}/${part.slot} smoothing tag known or null`,
      part.smoothingTag === null || SMOOTHING_TAGS.includes(part.smoothingTag));
    const metal = ANISOTROPIC_METAL_CODES.includes(part.stdCode);
    check(`${p.id}/${part.slot} aniso matches metal`, part.anisotropic === metal);
  }
  check(`${p.id} bloom owned by engine`, p.glow.bloomOwner === 'engine-vfx-bloom');
  const hasRune = p.parts.some((x) => x.stdCode === 'RUNE_GLOW');
  check(`${p.id} emissive iff rune part`, hasRune === (p.glow.emissiveIntensity > 0));
  if (p.glow.particle) {
    check(`${p.id} particle rate in range`,
      p.glow.particle.ratePerSec >= 0 && p.glow.particle.ratePerSec <= 240);
  }
  check(`${p.id} collision consistent`,
    p.collision.blocksMovement === (p.collision.radiusM > 0));
  check(`${p.id} mobile budget ratio`,
    p.budget.mobileTris <= p.budget.tris * PROP_LIMITS.mobileTrisRatioMax);
  check(`${p.id} dispose instance-once + cache preserved`,
    p.dispose.ownership === 'instance'
    && p.dispose.releaseInstanceOwnedOnce === true
    && p.dispose.preserveSharedPbrCache === true);
  check(`${p.id} frozen`, Object.isFrozen(p) && Object.isFrozen(p.parts));
}

// 테마별 핵심 프롭
const crack = getProp('abyss_rune_crack');
check('rune crack uses RUNE_GLOW + nonblocking',
  crack.parts.some((x) => x.stdCode === 'RUNE_GLOW') && !crack.collision.blocksMovement);
const throne = getProp('abyss_azgorath_throne');
check('throne gold+steel aniso',
  throne.parts.filter((x) => ['GOLD_TRIM', 'STEEL_BLADE'].includes(x.stdCode))
    .every((x) => x.anisotropic === true));
const torch = getProp('crypt_wall_torch');
check('torch wall anchor + mount height', torch.anchor === 'wall' && torch.mountHeightM > 0);
const chains = getProp('corridor_chains');
check('chains ceiling anchor', chains.anchor === 'ceiling' && chains.mountHeightM > 0);
check('unknown prop null', getProp('nope') === null && getProp(null) === null && getProp(7) === null);

// 예산 요약
for (const theme of listThemeIds()) {
  const s = summarizeThemeBudget(theme);
  const props = listProps(theme);
  check(`${theme} budget tris sum`, s.tris === props.reduce((a, p) => a + p.budget.tris, 0));
  check(`${theme} budget mobile < desktop`, s.mobileTris < s.tris);
  check(`${theme} budget verification label`, s.verification === 'data-definition-only');
}
check('unknown theme budget null', summarizeThemeBudget('nope') === null);

// buildPropSpec: 정상/스케일/fail-closed
const spec = buildPropSpec('crypt_sarcophagus');
check('spec default scale 1', spec.scale === 1 && spec.collision.radiusM === 1.15);
const spec2 = buildPropSpec('crypt_sarcophagus', { scale: 2, rotationYDeg: 90 });
check('spec scale doubles collision', spec2.collision.radiusM === 2.3 && spec2.heightM === 1.9);
check('spec carries verification levels', spec2.verificationLevels.length === 4);
check('spec frozen', Object.isFrozen(spec2));
for (const [name, args] of [
  ['unknown id', ['nope']],
  ['scale too small', ['crypt_sarcophagus', { scale: 0.1 }]],
  ['scale NaN', ['crypt_sarcophagus', { scale: NaN }]],
  ['rotation out of range', ['crypt_sarcophagus', { rotationYDeg: 999 }]],
  ['unknown option', ['crypt_sarcophagus', { cheat: true }]],
  ['polluted option', ['crypt_sarcophagus', JSON.parse('{"__proto__":{"x":1}}')]],
  ['options not object', ['crypt_sarcophagus', 'x']],
]) {
  check(`buildPropSpec fail-closed: ${name}`, buildPropSpec(...args) === null);
}

// validateProp 반례 (오염/위조 입력)
const good = clone(getProp('abyss_altar'));
const cases = [
  ['null', null],
  ['array', []],
  ['polluted', JSON.parse('{"__proto__":{"x":1}}')],
  ['unknown theme', { ...good, theme: 'nope' }],
  ['originY nonzero', { ...good, originY: 0.5 }],
  ['unknown std code', { ...good, parts: [{ slot: 'x', stdCode: 'NOPE', smoothingTag: null, anisotropic: false }] }],
  ['unknown smoothing tag', { ...good, parts: [{ slot: 'x', stdCode: 'MOSS', smoothingTag: 'nope', anisotropic: false }] }],
  ['metal without aniso', { ...good, parts: [{ slot: 'x', stdCode: 'DARK_IRON', smoothingTag: null, anisotropic: false }] }],
  ['nonmetal with aniso', { ...good, parts: [{ slot: 'x', stdCode: 'MOSS', smoothingTag: null, anisotropic: true }] }],
  ['bloom not engine', { ...good, glow: { ...good.glow, bloomOwner: 'prop' } }],
  ['blocking zero radius', { ...good, collision: { ...good.collision, radiusM: 0 } }],
  ['mobile over budget', { ...good, budget: { ...good.budget, mobileTris: good.budget.tris } }],
  ['dispose shared release', { ...good, dispose: { ...good.dispose, preserveSharedPbrCache: false } }],
];
for (const [name, input] of cases) {
  check(`validateProp rejects: ${name}`, validateProp(input).length > 0);
}

// 회귀(닷 반례): parts=[null] 이어도 후속 발광 검사에서 예외 없이 오류 배열 반환
for (const badParts of [[null], [undefined], [42], ['x'], [null, ...good.parts]]) {
  let errs = null;
  try { errs = validateProp({ ...good, parts: badParts }); } catch { errs = null; }
  check(`validateProp fail-closed parts=${JSON.stringify(badParts)}`,
    Array.isArray(errs) && errs.includes('part:not-plain-object'));
}

// 순수성: 소스에 DOM/난수 없음
const src = readFileSync(new URL('../src/dungeon/dungeon_props_v43.js', import.meta.url), 'utf8');
check('no Math.random call', !/Math\.random\s*\(/.test(src));
check('no document/window', !/\b(document|window)\b/.test(src));
check('no import', !/^\s*import\s/m.test(src));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
