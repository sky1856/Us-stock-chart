// FFF10 — Act I integration QA contract (pure logic, no DOM, no Math.random).
// Evaluates cross-module evidence for 《다크 솔트》 Act I before main integration.
// Module-level QA passing is NOT main-game integration and NOT real-device proof:
// releaseReady additionally requires iPhone Safari + 390px portrait evidence.
// Numbers are test hypotheses until verified in the integrated game.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'cross-module-contract',
  device: 'real-device-required-for-release',
});

export const ACT1_BOSS_ID = 'blood_lord';
export const ACT1_BOSS_ALIAS = 'azgorath';
export const ACT1_BOSS_RECORD = 'boss_defeat:blood_lord';
export const SAVE_MAX_CHARS = 100000;
export const LEDGER_MAX_ENTRIES = 1000;

// Minimum dataset sizes expected from the Act I module set (BBB~EEE blocks).
export const REQUIRED_COUNTS = Object.freeze({
  storyChapters: 10,
  quests: 15,
  townNpcs: 12,
  companions: 3,
  humanoidEnemies: 6,
  catacombsWaves: 14,
  goddessBlessings: 8,
  achievements: 15,
  tutorialSteps: 5,
  animationClips: 46,
  ualSlots: 14,
});

const COUNT_KEYS = Object.freeze(Object.keys(REQUIRED_COUNTS));
const MAX_COUNT = 100000;

// --- descriptor snapshot: getters are never executed, accessors fail closed ---
function snapshot(value, depth = 0) {
  if (depth > 6) return { ok: false };
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false }; // sparse hole or accessor
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return { ok: false };
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false }; // accessor: do not invoke
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return { ok: false };
    out[key] = s.value;
  }
  // Non-enumerable accessors are also rejected without invoking them.
  for (const key of Object.getOwnPropertyNames(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (d && !('value' in d)) return { ok: false };
  }
  return { ok: true, value: out };
}

const isInt = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const isBool = (v) => v === true || v === false;

function check(id, pass, detail) {
  return Object.freeze({ id, pass: pass === true, detail });
}

/**
 * evidence = {
 *   counts: { storyChapters, quests, townNpcs, companions, humanoidEnemies,
 *             catacombsWaves, goddessBlessings, achievements, tutorialSteps,
 *             animationClips, ualSlots },
 *   save:   { version:'4.8', chars, ledgerEntries, migrationLossless, restoreOk },
 *   boss:   { id:'blood_lord', record:'boss_defeat:blood_lord', aliasMapped,
 *             defeatReceiptCount, endingWithoutEnrage },
 *   rewards:{ duplicatePayout, reconnectPayout, forgedRecordPayout },
 *   ual:    { slotCount:14, capeCosmeticOnly, mirrorPairsMatch },
 *   qa:     { passed, total },
 *   device: { iphoneSafari, portrait390 },
 * }
 */
export function evaluateIntegration(evidence) {
  const snap = snapshot(evidence);
  if (!snap.ok || snap.value === null || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return Object.freeze({
      ok: false, moduleReady: false, integrationReady: false, releaseReady: false,
      checks: Object.freeze([check('evidence-shape', false, '오염되거나 형식이 잘못된 증거')]),
      blockers: Object.freeze(['evidence-shape']),
      verification: VERIFICATION_LEVELS.module,
    });
  }
  const e = snap.value;
  const counts = (e.counts && typeof e.counts === 'object' && !Array.isArray(e.counts)) ? e.counts : {};
  const save = (e.save && typeof e.save === 'object') ? e.save : {};
  const boss = (e.boss && typeof e.boss === 'object') ? e.boss : {};
  const rewards = (e.rewards && typeof e.rewards === 'object') ? e.rewards : {};
  const ual = (e.ual && typeof e.ual === 'object') ? e.ual : {};
  const qa = (e.qa && typeof e.qa === 'object') ? e.qa : {};
  const device = (e.device && typeof e.device === 'object') ? e.device : {};

  const checks = [];

  for (const key of COUNT_KEYS) {
    const v = counts[key];
    checks.push(check(`count:${key}`,
      isInt(v, REQUIRED_COUNTS[key], MAX_COUNT),
      `${key} 최소 ${REQUIRED_COUNTS[key]}종 필요`));
  }
  // Unknown count keys are rejected: a typo must not silently drop a dataset.
  const unknown = Object.keys(counts).filter((k) => !COUNT_KEYS.includes(k));
  checks.push(check('count:unknown-keys', unknown.length === 0, '미등록 데이터셋 키 금지'));

  checks.push(check('save:version', save.version === '4.8', '세이브 스키마 v4.8'));
  checks.push(check('save:size',
    isInt(save.chars, 1, SAVE_MAX_CHARS), `저장본 ${SAVE_MAX_CHARS}자 이내 (복원 한도와 일치)`));
  checks.push(check('save:ledger',
    isInt(save.ledgerEntries, 0, LEDGER_MAX_ENTRIES), `영수증 장부 ${LEDGER_MAX_ENTRIES}건 이내`));
  checks.push(check('save:migration-lossless', save.migrationLossless === true, '구 세이브 무손실 이관'));
  checks.push(check('save:restore', save.restoreOk === true, '저장→재접속 복원 성공'));

  checks.push(check('boss:canonical-id', boss.id === ACT1_BOSS_ID, '보스 정본 ID blood_lord 단일'));
  checks.push(check('boss:record', boss.record === ACT1_BOSS_RECORD, '정본 격파 기록 boss_defeat:blood_lord'));
  checks.push(check('boss:alias-mapped', boss.aliasMapped === true, 'azgorath→blood_lord 단일 매핑'));
  checks.push(check('boss:exactly-once',
    boss.defeatReceiptCount === 1, '격파 보상 영수증 정확히 1건 (재접속 포함)'));
  checks.push(check('boss:ending-without-enrage',
    boss.endingWithoutEnrage === true, '격노 없이 격파해도 엔딩 컷신 발동'));

  checks.push(check('rewards:duplicate-zero', rewards.duplicatePayout === 0, '중복 지급 0'));
  checks.push(check('rewards:reconnect-zero', rewards.reconnectPayout === 0, '재접속 재지급 0'));
  checks.push(check('rewards:forged-zero', rewards.forgedRecordPayout === 0, '위조 기록 지급 0'));

  checks.push(check('ual:slots', ual.slotCount === 14, 'UAL 14슬롯'));
  checks.push(check('ual:cape-cosmetic', ual.capeCosmeticOnly === true, '망토 외형 전용 (저장 슬롯 아님)'));
  checks.push(check('ual:mirror-pairs', ual.mirrorPairsMatch === true, '좌우 거울 쌍 일치'));

  checks.push(check('qa:all-pass',
    isInt(qa.total, 1, MAX_COUNT) && qa.passed === qa.total, '모듈 QA 전수 통과'));

  const deviceChecks = [
    check('device:iphone-safari', device.iphoneSafari === true, '실기기 iPhone Safari 확인'),
    check('device:portrait-390', device.portrait390 === true, '390px 세로 화면 확인'),
  ];

  const integrationChecks = checks;
  const integrationReady = integrationChecks.every((c) => c.pass);
  const moduleReady = checks.find((c) => c.id === 'qa:all-pass').pass;
  const releaseReady = integrationReady && deviceChecks.every((c) => c.pass);
  const all = [...integrationChecks, ...deviceChecks];

  return Object.freeze({
    ok: integrationReady,
    moduleReady,
    integrationReady,
    releaseReady,
    checks: Object.freeze(all),
    blockers: Object.freeze(all.filter((c) => !c.pass).map((c) => c.id)),
    verification: releaseReady
      ? VERIFICATION_LEVELS.device
      : integrationReady ? VERIFICATION_LEVELS.integration : VERIFICATION_LEVELS.module,
  });
}

export function planIntegrationGate(evidence) {
  const r = evaluateIntegration(evidence);
  return Object.freeze({
    allowMergeToMain: false, // merging stays a DOT/CHOCO decision, never this module's
    allowIntegration: r.integrationReady,
    allowRelease: r.releaseReady,
    blockers: r.blockers,
    note: r.releaseReady
      ? '통합·실기기 증거 충족'
      : r.integrationReady
        ? '통합 계약 충족, 실기기 미검증이라 출시 차단'
        : '통합 계약 미충족',
  });
}

export function listRequiredCounts() {
  return Object.freeze({ ...REQUIRED_COUNTS });
}
