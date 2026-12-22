// Dark Muse Engine v2.8.1 autonomous build QA (independent Node).
import {
  ENGINE_VERSION, BLOCK_META, AUTO_SCOPE, APPROVAL_REQUIRED,
  parseInstruction, planBlueprint, planGeneration, planSelfReview,
  approvalGate, recordRun, planAutobuildCycle,
} from '../src/rpg/dark_muse_autobuild_v49.js';

let pass = 0; let failCount = 0;
const check = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };

check('version', ENGINE_VERSION === '2.8.1' && BLOCK_META.kind === 'pure' && Object.isFrozen(BLOCK_META));

// Parsing: block, files, rules, prohibitions extracted deterministically.
const parsed = parseInstruction({
  text: 'CHOCO 배정: RRR1 보상 블록. medieval-guild/src/rpg/rrr1_reward_v49.js 신규, 순수 로직, 결정론, Math.random 금지, fail-closed, import 0. 본편 수정 금지, 머지 금지.',
});
check('parse ok', parsed.ok && parsed.block === 'RRR1');
check('parse files', parsed.files.includes('medieval-guild/src/rpg/rrr1_reward_v49.js'));
check('parse rules', parsed.rules.includes('pure') && parsed.rules.includes('deterministic')
  && parsed.rules.includes('fail-closed') && parsed.rules.includes('import-0'));
check('parse prohibitions', parsed.prohibitions.includes('no-main-edit') && parsed.prohibitions.includes('no-merge'));
check('parse no approval needed', parsed.needsApproval.length === 0 && !parsed.stopped);
check('parse fingerprint stable', parsed.fingerprint === parseInstruction({ text: 'CHOCO 배정: RRR1 보상 블록. medieval-guild/src/rpg/rrr1_reward_v49.js 신규, 순수 로직, 결정론, Math.random 금지, fail-closed, import 0. 본편 수정 금지, 머지 금지.' }).fingerprint);
check('parse merge request flagged', parseInstruction({ text: 'SSS1 만들어서 머지해' }).needsApproval.includes('merge'));
check('parse main edit flagged', parseInstruction({ text: 'TTT1 index.html 수정해줘' }).needsApproval.includes('edit-main-game'));
check('parse stop word', parseInstruction({ text: 'UUU1 중단' }).stopped === true);
check('parse empty rejected', !parseInstruction({ text: '  ' }).ok);
check('parse huge rejected', !parseInstruction({ text: 'x'.repeat(20001) }).ok);
check('parse path escape dropped', !parseInstruction({ text: 'VVV1 ../secret.js 만들어' }).files.some((f) => f.includes('..')));

// Blueprint: template selection + scope guard.
const bp = planBlueprint({ spec: parsed, hint: '보상 은화 지급' });
check('blueprint reward template', bp.ok && bp.template === 'reward' && bp.params.duplicatePaidZero === true);
check('blueprint files in scope', bp.files[0].startsWith('medieval-guild/src/rpg/') && bp.files[1].includes('qa/'));
check('blueprint stopped rejected', !planBlueprint({ spec: { stopped: true } }).ok);
check('blueprint ambiguous escalates', planBlueprint({ spec: { ambiguous: true } }).escalate === 'clarify');
check('blueprint out-of-scope escalates', planBlueprint({
  spec: { block: 'WWW1', files: ['index.html'], rules: [], fingerprint: 'abcd1234' },
}).escalate === 'edit-main-game');

// Generation plan: writes gated, merge never auto.
const gen = planGeneration({ blueprint: bp });
check('generation ok', gen.ok && gen.steps.length === 8);
check('generation merge gated', gen.steps.find((s) => s.step === 'merge').auto === false);
check('generation pr gated', gen.steps.find((s) => s.step === 'open-pr').auto === false);
check('generation qa auto', gen.steps.find((s) => s.step === 'run-qa').auto === true);
check('generation invalid rejected', !planGeneration({ blueprint: { template: 'nope' } }).ok);

// Self-review loop: clean, escalate after bound, audit guards.
const cleanAudit = () => ({ completed: true, findings: [] });
const dirtyAudit = () => ({ completed: true, findings: [{ severity: 'error', check: 'hidden-import', suggestion: 'inject via deps' }] });
check('review clean', planSelfReview({ rounds: [{ source: 'x' }] }, { audit: cleanAudit }).status === 'clean');
const esc = planSelfReview({ rounds: [{ source: 'x' }, { source: 'y' }] }, { audit: dirtyAudit });
check('review escalates with proposals', esc.status === 'escalate' && esc.fixProposals[0].check === 'hidden-import');
check('review missing audit fail-closed', !planSelfReview({ rounds: [{ source: 'x' }] }, {}).ok);
check('review unconfirmed audit held', !planSelfReview({ rounds: [{ source: 'x' }] },
  { audit: () => ({ completed: false, findings: [] }) }).ok);
check('review audit throw fail-closed', !planSelfReview({ rounds: [{ source: 'x' }] },
  { audit: () => { throw new Error('boom'); } }).ok);
check('review loop bound', !planSelfReview({ rounds: Array(6).fill({ source: 'x' }) }, { audit: cleanAudit }).ok);

// Approval gate.
check('gate auto scope', approvalGate({ action: 'self-audit' }).decision === 'auto');
check('gate merge needs dot', approvalGate({ action: 'merge' }).approver === 'dot-explicit');
check('gate bypass forbidden', approvalGate({ action: 'bypass-approval-card' }).decision === 'forbidden');
check('gate auto-merge forbidden', approvalGate({ action: 'auto-merge' }).decision === 'forbidden');
check('gate unknown defaults approval', approvalGate({ action: 'whatever' }).decision === 'needs-approval');
check('gate scopes disjoint', AUTO_SCOPE.every((a) => !APPROVAL_REQUIRED.includes(a)));

// History idempotency.
const h1 = recordRun({ fingerprint: parsed.fingerprint, status: 'planned', block: 'RRR1', history: [] });
check('history append', h1.ok && h1.appended && h1.history.length === 1);
const h2 = recordRun({ fingerprint: parsed.fingerprint, status: 'planned', block: 'RRR1', history: h1.history });
check('history duplicate no-append', h2.ok && h2.duplicate && h2.history.length === 1);

// Full cycle.
const cycle = planAutobuildCycle({ text: 'CHOCO 배정: RRR1 보상 블록 신규. 순수, 결정론. 본편 수정 금지, 머지 금지.' });
check('cycle planned', cycle.ok && cycle.status === 'planned' && cycle.merge === 'never-automatic');
check('cycle gated includes merge', cycle.gatedSteps.includes('merge') && !cycle.autoSteps.includes('merge'));
check('cycle stop halts', planAutobuildCycle({ text: '중단' }).status === 'stopped');
check('cycle merge escalates', planAutobuildCycle({ text: 'XXX1 만들어서 머지해' }).status === 'escalate');

// Input safety: throwing getter, sparse, prototype, huge number.
const evil = {}; Object.defineProperty(evil, 'text', { get() { throw new Error('getter'); }, enumerable: true });
check('getter not executed', !parseInstruction(evil).ok);
check('sparse rejected', !recordRun({ fingerprint: 'abcd1234', status: 'x', history: [,] }).ok);
check('proto key rejected', !approvalGate(JSON.parse('{"action":"merge","__proto__":{}}')).ok
  || approvalGate({ action: 'merge' }).decision === 'needs-approval');
check('huge number rejected', !recordRun({ fingerprint: 'abcd1234', status: 'x', history: [{ n: Number.MAX_VALUE }] }).ok);

// DOT 7917824607 contract: actual #473 finding shape must hold next stage.
const dot473 = planSelfReview({ rounds: [{ source: 'x' }] },
  { audit: () => ({ completed: true, findings: [{ check: 'block-meta', severity: 'blocker', evidence: 'MODULE_ID missing', suggestion: 'export MODULE_ID' }] }) });
check('dot473 blocker not clean', dot473.status === 'escalate' && dot473.next === 'human-review');
check('dot473 major blocks', planSelfReview({ rounds: [{ source: 'x' }] },
  { audit: () => ({ completed: true, findings: [{ check: 'hidden-import', severity: 'major', evidence: 'import', suggestion: 'deps' }] }) }).status === 'escalate');
check('unknown severity held', !planSelfReview({ rounds: [{ source: 'x' }] },
  { audit: () => ({ completed: true, findings: [{ check: 'x', severity: 'critical-ish', evidence: 'e', suggestion: 's' }] }) }).ok);
check('minor info clean', planSelfReview({ rounds: [{ source: 'x' }] },
  { audit: () => ({ completed: true, findings: [{ check: 'a', severity: 'minor' }, { check: 'b', severity: 'info' }] }) }).status === 'clean');

console.log(`QA ${pass}/${pass + failCount} PASS`);
if (failCount) process.exit(1);
