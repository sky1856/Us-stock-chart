// act3_endgame_contract_suite_v49.js — MMM10: MMM1~MMM9 3막·엔드게임 통합 계약 스위트
// 순수 ES module. DOM/Math.random/import 없음. MMM1~9 파일을 import하지 않는 독립 계약 검사.
// 데이터셋 규격(정본 id·세이브 한도·보스 기록·100층·룬/룬워드·정복자·멀티엔딩)을 한곳에서 fail-closed로 검사한다.

export const VERIFICATION_LEVELS = Object.freeze(['module', 'integration', 'device']);

export const CONTRACT = Object.freeze({
  moduleSlots: Object.freeze(['MMM1','MMM2','MMM3','MMM4','MMM5','MMM6','MMM7','MMM8','MMM9']),
  minEntryCountPerModule: 3,
  canonBosses: Object.freeze(['blood_lord', 'fallen_archbishop', 'abyss_avatar']),
  saveByteLimit: 100000,
  ledgerEntryLimit: 1000,
  riftFloorMin: 1,
  riftFloorMax: 100,
  runeCount: 24,
  runewordCount: 15,
  paragonNodeCount: 36,
  endingCount: 3,
  maxSafeMagnitude: 1000000000,
});

// ---------- fail-closed 안전 읽기 (getter 미실행) ----------
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function descriptorsOf(obj) {
  if (obj === null || typeof obj !== 'object') return null;
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null && !Array.isArray(obj)) return null;
  return Object.getOwnPropertyDescriptors(obj);
}

// 정확히 expected 키만, 전부 열거 가능 데이터 프로퍼티일 때만 값을 읽는다. accessor는 실행하지 않고 거부.
function readExact(obj, expectedKeys) {
  const d = descriptorsOf(obj);
  if (!d || Array.isArray(obj)) return null;
  const keys = Reflect.ownKeys(d);
  if (keys.length !== expectedKeys.length) return null;
  const out = {};
  for (const k of keys) {
    if (typeof k !== 'string' || FORBIDDEN_KEYS.has(k) || !expectedKeys.includes(k)) return null;
    const desc = d[k];
    if (!desc.enumerable || !('value' in desc)) return null; // getter/setter·비열거 거부, 미실행
    out[k] = desc.value;
  }
  return out;
}

// sparse·accessor·추가 프로퍼티 거부. 각 원소는 데이터 디스크립터로만 읽는다.
function readArray(arr, maxLen) {
  if (!Array.isArray(arr)) return null;
  const d = Object.getOwnPropertyDescriptors(arr);
  const lenDesc = d.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > maxLen) return null;
  const keys = Reflect.ownKeys(d);
  if (keys.length !== len + 1) return null; // sparse/추가키/심볼 거부
  const out = [];
  for (let i = 0; i < len; i++) {
    const desc = d[String(i)];
    if (!desc || !desc.enumerable || !('value' in desc)) return null;
    out.push(desc.value);
  }
  return out;
}

function isBoundedInt(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) &&
    Math.abs(v) <= CONTRACT.maxSafeMagnitude && v >= min && v <= max;
}
function isBoundedNum(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) &&
    Math.abs(v) <= CONTRACT.maxSafeMagnitude && v >= min && v <= max;
}
// 표시 이름: 한글 포함 필수. 숫자만/영어만인 이름 거부.
function isKoreanName(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= 40 &&
    /[가-힣]/.test(v) && !/^[0-9A-Za-z\s]+$/.test(v);
}
function isFileName(v) {
  return typeof v === 'string' && /^[a-z][a-z0-9_]*\.js$/.test(v) && v.length <= 80;
}

// ---------- 개별 계약 검사 ----------
function checkModules(raw, failures) {
  const mods = readArray(raw, 32);
  if (!mods || mods.length !== CONTRACT.moduleSlots.length) { failures.push('modules.count'); return; }
  const seenSlots = new Set(); const seenFiles = new Set();
  for (const m of mods) {
    const o = readExact(m, ['slot', 'file', 'entryCount', 'qaPass']);
    if (!o) { failures.push('modules.shape'); return; }
    if (!CONTRACT.moduleSlots.includes(o.slot) || seenSlots.has(o.slot)) { failures.push('modules.slot'); return; }
    if (!isFileName(o.file) || seenFiles.has(o.file)) { failures.push('modules.file'); return; }
    if (!isBoundedInt(o.entryCount, CONTRACT.minEntryCountPerModule, 100000)) { failures.push('modules.entryCount'); return; }
    if (o.qaPass !== true) { failures.push('modules.qaPass'); return; }
    seenSlots.add(o.slot); seenFiles.add(o.file);
  }
  if (seenSlots.size !== CONTRACT.moduleSlots.length) failures.push('modules.missingSlot');
}

function checkBosses(raw, failures) {
  const bosses = readArray(raw, 16);
  if (!bosses || bosses.length !== CONTRACT.canonBosses.length) { failures.push('bosses.count'); return; }
  const seen = new Set();
  for (const b of bosses) {
    const o = readExact(b, ['id', 'name', 'kills', 'bestTurns']);
    if (!o) { failures.push('bosses.shape'); return; }
    // 정본 id만 허용 (azgorath 등 구 별칭 거부), 중복 거부
    if (!CONTRACT.canonBosses.includes(o.id) || seen.has(o.id)) { failures.push('bosses.id'); return; }
    if (!isKoreanName(o.name)) { failures.push('bosses.name'); return; }
    if (!isBoundedInt(o.kills, 0, 1000000)) { failures.push('bosses.kills'); return; }
    // 기록 규칙: 미처치면 bestTurns=0, 처치했으면 1 이상
    if (o.kills === 0 ? o.bestTurns !== 0 : !isBoundedInt(o.bestTurns, 1, 100000)) {
      failures.push('bosses.bestTurns'); return;
    }
    seen.add(o.id);
  }
  if (seen.size !== CONTRACT.canonBosses.length) failures.push('bosses.missing');
}

function checkSave(raw, failures) {
  const o = readExact(raw, ['bytes', 'ledgerEntries']);
  if (!o) { failures.push('save.shape'); return; }
  if (!isBoundedInt(o.bytes, 0, CONTRACT.saveByteLimit)) failures.push('save.bytes');
  if (!isBoundedInt(o.ledgerEntries, 0, CONTRACT.ledgerEntryLimit)) failures.push('save.ledgerEntries');
}

function checkRift(raw, failures) {
  const o = readExact(raw, ['floors']);
  if (!o) { failures.push('rift.shape'); return; }
  const floors = readArray(o.floors, 200);
  if (!floors || floors.length !== CONTRACT.riftFloorMax) { failures.push('rift.count'); return; }
  let prevPower = -Infinity;
  for (let i = 0; i < floors.length; i++) {
    const f = readExact(floors[i], ['floor', 'power']);
    if (!f) { failures.push('rift.floorShape'); return; }
    if (f.floor !== CONTRACT.riftFloorMin + i) { failures.push('rift.floorSeq'); return; }
    if (!isBoundedNum(f.power, 0, 100000000)) { failures.push('rift.power'); return; }
    if (!(f.power > prevPower)) { failures.push('rift.monotonic'); return; } // 1~100층 단조 증가
    prevPower = f.power;
  }
}

function checkCounts(root, failures) {
  const runes = readExact(root.runes, ['runeCount', 'runewordCount']);
  if (!runes) failures.push('runes.shape');
  else {
    if (runes.runeCount !== CONTRACT.runeCount) failures.push('runes.runeCount');
    if (runes.runewordCount !== CONTRACT.runewordCount) failures.push('runes.runewordCount');
  }
  const paragon = readExact(root.paragon, ['nodeCount']);
  if (!paragon) failures.push('paragon.shape');
  else if (paragon.nodeCount !== CONTRACT.paragonNodeCount) failures.push('paragon.nodeCount');
}

function checkEndings(raw, failures) {
  const endings = readArray(raw, 16);
  if (!endings || endings.length !== CONTRACT.endingCount) { failures.push('endings.count'); return; }
  const seen = new Set();
  for (const e of endings) {
    const o = readExact(e, ['id', 'name', 'unlocked']);
    if (!o) { failures.push('endings.shape'); return; }
    if (typeof o.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(o.id) || seen.has(o.id)) {
      failures.push('endings.id'); return;
    }
    if (!isKoreanName(o.name)) { failures.push('endings.name'); return; }
    if (typeof o.unlocked !== 'boolean') { failures.push('endings.unlocked'); return; }
    seen.add(o.id);
  }
}

// ---------- 공개 API ----------
export function evaluate(dataset) {
  const failures = [];
  const root = readExact(dataset,
    ['modules', 'bosses', 'save', 'rift', 'runes', 'paragon', 'endings', 'verification']);
  if (!root) {
    return { ok: false, moduleReady: false, releaseReady: false, failures: ['dataset.shape'] };
  }
  checkModules(root.modules, failures);
  checkBosses(root.bosses, failures);
  checkSave(root.save, failures);
  checkRift(root.rift, failures);
  checkCounts(root, failures);
  checkEndings(root.endings, failures);

  const ver = readExact(root.verification, ['level', 'deviceVerified']);
  let deviceVerified = false;
  if (!ver || !VERIFICATION_LEVELS.includes(ver.level) || typeof ver.deviceVerified !== 'boolean') {
    failures.push('verification.shape');
  } else {
    deviceVerified = ver.deviceVerified === true && ver.level === 'device';
    if (ver.deviceVerified && ver.level !== 'device') failures.push('verification.levelMismatch');
  }

  const moduleReady = failures.length === 0;
  // moduleReady와 releaseReady 분리: 실기기 미검증이면 출시 차단
  const releaseReady = moduleReady && deviceVerified;
  return { ok: moduleReady, moduleReady, releaseReady, deviceVerified, failures };
}

export function planGate(dataset) {
  const r = evaluate(dataset);
  const blockers = [...r.failures];
  if (r.moduleReady && !r.deviceVerified) blockers.push('release.deviceUnverified');
  return {
    moduleReady: r.moduleReady,
    releaseReady: r.releaseReady,
    canRequestReview: r.moduleReady,   // 닷 검수 요청 가능 여부 (머지 아님)
    canRelease: r.releaseReady,
    blockers,
  };
}

// 통합/QA용 정본 픽스처 (호출마다 새 객체, 결정론)
export function canonicalDataset() {
  return {
    modules: CONTRACT.moduleSlots.map((slot, i) => ({
      slot, file: `mmm${i + 1}_module_v49.js`, entryCount: 10, qaPass: true,
    })),
    bosses: [
      { id: 'blood_lord', name: '피의 군주', kills: 1, bestTurns: 12 },
      { id: 'fallen_archbishop', name: '타락한 대주교', kills: 0, bestTurns: 0 },
      { id: 'abyss_avatar', name: '심연의 화신', kills: 0, bestTurns: 0 },
    ],
    save: { bytes: 50000, ledgerEntries: 500 },
    rift: { floors: Array.from({ length: 100 }, (_, i) => ({ floor: i + 1, power: (i + 1) * 10 })) },
    runes: { runeCount: 24, runewordCount: 15 },
    paragon: { nodeCount: 36 },
    endings: [
      { id: 'ending_dawn', name: '새벽 엔딩', unlocked: false },
      { id: 'ending_salt', name: '소금 엔딩', unlocked: false },
      { id: 'ending_abyss', name: '심연 엔딩', unlocked: false },
    ],
    verification: { level: 'module', deviceVerified: false },
  };
}
