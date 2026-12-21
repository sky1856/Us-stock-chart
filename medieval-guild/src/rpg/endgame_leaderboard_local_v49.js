// endgame_leaderboard_local_v49.js — MMM9 시즌별 균열 로컬 리더보드 (순수 모듈)
//
// 시즌별 균열 최고 층수·클리어 타임·빌드 스냅샷을 기록하고 순위를 매긴다.
// 브라우저 API/시계/난수/외부 모듈 없음. 모든 함수는 결정론적이며 입력 상태를 변형하지
// 않고, 변경은 새 상태를 담은 plan 결과로만 돌려준다(호출자가 저장한다).
//
// 위조 방지 구조: 이 모듈은 클리어 증명(proof)을 발급하지 않는다. 등록은
// 던전 정산 쪽이 상태 장부(state.proofs)에 미리 기록해 둔 증명과
// playerId/seasonKey/floor/clearTimeMs/jobId가 정확히 일치할 때만 허용된다.
// 증명 없이 최고 층수만 주장하는 등록은 'unproven-clear'로 거부된다.
// 단, 로컬 저장 자체를 편집하는 공격까지 막는 서버 권위는 아니다.
// 증명 발급·저장 보호는 본편 통합 책임이며 아래 VERIFICATION_LEVELS에 명시한다.
//
// 숫자 가설(밸런스 미검증, NUMERIC_HYPOTHESES): 최고 층수 100, 층당 최소
// 클리어 타임 5초(그보다 빠르면 비현실적 기록으로 거부), 최대 클리어 타임
// 24시간, 장부 총 레코드 1000개, 빌드 레벨 100, 장비 점수 100000,
// 시즌 번호 1..999, ISO 주차 연도 2020..2100, 목록 상한 100.

export const VERIFICATION_LEVELS = Object.freeze({
  moduleQa: 'verified-local-node',
  proofIssuance: 'external-not-verified',
  integration: 'not-verified',
  device: 'not-verified',
});

export const NUMERIC_HYPOTHESES = Object.freeze({
  maxFloor: 100,
  minClearMsPerFloor: 5000,
  maxClearTimeMs: 86400000,
  maxLedgerRecords: 1000,
  maxBuildLevel: 100,
  maxGearScore: 100000,
  maxSeasonNumber: 999,
  minIsoYear: 2020,
  maxIsoYear: 2100,
  maxListLimit: 100,
  note: 'balance-hypothesis-not-verified',
});

export const SUPPORTED_JOBS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);

const STATE_VERSION = 1;
const MAX_SEQ = Number.MAX_SAFE_INTEGER - 2;
const MAX_NEXT_SEQ = Number.MAX_SAFE_INTEGER - 1;

const PLAYER_ID_RE = /^[a-z][a-z0-9_-]{2,31}$/;
const PROOF_ID_RE = /^[a-z][a-z0-9_-]{2,63}$/;
const SKILL_ID_RE = /^[a-z][a-z0-9_-]{2,47}$/;
const ENTRY_ID_RE = /^entry-[1-9][0-9]*$/;
const DISPLAY_NAME_RE = /^[가-힣]{2,12}$/u;
const ISO_SEASON_RE = /^([0-9]{4})-W([0-9]{2})$/;
const NUMBER_SEASON_RE = /^S([1-9][0-9]{0,2})$/;

function fail(code) {
  return Object.freeze({ ok: false, code });
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// --- 오염 fail-closed 읽기 -------------------------------------------------
// getter를 실행하지 않는다: ownKeys와 descriptor만 보고, 데이터 프로퍼티가
// 아니거나 열거 불가한 키가 있으면 거부한다(비열거 getter 포함).

function readRecord(value, expectedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const keys = Reflect.ownKeys(value);
  if (keys.length !== expectedKeys.length) return null;
  const out = {};
  for (const key of keys) {
    if (typeof key !== 'string' || !expectedKeys.includes(key)) return null;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc) || desc.enumerable !== true) return null;
    out[key] = desc.value;
  }
  return out;
}

// 선택 키 허용 버전. 허용 키 집합 밖의 키/ getter / 비열거는 거부.
function readOptionalRecord(value, allowedKeys, requiredKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const keys = Reflect.ownKeys(value);
  const out = {};
  for (const key of keys) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc) || desc.enumerable !== true) return null;
    out[key] = desc.value;
  }
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) return null;
  }
  return out;
}

// sparse/추가 프로퍼티/getter 원소를 거부하고 길이 상한을 먼저 검사한다.
function readArray(value, maxLength) {
  if (!Array.isArray(value)) return null;
  if (Object.getPrototypeOf(value) !== Array.prototype) return null;
  const lengthDesc = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lengthDesc || !('value' in lengthDesc)) return null;
  const length = lengthDesc.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
  const keys = Reflect.ownKeys(value);
  if (keys.length !== length + 1) return null;
  const out = new Array(length);
  for (const key of keys) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)) return null;
    const index = Number(key);
    if (index >= length) return null;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc) || desc.enumerable !== true) return null;
    out[index] = desc.value;
  }
  return out;
}

function isIntIn(value, min, max) {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0) &&
    value >= min &&
    value <= max
  );
}

function isSeq(value) {
  return isIntIn(value, 1, MAX_SEQ);
}

function isId(value, re) {
  return typeof value === 'string' && re.test(value);
}

// --- 시즌 키 ----------------------------------------------------------------

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

// Howard Hinnant days-from-civil. 1970-01-01 = 0.
function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = m > 2 ? m - 3 : m + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { year: m <= 2 ? y + 1 : y, month: m, day: d };
}

// 월=1 .. 일=7. 1970-01-01은 목요일(4).
function isoWeekdayFromDays(days) {
  return (((days + 3) % 7) + 7) % 7 + 1;
}

export function weeksInIsoYear(year) {
  if (!isIntIn(year, NUMERIC_HYPOTHESES.minIsoYear, NUMERIC_HYPOTHESES.maxIsoYear)) return null;
  const jan1Weekday = isoWeekdayFromDays(daysFromCivil(year, 1, 1));
  if (jan1Weekday === 4) return 53;
  if (jan1Weekday === 3 && isLeapYear(year)) return 53;
  return 52;
}

export function parseSeasonKey(key) {
  if (typeof key !== 'string') return fail('invalid-season-key');
  const iso = ISO_SEASON_RE.exec(key);
  if (iso) {
    const year = Number(iso[1]);
    const week = Number(iso[2]);
    const weeks = weeksInIsoYear(year);
    if (weeks === null || week < 1 || week > weeks) return fail('invalid-season-key');
    return Object.freeze({ ok: true, kind: 'iso-week', year, week, key });
  }
  const numbered = NUMBER_SEASON_RE.exec(key);
  if (numbered) {
    const season = Number(numbered[1]);
    if (season < 1 || season > NUMERIC_HYPOTHESES.maxSeasonNumber) {
      return fail('invalid-season-key');
    }
    return Object.freeze({ ok: true, kind: 'season', season, key });
  }
  return fail('invalid-season-key');
}

export function isValidSeasonKey(key) {
  return parseSeasonKey(key).ok;
}

// KST 달력 날짜(호출자가 KST로 변환해 전달) -> ISO 주차 시즌 키.
// 존재하지 않는 날짜(예: 2023-02-29)는 거부한다. 시계를 읽지 않는다.
export function seasonKeyFromKstDate(input) {
  const rec = readRecord(input, ['year', 'month', 'day']);
  if (!rec) return fail('invalid-date');
  const { year, month, day } = rec;
  if (!isIntIn(year, NUMERIC_HYPOTHESES.minIsoYear, NUMERIC_HYPOTHESES.maxIsoYear)) {
    return fail('invalid-date');
  }
  if (!isIntIn(month, 1, 12)) return fail('invalid-date');
  const monthDays = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (!isIntIn(day, 1, monthDays[month - 1])) return fail('invalid-date');
  const days = daysFromCivil(year, month, day);
  const weekday = isoWeekdayFromDays(days);
  const thursdayDays = days + (4 - weekday);
  const isoYear = civilFromDays(thursdayDays).year;
  const week = Math.floor((thursdayDays - daysFromCivil(isoYear, 1, 1)) / 7) + 1;
  const key = `${isoYear}-W${String(week).padStart(2, '0')}`;
  if (!isValidSeasonKey(key)) return fail('invalid-date');
  return Object.freeze({ ok: true, seasonKey: key, isoYear, week, weekday });
}

function seasonOrder(parsed) {
  return parsed.kind === 'iso-week' ? parsed.year * 100 + parsed.week : parsed.season;
}

// --- 레코드 검증 --------------------------------------------------------------

function isValidClear(floor, clearTimeMs) {
  if (!isIntIn(floor, 1, NUMERIC_HYPOTHESES.maxFloor)) return false;
  if (!isIntIn(clearTimeMs, 1, NUMERIC_HYPOTHESES.maxClearTimeMs)) return false;
  return clearTimeMs >= floor * NUMERIC_HYPOTHESES.minClearMsPerFloor;
}

function validateBuild(raw) {
  const rec = readRecord(raw, ['jobId', 'level', 'mainSkillId', 'gearScore']);
  if (!rec) return null;
  if (!SUPPORTED_JOBS.includes(rec.jobId)) return null;
  if (!isIntIn(rec.level, 1, NUMERIC_HYPOTHESES.maxBuildLevel)) return null;
  if (!isId(rec.mainSkillId, SKILL_ID_RE)) return null;
  if (!isIntIn(rec.gearScore, 0, NUMERIC_HYPOTHESES.maxGearScore)) return null;
  return {
    jobId: rec.jobId,
    level: rec.level,
    mainSkillId: rec.mainSkillId,
    gearScore: rec.gearScore,
  };
}

function validateProof(raw) {
  const rec = readRecord(raw, [
    'proofId', 'playerId', 'seasonKey', 'floor', 'clearTimeMs', 'jobId', 'runId',
  ]);
  if (!rec) return null;
  if (!isId(rec.proofId, PROOF_ID_RE)) return null;
  if (!isId(rec.playerId, PLAYER_ID_RE)) return null;
  if (!isValidSeasonKey(rec.seasonKey)) return null;
  if (!isValidClear(rec.floor, rec.clearTimeMs)) return null;
  if (!SUPPORTED_JOBS.includes(rec.jobId)) return null;
  if (!isId(rec.runId, PROOF_ID_RE)) return null;
  return {
    proofId: rec.proofId,
    playerId: rec.playerId,
    seasonKey: rec.seasonKey,
    floor: rec.floor,
    clearTimeMs: rec.clearTimeMs,
    jobId: rec.jobId,
    runId: rec.runId,
  };
}

function validateEntry(raw) {
  const rec = readRecord(raw, [
    'entryId', 'playerId', 'displayName', 'seasonKey', 'floor',
    'clearTimeMs', 'jobId', 'build', 'proofId', 'seq',
  ]);
  if (!rec) return null;
  if (!isId(rec.entryId, ENTRY_ID_RE)) return null;
  const entrySeq = Number(rec.entryId.slice('entry-'.length));
  if (!isSeq(entrySeq)) return null;
  if (!isId(rec.playerId, PLAYER_ID_RE)) return null;
  if (typeof rec.displayName !== 'string' || !DISPLAY_NAME_RE.test(rec.displayName)) return null;
  if (!isValidSeasonKey(rec.seasonKey)) return null;
  if (!isValidClear(rec.floor, rec.clearTimeMs)) return null;
  if (!SUPPORTED_JOBS.includes(rec.jobId)) return null;
  const build = validateBuild(rec.build);
  if (!build || build.jobId !== rec.jobId) return null;
  if (!isId(rec.proofId, PROOF_ID_RE)) return null;
  if (!isSeq(rec.seq)) return null;
  return {
    entryId: rec.entryId,
    playerId: rec.playerId,
    displayName: rec.displayName,
    seasonKey: rec.seasonKey,
    floor: rec.floor,
    clearTimeMs: rec.clearTimeMs,
    jobId: rec.jobId,
    build,
    proofId: rec.proofId,
    seq: rec.seq,
  };
}

function validateReceipt(raw) {
  const rec = readRecord(raw, [
    'receiptId', 'entryId', 'playerId', 'displayName', 'seasonKey', 'proofId',
    'floor', 'clearTimeMs', 'jobId', 'build', 'outcome', 'seq',
  ]);
  if (!rec) return null;
  if (!isSeq(rec.seq)) return null;
  if (rec.receiptId !== `rcpt-${rec.seq}`) return null;
  if (!isId(rec.entryId, ENTRY_ID_RE)) return null;
  if (!isId(rec.playerId, PLAYER_ID_RE)) return null;
  if (typeof rec.displayName !== 'string' || !DISPLAY_NAME_RE.test(rec.displayName)) return null;
  if (!isValidSeasonKey(rec.seasonKey)) return null;
  if (!isId(rec.proofId, PROOF_ID_RE)) return null;
  if (!isValidClear(rec.floor, rec.clearTimeMs)) return null;
  if (!SUPPORTED_JOBS.includes(rec.jobId)) return null;
  const build = validateBuild(rec.build);
  if (!build || build.jobId !== rec.jobId) return null;
  if (rec.outcome !== 'registered' && rec.outcome !== 'record-broken') return null;
  return {
    receiptId: rec.receiptId,
    entryId: rec.entryId,
    playerId: rec.playerId,
    displayName: rec.displayName,
    seasonKey: rec.seasonKey,
    proofId: rec.proofId,
    floor: rec.floor,
    clearTimeMs: rec.clearTimeMs,
    jobId: rec.jobId,
    build,
    outcome: rec.outcome,
    seq: rec.seq,
  };
}

// 순위 결정론: 층수 내림 -> 클리어 타임 오름 -> 등록순(seq) 오름.
export function compareRecords(a, b) {
  const read = (r) => {
    if (r === null || typeof r !== 'object') return null;
    const out = {};
    for (const key of ['floor', 'clearTimeMs', 'seq']) {
      const desc = Object.getOwnPropertyDescriptor(r, key);
      if (!desc || !('value' in desc)) return null;
      out[key] = desc.value;
    }
    if (!isIntIn(out.floor, 1, NUMERIC_HYPOTHESES.maxFloor)) return null;
    if (!isIntIn(out.clearTimeMs, 1, NUMERIC_HYPOTHESES.maxClearTimeMs)) return null;
    if (!isSeq(out.seq)) return null;
    return out;
  };
  const left = read(a);
  const right = read(b);
  if (!left || !right) return null;
  if (left.floor !== right.floor) return right.floor - left.floor;
  if (left.clearTimeMs !== right.clearTimeMs) return left.clearTimeMs - right.clearTimeMs;
  return left.seq - right.seq;
}

function ranked(entries) {
  return [...entries].sort((a, b) => compareRecords(a, b));
}

function validateStateInternal(state) {
  const rec = readRecord(state, [
    'version', 'currentSeasonKey', 'entries', 'proofs', 'receipts', 'archive', 'nextSeq',
  ]);
  if (!rec) return fail('invalid-state');
  if (rec.version !== STATE_VERSION) return fail('invalid-state');
  if (!isValidSeasonKey(rec.currentSeasonKey)) return fail('invalid-state');
  if (!isIntIn(rec.nextSeq, 1, MAX_NEXT_SEQ)) return fail('invalid-state');

  const cap = NUMERIC_HYPOTHESES.maxLedgerRecords;
  // cap+1까지 읽어 단일 배열 초과도 ledger-overflow로 판정한다.
  // 그보다 긴 배열은 readArray가 길이만 보고 즉시 거부한다.
  const rawEntries = readArray(rec.entries, cap + 1);
  const rawProofs = readArray(rec.proofs, cap + 1);
  const rawReceipts = readArray(rec.receipts, cap + 1);
  const rawArchive = readArray(rec.archive, cap + 1);
  if (!rawEntries || !rawProofs || !rawReceipts || !rawArchive) return fail('invalid-state');

  // 장부 총량 선검사: 아카이브 헤더 + 아카이브 엔트리까지 세어 상한을 넘으면
  // 개별 레코드를 깊이 검증하기 전에 거부한다.
  const archiveShells = [];
  let ledgerRecords = rawEntries.length + rawProofs.length + rawReceipts.length + rawArchive.length;
  for (const rawSeason of rawArchive) {
    const shell = readRecord(rawSeason, ['seasonKey', 'archivedSeq', 'entries']);
    if (!shell) return fail('invalid-state');
    const shellEntries = readArray(shell.entries, cap + 1);
    if (!shellEntries) return fail('invalid-state');
    ledgerRecords += shellEntries.length;
    if (!Number.isSafeInteger(ledgerRecords) || ledgerRecords > cap) {
      return fail('ledger-overflow');
    }
    archiveShells.push({ seasonKey: shell.seasonKey, archivedSeq: shell.archivedSeq, rawEntries: shellEntries });
  }
  if (ledgerRecords > cap) return fail('ledger-overflow');

  const proofs = [];
  const proofById = new Map();
  const runIds = new Set();
  for (const raw of rawProofs) {
    const proof = validateProof(raw);
    if (!proof) return fail('invalid-proof');
    if (proofById.has(proof.proofId) || runIds.has(proof.runId)) return fail('duplicate-proof');
    proofById.set(proof.proofId, proof);
    runIds.add(proof.runId);
    proofs.push(proof);
  }

  const receipts = [];
  const receiptByProof = new Map();
  const receiptSeqs = new Set();
  for (const raw of rawReceipts) {
    const receipt = validateReceipt(raw);
    if (!receipt) return fail('invalid-receipt');
    if (receiptByProof.has(receipt.proofId) || receiptSeqs.has(receipt.seq)) {
      return fail('duplicate-receipt');
    }
    const proof = proofById.get(receipt.proofId);
    if (
      !proof ||
      proof.playerId !== receipt.playerId ||
      proof.seasonKey !== receipt.seasonKey ||
      proof.floor !== receipt.floor ||
      proof.clearTimeMs !== receipt.clearTimeMs ||
      proof.jobId !== receipt.jobId
    ) {
      return fail('receipt-proof-mismatch');
    }
    receiptByProof.set(receipt.proofId, receipt);
    receiptSeqs.add(receipt.seq);
    receipts.push(receipt);
  }

  const allEntries = [];
  const entryIds = new Set();
  const entryProofIds = new Set();
  const checkEntry = (entry, seasonKey) => {
    if (entry.seasonKey !== seasonKey) return false;
    if (entryIds.has(entry.entryId) || entryProofIds.has(entry.proofId)) return false;
    const proof = proofById.get(entry.proofId);
    if (
      !proof ||
      proof.playerId !== entry.playerId ||
      proof.seasonKey !== entry.seasonKey ||
      proof.floor !== entry.floor ||
      proof.clearTimeMs !== entry.clearTimeMs ||
      proof.jobId !== entry.jobId
    ) {
      return false;
    }
    const receipt = receiptByProof.get(entry.proofId);
    if (
      !receipt ||
      receipt.entryId !== entry.entryId ||
      receipt.seq !== entry.seq ||
      receipt.displayName !== entry.displayName ||
      receipt.build.level !== entry.build.level ||
      receipt.build.mainSkillId !== entry.build.mainSkillId ||
      receipt.build.gearScore !== entry.build.gearScore
    ) {
      return false;
    }
    entryIds.add(entry.entryId);
    entryProofIds.add(entry.proofId);
    allEntries.push(entry);
    return true;
  };

  const entries = [];
  const currentPlayers = new Set();
  for (const raw of rawEntries) {
    const entry = validateEntry(raw);
    if (!entry) return fail('invalid-entry');
    if (currentPlayers.has(entry.playerId)) return fail('duplicate-player');
    if (!checkEntry(entry, rec.currentSeasonKey)) return fail('entry-proof-mismatch');
    currentPlayers.add(entry.playerId);
    entries.push(entry);
  }

  const archive = [];
  const archivedSeasons = new Set();
  const archivedSeqs = new Set();
  for (const shell of archiveShells) {
    if (!isValidSeasonKey(shell.seasonKey)) return fail('invalid-archive');
    if (shell.seasonKey === rec.currentSeasonKey || archivedSeasons.has(shell.seasonKey)) {
      return fail('duplicate-archive-season');
    }
    if (!isSeq(shell.archivedSeq) || archivedSeqs.has(shell.archivedSeq) || receiptSeqs.has(shell.archivedSeq)) {
      return fail('invalid-archive');
    }
    const seasonEntries = [];
    const seasonPlayers = new Set();
    for (const raw of shell.rawEntries) {
      const entry = validateEntry(raw);
      if (!entry) return fail('invalid-entry');
      if (seasonPlayers.has(entry.playerId)) return fail('duplicate-player');
      if (!checkEntry(entry, shell.seasonKey)) return fail('entry-proof-mismatch');
      seasonPlayers.add(entry.playerId);
      seasonEntries.push(entry);
    }
    // 아카이브는 순위 정렬된 스냅샷이어야 한다.
    for (let i = 1; i < seasonEntries.length; i += 1) {
      if (compareRecords(seasonEntries[i - 1], seasonEntries[i]) >= 0) {
        return fail('archive-not-ranked');
      }
    }
    archivedSeasons.add(shell.seasonKey);
    archivedSeqs.add(shell.archivedSeq);
    archive.push({ seasonKey: shell.seasonKey, archivedSeq: shell.archivedSeq, entries: seasonEntries });
  }

  // 영수증은 현재/아카이브 엔트리 중 하나를 가리켜야 한다. 경신으로 교체된
  // 과거 영수증은 같은 entryId의 더 이른 seq여야 한다.
  const receiptBySeq = new Map(receipts.map((receipt) => [receipt.seq, receipt]));
  for (const entry of allEntries) {
    const originSeq = Number(entry.entryId.slice('entry-'.length));
    const origin = receiptBySeq.get(originSeq);
    if (!origin || origin.entryId !== entry.entryId || origin.outcome !== 'registered') {
      return fail('entry-origin-mismatch');
    }
  }
  const entryById = new Map(allEntries.map((entry) => [entry.entryId, entry]));
  for (const receipt of receipts) {
    const entry = entryById.get(receipt.entryId);
    if (!entry || entry.playerId !== receipt.playerId || entry.seasonKey !== receipt.seasonKey) {
      return fail('receipt-entry-mismatch');
    }
    if (entry.proofId !== receipt.proofId && receipt.seq >= entry.seq) {
      return fail('receipt-entry-mismatch');
    }
  }

  let maxUsedSeq = 0;
  for (const seq of receiptSeqs) maxUsedSeq = Math.max(maxUsedSeq, seq);
  for (const seq of archivedSeqs) maxUsedSeq = Math.max(maxUsedSeq, seq);
  if (rec.nextSeq <= maxUsedSeq) return fail('invalid-next-seq');

  return {
    ok: true,
    ledgerRecords,
    state: {
      version: STATE_VERSION,
      currentSeasonKey: rec.currentSeasonKey,
      entries,
      proofs,
      receipts,
      archive,
      nextSeq: rec.nextSeq,
    },
  };
}

export function validateState(state) {
  const result = validateStateInternal(state);
  if (!result.ok) return result;
  return deepFreeze({
    ok: true,
    ledgerRecords: result.ledgerRecords,
    currentSeasonKey: result.state.currentSeasonKey,
    state: result.state,
  });
}

export function createState(request) {
  const rec = readRecord(request, ['seasonKey']);
  if (!rec || !isValidSeasonKey(rec.seasonKey)) return fail('invalid-season-key');
  return deepFreeze({
    ok: true,
    state: {
      version: STATE_VERSION,
      currentSeasonKey: rec.seasonKey,
      entries: [],
      proofs: [],
      receipts: [],
      archive: [],
      nextSeq: 1,
    },
  });
}

// --- 등록 plan ----------------------------------------------------------------

const REGISTER_KEYS = [
  'playerId', 'displayName', 'seasonKey', 'floor',
  'clearTimeMs', 'jobId', 'build', 'proofId',
];
const FORBIDDEN_REGISTER_KEYS = ['receiptId', 'entryId', 'seq', 'rank'];

function readRegisterRequest(request) {
  if (request !== null && typeof request === 'object' && !Array.isArray(request)) {
    for (const key of Reflect.ownKeys(request)) {
      if (FORBIDDEN_REGISTER_KEYS.includes(key)) return { code: 'external-id-forbidden' };
    }
  }
  const rec = readRecord(request, REGISTER_KEYS);
  if (!rec) return { code: 'invalid-request' };
  return { rec };
}

function rankOf(entries, entryId) {
  const rows = ranked(entries);
  const index = rows.findIndex((entry) => entry.entryId === entryId);
  return index === -1 ? null : index + 1;
}

export function planRegisterRecord(state, request) {
  const validated = validateStateInternal(state);
  if (!validated.ok) return validated;
  const { rec, code } = readRegisterRequest(request);
  if (!rec) return fail(code);

  if (!isId(rec.playerId, PLAYER_ID_RE)) return fail('invalid-player-id');
  if (typeof rec.displayName !== 'string' || !DISPLAY_NAME_RE.test(rec.displayName)) {
    return fail('invalid-display-name');
  }
  if (!isValidSeasonKey(rec.seasonKey)) return fail('invalid-season-key');
  if (!SUPPORTED_JOBS.includes(rec.jobId)) return fail('unsupported-job');
  if (!isIntIn(rec.floor, 1, NUMERIC_HYPOTHESES.maxFloor)) return fail('invalid-floor');
  if (!isValidClear(rec.floor, rec.clearTimeMs)) return fail('invalid-clear-time');
  const build = validateBuild(rec.build);
  if (!build) return fail('invalid-build');
  if (build.jobId !== rec.jobId) return fail('build-job-mismatch');
  if (!isId(rec.proofId, PROOF_ID_RE)) return fail('invalid-proof-id');

  const next = validated.state;
  const proof = next.proofs.find((item) => item.proofId === rec.proofId);
  if (!proof) return fail('unproven-clear');
  if (
    proof.playerId !== rec.playerId ||
    proof.seasonKey !== rec.seasonKey ||
    proof.floor !== rec.floor ||
    proof.clearTimeMs !== rec.clearTimeMs ||
    proof.jobId !== rec.jobId
  ) {
    return fail('proof-mismatch');
  }

  const existing = next.entries.find((entry) => entry.playerId === rec.playerId) || null;

  // 중복 등록 멱등: 같은 증명·같은 내용이면 기존 영수증을 그대로 돌려준다.
  const priorReceipt = next.receipts.find((receipt) => receipt.proofId === rec.proofId);
  if (priorReceipt) {
    const identical =
      priorReceipt.playerId === rec.playerId &&
      priorReceipt.displayName === rec.displayName &&
      priorReceipt.seasonKey === rec.seasonKey &&
      priorReceipt.floor === rec.floor &&
      priorReceipt.clearTimeMs === rec.clearTimeMs &&
      priorReceipt.jobId === rec.jobId &&
      priorReceipt.build.level === build.level &&
      priorReceipt.build.mainSkillId === build.mainSkillId &&
      priorReceipt.build.gearScore === build.gearScore;
    if (!identical) return fail('duplicate-payload-mismatch');
    const seasonRows = seasonEntries(next, rec.seasonKey) || [];
    const currentEntry = seasonRows.find((entry) => entry.entryId === priorReceipt.entryId) || null;
    return deepFreeze({
      ok: true,
      changed: false,
      outcome: 'duplicate',
      receipt: priorReceipt,
      entry: currentEntry,
      rank: currentEntry ? rankOf(seasonRows, currentEntry.entryId) : null,
      state: next,
    });
  }

  if (rec.seasonKey !== next.currentSeasonKey) return fail('season-not-open');

  if (existing) {
    const better =
      rec.floor > existing.floor ||
      (rec.floor === existing.floor && rec.clearTimeMs < existing.clearTimeMs);
    const tied = rec.floor === existing.floor && rec.clearTimeMs === existing.clearTimeMs;
    if (!better) {
      const receipt = next.receipts.find((item) => item.proofId === existing.proofId);
      return deepFreeze({
        ok: true,
        changed: false,
        outcome: tied ? 'tie-kept' : 'not-better',
        receipt,
        entry: existing,
        rank: rankOf(next.entries, existing.entryId),
        state: next,
      });
    }
  }

  // 장부/안전정수 선검사: 변경 전에 증가분을 확인한다.
  const growth = existing ? 1 : 2;
  if (validated.ledgerRecords + growth > NUMERIC_HYPOTHESES.maxLedgerRecords) {
    return fail('ledger-full');
  }
  if (!Number.isSafeInteger(next.nextSeq + 1) || next.nextSeq > MAX_SEQ) {
    return fail('seq-exhausted');
  }

  const seq = next.nextSeq;
  const entry = {
    entryId: existing ? existing.entryId : `entry-${seq}`,
    playerId: rec.playerId,
    displayName: rec.displayName,
    seasonKey: rec.seasonKey,
    floor: rec.floor,
    clearTimeMs: rec.clearTimeMs,
    jobId: rec.jobId,
    build,
    proofId: rec.proofId,
    seq,
  };
  const receipt = {
    receiptId: `rcpt-${seq}`,
    entryId: entry.entryId,
    playerId: rec.playerId,
    displayName: rec.displayName,
    seasonKey: rec.seasonKey,
    proofId: rec.proofId,
    floor: rec.floor,
    clearTimeMs: rec.clearTimeMs,
    jobId: rec.jobId,
    build: { ...build },
    outcome: existing ? 'record-broken' : 'registered',
    seq,
  };
  if (existing) {
    next.entries[next.entries.indexOf(existing)] = entry;
  } else {
    next.entries.push(entry);
  }
  next.receipts.push(receipt);
  next.nextSeq = seq + 1;

  return deepFreeze({
    ok: true,
    changed: true,
    outcome: receipt.outcome,
    receipt,
    entry,
    rank: rankOf(next.entries, entry.entryId),
    state: next,
  });
}

// --- 시즌 종료 아카이브 plan ---------------------------------------------------

export function planArchiveSeason(state, request) {
  const validated = validateStateInternal(state);
  if (!validated.ok) return validated;
  const rec = readRecord(request, ['seasonKey', 'nextSeasonKey']);
  if (!rec) return fail('invalid-request');
  const current = parseSeasonKey(rec.seasonKey);
  const upcoming = parseSeasonKey(rec.nextSeasonKey);
  if (!current.ok || !upcoming.ok) return fail('invalid-season-key');

  const next = validated.state;
  if (rec.seasonKey !== next.currentSeasonKey) return fail('season-not-open');
  if (rec.nextSeasonKey === rec.seasonKey) return fail('invalid-next-season');
  if (next.archive.some((season) => season.seasonKey === rec.nextSeasonKey)) {
    return fail('season-already-archived');
  }
  if (current.kind === upcoming.kind && seasonOrder(upcoming) <= seasonOrder(current)) {
    return fail('invalid-next-season');
  }
  if (validated.ledgerRecords + 1 > NUMERIC_HYPOTHESES.maxLedgerRecords) {
    return fail('ledger-full');
  }
  if (!Number.isSafeInteger(next.nextSeq + 1) || next.nextSeq > MAX_SEQ) {
    return fail('seq-exhausted');
  }

  const archived = {
    seasonKey: rec.seasonKey,
    archivedSeq: next.nextSeq,
    entries: ranked(next.entries),
  };
  next.archive.push(archived);
  next.entries = [];
  next.currentSeasonKey = rec.nextSeasonKey;
  next.nextSeq += 1;

  return deepFreeze({
    ok: true,
    changed: true,
    outcome: 'archived',
    archive: archived,
    state: next,
  });
}

// --- get / list -----------------------------------------------------------------

function seasonEntries(state, seasonKey) {
  if (seasonKey === state.currentSeasonKey) return state.entries;
  const archived = state.archive.find((season) => season.seasonKey === seasonKey);
  return archived ? archived.entries : null;
}

export function getPlayerRecord(state, request) {
  const validated = validateStateInternal(state);
  if (!validated.ok) return validated;
  const rec = readOptionalRecord(request, ['playerId', 'seasonKey'], ['playerId']);
  if (!rec) return fail('invalid-request');
  if (!isId(rec.playerId, PLAYER_ID_RE)) return fail('invalid-player-id');
  const seasonKey = rec.seasonKey === undefined ? validated.state.currentSeasonKey : rec.seasonKey;
  if (!isValidSeasonKey(seasonKey)) return fail('invalid-season-key');
  const entries = seasonEntries(validated.state, seasonKey);
  if (!entries) return fail('season-not-found');
  const entry = entries.find((item) => item.playerId === rec.playerId) || null;
  return deepFreeze({
    ok: true,
    found: entry !== null,
    seasonKey,
    entry,
    rank: entry ? rankOf(entries, entry.entryId) : null,
  });
}

export function listLeaderboard(state, request) {
  const validated = validateStateInternal(state);
  if (!validated.ok) return validated;
  const rec = request === undefined
    ? {}
    : readOptionalRecord(request, ['seasonKey', 'limit'], []);
  if (!rec) return fail('invalid-request');
  const seasonKey = rec.seasonKey === undefined ? validated.state.currentSeasonKey : rec.seasonKey;
  if (!isValidSeasonKey(seasonKey)) return fail('invalid-season-key');
  const limit = rec.limit === undefined ? NUMERIC_HYPOTHESES.maxListLimit : rec.limit;
  if (!isIntIn(limit, 1, NUMERIC_HYPOTHESES.maxListLimit)) return fail('invalid-limit');
  const entries = seasonEntries(validated.state, seasonKey);
  if (!entries) return fail('season-not-found');
  const rows = ranked(entries)
    .slice(0, limit)
    .map((entry, index) => ({ rank: index + 1, ...entry }));
  return deepFreeze({ ok: true, seasonKey, total: entries.length, rows });
}

export function getArchive(state, request) {
  const validated = validateStateInternal(state);
  if (!validated.ok) return validated;
  const rec = readRecord(request, ['seasonKey']);
  if (!rec) return fail('invalid-request');
  if (!isValidSeasonKey(rec.seasonKey)) return fail('invalid-season-key');
  const archived = validated.state.archive.find((season) => season.seasonKey === rec.seasonKey);
  if (!archived) return fail('season-not-found');
  const rows = archived.entries.map((entry, index) => ({ rank: index + 1, ...entry }));
  return deepFreeze({
    ok: true,
    seasonKey: archived.seasonKey,
    archivedSeq: archived.archivedSeq,
    total: rows.length,
    rows,
  });
}

export function listArchives(state) {
  const validated = validateStateInternal(state);
  if (!validated.ok) return validated;
  const seasons = validated.state.archive.map((season) => ({
    seasonKey: season.seasonKey,
    archivedSeq: season.archivedSeq,
    entryCount: season.entries.length,
    champion: season.entries.length > 0 ? season.entries[0] : null,
  }));
  return deepFreeze({ ok: true, seasons });
}
