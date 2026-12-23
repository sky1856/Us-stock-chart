// GEMINI BRIDGE CONTRACT QA — 1→2막 브리지 ID 불일치 정리 + 교차 계약 테스트
// 실행: node medieval-guild/qa/test_act1_to_act2_bridge_contract_gemini.mjs
// 외부 의존성 0, Math.random 0. package.json "type":"module" 없는 환경에서도
// 두 .js 모듈을 data URL ESM으로 로드해 Node 단독 실행한다.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const loadEsm = (rel) => {
  const src = readFileSync(path.resolve(here, rel), 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(src, 'utf8').toString('base64')}`);
};
const B = await loadEsm('../src/rpg/act1_to_act2_bridge_v44.js');
const H = await loadEsm('../src/rpg/act2_harbor_quests_xx4.js');

const OLD_MODULE_ID = 'act1_to_act2_bridge_v44';
const NEW_BRIDGE_ID = 'act1_to_act2_departure';
const clone = (v) => JSON.parse(JSON.stringify(v));

// 테스트 측 계약 형태 검사: bridgeId와 분리 보존된 bridgeModuleId가 유효해야 한다.
function entryShapeErrors(entry) {
  const errs = [];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return ['entry:not-object'];
  if (entry.bridgeId !== NEW_BRIDGE_ID) errs.push('entry:bridgeId');
  if (typeof entry.bridgeModuleId !== 'string' || !/^[a-z][a-z0-9_]*$/.test(entry.bridgeModuleId)) {
    errs.push('entry:bridgeModuleId');
  }
  if (entry.bridgeModuleId === entry.bridgeId) errs.push('entry:bridgeModuleId-collides');
  return errs;
}

const voyageFor = (overrides = {}) => ({
  id: 'voyage_contract_001',
  bridgeId: H.HARBOR_ENTRY.bridgeId,
  fromZoneId: B.FROM_ZONE_ID,
  toZoneId: B.TO_ZONE_ID,
  rewardReceiptId: B.BRIDGE.rewardReceiptId,
  boardedSeq: 10,
  arrivedSeq: 25,
  ...overrides,
});
const basePlayer = (overrides = {}) => ({
  level: H.HARBOR_ENTRY.minLevel,
  defeatedBossIds: [B.ACT1_BOSS_ID],
  talkedNpcIds: [B.CAPTAIN_NPC_ID],
  state: 'arrived',
  claimedReceiptIds: [],
  voyageReceipt: voyageFor(),
  ...overrides,
});

let pass = 0;
let fail = 0;
let posPass = 0;
let negPass = 0;
const results = [];
function test(kind, name, fn) {
  try {
    fn();
    pass += 1;
    if (kind === '정상') posPass += 1; else negPass += 1;
    results.push(`PASS [${kind}] ${name}`);
  } catch (err) {
    fail += 1;
    results.push(`FAIL [${kind}] ${name}: ${err.message}`);
  }
}

// ── 정상 7건 ───────────────────────────────────────────────────────────────
test('정상', '1. bridgeId === BRIDGE_ID & bridgeModuleId 보존', () => {
  assert.equal(H.HARBOR_ENTRY.bridgeId, B.BRIDGE_ID);
  assert.equal(H.HARBOR_ENTRY.bridgeId, NEW_BRIDGE_ID);
  assert.equal(H.HARBOR_ENTRY.bridgeModuleId, OLD_MODULE_ID);
  assert.equal(H.HARBOR_CATALOG.entry, H.HARBOR_ENTRY);
  assert.equal(Object.isFrozen(H.HARBOR_ENTRY), true);
  assert.deepEqual(entryShapeErrors(H.HARBOR_ENTRY), []);
  assert.ok(existsSync(path.resolve(here, `../src/rpg/${H.HARBOR_ENTRY.bridgeModuleId}.js`)));
  assert.notEqual(H.HARBOR_ENTRY.bridgeModuleId, H.HARBOR_ENTRY.bridgeId);
});

test('정상', '2. VOYAGE_RECEIPT_SPEC 일치', () => {
  const spec = B.VOYAGE_RECEIPT_SPEC;
  assert.equal(spec.bridgeId, H.HARBOR_ENTRY.bridgeId);
  assert.equal(spec.bridgeId, B.BRIDGE_ID);
  assert.equal(spec.fromZoneId, B.FROM_ZONE_ID);
  assert.equal(spec.toZoneId, B.TO_ZONE_ID);
  assert.equal(spec.rewardReceiptId, B.BRIDGE.rewardReceiptId);
  assert.deepEqual([...spec.requiredForStates], ['boarded', 'arrived', 'completed']);
  assert.deepEqual([...spec.arrivedRequiredForStates], ['arrived', 'completed']);
});

test('정상', '3. 보스 ID·완료 기록·최소 레벨 정합', () => {
  assert.equal(H.ACT2_BOSS_ID, B.MAIN_ACT_BOSS_IDS[2]);
  assert.equal(H.ACT2_BOSS_ID, 'fallen_archbishop');
  assert.equal(B.ACT1_BOSS_ID, B.MAIN_ACT_BOSS_IDS[1]);
  assert.equal(H.ACT1_COMPLETION_RECORD, `boss_defeat:${B.ACT1_BOSS_ID}`);
  assert.equal(H.HARBOR_ENTRY.requiredRecord, H.ACT1_COMPLETION_RECORD);
  assert.equal(H.HARBOR_ENTRY.minLevel, B.MIN_DEPARTURE_LEVEL);
  assert.equal(H.HARBOR_ENTRY.minLevel, 12);
  assert.equal(H.HARBOR_ENTRY.arrivalZoneId, 'harbor_arrival');
  assert.ok(H.HARBOR_ZONE_IDS.includes(H.HARBOR_ENTRY.arrivalZoneId));
  const finale = H.HARBOR_QUEST_STAGES[H.HARBOR_QUEST_STAGES.length - 1];
  assert.equal(finale.objectives.find((o) => o.type === 'defeat').targetId, H.ACT2_BOSS_ID);
});

test('정상', '4. requiredBridgeStates ⊆ BRIDGE_STATES', () => {
  const req = H.HARBOR_ENTRY.requiredBridgeStates;
  assert.ok(Array.isArray(req));
  assert.deepEqual([...req], ['arrived', 'completed']);
  for (const state of req) {
    assert.ok(B.BRIDGE_STATES.includes(state), `unregistered state ${state}`);
  }
});

test('정상', '5. validateBridgeData/validateCatalog 통과', () => {
  const b1 = B.validateBridgeData();
  assert.equal(b1.ok, true);
  assert.deepEqual([...b1.errors], []);
  const b2 = B.validateBridgeData(B.BRIDGE);
  assert.equal(b2.ok, true);
  const c1 = H.validateCatalog();
  assert.equal(c1.ok, true);
  assert.deepEqual([...c1.errors], []);
  const c2 = H.validateCatalog(clone(H.HARBOR_CATALOG));
  assert.equal(c2.ok, true);
});

test('정상', '6. HARBOR_ENTRY.bridgeId 기반 planDeparture 통과', () => {
  const r = B.planDeparture(basePlayer());
  assert.equal(r.ok, true);
  assert.deepEqual([...r.errors], []);
  assert.equal(r.state, 'arrived');
  assert.deepEqual([...r.unmet], []);
  assert.equal(r.rewardPlan.receiptId, B.BRIDGE.rewardReceiptId);
  assert.equal(r.rewardPlan.activatesQuestId, B.ARRIVAL_QUEST_ID);
  assert.equal(r.rewardPlan.nextState, 'completed');
  assert.ok(H.HARBOR_ENTRY.requiredBridgeStates.includes(r.state));
  assert.equal(H.HARBOR_ENTRY.requiredRecord, `boss_defeat:${B.ACT1_BOSS_ID}`);
});

test('정상', '7. 상태 전이 허용/차단', () => {
  for (const [from, to] of [['locked', 'ready'], ['ready', 'boarded'], ['boarded', 'arrived'], ['arrived', 'completed']]) {
    assert.equal(B.validateTransition(from, to).ok, true, `${from}->${to}`);
  }
  for (const [from, to] of [
    ['locked', 'boarded'], ['locked', 'completed'], ['ready', 'locked'], ['arrived', 'boarded'],
    ['boarded', 'completed'], ['completed', 'arrived'], ['completed', 'ready'],
  ]) {
    assert.equal(B.validateTransition(from, to).ok, false, `${from}->${to}`);
  }
  assert.equal(B.validateTransition('constructor', 'ready').ok, false);
});

// ── 반례 7건 ───────────────────────────────────────────────────────────────
test('반례', '1. 구 파일명 bridgeId 거부', () => {
  const r = B.planDeparture(basePlayer({ voyageReceipt: voyageFor({ bridgeId: OLD_MODULE_ID }) }));
  assert.equal(r.ok, false);
  assert.equal(r.rewardPlan, null);
  assert.ok([...r.errors].includes('player:voyage-receipt-route-mismatch'));
  const bd = clone(B.BRIDGE);
  bd.id = OLD_MODULE_ID;
  const v = B.validateBridgeData(bd);
  assert.equal(v.ok, false);
  assert.ok([...v.errors].includes('bridge:id-mismatch'));
});

test('반례', '2. 공백 bridgeId 거부', () => {
  for (const ws of ['   ', ' act1_to_act2_departure', 'act1_to_act2_departure ']) {
    const r = B.planDeparture(basePlayer({ voyageReceipt: voyageFor({ bridgeId: ws }) }));
    assert.equal(r.ok, false, JSON.stringify(ws));
    assert.ok([...r.errors].includes('player:voyage-receipt-route-mismatch'));
  }
  const bd = clone(B.BRIDGE);
  bd.id = '   ';
  const v = B.validateBridgeData(bd);
  assert.equal(v.ok, false);
  assert.ok([...v.errors].includes('bridge:id-mismatch'));
});

test('반례', '3. bridgeId 누락 거부', () => {
  const vr = voyageFor();
  delete vr.bridgeId;
  const r = B.planDeparture(basePlayer({ voyageReceipt: vr }));
  assert.equal(r.ok, false);
  assert.ok([...r.errors].includes('player:voyage-receipt-route-mismatch'));
  const c = clone(H.HARBOR_CATALOG);
  delete c.entry.bridgeId;
  const v = H.validateCatalog(c);
  assert.equal(v.ok, false);
  assert.ok(v.errors.includes('catalog:entry-mismatch'));
});

test('반례', '4. 변조된 HARBOR_CATALOG.entry.bridgeId 거부', () => {
  for (const bad of [OLD_MODULE_ID, 'act1_to_act2_departure_2', '']) {
    const c = clone(H.HARBOR_CATALOG);
    c.entry.bridgeId = bad;
    const v = H.validateCatalog(c);
    assert.equal(v.ok, false, JSON.stringify(bad));
    assert.ok(v.errors.includes('catalog:entry-mismatch'));
  }
});

test('반례', '5. bridgeModuleId 누락 거부', () => {
  const e = clone(H.HARBOR_ENTRY);
  delete e.bridgeModuleId;
  assert.ok(entryShapeErrors(e).includes('entry:bridgeModuleId'));
  const c = clone(H.HARBOR_CATALOG);
  delete c.entry.bridgeModuleId;
  const v = H.validateCatalog(c);
  assert.equal(v.ok, false);
  assert.ok(v.errors.includes('catalog:entry-mismatch'));
  const blank = clone(H.HARBOR_ENTRY);
  blank.bridgeModuleId = '   ';
  assert.ok(entryShapeErrors(blank).includes('entry:bridgeModuleId'));
});

test('반례', '6. 던지는 getter fail-closed', () => {
  let ranCatalog = false;
  const evil = clone(H.HARBOR_CATALOG);
  Object.defineProperty(evil.entry, 'bridgeId', {
    enumerable: true,
    get() { ranCatalog = true; throw new Error('boom'); },
  });
  const v = H.validateCatalog(evil);
  assert.equal(v.ok, false);
  assert.equal(ranCatalog, false);

  let ranPlayer = false;
  const p = basePlayer();
  Object.defineProperty(p.voyageReceipt, 'bridgeId', {
    enumerable: true,
    get() { ranPlayer = true; throw new Error('boom'); },
  });
  const r = B.planDeparture(p);
  assert.equal(r.ok, false);
  assert.equal(ranPlayer, false);
});

test('반례', '7. 미완료 보상 청구·비존재 스테이지 거부', () => {
  const incomplete = H.planRewardClaim({
    stageId: 'h8_fallen_archbishop',
    completedStageIds: ['h1_arrival_seal'],
    claimedReceiptIds: [],
  });
  assert.equal(incomplete.ok, false);
  assert.ok(incomplete.errors.includes('claim:stage-not-completed'));
  for (const bad of ['h9_missing_stage', 'constructor', '']) {
    const r = H.planRewardClaim({ stageId: bad, completedStageIds: [], claimedReceiptIds: [] });
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.ok(r.errors.includes('claim:stage-unregistered'));
  }
});

for (const line of results) console.log(line);
console.log(`positive ${posPass}/7, negative ${negPass}/7`);
if (fail === 0) {
  console.log(`ALL PASSED: ${pass}/${pass + fail}`);
} else {
  console.error(`FAILED: ${pass}/${pass + fail}`);
  process.exit(1);
}
