// GGG3 QA — 카타콤 제단 봉인 퍼즐 4종 순수 로직 단위 테스트
import {
  CATACOMB_PUZZLES,
  PUZZLE_IDS,
  VERIFICATION_LEVELS,
  completionRecordFor,
  rewardReceiptFor,
  validateCatalog,
  validatePuzzle,
  getPuzzle,
  listPuzzles,
  planAttempt,
  planHint,
  planAltarSeal,
  planSolveReward,
} from '../src/act1_catacomb_puzzles_v48.js';

let pass = 0;
let fail = 0;
function check(name, condition) {
  if (condition) { pass += 1; } else { fail += 1; console.error('FAIL:', name); }
}
const seq = (...ids) => ids.map((targetId) => ({ targetId }));
const timed = (pairs) => pairs.map(([targetId, atMs]) => ({ targetId, atMs }));
const ALL_RECORDS = PUZZLE_IDS.map((id) => completionRecordFor(id));

// 카탈로그
check('catalog valid', validateCatalog().ok === true);
check('catalog 4 puzzles floors 2,2,3,3',
  CATACOMB_PUZZLES.length === 4
  && JSON.stringify(CATACOMB_PUZZLES.map((p) => p.floor)) === '[2,2,3,3]');
check('verification levels separate integration/device',
  VERIFICATION_LEVELS.integration.includes('unverified')
  && VERIFICATION_LEVELS.device.includes('unverified'));
check('listPuzzles copies', (() => {
  const list = listPuzzles();
  list[0].reward.silver = 99999;
  return getPuzzle('torch_order').reward.silver === 80;
})());
check('getPuzzle unknown/prototype', getPuzzle('constructor') === null && getPuzzle('nope') === null);
check('record/receipt helpers',
  completionRecordFor('torch_order') === 'catacomb_puzzle:torch_order'
  && rewardReceiptFor('curse_dispel') === 'catacomb_puzzle_reward:curse_dispel'
  && completionRecordFor('__proto__') === null);

// 횃불 순서
const torchSolve = seq('ash_torch', 'blood_torch', 'goddess_torch', 'abyss_torch');
const torch = planAttempt({ puzzleId: 'torch_order', inputs: torchSolve });
check('torch solved', torch.ok && torch.solved && torch.mistakes === 0 && torch.progress === 4);
check('torch candidate only, no record minted',
  torch.completionRecordCandidate === 'catacomb_puzzle:torch_order'
  && torch.grantsRecord === null && torch.requiresMainVerification === true);
check('torch wrong resets with mistake', (() => {
  const r = planAttempt({ puzzleId: 'torch_order', inputs: seq('ash_torch', 'abyss_torch') });
  return r.ok && !r.solved && r.progress === 0 && r.mistakes === 1 && r.nextTargetId === 'ash_torch';
})());
check('torch wrong-then-first restarts at 1', (() => {
  const r = planAttempt({
    puzzleId: 'torch_order',
    inputs: seq('ash_torch', 'blood_torch', 'ash_torch', 'blood_torch', 'goddess_torch', 'abyss_torch'),
  });
  return r.solved && r.mistakes === 1;
})());
check('solved latch ignores extra inputs', (() => {
  const r = planAttempt({ puzzleId: 'torch_order', inputs: [...torchSolve, ...seq('ash_torch')] });
  return r.solved && r.ignoredAfterSolve === 1 && r.mistakes === 0;
})());
check('empty inputs not solved', (() => {
  const r = planAttempt({ puzzleId: 'torch_order', inputs: [] });
  return r.ok && !r.solved && r.progress === 0;
})());

// 잠금 체인
check('lever locked without torch record', (() => {
  const r = planAttempt({ puzzleId: 'lever_triad', inputs: seq('rusted_lever', 'silver_lever') });
  return !r.ok && r.reason === 'locked' && r.missingRecords.length === 1;
})());
check('alias record does not unlock', (() => {
  const r = planAttempt({
    puzzleId: 'lever_triad',
    inputs: seq('rusted_lever', 'silver_lever'),
    records: ['catacomb_puzzle:azgorath'],
  });
  return !r.ok && r.reason === 'locked';
})());

// 레버
check('lever solution rusted+silver', (() => {
  const r = planAttempt({
    puzzleId: 'lever_triad',
    inputs: seq('rusted_lever', 'silver_lever'),
    records: ['catacomb_puzzle:torch_order'],
  });
  return r.ok && r.solved && r.moves === 2
    && JSON.stringify(r.leverState) === '[true,true,true]';
})());
check('lever single pull not solved', (() => {
  const r = planAttempt({
    puzzleId: 'lever_triad',
    inputs: seq('blood_lever'),
    records: ['catacomb_puzzle:torch_order'],
  });
  return r.ok && !r.solved && JSON.stringify(r.leverState) === '[true,false,true]';
})());
check('lever latch after solve', (() => {
  const r = planAttempt({
    puzzleId: 'lever_triad',
    inputs: seq('rusted_lever', 'silver_lever', 'blood_lever'),
    records: ['catacomb_puzzle:torch_order'],
  });
  return r.solved && r.ignoredAfterSolve === 1;
})());

// 석판 문양
const glyphRecords = ['catacomb_puzzle:lever_triad'];
check('glyph solved', planAttempt({
  puzzleId: 'glyph_tablet',
  inputs: seq('salt_glyph', 'chalice_glyph', 'moon_glyph', 'eye_glyph'),
  records: glyphRecords,
}).solved === true);
check('glyph decoy glyph resets', (() => {
  const r = planAttempt({
    puzzleId: 'glyph_tablet',
    inputs: seq('salt_glyph', 'sword_glyph'),
    records: glyphRecords,
  });
  return !r.solved && r.mistakes === 1 && r.progress === 0;
})());

// 저주 해제 (타이밍)
const curseRecords = ['catacomb_puzzle:glyph_tablet'];
const curseSolve = timed([
  ['scatter_salt', 0], ['ring_bell', 800], ['pour_water', 3300], ['speak_name', 4300],
]);
check('curse solved at gap boundaries 800/2500', planAttempt({
  puzzleId: 'curse_dispel', inputs: curseSolve, records: curseRecords,
}).solved === true);
check('curse too fast rejected', (() => {
  const r = planAttempt({
    puzzleId: 'curse_dispel',
    inputs: timed([['scatter_salt', 0], ['ring_bell', 799]]),
    records: curseRecords,
  });
  return r.ok && !r.solved && r.mistakes === 1 && r.progress === 0;
})());
check('curse too slow rejected', (() => {
  const r = planAttempt({
    puzzleId: 'curse_dispel',
    inputs: timed([['scatter_salt', 0], ['ring_bell', 2501]]),
    records: curseRecords,
  });
  return r.ok && !r.solved && r.mistakes === 1;
})());
check('curse retry after timing mistake can solve', (() => {
  const r = planAttempt({
    puzzleId: 'curse_dispel',
    inputs: timed([
      ['scatter_salt', 0], ['ring_bell', 100],
      ['scatter_salt', 1000], ['ring_bell', 2000], ['pour_water', 3000], ['speak_name', 4000],
    ]),
    records: curseRecords,
  });
  return r.solved && r.mistakes === 1;
})());
check('curse missing atMs invalid', planAttempt({
  puzzleId: 'curse_dispel', inputs: seq('scatter_salt'), records: curseRecords,
}).ok === false);
check('non-monotonic atMs invalid', planAttempt({
  puzzleId: 'curse_dispel',
  inputs: timed([['scatter_salt', 1000], ['ring_bell', 500]]),
  records: curseRecords,
}).ok === false);
check('huge atMs invalid', planAttempt({
  puzzleId: 'curse_dispel',
  inputs: timed([['scatter_salt', Number.MAX_VALUE]]),
  records: curseRecords,
}).ok === false);

// 힌트
check('hint level0 clue only', (() => {
  const r = planHint({ puzzleId: 'torch_order', inputs: [], hintLevel: 0 });
  return r.ok && r.clueKo.length > 0 && r.nextTargetId === null && r.remainingTargetIds.length === 0;
})());
check('hint level1 next target only', (() => {
  const r = planHint({ puzzleId: 'torch_order', inputs: seq('ash_torch'), hintLevel: 1 });
  return r.ok && r.nextTargetId === 'blood_torch' && r.nextTargetNameKo === '핏빛 횃불'
    && r.remainingTargetIds.length === 0;
})());
check('hint level2 remaining sequence', (() => {
  const r = planHint({ puzzleId: 'torch_order', inputs: seq('ash_torch'), hintLevel: 2 });
  return r.ok && JSON.stringify(r.remainingTargetIds)
    === '["blood_torch","goddess_torch","abyss_torch"]';
})());
check('hint lever solution from current state', (() => {
  const r = planHint({
    puzzleId: 'lever_triad',
    inputs: seq('blood_lever'),
    records: ['catacomb_puzzle:torch_order'],
    hintLevel: 2,
  });
  return r.ok && r.remainingTargetIds.length > 0;
})());
check('hint invalid level', planHint({
  puzzleId: 'torch_order', inputs: [], hintLevel: 3,
}).ok === false);
check('hint locked', planHint({
  puzzleId: 'glyph_tablet', inputs: [], hintLevel: 1,
}).reason === 'locked');

// 제단 봉인
check('altar opens with all 4 records', (() => {
  const r = planAltarSeal({ records: [...ALL_RECORDS, 'boss_defeat:blood_lord'] });
  return r.ok && r.open && r.missingRecords.length === 0 && r.grantsRecord === null;
})());
check('altar missing one stays closed', (() => {
  const r = planAltarSeal({ records: ALL_RECORDS.slice(0, 3) });
  return r.ok && !r.open && r.missingRecords.length === 1;
})());
check('altar duplicate records count once', (() => {
  const r = planAltarSeal({ records: [ALL_RECORDS[0], ALL_RECORDS[0], ALL_RECORDS[0], ALL_RECORDS[0]] });
  return r.ok && !r.open && r.missingRecords.length === 3;
})());
check('altar invalid records', planAltarSeal({ records: [42] }).ok === false);

// 보상
const rewardBase = {
  puzzleId: 'torch_order',
  records: ['catacomb_puzzle:torch_order'],
  receipts: ['act1_quest:gate'],
  wallet: { silver: 100, xp: 50 },
};
check('reward pays once with fixed receipt, foreign receipt ignored', (() => {
  const r = planSolveReward(rewardBase);
  return r.ok && !r.duplicate && r.silver === 80 && r.xp === 40
    && r.receiptId === 'catacomb_puzzle_reward:torch_order'
    && r.nextWallet.silver === 180 && r.nextWallet.xp === 90
    && r.nextReceipts.length === 2 && r.atomicSave.rewardAndReceiptSameSave === true;
})());
check('reward duplicate pays 0', (() => {
  const r = planSolveReward({
    ...rewardBase,
    receipts: ['catacomb_puzzle_reward:torch_order'],
  });
  return r.ok && r.duplicate && r.silver === 0 && r.nextWallet.silver === 100;
})());
check('reward without completion record pays 0', (() => {
  const r = planSolveReward({ ...rewardBase, records: [] });
  return !r.ok && r.reason === 'completion-record-missing' && r.silver === 0;
})());
check('reward forged own-namespace receipt rejected', (() => {
  const r = planSolveReward({ ...rewardBase, receipts: ['catacomb_puzzle_reward:fake'] });
  return !r.ok && r.reason === 'receipt-forged' && r.silver === 0;
})());
check('reward external receiptId injection rejected', planSolveReward({
  ...rewardBase, receiptId: 'catacomb_puzzle_reward:other',
}).ok === false);
check('reward ledger capacity precheck', (() => {
  const receipts = Array.from({ length: 1000 }, (_, i) => 'other:' + i);
  const r = planSolveReward({ ...rewardBase, receipts });
  return !r.ok && r.reason === 'save-capacity' && r.silver === 0;
})());
check('reward safe-integer overflow precheck', (() => {
  const r = planSolveReward({
    ...rewardBase, wallet: { silver: Number.MAX_SAFE_INTEGER, xp: 0 },
  });
  return !r.ok && r.reason === 'save-capacity';
})());
check('reward huge wallet invalid', planSolveReward({
  ...rewardBase, wallet: { silver: 1e250, xp: 0 },
}).ok === false);

// 오염 입력 fail-closed
check('unknown target invalid', planAttempt({
  puzzleId: 'torch_order', inputs: seq('constructor'),
}).ok === false);
check('unknown puzzle invalid', planAttempt({
  puzzleId: '__proto__', inputs: [],
}).ok === false);
check('extra input key invalid', planAttempt({
  puzzleId: 'torch_order', inputs: [{ targetId: 'ash_torch', cheat: true }],
}).ok === false);
check('too many inputs invalid', planAttempt({
  puzzleId: 'torch_order',
  inputs: Array.from({ length: 65 }, () => ({ targetId: 'ash_torch' })),
}).ok === false);
check('sparse inputs invalid', (() => {
  const inputs = [];
  inputs[1] = { targetId: 'ash_torch' };
  return planAttempt({ puzzleId: 'torch_order', inputs }).ok === false;
})());
check('sparse records invalid', (() => {
  const records = [];
  records[1] = 'catacomb_puzzle:torch_order';
  return planAltarSeal({ records }).ok === false;
})());
check('throwing getter not executed (top-level)', (() => {
  let calls = 0;
  const input = { inputs: [] };
  Object.defineProperty(input, 'puzzleId', {
    enumerable: true,
    get() { calls += 1; throw new Error('boom'); },
  });
  const r = planAttempt(input);
  return r.ok === false && calls === 0;
})());
check('throwing getter not executed (nested, non-enumerable)', (() => {
  let calls = 0;
  const entry = { targetId: 'ash_torch' };
  Object.defineProperty(entry, 'atMs', {
    enumerable: false,
    get() { calls += 1; throw new Error('boom'); },
  });
  const r = planAttempt({ puzzleId: 'torch_order', inputs: [entry] });
  return r.ok === false && calls === 0;
})());
check('frozen inputs not mutated', (() => {
  const inputs = Object.freeze(torchSolve.map((e) => Object.freeze({ ...e })));
  const r = planAttempt({ puzzleId: 'torch_order', inputs });
  return r.solved && inputs.length === 4;
})());

// 카탈로그 변조
check('tampered huge reward invalid', (() => {
  const catalog = listPuzzles();
  catalog[0].reward.silver = 1e250;
  return validateCatalog(catalog).ok === false;
})());
check('tampered duplicate sequence invalid', (() => {
  const catalog = listPuzzles();
  catalog[0].sequence = ['ash_torch', 'ash_torch', 'blood_torch', 'abyss_torch'];
  return validateCatalog(catalog).ok === false;
})());
check('tampered english label invalid', (() => {
  const catalog = listPuzzles();
  catalog[1].nameKo = 'Lever Seal';
  return validateCatalog(catalog).ok === false;
})());
check('tampered unsolvable lever invalid', (() => {
  const catalog = listPuzzles();
  // 녹슨/피 레버가 같은 쌍만 토글하고 은빛은 자기 자신만 토글하면
  // 초기 [꺼짐,켜짐,꺼짐]에서 전부 켜짐에 도달할 수 없다
  catalog[1].links = [
    ['rusted_lever', 'blood_lever'],
    ['rusted_lever', 'blood_lever'],
    ['silver_lever'],
  ];
  return validateCatalog(catalog).ok === false
    || validatePuzzle(catalog[1]).ok === false;
})());
check('validatePuzzle canonical ok', validatePuzzle(getPuzzle('curse_dispel')).ok === true);
check('validatePuzzle getter not executed', (() => {
  let calls = 0;
  const puzzle = getPuzzle('torch_order');
  Object.defineProperty(puzzle, 'reward', {
    enumerable: true,
    get() { calls += 1; throw new Error('boom'); },
  });
  const r = validatePuzzle(puzzle);
  return r.ok === false && calls === 0;
})());

console.log(`GGG3 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
