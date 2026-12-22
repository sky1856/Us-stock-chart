// MMM2 QA: act3_story_finale_v49 (module 수준 검증만; 본편 통합·실기기 미검증)
import assert from 'node:assert';
import {
  VERIFICATION_LEVELS, MODULE_META, CANONICAL_FINAL_RECORD,
  CHAPTER_RECEIPT_PREFIX, ENDING_RECEIPT_PREFIX, LEDGER_LIMIT,
  ACT3_CHAPTERS, ACT3_ENDINGS,
  listChapters, listEndings, getChapter, getEnding,
  chapterReceiptKey, endingReceiptKey,
  validateCatalog, validateProgress, scoreChoiceHistory,
  planChapterComplete, planEnding,
} from '../src/rpg/act3_story_finale_v49.js';

let pass = 0; let failCount = 0;
const t = (name, fn) => {
  try { fn(); pass++; } catch (e) { failCount++; console.error('FAIL', name, e.message); }
};

const axisChoice = (chapter, axis) => chapter.choices.find((c) => c.axis === axis).id;
// axis 선택만으로 N챕터 완료한 상태 생성
function stateUpTo(n, axis, extra = {}) {
  const completed = ACT3_CHAPTERS.slice(0, n);
  return {
    completedChapterIds: completed.map((c) => c.id),
    choiceHistory: completed.map((c) => ({ chapterId: c.id, choiceId: axisChoice(c, axis) })),
    receipts: completed.map((c) => CHAPTER_RECEIPT_PREFIX + c.id),
    records: [],
    ledger: completed.map((c) => CHAPTER_RECEIPT_PREFIX + c.id),
    balances: { gold: 1000, exp: 500 },
    ...extra,
  };
}
function completeInput(n, axis, extra = {}) {
  // n번째(1-based) 챕터 완료 입력
  const s = stateUpTo(n - 1, axis);
  const chapter = ACT3_CHAPTERS[n - 1];
  return { chapterId: chapter.id, choiceId: axisChoice(chapter, axis), ...s, ...extra };
}
function fullState(axis, extra = {}) {
  return stateUpTo(10, axis, { records: [CANONICAL_FINAL_RECORD], ...extra });
}
function mixedHistory(axes) {
  // axes: 챕터별 축 배열(길이 10)
  const completed = ACT3_CHAPTERS;
  return {
    completedChapterIds: completed.map((c) => c.id),
    choiceHistory: completed.map((c, i) => ({ chapterId: c.id, choiceId: axisChoice(c, axes[i]) })),
    receipts: completed.map((c) => CHAPTER_RECEIPT_PREFIX + c.id),
    records: [CANONICAL_FINAL_RECORD],
    ledger: [], balances: { gold: 0, exp: 0 },
  };
}

// --- 카탈로그/조회 ---
t('verification levels', () => {
  assert.deepEqual({ ...VERIFICATION_LEVELS }, { module: 'module', integration: 'integration', device: 'device' });
  assert.equal(MODULE_META.verificationLevel, 'module');
  assert.equal(MODULE_META.integrationVerified, false);
  assert.equal(MODULE_META.deviceVerified, false);
  assert.equal(MODULE_META.numbersAreTestHypotheses, true);
});
t('catalog valid 10 chapters 3 endings', () => {
  const v = validateCatalog();
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.equal(v.chapterCount, 10); assert.equal(v.endingCount, 3);
});
t('chain linear to finale branch', () => {
  const list = listChapters();
  assert.equal(list.length, 10);
  list.forEach((c, i) => {
    assert.equal(c.order, i + 1);
    assert.equal(c.nextChapterId, i < 9 ? list[i + 1].id : null);
    assert.equal(c.choices.length, 3);
    assert.deepEqual(c.choices.map((x) => x.axis).sort(), ['compassion', 'dominion', 'sacrifice']);
  });
  assert.equal(list[9].requiresRecord, CANONICAL_FINAL_RECORD);
  assert.ok(list.slice(0, 9).every((c) => c.requiresRecord === null));
});
t('all dialogue korean', () => {
  for (const c of ACT3_CHAPTERS) {
    assert.match(c.titleKo, /[가-힣]/); assert.match(c.speakerKo, /[가-힣]/);
    for (const l of c.linesKo) assert.match(l, /[가-힣]/);
    for (const ch of c.choices) { assert.match(ch.labelKo, /[가-힣]/); assert.match(ch.responseKo, /[가-힣]/); }
  }
  for (const e of ACT3_ENDINGS) assert.match(e.titleKo, /[가-힣]/);
});
t('endings cover 3 axes', () => {
  assert.deepEqual(listEndings().map((e) => e.axis).sort(), ['compassion', 'dominion', 'sacrifice']);
  assert.ok(listEndings().every((e) => e.requiresRecord === CANONICAL_FINAL_RECORD));
});
t('get/list copy isolation and proto ids', () => {
  const c = getChapter('act3_ch01'); c.titleKo = '바뀐제목'; c.choices[0].labelKo = '바뀜';
  assert.notEqual(getChapter('act3_ch01').titleKo, '바뀐제목');
  assert.equal(getChapter('constructor'), null);
  assert.equal(getChapter('__proto__'), null);
  assert.equal(getChapter(42), null);
  assert.equal(getEnding('ending_seal_dawn').axis, 'compassion');
  assert.equal(getEnding('prototype'), null);
  assert.equal(chapterReceiptKey('act3_ch01'), CHAPTER_RECEIPT_PREFIX + 'act3_ch01');
  assert.equal(chapterReceiptKey('nope'), null);
  assert.equal(endingReceiptKey('ending_abyss_throne'), ENDING_RECEIPT_PREFIX + 'ending_abyss_throne');
});
t('catalog duplicate chapter rejected', () => {
  const cat = { chapters: listChapters(), endings: listEndings() };
  cat.chapters[9] = structuredClone(cat.chapters[8]);
  assert.equal(validateCatalog(cat).ok, false);
});
t('catalog missing chapter rejected', () => {
  const cat = { chapters: listChapters().slice(0, 9), endings: listEndings() };
  assert.equal(validateCatalog(cat).ok, false);
});
t('catalog duplicate ending axis rejected', () => {
  const cat = { chapters: listChapters(), endings: listEndings() };
  cat.endings[2].axis = 'compassion';
  assert.equal(validateCatalog(cat).ok, false);
});
t('catalog missing ending rejected', () => {
  assert.equal(validateCatalog({ chapters: listChapters(), endings: listEndings().slice(0, 2) }).ok, false);
});
t('catalog numeric name rejected', () => {
  const cat = { chapters: listChapters(), endings: listEndings() };
  cat.chapters[0].titleKo = '12345';
  assert.equal(validateCatalog(cat).ok, false);
});
t('catalog english name rejected', () => {
  const cat = { chapters: listChapters(), endings: listEndings() };
  cat.chapters[0].speakerKo = 'Guild Guide';
  assert.equal(validateCatalog(cat).ok, false);
  const cat2 = { chapters: listChapters(), endings: listEndings() };
  cat2.chapters[0].choices[0].labelKo = 'help them';
  assert.equal(validateCatalog(cat2).ok, false);
});
t('catalog huge reward rejected', () => {
  const cat = { chapters: listChapters(), endings: listEndings() };
  cat.chapters[0].reward.gold = 1e250;
  assert.equal(validateCatalog(cat).ok, false);
  const cat2 = { chapters: listChapters(), endings: listEndings() };
  cat2.endings[0].reward.exp = Number.MAX_VALUE;
  assert.equal(validateCatalog(cat2).ok, false);
});
t('catalog final without canonical record rejected', () => {
  const cat = { chapters: listChapters(), endings: listEndings() };
  cat.chapters[9].requiresRecord = 'boss_defeat:abyss-avatar';
  assert.equal(validateCatalog(cat).ok, false);
});
t('catalog getter not executed', () => {
  let n = 0;
  const cat = { chapters: listChapters(), endings: listEndings() };
  Object.defineProperty(cat, 'chapters', { enumerable: false, get() { n++; throw new Error('x'); } });
  assert.equal(validateCatalog(cat).ok, false); assert.equal(n, 0);
});
t('catalog sparse chapters rejected', () => {
  const chapters = listChapters(); delete chapters[3];
  assert.equal(validateCatalog({ chapters, endings: listEndings() }).ok, false);
});
t('catalog proto key rejected', () => {
  const cat = JSON.parse('{"chapters":[],"endings":[],"__proto__":{"polluted":true}}');
  assert.equal(validateCatalog(cat).ok, false);
  assert.equal({}.polluted, undefined);
});

// --- 챕터 완료 plan ---
t('complete ch1 planned atomic fixed receipt', () => {
  const r = planChapterComplete(completeInput(1, 'compassion'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.status, 'planned');
  assert.equal(r.receiptKey, CHAPTER_RECEIPT_PREFIX + 'act3_ch01');
  assert.ok(r.reward.gold > 0 && r.reward.exp > 0);
  assert.equal(r.grantsRecord, null);
  assert.equal(r.nextChapterId, 'act3_ch02');
  assert.equal(r.saveSpec.atomic, true);
  assert.equal(r.saveSpec.mode, 'single_transaction');
  assert.equal(r.saveSpec.rollbackOnFailure, true);
  assert.equal(r.saveSpec.createsRecord, false);
  assert.ok(r.saveSpec.writes.some((w) => w.type === 'append_receipt' && w.receiptKey === r.receiptKey));
  assert.deepEqual(r.nextRecords, []);
});
t('complete sequential to ch9', () => {
  const r = planChapterComplete(completeInput(9, 'sacrifice'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.nextChapterId, 'act3_ch10');
  assert.equal(r.endingEligible, false);
});
t('duplicate complete idempotent reward zero', () => {
  const s = stateUpTo(1, 'compassion');
  const r = planChapterComplete({ chapterId: 'act3_ch01', choiceId: axisChoice(ACT3_CHAPTERS[0], 'compassion'), ...s });
  assert.equal(r.ok, true); assert.equal(r.status, 'already_completed');
  assert.deepEqual(r.reward, { gold: 0, exp: 0 });
  assert.deepEqual(r.saveSpec.writes, []);
});
t('duplicate with different choice locked', () => {
  const s = stateUpTo(1, 'compassion');
  const r = planChapterComplete({ chapterId: 'act3_ch01', choiceId: axisChoice(ACT3_CHAPTERS[0], 'dominion'), ...s });
  assert.equal(r.ok, false); assert.equal(r.code, 'CHOICE_ALREADY_LOCKED');
});
t('skip chapter rejected', () => {
  const r = planChapterComplete(completeInput(3, 'compassion', {
    completedChapterIds: [], choiceHistory: [], receipts: [], ledger: [],
  }));
  assert.equal(r.ok, false);
});
t('wrong chapter choice rejected', () => {
  const input = completeInput(1, 'compassion');
  input.choiceId = axisChoice(ACT3_CHAPTERS[1], 'compassion');
  assert.equal(planChapterComplete(input).ok, false);
});
t('unknown chapter / proto chapter rejected', () => {
  assert.equal(planChapterComplete(completeInput(1, 'compassion', { chapterId: 'constructor' })).ok, false);
  assert.equal(planChapterComplete(completeInput(1, 'compassion', { chapterId: '__proto__' })).ok, false);
  assert.equal(planChapterComplete(completeInput(1, 'compassion', { chapterId: 1 })).ok, false);
});
t('completed not prefix chain rejected', () => {
  const input = completeInput(2, 'compassion');
  input.completedChapterIds = ['act3_ch02'];
  assert.equal(planChapterComplete(input).ok, false);
});
t('history mismatch rejected', () => {
  const input = completeInput(2, 'compassion');
  input.choiceHistory = [{ chapterId: 'act3_ch01', choiceId: axisChoice(ACT3_CHAPTERS[1], 'compassion') }];
  assert.equal(planChapterComplete(input).ok, false);
  const input2 = completeInput(2, 'compassion');
  input2.choiceHistory = [];
  assert.equal(planChapterComplete(input2).ok, false);
});
t('other system receipts ignored', () => {
  const input = completeInput(1, 'compassion', {
    receipts: ['act1_story:chapter:act1_ch01', 'boss_loot:azgorath', { receiptId: 'shop:purchase:7' }],
  });
  const r = planChapterComplete(input);
  assert.equal(r.ok, true, JSON.stringify(r));
});
t('non-prefixed completion forgery rejected', () => {
  for (const forged of ['act3_ch01', 'chapter:act3_ch01', 'act3_finale:chapter:act3_ch01',
    'act3_finale_v49:act3_ch01', CHAPTER_RECEIPT_PREFIX + 'act3_ch99',
    ENDING_RECEIPT_PREFIX + 'ending_fake']) {
    const r = planChapterComplete(completeInput(1, 'compassion', { receipts: [forged] }));
    assert.equal(r.ok, false, forged);
  }
});
t('completed without receipt rejected', () => {
  const input = completeInput(2, 'compassion', { receipts: [] });
  assert.equal(planChapterComplete(input).code, 'COMPLETED_WITHOUT_RECEIPT');
});
t('receipt without completion rejected', () => {
  const input = completeInput(1, 'compassion', { receipts: [CHAPTER_RECEIPT_PREFIX + 'act3_ch01'] });
  assert.equal(planChapterComplete(input).code, 'RECEIPT_WITHOUT_COMPLETION');
});
t('duplicate receipt rejected', () => {
  const s = stateUpTo(1, 'compassion');
  s.receipts.push(CHAPTER_RECEIPT_PREFIX + 'act3_ch01');
  const r = planChapterComplete({ chapterId: 'act3_ch02', choiceId: axisChoice(ACT3_CHAPTERS[1], 'compassion'), ...s });
  assert.equal(r.ok, false);
});
t('external receiptId injection rejected', () => {
  const input = completeInput(1, 'compassion');
  input.receiptId = CHAPTER_RECEIPT_PREFIX + 'act3_ch01';
  const r = planChapterComplete(input);
  assert.equal(r.ok, false); assert.equal(r.code, 'EXTERNAL_RECEIPT_ID_REJECTED');
});
t('external receiptId non-enumerable getter not executed', () => {
  let n = 0;
  const input = completeInput(1, 'compassion');
  Object.defineProperty(input, 'receiptId', { enumerable: false, get() { n++; throw new Error('x'); } });
  assert.equal(planChapterComplete(input).ok, false); assert.equal(n, 0);
});
t('unknown key and proto key rejected', () => {
  const input = completeInput(1, 'compassion'); input.reward = { gold: 999999, exp: 0 };
  assert.equal(planChapterComplete(input).ok, false);
  const parsed = JSON.parse(JSON.stringify(completeInput(1, 'compassion')));
  const withProto = JSON.parse('{"__proto__":{"polluted":true}}');
  Object.assign(withProto, parsed);
  // JSON.parse의 __proto__는 own data property
  assert.equal(planChapterComplete(withProto).ok, false);
  assert.equal({}.polluted, undefined);
  const input2 = completeInput(1, 'compassion'); input2.constructor = 'x';
  assert.equal(planChapterComplete(input2).ok, false);
});
t('throwing getter field not executed', () => {
  let n = 0;
  const input = completeInput(1, 'compassion');
  Object.defineProperty(input, 'balances', { enumerable: true, get() { n++; throw new Error('x'); } });
  assert.equal(planChapterComplete(input).ok, false); assert.equal(n, 0);
  let m = 0;
  const input2 = completeInput(1, 'compassion');
  Object.defineProperty(input2, 'records', { enumerable: false, get() { m++; throw new Error('x'); } });
  assert.equal(planChapterComplete(input2).ok, false); assert.equal(m, 0);
});
t('sparse arrays rejected', () => {
  const a = completeInput(2, 'compassion'); const sparse = []; sparse[1] = 'act3_ch01';
  a.completedChapterIds = sparse;
  assert.equal(planChapterComplete(a).ok, false);
  const b = completeInput(1, 'compassion'); const sr = []; sr[2] = 'shop:x'; b.receipts = sr;
  assert.equal(planChapterComplete(b).ok, false);
  const c = completeInput(1, 'compassion'); const sl = []; sl[1] = 'x'; c.ledger = sl;
  assert.equal(planChapterComplete(c).ok, false);
  const d = completeInput(2, 'compassion'); const sh = []; sh[1] = d.choiceHistory[0]; d.choiceHistory = sh;
  assert.equal(planChapterComplete(d).ok, false);
});
t('getter element not executed', () => {
  let n = 0;
  const input = completeInput(1, 'compassion');
  const records = [];
  Object.defineProperty(records, '0', { enumerable: true, get() { n++; throw new Error('x'); } });
  records.length = 1;
  input.records = records;
  assert.equal(planChapterComplete(input).ok, false); assert.equal(n, 0);
});
t('array extra property rejected', () => {
  const input = completeInput(1, 'compassion');
  input.receipts = []; input.receipts.receiptId = 'x';
  assert.equal(planChapterComplete(input).ok, false);
});
t('ledger limit precheck', () => {
  const full = Array.from({ length: LEDGER_LIMIT }, (_, i) => 'other:' + i);
  const r = planChapterComplete(completeInput(1, 'compassion', { ledger: full }));
  assert.equal(r.ok, false); assert.equal(r.code, 'LEDGER_FULL');
  const almost = Array.from({ length: LEDGER_LIMIT - 1 }, (_, i) => 'other:' + i);
  assert.equal(planChapterComplete(completeInput(1, 'compassion', { ledger: almost })).ok, true);
  const over = Array.from({ length: LEDGER_LIMIT + 1 }, (_, i) => 'other:' + i);
  assert.equal(planChapterComplete(completeInput(1, 'compassion', { ledger: over })).ok, false);
});
t('duplicate complete allowed with full ledger (reward zero)', () => {
  const s = stateUpTo(1, 'compassion');
  s.ledger = Array.from({ length: LEDGER_LIMIT }, (_, i) => 'other:' + i);
  const r = planChapterComplete({ chapterId: 'act3_ch01', choiceId: axisChoice(ACT3_CHAPTERS[0], 'compassion'), ...s });
  assert.equal(r.ok, true); assert.deepEqual(r.reward, { gold: 0, exp: 0 });
});
t('huge balances rejected', () => {
  for (const gold of [1e250, Number.MAX_VALUE, -1, 1.5, NaN, Infinity, '100']) {
    const r = planChapterComplete(completeInput(1, 'compassion', { balances: { gold, exp: 0 } }));
    assert.equal(r.ok, false, String(gold));
  }
});
t('balance overflow precheck', () => {
  const r = planChapterComplete(completeInput(1, 'compassion', {
    balances: { gold: Number.MAX_SAFE_INTEGER, exp: 0 },
  }));
  assert.equal(r.ok, false); assert.equal(r.code, 'BALANCE_OVERFLOW');
  const r2 = planChapterComplete(completeInput(1, 'compassion', {
    balances: { gold: Number.MAX_SAFE_INTEGER - 10000, exp: 0 },
  }));
  assert.equal(r2.ok, true);
});
t('ledger polluted entry rejected', () => {
  let n = 0;
  const entry = {};
  Object.defineProperty(entry, 'gold', { enumerable: true, get() { n++; throw new Error('x'); } });
  const r = planChapterComplete(completeInput(1, 'compassion', { ledger: [entry] }));
  assert.equal(r.ok, false); assert.equal(n, 0);
  assert.equal(planChapterComplete(completeInput(1, 'compassion', { ledger: [{ gold: 1e250 }] })).ok, false);
});
t('input not mutated', () => {
  const input = completeInput(1, 'compassion');
  const snapshot = JSON.stringify(input);
  planChapterComplete(input);
  assert.equal(JSON.stringify(input), snapshot);
});
t('deterministic repeat', () => {
  const a = planChapterComplete(completeInput(5, 'dominion'));
  const b = planChapterComplete(completeInput(5, 'dominion'));
  assert.deepEqual(a, b);
});

// --- 최종 챕터 정본 기록 ---
t('final chapter without record rejected grants null', () => {
  const r = planChapterComplete(completeInput(10, 'compassion', { records: [] }));
  assert.equal(r.ok, false); assert.equal(r.code, 'FINAL_RECORD_MISSING');
  assert.equal(r.grantsRecord, null);
});
t('final chapter alias records do not substitute', () => {
  for (const alias of ['boss_defeat:abyss-avatar', 'abyss_avatar_defeated',
    'boss_defeat:abyss_avatar:hard', 'boss_defeat:azgorath', 'abyss_avatar']) {
    const r = planChapterComplete(completeInput(10, 'compassion', { records: [alias] }));
    assert.equal(r.ok, false, alias);
  }
});
t('final chapter with canonical record planned, record not created', () => {
  const r = planChapterComplete(completeInput(10, 'compassion', { records: [CANONICAL_FINAL_RECORD] }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.grantsRecord, null);
  assert.equal(r.endingEligible, true);
  assert.equal(r.nextChapterId, null);
  assert.deepEqual(r.nextRecords, [CANONICAL_FINAL_RECORD]);
  assert.ok(!r.saveSpec.writes.some((w) => String(w.type).includes('record')));
});
t('duplicate record rejected', () => {
  const r = planChapterComplete(completeInput(10, 'compassion', {
    records: [CANONICAL_FINAL_RECORD, CANONICAL_FINAL_RECORD],
  }));
  assert.equal(r.ok, false);
});

// --- 엔딩 판정 ---
t('ending compassion branch', () => {
  const r = planEnding(fullState('compassion'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.endingId, 'ending_seal_dawn');
  assert.equal(r.receiptKey, ENDING_RECEIPT_PREFIX + 'ending_seal_dawn');
  assert.equal(r.grantsRecord, null);
  assert.ok(r.reward.gold > 0);
  assert.equal(r.saveSpec.atomic, true);
});
t('ending sacrifice branch', () => {
  assert.equal(planEnding(fullState('sacrifice')).endingId, 'ending_salt_sacrifice');
});
t('ending dominion branch', () => {
  assert.equal(planEnding(fullState('dominion')).endingId, 'ending_abyss_throne');
});
t('ending scores weighted final choice', () => {
  const s = scoreChoiceHistory(fullState('compassion').choiceHistory);
  assert.equal(s.ok, true);
  assert.equal(s.scores.compassion, 11); // 9*1 + 최종 2 (가설)
});
t('ending tie break sacrifice over compassion over dominion', () => {
  // 자비 5점(1~5장) vs 희생 4점+최종2=6? 동점 구성: 자비 4, 희생 4(최종 포함), 지배 3
  const axes = ['compassion', 'compassion', 'compassion', 'compassion',
    'sacrifice', 'sacrifice', 'dominion', 'dominion', 'dominion', 'sacrifice'];
  // compassion 4, sacrifice 2+2=4, dominion 3 -> sacrifice
  assert.equal(planEnding(mixedHistory(axes)).endingId, 'ending_salt_sacrifice');
  const axes2 = ['compassion', 'compassion', 'compassion', 'compassion', 'compassion',
    'dominion', 'dominion', 'dominion', 'sacrifice', 'dominion'];
  // compassion 5, dominion 3+2=5, sacrifice 1 -> compassion (지배는 엄격 우세 필요)
  assert.equal(planEnding(mixedHistory(axes2)).endingId, 'ending_seal_dawn');
});
t('ending incomplete rejected', () => {
  const s = stateUpTo(9, 'compassion', { records: [CANONICAL_FINAL_RECORD] });
  const r = planEnding(s);
  assert.equal(r.ok, false); assert.equal(r.code, 'FINALE_INCOMPLETE');
});
t('ending without canonical record rejected', () => {
  const r = planEnding(fullState('compassion', { records: [] }));
  assert.equal(r.ok, false); assert.equal(r.code, 'FINAL_RECORD_MISSING');
  assert.equal(r.grantsRecord, null);
});
t('ending alias record rejected', () => {
  for (const alias of ['boss_defeat:abyss-avatar', 'abyss_avatar_defeated', 'boss_defeat:abyss_avatar:hard']) {
    assert.equal(planEnding(fullState('compassion', { records: [alias] })).ok, false, alias);
  }
});
t('ending duplicate idempotent reward zero', () => {
  const s = fullState('compassion');
  s.receipts = [...s.receipts, ENDING_RECEIPT_PREFIX + 'ending_seal_dawn'];
  const r = planEnding(s);
  assert.equal(r.ok, true); assert.equal(r.status, 'already_recorded');
  assert.deepEqual(r.reward, { gold: 0, exp: 0 });
});
t('ending conflicting receipt rejected', () => {
  const s = fullState('compassion');
  s.receipts = [...s.receipts, ENDING_RECEIPT_PREFIX + 'ending_abyss_throne'];
  const r = planEnding(s);
  assert.equal(r.ok, false); assert.equal(r.code, 'ENDING_CONFLICT');
});
t('ending external receiptId / endingId injection rejected', () => {
  const s = fullState('compassion'); s.receiptId = 'x';
  assert.equal(planEnding(s).code, 'EXTERNAL_RECEIPT_ID_REJECTED');
  const s2 = fullState('compassion'); s2.endingId = 'ending_abyss_throne';
  assert.equal(planEnding(s2).ok, false);
});
t('ending ledger full and overflow precheck', () => {
  const full = Array.from({ length: LEDGER_LIMIT }, (_, i) => 'other:' + i);
  assert.equal(planEnding(fullState('compassion', { ledger: full })).code, 'LEDGER_FULL');
  assert.equal(planEnding(fullState('compassion', {
    balances: { gold: Number.MAX_SAFE_INTEGER, exp: 0 },
  })).code, 'BALANCE_OVERFLOW');
  assert.equal(planEnding(fullState('compassion', {
    balances: { gold: 1e250, exp: 0 },
  })).ok, false);
});
t('ending other system receipt ignored, forged rejected', () => {
  const s = fullState('dominion');
  s.receipts = [...s.receipts, 'act2:ending:whatever', 'shop:purchase:3'];
  assert.equal(planEnding(s).ok, true);
  const s2 = fullState('dominion');
  s2.receipts = [...s2.receipts, 'ending_abyss_throne'];
  assert.equal(planEnding(s2).ok, false);
});
t('ending input not mutated and deterministic', () => {
  const s = fullState('sacrifice');
  const snapshot = JSON.stringify(s);
  const a = planEnding(s); const b = planEnding(fullState('sacrifice'));
  assert.equal(JSON.stringify(s), snapshot);
  assert.deepEqual(a, b);
  assert.deepEqual(a.nextRecords, [CANONICAL_FINAL_RECORD]);
});

// --- validateProgress / score ---
t('validateProgress ok and polluted', () => {
  const s = stateUpTo(3, 'dominion');
  const v = validateProgress({
    completedChapterIds: s.completedChapterIds, choiceHistory: s.choiceHistory,
    receipts: s.receipts, records: s.records,
  });
  assert.equal(v.ok, true); assert.equal(v.completedCount, 3);
  assert.equal(v.nextChapterId, 'act3_ch04'); assert.equal(v.scores.dominion, 3);
  assert.equal(validateProgress(null).ok, false);
  assert.equal(validateProgress([]).ok, false);
  assert.equal(validateProgress('x').ok, false);
});
t('scoreChoiceHistory polluted', () => {
  assert.equal(scoreChoiceHistory('x').ok, false);
  const sparse = []; sparse[1] = { chapterId: 'act3_ch02', choiceId: 'x' };
  assert.equal(scoreChoiceHistory(sparse).ok, false);
  assert.equal(scoreChoiceHistory([{ chapterId: 'constructor', choiceId: 'x' }]).ok, false);
});
t('non-object inputs fail closed', () => {
  for (const bad of [null, undefined, 42, 'x', [], () => {}]) {
    assert.equal(planChapterComplete(bad).ok, false);
    assert.equal(planEnding(bad).ok, false);
  }
});
t('missing fields fail closed', () => {
  const input = completeInput(1, 'compassion'); delete input.ledger;
  assert.equal(planChapterComplete(input).ok, false);
  const s = fullState('compassion'); delete s.balances;
  assert.equal(planEnding(s).ok, false);
});

console.log(`MMM2 QA ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
