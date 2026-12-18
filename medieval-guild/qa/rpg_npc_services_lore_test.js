// rpg_npc_services_lore_test.js — S 블록 NPC 서비스/대사 검증
// 실행: node medieval-guild/qa/rpg_npc_services_lore_test.js
import { readFileSync } from 'node:fs';
import {
  NPCS, DIALOGUES, DIALOGUE_CONTEXTS, FALLBACK_DIALOGUE, BLESSINGS,
  SERVICE_PRICES_TEST_HYPOTHESIS, APPRAISAL_ROUTE,
  createNpcServiceState, repairEquipment, refillPotions, receiveBlessing,
  routeAppraisal, requestAppraisal, getDialogue, listDialogues,
  quoteRepair, quotePotionRefill, quoteBlessing, activeBlessings,
  parseDecimal, subtractDecimal, compareDecimal, formatSilverForDisplay,
} from '../src/rpg/npc_services_lore.js';

let checks = 0;
let failures = 0;
function check(name, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error('FAIL:', name); }
}
function eq(name, actual, expected) {
  check(`${name} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`,
    JSON.stringify(actual) === JSON.stringify(expected));
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// --- 소스 경계: DOM/전역 난수 없음 ---
const src = readFileSync(new URL('../src/rpg/npc_services_lore.js', import.meta.url), 'utf8');
check('no Math.random in source', !src.includes('Math.random'));
check('no document in source', !src.includes('document'));
check('no window in source', !src.includes('window'));
check('no round6 in source', !src.includes('round6'));
check('prices marked test hypothesis',
  SERVICE_PRICES_TEST_HYPOTHESIS.note.includes('TEST_HYPOTHESIS'));
check('no appraisal price key',
  !Object.keys(SERVICE_PRICES_TEST_HYPOTHESIS).some((k) => /apprais/i.test(k)));

// --- NPC / 대사 카탈로그 ---
eq('3 npcs', NPCS.map((n) => n.id), ['blacksmith', 'appraiser', 'priest']);
check('dialogues >= 30', DIALOGUES.length >= 30);
eq('dialogue ids unique', new Set(DIALOGUES.map((d) => d.id)).size, DIALOGUES.length);
eq('dialogue texts unique', new Set(DIALOGUES.map((d) => d.text)).size, DIALOGUES.length);
for (const npc of NPCS) {
  for (const ctx of DIALOGUE_CONTEXTS) {
    check(`dialogue ${npc.id}/${ctx} >=2`, listDialogues(npc.id, ctx).length >= 2);
  }
  check(`npc ${npc.id} has services`, npc.services.length >= 1);
}
check('all dialogues non-empty Korean text',
  DIALOGUES.every((d) => typeof d.text === 'string' && d.text.length > 10));

// --- 대사 결정론 / RNG 호환 / fallback ---
const d1 = getDialogue('blacksmith', 'greeting', { seed: 'abc' });
const d2 = getDialogue('blacksmith', 'greeting', { seed: 'abc' });
eq('same seed same dialogue', d1.dialogue.id, d2.dialogue.id);
eq('index 0', getDialogue('priest', 'lore', { index: 0 }).dialogue.id,
  listDialogues('priest', 'lore')[0].id);
eq('index wraps', getDialogue('priest', 'lore', { index: 2 }).dialogue.id,
  listDialogues('priest', 'lore')[0].id);
eq('negative index wraps', getDialogue('priest', 'lore', { index: -1 }).dialogue.id,
  listDialogues('priest', 'lore')[1].id);
eq('rng function 0', getDialogue('appraiser', 'service', { rng: () => 0 }).dialogue.id,
  listDialogues('appraiser', 'service')[0].id);
eq('rng function 0.99', getDialogue('appraiser', 'service', { rng: () => 0.99 }).dialogue.id,
  listDialogues('appraiser', 'service')[1].id);
eq('rng {next()}', getDialogue('appraiser', 'service', { rng: { next: () => 0.99 } }).dialogue.id,
  listDialogues('appraiser', 'service')[1].id);
for (const [name, rng] of [
  ['NaN', () => NaN], ['Infinity', () => Infinity], ['negative', () => -0.1],
  ['one', () => 1], ['string', () => '0.5'], ['throws', () => { throw new Error('x'); }],
  ['bad object', {}], ['number', 42],
]) {
  const r = getDialogue('blacksmith', 'lore', { rng });
  check(`invalid rng ${name} fallback`, r.ok && r.fallback === true
    && r.dialogue.id === listDialogues('blacksmith', 'lore')[0].id);
  check(`invalid rng ${name} no reward fields`,
    !('charged' in r) && !('silver' in r) && !('reward' in r));
}
const unknown = getDialogue('nobody', 'greeting');
check('unknown npc fallback dialogue', !unknown.ok && unknown.dialogue === FALLBACK_DIALOGUE);
check('unknown context fallback', !getDialogue('priest', 'nope').ok);
check('no-key default dialogue works', getDialogue('priest').ok);
check('bad index fallback', getDialogue('priest', 'lore', { index: 1.5 }).fallback === true);
check('bad seed fallback', getDialogue('priest', 'lore', { seed: {} }).fallback === true);

// --- 십진 연산: 소수 은화 완전 보존 ---
eq('parse preserves', parseDecimal('287.2089609'), '287.2089609');
eq('parse number preserves', parseDecimal(287.2089609), '287.2089609');
eq('parse trims zeros', parseDecimal('100.5000'), '100.5');
eq('parse exponent', parseDecimal('1.5e3'), '1500');
eq('parse invalid', parseDecimal('12a'), null);
eq('parse NaN', parseDecimal(NaN), null);
eq('parse object', parseDecimal({}), null);
eq('subtract preserves precision', subtractDecimal('287.2089609', '12'), '275.2089609');
eq('subtract fractional', subtractDecimal('287.2089609', '0.2089609'), '287');
eq('subtract tiny', subtractDecimal('0.0000001', '0.0000001'), '0');
eq('subtract negative result', subtractDecimal('1', '2.5'), '-1.5');
eq('subtract invalid', subtractDecimal('x', '1'), null);
eq('compare eq', compareDecimal('10.0', '10'), 0);
eq('compare lt', compareDecimal('9.999', '10'), -1);
eq('compare gt', compareDecimal('10.001', '10'), 1);
eq('compare invalid', compareDecimal(null, '1'), null);
eq('display truncates only for display', formatSilverForDisplay('287.2089609'), '287');
eq('display invalid', formatSilverForDisplay('x'), null);

// --- 상태 생성 ---
const s0 = createNpcServiceState({ silver: '287.2089609', potions: 2, potionCap: 5 });
eq('state silver string preserved', s0.silver, '287.2089609');
eq('state defaults', createNpcServiceState().silver, '0');
eq('state negative silver rejected', createNpcServiceState({ silver: '-1' }), null);
eq('state potions over cap rejected', createNpcServiceState({ potions: 6, potionCap: 5 }), null);
eq('state contaminated rejected', createNpcServiceState('x'), null);
eq('state NaN silver rejected', createNpcServiceState({ silver: NaN }), null);

// --- 수리 성공 + 원자성 + 입력 무변경 ---
const s0Before = clone(s0);
const item = { id: 'sword1', durability: 40, maxDurability: 100 };
const itemBefore = clone(item);
const r1 = repairEquipment(s0, { requestId: 'repair-1', item });
// 비용 가설: 5 + 2*(100-40) = 125
check('repair ok', r1.ok && r1.code === 'OK');
eq('repair charged', r1.charged, '125');
eq('repair chargedNow', r1.chargedNow, '125');
eq('repair silver precision preserved', r1.state.silver, '162.2089609');
eq('repair item restored', r1.item.durability, 100);
eq('repair result inside state (atomic save)', r1.state.equipment.sword1.durability, 100);
check('repair ledger inside state', Boolean(r1.state.ledger['repair-1']));
eq('repair silverAfter', r1.silverAfter, '162.2089609');
check('repair dialogue present', typeof r1.dialogue.text === 'string');
eq('input state unmutated', s0, s0Before);
eq('input item unmutated', item, itemBefore);
eq('quote repair', quoteRepair(item).cost, '125');

// 수리 replay: 재차감 없음, 같은 결과
const r1Replay = repairEquipment(r1.state, { requestId: 'repair-1', item });
check('repair replay ok', r1Replay.ok && r1Replay.replayed === true);
eq('repair replay chargedNow 0', r1Replay.chargedNow, '0');
eq('repair replay silver unchanged', r1Replay.state.silver, '162.2089609');
eq('repair replay same item', r1Replay.item, r1.item);
eq('repair replay same dialogue', r1Replay.dialogue.id, r1.dialogue.id);

// 같은 requestId 다른 payload -> 충돌 거부, 무차감
const conflict = repairEquipment(r1.state, {
  requestId: 'repair-1', item: { id: 'sword1', durability: 10, maxDurability: 100 },
});
check('requestId conflict rejected', !conflict.ok && conflict.code === 'REQUEST_ID_CONFLICT');
eq('conflict charged 0', conflict.chargedNow, '0');
eq('conflict silver unchanged', conflict.state.silver, '162.2089609');
const crossService = refillPotions(r1.state, { requestId: 'repair-1', count: 1 });
check('cross-service requestId conflict', !crossService.ok
  && crossService.code === 'REQUEST_ID_CONFLICT');

// JSON 저장/재로드 후 멱등 유지
const reloaded = clone(r1.state);
const replayAfterReload = repairEquipment(reloaded, { requestId: 'repair-1', item });
check('replay after JSON reload', replayAfterReload.ok && replayAfterReload.replayed);
eq('replay after reload no charge', replayAfterReload.state.silver, '162.2089609');
check('conflict after JSON reload',
  repairEquipment(reloaded, { requestId: 'repair-1', count: 1 }).code === 'REQUEST_ID_CONFLICT');

// --- 수리 실패 경계: 전부 무차감 ---
const rich = createNpcServiceState({ silver: '1000' });
for (const [name, req, code] of [
  ['full durability', { requestId: 'f1', item: { id: 'a', durability: 50, maxDurability: 50 } }, 'REPAIR_NOT_NEEDED'],
  ['no target null', { requestId: 'f2', item: null }, 'NO_TARGET'],
  ['no target missing', { requestId: 'f3' }, 'NO_TARGET'],
  ['durability over max', { requestId: 'f4', item: { id: 'a', durability: 60, maxDurability: 50 } }, 'INVALID_INPUT'],
  ['negative durability', { requestId: 'f5', item: { id: 'a', durability: -1, maxDurability: 50 } }, 'INVALID_INPUT'],
  ['fractional durability', { requestId: 'f6', item: { id: 'a', durability: 1.5, maxDurability: 50 } }, 'INVALID_INPUT'],
  ['zero max', { requestId: 'f7', item: { id: 'a', durability: 0, maxDurability: 0 } }, 'INVALID_INPUT'],
  ['reserved item id', { requestId: 'f8', item: { id: '__proto__', durability: 1, maxDurability: 50 } }, 'NO_TARGET'],
]) {
  const r = repairEquipment(rich, req);
  check(`repair fail ${name} code`, !r.ok && r.code === code);
  eq(`repair fail ${name} no charge`, r.state.silver, '1000');
  check(`repair fail ${name} no ledger`, !r.state.ledger[req.requestId]);
}
// 잔액 경계: 정확히 비용만큼이면 성공, 0.0000001 모자라면 거부
const exact = createNpcServiceState({ silver: '125.0000000' });
check('repair exact balance ok',
  repairEquipment(exact, { requestId: 'e1', item }).state.silver === '0');
const short = createNpcServiceState({ silver: '124.9999999' });
const shortR = repairEquipment(short, { requestId: 'e2', item });
check('repair insufficient by tiny fraction',
  !shortR.ok && shortR.code === 'INSUFFICIENT_SILVER' && shortR.state.silver === '124.9999999');
// 실패 후 같은 requestId 재시도 가능 (실패는 원장에 안 남음)
const retry = repairEquipment(createNpcServiceState({ silver: '200' }),
  { requestId: 'e2', item });
check('failed requestId can retry', retry.ok);
// 내구도 0 수리 가능
check('repair from zero durability',
  repairEquipment(rich, { requestId: 'z1', item: { id: 'b', durability: 0, maxDurability: 10 } }).ok);

// --- 감정 연결: 가격/차감/원장 없음 ---
const leg = routeAppraisal({ id: 'relic1', rarity: 'legendary', identified: false });
check('appraisal legendary route ok', leg.ok);
eq('appraisal route target', leg.descriptor.route, 'relic_appraisal');
eq('appraisal route module', leg.descriptor.module, APPRAISAL_ROUTE.module);
eq('appraisal issue ref', leg.descriptor.issueRef, '#95');
eq('appraisal reason', leg.descriptor.reason, 'unidentified_legendary');
eq('appraisal price null', leg.price, null);
eq('appraisal deduction null', leg.deduction, null);
eq('appraisal charged 0', leg.chargedNow, '0');
const setItem = routeAppraisal({ id: 'relic2', rarity: 'epic', isSet: true, unidentified: true });
check('appraisal set route ok', setItem.ok && setItem.descriptor.reason === 'unidentified_set');
const legSet = routeAppraisal({ id: 'relic3', rarity: 'legendary', setPiece: true, identified: false });
eq('appraisal legendary set reason', legSet.descriptor.reason, 'unidentified_legendary_set');
for (const [name, it, code] of [
  ['already identified', { id: 'x', rarity: 'legendary', identified: true }, 'ALREADY_APPRAISED'],
  ['unidentified false', { id: 'x', rarity: 'legendary', unidentified: false }, 'ALREADY_APPRAISED'],
  ['common item', { id: 'x', rarity: 'common', identified: false }, 'NOT_APPRAISABLE'],
  ['epic non-set', { id: 'x', rarity: 'epic', identified: false }, 'NOT_APPRAISABLE'],
  ['no unidentified flag', { id: 'x', rarity: 'legendary' }, 'NOT_UNIDENTIFIED'],
  ['contradictory flags', { id: 'x', rarity: 'legendary', identified: true, unidentified: true }, 'INVALID_INPUT'],
  ['contaminated rarity', { id: 'x', rarity: 42, identified: false }, 'INVALID_INPUT'],
  ['null item', null, 'INVALID_INPUT'],
  ['missing id', { rarity: 'legendary', identified: false }, 'INVALID_INPUT'],
]) {
  const r = routeAppraisal(it);
  check(`appraisal reject ${name}`, !r.ok && r.code === code
    && r.chargedNow === '0' && r.price === null && r.descriptor === null);
}
// 상태와 함께 호출해도 무차감/무원장/입력 무변경
const appState = createNpcServiceState({ silver: '287.2089609' });
const appBefore = clone(appState);
const appR = requestAppraisal(appState, { item: { id: 'relic1', rarity: 'legendary', identified: false } });
check('requestAppraisal ok', appR.ok);
eq('requestAppraisal silver untouched', appR.state.silver, '287.2089609');
eq('requestAppraisal no ledger entry', appR.state.ledger, {});
eq('requestAppraisal input unmutated', appState, appBefore);
check('requestAppraisal invalid state',
  requestAppraisal(null, { item: {} }).code === 'INVALID_STATE');

// --- 포션 보충 ---
const p0 = createNpcServiceState({ silver: '100.5', potions: 2, potionCap: 5 });
const p1 = refillPotions(p0, { requestId: 'potion-1' }); // 가득 채움: 3개 × 15 = 45
check('potion refill ok', p1.ok);
eq('potion added to cap', p1.potionsAdded, 3);
eq('potion after', p1.state.potions, 5);
eq('potion silver precision', p1.state.silver, '55.5');
const p1Replay = refillPotions(p1.state, { requestId: 'potion-1' });
check('potion replay no duplicate', p1Replay.replayed && p1Replay.state.potions === 5
  && p1Replay.chargedNow === '0');
const pFull = refillPotions(p1.state, { requestId: 'potion-2' });
check('potion full rejected no charge', !pFull.ok && pFull.code === 'POTION_FULL'
  && pFull.state.silver === '55.5');
const pPartial = refillPotions(p0, { requestId: 'potion-3', count: 1 });
check('potion partial ok', pPartial.ok && pPartial.state.potions === 3
  && pPartial.state.silver === '85.5');
for (const [name, count, code] of [
  ['over cap', 4, 'POTION_CAP_EXCEEDED'], ['zero', 0, 'INVALID_INPUT'],
  ['negative', -1, 'INVALID_INPUT'], ['fractional', 1.5, 'INVALID_INPUT'],
  ['string', '2', 'INVALID_INPUT'],
]) {
  const r = refillPotions(p0, { requestId: `px-${name}`, count });
  check(`potion reject ${name}`, !r.ok && r.code === code && r.state.silver === '100.5');
}
eq('quote potion fill', quotePotionRefill(p0).cost, '45');
check('potion insufficient silver',
  refillPotions(createNpcServiceState({ silver: '14.9999999', potions: 0 }),
    { requestId: 'pi', count: 1 }).code === 'INSUFFICIENT_SILVER');
check('potion exact balance',
  refillPotions(createNpcServiceState({ silver: '15', potions: 0 }),
    { requestId: 'pe', count: 1 }).state.silver === '0');

// --- 축복: 중복/갱신/공존/만료 ---
const b0 = createNpcServiceState({ silver: '287.2089609' });
const b1 = receiveBlessing(b0, { requestId: 'bless-1', blessingId: 'salt_ward', nowTick: 10 });
check('blessing ok', b1.ok && b1.renewed === false);
eq('blessing expiry', b1.blessing.expiresAtTick, 110);
eq('blessing silver precision', b1.state.silver, '247.2089609');
eq('blessing stacks 1', b1.blessing.stacks, 1);
const b1Replay = receiveBlessing(b1.state,
  { requestId: 'bless-1', blessingId: 'salt_ward', nowTick: 10 });
check('blessing replay no duplicate', b1Replay.replayed
  && b1Replay.state.blessings.length === 1 && b1Replay.chargedNow === '0'
  && b1Replay.state.silver === '247.2089609');
// 활성 중 갱신: 중첩 없이 만료 연장 (110 + 100 = 210), 새 requestId는 차감
const b2 = receiveBlessing(b1.state, { requestId: 'bless-2', blessingId: 'salt_ward', nowTick: 50 });
check('blessing renewal extends', b2.ok && b2.renewed === true
  && b2.blessing.expiresAtTick === 210 && b2.state.blessings.length === 1
  && b2.blessing.stacks === 1);
eq('blessing renewal charged', b2.state.silver, '207.2089609');
// 다른 축복 공존
const b3 = receiveBlessing(b2.state, { requestId: 'bless-3', blessingId: 'grave_lantern', nowTick: 50 });
check('different blessings coexist', b3.ok && b3.state.blessings.length === 2);
// 만료 후 재수령: 현재 시점부터
const b4 = receiveBlessing(b3.state, { requestId: 'bless-4', blessingId: 'salt_ward', nowTick: 500 });
check('expired blessing restarts from now', b4.ok && b4.renewed === false
  && b4.blessing.expiresAtTick === 600);
eq('active blessings at 550', activeBlessings(b4.state, 550).map((b) => b.id), ['salt_ward']);
eq('active blessings invalid state', activeBlessings(null, 0), null);
// 활성 구간 경계 [grantedAtTick, expiresAtTick): 100틱 수령 salt_ward(100틱 지속)
const bound = receiveBlessing(createNpcServiceState({ silver: '287.2089609' }),
  { requestId: 'bless-boundary', blessingId: 'salt_ward', nowTick: 100 });
check('boundary blessing granted/expires', bound.ok
  && bound.blessing.grantedAtTick === 100 && bound.blessing.expiresAtTick === 200);
eq('boundary granted-1 (99) inactive', activeBlessings(bound.state, 99), []);
eq('boundary granted (100) active',
  activeBlessings(bound.state, 100).map((b) => b.id), ['salt_ward']);
eq('boundary expires-1 (199) active',
  activeBlessings(bound.state, 199).map((b) => b.id), ['salt_ward']);
eq('boundary expires (200) inactive', activeBlessings(bound.state, 200), []);
eq('boundary silver precision preserved', bound.state.silver, '247.2089609');
const boundReplay = receiveBlessing(bound.state,
  { requestId: 'bless-boundary', blessingId: 'salt_ward', nowTick: 100 });
check('boundary replay idempotent no charge', boundReplay.replayed
  && boundReplay.chargedNow === '0' && boundReplay.state.silver === '247.2089609'
  && boundReplay.state.blessings.length === 1);
for (const [name, req, code] of [
  ['unknown blessing', { requestId: 'bx1', blessingId: 'nope' }, 'UNKNOWN_BLESSING'],
  ['proto blessing', { requestId: 'bx2', blessingId: '__proto__' }, 'UNKNOWN_BLESSING'],
  ['negative tick', { requestId: 'bx3', blessingId: 'salt_ward', nowTick: -1 }, 'INVALID_INPUT'],
  ['fractional tick', { requestId: 'bx4', blessingId: 'salt_ward', nowTick: 1.5 }, 'INVALID_INPUT'],
]) {
  const r = receiveBlessing(b0, req);
  check(`blessing reject ${name}`, !r.ok && r.code === code
    && r.state.silver === '287.2089609');
}
eq('quote blessing', quoteBlessing('ember_oath').cost, '40');
check('blessing catalog durations', Object.values(BLESSINGS).every((b) => b.durationTicks > 0));

// --- 오염 입력 무예외 거부 ---
const cyclic = { requestId: 'cyc' };
cyclic.self = cyclic;
for (const [name, fn] of [
  ['null state', () => repairEquipment(null, { requestId: 'a', item })],
  ['array state', () => repairEquipment([], { requestId: 'a', item })],
  ['bad version state', () => repairEquipment({ ...clone(rich), version: 99 }, { requestId: 'a', item })],
  ['contaminated ledger', () => repairEquipment({ ...clone(rich), ledger: { x: 1 } }, { requestId: 'a', item })],
  ['null request', () => repairEquipment(rich, null)],
  ['missing requestId', () => repairEquipment(rich, { item })],
  ['numeric requestId', () => repairEquipment(rich, { requestId: 42, item })],
  ['reserved requestId', () => repairEquipment(rich, { requestId: '__proto__', item })],
  ['cyclic request', () => repairEquipment(rich, cyclic)],
  ['bigint payload', () => refillPotions(rich, { requestId: 'bg', count: 1n })],
  ['function payload', () => refillPotions(rich, { requestId: 'fn', count: () => 1 })],
]) {
  let r;
  let threw = false;
  try { r = fn(); } catch { threw = true; }
  check(`contaminated ${name} no throw`, !threw);
  check(`contaminated ${name} rejected no charge`, r && !r.ok && r.chargedNow === '0');
}
// 오염 상태에서도 원본 무변경
const dirtyState = { ...clone(rich), silver: 'not-a-number' };
const dirtyBefore = clone(dirtyState);
repairEquipment(dirtyState, { requestId: 'd1', item });
eq('dirty state unmutated', dirtyState, dirtyBefore);

// --- 연속 서비스: 원장 누적 + 정밀도 유지 ---
let chain = createNpcServiceState({ silver: '287.2089609', potions: 4, potionCap: 5 });
chain = refillPotions(chain, { requestId: 'chain-1', count: 1 }).state; // -15
chain = receiveBlessing(chain, { requestId: 'chain-2', blessingId: 'grave_lantern', nowTick: 0 }).state; // -25
chain = repairEquipment(chain, { requestId: 'chain-3', item: { id: 's', durability: 99, maxDurability: 100 } }).state; // -(5+2)= -7
eq('chain silver precision', chain.silver, '240.2089609');
eq('chain ledger size', Object.keys(chain.ledger).length, 3);
eq('chain potions', chain.potions, 5);

console.log(`npc_services_lore: ${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exit(1);
