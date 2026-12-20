// TT2 QA — hud_korean_compact_tt2 (node medieval-guild/qa/test_hud_korean_compact_tt2.js)
import {
  HUD_ENTRIES, HUD_KINDS, COMPACT_SPEC, VERIFICATION_LEVELS,
  validateEntry, validateCatalog, getEntry, listEntries,
  compactLabel, planHudLabel, displayWidth,
} from '../src/rpg/hud_korean_compact_tt2.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = (o) => JSON.parse(JSON.stringify(o));

// 카탈로그 기본
t('catalog ok', validateCatalog().ok);
t('counts', validateCatalog().counts.boss >= 3 && validateCatalog().counts.elite >= 3 && validateCatalog().counts.drop >= 3);
t('kinds', HUD_KINDS.join() === 'boss,elite,drop');
t('verification levels', !!VERIFICATION_LEVELS.data && /not verified/.test(VERIFICATION_LEVELS.device));
for (const e of HUD_ENTRIES) {
  t(`entry ${e.id}`, validateEntry(e).ok);
  t(`no latin ${e.id}`, !/[A-Za-z]/.test(e.fullName + e.shortName));
  t(`short fits ${e.id}`, [...e.shortName].length <= COMPACT_SPEC[e.kind].maxShortChars
    && displayWidth(e.shortName) <= COMPACT_SPEC[e.kind].maxShortWidth);
  t(`get ${e.id}`, getEntry(e.id) === e);
}
t('list boss', listEntries('boss').every((e) => e.kind === 'boss'));
t('list bad kind', listEntries('constructor') === null);
t('get proto', getEntry('constructor') === null && getEntry(123) === null && getEntry(null) === null);

// 영어 부제 제거
t('strip dot subtitle', compactLabel('피의 군주 · Blood Lord', 'boss') === '피의 군주');
t('strip paren subtitle', compactLabel('타락 대주교 (Fallen Archbishop)', 'boss') === '타락 대주교');
t('strip pipe subtitle', compactLabel('피의 대검 | Blood Greatsword', 'drop') === '피의 대검');
t('pure hangul keep', compactLabel('심연의 화신', 'boss') === '심연의 화신');
t('english only null', compactLabel('Blood Lord', 'boss') === null);
t('mixed token null', compactLabel('피의Lord', 'boss') === null);
t('empty null', compactLabel('', 'boss') === null && compactLabel('   ', 'boss') === null);
t('numeric null', compactLabel(123, 'boss') === null);
t('bad kind null', compactLabel('피의 군주', 'constructor') === null);
t('control char null', compactLabel('피의 군주\nBlood', 'boss') === null);
t('too long null', compactLabel('아주아주아주아주아주긴보스이름입니다요', 'boss') === null);
t('emoji null', compactLabel('피의 군주 🔥', 'boss') === null);

// 표시 계획
const mobile = planHudLabel('blood_lord', 390);
t('mobile compact', mobile.ok && mobile.compact && mobile.label === '피군주');
const wide = planHudLabel('blood_lord', 1280);
t('wide full', wide.ok && !wide.compact && wide.label === '피의 군주');
t('boundary 430 compact', planHudLabel('blood_lord', 430).compact === true);
t('boundary 431 full', planHudLabel('blood_lord', 431).compact === false);
for (const bad of [0, -1, NaN, Infinity, '390', null, 1e250]) {
  t(`bad viewport ${String(bad)}`, planHudLabel('blood_lord', bad).ok === false);
}
t('unregistered id', planHudLabel('nope', 390).ok === false);
t('proto id', planHudLabel('constructor', 390).ok === false);

// 오염 입력 fail-closed
const base = clone(HUD_ENTRIES[0]);
t('latin full rejected', !validateEntry({ ...base, fullName: 'Blood Lord' }).ok);
t('latin short rejected', !validateEntry({ ...base, shortName: 'Blood' }).ok);
t('numeric name rejected', !validateEntry({ ...base, fullName: 123 }).ok);
t('too long short rejected', !validateEntry({ ...base, shortName: '아주긴단축이름입니다' }).ok);
t('unregistered kind rejected', !validateEntry({ ...base, kind: 'npc' }).ok);
t('proto kind rejected', !validateEntry({ ...base, kind: 'constructor' }).ok);
t('unknown key rejected', !validateEntry({ ...base, extra: 1 }).ok);
t('missing key rejected', !validateEntry({ id: 'x_boss', kind: 'boss', fullName: '피군주' }).ok);
t('bad id rejected', !validateEntry({ ...base, id: 'Blood Lord' }).ok);
t('spacing rejected', !validateEntry({ ...base, fullName: ' 피의 군주 ' }).ok);
t('null entry rejected', !validateEntry(null).ok && !validateEntry('x').ok && !validateEntry([]).ok);
let getterRan = false;
const evil = { ...base };
Object.defineProperty(evil, 'fullName', { enumerable: true, get() { getterRan = true; return '피의 군주'; } });
t('throwing/accessor getter rejected unexecuted', !validateEntry(evil).ok && getterRan === false);

// 카탈로그 오염
t('empty catalog rejected', !validateCatalog([]).ok);
t('non-array catalog rejected', !validateCatalog('x').ok);
const sparse = clone(HUD_ENTRIES); delete sparse[1];
t('sparse catalog rejected', !validateCatalog(sparse).ok);
const dup = clone(HUD_ENTRIES); dup.push(clone(HUD_ENTRIES[0]));
t('duplicate id rejected', !validateCatalog(dup).ok);
const dupShort = clone(HUD_ENTRIES); dupShort[1].shortName = dupShort[0].shortName;
t('duplicate short rejected', !validateCatalog(dupShort).ok);
const noDrop = clone(HUD_ENTRIES).filter((e) => e.kind !== 'drop');
t('missing kind rejected', !validateCatalog(noDrop).ok);

// 폭 계산
t('width hangul', displayWidth('피군주') === 6);
t('width mixed', displayWidth('피의 군주') === 9);
t('width bad', displayWidth(123) === -1);

console.log(`TT2 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
