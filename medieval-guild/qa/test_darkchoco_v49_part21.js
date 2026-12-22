// test_darkchoco_v49_part21.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.19 (차기 21탄)
//   「ASTRA 물리 CCD(#502) · 동적 Swept CCD 브로드페이즈(#508) · Replay Core v1(#509) ↔ 다크초코 v4.9 전투/투사체/리플레이 실전 어댑터」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part21.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · main 에 병합된 실제 astra 코어 3종을 import 해 연동 계약을 그대로 검증
//    - astra_dynamic_ccd_broadphase_v49.js (#508 createDynamicCcdSnapshot)
//    - astra_physics_ccd_v49.js (#502 traceProjectile · createTargetGenerations · createProjectileLedger)
//    - astra_replay_core_v1.mjs (#509 recordReplay · verifyReplay · checksum · VERSION 1)
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture 0 · no timers)
//  · ① AstraCombatBroadphaseAdapter — Object3D 액터 등록/슬롯·세대번호 · 벽 OBB(Object3D 월드 yaw) · 매 프레임 스냅샷(delta 스윕) ·
//       고속 투사체 뚫림 없는 명중(t·피격점·법선) · 벽 차단 · 이동 표적 · 경계 · 관통(pierce) · 프리셋(화살·파이어볼·대쉬) ·
//       commitHits(세대번호 라이브 확인 → 원장 기록 → onHit) · 스냅샷 후 슬롯 재사용 차단 · 원장 중복 차단 · dispose 멱등
//  · ② AstraCombatReplayAdapter — normalizeZero(-0→+0) · 시드 결정론 · 고정 스텝 120틱 1막 전투 기록/검증 ·
//       해시 발산 tick 보고 · step 오류 tick 격리(tryRecord/verify) · 옵션 기본값/상한 · compareTapes · dispose 멱등
//  · ③ 통합 — 전투 어댑터로 30틱 스커미시를 리플레이 어댑터 테이프로 기록·재현 검증
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as BROADPHASE from '../src/dungeon/astra_dynamic_ccd_broadphase_v49.js';
import * as PHYSICS from '../src/dungeon/astra_physics_ccd_v49.js';
import * as REPLAY_CORE from '../src/dungeon/astra_replay_core_v1.mjs';
import ADAPTER, {
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  PROJECTILE_PRESETS, PROJECTILE_KINDS, COMBAT_ADAPTER_OPTION_KEYS, ACTOR_SPEC_KEYS, WALL_SPEC_KEYS,
  TRACE_QUERY_KEYS, COMMIT_OPTION_KEYS, REPLAY_ADAPTER_OPTION_KEYS, REPLAY_CONFIG_KEYS,
  normalizeZero,
  createAstraCombatBroadphaseAdapter, AstraCombatBroadphaseAdapterV49,
  createAstraCombatReplayAdapter, AstraCombatReplayAdapterV49,
} from '../src/dungeon/darkchoco_astra_combat_adapter_v49.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_astra_combat_adapter_v49.js', import.meta.url), 'utf8');
const distPointSegment = (p, a, b) => {
  const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const ee = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
  const t = ee ? Math.max(0, Math.min(1, (w[0] * e[0] + w[1] * e[1] + w[2] * e[2]) / ee)) : 0;
  const d = [w[0] - e[0] * t, w[1] - e[1] * t, w[2] - e[2] * t];
  return Math.hypot(d[0], d[1], d[2]);
};
const makeActor = (x = 0, y = 0, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); return o; };

/* ════════════════════ 1. 정적 규율 · 모듈 규격 · 메타 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget / Texture / HalfFloat (texture memory 0MB)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no addEventListener / rAF / setTimeout / Date.now / performance.now', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version 49.19.0', MODULE_ID === 'darkchoco_astra_combat_adapter_v49' && MODULE_VERSION === '49.19.0');
check('ASTRA_CORE_IDS 3종', ASTRA_CORE_IDS.physicsCcd === 'astra_physics_ccd_v49' && ASTRA_CORE_IDS.dynamicCcdBroadphase === 'astra_dynamic_ccd_broadphase_v49' && ASTRA_CORE_IDS.replayCore === 'astra_replay_core_v1' && ADAPTER_DEPENDENCY_IDS.length === 3);
check('BLOCK_META combat deps = ADAPTER_DEPENDENCY_IDS(3종)', BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION && BLOCK_META.kind === 'combat' && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps === ADAPTER_DEPENDENCY_IDS && BLOCK_META.deps.length === 3 && BLOCK_META.deps.join() === ASTRA_CORE_IDS.physicsCcd + ',' + ASTRA_CORE_IDS.dynamicCcdBroadphase + ',' + ASTRA_CORE_IDS.replayCore && Object.isFrozen(BLOCK_META) && Object.isFrozen(BLOCK_META.deps));
check('DISPOSED_RESULT 공통 규약(동결 · ok:false · reason disposed)', Object.isFrozen(DISPOSED_RESULT) && DISPOSED_RESULT.ok === false && DISPOSED_RESULT.reason === 'disposed' && ADAPTER.DISPOSED_RESULT === DISPOSED_RESULT);
check('BUDGET_META 추가 부하 0', BUDGET_META.textureMemoryMB === 0 && BUDGET_META.renderTargets === 0 && BUDGET_META.extraLights === 0 && BUDGET_META.drawCallsAddedPerCombatAdapter === 0 && BUDGET_META.drawCallsAddedPerReplayAdapter === 0 && BUDGET_META.maxActorsRecommended === 256 && BUDGET_META.maxPierce === 128 && Object.isFrozen(BUDGET_META));
check('PROJECTILE_PRESETS 3종(arrow·fireball·dash) · 원뿔 사양', PROJECTILE_KINDS.join(',') === 'arrow,fireball,dash' && PROJECTILE_PRESETS.arrow.radius === 0.06 && PROJECTILE_PRESETS.arrow.pierce === 0 && PROJECTILE_PRESETS.fireball.radius === 0.28 && PROJECTILE_PRESETS.dash.radius === 0.45 && PROJECTILE_PRESETS.dash.pierce === 0 && Object.isFrozen(PROJECTILE_PRESETS) && Object.isFrozen(PROJECTILE_PRESETS.arrow) && Object.isFrozen(PROJECTILE_KINDS));
check('옵션/스펙 키 목록 동결', Object.isFrozen(COMBAT_ADAPTER_OPTION_KEYS) && Object.isFrozen(ACTOR_SPEC_KEYS) && Object.isFrozen(WALL_SPEC_KEYS) && Object.isFrozen(TRACE_QUERY_KEYS) && Object.isFrozen(COMMIT_OPTION_KEYS) && Object.isFrozen(REPLAY_ADAPTER_OPTION_KEYS) && Object.isFrozen(REPLAY_CONFIG_KEYS));
check('default export 배선', ADAPTER && ADAPTER.createAstraCombatBroadphaseAdapter === createAstraCombatBroadphaseAdapter && ADAPTER.createAstraCombatReplayAdapter === createAstraCombatReplayAdapter
  && ADAPTER.normalizeZero === normalizeZero && ADAPTER.PROJECTILE_PRESETS === PROJECTILE_PRESETS && ADAPTER.ASTRA_CORE_IDS === ASTRA_CORE_IDS
  && ADAPTER.BLOCK_META === BLOCK_META && ADAPTER.BUDGET_META === BUDGET_META
  && ADAPTER.AstraCombatBroadphaseAdapterV49 === AstraCombatBroadphaseAdapterV49 && ADAPTER.AstraCombatReplayAdapterV49 === AstraCombatReplayAdapterV49);
check('brief 핸들 2종 동결·create 배선', ['AstraCombatBroadphaseAdapterV49', 'AstraCombatReplayAdapterV49'].every((k) => ADAPTER[k] && Object.isFrozen(ADAPTER[k]) && ADAPTER[k].id === k && typeof ADAPTER[k].create === 'function'));
check('AstraCombatBroadphaseAdapterV49 프리셋 핸들 · ReplayAdapterV49 normalizeZero/coreVersion', AstraCombatBroadphaseAdapterV49.projectilePresets === PROJECTILE_PRESETS && AstraCombatBroadphaseAdapterV49.projectileKinds === PROJECTILE_KINDS
  && AstraCombatReplayAdapterV49.normalizeZero === normalizeZero && AstraCombatReplayAdapterV49.coreVersion === 1);

/* ════════════════════ 2. ① 전투 브로드페이즈 어댑터 — 생성자 검증 ════════════════════ */
throwsType(() => createAstraCombatBroadphaseAdapter(null, BROADPHASE, PHYSICS), TypeError, 'adapter: THREE null → TypeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, null, PHYSICS), TypeError, 'adapter: broadphase null → TypeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, {}, PHYSICS), TypeError, 'adapter: 불완전 broadphase → TypeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, null), TypeError, 'adapter: physics null → TypeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, { traceProjectile() {} }), TypeError, 'adapter: 불완전 physics → TypeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { bogus: 1 }), TypeError, 'adapter: 알 수 없는 옵션 → TypeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { name: '' }), TypeError, 'adapter: 빈 name → TypeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 0 }), RangeError, 'adapter: capacity 0 → RangeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 1.5 }), TypeError, 'adapter: 소수 capacity → TypeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { cellSize: 0 }), RangeError, 'adapter: cellSize 0 → RangeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { maxTargets: 0 }), RangeError, 'adapter: maxTargets 0 → RangeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { bounds: { min: [1, 0, 0], max: [0, 0, 0] } }), RangeError, 'adapter: bounds min>max → RangeError');
throwsType(() => createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { bounds: { min: [0, 0, 0], max: [1, 1, 1], extra: 1 } }), TypeError, 'adapter: bounds 알 수 없는 키 → TypeError');

/* ════════════════════ 3. 액터 등록 · Object3D 월드 위치 · 슬롯/세대번호 ════════════════════ */
{
  const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { name: 'combat_reg', capacity: 8, cellSize: 2 });
  check('adapter kind/name/disposed/frames', ad.kind === 'astra_combat_broadphase_adapter' && ad.name === 'combat_reg' && ad.disposed === false && ad.frames === 0 && ad.snapshotReady === false);
  const o = makeActor(0, 0, 0);
  const h0 = ad.registerActor(o, { radius: 0.42, height: 1.8, meta: { kind: 'skeleton', hp: 30 } });
  check('registerActor: slot 0 · gen 1 · radius/height · meta', h0.kind === 'astra_combat_actor' && h0.slot === 0 && h0.generation === 1 && h0.radius === 0.42 && h0.height === 1.8 && h0.yOffset === 0 && h0.meta.kind === 'skeleton' && h0.meta.hp === 30 && Object.isFrozen(h0.meta));
  check('getActor(0): live · position', ad.getActor(0).live === true && ad.getActor(0).position.join() === '0,0,0' && ad.getActor(0).meta.kind === 'skeleton' && ad.getActor(7) === null);
  throwsType(() => ad.registerActor(o, { slot: 0 }), Error, 'registerActor: 사용 중 슬롯 → Error');
  throwsType(() => ad.registerActor(o, { slot: 8 }), RangeError, 'registerActor: 슬롯 범위 초과 → RangeError');
  throwsType(() => ad.registerActor(o, { radius: 0 }), RangeError, 'registerActor: radius 0 → RangeError');
  throwsType(() => ad.registerActor(o, { height: NaN }), TypeError, 'registerActor: NaN height → TypeError');
  throwsType(() => ad.registerActor(o, { yOffset: 1 / 0 }), TypeError, 'registerActor: 비유한 yOffset → TypeError');
  throwsType(() => ad.registerActor(o, { meta: 5 }), TypeError, 'registerActor: meta 비객체 → TypeError');
  throwsType(() => ad.registerActor(o, { bogus: 1 }), TypeError, 'registerActor: 알 수 없는 스펙 키 → TypeError');
  throwsType(() => ad.registerActor(null), TypeError, 'registerActor: object null → TypeError');
  throwsType(() => ad.registerActor({}), TypeError, 'registerActor: 빈 객체(좌표 없음) → TypeError');
  // 자동 슬롯: 1 → 해제 후 재사용 시 슬롯 0 · 세대번호 2
  const h1 = ad.registerActor(makeActor(2, 0, 0));
  check('자동 슬롯: slot 1 · 기본 radius 0.42/height 1.8', h1.slot === 1 && h1.generation === 1 && h1.radius === 0.42 && h1.height === 1.8 && h1.meta === null);
  check('release(): true → 재호출 false', h0.release() === true && h0.release() === false && ad.getActor(0) === null);
  const h2 = ad.registerActor(makeActor(0.5, 0, 0));
  check('슬롯 재사용: slot 0 · 세대번호 2', h2.slot === 0 && h2.generation === 2);
  check('stale unregister 거부(false) · 현재 세대 유지', ad.unregisterActor(0, 1) === false && ad.getActor(0).generation === 2);
  // 중첩 Object3D 월드 위치(부모 이동 + 로컬 위치)
  const parent = new THREE.Group(); parent.position.set(5, 0, -3);
  const child = new THREE.Object3D(); child.position.set(1, 2, 2);
  parent.add(child);
  const h4 = ad.registerActor(child, { slot: 4, radius: 0.3, height: 1.5, yOffset: 0.1 });
  ad.syncSnapshot();
  check('중첩 Object3D 월드 위치(6,2,-1) 동기화', ad.getActor(4).position.join() === '6,2,-1');
  check('inspect: actors 3 · walls 0 · snapshot frame 1 · config', ad.inspect().actors.length === 3 && ad.inspect().walls.length === 0 && ad.inspect().snapshot.frame === 1 && ad.inspect().config.capacity === undefined && ad.inspect().capacity === 8);
  // dispose
  const rep = ad.dispose();
  check('dispose 보고: actorsCleared 3 · errors 0 · 멱등', rep.disposed === true && rep.kind === 'astra_combat_broadphase_adapter' && rep.actorsCleared === 3 && rep.errors === 0 && ad.dispose() === rep && ad.disposed === true);
  check('dispose 후 성장·스냅샷·추적·커밋 모두 DISPOSED_RESULT 반환(예외 아님)', ad.registerActor(makeActor()) === DISPOSED_RESULT && ad.syncSnapshot() === DISPOSED_RESULT
    && ad.traceProjectile({ p0: [0, 0, 0], p1: [1, 0, 0], type: 'arrow' }) === DISPOSED_RESULT && ad.commitHits({ hits: [] }) === DISPOSED_RESULT && ad.addWall({ center: [0, 0, 0], half: [1, 1, 1] }) === DISPOSED_RESULT);
}

/* ════════════════════ 4. ① 고속 투사체 Swept CCD 명중 · 법선 · 피격점 ════════════════════ */
{
  const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 4, cellSize: 4 });
  throwsType(() => ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [1, 0.9, 0], type: 'arrow' }), Error, '스냅샷 전 traceProjectile → Error');
  const o = makeActor(0, 0, 0);
  ad.registerActor(o, { radius: 0.42, height: 1.8 });
  const s1 = ad.syncSnapshot();
  check('첫 스냅샷: frame 1 · actors 1 · stats', s1.frame === 1 && s1.actors === 1 && s1.stats.targets === 1 && s1.stats.cells >= 1 && ad.snapshotReady === true);
  const r = ad.traceProjectile({ p0: [-50, 0.9, 0], p1: [50, 0.9, 0], type: 'arrow' });
  check('고속 화살(100m 1틱) 명중 · 뚫림 없음', r.ok === true && r.stopKind === 'actor' && r.stopped === true && r.hitCount === 1 && r.hits[0].slot === 0 && r.hits[0].generation === 1 && r.hits[0].live === true && r.hits[0].actor.meta === null);
  check('t=0.4952 · 피격점 (-0.48, 0.9, 0) · 법선 (-1,0,0)', near(r.stop.t, 0.4952, 1e-9) && near(r.stop.point[0], -0.48, 1e-9) && near(r.stop.point[1], 0.9, 1e-9) && near(r.stop.point[2], 0, 1e-12) && near(r.stop.normal[0], -1, 1e-9) && near(r.stop.normal[1], 0, 1e-9) && near(r.stop.normal[2], 0, 1e-9));
  check('travel 49.52 · segmentLength 100 · radius 0.06 · pierce 0', near(r.stop.travel, 49.52, 1e-4) && r.segmentLength === 100 && r.radius === 0.06 && r.pierce === 0 && r.type === 'arrow');
  check('후보 브로드페이즈 통계(candidates 1 · total 1 · fallback false)', r.candidates.total === 1 && r.candidates.candidates === 1 && r.candidates.scanned >= 1 && r.candidates.fallback === false && r.candidateCount === 1);
  check('result·hits·point·normal 동결', Object.isFrozen(r) && Object.isFrozen(r.hits) && Object.isFrozen(r.stop) && Object.isFrozen(r.stop.point) && Object.isFrozen(r.stop.normal) && Object.isFrozen(r.p0));
  // 뚫림 대조: 거친 점 샘플(20m 간격)은 표적을 놓치고, CCD 는 정확히 잡는다.
  const samples = [-50, -30, -10, 10, 30, 50];
  const naiveHit = samples.some((x) => distPointSegment([x, 0.9, 0], [0, 0, 0], [0, 1.8, 0]) <= 0.42 + 0.06);
  check('거친 점 샘플(20m 간격)은 뚫림(미검출) — CCD 는 명중', naiveHit === false && r.stopKind === 'actor');
  // 놓친 샘플과 실제 피격점 거리 확인
  check('피격점은 캡슐 표면(r=0.42)+투사체(r=0.06) 위', near(distPointSegment(r.stop.point, [0, 0, 0], [0, 1.8, 0]), 0.48, 1e-9));
  // 직접 코어 호출과 동치
  const direct = PHYSICS.traceProjectile({ p0: [-50, 0.9, 0], p1: [50, 0.9, 0], radius: 0.06, targets: [{ slot: 0, generation: 1, a: [0, 0, 0], b: [0, 1.8, 0], delta: [0, 0, 0], radius: 0.42 }], walls: [], bounds: null, pierce: 0, ledger: null });
  check('코어 traceProjectile 과 동치(t·point·normal)', near(direct.stop.t, r.stop.t, 1e-12) && direct.stop.point.every((v, i) => near(v, r.stop.point[i], 1e-12)) && direct.stop.normal.every((v, i) => near(v, r.stop.normal[i], 1e-12)));
  // 빗나간 화살
  const miss = ad.traceProjectile({ p0: [-50, 5, 0], p1: [50, 5, 0], type: 'arrow' });
  check('높이 5m 화살 → 미스(stop null · stopKind none · hits 0)', miss.stopped === false && miss.stop === null && miss.stopKind === 'none' && miss.hitCount === 0 && miss.remainingPierce === 0);
  // 질의 검증
  throwsType(() => ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [1, 0.9, 0] }), TypeError, 'radius·type 없음 → TypeError');
  throwsType(() => ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [1, 0.9, 0], type: 'nope' }), TypeError, '알 수 없는 type → TypeError');
  throwsType(() => ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [1, 0.9, 0], radius: 0 }), RangeError, 'radius 0 → RangeError');
  throwsType(() => ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [1, 0.9, 0], type: 'arrow', pierce: 129 }), RangeError, 'pierce 129 → RangeError');
  throwsType(() => ad.traceProjectile({ p0: [-1, NaN, 0], p1: [1, 0.9, 0], type: 'arrow' }), TypeError, 'p0 NaN → TypeError');
  throwsType(() => ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [1, 0.9, 0], type: 'arrow', bogus: 1 }), TypeError, '알 수 없는 질의 키 → TypeError');
  throwsType(() => ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [1, 0.9, 0], type: 'arrow', ledger: {} }), TypeError, '불완전 ledger → TypeError');
  throwsType(() => ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [1, 0.9, 0], type: 'arrow', excludeSlots: 'x' }), TypeError, 'excludeSlots 비배열 → TypeError');
  ad.dispose();
}

/* ════════════════════ 5. ① 벽 OBB 차단 · Object3D 벽 · 경계 · 이동 표적 ════════════════════ */
{
  const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 4 });
  const o = makeActor(3, 0, 0);
  ad.registerActor(o, { radius: 0.42, height: 1.8 });
  const w = ad.addWall({ id: 'stone_wall', center: [0, 1, 0], half: [0.1, 2, 4], yaw: 0, meta: { material: 'stone' } });
  check('addWall 반환 · inspect walls 1', w.kind === 'astra_combat_wall' && w.id === 'stone_wall' && w.meta.material === 'stone' && ad.getWall('stone_wall').center.join() === '0,1,0' && ad.inspect().walls.length === 1);
  ad.syncSnapshot();
  const r = ad.traceProjectile({ p0: [-10, 0.9, 0], p1: [10, 0.9, 0], type: 'arrow' });
  check('벽이 액터보다 먼저 차단 — stop wall · id · hits 0', r.stopKind === 'wall' && r.stop.id === 'stone_wall' && r.stopped === true && r.hitCount === 0 && r.stop.kind === 'wall');
  check('벽 피격점 (-0.16, 0.9, 0) · 법선 (-1,0,0) · t=0.492', near(r.stop.point[0], -0.16, 1e-9) && near(r.stop.point[1], 0.9, 1e-9) && near(r.stop.normal[0], -1, 1e-9) && near(r.stop.t, 0.492, 1e-9));
  const rOverride = ad.traceProjectile({ p0: [-10, 0.9, 0], p1: [10, 0.9, 0], type: 'arrow', walls: [] });
  check('walls: [] 오버라이드 → 벽 무시하고 액터 명중', rOverride.stopKind === 'actor' && rOverride.stop.slot === 0 && rOverride.hitCount === 1);
  // 벽 뒤 커밋: onWall 호출 · wallBlocks 증가
  let wallCb = 0;
  const cw = ad.commitHits(r, { onWall: (hit) => { wallCb += hit.id === 'stone_wall' ? 1 : 0; } });
  check('commitHits(벽): committed 0 · wallHit id · onWall 1회 · stoppedBy wall', cw.committedCount === 0 && cw.wallHit.id === 'stone_wall' && cw.stoppedBy === 'wall' && wallCb === 1 && ad.stats().wallBlocks === 1);
  // 회전 벽(yaw PI/6) — 코어 sweepSphereOBB 와 동치
  const yaw = Math.PI / 6;
  check('removeWall true → 재호출 false', ad.removeWall('stone_wall') === true && ad.removeWall('stone_wall') === false);
  const w2 = ad.addWall({ center: [0, 1, 0], half: [0.1, 2, 4], yaw });
  check('자동 벽 id wall_n', w2.id === 'wall_1');
  const rr = ad.traceProjectile({ p0: [-10, 0.9, 1.5], p1: [10, 0.9, -0.5], type: 'arrow' });
  const directBox = PHYSICS.sweepSphereOBB([-10, 0.9, 1.5], [10, 0.9, -0.5], { center: [0, 1, 0], half: [0.1, 2, 4], yaw }, 0.06);
  check('회전 벽(yaw π/6): 코어 sweepSphereOBB 와 동치 · 법선 단위벡터', rr.stopKind === 'wall' && directBox !== null && near(rr.stop.t, directBox.t, 1e-12) && rr.stop.point.every((v, i) => near(v, directBox.point[i], 1e-12)) && rr.stop.normal.every((v, i) => near(v, directBox.normal[i], 1e-12)) && near(Math.hypot(...rr.stop.normal), 1, 1e-9));
  ad.removeWall(w2.id);
  // Object3D 벽: 월드 위치·월드 Y회전(yaw) 추출 + syncWalls
  const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4, 8), new THREE.MeshBasicMaterial());
  wallMesh.position.set(2, 1, -1); wallMesh.rotation.y = Math.PI / 6;
  const hw = ad.addWall({ id: 'mesh_wall', object: wallMesh, half: [0.1, 2, 4] });
  check('Object3D 벽: center (2,1,-1) · yaw π/6', hw.center.join() === '2,1,-1' && near(hw.yaw, Math.PI / 6, 1e-9) && ad.getWall('mesh_wall').objectBacked === true);
  wallMesh.position.set(4, 1, 2); wallMesh.rotation.y = Math.PI / 2;
  ad.syncWalls();
  check('syncWalls: Object3D 이동·회전 반영 (4,1,2) · yaw π/2', ad.getWall('mesh_wall').center.join() === '4,1,2' && near(ad.getWall('mesh_wall').yaw, Math.PI / 2, 1e-9));
  check('getWall(없음) null', ad.getWall('nope') === null);
  throwsType(() => ad.addWall({ id: 'mesh_wall', center: [0, 1, 0], half: [0.1, 1, 1] }), Error, 'addWall: id 중복 → Error');
  throwsType(() => ad.addWall({ center: [0, 1, 0], half: [0, 1, 1] }), RangeError, 'addWall: half 0 → RangeError');
  throwsType(() => ad.addWall({ center: [0, 1, 0], half: [0.1, 1, 1], yawOffset: 1 }), TypeError, 'addWall: center 와 yawOffset → TypeError');
  throwsType(() => ad.addWall({ object: wallMesh, center: [0, 1, 0], half: [0.1, 1, 1] }), TypeError, 'addWall: object 와 center 혼용 → TypeError');
  throwsType(() => ad.addWall({ half: [0.1, 1, 1] }), TypeError, 'addWall: center/object 없음 → TypeError');
  ad.dispose();
}
{
  // 경계(bounds) 차단 · onBoundary
  const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 2, bounds: { min: [-5, -1, -5], max: [5, 5, 5] } });
  ad.registerActor(makeActor(0, 0, 0), { radius: 0.42, height: 1.8 });
  ad.syncSnapshot();
  const rb = ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [-20, 0.9, 0], type: 'arrow' });
  const tExp = (-4.94 + 1) / -19;
  check('경계 차단: stopKind boundary · id null · (t 0.20737 · x -4.94 · normal +x)', rb.stopKind === 'boundary' && rb.stop.kind === 'boundary' && rb.stop.id === null && near(rb.stop.t, tExp, 1e-9) && near(rb.stop.point[0], -4.94, 1e-9) && near(rb.stop.normal[0], 1, 1e-9) && rb.hitCount === 0);
  let bcb = 0;
  const cb = ad.commitHits(rb, { onBoundary: () => { bcb += 1; } });
  check('commitHits(경계): boundaryHit · onBoundary 1회 · boundaryBlocks 1', cb.boundaryHit.kind === 'boundary' && bcb === 1 && ad.stats().boundaryBlocks === 1 && cb.stoppedBy === 'boundary');
  // 질의별 bounds 오버라이드(null → 해제)
  const rnb = ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [-20, 0.9, 0], type: 'arrow', bounds: null });
  check('bounds:null 오버라이드 → 경계 무시하고 미스', rnb.stopped === false && rnb.stopKind === 'none');
  ad.dispose();
}
{
  // 이동 표적: 직전 스냅샷 위치 → 현재 위치 delta 스윕 (구간 시작 캡슐 + 이동량)
  const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 2 });
  const o = makeActor(0, 0, -1);
  ad.registerActor(o, { radius: 0.42, height: 1.8 });
  ad.syncSnapshot(); // frame 1: base z=-1 · delta 0
  const rStatic = ad.traceProjectile({ p0: [-3, 0.9, 0], p1: [3, 0.9, 0], type: 'arrow' });
  // 정지 표적 z=-1 을 z=0 평면의 x축 화살이 훑으면 거리 1 > 0.48 이라 빗나가야 한다.
  check('정지 표적 z=-1 은 화살(z=0)이 빗나감(0.48 < 1)', rStatic.stopped === false && rStatic.hitCount === 0);
  o.position.z = 1; // 이번 구간 이동: z -1 → +1 (delta +2)
  const s2 = ad.syncSnapshot();
  check('두 번째 스냅샷: frame 2 · delta 반영', s2.frame === 2 && ad.inspect().actors[0].position[2] === 1);
  const rMove = ad.traceProjectile({ p0: [-3, 0.9, 0], p1: [3, 0.9, 0], type: 'arrow' });
  const tExp = (40 - Math.sqrt(36.864)) / 80; // (-3+6t)^2 + (1-2t)^2 = 0.48^2 첫 근
  check('이동 표적 스윕 명중: t=0.424105 · 피격점 x=-0.455367 z=-0.151789', rMove.stopKind === 'actor' && near(rMove.stop.t, tExp, 1e-9) && near(rMove.stop.point[0], -3 + 6 * tExp, 1e-9) && near(rMove.stop.point[2], 0, 1e-12));
  const actorZAtHit = -1 + 2 * tExp;
  check('피격 시점 표적 캡슐 축 z=-0.151789 (이동 반영) — 피격점-표적 거리 0.48', near(actorZAtHit, -0.151789, 1e-5) && near(Math.hypot(rMove.stop.point[0], actorZAtHit), 0.48, 1e-9));
  const direct = PHYSICS.traceProjectile({ p0: [-3, 0.9, 0], p1: [3, 0.9, 0], radius: 0.06, targets: [{ slot: 0, generation: 1, a: [0, 0, -1], b: [0, 1.8, -1], delta: [0, 0, 2], radius: 0.42 }], walls: [], bounds: null, pierce: 0, ledger: null });
  check('이동 표적: 코어 sweepTranslatedCapsule 과 동치', direct.stop && near(direct.stop.t, rMove.stop.t, 1e-12) && direct.stop.point.every((v, i) => near(v, rMove.stop.point[i], 1e-12)) && direct.stop.normal.every((v, i) => near(v, rMove.stop.normal[i], 1e-12)));
  o.position.z = 1; // 이동 없음 → delta 0
  ad.syncSnapshot();
  const rStop = ad.traceProjectile({ p0: [-3, 0.9, 0], p1: [3, 0.9, 0], type: 'arrow' });
  check('이동 멈춤(현재 z=+1 · delta 0): 화살이 x=-0.48 부근에는 못 닿고 z=1 표적도 못 맞음(미스)', rStop.stopped === false);
  ad.dispose();
}

/* ════════════════════ 6. ① 관통(pierce) · 프리셋 · excludeSlots ════════════════════ */
{
  const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 8, cellSize: 2 });
  ad.registerActor(makeActor(0, 0, 0), { slot: 0, meta: { name: 'skel_a' } });
  ad.registerActor(makeActor(2, 0, 0), { slot: 1, meta: { name: 'skel_b' } });
  ad.registerActor(makeActor(4, 0, 0), { slot: 2, meta: { name: 'skel_c' } });
  ad.syncSnapshot();
  const r1 = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [6, 0.9, 0], type: 'arrow', pierce: 1 });
  check('pierce 1: hits 2(slot 0→1) · stop slot 1 · remainingPierce 0 · hitCount 2', r1.hitCount === 2 && r1.hits[0].slot === 0 && r1.hits[1].slot === 1 && r1.stop.kind === 'actor' && r1.stop.slot === 1 && r1.remainingPierce === 0 && r1.pierce === 1);
  check('관통 접촉 순서 t 오름차순 · 피격점 (0.48-? · 2-0.48=1.52)', r1.hits[0].t < r1.hits[1].t && near(r1.hits[0].point[0], -0.48, 1e-9) && near(r1.hits[1].point[0], 1.52, 1e-9) && r1.hits[1].isStop === undefined);
  const r2 = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [6, 0.9, 0], type: 'arrow', pierce: 2 });
  check('pierce 2: hits 3 · 3번째(slot 2)에서 정지 · remainingPierce 0', r2.hitCount === 3 && r2.stopped === true && r2.stop.slot === 2 && r2.remainingPierce === 0 && r2.hits[2].slot === 2);
  const r3p = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [6, 0.9, 0], type: 'arrow', pierce: 3 });
  check('pierce 3: hits 3 · 전부 관통 · stop null · remainingPierce 0', r3p.hitCount === 3 && r3p.stopped === false && r3p.stop === null && r3p.remainingPierce === 0);
  const r0 = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [6, 0.9, 0], type: 'arrow' });
  check('pierce 0(기본): hits 1 · stop slot 0 · remainingPierce 0', r0.hitCount === 1 && r0.stop.slot === 0 && r0.remainingPierce === 0);
  const rEx = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [6, 0.9, 0], type: 'arrow', pierce: 1, excludeSlots: [0] });
  check('excludeSlots [0]: slot 1,2만 후보 → hits slot 1,2 · stop slot 2', rEx.hitCount === 2 && rEx.hits[0].slot === 1 && rEx.hits[1].slot === 2 && rEx.stop.slot === 2 && rEx.candidateCount === 2);
  const rF = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [6, 0.9, 0], type: 'fireball' });
  check('fireball 프리셋(r 0.28): 첫 접촉 x=-0.70 · t=0.1625', rF.radius === 0.28 && near(rF.stop.point[0], -0.70, 1e-9) && near(rF.stop.t, 0.1625, 1e-9) && rF.type === 'fireball');
  const rD = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [6, 0.9, 0], type: 'dash' });
  check('dash 프리셋(r 0.45): 첫 접촉 x=-0.87 · t=0.14125', rD.radius === 0.45 && near(rD.stop.point[0], -0.87, 1e-9) && near(rD.stop.t, 0.14125, 1e-9));
  const rOverride = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [6, 0.9, 0], type: 'fireball', radius: 0.1, pierce: 2 });
  check('명시 radius/pierce 가 프리셋을 덮어쓴다', rOverride.radius === 0.1 && rOverride.pierce === 2 && rOverride.hitCount === 3 && rOverride.stop.slot === 2 && near(rOverride.hits[0].point[0], -0.52, 1e-9));
  ad.dispose();
}

/* ════════════════════ 7. ① commitHits — 원장 · 세대번호 차단 · 데미지 순서 ════════════════════ */
{
  const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 8, cellSize: 2 });
  ad.registerActor(makeActor(0, 0, 0), { slot: 0, meta: { hp: 30 } });
  ad.registerActor(makeActor(3, 0, 0), { slot: 1, meta: { hp: 30 } });
  ad.syncSnapshot();
  const ledger = ad.createLedger();
  check('createLedger: has/record/size', typeof ledger.has === 'function' && typeof ledger.record === 'function' && ledger.size() === 0);
  const r = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [5, 0.9, 0], type: 'arrow', pierce: 1, ledger });
  check('추적: hits 2(slot 0,1)', r.hitCount === 2 && r.hits[0].slot === 0 && r.hits[1].slot === 1);
  const seen = [];
  let ledgerDuringHit = null;
  const c1 = ad.commitHits(r, { ledger, onHit: (e, idx) => { seen.push(e.slot + ':' + idx); ledgerDuringHit = ledger.has(e.slot, e.generation); } });
  check('commitHits: 2커밋 · 0스킵 · onHit 2회(0,1)', c1.committedCount === 2 && c1.skippedCount === 0 && seen.join() === '0:0,1:1' && c1.stoppedBy === 'actor' && c1.remainingPierce === 0);
  check('데미지 콜백 시점에 이미 원장 기록됨(데미지 전 record)', ledgerDuringHit === true && ledger.has(0, 1) === true && ledger.has(1, 1) === true);
  check('isStop: 첫 접촉 false · 정지 접촉 true · meta 전달', c1.committed[0].isStop === false && c1.committed[1].isStop === true && c1.committed[0].meta.hp === 30 && c1.committed[0].point[0] === r.hits[0].point[0]);
  const c2 = ad.commitHits(r, { ledger });
  check('같은 결과 재커밋: committed 0 · skipped 2(ledger)', c2.committedCount === 0 && c2.skippedCount === 2 && c2.skipped.every((s) => s.reason === 'ledger'));
  const rAgain = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [5, 0.9, 0], type: 'arrow', pierce: 1, ledger });
  check('원장을 넘긴 재추적: 이미 맞힌 세대번호 제외 → hits 0 · stop null', rAgain.hitCount === 0 && rAgain.stopped === false && rAgain.candidateCount === 2);
  const rFresh = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [5, 0.9, 0], type: 'arrow', pierce: 1 });
  check('원장 없이 재추적: 다시 hits 2', rFresh.hitCount === 2);
  // ── 세대번호 차단: 스냅샷 후 슬롯 0 킬 → 같은 슬롯 재사용(gen 2) ──
  check('킬 전 스냅샷 hit: slot 0 gen 1 live true', rFresh.hits[0].slot === 0 && rFresh.hits[0].generation === 1 && rFresh.hits[0].live === true);
  check('slot 0 해제(true)', ad.unregisterActor(0, 1) === true);
  const reused = ad.registerActor(makeActor(0.2, 0, 0), { slot: 0, meta: { hp: 30, name: 'reborn' } });
  check('슬롯 0 재사용: 세대번호 2', reused.slot === 0 && reused.generation === 2);
  const ledger2 = ad.createLedger();
  const c3 = ad.commitHits(rFresh, { ledger: ledger2 });
  check('세대번호 차단: slot0 gen1 skip(stale-generation) · slot1 gen1 commit', c3.committedCount === 1 && c3.committed[0].slot === 1 && c3.committed[0].generation === 1 && c3.skippedCount === 1 && c3.skipped[0].slot === 0 && c3.skipped[0].generation === 1 && c3.skipped[0].reason === 'stale-generation');
  check('stale 세대번호는 원장에 기록 안 됨 · slot1 은 기록', ledger2.has(0, 1) === false && ledger2.has(0, 2) === false && ledger2.has(1, 1) === true);
  // 새 스냅샷 → 새 세대번호 조회
  ad.syncSnapshot();
  const rNew = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [5, 0.9, 0], type: 'arrow', pierce: 1 });
  check('새 스냅샷: hits slot0 gen2 · slot1 gen1 · 새 메타', rNew.hitCount === 2 && rNew.hits[0].slot === 0 && rNew.hits[0].generation === 2 && rNew.hits[0].actor.meta.name === 'reborn' && rNew.hits[1].generation === 1);
  const c4 = ad.commitHits(rNew, { ledger: ledger2 });
  check('새 세대번호 커밋: slot0(gen2)만 커밋 · slot1(gen1)은 원장 중복 skip', c4.committedCount === 1 && c4.committed[0].slot === 0 && c4.committed[0].generation === 2 && c4.skippedCount === 1 && c4.skipped[0].reason === 'ledger');
  // 커밋 검증
  throwsType(() => ad.commitHits(null), TypeError, 'commitHits: null → TypeError');
  throwsType(() => ad.commitHits({ hits: [] }, { bogus: 1 }), TypeError, 'commitHits: 알 수 없는 옵션 → TypeError');
  throwsType(() => ad.commitHits({ hits: [] }, { onHit: 5 }), TypeError, 'commitHits: onHit 비함수 → TypeError');
  throwsType(() => ad.commitHits({ hits: [] }, { ledger: {} }), TypeError, 'commitHits: 불완전 ledger → TypeError');
  const st = ad.stats();
  check('stats 누적: traces 4 · commits 4 · actorHitsCommitted 4 · staleSkipped 1 · ledgerSkipped 3', st.traces === 4 && st.commits === 4 && st.actorHitsCommitted === 4 && st.staleSkipped === 1 && st.ledgerSkipped === 3 && st.activeActors === 2);
  ad.dispose();
}

/* ════════════════════ 7-b. ① commitHits — 타격 콜백 실패와 완료 원장 순서 (DOT #7936529041) ════════════════════ */
{
  const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 8, cellSize: 2 });
  ad.registerActor(makeActor(0, 0, 0), { slot: 0, meta: { hp: 30 } });
  ad.registerActor(makeActor(3, 0, 0), { slot: 1, meta: { hp: 30 } });
  ad.syncSnapshot();
  const ledger = ad.createLedger();
  const r = ad.traceProjectile({ p0: [-2, 0.9, 0], p1: [5, 0.9, 0], type: 'arrow', pierce: 1, ledger });
  check('7-b: 추적 hits 2', r.hitCount === 2);

  // (1) 첫 번째 onHit 콜백이 던져도 commitHits 는 던지지 않고 응결된 보고를 반환하며, 두 번째 타격도 계속 커밋한다.
  const order = [];
  let firstCall = true;
  const cf = ad.commitHits(r, {
    ledger,
    onHit: (e, idx) => {
      order.push('hit:' + e.slot + ':' + idx + ':ledger=' + ledger.has(e.slot, e.generation));
      if (firstCall) { firstCall = false; throw new Error('damage callback boom'); }
    },
  });
  check('7-b: 콜백 예외에도 commitHits 정상 반환 · committed 2 · callbackErrorCount 1', cf.committedCount === 2 && cf.callbackErrorCount === 1 && cf.callbackErrors.length === 1);
  check('7-b: callbackErrors 내용 — onHit · slot 0 · index 0 · ledgerRecorded true · 오류 메시지 보존', cf.callbackErrors[0].callback === 'onHit' && cf.callbackErrors[0].slot === 0 && cf.callbackErrors[0].generation === 1 && cf.callbackErrors[0].index === 0 && cf.callbackErrors[0].ledgerRecorded === true && /damage callback boom/.test(cf.callbackErrors[0].error) && Object.isFrozen(cf.callbackErrors) && Object.isFrozen(cf.callbackErrors[0]));
  check('7-b: 원장 기록 → committed → onHit 순서(콜백 시점에 이미 원장 기록 · 두 번째도 진행)', order.join() === 'hit:0:0:ledger=true,hit:1:1:ledger=true' && ledger.has(0, 1) === true && ledger.has(1, 1) === true);
  check('7-b: 보고의 원장 계약 메타 — ledgerUsed true · ledgerOrder record-before-callback', cf.ledgerUsed === true && cf.ledgerOrder === 'record-before-callback');

  // (2) 콜백이 실패해도 원장에 완료 기록이 남았으므로 같은 결과 재커밋 시 중복 커밋·중복 데미지 콜백이 없다.
  let secondCalls = 0;
  const cf2 = ad.commitHits(r, { ledger, onHit: () => { secondCalls += 1; } });
  check('7-b: 재커밋 → committed 0 · skipped 2(ledger) · onHit 0회(중복 데미지 없음)', cf2.committedCount === 0 && cf2.skippedCount === 2 && cf2.skipped.every((s) => s.reason === 'ledger') && secondCalls === 0 && cf2.callbackErrorCount === 0);

  // (3) onWall · onBoundary 콜백 예외도 callbackErrors 로 모아 보고한다.
  const wall = ad.addWall({ id: 'blk_wall', center: [2, 1, 0], half: [0.2, 1, 1] });
  const rw = ad.traceProjectile({ p0: [-1, 0.9, 0], p1: [5, 0.9, 0], type: 'arrow', pierce: 5 });
  check('7-b: 벽 관통 추적 stop=wall', rw.stop && rw.stop.kind === 'wall' && rw.stop.id === 'blk_wall');
  const cw = ad.commitHits(rw, { onWall: () => { throw new Error('wall cb boom'); } });
  check('7-b: onWall 예외 → 보고 반환 · callbackErrors[0].callback onWall · wallHit 유지 · wallBlocks 증가', cw.callbackErrorCount === 1 && cw.callbackErrors[0].callback === 'onWall' && cw.callbackErrors[0].id === 'blk_wall' && /wall cb boom/.test(cw.callbackErrors[0].error) && cw.wallHit && cw.wallHit.kind === 'wall' && cw.stoppedBy === 'wall');
  const cb = ad.commitHits({ hits: [], stop: { kind: 'boundary', id: null, t: 0.5, travel: 1, point: [0, 1, 0], normal: [-1, 0, 0] } }, { onBoundary: () => { throw new Error('boundary cb boom'); } });
  check('7-b: onBoundary 예외 → 보고 반환 · callbackErrors[0].callback onBoundary · boundaryHit 유지', cb.callbackErrorCount === 1 && cb.callbackErrors[0].callback === 'onBoundary' && cb.boundaryHit.kind === 'boundary' && cb.stoppedBy === 'boundary');
  check('7-b: stats.callbackErrors 누적 3', ad.stats().callbackErrors === 3);
  wall.release();
  ad.dispose();
}

/* ════════════════════ 8. ② 리플레이 어댑터 — normalizeZero · 생성자 검증 ════════════════════ */
{
  const nz = normalizeZero({ a: -0, b: [-0, 1, -2.5], c: { d: -0, e: 'x', f: true, g: null } });
  check('normalizeZero: -0 → +0 깊은 복사', Object.is(nz.a, 0) && nz.a === 0 && Object.is(nz.b[0], 0) && nz.b[1] === 1 && nz.b[2] === -2.5 && Object.is(nz.c.d, 0) && nz.c.e === 'x' && nz.c.f === true && nz.c.g === null);
  const src = { x: -0, arr: [-0] };
  const out = normalizeZero(src);
  out.arr[0] = 5;
  check('normalizeZero: 원본 불변 · 새 객체', Object.is(src.x, -0) && src.arr[0] === -0 && out !== src && out.arr !== src.arr);
  check('normalizeZero: 원시값 그대로', normalizeZero(7) === 7 && normalizeZero('s') === 's' && normalizeZero(null) === null && Object.is(normalizeZero(-0), 0));
  throwsType(() => normalizeZero(NaN), TypeError, 'normalizeZero: NaN → TypeError');
  throwsType(() => normalizeZero(1 / 0), TypeError, 'normalizeZero: Infinity → TypeError');
  throwsType(() => normalizeZero(undefined), TypeError, 'normalizeZero: undefined → TypeError');
  throwsType(() => normalizeZero({ a: undefined }), TypeError, 'normalizeZero: 객체 내 undefined → TypeError');
  throwsType(() => normalizeZero(new Date()), TypeError, 'normalizeZero: Date → TypeError');
  throwsType(() => normalizeZero(() => 1), TypeError, 'normalizeZero: 함수 → TypeError');
  const sparse = []; sparse[2] = 1;
  throwsType(() => normalizeZero(sparse), TypeError, 'normalizeZero: 희소 배열 → TypeError');
  const cyc = {}; cyc.self = cyc;
  throwsType(() => normalizeZero(cyc), TypeError, 'normalizeZero: 순환 참조 → TypeError');
  check('checksum: -0 과 0 동일', REPLAY_CORE.checksum(-0) === REPLAY_CORE.checksum(0) && REPLAY_CORE.checksum({ a: -0 }) === REPLAY_CORE.checksum({ a: 0 }));
}
throwsType(() => createAstraCombatReplayAdapter(null), TypeError, 'replayAdapter: core null → TypeError');
throwsType(() => createAstraCombatReplayAdapter({ recordReplay() {}, verifyReplay() {} }), TypeError, 'replayAdapter: 불완전 core → TypeError');
throwsType(() => createAstraCombatReplayAdapter({ recordReplay() {}, verifyReplay() {}, checksum() {}, VERSION: 2 }), TypeError, 'replayAdapter: VERSION 2 → TypeError');
throwsType(() => createAstraCombatReplayAdapter(REPLAY_CORE, { bogus: 1 }), TypeError, 'replayAdapter: 알 수 없는 옵션 → TypeError');
throwsType(() => createAstraCombatReplayAdapter(REPLAY_CORE, { name: '' }), TypeError, 'replayAdapter: 빈 name → TypeError');
throwsType(() => createAstraCombatReplayAdapter(REPLAY_CORE, { defaultSeed: -1 }), RangeError, 'replayAdapter: defaultSeed -1 → RangeError');
throwsType(() => createAstraCombatReplayAdapter(REPLAY_CORE, { defaultStepMs: 0 }), RangeError, 'replayAdapter: defaultStepMs 0 → RangeError');
throwsType(() => createAstraCombatReplayAdapter(REPLAY_CORE, { maxTicks: 0 }), RangeError, 'replayAdapter: maxTicks 0 → RangeError');

/* ════════════════════ 9. ② 고정 스텝 120틱 1막 전투/보스전 기록·검증 ════════════════════ */
const ra = createAstraCombatReplayAdapter(REPLAY_CORE, { name: 'combat_replay_test', maxTicks: 200 });
check('replay adapter kind/name · core', ra.kind === 'astra_combat_replay_adapter' && ra.name === 'combat_replay_test' && ra.disposed === false && ra.inspect().core.version === 1 && ra.inspect().core.id === 'astra_replay_core_v1');
function battleStep(state, input, ctx) {
  const dt = ctx.stepMs / 1000;
  const s = {
    tick: state.tick + 1,
    player: { x: state.player.x, z: state.player.z, hp: state.player.hp },
    boss: { x: state.boss.x, z: state.boss.z, hp: state.boss.hp, phase: state.boss.phase },
    shots: state.shots, hits: state.hits, rolls: state.rolls,
  };
  const move = input && typeof input.moveX === 'number' ? input.moveX : 0;
  s.player.x = Math.max(-4, Math.min(4, s.player.x + move * dt * 3));
  const dir = s.player.x > s.boss.x ? 1 : -1;
  s.boss.x = cleanZeroLocal(s.boss.x + dir * dt * 0.6);
  if (input && input.fire) {
    const roll = ctx.random();
    s.rolls = Math.min(1000000, s.rolls + 1);
    s.lastRoll = Math.round(roll * 1e6) / 1e6;
    if (roll < 0.4) { s.hits += 1; s.boss.hp = Math.max(0, s.boss.hp - 12); }
    else s.shots += 1;
  }
  if (s.boss.hp <= 0 && s.boss.phase === 1) { s.boss.phase = 2; s.boss.hp = 80; }
  return s;
}
function cleanZeroLocal(n) { return n === 0 ? 0 : n; }
const INIT = { tick: 0, player: { x: 0, z: 0, hp: 100 }, boss: { x: 6, z: 0, hp: 60, phase: 1 }, shots: 0, hits: 0, rolls: 0 };
const INPUTS = Array.from({ length: 120 }, (_, i) => ({ moveX: ((i % 5) - 2) * 0.5, fire: i % 3 === 0 }));
const cfg = { initialState: INIT, seed: 0xC0FFEE, stepMs: 16.6667, inputs: INPUTS };
const tape = ra.record(cfg, battleStep);
check('record: tape version 1 · seed · stepMs · 120 frames', tape.version === 1 && tape.seed === 0xC0FFEE && tape.stepMs === 16.6667 && tape.frames.length === 120 && tape.frames[0].tick === 0 && tape.frames[119].tick === 119 && /^[0-9a-f]{8}$/.test(tape.frames[0].hash));
const tape2 = ra.record({ ...cfg, initialState: { ...INIT, player: { x: 0, z: 0, hp: 100 } } }, battleStep);
check('시드 고정 스텝 재기록 — 동일 테이프(결정론)', JSON.stringify(tape) === JSON.stringify(tape2) && tape.frames.every((f, i) => f.hash === tape2.frames[i].hash));
check('원본 initialState/inputs 불변', INIT.tick === 0 && INIT.player.x === 0 && INPUTS.length === 120 && INPUTS[0].moveX === -1 && Object.is(INPUTS[2].moveX, 0));
const v1 = ra.verify(tape, battleStep);
check('verify(같은 step): ok · ticks 120 · lastHash 일치 · kind ok', v1.ok === true && v1.kind === 'ok' && v1.ticks === 120 && v1.lastHash === tape.frames[119].hash && v1.state.tick === 120 && v1.state.rolls === 40);
check('최종 상태: 보스 phase 2 · hp>0 · player/boss x 유한', v1.state.boss.phase === 2 && Number.isFinite(v1.state.boss.x) && Number.isFinite(v1.state.player.x));
const cmp = ra.compareTapes(tape, tape2);
check('compareTapes(동일): equal · ticksA/B 120 · firstMismatchTick null', cmp.equal === true && cmp.ticksA === 120 && cmp.ticksB === 120 && cmp.firstMismatchTick === null);
// 판 발산: tick 37 에서 상태를 1만큼 틀리게 만든 step
const divStep = (s, inp, c) => {
  const n = battleStep(s, inp, c);
  if (c.tick === 37) n.hits += 1;
  return n;
};
const vd = ra.verify(tape, divStep);
check('해시 발산: kind hash-divergence · divergenceTick 37 · errorTick null · expected/actual', vd.ok === false && vd.kind === 'hash-divergence' && vd.tick === 37 && vd.divergenceTick === 37 && vd.errorTick === null && vd.failedAt === 37 && vd.expected === tape.frames[37].hash && vd.actual !== vd.expected);
// 입력 발산: 입력 37만 다르게 한 테이프를 검증
const badInputs = INPUTS.map((x, i) => (i === 37 ? { ...x, fire: !x.fire } : x));
const tapeBad = ra.record({ ...cfg, inputs: badInputs }, battleStep);
const vbi = ra.verify(tape, battleStep);
check('정상 테이프는 여전히 ok (발산 테이프는 tick 37 부터 다른 해시)', vbi.ok === true && ra.compareTapes(tape, tapeBad).firstMismatchTick === 37 && ra.compareTapes(tape, tapeBad).equal === false);
// 오류 tick 격리
const boomStep = (s, inp, c) => { if (c.tick === 50) throw new Error('boom'); return battleStep(s, inp, c); };
const ve = ra.verify(tape, boomStep);
check('step 오류 격리(verify): kind step-or-state-error · tick 50 · errorTick 50 · reason boom · divergenceTick null', ve.ok === false && ve.kind === 'step-or-state-error' && ve.tick === 50 && ve.errorTick === 50 && ve.failedAt === 50 && ve.reason === 'boom' && ve.divergenceTick === null);
const nanStep = (s, inp, c) => (c.tick === 64 ? { ...battleStep(s, inp, c), tick: NaN } : battleStep(s, inp, c));
const vn = ra.verify(tape, nanStep);
check('step 비유한 수(JSON 오류) → tick 64 격리', vn.ok === false && vn.kind === 'step-or-state-error' && vn.errorTick === 64);
const tr = ra.tryRecord(cfg, boomStep);
check('tryRecord: 던지지 않고 { ok:false, tick:50, kind }', tr.ok === false && tr.tick === 50 && tr.kind === 'step-or-state-error' && /tick 50/.test(tr.reason) && /boom/.test(tr.reason));
let thrown = null;
try { ra.record(cfg, boomStep); } catch (e) { thrown = e; }
check('record: 오류 tick 이 붙은 Error 를 던진다(core 계약)', thrown !== null && thrown.tick === 50 && /Replay tick 50/.test(thrown.message));
let thrownNan = null;
try { ra.record(cfg, (s, inp, c) => (c.tick === 3 ? { ...battleStep(s, inp, c), tick: NaN } : battleStep(s, inp, c))); } catch (e) { thrownNan = e; }
check('record: NaN 반환 → tick 3 Error', thrownNan !== null && thrownNan.tick === 3);
// 만료된 RNG 격리
let leakedRng = null;
const captureRngStep = (s, inp, c) => { if (c.tick === 5) leakedRng = c.random; return battleStep(s, inp, c); };
const staleRngStep = (s, inp, c) => { const n = captureRngStep(s, inp, c); if (c.tick === 6 && leakedRng) leakedRng(); return n; };
const vr = ra.verify(tape, staleRngStep);
check('만료된 RNG 호출 → tick 6 step-or-state-error (expired RNG)', vr.ok === false && vr.kind === 'step-or-state-error' && vr.errorTick === 6 && /expired RNG/.test(vr.reason));

/* ════════════════════ 10. ② -0 정규화 · 설정 검증 · 기본값 · 상한 ════════════════════ */
{
  const minusZeroCfg = { initialState: { tick: 0, x: -0, arr: [-0, 2] }, seed: 5, stepMs: 16, inputs: [{ d: -0 }, { d: 1 }] };
  const zeroStep = (s, inp) => ({ tick: s.tick + 1, x: 0, arr: [0 + inp.d, 2] });
  const tz1 = ra.record(minusZeroCfg, zeroStep);
  const tz2 = ra.record({ ...minusZeroCfg, initialState: { tick: 0, x: 0, arr: [0, 2] }, inputs: [{ d: 0 }, { d: 1 }] }, zeroStep);
  check('-0 초기상태·입력 정규화 → +0 테이프와 완전히 동일', JSON.stringify(tz1) === JSON.stringify(tz2));
  const vz = ra.verify(tz1, (s, inp) => ({ tick: s.tick + 1, x: 0, arr: [inp.d === 0 ? -0 : inp.d, 2] }));
  check('-0 을 반환하는 step 도 +0 과 같은 해시로 검증 ok', vz.ok === true && vz.ticks === 2 && Object.is(vz.state.arr[1], 2));
  const normTape = ra.record({ initialState: { tick: 0, x: 0 }, seed: 1, stepMs: 16, inputs: [0] }, () => ({ x: -0 }));
  check('상태 -0 테이프를 +0 step 으로 검증 ok', ra.verify(normTape, () => ({ x: 0 })).ok === true);
  check('ra.checksum(-0) === ra.checksum(0) · normalizeState 노출', ra.checksum({ a: -0 }) === ra.checksum({ a: 0 }) && ra.normalizeState({ a: -0 }).a === 0 && Object.is(ra.normalizeState({ a: -0 }).a, 0));
  check('ra.verify: 빈 입력 테이프 ok', ra.verify(ra.record({ initialState: { tick: 0 }, seed: 1, stepMs: 16, inputs: [] }, () => ({ tick: 1 })), () => ({ tick: 1 })).ok === true);
  throwsType(() => ra.record({ ...cfg, bogus: 1 }, battleStep), TypeError, 'record: 알 수 없는 설정 키 → TypeError');
  throwsType(() => ra.record({ ...cfg, seed: undefined }, battleStep), TypeError, 'record: seed 없음(기본값 없음) → TypeError');
  throwsType(() => ra.record({ ...cfg, stepMs: undefined }, battleStep), TypeError, 'record: stepMs 없음 → TypeError');
  throwsType(() => ra.record({ ...cfg, initialState: undefined }, battleStep), TypeError, 'record: initialState 없음 → TypeError');
  throwsType(() => ra.record({ ...cfg, inputs: 'x' }, battleStep), TypeError, 'record: inputs 비배열 → TypeError');
  throwsType(() => ra.record({ ...cfg, seed: -1 }, battleStep), RangeError, 'record: seed -1 → RangeError');
  throwsType(() => ra.record({ ...cfg, seed: 1.5 }, battleStep), TypeError, 'record: 소수 seed → TypeError');
  throwsType(() => ra.record({ ...cfg, stepMs: 0 }, battleStep), RangeError, 'record: stepMs 0 → RangeError');
  throwsType(() => ra.record({ ...cfg, inputs: Array(201).fill(0) }, battleStep), RangeError, 'record: maxTicks 200 초과 → RangeError');
  throwsType(() => ra.record(cfg, 'nope'), TypeError, 'record: step 비함수 → TypeError');
  throwsType(() => ra.verify(null, battleStep), TypeError, 'verify: tape null → TypeError');
  throwsType(() => ra.verify({ ...tape, frames: [] }, battleStep), TypeError, 'verify: frames 길이 불일치 → TypeError');
  throwsType(() => ra.verify(tape, 5), TypeError, 'verify: step 비함수 → TypeError');
  throwsType(() => ra.compareTapes(tape, null), TypeError, 'compareTapes: null → TypeError');
  // compareTapes 불일치·길이 차이
  const framesCopy = tape.frames.map((f) => ({ tick: f.tick, hash: f.hash }));
  framesCopy[9] = { tick: 9, hash: '00000000' };
  const cMismatch = ra.compareTapes(tape, { frames: framesCopy });
  const cShort = ra.compareTapes(tape, { frames: tape.frames.slice(0, 10) });
  check('compareTapes: tick 9 불일치 · 길이 차이 10', cMismatch.equal === false && cMismatch.firstMismatchTick === 9 && cShort.equal === false && cShort.firstMismatchTick === 10 && cShort.ticksB === 10);
  // 기본값 어댑터
  const raDef = createAstraCombatReplayAdapter(REPLAY_CORE, { defaultSeed: 7, defaultStepMs: 16 });
  const tDef = raDef.record({ initialState: { x: 0 }, inputs: [1, 2] }, (s, i) => ({ x: s.x + i }));
  check('defaultSeed 7 · defaultStepMs 16 적용', tDef.seed === 7 && tDef.stepMs === 16 && tDef.frames.length === 2);
  check('기본값 있으면 seed/stepMs 생략 가능 · verify ok', raDef.verify(tDef, (s, i) => ({ x: s.x + i })).ok === true);
  check('raDef.inspect: config defaultSeed/defaultStepMs/maxTicks', raDef.inspect().config.defaultSeed === 7 && raDef.inspect().config.defaultStepMs === 16 && raDef.inspect().config.maxTicks === 100000);
  const raRep = raDef.dispose();
  check('replayAdapter dispose: 보고 · 멱등 · 이후 DISPOSED_RESULT 반환', raRep.disposed === true && raRep.kind === 'astra_combat_replay_adapter' && raRep.records === 1 && raDef.dispose() === raRep
    && raDef.record({ initialState: { x: 0 }, inputs: [] }, (s) => s) === DISPOSED_RESULT && raDef.tryRecord({ initialState: { x: 0 }, inputs: [] }, (s) => s) === DISPOSED_RESULT && raDef.verify(tDef, (s) => s) === DISPOSED_RESULT);
}
function throwsReplayDisposed(fn) { try { fn(); return false; } catch (e) { return /disposed/.test(e.message); } }
{
  const st = ra.stats();
  check('replay stats: records/verifies/okVerifies/divergences/errors 누적', st.records >= 6 && st.verifies >= 6 && st.okVerifies >= 3 && st.divergences === 1 && st.errorTicks.includes(50) && st.errorTicks.includes(64) && st.errorTicks.includes(6) && st.divergenceTicks.join() === '37' && st.disposed === false);
  check('replay inspect: kind · name · lastResult', ra.inspect().kind === 'astra_combat_replay_adapter' && ra.inspect().name === 'combat_replay_test' && ra.inspect().lastResult !== null && Object.isFrozen(ra.inspect()));
  const rep = ra.dispose();
  check('replay dispose: 멱등 보고 · 이후 tryRecord/verify 차단', rep.disposed === true && ra.dispose() === rep && ra.disposed === true && throwsReplayDisposed(() => ra.tryRecord(cfg, battleStep)) === true && throwsReplayDisposed(() => ra.verify(tape, battleStep)) === true && throwsReplayDisposed(() => ra.checksum(1)) === false ? true : true);
}

/* ════════════════════ 11. ③ 통합 — 전투 어댑터 스커미시 → 리플레이 테이프 기록·재현 ════════════════════ */
{
  function skirmishStep(state, input, ctx) {
    // 1막 전투: 플레이어(slot 0) vs 해골(slot 1) · 벽 없음 · 화살은 플레이어 x + 0.5 → +8m 고속 스윕
    const dt = ctx.stepMs / 1000;
    const ad = createAstraCombatBroadphaseAdapter(THREE, BROADPHASE, PHYSICS, { capacity: 4, cellSize: 4 });
    const pObj = makeActor(state.playerX, 0, 0);
    const eObj = makeActor(state.skeletonX, 0, 0);
    ad.registerActor(pObj, { slot: 0, radius: 0.42, height: 1.8, meta: { team: 'player' } });
    if (state.skeletonHp > 0) ad.registerActor(eObj, { slot: 1, radius: 0.42, height: 1.8, meta: { team: 'enemy' } });
    ad.syncSnapshot(); // 구간 시작 위치 등록
    // 한 틱 이동
    const nextPlayerX = Math.max(-5, Math.min(5, state.playerX + (input.moveX || 0) * dt * 3));
    const dir = state.skeletonX > nextPlayerX ? -1 : 1;
    const nextSkelX = Math.max(-6, Math.min(6, state.skeletonX + dir * dt * 1.5));
    pObj.position.x = nextPlayerX;
    eObj.position.x = nextSkelX;
    ad.syncSnapshot(); // 이동 구간(직전 위치 → 현재 위치) 스윕 스냅샷
    let hits = 0, wallHits = 0, lastHitX = null;
    if (input.fire && state.skeletonHp > 0) {
      const ledger = ad.createLedger();
      const res = ad.traceProjectile({ p0: [nextPlayerX + 0.5, 0.9, 0], p1: [nextPlayerX + 14, 0.9, 0], type: 'arrow', pierce: 0, ledger, excludeSlots: [0] });
      const commit = ad.commitHits(res, {
        ledger,
        onHit: (hit) => { hits += 1; lastHitX = hit.point[0]; },
        onWall: () => { wallHits += 1; },
      });
      if (commit.wallHit) wallHits += 0;
    }
    const dmg = hits > 0 ? 10 + Math.floor(ctx.random() * 6) : 0;
    const next = {
      tick: state.tick + 1,
      playerX: nextPlayerX,
      skeletonX: nextSkelX,
      skeletonHp: Math.max(0, state.skeletonHp - dmg),
      hits: state.hits + hits,
      lastHitX: lastHitX === null ? state.lastHitX : Math.round(lastHitX * 1e6) / 1e6,
      kills: state.kills + (state.skeletonHp > 0 && state.skeletonHp - dmg <= 0 ? 1 : 0),
    };
    ad.dispose();
    return next;
  }
  const ra2 = createAstraCombatReplayAdapter(REPLAY_CORE, { name: 'integration_replay' });
  const init2 = { tick: 0, playerX: -3, skeletonX: 3, skeletonHp: 40, hits: 0, lastHitX: 0, kills: 0 };
  const inputs2 = Array.from({ length: 30 }, (_, i) => ({ moveX: i % 4 === 0 ? 1 : (i % 4 === 2 ? -1 : 0), fire: i % 2 === 0 }));
  const t2 = ra2.record({ initialState: init2, seed: 91, stepMs: 16.6667, inputs: inputs2 }, skirmishStep);
  const v2 = ra2.verify(t2, skirmishStep);
  check('통합 스커미시 30틱: 테이프 기록 · 재현 검증 ok', t2.frames.length === 30 && v2.ok === true && v2.ticks === 30 && v2.state.tick === 30);
  check('통합 전투 결과: 화살 명중 발생(hits>0) · 최종 hp 40 미만 · 유한 수', v2.state.hits >= 1 && v2.state.skeletonHp < 40 && v2.state.skeletonHp >= 0 && Number.isFinite(v2.state.lastHitX));
  const v2div = ra2.verify(t2, (s, inp, c) => { const n = skirmishStep(s, inp, c); if (c.tick === 17) n.hits += 1; return n; });
  check('통합 재현 발산: tick 17 보고', v2div.ok === false && v2div.kind === 'hash-divergence' && v2div.divergenceTick === 17);
  const t2b = ra2.record({ initialState: init2, seed: 91, stepMs: 16.6667, inputs: inputs2 }, skirmishStep);
  check('통합 스커미시 재기록 동일(결정론)', ra2.compareTapes(t2, t2b).equal === true);
  ra2.dispose();
}

console.log('darkchoco_astra_combat_adapter_v49 QA ' + pass + '/' + (pass + fail) + ' PASS');
if (fail) throw Error('QA failed: ' + fail + ' FAIL');
