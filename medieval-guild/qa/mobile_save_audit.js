// mobile_save_audit.js — CC3 모바일 세이브/TITLE 진입 감사 (순수 헬퍼, 본편 미연결)
//
// 근거 (main 3e9b600 읽기 전용 확인):
//  - src/state.js  : 세이브는 v:1, phase:'TITLE'로 시작, SAVE_KEY='sw:save:v1'.
//  - src/save.js   : load()는 v!==1 이거나 phase가 없으면 null. 주 슬롯이 비면
//                    '.bak' 슬롯으로 폴백하고, clear()는 두 슬롯을 모두 지운다.
//  - src/main.js   : 부팅 시 항상 TITLE 초기 상태 + flags.savedExists=!!Save.load().
//                    CONTINUE는 applyContinue 후 DUNGEON이면 즉시 재저장(persist),
//                    RESTART는 Save.clear() 후 새 초기 상태. persist는 TITLE에서 저장 안 함.
//  - src/resume.js : applyContinue는 TITLE/ENDING을 그대로 열고, 그 외에는
//                    rpg.dungeon.activeRun을 거점 마을(floor 0)로 교체해 phase='DUNGEON'.
//                    run id는 'resume-<seed>-<turn>'으로 결정적이다.
//  - src/charselect.js: TITLE에서 savedExists면 [이어하기]/[새 캐릭터] 분기(csBranch)를,
//                    아니면 캐릭터 선택(csSelect)을 보여 준다.
//
// 이 모듈은 실제 저장소·DOM을 전혀 건드리지 않는다. 세이브 "스냅샷 객체"만 입력받아
// 진입 화면 판정, CONTINUE/RESTART 전이 descriptor, applyContinue 멱등성,
// 터치 타겟 최소 크기, 오염/부분 세이브 격리 판정을 돌려준다.
// 모든 함수는 입력을 변경하지 않으며(깊은 복사 후 작업), 난수를 쓰지 않는다.
// 실기기(모바일 브라우저) 검증은 이 모듈의 범위가 아니다 — 미검증.

export const SAVE_VERSION = 1;
export const MIN_TOUCH_TARGET_PX = 44;

// fsm.js TRANSITIONS의 phase 집합 + ENDING.
export const KNOWN_PHASES = Object.freeze([
  'TITLE', 'HUB', 'MARKET', 'ROUTE', 'TRANSIT', 'COMBAT', 'SETTLE', 'DUNGEON', 'ENDING',
]);

// CONTINUE가 절대 바꾸면 안 되는 보호 필드 (잔액·장비·보상 이력 등).
export const PROTECTED_FIELDS = Object.freeze([
  'seed', 'rngState', 'turn', 'city', 'silver', 'debt', 'trust', 'awe',
  'cargo', 'warehouse', 'upgrades', 'escort', 'contract', 'offers',
  'ledger', 'settledIds', 'verdictLog', 'partners', 'settings', 'flags',
]);

// RESTART(createInitialState)로 되돌아가는 필드 목록 (state.js 기준).
export const RESTART_RESET_FIELDS = Object.freeze([
  'seed', 'rngState', 'phase', 'turn', 'city', 'silver', 'debt', 'trust', 'awe',
  'cargo', 'warehouse', 'upgrades', 'escort', 'rumors', 'rumorShop', 'shocks',
  'depth', 'grudge', 'contract', 'offers', 'trip', 'dest', 'event',
  'eventsThisTrip', 'lastEventId', 'verdictLog', 'ledger', 'settledIds',
  'brokeTurns', 'settleChoice', 'settleResult', 'ending', 'partners', 'rpg',
  'settings', 'flags', 'startedAt',
]);

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function deepClone(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(deepClone);
  const out = {};
  for (const k of Object.keys(v)) {
    // 프로토타입 오염 키는 복사하지 않는다 (격리 판정은 classifySave가 담당).
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = deepClone(v[k]);
  }
  return out;
}

// 키 순서에 무관한 결정적 직렬화 (멱등성 비교용).
export function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') {
    const s = JSON.stringify(value);
    return s === undefined ? 'undefined' : s;
  }
  if (Array.isArray(value)) return '[' + value.map(canonicalStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify(value[k])).join(',') + '}';
}

// 보호 필드 + rpg(장비 포함)만 추린 지문. CONTINUE 전후로 같아야 한다.
export function protectedFingerprint(snapshot) {
  if (!isPlainObject(snapshot)) return null;
  const picked = {};
  for (const f of PROTECTED_FIELDS) {
    if (f in snapshot) picked[f] = snapshot[f];
  }
  if (isPlainObject(snapshot.rpg)) {
    const rpg = { ...snapshot.rpg };
    // activeRun은 CONTINUE가 의도적으로 교체하는 유일한 rpg 하위 필드라 제외한다.
    if (isPlainObject(rpg.dungeon)) {
      const dungeon = { ...rpg.dungeon };
      delete dungeon.activeRun;
      rpg.dungeon = dungeon;
    }
    picked.rpg = rpg;
  } else if ('rpg' in snapshot) {
    picked.rpg = snapshot.rpg;
  }
  return canonicalStringify(picked);
}

const NUMERIC_FIELDS = ['seed', 'rngState', 'turn', 'silver', 'debt', 'trust', 'awe', 'escort'];
const ARRAY_FIELDS = ['upgrades', 'rumors', 'rumorShop', 'shocks', 'offers', 'verdictLog', 'ledger', 'settledIds'];
const OBJECT_FIELDS = ['cargo', 'warehouse', 'depth', 'grudge', 'partners', 'settings', 'flags'];

/**
 * 세이브 스냅샷 분류.
 * status: 'absent'(없음) | 'valid' | 'partial'(구세이브 등 이관 가능) | 'corrupt'(거부/격리)
 * 본편 load() 규칙(v===1, phase 존재)을 최소선으로 삼고, 그 위에 타입 오염을 추가로 잡는다.
 */
export function classifySave(snapshot) {
  const reasons = [];
  if (snapshot === null || snapshot === undefined) {
    return { status: 'absent', canContinue: false, quarantine: false, migrationNeeded: false, reasons: ['no-save'] };
  }
  if (!isPlainObject(snapshot)) {
    return { status: 'corrupt', canContinue: false, quarantine: true, migrationNeeded: false, reasons: ['not-an-object'] };
  }
  for (const k of Object.keys(snapshot)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') reasons.push('polluted-key:' + k);
  }
  if (snapshot.v !== SAVE_VERSION) reasons.push('bad-version');
  // phase는 문자열이어야 한다. 객체로 중첩된 phase({name:'HUB'} 등)는 본편이
  // 그대로 통과시키지만 어떤 전이표에도 걸리지 않으므로 오염으로 격리한다.
  if (snapshot.phase === undefined || snapshot.phase === null || snapshot.phase === '') {
    reasons.push('missing-phase');
  } else if (typeof snapshot.phase !== 'string') {
    reasons.push('phase-not-string');
  } else if (!KNOWN_PHASES.includes(snapshot.phase)) {
    reasons.push('unknown-phase:' + snapshot.phase);
  }
  for (const f of NUMERIC_FIELDS) {
    if (f in snapshot && (typeof snapshot[f] !== 'number' || !Number.isFinite(snapshot[f]))) {
      reasons.push('non-finite-number:' + f);
    }
  }
  if (typeof snapshot.silver === 'number' && snapshot.silver < 0) reasons.push('negative-silver');
  if (typeof snapshot.turn === 'number' && snapshot.turn < 1) reasons.push('turn-below-1');
  for (const f of ARRAY_FIELDS) {
    if (f in snapshot && !Array.isArray(snapshot[f])) reasons.push('not-array:' + f);
  }
  for (const f of OBJECT_FIELDS) {
    if (f in snapshot && !isPlainObject(snapshot[f])) reasons.push('not-object:' + f);
  }
  if ('rpg' in snapshot && snapshot.rpg !== null && !isPlainObject(snapshot.rpg)) {
    reasons.push('not-object:rpg');
  }
  if (isPlainObject(snapshot.cargo)) {
    for (const [good, qty] of Object.entries(snapshot.cargo)) {
      if (typeof qty !== 'number' || !Number.isFinite(qty) || qty < 0) reasons.push('bad-cargo:' + good);
    }
  }
  if (reasons.length > 0) {
    return { status: 'corrupt', canContinue: false, quarantine: true, migrationNeeded: false, reasons };
  }
  // 여기부터는 load()를 통과하는 세이브. 없는 하위 구조는 구세이브 이관 대상(partial).
  const missing = [];
  if (!isPlainObject(snapshot.rpg)) missing.push('rpg');
  else if (!isPlainObject(snapshot.rpg.dungeon)) missing.push('rpg.dungeon');
  if (!isPlainObject(snapshot.settings)) missing.push('settings');
  if (missing.length > 0) {
    return {
      status: 'partial', canContinue: true, quarantine: false, migrationNeeded: true,
      reasons: missing.map((m) => 'missing-' + m),
    };
  }
  return { status: 'valid', canContinue: true, quarantine: false, migrationNeeded: false, reasons: [] };
}

/**
 * TITLE 진입 판정. 본편은 세이브 유무와 무관하게 TITLE에서 시작하고,
 * savedExists(=load() 성공)일 때만 이어하기 분기를 보여 준다.
 * 오염 세이브는 load()가 null이라 캐릭터 선택으로 떨어지지만, 감사에서는
 * 조용히 덮어쓰지 않도록 quarantine으로 표시한다.
 */
export function auditTitleEntry(snapshot) {
  const c = classifySave(snapshot);
  const savedExists = c.canContinue;
  return {
    entryPhase: 'TITLE',
    saveStatus: c.status,
    savedExists,
    branch: c.quarantine ? 'quarantine' : savedExists ? 'continue-restart' : 'character-select',
    showContinue: savedExists,
    showRestart: savedExists,
    showCharacterSelect: !savedExists && !c.quarantine,
    quarantine: c.quarantine,
    reasons: c.reasons,
  };
}

/** CONTINUE 선택 시 전이 descriptor (실행하지 않고 기술만 한다). */
export function describeContinue(snapshot) {
  const c = classifySave(snapshot);
  if (!c.canContinue) {
    return { ok: false, action: 'CONTINUE', saveStatus: c.status, quarantine: c.quarantine, reasons: c.reasons };
  }
  const fromPhase = snapshot.phase;
  if (fromPhase === 'TITLE' || fromPhase === 'ENDING') {
    // resume.js: 시작 전/종료된 저장은 그 화면을 그대로 연다. 재저장도 하지 않는다
    // (main.js persist는 TITLE을 저장하지 않고, DUNGEON일 때만 재저장한다).
    return {
      ok: true, action: 'CONTINUE', saveStatus: c.status, fromPhase, toPhase: fromPhase,
      createsResumeRun: false, resumeRunId: null, persistAfter: false,
      preserve: [...PROTECTED_FIELDS, 'rpg'],
      idempotencyKey: 'continue:' + String(snapshot.seed) + ':' + String(snapshot.turn) + ':' + fromPhase,
    };
  }
  const resumeRunId = 'resume-' + String(snapshot.seed) + '-' + String(snapshot.turn);
  return {
    ok: true, action: 'CONTINUE', saveStatus: c.status, fromPhase, toPhase: 'DUNGEON',
    createsResumeRun: true, resumeRunId,
    resumeRun: { id: resumeRunId, origin: 'village', returnPhase: 'HUB', floor: 0, title: '아르덴 성 거점' },
    persistAfter: true,
    preserve: [...PROTECTED_FIELDS, 'rpg'],
    idempotencyKey: 'continue:' + String(snapshot.seed) + ':' + String(snapshot.turn) + ':' + fromPhase,
  };
}

/**
 * applyContinue의 감사 버전: 입력을 변경하지 않고 새 스냅샷을 돌려준다.
 * 이미 같은 resume run(id 일치, floor 0, origin village)으로 거점에 들어와 있으면
 * run을 다시 만들지 않는다 — 재전송/재접속으로 같은 세이브를 두 번 적용해도
 * 잔액·장비·보상 이력은 물론 run 진행 필드까지 불변이다(멱등).
 * 거부 대상(없음/오염)은 null을 돌려준다.
 */
export function applyContinueAudit(snapshot) {
  const d = describeContinue(snapshot);
  if (!d.ok) return null;
  const next = deepClone(snapshot);
  if (!d.createsResumeRun) return next;
  if (!isPlainObject(next.rpg)) next.rpg = {};
  if (!isPlainObject(next.rpg.dungeon)) next.rpg.dungeon = {};
  const existing = next.rpg.dungeon.activeRun;
  const alreadyResumed = isPlainObject(existing)
    && existing.id === d.resumeRunId
    && existing.floor === 0
    && existing.origin === 'village';
  if (!alreadyResumed) {
    next.rpg.dungeon.activeRun = { ...d.resumeRun, startedTurn: snapshot.turn };
  }
  next.phase = 'DUNGEON';
  return next;
}

/** 같은 세이브에 CONTINUE를 times번 적용해도 결과가 고정점인지 검사한다. */
export function auditContinueIdempotency(snapshot, times = 2) {
  const n = Number.isInteger(times) && times >= 1 ? times : 2;
  const before = protectedFingerprint(snapshot);
  let cur = applyContinueAudit(snapshot);
  if (cur === null) {
    return { ok: false, idempotent: false, applications: 0, protectedUnchanged: false, reasons: classifySave(snapshot).reasons };
  }
  const first = canonicalStringify(cur);
  for (let i = 1; i < n; i += 1) cur = applyContinueAudit(cur);
  return {
    ok: true,
    idempotent: canonicalStringify(cur) === first,
    applications: n,
    protectedUnchanged: protectedFingerprint(cur) === before,
    finalPhase: cur.phase,
  };
}

/**
 * RESTART descriptor. 본편은 주 슬롯과 '.bak' 슬롯을 모두 지우고 새 초기 상태로
 * 돌아간다 — 게임 내 보존 항목은 없다(설정·튜토리얼 플래그 포함 초기화).
 * 트레일러 시청 기록('ds:trailerSeen:v1')은 세이브와 별도 키라 지워지지 않는다.
 * 구세이브 부활 차단은 두 슬롯 모두 삭제 + savedExists=false에서 온다.
 */
export function describeRestart(snapshot) {
  const c = classifySave(snapshot);
  return {
    ok: true,
    action: 'RESTART',
    saveStatus: c.status,
    clearSlots: ['primary', 'backup'],
    toPhase: 'TITLE',
    savedExistsAfter: false,
    showContinueAfter: false,
    resetFields: [...RESTART_RESET_FIELDS],
    preserveInSave: [],
    preserveOutsideSave: ['ds:trailerSeen:v1'],
    blocksOldSaveResurrection: true,
  };
}

/**
 * RESTART 이후 상태 판정: 지워진 뒤 남은 스냅샷(주/백업 중 하나라도)이
 * CONTINUE를 다시 노출하면 구세이브 부활로 본다.
 * slots: { primary, backup } — 각 값은 스냅샷 객체 또는 null.
 */
export function auditRestartResurrection(slots) {
  const s = isPlainObject(slots) ? slots : {};
  const primary = auditTitleEntry(s.primary ?? null);
  const backup = auditTitleEntry(s.backup ?? null);
  // 본편 load()는 주 슬롯이 비면 백업으로 폴백하므로, 백업만 남아도 부활한다.
  const resurrects = primary.showContinue || backup.showContinue;
  return {
    resurrects,
    via: primary.showContinue ? 'primary' : backup.showContinue ? 'backup' : null,
    primary, backup,
  };
}

/**
 * 모바일 터치 타겟 감사. targets: [{ id, width, height, visible? }]
 * 최소 44x44px(Apple HIG 기준) 미만, 크기 누락/비유한, 0 이하를 위반으로 잡는다.
 * visible===false인 항목은 숨김으로 보고 검사에서 제외하되 개수를 남긴다.
 */
export function auditTouchTargets(targets, minPx = MIN_TOUCH_TARGET_PX) {
  const min = typeof minPx === 'number' && Number.isFinite(minPx) && minPx > 0 ? minPx : MIN_TOUCH_TARGET_PX;
  const list = Array.isArray(targets) ? targets : [];
  const violations = [];
  let checked = 0;
  let skippedHidden = 0;
  for (const t of list) {
    if (!isPlainObject(t)) {
      violations.push({ id: null, reason: 'not-an-object' });
      continue;
    }
    if (t.visible === false) { skippedHidden += 1; continue; }
    checked += 1;
    const { width, height } = t;
    if (typeof width !== 'number' || typeof height !== 'number'
      || !Number.isFinite(width) || !Number.isFinite(height)) {
      violations.push({ id: t.id ?? null, reason: 'missing-size', width: width ?? null, height: height ?? null });
    } else if (width < min || height < min) {
      violations.push({ id: t.id ?? null, reason: 'below-minimum', width, height, minPx: min });
    }
  }
  return { ok: violations.length === 0, minPx: min, checked, skippedHidden, violations };
}

/** TITLE 분기 버튼(이어하기/새 캐릭터 등) 묶음 감사 편의 함수. */
export function auditMobileSave(snapshot, touchTargets) {
  return {
    title: auditTitleEntry(snapshot),
    continue: describeContinue(snapshot),
    restart: describeRestart(snapshot),
    idempotency: auditContinueIdempotency(snapshot, 2),
    touch: auditTouchTargets(touchTargets),
  };
}

export default {
  SAVE_VERSION,
  MIN_TOUCH_TARGET_PX,
  KNOWN_PHASES,
  PROTECTED_FIELDS,
  RESTART_RESET_FIELDS,
  canonicalStringify,
  protectedFingerprint,
  classifySave,
  auditTitleEntry,
  describeContinue,
  applyContinueAudit,
  auditContinueIdempotency,
  describeRestart,
  auditRestartResurrection,
  auditTouchTargets,
  auditMobileSave,
};
