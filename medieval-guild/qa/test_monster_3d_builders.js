// test_monster_3d_builders.js — GG4 monster_3d_builders 단위 테스트 (MUSE).
// 실행: node medieval-guild/qa/test_monster_3d_builders.js
// 실제 3D 렌더링/공격 판정 동기화는 검증하지 않는다.
// 데이터 무결성/순수성/불변성/예산만 검사한다.
import { readFileSync } from 'node:fs';
import {
  RIG_VERSION, JOINT_NAMES, JOINT_PARENTS, COMMON_SOCKETS,
  MATERIAL_CODE_REFS, PART_SHAPES, TRIANGLE_BUDGETS, EXPECTED_ARCHETYPE_IDS,
  BUILDER_LIMITS, COMMON_SOCKET_TO_V42, JOINT_TO_V42_BONE, MONSTER_MAIN_MAPPING,
  V42_ANIMATION_CLIPS, V42_BONES, VERIFICATION_LEVELS, validateAgainstV42Rig,
  listMonsterBuilderIds, hasMonsterBuilder, getMonsterBuilder,
  listMonsterBuilders, getJointPart, getSocketBinding, computeTriangleTotal,
  getTriangleReport, buildMonsterPartSpec, validateMonsterBuilder,
  validateMonsterBuilders,
} from '../src/monster_3d_builders.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;
const clone = (v) => JSON.parse(JSON.stringify(v));

// 리그/레지스트리 무결성
check('rig version is 4.2', RIG_VERSION === '4.2');
check('exactly 23 joints', JOINT_NAMES.length === 23);
check('joints unique', new Set(JOINT_NAMES).size === 23);
check('every joint has a parent entry',
  JOINT_NAMES.every((j) => Object.hasOwn(JOINT_PARENTS, j)));
check('only root has no parent',
  JOINT_NAMES.filter((j) => JOINT_PARENTS[j] === null).join() === 'root');
check('parents are known joints',
  JOINT_NAMES.every((j) => JOINT_PARENTS[j] === null || JOINT_NAMES.includes(JOINT_PARENTS[j])));
check('exactly 5 common sockets', COMMON_SOCKETS.length === 5);
check('common socket joints are known joints',
  COMMON_SOCKETS.every((s) => JOINT_NAMES.includes(s.joint)));
check('registry valid', validateMonsterBuilders().length === 0);
const ids = listMonsterBuilderIds();
check('exactly 6 builders', ids.length === 6);
check('ids match EE3 archetypes',
  JSON.stringify([...ids].sort()) === JSON.stringify([...EXPECTED_ARCHETYPE_IDS].sort()));
const all = listMonsterBuilders();
for (const name of ['해골 전사', '타락 궁수', '잿빛 구울', '지옥 사냥개', '무덤 망령']) {
  check(`has ${name}`, all.some((b) => b.nameKo === name));
}
check('has act boss', all.some((b) => b.tier === 'boss' && b.nameKo.includes('잿빛 군주')));

// 빌더별 파츠/비율/예산 (검증기와 독립적으로 재확인)
for (const b of all) {
  check(`${b.id} archetypeRef`, b.archetypeRef === `ee3:${b.id}`);
  check(`${b.id} has 23 parts`, b.parts.length === 23);
  check(`${b.id} parts cover every joint exactly once`,
    JSON.stringify(b.parts.map((p) => p.joint).sort())
      === JSON.stringify([...JOINT_NAMES].sort()));
  const seg = b.segmentRatios;
  check(`${b.id} segment ratios sum to 1`, near(seg.head + seg.torso + seg.legs, 1));
  for (const p of b.parts) {
    check(`${b.id}/${p.joint} parent`, p.parent === JOINT_PARENTS[p.joint]);
    check(`${b.id}/${p.joint} shape known`, PART_SHAPES.includes(p.shape));
    check(`${b.id}/${p.joint} material code is EE2 ref`,
      MATERIAL_CODE_REFS.includes(p.materialCode));
    check(`${b.id}/${p.joint} no PBR values copied`,
      !('roughness' in p) && !('metalness' in p)
      && !('emissiveIntensity' in p) && !('colorHex' in p));
    check(`${b.id}/${p.joint} ratios in range`,
      p.lengthRatio >= BUILDER_LIMITS.lengthRatio[0]
      && p.lengthRatio <= BUILDER_LIMITS.lengthRatio[1]
      && p.radiusRatio >= BUILDER_LIMITS.radiusRatio[0]
      && p.radiusRatio <= BUILDER_LIMITS.radiusRatio[1]);
    check(`${b.id}/${p.joint} triangles integer in range`,
      Number.isInteger(p.triangles)
      && p.triangles >= BUILDER_LIMITS.partTriangles[0]
      && p.triangles <= BUILDER_LIMITS.partTriangles[1]);
  }
  const total = b.parts.reduce((sum, p) => sum + p.triangles, 0);
  check(`${b.id} triangle total matches helper`, computeTriangleTotal(b.parts) === total);
  check(`${b.id} within triangle budget`, total <= b.triangleBudget);
  check(`${b.id} budget within tier cap`, b.triangleBudget <= TRIANGLE_BUDGETS[b.tier]);
  const report = getTriangleReport(b.id);
  check(`${b.id} triangle report`, report !== null && report.total === total
    && report.withinBudget === true
    && Object.keys(report.perJoint).length === 23);
  for (const binding of b.socketBindings) {
    const common = COMMON_SOCKETS.find((s) => s.id === binding.commonSocket);
    check(`${b.id}/${binding.ee3SocketId} binds to common socket`,
      common !== undefined && binding.joint === common.joint);
    check(`${b.id}/${binding.ee3SocketId} no EE3 transform copied`,
      !('offsetM' in binding) && !('rotationDeg' in binding) && !('accepts' in binding));
  }
  for (const ref of b.motionRefs) {
    check(`${b.id}/${ref.motionId} timing is EE3 reference only`,
      ref.timingRef === `ee3:motions.${ref.motionId}` && ref.override === null
      && !('windupMs' in ref) && !('hitAtMs' in ref) && !('totalMs' in ref));
  }
}

// 조회 API
check('hasMonsterBuilder true', hasMonsterBuilder('hell_hound') === true);
check('unknown archetype has=false', hasMonsterBuilder('dragon') === false);
check('unknown archetype get=null', getMonsterBuilder('dragon') === null);
check('non-string id get=null', getMonsterBuilder(42) === null && getMonsterBuilder(null) === null);
check('joint part lookup', getJointPart('hell_hound', 'jaw').paletteSlot === 'fangs');
check('unknown joint lookup null', getJointPart('hell_hound', 'wing') === null);
check('socket binding lookup keeps EE3 bone name',
  getSocketBinding('hell_hound', 'front_right_claw').ee3Bone === 'paw_fr');
check('boss crown binds to head socket',
  getSocketBinding('act_boss_ashen_lord', 'crown').commonSocket === 'socket_head');
check('unknown socket binding null', getSocketBinding('hell_hound', 'back') === null);
check('triangle report unknown null', getTriangleReport('dragon') === null);
check('computeTriangleTotal rejects polluted parts',
  computeTriangleTotal([{ triangles: 10 }, null]) === null
  && computeTriangleTotal([{ triangles: 1.5 }]) === null
  && computeTriangleTotal('x') === null);

// 스펙 빌드: 결정론, 단위 변환, fail-closed
const spec = buildMonsterPartSpec('skeleton_warrior', { heightM: 1.78 });
check('spec built', spec !== null && spec.heightSource === 'caller' && spec.rigVersion === '4.2');
check('spec head lengthM = ratio * heightM',
  near(spec.parts.find((p) => p.joint === 'head').lengthM, 0.14 * 1.78));
check('spec within budget', spec.withinBudget === true
  && spec.triangleTotal <= spec.triangleBudget);
const unitSpec = buildMonsterPartSpec('skeleton_warrior');
check('unit spec defaults to 1m', unitSpec.heightM === 1 && unitSpec.heightSource === 'unit'
  && near(unitSpec.parts.find((p) => p.joint === 'head').lengthM, 0.14));
check('spec deterministic',
  JSON.stringify(buildMonsterPartSpec('hell_hound', { heightM: 1.05 }))
    === JSON.stringify(buildMonsterPartSpec('hell_hound', { heightM: 1.05 })));
for (const badOptions of [
  { heightM: 0 }, { heightM: 99 }, { heightM: NaN }, { heightM: '1.8' },
  { scaleMultiplier: 2 }, { heightM: 1.8, extra: 1 }, null, 42, [],
  JSON.parse('{"__proto__": {"polluted": true}}'),
]) {
  check(`spec rejects ${JSON.stringify(badOptions)}`,
    buildMonsterPartSpec('skeleton_warrior', badOptions) === null);
}
check('spec unknown archetype null', buildMonsterPartSpec('dragon', { heightM: 1.8 }) === null);
check('no prototype pollution', ({}).polluted === undefined);

// 불변성: 반환값 동결 + 깊은 복사
const frozen = getMonsterBuilder('ashen_ghoul');
check('builder frozen deep', Object.isFrozen(frozen) && Object.isFrozen(frozen.parts)
  && Object.isFrozen(frozen.parts[0]) && Object.isFrozen(frozen.motionRefs[0]));
let mutationThrew = false;
try { frozen.parts[0].triangles = 99999; } catch { mutationThrew = true; }
check('mutation blocked', mutationThrew || frozen.parts[0].triangles !== 99999);
check('registry unaffected by returned copy',
  getMonsterBuilder('ashen_ghoul').parts[0].triangles !== 99999);
check('spec frozen', Object.isFrozen(spec) && Object.isFrozen(spec.parts[0]));
check('ids frozen', Object.isFrozen(ids));

// 검증기 반례: 관절 누락/중복, 예산 초과, 미지 아키타입, 비율 합 이탈 등
const good = clone(getMonsterBuilder('skeleton_warrior'));
check('validator accepts good builder', validateMonsterBuilder(clone(good)).length === 0);
const tamperCases = [
  ['missing joint', (b) => { b.parts = b.parts.filter((p) => p.joint !== 'neck'); },
    (errs) => errs.some((e) => e.includes('missing joint neck'))],
  ['duplicate joint', (b) => { b.parts[1] = clone(b.parts[0]); },
    (errs) => errs.some((e) => e.includes('duplicate joint'))],
  ['unknown joint', (b) => { b.parts[0].joint = 'wing'; },
    (errs) => errs.some((e) => e.includes('unknown joint'))],
  ['wrong parent', (b) => { b.parts.find((p) => p.joint === 'head').parent = 'pelvis'; },
    (errs) => errs.some((e) => e.includes('parent mismatch'))],
  ['budget exceeded by parts', (b) => {
    for (const p of b.parts) p.triangles = 1000;
  }, (errs) => errs.some((e) => e.includes('exceeds budget'))],
  ['budget above tier cap', (b) => { b.triangleBudget = TRIANGLE_BUDGETS.normal + 1; },
    (errs) => errs.some((e) => e.includes('exceeds normal cap'))],
  ['unknown archetype id', (b) => { b.id = 'dragon'; b.archetypeRef = 'ee3:dragon'; },
    (errs) => errs.some((e) => e.includes('unknown archetype'))],
  ['segment ratio sum drift', (b) => { b.segmentRatios.legs = 0.3; },
    (errs) => errs.some((e) => e.includes('do not sum to 1'))],
  ['head length misaligned', (b) => {
    b.parts.find((p) => p.joint === 'head').lengthRatio = 0.3;
  }, (errs) => errs.some((e) => e.includes('misaligned'))],
  ['PBR value copied', (b) => { b.parts[0].roughness = 0.5; },
    (errs) => errs.some((e) => e.includes('copies PBR'))],
  ['unknown material code', (b) => { b.parts[0].materialCode = 'GOLD_TRIM'; },
    (errs) => errs.some((e) => e.includes('unknown materialCode'))],
  ['timing copied without override', (b) => { b.motionRefs[0].windupMs = 420; },
    (errs) => errs.some((e) => e.includes('without explicit override'))],
  ['override without reason', (b) => { b.motionRefs[0].override = { windupMs: 300 }; },
    (errs) => errs.some((e) => e.includes('requires a reason'))],
  ['override timing out of range', (b) => {
    b.motionRefs[0].override = { reason: 'test', windupMs: 10 };
  }, (errs) => errs.some((e) => e.includes('out of range'))],
  ['timingRef not EE3', (b) => { b.motionRefs[0].timingRef = 'local:slash'; },
    (errs) => errs.some((e) => e.includes('timingRef'))],
  ['duplicate socket binding', (b) => { b.socketBindings.push(clone(b.socketBindings[0])); },
    (errs) => errs.some((e) => e.includes('duplicate socket binding'))],
  ['unknown common socket', (b) => { b.socketBindings[0].commonSocket = 'socket_tail'; },
    (errs) => errs.some((e) => e.includes('unknown common socket'))],
  ['socket joint mismatch', (b) => { b.socketBindings[0].joint = 'hand_l'; },
    (errs) => errs.some((e) => e.includes('joint mismatch'))],
  ['NaN ratio', (b) => { b.parts[0].lengthRatio = NaN; },
    (errs) => errs.some((e) => e.includes('out of range'))],
  ['fractional triangles', (b) => { b.parts[0].triangles = 12.5; },
    (errs) => errs.length > 0],
  ['unknown top-level key', (b) => { b.heightM = 1.78; },
    (errs) => errs.some((e) => e.includes('unknown key'))],
];
for (const [name, mutate, matches] of tamperCases) {
  const candidate = clone(good);
  mutate(candidate);
  const errs = validateMonsterBuilder(candidate);
  check(`validator catches ${name}`, errs.length > 0 && matches(errs));
}
// 명시적 override는 허용된다 (복제와 구분)
const withOverride = clone(good);
withOverride.motionRefs[0].override = { reason: 'GG4 tuning pass', windupMs: 380 };
check('explicit timing override accepted',
  validateMonsterBuilder(withOverride).length === 0);

for (const badCandidate of [null, undefined, 42, 'x', [], () => {}]) {
  check(`validator rejects ${String(badCandidate)}`,
    validateMonsterBuilder(badCandidate).length > 0);
}
const evilGetter = {};
Object.defineProperty(evilGetter, 'id', { get() { throw new Error('boom'); } });
check('validator survives throwing getter', validateMonsterBuilder(evilGetter).length > 0);
check('validator rejects polluted candidate',
  validateMonsterBuilder(JSON.parse('{"__proto__": {"polluted": true}}')).length > 0);
check('registry validator rejects non-array', validateMonsterBuilders({}).length > 0);
check('registry validator catches missing archetype',
  validateMonsterBuilders(clone(all).slice(0, 5))
    .some((e) => e.includes('missing archetype')));
const dupRegistry = clone(all);
dupRegistry.push(clone(all[0]));
check('registry validator catches duplicate id',
  validateMonsterBuilders(dupRegistry).some((e) => e.includes('duplicate')));
check('validator errors frozen', Object.isFrozen(validateMonsterBuilder(null)));

// 순수성: 소스에 DOM/난수/직접 import 없음
const source = readFileSync(new URL('../src/monster_3d_builders.js', import.meta.url), 'utf8');
check('no Math.random', !source.includes('Math.random'));
check('no DOM access', !/\bdocument\.|\bwindow\./.test(source));
check('no imports at all (string refs only)', !/^\s*import\s/m.test(source));


check('DOT 7860921181: real V4 rig mapping exposes unmapped joints/sockets',
  V42_BONES.length === 23 && JOINT_TO_V42_BONE.hand_r === 'R_Hand'
  && JOINT_TO_V42_BONE.jaw === null && JOINT_TO_V42_BONE.tail === null
  && COMMON_SOCKET_TO_V42.socket_hand_r === 'R_SwordSocket'
  && COMMON_SOCKET_TO_V42.socket_back === null
  && V42_ANIMATION_CLIPS.join() === 'Idle,Run,Attack');
for (const id of EXPECTED_ARCHETYPE_IDS) {
  const rig = validateAgainstV42Rig(id);
  check(`DOT rig preview ${id}`, rig.ok === false && rig.status === 'preview_unmapped'
    && rig.mappedJointCount === 20
    && rig.unmappedJoints.join() === 'jaw,tail,accessory'
    && rig.unmappedMotions.length >= 2
    && rig.verification.loadVerified === false
    && rig.verification.equipVerified === false
    && rig.verification.judgementVerified === false);
}
check('DOT main enemy mapping',
  MONSTER_MAIN_MAPPING.skeleton_warrior.mainEnemyId === 'skeleton_warrior'
  && MONSTER_MAIN_MAPPING.ashen_ghoul.mainEnemyId === null
  && VERIFICATION_LEVELS.dataDefinitionChecked === true);

console.log(`monster_3d_builders: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
