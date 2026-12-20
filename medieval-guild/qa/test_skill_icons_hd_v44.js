// QQ1 QA — 4직업 스킬·패시브 SVG 아이콘 팩2 (16종)
import {
  SKILL_ICONS_HD_V44, SKILL_ICON_IDS, SKILL_JOBS, SKILL_KINDS,
  EXPECTED_ICON_COUNT, EXPECTED_JOB_COUNTS, EXPECTED_KIND_COUNTS, VERIFICATION_LEVELS,
  validateSkillIconCatalog, getSkillIcon, listSkillIcons, buildSkillIconSvg,
} from '../src/rpg/skill_icons_hd_v44.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL: ${name}`); }
}
const clone = () => JSON.parse(JSON.stringify(SKILL_ICONS_HD_V44));

// 카탈로그 기본
check('catalog valid', validateSkillIconCatalog().ok === true);
check('count 16', SKILL_ICONS_HD_V44.length === EXPECTED_ICON_COUNT && EXPECTED_ICON_COUNT === 16);
check('ids unique', new Set(SKILL_ICON_IDS).size === 16);
check('frozen', Object.isFrozen(SKILL_ICONS_HD_V44) && Object.isFrozen(SKILL_ICONS_HD_V44[0].layers));
check('verification levels', VERIFICATION_LEVELS.browserRender === 'unverified'
  && VERIFICATION_LEVELS.mainGameIntegration === 'unverified' && VERIFICATION_LEVELS.realDevice === 'unverified');
for (const job of SKILL_JOBS) {
  const icons = SKILL_ICONS_HD_V44.filter((i) => i.job === job);
  check(`job ${job} count`, icons.length === EXPECTED_JOB_COUNTS[job]);
  check(`job ${job} 3skill+1passive`,
    icons.filter((i) => i.kind === 'skill').length === 3
    && icons.filter((i) => i.kind === 'passive').length === 1);
}
for (const kind of SKILL_KINDS) {
  check(`kind ${kind} count`, SKILL_ICONS_HD_V44.filter((i) => i.kind === kind).length === EXPECTED_KIND_COUNTS[kind]);
}
for (const icon of SKILL_ICONS_HD_V44) {
  check(`${icon.id} gradients>=2 namespaced`, icon.gradients.length >= 2
    && icon.gradients.every((g) => g.id.startsWith(`${icon.id}-`)));
  check(`${icon.id} layers+highlight`, icon.layers.length >= 4 && icon.layers.some((l) => l.highlight === true));
  const built = buildSkillIconSvg(icon.id, { idPrefix: 'qa' });
  check(`${icon.id} svg builds`, built.ok && built.svg.startsWith('<svg ') && built.svg.includes('viewBox="0 0 64 64"'));
  const ids = [...built.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const refs = [...built.svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
  check(`${icon.id} refs resolve`, refs.length >= 2 && refs.every((r) => ids.includes(r)));
  check(`${icon.id} get roundtrip`, getSkillIcon(icon.id)?.id === icon.id);
}

// OO2 기준 1: 양수 크기 직렬화
check('size 0.0001 preserved', buildSkillIconSvg('fireball', { size: 0.0001 }).svg.includes('width="0.0001"'));
check('size 1e-9 not zero', buildSkillIconSvg('fireball', { size: 1e-9 }).svg.includes('width="1e-9"'));
check('size 12.3456 preserved', buildSkillIconSvg('fireball', { size: 12.3456 }).svg.includes('width="12.3456"'));
check('size 512 ok', buildSkillIconSvg('fireball', { size: 512 }).ok);
for (const bad of [0, -1, NaN, Infinity, -Infinity, 513, '64', null, {}]) {
  check(`bad size ${String(bad)}`, buildSkillIconSvg('fireball', { size: bad }).ok === false);
}

// OO2 기준 2: 인라인 ID 충돌 방지
{
  const svgs = [1, 2, 3].map(() => buildSkillIconSvg('fireball').svg).join('');
  const ids = [...svgs.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  check('inline 3x ids unique', ids.length > 0 && new Set(ids).size === ids.length);
  const refs = [...svgs.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
  check('inline refs resolve', refs.every((r) => ids.includes(r)));
  const a = buildSkillIconSvg('fireball', { idPrefix: 'fixed' }).svg;
  const b = buildSkillIconSvg('fireball', { idPrefix: 'fixed' }).svg;
  check('idPrefix deterministic', a === b && a.includes('id="fixed-fireball-bg"'));
  for (const bad of ['1bad', 'a b', '<x>', '', 42, null, 'a'.repeat(50)]) {
    check(`bad idPrefix ${String(bad)}`, buildSkillIconSvg('fireball', { idPrefix: bad }).ok === false);
  }
}

// 조회/필터 fail-closed
check('unknown id', buildSkillIconSvg('nope_nope').ok === false && getSkillIcon('nope_nope') === null);
check('prototype id', getSkillIcon('constructor') === null && getSkillIcon('__proto__') === null);
check('numeric id', getSkillIcon(42) === null && buildSkillIconSvg(42).ok === false);
check('list all', listSkillIcons().icons.length === 16);
check('list mage passive', listSkillIcons({ job: 'mage', kind: 'passive' }).icons.length === 1);
check('list paladin rejected', listSkillIcons({ job: 'paladin' }).ok === false);
check('list archer rejected', listSkillIcons({ job: 'archer' }).ok === false);
check('list bad kind', listSkillIcons({ kind: 'ultimate' }).ok === false);
check('list unknown key', listSkillIcons({ element: 'fire' }).ok === false);
check('title escaped', buildSkillIconSvg('fireball', { title: '<b>&"' }).svg.includes('&lt;b&gt;&amp;&quot;'));
check('bad title', buildSkillIconSvg('fireball', { title: '' }).ok === false
  && buildSkillIconSvg('fireball', { title: 42 }).ok === false);
check('options unknown key', buildSkillIconSvg('fireball', { color: 'red' }).ok === false);
check('options null', buildSkillIconSvg('fireball', null).ok === false);

// 던지는 getter / 접근자 (descriptor 스냅샷)
{
  const evil = {};
  Object.defineProperty(evil, 'size', { enumerable: true, get() { throw new Error('boom'); } });
  let threw = false; let result;
  try { result = buildSkillIconSvg('fireball', evil); } catch { threw = true; }
  check('throwing options getter rejected without throw', !threw && result.ok === false);
  const cat = clone();
  Object.defineProperty(cat[0], 'job', { enumerable: true, get() { throw new Error('boom'); } });
  threw = false;
  try { result = validateSkillIconCatalog(cat); } catch { threw = true; }
  check('throwing catalog getter rejected without throw', !threw && result.ok === false);
  const filter = {};
  Object.defineProperty(filter, 'job', { enumerable: true, get() { throw new Error('boom'); } });
  check('throwing filter getter rejected', listSkillIcons(filter).ok === false);
}

// 카탈로그 오염 반례
function mutated(name, fn) {
  const cat = clone(); fn(cat);
  check(name, validateSkillIconCatalog(cat).ok === false);
}
mutated('empty catalog', (c) => { c.length = 0; });
mutated('missing one', (c) => { c.pop(); });
mutated('null entry', (c) => { c[0] = null; });
mutated('duplicate id', (c) => { c[1].id = c[0].id; });
mutated('paladin job', (c) => { c[0].job = 'paladin'; });
mutated('archer job', (c) => { c[11].job = 'archer'; });
mutated('ultimate kind', (c) => { c[0].kind = 'ultimate'; });
mutated('second warrior passive', (c) => { c[0].kind = 'passive'; });
mutated('numeric nameKo', (c) => { c[0].nameKo = 42; });
mutated('numeric nameEn', (c) => { c[0].nameEn = 42; });
mutated('bad viewBox', (c) => { c[0].viewBox = '0 0 32 32'; });
mutated('unknown icon key', (c) => { c[0].power = 999; });
mutated('gradient not namespaced', (c) => { c[0].gradients[0].id = 'shared-bg'; });
mutated('gradient duplicate across icons', (c) => { c[1].gradients[0].id = c[0].gradients[0].id; });
mutated('gradient bad color', (c) => { c[0].gradients[0].stops[0].color = 'red'; });
mutated('gradient stop order', (c) => { c[0].gradients[0].stops[1].offset = 0; });
mutated('unresolved fill', (c) => { c[0].layers[1].fill = 'shield_bash-nope'; });
mutated('no highlight', (c) => { c[0].layers.forEach((l) => { delete l.highlight; }); });
mutated('sparse layers', (c) => { delete c[0].layers[1]; });
mutated('sparse catalog', (c) => { delete c[3]; });
mutated('layer out of canvas', (c) => { c[0].layers.push({ kind: 'circle', cx: 999, cy: 32, r: 4, fill: '#ffffff' }); });
mutated('bad path chars', (c) => { c[0].layers.push({ kind: 'path', d: 'M0 0 <script>', fill: '#ffffff' }); });
mutated('opacity over 1', (c) => { c[0].layers[0].opacity = 2; });
check('catalog not array', validateSkillIconCatalog('nope').ok === false);
check('catalog null', validateSkillIconCatalog(null).ok === false);

console.log(`QQ1 skill icons QA: ${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
