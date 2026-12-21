// GGG3 — 1막 카타콤 2~3층 제단 봉인 퍼즐 4종 순수 로직 (v4.8)
// 횃불 점화 순서 · 삼중 레버 · 석판 문양 · 저주 해제 의식.
// DOM/Math.random 없음. 입력은 descriptor 스냅샷으로만 읽어 getter를 실행하지 않는다.
// 숫자는 테스트 가설이며 본편 통합·실기기 검증과 구분한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa',
  integration: 'main-integration-unverified',
  device: 'real-device-unverified',
});

const MAX_INPUTS = 64;
const MAX_LEDGER = 1000;
const MAX_AT_MS = 3600000;
const RECORD_PREFIX = 'catacomb_puzzle:';
const RECEIPT_PREFIX = 'catacomb_puzzle_reward:';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const CATACOMB_PUZZLES = deepFreeze([
  {
    id: 'torch_order',
    type: 'sequence',
    floor: 2,
    nameKo: '핏빛 횃불 점화',
    clueKo: '재에서 피가 일고, 여신의 빛이 심연을 비춘다.',
    requiresRecords: [],
    targets: [
      { id: 'ash_torch', nameKo: '잿빛 횃불' },
      { id: 'blood_torch', nameKo: '핏빛 횃불' },
      { id: 'goddess_torch', nameKo: '여신 횃불' },
      { id: 'abyss_torch', nameKo: '심연 횃불' },
    ],
    sequence: ['ash_torch', 'blood_torch', 'goddess_torch', 'abyss_torch'],
    reward: { silver: 80, xp: 40 },
  },
  {
    id: 'lever_triad',
    type: 'levers',
    floor: 2,
    nameKo: '삼중 레버 봉인',
    clueKo: '세 레버가 서로 맞물려 있다. 모두 올려야 봉인이 풀린다.',
    requiresRecords: ['catacomb_puzzle:torch_order'],
    targets: [
      { id: 'rusted_lever', nameKo: '녹슨 레버' },
      { id: 'blood_lever', nameKo: '피 묻은 레버' },
      { id: 'silver_lever', nameKo: '은빛 레버' },
    ],
    initialState: [false, true, false],
    targetState: [true, true, true],
    links: [
      ['rusted_lever', 'blood_lever'],
      ['rusted_lever', 'blood_lever', 'silver_lever'],
      ['blood_lever', 'silver_lever'],
    ],
    reward: { silver: 100, xp: 50 },
  },
  {
    id: 'glyph_tablet',
    type: 'sequence',
    floor: 3,
    nameKo: '석판 문양 봉인',
    clueKo: '소금이 잔을 채우고, 달이 눈을 뜬다.',
    requiresRecords: ['catacomb_puzzle:lever_triad'],
    targets: [
      { id: 'salt_glyph', nameKo: '소금 문양' },
      { id: 'chalice_glyph', nameKo: '성배 문양' },
      { id: 'moon_glyph', nameKo: '달 문양' },
      { id: 'eye_glyph', nameKo: '눈 문양' },
      { id: 'sword_glyph', nameKo: '검 문양' },
      { id: 'flame_glyph', nameKo: '불꽃 문양' },
    ],
    sequence: ['salt_glyph', 'chalice_glyph', 'moon_glyph', 'eye_glyph'],
    reward: { silver: 140, xp: 70 },
  },
  {
    id: 'curse_dispel',
    type: 'timed_sequence',
    floor: 3,
    nameKo: '저주 해제 의식',
    clueKo: '소금을 뿌리고, 종을 울리고, 성수를 붓고, 이름을 불러라. 너무 서둘러도, 너무 늦어도 안 된다.',
    requiresRecords: ['catacomb_puzzle:glyph_tablet'],
    targets: [
      { id: 'scatter_salt', nameKo: '소금 뿌리기' },
      { id: 'ring_bell', nameKo: '은종 울리기' },
      { id: 'pour_water', nameKo: '성수 붓기' },
      { id: 'speak_name', nameKo: '이름 부르기' },
    ],
    sequence: ['scatter_salt', 'ring_bell', 'pour_water', 'speak_name'],
    minGapMs: 800,
    maxGapMs: 2500,
    reward: { silver: 180, xp: 90 },
  },
]);

export const PUZZLE_IDS = Object.freeze(CATACOMB_PUZZLES.map((p) => p.id));
const BY_ID = new Map(CATACOMB_PUZZLES.map((p) => [p.id, p]));

export function completionRecordFor(puzzleId) {
  return BY_ID.has(puzzleId) ? RECORD_PREFIX + puzzleId : null;
}

export function rewardReceiptFor(puzzleId) {
  return BY_ID.has(puzzleId) ? RECEIPT_PREFIX + puzzleId : null;
}

// ---- descriptor 스냅샷 (getter 미실행, 오염 입력 fail-closed) ----

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// 허용 키만 있는 plain object를 데이터 디스크립터로만 복사한다. 접근자/미지 키는 null.
function snapshotObject(value, allowedKeys) {
  if (!isPlainObject(value)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const desc = descriptors[key];
    if (!('value' in desc) || !desc.enumerable) return null;
    out[key] = desc.value;
  }
  return out;
}

// dense 배열만 복사한다. 구멍·접근자·추가 속성은 null.
function snapshotArray(value, maxLength) {
  if (!Array.isArray(value)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !('value' in lengthDesc)) return null;
  const length = lengthDesc.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
  const out = new Array(length);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key)) return null;
    const index = Number(key);
    if (index >= length) return null;
    const desc = descriptors[key];
    if (!('value' in desc) || !desc.enumerable) return null;
    out[index] = desc.value;
  }
  for (let i = 0; i < length; i += 1) {
    if (!(i in out)) return null;
  }
  return out;
}

// 카탈로그 검증용 깊은 스냅샷. 순환·접근자·깊이 초과는 null.
function snapshotDeep(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'object' || depth > 8 || seen.has(value)) return null;
  seen.add(value);
  let out = null;
  if (Array.isArray(value)) {
    const items = snapshotArray(value, 256);
    if (items) {
      out = [];
      for (const item of items) {
        const snapped = snapshotDeep(item, depth + 1, seen);
        if (snapped === null && item !== null) { out = null; break; }
        out.push(snapped);
      }
    }
  } else if (isPlainObject(value)) {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    out = {};
    for (const key of Reflect.ownKeys(descriptors)) {
      const desc = descriptors[key];
      if (typeof key !== 'string' || !('value' in desc) || !desc.enumerable) { out = null; break; }
      const snapped = snapshotDeep(desc.value, depth + 1, seen);
      if (snapped === null && desc.value !== null) { out = null; break; }
      out[key] = snapped;
    }
  }
  seen.delete(value);
  return out;
}

function isKoreanLabel(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 80
    && /[가-힣]/.test(value) && !/[A-Za-z0-9]/.test(value);
}

function isSafeNonNegativeInt(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

// ---- 카탈로그 검증 ----

function leverSolution(puzzle, fromState) {
  const ids = puzzle.targets.map((t) => t.id);
  for (let mask = 0; mask < (1 << ids.length); mask += 1) {
    const state = fromState.slice();
    const pulls = [];
    for (let i = 0; i < ids.length; i += 1) {
      if (mask & (1 << i)) {
        pulls.push(ids[i]);
        for (const linkedId of puzzle.links[i]) {
          const j = ids.indexOf(linkedId);
          state[j] = !state[j];
        }
      }
    }
    if (state.every((v, i) => v === puzzle.targetState[i])) return pulls;
  }
  return null;
}

function validatePuzzleShape(puzzle) {
  const errors = [];
  if (!puzzle || typeof puzzle !== 'object' || Array.isArray(puzzle)) return ['puzzle-shape'];
  const canonical = BY_ID.get(puzzle.id);
  if (!canonical) return ['puzzle-unknown'];
  if (puzzle.type !== canonical.type) errors.push('type');
  if (puzzle.floor !== canonical.floor) errors.push('floor');
  if (!isKoreanLabel(puzzle.nameKo)) errors.push('nameKo');
  if (!isKoreanLabel(puzzle.clueKo)) errors.push('clueKo');
  if (JSON.stringify(puzzle.requiresRecords) !== JSON.stringify(canonical.requiresRecords)) {
    errors.push('requiresRecords');
  }
  if (!Array.isArray(puzzle.targets) || puzzle.targets.length === 0 || puzzle.targets.length > 12) {
    errors.push('targets');
  } else {
    const ids = new Set();
    for (const target of puzzle.targets) {
      if (!target || typeof target.id !== 'string' || ids.has(target.id)) errors.push('target-id');
      else ids.add(target.id);
      if (!target || !isKoreanLabel(target.nameKo)) errors.push('target-nameKo');
    }
    if (puzzle.type === 'sequence' || puzzle.type === 'timed_sequence') {
      const seq = puzzle.sequence;
      if (!Array.isArray(seq) || seq.length < 3 || seq.length > 8) errors.push('sequence-length');
      else {
        if (new Set(seq).size !== seq.length) errors.push('sequence-duplicate');
        for (const id of seq) if (!ids.has(id)) errors.push('sequence-target');
      }
    }
    if (puzzle.type === 'timed_sequence') {
      if (!isSafeNonNegativeInt(puzzle.minGapMs) || !isSafeNonNegativeInt(puzzle.maxGapMs)
        || puzzle.minGapMs < 100 || puzzle.maxGapMs > 10000
        || puzzle.minGapMs >= puzzle.maxGapMs) errors.push('gap-range');
    }
    if (puzzle.type === 'levers') {
      const n = puzzle.targets.length;
      const boolArray = (v) => Array.isArray(v) && v.length === n
        && v.every((x) => typeof x === 'boolean');
      if (!boolArray(puzzle.initialState) || !boolArray(puzzle.targetState)) errors.push('lever-state');
      if (!Array.isArray(puzzle.links) || puzzle.links.length !== n) errors.push('lever-links');
      else {
        puzzle.links.forEach((linked, i) => {
          if (!Array.isArray(linked) || linked.length === 0
            || new Set(linked).size !== linked.length
            || linked.some((id) => !ids.has(id))
            || !linked.includes(puzzle.targets[i].id)) errors.push('lever-link');
        });
      }
      if (errors.length === 0 && !leverSolution(puzzle, puzzle.initialState)) {
        errors.push('lever-unsolvable');
      }
      if (boolArray(puzzle.initialState) && boolArray(puzzle.targetState)
        && puzzle.initialState.every((v, i) => v === puzzle.targetState[i])) {
        errors.push('lever-already-solved');
      }
    }
  }
  const reward = puzzle.reward;
  if (!reward || typeof reward !== 'object'
    || !isSafeNonNegativeInt(reward.silver) || reward.silver > 1000
    || !isSafeNonNegativeInt(reward.xp) || reward.xp > 1000) errors.push('reward');
  return errors;
}

export function validatePuzzle(puzzle) {
  const snapped = snapshotDeep(puzzle);
  if (!snapped) return { ok: false, errors: ['puzzle-shape'] };
  const errors = validatePuzzleShape(snapped);
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(catalog = CATACOMB_PUZZLES) {
  const snapped = snapshotDeep(catalog);
  if (!Array.isArray(snapped)) return { ok: false, errors: ['catalog-shape'] };
  const errors = [];
  if (snapped.length !== CATACOMB_PUZZLES.length) errors.push('catalog-count');
  const ids = snapped.map((p) => p && p.id);
  if (new Set(ids).size !== ids.length) errors.push('catalog-duplicate');
  for (const id of PUZZLE_IDS) if (!ids.includes(id)) errors.push('catalog-missing:' + id);
  for (const puzzle of snapped) {
    for (const error of validatePuzzleShape(puzzle)) errors.push(String(puzzle && puzzle.id) + ':' + error);
  }
  const floors = snapped.map((p) => p && p.floor);
  if (JSON.stringify(floors.slice().sort()) !== JSON.stringify([2, 2, 3, 3])) errors.push('catalog-floors');
  return { ok: errors.length === 0, errors };
}

export function getPuzzle(puzzleId) {
  const puzzle = BY_ID.get(puzzleId);
  return puzzle ? JSON.parse(JSON.stringify(puzzle)) : null;
}

export function listPuzzles() {
  return CATACOMB_PUZZLES.map((p) => JSON.parse(JSON.stringify(p)));
}

// ---- 공통 입력 검증 ----

function snapshotRecords(value) {
  if (value === undefined) return [];
  const records = snapshotArray(value, MAX_LEDGER);
  if (!records || records.some((r) => typeof r !== 'string' || r.length > 128)) return null;
  return records;
}

function snapshotInputs(value, puzzle) {
  const raw = snapshotArray(value, MAX_INPUTS);
  if (!raw) return null;
  const targetIds = new Set(puzzle.targets.map((t) => t.id));
  const inputs = [];
  let lastAtMs = null;
  for (const item of raw) {
    const entry = snapshotObject(item, ['targetId', 'atMs']);
    if (!entry || typeof entry.targetId !== 'string' || !targetIds.has(entry.targetId)) return null;
    if (puzzle.type === 'timed_sequence' && entry.atMs === undefined) return null;
    if (entry.atMs !== undefined) {
      if (!isSafeNonNegativeInt(entry.atMs) || entry.atMs > MAX_AT_MS) return null;
      if (lastAtMs !== null && entry.atMs < lastAtMs) return null;
      lastAtMs = entry.atMs;
    }
    inputs.push({ targetId: entry.targetId, atMs: entry.atMs });
  }
  return inputs;
}

function evaluate(puzzle, inputs) {
  let mistakes = 0;
  let ignoredAfterSolve = 0;
  if (puzzle.type === 'levers') {
    const ids = puzzle.targets.map((t) => t.id);
    const state = puzzle.initialState.slice();
    let solved = false;
    let moves = 0;
    for (const input of inputs) {
      if (solved) { ignoredAfterSolve += 1; continue; }
      moves += 1;
      const i = ids.indexOf(input.targetId);
      for (const linkedId of puzzle.links[i]) {
        const j = ids.indexOf(linkedId);
        state[j] = !state[j];
      }
      solved = state.every((v, k) => v === puzzle.targetState[k]);
    }
    return {
      solved,
      progress: state.filter((v, i) => v === puzzle.targetState[i]).length,
      totalSteps: ids.length,
      mistakes,
      moves,
      ignoredAfterSolve,
      leverState: state,
      nextTargetId: null,
    };
  }
  const sequence = puzzle.sequence;
  let progress = 0;
  let solved = false;
  let lastAcceptedAtMs = null;
  for (const input of inputs) {
    if (solved) { ignoredAfterSolve += 1; continue; }
    const expected = sequence[progress];
    let accepted = input.targetId === expected;
    if (accepted && puzzle.type === 'timed_sequence' && progress > 0) {
      const gap = input.atMs - lastAcceptedAtMs;
      if (gap < puzzle.minGapMs || gap > puzzle.maxGapMs) accepted = false;
    }
    if (accepted) {
      progress += 1;
      lastAcceptedAtMs = input.atMs === undefined ? null : input.atMs;
      if (progress === sequence.length) solved = true;
    } else {
      mistakes += 1;
      progress = input.targetId === sequence[0] ? 1 : 0;
      lastAcceptedAtMs = progress === 1 && input.atMs !== undefined ? input.atMs : null;
    }
  }
  return {
    solved,
    progress,
    totalSteps: sequence.length,
    mistakes,
    moves: inputs.length - ignoredAfterSolve,
    ignoredAfterSolve,
    leverState: null,
    nextTargetId: solved ? null : sequence[progress],
  };
}

function parseAttemptInput(input, extraKeys = []) {
  const snap = snapshotObject(input, ['puzzleId', 'inputs', 'records', ...extraKeys]);
  if (!snap || typeof snap.puzzleId !== 'string') return null;
  const puzzle = BY_ID.get(snap.puzzleId);
  if (!puzzle) return null;
  const records = snapshotRecords(snap.records);
  if (!records) return null;
  const inputs = snapshotInputs(snap.inputs, puzzle);
  if (!inputs) return null;
  return { snap, puzzle, records, inputs };
}

// 입력 로그를 처음부터 재생해 판정한다. 상태 위조가 불가능하고,
// 해결 후 입력은 래치되어 무시된다. 완료 기록은 본편이 실제 해결을
// 확인한 뒤에만 발급한다(grantsRecord는 항상 null).
export function planAttempt(input) {
  const parsed = parseAttemptInput(input);
  if (!parsed) return { ok: false, reason: 'invalid-input', solved: false };
  const { puzzle, records, inputs } = parsed;
  const missingRecords = puzzle.requiresRecords.filter((r) => !records.includes(r));
  if (missingRecords.length > 0) {
    return { ok: false, reason: 'locked', puzzleId: puzzle.id, solved: false, missingRecords };
  }
  const result = evaluate(puzzle, inputs);
  return {
    ok: true,
    puzzleId: puzzle.id,
    floor: puzzle.floor,
    ...result,
    completionRecordCandidate: result.solved ? completionRecordFor(puzzle.id) : null,
    grantsRecord: null,
    requiresMainVerification: result.solved,
    verification: VERIFICATION_LEVELS.module,
  };
}

export function planHint(input) {
  const parsed = parseAttemptInput(input, ['hintLevel']);
  if (!parsed) return { ok: false, reason: 'invalid-input' };
  const { snap, puzzle, records, inputs } = parsed;
  if (!Number.isSafeInteger(snap.hintLevel) || snap.hintLevel < 0 || snap.hintLevel > 2) {
    return { ok: false, reason: 'invalid-input' };
  }
  const missingRecords = puzzle.requiresRecords.filter((r) => !records.includes(r));
  if (missingRecords.length > 0) {
    return { ok: false, reason: 'locked', puzzleId: puzzle.id, missingRecords };
  }
  const result = evaluate(puzzle, inputs);
  const nameOf = (id) => puzzle.targets.find((t) => t.id === id).nameKo;
  let nextTargetId = null;
  let remainingTargetIds = [];
  if (!result.solved && snap.hintLevel >= 1) {
    if (puzzle.type === 'levers') {
      remainingTargetIds = leverSolution(puzzle, result.leverState) || [];
    } else {
      remainingTargetIds = puzzle.sequence.slice(result.progress);
    }
    nextTargetId = remainingTargetIds[0] || null;
  }
  return {
    ok: true,
    puzzleId: puzzle.id,
    solved: result.solved,
    hintLevel: snap.hintLevel,
    clueKo: puzzle.clueKo,
    nextTargetId,
    nextTargetNameKo: nextTargetId ? nameOf(nextTargetId) : null,
    remainingTargetIds: snap.hintLevel >= 2 ? remainingTargetIds : [],
  };
}

// 제단 봉인은 정본 완료 기록 4종이 모두 있을 때만 열린다. 기록을 만들지 않는다.
export function planAltarSeal(input) {
  const snap = snapshotObject(input, ['records']);
  if (!snap) return { ok: false, reason: 'invalid-input', open: false };
  const records = snapshotRecords(snap.records);
  if (!records) return { ok: false, reason: 'invalid-input', open: false };
  const present = new Set(records);
  const missingRecords = PUZZLE_IDS
    .map((id) => completionRecordFor(id))
    .filter((record) => !present.has(record));
  return {
    ok: true,
    open: missingRecords.length === 0,
    missingRecords,
    grantsRecord: null,
    verification: VERIFICATION_LEVELS.module,
  };
}

// 보상은 정본 완료 기록이 있을 때만, 퍼즐 고정 영수증 키로 1회만 지급한다.
// 타 시스템 영수증은 무시하고, 자체 네임스페이스 위조 영수증은 거부한다.
export function planSolveReward(input) {
  const snap = snapshotObject(input, ['puzzleId', 'records', 'receipts', 'wallet']);
  if (!snap || typeof snap.puzzleId !== 'string') return { ok: false, reason: 'invalid-input', silver: 0, xp: 0 };
  const puzzle = BY_ID.get(snap.puzzleId);
  if (!puzzle) return { ok: false, reason: 'invalid-input', silver: 0, xp: 0 };
  const records = snapshotRecords(snap.records);
  const receipts = snapshotArray(snap.receipts, MAX_LEDGER);
  const wallet = snapshotObject(snap.wallet, ['silver', 'xp']);
  if (!records || !receipts || receipts.some((r) => typeof r !== 'string' || r.length > 128)
    || !wallet || !isSafeNonNegativeInt(wallet.silver) || !isSafeNonNegativeInt(wallet.xp)) {
    return { ok: false, reason: 'invalid-input', silver: 0, xp: 0 };
  }
  const validReceipts = new Set(PUZZLE_IDS.map((id) => rewardReceiptFor(id)));
  if (receipts.some((r) => r.startsWith(RECEIPT_PREFIX) && !validReceipts.has(r))) {
    return { ok: false, reason: 'receipt-forged', silver: 0, xp: 0 };
  }
  if (!records.includes(completionRecordFor(puzzle.id))) {
    return { ok: false, reason: 'completion-record-missing', silver: 0, xp: 0 };
  }
  const receiptId = rewardReceiptFor(puzzle.id);
  if (receipts.includes(receiptId)) {
    return {
      ok: true, duplicate: true, puzzleId: puzzle.id, receiptId, silver: 0, xp: 0,
      nextWallet: { silver: wallet.silver, xp: wallet.xp },
      nextReceipts: receipts.slice(),
    };
  }
  if (receipts.length >= MAX_LEDGER
    || wallet.silver > Number.MAX_SAFE_INTEGER - puzzle.reward.silver
    || wallet.xp > Number.MAX_SAFE_INTEGER - puzzle.reward.xp) {
    return { ok: false, reason: 'save-capacity', silver: 0, xp: 0 };
  }
  return {
    ok: true,
    duplicate: false,
    puzzleId: puzzle.id,
    receiptId,
    silver: puzzle.reward.silver,
    xp: puzzle.reward.xp,
    nextWallet: {
      silver: wallet.silver + puzzle.reward.silver,
      xp: wallet.xp + puzzle.reward.xp,
    },
    nextReceipts: [...receipts, receiptId],
    atomicSave: { rewardAndReceiptSameSave: true },
    verification: VERIFICATION_LEVELS.module,
  };
}
