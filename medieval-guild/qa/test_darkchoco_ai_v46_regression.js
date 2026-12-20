// test_darkchoco_ai_v46_regression.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 회귀 테스트 (PR #232 DOT + GPT 패치)
// 실행: node --experimental-default-type=module medieval-guild/qa/test_darkchoco_ai_v46_regression.js
//
//  · DOT 패치 5건: 같은 셀 얇은 벽 LOS · 예산 0 직선 체크/분리 벡터 차단 · 대형 액터 반경 전달
//  · GPT 패치 18건: normalizeRole / normalizeState alias 상속 키(constructor·__proto__·toString·hasOwnProperty 등) 안전 체크
import { normalizeRole, normalizeState, buildNavGrid, findPath, stepEnemySteering } from '../src/dungeon/darkchoco_ai_v46.js';

let dotPass = 0;
let dotFail = 0;
let aliasPass = 0;
let aliasFail = 0;
const failed = [];
function check(name, cond) {
  if (cond) dotPass += 1;
  else { dotFail += 1; failed.push(name); }
}
function checkAlias(name, cond) {
  if (cond) aliasPass += 1;
  else { aliasFail += 1; failed.push(name); }
}

/* ════════════════ DOT 회귀 5건 ════════════════ */
const thin = buildNavGrid({ bounds: { x: 3, z: 3 }, aabbs: [{ x: 1.25, z: 0.1, hx: 0.025, hz: 0.35 }] }, { cellSize: 1.5, agentRadius: 0.05, obstaclePad: 0 });
const a = { x: 1, z: 0.1 };
const b = { x: 1.4, z: 0.1 };
const opts = { clearance: 0.05, pad: 0 };
check('same-cell path must not cross thin wall', !findPath(thin, a, b, opts).ok);
check('same-cell unobstructed path stays available', findPath(thin, { x: 0.9, z: 0.7 }, { x: 1.4, z: 0.7 }, opts).ok);

const wall = buildNavGrid({ bounds: { x: 10, z: 10 }, aabbs: [{ x: 0, z: 0, hx: 0.2, hz: 9 }] });
const e = { x: -3, z: 0, radius: 0.5, role: 'melee', aiState: 'chase' };
const stalled = stepEnemySteering(e, { hero: { x: 3, z: 0 }, grid: wall, budget: { left: 0 }, neighbors: [{ x: -3.4, z: 0, radius: 0.5 }] });
check('zero budget does not issue steering through wall or via separation', stalled.pathExpanded === 0 && stalled.pathBlocked && stalled.desiredSpeed === 0);
check('zero budget can use an unobstructed direct line', stepEnemySteering(e, { hero: { x: -3, z: 5 }, grid: wall, budget: { left: 0 } }).desiredSpeed > 0);

const narrow = buildNavGrid({ bounds: { x: 6, z: 6 }, aabbs: [{ x: 0, z: -3.4, hx: 0.2, hz: 2.6 }, { x: 0, z: 3.4, hx: 0.2, hz: 2.6 }] }, { cellSize: 0.5, agentRadius: 0.25 });
check('large actor cannot be steered through small-agent grid gap', stepEnemySteering({ ...e, radius: 1 }, { hero: { x: 3, z: 0 }, grid: narrow }).desiredSpeed === 0);

/* ════════════════ GPT alias 상속 키 회귀 18건 ════════════════ */
const ALIAS_INPUTS = [
  'constructor', '__proto__', 'toString', 'hasOwnProperty',
  ' constructor', ' __proto__', 'unknown', null, 42,
];
for (const input of ALIAS_INPUTS) {
  const label = JSON.stringify(input);
  checkAlias('normalizeRole(' + label + ') → melee', normalizeRole(input) === 'melee');
  checkAlias('normalizeState(' + label + ') → idle', normalizeState(input) === 'idle');
}

if (dotFail > 0 || aliasFail > 0) {
  console.log('FAIL (' + (dotFail + aliasFail) + '):\n' + failed.join('\n'));
  process.exit(1);
}
console.log('darkchoco_ai_v46 regressions: DOT ' + dotPass + '/5, alias ' + aliasPass + '/18 PASS');
