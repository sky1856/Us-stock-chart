// test_dark_muse_devsupport_v49.js — 다크뮤즈엔진 v1.1.0 개발지원·계약 감사 QA
import {
  MODULE_ID, MODULE_VERSION, BLOCK_META, DARKCHOCO_V49_MANIFEST, MOBILE_TIER_CAPS,
  auditModuleSource, auditManifest, planPipelineExtension, planMobileBudget,
  diffManifest, integrationChecklist,
} from '../src/rpg/dark_muse_devsupport_v49.js';

let pass = 0; let failCount = 0;
const check = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };

// 메타
check('module-id', MODULE_ID === 'dark_muse_devsupport_v49');
check('engine-version', MODULE_VERSION === '1.1.0');
check('block-meta-frozen', Object.isFrozen(BLOCK_META) && BLOCK_META.kind === 'pure');

// 매니페스트 실측
check('manifest-14', DARKCHOCO_V49_MANIFEST.length === 14);
check('manifest-frozen', Object.isFrozen(DARKCHOCO_V49_MANIFEST));
check('mobile-caps', MOBILE_TIER_CAPS.textureBudgetMB === 96 && MOBILE_TIER_CAPS.maxDrawCalls === 35 && MOBILE_TIER_CAPS.maxTriangles === 65000);

// 교차 감사: 미등록 7, 커버리지, 버전 충돌, 숨은 import
const audit = auditManifest();
check('audit-ok', audit.ok === true);
check('audit-modules', audit.moduleCount === 14);
check('audit-unregistered-7', audit.unregisteredModules.length === 7);
check('audit-subsystems', audit.subsystemCount === 40 && audit.registeredSubsystemCount === 19);
check('audit-coverage', audit.coveragePct === 47.5);
check('audit-not-pass', audit.pass === false);
check('audit-version-collision', audit.findings.some((f) => f.code === 'version-collision' && f.detail.includes('49.0.0')));
check('audit-hidden-import-2', audit.findings.filter((f) => f.code === 'hidden-import').length === 2);
check('audit-deterministic', JSON.stringify(auditManifest()) === JSON.stringify(audit));

// 소스 감사: 주석 오탐 없음, 실제 위반 검출
const clean = auditModuleSource({
  id: 'darkchoco_demo_v49',
  source: "// Math.random 없음 · DOM 없음\nexport const MODULE_ID = 'darkchoco_demo_v49';\n"
    + "export const MODULE_VERSION = '49.1.0';\nexport const BLOCK_META = Object.freeze({ id: 'x', deps: [] });\n"
    + "export function createDemo(THREE) { return { update(dt) {}, dispose() {}, bad() { return { ok: false, reason: 'x' }; } }; }\n",
});
check('source-clean-pass', clean.ok && clean.pass === true && clean.findings.length === 0);
const dirty = auditModuleSource({
  id: 'darkchoco_demo_v49',
  source: "import { x } from './darkchoco_water_v47.js';\n"
    + "export const MODULE_ID = 'darkchoco_other_v49';\n"
    + "export function createDemo(THREE) { const r = Math.random(); document.title = 'x'; throw new Error('x'); }\n",
});
check('source-dirty-fail', dirty.ok && dirty.pass === false);
check('source-dirty-import', dirty.imports.length === 1 && dirty.findings.some((f) => f.code === 'direct-import'));
check('source-dirty-random', dirty.findings.some((f) => f.code === 'math-random'));
check('source-dirty-dom', dirty.findings.some((f) => f.code === 'dom-global'));
check('source-dirty-id-mismatch', dirty.findings.some((f) => f.code === 'module-id-mismatch'));
check('source-dirty-dispose', dirty.findings.some((f) => f.code === 'dispose-missing'));
// DOT 보완: kind:'pure' 계산 블록은 dispose/update 없이도 통과, lifecycle은 여전히 요구
const pureBlock = auditModuleSource({
  id: 'dark_muse_calc_v49',
  source: "export const MODULE_ID = 'dark_muse_calc_v49';\nexport const MODULE_VERSION = '1.1.0';\n"
    + "export const BLOCK_META = Object.freeze({ id: 'dark_muse_calc_v49', version: '1.1.0', kind: 'pure', deps: [] });\n"
    + "export function planCalc(input) { return { ok: false, reason: 'x' }; }\n",
});
check('source-pure-no-dispose-pass', pureBlock.ok && pureBlock.kind === 'pure' && pureBlock.pass === true
  && !pureBlock.findings.some((f) => f.code === 'dispose-missing' || f.code === 'update-missing'));
const lifecycleBlock = auditModuleSource({
  id: 'dark_muse_sys_v49',
  source: "export const MODULE_ID = 'dark_muse_sys_v49';\nexport const MODULE_VERSION = '1.1.0';\n"
    + "export const BLOCK_META = Object.freeze({ id: 'dark_muse_sys_v49', version: '1.1.0', kind: 'lifecycle', deps: [] });\n"
    + "export function createSys(THREE) { return { update(dt) {} }; }\n",
});
check('source-lifecycle-dispose-required', lifecycleBlock.ok && lifecycleBlock.kind === 'lifecycle'
  && lifecycleBlock.pass === false && lifecycleBlock.findings.some((f) => f.code === 'dispose-missing'));
check('source-fail-closed', auditModuleSource({ id: 'x' }).ok === false && auditModuleSource(null).ok === false);
let getterCalls = 0;
const evil = {};
Object.defineProperty(evil, 'source', { get() { getterCalls++; throw new Error('boom'); } });
evil.id = 'x';
check('source-getter-safe', auditModuleSource(evil).ok === false && getterCalls === 0);

// 파이프라인 확장 계획
const ext = planPipelineExtension();
check('ext-7-stages', ext.ok && ext.stageCount === 7);
check('ext-orders-unique', new Set(ext.stages.map((s) => s.order)).size === 7 && ext.stages[0].order === 7);
check('ext-postfx-last', ext.stages[ext.stages.length - 1].id === 'postfx');
check('ext-subsystems-21', ext.stages.reduce((a, s) => a + s.subsystems.length, 0) === 21);
check('ext-fail-closed', planPipelineExtension({ startOrder: 0 }).ok === false);

// 모바일 예산: 정수 합계 정확
const subs = DARKCHOCO_V49_MANIFEST.filter((m) => m.pipelineStage !== 'pipeline')
  .flatMap((m) => m.factories.map((f) => ({ id: f })));
const budget = planMobileBudget({ subsystems: subs });
check('budget-ok', budget.ok === true && budget.allocations.length === 40);
check('budget-totals-exact', budget.totals.textureBudgetMB === 96 && budget.totals.maxDrawCalls === 35 && budget.totals.maxTriangles === 65000);
const weighted = planMobileBudget({ subsystems: [{ id: 'a', weight: 3 }, { id: 'b', weight: 1 }], caps: { textureBudgetMB: 100, maxDrawCalls: 10, maxTriangles: 1000 } });
check('budget-weighted', weighted.allocations[0].textureBudgetMB === 75 && weighted.allocations[1].textureBudgetMB === 25);
check('budget-duplicate-fail', planMobileBudget({ subsystems: [{ id: 'a' }, { id: 'a' }] }).ok === false);
check('budget-weight-fail', planMobileBudget({ subsystems: [{ id: 'a', weight: 0 }] }).ok === false);
check('budget-no-mutation', subs.every((s) => Object.keys(s).length === 1));

// diff
const diff = diffManifest({
  before: DARKCHOCO_V49_MANIFEST,
  after: [...DARKCHOCO_V49_MANIFEST.slice(1), { moduleId: 'darkchoco_new_v49', version: '49.12.0' },
    { moduleId: 'darkchoco_waterfoam_decals_ik_v49', version: '49.1.0' }],
});
check('diff-added', diff.ok && diff.added.length === 1 && diff.added[0] === 'darkchoco_new_v49');
check('diff-removed', diff.removed.length === 1);
check('diff-version', diff.versionChanged.length === 1 && diff.versionChanged[0].to === '49.1.0');
check('diff-fail-closed', diffManifest({ before: [], after: null }).ok === false);

// 체크리스트
const list = integrationChecklist();
check('checklist-ok', list.ok && list.items.length === 9);
check('checklist-gates', ['pipeline', 'contract', 'qa', 'budget', 'review', 'device'].every((g) => list.items.some((i) => i.gate === g)));
check('checklist-ordered', list.items.every((item, i) => item.order === i + 1));

console.log(`QA ${pass}/${pass + failCount}`);
if (failCount > 0) process.exit(1);
