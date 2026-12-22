import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  validateBlueprint, generateBlockModule, generateBatch, describeFactory,
} from '../src/rpg/block_factory_generator_v49.js';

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

t('조립형은 찍기 전 바인딩 검증', () => {
  assert.equal(validateBlueprint(assemblyBp).ok, true);
  assert.equal(validateBlueprint({
    ...assemblyBp,
    steps: [{ step: 'x', block: 'no_such_block', bind: {} }],
  }).ok, false);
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
  const batch = generateBatch([catalogBp, rewardBp, assemblyBp]);
  assert.equal(batch.ok, true);
  assert.equal(batch.count, 3);
  assert.equal(batch.files.length, 6);
  assert.equal(generateBatch([catalogBp, catalogBp]).ok, false);
  assert.equal(generateBatch([catalogBp, { ...rewardBp, silverAmount: -1 }]).ok, false);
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
const batch = generateBatch([catalogBp, rewardBp, assemblyBp]);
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
  assert.equal(mod.plan().ok, true);
  const first = mod.run({ event_id: 'evt_9' }, { silver: 10, receiptIds: [] });
  assert.equal(first.ok, true);
  assert.equal(first.silver, 40);
  const again = mod.run({ event_id: 'evt_9' }, { silver: first.silver, receiptIds: first.receiptIds });
  assert.equal(again.silver, 40);
});

console.log(`PASS ${pass}`);
