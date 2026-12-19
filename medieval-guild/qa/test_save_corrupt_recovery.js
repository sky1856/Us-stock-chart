// DD2 세이브 손상/TITLE 안전 복구 정책 테스트
// 실행: node qa/test_save_corrupt_recovery.js (medieval-guild/ 에서, ESM)
// 핵심: 명시적 새 게임 확인 전에는 어떤 입력에서도 삭제/덮어쓰기 허용이
// 나오지 않는다. 본편 11fae7c 실행 경로와 중복이 아닌 순수 판정만 검증.
import { readFileSync } from 'node:fs';
import {
  PLAYABLE_PHASES, SLOT_CLASSIFICATIONS, RECOVERY_STATUSES, CHOICE_IDS,
  classifySaveSlot, decideSaveRecovery, resolveUserChoice,
} from '../src/save_corrupt_recovery.js';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const deepFreeze = o => {
  if (o && typeof o === 'object') {
    Object.values(o).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
};
const raw = (phase, extra = {}) => JSON.stringify({ v: 1, phase, gold: 42, ...extra });
const good = raw('HUB');
const goodBackup = raw('MARKET', { gold: 7 });
const title = raw('TITLE');
const corrupt = '{"v":1,"phase":"HUB",'; // 잘린 JSON
const noDelete = d => d.preservation.clearAllowed === false
  && d.preservation.deleteAllowed === false
  && d.preservation.overwritePrimary === false
  && d.preservation.overwriteBackup === false
  && d.preservation.preservePrimary === true
  && d.preservation.preserveBackup === true;
const choiceOf = (d, id) => d.choices.find(c => c.id === id);

// 소스 가드: 저장소·화면·난수 직접 접근 없음
{
  const src = readFileSync(new URL('../src/save_corrupt_recovery.js', import.meta.url), 'utf8');
  check('no storage/screen/random access in source',
    !src.includes('local' + 'Storage') && !src.includes('session' + 'Storage')
    && !src.includes('document' + '.') && !src.includes('window' + '.')
    && !src.includes('Math' + '.random') && !src.includes('Date' + '.now'));
}
check('frozen constant lists',
  eq(PLAYABLE_PHASES, ['HUB', 'MARKET', 'ROUTE', 'TRANSIT', 'SETTLE', 'COMBAT', 'DUNGEON', 'ENDING'])
  && SLOT_CLASSIFICATIONS.includes('TITLE') && RECOVERY_STATUSES.includes('NEEDS_USER_CHOICE')
  && CHOICE_IDS.includes('NEW_GAME') && Object.isFrozen(PLAYABLE_PHASES));

// ── 슬롯 분류 ─────────────────────────────────────────────────────
check('classify playable / title / missing / empty',
  classifySaveSlot(good).classification === 'PLAYABLE'
  && classifySaveSlot(title).classification === 'TITLE'
  && classifySaveSlot(null).classification === 'MISSING'
  && classifySaveSlot(undefined).classification === 'MISSING'
  && classifySaveSlot('').classification === 'EMPTY'
  && classifySaveSlot('   ').classification === 'EMPTY');
check('classify corrupt variants',
  classifySaveSlot(corrupt).classification === 'CORRUPT'
  && classifySaveSlot('not json').classification === 'CORRUPT'
  && classifySaveSlot('42').classification === 'CORRUPT'
  && classifySaveSlot('"HUB"').classification === 'CORRUPT'
  && classifySaveSlot('[1,2]').classification === 'CORRUPT'
  && classifySaveSlot('null').classification === 'CORRUPT'
  && classifySaveSlot('true').classification === 'CORRUPT');
check('classify version / phase variants (no normalization)',
  classifySaveSlot(JSON.stringify({ v: 2, phase: 'HUB' })).classification === 'UNSUPPORTED_VERSION'
  && classifySaveSlot(JSON.stringify({ v: '1', phase: 'HUB' })).classification === 'UNSUPPORTED_VERSION'
  && classifySaveSlot(JSON.stringify({ phase: 'HUB' })).classification === 'UNSUPPORTED_VERSION'
  && classifySaveSlot(raw('hub')).classification === 'NON_PLAYABLE_PHASE'
  && classifySaveSlot(raw('TITLE ')).classification === 'NON_PLAYABLE_PHASE'
  && classifySaveSlot(raw('CHARSELECT')).classification === 'NON_PLAYABLE_PHASE'
  && classifySaveSlot(JSON.stringify({ v: 1 })).classification === 'CORRUPT'
  && classifySaveSlot(JSON.stringify({ v: 1, phase: 3 })).classification === 'CORRUPT');
check('classify descriptor / object state / invalid types, never throws',
  classifySaveSlot({ raw: good }).classification === 'PLAYABLE'
  && classifySaveSlot({ readError: true }).classification === 'READ_ERROR'
  && classifySaveSlot({ raw: good, readError: true }).classification === 'READ_ERROR'
  && classifySaveSlot({ v: 1, phase: 'HUB' }).classification === 'PLAYABLE'
  && classifySaveSlot(42).classification === 'INVALID_INPUT'
  && classifySaveSlot(true).classification === 'INVALID_INPUT'
  && classifySaveSlot([good]).classification === 'INVALID_INPUT'
  && classifySaveSlot(() => {}).classification === 'INVALID_INPUT');
{
  const circular = { v: 1, phase: 'HUB' };
  circular.self = circular;
  check('circular object state -> CORRUPT, no throw',
    classifySaveSlot(circular).classification === 'CORRUPT');
}

// ── ① 손상 원본 + 정상 백업 → 백업 복원 + 배너 ───────────────────
{
  const d = decideSaveRecovery({ primaryRaw: corrupt, backupRaw: goodBackup });
  check('corrupt primary + good backup -> RESTORE_BACKUP with backup state',
    d.status === 'RESTORE_BACKUP' && d.reason === 'PRIMARY_CORRUPT'
    && d.source === 'backup' && d.state.gold === 7 && d.state.phase === 'MARKET'
    && d.canContinue === true);
  check('restore banner data present (warning, dismissible, korean copy)',
    d.banner && d.banner.kind === 'save_recovered_from_backup'
    && d.banner.severity === 'warning' && d.banner.dismissible === true
    && d.banner.title.length > 0 && d.banner.message.includes('백업'));
  check('restore preserves both slots, no delete/overwrite', noDelete(d)
    && d.mustPreserveSaves === true && d.canStartNewGame === false);
  check('restore choices: backup recommended, new game gated',
    choiceOf(d, 'RESTORE_BACKUP').recommended === true
    && choiceOf(d, 'NEW_GAME').enabled === false
    && choiceOf(d, 'NEW_GAME').requiresExplicitConfirmation === true);
}
for (const [name, primaryRaw, reason] of [
  ['version mismatch', JSON.stringify({ v: 2, phase: 'HUB' }), 'PRIMARY_UNSUPPORTED_VERSION'],
  ['unknown phase', raw('CHARSELECT'), 'PRIMARY_NON_PLAYABLE'],
  ['missing', null, 'PRIMARY_MISSING'],
  ['empty', '', 'PRIMARY_EMPTY'],
]) {
  const d = decideSaveRecovery({ primaryRaw, backupRaw: goodBackup });
  check(`unplayable primary (${name}) + good backup -> RESTORE_BACKUP ${reason}`,
    d.status === 'RESTORE_BACKUP' && d.reason === reason && noDelete(d));
}
{
  const d = decideSaveRecovery({ primaryReadError: true, backupRaw: goodBackup });
  check('primary read error + good backup -> RESTORE_BACKUP PRIMARY_READ_ERROR',
    d.status === 'RESTORE_BACKUP' && d.reason === 'PRIMARY_READ_ERROR' && noDelete(d));
}

// ── ② TITLE 원본 + 정상 백업 → 백업 우선 복원 ────────────────────
{
  const d = decideSaveRecovery({ primaryRaw: title, backupRaw: goodBackup });
  check('TITLE primary + good backup -> RESTORE_BACKUP PRIMARY_TITLE',
    d.status === 'RESTORE_BACKUP' && d.reason === 'PRIMARY_TITLE'
    && d.source === 'backup' && d.state.gold === 7 && noDelete(d));
  check('TITLE restore banner is info with choices incl. gated new game',
    d.banner.severity === 'info'
    && choiceOf(d, 'RESTORE_BACKUP').recommended === true
    && choiceOf(d, 'KEEP_PRESERVED').enabled === true
    && choiceOf(d, 'NEW_GAME').enabled === false);
}
for (const [name, backupRaw] of [['missing', null], ['corrupt', corrupt], ['title', title], ['empty', '']]) {
  const d = decideSaveRecovery({ primaryRaw: title, backupRaw });
  check(`TITLE primary + ${name} backup -> NEEDS_USER_CHOICE, preserved`,
    d.status === 'NEEDS_USER_CHOICE' && d.state === null && noDelete(d)
    && d.requiresExplicitNewGameConfirmation === true);
}

// ── ③ 둘 다 실패 → NEEDS_USER_CHOICE, 절대 덮어쓰지 않음 ─────────
for (const [name, input] of [
  ['both corrupt', { primaryRaw: corrupt, backupRaw: 'xx' }],
  ['corrupt + title', { primaryRaw: corrupt, backupRaw: title }],
  ['missing + corrupt', { primaryRaw: null, backupRaw: corrupt }],
  ['corrupt + missing', { primaryRaw: corrupt, backupRaw: null }],
  ['both read error', { primaryReadError: true, backupReadError: true }],
  ['read error + corrupt', { primaryReadError: true, backupRaw: corrupt }],
  ['missing + read error', { primaryRaw: null, backupReadError: true }],
  ['both version mismatch', {
    primaryRaw: JSON.stringify({ v: 9, phase: 'HUB' }),
    backupRaw: JSON.stringify({ v: 9, phase: 'HUB' }),
  }],
]) {
  const d = decideSaveRecovery(input);
  check(`both fail (${name}) -> NEEDS_USER_CHOICE, no delete, gated new game`,
    d.status === 'NEEDS_USER_CHOICE' && d.state === null && noDelete(d)
    && d.canContinue === false && d.canStartNewGame === false
    && choiceOf(d, 'NEW_GAME').enabled === false
    && choiceOf(d, 'KEEP_PRESERVED').recommended === true
    && d.banner && d.banner.severity === 'warning');
}

// ── 정상 원본 / 세이브 없음 ───────────────────────────────────────
for (const phase of PLAYABLE_PHASES) {
  const d = decideSaveRecovery({ primaryRaw: raw(phase), backupRaw: corrupt });
  check(`playable primary ${phase} (corrupt backup) -> USE_PRIMARY`,
    d.status === 'USE_PRIMARY' && d.source === 'primary'
    && d.state.phase === phase && d.banner === null && noDelete(d));
}
check('playable primary + title/missing backup -> USE_PRIMARY',
  decideSaveRecovery({ primaryRaw: good, backupRaw: title }).status === 'USE_PRIMARY'
  && decideSaveRecovery({ primaryRaw: good, backupRaw: null }).status === 'USE_PRIMARY');
{
  const d = decideSaveRecovery({ primaryRaw: null, backupRaw: null });
  check('both missing -> NO_SAVE, new game allowed, still no delete descriptor',
    d.status === 'NO_SAVE' && d.canStartNewGame === true && d.state === null
    && d.preservation.clearAllowed === false && d.mustPreserveSaves === false
    && choiceOf(d, 'NEW_GAME').enabled === true);
  check('both empty -> NO_SAVE',
    decideSaveRecovery({ primaryRaw: '', backupRaw: ' ' }).status === 'NO_SAVE');
  check('empty input object -> NO_SAVE',
    decideSaveRecovery({}).status === 'NO_SAVE');
}

// ── 명시적 새 게임 확인 게이트 ────────────────────────────────────
{
  const bothBad = { primaryRaw: corrupt, backupRaw: corrupt };
  const d = resolveUserChoice(bothBad, 'NEW_GAME', { explicitNewGameConfirmed: true });
  check('new game choice + explicit true -> ALLOW_NEW_GAME, clear allowed (descriptor only)',
    d.status === 'ALLOW_NEW_GAME' && d.preservation.clearAllowed === true
    && d.preservation.deleteAllowed === true && d.canStartNewGame === true
    && d.state === null);
  check('confirmation flag alone (no new game choice) does NOT allow delete',
    (() => {
      const x = decideSaveRecovery({ ...bothBad, explicitNewGameConfirmed: true });
      return x.status === 'NEEDS_USER_CHOICE' && noDelete(x)
        && choiceOf(x, 'NEW_GAME').enabled === true;
    })());
  for (const fake of ['true', 1, {}, [], 'yes']) {
    const x = resolveUserChoice(bothBad, 'NEW_GAME', { explicitNewGameConfirmed: fake });
    check(`truthy non-true confirmation ${JSON.stringify(fake)} rejected`,
      x.status === 'NEEDS_USER_CHOICE' && x.reason === 'NEW_GAME_NOT_CONFIRMED' && noDelete(x));
  }
  const unconfirmed = resolveUserChoice(
    { primaryRaw: good, backupRaw: goodBackup }, 'NEW_GAME');
  check('unconfirmed new game even with playable primary -> NEEDS_USER_CHOICE',
    unconfirmed.status === 'NEEDS_USER_CHOICE'
    && unconfirmed.reason === 'NEW_GAME_NOT_CONFIRMED' && noDelete(unconfirmed)
    && choiceOf(unconfirmed, 'USE_PRIMARY').recommended === true);
  const confirmedPlayable = resolveUserChoice(
    { primaryRaw: good, backupRaw: goodBackup }, 'NEW_GAME',
    { explicitNewGameConfirmed: true });
  check('confirmed new game with playable primary -> ALLOW_NEW_GAME',
    confirmedPlayable.status === 'ALLOW_NEW_GAME');
}

// ── 사용자 선택 해석 ──────────────────────────────────────────────
check('choice RESTORE_BACKUP beats leftover confirmation flag',
  resolveUserChoice({ primaryRaw: corrupt, backupRaw: goodBackup },
    'RESTORE_BACKUP', { explicitNewGameConfirmed: true }).status === 'RESTORE_BACKUP');
check('choice KEEP_PRESERVED / RETRY_READ preserve even when confirmed',
  (() => {
    const a = resolveUserChoice({ primaryRaw: corrupt, backupRaw: corrupt },
      'KEEP_PRESERVED', { explicitNewGameConfirmed: true });
    const b = resolveUserChoice({ primaryRaw: corrupt, backupRaw: corrupt }, 'RETRY_READ');
    return a.status === 'KEEP_PRESERVED' && noDelete(a)
      && b.status === 'KEEP_PRESERVED' && b.reason === 'USER_RETRY_READ' && noDelete(b);
  })());
check('choice RESTORE_BACKUP with corrupt backup -> NEEDS_USER_CHOICE',
  (() => {
    const d = resolveUserChoice({ primaryRaw: good, backupRaw: corrupt }, 'RESTORE_BACKUP');
    return d.status === 'NEEDS_USER_CHOICE' && d.reason === 'CHOICE_UNAVAILABLE' && noDelete(d);
  })());
check('choice USE_PRIMARY with corrupt primary offers backup, preserves',
  (() => {
    const d = resolveUserChoice({ primaryRaw: corrupt, backupRaw: goodBackup }, 'USE_PRIMARY');
    return d.status === 'NEEDS_USER_CHOICE' && d.reason === 'CHOICE_UNAVAILABLE'
      && choiceOf(d, 'RESTORE_BACKUP').recommended === true && noDelete(d);
  })());
check('unknown choice falls back to safe default decision',
  decideSaveRecovery({ primaryRaw: corrupt, backupRaw: corrupt, userChoice: 'DELETE_ALL' })
    .status === 'NEEDS_USER_CHOICE'
  && decideSaveRecovery({ primaryRaw: good, backupRaw: null, userChoice: 42 })
    .status === 'USE_PRIMARY');

// ── 잘못된 입력 ───────────────────────────────────────────────────
for (const [name, input] of [['null', null], ['undefined', undefined],
  ['array', []], ['string', 'x'], ['number', 3]]) {
  const d = decideSaveRecovery(input);
  check(`invalid input (${name}) -> NEEDS_USER_CHOICE preserved, no throw`,
    d.status === 'NEEDS_USER_CHOICE' && d.reason === 'INVALID_INPUT' && noDelete(d));
}
check('invalid slot types with good backup -> restore, preserved',
  decideSaveRecovery({ primary: 42, backupRaw: goodBackup }).status === 'RESTORE_BACKUP'
  && decideSaveRecovery({ primary: [good], backup: { v: 1, phase: 'HUB', gold: 1 } })
    .status === 'RESTORE_BACKUP');
check('aliases primary/backup and descriptor slots work',
  decideSaveRecovery({ primary: corrupt, backup: { raw: goodBackup } }).status === 'RESTORE_BACKUP'
  && decideSaveRecovery({ primary: { readError: true }, backup: goodBackup })
    .reason === 'PRIMARY_READ_ERROR');

// ── 멱등·불변 ─────────────────────────────────────────────────────
{
  const input = deepFreeze({ primaryRaw: corrupt, backupRaw: goodBackup });
  const a = decideSaveRecovery(input);
  const b = decideSaveRecovery(input);
  check('idempotent: same frozen input -> deep-equal decisions', eq(a, b));
  a.state.gold = 999;
  a.choices.length = 0;
  const c = decideSaveRecovery(input);
  check('mutating returned decision does not affect next call',
    c.state.gold === 7 && c.choices.length > 0 && eq(c, b));
  check('decisionKey deterministic and distinguishes corrupt vs title',
    b.decisionKey === c.decisionKey
    && decideSaveRecovery({ primaryRaw: title, backupRaw: goodBackup }).decisionKey
      !== b.decisionKey
    && !b.decisionKey.includes('gold'));
}
{
  const stateObj = { v: 1, phase: 'HUB', gold: 5, nested: { x: 1 } };
  const d = decideSaveRecovery({ primary: stateObj, backupRaw: null });
  d.state.nested.x = 99;
  check('object state input cloned, input not mutated',
    stateObj.nested.x === 1 && d.status === 'USE_PRIMARY');
}
{
  const input = { primaryRaw: corrupt, backupRaw: corrupt };
  const before = JSON.stringify(input);
  resolveUserChoice(input, 'NEW_GAME', { explicitNewGameConfirmed: true });
  check('resolveUserChoice does not mutate input', JSON.stringify(input) === before);
}

console.log(`\ntest_save_corrupt_recovery: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
