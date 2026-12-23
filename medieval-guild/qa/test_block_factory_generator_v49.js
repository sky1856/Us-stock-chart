import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  BLOCK_META, MODULE_ID, MODULE_VERSION, FACTORY_VERSION,
  RESERVED_FILE_BASES, WRITE_POLICY, isReservedFileBase,
  validateBlueprint, generateBlockModule, generateBatch, describeFactory,
} from '../src/rpg/block_factory_generator_v49.js';
import * as engine from '../src/rpg/block_assembly_engine_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(`ok ${pass} - ${name}`); };
const ta = async (name, fn) => { await fn(); pass += 1; console.log(`ok ${pass} - ${name}`); };

const catalogBp = {
  id: 'sample_torch_catalog', labelKo: '횃불 카탈로그', kind: 'catalog',
  items: [
    { id: 'torch_oak', labelKo: '참나무 횃불', power: 10 },
    { id: 'torch_iron', labelKo: '철 횃불', power: 16 },
  ],
};
const rewardBp = {
  id: 'sample_boss_reward', labelKo: '보스 보상', kind: 'reward',
  silverAmount: 120, receiptPrefix: 'sample_boss_reward:',
  requiredRecord: 'boss_defeat:blood_lord',
};
const assemblyBp = {
  id: 'sample_reward_assembly', labelKo: '보상 조립', kind: 'assembly',
  steps: [
    { step: 'pay', block: 'silver_reward', bind: { amount: { value: 30 }, event_id: '$input.event_id' } },
  ],
};

t('설계도 검증', () => {
  assert.equal(validateBlueprint(catalogBp).ok, true);
  assert.equal(validateBlueprint({ ...catalogBp, kind: 'nope' }).ok, false);
  assert.equal(validateBlueprint({ ...catalogBp, labelKo: '123' }).ok, false);
  assert.equal(validateBlueprint({ ...rewardBp, silverAmount: 0 }).ok, false);
  assert.equal(validateBlueprint({ ...rewardBp, receiptPrefix: 'Bad Prefix' }).ok, false);
  assert.equal(validateBlueprint({ ...catalogBp, fileBase: 'common_module_core_v49' }).ok, false);
  assert.equal(validateBlueprint({
    ...catalogBp,
    items: [catalogBp.items[0], catalogBp.items[0]],
  }).ok, false);
});

t('P0 예약 fileBase: 자기 엔진·함수/QA·기존 파일 거부 (DOT #449)', () => {
  assert.equal(FACTORY_VERSION, 'block-factory-v49.4');
  assert.ok(RESERVED_FILE_BASES.includes('dark_muse_engine_automation_v50'));
  for (const fileBase of [
    'dark_muse_engine_automation_v50', 'dark_muse_engine_next',
    'block_factory_generator_v49', 'common_module_core_v49',
    'test_sample_torch', 'sample_engine', 'sample_engine_v2',
    'validate_blueprint', 'generate_batch', 'package',
  ]) {
    const r = validateBlueprint({ ...catalogBp, fileBase });
    assert.equal(r.ok, false, fileBase);
    assert.equal(r.reason, 'blueprint-file-reserved', fileBase);
    assert.equal(isReservedFileBase(fileBase), true, fileBase);
  }
  // id에서 유도되는 기본 fileBase도 예약 규칙을 피할 수 없다.
  assert.equal(validateBlueprint({
    ...catalogBp, id: 'dark_muse_engine_automation',
  }).reason, 'blueprint-file-reserved');
  // 호출 측이 아는 기존 파일은 모듈/QA 경로 모두 대조한다.
  assert.equal(validateBlueprint(catalogBp, {
    existingPaths: ['medieval-guild/src/rpg/sample_torch_catalog_v49.js'],
  }).reason, 'blueprint-file-reserved');
  assert.equal(validateBlueprint(catalogBp, {
    reservedPaths: ['medieval-guild/qa/test_sample_torch_catalog_v49.js'],
  }).reason, 'blueprint-file-reserved');
  assert.equal(validateBlueprint(catalogBp, {
    existingFileBases: ['sample_torch_catalog_v49'],
  }).reason, 'blueprint-file-reserved');
  assert.equal(validateBlueprint(catalogBp, {
    existingPaths: ['medieval-guild/src/rpg/unrelated_v49.js'],
  }).ok, true);
  // 생성·배치에서도 예약 설계도는 파일을 만들지 않는다.
  assert.equal(generateBlockModule({
    ...rewardBp, fileBase: 'dark_muse_engine_automation_v50',
  }).ok, false);
  assert.equal(generateBatch([
    catalogBp, { ...rewardBp, fileBase: 'dark_muse_engine_automation_v50' },
  ]).ok, false);
});

t('P0 신규 파일-only 기본 쓰기 정책 명시', () => {
  assert.equal(WRITE_POLICY.mode, 'new-file-only');
  assert.equal(WRITE_POLICY.overwriteExisting, false);
  // pending 예약(claim)·거부·no-write는 overwrite 증거가 아니다.
  assert.equal(WRITE_POLICY.pendingClaimIsOwnership, false);
  assert.equal(WRITE_POLICY.deniedOrNoWriteGrantsOverwrite, false);
  assert.equal(WRITE_POLICY.atomicCreateOnly, true);
  assert.equal(WRITE_POLICY.truncateOnFailure, false);
  assert.equal(
    WRITE_POLICY.overwriteRequires,
    'proven-per-file-write-receipt-or-trusted-manifest',
  );
  const generated = generateBlockModule(catalogBp);
  assert.equal(generated.manifest.writePolicy, 'new-file-only');
  assert.ok(generated.files.every((f) => f.writeMode === 'create-only'
    && f.overwrite === false));
  assert.equal(describeFactory().writePolicy.mode, 'new-file-only');
});

t('조립형은 찍기 전 바인딩 검증', () => {
  assert.equal(validateBlueprint(assemblyBp, engine).ok, true);
  assert.equal(validateBlueprint({
    ...assemblyBp,
    steps: [{ step: 'xx', block: 'no_such_block', bind: {} }],
  }, engine).ok, false);
  // deps 주입 없이는 조립형 fail-closed (직접 import 금지 규격).
  assert.equal(validateBlueprint(assemblyBp).reason, 'deps-missing');
});

t('결정론: 같은 설계도는 같은 파일', () => {
  const a = generateBlockModule(rewardBp);
  const b = generateBlockModule(rewardBp);
  assert.equal(a.ok, true);
  assert.deepEqual(a.files, b.files);
  assert.equal(a.files.length, 2);
  assert.match(a.files[0].path, /^medieval-guild\/src\/rpg\//);
  assert.match(a.files[1].path, /^medieval-guild\/qa\/test_/);
});

t('배치 all-or-nothing·중복 거부', () => {
  const batch = generateBatch([catalogBp, rewardBp, assemblyBp], engine);
  assert.equal(batch.ok, true);
  assert.equal(batch.count, 3);
  assert.equal(batch.files.length, 6);
  assert.equal(generateBatch([catalogBp, catalogBp], engine).ok, false);
  assert.equal(generateBatch([catalogBp, { ...rewardBp, silverAmount: -1 }], engine).ok, false);
  assert.equal(generateBatch([]).ok, false);
});

t('코드 주입 시도 무력화', () => {
  const evil = generateBlockModule({
    ...catalogBp,
    id: 'evil_catalog',
    labelKo: '악성 `; process.exit(1); // 카탈로그',
    items: [{ id: 'evil_item', labelKo: '악성 ${process.exit(1)} 아이템' }],
  });
  assert.equal(evil.ok, true);
  assert.ok(!evil.files[0].content.includes('process.exit(1); //\n'));
  assert.ok(evil.files[0].content.includes('\\u0060') || evil.files[0].content.includes('악성 `'));
});

t('던지는 getter 미실행', () => {
  let called = 0;
  const evil = { ...rewardBp };
  Object.defineProperty(evil, 'silverAmount', {
    enumerable: true, get() { called += 1; throw new Error('x'); },
  });
  assert.equal(generateBlockModule(evil).ok, false);
  assert.equal(called, 0);
});

t('공장 설명', () => {
  const d = describeFactory();
  assert.equal(d.ok, true);
  assert.deepEqual([...d.kinds], ['catalog', 'reward', 'assembly']);
});

// 찍힌 모듈을 실제로 실행해 규약이 박혔는지 확인한다.
const here = dirname(fileURLToPath(import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'block-factory-'));
mkdirSync(join(root, 'medieval-guild/src/rpg'), { recursive: true });
mkdirSync(join(root, 'medieval-guild/qa'), { recursive: true });
for (const name of ['common_module_core_v49.js', 'block_assembly_engine_v49.js']) {
  copyFileSync(join(here, '../src/rpg', name), join(root, 'medieval-guild/src/rpg', name));
}
// Node 20: .js ESM은 syntax detection에 기대지 않는다. repo의 범위 한정
// package.json(type:module)을 temp 트리에도 복사해 실제 배치를 재현한다.
copyFileSync(join(here, '../src/rpg/package.json'), join(root, 'medieval-guild/src/rpg/package.json'));
copyFileSync(join(here, 'package.json'), join(root, 'medieval-guild/qa/package.json'));
const batch = generateBatch([catalogBp, rewardBp, assemblyBp], engine);
for (const file of batch.files) writeFileSync(join(root, file.path), file.content);

await ta('찍힌 카탈로그 모듈 실행', async () => {
  const mod = await import(pathToFileURL(join(root, 'medieval-guild/src/rpg/sample_torch_catalog_v49.js')).href);
  assert.equal(mod.validateCatalog().count, 2);
  assert.equal(mod.getItem('torch_iron').power, 16);
});

await ta('찍힌 보상 모듈: 중복 paid 0·소수 정밀도 보존', async () => {
  const mod = await import(pathToFileURL(join(root, 'medieval-guild/src/rpg/sample_boss_reward_v49.js')).href);
  const records = ['boss_defeat:blood_lord'];
  const first = mod.planClaim({ silver: 287.20896, receiptIds: [], records, eventId: 'evt_1' });
  assert.equal(first.ok, true);
  assert.equal(first.paid, 120);
  assert.equal(first.nextSilver, 407.20896);
  assert.equal(first.nextSilverDisplay, 407);
  const again = mod.planClaim({
    silver: first.nextSilver, receiptIds: first.nextReceiptIds, records, eventId: 'evt_1',
  });
  assert.equal(again.duplicate, true);
  assert.equal(again.paid, 0);
  assert.equal(again.requested, 120);
  assert.equal(again.nextSilver, 407.20896);
  assert.equal(mod.planClaim({ silver: 0, receiptIds: [], records: [], eventId: 'evt_2' }).ok, false);
});

await ta('찍힌 조립 모듈 실행·중복 지급 0', async () => {
  const mod = await import(pathToFileURL(join(root, 'medieval-guild/src/rpg/sample_reward_assembly_v49.js')).href);
  assert.equal(mod.plan().reason, 'deps-missing');
  assert.equal(mod.plan(engine).ok, true);
  const first = mod.run({ event_id: 'evt_9' }, { silver: 10, receiptIds: [] }, engine);
  assert.equal(first.ok, true);
  assert.equal(first.silver, 40);
  const again = mod.run({ event_id: 'evt_9' }, { silver: first.silver, receiptIds: first.receiptIds }, engine);
  assert.equal(again.silver, 40);
  assert.equal(again.outputs.pay.paid, 0);
});

t('CHOCO 규격: 공장 BLOCK_META', () => {
  assert.equal(MODULE_ID, 'block_factory_generator');
  assert.equal(MODULE_VERSION, 49);
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.deepEqual([...BLOCK_META.deps], ['common_module_core']);
});

// DOT #449 반례: 옛 런타임에서는 조립 템플릿이 287.20896 잔액을
// wallet-shape로 거부하고 중복 시 paid:10이 나갔다. 공용 경로를 고친 뒤
// 카탈로그·보상·조립 템플릿에 같은 잔액·재시도 계약을 적용한다.
await ta('공통 계약: 카탈로그 조회 잔액 불변', async () => {
  const mod = await import(pathToFileURL(join(root, 'medieval-guild/src/rpg/sample_torch_catalog_v49.js')).href);
  const r = mod.planLookup({ id: 'torch_oak', silverText: '287.20896' });
  assert.equal(r.ok, true);
  assert.equal(r.paid, 0);
  assert.equal(r.silverText, '287.20896');
  assert.equal(mod.planLookup({ id: 'torch_oak', silverText: '287.20896', silverDelta: 10 }).ok, false);
});

await ta('공통 계약: 보상 템플릿 287.20896·중복 paid 0·저장 실패 재시도', async () => {
  const mod = await import(pathToFileURL(join(root, 'medieval-guild/src/rpg/sample_boss_reward_v49.js')).href);
  const records = ['boss_defeat:blood_lord'];
  const first = mod.planClaim({ silverText: '287.20896', receiptIds: [], records, eventId: 'evt_contract' });
  assert.equal(first.ok, true);
  assert.equal(first.nextSilverText, '407.20896');
  const retry = mod.planClaim({ silverText: '287.20896', receiptIds: [], records, eventId: 'evt_contract' });
  assert.deepEqual(retry.commit, first.commit);
  const saved = JSON.parse(JSON.stringify({ silverText: first.commit.silverText, receiptIds: first.commit.receiptIds }));
  const again = mod.planClaim({ ...saved, records, eventId: 'evt_contract' });
  assert.equal(again.duplicate, true);
  assert.equal(again.paid, 0);
  assert.equal(again.nextSilverText, '407.20896');
});

await ta('공통 계약: 조립 템플릿 287.20896 수용·중복 paid 0 (paid:10 반례)', async () => {
  const bp10 = {
    id: 'contract_reward_assembly', labelKo: '계약 보상 조립', kind: 'assembly',
    steps: [{ step: 'pay', block: 'silver_reward', bind: { amount: { value: 10 }, event_id: '$input.event_id' } }],
  };
  const generated = generateBlockModule(bp10, engine);
  assert.equal(generated.ok, true);
  for (const file of generated.files) writeFileSync(join(root, file.path), file.content);
  const mod = await import(pathToFileURL(join(root, 'medieval-guild/src/rpg/contract_reward_assembly_v49.js')).href);
  const first = mod.run({ event_id: 'evt_contract' }, { silverText: '287.20896', receiptIds: [] }, engine);
  assert.equal(first.ok, true);
  assert.equal(first.silverText, '297.20896');
  assert.equal(first.outputs.pay.paid, 10);
  const retry = mod.run({ event_id: 'evt_contract' }, { silverText: '287.20896', receiptIds: [] }, engine);
  assert.deepEqual(retry.commit, first.commit);
  const saved = JSON.parse(JSON.stringify({ silverText: first.commit.silverText, receiptIds: first.commit.receiptIds }));
  const again = mod.run({ event_id: 'evt_contract' }, saved, engine);
  assert.equal(again.silverText, '297.20896');
  assert.equal(again.outputs.pay.paid, 0);
  assert.equal(again.outputs.pay.requested, 10);
  // 생명주기 래퍼도 같은 계약 + dispose 누수 0.
  const life = mod.createAssembly(engine).block;
  assert.equal(life.init({}).ok, true);
  assert.equal(life.init({}).already, true);
  const viaLife = life.update({ input: { event_id: 'evt_life' }, context: { silverText: '287.20896', receiptIds: [] } });
  assert.equal(viaLife.silverText, '297.20896');
  assert.equal(life.dispose().ok, true);
  assert.equal(life.resourceCount(), 0);
});

await ta('찍힌 모듈 QA 3종 실제 실행', async () => {
  for (const name of ['sample_torch_catalog_v49', 'sample_boss_reward_v49', 'sample_reward_assembly_v49', 'contract_reward_assembly_v49']) {
    const out = execFileSync(process.execPath, [join(root, 'medieval-guild/qa', `test_${name}.js`)], { encoding: 'utf8' });
    assert.match(out, /PASS \d+/);
  }
});

console.log(`PASS ${pass}`);
