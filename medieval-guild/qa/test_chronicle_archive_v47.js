// AAA10 QA — chronicle_archive_v47
import {
  CHAPTERS, RELATIONSHIPS, ACT_BOSSES, validateChapter, validateRelationship,
  validateCatalog, getChapter, listChapters, listRelationships, planUnlock,
} from '../src/rpg/chronicle_archive_v47.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

t('catalog ok', validateCatalog().ok);
t('24 chapters', CHAPTERS.length === 24);
t('act counts', [1, 2, 3].every((a) => listChapters(a).length === 8));
t('list invalid act', listChapters(4).length === 0 && listChapters('constructor').length === 0);
t('boss chapters', [1, 2, 3].every((a) => getChapter(`ch0${a}_08`).bossId === ACT_BOSSES[a]));
t('non-boss null', CHAPTERS.filter((c) => c.order !== 8).every((c) => c.bossId === null));
t('getChapter invalid', getChapter('constructor') === null && getChapter(123) === null && getChapter(null) === null);
t('relationships hero', listRelationships('hero').length >= 8);
t('relationships invalid', listRelationships('constructor').length === 0);

// 반례: 장 검증
const base = { ...CHAPTERS[0], characterIds: [...CHAPTERS[0].characterIds] };
t('valid chapter', validateChapter(base).ok);
t('english title', !validateChapter({ ...base, titleKo: 'Hello' }).ok);
t('numeric title', !validateChapter({ ...base, titleKo: 123 }).ok);
t('huge order', !validateChapter({ ...base, order: 1e250 }).ok);
t('unregistered location', !validateChapter({ ...base, locationId: 'constructor' }).ok);
t('unregistered character', !validateChapter({ ...base, characterIds: ['hero', 'constructor'] }).ok);
t('duplicate character', !validateChapter({ ...base, characterIds: ['hero', 'hero'] }).ok);
t('no hero', !validateChapter({ ...base, characterIds: ['sera'] }).ok);
t('boss early', !validateChapter({ ...base, bossId: 'blood_lord' }).ok);
t('extra key', !validateChapter({ ...base, hack: 1 }).ok);
t('null chapter', !validateChapter(null).ok);
const sparse = { ...base, characterIds: ['hero', , 'sera'] };
t('sparse characters', !validateChapter(sparse).ok);
let getterCalls = 0;
const evil = { ...base };
Object.defineProperty(evil, 'titleKo', { enumerable: true, get() { getterCalls++; throw new Error('x'); } });
t('throwing getter rejected', !validateChapter(evil).ok && getterCalls === 0);
const evilHidden = { ...base };
Object.defineProperty(evilHidden, 'secret', { enumerable: false, get() { getterCalls++; throw new Error('x'); } });
t('non-enumerable getter rejected', !validateChapter(evilHidden).ok && getterCalls === 0);

// 반례: 관계 검증
const rel = { ...RELATIONSHIPS[0] };
t('valid relation', validateRelationship(rel).ok);
t('self relation', !validateRelationship({ ...rel, toId: rel.fromId }).ok);
t('unregistered type', !validateRelationship({ ...rel, type: 'constructor' }).ok);
t('unregistered character rel', !validateRelationship({ ...rel, toId: 'nobody' }).ok);

// 카탈로그 반례
t('duplicate chapter catalog', !validateCatalog([...CHAPTERS.slice(0, 23), CHAPTERS[0]], RELATIONSHIPS).ok);
t('short catalog', !validateCatalog(CHAPTERS.slice(0, 23), RELATIONSHIPS).ok);
t('duplicate pair', !validateCatalog(CHAPTERS, [...RELATIONSHIPS, { fromId: 'sera', toId: 'hero', type: 'ally', noteKo: '중복 관계' }]).ok);
t('missing boss relation', !validateCatalog(CHAPTERS, RELATIONSHIPS.filter((r) => r.toId !== 'abyss_avatar')).ok);

// 해금 계획
t('unlock start', (() => { const p = planUnlock({ completedChapterIds: [], bossDefeatRecords: [] }); return p.ok && p.nextChapterId === 'ch01_01' && p.unlockedChapterIds.length === 1; })());
t('unlock prefix', (() => { const p = planUnlock({ completedChapterIds: ['ch01_01', 'ch01_02'], bossDefeatRecords: [] }); return p.ok && p.nextChapterId === 'ch01_03'; })());
t('non-prefix forged', !planUnlock({ completedChapterIds: ['ch01_02'], bossDefeatRecords: [] }).ok);
t('boss record missing', !planUnlock({ completedChapterIds: CHAPTERS.slice(0, 8).map((c) => c.id), bossDefeatRecords: [] }).ok);
t('boss record ok', planUnlock({ completedChapterIds: CHAPTERS.slice(0, 8).map((c) => c.id), bossDefeatRecords: ['boss_defeat:blood_lord'] }).ok);
t('forged boss record', !planUnlock({ completedChapterIds: [], bossDefeatRecords: ['boss_defeat:constructor'] }).ok);
t('duplicate completed', !planUnlock({ completedChapterIds: ['ch01_01', 'ch01_01'], bossDefeatRecords: [] }).ok);
t('unregistered completed', !planUnlock({ completedChapterIds: ['ch99_99'], bossDefeatRecords: [] }).ok);
t('complete archive', (() => {
  const p = planUnlock({ completedChapterIds: CHAPTERS.map((c) => c.id), bossDefeatRecords: ['boss_defeat:blood_lord', 'boss_defeat:fallen_archbishop', 'boss_defeat:abyss_avatar'] });
  return p.ok && p.archiveComplete && p.nextChapterId === null;
})());
let g2 = 0;
const evilInput = { bossDefeatRecords: [] };
Object.defineProperty(evilInput, 'completedChapterIds', { enumerable: true, get() { g2++; throw new Error('x'); } });
t('unlock getter not called', !planUnlock(evilInput).ok && g2 === 0);
t('unlock sparse', !planUnlock({ completedChapterIds: ['ch01_01', ,], bossDefeatRecords: [] }).ok);
t('unlock extra key', !planUnlock({ completedChapterIds: [], bossDefeatRecords: [], hack: 1 }).ok);

console.log(`QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
