// 독립 Node QA: node medieval-guild/qa/test_act1_destructible_props_v49.js
import {
  PROP_KINDS, PROP_ZONES, DROP_TABLES, PROP_PLACEMENTS, LEDGER_LIMIT,
  RECEIPT_SYSTEM, VERIFICATION_LEVELS, NUMERIC_HYPOTHESIS, ATOMIC_SAVE_SPEC,
  validateCatalog, receiptKeyFor, planBreak,
} from '../src/rpg/act1_destructible_props_v49.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } };
const seq = (vals) => { let i = 0; const f = () => vals[i++]; f.calls = () => i; return f; };

// 카탈로그 기본
ok(validateCatalog(PROP_KINDS, PROP_ZONES, DROP_TABLES, PROP_PLACEMENTS).ok, 'own catalog valid');
ok(PROP_KINDS.length === 4 && PROP_PLACEMENTS.length === 24 && PROP_ZONES.length === 4, 'counts 4/24/4');
ok(PROP_KINDS.map(k => k.nameKo).join(',') === '기둥,나무상자,항아리,통', 'korean kind names');
ok(PROP_KINDS.every(k => k.hp > 0 && k.shardsMobile <= k.shardsDesktop), 'hp/shards mobile<=desktop');
ok(new Set(PROP_PLACEMENTS.map(p => p.id)).size === 24, 'unique instance ids');
ok(new Set(PROP_PLACEMENTS.map(p => `${p.zoneId}:${p.x}:${p.z}`)).size === 24, 'unique coords');
for (const k of PROP_KINDS) ok(PROP_PLACEMENTS.filter(p => p.kindId === k.id).length === 6, `6 per kind ${k.id}`);
ok(Math.abs(NUMERIC_HYPOTHESIS.expectedPotionTotal - 4.08) < 1e-9, 'hypothesis potions');
ok(VERIFICATION_LEVELS.module === 'module_qa_only' && VERIFICATION_LEVELS.integration === 'not_verified'
   && VERIFICATION_LEVELS.realDevice === 'not_verified', 'verification levels');
ok(ATOMIC_SAVE_SPEC.writeRewardAndReceiptTogether && ATOMIC_SAVE_SPEC.onFailure === 'write_neither', 'atomic spec');
ok(Object.isFrozen(PROP_PLACEMENTS) && Object.isFrozen(PROP_PLACEMENTS[0]), 'frozen data');

// 정상 계획: rng 0 -> goldMin, 포션 확률 내
let r = planBreak({ instanceId: 'gate_jar_01', runId: 'run1', ledger: [], rng: seq([0, 0]) });
ok(r.ok && r.status === 'planned' && r.reward.gold === 5 && r.reward.potions === 1, 'plan min gold + potion');
ok(r.receiptKey === `${RECEIPT_SYSTEM}:gate_jar_01` && r.receipt.receiptKey === r.receiptKey, 'fixed receipt key');
ok(r.atomicSaveUnit.receipt === r.receipt && r.atomicSaveUnit.reward === r.reward, 'atomic save unit');
// rng 상한 근처 -> goldMax, 포션 없음. {next()} 형태도 허용
r = planBreak({ instanceId: 'gate_pillar_01', ledger: [], rng: { next: seq([0.999999, 0.999999]) } });
ok(r.ok && r.reward.gold === 60 && r.reward.potions === 0, 'plan max gold no potion via {next}');
// 포션 경계: roll == chance -> 없음
r = planBreak({ instanceId: 'gate_jar_01', ledger: [], rng: seq([0.5, 0.25]) });
ok(r.ok && r.reward.potions === 0 && r.reward.gold === 15, 'potion boundary');

// 멱등: 같은 인스턴스, 새 runId여도 중복 지급 0
const first = planBreak({ instanceId: 'gate_crate_01', runId: 'run1', ledger: [], rng: seq([0.5, 0.5]) });
const rng2 = seq([0, 0]);
const again = planBreak({ instanceId: 'gate_crate_01', runId: 'brand_new_run', ledger: [first.receipt], rng: rng2 });
ok(again.ok && again.status === 'already_broken' && again.reward.gold === 0 && again.reward.potions === 0, 'idempotent new runId');
ok(rng2.calls() === 0, 'duplicate does not consume rng');
ok(receiptKeyFor('gate_crate_01') === first.receiptKey, 'receiptKeyFor stable');

// 타 시스템 영수증 무시(같은 키여도)
r = planBreak({ instanceId: 'gate_crate_01', ledger: [{ system: 'other_system', receiptKey: first.receiptKey }], rng: seq([0, 0.99]) });
ok(r.ok && r.status === 'planned', 'other system receipt ignored');

// 장부 상한 선검사: 1000건이면 rng 미소비·지급 없음
const full = Array.from({ length: LEDGER_LIMIT }, (_, i) => ({ system: 'other', n: i }));
const rng3 = seq([0, 0]);
r = planBreak({ instanceId: 'gate_crate_01', ledger: full, rng: rng3 });
ok(!r.ok && r.reason === 'ledger_full' && r.reward.gold === 0 && rng3.calls() === 0, 'ledger cap precheck');
// 999건이면 허용
r = planBreak({ instanceId: 'gate_crate_01', ledger: full.slice(0, 999), rng: seq([0, 0.99]) });
ok(r.ok && r.status === 'planned', 'ledger 999 allowed');

// 무효 rng: 대체 지급 없음
for (const [name, rng] of [
  ['nan', () => NaN], ['one', () => 1], ['negative', () => -0.1], ['inf', () => Infinity],
  ['string', () => '0.5'], ['throw', () => { throw new Error('x'); }],
  ['second invalid', seq([0.5, NaN])], ['null rng', null], ['number rng', 42],
]) {
  const out = planBreak({ instanceId: 'gate_jar_01', ledger: [], rng });
  ok(!out.ok && out.reward.gold === 0 && out.receipt === null, `invalid rng ${name}`);
}
// rng next getter 미실행
let getterRan = false;
const evilRng = {}; Object.defineProperty(evilRng, 'next', { enumerable: true, get() { getterRan = true; return () => 0; } });
r = planBreak({ instanceId: 'gate_jar_01', ledger: [], rng: evilRng });
ok(!r.ok && !getterRan, 'rng getter not executed');

// 입력 위조: 외부 receiptId/receiptKey 주입, 미지 인스턴스, 프로토타입 키
for (const [name, input] of [
  ['receiptId inject', { instanceId: 'gate_jar_01', ledger: [], rng: seq([0, 0]), receiptId: 'x' }],
  ['receiptKey inject', { instanceId: 'gate_jar_01', ledger: [], rng: seq([0, 0]), receiptKey: 'x' }],
  ['unknown instance', { instanceId: 'nope_01', ledger: [], rng: seq([0, 0]) }],
  ['proto instance', { instanceId: '__proto__', ledger: [], rng: seq([0, 0]) }],
  ['constructor instance', { instanceId: 'constructor', ledger: [], rng: seq([0, 0]) }],
  ['numeric instance', { instanceId: 123, ledger: [], rng: seq([0, 0]) }],
]) {
  const out = planBreak(input);
  ok(!out.ok && out.reward.gold === 0, `reject ${name}`);
}
// 입력 getter 미실행
getterRan = false;
const evilInput = { ledger: [], rng: seq([0, 0]) };
Object.defineProperty(evilInput, 'instanceId', { enumerable: true, get() { getterRan = true; return 'gate_jar_01'; } });
r = planBreak(evilInput);
ok(!r.ok && !getterRan, 'input getter not executed');
// sparse ledger / 위조 영수증
const sparse = []; sparse.length = 3;
ok(!planBreak({ instanceId: 'gate_jar_01', ledger: sparse, rng: seq([0, 0]) }).ok, 'sparse ledger rejected');
ok(!planBreak({ instanceId: 'gate_jar_01', ledger: [{ system: RECEIPT_SYSTEM, receiptKey: 'forged', instanceId: 'gate_jar_01', gold: 5, potions: 0 }], rng: seq([0, 0]) }).ok, 'forged receipt key rejected');
ok(!planBreak({ instanceId: 'gate_jar_01', ledger: [first.receipt, first.receipt], rng: seq([0, 0]) }).ok, 'duplicate receipts in ledger rejected');

// 카탈로그 위조 반례
const clone = (v) => JSON.parse(JSON.stringify(v));
const bad = (mutate, name) => {
  const k = clone(PROP_KINDS), z = clone(PROP_ZONES), d = clone(DROP_TABLES), p = clone(PROP_PLACEMENTS);
  mutate(k, z, d, p);
  ok(!validateCatalog(k, z, d, p).ok, `catalog reject ${name}`);
};
bad((k) => { k[0].nameKo = 'Pillar'; }, 'english name');
bad((k) => { k[0].nameKo = '기둥2'; }, 'digit in name');
bad((k) => { k[0].hp = NaN; }, 'NaN hp (json null)');
bad((k) => { k[0].hp = 1e15; }, 'huge hp');
bad((k) => { k[0].shardsMobile = k[0].shardsDesktop + 1; }, 'mobile shards exceed');
bad((k) => { k[1].id = k[0].id; }, 'duplicate kind id');
bad((k, z, d) => { d[0].potionChance = 0.5; }, 'probability sum forgery');
bad((k, z, d) => { d[0].potionChance = 1.5; d[0].noPotionChance = -0.5; }, 'probability range forgery');
bad((k, z, d) => { d[0].goldMin = 999; }, 'gold range inverted');
bad((k, z, d, p) => { p[1].id = p[0].id; }, 'duplicate instance id');
bad((k, z, d, p) => { p[1].x = p[0].x; p[1].z = p[0].z; p[1].zoneId = p[0].zoneId; }, 'duplicate coordinate');
bad((k, z, d, p) => { p[0].x = 1e12; }, 'huge coordinate');
bad((k, z, d, p) => { p[0].kindId = '__proto__'; }, 'proto kind ref');
bad((k, z, d, p) => { p[0].zoneId = 'nowhere'; }, 'unknown zone');
// sparse 배치 / getter 종류
const sparseP = clone(PROP_PLACEMENTS); delete sparseP[3];
ok(!validateCatalog(PROP_KINDS, PROP_ZONES, DROP_TABLES, sparseP).ok, 'sparse placements rejected');
getterRan = false;
const evilKind = { id: 'pillar', hp: 80, shardsDesktop: 24, shardsMobile: 12 };
Object.defineProperty(evilKind, 'nameKo', { enumerable: true, get() { getterRan = true; return '기둥'; } });
ok(!validateCatalog([evilKind, ...clone(PROP_KINDS).slice(1)], PROP_ZONES, DROP_TABLES, PROP_PLACEMENTS).ok && !getterRan, 'kind getter not executed');

console.log(`PASS ${pass} FAIL ${fail}`);
process.exit(fail ? 1 : 0);
