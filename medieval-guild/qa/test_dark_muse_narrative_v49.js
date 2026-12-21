import assert from 'node:assert/strict';
import { BLOCK_META, auditQuestBranches, auditDialogue, trackForeshadowing,
  planChoiceReflection, auditNarrative } from '../src/rpg/dark_muse_narrative_v49.js';
let pass = 0; const t = (name, fn) => { fn(); pass++; console.log('ok', name); };
t('meta', () => { assert.equal(BLOCK_META.version, '3.4.0'); assert.ok(Object.isFrozen(BLOCK_META)); });
const quest = { start: 'a', nodes: [
  { id: 'a', sets: ['met'], choices: [{ to: 'b' }, { to: 'c', requires: ['met'] }] },
  { id: 'b', choices: [{ to: 'd' }] }, { id: 'c', choices: [{ to: 'd' }] },
  { id: 'd', ending: true, choices: [] }] };
t('quest consistent', () => { const r = auditQuestBranches(quest); assert.equal(r.ok, true); assert.equal(r.consistent, true); assert.deepEqual(r.endings, ['d']); });
t('quest dead end + unreachable', () => {
  const r = auditQuestBranches({ start: 'a', nodes: [{ id: 'a', choices: [{ to: 'b' }] }, { id: 'b', choices: [] }, { id: 'x', ending: true, choices: [] }] });
  assert.equal(r.consistent, false);
  assert.ok(r.issues.some((i) => i.code === 'dead-end'));
  assert.ok(r.issues.some((i) => i.code === 'unreachable'));
  assert.ok(r.issues.some((i) => i.code === 'no-reachable-ending'));
});
t('quest flag never set', () => {
  const r = auditQuestBranches({ start: 'a', nodes: [{ id: 'a', choices: [{ to: 'b', requires: ['key'] }] }, { id: 'b', ending: true, choices: [] }] });
  assert.ok(r.issues.some((i) => i.code === 'flag-never-set'));
});
t('quest invalid', () => { assert.equal(auditQuestBranches(null).ok, false); assert.equal(auditQuestBranches({ start: 'z', nodes: [] }).ok, false); });
const dialogue = { rules: { elder: { tone: 'archaic', honorific: true, honorificMarker: '님', bannedWords: ['ㅋㅋ'], maxLength: 100 } },
  lines: [{ speaker: 'elder', text: '왕님, 오셨습니까', tone: 'archaic', addressesSuperior: true }] };
t('dialogue ok', () => assert.equal(auditDialogue(dialogue).consistent, true));
t('dialogue violations', () => {
  const r = auditDialogue({ rules: dialogue.rules, lines: [{ speaker: 'elder', text: '왕 왔어 ㅋㅋ', tone: 'casual', addressesSuperior: true }, { speaker: 'ghost', text: '...' }] });
  assert.ok(r.issues.some((i) => i.code === 'tone-mismatch'));
  assert.ok(r.issues.some((i) => i.code === 'banned-word'));
  assert.ok(r.issues.some((i) => i.code === 'honorific-missing'));
  assert.ok(r.issues.some((i) => i.code === 'no-rule'));
});
t('foreshadow complete', () => {
  const r = trackForeshadowing({ setups: [{ id: 'sword', act: 1 }], payoffs: [{ id: 'sword', act: 3 }], currentAct: 3 });
  assert.equal(r.complete, true); assert.equal(r.paidCount, 1);
});
t('foreshadow open overdue orphan', () => {
  const r = trackForeshadowing({ setups: [{ id: 'ring', act: 1, dueAct: 2 }], payoffs: [{ id: 'ghost', act: 1 }], currentAct: 3 });
  assert.deepEqual(r.open, ['ring']); assert.deepEqual(r.overdue, ['ring']);
  assert.ok(r.issues.some((i) => i.code === 'payoff-without-setup'));
});
t('reflection plan payout 0', () => {
  const r = planChoiceReflection({ scenes: [{ id: 'town' }], choices: [{ id: 'spare', effects: [{ flag: 'spared', reflectIn: ['town'], kind: 'npc' }] }] });
  assert.equal(r.complete, true); assert.equal(r.plan[0].payout, 0); assert.equal(r.plan[0].previewOnly, true);
});
t('reflection missing', () => {
  const r = planChoiceReflection({ scenes: [], choices: [{ id: 'x', effects: [{ flag: 'f', reflectIn: [] }, { flag: 'g', reflectIn: ['nowhere'] }] }] });
  assert.ok(r.issues.some((i) => i.code === 'effect-never-reflected'));
  assert.ok(r.issues.some((i) => i.code === 'reflect-scene-missing'));
});
t('audit narrative combined', () => {
  const r = auditNarrative({ quest, dialogue, foreshadow: { setups: [], payoffs: [] } });
  assert.equal(r.ok, true); assert.equal(r.consistent, true);
  assert.equal(auditNarrative({}).ok, false);
});
t('getter not executed', () => {
  let ran = false; const evil = {}; Object.defineProperty(evil, 'nodes', { get() { ran = true; return []; } });
  assert.equal(auditQuestBranches(evil).ok, false); assert.equal(ran, false);
});
t('sparse rejected', () => { const a = []; a[2] = { id: 'a', choices: [] }; assert.equal(auditQuestBranches({ start: 'a', nodes: a }).ok, false); });
t('proto rejected', () => assert.equal(auditNarrative(JSON.parse('{"__proto__":{}}')).ok, false));
console.log(`PASS ${pass}/${pass}`);
