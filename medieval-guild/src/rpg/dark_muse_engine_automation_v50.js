// dark_muse_engine_automation_v50.js — 다크뮤즈엔진 자동화 레이어 (신규, 본편 미연결)
//
// 블록공장(#449) 위에 얹는 자동화: 설계도 큐를 넣으면
// 1) 완료 체크포인트를 건너뛰고(재개), 2) 실패 1건이 전체를 막지 않게 격리하고,
// 3) 최대 50건씩 자동 배치로 찍고, 4) QA 실행 명령 매니페스트를 만들고,
// 5) 실행 결과(성공/실패)를 온라인 학습해 종류별 우선순위 가중치를 조정한다.
// 학습은 가벼운 온라인 로지스틱식 가중치 갱신이다. 외부 모델·네트워크 없이
// 결정론적으로 동작하며, 같은 큐+상태는 항상 같은 계획을 낸다.
// 완료 기록 계약(DOT #453 보완): 파일 생성(계획)만으로는 완료가 아니다.
// runAutomation이 반환하는 체크포인트는 생성분을 pendingIds로만 기록하고
// completedIds에는 넣지 않는다. 두 파일이 실제로 저장되고 내용 지문이
// 검증되고 QA가 통과했다는 영수증(receipt)을 confirmAutomationCompletion이
// 확인한 뒤에만 completedIds에 기록한다. 쓰기 직전/도중 중단돼도 체크포인트
// 재개 시 pending분은 already-completed로 건너뛰지 않고 다시 생성한다.
// 순수 ES module: DOM/Math.random/네트워크/파일시스템 접근 없음.
// Node 20 실행 전제: medieval-guild/package.json "type": "module" 범위.
// qaCommands(node medieval-guild/qa/test_*.js)는 그 범위 안에서만 동작한다.
// 파일 쓰기·QA 실행은 deps로 주입받는 executeAutomationRun 러너 몫이다.
// 조립형 설계도 의존성(DOT 통합 보완): 조립 엔진은 직접 import하지 않고
// deps({createBuiltinRegistry, planAssembly} 또는 deps.assembly)로 주입받아
// 큐 검증(validateBlueprint)과 배치 생성(generateBatch) 양쪽에 같은
// 의존성을 그대로 전달한다. 한쪽에만 넘기면 정상 조립 설계도가 큐에서
// deps-missing으로 빠지므로, 두 경로가 같은 추출 결과를 공유한다.
// 경로·revision·용량 계약(DOT P0): 배치 크기와 무관하게 전체 큐 ready
// 항목의 출력 경로를 사전 검증해 충돌 항목은 어느 하나도 생성하지 않는다.
// 완료는 id만이 아니라 정규화 설계도 revision 지문과 함께 기록해, 같은
// id의 설계 변경은 재생성하고 동일 revision만 건너뛴다(revision 없는
// 구버전 완료는 호환을 위해 건너뛰되 legacy-missing으로 표기한다).
// completed/pending/failures/revisions는 각 1000 상한이며, 초과 예정이면
// 조용히 버리지 않고 automation-state-capacity로 사전 거부한다(상태 불변,
// 운영자가 아카이브/분할한 뒤 재개).
// 경로 소유권 계약(DOT #453 P0 운영 재개 + pending 소유권 보완):
// 예약(claim)과 검증된 소유권을 분리한다. pendingOwners는 순수 계획이
// 만든 경로 예약일 뿐 소유권이 아니다: 다음 실행 큐에 이전 설계도가
// 없어도 다른 id가 같은 출력 경로를 주장하면 duplicate-file로 거부하고
// 같은 id의 fileBase 변경은 ownership-conflict로 거부하는 용도로만
// 쓰며, overwrite 증거로는 절대 쓰지 않는다. 거부된 실행·쓰지 않은
// 파일(no-write)은 영수증을 만들지 않으므로, 거부 -> checkpoint ->
// 재시도를 반복해도 미소유 기존 파일은 계속 거부되고 불변이다.
// 검증된 소유권은 두 가지만이다: (1) completedOwners — 두 파일 저장+
// 지문 검증+QA 영수증으로 완료 확인된 항목(재생성 중에도 유지),
// (2) pendingWriteReceipts — executeAutomationRun이 실제로 쓰고 파일별
// 내용 검증까지 마친 파일만 {path, fingerprint}로 기록한 per-file
// 영수증(부분 쓰기 중단 시 쓴 파일만). 소유권 기록이 없는 구버전
// checkpoint는 경로를 알 수 없어 이 검사를 적용할 수 없으므로, 아래
// 신규 파일-only 러너 계약이 기존 파일을 덮지 않는 마지막 방어선이다.
// 러너 쓰기 계약(RUNNER_WRITE_CONTRACT): 기본은 신규 파일-only다.
// executeAutomationRun은 writeFile(path, content, options)를 호출하며
// options.mode='create-only'인 파일은 러너가 기존 파일이 있으면
// 원자적으로 실패시켜야 한다(truncate 금지). 기존 파일 덮어쓰기는
// 파일별로 검증된 소유권(completedOwners 또는 pendingWriteReceipts의
// 해당 파일 영수증)이 있거나, 신뢰된 소유권/승인 매니페스트
// (deps.trustedOwnershipManifest entries의 id·path·revision 일치)가
// 있을 때만 options.mode='overwrite-owned'로 허용한다. pendingOwners
// 예약만으로는 허용하지 않는다. deps.readFile(path)를 주면 영수증/
// 완료 지문과 현재 파일 내용 지문이 일치할 때만 덮어쓴다(변조 방어).
// 항목의 두 파일은 쓰기 전에 모두 검사하므로, 한쪽이 거부되면 다른
// 쪽도 쓰지 않는다(mixed partial write 방지).
// deps.fileExists(path) 또는 deps.existingPaths를 주면 쓰기 전에 기존
// 파일을 검사해 소유권/매니페스트 없는 기존 파일은 건별 거부한다.
// 용량 사전 거부 계약: executeAutomationRun은 생성·쓰기 전에 완료 상한
// 초과를 판정해, 거부 시 write 0·pendingIds/runs 등 반환 state가 입력
// checkpoint와 동일하다(생성분이 pending으로 새지 않는다).

import {
  VERIFICATION_LEVELS, snapshotData, isPlainObject, isId, isInt,
  isFiniteNumber, fail, clampNumber, hashString32,
} from './common_module_core_v49.js';
import {
  FACTORY_VERSION, BLUEPRINT_KINDS, MAX_BATCH, WRITE_POLICY,
  validateBlueprint, generateBatch,
} from './block_factory_generator_v49.js';

export { VERIFICATION_LEVELS };
export const ENGINE_NAME_KO = '다크뮤즈엔진';
export const MODULE_ID = 'dark_muse_engine_automation_v50';
export const MODULE_VERSION = '0.5.6';
export const BLOCK_META = Object.freeze({
  moduleId: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'automation',
  purity: 'pure-plan+injected-lifecycle',
  lifecycle: 'plan-write-verify-qa-confirm',
  dependencies: Object.freeze(['common_module_core_v49', 'block_factory_generator_v49']),
  assemblyDeps: 'injected-same-to-queue-validate-and-batch-generate',
  completionRule: 'completed-only-after-write-verify-qa-receipt',
  pathCollisionRule: 'whole-queue-ready-output-paths-prechecked-colliding-items-never-generated',
  revisionRule: 'completed-revision-fingerprint-changed-regenerates-legacy-missing-skips',
  capacityPolicy: 'per-array-cap-1000-fail-closed-no-silent-drop-archive-or-split-to-resume',
  pathOwnershipRule: 'pending-owners-are-claims-only-block-cross-id-path-claims-never-overwrite-evidence',
  provenOwnershipRule: 'completed-owners-or-per-file-write-receipts-only-denied-and-no-write-mint-no-receipt',
  runnerWriteRule: 'new-file-only-atomic-create-only-by-default-overwrite-only-proven-per-file-receipt-or-trusted-manifest',
  capacityPrecheckRule: 'execute-rejects-before-generation-write-zero-state-unchanged',
});
export const AUTOMATION_VERSION = `dark-muse-engine-v${MODULE_VERSION}`;
export const MAX_QUEUE = 500;
export const DEFAULT_MAX_RETRIES = 2;
// 상태 용량 정책: 각 배열/맵 상한 1000. snapshot은 상한 초과를 shape가
// 아닌 capacity로 판정할 수 있게 2000까지 읽는다. 초과 시 자동 삭제·
// 아카이브로 조용히 버리지 않고 사전 거부하며 상태는 바꾸지 않는다.
export const MAX_STATE_IDS = 1000;
export const MAX_COMPLETED_IDS = MAX_STATE_IDS;
export const MAX_PENDING_IDS = MAX_STATE_IDS;
export const MAX_FAILURE_RECORDS = MAX_STATE_IDS;
export const MAX_COMPLETED_REVISIONS = MAX_STATE_IDS;
export const STATE_SNAPSHOT_MAX_ARRAY_LENGTH = 2000;
export const MAX_PATH_OWNERS = MAX_STATE_IDS;
// 러너 계약 정본: writeFile(path, content, options). create-only는
// 기존 파일이 있으면 실패해야 하고, overwrite-owned만 덮어쓸 수 있다.
export const RUNNER_WRITE_CONTRACT = Object.freeze({
  mode: WRITE_POLICY.mode,
  defaultWriteMode: 'create-only',
  overwriteWriteMode: 'overwrite-owned',
  overwriteRequires: WRITE_POLICY.overwriteRequires,
  pendingClaimIsOverwriteEvidence: false,
  deniedOrNoWriteGrantsOverwrite: false,
  atomicCreateOnly: 'create-only must fail atomically if the file exists; never truncate',
  overwriteFailure: 'overwrite-owned must not truncate the existing file on failure',
  perFileReceipt: 'state.pendingWriteReceipts[id].files[{path,fingerprint}] minted only after write+verify of that file',
  trustedManifest: 'deps.trustedOwnershipManifest.entries[{id,path,revision}]',
  existingFileProbe: 'deps.fileExists(path) or deps.existingPaths',
  existingContentProbe: 'optional deps.readFile(path) fingerprint must match proven receipt/completed fingerprint',
});
const FILE_BASE_PATTERN = /^[a-z][a-z0-9_]{1,60}$/;
// 구버전 pending 객체도 재개할 수 있게 직전 버전만 함께 받는다.
const ACCEPTED_PENDING_VERSIONS = Object.freeze([
  'dark-muse-engine-v0.5.6', 'dark-muse-engine-v0.5.5',
]);
const FINGERPRINT_PATTERN = /^[0-9]+:[0-9a-f]{8}$/;
const REVISION_PATTERN = /^[0-9]+:[0-9a-f]{8}:[0-9a-f]{8}$/;
const WEIGHT_MIN = 0.5;
const WEIGHT_MAX = 2;
const LEARNING_RATE = 0.1;

function defaultWeights() {
  return Object.fromEntries(BLUEPRINT_KINDS.map((kind) => [kind, 1]));
}

export function createAutomationState() {
  return Object.freeze({
    version: AUTOMATION_VERSION,
    completedIds: Object.freeze([]),
    completedRevisions: Object.freeze({}), // {id: 정규화 설계도 revision 지문}
    completedOwners: Object.freeze({}), // 검증된 소유권 {id:{fileBase,revision,files?}} (완료/재생성 중)
    pendingIds: Object.freeze([]), // 생성됐지만 쓰기·검증·QA 미확인 (완료 아님)
    pendingOwners: Object.freeze({}), // 경로 예약(claim)만 {id:{fileBase,revision}} — 소유권 아님
    pendingWriteReceipts: Object.freeze({}), // 검증된 per-file 영수증 {id:{fileBase,revision,files:[{path,fingerprint}]}}
    failures: Object.freeze([]), // [{id, reason, attempts}]
    weights: Object.freeze(defaultWeights()),
    runs: 0,
  });
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value === undefined ? null : value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const parts = [];
  for (const key of Object.keys(value).sort()) {
    if (value[key] === undefined) continue;
    parts.push(`${JSON.stringify(key)}:${stableStringify(value[key])}`);
  }
  return `{${parts.join(',')}}`;
}

// 설계도 revision 지문: 정규화된 설계도(validateBlueprint 결과)의 키 순서와
// 무관한 JSON을 해시한다. 같은 id라도 설계가 바뀌면 지문이 달라져 재생성
// 대상이 되고, 동일 설계는 같은 지문이라 건너뛴다.
export function fingerprintBlueprint(blueprint) {
  if (!isPlainObject(blueprint)) return null;
  const stable = stableStringify(blueprint);
  const first = fingerprintFileContent(stable);
  const second = fingerprintFileContent(`dark-muse-blueprint-revision-v1|${stable}`);
  if (!first || !second) return null;
  return `${stable.length}:${first.split(':')[1]}:${second.split(':')[1]}`;
}

function outputPaths(blueprint) {
  return [
    `medieval-guild/src/rpg/${blueprint.fileBase}.js`,
    `medieval-guild/qa/test_${blueprint.fileBase}.js`,
  ];
}

function ownerPaths(owner) {
  return outputPaths({ fileBase: owner.fileBase });
}

// 파일별 지문 목록 정규화: 해당 fileBase의 모듈/QA 경로 부분집합만,
// 경로 중복 없이 허용한다. 어긋나면 null(fail-closed).
function normalizeOwnerFiles(rawFiles, fileBase) {
  if (!Array.isArray(rawFiles) || rawFiles.length < 1 || rawFiles.length > 2) return null;
  const allowed = outputPaths({ fileBase });
  const seen = new Set();
  const files = [];
  for (const file of rawFiles) {
    if (!isPlainObject(file) || !allowed.includes(file.path) || seen.has(file.path)
      || typeof file.fingerprint !== 'string'
      || !FINGERPRINT_PATTERN.test(file.fingerprint)) return null;
    seen.add(file.path);
    files.push({ path: file.path, fingerprint: file.fingerprint });
  }
  return files;
}

// checkpoint 소유권/예약 맵 정규화: 키는 허용 id만, 값은
// {fileBase, revision|null}만 허용한다. allowFiles(completedOwners만)는
// 검증된 파일 지문을 함께 보존한다. pendingOwners 예약에 files 같은
// 추가 필드가 있어도 버린다 — 예약은 영수증으로 승격되지 않는다.
// 구버전 상태의 누락은 빈 맵으로 취급한다(경로 미상, 신규 파일-only
// 계약으로 방어).
function normalizeOwners(raw, allowedIds, allowFiles = false) {
  if (raw === undefined) return {};
  if (!isPlainObject(raw) || Object.keys(raw).length > MAX_PATH_OWNERS) return null;
  const owners = {};
  for (const [id, owner] of Object.entries(raw)) {
    if (!isId(id) || !allowedIds.includes(id) || !isPlainObject(owner)
      || typeof owner.fileBase !== 'string'
      || !FILE_BASE_PATTERN.test(owner.fileBase)
      || !(owner.revision === null || owner.revision === undefined
        || (typeof owner.revision === 'string'
          && REVISION_PATTERN.test(owner.revision)))) return null;
    const normalized = { fileBase: owner.fileBase, revision: owner.revision ?? null };
    if (allowFiles && owner.files !== undefined) {
      const files = normalizeOwnerFiles(owner.files, owner.fileBase);
      if (!files || files.length !== 2) return null;
      normalized.files = files;
    }
    owners[id] = normalized;
  }
  return owners;
}

// 검증된 per-file 쓰기 영수증 정규화: pending id만, fileBase 경로의
// 파일 지문 1~2개만 허용한다. 이 맵은 executeAutomationRun이 실제로
// 쓰고 검증한 파일에 대해서만 만들며, 순수 계획·거부·no-write는
// 만들지 않는다.
function normalizeWriteReceipts(raw, pendingIds) {
  if (raw === undefined) return {};
  if (!isPlainObject(raw) || Object.keys(raw).length > MAX_PATH_OWNERS) return null;
  const receipts = {};
  for (const [id, receipt] of Object.entries(raw)) {
    if (!isId(id) || !pendingIds.includes(id) || !isPlainObject(receipt)
      || typeof receipt.fileBase !== 'string'
      || !FILE_BASE_PATTERN.test(receipt.fileBase)
      || !(receipt.revision === null || receipt.revision === undefined
        || (typeof receipt.revision === 'string'
          && REVISION_PATTERN.test(receipt.revision)))) return null;
    const files = normalizeOwnerFiles(receipt.files, receipt.fileBase);
    if (!files) return null;
    receipts[id] = {
      fileBase: receipt.fileBase, revision: receipt.revision ?? null, files,
    };
  }
  return receipts;
}

function pruneWriteReceipts(receipts, ids) {
  const kept = {};
  for (const id of ids) {
    if (receipts[id]) kept[id] = receipts[id];
  }
  return kept;
}

function pruneOwners(owners, ids) {
  const kept = {};
  for (const id of ids) {
    if (owners[id]) kept[id] = owners[id];
  }
  return kept;
}

function normalizeState(raw) {
  if (raw === undefined || raw === null) return { ok: true, state: createAutomationState() };
  const snap = snapshotData(raw, {
    maxArrayLength: STATE_SNAPSHOT_MAX_ARRAY_LENGTH, maxDepth: 6, maxKeys: 2000,
  });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('automation-state-shape');
  const s = snap.value;
  const completedIds = s.completedIds ?? [];
  const completedRevisionsIn = s.completedRevisions ?? {};
  const pendingIds = s.pendingIds ?? [];
  const completedOwnersIn = s.completedOwners ?? {};
  const pendingOwnersIn = s.pendingOwners ?? {};
  const pendingWriteReceiptsIn = s.pendingWriteReceipts ?? {};
  const failures = s.failures ?? [];
  const weightsIn = s.weights ?? {};
  if ((Array.isArray(completedIds) && completedIds.length > MAX_COMPLETED_IDS)
    || (Array.isArray(pendingIds) && pendingIds.length > MAX_PENDING_IDS)
    || (Array.isArray(failures) && failures.length > MAX_FAILURE_RECORDS)
    || (isPlainObject(completedRevisionsIn)
      && Object.keys(completedRevisionsIn).length > MAX_COMPLETED_REVISIONS)
    || (isPlainObject(completedOwnersIn)
      && Object.keys(completedOwnersIn).length > MAX_PATH_OWNERS)
    || (isPlainObject(pendingOwnersIn)
      && Object.keys(pendingOwnersIn).length > MAX_PATH_OWNERS)
    || (isPlainObject(pendingWriteReceiptsIn)
      && Object.keys(pendingWriteReceiptsIn).length > MAX_PATH_OWNERS)) {
    return fail('automation-state-capacity');
  }
  if (!Array.isArray(completedIds) || !completedIds.every((id) => isId(id))
    || new Set(completedIds).size !== completedIds.length
    || !Array.isArray(pendingIds) || !pendingIds.every((id) => isId(id))
    || new Set(pendingIds).size !== pendingIds.length
    || pendingIds.some((id) => completedIds.includes(id))
    || !Array.isArray(failures) || !isPlainObject(weightsIn)
    || !isPlainObject(completedRevisionsIn)
    || !isInt(s.runs ?? 0, 0, 1000000)) return fail('automation-state-shape');
  const completedRevisions = {};
  for (const [id, revision] of Object.entries(completedRevisionsIn)) {
    // revision은 완료된 id에만 붙는다. 구버전 상태는 항목이 없을 수 있고
    // (legacy-missing), 그 경우 완료 건너뜀을 유지한다.
    if (!isId(id) || !completedIds.includes(id)
      || typeof revision !== 'string' || !REVISION_PATTERN.test(revision)) {
      return fail('automation-state-shape');
    }
    completedRevisions[id] = revision;
  }
  // completedOwners는 검증된 소유권이라 재생성으로 pending이 된 id의
  // 항목도 유지된다(부분 쓰기 중단 후 재개에서 자기 파일 증거 유지).
  const completedOwners = normalizeOwners(
    Array.isArray(completedIds) && Array.isArray(pendingIds)
      ? completedOwnersIn : null,
    [...(completedIds ?? []), ...(pendingIds ?? [])], true,
  );
  const pendingOwners = normalizeOwners(
    Array.isArray(pendingIds) ? pendingOwnersIn : null, pendingIds ?? [],
  );
  const pendingWriteReceipts = normalizeWriteReceipts(
    Array.isArray(pendingIds) ? pendingWriteReceiptsIn : null, pendingIds ?? [],
  );
  if (!completedOwners || !pendingOwners || !pendingWriteReceipts) {
    return fail('automation-state-shape');
  }
  // 소유권 무결성: 같은 fileBase를 다른 id가 completed/pending 양쪽에서
  // 주장하는 checkpoint는 위조/손상으로 보고 거부한다. owner revision이
  // completedRevisions와 어긋나도 거부하고, 한쪽만 있으면 채워 맞춘다.
  const ownerByFileBase = new Map();
  for (const owners of [completedOwners, pendingOwners, pendingWriteReceipts]) {
    for (const [id, owner] of Object.entries(owners)) {
      const prior = ownerByFileBase.get(owner.fileBase);
      if (prior && prior !== id) return fail('automation-state-shape');
      ownerByFileBase.set(owner.fileBase, id);
    }
  }
  // 영수증은 같은 id의 예약/검증 소유권과 fileBase가 어긋나면 거부한다.
  for (const [id, receipt] of Object.entries(pendingWriteReceipts)) {
    for (const owners of [completedOwners, pendingOwners]) {
      if (owners[id] && owners[id].fileBase !== receipt.fileBase) {
        return fail('automation-state-shape');
      }
    }
  }
  for (const [id, owner] of Object.entries(completedOwners)) {
    if (owner.revision && completedRevisions[id]
      && owner.revision !== completedRevisions[id]) {
      return fail('automation-state-shape');
    }
    // 재생성으로 pending이 된 id는 완료 revision을 되살리지 않는다
    // (completedRevisions는 완료 id 전용, 소유권 증거는 owners에 남음).
    if (owner.revision && completedIds.includes(id)
      && !completedRevisions[id]) {
      completedRevisions[id] = owner.revision;
    }
  }
  const weights = defaultWeights();
  for (const kind of BLUEPRINT_KINDS) {
    const w = weightsIn[kind] ?? 1;
    if (!isFiniteNumber(w, WEIGHT_MIN, WEIGHT_MAX)) return fail('automation-state-shape');
    weights[kind] = w;
  }
  const cleanFailures = [];
  for (const f of failures) {
    if (!isPlainObject(f) || !isId(f.id) || typeof f.reason !== 'string'
      || f.reason.length === 0 || f.reason.length > 80
      || !isInt(f.attempts, 1, 100)) return fail('automation-state-shape');
    cleanFailures.push({ id: f.id, reason: f.reason, attempts: f.attempts });
  }
  if (new Set(cleanFailures.map((f) => f.id)).size !== cleanFailures.length) {
    return fail('automation-state-shape');
  }
  return {
    ok: true,
    state: {
      version: AUTOMATION_VERSION,
      completedIds: completedIds.slice(),
      completedRevisions,
      completedOwners,
      pendingIds: pendingIds.slice(),
      pendingOwners,
      pendingWriteReceipts,
      failures: cleanFailures,
      weights,
      runs: s.runs ?? 0,
    },
  };
}

function normalizeOptions(raw) {
  if (raw === undefined || raw === null) {
    return { ok: true, options: { maxRetries: DEFAULT_MAX_RETRIES, batchSize: MAX_BATCH } };
  }
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('automation-options-shape');
  const maxRetries = snap.value.maxRetries ?? DEFAULT_MAX_RETRIES;
  const batchSize = snap.value.batchSize ?? MAX_BATCH;
  if (!isInt(maxRetries, 0, 10) || !isInt(batchSize, 1, MAX_BATCH)) {
    return fail('automation-options-shape');
  }
  return { ok: true, options: { maxRetries, batchSize } };
}

// 조립 엔진 의존성 추출: deps 자체가 엔진이거나 deps.assembly /
// deps.assemblyDeps / deps.engine에 담긴 형태를 모두 받는다. descriptor로만
// 읽어 던지는 getter를 실행하지 않고, 필요한 두 함수가 있을 때만 통과시킨다.
// 없으면 undefined를 반환해 공장이 조립형만 deps-missing으로 fail-closed한다.
function assemblyDepsOf(rawDeps) {
  const candidates = [
    rawDeps,
    ownData(rawDeps, 'assembly'),
    ownData(rawDeps, 'assemblyDeps'),
    ownData(rawDeps, 'engine'),
  ];
  for (const candidate of candidates) {
    const createBuiltinRegistry = ownData(candidate, 'createBuiltinRegistry');
    const planAssembly = ownData(candidate, 'planAssembly');
    if (typeof createBuiltinRegistry === 'function'
      && typeof planAssembly === 'function') {
      return { createBuiltinRegistry, planAssembly };
    }
  }
  return undefined;
}

// 큐 항목: {blueprint, priority?(정수 -100..100)} 또는 설계도 자체.
// 우선순위 점수 = priority + 종류 가중치*10. 동점이면 id 오름차순(결정론).
function normalizeQueue(rawQueue, state, options, assemblyDeps) {
  const snap = snapshotData(rawQueue, { maxArrayLength: MAX_QUEUE, maxDepth: 10 });
  if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0) {
    return fail('automation-queue-shape');
  }
  const completed = new Set(state.completedIds);
  const failureById = new Map(state.failures.map((f) => [f.id, f]));
  const seen = new Set();
  const ready = [];
  const skipped = [];
  const deadLetter = [];
  const invalid = [];
  // 출력 경로 소유자: checkpoint에 보존된 completed/pending 소유권을
  // 먼저 심는다. 이전 설계도가 이번 큐에 없어도 다른 id의 경로 주장을
  // 막는 것이 운영 재개 P0의 핵심이다. 여기에 큐 항목(ready/skipped/
  // deadLetter) 소유자를 더해 전역 충돌을 본다.
  const pathOwners = [];
  for (const [id, owner] of Object.entries(state.completedOwners)) {
    pathOwners.push({ id, status: 'checkpoint-completed', paths: ownerPaths(owner) });
  }
  for (const [id, owner] of Object.entries(state.pendingOwners)) {
    pathOwners.push({ id, status: 'checkpoint-pending', paths: ownerPaths(owner) });
  }
  for (const entry of snap.value) {
    const wrapped = isPlainObject(entry) && isPlainObject(entry.blueprint);
    const blueprint = wrapped ? entry.blueprint : entry;
    const priority = wrapped ? (entry.priority ?? 0) : 0;
    if (!isInt(priority, -100, 100)) {
      invalid.push({ id: null, reason: 'automation-priority-shape' });
      continue;
    }
    const checked = validateBlueprint(blueprint, assemblyDeps);
    if (!checked.ok) {
      const id = isPlainObject(blueprint) && isId(blueprint.id) ? blueprint.id : null;
      invalid.push({ id, reason: checked.reason });
      continue;
    }
    const bp = checked.blueprint;
    if (seen.has(bp.id)) {
      invalid.push({ id: bp.id, reason: 'duplicate-blueprint' });
      continue;
    }
    seen.add(bp.id);
    const revision = fingerprintBlueprint(bp);
    if (completed.has(bp.id)) {
      const completedRevision = state.completedRevisions[bp.id];
      if (completedRevision === undefined) {
        // 구버전 완료(revision 없음): 호환을 위해 건너뛰되 표기한다.
        // 신규 완료부터 revision이 기록돼 이후 설계 변경을 감지한다.
        skipped.push({ id: bp.id, reason: 'already-completed', revision: 'legacy-missing' });
        pathOwners.push({ id: bp.id, status: 'skipped', paths: outputPaths(bp) });
        continue;
      }
      if (completedRevision === revision) {
        skipped.push({ id: bp.id, reason: 'already-completed' });
        pathOwners.push({ id: bp.id, status: 'skipped', paths: outputPaths(bp) });
        continue;
      }
      // 같은 id·다른 revision: 설계 변경이므로 완료로 건너뛰지 않고
      // 재생성한다. 생성분이 pending이 되는 시점에 완료 기록은 내려간다.
    }
    const prior = failureById.get(bp.id);
    if (prior && prior.attempts > options.maxRetries) {
      deadLetter.push({ id: bp.id, reason: prior.reason, attempts: prior.attempts });
      pathOwners.push({ id: bp.id, status: 'deadLetter', paths: outputPaths(bp) });
      continue;
    }
    ready.push({
      blueprint: bp,
      revision,
      priority,
      score: priority + state.weights[bp.kind] * 10,
      attempts: prior ? prior.attempts : 0,
    });
    pathOwners.push({ id: bp.id, status: 'ready', paths: outputPaths(bp) });
  }
  // 전역 경로 충돌 사전검증: 배치 분할 전에 전체 큐를 본다. 충돌한
  // ready 항목은 전부 invalid로 제외해 어느 하나도 생성하지 않는다
  // (batchSize=1 건별 fallback으로도 동일 경로가 나오지 않는다).
  const ownersByPath = new Map();
  for (const owner of pathOwners) {
    for (const path of owner.paths) {
      if (!ownersByPath.has(path)) ownersByPath.set(path, []);
      ownersByPath.get(path).push(owner);
    }
  }
  const colliding = new Map(); // id -> {path, ownerId}
  for (const [path, owners] of ownersByPath) {
    if (new Set(owners.map((owner) => owner.id)).size < 2) continue;
    for (const owner of owners) {
      // 같은 id의 checkpoint 소유권(재개/재생성)은 자기 경로라 충돌이
      // 아니다. 다른 id 소유자가 있을 때만 ready를 제외한다.
      const other = owners.find((candidate) => candidate.id !== owner.id);
      if (owner.status === 'ready' && other && !colliding.has(owner.id)) {
        colliding.set(owner.id, { path, ownerId: other.id });
      }
    }
  }
  const readyKept = [];
  for (const item of ready) {
    const id = item.blueprint.id;
    // 같은 id라도 checkpoint 소유 fileBase와 다른 경로로 옮기는 설계는
    // 옛 파일 소유권을 잃으므로 거부한다(아카이브/이전 절차 필요).
    const checkpointOwner = state.completedOwners[id] ?? state.pendingOwners[id];
    if (checkpointOwner && checkpointOwner.fileBase !== item.blueprint.fileBase) {
      invalid.push({
        id,
        reason: 'ownership-conflict',
        path: outputPaths(item.blueprint)[0],
        ownerId: id,
      });
    } else if (colliding.has(id)) {
      invalid.push({
        id,
        reason: 'duplicate-file',
        path: colliding.get(id).path,
        ownerId: colliding.get(id).ownerId,
      });
    } else {
      readyKept.push(item);
    }
  }
  readyKept.sort((a, b) => (b.score - a.score)
    || (a.blueprint.id < b.blueprint.id ? -1 : 1));
  return { ok: true, ready: readyKept, skipped, deadLetter, invalid };
}

// 실행 계획만 세운다(생성 없음): 배치 분할·건너뜀·데드레터·무효 격리 확인용.
export function planAutomationRun(rawQueue, rawState, rawOptions, rawDeps) {
  const stateResult = normalizeState(rawState);
  if (!stateResult.ok) return stateResult;
  const optionsResult = normalizeOptions(rawOptions);
  if (!optionsResult.ok) return optionsResult;
  const queue = normalizeQueue(
    rawQueue, stateResult.state, optionsResult.options, assemblyDepsOf(rawDeps),
  );
  if (!queue.ok) return queue;
  const batches = [];
  for (let i = 0; i < queue.ready.length; i += optionsResult.options.batchSize) {
    batches.push(queue.ready.slice(i, i + optionsResult.options.batchSize)
      .map((item) => item.blueprint.id));
  }
  return {
    ok: true,
    version: AUTOMATION_VERSION,
    factory: FACTORY_VERSION,
    batches,
    pendingIds: stateResult.state.pendingIds.slice(),
    completedOwners: stateResult.state.completedOwners,
    pendingOwners: stateResult.state.pendingOwners,
    pendingClaims: stateResult.state.pendingOwners,
    pendingWriteReceipts: stateResult.state.pendingWriteReceipts,
    ready: queue.ready.map((item) => ({
      id: item.blueprint.id, kind: item.blueprint.kind,
      revision: item.revision,
      score: item.score, attempts: item.attempts,
      resumed: stateResult.state.pendingIds.includes(item.blueprint.id),
    })),
    skipped: queue.skipped,
    deadLetter: queue.deadLetter,
    invalid: queue.invalid,
  };
}

// 결과 학습: 성공한 종류 가중치는 올리고 실패한 종류는 내린다(0.5..2 클램프).
// 딥러닝 모델이 아니라, 반복 실행 데이터로 우선순위를 스스로 조정하는
// 온라인 학습이다. outcomes=[{kind, ok}] 순수 입력.
export function learnFromOutcomes(rawState, rawOutcomes) {
  const stateResult = normalizeState(rawState);
  if (!stateResult.ok) return stateResult;
  const snap = snapshotData(rawOutcomes, { maxArrayLength: STATE_SNAPSHOT_MAX_ARRAY_LENGTH });
  if (!snap.ok || !Array.isArray(snap.value)) return fail('automation-outcomes-shape');
  const weights = { ...stateResult.state.weights };
  for (const outcome of snap.value) {
    if (!isPlainObject(outcome) || !BLUEPRINT_KINDS.includes(outcome.kind)
      || typeof outcome.ok !== 'boolean') return fail('automation-outcomes-shape');
    const delta = outcome.ok ? LEARNING_RATE : -LEARNING_RATE;
    weights[outcome.kind] = clampNumber(weights[outcome.kind] + delta, WEIGHT_MIN, WEIGHT_MAX);
  }
  return {
    ok: true,
    state: { ...stateResult.state, weights },
    weights,
  };
}

// 파일 내용 지문: 러너가 저장 후 다시 읽은 내용이 생성 내용과 같은지
// 영수증으로 대조하는 데 쓴다. 내용이 문자열이 아니면 null(fail-closed).
export function fingerprintFileContent(content) {
  if (typeof content !== 'string') return null;
  let acc = 'darkmuse-automation';
  for (let i = 0; i < content.length; i += 8000) {
    acc = hashString32(`${acc}|${content.slice(i, i + 8000)}`).toString(16);
  }
  return `${content.length}:${acc.padStart(8, '0')}`;
}

function ownData(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  const d = Object.getOwnPropertyDescriptor(obj, key);
  return d && 'value' in d ? d.value : undefined;
}

// 자동 실행 1회(생성 계획): 준비된 설계도를 배치로 찍어 파일 내용과
// pending 영수증 틀을 반환한다. 이 단계에서는 아무것도 완료로 기록하지
// 않는다. 반환 체크포인트로 재개하면 pending분은 다시 생성된다.
export function runAutomation(rawQueue, rawState, rawOptions, rawDeps) {
  const stateResult = normalizeState(rawState);
  if (!stateResult.ok) return stateResult;
  const optionsResult = normalizeOptions(rawOptions);
  if (!optionsResult.ok) return optionsResult;
  const { state } = stateResult;
  const { options } = optionsResult;
  // 큐 검증과 배치 생성이 같은 조립 의존성을 공유한다(DOT 통합 보완).
  const assemblyDeps = assemblyDepsOf(rawDeps);
  const queue = normalizeQueue(rawQueue, state, options, assemblyDeps);
  if (!queue.ok) return queue;

  // id-경로-내용 대응: 매니페스트·파일을 항목 단위로 묶어 검증한 뒤에만
  // pending 영수증 틀을 만든다. 경로 중복은 normalizeQueue 전역 사전검증에서
  // 이미 제외됐고, 여기서도 어긋나면 건별 격리/fail-closed 한다.
  const entries = [];
  const batchFailures = [];
  const collect = (chunk, generated) => {
    if (!generated.ok || !Array.isArray(generated.manifests)
      || !Array.isArray(generated.files)
      || generated.manifests.length !== chunk.length
      || generated.files.length !== chunk.length * 2) return null;
    const fileByPath = new Map();
    for (const file of generated.files) {
      if (!file || typeof file.path !== 'string'
        || typeof file.content !== 'string' || fileByPath.has(file.path)) return null;
      fileByPath.set(file.path, file);
    }
    const collected = [];
    for (let i = 0; i < chunk.length; i += 1) {
      const item = chunk[i];
      const manifest = generated.manifests[i];
      const expectedPaths = outputPaths(item.blueprint);
      if (!manifest || manifest.id !== item.blueprint.id
        || manifest.kind !== item.blueprint.kind
        || !Array.isArray(manifest.files) || manifest.files.length !== 2
        || manifest.files[0] !== expectedPaths[0]
        || manifest.files[1] !== expectedPaths[1]
        || !fileByPath.has(expectedPaths[0])
        || !fileByPath.has(expectedPaths[1])) return null;
      collected.push({
        item,
        manifest,
        files: expectedPaths.map((path) => fileByPath.get(path)),
      });
    }
    return collected;
  };
  for (let i = 0; i < queue.ready.length; i += options.batchSize) {
    const chunk = queue.ready.slice(i, i + options.batchSize);
    const generated = generateBatch(chunk.map((item) => item.blueprint), assemblyDeps);
    const collected = collect(chunk, generated);
    if (collected) {
      entries.push(...collected);
      continue;
    }
    // 배치 전체 실패 시 건별로 격리해 성공 가능한 것만 살린다. 전역 경로
    // 충돌 항목은 ready에 없으므로 이 fallback으로 되살아나지 않는다.
    for (const item of chunk) {
      const single = generateBatch([item.blueprint], assemblyDeps);
      const singleCollected = collect([item], single);
      if (singleCollected) {
        entries.push(...singleCollected);
      } else {
        batchFailures.push({
          id: item.blueprint.id,
          reason: single.ok ? 'duplicate-file' : single.reason,
          kind: item.blueprint.kind,
        });
      }
    }
  }
  const files = entries.flatMap((entry) => entry.files);
  const manifests = entries.map((entry) => entry.manifest);
  const generatedIds = entries.map((entry) => entry.item.blueprint.id);
  if (new Set(files.map((f) => f.path)).size !== files.length) {
    return {
      ...fail('duplicate-file'),
      files: [], manifests: [], generatedIds: [],
      nextState: state, checkpoint: JSON.stringify(state),
    };
  }

  const failureById = new Map(state.failures.map((f) => [f.id, { ...f }]));
  for (const failure of batchFailures) {
    const prior = failureById.get(failure.id);
    failureById.set(failure.id, {
      id: failure.id,
      reason: failure.reason,
      attempts: (prior ? prior.attempts : 0) + 1,
    });
  }
  const pendingIds = [...new Set([
    ...state.pendingIds.filter((id) => !state.completedIds.includes(id)),
    ...generatedIds,
  ])];
  // 용량 사전검증(파일 반환·쓰기 전): pending 상한과, 생성분이 쓰기·QA에서
  // 실패해 failures로 넘어가는 경우까지 포함한 failures 상한을 본다.
  // 초과 예정이면 생성분을 내보내지 않고 상태 불변으로 거부한다.
  const potentialFailureIds = new Set([...failureById.keys(), ...generatedIds]);
  // 예약 전이: 생성분은 pendingOwners에 {fileBase, revision} 예약
  // (claim)으로만 기록한다 — 순수 계획은 쓰기 영수증을 만들지 않는다.
  // 재생성으로 완료에서 내려간 id도 검증된 completedOwners는 유지해
  // 부분 쓰기 중단 후 재개에서 자기 파일 증거가 사라지지 않게 한다.
  // 큐에 없는 이전 항목 예약/영수증은 그대로 보존된다.
  const nextCompletedIds = state.completedIds
    .filter((id) => !generatedIds.includes(id));
  const completedOwners = pruneOwners(
    { ...state.completedOwners },
    [...nextCompletedIds, ...pendingIds],
  );
  const pendingWriteReceipts = pruneWriteReceipts(
    state.pendingWriteReceipts, pendingIds,
  );
  const pendingOwners = { ...state.pendingOwners };
  for (const entry of entries) {
    pendingOwners[entry.item.blueprint.id] = {
      fileBase: entry.item.blueprint.fileBase,
      revision: entry.item.revision,
    };
  }
  const nextPendingOwners = pruneOwners(pendingOwners, pendingIds);
  if (pendingIds.length > MAX_PENDING_IDS
    || potentialFailureIds.size > MAX_FAILURE_RECORDS
    || Object.keys(completedOwners).length > MAX_PATH_OWNERS
    || Object.keys(nextPendingOwners).length > MAX_PATH_OWNERS
    || Object.keys(pendingWriteReceipts).length > MAX_PATH_OWNERS) {
    return {
      ...fail('automation-state-capacity'),
      files: [], manifests: [], qaCommands: [], generatedIds: [],
      pendingIds: state.pendingIds.slice(),
      skipped: queue.skipped,
      deadLetter: queue.deadLetter,
      invalid: queue.invalid,
      batchFailures: batchFailures.map(({ id, reason }) => ({ id, reason })),
      state,
      nextState: state,
      checkpoint: JSON.stringify(state),
    };
  }

  // 성공 학습은 쓰기·검증·QA 확인(confirm) 뒤로 미룬다. 여기서는
  // 생성 자체가 실패한 건만 학습한다.
  const learned = learnFromOutcomes(
    state,
    batchFailures.map((f) => ({ kind: f.kind, ok: false })),
  );
  if (!learned.ok) return learned;

  // revision이 바뀐 완료 항목이 재생성돼 pending이 되면, 옛 완료 기록은
  // 내린다(pending∩completed 불변식 유지, 중단 시 재개에서 다시 생성).
  // confirm이 새 revision으로 다시 완료 기록한다.
  const completedRevisions = { ...state.completedRevisions };
  for (const id of generatedIds) delete completedRevisions[id];
  const nextState = {
    version: AUTOMATION_VERSION,
    completedIds: nextCompletedIds,
    completedRevisions,
    completedOwners,
    pendingIds,
    pendingOwners: nextPendingOwners,
    pendingWriteReceipts,
    failures: [...failureById.values()],
    weights: learned.weights,
    runs: state.runs + 1,
  };
  const qaCommands = entries.map((entry) => `node ${entry.files[1].path}`);
  const pending = {
    version: AUTOMATION_VERSION,
    ids: generatedIds.slice(),
    items: entries.map((entry, i) => ({
      id: entry.item.blueprint.id,
      kind: entry.item.blueprint.kind,
      fileBase: entry.item.blueprint.fileBase,
      revision: entry.item.revision,
      files: entry.files.map((file) => ({
        path: file.path,
        fingerprint: fingerprintFileContent(file.content),
      })),
      qaCommand: qaCommands[i],
    })),
    state: nextState,
  };
  return {
    ok: true,
    version: AUTOMATION_VERSION,
    factory: FACTORY_VERSION,
    generatedIds,
    pendingIds: generatedIds.slice(),
    writePolicy: WRITE_POLICY.mode,
    completion: 'pending-write-verify-qa',
    files,
    manifests,
    qaCommands,
    skipped: queue.skipped,
    deadLetter: queue.deadLetter,
    invalid: queue.invalid,
    batchFailures: batchFailures.map(({ id, reason }) => ({ id, reason })),
    pending,
    nextState,
    checkpoint: JSON.stringify(nextState),
    verification: VERIFICATION_LEVELS,
  };
}

function normalizePending(rawPending) {
  const snap = snapshotData(rawPending, {
    maxArrayLength: STATE_SNAPSHOT_MAX_ARRAY_LENGTH, maxDepth: 8, maxKeys: 2000,
  });
  if (!snap.ok || !isPlainObject(snap.value)
    || !ACCEPTED_PENDING_VERSIONS.includes(snap.value.version)
    || !Array.isArray(snap.value.items)) return fail('automation-pending-shape');
  if (snap.value.items.length > MAX_PENDING_IDS) {
    return fail('automation-state-capacity');
  }
  const items = [];
  const seen = new Set();
  const seenPaths = new Set(); // 항목 간 전역 경로 중복도 거부
  for (const item of snap.value.items) {
    if (!isPlainObject(item) || !isId(item.id) || seen.has(item.id)
      || !BLUEPRINT_KINDS.includes(item.kind)
      || typeof item.revision !== 'string' || !REVISION_PATTERN.test(item.revision)
      || !Array.isArray(item.files) || item.files.length !== 2
      || typeof item.qaCommand !== 'string' || item.qaCommand.length === 0) {
      return fail('automation-pending-shape');
    }
    seen.add(item.id);
    const paths = [];
    for (const file of item.files) {
      if (!isPlainObject(file) || typeof file.path !== 'string'
        || !/^medieval-guild\/(src\/rpg|qa)\/[a-z0-9_]+\.js$/.test(file.path)
        || seenPaths.has(file.path)
        || typeof file.fingerprint !== 'string' || file.fingerprint.length === 0) {
        return fail('automation-pending-shape');
      }
      seenPaths.add(file.path);
      paths.push(file.path);
    }
    // id-경로 대응: 모듈/QA 한 쌍이 같은 fileBase여야 하고 QA 명령도 그
    // QA 경로를 가리켜야 한다.
    const moduleMatch = /^medieval-guild\/src\/rpg\/([a-z0-9_]+)\.js$/.exec(paths[0]);
    const qaMatch = /^medieval-guild\/qa\/test_([a-z0-9_]+)\.js$/.exec(paths[1]);
    if (!moduleMatch || !qaMatch || moduleMatch[1] !== qaMatch[1]
      || item.qaCommand !== `node ${paths[1]}`
      || (item.fileBase !== undefined && item.fileBase !== moduleMatch[1])) {
      return fail('automation-pending-shape');
    }
    items.push({ ...item, fileBase: moduleMatch[1] });
  }
  const stateResult = normalizeState(snap.value.state);
  if (!stateResult.ok) return stateResult;
  // pending 항목이 checkpoint 소유권과 어긋나면(다른 id 소유 경로 주장,
  // 같은 id의 fileBase 변경) 위조/손상으로 보고 거부한다.
  for (const item of items) {
    for (const owners of [
      stateResult.state.completedOwners, stateResult.state.pendingOwners,
    ]) {
      for (const [ownerId, owner] of Object.entries(owners)) {
        if (owner.fileBase === item.fileBase && ownerId !== item.id) {
          return fail('automation-ownership-conflict', { id: item.id, ownerId });
        }
        if (ownerId === item.id && owner.fileBase !== item.fileBase) {
          return fail('automation-ownership-conflict', { id: item.id, ownerId });
        }
      }
    }
  }
  return { ok: true, items, state: stateResult.state };
}

// 완료 확인: 두 파일 저장(saved)+내용 지문 검증(verified)+QA 통과(qaOk)
// 영수증이 pending 항목과 정확히 일치하는 건만 completedIds에 기록한다.
// 영수증이 없거나 어긋난 건은 pending으로 남아 재개 시 다시 생성된다.
// 위조·불일치 영수증이 하나라도 있으면 전체를 fail-closed로 거부하고
// 상태는 바꾸지 않는다.
export function confirmAutomationCompletion(rawPending, rawReceipts) {
  const pending = normalizePending(rawPending);
  if (!pending.ok) return pending;
  const unchanged = {
    state: pending.state,
    nextState: pending.state,
    checkpoint: JSON.stringify(pending.state),
  };
  const snap = snapshotData(rawReceipts, {
    maxArrayLength: STATE_SNAPSHOT_MAX_ARRAY_LENGTH, maxDepth: 8, maxKeys: 2000,
  });
  if (!snap.ok || !Array.isArray(snap.value)) {
    return { ...fail('automation-receipt-shape'), ...unchanged };
  }
  const itemById = new Map(pending.items.map((item) => [item.id, item]));
  const confirmedIds = [];
  for (const receipt of snap.value) {
    if (!isPlainObject(receipt) || !isId(receipt.id)
      || confirmedIds.includes(receipt.id) || !itemById.has(receipt.id)
      || !Array.isArray(receipt.files) || receipt.files.length !== 2) {
      return { ...fail('automation-receipt-shape'), ...unchanged };
    }
    const qaOk = receipt.qaOk === true
      || (isPlainObject(receipt.qa) && receipt.qa.ok === true);
    const expected = new Map(itemById.get(receipt.id).files.map((f) => [f.path, f.fingerprint]));
    const seenPaths = new Set();
    let matches = qaOk;
    for (const file of receipt.files) {
      if (!isPlainObject(file) || typeof file.path !== 'string'
        || seenPaths.has(file.path) || !expected.has(file.path)
        || file.fingerprint !== expected.get(file.path)
        || file.saved !== true || file.verified !== true) {
        matches = false;
        break;
      }
      seenPaths.add(file.path);
    }
    if (!matches || seenPaths.size !== 2) {
      return { ...fail('automation-receipt-mismatch', { id: receipt.id }), ...unchanged };
    }
    confirmedIds.push(receipt.id);
  }
  const stillPendingIds = pending.items
    .map((item) => item.id)
    .filter((id) => !confirmedIds.includes(id));
  const completedIds = [...new Set([...pending.state.completedIds, ...confirmedIds])];
  const completedRevisions = { ...pending.state.completedRevisions };
  for (const id of confirmedIds) {
    completedRevisions[id] = itemById.get(id).revision;
  }
  const pendingIds = [...new Set([
    ...pending.state.pendingIds,
    ...stillPendingIds,
  ])].filter((id) => !confirmedIds.includes(id) && !completedIds.includes(id));
  // 용량 사전검증: 완료 기록이 상한을 넘으면 조용히 버리지 않고 상태
  // 불변으로 거부한다(아카이브/분할 후 재확인).
  // 소유권 전이: 확인된 항목은 파일 지문까지 completedOwners(검증된
  // 소유권)로, 남은 항목은 pendingOwners 예약으로만 보존한다. 확인
  // 영수증이 없는 항목의 per-file 쓰기 영수증은 여기서 만들지 않으며
  // 기존 pendingWriteReceipts만 pending 범위에서 보존한다.
  const completedOwners = { ...pending.state.completedOwners };
  for (const id of confirmedIds) {
    completedOwners[id] = {
      fileBase: itemById.get(id).fileBase,
      revision: itemById.get(id).revision,
      files: itemById.get(id).files.map((f) => ({
        path: f.path, fingerprint: f.fingerprint,
      })),
    };
  }
  const pendingOwners = { ...pending.state.pendingOwners };
  for (const id of confirmedIds) delete pendingOwners[id];
  for (const id of stillPendingIds) {
    pendingOwners[id] = {
      fileBase: itemById.get(id).fileBase,
      revision: itemById.get(id).revision,
    };
  }
  const nextCompletedOwners = pruneOwners(
    completedOwners, [...completedIds, ...pendingIds],
  );
  const nextPendingOwners = pruneOwners(pendingOwners, pendingIds);
  const nextPendingWriteReceipts = pruneWriteReceipts(
    pending.state.pendingWriteReceipts, pendingIds,
  );
  if (completedIds.length > MAX_COMPLETED_IDS
    || Object.keys(completedRevisions).length > MAX_COMPLETED_REVISIONS
    || pendingIds.length > MAX_PENDING_IDS
    || Object.keys(nextCompletedOwners).length > MAX_PATH_OWNERS
    || Object.keys(nextPendingOwners).length > MAX_PATH_OWNERS
    || Object.keys(nextPendingWriteReceipts).length > MAX_PATH_OWNERS) {
    return { ...fail('automation-state-capacity'), ...unchanged };
  }
  const learned = learnFromOutcomes(
    pending.state,
    confirmedIds.map((id) => ({ kind: itemById.get(id).kind, ok: true })),
  );
  if (!learned.ok) return { ...learned, ...unchanged };
  const nextState = {
    version: AUTOMATION_VERSION,
    completedIds,
    completedRevisions,
    completedOwners: nextCompletedOwners,
    pendingIds,
    pendingOwners: nextPendingOwners,
    pendingWriteReceipts: nextPendingWriteReceipts,
    failures: pending.state.failures.filter((f) => !confirmedIds.includes(f.id)),
    weights: learned.weights,
    runs: pending.state.runs,
  };
  return {
    ok: true,
    version: AUTOMATION_VERSION,
    confirmedIds,
    stillPendingIds,
    nextState,
    checkpoint: JSON.stringify(nextState),
  };
}

// 신뢰된 소유권/승인 매니페스트 정규화: {entries:[{id,path,revision}]}
// 또는 entries 배열 자체. revision까지 일치해야 덮어쓰기 승인이 된다
// (오래된 승인이 바뀐 설계에 재사용되지 않게). 형태가 어긋나면 null.
function trustedManifestEntries(rawDeps) {
  const raw = ownData(rawDeps, 'trustedOwnershipManifest')
    ?? ownData(rawDeps, 'approvedOverwriteManifest');
  if (raw === undefined) return [];
  const snap = snapshotData(raw, { maxArrayLength: 10000, maxDepth: 6, maxKeys: 10000 });
  if (!snap.ok) return null;
  const entries = Array.isArray(snap.value) ? snap.value
    : isPlainObject(snap.value) ? snap.value.entries : null;
  if (!Array.isArray(entries) || entries.length > 10000) return null;
  for (const entry of entries) {
    if (!isPlainObject(entry) || !isId(entry.id)
      || typeof entry.path !== 'string' || entry.path.length > 300
      || typeof entry.revision !== 'string'
      || !REVISION_PATTERN.test(entry.revision)) return null;
  }
  return entries;
}

// 기존 파일 목록 주입(deps.existingPaths: 배열 또는 Set). 없으면 빈
// 집합이며, deps.fileExists 함수가 있으면 그쪽을 우선한다.
function existingPathsOf(rawDeps) {
  const raw = ownData(rawDeps, 'existingPaths');
  if (raw === undefined) return new Set();
  // 배열은 descriptor 스냅샷으로 읽고(getter 미실행), Set은 러너가
  // 직접 만든 신뢰 컨테이너로만 받는다.
  const snap = Array.isArray(raw)
    ? snapshotData(raw, { maxArrayLength: 10000 }) : null;
  const values = snap ? (snap.ok ? snap.value : null)
    : raw instanceof Set ? [...raw] : null;
  if (!values || values.length > 10000
    || !values.every((value) => typeof value === 'string' && value.length <= 300)) {
    return null;
  }
  return new Set(values);
}

// 생명주기 실행: 용량 사전판정 -> 생성 계획 -> 기존 파일/소유권 검사 ->
// 파일 쓰기(create-only 기본) -> 내용 검증 -> QA -> 완료 확인.
// deps(writeFile/verifyFile/runQa)는 주입받으며, 없으면 시작 전에
// fail-closed로 거부한다. 어느 단계든 실패·중단된 건은 완료로 기록되지
// 않고 pending으로 남아 다음 재개에서 두 파일 모두 다시 생성·쓰기된다.
// 용량 사전 거부 시에는 생성 자체를 하지 않아 반환 state의 pendingIds/
// runs가 입력 checkpoint와 동일하고 write는 0이다(DOT #453).
export function executeAutomationRun(rawQueue, rawState, rawOptions, rawDeps) {
  const writeFile = ownData(rawDeps, 'writeFile');
  const verifyFile = ownData(rawDeps, 'verifyFile');
  const runQa = ownData(rawDeps, 'runQa');
  const fileExists = ownData(rawDeps, 'fileExists');
  const readFile = ownData(rawDeps, 'readFile');
  if (typeof writeFile !== 'function' || typeof verifyFile !== 'function'
    || typeof runQa !== 'function'
    || (fileExists !== undefined && typeof fileExists !== 'function')
    || (readFile !== undefined && typeof readFile !== 'function')) {
    return fail('automation-deps-shape');
  }
  const trustedEntries = trustedManifestEntries(rawDeps);
  if (trustedEntries === null) return fail('automation-manifest-shape');
  const existingPaths = existingPathsOf(rawDeps);
  if (existingPaths === null) return fail('automation-deps-shape');
  const stateResult = normalizeState(rawState);
  if (!stateResult.ok) return stateResult;
  const inputState = stateResult.state;
  // 사전 거부: 생성·쓰기 전에 완료 상한 초과를 판정한다. ready 항목이
  // 전부 확인돼도 상한을 넘으면 상태 불변으로 거부한다(아카이브/분할
  // 후 같은 큐로 재개). 이미 완료된 id의 재생성은 순증이 아니다.
  const prePlan = planAutomationRun(rawQueue, inputState, rawOptions, rawDeps);
  if (!prePlan.ok) return prePlan;
  const projectedCompleted = new Set([
    ...inputState.completedIds,
    ...prePlan.ready.map((item) => item.id),
  ]);
  if (projectedCompleted.size > MAX_COMPLETED_IDS) {
    return {
      ...fail('automation-state-capacity'),
      generatedIds: [],
      confirmedIds: [],
      pendingIds: inputState.pendingIds.slice(),
      stillPendingIds: inputState.pendingIds.slice(),
      files: [],
      skipped: prePlan.skipped,
      deadLetter: prePlan.deadLetter,
      invalid: prePlan.invalid,
      state: inputState,
      nextState: inputState,
      checkpoint: JSON.stringify(inputState),
    };
  }
  // 러너 deps에 조립 엔진이 함께 실려 있으면 큐 검증·배치 생성까지 전달한다.
  const plan = runAutomation(rawQueue, inputState, rawOptions, rawDeps);
  if (!plan.ok) return plan;
  const contentByPath = new Map(plan.files.map((f) => [f.path, f.content]));
  const receipts = [];
  const executionFailures = [];
  // 이번 실행에서 실제로 쓰고 검증까지 마친 파일만 모으는 per-file
  // 영수증. 거부·no-write·검증 실패 파일은 여기에 들어가지 않는다.
  const provenWriteReceipts = {};
  for (const item of plan.pending.items) {
    // 이전 실행에서 검증된 영수증은 보존하되, 이번에 새로 쓴 파일은
    // 쓰기+검증이 끝난 뒤에만 합친다.
    const provenFiles = new Map(
      (inputState.pendingWriteReceipts[item.id]?.fileBase === item.fileBase
        ? inputState.pendingWriteReceipts[item.id].files : [])
        .map((f) => [f.path, f.fingerprint]),
    );
    const recordProven = () => {
      if (provenFiles.size > 0) {
        provenWriteReceipts[item.id] = {
          fileBase: item.fileBase,
          revision: item.revision,
          files: item.files
            .filter((f) => provenFiles.has(f.path))
            .map((f) => ({ path: f.path, fingerprint: provenFiles.get(f.path) })),
        };
      }
    };
    try {
      // 기존 파일 검사(쓰기 전, 항목의 두 파일 모두): 기본 신규
      // 파일-only. 덮어쓰기 증거는 파일별로 (a) 검증된 completedOwners,
      // (b) 검증된 pendingWriteReceipts의 해당 파일 영수증, (c) 신뢰된
      // 매니페스트(id·path·revision 일치)뿐이다. pendingOwners 예약
      // (입력 checkpoint든 이번 계획이든)은 증거가 아니다 — 거부된
      // 실행이 남긴 예약으로 재시도에서 덮어쓸 수 없다(DOT 신규 P0).
      const completedOwner = inputState.completedOwners[item.id];
      const completedOwned = completedOwner?.fileBase === item.fileBase;
      const writeModes = new Map();
      for (const file of item.files) {
        let exists;
        try {
          exists = fileExists ? fileExists(file.path) === true
            : existingPaths.has(file.path);
        } catch {
          throw new Error('existing-check');
        }
        const receiptFingerprint = provenFiles.get(file.path);
        const completedFingerprint = completedOwned
          ? completedOwner.files?.find((f) => f.path === file.path)?.fingerprint
          : undefined;
        const provenFingerprint = receiptFingerprint ?? completedFingerprint;
        const provenOwned = completedOwned || receiptFingerprint !== undefined;
        const manifestApproved = trustedEntries.some((entry) => entry.id === item.id
          && entry.path === file.path && entry.revision === item.revision);
        if (exists && !provenOwned && !manifestApproved) {
          throw new Error('existing-file');
        }
        // readFile을 주면 현재 내용이 검증된 지문과 정확히 일치할 때만
        // 덮어쓴다. 변조됐거나 읽을 수 없으면 거부한다(매니페스트 승인은
        // 운영자 승인이라 지문 대조를 요구하지 않는다).
        if (exists && provenOwned && !manifestApproved && readFile
          && provenFingerprint !== undefined) {
          let current;
          try {
            current = readFile(file.path);
          } catch {
            throw new Error('existing-check');
          }
          if (typeof current !== 'string'
            || fingerprintFileContent(current) !== provenFingerprint) {
            throw new Error('existing-file');
          }
        }
        writeModes.set(
          file.path,
          exists ? 'overwrite-owned' : 'create-only',
        );
      }
      // 파일별로 쓰고 바로 검증한다. 검증까지 마친 파일만 영수증에
      // 들어가므로 부분 쓰기 중단 시 쓴 파일만 증거가 된다.
      for (const file of item.files) {
        writeFile(file.path, contentByPath.get(file.path), {
          mode: writeModes.get(file.path),
          overwrite: writeModes.get(file.path) === 'overwrite-owned',
          ownerId: item.id,
          revision: item.revision,
          path: file.path,
        });
        const verified = verifyFile(file.path, contentByPath.get(file.path));
        const ok = verified === true
          || (verified !== null && typeof verified === 'object' && ownData(verified, 'ok') === true)
          || (typeof verified === 'string'
            && fingerprintFileContent(verified) === file.fingerprint);
        if (!ok) throw new Error('verify');
        provenFiles.set(file.path, file.fingerprint);
        recordProven();
      }
      const qa = runQa(item.qaCommand);
      const qaOk = qa === true
        || (qa !== null && typeof qa === 'object' && ownData(qa, 'ok') === true);
      if (!qaOk) throw new Error('qa');
      receipts.push({
        id: item.id,
        files: item.files.map((f) => ({
          path: f.path, fingerprint: f.fingerprint, saved: true, verified: true,
        })),
        qaOk: true,
      });
    } catch (error) {
      recordProven();
      const reason = error && error.message === 'verify'
        ? 'write-verify-failed'
        : error && error.message === 'qa' ? 'qa-failed'
          : error && error.message === 'existing-file' ? 'existing-file-not-owned'
            : error && error.message === 'existing-check'
              ? 'existing-file-check-failed' : 'write-interrupted';
      executionFailures.push({ id: item.id, kind: item.kind, reason });
    }
  }
  const confirmed = confirmAutomationCompletion(plan.pending, receipts);
  if (!confirmed.ok) return confirmed;
  let nextState = confirmed.nextState;
  // 이번 실행의 검증된 per-file 영수증을 pending 범위에 합친다.
  // 완료된 항목은 completedOwners가 증거라 영수증을 남기지 않고,
  // 거부·no-write 항목은 새 영수증이 없어 재시도에서도 덮지 못한다.
  const mergedReceipts = { ...nextState.pendingWriteReceipts };
  for (const [id, receipt] of Object.entries(provenWriteReceipts)) {
    if (nextState.pendingIds.includes(id)) mergedReceipts[id] = receipt;
  }
  nextState = {
    ...nextState,
    pendingWriteReceipts: pruneWriteReceipts(mergedReceipts, nextState.pendingIds),
  };
  if (executionFailures.length > 0) {
    const learned = learnFromOutcomes(
      nextState,
      executionFailures.map((f) => ({ kind: f.kind, ok: false })),
    );
    if (!learned.ok) return learned;
    const failureById = new Map(nextState.failures.map((f) => [f.id, { ...f }]));
    for (const failure of executionFailures) {
      const prior = failureById.get(failure.id);
      failureById.set(failure.id, {
        id: failure.id,
        reason: failure.reason,
        attempts: (prior ? prior.attempts : 0) + 1,
      });
    }
    nextState = { ...nextState, failures: [...failureById.values()], weights: learned.weights };
  }
  return {
    ok: true,
    version: AUTOMATION_VERSION,
    factory: FACTORY_VERSION,
    generatedIds: plan.generatedIds,
    confirmedIds: confirmed.confirmedIds,
    stillPendingIds: confirmed.stillPendingIds,
    executionFailures: executionFailures.map(({ id, reason }) => ({ id, reason })),
    files: plan.files,
    manifests: plan.manifests,
    qaCommands: plan.qaCommands,
    writePolicy: WRITE_POLICY.mode,
    runnerContract: RUNNER_WRITE_CONTRACT,
    pendingWriteReceipts: nextState.pendingWriteReceipts,
    skipped: plan.skipped,
    deadLetter: plan.deadLetter,
    invalid: plan.invalid,
    batchFailures: plan.batchFailures,
    nextState,
    checkpoint: JSON.stringify(nextState),
    verification: VERIFICATION_LEVELS,
  };
}

export function describeAutomation() {
  return {
    ok: true,
    engine: ENGINE_NAME_KO,
    version: AUTOMATION_VERSION,
    factory: FACTORY_VERSION,
    moduleId: MODULE_ID,
    blockMeta: BLOCK_META,
    capacities: {
      maxQueue: MAX_QUEUE,
      maxCompletedIds: MAX_COMPLETED_IDS,
      maxPendingIds: MAX_PENDING_IDS,
      maxFailureRecords: MAX_FAILURE_RECORDS,
      maxCompletedRevisions: MAX_COMPLETED_REVISIONS,
      maxPathOwners: MAX_PATH_OWNERS,
      stateSnapshotMaxArrayLength: STATE_SNAPSHOT_MAX_ARRAY_LENGTH,
      policy: 'fail-closed-before-exceeding-no-silent-drop-archive-or-split-to-resume',
    },
    runnerContract: RUNNER_WRITE_CONTRACT,
    lines: [
      '큐 입력 -> 완료 체크포인트 건너뜀(재개) -> 무효 설계도 격리',
      '경로 예약(pendingOwners claim)을 checkpoint에 보존: 이전 설계도가 큐에 없어도 다른 id의 같은 경로 주장은 duplicate-file 거부, 같은 id fileBase 변경은 ownership-conflict 거부. 예약은 소유권이 아니며 overwrite 증거로 쓰지 않음',
      '검증된 소유권만 덮어쓰기 허용: completedOwners(저장+검증+QA 완료) 또는 pendingWriteReceipts(실제로 쓰고 검증한 파일별 영수증) 또는 신뢰된 매니페스트(id·path·revision). 거부·no-write는 영수증을 만들지 않아 재시도 반복에도 미소유 기존 파일 불변',
      '러너 기본 신규 파일-only(원자 create-only, truncate 금지): 두 파일 모두 쓰기 전 검사해 한쪽 거부 시 다른 쪽도 쓰지 않음(mixed partial write 방지)',
      'execute 용량 사전 거부: 생성·쓰기 전 판정, 거부 시 write 0·pendingIds/runs 포함 state 불변',
      '전체 큐 ready 출력 경로 전역 사전검증: 충돌 항목은 배치 크기와 무관하게 어느 하나도 생성 안 함',
      '완료 revision 지문 기록: 같은 id 설계 변경은 재생성, 동일 revision만 건너뜀, 구버전 revision 없음은 legacy-missing 표기 후 건너뜀',
      `상태 용량: completed/pending/failures/revisions 각 ${MAX_STATE_IDS} 상한, 초과 예정 시 automation-state-capacity 사전 거부(상태 불변·조용한 삭제 없음, 아카이브/분할 후 재개)`,
      '조립형은 주입된 조립 엔진 deps를 큐 검증·배치 생성 양쪽에 동일 전달',
      '우선순위+학습 가중치 정렬 -> 최대 50건 자동 배치 생성(pending)',
      '두 파일 저장+지문 검증+QA 통과 영수증 확인 뒤에만 완료 기록',
      '쓰기 전/도중 중단 시 pending분은 재개에서 다시 생성(건너뜀 없음)',
      '성공/실패 결과로 종류별 가중치 온라인 학습(0.5..2)',
      '재시도 상한 초과분은 데드레터로 분리',
    ],
  };
}
