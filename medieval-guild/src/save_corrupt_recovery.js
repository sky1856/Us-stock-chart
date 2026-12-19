// DD2 — 세이브 손상/TITLE 안전 복구 "정책·판정" 순수 모듈.
//
// 경계 (DOT update 7859715010):
// - 본편 핫픽스 11fae7c가 이미 반영한 실행 경로(save.js의 load/save/clear,
//   CONTINUE 실패 시 원본·백업 보존)를 대체하거나 중복 구현하지 않는다.
// - 이 모듈은 저장소를 읽거나 쓰지 않는다. 호출자가 이미 읽은 원본/백업
//   raw 값(또는 읽기 실패 여부)을 넘기면, 무엇을 해야 하는지에 대한
//   판정·배너 데이터·선택지만 반환한다. 실제 복원 적용, 배너 표시,
//   삭제 실행은 전부 호출자(본편) 몫이다.
// - DOM, 난수, 저장소 직접 접근 없음. 입력 → 반환만 하며 입력을 바꾸지
//   않으므로 같은 입력이면 항상 같은 결과다(멱등).
//
// 핵심 안전 규칙:
// - 명시적 새 게임 확인(explicitNewGameConfirmed === true, 엄격히 boolean
//   true만 인정)이 없으면 어떤 경우에도 삭제/덮어쓰기를 허용하지 않는다.
//   truthy한 문자열·숫자·객체는 확인으로 치지 않는다.
// - 손상/TITLE/읽기 실패를 만나도 원본과 백업은 보존이 기본값이다.
// - "플레이 가능" 판정은 본편 save.js와 같은 최소 기준(v === 1 이고
//   phase가 플레이 가능 목록에 있음)만 쓴다. 깊은 스키마 검증과
//   마이그레이션은 본편 담당이며 여기서 중복하지 않는다. 기준을 더
//   엄격하게 만들면 정상 세이브를 손상으로 오판할 수 있기 때문이다.

export const PLAYABLE_PHASES = Object.freeze([
  'HUB', 'MARKET', 'ROUTE', 'TRANSIT', 'SETTLE', 'COMBAT', 'DUNGEON', 'ENDING',
]);
const PLAYABLE = new Set(PLAYABLE_PHASES);

export const SLOT_CLASSIFICATIONS = Object.freeze([
  'PLAYABLE', 'TITLE', 'MISSING', 'EMPTY', 'CORRUPT',
  'UNSUPPORTED_VERSION', 'NON_PLAYABLE_PHASE', 'READ_ERROR', 'INVALID_INPUT',
]);

export const RECOVERY_STATUSES = Object.freeze([
  'USE_PRIMARY', 'RESTORE_BACKUP', 'NEEDS_USER_CHOICE',
  'NO_SAVE', 'ALLOW_NEW_GAME', 'KEEP_PRESERVED',
]);

export const CHOICE_IDS = Object.freeze([
  'USE_PRIMARY', 'RESTORE_BACKUP', 'KEEP_PRESERVED', 'RETRY_READ', 'NEW_GAME',
]);

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function cloneJson(v) {
  // 세이브 상태는 JSON 값이다. 순환 참조·BigInt 등은 여기서 실패해
  // 손상으로 분류된다. 반환 상태는 항상 복제본이라 호출자가 결과를
  // 바꿔도 다음 판정에 영향을 주지 않는다.
  return JSON.parse(JSON.stringify(v));
}

function slotResult(classification, reason, state, phase, version) {
  return {
    classification,
    reason,
    playable: classification === 'PLAYABLE',
    // 내용이 실제로 존재하는 슬롯인지(보존 대상 판단용).
    present: classification !== 'MISSING' && classification !== 'EMPTY',
    phase: typeof phase === 'string' ? phase : null,
    version: typeof version === 'number' ? version : null,
    state: state ?? null,
  };
}

function classifyParsed(parsed) {
  if (!isPlainObject(parsed)) {
    return slotResult('CORRUPT', 'NOT_AN_OBJECT', null, null, null);
  }
  const phase = parsed.phase;
  const version = parsed.v;
  if (version !== 1) {
    return slotResult('UNSUPPORTED_VERSION', 'VERSION_MISMATCH', null, phase, version);
  }
  if (phase === 'TITLE') {
    return slotResult('TITLE', 'TITLE_PHASE', null, phase, version);
  }
  if (typeof phase !== 'string' || phase.length === 0) {
    return slotResult('CORRUPT', 'INVALID_PHASE', null, phase, version);
  }
  if (!PLAYABLE.has(phase)) {
    // 대소문자·공백을 정규화하지 않는다. 본편이 못 여는 phase를 여기서
    // 임의로 플레이 가능하다고 하지 않는다.
    return slotResult('NON_PLAYABLE_PHASE', 'UNKNOWN_PHASE', null, phase, version);
  }
  let state;
  try {
    state = cloneJson(parsed);
  } catch {
    return slotResult('CORRUPT', 'NOT_JSON_SERIALIZABLE', null, phase, version);
  }
  return slotResult('PLAYABLE', 'OK', state, phase, version);
}

/**
 * 슬롯 하나를 분류한다. 입력 형태:
 * - null/undefined            → MISSING
 * - string                    → 저장된 raw JSON 문자열
 * - { raw, readError }        → 호출자가 읽은 결과 서술자
 * - { v, phase, ... }         → 이미 파싱된 상태 객체(v/phase가 있으면
 *                               서술자보다 상태 객체로 우선 해석)
 * - 그 외 타입                → INVALID_INPUT (예외를 던지지 않는다)
 * readError가 truthy면 읽기 실패로 본다(보존 쪽으로 기우는 안전한 해석).
 */
export function classifySaveSlot(slot) {
  try {
    if (slot === null || slot === undefined) {
      return slotResult('MISSING', 'NO_VALUE', null, null, null);
    }
    if (typeof slot === 'string') {
      if (slot.trim().length === 0) {
        return slotResult('EMPTY', 'EMPTY_STRING', null, null, null);
      }
      let parsed;
      try {
        parsed = JSON.parse(slot);
      } catch {
        return slotResult('CORRUPT', 'INVALID_JSON', null, null, null);
      }
      return classifyParsed(parsed);
    }
    if (isPlainObject(slot)) {
      const looksLikeState = 'v' in slot || 'phase' in slot;
      if (!looksLikeState && ('raw' in slot || 'readError' in slot)) {
        if (slot.readError) {
          return slotResult('READ_ERROR', 'READ_FAILED', null, null, null);
        }
        return classifySaveSlot(slot.raw ?? null);
      }
      return classifyParsed(slot);
    }
    return slotResult('INVALID_INPUT', 'UNSUPPORTED_SLOT_TYPE', null, null, null);
  } catch {
    // 접근자(getter)가 던지는 등 어떤 입력이 와도 판정은 보존 쪽으로.
    return slotResult('INVALID_INPUT', 'SLOT_ACCESS_FAILED', null, null, null);
  }
}

function publicSlot(slot) {
  // 반환용 슬롯 요약. 상태 본문은 최상위 state로만 내보낸다.
  return {
    classification: slot.classification,
    reason: slot.reason,
    playable: slot.playable,
    present: slot.present,
    phase: slot.phase,
    version: slot.version,
  };
}

function banner(kind, severity, title, message) {
  return { kind, severity, title, message, dismissible: true };
}

function choice(id, label, opts = {}) {
  return {
    id,
    label,
    recommended: opts.recommended === true,
    enabled: opts.enabled !== false,
    requiresExplicitConfirmation: opts.requiresExplicitConfirmation === true,
  };
}

function newGameChoice(confirmed) {
  return choice('NEW_GAME', '새 게임 시작', {
    enabled: confirmed,
    requiresExplicitConfirmation: true,
  });
}

function preservation(clearAllowed) {
  return {
    preservePrimary: !clearAllowed,
    preserveBackup: !clearAllowed,
    overwritePrimary: false,
    overwriteBackup: false,
    deleteAllowed: clearAllowed,
    clearAllowed,
  };
}

function decision(fields) {
  const d = {
    status: fields.status,
    action: fields.status,
    reason: fields.reason,
    source: fields.source ?? null,
    state: fields.state ?? null,
    primary: publicSlot(fields.primary),
    backup: publicSlot(fields.backup),
    banner: fields.banner ?? null,
    choices: fields.choices ?? [],
    preservation: preservation(fields.clearAllowed === true),
    canContinue: fields.status === 'USE_PRIMARY' || fields.status === 'RESTORE_BACKUP',
    canStartNewGame: fields.status === 'ALLOW_NEW_GAME' || fields.status === 'NO_SAVE',
    mustPreserveSaves: fields.clearAllowed !== true
      && (fields.primary.present || fields.backup.present
        || fields.primary.classification === 'READ_ERROR'
        || fields.backup.classification === 'READ_ERROR'),
    requiresExplicitNewGameConfirmation: fields.status === 'NEEDS_USER_CHOICE'
      || fields.status === 'KEEP_PRESERVED',
    explicitNewGameConfirmed: fields.confirmed === true,
  };
  // raw 내용을 담지 않는 결정 키. 같은 판정이 반복될 때 배너 중복 표시를
  // 호출자가 걸러내는 데 쓸 수 있다.
  d.decisionKey = [
    d.status, d.reason, d.primary.classification, d.backup.classification,
  ].join(':');
  return d;
}

function pickSlot(input, rawKey, plainKey, errorKey) {
  if (input[errorKey]) return { readError: true };
  if (rawKey in input && input[rawKey] !== undefined) return input[rawKey];
  if (plainKey in input) return input[plainKey];
  return null;
}

/**
 * 원본/백업 슬롯을 보고 복구 판정을 반환한다.
 *
 * 입력: {
 *   primaryRaw / primary, backupRaw / backup,   // classifySaveSlot 입력 형태
 *   primaryReadError, backupReadError,          // truthy면 읽기 실패
 *   explicitNewGameConfirmed,                   // === true 만 확인으로 인정
 *   userChoice,                                 // CHOICE_IDS 중 하나(선택)
 * }
 *
 * 판정 요약:
 * - 원본 플레이 가능              → USE_PRIMARY
 * - 원본 손상/TITLE/없음/읽기실패 + 백업 정상 → RESTORE_BACKUP (+안내 배너)
 * - 둘 다 플레이 불가(내용 있음)   → NEEDS_USER_CHOICE (절대 덮어쓰지 않음)
 * - 둘 다 없음                    → NO_SAVE (지울 것이 없으니 새 게임 가능)
 * - 새 게임 선택 + 명시적 확인    → ALLOW_NEW_GAME (삭제 허용은 이 경우뿐,
 *                                   그래도 실행은 호출자 몫의 서술자)
 * - 보존/다시읽기 선택            → KEEP_PRESERVED
 */
export function decideSaveRecovery(input) {
  const empty = classifySaveSlot(null);
  try {
    if (!isPlainObject(input)) {
      // 입력 자체가 잘못됐으면 세이브가 없다고 단정하지 않는다. 보존한다.
      return decision({
        status: 'NEEDS_USER_CHOICE', reason: 'INVALID_INPUT',
        primary: { ...empty, classification: 'INVALID_INPUT', reason: 'INVALID_INPUT', present: true },
        backup: { ...empty, classification: 'INVALID_INPUT', reason: 'INVALID_INPUT', present: true },
        banner: banner('save_unreadable', 'warning', '저장을 읽지 못했어요',
          '저장 상태를 확인할 수 없어 원본과 백업을 그대로 보존했어요.'),
        choices: [
          choice('KEEP_PRESERVED', '그대로 보존', { recommended: true }),
          choice('RETRY_READ', '다시 읽기'),
          newGameChoice(false),
        ],
        confirmed: false,
      });
    }

    const confirmed = input.explicitNewGameConfirmed === true;
    const userChoice = typeof input.userChoice === 'string' ? input.userChoice : null;
    const primary = classifySaveSlot(pickSlot(input, 'primaryRaw', 'primary', 'primaryReadError'));
    const backup = classifySaveSlot(pickSlot(input, 'backupRaw', 'backup', 'backupReadError'));

    // 보존/다시읽기 선택은 새 게임 확인보다 우선한다. 확인해 둔 뒤에도
    // 사용자가 보존을 골랐으면 지우지 않는다.
    if (userChoice === 'KEEP_PRESERVED' || userChoice === 'RETRY_READ') {
      return decision({
        status: 'KEEP_PRESERVED',
        reason: userChoice === 'RETRY_READ' ? 'USER_RETRY_READ' : 'USER_KEEP_PRESERVED',
        primary, backup, confirmed,
        banner: banner('save_preserved', 'info', '저장을 보존했어요',
          '원본과 백업을 지우지 않고 그대로 두었어요.'),
        choices: [
          choice('KEEP_PRESERVED', '그대로 보존', { recommended: true }),
          choice('RETRY_READ', '다시 읽기'),
          ...(backup.playable
            ? [choice('RESTORE_BACKUP', '백업으로 이어하기')] : []),
          newGameChoice(confirmed),
        ],
      });
    }

    // 새 게임: "새 게임 선택"과 "명시적 확인"이 함께 있을 때만 허용
    // 서술자를 낸다. 확인 플래그만으로는(과거 확인이 남아 있어도)
    // 삭제 허용으로 이어지지 않는다.
    if (userChoice === 'NEW_GAME') {
      if (confirmed) {
        return decision({
          status: 'ALLOW_NEW_GAME', reason: 'EXPLICIT_NEW_GAME_CONFIRMED',
          primary, backup, confirmed, clearAllowed: true,
          banner: banner('new_game_confirmed', 'warning', '새 게임을 시작해요',
            '직접 확인했으므로 기존 저장을 지우고 새로 시작할 수 있어요.'),
          choices: [choice('NEW_GAME', '새 게임 시작', { recommended: true })],
        });
      }
      // 확인 없는 새 게임 요청은 거절하고 선택지를 돌려준다.
      return decision({
        status: 'NEEDS_USER_CHOICE', reason: 'NEW_GAME_NOT_CONFIRMED',
        primary, backup, confirmed,
        banner: banner('new_game_needs_confirmation', 'warning',
          '새 게임 확인이 필요해요',
          '기존 저장을 지우려면 새 게임 시작을 직접 확인해 주세요. 그 전까지 원본과 백업은 보존돼요.'),
        choices: [
          ...(primary.playable
            ? [choice('USE_PRIMARY', '이어하기', { recommended: true })] : []),
          ...(!primary.playable && backup.playable
            ? [choice('RESTORE_BACKUP', '백업으로 이어하기', { recommended: true })] : []),
          choice('KEEP_PRESERVED', '그대로 보존'),
          newGameChoice(false),
        ],
      });
    }

    if (userChoice === 'RESTORE_BACKUP' && !backup.playable) {
      return decision({
        status: 'NEEDS_USER_CHOICE', reason: 'CHOICE_UNAVAILABLE',
        primary, backup, confirmed,
        banner: banner('save_unreadable', 'warning', '백업을 읽지 못했어요',
          '백업 저장도 플레이할 수 있는 상태가 아니어서 원본과 백업을 그대로 보존했어요.'),
        choices: [
          ...(primary.playable
            ? [choice('USE_PRIMARY', '이어하기', { recommended: true })] : []),
          choice('KEEP_PRESERVED', '그대로 보존', { recommended: !primary.playable }),
          choice('RETRY_READ', '다시 읽기'),
          newGameChoice(confirmed),
        ],
      });
    }
    if (userChoice === 'USE_PRIMARY' && !primary.playable) {
      return decision({
        status: 'NEEDS_USER_CHOICE', reason: 'CHOICE_UNAVAILABLE',
        primary, backup, confirmed,
        banner: banner('save_unreadable', 'warning', '원본 저장을 읽지 못했어요',
          '원본 저장으로 이어할 수 없어 원본과 백업을 그대로 보존했어요.'),
        choices: [
          ...(backup.playable
            ? [choice('RESTORE_BACKUP', '백업으로 이어하기', { recommended: true })] : []),
          choice('KEEP_PRESERVED', '그대로 보존', { recommended: !backup.playable }),
          choice('RETRY_READ', '다시 읽기'),
          newGameChoice(confirmed),
        ],
      });
    }

    // ① 원본 정상 → 그대로 이어하기. 백업 상태와 무관하게 지우지 않는다.
    if (primary.playable && userChoice !== 'RESTORE_BACKUP') {
      return decision({
        status: 'USE_PRIMARY', reason: 'PRIMARY_PLAYABLE',
        source: 'primary', state: primary.state, primary, backup, confirmed,
        choices: [
          choice('USE_PRIMARY', '이어하기', { recommended: true }),
          newGameChoice(confirmed),
        ],
      });
    }

    // ②③ 원본이 플레이 불가(손상/TITLE/없음/읽기 실패)이고 백업 정상
    //    → 백업 우선 복원 + 안내 배너. 원본·백업 모두 보존 서술자.
    if (backup.playable) {
      const byPrimary = {
        CORRUPT: ['PRIMARY_CORRUPT', '저장 파일을 복구했어요',
          '원본 저장이 손상되어 백업으로 이어갑니다. 원본과 백업은 지우지 않았어요.'],
        UNSUPPORTED_VERSION: ['PRIMARY_UNSUPPORTED_VERSION', '저장 파일을 복구했어요',
          '원본 저장 버전을 읽을 수 없어 백업으로 이어갑니다. 원본과 백업은 지우지 않았어요.'],
        NON_PLAYABLE_PHASE: ['PRIMARY_NON_PLAYABLE', '저장 파일을 복구했어요',
          '원본 저장을 이어할 수 없어 백업으로 이어갑니다. 원본과 백업은 지우지 않았어요.'],
        INVALID_INPUT: ['PRIMARY_INVALID', '저장 파일을 복구했어요',
          '원본 저장을 확인할 수 없어 백업으로 이어갑니다. 원본과 백업은 지우지 않았어요.'],
        TITLE: ['PRIMARY_TITLE', '백업 저장으로 이어갑니다',
          '타이틀 상태 저장이 있어 이전 백업으로 복원했어요. 원본과 백업은 지우지 않았어요.'],
        MISSING: ['PRIMARY_MISSING', '백업 저장으로 이어갑니다',
          '원본 저장이 없어 백업으로 이어갑니다. 백업은 지우지 않았어요.'],
        EMPTY: ['PRIMARY_EMPTY', '백업 저장으로 이어갑니다',
          '원본 저장이 비어 있어 백업으로 이어갑니다. 백업은 지우지 않았어요.'],
        READ_ERROR: ['PRIMARY_READ_ERROR', '백업 저장으로 이어갑니다',
          '원본 저장을 읽지 못해 백업으로 이어갑니다. 원본과 백업은 지우지 않았어요.'],
      };
      const [reason, title, message] = byPrimary[primary.classification]
        ?? byPrimary.INVALID_INPUT;
      return decision({
        status: 'RESTORE_BACKUP', reason,
        source: 'backup', state: backup.state, primary, backup, confirmed,
        banner: banner('save_recovered_from_backup',
          primary.classification === 'TITLE' || primary.classification === 'MISSING'
            || primary.classification === 'EMPTY' ? 'info' : 'warning',
          title, message),
        choices: [
          choice('RESTORE_BACKUP', '백업으로 이어하기', { recommended: true }),
          choice('KEEP_PRESERVED', '그대로 보존'),
          newGameChoice(confirmed),
        ],
      });
    }

    // 둘 다 없음 → 지울 세이브가 없으므로 새 게임 가능. 삭제 서술자는
    // 내지 않는다(지울 것이 없는데 삭제를 허용할 이유가 없다).
    if (!primary.present && !backup.present
      && primary.classification !== 'READ_ERROR'
      && backup.classification !== 'READ_ERROR') {
      return decision({
        status: 'NO_SAVE', reason: 'NO_SAVE_FOUND',
        primary, backup, confirmed,
        choices: [choice('NEW_GAME', '새 게임 시작', { recommended: true })],
      });
    }

    // ④ 둘 다 플레이 불가인데 내용이 있거나 읽기 실패 → 절대 덮어쓰지
    //    않고 사용자 선택 대기. 명시적 새 게임 확인 전까지 보존.
    const readFailed = primary.classification === 'READ_ERROR'
      || backup.classification === 'READ_ERROR';
    return decision({
      status: 'NEEDS_USER_CHOICE',
      reason: readFailed ? 'BOTH_UNREADABLE' : 'BOTH_UNPLAYABLE',
      primary, backup, confirmed,
      banner: banner('save_unreadable', 'warning', '저장을 읽지 못했어요',
        '원본과 백업 모두 이어할 수 없어 그대로 보존했어요. 새 게임은 직접 확인한 뒤에만 시작할 수 있어요.'),
      choices: [
        choice('KEEP_PRESERVED', '그대로 보존', { recommended: true }),
        choice('RETRY_READ', '다시 읽기'),
        newGameChoice(confirmed),
      ],
    });
  } catch {
    return decision({
      status: 'NEEDS_USER_CHOICE', reason: 'INVALID_INPUT',
      primary: { ...empty, classification: 'INVALID_INPUT', reason: 'INVALID_INPUT', present: true },
      backup: { ...empty, classification: 'INVALID_INPUT', reason: 'INVALID_INPUT', present: true },
      banner: banner('save_unreadable', 'warning', '저장을 읽지 못했어요',
        '저장 상태를 확인할 수 없어 원본과 백업을 그대로 보존했어요.'),
      choices: [
        choice('KEEP_PRESERVED', '그대로 보존', { recommended: true }),
        choice('RETRY_READ', '다시 읽기'),
        newGameChoice(false),
      ],
      confirmed: false,
    });
  }
}

/** 사용자가 고른 선택지를 적용해 다시 판정한다. 원본 입력은 바꾸지 않는다. */
export function resolveUserChoice(input, userChoice, opts = {}) {
  const base = isPlainObject(input) ? input : {};
  const extra = isPlainObject(opts) ? opts : {};
  return decideSaveRecovery({ ...base, ...extra, userChoice });
}
