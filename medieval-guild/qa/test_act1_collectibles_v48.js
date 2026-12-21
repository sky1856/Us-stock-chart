// BBB9 QA: act1_collectibles_v48 독립 검증 (node 실행)
import {
  COLLECTIBLES, MILESTONES, validateCollectible, validateCatalog,
  getCollectible, listCollectibles, collectionProgress, planCollect, planMilestone,
} from '../src/rpg/act1_collectibles_v48.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error('FAIL:', name); }
}
const clone = (e) => ({ ...e, condition: { ...e.condition } });

// 카탈로그 기본
check('catalog 15 ok', validateCatalog(COLLECTIBLES).ok === true);
check('catalog count 15', COLLECTIBLES.length === 15);
check('each entry valid', COLLECTIBLES.every((e) => validateCollectible(e).ok));
check('categories 5 each', ['codex', 'relic', 'hidden_key'].every((c) => listCollectibles({ category: c }).length === 5));
check('all zones covered', new Set(COLLECTIBLES.map((e) => e.zone)).size === 6);
check('keys open distinct doors', new Set(listCollectibles({ category: 'hidden_key' }).map((e) => e.doorId)).size === 5);
check('non-keys have no door', COLLECTIBLES.filter((e) => e.category !== 'hidden_key').every((e) => e.doorId === null));
check('boss codex is blood_lord', getCollectible('codex_blood_lord').condition.targetId === 'blood_lord');
check('get unknown null', getCollectible('constructor') === null && getCollectible(42) === null);
check('list filter zone', listCollectibles({ zone: 'abyss_altar' }).length === 2);
check('list bad filter null', listCollectibles({ category: 'constructor' }) === null);
check('list getter filter null', (() => {
  let calls = 0;
  const f = {}; Object.defineProperty(f, 'category', { enumerable: true, get() { calls += 1; throw new Error('x'); } });
  return listCollectibles(f) === null && calls === 0;
})());

// 항목 반례
const base = clone(COLLECTIBLES[0]);
check('english name rejected', validateCollectible({ ...base, nameKo: 'Gate Codex' }).ok === false);
check('numeric name rejected', validateCollectible({ ...base, nameKo: 123 }).ok === false);
check('huge silver rejected', validateCollectible({ ...base, silver: 1e250 }).ok === false);
check('maxvalue silver rejected', validateCollectible({ ...base, silver: Number.MAX_VALUE }).ok === false);
check('silver out of band rejected', validateCollectible({ ...base, silver: 61 }).ok === false);
check('points out of band rejected', validateCollectible({ ...base, codexPoints: 11 }).ok === false);
check('float silver rejected', validateCollectible({ ...base, silver: 40.5 }).ok === false);
check('prototype category rejected', validateCollectible({ ...base, category: 'constructor' }).ok === false);
check('condition type/target mismatch', validateCollectible({ ...base, condition: { type: 'defeat_boss', targetId: 'gate_captain' } }).ok === false);
check('unknown condition type', validateCollectible({ ...base, condition: { type: 'fly', targetId: 'arden_town' } }).ok === false);
check('door on codex rejected', validateCollectible({ ...base, doorId: 'town_sewer_door' }).ok === false);
const key = clone(getCollectible('key_town_sewer'));
check('key without door rejected', validateCollectible({ ...key, doorId: null }).ok === false);
check('key unregistered door rejected', validateCollectible({ ...key, doorId: 'constructor' }).ok === false);
check('extra key rejected', validateCollectible({ ...base, cheat: 1 }).ok === false);
check('null entry rejected', validateCollectible(null).ok === false);
check('throwing getter not executed', (() => {
  let calls = 0;
  const e = clone(base);
  Object.defineProperty(e, 'silver', { enumerable: true, get() { calls += 1; throw new Error('x'); } });
  return validateCollectible(e).ok === false && calls === 0;
})());
check('non-enumerable getter not executed', (() => {
  let calls = 0;
  const e = clone(base);
  Object.defineProperty(e, 'nameKo', { enumerable: false, get() { calls += 1; throw new Error('x'); } });
  return validateCollectible(e).ok === false && calls === 0;
})());

// 카탈로그 반례
check('catalog 14 rejected', validateCatalog(COLLECTIBLES.slice(0, 14)).ok === false);
check('catalog duplicate id rejected', validateCatalog([...COLLECTIBLES.slice(0, 14), clone(COLLECTIBLES[0])]).ok === false);
check('catalog duplicate door rejected', (() => {
  const list = COLLECTIBLES.map(clone);
  list[14].doorId = list[10].doorId;
  return validateCatalog(list).ok === false;
})());
check('catalog sparse rejected', (() => {
  const list = COLLECTIBLES.map(clone); delete list[3];
  return validateCatalog(list).ok === false;
})());
check('catalog category skew rejected', (() => {
  const list = COLLECTIBLES.map(clone);
  list[0] = { ...clone(getCollectible('relic_ash_coin')), id: 'relic_extra_one', nameKo: '추가 수집품' };
  return validateCatalog(list).ok === false;
})());

// 진행도
check('progress empty', (() => { const p = collectionProgress([]); return p.ok && p.ownedCount === 0 && p.percent === 0; })());
check('progress full', (() => { const p = collectionProgress(COLLECTIBLES.map((e) => e.id)); return p.ok && p.complete && p.percent === 100; })());
check('progress forged id rejected', collectionProgress(['forged_id']).ok === false);
check('progress duplicate rejected', collectionProgress(['codex_arden_gate', 'codex_arden_gate']).ok === false);
check('progress sparse rejected', (() => { const a = ['codex_arden_gate']; a.length = 3; return collectionProgress(a).ok === false; })());

// 수집 계획
const gateEvidence = { type: 'talk_npc', targetId: 'gate_captain', recordId: 'talk:gate:1' };
check('collect ok', (() => {
  const r = planCollect({ collectibleId: 'codex_arden_gate', ownedIds: [], claimedReceiptIds: [], receiptId: 'rcpt-1', evidence: gateEvidence });
  return r.ok && r.status === 'collect' && r.silver === 40 && r.ownedIds.length === 1 && r.atomicSave.length === 4;
})());
check('collect duplicate receipt pays 0', (() => {
  const r = planCollect({ collectibleId: 'codex_arden_gate', ownedIds: [], claimedReceiptIds: ['rcpt-1'], receiptId: 'rcpt-1', evidence: gateEvidence });
  return r.ok && r.status === 'duplicate_receipt' && r.silver === 0;
})());
check('collect already owned pays 0', (() => {
  const r = planCollect({ collectibleId: 'codex_arden_gate', ownedIds: ['codex_arden_gate'], claimedReceiptIds: [], receiptId: 'rcpt-2', evidence: gateEvidence });
  return r.ok && r.status === 'already_owned' && r.silver === 0;
})());
check('collect evidence mismatch rejected', planCollect({
  collectibleId: 'codex_blood_lord', ownedIds: [], claimedReceiptIds: [], receiptId: 'rcpt-3',
  evidence: { type: 'defeat_boss', targetId: 'gate_captain', recordId: 'boss:fake:1' },
}).ok === false);
check('collect forged owned rejected', planCollect({
  collectibleId: 'codex_arden_gate', ownedIds: ['forged_id'], claimedReceiptIds: [], receiptId: 'rcpt-4', evidence: gateEvidence,
}).ok === false);
check('collect getter receiptId not executed', (() => {
  let calls = 0;
  const input = { collectibleId: 'codex_arden_gate', ownedIds: [], claimedReceiptIds: [], evidence: gateEvidence };
  Object.defineProperty(input, 'receiptId', { enumerable: true, get() { calls += 1; throw new Error('x'); } });
  const r = planCollect(input);
  return r.ok === false && calls === 0;
})());
check('collect key returns door', (() => {
  const r = planCollect({
    collectibleId: 'key_corridor_secret', ownedIds: [], claimedReceiptIds: [], receiptId: 'rcpt-5',
    evidence: { type: 'solve_gimmick', targetId: 'corridor_blood_seal', recordId: 'gimmick:seal:1' },
  });
  return r.ok && r.doorId === 'corridor_secret_door';
})());

// 마일스톤
const five = COLLECTIBLES.slice(0, 5).map((e) => e.id);
const ten = COLLECTIBLES.slice(0, 10).map((e) => e.id);
const all = COLLECTIBLES.map((e) => e.id);
check('milestone none below 5', planMilestone({ ownedIds: five.slice(0, 4), claimedMilestoneIds: [], claimedReceiptIds: [], receiptId: 'ms-1' }).status === 'none');
check('milestone 5 claim', (() => {
  const r = planMilestone({ ownedIds: five, claimedMilestoneIds: [], claimedReceiptIds: [], receiptId: 'ms-2' });
  return r.ok && r.status === 'claim' && r.milestoneId === 'collect_5' && r.silver === 300;
})());
check('milestone sequential lowest first', (() => {
  const r = planMilestone({ ownedIds: all, claimedMilestoneIds: ['collect_5'], claimedReceiptIds: [], receiptId: 'ms-3' });
  return r.ok && r.milestoneId === 'collect_10';
})());
check('milestone all claimed none', planMilestone({
  ownedIds: all, claimedMilestoneIds: MILESTONES.map((m) => m.id), claimedReceiptIds: [], receiptId: 'ms-4',
}).status === 'none');
check('milestone forged claim rejected', planMilestone({
  ownedIds: five, claimedMilestoneIds: ['collect_15'], claimedReceiptIds: [], receiptId: 'ms-5',
}).ok === false);
check('milestone duplicate receipt pays 0', (() => {
  const r = planMilestone({ ownedIds: ten, claimedMilestoneIds: ['collect_5'], claimedReceiptIds: ['ms-6'], receiptId: 'ms-6' });
  return r.ok && r.status === 'duplicate_receipt' && r.silver === 0;
})());
check('milestone unknown claimed rejected', planMilestone({
  ownedIds: ten, claimedMilestoneIds: ['constructor'], claimedReceiptIds: [], receiptId: 'ms-7',
}).ok === false);

console.log(`BBB9 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
