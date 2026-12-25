// EEE10: 1막 출시 준비 QA — 전체 데이터·세이브 이관·14슬롯·보스 아레나 정합성 일괄 계약 테스트 (순수 로직)
// 숫자/기준은 테스트 가설이며 본편 통합·실기기 검증과 구분한다.
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-contract-only',
  integration: 'main-game-integration-unverified',
  device: 'real-device-unverified',
});

export const ACT1_BOSS_ID = 'blood_lord';
export const ACT1_BOSS_ALIAS = 'azgorath';
export const ACT1_BOSS_RECORD = 'boss_defeat:blood_lord';
export const SAVE_MAX_CHARS = 100000;
export const LEDGER_MAX = 1000;
export const SAVE_FROM_VERSIONS = Object.freeze(['4.5', '4.6', '4.7']);
export const SAVE_TO_VERSION = '4.8';

export const SLOT14 = Object.freeze([
  'face', 'hair', 'helm', 'chest', 'shoulderL', 'shoulderR', 'gauntletL', 'gauntletR',
  'belt', 'greaveL', 'greaveR', 'cape', 'weaponR', 'offhandL',
]);

// 1막 데이터셋 최소 개수 계약 (라벨은 한글)
export const REQUIRED_DATASETS = Object.freeze([
  { id: 'zones', label: '구역', minCount: 6 },
  { id: 'quests', label: '퀘스트', minCount: 15 },
  { id: 'npcs', label: '마을 주민', minCount: 12 },
  { id: 'monsters', label: '몬스터', minCount: 10 },
  { id: 'gear', label: '장비', minCount: 30 },
  { id: 'cutscenes', label: '컷신', minCount: 4 },
  { id: 'audioCues', label: '소리 신호', minCount: 20 },
  { id: 'collectibles', label: '수집품', minCount: 15 },
  { id: 'storyChapters', label: '스토리 챕터', minCount: 10 },
  { id: 'dungeonWaves', label: '던전 웨이브', minCount: 10 },
  { id: 'companions', label: '동료', minCount: 3 },
  { id: 'blessings', label: '여신 축복', minCount: 8 },
].map(Object.freeze));

export const BOSS_PHASE_THRESHOLDS = Object.freeze([70, 40]); // 페이즈 전환 HP%
export const BOSS_ENRAGE = Object.freeze({ hpPct: 15, seconds: 300 });

const DATASET_IDS = new Set(REQUIRED_DATASETS.map((d) => d.id));
const HANGUL = /[가-힣]/;

// descriptor 전용 깊은 스냅샷: getter 미실행, sparse/순환/과대 거부
function snap(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  if (typeof value !== 'object' || depth > 6 || seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > 500) return { ok: false };
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !('value' in desc)) return { ok: false }; // hole/accessor
        const s = snap(desc.value, depth + 1, seen);
        if (!s.ok) return { ok: false };
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) return { ok: false }; // accessor 거부, getter 미실행
      const s = snap(desc.value, depth + 1, seen);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    return { ok: true, value: out };
  } finally { seen.delete(value); }
}
const isInt = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;

export function validateCatalog(catalog = REQUIRED_DATASETS) {
  const s = snap(catalog);
  if (!s.ok || !Array.isArray(s.value) || s.value.length !== REQUIRED_DATASETS.length) return { ok: false, reason: 'catalog-shape' };
  const ids = new Set();
  for (const d of s.value) {
    if (!d || typeof d !== 'object' || !DATASET_IDS.has(d.id) || ids.has(d.id)) return { ok: false, reason: 'dataset-id' };
    if (typeof d.label !== 'string' || !HANGUL.test(d.label)) return { ok: false, reason: 'dataset-label' };
    if (!isInt(d.minCount, 1, 10000)) return { ok: false, reason: 'dataset-min' };
    ids.add(d.id);
  }
  return { ok: true, count: ids.size };
}
export function getDataset(id) {
  return REQUIRED_DATASETS.find((d) => d.id === id) || null;
}
export function listDatasets() { return REQUIRED_DATASETS.map((d) => ({ ...d })); }

// 입력: { datasets:{id:count}, save:{fromVersion,toVersion,lossless,serializedChars,records,receipts},
//         slots:[14], boss:{id,record,phaseThresholds,enrageHpPct,enrageSeconds,arenaRadiusM,pillars},
//         qa:{passed,total}, device:{iphoneSafariVerified,portrait390Verified} }
export function evaluateReadiness(input) {
  const s = snap(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) {
    return { ok: false, reason: 'input-shape', moduleReady: false, releaseReady: false, checks: [], blockers: ['입력 형식'] };
  }
  const v = s.value;
  const checks = [];
  const add = (id, label, pass, critical = true) => checks.push({ id, label, pass: !!pass, critical });

  // 데이터셋
  const ds = v.datasets && typeof v.datasets === 'object' && !Array.isArray(v.datasets) ? v.datasets : {};
  for (const d of REQUIRED_DATASETS) add(`dataset:${d.id}`, `${d.label} 데이터`, isInt(ds[d.id], d.minCount, 100000));
  add('dataset:no-unknown', '미등록 데이터셋 없음', Object.keys(ds).every((k) => DATASET_IDS.has(k)));

  // 세이브 이관
  const sv = v.save && typeof v.save === 'object' ? v.save : {};
  add('save:from', '이전 세이브 버전', SAVE_FROM_VERSIONS.includes(sv.fromVersion));
  add('save:to', '이관 대상 버전', sv.toVersion === SAVE_TO_VERSION);
  add('save:lossless', '손실 없는 이관', sv.lossless === true);
  add('save:size', '저장 크기 한도', isInt(sv.serializedChars, 1, SAVE_MAX_CHARS));
  add('save:records', '기록 장부 한도', isInt(sv.records, 0, LEDGER_MAX));
  add('save:receipts', '영수증 장부 한도', isInt(sv.receipts, 0, LEDGER_MAX));

  // 14슬롯: 정확히 같은 집합, 중복 없음, cape 외형 전용 표기
  const slots = Array.isArray(v.slots) ? v.slots : [];
  add('slots:count', '14슬롯 개수', slots.length === 14 && new Set(slots).size === 14);
  add('slots:set', '14슬롯 구성', SLOT14.every((x) => slots.includes(x)));
  add('slots:cape-cosmetic', '망토 외형 전용', v.capeCosmeticOnly === true);

  // 보스 아레나
  const b = v.boss && typeof v.boss === 'object' ? v.boss : {};
  add('boss:id', '보스 정본 아이디', b.id === ACT1_BOSS_ID); // 별칭 azgorath 직접 사용 거부
  add('boss:record', '보스 완료 기록', b.record === ACT1_BOSS_RECORD);
  add('boss:phases', '보스 페이즈 경계', Array.isArray(b.phaseThresholds)
    && b.phaseThresholds.length === 2 && b.phaseThresholds[0] === 70 && b.phaseThresholds[1] === 40);
  add('boss:enrage', '보스 격노 조건', b.enrageHpPct === BOSS_ENRAGE.hpPct && b.enrageSeconds === BOSS_ENRAGE.seconds);
  add('boss:arena', '보스 아레나 규격', typeof b.arenaRadiusM === 'number' && b.arenaRadiusM >= 10 && b.arenaRadiusM <= 40
    && isInt(b.pillars, 2, 8));

  // QA 집계
  const qa = v.qa && typeof v.qa === 'object' ? v.qa : {};
  add('qa:all-pass', '모듈 QA 전수 통과', isInt(qa.total, 1, 100000) && qa.passed === qa.total);

  // 실기기: 모듈 준비와 출시 준비를 분리 (미검증이면 출시 차단)
  const dev = v.device && typeof v.device === 'object' ? v.device : {};
  add('device:iphone', '아이폰 실기기 확인', dev.iphoneSafariVerified === true);
  add('device:portrait', '세로 화면 확인', dev.portrait390Verified === true);

  const moduleChecks = checks.filter((c) => !c.id.startsWith('device:'));
  const moduleReady = moduleChecks.every((c) => c.pass);
  const releaseReady = checks.every((c) => c.pass);
  const passed = checks.filter((c) => c.pass).length;
  return {
    ok: true,
    moduleReady,
    releaseReady,
    score: Math.round((passed / checks.length) * 100),
    passed, total: checks.length,
    checks,
    blockers: checks.filter((c) => !c.pass).map((c) => c.label),
    verification: VERIFICATION_LEVELS,
  };
}

// 출시 게이트: 모듈 준비만으로 출시 허용하지 않음
export function planReleaseGate(input) {
  const r = evaluateReadiness(input);
  if (!r.ok) return { ok: false, allowRelease: false, reason: r.reason, blockers: r.blockers };
  return {
    ok: true,
    allowRelease: r.releaseReady,
    moduleReady: r.moduleReady,
    score: r.score,
    blockers: r.blockers,
    note: r.releaseReady ? '출시 가능' : (r.moduleReady ? '모듈 준비 완료, 실기기 확인 전 출시 불가' : '모듈 계약 미충족'),
  };
}
